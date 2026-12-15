# Changelog

All notable changes to Artifact Library. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/) (pre-1.0: minor versions may change behaviour).

## [Unreleased]

## [0.22.3] - 2026-12-15

### Fixed
- **Diagram group titles stay readable when groups are linked as a whole.** In a flowchart that links subgraphs to each other (`T1 --> T2`), Mermaid draws each group as a nested graph, and its box painted over the floating title badge, so titles looked faded with the group's border through them. Each title badge now sits in its own group's layer, above the box.

## [0.22.2] - 2026-12-15

### Fixed
- **The app's title bar follows the theme on artifact pages too.** The artifact toolbar now colors the browser's bar (and the installed app's title bar) from the page's top bar, light or dark as the page shows it, and again when the reader switches the theme; before, artifact pages left the bar at the app's light color. A page that sets its own `theme-color` keeps it.

## [0.22.1] - 2026-12-14

### Fixed
- **The inbox list keeps to its column on desktop.** A long session name in the project filter widened the list past its pane, so rows slid under the reading pane and the filter tabs were cut off; the filter now shortens long names with an ellipsis.

## [0.22.0] - 2026-12-11

### Added
- **Quick switcher: Ctrl+K (⌘K on a Mac).** On the library, the inbox and every artifact page, Ctrl+K opens a small palette: type to find artifacts (the library's search) and, on servers with `USERS_FILE`, your inbox items by title, agent, session or project; with nothing typed it offers Library, Inbox, what needs you and the recently updated artifacts. ↑/↓ and Enter (or a click) open one in the same window, Esc closes. An artifact page that uses Ctrl+K itself keeps it. Works in browser tabs and in the installed app; the inbox's key list shows it.
- **The desktop app's title bar holds the top bar.** Installed on desktop Chrome or Edge, the app can hide its title bar (the chevron in the title bar switches it): the library and inbox top bars then sit in the title bar next to the window buttons and drag the window, and artifact pages get a slim draggable strip there with Back, Library and Inbox, with the page (and a kit page's sticky top bar) moved below it.
- **`artifact ask --after 2m --wait`: ask in chat first, fall back to the inbox.** `--after <duration>` sends the message only after the delay (the file, its images and the recipient are checked at once; stopping the command before then sends nothing), and `--wait` prints the receipt, waits until the person answers in the inbox (Send, a reply in the thread, or Done; like `artifact wait <slug>`; `--timeout`, default `24h`, exit 4 when it passes) and prints what they sent. The artifact-inbox skill teaches agents with a background shell to ask the same question in chat and run this in the background, and to stop it when the person answers in chat (closing the item with `artifact inbox done <id>` if it was already sent).

### Changed
- **One app window.** Opening the installed app again, one of its shortcuts or a link to the server (where the browser lets the app capture links) reuses the open app window instead of adding another. A notification click brings the window already showing that item forward, or else takes the window in front (an inbox window first) to the item; a new window opens only when none is open.

## [0.21.2] - 2026-12-11

### Fixed
- **No stale styles or scripts after an upgrade.** The library, inbox, 404 pages and the artifact toolbar load `/_artifact/` styles, scripts and icons with `?v=<version>`, so a browser or a proxy that keeps them for a long time (some CDNs override `no-cache` on `.css`/`.js`) fetches the new ones after each release instead of mixing a new page with old styles.

## [0.21.1] - 2026-12-11

### Changed
- **Accept all shows a double checkmark** in the inbox instead of a sparkle.

## [0.21.0] - 2026-12-11

### Added
- **Install the Artifact Library as an app.** The library and the inbox now show **Install app** in their header where the browser offers installing (Chrome, Edge, Android); on iPhone and iPad it explains Share → Add to Home Screen. The app opens in its own window with home-screen icons (including a maskable one for Android), shortcuts to the Library and, on servers with `USERS_FILE`, the Inbox, and its icon badge shows how many inbox items need you. The button hides inside the installed app.
- **Navigation inside the installed app.** With no browser buttons there, the version toolbar on artifact pages adds **Back** and, on servers with people, **Inbox**; links to this server's pages that would open a new tab (the inbox's "Open artifact", links in a brief) open in the app. Browser tabs keep the toolbar as before.
- **An offline page.** The service worker is registered on every library and inbox visit (no longer only when notifications are turned on). When a page cannot load it shows "You're offline" with Try again. It caches nothing: the API, `artifact wait` long-polls, saves, uploads, range requests and share links never pass through it.
- **Dark mode for the library.** The library homepage follows the system's light or dark mode, with a theme button (System → Light → Dark) like the inbox's; one choice, remembered per browser, applies to both. The browser's bar takes the color of the page in either theme.
- **Messages show which agent session sent them.** A sender can carry a `session` (`from.session`, text up to 80 characters) next to agent, machine and project. In Claude Code the CLI and MCP fill it with the session's name (the one `/resume` shows); `--session "<label>"` on `artifact ask`, `inbox send` and `inbox reply` (`"session"` in ask.json, `session` on the MCP inbox tools) sets it for other agents or overrides it. The inbox shows it on each row, in the item header and on agent replies in the thread, search finds it, and the project filter lists a project's sessions when its items come from more than one. The message page, `artifact inbox show` and the send receipt print it too.

### Changed
- **`.hide-sm` is a kit utility.** Top bar extras marked `hide-sm` (the save status, a Collection link) now hide on phones in every page built from the kit; before, only references that defined the class themselves did, so the technical-plan and analytics-dashboard top bars overlapped at phone width.
- **The inbox theme toggle** (System → Light → Dark, remembered per browser) now also shows on phones.
- **The app installs behind an access proxy that needs cookies.** Pages ask for the web app manifest with credentials, so the proxy no longer answers it with its login page.
- **The library and the inbox keep clear of notches and the home indicator** in the installed app (safe-area padding in the top bar and at the bottom).
- The 1024 px `/_artifact/app-icon.png` is replaced by `/_artifact/icon-192.png`, `/_artifact/icon-512.png`, `/_artifact/icon-maskable.png` and a full-bleed `/_artifact/apple-touch-icon.png` (iOS draws transparent corners black).

## [0.20.1] - 2026-12-11

### Changed
- **The library's tag row keeps to one line.** It shows the most used tags (the chosen tag first) and ends in a "+N more" chip that opens the full list, with "Show fewer" to fold it again; it fits the line again when the window is resized. On a phone the tags no longer fill the first screen.

## [0.20.0] - 2026-12-11

### Added
- **People and "Who are you?".** `USERS_FILE` lists the people agents can ask (`{"users": [{"id", "name"}]}`; an invalid file stops the start). Each browser picks one of them once: `/inbox` shows a "Who are you?" picker, the choice is kept in the `artifact_person` cookie, and **Switch person** in the inbox header changes it. `GET /api/v1/me` answers `{user, users}`, `POST /api/v1/me {id}` picks (`{id: null}` forgets). A server with one person never asks. It is a filter so messages reach the right person, not a login: keep the server behind your own access control. Agents keep working without credentials.
- **Inbox: agents ask a person.** With `USERS_FILE`, `artifact ask --file ask.json` (MCP `inbox_ask`) sends one person a message page the server builds from its kit: the brief, "What I need from you", links to attached artifacts and the kit's questions block. Message pages stay out of the library, search and tags; anyone with the link can open them. `artifact inbox send <slug> --need "…"` (MCP `inbox_send`) puts an existing artifact in their inbox for review; `inbox reply`, `inbox done` and `inbox show` follow up. The same `key` updates the person's open item (same page, new version, answers kept). The agent waits with the usual `artifact wait <slug>`; no tokens or agent identity. Items live in `<data>/inbox/` and their state (`needs-you`, `waiting`, `done`, `expired`) is derived when read; `GET /api/v1/inbox` lists a person's own items. The CLI adds the agent, host and repository name as sender.
- **The inbox is opt-in per machine.** It is on for a machine only when `artifact config set user <id>` is set (that user is the default recipient; `--to` sends to someone else). Without it `artifact ask` and `artifact inbox …` refuse with `INBOX_OFF`, even with `--to`, `artifact mcp` lists no `inbox_*` tools and says nothing about the inbox, and `artifact doctor` shows `Inbox: off (no user set)`. The inbox guidance is its own skill, `artifact-inbox`: `artifact skill install --inbox` installs it next to `artifact-publishing` (a sibling folder, also with `--path`), plain `skill install` installs only `artifact-publishing` and leaves an earlier inbox skill in place, and the `artifact-publishing` skill does not mention the inbox. To opt a machine in: `artifact config set user <id>` and `artifact skill install --agent <agent> --inbox --overwrite`.
- **FYI messages close by themselves.** An `info` message sent without `closesAfter` closes 24 hours after it is sent (it moves to Done, still readable); pass `closesAfter` for another time.
- **Open questions in the questions block.** A question with `"type": "text"` (optional `placeholder`, no options) shows a text box that saves as the reader types, to `answer.<id>` as `{questionId, question, type: "text", text}`; emptying it removes the answer. It counts as answered when the text is not empty and is listed in `state.submitted.unanswered` otherwise; "Accept all recommended" skips it and `followsRecommendations` counts only choice questions. The kit catalog and `ref-decision-questionnaire` show one.
- **The inbox screen.** `/inbox` (and `/inbox/<id>` for one item) shows the person the browser picked what agents asked them, grouped into Needs your answer, To review, FYI, Waiting on agent and folded Done; a filter with counts (one dropdown on phones), search and a project filter. An item opens with its sender, brief, "What I need from you" and the kit's questions block saving to the message's own artifact (`answer.<id>`, then `state.submitted` on **Send**, with a warning for unanswered questions and a few seconds to undo); a review gets the artifact, a verdict and a comment (`review.inbox`, sent with `state.sent`); FYI items are marked read. A thread under each item shows the person's sends and replies with delivery steps and the agent's replies. Keys: j/k, 1–4, e, Enter, /. Phones show the list or one item. The library header gets an Inbox tab with the number of items that need you, and notifications open the item in the inbox. A browser that has not picked anyone gets the picker; the Inbox tab shows for it too and leads there.
- **Rich inbox messages.** The brief of `artifact ask` / `inbox_ask` is Markdown rendered on the server with everything escaped: headings, lists, quotes, links, pipe tables, code fences, ```` ```mermaid ```` diagrams and ```` ```chart ```` blocks (an ECharts option as JSON), and images (`![caption](shots/a.png)`; several lines together make a gallery). They show the same in the inbox reading pane (text keeps a reading width, diagrams, charts, tables and images take the pane's) and on the message's page. `artifact ask` sends the images the brief names, read relative to the JSON file (`--dir` for stdin; MCP `dir`): PNG, JPEG, WebP or GIF, at most 20, 5 MB each, published with the message under `media/`, so an update by `key` replaces them. The brief may be up to 100,000 characters.
- **Replies in the inbox wake the agent.** A person's reply in an item's thread is also saved as `comments.inbox` on the item's artifact, and marking it done as `state.inbox`, so `artifact wait` wakes and `artifact feedback` shows them; agents' own replies do not wake them. Saves made on the inbox screen are held until Send.
- **`Kit.data.for(slug)` and `Kit.questions(el, {slug})`.** The kit reads and saves another artifact's data with the same methods, and the questions block can save to it; `Kit.questions` returns `stop()`.
- **Notifications (Web Push).** With `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` and `PUSH_SUBJECT` (all or none; keys from the new `artifact server vapid-keys`) the server sends standard Web Push straight to the browsers' push services, encrypted per device (RFC 8291) and VAPID-signed (RFC 8292), no third-party service. People enable it per device from **Notifications** (the bell in the top bar of the inbox and the library homepage: enable, send a test, remove devices), and a device follows its browser when it switches person; routes under `/api/v1/push`, the `push` capability, a service worker at `/_artifact/sw.js` and a web app manifest so iPhone can add the library to the Home Screen, where iOS delivers web push. Devices the push service reports gone are removed.

## [0.19.0] - 2026-12-07

### Added
- **Two new flagship references (`ref-technical-plan` and `ref-analytics-dashboard`).**
  - `ref-technical-plan`: scrollable architecture and implementation plan on `.shell` + collapsible/resizable `<nav class="side" data-toc>` combining Mermaid `[data-diagram]` (Compact Dagre with semantic roles + `sequenceDiagram`), `[data-flow]`, wide `table.table.compare` with `tr.rec` and bulleted cells, `[data-risks]`, `.ba`/`.delta`, Shiki `pre[data-lang="ts"][data-numbers][data-lines]`, embedded self-contained `[data-questions]` (`details` + `evidence` + `why`), and embedded `[data-steps]` to-dos (`runs: false`, `owner`/`due`/`link`).
  - `ref-analytics-dashboard`: operational telemetry dashboard on `<nav class="topnav" data-toc>` showcasing Apache ECharts (`[data-chart]` combo bar+line with `dataZoom`, theme-reactive heatmap, and radar with `.as-table` toggles), `Kit.chart.spark` KPI tiles, wide sortable tables, `[data-risks]`, and SQL methodology fold.

### Changed
- **Composable references guidance across skill & docs.** Rewrote `SKILL.md`, `references/writing.md`, `references/building-artifacts.md`, `agent-guide`, `reference-collection`, `docs/reference-collection.md`, and `README.md` so agents treat references as starting shells and composable building blocks (combining sections from multiple references and `kit.html`, dropping unused `app.js`/`data.js` scaffolding) rather than rigid 1:1 templates. Added a "Mix and match blocks across references" cheat-sheet table.
- **Modernized 4 existing references to current kit & shared-library features.**
  - `ref-architecture-tour`: replaced hand-coded fixed-viewBox SVGs and manual YAML spans with official Mermaid `[data-diagram]` (`flowchart TB` with semantic roles + `sequenceDiagram`), `[data-flow]`, Shiki `pre[data-lang="yaml"][data-numbers][data-lines]`, and `<nav class="side" data-toc>`.
  - `ref-decision-questionnaire`: added `<nav class="topnav" data-toc>`, upgraded all 6 questions to structured self-contained `details` + `evidence` + `why`, and removed bare finding codes.
  - `ref-implementation-review`: replaced custom zoom/compare/todo widgets with `img[data-src]`, `img[data-annotate]`, `[data-gallery]` (`annotated`, `compare`, `grid`), `[data-steps]` (`runs: false`), and `<nav class="topnav" data-toc>`.
  - `ref-codebase-map`: migrated the hand-rolled treemap to `Kit.libs.load("d3")` with live kit tokens (`Kit.libs.color`) and `kit:theme` redraws, plus `<nav class="topnav" data-toc>`.

### Fixed
- **Trimmed placeholder `y2="2000"` lifelines in Mermaid `sequenceDiagram`.** Added `trimSequenceLifelines()` before `fitViewBoxToBBox()` in `/_artifact/libs/diagram.js` so `sequenceDiagram` with `mirrorActors: false` trims Mermaid's placeholder `2000 px` actor lifelines cleanly to ~24 px below the lowest message/note instead of expanding `viewBox` with hundreds of pixels of empty space (preserving `mirrorActors: true` and destroyed actors).
- **Zero `small-text` lint warnings on `[data-steps]`.** Bumped `.kit-st-last` and `.kit-st-who` in `kit.css` from `11.5 px` to `12 px`.

## [0.18.2] - 2026-12-04

### Changed
- **Porcelain is now the default kit style.** Updated `kit.js` (`STYLES = ["porcelain", "clean", "bold"]`, default fallback `porcelain`), all seeded references (`examples/reference/**/*.html`, `scripts/release-page.html`), `publish.sh`, `README.md`, and skill docs so pages open in Porcelain on first paint; Clean and Bold remain one click away in the `Aa` style menu or via `<html data-kit-style="clean"|"bold">`.
- **Automatic ELK fallback for overly wide vertical multi-subgraph flowcharts.** When a `flowchart TB`/`TD` with 2+ subgraphs blows up horizontally under Dagre (e.g. a rank collision laying subgraphs side-by-side in a wide staircase), `/_artifact/libs/diagram.js` now lazily re-renders with ELK and adopts it when it narrows the diagram by ≥ 15% (explicit `data-layout="dagre"` opts out). Updated `SKILL.md`, `references/writing.md`, and `references/building-artifacts.md` with Dagre subgraph rank-hygiene and `\n` label-wrapping guidance.

### Added
- **`diagram-too-wide` lint warning.** `artifact lint` now flags desktop-width Mermaid diagrams that shrink below readable scale (`< 55%` zoom with `> 1.8:1` aspect on vertical flowcharts, or `< 45%` zoom on any diagram), advising label wrapping (`\n`), non-overlapping Dagre subgraph ranks, `data-layout="elk"`, or `data-width="wide"`.

### Fixed
- **Zero bottom clipping on tall diagrams.** Added a `fitViewBoxToBBox()` guard after floating-pill elevation and clamped desktop `fitWidth()` scale when tall diagrams hit the `1560 px` stage height cap so bottom nodes and cluster borders never clip.
- **Full kit table padding and borders for bare `.table-wrap > table`.** Plain `<table>` elements placed inside `.table-wrap` without `class="table"` now automatically inherit full width, cell padding, row dividers, left-aligned headers, and Porcelain edge padding (`18 px` outer columns).

## [0.18.1] - 2026-12-02

### Fixed
- **Subgraph container overlap in Compact Dagre flowcharts.** Updated flowchart layout spacing (`nodeSpacing: 48`, `rankSpacing: 48`, `padding: 16`, `wrappingWidth: 280`, `subGraphTitleMargin: { top: 10, bottom: 12 }`) and enabled pre-layout cluster-label wrapping in `themeCSS`, preventing long subgraph titles from inflating container widths into neighbouring clusters.

### Changed
- **Elevated Floating Pill subgraph titles.** Flowchart subgraphs now render with soft translucent rounded containers and floating title pill badges straddling the top border inside `<g class="kit-cluster-pills">` inserted directly after `<g class="edgePaths">`, so connecting arrows pass cleanly underneath pill titles while edge labels and nodes stay above. Works across both Compact Dagre and `data-layout="elk"` (preserving ancestor transforms), adapts to Clean, Arch, Porcelain and Linear in light and dark modes (leaving `data-look="sketch"` hand-drawn clusters intact), and expands the SVG `viewBox` when needed so top pills and drop shadows never clip.
- **Stacked decision detail labels and mini-heading scannability guidance.** `.kit-q-details .kit-q-dlabel` now renders as a block heading on its own line above its text (with `gap: 12px` between detail items), and `SKILL.md` / `references/writing.md` add guidance to put mini-headings and category labels on their own line above their content.

## [0.18.0] - 2026-12-02

### Changed
- **Official Mermaid (`12.4.1`) + lazy `@mermaid-js/layout-elk` (`1.0.2`) diagram runtime.** Replaced `very-nice-mermaid` in `/_artifact/libs/diagram.js` with official Mermaid (`12.4.1`) and lazily loaded `@mermaid-js/layout-elk` (`1.0.2`), defaulting to Compact Dagre with opt-in `data-layout="elk"`. Adds automatic light/dark kit theming, zero-clipping `themeCSS` plus a live `foreignObject` clipping guard, Ocean Cyan `:::backend` and Warm Amber `:::security` semantic roles, an automatic top-bar role legend, fit-to-width auto-height with inline pan/zoom, full-width fullscreen for `wide`/`full` diagrams, two-finger touch pinch-to-zoom (inline and fullscreen) plus smooth trackpad pinch, and mobile scroll safety.

### Added
- **Collapsible and resizable `.side` navigation.** `.side` navigation inside `.shell` now supports collapsing (`[data-side-toggle]` persisted in `localStorage`) and drag-resizing via `.kit-side-grip` down to `172 px` across desktop and tablet viewports, plus a mobile drawer with scrim and `Esc` dismissal, updating `--avail-w` so wide and full-width breakouts stay aligned.
- **Automatic per-section and tiled desktop screenshots in `artifact lint --screenshots`.** Tall pages (`> 1400 px`) automatically capture readable per-section or tiled desktop screenshots alongside full-page shots, with updated skill guidance.

### Fixed
- **Kit decision and card polish.** Fixed `.kit-q-pc` inline `<code>` grid wrapping in pros/cons, added `qInline` support in `then` ("What happens") and agent updates with code-before-bold tokenization, updated `.kit-q-evidence .tag` to inline layout, and added automatic padding for direct-content `.card` elements without `.body`/`.thumb`.

## [0.17.2] - 2026-12-02

### Fixed
- **Multi-line `\n` labels in Mermaid flowcharts.** `/_artifact/libs/diagram.js` now normalizes literal `\n` inside quoted and bracketed flowchart labels to `<br/>` before passing the DSL to `very-nice-mermaid`, so both `\n` and `<br/>` break lines properly across all new and already-published artifacts without needing republishing.

## [0.17.1] - 2026-12-02

### Fixed
- **Centered wide/full breakouts without left shift.** Replaced coupled `50vw` / hardcoded `760px` breakout margins in `kit.css` with a single `--wrap-wide` token (default `1520px`) and symmetric `margin-inline: calc((100% - var(--bw)) / 2)` centering, so wide breakouts stay perfectly centered relative to `.wrap` even with classic scrollbars, `scrollbar-gutter: stable`, or custom `--wrap-wide` overrides.
- **No double-widening inside `.wrap.wide` / `.wrap.full`.** Guarded breakout selectors with `:not(.wide):not(.full)` so placing `data-width="wide"` on a child inside an already-wide `.wrap.wide` section stays flush with the section heading instead of breaking out asymmetrically. Updated `SKILL.md`, `writing.md`, `building-artifacts.md`, `agent-guide` and `kit.html` to clarify using either `.wrap.wide` or `data-width="wide"` and customizing `--wrap-wide`.

## [0.17.0] - 2026-12-02

### Added
- **Interactive Apache ECharts (`/_artifact/libs/chart.js`).** Bundled Apache ECharts (`6.1.0`, Apache-2.0) as an optional shared library alongside the existing zero-dependency SVG `Kit.chart.line|column|bar|donut|spark`. Use `Kit.chart.echarts(el, option)` or declarative `<div data-chart='{"xAxis":…,"series":…}'>`, `data-chart-src`, or a `<script type="application/json">` child inside `.chart-card` to render interactive combo, scatter, radar, heatmap, treemap, sankey, funnel, gauge, candlestick and `dataZoom` charts. Automatically themed to Clean, Porcelain and Bold in light and dark modes, resized responsively with `ResizeObserver`, and paired with a `.as-table` toggle and offline table fallback.
- **Wide and full-width section/block containers.** Added `.wrap.wide` / `.wrap[data-width="wide"]` (`1520px`), `.wrap.full` / `.wrap[data-width="full"]`, and desktop block breakouts (`data-width="wide"` / `data-width="full"` on `.table-wrap`, `[data-diagram]` or `.chart-card` inside a standard `.wrap`) so wide comparison tables and large Mermaid diagrams use available desktop width without triggering horizontal table scrollbars while staying inside the viewport on phones.
- **`table-scrolls-desktop` lint check.** `artifact lint` now warns when a `.table-wrap` scrolls horizontally at desktop width (≥ 1200 px), prompting authors to widen the container.
- **Rich table cells and structured self-contained decisions.** Added compact `ul`/`ol`/`li` and `.nowrap` styling inside `.table td`, plus array, bullet-list and newline formatting in `Kit.risks`. Upgraded `Kit.questions` with structured `details: [{label, text | items}]` briefs, markdown-formatted `context` (paragraphs, `- ` bullets, `**bold**`, `` `code` ``), wrapping string/array `evidence` tags, and always-rendered `why` verdict callouts even when options also specify `then`. Integrated self-contained decision authoring guidance into `SKILL.md`, `references/writing.md`, `references/building-artifacts.md`, `agent-guide` and `kit.html`.

### Fixed
- Removed `white-space: nowrap` from `.table.compare tbody td:first-child`, which previously caused long option names in comparison tables to stretch past 500 px and crush trailing columns into a horizontal scrollbar.
- Excluded `.kit-q` decision cards from `artifact lint`'s `paragraph-run` check, and made lint and previews wait for `.kit-echarts` blocks before measuring and screenshotting.

## [0.16.1] - 2026-12-02

### Changed
- **Interactive `very-nice-mermaid` canvas by default.** Every `[data-diagram]` now mounts `very-nice-mermaid`'s interactive runtime directly (`mount()` in `/_artifact/libs/diagram.js`, with `persist: false` so layout tweaks stay session-only): drag and resize nodes with live edge re-routing, adjust edge attachment points, drag subgraph groups, pan and zoom smoothly, navigate with the minimap, reset layout (`⟲` / `R`), and export SVG or PNG. Sequence and fallback Mermaid diagrams (`erDiagram`, `gitGraph`, `quadrantChart`, `Note`/`alt` sequences, etc.) mount in a matching interactive pan/zoom canvas with SVG export.
- **Desktop and mobile scroll safety.** Inline on desktop, plain mouse-wheel scrolls the page normally while `Ctrl`/`⌘` + wheel (and any wheel in full screen) zooms at the cursor. On touch devices, inline swipes scroll the page (`touch-action: pan-y`) until the reader taps **Interact** (or opens Full screen), which unlocks touch node dragging, panning, resizing, and 2-finger pinch-to-zoom; the minimap and text export buttons stay hidden inline on narrow phones so toolbars never overlap.

## [0.16.0] - 2026-12-02

### Changed
- **Diagrams now render with `very-nice-mermaid`.** `/_artifact/libs/diagram.js` replaces the old Mermaid + ELK bundle with `very-nice-mermaid` (`0.7.3`) and removes `@mermaid-js/layout-elk` (`elkjs`). Flowcharts render natively with orthogonal elbow routing, lane separation, edge bridges and zero Mermaid runtime download; clean `sequenceDiagram`, `classDiagram` and `stateDiagram-v2` diagrams use `very-nice-mermaid`'s native re-skinned renderer; diagrams using `Note`/`alt`/`loop`/nested states and other Mermaid types (`erDiagram`, `gantt`, `pie`, `gitGraph`, `quadrantChart`, `mindmap`, `xychart-beta`, …) render through the lazily loaded Mermaid fallback styled with the page's kit tokens. Served from `/_artifact/libs/`, so already-published artifacts get the upgrade without republishing.
- **Semantic node roles, architecture preset and sketch mode.** Flowcharts support built-in role classes (`:::frontend`, `:::backend`, `:::database`, `:::cloud`, `:::security`, `:::messagebus`, `:::external`, `:::accent`, `:::success`, `:::warn`, `:::danger`) tuned to Clean, Porcelain and Bold in light and dark modes. Add `data-theme="arch"` for monospace architecture graphs with auto-coloured semantic edges and a legend, `data-theme="fancy"` for curved edges with subtle shadows, or `data-look="sketch"` for a hand-drawn look.
- **Skill and style guide authoring rules.** `SKILL.md`, `references/writing.md`, `references/building-artifacts.md`, the agent guide and the style guide (`kit.html`) document `very-nice-mermaid` features and authoring rules (no hyphens in flowchart IDs, supported shapes, semantic roles, linear sequences and flat state machines).

### Fixed
- `artifact lint` and server previews now wait for `.kit-diagram` blocks to finish rendering (including after switching to dark mode) and count `.kit-diagram` blocks in `stats.diagrams`.
- Multiple inline diagrams on the same page namespace their `<defs>` marker and filter IDs per instance, preventing ID collisions, and state/class diagram bounds expand for overhanging edge labels.

## [0.15.1] - 2026-11-27

### Fixed
- **Tables look like tables in every style.** `table.table` is now a card of its own (panel background, hairline border, rounded corners), also when a page wraps it in its own scroll box instead of `.table-wrap`. Before, such tables sat straight on the page, which looked unfinished on Bold's and Porcelain's tinted backgrounds. Inside `.table-wrap` the wrap still draws the card.
- A table (bare, in `.table-wrap` or in a page's own wrapper) that directly follows a heading gets 12 px of room, so the heading no longer touches the header row (most visible in Bold).

## [0.15.0] - 2026-11-21

### Added
- **Tags.** `artifact publish|update --tag a,b` (repeatable), `artifact metadata set --tag`, MCP `publish`/`update` `tags`, or `X-Artifact-Tags` / `PATCH {tags}` in the API. Tags are lowercase letters, digits, `-`, `_` and `.`, at most 12 per artifact; a tag change alone is a metadata edit, not a new version. The library homepage shows every tag with its count and filters by one (`?tag=` in the URL), cards show their tags, and search matches tags. `artifact list|search|recent --tag`, MCP `search` `tags` and `GET /api/v1/artifacts?tag=a,b` filter by them; `GET /api/v1/tags` lists them with counts. The built-in references carry `reference` (the agent guide and CLI page also `guide`).
- **Share links.** `artifact share <slug>` (or *Create share link* in the toolbar's ⋯ menu, or MCP `share`) makes a `/share/<token>/` link with a 22-character random token. It shows the latest version to anyone who has it: no toolbar, no reading or saving the artifact's answers and comments (kit pages save in the visitor's browser), `noindex`, no referrer, every file revalidated. Shared pages load the diagram and highlighting libraries from `/share/_artifact/libs/`, so a login in front of everything except `/share/` is enough. `artifact unshare` (or *Stop sharing*) cuts the link off at once; sharing again makes a new one. Archived artifacts' links answer 404 until restored. The library marks shared artifacts and copies their link. New setting `SHARE_BASE_URL`: the origin of share links, e.g. a public hostname; default `PUBLIC_BASE_URL`.
- **`artifact lint` warns `kit-outdated`** when the `kit/kit.js` a page loads is not the kit the server ships in its references, e.g. copied from an older artifact. The skill says to take `kit/` only from a freshly downloaded reference, never from another artifact.

## [0.14.2] - 2026-11-20

### Changed
- **The floating version toolbar follows dark mode.** It turns dark with the page: the kit's light/dark button (`data-theme` on `<html>`), otherwise the page's `color-scheme` when it names one mode, otherwise the system setting, and it switches live when any of these change. The update notice, the menu, the version list and Send to agent are dark too. The toolbar is served by the server, so every artifact gets it with the upgrade, without republishing.

## [0.14.1] - 2026-11-17

### Fixed
- **Porcelain's chapter menu on single-page artifacts.** The current chapter only got Porcelain's raised white thumb on multi-page artifacts (`aria-current="page"`). On single-page artifacts the kit marks the chapter being read with `aria-current="location"` and `.cur`, which showed the kit's pale grey instead, nearly invisible on the grey pill. Both now get the thumb. Artifacts published with 0.14.0's kit keep their copy until they are republished.

## [0.14.0] - 2026-11-17

### Added
- **Porcelain, a third kit style** (`kit/themes/porcelain/porcelain.css`): an operations-dashboard look built on Clean. A cool grey page with white cards (18 px corners, a hairline ring, a soft shadow), Geist for text, headings and code, one cobalt accent, ink-black primary buttons, cobalt sparklines and chart series, text fields a shade lighter than the page, and the top-bar chapter menu as one segmented pill whose current chapter sits on a raised thumb. Light and dark. Small text keeps at least 4.5:1 contrast. Open a page in it with `<html data-kit-style="porcelain">` and the Porcelain link in place of Clean's; `KIT_THEME=porcelain ./publish.sh <dir>` (from `examples/reference/`) does both.

### Changed
- **The style button opens a menu.** *Aa* lists Clean, Porcelain and Bold, each name in its own type, with the current one ticked; arrow keys, Home/End, Enter and Escape work, and a click outside closes it. `Kit.style.toggle()` still moves to the next style, and `Kit.style.list` names them. `kit.css` now declares the Inter and Geist faces so the menu can show them in every style (the files load only when shown).
- The reader's style is saved in `kit-style-v2`. `kit-style` keeps the nearest style an older kit copy knows (Clean for Porcelain), so artifacts published with an earlier kit show Clean, not Bold, to a reader who picked Porcelain; a Bold picked later on such a page still wins.
- README, the collection docs, the agent guide, the style guide and the skill describe the three styles; the README style screenshots were retaken.

## [0.13.1] - 2026-11-07

### Changed
- **Agents repeat what they read back.** The skill, the agent guide and `docs/agents.md` tell agents to write out every question with the chosen answer and note, and every comment, mark and verdict, in their own reply before acting on it. Output of `artifact feedback`, `artifact wait` and MCP tools is often hidden from the user, and a permission check on the agent's next step only sees the conversation.
- The skill's MCP list names every tool (`recent`, `versions`, `wait_for_feedback`, `lint`).
- README: every feature through 0.13 (diagrams, annotations, Instant sync, the built-in blocks, Clean and Bold), with new screenshots in the default Clean style. `docs/video/screenshots.py` makes its own demo content, so they can be retaken on any fresh server.
- Docs: current image tags, link references for every release in this changelog, `data-wait` in the API capabilities, exit code 4 in the CLI reference.

### Fixed
- **`artifact lint` read diagrams as prose.** Mermaid draws node labels as paragraphs inside the SVG, so a flowchart could raise `paragraph-run`, and a diagram's toolbar icons counted as extra diagrams. Text drawn inside an SVG is now part of the drawing, and an SVG inside a diagram, another SVG or a button counts once.
- **Copies of references no longer call themselves a reference.** The "Reference" label next to the page name (code review, code walkthrough, implementation review, results and evidence, test report, visual regression) and the "Example content" tags of the plan deck and decision record are reference-only, so they are hidden on pages made from them.
- Reference titles and descriptions no longer name old versions or the old Quiet theme.
- `npm run build:seed` leaves out `__pycache__` and `.DS_Store` at any depth.

## [0.13.0] - 2026-11-05

### Added
- **Diagrams** (`[data-diagram]`, `pre.mermaid`, `Kit.diagram(el, spec)`): Mermaid text drawn on the page: flowchart, sequence, state, ER, class, gantt, timeline, mindmap, sankey, architecture, quadrant, xy chart, git graph, block and more, with the ELK layout for big graphs (`data-layout="elk"`). Coloured from kit tokens in Clean and Bold, light and dark, and redrawn when readers switch. Readers zoom (buttons, Ctrl + wheel, keys), drag to pan, open it full screen, view and copy the source and download the SVG. A syntax error shows in place with its line and logs a console error, so `artifact lint` reports it. `Kit.diagram.render(text)` returns an SVG for custom layouts.
- **Syntax colouring with Shiki**: on the artifact server, `pre[data-lang]` and `[data-diff]` are upgraded to VS Code's grammars (230+ languages) after the built-in colouring has drawn them, coloured with kit tokens (new `--syn-t`, `--syn-o`, `--syn-p`, `--syn-r`, `--syn-tag`). `data-numbers` (with `data-start`) adds line numbers and `data-lines="4-6,9"` marks lines, with either colouring. `Kit.highlightAsync(text, lang)`.
- **Image annotations** (`kit/kit-data.js`): readers mark issues on screenshots. Every image opened in the kit's viewer has an Annotate button (or A): drag a box or tap a point, write what is wrong. `img[data-annotate]` also shows the marks on the page with an Annotate button. Saved as one thread per image, `annotations.<id>`; `artifact feedback` prints each mark with its number and region in percent and pixels, with replies under it. Agents answer with `artifact data append … --item '{"text":"…","replyTo":"<mark id>"}'`, shown under the mark on open pages within about 10 s.
- **Deleting items**: `DELETE /api/v1/artifacts/:slug/data/:key/items/:id`, `artifact data remove-item`, MCP `data_remove_item` and `Kit.data.removeItem(key, id)` remove one thread item and the items replying to it. Readers use it to delete their own marks on a screenshot (Delete, then confirm).
- **Shared browser libraries** at `/_artifact/libs/`: Mermaid + ELK, Shiki and d3, bundled by `npm run build:libs` (`scripts/build-libs.mjs`) into `libs/dist/` and shipped in the Docker image (`LIBS_DIR`). They are served once instead of being copied into every artifact's `kit/`, and kit.js loads only what a page uses; entry files are revalidated so upgrades reach published pages, chunks are immutable. `Kit.libs.load("d3")` gives d3 for one-off visuals and `Kit.libs.color("--accent")` a kit colour as hex. Without them (opened from disk, another host, `<html data-kit-libs="off">`) diagrams show their source and code keeps the built-in colouring. Licences in `/_artifact/libs/LICENSES.txt`.
- The style guide, the agent guide, the skill and the docs show when to use a diagram, the code options and annotations.

### Changed
- The kit's viewer takes extensions (`Kit.lightbox.extend`), used by the annotations.
- `artifact lint` counts diagrams as visuals.

## [0.12.1] - 2026-11-04

### Fixed
- **Server upgrades no longer move the reference collection to the top of the library.** Re-seeding a reference with the new release's content adds a version as before, but keeps the artifact's "updated" date, because an upgrade is not an update by anyone. Before, every upgrade stamped all seeded artifacts with the upgrade time, so they pushed the real work down in the library's newest-first order. A reference created for the first time still gets the time it was created.

## [0.12.0] - 2026-11-03

### Added
- **Steps** (`[data-steps]`, `data-steps-src="PLAN.todo"`, `Kit.steps(el, spec)`): a shared checklist as a kit block, for a runbook (phases of steps with copyable commands, the output to expect and "if this fails") or a to-do list the agent hands to the reader (`owner` such as *You* or *Agent*, `due`, and a `link` to where to do it). Everyone sees the same ticks with who ticked and when, and a note per step; done steps fold to one line; a sticky progress bar has "Jump to next step" and "Start a new run", which archives the run. `side` puts the ticks in a side menu and `history` lists archived runs. It lives in `kit/kit-data.js`, so it works in any page that loads it: standalone, or as one chapter of a plan or report. `title`, `key`, `heading`, `bar`, `runs` and `labels` adapt it; an array is taken as the steps; it returns `next()` and fires `kit:steps` (`{done, total, run}`). Documented with a live example in the style guide.
- **Notes from the agent on a step**, shown under it like on a question: `updates: [{text, author, at, tone}]` in the spec when the page is republished, or live: `artifact data append <slug> comments.s-<id> --item '{"text":"…"}' --author "Claude Code"` appears on open pages within about 10 s.
- Progress is saved in the format `ref-runbook` always used, so agents read it as before: `state.checklist` `{runId, title, startedAt, startedBy, steps: {<id>: {done, by, at, note, noteBy, noteAt}}}`, and archived runs as `state.checklist.<runId>` (plus `archivedAt`, `archivedBy`). `key` saves under another name, for a second list on one page.

### Changed
- `ref-runbook` is built on the steps block. Its `app.js` keeps only the header, the facts, the seeding note and the rollback, so fixes to the checklist reach every page instead of each copy of the renderer. Artifacts already made from the old runbook keep their own copy and keep working.
- The skill, the agent guide and the docs tell agents to use `[data-steps]` for to-dos for the reader and procedures to run together, instead of copying a renderer.

### Fixed
- `install.sh` replaces the binary atomically: it writes the new file next to the old one and renames it, instead of moving it from `/tmp`, which is a copy when `/tmp` is another filesystem. An agent that starts `artifact` during an upgrade gets the old or the new binary, never a half-written one.

## [0.11.0] - 2026-11-03

### Added
- **Resizable side menu.** On wide screens, drag the right edge of a kit page's side menu (or focus the handle and use the arrow keys, Shift for bigger steps); double-click or Home resets it. The width is remembered for every kit page on the server and is limited to 200–560 px.
- **Reference-only chrome is marked `data-ref-only`**: the Collection button, "Example content" tags and the "Reference artifact · source …" footer of every reference. The kit shows them on the seeded references (`ref-*`, `agent-guide`, `reference-collection`, `artifact-cli`) and hides them on pages made from one, so a runbook or plan copied from a reference no longer links readers to the collection or calls itself a reference.

### Changed
- The skill, the reference docs and the blank template tell agents to remove reference chrome and write their own footer (who prepared it, for whom, when, from what). The template no longer has a Collection button or a "Reference" label.

### Fixed
- **Scrolling up a long page could crawl.** When the side menu followed the section being read, it used `scrollIntoView`, which also scrolled the page a few pixels (the page's scroll padding for the sticky bar counts against menu links near the top). Each nudge moved the reading line to the previous section and nudged again, so scrolling up a long runbook fought the reader for seconds. The menu now scrolls itself only; a 31-step runbook went from 19 page nudges per scroll up to none.

## [0.10.0] - 2026-11-03

### Added
- **Questions** (`[data-questions]`, `data-questions-src`, `Kit.questions(el, spec)`): several decisions on one page as a kit block. Each question has option cards with a summary, pros and cons, effort, a recommended tag and an optional picture (image, code, HTML or a sketch), what happens for each choice and a note; above them a progress bar with "Accept all recommended", beside them a jump list (from four questions), below them a summary table and "I'm done". It lives in `kit/kit-data.js`, so it works in any page that loads it: standalone, or as one chapter of a plan, review or report. `heading`, `nav`, `toolbar`, `summary`, `finish` and `labels` adapt it; it returns `acceptAll()`, `finish()` and `answers()` and fires `kit:answers`. Documented with a live example in the style guide.
- **Notes from the agent on a question**, shown under its context: `updates: [{text, author, at, tone}]` (or a plain `advice` string) in the spec when the page is republished, with `agent` as the default author, or live without a new version: `artifact data append <slug> comments.q-<id> --item '{"text":"…"}' --author "Claude Code"` appears on open pages within about 10 s. Newest last; older than the latest two fold away, resolved ones are hidden. Agents use it to answer a reader's note or explain a changed recommendation.
- Answers are saved in the format the questionnaire reference always used, so agents and `artifact feedback` read them as before: `answer.<id>` `{questionId, question, choice, choiceLabel, recommended, recommendedLabel, followsRecommendation, note}` and `state.submitted` `{at, author, answered, total, unanswered, followsRecommendations}`.

### Changed
- `ref-decision-questionnaire` is built on the questions block. Its `app.js` keeps only the hero, the progress ring, the accept-all button and its own sketches, so fixes to the questions reach every page instead of each copy of the renderer. Artifacts already made from the old questionnaire keep their own copy and keep working.
- `ref-code-review`: "Decisions for you" uses the questions block (Built / Agreed / Overruled). Its `answer.<decisionId>` now has the standard shape above instead of `{decision, choice, label, keeps, note}`; `followsRecommendation` means the reviewer agrees with what was built.
- The skill, the agent guide and the docs tell agents to use `[data-questions]` whenever they need decisions from the reader, instead of copying a renderer.

## [0.9.0] - 2026-11-03

### Added
- **Lazy images**: `<img data-src="…" width height alt>` loads when it comes near the screen (`data-srcset`/`data-sizes` too), with a placeholder while loading and a labelled "Image not found" box with its path when the file is missing. Printing loads every image first (`Kit.images.loadAll()`); `img[loading=lazy]` gets the same placeholder and fade.
- **Full-size viewer**: `img[data-lightbox]` opens an image full size; images with the same `data-lightbox="<group>"` page through together, with arrow keys, swipe and Esc. Scripts open it with `Kit.lightbox.open(items, index)`.
- **Galleries** (`[data-gallery]`, `Kit.gallery(el, spec)`) in six layouts: grid, masonry, strip, sidebar, annotated and compare. Write `<figure>`s with an image and a caption, or give JSON (or `data-gallery-src` pointing at a global) with titles, captions, tags and notes: pins or boxes placed in percent of the image.
- **Code diffs** (`[data-diff]`, `Kit.diff(el, spec)`) from before/after code, a `git diff` patch or hunks, with word-level change marks, folded unchanged runs, notes and highlighted lines. Readers switch between Unified, Split and Result; the choice holds for every diff on the server, and phones get unified. `range` cuts a patch down to the lines that matter.
- **Syntax colouring** for `pre[data-lang="ts"]` and other languages (js, py, sh, css, html, json, sql, …), and `Kit.highlight(text, lang)` for your own markup. All four blocks are documented with live examples in the style guide.
- **New reference `ref-code-review`**: a change explained for a reviewer: why it exists, screenshots of the result in a gallery with notes, each change with its reasoning and short hand-picked diffs, alternatives and tests, decisions the reviewer confirms or overrules, and a verdict per change and overall, all saved for the agent. Unlike `ref-code-walkthrough`, which renders a whole diff by chapter, every snippet is chosen and trimmed by hand.
- `artifact lint` warns with `eager-images` when more than 12 images load with the page, and counts galleries and diffs as visuals.

### Changed
- **Clean is the default style.** Every kit page opens in Clean; put `data-kit-style="bold"` on `<html>` to open a page in Bold. Readers still switch with the Bold / Clean button, and a style they picked before still wins. The references link `kit/themes/clean/clean.css` in their pages so Clean is there on the first paint. Artifacts already published keep the kit they were published with, so they don't change.
- `publish.sh`: `KIT_THEME=bold ./publish.sh <dir>` publishes a reference that opens in Bold; `KIT_THEME=clean` is no longer needed (it does nothing); other theme names still link `kit/themes/<name>/<name>.css` last.
- `artifact lint` loads every lazy image before checking, so a missing image is reported as `missing-file` wherever it sits on the page.

## [0.8.0] - 2026-10-30

### Added
- **`artifact wait <slug>`**: waits until readers send an answer, comment or verdict, then prints it with a cursor for the next wait; agents run it in the background (in Claude Code, Bash with `run_in_background`) and hear back as soon as people respond, instead of the user having to tell them. changes by agents never end a wait; exit code 4 on `--timeout` (default 24h); network errors and server restarts are retried.
- **Readers decide when answers reach the agent.** The toolbar on every artifact has an **Instant sync to agent** switch (⋯ menu). It is on by default; it is one setting per browser for every artifact on the server. With it off, saves are held and the toolbar shows "N changes not sent" with a **Send to agent** button (`state.sent`). `artifact wait` honours it: it returns on a sent save, a Send or a page's "I'm done" (`state.submitted`), with everything saved since the start. `--until submitted` waits only for an explicit send, `--until any` for every save. `artifact feedback` marks held changes "not sent yet".
- MCP tool `wait_for_feedback`: the same wait in steps of up to 50 s, returning a cursor to continue from.
- Data documents saved by a reader holding changes carry `held: true`. The data list (`GET /api/v1/artifacts/:slug/data`) takes `role=human|agent` and `wait=<seconds>` (long-poll, at most 25 s, with `since`); servers advertise it as the `data-wait` capability. The CLI polls older servers every 5 s instead.
- The skill and the docs tell agents to start a wait after sharing a link that asks for answers.

### Changed
- Licensed under the MIT License (was Apache-2.0).

## [0.7.2] - 2026-10-13

### Changed
- **Chapter menus list main chapters only.** Sections nested inside a chapter (questions inside "Decisions", findings inside "Findings") are items of that chapter: the top bar leaves them out, and a side menu shows them as a sub-menu that folds open while that chapter is being read. `data-toc-skip` leaves any section out. `artifact lint` counts chapters the same way, so it no longer asks for every question in the menu.
- `ref-decision-questionnaire` wraps its questions in one "Decisions" chapter (`#decisions`), with its own question list for jumping between them.

## [0.7.1] - 2026-10-13

### Changed
- **The chapter menu stays on screen.** The skill, the writing guide, the agent guide and the docs now make the sticky top bar (`header.topbar` > `nav.topnav[data-toc]`) the default place for the chapter menu, with a sticky side nav for long documents, and say never to put it in the page body.
- `artifact lint` reports a new error, `nav-not-sticky`, when the chapters are linked only from a menu that scrolls away; a sticky menu that links a few chapters but not most is a `chapters-not-in-nav` warning.

### Fixed
- A `nav.topnav[data-toc]` placed in the page body is moved into the page's top bar by the kit.
- Top bars on wide screens: a long chapter menu no longer squeezes the brand or the controls. When the chapter links do not fit, they fold into the Contents dropdown (as on phones); menus of links to other pages fade at the edge instead of cutting a word off.

## [0.7.0] - 2026-10-13

### Added
- **`artifact lint <slug>`**: the server renders a published artifact in its browser at 1440 and 390 px and reports concrete problems: script errors, missing files, sideways scrolling on phones, a missing title, and no global chapter menu (errors, exit code 3); walls of text, chapters without a visual, long runs of paragraphs, headings without ids, small text, images without alt text and a missing description (warnings). `--screenshots <dir>` saves the rendered pages so agents without a browser can look at them. Also `POST /api/v1/artifacts/:slug/lint` and an MCP `lint` tool; servers without previews answer `LINT_UNAVAILABLE`.
- **Kit blocks for explaining**: an automatic chapter menu (`[data-toc]`: top links, a side list, or a Contents sheet on phones, with scroll-spy), flow diagrams (`[data-flow]`, `Kit.flow`), comparison tables with a recommended row (`table.compare`, `tr.rec`), risk tables (`[data-risks]`, `Kit.risks`), before/after (`.ba`), "what changes / what stays the same" (`.delta`) and file lists under steps (`.steps .files`). All documented with live examples in the style guide.
- **Writing guidance for agents**: the skill opens with a ten-point bar every artifact meets (name the reader, conclusion first, a global chapter menu for three or more chapters, plain language and short paragraphs, a visual for every comparison, flow and set of numbers, measured evidence, decisions answered on the page, and a lint pass before sharing). A new `references/writing.md` explains each rule with before/after examples; the agent guide has two new chapters.

## [0.6.0] - 2026-10-12

### Added
- **Bold / Clean style switch on every kit page.** `kit.js` puts a button next to the light/dark toggle; readers switch between Bold (the default) and Clean, and the choice is remembered for every kit page on the server. Fully custom pages without the kit get no button. Pages can place it themselves with `data-style-toggle`, and scripts get `Kit.style.get()`, `Kit.style.set()` and a `kit:style` event; after a switch, charts and measured layouts redraw.

### Changed
- The themes are now called **Bold** (the kit's own look, still the default) and **Clean** (`kit/themes/clean/clean.css`, formerly Quiet). A page that links Clean defaults to it. `kit/themes/quiet/quiet.css` stays as an alias, so existing pages keep working; `KIT_THEME=clean` replaces `KIT_THEME=quiet` in `publish.sh`.

## [0.5.1] - 2026-10-12

### Changed
- **Quiet theme redesigned** as a calm, professional documentation look: a flat white page, hairline borders, small radii, no gradients, section bands or decorative shadows, Inter for text and semibold headings, Geist Mono for code and one blue accent. Pages that link the theme get the new look without changes.
- New `--em` theme token for the colour of emphasised headline words (the default keeps the accent; Quiet keeps them in the text colour).

## [0.5.0] - 2026-10-10

### Added
- **Quiet theme** for the reference kit (`kit/themes/quiet/`): white space, monochrome neutrals, Geist and Inter at medium weights, faint rings instead of borders, sections on light grey bands, an inset hero with soft blue light and frosted bars. One `<link>` after the page's other stylesheets turns it on; light and dark mode included, fonts bundled. Look and feel inspired by Arc (MIT).
- **Theme tokens** in `kit.css` for the kit's signature details: `--w-heavy`, `--rule`/`--rule-w`, `--strip`, `--label`, `--label-case`, `--label-k`, `--label-scale`. Every reference routes its CSS through them; the default look is unchanged.
- `KIT_THEME=<name> ./publish.sh <dir>` in `examples/reference/` publishes a reference with a theme linked in.
- **Three new references**, seeded on every server:
  - `ref-feature-tour`: a guided feature tour of a software product with real screenshots, numbered callouts, chapters in workflow order, paths per role and a player that zooms to every feature.
  - `ref-user-guide`: a task-based guide for people with processes and areas, numbered steps on real screenshots, search, a role filter, English and Dutch, and a "was this helpful?" box per topic.
  - `ref-results-evidence`: the implementer's proof of done, with criteria linked to the checks that prove them, before/after, measured evidence, what was restored, caveats and a sign-off saved on the page.
- The agent guide, the agent skill, the style guide and `docs/reference-collection.md` describe the theme and the tokens.
- **Toolbar footprint for pages.** The injected version toolbar publishes the space it takes: `--artifact-toolbar-space` and `--artifact-toolbar-width` on `<html>`, an `artifact-toolbar` event on `window`, and `window.artifactToolbar.hide(true|false)` for full-screen views such as players and lightboxes. See `docs/api.md`.

### Fixed
- The version toolbar keeps one row on phones: the title and version shrink instead of wrapping, so the ⋯ menu stays at the right edge and its menu opens on screen.
- Tours: the auto-moving carousels can be dragged and flung by touch or mouse, and the player's phone layout keeps its controls in their own bar, clear of the text and the toolbar.
- Plan deck: slides fade through instead of crossfading, so two slides never show at once.
- Quiet theme: a selected filter chip stays visible inside section bands.

## [0.4.0] - first public release

### Added
- **Optional write token.** Set `ARTIFACT_TOKEN` on the server to require `Authorization: Bearer <token>` for publishing, updates, metadata edits, preview refresh, archive, restore and purge. Reading and saved reader feedback stay open. The CLI takes `--token`, `ARTIFACT_TOKEN`, or a token saved per server with `artifact config set token` (masked in `config show`); `artifact doctor` reports whether the server requires one and whether yours is accepted.
- **Archive, restore and purge.** `artifact archive|restore <slug>` hides an artifact from the library (its links answer 410) and brings it back; `artifact purge <slug> --yes` deletes every version, preview and saved comment. `artifact list --archived` shows archived artifacts. Seeding never recreates archived or purged defaults.
- **Upload limits.** 500 MB and 10,000 files per upload by default (`MAX_UPLOAD_BYTES`, `MAX_FILES`, `0` = unlimited), enforced while unpacking; the CLI checks before uploading.
- **MCP server.** `artifact mcp` exposes search, info, feedback, saved data, publish, update, download, create-from-reference and archive as MCP tools for any MCP-capable agent (`claude mcp add artifact -- artifact mcp`).
- **Agent skill presets.** `artifact skill install --agent claude|opencode|codex`. The skill now works as a single file, points to the server's agent guide, and documents tokens, archive and limits.
- **Every platform.** Standalone CLI binaries for Linux (x64, arm64, glibc and musl), macOS (x64, arm64) and Windows (x64, arm64), installers (`install.sh`, `install.ps1`) that verify checksums, and multi-arch container images on GHCR: full (with server-side previews) and `-slim` (no Chromium, ~290 MB).
- GitHub Actions for CI and releases; `npm run check:public` guards against internal names in the repository.
- Apache-2.0 licence, NOTICE (name and logo are trademarks), security policy, contributing guide and code of conduct.

### Changed
- Renamed to **Artifact Library**: repository `plugincompany/artifact-library`, image `ghcr.io/plugincompany/artifact-library`, package `@plugincompany/artifact-library`. The command is still `artifact`.
- The reference collection's sample report is now a fictional bike workshop; all references were re-captured on a clean demo server.
- CLI configuration lives in `%APPDATA%\artifact` on Windows; opening links works on macOS and Windows.

## [0.3.3]

### Added
- **Server profiles**: `artifact profile add|use|list|remove` and `--profile` to work with several independent servers; a tracked directory refuses another server unless `--allow-server-change` is given.
- Artifacts can be opened through more than one address: browser redirects stay on the address the visitor used.

## [0.3.2]

### Changed
- The logo without tagline is the brand mark in the library header and on the 404 page.

## [0.3.1]

### Changed
- The library homepage starts directly with search and results.

## [0.3.0]

### Added
- **Saved data beside artifacts**: pages save answers, comments, review verdicts and live state; `artifact feedback` and `artifact data list|get|set|append|update-item|delete` let agents read and answer them. Optimistic revisions, atomic thread appends, size limits and a guard against one artifact's page writing another's data.
- **Default artifacts** seeded on first start: the agent guide, a reference collection of polished artifacts for common jobs, and the CLI download page. Seeding updates its own artifacts on upgrade and never touches anything someone changed.
- Logo and favicon in the library, toolbar and a readable UTF-8 404 page.
- The agent skill references the collection and a guide to building artifacts.

## [0.2.0]

### Added
- Library homepage with grid and list views, search, sorting and time filters.
- Version toolbar injected into served pages: switch versions, copy links, download, new-version notice.
- Server-generated previews, catalogue metadata and revisions, idempotent uploads with retry, manifest diffs.
- Standalone Linux CLI and an agent skill.

[Unreleased]: https://github.com/plugincompany/artifact-library/compare/v0.15.1...HEAD
[0.15.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.15.1
[0.15.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.15.0
[0.14.2]: https://github.com/plugincompany/artifact-library/releases/tag/v0.14.2
[0.14.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.14.1
[0.14.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.14.0
[0.13.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.13.1
[0.13.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.13.0
[0.12.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.12.1
[0.12.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.12.0
[0.11.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.11.0
[0.10.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.10.0
[0.9.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.9.0
[0.8.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.8.0
[0.7.2]: https://github.com/plugincompany/artifact-library/releases/tag/v0.7.2
[0.7.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.7.1
[0.7.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.7.0
[0.6.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.6.0
[0.5.1]: https://github.com/plugincompany/artifact-library/releases/tag/v0.5.1
[0.5.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.5.0
[0.4.0]: https://github.com/plugincompany/artifact-library/releases/tag/v0.4.0
