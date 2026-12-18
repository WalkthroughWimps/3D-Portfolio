// The site map: which pages the site has, in which order, and which slides each page holds.
// Shared by the page renderer (index.html), the site map editor (sitemap.html) and the plain cart page.
//
// Format (site.json, and the draft kept in localStorage 'shpiffy-sitemap'):
//   { name, pages: [ { id, title, nav (label, or null = not in the menu), slides: [ slide ] } ] }
//   slide: { id, src: 'lib/<id>.html', name }                      a slide from the library
//          { id, tpl: '<template id>', name, html: '<style>..</style><section>..</section>' }   a slide added from a template, stored inline
// A hosted version can replace window.SITE_SOURCE (async, returns the site map) and window.SITE_SAVE (async, takes it).
(() => {
  const DRAFT = 'shpiffy-sitemap'
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
  const Site = window.Site = {
    DRAFT, esc,
    async fetchJSON(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ': ' + r.status); return r.json() },
    defaultSite() { return Site.fetchJSON('site.json') },
    hasDraft() { try { return !!localStorage.getItem(DRAFT) } catch { return false } },
    async load() {
      let s = null
      try { s = await window.SITE_SOURCE() } catch (e) { console.warn('site map source failed', e) }
      if (!s || !Array.isArray(s.pages)) s = await Site.defaultSite()
      s.name = s.name || 'Shpiffy'
      s.pages.forEach(p => { p.slides = p.slides || []; if (p.nav === undefined) p.nav = p.title })
      return (Site.current = s)
    },
    async save(s) {
      Site.current = s
      if (window.SITE_SAVE) return window.SITE_SAVE(s)
      localStorage.setItem(DRAFT, JSON.stringify(s))
    },
    reset() { localStorage.removeItem(DRAFT) },
    uid(prefix, taken) { let id; do { id = prefix + '-' + Math.random().toString(36).slice(2, 6) } while (taken && taken.has(id)); return id },
    allIds(s) { return new Set(s.pages.flatMap(p => [p.id, ...p.slides.map(x => x.id)])) },
    // the text of a slide file: its <style>, <section> and any <script>
    async slideText(entry) {
      if (entry.html != null) return entry.html
      const r = await fetch(entry.src); if (!r.ok) throw new Error(entry.src + ': ' + r.status)
      return r.text()
    },
    async templateText(id, newId) { const r = await fetch('templates/' + id + '.html'); if (!r.ok) throw new Error('template ' + id); return (await r.text()).replace(/__ID__/g, newId) },
    // put a slide's markup into the page and run its scripts afterwards
    inject(text, entry, into) {
      const t = document.createElement('template'); t.innerHTML = text
      const sec = t.content.querySelector('section.slide'); if (!sec) return null
      sec.id = entry.id; if (entry.name) sec.dataset.name = entry.name
      sec.classList.remove('on'); sec.inert = true
      t.content.querySelectorAll('style').forEach(st => { st.dataset.slide = entry.id; document.head.appendChild(st) })
      const scripts = [...t.content.querySelectorAll('script')]; scripts.forEach(s => s.remove())
      into.appendChild(sec)
      scripts.forEach(old => { const n = document.createElement('script'); n.textContent = old.textContent; n.dataset.slide = entry.id; document.body.appendChild(n) })
      return sec
    },
    navHTML(site, current) {
      const first = site.pages[0] ? site.pages[0].id : ''
      const items = site.pages.filter(p => p.nav).map(p => `<a href="index.html?p=${encodeURIComponent(p.id)}"${p.id === current ? ' aria-current="page"' : ''}>${esc(p.nav)}</a>`).join('')
      return `<nav aria-label="Main"><a class="home" href="index.html?p=${encodeURIComponent(first)}">${esc(site.name)}</a>${items}<a href="cart.html"${current === '#cart' ? ' aria-current="page"' : ''}>Cart (0)</a></nav>`
    },
    mountNav(site, current) {
      document.querySelectorAll('body > nav').forEach(n => n.remove())
      document.body.insertAdjacentHTML('afterbegin', Site.navHTML(site, current))
    },
    mountMapButton() {
      if (document.getElementById('mapbtn')) return
      const st = document.createElement('style')
      st.textContent = '#mapbtn{position:fixed;z-index:5;right:calc(2.2vw + 116px);bottom:2.4vh;border-radius:99px;padding:9px 16px;background:#fff;color:#12205A;border:1.5px solid #12205A;font:700 14px Outfit,system-ui,sans-serif;text-decoration:none;box-shadow:0 4px 16px #12205a33}'
      document.head.appendChild(st)
      document.body.insertAdjacentHTML('beforeend', '<a id="mapbtn" href="sitemap.html">Site map</a>')
    },
  }
  window.SITE_SOURCE = window.SITE_SOURCE || (async () => {
    try { const d = localStorage.getItem(DRAFT); if (d) return JSON.parse(d) } catch { }
    return Site.defaultSite()
  })
})()
