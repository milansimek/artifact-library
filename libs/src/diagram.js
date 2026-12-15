/* Diagrams for kit pages: official Mermaid + lazy @mermaid-js/layout-elk, served at /_artifact/libs/diagram.js.
   kit.js only uses this module's exports, so the server can upgrade rendering for all published artifacts:

     mount(el, source, {vars, dark, look, style, theme, layout, font, mono, radius, name, fitPadding})
       → Promise<{type, width, height, interactive, fit, fitAll, zoomIn, zoomOut, resetLayout, svg, destroy}>
     render(source, {vars, dark, look, style, theme, layout, font, mono, radius})
       → Promise<{svg, type}>
     parse(source)
       → Promise<{type}>
     version
       Mermaid version string

   Flowcharts default to Compact Dagre (short connections, ~40 px subgraph gaps, real cylinder shapes)
   with optional ELK orthogonal routing (data-layout="elk" or Mermaid frontmatter `layout: elk`).
   Auto-switches light/dark from kit tokens, injects semantic role palettes (Warm Amber for :::security,
   red reserved for :::danger), normalizes \n → <br/>, prevents foreignObject text clipping, and mounts
   a fit-to-width interactive pan/zoom/fullscreen/SVG/PNG canvas. */
import mermaid from "mermaid";

/* global __MERMAID_VERSION__ */
export const version = typeof __MERMAID_VERSION__ !== "undefined" ? __MERMAID_VERSION__ : "0.0.0";

let seq = 0;
let queue = Promise.resolve();
let elkRegistered = false;
const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

async function ensureElk() {
  if (elkRegistered) return;
  const mod = await import("@mermaid-js/layout-elk");
  const loaders = mod.default || mod;
  if (typeof mermaid.registerLayoutLoaders === "function") mermaid.registerLayoutLoaders(loaders);
  elkRegistered = true;
}

const SAFE_FONT = /^[A-Za-z0-9 ,'"_-]+$/;
function cleanFont(font) {
  if (!font) return undefined;
  const trimmed = String(font).trim();
  if (!trimmed || trimmed === "inherit" || trimmed.length > 200) return undefined;
  return SAFE_FONT.test(trimmed) ? trimmed : undefined;
}

function isFlowchart(source) {
  const lines = String(source || "").split(/\r\n|\r|\n/);
  let inFront = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith("%%")) continue;
    if (i === 0 && t === "---") { inFront = true; continue; }
    if (inFront) { if (t === "---") inFront = false; continue; }
    return /^(?:flowchart|graph)\b/i.test(t);
  }
  return false;
}

function explicitLayout(source, opts = {}) {
  const l = String(opts.layout || "").trim().toLowerCase();
  if (l === "elk" || l.startsWith("elk.")) return "elk";
  if (l === "dagre") return "dagre";
  const s = String(source || "");
  if (/^\s*layout:\s*elk\b/im.test(s) || /"layout"\s*:\s*"elk"/i.test(s)) return "elk";
  if (/^\s*layout:\s*dagre\b/im.test(s) || /"layout"\s*:\s*"dagre"/i.test(s)) return "dagre";
  return null;
}

function isVerticalMultiSubgraphFlowchart(source) {
  const lines = String(source || "").split(/\r\n|\r|\n/);
  let inFront = false;
  let header = null;
  let subgraphs = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith("%%")) continue;
    if (i === 0 && t === "---") { inFront = true; continue; }
    if (inFront) { if (t === "---") inFront = false; continue; }
    if (header === null) {
      header = t;
      const m = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|LR|RL))?\b/i.exec(t);
      if (!m) return false;
      const dir = (m[1] || "TB").toUpperCase();
      if (dir !== "TB" && dir !== "TD") return false;
      continue;
    }
    if (/^subgraph\b/i.test(t)) subgraphs++;
  }
  return subgraphs >= 2;
}

// Convert literal \n inside quoted/bracketed flowchart labels to <br/> while preserving escaped \\n.
function replaceEscapedNewlines(s) {
  return s.split("\\\\").map((part) => part.replace(/\\n/g, "<br/>")).join("\\\\");
}
function normalizeFlowchartNewlines(source) {
  return String(source)
    .split(/\r\n|\r|\n/)
    .map((line) => {
      if (!line.includes("\\n") || /^\s*(?:%%|click\b|style\b|classDef\b|linkStyle\b)/i.test(line)) return line;
      let out = line.replace(/"((?:[^"\\]|\\.)*)"/g, (m) => replaceEscapedNewlines(m));
      out = out.replace(/(\[[^\]\n]*\\n[^\]\n]*\]|\([^)\n]*\\n[^)\n]*\)|\{[^}\n]*\\n[^}\n]*\}|\|[^|\n]*\\n[^|\n]*\|)/g, (m) => replaceEscapedNewlines(m));
      return out;
    })
    .join("\n");
}

function rolePalettes(preset, dark, v) {
  const accent = v.primaryBorderColor || (dark ? "#6f9bff" : "#2563eb");
  const accentSoft = v.primaryColor || (dark ? "#172544" : "#eff6ff");
  const ink = v.primaryTextColor || v.textColor || (dark ? "#e5e7eb" : "#111827");
  const good = v.doneTaskBorderColor || (dark ? "#34d399" : "#059669");
  const goodSoft = v.doneTaskBkgColor || (dark ? "#0f2d24" : "#ecfdf5");
  const warn = v.noteBorderColor || (dark ? "#f59e0b" : "#d97706");
  const warnSoft = v.noteBkgColor || (dark ? "#2e210b" : "#fffbeb");
  const bad = v.critBorderColor || (dark ? "#fb7185" : "#dc2626");
  const badSoft = v.critBkgColor || (dark ? "#351620" : "#fef2f2");

  if (preset === "linear") {
    return dark
      ? {
          external: { fill: "#18181b", stroke: "#52525b", color: "#d4d4d8", sw: "1.25px" },
          security: { fill: "#2c200b", stroke: "#f59e0b", color: "#fef3c7", sw: "1.5px" },
          backend: { fill: "#18181b", stroke: "#71717a", color: "#f4f4f5", sw: "1.25px" },
          database: { fill: "#27272a", stroke: "#a1a1aa", color: "#f4f4f5", sw: "1.5px" },
          frontend: { fill: "#172544", stroke: "#60a5fa", color: "#dbeafe", sw: "1.5px" },
          cloud: { fill: "#18181b", stroke: "#38bdf8", color: "#e0f2fe", sw: "1.25px" },
          messagebus: { fill: "#18181b", stroke: "#2dd4bf", color: "#ccfbf1", sw: "1.25px" },
          accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
          success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
          warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
          danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
        }
      : {
          external: { fill: "#ffffff", stroke: "#d4d4d8", color: "#27272a", sw: "1.25px" },
          security: { fill: "#fffbeb", stroke: "#d97706", color: "#78350f", sw: "1.5px" },
          backend: { fill: "#ffffff", stroke: "#a1a1aa", color: "#09090b", sw: "1.25px" },
          database: { fill: "#f4f4f5", stroke: "#52525b", color: "#09090b", sw: "1.5px" },
          frontend: { fill: "#eff6ff", stroke: "#3b82f6", color: "#1e3a8a", sw: "1.5px" },
          cloud: { fill: "#f0f9ff", stroke: "#0284c7", color: "#0c4a6e", sw: "1.25px" },
          messagebus: { fill: "#f0fdfa", stroke: "#0d9488", color: "#134e4a", sw: "1.25px" },
          accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
          success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
          warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
          danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
        };
  }

  if (preset === "arch") {
    return dark
      ? {
          external: { fill: "#0f172a", stroke: "#64748b", color: "#cbd5e1", sw: "1.5px" },
          security: { fill: "#281d0b", stroke: "#fbbf24", color: "#fef3c7", sw: "1.5px" },
          backend: { fill: "#0c2b35", stroke: "#22d3ee", color: "#a5f3fc", sw: "1.5px" },
          database: { fill: "#1b1536", stroke: "#a78bfa", color: "#e9d5ff", sw: "1.5px" },
          frontend: { fill: "#0d213d", stroke: "#38bdf8", color: "#e0f2fe", sw: "1.5px" },
          cloud: { fill: "#0e2236", stroke: "#60a5fa", color: "#dbeafe", sw: "1.5px" },
          messagebus: { fill: "#132620", stroke: "#34d399", color: "#d1fae5", sw: "1.5px" },
          accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
          success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
          warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
          danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
        }
      : {
          external: { fill: "#f8fafc", stroke: "#64748b", color: "#1e293b", sw: "1.5px" },
          security: { fill: "#fffbeb", stroke: "#d97706", color: "#78350f", sw: "1.5px" },
          backend: { fill: "#ecfeff", stroke: "#0891b2", color: "#155e75", sw: "1.5px" },
          database: { fill: "#f5f3ff", stroke: "#7c3aed", color: "#4c1d95", sw: "1.5px" },
          frontend: { fill: "#eff6ff", stroke: "#2563eb", color: "#1e3a8a", sw: "1.5px" },
          cloud: { fill: "#f0f9ff", stroke: "#0284c7", color: "#0c4a6e", sw: "1.5px" },
          messagebus: { fill: "#f0fdfa", stroke: "#059669", color: "#064e3b", sw: "1.5px" },
          accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
          success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
          warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
          danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
        };
  }

  // Default Kit Clean & Porcelain (auto light/dark; Ocean Cyan for :::backend, Warm Amber for :::security, red strictly for :::danger)
  return dark
    ? {
        external: { fill: "#1e2430", stroke: "#64748b", color: "#e2e8f0", sw: "1.5px" },
        security: { fill: "#2e210b", stroke: "#f59e0b", color: "#fef3c7", sw: "1.5px" },
        backend: { fill: "#0c2b35", stroke: "#22d3ee", color: "#a5f3fc", sw: "1.5px" },
        database: { fill: "#24193d", stroke: "#a78bfa", color: "#ede9fe", sw: "1.5px" },
        frontend: { fill: "#172544", stroke: "#60a5fa", color: "#dbeafe", sw: "1.5px" },
        cloud: { fill: "#0e2538", stroke: "#38bdf8", color: "#e0f2fe", sw: "1.5px" },
        messagebus: { fill: "#0e2a29", stroke: "#2dd4bf", color: "#ccfbf1", sw: "1.5px" },
        accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
        success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
        warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
        danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
      }
    : {
        external: { fill: "#f8fafc", stroke: "#94a3b8", color: "#1e293b", sw: "1.5px" },
        security: { fill: "#fffbeb", stroke: "#d97706", color: "#78350f", sw: "1.5px" },
        backend: { fill: "#ecfeff", stroke: "#0891b2", color: "#155e75", sw: "1.5px" },
        database: { fill: "#f5f3ff", stroke: "#7c3aed", color: "#4c1d95", sw: "1.5px" },
        frontend: { fill: "#eff6ff", stroke: "#2563eb", color: "#1e3a8a", sw: "1.5px" },
        cloud: { fill: "#f0f9ff", stroke: "#0284c7", color: "#0c4a6e", sw: "1.5px" },
        messagebus: { fill: "#f0fdfa", stroke: "#0d9488", color: "#134e4a", sw: "1.5px" },
        accent: { fill: accentSoft, stroke: accent, color: ink, sw: "1.5px" },
        success: { fill: goodSoft, stroke: good, color: ink, sw: "1.5px" },
        warn: { fill: warnSoft, stroke: warn, color: ink, sw: "1.5px" },
        danger: { fill: badSoft, stroke: bad, color: ink, sw: "1.5px" },
      };
}

const LEGEND_ROLES = [
  ["frontend", "Frontend"],
  ["backend", "Backend"],
  ["database", "Database"],
  ["security", "Security"],
  ["external", "External"],
  ["danger", "Error / Risk"],
];

function usedLegendRoles(source, preset, dark, vars) {
  if (!isFlowchart(source)) return [];
  const used = new Set();
  for (const line of String(source || "").split(/\r\n|\r|\n/)) {
    if (/^\s*%%/.test(line)) continue;
    for (const m of line.matchAll(/:::([A-Za-z_][A-Za-z0-9_-]*)/g)) used.add(m[1]);
  }
  const roles = rolePalettes(preset, dark, vars);
  const items = [];
  for (const [id, label] of LEGEND_ROLES) {
    if (used.has(id) && roles[id]) items.push({ id, label, fill: roles[id].fill, stroke: roles[id].stroke });
  }
  return items.length >= 2 ? items : [];
}

function injectSemanticRoles(source, preset, dark, vars) {
  if (!isFlowchart(source)) return source;
  const used = new Set();
  for (const m of source.matchAll(/:::([A-Za-z_][A-Za-z0-9_-]*)/g)) used.add(m[1]);
  if (!used.size) return source;
  const defined = new Set();
  for (const m of source.matchAll(/^\s*classDef\s+([A-Za-z_][A-Za-z0-9_-]*)\b/gm)) defined.add(m[1]);
  const roles = rolePalettes(preset, dark, vars);
  const additions = [];
  for (const name of used) {
    if (defined.has(name) || !roles[name]) continue;
    const r = roles[name];
    additions.push(`  classDef ${name} fill:${r.fill},stroke:${r.stroke},color:${r.color},stroke-width:${r.sw}`);
  }
  return additions.length ? `${source}\n${additions.join("\n")}` : source;
}

function buildConfig(opts = {}, useElk = false) {
  const dark = Boolean(opts.dark);
  const v = opts.vars || {};
  const preset = typeof opts.theme === "string" ? opts.theme.trim().toLowerCase() : "";
  const look = opts.look === "sketch" || opts.look === "hand" || opts.look === "handDrawn" || opts.style === "sketch" ? "handDrawn" : "classic";

  const bodyFont = cleanFont(opts.font) || 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const monoFont = cleanFont(opts.mono) || 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const fontFamily = preset === "arch" ? monoFont : bodyFont;
  const fontSize = preset === "arch" ? "12.5px" : "13px";

  const panel = v.background || (dark ? "#111419" : "#ffffff");
  const soft = v.tertiaryColor || v.clusterBkg || (dark ? "#151921" : "#f8fafc");
  const strong = v.tertiaryBorderColor || v.clusterBorder || (dark ? "#2d3545" : "#cbd5e1");
  const ink = v.primaryTextColor || v.textColor || (dark ? "#e5e7eb" : "#111827");
  const muted = v.lineColor || (dark ? "#94a3b8" : "#64748b");
  const accent = v.primaryBorderColor || (dark ? "#6f9bff" : "#2563eb");

  const archDark = preset === "arch" && dark;
  const bg = archDark ? "#0b1220" : preset === "porcelain" && !dark ? "#f7f5f0" : panel;
  const clusterPalette = archDark
    ? { surface: "#0f192d", rgba: "rgba(15, 25, 45, 0.72)", opacity: "0.72", border: "#28446b", pillBg: "#132038", pillBorder: "#335886", pillText: "#e0f2fe" }
    : preset === "porcelain" && !dark
      ? { surface: "#efece4", rgba: "rgba(239, 236, 228, 0.72)", opacity: "0.72", border: "#d6d1c4", pillBg: "#ffffff", pillBorder: "#d6d1c4", pillText: "#1e293b" }
      : preset === "linear"
        ? dark
          ? { surface: "#141417", rgba: "rgba(20, 20, 23, 0.75)", opacity: "0.75", border: "#3f3f46", pillBg: "#1c1c21", pillBorder: "#3f3f46", pillText: "#f4f4f5" }
          : { surface: "#fafafa", rgba: "rgba(250, 250, 250, 0.75)", opacity: "0.75", border: "#d4d4d8", pillBg: "#ffffff", pillBorder: "#d4d4d8", pillText: "#18181b" }
        : dark
          ? { surface: "#141922", rgba: "rgba(20, 25, 34, 0.72)", opacity: "0.72", border: "#334155", pillBg: "#1b2230", pillBorder: "#3b4758", pillText: "#f1f5f9" }
          : { surface: "#f8fafc", rgba: "rgba(248, 250, 252, 0.72)", opacity: "0.72", border: "#cbd5e1", pillBg: "#ffffff", pillBorder: "#cbd5e1", pillText: "#1e293b" };
  const clusterBkg = clusterPalette.surface;
  const clusterBorder = clusterPalette.border;
  const lineColor = archDark ? "#60a5fa" : muted;
  const edgeBg = archDark ? "#0f1a2e" : panel;
  const edgeBorder = archDark ? "#1e3a5f" : strong;
  const clusterText = clusterPalette.pillText;
  const r = preset === "arch" ? 5 : preset === "porcelain" ? 10 : Math.max(6, Math.min(10, Math.round(Number(opts.radius) || 8)));
  const cr = preset === "arch" ? 10 : preset === "porcelain" ? 14 : 12;

  const themeVariables = {
    ...v,
    darkMode: dark,
    fontFamily,
    fontSize,
    background: bg,
    primaryColor: v.primaryColor || (dark ? "#181c23" : "#ffffff"),
    primaryTextColor: ink,
    primaryBorderColor: preset === "arch" ? (dark ? "#38bdf8" : accent) : (v.primaryBorderColor || strong),
    lineColor,
    secondaryColor: soft,
    tertiaryColor: soft,
    clusterBkg,
    clusterBorder,
    edgeLabelBackground: edgeBg,
    textColor: ink,
    titleColor: ink,
  };

  // Passed into mermaid.initialize({ themeCSS }) BEFORE measurement so foreignObjects fit exact styling
  // and long subgraph titles wrap cleanly instead of inflating cluster bounding boxes into overlaps.
  const themeCSS = [
    `.cluster rect { rx: ${cr}px; ry: ${cr}px; fill: ${clusterPalette.rgba}; stroke: ${clusterBorder}; stroke-width: 1px; stroke-dasharray: none; }`,
    `.node rect, .node polygon { rx: ${r}px; ry: ${r}px; }`,
    `.edgeLabel .labelBkg { background: ${edgeBg} !important; border: 1px solid ${edgeBorder}; border-radius: ${preset === "linear" ? "999px" : "6px"}; padding: 1px 6px; font-size: 11.5px; color: ${clusterText}; }`,
    `.edgeLabel .labelBkg:empty { display: none; }`,
    `.edgeLabel foreignObject { overflow: visible; }`,
    `.cluster-label foreignObject { overflow: visible; }`,
    `.cluster-label foreignObject > div { display: block !important; white-space: normal !important; max-width: 340px !important; line-height: 1.32 !important; }`,
    `.cluster-label .nodeLabel { font-weight: 600; font-size: 11.5px; color: ${clusterText}; }`,
    `.cluster-label p { margin: 0; }`,
  ].join("\n");

  return {
    preset,
    dark,
    look,
    bg,
    edgeColor: lineColor,
    textColor: ink,
    surface: dark ? "#181c23" : "#ffffff",
    surfaceStroke: strong,
    fontFamily,
    blueprintGrid: archDark,
    cluster: { ...clusterPalette, radius: cr },
    mermaidConfig: {
      startOnLoad: false,
      securityLevel: "loose",
      theme: "base",
      darkMode: dark,
      look,
      layout: useElk ? "elk" : "dagre",
      fontFamily,
      themeVariables,
      themeCSS,
      flowchart: {
        htmlLabels: true,
        curve: "basis",
        nodeSpacing: 48,
        rankSpacing: 48,
        padding: 16,
        wrappingWidth: 280,
        subGraphTitleMargin: { top: 10, bottom: 12 },
      },
      elk: {
        mergeEdges: false,
        nodePlacementStrategy: "BRANDES_KOEPF",
      },
      sequence: { mirrorActors: false, showSequenceNumbers: false },
      gantt: { useWidth: 960 },
    },
  };
}

function failure(error) {
  const message = String((error && (error.str || error.message)) || error || "Unknown error");
  const hash = error && error.hash;
  const line =
    (error && error.line) ||
    (/\bline (\d+)/i.exec(message) || [])[1] ||
    (hash && hash.loc ? hash.loc.first_line : undefined);
  const out = new Error(message.replace(/^Error:\s*/, ""));
  if (line) out.line = Number(line);
  return out;
}

function svgDimensions(svg) {
  const vb = /viewBox="\s*(-?[\d.]+)\s+(-?[\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(svg);
  if (vb) return { x: parseFloat(vb[1]), y: parseFloat(vb[2]), width: parseFloat(vb[3]), height: parseFloat(vb[4]) };
  const w = /\bwidth="([\d.]+)/.exec(svg);
  const h = /\bheight="([\d.]+)/.exec(svg);
  return { x: 0, y: 0, width: w ? parseFloat(w[1]) : 640, height: h ? parseFloat(h[1]) : 360 };
}

const SVG_NS = "http://www.w3.org/2000/svg";

function mkSvg(tag, attrs = {}, styles = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, String(v), "important");
  return el;
}

function parseTranslate(tr) {
  const m = /translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)/.exec(tr || "");
  return m ? { x: parseFloat(m[1]) || 0, y: parseFloat(m[2]) || 0 } : { x: 0, y: 0 };
}

function cumulativeTranslate(el, stopEl) {
  let x = 0, y = 0;
  for (let p = el; p && p !== stopEl; p = p.parentElement) {
    const tr = p.getAttribute && p.getAttribute("transform");
    if (tr) {
      const t = parseTranslate(tr);
      x += t.x;
      y += t.y;
    }
  }
  return { x, y };
}

// Live DOM safety net: if any browser/OS font renders wider than Mermaid's measured foreignObject,
// widen the foreignObject (and its enclosing node rect) symmetrically so zero characters clip.
function fixForeignObjects(svgEl, skipClusterLabels = false) {
  if (!svgEl || typeof svgEl.querySelectorAll !== "function") return;
  for (const el of svgEl.querySelectorAll("g.edgeLabel")) {
    if (!(el.textContent || "").trim()) el.style.display = "none";
  }
  let adjusted = false;
  for (const fo of svgEl.querySelectorAll("foreignObject")) {
    if (skipClusterLabels && fo.closest("g.cluster-label")) continue;
    const inner = fo.firstElementChild;
    if (!inner || !inner.textContent || !inner.textContent.trim()) continue;
    const foW = parseFloat(fo.getAttribute("width") || "0");
    const foH = parseFloat(fo.getAttribute("height") || "0");
    const sW = Math.ceil(inner.scrollWidth);
    const sH = Math.ceil(inner.scrollHeight);
    if (sW > foW + 1) {
      const targetW = sW + 10;
      const delta = targetW - foW;
      fo.setAttribute("width", String(targetW));
      const lblG = fo.closest("g.label");
      if (lblG) {
        const tr = /translate\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(lblG.getAttribute("transform") || "");
        if (tr) lblG.setAttribute("transform", `translate(${(parseFloat(tr[1]) - delta / 2).toFixed(2)}, ${tr[2]})`);
      }
      const nodeG = fo.closest("g.node");
      if (nodeG) {
        const rect = nodeG.querySelector(":scope > rect.basic, :scope > rect");
        if (rect) {
          const rx = parseFloat(rect.getAttribute("x") || "0");
          const rw = parseFloat(rect.getAttribute("width") || "0");
          if (rw > 0 && targetW + 20 > rw) {
            const grow = targetW + 24 - rw;
            rect.setAttribute("x", (rx - grow / 2).toFixed(2));
            rect.setAttribute("width", (rw + grow).toFixed(2));
            adjusted = true;
          }
        }
      }
    }
    if (sH > foH + 1) {
      fo.setAttribute("height", String(sH + 4));
    }
  }
  if (adjusted) {
    try {
      const bb = svgEl.getBBox();
      if (bb.width > 0 && bb.height > 0) {
        const pad = 12;
        svgEl.setAttribute("viewBox", `${(bb.x - pad).toFixed(1)} ${(bb.y - pad).toFixed(1)} ${(bb.width + pad * 2).toFixed(1)} ${(bb.height + pad * 2).toFixed(1)}`);
      }
    } catch {}
  }
}

// Elevate flowchart subgraph titles into Floating Pill badges straddling each cluster's top border.
// Each pill goes into a <g class="kit-cluster-pills"> right AFTER <g class="edgePaths"> of the g.root that holds
// its cluster, so edges pass cleanly underneath while edge labels and nodes remain above. Mermaid draws a subgraph
// linked as a whole (T1 --> T2) as a nested g.root inside the outer root's nodes, so its cluster box paints after
// the outer root's layers: a pill in the outer root would sit under the box.
function styleSubgraphPills(svgEl, cfg) {
  if (!svgEl || typeof svgEl.querySelectorAll !== "function" || cfg.look === "handDrawn") return;

  const edgePaths = svgEl.querySelector("g.edgePaths");
  const clustersGroup = svgEl.querySelector("g.clusters");
  const pillsHost = (edgePaths && edgePaths.parentNode) || (clustersGroup && clustersGroup.parentNode) || svgEl.querySelector("g.root") || svgEl;

  const clusters = [];
  for (const g of svgEl.querySelectorAll("g.cluster")) {
    const rect = g.querySelector(":scope > rect");
    if (!rect) continue;
    const x = parseFloat(rect.getAttribute("x") || "0");
    const y = parseFloat(rect.getAttribute("y") || "0");
    const w = parseFloat(rect.getAttribute("width") || "0");
    const h = parseFloat(rect.getAttribute("height") || "0");
    if (!(w > 0 && h > 0)) continue;
    const { x: tx, y: ty } = cumulativeTranslate(g, pillsHost);
    const host = g.closest("g.root") || pillsHost;
    const { x: lx, y: ly } = cumulativeTranslate(g, host);
    clusters.push({
      g, rect, tx, ty, host, lx, ly,
      x, y, w, h,
      rootX: tx + x, rootY: ty + y, rootX2: tx + x + w, rootY2: ty + y + h,
    });
  }
  if (!clusters.length) return;

  const palette = cfg.cluster || {
    surface: cfg.dark ? "#141922" : "#f8fafc",
    opacity: "0.72",
    border: cfg.dark ? "#334155" : "#cbd5e1",
    pillBg: cfg.dark ? "#1b2230" : "#ffffff",
    pillBorder: cfg.dark ? "#3b4758" : "#cbd5e1",
    pillText: cfg.dark ? "#f1f5f9" : "#1e293b",
    radius: 12,
  };
  const pillShadow = cfg.dark
    ? "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35))"
    : "drop-shadow(0 1px 2px rgba(15, 23, 42, 0.08))";

  const nodeBoxes = [];
  for (const n of svgEl.querySelectorAll("g.node")) {
    try {
      const b = n.getBBox();
      if (!(b.width > 0 && b.height > 0)) continue;
      const { x: tx, y: ty } = cumulativeTranslate(n, pillsHost);
      const x1 = tx + b.x, y1 = ty + b.y, x2 = x1 + b.width, y2 = y1 + b.height;
      nodeBoxes.push({ x1, y1, x2, y2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 });
    } catch {}
  }

  const layers = new Map();
  const layerFor = (host) => {
    if (layers.has(host)) return layers.get(host);
    const layer = mkSvg("g", { class: "kit-cluster-pills" });
    const after = host.querySelector(":scope > g.edgePaths") || host.querySelector(":scope > g.clusters");
    if (after) host.insertBefore(layer, after.nextSibling);
    else host.appendChild(layer);
    layers.set(host, layer);
    return layer;
  };

  const bounds = [];

  for (const c of clusters) {
    const { g, rect } = c;
    let { x, y, w, h } = c;
    const lblG = g.querySelector(":scope > g.cluster-label");
    const fo = lblG?.querySelector("foreignObject");
    const div = fo?.firstElementChild;
    const hasTitle = Boolean(lblG && fo && div && (div.textContent || "").trim());

    let pillW = 0, pillH = 0, textW = 0, textH = 0;

    if (hasTitle) {
      const maxTextW = w >= 188 ? Math.floor(w - 48) : Math.max(80, Math.floor(w - 36));
      fo.setAttribute("width", String(maxTextW));
      fo.setAttribute("height", "200");
      div.style.setProperty("display", "block", "important");
      div.style.setProperty("white-space", "normal", "important");
      div.style.setProperty("max-width", `${maxTextW}px`, "important");
      div.style.setProperty("width", "max-content", "important");
      div.style.setProperty("text-align", "left", "important");
      div.style.setProperty("line-height", "1.32", "important");
      div.style.setProperty("margin", "0", "important");
      div.style.setProperty("padding", "0", "important");
      const span = div.querySelector(".nodeLabel") || div;
      span.style.setProperty("font-weight", "600", "important");
      span.style.setProperty("font-size", "11.5px", "important");
      span.style.setProperty("letter-spacing", "-0.005em", "important");
      span.style.setProperty("color", palette.pillText, "important");
      const p = div.querySelector("p");
      if (p) p.style.setProperty("margin", "0", "important");

      textW = Math.ceil(Math.max(div.offsetWidth || 0, div.scrollWidth || 0));
      textH = Math.ceil(Math.max(div.offsetHeight || 0, div.scrollHeight || 0));
      const foW = textW + 2;
      const foH = textH + 2;
      fo.setAttribute("width", String(foW));
      fo.setAttribute("height", String(foH));

      const maxPillW = Math.max(foW + 12, w - 24);
      pillW = Math.min(maxPillW, textW + 22);
      pillH = textH + 10;

      const insideNodes = nodeBoxes.filter(
        (n) => n.cx >= c.rootX && n.cx <= c.rootX2 && n.cy >= c.rootY && n.cy <= c.rootY2,
      );
      const minNodeY = insideNodes.length ? Math.min(...insideNodes.map((n) => n.y1)) : c.rootY + 48;
      const curClearance = minNodeY - (c.rootY + pillH / 2);
      if (curClearance < 16) {
        const wantShift = 16 - curClearance;
        const aboveClusters = clusters.filter(
          (o) => o !== c && o.rootY2 <= c.rootY + 1 && o.rootX < c.rootX2 && o.rootX2 > c.rootX,
        );
        const maxAboveY2 = aboveClusters.length ? Math.max(...aboveClusters.map((o) => o.rootY2)) : -Infinity;
        const minAboveGap = Math.max(14, pillH / 2 + 6);
        const maxShift = Number.isFinite(maxAboveY2) ? Math.max(0, (c.rootY - maxAboveY2) - minAboveGap) : wantShift;
        const shift = Math.min(wantShift, maxShift);
        if (shift > 0) {
          y -= shift;
          h += shift;
          c.rootY -= shift;
        }
      }
    }

    rect.setAttribute("x", x.toFixed(2));
    rect.setAttribute("y", y.toFixed(2));
    rect.setAttribute("width", w.toFixed(2));
    rect.setAttribute("height", h.toFixed(2));
    rect.setAttribute("rx", String(palette.radius));
    rect.setAttribute("ry", String(palette.radius));
    rect.style.setProperty("fill", palette.surface, "important");
    rect.style.setProperty("fill-opacity", palette.opacity, "important");
    rect.style.setProperty("stroke", palette.border, "important");
    rect.style.setProperty("stroke-width", "1px", "important");
    rect.style.setProperty("stroke-dasharray", "none", "important");
    rect.style.setProperty("filter", "none", "important");

    bounds.push({ x1: c.rootX, y1: c.rootY, x2: c.rootX2, y2: c.rootY + h });

    if (hasTitle) {
      const pillX = x + 14;
      const pillY = y - pillH / 2;
      const pillR = Math.min(pillH / 2, 13);

      const wrapperAttrs = c.lx || c.ly
        ? { class: "kit-cluster-pill", transform: `translate(${c.lx.toFixed(2)}, ${c.ly.toFixed(2)})` }
        : { class: "kit-cluster-pill" };
      const wrapper = mkSvg("g", wrapperAttrs);
      const pillBg = mkSvg(
        "rect",
        {
          x: pillX.toFixed(2),
          y: pillY.toFixed(2),
          width: pillW.toFixed(2),
          height: pillH.toFixed(2),
          rx: pillR.toFixed(2),
          ry: pillR.toFixed(2),
          class: "kit-cluster-pill-bg",
        },
        {
          fill: palette.pillBg,
          "fill-opacity": "1",
          stroke: palette.pillBorder,
          "stroke-width": "1px",
          "stroke-dasharray": "none",
          filter: pillShadow,
        },
      );
      lblG.setAttribute(
        "transform",
        `translate(${(pillX + (pillW - textW) / 2).toFixed(2)}, ${(pillY + (pillH - textH) / 2).toFixed(2)})`,
      );
      wrapper.appendChild(pillBg);
      wrapper.appendChild(lblG);
      layerFor(c.host).appendChild(wrapper);

      bounds.push({
        x1: c.tx + pillX,
        y1: c.ty + pillY,
        x2: c.tx + pillX + pillW,
        y2: c.ty + pillY + pillH,
      });
    }
  }


  const vbAttr = svgEl.getAttribute("viewBox");
  if (vbAttr && bounds.length) {
    const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      const hostOff = cumulativeTranslate(pillsHost, svgEl);
      let [vx, vy, vw, vh] = parts;
      let vx2 = vx + vw, vy2 = vy + vh;
      const origVx = vx, origVy = vy, origVx2 = vx2, origVy2 = vy2;
      for (const b of bounds) {
        vx = Math.min(vx, hostOff.x + b.x1 - 8);
        vy = Math.min(vy, hostOff.y + b.y1 - 8);
        vx2 = Math.max(vx2, hostOff.x + b.x2 + 8);
        vy2 = Math.max(vy2, hostOff.y + b.y2 + 8);
      }
      if (vx !== origVx || vy !== origVy || vx2 !== origVx2 || vy2 !== origVy2) {
        svgEl.setAttribute("viewBox", `${vx.toFixed(1)} ${vy.toFixed(1)} ${(vx2 - vx).toFixed(1)} ${(vy2 - vy).toFixed(1)}`);
      }
    }
  }
}

function triggerDownload(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function safeName(name, ext) {
  return (String(name || "diagram").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "diagram") + "." + ext;
}

function exportSvg(svgEl, bg, name) {
  const clone = svgEl.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  let out = new XMLSerializer().serializeToString(clone);
  if (bg && !/<rect[^>]*width="100%"[^>]*height="100%"/.test(out)) {
    out = out.replace(/(<svg\b[^>]*>)/, `$1<rect width="100%" height="100%" fill="${bg}"/>`);
  }
  triggerDownload(new Blob([out], { type: "image/svg+xml" }), safeName(name, "svg"));
}

async function exportPng(svgEl, bg, name) {
  const size = svgDimensions(svgEl.outerHTML);
  const scale = Math.min(2, Math.max(1, 2400 / Math.max(size.width, size.height, 1)));
  const clone = svgEl.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(size.width));
  clone.setAttribute("height", String(size.height));
  const dataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const img = new Image();
  img.decoding = "sync";
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(size.width * scale);
  canvas.height = Math.ceil(size.height * scale);
  const ctx = canvas.getContext("2d");
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, size.width, size.height);
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (blob) triggerDownload(blob, safeName(name, "png"));
}

// Mermaid sequenceDiagram with mirrorActors:false leaves placeholder y2="2000" on actor lifelines,
// relying on viewBox clipping. Trim those placeholder tails to ~24px past the lowest real content
// before fitViewBoxToBBox runs so getBBox() never inflates viewBox height to 2000+.
const LIFELINE_SKIP_TAGS = new Set([
  "defs", "style", "marker", "clippath", "mask", "pattern", "symbol",
  "g", "svg", "title", "desc", "metadata", "tspan",
]);

function trimSequenceLifelines(svgEl) {
  if (!svgEl || typeof svgEl.querySelectorAll !== "function") return;
  const lifelines = svgEl.querySelectorAll("line.actor-line");
  if (!lifelines.length) return;

  const vbAttr = svgEl.getAttribute("viewBox");
  const vb = vbAttr ? vbAttr.trim().split(/[\s,]+/).map(Number) : [];
  const origBottom = vb.length === 4 && vb.every(Number.isFinite) ? vb[1] + vb[3] : NaN;

  let invSvgCtm = null;
  try {
    const svgCtm = typeof svgEl.getScreenCTM === "function" ? svgEl.getScreenCTM() : null;
    if (svgCtm) invSvgCtm = svgCtm.inverse();
  } catch {}

  let maxContentY = -Infinity;
  for (const el of svgEl.querySelectorAll("*")) {
    const tag = el.tagName ? el.tagName.toLowerCase() : "";
    if (LIFELINE_SKIP_TAGS.has(tag)) continue;
    if (tag === "line" && el.classList.contains("actor-line")) continue;
    if (el.closest("defs, marker, style, clipPath, mask, pattern, symbol")) continue;
    if (typeof el.getBBox !== "function") continue;
    try {
      const b = el.getBBox();
      if (!(b.width > 0 || b.height > 0)) continue;
      let bottom = b.y + b.height;
      const ctm = invSvgCtm && typeof el.getScreenCTM === "function" ? el.getScreenCTM() : null;
      if (ctm) {
        const m = invSvgCtm.multiply(ctm);
        bottom = Math.max(
          m.b * b.x + m.d * b.y + m.f,
          m.b * (b.x + b.width) + m.d * b.y + m.f,
          m.b * b.x + m.d * (b.y + b.height) + m.f,
          m.b * (b.x + b.width) + m.d * (b.y + b.height) + m.f,
        );
      }
      if (Number.isFinite(bottom) && bottom > maxContentY) maxContentY = bottom;
    } catch {}
  }

  const targetY2 = Number.isFinite(maxContentY)
    ? maxContentY + 24
    : (Number.isFinite(origBottom) ? origBottom - 8 : NaN);
  if (!Number.isFinite(targetY2)) return;

  for (const line of lifelines) {
    const curY2 = parseFloat(line.getAttribute("y2") || "");
    if (!Number.isFinite(curY2) || curY2 <= targetY2) continue;
    const y1 = parseFloat(line.getAttribute("y1") || "0");
    const nextY2 = Math.max(Number.isFinite(y1) ? y1 : 0, targetY2);
    line.setAttribute("y2", nextY2.toFixed(1));
  }
}

// Live DOM safety net: expand viewBox to enclose the actual SVG bounding box (nodes, edges, clusters,
// floating pills and markers) so nothing clips along the bottom or edges when fitted into the stage.
function fitViewBoxToBBox(svgEl) {
  if (!svgEl || typeof svgEl.getBBox !== "function") return;
  try {
    const bb = svgEl.getBBox();
    if (!(bb.width > 0 && bb.height > 0)) return;
    const vbAttr = svgEl.getAttribute("viewBox");
    const parts = vbAttr ? vbAttr.trim().split(/[\s,]+/).map(Number) : [];
    const pad = 8;
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      let [vx, vy, vw, vh] = parts;
      let vx2 = vx + vw, vy2 = vy + vh;
      const origVx = vx, origVy = vy, origVx2 = vx2, origVy2 = vy2;
      vx = Math.min(vx, bb.x - pad);
      vy = Math.min(vy, bb.y - pad);
      vx2 = Math.max(vx2, bb.x + bb.width + pad);
      vy2 = Math.max(vy2, bb.y + bb.height + pad);
      if (vx !== origVx || vy !== origVy || vx2 !== origVx2 || vy2 !== origVy2) {
        svgEl.setAttribute("viewBox", `${vx.toFixed(1)} ${vy.toFixed(1)} ${(vx2 - vx).toFixed(1)} ${(vy2 - vy).toFixed(1)}`);
      }
    }
  } catch {}
}

function mountCanvas(root, svgText, cfg, opts = {}, legendRoles = [], layoutMeta = {}) {
  root.classList.add("vnm-root");
  if (layoutMeta.layout) root.dataset.layoutResolved = layoutMeta.layout;
  else delete root.dataset.layoutResolved;
  if (layoutMeta.autoLayout) root.dataset.layoutAuto = "true";
  else delete root.dataset.layoutAuto;
  if (getComputedStyle(root).position === "static") root.style.position = "relative";

  const viewport = document.createElement("div");
  viewport.className = "vnm-viewport";
  const bgGrid = cfg.blueprintGrid
    ? "background-image:linear-gradient(rgba(56,189,248,0.06) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,0.06) 1px,transparent 1px);background-size:24px 24px;"
    : "";
  viewport.setAttribute(
    "style",
    `position:absolute;inset:0;overflow:hidden;background-color:${cfg.bg};${bgGrid}cursor:grab;touch-action:none;user-select:none;font-family:${cfg.fontFamily};--vnm-surface:${cfg.surface};--vnm-surface-stroke:${cfg.surfaceStroke};--vnm-text:${cfg.textColor};--vnm-edge:${cfg.edgeColor};`,
  );
  root.appendChild(viewport);

  const world = document.createElement("div");
  world.className = "vnm-world";
  world.setAttribute("style", "position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;");
  world.innerHTML = svgText;
  viewport.appendChild(world);

  const innerSvg = world.querySelector("svg");
  if (innerSvg) {
    innerSvg.style.maxWidth = "none";
    innerSvg.style.display = "block";
    const willStylePills = cfg.look !== "handDrawn" && Boolean(innerSvg.querySelector("g.cluster > rect"));
    fixForeignObjects(innerSvg, willStylePills);
    if (willStylePills) styleSubgraphPills(innerSvg, cfg);
    trimSequenceLifelines(innerSvg);
    fitViewBoxToBBox(innerSvg);
  }
  const size = svgDimensions(innerSvg ? innerSvg.outerHTML : svgText);
  const contentW = Math.max(1, size.width);
  const contentH = Math.max(1, size.height);
  if (innerSvg) {
    innerSvg.setAttribute("width", String(contentW));
    innerSvg.setAttribute("height", String(contentH));
  }

  const pad = Number.isFinite(opts.fitPadding) ? opts.fitPadding : 28;
  const topBarPad = 50;
  const hasLegend = Array.isArray(legendRoles) && legendRoles.length >= 2;
  const botPad = 24;
  let tx = 0, ty = 0, scale = 1, mode = "none", startX = 0, startY = 0, startTx = 0, startTy = 0;

  const clampScale = (v) => Math.max(0.15, Math.min(4, v));
  const isMax = () => Boolean(root.closest(".kit-dg-max"));
  let legend = null;
  const syncLegendVisibility = () => {
    if (!legend) return;
    const vw = viewport.clientWidth || root.clientWidth || 0;
    legend.style.display = vw >= 740 || isMax() ? "inline-flex" : "none";
  };
  const readout = document.createElement("span");
  readout.className = "vnm-zoom-pct";
  readout.setAttribute("style", "display:inline-flex;align-items:center;flex:none;height:28px;padding:0 7px;border:1px solid var(--vnm-surface-stroke);border-radius:6px;background:var(--vnm-surface);color:var(--vnm-text);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;opacity:.85;");

  const applyTransform = () => {
    world.style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
    readout.textContent = `${Math.round(scale * 100)}%`;
  };

  // Fit-to-width + auto-height on desktop inline; fit-all inside fullscreen or narrow phones.
  // When a tall diagram hits the desktop stage cap (1560 px), scale down just enough to keep the
  // entire diagram inside the stage without bottom clipping.
  const fitWidth = () => {
    syncLegendVisibility();
    const vw = viewport.clientWidth || root.clientWidth || 800;
    const mobile = window.innerWidth <= 640;
    const full = isMax();
    if (full) return fitAll();
    const s = clampScale(Math.min(1, (vw - pad * 2) / contentW));
    if (!mobile) {
      const desired = Math.min(1560, Math.max(280, Math.ceil(contentH * s + topBarPad + botPad)));
      root.style.setProperty("--dg-h", desired + "px");
    }
    const vh = viewport.clientHeight || root.clientHeight || 400;
    const availH = Math.max(120, vh - topBarPad - botPad);
    scale = mobile
      ? clampScale(Math.min(1, (vw - 16) / contentW, (vh - topBarPad - 16) / contentH))
      : (contentH * s > availH ? clampScale(Math.min(s, availH / contentH)) : s);
    tx = (vw - contentW * scale) / 2;
    ty = topBarPad + Math.max(0, (availH - contentH * scale) / 2);
    applyTransform();
  };

  const fitAll = () => {
    syncLegendVisibility();
    const vw = viewport.clientWidth || 800;
    const vh = viewport.clientHeight || 400;
    scale = clampScale(Math.min(1, (vw - pad * 2) / contentW, (vh - topBarPad - botPad) / contentH));
    tx = (vw - contentW * scale) / 2;
    ty = topBarPad + (vh - topBarPad - botPad - contentH * scale) / 2;
    applyTransform();
  };

  const zoom100 = () => {
    const vw = viewport.clientWidth || 800;
    scale = 1;
    tx = Math.min(pad, (vw - contentW) / 2);
    ty = topBarPad;
    applyTransform();
  };

  const zoomAt = (cx, cy, next) => {
    const wx = (cx - tx) / scale;
    const wy = (cy - ty) / scale;
    scale = clampScale(next);
    tx = cx - wx * scale;
    ty = cy - wy * scale;
    applyTransform();
  };
  const zoomBy = (factor) => zoomAt((viewport.clientWidth || 800) / 2, (viewport.clientHeight || 400) / 2, scale * factor);

  const toolbar = document.createElement("div");
  toolbar.className = "vnm-toolbar";
  toolbar.setAttribute("style", "position:absolute;left:12px;top:12px;display:flex;align-items:center;gap:6px;max-width:calc(100% - 96px);");
  const mkBtn = (label, title, on, extraCls = "", wide = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.title = title;
    if (extraCls) btn.className = extraCls;
    btn.setAttribute(
      "style",
      `${wide ? "padding:0 9px;" : "width:28px;"}flex:none;height:28px;border:1px solid var(--vnm-surface-stroke);border-radius:6px;background:var(--vnm-surface);color:var(--vnm-text);cursor:pointer;font-size:${wide ? "12px;font-weight:600" : "15px"};line-height:1;`,
    );
    btn.addEventListener("click", (ev) => { ev.stopPropagation(); on(); });
    toolbar.appendChild(btn);
  };
  mkBtn("\u2922", "Fit to width", fitWidth);
  mkBtn("100%", "Actual size (100%)", zoom100, "vnm-export-btn", true);
  mkBtn("+", "Zoom in", () => zoomBy(1.25));
  mkBtn("\u2212", "Zoom out", () => zoomBy(1 / 1.25));
  toolbar.appendChild(readout);
  mkBtn("SVG", "Save as SVG", () => innerSvg && exportSvg(innerSvg, cfg.bg, opts.name), "vnm-export-btn", true);
  mkBtn("PNG", "Save as PNG", () => innerSvg && exportPng(innerSvg, cfg.bg, opts.name), "vnm-export-btn", true);

  if (hasLegend) {
    legend = document.createElement("div");
    legend.className = "vnm-role-legend";
    legend.setAttribute("aria-label", "Diagram role legend");
    legend.setAttribute(
      "style",
      "display:inline-flex;align-items:center;gap:10px;min-width:0;margin-left:6px;height:28px;box-sizing:border-box;padding:0 10px;border:1px solid var(--vnm-surface-stroke);border-radius:6px;background:color-mix(in srgb,var(--vnm-surface) 92%,transparent);backdrop-filter:blur(6px);color:var(--vnm-text);font-size:11px;font-weight:500;line-height:1;white-space:nowrap;overflow:hidden;pointer-events:none;",
    );
    for (const role of legendRoles) {
      const item = document.createElement("span");
      item.className = "vnm-role-item";
      item.dataset.role = role.id;
      item.setAttribute("style", "display:inline-flex;align-items:center;gap:5px;white-space:nowrap;");
      const swatch = document.createElement("span");
      swatch.className = "vnm-role-swatch";
      swatch.setAttribute(
        "style",
        `display:inline-block;width:8px;height:8px;border-radius:3px;background:${role.fill};border:1.5px solid ${role.stroke};flex:none;`,
      );
      item.appendChild(swatch);
      item.appendChild(document.createTextNode(role.label));
      legend.appendChild(item);
    }
    toolbar.appendChild(legend);
  }
  viewport.appendChild(toolbar);

  const activePointers = new Map();
  let pinchDist = 0, pinchScale = 1, pinchWx = 0, pinchWy = 0, pinchViaTouch = false;
  let gestureScale = 1, gestureWx = 0, gestureWy = 0;

  const beginPinch = (x1, y1, x2, y2) => {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 4) return;
    const rect = viewport.getBoundingClientRect();
    const mx = (x1 + x2) / 2 - rect.left;
    const my = (y1 + y2) / 2 - rect.top;
    mode = "pinch";
    pinchDist = dist;
    pinchScale = scale;
    pinchWx = (mx - tx) / scale;
    pinchWy = (my - ty) / scale;
    viewport.style.cursor = "grab";
  };

  const updatePinch = (x1, y1, x2, y2) => {
    if (mode !== "pinch" || pinchDist < 4) return;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    if (dist < 4) return;
    const rect = viewport.getBoundingClientRect();
    const mx = (x1 + x2) / 2 - rect.left;
    const my = (y1 + y2) / 2 - rect.top;
    scale = clampScale(pinchScale * (dist / pinchDist));
    tx = mx - pinchWx * scale;
    ty = my - pinchWy * scale;
    applyTransform();
  };

  const onDown = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest(".vnm-toolbar")) return;
    if (ev.pointerType === "touch") {
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (activePointers.size >= 2) {
        if (!pinchViaTouch) {
          const [a, b] = [...activePointers.values()];
          beginPinch(a.x, a.y, b.x, b.y);
        }
        return;
      }
    }
    mode = "pan"; startX = ev.clientX; startY = ev.clientY; startTx = tx; startTy = ty;
    viewport.style.cursor = "grabbing";
    try { viewport.setPointerCapture(ev.pointerId); } catch {}
  };
  const onMove = (ev) => {
    if (ev.pointerType === "touch" && activePointers.has(ev.pointerId)) {
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (activePointers.size >= 2) {
        if (!pinchViaTouch) {
          const [a, b] = [...activePointers.values()];
          if (mode !== "pinch") beginPinch(a.x, a.y, b.x, b.y);
          else updatePinch(a.x, a.y, b.x, b.y);
        }
        return;
      }
    }
    if (mode !== "pan") return;
    tx = startTx + (ev.clientX - startX);
    ty = startTy + (ev.clientY - startY);
    applyTransform();
  };
  const onUp = (ev) => {
    if (ev.pointerType === "touch") {
      activePointers.delete(ev.pointerId);
      if (activePointers.size < 2 && mode === "pinch" && !pinchViaTouch) {
        pinchDist = 0;
        mode = "none";
        return;
      }
    }
    if (mode !== "pan") return;
    viewport.style.cursor = "grab";
    try { viewport.releasePointerCapture(ev.pointerId); } catch {}
    mode = "none";
  };

  const onTouchStart = (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest(".vnm-toolbar")) return;
    if (ev.touches.length >= 2) {
      ev.preventDefault();
      pinchViaTouch = true;
      const [a, b] = [ev.touches[0], ev.touches[1]];
      beginPinch(a.clientX, a.clientY, b.clientX, b.clientY);
    }
  };
  const onTouchMove = (ev) => {
    if (ev.touches.length >= 2) {
      ev.preventDefault();
      pinchViaTouch = true;
      const [a, b] = [ev.touches[0], ev.touches[1]];
      if (mode !== "pinch") beginPinch(a.clientX, a.clientY, b.clientX, b.clientY);
      else updatePinch(a.clientX, a.clientY, b.clientX, b.clientY);
    }
  };
  const onTouchEnd = (ev) => {
    if (ev.touches.length < 2 && pinchViaTouch) {
      pinchViaTouch = false;
      pinchDist = 0;
      mode = "none";
    }
  };

  const onGestureStart = (ev) => {
    ev.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const cx = (Number.isFinite(ev.clientX) ? ev.clientX : rect.left + rect.width / 2) - rect.left;
    const cy = (Number.isFinite(ev.clientY) ? ev.clientY : rect.top + rect.height / 2) - rect.top;
    gestureScale = scale;
    gestureWx = (cx - tx) / scale;
    gestureWy = (cy - ty) / scale;
  };
  const onGestureChange = (ev) => {
    ev.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const cx = (Number.isFinite(ev.clientX) ? ev.clientX : rect.left + rect.width / 2) - rect.left;
    const cy = (Number.isFinite(ev.clientY) ? ev.clientY : rect.top + rect.height / 2) - rect.top;
    scale = clampScale(gestureScale * (ev.scale || 1));
    tx = cx - gestureWx * scale;
    ty = cy - gestureWy * scale;
    applyTransform();
  };

  const onWheel = (ev) => {
    ev.preventDefault();
    const rect = viewport.getBoundingClientRect();
    const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 100 : ev.deltaY;
    const factor = (ev.ctrlKey || ev.metaKey) && Math.abs(dy) < 40
      ? Math.exp(-dy * 0.01)
      : (dy < 0 ? 1.14 : 1 / 1.14);
    zoomAt(ev.clientX - rect.left, ev.clientY - rect.top, scale * factor);
  };
  viewport.addEventListener("pointerdown", onDown);
  viewport.addEventListener("pointermove", onMove);
  viewport.addEventListener("pointerup", onUp);
  viewport.addEventListener("pointercancel", onUp);
  viewport.addEventListener("touchstart", onTouchStart, { passive: false });
  viewport.addEventListener("touchmove", onTouchMove, { passive: false });
  viewport.addEventListener("touchend", onTouchEnd);
  viewport.addEventListener("touchcancel", onTouchEnd);
  viewport.addEventListener("gesturestart", onGestureStart, { passive: false });
  viewport.addEventListener("gesturechange", onGestureChange, { passive: false });
  viewport.addEventListener("wheel", onWheel, { passive: false });

  let lastW = viewport.clientWidth;
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => {
      const w = viewport.clientWidth;
      if (w > 0 && Math.abs(w - lastW) > 12) {
        lastW = w;
        fitWidth();
      }
    });
    ro.observe(viewport);
  }

  fitWidth();
  requestAnimationFrame(fitWidth);

  return {
    width: contentW,
    height: contentH,
    fit: fitWidth,
    fitAll,
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(1 / 1.25),
    resetLayout: fitWidth,
    svg: () => (innerSvg ? new XMLSerializer().serializeToString(innerSvg) : svgText),
    destroy() {
      if (ro) { try { ro.disconnect(); } catch {} ro = null; }
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", onUp);
      viewport.removeEventListener("pointercancel", onUp);
      viewport.removeEventListener("touchstart", onTouchStart);
      viewport.removeEventListener("touchmove", onTouchMove);
      viewport.removeEventListener("touchend", onTouchEnd);
      viewport.removeEventListener("touchcancel", onTouchEnd);
      viewport.removeEventListener("gesturestart", onGestureStart);
      viewport.removeEventListener("gesturechange", onGestureChange);
      viewport.removeEventListener("wheel", onWheel);
      viewport.remove();
    },
  };
}

function prepareSource(source, cfg, opts) {
  let text = String(source || "");
  if (isFlowchart(text)) {
    text = normalizeFlowchartNewlines(text);
    text = injectSemanticRoles(text, cfg.preset, cfg.dark, opts.vars || {});
  }
  return text;
}

export function parse(source) {
  return serial(async () => {
    const raw = String(source || "");
    const text = isFlowchart(raw) ? normalizeFlowchartNewlines(raw) : raw;
    try {
      const r = await mermaid.parse(text);
      return { type: (r && r.diagramType) || (isFlowchart(raw) ? "flowchart" : "mermaid") };
    } catch (e) {
      throw failure(e);
    }
  });
}

async function renderWithEngine(source, opts, useElk) {
  if (useElk) await ensureElk();
  const id = ++seq;
  const cfg = buildConfig(opts, useElk);
  const legendRoles = usedLegendRoles(source, cfg.preset, cfg.dark, opts.vars || {});
  const text = prepareSource(source, cfg, opts);
  mermaid.initialize(cfg.mermaidConfig);
  const mmdId = "kit-mmd-" + id;
  try {
    const res = await mermaid.render(mmdId, text);
    return {
      svg: res.svg,
      type: res.diagramType || (isFlowchart(source) ? "flowchart" : "mermaid"),
      cfg,
      legendRoles,
      layout: useElk ? "elk" : "dagre",
      autoLayout: false,
    };
  } catch (e) {
    if (typeof document !== "undefined") document.getElementById("d" + mmdId)?.remove();
    throw failure(e);
  }
}

async function renderSvgCore(source, opts = {}) {
  const explicit = explicitLayout(source, opts);
  if (explicit === "elk") return renderWithEngine(source, opts, true);
  const first = await renderWithEngine(source, opts, false);
  // Auto-ELK fallback: when a vertical (TB/TD) multi-subgraph flowchart blows up horizontally under
  // Dagre (e.g. rank collision placing subgraphs side-by-side in a wide staircase), lazily re-render
  // with ELK and adopt it whenever it meaningfully narrows the layout. Explicit data-layout="dagre" opts out.
  if (explicit === null && isVerticalMultiSubgraphFlowchart(source)) {
    const dSize = svgDimensions(first.svg);
    if (dSize.width > 1400 && dSize.height > 0 && dSize.width / dSize.height > 1.85) {
      try {
        const elkRes = await renderWithEngine(source, opts, true);
        const eSize = svgDimensions(elkRes.svg);
        if (eSize.width > 0 && eSize.width < dSize.width * 0.85) {
          return { ...elkRes, autoLayout: true };
        }
      } catch {}
    }
  }
  return first;
}

export function render(source, opts = {}) {
  return serial(async () => {
    const { svg, type, layout, autoLayout } = await renderSvgCore(source, opts);
    return { svg, type, layout, autoLayout };
  });
}

export function mount(el, source, opts = {}) {
  return serial(async () => {
    el.innerHTML = "";
    try {
      const { svg, type, cfg, legendRoles, layout, autoLayout } = await renderSvgCore(source, opts);
      const canvas = mountCanvas(el, svg, cfg, opts, legendRoles, { layout, autoLayout });
      return {
        type,
        layout,
        autoLayout,
        interactive: true,
        ...canvas,
      };
    } catch (e) {
      el.innerHTML = "";
      throw failure(e);
    }
  });
}
