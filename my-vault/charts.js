/* ---------- charts: every drawing in the app, as plain SVG ---------- */
const Charts = (() => {
  const TONE = { win: 'up', loss: 'down', be: 'even' }, HEX = { up: '#2bd98f', down: '#ff5c68', even: '#f7bc5b', blue: '#7fb0ff', moved: '#c9d3e6' }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const r1 = v => Math.round(v * 10) / 10
  let serial = 0

  function smooth(p) {                                                     // a soft line that never rises above or dips below a real day
    if (p.length < 3 || p.length > 200) return 'M' + p.map(q => r1(q[0]) + ' ' + r1(q[1])).join('L')
    const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0] || 1))
    const m = p.map((_, i) => i === 0 ? d[0] : i === p.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]))
    let s = `M${r1(p[0][0])} ${r1(p[0][1])}`
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1], [x, y] = p[i], h = (x - a) / 3
      s += `C${r1(a + h)} ${r1(b + m[i - 1] * h)} ${r1(x - h)} ${r1(y - m[i] * h)} ${r1(x)} ${r1(y)}`
    }
    return s
  }
  /* green above the starting line, red below it, fading out towards it */
  function twoTone(id, top, base, bottom, strong, faint = .02) {
    const at = r1(100 * Math.min(1, Math.max(0, (base - top) / (bottom - top || 1))))
    const box = `gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${r1(top)}" y2="${r1(bottom)}"`
    return `<linearGradient id="l${id}" ${box}><stop offset="${at}%" stop-color="${HEX.up}"/><stop offset="${at}%" stop-color="${HEX.down}"/></linearGradient>
      <linearGradient id="a${id}" ${box}><stop offset="0" stop-color="${HEX.up}" stop-opacity="${strong}"/><stop offset="${at}%" stop-color="${HEX.up}" stop-opacity="${faint}"/><stop offset="${at}%" stop-color="${HEX.down}" stop-opacity="${faint}"/><stop offset="100%" stop-color="${HEX.down}" stop-opacity="${strong}"/></linearGradient>`
  }

  function hold(el, show, hide) {                                          // hover, press or slide to read; a quick tap keeps the reading for a moment
    let x = 0, y = 0, t
    const rest = () => { if (el.isConnected) hide() }                      // not once the page has been drawn again
    el.onpointerdown = e => { clearTimeout(t); x = e.clientX; y = e.clientY; el.setPointerCapture?.(e.pointerId); show(e) }
    el.onpointermove = e => { if (e.pointerType === 'mouse' || e.buttons) show(e) }
    el.onpointerup = e => { if (e.pointerType !== 'mouse') t = setTimeout(rest, Math.hypot(e.clientX - x, e.clientY - y) < 8 ? 1800 : 0) }
    el.onpointerleave = e => { if (e.pointerType === 'mouse') hide() }
    el.onpointercancel = hide
  }
  const glow = (id, by) => `<filter id="g${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${by}"/></filter>`

  /* The balance: drag along it to read any day or transfer. Each point is { v: the balance, g: what trading has made so far, moved: a transfer }.
     The line is the real balance and the dotted level is the money put in, so money moving in or out steps both and never looks like a win or a loss. */
  function curve(el, pts, { label, months, read }) {
    const W = el.clientWidth, H = el.clientHeight, id = ++serial, top = 36, bottom = H - 42, side = 22, n = pts.length
    if (W < 80) return
    const v = pts.map(p => p.v), lo = Math.min(...v), hi = Math.max(...v), flat = hi === lo, tint = g => HEX[g > 0 ? 'up' : g < 0 ? 'down' : 'blue']
    const x = i => n < 2 ? W - side : (W - side) * i / (n - 1), y = c => flat ? H * .5 : top + (bottom - top) * (hi - c) / (hi - lo)
    const P = pts.map((p, i) => [x(i), y(p.v)]), end = P.at(-1), runs = [{ P: n < 2 ? [[0, end[1]], end] : [P[0]], put: v[0], still: true }], steps = []
    pts.forEach((p, i) => {                                                // a run of trading days between two transfers
      if (!i) return
      const r = runs.at(-1)
      if (p.moved) { r.P.push([x(i), y(v[i - 1])]); steps.push(`M${r1(x(i))} ${r1(y(v[i - 1]))}V${r1(y(p.v))}`); runs.push({ P: [P[i]], put: p.v - p.g, still: !p.g }) }
      else { r.P.push(P[i]); if (p.g) r.still = false }
    })
    let defs = '', areas = '', lines = '', rule = ''
    runs.forEach((r, k) => {
      const key = id + '_' + k, at = y(r.put), z = r1(Math.max(top - 14, Math.min(bottom + 14, at))), d = smooth(r.P), x0 = r1(r.P[0][0]), x1 = r1(r.P.at(-1)[0]), last = k === runs.length - 1
      if (Math.abs(z - at) < 1) rule += `M${x0} ${z}H${last ? W : x1}`
      if (r.P.length < 2) return
      if (!r.still) { defs += twoTone(key, Math.min(top, z), z, Math.max(bottom, z), .42); areas += `<path d="${d}L${x1} ${z}L${x0} ${z}Z" fill="url(#a${key})"/>` }
      lines += `<path d="${d}" stroke="${r.still ? HEX.blue : `url(#l${key})`}"/>`
    })
    const tag = (i, up) => {                                               // the highest and lowest point, named
      const [px, py] = P[i], a = px < 46 ? 'start' : px > W - 46 ? 'end' : 'middle'
      return `<text class="tip" x="${r1(px < 46 ? 8 : px > W - 46 ? W - 8 : px)}" y="${r1(up ? py - 12 : py + 20)}" text-anchor="${a}">${esc(label(v[i]))}</text>`
    }
    const iHi = v.indexOf(hi), iLo = v.lastIndexOf(lo), far = end[0], lit = px => px < .82 * far ? 1 : 1 - .88 * (px / far - .82) / .18
    const fade = [[0, 1], [.82 * far, 1], ...pts.flatMap((p, i) => p.moved ? [[x(i) - 16, lit(x(i))], [x(i), 0], [x(i) + 16, lit(x(i))]] : []), [far, .12]].filter(([px]) => px >= 0 && px <= far).sort((a, b) => a[0] - b[0])   // the colour under the line softens at each transfer and towards today
    let prev = -99                                                         // month names, never on top of each other
    const dates = months.map(([i, t]) => { const px = Math.max(20, x(i)), last = px > W - 60; if (px - prev < 52) return ''; prev = px; return `<text x="${last ? W - 14 : r1(px)}" y="${H - 4}" class="dim" ${last ? 'text-anchor="end"' : ''}>${esc(t)}</text>` }).join('')
    el.innerHTML = `<svg width="${W}" height="${H}" class="draw"><defs>${defs}${glow(id, 7)}<linearGradient id="f${id}" gradientUnits="userSpaceOnUse" x2="${r1(far)}">${fade.map(([px, o]) => `<stop offset="${(px / far).toFixed(4)}" stop-color="#fff" stop-opacity="${o.toFixed(2)}"/>`).join('')}</linearGradient><mask id="m${id}"><rect width="${r1(far)}" height="${H}" fill="url(#f${id})"/></mask></defs>
      <g mask="url(#m${id})">${areas}</g><path d="${rule || 'M0 0'}" class="rule"/>${dates}
      <g fill="none" stroke-width="7" stroke-opacity=".55" ${flat ? '' : `filter="url(#g${id})"`}>${lines}</g><path d="${steps.join('') || 'M0 0'}" class="moved"/><g fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${lines}</g>
      ${flat ? '' : (iHi > 0 ? tag(iHi, true) : '') + (iLo > 0 && iLo < n - 2 && v[0] - lo > .08 * (hi - lo) ? tag(iLo, false) : '')}
      <g class="end" fill="${tint(pts.at(-1).g)}"><circle cx="${r1(end[0])}" cy="${r1(end[1])}" r="11" opacity=".18"/><circle cx="${r1(end[0])}" cy="${r1(end[1])}" r="4.500"/></g>
      <g class="cur" visibility="hidden"><rect y="0" width="${W}" height="${H}" class="shade"/><path d="M0 8V${H - 22}" class="hair"/><circle r="10" opacity=".25"/><circle r="5" class="pin"/></g></svg>`
    const cur = el.querySelector('.cur'), [shade, hair, halo, pin] = cur.children
    let at = n
    const show = i => {
      i = Math.max(0, Math.min(n - 1, i)); if (i === at) return
      at = i
      const [px, py] = P[i], c = pts[i].moved ? HEX.moved : tint(pts[i].g)
      shade.setAttribute('x', px); hair.setAttribute('transform', `translate(${px} 0)`)
      for (const k of [halo, pin]) { k.setAttribute('cx', px); k.setAttribute('cy', py); k.setAttribute('fill', c) }
      cur.setAttribute('visibility', 'visible'); el.classList.add('held'); read(pts[i], i)
    }
    const hide = () => { if (at === n) return; at = n; cur.setAttribute('visibility', 'hidden'); el.classList.remove('held'); read(null) }
    const near = e => Math.round((e.clientX - el.getBoundingClientRect().left) / (W - side) * (n - 1))
    if (n < 2) return
    hold(el, e => show(near(e)), hide)
    el.onblur = () => { if (el.isConnected) hide() }
    el.onkeydown = e => {
      const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (k) { e.preventDefault(); show(at + k) } else if (e.key === 'Escape') hide()
    }
  }

  /* one light per day around a dial: wins run clockwise from the top, losses the other way, longer for bigger days */
  function dial(line) {
    const by = o => line.filter(d => d.outcome === o), big = (a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)
    const days = [...by('win').sort(big), ...by('be').sort(big), ...by('loss').sort(big).reverse()], n = days.length
    const max = Math.max(1, ...days.map(d => Math.abs(d.pnl))), R = 100, step = 2 * Math.PI / Math.max(1, n), wide = Math.max(1, Math.min(8, R * step * .52))
    const ray = (a, from, to) => [150 + from * Math.sin(a), 150 - from * Math.cos(a), 150 + to * Math.sin(a), 150 - to * Math.cos(a)].map(r1)
    const line2 = ([a, b, c, d], x) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" ${x}/>`
    const marks = Array.from({ length: 60 }, (_, i) => line2(ray(i * Math.PI / 30, 143, i % 5 ? 146 : 149), `class="mark${i % 5 ? '' : ' five'}"`)).join('')
    const id = ++serial, lights = days.map((d, i) => line2(ray((i + .5) * step, R, R + 6 + 30 * Math.sqrt(Math.abs(d.pnl) / max)), `class="ray ${TONE[d.outcome]}" stroke-width="${r1(wide)}" style="--i:${Math.round(40 * i / n)}"`)).join('')
    return { days, svg: `<svg viewBox="0 0 300 300" aria-hidden="true"><defs>${glow(id, 6)}<radialGradient id="k${id}" cy=".3"><stop stop-color="#1c212b"/><stop offset="1" stop-color="#0b0d12"/></radialGradient><linearGradient id="e${id}" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity=".04"/></linearGradient></defs>${marks}
      ${n ? `<g class="glow" filter="url(#g${id})">${lights}</g><g class="rays">${lights}</g>` : `<circle cx="150" cy="150" r="${R + 8}" class="off"/>`}<circle cx="150" cy="150" r="${R - 9}" fill="url(#k${id})" stroke="url(#e${id})" stroke-width="1.500"/></svg>` }
  }
  function turnDial(el, days, read) {                                      // press and slide around it to read each day
    if (!days.length) return
    const rays = [...el.querySelectorAll('.rays .ray')]
    const near = e => { const b = el.getBoundingClientRect(), a = Math.atan2(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY); return Math.floor(((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * days.length) % days.length }
    let on = -1
    const show = i => { if (i === on) return; rays[on]?.classList.remove('on'); on = i; rays[i].classList.add('on'); el.classList.add('held'); read(days[i]) }
    const hide = () => { if (on < 0) return; rays[on].classList.remove('on'); on = -1; el.classList.remove('held'); read(null) }
    hold(el, e => show(near(e)), hide)
  }

  /* small pictures inside the tiles and cards; they stretch to the width they are given */
  function spark(v, h = 44) {
    if (v.length < 2) v = [v[0] ?? 0, v[0] ?? 0]
    const id = ++serial, lo = Math.min(...v), hi = Math.max(...v), y = c => hi === lo ? h / 2 : 3 + (h - 6) * (hi - c) / (hi - lo), P = v.map((c, i) => [300 * i / (v.length - 1), y(c)]), path = smooth(P), base = y(v[0])
    return `<svg class="spark" viewBox="0 0 300 ${h}" preserveAspectRatio="none" aria-hidden="true"><defs>${twoTone(id, Math.min(3, base), base, Math.max(h - 3, base), .36)}</defs><path d="${path}L300 ${r1(base)}L0 ${r1(base)}Z" fill="url(#a${id})"/><path d="${path}" fill="none" stroke="url(#l${id})" stroke-width="2.250" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`
  }
  function under(v, h = 44) {                                              // depth below the best point: 0 at the top
    if (v.length < 2) v = [0, ...v, 0].slice(0, 2)
    const id = ++serial, lo = Math.min(...v, -1e-9), P = v.map((c, i) => [300 * i / (v.length - 1), 2 + (h - 4) * c / lo]), path = smooth(P)
    return `<svg class="spark" viewBox="0 0 300 ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="a${id}" x2="0" y2="1"><stop stop-color="${HEX.down}" stop-opacity=".04"/><stop offset="1" stop-color="${HEX.down}" stop-opacity=".42"/></linearGradient></defs><path d="${path}L300 0L0 0Z" fill="url(#a${id})"/><path d="${path}" fill="none" stroke="${HEX.down}" stroke-width="2.250" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`
  }
  function arc(won, lost) {                                                // dollars won against dollars lost; past the top makes money
    const all = won + lost, g = all ? 100 * won / all : 0, gap = won && lost ? 5 : 0, run = 'M12 60A48 48 0 0 1 108 60', part = (c, from, len) => len > 0 ? `<path d="${run}" pathLength="100" stroke="${c}" stroke-dasharray="${r1(len)} 200" stroke-dashoffset="${r1(-from)}"/>` : ''
    return `<svg class="arc" viewBox="0 0 120 68" aria-hidden="true"><g fill="none" stroke-width="11" stroke-linecap="round">${all ? part(HEX.up, 0, g - gap) + part(HEX.down, g + (g ? gap : 0), 100 - g - (g ? gap : 0)) : `<path d="${run}" stroke="rgba(255,255,255,.1)"/>`}</g><path d="M60 1v5" stroke="#fff" stroke-width="2.500" stroke-linecap="round"/></svg>`
  }
  function sticks(days, h = 44) {                                          // one stick per day, up or down
    const max = Math.max(1, ...days.map(d => Math.abs(d.pnl))), n = Math.max(days.length, 12), w = 300 / n, at = 300 - days.length * w
    return `<svg class="spark" viewBox="0 0 300 ${h}" preserveAspectRatio="none" aria-hidden="true">${days.map((d, i) => { const s = Math.max(1.5, (h / 2 - 1) * Math.sqrt(Math.abs(d.pnl) / max)); return `<rect x="${r1(at + i * w + w * .18)}" y="${r1(d.pnl < 0 ? h / 2 : h / 2 - s)}" width="${r1(w * .64)}" height="${r1(s)}" rx="1.500" fill="${HEX[TONE[d.outcome]]}"/>` }).join('')}</svg>`
  }
  return { curve, dial, turnDial, spark, under, arc, sticks, esc, tone: TONE }
})()
