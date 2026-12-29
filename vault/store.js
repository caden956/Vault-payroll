/* ---------- store: one journal, kept in this artifact's private database, or in this browser when the page is opened as a plain file ----------
   accounts/{id}                     the account and its settings
   accounts/{id}/days/{YYYY-MM-DD}   one document per trading day
   accounts/{id}/flows/{id}          one document per deposit, withdrawal or cost
   The page declares the database as owner-only, so nobody else can read it even if the link is shared. */
const Store = (() => {
  const KEY = 'vault.journal.v3', PICK = 'vault.account'
  const st = { mode: 'opening', accounts: [], id: null, days: [], flows: [], ready: false, empty: false, slow: false, lost: '', odd: new Set() }
  let db = null, tell = () => {}, stops = [], files = {}, timer = 0
  const local = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : (v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v), true) } catch { return null } }
  const wait = ms => new Promise(r => setTimeout(r, ms))
  const order = (a, b) => String(a.at || '').localeCompare(String(b.at || '')) || a.name.localeCompare(b.name)
  const account = () => st.accounts.find(a => a.id === st.id) || null

  const tidy = (kind, id, v) => {                                          // one damaged record must not take the page down: it is left out and counted
    try { return kind === 'accounts' ? { id, ...Ledger.cleanAccount(v) } : kind === 'days' ? Ledger.cleanDay({ ...v, date: id }) : Ledger.cleanFlow({ ...v, id }) }
    catch { st.odd.add(kind + '/' + id); return null }
  }
  const neat = (kind, rows) => rows.map(([id, v]) => tidy(kind, id, v)).filter(Boolean)
  function pick(id) { st.id = id; local(PICK, id) }
  function setAccounts(list) {
    st.accounts = list.sort(order)
    st.empty = !list.length
    const want = [st.id, local(PICK), list[0]?.id].find(id => list.some(a => a.id === id)) ?? null
    return want
  }

  /* the artifact's database */
  const heard = () => { clearTimeout(timer); st.slow = false }
  function lost(e) { st.lost = e?.code || 'unavailable'; heard(); tell() }
  function listen() {
    timer = setTimeout(() => { st.slow = true; tell() }, 10000)
    db.collection('accounts').onSnapshot(s => {
      const list = neat('accounts', s.docs.map(d => [d.id, d.data()]))
      if (!list.length && s.metadata.fromCache) return                      // an empty cached copy does not mean an empty journal
      if (!s.metadata.fromCache) heard()
      const want = setAccounts(list)
      if (want !== st.id || !stops.length) follow(want)
      if (want) return tell()
      mine().then(yes => { if (yes) st.ready = true; else st.mode = 'guest'; tell() })   // empty for everyone but the owner
    }, lost)
  }
  const mine = async () => { const u = await window.claude.use('user').catch(() => null); return (await u?.isOwner?.().catch(() => null)) !== false }
  function follow(id) {
    stops.forEach(f => f()); stops = []
    st.days = []; st.flows = []; st.odd = new Set(); st.ready = !id
    if (!id) { st.id = null; return }
    pick(id)
    const got = { days: false, flows: false }
    for (const k of ['days', 'flows']) stops.push(db.collection(`accounts/${id}/${k}`).onSnapshot(s => {
      if (!s.docs.length && s.metadata.fromCache && !got[k]) return
      st[k] = neat(k, s.docs.map(d => [d.id, d.data()])).sort(Ledger.byDate)
      got[k] = true
      if (!s.metadata.fromCache) heard()
      if (got.days && got.flows) { st.ready = true; tell() }
    }, lost))
  }
  async function write(path, v, again = true) {
    try { const ref = db.doc(path); await Promise.race([v === null ? ref.delete() : ref.set(v), wait(12000).then(() => { throw { code: 'unavailable' } })]) }
    catch (e) {
      if (!again || !['unavailable', 'resource_exhausted'].includes(e?.code)) throw e
      await wait(700 + Math.random() * 900)
      return write(path, v, false)
    }
  }

  /* this browser */
  function load() { try { files = JSON.parse(local(KEY) || '{}') } catch { files = {} } spreadOut() }
  function spreadOut() {
    const under = p => Object.keys(files).filter(k => k.startsWith(p) && !k.slice(p.length).includes('/')).map(k => [k.slice(p.length), files[k]])
    const want = setAccounts(neat('accounts', under('accounts/')))
    st.days = []; st.flows = []; st.id = null; st.ready = true
    if (!want) return
    pick(want)
    st.days = neat('days', under(`accounts/${want}/days/`)).sort(Ledger.byDate)
    st.flows = neat('flows', under(`accounts/${want}/flows/`)).sort(Ledger.byDate)
  }

  async function open(cb) {
    tell = cb
    if (window.claude?.use) {
      timer = setTimeout(() => { st.slow = true; tell() }, 10000)
      db = await window.claude.use('db').catch(() => null)
      clearTimeout(timer)
      if (db) { st.mode = 'cloud'; return listen() }
      st.mode = 'blocked'; st.slow = false
      return tell()
    }
    st.mode = local('vault.test', '1') ? 'device' : 'memory'                // memory: this browser keeps nothing between visits
    load(); tell()
    addEventListener('storage', e => { if (e.key === KEY || e.key === null) { load(); tell() } })
  }
  function use(id) {
    if (id === st.id) return
    if (st.mode === 'cloud') follow(id); else { pick(id); spreadOut() }
    tell()
  }
  /* ops: [[path, data or null], ...]. Resolves to the ops that would undo them. */
  async function apply(ops, progress) {
    const undo = await Promise.all(ops.map(async ([p]) => [p, await now(p)]))
    if (st.mode === 'cloud') {
      const q = ops.slice()
      let failed = null, done = 0
      await Promise.all(Array.from({ length: Math.min(4, q.length) }, async () => {
        while (q.length && !failed) { const [p, v] = q.shift(); try { await write(p, v); progress?.(++done, ops.length) } catch (e) { failed = e } }
      }))
      if (failed) throw Error(failed.code === 'quota_exceeded' ? 'The journal is full. Delete an old account first.' : failed.code === 'invalid_argument' ? 'This view can only read the journal.' : 'Could not reach your journal. Check the connection and save again.')
    } else {
      const next = { ...files }
      for (const [p, v] of ops) if (v === null) delete next[p]; else next[p] = v
      if (st.mode === 'device' && !local(KEY, JSON.stringify(next))) throw Error('This browser has no room left to save.')
      files = next; spreadOut(); tell()
    }
    return undo.reverse()
  }
  async function now(path) {
    const [, id, kind, k] = path.split('/')
    const strip = (o, x) => { if (!o) return null; const { [x]: _, ...v } = o; return v }
    if (!kind) return strip(st.accounts.find(a => a.id === id), 'id')
    if (id === st.id) return kind === 'days' ? st.days.find(d => d.date === k) ?? null : strip(st.flows.find(f => f.id === k), 'id')
    if (st.mode !== 'cloud') return files[path] ?? null
    const s = await db.doc(path).get()
    return s.exists ? s.data() : null
  }
  async function everything() {                                            // all accounts, for a backup
    return Promise.all(st.accounts.map(async ({ id, ...a }) => {
      if (id === st.id) return { id, account: a, days: st.days, flows: st.flows }
      const [d, f] = st.mode === 'cloud'
        ? (await Promise.all(['days', 'flows'].map(k => db.collection(`accounts/${id}/${k}`).get()))).map(s => s.docs.map(x => [x.id, x.data()]))
        : ['days', 'flows'].map(k => Object.entries(files).filter(([p]) => p.startsWith(`accounts/${id}/${k}/`)).map(([p, v]) => [p.split('/')[3], v]))
      return { id, account: a, days: neat('days', d).sort(Ledger.byDate), flows: neat('flows', f).sort(Ledger.byDate) }
    }))
  }
  return { st, open, use, apply, everything, account, local }
})()
