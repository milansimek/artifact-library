import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { APP_VERSION, ArtifactError } from './shared.js';
import { configuration, type Client } from './client.js';
import type { LintResult } from './lint.js';
import { bundledSkills } from './bundled-skill.js';
import { briefImages, dataPath, feedback, feedbackText, inboxAsk, inboxDone, inboxReply, inboxSend, json, receiptText, recipient, searchArtifacts, sender, setArchived, shareArtifact, shareStatus, unshareArtifact, updateDirectory, waitForFeedback, type DataDoc } from './operations.js';

/* `artifact mcp`: the CLI's core operations as MCP tools on stdio, bound to the server and token the CLI selected. */

const INSTRUCTIONS = `Artifact Library publishes folders of HTML as versioned pages with stable links, and stores what readers answer, comment and approve on them.
Workflow: search before creating; copy a reference (create_from_reference, e.g. ref-implementation-review, ref-decision-questionnaire, ref-live-run-log) instead of starting from scratch; edit content, not plumbing (each index.html starts with an EDITING GUIDE); after publishing, run lint and fix its errors and warnings before sharing the link; publish with a clear title and description; share the url; after sharing a link that asks for answers or review, call wait_for_feedback (again with since=cursor while it says waiting) or, if you have a shell that runs commands in the background, run artifact wait <slug> there; when the user says they answered or commented, read feedback (documents marked not sent yet are drafts a reader is holding until they press Send to agent: don't act on them unless asked); reply in the same thread with data_append; publish changes with update so the link and history stay.
Saved-data keys: comments.<anchor> (thread with value.items), answer.<question> ({choice, note}), review.<item> ({verdict, note}), state.<name> (live state, e.g. state.run for run logs).`;
const INBOX_INSTRUCTIONS = `
To ask a person for a decision or a review, use inbox_ask or inbox_send (one item per decision, self-contained, ending with what you need; reuse the key for updates), then wait_for_feedback on the slug it returns.`;

type Result = { content: { type: 'text'; text: string }[]; isError?: boolean };
const text = (value: unknown): Result => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
async function guarded(action: () => Promise<Result>): Promise<Result> {
  try { return await action(); }
  catch (error) {
    const failure = error instanceof ArtifactError ? `${error.code}: ${error.message}` : `ERROR: ${(error as Error).message}`;
    return { ...text(failure), isError: true };
  }
}
const slug = z.string().describe('Artifact slug, e.g. q4-report');
const key = z.string().describe('Data key, e.g. comments.finding-F2, answer.toolbar, review.overall, state.run');

/** `user`: the configured user (artifact config set user <id>). Without one the inbox is off: no inbox tools, skill or instructions. */
export function createMcpServer(api: Client, user?: string) {
  const server = new McpServer({ name: 'artifact-library', version: APP_VERSION }, { instructions: user ? INSTRUCTIONS + INBOX_INSTRUCTIONS : INSTRUCTIONS });
  const author = (given?: string) => given ?? server.server.getClientVersion()?.name ?? 'Agent';
  const tool = <S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (args: z.infer<z.ZodObject<S>>) => Promise<unknown>, readOnly = false) =>
    server.registerTool(name, { description, inputSchema: shape, annotations: { readOnlyHint: readOnly, openWorldHint: false } },
      ((args: z.infer<z.ZodObject<S>>) => guarded(async () => text(await run(args)))) as never);

  const tags = z.array(z.string()).optional().describe('Tags readers filter the library by, e.g. ["sales", "plan"]; replaces the current tags, [] removes them');
  tool('search', 'Search the artifact library by words in titles, descriptions, slugs and tags (every word must match). Use it before creating a new artifact, and to find references (search "ref-").',
    { query: z.string().optional().describe('Words to match; omit to list everything'), limit: z.number().int().min(1).max(100).optional().describe('Results (default 20)'), since: z.string().optional().describe('Only updated since: ISO date or duration such as 7d, 12h'), sort: z.enum(['updated', 'created', 'title']).optional(), tags: z.array(z.string()).optional().describe('Only artifacts carrying every one of these tags') },
    async a => searchArtifacts(api, { query: a.query, limit: a.limit, since: a.since, sort: a.sort, tags: a.tags }), true);
  tool('recent', 'The most recently updated artifacts.', { limit: z.number().int().min(1).max(100).optional().describe('Results (default 10)') },
    async a => searchArtifacts(api, { limit: a.limit ?? 10 }), true);
  tool('info', 'Metadata of one artifact: title, description, stable url, latest version, revision, archive state, preview state.', { slug },
    async a => api.info(a.slug), true);
  tool('versions', 'Version history of an artifact (version numbers, dates, publication messages).', { slug },
    async a => api.request(`/api/v1/artifacts/${encodeURIComponent(a.slug)}/versions`), true);
  tool('feedback', 'Everything readers saved on an artifact — answers to questions, comment threads, review verdicts, live state — as a readable digest followed by the raw documents. Read this when the user says they answered, commented or reviewed.',
    { slug, since: z.string().optional().describe('Only changes since: ISO date or duration such as 2h'), prefix: z.string().optional().describe('Only keys starting with this, e.g. answer. or comments.') },
    async a => { const result = await feedback(api, a.slug, { since: a.since, prefix: a.prefix }); return feedbackText(a.slug, result.documents, result.sentAt) + '\n---\n' + JSON.stringify(result, null, 2); }, true);
  tool('wait_for_feedback', 'Wait until readers send something new on an artifact (answers, comments, verdicts; readers with instant sync off send with "Send to agent"; changes by agents do not count), for at most `seconds`. Returns the new documents as a digest with a cursor, or status "waiting" with a cursor: call it again with since=cursor to keep waiting.',
    { slug, since: z.string().optional().describe('Only changes after this cursor (ISO date from feedback or a previous wait); default: when the latest version was published'), until: z.enum(['sent', 'submitted', 'any']).optional().describe('sent (default): what readers send, instantly or with "Send to agent"; submitted: only "Send to agent" or a page\'s "I\'m done"; any: every save, even held drafts'), prefix: z.string().optional().describe('Only keys starting with this'), seconds: z.number().int().min(1).max(50).optional().describe('Longest to wait in this call (default 45)') },
    async a => {
      const result = await waitForFeedback(api, a.slug, { since: a.since, until: a.until, prefix: a.prefix, timeoutMs: (a.seconds ?? 45) * 1000 });
      if (result.status === 'timeout') return { status: 'waiting', slug: a.slug, cursor: result.cursor, next: `Nothing new yet. Call wait_for_feedback again with since=${result.cursor}${a.until ? ` and until=${a.until}` : ''} to keep waiting, or stop and tell the user to say when they are done.` };
      return `${feedbackText(a.slug, result.documents)}\nCursor: ${result.cursor} (pass it as since to wait for more)\n---\n${JSON.stringify(result, null, 2)}`;
    }, true);
  tool('data_get', 'Read one saved data document (value, revision, author).', { slug, key },
    async a => api.request<DataDoc>(dataPath(a.slug, a.key)), true);
  tool('data_set', 'Replace a saved data document, e.g. live state a page renders (state.run for a run log). Use expected_revision when someone else may be editing it (0 = must not exist yet).',
    { slug, key, value: z.any().describe('Any JSON value'), expected_revision: z.number().int().min(0).optional(), author: z.string().optional().describe('Shown next to the change; defaults to the agent name') },
    async a => api.request(dataPath(a.slug, a.key), json('PUT', { value: a.value, author: author(a.author), role: 'agent', expectedRevision: a.expected_revision })));
  tool('data_append', 'Append to a thread (value.items) — use it to reply to a comment where the reader left it. Provide text for a plain reply, or item for extra fields (e.g. {"text": "...", "replyTo": "<item id>"}).',
    { slug, key, text: z.string().optional().describe('Reply text'), item: z.record(z.string(), z.any()).optional().describe('Full item object instead of text'), author: z.string().optional() },
    async a => {
      if (!a.text && !a.item) throw new ArtifactError('INVALID_ARGUMENTS', 'Provide text or item');
      return api.request(dataPath(a.slug, a.key) + '/items', json('POST', { item: a.item ?? { text: a.text }, author: author(a.author), role: 'agent' }));
    });
  tool('data_update_item', 'Change fields of one thread item, e.g. mark a comment resolved with {"resolved": true}.',
    { slug, key, id: z.string().describe('Item id from feedback or data_get'), changes: z.record(z.string(), z.any()), author: z.string().optional() },
    async a => api.request(dataPath(a.slug, a.key) + '/items/' + encodeURIComponent(a.id), json('PATCH', { changes: a.changes, author: author(a.author), role: 'agent' })));
  tool('data_remove_item', 'Remove one thread item and the items that reply to it (replyTo), e.g. a mark on a screenshot.',
    { slug, key, id: z.string().describe('Item id from feedback or data_get') },
    async a => api.request(dataPath(a.slug, a.key) + '/items/' + encodeURIComponent(a.id) + '?role=agent', { method: 'DELETE' }));
  tool('publish', 'Publish a local directory (with index.html) as a new artifact. Always give a title that says what it is and a description that says what the reader gets. Returns the stable url to share. Fails if the slug exists — use update for new versions.',
    { directory: z.string().describe('Absolute path of the folder to publish'), slug: z.string().optional().describe('Readable slug; generated if omitted'), title: z.string().optional(), description: z.string().optional(), message: z.string().optional().describe('Publication message'), entry: z.string().optional().describe('Entry page (default index.html)'), tags },
    async a => api.publish(a.directory, { slug: a.slug, title: a.title, description: a.description, tags: a.tags, message: a.message, entry: a.entry ?? 'index.html', notice: true, excludes: [] }));
  tool('update', 'Publish a directory as a new version of an existing artifact; the link stays the same and history is kept. Uses the revision the directory was downloaded or published at; on REVISION_CONFLICT read the newer version first.',
    { slug, directory: z.string().describe('Absolute path of the folder'), message: z.string().optional().describe('What changed'), title: z.string().optional(), description: z.string().optional(), tags, expected_revision: z.number().int().min(1).optional() },
    async a => updateDirectory(api, a.slug, a.directory, { message: a.message, title: a.title, description: a.description, tags: a.tags, expectedRevision: a.expected_revision }));
  tool('download', 'Download the original files of an artifact version into a directory (tracked, so update works from there).',
    { slug, directory: z.string().describe('Absolute destination folder (empty or new)'), version: z.number().int().min(1).optional().describe('Default: latest'), overwrite: z.boolean().optional() },
    async a => api.download(a.slug, a.directory, a.version, a.overwrite ?? false));
  tool('create_from_reference', 'Start a new artifact from a polished reference (e.g. ref-implementation-review, ref-decision-questionnaire, ref-live-run-log, ref-plan-deck, ref-ops-report; search "ref-" for all). Downloads it into a new folder and returns its EDITING GUIDE. Edit the content, then publish under a NEW slug.',
    { reference: z.string().describe('Reference slug'), directory: z.string().describe('Absolute path of a new folder for your artifact') },
    async a => {
      const result = await api.download(a.reference, a.directory);
      let guide = '';
      try { guide = /EDITING GUIDE[\s\S]*?(?=-->)/.exec(await readFile(path.join(result.directory, 'index.html'), 'utf8'))?.[0] ?? ''; } catch {}
      return { ...result, next: `Edit the files in ${result.directory}, then call publish with a new slug, a title and a description.`, editingGuide: guide.trim() || undefined };
    });
  server.registerTool('lint', {
    description: 'Check a published artifact the way a reader sees it: the server renders it (desktop and phone width) and reports errors (script errors, missing files, sideways scrolling on phones, chapters without navigation, no title) and warnings (walls of text, long chapters with nothing visual, unlinkable headings, tiny text, images without alt). Run it after every publish or update and fix what it finds. Set screenshots to true to see the rendered pages.',
    inputSchema: { slug, version: z.number().int().min(1).optional().describe('Default: latest'), widths: z.array(z.number().int().min(320).max(2560)).max(4).optional().describe('Viewport widths, default [1440, 390]'), screenshots: z.boolean().optional().describe('Also return full-page screenshots (each width, plus dark mode at the narrowest)') },
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, (async (a: { slug: string; version?: number; widths?: number[]; screenshots?: boolean }) => {
    try {
      const result = await api.request<LintResult>(`/api/v1/artifacts/${encodeURIComponent(a.slug)}/lint`, json('POST', { version: a.version, widths: a.widths, screenshots: a.screenshots === true }));
      const { screenshots, ...report } = result;
      const images = (screenshots ?? []).map(shot => ({ type: 'image' as const, data: shot.data, mimeType: 'image/jpeg' }));
      return { content: [{ type: 'text' as const, text: JSON.stringify(report, null, 2) }, ...images], isError: false };
    } catch (error) {
      return { ...text(error instanceof ArtifactError ? `${error.code}: ${error.message}` : `ERROR: ${(error as Error).message}`), isError: true };
    }
  }) as never);
  tool('share', 'Make a share link for an artifact (or with status: true, only report it): anyone with the link can view the latest version, without the toolbar and without reading or saving answers and comments. Only when the user asks to share something outside; stop: true removes the link. Requires the write token if the server has one.',
    { slug, status: z.boolean().optional(), stop: z.boolean().optional() },
    async a => a.stop ? unshareArtifact(api, a.slug) : a.status ? shareStatus(api, a.slug) : shareArtifact(api, a.slug));
  tool('archive', 'Hide an artifact from the library and stop serving it (reversible). Set restore to true to publish it again. Requires the write token if the server has one.',
    { slug, restore: z.boolean().optional() },
    async a => setArchived(api, a.slug, !a.restore));

  // Inbox, only with a configured user: the recipient defaults to that user; the sender to this MCP client.
  if (user) {
    const to = z.string().optional().describe('Recipient: a user id on the server; default: the configured user (artifact config set user <id>)');
    const agent = z.string().optional().describe('Who is asking; defaults to the agent name');
    const session = z.string().optional().describe('Which session is asking, so the person tells sessions apart: a 2-5 word label of the current task (default: the Claude Code session name, if any)');
    const from = async (a: { agent?: string; session?: string }) => sender(a.agent ?? server.server.getClientVersion()?.name, a.session);
    const inboxKey = z.string().optional().describe('Reuse it to update the open item (same page, answers kept) instead of adding another');
    tool('inbox_ask', 'Ask a person through their inbox. The server builds a page in their inbox with the brief, what you need and the questions, then you wait for the answer with wait_for_feedback on the returned slug. One message per decision, self-contained.',
      { to, title: z.string().describe('What the decision is about'), brief: z.string().describe('Self-contained Markdown: what happened, why it matters, the options. Headings, lists, tables, ```mermaid diagrams, ```chart blocks (an ECharts option as JSON) and images ![caption](shots/a.png) read from dir'),
        need: z.string().describe('What I need from you, in one sentence'), questions: z.array(z.record(z.string(), z.any())).optional().describe('The kit questions block spec: [{id, title, context, recommended, why, options: [{id, label, summary, pros, cons}]}]'),
        attach: z.array(z.string()).optional().describe('Slugs of artifacts to link'), key: inboxKey, expires: z.string().optional().describe('ISO date or duration such as 3d: after it the item counts as expired'),
        closes_after: z.string().optional().describe('Info messages: done after this ISO date or duration'), kind: z.enum(['question', 'info']).optional().describe('question (default) or info (no questions)'), agent, session,
        dir: z.string().optional().describe('Absolute folder the brief\'s relative image paths are read from (default: this server\'s working folder)') },
      async a => { const sent = await from(a); return receiptText(await inboxAsk(api, { to: await recipient(a.to), title: a.title, brief: a.brief, images: await briefImages(a.brief, a.dir ?? process.cwd()), need: a.need, questions: a.questions, attach: a.attach, key: a.key, expires: a.expires, closesAfter: a.closes_after, kind: a.kind, from: sent }), sent); });
    tool('inbox_send', 'Put an existing artifact in a person\'s inbox for review, saying what you need from them. Wait for their verdicts and comments with wait_for_feedback on the slug.',
      { slug, need: z.string().describe('What I need from you, e.g. "Approve the plan or say what to change"'), to, key: inboxKey, agent, session },
      async a => { const sent = await from(a); return receiptText(await inboxSend(api, { to: await recipient(a.to), slug: a.slug, need: a.need, key: a.key, from: sent }), sent, true); });
    tool('inbox_reply', 'Write in an inbox item\'s thread (item id msg-… or rev-…).', { id: z.string().describe('Inbox item id'), text: z.string(), agent, session },
      async a => inboxReply(api, a.id, a.text, await from(a)));
    tool('inbox_done', 'Mark an inbox item done: it leaves the person\'s open items.', { id: z.string().describe('Inbox item id') },
      async a => inboxDone(api, a.id));
    server.registerResource('skill-artifact-inbox', 'artifact://skill/artifact-inbox/SKILL.md', { title: 'Agent skill: artifact-inbox', mimeType: 'text/markdown' },
      async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: bundledSkills['artifact-inbox']['SKILL.md'] }] }));
  }

  for (const [name, content] of Object.entries(bundledSkills['artifact-publishing'])) {
    server.registerResource(`skill-${name}`, `artifact://skill/${name}`, { title: `Agent skill: ${name}`, mimeType: 'text/markdown' },
      async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: content }] }));
  }
  server.registerResource('agent-guide', `${api.server}/artifacts/agent-guide/`, { title: 'Artifact guide for agents', description: 'Workflow, reference picker, kit, saving conventions and quality checklist', mimeType: 'text/plain' },
    async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/plain', text: `The agent guide is published on this server at ${api.server}/artifacts/agent-guide/ — open it, or download it with the download tool (slug agent-guide). The offline summary is the resource artifact://skill/references/building-artifacts.md.` }] }));
  return server;
}

export async function runMcp(api: Client) {
  const server = createMcpServer(api, (await configuration()).user);
  const transport = new StdioServerTransport();
  const closed = new Promise<void>(resolve => { transport.onclose = () => resolve(); });
  await server.connect(transport);
  await closed;
}
