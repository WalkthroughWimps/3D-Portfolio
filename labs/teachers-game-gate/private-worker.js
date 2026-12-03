// The gatekeeper for the PRIVATE Teacher's Game Site Pages project (default name: teachers-game-site-labs).
//
// The game site's source is in a private repository, so its build is not stored in this public one. It is uploaded
// straight to its own Pages project by labs/teachers-game-gate/stage.mjs plus `wrangler pages deploy`. That project's
// own address must not serve the site to anyone who finds it: it only answers requests that carry the shared key.
// The Labs host (labs.matthallportfolio.com/teachers-game-site/) forwards every request here with that key. There
// is no password, so the owner can send the Labs link to reviewers.
// The key lives in this project's secret LABS_KEY (and in labs-root's TEACHERS_GAME_UPSTREAM_KEY). Nothing secret
// is in this file.

const PREFIX = '/teachers-game-site/'
const quiet = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }

// Compare two strings without revealing, through timing, how much of them matched.
async function same(a, b) {
  const encoder = new TextEncoder()
  const [x, y] = await Promise.all([a, b].map(async text => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))))
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}

export default {
  async fetch(request, env) {
    const key = request.headers.get('X-Labs-Key') ?? ''
    if (!env.LABS_KEY || !(await same(key, env.LABS_KEY))) return new Response('Not found', { status: 404, headers: quiet })
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { ...quiet, Allow: 'GET, HEAD' } })
    }
    if (!new URL(request.url).pathname.startsWith(PREFIX)) return new Response('Not found', { status: 404, headers: quiet })
    const asset = await env.ASSETS.fetch(request)
    const response = new Response(asset.body, asset)
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Cache-Control', 'private, no-cache')
    return response
  },
}
