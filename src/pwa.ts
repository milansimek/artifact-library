/* The installable app: the web app manifest, the service worker (notifications and an offline page) and pwa.js,
 * which registers the worker on every library and inbox visit, offers "Install app" and keeps the browser's bar
 * color with the page's theme. The library and the inbox put appHead in their <head> and installHtml in their top bar. */
import type { FastifyInstance } from 'fastify';
import { APP_VERSION } from './shared.js';

/** Icons, the manifest, the bar color for light and dark (pwa.js keeps it with the page), the Home Screen name and
 *  pwa.js. crossorigin="use-credentials": browsers fetch a manifest without cookies unless told otherwise, so a server
 *  behind an access proxy that needs cookies would answer it with its login page and the app could not be installed. */
export const appHead = (light: string, dark: string) => `<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" href="/_artifact/icon.svg?v=${APP_VERSION}" type="image/svg+xml"><link rel="apple-touch-icon" href="/_artifact/apple-touch-icon.png?v=${APP_VERSION}"><link rel="manifest" href="/_artifact/manifest.webmanifest?v=${APP_VERSION}" crossorigin="use-credentials"><meta name="theme-color" content="${light}" media="(prefers-color-scheme: light)" data-app><meta name="theme-color" content="${dark}" media="(prefers-color-scheme: dark)" data-app><meta name="apple-mobile-web-app-title" content="Artifacts"><meta name="apple-mobile-web-app-status-bar-style" content="default"><script src="/_artifact/pwa.js?v=${APP_VERSION}" defer></script>`;

/** "Install app" for the top bars, driven by pwa.js: shown while the browser offers installing (Chrome, Edge, Android)
 *  or on iPhone and iPad, where it opens a hint (Share, then Add to Home Screen); hidden in the installed app. Each page
 *  styles it (icon-btn is the kit's icon button, which the inbox uses). */
export const installHtml = `<div id="install" class="install" hidden><button type="button" class="icon-btn" title="Install app" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"></path></svg><span>Install app</span></button><p class="install-hint" role="status" hidden>To install the app, tap <b>Share</b>, then <b>Add to Home Screen</b>.</p></div>`;

/** paintThemeColor() for pwa.js and the artifact toolbar (notice.js): the browser's bar, and the installed app's title
 *  bar, takes the color of the page's top bar over its background, in the theme the page shows now: the system's, or
 *  the one picked with the theme button (kit:theme). A page's own theme-color is left alone; one is added if missing. */
export const themeColorJs = String.raw`const paintThemeColor = () => {
    const rgba = value => { const n = (value.match(/[\d.]+/g) || []).map(Number); return value.startsWith('color(') ? n.map((x, i) => i < 3 ? x * 255 : x) : n; };
    const alpha = c => c.length > 3 ? c[3] : c.length ? 1 : 0;
    const ground = [document.body, document.documentElement].map(e => e && rgba(getComputedStyle(e).backgroundColor)).find(c => c && alpha(c) > 0) || [255, 255, 255];
    const bar = rgba(getComputedStyle(document.querySelector('header') || document.body || document.documentElement).backgroundColor), a = alpha(bar);
    const color = '#' + [0, 1, 2].map(i => Math.round((bar[i] || 0) * a + ground[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
    let metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    if (metas.some(meta => !meta.hasAttribute('data-app'))) return;
    if (!metas.length) { const meta = document.createElement('meta'); meta.name = 'theme-color'; meta.setAttribute('data-app', ''); (document.head || document.documentElement).append(meta); metas = [meta]; }
    metas.forEach(meta => { meta.content = color; });
  };`;

/** Served as /_artifact/pwa.js on the library, the inbox and the person picker. */
export const pwaScript = String.raw`(() => {
  // The service worker shows notifications and an offline page; the app can be installed once it runs.
  if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/_artifact/sw.js', { scope: '/' }).catch(() => {}); });
  // The installed app's window: standalone, or on desktop with the title bar overlay on (window-controls-overlay).
  const standalone = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)'), systemDark = matchMedia('(prefers-color-scheme: dark)');
  const installed = () => standalone.matches || navigator.standalone === true;

  ${themeColorJs}
  const repaint = () => requestAnimationFrame(paintThemeColor);
  document.addEventListener('kit:theme', repaint); systemDark.addEventListener('change', repaint); repaint();

  const install = document.getElementById('install');
  if (!install) return;
  const button = install.querySelector('button'), hint = install.querySelector('.install-hint');
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let offer = null;
  const paint = () => { install.hidden = installed() || !(offer || apple); };
  const showHint = open => { hint.hidden = !open; button.setAttribute('aria-expanded', String(open)); };
  addEventListener('beforeinstallprompt', event => { event.preventDefault(); offer = event; paint(); });
  addEventListener('appinstalled', () => { offer = null; paint(); });
  standalone.addEventListener('change', paint);
  button.addEventListener('click', async () => {
    if (!offer) { showHint(hint.hidden); return; }
    const event = offer; offer = null; paint(); // a prompt can be shown once; the browser offers again later if dismissed
    await event.prompt();
  });
  document.addEventListener('click', event => { if (!hint.hidden && !install.contains(event.target)) showHint(false); });
  install.addEventListener('keydown', event => { if (event.key === 'Escape' && !hint.hidden) { showHint(false); button.focus(); } });
  paint();
})();`;

/** Page loads (navigations) go to the network as always, and only when that fails is a small "You're offline" page
 *  shown. Nothing is cached, and every other request (the API, long-polls, saves, uploads, range requests, files) and
 *  every share link (/share/) bypasses the worker. Served with Service-Worker-Allowed: / to control the whole server. */
const offlinePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Offline · Artifact Library</title><style>:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif;color:#173149;background:#f6f8fc}@media(prefers-color-scheme:dark){:root{color:#f1f2f4;background:#0d0e11}p{color:#b3b8c1!important}button{background:#7b93ff!important;color:#0d0e11!important}}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;box-sizing:border-box}main{max-width:360px;text-align:center}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 20px;color:#4e6175}button{font:inherit;font-weight:600;border:0;border-radius:8px;padding:10px 20px;background:#245ce8;color:#fff;cursor:pointer}</style></head><body><main><h1>You're offline</h1><p>The Artifact Library can't be reached right now. Check your connection and try again.</p><button type="button" onclick="location.reload()">Try again</button></main><script>addEventListener('online', () => location.reload());</script></body></html>`;

const serviceWorker = `const OFFLINE = ${JSON.stringify(offlinePage)};
self.addEventListener('install', () => self.skipWaiting());
// Pages open before the worker took over are controlled at once, so a notification click can navigate them.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const path = new URL(request.url).pathname;
  if (path.startsWith('/share/') || path.startsWith('/api/')) return;
  event.respondWith(fetch(request).catch(() => new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })));
});
self.addEventListener('push', event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(self.registration.showNotification(message.title || 'Artifact Library', {
    body: message.body || '', tag: message.tag || '', renotify: Boolean(message.tag),
    icon: '/_artifact/icon-192.png', data: { url: message.url || '/' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data && event.notification.data.url || '/', self.location.origin).href;
  // One app window: the window already showing the page, else the focused or visible one (an inbox first), goes
  // there; a new window only when none is open or it cannot be navigated.
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async windows => {
    const same = windows.find(client => client.url === url);
    if (same) return same.focus();
    const rank = client => (client.focused ? 0 : client.visibilityState === 'visible' ? 2 : 4) + (new URL(client.url).pathname.startsWith('/inbox') ? 0 : 1);
    const target = windows.filter(client => new URL(client.url).origin === self.location.origin).sort((a, b) => rank(a) - rank(b))[0];
    if (target) {
      const moved = await target.navigate(url).catch(() => null);
      if (moved) return moved.focus();
    }
    return self.clients.openWindow(url);
  }));
});
`;

/** The app as phones and desktop browsers install it; the Inbox shortcut only on a server with people (USERS_FILE). */
function manifest(inbox: boolean) {
  const shortcut = (name: string, url: string, description: string) => ({ name, url, description, icons: [{ src: '/_artifact/icon-192.png', sizes: '192x192', type: 'image/png' }] });
  return JSON.stringify({
    id: '/', name: 'Artifact Library', short_name: 'Artifacts', description: 'Published artifacts, every version, and what agents ask you.',
    start_url: '/', scope: '/', display: 'standalone', display_override: ['window-controls-overlay'], background_color: '#f6f8fc', theme_color: '#f6f8fc',
    icons: [
      { src: '/_artifact/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/_artifact/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/_artifact/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ],
    // One app window: opening the app, a shortcut or a captured link reuses the open window instead of adding one.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] }, handle_links: 'preferred',
    shortcuts: [shortcut('Library', '/', 'Every published artifact'), ...(inbox ? [shortcut('Inbox', '/inbox', 'What agents ask you')] : [])]
  });
}

/** Serves the service worker, the manifest and pwa.js. */
export function registerPwa(app: FastifyInstance, { inbox }: { inbox: boolean }) {
  const body = manifest(inbox);
  app.get('/_artifact/sw.js', (_request, reply) => reply.type('application/javascript; charset=utf-8').header('Service-Worker-Allowed', '/').header('Cache-Control', 'no-cache').send(serviceWorker));
  app.get('/_artifact/pwa.js', (_request, reply) => reply.type('application/javascript; charset=utf-8').header('Cache-Control', 'no-cache').send(pwaScript));
  app.get('/_artifact/manifest.webmanifest', (_request, reply) => reply.type('application/manifest+json').header('Cache-Control', 'no-cache').send(body));
}
