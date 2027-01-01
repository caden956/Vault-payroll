/* ---------- ledger: dates, money and every calculation. No page code in here. ----------
   Money is whole US cents. Dates are New York calendar dates, 'YYYY-MM-DD'.
   account {id, name, base, fee, pay, stop}        base = starting balance, fee = usual withdrawal fee,
                                                   pay = salary as % of a green month, stop = daily stop as % of balance (null = none)
   day     {date, pnl, outcome, trades, parts, note, bias, plan}
                                                   outcome win | loss | be, trades null = not counted, parts [{symbol, net}],
                                                   bias neutral | mild | hot | really, plan true | false | null
   flow    {id, date, cash, fee, kind, pay, note}  cash > 0 deposit, < 0 withdrawal; fee comes off on top;
                                                   kind 'cost' = broker or data charge, 'credit' = broker credit; pay = the month a salary is for */
const Ledger = (() => {
  const SYMBOLS = ['MES', 'MNQ', 'MGC', 'NES', 'ES', 'NQ', 'GC', 'Other']
  const OLD_SYMBOLS = ['MES', 'MNQ', 'MGC', 'ES', 'NQ', 'GC', 'Other']   // what Vault 2.0 accepts
  const BIAS = { neutral: 'Neutral', mild: 'Mild', hot: 'Hot', really: 'Really hot' }
  const OUTCOME = { win: 'Win', be: 'Even', loss: 'Loss' }
  const MAX = 99999999999
  const uid = () => globalThis.crypto?.randomUUID?.() ?? 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const sum = (xs, f = x => x) => xs.reduce((t, x) => t + f(x), 0)
  const FEE = 3000                                                         // what Tradovate takes for a wire out, in cents: the fee to start from
  const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0

  /* ---- money ---- */
  const two = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const none = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
  const signOf = (n, plus) => n < 0 ? '−' : plus && n > 0 ? '+' : ''
  const money = (c, plus = false) => c == null || !Number.isFinite(c) ? '–' : signOf(Math.round(c), plus) + '$' + two.format(Math.abs(Math.round(c)) / 100)
  const short = (c, plus = true) => {                                      // for calendar cells and axes: −1,234
    const v = Math.abs(c) / 100
    return signOf(c, plus) + (v >= 1e6 ? two.format(v / 1e6) + 'm' : v >= 1e5 ? none.format(v / 1e3) + 'k' : v && v < 1 ? two.format(v) : none.format(v))
  }
  const pct = (r, dp = 2, plus = false) => {
    if (r == null || !Number.isFinite(r)) return '–'
    const t = (Math.abs(r) * 100).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })
    return (Number(t.replace(/,/g, '')) ? signOf(r, plus) : '') + t + '%'
  }
  const plain = c => (c / 100).toFixed(2)
  function parse(raw) {                                                    // '−$1,234.5', '$(37.50)', '12,50' -> cents, else null
    let s = String(raw ?? '').trim().replace(/[\u2212\u2013]/g, '-').replace(/[\s$]|USD/gi, ''), neg = false
    if (/^-?\(.*\)$/.test(s)) { neg = !s.startsWith('-'); s = s.replace(/[-()]/g, '') }
    if (/^[+-]/.test(s)) { if (s[0] === '-') neg = !neg; s = s.slice(1) }
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.')
    if (!/\d/.test(s) || !/^(\d{1,3}(,\d{3})+|\d*)(\.\d{0,2})?$/.test(s)) return null
    const [i, f = ''] = s.replace(/,/g, '').split('.')
    const c = Number(i || 0) * 100 + Number(f.padEnd(2, '0'))
    return Number.isSafeInteger(c) && c <= MAX ? (neg && c ? -c : c) : null
  }

  /* ---- dates ---- */
  const D = s => new Date(s + 'T12:00:00Z')
  const iso = d => d.toISOString().slice(0, 10)
  const add = (s, n) => iso(new Date(+D(s) + 864e5 * n))
  const dow = s => D(s).getUTCDay()
  const monday = s => add(s, -((dow(s) + 6) % 7))
  const addMonth = (m, n) => { const d = D(m + '-01'); d.setUTCMonth(d.getUTCMonth() + n); return iso(d).slice(0, 7) }
  const monthEnd = m => add(addMonth(m, 1) + '-01', -1)
  const isDate = s => typeof s === 'string' && /^(19|20)\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(+D(s)) && iso(D(s)) === s
  const isWeekday = s => isDate(s) && dow(s) > 0 && dow(s) < 6
  const closed = s => /-(12-25|01-01)$/.test(s)                            // index and metals futures do not trade on these two days
  const fmt = {
    day: { day: 'numeric', month: 'short' }, full: { weekday: 'short', day: 'numeric', month: 'short' },
    year: { day: 'numeric', month: 'short', year: 'numeric' }, long: { weekday: 'long', day: 'numeric', month: 'long' },
    month: { month: 'long', year: 'numeric' }, mon: { month: 'short' }
  }
  for (const k in fmt) fmt[k] = new Intl.DateTimeFormat('en-GB', { ...fmt[k], timeZone: 'UTC' })
  const day = (s, f = 'day') => s ? fmt[f].format(D(s.length === 7 ? s + '-01' : s)).replace(',', '').replace(/\bSept\b/, 'Sep') : ''
  const clocks = {}
  function wall(t, tz) {                                                   // what a clock in tz shows at instant t
    const f = clocks[tz] ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, x.value]))
    return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, sec: +p.second, utc: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) }
  }
  const NY = 'America/New_York'
  const ny = (t = new Date()) => wall(t, NY)
  function instant(date, min, tz = NY, sec = 0) {                          // the moment at which clocks in tz read this
    const want = Date.parse(date + 'T00:00:00Z') + min * 6e4 + sec * 1e3
    let t = want
    for (let i = 0; i < 3; i++) { const next = want - (wall(t, tz).utc - t); if (next === t) break; t = next }
    return new Date(t)
  }
  function lastSession(t = new Date()) {                                   // the latest weekday whose 09:30 New York open has passed
    const n = ny(t)
    let s = n.min < 570 ? add(n.date, -1) : n.date
    while (!isWeekday(s) || closed(s)) s = add(s, -1)
    return s
  }
  function futuresDay(t) {                                                 // trade date: the session that opens 18:00 New York belongs to the next day
    const n = ny(t)
    let s = n.min >= 1080 ? add(n.date, 1) : n.date
    while (!isWeekday(s)) s = add(s, 1)
    return s
  }

  /* ---- the running account ---- */
  function walk(a, days, flows) {                                          // every day and transfer in order, with the balance before and after
    const rows = [...flows.map(f => [f.date, f.cash > 0 ? 0 : 2, f]), ...days.map(d => [d.date, 1, d])]
      .sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1])
    let bal = a.base, cum = 0, top = 0, topDate = null, idx = 1, peak = 1
    return rows.map(([date, k, x]) => {
      const from = bal
      if (k !== 1) {
        bal += x.cash - (x.fee || 0)
        if (from <= 0 && x.cash > 0) idx = peak = 1                        // topped up after hitting zero: percentages start again
        return { kind: 'flow', date, flow: x, from, to: bal }
      }
      bal += x.pnl; cum += x.pnl
      const ret = from > 0 ? x.pnl / from : null
      if (ret !== null) idx *= Math.max(0, 1 + ret)
      if (cum > top) { top = cum; topDate = date }
      peak = Math.max(peak, idx)
      return { ...x, kind: 'day', from, to: bal, ret, dd: idx / peak - 1, cum, gap: top - cum, topDate }
    })
  }
  function tally(line) {                                                   // the statistics of any set of days
    const w = line.filter(d => d.outcome === 'win'), l = line.filter(d => d.outcome === 'loss'), n = line.length
    const won = sum(line, d => Math.max(0, d.pnl)), lost = sum(line, d => Math.max(0, -d.pnl)), net = won - lost
    const avgWin = w.length ? sum(w, d => d.pnl) / w.length : null, avgLoss = l.length ? sum(l, d => d.pnl) / l.length : null
    const size = avgWin && avgLoss ? avgWin / -avgLoss : null
    let streak = '', run = 0, longWin = 0, longLoss = 0, best = null, worst = null, since = null
    for (const d of line) {
      if (!best || d.pnl > best.pnl) best = d
      if (!worst || d.pnl < worst.pnl) worst = d
      if (d.outcome === 'be') continue
      if (d.outcome === streak) run++; else { streak = d.outcome; run = 1; since = d.date }
      if (streak === 'win') longWin = Math.max(longWin, run); else longLoss = Math.max(longLoss, run)
    }
    return {
      n, w: w.length, l: l.length, b: n - w.length - l.length, net, won, lost, avgWin, avgLoss, size, avg: n ? net / n : null,
      rate: w.length + l.length ? w.length / (w.length + l.length) : null, need: size ? 1 / (1 + size) : null,
      factor: lost ? won / lost : won ? Infinity : null, streak, run, since, longWin, longLoss, best, worst,
      trades: sum(line, d => d.trades || 0), uncounted: line.filter(d => d.trades == null).length
    }
  }
  function summary(a, days, flows, from = '', to = '9999') {
    const all = walk(a, days, flows), events = all.filter(e => e.date >= from && e.date <= to), before = all.filter(e => e.date < from)
    const line = events.filter(e => e.kind === 'day'), prev = before.filter(e => e.kind === 'day').at(-1)
    const open = before.at(-1)?.to ?? a.base, close = events.at(-1)?.to ?? open, end = line.at(-1) ?? prev
    const t = tally(line), moved = events.filter(e => e.kind === 'flow').map(e => e.flow)
    const paidIn = sum(moved, f => f.kind === 'credit' ? 0 : Math.max(0, f.cash)), capital = open + paidIn
    const low = line.reduce((m, d) => d.dd < m.dd ? d : m, { dd: prev?.dd ?? 0, date: null })
    const high = events.reduce((m, e) => e.to > m.to ? e : m, { to: open, date: null })
    return {
      ...t, events, line, open, close, now: all.at(-1)?.to ?? a.base, capital, ret: capital > 0 ? t.net / capital : null,
      low, dd: end?.dd ?? 0, gap: end?.gap ?? 0, topDate: end?.topDate ?? null, high,
      recover: end?.gap && close > 0 ? end.gap / close : null, paidIn,
      paidOut: sum(moved, f => f.kind === 'cost' ? 0 : Math.max(0, -f.cash)), credits: sum(moved, f => f.kind === 'credit' ? f.cash : 0),
      charges: sum(moved, f => (f.fee || 0) + (f.kind === 'cost' ? -f.cash : 0))
    }
  }
  const opening = (a, days, flows, date) => walk(a, days.filter(d => d.date < date), flows.filter(f => f.date < date || (f.date === date && f.cash > 0))).at(-1)?.to ?? a.base
  const leaving = (flows, date) => sum(flows.filter(f => f.date === date && f.cash < 0), f => f.cash - (f.fee || 0))

  function whatIf(a, days, flows, stop) {                                  // same days, but no day loses more than stop % of that day's opening balance
    let bal = a.base
    const cut = [], line = []
    const pts = walk(a, days, flows).map(e => {
      if (e.kind === 'flow') bal += e.flow.cash - (e.flow.fee || 0)
      else {
        const cap = -Math.round(Math.max(0, bal) * stop / 100)
        let pnl = e.pnl
        if (pnl < cap) { cut.push({ date: e.date, pnl, cap }); pnl = cap }
        bal += pnl
        line.push({ ...e, pnl })
      }
      return { date: e.date, kind: e.kind, bal, real: e.to }
    })
    return { pts, cut, end: bal, stats: tally(line) }
  }
  function spread(v, runs = 4000) {                                        // 90% range for the average day: resample the days with replacement
    if (v.length < 8) return null
    let s = 0x9e3779b9
    const rnd = () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
    const m = Array.from({ length: runs }, () => { let t = 0; for (let i = 0; i < v.length; i++) t += v[Math.floor(rnd() * v.length)]; return t / v.length }).sort((x, y) => x - y)
    return { lo: m[Math.floor(runs * .05)], hi: m[Math.floor(runs * .95)], up: m.filter(x => x > 0).length / runs }
  }

  const periodOf = { week: monday, month: s => s.slice(0, 7), quarter: s => s.slice(0, 4) + '-Q' + Math.ceil(+s.slice(5, 7) / 3), year: s => s.slice(0, 4) }
  function periods(line, kind) {                                           // newest first
    const m = new Map()
    for (const d of line) { const k = periodOf[kind](d.date); m.has(k) ? m.get(k).push(d) : m.set(k, [d]) }
    return [...m].map(([key, ds]) => ({ key, days: ds, open: ds[0].from, ...tally(ds), ret: ds[0].from > 0 ? sum(ds, d => d.pnl) / ds[0].from : null })).reverse()
  }
  const periodName = (key, kind) => kind === 'week' ? day(key) + ' – ' + day(add(key, 4)) : kind === 'month' ? day(key, 'month') : kind === 'quarter' ? key.slice(5) + ' ' + key.slice(0, 4) : key
  function split(line, of) {                                               // group days by a label; of returns [label, net] pairs
    const m = new Map()
    for (const d of line) for (const [k, net] of of(d)) {
      const r = m.get(k) ?? m.set(k, { key: k, n: 0, w: 0, l: 0, net: 0 }).get(k)
      r.n++; r.net += net; if (d.outcome === 'win') r.w++; if (d.outcome === 'loss') r.l++
    }
    return [...m.values()].map(r => ({ ...r, avg: r.net / r.n, rate: r.w + r.l ? r.w / (r.w + r.l) : null }))
  }
  function paydays(a, line, flows, now) {                                  // a share of each green month, nothing in a red one, once a month
    const taken = new Set()
    return periods(line, 'month').reverse().map(m => {
      const next = addMonth(m.key, 1), due = m.net > 0 ? Math.round(m.net * (a.pay || 0) / 100) : 0
      const flow = flows.find(f => f.pay === m.key) ?? flows.find(f => f.cash < 0 && !f.kind && !f.pay && !taken.has(f.id) && f.date.slice(0, 7) === next)
      if (flow) taken.add(flow.id)
      return { month: m.key, net: m.net, due, flow, state: flow ? 'paid' : m.key >= now.slice(0, 7) ? 'open' : due ? 'due' : 'skip' }
    }).reverse()
  }

  /* ---- checking what comes in ---- */
  const must = (ok, msg) => { if (!ok) throw Error(msg) }
  const cents = n => Number.isSafeInteger(n) && Math.abs(n) <= MAX
  const goodId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,72}$/.test(s)
  function cleanDay(d) {
    must(isWeekday(d?.date), `${d?.date ?? 'A day'} is not a weekday date.`)
    const at = day(d.date, 'year')
    must(cents(d.pnl), `${at}: the amount is not valid.`)
    must(d.outcome === 'be' || (d.outcome === 'win' && d.pnl > 0) || (d.outcome === 'loss' && d.pnl < 0), `${at}: the result does not fit the amount.`)
    const trades = d.trades ?? null
    must(trades === null || (Number.isInteger(trades) && trades > 0 && trades < 1e5), `${at}: the trade count is not valid.`)
    const parts = (Array.isArray(d.parts) ? d.parts : []).map(p => ({ symbol: String(p.symbol).slice(0, 12), net: p.net }))
    must(parts.every(p => cents(p.net)) && new Set(parts.map(p => p.symbol)).size === parts.length, `${at}: the instruments are not valid.`)
    must(!parts.length || sum(parts, p => p.net) === d.pnl, `${at}: the instruments do not add up to the day.`)
    const o = { date: d.date, pnl: d.pnl, outcome: d.outcome, trades, parts, note: String(d.note ?? '').slice(0, 2000) }
    if (d.bias in BIAS) o.bias = d.bias
    if (typeof d.plan === 'boolean') o.plan = d.plan
    return o
  }
  function cleanFlow(f) {
    must(isDate(f?.date) && cents(f.cash) && f.cash !== 0, 'A transfer in this file is not valid.')
    must(f.fee === undefined || (cents(f.fee) && f.fee >= 0 && (f.cash < 0 || f.fee === 0)), 'A transfer fee in this file is not valid.')
    const o = { id: goodId(f.id) ? f.id : uid(), date: f.date, cash: f.cash }
    if (f.fee) o.fee = f.fee
    if (f.kind === 'cost' || f.kind === 'credit') o.kind = f.kind
    if (/^\d{4}-\d\d$/.test(f.pay)) o.pay = f.pay
    if (f.note) o.note = String(f.note).slice(0, 200)
    return o
  }
  function cleanAccount(a) {
    const name = String(a?.name ?? '').trim().slice(0, 40)
    must(name, 'An account needs a name.')
    must(cents(a.base) && a.base >= 0, 'The starting balance must be zero or more.')
    const o = { name, base: a.base, fee: cents(a.fee) && a.fee >= 0 ? a.fee : /tradovate/i.test(name) ? FEE : 0, pay: a.pay >= 0 && a.pay <= 100 ? Number(a.pay) : 20, stop: a.stop > 0 && a.stop <= 100 ? Number(a.stop) : null }
    if (a.at) o.at = String(a.at)
    return o
  }

  /* ---- backups: reads the first Vault, Vault 2.0 and this one; writes a file that Vault 2.0 can open too ---- */
  function readBackup(j) {
    if (j && j.version === undefined && j.entries && typeof j.entries === 'object') {
      const c = n => { const x = typeof n === 'number' ? Math.round(n * 100) : null; must(cents(x), 'An amount in this file is not valid.'); return x }
      return [{
        id: 'main', account: cleanAccount({ name: 'Tradovate', base: c(j.base) }),
        days: Object.entries(j.entries).map(([date, n]) => cleanDay({ date, pnl: c(n), outcome: n > 0 ? 'win' : n < 0 ? 'loss' : 'be' })).sort(byDate),
        flows: (j.withdrawals || []).map(w => cleanFlow({ date: w.date, cash: -c(w.amount ?? w.amt) }))
      }]
    }
    must(j?.version === 2 && Array.isArray(j.accounts) && j.accounts.length, 'This is not a Vault backup.')
    return j.accounts.map(a => {
      const days = (a.days || []).map(d => cleanDay({ ...d, ...d.x })).sort(byDate)
      must(new Set(days.map(d => d.date)).size === days.length, 'The file has the same day twice.')
      const ids = new Set(), flows = (a.flows || []).map(cleanFlow).sort(byDate)
      for (const f of flows) { if (ids.has(f.id)) f.id = uid(); ids.add(f.id) }   // two transfers under one name stay two
      return {
        id: goodId(a.id) ? a.id : uid(), active: a.id === j.active,
        account: cleanAccount({ name: a.name, base: a.base, fee: a.defaultWithdrawalFee, ...a.x }),
        days, flows
      }
    })
  }
  function writeBackup(list, active) {
    return {
      version: 2, active, accounts: list.map(({ id, account: a, days, flows }) => ({
        id, name: a.name, base: a.base, defaultWithdrawalFee: a.fee || 0, x: { pay: a.pay, stop: a.stop },
        days: days.map(({ date, outcome, pnl, trades, note, parts, bias, plan }) => {
          const known = parts.every(p => OLD_SYMBOLS.includes(p.symbol)), x = {}
          if (bias) x.bias = bias
          if (typeof plan === 'boolean') x.plan = plan
          if (!known) x.parts = parts
          const old = known ? parts : split([{ outcome }], () => parts.map(p => [OLD_SYMBOLS.includes(p.symbol) ? p.symbol : 'Other', p.net])).map(r => ({ symbol: r.key, net: r.net }))
          return { date, outcome, pnl, trades: trades ?? null, note: note || '', parts: old, ...(Object.keys(x).length ? { x } : {}) }
        }), flows
      })), exportedAt: new Date().toISOString()
    }
  }
  const cell = v => { const s = String(v ?? ''); return '"' + (/^\s*[=+@\t\r-]/.test(s) && !/^-?[\d.]+$/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"' }
  function writeCsv(a, days, flows) {
    const rows = [['New York date', 'Type', 'Result', 'Net P&L', 'Cash in or out', 'Fee', 'Balance', 'Return %', 'Trades', 'Instruments', 'Bias', 'Followed plan', 'Note']]
    rows.push(['', 'Starting balance', '', '', '', '', plain(a.base), '', '', '', '', '', ''])
    for (const e of walk(a, days, flows)) rows.push(e.kind === 'flow'
      ? [e.date, e.flow.kind === 'cost' ? 'Cost' : e.flow.kind === 'credit' ? 'Credit' : e.flow.cash > 0 ? 'Deposit' : 'Withdrawal', '', '', plain(e.flow.cash), plain(e.flow.fee || 0), plain(e.to), '', '', '', '', '', e.flow.note || '']
      : [e.date, 'Day', OUTCOME[e.outcome], plain(e.pnl), '', '', plain(e.to), e.ret === null ? '' : (e.ret * 100).toFixed(2), e.trades ?? '', e.parts.map(p => p.symbol + ' ' + plain(p.net)).join('; '), BIAS[e.bias] || '', e.plan === undefined ? '' : e.plan ? 'Yes' : 'No', e.note])
    return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
  }

  /* ---- broker files ---- */
  function csvRows(text) {
    const rows = []
    let row = [], f = '', q = false
    const s = text.replace(/^\uFEFF/, '')
    for (let i = 0; i < s.length; i++) {
      const c = s[i]
      if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
      else if (c === '"' && !f) q = true
      else if (c === ',') { row.push(f); f = '' }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = '' }
      else f += c
    }
    if (f || row.length) { row.push(f); rows.push(row) }
    return rows.filter(r => r.some(x => x.trim()))
  }
  const root = c => /^([A-Z0-9]{1,6}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(String(c).trim().toUpperCase())?.[1] || String(c).trim().toUpperCase().slice(0, 12) || 'Other'
  function when(s) {                                                       // '12/02/2026 23:17:51' or ISO -> {date, min, sec}
    const u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d\d)(?::(\d\d))?\s*([AP]M)?)?/i.exec(s.trim()), i = /^(\d{4})-(\d\d)-(\d\d)(?:[ T]+(\d{1,2}):(\d\d)(?::(\d\d))?)?/.exec(s.trim())
    if (!u && !i) return null
    const [y, m, d, h = 0, mi = 0, se = 0] = u ? [u[3], u[1], u[2], u[4], u[5], u[6]] : i.slice(1)
    const hh = u?.[7] ? +h % 12 + (/p/i.test(u[7]) ? 12 : 0) : +h
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    return isDate(date) ? { date, min: hh * 60 + +mi, sec: +se, timed: (u ? u[4] : i[4]) !== undefined } : null
  }
  const CASH = [                                                           // Tradovate "Cash Change Type" -> what it is to this journal
    [/^newsession$/, null], [/^fundtransaction$/, 'move'], [/fundtransactionfee|depositfee|wirefee|nsfcheck|stoppayment/, 'movefee'],
    [/subscription|marketdata|deskfee|dormant|inactiv|seatlease|adduser|accountclosure|rithmic|^debit|escheat/, 'cost'],
    [/promo|courtesy|goodwill|payout/, 'credit'],
    [/paired|commission|exchange|clearing|nfa|brokerage|routing|liquidation|settlement|adjustment|reconcil|ipfee|thirdparty|fundingrate|optionstrade|swaptrade/, 'trade']
  ]
  const key = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')
  function readBroker(text, { tz = NY, perTrip = 0, account = null } = {}) {
    const rows = csvRows(text), head = (rows.shift() || []).map(key), at = (...n) => n.map(x => head.indexOf(x)).find(i => i >= 0) ?? -1
    must(rows.length, 'This file has no rows.')
    const days = new Map(), notes = [], flows = []
    const put = (date, sym, net, trip, traded = true) => {
      const d = days.get(date) ?? days.set(date, { date, net: 0, parts: {}, trips: new Set(), traded: false }).get(date)
      d.net += net; d.traded ||= traded; if (sym) d.parts[sym] = (d.parts[sym] || 0) + net; if (trip) d.trips.add(trip)
      return d
    }
    const finish = (kind, extra) => {
      for (const d of days.values()) if (!d.traded && d.net) flows.push({ date: d.date, cash: d.net, kind: d.net < 0 ? 'cost' : 'credit', note: 'Broker adjustment' })   // no trade that day
      const out = [...days.values()].filter(d => d.traded && isWeekday(d.date) && (d.net || d.trips.size || d.count || d.even)).map(d => {
        const loose = d.net - sum(Object.values(d.parts)), parts = Object.entries(d.parts).map(([symbol, net]) => ({ symbol, net }))
        if (loose && parts.length) parts.reduce((m, p) => Math.abs(p.net) > Math.abs(m.net) ? p : m).net += loose
        return { date: d.date, pnl: d.net, outcome: d.even ? 'be' : d.net > 0 ? 'win' : d.net < 0 ? 'loss' : 'be', trades: d.count || d.trips.size || null, parts }
      }).sort(byDate)
      return { kind, days: out, flows: flows.sort(byDate), notes, from: out[0]?.date, to: out.at(-1)?.date, ...extra }
    }
    const bad = i => Error(`Row ${i + 2} of this file could not be read.`)

    if (at('cashchangetype') >= 0 && at('delta') >= 0) {                   // Cash History: every cent that moved, fees included
      const c = { acc: at('account'), id: at('transactionid'), ts: at('timestamp'), date: at('date', 'tradedate'), delta: at('delta'), amt: at('amount'), type: at('cashchangetype'), con: at('contract') }
      const accounts = [...new Set(rows.map(r => (r[c.acc] || '').trim()))], pick = account ?? accounts[0], seen = new Set(), other = new Set()
      let list = rows.filter(r => (r[c.acc] || '').trim() === pick).map((r, i) => {
        const w = when(r[c.date] || r[c.ts] || ''), t = when(r[c.ts] || ''), delta = parse(r[c.delta]), amt = parse(r[c.amt])
        if (!w || delta === null) throw bad(i)
        return { id: r[c.id], date: w.date, stamp: t ? t.date + String(t.min).padStart(5, '0') + t.sec : w.date, delta, amt, type: r[c.type].trim(), con: (r[c.con] || '').trim() }
      }).filter(r => !r.id || (!seen.has(r.id) && seen.add(r.id)))
      if (list.length > 1 && list[0].date > list.at(-1).date) list.reverse()
      for (const r of list) {
        const type = key(r.type)
        let what = CASH.find(([re]) => re.test(type))
        if (!what) { other.add(r.type); what = [0, r.delta < 0 ? 'cost' : 'credit'] }
        const paired = /paired/.test(type) && !/cancel|adjust|reconcil/.test(type)
        if ((!r.delta && !paired) || what[1] === null) continue            // a trade closed where it was opened still counts as a trade
        if (what[1] === 'trade') {
          let date = r.date; while (!isWeekday(date)) date = add(date, 1)
          put(date, r.con ? root(r.con) : '', r.delta, paired ? r.stamp + r.con : null, !/adjust|reconcil/.test(type))
        }
        else if (what[1] === 'move') flows.push({ date: r.date, cash: r.delta })
        else if (what[1] === 'movefee') {
          const f = flows.findLast(f => f.cash < 0 && !f.kind && add(f.date, 7) >= r.date)
          if (f && r.delta < 0) f.fee = (f.fee || 0) - r.delta; else flows.push({ date: r.date, cash: r.delta, kind: r.delta < 0 ? 'cost' : 'credit', note: r.type })
        } else flows.push({ date: r.date, cash: r.delta, kind: what[1], note: r.type })
      }
      if (other.size) notes.push('Counted as a cost or credit: ' + [...other].join(', ') + '.')
      const last = list.at(-1)
      return finish('cash', { accounts, account: pick, end: last?.amt ?? null, endDate: last?.date, first: list[0] ? { date: list[0].date, before: list[0].amt === null ? null : list[0].amt - list[0].delta } : null })
    }
    if (at('boughttimestamp') >= 0 && at('soldtimestamp') >= 0 && at('pnl', 'pl') >= 0) {   // Performance: one row per closed trade, before fees, in the exporting device's time
      const c = { sym: at('symbol', 'contract'), qty: at('qty', 'pairedqty'), pnl: at('pnl', 'pl'), b: at('boughttimestamp'), s: at('soldtimestamp') }
      rows.forEach((r, i) => {
        const b = when(r[c.b] || ''), s = when(r[c.s] || ''), p = parse(r[c.pnl]), q = Number(r[c.qty])
        if (!b || !s || p === null || !(q > 0)) throw bad(i)
        const [tb, ts] = [b, s].map(x => +instant(x.date, x.min, tz, x.sec))
        put(futuresDay(new Date(Math.max(tb, ts))), root(r[c.sym]), p - Math.round(q * perTrip), Math.min(tb, ts) + r[c.sym])
      })
      return finish('trades', { needsFee: true })
    }
    must(!(at('orderid') >= 0 && at('filltime', 'fillid', 'avgprice', 'avgfillprice') >= 0), 'This is the Orders or Fills report, which has no P&L. Export Cash History instead.')
    const cd = at('newyorkdate', 'nydate', 'tradedate', 'date', 'day', 'closedate', 'exittime', 'closetime', 'timestamp')
    const cp = at('netplusd', 'netpl', 'netpnl', 'netprofit', 'totalrealizedpnl', 'realizedpnl', 'realizedpl', 'pnl', 'pl', 'profit', 'profitloss')
    must(cd >= 0 && cp >= 0, 'No P&L found in this file. Export Cash History from Tradovate.')
    const cs = at('symbol', 'contract', 'instrument'), ct = at('type'), cr = at('result', 'outcome'), cn = at('trades', 'tradecount')
    rows.forEach((r, i) => {
      if (!(r[cp] || '').trim() || (ct >= 0 && /deposit|withdraw|balance|cost|credit/i.test(r[ct]))) return
      const w = when(r[cd] || ''), p = parse(r[cp])
      if (!w || p === null) throw bad(i)
      if (!isWeekday(w.date)) return
      const d = put(w.date, cs >= 0 && r[cs]?.trim() ? root(r[cs]) : '', p, null), n = Number(r[cn])
      d.even = (d.even ?? true) && /^(even|breakeven|be)$/.test(key(r[cr] ?? ''))   // the file's own word for the day, as in Vault's spreadsheet
      if (Number.isInteger(n) && n > 0) d.count = (d.count || 0) + n
    })
    return finish('table', {})
  }

  return {
    SYMBOLS, FEE, BIAS, OUTCOME, uid, sum, byDate, money, short, pct, plain, parse, add, dow, monday, addMonth, monthEnd, isDate, isWeekday, closed, day, ny, instant, lastSession, futuresDay,
    walk, tally, summary, opening, leaving, whatIf, spread, periods, periodName, split, paydays, cleanDay, cleanFlow, cleanAccount, readBackup, writeBackup, writeCsv, readBroker, root
  }
})()
