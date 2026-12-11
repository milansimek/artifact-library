/* Web Push notifications to the devices people enabled, without a third-party service: the server encrypts each
 * message for the browser (RFC 8291, aes128gcm) and signs a VAPID token (RFC 8292, ES256) for the push service.
 * Devices are kept per person in <dataDir>/push/<userId>.json, and follow the browser when it picks another person.
 * The inbox calls the notify function registerPush returns; with push off it does nothing. */
import { createCipheriv, createECDH, createHash, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { atomicJson, missing, readJson } from './fs.js';
import { ArtifactError } from './shared.js';
import { refuseCrossSite, type User } from './identity.js';
import type { Storage } from './storage.js';

export interface PushKeys {
  /** Base64url uncompressed P-256 public key (PUSH_VAPID_PUBLIC_KEY), given to browsers as applicationServerKey. */
  publicKey: string;
  /** Base64url P-256 private scalar (PUSH_VAPID_PRIVATE_KEY). Never logged. */
  privateKey: string;
  /** Contact for push services (PUSH_SUBJECT): mailto: or https: URL. */
  subject: string;
}
export interface Notification { title: string; body: string; url: string; tag?: string }
export interface Sent { sent: number; failed: number; removed: number }
/** Sends to every device of a person. Never throws; failures are logged and counted. */
export type Notify = (userId: string, notification: Notification) => Promise<Sent>;

interface Device { id: string; endpoint: string; keys: { p256dh: string; auth: string }; label: string; createdAt: string }
interface Delivery { id: string; label: string; ok: boolean; status?: number; removed: boolean; error?: string }
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const NAMES = ['PUSH_VAPID_PUBLIC_KEY', 'PUSH_VAPID_PRIVATE_KEY', 'PUSH_SUBJECT'] as const;
const MAX_DEVICES = 20;
const TTL = 24 * 3600; // a push service keeps an undelivered message for a day
const MAX_PAYLOAD = 3800; // push services accept 4096 bytes of encrypted body
const USER_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Push settings from the environment: all three or none. Throws a clear message on a partial set (startup fails). */
export function pushFromEnv(env: NodeJS.ProcessEnv = process.env): PushKeys | undefined {
  const missingNames = NAMES.filter(name => !env[name]);
  if (missingNames.length === NAMES.length) return undefined;
  if (missingNames.length) throw new Error(`Push notifications need ${NAMES.join(', ')}; missing ${missingNames.join(', ')}. Generate a key pair with: artifact server vapid-keys`);
  return { publicKey: env.PUSH_VAPID_PUBLIC_KEY!, privateKey: env.PUSH_VAPID_PRIVATE_KEY!, subject: env.PUSH_SUBJECT! };
}

/** A new VAPID key pair, base64url encoded as browsers and the settings expect. */
export function vapidKeys() {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
  return { publicKey: point.toString('base64url'), privateKey: jwk.d! };
}

/** Checks the keys belong together and returns the signing key. Messages never contain the private key. */
function signingKey(keys: PushKeys): KeyObject {
  const point = Buffer.from(keys.publicKey, 'base64url'), scalar = Buffer.from(keys.privateKey, 'base64url');
  if (point.length !== 65 || point[0] !== 4) throw new Error('PUSH_VAPID_PUBLIC_KEY must be a base64url uncompressed P-256 public key (artifact server vapid-keys)');
  if (scalar.length !== 32) throw new Error('PUSH_VAPID_PRIVATE_KEY must be a base64url P-256 private key (artifact server vapid-keys)');
  let derived: Buffer;
  try { const ecdh = createECDH('prime256v1'); ecdh.setPrivateKey(scalar); derived = ecdh.getPublicKey(); }
  catch { throw new Error('PUSH_VAPID_PRIVATE_KEY is not a valid P-256 private key'); }
  if (!derived.equals(point)) throw new Error('PUSH_VAPID_PUBLIC_KEY and PUSH_VAPID_PRIVATE_KEY are not one key pair');
  if (!/^mailto:[^\s@]+@[^\s@]+$/.test(keys.subject) && !/^https:\/\/[^\s/]+/.test(keys.subject)) throw new Error('PUSH_SUBJECT must be a mailto: address or https: URL, e.g. mailto:admin@example.com');
  return createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }, format: 'jwk' });
}

/** RFC 8291: one aes128gcm record for the browser's key (p256dh) and auth secret. */
function encrypt(plaintext: Buffer, userKey: Buffer, authSecret: Buffer) {
  const local = createECDH('prime256v1'), localKey = local.generateKeys();
  const hkdf = (ikm: Buffer, salt: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', ikm, salt, info, length));
  const ikm = hkdf(local.computeSecret(userKey), authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), userKey, localKey]), 32);
  const salt = randomBytes(16);
  const cipher = createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const sealed = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header); header.writeUInt32BE(4096, 16); header[20] = localKey.length;
  return Buffer.concat([header, localKey, sealed]);
}

/** "Chrome on Android", "Safari on iPhone", … from a User-Agent header. */
export function deviceLabel(userAgent = '') {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /SamsungBrowser\//.test(userAgent) ? 'Samsung Internet' : /Firefox\/|FxiOS\//.test(userAgent) ? 'Firefox'
    : /Chrome\/|CriOS\//.test(userAgent) ? 'Chrome' : /AppleWebKit\//.test(userAgent) ? 'Safari' : 'Browser';
  const system = /iPhone/.test(userAgent) ? 'iPhone' : /iPad/.test(userAgent) ? 'iPad' : /Android/.test(userAgent) ? 'Android' : /Windows/.test(userAgent) ? 'Windows'
    : /CrOS/.test(userAgent) ? 'ChromeOS' : /Mac OS X/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}

function subscription(value: unknown) {
  const invalid = (message: string): never => { throw new ArtifactError('INVALID_SUBSCRIPTION', message); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Send the browser PushSubscription as JSON: {endpoint, keys: {p256dh, auth}}');
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  let url: URL | undefined;
  try { url = typeof endpoint === 'string' && endpoint.length <= 2048 ? new URL(endpoint) : undefined; } catch { /* reported below */ }
  if (!url || url.protocol !== 'https:') invalid('endpoint must be an https: URL');
  if (typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string') invalid('keys.p256dh and keys.auth are required');
  const p256dh = Buffer.from(keys!.p256dh as string, 'base64url'), auth = Buffer.from(keys!.auth as string, 'base64url');
  if (auth.length !== 16) invalid('keys.auth must be a 16-byte base64url secret');
  try { if (p256dh.length !== 65) throw new Error(); const check = createECDH('prime256v1'); check.generateKeys(); check.computeSecret(p256dh); } catch { invalid('keys.p256dh must be a base64url P-256 public key'); }
  return { endpoint: url!.href, keys: { p256dh: p256dh.toString('base64url'), auth: auth.toString('base64url') } };
}

const clip = (text: string, length: number) => text.length > length ? text.slice(0, length - 1) + '…' : text;
const listed = ({ id, label, createdAt, endpoint }: Device) => ({ id, label, createdAt, endpoint });

/** Shows notifications and opens their url on click. Served from /_artifact/ with Service-Worker-Allowed: / so it
 *  can control the whole server; it has no fetch handler, so artifact pages load exactly as before. */
const serviceWorker = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(self.registration.showNotification(message.title || 'Artifact Library', {
    body: message.body || '', tag: message.tag || '', renotify: Boolean(message.tag),
    icon: '/_artifact/app-icon.png', data: { url: message.url || '/' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const open = windows.find(client => client.url === url);
    return open ? open.focus() : self.clients.openWindow(url);
  }));
});
`;
/** Lets phones add the library to the home screen; iPhone delivers web push only to such home-screen apps. */
const manifest = JSON.stringify({
  name: 'Artifact Library', short_name: 'Artifacts', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#f6f8fc', theme_color: '#f6f8fc',
  icons: [{ src: '/_artifact/app-icon.png', sizes: '1024x1024', type: 'image/png' }, { src: '/_artifact/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
});

/** The Notifications bell the library and the inbox put in their top bars, driven by pushScript; each page styles it
 *  (icon-btn is the kit's icon button, which the inbox uses). */
export const pushHtml = `<details id="push" class="push" hidden><summary class="icon-btn" title="Notifications"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"></path></svg><span>Notifications</span></summary><div class="push-panel"><p id="push-status" role="status"></p><div class="push-actions"><button id="push-enable" type="button" hidden>Enable on this device</button><button id="push-test" type="button" hidden>Send test</button></div><ul id="push-devices" class="push-devices"></ul></div></details>`;
/** Served as /_artifact/push.js. The bell shows only when the server sends Web Push and this browser picked a person
 *  (GET /api/v1/push answers 200); its panel enables this device, sends a test and lists the person's devices. */
export const pushScript = String.raw`(() => {
  const $ = selector => document.querySelector(selector);
  const node = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
  const bell = $('#push');
  if (!bell) return;
  let push, subscription = null;
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const say = text => { $('#push-status').textContent = text; };
  async function pushRefresh() {
    try { const response = await fetch('/api/v1/push', { cache: 'no-store' }); if (!response.ok) return; push = await response.json(); } catch { return; }
    const registration = pushSupported ? await navigator.serviceWorker.getRegistration('/') : undefined;
    subscription = registration ? await registration.pushManager.getSubscription() : null;
    const mine = subscription && push.devices.find(device => device.endpoint === subscription.endpoint);
    bell.hidden = false; $('#push-enable').hidden = !pushSupported || Notification.permission === 'denied' || Boolean(mine); $('#push-test').hidden = !push.devices.length;
    say(!pushSupported ? (/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhone and iPad, add this page to the Home Screen (Share, then Add to Home Screen) and open it from there to get notifications.' : 'This browser cannot show notifications.')
      : Notification.permission === 'denied' ? 'Notifications are blocked for this site in the browser settings.' : mine ? 'This device gets a notification when an agent needs you.' : 'Get a notification on this device when an agent needs you.');
    $('#push-devices').replaceChildren(...push.devices.map(device => {
      const item = node('li'), label = node('span', '', device.label + (mine && mine.id === device.id ? ' (this device)' : '')), remove = node('button', '', 'Remove');
      label.append(node('small', '', 'Added ' + new Date(device.createdAt).toLocaleDateString()));
      remove.type = 'button'; remove.onclick = () => pushRemove(device); item.append(label, remove); return item;
    }));
  }
  async function pushRemove(device) {
    try {
      const response = await fetch('/api/v1/push/subscriptions/' + encodeURIComponent(device.id), { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw new Error('Could not remove ' + device.label + '.');
      if (subscription && subscription.endpoint === device.endpoint) await subscription.unsubscribe();
      await pushRefresh();
    } catch (error) { say(error.message); }
  }
  $('#push-enable').onclick = async () => {
    try {
      // Ask first, while the click still counts as the person's gesture (Safari requires it).
      if (await Notification.requestPermission() !== 'granted') { say('Notifications were not allowed.'); return; }
      await navigator.serviceWorker.register('/_artifact/sw.js', { scope: '/' });
      const registration = await navigator.serviceWorker.ready;
      if (subscription) await subscription.unsubscribe(); // a subscription this server no longer knows, or made with older keys
      const key = Uint8Array.from(atob(push.publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      const created = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const response = await fetch('/api/v1/push/subscriptions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(created) });
      if (!response.ok) throw new Error((await response.json()).error?.message || 'Could not save this device.');
      await pushRefresh();
    } catch (error) { say(error.message || 'Could not turn on notifications.'); }
  };
  $('#push-test').onclick = async () => {
    say('Sending…');
    try {
      const response = await fetch('/api/v1/push/test', { method: 'POST' }), result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || 'Could not send.');
      await pushRefresh();
      say(result.results.filter(r => r.ok).length + ' of ' + result.results.length + ' devices accepted the test' + (result.results.some(r => r.removed) ? '; expired devices were removed.' : '.'));
    } catch (error) { say(error.message); }
  };
  // A popover: opening it reloads the device list; a click outside or Escape closes it.
  bell.addEventListener('toggle', () => { if (bell.open) pushRefresh(); });
  document.addEventListener('click', event => { if (bell.open && !bell.contains(event.target)) bell.open = false; });
  bell.addEventListener('keydown', event => { if (event.key === 'Escape' && bell.open) { bell.open = false; $('#push summary').focus(); } });
  pushRefresh();
})();`;

export interface PushRegistration {
  storage: Storage;
  /** Whose devices a request manages: the person its browser picked (or a one-person server's person). */
  person: (request: FastifyRequest) => User | undefined;
  /** Every person's id (USERS_FILE), to find a device that follows its browser to another person. */
  people: string[];
  /** Unset: push is off, /api/v1/push answers 404 and notify does nothing. */
  keys?: PushKeys;
  /** Reaches the push services; defaults to the global fetch. */
  fetch?: Fetch;
}

export interface Push {
  notify: Notify;
  /** Moves the device with this endpoint to the person its browser picked, or forgets it when the browser picked nobody,
   *  so it stops ringing for the person before. Does nothing when no one has that device. */
  follow: (endpoint: string, to: string | undefined) => Promise<void>;
}

/** Serves the service worker, manifest and the bell's push.js, and with keys the /api/v1/push routes. */
export function registerPush(app: FastifyInstance, { storage, person, people, keys, fetch: send = fetch }: PushRegistration): Push {
  app.get('/_artifact/sw.js', (_request, reply) => reply.type('application/javascript; charset=utf-8').header('Service-Worker-Allowed', '/').header('Cache-Control', 'no-cache').send(serviceWorker));
  app.get('/_artifact/push.js', (_request, reply) => reply.type('application/javascript; charset=utf-8').header('Cache-Control', 'no-cache').send(pushScript));
  app.get('/_artifact/manifest.webmanifest', (_request, reply) => reply.type('application/manifest+json').header('Cache-Control', 'no-cache').send(manifest));
  if (!keys) return { notify: async () => ({ sent: 0, failed: 0, removed: 0 }), follow: async () => {} };
  const key = signingKey(keys);
  const file = (userId: string) => {
    if (!USER_ID.test(userId)) throw new ArtifactError('INVALID_USER', `Not a user id: ${userId}`);
    return path.join(storage.root, 'push', `${userId}.json`);
  };
  const devices = async (userId: string) => {
    try { return (await readJson<{ devices: Device[] }>(file(userId))).devices; }
    catch (error) { if (missing(error)) return []; throw error; }
  };
  /** Rewrites a person's devices; an action that returns the list it was given writes nothing. */
  const change = <T>(userId: string, action: (list: Device[]) => { list: Device[]; result: T }) => storage.locked(`push:${userId}`, async () => {
    const current = await devices(userId);
    const { list, result } = action(current);
    if (list !== current) await atomicJson(file(userId), { devices: list });
    return result;
  });
  const deviceId = (endpoint: string) => createHash('sha256').update(endpoint).digest('base64url').slice(0, 22);

  function authorization(endpoint: string) {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: keys!.subject })}`;
    return `vapid t=${token}.${sign('sha256', Buffer.from(token), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${keys!.publicKey}`;
  }
  async function deliver(userId: string, notification: Notification): Promise<Delivery[]> {
    const message = { title: clip(String(notification.title), 120), body: clip(String(notification.body ?? ''), 500), url: String(notification.url || '/'), ...(notification.tag ? { tag: String(notification.tag) } : {}) };
    const payload = Buffer.from(JSON.stringify(message));
    if (payload.length > MAX_PAYLOAD) throw new ArtifactError('NOTIFICATION_TOO_LARGE', `A notification is limited to ${MAX_PAYLOAD} bytes; shorten its url or tag`);
    // Topic: the push service replaces a waiting message with the same topic (the same item) instead of queueing both.
    const topic = message.tag ? createHash('sha256').update(message.tag).digest('base64url').slice(0, 32) : undefined;
    const results = await Promise.all((await devices(userId)).map(async (device): Promise<Delivery> => {
      try {
        const response = await send(device.endpoint, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: encrypt(payload, Buffer.from(device.keys.p256dh, 'base64url'), Buffer.from(device.keys.auth, 'base64url')),
          headers: { Authorization: authorization(device.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(TTL), Urgency: 'high', ...(topic ? { Topic: topic } : {}) }
        });
        await response.body?.cancel();
        // 404/410: the browser dropped the subscription (unsubscribed, reinstalled, expired); forget the device.
        const gone = response.status === 404 || response.status === 410;
        return { id: device.id, label: device.label, ok: response.ok, status: response.status, removed: gone };
      } catch (error) {
        return { id: device.id, label: device.label, ok: false, removed: false, error: (error as Error).message };
      }
    }));
    const gone = new Set(results.filter(result => result.removed).map(result => result.id));
    if (gone.size) await change(userId, list => ({ list: list.filter(device => !gone.has(device.id)), result: undefined }));
    for (const result of results) if (!result.ok) app.log.warn({ userId, device: result.id, status: result.status, error: result.error, removed: result.removed }, 'Push notification not delivered');
    return results;
  }

  const user = async (request: FastifyRequest) => {
    // The person comes with every request (a cookie): refuse changes started by another site's page.
    if (request.method !== 'GET') refuseCrossSite(request.headers);
    const user = person(request);
    if (!user) throw new ArtifactError('PERSON_REQUIRED', 'Pick who you are in the inbox (/inbox) to manage notifications', 401);
    return user;
  };
  const noStore = { 'Cache-Control': 'no-store' };
  app.get('/api/v1/push', async (request, reply) => {
    const { id } = await user(request);
    return reply.headers(noStore).send({ publicKey: keys.publicKey, devices: (await devices(id)).map(listed) });
  });
  app.post('/api/v1/push/subscriptions', { bodyLimit: 8 * 1024 }, async (request, reply) => {
    const { id: userId } = await user(request);
    const input = subscription(request.body);
    const id = deviceId(input.endpoint);
    const label = deviceLabel(request.headers['user-agent']);
    const { device, created } = await change(userId, list => {
      const existing = list.find(device => device.id === id);
      if (!existing && list.length >= MAX_DEVICES) throw new ArtifactError('TOO_MANY_DEVICES', `At most ${MAX_DEVICES} devices per person; remove one first`, 409);
      const device: Device = { id, ...input, label, createdAt: existing?.createdAt ?? new Date().toISOString() };
      return { list: [...list.filter(other => other.id !== id), device], result: { device, created: !existing } };
    });
    return reply.code(created ? 201 : 200).headers(noStore).send(listed(device));
  });
  app.delete<{ Params: { id: string } }>('/api/v1/push/subscriptions/:id', async (request, reply) => {
    const { id: userId } = await user(request);
    await change(userId, list => {
      if (!list.some(device => device.id === request.params.id)) throw new ArtifactError('DEVICE_NOT_FOUND', 'No such device', 404);
      return { list: list.filter(device => device.id !== request.params.id), result: undefined };
    });
    return reply.headers(noStore).send({ id: request.params.id, removed: true });
  });
  app.post('/api/v1/push/test', async (request, reply) => {
    const { id } = await user(request);
    return reply.headers(noStore).send({ results: await deliver(id, { title: 'Test notification', body: 'Notifications from the Artifact Library reach this device.', url: '/', tag: 'test' }) });
  });

  async function follow(endpoint: string, to: string | undefined) {
    const id = deviceId(endpoint);
    let moved: Device | undefined;
    for (const userId of people) {
      if (userId === to) continue;
      const found = await change(userId, list => {
        const device = list.find(other => other.id === id);
        return { list: device ? list.filter(other => other.id !== id) : list, result: device };
      });
      moved ??= found;
    }
    if (moved && to) await change(to, list => ({ list: [...list.filter(other => other.id !== id), moved!], result: undefined }));
  }

  const notify: Notify = async (userId, notification) => {
    try {
      const results = await deliver(userId, notification);
      return { sent: results.filter(result => result.ok).length, failed: results.filter(result => !result.ok && !result.removed).length, removed: results.filter(result => result.removed).length };
    } catch (error) {
      app.log.error({ userId, error: (error as Error).message }, 'Push notifications failed');
      return { sent: 0, failed: 0, removed: 0 };
    }
  };
  return { notify, follow };
}
