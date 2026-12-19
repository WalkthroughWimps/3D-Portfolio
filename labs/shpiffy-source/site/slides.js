// Slides whose background is made of colors: bands (stripes, splits, a wave), a grid of cells, and circles.
// A change of slide is one timeline, so it can be played, reversed and scrubbed:
//   the content tucks away, the old slide's colors leave (grid cells cascade out, circles drop or spread into stripes),
//   the bands turn and re-sort, the new slide's colors arrive (cells push in, circles pop up), and the content tucks back out.
// Each slide owns how it arrives and how it leaves, so any slide can sit next to any other.
// startSlides() is called by the page renderer once the page's slides are in the document.
//   opts.page: the page id; opts.still: show only the first slide, at rest, with no dots, editor or animation (for thumbnails)
window.startSlides = function (opts = {}) {
  const COLOR = { blue: '#1746B0', red: '#D9222C', yellow: '#FFC41F', white: '#FFFFFF' }
  const themeColors = { blue: '--theme-blue', red: '--theme-red', yellow: '--theme-yellow', white: '--theme-paper' }
  function readThemeColors() {
    const style = getComputedStyle(document.documentElement)
    for (const [color, token] of Object.entries(themeColors)) COLOR[color] = style.getPropertyValue(token).trim() || COLOR[color]
  }
  readThemeColors()
  const P = Math.PI
  // Each slide carries its layout in data-layout (JSON), so a theme section can carry its own:
  //   a: degrees counterclockwise (0 = bands across, listed top to bottom; 90 = bands upright, listed left to right)
  //   wave: [size, waves across, phase]; bands: [color, share] or [[cell colors], share] for a grid row
  //   a grid also names rowBase / colBase: the solid color each row / column turns into while its cells are away
  // ---- Settings: some for every slide, some only for slides with a grid or circles ----
  const DEF = {
    speed: 100, colorMs: 1080, ease: 'smooth', turn: 'short', tuckMs: 650, tuckGap: 110, tuckStyle: 'slide', overlap: 180,
    gridIn: 'push', gridInStep: 200, gridInPause: 170, gridInLag: 0,
    gridOut: 'cascade', gridOutStep: 220, gridOutPause: 130, gridOutLag: 170,
    axis: 'rows', alt: true, first: -1, stepEase: 'clunk',
    discIn: 'auto', discOut: 'auto', discMs: 620, discGap: 110, bounce: 40, hop: 30,
  }
  const FIELDS = {
    speed: ['Speed', 25, 300, 5, '%'], colorMs: ['Colors move', 200, 3000, 20, ' ms'],
    ease: ['Easing', { smooth: 'Smooth', snappy: 'Snappy', springy: 'Springy', gentle: 'Gentle', linear: 'Even' }],
    turn: ['Bands turn', { short: 'The short way', ccw: 'Counterclockwise', cw: 'Clockwise' }],
    tuckMs: ['Each piece', 100, 1500, 10, ' ms'], tuckGap: ['Gap between pieces', 0, 300, 5, ' ms'],
    tuckStyle: ['Style', { slide: 'Slide under the colors', fade: 'Fade' }], overlap: ['Overlap with colors', 0, 1000, 10, ' ms'],
    gridIn: ['Cells arrive', { push: 'Push in (clunk)', cascade: 'Cascade', blinds: 'Blinds' }],
    gridInStep: ['Step', 60, 800, 10, ' ms'], gridInPause: ['Pause', 0, 600, 10, ' ms'], gridInLag: ['Lag between lines', 0, 600, 10, ' ms'],
    gridOut: ['Cells leave', { push: 'Push out', cascade: 'Cascade', blinds: 'Blinds' }],
    gridOutStep: ['Step', 60, 800, 10, ' ms'], gridOutPause: ['Pause', 0, 600, 10, ' ms'], gridOutLag: ['Lag between lines', 0, 600, 10, ' ms'],
    axis: ['Cells move', { rows: 'Across, in rows', cols: 'Up and down, in columns' }],
    first: ['First line moves', { '-1': 'Left / up', 1: 'Right / down' }], alt: ['Alternate directions'],
    stepEase: ['Step feel', { clunk: 'Clunk', smooth: 'Smooth', snap: 'Snap' }],
    discIn: ['Circles arrive', { auto: 'Auto', pop: 'Pop up', spread: 'Out of stripes' }],
    discOut: ['Circles leave', { auto: 'Auto', pop: 'Drop', spread: 'Spread into stripes' }],
    discMs: ['Time', 150, 2000, 10, ' ms'], discGap: ['Gap between circles', 0, 400, 5, ' ms'],
    bounce: ['Bounce', 0, 100, 1, '%'], hop: ['Hop height', 0, 80, 1, '%'],
  }
  const GROUPS = [
    ['This slide', ['speed', 'colorMs', 'ease', 'turn'], 'Arriving here: the bands move with these.'],
    ['Content', ['tuckMs', 'tuckGap', 'tuckStyle', 'overlap']],
    ['Grid arrives', ['gridIn', 'gridInStep', 'gridInPause', 'gridInLag'], null, 'grid'],
    ['Grid leaves', ['gridOut', 'gridOutStep', 'gridOutPause', 'gridOutLag'], null, 'grid'],
    ['Grid lines', ['axis', 'first', 'alt', 'stepEase'], null, 'grid'],
    ['Circles', ['discIn', 'discOut', 'discMs', 'discGap', 'bounce', 'hop'], 'Auto: next to a grid they jump into squares; next to upright bands they spread into stripes; otherwise they pop.', 'discs'],
  ]
  const STORE = 'slides-mock-transitions'
  let saved = {}
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {} } catch { }
  saved.global = { speed: 100, ...saved.global }; saved.slides = saved.slides || {}
  // settings tuned before slides had unique ids
  const OLD = { s1: 'home-welcome', s2: 'home-brands', s3: 'home-two-brands', s4: 'home-duo', s5: 'home-range', s6: 'home-shop', s7: 'home-wholesale' }
  for (const k in OLD) if (saved.slides[k]) { saved.slides[OLD[k]] = saved.slides[OLD[k]] || saved.slides[k]; delete saved.slides[k] }
  const keep = () => localStorage.setItem(STORE, JSON.stringify(saved))
  const slides = [...document.querySelectorAll('.slide')]
  if (!slides.length) return
  const pageId = opts.page || document.body.dataset.page || ''
  document.body.dataset.page = pageId
  // a slide may carry a second layout for portrait windows (taller than wide), in data-layout-portrait
  // and a third for short landscape windows (a phone on its side, height 480px or less), in data-layout-short
  const layoutOf = s => JSON.parse(innerHeight > innerWidth && s.dataset.layoutPortrait ? s.dataset.layoutPortrait : innerHeight <= 480 && innerWidth > innerHeight && s.dataset.layoutShort ? s.dataset.layoutShort : s.dataset.layout)
  const settings = i => ({ ...DEF, ...saved.slides[slides[i].id] })
  const T = (S, ms) => ms * 100 / S.speed * 100 / saved.global.speed

  // ---- Easing ----
  const back = s => t => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2
  const EASE = {
    smooth: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, snappy: t => t >= 1 ? 1 : 1 - 2 ** (-10 * t),
    springy: back(1.7), gentle: t => (1 - Math.cos(P * t)) / 2, linear: t => t,
  }
  const STEP = { clunk: t => t < .8 ? (t / .8) ** 3 : 1 + .05 * Math.sin((t - .8) / .2 * P), smooth: EASE.smooth, snap: EASE.snappy }
  const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))

  // ---- Bands ----
  const shape = l => ({ a: l.a, wave: [...l.wave], bands: l.bands.map(([c, h]) => ({ h, cells: (Array.isArray(c) ? c : [c]).map(c => ({ c, w: 1 })) })) })
  const key = b => b.cells.reduce((a, x) => (x.w > a.w ? x : a)).c // a band is known by its main color
  const flipped = s => ({ ...s, bands: [...s.bands].reverse().map(b => ({ ...b, cells: [...b.cells].reverse() })) })
  function pair(A, B, k) { // line two lists up by matching keys (longest common run); the rest shrink away or grow in, where they stand
    const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = k(A[i]) === k(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
    const out = []
    let i = 0, j = 0
    while (i < n || j < m) {
      if (i < n && j < m && k(A[i]) === k(B[j])) out.push([A[i++], B[j++]])
      else if (j >= m || i < n && L[i + 1][j] >= L[i][j + 1]) out.push([A[i++], null])
      else out.push([null, B[j++]])
    }
    return out
  }
  function plot(from, to, turn = 'short') { // half a turn later the same layout reads reversed
    let best = null
    for (let k = -3; k <= 3; k++) {
      const a = to.a + 180 * k, d = a - from.a
      if (turn === 'ccw' && d < -1e-6 || turn === 'cw' && d > 1e-6) continue
      if (!best || Math.abs(d) < Math.abs(best.d) - 1e-6 || Math.abs(Math.abs(d) - Math.abs(best.d)) < 1e-6 && d > 0) best = { a, d, k }
    }
    const target = best.k % 2 ? flipped(to) : { ...to }
    target.a = best.a
    return { from, to: target, bands: pair(from.bands, target.bands, key).map(([x, y]) => ({ x, y, cells: x && y ? pair(x.cells, y.cells, c => c.c) : (x || y).cells.map(c => x ? [c, null] : [null, c]) })) }
  }
  const at = (p, t) => ({
    a: mix(p.from.a, p.to.a, t), wave: p.from.wave.map((v, i) => mix(v, p.to.wave[i], t)),
    bands: p.bands.map(b => ({ go: b.x && b.y ? 0 : b.x ? t : 1 - t, h: Math.max(0, mix(b.x ? b.x.h : 0, b.y ? b.y.h : 0, t)), cells: b.cells.map(([x, y]) => ({ c: (x || y).c, w: Math.max(0, mix(x ? x.w : 0, y ? y.w : 0, t)) })) })),
  })

  // ---- Drawing ----
  const canvas = document.getElementById('bands'), g = canvas.getContext('2d')
  const W = () => innerWidth, H = () => innerHeight
  function paint(c) { g.fillStyle = g.strokeStyle = COLOR[c]; g.fill(); g.lineWidth = .8; g.stroke() } // the hairline hides seams
  const rect = (c, x, y, w, h) => { g.beginPath(); g.rect(x, y, w, h); paint(c) }
  const rrect = (c, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); paint(c) }
  const disc = d => { g.beginPath(); g.arc(d.x, d.y, Math.max(0, d.r), 0, 2 * P); g.fillStyle = COLOR[d.c]; g.fill() }
  // a circle in flight lifts toward you: a touch bigger, with a soft shadow, drawn over the ones at rest
  const lifted = (d, q) => {
    const lift = Math.sin(P * clamp(q))
    g.save(); g.shadowColor = 'rgba(20,24,60,.28)'; g.shadowBlur = 26 * lift; g.shadowOffsetY = 10 * lift
    disc({ ...d, r: d.r * (1 + .16 * lift) }); g.restore()
  }
  function blob(c, cx, bottom, wc, h, s) { // flat top and bottom wc wide, sides bulging out by s: a circle when wc = 0 and s = h / 2
    const cy = bottom - h / 2, n = 28
    g.beginPath()
    for (let k = 0; k <= n; k++) { const t = -1 + 2 * k / n; g.lineTo(cx + wc / 2 + s * Math.sqrt(1 - t * t), cy + t * h / 2) }
    for (let k = n; k >= 0; k--) { const t = -1 + 2 * k / n; g.lineTo(cx - wc / 2 - s * Math.sqrt(1 - t * t), cy + t * h / 2) }
    paint(c)
  }
  function bands(s) {
    const r = Math.min(devicePixelRatio || 1, 2), w = W(), h = H()
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r) }
    g.setTransform(r, 0, 0, r, 0, 0)
    const rad = s.a * P / 180, u = [Math.cos(rad), -Math.sin(rad)], n = [Math.sin(rad), Math.cos(rad)]
    const E = Math.abs(w * n[0]) + Math.abs(h * n[1]), L = Math.abs(w * u[0]) + Math.abs(h * u[1]), far = Math.max(w, h)
    const [size, waves, phase] = s.wave, m = Math.min(w, h)
    const wave = x => size * m * Math.sin(2 * P * waves * x / L + phase)
    const pt = (x, y) => [w / 2 + u[0] * x + n[0] * y, h / 2 + u[1] * x + n[1] * y]
    const total = s.bands.reduce((a, b) => a + b.h, 0) || 1
    const steps = 48, x0 = -L / 2 - far, x1 = L / 2 + far
    // an edge band on its way out slides past the edge, wave and all, instead of leaving a sliver in the corner
    const amp = Math.abs(size * m) + 2, gone = b => b ? EASE.smooth(clamp(b.go || 0)) * amp : 0
    const pad0 = gone(s.bands[0]), pad1 = s.bands.length > 1 ? gone(s.bands[s.bands.length - 1]) : 0, span = E + pad0 + pad1
    let y = -E / 2 - pad0
    s.bands.forEach((b, i) => {
      const y1 = y + b.h / total * span
      const top = i === 0 ? () => -E / 2 - far : x => y + wave(x), bottom = i === s.bands.length - 1 ? () => E / 2 + far : x => y1 + wave(x)
      const sum = b.cells.reduce((a, c) => a + c.w, 0) || 1
      let cx = -L / 2
      b.cells.forEach((c, j) => {
        const cx1 = cx + c.w / sum * L, a0 = j === 0 ? x0 : cx, a1 = j === b.cells.length - 1 ? x1 : cx1
        if (a1 - a0 > .01 && y1 - y > .01 || i === 0 || i === s.bands.length - 1) {
          g.beginPath()
          for (let k = 0; k <= steps; k++) { const x = a0 + (a1 - a0) * k / steps; g.lineTo(...pt(x, top(clamp(x, -L, L)))) }
          for (let k = steps; k >= 0; k--) { const x = a0 + (a1 - a0) * k / steps; g.lineTo(...pt(x, bottom(clamp(x, -L, L)))) }
          paint(c.c)
        }
        cx = cx1
      })
      y = y1
    })
  }
  function gridGeo(lay) { // cells in screen space, row by row
    const w = W(), h = H(), tot = lay.bands.reduce((a, b) => a + b.h, 0)
    let y = 0
    return lay.bands.map(b => {
      const y0 = y, sw = b.cells.reduce((a, c) => a + c.w, 0)
      y += b.h / tot * h
      let x = 0
      return b.cells.map(c => { const x0 = x; x += c.w / sw * w; return { c: c.c, x: x0, y: y0, w: x - x0, h: y - y0 } })
    })
  }

  // ---- A slide's colors, read from its layout and from the circles placed in its markup ----
  function scene(i) {
    const s = slides[i], L = layoutOf(s)
    const where = el => { let x = 0, y = 0; for (let e = el; e && e !== s; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop } return [x, y] } // position inside the slide, ignoring transforms
    const discs = [...s.querySelectorAll('[data-disc]')].map(el => { const [x, y] = where(el); return { c: el.dataset.disc, x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, r: el.offsetWidth / 2 } }).sort((a, b) => a.x - b.x)
    const grid = L.bands.some(b => Array.isArray(b[0])) ? { rowBase: L.rowBase, colBase: L.colBase } : null
    return { i, lay: shape(L), discs: grid ? [] : discs, grid, set: settings(i) }
  }
  const rest = sc => { bands(sc.lay); sc.discs.forEach(disc) }
  const upright = o => { const a = o.grid ? (o.set.axis === 'cols' ? 90 : 0) : o.lay.a; return Math.abs(((a % 180) + 180) % 180 - 90) < 30 }

  // Each phase draws one part of the change; t runs from 0 to its ms.
  function gridPhase(sc, into) { // into: the cells arrive over solid lines; otherwise they leave
    const S = sc.set, k = into ? 'In' : 'Out', style = S['grid' + k], e = STEP[S.stepEase]
    const step = T(S, S['grid' + k + 'Step']), pause = T(S, S['grid' + k + 'Pause']), lag = T(S, S['grid' + k + 'Lag'])
    const cols = S.axis === 'cols', geo = gridGeo(sc.lay)
    const lines = cols ? geo[0].map((_, j) => geo.map(r => r[j])) : geo
    const bases = (cols ? sc.grid.colBase : sc.grid.rowBase) || lines.map(l => l[0].c)
    const n = lines[0].length, span = step + pause, ms = n * span - pause + (lines.length - 1) * lag
    const skel = { a: cols ? 90 : 0, wave: [0, 1, 0], bands: lines.map((l, i) => ({ h: cols ? l[0].w : l[0].h, cells: [{ c: bases[i], w: 1 }] })) }
    const draw = t => {
      lines.forEach((l, i) => {
        const d = +S.first * (S.alt && i % 2 ? -1 : 1), q = j => e(clamp((t - i * lag - j * span) / step))
        const box = cols ? [l[0].x, 0, l[0].w, H()] : [0, l[0].y, W(), l[0].h], len = (cols ? box[3] : box[2]) / n
        rect(bases[i], ...box)
        g.save(); g.beginPath(); g.rect(...box); g.clip()
        let sum = 0
        for (let j = 0; j < n; j++) sum += q(j)
        l.forEach((c, j) => {
          const Q = q(d > 0 ? n - 1 - j : j) // the cell nearest the side they move toward goes first
          let off = 0, size = 1
          if (style === 'push') off = into ? -d * (n - sum) * len : d * sum * len
          else if (style === 'cascade') off = into ? -d * (1 - Q) * (d > 0 ? j + 1 : n - j) * len : d * Q * (d > 0 ? n - j : j + 1) * len
          else size = into ? Q : 1 - Q
          if (size <= 0) return
          if (cols) rect(c.c, c.x + c.w * (1 - size) / 2, c.y + off, c.w * size, c.h)
          else rect(c.c, c.x + off, c.y + c.h * (1 - size) / 2, c.w, c.h * size)
        })
        g.restore()
      })
    }
    return { ms, skel, draw }
  }
  function popPhase(sc, into) { // circles rise from below the bottom edge, or drop through it
    const S = sc.set, dur = T(S, S.discMs), gap = T(S, S.discGap), ds = sc.discs, ms = dur + gap * (ds.length - 1)
    const b = back(S.bounce / 25), e = into ? t => 1 - b(t) : t => 1 - b(1 - t)
    return { ms, skel: sc.lay, draw: t => { bands(sc.lay); ds.forEach((d, k) => disc({ ...d, y: d.y + (H() + d.r + 40 - d.y) * e(clamp((t - k * gap) / dur)) })) } }
  }
  function spreadPhase(sc, into) { // circles settle on the bottom, then spread left and right into upright stripes
    const S = sc.set, ms = T(S, S.discMs * 2.2), ds = sc.discs, n = ds.length
    const skel = { a: 90, wave: [0, 1, 0], bands: ds.map(d => ({ h: 1, cells: [{ c: d.c, w: 1 }] })) }
    const draw = t => {
      const A = into ? 1 - clamp(t / ms) : clamp(t / ms), w = W(), h = H()
      const sink = EASE.smooth(clamp(A / .4)), sp = EASE.smooth(clamp((A - .4) / .6))
      bands(sc.lay)
      ds.forEach((d, k) => {
        const x0 = k === 0 ? -80 : w * k / n, x1 = k === n - 1 ? w + 80 : w * (k + 1) / n
        blob(d.c, mix(d.x, (x0 + x1) / 2, sp), mix(mix(d.y + d.r, h, sink), h + 80, sp), mix(0, x1 - x0, sp), mix(2 * d.r, h + 200, sp), mix(d.r, 0, sp))
      })
    }
    return { ms, skel, draw }
  }
  function jumpPhase(C, G, back) { // circles copy themselves and jump to every square of their color; the rest of the grid is background
    const S = C.set, fly = T(S, S.discMs), gap = T(S, S.discGap), shapeMs = T(S, 460)
    const bg = C.lay.bands.reduce((a, b) => (b.h > a.h ? b : a)).cells[0].c
    const jobs = gridGeo(G.lay).flat().filter(c => c.c !== bg).map((c, k) => ({ c, k, src: C.discs.find(d => d.c === c.c) || { x: c.x + c.w / 2, y: c.y + c.h / 2, r: 0 } }))
    const last = new Map(jobs.map(j => [j.src, j.k]))
    const landed = (jobs.length - 1) * gap + fly, ms = landed + shapeMs
    const pl = plot(C.lay, { a: C.lay.a, wave: [...C.lay.wave], bands: [{ h: 1, cells: [{ c: bg, w: 1 }] }] })
    if (back) { // leaving: each square, one after another, rounds into a circle and leaps home, so they pass over one another
      const lead = shapeMs * .55, outMs = (jobs.length - 1) * gap + lead + fly
      const order = [...jobs].sort((a, b) => b.k - a.k).map((j, o) => ({ ...j, s: o * gap }))
      const first = new Map()
      order.forEach(j => { const end = j.s + lead + fly; if (!first.has(j.src) || end < first.get(j.src)) first.set(j.src, end) })
      const draw = t => {
        bands(at(pl, 1 - EASE.smooth(clamp((t - outMs * .45) / (outMs * .55)))))
        C.discs.forEach(d => {
          if (first.has(d)) { if (t >= first.get(d)) disc(d) }
          else disc({ ...d, r: d.r * EASE.smooth(clamp((t - (outMs - fly)) / fly)) })
        })
        const flying = []
        order.forEach(j => {
          const { c, src } = j, cx = c.x + c.w / 2, cy = c.y + c.h / 2, rho = Math.min(c.w, c.h) * .42
          const m = 1 - EASE.smooth(clamp((t - j.s) / shapeMs)), q = clamp((t - j.s - lead) / fly)
          if (q <= 0) { const ww = mix(2 * rho, c.w, m), hh = mix(2 * rho, c.h, m); rrect(c.c, cx - ww / 2, cy - hh / 2, ww, hh, mix(rho, 0, m)) }
          else if (q < 1) flying.push([j, q])
        })
        flying.forEach(([{ c, src }, q]) => {
          const e = EASE.smooth(q), cx = c.x + c.w / 2, cy = c.y + c.h / 2, rho = Math.min(c.w, c.h) * .42
          lifted({ c: c.c, x: mix(cx, src.x, e), y: mix(cy, src.y, e) - S.hop / 100 * H() * Math.sin(P * q), r: mix(rho, src.r, e) }, q)
        })
      }
      return { ms: outMs, draw }
    }
    const draw = t0 => {
      const t = back ? ms - t0 : t0, m = EASE.smooth(clamp((t - landed) / shapeMs))
      bands(at(pl, EASE.smooth(clamp(t / (landed * .5)))))
      C.discs.forEach(d => { if (!last.has(d)) disc({ ...d, r: d.r * (1 - EASE.smooth(clamp(t / fly))) }); else if (t < last.get(d) * gap) disc(d) })
      const flying = []
      jobs.forEach(({ c, k, src }) => {
        const q = clamp((t - k * gap) / fly)
        if (q <= 0) return
        const e = EASE.smooth(q), cx = c.x + c.w / 2, cy = c.y + c.h / 2, rho = Math.min(c.w, c.h) * .42
        const d = { c: c.c, x: mix(src.x, cx, e), y: mix(src.y, cy, e) - S.hop / 100 * H() * Math.sin(P * q), r: mix(src.r, rho, e) }
        if (m > 0) { const ww = mix(2 * rho, c.w, m), hh = mix(2 * rho, c.h, m); rrect(c.c, cx - ww / 2, cy - hh / 2, ww, hh, mix(rho, 0, m)) }
        else if (q < 1) flying.push([d, q])
        else disc(d)
      })
      flying.forEach(([d, q]) => lifted(d, q))
    }
    return { ms, draw }
  }
  function discPhase(sc, other, into) {
    const style = into ? sc.set.discIn : sc.set.discOut
    return (style === 'spread' || style === 'auto' && upright(other) ? spreadPhase : popPhase)(sc, into)
  }
  function morphPhase(A, B, from, to, both) { // the bands turn and re-sort; circles on both slides travel to their match
    const S = B.set, ms = T(S, S.colorMs), e = EASE[S.ease], pl = plot(from, to, S.turn), pop = back(1.6), left = [...B.discs]
    const pairs = both ? A.discs.map(a => { const k = left.findIndex(b => b.c === a.c); return [a, k < 0 ? null : left.splice(k, 1)[0]] }).concat(left.map(b => [null, b])) : []
    const draw = t => {
      const k = clamp(t / ms), h = H()
      bands(at(pl, e(k)))
      pairs.forEach(([a, b]) => {
        if (a && b) { const q = EASE.smooth(k); lifted({ c: a.c, x: mix(a.x, b.x, q), y: mix(a.y, b.y, q) - S.hop / 100 * h * .6 * Math.sin(P * q), r: mix(a.r, b.r, q) }, k) }
        else if (a) disc({ ...a, y: a.y + (h + a.r + 40 - a.y) * EASE.smooth(clamp(k * 2)) })
        else disc({ ...b, y: b.y + (h + b.r + 40 - b.y) * (1 - pop(clamp(k * 2 - 1))) })
      })
    }
    return { ms, draw }
  }

  // ---- One change of slide, as a timeline ----
  const MOVE = { down: ['translateY(100%)', 'inset(0 0 100% 0)'], up: ['translateY(-100%)', 'inset(100% 0 0 0)'], left: ['translateX(-100%)', 'inset(0 0 0 100%)'], right: ['translateX(100%)', 'inset(0 100% 0 0)'] }
  function tucks(slide, away, start, S) { // each piece slides behind the edge it is nearest to, as if under the colors, in reading order
    const bits = [...slide.querySelectorAll('.bit')].map(el => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => Math.abs(a.r.top - b.r.top) > 40 ? a.r.top - b.r.top : a.r.left - b.r.left)
    const dur = T(S, S.tuckMs), gap = T(S, S.tuckGap)
    const anims = bits.map(({ el }, i) => {
      const port = innerHeight > innerWidth, [move, clip] = MOVE[(port && (el.dataset.tuckPortrait || slide.dataset.tuckPortrait)) || el.dataset.tuck || slide.dataset.tuck || 'down']
      const hid = S.tuckStyle === 'fade' ? { opacity: 0, transform: 'translateY(2dvh)' } : { transform: move, clipPath: clip }
      const shown = S.tuckStyle === 'fade' ? { opacity: 1, transform: 'none' } : { transform: 'none', clipPath: 'inset(0 0 0 0)' }
      const a = el.animate(away ? [shown, hid] : [hid, shown], { duration: dur, delay: start + i * gap, easing: away ? 'cubic-bezier(.55,0,.8,.4)' : 'cubic-bezier(.25,.6,.3,1)', fill: 'both' })
      a.pause()
      return a
    })
    return { anims, end: start + Math.max(0, bits.length - 1) * gap + dur }
  }
  function build(i, j) {
    const A = scene(i), B = scene(j), parts = []
    if (A.discs.length && B.grid && A.set.discOut === 'auto') parts.push(jumpPhase(A, B, false))
    else if (A.grid && B.discs.length && B.set.discIn === 'auto') parts.push(jumpPhase(B, A, true))
    else {
      const both = A.discs.length > 0 && B.discs.length > 0
      const out = A.grid ? gridPhase(A, false) : A.discs.length && !both ? discPhase(A, B, false) : null
      const inn = B.grid ? gridPhase(B, true) : B.discs.length && !both ? discPhase(B, A, true) : null
      if (out) parts.push(out)
      parts.push(morphPhase(A, B, out ? out.skel : A.lay, inn ? inn.skel : B.lay, both))
      if (inn) parts.push(inn)
    }
    const away = tucks(slides[i], true, 0, A.set)
    const c0 = Math.max(0, away.end - T(A.set, A.set.overlap)), colors = parts.reduce((a, p) => a + p.ms, 0), c1 = c0 + colors
    const back = tucks(slides[j], false, Math.max(c0, c1 - T(B.set, B.set.overlap)), B.set)
    const anims = [...away.anims, ...back.anims]
    return {
      i, j, anims, ms: Math.max(c1, back.end),
      seek(t) {
        let c = clamp(t - c0, 0, colors)
        for (const p of parts) { if (c <= p.ms || p === parts[parts.length - 1]) { p.draw(Math.min(c, p.ms)); break } c -= p.ms }
        anims.forEach(a => { a.currentTime = t })
      },
    }
  }

  // ---- Slides ----
  if (opts.still) { // one slide at rest, nothing else
    slides.forEach((s, k) => { s.classList.toggle('on', k === 0); s.inert = k !== 0 })
    document.body.dataset.still = '1'
    const draw = () => rest(scene(0))
    addEventListener('shpiffy-theme-change', () => { readThemeColors(); draw() })
    draw(); document.fonts && document.fonts.ready.then(draw); addEventListener('resize', draw); addEventListener('load', draw)
    return
  }
  // Every page shares the dots and the editor (the menu comes from the site map).
  document.body.insertAdjacentHTML('beforeend', `<div id="dots" aria-label="Slides"></div>
<aside id="editor" aria-label="Transition settings" hidden>
  <header><span>Transitions for<b id="ed-title"></b></span><button id="ed-close" type="button" aria-label="Close">&times;</button></header>
  <div class="prev">
    <label for="ed-other">Try it against</label>
    <select id="ed-other"></select>
    <div><button id="ed-in" class="go" type="button">Arrive from it</button><button id="ed-out" class="go" type="button">Leave to it and back</button></div>
    <label for="ed-scrub">Scrub leaving</label>
    <input type="range" id="ed-scrub" min="0" max="1000" value="0">
  </div>
  <fieldset><legend>Whole site</legend><label for="ed-speed">Speed <output id="ed-speedOut"></output></label><input type="range" id="ed-speed" min="25" max="300" step="5"><label class="full"><input type="checkbox" id="ed-full"> Full motion, even when this device asks for less</label></fieldset>
  <div id="ed-fields"></div>
  <div class="acts"><button id="ed-copy" type="button">Copy all settings</button><button id="ed-reset" type="button">Reset this slide</button></div>
</aside>`)
  const editBtn = document.createElement('button'); editBtn.id = 'edit'; editBtn.type = 'button'; editBtn.className = 'tbtn navy'; editBtn.textContent = 'Transitions'
  editBtn.setAttribute('aria-expanded', 'false'); editBtn.setAttribute('aria-controls', 'editor')
  ;(window.Site ? Site.tools() : document.body).appendChild(editBtn)
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), dots = document.getElementById('dots')
  let index = 0, busy = false, scrub = null
  dots.innerHTML = slides.map((s, i) => `<button type="button" aria-label="${s.dataset.name}" data-go="${i}"></button>`).join('')
  const announce = () => document.dispatchEvent(new CustomEvent('slidechange', { detail: { index, id: slides[index].id, page: pageId } }))
  const mark = () => dots.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === index))
  const wait = ms => new Promise(r => setTimeout(r, ms))
  function begin(i, j) {
    slides.forEach((s, k) => { s.classList.toggle('on', k === i || k === j); s.inert = true })
    const r = build(i, j)
    r.seek(0)
    return r
  }
  function finish(r, forward) {
    r.anims.forEach(a => a.cancel())
    const k = forward ? r.j : r.i
    slides.forEach((s, n) => { s.classList.toggle('on', n === k); s.inert = n !== k })
    rest(scene(k))
  }
  const play = (r, t0, t1) => new Promise(done => {
    const s = performance.now(), dir = Math.sign(t1 - t0)
    const f = now => { const t = t0 + dir * (now - s); if (dir > 0 ? t >= t1 : t <= t1) { r.seek(t1); done() } else { r.seek(t); requestAnimationFrame(f) } }
    requestAnimationFrame(f)
  })
  function settle() { if (scrub) { finish(scrub, false); scrub = null; ui.scrub.value = 0 } }
  async function go(next) {
    next = clamp(next, 0, slides.length - 1)
    if (busy || next === index) return
    settle()
    busy = true
    const from = index
    index = next; mark(); fill(); history.replaceState(null, '', '#' + (next + 1))
    if (calm.matches && localStorage.getItem('slides-motion') !== 'full') { // less motion: a soft fade instead of the full change
      const ms = 180, out = [canvas, slides[from]].map(el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' }))
      await wait(ms)
      finish({ anims: [], j: next }, true)
      out.forEach(a => a.cancel())
      ;[canvas, slides[next]].forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms * 1.4 }))
      busy = false; announce(); return
    }
    const r = begin(from, next)
    await play(r, 0, r.ms)
    finish(r, true)
    busy = false
    announce()
  }

  // Scroll, arrow keys, swipe, the dots and the menu all move one slide; nothing scrolls the page.
  const mine = e => e.target.closest && e.target.closest('#editor')
  let pile = 0, quiet = 0
  addEventListener('wheel', e => {
    if (mine(e)) return
    e.preventDefault()
    if (busy || performance.now() < quiet) return
    pile += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (Math.abs(pile) > 40) { go(index + Math.sign(pile)); pile = 0; quiet = performance.now() + 500 }
  }, { passive: false })
  addEventListener('keydown', e => {
    if (mine(e) || e.target.matches('input,select,textarea')) return
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(index + 1) }
    if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(index - 1) }
    if (e.key === 'Home') go(0)
    if (e.key === 'End') go(slides.length - 1)
    if (e.key === 'e' || e.key === 'E') toggle()
  })
  let touch = null
  addEventListener('touchstart', e => { touch = mine(e) ? null : [e.touches[0].clientX, e.touches[0].clientY] }, { passive: true })
  addEventListener('touchend', e => {
    if (!touch) return
    const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1]
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 50) go(index + (Math.abs(dx) > Math.abs(dy) ? -Math.sign(dx) : -Math.sign(dy)))
    touch = null
  })
  document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go) })
  addEventListener('hashchange', () => { const n = +(/^#(\d{1,3})$/.exec(location.hash) || [])[1]; if (n) go(n - 1) })
  addEventListener('resize', () => { if (!busy) { settle(); rest(scene(index)) } })
  addEventListener('shpiffy-theme-change', () => { readThemeColors(); if (!busy) { settle(); rest(scene(index)) } })

  // ---- The transition editor: settings for the slide on screen, previews against any other slide ----
  const ed = document.getElementById('editor'), ui = {}
  ;['title', 'other', 'in', 'out', 'scrub', 'fields', 'copy', 'reset', 'speed', 'speedOut', 'full', 'close'].forEach(k => { ui[k] = document.getElementById('ed-' + k) })
  const opener = document.getElementById('edit')
  function toggle(open = ed.hidden) { settle(); ed.hidden = !open; opener.setAttribute('aria-expanded', open); if (open) fill() }
  opener.onclick = () => toggle(); ui.close.onclick = () => toggle(false)
  const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
  function fill() {
    if (ed.hidden) return
    const sc = scene(index), S = sc.set
    ui.title.textContent = `${index + 1}. ${slides[index].dataset.name}`
    const pick = +ui.other.value
    ui.other.innerHTML = slides.map((s, k) => k === index ? '' : `<option value="${k}">${k + 1}. ${esc(s.dataset.name)}</option>`).join('')
    ui.other.value = pick !== index && ui.other.querySelector(`[value="${pick}"]`) && ed.dataset.slide === String(index) ? pick : index < slides.length - 1 ? index + 1 : index - 1
    ed.dataset.slide = index
    ui.fields.innerHTML = GROUPS.filter(([, , , need]) => !need || need === 'grid' && sc.grid || need === 'discs' && sc.discs.length).map(([name, keys, note]) =>
      `<fieldset><legend>${name}</legend>${note ? `<p class="ed-note">${note}</p>` : ''}${keys.map(k => {
        const f = FIELDS[k], v = S[k], id = 'f-' + k
        if (f.length === 1) return `<label class="ed-check"><input type="checkbox" id="${id}" data-k="${k}" ${v ? 'checked' : ''}> ${f[0]}</label>`
        if (typeof f[1] === 'object') return `<label for="${id}">${f[0]}</label><select id="${id}" data-k="${k}">${Object.entries(f[1]).map(([o, t]) => `<option value="${o}" ${String(v) === o ? 'selected' : ''}>${t}</option>`).join('')}</select>`
        return `<label for="${id}">${f[0]} <output>${v}${f[4]}</output></label><input type="range" id="${id}" data-k="${k}" min="${f[1]}" max="${f[2]}" step="${f[3]}" value="${v}">`
      }).join('')}</fieldset>`).join('')
    ui.speed.value = saved.global.speed; ui.speedOut.textContent = saved.global.speed + '%'
  }
  ui.fields.addEventListener('input', e => {
    const el = e.target, k = el.dataset.k
    if (!k) return
    const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : k === 'first' ? +el.value : el.value
    const id = slides[index].id
    saved.slides[id] = { ...saved.slides[id], [k]: v }
    keep(); settle()
    if (el.type === 'range') el.previousElementSibling.querySelector('output').textContent = v + FIELDS[k][4]
  })
  ui.full.checked = localStorage.getItem('slides-motion') === 'full'
  ui.full.onchange = () => { if (ui.full.checked) localStorage.setItem('slides-motion', 'full'); else localStorage.removeItem('slides-motion') }
  ui.speed.oninput = () => { saved.global.speed = +ui.speed.value; ui.speedOut.textContent = ui.speed.value + '%'; keep(); settle() }
  ui.other.onchange = settle
  ui.in.onclick = async () => { // arrive here from the other slide, and stay
    if (busy) return
    settle(); busy = true
    const r = begin(+ui.other.value, index)
    await wait(400); await play(r, 0, r.ms); finish(r, true)
    busy = false
  }
  ui.out.onclick = async () => { // leave for the other slide, hold, then run it backward to come home
    if (busy) return
    settle(); busy = true
    const r = begin(index, +ui.other.value)
    await play(r, 0, r.ms); await wait(700); await play(r, r.ms, 0); finish(r, false)
    busy = false
  }
  ui.scrub.oninput = () => {
    if (busy) return
    if (!scrub) scrub = begin(index, +ui.other.value)
    scrub.seek(scrub.ms * ui.scrub.value / 1000)
  }
  ui.copy.onclick = () => navigator.clipboard.writeText(JSON.stringify(saved, null, 1)).then(() => { ui.copy.textContent = 'Copied'; setTimeout(() => { ui.copy.textContent = 'Copy all settings' }, 1200) })
  ui.reset.onclick = () => { delete saved.slides[slides[index].id]; keep(); settle(); fill() }

  const start = clamp((+(/^#(\d{1,3})$/.exec(location.hash) || [])[1] || 1) - 1, 0, slides.length - 1)
  slides.forEach((s, k) => { s.classList.toggle('on', k === start); s.inert = k !== start })
  index = start
  mark()
  rest(scene(index))
  announce()
  document.fonts && document.fonts.ready.then(() => { if (!busy) rest(scene(index)) })
  window.slidesDebug = { build, scene, go, get index() { return index } }
}
