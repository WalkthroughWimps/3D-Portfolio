/* Client notes for the slide mockup: pinned sticky notes (with optional sketch), a list of all notes, and saving.
 *
 * Load this BEFORE slides.js, as a plain <script src="comments.js"></script> in <head>, so it can clear the review code
 * from the address before slides.js reads the slide number.
 *
 * Address:  page#<code>        the review link (the code is 20+ letters/digits/-/_)
 *           page#<code>/3      the same, at slide 3
 *           page#3             a plain slide number, as before
 * On arrival the code is kept in sessionStorage (this tab only) and the address is rewritten to "#3" or nothing, so the
 * slides never see it and the code isn't left in the address bar. No code at all = notes stay in this browser only.
 *
 * Hosted (code present): one document { sitemap, notes, at } is loaded from and saved to `api` (next to the page) with the
 * code in an X-Review-Code header. Role "edit" is the client, "view" is the owner (can read and reply).
 * Contract used from the page: document.body.dataset.page, and the 'slidechange' event ({detail:{index,id,page}}).
 * Offered to the page: window.SITE_SOURCE() (hosted only), window.SITE_SAVE(sitemap), window.SITE_REVIEW.
 */
(() => {
  if (window.SITE_REVIEW) return
  const CODE_RE = /^[A-Za-z0-9_-]{20,64}$/
  const CODE_KEY = 'shpiffy-site-code'
  const LIMIT = { notes: 500, text: 4000, points: 512, replies: 100 }

  // ---- The review code ----
  let code = ''
  try {
    const parts = location.hash.slice(1).split('/').filter(Boolean)
    if (parts[0] && CODE_RE.test(parts[0])) {
      code = parts.shift()
      sessionStorage.setItem(CODE_KEY, code)
      history.replaceState(null, '', location.pathname + location.search + (/^\d{1,3}$/.test(parts[0] ?? '') ? '#' + parts[0] : ''))
    } else code = sessionStorage.getItem(CODE_KEY) || ''
  } catch { /* storage blocked: local notes only */ }

  // A review link opened in a tab that is already showing the site only changes the hash: take the new code and reload.
  addEventListener('hashchange', () => {
    const first = location.hash.slice(1).split('/')[0]
    if (CODE_RE.test(first)) { try { sessionStorage.setItem(CODE_KEY, first) } catch {} ; history.replaceState(null, '', location.pathname + location.search); location.reload() }
  })

  // ---- State and saving: this browser first, then Labs ----
  const emptyDoc = () => ({ sitemap: null, notes: [], at: 0 })
  let doc = emptyDoc(), role = code ? 'edit' : 'local' // local and edit can do everything; view replies only
  const canEdit = () => role !== 'view'
  const slot = () => 'shpiffy-site-notes' + (code ? ':' + code.slice(0, 8) : '')
  const keep = () => { if (role !== 'view') try { localStorage.setItem(slot(), JSON.stringify({ doc, dirty })) } catch {} }
  const kept = () => { try { return JSON.parse(localStorage.getItem(slot())) } catch { return null } }
  const api = (method, body, extra) => fetch(new URL('api', location.href), { method, headers: { 'X-Review-Code': code, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), cache: 'no-store', ...extra })
  let timer = 0, edits = 0, sending = null, dirty = false, ui = null
  let said = ['', false]
  const status = (text, bad) => { said = [text, bad]; if (!ui) return; ui.status.textContent = text; ui.status.className = bad ? 'bad' : '' }

  function changed() {
    edits++
    doc.at = Date.now()
    dirty = !!code
    keep()
    refreshCount()
    if (!code) return status('Saved on this device')
    status('Saving…')
    clearTimeout(timer)
    timer = setTimeout(send, 1200)
  }
  const payload = () => role === 'view'
    ? { notes: doc.notes.filter(n => n.replies?.length), at: doc.at }
    : { ...(doc.sitemap && { sitemap: doc.sitemap }), notes: doc.notes, at: doc.at }
  function send() {
    clearTimeout(timer)
    if (!code || !dirty) return Promise.resolve(true)
    if (sending) return sending
    const at = edits
    sending = (async () => {
      let ok = false, reply = null
      try { const r = await api('PUT', payload()); ok = r.ok; if (ok) reply = await r.json() } catch {}
      sending = null
      if (ok) {
        mergeOwnerReplies(reply?.doc)
        if (at === edits) { dirty = false; keep(); status('Saved'); render() } else timer = setTimeout(send, 1200)
        return true
      }
      status('Not saved — click to retry', true)
      timer = setTimeout(send, 8000)
      return false
    })()
    return sending
  }
  // After saving, bring in replies the other side wrote meanwhile (the server merges them).
  function mergeOwnerReplies(fresh) {
    if (!fresh?.notes) return
    for (const theirs of fresh.notes) {
      const mine = doc.notes.find(n => n.id === theirs.id)
      if (!mine) continue
      const have = new Set((mine.replies ??= []).map(r => r.id))
      for (const r of theirs.replies ?? []) if (!have.has(r.id)) mine.replies.push(r)
      mine.replies.sort((a, b) => a.at - b.at)
    }
  }
  addEventListener('pagehide', () => { if (dirty && code) api('PUT', payload(), { keepalive: true }).catch(() => {}) })
  addEventListener('online', () => send())

  const defaultSource = async () => { try { const r = await fetch('site.json', { cache: 'no-store' }); return r.ok ? await r.json() : null } catch { return null } }
  let ready
  async function load() {
    const mine = kept()
    doc = { ...emptyDoc(), ...mine?.doc }
    dirty = !!mine?.dirty && role !== 'view'
    if (!code) return status(mine?.doc?.notes?.length ? 'Saved on this device' : '')
    try {
      const reply = await api('GET')
      if (reply.status === 403) { code = ''; role = 'local'; try { sessionStorage.removeItem(CODE_KEY) } catch {} ; return status('This link isn’t complete', true) }
      if (!reply.ok) throw new Error('unavailable')
      const body = await reply.json()
      role = body.role
      const server = { ...emptyDoc(), ...body.doc }
      if (role === 'view') { doc = server; dirty = false; return status('Owner view') }
      if (mine && mine.doc.at > server.at) { mergeOwnerReplies(server); if (!doc.sitemap) doc.sitemap = server.sitemap; dirty = true; send() } // this browser has newer changes
      else { doc = server; dirty = false; status(body.doc ? 'Saved' : '') }
    } catch {
      status('Offline. Saved on this device', true)
      if (dirty) timer = setTimeout(send, 6000)
    }
  }
  ready = load()

  // The site map is shared through the same document when hosted.
  window.SITE_REVIEW = { get role() { return role }, get hosted() { return !!code }, canEditSitemap: () => canEdit(), ready: () => ready, flush: () => send() }
  if (code) {
    window.SITE_SOURCE = async () => { await ready; return doc.sitemap ? JSON.parse(JSON.stringify(doc.sitemap)) : await defaultSource() } // a copy: the page edits what it gets
    window.SITE_SAVE = async sitemap => {
      await ready
      if (role !== 'edit') return false
      doc.sitemap = sitemap
      changed()
      return send()
    }
  } // local mode: the page keeps its own draft in localStorage

  // ---- Where we are: the page id and the slide on screen ----
  const pageId = () => document.body.dataset.page || (location.pathname.split('/').pop() || 'index').replace(/\.html?$/, '') || 'index'
  const rendered = () => !!document.body.dataset.page // built from a site map: links use index.html?p=
  let cur = { id: '', index: 0 }
  function readSlide() {
    const all = [...document.querySelectorAll('.slide')]
    const lit = all.filter(s => s.classList.contains('on'))
    if (lit.length > 1 && cur.id) return cur // mid-transition: wait for the slidechange
    const on = lit[0] || all[0]
    return on ? { id: on.id, index: all.indexOf(on) } : { id: '', index: 0 }
  }
  function setSlide(next) {
    if (next.id === cur.id && next.index === cur.index) return
    cur = next
    if (ui) { closeCard(); ui.catch.remove?.(); document.body.append(ui.catch); render() }
  }
  document.addEventListener('slidechange', e => { const d = e.detail || {}; setSlide({ id: d.id ?? readSlide().id, index: d.index ?? readSlide().index }) })

  // ---- Site map lookups: names, and slide numbers for "go to" ----
  function siteMap() {
    let sm = doc.sitemap
    if (!sm) try { sm = JSON.parse(localStorage.getItem('shpiffy-sitemap')) } catch {}
    const pages = sm && (sm.pages || sm)
    const list = Array.isArray(pages) ? pages : pages && typeof pages === 'object' ? Object.entries(pages).map(([id, v]) => ({ id, ...v })) : []
    return list.filter(p => p && typeof p === 'object').map(p => ({
      id: p.id ?? p.slug, name: p.title || p.name || p.label || p.id,
      slides: (p.slides || p.sections || []).map(s => (typeof s === 'string' ? { id: s, name: s } : { id: s.id, name: s.title || s.name || s.label || s.id })),
    }))
  }
  const pageName = id => siteMap().find(p => p.id === id)?.name || (id === pageId() ? document.title.replace(/:.*$/, '') : '') || id
  function slideName(note) {
    const el = note.page === pageId() && note.slide && document.getElementById(note.slide)
    if (el?.dataset.name) return el.dataset.name
    return siteMap().find(p => p.id === note.page)?.slides.find(s => s.id === note.slide)?.name || note.slide || 'Page'
  }
  function slideNumber(note) {
    const at = siteMap().find(p => p.id === note.page)?.slides.findIndex(s => s.id === note.slide)
    return at >= 0 ? at + 1 : (note.idx || 0) + 1
  }
  const linkTo = note => (rendered() || siteMap().length ? `index.html?p=${encodeURIComponent(note.page)}` : `${note.page}.html`) + '#' + slideNumber(note)

  // ---- Notes ----
  const newId = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  const byId = id => doc.notes.find(n => n.id === id)
  const numberOf = note => [...doc.notes].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1)).indexOf(note) + 1
  const fmt = t => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const who = r => (r === 'owner' ? 'Owner' : 'Client')
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
  function refreshCount() { if (ui) { const n = doc.notes.filter(x => !x.resolved).length; ui.count.textContent = n || '' } }

  // ---- Sketches: points are fractions of the viewport ----
  const NS = 'http://www.w3.org/2000/svg'
  function sketchPath(s) {
    const p = s.pts
    if (s.tool === 'pencil') return 'M' + p.map(q => q.join(' ')).join('L')
    const [a, b] = [p[0], p.at(-1)]
    if (s.tool === 'line') return `M${a.join(' ')}L${b.join(' ')}`
    if (s.tool === 'rect') return `M${a[0]} ${a[1]}H${b[0]}V${b[1]}H${a[0]}Z`
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2, ry = Math.abs(b[1] - a[1]) / 2
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
  }
  function sketchSvg(list) {
    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('class', 'sk'); svg.setAttribute('viewBox', '0 0 1 1'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true')
    for (const s of list) {
      const path = document.createElementNS(NS, 'path')
      path.setAttribute('d', sketchPath(s)); path.setAttribute('stroke', s.color); path.setAttribute('stroke-width', s.w)
      svg.append(path)
    }
    return svg
  }

  // ---- The page furniture ----
  let noteMode = false, panelOpen = false, showDone = false, card = null, draft = null
  const here = () => doc.notes.filter(n => n.page === pageId() && n.slide === cur.id && (showDone || !n.resolved || card?.id === n.id))

  function render() {
    if (!ui) return
    refreshCount()
    ui.pins.replaceChildren()
    const mine = here()
    const sketches = mine.filter(n => n.sketch).map(n => n.sketch)
    if (draft) sketches.push(draft)
    if (sketches.length) ui.pins.append(sketchSvg(sketches))
    for (const n of mine) {
      const pin = el('button', { type: 'button', className: 'sn-pin' + (n.role === 'owner' ? ' owner' : '') + (n.resolved ? ' done' : '') }, el('span', { textContent: numberOf(n) }))
      pin.style.left = n.x * 100 + '%'; pin.style.top = n.y * 100 + '%'
      pin.dataset.id = n.id
      pin.setAttribute('aria-haspopup', 'dialog'); pin.setAttribute('aria-expanded', String(card?.id === n.id))
      pin.setAttribute('aria-label', `Note ${numberOf(n)}${n.resolved ? ' (resolved)' : ''}: ${(n.text || 'empty').slice(0, 60)}${n.replies?.length ? `, ${n.replies.length} replies` : ''}`)
      pin.append(...(n.replies?.some(r => r.role !== n.role) && !n.resolved ? [el('i', { className: 'dot' })] : []))
      ui.pins.append(pin)
    }
    renderPanel()
  }

  function renderPanel() {
    const panel = ui.panel
    panel.hidden = !panelOpen
    ui.list.setAttribute('aria-expanded', String(panelOpen))
    if (!panelOpen) return
    const body = panel.querySelector('.sn-body'); body.replaceChildren()
    const notes = doc.notes.filter(n => showDone || !n.resolved)
    if (!notes.length) body.append(el('p', { className: 'empty', textContent: canEdit() ? 'No notes yet. Press Notes, then click anywhere on a slide.' : 'No notes yet.' }))
    const order = [...new Set([...siteMap().map(p => p.id), ...notes.map(n => n.page)])]
    for (const pg of order) {
      const inPage = notes.filter(n => n.page === pg)
      if (!inPage.length) continue
      body.append(el('h3', { textContent: pageName(pg) }))
      const slideIds = [...new Set([...(siteMap().find(p => p.id === pg)?.slides.map(s => s.id) ?? []), ...inPage.map(n => n.slide)])]
      for (const sid of slideIds) {
        const inSlide = inPage.filter(n => n.slide === sid).sort((a, b) => a.created - b.created)
        if (!inSlide.length) continue
        body.append(el('h4', { textContent: slideName(inSlide[0]) }))
        const ol = el('ol')
        for (const n of inSlide) {
          const t = el('div', { className: 't' }, (n.text || '(empty)').slice(0, 140), el('small', { textContent: `${who(n.role)} · ${fmt(n.updated || n.created)}${n.sketch ? ' · sketch' : ''}${n.replies?.length ? ` · ${n.replies.length} repl${n.replies.length > 1 ? 'ies' : 'y'}` : ''}` }))
          const go = n.page === pageId() && n.slide === cur.id
            ? el('button', { type: 'button', className: 'open', textContent: 'Open' })
            : el('a', { href: linkTo(n), textContent: 'Go to' })
          go.dataset.id = n.id
          ol.append(el('li', { className: n.resolved ? 'done' : '' }, el('span', { className: 'n', textContent: numberOf(n) }), t, go))
        }
        body.append(ol)
      }
    }
  }

  // ---- The note card ----
  function closeCard() {
    stopDrawing()
    if (!card) return
    const n = byId(card.id)
    card.node.remove()
    const wasId = card.id
    card = null
    if (n && !n.text.trim() && !n.sketch && !n.replies?.length && canEdit()) { doc.notes.splice(doc.notes.indexOf(n), 1); changed() }
    render()
    ui.pins.querySelector(`[data-id="${wasId}"]`)?.focus({ preventScroll: true })
  }
  function placeCard(n) {
    const node = card.node, w = node.offsetWidth, h = node.offsetHeight
    const px = n.x * innerWidth, py = n.y * innerHeight
    let left = px + 22 + w + 10 < innerWidth ? px + 22 : px - 22 - w
    left = clamp(left, 10, Math.max(10, innerWidth - w - 10))
    node.style.left = left + 'px'; node.style.top = clamp(py - 30, 10, Math.max(10, innerHeight - h - 10)) + 'px'
  }
  function openCard(id, focusText = true) {
    const n = byId(id)
    if (!n) return
    if (card?.id === id) return
    closeCard()
    const editable = canEdit()
    const node = el('div', { className: 'sn sn-card', tabIndex: -1 })
    node.setAttribute('role', 'dialog'); node.setAttribute('aria-label', 'Note ' + numberOf(n))
    card = { id, node }
    const title = el('b'), meta = el('small')
    const close = el('button', { type: 'button', className: 'x', textContent: '×' }); close.setAttribute('aria-label', 'Close note')
    node.append(el('header', {}, el('div', {}, title, meta), close))
    const paint = () => { title.textContent = 'Note ' + numberOf(n); meta.textContent = `${who(n.role)} · ${fmt(n.created)}${n.updated > n.created + 1000 ? ' · edited' : ''}` }
    paint()
    let text
    if (editable) {
      text = el('textarea', { value: n.text, maxLength: LIMIT.text, placeholder: 'What should change here?' }); text.setAttribute('aria-label', 'Note text')
      text.oninput = () => { n.text = text.value; n.updated = Date.now(); changed(); renderPanel() }
      node.append(text)
    } else node.append(el('div', { className: 'readonly', textContent: n.text || '(empty)' }))

    if (editable) {
      const drawBtn = el('button', { type: 'button', textContent: n.sketch ? 'Redraw sketch' : 'Add sketch' }); drawBtn.setAttribute('aria-pressed', 'false')
      const clear = el('button', { type: 'button', textContent: 'Remove sketch', hidden: !n.sketch })
      const done = el('label', {}, el('input', { type: 'checkbox', checked: !!n.resolved }), 'Resolved')
      done.firstChild.onchange = () => { n.resolved = done.firstChild.checked; n.updated = Date.now(); changed(); render() }
      node.append(el('div', { className: 'row' }, drawBtn, clear, el('span', { className: 'grow' }), done))
      const tools = el('div', { className: 'draw', hidden: true })
      let tool = 'pencil', color = '#D9222C', w = 4
      const mk = (label, group, apply, on) => { const b = el('button', { type: 'button', textContent: label }); b.dataset.g = group; b.setAttribute('aria-pressed', String(on)); b.onclick = () => { apply(); tools.querySelectorAll(`[data-g="${group}"]`).forEach(x => x.setAttribute('aria-pressed', String(x === b))) }; return b }
      const ink = (c, name) => { const b = mk('', 'c', () => { color = c }, c === color); b.className = 'ink'; b.style.background = c; b.setAttribute('aria-label', name + ' ink'); return b }
      tools.append(
        el('div', { className: 'row' }, mk('Pencil', 't', () => { tool = 'pencil' }, true), mk('Line', 't', () => { tool = 'line' }, false), mk('Box', 't', () => { tool = 'rect' }, false), mk('Oval', 't', () => { tool = 'ellipse' }, false)),
        el('div', { className: 'row' }, ink('#D9222C', 'Red'), ink('#12205A', 'Navy'), ink('#1746B0', 'Blue'), el('span', { className: 'grow' }), mk('Thin', 'w', () => { w = 2 }, false), mk('Medium', 'w', () => { w = 4 }, true), mk('Thick', 'w', () => { w = 8 }, false)),
        el('p', { style: 'margin:6px 0 0;font-size:12px', textContent: 'Drag on the slide to draw. Each new drawing replaces the last.' }))
      node.append(tools)
      drawBtn.onclick = () => {
        const on = tools.hidden
        tools.hidden = !on; drawBtn.setAttribute('aria-pressed', String(on))
        if (on) startDrawing(n, () => ({ tool, color, w }), () => { clear.hidden = false; drawBtn.textContent = 'Redraw sketch' }); else stopDrawing()
        placeCard(n)
      }
      clear.onclick = () => { delete n.sketch; n.updated = Date.now(); changed(); clear.hidden = true; drawBtn.textContent = 'Add sketch'; render() }
    } else if (n.sketch) node.append(el('p', { textContent: 'This note has a sketch on the slide.', style: 'margin:8px 0 0;font-size:12px' }))

    const replies = el('ul')
    const showReplies = () => {
      replies.replaceChildren(...(n.replies ?? []).map(r => el('li', { className: r.role === 'owner' ? 'owner' : '' }, el('small', { textContent: `${who(r.role)} · ${fmt(r.at)}` }), r.text)))
      replies.hidden = !n.replies?.length
    }
    showReplies(); node.append(replies)
    const input = el('input', { type: 'text', maxLength: LIMIT.text, placeholder: canEdit() ? 'Reply or add detail…' : 'Reply as owner…' }); input.setAttribute('aria-label', 'Reply')
    const form = el('form', {}, input, el('button', { type: 'submit', className: 'go', textContent: 'Reply' }))
    form.onsubmit = e => {
      e.preventDefault()
      const v = input.value.trim()
      if (!v || (n.replies?.length ?? 0) >= LIMIT.replies) return
      ;(n.replies ??= []).push({ id: newId(), role: canEdit() ? 'client' : 'owner', text: v, at: Date.now() })
      n.updated = Date.now(); input.value = ''; changed(); showReplies(); renderPanel()
    }
    node.append(form)
    if (editable) {
      const del = el('button', { type: 'button', className: 'del', textContent: 'Delete note' })
      let sure = false
      del.onclick = () => {
        if (!sure) { sure = true; del.textContent = 'Really delete?'; return }
        doc.notes.splice(doc.notes.indexOf(n), 1); changed(); card.node.remove(); card = null; stopDrawing(); render()
      }
      node.append(el('div', { className: 'row' }, del, el('span', { className: 'grow' }), el('button', { type: 'button', className: 'go', textContent: 'Done' })))
      node.lastChild.lastChild.onclick = closeCard
    }
    close.onclick = closeCard
    isolate(node)
    document.body.append(node)
    placeCard(n)
    render()
    if (focusText) (text || input).focus({ preventScroll: true })
  }

  // ---- Drawing on the slide ----
  let surface = null
  function stopDrawing() { surface?.remove(); surface = null; draft = null; render() }
  function startDrawing(n, settings, done) {
    stopDrawing()
    surface = el('div', { id: 'sn-surface', className: 'sn' })
    const live = el('div'); surface.append(live)
    isolate(surface, true)
    document.body.append(surface)
    let pts = null, s = null
    const at = e => [Math.round(clamp(e.clientX / innerWidth, 0, 1) * 10000) / 10000, Math.round(clamp(e.clientY / innerHeight, 0, 1) * 10000) / 10000]
    const show = () => { live.replaceChildren(sketchSvg(s ? [s] : [])) }
    surface.onpointerdown = e => { e.preventDefault(); surface.setPointerCapture(e.pointerId); s = { ...settings(), pts: [at(e), at(e)] }; show() }
    surface.onpointermove = e => {
      if (!s) return
      const p = at(e), last = s.pts.at(-1)
      if (s.tool === 'pencil') { if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.003) s.pts.push(p) } else s.pts = [s.pts[0], p]
      show()
    }
    surface.onpointerup = () => {
      if (!s) return
      let list = s.pts
      if (list.length > LIMIT.points) list = Array.from({ length: LIMIT.points }, (_, i) => s.pts[Math.round(i * (s.pts.length - 1) / (LIMIT.points - 1))])
      const moved = Math.hypot(list.at(-1)[0] - list[0][0], list.at(-1)[1] - list[0][1]) > 0.004 || list.length > 3
      if (moved) { n.sketch = { tool: s.tool, color: s.color, w: s.w, pts: list }; n.updated = Date.now(); changed(); done() }
      s = null; live.replaceChildren(); render()
    }
  }

  // Everything of ours keeps scroll, keys, taps and swipes away from the slide navigation.
  function isolate(node, keysOk) {
    for (const type of ['wheel', 'touchstart', 'touchend', 'keydown', 'keyup']) {
      if (keysOk && type.startsWith('key')) continue
      node.addEventListener(type, e => { if (type === 'keydown' && e.key === 'Escape') return; e.stopPropagation() }, { passive: type !== 'wheel' })
    }
  }

  // ---- Making and moving notes ----
  function addNote(x, y) {
    if (!canEdit() || doc.notes.length >= LIMIT.notes) return status(canEdit() ? 'That is the most notes this page can hold.' : '', true)
    const now = Date.now()
    const n = { id: newId(), page: pageId(), slide: cur.id, idx: cur.index, x: Math.round(clamp(x, 0, 1) * 10000) / 10000, y: Math.round(clamp(y, 0, 1) * 10000) / 10000, text: '', role: 'client', created: now, updated: now, resolved: false, replies: [] }
    doc.notes.push(n)
    render()
    openCard(n.id)
  }
  function setNoteMode(on) {
    if (on && !canEdit()) return
    noteMode = on
    ui.toggle.setAttribute('aria-pressed', String(on))
    ui.catch.hidden = ui.hint.hidden = !on
    if (!on) closeCard()
  }
  function movePin(pin, id) {
    const n = byId(id)
    return e => {
      if (e.button !== 0 || !canEdit()) return
      const x0 = e.clientX, y0 = e.clientY, start = { x: n.x, y: n.y }
      let moved = false
      pin.setPointerCapture(e.pointerId)
      pin.onpointermove = m => {
        if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return
        moved = true; pin.classList.add('moving')
        n.x = Math.round(clamp(start.x + (m.clientX - x0) / innerWidth, 0, 1) * 10000) / 10000
        n.y = Math.round(clamp(start.y + (m.clientY - y0) / innerHeight, 0, 1) * 10000) / 10000
        pin.style.left = n.x * 100 + '%'; pin.style.top = n.y * 100 + '%'
        if (card?.id === id) placeCard(n)
      }
      pin.onpointerup = () => { pin.onpointermove = pin.onpointerup = null; pin.classList.remove('moving'); if (moved) { n.updated = Date.now(); changed(); pin.dataset.moved = '1'; setTimeout(() => delete pin.dataset.moved, 60) } }
    }
  }

  // ---- Build it all ----
  function mount() {
    if (!document.querySelector('link[href*="comments.css"]')) {
      const src = document.currentScript?.src || [...document.scripts].find(s => /comments\.js/.test(s.src))?.src
      if (src) document.head.append(el('link', { rel: 'stylesheet', href: src.replace(/comments\.js.*$/, 'comments.css') }))
    }
    const dock = el('div', { id: 'sn-dock', className: 'sn' })
    const toggle = el('button', { type: 'button', textContent: 'Notes' }); toggle.setAttribute('aria-pressed', 'false'); toggle.title = 'Pin a note to a spot on this slide'
    const list = el('button', { type: 'button', title: 'All notes', textContent: 'List' }); list.setAttribute('aria-expanded', 'false'); list.setAttribute('aria-controls', 'sn-panel')
    const count = el('span', { className: 'count' }); list.append(count)
    const stat = el('span', { id: 'sn-status' }); stat.setAttribute('role', 'status')
    dock.append(stat, ...(role === 'view' ? [] : [toggle]), list)
    const pins = el('div', { id: 'sn-pins', className: 'sn' })
    const catcher = el('div', { id: 'sn-catch', className: 'sn', hidden: true, tabIndex: 0 })
    catcher.setAttribute('role', 'button'); catcher.setAttribute('aria-label', 'Click or tap to pin a note here. Press Enter to pin one in the middle. Escape stops.')
    const hint = el('div', { id: 'sn-hint', className: 'sn', hidden: true, textContent: 'Click or tap where the note belongs · Esc to stop' })
    const panel = el('aside', { id: 'sn-panel', className: 'sn', hidden: true })
    panel.setAttribute('aria-label', 'All notes')
    const head = el('header', {}, el('b', { textContent: 'Notes' }), el('button', { type: 'button', className: 'x', textContent: '×' }))
    head.lastChild.setAttribute('aria-label', 'Close notes list'); head.lastChild.onclick = () => { panelOpen = false; renderPanel(); list.focus() }
    const opts = el('div', { className: 'opts' }, el('label', {}, el('input', { type: 'checkbox' }), 'Show resolved'))
    opts.querySelector('input').onchange = e => { showDone = e.target.checked; render() }
    const exp = el('button', { type: 'button', className: 'quiet copy', textContent: 'Copy as text' })
    exp.onclick = async () => {
      const lines = []
      for (const n of [...doc.notes].sort((a, b) => a.created - b.created)) lines.push(`#${numberOf(n)} [${pageName(n.page)} / ${slideName(n)}]${n.resolved ? ' (resolved)' : ''} ${n.text}${(n.replies ?? []).map(r => `\n   ${who(r.role)}: ${r.text}`).join('')}`)
      try { await navigator.clipboard.writeText(lines.join('\n')); exp.textContent = 'Copied' } catch { exp.textContent = 'Copy failed' }
      setTimeout(() => { exp.textContent = 'Copy as text' }, 1800)
    }
    opts.append(exp)
    panel.append(head, opts, el('div', { className: 'sn-body' }))
    document.body.append(pins, catcher, hint, panel, dock)
    isolate(panel); isolate(dock)
    ui = { dock, toggle, list, count, status: stat, pins, catch: catcher, hint, panel }
    status(...said)

    // Sit beside the Transitions button without covering it.
    const sit = () => {
      let left = innerWidth
      for (const other of document.body.children) {
        if (other === dock || other.id === 'dots' || other.id?.startsWith('sn-') || !other.offsetWidth) continue
        if (getComputedStyle(other).position !== 'fixed') continue
        const box = other.getBoundingClientRect()
        if (box.bottom > innerHeight - 90 && box.top > innerHeight - 140 && box.left > innerWidth * .5) left = Math.min(left, box.left)
      }
      dock.style.right = matchMedia('(max-width:760px)').matches || left === innerWidth ? '' : Math.max(8, innerWidth - left + 8) + 'px'
    }
    sit(); addEventListener('resize', () => { sit(); if (card) placeCard(byId(card.id)) }); setTimeout(sit, 400); setTimeout(sit, 1500)

    toggle.onclick = () => setNoteMode(!noteMode)
    list.onclick = () => { panelOpen = !panelOpen; renderPanel() }
    stat.onclick = () => { if (stat.classList.contains('bad')) send() }
    catcher.addEventListener('click', e => { if (e.target === catcher) addNote(e.clientX / innerWidth, e.clientY / innerHeight) })
    catcher.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); addNote(.5, .5) } })
    pins.addEventListener('pointerdown', e => { const pin = e.target.closest('.sn-pin'); if (pin) movePin(pin, pin.dataset.id)(e) })
    pins.addEventListener('click', e => { const pin = e.target.closest('.sn-pin'); if (pin && !pin.dataset.moved) openCard(pin.dataset.id) })
    pins.addEventListener('keydown', e => {
      const pin = e.target.closest('.sn-pin')
      if (!pin) return
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openCard(pin.dataset.id) }
      else if (noteMode && canEdit() && e.key.startsWith('Arrow')) { // in note mode the arrows nudge the pin; otherwise they turn slides
        e.preventDefault(); e.stopPropagation()
        const n = byId(pin.dataset.id), step = e.shiftKey ? .05 : .01
        if (e.key === 'ArrowLeft') n.x = clamp(n.x - step, 0, 1); if (e.key === 'ArrowRight') n.x = clamp(n.x + step, 0, 1)
        if (e.key === 'ArrowUp') n.y = clamp(n.y - step, 0, 1); if (e.key === 'ArrowDown') n.y = clamp(n.y + step, 0, 1)
        n.updated = Date.now(); changed(); render()
        ui.pins.querySelector(`[data-id="${n.id}"]`)?.focus({ preventScroll: true })
      }
    })
    panel.addEventListener('click', e => { const b = e.target.closest('button.open'); if (b) openCard(b.dataset.id, false) })
    addEventListener('keydown', e => {
      if (e.key !== 'Escape') return
      if (surface) stopDrawing(); else if (card) closeCard(); else if (panelOpen) { panelOpen = false; renderPanel() } else if (noteMode) setNoteMode(false)
    })
    // The owner's page picks up the client's newest notes when they come back to the tab.
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || !code || dirty || card || sending) return
      try { const r = await api('GET'); if (r.ok) { const b = await r.json(); if (b.doc && b.doc.at > doc.at && !dirty && !card) { doc = { ...emptyDoc(), ...b.doc }; keep(); render() } } } catch {}
    })
    new MutationObserver(() => { const s = readSlide(); if (s.id !== cur.id) setSlide(s) }).observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true })
    cur = readSlide()
    ready.then(() => {
      if (role === 'view') toggle.remove()
      status(...said)
      setSlide(readSlide()); render()
    })
    render()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount()
})()
