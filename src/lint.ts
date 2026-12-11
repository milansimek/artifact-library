import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';
import { ArtifactError, encodePath } from './shared.js';
import type { Previews } from './previews.js';
import type { Storage } from './storage.js';
import { shippedKit } from './seed.js';

/* Lint: render a published version in the server's headless browser (the one previews use) and report
   concrete problems an agent can fix without a browser of its own: layout, navigation, walls of text,
   chapters without anything visual, errors. One job at a time; a few may wait. */

export type Severity = 'error' | 'warning' | 'info';
export interface Finding { severity: Severity; check: string; message: string; where?: string; count?: number; width?: number }
export interface LintStats {
  words: number; chapters: number; paragraphs: number; longestParagraphWords: number; visuals: number;
  tables: number; images: number; diagrams: number; controls: number; navLinks: number;
}
export interface LintScreenshot { width: number; theme: 'light' | 'dark'; type: 'jpeg'; fullPage: boolean; height: number; section?: string; data: string }
export interface LintResult { slug: string; version: number; widths: number[]; findings: Finding[]; stats: LintStats; screenshots?: LintScreenshot[] }
export interface LintOptions { version?: number; widths?: number[]; screenshots?: boolean }

const DEFAULT_WIDTHS = [1440, 390];
const MAX_WAITING = 3;
const JOB_TIMEOUT = 90_000;
const SHOT_MAX_HEIGHT = 12_000;
const SECTION_MIN_DOC_HEIGHT = 1400;
const SECTION_MAX_HEIGHT = 1450;
const SECTION_SLICE_HEIGHT = 1100;
const MAX_SECTION_SHOTS = 12;

/** Runs inside the rendered page. Returns findings that depend on the content plus statistics. */
const contentChecks = () => {
  type F = { severity: 'error' | 'warning' | 'info'; check: string; message: string; where?: string; count?: number };
  const findings: F[] = [];
  const words = (text: string) => (text.trim().match(/\S+/g) || []).length;
  const shown = (el: Element) => {
    if (!el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };
  const snippet = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  const label = (el: Element) => {
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls;
  };
  const VISUAL = 'table, svg, img, picture, video, canvas, figure, pre, [data-flow], [data-chart], [data-diagram], .mermaid, .kit-diagram, [data-gallery], [data-diff], .kit-gallery, .kit-diff-set, .chart, .chart-card, .ba, .delta, .stats, .steps, .timeline, .flow, .cards, details, [role="radiogroup"], .grid, .cols-2, .cols-3, .cols-4, .auto-grid';
  const isVisual = (el: Element) => el.matches(VISUAL) || ((el.matches('ul, ol')) && el.querySelectorAll(':scope > li').length >= 3);
  // Text drawn inside an SVG (Mermaid puts node labels in <foreignObject><p>) or inside the interactive
  // diagram canvas (.vnm-root) is part of the drawing, not prose; an SVG/button inside a diagram is part of it.
  const drawn = (el: Element) => Boolean(el.parentElement?.closest('svg, .vnm-root'));
  const part = (el: Element) => Boolean(el.parentElement?.closest('svg, button, [data-diagram], .kit-diagram, .mermaid'));

  if (!document.title.trim()) findings.push({ severity: 'error', check: 'missing-title', message: 'The page has no <title>. Give it a name of a few words.' });
  if (!document.querySelector('meta[name="description"][content]')?.getAttribute('content')?.trim())
    findings.push({ severity: 'warning', check: 'missing-description', message: 'No <meta name="description">: add one sentence that says what the reader gets.' });

  // Chapters are the visible h2 headings; a deck shows one slide at a time, so hidden slides do not count.
  // A heading inside a section that sits inside another chapter (a question inside "Decisions") belongs to that
  // chapter, as does anything marked data-toc-skip: the global menu lists top-level chapters only.
  const chapterSel = 'section[id], [data-chapter][id]';
  const isChapterBox = (e: Element) => e.hasAttribute('data-chapter') || Array.from(e.querySelectorAll('h2')).some(x => x.closest(chapterSel) === e);
  const nestedHeading = (h: Element) => { const own = h.closest(chapterSel); const outer = own?.parentElement?.closest(chapterSel); return Boolean(outer && isChapterBox(outer)); };
  const chapters = Array.from(document.querySelectorAll('h2')).filter(shown).filter(h => !h.closest('[data-toc-skip]') && !nestedHeading(h));
  const anchorOf = (h: Element) => h.id || h.closest('section[id], article[id], div[id]')?.id || '';
  const navSelector = 'nav, [role="navigation"], .topnav, .side, .toc, [data-toc], header';
  const navs = Array.from(document.querySelectorAll(navSelector)).filter(shown);
  const navLinks = navs.flatMap(n => Array.from(n.querySelectorAll('a[href]')));
  const navTargets = new Set(navLinks.map(a => decodeURIComponent((a.getAttribute('href') || '').split('#')[1] || '')).filter(Boolean));
  const pageLinks = new Set(navLinks.map(a => (a.getAttribute('href') || '').split('#')[0]).filter(h => h && !/^(https?:)?\/\//.test(h) && !h.startsWith('/')));
  const scriptNav = navs.some(n => n.querySelectorAll('button, [role="tab"]').length >= 3); // chapter buttons that scroll by script
  const targetElements = Array.from(navTargets).map(id => document.getElementById(id)).filter((e): e is HTMLElement => Boolean(e));
  // A chapter is linked when the navigation points at its heading, at an element around it, or into it.
  const linked = (h: Element, i: number) => {
    for (let e: Element | null = h; e && e !== document.body; e = e.parentElement) if (e.id && navTargets.has(e.id)) return true;
    const range = document.createRange(); range.setStartBefore(h);
    const next = chapters[i + 1]; if (next) range.setEndBefore(next); else range.setEndAfter(document.body.lastChild || document.body);
    return targetElements.some(t => range.intersectsNode(t));
  };
  if (chapters.length >= 3) {
    const covered = chapters.filter(linked).length;
    if (covered / chapters.length < 0.5) {
      if ((pageLinks.size >= 2 || scriptNav) && chapters.length < 5) { /* page menu or script-driven chapter nav: fine for a short page */ }
      else if (pageLinks.size >= 2 || scriptNav) findings.push({ severity: 'warning', check: 'chapters-not-in-nav', message: `${chapters.length} chapters on this page but the menu only links pages: add the chapters to a side nav or table of contents.`, count: chapters.length - covered });
      else findings.push({ severity: 'error', check: 'no-global-nav', message: `${chapters.length} chapters but no navigation to them (${covered} linked): add a sticky top bar or side nav with a link to every chapter.`, count: chapters.length - covered });
    } else {
      // The chapter menu must stay reachable while reading: some link to a chapter sits in a sticky or fixed bar.
      const pinned = (e: Element | null) => { for (; e && e !== document.documentElement; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'sticky' || p === 'fixed') return true; } return false; };
      // Which chapter a link points at: the heading itself, an element around it, or one inside its section.
      const chapterOf = (a: Element) => { const id = decodeURIComponent((a.getAttribute('href') || '').split('#')[1] || ''); const t = id && document.getElementById(id); if (!t) return -1;
        return chapters.findIndex((h) => t === h || t.contains(h) || h.contains(t) || (t.closest('section, article') !== null && t.closest('section, article') === h.closest('section, article'))); };
      const chapterLinks = navLinks.filter(a => chapterOf(a) >= 0);
      // A sticky link covers its chapter and every chapter inside the element it points to (a "Decisions" link covers each decision).
      const coverage = (links: Element[]) => { const set = new Set<number>(); for (const a of links) {
        const id = decodeURIComponent((a.getAttribute('href') || '').split('#')[1] || ''); const t = document.getElementById(id);
        chapters.forEach((h, i) => { if (t && (t === h || t.contains(h) || h.contains(t) || i === chapterOf(a))) set.add(i); }); } return set.size; };
      const pinnedCount = coverage(chapterLinks.filter(pinned)), loose = coverage(chapterLinks.filter(a => !pinned(a)));
      if (pinnedCount / chapters.length < 0.75 && pinnedCount > 0 && loose <= pinnedCount)
        findings.push({ severity: 'warning', check: 'chapters-not-in-nav', message: `The sticky menu links ${pinnedCount} of ${chapters.length} chapters: link the rest too, or group them under a linked section.`, count: chapters.length - pinnedCount });
      else if (chapterLinks.length && pinnedCount / chapters.length < 0.75) findings.push({ severity: 'error', check: 'nav-not-sticky', message: 'The chapter menu scrolls away with the page: put it in the sticky top bar (header.topbar > nav.topnav[data-toc]) or a sticky side nav (nav.side[data-toc]), not in the page body.', where: snippet(chapterLinks[0].closest('nav, [data-toc], .topnav, .side, .toc') || chapterLinks[0]) });
    }
  }
  const unlinkable = chapters.filter(h => !anchorOf(h));
  if (unlinkable.length) findings.push({ severity: 'warning', check: 'heading-without-id', message: 'Chapter headings without an id (or a section with an id) cannot be linked or put in the navigation.', where: snippet(unlinkable[0]), count: unlinkable.length });

  const paragraphs = Array.from(document.querySelectorAll('p, li')).filter(shown).filter(p => !drawn(p));
  const walls = paragraphs.filter(p => !p.querySelector('p, li') && words(p.textContent || '') > 110);
  if (walls.length) findings.push({ severity: 'warning', check: 'wall-of-text', message: `Paragraph of ${words(walls[0].textContent || '')} words: split it, or turn it into a list, table or diagram (aim for at most ~80 words).`, where: snippet(walls[0]), count: walls.length });

  // A long chapter needs something to look at: a table, diagram, chart, list, code or figure.
  const bare: string[] = [];
  chapters.forEach((h, i) => {
    const range = document.createRange();
    range.setStartBefore(h);
    const next = chapters[i + 1];
    if (next) range.setEndBefore(next); else range.setEndAfter(document.querySelector('main') || document.body.lastElementChild || document.body);
    const chapterWords = words(range.toString());
    if (chapterWords <= 300) return;
    const hasVisual = Array.from(document.querySelectorAll(VISUAL + ', ul, ol')).some(v => isVisual(v) && shown(v) && range.intersectsNode(v) && !v.closest('nav, .side, .topbar, header'));
    if (!hasVisual) bare.push(`${snippet(h)} (${chapterWords} words)`);
  });
  if (bare.length) findings.push({ severity: 'warning', check: 'chapter-without-visual', message: 'Long chapter with only text: show it as a table, diagram, chart, steps or a list.', where: bare[0], count: bare.length });

  // Runs of plain paragraphs with no heading, list or visual in between.
  const blocks = Array.from(document.querySelectorAll('p, h1, h2, h3, h4, ul, ol, table, figure, pre, svg, img, .chart-card, .callout, details, .card, .panel')).filter(shown).filter(b => !b.closest('nav, .side, .topbar') && !drawn(b));
  let run = 0, start: Element | undefined, longestRun = 0, longestStart: Element | undefined;
  for (const block of blocks) {
    if (block.matches('p') && !block.closest('li, td, .callout, .card, .panel, .kit-q')) { if (!run) start = block; run++; if (run > longestRun) { longestRun = run; longestStart = start; } }
    else if (!block.closest('p')) run = 0;
  }
  if (longestRun > 6 && longestStart) findings.push({ severity: 'warning', check: 'paragraph-run', message: `${longestRun} paragraphs in a row with no heading, list or visual: break them up.`, where: snippet(longestStart), count: longestRun });

  const noAlt = Array.from(document.querySelectorAll('img:not([alt])'));
  if (noAlt.length) findings.push({ severity: 'warning', check: 'image-without-alt', message: 'Images without an alt attribute (use alt="" for decoration).', where: noAlt[0].getAttribute('src') || label(noAlt[0]), count: noAlt.length });

  const tiny = paragraphs.concat(Array.from(document.querySelectorAll('td, dd')).filter(shown))
    .filter(el => words(el.textContent || '') >= 4 && parseFloat(getComputedStyle(el).fontSize) < 12);
  if (tiny.length) findings.push({ severity: 'warning', check: 'small-text', message: `Body text under 12 px (${getComputedStyle(tiny[0]).fontSize}) is hard to read.`, where: snippet(tiny[0]), count: tiny.length });

  const visible = (selector: string) => Array.from(document.querySelectorAll(selector)).filter(shown).filter(e => !part(e)).length;
  const longest = paragraphs.reduce((m, p) => Math.max(m, p.querySelector('p, li') ? 0 : words(p.textContent || '')), 0);
  const stats = {
    words: words(document.body.innerText || ''), chapters: chapters.length, paragraphs: visible('p'), longestParagraphWords: longest,
    visuals: Array.from(document.querySelectorAll(VISUAL + ', ul, ol')).filter(v => isVisual(v) && shown(v) && !part(v)).length,
    tables: visible('table'), images: visible('img, picture, video'), diagrams: visible('svg, canvas, [data-flow], [data-diagram], .kit-diagram, .chart'),
    controls: visible('button, input, select, textarea'), navLinks: navTargets.size
  };
  return { findings, stats };
};

/** Runs inside the page at each width: horizontal overflow and the element that causes it. */
const overflowCheck = () => {
  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= width + 1) return null;
  const clipped = (el: Element) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
  const culprit = Array.from(document.body.querySelectorAll('*')).find(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > width + 1 && getComputedStyle(el).position !== 'fixed' && !clipped(el); });
  const where = culprit ? culprit.tagName.toLowerCase() + (culprit.id ? '#' + culprit.id : '') + (typeof culprit.className === 'string' && culprit.className.trim() ? '.' + culprit.className.trim().split(/\s+/)[0] : '') : undefined;
  return { scrollWidth: document.documentElement.scrollWidth, where };
};

/** Checks on desktop widths whether any .table-wrap still needs a horizontal scrollbar. */
const tableScrollCheck = () => {
  const wraps = Array.from(document.querySelectorAll('.table-wrap')).filter(el => {
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 4;
  });
  if (!wraps.length) return null;
  const first = wraps[0];
  const heading = first.closest('section[id]')?.id;
  return { count: wraps.length, scrollWidth: first.scrollWidth, clientWidth: first.clientWidth, where: heading ? `#${heading} .table-wrap` : '.table-wrap' };
};

/** Checks on desktop widths whether any rendered Mermaid diagram shrinks too small horizontally. */
const diagramWidthCheck = () => {
  const diagrams = Array.from(document.querySelectorAll('.kit-diagram[data-state="ready"]')).filter(el => {
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0;
  });
  const wide: Array<{ where: string; zoom: number; svgW: number; svgH: number; aspect: number }> = [];
  for (const el of diagrams) {
    const svg = el.querySelector('.vnm-world svg');
    const vp = el.querySelector('.vnm-viewport') as HTMLElement | null;
    if (!svg || !vp || vp.clientWidth <= 0) continue;
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || !vb.every(Number.isFinite) || vb[2] <= 0 || vb[3] <= 0) continue;
    const svgW = Math.round(vb[2]), svgH = Math.round(vb[3]);
    const aspect = +(svgW / svgH).toFixed(2);
    const pctText = el.querySelector('.vnm-zoom-pct')?.textContent?.trim() || '';
    const parsedZoom = /^(\d+)%$/.exec(pctText);
    const zoom = parsedZoom ? Number(parsedZoom[1]) : Math.round(Math.min(1, Math.max(0.15, (vp.clientWidth - 56) / svgW)) * 100);
    const src = (el.querySelector('script[type="text/plain"], .kit-dg-src code, .kit-dg-src')?.textContent || '').trim();
    const lines = src.split(/\r?\n/);
    let inFront = false, header = '';
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || t.startsWith('%%')) continue;
      if (i === 0 && t === '---') { inFront = true; continue; }
      if (inFront) { if (t === '---') inFront = false; continue; }
      header = t; break;
    }
    const m = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|LR|RL))?\b/i.exec(header);
    const vertical = Boolean(m && (!m[1] || /^(?:TB|TD)$/i.test(m[1])));
    if ((vertical && zoom < 55 && aspect > 1.8) || zoom < 45) {
      const sec = el.closest('section[id]')?.id;
      const where = el.id ? `#${el.id}` : (sec ? `#${sec} [data-diagram]` : '[data-diagram]');
      wide.push({ where, zoom, svgW, svgH, aspect });
    }
  }
  if (!wide.length) return null;
  wide.sort((a, b) => a.zoom - b.zoom);
  return { count: wide.length, worst: wide[0] };
};

/** Evaluate a function in the page from its source. Builds that keep function names (tsx, esbuild) wrap
    nested functions in a __name() helper that pages do not have, so define it first. */
function inPage<T>(page: Page, fn: () => T): Promise<T> {
  return page.evaluate(`(() => { const __name = (f) => f; return (${fn.toString()})(); })()`) as Promise<T>;
}

export class Linter {
  private chain: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  private currentKit?: Promise<string | undefined>;
  /** seedDir: the server's seeded references, whose kit/ is the kit this server ships (kit-outdated compares against it). */
  constructor(private storage: Storage, private previews: Previews, private seedDir?: string) {}

  /** sha256 of the kit.js the server's references carry; undefined without a seed (SEED=false). */
  private kitDigest(): Promise<string | undefined> {
    this.currentKit ??= (async () => {
      const kit = await shippedKit(this.seedDir);
      return kit ? createHash('sha256').update(await readFile(path.join(kit, 'kit.js'))).digest('hex') : undefined;
    })();
    return this.currentKit;
  }

  get available() { return this.previews.available; }

  async lint(slug: string, options: LintOptions = {}): Promise<LintResult> {
    if (!this.previews.available) throw new ArtifactError('LINT_UNAVAILABLE', 'Lint renders pages in the server\'s headless browser, which is off on this server (PREVIEWS=false or the slim image).', 501);
    const artifact = await this.storage.get(slug);
    if (artifact.archivedAt) throw new ArtifactError('ARTIFACT_ARCHIVED', `Artifact is archived: ${slug}`, 410);
    const metadata = await this.storage.version(slug, options.version ?? artifact.latestVersion);
    const widths = [...new Set((options.widths?.length ? options.widths : DEFAULT_WIDTHS).map(Number))];
    if (widths.length > 4 || widths.some(w => !Number.isInteger(w) || w < 320 || w > 2560)) throw new ArtifactError('INVALID_LINT_OPTIONS', 'widths: up to 4 whole numbers between 320 and 2560');
    if (this.waiting >= MAX_WAITING) throw new ArtifactError('LINT_BUSY', 'The server is linting other pages; try again in a minute.', 429);
    this.waiting++;
    const job = this.chain.then(() => { this.waiting--; return this.withTimeout(this.run(slug, metadata.version, metadata.entry, widths, Boolean(options.screenshots))); });
    this.chain = job.catch(() => {});
    return job;
  }

  private async withTimeout<T>(work: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new ArtifactError('LINT_TIMEOUT', 'Rendering the page took too long.', 504)), JOB_TIMEOUT); });
    try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
  }

  private async run(slug: string, version: number, entry: string, widths: number[], screenshots: boolean): Promise<LintResult> {
    const browser = await this.previews.launch().catch(error => { throw new ArtifactError('LINT_UNAVAILABLE', `Could not start the headless browser: ${(error as Error).message.split('\n')[0]}`, 503); });
    const origin = this.previews.renderOrigin;
    const base = `/artifacts/${slug}/_versions/${version}/`;
    const target = origin + base + encodePath(entry);
    const findings: Finding[] = [];
    const shots: LintScreenshot[] = [];
    let stats: LintStats | undefined;
    const errors = new Map<string, number>(), missingFiles = new Map<string, number>(), external = new Set<string>();
    let pageKit: Promise<string | undefined> | undefined; // sha256 of the kit/kit.js this version loads
    const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
    const ordered = [...widths].sort((a, b) => b - a); // widest first: content checks run there
    for (const width of ordered) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block', extraHTTPHeaders: { 'X-Artifact-Render-Mode': 'preview' } });
      try {
        const page = await context.newPage();
        page.on('pageerror', error => count(errors, error.message.split('\n')[0]));
        page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) count(errors, message.text().split('\n')[0]); });
        page.on('response', response => {
          const url = new URL(response.url());
          if (url.origin === origin && url.pathname.startsWith(base) && response.status() >= 400) count(missingFiles, decodeURIComponent(url.pathname.slice(base.length)));
          else if (!pageKit && url.origin === origin && url.pathname.startsWith(base) && url.pathname.endsWith('/kit/kit.js')) pageKit = response.body().then(body => createHash('sha256').update(body).digest('hex'), () => undefined);
        });
        page.on('requestfailed', request => {
          const url = new URL(request.url());
          if (url.origin === origin && url.pathname.startsWith(base)) count(missingFiles, decodeURIComponent(url.pathname.slice(base.length)));
          else if (url.origin !== origin) external.add(url.origin);
        });
        const response = await page.goto(target, { waitUntil: 'load', timeout: 20_000 }).catch(() => page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15_000 }));
        if (!response?.ok()) throw new ArtifactError('LINT_FAILED', `The entry page returned HTTP ${response?.status()}`, 502);
        if (!stats) { const eager = eagerImages(await response.text().catch(() => '')); if (eager > EAGER_LIMIT) findings.push({ severity: 'warning', check: 'eager-images', message: `${eager} images load with the page: give them data-src (the kit loads them when they come near the screen) or loading="lazy", and width/height so the page does not jump.`, count: eager }); }
        await settle(page);
        const overflow = await inPage(page, overflowCheck);
        if (overflow) findings.push({ severity: 'error', check: 'horizontal-overflow', width, message: `At ${width} px the page scrolls sideways (${overflow.scrollWidth} px wide). Wrap or stack the element, or give it its own overflow-x:auto container.`, where: overflow.where });
        if (width >= 1200) {
          const tbl = await inPage(page, tableScrollCheck);
          if (tbl) findings.push({ severity: 'warning', check: 'table-scrolls-desktop', width, message: `${tbl.count === 1 ? 'A table scrolls' : `${tbl.count} tables scroll`} sideways at ${width} px (${tbl.scrollWidth} px inside ${tbl.clientWidth} px): widen its section or block with .wrap.wide / .wrap.full (or data-width="wide"|"full"), put multi-point cells in <ul><li> lists, or trim columns.`, where: tbl.where, count: tbl.count });
          const dg = await inPage(page, diagramWidthCheck);
          if (dg) findings.push({ severity: 'warning', check: 'diagram-too-wide', width, message: `${dg.count === 1 ? 'A diagram shrinks' : `${dg.count} diagrams shrink`} to ${dg.worst.zoom}% at ${width} px (${dg.worst.svgW}×${dg.worst.svgH}, ${dg.worst.aspect}:1): wrap long node labels with \\n, avoid Dagre subgraph rank collisions (do not fan out to the next subgraph from a node that also has an internal vertical edge), use data-layout="elk", or widen with data-width="wide".`, where: dg.worst.where, count: dg.count });
        }
        if (!stats) { const result = await inPage(page, contentChecks); stats = result.stats; findings.push(...result.findings); }
        if (screenshots) {
          shots.push(await screenshot(page, width, 'light'));
          if (width === ordered[0]) shots.push(...await sectionScreenshots(page, width, 'light'));
        }
        if (screenshots && width === ordered[ordered.length - 1]) {
          await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(300);
          await waitForDiagrams(page, 2500);
          shots.push(await screenshot(page, width, 'dark'));
        }
      } finally { await context.close().catch(() => {}); }
    }
    for (const [message, n] of errors) findings.push({ severity: 'error', check: 'script-error', message, count: n });
    for (const [file, n] of missingFiles) findings.push({ severity: 'error', check: 'missing-file', message: `The page asks for a file that is not in this version: ${file}`, where: file, count: n });
    const [loaded, current] = await Promise.all([pageKit, this.kitDigest()]);
    if (loaded && current && loaded !== current) findings.push({ severity: 'warning', check: 'kit-outdated', message: 'This page\'s kit/ is not the kit this server ships: it was copied from an older artifact or edited, so it misses newer styles and fixes. Download a current reference (artifact download ref-…) and use its kit/; never copy kit/ from another artifact.', where: 'kit/kit.js' });
    if (external.size) findings.push({ severity: 'warning', check: 'external-request-failed', message: `Requests to other sites failed: ${[...external].join(', ')}. Bundle fonts, scripts and images with the artifact so it works offline and inside private networks.`, count: external.size });
    const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
    findings.sort((a, b) => order[a.severity] - order[b.severity]);
    const result: LintResult = { slug, version, widths: ordered, findings, stats: stats! };
    if (screenshots) result.screenshots = shots;
    return result;
  }
}

/** Images the browser fetches while it reads the HTML: <img src> without loading="lazy" (data: URLs are free).
 *  Counted in the authored HTML, before scripts move data-src into src as images come near the screen. */
const EAGER_LIMIT = 12;
function eagerImages(html: string): number {
  return (html.replace(/<!--[\s\S]*?-->/g, '').match(/<img\b[^>]*>/gi) || [])
    .filter(tag => /\ssrc\s*=\s*["']?(?!data:)[^\s"'>]/i.test(tag) && !/\sloading\s*=\s*["']?lazy/i.test(tag)).length;
}

async function settle(page: Page) {
  // Lazy images are only requested near the screen: load every image so a missing file is reported wherever
  // it sits on the page (the kit's Kit.images.loadAll, or data-src / loading="lazy").
  await page.evaluate(() => {
    const images = Array.from(document.images);
    const kit = (window as unknown as { Kit?: { images?: { loadAll?: () => void } } }).Kit;
    if (kit?.images?.loadAll) kit.images.loadAll();
    for (const image of images) {
      if (image.dataset.srcset) image.srcset = image.dataset.srcset;
      if (image.dataset.src && !image.getAttribute('src')) image.src = image.dataset.src;
      if (image.loading === 'lazy') image.loading = 'eager';
    }
  });
  await page.evaluate(async () => {
    await Promise.race([
      Promise.all([document.fonts.ready, ...Array.from(document.images).map(image => image.complete ? Promise.resolve() : new Promise(resolve => { image.onload = resolve; image.onerror = resolve; }))]),
      new Promise(resolve => setTimeout(resolve, 3000))
    ]);
  });
  await waitForDiagrams(page, 6000);
  await page.waitForTimeout(700);
}

async function waitForDiagrams(page: Page, timeout: number) {
  await page.waitForFunction(
    () => document.querySelectorAll('.kit-diagram:not([data-state]), .kit-diagram[data-drawing], .kit-echarts:not([data-state]), .kit-echarts[data-drawing]').length === 0,
    undefined,
    { timeout },
  ).catch(() => {});
}

async function screenshot(page: Page, width: number, theme: 'light' | 'dark'): Promise<LintScreenshot> {
  const height = Math.min(SHOT_MAX_HEIGHT, await page.evaluate(() => document.documentElement.scrollHeight));
  const buffer = await page.screenshot({ type: 'jpeg', quality: 70, fullPage: true, clip: { x: 0, y: 0, width, height }, animations: 'disabled', timeout: 20_000 });
  return { width, theme, type: 'jpeg', fullPage: true, height, data: buffer.toString('base64') };
}

/** Collects document geometry and top-level visible sections for readable cropped screenshots. */
const measureSections = () => {
  const docH = document.documentElement.scrollHeight;
  const clientW = document.documentElement.clientWidth;
  const shown = (el: Element) => {
    if (!el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };
  const candidates = Array.from(document.querySelectorAll('main > section, body > section, main > article[id], section[id]'))
    .filter(el => shown(el) && el.getBoundingClientRect().height >= 120);
  const selected = new Set(candidates);
  const topLevel = candidates.filter(el => {
    for (let p = el.parentElement; p; p = p.parentElement) if (selected.has(p)) return false;
    return true;
  });
  const sections = topLevel.map(el => {
    const r = el.getBoundingClientRect();
    const heading = el.querySelector('h1, h2, h3')?.textContent?.trim() || '';
    return { id: el.id || '', heading, y: r.top + window.scrollY, height: r.height };
  }).sort((a, b) => a.y - b.y);
  return { docH, clientW, sections };
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28).replace(/-+$/, '') || 'section';

async function sectionScreenshots(page: Page, width: number, theme: 'light' | 'dark'): Promise<LintScreenshot[]> {
  const { docH, clientW, sections } = await inPage(page, measureSections);
  if (docH <= SECTION_MIN_DOC_HEIGHT) return [];
  const docW = Math.min(width, clientW || width);
  const regions: { label: string; y: number; height: number }[] = [];
  if (sections.length >= 2) {
    sections.forEach((sec, idx) => {
      const slug = slugify(sec.id || sec.heading || 'section');
      const startY = Math.max(0, Math.min(docH, sec.y));
      const endY = Math.max(startY, Math.min(docH, sec.y + sec.height));
      const h = endY - startY;
      if (h < 1) return;
      if (h <= SECTION_MAX_HEIGHT) {
        regions.push({ label: `${pad2(idx + 1)}-${slug}`, y: startY, height: h });
      } else {
        let part = 1;
        for (let y = startY; y < endY; y += SECTION_SLICE_HEIGHT, part++) {
          regions.push({ label: `${pad2(idx + 1)}-${slug}-${part}`, y, height: Math.min(SECTION_SLICE_HEIGHT, endY - y) });
        }
      }
    });
  } else {
    let part = 1;
    for (let y = 0; y < docH; y += SECTION_SLICE_HEIGHT, part++) {
      regions.push({ label: `part-${pad2(part)}`, y, height: Math.min(SECTION_SLICE_HEIGHT, docH - y) });
    }
  }
  const shots: LintScreenshot[] = [];
  const clipW = Math.max(1, Math.floor(docW));
  for (const r of regions.slice(0, MAX_SECTION_SHOTS)) {
    const clipY = Math.max(0, Math.floor(r.y));
    const maxH = docH - clipY;
    if (maxH < 1) continue;
    const clipH = Math.max(1, Math.min(Math.ceil(r.height), maxH));
    const buf = await page.screenshot({
      type: 'jpeg',
      quality: 78,
      fullPage: true,
      clip: { x: 0, y: clipY, width: clipW, height: clipH },
      animations: 'disabled',
      timeout: 20_000,
    });
    shots.push({ width, theme, type: 'jpeg', fullPage: false, height: clipH, section: r.label, data: buf.toString('base64') });
  }
  return shots;
}
