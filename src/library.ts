import { pushHtml } from './push.js';
import { appHead, installHtml } from './pwa.js';
import { APP_VERSION } from './shared.js';
import { switcherTag } from './switcher.js';

/** Applies the theme picked with the theme button before the first paint: kit-theme in localStorage, the key the kit
 *  uses, so one choice serves the library and the inbox. No attribute means the system's. */
export const themeScript = `<script>try{const t=localStorage.getItem('kit-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch{}</script>`;

export const libraryHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Artifact Library</title><meta name="description" content="Artifact library: published pages and every version.">${appHead('#f6f8fc', '#0d0e11')}${themeScript}<link rel="stylesheet" href="/_artifact/library.css?v=${APP_VERSION}"></head><body><header><a class="brand" href="/" aria-label="Artifact Library home"><img class="logo logo-light" src="/_artifact/logo.svg?v=${APP_VERSION}" alt="Artifact Library" width="204" height="40"><img class="logo logo-dark" src="/_artifact/logo-dark.svg?v=${APP_VERSION}" alt="Artifact Library" width="204" height="40"></a><nav class="tabs" id="tabs" aria-label="Sections" hidden><a href="/" aria-current="page">Library</a><a href="/inbox">Inbox<b id="inbox-count" hidden></b></a></nav><a class="help" href="#publish-help">Publish an artifact</a>${installHtml}<button class="theme" type="button" data-theme-toggle></button>${pushHtml}</header><main><form id="filters" role="search"><label class="search"><span class="sr-only">Search artifacts</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m16 16 5 5"></path></svg><input type="search" name="q" id="query" placeholder="Search titles, descriptions, or slugs" autocomplete="off"></label><label class="sort"><span class="sr-only">Sort artifacts</span><select id="sort"><option value="updated-desc">Recently updated</option><option value="created-desc">Recently created</option><option value="title">Title A–Z</option></select></label><label class="since"><span class="sr-only">Updated since</span><select id="since"><option value="">Any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></label><div class="view-switch" role="group" aria-label="Library view"><button id="grid-button" type="button" aria-pressed="true" title="Grid view">▦ <span>Grid</span></button><button id="list-button" type="button" aria-pressed="false" title="List view">☷ <span>List</span></button></div></form><div id="tags" class="tag-filter" role="group" aria-label="Filter by tag" hidden></div><p id="status" role="status"></p><section id="artifacts" class="artifacts grid" aria-label="Artifacts"></section><div id="empty" class="empty" hidden><img class="empty-mark" src="/_artifact/icon.svg?v=${APP_VERSION}" alt="" width="64" height="64"><h2 id="empty-title">Your library starts here.</h2><p id="empty-copy">Publish a directory from the CLI and its preview will appear here.</p><button id="clear" hidden>Clear filters</button></div><button id="more" class="more" hidden>Load more</button><section id="publish-help" class="publish-help"><div><h2>From a directory to a link.</h2><p>The CLI publishes every page and asset together. The server keeps each version and creates its preview.</p></div><pre><code>artifact publish ./report \\
  --title "Quarterly report" \\
  --description "Results and next steps."</code></pre></section></main><footer><span>Static artifacts. Permanent snapshots.</span><a href="/api/v1/server">Server information</a></footer><script src="/_artifact/push.js?v=${APP_VERSION}" defer></script><script src="/_artifact/library.js?v=${APP_VERSION}" defer></script>${switcherTag}</body></html>`;

export const libraryCss = String.raw`:root{
  color-scheme:light;
  --ground:#f6f8fc;--panel:#fff;--soft:#eef2f8;--hover:#eef3fb;
  --ink:#173149;--muted:#6b7e91;--text:#5a7187;--blue:#245ce8;--on-blue:#fff;--focus:#f3c96c;
  --line:#dce4ee;--line-strong:#bdcbdf;--line-hover:#b9c9de;
  --preview:#e9efff;--preview-end:#f1f5ff;--preview-ink:#526e9f;--badge:#173149dd;
  --chip:#45648e;--chip-bg:#eaf0fc;--code:#eaf0f8;--code-ink:#315470;--good:#1d6b3a;--good-bg:#e7f6ec;
  --shadow:#17314915;--shadow-menu:#17314918;--shadow-panel:#17314922
}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){
  color-scheme:dark;
  --ground:#0d0e11;--panel:#16181c;--soft:#1b1d22;--hover:#22252b;
  --ink:#f1f2f4;--muted:#a2a8b2;--text:#b3b8c1;--blue:#7b93ff;--on-blue:#0d0e11;--focus:#e9b949;
  --line:#262a30;--line-strong:#343943;--line-hover:#4a505b;
  --preview:#191d29;--preview-end:#1c2130;--preview-ink:#9aadff;--badge:#000000cc;
  --chip:#b3b8c1;--chip-bg:#1f2640;--code:#121418;--code-ink:#c9cdd4;--good:#6fdc7b;--good-bg:#13261a;
  --shadow:#00000066;--shadow-menu:#00000080;--shadow-panel:#00000099
}}
:root[data-theme="dark"]{
  color-scheme:dark;
  --ground:#0d0e11;--panel:#16181c;--soft:#1b1d22;--hover:#22252b;
  --ink:#f1f2f4;--muted:#a2a8b2;--text:#b3b8c1;--blue:#7b93ff;--on-blue:#0d0e11;--focus:#e9b949;
  --line:#262a30;--line-strong:#343943;--line-hover:#4a505b;
  --preview:#191d29;--preview-end:#1c2130;--preview-ink:#9aadff;--badge:#000000cc;
  --chip:#b3b8c1;--chip-bg:#1f2640;--code:#121418;--code-ink:#c9cdd4;--good:#6fdc7b;--good-bg:#13261a;
  --shadow:#00000066;--shadow-menu:#00000080;--shadow-panel:#00000099
}
:root{font:15px/1.55 Arial,Helvetica,sans-serif;color:var(--ink);background:var(--ground)}
*{box-sizing:border-box}
body{margin:0}
a{color:var(--blue);text-underline-offset:4px}
button,input,select{font:inherit}
button,a,input,select{touch-action:manipulation}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--focus);outline-offset:4px}
button{cursor:pointer}
/* Logo: the wordmark with dark lettering, or light lettering on the dark theme */
.logo-dark{display:none!important}
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]) .logo-light{display:none!important}:root:not([data-theme="light"]) .logo-dark{display:block!important}}
:root[data-theme="dark"] .logo-light{display:none!important}
:root[data-theme="dark"] .logo-dark{display:block!important}
/* The page keeps clear of notches and the home indicator in the installed app (viewport-fit=cover) */
header,main,footer{max-width:1320px;margin:auto;padding-left:max(48px,env(safe-area-inset-left));padding-right:max(48px,env(safe-area-inset-right))}
header{display:flex;align-items:center;gap:30px;padding-top:calc(28px + env(safe-area-inset-top));padding-bottom:28px;border-bottom:1px solid var(--line)}
.brand{color:var(--ink);text-decoration:none;display:flex;align-items:center;gap:12px;font-size:20px;font-weight:700;letter-spacing:-.025em}
.logo{display:block;width:auto;height:40px}
.help{margin-left:auto;font-size:13px}
main{padding-top:32px}
h1{font-size:40px;line-height:1.1;letter-spacing:-.045em;margin:0;font-family:'Trebuchet MS',Arial,sans-serif}
form{display:flex;gap:12px;align-items:center;background:var(--panel);border:1px solid var(--line);padding:12px;border-radius:10px}
.search{flex:1;display:flex;align-items:center;gap:10px;padding:0 6px}
.search svg{width:18px;height:18px;fill:none;stroke:var(--muted);stroke-width:1.7;flex-shrink:0}
.search input{width:100%;min-width:120px;border:0;background:transparent;padding:8px 0;color:var(--ink)}
.search input::placeholder{color:var(--muted)}
select{border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);padding:9px 12px;font-size:12px;max-width:180px}
.view-switch{display:flex;background:var(--soft);padding:3px;border-radius:7px}
.view-switch button{border:0;border-radius:5px;padding:7px 10px;background:transparent;color:var(--muted);white-space:nowrap;font-size:13px}
.view-switch button[aria-pressed=true]{background:var(--panel);color:var(--blue);box-shadow:0 1px 3px var(--shadow)}
#status{color:var(--muted);font-size:13px;min-height:20px;margin:14px 0}
.artifacts{display:grid;gap:24px}
.artifacts.grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden;min-width:0}
.preview{display:block;position:relative;background:var(--preview);aspect-ratio:8/5;overflow:hidden;text-decoration:none}
.preview img{width:100%;height:100%;object-fit:cover;display:block}
.placeholder{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--preview-ink);background:linear-gradient(135deg,var(--preview),var(--preview-end));gap:14px}
.placeholder strong{font-size:44px;letter-spacing:-.06em;font-family:'Trebuchet MS',sans-serif}
.placeholder small{font-size:11px}
.preview-badge{position:absolute;bottom:10px;left:10px;background:var(--badge);color:#fff;font-size:10px;border-radius:4px;padding:3px 7px}
.card-body{padding:20px;min-width:0}
.card h2{font-size:19px;line-height:1.3;letter-spacing:-.025em;margin:0 0 9px;overflow-wrap:anywhere}
.card h2 a{color:var(--ink);text-decoration:none}
.card h2 a:hover{text-decoration:underline}
.slug{font-size:11px;color:var(--muted);overflow-wrap:anywhere}
.description{font-size:14px;color:var(--text);margin:10px 0 18px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;line-height:1.6}
.grid .description{display:none}
.card-bottom{display:flex;align-items:center;gap:10px;margin-top:17px;font-size:11px;color:var(--muted)}
.card-bottom time{margin-right:auto}
.version{background:var(--chip-bg);color:var(--chip);padding:2px 7px;border-radius:4px;white-space:nowrap}
.card details{position:relative}
.card summary{cursor:pointer;font-size:20px;list-style:none;line-height:1;padding:3px 8px}
.card summary::-webkit-details-marker{display:none}
.actions{position:absolute;right:0;bottom:28px;background:var(--panel);border:1px solid var(--line);padding:6px;border-radius:7px;box-shadow:0 8px 25px var(--shadow-menu);min-width:150px;z-index:3}
.actions button,.actions a{display:block;width:100%;text-align:left;padding:8px;border:0;background:none;color:var(--ink);font-size:12px;text-decoration:none;border-radius:4px}
.actions button:hover,.actions a:hover{background:var(--hover)}
.artifacts.list{grid-template-columns:1fr;gap:16px}
.list .card{display:grid;grid-template-columns:280px 1fr;overflow:visible}
.list .preview{border-radius:10px 0 0 10px;aspect-ratio:8/5;height:100%}
.list .card-body{display:flex;flex-direction:column;justify-content:center;padding:24px 28px}
.list .card h2{font-size:22px}
.list .description{max-width:80ch}
.list .card-bottom{margin-top:auto;padding-top:10px}
.empty{text-align:center;border:1px dashed var(--line-strong);border-radius:12px;padding:60px 20px;background:var(--panel)}
.empty-mark{display:block;width:64px;height:64px;margin:0 auto 6px;opacity:.9}
.empty h2{font-family:'Trebuchet MS',sans-serif;font-size:27px;letter-spacing:-.03em}
.empty p{color:var(--muted)}
.empty button,.more{background:var(--panel);border:1px solid var(--line-strong);border-radius:6px;padding:10px 18px;color:var(--blue);font-size:13px}
.more{display:block;margin:30px auto}
.publish-help{border-top:1px solid var(--line);margin-top:64px;padding:32px 0;display:grid;grid-template-columns:1fr 1fr;gap:50px}
.publish-help h2{font-family:'Trebuchet MS',sans-serif;font-size:26px;letter-spacing:-.035em;margin:0 0 12px}
.publish-help p{font-size:14px;color:var(--muted);max-width:55ch}
.publish-help pre{background:var(--code);border-radius:8px;padding:20px;margin:0;overflow:auto;font-size:12px;color:var(--code-ink)}
footer{padding-top:24px;padding-bottom:calc(30px + env(safe-area-inset-bottom));border-top:1px solid var(--line);display:flex;justify-content:space-between;font-size:12px;color:var(--muted)}
[hidden]{display:none!important}
.missing{max-width:620px;margin:12vh auto;padding:40px 32px;text-align:center;background:var(--panel);border:1px solid var(--line);border-radius:14px}
.missing img{display:block;margin:0 auto 26px;width:auto;height:44px}
.missing h1{margin-bottom:10px}
.missing p{color:var(--muted)}
.missing-links{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 22px;margin-top:22px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:1050px){
  header,main,footer{padding-left:max(28px,env(safe-area-inset-left));padding-right:max(28px,env(safe-area-inset-right))}
  .artifacts.grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  form{flex-wrap:wrap}
  .search{flex-basis:45%}
  .list .card{grid-template-columns:240px 1fr}
}
/* Top bar controls: Install app (installHtml), the theme button and the Notifications bell (pushHtml) */
.install,.push{position:relative;font-size:13px}
.install button,.theme,.push summary{display:flex;align-items:center;gap:6px;border:0;background:none;padding:4px 0;color:var(--blue);font-size:13px;cursor:pointer;white-space:nowrap}
.push summary{list-style:none}
.push summary::-webkit-details-marker{display:none}
.install svg,.push summary svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.theme{min-width:18px;padding:4px 2px}
.theme svg{width:18px;height:18px}
.push-panel,.install-hint{position:absolute;right:0;top:calc(100% + 12px);z-index:5;width:min(340px,calc(100vw - 32px));background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;box-shadow:0 10px 30px var(--shadow-panel)}
.push-panel p,p.install-hint{margin:0;color:var(--muted)}
.install-hint b{color:var(--ink)}
.push-actions{display:flex;flex-wrap:wrap;gap:8px}
.push-actions:has(button:not([hidden])){margin-top:12px}
.push-actions button,.push-devices button{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:6px;padding:7px 10px;font-size:12px}
.push-actions #push-enable{background:var(--blue);border-color:var(--blue);color:var(--on-blue)}
.push-devices{list-style:none;margin:12px 0 0;padding:0}
.push-devices:empty{display:none}
.push-devices li{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line)}
.push-devices span{flex:1;min-width:0;overflow-wrap:anywhere}
.push-devices small{display:block;color:var(--muted);font-size:11px}
/* Phones: one row of logo mark, tabs and icon buttons */
@media(max-width:650px){
  header{gap:14px;position:relative}
  .help{display:none}
  .install,.theme,.push{flex:none}
  .install:not([hidden]),.install[hidden]+.theme{margin-left:auto}
  .install,.push{position:static}
  .install button span,.push summary span{display:none}
  .push-panel,.install-hint{left:max(18px,env(safe-area-inset-left));right:max(18px,env(safe-area-inset-right));width:auto;top:calc(100% - 14px)}
  header,main,footer{padding-left:max(18px,env(safe-area-inset-left));padding-right:max(18px,env(safe-area-inset-right))}
  .brand{font-size:17px;flex:none}
  .logo{height:32px;width:32px;object-fit:cover;object-position:0 0}
  main{padding-top:30px}
  h1{font-size:32px}
  .search{flex-basis:100%}
  .sort{flex:1}
  select{max-width:100%;width:100%}
  .since{flex:1}
  .view-switch{width:100%;justify-content:center}
  .view-switch button{flex:1}
  .artifacts.grid{grid-template-columns:1fr}
  .list .card{grid-template-columns:110px 1fr}
  .list .preview{min-height:160px;aspect-ratio:auto}
  .list .card-body{padding:16px}
  .list .card h2{font-size:17px}
  .list .description{font-size:12px;margin-bottom:10px;-webkit-line-clamp:3}
  .list .card-bottom{flex-wrap:wrap;gap:5px;font-size:10px}
  .list .placeholder strong{font-size:25px}
  .list .placeholder small{font-size:9px;padding:0 8px;text-align:center}
  .publish-help{grid-template-columns:1fr;gap:20px;margin-top:40px}
  footer{gap:15px;font-size:11px}
  .preview-badge{font-size:9px;left:5px;bottom:5px}
}
.tag-filter{display:flex;flex-wrap:wrap;gap:6px;margin:14px 0 0}
.tag-filter button,.tags button{border:1px solid var(--line);background:var(--panel);color:var(--chip);border-radius:999px;padding:3px 10px;font-size:12px;line-height:1.5;cursor:pointer}
.tag-filter button:hover,.tags button:hover{border-color:var(--line-hover);color:var(--ink)}
.tag-filter button[aria-pressed=true]{background:var(--blue);border-color:var(--blue);color:var(--on-blue)}
.tag-filter button small{opacity:.7;margin-left:4px}
.tag-filter .tag-more{border-style:dashed;color:var(--blue);font-weight:700}
.tag-filter .tag-more:hover{color:var(--blue);border-color:var(--blue)}
.tags{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0 0}
.tags button{padding:1px 8px;font-size:11px}
.shared{background:var(--good-bg);color:var(--good);padding:2px 7px;border-radius:4px;white-space:nowrap}
.tabs{display:flex;gap:4px;padding:3px;border-radius:9px;background:var(--soft)}
.tabs a{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:7px;color:var(--muted);font-size:13px;font-weight:700;text-decoration:none}
.tabs a:hover{color:var(--ink)}
.tabs a[aria-current=page]{background:var(--panel);color:var(--ink);box-shadow:0 1px 3px var(--shadow)}
.tabs b{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--blue);color:var(--on-blue);font-size:11px}
@media(max-width:650px){.tabs a{padding:5px 9px}}
/* The desktop app with its title bar overlay on (window-controls-overlay): the top bar is the title bar, clear of the
   window buttons, and drags the window everywhere but on its links and buttons */
@media(display-mode:window-controls-overlay){
  header{max-width:none;height:env(titlebar-area-height,33px);gap:18px;padding:0 calc(100vw - env(titlebar-area-x,0px) - env(titlebar-area-width,100vw) + 14px) 0 calc(env(titlebar-area-x,0px) + 14px);-webkit-app-region:drag;app-region:drag}
  header a,header button,header summary,.push-panel,.install-hint{-webkit-app-region:no-drag;app-region:no-drag}
  .logo{height:20px}
  .tabs{padding:2px}
  .tabs a{padding:2px 10px;font-size:12px}
  .help,.install button,.theme,.push summary{font-size:12px;padding-top:0;padding-bottom:0}
  .install svg,.push summary svg,.theme svg{width:16px;height:16px}
  .push-panel,.install-hint{top:calc(100% + 6px)}
}`;

export const libraryScript = String.raw`(() => {
  const $ = selector => document.querySelector(selector);
  $('#grid-button').setAttribute('aria-label','Grid'); $('#list-button').setAttribute('aria-label','List');
  const params = new URLSearchParams(location.search);
  let savedView = 'grid'; try { savedView = localStorage.getItem('artifact-view') || 'grid'; } catch {}
  let view = params.get('view') === 'list' ? 'list' : params.get('view') === 'grid' ? 'grid' : savedView === 'list' ? 'list' : 'grid';
  let cursor = null, generation = 0, debounce, previewTimer;
  const visible = new Map();
  $('#query').value = params.get('q') || '';
  $('#sort').value = ['updated-desc','created-desc','title'].includes(params.get('sort')) ? params.get('sort') : 'updated-desc';
  $('#since').value = ['1','7','30'].includes(params.get('days')) ? params.get('days') : '';
  let tag = params.get('tag') || '';
  function saveUrl() {
    const state = new URLSearchParams();
    if ($('#query').value.trim()) state.set('q', $('#query').value.trim());
    if ($('#sort').value !== 'updated-desc') state.set('sort', $('#sort').value);
    if ($('#since').value) state.set('days', $('#since').value);
    if (tag) state.set('tag', tag);
    state.set('view', view);
    history.replaceState(null, '', '/' + '?' + state.toString());
  }
  function setView(value) {
    view = value; $('#artifacts').className = 'artifacts ' + view;
    $('#grid-button').setAttribute('aria-pressed', String(view === 'grid')); $('#list-button').setAttribute('aria-pressed', String(view === 'list'));
    try { localStorage.setItem('artifact-view', view); } catch {}
    saveUrl();
  }
  $('#grid-button').onclick = () => setView('grid'); $('#list-button').onclick = () => setView('list'); setView(view);
  function node(tag, className, text) { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; }
  function preview(artifact, target) {
    target.replaceChildren();
    if (artifact.preview?.state === 'ready') {
      const image = node('img'); image.src = artifact.previewUrl; image.alt = artifact.title + ' preview'; image.loading = 'lazy';
      image.onerror = () => { artifact.preview = {state:'failed'}; preview(artifact, target); };
      target.append(image);
    } else {
      const placeholder = node('div', 'placeholder'); placeholder.append(node('strong', '', artifact.title.slice(0, 1).toUpperCase() || 'a/'), node('small', '', artifact.preview?.state === 'pending' ? 'Creating preview…' : 'Preview unavailable')); target.append(placeholder);
    }
    target.append(node('span', 'preview-badge', 'v' + artifact.latestVersion));
  }
  function card(artifact) {
    const artifactPath='/artifacts/'+encodeURIComponent(artifact.slug)+'/';
    const browserUrl=new URL(artifactPath,location.origin).href;
    const article = node('article','card'); article.dataset.slug = artifact.slug;
    const imageLink = node('a','preview'); imageLink.href = artifactPath; imageLink.setAttribute('aria-label', 'Open ' + artifact.title); preview(artifact, imageLink);
    const body = node('div','card-body'), heading = node('h2'), link = node('a','',artifact.title); link.href = artifactPath; heading.append(link);
    body.append(heading,node('span','slug',artifact.slug),node('p','description',artifact.description || 'No description yet.'));
    if (artifact.tags?.length) { const tags = node('div','tags'); for (const name of artifact.tags) { const button = node('button','',name); button.type = 'button'; button.title = 'Show artifacts tagged ' + name; button.onclick = () => setTag(name); tags.append(button); } body.append(tags); }
    const bottom = node('div','card-bottom'), time = node('time'); time.dateTime = artifact.updatedAt; time.textContent = 'Updated ' + new Date(artifact.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'}); time.title = new Date(artifact.updatedAt).toLocaleString();
    const menu = node('details'), summary = node('summary','','⋯'); summary.setAttribute('aria-label','Actions for ' + artifact.title);
    const actions = node('div','actions'), copy = node('button','','Copy latest link'); copy.type = 'button';
    copy.onclick = async () => { try { if(navigator.clipboard && isSecureContext) await navigator.clipboard.writeText(browserUrl); else { const input=node('textarea');input.value=browserUrl;input.style.cssText='position:fixed;left:-9999px';document.body.append(input);input.select();const ok=document.execCommand('copy');input.remove();if(!ok)throw new Error(); } $('#status').textContent='Link copied.'; } catch { $('#status').textContent='Link: '+browserUrl; } menu.open=false; };
    const shareCopy = node('button','','Copy share link'); shareCopy.type = 'button'; shareCopy.hidden = !artifact.share;
    shareCopy.onclick = async () => { try { await navigator.clipboard.writeText(artifact.share.url); $('#status').textContent = 'Share link copied.'; } catch { $('#status').textContent = 'Share link: ' + artifact.share.url; } menu.open = false; };
    const download = node('a','','Download latest'); download.href='/api/v1/artifacts/'+artifact.slug+'/versions/'+artifact.latestVersion+'/download';
    actions.append(copy,shareCopy,download);menu.append(summary,actions);bottom.append(time,node('span','version','v'+artifact.latestVersion));
    if (artifact.share) { const badge = node('span','shared','Shared'); badge.title = 'Anyone with the share link can view it: ' + artifact.share.url; bottom.append(badge); }
    bottom.append(menu);body.append(bottom);article.append(imageLink,body);
    visible.set(artifact.slug,{artifact,element:article,preview:imageLink});return article;
  }
  async function refreshPreviews() {
    clearTimeout(previewTimer);
    const pending=[...visible.values()].filter(item=>item.artifact.preview?.state==='pending');
    await Promise.all(pending.map(async item=>{try{const response=await fetch('/api/v1/artifacts/'+item.artifact.slug,{cache:'no-store'});if(!response.ok)return;const latest=await response.json();if(visible.get(item.artifact.slug)===item&&latest.latestVersion===item.artifact.latestVersion){item.artifact.preview=latest.preview;item.artifact.previewUrl=latest.previewUrl;preview(item.artifact,item.preview);}}catch{}}));
    if([...visible.values()].some(item=>item.artifact.preview?.state==='pending'))previewTimer=setTimeout(refreshPreviews,4000);
  }
  async function load(append=false) {
    const id=++generation;saveUrl();$('#more').disabled=true;$('#status').textContent=append?'Loading more…':'Loading artifacts…';
    const query=new URLSearchParams({sort:$('#sort').value,limit:'24'});if($('#query').value.trim())query.set('q',$('#query').value.trim());if($('#since').value)query.set('updatedSince',new Date(Date.now()-Number($('#since').value)*86400000).toISOString());if(tag)query.set('tag',tag);if(append&&cursor)query.set('cursor',cursor);
    // Keep the same cutoff across pagination requests.
    if(append&&load.since)query.set('updatedSince',load.since);else load.since=query.get('updatedSince');
    try {
      const response=await fetch('/api/v1/artifacts?'+query,{cache:'no-store'});if(!response.ok)throw new Error('Unable to load library');const result=await response.json();if(id!==generation)return;
      if(!append){visible.clear();$('#artifacts').replaceChildren();}result.artifacts.forEach(artifact=>{if(!visible.has(artifact.slug))$('#artifacts').append(card(artifact));});cursor=result.nextCursor;
      $('#status').textContent='';$('#more').hidden=!cursor;$('#empty').hidden=visible.size>0;
      const filtered=Boolean($('#query').value.trim()||$('#since').value||tag);$('#clear').hidden=!filtered;$('#empty-title').textContent=filtered?'No matching artifacts.':'Your library starts here.';$('#empty-copy').textContent=filtered?'Try another search or clear your filters.':'Publish a directory from the CLI and its preview will appear here.';
      void refreshPreviews();
    } catch(error){if(id===generation)$('#status').textContent=error.message+'. Try refreshing the page.';}finally{if(id===generation)$('#more').disabled=false;}
  }
  $('#filters').onsubmit=event=>{event.preventDefault();clearTimeout(debounce);load();};$('#query').oninput=()=>{clearTimeout(debounce);generation++;debounce=setTimeout(()=>load(),200);};$('#sort').onchange=()=>load();$('#since').onchange=()=>load();$('#more').onclick=()=>load(true);$('#clear').onclick=()=>{$('#query').value='';$('#since').value='';tag='';paintTags();load();};
  // Tag row: every tag in the library with its count; one tag at a time, click again to show everything.
  // Folded, it keeps one line (the chosen tag first, then the most used) and ends in a "+N more" chip.
  let tagCounts = [], tagsOpen = false;
  function paintTags() {
    const row = $('#tags'), names = tagCounts.map(t => t.tag);
    const all = tag && !names.includes(tag) ? [...tagCounts, { tag, count: 0 }] : tagCounts;
    const shown = [...all.filter(t => t.tag === tag), ...all.filter(t => t.tag !== tag)];
    const buttons = shown.map(t => { const button = node('button','',t.tag); button.type = 'button'; button.setAttribute('aria-pressed', String(t.tag === tag)); button.append(node('small','',String(t.count))); button.onclick = () => setTag(t.tag === tag ? '' : t.tag); return button; });
    const toggle = node('button','tag-more'); toggle.type = 'button'; toggle.setAttribute('aria-expanded', String(tagsOpen)); toggle.onclick = () => { tagsOpen = !tagsOpen; paintTags(); };
    row.replaceChildren(...buttons, toggle);
    row.hidden = !shown.length;
    if (tagsOpen) { toggle.textContent = 'Show fewer'; return; }
    const top = buttons[0]?.offsetTop ?? 0, lineEnd = buttons.findIndex(b => b.offsetTop > top);
    if (lineEnd < 0) { toggle.hidden = true; return; }
    let kept = lineEnd;
    const fold = () => { buttons.forEach((b, i) => { b.hidden = i >= kept; }); toggle.textContent = '+' + (buttons.length - kept) + ' more'; };
    fold();
    while (kept > 1 && toggle.offsetTop > top) { kept--; fold(); }
  }
  let tagResize, tagWidth = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth === tagWidth) return; tagWidth = innerWidth; clearTimeout(tagResize); tagResize = setTimeout(() => { if (!tagsOpen) paintTags(); }, 150); });
  function setTag(value) { tag = value; paintTags(); load(); scrollTo({ top: 0, behavior: 'smooth' }); }
  async function loadTags() { try { const response = await fetch('/api/v1/tags', { cache: 'no-store' }); if (response.ok) { tagCounts = (await response.json()).tags; paintTags(); } } catch {} }
  window.addEventListener('pageshow',event=>{if(event.persisted){loadTags();load();}});loadTags();load();
  // The Inbox tab: on a server with people (USERS_FILE), with how many items need the person this browser picked.
  // Before picking (401) it still shows and leads to the picker.
  fetch('/api/v1/inbox', { cache: 'no-store' }).then(r => r.ok ? r.json() : r.status === 401 ? { counts: {} } : null).then(inbox => {
    if (!inbox) return;
    const needs = inbox.counts['needs-you'] || 0;
    const count = $('#inbox-count');
    $('#tabs').hidden = false; count.hidden = !needs; count.textContent = needs; count.title = needs + ' need you';
    // The installed app's icon shows the same number.
    if ('setAppBadge' in navigator) (needs ? navigator.setAppBadge(needs) : navigator.clearAppBadge()).catch(() => {});
  }).catch(() => {});
  // The theme button, as the inbox's (the kit's): System, Light, Dark, kept in kit-theme for both pages. themeScript
  // applied it before the first paint; kit:theme tells pwa.js to recolor the browser's bar.
  const themeIcons = {
    system: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    dark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  };
  const themeButton = $('[data-theme-toggle]');
  function paintTheme() {
    const mode = document.documentElement.getAttribute('data-theme') || 'system';
    themeButton.innerHTML = themeIcons[mode]; themeButton.title = 'Theme: ' + mode; themeButton.setAttribute('aria-label', 'Theme: ' + mode + ' (click to change)');
  }
  themeButton.onclick = () => {
    const order = ['system', 'light', 'dark'], next = order[(order.indexOf(document.documentElement.getAttribute('data-theme') || 'system') + 1) % 3];
    if (next === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', next);
    try { if (next === 'system') localStorage.removeItem('kit-theme'); else localStorage.setItem('kit-theme', next); } catch {}
    paintTheme(); document.dispatchEvent(new CustomEvent('kit:theme'));
  };
  paintTheme();
})();`;
