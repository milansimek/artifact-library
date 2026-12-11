import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { atomicJson, missing, readJson } from './fs.js';
import { listFiles, packArchive } from './archive.js';
import { ArtifactError, SEND_KEYS, validateSlug, type Artifact, type Publication } from './shared.js';
import type { Storage } from './storage.js';
import type { ArtifactData, DataDocument } from './data.js';
import type { User } from './identity.js';
import { escapeHtml as escape, IMAGE_LIMITS, IMAGE_TYPES, renderBrief, renderInline } from './markdown.js';

/* The inbox: what coding agents ask one person (a USERS_FILE id). Items are JSON files in <data>/inbox/<id>.json.
   A message (question or info) is an unlisted artifact msg-<random> whose page the server builds from the kit it ships;
   a review points at an existing artifact. Answers are that artifact's saved data, so agents keep using
   `artifact wait` and `artifact feedback`. An item's state is derived when it is read, never stored:
     needs-you → waiting (the person sent something after the agent's last change) → done (marked done);
     expired: `expires` passed before anything was sent; info items are done once `closesAfter` passed. */

export type ItemKind = 'question' | 'review' | 'info';
export type ItemState = 'needs-you' | 'waiting' | 'done' | 'expired';
export const ITEM_STATES: ItemState[] = ['needs-you', 'waiting', 'done', 'expired'];
/** session: which of the agent's sessions sent it (a Claude Code session name, or a label the agent gives). */
export interface Sender { agent: string; machine?: string; project?: string; session?: string }
export interface ThreadEntry { id: string; role: 'agent' | 'human'; author: string; session?: string; text: string; at: string }
export interface InboxItem {
  id: string; kind: ItemKind; to: string; key?: string; slug: string; title: string; need: string; from: Sender;
  /** Messages: the brief and the questions block spec, as sent (the inbox screen renders them with the kit). */
  brief?: string; questions?: unknown[];
  /** updatedAt: the agent's last change (new version, reply); what the person sends after it makes the item waiting. */
  createdAt: string; updatedAt: string; version: number; expires?: string; closesAfter?: string;
  thread: ThreadEntry[]; doneAt?: string;
}
export interface Receipt { id: string; slug: string; to: string; url: string; version: number; updated: boolean }

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
/** prefix-<12 random lowercase base32 characters> (60 bits). */
const randomId = (prefix: 'msg' | 'rev') => `${prefix}-${[...randomBytes(12)].map(byte => BASE32[byte & 31]).join('')}`;
const ITEM_ID = /^(msg|rev)-[a-z2-7]{12}$/;
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** An FYI the sender gives no closing time closes a day after it is sent. */
const INFO_CLOSES_AFTER = '24h';
const LIMITS = { questions: 50, attach: 20, thread: 200, brief: 100000, reply: 10000 };
/** An image path in a brief: relative, inside the message's folder, with an image extension. */
const IMAGE_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.(png|jpe?g|webp|gif)$/i;
const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  'image/png': bytes => bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'image/gif': bytes => /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('latin1')),
  'image/webp': bytes => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP'
};
/** Where a message's images are served from, for the inbox screen (its own page uses media/ relative to itself). */
const mediaOf = (item: { slug: string; version: number }) => `/artifacts/${item.slug}/_versions/${item.version}/media/`;

const invalid = (message: string) => new ArtifactError('INVALID_INBOX', message);
const notFound = (id: string) => new ArtifactError('ITEM_NOT_FOUND', `Inbox item not found: ${id}`, 404);
function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid(`${field} must be a JSON object`);
  return value as Record<string, unknown>;
}
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw invalid(`${field} is required text`);
  if (value.trim().length > max) throw invalid(`${field} is longer than ${max} characters`);
  return value.trim();
}
function key(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !KEY.test(value)) throw invalid('key must be 1–128 letters, numbers, dots, underscores or hyphens, starting with a letter or number');
  return value;
}
/** The images a message carries: every relative image its brief shows, as base64 (sent by artifact ask from local files). */
function images(value: unknown, shown: string[]): { path: string; data: Buffer }[] {
  const list = value ?? [];
  if (!Array.isArray(list) || list.length > IMAGE_LIMITS.count) throw invalid(`images must be a list of at most ${IMAGE_LIMITS.count} files`);
  const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;
  let total = 0;
  const files = list.map((entry, index) => {
    const { path: name, data } = object(entry, `images[${index}]`);
    if (typeof name !== 'string' || name.length > 200 || !IMAGE_PATH.test(name)) throw invalid(`images[${index}].path must be a relative path to a .png, .jpg, .jpeg, .webp or .gif file (letters, numbers, dots, hyphens and underscores, / between folders)`);
    if (typeof data !== 'string') throw invalid(`images[${index}].data must be the file as base64`);
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length > IMAGE_LIMITS.bytes) throw invalid(`${name} is larger than ${mb(IMAGE_LIMITS.bytes)}`);
    const type = IMAGE_TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()]!;
    if (!SIGNATURES[type]!(bytes)) throw invalid(`${name} is not a ${type.slice(6).toUpperCase()} image`);
    total += bytes.length;
    return { path: name, data: bytes };
  });
  if (total > IMAGE_LIMITS.total) throw invalid(`The images are larger than ${mb(IMAGE_LIMITS.total)} together`);
  const paths = files.map(file => file.path);
  for (const [index, name] of paths.entries()) if (paths.indexOf(name) !== index) throw invalid(`images holds ${name} twice`);
  for (const name of shown) {
    if (!IMAGE_PATH.test(name)) throw invalid(`The brief shows ${name}: an image must be a .png, .jpg, .jpeg, .webp or .gif file in the message's folder (letters, numbers, dots, hyphens and underscores, / between folders)`);
    if (!paths.includes(name)) throw invalid(`The brief shows ${name}, but it was not sent with the message (artifact ask sends the images its brief shows)`);
  }
  return files;
}
/** An ISO date, or a duration from now such as 90m, 4h or 3d. */
function deadline(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const relative = typeof value === 'string' ? /^(\d+(?:\.\d+)?)([smhd])$/.exec(value.trim()) : null;
  const millis = relative ? Date.now() + Number(relative[1]) * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[relative[2] as 's']! : typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(millis)) throw invalid(`${field} must be an ISO date or a duration such as 4h or 3d`);
  return new Date(millis).toISOString();
}
export function sender(value: unknown): Sender {
  const from = value === undefined ? {} : object(value, 'from');
  const field = (name: string) => {
    const given = from[name];
    if (given === undefined || given === null) return undefined;
    if (typeof given !== 'string') throw invalid(`from.${name} must be text`);
    return given.trim().slice(0, 80) || undefined;
  };
  const machine = field('machine'), project = field('project'), session = field('session');
  return { agent: field('agent') ?? 'agent', ...(machine ? { machine } : {}), ...(project ? { project } : {}), ...(session ? { session } : {}) };
}

/** Saved-data keys the inbox writes on an item's artifact when the person (never an agent) acts in the inbox, so
 *  `artifact wait` wakes and `artifact feedback` shows it: a reply in the thread, and marking the item done. */
export const INBOX_KEYS = { reply: 'comments.inbox', done: 'state.inbox' };
/** Marked done, or an FYI item whose closesAfter passed. */
const closed = (item: InboxItem) => Boolean(item.doneAt || (item.kind === 'info' && item.closesAfter && item.closesAfter <= new Date().toISOString()));

export class Inbox {
  private people: Map<string, User>;
  /** kit: the kit/ directory this server ships (seeded references); message pages are built with a copy of it. */
  constructor(private storage: Storage, private data: ArtifactData, users: User[], private kit: () => Promise<string | undefined>) {
    this.people = new Map(users.map(user => [user.id, user]));
  }
  private file(id: string) { return path.join(this.storage.root, 'inbox', id + '.json'); }

  recipient(to: unknown): User {
    const user = typeof to === 'string' ? this.people.get(to) : undefined;
    if (!user) throw new ArtifactError('UNKNOWN_USER', `${typeof to === 'string' && to ? `Unknown user: ${to}` : 'to is required'}. Send to one of: ${[...this.people.keys()].join(', ')}`);
    return user;
  }

  async get(id: string): Promise<InboxItem> {
    if (!ITEM_ID.test(id)) throw notFound(id);
    try { return await readJson<InboxItem>(this.file(id)); }
    catch (error) { if (missing(error)) throw notFound(id); throw error; }
  }
  private async all(): Promise<InboxItem[]> {
    let names: string[] = [];
    try { names = await readdir(path.join(this.storage.root, 'inbox')); }
    catch (error) { if (!missing(error)) throw error; }
    const items: InboxItem[] = [];
    for (const name of names) {
      if (!name.endsWith('.json') || !ITEM_ID.test(name.slice(0, -5))) continue;
      try { items.push(await readJson<InboxItem>(this.file(name.slice(0, -5)))); }
      catch (error) { if (!missing(error)) throw error; }
    }
    return items;
  }

  private async documents(slug: string): Promise<DataDocument[]> {
    try { return (await this.data.list(slug)).documents; }
    catch (error) { if (error instanceof ArtifactError && error.code === 'ARTIFACT_NOT_FOUND') return []; throw error; }
  }
  /** When the person last sent something after the agent's last change: the same sends `artifact wait` wakes on
   *  (their saves with instant sync on, "Send to agent", "I'm done") and their replies in the item's thread. */
  private sentAt(item: InboxItem, documents: DataDocument[]): string | undefined {
    const saves = documents.filter(d => d.role === 'human' && d.updatedAt > item.updatedAt && (SEND_KEYS.includes(d.key) || !d.held)).map(d => d.updatedAt);
    const replies = item.thread.filter(entry => entry.role === 'human' && entry.at > item.updatedAt).map(entry => entry.at);
    return [...saves, ...replies].filter(at => !item.expires || at <= item.expires).sort().at(-1);
  }
  private state(item: InboxItem, documents: DataDocument[]): ItemState {
    if (closed(item)) return 'done';
    if (this.sentAt(item, documents)) return 'waiting';
    return item.expires && item.expires <= new Date().toISOString() ? 'expired' : 'needs-you';
  }
  /** The item with its derived state, its brief as HTML, how many questions have an answer, and the comments on a
   *  reviewed artifact. */
  async view(item: InboxItem) {
    const documents = await this.documents(item.slug);
    const ids = new Set((item.questions ?? []).map(q => (q as { id: string }).id));
    const items = (d: DataDocument) => { const value = d.value as { items?: unknown } | null; return Array.isArray(value?.items) ? value.items.length : 0; };
    const archived = await this.storage.get(item.slug).then(artifact => Boolean(artifact.archivedAt), () => false);
    return {
      ...item, state: this.state(item, documents), url: this.storage.urls(item.slug, 1).url, archived,
      ...(item.brief ? { briefHtml: renderBrief(item.brief, mediaOf(item)).html } : {}),
      ...(ids.size ? { answered: documents.filter(d => d.key.startsWith('answer.') && ids.has(d.key.slice(7))).length } : {}),
      ...(item.kind === 'review' ? { comments: documents.filter(d => d.key.startsWith('comments.') && d.key !== INBOX_KEYS.reply).reduce((sum, d) => sum + items(d), 0) } : {})
    };
  }

  /** One person's inbox, newest first, with how many items are in each state. */
  async list(to: string) {
    const items = await Promise.all((await this.all()).filter(item => item.to === to).map(item => this.view(item)));
    items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    const counts = Object.fromEntries(ITEM_STATES.map(state => [state, items.filter(item => item.state === state).length])) as Record<ItemState, number>;
    return { items, counts };
  }

  /** The open item (not done) this agent keeps updating under the same key. */
  private async open(to: string, itemKey: string, review: boolean) {
    for (const item of await this.all()) {
      if (item.to === to && item.key === itemKey && (item.kind === 'review') === review && !closed(item)) return item;
    }
    return undefined;
  }
  /** Items with the same key run one at a time per person; others each get a lock of their own. */
  private once<T>(to: string, itemKey: string | undefined, action: () => Promise<T>) {
    return this.storage.locked(`inbox:${to}:${itemKey ?? randomUUID()}`, action);
  }
  private async attachable(slug: unknown): Promise<Artifact> {
    const fail = () => invalid(`Cannot attach ${String(slug)}: no such artifact`);
    if (typeof slug !== 'string') throw fail();
    try { validateSlug(slug); } catch { throw fail(); }
    return this.storage.get(slug).catch(error => { if (error instanceof ArtifactError && error.status === 404) throw fail(); throw error; });
  }

  /** Create a message page for one person, or (same `key`, item not done) publish a new version of it. */
  async message(body: unknown): Promise<Receipt & { publication: Publication }> {
    const input = object(body, 'The request');
    const to = this.recipient(input.to);
    const kind = input.kind ?? 'question';
    if (kind !== 'question' && kind !== 'info') throw invalid('kind must be question or info');
    const title = text(input.title, 'title', 300);
    const brief = text(input.brief, 'brief', LIMITS.brief), need = text(input.need, 'need', 2000);
    const rendered = renderBrief(brief, 'media/'), media = images(input.images, rendered.images);
    const questions = input.questions ?? [];
    if (!Array.isArray(questions) || questions.length > LIMITS.questions) throw invalid(`questions must be a list of at most ${LIMITS.questions} questions`);
    if (kind === 'question' && !questions.length) throw invalid('A question needs questions; send kind "info" for a message without any');
    const ids = new Set<string>();
    for (const [index, question] of questions.entries()) {
      const id = object(question, `questions[${index}]`).id;
      if (typeof id !== 'string' || !KEY.test(id) || id.length > 100) throw invalid(`questions[${index}].id must be 1–100 letters, numbers, dots, underscores or hyphens (answers are saved as answer.<id>)`);
      if (ids.has(id)) throw invalid(`questions[${index}].id ${id} is used twice`);
      ids.add(id);
    }
    const attachSlugs = input.attach ?? [];
    if (!Array.isArray(attachSlugs) || attachSlugs.length > LIMITS.attach) throw invalid(`attach must be a list of at most ${LIMITS.attach} artifact slugs`);
    const attached = await Promise.all(attachSlugs.map(slug => this.attachable(slug)));
    const itemKey = key(input.key), from = sender(input.from);
    const expires = deadline(input.expires, 'expires'), closesAfter = deadline(input.closesAfter ?? (kind === 'info' ? INFO_CLOSES_AFTER : undefined), 'closesAfter');
    const kit = await this.kit();
    if (!kit) throw new ArtifactError('KIT_UNAVAILABLE', 'This server ships no kit (seeding is off), so it cannot build message pages', 503);
    const html = messagePage({ title, briefHtml: rendered.html, need, questions, from, to, attached, expires });
    return this.once(to.id, itemKey, async () => {
      const existing = itemKey ? await this.open(to.id, itemKey, false) : undefined;
      let slug = existing?.slug;
      if (!slug) do { slug = randomId('msg'); } while (await this.storage.get(slug).then(() => true, () => false));
      const publication = await this.publishPage(slug, html, kit, media, { title, need, existing: existing !== undefined });
      const now = new Date().toISOString();
      const item: InboxItem = {
        id: slug, kind, to: to.id, ...(itemKey ? { key: itemKey } : {}), slug, title, need, from, brief, ...(questions.length ? { questions } : {}),
        createdAt: existing?.createdAt ?? now, updatedAt: existing && publication.unchanged ? existing.updatedAt : now, version: publication.version,
        ...(expires ? { expires } : {}), ...(closesAfter ? { closesAfter } : {}), thread: existing?.thread ?? []
      };
      await atomicJson(this.file(item.id), item);
      return { id: item.id, slug, to: to.id, url: publication.url, version: item.version, updated: existing !== undefined, publication };
    });
  }

  /** A new version of the message artifact: its page, the kit, and the brief's images under media/ (only this send's). */
  private async publishPage(slug: string, html: string, kit: string, media: { path: string; data: Buffer }[], options: { title: string; need: string; existing: boolean }) {
    const stage = path.join(this.storage.root, 'staging', `inbox-${randomUUID()}`);
    try {
      await mkdir(stage, { recursive: true });
      await writeFile(path.join(stage, 'index.html'), html);
      await cp(kit, path.join(stage, 'kit'), { recursive: true });
      for (const file of media) {
        const target = path.join(stage, 'media', file.path);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, file.data);
      }
      const current = options.existing ? await this.storage.get(slug) : undefined;
      return await this.storage.publish(packArchive(stage, await listFiles(stage, [], false)), {
        slug, update: Boolean(current), expectedRevision: current?.revision, title: options.title, description: options.need.slice(0, 2000),
        entry: 'index.html', notice: true, unlisted: true, message: current ? 'Updated by the agent' : 'Sent by the agent', operationKey: randomUUID()
      });
    } finally { await rm(stage, { recursive: true, force: true }); }
  }

  /** Put an existing artifact in a person's inbox for review; the same `key` (item not done) updates that item. */
  async review(body: unknown): Promise<Receipt> {
    const input = object(body, 'The request');
    const to = this.recipient(input.to);
    if (typeof input.slug !== 'string') throw invalid('slug is required');
    const artifact = await this.storage.get(validateSlug(input.slug));
    if (artifact.archivedAt) throw new ArtifactError('ARTIFACT_ARCHIVED', `Artifact is archived: ${artifact.slug}`, 409);
    const need = text(input.need, 'need', 2000), itemKey = key(input.key), from = sender(input.from);
    return this.once(to.id, itemKey, async () => {
      const existing = itemKey ? await this.open(to.id, itemKey, true) : undefined;
      const now = new Date().toISOString();
      const item: InboxItem = {
        id: existing?.id ?? randomId('rev'), kind: 'review', to: to.id, ...(itemKey ? { key: itemKey } : {}), slug: artifact.slug, title: artifact.title, need, from,
        createdAt: existing?.createdAt ?? now, updatedAt: now, version: (existing?.version ?? 0) + 1, thread: existing?.thread ?? []
      };
      await atomicJson(this.file(item.id), item);
      return { id: item.id, slug: item.slug, to: to.id, url: this.storage.urls(item.slug, 1).url, version: item.version, updated: existing !== undefined };
    });
  }

  /** Add to an item's thread. An agent's reply counts as its latest change (the item needs the person again); the
   *  person's reply is also saved on the item's artifact (INBOX_KEYS.reply), which wakes the agent's `artifact wait`. */
  async reply(id: string, body: unknown, writer: { role: 'agent' | 'human'; author: string; session?: string }) {
    const message = text(object(body, 'The request').text, 'text', LIMITS.reply);
    return this.storage.locked('inbox-item:' + id, async () => {
      const item = await this.get(id);
      if (item.thread.length >= LIMITS.thread) throw new ArtifactError('THREAD_FULL', `A thread holds at most ${LIMITS.thread} messages`, 413);
      const now = new Date().toISOString();
      const entry: ThreadEntry = { id: randomBytes(6).toString('hex'), role: writer.role, author: writer.author, ...(writer.session ? { session: writer.session } : {}), text: message, at: now };
      const next = { ...item, thread: [...item.thread, entry], ...(writer.role === 'agent' ? { updatedAt: now } : {}) };
      if (writer.role === 'human') await this.data.append(item.slug, INBOX_KEYS.reply, { text: message, item: id }, writer);
      await atomicJson(this.file(id), next);
      return { item: await this.view(next), entry };
    });
  }

  /** Mark an item done (idempotent). Done by the person (not an agent), it is also saved on the item's artifact
   *  (INBOX_KEYS.done), so a waiting agent learns nothing more is coming. */
  async done(id: string, person?: { name: string }) {
    return this.storage.locked('inbox-item:' + id, async () => {
      const item = await this.get(id);
      const next = item.doneAt ? item : { ...item, doneAt: new Date().toISOString() };
      if (next !== item && person) await this.data.put(item.slug, INBOX_KEYS.done, { done: next.doneAt, item: id }, { role: 'human', author: person.name });
      if (next !== item) await atomicJson(this.file(id), next);
      return this.view(next);
    });
  }

  /** A purged artifact takes the items pointing at it along. */
  async forget(slug: string) {
    for (const item of await this.all()) if (item.slug === slug) await rm(this.file(item.id), { force: true });
  }
}

/* The message page: the kit's page frame with the brief, what the agent needs, attachments and the kit's questions block. */
function messagePage(page: { title: string; briefHtml: string; need: string; questions: unknown[]; from: Sender; to: User; attached: Artifact[]; expires?: string }) {
  const { title, briefHtml, need, questions, from, to, attached, expires } = page;
  const origin = [from.agent, from.session && `(${from.session})`, from.machine && `on ${from.machine}`, from.project && `in ${from.project}`].filter(Boolean).join(' ');
  const by = expires ? ` · Answer by ${expires.replace('T', ' ').slice(0, 16)} UTC` : '';
  const sections = [
    `<section class="wrap section" id="brief" data-toc-label="Brief">\n<h2 class="h2 stitch">Brief</h2>\n<div class="msg-brief">\n${briefHtml}\n</div>\n</section>`,
    `<section class="wrap section" id="need" data-toc-label="What I need">\n<h2 class="h2 stitch">What I need from you</h2>\n<div class="callout"><p>${renderInline(need)}</p></div>\n</section>`,
    ...(attached.length ? [`<section class="wrap section" id="attached" data-toc-label="Attached">\n<h2 class="h2 stitch">Attached</h2>\n<ul class="prose">${attached.map(a => `<li><a href="/artifacts/${a.slug}/">${escape(a.title)}</a>${a.description ? ` · ${escape(a.description)}` : ''}</li>`).join('')}</ul>\n</section>`] : []),
    ...(questions.length ? [`<section class="wrap section" id="questions" data-toc-label="Questions">\n<h2 class="h2 stitch">Questions</h2>\n<div data-questions="${escape(JSON.stringify({ questions, agent: from.agent }))}"></div>\n</section>`] : [])
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escape(title)}</title>
<meta name="description" content="${escape(need)}">
<link rel="stylesheet" href="kit/kit.css">
<script src="kit/kit.js" defer></script>
<script src="kit/kit-data.js" defer></script>
<link rel="stylesheet" href="kit/themes/porcelain/porcelain.css">
<style>.msg-brief{display:grid;gap:14px;min-width:0}.msg-brief>*{margin:0;min-width:0}.msg-brief>:is(p,ul,ol,h3,h4,h5,blockquote){max-width:var(--measure)}.msg-brief :is(.figure,p) img{max-width:100%;height:auto;border:1px solid var(--line);border-radius:10px}.msg-brief .figure img{display:block}.msg-brief blockquote{padding-left:14px;border-left:3px solid var(--line);color:var(--muted)}</style>
</head>
<body>
<header class="topbar">
  <a class="brand" href="#top"><i>M</i><span>${escape(title)}</span><small>Message</small></a>
  <nav class="topnav" aria-label="Chapters" data-toc></nav>
  <span class="spacer"></span>
  <span class="hide-md" data-save-status></span>
  <button class="icon-btn" type="button" data-theme-toggle></button>
</header>
<section class="hero" id="top" data-toc-label="Overview">
  <div class="wrap hero-inner">
    <div class="eyebrow rise">For ${escape(to.name)} · from ${escape(origin)}${escape(by)}</div>
    <h1 class="display rise" style="--i:1">${escape(title)}</h1>
    <p class="lead rise" style="--i:2">${renderInline(need)}</p>
  </div>
</section>
<main>
${sections.join('\n')}
</main>
<footer class="wrap foot-note">Sent to ${escape(to.name)} by ${escape(origin)} through the Artifact Library inbox.</footer>
</body>
</html>
`;
}
