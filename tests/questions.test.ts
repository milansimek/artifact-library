import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildApp } from '../src/app.js';
import { Client } from '../src/client.js';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const browserAvailable = (() => { try { return existsSync(chromium.executablePath()); } catch { return false; } })();

test('an open question in the questions block saves typed text, counts as answered and is listed as unanswered when empty', {
  skip: !browserAvailable && 'Chromium is not installed',
}, async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artifact-questions-'));
  const app = await buildApp({ dataDir, publicUrl: 'http://127.0.0.1', previews: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });

  const spec = JSON.stringify({ questions: [
    { id: 'engine', title: 'Which engine?', recommended: 'a', options: [{ id: 'a', label: 'Engine A' }, { id: 'b', label: 'Engine B' }] },
    { id: 'tell', type: 'text', title: 'Anything the shop owners should be told?', placeholder: 'A short message' },
  ] });
  const dir = path.join(dataDir, '_page');
  await mkdir(dir, { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(dir, 'kit'), { recursive: true });
  await writeFile(path.join(dir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questions</title>
<link rel="stylesheet" href="kit/kit.css"><script src="kit/kit.js" defer></script><script src="kit/kit-data.js" defer></script>
</head><body><main class="wrap section"><div id="q-box" data-questions='${spec}'></div></main></body></html>`);
  await new Client(origin).publish(dir, { slug: 'questions', title: 'Questions', description: 'Test page', entry: 'index.html', notice: false, excludes: [] });
  const saved = async (key: string) => {
    const res = await app.inject(`/api/v1/artifacts/questions/data/${key}`);
    return res.statusCode === 200 ? res.json().value : undefined;
  };

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('kit-author', JSON.stringify('Tester')));
    await page.goto(`${origin}/artifacts/questions/`, { waitUntil: 'load' });
    const answer = page.getByRole('textbox', { name: 'Your answer' });
    await answer.waitFor();

    // "Accept all recommended" fills the choice question only.
    await page.getByRole('button', { name: 'Accept all recommended' }).click();
    await page.waitForFunction(() => document.querySelector('#q-box [data-n]')?.textContent === '1');
    assert.equal(await saved('answer.tell'), undefined);

    // Done with the open question empty lists it as unanswered.
    const done = page.locator('#q-box [data-done]');
    await done.click();
    assert.equal(await done.textContent(), 'Finish with 1 unanswered');
    await done.click();
    await page.waitForFunction(() => document.querySelector('#q-box .kit-q-finish')?.classList.contains('sent'));
    assert.deepEqual(await saved('state.submitted').then(s => ({ answered: s.answered, total: s.total, unanswered: s.unanswered, follows: s.followsRecommendations })),
      { answered: 1, total: 2, unanswered: ['tell'], follows: 1 });

    // Typing saves the text and counts the question as answered.
    await answer.fill('  Opening hours change on Monday.  ');
    await page.waitForFunction(() => document.querySelector('#q-box [data-n]')?.textContent === '2');
    assert.deepEqual(await saved('answer.tell'), { questionId: 'tell', question: 'Anything the shop owners should be told?', type: 'text', text: 'Opening hours change on Monday.' });
    assert.equal(await page.locator('#q-tell .kit-q-state').getAttribute('data-state'), 'answered');
    assert.match(await page.locator('#q-box tr[data-q="tell"]').textContent() || '', /Opening hours change on Monday\./);

    // Emptying the text removes the answer.
    await answer.fill('');
    await page.waitForFunction(() => document.querySelector('#q-box [data-n]')?.textContent === '1');
    assert.equal(await saved('answer.tell'), undefined);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
