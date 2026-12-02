import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;
// Lower half of the iris: left end is closed, bottom is half-open, right is open.
export function irisArcValue(point, arc) {
  const angle = Math.atan2((point.z - arc.z) / arc.rz, (point.x - arc.x) / arc.rx);
  if (point.z > arc.z) return point.x < arc.x ? 0 : 1;
  return clamp(((angle < 0 ? angle + 2 * Math.PI : angle) - Math.PI) / Math.PI, 0, 1);
}
export function irisArcPoint(t, arc) {
  const angle = Math.PI * (1 + clamp(t, 0, 1));
  return {x: arc.x + arc.rx * Math.cos(angle), z: arc.z + arc.rz * Math.sin(angle)};
}

/** Face-local physical controls. All meshes and materials belong to this component. */
export function createRefsFaceOperations(parent, options, metrics, contrast, irisState) {
  const root = new THREE.Group(); root.name = 'refs.physical-operations'; parent.add(root);
  const arrowUrl = new URL('./assets/fancy-arrow-button.svg', import.meta.url).href;
  let arrowFace;
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const arrowTexture = new THREE.TextureLoader().load(arrowUrl, () => {
    if (arrowFace) arrowFace.needsUpdate = true;
    resolveReady();
  }, undefined, error => {
    console.error('[refs] curled arrow SVG failed to load', arrowUrl, error);
    resolveReady();
  });
  arrowTexture.colorSpace = THREE.SRGBColorSpace;
  const metal = new THREE.MeshStandardMaterial({color: '#cbb38c', metalness: .72, roughness: .22,
    emissive: '#9b7945', emissiveIntensity: .04});
  const dark = new THREE.MeshStandardMaterial({color: '#111a22', metalness: .18, roughness: .46});
  const light = new THREE.MeshPhysicalMaterial({color: '#061009', metalness: .03, roughness: .12,
    clearcoat: 1, clearcoatRoughness: .08, emissive: '#43ed73', emissiveIntensity: 0});
  const rail = new THREE.MeshStandardMaterial({color: '#c3aa84', metalness: .42, roughness: .38,
    emissive: '#8a6b3e', emissiveIntensity: .02});
  const blueGem = new THREE.MeshPhysicalMaterial({color: '#187cba', metalness: .2,
    roughness: .24, clearcoat: .52, clearcoatRoughness: .2,
    emissive: '#075083', emissiveIntensity: .08, side: THREE.DoubleSide});
  arrowFace = new THREE.MeshPhysicalMaterial({map: arrowTexture, color: '#ffffff',
    metalness: .2, roughness: .34, clearcoat: .48, clearcoatRoughness: .2,
    emissive: '#258ca8', emissiveIntensity: .28, side: THREE.DoubleSide,
    transparent: true, depthWrite: false, alphaTest: .035});
  const ruby = new THREE.MeshStandardMaterial({color: '#e34b59', metalness: .34,
    roughness: .3, emissive: '#8b2732', emissiveIntensity: .14});
  const blackStoneLeft = new THREE.MeshPhysicalMaterial({color: '#46515e', metalness: .2,
    roughness: .32, clearcoat: .42, clearcoatRoughness: .24, side: THREE.DoubleSide});
  const blackStoneRight = new THREE.MeshPhysicalMaterial({color: '#222b35', metalness: .22,
    roughness: .3, clearcoat: .48, clearcoatRoughness: .24, side: THREE.DoubleSide});
  const sharedMaterials = new Set([metal, dark, light, rail, arrowFace, blueGem,
    ruby, blackStoneLeft, blackStoneRight]);
  const owned = [...sharedMaterials];
  const meshes = [];
  let bulbs = [], arrowHits = [], arc = null, railY = 0, thumbY = 0, crossbar = null,
    depthConnector = null,
    thumbRadius = 0, key = '', selected = -1;
  let state = options, gain = contrast, irisMetrics = irisState;
  const glowCanvas = document.createElement('canvas'); glowCanvas.width = glowCanvas.height = 64;
  const context = glowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,.85)');
  gradient.addColorStop(.25, 'rgba(255,255,255,.34)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  const glowMaterial = new THREE.SpriteMaterial({map: glowTexture, color: state.plateLightColor,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false});
  const glow = new THREE.Sprite(glowMaterial); glow.name = 'refs.plate-light.selected-glow';
  glow.scale.set(.06, .06, 1); root.add(glow);
  function add(geometry, material, name, x, y, z, tag, parent = root) {
    geometry.name = name;
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name;
    mesh.position.set(x, y, z); if (tag) mesh.userData.refsOperation = tag;
    parent.add(mesh); meshes.push(mesh); return mesh;
  }
  function clear() {
    for (const mesh of meshes.splice(0)) {
      mesh.removeFromParent(); mesh.geometry.dispose();
      if (!sharedMaterials.has(mesh.material)) {
        mesh.material.dispose(); owned.splice(owned.indexOf(mesh.material), 1);
      }
    }
    bulbs = []; arrowHits = []; crossbar = depthConnector = null;
    root.userData.thumb?.removeFromParent();
    root.userData.thumb = null;
  }
  function build() {
    clear();
    const portrait = metrics.faceFrames.portrait, iris = metrics.faceFrames.aperture;
    const front = metrics.frontY;
    const prx = portrait.width / 2, prz = portrait.height / 2;
    const arx = iris.width / 2, arz = iris.height / 2;
    const doorRadius = irisMetrics.scale * irisMetrics.lipOuterRadius;
    const band = Math.max(.001, Math.min(arx, arz) - doorRadius);
    arc = metrics.irisSliderArc ? {...metrics.irisSliderArc} :
      {x: iris.x, z: iris.z, rx: (arx + doorRadius) / 2,
        rz: (arz + doorRadius) / 2, band};
    const gripBand = arc.band ?? band;
    const gripBevel = Math.min(.001, gripBand * .05);
    const wallRise = irisMetrics.scale * 12;
    root.userData.arc = {...arc};
    // The cabinet front cap owns the slot plane; its backing is just behind
    // the rear wall and closes the cut without moving with the iris.
    railY = arc.frontY ?? front + .0005;
    const curve = new THREE.CatmullRomCurve3(Array.from({length: 25}, (_, i) => {
      const p = irisArcPoint(i / 24, arc);
      return new THREE.Vector3(p.x, railY, p.z);
    }));
    // The control runs in a shallow, dark cut. Its near wall catches a quick
    // shadow while the recessed backing keeps the slit legible over the wood.
    const grooveWidth = arc.halfWidth ? arc.halfWidth * 2 :
      Math.min(.008, Math.max(.0045, band * .2));
    const grooveY = railY;
    const backingOffset = Number.isFinite(arc.backY) ? arc.backY + .0001 - railY : .002;
    add(new THREE.TubeGeometry(curve, 96, grooveWidth * .43, 8, false), dark,
      'refs.iris-slider.recess-shadow', 0, -.0003, 0, {kind: 'slider'});
    add(new THREE.TubeGeometry(curve, 96, grooveWidth * .3, 8, false), rail,
      'refs.iris-slider.close-backing', 0, backingOffset, 0, {kind: 'slider'});
    const wallOffset = arc.halfWidth ?? grooveWidth;
    const outerWall = new THREE.CatmullRomCurve3(Array.from({length: 25}, (_, i) => {
      const p = irisArcPoint(i / 24, {...arc, rx: arc.rx + wallOffset, rz: arc.rz + wallOffset});
      return new THREE.Vector3(p.x, grooveY - .0003, p.z);
    }));
    add(new THREE.TubeGeometry(outerWall, 96, .0013, 6, false), metal,
      'refs.iris-slider.outer-cut-wall', 0, 0, 0, {kind: 'slider'});
    railY = grooveY;
    const lightRx = prx + .019, lightRz = prz + .019;
    const gap = Math.min(lightRx, lightRz) * 2.16 / Math.max(1, state.plateCount - 1);
    const bulbRadius = Math.min(.009, gap * .31);
    const bulbY = front - .022;
    for (let i = 0; i < state.plateCount; i++) {
      const theta = (208 + 124 * (state.plateCount === 1 ? .5 : i / (state.plateCount - 1))) * DEG;
      const x = portrait.x + lightRx * Math.cos(theta);
      const z = portrait.z + lightRz * Math.sin(theta);
      add(new THREE.CylinderGeometry(bulbRadius * 1.28, bulbRadius * 1.28, .0035, 12), metal,
        `refs.plate-light.${i}.bezel`, x, bulbY + .002, z);
      const lens = add(new THREE.SphereGeometry(bulbRadius, 12, 8), light,
        `refs.plate-light.${i}.lens`, x, bulbY - .002, z, {kind: 'plate', index: i});
      lens.scale.y = .55; bulbs.push(lens);
    }
    // Keep each enlarged control tangent to the portrait's outer edge so the
    // growth moves outward instead of crowding the aperture or the portrait.
    const arrowRadius = Math.min(.082, Math.min(prx, prz) * .70);
    const buttonRadius = arrowRadius * .88;
    const arrowX = prx + buttonRadius + .012;
    const arrowZ = (portrait.z - prz + iris.z + arz) / 2;
    for (const side of [-1, 1]) {
      const x = portrait.x + side * arrowX, z = arrowZ;
      const tag = {kind: 'arrow', side};
      const buttonY = front + .002;
      const buttonX = portrait.x + side * arrowX;
      add(new THREE.CylinderGeometry(buttonRadius, buttonRadius * .96, .003, 40), dark,
        `refs.plate-arrow.${side}.recessed-button`, buttonX, buttonY, z, tag);
      const bezel = add(new THREE.TorusGeometry(buttonRadius * .98, .0013, 6, 40), metal,
        `refs.plate-arrow.${side}.flush-bezel`, buttonX, front + .001, z, tag);
      bezel.rotation.x = Math.PI / 2;
      // Use the supplied curled blue SVG, normalized to its off-canvas path
      // bounds in fancy-arrow-button.svg; keep its aspect ratio within the hole.
      const pointer = add(new THREE.PlaneGeometry(1, 1), arrowFace,
        `refs.plate-arrow.${side}.fancy-metal`, buttonX, front - .0004, z, tag);
      pointer.rotation.x = Math.PI / 2;
      // Preserve the source SVG's 260:210 aspect ratio and leave a rim of the
      // button visible around the whole curled silhouette.
      pointer.scale.set(side * buttonRadius * 1.8, buttonRadius * 1.454, 1);
      const gemY = front - .0003;
      for (const [index, sign] of [-1, 1].entries()) {
        const gx = buttonX - side * buttonRadius * .55, gz = z + sign * buttonRadius * .17;
        add(new THREE.CylinderGeometry(buttonRadius * .075, buttonRadius * .075,
          .001, 20), dark, `refs.plate-arrow.${side}.gem-seat.${index}`, gx,
        front + .0007, gz, tag);
        const gem = add(new THREE.SphereGeometry(buttonRadius * .062, 16, 12), blueGem,
          `refs.plate-arrow.${side}.blue-gem.${index}`, gx, gemY, gz, tag);
        gem.scale.y = .52;
      }
      arrowHits.push({side, x, z, radius: arrowRadius});
    }
    // Restore the 2:1 diamond and enlarge both axes. Keep it bounded by the
    // cutout band, the angled return's rise, and the arc's local footprint.
    thumbRadius = Math.min(.075, Math.max(.055, gripBand * 1.8),
      wallRise * 1.75, Math.min(arc.rx, arc.rz) * .32);
    // The angled dark return is at collarY - 12 * iris scale. Seat the frame's
    // back face on that surface so its full depth projects clear of the wall.
    thumbY = railY - wallRise - .0015 - gripBevel;
    const thumb = new THREE.Group(); thumb.name = 'refs.iris-slider.thumb';
    thumb.userData.refsOperation = {kind: 'slider'}; root.add(thumb);
    const length = thumbRadius * .96, half = thumbRadius * .48;
    const frameShape = new THREE.Shape();
    frameShape.moveTo(-length, 0); frameShape.lineTo(0, half);
    frameShape.lineTo(length, 0); frameShape.lineTo(0, -half); frameShape.closePath();
    const frameInset = new THREE.Path();
    frameInset.moveTo(-length * .78, 0); frameInset.lineTo(0, half * .78);
    frameInset.lineTo(length * .78, 0); frameInset.lineTo(0, -half * .78); frameInset.closePath();
    frameShape.holes.push(frameInset);
    const frame = add(new THREE.ExtrudeGeometry(frameShape, {depth: .004,
      bevelEnabled: true, bevelSegments: 2, steps: 1,
      bevelSize: gripBevel, bevelThickness: gripBevel}),
    blackStoneLeft, 'refs.iris-slider.thumb.black-frame', 0, .0015, 0,
    {kind: 'slider'}, thumb);
    frame.rotation.x = Math.PI / 2;
    const rubyInset = new THREE.Shape();
    rubyInset.moveTo(-length * .73, 0); rubyInset.lineTo(0, half * .73);
    rubyInset.lineTo(length * .73, 0); rubyInset.lineTo(0, -half * .73); rubyInset.closePath();
    const rubyPanel = add(new THREE.ExtrudeGeometry(rubyInset, {depth: .002,
      bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .0007, bevelThickness: .0005}),
    ruby, 'refs.iris-slider.thumb.ruby-interior', 0, .0005, 0, {kind: 'slider'}, thumb);
    rubyPanel.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(.0032, .004, half * 1.72), dark,
      'refs.iris-slider.thumb.black-center-ridge', 0, -.0011, 0,
      {kind: 'slider'}, thumb);
    crossbar = add(new THREE.CylinderGeometry(.0024, .0024, 1, 10), metal,
      'refs.iris-slider.under-slit-control-bar', 0, railY, 0,
      {kind: 'slider'});
    depthConnector = add(new THREE.CylinderGeometry(.0018, .0018, 1, 10), metal,
      'refs.iris-slider.thumb.depth-axis-connector', 0, railY, 0,
      {kind: 'slider'});
    root.userData.thumb = thumb;
    updateAppearance();
  }
  function updateAppearance() {
    const color = new THREE.Color(state.plateLightColor);
    light.emissive.copy(color);
    // The lenses share one material; individual bulbs use per-mesh tint/emission via
    // a small material clone, maintained across selection changes without geometry rebuild.
    for (let i = 0; i < bulbs.length; i++) {
      const lens = bulbs[i];
      if (lens.material === light) { lens.material = light.clone(); owned.push(lens.material); }
      const active = i === state.plateIndex;
      lens.material.color.copy(color).multiplyScalar(active ? .38 : .018);
      lens.material.emissive.copy(color);
      lens.material.emissiveIntensity = active ? .22 + 1.65 * gain / 2.4 : .005 + .012 * gain / 2.4;
      lens.material.needsUpdate = true;
      lens.scale.set(1, active ? .63 : .55, 1);
    }
    metal.emissiveIntensity = .04 + .22 * gain / 2.4;
    rail.emissiveIntensity = .025 + .16 * gain / 2.4;
    const contrastLevel = clamp(gain / 2.4, 0, 1);
    arrowFace.emissiveIntensity = .2 + .12 * contrastLevel;
    blueGem.emissiveIntensity = .02 + .1 * contrastLevel;
    ruby.emissiveIntensity = .1 + .1 * contrastLevel;
    glow.visible = bulbs.length > 0;
    if (glow.visible) {
      glow.position.copy(bulbs[state.plateIndex].position); glow.position.y -= .004;
      glowMaterial.color.copy(color); glowMaterial.opacity = .12 + .68 * gain / 2.4;
    }
    // Keep the control attached to the iris's live eased position. The saved
    // option is the destination; using it here makes the knob teleport when
    // the door begins its animation.
    const sliderValue = clamp(Number(irisMetrics.opening) || 0, 0, 1);
    const point = irisArcPoint(sliderValue, arc);
    const iris = metrics.faceFrames.aperture;
    const angle = Math.PI * (1 + sliderValue);
    const tangentX = -arc.rx * Math.sin(angle), tangentZ = arc.rz * Math.cos(angle);
    root.userData.thumb?.position.set(point.x, thumbY, point.z);
    if (depthConnector) {
      // This pin runs from inside the raised cap through the slot plane and
      // into the arc cut. Its X/Z position follows the same slider point as
      // the radial bar, whose existing inner-ring stop remains unchanged.
      const startY = thumbY + .001;
      const endY = railY + .002;
      depthConnector.position.set(point.x, (startY + endY) / 2, point.z);
      depthConnector.scale.y = endY - startY;
    }
    if (crossbar) {
      const startRadius = Math.hypot(point.x - iris.x, point.z - iris.z);
      const stopRadius = Math.min(startRadius,
        irisMetrics.scale * irisMetrics.lipOuterRadius + Math.min(.003, arc.band * .08));
      const stopFraction = startRadius > 1e-6 ? stopRadius / startRadius : 0;
      const end = {x: iris.x + (point.x - iris.x) * stopFraction,
        z: iris.z + (point.z - iris.z) * stopFraction};
      const start = new THREE.Vector3(point.x, railY, point.z);
      const finish = new THREE.Vector3(end.x, railY, end.z);
      const delta = finish.clone().sub(start);
      crossbar.position.copy(start).add(finish).multiplyScalar(.5);
      crossbar.scale.y = Math.max(delta.length(), .001);
      crossbar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    }
    if (root.userData.thumb)
      root.userData.thumb.rotation.y = Math.atan2(-tangentZ, tangentX);
    selected = state.plateIndex;
  }
  function configure(next, nextMetrics, nextIrisState = irisMetrics) {
    state = next; metrics = nextMetrics; irisMetrics = nextIrisState;
    root.visible = Boolean(next.cabinetEnabled);
    const geometryKey = JSON.stringify([nextMetrics.faceFrames.portrait, nextMetrics.faceFrames.aperture,
      nextMetrics.frontY, nextMetrics.irisSliderArc, next.plateCount,
      irisMetrics.scale, irisMetrics.lipOuterRadius]);
    if (geometryKey !== key) { key = geometryKey; build(); }
    else updateAppearance();
  }
  function update(nextIrisState) {
    if (!nextIrisState || Math.abs((nextIrisState.opening ?? 0) -
        (irisMetrics.opening ?? 0)) < .00001) return;
    irisMetrics = nextIrisState;
    updateAppearance();
  }
  function hit(ray) {
    if (!root.visible || !arc) return null;
    root.updateWorldMatrix(true, true);
    const local = ray.clone().applyMatrix4(root.matrixWorld.clone().invert());
    if (local.direction.y <= .00001) return null;
    const t = (railY - local.origin.y) / local.direction.y;
    if (t <= 0) return null;
    const point = local.at(t, new THREE.Vector3());
    let best = null;
    const thumb = root.userData.thumb;
    const thumbFrontY = thumb ? thumb.position.y - .0025 : railY;
    const thumbT = (thumbFrontY - local.origin.y) / local.direction.y;
    if (thumb && thumbT > 0) {
      const thumbPoint = local.at(thumbT, new THREE.Vector3());
      if (Math.hypot(thumbPoint.x - thumb.position.x, thumbPoint.z - thumb.position.z) <
          thumbRadius * 1.45) {
        best = {kind: 'slider', grip: true, value: state.irisOpening / 100,
          distance: ray.origin.distanceTo(thumbPoint.clone().applyMatrix4(root.matrixWorld))};
      }
    }
    const value = irisArcValue(point, arc), on = irisArcPoint(value, arc);
    const radius = Math.max(.021, .025 / Math.max(.6, state.scale));
    if (!best && Math.hypot(point.x - on.x, point.z - on.z) < radius)
      best = {kind: 'slider', grip: false, value,
        distance: ray.origin.distanceTo(point.clone().applyMatrix4(root.matrixWorld))};
    let nearestBulb = null;
    for (const [i, bulb] of bulbs.entries()) {
      const separation = Math.hypot(point.x - bulb.position.x, point.z - bulb.position.z);
      if (separation < Math.max(.009, bulb.geometry.parameters.radius * 1.45) &&
          (!nearestBulb || separation < nearestBulb.separation))
        nearestBulb = {index: i, separation};
    }
    if (nearestBulb) best = {kind: 'plate', index: nearestBulb.index,
      distance: ray.origin.distanceTo(point.clone().applyMatrix4(root.matrixWorld))};
    for (const arrow of arrowHits) {
      if (Math.hypot(point.x - arrow.x, point.z - arrow.z) < arrow.radius)
        best = {kind: 'arrow', side: arrow.side, distance: ray.origin.distanceTo(point.clone().applyMatrix4(root.matrixWorld))};
    }
    return best;
  }
  configure(options, metrics);
  return {root, hit, update, sliderValue(ray) {
    root.updateWorldMatrix(true, false);
    const local = ray.clone().applyMatrix4(root.matrixWorld.clone().invert());
    if (Math.abs(local.direction.y) < .00001) return state.irisOpening / 100;
    const point = local.at(((root.userData.thumb?.position.y ?? railY) - .0025 - local.origin.y) /
      local.direction.y, new THREE.Vector3());
    return irisArcValue(point, arc);
  }, configure, setContrast(value) {
    gain = clamp(Number.isFinite(value) ? value : .5, 0, 2.4); updateAppearance();
  },
  get arc() { return {...arc}; },
  get selectedPlate() { return selected; },
  ready,
  dispose() { clear(); root.removeFromParent(); glowTexture.dispose(); glowMaterial.dispose(); arrowTexture.dispose();
    for (const material of owned) material.dispose(); }};
}
