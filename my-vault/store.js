/* ---------- store: one journal, kept on this device and sent nowhere ----------
   accounts/{id}                     the account and its settings
   accounts/{id}/days/{YYYY-MM-DD}   one record per trading day
   accounts/{id}/flows/{id}          one record per deposit, withdrawal or cost */
const Store = (() => {
  const KEY = 'vault.journal.v3', PICK = 'vault.account', SPOILT = 'vault.journal.damaged'
  const st = { mode: 'opening', accounts: [], id: null, days: [], flows: [], ready: false, empty: false, spoilt: false, odd: new Set() }
  let tell = () => {}, files = {}
  const local = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v), true) } catch { return null } }
  const order = (a, b) => String(a.at || '').localeCompare(String(b.at || '')) || a.name.localeCompare(b.name)
  const account = () => st.accounts.find(a => a.id === st.id) || null

  function tidy(kind, id, v) {                                             // one damaged record must not take the page down: it is left out and counted
    try { return kind === 'accounts' ? { id, ...Ledger.cleanAccount(v) } : kind === 'days' ? Ledger.cleanDay({ ...v, date: id }) : Ledger.cleanFlow({ ...v, id }) }
    catch { st.odd.add(kind + '/' + id); return null }
  }
  const under = (p, kind) => Object.keys(files).filter(k => k.startsWith(p) && !k.slice(p.length).includes('/')).map(k => tidy(kind, k.slice(p.length), files[k])).filter(Boolean)
  const days = id => under(`accounts/${id}/days/`, 'days').sort(Ledger.byDate), flows = id => under(`accounts/${id}/flows/`, 'flows').sort(Ledger.byDate)
  function read() {                                                        // what the device holds now; a text that cannot be read is put aside, never written over
    const text = local(KEY)
    try { const j = JSON.parse(text || '{}'); if (!j || typeof j !== 'object' || Array.isArray(j)) throw 0; return j }
    catch { st.spoilt = true; local(SPOILT, text); return {} }
  }
  function spreadOut() {
    st.odd = new Set(); st.accounts = under('accounts/', 'accounts').sort(order); st.empty = !st.accounts.length; st.ready = true
    st.id = [st.id, local(PICK), st.accounts[0]?.id].find(id => st.accounts.some(a => a.id === id)) ?? null
    st.days = st.id ? days(st.id) : []; st.flows = st.id ? flows(st.id) : []
    if (st.id) local(PICK, st.id)
  }

  function open(cb) {
    tell = cb
    st.mode = local('vault.test', '1') ? 'device' : 'memory'; local('vault.test', null)   // memory: this browser keeps nothing between visits
    files = read(); spreadOut(); tell()
    addEventListener('storage', e => { if (st.mode === 'device' && (e.key === KEY || e.key === null)) { files = read(); spreadOut(); tell() } })
  }
  function use(id) { if (id === st.id) return; st.id = id; spreadOut(); tell() }

  /* ops: [[path, data or null], ...], all or nothing. Resolves to the ops that would undo them. */
  async function apply(ops) {
    const next = st.mode === 'device' && local(KEY) !== null ? read() : { ...files }, undo = []   // start from what is stored now, so a second window never loses the first one's work
    for (const [p, v] of ops) { undo.push([p, next[p] ?? null]); if (v === null) delete next[p]; else next[p] = v }
    if (st.mode === 'device' && !local(KEY, JSON.stringify(next))) throw Error('No room left to save on this device. Export a backup.')
    files = next; if (Object.keys(next).length) st.spoilt = false
    spreadOut(); tell()
    return undo.reverse()
  }
  const isNew = () => local(KEY) === null                                 // this device has never held a journal; one that was emptied on purpose is not new
  const everything = () => st.accounts.map(({ id, ...a }) => ({ id, account: a, days: days(id), flows: flows(id) }))   // all accounts, for a backup
  return { st, open, use, apply, everything, account, local, isNew, SPOILT }
})()
