/* ==========================================================================
   QUESTIONNAIRE — everything this page asks lives here. app.js only renders it.

   questions[]  one self-contained card per decision, in reading order
     id          stable id; the answer is saved as answer.<id>
     title       the question, phrased so a one-word answer makes sense
     details     structured context [{ label, text | items }] covering Current state,
                 Why it matters, and What you're deciding
     evidence    concrete file:line or measurement pointers (string or string[])
     why         verdict explaining why the recommended option is the default
     options[]   2–4 choices { id, label, summary, pros[], cons[], effort S|M|L,
                 sketch: "<name>" (see SKETCHES in app.js) or code: "snippet",
                 then: what the agent will do if this is chosen }
     recommended option id the agent would pick by default
     updates     optional notes from the agent on this question, newest last:
                 [{ author, at, text, tone }]. Without republishing, reply live with
                 artifact data append <slug> comments.q-<id> --item '{"text":"…"}' --author "Claude Code"
   An open question has type: "text" and an optional placeholder instead of options,
   recommended and why; the reader types the answer.

   Saved data (read with: artifact feedback ref-decision-questionnaire)
     answer.<questionId>  { questionId, question, choice, choiceLabel, recommended,
                            followsRecommendation, note }
                          { questionId, question, type: "text", text }   (open question)
     state.submitted      { at, author, answered, total, unanswered, followsRecommendations }
     comments.q-<id>      notes the agent added live (shown on the question)
   ========================================================================== */
window.QUESTIONNAIRE = {
  meta: {
    title: "Questions before v0.5",
    agent: "Claude Code",
    project: "Artifact Library",
    release: "0.4.0 shipped · planning 0.5",
    asked: "2026-10-09",
    intro: "Version 0.4 added an optional write token, archive and purge, upload limits and an MCP server. Before I plan 0.5 I need your call on six questions. Each one carries full context and a recommended default; if you agree, one click is enough. The last question is open, for anything I missed.",
  },
  questions: [
    {
      id: "phone-toolbar",
      title: "How should the version toolbar behave on phones?",
      details: [
        { label: "Current state", text: "On viewports under 600 px, the injected floating version dock wraps to two rows (~96 px tall) and covers the bottom of every artifact. Readers can collapse it, but only after noticing the menu action." },
        { label: "Why it matters", items: [
          "The bottom-most actions, notes and links on every mobile artifact sit behind the dock on first load.",
          "The version dropdown label (`Version 2 — Latest · Oct 9`) also clips inside the narrow two-row layout."
        ] },
        { label: "What you're deciding", text: "Whether phones should start with a small collapsed pill, compress the dock to one row, hide the toolbar under 600 px, or keep the current two-row dock." },
      ],
      evidence: ["src/notice.ts · @media (max-width: 600px)", "Tested at 390 × 844 px mobile viewport (two-row dock covers 9.3% of screen height)"],
      recommended: "pill",
      why: "Starting collapsed as a small corner pill removes the visual obstruction immediately with a small, low-risk change while keeping version switching and copy-link one tap away.",
      updates: [{ author: "Claude Code", at: "2026-10-10", text: "Alex asked whether the pill would hide the “newer version” notice. It would not: when a newer version exists the pill shows a dot and opens once by itself, so the recommendation stays the same." }],
      options: [
        { id: "pill", label: "Start collapsed as a small pill", sketch: "phone-pill", effort: "S",
          summary: "Below 600 px the toolbar starts as a 40 px “v3” pill in the corner and expands on tap.",
          pros: ["Covers almost nothing", "Same toolbar, one new default"], cons: ["Version history is one tap further away"],
          then: "Change the default in `src/notice.ts` for narrow screens and add a browser test at 390 px." },
        { id: "row", label: "One compact row", sketch: "phone-row", effort: "M",
          summary: "Squeeze the toolbar into a single 44 px row: icon, version, menu. Copy link moves into the menu.",
          pros: ["Everything stays visible"], cons: ["Still covers a full-width strip", "Tight on long version labels"],
          then: "Redesign the narrow layout of the dock and truncate version labels at a word boundary." },
        { id: "hide", label: "Hide it on phones", sketch: "phone-none", effort: "S",
          summary: "No toolbar under 600 px. The library link and versions are reachable from the library page instead.",
          pros: ["Nothing covers the page"], cons: ["Readers on phones cannot switch versions or copy links"],
          then: "Skip injection styles on narrow screens and document the trade-off in the README." },
        { id: "keep", label: "Leave it as it is", sketch: "phone-two", effort: "S",
          summary: "Keep the two-row floating dock on phones; readers collapse it manually when it is in the way.",
          pros: ["No implementation work"], cons: ["Covers bottom content on every artifact opened on a phone"],
          then: "Keep the existing narrow-screen dock layout and document the collapse button in the agent guide." },
      ],
    },
    {
      id: "dark-mode",
      title: "How far should dark mode go?",
      details: [
        { label: "Current state", text: "Artifacts built with the shared kit follow the reader's light or dark preference, but the library homepage (`src/library.ts`) and the injected version toolbar (`src/notice.ts`) only ship light-mode tokens." },
        { label: "Why it matters", items: [
          "On dark-themed artifacts, a bright white toolbar floats over the bottom-right corner and draws attention away from the page.",
          "Opening the library in a dark OS theme produces a full-screen white flash between dark artifacts."
        ] },
        { label: "What you're deciding", text: "Whether the library and toolbar should follow the OS colour scheme automatically, sample each artifact's background, add an explicit theme toggle, or stay light for v0.5." },
      ],
      evidence: ["src/library.ts · libraryCss custom properties", "src/notice.ts · Shadow DOM stylesheet", "Observed in dark-mode screenshot comparison (toolbar stays #ffffff over dark artifact)"],
      recommended: "follow-os",
      why: "Following `prefers-color-scheme` fixes both the library and the toolbar using existing CSS custom properties without adding another control or fragile background-colour heuristics.",
      options: [
        { id: "follow-os", label: "Library and toolbar follow the system theme", sketch: "theme-both", effort: "M",
          summary: "Both read `prefers-color-scheme`. Most colours are already custom properties, so this is a second token set.",
          pros: ["Consistent everywhere", "No new controls"], cons: ["A light artifact on a dark system gets a dark toolbar"],
          then: "Add dark tokens to the library CSS and the toolbar’s shadow-DOM styles, then re-run the screenshot review in both schemes." },
        { id: "match-page", label: "Toolbar matches the page it sits on", sketch: "theme-match", effort: "L",
          summary: "The toolbar samples the page background and picks light or dark to match. The library follows the system.",
          pros: ["Never clashes with the artifact"], cons: ["Guessing from colours is fragile", "More code in every page"],
          then: "Read the computed body background on load and switch toolbar tokens; ship behind a flag first." },
        { id: "toggle", label: "Add a theme toggle", sketch: "theme-toggle", effort: "M",
          summary: "A light/dark/system switch in the library header, remembered per browser and shared with the toolbar.",
          pros: ["Readers decide"], cons: ["One more control", "Artifacts keep their own toggles"],
          then: "Add the toggle to the library header and pass the choice to the toolbar through localStorage." },
        { id: "later", label: "Not now", sketch: "theme-light", effort: "S",
          summary: "Keep both the library homepage and the version toolbar light-only for 0.5.",
          pros: ["No work in this release"], cons: ["White toolbar continues to clash with dark artifacts"],
          then: "Defer dark-mode support for the library and toolbar to a later release." },
      ],
    },
    {
      id: "preview-cache",
      title: "How should preview images be cached?",
      details: [
        { label: "Current state", text: "Artifact assets are served with `Cache-Control: immutable` for a year, but version preview PNGs return `Cache-Control: no-cache`, forcing conditional revalidation on every library load." },
        { label: "Why it matters", items: [
          "A library page showing 24 cards triggers 24 conditional HTTP round trips (304 Not Modified) on every visit.",
          "Re-rendering a preview with `artifact preview refresh` still needs browsers to pick up the new image immediately."
        ] },
        { label: "What you're deciding", text: "Whether to cache-bust preview URLs with a timestamp so previews can be cached forever, use a short 5-minute TTL, or keep revalidating every visit." },
      ],
      evidence: ["src/app.ts · GET /api/v1/artifacts/:slug/versions/:n/preview", "24 conditional 304 requests per library reload on a full first page"],
      recommended: "versioned",
      why: "Appending the preview's `updatedAt` timestamp to `previewUrl` gives zero repeat network requests while guaranteeing refreshed previews appear immediately.",
      options: [
        { id: "versioned", label: "Versioned URL, cached for good", effort: "S",
          code: "previewUrl: …/preview?t=1791545249\nCache-Control: public, max-age=31536000, immutable",
          lang: "http",
          summary: "Put the preview’s timestamp in its URL and cache it forever. A refreshed preview gets a new URL.",
          pros: ["Zero requests on repeat visits", "Refresh still works"], cons: ["Old URLs stay valid until restart"],
          then: "Add `?t=<updatedAt>` to `previewUrl` in the API and serve that route as immutable, with a test." },
        { id: "short", label: "Short cache, then revalidate", effort: "S",
          code: "Cache-Control: public, max-age=300, stale-while-revalidate=86400",
          lang: "http",
          summary: "Browsers reuse a preview for five minutes and refresh it quietly in the background after that.",
          pros: ["One-line change"], cons: ["A refreshed preview can take five minutes to show"],
          then: "Change the `Cache-Control` header on the preview route." },
        { id: "today", label: "Keep revalidating every time", effort: "S",
          code: "Cache-Control: no-cache\nETag: \"80219-1791545249172\"",
          lang: "http",
          summary: "Today’s behaviour: always ask, usually get 304 Not Modified.",
          pros: ["Always fresh"], cons: ["One round trip per card, every visit"],
          then: "Keep `no-cache` and document the trade-off." },
      ],
    },
    {
      id: "comment-notify",
      title: "Who should hear about new comments?",
      details: [
        { label: "Current state", text: "Readers can save comments, answers and review verdicts on any artifact, stored beside it in `data/*.json`. Today no notification is sent; agents discover changes only when someone runs `artifact feedback`." },
        { label: "Why it matters", items: [
          "Without a bookmark or indicator, comments left asynchronously can sit unread until someone remembers to ask an agent to check.",
          "Adding push delivery (webhooks, retries, secrets) increases operational surface area significantly."
        ] },
        { label: "What you're deciding", text: "Whether feedback stays pull-only via CLI, adds open-comment badges in the library and toolbar, or introduces outbound per-artifact webhooks." },
      ],
      evidence: ["src/data.ts · ArtifactData.append()", "src/operations.ts · feedback() digest"],
      recommended: "pull",
      why: "Keeping v0.5 pull-based with a `--since-last` cursor avoids webhook secrets, retry queues and alert fatigue while making agent check-ins one command.",
      options: [
        { id: "pull", label: "Nobody; agents check with artifact feedback", sketch: "notify-pull", effort: "S",
          summary: "You tell the agent “check the artifact”, it reads everything saved since its last look.",
          pros: ["Works today", "No accounts, no noise"], cons: ["Comments wait until someone asks"],
          then: "Add a `--since-last` flag that remembers when this machine last read feedback." },
        { id: "badge", label: "Show counts in the library and toolbar", sketch: "notify-badge", effort: "M",
          summary: "Cards and the toolbar show “3 open comments” so people notice them while browsing.",
          pros: ["Visible without new infrastructure"], cons: ["Still only seen when someone looks"],
          then: "Expose an open-comment count in the catalog API and render it on cards and in the toolbar." },
        { id: "webhook", label: "Call a webhook per artifact", sketch: "notify-hook", effort: "L",
          summary: "Each artifact can name a URL (chat channel, agent runner) that receives every new comment.",
          pros: ["Agents can react immediately"], cons: ["Retries, secrets and failures to handle"],
          then: "Add a webhook field to artifact metadata and a small delivery queue with retries." },
      ],
    },
    {
      id: "data-on-update",
      title: "What happens to saved data when an artifact gets a new version?",
      details: [
        { label: "Current state", text: "Saved comments, answers and verdicts live under `artifacts/<slug>/data/` outside version snapshots, so every document survives updates unchanged with no version label attached." },
        { label: "Why it matters", items: [
          "A comment written against version 2 (“the table clips on phones”) can look misleading beside version 5 after the bug was fixed.",
          "Wiping or scoping all saved data per version would erase open decisions and ongoing discussion on every minor publish."
        ] },
        { label: "What you're deciding", text: "Whether to keep all data across versions and stamp each item with the version it was written on, auto-fold resolved threads on publish, or isolate data per version." },
      ],
      evidence: ["src/data.ts · artifacts/<slug>/data/<key>.json", "examples/reference/kit/kit-data.js · Kit.comments()"],
      recommended: "tag",
      why: "Recording the open version on every write preserves discussion continuity across updates while making older comments immediately distinguishable with a small version chip.",
      options: [
        { id: "tag", label: "Keep everything, mark which version it was written on", sketch: "data-tag", effort: "S",
          summary: "Every saved item records the version that was open. Pages show “on v2” next to older comments.",
          pros: ["Nothing is lost", "Context is clear"], cons: ["Old threads stay visible until resolved"],
          then: "Send the open version with every write and show a version chip on items from older versions." },
        { id: "archive", label: "Keep, but fold resolved comments on update", sketch: "data-fold", effort: "M",
          summary: "When a new version is published, resolved comments collapse into an “Earlier versions” section.",
          pros: ["Fresh page after each round"], cons: ["The server changes data during publishing"],
          then: "Mark resolved items with the version they were folded at during publish." },
        { id: "fresh", label: "Start fresh for every version", sketch: "data-fresh", effort: "M",
          summary: "Data belongs to a version. A new version starts empty; older versions keep theirs.",
          pros: ["Simple mental model"], cons: ["Open questions disappear on every update"],
          then: "Scope data keys to versions in storage and the API." },
      ],
    },
    {
      id: "read-access",
      title: "Should reading be protectable too?",
      details: [
        { label: "Current state", text: "Version 0.4.0 protects write operations (publish, update, metadata, archive, purge) with an optional `ARTIFACT_TOKEN`, while all artifact reads, previews and saved data remain open to anyone who can reach the server." },
        { label: "Why it matters", items: [
          "Teams deploying outside a private tailnet or VPN need a way to keep internal plans and reviews off the public internet.",
          "Built-in authentication adds session cookies, preview-worker bypasses and token rotation to the server itself."
        ] },
        { label: "What you're deciding", text: "Whether to keep reads open and document tested authenticating proxies, add an optional shared read token with a sign-in page, or build per-artifact private links." },
      ],
      evidence: ["SECURITY.md · Threat & access model", "src/app.ts · authenticated() write-only hook"],
      recommended: "proxy",
      why: "Putting Tailscale Serve, Cloudflare Access or oauth2-proxy in front of the server reuses real team identity with zero new auth surface inside Artifact Library.",
      options: [
        { id: "proxy", label: "Keep reads open; document an authenticating proxy", effort: "S",
          code: "Tailscale Serve · Cloudflare Access · oauth2-proxy\n        → Artifact Library (reads open behind it)",
          lang: "text",
          summary: "Reading stays simple; a deployment guide shows tested setups that put sign-in in front of the whole server.",
          pros: ["No new code paths", "Uses identity systems teams already have"], cons: ["One more component to run"],
          then: "Write and test a deployment guide with two proxy setups, and link it from `SECURITY.md`." },
        { id: "read-token", label: "Optional read token with a sign-in page", effort: "M",
          code: "ARTIFACT_READ_TOKEN=…   →   /_artifact/sign-in sets a cookie",
          lang: "sh",
          summary: "When set, every page and API read needs the token once per browser; agents send it like the write token.",
          pros: ["Works without a proxy"], cons: ["One shared secret for every reader", "Preview worker and toolbar need exceptions"],
          then: "Add a read check next to the write check, a sign-in page and CLI support, with tests for previews and the toolbar." },
        { id: "private-links", label: "Private artifacts with share links", effort: "L",
          code: "artifact publish ./plan --private\n→ /artifacts/plan/?key=r_7f3a…",
          lang: "sh",
          summary: "Each artifact can be private; only links carrying its key open it.",
          pros: ["Fine-grained sharing"], cons: ["Keys leak with forwarded links", "Library and search need two visibility levels"],
          then: "Design keys, revocation and the library view first; this is bigger than 0.5." },
      ],
    },
    {
      id: "anything-else",
      type: "text",
      title: "Anything else I should know before planning 0.5?",
      context: "Constraints, people to involve, or a problem these six questions miss.",
      placeholder: "For example: a team wants to embed artifacts in their wiki",
    },
  ],
};
