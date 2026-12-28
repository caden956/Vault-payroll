import { keyFrom, open, seal, unb64 } from './crypto.js';
import { bias, esc, inline, md, readTable, sections, trigger } from './render.js';
import { context, visual } from './visuals.js';

const REPO = 'caden956/Vault-payroll', BRANCH = 'briefs-data', DATA = 'briefs-data-v1';
const $ = s => document.querySelector(s), app = $('#app'), bar = $('#bar');
const LS = { get: k => { try { return localStorage.getItem('briefs.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('briefs.' + k, v); } catch {} }, del: k => { try { localStorage.removeItem('briefs.' + k); } catch {} } };
const S = { key: null, index: null, view: 'read', task: LS.get('task'), item: null, tab: 0, offline: false, msg: '' };
const loaded = new Map();
let seen = {}; try { seen = JSON.parse(LS.get('seen') || '{}'); } catch {}

/* Data */
async function grab(path, fresh) {
  const cache = await caches.open(DATA), id = new Request('./data/' + path);
  if (!fresh) { const hit = await cache.match(id); if (hit) return hit.text(); }
  // The API is up to date within a minute; raw can lag five minutes, so it is the fallback.
  const tries = [[`https://api.github.com/repos/${REPO}/contents/${path}?ref=${BRANCH}`, { Accept: 'application/vnd.github.raw+json' }], [`https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path}`, {}]];
  for (const [u, headers] of tries) try {
    const r = await fetch(u, { headers, cache: 'no-cache', signal: AbortSignal.timeout(9000) });
    if (r.ok) { const t = await r.text(); await cache.put(id, new Response(t)); if (fresh) S.offline = false; return t; }
  } catch {}
  const old = await cache.match(id);
  if (!old) throw new Error('offline');
  if (fresh) S.offline = true;
  return old.text();
}
async function refresh() {
  const x = await open(S.key, await grab('index.enc', true));
  const changed = !S.index || x.updated !== S.index.updated;
  S.index = x;
  if (!x.tasks.some(t => t.id === S.task)) S.task = x.tasks[0]?.id;
  if (changed) prune();
  return changed;
}
async function prune() {
  const keep = new Set(S.index.items.map(i => i.id + '.enc')), c = await caches.open(DATA);
  for (const r of await c.keys()) { const n = r.url.split('/').pop(); if (n !== 'index.enc' && !keep.has(n)) c.delete(r); }
}
async function item(id) {
  if (!loaded.has(id)) loaded.set(id, await open(S.key, await grab(`items/${id}.enc`)));
  return loaded.get(id);
}

/* Helpers */
const latest = t => S.index.items.find(i => i.task === t);
const nyDay = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const fmt = (d, o) => new Date(d).toLocaleString('en-GB', o);
const stamp = d => `${fmt(d, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/New_York' })}, ${fmt(d, { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' })} ET / ${fmt(d, { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' })} SGT`;
const tone = b => /long/i.test(b?.dir) ? 'long' : /short/i.test(b?.dir) ? 'short' : '';
const call = b => b.conv ? `${b.dir} ${b.conv}` : b.dir;
const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
const taskOf = id => S.index.tasks.find(t => t.id === id);

/* Views */
function gauge(n, was) {
  let s = '';
  for (let i = -7; i <= 7; i++) s += `<i${i === was && was !== n ? ' data-was' : ''}${(n > 0 && i > 0 && i <= n) || (n < 0 && i < 0 && i >= n) || (!n && !i) ? ' class="on"' : ''}></i>`;
  return `<div class="gauge" role="img" aria-label="ES score ${signed(n)} on a scale of −7 to +7">${s}</div><div class="ends"><span>Short</span><span>Score ${signed(n)} of 7${was != null && was !== n ? `, was ${signed(was)}` : ''}</span><span>Long</span></div>`;
}
function hero(it, b, main) {
  if (b) {
    const [es, ...rest] = b, trig = trigger(main);
    return `<p class="when">${stamp(it.at)}</p><div class="lead"><div class="big"><small>${esc(es.name)}</small>${esc(call(es))}</div>${rest.map(r => `<div class="nq"><small>${esc(r.name)}${r.score == null ? '' : ' ' + signed(r.score)}${r.was != null && r.was !== r.score ? `, was ${signed(r.was)}` : ''}</small>${esc(call(r))}</div>`).join('')}</div>${es.score == null ? '' : gauge(es.score, es.was)}${trig ? `<p class="trig"><b>Trigger</b>${inline(trig)}</p>` : ''}`;
  }
  return `<p class="when">${stamp(it.at)}</p><h1 class="head">${inline(it.headline || it.title)}</h1>`;
}
const mode = () => `<button class="mode" data-act="mode">${asText() ? 'Charts' : 'Full text'}</button>`;
const asText = () => LS.get('mode') === 'text';
function body(it, b) {
  const src = it.tabs[S.tab]?.md || '', secs = sections(src), text = asText(), ctx = context(it.tabs[0]?.md || '', b);
  const many = secs.filter(s => s.title).length > 1;
  let first = true;
  return secs.map(s => {
    let t = s.body;
    if (S.tab === 0 && b && /^bias$/i.test(s.title)) { t = (readTable(t)?.rest ?? t).replace(/^.*\*\*Trigger:?\*\*.*$/im, ''); if (!t.trim()) return ''; s = { title: 'The read', body: t }; }
    const html = text ? md(t) : visual(t, s.title || it.tabs[S.tab].name, ctx);
    if (!s.title) return `<div class="${many ? 'intro' : ''}">${html}</div>`;
    if (!many) return `<h3>${inline(s.title)}</h3>${html}`;
    // Charts on the main tab start open, because they read at a glance.
    const k = `open.${it.task}.${s.title}`, pref = LS.get(k), on = pref ? pref === '1' : first || ((S.tab === 0 || secs.length < 5) && !text && /<figure|class="tl"/.test(html)); first = false;
    return `<details data-k="${esc(k)}"${on ? ' open' : ''}><summary>${inline(s.title)}</summary><div>${html}</div></details>`;
  }).join('');
}
const offline = () => S.offline ? '<button class="note" data-act="refresh"><span>Offline. Showing the last sync</span><span>Retry</span></button>' : '';
async function read() {
  const t = taskOf(S.task), meta = S.item ? S.index.items.find(i => i.id === S.item) : latest(S.task);
  const chips = `<div class="chips">${S.index.tasks.map(x => { const l = latest(x.id); return `<button data-task="${esc(x.id)}" aria-pressed="${x.id === S.task}">${esc(x.short || x.name)}${l && seen[x.id] !== l.id && x.id !== S.task ? '<i aria-label="new"></i>' : ''}</button>`; }).join('')}</div>`;
  if (!t) return page('<div class="hero"><div class="in"><h1 class="head">No tasks yet</h1></div></div>');
  if (!meta) return page(`<div class="hero">${chips}<div class="in"><p class="when">${esc(t.schedule || '')}</p><h1 class="head">No report yet</h1></div></div>${offline()}<div class="body"><p>${t.enabled ? 'The next run will show up here.' : 'This task is paused in Claude, so nothing is coming until it is turned back on.'}</p></div>`);
  let it;
  try { it = await item(meta.id); } catch { return page(`<div class="hero">${chips}<div class="in"><h1 class="head">${esc(meta.title)}</h1></div></div><div class="body"><p>This report isn't saved on your phone. Connect to the internet and open it again.</p></div>`); }
  if (S.view !== 'read' || S.task !== meta.task) return;
  const main = it.tabs[0]?.md || '', b = bias(main);
  if (latest(S.task)?.id === meta.id) { seen[S.task] = meta.id; LS.set('seen', JSON.stringify(seen)); }
  // A later bias from another task on the same New York day replaces this one, so point to it.
  const newer = b && S.index.items.find(i => i.bias && i.task !== meta.task && i.at > meta.at && nyDay(i.at) === nyDay(meta.at));
  const old = latest(S.task)?.id !== meta.id;
  page(`<div class="hero">${chips}<div class="in">${hero(it, b, main)}</div></div>
    ${newer ? `<button class="note" data-item="${esc(newer.id)}"><span>Newer: ${esc(newer.headline)}</span><span>Open</span></button>` : ''}
    ${old ? `<button class="note" data-task="${esc(S.task)}"><span>You're reading an older report</span><span>Latest</span></button>` : ''}
    ${offline()}
    ${it.tabs.length > 1 ? `<div class="tools"><div class="seg">${it.tabs.map((x, i) => `<button data-tab="${i}" aria-pressed="${i === S.tab}">${esc(x.name)}</button>`).join('')}</div>${mode()}</div>` : ''}
    <div class="body">${body(it, b)}</div>${it.tabs.length > 1 ? '' : `<div class="tools">${mode()}</div>`}`, tone(b?.[0]));
}
function history() {
  const days = {};
  for (const i of S.index.items) (days[nyDay(i.at)] ||= []).push(i);
  page(`<div class="page"><h1>History</h1>${Object.values(days).map(l => `<h2>${fmt(l[0].at, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/New_York' })}</h2>${l.map(i => `<button class="row" data-item="${esc(i.id)}"><div><b>${esc(i.headline || i.title)}</b><span>${esc(taskOf(i.task)?.short || taskOf(i.task)?.name || '')}, ${fmt(i.at, { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' })} ET</span></div></button>`).join('')}`).join('') || '<p class="help">Reports collect here after each run.</p>'}</div>`);
}
async function setup() {
  const sub = await subscription(), linked = sub && LS.get('linked') === sub.endpoint;
  const can = 'PushManager' in window && 'Notification' in window;
  if (S.view !== 'setup') return;
  page(`<div class="page"><h1>Tasks</h1>${S.index.tasks.map(t => `<button class="row" data-task="${esc(t.id)}"><div><b>${esc(t.name)}</b><span>${esc(t.schedule || '')}</span></div><em class="${t.enabled ? 'up' : ''}">${t.enabled ? 'On' : 'Paused'}</em></button>`).join('')}
    <p class="help">The list updates itself each time a task reports. To pause or resume one, ask Claude.</p>
    <h2>Notifications</h2>
    ${!can ? '<p>Add Briefs to your Home Screen and open it from there to turn these on.</p>' : S.link ? `<p><b>Last step:</b> tap Copy, then paste this link code to Claude.</p><div class="copy" id="link"><pre>${esc(S.link.slice(0, 30))}…</pre><button type="button" data-act="copylink">Copy</button></div>` : linked ? '<p>Allowed on this iPhone. If alerts are not arriving, send Claude a new link code.</p><button class="btn alt" data-act="notify">Show link code</button>' : '<p>Get an alert when a report is ready. Tapping it opens the report here.</p><button class="btn" data-act="notify">Turn on notifications</button>'}
    ${S.msg ? `<p class="help" role="status">${esc(S.msg)}</p>` : ''}
    <h2>App</h2><p>Last synced ${stamp(S.index.updated)}</p><button class="btn alt" data-act="refresh">Sync now</button><button class="btn alt" data-act="lock">Forget code on this phone</button></div>`);
}
function lock(err) {
  bar.hidden = true; delete document.documentElement.dataset.tone;
  app.innerHTML = `<form class="lock"><img src="icon-180.png" alt=""><h1>Briefs</h1><p>Paste the access code Claude gave you. You only do this once.</p><input id="code" aria-label="Access code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXXX-XXXXX-…"><button class="btn">Open</button>${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}</form>`;
}
const tint = () => { const c = getComputedStyle(document.documentElement).getPropertyValue('--field').trim(); document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = c; }); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', tint);
function page(html, t = '') {
  bar.hidden = false; document.documentElement.dataset.tone = t; app.innerHTML = html;
  bar.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', b.dataset.view === S.view));
  tint();
  const on = $('.chips [aria-pressed=true]'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 18;
}
const draw = () => S.view === 'read' ? read() : S.view === 'history' ? history() : setup();
function show(id) {
  const i = S.index.items.find(x => x.id === id);
  if (i) { S.task = i.task; S.item = latest(i.task).id === id ? null : id; } else S.item = null;
  S.view = 'read'; S.tab = 0; scrollTo(0, 0); return draw();
}

/* Notifications */
const subscription = async () => { try { return await (await navigator.serviceWorker?.ready)?.pushManager?.getSubscription(); } catch { return null; } };
async function notify() {
  try {
    if (await Notification.requestPermission() !== 'granted') { S.msg = 'Notifications are blocked. Allow them in iPhone Settings, Notifications, Briefs.'; return setup(); }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(S.index.vapid) });
    S.link = 'briefs-link:' + await seal(S.key, sub.toJSON());
    LS.set('linked', sub.endpoint);
    S.msg = '';
    await setup(); $('#link')?.scrollIntoView({ block: 'center' });
  } catch (e) { S.msg = 'Could not turn on notifications: ' + e.message; setup(); }
}

/* Events */
app.addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#code').value;
  S.key = await keyFrom(code);
  try { await refresh(); LS.set('code', code); S.view = 'read'; await draw(); }
  catch (x) { lock(x.message === 'offline' ? "Can't reach your reports. Check your connection and try again." : "That code doesn't match. Copy the whole code and try again."); }
});
app.addEventListener('toggle', e => { if (e.target.dataset?.k && e.isTrusted) LS.set(e.target.dataset.k, e.target.open ? '1' : '0'); }, true);
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.view) { S.view = d.view; S.item = null; S.msg = ''; scrollTo(0, 0); draw(); }
  else if (d.item) show(d.item);
  else if (d.task) { S.task = d.task; LS.set('task', d.task); S.item = null; S.tab = 0; S.view = 'read'; scrollTo(0, 0); draw(); }
  else if (d.tab) { S.tab = +d.tab; draw(); }
  else if ('copy' in d) { try { await navigator.clipboard.writeText(b.previousElementSibling.textContent); b.textContent = 'Copied'; } catch { b.textContent = 'Hold to copy'; } }
  else if (d.pick) { const f = b.closest('figure'); f.querySelectorAll('[data-pick]').forEach(x => x.setAttribute('aria-pressed', x === b)); f.querySelectorAll('[data-panel]').forEach(x => { x.hidden = x.dataset.panel !== d.pick; }); }
  else if (d.act === 'mode') { LS.set('mode', asText() ? 'charts' : 'text'); draw(); }
  else if (d.act === 'notify') notify();
  // iOS only allows a copy straight from a tap, so nothing is awaited before this.
  else if (d.act === 'copylink') navigator.clipboard.writeText(S.link).then(() => { b.textContent = 'Copied'; }, () => { b.previousElementSibling.textContent = S.link; b.textContent = 'Hold to copy'; });
  else if (d.act === 'refresh') { b.disabled = true; try { await refresh(); } catch {} draw(); }
  else if (d.act === 'lock') { LS.del('code'); await caches.delete(DATA); location.reload(); }
});
navigator.serviceWorker?.addEventListener('message', async e => { if (e.data?.open != null && S.key) { try { await refresh(); } catch {} show(e.data.open); } });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !S.index) return;
  navigator.clearAppBadge?.().catch(() => {});
  try { if (await refresh()) draw(); } catch {}
});

/* Start */
navigator.serviceWorker?.register('sw.js');
navigator.clearAppBadge?.().catch(() => {});
const code = LS.get('code');
if (!code) lock();
else {
  S.key = await keyFrom(code);
  const want = new URLSearchParams(location.search).get('i');
  if (want) window.history.replaceState(null, '', './');
  try {
    // Show the saved copy straight away, then sync.
    const c = await (await caches.open(DATA)).match(new Request('./data/index.enc'));
    if (c && !want) { S.index = await open(S.key, await c.text()); if (!taskOf(S.task)) S.task = S.index.tasks[0]?.id; await draw(); }
    const changed = await refresh();
    if (want) await show(want); else if (changed || S.offline) await draw();
  } catch (x) { if (!S.index) lock(x.message === 'offline' ? "Can't reach your reports. Check your connection and reopen." : 'Your saved code no longer works. Paste the new one.'); }
}
