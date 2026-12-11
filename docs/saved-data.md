# Saved data: answers, comments and verdicts

Artifacts are static files, but readers can still answer on them. Each artifact has a small store of JSON documents that lives **beside** its versions, so feedback survives new versions and never changes a snapshot. Pages write it from the browser; agents read and answer it with the CLI or the MCP server.

```text
agent publishes ─▶ reader answers / comments / approves on the page ─▶ saved beside the artifact
       ▲                                                                        │
       └──────── artifact feedback · artifact data append (reply) ◀────────────┘
```

## Conventions

Agents rely on these key prefixes; keep them.

| Key | Value | Typical writer |
|---|---|---|
| `comments.<anchor>` | `{ items: [{ id, author, role, createdAt, text, resolved }] }` | `Kit.comments`, `artifact data append` |
| `answer.<question>` | `{ questionId, question, choice, choiceLabel, recommended, recommendedLabel, followsRecommendation, note }`; an open question (`type: "text"`) saves `{ questionId, question, type: "text", text }` | the kit's questions block (`[data-questions]`), picks |
| `review.<item>` | `{ verdict: "approved" \| "changes" \| "question", note }` | review pages |
| `annotations.<image>` | `{ image: { src, title, w, h, page }, items: [{ id, author, role, createdAt, text, resolved, shape: "box" \| "pin", x, y, w, h, n }] }` (x/y/w/h in % of the image); replies are items with `replyTo` | readers marking a screenshot (`kit-data.js`), `artifact data append` |
| `state.checklist` | `{ runId, title, startedAt, startedBy, steps: { <id>: { done, by, at, note, noteBy, noteAt } } }` | the kit's steps block (`[data-steps]`), ticks and notes |
| `state.checklist.<runId>` | an archived run: the same, plus `archivedAt`, `archivedBy` | the steps block's "Start a new run" |
| `state.<name>` | anything | live pages (run logs) and agents |
| `state.sent`, `state.submitted` | `{ at, author, … }`; the questions block's `state.submitted` adds `answered, total, unanswered, followsRecommendations` | the toolbar's "Send to agent", a page's "I'm done": they send held changes |
| `comments.inbox`, `state.inbox` | a reply in the inbox thread `{ items: [{ text, item, … }] }`; marked done `{ done, item }` | the inbox, when the person (never an agent) replies or marks an item done |

## When answers reach the agent

Every save is stored at once, and agents can always read it with `artifact feedback`. What readers control is when a **waiting** agent (`artifact wait`, MCP `wait_for_feedback`) is told:

- **Instant sync on** (the default): each save is sent at once.
- **Instant sync off**: saves are *held*. The toolbar shows "N changes not sent" with a **Send to agent** button, which writes `state.sent` `{at, author, changes}` and sends everything. A page's own "I'm done" (`state.submitted`, as in `ref-decision-questionnaire`) sends too. Turning instant sync back on sends what is still held.

The switch is in the toolbar's ⋯ menu on every artifact. It is one setting per browser for the whole server (the `artifact_sync` cookie), so it covers every artifact, including ones published before this existed, without changes to their pages. Saves made on the inbox screen are always held: there the person's **Send** is what reaches the agent. Held documents carry `held: true`; `artifact feedback` marks them "not sent yet" until the next send. Pages published with `--no-toolbar` have no Send button, so readers who hold changes send them from another artifact's toolbar or with the page's own "I'm done".

For decisions, use the kit's questions block rather than writing answers yourself: `<div data-questions-src="PLAN.questions"></div>` (or `[data-questions]` with JSON, or `Kit.questions(el, spec)`) saves `answer.<id>` per question and `state.submitted` on "I'm done", exactly as above, and fires `kit:answers` on the element whenever answers change. `ref-decision-questionnaire` and the decisions in `ref-code-review` use it; in a code review `recommended` is what was built and `followsRecommendation` means the reviewer agrees with it. The agent answers on a question in `comments.q-<id>` (`artifact data append <slug> comments.q-<id> --item '{"text":"…"}' --author "Claude Code"`): open pages show it under the question within about 10 s, without a new version, and resolved items are hidden.

For steps the reader takes or a procedure you run together, use the kit's steps block: `<div data-steps-src="PLAN.todo"></div>` (or `[data-steps]` with JSON, or `Kit.steps(el, spec)`) saves the current run in `state.checklist` (ticks with who and when, and a note per step, keyed by step id) and, on "Start a new run", archives it as `state.checklist.<runId>`. It fires `kit:steps` (`{done, total, run}`) on the element. `ref-runbook` uses it, in the same format it always saved; a second list on one page needs its own `key` (for example `state.todo`). The agent adds a note on a step in `comments.s-<id>` (`artifact data append <slug> comments.s-<id> --item '{"text":"…"}' --author "Claude Code"`), shown under the step within about 10 s.

Readers mark issues on screenshots: with `kit-data.js` loaded, every image opened in the kit's viewer has an **Annotate** button (or A), and `img[data-annotate]` shows the marks on the page with an Annotate button. A drag draws a box, a tap drops a point, then the reader writes what is wrong. Each image is one thread, `annotations.<id>` (`data-annotate="<id>"`, default the image path), so marks are appended atomically and the agent replies in it. `artifact feedback` prints every mark with its region:

```text
## annotations.shots-login  (rev 4, 2026-11-05 10:02, Ana)
Image: shots/login.webp (1600×900 px) "Login", on index.html
- #1 box x 10–35%, y 20–30% (px 160,180 → 560,270) [human · Ana · 2026-11-05 10:00] id=m1
  Button is cut off
  - reply [agent · Claude Code · 2026-11-05 10:02] id=r1
    Fixed in v2
```

The agent answers under a mark with `artifact data append <slug> annotations.<id> --item '{"text":"…","replyTo":"<mark id>"}' --author "Claude Code"` (shown under it on open pages within about 10 s) and resolves it with `artifact data update-item <slug> annotations.<id> <mark id> --changes '{"resolved":true}'`. Readers delete their own marks (Delete, then confirm); that removes the mark and its replies (`artifact data remove-item`, `Kit.data.removeItem(key, id)`).

Store readable labels next to ids so `artifact feedback` makes sense without the page. Use a top-level `items` array only for threads: `artifact feedback` prints any `value.items` as comments.

## In a page: `kit-data.js`

Load it after the kit (`kit/kit.css`, `kit/kit.js`, then `kit/kit-data.js`, all `defer`). On the server it saves through the API; opened from disk it falls back to browser storage and `[data-save-status]` says so.

```html
<span data-save-status></span>        <!-- "All changes saved", "Saving…", "Saved in this browser only" -->
<div id="thread"></div>
<script>
document.addEventListener("kit:ready", async () => {
  Kit.comments(document.getElementById("thread"), { key: "finding-F2", title: "Discussion" });   // → comments.finding-F2
  await Kit.data.set("answer.toolbar", { questionId: "toolbar", question: "How should the toolbar behave on phones?",
                                         choice: "pill", choiceLabel: "Start collapsed", note: "" });
  Kit.data.watch("state.", (docs) => render(docs));                                               // live updates
});
</script>
```

| Call | Does |
|---|---|
| `Kit.data.get(key)` / `set(key, value, {expectedRevision})` / `remove(key)` | One document |
| `Kit.data.update(key, value => next)` | Read-modify-write that retries on conflicts |
| `Kit.data.list(prefix)` | Documents with a prefix |
| `Kit.data.append(key, item)` / `updateItem(key, id, changes)` / `removeItem(key, id)` | Threads, atomically on the server (`removeItem` also removes replies to the item) |
| `Kit.data.watch(prefix, callback, {interval})` | Poll for changes; returns `stop()` |
| `Kit.data.for(slug)` | The same calls on another artifact's data on this server (`Kit.questions(el, {slug, …})` saves there; the inbox screen uses it) |
| `Kit.comments(element, {key, title, placeholder, compact})` | A complete comment thread with resolve/reopen |
| `Kit.data.author()` / `askAuthor()` / `personKey()` | The reader's name (asked once, remembered per server in the browser) and a stable per-person key suffix |

## From an agent

```bash
artifact feedback q3-review --since 2h
artifact wait q3-review                    # returns when a reader sends something (agent writes don't count)
artifact data append q3-review comments.finding-F2 --author "Claude Code" --item '{"text":"Fixed in version 4."}'
artifact data update-item q3-review comments.finding-F2 <id> --changes '{"resolved":true}'
artifact data set release-run state.run --file run.json   # a live page picks it up within seconds
```

Over MCP the same operations are the `feedback`, `wait_for_feedback`, `data_get`, `data_set`, `data_append`, `data_update_item` and `data_remove_item` tools.

## Rules and limits

- Keys: 1–128 letters, digits, `.`, `_`, `-`, starting with a letter or digit.
- 256 KiB per document, 500 documents per artifact, 1,000 items per thread.
- `PUT` with `expectedRevision` fails with `DATA_CONFLICT` if someone saved in between (`0` = must not exist). Appends and item updates are atomic on the server.
- Saved data is **open to readers by design**, also when the server has a write token, so anyone who can open a page can answer on it. A page served from one artifact cannot write another artifact's data (`CROSS_ARTIFACT_WRITE`). Archived artifacts refuse writes.
- Saved data is part of the data volume; back it up with the rest. Purging an artifact deletes it.
