/* The inbox screen at /inbox and /inbox/<id>: what agents ask the person this browser picked, from the inbox API.
   Built on the kit the server ships (served at /_artifact/kit/): its tokens and themes, and its questions block,
   rendered for the message's own artifact (Kit.questions with `slug`), so answers save exactly as on the message page
   (answer.<id>, then state.submitted on Send). Saves made here are held until Send (see `hold` in app.ts). */
import { pushHtml } from './push.js';
import { appHead, installHtml } from './pwa.js';
import { APP_VERSION } from './shared.js';
import { switcherTag } from './switcher.js';

const head = (title: string) => `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>${title}</title>${appHead('#fdfdfe', '#090a0c')}`;

export const inboxHtml = `<!doctype html><html lang="en"><head>${head('Inbox · Artifact Library')}
<link rel="stylesheet" href="/_artifact/kit/kit.css?v=${APP_VERSION}"><link rel="stylesheet" href="/_artifact/inbox.css?v=${APP_VERSION}"><link rel="stylesheet" href="/_artifact/kit/themes/porcelain/porcelain.css?v=${APP_VERSION}">
<script src="/_artifact/kit/kit.js?v=${APP_VERSION}" defer></script><script src="/_artifact/kit/kit-data.js?v=${APP_VERSION}" defer></script><script src="/_artifact/inbox.js?v=${APP_VERSION}" defer></script><script src="/_artifact/push.js?v=${APP_VERSION}" defer></script>${switcherTag}
</head><body>
<div class="ib-app">
<header class="topbar ib-top">
<a class="brand" href="/" aria-label="Artifact Library home"><img src="/_artifact/icon.svg?v=${APP_VERSION}" alt="" width="28" height="28"><span>Artifact Library</span></a>
<nav class="topnav ib-tabs" aria-label="Sections"><a href="/">Library</a><a href="/inbox" aria-current="page">Inbox<b class="ib-count" data-count hidden></b></a></nav>
<span class="spacer"></span>
<label class="ib-search"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.4 10.4 3.2 3.2"/></svg><input type="search" placeholder="Search messages" aria-label="Search messages" data-search><kbd>/</kbd></label>
${installHtml}
<button class="icon-btn" type="button" data-theme-toggle></button>
${pushHtml}
<span class="ib-me-slot" data-me></span>
</header>
<main class="ib-main">
<section class="ib-list" aria-label="Messages">
<div class="ib-list-head">
<div class="ib-list-title"><h1>Inbox<b class="ib-count" data-count hidden></b></h1><select class="ib-select" data-project aria-label="Project or session" hidden></select></div>
<div class="seg ib-filters" role="group" aria-label="Show" data-filters></div>
<select class="ib-select ib-filter-select" data-filter-select aria-label="Show"></select>
</div>
<div class="ib-items" data-items><p class="ib-empty">Loading your inbox…</p></div>
<p class="ib-keys"><span><kbd>j</kbd><kbd>k</kbd> move</span><span><kbd>1</kbd>–<kbd>4</kbd> pick</span><span><kbd>e</kbd> done</span><span><kbd>↵</kbd> send</span><span><kbd data-switcher-key>Ctrl</kbd><kbd>K</kbd> go to</span></p>
</section>
<section class="ib-detail" aria-label="Message" data-detail tabindex="-1"></section>
</main>
</div>
<div class="ib-toast" role="status" aria-live="polite" data-toast hidden></div>
</body></html>`;

const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join('') || '?';

/** "Who are you?": one button per person in USERS_FILE. Picking sets the artifact_person cookie (POST /api/v1/me, with
 *  this browser's push subscription so its notifications follow) and opens the page asked for. Never anyone's data. */
export function pickerPage(users: { id: string; name: string }[], current?: { id: string }) {
  const people = users.map(user => `<li><button type="button" class="ib-pick-btn" data-person="${escape(user.id)}"${current?.id === user.id ? ' aria-current="true"' : ''}><span class="ib-person" aria-hidden="true">${escape(initials(user.name))}</span><b>${escape(user.name)}</b>${current?.id === user.id ? '<small>You now</small>' : ''}</button></li>`).join('');
  return `<!doctype html><html lang="en"><head>${head('Who are you? · Artifact Library')}
<link rel="stylesheet" href="/_artifact/kit/kit.css?v=${APP_VERSION}"><link rel="stylesheet" href="/_artifact/inbox.css?v=${APP_VERSION}"><link rel="stylesheet" href="/_artifact/kit/themes/porcelain/porcelain.css?v=${APP_VERSION}">
<script src="/_artifact/kit/kit.js?v=${APP_VERSION}" defer></script>
</head><body class="ib-pick-page"><main class="ib-pick">
<a class="ib-pick-logo" href="/" aria-label="Artifact Library home"><img src="/_artifact/icon.svg?v=${APP_VERSION}" alt="" width="40" height="40"></a>
<h1>Who are you?</h1>
<p>Pick yourself to see what coding agents asked you. This browser remembers the choice.</p>
<ul class="ib-pick-list" aria-label="People">${people}</ul>
<p class="ib-pick-err" role="alert" hidden></p>
<p class="ib-pick-links">${current ? '<a href="/inbox">Back to your inbox</a>' : ''}<a href="/">Library</a></p>
</main>
<script>
document.querySelectorAll('[data-person]').forEach(button => button.addEventListener('click', async () => {
  const buttons = document.querySelectorAll('[data-person]'), err = document.querySelector('.ib-pick-err');
  buttons.forEach(b => { b.disabled = true; });
  let endpoint;
  try { const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined; const subscription = registration && await registration.pushManager.getSubscription(); endpoint = subscription ? subscription.endpoint : undefined; } catch {}
  try {
    const response = await fetch('/api/v1/me', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: button.dataset.person, endpoint }) });
    if (!response.ok) throw new Error(((await response.json().catch(() => ({}))).error || {}).message || 'Could not pick ' + button.textContent);
    location.replace(location.pathname);
  } catch (error) { err.textContent = error.message; err.hidden = false; buttons.forEach(b => { b.disabled = false; }); }
}));
</script>
</body></html>`;
}

export const inboxCss = String.raw`html,body{height:100%}
body{overflow:hidden;font-size:14px}
.ib-app svg,.ib-toast svg{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.ib-app{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);height:100vh;height:100dvh}
.ib-app kbd{font-family:var(--body);font-size:11px;line-height:16px;padding:0 5px;border:1px solid var(--line);border-radius:5px;color:var(--faint);background:var(--panel)}
.ib-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Top bar */
/* Clear of notches and the home indicator in the installed app (viewport-fit=cover) */
/* .ib-app raises these over the Clean style's .topbar height, which would drop the notch padding */.ib-app .ib-top{position:relative;gap:14px;height:calc(var(--bar) + env(safe-area-inset-top));padding-top:env(safe-area-inset-top);padding-left:max(clamp(12px,2vw,24px),env(safe-area-inset-left));padding-right:max(clamp(12px,2vw,24px),env(safe-area-inset-right))}
.ib-top .brand img{display:block;width:28px;height:28px}
.ib-tabs a{display:inline-flex;align-items:center}
.ib-count{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;margin-left:7px;border-radius:999px;background:var(--accent);color:var(--on-accent);font:600 11px/1 var(--body);font-variant-numeric:tabular-nums}
.ib-search{display:flex;align-items:center;gap:8px;width:min(300px,26vw);height:36px;padding:0 6px 0 11px;border-radius:10px;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);cursor:text}
.ib-search svg{flex:none;width:15px;height:15px;color:var(--faint)}
.ib-search input{flex:1;min-width:0;border:0;background:none;outline:none;font:inherit;font-size:13.5px;color:var(--ink)}
.ib-search input::-webkit-search-cancel-button{display:none}
.ib-search:focus-within{box-shadow:inset 0 0 0 1.5px var(--accent)}
.ib-me-slot{display:contents}
.ib-me{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:500;white-space:nowrap;color:inherit;text-decoration:none}
.ib-me small{font-size:12px;font-weight:500;color:var(--faint)}
a.ib-me{padding:3px 10px 3px 3px;border-radius:999px}
a.ib-me:hover{background:var(--soft)}a.ib-me:hover small{color:var(--accent)}
a.ib-me:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
/* Notifications bell (pushHtml, driven by /_artifact/push.js): an icon button with a panel under it */
.push{position:relative}
.push summary{list-style:none}
.push summary::-webkit-details-marker{display:none}
.push[open] summary{background:var(--panel);box-shadow:var(--shadow-sm),0 0 0 1px var(--line)}
.push summary:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.push summary svg{width:17px;height:17px}
.push summary span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.install{position:relative}
.install button span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.install svg{width:17px;height:17px}
.push-panel,.install-hint{position:absolute;right:0;top:calc(100% + 10px);z-index:40;width:340px;padding:16px;border-radius:var(--radius);background:var(--panel);box-shadow:var(--shadow),0 0 0 1px var(--line);font-size:13.5px}
.push-panel p,p.install-hint{margin:0;color:var(--muted);line-height:1.5}
.install-hint b{color:var(--ink);font-weight:600}
.push-actions{display:flex;flex-wrap:wrap;gap:8px}
.push-actions:has(button:not([hidden])){margin-top:12px}
.push-actions button,.push-devices button{height:32px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:600 12.5px var(--body);cursor:pointer}
.push-actions button:hover,.push-devices button:hover{border-color:var(--muted)}
.push-actions #push-enable{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.push-panel button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.push-devices{list-style:none;margin:12px 0 0;padding:0}
.push-devices:empty{display:none}
.push-devices li{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--line)}
.push-devices span{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:500}
.push-devices small{display:block;color:var(--faint);font-size:11.5px;font-weight:400}
.ib-me i,.ib-person{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:var(--ink);color:var(--ground);font-size:11.5px;font-style:normal;font-weight:600;letter-spacing:.02em}

/* List */
.ib-main{display:grid;grid-template-columns:clamp(340px,30vw,400px) minmax(0,1fr);min-height:0;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}
.ib-list{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;min-height:0;background:var(--panel);border-right:1px solid var(--line)}
.ib-list-head{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:16px 16px 12px;border-bottom:1px solid var(--line)}
.ib-list-title{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ib-list-title h1{display:flex;align-items:center;margin:0;font-size:19px;letter-spacing:-.02em}
.ib-list-title h1 .ib-count,.ib-filter-select{display:none}
.ib-select{appearance:none;-webkit-appearance:none;min-width:0;height:30px;max-width:55%;text-overflow:ellipsis;padding:0 28px 0 10px;border:0;border-radius:8px;font:inherit;font-size:13px;color:var(--ink);cursor:pointer;background-color:var(--panel);box-shadow:inset 0 0 0 1px var(--line);background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 15px) 52%,calc(100% - 10px) 52%;background-size:5px 5px;background-repeat:no-repeat}
.ib-select:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.ib-filters{display:flex;width:100%}
.seg.ib-filters button{flex:1 1 auto;display:inline-flex;align-items:baseline;justify-content:center;gap:4px;padding:5px 2px;font-size:12.5px}
.ib-n{font-size:11.5px;font-weight:500;color:var(--faint);font-variant-numeric:tabular-nums}
.ib-items{margin:0;padding:4px 8px calc(16px + env(safe-area-inset-bottom));overflow-y:auto;min-height:0}
.ib-group ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.ib-group li{margin:0}
.ib-group h2,.ib-fold{display:flex;align-items:center;gap:6px;margin:0;padding:14px 10px 6px;font:600 12.5px/1.3 var(--body);letter-spacing:0;color:var(--muted)}
.ib-fold{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;padding:14px 10px 6px;font:600 12.5px/1.3 var(--body);color:var(--muted);cursor:pointer;border-radius:8px}
.ib-fold svg{width:13px;height:13px;transition:transform .15s}
.ib-fold[aria-expanded="false"] svg{transform:rotate(-90deg)}
.ib-fold:hover{color:var(--ink)}
.ib-fold:focus-visible{outline:2px solid var(--accent)}
.ib-empty{margin:0;padding:28px 16px;text-align:center;color:var(--muted);font-size:13.5px}
.ib-item{all:unset;box-sizing:border-box;position:relative;display:grid;grid-template-columns:32px minmax(0,1fr);gap:11px;width:100%;padding:11px 12px 11px 14px;border-radius:12px;cursor:pointer}
.ib-item:hover{background:var(--soft)}
.ib-item.on{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent-line,var(--line))}
.ib-item:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.ib-dot{position:absolute;left:4px;top:23px;width:6px;height:6px;border-radius:50%;background:var(--accent)}
.ib-av{--tone:var(--s1);flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:color-mix(in srgb,var(--tone) 14%,var(--panel));color:color-mix(in srgb,var(--tone) 72%,var(--ink));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tone) 24%,transparent)}
.ib-av svg{width:16px;height:16px;stroke-width:1.8}
.ib-av.t2{--tone:var(--s2)}.ib-av.t3{--tone:var(--s3)}.ib-av.t4{--tone:var(--s4)}.ib-av.t5{--tone:var(--s5)}
.ib-av.lg{width:40px;height:40px;border-radius:11px}
.ib-av.lg svg{width:19px;height:19px}
.ib-it-main{display:grid;gap:2px;min-width:0}
.ib-it-top{display:flex;align-items:baseline;gap:6px;min-width:0;font-size:12.5px;color:var(--faint)}
.ib-it-top b{flex:none;font-size:13px;font-weight:600;color:var(--ink)}
.ib-it-host{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ib-it-top time{flex:none;font-variant-numeric:tabular-nums}
.ib-it-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.38;font-weight:500;color:var(--ink)}
.unread .ib-it-title{font-weight:650}
.ib-it-prev{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;color:var(--muted)}
.ib-it-prev:empty{display:none}
.ib-it-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin-top:5px;font-size:12px;color:var(--faint)}
.ib-it-meta:empty{display:none}
.ib-meta{display:inline-flex;align-items:center;gap:5px}
.ib-meta svg{width:13px;height:13px}
.ib-meta.full{color:var(--good);font-weight:500}
.ib-meta.warn{color:var(--warn);font-weight:500}
.ib-item.done{padding-block:9px}
.ib-item.done .ib-it-title{-webkit-line-clamp:1;font-weight:500;color:var(--muted)}
.ib-item.done .ib-it-prev{display:none}
.ib-keys{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0;padding:10px 16px;border-top:1px solid var(--line);font-size:11.5px;color:var(--faint)}
.ib-keys kbd{margin-right:2px;padding:0 4px}

/* Who are you? */
body.ib-pick-page{overflow:auto;background:var(--ground)}
.ib-pick{display:grid;align-content:center;gap:14px;width:min(420px,100%);min-height:100vh;min-height:100dvh;margin:0 auto;padding:calc(32px + env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) calc(32px + env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ib-pick-logo img{display:block;width:40px;height:40px}
.ib-pick h1{margin:6px 0 0;font-size:28px;letter-spacing:-.03em}
.ib-pick>p{margin:0;color:var(--muted);font-size:14.5px;line-height:1.5}
.ib-pick-list{list-style:none;display:grid;gap:8px;margin:8px 0 0;padding:0}
.ib-pick-btn{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border-radius:12px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);font-size:15px;cursor:pointer}
.ib-pick-btn .ib-person{width:36px;height:36px;font-size:13px}
.ib-pick-btn b{flex:1;font-weight:600}
.ib-pick-btn small{font-size:12px;color:var(--accent);font-weight:600}
.ib-pick-btn:hover{background:var(--soft)}
.ib-pick-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.ib-pick-btn[aria-current]{box-shadow:inset 0 0 0 1.5px var(--accent)}
.ib-pick-btn:disabled{opacity:.6;cursor:progress}
.ib-pick .ib-pick-err{color:var(--warn)}
.ib-pick .ib-pick-links{display:flex;gap:18px;font-size:13.5px}

/* Detail */
.ib-detail{display:flex;flex-direction:column;min-height:0;overflow-y:auto;background:var(--ground)}
.ib-detail:focus{outline:none}
.ib-none{margin:auto;padding:24px;color:var(--muted);text-align:center}
.ib-tool{position:sticky;top:0;z-index:6;display:flex;align-items:center;gap:4px;min-height:50px;padding:7px 20px 7px 28px;background:color-mix(in srgb,var(--ground) 86%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.ib-tool .icon-btn{min-width:34px;height:34px;padding:0;border-color:transparent;background:none}
.ib-tool .icon-btn:hover{background:var(--soft);border-color:var(--line)}
.ib-back{display:none!important}
.ib-pos{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;color:var(--faint);font-variant-numeric:tabular-nums}
.ib-pos b{font-weight:600;color:var(--ink)}
.ib-read{display:grid;align-content:start;gap:16px;flex:1 0 auto;width:100%;max-width:840px;margin:0 auto;padding:22px 32px 20px}
.ib-from{display:flex;align-items:center;gap:12px}
.ib-from-who{display:grid;line-height:1.35;min-width:0}
.ib-from-who b{font-size:14.5px;font-weight:600}
.ib-from-who span{font-size:13px;color:var(--faint);overflow-wrap:anywhere}
.ib-from-r{display:grid;justify-items:end;margin-left:auto;font-size:12.5px;line-height:1.45;color:var(--faint);white-space:nowrap;text-align:right}
.ib-read h1{max-width:32em;margin:0;font-size:23px;line-height:1.28;font-weight:620;letter-spacing:-.02em;text-wrap:pretty}
.ib-status{display:inline-flex;align-items:center;gap:6px;margin-top:-8px;font-size:13px;color:var(--muted)}
.ib-status svg{width:14px;height:14px}
.ib-status.warn{color:var(--warn);font-weight:500}
/* The brief: text keeps a reading measure; diagrams, charts, tables, code and images take the pane's width. */
.ib-brief{display:grid;gap:12px;min-width:0;font-size:14.5px;line-height:1.6}
.ib-brief>*{margin:0;min-width:0}
.ib-brief>:is(p,ul,ol,h3,h4,h5,blockquote){max-width:70ch}
.ib-brief :is(h3,h4,h5){margin-top:6px;font-size:15px;line-height:1.35}
.ib-brief :is(h4,h5){font-size:14.5px}
.ib-brief :is(ul,ol){padding-left:1.3em}
.ib-brief li+li,.ib-brief li>:is(ul,ol){margin-top:3px}
.ib-brief blockquote{padding-left:14px;border-left:3px solid var(--line);color:var(--muted)}
.ib-brief hr{width:100%;border:0;border-top:1px solid var(--line)}
.ib-brief a{color:var(--accent);overflow-wrap:anywhere}
.ib-brief :is(.figure,p) img{max-width:100%;height:auto;border:1px solid var(--line);border-radius:10px}
.ib-brief .figure img{display:block}
.ib-brief pre{font-size:12.5px}
.ib-brief .table-wrap table{font-size:13.5px}
.ib-brief .chart-card{padding:14px 14px 8px}
.ib-need{margin:0;padding:10px 14px;border-radius:10px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);font-size:14.5px;line-height:1.55}
.ib-need b{font-weight:600;color:var(--accent)}
.ib-banner{padding:11px 15px;border-radius:12px;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);font-size:14px;line-height:1.5}
.ib-banner b{display:block;font-weight:600}
.ib-banner.warn{background:var(--warn-soft);box-shadow:none}
.ib-banner.warn b{color:var(--warn)}
.ib-banner.info{background:var(--info-soft);box-shadow:none}
.ib-banner.info b{color:var(--info)}
.ib-banner.good{background:var(--good-soft);box-shadow:none}
.ib-banner.good b{color:var(--good)}

/* The kit's questions block, sized for the reading pane */
.ib-qs.kit-questions{display:grid;gap:14px}
.ib-qs .kit-q-list{display:grid;gap:14px}
.ib-qs .kit-q{margin:0;padding:16px 18px;scroll-margin-top:64px}
.ib-qs .kit-q-head{gap:4px 10px}
.ib-qs .kit-q-num{display:grid;place-items:center;min-width:24px;height:22px;margin-top:1px;border-radius:7px;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);font:600 11.5px/1 var(--body);color:var(--muted)}
.ib-qs .kit-q-head h3{margin:0;font:600 15.5px/1.42 var(--body);letter-spacing:-.01em}
.ib-qs .kit-q-opts,.ib-qs .kit-q-opts.n3{grid-template-columns:minmax(0,1fr);gap:8px;margin-top:12px}
.ib-qs .kit-q-opt{border-width:1px;border-radius:12px}
.ib-qs .kit-q-opt:hover{transform:none;background:var(--soft)}
.ib-qs .kit-q-opt.on{background:var(--panel)}
.ib-qs .kit-q-body{gap:5px;padding:12px 14px}
.ib-qs .kit-q-top b{font:600 14px/1.35 var(--body)}
.ib-qs .kit-q-top{flex-wrap:wrap;align-items:center}
.ib-qs .kit-q-radio{width:16px;height:16px}
.ib-qs .kit-q-sum{font-size:13.5px;padding-left:26px}
.ib-qs .kit-q-tags,.ib-qs .kit-q-pc{padding-left:26px}
.ib-qs .kit-q-pc{grid-template-columns:1fr 1fr;gap:2px 16px}
.ib-qs .kit-q-why{margin-top:10px}
.ib-qs .kit-q-foot{margin-top:12px;padding-top:12px;gap:10px 16px}
.ib-top .kit-style-toggle{display:none}
.ib-qs[inert] .kit-q{opacity:.72}
.ib-qs[inert] .kit-q-meta,.ib-qs[inert] .kit-q-note{display:none}

/* Review */
.ib-card,.ib-art{background:var(--panel);border-radius:var(--radius-lg);box-shadow:var(--shadow-sm),0 0 0 1px var(--line)}
.ib-art{display:grid;grid-template-columns:208px minmax(0,1fr);gap:20px;padding:14px}
.ib-thumb{display:grid;place-items:center;aspect-ratio:8/5;border-radius:10px;overflow:hidden;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);color:var(--faint);font:600 28px var(--display)}
.ib-thumb img{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
.ib-art-info{display:grid;align-content:center;justify-items:start;gap:6px;min-width:0}
.ib-art-slug{max-width:100%;overflow:hidden;text-overflow:ellipsis;font:12px var(--mono);color:var(--faint)}
.ib-art-info>b{font-size:17px;font-weight:620;letter-spacing:-.015em}
.ib-art-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin-bottom:6px;font-size:13px;color:var(--muted)}
.ib-art-meta svg{width:14px;height:14px}
.ib-card{display:grid;gap:12px;padding:16px 18px}
.ib-card h3{margin:0;font-size:15px;font-weight:600}
.ib-verdict{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ib-v{all:unset;box-sizing:border-box;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;column-gap:12px;padding:12px 14px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--line);cursor:pointer}
.ib-v:hover{background:var(--soft)}
.ib-v:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.ib-v svg{grid-row:span 2;box-sizing:content-box;width:18px;height:18px;padding:7px;border-radius:9px;stroke-width:1.9}
.ib-v b{font-size:14px;font-weight:600}
.ib-v small{font-size:12.5px;color:var(--faint)}
.ib-v.good svg{color:var(--good);background:var(--good-soft)}
.ib-v.warn svg{color:var(--warn);background:var(--warn-soft)}
.ib-v.on.good{box-shadow:inset 0 0 0 1.5px var(--good),0 0 0 3px var(--good-soft)}
.ib-v.on.warn{box-shadow:inset 0 0 0 1.5px var(--warn),0 0 0 3px var(--warn-soft)}
.ib-app textarea{box-sizing:border-box;width:100%;padding:10px 12px;border:0;border-radius:10px;background:var(--soft);box-shadow:inset 0 0 0 1px var(--line);font:inherit;font-size:14px;line-height:1.5;color:var(--ink);resize:vertical}
.ib-app textarea:focus,.ib-compose input:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--accent),0 0 0 3px var(--accent-soft)}

/* Thread */
.ib-thread{display:grid;gap:14px;margin-top:6px}
.ib-thread h2{display:flex;align-items:center;gap:12px;margin:0;font:600 13px/1.3 var(--body);letter-spacing:0;color:var(--muted)}
.ib-thread h2::after{content:"";flex:1;border-top:1px solid var(--line)}
.ib-thread ol{list-style:none;display:grid;gap:16px;margin:0;padding:0}
.ib-thread ol>li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:10px;margin:0}
.ib-thread .ib-person{width:32px;height:32px}
.ib-msg-h{display:flex;align-items:baseline;gap:8px;font-size:13px}
.ib-msg-h b{font-weight:600}
.ib-msg-h time,.ib-msg-h small{font-size:12px;color:var(--faint)}
.ib-bubble{margin-top:4px;padding:11px 14px;border-radius:4px 12px 12px 12px;background:var(--panel);box-shadow:var(--shadow-sm),0 0 0 1px var(--line);font-size:14px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
.ib-mine .ib-bubble{background:color-mix(in srgb,var(--accent-soft) 55%,var(--panel))}
.ib-bubble dl{display:grid;gap:8px;margin:0;white-space:normal}
.ib-bubble dt{font-size:12.5px;color:var(--faint)}
.ib-bubble dd{margin:0;font-weight:500}
.ib-bubble dd small{display:block;font-weight:400;color:var(--muted)}
.ib-steps{list-style:none;display:flex!important;flex-wrap:wrap;align-items:center;gap:4px 8px!important;margin:8px 0 0!important;padding:0;font-size:12px;color:var(--faint)}
.ib-steps li{display:inline-flex!important;align-items:center;gap:5px}
.ib-steps li+li::before{content:"";width:14px;border-top:1px solid var(--line-strong);margin-right:3px}
.ib-steps li.on{color:var(--good)}
.ib-steps svg{width:12px;height:12px;stroke-width:2.2}
.ib-steps li i{width:7px;height:7px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--line-strong)}
.ib-compose{display:flex;gap:8px;margin-left:42px}
.ib-compose input{flex:1;min-width:0;height:38px;padding:0 12px;border:0;border-radius:10px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);font:inherit;font-size:14px;color:var(--ink)}
.ib-compose .icon-btn{border-color:transparent;background:none}

/* Send bar: floats at the bottom of the reading pane */
.ib-bar{position:sticky;bottom:14px;z-index:6;display:flex;align-items:center;gap:8px;width:calc(100% - 64px);max-width:776px;margin:6px auto 14px;padding:10px 10px 10px 16px;border-radius:14px;background:var(--panel);box-shadow:var(--shadow)}
.ib-bar:empty{display:none}
.ib-bar-txt{flex:1 1 auto;display:grid;grid-template-columns:auto minmax(0,1fr);justify-content:start;align-items:baseline;gap:6px 8px;min-width:0;font-size:12.5px}
.ib-bar-txt b{font-size:13.5px;font-weight:600;white-space:nowrap}
.ib-bar-txt span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--faint)}
.ib-meter{grid-row:2;grid-column:1 / -1;display:block;width:180px;height:4px;border-radius:2px;background:var(--stage)}
.ib-meter i{display:block;height:100%;border-radius:inherit;background:var(--accent);transition:width .3s var(--ease)}
.ib-meter.full i{background:var(--good)}
.ib-bar .btn{flex:none;padding:8px 13px;font-size:13.5px}
.ib-bar .btn.primary,.ib-bar .btn.dark{background:var(--ink);border-color:var(--ink);color:var(--ground)}
.ib-bar .btn kbd{margin-left:2px;background:transparent;border-color:currentColor;color:inherit;opacity:.55}
.ib-bar.warn{box-shadow:var(--shadow),inset 0 0 0 1.5px var(--warn)}
.ib-bar.warn b{color:var(--warn)}
.ib-bar.quiet{box-shadow:var(--shadow-sm),0 0 0 1px var(--line)}

.ib-toast{position:fixed;z-index:50;left:16px;bottom:14px;width:max-content;display:flex;align-items:center;gap:14px;max-width:calc(100vw - 32px);padding:8px 8px 8px 16px;border-radius:12px;background:var(--ink);color:var(--ground);font-size:13.5px;box-shadow:var(--shadow);animation:ib-up .2s var(--ease)}
.ib-toast:not(:has(button)){padding-right:16px;min-height:34px;box-sizing:border-box}
.ib-toast[hidden]{display:none}
.ib-toast button{all:unset;padding:4px 10px;border-radius:8px;font-weight:600;cursor:pointer;background:color-mix(in srgb,var(--ground) 16%,transparent)}
.ib-toast button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@keyframes ib-up{from{opacity:0;translate:0 6px}}
@media (prefers-reduced-motion:reduce){.ib-app *,.ib-toast{animation:none!important;transition:none!important}}

/* Phones: the list or one item */
@media (max-width:760px){
  .ib-main{grid-template-columns:minmax(0,1fr)}
  .ib-list{border-right:0}
  .ib-detail{display:none}
  .ib-open .ib-list,.ib-open .ib-top{display:none}
  .ib-open .ib-detail{display:flex}
  .ib-open .ib-app{grid-template-rows:minmax(0,1fr)}
  .ib-app .ib-top{gap:10px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right))}
  .ib-tabs,.ib-top .brand span,.ib-me b,.ib-me small,.ib-search kbd,.ib-filters,.ib-keys,.ib-bar kbd{display:none}
  .ib-list-title h1 .ib-count{display:inline-grid}
  .ib-search{flex:1;width:auto;min-width:0}
  .ib-top .brand{flex:none}
  .ib-top .spacer{display:none}
  .ib-top .push,.ib-top .install{position:static}
  .push-panel,.install-hint{left:12px;right:12px;width:auto;top:calc(100% + 6px)}
  .ib-filter-select{display:block;width:100%;max-width:none;height:36px;font-size:14px}
  .ib-list-head{padding:14px 16px 12px}
  .ib-back{display:inline-grid!important;margin-right:2px}
  .ib-tool{padding:6px 12px 6px 6px}
  .ib-read{gap:14px;padding:16px 16px 8px}
  .ib-read h1{font-size:20px}
  .ib-qs .kit-q{padding:14px}
  .ib-verdict,.ib-qs .kit-q-pc{grid-template-columns:1fr}
  .ib-compose{margin-left:0}
  .ib-bar{flex-wrap:wrap;bottom:0;width:100%;max-width:none;margin:8px 0 0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0}
  .ib-bar-txt{flex-basis:100%}
  .ib-meter{width:100%}
  .ib-bar .btn{flex:1 1 0;justify-content:center}
  .ib-toast{top:calc(58px + env(safe-area-inset-top));bottom:auto;left:50%;transform:translateX(-50%)}
  .ib-art{grid-template-columns:104px minmax(0,1fr);gap:14px;padding:12px}
  .ib-art-info>b{font-size:15.5px}
  .ib-steps li+li::before{display:none}
  .ib-steps{gap:4px 12px}
}
/* The desktop app with its title bar overlay on (window-controls-overlay): the top bar is the title bar, clear of the
   window buttons, and drags the window everywhere but on its controls; it stays when a narrow window opens an item */
@media (display-mode:window-controls-overlay){
  .ib-app .ib-top{height:env(titlebar-area-height,33px);gap:10px;padding:0 calc(100vw - env(titlebar-area-x,0px) - env(titlebar-area-width,100vw) + 10px) 0 calc(env(titlebar-area-x,0px) + 10px);-webkit-app-region:drag;app-region:drag}
  .ib-top a,.ib-top button,.ib-top summary,.ib-top label,.ib-top select,.push-panel,.install-hint{-webkit-app-region:no-drag;app-region:no-drag}
  .ib-top .brand{gap:8px;font-size:13px}
  .ib-top .brand img{width:20px;height:20px}
  .ib-top .ib-tabs{padding:2px;margin-left:8px;border-radius:9px}
  .ib-top .ib-tabs a{padding:2px 10px;border-radius:7px;font-size:12.5px}
  .ib-top .ib-count{min-width:16px;height:16px;font-size:10px}
  .ib-top .ib-search{height:26px;border-radius:7px}
  .ib-top .ib-search kbd{display:none}
  .ib-top .icon-btn{min-width:28px;height:26px;padding:0 5px;border-radius:7px}
  .ib-top .icon-btn svg{width:15px;height:15px}
  .ib-me{font-size:12.5px}
  .ib-me i{width:22px;height:22px;font-size:9.5px}
  a.ib-me{padding:2px 8px 2px 2px}
  .ib-me small{display:none}
  .push-panel,.install-hint{top:calc(100% + 6px)}
  .ib-open .ib-top{display:flex}
  .ib-open .ib-app{grid-template-rows:auto minmax(0,1fr)}
}`;

export const inboxScript = String.raw`(() => {
  const $ = (selector, root) => (root || document).querySelector(selector);
  const PATHS = {
    term: '<path d="m3.5 5 3 3-3 3M8.5 11.5h4"/>',
    brace: '<path d="M6 3c-1.6 0-2 .6-2 2v1.2c0 .9-.5 1.6-1.4 1.8.9.2 1.4.9 1.4 1.8V11c0 1.4.4 2 2 2M10 3c1.6 0 2 .6 2 2v1.2c0 .9.5 1.6 1.4 1.8-.9.2-1.4.9-1.4 1.8V11c0 1.4-.4 2-2 2"/>',
    orbit: '<ellipse cx="8" cy="8" rx="6" ry="2.6" transform="rotate(-30 8 8)"/><circle cx="8" cy="8" r="1.6"/>',
    bot: '<rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 2.5V5M6 9h.01M10 9h.01"/>',
    back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>', up: '<path d="m4 10 4-4 4 4"/>', down: '<path d="m4 6 4 4 4-4"/>',
    check: '<path d="m3.5 8.5 3 3 6-7"/>', done: '<rect x="2.5" y="3" width="11" height="3" rx="1"/><path d="M3.5 6v6.5h9V6M6.5 8.5h3"/>',
    clock: '<circle cx="8" cy="8" r="5.6"/><path d="M8 5v3.2l2 1.3"/>', ext: '<path d="M9 3h4v4M13 3 7.5 8.5M11.5 9.5V13H3V4.5h3.5"/>',
    send: '<path d="M2.5 8h10M9 4l4 4-4 4"/>', chat: '<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/>',
    checks: '<path d="M12 4 4.7 11.3 1.3 8M14.7 6.7l-5 5-1-1"/>', fold: '<path d="m4 6 4 4 4-4"/>',
    approve: '<path d="m3.5 8.5 3 3 6-7"/>', changes: '<path d="M3 13h2.5L13 5.5 10.5 3 3 10.5V13Z"/>'
  };
  function icon(name) { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true">' + PATHS[name] + '</svg>'; return t.content.firstChild; }
  function h(tag, props) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'html') el.innerHTML = value; // only server-rendered, escaped HTML (briefHtml)
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const kid of [].slice.call(arguments, 2).flat(9)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  // Preview and search text: diagrams and charts carry their source in attributes, so only what reads as text counts.
  const textOf = html => { const t = document.createElement('template'); t.innerHTML = html || ''; return t.content.textContent.replace(/\s+/g, ' ').trim(); };

  /* Time */
  const MIN = 60000;
  function ago(iso) {
    const m = Math.round((Date.now() - Date.parse(iso)) / MIN), d = new Date(iso);
    if (m < 1) return 'now'; if (m < 60) return m + ' min'; if (m < 1440) return Math.round(m / 60) + ' h';
    return m < 10080 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  const agoLong = iso => { const a = ago(iso); return a === 'now' ? 'just now' : /(min|h)$/.test(a) ? a + ' ago' : a; };
  function until(iso) { const m = Math.round((Date.parse(iso) - Date.now()) / MIN); return m < 60 ? Math.max(m, 1) + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; }
  const isToday = iso => Boolean(iso) && new Date(iso).toDateString() === new Date().toDateString();
  const when = iso => (isToday(iso) ? 'today at ' : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' at ') + new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  /* Who */
  const agentName = a => /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(a) ? a.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ') : a;
  const nameOf = item => agentName(item.from.agent);
  // The session comes first: it tells apart several sessions of one agent in the same project.
  const origin = from => [from.session, from.machine, from.project].filter(Boolean).join(' · ');
  function avatar(from, large) {
    const a = from.agent.toLowerCase();
    let n = 0; for (const c of a) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    return h('span', { class: 'ib-av t' + (n % 5 + 1) + (large ? ' lg' : ''), 'aria-hidden': 'true' }, icon(/claude/.test(a) ? 'term' : /code|codex|cursor/.test(a) ? 'brace' : /gravity|gemini/.test(a) ? 'orbit' : 'bot'));
  }
  const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

  /* What this browser has opened (unread dots, "Updated" chips): per device, in localStorage. */
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('inbox-seen') || '{}') || {}; } catch {}
  const replies = item => item.thread.filter(e => e.role === 'agent').length;
  const finished = item => item.state === 'done' || item.state === 'expired';
  const unread = item => !finished(item) && (!seen[item.id] || seen[item.id][0] < item.version || seen[item.id][1] < replies(item));
  const updated = item => item.version > 1 && (!seen[item.id] || seen[item.id][0] < item.version);
  const before = {}; // id → the version this browser had seen before it opened a newer one (the Updated banner)
  function markSeen(item) { if (seen[item.id] && seen[item.id][0] < item.version) before[item.id] = seen[item.id][0]; seen[item.id] = [item.version, replies(item)]; try { localStorage.setItem('inbox-seen', JSON.stringify(seen)); } catch {} }

  /* Groups and filters */
  const closedAt = item => item.doneAt || (item.state === 'expired' ? item.expires : item.closesAfter) || item.updatedAt;
  const GROUPS = [
    { id: 'answer', label: 'Needs your answer', test: i => i.state === 'needs-you' && i.kind === 'question' },
    { id: 'review', label: 'To review', test: i => i.state === 'needs-you' && i.kind === 'review' },
    { id: 'fyi', label: 'FYI', test: i => i.state === 'needs-you' && i.kind === 'info' },
    { id: 'waiting', label: 'Waiting on agent', test: i => i.state === 'waiting' },
    { id: 'today', label: 'Done today', fold: true, test: i => finished(i) && isToday(closedAt(i)) },
    { id: 'earlier', label: 'Done earlier', fold: true, test: i => finished(i) && !isToday(closedAt(i)) }
  ];
  const FILTERS = [['all', 'All', 'Everything open'], ['answer', 'Answer', 'Needs your answer'], ['review', 'Review', 'To review'], ['fyi', 'FYI', 'FYI'], ['waiting', 'Waiting', 'Waiting on agent']];
  const groupOf = item => GROUPS.find(g => g.test(item));

  const S = { me: null, people: 1, items: [], counts: {}, filter: 'all', project: '', query: '', selected: null, folds: { today: false, earlier: false }, loaded: false };
  const phone = matchMedia('(max-width: 760px)');
  const byId = id => S.items.find(i => i.id === id);
  const haystack = item => (item.search ??= [item.title, item.need, textOf(item.briefHtml), item.from.agent, item.from.session, item.from.machine, item.from.project].join(' ').toLowerCase());
  // S.project: '' for everything, else the picked [project] or [project, session] as JSON.
  const inScope = item => { if (!S.project) return true; const [project, session] = JSON.parse(S.project); return item.from.project === project && (session === undefined || item.from.session === session); };
  const matches = item => inScope(item) && (!S.query || haystack(item).includes(S.query));
  function shownGroups() {
    return GROUPS.filter(g => S.filter === 'all' || g.id === S.filter).map(g => ({ group: g, items: S.items.filter(i => g.test(i) && matches(i)) }));
  }
  /** The items j/k and the arrows step through: what the list shows, folded groups left out. */
  const order = () => shownGroups().filter(x => !x.group.fold || S.folds[x.group.id]).flatMap(x => x.items);

  /* Header and list */
  function renderHeader() {
    const needs = S.counts['needs-you'] || 0;
    document.querySelectorAll('[data-count]').forEach(el => { el.textContent = needs; el.hidden = !needs; el.title = needs + ' need you'; });
    document.title = (needs ? '(' + needs + ') ' : '') + 'Inbox · Artifact Library';
    if ('setAppBadge' in navigator) (needs ? navigator.setAppBadge(needs) : navigator.clearAppBadge()).catch(() => {});
    if (S.me) {
      const who = [h('i', { 'aria-hidden': 'true' }, initials(S.me.name)), h('b', null, S.me.name)];
      // A server with more than one person: the person can switch (the picker, which moves this device's notifications).
      $('[data-me]').replaceChildren(S.people > 1
        ? h('a', { class: 'ib-me', href: '/inbox?switch', title: 'Switch person', 'aria-label': S.me.name + ', switch person' }, ...who, h('small', null, 'Switch person'))
        : h('span', { class: 'ib-me' }, ...who));
    }
    const open = S.items.filter(i => !finished(i)), count = id => id === 'all' ? open.filter(matches).length : S.items.filter(i => GROUPS.find(g => g.id === id).test(i) && matches(i)).length;
    $('[data-filters]').replaceChildren(...FILTERS.map(([id, label]) => h('button', { type: 'button', 'aria-pressed': String(S.filter === id), onclick: () => setFilter(id) }, label, h('span', { class: 'ib-n' }, count(id)))));
    $('[data-filter-select]').replaceChildren(...FILTERS.map(([id, , long]) => { const o = h('option', { value: id }, long + ' (' + count(id) + ')'); o.selected = S.filter === id; return o; }));
    // Each project, then its sessions when the project's items come from more than one.
    const scopes = [...new Set(S.items.map(i => i.from.project).filter(Boolean))].sort().flatMap(p => {
      const sessions = new Set(S.items.filter(i => i.from.project === p).map(i => i.from.session || ''));
      return [[[p], p], ...(sessions.size > 1 ? [...sessions].filter(Boolean).sort().map(s => [[p, s], p + ' · ' + s]) : [])];
    });
    const select = $('[data-project]');
    select.hidden = scopes.length < 2;
    select.replaceChildren(h('option', { value: '' }, 'All projects'), ...scopes.map(([scope, label]) => { const o = h('option', { value: JSON.stringify(scope) }, label); o.selected = o.value === S.project; return o; }));
  }
  function setFilter(id) { S.filter = id; renderHeader(); renderList(); }
  function meta(item) {
    const out = [], total = (item.questions || []).length;
    if (item.kind === 'question' && !finished(item)) out.push(h('span', { class: 'ib-meta' + (item.answered === total ? ' full' : '') }, item.answered === total ? icon('check') : null, (item.answered || 0) + ' of ' + total + ' answered'));
    if (item.state === 'needs-you' && item.expires) out.push(h('span', { class: 'ib-meta warn' }, icon('clock'), 'Stops waiting in ' + until(item.expires)));
    if (item.kind === 'info' && item.closesAfter && !finished(item)) out.push(h('span', { class: 'ib-meta' }, 'Closes by itself in ' + until(item.closesAfter)));
    if (item.kind === 'review' && item.comments) out.push(h('span', { class: 'ib-meta' }, icon('chat'), item.comments + ' comment' + (item.comments === 1 ? '' : 's')));
    if (item.state === 'waiting') out.push(h('span', { class: 'ib-meta' }, 'Waiting for ' + nameOf(item)));
    else if (item.state === 'needs-you' && item.thread.length && item.thread.at(-1).role === 'agent') out.push(h('span', { class: 'ib-meta' }, icon('chat'), nameOf(item) + ' replied'));
    if (updated(item) && !finished(item)) out.push(h('span', { class: 'tag info' }, 'Updated · v' + item.version));
    if (item.state === 'expired') out.push(h('span', { class: 'ib-meta' }, 'Expired'));
    else if (item.state === 'done') out.push(h('span', { class: 'ib-meta' }, (item.doneAt ? 'Done ' : 'Closed ') + when(closedAt(item))));
    if (item.archived) out.push(h('span', { class: 'ib-meta' }, 'Withdrawn'));
    return out;
  }
  function row(item) {
    return h('button', { type: 'button', class: 'ib-item' + (item.id === S.selected ? ' on' : '') + (unread(item) ? ' unread' : '') + (finished(item) ? ' done' : ''), 'data-id': item.id, 'aria-current': item.id === S.selected ? 'true' : null, onclick: () => select(item.id, 'push') },
      unread(item) ? h('span', { class: 'ib-dot' }, h('span', { class: 'ib-sr' }, 'Unread')) : null,
      avatar(item.from),
      h('span', { class: 'ib-it-main' },
        h('span', { class: 'ib-it-top' }, h('b', null, nameOf(item)), h('span', { class: 'ib-it-host' }, origin(item.from)), h('time', { datetime: item.updatedAt }, ago(item.updatedAt))),
        h('span', { class: 'ib-it-title' }, item.title),
        h('span', { class: 'ib-it-prev' }, textOf(item.briefHtml) || item.need),
        h('span', { class: 'ib-it-meta' }, meta(item))));
  }
  function renderList() {
    const host = $('[data-items]'), scroll = host.scrollTop, parts = [];
    for (const { group, items } of shownGroups()) {
      if (!items.length) continue;
      const head = group.fold
        ? h('button', { type: 'button', class: 'ib-fold', 'aria-expanded': String(S.folds[group.id]), onclick: () => { S.folds[group.id] = !S.folds[group.id]; renderList(); } }, icon('fold'), group.label, h('span', { class: 'ib-n' }, items.length))
        : h('h2', null, group.label, h('span', { class: 'ib-n' }, items.length));
      parts.push(h('section', { class: 'ib-group', 'aria-label': group.label }, head, !group.fold || S.folds[group.id] ? h('ul', null, items.map(i => h('li', null, row(i)))) : null));
    }
    if (!parts.length) parts.push(h('p', { class: 'ib-empty' }, !S.loaded ? 'Loading your inbox…' : S.query || S.project || S.filter !== 'all' ? 'Nothing here matches. Clear the search or show everything.' : 'Nothing needs you. When an agent asks you something, it shows up here.'));
    host.replaceChildren(...parts);
    host.scrollTop = scroll;
  }

  /* The open item */
  let view = null;
  const sending = new Map(); // item id → send that fires when its undo window closes
  const readOnly = item => finished(item) || item.archived;
  function select(id, history) {
    S.selected = id;
    if (history) {
      const path = id ? '/inbox/' + encodeURIComponent(id) : '/inbox';
      if (location.pathname !== path) window.history[history === 'push' ? 'pushState' : 'replaceState']({ fromList: history === 'push' && Boolean(id) }, '', path);
    }
    document.documentElement.classList.toggle('ib-open', Boolean(id) && /^\/inbox\/./.test(location.pathname));
    const item = byId(id);
    if (item) markSeen(item);
    renderList(); renderDetail();
    if (item) $('[data-detail]').focus({ preventScroll: true });
  }
  const sig = item => [item.version, item.state, item.thread.length, item.doneAt, item.archived].join();
  function teardown() { if (view && view.questions) view.questions.stop(); view = null; }
  function step(delta) {
    const list = order(), at = list.findIndex(i => i.id === S.selected);
    const next = list[at < 0 ? 0 : at + delta];
    if (next) select(next.id, phone.matches ? 'replace' : 'replace');
  }
  function renderDetail() {
    const pane = $('[data-detail]'), item = byId(S.selected);
    if (!item) {
      teardown();
      pane.replaceChildren(h('p', { class: 'ib-none' }, !S.loaded ? '' : S.selected ? 'This item is not in your inbox. It may have been removed, or it was sent to someone else.' : 'Pick a message on the left.'));
      if (S.selected && S.loaded) pane.prepend(toolbar(null));
      return;
    }
    const same = view && view.item.id === item.id && view.item.version === item.version;
    const scroll = pane.scrollTop;
    if (!same) { teardown(); view = { item, docs: [], progress: null, warn: false, seenVersion: before[item.id] || 0 }; }
    view.item = item;
    view.bar = h('div', { class: 'ib-bar' });
    view.thread = h('section', { class: 'ib-thread', 'aria-label': 'Conversation' });
    pane.replaceChildren(toolbar(item), article(item), view.bar);
    if (view.briefHost && !view.briefHost.dataset.wired) { view.briefHost.dataset.wired = '1'; Kit.wireBlocks(); Kit.wireCharts(); }
    paintThread(); paintBar();
    pane.scrollTop = same ? scroll : 0;
    view.sig = sig(item);
    if (!same) loadDocs();
  }
  function toolbar(item) {
    const list = order(), at = item ? list.findIndex(i => i.id === item.id) : -1, group = item && groupOf(item);
    const inGroup = group ? S.items.filter(i => group.test(i) && matches(i)) : [];
    return h('div', { class: 'ib-tool' },
      h('button', { type: 'button', class: 'icon-btn ib-back', 'aria-label': 'Back to the inbox', onclick: back }, icon('back')),
      h('span', { class: 'ib-pos' }, group ? [h('b', null, group.label), ' · ' + (inGroup.findIndex(i => i.id === item.id) + 1) + ' of ' + inGroup.length] : ''),
      item && !readOnly(item) ? h('button', { type: 'button', class: 'icon-btn', title: (item.kind === 'info' ? 'Mark read' : 'Mark done') + ' (e)', 'aria-label': item.kind === 'info' ? 'Mark read' : 'Mark done', onclick: markDone }, icon('done')) : null,
      item && item.kind !== 'review' ? h('a', { class: 'icon-btn', href: '/artifacts/' + item.slug + '/', target: '_blank', rel: 'noopener', title: 'Open as a page', 'aria-label': 'Open as a page' }, icon('ext')) : null,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous (k)', title: 'Previous (k)', disabled: at <= 0, onclick: () => step(-1) }, icon('up')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next (j)', title: 'Next (j)', disabled: at < 0 || at >= list.length - 1, onclick: () => step(1) }, icon('down')));
  }
  function back() { if (window.history.state && window.history.state.fromList) window.history.back(); else select(null, 'push'); }
  function article(item) {
    const name = nameOf(item), banners = [];
    if (item.archived) banners.push(h('div', { class: 'ib-banner warn' }, h('b', null, 'Withdrawn'), name + ' archived ' + (item.kind === 'review' ? 'the artifact' : 'this message') + '. Nothing you change here reaches it any more.'));
    else if (item.state === 'expired') banners.push(h('div', { class: 'ib-banner warn' }, h('b', null, 'This question expired'), name + ' stopped waiting ' + when(item.expires) + ' and went ahead without your answer.'));
    else if (item.state === 'done') banners.push(h('div', { class: 'ib-banner' }, h('b', null, item.doneAt ? 'Done' : 'Closed by itself'), (item.doneAt ? 'Marked done ' : 'Closed ') + when(closedAt(item)) + '.'));
    else if (view.seenVersion && view.seenVersion < item.version) banners.push(h('div', { class: 'ib-banner info' }, h('b', null, 'Updated to version ' + item.version), name + ' changed this since you last opened it. Your answers are kept.'));
    const status = item.state === 'needs-you' && item.expires ? h('span', { class: 'ib-status warn' }, icon('clock'), 'Stops waiting in ' + until(item.expires))
      : item.kind === 'info' && item.closesAfter && !finished(item) ? h('span', { class: 'ib-status' }, icon('clock'), 'Closes by itself in ' + until(item.closesAfter)) : null;
    return h('article', { class: 'ib-read' },
      h('div', { class: 'ib-from' }, avatar(item.from, true), h('div', { class: 'ib-from-who' }, h('b', null, name), h('span', null, origin(item.from))),
        h('div', { class: 'ib-from-r' }, h('time', { datetime: item.updatedAt, title: new Date(item.updatedAt).toLocaleString() }, agoLong(item.updatedAt)), h('span', null, 'To ' + S.me.name))),
      h('h1', null, item.title), status, banners,
      item.briefHtml ? briefBlock(item) : null,
      h('p', { class: 'ib-need' }, h('b', null, 'What I need from you'), ' ', item.need),
      item.kind === 'question' ? questionsBlock(item) : item.kind === 'review' ? reviewBlock(item) : null,
      view.thread);
  }

  /* The brief: server-rendered Markdown (escaped) with the kit's diagrams, charts, tables, code and images. Built once
     per version, so its diagrams and charts are drawn once and survive repaints of the pane. */
  function briefBlock(item) {
    if (!view.briefHost) view.briefHost = h('div', { class: 'ib-brief', html: item.briefHtml });
    return view.briefHost;
  }

  /* Questions: the kit's block, saving to the message's own artifact */
  function spec(item) {
    // Option images are relative to the message page.
    const local = src => /^(https?:)?\/\//.test(src) || src.startsWith('/') ? src : '/artifacts/' + item.slug + '/' + src.replace(/^\.\//, '');
    return (item.questions || []).map(q => !Array.isArray(q.options) ? q : { ...q, options: q.options.map(o => !o || !o.image ? o
      : { ...o, image: typeof o.image === 'string' ? local(o.image) : { ...o.image, src: local(String(o.image.src || '')) } }) });
  }
  function questionsBlock(item) {
    if (view.questionsHost) return view.questionsHost;
    if (!Kit.data.author()) Kit.data.setAuthor(S.me.name);
    const host = h('div', { class: 'ib-qs' });
    host.addEventListener('kit:answers', event => { if (!view || view.questionsHost !== host) return; const before = view.progress && view.progress.submitted; view.progress = event.detail; answered(event.detail); paintBar(); if (before || event.detail.submitted) paintThread(); });
    // "Answer saved · Undo": remember the answer an option click replaces (capture runs before the kit's handler).
    host.addEventListener('click', event => {
      const option = event.target.closest('.kit-q-opt'); if (!option || !view.questions) return;
      const id = option.closest('.kit-q').dataset.q, before = view.questions.answers()[id];
      view.undo = { id, before: before ? before.value : null, choice: option.dataset.opt };
    }, true);
    view.questions = Kit.questions(host, { questions: spec(item), slug: item.slug, agent: nameOf(item), heading: 3, nav: false, summary: false, toolbar: false });
    if (readOnly(item)) host.inert = true;
    view.questionsHost = host;
    return host;
  }
  function answered(detail) {
    const item = view.item;
    if (view.undo) {
      const { id, before, choice } = view.undo, now = detail.answers[id];
      if (now && now.value && now.value.choice === choice) {
        view.undo = null;
        const slug = item.slug, store = Kit.data.for(slug);
        toast('Answer saved', async () => { await (before ? store.set('answer.' + id, before) : store.remove('answer.' + id)); if (view && view.item.slug === slug) rebuildQuestions(); });
      }
    }
    if (item.answered !== detail.answered) { item.answered = detail.answered; const el = document.querySelector('.ib-item[data-id="' + item.id + '"] .ib-it-meta'); if (el) el.replaceChildren(...meta(item)); }
  }
  function rebuildQuestions() {
    const old = view.questionsHost; view.questions.stop(); view.questionsHost = null;
    old.replaceWith(questionsBlock(view.item));
  }

  /* Review: the artifact, a verdict and a comment (review.inbox), sent with Send (state.sent) */
  function reviewBlock(item) {
    const thumb = h('span', { class: 'ib-thumb', 'aria-hidden': 'true' }, item.title.slice(0, 1).toUpperCase());
    const info = h('span', { class: 'ib-art-meta' });
    fetch('/api/v1/artifacts/' + encodeURIComponent(item.slug), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(a => {
      if (!a) return;
      if (a.preview && a.preview.state === 'ready') thumb.replaceChildren(h('img', { src: a.previewUrl, alt: '' }));
      info.replaceChildren(...[h('span', { class: 'tag outline' }, 'v' + a.latestVersion), h('span', null, 'Published ' + agoLong(a.updatedAt)), item.comments ? h('span', { class: 'ib-meta' }, icon('chat'), item.comments + ' comment' + (item.comments === 1 ? '' : 's')) : null].filter(Boolean));
    }).catch(() => {});
    const card = h('div', { class: 'ib-art' }, thumb, h('span', { class: 'ib-art-info' }, h('span', { class: 'ib-art-slug' }, item.slug), h('b', null, item.title), info,
      h('a', { class: 'btn', href: '/artifacts/' + item.slug + '/', target: '_blank', rel: 'noopener' }, icon('ext'), 'Open artifact')));
    const doc = () => view.docs.find(d => d.key === 'review.inbox');
    const note = h('textarea', { rows: '3', placeholder: 'Comment for ' + nameOf(item) + ' (optional)', 'aria-label': 'Comment for ' + nameOf(item), disabled: readOnly(item) });
    const choose = verdict => saveReview({ verdict, note: note.value.trim() });
    const options = [['approved', 'good', 'approve', 'Approve', nameOf(item) + ' goes ahead'], ['changes', 'warn', 'changes', 'Request changes', 'Say what to change below']]
      .map(([verdict, tone, glyph, label, hint]) => h('button', { type: 'button', class: 'ib-v ' + tone, 'data-verdict': verdict, 'aria-pressed': 'false', disabled: readOnly(item), onclick: () => choose(verdict) }, icon(glyph), h('b', null, label), h('small', null, hint)));
    let timer;
    note.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { const d = doc(); if (d || note.value.trim()) saveReview({ verdict: d ? d.value.verdict : null, note: note.value.trim() }); }, 700); });
    view.paintReview = () => {
      const d = doc(), verdict = d && d.value && d.value.verdict;
      options.forEach(b => { const on = b.dataset.verdict === verdict; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      if (d && document.activeElement !== note) note.value = (d.value && d.value.note) || '';
    };
    view.chooseVerdict = n => options[n] && options[n].click();
    return [card, h('div', { class: 'ib-card' }, h('h3', null, 'Your verdict'), h('div', { class: 'ib-verdict', role: 'group', 'aria-label': 'Verdict' }, options), note)];
  }
  async function saveReview(value) {
    const item = view.item;
    if (!Kit.data.author()) Kit.data.setAuthor(S.me.name);
    try { const saved = await Kit.data.for(item.slug).set('review.inbox', { ...value, item: item.id }); if (view && view.item.id === item.id) { view.docs = view.docs.filter(d => d.key !== 'review.inbox').concat(saved); view.paintReview(); paintBar(); } }
    catch (error) { toast('Could not save: ' + error.message); }
  }

  /* Saved data of the open item (sends, verdicts), for the thread and the bar */
  async function loadDocs() {
    const item = view && view.item; if (!item) return;
    try {
      const r = await fetch('/api/v1/artifacts/' + encodeURIComponent(item.slug) + '/data', { cache: 'no-store' });
      if (!r.ok || !view || view.item.id !== item.id) return;
      const docs = (await r.json()).documents, sig = docs.map(d => d.key + d.revision).join();
      if (sig === view.docsSig) return;
      view.docs = docs; view.docsSig = sig;
      if (view.paintReview) view.paintReview();
      paintThread(); paintBar();
    } catch {}
  }
  /** The latest send on the open item: the questions' state.submitted, or state.sent on a review. */
  function lastSend() {
    const item = view.item;
    if (item.kind === 'question') return view.progress ? view.progress.submitted : view.docs.find(d => d.key === 'state.submitted');
    if (item.kind === 'review') return view.docs.find(d => d.key === 'state.sent');
    return null;
  }

  /* Thread */
  function steps(item, at) {
    const reply = item.thread.find(e => e.role === 'agent' && e.at > at), name = nameOf(item);
    return h('ul', { class: 'ib-steps' }, h('li', { class: 'on' }, icon('check'), 'Delivered'),
      reply ? h('li', { class: 'on' }, icon('check'), name + ' replied') : finished(item) ? null : h('li', null, h('i'), 'Waiting for ' + name));
  }
  function sentBody(item, send) {
    if (item.kind === 'review') {
      const d = view.docs.find(x => x.key === 'review.inbox'), v = d && d.value;
      return h('dl', null, h('dt', null, 'Verdict'), h('dd', null, v && v.verdict === 'approved' ? 'Approved' : v && v.verdict === 'changes' ? 'Changes requested' : 'No verdict', v && v.note ? h('small', null, v.note) : null));
    }
    const answers = view.progress ? view.progress.answers : {};
    const rows = (item.questions || []).flatMap(q => {
      const v = answers[q.id] && answers[q.id].value;
      return [h('dt', null, q.title), h('dd', null, !v ? 'Not answered' : v.type === 'text' ? v.text : v.choiceLabel, v && v.note ? h('small', null, v.note) : null)];
    });
    return h('dl', null, rows.length ? rows : h('dd', null, (send.value && send.value.answered) + ' answered'));
  }
  function paintThread() {
    if (!view || !view.thread) return;
    const item = view.item, name = nameOf(item), entries = item.thread.map(e => ({ ...e }));
    const send = lastSend();
    if (send) entries.push({ role: 'human', at: send.updatedAt, send });
    entries.sort((a, b) => (a.at < b.at ? -1 : 1));
    const list = entries.map(e => e.role === 'agent'
      ? h('li', null, avatar(item.from), h('div', null, h('div', { class: 'ib-msg-h' }, h('b', null, agentName(e.author)), e.session ? h('small', null, e.session) : null, h('time', { datetime: e.at }, agoLong(e.at))), h('div', { class: 'ib-bubble' }, e.text)))
      : h('li', { class: 'ib-mine' }, h('span', { class: 'ib-person', 'aria-hidden': 'true' }, initials(S.me.name)), h('div', null,
          h('div', { class: 'ib-msg-h' }, h('b', null, 'You'), h('time', { datetime: e.at }, agoLong(e.at)), e.send ? h('span', { class: 'tag good' }, 'Sent to ' + name) : null),
          h('div', { class: 'ib-bubble' }, e.send ? sentBody(item, e.send) : e.text), steps(item, e.at))));
    const input = h('input', { type: 'text', placeholder: 'Reply to ' + name, 'aria-label': 'Reply to ' + name, maxlength: '10000' });
    const form = h('form', { class: 'ib-compose', onsubmit: event => { event.preventDefault(); reply(input); } }, input, h('button', { type: 'submit', class: 'icon-btn', 'aria-label': 'Send reply' }, icon('send')));
    const keep = view.thread.querySelector('.ib-compose input');
    view.thread.replaceChildren(...[h('h2', null, 'Conversation'), list.length ? h('ol', null, list) : null, readOnly(item) ? null : form].filter(Boolean));
    if (keep && keep.value) { input.value = keep.value; if (document.activeElement === keep) input.focus(); }
    if (!list.length && readOnly(item)) view.thread.replaceChildren();
  }
  async function reply(input) {
    const text = input.value.trim(), item = view.item; if (!text) return;
    input.disabled = true;
    try {
      const r = await fetch('/api/v1/inbox/items/' + encodeURIComponent(item.id) + '/thread', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'HTTP ' + r.status);
      input.value = ''; toast('Reply sent to ' + nameOf(item));
      await refresh();
    } catch (error) { toast('Could not send: ' + error.message); }
    finally { input.disabled = false; }
  }

  /* The bar at the bottom: progress and Send, or what happens next */
  function bar(cls, title, hint, meter, buttons) {
    view.bar.className = 'ib-bar' + (cls ? ' ' + cls : '');
    view.bar.replaceChildren(h('div', { class: 'ib-bar-txt' }, h('b', null, title), h('span', null, hint), meter), ...buttons.filter(Boolean));
  }
  const key = k => h('kbd', null, k);
  function paintBar() {
    if (!view || !view.bar) return;
    const item = view.item, name = nameOf(item);
    const doneButton = label => h('button', { type: 'button', class: 'btn dark', onclick: markDone }, icon('done'), label, key('e'));
    if (readOnly(item)) { view.bar.replaceChildren(); view.bar.className = 'ib-bar'; return; }
    if (sending.has(item.id)) return bar('quiet', 'Sending to ' + name + '…', 'You can still undo it', null, [h('button', { type: 'button', class: 'btn', onclick: () => sending.get(item.id).cancel() }, 'Undo')]);
    if (item.kind === 'info') return bar('', 'No answer needed', item.closesAfter ? 'Closes by itself in ' + until(item.closesAfter) : 'Marking it read only tells ' + name + ' you saw it', null, [doneButton('Mark read')]);
    const send = lastSend(), lastReply = item.thread.filter(e => e.role === 'agent').at(-1);
    const replied = send && lastReply && lastReply.at > send.updatedAt;
    if (item.kind === 'review') {
      const d = view.docs.find(x => x.key === 'review.inbox'), verdict = d && d.value && d.value.verdict;
      const fresh = !send || (d && d.updatedAt > send.updatedAt) || (send.updatedAt < item.updatedAt && !replied);
      if (!fresh) return bar('', replied ? name + ' replied' : 'Sent to ' + name, replied ? 'Nothing else is needed from you' : 'It has your verdict', null, [doneButton('Mark done')]);
      return bar('', verdict === 'approved' ? 'Approved' : verdict === 'changes' ? 'Changes requested' : 'No verdict yet', 'Saved; ' + name + ' gets it when you send', null,
        [h('button', { type: 'button', class: 'btn primary', disabled: !verdict, onclick: () => sendNow(false) }, icon('send'), 'Send to ' + name, key('↵'))]);
    }
    const p = view.progress || { answered: item.answered || 0, total: (item.questions || []).length, answers: {} };
    const changed = send && Object.values(p.answers).some(d => d.updatedAt > send.updatedAt);
    const stale = send && send.updatedAt < item.updatedAt && !(lastReply && lastReply.at === item.updatedAt);
    if (send && !changed && !stale) return bar('', replied ? name + ' replied' : 'Sent to ' + name, replied ? 'Nothing else is needed from you' : p.answered + ' of ' + p.total + ' answered; reply below if you want to add something', null, [doneButton('Mark done')]);
    const open = p.total - p.answered;
    if (view.warn && open) return bar('warn', open + (open === 1 ? ' question is' : ' questions are') + ' not answered', name + ' gets ' + (open === 1 ? 'it' : 'them') + ' as unanswered', null,
      [h('button', { type: 'button', class: 'btn', onclick: () => { view.warn = false; paintBar(); const q = $('.ib-qs .kit-q-state[data-state="open"]'); if (q) q.closest('.kit-q').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, 'Keep answering'),
       h('button', { type: 'button', class: 'btn dark', onclick: () => sendNow(true) }, 'Send anyway', key('↵'))]);
    const recommendable = (item.questions || []).some(q => q.type !== 'text' && q.recommended && !(p.answers[q.id] && p.answers[q.id].value && p.answers[q.id].value.choice));
    bar('', p.answered + ' of ' + p.total + ' answered', changed ? 'Changes not sent yet' : 'Answers save as you go', h('span', { class: 'ib-meter' + (open ? '' : ' full'), 'aria-hidden': 'true' }, h('i', { style: 'width:' + (p.total ? Math.round(p.answered / p.total * 100) : 0) + '%' })),
      [recommendable ? h('button', { type: 'button', class: 'btn', onclick: acceptAll }, icon('checks'), phone.matches ? 'Accept all' : 'Accept all recommended') : null,
       h('button', { type: 'button', class: 'btn primary', onclick: () => sendNow(false) }, icon('send'), (changed ? 'Send changes to ' : 'Send to ') + name, key('↵'))].filter(Boolean));
  }
  async function acceptAll() {
    const n = await view.questions.acceptAll();
    toast(n ? 'Picked the recommended option for ' + n + (n === 1 ? ' question' : ' questions') : 'Every question already has an answer');
  }
  /** Send after a short undo window: the questions' "I'm done" (state.submitted), or Send to agent (state.sent) for a review. */
  function sendNow(force) {
    const item = view.item, name = nameOf(item);
    if (item.kind === 'question' && !force && view.progress && view.progress.answered < view.progress.total) { view.warn = true; paintBar(); return; }
    view.warn = false;
    const questions = view.questions, author = Kit.data.author() || S.me.name;
    const write = item.kind === 'question' ? () => questions.finish(true) : () => Kit.data.for(item.slug).set('state.sent', { at: new Date().toISOString(), author, changes: 1 });
    const entry = {
      fire: async () => { clearTimeout(entry.timer); sending.delete(item.id); try { await write(); toast('Sent to ' + name); } catch (error) { toast('Could not send: ' + error.message); } await refresh(); },
      cancel: () => { clearTimeout(entry.timer); sending.delete(item.id); hideToast(); if (view && view.item.id === item.id) paintBar(); }
    };
    entry.timer = setTimeout(entry.fire, 5000);
    sending.set(item.id, entry);
    toast('Sending to ' + name + '…', entry.cancel, 5000);
    paintBar();
  }
  addEventListener('pagehide', () => sending.forEach(entry => entry.fire()));
  async function markDone() {
    const item = view && view.item; if (!item || readOnly(item)) return;
    try {
      const r = await fetch('/api/v1/inbox/items/' + encodeURIComponent(item.id) + '/done', { method: 'POST' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      toast(item.kind === 'info' ? 'Marked read' : 'Marked done');
      const list = order(), next = list[list.findIndex(i => i.id === item.id) + 1];
      await refresh();
      if (next && !phone.matches) select(next.id, 'replace');
    } catch (error) { toast('Could not mark it done: ' + error.message); }
  }

  /* Toast */
  let toastTimer;
  function hideToast() { $('[data-toast]').hidden = true; }
  function toast(text, undo, ms) {
    const el = $('[data-toast]');
    el.replaceChildren(...[h('span', null, text), undo ? h('button', { type: 'button', onclick: () => { hideToast(); undo(); } }, 'Undo') : null].filter(Boolean));
    el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, ms || (undo ? 6000 : 3500));
  }

  /* Loading */
  async function refresh() {
    let r; try { r = await fetch('/api/v1/inbox', { cache: 'no-store' }); } catch { return; }
    if (r.status === 401) { location.reload(); return; }
    if (!r.ok) return;
    const data = await r.json();
    S.me = data.user; S.items = data.items; S.counts = data.counts; S.loaded = true;
    if (!S.selected && !phone.matches) { const first = order()[0]; if (first) S.selected = first.id; }
    const item = byId(S.selected), changed = !view || !item || view.item.id !== item.id || view.sig !== sig(item);
    if (item) markSeen(item); // what is open counts as read, also when an agent replies while it is open
    renderHeader(); renderList();
    if (changed) renderDetail();
    else { view.item = item; loadDocs(); }
  }
  function route() {
    const match = /^\/inbox\/([^/]+)$/.exec(location.pathname);
    S.selected = match ? decodeURIComponent(match[1]) : (phone.matches ? null : (order()[0] || {}).id || null);
    document.documentElement.classList.toggle('ib-open', Boolean(match));
    const item = byId(S.selected); if (item) markSeen(item);
    renderList(); renderDetail();
  }
  addEventListener('popstate', () => { if (!view || location.pathname !== '/inbox/' + encodeURIComponent(view.item.id)) route(); });
  phone.addEventListener('change', route);

  /* Keys: j/k move, 1–4 pick, e done, Enter send, / search */
  addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    const target = event.target, typing = target.closest && target.closest('input, textarea, select, [contenteditable]');
    if (event.key === 'Escape' && typing) { target.blur(); return; }
    if (typing) return;
    if (event.key === '/') { event.preventDefault(); $('[data-search]').focus(); return; }
    if (event.key === 'j' || event.key === 'k') { event.preventDefault(); step(event.key === 'j' ? 1 : -1); return; }
    if (!view) return;
    if (event.key === 'e') { event.preventDefault(); markDone(); return; }
    if (/^[1-9]$/.test(event.key) && !readOnly(view.item)) {
      if (view.chooseVerdict) { view.chooseVerdict(Number(event.key) - 1); return; }
      const current = (target.closest && target.closest('.ib-qs .kit-q')) || ($('.ib-qs .kit-q-state[data-state="open"]') || {}).closest?.('.kit-q') || $('.ib-qs .kit-q');
      const option = current && current.querySelectorAll('.kit-q-opt')[Number(event.key) - 1];
      if (option) { event.preventDefault(); option.click(); option.focus({ preventScroll: true }); }
      return;
    }
    if (event.key === 'Enter' && !(target.closest && target.closest('button, a, .kit-q-opt'))) {
      const primary = view.bar && (view.bar.querySelector('.btn.dark:last-child') || view.bar.querySelector('.btn.primary'));
      if (primary && !primary.disabled && !sending.has(view.item.id) && /^Send/.test(primary.textContent)) { event.preventDefault(); primary.click(); }
    }
  });
  $('[data-search]').addEventListener('input', event => { S.query = event.target.value.trim().toLowerCase(); renderHeader(); renderList(); });
  $('[data-project]').addEventListener('change', event => { S.project = event.target.value; renderHeader(); renderList(); });
  $('[data-filter-select]').addEventListener('change', event => setFilter(event.target.value));

  // In the installed app a new tab would leave the app: this server's pages open in place, and the artifact toolbar
  // leads back (its Back, Library and Inbox).
  document.addEventListener('click', event => {
    const link = event.target.closest && event.target.closest('a[target="_blank"]');
    if (!link || event.defaultPrevented || !(matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches || navigator.standalone === true)) return;
    if (new URL(link.href, location.href).origin === location.origin) { event.preventDefault(); location.assign(link.href); }
  });

  route();
  refresh().then(route);
  fetch('/api/v1/me', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(me => { if (me) { S.people = me.users.length; renderHeader(); } }).catch(() => {});
  setInterval(() => { if (!document.hidden) refresh(); }, 8000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();`;
