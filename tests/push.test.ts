import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify, type ECDH } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { buildApp } from '../src/app.js';
import { parseUsers } from '../src/identity.js';
import { pushFromEnv, registerPush, vapidKeys } from '../src/push.js';
import { Storage } from '../src/storage.js';

const users = parseUsers({ users: [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }] });
const alice = { cookie: 'artifact_person=alice' }, bob = { cookie: 'artifact_person=bob' };
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const keys = { ...vapidKeys(), subject: 'mailto:admin@example.com' };

/** A browser's side of a push subscription: its key pair and auth secret, and a decrypter for what arrives. */
function browser(endpoint: string) {
  const ecdh: ECDH = createECDH('prime256v1'), publicKey = ecdh.generateKeys(), auth = randomBytes(16);
  const json = { endpoint, expirationTime: null, keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') } };
  // RFC 8291 receiver side: read the aes128gcm header, derive the key and nonce, open the single record.
  const decrypt = (body: Buffer) => {
    const salt = body.subarray(0, 16), length = body[20], serverKey = body.subarray(21, 21 + length), sealed = body.subarray(21 + length);
    const hkdf = (ikm: Buffer, saltValue: Buffer, info: Buffer | string, size: number) => Buffer.from(hkdfSync('sha256', ikm, saltValue, info, size));
    const ikm = hkdf(ecdh.computeSecret(serverKey), auth, Buffer.concat([Buffer.from('WebPush: info\0'), publicKey, serverKey]), 32);
    const decipher = createDecipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
    decipher.setAuthTag(sealed.subarray(-16));
    const plain = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    assert.equal(plain.at(-1), 2, 'last-record delimiter');
    return JSON.parse(plain.subarray(0, -1).toString('utf8'));
  };
  return { json, decrypt };
}

/** A push service on localhost: records what it receives and answers each path with a chosen status. */
async function pushService(t: test.TestContext) {
  const received: { path: string; headers: http.IncomingHttpHeaders; body: Buffer }[] = [];
  const status = new Map<string, number>();
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', chunk => chunks.push(chunk)).on('end', () => {
      received.push({ path: request.url!, headers: request.headers, body: Buffer.concat(chunks) });
      response.writeHead(status.get(request.url!) ?? 201).end();
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  // Subscriptions must be https:; the server's fetch reaches this local service in their place.
  const forward = (url: string, init: RequestInit) => fetch(url.replace('https://push.example.com', origin), init);
  return { received, status, forward };
}

function checkVapid(authorization: string | undefined) {
  const match = /^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(authorization ?? '');
  assert.ok(match, `VAPID Authorization header: ${authorization}`);
  const [, signed, signature, k] = match;
  assert.equal(k, keys.publicKey);
  const point = Buffer.from(k, 'base64url');
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(signed), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')), 'ES256 signature');
  const [header, claims] = signed.split('.').map(part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
  assert.equal(header.alg, 'ES256');
  assert.equal(claims.aud, 'https://push.example.com');
  assert.equal(claims.sub, 'mailto:admin@example.com');
  const now = Date.now() / 1000;
  assert.ok(claims.exp > now && claims.exp <= now + 24 * 3600, 'expires within a day');
}

async function start(t: test.TestContext, push = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-push-'));
  const service = await pushService(t);
  // A minimal shipped kit, so the inbox can build message pages.
  const seedDir = path.join(root, 'seed');
  await mkdir(path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<!doctype html><title>Plan</title>');
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'kit', 'kit.js'), 'window.Kit = {};');
  const app = await buildApp({ dataDir: path.join(root, 'data'), publicUrl: 'https://artifacts.example.com', seedDir, users, ...(push ? { push: { ...keys, fetch: service.forward } } : {}) });
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  return { app, ...service };
}

test('push routes need a picked person', async t => {
  const { app } = await start(t);
  assert.ok((await app.inject('/api/v1/server')).json().capabilities.includes('push'));
  for (const [method, url] of [['GET', '/api/v1/push'], ['POST', '/api/v1/push/subscriptions'], ['DELETE', '/api/v1/push/subscriptions/x'], ['POST', '/api/v1/push/test']] as const) {
    for (const headers of [{}, { cookie: 'artifact_person=carol' }]) {
      const response = await app.inject({ method, url, headers });
      assert.equal(response.statusCode, 401, `${method} ${url}`);
      assert.equal(response.json().error.code, 'PERSON_REQUIRED');
    }
  }
  const crossSite = await app.inject({ method: 'POST', url: '/api/v1/push/test', headers: { ...alice, 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSite.statusCode, 403, 'another site cannot act for the person this browser picked');
});

test('a device subscribes once, is listed, and the test notification arrives encrypted and signed', async t => {
  const { app, received } = await start(t);
  const phone = browser('https://push.example.com/send/phone');
  const subscribe = () => app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', headers: { ...alice, 'user-agent': android }, payload: phone.json });
  const first = await subscribe(), again = await subscribe();
  assert.equal(first.statusCode, 201);
  assert.equal(again.statusCode, 200, 'the same browser again is the same device');
  const listing = (await app.inject({ url: '/api/v1/push', headers: alice })).json();
  assert.equal(listing.publicKey, keys.publicKey);
  assert.deepEqual(listing.devices.map((d: { id: string; label: string }) => [d.id, d.label]), [[first.json().id, 'Chrome on Android']]);
  assert.deepEqual((await app.inject({ url: '/api/v1/push', headers: bob })).json().devices, [], 'devices are per person');

  const sent = await app.inject({ method: 'POST', url: '/api/v1/push/test', headers: alice });
  assert.deepEqual(sent.json().results.map((r: { ok: boolean; status: number }) => [r.ok, r.status]), [[true, 201]]);
  assert.equal(received.length, 1);
  const [request] = received;
  assert.equal(request.path, '/send/phone');
  assert.equal(request.headers['content-encoding'], 'aes128gcm');
  assert.ok(Number(request.headers.ttl) > 0);
  checkVapid(request.headers.authorization);
  assert.deepEqual(phone.decrypt(request.body), { title: 'Test notification', body: 'Notifications from the Artifact Library reach this device.', url: '/', tag: 'test' });

  const invalid = await app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', headers: alice, payload: { ...phone.json, endpoint: 'http://push.example.com/x' } });
  assert.equal(invalid.json().error.code, 'INVALID_SUBSCRIPTION');
});

test('another person cannot remove your device', async t => {
  const { app } = await start(t);
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', headers: alice, payload: browser('https://push.example.com/send/laptop').json })).json();
  const byBob = await app.inject({ method: 'DELETE', url: `/api/v1/push/subscriptions/${id}`, headers: bob });
  assert.equal(byBob.statusCode, 404);
  assert.equal((await app.inject({ url: '/api/v1/push', headers: alice })).json().devices.length, 1);
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/push/subscriptions/${id}`, headers: alice })).statusCode, 200);
  assert.deepEqual((await app.inject({ url: '/api/v1/push', headers: alice })).json().devices, []);
});

test('notify reaches every device, forgets the ones the push service calls gone, and never throws', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-push-'));
  const service = await pushService(t);
  let reachable = true;
  const app = Fastify();
  const { notify } = registerPush(app, {
    storage: new Storage(root, 'https://artifacts.example.com'), keys, people: ['alice', 'bob'],
    person: () => ({ id: 'alice', name: 'Alice' }),
    fetch: async (url, init) => { if (!reachable) throw new Error('connect ECONNREFUSED'); return service.forward(url, init); }
  });
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  const phone = browser('https://push.example.com/send/phone'), old = browser('https://push.example.com/send/old');
  for (const device of [phone, old]) await app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', payload: device.json });
  service.status.set('/send/old', 410);

  assert.deepEqual(await notify('alice', { title: 'Alice, a decision is waiting', body: 'Pick a rollout window.', url: '/inbox/item-1', tag: 'item-1' }), { sent: 1, failed: 0, removed: 1 });
  const delivered = service.received.find(request => request.path === '/send/phone')!;
  assert.deepEqual(phone.decrypt(delivered.body), { title: 'Alice, a decision is waiting', body: 'Pick a rollout window.', url: '/inbox/item-1', tag: 'item-1' });
  assert.ok(delivered.headers.topic, 'the tag also collapses waiting messages at the push service');
  assert.deepEqual((await app.inject('/api/v1/push')).json().devices.map((d: { endpoint: string }) => d.endpoint), ['https://push.example.com/send/phone']);

  reachable = false;
  assert.deepEqual(await notify('alice', { title: 'Again', body: '', url: '/' }), { sent: 0, failed: 1, removed: 0 });
  assert.equal((await app.inject('/api/v1/push')).json().devices.length, 1, 'an unreachable service keeps the device');
  assert.deepEqual(await notify('bob', { title: 'Nobody listens', body: '', url: '/' }), { sent: 0, failed: 0, removed: 0 });
  assert.deepEqual(await notify('../escape', { title: 'x', body: '', url: '/' }), { sent: 0, failed: 0, removed: 0 });
});

test('a device follows its browser to the person it picks, and stops ringing when it picks nobody', async t => {
  const { app, received } = await start(t);
  const phone = browser('https://push.example.com/send/shared-phone');
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', headers: alice, payload: phone.json })).statusCode, 201);
  const pick = (id: string | null) => app.inject({ method: 'POST', url: '/api/v1/me', headers: alice, payload: { id, endpoint: phone.json.endpoint } });
  const ask = async (to: string) => {
    const before = received.length;
    const sent = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to, title: `For ${to}`, brief: 'b', need: 'n', questions: [{ id: 'q', title: 'Q?', options: [{ id: 'a', label: 'A' }] }], from: { agent: 'Claude Code' } } });
    assert.equal(sent.statusCode, 201, sent.body);
    for (let i = 0; i < 50 && received.length === before; i++) await new Promise(resolve => setTimeout(resolve, 20));
    await new Promise(resolve => setTimeout(resolve, 50));
    return received.slice(before).map(request => phone.decrypt(request.body).body);
  };

  assert.equal((await pick('bob')).statusCode, 200);
  assert.deepEqual(await ask('alice'), [], 'alice\'s notifications no longer reach the phone');
  assert.deepEqual(await ask('bob'), ['For bob']);
  assert.equal((await app.inject({ url: '/api/v1/push', headers: bob })).json().devices.length, 1);
  assert.deepEqual((await app.inject({ url: '/api/v1/push', headers: alice })).json().devices, []);

  assert.equal((await pick(null)).statusCode, 200);
  assert.deepEqual(await ask('bob'), [], 'a browser that picked nobody gets nothing');
});

test('without keys there is no push capability and the routes are off', async t => {
  const { app } = await start(t, false);
  assert.ok(!(await app.inject('/api/v1/server')).json().capabilities.includes('push'));
  assert.equal((await app.inject({ url: '/api/v1/push', headers: alice })).statusCode, 404);
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/push/test', headers: alice })).statusCode, 404);
  // The home-screen manifest and the worker stay available; the worker may control the whole server.
  assert.equal((await app.inject('/_artifact/manifest.webmanifest')).statusCode, 200);
  assert.equal((await app.inject('/_artifact/sw.js')).headers['service-worker-allowed'], '/');
});

test('push settings are all or none, and must be a working key pair', async () => {
  assert.equal(pushFromEnv({}), undefined);
  assert.throws(() => pushFromEnv({ PUSH_VAPID_PUBLIC_KEY: keys.publicKey, PUSH_SUBJECT: keys.subject }), /missing PUSH_VAPID_PRIVATE_KEY/);
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-push-'));
  try {
    const other = vapidKeys();
    await assert.rejects(buildApp({ dataDir: root, publicUrl: 'https://artifacts.example.com', users, push: { ...keys, privateKey: other.privateKey } }), /not one key pair/);
    await assert.rejects(buildApp({ dataDir: root, publicUrl: 'https://artifacts.example.com', push: keys }), /need USERS_FILE/);
    await assert.rejects(buildApp({ dataDir: root, publicUrl: 'https://artifacts.example.com', users, push: { ...keys, subject: 'admin' } }), /PUSH_SUBJECT/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('an inbox item that needs a person rings their devices; an FYI item does not', async t => {
  const { app, received } = await start(t);
  const phone = browser('https://push.example.com/send/alice-phone');
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/push/subscriptions', headers: alice, payload: phone.json })).statusCode, 201);
  const from = { agent: 'Claude Code', machine: 'laptop', project: 'shop' };
  const question = { id: 'db', title: 'Which database?', options: [{ id: 'pg', label: 'Postgres' }, { id: 'lite', label: 'SQLite' }], recommended: 'pg' };
  const sent = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', title: 'Pick the database', brief: 'Two options.', need: 'Pick one.', questions: [question], from } });
  assert.equal(sent.statusCode, 201, sent.body);
  const info = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', kind: 'info', title: 'Backups passed', brief: 'All good.', need: 'Nothing.', from } });
  assert.equal(info.statusCode, 201, info.body);
  const toBob = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'bob', title: 'For Bob', brief: 'b', need: 'n', questions: [question], from } });
  assert.equal(toBob.statusCode, 201, toBob.body);
  // The push goes out after the response; give it a moment.
  for (let i = 0; i < 50 && received.length < 1; i++) await new Promise(resolve => setTimeout(resolve, 20));
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(received.length, 1, 'only the question for alice rings, on alice\'s device');
  const { id } = sent.json();
  assert.deepEqual(phone.decrypt(received[0].body), { title: 'Claude Code needs your answer', body: 'Pick the database', url: `/inbox/${id}`, tag: id });
});
