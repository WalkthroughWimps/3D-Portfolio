// Worker for labs.matthallportfolio.com: the landing page, its owner settings, and the sites forwarded to other projects.
//
// This repository is public, so nothing secret is in this file. Everything private comes from Cloudflare
// (Pages > labs-root > Settings), and the settings panel stays switched off until all three exist:
//   LABS_ADMIN_USER      the owner's user name (secret)
//   LABS_ADMIN_PASSWORD  the owner's password (secret)
//   LABS_SETTINGS        a KV namespace binding where the chosen settings are kept
//
// build-labs-root.js turns this file into the build's _worker.js and fills in ROUTED_SITES. _routes.json sends only these addresses here; everything else on Labs
// (including any address not listed in it) is served as plain files, exactly as before:
//   /  and  /index.html     the landing page, with its list of sites built here, on the server (in the saved order)
//   /labs-admin/api/*       sign in, sign out, read and save settings (each site's state and the order of the cards)
//   /<site> and /<site>/*   each site in ROUTED_SITES, so a site that is switched off can answer "Page not found"
//
// Each site has one of three states, chosen in the settings panel:
//   listed    shown on the landing page (the default)
//   unlisted  left off the landing page; its address still works for anyone who has the link
//   off       left off the landing page, and its address shows the Labs "Page not found" page

const ROUTED_SITES = ['planner', 'routemap', 'cake', 'top-fruit', 'shpiffy', 'candy-puller', 'teachers-game-site', 'arcade', 'piano', 'remodeling', 'landscaping'] // filled in by the build

const STATES = ['listed', 'unlisted', 'off']
// A site's state until the owner chooses one. Every other site starts out listed.
const DEFAULT_STATES = { 'teachers-game-site': 'unlisted', routemap: 'unlisted' }

// The Teacher's Game Site comes from a private repository, so its files are not in this public one. They live in a
// separate private Pages project that answers only requests carrying a shared key (see labs/teachers-game-gate).
// No password here: the owner sends the link to reviewers. Settings (Pages > labs-root > Settings):
//   TEACHERS_GAME_UPSTREAM_KEY  the key the private project requires (secret); without it the site says "not set up"
//   TEACHERS_GAME_UPSTREAM      optional: the private project's address (default below)
const TEACHERS_PREFIX = '/teachers-game-site'
const TEACHERS_DEFAULT_UPSTREAM = 'https://teachers-game-site-labs.pages.dev'

// The contractor demos (Alder House at /remodeling/, Redbud at /landscaping/, and the unlisted company previews under
// them) are built and deployed from their own repository (local-business-sites) to their own Pages project. Labs
// forwards those addresses there, so they keep their labs.matthallportfolio.com addresses and every Git build of this
// repository includes them. Optional setting: CONTRACTOR_UPSTREAM, that project's address (default below).
const CONTRACTOR_SITES = ['remodeling', 'landscaping']
const CONTRACTOR_DEFAULT_UPSTREAM = 'https://local-business-sites-90j.pages.dev'

// Top Fruit (/top-fruit/) is a public demo of a client's wholesale candy site. It is built and deployed from the
// TOP FRUIT workspace (`npm run deploy:labs` there) to its own Pages project, because the client's photos must not
// be stored in this public repository. Its inquiry form and staff inquiry tracker run only in the visitor's browser
// with sample data: nothing is sent anywhere, and this Worker forwards only GET and HEAD requests to it. It has no
// connection to the real Top Fruit site. Optional setting: TOP_FRUIT_DEMO_UPSTREAM, that project's address.
const TOP_FRUIT_DEMO_DEFAULT_UPSTREAM = 'https://top-fruit-labs-demo.pages.dev'

// The standalone arcade and piano (labs/standalone) keep their large files on the portfolio's asset host, which lets
// only the portfolio's own pages read them. Labs fetches the few these pages need and serves them from its own address:
// /arcade/media/glb/... and /piano/media/...  Optional setting: ASSET_UPSTREAM, the asset host (default below).
const ASSET_DEFAULT_UPSTREAM = 'https://assets.matthallportfolio.com'
const MEDIA = {
  arcade: /^(?:glb\/Arcade-Console\.glb|Videos\/games-page\/video-games-reel(?:-hq\.webm|-lq\.webm|\.opus|\.png))$/,
  piano: /^(?:glb\/toy-piano\.glb|(?:midi|music|soundfonts|Videos\/music-page)\/[^?#]+)$/,
}
// The Teacher's Game Site's pictures, sounds and scripts, which browsers may keep for an hour. Pages are always checked.
const TEACHERS_KEEP = /^\/teachers-game-site\/.+\.(?:png|webp|jpe?g|svg|gif|webm|mp3|ogg|m4a|woff2?|css|js)$/
const SETTINGS_KEY = 'labs-settings'
const COOKIE = '__Host-labs-admin'
const SESSION_SECONDS = 12 * 60 * 60
const API = '/labs-admin/api/'
// The Shpiffy style picker (/shpiffy/styles/) saves one client's choices in LABS_SETTINGS. Its private links carry a
// random code; only the codes' SHA-256 hashes are here, so neither the links nor the answers are in this public file.
const STYLES_API = '/shpiffy/styles/api'
const STYLES_KEY = 'shpiffy-styles'
// The Shpiffy site review (/shpiffy/site/) keeps one document, { sitemap, notes, at }, under SITE_KEY. It uses the same two codes.
const SITE_API = '/shpiffy/site/api'
const SITE_KEY = 'shpiffy-site-v1'
const STYLES_CODES = {
  edit: '32962a7ae4aad6c3f6ef3a4a27984620c4f0a6971257c09bbd56e0ff9a853bde',
  view: '90a4cd6d91b3656809c90eecbfc695561b4aa4b477d5b7ecfcb8f41e09721de2',
}
// Preview pictures for cards that have none in labs/index.html. Top Fruit's shows the client's photos, so it is served
// by the Top Fruit demo project (made by its build), not stored in this public repository.
const PREVIEWS = { remodeling: '/previews/remodeling.webp', landscaping: '/previews/landscaping.webp', 'top-fruit': '/top-fruit/labs-card.webp' }

const quiet = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
const encoder = new TextEncoder()

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...quiet, 'Content-Type': 'application/json; charset=utf-8', ...headers } })
}

// The site a path belongs to: "/cake/flavors.html" -> "cake".
function siteOf(path) {
  const match = /^\/([a-z0-9][a-z0-9-]*)(?:\/|$)/i.exec(path || '')
  return match ? match[1].toLowerCase() : ''
}

// Compare two strings without revealing, through timing, how much of them matched.
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async text => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(String(text))))))
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}

function missingSetup(env) {
  const missing = []
  if (!env.LABS_ADMIN_USER) missing.push('LABS_ADMIN_USER')
  if (!env.LABS_ADMIN_PASSWORD) missing.push('LABS_ADMIN_PASSWORD')
  if (!env.LABS_SETTINGS) missing.push('LABS_SETTINGS')
  return missing
}

// ---- Settings (KV), with a short in-memory copy so most page views need no KV read. ----

let cached = null
let cachedAt = 0

const SITE_ID = /^[a-z0-9][a-z0-9-]*$/

function clean(raw) {
  const sites = {}
  for (const [id, state] of Object.entries(raw?.sites ?? {})) {
    if (SITE_ID.test(id) && STATES.includes(state) && state !== (DEFAULT_STATES[id] ?? 'listed')) sites[id] = state
  }
  // The order of the cards on the landing page. Sites not in it (new ones) follow, in the page's own order.
  const order = Array.isArray(raw?.order) ? [...new Set(raw.order.filter(id => typeof id === 'string' && SITE_ID.test(id)))].slice(0, 200) : []
  return { version: 1, sites, order }
}

// Puts a list of { id } in the saved order. Ids the order does not mention keep their place relative to each other, after the rest.
function inOrder(items, order) {
  const rank = new Map(order.map((id, index) => [id, index]))
  return items
    .map((item, index) => ({ item, rank: rank.get(item.id) ?? order.length + index }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item)
}

// Rewrites the landing page's HTML so its cards are in the saved order. The cards are plain <a class="project-card">
// blocks in labs/index.html, grouped into sections. Cards written one after another (only whitespace between them) form
// a group; each group is sorted on its own, so a card never moves into another section.
const CARD = /<a class="project-card"[^>]*>[\s\S]*?<\/a>/g
function reorderCards(html, order) {
  const blocks = [...html.matchAll(CARD)]
  if (!order.length || blocks.length < 2) return html
  const groups = []
  for (const block of blocks) {
    const last = groups.at(-1)?.at(-1)
    if (last && !html.slice(last.index + last[0].length, block.index).trim()) groups.at(-1).push(block)
    else groups.push([block])
  }
  let out = ''
  let at = 0
  for (const group of groups) {
    const start = group[0].index
    const end = group.at(-1).index + group.at(-1)[0].length
    const gap = group.length > 1 ? html.slice(start + group[0][0].length, group[1].index) : ''
    const cards = group.map(([card]) => ({ id: siteOf(/\bhref="([^"]*)"/.exec(card)?.[1]), card }))
    out += html.slice(at, start) + inOrder(cards, order).map(({ card }) => card).join(gap)
    at = end
  }
  return out + html.slice(at)
}

async function readSettings(env) {
  if (!env.LABS_SETTINGS) return clean({}) // not set up: every site is listed, as before
  if (cached && Date.now() - cachedAt < 15_000) return cached
  try {
    cached = clean(await env.LABS_SETTINGS.get(SETTINGS_KEY, 'json'))
  } catch {
    cached = cached ?? clean({}) // a KV hiccup keeps the last known settings rather than failing the page
  }
  cachedAt = Date.now()
  return cached
}

async function writeSettings(env, settings) {
  const value = clean(settings)
  await env.LABS_SETTINGS.put(SETTINGS_KEY, JSON.stringify({ ...value, updatedAt: new Date().toISOString() }))
  cached = value
  cachedAt = Date.now()
  return value
}

const stateOf = (settings, id) => settings.sites[id] ?? DEFAULT_STATES[id] ?? 'listed'

// Every demo on Labs stays out of search engines, listed or not.
function noindex(response) {
  const out = new Response(response.body, response)
  out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
}

// Fetches the same path from another Pages project and returns it as if it came from Labs.
async function forward(request, url, upstreamAddress, extraHeaders = {}, path = url.pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { ...quiet, Allow: 'GET, HEAD' } })
  }
  const upstream = new URL(upstreamAddress)
  const headers = new Headers(extraHeaders)
  for (const name of ['Accept', 'Accept-Encoding', 'Accept-Language', 'Range', 'If-None-Match', 'If-Modified-Since']) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name))
  }
  const response = await fetch(new URL(path + url.search, upstream), { method: request.method, headers, redirect: 'manual' })
  const out = noindex(response)
  out.headers.delete('Set-Cookie')
  const location = out.headers.get('Location') // keep any redirect on this address, not the other project's
  if (location) out.headers.set('Location', location.replace(upstream.origin, url.origin))
  return out
}

// Forwards /teachers-game-site/* to the private project, with its key. The address stays on Labs.
async function teachersGameSite(request, env, url) {
  if (url.pathname === TEACHERS_PREFIX) return new Response(null, { status: 301, headers: { ...quiet, Location: `${TEACHERS_PREFIX}/${url.search}` } })
  if (!env.TEACHERS_GAME_UPSTREAM_KEY) return new Response('This preview is not set up yet.', { status: 503, headers: quiet })
  const out = await forward(request, url, env.TEACHERS_GAME_UPSTREAM || TEACHERS_DEFAULT_UPSTREAM, { 'X-Labs-Key': env.TEACHERS_GAME_UPSTREAM_KEY })
  // A game has over 100 small pictures. Without this the browser asks about every one again each time it is opened.
  if ((out.status === 200 || out.status === 304) && TEACHERS_KEEP.test(url.pathname)) out.headers.set('Cache-Control', 'private, max-age=3600')
  return out
}

// One of the arcade's or piano's large files, or null if this is not one of their media addresses.
async function media(request, env, url, site) {
  const prefix = `/${site}/media/`
  if (!MEDIA[site] || !url.pathname.startsWith(prefix)) return null
  const key = url.pathname.slice(prefix.length)
  if (!MEDIA[site].test(key)) return new Response('Not found', { status: 404, headers: quiet })
  const out = await forward(request, url, env.ASSET_UPSTREAM || ASSET_DEFAULT_UPSTREAM, {}, `/${key}`)
  out.headers.delete('Access-Control-Allow-Origin') // only Labs' own pages use these addresses
  if (out.ok && !out.headers.has('Cache-Control')) out.headers.set('Cache-Control', 'public, max-age=86400')
  return out
}

// ---- Owner session: a signed, HttpOnly cookie. Changing the user name or password signs everyone out. ----

async function sessionKey(env) {
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(`labs-admin-session\u0000${env.LABS_ADMIN_USER}\u0000${env.LABS_ADMIN_PASSWORD}`))
  return crypto.subtle.importKey('raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

const toBase64Url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
function fromBase64Url(text) {
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(plain, character => character.charCodeAt(0))
}

async function newSession(env) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(env), encoder.encode(`v1.${expires}`))
  return `v1.${expires}.${toBase64Url(signature)}`
}

async function signedIn(request, env) {
  if (missingSetup(env).length) return false
  const token = (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)__Host-labs-admin=([A-Za-z0-9._-]+)/)?.[1]
  const [version, expires, signature] = token?.split('.') ?? []
  if (version !== 'v1' || !/^\d+$/.test(expires ?? '') || !signature || Number(expires) < Date.now() / 1000) return false
  try {
    return await crypto.subtle.verify('HMAC', await sessionKey(env), fromBase64Url(signature), encoder.encode(`v1.${expires}`))
  } catch {
    return false
  }
}

const sessionCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`

// ---- The landing page ----

// Reads the cards on the built landing page, so the settings list always matches what the page offers.
async function cardsOnPage(request, env) {
  const response = await env.ASSETS.fetch(new Request(new URL('/', request.url)))
  const cards = []
  let current = null
  await new HTMLRewriter()
    .on('a.project-card', {
      element(element) {
        current = { id: siteOf(element.getAttribute('href')), href: element.getAttribute('href'), title: '' }
        if (current.id) cards.push(current)
      },
    })
    .on('a.project-card > span', { text(chunk) { if (current) current.title += chunk.text } })
    .transform(response)
    .arrayBuffer()
  return cards.map(card => ({ ...card, title: card.title.trim().replace(/\s+/g, ' ') || card.id }))
}

async function siteList(request, env, settings) {
  const cards = inOrder(await cardsOnPage(request, env), settings.order)
  return cards.map(card => ({ ...card, state: stateOf(settings, card.id), canTurnOff: ROUTED_SITES.includes(card.id) }))
}

async function landing(request, env) {
  const settings = await readSettings(env)
  const asset = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method, headers: request.headers }))
  if (!asset.ok) return asset
  const page = new Response(request.method === 'HEAD' ? null : reorderCards(await asset.text(), settings.order), asset)
  page.headers.delete('Content-Length')
  const out = new HTMLRewriter()
    .on('a.project-card', {
      element(element) {
        const id = siteOf(element.getAttribute('href'))
        if (stateOf(settings, id) !== 'listed') return element.remove() // hidden sites are not in the HTML at all
        if (!element.hasAttribute('data-preview') && PREVIEWS[id]) {
          element.setAttribute('data-preview', '')
          element.prepend(`<img class="project-preview" src="${PREVIEWS[id]}" alt="" width="800" height="500" loading="lazy" decoding="async">`, { html: true })
        }
      },
    })
    .transform(page)
  const response = new Response(out.body, out)
  for (const [name, value] of Object.entries(quiet)) response.headers.set(name, value)
  response.headers.delete('ETag')
  response.headers.delete('Last-Modified')
  return response
}

async function notFound(request, env) {
  const page = await env.ASSETS.fetch(new Request(new URL('/__labs-page-not-found__', request.url)))
  return new Response(request.method === 'HEAD' ? null : page.body, {
    status: 404,
    headers: { ...quiet, 'Content-Type': page.headers.get('Content-Type') ?? 'text/html; charset=utf-8' },
  })
}

// ---- Settings API ----

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function readBody(request) {
  if (!(request.headers.get('Content-Type') ?? '').startsWith('application/json')) return null
  const text = await request.text()
  if (text.length > 16_384) return null
  try { return JSON.parse(text) } catch { return null }
}

async function api(request, env, url) {
  const action = url.pathname.slice(API.length)
  const missing = missingSetup(env)
  const writing = request.method !== 'GET' && request.method !== 'HEAD'
  // Writes must come from this page itself, not from another site.
  if (writing && request.headers.get('Origin') !== url.origin) return json({ error: 'This request must come from the Labs page.' }, 403)

  if (action === 'session' && request.method === 'GET') {
    return json({ ready: missing.length === 0, missing, signedIn: await signedIn(request, env) })
  }

  if (action === 'login' && request.method === 'POST') {
    if (missing.length) return json({ error: 'Settings are not set up yet.', missing }, 503)
    const body = await readBody(request)
    const userOk = await same(body?.username ?? '', env.LABS_ADMIN_USER)
    const passwordOk = await same(body?.password ?? '', env.LABS_ADMIN_PASSWORD)
    if (!(userOk && passwordOk)) {
      await pause(600) // slows down guessing
      // Refused, with no cookie. (200 rather than 401 so a mistyped password does not log a browser console error.)
      return json({ signedIn: false, error: 'That user name and password did not match.' })
    }
    return json({ signedIn: true }, 200, { 'Set-Cookie': sessionCookie(await newSession(env), SESSION_SECONDS) })
  }

  if (action === 'logout' && request.method === 'POST') {
    return json({ signedIn: false }, 200, { 'Set-Cookie': sessionCookie('', 0) })
  }

  if (action === 'settings') {
    if (missing.length) return json({ error: 'Settings are not set up yet.', missing }, 503)
    if (!(await signedIn(request, env))) return json({ error: 'Please sign in.' }, 401)
    if (request.method === 'GET') return json({ sites: await siteList(request, env, await readSettings(env)) })
    if (request.method === 'PUT') {
      const body = await readBody(request)
      const hasOrder = Array.isArray(body?.order)
      if (!body || (typeof body.sites !== 'object' && !hasOrder)) return json({ error: 'Nothing to save.' }, 400)
      const cards = await cardsOnPage(request, env)
      const known = new Map(cards.map(card => [card.id, card]))
      const current = await readSettings(env)
      const next = { sites: { ...current.sites }, order: current.order }
      if (hasOrder) {
        const unknown = body.order.find(id => !known.has(id))
        if (unknown !== undefined) return json({ error: `Unknown site: ${unknown}` }, 400)
        next.order = body.order
      }
      for (const [id, state] of Object.entries(body.sites ?? {})) {
        if (!known.has(id) || !STATES.includes(state)) return json({ error: `Unknown site or setting: ${id}` }, 400)
        if (state === 'off' && !ROUTED_SITES.includes(id)) return json({ error: `${known.get(id).title} cannot be switched off yet.` }, 400)
        next.sites[id] = state
      }
      return json({ sites: await siteList(request, env, await writeSettings(env, next)) })
    }
  }

  return json({ error: 'Not found' }, 404)
}

// ---- Shpiffy style picker: GET and PUT the client's choices ----

function cleanStyles(body) {
  const ids = list => [...new Set(Array.isArray(list) ? list : [])].filter(id => typeof id === 'string' && /^[a-z]{1,20}$/.test(id)).slice(0, 40)
  const texts = (object, limit) => Object.fromEntries(Object.entries(object && typeof object === 'object' ? object : {})
    .filter(([id, text]) => /^[a-z]{1,20}$/.test(id) && typeof text === 'string').slice(0, 40).map(([id, text]) => [id, text.slice(0, limit)]))
  return { fav: ids(body.fav), hide: ids(body.hide), note: texts(body.note, 2000), answer: texts(body.answer, 4000), done: body.done === true, at: Number(body.at) || 0 }
}

async function stylesApi(request, env, url) {
  if (!env.LABS_SETTINGS) return json({ error: 'Saving is not set up yet.' }, 503)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(request.headers.get('X-Review-Code') ?? '')))
  const hash = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')
  const role = Object.keys(STYLES_CODES).find(name => STYLES_CODES[name] === hash)
  if (!role) return json({ error: 'This link is not complete.' }, 403)
  if (request.method === 'GET') return json({ role, state: await env.LABS_SETTINGS.get(STYLES_KEY, 'json') })
  if (request.method !== 'PUT') return json({ error: 'Not found' }, 404)
  if (role !== 'edit' || request.headers.get('Origin') !== url.origin) return json({ error: 'This link can only view.' }, 403)
  const text = await request.text()
  let body = null
  if (text.length <= 100_000) try { body = JSON.parse(text) } catch { /* refused below */ }
  if (!body || typeof body !== 'object') return json({ error: 'Nothing to save.' }, 400)
  await env.LABS_SETTINGS.put(STYLES_KEY, JSON.stringify(cleanStyles(body)))
  return json({ saved: true })
}

// ---- Shpiffy site review: the site map and the client's notes ----
// edit (the client) may replace the site map and the notes. view (the owner) may only add replies to notes that already exist.

const SITE_LIMITS = { notes: 500, text: 4000, replies: 100, points: 512, sketches: 100, bytes: 900_000, sitemap: 400_000 }
const siteId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value)
const siteTime = value => (Number.isFinite(value) && value > 0 && value < 4e12 ? Math.round(value) : 0)
const unit = value => (Number.isFinite(value) && value >= 0 && value <= 1 ? Math.round(value * 10000) / 10000 : null)

// Returns a cleaned copy, or a string that says what is wrong. Nothing is trimmed silently: too much is refused.
function cleanReplies(list, allowed) {
  if (list === undefined) return []
  if (!Array.isArray(list)) return 'replies must be a list'
  if (list.length > SITE_LIMITS.replies) return 'too many replies'
  const out = []
  for (const reply of list) {
    if (!reply || typeof reply !== 'object' || !siteId(reply.id) || typeof reply.text !== 'string' || !reply.text.trim()) return 'bad reply'
    if (reply.text.length > SITE_LIMITS.text) return 'reply too long'
    if (!allowed(reply)) continue
    out.push({ id: reply.id, role: reply.role === 'owner' ? 'owner' : 'client', text: reply.text, at: siteTime(reply.at) })
  }
  return out
}

function cleanSketch(sketch) {
  if (sketch === undefined || sketch === null) return null
  const tools = ['pencil', 'line', 'rect', 'ellipse']
  if (typeof sketch !== 'object' || !tools.includes(sketch.tool) || !/^#[0-9a-fA-F]{6}$/.test(sketch.color ?? '') || ![2, 4, 8].includes(sketch.w)) return 'bad sketch'
  if (!Array.isArray(sketch.pts) || sketch.pts.length < 2 || sketch.pts.length > SITE_LIMITS.points) return 'bad sketch'
  const pts = []
  for (const point of sketch.pts) {
    if (!Array.isArray(point) || point.length !== 2) return 'bad sketch'
    const x = unit(point[0]), y = unit(point[1])
    if (x === null || y === null) return 'bad sketch'
    pts.push([x, y])
  }
  return { tool: sketch.tool, color: sketch.color.toLowerCase(), w: sketch.w, pts }
}

function cleanNotes(list, allowedReply) {
  if (!Array.isArray(list)) return 'notes must be a list'
  if (list.length > SITE_LIMITS.notes) return 'too many notes'
  const seen = new Set(), out = []
  let sketches = 0
  for (const note of list) {
    if (!note || typeof note !== 'object' || !siteId(note.id) || seen.has(note.id)) return 'bad note'
    seen.add(note.id)
    if (!siteId(note.page) || (note.slide !== '' && !siteId(note.slide ?? 'none'))) return 'bad note location'
    if (typeof note.text !== 'string' || note.text.length > SITE_LIMITS.text) return 'note text too long'
    const x = unit(note.x), y = unit(note.y)
    if (x === null || y === null) return 'bad note position'
    const sketch = cleanSketch(note.sketch)
    if (typeof sketch === 'string') return sketch
    if (sketch && ++sketches > SITE_LIMITS.sketches) return 'too many sketches'
    const replies = cleanReplies(note.replies, reply => allowedReply(note.id, reply))
    if (typeof replies === 'string') return replies
    out.push({
      id: note.id, page: note.page, slide: note.slide ?? '', idx: Number.isInteger(note.idx) && note.idx >= 0 && note.idx < 1000 ? note.idx : 0,
      x, y, text: note.text, role: note.role === 'owner' ? 'owner' : 'client', created: siteTime(note.created), updated: siteTime(note.updated),
      resolved: note.resolved === true, ...(sketch && { sketch }), replies,
    })
  }
  return out
}

async function siteApi(request, env, url) {
  if (!env.LABS_SETTINGS) return json({ error: 'Saving is not set up yet.' }, 503)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(request.headers.get('X-Review-Code') ?? '')))
  const hash = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')
  const role = Object.keys(STYLES_CODES).find(name => STYLES_CODES[name] === hash)
  if (!role) return json({ error: 'This link is not complete.' }, 403)
  const stored = (await env.LABS_SETTINGS.get(SITE_KEY, 'json')) ?? null
  if (request.method === 'GET') return json({ role, doc: stored })
  if (request.method !== 'PUT') return json({ error: 'Not found' }, 404)
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'This link can only view.' }, 403)

  const text = await request.text()
  if (text.length > SITE_LIMITS.bytes) return json({ error: 'Too large to save.' }, 413)
  let body = null
  try { body = JSON.parse(text) } catch { /* refused below */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Nothing to save.' }, 400)

  const old = stored ?? { sitemap: null, notes: [], at: 0 }
  const oldReplies = new Map(old.notes.map(note => [note.id, new Set(note.replies.map(reply => reply.id))]))
  const oldOwnerReplies = new Set(old.notes.flatMap(note => note.replies.filter(reply => reply.role === 'owner').map(reply => `${note.id}/${reply.id}`)))
  let doc
  if (role === 'edit') {
    // The client's copy wins, except that the owner's replies are kept (the client may have loaded before they were written)
    // and can't be invented here: an owner-role reply is accepted only if it is already stored.
    const notes = cleanNotes(body.notes, (noteId, reply) => reply.role !== 'owner' || oldOwnerReplies.has(`${noteId}/${reply.id}`))
    if (typeof notes === 'string') return json({ error: notes }, 400)
    let sitemap = old.sitemap
    if ('sitemap' in body) {
      if (body.sitemap !== null && (typeof body.sitemap !== 'object' || Array.isArray(body.sitemap))) return json({ error: 'bad site map' }, 400)
      if (JSON.stringify(body.sitemap).length > SITE_LIMITS.sitemap) return json({ error: 'Site map too large.' }, 413)
      sitemap = body.sitemap
    }
    for (const note of old.notes) {
      const mine = notes.find(other => other.id === note.id)
      if (!mine) continue
      const have = new Set(mine.replies.map(reply => reply.id))
      for (const reply of note.replies) if (reply.role === 'owner' && !have.has(reply.id) && mine.replies.length < SITE_LIMITS.replies) mine.replies.push(reply)
      mine.replies.sort((a, b) => a.at - b.at)
    }
    doc = { sitemap, notes, at: Math.min(siteTime(Number(body.at)) || Date.now(), Date.now() + 86_400_000) }
  } else {
    // The owner: only new replies on notes that exist. The site map and everything else in the body is ignored.
    const incoming = cleanNotes(Array.isArray(body.notes) ? body.notes.filter(note => note && oldReplies.has(note.id)) : [], (noteId, reply) =>
      reply.role === 'owner' && !oldReplies.get(noteId).has(reply.id))
    if (typeof incoming === 'string') return json({ error: incoming }, 400)
    const notes = old.notes.map(note => {
      const extra = incoming.find(other => other.id === note.id)?.replies ?? []
      const replies = [...note.replies, ...extra.map(reply => ({ ...reply, role: 'owner' }))].slice(0, SITE_LIMITS.replies)
      return { ...note, replies }
    })
    doc = { sitemap: old.sitemap, notes, at: Math.max(old.at, Date.now()) }
  }
  const out = JSON.stringify(doc)
  if (out.length > SITE_LIMITS.bytes) return json({ error: 'Too large to save.' }, 413)
  await env.LABS_SETTINGS.put(SITE_KEY, out)
  return json({ saved: true, doc })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname

    if (path.startsWith(API)) {
      try {
        return await api(request, env, url)
      } catch {
        return json({ error: 'Something went wrong. Please try again.' }, 500)
      }
    }

    if (path === '/index.html') return new Response(null, { status: 301, headers: { ...quiet, Location: `/${url.search}` } })
    if (path === '/' && (request.method === 'GET' || request.method === 'HEAD')) return landing(request, env)

    const site = siteOf(path)
    if (site && ROUTED_SITES.includes(site) && stateOf(await readSettings(env), site) === 'off') return notFound(request, env)

    if (path === STYLES_API) {
      try {
        return await stylesApi(request, env, url)
      } catch {
        return json({ error: 'Something went wrong. Please try again.' }, 500)
      }
    }

    if (path === SITE_API) {
      try {
        return await siteApi(request, env, url)
      } catch {
        return json({ error: 'Something went wrong. Please try again.' }, 500)
      }
    }

    if (site === 'top-fruit') return forward(request, url, env.TOP_FRUIT_DEMO_UPSTREAM || TOP_FRUIT_DEMO_DEFAULT_UPSTREAM)
    if (site === 'teachers-game-site') return teachersGameSite(request, env, url)
    // The Layout Planner is part of the remodeling demo. Its own address gives it its own card, order and on/off setting.
    if (site === 'planner') return new Response(null, { status: 302, headers: { ...quiet, Location: `/remodeling/planner/${url.search}` } })
    if (CONTRACTOR_SITES.includes(site)) return forward(request, url, env.CONTRACTOR_UPSTREAM || CONTRACTOR_DEFAULT_UPSTREAM)
    const file = await media(request, env, url, site)
    if (file) return file
    return noindex(await env.ASSETS.fetch(request))
  },
}
