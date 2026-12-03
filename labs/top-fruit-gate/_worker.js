// Gate for labs.matthallportfolio.com/top-fruit
//
// The TOP FRUIT site contains a client's product photography. The client has agreed to it being shown on Labs,
// but the files are still not stored in this (public) repository: the site lives in a separate private Cloudflare
// Pages project, and this file forwards requests to it with a secret key that project requires.
//
// The public site needs no password. Its inquiry form is a demo that sends nothing (it leads to a mock team inbox
// and inquiry log, all inside the visitor's browser). A password is still asked for (the browser's standard sign-in
// box; any user name works) only for the owner's areas:
//   /top-fruit/admin/  the design editor          /top-fruit/staff/  the working inquiry tracker
//   /top-fruit/api/    the working inquiry form   and any request that is not a plain GET or HEAD.
//
// Nothing secret is in this file. Settings come from Cloudflare (Pages > labs-root > Settings > Variables and
// Secrets). Without the key, nothing is shown; without the password, the owner's areas stay shut:
//   TOP_FRUIT_UPSTREAM_KEY  the key the private project requires (secret)
//   TOP_FRUIT_PASSWORD      the password for the owner's areas (secret)
//   TOP_FRUIT_UPSTREAM      optional: the private project's address (default below)
//
// build-labs-root.js inlines this file into the Labs Worker, which runs it only for /top-fruit and /top-fruit/*.

const PREFIX = '/top-fruit'
const INQUIRY_PATH = PREFIX + '/api/wholesale-inquiry'
const TRACKER_PATH = PREFIX + '/staff/inquiries/'
const TRACKER_COOKIE = '__Secure-top-fruit-staff'
const LABS_ORIGIN = 'https://labs.matthallportfolio.com'
const DEFAULT_UPSTREAM = 'https://top-fruit-private.pages.dev'
const OWNER_AREAS = ['/admin', '/staff', '/api'].map(area => PREFIX + area)

// Compare two strings without revealing, through timing, how much of them matched.
async function same(a, b) {
  const encoder = new TextEncoder()
  const [x, y] = await Promise.all([a, b].map(async text => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))))
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}

const quiet = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return env.ASSETS.fetch(request) // not ours

    // Fail closed: without the key the private project would refuse everything anyway.
    if (!env.TOP_FRUIT_UPSTREAM_KEY) {
      return new Response('This preview is not set up yet.', { status: 503, headers: quiet })
    }
    const tracker = url.pathname === TRACKER_PATH
    const write = request.method === 'POST' && (url.pathname === INQUIRY_PATH || tracker)
    if (!write && request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { ...quiet, Allow: 'GET, HEAD' } })
    }

    // 1. The password, for the owner's areas only. The browser's sign-in box sends it as
    //    "Authorization: Basic base64(user:password)". With no password configured, those areas stay shut.
    // The path is checked as the private project will read it: decoded, lower-cased, repeated slashes joined, so
    // /top-fruit/%61dmin/ or /top-fruit//Admin/ count too. A path that will not decode is treated as an owner's area.
    let checkedPath = null
    try { checkedPath = decodeURIComponent(url.pathname).toLowerCase().replace(/[\\/]+/g, '/') } catch { /* see below */ }
    const ownerArea = write || checkedPath === null || OWNER_AREAS.some(area => checkedPath === area || checkedPath.startsWith(area + '/'))
    let allowed = !ownerArea
    const [scheme, encoded] = (request.headers.get('Authorization') ?? '').split(' ')
    if (ownerArea && env.TOP_FRUIT_PASSWORD && scheme === 'Basic' && encoded) {
      try {
        const decoded = new TextDecoder().decode(Uint8Array.from(atob(encoded), character => character.charCodeAt(0)))
        allowed = await same(decoded.slice(decoded.indexOf(':') + 1), env.TOP_FRUIT_PASSWORD)
      } catch { /* not valid base64: treated as no password */ }
    }
    if (!allowed) {
      return new Response('A password is needed to see this page.', {
        status: 401,
        headers: { ...quiet, 'WWW-Authenticate': 'Basic realm="TOP FRUIT preview", charset="UTF-8"' },
      })
    }

    if ((tracker && url.origin !== LABS_ORIGIN) || (write && (url.origin !== LABS_ORIGIN || request.headers.get('Origin') !== LABS_ORIGIN))) {
      return new Response('Forbidden', { status: 403, headers: quiet })
    }

    if (url.pathname === PREFIX) return new Response(null, { status: 301, headers: { Location: `${PREFIX}/${url.search}`, ...quiet } })

    // 2. Forward to the private project, with its key.
    const upstream = new URL(env.TOP_FRUIT_UPSTREAM || DEFAULT_UPSTREAM)
    const headers = new Headers({ 'X-Labs-Key': env.TOP_FRUIT_UPSTREAM_KEY })
    for (const name of ['Accept', 'Accept-Encoding', 'Accept-Language', 'Range']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name))
    }
    if (tracker) {
      const session = (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)__Secure-top-fruit-staff=([a-f0-9]{64})(?:;|$)/)?.[1]
      if (session) headers.set('Cookie', TRACKER_COOKIE + '=' + session)
    }
    if (write) {
      headers.set('Origin', LABS_ORIGIN)
      headers.set('Content-Type', request.headers.get('Content-Type') ?? '')
    }
    const response = await fetch(new URL(url.pathname + url.search, upstream), {
      method: request.method, headers, redirect: 'manual', body: write ? request.body : undefined,
    })

    const out = new Response(response.body, response)
    out.headers.set('Cache-Control', 'private, no-store')
    out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    if (!tracker || !out.headers.get('Set-Cookie')?.startsWith(TRACKER_COOKIE + '=')) out.headers.delete('Set-Cookie')
    const location = out.headers.get('Location') // keep any redirect on this address, not the private one
    if (location) out.headers.set('Location', location.replace(upstream.origin, url.origin))
    return out
  },
}
