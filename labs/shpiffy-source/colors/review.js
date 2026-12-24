// Amazon brand color review. One sample store page; each scheme only changes its colors.
{
  const $ = id => document.getElementById(id)
  const KEY = 'amazon-color-review'
  const VIEWS = ['grid', 'banners', 'store', 'compare', 'finalists']
  const GROUPS = [['idea', 'Your idea, four ways'], ['packs', 'From the packs'], ['compare', 'For comparison'], ['custom', 'Custom']]
  const BRANDS = { tp: 'Tiny Poke', tf: 'Top Fruit' }
  const ROLES = { page: 'Page background', big1: 'Large band 1', big2: 'Large band 2', soft: 'Tinted panel', text: 'Text', trim: 'Trim and labels', button: 'Button', accent: 'Green headings' }
  // Roughly how much of the sample page each color covers. The layout is the same for every scheme.
  const SHARE = { page: 34, big1: 30, big2: 18, soft: 10, text: 3, trim: 2, button: 2, accent: 3 }
  // Banner pictures. Best seller is assumed to be Almond Toffee; Top Fruit has one bag, so it has no separate best seller.
  // Key: [title, pictures per brand, where the pictures come from, layout]
  const BANNERS = {
    candyReal: ['Unwrapped candies', { tp: ['real-candy-macadamia', 'real-candy-almond', 'real-candy-pistachio', 'real-candy-caramel'], tf: ['candy-mango-1', 'candy-mango-2', 'candy-mango-3', 'candy-mango-4'] }, 'Real', 'candy'],
    candy: ['Unwrapped candies', { tp: ['candy-macadamia', 'candy-almond', 'candy-pistachio', 'candy-caramel'] }, 'AI', 'candy ai'],
    wrapReal: ['Wrapped candies', { tp: ['real-wrap-macadamia', 'real-wrap-almond', 'real-wrap-pistachio', 'real-wrap-caramel'], tf: ['wrap-mango-2', 'wrap-mango-1', 'wrap-mango-3'] }, 'Real', 'wrap real'],
    wrap: ['Wrapped candies', { tp: ['wrap-macadamia', 'wrap-almond', 'wrap-pistachio', 'wrap-caramel'], tf: ['wrap-mango-front', 'wrap-mango-front', 'wrap-mango-front'] }, 'AI', 'wrap'],
    bagsReal: ['The bags', { tp: ['real-bag-almond', 'real-bag-macadamia', 'real-bag-pistachio', 'real-bag-caramel'], tf: ['mango-bag'] }, 'Real', 'bags'],
    bags: ['The bags', { tp: ['pouch-almond-toffee', 'pouch-macadamia-toffee', 'pouch-pistachio-toffee', 'pouch-soft-milk-caramel'] }, 'AI', 'bags'],
    bestReal: ['Best seller', { tp: ['real-best'] }, 'Real', 'best real'],
    best: ['Best seller', { tp: ['pouch-almond-toffee'] }, 'AI', 'best'],
  }
  // Ways to use the three colors. [name, colors used, color behind the name]. The first three show each pair.
  const DESIGNS = {
    halves: ['Half and half', 'ab', 'b'],
    circle: ['Big circle', 'ac', 'a'],
    zigzag: ['Zigzag label', 'bc', 'c'],
    diagonal: ['Diagonal', 'abc', 'b'],
    wave: ['Wave', 'abc', 'b'],
    stripes: ['Stripes', 'abc', 'a'],
    rays: ['Sun rays', 'abc', 'c'],
    letters: ['Colorful letters', 'abc', 'a'],
    tiles: ['Color tiles', 'abc', 'a'],
  }
  const SETS = { name: 'Brand name', all: 'All products', cta: 'Call to action' }
  // Which toffees stand in the All products picture.
  const LINEUPS = {
    nuts: ['Three nuts', ['macadamia', 'pistachio', 'almond']],
    four: ['All four', ['macadamia', 'pistachio', 'almond', 'caramel']],
    duo: ['Four plus duo', ['macadamia', 'pistachio', 'duo', 'almond', 'caramel']],
  }
  const PICTURES = { candy: 'Unwrapped', wrap: 'Wrapped', bags: 'Bags', best: 'Best seller' }
  const BROWN = { text: 'Text only', both: 'Text and trim', none: 'None' }
  const BROWNS = ['#3B2A20', '#4A3529'], GREEN = '#2F5A2B', NOT_BROWN = '#23331F'
  const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>'
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3C5.4 15.6 3 12.5 3 9a4.9 4.9 0 0 1 9-2.7A4.9 4.9 0 0 1 21 9c0 3.5-2.4 6.6-9 11.3z"/></svg>'
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  let SCHEMES = [], byId = {}
  let state = { brand: 'tp', banner: 'candyReal', design: 'halves', order: {}, looks: {}, tone: 'soft', set: 'name', lineup: 'nuts', shopline: 'duo', shopgrid: 'on', part: 'store', wordmark: 'logo', bannerIn: 'pistachio-leads', custom: [], draft: {}, recent: [], saved: [], device: 'computer', fav: [], hide: [], note: {}, edit: {}, brown: {}, pair: ['mango-leads', 'pistachio-leads'] }
  // What the views other than Banners show: the whole store or one part of it.
  const SHOWS = { store: 'Whole store', ...SETS }
  // Each brand's three card types keep their own look, saved as 'brand:type'. The older shared settings are the starting point.
  const TYPES = ['name', 'all', 'cta']
  let type = 'name' // the card type being drawn
  function look(t = type) {
    const l = { banner: state.banner, tone: state.tone, wordmark: state.wordmark, design: state.design, scene: state.order.scene ?? 0, lineup: state.shopline, back: 'set', ...state.looks[state.brand + ':' + t] }
    // Best seller is a brand name banner only.
    if (t !== 'name' && l.banner.startsWith('best')) l.banner = l.banner.replace('best', 'candy')
    return l
  }
  const setLook = (t, change) => { state.looks = { ...state.looks, [state.brand + ':' + t]: { ...look(t), ...change } } }
  function as(t, draw) {
    const was = type
    type = t
    try { return draw() } finally { type = was }
  }
  // The color turn of one banner, kept for each brand and color set. Older shared turns are the starting point.
  // The Looks of the All products picture are its turns, under the key 'scene'.
  const orderKey = (key, s) => `${state.brand}:${s.id || chosen().id}:${key}`
  const turnOf = (key, s = chosen()) => (state.order[orderKey(key, s)] ?? (key === 'scene' ? look('all').scene : state.order[state.brand + ':' + key] ?? state.order[key]) ?? 0) % turnsOf(key)
  const setTurn = (key, s, value) => { state.order[orderKey(key, s)] = value }
  const tileKeys = () => [...PAGES[state.brand].products.map(x => 't-' + x[0]), 't-save']
  // What a swap button on a whole card turns: the banner designs in use, for the card types shown.
  const keysFor = types => types.flatMap(t => ({ name: [designFor()], all: ['scene'], cta: tileKeys() })[t])
  let view = '', open = null, from = 'grid', jumped = ''
  const scrolls = {}

  // ---- Saving (the page still works if storage is blocked) ----
  function load() {
    try {
      const kept = JSON.parse(localStorage.getItem(KEY))
      for (const k in state) {
        const v = kept?.[k]
        if (v != null && typeof v === typeof state[k] && Array.isArray(v) === Array.isArray(state[k])) state[k] = v
      }
    } catch {}
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { $('saved').textContent = 'This browser is blocking storage, so choices will be lost when the page closes.' }
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {} }

  // ---- Colors ----
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  // Keeps a text color if it can be read on the background; otherwise picks white or near black (only after a color edit).
  const readable = (color, bg, need) => ratio(color, bg) >= need ? color : ratio('#FFFFFF', bg) > ratio('#17120E', bg) ? '#FFFFFF' : '#17120E'

  const brownOf = s => s.brown ? state.brown[s.id] ?? 'both' : null
  function colorsOf(s) {
    const c = { ...s.colors }, on = { ...s.on }, mode = brownOf(s)
    if (mode === 'text' || mode === 'none') c.trim = GREEN
    if (mode === 'none') {
      c.text = NOT_BROWN
      for (const k in on) if (BROWNS.includes(on[k])) on[k] = NOT_BROWN
    }
    Object.assign(c, state.edit[s.id])
    return { c, on }
  }
  // Which color roles are a scheme's three banner colors, in order of importance.
  function keysOf(s) {
    const { c } = colorsOf(s)
    return s.keys ?? (c.accent ? ['big1', 'button', 'accent'] : c.button === c.big2 ? ['big1', 'big2', 'soft'] : ['big1', 'big2', 'button'])
  }
  const trioOf = s => { const { c } = colorsOf(s); return keysOf(s).map(k => c[k]) }
  // The brand name takes whichever allowed color shows up best, or the scheme's text color if none does.
  function nameOn(bg, colors, text) {
    const best = colors.filter(x => x !== bg).sort((x, y) => ratio(y, bg) - ratio(x, bg))[0]
    return ratio(best, bg) >= 2.8 ? best : readable(text, bg, 3)
  }
  // Soft tone: the same hue, much lighter, so greens stay green instead of turning grey.
  const lighter = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b)
    const l = (hi + lo) / 2, d = hi - lo, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0
    const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
    const l2 = l + (1 - l) * (lum(hex) < .2 ? .62 : .45), a = sat * Math.min(l2, 1 - l2)
    return '#' + [0, 8, 4].map(n => { const k = (n + h * 2) % 12; return Math.round(255 * (l2 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0') }).join('').toUpperCase()
  }
  const toned = hex => look().tone === 'soft' ? lighter(hex) : hex
  // The six ways to hand out three colors. In a two-color design they give all six ordered pairs.
  const ORDERS = [[0, 1, 2], [1, 0, 2], [2, 0, 1], [0, 2, 1], [1, 2, 0], [2, 1, 0]]
  function bannerColors(s, design) {
    const base = trioOf(s), { text } = colorsOf(s).c, [, used, behind] = DESIGNS[design]
    if (design === 'letters') base.sort((x, y) => lum(y) - lum(x))
    const [a, b, c] = ORDERS[turnOf(design, s)].map(i => base[i]), by = { a, b, c }
    const bg = toned(by[behind]), out = { ka: toned(a), kb: toned(b), kc: toned(c) }
    if (design === 'letters') [out.n, out.l2] = [b, c].map(x => ratio(x, bg) >= 1.5 ? x : readable(text, bg, 3))
    else out.n = nameOn(bg, [...used].map(x => by[x]), text)
    return out
  }
  // Every text and background pair the sample uses.
  // A button must stand out from what it sits on, and its own label must be readable.
  function buttonOn(s, color, bg) {
    const { c, on } = colorsOf(s), button = ratio(color, bg) >= 1.5 ? color : c.text
    return { button, onbutton: button === c.button ? readable(on.button, button, 4.5) : ratio('#FFFFFF', button) >= 4.5 ? '#FFFFFF' : readable(c.text, button, 4.5) }
  }
  const topOf = bg => look().tone === 'soft' ? '#FFFFFF' : bg
  function sceneColors(s, order) {
    const { text } = colorsOf(s).c, t = trioOf(s), [a, b, c] = ORDERS[order].map(i => t[i]), ka = toned(a), kb = toned(b)
    return { ka, kb, kc: c, top: topOf(ka), ona: readable(nameOn(ka, t, text), ka, 4.5), ...buttonOn(s, c, kb) }
  }
  // Backgrounds from the color set: each tile starts on a different pair of the scheme's colors, one behind and one
  // for the button. Flavor backgrounds: order 0 is the package color and 1 to 6 are the scheme's pairs.
  // Colors picked for one banner (s.tiles) are used exactly as picked.
  const tileKey = tile => state.brand + ':' + tile
  function tileColors(s, own, order, tile) {
    const { c } = colorsOf(s), t = trioOf(s), flavor = look('cta').back === 'flavor'
    if (!flavor) order = (tileKeys().indexOf(tile) + order) % 6 + 1
    const pair = order ? ORDERS[order - 1].map(i => t[i]) : [own, c.button], mine = s.tiles?.[tileKey(tile)] ?? {}
    const ka = mine.bg ?? (order || !own ? toned(pair[0] || t[1]) : own)
    const b = mine.button ? { button: mine.button, onbutton: ratio('#FFFFFF', mine.button) >= 4.5 ? '#FFFFFF' : readable(c.text, mine.button, 4.5) } : buttonOn(s, pair[1], ka)
    return { ka, kb: b.button, top: topOf(ka), ink: mine.text ?? readable('#26201C', ka, 4.5), ...b }
  }
  function paint(el, s) {
    const set = (to, d) => { for (const k in d) to.style.setProperty('--' + k, d[k]) }
    const home = x => x.closest('.banner') ?? x, { c, on } = colorsOf(s), main = as('all', () => sceneColors(s, turnOf('scene', s)))
    set(el, { page: c.page, text: c.text, trim: c.trim, button: c.button, onbutton: readable(on.button, c.button, 4.5), enda: main.ka, endb: main.kb })
    el.querySelectorAll('.s-hero').forEach(x => set(home(x), as('name', () => bannerColors(s, x.dataset.hero))))
    el.querySelectorAll('.s-scene').forEach(x => set(home(x), as('all', () => sceneColors(s, x.dataset.scene === '' ? turnOf('scene', s) : Number(x.dataset.scene)))))
    el.querySelectorAll('.s-tile').forEach(x => set(home(x), as('cta', () => tileColors(s, x.dataset.own, turnOf(x.dataset.tile, s), x.dataset.tile))))
    el.classList.toggle('soft', look('name').tone === 'soft')
  }

  // ---- The sample store page ----
  const img = (name, alt = '') => `<img src="img/${name}.webp?v=16d498ad" alt="${alt}">`
  // Order: the two nuts, the duo in the middle, then almond and soft toffee.
  // [picture, name, line, tile color, Amazon product number, bags shown]
  const PAGES = {
    tp: {
      logo: 'logo-tiny-poke', pick: 'Pick your toffee', all: 'Shop all toffee',
      products: [
        ['macadamia', 'Macadamia Toffee', 'Rich toffee with real macadamias', '#F6DDB3', 'B0HQPFLR9G', ['macadamia']],
        ['pistachio', 'Pistachio Toffee', 'Rich toffee with real pistachios', '#BCDBA6', 'B0HQPVFMVL', ['pistachio']],
        ['duo', 'Toffee Duo', 'Almond and soft milk caramel, together', '#B4E2F0', 'B0H8RB56W1', ['almond', 'caramel']],
        ['almond', 'Almond Toffee', 'Buttery toffee with real almonds', '#FBE08A', 'B0GM92GY39', ['almond']],
        ['caramel', 'Soft Milk Caramel', 'Smooth, milky soft toffee', '#B3CDF3', 'B0H6352788', ['caramel']],
      ],
      second: ['almond-2', 'almond-3', 'macadamia-2', 'pistachio-2', 'duo'],
      more: [['macadamia-2', 'Macadamia Toffee, 2-Pack', ''], ['pistachio-2', 'Pistachio Toffee, 2-Pack', ''], ['almond-2', 'Almond Toffee, 2-Pack', 'B0HQPSNP57'], ['almond-3', 'Almond Toffee, 3-Pack', 'B0HQPXKKM2'], ['caramel-7', 'Soft Milk Caramel, 7.05 oz', 'B0H4V3G1S6']],
    },
    tf: {
      logo: 'logo-top-fruit', pick: 'Pick your pack', all: 'Shop all fruit candy',
      products: [
        ['mango-1', 'Mango Jelly', 'Soft candy made with mango', '#FBE08A', '', ['mango']],
        ['mango-2', 'Mango Jelly 2-Pack', 'One to keep, one to share', '#FBD0A0', '', ['mango', 'mango']],
      ],
      more: [],
    },
  }
  const bannerFor = () => [look().banner, look().banner + 'Real'].find(k => BANNERS[k]?.[1][state.brand]) ?? 'bagsReal'
  const designFor = () => DESIGNS[look('name').design] ? look('name').design : 'halves'
  const WAVE = `<svg class="wide" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><path class="c" d="M0 0H48C40 9 53 15 48.500 23S42 32 46 36H0Z"/><path class="b" d="M0 0H45C37 9 50 15 45.500 23S39 32 43 36H0Z"/></svg>
    <svg class="tall" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="c" d="M0 0H100V46C82 40 70 52 50 48S18 44 0 50Z"/><path class="b" d="M0 0H100V43C82 37 70 49 50 45S18 41 0 47Z"/></svg>`
  const hero = (design = designFor()) => as('name', () => {
    const kind = bannerFor(), b = state.brand, pics = BANNERS[kind][1][b], mid = (pics.length - 1) / 2
    const art = pics.map((n, i) => `<span><img src="img/${n}.webp?v=16d498ad" alt="" style="--i:${i - mid};--d:${Math.abs(i - mid)}"></span>`)
    if (pics.length === 1) { art.unshift('<span></span>'); art.push('<span></span>') }
    return `<div class="s-hero ${BANNERS[kind][3]} ${b} d-${design}${look().wordmark === 'logo' ? ' marked' : ''}" data-hero="${design}">${design === 'wave' ? WAVE : ''}<i class="veil"></i><div class="s-name" role="img" aria-label="${BRANDS[b]}">${look().wordmark === 'logo' ? `<img src="img/${PAGES[b].logo}.webp?v=16d498ad" alt="">` : ''}</div>
      <div class="s-art${pics.length === 1 ? ' one' : ''}">${art.join('')}</div></div>`
  })
  const usingAI = () => BANNERS[bannerFor()][2] === 'AI'
  const POUCH = { almond: 'pouch-almond-toffee', macadamia: 'pouch-macadamia-toffee', pistachio: 'pouch-pistachio-toffee', caramel: 'pouch-soft-milk-caramel' }
  const bag = k => img(k === 'mango' ? 'mango-bag' : usingAI() ? POUCH[k] : 'real-bag-' + k)
  const piece = k => k === 'mango' ? 'candy-mango-1' : (usingAI() ? 'candy-' : 'real-candy-') + k
  // The loose candy beside the bags: unwrapped, wrapped, or none when only the bags are wanted.
  function loose(k, cls = '') {
    const kind = bannerFor()
    if (kind.startsWith('bags')) return cls ? '' : '<span></span>'
    if (!kind.startsWith('wrap')) return cls && k === 'mango' ? '' : `<img class="${cls}" src="img/${piece(k)}.webp?v=16d498ad" alt="">`
    return `<img class="${cls} wrapped" src="img/${k === 'mango' ? kind === 'wrap' ? 'wrap-mango-front' : 'wrap-mango-2' : (usingAI() ? 'wrap-' : 'real-wrap-') + k}.webp?v=16d498ad" alt="">`
  }
  const link = (id, label, name, cls = 's-btn') => id
    ? `<a class="${cls}" href="https://www.amazon.com/dp/${id}" target="_blank" rel="noopener noreferrer" aria-label="${label}: ${name}">${label}</a>`
    : `<button class="${cls}" type="button" data-page="all" aria-label="${label}: ${name}">${label}</button>`
  // Every product in one picture, with a dot on each. On Amazon the dots come from the shoppable image tile.
  const scene = (p, order = '', lineup = look('all').lineup) => as('all', () => {
    const tf = state.brand === 'tf', keys = (LINEUPS[lineup] ?? LINEUPS.nuts)[1]
    const list = tf ? p.products : keys.map(k => p.products.find(x => x[0] === k))
    const ends = tf ? ['mango', 'mango'] : [keys[0], keys.at(-1)]
    return `<div class="s-scene n${list.length} ${state.brand}" data-scene="${order}"><h3>${p.pick}</h3>
      <div class="s-line">${list.map(([, name, , , id, bags]) => `<div class="s-spot${bags.length > 1 ? ' two' : ''}">${bags.map(bag).join('')}
        <button class="s-dot" type="button" aria-label="${name}"></button><span class="s-tip"><b>${name}</b>${link(id, 'Shop now', name, 's-link')}</span></div>`).join('')}</div>
      <div class="s-ledge">${loose(ends[0])}<button class="s-btn" type="button" data-page="all">${p.all}</button>${loose(ends[1])}</div></div>`
  })
  const tile = ([key, name, line, color, id, bags]) => as('cta', () => `<div class="s-tile${bags.length > 1 ? ' two' : ''}" data-tile="t-${key}" data-own="${color}">
      <div class="t-bags">${bags.map(bag).join('')}</div>${loose(bags[0], 't-candy')}
      <div class="t-text"><h4>${name}</h4><p>${line}</p>${link(id, 'Shop now', name)}</div></div>`)
  const saveTile = () => as('cta', () => {
    // Top Fruit's real wrapper photos are cropped, so it shows the front-facing ones unless the real ones are picked.
    const front = state.brand === 'tf' ? bannerFor() !== 'wrapReal' : usingAI(), wraps = BANNERS[front ? 'wrap' : 'wrapReal'][1][state.brand]
    return `<div class="s-tile save ${state.brand}" data-tile="t-save" data-own=""><div class="t-fan${front ? ' front' : ''}">${wraps.map((n, i) => `<img src="img/${n}.webp?v=16d498ad" alt="" style="--i:${i - (wraps.length - 1) / 2}">`).join('')}</div>
      <div class="t-text"><h4>Subscribe &amp; Save</h4><p>Your favorites, delivered on repeat</p><button class="s-btn" type="button" data-page="save">Subscribe now</button></div></div>`
  })
  // Amazon's own product grid. Amazon sets its look and fills in the price and stars, so the color set doesn't change it.
  const SIZES = { macadamia: ', 3.8 oz', pistachio: ', 3.8 oz', almond: ', 3.8 oz', caramel: ', 4.23 oz', duo: ', Almond and Soft Caramel' }
  const amazonGrid = (list, title = '') => `<div class="z-shop">${title ? `<h3>${title}</h3>` : ''}<div class="z-grid" style="--n:${5}">${list.map(([k, name, id]) => `<div class="z-card">${img((state.brand === 'tf' ? 'product-' : 'shop-') + k)}<h4>${name}${SIZES[k] ?? ''}</h4><span class="z-stars" aria-hidden="true">★★★★★</span><span class="z-price">Price from Amazon</span>${link(id, 'Add to cart', name, 'z-btn')}</div>`).join('')}</div></div>`
  // The closing picture from the meeting: bags behind, candy close-ups in front, each linked to its product.
  const ending = p => as('all', () => {
    const tf = state.brand === 'tf', list = tf ? p.products : ['macadamia', 'pistachio', 'almond', 'caramel'].map(k => p.products.find(x => x[0] === k))
    const rounds = tf ? ['close-mango', 'close-mango-plate'] : list.map(x => 'round-' + x[0])
    return `<div class="s-end">${list.map(([, name, , , id, bags], i) => {
      const inner = `<span class="e-bags">${bags.map(bag).join('')}</span><img class="e-round" src="img/${rounds[i]}.webp?v=16d498ad" alt="">`
      return id ? `<a href="https://www.amazon.com/dp/${id}" target="_blank" rel="noopener noreferrer" aria-label="${name}">${inner}</a>` : `<button type="button" data-page="all" aria-label="${name}">${inner}</button>`
    }).join('')}</div>`
  })
  function sample(s) {
    const b = state.brand, p = PAGES[b], main = p.products.map(x => [x[0], x[1], x[4]])
    const tabs = [['home', 'Home'], ['all', 'Shop All'], ['save', 'Subscribe &amp; Save']]
    const el = document.createElement('div')
    el.className = 'sample'
    el.innerHTML = `
      <div class="s-head"><img class="s-logo ${b}" src="img/${p.logo}.webp?v=16d498ad" alt="${BRANDS[b]}">
        <div class="s-nav">${tabs.map(([k, t]) => `<button type="button" data-page="${k}" aria-pressed="${k === 'home'}">${t}</button>`).join('')}</div></div>
      <div data-shows="home">${hero()}${scene(p)}${state.shopgrid === 'on' ? amazonGrid(main) : ''}<div class="s-tiles">${p.products.map(tile).join('')}${saveTile()}</div>${p.second ? amazonGrid(p.second.map(k => [...p.more, ...main].find(x => x[0] === k)), 'Recommended products') : ''}${ending(p)}</div>
      <div data-shows="all" hidden>${amazonGrid([...main, ...p.more])}</div>
      <div data-shows="save" hidden><div class="s-tiles solo">${saveTile()}</div>${amazonGrid(main)}</div>`
    const only = { name: () => hero(), all: () => scene(p), cta: () => `<div class="s-tiles">${p.products.map(tile).join('')}${saveTile()}</div>` }[state.part]
    if (only) el.innerHTML = only()
    el.addEventListener('click', e => {
      const go = e.target.closest('[data-page]')?.dataset.page
      if (!go || only) return
      el.querySelectorAll('[data-shows]').forEach(x => { x.hidden = x.dataset.shows !== go })
      el.querySelectorAll('.s-nav button').forEach(x => x.setAttribute('aria-pressed', x.dataset.page === go))
    })
    paint(el, s)
    return el
  }

  // Draws a sample inside a frame, at a set design width scaled down to fit (or at the frame's own width).
  const sized = new ResizeObserver(list => list.forEach(e => scale(e.target.closest('.frame'))))
  function scale(frame) {
    const box = frame?.firstElementChild, page = box?.firstElementChild
    if (!page || !frame.clientWidth) return
    const room = frame.clientWidth, want = Number(frame.dataset.width) || 0
    const width = want > room && (frame.dataset.always || room >= 560) ? want : room
    box.style.width = width + 'px'
    box.style.transform = width === room ? '' : `scale(${room / width})`
    frame.style.height = frame.id === 'f-frame' && state.device === 'phone' ? '' : Math.ceil(page.offsetHeight * room / width) + 'px'
  }
  function mount(frame, s, width, always, inert) {
    const box = document.createElement('div')
    box.className = 'scaler'
    box.append(sample(s))
    if (inert) { box.inert = true; box.setAttribute('aria-hidden', 'true') }
    frame.dataset.width = width || ''
    frame.dataset.always = always ? '1' : ''
    frame.replaceChildren(box)
    sized.observe(frame)
    sized.observe(box.firstElementChild)
    scale(frame)
  }

  // ---- Choices ----
  const loved = id => state.fav.includes(id)
  const gone = id => state.hide.includes(id)
  const without = (list, id) => list.filter(x => x !== id)
  function love(id) { state.fav = loved(id) ? without(state.fav, id) : [...state.fav, id]; save() }
  function hide(id) {
    const was = loved(id)
    state.hide = [...without(state.hide, id), id]
    state.fav = without(state.fav, id)
    save()
    toast(`${byId[id].name} hidden`, () => { state.hide = without(state.hide, id); if (was) love(id); save(); render() })
  }
  function revive(id) { state.hide = without(state.hide, id); save() }
  let toastTimer = 0, undo = null
  function toast(text, action) {
    const [span, button] = $('toast').children
    undo = action
    span.textContent = text
    button.hidden = !action
    $('toast').classList.add('on')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => $('toast').classList.remove('on'), action ? 6000 : 2500)
  }
  $('toast').lastElementChild.onclick = () => { $('toast').classList.remove('on'); undo?.(); undo = null }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true } catch {}
    const area = document.createElement('textarea')
    area.value = text
    document.body.append(area)
    area.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch {}
    area.remove()
    return ok
  }

  // ---- Cards ----
  const rolesOf = s => Object.keys(ROLES).filter(k => k in s.colors)
  function strip(s) {
    const { c } = colorsOf(s)
    return `<div class="strip" role="img" aria-label="Colors: ${rolesOf(s).map(k => c[k]).join(', ')}">${rolesOf(s).map(k => `<i style="--share:${SHARE[k]};background:${c[k]}" title="${ROLES[k]} ${c[k]}"></i>`).join('')}</div>`
  }
  // One button that turns every color on a card at once, for the card types on screen.
  const swapTypes = () => state.part === 'store' ? TYPES : [state.part]
  const swapButton = s => {
    const key = keysFor(swapTypes())[0], at = turnOf(key, s), t = trioOf(s), [a, b, c] = ORDERS[at % 6].map(i => t[i])
    return `<button class="dots swap" type="button" data-swap="${s.id || chosen().id}" title="Swap the colors around" aria-label="Swap the ${esc(s.name)} colors around, now ${at + 1} of ${turnsOf(key)}">${[a, b, c].map(x => `<i style="background:${x}"></i>`).join('')}<span>${at + 1}/${turnsOf(key)}</span></button>`
  }
  function swap(id) {
    const s = byId[id], y = scrollY
    track(() => keysFor(swapTypes()).forEach(k => setTurn(k, s, (turnOf(k, s) + 1) % turnsOf(k))))
    save()
    // Only this set's colors change, so its samples are repainted in place.
    document.querySelectorAll(`.card[data-id="${id}"] .sample`).forEach(el => paint(el, s))
    if (view === 'store') repaint()
    if (view === 'compare') ['a', 'b'].forEach((side, i) => { if (state.pair[i] === id) paint($('cmp-' + side).querySelector('.sample'), s) })
    if (view === 'finalists') $('summary').value = summary()
    document.querySelectorAll(`[data-swap="${id}"]`).forEach(b => {
      const had = b === document.activeElement
      b.outerHTML = swapButton(view === 'store' ? picked() : s)
      if (had) [...document.querySelectorAll(`[data-swap="${id}"]`)].find(x => x.checkVisibility())?.focus({ preventScroll: true })
    })
    scrollTo(0, y)
  }
  document.querySelector('main').addEventListener('click', e => { const b = e.target.closest('[data-swap]'); if (b) { b.focus(); swap(b.dataset.swap) } })
  function card(s) {
    const el = document.createElement('article')
    el.className = 'card' + (loved(s.id) ? ' loved' : '') + (view === 'grid' && s.id === jumped ? ' here' : '')
    el.dataset.id = s.id
    el.innerHTML = `<div class="row"><h3>${esc(s.name)}</h3>${strip(s)}${swapButton(s)}</div>${state.note[s.id] ? '<span class="noted">Has a note</span>' : ''}
      <div class="thumb"><div class="frame"></div><button type="button" class="open" data-do="open" aria-label="Open ${s.name} full size"></button></div>`
    return el
  }
  function fill(grid, list) {
    const cards = list.map(card)
    grid.replaceChildren(...cards)
    cards.forEach((el, i) => mount(el.querySelector('.frame'), list[i], 1000, true, true))
  }

  function drawGrid() {
    drawPick()
    $('groups').replaceChildren()
    for (const [key, title] of GROUPS) {
      const list = SCHEMES.filter(s => s.group === key && !gone(s.id))
      if (!list.length) continue
      const h = document.createElement('h2'), grid = document.createElement('div')
      h.textContent = title
      grid.className = 'grid'
      $('groups').append(h, grid)
      fill(grid, list)
    }
    if (!$('groups').children.length) $('groups').innerHTML = '<p class="empty">Everything is hidden. Open Hidden on the left to bring colors back.</p>'
  }

  // ---- Compare ----
  function drawCompare() {
    drawPick()
    for (const [i, side] of ['a', 'b'].entries()) {
      if (!byId[state.pair[i]]) state.pair[i] = SCHEMES[i].id
      const select = $('pick-' + side)
      select.innerHTML = SCHEMES.map(s => `<option value="${s.id}">${s.name}${loved(s.id) ? ' ♥' : ''}${gone(s.id) ? ' (hidden)' : ''}</option>`).join('')
      select.value = state.pair[i]
      $('swap-' + side).innerHTML = swapButton(byId[state.pair[i]])
      mount($('cmp-' + side), byId[state.pair[i]], 1000, false, false)
    }
  }
  for (const [i, side] of ['a', 'b'].entries()) $('pick-' + side).onchange = e => { state.pair[i] = e.target.value; save(); drawCompare() }

  // ---- Finalists and the summary ----
  // One card type's settings in words.
  const lookText = t => as(t, () => {
    const l = look(), kind = bannerFor(), candy = kind.replace('Real', ''), tp = state.brand === 'tp'
    const first = t === 'name' ? [DESIGNS[designFor()][0], l.wordmark === 'logo' ? 'logo' : 'solid color name', `color order ${turnOf(designFor()) + 1} of 6`]
      : t === 'all' ? [...(tp ? [LINEUPS[l.lineup]?.[0] ?? LINEUPS.duo[0]] : []), `Look ${turnOf('scene') + 1}`] : [l.back === 'flavor' ? 'flavor backgrounds' : 'color set backgrounds']
    return [...first, { candy: 'unwrapped candies', wrap: 'wrapped candies', bags: t === 'name' ? 'bags' : 'bags only', best: 'best seller' }[candy], usingAI() ? 'AI pictures' : BANNERS[candy]?.[1][state.brand] ? 'real photos' : '', l.tone === 'soft' ? 'soft gradients' : 'full color'].filter(Boolean).join(', ')
  })
  function brandText(b) {
    const was = state.brand
    state.brand = b
    try {
      const turned = [...PAGES[b].products.map(x => ['t-' + x[0], x[1]]), ['t-save', 'Subscribe & Save']].filter(([k]) => turnOf(k)).map(([k, name]) => `    ${name}: color pair ${turnOf(k) + 1} of ${turnsOf(k)}`)
      return [BRANDS[b], '  Brand name: ' + lookText('name'), '  All products: ' + lookText('all'), '  Call to action: ' + lookText('cta'), ...turned, '']
    } finally { state.brand = was }
  }
  function summary() {
    const name = id => byId[id].name
    const list = ids => ids.filter(id => byId[id]).map(name).join(', ') || 'none'
    const lines = ['Amazon brand colors', '', ...Object.keys(BRANDS).flatMap(brandText), 'Banner colors: ' + chosen().name + (state.draft.base === chosen().id ? ' with unsaved changes' : '') + ' (' + colorsNow().join(', ') + ')', ...tileNotes(picked()), ...state.custom.flatMap(x => ['Custom set ' + x.name + ': ' + [...trioOf(x), colorsOf(x).c.text].join(', '), ...tileNotes(x)]), 'Product grid on Home: ' + (state.shopgrid === 'on' ? 'yes' : 'no'), 'Favorites: ' + list(state.fav), 'Hidden: ' + list(state.hide)]
    for (const s of SCHEMES) {
      const out = [], note = state.note[s.id]?.trim(), edits = Object.entries(state.edit[s.id] ?? {}), brown = brownOf(s)
      if (brown && (brown !== 'both' || loved(s.id))) out.push('Brown: ' + BROWN[brown])
      for (const [k, v] of edits) out.push(`${ROLES[k]}: ${s.colors[k]} changed to ${v}`)
      if (note) out.push('Note: ' + note)
      if (loved(s.id)) out.push('Colors: ' + rolesOf(s).map(k => `${ROLES[k]} ${colorsOf(s).c[k]}`).join(', '))
      if (loved(s.id) && s.id !== chosen().id) {
        const was = state.brand
        for (const b of Object.keys(BRANDS)) {
          state.brand = b
          const turned = keysFor(TYPES).filter(k => turnOf(k, s)).map(k => `${k === 'scene' ? 'All products' : k === 't-save' ? 'Subscribe & Save' : k.startsWith('t-') ? PAGES[b].products.find(x => 't-' + x[0] === k)[1] : 'Brand name'} ${turnOf(k, s) + 1} of ${turnsOf(k)}`)
          if (turned.length) out.push(`${BRANDS[b]} color order: ${turned.join(', ')}`)
        }
        state.brand = was
      }
      if (out.length) lines.push('', name(s.id), ...out.map(t => '  ' + t))
    }
    return lines.join('\n')
  }
  function drawFinalists() {
    drawPick()
    const list = state.fav.filter(id => byId[id] && !gone(id)).map(id => byId[id])
    fill($('final-grid'), list)
    if (!list.length) $('final-grid').innerHTML = '<p class="empty">No favorites yet. Press the heart beside any color set.</p>'
    $('summary').value = summary()
  }
  $('copy').onclick = async () => {
    $('summary').value = summary()
    if (await copy($('summary').value)) return toast('Copied')
    $('summary').select()
    toast('Press Ctrl+C to copy the selected text')
  }

  document.querySelector('main').addEventListener('click', e => {
    const button = e.target.closest('[data-do]')
    if (!button) return
    const id = button.dataset.id ?? button.closest('.card').dataset.id, what = button.dataset.do
    if (what === 'open') { location.hash = `#/${view}/${id}`; return }
  })

  // ---- Banners: every picture idea in one scheme ----
  const chosen = () => byId[state.bannerIn] ?? SCHEMES[0]
  // The chosen scheme, with any unsaved color changes from the editor.
  const picked = () => state.draft.base === chosen().id ? recolored(chosen(), state.draft.colors, state.draft.tiles) : chosen()
  // A copy of a scheme with new colors: [first, second, third, text]. Roles that shared an old color follow it.
  function recolored(s, colors, tiles = {}) {
    const { c, on } = colorsOf(s), keys = keysOf(s), slots = [...keys, 'text'], next = {}
    for (const k in c) {
      const at = slots.includes(k) ? slots.indexOf(k) : slots.findIndex(x => c[x] === c[k])
      next[k] = at < 0 ? c[k] : colors[at]
    }
    return { id: '', name: s.name, group: 'custom', from: s.from, colors: next, on, keys, tiles, panel: s.panel }
  }

  // ---- Color editor and saved sets ----
  const SLOTS = ['First', 'Second', 'Third', 'Text']
  const colorsNow = () => { const s = picked(); return [...trioOf(s), colorsOf(s).c.text].map(x => x.toUpperCase()) }
  const tilesNow = () => picked().tiles ?? {}

  // ---- Undo and redo: each step keeps only what changed, before and after ----
  const editing = () => view === 'banners' || view === 'store' // where the color editor shows
  const TRACKED = ['bannerIn', 'draft', 'custom', 'order', 'looks', 'edit', 'fav', 'hide', 'pair']
  const past = [], future = []
  const snap = () => Object.fromEntries(TRACKED.map(k => [k, JSON.stringify(state[k])]))
  function record(was) {
    const now = snap(), step = TRACKED.filter(k => was[k] !== now[k]).map(k => [k, was[k], now[k]])
    if (!step.length) return
    past.push(step)
    if (past.length > 200) past.shift()
    future.length = 0
    markHistory()
  }
  function track(change) { const was = snap(); change(); record(was) }
  function travel(back) {
    // An open picker counts as the latest change.
    ColorPicker.close(true)
    const step = (back ? past : future).pop()
    if (!step) return
    for (const [k, was, now] of step) state[k] = JSON.parse(back ? was : now)
    ;(back ? future : past).push(step)
    const act = document.activeElement?.dataset?.act
    index()
    save()
    chrome()
    if (!editing() || step.some(([k]) => k === 'looks')) DRAW[view]()
    else if (view === 'banners' && state.set === 'all') drawBanners()
    else { drawPick(); repaint() }
    if (act) $('editor').querySelector(`[data-act="${act}"]:enabled`)?.focus()
  }
  function markHistory() {
    for (const [act, list] of [['undo', past], ['redo', future]]) { const b = $('editor').querySelector(`[data-act=${act}]`); if (b) b.disabled = !list.length }
  }
  addEventListener('keydown', e => {
    const key = e.key.toLowerCase()
    if (open || !(e.ctrlKey || e.metaKey) || e.altKey || !['z', 'y'].includes(key) ) return
    // The name box keeps its own undo.
    if (e.target.matches('textarea,input[type=text]') && !e.target.closest('.picker')) return
    e.preventDefault()
    travel(key === 'z' && !e.shiftKey)
  })
  const cleanName = text => text.replace(/[<>&"]/g, '').trim().slice(0, 30)
  function drawEditor() {
    const own = chosen().group === 'custom', name = esc(chosen().name)
    $('editor').innerHTML = `${colorsNow().map((x, i) => `<button type="button" class="slot" data-slot="${i}" title="${SLOTS[i]} color" aria-haspopup="dialog">${i === 3 ? 'Aa' : ''}</button>`).join('')}
      <button type="button" class="turn" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12h-3"/></svg></button>
      <button type="button" class="turn" data-act="redo" title="Redo (Ctrl+Shift+Z or Ctrl+Y)" aria-label="Redo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 5 5-5 5M21 10H10a6 6 0 0 0 0 12h3"/></svg></button>
      <button type="button" popovertarget="save-set">${own ? 'Save or delete' : 'Save set'}</button>
      <div id="save-set" popover><label for="set-name">Name this set</label><input type="text" id="set-name" maxlength="30" autocomplete="off" value="${own ? name : ''}">
      ${own ? '<button type="button" class="primary" data-act="update">Save changes</button><button type="button" data-act="new">Save as new</button><button type="button" data-act="delete">Delete</button>' : '<button type="button" class="primary" data-act="new">Save to Custom</button>'}</div>`
    $('save-set').addEventListener('toggle', e => {
      if (e.newState !== 'open') return
      const at = $('editor').querySelector('[popovertarget]').getBoundingClientRect(), pop = $('save-set')
      pop.style.left = Math.max(8, Math.min(at.left, innerWidth - pop.offsetWidth - 8)) + 'px'
      pop.style.top = at.bottom + 8 + 'px'
      $('set-name').focus()
    })
    markDraft()
  }
  function markDraft() {
    markHistory()
    colorsNow().forEach((x, i) => {
      const b = $('editor').querySelector(`[data-slot="${i}"]`)
      b.style.cssText = `background:${x};color:${readable('#FFFFFF', x, 4.5)}`
      b.setAttribute('aria-label', `${SLOTS[i]} color, ${x}`)
    })
  }
  const repaint = () => document.querySelectorAll('#banner-list .banner, #store-frame .sample').forEach(el => { paint(el, picked()); if (el.matches('.banner')) showOrder(el) })
  function setDraft(colors, tiles) {
    // Back to the set's own colors means nothing is unsaved.
    const own = [...trioOf(chosen()), colorsOf(chosen()).c.text].map(x => x.toUpperCase())
    const same = own.join() === colors.join() && JSON.stringify(chosen().tiles ?? {}) === JSON.stringify(tiles)
    state.draft = same ? {} : { base: chosen().id, colors, tiles }
    save()
    repaint()
    markDraft()
  }
  function pickColor(anchor, title, color, change) {
    if (ColorPicker.anchor() === anchor) return ColorPicker.close(true)
    ColorPicker.close(true)
    const was = snap()
    ColorPicker.open({
      anchor, title, color, change,
      palette: [...new Set(SCHEMES.filter(s => s.group !== 'custom').flatMap(s => trioOf(s)).map(x => x.toUpperCase()))].slice(0, 24),
      recent: state.recent, saved: state.saved,
      save: list => { state.saved = list; save() },
      done: (c, changed) => {
        if (changed) state.recent = [c, ...state.recent.filter(x => x !== c)].slice(0, 12)
        else { state.draft = JSON.parse(was.draft); repaint(); markDraft() }
        save()
        record(was)
      },
    })
  }
  function pickSlot(b) {
    const i = Number(b.dataset.slot)
    pickColor(b, SLOTS[i] + ' color', colorsNow()[i], c => setDraft(colorsNow().with(i, c), tilesNow()))
  }
  // The colors of one call to action banner.
  const PARTS = { bg: ['background', '--ka'], button: ['button', '--button'], text: ['text', '--ink'] }
  const partColor = (el, part) => el.style.getPropertyValue(PARTS[part][1]).toUpperCase()
  function pickPart(b) {
    const el = b.closest('.banner'), { part } = b.dataset, key = tileKey(el.querySelector('.s-tile').dataset.tile)
    pickColor(b, `${el.querySelector('h3').textContent} ${PARTS[part][0]}`, partColor(el, part), c => setDraft(colorsNow(), { ...tilesNow(), [key]: { ...tilesNow()[key], [part]: c } }))
  }
  const tileNotes = s => Object.entries(s.tiles ?? {}).map(([key, parts]) => {
    const [brand, tile] = key.split(':'), name = PAGES[brand].products.find(x => 't-' + x[0] === tile)?.[1] ?? 'Subscribe & Save'
    return `  ${BRANDS[brand]}, ${name}: ` + Object.entries(parts).map(([k, c]) => `${PARTS[k][0]} ${c}`).join(', ')
  })
  function index() {
    SCHEMES = [...SCHEMES.filter(s => s.group !== 'custom'), ...state.custom]
    byId = Object.fromEntries(SCHEMES.map(s => [s.id, s]))
  }
  function removeSet(id) {
    const { name } = byId[id]
    track(() => {
      state.custom = state.custom.filter(x => x.id !== id)
      state.fav = without(state.fav, id)
      state.hide = without(state.hide, id)
      state.pair = state.pair.map((x, i) => x === id ? SCHEMES[i].id : x)
      if (state.bannerIn === id) { state.bannerIn = SCHEMES[0].id; state.draft = {} }
    })
    refresh()
    chrome()
    $('editor').querySelector('[data-act=undo]').focus()
    toast(`${name} deleted. Undo brings it back.`)
  }
  const refresh = () => { index(); save(); DRAW[view]() }
  $('editor').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'set-name') $('editor').querySelector('[data-act=update], [data-act=new]').click() })
  $('editor').addEventListener('click', e => {
    const slot = e.target.closest('[data-slot]'), act = e.target.closest('[data-act]')?.dataset.act, s = chosen()
    if (slot) return pickSlot(slot)
    if (!act) return
    const name = cleanName($('set-name').value)
    if (act === 'undo' || act === 'redo') return travel(act === 'undo')
    const was = snap()
    if (act === 'new') {
      let n = 1
      while (state.custom.some(x => x.name === `Custom ${n}`)) n++
      const taken = state.custom.some(x => x.name === name)
      const made = { ...recolored(s, colorsNow(), tilesNow()), id: 'custom-' + Date.now().toString(36), name: !name ? `Custom ${n}` : taken ? `${name.slice(0, 26)} ${state.custom.length + 1}` : name, from: `Your own set, started from ${s.name}.` }
      state.custom.push(made)
      for (const [k, v] of Object.entries(state.order)) { const [b, id, key] = k.split(':'); if (key && id === s.id) state.order[`${b}:${made.id}:${key}`] = v }
      state.bannerIn = made.id
      state.draft = {}
      toast(`${made.name} saved`)
    }
    if (act === 'update') {
      const made = { ...recolored(s, colorsNow(), tilesNow()), id: s.id, name: name || s.name, from: s.from }
      state.custom = state.custom.map(x => x.id === s.id ? made : x)
      delete state.edit[s.id]
      state.draft = {}
      toast(`${made.name} saved`)
    }
    if (act === 'delete') return removeSet(s.id)
    refresh()
    chrome()
    record(was)
  })
  // The color, strength and picture buttons shared by Banners and Store page.
  // The card types a setting changes: the one on screen, or all three on the whole store.
  const targets = () => { const t = view === 'banners' ? state.set : state.part; return t === 'store' ? TYPES : [t] }
  function setPicture(t, key, value) {
    const now = as(t, bannerFor), base = key === 'pic' ? value : now.replace('Real', '')
    // Top Fruit's wrappers start with the front-facing AI ones, since the real photos are cropped.
    const ai = key === 'source' ? value === 'AI' : !now.endsWith('Real') || base === 'wrap' && state.brand === 'tf'
    setLook(t, { banner: base + (ai && BANNERS[base]?.[1][state.brand] ? '' : 'Real') })
  }
  function drawPick() {
    // The settings below belong to the card types on screen. If those differ, no button shows as chosen.
    const on = targets(), same = f => { const all = on.map(t => as(t, f)); return all.every(x => x === all[0]) ? all[0] : null }
    const base = same(() => bannerFor().replace('Real', '')), ai = same(usingAI), tone = same(() => look().tone), only = on.length === 1 && on[0]
    const swatch = x => { const [a, b, c] = trioOf(x); return `<button type="button" data-in="${x.id}" aria-pressed="${x.id === (editing() ? chosen().id : jumped)}" title="${esc(x.name)}"><i style="background:linear-gradient(90deg,${a} 0 40%,${b} 0 70%,${c} 0)"></i><span>${esc(x.name)}</span></button>` }
    // Heart, hide, then the color button. Custom sets can also be deleted.
    const row = x => `<div class="c-row"><button type="button" class="mark heart" data-mark="fav" data-id="${x.id}" aria-pressed="${loved(x.id)}" aria-label="Favorite ${esc(x.name)}" title="Favorite">${HEART}</button><button type="button" class="mark" data-mark="hide" data-id="${x.id}" aria-pressed="${gone(x.id)}" aria-label="Hide ${esc(x.name)}" title="${gone(x.id) ? 'Show again' : 'Hide'}">${CROSS}</button>${swatch(x)}${x.group === 'custom' ? `<button type="button" class="mark bin" data-remove="${x.id}" aria-label="Delete ${esc(x.name)}" title="Delete">${BIN}</button>` : ''}</div>`
    const shown = SCHEMES.filter(x => !gone(x.id)), own = shown.filter(x => x.group === 'custom'), hidden = SCHEMES.filter(x => gone(x.id)), wasOpen = $('banner-colors').querySelector('details')?.open
    $('banner-colors').innerHTML = shown.filter(x => x.group !== 'custom').map(row).join('') + (own.length ? '<h3>Custom</h3>' + own.map(row).join('') : '')
      + (hidden.length ? `<details${wasOpen ? ' open' : ''}><summary>Hidden (${hidden.length})</summary>${hidden.map(row).join('')}</details>` : '')
    drawEditor()
    const has = k => BANNERS[k]?.[1][state.brand]
    // Each group has a small title, so the choices don't run together.
    const seg = (label, list) => `<div class="pick-group"><small aria-hidden="true">${label}</small><span class="seg" role="group" aria-label="${label}">${list.map(([attr, on, text]) => `<button type="button" ${attr} aria-pressed="${on}">${text}</button>`).join('')}</span></div>`
    // Top row: always there, in the same place. Second row: choices that depend on the view, steadiest first.
    const always = (view === 'banners' ? seg('Show', Object.entries(SETS).map(([k, t]) => [`data-set="${k}"`, k === state.set, t])) : seg('Show', Object.entries(SHOWS).map(([k, t]) => [`data-part="${k}"`, k === state.part, t])))
      + seg('Color', [['data-tone="soft"', tone === 'soft', 'Soft gradients'], ['data-tone="full"', tone === 'full', 'Full color']])
      + seg('Candy', Object.keys(PICTURES).filter(k => has(k + 'Real') && (k !== 'best' || only === 'name')).map(k => [`data-pic="${k}"`, k === base, k === 'bags' && state.brand === 'tf' ? 'Bag' : PICTURES[k]]))
    const extra = (on.some(t => has(as(t, bannerFor).replace('Real', ''))) ? seg('Pictures', [['data-source="Real"', ai === false, 'Real photos'], ['data-source="AI"', ai === true, 'AI']]) : '')
      + (state.brand === 'tp' && on.includes('all') ? seg('Products', Object.entries(LINEUPS).map(([k, [t]]) => [`data-lineup="${k}"`, k === look('all').lineup, t])) : '')
      + (view !== 'banners' && state.part === 'store' ? seg('Home page', [['data-shopgrid="on"', state.shopgrid === 'on', 'Product grid'], ['data-shopgrid="off"', state.shopgrid !== 'on', 'No grid']]) : '')
      + (on.includes('name') ? seg('Name', [['data-wordmark="color"', look('name').wordmark !== 'logo', 'Solid color'], ['data-wordmark="logo"', look('name').wordmark === 'logo', 'Logo']]) : '')
      + (on.includes('cta') ? seg('Backgrounds', [['data-back="set"', look('cta').back !== 'flavor', 'Color set'], ['data-back="flavor"', look('cta').back === 'flavor', 'By flavor']]) : '')
      + (view === 'store' ? `<div class="pick-group"><small aria-hidden="true">Color order</small>${swapButton(picked())}</div>` : '')
    $('banner-pics').innerHTML = `<div class="pick-row">${always}</div><div class="pick-row extra">${extra}</div>`
  }
  function drawStore() {
    drawPick()
    mount($('store-frame'), picked(), 0, false, false)
  }
  // Every tile in a set: [name, colors shown, order key (tap to change), what "Use this" does, the banner].
  function setTiles() {
    const p = PAGES[state.brand]
    if (state.set === 'all') return ORDERS.map((_, i) => [`Look ${i + 1}`, 'abc', '', ['scene', i, i === turnOf('scene')], scene(p, i)])
    if (state.set === 'cta') return [...p.products.map(x => [x[1], 'ab', 't-' + x[0], null, tile(x)]), ['Subscribe & Save', 'ab', 't-save', null, saveTile()]]
    return Object.entries(DESIGNS).map(([k, [name, colors]]) => [name, colors, k, ['design', k, k === designFor()], hero(k)])
  }
  function drawBanners() {
    const s = picked()
    drawPick()
    $('banner-list').innerHTML = setTiles().map(([name, colors, order, use, html]) => {
      const dots = [...colors].map(x => `<i style="background:var(--k${x})"></i>`).join('')
      const parts = order.startsWith('t-') ? Object.entries(PARTS).map(([k, [t]]) => `<button type="button" class="part" data-part="${k}" title="${t[0].toUpperCase() + t.slice(1)} color" aria-haspopup="dialog">${k === 'text' ? 'Aa' : ''}</button>`).join('') : ''
      return `<div class="banner${use?.[2] ? ' used' : ''}"><div class="banner-top"><h3>${esc(name)}</h3>${order ? `<button class="dots" type="button" data-order="${order}" title="Swap the colors around">${dots}<span></span></button>` : `<span class="dots">${dots}</span>`}${parts ? `<span class="parts">${parts}</span>` : ''}
        ${use ? `<button type="button" data-use="${use[0]}" data-value="${use[1]}" aria-pressed="${use[2]}" aria-label="Use ${name.toLowerCase()} on the store page">${use[2] ? '✓ In use' : 'Use this'}</button>` : ''}</div>
        <div class="b-frame">${html}</div></div>`
    }).join('')
    document.querySelectorAll('#banner-list .banner').forEach(el => { paint(el, s); showOrder(el) })
    fitBanners()
    // Picture heights are only known once they load.
    Promise.allSettled([...$('banner-list').querySelectorAll('img')].map(i => i.decode())).then(fitBanners)
  }
  const turnsOf = key => key.startsWith('t-') && look('cta').back === 'flavor' ? 7 : 6
  function showOrder(el) {
    const b = el.querySelector('[data-order]')
    if (!b) return
    const at = turnOf(b.dataset.order) + 1, all = turnsOf(b.dataset.order)
    b.lastElementChild.textContent = `${at}/${all}`
    b.setAttribute('aria-label', `Change the colors, now ${at} of ${all}`)
    el.querySelectorAll('[data-part]').forEach(x => {
      const c = partColor(el, x.dataset.part)
      x.style.cssText = `background:${c};color:${readable('#FFFFFF', c, 4.5)}`
      x.setAttribute('aria-label', `${el.querySelector('h3').textContent} ${PARTS[x.dataset.part][0]} color, ${c}`)
    })
    if (!tilesNow()[tileKey(b.dataset.order)]) return
    b.lastElementChild.textContent = 'Reset'
    b.setAttribute('aria-label', `Reset the ${el.querySelector('h3').textContent} colors`)
  }
  // Picks the number of columns that shows every banner at once, as large as possible.
  function fitBanners() {
    const list = $('banner-list'), n = list.children.length
    if (view !== 'banners' || !n) return
    const gap = 12, top = 40, wide = list.clientWidth, tall = innerHeight - list.getBoundingClientRect().top - scrollY - 20
    list.style.setProperty('--fit', 1)
    const shape = Math.max(...[...list.querySelectorAll('.b-frame')].map(f => f.offsetHeight)) / 1000 // height for each unit of width
    let best = [0, 1]
    for (let cols = 1; cols <= 4; cols++) {
      const rows = Math.ceil(n / cols)
      const w = Math.min((wide - gap * (cols - 1)) / cols, ((tall - gap * (rows - 1)) / rows - top) / shape)
      if (w > best[0]) best = [w, cols]
    }
    // Too small to judge: let the page scroll instead (the color buttons stay at the top).
    if (best[0] < 200) { const cols = wide >= 480 ? 2 : 1; best = [(wide - gap * (cols - 1)) / cols, cols] }
    const w = Math.floor(best[0])
    list.style.gridTemplateColumns = `repeat(${best[1]},${w}px)`
    list.style.setProperty('--fit', w / 1000)
  }
  addEventListener('resize', fitBanners)
  // A set is a favorite, hidden, or neither: turning one on turns the other off.
  function markSet(id, list) {
    const other = list === 'fav' ? 'hide' : 'fav', on = !state[list].includes(id)
    track(() => {
      state[list] = on ? [...state[list], id] : without(state[list], id)
      state[other] = without(state[other], id)
    })
    save()
    chrome()
    if (view === 'grid') DRAW.grid(); else drawPick()
    const again = document.querySelector(`[data-mark="${list}"][data-id="${id}"]`), box = again.closest('details')
    ;(box && !box.open ? box.firstElementChild : again).focus({ preventScroll: true })
    if (list === 'hide' && on) toast(`${byId[id].name} hidden. ${editing() ? 'Undo brings it back.' : 'Find it under Hidden on the left.'}`)
  }
  // In All schemes, a color button goes to that color's card.
  function jump(id) {
    const el = document.querySelector(`#grid .card[data-id="${id}"]`)
    if (!el) return
    jumped = id
    document.querySelectorAll('[data-in]').forEach(b => b.setAttribute('aria-pressed', b.dataset.in === id))
    document.querySelectorAll('#grid .card').forEach(x => x.classList.toggle('here', x === el))
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - $('pick-top').offsetHeight - (parseFloat(getComputedStyle($('pick-top')).top) || 0) - 8, behavior: 'smooth' })
  }
  $('banner-colors').addEventListener('click', e => {
    const id = e.target.closest('[data-in]')?.dataset.in, gone = e.target.closest('[data-remove]')?.dataset.remove
    if (gone) return removeSet(gone)
    const mark = e.target.closest('[data-mark]')
    if (mark) return markSet(mark.dataset.id, mark.dataset.mark)
    if (id && view === 'grid') return jump(id)
    // Clicking the set in use puts its own colors back.
    if (!id || (id === chosen().id && !state.draft.base)) return
    const lost = !!state.draft.base
    track(() => { state.bannerIn = id; state.draft = {} })
    save()
    document.querySelectorAll('[data-in]').forEach(b => b.setAttribute('aria-pressed', b.dataset.in === id))
    drawEditor()
    repaint()
    if (lost) toast('Unsaved colors cleared. Undo brings them back.')
  })
  $('banner-pics').addEventListener('click', e => {
    const [key, value] = Object.entries(e.target.closest('button')?.dataset ?? {})[0] ?? []
    if (!key || key === 'swap') return
    track(() => {
      if (key === 'pic' || key === 'source') targets().forEach(t => setPicture(t, key, value))
      else if (key === 'tone') targets().forEach(t => setLook(t, { tone: value }))
      else if (key === 'wordmark') setLook('name', { wordmark: value })
      else if (key === 'back') setLook('cta', { back: value })
      else if (key === 'lineup') setLook('all', { lineup: value })
      else state[key] = value
    })
    save()
    DRAW[view]()
    $('banner-pics').querySelector(`[data-${key}="${value}"]`)?.focus({ preventScroll: true })
  })
  $('banner-list').addEventListener('click', e => {
    const part = e.target.closest('[data-part]'), turn = e.target.closest('[data-order]')?.dataset.order
    if (part) return pickPart(part)
    if (turn && tilesNow()[tileKey(turn)]) {
      const { [tileKey(turn)]: _, ...rest } = tilesNow()
      return track(() => setDraft(colorsNow(), rest))
    }
    if (turn) {
      track(() => { setTurn(turn, chosen(), (turnOf(turn) + 1) % turnsOf(turn)) })
      save()
      const el = e.target.closest('.banner')
      paint(el, picked())
      return showOrder(el)
    }
    const { use, value } = e.target.closest('[data-use]')?.dataset ?? {}
    if (!use) return
    track(() => use === 'scene' ? setTurn('scene', chosen(), Number(value)) : setLook('name', { design: value }))
    toast(`On the store page: ${lookText(use === 'scene' ? 'all' : 'name')}`)
    save()
    drawBanners()
    document.querySelector(`[data-use="${use}"][data-value="${value}"]`).focus({ preventScroll: true })
  })

  // ---- Full size ----
  function lineup() {
    const list = from === 'finalists' ? state.fav.filter(id => byId[id]) : SCHEMES.map(s => s.id)
    return list.filter(id => !gone(id) || id === open)
  }
  const beside = by => { const list = lineup(); return list[list.indexOf(open) + by] }
  const step = by => { const id = beside(by); if (id) location.replace(`#/${from}/${id}`) }
  const close = () => { location.hash = '#/' + from }
  function drawFullBar() {
    const s = byId[open], list = lineup(), at = list.indexOf(open)
    $('f-count').textContent = gone(open) ? 'Hidden' : at < 0 ? '' : `${at + 1} of ${list.length}`
    $('f-prev').disabled = !beside(-1) || at < 0
    $('f-next').disabled = !beside(1) || at < 0
    $('f-fav').innerHTML = HEART + '<span>Favorite</span>'
    $('f-fav').setAttribute('aria-pressed', loved(open))
    $('f-fav').hidden = gone(open)
    $('f-hide').textContent = gone(open) ? 'Restore' : 'Hide'
    document.querySelectorAll('[data-device]').forEach(b => b.setAttribute('aria-pressed', b.dataset.device === state.device))
    $('f-name').textContent = s.name
  }
  function drawSwatches() {
    const s = byId[open], { c } = colorsOf(s)
    $('f-swatches').innerHTML = rolesOf(s).map(k => `<li><input type="color" id="sw-${k}" data-role="${k}" value="${c[k].toLowerCase()}"><label for="sw-${k}">${ROLES[k]}</label><button type="button" data-copy="${k}" aria-label="Copy ${ROLES[k]} ${c[k]}" title="Copy">${c[k].toUpperCase()}</button></li>`).join('')
    $('f-brown').hidden = !s.brown
    document.querySelectorAll('[name=brown]').forEach(r => { r.checked = r.value === brownOf(s) })
  }
  function drawSample() {
    const phone = state.device === 'phone'
    $('full').classList.toggle('phone', phone)
    $('f-frame').style.height = ''
    mount($('f-frame'), byId[open], phone ? 0 : 1000, false, false)
  }
  function drawFull() {
    drawFullBar()
    drawSwatches()
    drawSample()
    $('f-note').value = state.note[open] ?? ''
  }
  $('f-back').onclick = close
  $('f-prev').onclick = () => step(-1)
  $('f-next').onclick = () => step(1)
  $('f-fav').onclick = () => { love(open); drawFullBar() }
  $('f-hide').onclick = () => {
    const id = open
    if (gone(id)) { revive(id); return drawFullBar() }
    const next = beside(1) ?? beside(-1)
    if (next) location.replace(`#/${from}/${next}`); else close()
    hide(id)
  }
  document.querySelectorAll('[data-device]').forEach(b => { b.onclick = () => { state.device = b.dataset.device; save(); drawFullBar(); drawSample() } })
  $('f-swatches').addEventListener('input', e => {
    const k = e.target.dataset.role, value = e.target.value.toUpperCase(), s = byId[open]
    ;(state.edit[open] ??= {})[k] = value
    save()
    e.target.parentElement.lastElementChild.textContent = value
    paint($('f-frame').querySelector('.sample'), s)
  })
  $('f-swatches').addEventListener('click', async e => {
    const button = e.target.closest('[data-copy]')
    if (!button) return
    const value = button.textContent
    toast(await copy(value) ? `Copied ${value}` : `Couldn’t copy. The color is ${value}`)
  })
  $('f-reset').onclick = () => {
    delete state.edit[open]
    delete state.brown[open]
    save()
    drawSwatches()
    paint($('f-frame').querySelector('.sample'), byId[open])
  }
  $('f-brown').addEventListener('change', e => {
    state.brown[open] = e.target.value
    // The brown setting decides text and trim, so earlier edits to those two are dropped.
    delete state.edit[open]?.text
    delete state.edit[open]?.trim
    if (state.edit[open] && !Object.keys(state.edit[open]).length) delete state.edit[open]
    save()
    drawSwatches()
    paint($('f-frame').querySelector('.sample'), byId[open])
  })
  $('f-note').oninput = e => {
    if (e.target.value.trim()) state.note[open] = e.target.value; else delete state.note[open]
    save()
  }

  addEventListener('keydown', e => {
    if (!open || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Escape') return close()
    if (e.key === 'Tab') {
      const stops = [...$('full').querySelectorAll('button:enabled,input,textarea')].filter(x => x.checkVisibility() && !x.closest('[inert]'))
      const [edge, wrap] = e.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]]
      if (document.activeElement === edge || document.activeElement === document.body) { e.preventDefault(); wrap.focus() }
      return
    }
    // Not while typing, and not where the arrows already move a choice.
    if (e.target.matches('textarea,select,input') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    step(e.key === 'ArrowRight' ? 1 : -1)
  })

  // ---- Moving around: #/view or #/view/scheme ----
  const DRAW = { grid: drawGrid, banners: drawBanners, store: drawStore, compare: drawCompare, finalists: drawFinalists }
  function chrome() {
    $('count').textContent = state.fav.filter(id => byId[id] && !gone(id)).length || ''
    document.querySelectorAll('[data-brand]').forEach(b => b.setAttribute('aria-pressed', b.dataset.brand === state.brand))
    document.querySelectorAll('nav a').forEach(a => a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))
  }
  function render() { chrome(); $('pick').hidden = false; $('editor').hidden = !editing(); $('banner-colors').hidden = view === 'compare' || view === 'finalists'; DRAW[view]() }
  function route() {
    ColorPicker.close(true)
    const [v, id] = location.hash.replace(/^#\/?/, '').split('/')
    const next = VIEWS.includes(v) ? v : 'grid', opening = byId[id] ? id : null
    const was = open, prev = view
    if (prev && !was) scrolls[prev] = scrollY
    open = opening
    from = next
    view = next
    for (const x of VIEWS) $(x).hidden = x !== view
    $('full').hidden = !open
    document.body.classList.toggle('locked', !!open)
    document.querySelector('.bar').inert = document.querySelector('main').inert = !!open
    document.title = (open ? byId[open].name + ' | ' : '') + 'Amazon brand colors'
    if (open) {
      chrome()
      drawFull()
      if (!was) { $('full').scrollTop = 0; $('f-name').focus({ preventScroll: true }) }
      $('f-stage').scrollTop = 0
    } else {
      $('f-frame').replaceChildren()
      render()
      scrollTo(0, scrolls[view] ?? 0)
      if (was) document.querySelector(`#${view} .card[data-id="${was}"] .open`)?.focus({ preventScroll: true })
    }
  }
  document.querySelectorAll('[data-brand]').forEach(b => {
    b.onclick = () => {
      state.brand = b.dataset.brand
      save()
      if (open) { chrome(); drawSample() } else { const y = scrollY; render(); scrollTo(0, y) }
    }
  })

  new ResizeObserver(() => document.body.style.setProperty('--bar', document.querySelector('.bar').offsetHeight + 'px')).observe(document.querySelector('.bar'))
  history.scrollRestoration = 'manual'
  load()
  fetch('schemes.json').then(r => r.json()).then(list => {
    SCHEMES = list
    index()
    addEventListener('hashchange', route)
    route()
  }).catch(() => { document.querySelector('main').textContent = 'The page couldn’t load. Please refresh.' })
}
