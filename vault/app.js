/* ---------- app: screens, sheets and actions ---------- */
(() => {
  const L = Ledger, { money, short, pct, day, parse, plain, sum } = L, { esc, tone } = Charts, { st } = Store
  const $ = (q, r = document) => r.querySelector(q), main = $('#main'), sheet = $('#sheet'), touch = matchMedia('(pointer:coarse)').matches
  const TABS = { overview: 'Overview', calendar: 'Calendar', analytics: 'Analytics', settings: 'Settings' }
  const RANGES = { w: '1W', m: '1M', q: '3M', y: 'YTD', all: 'All' }
  const ui = { tab: 'overview', range: 'all', month: '', kind: 'month', pick: '', list: 'all', hide: Store.local('vault.hide') === '1', fresh: true }
  const hosted = !!$('link[rel=apple-touch-icon]')                         // on its own web address, not opened as a single file
  const own = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches   // opened from its own icon
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  const key = /^#([\w-]{43})$/.exec(location.hash)?.[1]                    // a private link: it holds the key to the journal that lies sealed beside the app

  /* ---- small pieces ---- */
  const ICON = {
    overview: '<path d="M5.600 18.400a9 9 0 1 1 12.800 0M12 13l3.800-4.600"/><circle cx="12" cy="13" r="1.200"/>', calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="4"/><path d="M3.500 10h17M8 3v4M16 3v4"/>',
    analytics: '<path d="M5 20v-6M12 20V4M19 20v-9"/>', settings: '<path d="M3.500 7.500H12M18 7.500h2.500M3.500 16.500H6M12 16.500h8.500"/><circle cx="15" cy="7.500" r="2.800"/><circle cx="9" cy="16.500" r="2.800"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', left: '<path d="M14.500 5.500 8 12l6.500 6.500"/>', right: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>', down: '<path d="m6 9.500 6 6 6-6"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>', off: '<path d="M4 4l16 16M9.500 6A9 9 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a16 16 0 0 1-3 3.700M6 7.700A15 15 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-1"/>',
    trash: '<path d="M4 7h16M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7"/>', back: '<path d="M20 5H9l-6 7 6 7h11zM12 9.500l5 5M17 9.500l-5 5"/>', swap: '<path d="M8 4v15M8 19l-3.500-3.500M8 19l3.500-3.500M16 20V5M16 5l-3.500 3.500M16 5l3.500 3.500"/>',
    share: '<path d="M12 15V3.500M8 7l4-3.500L16 7M8.500 11H6.500A1.500 1.500 0 0 0 5 12.500v6A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500v-6a1.500 1.500 0 0 0-1.500-1.500h-2"/>', add: '<rect x="4" y="4" width="16" height="16" rx="4.500"/><path d="M12 8.500v7M8.500 12h7"/>',
    file: '<path d="M7 3.500h7l4.500 4.500v12.500h-11.500zM14 3.500V8h4.500"/>', lock: '<rect x="5" y="10.500" width="14" height="10" rx="3"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>', up: '<path d="M12 7.500 18 16H6z" fill="currentColor"/>', fall: '<path d="M12 16.500 6 8h12z" fill="currentColor"/>'
  }
  const icon = (n, s = 22) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`
  const btn = (act, label, cls = '', attrs = '') => `<button type="button" class="${cls}" data-do="${esc(act)}" ${attrs}>${label}</button>`
  const seg = (act, opts, on, label, cls = '') => `<div class="seg ${cls}" role="group" aria-label="${label}">${Object.entries(opts).map(([k, t]) => btn(act + ':' + k, t, '', `aria-pressed="${k === String(on)}"`)).join('')}</div>`
  const m = (c, plus) => ui.hide ? '•••' : money(c, plus), fits = (c, plus) => Math.abs(c) >= 1e6 && !ui.hide ? money(c, plus).slice(0, -3) : m(c, plus)   // no cents from $10,000 up where space is tight
  const big = (c, plus) => { if (ui.hide) return '••••'; const [a, b] = money(c, plus).split('.'); return `${a}<small>.${b}</small>` }
  const hue = c => c > 0 ? 'up' : c < 0 ? 'down' : ''
  const amt = (c, plus = true, o) => `<span class="n ${o ? tone[o] : hue(c)}">${m(c, plus)}</span>`
  const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
  const tiny = c => ui.hide ? '•••' : Math.abs(c) >= 1e6 ? (c < 0 ? '−' : '+') + (Math.abs(c) / 1e5).toFixed(Math.abs(c) >= 1e7 ? 0 : 1) + 'k' : short(c)   // fits a calendar key
  const x2 = v => v == null ? '–' : v === Infinity ? '∞' : v.toFixed(2)
  const today = () => L.ny().date, acct = () => Store.account(), path = (kind, k) => `accounts/${st.id}/${kind}/${k}`
  const settings = (a, more) => { const { id, ...v } = a; return { ...v, ...more } }
  const whole = () => L.summary(acct(), st.days, st.flows)
  const start = () => { const t = today(); return { w: L.add(t, -6), m: L.add(t, -29), q: L.add(t, -89), y: t.slice(0, 4) + '-01-01', all: '' }[ui.range] }
  const view = () => L.summary(acct(), st.days, st.flows, start())
  const change = (c, r) => `${c ? icon(c > 0 ? 'up' : 'fall', 14) : ''}<span class="n">${m(Math.abs(c))}</span>${r === null ? '' : `<span class="n soft">${pct(Math.abs(r), 1)}</span>`}`
  const mood = c => { document.documentElement.dataset.mood = hue(c) || 'calm' }
  const outcomes = s => `<div class="wbl" role="img" aria-label="${s.w} won, ${s.b} even, ${s.l} lost">${[['up', s.w], ['even', s.b], ['down', s.l]].map(([c, n]) => n ? `<i class="${c}" style="flex:${n}"></i>` : '').join('')}</div>`
  const stat = (name, value, cls = '') => `<div class="stat"><span>${name}</span><b class="n ${cls}">${value}</b></div>`

  function dayRow(d) {
    const sub = [d.parts.map(p => esc(p.symbol)).join(', '), d.trades ? many(d.trades, 'trade') : ''].filter(Boolean).join(', ')
    return btn('day:' + d.date, `<span class="tag ${tone[d.outcome]}"><b class="n">${+d.date.slice(8)}</b>${day(d.date, 'mon')}</span><span class="grow">${day(d.date, 'long').split(' ')[0]}${sub ? `<small>${sub}</small>` : ''}</span>${amt(d.pnl, true, d.outcome)}`, 'row', `aria-label="${day(d.date, 'full')}, ${L.OUTCOME[d.outcome]}, ${m(d.pnl, true)}"`)
  }

  /* ---- overview ---- */
  function overview() {
    const s = view(), last = s.line.slice(-10), rec = st.days.length ? whole().line.slice(-6).reverse() : []
    mood(s.net)
    const tile = (name, value, cls, art) => `<div class="card tile"><span>${name}</span><b class="n ${cls}">${value}</b>${art}</div>`
    return `<section class="hero"><div class="say"><p id="when">Balance</p><h1 class="n" id="bal">${big(s.now)}</h1><p class="chip ${hue(s.net)}" id="chg" ${s.n ? '' : 'style="visibility:hidden"'}>${change(s.net, s.ret)}</p></div>
        <div class="plot${ui.fresh ? ' wake' : ''}" id="plot" tabindex="0" role="img" aria-label="Balance over time. Use the arrow keys to read each day and transfer."></div>
        <div class="ranges" role="group" aria-label="Range">${Object.entries(RANGES).map(([k, t]) => btn('range:' + k, t, '', `aria-pressed="${k === ui.range}"`)).join('')}</div></section>
      <section class="card wins"><div class="dial${ui.fresh ? ' wake' : ''}" id="dial">${Charts.dial(s.line).svg}<div class="mid" id="mid"></div></div>
        <div class="trio">${[['win', 'Wins', s.w, s.avgWin], ['be', 'Even', s.b, null], ['loss', 'Losses', s.l, s.avgLoss]].map(([o, t, n, a]) => btn('days:' + o, `<b class="n">${n}</b><span><i class="${tone[o]}"></i>${t}</span>`)).join('')}</div></section>
      <section class="tiles">
        ${tile('Profit factor', x2(s.factor), '', Charts.arc(s.won, s.lost))}
        ${tile('Max drawdown', pct(s.low.dd, 1), s.low.dd < 0 ? 'down' : '', Charts.under(s.line.map(d => d.dd)))}
        ${tile('Average day', fits(s.avg, true), hue(s.avg), Charts.sticks(s.line.slice(-24)))}
        ${tile('Streak', s.run ? many(s.run, s.streak === 'win' ? 'win' : 'loss', s.streak === 'win' ? 'wins' : 'losses') : '–', s.run ? tone[s.streak] : '', `<div class="dots">${last.map(d => `<i class="${tone[d.outcome]}"></i>`).join('')}</div>`)}
      </section>
      <section class="card recent"><div class="head"><h2>Recent</h2>${st.days.length > 6 ? btn('days:all', 'See all', 'text') : ''}</div>${rec.map(dayRow).join('') || btn('log', 'Log your first day', 'line')}</section>`
  }
  function drawHero() {
    const s = view(), ev = s.events, pts = [{ v: s.open, g: 0 }], seen = new Set(), plot = $('#plot'), dial = $('#dial')
    for (const e of ev) pts.push({ v: e.to, g: pts.at(-1).g + (e.pnl || 0), moved: e.kind === 'flow', e })
    const long = ev.length && Date.parse(ev.at(-1).date) - Date.parse(ev[0].date) > 45 * 864e5, first = ev.map((e, i) => [i + 1, long ? e.date.slice(0, 7) : e.date]).filter(([, k]) => !seen.has(k) && seen.add(k))
    const months = long ? first.map(([i, k]) => [i === 1 ? 0 : i, day(k, 'mon')]) : first.filter((_, i, a) => i % Math.ceil(a.length / 4) === 0).map(([i, k]) => [i, day(k)])
    Charts.curve(plot, pts, {
      label: c => ui.hide ? '' : '$' + short(c, false), months, read: p => {
        const e = p?.e, f = e?.flow, g = $('#chg'), c = p ? e?.pnl ?? 0 : s.net
        $('#when').textContent = !p ? 'Balance' : !e ? 'Start' : f ? `${flowName(f)}, ${day(e.date, 'full')}` : day(e.date, 'full')
        $('#bal').innerHTML = big(p ? p.v : s.now)
        g.className = 'chip ' + (f ? '' : e ? tone[e.outcome] : p ? '' : hue(c)); g.style.visibility = (p ? e : s.n) ? '' : 'hidden'
        g.innerHTML = f ? `<span class="n">${m(f.cash, true)}</span>${f.fee ? `<span class="n soft">${m(f.fee)} fee</span>` : ''}` : change(c, e ? e.ret : s.ret)
      }
    })
    const mid = d => { $('#mid').innerHTML = d ? `<b class="n ${tone[d.outcome]}">${m(d.pnl, true)}</b><span>${day(d.date, 'full')}</span>` : `<b class="n rate">${s.rate === null ? '–' : pct(s.rate, Number.isInteger(s.rate * 100) ? 0 : 1)}</b><span>Win rate</span>` }
    mid(null); Charts.turnDial(dial, Charts.dial(s.line).days, mid)
  }
  function settle(from) {                                                  // after a save, the balance runs to its new value
    const el = $('#bal'), to = whole().now, plot = $('#plot')
    if (!el || ui.hide || from === to || calm()) return
    const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / 620), v = Math.round(from + (to - from) * (1 - (1 - k) ** 4)); if (!el.isConnected || plot.classList.contains('held')) return; el.innerHTML = big(k < 1 ? v : to); if (k < 1) requestAnimationFrame(step) }
    requestAnimationFrame(step)
  }

  /* ---- calendar ---- */
  function calendar() {
    const all = whole(), t = today(), mo = ui.month, by = new Map(all.line.map(d => [d.date, d])), ds = all.line.filter(d => d.date.startsWith(mo)), s = L.tally(ds), max = Math.max(1, ...ds.map(d => Math.abs(d.pnl)))
    mood(s.net)
    let cells = '', wk = L.monday(mo + '-01')
    if (L.dow(mo + '-01') === 6 || L.dow(mo + '-01') === 0) wk = L.add(wk, 7)
    for (const end = L.monthEnd(mo); wk <= end; wk = L.add(wk, 7)) {
      const inWeek = []
      for (let i = 0; i < 5; i++) {
        const date = L.add(wk, i), d = by.get(date), n = +date.slice(8), now = date === t ? ' now' : ''
        if (!date.startsWith(mo)) { cells += '<i></i>'; continue }
        if (d) { inWeek.push(d); cells += btn('day:' + date, `<span class="n">${n}</span><b class="n">${tiny(d.pnl)}</b>${d.note ? '<u></u>' : ''}`, `key lit ${tone[d.outcome]}${now}`, `style="--p:${Math.round(24 + 58 * Math.sqrt(Math.abs(d.pnl) / max))}%" aria-label="${day(date, 'full')}, ${L.OUTCOME[d.outcome]}, ${m(d.pnl, true)}"`) }
        else cells += date > t || L.closed(date) ? `<div class="key out"><span class="n">${n}</span></div>` : btn('log:' + date, `<span class="n">${n}</span>`, 'key' + now, `aria-label="Log ${day(date, 'full')}"`)
      }
      const w = sum(inWeek, d => d.pnl)
      cells += `<span class="wk n ${hue(w)}">${inWeek.length ? tiny(w) : ''}</span>`
    }
    const y = mo.slice(0, 4), Y = Array.from({ length: 12 }, (_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`, x = all.line.filter(d => d.date.startsWith(k)); return { key: k, label: day(k, 'mon')[0], name: day(k, 'month'), v: x.length ? sum(x, d => d.pnl) : null } })
    return `<section class="card month" id="month"><div class="head">${btn('month:-1', icon('left'), 'round', 'aria-label="Previous month"')}<h1>${day(mo, 'month').split(' ')[0]} <small>${y}</small></h1>${btn('month:1', icon('right'), 'round', `aria-label="Next month" ${mo >= t.slice(0, 7) ? 'disabled' : ''}`)}</div>
        <div class="total"><b class="n ${hue(s.net)}">${s.n ? big(s.net, true) : '–'}</b>${s.n ? outcomes(s) : ''}</div>
        <div class="days">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', ''].map(x => `<span>${x}</span>`).join('')}${cells}</div></section>
      <section class="card"><div class="head"><h2>${y}</h2><b>${amt(sum(Y, k => k.v || 0))}</b></div>${columns(Y, 'see', mo, 'small')}</section>`
  }
  function columns(items, act, on, cls = '') {                             // bars above and below a line
    const v = items.map(i => i.v || 0), up = Math.max(0, ...v), dn = Math.max(0, ...v.map(x => -x)), all = up + dn || 1
    return `<div class="cols ${cls}" style="--n:${items.length};--k:${(up / all).toFixed(3)};--z:${(100 * up / all).toFixed(1)}%">${items.map(i => {
      const h = 100 * Math.abs(i.v || 0) / all, bar = `<div class="lane">${i.v ? `<i class="${hue(i.v)}" style="height:max(3px,${h.toFixed(1)}%);${i.v > 0 ? `bottom:${(100 * dn / all).toFixed(1)}%` : `top:${(100 * up / all).toFixed(1)}%`}"></i>` : '<i class="nil"></i>'}</div><span>${i.label}</span>`
      return act ? btn(act + ':' + i.key, bar, '', `aria-pressed="${i.key === on}" aria-label="${i.name}, ${i.v === null ? 'nothing logged' : m(i.v, true)}"`) : `<div>${bar}</div>`
    }).join('')}</div>`
  }

  /* ---- analytics ---- */
  const shortName = k => ui.kind === 'week' ? day(k) : ui.kind === 'month' ? day(k, 'mon') : ui.kind === 'quarter' ? k.slice(5) : k
  function analytics() {
    const all = whole(), P = L.periods(all.line, ui.kind).reverse()
    if (!P.length) { mood(0); return `<section class="card empty">${icon('analytics', 40)}${btn('log', 'Log a day', 'solid')}</section>` }
    const p = P.find(x => x.key === ui.pick) ?? P.at(-1), c0 = p.days[0].cum - p.days[0].pnl
    mood(p.net)
    const names = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'], W = L.split(all.line, d => [[L.dow(d.date), d.pnl]]), week = [1, 2, 3, 4, 5].map(i => ({ key: i, label: names[i], v: W.find(w => w.key === i)?.net ?? null }))
    const tagged = all.line.filter(d => d.parts.length), I = L.split(tagged, d => d.parts.map(x => [x.symbol, x.net])).sort((a, b) => b.net - a.net), top = Math.max(1, ...I.map(i => Math.abs(i.net)))
    return `${seg('kind', { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' }, ui.kind, 'Period', 'wide')}
      <div class="colA"><section class="card period"><div class="scroll" id="cols">${columns(P.map(x => ({ key: x.key, label: shortName(x.key), name: L.periodName(x.key, ui.kind), v: x.net })), 'pick', p.key)}</div>
        <div class="title"><h1>${L.periodName(p.key, ui.kind)}</h1><p><b class="n ${hue(p.net)}">${m(p.net, true)}</b><span class="n">${pct(p.ret, 1, true)}</span></p></div>
        ${Charts.spark([0, ...p.days.map(d => d.cum - c0)], 64)}${outcomes(p)}
        <div class="stats">${stat('Win rate', pct(p.rate, 0))}${stat('Profit factor', x2(p.factor))}${stat('Days', p.n)}${stat('Average', fits(p.avg, true), hue(p.avg))}${stat('Avg win', fits(p.avgWin, true), p.w ? 'up' : '')}${stat('Avg loss', fits(p.avgLoss, true), p.l ? 'down' : '')}</div></section>
      <section class="card records"><div class="head"><h2>Records</h2></div><div class="stats four">${stat('Best day', fits(all.best.pnl, true), hue(all.best.pnl))}${stat('Worst day', fits(all.worst.pnl, true), hue(all.worst.pnl))}${stat('Best streak', many(all.longWin, 'win'))}${stat('Worst streak', many(all.longLoss, 'loss', 'losses'))}${stat('Win / loss size', all.size ? x2(all.size) + '×' : '–')}${stat('Trades', all.trades ? all.trades + all.uncounted + (all.uncounted ? '+' : '') : '–')}${stat('Deposited', fits(all.paidIn))}${stat('Withdrawn', fits(all.paidOut))}</div></section></div>
      <div class="colB"><section class="card"><div class="head"><h2>Weekdays</h2></div>${columns(week, '', '', 'named')}<div class="under n">${week.map(w => `<span class="${hue(w.v)}">${w.v === null ? '' : tiny(w.v)}</span>`).join('')}</div></section>
      <section class="card"><div class="head"><h2>Drawdown</h2><b class="n down">${pct(all.dd, 1)}</b></div>${Charts.under(all.line.map(d => d.dd), 80)}<div class="stats">${stat('Deepest', pct(all.low.dd, 1), 'down')}${stat('Peak', fits(all.high.to))}${stat('To recover', fits(all.gap))}</div></section>
      ${I.length > 1 ? `<section class="card"><div class="head"><h2>Instruments</h2></div>${I.map(i => `<div class="bar"><span>${esc(i.key)}</span><div><i class="${hue(i.net)}" style="width:${Math.max(2, 100 * Math.abs(i.net) / top)}%"></i></div>${amt(i.net)}</div>`).join('')}</section>` : ''}
      </div>`
  }

  /* ---- settings ---- */
  const item = (act, name, value = '', cls = '') => btn(act, `<span class="grow">${name}</span><span class="val">${value}</span>${icon('right', 16)}`, 'item ' + cls)
  function settingsPage() {
    const a = acct(), s = whole(); mood(0)
    return `<section class="card group"><h2>Accounts</h2>${st.accounts.map(x => `<div class="pick ${x.id === st.id ? 'on' : ''}">${btn('use:' + x.id, `<i>${x.id === st.id ? icon('check', 14) : ''}</i><span class="grow">${esc(x.name)}</span>`)}${btn('account:' + x.id, 'Edit', 'text')}</div>`).join('')}${btn('account:new', icon('plus', 18) + 'Add account', 'text add')}</section>
      <section class="card group"><h2>Money</h2>${item('account:' + a.id, 'Starting balance', m(a.base))}${item('flows', 'Transfers', st.flows.length || 'None')}${s.charges ? `<div class="item"><span class="grow">Fees paid</span><span class="val n">${m(s.charges)}</span></div>` : ''}</section>
      <section class="card group"><h2>Data</h2>${item('import', 'Import')}${item('backup', 'Export backup', (d => d ? day(d) : 'Never')(Store.local('vault.saved')))}${item('csv', 'Export spreadsheet')}</section>
      <section class="card group"><h2>App</h2>${btn('hide', `<span class="grow">Hide amounts</span><i class="switch"></i>`, 'item', `role="switch" aria-checked="${ui.hide}"`)}${offer ? item('install', 'Install app') : ''}${btn('wipe', '<span class="grow">Delete all data</span>', 'item danger')}</section>
      <p class="foot">${icon('lock', 14)}${st.mode === 'memory' ? 'Not saved. Export a backup before you leave' : 'Saved on this device only'}</p>`
  }

  /* ---- frame ---- */
  const lone = (title, text, more = '') => `<section class="lone">${$('#badge').innerHTML}<h1>${title}</h1><p>${text}</p>${more}</section>`
  const old = () => { try { return JSON.parse(Store.local('vault.journal.v2')) } catch { return null } }
  function bar() {
    const a = acct()
    $('#bar').innerHTML = `${st.accounts.length > 1 ? btn('accounts', `${$('#mark').innerHTML}<span>${esc(a?.name)}</span>${icon('down', 16)}`, 'who', 'aria-label="Switch account"') : `<a class="who" href="#overview">${$('#mark').innerHTML}<span>Vault</span></a>`}
      <nav aria-label="Pages">${Object.entries(TABS).map(([k, t], i) => `${i === 2 ? btn('log', icon('plus', 26), 'fab', `aria-label="Log a day" ${a ? '' : 'disabled'}`) : ''}<a href="#${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${icon(k, 23)}<span>${t}</span></a>`).join('')}</nav>
      <div class="tools">${btn('hide', icon(ui.hide ? 'off' : 'eye'), 'round', `aria-label="${ui.hide ? 'Show' : 'Hide'} amounts"`)}${a ? btn('log', icon('plus', 18) + 'Log day', 'solid desk') : ''}</div>`
  }
  let later = false, busy = false, undoOps = null, offer = null            // offer: this browser can install the app
  function render() {
    later = false; shown = picture(); bar()
    const note = $('#note'), say = st.odd.size ? `${many(st.odd.size, 'entry', 'entries')} could not be read` : st.mode === 'memory' && !st.empty ? 'This browser is not saving. Export a backup before you leave.' : ''
    note.hidden = !say; note.textContent = say
    if (!st.ready) { if (!$('.opening')) main.innerHTML = '<p class="opening"></p>'; return }
    if (visiting() && (st.empty || key)) {                                 // an iPhone keeps the installed app's data apart from Safari's, so install first
      mood(0); main.className = ''; document.body.classList.add('bare')
      if (live === null) return void (main.innerHTML = lone('Vault', 'Checking the connection'))
      if (!live) return void (main.innerHTML = lone('Can’t reach Vault’s site', 'This connection doesn’t get through to it, so a new icon would not open. Try mobile data or another Wi-Fi.', `<div class="pair">${btn('ask', 'Try again', 'solid')}${btn('stay', 'Use it in Safari', 'line')}</div>`))
      return void (main.innerHTML = lone('Add Vault to your Home Screen', !key ? 'It opens full screen, like any other app.' : Array.isArray(sealed) ? `Your ${many(inside(), 'day')} are already in it.` : sealed === 'shut' ? 'Your journal did not load. Check the connection and open the link again.' : 'Opening your journal', `<ol class="steps"><li>${icon('share', 24)}<span>Tap Share <small>(it may be under •••)</small></span></li><li>${icon('add', 24)}<span>Add to Home Screen</span></li><li>${$('#mark').innerHTML}<span>Open Vault from its icon <small>(online the first time)</small></span></li></ol>${btn('stay', 'Use it in Safari instead', 'text')}`))
    }
    document.body.classList.toggle('bare', st.empty)
    if (st.empty && sealed === 'opening' && Store.isNew()) { mood(0); main.className = ''; return void (main.innerHTML = lone('Vault', 'Opening your journal')) }
    if (st.empty && st.spoilt) { mood(0); main.className = ''; return void (main.innerHTML = lone('Your journal could not be read', 'Restore your last backup.', `<div class="pair">${btn('file', 'Restore a backup', 'solid')}${btn('account:new', 'Start fresh', 'line')}</div>${btn('spoilt', 'Save the damaged file', 'text')}`)) }
    if (st.empty) { mood(0); main.className = ''; return void (main.innerHTML = lone('Vault', sealed === 'shut' ? 'Your journal did not load. Check the connection and reopen Vault, or restore a backup.' : 'Your trading journal.', `<div class="pair">${btn('file', 'Restore a backup', 'solid')}${btn('account:new', 'Start fresh', 'line')}</div>${old() ? btn('oldvault', 'Use the journal saved in this browser', 'text') : ''}`)) }
    ui.month ||= L.lastSession().slice(0, 7)
    main.className = ui.tab
    main.innerHTML = { overview, calendar, analytics, settings: settingsPage }[ui.tab]()
    if (ui.tab === 'overview') { drawHero(); ui.fresh = false }
    if (ui.tab === 'calendar') swipe($('#month'))
    if (ui.tab === 'analytics' && $('#cols')) { const c = $('#cols'), on = $('[aria-pressed=true]', c); c.scrollLeft = on ? on.offsetLeft - c.clientWidth + 80 : 9e9 }
  }
  let shown = ''
  const picture = () => JSON.stringify([st.mode, st.ready, st.empty, st.spoilt, st.odd.size, st.id, st.accounts, st.days, st.flows, today(), ui.hide, innerWidth])
  function refresh() { if (busy) later = true; else if (picture() !== shown) render() }   // the same data again is no reason to redraw
  function swipe(el) {
    let x = 0, y = 0
    el.addEventListener('touchstart', e => { x = e.touches[0].clientX; y = e.touches[0].clientY }, { passive: true })
    el.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 56 && Math.abs(dx) > 2 * Math.abs(dy)) run('month', dx < 0 ? '1' : '-1') }, { passive: true })
  }

  /* ---- sheets, messages, saving ---- */
  let leaving = null
  const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches
  function open(title, body, cls = '', left = '') {
    if (leaving) { leaving.onfinish = null; leaving.cancel(); leaving = null; sheet.inert = false }
    sheet.className = cls
    sheet.innerHTML = `<div class="grab"></div><header>${left || '<span></span>'}<h2 id="sheet-title">${title}</h2>${btn('close', icon('x', 20), 'round', 'aria-label="Close"')}</header><div class="body">${body}<p id="error" role="alert"></p></div>`
    if (!sheet.open) sheet.showModal()
    sheet.scrollTop = 0
  }
  function close() {                                                       // the sheet slides away, then closes
    T = F = B = K = null
    if (!sheet.open || leaving) return
    if (calm()) return sheet.close()
    sheet.inert = true
    leaving = sheet.animate(innerWidth < 700 ? { transform: 'translateY(105%)' } : { opacity: 0, transform: 'scale(.97)' }, { duration: innerWidth < 700 ? 230 : 130, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' })
    leaving.onfinish = () => { sheet.close(); leaving.cancel(); leaving = null; sheet.inert = false }
  }
  sheet.addEventListener('cancel', e => { e.preventDefault(); close() })
  let pressedOut = false, pull = null
  const outside = e => { const r = sheet.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom }
  sheet.addEventListener('pointerdown', e => { pressedOut = e.target === sheet && outside(e) })
  sheet.addEventListener('click', e => { if (pressedOut && e.target === sheet && outside(e)) close() })
  sheet.addEventListener('touchstart', e => { pull = e.target.closest('.grab,header') && !e.target.closest('button,input') ? e.touches[0].clientY : null }, { passive: true })   // pull the sheet down to close it
  sheet.addEventListener('touchmove', e => { if (pull !== null) sheet.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - pull)}px)` }, { passive: true })
  sheet.addEventListener('touchend', e => { if (pull === null) return; const far = e.changedTouches[0].clientY - pull; pull = null; if (far > 90) close(); sheet.style.transform = '' })
  let toastTimer
  function toast(text, undo) {
    const el = $('#toast')
    el.innerHTML = `<span></span>${undo ? btn('undo', 'Undo') : ''}`
    el.firstChild.textContent = text; undoOps = undo || undoOps
    el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 7000 : 3500)
  }
  async function save(ops, text) {                                         // write, then offer to take it back
    if (busy) return false
    busy = true
    try { const back = await Store.apply(ops); toast(text, back); return true }
    catch (e) { fail(e); return false }
    finally { busy = false; if (later) refresh() }
  }
  function fail(e) { const el = sheet.open && !leaving && $('#error'); if (el) { el.textContent = e.message; el.scrollIntoView({ block: 'nearest' }) } else toast(e.message) }

  /* ---- one big amount, typed on the pad or a keyboard ---- */
  const pad = () => `<div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'].map(k => btn('k:' + k, k, 'n')).join('')}${btn('k:del', icon('back', 24), '', 'aria-label="Delete"')}</div>`
  const group = s => { const [i, f] = s.split('.'); return i.replace(/\B(?=(\d{3})+$)/g, ',') + (f === undefined ? '' : '.' + f) }
  const field = v => `<label class="amount" for="amt"><span id="sign"></span><span class="grow" data-v="${esc(v || '0')}"><input id="amt" ${touch ? 'inputmode="none"' : 'inputmode="decimal"'} enterkeyhint="done" placeholder="0" value="${esc(v)}" autocomplete="off" aria-label="Amount in dollars"></span></label>`
  let over = false                                                         // the amount shown was there before: the next digit starts a new one
  function typed(k) {                                                      // a key on the pad
    const el = $('#amt'); let v = over && k !== 'del' ? '' : el.value.replace(/,/g, ''); over = false
    if (k === 'del') v = v.slice(0, -1); else if (k === '.') v = v.includes('.') ? v : (v || '0') + '.'; else if (/\.\d\d$/.test(v) || v.length > 9) return; else v = (v === '0' ? '' : v) + k
    el.value = group(v); el.dispatchEvent(new Event('input'))
  }
  const ready = () => { if (!touch) $('#amt').focus() }                    // with a keyboard, choosing a result leaves the amount ready to type
  const fit = v => { const el = $('#amt'); el.parentNode.dataset.v = v || '0'; el.closest('.amount').style.setProperty('--len', Math.max(5, v.length + 2)) }

  /* ---- the day ticket ---- */
  let T = null
  const logged = date => st.days.find(d => d.date === date)
  const load = d => d ? { out: d.outcome, neg: d.pnl < 0, amt: group(plain(Math.abs(d.pnl))), trades: d.trades ?? 0, parts: d.parts.map(p => ({ symbol: p.symbol, neg: p.net < 0, amt: d.parts.length > 1 ? plain(Math.abs(p.net)) : '', typed: d.parts.length > 1 })), note: d.note || '', bias: d.bias, plan: d.plan } : { out: 'win', neg: false, amt: '', trades: 0, parts: [], note: '' }
  function ticket(date = L.lastSession()) {
    T = { date, by: 'amt', bal: '', dirty: false, panel: '', ...load(logged(date)) }
    over = !!T.amt; drawTicket()
    if (!touch) $('#amt').select()
  }
  function amount() {                                                      // the day's P&L in cents, or null
    if (T.by === 'bal') { const b = parse(T.bal); return b === null ? null : b - L.opening(acct(), st.days, st.flows, T.date) - L.leaving(st.flows, T.date) }
    if (T.out === 'be' && !T.amt) return 0
    const c = parse(T.amt)
    return c === null ? null : (T.out === 'loss' || (T.out === 'be' && T.neg) ? -1 : 1) * c
  }
  const outcome = c => T.out === 'be' ? 'be' : T.by === 'bal' ? c > 0 ? 'win' : c < 0 ? 'loss' : 'be' : T.out
  function drawTicket() {
    const was = logged(T.date)
    open(`<span class="date">${btn('shift:-1', icon('left', 20), 'round', 'aria-label="Previous day"')}<label>${day(T.date, 'full')}<input type="date" id="date" value="${T.date}" max="${today()}" aria-label="Date in New York"></label>${btn('shift:1', icon('right', 20), 'round', `aria-label="Next day" ${T.date >= today() ? 'disabled' : ''}`)}</span>`,
      `${seg('out', { win: 'Profit', loss: 'Loss', be: 'Even' }, T.out, 'Result', 'tone')}${field(T.by === 'bal' ? T.bal : T.amt)}<div class="mate">${btn('swap', '', '', 'id="mate"')}</div>
      <div class="chips" id="chips"></div><div id="panel"></div>${btn('saveday', 'Save', 'solid', 'id="t-save"')}`, 'ticket', was ? btn('drop', icon('trash', 20), 'round', 'aria-label="Delete this day"') : '')
    $('#amt').oninput = e => {
      let v = e.target.value.trim()
      if (T.by === 'amt' && /^[$\s]*[-−+(]/.test(v)) { const neg = !/^[$\s]*\+/.test(v); if (T.out === 'be') T.neg = neg; else T.out = neg ? 'loss' : 'win'; v = v.replace(/^[$\s]*[-−+(]|\)$/g, ''); e.target.value = v }
      T[T.by] = v; T.dirty = true; paint()
    }
    $('#amt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); run('saveday') } }
    $('#date').onchange = e => e.target.value && moveTo(e.target.value)
    panel(); paint()
  }
  function moveTo(date) {
    if (!L.isDate(date)) return
    if (!L.isWeekday(date)) date = L.add(date, L.dow(date) === 6 ? -1 : 1)
    if (date > today()) return
    const keep = T.dirty && !logged(date) && !logged(T.date)
    T = keep ? { ...T, date } : { date, by: 'amt', bal: '', dirty: false, panel: T.panel, ...load(logged(date)) }
    over = !keep && !!T.amt; drawTicket()
  }
  function panel() {
    const chip = (k, on, text) => btn('panel:' + k, text, on ? 'set' : '', `aria-pressed="${T.panel === k}"`)
    $('#chips').innerHTML = chip('trades', T.trades, T.trades ? many(T.trades, 'trade') : 'Trades') + chip('symbol', T.parts.length, T.parts.map(p => esc(p.symbol)).join(', ') || 'Symbol') + chip('note', T.note, 'Note')
    const el = $('#panel'), syms = [...new Set([...L.SYMBOLS, ...T.parts.map(p => p.symbol)])]
    el.innerHTML = T.panel === 'trades' ? `<div class="step">${btn('trades:-1', '−', 'round', 'aria-label="One fewer"')}<b class="n">${T.trades || 0}</b>${btn('trades:1', '+', 'round', 'aria-label="One more"')}</div>`
      : T.panel === 'symbol' ? `<div class="syms">${syms.map(s => btn('sym:' + s, esc(s), '', `aria-pressed="${T.parts.some(p => p.symbol === s)}"`)).join('')}</div>${T.parts.length > 1 ? `<div class="parts">${T.parts.map((p, i) => `<label><span>${esc(p.symbol)}</span>${btn('psign:' + i, p.neg ? '−$' : '+$', p.neg ? 'down' : 'up', `aria-label="Change ${esc(p.symbol)} sign"`)}<input data-part="${i}" inputmode="decimal" placeholder="0.00" value="${esc(p.amt)}" autocomplete="off" aria-label="${esc(p.symbol)} amount"></label>`).join('')}<p class="n" id="t-left"></p></div>` : ''}`
      : T.panel === 'note' ? `<textarea id="note-in" rows="4" maxlength="2000" placeholder="What happened?" aria-label="Note">${esc(T.note)}</textarea>` : touch ? pad() : ''
    if (T.panel === 'note') { $('#note-in').oninput = e => { T.note = e.target.value; T.dirty = true; $('#chips').lastChild.className = T.note ? 'set' : '' }; $('#note-in').focus() }
    for (const i of el.querySelectorAll('[data-part]')) i.oninput = e => { Object.assign(T.parts[+i.dataset.part], { amt: e.target.value, typed: true }); T.dirty = true; paint() }
  }
  function paint() {                                                       // everything that follows from the number being typed
    const c = amount(), o = c === null ? T.out : outcome(c), from = L.opening(acct(), st.days, st.flows, T.date) + L.leaving(st.flows, T.date), zero = !(T.by === 'bal' ? T.bal : T.amt)
    for (const b of sheet.querySelectorAll('.seg.tone button')) b.setAttribute('aria-pressed', b.dataset.do === 'out:' + o)
    const box = $('.amount', sheet); box.dataset.tone = T.by === 'bal' ? '' : tone[o]; box.classList.toggle('zero', zero)
    const sign = T.by === 'bal' ? '$' : T.out === 'loss' || (T.out === 'be' && T.neg) ? '−$' : '+$'
    $('#sign').innerHTML = T.by === 'amt' && T.out === 'be' ? btn('flip', sign, 'flip', `aria-label="${T.neg ? 'Below zero. Make it above' : 'Above zero. Make it below'}"`) : sign
    fit($('#amt').value)
    $('#mate').innerHTML = `${icon('swap', 16)}${T.by === 'bal' ? `P&amp;L <b class="n ${c === null ? '' : tone[o]}">${c === null ? '–' : m(c, true)}</b>` : `Balance <b class="n">${m(from + (c ?? 0))}</b>`}`
    const left = $('#t-left')
    if (left) {
      const of = p => (p.neg ? -1 : 1) * (parse(p.amt) ?? 0), open = T.parts.filter(p => !p.typed)
      if (open.length === 1 && T.parts.length > 1) {                       // one symbol still empty: it takes what is left
        const rest = (c ?? 0) - sum(T.parts.filter(p => p.typed), of), i = T.parts.indexOf(open[0]), box = $(`[data-part="${i}"]`), sign = $(`[data-do="psign:${i}"]`)
        open[0].neg = rest < 0; open[0].amt = plain(Math.abs(rest)); box.value = open[0].amt; sign.textContent = rest < 0 ? '−$' : '+$'; sign.className = rest < 0 ? 'down' : 'up'
      }
      const rest = (c ?? 0) - sum(T.parts, of); left.textContent = rest ? `${m(rest, true)} left` : ''
    }
    $('#t-save').disabled = c === null
  }
  async function saveDay() {
    const c = amount(); if (c === null) return
    const o = outcome(c)
    if (o !== 'be' && !c) throw Error('Pick Even for a $0 day.')
    const parts = T.parts.length === 1 ? [{ symbol: T.parts[0].symbol, net: c }] : T.parts.map(p => ({ symbol: p.symbol, net: (p.neg ? -1 : 1) * Math.abs(parse(p.amt) ?? 0) }))
    if (parts.length > 1 && sum(parts, p => p.net) !== c) { T.panel = 'symbol'; panel(); paint(); throw Error('The symbols do not add up to the day.') }
    const rec = L.cleanDay({ date: T.date, pnl: c, outcome: o, trades: T.trades || null, parts, note: T.note.trim(), bias: T.bias, plan: T.plan }), date = T.date, before = whole().now
    $('#t-save').textContent = 'Saving'
    if (await save([[path('days', date), rec]], `${day(date)} saved`)) { ui.month = date.slice(0, 7); close(); render(); settle(before) } else if ($('#t-save')) $('#t-save').textContent = 'Save'
  }

  /* ---- transfers ---- */
  let F = null
  const flowName = f => f.kind === 'cost' ? 'Fee' : f.kind === 'credit' ? 'Credit' : f.cash > 0 ? 'Deposit' : 'Withdrawal'
  function flowList() {
    open('Transfers', `${st.flows.slice().reverse().map(f => btn('flow:' + f.id, `<span class="tag"><b class="n">${+f.date.slice(8)}</b>${day(f.date, 'mon')}</span><span class="grow">${flowName(f)}${f.fee || f.note ? `<small>${[f.fee ? m(f.fee) + ' fee' : '', esc(f.note || '')].filter(Boolean).join(', ')}</small>` : ''}</span><span class="n">${m(f.cash, true)}</span>`, 'row')).join('') || `<p class="nil">None yet</p>`}${btn('flow:new', icon('plus', 18) + 'Add', 'solid')}`)
  }
  function flowSheet(f) {
    F = { id: f?.id, was: f, kind: f?.kind, dir: f && f.cash > 0 ? 'in' : 'out', amt: f ? group(plain(Math.abs(f.cash))) : '', date: f?.date || today() }
    over = !!f
    open(f ? flowName(f) : 'Transfer', `${f?.kind ? '' : seg('dir', { out: 'Withdraw', in: 'Deposit' }, F.dir, 'Direction')}${field(F.amt)}<p class="mate" id="f-after"></p>
      <div class="form"><label id="f-fee-row"><span>Fee</span><input id="f-fee" inputmode="decimal" value="${money(f?.cash < 0 ? f.fee || 0 : acct().fee)}" autocomplete="off"></label><label><span>Date</span><input id="f-date" type="date" value="${F.date}" max="${today()}"></label></div>
      ${touch ? pad() : ''}${btn('saveflow', 'Save', 'solid', 'id="f-save"')}`, 'ticket', f ? btn('dropflow:' + f.id, icon('trash', 20), 'round', 'aria-label="Delete"') : '')
    $('#amt').oninput = e => { F.amt = e.target.value.replace(/[-−+]/g, ''); paintFlow() }
    $('#f-fee').oninput = paintFlow
    paintFlow(); if (!touch) $('#amt').focus()
  }
  function readFlow() {
    const c = parse(F.amt), fee = F.dir === 'out' && !F.kind ? parse($('#f-fee').value || '0') : 0
    return c > 0 && fee !== null && fee >= 0 ? { cash: F.dir === 'in' ? c : -c, fee } : null
  }
  function paintFlow() {
    const r = readFlow(), w = F.was, base = whole().now - (w ? w.cash - (w.fee || 0) : 0)
    $('#f-fee-row').hidden = F.dir !== 'out' || !!F.kind
    for (const b of sheet.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', b.dataset.do === 'dir:' + F.dir)
    $('#sign').textContent = (F.dir === 'in' ? '+' : '−') + '$'; $('.amount', sheet).classList.toggle('zero', !F.amt); fit($('#amt').value)
    $('#f-after').innerHTML = `Balance <b class="n">${m(base + (r ? r.cash - r.fee : 0))}</b>`; $('#f-save').disabled = !r
  }
  async function saveFlow() {
    const r = readFlow(), date = $('#f-date').value; if (!r) return
    if (!L.isDate(date) || date > today()) throw Error('Pick a date up to today.')
    const { id, ...v } = L.cleanFlow({ ...F.was, id: F.id || L.uid(), date, cash: r.cash, fee: r.fee || undefined })
    if (await save([[path('flows', id), v]], `${flowName(v)} saved`)) { close(); render() }
  }

  /* ---- accounts ---- */
  function accountSheet(id) {
    const a = st.accounts.find(x => x.id === id)
    open(a ? 'Account' : 'New account', `<div class="form"><label><span>Name</span><input id="a-name" maxlength="40" value="${esc(a?.name ?? '')}" placeholder="Tradovate" autocomplete="off"></label><label><span>Starting balance</span><input id="a-base" inputmode="decimal" value="${a ? money(a.base) : ''}" placeholder="$0.00" autocomplete="off"></label><label><span>Withdrawal fee</span><input id="a-fee" inputmode="decimal" value="${money(a?.fee ?? acct()?.fee ?? L.FEE)}" autocomplete="off"></label></div>${btn('saveaccount:' + (a ? a.id : 'new'), 'Save', 'solid')}`, '', a && st.accounts.length > 1 ? btn('dropaccount:' + a.id, icon('trash', 20), 'round', 'aria-label="Delete account"') : '')
  }
  async function saveAccount(id) {
    const old = st.accounts.find(x => x.id === id), name = $('#a-name').value.trim(), base = parse($('#a-base').value || '0'), fee = parse($('#a-fee').value || '0')
    if (!name) throw Error('Add a name.')
    if (base === null || base < 0 || fee === null || fee < 0) throw Error('Enter amounts of zero or more.')
    if (st.accounts.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) throw Error('That name is taken.')
    const key = old ? id : L.uid(), v = old ? settings(old, { name, base, fee }) : { ...L.cleanAccount({ name, base, fee }), at: new Date().toISOString() }
    if (await save([[`accounts/${key}`, v]], old ? 'Saved' : 'Account added')) { if (!old) Store.use(key); close(); render() }
  }
  async function emptyOps(id) { const x = (await Store.everything()).find(a => a.id === id); return [...x.days.map(d => [`accounts/${id}/days/${d.date}`, null]), ...x.flows.map(f => [`accounts/${id}/flows/${f.id}`, null])] }
  const confirm = (title, text, act, label) => open(title, `<p>${text}</p><div class="pair">${btn('close', 'Cancel', 'line')}${btn(act, label, 'solid danger')}</div>`)

  /* ---- bringing files in ---- */
  let B = null, K = null
  const file = $('#file')
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) take(f) }
  const importSheet = () => open('Import', `${btn('file', `${icon('file', 30)}<b>Choose a file</b><span>Tradovate CSV or Vault backup</span>`, 'drop')}<details><summary>Get it from Tradovate ${icon('down', 16)}</summary><ol><li>On the website, open the account menu and click the gear</li><li>Open Cash History, pick dates, click Go</li><li>Download CSV</li></ol></details>`)
  async function take(f) {
    try {
      if (f.size > 12e6) throw Error('That file is too large.')
      const text = (await f.text()).replace(/^\uFEFF/, '')
      if (/^\s*[{[]/.test(text)) { let j; try { j = JSON.parse(text) } catch { throw Error('That backup is damaged.') } return restoreSheet(L.readBackup(j)) }
      if (st.empty) throw Error('Add an account first.')
      B = { text, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, perTrip: '', account: null, replace: true }
      brokerSheet()
    } catch (e) { if (!sheet.open) importSheet(); fail(e) }
  }
  function compare() {                                                     // the file against the journal
    const perTrip = parse(B.perTrip || '0'); if (perTrip === null || perTrip < 0) throw Error('Check the fee per contract.')
    const r = L.readBroker(B.text, { tz: B.tz, perTrip, account: B.account }), a = acct(), days = [], flows = []
    for (const d of r.days) {
      const old = logged(d.date), same = old && old.pnl === d.pnl, fuller = same && (old.trades === null && d.trades || !old.parts.length && d.parts.length)
      const rec = L.cleanDay({ ...d, trades: d.trades ?? old?.trades ?? null, parts: d.parts.length ? d.parts : same ? old.parts : [], note: old?.note, bias: old?.bias, plan: old?.plan, outcome: old?.outcome === 'be' && Math.abs(d.pnl - old.pnl) <= 1000 ? 'be' : d.outcome })
      days.push({ rec, old, state: !old ? 'new' : !same ? 'differs' : fuller ? 'fuller' : 'same' })
    }
    const firstDay = r.from ?? '9999', opened = r.first?.before === 0 ? r.flows.filter(f => f.cash > 0 && !f.kind && f.date <= firstDay) : r.flows.filter(f => f.cash === a.base && f.cash > 0 && f.date <= (st.days[0]?.date ?? firstDay)).slice(0, 1)
    const from = sum(opened, f => f.cash), base = opened.length && from !== a.base ? from : null   // a file that begins at zero knows the real starting balance
    const free = st.flows.slice()
    for (const f of r.flows) {
      if (opened.includes(f)) continue
      const i = free.findIndex(x => x.cash === f.cash && Math.abs(Date.parse(x.date) - Date.parse(f.date)) <= 2 * 864e5)
      if (i >= 0) { free.splice(i, 1); continue }
      flows.push(f)
    }
    const only = st.days.filter(d => r.from && d.date >= r.from && d.date <= r.to && !r.days.some(x => x.date === d.date)), use = days.filter(d => d.state !== 'same' && (d.state !== 'differs' || B.replace))
    const after = L.walk(base === null ? a : { ...a, base }, [...st.days.filter(d => !use.some(u => u.rec.date === d.date)), ...use.map(u => u.rec)].filter(d => !r.endDate || d.date <= r.endDate), [...st.flows, ...flows].filter(f => !r.endDate || f.date <= r.endDate)).at(-1)?.to ?? base ?? a.base
    return { r, days, flows, base, only, use, after }
  }
  function brokerSheet() {
    const c = compare(), { r } = c, off = r.end == null ? null : r.end - c.after, show = c.days.filter(d => d.state === 'new' || d.state === 'differs'), here = Intl.DateTimeFormat().resolvedOptions().timeZone
    const zones = [...new Set([B.tz, here, 'Asia/Singapore', 'America/New_York', 'America/Chicago'])], n = c.use.length + c.flows.length
    open('Import', `${r.accounts?.length > 1 ? `<div class="form"><label><span>Account</span><select id="b-acc">${r.accounts.map(x => `<option ${x === r.account ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>` : ''}
      ${off === null ? '' : `<p class="match ${off ? 'down' : 'up'}">${off ? `${m(Math.abs(off))} off Tradovate's ${m(r.end)}` : `${icon('check', 18)}Matches Tradovate, ${m(r.end)}`}</p>`}
      ${r.needsFee ? `<p class="warn">This report leaves out fees. Cash History includes them.</p><div class="form"><label><span>Fee per contract, in and out</span><input id="b-fee" inputmode="decimal" value="${esc(B.perTrip)}" placeholder="0.00"></label><label><span>Exported in</span><select id="b-tz">${zones.map(z => `<option value="${z}" ${z === B.tz ? 'selected' : ''}>${z.split('/').pop().replace('_', ' ')}</option>`).join('')}</select></label></div>` : ''}
      <div class="stats">${stat('New days', c.days.filter(d => d.state === 'new').length)}${stat('Different', c.days.filter(d => d.state === 'differs').length)}${stat('Transfers', c.flows.length)}</div>
      <div class="long">${show.slice().reverse().map(d => `<div class="row"><span class="tag ${tone[d.rec.outcome]}"><b class="n">${+d.rec.date.slice(8)}</b>${day(d.rec.date, 'mon')}</span><span class="grow">${day(d.rec.date, 'long').split(' ')[0]}${d.old ? `<small>was ${m(d.old.pnl, true)}</small>` : ''}</span>${amt(d.rec.pnl, true, d.rec.outcome)}</div>`).join('')}${c.flows.map(f => `<div class="row"><span class="tag"><b class="n">${+f.date.slice(8)}</b>${day(f.date, 'mon')}</span><span class="grow">${flowName(f)}${f.fee ? `<small>${m(f.fee)} fee</small>` : ''}</span><span class="n">${m(f.cash, true)}</span></div>`).join('')}</div>
      ${c.base !== null ? `<p class="warn">Starting balance becomes ${m(c.base)}.</p>` : ''}${c.only.length ? `<p class="warn">Not in this file: ${c.only.map(d => day(d.date)).join(', ')}</p>` : ''}
      ${c.days.some(d => d.state === 'differs') ? btn('breplace', '<span class="grow">Replace different days</span><i class="switch"></i>', 'item', `role="switch" aria-checked="${B.replace}"`) : ''}${btn('bsave', n || c.base !== null ? 'Import' : 'Nothing new', 'solid', `id="b-save" ${n || c.base !== null ? '' : 'disabled'}`)}`)
    for (const [q, k] of [['#b-acc', 'account'], ['#b-tz', 'tz'], ['#b-fee', 'perTrip']]) if ($(q)) $(q).onchange = e => { B[k] = e.target.value; try { brokerSheet() } catch (x) { fail(x) } }
  }
  async function saveBroker() {
    const c = compare(), a = acct(), ops = [...(c.base === null ? [] : [[`accounts/${a.id}`, settings(a, { base: c.base })]]), ...c.use.map(u => [path('days', u.rec.date), u.rec]), ...c.flows.map(f => { const { id, ...v } = L.cleanFlow(f); return [path('flows', id), v] })]
    const b = $('#b-save'); b.disabled = true
    if (await save(ops, 'Imported')) { ui.month = c.r.to?.slice(0, 7) || ui.month; close(); render() } else b.disabled = false
  }
  function restoreSheet(list) {
    const match = x => st.accounts.find(a => a.id === x.id) ?? st.accounts.find(a => a.name.toLowerCase() === x.account.name.toLowerCase())
    K = { list, match }
    open('Restore', `${list.map(x => { const s = L.summary(x.account, x.days, x.flows); return `<div class="row"><span class="grow">${esc(x.account.name)}<small>${many(x.days.length, 'day')}</small></span><span class="n">${m(s.now)}</span></div>` }).join('')}<div class="pair">${st.empty ? '' : btn('restore:replace', 'Replace all', 'line')}${btn('restore:merge', st.empty ? 'Restore' : 'Merge', 'solid', 'id="r-go"')}</div>`)
  }
  const pack = (x, id, account) => [[`accounts/${id}`, account], ...x.days.map(d => [`accounts/${id}/days/${d.date}`, d]), ...x.flows.map(({ id: f, ...v }) => [`accounts/${id}/flows/${f}`, v])]
  async function restore(how) {
    const ops = [], b = $('#r-go')
    let to = null
    if (how === 'replace') for (const a of st.accounts) ops.push(...await emptyOps(a.id), [`accounts/${a.id}`, null])
    const put = new Map(ops)
    for (const x of K.list) {
      const was = how === 'merge' ? K.match(x) : null, id = was?.id ?? x.id
      for (const [p, v] of pack(x, id, { at: was?.at ?? new Date().toISOString(), ...x.account, ...(was ? { stop: x.account.stop ?? was.stop ?? null } : {}) })) put.set(p, v)
      if (x.active || !to) to = id
    }
    b.disabled = true
    if (await save([...put], 'Restored')) { Store.use(to); ui.month = ''; ui.range = 'all'; ui.fresh = true; close(); render() } else b.disabled = false
  }

  /* ---- a private link: the journal lies sealed in the page or beside it, and only the link can open it ---- */
  let sealed = key ? 'opening' : ''                                        // then the accounts inside, or 'shut'
  const inside = () => sum(sealed, x => x.days.length), visiting = () => hosted && ios && !own && !ui.stay
  async function unseal() {
    try {
      const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)), here = $('#journal')
      const r = here ? null : await fetch('journal.bin'); if (r && !r.ok) throw 0
      const b = here ? bytes(here.content.textContent.trim()) : new Uint8Array(await r.arrayBuffer()), raw = bytes(key.replace(/-/g, '+').replace(/_/g, '/'))
      const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
      sealed = L.readBackup(JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, k, b.subarray(12)))))
    } catch { sealed = 'shut' }
    await moveIn()
  }
  async function moveIn() {                                                // onto the device once, and never over a journal that is there
    if (visiting() || !st.empty || !Store.isNew()) return render()
    if (!Array.isArray(sealed)) return render()
    ui.month = ''; ui.range = 'all'; ui.fresh = true
    await Store.apply(sealed.flatMap(x => pack(x, x.id, { at: new Date().toISOString(), ...x.account })))
    Store.use((sealed.find(x => x.active) ?? sealed[0]).id)
    if (own || !ios) history.replaceState(null, '', ios ? location.pathname : './')   // the key need not stay in the address
    toast(many(inside(), 'day') + ' loaded')
  }

  /* ---- saving files out ---- */
  async function give(name, text, type) {
    const f = ios && new File([text], name, { type }), sheetOk = f && navigator.canShare?.({ files: [f] })
    if (sheetOk) return navigator.share({ files: [f] }).then(() => true, e => { if (e.name !== 'AbortError') throw Error('Could not save the file.'); return false })   // "Save to Files" lives in the share sheet
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    return true
  }

  function dayList(filter) {
    ui.list = filter
    const D = whole().line.filter(d => filter === 'all' || d.outcome === filter).reverse()
    let mo = ''
    open('Days', seg('list', { all: 'All', win: 'Wins', be: 'Even', loss: 'Losses' }, filter, 'Show') + `<div class="long">${D.map(d => { const k = d.date.slice(0, 7), h = k === mo ? '' : `<h3>${day(mo = k, 'month')}</h3>`; return h + dayRow(d) }).join('') || '<p class="nil">None</p>'}</div>`, 'tall')
  }

  /* ---- every action ---- */
  const acts = {
    close, log: d => ticket(d), day: d => ticket(d), saveday: saveDay, days: dayList, list: dayList, k: typed,
    range: k => { ui.range = k; render() }, kind: k => { ui.kind = k; ui.pick = ''; render() },
    pick: k => { const x = $('#cols').scrollLeft; ui.pick = k; render(); $('#cols').scrollLeft = x },
    month: n => { const k = L.addMonth(ui.month, +n); if (k > today().slice(0, 7)) return; ui.month = k; render(); main.dataset.go = +n > 0 ? 'on' : 'back' },
    see: k => { if (k <= today().slice(0, 7)) { ui.month = k; render() } },
    hide: () => { ui.hide = !ui.hide; Store.local('vault.hide', ui.hide ? '1' : null); render() },
    shift: n => { let d = L.add(T.date, +n); while (!L.isWeekday(d)) d = L.add(d, +n); moveTo(d) },
    out: o => { if (T.by === 'bal' && o !== 'be' && T.out !== 'be') return; const c = amount(); if (o === 'be' && T.out !== 'be') T.neg = c ? c < 0 : T.out === 'loss'; T.out = o; T.dirty = true; paint(); ready() },
    flip: () => { T.neg = !T.neg; T.dirty = true; paint(); ready() },
    swap: () => { const c = amount(), from = L.opening(acct(), st.days, st.flows, T.date) + L.leaving(st.flows, T.date); if (T.by === 'amt') { T.by = 'bal'; T.bal = T.amt && c !== null && from + c >= 0 ? group(plain(from + c)) : '' } else { if (c !== null && T.bal) { T.out = outcome(c); T.neg = c < 0; T.amt = group(plain(Math.abs(c))) } T.by = 'amt' } over = !!T[T.by]; drawTicket(); if (!touch) $('#amt').select() },
    panel: k => { T.panel = T.panel === k ? '' : k; if (T.panel === 'trades' && !T.trades) { T.trades = 1; T.dirty = true } panel(); paint() },
    trades: n => { T.trades = Math.min(99999, Math.max(0, (T.trades || 0) + +n)); T.dirty = true; panel(); paint() },
    sym: s => { const i = T.parts.findIndex(p => p.symbol === s); if (i >= 0) T.parts.splice(i, 1); else T.parts.push({ symbol: s, neg: T.out === 'loss', amt: '' }); T.dirty = true; panel(); paint() },
    psign: i => { T.parts[+i].neg = !T.parts[+i].neg; T.parts[+i].typed = true; T.dirty = true; panel(); paint() },
    drop: async () => { const d = T.date, b = whole().now; if (await save([[path('days', d), null]], `${day(d)} deleted`)) { close(); render(); settle(b) } },
    undo: async () => { const ops = undoOps, b = acct() && whole().now; undoOps = null; if (!ops) return; if (await save(ops, 'Undone')) { $('#toast button')?.remove(); render(); if (b !== null && acct()) settle(b) } },
    flows: flowList, flow: id => flowSheet(id === 'new' ? null : st.flows.find(f => f.id === id)), dir: k => { F.dir = k; paintFlow(); ready() }, saveflow: saveFlow,
    dropflow: async id => { if (await save([[path('flows', id), null]], 'Deleted')) { close(); render() } },
    accounts: () => open('Accounts', `${st.accounts.map(x => btn('use:' + x.id, `<span class="grow">${esc(x.name)}</span>${x.id === st.id ? icon('check', 20) : ''}`, 'item')).join('')}${btn('account:new', icon('plus', 18) + 'Add account', 'line')}`),
    use: id => { close(); if (id !== st.id) { ui.month = ''; ui.pick = ''; ui.fresh = true; Store.use(id) } }, account: accountSheet, saveaccount: saveAccount,
    dropaccount: id => confirm('Delete account?', `${esc(st.accounts.find(a => a.id === id).name)} and all its days.`, 'dropaccount2:' + id, 'Delete'),
    dropaccount2: async id => { const next = st.accounts.find(a => a.id !== id).id; if (await save([...await emptyOps(id), [`accounts/${id}`, null]], 'Account deleted')) { Store.use(next); close(); render() } },
    wipe: () => confirm('Delete all data?', 'Every account and day. Export a backup first if you may want it back.', 'wipe2', 'Delete all'),
    wipe2: async () => { const ops = []; for (const a of st.accounts) ops.push(...await emptyOps(a.id), [`accounts/${a.id}`, null]); if (await save(ops, 'Deleted')) { ui.month = ''; close(); location.hash = 'overview'; render() } },
    import: importSheet, file: () => file.click(), breplace: () => { B.replace = !B.replace; brokerSheet() }, bsave: saveBroker, restore,
    oldvault: () => restoreSheet(L.readBackup(old())),
    backup: async () => { if (await give(`vault-${today()}.json`, JSON.stringify(L.writeBackup(await Store.everything(), st.id)), 'application/json')) { Store.local('vault.saved', today()); if (ui.tab === 'settings') render() } },
    csv: () => give(`vault-${acct().name.replace(/[^\w-]+/g, '-').toLowerCase()}-${today()}.csv`, L.writeCsv(acct(), st.days, st.flows), 'text/csv'),
    ask, stay: () => { ui.stay = true; return key ? moveIn() : render() }, install: async () => { const p = offer; offer = null; await p.prompt(); render() },
    spoilt: () => give('vault-damaged.json', Store.local(Store.SPOILT) || '', 'application/json')
  }
  async function run(name, arg) { try { await acts[name]?.(arg) } catch (e) { fail(e) } }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]'); if (!b || b.disabled) return
    const act = b.dataset.do, i = act.indexOf(':'); run(i < 0 ? act : act.slice(0, i), i < 0 ? undefined : act.slice(i + 1))
  })
  document.addEventListener('keydown', e => {
    if ((sheet.open && !leaving) || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input,textarea,select,.plot') || !acct()) return
    if (e.key === 'n' || e.key === 'l') { e.preventDefault(); ticket() }
    if (ui.tab === 'calendar' && /^Arrow(Left|Right)$/.test(e.key)) run('month', e.key === 'ArrowLeft' ? '-1' : '1')
  })
  document.addEventListener('click', e => { const a = own && e.target.closest('a[href^="#"]'); if (a) { e.preventDefault(); if (location.hash !== a.hash) location.replace(a.hash) } })   // in the app, tabs are not pages to swipe back through
  addEventListener('scroll', () => document.documentElement.classList.toggle('scrolled', scrollY > 6), { passive: true })
  const tab = () => Object.keys(TABS).find(k => k === location.hash.slice(1)) ?? 'overview'
  function route() { ui.tab = tab(); if (sheet.open) close(); render(); scrollTo(0, 0); main.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, {}], { duration: calm() ? 0 : 200, easing: 'ease-out' }) }
  addEventListener('hashchange', route)
  let wide = innerWidth, rz
  addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; clearTimeout(rz); rz = setTimeout(refresh, 120) })
  /* ---- before it goes on the Home Screen: the new icon starts with nothing kept on the phone, so the site has to answer ---- */
  let live = null                                                          // true, false, or null while asking
  async function ask() {
    live = null; render(); let ok = false
    for (let i = 1; i < 4 && !ok; i++) {
      if (i > 1) await new Promise(go => setTimeout(go, 500 * i))
      ok = await fetch('manifest.webmanifest?ask=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout?.(6000) }).then(r => r.ok && !r.redirected, () => false)
    }
    live = ok; render()
  }
  const again = () => { if (visiting() && live === false) ask() }          // he switched networks and came back
  addEventListener('online', again)

  document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) { refresh(); again() } })

  ui.tab = tab()
  render()
  Store.open(() => refresh())
  if (key && (visiting() || (st.empty && Store.isNew()))) unseal()
  if (visiting() && (st.empty || key)) ask()
  if (hosted) {
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; if (ui.tab === 'settings') render() })
    navigator.storage?.persist?.().catch(() => {})
    const sw = navigator.serviceWorker, before = !!sw?.controller
    sw?.register('sw.js').catch(() => {})
    sw?.addEventListener('controllerchange', () => { if (before && !sheet.open && (visiting() || performance.now() < 15000)) location.reload() })   // a new version that arrives while opening shows at once; the install screen has nothing to lose, so it may come later
  }
})()
