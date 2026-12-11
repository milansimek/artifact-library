/* The inbox brief: Markdown an agent writes, rendered to kit markup on the server. Everything the agent wrote is
   escaped; raw HTML in the source stays text. Supported: ## / ### headings, paragraphs (a line break is kept), - and 1.
   lists (nested by indenting), > quotes, ---, **bold**, *italic*, ~~struck~~, `code`, [links](https://…), bare https
   links, pipe tables (kit .table-wrap), ``` code fences (kit pre[data-lang]), ```mermaid (kit [data-diagram]),
   ```chart with an ECharts option as JSON (kit [data-chart]), and images: ![caption](shots/a.png) on a line of its own
   is a figure, several such lines together a kit gallery. A relative image path is a file sent with the message,
   served from `media` (the message artifact's media/ folder). */

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The image files a message may carry, by extension (no SVG: it can hold script). */
export const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
/** At most 20 images per message, 5 MB each and 20 MB together. */
export const IMAGE_LIMITS = { count: 20, bytes: 5 * 1024 * 1024, total: 20 * 1024 * 1024 };

interface Context { media: string; images: string[] }

/** The brief as HTML, and the relative image paths it shows (the files that travel with the message). */
export function renderBrief(source: string, media: string): { html: string; images: string[] } {
  const context: Context = { media, images: [] };
  const html = blocks(source.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').replace(/^\t+/gm, tabs => '    '.repeat(tabs.length)).split('\n'), context);
  return { html, images: [...new Set(context.images)] };
}
/** One line of Markdown (bold, italic, code, links) as HTML. */
export const renderInline = (source: string) => inline(source.replace(/\u0000/g, ''), { media: '', images: [] });

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}> ?/;
const LIST = /^( *)([-*+•]|\d{1,9}[.)])\s+(.*)$/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const IMAGE_LINE = /^\s*!\[[^\]]*\]\([^)]*\)\s*$/;
const indentOf = (line: string) => line.length - line.trimStart().length;
const isTable = (lines: string[], at: number) => lines[at]!.includes('|') && at + 1 < lines.length && lines[at + 1]!.includes('-') && DELIMITER.test(lines[at + 1]!) && cells(lines[at]!).length === cells(lines[at + 1]!).length;
const startsBlock = (lines: string[], at: number) => { const line = lines[at]!; return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || LIST.test(line) || isTable(lines, at); };

function blocks(lines: string[], context: Context): string {
  const out: string[] = [];
  let at = 0;
  while (at < lines.length) {
    const line = lines[at]!;
    if (!line.trim()) { at++; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const close = new RegExp(`^ {0,3}${fence[1]![0] === '`' ? '`' : '~'}{${fence[1]!.length},}\\s*$`), body: string[] = [];
      at++;
      while (at < lines.length && !close.test(lines[at]!)) body.push(lines[at++]!);
      at++;
      out.push(fenced(fence[2]!.toLowerCase(), body.join('\n')));
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = heading[1]!.length <= 2 ? 3 : heading[1]!.length === 3 ? 4 : 5;
      out.push(`<h${level}>${inline(heading[2]!, context)}</h${level}>`); at++; continue;
    }
    if (RULE.test(line)) { out.push('<hr>'); at++; continue; }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (at < lines.length && QUOTE.test(lines[at]!)) quoted.push(lines[at++]!.replace(QUOTE, ''));
      out.push(`<blockquote>${blocks(quoted, context)}</blockquote>`); continue;
    }
    if (isTable(lines, at)) { const [html, next] = table(lines, at, context); out.push(html); at = next; continue; }
    if (LIST.test(line)) { const [html, next] = list(lines, at, context); out.push(html); at = next; continue; }
    const paragraph: string[] = [line.trim()];
    at++;
    while (at < lines.length && lines[at]!.trim() && !startsBlock(lines, at)) paragraph.push(lines[at++]!.trim());
    if (paragraph.every(text => IMAGE_LINE.test(text))) {
      const figures = paragraph.map(text => figure(text, context));
      out.push(figures.length > 1 ? `<div class="brief-gallery" data-gallery="grid">${figures.join('')}</div>` : figures[0]!);
    } else out.push(`<p>${paragraph.map(text => inline(text, context)).join('<br>')}</p>`);
  }
  return out.join('\n');
}

/* Lists: items at one indent; lines indented deeper belong to the item above (nested lists, code, more paragraphs). */
function list(lines: string[], start: number, context: Context): [string, number] {
  const first = LIST.exec(lines[start]!)!, indent = first[1]!.length, ordered = /\d/.test(first[2]!);
  const sameKind = (match: RegExpExecArray | null) => match && match[1]!.length === indent && /\d/.test(match[2]!) === ordered;
  const items: { text: string[]; inner: string[] }[] = [];
  let at = start;
  while (at < lines.length) {
    const line = lines[at]!, match = LIST.exec(line);
    if (sameKind(match)) { items.push({ text: [match![3]!], inner: [] }); at++; continue; }
    if (!line.trim()) {
      let next = at + 1;
      while (next < lines.length && !lines[next]!.trim()) next++;
      if (next < lines.length && sameKind(LIST.exec(lines[next]!))) { at = next; continue; }
      if (next < lines.length && indentOf(lines[next]!) > indent) { items.at(-1)!.inner.push(''); at++; continue; }
      break;
    }
    if (indentOf(line) > indent) { items.at(-1)!.inner.push(line); at++; continue; }
    if (match || startsBlock(lines, at)) break;
    const item = items.at(-1)!;
    if (item.inner.length) break;
    item.text.push(line.trim()); at++; // a lazy continuation of the item's text
  }
  const html = items.map(({ text, inner }) => {
    let head = text.join(' ');
    const task = /^\[([ xX])\]\s+/.exec(head);
    if (task) head = head.slice(task[0].length);
    const box = task ? `<input type="checkbox" disabled${task[1] === ' ' ? '' : ' checked'}> ` : '';
    const depth = Math.min(...inner.filter(l => l.trim()).map(indentOf));
    return `<li>${box}${inline(head, context)}${inner.some(l => l.trim()) ? blocks(inner.map(l => l.slice(Math.min(depth, indentOf(l)))), context) : ''}</li>`;
  }).join('');
  const number = ordered ? parseInt(first[2]!, 10) : 1;
  return [ordered ? `<ol${number !== 1 ? ` start="${number}"` : ''}>${html}</ol>` : `<ul>${html}</ul>`, at];
}

function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
}
function table(lines: string[], start: number, context: Context): [string, number] {
  const head = cells(lines[start]!);
  const align = cells(lines[start + 1]!).map(cell => cell.endsWith(':') ? (cell.startsWith(':') ? ' style="text-align:center"' : ' class="num"') : '');
  const row = (values: string[], tag: 'th' | 'td') => `<tr>${head.map((_, i) => `<${tag}${align[i]}>${inline(values[i] ?? '', context)}</${tag}>`).join('')}</tr>`;
  const body: string[] = [];
  let at = start + 2;
  while (at < lines.length && lines[at]!.trim() && lines[at]!.includes('|')) body.push(row(cells(lines[at++]!), 'td'));
  return [`<div class="table-wrap"><table><thead>${row(head, 'th')}</thead><tbody>${body.join('')}</tbody></table></div>`, at];
}

const blockError = (what: string, why: string) => `<p class="kit-block-error">This ${what} could not be shown: ${escapeHtml(why)}</p>`;
function fenced(lang: string, body: string): string {
  if (lang === 'mermaid') {
    if (!body.trim()) return blockError('diagram', 'the mermaid block is empty');
    // The source travels in an attribute (escaped), so nothing in it can end an element early.
    return `<div class="brief-diagram" data-diagram="${escapeHtml(JSON.stringify({ source: body }))}"></div>`;
  }
  if (lang === 'chart') {
    let option: unknown;
    try { option = JSON.parse(body); } catch (error) { return blockError('chart', `its JSON does not parse (${(error as Error).message})`); }
    if (!option || typeof option !== 'object' || Array.isArray(option)) return blockError('chart', 'it must be an ECharts option, a JSON object such as {"xAxis": …, "series": […]}');
    return `<div class="chart-card"><div data-chart="${escapeHtml(JSON.stringify(chartOption(option)))}"></div></div>`;
  }
  return `<pre${lang ? ` data-lang="${escapeHtml(lang)}"` : ''} data-copy>${escapeHtml(body)}</pre>`;
}
/** ECharts writes a few option strings as HTML (tooltip formatters, the data view, title links): those cannot carry markup. */
function chartOption(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return key === 'formatter' ? value.replace(/<(?!br\s*\/?>)/gi, '&lt;') : value;
  if (Array.isArray(value)) return value.map(entry => chartOption(entry));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([name]) => !['toolbox', 'link', 'sublink', 'extraCssText'].includes(name)).map(([name, entry]) => [name, chartOption(entry, name)]));
}

/* Inline: code spans, images and links become placeholders first, so what is left is escaped once and emphasised. */
const IMAGE = /!\[([^\]]*)\]\(\s*<?([^\s)<>]*)>?(?:\s+"([^"]*)")?\s*\)/g;
const LINK = /\[([^\]]+)\]\(\s*<?([^\s)<>]+)>?(?:\s+"([^"]*)")?\s*\)/g;
const BARE = /<?(https?:\/\/[^\s<>"'\u0000]*[^\s<>"'\u0000.,:;!?)\]])>?/g;

/** A URL the page may use: http(s), mailto, #anchors and paths on this server; anything else (javascript:, data:, //host) is refused. */
function safeUrl(raw: string): string | undefined {
  const url = raw.replace(/[\u0000- \u007f]/g, '');
  if (!url || url.startsWith('//')) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  return !scheme || ['http', 'https', 'mailto'].includes(scheme[1]!.toLowerCase()) ? url : undefined;
}
/** A path relative to the message (not http:, /, # or ?): one of its own files. */
export const isLocalPath = (url: string) => !/^([a-z][a-z0-9+.-]*:|[/#?])/i.test(url);
const localPath = (url: string) => url.replace(/^(\.\/)+/, '');

function image(alt: string, src: string, title: string | undefined, context: Context): string | undefined {
  const url = safeUrl(src);
  if (!url) return undefined;
  let href = url;
  if (isLocalPath(url)) { context.images.push(localPath(url)); href = context.media + localPath(url); }
  return `<img src="${escapeHtml(href)}" alt="${escapeHtml(alt)}"${title ? ` title="${escapeHtml(title)}"` : ''} loading="lazy" data-lightbox>`;
}
function figure(line: string, context: Context): string {
  IMAGE.lastIndex = 0;
  const [, alt = '', src = '', title] = IMAGE.exec(line.trim()) ?? [];
  const img = image(alt, src, title, context);
  if (!img) return `<p>${inline(line, context)}</p>`;
  const caption = title || alt;
  return `<figure class="figure">${img}${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ''}</figure>`;
}

function inline(text: string, context: Context): string {
  const tokens: string[] = [];
  const put = (html: string) => `\u0000${tokens.push(html) - 1}\u0000`;
  const link = (label: string, url: string) => `<a href="${escapeHtml(url)}"${url.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>${label}</a>`;
  let s = text
    .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, _ticks, code: string) => put(`<code>${escapeHtml(code.trim())}</code>`))
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, (_, char: string) => put(escapeHtml(char)))
    .replace(IMAGE, (whole, alt: string, src: string, title?: string) => put(image(alt, src, title, context) ?? escapeHtml(whole)))
    .replace(LINK, (whole, label: string, href: string) => {
      const url = safeUrl(href);
      if (!url) return put(emphasis(escapeHtml(label)));
      return put(link(emphasis(escapeHtml(label)), isLocalPath(url) ? context.media + localPath(url) : url));
    })
    .replace(BARE, (_, url: string) => put(link(escapeHtml(url), url)));
  s = emphasis(escapeHtml(s));
  while (/\u0000\d+\u0000/.test(s)) s = s.replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)]!);
  return s;
}
const emphasis = (escaped: string) => escaped
  .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
  .replace(/\*(?=[^\s*])([^*]*?[^\s*])\*/g, '<em>$1</em>')
  .replace(/(^|[^\w])_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/g, '$1<em>$2</em>')
  .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
