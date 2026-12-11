# Writing artifacts people can act on

SKILL.md has the rules as a checklist. This file explains them with examples. The same guidance is published on every server at `<server>/artifacts/agent-guide/`.

A good artifact is judged by one question: after a few minutes on the page, does the reader know what you did or propose, why, what it costs, and what you need from them? Styling and interactive blocks come from `kit/`. References are examples and starting shells, not rigid 1:1 templates: download the closest reference (or `_template`) to get fresh `kit/` and a clean page shell (`header.topbar` + `nav.topnav[data-toc]` or `.shell` + collapsible `nav.side[data-toc]`), drop any custom `app.js`/`data.js` scaffolding that doesn't fit, and freely combine blocks from multiple references and `<server>/artifacts/reference-collection/kit.html` (the complete live catalog of every kit block). The content, structure and evidence are your job.

## 1. Know the reader before you write

Write down, for yourself, in one line each:

- **Reader:** who opens the link (the maintainer, a reviewer, the operations lead, a customer).
- **Job:** what they must do with it (approve a plan, pick between options, verify finished work, follow progress).
- **Decision or answer you need:** the questions they must answer, if any.

Every section must serve that job. If a section helps only you, cut it or move it to an appendix chapter.

## 2. The first screen

The part of the page visible without scrolling must tell the reader:

1. what this is (title, one-line kind: "Implementation plan", "Review of finished work"),
2. the conclusion or proposal in one or two sentences,
3. what you need from them and where to do it ("Answer six decisions below; your answers reach the agent"),
4. status facts: author/agent, date, state (draft, awaiting approval, done).

Lead with the conclusion, then the reasons. Not: background → analysis → finally the proposal.

```html
<section class="hero">
  <div class="wrap hero-inner">
    <div class="eyebrow">Implementation plan · Artifact Library · Awaiting approval</div>
    <h1 class="display">Search the words inside artifacts, not only their titles</h1>
    <p class="lead">Text is extracted once per published version and searched in memory. No database, no new
      container. Six decisions need your answer before any code is written.</p>
    <a class="btn primary" href="#decisions">Answer the decisions</a>
  </div>
</section>
```

## 3. A global chapter menu (required for 3+ chapters)

Every chapter is a `<section id="…">` with an `<h2>`. A page with three or more chapters gets a global menu that links every chapter, highlights the one being read, and **stays on screen while reading**. The default is the sticky top bar, the first element in `<body>`:

```html
<header class="topbar">
  <a class="brand" href="#top"><i>S</i><span>Content search plan</span></a>
  <nav class="topnav" data-toc aria-label="Chapters"></nav>   <!-- kit fills it from section[id] > h2 -->
  <span class="spacer"></span>
  <button class="icon-btn" type="button" data-theme-toggle></button>
</header>
```

Put the `nav` inside the `header.topbar`, never in the hero or the page body: a menu in the body scrolls away after the first screen (`artifact lint` reports `nav-not-sticky`). Keep chapter titles short (two to five words, or `data-toc-label="Risks"` on the section) so the top bar fits; on phones the kit swaps the links for a Contents button.

**Main chapters only.** The menu is a table of contents, not an index: list the 4–9 chapters a reader would name ("Proposal", "Options", "Risks", "Decisions"). Individual questions, findings, work steps or risks are items of one chapter. Nest them inside that chapter's section, and the kit and `artifact lint` treat them as part of it: the top bar lists only the chapter, and a side menu shows the items as a sub-menu that folds open while that chapter is being read:

```html
<section id="decisions" data-chapter data-toc-label="Decisions">
  <h2>Decisions</h2>
  <section id="q-engine"><h2>Which engine should we start with?</h2>…</section>   <!-- an item, not a chapter -->
  <section id="q-scope"><h2>What should be searchable?</h2>…</section>
</section>
```

`ref-decision-questionnaire` already wraps its questions this way (`#decisions`); the kit's questions block draws each question as a section with its own list for jumping between them. Use `data-toc-skip` on a section to leave it out of the menu for any other reason.

For long documents (8+ chapters, or chapters with sub-sections) use the sticky side nav instead: `<div class="shell"><nav class="side" data-toc aria-label="Chapters"></nav><main class="main">…</main></div>`. The kit wires `[data-side-toggle]` in `.topbar` (auto-added if absent, state persisted in `localStorage`) to collapse/expand `.side` on desktop and tablet (`> 1000 px`, with a right-edge resize grip down to `172 px` and double-click reset) or open it as a slide-over drawer with a backdrop scrim on narrow screens (`<= 1000 px`, closes on `Esc`). Hand-written menus are fine too: `<a href="#chapter-id">` links in `.topnav` or `.side`; the kit adds scroll-spy to both. Keep chapter titles short (two to five words) so the menu fits.

## 4. Plain language

Write so a capable person outside your head understands it on first read.

- One idea per paragraph, at most about four lines (~70 words). Split anything longer, or turn it into a list or table.
- Full sentences with a subject and a verb. No telegram style.
- Name things the way the reader knows them: "the library search box", not "catalog query adapter".
- Define a technical term once, the first time it appears, or avoid it.
- Prefer concrete numbers to adjectives: "about 4 working days", not "moderate effort".
- Say what changes **and** what stays the same: readers worry most about what breaks.
- **Put mini-headings and category labels on their own line above their content.** Never run body text inline on the same line after a bold lead-in like `**Identity:** firstname, lastname…` or `**Why it matters:** long paragraph…`. Use a block heading or `<br>` (`<strong>Identity</strong><br>…`, `<dt>/<dd>`, or `details: [{ label, text }]`, which the kit stacks automatically) across tables, bullet lists, cards, callouts and decision sections.

**Before (shorthand):**
> Reacquire the artifact lock and check existence, latestVersion, digest and revision before writing. Never mix old/new versions. Discard stale jobs and requeue.

**After (plain):**
> Before the index is updated, the job checks that the artifact still exists and that nobody published a newer version in the meantime. If someone did, the job throws its work away and starts again for the new version. This way the index never mixes text from two versions.

**Before:**
> Static pass + optional rendered pass; dedupe; bounded budgets.

**After:**
> Text is read in two ways: straight from the HTML files (always), and from the page as the browser shows it (when the server has a browser). The two results are merged without duplicates. Each page contributes at most 256 KB of text, so one huge page cannot slow search down.

## 5. Show, don't describe

When a chapter explains something with a shape, draw the shape. Use these kit blocks:

| Content | Use | Markup |
|---|---|---|
| A process, pipeline or data flow | Flow diagram | `<div data-flow='{"steps":[…]}'></div>` |
| Branches, loops, who-talks-to-whom, states, data models, architecture, schedules | Mermaid diagram | `<div data-diagram>` with a `<script type="text/plain">` child |
| Options compared on the same criteria | Comparison table with the recommended row marked | `<div class="table-wrap" data-width="wide"><table class="table compare">…<tr class="rec">` |
| Numbers that matter | Stat tiles, built-in SVG charts, or interactive Apache ECharts with a table view | `.stats > .stat`, `Kit.chart.*`, or `<div data-chart='…'>` in a `.chart-card` |
| Wide tables or large diagrams | Wider section or block breakout (zero desktop table scrollbar) | `.wrap.wide` / `.wrap.full` or `data-width="wide"` / `"full"` on `.table-wrap` or `[data-diagram]` |
| Risks | Risk table with likelihood | `<div data-risks='[…]'></div>` |
| Old vs new screen or output | Before/after | `<div class="ba"><figure class="before">…<figure class="after">` |
| What changes and what stays | Two lists side by side | `<div class="delta"><div class="changes">…<div class="stays">` |
| Work in steps | Numbered steps with the files each touches | `<ol class="steps">` with `<p class="files">` |
| Several screenshots | Gallery (grid, sidebar walkthrough, notes on the image, compare) | `<div data-gallery="grid">` with `<figure>`s, or JSON |
| A code change | A short diff of the lines that carry it, with notes | `<div data-diff='{…}'>` with `data-before`/`data-after` scripts |
| Code to read (an excerpt, a config, a command) | A code block, the lines that matter marked | `<pre data-lang="ts" data-numbers data-lines="4-6">` |
| Screenshots you want feedback on | Images readers mark up (boxes and points with a comment) | `<img data-annotate …>`; every image in the viewer works too |
| Open decisions | Questions with options, a default and trade-offs | `<div data-questions='{…}'>` or `data-questions-src` |
| Steps the reader takes, or a procedure run together | A shared checklist with ticks, notes and progress | `<div data-steps='{…}'>` or `data-steps-src` |

A chapter longer than about 300 words without any table, diagram, figure or list is a warning sign: find the structure in it. Plain tables inside `.table-wrap > table` get clean kit table styling even without `class="table"`, while `table.table.compare` adds comparison styling.

### Mix and match blocks across references

Every kit block works in any page shell. Browse `<server>/artifacts/reference-collection/kit.html` for the complete live catalog, or inspect how the flagship references combine them:

| Chapter need | Kit block | Reference to inspect |
|---|---|---|
| Scrollable plan / architecture + trade-offs + risks + decisions + to-dos | `.shell` + `nav.side[data-toc]`, `[data-diagram]`, `table.table.compare`, `[data-risks]`, `[data-questions]`, `[data-steps]` | `ref-technical-plan` |
| Interactive analytics / ECharts (combo, `dataZoom`, heatmap, radar) + sparklines | `[data-chart]` / `Kit.chart.echarts`, `Kit.chart.spark`, `.stats > .stat` | `ref-analytics-dashboard` |
| Architecture diagrams, request flows, highlighted code | `[data-diagram]` (Dagre/ELK/sequence), `[data-flow]`, `pre[data-lang]` (Shiki) | `ref-architecture-tour`, `ref-technical-plan` |
| Self-contained decision cards with context, evidence & verdict | `[data-questions]` (`details` + `why` + sketches) | `ref-decision-questionnaire`, `ref-technical-plan` |
| Screenshot annotations, galleries & follow-up to-dos | `img[data-annotate]`, `[data-gallery]`, `[data-steps]` | `ref-implementation-review` |
| Phased operational runbook | `[data-steps]` (`commands`, `expect`, `fail`) | `ref-runbook` |
| Code diffs & what changes / stays the same | `[data-diff]`, `.delta` | `ref-code-review` |
| Custom `d3` visualization (treemap, force graph, chord) | `Kit.libs.load("d3")` | `ref-codebase-map` |

**Flow diagram** — steps left to right (top to bottom on phones):

```html
<div data-flow='{
  "caption": "When a version is published",
  "steps": [
    {"title": "Publish commits", "text": "The upload is stored as today."},
    {"title": "Static text", "text": "Visible text of every .html file.", "files": ["src/text.ts"]},
    {"title": "Index updated", "text": "The new text replaces the old.", "tag": "new"}
  ]}'></div>
```

Several lanes: `{"rows": [{"label": "Publishing", "steps": [...]}, {"label": "Searching", "steps": [...]}]}`; vertical: `"direction": "down"`. From script: `Kit.flow(el, spec)`.

**Comparison & wide containers** — same criteria per row, the recommendation marked. Whenever a table has 4+ columns or prose cells, or a Mermaid diagram is wide, break it out of the default `1240px` column so desktop readers never hit a horizontal scrollbar (`artifact lint` warns `table-scrolls-desktop`):

- Widen a whole section: `<section class="wrap wide section">` (`--wrap-wide`, default `1520px`) or `<section class="wrap full section">` (full viewport width with comfortable side margins).
- Or break out a single direct child inside a normal `.wrap`: add `data-width="wide"` or `data-width="full"` on `.table-wrap`, `[data-diagram]` or `.chart-card` (stays inside the viewport on phones). Use one or the other — don't combine `.wrap.wide` with `data-width="wide"`, and if you want a custom wide measure set `:root { --wrap-wide: 1380px }` instead of overriding breakout `width`.
- **Use bullet lists (`<ul><li>`) and line breaks (`<br>`) inside table cells** whenever a cell lists multiple pros/cons, credentials, endpoints or trade-offs — `kit.css` styles lists inside `.table td` with compact spacing. Put `.nowrap` on short codes/metrics (`<td class="nowrap">`). Note: if you build table rows in `app.js`, never pass a multi-item string directly into `esc()` if you want bullets — store an array in `data.js` and map it to `<ul><li>${esc(item)}</li></ul>` (or use `Kit.risks`, which turns arrays, `- ` bullet lines and `\n` into clean HTML automatically).

```html
<div class="table-wrap" data-width="wide"><table class="table compare">
  <thead><tr><th>Option</th><th>Query time</th><th>New moving parts</th><th>Trade-offs</th></tr></thead>
  <tbody>
    <tr class="rec"><td>In-memory search</td><td class="nowrap">21–38 ms</td><td>None</td><td><ul><li>Zero backup or migration work</li><li>Rebuilt cleanly on start-up</li></ul></td></tr>
    <tr><td>SQLite FTS5</td><td class="nowrap">up to 53 ms</td><td>A database file</td><td><ul><li>Scales to multi-GB libraries</li><li>Adds schema migrations</li></ul></td></tr>
  </tbody></table></div>
```

**Risks:**

```html
<div data-risks='[
  {"risk": "Memory grows with large libraries", "likelihood": "medium", "impact": "Slower start", "plan": ["Cap 1 MB of text per version", "Switch to FTS5 if a server outgrows it"]},
  {"risk": "Snippets used to inject markup", "likelihood": "low", "plan": "Snippets are plain text with match offsets; a browser test proves it."}
]'></div>
```

`likelihood` is `low`, `medium` or `high` and is shown as a word plus colour. `risk`, `impact` and `plan` accept strings (newlines, `- ` bullets, `**bold**`, `` `code` ``) or arrays of bullet items. From script: `Kit.risks(el, rows)`.

**Before/after and changes:**

```html
<div class="ba">
  <figure class="before"><img src="shots/old.webp" alt="Search finds titles only"><figcaption>Before: titles only</figcaption></figure>
  <figure class="after"><img src="shots/new.webp" alt="Search shows a matching sentence"><figcaption>After: a snippet from the page</figcaption></figure>
</div>
<div class="delta">
  <div class="changes"><h4>What changes</h4><ul><li>Cards that matched inside the page show a snippet.</li></ul></div>
  <div class="stays"><h4>What stays the same</h4><ul><li>No new dependency, database or container.</li></ul></div>
</div>
```

**Screenshots:** load the ones below the first screen lazily and give their size, so the page opens fast and does not jump; `data-lightbox` opens them full size. Several at once go in a gallery; `notes` point at what to look at (percent of the image).

```html
<img data-src="shots/search.webp" width="1600" height="900" alt="Search shows a matching sentence" data-lightbox="shots">
<div data-gallery='{"layout": "annotated", "items": [
  {"src": "shots/search.webp", "w": 1600, "h": 900, "title": "Search", "caption": "Matches inside pages show the sentence.",
   "notes": [{"x": 30, "y": 22, "title": "Snippet", "text": "The matching sentence, with the word marked."}]}
]}'></div>
```

Layouts: `grid`, `masonry`, `strip`, `sidebar` (a numbered walkthrough), `annotated`, `compare` (drag a divider between two images).

**Mermaid diagram** — anything with branches, loops or more than one actor. `[data-flow]` stays the better choice for a short linear process where each step names its files; everything else is Mermaid in `<div data-diagram>` with a `<script type="text/plain">` child so `<`, `>` and `&` stay as written.

- **Official Mermaid + lazy ELK layout:** all Mermaid diagram types render natively (`flowchart`, `sequenceDiagram`, `classDiagram`, `stateDiagram-v2`, `erDiagram`, `gantt`, `pie`, `gitGraph`, `quadrantChart`, `mindmap`, `timeline`, `xychart-beta`, …). Flowcharts use **Compact Dagre** layout by default (clean subgraphs, real cylinder/database shapes, tight rank/node spacing, smooth basis curves); add `data-layout="elk"` (or `layout: elk` in Mermaid frontmatter) to lazily load `@mermaid-js/layout-elk` for dense orthogonal layouts. When a vertical (`TB`/`TD`) multi-subgraph flowchart blows up horizontally under Dagre (e.g. from a rank collision), the runtime automatically falls back to ELK unless `data-layout="dagre"` is explicitly set.
- **Semantic roles and presets:** in flowcharts, tag nodes with built-in role classes — `:::frontend` (blue), `:::backend` (ocean cyan), `:::database` (purple), `:::security` (warm amber), `:::external` (slate), and `:::danger` (red, reserved for actual errors/failures) — injected automatically if referenced without an explicit `classDef`. Optional attributes: `data-theme="arch"` (monospace blueprint), `data-theme="linear"`, `data-theme="porcelain"`, `data-look="sketch"` (hand-drawn), `data-caption="…"`, `data-width="wide"` / `"full"`, and `data-diagram-src="…"`.
- **Authoring tips (for compact, crisp vertical diagrams):**
  - **Avoid Dagre subgraph rank collisions (best layout):** in `flowchart TB`/`TD`, Compact Dagre stacks subgraphs cleanly **only when their vertical rank intervals do not overlap**. Never give a node inside a subgraph both an internal vertical edge (`B1 --> B2` in `S2`) and a cross-subgraph fan-out (`B1 --> C1..C4` into `S3`): both targets land on rank 2, forcing Dagre to place `S2` and `S3` side-by-side in a wide diagonal staircase. Instead, chain cleanly across non-overlapping ranks (`B1 --> B2 --> C1..C4`, or place a side output outside the funnel subgraph) so Compact Dagre stacks every stage vertically with smooth curves and tight height. When the true topology requires parallel internal + cross-subgraph branches from the same node, opt into `data-layout="elk"`.
  - **Wrap labels in multi-node rows with `\n`:** literal `\n` in flowchart labels renders as `<br/>`. Whenever a rank has 3–4 nodes side-by-side, break long labels onto 2–3 short lines (~18–26 chars/line) so the diagram renders at 75–100% zoom instead of shrinking to 30–40%; `artifact lint` warns `diagram-too-wide` when a rendered diagram shrinks too small at desktop width.
  - **Scope and accessibility:** keep one idea per diagram (about 15 nodes at most); split a bigger picture into several, each with `data-caption`. Optional `accTitle:` and `accDescr:` lines populate SVG `<title>`/`<desc>`.

The kit styles diagrams from the page's theme tokens and redraws them automatically when light/dark mode or style (Clean / Porcelain / Bold) changes. The default interactive canvas fits width and auto-sizes height on desktop so diagrams are immediately readable at full scale, while supporting inline pan and zoom (drag to pan, `Ctrl` + scroll or toolbar `+` / `−` / `100%` / `Fit`; plain mouse-wheel scrolls the page safely; on touch phones height is capped and scrolling passes through until the reader taps **Interact**), full screen, view/copy source and SVG/PNG export. A syntax error shows in place with its line and logs a console error, so `artifact lint` reports it.

```html
<div data-diagram data-theme="arch" data-caption="A reader's note reaches the agent without a new version.">
  <script type="text/plain">
    flowchart LR
      Reader([Browser]):::frontend -- "save annotation" --> Server[Artifact Server]:::backend
      Server -- "write JSON" --> Store[(Data Volume)]:::database
      Agent[Agent CLI]:::external -- "wait query" --> Server
      Server -- "emit feedback" --> Agent
  </script>
</div>
```

Diagrams and the richer code colouring come from the artifact server (`/_artifact/libs/`), not from `kit/`: the page stays small, and opened from disk a diagram shows its source instead. For a one-off visual nothing else covers (a force graph, treemap, chord), `const d3 = await Kit.libs.load("d3")`, colours from `Kit.libs.color("--accent")`, redrawn on `kit:theme`. Prefer a kit chart or a diagram whenever one fits.

**Code blocks:** `pre[data-lang]` colours 230+ languages on the server (VS Code grammars). `data-numbers` adds line numbers (`data-start="120"` when the excerpt starts mid-file), `data-lines="4-6,9"` marks the lines the text talks about.

**Screenshots readers mark up:** with `kit/kit-data.js` loaded, every image opened in the viewer has an **Annotate** button: readers drag a box or tap a point and say what is wrong. `<img data-annotate src="shots/login.webp" width="1600" height="900" alt="…">` also shows the marks on the page with an Annotate button; `data-annotate="login"` names the saved document (default: the image path). Read the marks with `artifact feedback` (each with its region in percent and pixels, so you can crop the spot) and answer under a mark with `artifact data append <slug> annotations.<id> --item '{"text":"Fixed in version 3","replyTo":"<mark id>"}' --author "Claude Code"`.

**Code changes:** show the lines that carry the change, not the whole file. One snippet is at most about 25 lines; a bigger change becomes several snippets, each with a sentence on why. A note under a line explains the line a reviewer would ask about.

```html
<div data-diff='{"file": "src/limits.ts", "start": 12, "notes": [{"line": 12, "text": "An empty value means the default, not zero."}]}'>
  <script type="text/plain" data-before>
    if (env === undefined) return fallback;
  </script>
  <script type="text/plain" data-after>
    if (env === undefined || env.trim() === "") return fallback;
  </script>
</div>
```

A `git diff` works too (`data-patch`, with `range: [from, to]` to keep only some lines). Readers switch between Unified, Split and Result. `<pre data-lang="ts">` colours a plain code block. For a review built around such snippets, start from `ref-code-review` (or drop `[data-diff]` directly into any chapter).

**Steps with files:**

```html
<ol class="steps">
  <li><div><h4>Text extraction <span class="tag">S</span></h4>
    <p>Read the visible text of every HTML file at publish time.</p>
    <p class="files"><code>src/text.ts</code> <code>tests/text.test.ts</code></p></div></li>
</ol>
```

**Charts (built-in SVG + Apache ECharts):** wrap every chart in a `.chart-card` with a title, a one-line takeaway subtitle and a `<button class="as-table">Table</button>` toggle. Two engines are available — choose the one that fits:

- **Built-in SVG (`Kit.chart.line|column|bar|donut|spark`)** — zero dependencies, works offline from disk, ideal for quick single-axis lines, columns, ranked bars, donuts and stat-tile sparklines.
- **Apache ECharts (`<div data-chart>` / `data-chart-src` / `Kit.chart.echarts(el, option)`)** — served once from `/_artifact/libs/chart.js`, auto-themed to kit light/dark tokens and resized responsively. Use it whenever richer interactivity or chart types help: interactive tooltips and legend toggles, `dataZoom` scrubbing/zooming, combo bar+line, scatter, radar, heatmap, treemap, sankey, funnel, gauge or candlestick. Opened from disk without the server, it falls back to the data table automatically.

```html
<div class="chart-card">
  <header><div><h3>Throughput &amp; latency</h3><p>Peak load hits Thursday while p95 stays under 55 ms</p></div><button class="as-table" type="button">Table</button></header>
  <div data-chart data-height="300">
    <script type="application/json">
      {
        "xAxis": {"type": "category", "data": ["Mon", "Tue", "Wed", "Thu", "Fri"]},
        "yAxis": [{"type": "value", "name": "req/min"}, {"type": "value", "name": "ms"}],
        "series": [
          {"name": "Requests", "type": "bar", "data": [420, 510, 540, 610, 580]},
          {"name": "p95 latency", "type": "line", "yAxisIndex": 1, "smooth": true, "data": [42, 46, 44, 51, 48]}
        ]
      }
    </script>
  </div>
</div>
```

## 6. Evidence over estimates

- **Measure when you can.** If the question is "how big", "how fast" or "how many" and the code or data is in front of you, run it, count it or time it, and say how (command, data set, machine).
- **Cite sources** for claims about code: `src/catalog.ts:42`, a commit, a test name.
- **Label what is not measured:** "Estimate", "Assumption", "Example content". Never present invented numbers, screenshots or test results as real.
- **Show real output** where it helps: a short code block with the actual command and its result beats a sentence about it.

## 7. Decisions on the page

Every decision must be **self-contained** so the reader gets the full picture immediately without scrolling back or decoding bare IDs:

- **Never cite bare codes** like `F6` or `Q2–Q4` without explaining what they are inline.
- **One question per decision**, phrased as a concrete question.
- **Structured context above the choices** using `details` (short labelled bullets/rows) or markdown `context` (supports blank lines, `- ` bullet lists, `**bold**` and `` `code` ``):
  - **What happened** (or **Current state**)
  - **Why it happened** (root cause / background)
  - **Why it's a problem** (concrete impact or risk)
  - **What you're deciding** (concrete effect of the choice)
- **Evidence** (`evidence`: string or array of strings such as `file:line` and measurements; wraps cleanly on all viewports).
- **Two to four options**, each with a one-line `summary`, `pros` and `cons`, `effort`, and `then` (what happens next if chosen).
- **A recommended default (`recommended`) and verdict (`why`)** — `why` renders as a callout even when options also define `then`.
- **Overall verdict** when approval is needed (Approve / Approve with changes / Not yet, with a note).
- Tell the reader that answers are saved and reach you: "Your answers are saved on this page; tell me when you're done."

Use the kit's questions block (needs `kit/kit-data.js`): for a page of decisions start from `ref-decision-questionnaire`; for decisions inside a plan, review or report, drop `[data-questions]` into that chapter (see `ref-technical-plan`). Never copy a questionnaire renderer into the page.

```html
<section id="decisions"><h2>Decisions</h2>
  <div data-questions='{"questions": [{"id": "engine", "title": "Which search engine should we start with?",
    "details": [
      {"label": "Current state", "text": "Search matches only slugs, titles and descriptions."},
      {"label": "Why it happens", "text": "Artifact HTML is stored on disk without a text index."},
      {"label": "Why it’s a problem", "items": ["Queries for terms inside pages return zero results.", "Readers resort to opening artifacts one by one."]},
      {"label": "What you’re deciding", "text": "Whether to start with an in-memory index rebuilt at boot or add a SQLite FTS5 database file now."}
    ],
    "evidence": ["src/catalog.ts:42", "21–38 ms over 60 MB corpus"],
    "recommended": "memory",
    "why": "In-memory search covers 100% of current library size in under 40 ms with zero new operational moving parts.",
    "options": [
      {"id": "memory", "label": "In-memory index", "summary": "Text kept in memory, rebuilt at start.",
       "pros": ["No new dependency or backup file"], "cons": ["Memory grows with library size"], "effort": "S", "then": "Build it this week."},
      {"id": "fts", "label": "SQLite FTS5", "summary": "A full-text index in a database file.",
       "pros": ["Scales to multi-GB libraries"], "cons": ["Adds a database file and migrations"], "effort": "M", "then": "Add the file and a migration."}
    ]}]}'></div>
</section>
```

Long questions go in `data.js` (`data-questions-src="PLAN.questions"`). You can also pass rich `context` (paragraphs, `- ` bullets, `**bold**`, `` `code` ``, or an array of strings) or `contextHtml` when custom markup is needed. Options can carry a picture (`image`, `code` with `lang`, `html`); `heading: 2` when the questions are the page's chapters; `summary: false` and `finish: false` inside a longer page; `labels` renames the words (a code review uses Built / Agreed / Overruled). Answers save as `answer.<id>` (`choice`, `choiceLabel`, `followsRecommendation`, `note`), "I'm done" as `state.submitted`.

For an answer no option can hold ("Anything the shop owners should be told?"), add an open question: `{"id": "notes", "type": "text", "title": "…", "placeholder": "…"}` plus any `context`/`details`/`evidence`, and no `options`, `recommended` or `why`. The reader types into a text box that saves as they type, to `answer.<id>` as `{questionId, question, type: "text", text}`; emptying it removes the answer. It counts as answered when the text is not empty (otherwise it is listed in `unanswered`), "Accept all recommended" skips it and `followsRecommendations` counts only choice questions. Use it for the leftovers, not for a decision you could offer options for. Read them with `artifact feedback <slug>`, and answer a reader's note on the question it belongs to (`artifact data append <slug> comments.q-<id>`, or `updates` in the spec when you republish).

**Steps for the reader.** When the reader has to do things (order a server, add a key, approve in another tool) or you run a procedure together, list them in the kit's steps block instead of a paragraph: one step per action, a title that is the action, why it matters, who does it (`owner`: *You*, *Agent*, a name), by when (`due`) and a `link` to where to do it; runbook steps add `commands`, the output to `expect` and what to do if it `fail`s. A page of steps starts from `ref-runbook`; to-dos inside a plan or report drop `[data-steps]` into a chapter (see `ref-technical-plan`). Never copy a checklist renderer into the page.

```html
<section id="todo"><h2>What you need to do</h2>
  <div data-steps='{"key": "state.todo", "runs": false, "steps": [
    {"id": "box", "title": "Order the Storage Box", "owner": "You", "due": "Fri 7 Nov",
     "why": "The backups need somewhere outside the servers.", "link": {"href": "https://…", "label": "Open the order page"}},
    {"id": "first-run", "title": "Run the first backup", "owner": "Agent", "why": "I check that a restore works before the timer takes over."}
  ]}'></div>
</section>
```

Ticks and notes save as `state.checklist` (or the `key` you give; a second list on one page needs its own). Answer a reader's note on the step (`artifact data append <slug> comments.s-<id>`, or `updates` in the spec when you republish).

## 8. Review your page before sharing

1. Publish, then run `artifact lint <slug>`. The server opens the page in its browser at 1440 and 390 px and reports problems: console errors, horizontal scroll, missing chapter menu, long paragraphs, missing title or description, broken links and images. It exits non-zero when there are errors. Add `--screenshots ./shots` and look at the images.
2. Fix every error and the warnings that apply, then `artifact update`.
3. Read the page as the reader, against this rubric:
   - The first screen says what this is, the conclusion, and what you need from the reader.
   - A chapter menu links every chapter (3+ chapters).
   - No paragraph longer than about four lines; no wall of text.
   - Each major chapter has a visual: table, diagram, chart, figure or structured list.
   - Plain language; jargon defined or removed.
   - Works at 390 px and in light and dark mode.
   - Numbers are measured or labelled as estimates; invented content is labelled.
   - If you asked for input, the page saves it.

If `lint` is not available (an older server, or the slim image without a browser), take the screenshots with a local browser (Playwright) instead.
