import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { parseUsers } from '../src/identity.js';
import { archive } from './helpers.js';

type App = Awaited<ReturnType<typeof buildApp>>;
const users = parseUsers({ users: [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }] });
// A browser carries the person it picked; a request without the cookie (the CLI, an agent) is nobody.
const alice = { cookie: 'artifact_person=alice' }, bob = { cookie: 'artifact_person=bob' };
const question = { id: 'db', title: 'Which database?', recommended: 'pg', options: [{ id: 'pg', label: 'Postgres' }, { id: 'lite', label: 'SQLite' }] };
const ask = (changes: Record<string, unknown> = {}) => ({
  to: 'alice', title: 'Pick a database', brief: 'The shop needs storage.\n\n- Postgres runs already\n- SQLite is simpler',
  need: 'Choose the database.', questions: [question], from: { agent: 'claude-code', machine: 'devbox', project: 'shop' }, ...changes
});

async function start(t: test.TestContext, withUsers: boolean | typeof users = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-inbox-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  // The kit the server ships is the kit/ of its seeded references.
  const seedDir = path.join(root, 'seed');
  await mkdir(path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<!doctype html><title>Plan</title>');
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'kit', 'kit.js'), 'window.Kit = {};');
  const app = await buildApp({ dataDir: path.join(root, 'data'), publicUrl: 'https://artifacts.example.com', seedDir, ...(withUsers ? { users: withUsers === true ? users : withUsers } : {}) });
  t.after(() => app.close());
  return app;
}
async function send(app: App, body: unknown, headers: Record<string, string> = {}) {
  return app.inject({ method: 'POST', url: '/api/v1/inbox/messages', headers, payload: body as object });
}
async function inboxOf(app: App, headers: Record<string, string>) {
  const response = await app.inject({ url: '/api/v1/inbox', headers });
  assert.equal(response.statusCode, 200, response.body);
  return response.json() as { items: { id: string; slug: string; kind: string; state: string; version: number; thread: { role: string; author: string }[] }[]; counts: Record<string, number> };
}
const stateOf = async (app: App, id: string) => (await app.inject(`/api/v1/inbox/items/${id}`)).json().state as string;

test('a message is a page anyone with the link opens; the inbox lists it only for its recipient, the library never', async t => {
  const app = await start(t);
  const sent = await send(app, ask({ key: 'db-choice' }));
  assert.equal(sent.statusCode, 201, sent.body);
  const { id, slug, to, url, version, updated } = sent.json();
  assert.match(slug, /^msg-[a-z2-7]{12}$/);
  assert.deepEqual({ id, to, url, version, updated }, { id: slug, to: 'alice', url: `https://artifacts.example.com/artifacts/${slug}/`, version: 1, updated: false });

  const mine = await inboxOf(app, alice);
  assert.deepEqual(mine.items.map(item => [item.id, item.kind, item.state]), [[slug, 'question', 'needs-you']]);
  assert.equal(mine.counts['needs-you'], 1);
  assert.equal((await inboxOf(app, bob)).items.length, 0);
  const anonymous = await app.inject('/api/v1/inbox');
  assert.equal(anonymous.statusCode, 401); assert.equal(anonymous.json().error.code, 'PERSON_REQUIRED');

  // Anyone with the slug opens the page and its saved data.
  for (const headers of [{}, alice, bob]) {
    const page = await app.inject({ url: `/artifacts/${slug}/_versions/1/index.html`, headers });
    assert.equal(page.statusCode, 200);
    assert.match(page.body, /Pick a database/);
    assert.match(page.body, /data-questions="[^"]*Which database\?/);
    assert.equal((await app.inject({ url: `/artifacts/${slug}/_versions/1/kit/kit.js`, headers })).statusCode, 200);
    assert.equal((await app.inject({ url: `/api/v1/artifacts/${slug}/data`, headers })).statusCode, 200);
  }

  // Never listed, searched or counted in tags (not even for its recipient): it lives in the inbox.
  assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/artifacts/${slug}`, payload: { tags: ['secret-tag'], expectedRevision: 1 } })).statusCode, 200);
  for (const headers of [{}, alice, bob]) {
    for (const query of ['', '?q=database', '?tag=secret-tag', '?archived=include']) {
      const slugs = (await app.inject({ url: '/api/v1/artifacts' + query, headers })).json().artifacts.map((a: { slug: string }) => a.slug);
      assert.ok(!slugs.includes(slug), `listed by /api/v1/artifacts${query}`);
    }
    assert.ok(!(await app.inject({ url: '/api/v1/tags', headers })).json().tags.some((t: { tag: string }) => t.tag === 'secret-tag'));
  }
});

test('the same key updates the same page, keeps the answers, and the state follows what the person sends', async t => {
  const app = await start(t);
  const first = (await send(app, ask({ key: 'db-choice' }))).json();
  // A held draft (instant sync off) is not sent yet: the item still needs the person.
  const draft = await app.inject({ method: 'PUT', url: `/api/v1/artifacts/${first.slug}/data/answer.db`, headers: { cookie: 'artifact_sync=hold' }, payload: { value: { choice: 'lite' } } });
  assert.equal(draft.statusCode, 200, draft.body);
  assert.equal(await stateOf(app, first.id), 'needs-you');
  await app.inject({ method: 'PUT', url: `/api/v1/artifacts/${first.slug}/data/state.submitted`, payload: { value: { answered: 1, total: 1 } } });
  assert.equal(await stateOf(app, first.id), 'waiting');

  const second = await send(app, ask({ key: 'db-choice', brief: 'The shop needs storage; Postgres is already backed up.' }));
  assert.equal(second.statusCode, 200, second.body);
  assert.deepEqual({ ...second.json(), url: undefined }, { id: first.id, slug: first.slug, to: 'alice', version: 2, updated: true, url: undefined });
  assert.match((await app.inject(`/artifacts/${first.slug}/_versions/2/index.html`)).body, /already backed up/);
  assert.equal((await app.inject(`/api/v1/artifacts/${first.slug}/data/answer.db`)).json().value.choice, 'lite');
  assert.equal(await stateOf(app, first.id), 'needs-you', 'a new version needs the person again');

  const done = await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${first.id}/done`, headers: alice });
  assert.equal(done.json().state, 'done');
  const third = (await send(app, ask({ key: 'db-choice' }))).json();
  assert.notEqual(third.slug, first.slug, 'a done item is not reopened');
  assert.deepEqual((await inboxOf(app, alice)).counts, { 'needs-you': 1, waiting: 0, done: 1, expired: 0 });

  const late = (await send(app, ask({ expires: '2000-01-01T00:00:00Z' }))).json();
  assert.equal(await stateOf(app, late.id), 'expired');
  const info = (await send(app, ask({ kind: 'info', questions: [], closesAfter: '2000-01-01T00:00:00Z' }))).json();
  assert.equal(await stateOf(app, info.id), 'done');
  const fyi = (await app.inject(`/api/v1/inbox/items/${(await send(app, ask({ kind: 'info', questions: [] }))).json().id}`)).json();
  assert.notEqual(fyi.state, 'done', 'an FYI without a closing time is open when sent');
  const hours = (Date.parse(fyi.closesAfter) - Date.now()) / 3600000;
  assert.ok(hours > 23.9 && hours <= 24, `an FYI without a closing time closes a day later, got ${hours} h`);
});

// Two one-pixel PNGs with different bytes.
const png = (pixel: string) => Buffer.from(pixel, 'base64');
const RED = png('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==');
const BLUE = png('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==');

test('the brief is Markdown: agent text stays text, and diagrams, charts, tables, code and images become kit blocks', async t => {
  const app = await start(t);
  const brief = [
    '## Options <script>alert(1)</script>', '',
    'Read [the plan](javascript:alert(1)) or [the docs](https://example.com/docs). <img src=x onerror=alert(1)>', '',
    '| Option | Cost |', '|---|--:|', '| Postgres | 12 |', '',
    '```sql', 'select 1 </pre><script>x()</script>', '```', '',
    '```mermaid', 'flowchart LR', '  A["</script><b>x</b>"] --> B', '```', '',
    '```chart', '{"xAxis":{"data":["a","b"]},"yAxis":{},"series":[{"type":"bar","data":[1,2]}],"tooltip":{"formatter":"<img src=x onerror=alert(1)>{b}<br/>{c}"}}', '```', '',
    '```chart', '{not json', '```', '',
    '![The schema](shots/schema.png)'
  ].join('\n');
  const sent = await send(app, ask({ brief, images: [{ path: 'shots/schema.png', data: RED.toString('base64') }] }));
  assert.equal(sent.statusCode, 201, sent.body);
  const { id, slug } = sent.json();
  const html = (await app.inject(`/api/v1/inbox/items/${id}`)).json().briefHtml as string;
  const page = (await app.inject(`/artifacts/${slug}/_versions/1/index.html`)).body;
  for (const rendered of [html, page]) {
    // Nothing the agent wrote becomes markup or a script URL.
    assert.doesNotMatch(rendered, /<script>alert|<img src=x|<b>x<\/b>|javascript:|<\/pre><script>/);
    assert.match(rendered, /<h3>Options &lt;script&gt;/);
    assert.match(rendered, /<a href="https:\/\/example\.com\/docs"[^>]*>the docs<\/a>/);
    assert.match(rendered, /<div class="table-wrap"><table><thead><tr><th>Option<\/th><th class="num">Cost<\/th><\/tr><\/thead><tbody><tr><td>Postgres<\/td><td class="num">12<\/td>/);
    assert.match(rendered, /<pre data-lang="sql" data-copy>select 1 &lt;\/pre&gt;&lt;script&gt;/);
    // Diagram source and chart option travel in attributes: kit blocks, never text in the page.
    const diagram = /<div class="brief-diagram" data-diagram="([^"]*)"><\/div>/.exec(rendered);
    assert.ok(diagram, 'a diagram block');
    assert.equal(JSON.parse(diagram[1]!.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&')).source, 'flowchart LR\n  A["</script><b>x</b>"] --> B');
    const chart = /<div class="chart-card"><div data-chart="([^"]*)"><\/div><\/div>/.exec(rendered);
    assert.ok(chart, 'a chart block');
    const option = JSON.parse(chart[1]!.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    assert.deepEqual(option.series, [{ type: 'bar', data: [1, 2] }]);
    assert.doesNotMatch(option.tooltip.formatter, /<img/, 'tooltip HTML cannot carry markup');
    assert.match(rendered, /class="kit-block-error">This chart could not be shown: its JSON does not parse/);
  }
  // The image is the message's own file: the pane uses the version's absolute URL, the page a relative one.
  assert.match(html, /<figure class="figure"><img src="\/artifacts\/msg-[a-z2-7]{12}\/_versions\/1\/media\/shots\/schema\.png" alt="The schema"[^>]*data-lightbox><figcaption>The schema<\/figcaption><\/figure>/);
  assert.match(page, /<img src="media\/shots\/schema\.png"/);
  const served = await app.inject(`/artifacts/${slug}/_versions/1/media/shots/schema.png`);
  assert.equal(served.statusCode, 200);
  assert.equal(served.headers['content-type'], 'image/png');
  assert.deepEqual(served.rawPayload, RED);
});

test('images travel with the message: each send replaces them, and a brief can only show images that are sent', async t => {
  const app = await start(t);
  const brief = 'Before and after:\n\n![Before](before.png)\n![After](after.png)';
  const first = await send(app, ask({ key: 'shots', brief, images: [{ path: 'before.png', data: RED.toString('base64') }, { path: 'after.png', data: RED.toString('base64') }] }));
  assert.equal(first.statusCode, 201, first.body);
  const { id, slug } = first.json();
  assert.match((await app.inject(`/api/v1/inbox/items/${id}`)).json().briefHtml, /<div class="brief-gallery" data-gallery="grid"><figure/);

  // The same key publishes a new version with this send's images only.
  const second = await send(app, ask({ key: 'shots', brief: '![After](after.png)', images: [{ path: 'after.png', data: BLUE.toString('base64') }] }));
  assert.equal(second.statusCode, 200, second.body);
  assert.equal(second.json().version, 2);
  assert.deepEqual((await app.inject(`/artifacts/${slug}/_versions/2/media/after.png`)).rawPayload, BLUE);
  assert.equal((await app.inject(`/artifacts/${slug}/_versions/2/media/before.png`)).statusCode, 404);
  assert.deepEqual((await app.inject(`/artifacts/${slug}/_versions/1/media/after.png`)).rawPayload, RED, 'earlier versions keep theirs');
  assert.match((await app.inject(`/api/v1/inbox/items/${id}`)).json().briefHtml, /\/_versions\/2\/media\/after\.png/);

  const refused = async (body: Record<string, unknown>, message: RegExp) => {
    const response = await send(app, ask(body));
    assert.equal(response.statusCode, 400, response.body);
    assert.match(response.json().error.message, message);
  };
  await refused({ brief: '![Missing](gone.png)' }, /shows gone\.png, but it was not sent/);
  await refused({ brief: '![Up](../secret.png)' }, /must be a \.png/);
  await refused({ brief: '![Vector](logo.svg)' }, /shows logo\.svg/);
  await refused({ brief: '![A](a.png)', images: [{ path: 'a.png', data: Buffer.from('<svg onload=alert(1)>').toString('base64') }] }, /a\.png is not a PNG image/);
  await refused({ brief: '![A](a.png)', images: [{ path: 'a.png', data: Buffer.concat([RED, Buffer.alloc(5 * 1024 * 1024)]).toString('base64') }] }, /larger than 5 MB/);
});

test('unknown recipients are refused with the valid ids; without a users file there is no inbox', async t => {
  const app = await start(t);
  const unknown = await send(app, ask({ to: 'carol' }));
  assert.equal(unknown.statusCode, 400);
  assert.equal(unknown.json().error.code, 'UNKNOWN_USER');
  assert.match(unknown.json().error.message, /alice, bob/);
  assert.ok((await app.inject('/api/v1/server')).json().capabilities.includes('inbox'));

  const off = await start(t, false);
  assert.equal((await send(off, ask())).statusCode, 404);
  assert.equal((await off.inject('/api/v1/inbox')).statusCode, 404);
  assert.ok(!(await off.inject('/api/v1/server')).json().capabilities.includes('inbox'));
});

test('a review points at an existing artifact; threads tell the person from the agent', async t => {
  const app = await start(t);
  const published = await app.inject({ method: 'POST', url: '/api/v1/artifacts', headers: { 'content-type': 'application/gzip', 'x-artifact-slug': 'release-plan' }, payload: await archive([{ name: 'index.html', content: '<!doctype html><title>Release plan</title>' }]) });
  assert.equal(published.statusCode, 201, published.body);
  const review = await app.inject({ method: 'POST', url: '/api/v1/inbox/reviews', payload: { to: 'alice', slug: 'release-plan', need: 'Approve the plan.', key: 'plan', from: { agent: 'opencode' } } });
  assert.equal(review.statusCode, 201, review.body);
  const { id, slug, url } = review.json();
  assert.match(id, /^rev-[a-z2-7]{12}$/);
  assert.deepEqual({ slug, url }, { slug: 'release-plan', url: 'https://artifacts.example.com/artifacts/release-plan/' });
  const again = (await app.inject({ method: 'POST', url: '/api/v1/inbox/reviews', payload: { to: 'alice', slug: 'release-plan', need: 'Approve v2.', key: 'plan' } })).json();
  assert.deepEqual([again.id, again.version, again.updated], [id, 2, true]);
  assert.deepEqual((await inboxOf(app, alice)).items.map(item => [item.id, item.kind]), [[id, 'review']]);

  const fromAgent = await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, payload: { text: 'Section 3 changed.', from: { agent: 'opencode' } } });
  assert.equal(fromAgent.statusCode, 201, fromAgent.body);
  assert.deepEqual([fromAgent.json().entry.role, fromAgent.json().entry.author], ['agent', 'opencode']);
  assert.equal((await app.inject('/api/v1/artifacts/release-plan/data/comments.inbox')).statusCode, 404, 'the agent\'s reply is not saved for it to wake on');
  const fromAlice = (await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, headers: alice, payload: { text: 'Looks good.' } })).json();
  assert.deepEqual([fromAlice.entry.role, fromAlice.entry.author, fromAlice.item.state], ['human', 'Alice', 'waiting']);
  // Her reply is also saved on the artifact, where `artifact wait` wakes on it and `artifact feedback` shows it.
  const saved = (await app.inject('/api/v1/artifacts/release-plan/data/comments.inbox')).json();
  assert.deepEqual([saved.role, saved.value.items.map((i: { text: string; author: string; item: string }) => [i.text, i.author, i.item])], ['human', [['Looks good.', 'Alice', id]]]);
  const done = await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/done`, headers: alice });
  assert.equal(done.json().state, 'done');
  assert.equal((await app.inject('/api/v1/artifacts/release-plan/data/state.inbox')).json().value.item, id);
});

test('the sender\'s session travels with the message and the agent\'s replies, trimmed like the other sender fields', async t => {
  const app = await start(t);
  const label = '  Fix the login form ' + 'x'.repeat(100);
  const sent = await send(app, ask({ from: { agent: 'claude-code', machine: 'devbox', project: 'shop', session: label } }));
  assert.equal(sent.statusCode, 201, sent.body);
  const { id, slug } = sent.json();
  const session = label.trim().slice(0, 80);
  const listed = (await app.inject({ url: '/api/v1/inbox', headers: alice })).json().items[0];
  assert.deepEqual(listed.from, { agent: 'claude-code', machine: 'devbox', project: 'shop', session });
  assert.equal((await app.inject(`/api/v1/inbox/items/${id}`)).json().from.session, session);
  assert.match((await app.inject(`/artifacts/${slug}/_versions/1/index.html`)).body, /from claude-code \(Fix the login form x+\) on devbox in shop/);

  const replied = (await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, payload: { text: 'Changed it.', from: { agent: 'claude-code', session: 'Login form' } } })).json();
  assert.deepEqual([replied.entry.author, replied.entry.session], ['claude-code', 'Login form']);
  // A blank session is none; a session that is not text is refused.
  const blank = (await send(app, ask({ from: { agent: 'claude-code', session: '  ' } }))).json();
  assert.equal((await app.inject(`/api/v1/inbox/items/${blank.id}`)).json().from.session, undefined);
  const wrong = await send(app, ask({ from: { agent: 'claude-code', session: 7 } }));
  assert.equal(wrong.statusCode, 400);
  assert.match(wrong.json().error.message, /from\.session must be text/);
});

test('inbox changes from another site are refused; same-origin pages and the CLI pass', async t => {
  const app = await start(t);
  const { id } = (await send(app, ask())).json();
  for (const url of [`/api/v1/inbox/items/${id}/thread`, `/api/v1/inbox/items/${id}/done`, '/api/v1/inbox/messages']) {
    const forged = await app.inject({ method: 'POST', url, headers: { ...alice, 'sec-fetch-site': 'cross-site' }, payload: { text: 'Approved' } });
    assert.equal(forged.statusCode, 403, url); assert.equal(forged.json().error.code, 'CROSS_SITE_REQUEST');
  }
  assert.equal(await stateOf(app, id), 'needs-you', 'nothing changed');
  assert.equal((await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, headers: { ...alice, 'sec-fetch-site': 'same-origin' }, payload: { text: 'Looks good.' } })).statusCode, 201);
  assert.equal((await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/done`, payload: {} })).statusCode, 200);
});

test('on a one-person server the inbox screen picks that person; the CLI still writes as an agent', async t => {
  const app = await start(t, parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }));
  const { id } = (await send(app, ask())).json();
  assert.equal((await inboxOf(app, {})).items.length, 1, 'every request sees the one person\'s inbox');
  const page = await app.inject('/inbox');
  assert.match(String(page.headers['set-cookie']), /^artifact_person=alice;/);
  const fromAgent = (await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, payload: { text: 'Done.', from: { agent: 'opencode' } } })).json();
  assert.deepEqual([fromAgent.entry.role, fromAgent.entry.author], ['agent', 'opencode']);
  const fromScreen = (await app.inject({ method: 'POST', url: `/api/v1/inbox/items/${id}/thread`, headers: { cookie: String(page.headers['set-cookie']).split(';')[0] }, payload: { text: 'Thanks.' } })).json();
  assert.deepEqual([fromScreen.entry.role, fromScreen.entry.author], ['human', 'Alice']);
});
