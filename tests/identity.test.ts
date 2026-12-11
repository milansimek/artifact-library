import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../src/app.js';
import { parseUsers } from '../src/identity.js';

const two = parseUsers({ users: [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }] });
const everyone = [{ id: 'alice', name: 'Alice' }, { id: 'bob', name: 'Bob' }];

async function start(t: test.TestContext, users = two) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-identity-'));
  const app = await buildApp({ dataDir: root, publicUrl: 'https://artifacts.example.com', users });
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  const me = async (headers: Record<string, string> = {}) => {
    const response = await app.inject({ url: '/api/v1/me', headers });
    assert.equal(response.headers['cache-control'], 'no-store');
    return response.json();
  };
  const pick = (payload: unknown, headers: Record<string, string> = {}) => app.inject({ method: 'POST', url: '/api/v1/me', headers, payload: payload as object });
  return { app, me, pick };
}

test('the users file lists ids and names; bad ids, duplicates and unknown fields are refused', () => {
  assert.deepEqual(parseUsers({ users: [{ id: 'alice', name: ' Alice ' }] }), [{ id: 'alice', name: 'Alice' }]);
  assert.throws(() => parseUsers({ users: [{ id: 'Alice', name: 'Alice' }] }), /lowercase slug/);
  assert.throws(() => parseUsers({ users: [{ id: 'alice', name: 'Alice' }, { id: 'alice', name: 'Al' }] }), /used twice/);
  assert.throws(() => parseUsers({ users: [{ id: 'alice', name: 'Alice', emails: ['alice@example.com'] }] }), /unknown fields: emails/);
  assert.throws(() => parseUsers({ users: [] }), /no users/);
});

test('a browser picks who it is: the cookie is set, read back, and cleared', async t => {
  const { me, pick } = await start(t);
  assert.deepEqual(await me(), { user: null, users: everyone });

  const picked = await pick({ id: 'bob' }, { origin: 'https://artifacts.example.com', 'sec-fetch-site': 'same-origin' });
  assert.equal(picked.statusCode, 200, picked.body);
  const cookie = String(picked.headers['set-cookie']);
  assert.match(cookie, /^artifact_person=bob; Path=\/; Max-Age=\d{6,}; SameSite=Lax; Secure$/);
  assert.deepEqual(picked.json().user, { id: 'bob', name: 'Bob' });
  assert.deepEqual(await me({ cookie: 'artifact_sync=hold; ' + cookie.split(';')[0] }), { user: { id: 'bob', name: 'Bob' }, users: everyone });
  assert.deepEqual(await me({ cookie: 'artifact_person=carol' }), { user: null, users: everyone }, 'an id no longer listed is nobody');

  // Plain http: no Secure flag, so the cookie still sticks.
  assert.doesNotMatch(String((await pick({ id: 'bob' }, { origin: 'http://127.0.0.1:3000' })).headers['set-cookie']), /Secure/);
  const cleared = await pick({ id: null });
  assert.equal(cleared.statusCode, 200);
  assert.match(String(cleared.headers['set-cookie']), /^artifact_person=; Path=\/; Max-Age=0;/);
  assert.equal(cleared.json().user, null);
});

test('an unknown person is refused, and so is a pick from another site', async t => {
  const { pick } = await start(t);
  const unknown = await pick({ id: 'carol' });
  assert.equal(unknown.statusCode, 400);
  assert.equal(unknown.json().error.code, 'UNKNOWN_USER');
  assert.match(unknown.json().error.message, /alice, bob/);
  assert.equal((await pick({})).statusCode, 400);
  const forged = await pick({ id: 'alice' }, { 'sec-fetch-site': 'cross-site' });
  assert.equal(forged.statusCode, 403);
  assert.equal(forged.json().error.code, 'CROSS_SITE_REQUEST');
  assert.equal(forged.headers['set-cookie'], undefined);
});

test('a one-person server answers that person without a cookie and shows no picker', async t => {
  const { app, me } = await start(t, parseUsers({ users: [{ id: 'alice', name: 'Alice' }] }));
  assert.deepEqual(await me(), { user: { id: 'alice', name: 'Alice' }, users: [{ id: 'alice', name: 'Alice' }] });
  const page = await app.inject('/inbox');
  assert.equal(page.statusCode, 200);
  assert.doesNotMatch(page.body, /Who are you\?/);
});

test('without a users file nobody is picked and there is no one to pick', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'artifact-identity-'));
  const app = await buildApp({ dataDir: root, publicUrl: 'https://artifacts.example.com' });
  t.after(async () => { await app.close(); await rm(root, { recursive: true, force: true }); });
  assert.deepEqual((await app.inject('/api/v1/me')).json(), { user: null, users: [] });
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/me', payload: { id: 'alice' } })).statusCode, 404);
});
