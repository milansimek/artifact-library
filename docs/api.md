# HTTP API

Version 1, under `/api/v1`. JSON in and out unless stated; errors are `{"error":{"code","message"}}` with a matching HTTP status. Routes marked **W** require `Authorization: Bearer <token>` when the server sets `ARTIFACT_TOKEN` (401 `AUTH_REQUIRED` without a token, 403 `AUTH_INVALID` with a wrong one).

## Server

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Health check |
| GET | `/api/v1/server` | `version`, `apiVersion`, `capabilities` (`catalog`, `metadata`, `version-toolbar`, `previews`, `data`, `data-wait`, `archive`, `lint` when previews are on, `auth` when a token is set, `inbox` when `USERS_FILE` is set, `push` when Web Push keys are set), `previewsEnabled`, `auth` (`token` \| `none`), `limits` (`maxUploadBytes`, `maxFiles`; 0 = unlimited) |
| GET | `/api/v1/auth` | `{required, authenticated}` for the token sent with the request |
| GET | `/api/v1/me` | `{user: {id, name} \| null, users: [{id, name}]}`: the person this browser picked (the `artifact_person` cookie) and everyone in `USERS_FILE` ([deployment](deployment.md#people-and-the-inbox)). On a one-person server `user` is always that person; without `USERS_FILE`, `null` and `[]` |
| POST | `/api/v1/me` | `{id, endpoint?}` picks a person for this browser: sets `artifact_person=<id>` (`Path=/`, `SameSite=Lax`, a year, `Secure` over https) and answers like GET. `{id: null}` forgets the choice. `endpoint`, this browser's push subscription, moves that device to the new person (or removes it when the choice is forgotten). `400 UNKNOWN_USER` for an id not in the file, `403 CROSS_SITE_REQUEST` from another site's page, 404 without `USERS_FILE`. Not a login: anyone who reaches the server can pick anyone |

## Notifications

Web Push to the devices of the person the browser picked ([deployment](deployment.md#notifications)). Only with the `push` capability; otherwise these routes answer 404. Every route needs a picked person (401 `PERSON_REQUIRED`), and changes started from another site's page are refused (403 `CROSS_SITE_REQUEST`).

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/push` | `{publicKey, devices: [{id, label, createdAt, endpoint}]}`: the VAPID public key for `pushManager.subscribe({applicationServerKey})` and this person's devices |
| POST | `/api/v1/push/subscriptions` | Save the browser's `PushSubscription` JSON (`{endpoint, keys: {p256dh, auth}}`; `https:` endpoints only). The label comes from the User-Agent (`Chrome on Android`). 201 for a new device, 200 when the same browser subscribes again; at most 20 devices (409 `TOO_MANY_DEVICES`) |
| DELETE | `/api/v1/push/subscriptions/:id` | Remove one of your devices (404 `DEVICE_NOT_FOUND` for anyone else's) |
| POST | `/api/v1/push/test` | Send "Test notification" to all your devices: `{results: [{id, label, ok, status?, removed, error?}]}`. Devices the push service reports gone (404/410) are removed |

Notifications carry `{title, body, url, tag}`, encrypted for each browser (RFC 8291, `aes128gcm`) with a VAPID signature (RFC 8292). The service worker (`/_artifact/sw.js`) shows them and opens or focuses `url` on click; a newer notification with the same `tag` replaces the older one. On iPhone and iPad push reaches only the installed app ([Installing the app](deployment.md#installing-the-app)).

## Artifacts

| Method | Path | | Purpose |
|---|---|---|---|
| GET | `/api/v1/artifacts` | | Catalogue: `q`, `sort` (`updated-desc`, `created-desc`, `title`), `updatedSince`, `limit` (1–100), `cursor`, `archived` (`exclude` default, `include`, `only`), `tag` (comma-separated: artifacts with every one). Returns `{artifacts, total, nextCursor}`; each artifact has `tags` and, when shared, `share: {url, createdAt}` |
| GET | `/api/v1/tags` | | Every tag on artifacts that are not archived, with counts: `{tags: [{tag, count}]}`, most used first |
| POST | `/api/v1/artifacts` | W | Create from a `tar.gz` body (see below) |
| GET | `/api/v1/artifacts/:slug` | | Metadata, URLs, preview state, `archivedAt` |
| PATCH | `/api/v1/artifacts/:slug` | W | Edit `{title?, description?, tags?, expectedRevision}` without a new version |
| POST | `/api/v1/artifacts/:slug/versions` | W | Publish a complete new snapshot (`X-Expected-Revision` required) |
| GET | `/api/v1/artifacts/:slug/versions` | | Version history |
| GET | `/api/v1/artifacts/:slug/versions/:n` | | One version: manifest, entry, message, publication metadata |
| GET | `/api/v1/artifacts/:slug/versions/:n/download` | | Original files as `tar.gz` |
| GET, HEAD | `/api/v1/artifacts/:slug/versions/:n/files/*` | | One original file (no toolbar) |
| GET | `/api/v1/artifacts/:slug/versions/:n/preview` | | PNG preview |
| POST | `/api/v1/artifacts/:slug/preview` | W | Regenerate the latest preview |
| GET | `/api/v1/artifacts/:slug/diff?from=1&to=2` | | Manifest diff |
| POST | `/api/v1/artifacts/:slug/archive` | W | Archive (`{expectedRevision?}`); idempotent |
| POST | `/api/v1/artifacts/:slug/restore` | W | Restore an archived artifact |
| DELETE | `/api/v1/artifacts/:slug?confirm=<slug>` | W | Purge: delete every version, preview and saved document |
| GET | `/api/v1/artifacts/:slug/share` | | Share state: `{slug, shared, url?, createdAt?}` |
| POST | `/api/v1/artifacts/:slug/share` | W | Share: makes the link, or returns the existing one (`created` false, 200) |
| DELETE | `/api/v1/artifacts/:slug/share` | W | Stop sharing: the link answers 404 from then on; sharing again makes a new link |
| POST | `/api/v1/artifacts/:slug/lint` | | Render a version and report problems (see below) |

### Publishing

Send `Content-Type: application/gzip` with a tar.gz of the folder. Headers: `X-Artifact-Slug` (create only), percent-encoded `X-Artifact-Title`, `X-Artifact-Description`, `X-Artifact-Entry`, `X-Artifact-Message`, `X-Artifact-Tags` (comma-separated; replaces the tags, empty removes them, absent keeps them), `X-Artifact-Notice: true|false` (toolbar), `X-Expected-Revision` (updates), and a unique `Idempotency-Key`. A retry with the same key and identical content returns the original receipt; a different publication under a used key answers `IDEMPOTENCY_CONFLICT`.

Receipts: `{slug, version, revision, unchanged, url, versionUrl}`. Archive paths must be relative regular files or directories; traversal, absolute paths, duplicates, links and devices are refused. Uploads over the server's limits answer 413 `UPLOAD_TOO_LARGE` or `TOO_MANY_FILES`. Archived artifacts refuse new versions with 409 `ARTIFACT_ARCHIVED`.

### Lint

`POST /api/v1/artifacts/:slug/lint` with an optional JSON body `{version?, widths?, screenshots?}` renders the version in the server's headless browser (the one previews use, without the toolbar) at each width (default `[1440, 390]`; up to four, 320–2560), in light mode with reduced motion, and checks it. It needs no token. Jobs run one at a time; when three are already waiting the server answers 429 `LINT_BUSY`. Servers without rendering (`PREVIEWS=false`, the slim image) answer 501 `LINT_UNAVAILABLE` and do not list the `lint` capability.

```json
{ "slug": "fts-plan", "version": 2, "widths": [1440, 390],
  "findings": [{ "severity": "error", "check": "horizontal-overflow", "width": 390, "message": "…", "where": "table.matrix" }],
  "stats": { "words": 3600, "chapters": 9, "paragraphs": 41, "longestParagraphWords": 74, "visuals": 22, "tables": 3, "images": 0, "diagrams": 4, "controls": 40, "navLinks": 9 },
  "screenshots": [{ "width": 1440, "theme": "light", "type": "jpeg", "fullPage": true, "height": 9800, "data": "<base64>" }] }
```

| Severity | Check | Finds |
|---|---|---|
| error | `script-error` | Uncaught exceptions and console errors |
| error | `missing-file` | Requests for files that are not in the version (lazy images are loaded first, so a missing one anywhere on the page counts) |
| error | `horizontal-overflow` | Sideways scrolling at a width, with the element that causes it |
| error | `no-global-nav` | Three or more chapters (visible `h2`) and no menu linking at least half of them |
| error | `nav-not-sticky` | The chapters are linked, but only from the page body, so the menu scrolls away: move it into the sticky top bar or a sticky side nav |
| error | `missing-title` | No `<title>` |
| warning | `chapters-not-in-nav` | Five or more chapters while the menu only links other pages |
| warning | `heading-without-id` | Chapter headings that cannot be linked (no id on the heading or a section around it) |
| warning | `wall-of-text` | Paragraphs or list items over 110 words |
| warning | `chapter-without-visual` | Chapters over 300 words with no table, diagram, chart, gallery, diff, list, code, figure or steps |
| warning | `paragraph-run` | More than six paragraphs in a row with nothing in between |
| warning | `small-text` | Body text under 12 px |
| warning | `image-without-alt` | Images without an `alt` attribute |
| warning | `eager-images` | More than 12 images load with the page: give them `data-src` (or `loading="lazy"`) and `width`/`height` |
| warning | `missing-description` | No `<meta name="description">` |
| warning | `external-request-failed` | Requests to other sites that failed (bundle assets instead) |
| warning | `table-scrolls-desktop` | A `.table-wrap` scrolls horizontally at desktop width (≥ 1200 px); widen the section (`.wrap.wide`/`.wrap.full`) or break the table out (`data-width="wide"`/`"full"`) |
| warning | `kit-outdated` | The page's `kit/kit.js` is not the kit this server ships (its seeded references): copied from an older artifact or edited. Use the `kit/` of a freshly downloaded reference |

Content checks run at the widest width; overflow is checked at every width. `screenshots: true` adds full-page JPEGs (capped at 12,000 px tall) for each width plus dark mode at the narrowest.

### Tags

Tags are lowercase letters, digits, `-`, `_` and `.` (at most 32 characters, 12 per artifact; spaces become `-`). Search (`q`) also matches tags. Tag changes alone do not create a version: they count as a metadata edit and increment the revision.

### Share links

`/share/<token>/` (a 22-character random token) serves the latest version of a shared artifact to anyone with the link: no version toolbar, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, every file revalidated (the link follows new versions). Kit pages opened there save answers in the visitor's browser only; they cannot read or change the artifact's saved data. The shared libraries are also served at `/share/_artifact/libs/`, so a login in front of everything except `/share/` is enough. Unknown, stopped and archived links all answer the same 404 page. Links use `SHARE_BASE_URL` as origin (default `PUBLIC_BASE_URL`). Sharing is not a metadata change: the revision stays the same.

## Saved data

Small JSON documents beside an artifact (never inside its versions). Open to readers by design; see [saved-data.md](saved-data.md).

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/artifacts/:slug/data?prefix=&since=&role=&wait=` | List documents; `role=human` or `agent` filters by the last writer; `wait=<seconds>` (with `since`, at most 25) long-polls |
| GET | `/api/v1/artifacts/:slug/data/:key` | One document `{key, value, revision, createdAt, updatedAt, author, role, held?}` |
| PUT | `/api/v1/artifacts/:slug/data/:key` | Replace: `{value, expectedRevision?, author?, role?}` (`expectedRevision: 0` = must not exist) |
| DELETE | `/api/v1/artifacts/:slug/data/:key?expectedRevision=` | Delete |
| POST | `/api/v1/artifacts/:slug/data/:key/items` | Append to `value.items`: `{item, author?, role?}` (atomic) |
| PATCH | `/api/v1/artifacts/:slug/data/:key/items/:id` | Merge `{changes}` into one item |
| DELETE | `/api/v1/artifacts/:slug/data/:key/items/:id` | Remove one item and the items replying to it (`replyTo: id`); `?author=&role=` record who. Returns `{document, removed}` |

With `wait`, a list that finds nothing changed after `since` holds the request until a matching document is written (same artifact, prefix and role), then answers with it and anything written in the next 300 ms; after `wait` seconds it answers with an empty list. Use the newest `updatedAt` as the next `since`.

A write from a browser carrying the cookie `artifact_sync=hold` (the reader turned instant sync off in the toolbar) stores `held: true` on the document; any later write without it clears it. Writes by agents and to `state.sent` or `state.submitted` (which send held changes) are never held. Servers that support it list `data-wait` in `/api/v1/server` capabilities.

Errors: `INVALID_DATA_KEY`, `INVALID_DATA`, `INVALID_WAIT`, `DATA_NOT_FOUND` (404), `DATA_CONFLICT` (409), `DATA_TOO_LARGE` (413), `CROSS_ARTIFACT_WRITE` (403, a page of one artifact writing another's data), 410 for archived artifacts.

## Inbox

With `USERS_FILE` coding agents ask a person (a user id from that file) a question, tell them something, or put an artifact in their inbox for review. Without it these routes answer 404 and `/api/v1/server` lists no `inbox` capability. Agents have no identity: like artifacts, an item is reached by its id, and the answers are the artifact's saved data, so agents follow up with `artifact wait <slug>` and `artifact feedback <slug>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/inbox/messages` **W** | `{to, title, brief, need, questions?, attach?, key?, expires?, closesAfter?, kind?, images?, from?}`: the server builds a page `msg-<12 random base32>` from the kit it ships (hero with sender and recipient, the brief rendered from Markdown (see below), "What I need from you", links to `attach`ed artifacts and the kit's questions block with `questions` passed through as-is). `kind`: `question` (default, needs questions) or `info`. A `key` that matches an open item of the same person publishes a new version of the same page; saved answers stay. `201` new, `200` updated: `{id, slug, to, url, version, updated}` |
| POST | `/api/v1/inbox/reviews` **W** | `{to, slug, need, key?, from?}`: an item pointing at an existing artifact, `id` `rev-<12 random base32>`; same `key` upsert. Same answer shape |
| GET | `/api/v1/inbox` | Only for a picked person (401 `PERSON_REQUIRED` otherwise): `{user, items, counts}`, their items newest first with `state` and `url`, and how many are in each state |
| GET | `/api/v1/inbox/items/:id` | One item with its derived `state` |
| POST | `/api/v1/inbox/items/:id/thread` | `{text, from?}`: adds `{id, role, author, session?, text, at}` to the item's thread. `role` is `human` (author: the person's name) when the request carries a picked person (the `artifact_person` cookie), else `agent` (author: `from.agent`, session: `from.session`); the CLI sends no cookie. The person's reply is also appended to `comments.inbox` on the item's artifact (`{text, item}`, role `human`), so `artifact wait` wakes on it and `artifact feedback` shows it; an agent's reply is not, so it never wakes the agent itself. Returns `{item, entry}` |
| POST | `/api/v1/inbox/items/:id/done` | Marks the item done (idempotent); returns the item. Done by the person (a request with the cookie), it also saves `state.inbox` `{done, item}` on the item's artifact, which wakes a waiting agent |
| GET | `/inbox`, `/inbox/:id` | The inbox screen (HTML) for the person this browser picked: their items grouped by what they need, the message with the kit's questions block, the thread and Send; `/inbox/:id` opens one item (notifications link there). A browser that has not picked anyone, or `?switch`, gets the "Who are you?" picker instead; a one-person server never shows it (and sets the cookie for its person). The kit it uses is served at `/_artifact/kit/` |

The brief (up to 100,000 characters) is Markdown, rendered on the server with everything the agent wrote escaped (no raw HTML; links only to http(s), mailto, `#` and paths): `#`–`######` headings, paragraphs (a line break is kept), `-`/`1.` lists (nested by indenting, `[ ]`/`[x]` tasks), `>` quotes, `---`, `**bold**`, `*italic*`, `~~struck~~`, `` `code` ``, `[text](url)` and bare `https://` links, pipe tables (kit `.table-wrap`), code fences (kit `pre[data-lang]`), ```` ```mermaid ```` fences (kit `[data-diagram]`), ```` ```chart ```` fences holding an ECharts option as JSON (kit `[data-chart]` in a `.chart-card`; JSON that does not parse shows a note in its place; `toolbox`, title links and `extraCssText` are dropped, and tooltip formatters cannot carry markup) and images. `![caption](path)` alone on a line is a figure with that caption, several such lines together a kit grid gallery. A relative image path is one of the message's own files: `images` is `[{path, data}]` with `data` the file as base64, at most 20 PNG, JPEG, WebP or GIF files (checked by content; no SVG), 5 MB each and 20 MB together, and every relative image the brief shows must be in it. They are published with the page under `media/<path>` of the same version (served at `/artifacts/<slug>/_versions/<n>/media/<path>`), so a `key` update replaces them with the new send's. `artifact ask` fills `images` from the files the brief names.

An item is `{id, kind, to, key?, slug, title, need, brief?, questions?, from: {agent, machine?, project?, session?}, createdAt, updatedAt, version, expires?, closesAfter?, thread, doneAt?}`; `from` fields are text, trimmed and cut to 80 characters (`agent` defaults to `agent`), and `session` names which of the agent's sessions sent it (the inbox shows it and its project filter narrows to it); `updatedAt` is the agent's last change (a new version or an agent reply). Reads add `state`, `url`, `archived`, `briefHtml` (messages: the rendered brief, its images at the version's absolute URLs), `answered` (how many questions have an answer) and `comments` (reviews: comments saved on the artifact). `expires` and `closesAfter` take an ISO date or a duration such as `3d`. An `info` item sent without `closesAfter` closes after 24 hours. The state is derived when the item is read:

| State | When |
|---|---|
| `needs-you` | Nothing sent since the agent's last change |
| `waiting` | The person sent something after it: the same sends `artifact wait` wakes on (saves with instant sync on, **Send to agent** `state.sent`, a page's "I'm done" `state.submitted`) or a reply in the thread |
| `done` | Marked done; `info` items also once `closesAfter` passed |
| `expired` | `expires` passed before anything was sent |

A message page is an ordinary artifact that anyone with its link can open; it is marked `unlisted: true` in its metadata so it stays out of the catalogue, search and tags (people find it in their inbox). Purging an artifact removes the items that point at it.

Errors: `UNKNOWN_USER` (the message lists the valid ids), `INVALID_INBOX`, `ITEM_NOT_FOUND` (404), `PERSON_REQUIRED` (401), `THREAD_FULL` (413), `KIT_UNAVAILABLE` (503, a server with seeding off has no kit to build pages from), `CROSS_SITE_REQUEST` (403: the person rides on a cookie, so every inbox write whose `Sec-Fetch-Site` is present and neither `same-origin` nor `none` is refused; the CLI and agents send no such header).

## Pages

| Path | Serves |
|---|---|
| `/` | The library |
| `/artifacts/:slug/` | Redirects to the latest version, keeping the path and query |
| `/artifacts/:slug/_versions/:n/…` | An immutable snapshot, with the toolbar injected into HTML |
| `/favicon.ico`, `/_artifact/icon.svg`, `/_artifact/logo.svg`, `/_artifact/logo-dark.svg`, `/_artifact/icon-192.png`, `/_artifact/icon-512.png`, `/_artifact/icon-maskable.png`, `/_artifact/apple-touch-icon.png` | Brand assets and app icons |
| `/_artifact/notice.js`, `/_artifact/library.css`, `/_artifact/library.js` | Toolbar and library assets |
| `/_artifact/switcher.js` | The Ctrl+K quick switcher on the library, the inbox and artifact pages (uses the catalog and inbox APIs) |
| `/_artifact/push.js` | The Notifications bell on the library and the inbox |
| `/_artifact/manifest.webmanifest`, `/_artifact/sw.js`, `/_artifact/pwa.js` | The installable app: manifest (Inbox shortcut with `USERS_FILE`), service worker (notifications, offline page; caches nothing) and the Install app button |

### The version toolbar and your page

The toolbar is injected into HTML responses in a shadow root, fixed to the bottom-right corner (turn it off per artifact with `--no-toolbar`). It tells the page how much room it takes, so full-screen views and bottom-anchored controls can stay clear of it:

| | |
|---|---|
| `--artifact-toolbar-space` | CSS variable on `<html>`: pixels from the bottom of the viewport to the top of the toolbar (`0px` when hidden or absent) |
| `--artifact-toolbar-width` | CSS variable on `<html>`: pixels from the right edge to its left edge |
| `artifact-toolbar` event | Fired on `window` whenever that changes; `event.detail` is `{ space, width, collapsed, hidden }` |
| `window.artifactToolbar.hide(true \| false)` | Hide it while a full-screen view is open, show it again on close |
| `window.artifactToolbar.state` | The current `{ space, width, collapsed, hidden }` |

```css
.player-controls { bottom: calc(16px + var(--artifact-toolbar-space, 0px)); }
```

Guard for its absence (`window.artifactToolbar?.hide(true)`): downloaded copies and `--no-toolbar` artifacts have no toolbar.

Snapshot assets are cached for a year (`immutable`); HTML is revalidated. HEAD, conditional requests and byte ranges are supported (not on HTML with an injected toolbar). Missing files answer a styled 404, archived artifacts a styled 410. Browser redirects stay on the address the visitor used; API receipts use `PUBLIC_BASE_URL`.
