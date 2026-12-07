/* ref-architecture-tour — renders the page from window.TOUR (data.js).
   Diagrams are rendered by the kit's [data-diagram] (Mermaid) and flows by
   [data-flow]. This script populates facts, component directory, flow cards,
   data models, disk trees, API routes, CLI commands, env vars, failures and glossary. */
(function () {
  "use strict";
  const T = window.TOUR;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const code = (s) => `<code>${esc(s)}</code>`;
  const KIND = { client: "Your machine", server: "Server module", data: "Storage", browser: "Browser", shared: "Shared module" };
  const chips = (list, cls = "") => (list.length ? `<div class="chip-row">${list.map((f) => `<code class="${cls}">${esc(f)}</code>`).join("")}</div>` : "");

  /* ---------- Meta & overview ---------- */
  $$("[data-meta]").forEach((el) => (el.textContent = T.meta[el.dataset.meta]));
  $("#facts").innerHTML = T.facts.map((f) => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd></div>`).join("");

  /* ---------- Component directory ---------- */
  const kinds = ["all", "client", "server", "shared", "data", "browser"];
  let activeKind = "all";
  $("#comp-kind").innerHTML = kinds.map((k) => `<button type="button" class="chip" aria-pressed="${k === activeKind}" data-kind="${k}">${k === "all" ? "All (" + T.components.length + ")" : esc(KIND[k])}</button>`).join("");
  function renderComponents() {
    const list = T.components.filter((c) => activeKind === "all" || c.kind === activeKind);
    $("#components").innerHTML = list.map((c) => `
      <article class="panel comp k-${c.kind}">
        <div class="panel-head">
          <div>
            <div class="eyebrow k-${c.kind}-text">${esc(KIND[c.kind])}</div>
            <h4>${esc(c.name)}</h4>
          </div>
          <code>${esc(c.file)}</code>
        </div>
        <p class="muted">${esc(c.summary)}</p>
        <ul class="dots">${c.does.map((d) => `<li><span>${esc(d)}</span></li>`).join("")}</ul>
        <div class="comp-meta">
          <div class="p-block"><h5>Files</h5>${chips(c.files)}</div>
          ${c.fns.length ? `<div class="p-block"><h5>Key functions</h5>${chips(c.fns, "fn")}</div>` : ""}
          ${c.config.length ? `<div class="p-block"><h5>Configuration</h5>${chips(c.config, "env")}</div>` : ""}
        </div>
      </article>`).join("");
  }
  $$("#comp-kind .chip").forEach((b) => b.addEventListener("click", () => {
    activeKind = b.dataset.kind;
    $$("#comp-kind .chip").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    renderComponents();
  }));
  renderComponents();

  /* ---------- Flows ([data-flow]) ---------- */
  T.flowSpecs = Object.fromEntries(T.flows.map((f) => [f.id, f.spec]));
  $("#flowlist").innerHTML = T.flows.map((f) => {
    const count = f.spec.rows ? f.spec.rows.reduce((n, r) => n + r.steps.length, 0) : (f.spec.steps || []).length;
    return `
      <article class="flow-card panel" id="flow-${esc(f.id)}">
        <header class="flow-head">
          <div><div class="eyebrow thread">${esc(f.name)} · ${count} steps</div><h3>${esc(f.title)}</h3></div>
        </header>
        <pre data-lang="sh" data-copy>${esc(f.command)}</pre>
        <div data-flow data-flow-src="TOUR.flowSpecs.${esc(f.id)}"></div>
      </article>`;
  }).join("");

  /* ---------- Data model ---------- */
  $("#models").innerHTML = T.models.map((m) => `
    <div class="panel model">
      <div class="panel-head"><h3>${esc(m.name)}</h3><code class="where">${esc(m.src)}</code></div>
      <p class="muted">${esc(m.blurb)}</p>
      <p class="loc mono">${esc(m.where)}</p>
      <div class="table-wrap flat"><table class="table compact"><tbody>${m.fields.map((f) => `<tr><td class="f">${code(f[0])}</td><td class="ty mono">${esc(f[1])}</td><td>${esc(f[2])}</td></tr>`).join("")}</tbody></table></div>
    </div>`).join("");
  $("#history").innerHTML = T.history.map((h, i) => {
    const prev = T.history[i - 1];
    const vNew = !prev || prev.v !== h.v, rNew = !prev || prev.r !== h.r;
    return `<li><span class="h-n">${i + 1}</span><code>${esc(h.act)}</code><div class="h-vals"><span class="${vNew ? "chg v" : ""}">v${h.v}</span><span class="${rNew ? "chg r" : ""}">r${h.r}</span></div><p>${esc(h.note)}</p></li>`;
  }).join("");

  /* ---------- On disk ---------- */
  const tree = (rows) => rows.map(([p, d]) => {
    const depth = (p.match(/^ */)[0].length) / 2;
    return `<li style="--d:${depth}"><code>${esc(p.trim())}</code><span>${esc(d)}</span></li>`;
  }).join("");
  $("#disk-server").innerHTML = tree(T.disk.server);
  $("#disk-client").innerHTML = tree(T.disk.client);

  /* ---------- API ---------- */
  const methods = ["All", "GET", "POST", "PATCH", "PUT", "DELETE"];
  let method = "All";
  const mClass = { GET: "info", POST: "thread", PATCH: "accent", PUT: "accent", DELETE: "bad" };
  $("#route-m").innerHTML = methods.map((m) => `<button type="button" aria-pressed="${m === method}" data-m="${m}">${m}</button>`).join("");
  function renderRoutes() {
    const q = $("#route-q").value.trim().toLowerCase();
    const rows = T.routes.filter((r) => (method === "All" || r.m === method) && (!q || `${r.m} ${r.p} ${r.d} ${r.g}`.toLowerCase().includes(q)));
    $("#routes tbody").innerHTML = rows.map((r) => `<tr><td><span class="tag ${mClass[r.m] || "outline"} method">${r.m}</span></td><td class="path"><code>${esc(r.p).replace(/(:[a-z]+|\*)/g, '<em>$1</em>')}</code></td><td>${esc(r.d)} <span class="grp">${esc(r.g)}</span></td></tr>`).join("") ||
      `<tr><td colspan="3" class="muted empty">No routes match “${esc(q)}”.</td></tr>`;
    $("#route-count").textContent = `${rows.length} of ${T.routes.length} routes`;
  }
  $("#route-q").addEventListener("input", renderRoutes);
  $$("#route-m button").forEach((b) => b.addEventListener("click", () => {
    method = b.dataset.m;
    $$("#route-m button").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    renderRoutes();
  }));
  renderRoutes();
  $("#headers tbody").innerHTML = T.headers.map((h) => `<tr><td>${code(h[0])}</td><td>${esc(h[1])}</td></tr>`).join("");

  /* ---------- CLI ---------- */
  $("#commands").innerHTML = T.commands.map((g) => `
    <div class="panel cmd-group">
      <div class="panel-head"><h3>${esc(g.group)}</h3><span class="tag outline">${g.items.length} commands</span></div>
      <dl class="cmds">${g.items.map(([c, d]) => `<div><dt><code>artifact ${esc(c)}</code></dt><dd>${esc(d)}</dd></div>`).join("")}</dl>
      <pre data-lang="sh" data-copy>${esc(g.example)}</pre>
    </div>`).join("");

  /* ---------- Env ---------- */
  const scopes = ["All", ...new Set(T.env.map((e) => e.scope))];
  let scope = "All";
  $("#env-scope").innerHTML = scopes.map((s) => `<button type="button" class="chip" aria-pressed="${s === scope}" data-s="${s}">${s}</button>`).join("");
  function renderEnv() {
    $("#env tbody").innerHTML = T.env.filter((e) => scope === "All" || e.scope === scope).map((e) => `<tr><td>${code(e.name)}</td><td><span class="tag outline">${esc(e.scope)}</span></td><td class="mono def">${esc(e.def)}</td><td>${esc(e.d)}</td></tr>`).join("");
  }
  $$("#env-scope .chip").forEach((b) => b.addEventListener("click", () => {
    scope = b.dataset.s;
    $$("#env-scope .chip").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    renderEnv();
  }));
  renderEnv();

  /* ---------- Failures, limits, glossary ---------- */
  $("#exits").innerHTML = T.exitCodes.map((x) => `<div class="exit"><b>${esc(x.code)}</b><div><h4>${esc(x.t)}</h4><p>${esc(x.d)}</p></div></div>`).join("");
  $("#errors tbody").innerHTML = T.errors.map(([c, s, d]) => `<tr><td>${code(c)}</td><td class="num" data-value="${typeof s === "number" ? s : 999}">${typeof s === "number" ? s : '<span class="tag outline">CLI</span>'}</td><td>${esc(d)}</td></tr>`).join("");
  const dl = (rows) => rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  $("#limits").innerHTML = dl(T.limits);
  $("#gloss").innerHTML = dl(T.glossary);
})();
