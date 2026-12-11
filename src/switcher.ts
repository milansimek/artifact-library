/* The quick switcher: Ctrl+K (⌘K on Apple devices) opens a small palette on the library, the inbox and artifact pages
 * (the version toolbar loads it in the top window). It finds artifacts with the catalog search and, on a server with
 * people, the person's inbox items, plus Library and Inbox; Enter or a click opens one in the same window. Colors come
 * from the page's own tokens (the library's, the kit's on the inbox) or, on artifact pages, the toolbar's. */
import { APP_VERSION } from './shared.js';

/** For the library and the inbox; the toolbar adds the same script on artifact pages. */
export const switcherTag = `<script src="/_artifact/switcher.js?v=${APP_VERSION}" defer></script>`;

/** Served as /_artifact/switcher.js. */
export const switcherScript = String.raw`(() => {
  if (window.top !== window || window.__artifactSwitcher) return;
  window.__artifactSwitcher = true;
  const apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
  // Key hints in the page (the inbox's key list) name the key this device uses.
  document.querySelectorAll('[data-switcher-key]').forEach(key => { key.textContent = apple ? '⌘' : 'Ctrl'; });
  const css = ':host{all:initial}*{box-sizing:border-box}dialog{width:min(600px,calc(100vw - 32px));max-height:min(540px,calc(100dvh - 24px));margin:12vh auto auto;padding:0;border:1px solid var(--sw-line,#d3deeb);border-radius:12px;background:var(--sw-panel,#fff);color:var(--sw-ink,#173149);font:14px/1.4 var(--sw-font,Arial,Helvetica,sans-serif);box-shadow:var(--sw-shadow);overflow:hidden;color-scheme:var(--sw-scheme,light)}dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#0a0e1466}.field{display:flex;align-items:center;gap:10px;padding:0 14px;border-bottom:1px solid var(--sw-line,#d3deeb)}.field svg{flex:none;width:18px;height:18px;fill:none;stroke:var(--sw-muted,#607a91);stroke-width:1.7;stroke-linecap:round}input{flex:1;min-width:0;height:50px;border:0;background:none;outline:none;font:inherit;font-size:16px;color:inherit}input::placeholder{color:var(--sw-muted,#607a91)}kbd{font:inherit;font-size:11px;line-height:16px;padding:0 5px;border:1px solid var(--sw-line,#d3deeb);border-radius:5px;color:var(--sw-muted,#607a91)}ul{list-style:none;margin:0;padding:6px;overflow-y:auto;overscroll-behavior:contain}li{margin:0}.group{padding:10px 10px 4px;font-size:12px;font-weight:600;color:var(--sw-muted,#607a91)}a{display:flex;align-items:center;gap:11px;padding:8px 10px;border-radius:8px;color:inherit;text-decoration:none;cursor:pointer}a[aria-selected=true]{background:var(--sw-hover,#eef3fb)}a svg{flex:none;width:16px;height:16px;fill:none;stroke:var(--sw-muted,#607a91);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}a[aria-selected=true] svg{stroke:var(--sw-accent,#245ce8)}.text{flex:1;min-width:0;display:grid}.label,.detail{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.label{font-weight:600}.detail{font-size:12px;color:var(--sw-muted,#607a91)}.badge{flex:none;padding:1px 7px;border-radius:999px;background:var(--sw-accent,#245ce8);color:var(--sw-panel,#fff);font-size:11px;font-weight:600}.empty{padding:22px 10px;text-align:center;color:var(--sw-muted,#607a91)}.keys{display:flex;gap:16px;padding:8px 14px;border-top:1px solid var(--sw-line,#d3deeb);font-size:12px;color:var(--sw-muted,#607a91)}.keys span{display:inline-flex;align-items:center;gap:4px}@media(max-width:600px){dialog{margin-top:max(12px,env(safe-area-inset-top))}.keys{display:none}}';
  const ICONS = {
    go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    artifact: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>',
    inbox: '<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>'
  };
  let host, dialog, input, list, keys, opener = null, active = 0, entries = [], inbox = null, opened = 0, generation = 0, timer;
  const node = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };

  function build() {
    host = document.createElement('artifact-switcher');
    host.style.cssText = 'all:initial!important';
    const root = host.attachShadow({ mode: 'open' }), style = node('style');
    style.textContent = css;
    dialog = node('dialog'); dialog.setAttribute('aria-label', 'Go to');
    const field = node('label', 'field');
    field.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
    input = node('input'); input.type = 'text'; input.placeholder = 'Go to an artifact or inbox item'; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-controls', 'switcher-results'); input.setAttribute('aria-autocomplete', 'list');
    field.append(input, node('kbd', '', 'Esc'));
    list = node('ul'); list.id = 'switcher-results'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Results');
    keys = node('div', 'keys'); keys.setAttribute('aria-hidden', 'true');
    for (const [key, text] of [['↑↓', 'move'], ['↵', 'open'], [apple ? '⌘K' : 'Ctrl K', 'close']]) { const span = node('span'); span.append(node('kbd', '', key), text); keys.append(span); }
    dialog.append(field, list, keys);
    root.append(style, dialog);
    (document.body || document.documentElement).append(host);
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 120); });
    input.addEventListener('keydown', event => {
      // The palette's keys stay in the palette: the page's own shortcuts (the inbox's j, k, / …) never see them.
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (shortcut(event)) { event.preventDefault(); toggle(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1); return; }
      if (event.key === 'Enter' && entries[active]) { event.preventDefault(); location.assign(entries[active].href); }
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) close(); }); // the backdrop
    dialog.addEventListener('close', () => { if (dialog.open) return; opened++; generation++; clearTimeout(timer); if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true }); opener = null; });
  }

  // The page's tokens: the toolbar's on artifact pages (the page's own may mean anything), else the page's root ones.
  function paint() {
    const toolbar = document.querySelector('[data-artifact-toolbar]'), source = getComputedStyle(toolbar || document.documentElement);
    const read = (...names) => names.map(name => source.getPropertyValue(name).trim()).find(Boolean) || '';
    const dark = toolbar ? toolbar.getAttribute('data-scheme') === 'dark' : /dark/.test(source.colorScheme);
    const values = { panel: read('--panel'), ink: read('--ink'), muted: read('--muted'), line: read('--line'), accent: read('--accent', '--blue'), hover: read(toolbar ? '--button' : '--soft'),
      font: toolbar ? 'Arial,Helvetica,sans-serif' : getComputedStyle(document.body).fontFamily, scheme: dark ? 'dark' : 'light', shadow: dark ? '0 20px 60px #000000a0' : '0 20px 60px #17314940' };
    for (const [name, value] of Object.entries(values)) if (value) host.style.setProperty('--sw-' + name, value);
  }

  function open() {
    if (!host) build();
    if (dialog.open) return;
    paint();
    opener = document.activeElement;
    input.value = ''; entries = []; active = 0; list.replaceChildren(node('li', 'empty', 'Loading…'));
    dialog.showModal(); input.focus();
    inbox = null;
    const id = ++opened;
    // On a server with people: their items (401: nobody picked yet, so just the Inbox entry). Elsewhere no inbox.
    fetch('/api/v1/inbox', { cache: 'no-store' }).then(r => r.ok ? r.json() : r.status === 401 ? { items: [], counts: {} } : null).catch(() => null)
      .then(data => { if (id !== opened || !dialog.open) return; inbox = data; search(); });
  }
  function close() { if (dialog && dialog.open) { input.blur(); dialog.close(); } }
  function toggle() { if (dialog && dialog.open) close(); else open(); }

  const words = text => text.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (terms, ...fields) => { const text = fields.filter(Boolean).join(' ').toLocaleLowerCase(); return terms.every(term => text.includes(term)); };
  async function search() {
    const id = ++generation, query = input.value.trim(), terms = words(query);
    const go = [{ kind: 'go', label: 'Library', detail: 'Every published artifact', href: '/' }];
    if (inbox) { const needs = inbox.counts['needs-you'] || 0; go.push({ kind: 'go', label: 'Inbox', detail: needs ? needs + ' need you' : 'What agents ask you', href: '/inbox' }); }
    const items = (inbox ? inbox.items : [])
      .filter(item => terms.length ? matches(terms, item.title, item.from.agent, item.from.session, item.from.machine, item.from.project) : item.state === 'needs-you')
      .sort((a, b) => (a.state === 'needs-you' ? 0 : 1) - (b.state === 'needs-you' ? 0 : 1) || (a.updatedAt < b.updatedAt ? 1 : -1))
      .slice(0, terms.length ? 6 : 4)
      .map(item => ({ kind: 'inbox', label: item.title, detail: [item.from.agent, item.from.session, item.from.project].filter(Boolean).join(' · '), badge: item.state === 'needs-you' ? 'Needs you' : '', href: '/inbox/' + encodeURIComponent(item.id) }));
    let artifacts = [];
    try {
      const params = new URLSearchParams({ sort: 'updated-desc', limit: terms.length ? '8' : '6' });
      if (query) params.set('q', query);
      const response = await fetch('/api/v1/artifacts?' + params, { cache: 'no-store' });
      if (response.ok) artifacts = (await response.json()).artifacts.map(artifact => ({ kind: 'artifact', label: artifact.title, detail: artifact.slug, href: '/artifacts/' + encodeURIComponent(artifact.slug) + '/' }));
    } catch {}
    if (id !== generation) return;
    render([['Go to', go.filter(entry => matches(terms, entry.label))], [terms.length ? 'Inbox' : 'Needs you', items], [terms.length ? 'Artifacts' : 'Recently updated', artifacts]]);
  }

  function render(groups) {
    entries = []; active = 0;
    const rows = [];
    for (const [title, group] of groups) {
      if (!group.length) continue;
      const heading = node('li', 'group', title); heading.setAttribute('role', 'presentation'); rows.push(heading);
      for (const entry of group) {
        const index = entries.push(entry) - 1, item = node('li'), link = node('a');
        item.setAttribute('role', 'presentation');
        link.id = 'switcher-option-' + index; link.href = entry.href; link.tabIndex = -1; link.setAttribute('role', 'option');
        link.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[entry.kind] + '</svg>';
        const text = node('span', 'text'); text.append(node('span', 'label', entry.label)); if (entry.detail) text.append(node('span', 'detail', entry.detail));
        link.append(text); if (entry.badge) link.append(node('span', 'badge', entry.badge));
        link.addEventListener('mousemove', () => { if (active !== index) select(index); });
        item.append(link); rows.push(item);
      }
    }
    list.replaceChildren(...(rows.length ? rows : [node('li', 'empty', 'Nothing matches “' + input.value.trim() + '”')]));
    select(0);
  }
  function select(index) {
    active = index;
    list.querySelectorAll('[role=option]').forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    const current = list.querySelector('#switcher-option-' + index);
    if (current) { input.setAttribute('aria-activedescendant', current.id); current.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function move(delta) { if (entries.length) select((active + delta + entries.length) % entries.length); }

  const shortcut = event => (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey && !event.shiftKey && (event.key.toLowerCase() === 'k' || event.code === 'KeyK');
  // On window, so a page that handles the key itself (an artifact's own Ctrl+K) gets it first and keeps it.
  addEventListener('keydown', event => {
    if (event.defaultPrevented || !shortcut(event)) return;
    event.preventDefault();
    toggle();
  });
})();`;
