import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { buildApp } from '../src/app.js';
import { parseUsers } from '../src/identity.js';
import { vapidKeys } from '../src/push.js';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const browserAvailable = (() => { try { return existsSync(chromium.executablePath()); } catch { return false; } })();
const users = parseUsers({ users: [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }] });

/** A server on a free port with the shipped kit seeded (the inbox screen is built on it). */
async function serve(t: test.TestContext, options: Partial<Parameters<typeof buildApp>[0]>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'artifact-inbox-ui-'));
  const seedDir = path.join(dir, 'seed');
  await mkdir(path.join(seedDir, 'ref-plan', 'files'), { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<!doctype html><title>Plan</title>');
  const app = await buildApp({ dataDir: path.join(dir, 'data'), publicUrl: 'http://127.0.0.1', seedDir, ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });
  return { app, origin };
}

test('a browser picks who it is; that person answers, sends and talks to the agent; the other person sees none of it', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin } = await serve(t, { users });

  const sent = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: {
    to: 'alice', title: 'Pick a database for the shop', brief: 'The shop needs storage.', need: 'Choose the database.',
    questions: [{ id: 'db', title: 'Which database?', recommended: 'pg', options: [{ id: 'pg', label: 'Postgres' }, { id: 'lite', label: 'SQLite' }] },
      { id: 'note', type: 'text', title: 'Anything else?' }],
    from: { agent: 'claude-code', machine: 'devbox', project: 'shop' } } });
  assert.equal(sent.statusCode, 201, sent.body);
  const { id, slug } = sent.json();
  const saved = async (key: string) => { const r = await app.inject(`/api/v1/artifacts/${slug}/data/${key}`); return r.statusCode === 200 ? r.json() : undefined; };

  // A browser that has not picked anyone gets the picker, never an inbox.
  const fresh = await app.inject('/inbox/' + id);
  assert.equal(fresh.statusCode, 200);
  assert.match(fresh.body, /Who are you\?/);
  assert.doesNotMatch(fresh.body, /Pick a database/);

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const open = async (name: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(origin + '/inbox', { waitUntil: 'load' });
    await page.getByRole('heading', { name: 'Who are you?' }).waitFor();
    await page.getByRole('button', { name }).click();
    await page.locator('.ib-me', { hasText: name }).waitFor();
    return { page, errors };
  };
  const group = (page: Page, label: string) => page.locator('.ib-group', { has: page.getByRole('heading', { name: label }) });
  const refresh = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  // Bob's inbox holds nothing of Alice's.
  const bob = await open('Bob');
  await bob.page.getByText('Nothing needs you').waitFor();
  assert.equal(await bob.page.getByText('Pick a database').count(), 0);

  const { page, errors } = await open('Alice');
  const item = group(page, 'Needs your answer').locator('.ib-item', { hasText: 'Pick a database for the shop' });
  await item.waitFor();
  await item.click();
  assert.equal(new URL(page.url()).pathname, '/inbox/' + id);

  // Answering saves answer.<id> on the message's artifact, held until Send: the item still needs Alice.
  await page.getByRole('radio', { name: /Postgres/ }).click();
  await page.locator('.ib-bar', { hasText: '1 of 2 answered' }).waitFor();
  const answer = await saved('answer.db');
  assert.equal(answer.value.choice, 'pg');
  assert.equal(answer.held, true);
  assert.equal((await app.inject(`/api/v1/inbox/items/${id}`)).json().state, 'needs-you');

  // Send with a question open warns first; Send anyway sends after the undo window.
  await page.getByRole('button', { name: /^Send to Claude Code/ }).click();
  await page.locator('.ib-bar.warn', { hasText: '1 question is not answered' }).waitFor();
  await page.getByRole('button', { name: /Send anyway/ }).click();
  await page.locator('.ib-bar', { hasText: 'Sent to Claude Code' }).waitFor({ timeout: 15_000 });
  assert.deepEqual((({ answered, total, unanswered }) => ({ answered, total, unanswered }))((await saved('state.submitted')).value), { answered: 1, total: 2, unanswered: ['note'] });
  await group(page, 'Waiting on agent').locator('.ib-item', { hasText: 'Pick a database' }).waitFor();

  // The agent's reply shows up in the thread.
  const agentReply = await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, payload: { text: 'Postgres it is.', from: { agent: 'claude-code' } } });
  assert.equal(agentReply.statusCode, 201);
  assert.equal(await saved('comments.inbox'), undefined, 'an agent\'s own reply does not wake it');
  await refresh(page);
  await page.locator('.ib-thread .ib-bubble', { hasText: 'Postgres it is.' }).waitFor();
  await page.locator('.ib-bar', { hasText: 'Claude Code replied' }).waitFor();

  // Alice's reply in the thread wakes a waiting agent (the long-poll `artifact wait` uses) with comments.inbox.
  const since = new Date().toISOString();
  const waiting = fetch(`${origin}/api/v1/artifacts/${slug}/data?since=${encodeURIComponent(since)}&role=human&wait=20`).then(r => r.json());
  await page.getByRole('textbox', { name: 'Reply to Claude Code' }).fill('Also add a nightly backup.');
  await page.getByRole('button', { name: 'Send reply' }).click();
  const woke = await waiting as { documents: { key: string; value: { items: { text: string; role: string; author: string }[] } }[] };
  const thread = woke.documents.find(d => d.key === 'comments.inbox');
  assert.ok(thread, 'the wait returned the reply');
  assert.deepEqual(thread.value.items.map(i => [i.role, i.author, i.text]), [['human', 'Alice', 'Also add a nightly backup.']]);
  await page.locator('.ib-thread .ib-bubble', { hasText: 'Also add a nightly backup.' }).waitFor();

  // Marking it done is saved for the agent too.
  await page.locator('[data-detail]').focus();
  await page.keyboard.press('e');
  await page.locator('.ib-fold', { hasText: 'Done today' }).waitFor();
  assert.equal((await saved('state.inbox')).value.item, id);
  assert.deepEqual(errors, []);
  assert.deepEqual(bob.errors, []);
});

test('with push on, the inbox and the library both show the Notifications bell, on phones too', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 60_000
}, async t => {
  // One person: nobody picks, so the bell answers for that person straight away.
  const { origin } = await serve(t, { users: parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }), push: { ...vapidKeys(), subject: 'mailto:admin@example.com' } });
  // Full Chromium: the headless shell reports every notification permission as denied.
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  for (const [url, width] of [['/inbox', 1280], ['/inbox', 390], ['/', 390]] as const) {
    const page = await (await browser.newContext({ viewport: { width, height: 800 }, permissions: ['notifications'] })).newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(origin + url, { waitUntil: 'load' });
    const bell = page.locator('#push summary');
    await bell.waitFor();
    await bell.click();
    await page.locator('#push-status', { hasText: 'Get a notification on this device when an agent needs you.' }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Enable on this device' }).isVisible(), `${url} at ${width}px`);
    const panel = await page.locator('.push-panel').boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= width, `the panel fits the screen: ${url} at ${width}px`);
    // A click elsewhere closes it.
    await page.mouse.click(5, 700);
    await page.locator('.push-panel').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    await page.context().close();
  }
});

test('a rich brief shows its diagram, chart, table and image in the reading pane, on phones too', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin } = await serve(t, { users: parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }), libsDir: path.join(root, 'libs/dist') });
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  const brief = ['The import now runs in two steps.', '',
    '```mermaid', 'flowchart LR', '  upload[Upload] --> parse[Parse] --> store[(Store)]', '```', '',
    '```chart', JSON.stringify({ xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', name: 'Imports', data: [3, 7, 5] }] }), '```', '',
    '| Step | Seconds |', '|---|--:|', '| Parse | 12 |', '| Store | 4 |', '',
    '![The import screen](shots/import.png)'].join('\n');
  const rich = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', kind: 'info', title: 'How the import runs now', brief, need: 'Have a look.',
    images: [{ path: 'shots/import.png', data: pixel.toString('base64') }], from: { agent: 'claude-code' } } });
  assert.equal(rich.statusCode, 201, rich.body);
  const plain = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', kind: 'info', title: 'A plain note', brief: 'Nothing to draw.', need: 'Read it.', from: { agent: 'claude-code' } } });
  assert.equal(plain.statusCode, 201, plain.body);

  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  for (const width of [1280, 390]) {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(origin + '/inbox', { waitUntil: 'load' });
    const item = page.locator('.ib-item', { hasText: 'How the import runs now' });
    await item.waitFor();
    // The list preview reads as text: no Mermaid source or chart JSON.
    const preview = await item.locator('.ib-it-prev').textContent() ?? '';
    assert.match(preview, /The import now runs in two steps/);
    assert.doesNotMatch(preview, /flowchart|series|xAxis/);
    for (const pass of [1, 2]) {
      await page.locator('.ib-item', { hasText: 'How the import runs now' }).click();
      const brief = page.locator('.ib-brief');
      await brief.locator('.kit-diagram svg').first().waitFor({ timeout: 30_000 });
      assert.match(await brief.locator('.kit-diagram').textContent() ?? '', /Upload[\s\S]*Parse[\s\S]*Store/);
      await brief.locator('.kit-echarts[data-state="ready"]').waitFor({ timeout: 30_000 });
      assert.deepEqual(await brief.locator('tbody tr').allTextContents(), ['Parse12', 'Store4']);
      const img = brief.locator('figure img');
      await page.waitForFunction(el => el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0, await img.elementHandle());
      assert.equal(await brief.locator('figcaption').textContent(), 'The import screen');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}px (pass ${pass})`);
      // Another message and back: the pane draws the blocks again.
      if (width === 390) await page.goto(origin + '/inbox', { waitUntil: 'load' });
      else await page.locator('.ib-item', { hasText: 'A plain note' }).click();
      if (width !== 390) await page.locator('.ib-read h1', { hasText: 'A plain note' }).waitFor();
    }
    assert.deepEqual(errors, []);
    await page.context().close();
  }
});

test('two sessions of one project: rows and the item name each session, and the project filter narrows to one', {
  skip: !browserAvailable && 'Chromium is not installed', timeout: 120_000
}, async t => {
  const { app, origin } = await serve(t, { users: parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }) });
  for (const [title, session] of [['Pick a database', 'Storage layer'], ['Approve the login copy', 'Login form']]) {
    const sent = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', kind: 'info', title, brief: 'A note.', need: 'Read it.', from: { agent: 'claude-code', machine: 'devbox', project: 'shop', session } } });
    assert.equal(sent.statusCode, 201, sent.body);
  }
  const browser = await chromium.launch({ headless: true, channel: 'chromium' });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(origin + '/inbox', { waitUntil: 'load' });
  const row = page.locator('.ib-item', { hasText: 'Approve the login copy' });
  assert.equal(await row.locator('.ib-it-host').textContent(), 'Login form · devbox · shop');
  const filter = page.getByRole('combobox', { name: 'Project or session' });
  assert.deepEqual(await filter.locator('option').allTextContents(), ['All projects', 'shop', 'shop · Login form', 'shop · Storage layer']);
  await filter.selectOption({ label: 'shop · Login form' });
  await page.locator('.ib-item', { hasText: 'Pick a database' }).waitFor({ state: 'detached' });
  assert.equal(await page.locator('.ib-item').count(), 1);
  await row.click();
  assert.equal(await page.locator('.ib-from-who span').textContent(), 'Login form · devbox · shop');
  // Search finds a session by name.
  await page.goto(origin + '/inbox', { waitUntil: 'load' });
  await page.getByRole('searchbox', { name: 'Search messages' }).fill('storage layer');
  await page.locator('.ib-item', { hasText: 'Approve the login copy' }).waitFor({ state: 'detached' });
  assert.deepEqual(await page.locator('.ib-item .ib-it-title').allTextContents(), ['Pick a database']);
  // A long session name in the filter must not widen the list pane past its column on desktop.
  const long = await app.inject({ method: 'POST', url: '/api/v1/inbox/messages', payload: { to: 'alice', kind: 'info', title: 'Gallery review', brief: 'A note.', need: 'Read it.', from: { agent: 'claude-code', machine: 'devbox', project: 'shop', session: 'Gallery v3.1 review with commercial studio craft and tight framing' } } });
  assert.equal(long.statusCode, 201, long.body);
  const desk = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await desk.goto(origin + '/inbox', { waitUntil: 'load' });
  await desk.locator('.ib-item', { hasText: 'Gallery review' }).waitFor();
  const fit = await desk.evaluate(() => ({ list: document.querySelector('.ib-list')!.getBoundingClientRect().right, rows: Math.max(...[...document.querySelectorAll('.ib-item, [data-project]')].map(el => el.getBoundingClientRect().right)) }));
  assert.ok(fit.rows <= fit.list, `rows end at ${fit.rows}px, past the list pane at ${fit.list}px`);
  assert.deepEqual(errors, []);
});
