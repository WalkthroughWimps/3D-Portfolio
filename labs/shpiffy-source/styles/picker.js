// Shpiffy style picker. The private code in the link (#code/view) decides whether answers are saved to Labs.
// Without a code everything still works, but stays in this browser.
{
  const $ = id => document.getElementById(id)
  const VIEWS = ['round-2', 'styles-1', 'styles-2', 'questions', 'finalists']
  const TITLES = { 'round-2': 'New designs', 'styles-1': 'Styles 1–10', 'styles-2': 'Styles 11–20', questions: 'Questions', finalists: 'Finalists' }
  const QUESTIONS = [
    ['brands', 'Are you the official importer or distributor for Tiny Poke and Top Fruit? Can we use their logos and packaging art?'],
    ['amazon', 'Are the current Amazon listings yours, or does someone else run them?'],
    ['importing', 'Who is the importer of record? Is the FDA paperwork already taken care of?'],
    ['labels', 'Do the bags have English labels with ingredients, allergens and nutrition facts?'],
    ['photos', 'Are there larger product photos, including the backs of the bags?'],
    ['prices', 'Should everyone see case prices, or only approved wholesale buyers?'],
    ['shipping', 'Where is the candy stored, and who will ship the orders?'],
    ['sites', 'Are there any websites you really like?', [['Awwwards', 'https://www.awwwards.com'], ['Siteinspire', 'https://www.siteinspire.com'], ['Land-book', 'https://land-book.com'], ['Dribbble', 'https://dribbble.com']]],
    ['other', 'Anything else you’d like us to know?'],
  ]
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.300C5.400 15.600 3 12.500 3 9a4.900 4.900 0 0 1 9-2.700A4.900 4.900 0 0 1 21 9c0 3.500-2.400 6.600-9 11.300z"/></svg>'
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'

  const empty = () => ({ fav: [], hide: [], note: {}, answer: {}, done: false, at: 0 })
  let STYLES = [], SECOND = [], byId = {} // SECOND: the second round, kept apart from the first round's count and finalists
  let code = '', role = 'local', state = empty()
  let view = '', full = null // full = { id, from }
  let order = [] // the finalists' order, fixed while that page is open

  // ---- Address: #view, #view/style, or either with the code in front ----
  function here() {
    const parts = location.hash.slice(1).split('/').filter(Boolean)
    const key = /^[A-Za-z0-9_-]{20,64}$/.test(parts[0] ?? '') ? parts.shift() : ''
    return { key, view: VIEWS.includes(parts[0]) ? parts[0] : VIEWS[0], id: Object.hasOwn(byId, parts[1] ?? '') ? parts[1] : null }
  }
  // The slash keeps the address from matching a section's id, which would make the browser scroll there itself.
  const link = (v, id) => '#/' + [code, v, id].filter(Boolean).join('/')

  // ---- Saving: this browser first, then Labs ----
  const slot = () => 'shpiffy-styles:' + (code ? code.slice(0, 8) : 'local')
  const keep = () => { if (role !== 'view') try { localStorage.setItem(slot(), JSON.stringify({ state, dirty })) } catch {} }
  const kept = () => { try { return JSON.parse(localStorage.getItem(slot())) } catch { return null } }
  const status = (text, bad) => { $('status').textContent = text; $('status').className = bad ? 'bad' : '' }
  const call = (method, body, extra) => fetch('api', { method, headers: { 'X-Review-Code': code, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), cache: 'no-store', ...extra })
  let timer = 0, edits = 0, sending = false, dirty = false

  function changed() {
    edits++
    state.at = Date.now()
    dirty = role === 'edit'
    keep()
    if (role !== 'edit') return status(role === 'local' ? 'Saved on this device' : 'View only')
    status('Saving…')
    clearTimeout(timer)
    timer = setTimeout(send, 1200)
  }
  async function send() {
    clearTimeout(timer)
    if (sending || !dirty) return
    sending = true
    const at = edits
    let ok = false
    try { ok = (await call('PUT', state)).ok } catch {}
    sending = false
    if (ok && at === edits) { dirty = false; keep(); return status('Saved') }
    if (!ok) status('Not saved yet. Retrying', true)
    timer = setTimeout(send, ok ? 1200 : 6000)
  }
  addEventListener('pagehide', () => { if (dirty) call('PUT', state, { keepalive: true }).catch(() => {}) })
  addEventListener('online', send)

  async function load() {
    const mine = kept()
    state = { ...empty(), ...mine?.state }
    if (!code) { role = 'local'; return status(mine ? 'Saved on this device' : '') }
    role = 'edit'
    try {
      const reply = await call('GET')
      if (reply.status === 403) { role = 'local'; return status('This link isn’t complete', true) }
      if (!reply.ok) throw new Error('unavailable')
      const body = await reply.json()
      role = body.role
      if (role === 'view') { state = { ...empty(), ...body.state }; return status('View only') }
      if (mine && mine.state.at > (body.state?.at ?? 0)) { dirty = true; return send() } // this browser has newer changes (Labs can also lag by a minute)
      state = { ...empty(), ...body.state }
      status(body.state ? 'Saved' : '')
    } catch {
      dirty = !!mine?.dirty
      status('Offline. Saved on this device', true)
      if (dirty) timer = setTimeout(send, 6000)
    }
  }

  // ---- Choices ----
  const loved = id => state.fav.includes(id)
  const gone = id => state.hide.includes(id)
  const left = () => STYLES.map(s => s.id).filter(id => !gone(id))
  const finalists = () => [...order.filter(id => !gone(id)), ...left().filter(id => !order.includes(id))]
  const without = (list, id) => list.filter(x => x !== id)
  function love(id) {
    state.fav = loved(id) ? without(state.fav, id) : [...state.fav, id]
    changed()
  }
  function hide(id) {
    const wasLoved = loved(id)
    state.hide = [...without(state.hide, id), id]
    state.fav = without(state.fav, id)
    changed()
    toast(`${byId[id].name} hidden`, () => { revive(id); if (wasLoved) love(id); draw() })
  }
  function revive(id) {
    state.hide = without(state.hide, id)
    changed()
  }
  let toastTimer = 0, undo = null
  function toast(text, action) {
    undo = action
    $('toast').firstElementChild.textContent = text
    $('toast').classList.add('on')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => $('toast').classList.remove('on'), 6000)
  }
  $('toast').lastElementChild.onclick = () => { $('toast').classList.remove('on'); undo?.(); undo = null }

  // ---- Thumbnails ----
  function card(s) {
    const off = gone(s.id), on = loved(s.id), lock = role === 'view' ? ' disabled' : ''
    const buttons = off
      ? `<button class="revive" type="button" data-do="revive"${lock} aria-label="Bring back ${s.name}">Bring back</button>`
      : `<button class="icon fav" type="button" data-do="love" aria-pressed="${on}"${lock} aria-label="Favorite ${s.name}" title="Favorite">${HEART}</button>
         <button class="icon" type="button" data-do="hide"${lock} aria-label="Hide ${s.name}" title="Hide">${CROSS}</button>`
    return `<div class="card${off ? ' gone' : ''}${on ? ' loved' : ''}" data-id="${s.id}">
      <button class="open" type="button" data-do="open"${off ? ' disabled' : ''} aria-label="Open ${s.name} full size"><img src="thumb/${s.id}.webp" width="640" height="450" alt=""></button>
      <div class="row"><strong>${(s.round === 2 ? SECOND : STYLES).indexOf(s) + 1}. ${s.name}${state.note[s.id] ? '<small>Has a comment</small>' : ''}</strong>${buttons}</div></div>`
  }
  function draw() {
    const active = document.activeElement?.closest?.('.card [data-do]')
    const spot = active && { id: active.closest('.card').dataset.id, what: active.dataset.do }
    const count = left().length
    $('left').textContent = count
    document.querySelectorAll('[data-view]').forEach(a => { a.href = link(a.dataset.view) })
    document.querySelectorAll('nav a').forEach(a => a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))
    if (view !== 'finalists') order = [...left().filter(loved), ...left().filter(id => !loved(id))]
    for (const [v, list] of [['round-2', SECOND], ['styles-1', STYLES.slice(0, 10)], ['styles-2', STYLES.slice(10)], ['finalists', finalists().map(id => byId[id])]]) {
      $(v).querySelector('.grid').innerHTML = list.map(card).join('') || '<p class="empty">Everything is hidden right now. You can bring styles back from the first two pages.</p>'
    }
    if (spot) {
      const grid = $(view).querySelector('.grid'), same = grid?.querySelector(`[data-id="${spot.id}"]`)
      ;(same?.querySelector(`[data-do="${spot.what}"]:enabled`) ?? same?.querySelector('.row button:enabled') ?? grid?.querySelector('button:enabled'))?.focus({ preventScroll: true })
    }
    drawFinalists(count)
    drawSecond()
    fit()
    if (full) drawFull()
  }
  // On anything wider than a phone, thumbnails take the largest size that shows the whole page at once.
  const roomy = matchMedia('(min-width: 861px)')
  function fit() {
    for (const grid of document.querySelectorAll('.grid')) {
      const n = grid.querySelectorAll('.card').length, W = grid.clientWidth, H = grid.clientHeight
      grid.classList.remove('small', 'tiny')
      grid.style.gridTemplateColumns = ''
      if (!roomy.matches || !n || !W) continue
      const best = (gap, label) => {
        let top = { score: 0 }
        for (let cols = Math.min(2, n); cols <= Math.max(5, n); cols++) {
          const rows = Math.ceil(n / cols)
          const width = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows - label) * 64 / 45, 480)
          const score = width * (n % cols ? 1 : 1.2) // full rows look tidier
          if (score > top.score) top = { score, cols, width }
        }
        return top
      }
      let size = best(20, 52)
      const small = !(size.width >= 230)
      if (small) size = best(12, 46)
      grid.classList.toggle('small', small)
      const width = Math.max(120, Math.floor(size.width || 0)) // any smaller and the page scrolls instead
      const cols = width === 120 ? Math.max(2, Math.floor((W + 12) / 132)) : size.cols
      grid.classList.toggle('tiny', width < 150)
      grid.style.gridTemplateColumns = `repeat(${cols}, ${width}px)`
      grid.style.justifyContent = W - cols * width > 70 * (cols - 1) ? 'center' : '' // a few finalists stay together
    }
  }
  const sized = new ResizeObserver(() => fit())
  document.querySelectorAll('.grid').forEach(grid => sized.observe(grid))
  function drawSecond() {
    const viewing = role === 'view', done = !!state.answer.roundtwo
    $('done-2').hidden = viewing
    $('done-2').textContent = done ? 'Keep editing' : 'I’m finished'
    $('done-2-text').textContent = done
      ? viewing ? 'Marked as finished.' : 'Thank you! We’ll take it from here.'
      : viewing ? 'Not marked as finished yet.' : 'Everything saves as you go. This just lets us know you’re done.'
  }
  function drawFinalists(count) {
    const f = STYLES.filter(s => loved(s.id)).length, viewing = role === 'view'
    $('final-text').textContent = count === STYLES.length
      ? 'Nothing is hidden yet, so all twenty are here. Hide the ones that aren’t for you to narrow it down.'
      : `${count} still in the running${f ? `, including ${f === 1 ? 'one favorite' : `${f} favorites`}` : ''}. You can keep narrowing it down here.`
    $('done').hidden = viewing
    $('done').textContent = state.done ? 'Keep editing' : 'I’m finished'
    $('done-text').textContent = state.done
      ? viewing ? 'Marked as finished.' : 'Thank you! We’ll take it from here.'
      : viewing ? 'Not marked as finished yet.' : 'Everything saves as you go. This just lets us know you’re done.'
  }
  document.querySelector('main').addEventListener('click', event => {
    const button = event.target.closest('[data-do]')
    if (!button) return
    const id = button.closest('.card').dataset.id, what = button.dataset.do
    if (what === 'open') { location.hash = link(view, id); return }
    if (what === 'love') love(id)
    if (what === 'hide') hide(id)
    if (what === 'revive') revive(id)
    draw()
  })
  $('done').onclick = () => { state.done = !state.done; changed(); send(); draw() }

  $('done-2').onclick = () => {
    if (state.answer.roundtwo) delete state.answer.roundtwo; else state.answer.roundtwo = 'Finished'
    changed(); send(); draw()
  }

  // ---- Full size: hidden styles are skipped ----
  const lineup = () => full.from === 'finalists' ? finalists() : (full.from === 'round-2' ? SECOND : STYLES).map(s => s.id)
  function beside(by) {
    const line = lineup()
    let i = line.indexOf(full.id) + by
    while (line[i] && gone(line[i])) i += by
    return line[i]
  }
  function move(by) {
    const id = beside(by)
    if (id) location.replace(link(full.from === 'finalists' ? 'finalists' : pageOf(id), id))
    return !!id
  }
  // Past the last of the twenty come the questions. The finalists and the second round just end.
  let onward = false
  function step(by) {
    if (move(by) || by < 0 || full.from !== 'styles') return
    onward = true
    location.replace(link('questions'))
  }
  const pageOf = id => byId[id].round === 2 ? 'round-2' : STYLES.indexOf(byId[id]) < 10 ? 'styles-1' : 'styles-2'
  const close = () => { location.hash = link(full.from === 'finalists' ? 'finalists' : pageOf(full.id)) }
  function drawFull() {
    const s = byId[full.id], list = lineup().filter(id => !gone(id)), off = gone(s.id), viewing = role === 'view'
    $('full').classList.toggle('loved', loved(s.id))
    $('f-back').lastElementChild.textContent = full.from === 'finalists' ? 'Finalists' : full.from === 'round-2' ? 'New designs' : 'All styles'
    $('f-back').setAttribute('aria-label', full.from === 'finalists' ? 'Back to finalists' : full.from === 'round-2' ? 'Back to the new designs' : 'Back to all styles')
    $('f-count').textContent = off ? 'Hidden' : `${list.indexOf(s.id) + 1} of ${list.length}`
    $('f-fav').innerHTML = HEART + '<span>Favorite</span>'
    $('f-fav').setAttribute('aria-pressed', loved(s.id))
    $('f-fav').hidden = off
    $('f-hide').textContent = off ? 'Bring back' : 'Hide'
    $('f-fav').disabled = $('f-hide').disabled = $('f-note').readOnly = viewing
    $('f-prev').disabled = !beside(-1)
    $('f-next').disabled = !beside(1) && full.from !== 'styles'
    $('f-next').setAttribute('aria-label', beside(1) ? 'Next style' : 'On to the questions')
    const was = $('f-img').dataset.id
    if (was === s.id) return
    const line = full.from === 'finalists' ? order : lineup()
    const slide = was && passBy(line.indexOf(s.id) > line.indexOf(was) ? 1 : -1)
    $('f-img').dataset.id = s.id
    $('f-img').style.background = `top/100% auto no-repeat url(thumb/${s.id}.webp)`
    $('f-pic').classList.toggle('tall', s.round === 2) // whole homepages, which scroll
    $('f-pic').tabIndex = s.round === 2 ? 0 : -1
    $('f-pic').scrollTop = 0
    $('f-img').src = `img/${s.id}.webp`
    $('f-img').alt = `${s.name} homepage design. ${s.text}`
    $('f-name').textContent = s.name
    $('f-text').textContent = s.text
    $('f-note').value = state.note[s.id] ?? ''
    $('f-info').innerHTML = [['Signature move', s.move], ['Best for', s.best], ['Watch out for', s.watch], ['Typeface', s.font]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')
    $('f-colors').innerHTML = s.colors.map(([a, b]) => `<li><i style="background:${b}"></i>${a}</li>`).join('')
    document.querySelector('.f-body').scrollTop = 0
    slide?.()
    const near = beside(1)
    if (near) new Image().src = `img/${near}.webp`
  }
  $('f-back').onclick = close
  $('f-prev').onclick = () => step(-1)
  $('f-next').onclick = () => step(1)
  $('f-fav').onclick = () => { love(full.id); draw() }
  $('f-hide').onclick = () => {
    const id = full.id
    if (gone(id)) { revive(id); return draw() }
    if (!move(1) && !move(-1)) close()
    hide(id)
  }
  $('f-note').oninput = event => {
    const text = event.target.value
    if (text.trim()) state.note[full.id] = text; else delete state.note[full.id]
    changed()
  }

  // ---- Slides, with the same rules as the Top Fruit site ----
  // One flick of the wheel, key press or swipe moves one slide. A page taller than the screen scrolls to its end first.
  const main = document.querySelector('main'), stage = document.querySelector('.f-stage')
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const smooth = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
  const SLIDE_MS = 650
  let position = 0 // which page is on screen, as a number
  let frame = 0, jump = null, drag = null

  function place() {
    VIEWS.forEach((v, i) => {
      const ends = jump && (i === jump.from || i === jump.to)
      const p = ends ? (i - position) / Math.abs(jump.to - jump.from) : i - position
      $(v).style.setProperty('--p', p.toFixed(4))
      $(v).style.visibility = (!jump || ends) && (Math.abs(p) < 1 || v === view) ? 'visible' : 'hidden'
    })
  }
  function slideTo(index, instant, cover) { // cover: the full-size view, when it slides away with the page under it
    cancelAnimationFrame(frame)
    frame = 0
    $('full').style.transform = ''
    $('full').hidden = !full && !cover
    const from = position, begin = performance.now()
    jump = Number.isInteger(from) && Math.abs(index - from) > 1 ? { from, to: index } : null // far pages pass straight by
    const run = now => {
      const t = instant || still.matches || from === index ? 1 : Math.min(1, Math.max(0, now - begin) / SLIDE_MS)
      position = t === 1 ? index : from + (index - from) * smooth(t)
      if (t === 1) { jump = null; frame = 0 } else frame = requestAnimationFrame(run)
      if (cover) {
        cover.style.transform = t === 1 ? '' : `translateX(${-100 * smooth(t)}%)`
        cover.hidden = t === 1
      }
      place()
    }
    run(begin)
  }
  function turn(by) {
    const to = VIEWS[VIEWS.indexOf(view) + by]
    if (to) location.replace(link(to))
    return !!to
  }

  // After a change the wheel is ignored until it has been quiet for a moment, which swallows a trackpad's momentum.
  let sum = 0, locked = false, quiet = 0 // shared, so one flick can't carry from the full-size view into the pages
  function onFlick(area, go) {
    area.addEventListener('wheel', event => {
      if (event.ctrlKey) return // the browser's zoom
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1
      const dx = event.deltaX * unit, dy = event.deltaY * unit, sideways = Math.abs(dx) > Math.abs(dy)
      clearTimeout(quiet)
      quiet = setTimeout(() => { locked = false; sum = 0 }, 150)
      if (!sideways) for (let e = event.target; e && e !== area; e = e.parentElement) {
        if (e.scrollHeight <= e.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue
        if (dy < 0 ? e.scrollTop > 1 : e.scrollTop + e.clientHeight < e.scrollHeight - 1) { locked = true; sum = 0; return }
      }
      event.preventDefault()
      if (locked) return
      sum += sideways ? dx : dy
      if (Math.abs(sum) < 40) return
      locked = true
      go(Math.sign(sum))
      sum = 0
    }, { passive: false })
  }
  onFlick(main, by => { if (!frame) turn(by) })
  onFlick(stage, by => step(by))

  // Touch: the page follows the finger, and lets go in the direction it was flicked.
  let tapped = false
  main.addEventListener('pointerdown', event => {
    if (frame || event.pointerType === 'mouse' || !event.isPrimary || event.target.closest('textarea')) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, base: position, on: false, moved: 0 }
  })
  main.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 10) return
      if (Math.abs(dy) > Math.abs(dx)) { drag = null; return }
      drag.on = true
      try { main.setPointerCapture(event.pointerId) } catch {}
    }
    drag.moved = dx / main.clientWidth
    position = Math.min(VIEWS.length - 1 + 0.12, Math.max(-0.12, drag.base - drag.moved))
    place()
  })
  function drop(event) {
    if (!drag || event.pointerId !== drag.id) return
    const { on, moved, time } = drag
    drag = null
    if (!on) return
    tapped = true // a swipe must not also press what is under the finger
    setTimeout(() => { tapped = false }, 0)
    const speed = moved / Math.max(1, event.timeStamp - time)
    const by = event.type === 'pointercancel' ? 0 : moved < -0.16 || speed < -0.0006 ? 1 : moved > 0.16 || speed > 0.0006 ? -1 : 0
    if (!by || !turn(by)) slideTo(VIEWS.indexOf(view))
  }
  main.addEventListener('pointerup', drop)
  main.addEventListener('pointercancel', drop)
  main.addEventListener('click', event => { if (tapped) { event.preventDefault(); event.stopImmediatePropagation() } }, true)

  // Full size: the old style slides out as the new one slides in.
  let swipe = null, leaving = null
  stage.addEventListener('pointerdown', e => { swipe = e.pointerType !== 'mouse' && e.isPrimary && !e.target.closest('textarea') ? { x: e.clientX, y: e.clientY } : null })
  stage.addEventListener('pointerup', e => {
    if (!swipe) return
    const x = e.clientX - swipe.x, y = e.clientY - swipe.y
    swipe = null
    if (Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(y)) step(x < 0 ? 1 : -1)
  })
  stage.addEventListener('pointercancel', () => { swipe = null })
  function passBy(direction) {
    leaving?.remove()
    leaving = null
    if (still.matches) return () => {}
    const body = stage.firstElementChild, old = body.cloneNode(true), tops = [body.scrollTop, $('f-pic').scrollTop]
    old.querySelector('textarea').value = $('f-note').value
    old.querySelectorAll('[id]').forEach(e => { if (e.id === 'f-img') e.className = loved(e.dataset.id) ? 'pic loved' : 'pic'; e.removeAttribute('id') })
    old.inert = true
    old.ariaHidden = 'true'
    return () => {
      stage.append(old)
      old.scrollTop = tops[0]
      old.querySelector('.f-pic').scrollTop = tops[1]
      leaving = old
      const how = { duration: SLIDE_MS, easing: 'cubic-bezier(.65,0,.35,1)' }
      body.getAnimations().forEach(a => a.cancel())
      body.animate([{ transform: `translateX(${direction * 100}%)` }, { transform: 'none' }], how)
      old.animate([{ transform: 'none' }, { transform: `translateX(${direction * -100}%)` }], { ...how, fill: 'forwards' }).onfinish = () => { old.remove(); if (leaving === old) leaving = null }
    }
  }
  addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (full && event.key === 'Escape') return close()
    if (full && event.key === 'Tab') {
      const stops = [...$('full').querySelectorAll('button:enabled,textarea,summary,.tall')].filter(e => e.checkVisibility())
      const [edge, wrap] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]]
      if (document.activeElement === edge || document.activeElement === document.body) { event.preventDefault(); wrap.focus() }
      return
    }
    if (event.target.matches?.('textarea') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    const by = event.key === 'ArrowRight' ? 1 : -1
    if (full) return step(by)
    turn(by)
  })

  // ---- Questions ----
  $('form').innerHTML = QUESTIONS.map(([id, text, links]) => `<div><span><label for="q-${id}">${text}</label>${links ? `<p>Some places to look: ${links.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join(', ')}</p>` : ''}</span><textarea id="q-${id}" rows="3" maxlength="4000"></textarea></div>`).join('')
  $('form').addEventListener('input', event => {
    const id = event.target.id.slice(2), text = event.target.value
    if (text.trim()) state.answer[id] = text; else delete state.answer[id]
    changed()
  })

  // ---- Moving around ----
  function route() {
    const to = here(), was = view, wasFull = full, cover = onward && wasFull && !to.id ? $('full') : null
    onward = false
    if (to.key !== code) return start()
    if (to.view !== view || (to.id && !full)) $('toast').classList.remove('on')
    full = to.id ? { id: to.id, from: to.view === 'finalists' ? to.view : byId[to.id].round === 2 ? 'round-2' : 'styles' } : null
    $('full').hidden = !full
    if (to.view !== view) {
      view = to.view
      for (const v of VIEWS) { $(v).hidden = false; $(v).inert = v !== view }
      const index = VIEWS.indexOf(view)
      if (index > VIEWS.indexOf(was)) $(view).scrollTop = 0
      slideTo(index, !was || !!to.id || (!!wasFull && !cover), cover)
      for (const [id] of QUESTIONS) { $(`q-${id}`).value = state.answer[id] ?? ''; $(`q-${id}`).readOnly = role === 'view' }
    }
    document.querySelector('.bar').inert = document.querySelector('main').inert = !!full
    if (!full) { delete $('f-img').dataset.id; leaving?.remove() }
    draw()
    document.title = `${full ? byId[full.id].name : TITLES[view]} | Shpiffy styles`
    if (full && !wasFull) $('f-name').focus()
    else if (!full && wasFull && !cover) ($(view).querySelector(`[data-id="${wasFull.id}"] .open:enabled`) ?? $(view).querySelector('h1')).focus()
    else if (was && was !== view) $(view).querySelector('h1').focus({ preventScroll: true })
  }
  async function start() {
    if (dirty) { try { await call('PUT', state) } catch {} }
    clearTimeout(timer)
    dirty = false
    code = here().key
    view = ''
    full = null
    await load()
    route()
  }
  fetch('styles.json').then(r => r.json()).then(list => {
    STYLES = list.filter(s => s.round !== 2)
    SECOND = list.filter(s => s.round === 2)
    byId = Object.fromEntries(list.map(s => [s.id, s]))
    addEventListener('hashchange', route)
    return start()
  }).catch(() => status('The page couldn’t load. Please refresh.', true))
}
