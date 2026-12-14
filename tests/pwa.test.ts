import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { chromium, type BrowserContext } from 'playwright';
import { buildApp } from '../src/app.js';
import { parseUsers } from '../src/identity.js';
import { archive } from './helpers.js';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const browserAvailable = (() => { try { return existsSync(chromium.executablePath()); } catch { return false; } })();
const users = parseUsers({ users: [{ id: 'alice', name: 'Alice' }] });

/** A server on a free port with the shipped kit seeded (the inbox screen is built on it). */
async function serve(t: test.TestContext, options: Partial<Parameters<typeof buildApp>[0]>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'artifact-pwa-'));
  const seedDir = path.join(dir, 'seed');
  await mkdir(path.join(seedDir, 'ref-plan', 'files'), { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<!doctype html><title>Plan</title>');
  const app = await buildApp({ dataDir: path.join(dir, 'data'), publicUrl: 'http://127.0.0.1', seedDir, ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  return { app, origin, dir };
}

test('the installed app offers the Inbox only on a server with people, and its worker may control the whole server', async t => {
  for (const [options, shortcuts] of [[{ users }, ['/', '/inbox']], [{}, ['/']]] as const) {
    const { app } = await serve(t, options);
    const manifest = (await app.inject('/_artifact/manifest.webmanifest')).json();
    assert.deepEqual(manifest.shortcuts.map((s: { url: string }) => s.url), shortcuts);
    assert.equal((await app.inject('/_artifact/sw.js')).headers['service-worker-allowed'], '/');
  }
});

test('the library and the inbox install as an app that leaves the API, saves, long-polls, ranges and share links alone and shows an offline page', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin, dir } = await serve(t, { users });
  const published = await app.inject({ method: 'POST', url: '/api/v1/artifacts', headers: { 'content-type': 'application/gzip', 'x-artifact-slug': 'notes', 'x-artifact-title': 'Notes' },
    payload: await archive([{ name: 'index.html', content: '<!doctype html><title>Notes</title><p>Notes</p>' }, { name: 'data.txt', content: '0123456789' }]) });
  assert.equal(published.statusCode, 201, published.body);
  const share = (await app.inject({ method: 'POST', url: '/api/v1/artifacts/notes/share' })).json();
  // Installability needs a profile that is not incognito.
  const context: BrowserContext = await chromium.launchPersistentContext(path.join(dir, 'profile'), { channel: 'chromium', viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = context.pages()[0] ?? await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  const cdp = await context.newCDPSession(page);
  for (const url of ['/', '/inbox']) {
    await page.goto(origin + url, { waitUntil: 'load' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [], `${url} installs`);
    assert.deepEqual((await cdp.send('Page.getAppManifest')).errors, []);
  }

  // With the worker in control, the page's requests reach the server as before.
  await page.goto(origin + '/artifacts/notes/', { waitUntil: 'load' });
  assert.ok(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'the worker controls artifact pages');
  const passed = await page.evaluate(async () => {
    const since = new Date().toISOString();
    const waiting = fetch('/api/v1/artifacts/notes/data?since=' + encodeURIComponent(since) + '&wait=10').then(r => r.json());
    await new Promise(resolve => setTimeout(resolve, 300));
    const saved = await fetch('/api/v1/artifacts/notes/data/answer.one', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'yes' }) });
    const woke = await waiting;
    const range = await fetch(location.pathname.replace(/[^/]*$/, '') + 'data.txt', { headers: { Range: 'bytes=2-4' } });
    return { saved: saved.status, woke: woke.documents.map((d: { key: string }) => d.key), range: [range.status, await range.text()] };
  });
  assert.deepEqual(passed, { saved: 200, woke: ['answer.one'], range: [206, '234'] });
  await page.goto(share.url.replace(/^https?:\/\/[^/]+/, origin), { waitUntil: 'load' });
  assert.equal(await page.textContent('p'), 'Notes', 'a share link opens');

  // Offline: page loads get the offline page; share links are not the worker's.
  await context.setOffline(true);
  await page.goto(origin + '/inbox', { waitUntil: 'load' });
  assert.equal(await page.textContent('h1'), "You're offline");
  await assert.rejects(page.goto(share.url.replace(/^https?:\/\/[^/]+/, origin)), 'a share link is left to the browser');
  await context.setOffline(false);
  assert.deepEqual(errors, []);
});

test('in the installed app the artifact toolbar leads back, the theme is shared and the icon shows what needs you', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin } = await serve(t, { users });
  const sent = (await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: {
    to: 'alice', title: 'Pick a database', brief: 'The shop needs storage.', need: 'Choose.',
    questions: [{ id: 'db', title: 'Which database?', options: [{ id: 'pg', label: 'Postgres' }, { id: 'lite', label: 'SQLite' }] }],
    from: { agent: 'claude-code', machine: 'devbox', project: 'shop' } } })).json();
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  const toolbar = (page: import('playwright').Page) => page.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.shadowRoot).flatMap(host => [...host.shadowRoot!.querySelectorAll('.row > *')].map(e => e.textContent!.trim())));
  const tracked = async (installed: boolean) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    // Records the icon badge; Chromium cannot emulate display-mode, so an installed app's window answers the app's question.
    await context.addInitScript(`window.badges = [];
      navigator.setAppBadge = n => { window.badges.push(n); return Promise.resolve(); }; navigator.clearAppBadge = () => { window.badges.push(0); return Promise.resolve(); };
      if (${installed}) { const real = window.matchMedia.bind(window); window.matchMedia = query => real(/display-mode:\\s*standalone/.test(query) ? 'all' : query); }`);
    return context.newPage();
  };

  const tab = await tracked(false);
  await tab.goto(`${origin}/artifacts/${sent.slug}/`, { waitUntil: 'load' });
  await tab.waitForFunction(() => [...document.querySelectorAll('*')].some(e => e.shadowRoot?.querySelector('.row')));
  assert.ok(!(await toolbar(tab)).includes('‹') && !(await toolbar(tab)).includes('Inbox'), 'a browser tab keeps its own toolbar');
  // A browser offering to install: the button prompts.
  await tab.goto(origin + '/', { waitUntil: 'load' });
  await tab.evaluate(`const offer = new Event('beforeinstallprompt', { cancelable: true }); offer.prompt = () => { window.prompted = true; return Promise.resolve(); }; dispatchEvent(offer);`);
  await tab.getByRole('button', { name: 'Install app' }).click();
  assert.ok(await tab.evaluate(() => (window as unknown as { prompted?: boolean }).prompted));
  await tab.context().close();

  const installed = await tracked(true);
  await installed.goto(`${origin}/inbox/${sent.id}`, { waitUntil: 'load' });
  await installed.waitForFunction(() => (window as unknown as { badges: number[] }).badges.includes(1));
  assert.ok(await installed.locator('#install').isHidden(), 'no Install app inside the app');
  // Opening the item's page stays in the app, where the toolbar leads back to the inbox.
  await installed.getByRole('link', { name: 'Open as a page' }).click();
  await installed.waitForURL(/\/artifacts\//);
  await installed.waitForFunction(() => [...document.querySelectorAll('*')].some(e => e.shadowRoot?.querySelector('.row a[href="/inbox"]')));
  assert.deepEqual((await toolbar(installed)).slice(0, 3), ['‹', 'Library', 'Inbox']);
  await installed.evaluate(() => ([...document.querySelectorAll('*')].find(e => e.shadowRoot)!.shadowRoot!.querySelector('.back') as HTMLButtonElement).click());
  await installed.waitForURL(url => url.pathname.startsWith('/inbox'));

  // One theme choice for the library and the inbox, with the browser's bar to match.
  await installed.goto(origin + '/', { waitUntil: 'load' });
  const light = await installed.locator('meta[name="theme-color"]').first().getAttribute('content');
  await installed.locator('[data-theme-toggle]').click(); // system → light
  await installed.locator('[data-theme-toggle]').click(); // light → dark
  await installed.goto(origin + '/inbox', { waitUntil: 'load' });
  await installed.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  await installed.waitForFunction(before => document.querySelector('meta[name="theme-color"]')!.getAttribute('content') !== before, light);
  await installed.goto(origin + '/', { waitUntil: 'load' });
  assert.equal(await installed.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'the library opens dark before its script runs');
  // Artifact pages color the app's title bar too: dark with the dark theme, light again when the page switches.
  await installed.goto(`${origin}/artifacts/${sent.slug}/`, { waitUntil: 'load' });
  const barColor = () => installed.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? '');
  const dark = (hex: string) => /^#[0-9a-f]{6}$/.test(hex) && [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0) < 200;
  await installed.waitForFunction(() => /^#/.test(document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? ''));
  assert.ok(dark(await barColor()), `an artifact page in the dark theme paints the bar dark, got ${await barColor()}`);
  await installed.evaluate(() => { document.documentElement.setAttribute('data-theme', 'light'); document.dispatchEvent(new CustomEvent('kit:theme')); });
  await installed.waitForFunction(() => !/^#[0-2]/.test(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')!));
  assert.ok(!dark(await barColor()), `light again after the switch, got ${await barColor()}`);
});

test('Ctrl+K goes to an artifact or an inbox item from the library, the inbox and artifact pages, and leaves a page its own Ctrl+K', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin } = await serve(t, { users });
  const publish = async (slug: string, title: string, content: string) => assert.equal((await app.inject({ method: 'POST', url: '/api/v1/artifacts',
    headers: { 'content-type': 'application/gzip', 'x-artifact-slug': slug, 'x-artifact-title': title }, payload: await archive([{ name: 'index.html', content }]) })).statusCode, 201);
  await publish('notes', 'Field notes', '<!doctype html><title>Field notes</title><p>Notes</p>');
  await publish('own-keys', 'Own keys', `<!doctype html><title>Own keys</title><script>addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); document.title = 'own'; } });</script><p>Keys</p>`);
  const sent = (await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: {
    to: 'alice', title: 'Pick a database', brief: 'The shop needs storage.', need: 'Choose.',
    questions: [{ id: 'db', title: 'Which database?', options: [{ id: 'pg', label: 'Postgres' }, { id: 'lite', label: 'SQLite' }] }],
    from: { agent: 'claude-code', machine: 'devbox', project: 'shop' } } })).json();
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  const option = (text: string) => page.locator('artifact-switcher [role=option]', { hasText: text });
  const go = async (query: string, first: string, url: RegExp) => {
    await page.keyboard.press('ControlOrMeta+k');
    await option('Library').waitFor();
    await page.keyboard.type(query);
    await page.locator('artifact-switcher [role=option][aria-selected=true]', { hasText: first }).waitFor();
    await Promise.all([page.waitForURL(url), page.keyboard.press('Enter')]);
  };

  // From the library: what needs you is offered before anything is typed; typing finds an artifact.
  await page.goto(origin + '/', { waitUntil: 'load' });
  await page.keyboard.press('ControlOrMeta+k');
  await option('Pick a database').waitFor();
  await page.keyboard.press('Escape');
  await go('field', 'Field notes', /\/artifacts\/notes\//);
  // From an artifact page: an inbox item, found by its title.
  await go('database', 'Pick a database', new RegExp(`/inbox/${sent.id}$`));

  // In the inbox, typing in the palette never reaches the inbox's own keys (e marks an item done).
  await page.locator('.ib-item').first().waitFor();
  await page.keyboard.press('ControlOrMeta+k');
  await option('Library').waitFor();
  await page.keyboard.type('e');
  await page.keyboard.press('Escape');
  assert.equal((await app.inject('/api/v1/inbox')).json().items[0].state, 'needs-you');

  // A page that answers Ctrl+K itself keeps it.
  await page.goto(origin + '/artifacts/own-keys/', { waitUntil: 'load' });
  await page.waitForFunction(() => (window as unknown as { __artifactSwitcher?: boolean }).__artifactSwitcher);
  await page.keyboard.press('ControlOrMeta+k');
  await page.waitForFunction(() => document.title === 'own');
  assert.equal(await page.locator('artifact-switcher dialog[open]').count(), 0);
  assert.deepEqual(errors, []);
});

test('a notification click brings an open window to the item instead of opening another', async t => {
  const { app, origin } = await serve(t, {});
  const worker = (await app.inject('/_artifact/sw.js')).body;
  type Window = { url: string; focused: boolean; visibilityState: string; went?: string; raised?: boolean };
  const click = async (windows: Window[], url: string) => {
    const handlers: Record<string, (event: unknown) => void> = {}, opened: string[] = [];
    const clients = windows.map(w => Object.assign(w, {
      navigate(to: string) { w.went = to; w.url = to; return Promise.resolve(w); }, focus() { w.raised = true; return Promise.resolve(w); }
    }));
    vm.runInNewContext(worker, { URL, self: { addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; }, location: new URL(origin),
      clients: { matchAll: async () => clients, openWindow: async (to: string) => { opened.push(to); } } } });
    let done: Promise<unknown> = Promise.resolve();
    handlers.notificationclick!({ notification: { close() {}, data: { url } }, waitUntil(promise: Promise<unknown>) { done = promise; } });
    await done;
    return opened;
  };
  const item = origin + '/inbox/msg-1';
  const library = { url: origin + '/', focused: true, visibilityState: 'visible' }, artifact = { url: origin + '/artifacts/notes/', focused: false, visibilityState: 'hidden' };
  assert.deepEqual(await click([artifact, library], '/inbox/msg-1'), [], 'no new window');
  assert.deepEqual([library.went, library.raised, artifact.went], [item, true, undefined], 'the window in front goes to the item');
  const showing = { url: item, focused: false, visibilityState: 'hidden' };
  assert.deepEqual(await click([{ url: origin + '/', focused: true, visibilityState: 'visible' }, showing], '/inbox/msg-1'), []);
  assert.deepEqual([showing.went, showing.raised], [undefined, true], 'a window already showing the item comes forward as it is');
  assert.deepEqual(await click([], '/inbox/msg-1'), [item], 'with no window open, one opens');
});
