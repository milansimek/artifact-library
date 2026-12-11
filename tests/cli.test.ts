import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { archive } from './helpers.js';

const exec = promisify(execFile);
test('CLI publish/update/check/download/diff/retry lifecycle with real HTTP streams', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-cli-'));
  const app = await buildApp({ dataDir: path.join(root, 'server'), publicUrl: 'http://localhost:3000' });
  let dropResponses = 0;
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.method === 'POST' && dropResponses > 0) { dropResponses--; reply.raw.destroy(); }
    return payload;
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address !== 'string');
  const server = `http://127.0.0.1:${address.port}`;
  const env = { ...process.env, FORCE_COLOR: '1', ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  const invalidUpload = await fetch(server + '/api/v1/artifacts', { method: 'POST', headers: { 'Content-Type': 'application/gzip' }, body: await archive([{ name: '../outside', content: 'x' }]) });
  assert.equal(invalidUpload.status, 400);
  assert.equal((await invalidUpload.json() as { error: { code: string } }).error.code, 'INVALID_ARCHIVE_PATH');
  dropResponses = 1;
  async function cli(args: string[], exit = 0) {
    try {
      const result = await exec(process.env.ARTIFACT_TEST_BINARY ?? process.execPath, [...(process.env.ARTIFACT_TEST_BINARY ? [] : ['--import', 'tsx', 'src/cli.ts']), ...args, '--json'], { env });
      assert.equal(exit, 0); return JSON.parse(result.stdout);
    } catch (error) {
      const failure = error as Error & { code: number; stdout: string; stderr: string };
      if (failure.code === undefined) throw error;
      assert.equal(failure.code, exit, failure.stderr);
      return JSON.parse(failure.stdout || failure.stderr);
    }
  }
  const source = path.join(root, 'report'); await mkdir(path.join(source, 'assets'), { recursive: true });
  await writeFile(path.join(source, 'index.html'), '<body>first</body>');
  await writeFile(path.join(source, 'details.html'), '<h1>Details</h1>');
  await writeFile(path.join(source, 'assets/a.txt'), 'asset');
  await writeFile(path.join(source, '.artifactignore'), 'ignored.txt\n');
  await writeFile(path.join(source, 'ignored.txt'), 'do not publish');
  const first = await cli(['publish', source, '--slug', 'cli-report', '--title', 'A report']);
  assert.equal(first.version, 1);
  assert.equal((await cli(['check', source])).localChanged, false);
  assert.equal((await cli(['list'])).artifacts.length, 1);
  assert.equal((await cli(['revisions', 'cli-report'])).versions.length, 1);
  const old = path.join(root, 'old');
  await cli(['download', 'cli-report', '--out', old]);
  assert.equal(await readFile(path.join(old, 'index.html'), 'utf8'), '<body>first</body>');
  assert.ok(!(await readdir(old)).includes('ignored.txt'));
  await writeFile(path.join(source, 'index.html'), '<body>second</body>');
  await rm(path.join(source, 'details.html'));
  assert.equal((await cli(['check', source])).localChanged, true);
  assert.equal((await cli(['update', 'cli-report', source])).version, 2);
  assert.equal((await cli(['update', 'cli-report', source])).unchanged, true);
  const check = await cli(['check', old], 10); assert.equal(check.newerAvailable, true); assert.equal(check.localChanged, false);
  await writeFile(path.join(old, 'index.html'), '<body>stale changes</body>');
  assert.equal((await cli(['update', 'cli-report', old], 2)).error.code, 'REVISION_CONFLICT');
  const operations = await readdir(path.join(root, 'state', 'operations'));
  const receiptKey = (await Promise.all(operations.map(async key => ({ key, value: JSON.parse(await readFile(path.join(root, 'state', 'operations', key, 'operation.json'), 'utf8')) })))).find(x => x.value.result?.version === 2)!.key;
  assert.equal((await cli(['retry', receiptKey])).version, 2);
  assert.equal((await cli(['revisions', 'cli-report'])).versions.length, 2);
  const diff = await cli(['diff', 'cli-report', '--from', '1', '--to', '2', '--text']);
  assert.ok(diff.changes.some((c: { path: string; change: string }) => c.path === 'details.html' && c.change === 'removed'));
  assert.match(diff.patches.find((p: { path: string }) => p.path === 'index.html').patch, /second/);
  assert.equal((await cli(['diff', 'cli-report', '--local', source])).changes.length, 0);
  assert.equal((await cli(['download', 'cli-report', '--out', old], 1)).error.code, 'DESTINATION_EXISTS');
  await cli(['download', 'cli-report', '--out', old, '--overwrite']);
  assert.equal((await readdir(old)).includes('details.html'), false);
  assert.equal(await readFile(path.join(old, 'index.html'), 'utf8'), '<body>second</body>');
  assert.equal((await cli(['check', old])).localChanged, false);
  // Commit succeeds remotely but every response is lost. Manual retry must recover v3, not create v4.
  await writeFile(path.join(source, 'index.html'), '<body>third</body>');
  dropResponses = 3;
  const lost = await cli(['update', 'cli-report', source], 1);
  assert.equal(lost.error.code, 'TRANSFER_FAILED');
  const key = /artifact retry ([a-f0-9-]+)/.exec(lost.error.message)![1];
  assert.equal((await cli(['retry', key])).version, 3);
  assert.equal((await cli(['revisions', 'cli-report'])).versions.length, 3);
  await symlink('/etc/passwd', path.join(source, 'bad-link'));
  assert.equal((await cli(['update', 'cli-report', source], 1)).error.code, 'SYMLINK_NOT_ALLOWED');
  assert.equal((await cli(['unknown-command'], 1)).error.code, 'INVALID_ARGUMENTS');
  await rm(path.join(source, 'bad-link'));
  const edited = await cli(['metadata','set','cli-report','--title','Updated report','--description','Searchable summary for operators.','--expected-revision','3']);
  assert.equal(edited.revision,4);assert.equal(edited.latestVersion,3);
  assert.equal((await cli(['revisions','cli-report'])).versions.length,3);
  assert.equal((await cli(['check',source])).metadataChanged,true);
  assert.equal((await cli(['update','cli-report',source],2)).error.code,'REVISION_CONFLICT');
  assert.equal((await cli(['search','updated summary'])).artifacts[0].slug,'cli-report');
  assert.equal((await cli(['recent','--since','7d'])).artifacts[0].slug,'cli-report');
  const diagnostic=await cli(['doctor']);assert.equal(diagnostic.compatible,true);assert.equal(diagnostic.serverSource,'ARTIFACT_SERVER_URL');
  assert.match((await cli(['open','cli-report','--version','2','--print'])).url,/_versions\/2\/$/);
  const fresh=path.join(root,'fresh');await cli(['download','cli-report','--out',fresh]);
  assert.equal((await cli(['check',fresh])).trackedRevision,4);
  assert.equal((await cli(['check',fresh])).metadataChanged,false);
  await cli(['publish',source,'--slug','second-report','--title','Zebra report','--description','Another example']);
  const firstPage=await cli(['list','--sort','title','--limit','1']);assert.equal(firstPage.artifacts.length,1);assert.ok(firstPage.nextCursor);
  const secondPage=await cli(['list','--sort','title','--limit','1','--cursor',firstPage.nextCursor]);assert.equal(secondPage.artifacts.length,1);assert.equal(secondPage.nextCursor,null);
  assert.equal((await cli(['list','--sort','title','--limit','1','--all'])).artifacts.length,2);
  const skill=path.join(root,'skill');await cli(['skill','install','--path',skill]);
  assert.match(await readFile(path.join(skill,'SKILL.md'),'utf8'),/Previews are made by the server/);
  assert.equal((await cli(['skill','install','--path',skill],1)).error.code,'DESTINATION_EXISTS');
});

test('CLI data and feedback commands read and answer what readers saved', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-cli-data-'));
  const app = await buildApp({ dataDir: path.join(root, 'server'), publicUrl: 'http://localhost:3000' });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address !== 'string');
  const server = `http://127.0.0.1:${address.port}`;
  const env = { ...process.env, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  const run = async (args: string[], json = true) => {
    const result = await exec(process.env.ARTIFACT_TEST_BINARY ?? process.execPath, [...(process.env.ARTIFACT_TEST_BINARY ? [] : ['--import', 'tsx', 'src/cli.ts']), ...args, ...(json ? ['--json'] : [])], { env });
    return json ? JSON.parse(result.stdout) : result.stdout;
  };
  const site = path.join(root, 'site'); await mkdir(site);
  await writeFile(path.join(site, 'index.html'), '<title>Questions</title><body>q</body>');
  await run(['publish', site, '--slug', 'questions']);
  // A reader answers and comments on the page.
  await fetch(`${server}/api/v1/artifacts/questions/data/answer.toolbar`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: { choice: 'collapsed', choiceLabel: 'Start collapsed' }, author: 'Milan' }) });
  await fetch(`${server}/api/v1/artifacts/questions/data/comments.general/items`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { text: 'Looks good' }, author: 'Milan' }) });
  const feedback = await run(['feedback', 'questions']);
  assert.equal(feedback.documents.length, 2);
  assert.equal(feedback.version, 1);
  const text = await run(['feedback', 'questions'], false);
  assert.match(text, /answer\.toolbar/); assert.match(text, /Start collapsed/); assert.match(text, /Milan/); assert.match(text, /Looks good/);
  const reply = await run(['data', 'append', 'questions', 'comments.general', '--item', '{"text":"Thanks, shipping it."}', '--author', 'Claude Code']);
  assert.equal(reply.item.role, 'agent');
  const thread = await run(['data', 'get', 'questions', 'comments.general']);
  assert.equal(thread.value.items.length, 2);
  const resolved = await run(['data', 'update-item', 'questions', 'comments.general', thread.value.items[0].id, '--changes', '{"resolved":true}']);
  assert.equal(resolved.item.resolved, true);
  const state = await run(['data', 'set', 'questions', 'state.run', '--value', '{"status":"running"}', '--expected-revision', '0']);
  assert.equal(state.revision, 1);
  assert.equal((await run(['data', 'list', 'questions', '--prefix', 'state.'])).documents.length, 1);
  await assert.rejects(run(['data', 'set', 'questions', 'state.run', '--value', '{}', '--expected-revision', '0']), (error: { code: number }) => error.code === 2);
  await run(['data', 'delete', 'questions', 'state.run']);
  assert.equal((await run(['data', 'list', 'questions', '--since', '1h'])).documents.length, 2);
});

test('CLI wait returns when a reader saves something, ignores agent writes, times out, and waits for submit', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-cli-wait-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await listening(t, root, 'server');
  const env = { ...process.env, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  const run = runner(env);
  const save = (key: string, body: unknown, items = false) => fetch(`${server}/api/v1/artifacts/questions/data/${key}${items ? '/items' : ''}`, { method: items ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const site = path.join(root, 'site'); await mkdir(site);
  await writeFile(path.join(site, 'index.html'), '<title>Questions</title><body>q</body>');
  await run(['publish', site, '--slug', 'questions']);
  // Started before anyone answers; the agent's own reply does not end it.
  const waiting = run(['wait', 'questions', '--timeout', '30s']);
  await new Promise(resolve => setTimeout(resolve, 1500));
  await run(['data', 'set', 'questions', 'state.run', '--value', '{"step":1}']);
  await save('comments.general', { item: { text: 'Please add a summary' }, author: 'Milan' }, true);
  const first = await waiting;
  assert.equal(first.status, 'ready');
  assert.deepEqual(first.documents.map((d: { key: string }) => d.key), ['comments.general']);
  assert.equal(first.cursor, first.documents[0].updatedAt);
  // Nothing after the cursor: exit 4 with the same cursor to continue from.
  const idle = await run(['wait', 'questions', '--since', first.cursor, '--timeout', '1s'], 4);
  assert.equal(idle.status, 'timeout'); assert.equal(idle.cursor, first.cursor);
  // Without --since it starts at the latest version, so feedback saved before the wait began is not missed.
  assert.equal((await run(['wait', 'questions', '--timeout', '5s'])).documents.length, 1);
  // --until submitted keeps waiting through single answers and returns the whole round on "I'm done".
  const submitted = run(['wait', 'questions', '--since', first.cursor, '--until', 'submitted', '--timeout', '30s']);
  await new Promise(resolve => setTimeout(resolve, 1500));
  await save('answer.toolbar', { value: { choice: 'collapsed' }, author: 'Milan' });
  await new Promise(resolve => setTimeout(resolve, 1000));
  await save('state.submitted', { value: { answered: 1, total: 1 }, author: 'Milan' });
  const round = await submitted;
  assert.deepEqual(round.documents.map((d: { key: string }) => d.key), ['answer.toolbar', 'state.submitted']);
  const text = await run(['wait', 'questions', '--since', first.cursor, '--timeout', '5s'], 0, {}, false);
  assert.match(text, /answer\.toolbar/); assert.match(text, /artifact wait questions --since /);
  await run(['wait', 'questions', '--timeout', 'soon'], 1);
  // A reader with instant sync off: held saves do not end the wait; their "Send to agent" returns everything.
  const sentRound = run(['wait', 'questions', '--since', round.cursor, '--timeout', '30s']);
  const held = (key: string, body: unknown) => fetch(`${server}/api/v1/artifacts/questions/data/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: 'artifact_sync=hold' }, body: JSON.stringify(body) });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await held('answer.layout', { value: { choice: 'grid' }, author: 'Milan' });
  await new Promise(resolve => setTimeout(resolve, 1500));
  const draft = await run(['feedback', 'questions', '--since', round.cursor], 0, {}, false);
  assert.match(draft, /answer\.layout .*not sent yet/);
  await held('state.sent', { value: { changes: 1 }, author: 'Milan' });
  const sent = await sentRound;
  assert.deepEqual(sent.documents.map((d: { key: string }) => d.key), ['answer.layout', 'state.sent']);
  assert.doesNotMatch(await run(['feedback', 'questions'], 0, {}, false), /not sent yet/);
  // --until any ignores the reader's choice.
  const anyRound = run(['wait', 'questions', '--since', sent.cursor, '--until', 'any', '--timeout', '30s']);
  await new Promise(resolve => setTimeout(resolve, 1500));
  await held('answer.layout', { value: { choice: 'list' }, author: 'Milan' });
  assert.equal((await anyRound).documents[0].held, true);
});

test('CLI profiles isolate servers, preserve legacy config, and pin upload retries', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-profiles-'));
  const a = await buildApp({ dataDir: path.join(root, 'business'), publicUrl: 'http://business.test' });
  const b = await buildApp({ dataDir: path.join(root, 'personal'), publicUrl: 'http://personal.test' });
  let lostResponses = 0;
  a.addHook('onSend', async (request, reply, payload) => {
    if (request.method === 'POST' && lostResponses > 0) { lostResponses--; reply.raw.destroy(); }
    return payload;
  });
  await a.listen({ host: '127.0.0.1', port: 0 });
  await b.listen({ host: '127.0.0.1', port: 0 });
  const addressA = a.server.address(), addressB = b.server.address();
  assert.ok(addressA && typeof addressA !== 'string' && addressB && typeof addressB !== 'string');
  const business = `http://127.0.0.1:${addressA.port}`, personal = `http://127.0.0.1:${addressB.port}`;
  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: '1', ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state') };
  delete env.ARTIFACT_SERVER_URL;
  t.after(async () => { await a.close(); await b.close(); await rm(root, { recursive: true, force: true }); });
  async function run(args: string[], exit = 0, overrides: NodeJS.ProcessEnv = {}) {
    let stdout: string;
    try {
      const result = await exec(process.env.ARTIFACT_TEST_BINARY ?? process.execPath, [...(process.env.ARTIFACT_TEST_BINARY ? [] : ['--import', 'tsx', 'src/cli.ts']), ...args, '--json'], { env: { ...env, ...overrides } });
      assert.equal(exit, 0, args.join(' ')); stdout = result.stdout;
    } catch (error) {
      const failure = error as Error & { code?: number; stdout: string; stderr: string };
      if (failure.code === undefined) throw error;
      assert.equal(failure.code, exit, failure.stderr); stdout = failure.stdout || failure.stderr;
    }
    return JSON.parse(stdout);
  }
  await run(['config', 'set', 'server', business]);
  assert.equal((await run(['doctor'])).serverSource, 'saved configuration');
  await run(['profile', 'add', 'business', business + '/']);
  await run(['profile', 'add', 'personal', personal]);
  assert.equal((await run(['profile', 'add', 'personal', personal], 1)).error.code, 'PROFILE_EXISTS');
  assert.equal((await run(['profile', 'add', 'default', personal], 1)).error.code, 'INVALID_PROFILE_NAME');
  assert.equal((await run(['profile', 'add', '../invalid', personal], 1)).error.code, 'INVALID_PROFILE_NAME');
  assert.equal((await run(['profile', 'add', 'bad-url', 'not-a-url'], 1)).error.code, 'INVALID_SERVER');
  assert.equal((await run(['profile', 'list'])).profiles.length, 2);
  await run(['profile', 'use', 'personal']);
  const selected = await run(['doctor']);
  assert.equal(selected.serverUrl, personal); assert.equal(selected.profile, 'personal'); assert.equal(selected.serverSource, 'profile personal');
  assert.equal((await run(['doctor'], 0, { ARTIFACT_SERVER_URL: business })).serverUrl, business);
  assert.equal((await run(['doctor', '--profile', 'personal'], 0, { ARTIFACT_SERVER_URL: business })).serverUrl, personal);
  assert.equal((await run(['--profile', 'business', 'doctor'])).serverUrl, business);
  assert.equal((await run(['--server', business, 'doctor'], 0, { ARTIFACT_SERVER_URL: personal })).serverUrl, business);
  assert.equal((await run(['doctor', '--profile', 'missing'], 1)).error.code, 'PROFILE_NOT_FOUND');
  assert.equal((await run(['doctor', '--profile', 'business', '--server', personal], 1)).error.code, 'INVALID_ARGUMENTS');
  assert.equal((await run(['profile', 'remove', 'personal'], 1)).error.code, 'PROFILE_ACTIVE');
  await run(['config', 'set', 'server', business]);
  const legacy = await run(['config', 'show']); assert.equal(legacy.activeProfile, undefined); assert.equal(legacy.profiles.personal, personal);
  await run(['profile', 'use', 'business']);

  const site = path.join(root, 'work'), personalSite = path.join(root, 'personal-work');
  for (const directory of [site, personalSite]) { await mkdir(directory); await writeFile(path.join(directory, 'index.html'), '<title>Project</title><h1>Original</h1>'); }
  await run(['publish', site, '--slug', 'shared-slug']);
  await run(['publish', personalSite, '--slug', 'shared-slug', '--profile', 'personal']);
  assert.equal((await run(['list', '--profile', 'business'])).artifacts.length, 1);
  assert.equal((await run(['list', '--profile', 'personal'])).artifacts.length, 1);
  assert.equal((await run(['check', site, '--profile', 'personal'], 1)).error.code, 'SERVER_MISMATCH');
  assert.equal((await run(['diff', 'shared-slug', '--local', site, '--profile', 'personal'], 1)).error.code, 'SERVER_MISMATCH');
  assert.equal((await run(['update', 'shared-slug', site, '--profile', 'personal'], 1)).error.code, 'SERVER_MISMATCH');
  assert.equal((await run(['update', 'shared-slug', site, '--profile', 'personal', '--expected-revision', '1'], 1)).error.code, 'SERVER_MISMATCH');
  assert.equal((await run(['download', 'shared-slug', '--out', site, '--overwrite', '--profile', 'personal'], 1)).error.code, 'SERVER_MISMATCH');

  // Newly added saved-data commands inherit profile selection, including nested flags.
  await run(['data', 'set', 'shared-slug', 'state.profile', '--value', '{"server":"personal"}', '--profile', 'personal']);
  assert.equal((await run(['feedback', 'shared-slug', '--profile', 'business'])).documents.length, 0);
  assert.equal((await run(['feedback', 'shared-slug', '--profile', 'personal'])).documents.length, 1);
  await writeFile(path.join(site, 'index.html'), '<h1>Business update</h1>');
  lostResponses = 3;
  const lost = await run(['update', 'shared-slug', site, '--profile', 'business'], 1);
  const key = /artifact retry ([a-f0-9-]+)/.exec(lost.error.message)![1];
  await run(['profile', 'use', 'personal']);
  assert.equal((await run(['retry', key, '--profile', 'personal'])).version, 2);
  assert.equal((await run(['info', 'shared-slug', '--profile', 'business'])).latestVersion, 2);
  assert.equal((await run(['info', 'shared-slug', '--profile', 'personal'])).latestVersion, 1);
  assert.equal((await run(['check', site, '--profile', 'business'])).localChanged, false);
  await run(['update', 'shared-slug', site, '--profile', 'personal', '--allow-server-change', '--expected-revision', '1']);
  assert.equal((await run(['check', site, '--profile', 'personal'])).localChanged, false);
  assert.equal((await run(['check', site, '--profile', 'business'], 1)).error.code, 'SERVER_MISMATCH');

  await run(['profile', 'use', 'default']);
  assert.equal((await run(['doctor'])).serverUrl, business);
  await run(['profile', 'remove', 'personal']);
  assert.equal((await run(['profile', 'use', 'personal'], 1)).error.code, 'PROFILE_NOT_FOUND');
  // Fallback to tracked endpoint still works when there is no configured endpoint.
  await writeFile(path.join(root, 'config', 'config.json'), '{}');
  assert.equal((await run(['check', personalSite], 10)).slug, 'shared-slug');
  assert.equal((await run(['doctor'], 1)).error.code, 'SERVER_NOT_CONFIGURED');
});

/* 0.4.0: write tokens per server, archive/restore/purge, limits pre-check, skill presets and the MCP server. */
async function listening(t: test.TestContext, root: string, name: string, options: Partial<Parameters<typeof buildApp>[0]> = {}) {
  const app = await buildApp({ dataDir: path.join(root, name), publicUrl: 'http://localhost:3000', ...options });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address !== 'string');
  t.after(() => app.close());
  return `http://127.0.0.1:${address.port}`;
}
function runner(env: NodeJS.ProcessEnv) {
  return async function run(args: string[], exit = 0, overrides: NodeJS.ProcessEnv = {}, json = true) {
    let stdout: string;
    try {
      const result = await exec(process.env.ARTIFACT_TEST_BINARY ?? process.execPath, [...(process.env.ARTIFACT_TEST_BINARY ? [] : ['--import', 'tsx', 'src/cli.ts']), ...args, ...(json ? ['--json'] : [])], { env: { ...env, ...overrides } });
      assert.equal(exit, 0, args.join(' ')); stdout = result.stdout;
    } catch (error) {
      const failure = error as Error & { code?: number; stdout: string; stderr: string };
      if (failure.code === undefined) throw error;
      assert.equal(failure.code, exit, failure.stderr); stdout = failure.stdout || failure.stderr;
    }
    return json ? JSON.parse(stdout) : stdout;
  };
}

test('CLI write tokens are saved per server, masked, checked by doctor, and archive/restore/purge work', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-tokens-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const locked = await listening(t, root, 'locked', { token: 'tok-business-1234' });
  const other = await listening(t, root, 'other', { token: 'tok-personal-9999' });
  const env: NodeJS.ProcessEnv = { ...process.env, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state') };
  delete env.ARTIFACT_SERVER_URL; delete env.ARTIFACT_TOKEN;
  const run = runner(env);
  await run(['profile', 'add', 'business', locked]); await run(['profile', 'add', 'personal', other]); await run(['profile', 'use', 'business']);
  const site = path.join(root, 'site'); await mkdir(site); await writeFile(path.join(site, 'index.html'), '<title>Plan</title>');
  const before = await run(['doctor']);
  assert.equal(before.auth, 'token'); assert.equal(before.tokenConfigured, false); assert.equal(before.tokenAccepted, null);
  assert.equal((await run(['publish', site, '--slug', 'plan'], 1)).error.code, 'AUTH_REQUIRED');
  await run(['config', 'set', 'token', 'tok-business-1234']);
  await run(['config', 'set', 'token', 'tok-personal-9999', '--profile', 'personal']);
  const shown = await run(['config', 'show']);
  assert.equal(shown.tokens[locked], '••••1234'); assert.equal(shown.tokens[other], '••••9999');
  assert.doesNotMatch(await readFile(path.join(root, 'config', 'config.json'), 'utf8').then(text => JSON.stringify(shown) + text.length), /tok-business/);
  assert.equal((await run(['doctor'])).tokenAccepted, true);
  assert.equal((await run(['doctor', '--profile', 'personal'])).tokenAccepted, true);
  assert.equal((await run(['doctor', '--token', 'wrong'], 1)).tokenAccepted, false);
  assert.equal((await run(['publish', site, '--slug', 'plan'])).version, 1);
  assert.equal((await run(['publish', site, '--slug', 'plan', '--profile', 'personal'])).version, 1);
  assert.equal((await run(['publish', site, '--slug', 'env'], 0, { ARTIFACT_TOKEN: 'tok-business-1234', ARTIFACT_CONFIG_DIR: path.join(root, 'empty-config'), ARTIFACT_SERVER_URL: locked })).version, 1);
  await writeFile(path.join(site, 'index.html'), '<title>Plan</title><p>2');
  assert.equal((await run(['update', 'plan', site, '--message', 'second'])).version, 2);
  // Saved upload files never contain the token.
  for (const operation of await readdir(path.join(root, 'state', 'operations'))) assert.doesNotMatch(await readFile(path.join(root, 'state', 'operations', operation, 'operation.json'), 'utf8'), /tok-/);
  const archived = await run(['archive', 'plan']);
  assert.ok(archived.archivedAt);
  assert.equal((await run(['list'])).total, 1);
  assert.equal((await run(['list', '--archived'])).artifacts[0].slug, 'plan');
  assert.equal((await run(['update', 'plan', site], 2)).error.code, 'ARTIFACT_ARCHIVED');
  assert.equal((await run(['restore', 'plan'])).archivedAt, undefined);
  assert.equal((await run(['purge', 'plan'], 1)).error.code, 'CONFIRMATION_REQUIRED');
  assert.equal((await run(['purge', 'plan', '--yes'])).purged, true);
  assert.equal((await run(['info', 'plan'], 1)).error.code, 'ARTIFACT_NOT_FOUND');
  assert.equal((await run(['info', 'plan', '--profile', 'personal'])).slug, 'plan', 'the other server is untouched');
  await run(['config', 'unset', 'token']);
  assert.equal((await run(['config', 'show'])).tokens[locked], undefined);
  assert.equal((await run(['archive', 'env'], 1)).error.code, 'AUTH_REQUIRED');
});

/** Connects an MCP client to `artifact mcp` with this environment; closed when the test ends. */
async function mcpClient(t: test.TestContext, env: Record<string, string>) {
  const { Client: McpClient } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const transport = new StdioClientTransport({
    command: process.env.ARTIFACT_TEST_BINARY ?? process.execPath,
    args: [...(process.env.ARTIFACT_TEST_BINARY ? [] : ['--import', 'tsx', 'src/cli.ts']), 'mcp'],
    env, stderr: 'pipe'
  });
  const client = new McpClient({ name: 'test-agent', version: '1.0.0' });
  await client.connect(transport);
  t.after(() => client.close());
  return client;
}

test('CLI ask is off until this machine sets a user, then reaches that user, says who asked, and names the next command', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-ask-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const seedDir = path.join(root, 'seed'); // message pages are built from the kit of the seeded references
  await mkdir(path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<title>Plan</title>');
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'kit', 'kit.js'), '');
  const { parseUsers } = await import('../src/identity.js');
  const server = await listening(t, root, 'server', { seedDir, users: parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }) });
  // A Claude Code session names itself in ~/.claude/sessions/<CLAUDE_PID>.json (what /resume shows).
  const home = path.join(root, 'home');
  await mkdir(path.join(home, '.claude', 'sessions'), { recursive: true });
  await writeFile(path.join(home, '.claude', 'sessions', '4242.json'), JSON.stringify({ pid: 4242, sessionId: 'abc', name: 'Fix the login form' }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_PID: '4242', ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server, CLAUDECODE: '', OPENCODE_SESSION_ID: '', ANTIGRAVITY_AGENT: '', AI_AGENT: 'opencode' };
  delete env.ARTIFACT_TOKEN;
  const run = runner(env);
  const file = path.join(root, 'ask.json');
  await writeFile(file, JSON.stringify({ title: 'Pick a database', brief: 'Postgres or SQLite?', need: 'Choose one.', questions: [{ id: 'db', title: 'Database', options: [{ id: 'pg', label: 'Postgres' }] }] }));
  // The inbox is off until this machine sets a user: --to alone does not turn it on, and MCP lists no inbox tools.
  assert.equal((await run(['ask', '--file', file], 1)).error.code, 'INBOX_OFF');
  assert.equal((await run(['ask', '--file', file, '--to', 'alice'], 1)).error.code, 'INBOX_OFF');
  assert.equal((await run(['inbox', 'send', 'ref-plan', '--need', 'Review it', '--to', 'alice'], 1)).error.code, 'INBOX_OFF');
  assert.match(await run(['doctor'], 0, {}, false), /Inbox: off \(no user set/);
  const off = await mcpClient(t, env as Record<string, string>);
  assert.deepEqual((await off.listTools()).tools.map(tool => tool.name).filter(name => name.startsWith('inbox')), []);
  assert.doesNotMatch(off.getInstructions() ?? '', /inbox/i);
  await run(['config', 'set', 'user', 'alice']);
  assert.equal((await run(['doctor'])).user, 'alice');
  const on = await mcpClient(t, env as Record<string, string>);
  assert.deepEqual((await on.listTools()).tools.map(tool => tool.name).filter(name => name.startsWith('inbox')).sort(), ['inbox_ask', 'inbox_done', 'inbox_reply', 'inbox_send']);
  const text = await run(['ask', '--file', file], 0, {}, false);
  const slug = /^Sent to alice: (msg-[a-z2-7]{12})$/m.exec(text)?.[1];
  assert.ok(slug, text);
  assert.match(text, new RegExp(`artifact wait ${slug}`));
  assert.match(text, /^Session: Fix the login form$/m);
  const item = await run(['inbox', 'show', slug]);
  assert.equal(item.from.agent, 'opencode');
  assert.equal(item.from.session, 'Fix the login form');
  // --session labels the session for agents that do not name it, or overrides the name.
  assert.equal((await run(['inbox', 'reply', slug, 'Changed it.', '--session', 'Review pass'])).entry.session, 'Review pass');
  assert.match(await run(['inbox', 'show', slug], 0, {}, false), /\[agent · opencode \(Review pass\) · /);
  assert.ok(item.from.project && !/[\\/]/.test(item.from.project), 'the project is a folder name, never a path');
  assert.equal((await run(['inbox', 'done', slug])).state, 'done');
  assert.equal((await run(['ask', '--file', file, '--to', 'carol'], 1)).error.code, 'UNKNOWN_USER');

  // Images the brief shows travel with the message, read relative to the JSON file (or --dir for stdin).
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
  await mkdir(path.join(root, 'msg', 'shots'), { recursive: true });
  await writeFile(path.join(root, 'msg', 'shots', 'flow.png'), pixel);
  const rich = path.join(root, 'msg', 'rich.json');
  await writeFile(rich, JSON.stringify({ kind: 'info', title: 'The new flow', brief: 'It now runs like this:\n\n![The flow](shots/flow.png)', need: 'Have a look.', session: 'Flow docs' }));
  const sentRich = await run(['ask', '--file', rich], 0, { CLAUDE_PID: '' });
  assert.equal((await run(['inbox', 'show', sentRich.id])).from.session, 'Flow docs');
  const image = await fetch(`${server}/artifacts/${sentRich.slug}/_versions/1/media/shots/flow.png`);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), pixel);
  const missingImage = await run(['ask', '--file', rich, '--dir', root], 1);
  assert.equal(missingImage.error.code, 'IMAGE_NOT_FOUND');
  assert.match(missingImage.error.message, /shows shots\/flow\.png/);
  // MCP reads them from the folder it is given.
  const viaMcp = await on.callTool({ name: 'inbox_ask', arguments: { kind: 'info', title: 'The new flow', brief: '![The flow](shots/flow.png)', need: 'Have a look.', dir: path.join(root, 'msg'), session: 'Flow check' } });
  const mcpSlug = /(msg-[a-z2-7]{12})/.exec((viaMcp.content as { text: string }[])[0]!.text)?.[1];
  assert.ok(mcpSlug, JSON.stringify(viaMcp));
  assert.equal((await run(['inbox', 'show', mcpSlug])).from.session, 'Flow check');
  assert.equal((await fetch(`${server}/artifacts/${mcpSlug}/_versions/1/media/shots/flow.png`)).status, 200);
});

test('CLI ask --after sends only after the delay, checks the file first, and --wait prints what the person sends', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-ask-after-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const seedDir = path.join(root, 'seed');
  await mkdir(path.join(seedDir, 'ref-plan', 'files', 'kit'), { recursive: true });
  await writeFile(path.join(seedDir, 'ref-plan', 'artifact.json'), JSON.stringify({ slug: 'ref-plan', title: 'Plan', description: 'A reference.' }));
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'index.html'), '<title>Plan</title>');
  await writeFile(path.join(seedDir, 'ref-plan', 'files', 'kit', 'kit.js'), '');
  const { parseUsers } = await import('../src/identity.js');
  const server = await listening(t, root, 'server', { seedDir, users: parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }) });
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PID: '', ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  delete env.ARTIFACT_TOKEN;
  const run = runner(env);
  await run(['config', 'set', 'user', 'alice']);
  const items = async () => (await (await fetch(`${server}/api/v1/inbox`)).json() as { items: { id: string }[] }).items;
  // A broken file fails at once, not after the delay.
  const broken = path.join(root, 'broken.json');
  await writeFile(broken, '{"title": ');
  const started = Date.now();
  assert.equal((await run(['ask', '--file', broken, '--after', '1m'], 1)).error.code, 'INVALID_JSON');
  assert.ok(Date.now() - started < 30000);
  const file = path.join(root, 'ask.json');
  await writeFile(file, JSON.stringify({ title: 'Pick a database', brief: 'Postgres or SQLite?', need: 'Choose one.', questions: [{ id: 'db', title: 'Database', options: [{ id: 'pg', label: 'Postgres' }] }] }));
  const asking = run(['ask', '--file', file, '--after', '3s', '--wait', '--timeout', '1m', '--json'], 0, {}, false);
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.deepEqual(await items(), [], 'nothing is sent during the delay');
  let sent: { id: string }[] = [];
  for (const deadline = Date.now() + 30000; !sent.length && Date.now() < deadline;) {
    await new Promise(resolve => setTimeout(resolve, 300));
    sent = await items();
  }
  assert.equal(sent.length, 1);
  const save = (key: string, value: unknown) => fetch(`${server}/api/v1/artifacts/${sent[0]!.id}/data/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, author: 'Alice' }) });
  await save('answer.db', { choice: 'pg' });
  // --json prints the receipt, then the wait result.
  const [receipt, answers] = (await asking as string).split(/\n(?=\{)/).map(part => JSON.parse(part));
  assert.equal(receipt.id, sent[0]!.id);
  assert.equal(answers.status, 'ready');
  assert.deepEqual(answers.documents.map((d: { key: string }) => d.key), ['answer.db']);
});

test('the sender names the coding agent from its own variable before the generic AI_AGENT', async () => {
  const { detectAgent } = await import('../src/operations.js');
  assert.equal(detectAgent({ ANTIGRAVITY_AGENT: '1' }), 'Antigravity');
  assert.equal(detectAgent({ ANTIGRAVITY_AGENT: '1', AI_AGENT: 'other_1' }), 'Antigravity');
  assert.equal(detectAgent({ CLAUDECODE: '1', AI_AGENT: 'claude-code_2-1-0_agent' }), 'claude-code');
  assert.equal(detectAgent({ AI_AGENT: 'opencode' }), 'opencode');
  assert.equal(detectAgent({}), 'agent');
});

test('CLI checks advertised upload limits before uploading', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-limits-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await listening(t, root, 'server', { limits: { maxUploadBytes: 2048, maxFiles: 2 } });
  const env: NodeJS.ProcessEnv = { ...process.env, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  delete env.ARTIFACT_TOKEN;
  const run = runner(env);
  const site = path.join(root, 'site'); await mkdir(site);
  await writeFile(path.join(site, 'index.html'), 'x'.repeat(3000));
  assert.equal((await run(['publish', site], 1)).error.code, 'UPLOAD_TOO_LARGE');
  await writeFile(path.join(site, 'index.html'), 'x'); await writeFile(path.join(site, 'a.txt'), 'a'); await writeFile(path.join(site, 'b.txt'), 'b');
  assert.equal((await run(['publish', site], 1)).error.code, 'TOO_MANY_FILES');
  assert.equal(await readdir(path.join(root, 'state', 'operations')).then(list => list.length, () => 0), 0, 'nothing was packed');
});

test('CLI installs the skill for agents by preset', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-skill-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state') };
  delete env.XDG_CONFIG_HOME; delete env.CLAUDE_CONFIG_DIR; delete env.CODEX_HOME;
  const run = runner(env);
  const result = await run(['skill', 'install', '--agent', 'claude,opencode,codex']);
  assert.deepEqual(result.installed.map((r: { directory: string }) => path.relative(home, r.directory)), ['.claude/skills/artifact-publishing', '.config/opencode/skills/artifact-publishing', '.codex/skills/artifact-publishing']);
  const skill = await readFile(path.join(home, '.codex/skills/artifact-publishing/SKILL.md'), 'utf8');
  assert.match(skill, /reference collection/); assert.match(skill, /agent-guide/);
  assert.ok((await readdir(path.join(home, '.claude/skills/artifact-publishing/references'))).includes('building-artifacts.md'));
  assert.equal((await run(['skill', 'install', '--agent', 'claude'], 1)).error.code, 'DESTINATION_EXISTS');
  assert.equal((await run(['skill', 'install', '--agent', 'claude', '--overwrite'])).version, (await run(['--version'], 0, {}, false)).trim());
  assert.equal((await run(['skill', 'install', '--agent', 'cursor'], 1)).error.code, 'INVALID_AGENT');
  assert.equal((await run(['skill', 'install'], 1)).error.code, 'INVALID_ARGUMENTS');
  const custom = await run(['skill', 'install', '--agent', 'codex', '--overwrite'], 0, { CODEX_HOME: path.join(root, 'codex-home') });
  assert.equal(custom.directory, path.join(root, 'codex-home', 'skills', 'artifact-publishing'));
  // The inbox skill only on request, beside the main one; the main skill never mentions the inbox.
  assert.deepEqual(await readdir(path.join(home, '.claude/skills')), ['artifact-publishing']);
  assert.doesNotMatch(skill, /inbox/i);
  const skills = path.join(root, 'skills');
  const both = await run(['skill', 'install', '--path', path.join(skills, 'artifact-publishing'), '--inbox']);
  assert.deepEqual(both.installed.map((r: { skill: string; directory: string }) => [r.skill, r.directory]), [['artifact-publishing', path.join(skills, 'artifact-publishing')], ['artifact-inbox', path.join(skills, 'artifact-inbox')]]);
  assert.match(await readFile(path.join(skills, 'artifact-inbox', 'SKILL.md'), 'utf8'), /^---\nname: artifact-inbox\n/);
  await run(['skill', 'install', '--path', path.join(skills, 'artifact-publishing'), '--overwrite']);
  assert.deepEqual((await readdir(skills)).sort(), ['artifact-inbox', 'artifact-publishing'], 'installing without --inbox leaves an earlier inbox skill alone');
});

test('MCP server exposes search, feedback, replies and publishing over stdio', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-mcp-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = await listening(t, root, 'server');
  const env: Record<string, string> = { ...process.env as Record<string, string>, ARTIFACT_CONFIG_DIR: path.join(root, 'config'), ARTIFACT_STATE_DIR: path.join(root, 'state'), ARTIFACT_SERVER_URL: server };
  delete env.ARTIFACT_TOKEN;
  const run = runner(env);
  const reference = path.join(root, 'reference'); await mkdir(reference);
  await writeFile(path.join(reference, 'index.html'), '<!doctype html><!--\n  EDITING GUIDE\n  Change data.js only.\n--><title>Reference review</title>');
  await run(['publish', reference, '--slug', 'ref-review', '--title', 'Reference review', '--description', 'A polished review']);
  await fetch(`${server}/api/v1/artifacts/ref-review/data/comments.general/items`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { text: 'Please add a summary' }, author: 'Milan' }) });

  const client = await mcpClient(t, env);
  const tools = (await client.listTools()).tools.map(tool => tool.name).sort();
  for (const name of ['archive', 'create_from_reference', 'data_append', 'data_get', 'data_set', 'data_update_item', 'download', 'feedback', 'info', 'lint', 'publish', 'recent', 'search', 'update', 'versions', 'wait_for_feedback']) assert.ok(tools.includes(name), name);
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    return { text: result.content[0].text, isError: Boolean(result.isError) };
  };
  const found = JSON.parse((await call('search', { query: 'reference' })).text);
  assert.equal(found.artifacts[0].slug, 'ref-review');
  const digest = await call('feedback', { slug: 'ref-review' });
  assert.match(digest.text, /Please add a summary/); assert.match(digest.text, /Milan/);
  const ready = await call('wait_for_feedback', { slug: 'ref-review', seconds: 5 });
  assert.match(ready.text, /Please add a summary/);
  const cursor = /Cursor: (\S+)/.exec(ready.text)![1];
  const waiting = JSON.parse((await call('wait_for_feedback', { slug: 'ref-review', since: cursor, seconds: 1 })).text);
  assert.equal(waiting.status, 'waiting'); assert.equal(waiting.cursor, cursor);
  const reply = JSON.parse((await call('data_append', { slug: 'ref-review', key: 'comments.general', text: 'Added in version 2' })).text);
  assert.equal(reply.item.role, 'agent'); assert.equal(reply.item.author, 'test-agent');
  const copy = path.join(root, 'my-review');
  const started = JSON.parse((await call('create_from_reference', { reference: 'ref-review', directory: copy })).text);
  assert.match(started.editingGuide, /Change data.js only/);
  await writeFile(path.join(copy, 'index.html'), '<title>My review</title>');
  const published = JSON.parse((await call('publish', { directory: copy, slug: 'my-review', title: 'My review', description: 'Mine' })).text);
  assert.equal(published.version, 1);
  await writeFile(path.join(copy, 'index.html'), '<title>My review</title><p>2');
  assert.equal(JSON.parse((await call('update', { slug: 'my-review', directory: copy, message: 'second' })).text).version, 2);
  const missing = await call('info', { slug: 'nope' });
  assert.equal(missing.isError, true); assert.match(missing.text, /ARTIFACT_NOT_FOUND/);
  const resources = (await client.listResources()).resources.map(r => r.uri);
  assert.ok(resources.includes('artifact://skill/SKILL.md'));
  const skill = await client.readResource({ uri: 'artifact://skill/SKILL.md' });
  assert.match(String((skill.contents[0] as { text: string }).text), /artifact feedback/);
  assert.equal(JSON.parse((await call('archive', { slug: 'my-review' })).text).archivedAt !== undefined, true);
});
