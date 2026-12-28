// Draws a report instead of printing it. Every figure is read from the report's own text, nothing is estimated.
// Anything that doesn't parse cleanly stays as text, and each figure keeps its source under "Details".
import { esc, inline, md, readTable, sections } from './render.js';

const NUM = /([+−–-]?)\s*[$~≈]*\s*([+−–-]?)(\d[\d,]*(?:\.\d+)?)/;
export const val = s => { const m = String(s ?? '').match(NUM); return m ? (/[−–-]/.test(m[1] + m[2]) ? -1 : 1) * +m[3].replace(/,/g, '') : null; };
const plain = s => String(s ?? '').replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
const words = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const pct = x => (Math.max(0, Math.min(1, x)) * 100).toFixed(2) + '%';
const dirOf = v => v > 0 ? 'up' : v < 0 ? 'dn' : 'nil';
const nice = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const details = (raw, label = 'Details') => `<details class="src"><summary>${label}</summary><div>${md(raw)}</div></details>`;
const fig = (html, raw, label) => `<figure>${html}${raw ? details(raw, label) : ''}</figure>`;

/* Text: cut at a natural break and keep the rest one tap away */
const balanced = s => (s.match(/\*\*/g) || []).length % 2 === 0 && (s.match(/[([]/g) || []).length === (s.match(/[)\]]/g) || []).length;
export function clip(text) {
  const t = text.trim();
  if (plain(t).length > 100) for (const [re, max, min] of [[/; |[.?] (?=[A-Z*"])| — /g, 150, 32], [/, /g, 130, 70]])
    for (const m of t.matchAll(re)) {
      const a = t.slice(0, m.index) + (m[0][0] === '?' ? '?' : ''), b = t.slice(m.index + m[0].length);
      if (plain(a).length >= min && plain(a).length <= max && plain(b).length >= 28 && balanced(a)) return `<details class="more"><summary><span>${inline(a)}</span> <u>more</u></summary><div>${inline(b)}</div></details>`;
    }
  return inline(t);
}

/* "Label: rest", with or without bold. Times such as 05:30 are not mistaken for a label. */
function lead(s) {
  let m = s.match(/^\*\*([^*]{1,60}?)(?:[:.]\*\*|\*\*[:.])\s*(.*)$/s);
  if (m && m[2]) return [m[1], m[2]];
  m = s.match(/^((?:\d{1,2}:\d{2}|[^:*]){2,64}?):\s+(.+)$/s);
  return m && plain(m[1]).split(/\s+/).length <= 9 ? [m[1], m[2]] : ['', s];
}
// Splits outside brackets, and never inside a number such as 6,995.75.
function split(s, re) {
  const out = []; let d = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') d++; else if (c === ')') d = Math.max(0, d - 1);
    const m = !d && s.slice(i).match(re);
    if (m) { out.push(cur); cur = ''; i += m[0].length - 1; } else cur += c;
  }
  return [...out, cur].map(x => x.trim()).filter(Boolean);
}

/* Bars about zero. rows: { name, v, text } */
function bars(rows, { signed = true, ref } = {}) {
  const vs = rows.filter(r => r.v != null).map(r => r.v);
  const lo = Math.min(0, ...vs), hi = Math.max(0, ref ?? 0, ...vs), span = hi - lo || 1, z = -lo / span;
  return `<ul class="bars">${rows.map(r => {
    const w = r.v == null ? 0 : Math.abs(r.v) / span, l = r.v < 0 ? z - w : z;
    return `<li><span>${inline(r.name)}</span><i class="t" style="--z:${pct(z)}">${r.v ? `<b class="${signed ? dirOf(r.v) : r.cls || 'mk'}${r.v < 0 ? ' l' : ''}" style="left:${pct(l)};width:${pct(w)}"></b>` : ''}${ref != null ? `<s style="left:${pct((ref - lo) / span)}"></s>` : ''}</i><em>${inline(r.text)}</em></li>`;
  }).join('')}</ul>`;
}

/* Moves written in a sentence: "MU +3.5%", "S&P 6,893.46 (−1.30%)", "10Y 4.84% (−2 bp)" */
const NAME = "([A-Za-z0-9&][\\w&.'’/ −-]{0,34}?)", MOVE = '([+−-]\\d[\\d,.]*)\\s?(%|bp|pp)(?![\\w])';
const A = new RegExp(`^(?:and )?${NAME}\\s+[~]?${MOVE}(?:\\s+to\\s+[+−-][\\d.]+\\s?(?:%|bp|pp))?\\s*(?:\\([^()]*\\))?\\.?$`);
const B = new RegExp(`^(?:and )?${NAME}\\s+[~]?\\$?[+−-]?\\d[\\d,.]*(?:%|\\s?pts)?\\s*\\(([^()]*)\\)\\.?$`);
const NOTNAME = /\b(is|was|came|vs|from|after|now|or|by|to|if|at|core|consensus|prior|headline|control|odds)\b/i;
const VS = /^(?:about )?(?:([A-Z][A-Za-z ]{1,24}?)\s+)?~?(\d[\d,]*)\s+(?:S&P\s+)?(advancers|up|new (?:52-week )?highs?)\s*(?:vs\.?|\/)\s*~?(\d[\d,]*)\s+(decliners|down|new (?:52-week )?lows?)\s*(\([^()]*\))?\.?$/i;
// Returns the charts, the words they don't cover, and whether a chart dropped a side note.
function numbers(text) {
  const by = {}, seen = new Set(), rest = [], pairs = []; let used = 0, note = false;
  for (const s of split(plain(text), /^(?:[,;]\s+|\.\s+(?=[A-Z])|\s·\s)/)) {
    const p = s.match(VS);
    if (p && val(p[2]) + val(p[4])) { pairs.push(p); used += s.length; note ||= !!p[6]; continue; }
    let m = s.match(A), name, v, u;
    if (m) { [, name, v, u] = m; note ||= /\(|\sto\s/.test(s); }
    else if ((m = s.match(B))) { const k = m[2].match(new RegExp(MOVE + '\\s*(?:$|,|;)')); if (k) { name = m[1]; v = k[1]; u = k[2]; note = true; } }
    if (!name || NOTNAME.test(name) || name.split(/\s+/).length > 4 || seen.has(name)) { rest.push({ s }); continue; }
    seen.add(name); used += s.length;
    const row = { name: words(name.trim().replace(/^premarket\s+/i, '')), v: val(v), text: v + (u === '%' ? '%' : ' ' + u), s, u };
    (by[u] ||= []).push(row); rest.push(row);
  }
  let html = '';
  for (const [u, rows] of Object.entries(by)) if (rows.length >= 3) { html += bars(rows, { signed: u !== 'bp' }); rows.forEach(r => { r.done = true; }); } else rows.forEach(r => { used -= r.s.length; });
  html += pairs.map(([, who, a, x, b, y]) => `<div class="vs"><div><span>${esc(who ? who + ' ' : '')}${esc(a)} ${esc(x)}</span><span>${esc(b)} ${esc(y)}</span></div><p>${val(a) ? `<b class="up" style="flex:${val(a)}"></b>` : ''}${val(b) ? `<b class="dn" style="flex:${val(b)}"></b>` : ''}</p></div>`).join('');
  // A chart may only stand in for a sentence that is mostly numbers. An argument stays an argument.
  return html && used >= plain(text).length * .4 ? { html, note, rest: rest.filter(r => !r.done).map(r => r.s).join('; ') } : null;
}

/* Price levels to scale, highest at the top */
function ladder(levels) {
  const L = [...levels].sort((a, b) => b.v - a.v), hi = L[0].v, span = hi - L.at(-1).v;
  if (L.length < 2 || !span) return '';
  const y = L.map(l => (hi - l.v) / span), lab = [...y], gap = .24;
  for (let i = 1; i < lab.length; i++) lab[i] = Math.max(lab[i], lab[i - 1] + gap);
  if (lab.at(-1) > 1) { lab[lab.length - 1] = 1; for (let i = lab.length - 2; i >= 0; i--) lab[i] = Math.min(lab[i], lab[i + 1] - gap); }
  const z = L.findIndex(l => /zero|flip/i.test(l.name)), side = (t, h, c) => `<div class="zone ${c}" style="top:${pct(t)};height:${pct(h)}"></div>`;
  return `<div class="ladder">${z > 0 ? side(0, y[z], 'pos') : ''}${z >= 0 && z < L.length - 1 ? side(y[z], 1 - y[z], 'neg') : ''}${L.map((l, i) => `<i style="top:${pct(y[i])}"></i><p style="top:${pct(lab[i])}"><b>${esc(l.text)}</b><span>${esc(l.name)}</span></p>`).join('')}${L.slice(1).map((l, i) => lab[i + 1] - lab[i] > .3 ? `<small style="top:${pct((lab[i] + lab[i + 1]) / 2)}">${nice(L[i].v - l.v)} pts</small>` : '').join('')}</div>${z >= 0 ? '<p class="key"><i class="pos"></i>Positive gamma<i class="neg"></i>Negative gamma</p>' : ''}`;
}
const LEVEL = /(call wall|put wall|zero gamma|gamma flip)/i;
function gammaLevels(text) {
  const out = [];
  for (const m of plain(text).matchAll(/(call wall|put wall|zero gamma)\s*[:=]?\s*~?(\d[\d,]*(?:\.\d+)?)/gi)) out.push({ name: words(m[1].toLowerCase()), v: val(m[2]), text: m[2] });
  return out;
}

/* Tables. Each returns HTML, or null to keep the plain table. */
const col = (h, re) => h.findIndex(x => re.test(x));
function tableViz(t, raw, ctx) {
  const h = t.head.map(plain), R = t.rows.map(r => r.map(plain));
  if (!R.length) return `<p class="empty">Nothing logged yet.</p>`;

  if (/driver/i.test(h[0])) {
    const e = col(h, /evidence|note|why/i), cs = h.map((_, i) => i).filter(i => i && i !== e);
    if (!R.every(r => cs.every(i => /^[+−-]?\d$|unverified|^[—–-]?$/i.test(r[i] || '')))) return null;
    return fig(`<div class="matrix" style="--n:${cs.length}"><div class="mh"><span></span>${cs.map(i => `<span>${esc(h[i])}</span>`).join('')}</div>${R.map(r => {
      const c = `<span>${esc(r[0].replace(/^\d+\.\s*/, ''))}${r.some(x => /unverified/i.test(x)) ? '<small>unverified</small>' : ''}</span>${cs.map(i => { const v = val(r[i]); return `<b class="${v == null ? 'nil' : dirOf(v)}">${v == null ? '?' : v > 0 ? '+1' : v < 0 ? '−1' : '0'}</b>`; }).join('')}`;
      return e > 0 && r[e] ? `<details class="mr"><summary>${c}</summary><div>${inline(t.rows[R.indexOf(r)][e])}</div></details>` : `<div class="mr"><div>${c}</div></div>`;
    }).join('')}</div><p class="key"><i class="up"></i>Supports long<i class="dn"></i>Supports short<i class="nil"></i>Neutral</p><p class="key">Tap a row for the evidence.</p>`);
  }

  const share = col(h, /share|weight|alloc/i), target = col(h, /target/i);
  if (share > 0 && target > 0) {
    const pl = col(h, /p&l|p\/l|gain|return/i), value = col(h, /value|amount/i);
    if (!R.some(r => val(r[share]) != null)) return null;
    const cur = value > 0 && (h[value].match(/\(([^)]{1,4})\)/) || [])[1] || '';
    const max = Math.max(...R.flatMap(r => [val(r[share]) || 0, val(r[target]) || 0])) * 1.08 || 1;
    return fig(`<ul class="alloc">${R.map(r => { const s = val(r[share]), g = val(r[target]); return `<li><p><b>${esc(r[0])}</b><span>${esc(r[share])}</span></p><i class="t">${s ? `<b class="mk" style="left:0;width:${pct(s / max)}"></b>` : ''}${g != null ? `<s style="left:${pct(g / max)}"></s>` : ''}</i><p><small>${value > 0 && r[value] ? esc((/^\d/.test(r[value]) ? cur : '') + r[value]) : ''}</small>${g == null ? '' : `<small>target ${esc(r[target])}</small>`}${pl > 0 && val(r[pl]) != null ? `<small class="${dirOf(val(r[pl]))}">${esc(r[pl])}</small>` : ''}</p></li>`; }).join('')}</ul>`, raw);
  }

  if (/^level/i.test(h[0]) && R.some(r => /high|low/i.test(r[0]))) {
    let out = '';
    for (let c = 1; c < h.length && c < 4; c++) {
      const g = new Map();
      for (const r of R) {
        const k = r[0].replace(/\b(high|low)s?\b/gi, '').replace(/\s*[/–&-]\s*(?=$|\()/g, ' ').replace(/\s+/g, ' ').trim(), n = [...(r[c] || '').matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(m => ({ v: val(m[0]), t: m[0] }));
        if (n.length) g.set(k, [...(g.get(k) || []), ...n]);
      }
      const G = [...g].filter(([, n]) => n.length === 2).map(([k, n]) => { n.sort((a, b) => a.v - b.v); return [k, n[0].v, n[1].v, `${n[0].t} to ${n[1].t}`]; });
      if (G.length < 2) continue;
      const now = ctx.now?.[h[c]], all = [...G.flatMap(x => [x[1], x[2]]), ...(now ? [now] : [])], lo = Math.min(...all), sp = Math.max(...all) - lo || 1, p = v => pct(.02 + .96 * (v - lo) / sp);
      out += `<div class="ranges"><h4>${esc(h[c])}${now ? `<span>now ${nice(now)}</span>` : ''}</h4>${G.map(([k, a, b, x]) => `<p><span>${esc(words(k))}</span><span>${esc(x)}</span></p><i class="t"><b class="mk r" style="left:${p(a)};width:${pct(.96 * (b - a) / sp)}"></b>${now ? `<s style="left:${p(now)}"></s>` : ''}</i>`).join('')}</div>`;
    }
    return out ? fig(out + (ctx.now ? '<p class="key"><i class="mk"></i>Low to high<i class="ref"></i>Now, from the snapshot</p>' : ''), raw) : null;
  }

  const right = col(h, /^right$/i), wrong = col(h, /^wrong$/i);
  if (right > 0 && wrong > 0) {
    const calls = col(h, /^calls$/i), flat = col(h, /^flat$/i), rate = col(h, /rate/i);
    if (R.every(r => !val(r[calls]))) return fig('<p class="empty">No graded calls yet. Bars fill toward the 30 calls needed to trust a rate.</p>', raw);
    return fig(R.map(r => { const n = val(r[calls]) || 0, full = Math.max(30, n); return `<div class="hit"><p><span>${esc(r[0])}</span><span>${n ? `${esc(r[rate])} of ${n}` : 'none yet'}</span></p><i class="t">${[[right, 'up'], [wrong, 'dn'], [flat, 'nil']].map(([c, k]) => { const v = val(r[c]) || 0; return v ? `<b class="${k}" style="flex:0 0 ${pct(v / full)}"></b>` : ''; }).join('')}</i></div>`; }).join('') + '<p class="key"><i class="up"></i>Right<i class="dn"></i>Wrong<i class="nil"></i>Flat. Full width is 30 calls.</p>', raw);
  }
  if (/^date/i.test(h[0]) && col(h, /result/i) > 0) {
    const sides = ['ES', 'NQ'].filter(s => h.some(x => x.startsWith(s + ' ')));
    return fig(`<div class="log">${R.map(r => `<div><b>${esc(r[0])}</b>${sides.map(s => {
      const cs = h.map((x, i) => [x, i]).filter(([x]) => x.startsWith(s + ' ')), g = re => cs.find(([x]) => re.test(x))?.[1], call = cs.filter(([x, i]) => /\d{1,2}:\d{2}/.test(x) && r[i]).at(-1);
      const res = r[g(/result/i)] || '', mv = r[g(/move/i)] || '', v = call ? val(r[call[1]]) : null;
      return `<p><small>${s}</small><i class="${v == null || /neutral/i.test(r[call[1]]) ? 'nil' : dirOf(v)}"></i><span>${esc(call ? r[call[1]] : 'no call')}</span><em>${esc(mv)} ${/right/i.test(res) ? '✓ ' : /wrong/i.test(res) ? '✗ ' : ''}${esc(res)}</em></p>`;
    }).join('')}</div>`).join('')}</div>`, raw);
  }

  if (/^time/i.test(h[0])) {
    const cv = col(h, /consensus/i), more = h.map((_, i) => i).filter(i => i > 1 && i !== cv);
    // "Hot → ES | Hot → NQ | Soft → ES | Soft → NQ" becomes one small grid, a column per contract.
    const out = more.map(i => [i, ...h[i].split(/\s*→\s*/)]), whens = [...new Set(out.map(x => x[1]))], whos = [...new Set(out.map(x => x[2]))];
    const both = whos.length > 1 && out.every(x => x.length === 3);
    const grid = r => both ? `<div class="out"><small></small>${whos.map(w => `<small>${esc(w)}</small>`).join('')}${whens.map(t => `<small>${esc(t)}</small>${whos.map(w => { const c = out.find(x => x[1] === t && x[2] === w); return `<span>${esc(c ? r[c[0]] : '')}</span>`; }).join('')}`).join('')}</div>`
      : `${more.map(i => r[i] ? `<span class="sc"><small>${esc(h[i].replace(/\s*→\s*/, ' → '))}</small>${esc(r[i])}</span>` : '').join('')}`;
    return fig(`<ol class="tl">${R.map(r => {
      const m = cv > 0 && r[cv].match(/^([^(]*?\d[^(]*?)(?:\([^)]*\))?\s+vs\.?\s+(.+)$/i), a = m && val(m[1]), b = m && val(m[2]);
      const arrow = m && a != null && b != null ? (a > b ? '▲ ' : a < b ? '▼ ' : '= ') : '';
      return `<li><time>${esc(r[0])}</time><div><b>${esc(r[1])}</b>${cv > 0 && r[cv] ? `<span>${arrow}${m ? `<strong>${esc(m[1].trim())}</strong> vs ${esc(m[2])}` : esc(r[cv])}</span>` : ''}${grid(r)}</div></li>`;
    }).join('')}</ol>${cv > 0 ? '<p class="key">Consensus vs prior. ▲ above, ▼ below the prior.</p>' : ''}`);
  }

  const mv = col(h, /^(move|change)/i), lv = col(h, /^level/i);
  if (mv > 0 && lv > 0) {
    const get = r => { const m = r[mv].match(/([+−-]\s?[\d,.]+)\s?%/) || r[mv].match(/([+−-]\s?[\d,.]+)\s?(bp)/); return m && [val(m[1]), m[2] ? 'bp' : '%']; };
    const grp = { a: [], v: [], bp: [], x: [] };
    for (const r of R) { const g = get(r); grp[!g ? 'x' : g[1] === 'bp' ? 'bp' : /vix|vxn/i.test(r[0]) ? 'v' : 'a'].push({ name: `**${r[0].replace(/\s*\(.*\)$/, '')}** ${r[lv]}`, v: g ? g[0] : null, text: g ? `${g[0] > 0 ? '+' : g[0] < 0 ? '−' : ''}${Math.abs(g[0])}${g[1] === 'bp' ? ' bp' : '%'}` : r[mv] }); }
    return fig(Object.entries(grp).filter(([, g]) => g.length).map(([k, g]) => bars(g, { signed: k === 'a' })).join(''), raw);
  }

  // Any other table: one bar chart per numeric column, picked with a tap.
  const cols = h.map((x, i) => i).filter(i => i && !/close|price|level|source|note/i.test(h[i]) || (i && /close/i.test(h[i]) && R.some(r => /%/.test(r[i])))).filter(i => R.filter(r => /^[~≈]?[+−-]?\$?\d[\d,.]*\s?(%|bp|pp|×|x)/.test(r[i] || '')).length >= Math.max(2, R.length / 2));
  if (!cols.length || R.length < 3) return null;
  const panel = i => {
    const x = R.some(r => /\d\s?[×x]/.test(r[i])), rows = R.map((r, k) => { const v = /^[~≈]?[+−-]?\$?\d/.test(r[i] || '') ? val(r[i]) : null; return { name: r[0].replace(/\s*\(.*\)$/, ''), v, text: v == null ? (/verified/i.test(r[i]) ? 'not verified' : 'n/a') : r[i].replace(/\s*\(.*\)$/, '').replace(/\s+to\s.*$/, ''), cls: x && v >= 1.5 ? 'hv' : 'mk' }; });
    return bars(rows, { signed: !x, ref: x ? 1 : undefined }) + (x ? '<p class="key"><i class="ref"></i>1× is a normal day</p>' : '');
  };
  const first = Math.max(0, cols.findIndex(i => /1d/i.test(h[i])));
  return fig(`${cols.length > 1 ? `<div class="pick">${cols.map((i, k) => `<button type="button" data-pick="${k}" aria-pressed="${k === first}">${esc(h[i])}</button>`).join('')}</div>` : ''}${cols.map((i, k) => `<div data-panel="${k}"${k === first ? '' : ' hidden'}>${panel(i)}</div>`).join('')}`, raw);
}

/* Lists */
const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\w*\\s\\d{1,2}\\s[A-Z][a-z]{2}', CLOCK = '~?\\d{1,2}:\\d{2}(?:\\s?[–-]\\s?\\d{1,2}:\\d{2})?(?:\\s(?:ET|SGT))?';
const WHEN = new RegExp(`^(?:(${DAY}):?\\s?)?(${CLOCK})?(?:\\s*(\\([^)]*\\)))?:?\\s+(.+)$`, 's');
const NEXT = new RegExp(`^(?:\\s·\\s|\\.\\s+(?=${DAY})|;\\s+(?=~?\\d{1,2}:\\d{2}))`);
function timeline(items) {
  const rows = [], notes = []; let timed = 0;
  for (const it of items) {
    const segs = split(plain(it).replace(/^Next:\s*/, ''), NEXT), at = x => { const m = x.match(WHEN); return m && (m[1] || m[2]) ? m : null; };
    if (!at(segs[0])) { notes.push(it); continue; }
    for (const s of segs) { const m = at(s); if (m) timed++; rows.push(m ? [m[1], m[2], m[3], m[4]] : ['', '', '', s]); }
  }
  if (timed < 2) return null;
  return `<ol class="tl">${rows.map(([d, c, x, t]) => `<li><time>${[d, c].filter(Boolean).map(v => `<span>${esc(v)}</span>`).join('')}${x ? `<small>${esc(x.slice(1, -1))}</small>` : ''}</time><div>${clip(words(t))}</div></li>`).join('')}</ol>${notes.length ? listViz(notes, false, '', {}) : ''}`;
}
function scenarios(items, raw) {
  const read = (t, s) => { const m = t.match(new RegExp(`\\b${s}:\\s*([^—.,;–]{3,48})`)); return m && m[1].trim(); };
  const cls = p => { const u = /positive|support|\bup\b|higher|bullish/i.test(p), d = /negative|pressure|\bdown\b|lower|bearish/i.test(p); return u && !/neutral|mixed/i.test(p) && !d ? 'up' : d && !u && !/neutral|mixed/i.test(p) ? 'dn' : 'nil'; };
  const R = items.map(i => { const t = plain(i), m = t.match(/^([^(:]{2,24}?)\s*[(:]/); return m && [m[1], read(t, 'ES'), read(t, 'NQ'), i]; });
  if (R.length < 2 || !R.every(r => r && r[1] && r[2])) return null;
  return `<div class="scen"><div><span></span><span>ES</span><span>NQ</span></div>${R.map(r => `<details><summary><b>${esc(r[0])}</b>${[r[1], r[2]].map(p => `<span class="${cls(p)}">${esc(words(p))}</span>`).join('')}</summary><div>${inline(r[3])}</div></details>`).join('')}</div><p class="key">Tap a row for the full scenario.</p>`;
}
const mark = l => /^(for\b|upgrade|bull|best long|why long|long case)/i.test(l) ? 'up' : /^(against|downgrade|bear|best short|why short|short case)/i.test(l) ? 'dn' : /^(flip|wrong|invalid|proves|proven)/i.test(l) ? 'flip' : '';
function item(raw, ctx) {
  const [l, t] = lead(raw), k = plain(l), L = l ? `<b class="ld ${mark(k)}">${esc(words(k))}</b>` : '';
  if (/^bias$/i.test(k) && ctx.b) return '';
  if (/^yields?$/i.test(k)) {
    const m = plain(t).match(/(\d+Y)\s+([\d.]+)%\s*(?:\(([^)]*)\))?(.*?)key level\s*:?\s*([\d.]+)%(.*)$/i);
    if (m) { const d = Math.round((+m[2] - +m[5]) * 1000) / 10, s = Math.max(10, Math.abs(d) * 1.2); return `${L}${fig(`<div class="gap"><p><strong>${esc(m[1])} ${esc(m[2])}%</strong><span>${esc(m[3] || '')}</span></p><i class="t"><b class="mk" style="left:${pct(d < 0 ? .5 + d / s / 2 : .5)};width:${pct(Math.abs(d) / s / 2)}"></b><s style="left:50%"></s></i><p><span>${d ? `${Math.abs(d)} bp ${d > 0 ? 'above' : 'below'} the key level` : 'At the key level'}</span><span>key ${esc(m[5])}%</span></p></div>`, /\w{3}/.test(m[4] + m[6]) ? raw : '')}`; }
  }
  if (/gamma/i.test(k)) { const g = gammaLevels(t), h = g.length > 1 && ladder(g); if (h) return L + fig(h, /[a-z\d]{3}/i.test(plain(t).replace(/(call wall|put wall|zero gamma)\s*[:=]?\s*~?[\d,.]+/gi, '')) ? raw : ''); }
  if (/^data$/i.test(k)) {
    const rows = split(plain(t), /^;\s/).map(s => s.match(/^(.+?)[:\s]\s*([+−-]?\$?[\d,.]+\s?[%kKM]?)\s+vs\.?\s+(?:consensus\s+)?([+−-]?\$?[\d,.]+\s?[%kKM]?)(.*)$/));
    if (rows.length && rows.every(Boolean)) return L + fig(`<ul class="stat">${rows.map(m => { const a = val(m[2]), b = val(m[3]); return `<li><span>${esc(m[1].replace(/:$/, ''))}</span><strong>${esc(m[2])}</strong><em>${a > b ? '▲ above' : a < b ? '▼ below' : '= at'} ${esc(m[3])} consensus${esc(m[4].replace(/^\s*consensus/i, ''))}</em></li>`; }).join('')}</ul>`);
  }
  const v = numbers(t);
  if (v) return L + fig(v.html + (v.rest ? `<div class="rest">${clip(words(v.rest))}</div>` : ''), v.note ? raw : '');
  return L + `<div>${clip(t)}</div>`;
}
function listViz(items, ordered, title, ctx) {
  const raw = items.map(i => '- ' + i).join('\n');
  if (items.length > 4 && items.filter(i => /^\[[^\]]+\]\(https/.test(i)).length > items.length / 2) return `<details class="src"><summary>${items.length} sources</summary><div>${md(raw)}</div></details>`;
  const s = scenarios(items, raw) || (/watch|calendar|schedule|dates|today/i.test(title) && timeline(items));
  if (s) return s;
  return `<ul class="pts">${items.map(i => item(i, ctx)).filter(Boolean).map(h => `<li>${h}</li>`).join('')}</ul>`;
}

/* Blocks */
function blocks(src) {
  const L = src.split('\n'), out = [];
  for (let i = 0; i < L.length;) {
    if (!L[i].trim()) { i++; continue; }
    const from = i, raw = () => L.slice(from, i).join('\n');
    if (/^\s*```/.test(L[i])) { i++; const b = []; while (i < L.length && !/^\s*```/.test(L[i])) b.push(L[i++]); i++; out.push({ k: 'code', body: b, raw: raw() }); continue; }
    if (/^\s*\|/.test(L[i])) { while (/^\s*\|/.test(L[i] || '')) i++; out.push({ k: 'table', raw: raw() }); continue; }
    if (/^#{1,6}\s/.test(L[i])) { i++; out.push({ k: 'head', raw: raw() }); continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(L[i])) {
      const items = [], ordered = /^\s*\d/.test(L[i]);
      while (i < L.length && (/^\s*([-*•]|\d+[.)])\s+/.test(L[i]) || /^\s{2,}\S/.test(L[i]))) { const m = L[i].match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/); if (m) items.push(m[1]); else items[items.length - 1] += ' ' + L[i].trim(); i++; }
      out.push({ k: 'list', items, ordered, raw: raw() }); continue;
    }
    while (i < L.length && L[i].trim() && !/^(#{1,6}\s|\s*```|\s*[-*•]\s|\s*\|)/.test(L[i])) i++;
    if (i === from) i++;
    out.push({ k: 'para', raw: raw() });
  }
  return out;
}
export function context(src, b) {
  const now = {};
  for (const s of sections(src)) { const t = readTable(s.body); if (t && /market/i.test(t.head[0])) for (const r of t.rows) { const k = plain(r[0]).match(/^(ES|NQ)\b/); if (k && val(r[1])) now[k[1]] = val(r[1]); } }
  return { b, now: Object.keys(now).length ? now : null };
}
export function visual(src, title, ctx) {
  const B = blocks(src), isLadder = x => x?.k === 'code' && x.body.some(l => LEVEL.test(l));
  return B.map((x, n) => {
    try {
      if (x.k === 'para' && isLadder(B[n + 1])) return '';
      if (x.k === 'head') return md(x.raw);
      if (x.k === 'table') return tableViz(readTable(x.raw), x.raw, ctx) || md(x.raw);
      if (x.k === 'list') return listViz(x.items, x.ordered, title, ctx);
      if (x.k === 'code') {
        const lv = x.body.map(l => l.match(/^\s*(\d[\d,.]*)\s+(.+)$/)).filter(m => m && LEVEL.test(m[2])).map(m => ({ v: val(m[1]), text: m[1], name: m[2].trim() }));
        const h = lv.length > 1 && lv.length === x.body.filter(l => l.trim()).length && ladder(lv);
        return h ? `<figure>${h}<div class="copy slim"><pre hidden>${esc(x.body.join('\n'))}</pre><button type="button" data-copy>Copy levels</button></div>${B[n - 1]?.k === 'para' ? details(B[n - 1].raw) : ''}</figure>` : (B[n - 1]?.k === 'para' && isLadder(x) ? md(B[n - 1].raw) : '') + md(x.raw);
      }
      const ls = x.raw.split('\n');
      if (ls.every(l => /^\*\*[^*]+\*\*[:\s]*\S/.test(l))) return `<ul class="pts">${ls.map(l => item(l, ctx)).filter(Boolean).map(h => `<li>${h}</li>`).join('')}</ul>`;
      if (/^\*\*[^*]+\*\*$/.test(x.raw.trim())) return `<h3>${inline(plain(x.raw))}</h3>`;
      return `<div class="para">${clip(x.raw.replace(/\n/g, ' '))}</div>`;
    } catch { return md(x.raw); }
  }).join('');
}
