// Worker for labs.matthallportfolio.com: the landing page, its owner settings, and the Top Fruit password gate.
//
// This repository is public, so nothing secret is in this file. Everything private comes from Cloudflare
// (Pages > labs-root > Settings), and the settings panel stays switched off until all three exist:
//   LABS_ADMIN_USER      the owner's user name (secret)
//   LABS_ADMIN_PASSWORD  the owner's password (secret)
//   LABS_SETTINGS        a KV namespace binding where the chosen settings are kept
// Top Fruit keeps its own settings; see labs/top-fruit-gate/_worker.js.
//
// build-labs-root.js turns this file into the build's _worker.js: it inlines the Top Fruit gate in place of the
// import below and fills in ROUTED_SITES. _routes.json sends only these addresses here; everything else on Labs
// (including any address not listed in it) is served as plain files, exactly as before:
//   /  and  /index.html     the landing page, with its list of sites built here, on the server
//   /labs-admin/api/*       sign in, sign out, read and save settings
//   /<site> and /<site>/*   each site in ROUTED_SITES, so a site that is switched off can answer "Page not found"
//
// Each site has one of three states, chosen in the settings panel:
//   listed    shown on the landing page (the default)
//   unlisted  left off the landing page; its address still works for anyone who has the link
//   off       left off the landing page, and its address shows the Labs "Page not found" page

import topFruitGate from './top-fruit-gate/_worker.js'

const ROUTED_SITES = ['routemap', 'cake', 'top-fruit', 'shpiffy', 'teachers-game-site', 'remodeling', 'landscaping'] // filled in by the build

const STATES = ['listed', 'unlisted', 'off']
// A site's state until the owner chooses one. Every other site starts out listed.
const DEFAULT_STATES = { 'teachers-game-site': 'unlisted' }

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

// The Shelf Tracker demo is the public demo build of a private app (dead-item-tracker, `vite build --mode demo`): no
// sign-in, sample products, everything saved in the visitor's browser. Its artwork makes it far too large for this
// repository, so it is deployed to its own Pages project with its files under /tracker/, and Labs forwards there.
// Optional setting: TRACKER_UPSTREAM, that project's address (default below).
const TRACKER_PREFIX = '/tracker'
const TRACKER_DEFAULT_UPSTREAM = 'https://shelf-tracker-demo.pages.dev'
const SETTINGS_KEY = 'labs-settings'
const COOKIE = '__Host-labs-admin'
const SESSION_SECONDS = 12 * 60 * 60
const API = '/labs-admin/api/'
// Preview pictures for cards that arrive without one (the contractor demos are added to the page after the build).
const PREVIEWS = { remodeling: '/previews/remodeling.webp', landscaping: '/previews/landscaping.webp' }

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

function clean(raw) {
  const sites = {}
  for (const [id, state] of Object.entries(raw?.sites ?? {})) {
    if (/^[a-z0-9][a-z0-9-]*$/.test(id) && STATES.includes(state) && state !== (DEFAULT_STATES[id] ?? 'listed')) sites[id] = state
  }
  return { version: 1, sites }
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
async function forward(request, url, upstreamAddress, extraHeaders = {}) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { ...quiet, Allow: 'GET, HEAD' } })
  }
  const upstream = new URL(upstreamAddress)
  const headers = new Headers(extraHeaders)
  for (const name of ['Accept', 'Accept-Encoding', 'Accept-Language', 'Range', 'If-None-Match', 'If-Modified-Since']) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name))
  }
  const response = await fetch(new URL(url.pathname + url.search, upstream), { method: request.method, headers, redirect: 'manual' })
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
  return forward(request, url, env.TEACHERS_GAME_UPSTREAM || TEACHERS_DEFAULT_UPSTREAM, { 'X-Labs-Key': env.TEACHERS_GAME_UPSTREAM_KEY })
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

async function landing(request, env) {
  const settings = await readSettings(env)
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method, headers: request.headers }))
  if (!page.ok) return page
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
    const cards = await cardsOnPage(request, env)
    if (request.method === 'GET') {
      const settings = await readSettings(env)
      return json({ sites: cards.map(card => ({ ...card, state: stateOf(settings, card.id), canTurnOff: ROUTED_SITES.includes(card.id) })) })
    }
    if (request.method === 'PUT') {
      const body = await readBody(request)
      if (!body || typeof body.sites !== 'object') return json({ error: 'Nothing to save.' }, 400)
      const known = new Map(cards.map(card => [card.id, card]))
      const current = await readSettings(env)
      const next = { sites: { ...current.sites } }
      for (const [id, state] of Object.entries(body.sites)) {
        if (!known.has(id) || !STATES.includes(state)) return json({ error: `Unknown site or setting: ${id}` }, 400)
        if (state === 'off' && !ROUTED_SITES.includes(id)) return json({ error: `${known.get(id).title} cannot be switched off yet.` }, 400)
        next.sites[id] = state
      }
      const saved = await writeSettings(env, next)
      return json({ sites: cards.map(card => ({ ...card, state: stateOf(saved, card.id), canTurnOff: ROUTED_SITES.includes(card.id) })) })
    }
  }

  return json({ error: 'Not found' }, 404)
}

export default {
  async fetch(request, env, context) {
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

    if (site === 'top-fruit') return topFruitGate.fetch(request, env, context)
    if (site === 'teachers-game-site') return teachersGameSite(request, env, url)
    if (site === 'tracker') {
      if (path === TRACKER_PREFIX) return new Response(null, { status: 301, headers: { ...quiet, Location: `${TRACKER_PREFIX}/${url.search}` } })
      return forward(request, url, env.TRACKER_UPSTREAM || TRACKER_DEFAULT_UPSTREAM)
    }
    if (CONTRACTOR_SITES.includes(site)) return forward(request, url, env.CONTRACTOR_UPSTREAM || CONTRACTOR_DEFAULT_UPSTREAM)
    return noindex(await env.ASSETS.fetch(request))
  },
}
