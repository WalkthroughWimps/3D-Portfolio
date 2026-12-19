// Candy Puller: four colors of hard candy that you shape with tools.
//
// One small texture, the FLOW, remembers for every spot where its candy came from (xy) and how fast it is moving (zw).
// Where it came from decides its color: the four colors start as the four quarters of the screen.
// Each frame the tool in hand changes the FLOW (pushes it, twists it, or presses newly sorted color into it),
// then COLOR works out the picture from it, and GLASS adds the light, the blur and a little grain.
// Nothing moves on its own unless Drift is up: every change is something you did.
{
  const $ = id => document.getElementById(id)
  const COLORS = { yellow: '#FFC41F', red: '#D9222C', blue: '#1746B0', white: '#FFFFFF',
    'yellow-vivid': 50, 'yellow-light': 50, 'red-vivid': 50, 'red-light': 50, 'blue-vivid': 50, 'blue-light': 50, 'white-vivid': 50, 'white-light': 50 }
  const LOOKS = {
    'Bold spiral': { drag: 70, reach: 32, settle: 100, thick: 100, swirl: 70, depth: 70, size: 51, ctight: 60, dtight: 27, stripes: 0, blend: 0, wobble: 0, cloud: 0, strength: 85, shine: 45, blur: 0, mix: 0, drift: 0, ...COLORS },
    'Soft marble': { drag: 70, reach: 32, settle: 45, thick: 50, swirl: 70, depth: 50, size: 50, ctight: 35, dtight: 55, stripes: 40, blend: 45, wobble: 35, cloud: 20, strength: 85, shine: 45, blur: 0, mix: 0, drift: 40, ...COLORS },
  }
  const START = {
    tool: 'lollipop', 'pull-mode': 'free', 'lollipop-mode': 'free', 'stripes-mode': 'sort', 'rings-mode': 'sort', 'grid-mode': 'sort', 'hex-mode': 'sort',
    'brush-mode': 'free', 'brush-size': 30, 'brush-stops': [[1, 1], [3, 1]],
    'pull-strand': 30, 'stripe-size': 45, 'stripe-width': 30, 'stripe-angle': 0, 'stripe-comb': 60,
    'ring-size': 60, 'ring-width': 30, 'ring-speed': 40, 'ring-twist': 60,
    'grid-size': 45, 'grid-cell': 35, 'grid-angle': 0, 'hex-size': 45, 'hex-cell': 35, 'hex-angle': 0,
    ...LOOKS['Bold spiral'],
  }
  // Each tool: its sliders ([setting, name, min, max, only in this mode]), and what Free and Sort do.
  const TOOLS = {
    pull: { name: 'Pull', size: 'reach', free: 'Drag to pull the candy along with you.', sort: 'Drag to lay a rope of the nearby colors, in strands, along your path.',
      sliders: [['drag', 'Strength', 0, 100, 'free'], ['reach', 'Width'], ['pull-strand', 'Strand width', 0, 100, 'sort']] },
    brush: { name: 'Brush', size: 'brush-size', solo: true, tip: 'Drag to paint solid stripes of these colors, side by side across the brush. Click a stripe to recolor it; drag the lines between stripes to size them.',
      sliders: [['brush-size', 'Width']] },
    lollipop: { name: 'Lollipop', size: 'size', free: 'Press and hold to wind the colors underneath into a spiral.', sort: 'Press and hold: the nearby colors become spiral arms and wind up.',
      sliders: [['swirl', 'Strength'], ['depth', 'Depth'], ['size', 'Size'], ['ctight', 'Color spiral tightness'], ['dtight', 'Divide spiral tightness']] },
    stripes: { name: 'Stripes', size: 'stripe-size', angle: ['stripe-angle', 180], free: 'Drag or hold to comb the candy underneath into stripes.', sort: 'Sorts the nearby colors into stripes. Drag to keep them going.',
      sliders: [['stripe-size', 'Brush size'], ['stripe-width', 'Stripe width'], ['stripe-angle', 'Angle', 0, 180], ['stripe-comb', 'Comb strength', 0, 100, 'free']] },
    rings: { name: 'Rings', size: 'ring-size', free: 'Hold to twist the candy into rings, each turning against the next.', sort: 'Hold down: rings of the nearby colors grow outward.',
      sliders: [['ring-size', 'Size'], ['ring-width', 'Ring width'], ['ring-speed', 'Growth speed', 0, 100, 'sort'], ['ring-twist', 'Twist strength', 0, 100, 'free']] },
    grid: { name: 'Grid', size: 'grid-size', angle: ['grid-angle', 90], free: 'Breaks the candy into squares, each taking the color at its middle.', sort: 'Sorts the nearby colors into squares, no two neighbors alike. Drag for more.',
      sliders: [['grid-size', 'Brush size'], ['grid-cell', 'Square size'], ['grid-angle', 'Angle', 0, 90]] },
    hex: { name: 'Hex', size: 'hex-size', angle: ['hex-angle', 60], free: 'Breaks the candy into hexagons, each taking the color at its middle.', sort: 'Sorts the nearby colors into hexagons, no two neighbors alike. Drag for more.',
      sliders: [['hex-size', 'Brush size'], ['hex-cell', 'Cell size'], ['hex-angle', 'Angle', 0, 60]] },
  }
  const GLOBAL = [['settle', 'Holds shape'], ['thick', 'Thickness'], ['stripes', 'Seam stripes'], ['blend', 'Striped seam'], ['wobble', 'Wobble'], ['cloud', 'Cloudiness'],
    ['strength', 'Color strength'], ['shine', 'Glass shine'], ['blur', 'Blur'], ['mix', 'Blend'], ['drift', 'Drift']]
  const set = { ...START }
  try { Object.assign(set, JSON.parse(localStorage.getItem('candy-puller'))) } catch {}
  for (const id in set) if (!(id in START)) delete set[id] // settings from an older version
  if (!TOOLS[set.tool]) set.tool = START.tool
  if (!Array.isArray(set['brush-stops']) || !set['brush-stops'].length) set['brush-stops'] = START['brush-stops']
  const save = () => { try { localStorage.setItem('candy-puller', JSON.stringify(set)) } catch {} }
  let mine = {}
  try { mine = JSON.parse(localStorage.getItem('candy-puller-presets')) || {} } catch {}

  // ---- Settings panel: tools first, then that tool's controls, then everything else ----
  const slider = ([id, name, min = 0, max = 100]) => `<label>${name}<input type="range" min="${min}" max="${max}" id="s-${id}"></label>`
  $('tools').innerHTML = Object.entries(TOOLS).map(([id, t], i) => `<button type="button" data-tool="${id}" aria-keyshortcuts="${i + 1}">${t.name}</button>`).join('')
  $('modes').innerHTML = '<button type="button" data-mode="free" aria-keyshortcuts="M">Free</button><button type="button" data-mode="sort" aria-keyshortcuts="M">Sort</button>'
  $('sliders').innerHTML = GLOBAL.map(slider).join('')
  const HUES = [['yellow', 'Yellow', 'top left'], ['red', 'Red', 'top right'], ['blue', 'Blue', 'bottom right'], ['white', 'White', 'bottom left']]
  $('colors').innerHTML = HUES.map(([id, name, where]) => `<div class="hue"><label title="${where}"><input type="color" id="s-${id}">${name}</label>
    <input type="range" min="0" max="100" id="s-${id}-vivid" aria-label="${name} intensity" title="Intensity">
    <input type="range" min="0" max="100" id="s-${id}-light" aria-label="${name} brightness" title="Brightness"></div>`).join('')
  const show = () => { for (const id in set) { const el = $('s-' + id); if (el) el.value = set[id] } }
  const mode = () => set[set.tool + '-mode']
  function showTool() {
    const t = TOOLS[set.tool]
    for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === set.tool)
    for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === mode())
    $('modes').hidden = !!t.solo
    $('hint').textContent = (t.tip || t[mode()]) + (t.angle ? ' Scroll to turn it.' : '') + ' Shift+scroll sizes it.'
    $('tool-sliders').innerHTML = t.sliders.filter(s => !s[4] || s[4] === mode()).map(slider).join('') + (set.tool === 'brush' ? stopsHTML() : '')
    show()
  }
  // The Brush's stripes: like a gradient editor, but every stop is a solid stripe.
  const NAMES = ['Yellow', 'Red', 'Blue', 'White'], KEYS = ['yellow', 'red', 'blue', 'white']
  let chosen = 0
  function stopsHTML() {
    const st = set['brush-stops']
    chosen = Math.min(chosen, st.length - 1)
    return `<div id="stops" aria-label="Brush stripes, side to side">${st.map(([c, w], i) => (i ? `<span class="grip" data-i="${i - 1}" aria-hidden="true"></span>` : '') +
      `<button type="button" class="stop" data-i="${i}" aria-pressed="${i === chosen}" aria-label="Stripe ${i + 1}, ${NAMES[c].toLowerCase()}" style="flex-grow:${w};background:${set[KEYS[c]]}"></button>`).join('')}</div>
      <div id="stopkit">${NAMES.map((n, c) => `<button type="button" data-color="${c}" aria-label="Make it ${n.toLowerCase()}" title="${n}" style="background:${set[KEYS[c]]}"></button>`).join('')}
      <button type="button" id="addstop">Add</button><button type="button" id="dropstop">Remove</button></div>`
  }
  $('tool-sliders').addEventListener('click', event => {
    const st = set['brush-stops'], b = event.target.closest('button')
    if (!b) return
    if (b.classList.contains('stop')) chosen = +b.dataset.i
    else if (b.dataset.color) st[chosen][0] = +b.dataset.color
    else if (b.id === 'addstop' && st.length < 8) { st.splice(chosen + 1, 0, [(st[chosen][0] + 1) % 4, st[chosen][1]]); chosen++ }
    else if (b.id === 'dropstop' && st.length > 1) st.splice(chosen, 1)
    else return
    save(); showTool()
    document.querySelector(b.id ? '#' + b.id : `#stops [data-i="${chosen}"]`)?.focus()
  })
  let grip = null
  $('tool-sliders').addEventListener('pointerdown', event => {
    const g = event.target.closest('.grip')
    if (!g) return
    const i = +g.dataset.i, st = set['brush-stops']
    grip = { i, x: event.clientX, a: st[i][1], b: st[i + 1][1], per: st.reduce((s, x) => s + x[1], 0) / $('stops').clientWidth }
    g.setPointerCapture(event.pointerId)
  })
  $('tool-sliders').addEventListener('pointermove', event => {
    if (!grip) return
    const st = set['brush-stops'], sum = grip.a + grip.b, a = Math.min(sum - .15, Math.max(.15, grip.a + (event.clientX - grip.x) * grip.per))
    st[grip.i][1] = a; st[grip.i + 1][1] = sum - a
    const parts = $('stops').querySelectorAll('.stop')
    parts[grip.i].style.flexGrow = a; parts[grip.i + 1].style.flexGrow = sum - a
  })
  const letGo = () => { if (grip) { grip = null; save() } }
  $('tool-sliders').addEventListener('pointerup', letGo)
  $('tool-sliders').addEventListener('pointercancel', letGo)
  const presets = () => { $('preset').innerHTML = '<option value="">Choose a preset…</option>' + Object.keys({ ...LOOKS, ...mine }).map(n => `<option>${n.replace(/</g, '&lt;')}</option>`).join('') }
  presets(); showTool()
  const pickTool = id => { set.tool = id; save(); showTool() }
  const flip = () => { if (TOOLS[set.tool].solo) return; set[set.tool + '-mode'] = mode() === 'free' ? 'sort' : 'free'; save(); showTool() }
  $('tools').onclick = event => { const b = event.target.closest('[data-tool]'); if (b) pickTool(b.dataset.tool) }
  $('modes').onclick = event => { const b = event.target.closest('[data-mode]'); if (b) { set[set.tool + '-mode'] = b.dataset.mode; save(); showTool() } }
  $('panel').addEventListener('input', event => {
    const id = event.target.id.slice(2)
    if (!(id in START)) return
    set[id] = event.target.type === 'range' ? +event.target.value : event.target.value
    save()
  })
  $('preset').onchange = () => { const p = { ...LOOKS, ...mine }[$('preset').value]; if (p) { Object.assign(set, p); save(); showTool() } $('preset').value = '' }
  $('keep').onclick = () => {
    const name = prompt('Name this preset')?.trim()
    if (!name) return
    const { tool, ...rest } = set
    mine[name] = rest
    try { localStorage.setItem('candy-puller-presets', JSON.stringify(mine)) } catch {}
    presets()
  }
  $('shut').onclick = () => { $('panel').hidden = true; $('open').hidden = false; $('open').focus() }
  $('open').onclick = () => { $('panel').hidden = false; $('open').hidden = true; $('shut').focus() }
  $('reset').onclick = () => { clean = true }
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(set)); $('copy').textContent = 'Copied' } catch { $('copy').textContent = 'Couldn’t copy' }
    setTimeout(() => { $('copy').textContent = 'Copy settings' }, 1500)
  }
  if ($('sample')) { // the sample page is left out of the public copy
    $('sample').onclick = () => {
      const on = $('page').hidden
      $('page').hidden = !on
      $('sample').textContent = on ? 'Hide the sample page' : 'Show a sample page'
      $('sample').setAttribute('aria-pressed', on)
    }
    let added = 0
    $('add').onclick = () => { $('add').textContent = `Added (${++added})` }
  }
  if (innerWidth < 700) $('shut').click() // a phone starts with the candy, not the settings
  addEventListener('keydown', event => {
    if (event.target.closest('input,select,textarea') || event.ctrlKey || event.metaKey || event.altKey) return
    const t = Object.keys(TOOLS)[+event.key - 1]
    if (t) pickTool(t)
    else if (event.key === 'm' || event.key === 'M') flip()
  })

  // ---- Pointer. Positions are in screen heights, measured from the bottom left. Nothing happens on hover: tools act only while pressed. ----
  const spirals = Array.from({ length: 4 }, () => ({ x: 0, y: 0, wind: 0, vis: 0, live: false, free: true }))
  const hand = { x: 0, y: 0, px: 0, py: 0, down: false, inside: false, fresh: true }
  let press = null, clean = false, bake = null, act = null, wound = [] // wound: where lollipops have already been pressed in
  const inPanel = event => !!event.target.closest?.('#panel,#open')
  const at = event => [event.clientX / innerHeight, 1 - event.clientY / innerHeight]
  const begin = () => {
    const tool = set.tool, m = set[tool + '-mode']
    spirals.forEach(s => { if (s.coast) rest(s) })
    if (tool !== 'lollipop' || m === 'sort') wound = []
    act = { tool, mode: m, x0: hand.x, y0: hand.y, t: 0, lead: [hand.x, hand.y], pal: null, needPal: m === 'sort', slot: null }
  }
  const end = () => { if (act?.slot) leave(act.slot); act = null }
  // Let go, a free lollipop eases to a stop; then its winding is pressed in for good.
  const leave = s => { if (s.free && s.wind > .05) s.coast = true; else s.live = false }
  const rest = s => { s.live = s.coast = false; bake = { ...s }; wound.push({ x: s.x, y: s.y, wind: s.wind }) }
  addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button || inPanel(event)) return
    // On a button, a plain click stays a click; only dragging from it works the candy behind it.
    press = { x: event.clientX, y: event.clientY, moved: false, onControl: !!event.target.closest('button,a,input,select,textarea') }
    ;[hand.x, hand.y] = at(event)
    hand.fresh = true // a press starts here, not wherever the pointer was last seen
    hand.down = hand.inside = true
    if (!press.onControl) begin()
  })
  addEventListener('pointermove', event => {
    if (!event.isPrimary) return
    if (inPanel(event) && !hand.down) { hand.inside = false; return }
    ;[hand.x, hand.y] = at(event)
    if (!hand.inside) hand.fresh = true
    hand.inside = true
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press.moved = true
    if (hand.down && !act && press?.moved) begin()
  })
  const lift = event => {
    if (!event.isPrimary) return
    hand.down = false
    end()
    if (event.pointerType !== 'mouse') hand.inside = false
    if (press) setTimeout(() => { press = null }, 0) // after the click that follows
  }
  addEventListener('pointerup', lift)
  addEventListener('pointercancel', event => { lift(event); press = null })
  document.documentElement.addEventListener('pointerleave', () => { if (!hand.down) hand.inside = false })
  addEventListener('blur', () => { hand.down = hand.inside = false; end(); press = null })
  addEventListener('dragstart', event => event.preventDefault())
  addEventListener('click', event => { if (press?.moved) { event.preventDefault(); event.stopImmediatePropagation() } }, true)
  // Scroll turns the tool; Shift+scroll sizes it.
  addEventListener('wheel', event => {
    if (inPanel(event)) return
    event.preventDefault()
    const t = TOOLS[set.tool], way = Math.sign(event.deltaY || event.deltaX)
    if (t.angle && !event.shiftKey) { const [id, max] = t.angle; set[id] = ((set[id] + way * 5) % max + max) % max }
    else set[t.size] = Math.min(100, Math.max(0, set[t.size] - way * 4))
    save(); show()
  }, { passive: false })
  const brush = t => ({ pull: .05 + set.reach / 100 * .22, brush: .01 + set['brush-size'] / 100 * .2, lollipop: .12 + set.size / 100 * .40, stripes: .04 + set['stripe-size'] / 100 * .3,
    rings: .06 + set['ring-size'] / 100 * .45, grid: .04 + set['grid-size'] / 100 * .3, hex: .04 + set['hex-size'] / 100 * .3 })[t]
  const turn = t => TOOLS[t].angle ? set[TOOLS[t].angle[0]] * Math.PI / 180 : 0

  // ---- Shaders ----
  const VERT = `#version 300 es
  out vec2 v; void main(){ v = vec2(gl_VertexID==1?2.:0., gl_VertexID==2?2.:0.); gl_Position = vec4(v*2.-1.,0.,1.); }`
  const HEAD = `#version 300 es
  precision highp float; precision highp sampler2D;
  in vec2 v; out vec4 o; uniform float A, T; uniform sampler2D S;
  vec4 cubic(sampler2D t, vec2 uv){ // sharp (Catmull-Rom) reading, held between the four nearest values so it never overshoots
    vec2 n = vec2(textureSize(t,0)), p = uv*n-.5, i = floor(p), f = p-i;
    vec2 w0 = f*(-.5+f*(1.-.5*f)), w1 = 1.+f*f*(-2.5+1.5*f), w2 = f*(.5+f*(2.-1.5*f)), w3 = f*f*(-.5+.5*f);
    vec2 w12 = w1+w2, a = (i-.5)/n, b = (i+.5+w2/w12)/n, c = (i+2.5)/n;
    vec4 r = (texture(t,vec2(a.x,a.y))*w0.x + texture(t,vec2(b.x,a.y))*w12.x + texture(t,vec2(c.x,a.y))*w3.x)*w0.y
           + (texture(t,vec2(a.x,b.y))*w0.x + texture(t,vec2(b.x,b.y))*w12.x + texture(t,vec2(c.x,b.y))*w3.x)*w12.y
           + (texture(t,vec2(a.x,c.y))*w0.x + texture(t,vec2(b.x,c.y))*w12.x + texture(t,vec2(c.x,c.y))*w3.x)*w3.y;
    ivec2 k = ivec2(i), hi = ivec2(n)-1;
    vec4 q0 = texelFetch(t,clamp(k,ivec2(0),hi),0), q1 = texelFetch(t,clamp(k+ivec2(1,0),ivec2(0),hi),0),
         q2 = texelFetch(t,clamp(k+ivec2(0,1),ivec2(0),hi),0), q3 = texelFetch(t,clamp(k+ivec2(1,1),ivec2(0),hi),0);
    return clamp(r, min(min(q0,q1),min(q2,q3)), max(max(q0,q1),max(q2,q3)));
  }
  // Where the candy at uv came from. Smooth candy is read sharply. Across a hard edge between pressed-in colors it is read
  // plainly (bilinear): the sharp reading clamps x and y separately, which can land on a third color and grow into "sand",
  // while a plain mix of two colors' home spots always stays on the line between them, inside one of those two colors.
  vec2 carry(sampler2D t, vec2 uv){
    vec2 n = vec2(textureSize(t,0)), p = uv*n-.5, i = floor(p), f = p-i, sc = vec2(A,1.)/n;
    ivec2 k = ivec2(i), hi = ivec2(n)-1;
    ivec2 k0 = clamp(k,ivec2(0),hi), k1 = clamp(k+ivec2(1,0),ivec2(0),hi), k2 = clamp(k+ivec2(0,1),ivec2(0),hi), k3 = clamp(k+ivec2(1,1),ivec2(0),hi);
    vec2 d0 = texelFetch(t,k0,0).xy, d1 = texelFetch(t,k1,0).xy, d2 = texelFetch(t,k2,0).xy, d3 = texelFetch(t,k3,0).xy;
    vec2 m0 = d0+(vec2(k0)+.5)*sc, m1 = d1+(vec2(k1)+.5)*sc, m2 = d2+(vec2(k2)+.5)*sc, m3 = d3+(vec2(k3)+.5)*sc;
    vec2 spread = max(max(m0,m1),max(m2,m3)) - min(min(m0,m1),min(m2,m3));
    if(max(spread.x, spread.y) < .04) return cubic(t,uv).xy;
    return texture(t,uv).xy;
  }
  // How far round a lollipop is turned, from 0 at its rim to 1 at its middle. The turn grows evenly in between, so every
  // layer of the spiral is equally thick, and eases at both ends: a solid core, and a rim that meets still candy softly.
  float wound(float u){
    float y = 1.-min(u,1.); const float w = .22;
    return (y < w ? y*y/(2.*w) : y > 1.-w ? 1.-w-(1.-y)*(1.-y)/(2.*w) : y-w*.5)/(1.-w);
  }
  // A lollipop: turned most at its middle, not at all at its rim, and drawing the colors near the rim inward.
  vec2 warp(vec2 x, vec4 W, float R){
    vec2 p = x-W.xy; float u = length(p)/R; if(u >= 1. || u < 1e-5) return x;
    float a = atan(p.y,p.x) + W.z*wound(u);
    return W.xy + vec2(cos(a),sin(a))*(u + W.w*u*(1.-u)*(1.-u))*R;
  }
  `
  const FLOW = HEAD + `
  uniform vec2 P, U, tx, Fo; uniform float visc, R, K, dt, damp, relax; uniform vec4 Fv, Fp;
  void main(){
    vec2 x = vec2(v.x*A, v.y);
    vec2 from = x - texture(S,v).zw*dt;
    vec2 f = from/vec2(A,1.);
    // Where each color came from is read sharply, so thin pulled strands keep their edges instead of melting away.
    vec4 s = vec4(carry(S,f), texture(S,f).zw), here = texelFetch(S, ivec2(gl_FragCoord.xy), 0);
    // Candy at rest is copied exactly, with no arithmetic at all. The texture keeps few digits and rounds down, so even adding
    // and taking away the same number lost a little every frame on some rows, until the color there crept into the next one: streaks.
    bool still = here.z == 0. && here.w == 0.;
    vec4 near = (texture(S,f+vec2(tx.x,0))+texture(S,f-vec2(tx.x,0))+texture(S,f+vec2(0,tx.y))+texture(S,f-vec2(0,tx.y)))*.25;
    s.zw = mix(s.zw, near.zw, visc); // only the movement is shared, never the color
    vec2 D = (still ? here.xy : s.xy + (from - x))*relax, V = s.zw*damp;
    // Pull: the push curls round at its sides, as a spoon through syrup does.
    vec2 r = x-P; float g = exp(-dot(r,r)/(R*R)), c = U.x*r.y-U.y*r.x;
    V += (U*g + 2.*c*g/(R*R)*vec2(-r.y,r.x) - V*g)*K;
    // Free stripes comb the candy, neighboring bands sliding opposite ways; free rings turn each ring against the next.
    if(Fv.w > .5){
      vec2 q = x-Fv.xy; float ql = length(q), in_ = smoothstep(Fv.z, Fv.z*.75, ql); vec2 to;
      if(Fv.w < 1.5){ vec2 d = vec2(cos(Fp.x), sin(Fp.x)); to = d*Fp.z*sin(3.1416*dot(x-Fo, vec2(-d.y,d.x))/Fp.y); }
      else to = vec2(-q.y,q.x)/max(ql,1e-4)*Fp.z*sin(3.1416*ql/Fp.y);
      V = mix(V, to, in_*Fp.w);
    }
    float l = length(V); if(l>2.5) V *= 2.5/l;
    if(l<.003) V = vec2(0); // once it has stopped it stays exactly put, so nothing slowly smears
    o = vec4(D,V);
  }`
  // When a lollipop is left, its winding is pressed into the candy for good.
  const BAKE = HEAD + `
  uniform vec4 W; uniform float sizeL;
  void main(){ vec2 x = vec2(v.x*A, v.y), q = warp(x, W, sizeL);
    if(length(x-W.xy) >= sizeL){ o = texelFetch(S, ivec2(gl_FragCoord.xy), 0); return; }
    o = vec4(carry(S, q/vec2(A,1.)) + q - x, texture(S,v).zw); }`
  const COLOR = HEAD + `
  uniform vec3 cy, cr, cb, cw; uniform float wobble, stripes, blend, strength, cloud, sizeL, soft, depth, rings; uniform vec4 W, G[4];
  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s/.9375; }
  // Where two colors meet they don't blend: they lie in stripes, thick on each color's own side and thin on the other.
  // d is the distance across the seam; the result is how much of the far side's color shows. Edges are one pixel soft,
  // plus whatever Blend asks for.
  float seam(float d, float wave){
    float bl = blend + fwidth(d)*soft;
    float t = clamp(d/bl, -1., 1.);
    float share = .5 + .5*t*(1.+.15*t*t);
    float phase = d*stripes + wave + .5; // the seam sits mid-stripe, so with no stripes it is a clean edge
    float wr = .5*(fwidth(phase) + fwidth(share))*(1. + soft*.5) + 1e-4, w = min(wr, .45);
    float f = fract(phase);
    float c = clamp(smoothstep(1.-share-w, 1.-share+w, f) - smoothstep(1.-w, 1.+w, f) + 1. - smoothstep(-w, w, f), 0., 1.);
    c = mix(c, clamp(share,0.,1.), smoothstep(.25, .6, wr)); // stripes finer than a pixel just average out
    return share <= 0. ? 0. : share >= 1. ? 1. : c;
  }
  vec2 fold(vec2 m){ return vec2(A,1.)*abs(mod(m/vec2(A,1.)+1.,2.)-1.); } // past an edge, the colors fold back like a mirror
  // Four quarters: yellow top left, red top right, blue bottom right, white bottom left.
  vec3 quarters(vec2 m, vec2 wob, float wave, inout float rt, float k){
    vec2 w = fold(m) + wob;
    float right = seam(w.x - A*.5, wave), top = seam(w.y - .5, wave*.8+1.7);
    rt += (right+top)*k;
    return mix(mix(cw, cb, right), mix(cy, cr, right), top)*k;
  }
  void main(){
    vec2 x = vec2(v.x*A, v.y);
    vec2 xs = W.z > 0. ? warp(x, W, sizeL) : x; // a lollipop winding up shows the colors it has wound round
    // Each of the four nearest field points says where its candy came from, and is worked out as a color on its own;
    // then the colors are mixed. Mixing the places instead could land on a third color in between, which never happens in candy.
    vec2 n = vec2(textureSize(S,0)), p = xs/vec2(A,1.)*n-.5, i = floor(p), f = p-i;
    ivec2 k = ivec2(i), hi = ivec2(n)-1;
    vec2 d0 = texelFetch(S,clamp(k,ivec2(0),hi),0).xy, d1 = texelFetch(S,clamp(k+ivec2(1,0),ivec2(0),hi),0).xy,
         d2 = texelFetch(S,clamp(k+ivec2(0,1),ivec2(0),hi),0).xy, d3 = texelFetch(S,clamp(k+ivec2(1,1),ivec2(0),hi),0).xy;
    vec2 Dm = mix(mix(d0,d1,f.x), mix(d2,d3,f.x), f.y), lo = min(min(d0,d1),min(d2,d3)), hi2 = max(max(d0,d1),max(d2,d3));
    if(max(hi2.x-lo.x, hi2.y-lo.y) > .04) Dm = f.y < .5 ? (f.x < .5 ? d0 : d1) : (f.x < .5 ? d2 : d3); // across a hard edge, the surface belongs to one side
    vec2 m = fold(xs+Dm);
    vec2 q = vec2(fbm(m*1.1+vec2(0.,T*.5)), fbm(m*1.1+vec2(5.2,1.3-T*.4)))-.5, wob = q*wobble*.5;
    float wave = (fbm((m+wob)*2.2+T*.2)-.5)*wobble*3., rt = 0.;
    vec3 col = quarters(xs+d0, wob, wave, rt, (1.-f.x)*(1.-f.y)) + quarters(xs+d1, wob, wave, rt, f.x*(1.-f.y))
             + quarters(xs+d2, wob, wave, rt, (1.-f.x)*f.y) + quarters(xs+d3, wob, wave, rt, f.x*f.y);
    col = mix(vec3(1), col, .25 + .75*strength);
    // Clouds trapped inside, sitting a little deeper than the color.
    vec2 cp = xs+Dm*.55; float c1 = fbm(cp*1.9+q*1.4+vec2(-T*.3,T*.2));
    col = mix(col, vec3(1), smoothstep(.45,.85,c1)*cloud*.8);
    float h = .5 + .6*(q.x+q.y) + .035*rt + .08*c1;
    // Lollipop strands: a much tighter spiral of grooves than the colors, wound the same way. Only shading, no new colors.
    for(int i=0;i<4;i++){ float vis = G[i].w*depth; if(vis<.003) continue;
      vec2 p = x-G[i].xy; float u = length(p)/sizeL, uc = min(u,1.), e = wound(u);
      float ph = (atan(p.y,p.x) + G[i].z*e)/6.2832 + rings*(1.-uc);
      float f = fract(ph), fw = min(fwidth(ph), fwidth(f));
      float g = abs(f-.5)*2., lw = .3 + 2.*fw;
      float line = smoothstep(1.-lw, 1., g), rope = .5+.5*cos(3.1416*g); // rounded all the way, so the light never tears the colors
      vis *= smoothstep(1., .82, u)*smoothstep(0., .05, u);
      col *= 1. - .16*line*vis;
      h += ((rope-.5)*.07 + .1*(1.-uc*uc))*vis;
    }
    o = vec4(clamp(col,0.,1.), clamp(h,0.,1.));
  }`
  const GLASS = HEAD + `
  uniform vec2 px; uniform float shine, soft;
  float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  void main(){
    vec2 e = px*3.;
    float l=texture(S,v-vec2(e.x,0.)).a, r=texture(S,v+vec2(e.x,0.)).a, d=texture(S,v-vec2(0.,e.y)).a, u=texture(S,v+vec2(0.,e.y)).a;
    vec2 g = vec2(r-l,u-d), bend = abs(vec2(r+l,u+d)-2.*texture(S,v).a);
    g *= 1.-smoothstep(vec2(.35), vec2(.8), bend/(abs(g)+2e-3)); // a hard edge between two candies is a join, not a slope: bending light there frays it
    vec2 b = v - g*vec2(1./A,1.)*.10*shine; // light bends through the uneven surface
    // Blur: three rings of samples, turned against each other so no edge doubles up.
    vec3 col = texture(S,b).rgb*(1.-.82*soft); vec2 f = px*(1.+14.*soft);
    for(int i=0;i<18;i++){ float k=float(i/6)+1., a=float(i)*1.0472+k*.6; col += texture(S,b+vec2(cos(a),sin(a))*f*k*.75).rgb*(.82/18.)*soft; }
    vec3 n = normalize(vec3(-g*5.*shine, 1.));
    float hi = pow(max(dot(n,normalize(vec3(-.35,.55,1.))),0.),26.), flatHi = pow(max(dot(vec3(0,0,1),normalize(vec3(-.35,.55,1.))),0.),26.);
    float sh = dot(n.xy, normalize(vec2(-.5,.8)));
    col += (1.-col)*clamp((hi-flatHi)*1.1,0.,.75)*shine;
    col *= 1. + clamp(sh,-.5,.5)*.22*shine;
    col += (hash(gl_FragCoord.xy+fract(T)*61.)-.5)*.014;
    o = vec4(col,1.);
  }`

  // Sort tools press new candy in: each spot is told to come from deep inside one of the four colors.
  const STAMP = HEAD + `
  uniform vec4 Tp, Tq, Tr, PI, PB; uniform float BI[8], BB[8]; // Tp: middle and radius of the tool, and its kind. Tq: pattern origin, angle, size. Tr: shift, number of colors.
  vec2 home(float i){ return i<.5 ? vec2(A*.25,.75) : i<1.5 ? vec2(A*.75,.75) : i<2.5 ? vec2(A*.75,.25) : vec2(A*.25,.25); }
  float pick(float sc){ float u = mod(sc, Tr.y); return PI[u<PB.x ? 0 : u<PB.y ? 1 : u<PB.z ? 2 : 3]; } // bands, in proportion
  float cyc(float k){ return PI[int(mod(k, Tr.y))]; } // cells: neighbors never match
  vec2 hexcell(vec2 p){ float q = .57735*p.x - .33333*p.y, r = .66667*p.y; vec3 c = vec3(q, r, -q-r), R = floor(c+.5), d = abs(R-c);
    if(d.x > d.y && d.x > d.z) R.x = -R.y-R.z; else if(d.y > d.z) R.y = -R.x-R.z; return R.xy; }
  void main(){
    vec2 x = vec2(v.x*A, v.y); o = texelFetch(S, ivec2(gl_FragCoord.xy), 0); // outside the tool: an exact copy, or it streaks
    if(Tp.w > 7.5){ // a ribbon of solid stripes across the stroke, laid from the last smoothed pointer point (Tq) to this one (Tp)
      // Each stripe is a set distance from the path. A step paints its own stretch and a round front; never behind it, which
      // the last step already painted (its round front also fills the outside of bends).
      vec2 sg = Tp.xy-Tq.xy; float len = length(sg); vec2 d = sg/max(len,1e-6), nr = vec2(-d.y,d.x);
      float along = dot(x-Tq.xy,d); vec2 near = Tq.xy + d*min(along, len); float dist = length(x-near);
      if(along < 0. || dist > Tp.z) return;
      float side = (dot(x-Tq.xy,nr) < 0. ? -1. : 1.)*dist;
      float u = Tr.z > .5 ? clamp((side+Tp.z)/(2.*Tp.z)*Tr.y, 0., Tr.y-1e-4) : mod(side/Tq.w, Tr.y), col = BI[0];
      for(int i=0;i<8;i++){ col = BI[i]; if(float(i) >= Tr.w-1. || u < BB[i]) break; }
      o = vec4(home(col)-x, 0., 0.); return;
    }
    vec2 r = x-Tp.xy; float kind = Tp.w, n = Tr.y;
    if(length(r) > Tp.z) return;
    float c = cos(Tq.z), sn = sin(Tq.z);
    vec2 L = mat2(c,-sn,sn,c)*(x-Tq.xy)/Tq.w; // in the pattern's own turned frame, in cells
    float col;
    if(kind < 1.5) col = pick(L.y);                                     // stripes
    else if(kind < 2.5) col = pick(length(r)/Tq.w - Tr.x);              // rings, moving outward
    else if(kind < 3.5){ vec2 g = floor(L); col = cyc(n > 3.5 ? g.x+2.*g.y : g.x+g.y); }                // squares
    else if(kind < 4.5){ vec2 h = hexcell(L); col = cyc(n > 3.5 ? h.x+2.*h.y : n > 2.5 ? h.x-h.y : h.x); } // hexes
    else if(kind < 5.5){ col = pick((atan(r.y,r.x)+Tr.x*wound(length(r)/Tp.z))/6.2832*n); } // lollipop arms
    else { // free squares and hexes: each cell takes the candy at its own middle
      vec2 h = hexcell(L), cl = kind < 6.5 ? floor(L)+.5 : vec2(1.73205*(h.x+h.y*.5), 1.5*h.y);
      vec2 xc = Tq.xy + mat2(c,sn,-sn,c)*cl*Tq.w;
      o = vec4(carry(S, xc/vec2(A,1.)) + xc - x, 0., 0.); return;
    }
    o = vec4(home(col) - x, 0., 0.);
  }`
  // Sort tools first look at what is under them: which of the four colors, at three widening circles.
  const CLASS = HEAD + `
  uniform vec2 P; uniform float Rb;
  void main(){
    float band = floor(v.y*3.); vec2 uv = vec2(v.x, fract(v.y*3.))*2.-1.;
    if(length(uv) > 1.){ o = vec4(0); return; }
    vec2 x = P + uv*Rb*(band < .5 ? 1.15 : band < 1.5 ? 2.2 : 4.5);
    vec2 m = x + texture(S, x/vec2(A,1.)).xy; m = vec2(A,1.)*abs(mod(m/vec2(A,1.)+1.,2.)-1.);
    bool right = m.x > A*.5, top = m.y > .5;
    o = vec4(top && !right, top && right, !top && right, !top && !right);
  }`


  // ---- WebGL ----
  const canvas = $('glass')
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false })
  const ready = gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  if (!ready) canvas.hidden = true // the soft gradient behind it stays
  else run()

  function run() {
    const program = frag => {
      const p = gl.createProgram()
      for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
        const s = gl.createShader(type)
        gl.shaderSource(s, source); gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s))
        gl.attachShader(p, s)
      }
      gl.linkProgram(p)
      const at = {}
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const name = gl.getActiveUniform(p, i).name; at[name.replace('[0]', '')] = gl.getUniformLocation(p, name) }
      return { p, at }
    }
    const target = (w, h, inside, format, type) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, format, type, null)
      for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
      return { tex, fb, w, h }
    }
    const drop = t => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb) } }
    let flow, color, glass, baker, stamper, sorter, field = [], paint = null, look = null, detail = 1, aspect = 1
    function build() {
      flow = program(FLOW); color = program(COLOR); glass = program(GLASS); baker = program(BAKE); stamper = program(STAMP); sorter = program(CLASS)
      gl.bindVertexArray(gl.createVertexArray())
      look = target(16, 48, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
    }
    function size() {
      const ratio = Math.min(devicePixelRatio || 1, 1.5)
      canvas.width = Math.max(2, Math.round(innerWidth * ratio)); canvas.height = Math.max(2, Math.round(innerHeight * ratio))
      const a = innerWidth / innerHeight
      if (!field.length || Math.abs(a - aspect) > .001) {
        field.forEach(drop)
        const h = a > 1 ? 640 : 960, w = Math.round(h * a)
        field = [0, 1].map(() => target(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT))
      }
      aspect = a
      drop(paint)
      const scale = Math.min(1, 2400 / Math.max(canvas.width, canvas.height)) * detail // full detail; slow computers step down
      paint = target(Math.max(2, Math.round(canvas.width * scale)), Math.max(2, Math.round(canvas.height * scale)), gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
    }
    const use = (prog, to, source, uniforms) => {
      gl.useProgram(prog.p)
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null)
      gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height)
      gl.bindTexture(gl.TEXTURE_2D, source)
      for (const [name, x] of Object.entries({ A: aspect, ...uniforms })) {
        const u = prog.at[name]
        if (!u) continue
        if (typeof x === 'number') gl.uniform1f(u, x)
        else if (x.length === 2) gl.uniform2fv(u, x)
        else if (x.length === 3) gl.uniform3fv(u, x)
        else if (x.length === 8) gl.uniform1fv(u, x)
        else gl.uniform4fv(u, x)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    // Intensity moves a color away from (or toward) gray; brightness toward white or black. 50 leaves it as picked.
    const tone = id => {
      const c = rgb(set[id]), vivid = set[id + '-vivid'] / 50, light = set[id + '-light'] / 50 - 1
      const gray = .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
      return c.map(x => {
        x = Math.min(1, Math.max(0, gray + (x - gray) * vivid))
        return light > 0 ? x + (1 - x) * light : x * (1 + light)
      })
    }
    const ease = (rate, dt) => 1 - Math.exp(-rate * dt)
    let last = 0, clock = 12, slow = 0, frames = 0

    // Sort: count the colors under the tool (widening the look until at least two turn up), and choose bands in rough proportion.
    const seen = new Uint8Array(16 * 48 * 4)
    function palette(x, y, rb) {
      use(sorter, look, field[0].tex, { P: [x, y], Rb: rb })
      gl.readPixels(0, 0, 16, 48, gl.RGBA, gl.UNSIGNED_BYTE, seen)
      const count = [0, 0, 0, 0]
      let have = []
      for (let band = 0; band < 3 && have.length < 2; band++) {
        for (let i = band * 256; i < band * 256 + 256; i++) for (let c = 0; c < 4; c++) if (seen[i * 4 + c] > 127) count[c] += 3 - band
        const total = count.reduce((a, b) => a + b) || 1
        have = [0, 1, 2, 3].filter(c => count[c] > total * .05)
      }
      if (have.length < 2) { const top = count.indexOf(Math.max(...count)); have = [top, (top + 1) % 4] }
      have.sort((a, b) => count[b] - count[a])
      const total = have.reduce((a, c) => a + count[c], 0) || 1
      let w = have.map(c => Math.max(.5, Math.sqrt(count[c] / total * have.length)))
      const sum = w.reduce((a, b) => a + b)
      w = w.map(x => x * have.length / sum)
      const cut = [], idx = []
      for (let i = 0, run = 0; i < 4; i++) { run += w[i] ?? 0; cut.push(i < have.length - 1 ? run : 99); idx.push(have[i] ?? have[0]) }
      return { n: have.length, idx, cut }
    }

    function lollipops(dt) {
      if (act?.tool === 'lollipop') {
        // Dragged on, it leaves this lollipop and starts another.
        if (act.slot && Math.hypot(hand.x - act.slot.x, hand.y - act.slot.y) > .05) { leave(act.slot); if (act.slot.coast) rest(act.slot); act.slot = null }
        if (!act.slot) {
          const s = spirals.reduce((a, b) => (b.vis < a.vis ? b : a))
          Object.assign(s, { x: hand.x, y: hand.y, wind: 0, speed: 0, vis: 0, live: true, coast: false, free: act.mode === 'free' })
          // Candy already wound here gives only a little more, so pressing again doesn't grind it into hair-thin layers.
          s.had = wound.reduce((sum, b) => sum + b.wind * Math.max(0, 1 - Math.hypot(b.x - s.x, b.y - s.y) / brush('lollipop')), 0)
          act.slot = s
          if (act.mode === 'sort') act.needPal = true
        }
      }
      const most = (.35 + set.ctight / 100 * 1.65) * 2 * Math.PI // how far the middle turns, once fully wound
      const pace = most * Math.max(.05, set.swirl / 100) / 1.7 // top speed
      for (const s of spirals) {
        if (s.live) {
          // Heavy candy: slow to get going, then a steady pull that eases off as it tightens.
          const full = s.free ? Math.max(Math.PI * .5, most - s.had) : most
          const aim = s.coast ? 0 : Math.min(pace, Math.max(0, full - s.wind) * 1.8)
          s.speed += (aim - s.speed) * ease(s.coast ? 7 : 3, dt)
          s.wind = Math.min(full, s.wind + s.speed * dt)
          s.pull = 1.2 * Math.min(1, s.wind / most)
          s.vis += (1 - s.vis) * ease(1.6, dt)
          if (s.coast && s.speed < .12) rest(s)
        } else s.vis = Math.max(0, s.vis - dt / 2.5) // the grooves smooth over once it is left
      }
    }

    function stamp(kind, P) {
      const t = act.tool, pal = act.pal || { n: 1, idx: [0, 0, 0, 0], cut: [99, 99, 99, 99] }
      let rad = brush(t), O = [act.x0, act.y0], ang = turn(t), cell = .02, shift = 0
      if (t === 'stripes') cell = .005 + set['stripe-width'] / 100 * .08
      if (t === 'rings') { cell = .006 + set['ring-width'] / 100 * .07; shift = act.t * (.2 + set['ring-speed'] / 100 * 2.5); rad = Math.min(rad, (shift + 1) * cell) }
      if (t === 'grid') cell = .01 + set['grid-cell'] / 100 * .12
      if (t === 'hex') cell = (.01 + set['hex-cell'] / 100 * .12) * .6
      if (t === 'lollipop') { P = [act.slot.x, act.slot.y]; shift = act.slot.wind }
      use(stamper, field[1], field[0].tex, { Tp: [P[0], P[1], rad, kind], Tq: [O[0], O[1], ang, cell], Tr: [shift, pal.n, 0, 0], PI: pal.idx, PB: pal.cut })
      field.reverse()
    }

    function ribbon(a, b) {
      const brushy = act.tool === 'brush'
      let idx, cut, n, total
      if (brushy) { const st = set['brush-stops']; let run = 0; idx = st.map(x => x[0]); cut = st.map(x => (run += x[1])); total = run; n = st.length }
      else { if (!act.pal) return; n = act.pal.n; idx = act.pal.idx.slice(0, n); cut = act.pal.cut.slice(0, n); total = n }
      const pad = (list, fill) => [...list, ...Array(8).fill(fill)].slice(0, 8)
      use(stamper, field[1], field[0].tex, { Tp: [b[0], b[1], brush(act.tool), 8], Tq: [a[0], a[1], 0, .006 + set['pull-strand'] / 100 * .05], Tr: [0, total, brushy ? 1 : 0, n], BI: pad(idx, idx[0]), BB: pad(cut, 99) })
      field.reverse()
    }

    const ring = $('brush')
    function cursor() {
      ring.hidden = !hand.inside || still.matches && false
      if (ring.hidden) return
      const r = brush(set.tool) * innerHeight
      ring.style.width = ring.style.height = 2 * r + 'px'
      ring.style.transform = `translate(${hand.x * innerHeight - r}px,${(1 - hand.y) * innerHeight - r}px) rotate(${-turn(set.tool) * 180 / Math.PI}deg)`
      ring.className = (TOOLS[set.tool].angle ? 'turns ' : '') + (hand.down ? 'down' : '')
    }

    function frame(now) {
      requestAnimationFrame(frame)
      if (gl.isContextLost()) return
      const gap = (now - last) / 1000, dt = Math.min(.04, Math.max(.001, gap))
      last = now
      // Weak computers get a coarser picture instead of a jerky one.
      if (gap < .3) { slow += gap; if (++frames === 90) { if (slow / 90 > .026 && detail > .5) { detail *= .75; size() } slow = frames = 0 } }
      if (clean) {
        clean = false; bake = null; wound = []
        for (const t of field) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clear(gl.COLOR_BUFFER_BIT) }
        spirals.forEach(s => { s.vis = s.wind = 0; s.live = s.coast = false })
        if (act) { act.slot = null; act.needPal = act.mode === 'sort' }
      }
      if (!still.matches) clock += dt * set.drift / 100 * .22
      if (hand.fresh) { hand.px = hand.x; hand.py = hand.y; hand.fresh = false }
      const dx = hand.x - hand.px, dy = hand.y - hand.py, far = Math.hypot(dx, dy)
      const tool = act?.tool, sort = act?.mode === 'sort', rb = act ? brush(tool) : .1
      if (act) act.t += dt
      lollipops(dt)
      if (act?.needPal) { act.pal = palette(hand.x, hand.y, rb); act.needPal = false }
      const hold = set.settle >= 100 ? 1e9 : .6 * 40 ** (set.settle / 100) // seconds for a pulled shape to relax
      const thick = set.thick / 100 // runny candy glides on after a pull; thick candy stops, and moves as one piece
      const pulling = tool === 'pull' && !sort, grip = 4 + 30 * set.drag / 100, reach = brush('pull')
      const twist = act && !sort && (tool === 'stripes' || tool === 'rings') ? (tool === 'stripes' ? 1 : 2) : 0
      const width = tool === 'stripes' ? .005 + set['stripe-width'] / 100 * .08 : .006 + set['ring-width'] / 100 * .07
      const amp = .05 + (tool === 'stripes' ? set['stripe-comb'] : set['ring-twist']) / 100 * .6
      const kind = !act ? 0 : sort ? { stripes: 1, rings: 2, grid: 3, hex: 4, lollipop: 0 }[tool] : { grid: 6, hex: 7 }[tool] || 0
      const steps = Math.min(12, Math.max(1, Math.ceil(far / (rb * .3))))
      for (let i = 1; i <= steps; i++) {
        const part = dt / steps, P = [hand.px + dx * i / steps, hand.py + dy * i / steps]
        use(flow, field[1], field[0].tex, {
          P, U: [dx / dt, dy / dt], R: reach, K: pulling && far > 0 ? 1 - Math.exp(-grip * dt / steps * Math.min(1, far / (dt * .05))) : 0,
          dt: part, tx: [1 / field[0].w, 1 / field[0].h], visc: Math.min(1, (10 + 160 * thick) * part), damp: Math.exp(-part * (1.5 + 16 * thick)), relax: Math.exp(-part / hold),
          Fv: twist ? [P[0], P[1], rb, twist] : [0, 0, 0, 0], Fo: act ? [act.x0, act.y0] : [0, 0], Fp: twist ? [turn(tool), width, amp, 1 - Math.exp(-12 * part)] : [0, 1, 0, 0],
        })
        field.reverse()
        if (kind) stamp(kind, P)
      }
      if (tool === 'lollipop' && sort && act.slot && act.pal) stamp(5, [act.slot.x, act.slot.y])
      // Ribbons follow a smoothed copy of the pointer, and only take a step once it has gone a little way, so their angle is steady.
      if (act && (tool === 'brush' || tool === 'pull' && sort)) {
        const [ax, ay] = act.lead, k = ease(28, dt), bx = ax + (hand.x - ax) * k, by = ay + (hand.y - ay) * k
        if (Math.hypot(bx - ax, by - ay) > 2e-4) { ribbon([ax, ay], [bx, by]); act.lead = [bx, by] }
      }
      hand.px = hand.x; hand.py = hand.y
      const sizeL = brush('lollipop')
      if (bake) { use(baker, field[1], field[0].tex, { W: [bake.x, bake.y, bake.wind, bake.pull], sizeL }); field.reverse(); bake = null }
      const live = spirals.find(s => s.live && s.free && s.wind > 0)
      use(color, paint, field[0].tex, {
        T: clock, cy: tone('yellow'), cr: tone('red'), cb: tone('blue'), cw: tone('white'), cloud: set.cloud / 100,
        stripes: set.stripes / 100 * 76, blend: .004 + set.blend / 100 * .3, wobble: set.wobble / 100, strength: set.strength / 100, sizeL,
        W: live ? [live.x, live.y, live.wind, live.pull] : [0, 0, 0, 0], G: spirals.flatMap(s => [s.x, s.y, s.wind, s.vis]),
        depth: set.depth / 100, rings: 2 + set.dtight / 100 * 22, soft: (set.mix / 100) ** 2 * 40,
      })
      use(glass, null, paint.tex, { T: clock, px: [1 / paint.w, 1 / paint.h], shine: set.shine / 50, soft: set.blur / 100 })
      cursor()
    }
    build(); size()
    addEventListener('resize', size)
    canvas.addEventListener('webglcontextlost', event => event.preventDefault())
    canvas.addEventListener('webglcontextrestored', () => { field = []; paint = null; build(); size() })
    requestAnimationFrame(now => { last = now; frame(now) })
  }
}
