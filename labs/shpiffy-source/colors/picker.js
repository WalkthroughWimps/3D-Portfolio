// Color picker, set up like the one in the RV Route Map: palette, color field, sliders, hex, recent, favorites, eyedropper.
// ColorPicker.open({ anchor, title, color, palette, recent, saved, change(hex), done(hex, kept), save(list) })
const ColorPicker = (() => {
  const MAX_SAVED = 36
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
  const toHex = list => '#' + list.map(x => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase()
  const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  function clean(text) {
    let t = String(text).trim().replace(/^#/, '')
    if (/^[0-9a-f]{3}$/i.test(t)) t = [...t].map(x => x + x).join('')
    return /^[0-9a-f]{6}$/i.test(t) ? '#' + t.toUpperCase() : null
  }
  function toHsl(hex) {
    const [r, g, b] = toRgb(hex).map(x => x / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo
    const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
    return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]
  }
  function fromHsl(h, s, l) {
    const a = s * Math.min(l, 1 - l)
    return toHex([0, 8, 4].map(n => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }))
  }

  const box = document.createElement('div')
  box.className = 'picker'
  box.hidden = true
  box.setAttribute('role', 'dialog')
  const slider = (key, text, max) => `<label><span>${text}</span><input type="range" data-s="${key}" min="0" max="${max}"><output></output></label>`
  box.innerHTML = `<div class="p-top"><i class="p-now"></i><strong></strong></div>
    <h4>Palette</h4><div class="p-set" data-set-of="palette"></div>
    <div class="p-field"><canvas width="300" height="100" aria-hidden="true"></canvas><i></i></div>
    <div class="p-sliders">${slider('sat', 'Strength', 100)}${slider(0, 'Red', 255)}${slider(1, 'Green', 255)}${slider(2, 'Blue', 255)}</div>
    <div class="p-hex"><label>Hex <input type="text" maxlength="7" spellcheck="false" autocomplete="off"></label><button type="button" data-p="drop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 21 1-4 9-9 3 3-9 9zM12 6l6 6M15 9l3-5a2 2 0 0 1 3 3l-5 3"/></svg>Eyedropper</button></div>
    <div class="p-recent"><h4>Recent</h4><div class="p-set" data-set-of="recent"></div></div>
    <div class="p-head"><h4>Favorites</h4><button type="button" data-p="save"></button></div><div class="p-set" data-set-of="saved"></div>
    <p class="p-hint">Right-click a color to add or remove it.</p>
    <p class="p-status" role="status"></p>
    <div class="p-act"><button type="button" data-p="cancel">Cancel</button><button type="button" class="p-ok" data-p="ok">OK</button></div>`
  document.body.append(box)
  const q = x => box.querySelector(x), canvas = q('canvas'), spot = q('.p-field i'), hexBox = q('.p-hex input'), status = q('.p-status')
  let job = null, start = '', now = '', hsl = [0, 0, 0], drawn = null, stopSampling = null

  function drawField() {
    if (drawn === hsl[1]) return
    drawn = hsl[1]
    const ctx = canvas.getContext('2d'), { width: w, height: h } = canvas
    for (let x = 0; x < w; x++) {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#fff')
      g.addColorStop(.5, fromHsl(x / w * 360, hsl[1], .5))
      g.addColorStop(1, '#000')
      ctx.fillStyle = g
      ctx.fillRect(x, 0, 1, h)
    }
  }
  const swatches = () => {
    for (const name of ['palette', 'recent', 'saved']) q(`[data-set-of=${name}]`).innerHTML = job[name].map(c => `<button type="button" data-c="${c}" class="${job.saved.includes(c) ? 'kept' : ''}" style="background:${c}" title="${c}" aria-label="${c}"></button>`).join('')
    q('.p-recent').hidden = !job.recent.length
    const kept = job.saved.includes(now)
    q('[data-p=save]').textContent = kept ? 'Remove this color' : 'Save this color'
    q('[data-p=save]').disabled = !kept && job.saved.length >= MAX_SAVED
  }
  // `from` keeps the hue and strength when the color itself can't hold them (greys, black, white).
  function set(hex, from, typing) {
    const before = now
    now = hex
    if (from) hsl = from
    else { const n = toHsl(hex); hsl = [n[1] ? n[0] : hsl[0], n[2] > 0 && n[2] < 1 ? n[1] : hsl[1], n[2]] }
    drawField()
    spot.style.cssText = `left:${hsl[0] / 3.6}%;top:${100 - hsl[2] * 100}%;background:${hex}`
    q('.p-now').style.background = hex
    if (!typing) hexBox.value = hex
    const values = { sat: Math.round(hsl[1] * 100) }
    toRgb(hex).forEach((x, i) => values[i] = x)
    box.querySelectorAll('[data-s]').forEach(x => { x.value = values[x.dataset.s]; x.nextElementSibling.textContent = values[x.dataset.s] })
    const save = q('[data-p=save]'), kept = job.saved.includes(now)
    save.textContent = kept ? 'Remove this color' : 'Save this color'
    save.disabled = !kept && job.saved.length >= MAX_SAVED
    if (before !== hex) job.change(hex)
  }
  function keep(c) {
    if (job.saved.includes(c)) job.saved = job.saved.filter(x => x !== c)
    else if (job.saved.length < MAX_SAVED) job.saved = [...job.saved, c]
    job.save(job.saved)
    swatches()
  }
  function place() {
    const a = job.anchor.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight
    box.style.left = clamp(a.left, 8, Math.max(8, innerWidth - w - 8)) + 'px'
    box.style.top = clamp(a.bottom + 8, 8, Math.max(8, innerHeight - h - 8)) + 'px'
  }
  function open(options) {
    close(true)
    job = options
    start = now = job.color
    hsl = toHsl(now)
    status.textContent = ''
    q('strong').textContent = job.title
    box.setAttribute('aria-label', job.title)
    box.hidden = false
    swatches()
    set(now)
    place()
    hexBox.focus({ preventScroll: true })
    hexBox.select()
  }
  // Clicking away or OK keeps the color. Cancel or Escape puts the old one back.
  function close(kept) {
    if (!job) return
    stopSampling?.()
    const { done, anchor, change } = job
    if (!kept && now !== start) change(start)
    box.hidden = true
    job = null
    done(kept ? now : start, kept && now !== start)
    if (anchor.isConnected) anchor.focus({ preventScroll: true })
  }

  // ---- Eyedropper ----
  // Chrome and Edge have one built in. Elsewhere, read the photo or solid color under the pointer.
  function imagePixel(img, x, y) {
    const r = img.getBoundingClientRect(), css = getComputedStyle(img), nw = img.naturalWidth, nh = img.naturalHeight
    if (!nw || !r.width) return null
    let w = r.width, h = r.height
    if (css.objectFit !== 'fill') { const k = (css.objectFit === 'cover' ? Math.max : Math.min)(w / nw, h / nh); w = nw * k; h = nh * k }
    const pos = css.objectPosition.split(' ').map(p => p.endsWith('%') ? parseFloat(p) / 100 : .5)
    const px = Math.floor((x - r.left - (r.width - w) * pos[0]) / w * nw), py = Math.floor((y - r.top - (r.height - h) * (pos[1] ?? .5)) / h * nh)
    if (px < 0 || py < 0 || px >= nw || py >= nh) return null
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const ctx = c.getContext('2d')
    try { ctx.imageSmoothingQuality = "high"; ctx.drawImage(img, Math.max(0, px - 2), Math.max(0, py - 2), 5, 5, 0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return d[3] > 200 ? toHex([...d].slice(0, 3)) : null } catch { return null }
  }
  const cssRgb = text => { const n = text.match(/[\d.]+/g)?.map(Number); return n && (n.length < 4 || n[3] > .95) ? toHex(n.slice(0, 3)) : null }
  function sample(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === tag || box.contains(el)) continue
      if (el instanceof HTMLImageElement) { const c = imagePixel(el, x, y); if (c) return c; continue }
      const css = getComputedStyle(el), fill = css.backgroundImage.match(/^linear-gradient\((rgba?\([^)]*\)), (rgba?\([^)]*\))\)$/)
      // Lettering is cut from a solid box, so the box alone doesn't say what is under the pointer.
      if ((css.maskImage || css.webkitMaskImage || 'none') !== 'none') continue
      if (el instanceof SVGGeometryElement && css.fill !== 'none') return cssRgb(css.fill)
      if (fill) {
        const r = el.getBoundingClientRect(), t = clamp((y - r.top) / r.height, 0, 1), [a, b] = [fill[1], fill[2]].map(cssRgb)
        return a && b ? toHex(toRgb(a).map((v, i) => v + (toRgb(b)[i] - v) * t)) : null
      }
      if (css.backgroundImage !== 'none') return null
      const solid = css.backgroundColor === 'rgba(0, 0, 0, 0)' ? null : cssRgb(css.backgroundColor)
      if (solid) return solid
    }
    return null
  }
  const tag = document.createElement('div')
  tag.className = 'p-tag'
  tag.hidden = true
  document.body.append(tag)
  async function eyedrop() {
    status.textContent = ''
    if (window.EyeDropper) {
      const mine = job
      box.style.visibility = 'hidden'
      try { const { sRGBHex } = await new EyeDropper().open(); const c = clean(sRGBHex) ?? toHex(sRGBHex.match(/\d+/g).slice(0, 3).map(Number)); if (job === mine) set(c) } catch {}
      box.style.visibility = ''
      return
    }
    const move = e => {
      const c = sample(e.clientX, e.clientY)
      tag.hidden = false
      tag.style.cssText = `left:${Math.min(e.clientX + 16, innerWidth - 130)}px;top:${Math.min(e.clientY + 16, innerHeight - 50)}px;--c:${c ?? '#fff'}`
      tag.textContent = c ?? 'Can’t read this'
    }
    const block = e => { e.preventDefault(); e.stopImmediatePropagation() }
    const pick = e => {
      block(e)
      const c = sample(e.clientX, e.clientY)
      stopSampling()
      if (c) set(c)
      else status.textContent = 'That spot can’t be read. Try a package, a candy or a solid color.'
      hexBox.focus({ preventScroll: true })
    }
    const key = e => { if (e.key === 'Escape') { block(e); stopSampling() } }
    stopSampling = () => {
      removeEventListener('pointermove', move, true); removeEventListener('pointerdown', block, true); removeEventListener('click', pick, true); removeEventListener('keydown', key, true)
      box.style.visibility = ''
      tag.hidden = true
      document.documentElement.classList.remove('sampling')
      stopSampling = null
    }
    box.style.visibility = 'hidden'
    document.documentElement.classList.add('sampling')
    addEventListener('pointermove', move, true); addEventListener('pointerdown', block, true); addEventListener('click', pick, true); addEventListener('keydown', key, true)
  }

  box.addEventListener('input', e => {
    const s = e.target.dataset.s
    if (s === 'sat') { const n = [hsl[0], e.target.value / 100, hsl[2]]; set(fromHsl(...n), n) }
    else if (s) { const rgb = toRgb(now); rgb[s] = Number(e.target.value); set(toHex(rgb)) }
    else if (e.target === hexBox) { const c = clean(hexBox.value); if (c && hexBox.value.replace('#', '').length === 6) set(c, null, true) }
  })
  hexBox.addEventListener('change', () => { const c = clean(hexBox.value); if (job) c ? set(c) : hexBox.value = now })
  const atField = e => {
    const r = canvas.getBoundingClientRect(), n = [clamp((e.clientX - r.left) / r.width, 0, .9999) * 360, hsl[1] || 1, 1 - clamp((e.clientY - r.top) / r.height, 0, 1)]
    set(fromHsl(...n), n)
  }
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); atField(e) })
  canvas.addEventListener('pointermove', e => { if (canvas.hasPointerCapture(e.pointerId)) atField(e) })
  box.addEventListener('click', e => {
    const { c, p } = e.target.closest('button')?.dataset ?? {}
    if (c) set(c)
    if (p === 'drop') eyedrop()
    if (p === 'save') keep(now)
    if (p === 'cancel') close(false)
    if (p === 'ok') close(true)
  })
  box.addEventListener('contextmenu', e => { const c = e.target.dataset.c; if (c) { e.preventDefault(); keep(c) } })
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(false) }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); const c = clean(hexBox.value); if (c && e.target === hexBox) set(c); close(true) }
  })
  document.addEventListener('pointerdown', e => { if (job && !stopSampling && !box.contains(e.target) && !job.anchor.contains(e.target)) close(true) })
  addEventListener('resize', () => { if (job) place() })
  return { open, close, isOpen: () => !!job, anchor: () => job?.anchor }
})()
