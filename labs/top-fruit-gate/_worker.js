// labs.matthallportfolio.com/top-fruit: a view-only copy of the TOP FRUIT site.
//
// The site contains a client's product photography. The client has agreed to it being shown on Labs, but the files
// are not stored in this (public) repository: the Labs copy lives in a separate private Cloudflare Pages project
// (top-fruit-private, deployed from the TOP FRUIT workspace with `npm run deploy:labs`), and this file forwards
// requests to it with a secret key that project requires.
//
// No password. Visitors can look around, and the inquiry form there is a demo that sends nothing. The Labs copy is
// kept apart from the real site's tools: the owner's areas (/top-fruit/admin/, /top-fruit/staff/, /top-fruit/api/)
// are never forwarded from here, and only GET and HEAD requests are.
//
// Settings (Pages > labs-root > Settings > Variables and Secrets):
//   TOP_FRUIT_UPSTREAM_KEY  the key the private project requires (secret). Without it, nothing is shown.
//   TOP_FRUIT_UPSTREAM      optional: the private project's address (default below)
//
// build-labs-root.js inlines this file into the Labs Worker, which runs it only for /top-fruit and /top-fruit/*.

const PREFIX = '/top-fruit'
const DEFAULT_UPSTREAM = 'https://top-fruit-private.pages.dev'
const OWNER_AREAS = ['/admin', '/staff', '/api'].map(area => PREFIX + area)

const quiet = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) return env.ASSETS.fetch(request) // not ours

    // Fail closed: without the key the private project would refuse everything anyway.
    if (!env.TOP_FRUIT_UPSTREAM_KEY) {
      return new Response('This preview is not set up yet.', { status: 503, headers: quiet })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { ...quiet, Allow: 'GET, HEAD' } })
    }

    // The owner's areas are not part of the Labs copy. The path is checked as the private project will read it:
    // decoded, lower-cased, repeated slashes joined, so /top-fruit/%61dmin/ or /top-fruit//Admin/ count too.
    // A path that will not decode is refused as well.
    let checkedPath = null
    try { checkedPath = decodeURIComponent(url.pathname).toLowerCase().replace(/[\\/]+/g, '/') } catch { /* see below */ }
    if (checkedPath === null || OWNER_AREAS.some(area => checkedPath === area || checkedPath.startsWith(area + '/'))) {
      return new Response('This page is not part of the Labs preview.', { status: 404, headers: quiet })
    }

    if (url.pathname === PREFIX) return new Response(null, { status: 301, headers: { Location: `${PREFIX}/${url.search}`, ...quiet } })

    // Forward to the private project, with its key. Only what a page view needs is passed along.
    const upstream = new URL(env.TOP_FRUIT_UPSTREAM || DEFAULT_UPSTREAM)
    const headers = new Headers({ 'X-Labs-Key': env.TOP_FRUIT_UPSTREAM_KEY })
    for (const name of ['Accept', 'Accept-Encoding', 'Accept-Language', 'Range']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name))
    }
    const response = await fetch(new URL(url.pathname + url.search, upstream), { method: request.method, headers, redirect: 'manual' })

    const out = new Response(response.body, response)
    out.headers.set('Cache-Control', 'private, no-store')
    out.headers.set('X-Robots-Tag', 'noindex, nofollow')
    out.headers.delete('Set-Cookie')
    const location = out.headers.get('Location') // keep any redirect on this address, not the private one
    if (location) out.headers.set('Location', location.replace(upstream.origin, url.origin))
    return out
  },
}
