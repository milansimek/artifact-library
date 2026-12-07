/* ==========================================================================
   Technical plan data — Async Search Indexer (Harbor Platform)
   Edit this file to replace the flow, risks, decisions and rollout steps.
   All numbers marked "measured" come from the staging benchmark; example content.
   ========================================================================== */
window.PLAN = {
  flow: {
    caption: "Every document write commits atomically with an outbox row; the search index is derived data and can always be rebuilt.",
    steps: [
      {
        title: "Commit + outbox",
        text: "Publish writes the document snapshot and one pending outbox row in the same transaction.",
        files: ["src/publish/handler.ts", "src/store/outbox.ts"],
      },
      {
        title: "Extract & normalise",
        text: "The worker strips scripts, styles and nav chrome, caps text at 256 KB per page, and tokenizes headings.",
        files: ["src/indexer/extract.ts"],
      },
      {
        title: "Guard & swap",
        text: "Before writing, the worker verifies no newer revision landed, then replaces the FTS segment atomically.",
        tag: "Version safe",
        tagTone: "accent",
        files: ["src/indexer/worker.ts"],
      },
      {
        title: "Serve snippets",
        text: "Queries rank matches in the embedded FTS5 table and return plain text with byte offsets for highlighting.",
        highlight: true,
        files: ["src/search/query.ts", "src/search/snippets.ts"],
      },
    ],
  },

  risks: [
    {
      risk: "Stale worker overwrites a newer document revision",
      likelihood: "medium",
      impact: "high",
      plan: [
        "Compare `current.revision` against `job.revision` inside the swap transaction.",
        "Discard stale work immediately and let the newer outbox row re-index.",
      ],
    },
    {
      risk: "Single huge upload starves the indexing queue",
      likelihood: "medium",
      impact: "medium",
      plan: [
        "Cap extracted text at `256 KB` per HTML file and `1 MB` per release bundle.",
        "Emit a lag metric alert when outbox depth exceeds 200 jobs or 30 seconds.",
      ],
    },
    {
      risk: "Corrupted local FTS5 file after an abrupt host restart",
      likelihood: "low",
      impact: "medium",
      plan: [
        "Open SQLite in WAL mode with `synchronous=NORMAL`.",
        "Treat the index as derived data: boot-time integrity check triggers an 11 s full rebuild from primary snapshots.",
      ],
    },
    {
      risk: "Untrusted document text injects HTML via search snippets",
      likelihood: "low",
      impact: "high",
      plan: [
        "Return plain text plus UTF-16 match offsets from `/v1/search`.",
        "Render snippets through DOM text nodes and `<mark>` elements, backed by an XSS regression test.",
      ],
    },
  ],

  questions: {
    agent: "Platform Agent",
    questions: [
      {
        id: "stale-reads",
        title: "How should search behave during the 4-second indexing window?",
        details: [
          {
            label: "Current state",
            text: "Publishing blocks until the entire document is parsed and indexed inline, pushing p95 publish latency to 1.92 s.",
          },
          {
            label: "Why it happens",
            text: "Moving extraction to an asynchronous worker decouples publish latency from document size, creating a brief window (p99 3.8 s) before body text enters the FTS index.",
          },
          {
            label: "Why it's a problem",
            items: [
              "Authors who immediately search for a document they just published may see zero hits if search reads only the async index.",
              "Blocking publish to avoid that window keeps CI pipelines slow and causes timeout retries on large release bundles.",
            ],
          },
          {
            label: "What you're deciding",
            text: "Whether queries should fall back to primary-store title and slug matching while a document is pending indexing, block publish synchronously, or accept a 4-second delay.",
          },
        ],
        evidence: [
          "src/publish/handler.ts:88–114",
          "Staging replay: 140 ms publish p95 · 3.8 s worker lag p99",
        ],
        recommended: "fallback-meta",
        why: "Merging pending title/slug matches from the primary store gives immediate visibility for brand-new releases while keeping publish latency at 140 ms.",
        options: [
          {
            id: "fallback-meta",
            label: "Title fallback during lag",
            summary: "Serve pending docs via primary title/slug match until the worker commits body text.",
            pros: [
              "New releases appear in search immediately by title",
              "Keeps publish p95 at 140 ms",
            ],
            cons: [
              "Body-only terms still wait up to 4 s",
            ],
            effort: "S",
            then: "Merge pending outbox titles into search results in `src/search/query.ts` and show an indexing badge until committed.",
          },
          {
            id: "strict-sync",
            label: "Keep synchronous indexing",
            summary: "Wait for full-text indexing inside the publish request before returning 201.",
            pros: [
              "Zero read-after-write lag for body text",
            ],
            cons: [
              "Publish latency stays near 2 s on large docs",
              "Worker crashes fail publish requests directly",
            ],
            effort: "M",
            then: "Keep indexing inline and optimize HTML parsing in place instead of using the outbox worker.",
          },
          {
            id: "eventual-only",
            label: "Pure eventual consistency",
            summary: "Query only the FTS5 snapshot with no fallback for pending rows.",
            pros: [
              "Simplest query path with one data source",
            ],
            cons: [
              "Brand-new documents are invisible in search for 2–4 s",
            ],
            effort: "S",
            then: "Query the FTS5 table directly and document the 4-second indexing delay in the CLI output.",
          },
        ],
      },
      {
        id: "backfill-window",
        title: "When should we backfill the 18,400 existing documents?",
        details: [
          {
            label: "Current state",
            text: "Production holds 18,400 published release documents that have never been processed by the new FTS5 extractor.",
          },
          {
            label: "Why it happens",
            text: "The outbox worker only receives new publishes by default; historical versions must be queued once so existing content becomes searchable.",
          },
          {
            label: "Why it's a problem",
            items: [
              "Running an unthrottled backfill saturates 4 vCPUs for 11 seconds and competes with live API reads.",
              "Waiting for documents to be republished leaves 90% of reference docs unsearchable for months.",
            ],
          },
          {
            label: "What you're deciding",
            text: "Whether to run a rate-limited online backfill during normal hours, schedule a weekend maintenance job, or index lazily on future edits.",
          },
        ],
        evidence: [
          "scripts/backfill-search.ts",
          "Measured: 11.4 s unthrottled (1,600 docs/s) · ~75 s at 250 docs/s",
        ],
        recommended: "throttled-online",
        why: "Capping the backfill at 250 docs/s finishes the entire catalog in 75 seconds while keeping CPU headroom above 65% for live traffic.",
        options: [
          {
            id: "throttled-online",
            label: "Throttled online backfill",
            summary: "Enqueue existing docs at 250 docs/s immediately after worker deploy (~75 s total).",
            pros: [
              "Full catalog searchable within two minutes of deploy",
              "No weekend maintenance window required",
            ],
            cons: [
              "Adds ~25% background CPU load for one minute",
            ],
            effort: "S",
            then: "Run `backfill-search --rate 250` right after deploying the worker and monitor query p95.",
          },
          {
            id: "maintenance-window",
            label: "Sunday maintenance run",
            summary: "Run unthrottled backfill during the Sunday 03:00 UTC low-traffic window.",
            pros: [
              "Zero impact on weekday business traffic",
            ],
            cons: [
              "Delays full-text search rollout by up to 6 days",
              "Requires an on-call operator to verify completion",
            ],
            effort: "S",
            then: "Deploy the worker with backfill disabled and schedule the Sunday 03:00 UTC runbook.",
          },
          {
            id: "lazy-on-edit",
            label: "Index only on next publish",
            summary: "Skip backfilling and populate the FTS index gradually as teams publish updates.",
            pros: [
              "Zero migration load on deploy day",
            ],
            cons: [
              "Older stable documentation stays unsearchable indefinitely",
            ],
            effort: "S",
            then: "Enable the outbox trigger for new publishes only and omit the backfill script.",
          },
        ],
      },
      {
        id: "snippet-policy",
        title: "How should search return highlighted text snippets?",
        details: [
          {
            label: "Current state",
            text: "The API currently returns only `slug`, `title`, and `description`; the web client renders plain text with no snippet highlighting.",
          },
          {
            label: "Why it happens",
            text: "Full-text search needs to show the matching sentence around each query hit so readers know why a document ranked.",
          },
          {
            label: "Why it's a problem",
            items: [
              "Returning raw HTML `<mark>` tags from SQLite FTS5 `snippet()` risks cross-site scripting if document text contains unescaped angle brackets.",
              "Sanitizing HTML on every query adds CPU overhead and couples the API response to web markup instead of serving CLI clients cleanly.",
            ],
          },
          {
            label: "What you're deciding",
            text: "Whether the search endpoint returns plain text with match offset pairs or pre-rendered sanitized HTML snippets.",
          },
        ],
        evidence: [
          "src/search/snippets.ts:19–52",
          "CLI & Web UI both consume /v1/search",
        ],
        recommended: "plain-offsets",
        why: "Plain text plus offset pairs eliminates HTML injection by construction and lets both the web UI and terminal CLI highlight matches natively.",
        options: [
          {
            id: "plain-offsets",
            label: "Plain text + byte offsets",
            summary: "Return `{ text, ranges: [[start, end]] }` and render `<mark>` nodes on the client.",
            pros: [
              "Immune to HTML injection via text nodes",
              "Works identically in web UI and ANSI terminal output",
            ],
            cons: [
              "Requires a 15-line offset splitter in the web client",
            ],
            effort: "S",
            then: "Implement offset extraction in `src/search/snippets.ts` and update the web result card to build DOM text nodes.",
          },
          {
            id: "sanitized-html",
            label: "Sanitized HTML snippets",
            summary: "Escape source text on write and return `<mark>` HTML strings from the API.",
            pros: [
              "Web client can render snippets directly",
            ],
            cons: [
              "CLI callers must strip HTML tags before printing",
              "Higher risk if escaping rules drift across code paths",
            ],
            effort: "M",
            then: "Add an HTML sanitizer pass in the search serializer and a tag stripper in the CLI formatter.",
          },
        ],
      },
    ],
  },

  todo: {
    key: "state.plan-rollout",
    title: "Async indexer rollout checklist",
    runs: false,
    agent: "Platform Agent",
    steps: [
      {
        id: "approve-decisions",
        title: "Confirm the three open architecture decisions above",
        owner: "You",
        due: "Thu 12 Nov",
        why: "Locks in the lag-window fallback, backfill schedule, and snippet API contract before implementation starts.",
        link: { href: "#decisions", label: "Jump to decisions" },
      },
      {
        id: "provision-alert-hook",
        title: "Create the search-lag webhook secret in production",
        owner: "You",
        due: "Fri 13 Nov",
        why: "The index worker posts lag and dead-letter alerts to the platform operations channel when queue delay exceeds 30 s.",
        link: { href: "https://example.com/harbor/ops/webhooks", label: "Open webhook settings" },
      },
      {
        id: "ship-outbox-migration",
        title: "Merge outbox schema and async worker behind feature flag",
        owner: "Agent",
        due: "Mon 16 Nov",
        why: "Deploys the dual-write outbox table and background indexer in shadow mode while keeping live search untouched.",
      },
      {
        id: "run-throttled-backfill",
        title: "Run the throttled 250 docs/s backfill and verify parity",
        owner: "Agent",
        due: "Tue 17 Nov",
        why: "Populates all 18,400 existing documents and validates that document counts and checksums match primary storage.",
      },
      {
        id: "flip-search-traffic",
        title: "Enable FTS5 query routing for 100% of users",
        owner: "You",
        due: "Wed 18 Nov",
        why: "Cuts over the live search endpoint after reviewing staging query latency and snippet rendering.",
        link: { href: "https://example.com/harbor/flags/search-fts5", label: "Open feature flag" },
      },
    ],
  },
};
