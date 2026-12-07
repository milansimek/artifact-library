/* Implementation review — renders window.REVIEW (data.js) with window.SHOTS (shots.js)
   using the shared kit components: [data-toc], [data-gallery] (annotated, compare, grid),
   img[data-src], img[data-annotate], Kit.comments, Kit.data, and [data-steps]. */
document.addEventListener("kit:ready", () => {
  "use strict";
  const R = window.REVIEW, M = (window.SHOTS && window.SHOTS.shots) || {};
  const { $, $$, esc } = Kit;
  const h = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
  const shot = (id) => M[id];
  const pinOf = (id, name) => (shot(id) && name ? shot(id).pins[name] : null);

  if (!R) { document.body.insertAdjacentHTML("afterbegin", '<p class="callout bad" style="margin:20px">data.js did not load.</p>'); return; }

  const ICON = {
    met: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    partial: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/></svg>',
    missing: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    unverified: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 6a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2v.5M8 12v.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    skip: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    fail: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };
  const STATUS_LABEL = { met: "Met", partial: "Partial", missing: "Missing", unverified: "Not verified" };
  const SEV_ORDER = ["blocker", "major", "minor", "nit", "positive"];
  const SEV_LABEL = { blocker: "Blocker", major: "Major", minor: "Minor", nit: "Nit", positive: "Works well" };
  const statusTag = (s) => `<span class="status ${s}">${ICON[s]}${STATUS_LABEL[s]}</span>`;

  /* Resolve walkthrough notes linked to findings ({ finding: "F3" }) */
  const FINDING = Object.fromEntries(R.findings.map((f) => [f.id, f]));
  R.walkthrough.forEach((w) => {
    w.notes = w.notes.map((x) => {
      const f = x.finding && FINDING[x.finding];
      return f ? { ...x, pin: x.pin ?? (f.evidence === w.shot ? f.pin : undefined), title: x.title ?? f.title, text: x.text ?? f.text, f } : x;
    });
  });

  /* ---------------- Hero & verdict ---------------- */
  function renderHero() {
    const m = R.meta;
    $("#h-eyebrow").textContent = `Implementation review · ${m.commit} · ${m.date}`;
    const parts = m.title.split(" & ");
    $("#h-title").innerHTML = parts.length > 1 ? `${esc(parts[0])} &amp; <em>${esc(parts.slice(1).join(" & "))}</em>` : esc(m.title);
    $("#h-task").textContent = m.task;
    $("#h-facts").innerHTML = [
      ["Agent", esc(m.agent)], ["Reviewer", esc(m.reviewer)],
      [m.buildLabel || "Build", `<code>${esc(m.commit)}</code> ${esc(m.commitTitle)} · <span class="muted">${esc(m.branch)}</span>`],
      ["Environment", esc(m.environment)],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    $("#h-example").innerHTML = `<b>About this review</b>${esc(m.example)}`;

    const counts = { met: 0, partial: 0, missing: 0, unverified: 0 };
    R.criteria.forEach((c) => counts[c.status]++);
    const colors = { met: "var(--good)", partial: "var(--warn)", missing: "var(--bad)", unverified: "var(--line-strong)" };
    const sev = {}; R.findings.forEach((f) => (sev[f.severity] = (sev[f.severity] || 0) + 1));
    const v = R.verdict;
    const icon = v.tone === "bad" ? ICON.missing : v.tone === "warn" ? ICON.partial : ICON.met;
    const el = $("#verdict");
    el.classList.add(v.tone);
    el.innerHTML = `<div class="eyebrow">Verdict</div>
      <div class="v-label"><span class="v-icon">${icon}</span>${esc(v.label)}</div>
      <p>${esc(v.summary)}</p>
      <div class="stackbar" role="img" aria-label="${Object.entries(counts).map(([k, n]) => `${n} ${STATUS_LABEL[k]}`).join(", ")}">${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `<i style="--n:${n};--c:${colors[k]}"></i>`).join("")}</div>
      <div class="v-legend">${Object.entries(counts).map(([k, n]) => `<div><b>${n}</b><span><i style="--c:${colors[k]}"></i>${STATUS_LABEL[k]}</span></div>`).join("")}</div>
      <div class="v-sev">${SEV_ORDER.filter((s) => sev[s]).map((s) => `<a class="sev ${s}" href="#findings" data-sev="${s}" style="text-decoration:none">${sev[s]} ${SEV_LABEL[s].toLowerCase()}</a>`).join("")}</div>`;
    $$(".v-sev a", el).forEach((a) => a.addEventListener("click", () => setSeverity(a.dataset.sev)));
    renderDecision(el);
  }

  /* ---------------- Reviewer decision (saved as review.overall) ---------------- */
  const DECISION = { approved: { label: "Approve", word: "Approved", icon: ICON.met }, changes: { label: "Request changes", word: "Changes requested", icon: ICON.missing } };
  let decision = null;
  function renderDecision(card) {
    const box = h("div", "decide");
    box.innerHTML = `<div class="decide-head"><b>Your decision</b><span class="decide-state" aria-live="polite"></span></div>
      <div class="decide-btns" role="group" aria-label="Your decision">${Object.entries(DECISION).map(([k, d]) => `<button type="button" class="decide-btn ${k}" data-v="${k}" aria-pressed="false">${d.icon}${d.label}</button>`).join("")}</div>
      <label class="sr-only" for="decide-note">Note for the agent</label>
      <textarea id="decide-note" rows="2" placeholder="Note for the agent (optional)"></textarea>
      <div class="decide-foot"><span class="muted">Saved for the agent as <code>review.overall</code></span><button class="btn" type="button" data-save>Save note</button></div>`;
    card.appendChild(box);
    const ta = $("textarea", box);
    async function save(v) {
      const verdict = v || (decision && decision.value.verdict);
      if (!verdict) { $(".decide-state", box).textContent = "Pick Approve or Request changes first"; return; }
      await Kit.data.ensureAuthor();
      try { decision = await Kit.data.set("review.overall", { verdict, note: ta.value.trim(), author: Kit.data.author() || undefined, decidedAt: new Date().toISOString(), review: R.meta.title, commit: R.meta.commit }); paintDecision(); }
      catch (e) { $(".decide-state", box).textContent = "Not saved: " + e.message; }
    }
    $$(".decide-btn", box).forEach((b) => b.addEventListener("click", async () => {
      if (decision && decision.value.verdict === b.dataset.v) { try { await Kit.data.remove("review.overall"); decision = null; paintDecision(); } catch (e) {} return; }
      save(b.dataset.v);
    }));
    $("[data-save]", box).addEventListener("click", () => save());
    function paintDecision() {
      const v = decision && decision.value;
      $$(".decide-btn", box).forEach((b) => b.setAttribute("aria-pressed", String(!!v && b.dataset.v === v.verdict)));
      if (document.activeElement !== ta) ta.value = (v && v.note) || "";
      box.dataset.state = v ? v.verdict : "";
      $(".decide-state", box).textContent = v ? `${DECISION[v.verdict].word} by ${decision.author || v.author || "someone"} · ${Kit.ago(decision.updatedAt)}` : "Not decided yet";
    }
    paintDecision();
    Kit.data.watch("review.overall", (docs) => { decision = docs.find((d) => d.key === "review.overall") || null; paintDecision(); }, { interval: 8000 });
  }

  /* ---------------- Criteria (lazy img[data-src] + kit lightbox) ---------------- */
  function renderCriteria() {
    const counts = {}; R.criteria.forEach((c) => (counts[c.status] = (counts[c.status] || 0) + 1));
    $("#crit-sum").innerHTML = ["met", "partial", "missing", "unverified"].filter((s) => counts[s]).map((s) => `<span class="status ${s}">${ICON[s]}${counts[s]} ${STATUS_LABEL[s].toLowerCase()}</span>`).join("");
    const list = $("#crit-list");
    R.criteria.forEach((c) => {
      const li = h("li");
      li.innerHTML = `<div class="st">${statusTag(c.status)}</div><div class="txt"><b>${esc(c.text)}</b>${c.note ? `<span>${esc(c.note)}</span>` : ""}</div>`;
      const s = c.evidence && shot(c.evidence);
      if (s) {
        const r = pinOf(c.evidence, c.pin);
        const notesAttr = r ? ` data-notes="${esc(JSON.stringify([{ x: r[0], y: r[1], w: r[2], h: r[3], title: c.pin, text: c.text }]))}"` : "";
        const ev = h("figure", "ev", `<img data-src="${esc(s.file)}" width="${s.w}" height="${s.h}" alt="${esc(c.text)}" title="${esc(c.text)}" data-lightbox="criteria"${notesAttr}>`);
        li.appendChild(ev);
      } else {
        li.appendChild(h("div", "noev", c.evidence ? "Shot missing" : "Checked by script"));
      }
      list.appendChild(li);
    });
  }

  /* ---------------- Walkthrough ([data-gallery] annotated layout) ---------------- */
  function renderWalkthrough() {
    const items = R.walkthrough.map((w) => {
      const s = shot(w.shot);
      if (!s) return null;
      const notes = w.notes.map((x) => {
        const r = pinOf(w.shot, x.pin);
        const title = x.f ? `${x.f.id} · ${x.title}` : x.title;
        return r ? { x: r[0], y: r[1], w: r[2], h: r[3], title, text: x.text } : { x: 50, y: 50, title, text: x.text };
      });
      return { src: s.file, w: s.w, h: s.h, title: w.title, caption: w.caption || "", notes };
    }).filter(Boolean);
    Kit.gallery($("#walkthrough-gallery"), { layout: "annotated", items });
  }

  /* ---------------- Compare ([data-gallery] compare layout) ---------------- */
  function renderCompare() {
    const tabs = $("#cmp-tabs"), host = $("#cmp");
    R.compare.forEach((c, i) => {
      const b = h("button", "", esc(c.title.split(" · ")[1] || c.title));
      b.type = "button"; b.setAttribute("role", "tab"); b.title = c.title;
      b.addEventListener("click", () => show(i));
      tabs.appendChild(b);
    });
    function show(i) {
      const c = R.compare[i], a = shot(c.a), b = shot(c.b);
      $$("button", tabs).forEach((t, j) => t.setAttribute("aria-selected", String(j === i)));
      if (!a || !b) { host.innerHTML = '<p class="empty-filter">Screenshots missing. Run capture.py.</p>'; return; }
      Kit.gallery(host, {
        layout: "compare",
        items: [
          { src: a.file, w: a.w, h: a.h, title: c.labels[0], caption: c.note },
          { src: b.file, w: b.w, h: b.h, title: c.labels[1] },
        ],
      });
    }
    show(0);
  }

  /* ---------------- Viewport matrix ([data-gallery] grid layout) ---------------- */
  function renderMatrix() {
    const items = R.viewports.map((v) => {
      const s = shot(v.shot);
      if (!s) return null;
      return {
        src: s.file, w: s.w, h: s.h,
        title: v.label,
        tag: v.size,
        caption: v.caption || (s.horizontalOverflow ? "Overflow detected" : "No horizontal overflow"),
      };
    }).filter(Boolean);
    Kit.gallery($("#matrix"), { layout: "grid", min: 260, ratio: "16/10", items });
  }

  /* ---------------- Findings (img[data-src] + img[data-annotate] + Kit.comments) ---------------- */
  let currentSev = "all";
  function setSeverity(sev) {
    currentSev = sev;
    $$("#sev-filter .chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.sev === sev)));
    let shown = 0;
    $$("#finding-list .finding").forEach((f) => { const on = sev === "all" || f.dataset.sev === sev; f.hidden = !on; if (on) shown++; });
    $("#finding-empty").hidden = shown > 0;
  }
  function renderFindings() {
    const filter = $("#sev-filter"), list = $("#finding-list");
    const counts = {}; R.findings.forEach((f) => (counts[f.severity] = (counts[f.severity] || 0) + 1));
    const opts = [["all", "All", R.findings.length], ...SEV_ORDER.map((s) => [s, SEV_LABEL[s], counts[s] || 0])];
    opts.forEach(([k, label, n]) => {
      if (k !== "all" && k !== "blocker" && !n) return;
      const c = h("button", "chip", `${esc(label)}<span class="c">${n}</span>`);
      c.type = "button"; c.dataset.sev = k;
      c.addEventListener("click", () => setSeverity(k));
      filter.appendChild(c);
    });
    const sorted = R.findings.slice().sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity));
    sorted.forEach((f, i) => {
      const s = f.evidence && shot(f.evidence);
      const r = s && pinOf(f.evidence, f.pin);
      const isIssue = f.severity !== "positive";
      const el = h("article", "finding " + f.severity + (s ? "" : " no-shot"));
      el.dataset.sev = f.severity; el.id = "finding-" + f.id;
      el.style.animationDelay = Math.min(i, 8) * 40 + "ms";
      const notesAttr = r ? ` data-notes="${esc(JSON.stringify([{ x: r[0], y: r[1], w: r[2], h: r[3], title: f.id, text: f.title }]))}"` : "";
      const annAttr = isIssue ? ` data-annotate="finding-${esc(f.id.toLowerCase())}"` : "";
      el.innerHTML = `<div class="finding-copy">
          <div class="head"><span class="id">${esc(f.id)}</span><span class="sev ${f.severity}">${SEV_LABEL[f.severity]}</span></div>
          <h3>${esc(f.title)}</h3>
          <p>${esc(f.text)}</p>
          ${f.where || f.fix ? `<div class="meta">${f.where ? `<div class="where">Where: <code>${esc(f.where)}</code></div>` : ""}${f.fix ? `<div class="fix"><b>Suggested fix</b>${esc(f.fix)}</div>` : ""}</div>` : ""}
          <details class="fold finding-thread"><summary>Discussion <span class="cnt" data-thread="comments.finding-${esc(f.id)}" hidden></span></summary><div class="in" data-comment-id="${esc(f.id)}"></div></details>
        </div>
        ${s ? `<figure class="finding-shot"><img data-src="${esc(s.file)}" width="${s.w}" height="${s.h}" alt="${esc(f.title)}" title="${esc(f.id + " · " + f.title)}" data-lightbox="findings"${annAttr}${notesAttr}><figcaption>${esc(f.evidence)} · ${s.viewport.join(" × ")} · ${esc(s.scheme)}</figcaption></figure>` : ""}`;
      list.appendChild(el);
    });
    // Mount Kit.comments lazily when a finding's discussion fold opens
    $$(".finding-thread", list).forEach((det) => {
      det.addEventListener("toggle", () => {
        if (!det.open) return;
        const slot = $("[data-comment-id]", det);
        if (!slot || slot.dataset.mounted) return;
        slot.dataset.mounted = "1";
        const id = slot.dataset.commentId;
        Kit.comments(slot, { key: `comments.finding-${id}`, compact: true, placeholder: `Comment on ${id} for the agent…` });
      });
    });
    setSeverity("all");
  }

  /* ---------------- Files & checks ---------------- */
  function renderChecks() {
    const max = Math.max(...R.files.map((f) => f.add));
    $("#files").innerHTML = R.files.map((f) => `<div class="file"><div><code>${esc(f.path)}</code><small>${esc(f.scope)}</small></div><div class="bar"><i style="--w:${(100 * f.add / max).toFixed(1)}%"></i>${R.filesTotal.unit === "lines" ? f.add.toLocaleString("en-US") : "+" + f.add}</div></div>`).join("");
    const t = R.filesTotal;
    $("#files-total").textContent = t.label || `${t.files} files · +${t.add.toLocaleString("en-US")} in commit`;
    const cls = (r) => (r === "pass" ? "pass" : r === "fail" ? "fail" : "skip");
    const ic = (r) => (r === "pass" ? ICON.met : r === "fail" ? ICON.fail : ICON.skip);
    $("#check-list").innerHTML = R.checks.map((c) => `<li class="${cls(c.result)}"><span class="ic">${ic(c.result)}</span><div><b>${esc(c.name)}</b><span>${esc(c.detail)}</span></div><em>${esc(c.result)}</em></li>`).join("");
    const pass = R.checks.filter((c) => c.result === "pass").length;
    $("#checks-total").textContent = `${pass} of ${R.checks.length} passed`;
  }

  /* ---------------- Repro & footer ---------------- */
  function renderMetaBlocks() {
    const repro = $("#repro");
    repro.textContent = R.reproduce.join("\n");
    repro.setAttribute("data-lang", "sh");
    delete repro.dataset.hl;
    repro.setAttribute("data-copy", R.reproduce.filter((l) => !l.startsWith("#")).map((l) => l.replace(/\s+#.*$/, "")).join("\n"));
    const cap = window.SHOTS && window.SHOTS.capturedAt;
    $("#foot").innerHTML = `Reference artifact · source <code>examples/reference/ref-implementation-review</code> · screenshots captured ${cap ? esc(cap.slice(0, 16).replace("T", " ")) : "—"} from <code>${esc((window.SHOTS && window.SHOTS.origin) || "")}</code> · built with the reference kit.`;
    $("#print-btn").addEventListener("click", () => window.print());
  }

  function watchFindingThreads() {
    const paint = (docs) => {
      const by = Object.fromEntries(docs.map((d) => [d.key, d]));
      $$("[data-thread]").forEach((c) => { const d = by[c.dataset.thread], n = (d && d.value && d.value.items && d.value.items.length) || 0; c.hidden = !n; c.textContent = n; });
    };
    Kit.data.watch("comments.finding-", paint, { interval: 10000 });
    document.addEventListener("kit:comments", (e) => { const c = $(`[data-thread="${e.detail.key}"]`); if (c) { const n = e.detail.items.length; c.hidden = !n; c.textContent = n; } }, true);
  }

  renderHero(); renderCriteria(); renderWalkthrough(); renderCompare(); renderMatrix(); renderFindings(); renderChecks(); renderMetaBlocks(); watchFindingThreads();
  Kit.refresh();
});
