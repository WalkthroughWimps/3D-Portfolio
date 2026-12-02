import {getRefsCompartmentContours} from './contours.js';
import {getRefsElementFrames} from './snap-board.js';
import {REFS_DOOR_IDS, REFS_WALLPAPER_GROUPS} from './door-options.js';
import {createPlaqueKeyGeometry} from './key-clue.js';

// Retain the clue artwork and mounting path for later use; omit it for now.
const PLAQUE_KEY_CLUE_ENABLED = false;

const UNIT = 1.25 * 3 / 1536;
const local = (point, options) => ({x: (point.x - 365) * UNIT * options.width,
  z: (405 - point.y) * UNIT * options.height});
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
// Average of clean sRGB background samples at the wallpaper's four corners:
// #D8B87D, #E0BF83, #E2C387 and #D9B583. The solid drum applies the same live
// paper tint in linear color space, without borrowing the floral texture.
const DRUM_INTERIOR_COLOR = '#DCBD80';
const STRIPE_BACKGROUND = DRUM_INTERIOR_COLOR;

const srgbToLinear = value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
const linearToSrgb = value => value <= .0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - .055;
function tintHex(hex, tint) {
  const source = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const channels = [tint.r, tint.g, tint.b].map((factor, index) =>
    Math.max(0, Math.min(255, Math.round(255 * linearToSrgb(srgbToLinear(source[index]) * factor)))));
  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function makeStripeTexture(THREE, id, config, worldSpan, paperTint) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const context = canvas.getContext('2d');
  context.fillStyle = tintHex(STRIPE_BACKGROUND, paperTint);
  context.fillRect(0, 0, canvas.width, canvas.height);
  let state = [...id].reduce((seed, char) => Math.imul(seed ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const basePx = Math.max(1, config.stripeWidth / Math.max(.05, worldSpan) * canvas.width);
  let x = 0;
  while (x < canvas.width) {
    const width = basePx * (config.stripeMinWidthMultiplier + random() *
      (config.stripeMaxWidthMultiplier - config.stripeMinWidthMultiplier));
    context.fillStyle = config.stripeColor; context.fillRect(x, 0, width, canvas.height);
    x += width;
    x += basePx * (config.stripeMinGapMultiplier + random() *
      (config.stripeMaxGapMultiplier - config.stripeMinGapMultiplier));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping; texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}
const geometryKey = (options, metrics) => JSON.stringify([options.width, options.height,
  options.elements, options.outline, options.baySpacing, options.bayWidth, metrics.frontY,
  metrics.rearY, metrics.depth, metrics.faceFrames?.plaque, options.doors && REFS_DOOR_IDS.map(id =>
    [options.doors[id].type, options.doors[id].hinge, options.doors[id].axis,
      options.doors[id].trim, options.doors[id].trimStyle, options.doors[id].trimWidth])]);

function shapeGeometry(THREE, contour, y, inset = 0, uvBounds = null, origin = {x: 0, z: 0}) {
  const cx = contour.reduce((sum, p) => sum + p.x, 0) / contour.length;
  const cz = contour.reduce((sum, p) => sum + p.z, 0) / contour.length;
  const points = contour.map(p => new THREE.Vector2(cx + (p.x - cx) * (1 - inset),
    cz + (p.z - cz) * (1 - inset)));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(p => [p.x, y, p.y]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(p => uvBounds ?
    [(p.x + origin.x - uvBounds.minX) / uvBounds.width,
      (p.y + origin.z - uvBounds.minZ) / uvBounds.height] :
    [(p.x + origin.x) / .5, (p.y + origin.z) / .5]), 2));
  geometry.setIndex(THREE.ShapeUtils.triangulateShape(points, []).flat());
  geometry.computeVertexNormals();
  return geometry;
}
function bandGeometry(THREE, contour, front, back) {
  const vertices = [], uv = [], normals = [], indices = [];
  const segmentNormals = contour.map((a, i) => {
    const b = contour[(i + 1) % contour.length], dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    return {x: -dz / length, z: dx / length};
  });
  const joined = (a, b) => {
    if (a.x * b.x + a.z * b.z < Math.cos(40 * Math.PI / 180)) return b;
    const length = Math.hypot(a.x + b.x, a.z + b.z) || 1;
    return {x: (a.x + b.x) / length, z: (a.z + b.z) / length};
  };
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i], b = contour[(i + 1) % contour.length], j = vertices.length / 3;
    const start = joined(segmentNormals[(i - 1 + contour.length) % contour.length], segmentNormals[i]);
    const end = joined(segmentNormals[(i + 1) % contour.length], segmentNormals[i]);
    vertices.push(a.x, front, a.z, b.x, front, b.z, b.x, back, b.z, a.x, back, a.z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    normals.push(start.x, 0, start.z, end.x, 0, end.z,
      end.x, 0, end.z, start.x, 0, start.z);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices); return geometry;
}

const drumDepth = (metrics, frame, axis) => Math.min(metrics.depth * .96,
  (axis === 'horizontal' ? frame.height : frame.width) * .98);

function cavityShadeGeometry(THREE, radius) {
  const rings = [[.16, .12], [.38, .13], [.62, .095], [.84, .045], [1, 0]];
  const positions = [0, 0, 0], colors = [.28, .2, .1, .12], indices = [];
  const segments = 48;
  for (const [fraction, alpha] of rings) for (let i = 0; i <= segments; i++) {
    const angle = i / segments * Math.PI * 2;
    positions.push(Math.cos(angle) * radius * fraction, Math.sin(angle) * radius * fraction, 0);
    colors.push(.28, .2, .1, alpha);
  }
  for (let i = 0; i < segments; i++) indices.push(0, 1 + i, 2 + i);
  for (let ring = 0; ring < rings.length - 1; ring++) {
    const inner = 1 + ring * (segments + 1), outer = inner + segments + 1;
    for (let i = 0; i < segments; i++) {
      const a = inner + i, b = a + 1, c = outer + i, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

function trimMeshes(THREE, item, contour, y, config, material) {
  if (!config.trim || contour.length < 2) return;
  const radius = config.trimWidth / 2;
  const center = contour.reduce((sum, p) => ({x: sum.x + p.x / contour.length,
    z: sum.z + p.z / contour.length}), {x: 0, z: 0});
  const points = contour.map(p => ({x: center.x + (p.x - center.x) * .91,
    z: center.z + (p.z - center.z) * .91}));
  const lengths = points.map((p, i) => Math.hypot(points[(i + 1) % points.length].x - p.x,
    points[(i + 1) % points.length].z - p.z));
  const perimeter = lengths.reduce((a, b) => a + b, 0);
  const addStroke = (a, b) => {
    const start = new THREE.Vector3(a.x, y, a.z), end = new THREE.Vector3(b.x, y, b.z);
    const delta = end.clone().sub(start), length = delta.length();
    if (length < 1e-6) return;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 6), material);
    mesh.name = `refs.door.${item.id}.trim-stroke`; mesh.userData.refsDoorId = item.id;
    item.motion.add(mesh); item.owned.push(mesh);
    mesh.position.copy(start).add(end).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  };
  const addDot = point => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.5, 8, 6), material);
    mesh.name = `refs.door.${item.id}.trim-dot`; mesh.userData.refsDoorId = item.id;
    item.motion.add(mesh); item.owned.push(mesh);
    mesh.position.set(point.x, y, point.z);
  };
  const atDistance = distance => {
    let remaining = (distance % perimeter + perimeter) % perimeter;
    for (let i = 0; i < points.length; i++) {
      if (remaining <= lengths[i]) {
        const a = points[i], b = points[(i + 1) % points.length], t = remaining / lengths[i];
        return {x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t};
      }
      remaining -= lengths[i];
    }
    return points[0];
  };
  if (config.trimStyle === 'dots') {
    const spacing = Math.max(config.trimWidth * 3.5, .006);
    for (let d = 0; d < perimeter; d += spacing) addDot(atDistance(d));
  } else if (config.trimStyle === 'dashes') {
    const period = Math.max(config.trimWidth * 7, .012);
    for (let d = 0; d < perimeter; d += period)
      addStroke(atDistance(d), atDistance(d + period * .58));
  } else {
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      addStroke(a, b);
      if (config.trimStyle === 'double')
        addStroke({x: center.x + (a.x - center.x) * .94, z: center.z + (a.z - center.z) * .94},
          {x: center.x + (b.x - center.x) * .94, z: center.z + (b.z - center.z) * .94});
      if (config.trimStyle === 'fancy') addDot(a);
    }
  }
}

/** Owns seven small-pocket closures; interior roots survive state changes. */
export function createRefsDoors(THREE, parent, options, metrics, contrast = .5) {
  const root = new THREE.Group(); root.name = 'refs.cupboard-doors'; parent.add(root);
  const wood = new THREE.MeshStandardMaterial({color: options.cabinetFaceColor,
    metalness: .25, roughness: .6, side: THREE.DoubleSide});
  const edge = new THREE.MeshStandardMaterial({color: options.cabinetSideColor,
    metalness: .2, roughness: .67, side: THREE.DoubleSide});
  const trim = new THREE.MeshStandardMaterial({color: options.cabinetTrimColor,
    metalness: .55, roughness: .34, side: THREE.DoubleSide});
  const paper = new THREE.MeshBasicMaterial({color: '#a9a17e', side: THREE.DoubleSide,
    toneMapped: false});
  const paperInner = new THREE.MeshBasicMaterial({color: '#a9a17e', side: THREE.BackSide,
    toneMapped: false});
  const drumInteriorBase = new THREE.Color(DRUM_INTERIOR_COLOR);
  const drumCavityShade = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false});
  const keyInk = new THREE.MeshBasicMaterial({color: '#e4d7ad', transparent: true,
    opacity: .7, depthWrite: false, side: THREE.DoubleSide, toneMapped: false});
  const materials = [wood, edge, trim, paper, paperInner, drumCavityShade, keyInk];
  const doors = new Map(), listeners = new Set(), portalCollectors = new Map();
  const stripeTextures = new Map();
  let current = options, currentMetrics = metrics, lastKey = '', disposed = false;
  let gain = contrast, reduced = false, suspended = false, wallpaper = null, focused = true;
  for (const id of REFS_DOOR_IDS) {
    const anchor = new THREE.Group(); anchor.name = `refs.door.${id}`; root.add(anchor);
    const motion = new THREE.Group(); anchor.add(motion);
    const interiorRoot = new THREE.Group(); interiorRoot.name = `refs.door.${id}.interior`;
    root.add(interiorRoot);
    const interior = new THREE.MeshBasicMaterial({color: options.doors[id].interiorColor,
      side: THREE.BackSide, toneMapped: false});
    const bayBacking = new THREE.MeshBasicMaterial({color: options.doors[id].interiorColor,
      side: THREE.DoubleSide, toneMapped: false});
    const wallpaperBacking = new THREE.MeshBasicMaterial({color: '#a9a17e', side: THREE.DoubleSide,
      toneMapped: false});
    const grip = new THREE.MeshStandardMaterial({color: options.doors[id].gripColor,
      metalness: .45, roughness: .4, side: THREE.DoubleSide});
    materials.push(interior, bayBacking, wallpaperBacking, grip);
    doors.set(id, {id, anchor, motion, interiorRoot, interior, bayBacking, wallpaperBacking, grip,
      owned: [], amount: options.doors[id].open ? 1 : 0,
      contour: [], frame: null, frontY: 0, rearY: 0, portal: null, hit: null});
  }
  function emit(id) {
    const state = getState(id);
    for (const listener of listeners) listener(state);
  }
  function getState(id) {
    const item = doors.get(id); if (!item) return null;
    const config = current.doors[id];
    return {id, openTarget: config.open, openAmount: item.amount,
      moving: Math.abs(item.amount - Number(focused && config.open)) > 1e-4,
      type: config.type, frame: item.frame && {...item.frame}};
  }
  function clear(item) {
    for (const mesh of item.owned) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    item.owned.length = 0; item.hit = null;
  }
  function add(item, parentNode, name, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = `refs.door.${item.id}.${name}`;
    mesh.userData.refsDoorId = item.id; parentNode.add(mesh); item.owned.push(mesh);
    return mesh;
  }
  function configureAppearance() {
    trim.emissiveIntensity = .025 + .23 * gain / 2.4;
    const level = (gain - .08) / 2.32;
    paper.color.setRGB(.38 + .22 * level, .35 + .19 * level,
      .27 + .13 * level);
    for (const item of doors.values()) {
      const rotating = current.doors[item.id].type === 'rotating';
      if (rotating) item.interior.color.copy(drumInteriorBase).multiply(paper.color);
      else item.interior.color.set(current.doors[item.id].interiorColor);
      item.bayBacking.color.copy(item.interior.color);
      item.grip.color.set(current.doors[item.id].gripColor);
      item.grip.emissive.copy(item.grip.color);
      // The notch glows at half the shared, live contrast level.
      item.grip.emissiveIntensity = .5 * level;
    }
    keyInk.opacity = .34 + .58 * level;
    configureWallpaperMaterials();
  }
  function configureWallpaperMaterials() {
    for (const [group, ids] of Object.entries(REFS_WALLPAPER_GROUPS)) {
      const config = current.doors[ids[0]], mode = config.wallpaperType;
      const frame = currentMetrics.faceFrames[ids[0]];
      let span = frame.width;
      if (ids[0] === 'leftBay' && config.type === 'rotating' && config.axis === 'vertical') {
        const radiusDepth = drumDepth(currentMetrics, frame, config.axis) / 2;
        const radius = Math.min(frame.width * .49, radiusDepth * 1.65);
        span = radius * 1.5 * Math.PI;
      }
      const tintKey = [paper.color.r, paper.color.g, paper.color.b].map(value => value.toFixed(5)).join(':');
      const key = mode === 'stripes' ? `${config.stripeWidth}:${config.stripeMinWidthMultiplier}:` +
        `${config.stripeMaxWidthMultiplier}:${config.stripeMinGapMultiplier}:` +
        `${config.stripeMaxGapMultiplier}:${config.stripeColor}:${span}:${tintKey}` : mode;
      let entry = stripeTextures.get(group);
      if (mode === 'stripes' && entry?.key !== key) {
        entry?.texture.dispose();
        entry = {key, texture: makeStripeTexture(THREE, group, config, span, paper.color)};
        stripeTextures.set(group, entry);
      } else if (mode !== 'stripes' && entry) {
        entry.texture.dispose(); stripeTextures.delete(group); entry = null;
      }
      const map = mode === 'stripes' ? entry?.texture : mode === 'floral' ? wallpaper : null;
      for (const id of ids) {
        const item = doors.get(id);
        item.wallpaperBacking.map = map;
        if (mode === 'stripes') item.wallpaperBacking.color.set('#ffffff');
        else if (mode === 'plain') item.wallpaperBacking.color.copy(drumInteriorBase).multiply(paper.color);
        else item.wallpaperBacking.color.copy(paper.color);
        item.wallpaperBacking.needsUpdate = true;
        for (const material of [item.interior, item.bayBacking]) {
          material.map = map;
          if (mode === 'stripes') material.color.set('#ffffff');
          else if (mode === 'plain') material.color.copy(drumInteriorBase).multiply(paper.color);
          else material.color.copy(paper.color);
          material.needsUpdate = true;
        }
      }
    }
  }
  function setCabinetMaterials(sources) {
    if (!sources || disposed) return;
    for (const [target, source] of [[wood, sources.face], [edge, sources.side], [trim, sources.trim]]) {
      target.copy(source); // Maps belong to the cabinet; only these material wrappers are owned here.
      target.side = THREE.DoubleSide;
      target.needsUpdate = true; // Copy can add/remove texture defines as finishes change.
    }
    paperInner.map = paper.map;
    paperInner.needsUpdate = true;
    configureAppearance();
  }
  function makeGeometry() {
    const base = getRefsElementFrames({...current, elements: {}});
    const contours = getRefsCompartmentContours(base, currentMetrics.frames);
    const xs = currentMetrics.contour.map(p => p.x);
    const zs = currentMetrics.contour.map(p => p.z);
    const uvBounds = {minX: Math.min(...xs), minZ: Math.min(...zs),
      width: Math.max(.001, Math.max(...xs) - Math.min(...xs)),
      height: Math.max(.001, Math.max(...zs) - Math.min(...zs))};
    const lowerIds = ['leftArch', 'rightArch', 'plaque'];
    for (const id of REFS_DOOR_IDS) {
      const item = doors.get(id), config = current.doors[id], f = currentMetrics.faceFrames[id];
      clear(item); item.anchor.position.set(0, 0, 0); item.motion.position.set(0, 0, 0);
      item.motion.rotation.set(0, 0, 0);
      item.frame = {...f}; item.contour = contours[id].map(p => local(p, current));
      item.frontY = currentMetrics.frontY - .004;
      item.rearY = currentMetrics.rearY - .009;
      item.interiorRoot.position.set(f.x, currentMetrics.rearY - .012, f.z);
      item.portal = {id, frame: {...f}, contour: item.contour.map(p => ({...p})),
        frontY: item.frontY, rearY: item.rearY, interiorRoot: item.interiorRoot,
        motionRoot: item.motion};
      const crescent = id === 'leftCrescent' || id === 'rightCrescent';
      if ((config.type === 'hinged' && !lowerIds.includes(id)) || (crescent && config.type === 'none')) {
        // A fitted floral panel belongs to the fixed bay, behind the moving
        // leaf. Its exact contour cannot spill into the neighbouring iris.
        const backingContour = item.contour.map(p => ({x: p.x - f.x, z: p.z - f.z}));
        const floralBacking = add(item, item.interiorRoot, 'floral-backing',
          shapeGeometry(THREE, backingContour,
            currentMetrics.rearY - .006 - item.interiorRoot.position.y,
            0, uvBounds, {x: f.x, z: f.z}), item.wallpaperBacking);
        if (config.type === 'none') delete floralBacking.userData.refsDoorId;
      }
      if (config.type === 'none') continue;
      let pivotX = f.x, pivotZ = f.z, pivotY = item.frontY;
      if (config.type === 'hinged') {
        if (config.hinge === 'left') pivotX -= f.width / 2;
        if (config.hinge === 'right') pivotX += f.width / 2;
        if (config.hinge === 'top') pivotZ += f.height / 2;
        if (config.hinge === 'bottom') pivotZ -= f.height / 2;
      } else pivotY = item.frontY + drumDepth(currentMetrics, f, config.axis) / 2 - .001;
      item.anchor.position.set(pivotX, pivotY, pivotZ);
      const relative = item.contour.map(p => ({x: p.x - pivotX, z: p.z - pivotZ}));
      const faceY = item.frontY - pivotY;
      if (config.type === 'rotating') {
        // The curved shell keeps its wood finish outside and a plain yellow
        // interior as it turns around the fixed center of its own bay.
        const radiusDepth = drumDepth(currentMetrics, f, config.axis) / 2;
        // The vertical drums use an elliptical cross section: their face spans
        // the bay width while their front-to-back radius stays within the
        // cabinet's measured depth. This keeps a full drum visible without
        // pushing its shell into the face backing or neighbouring hardware.
        const radius = config.axis === 'vertical' ? Math.min(f.width * .49,
          radiusDepth * 1.65) : radiusDepth;
        const depthScale = radiusDepth / radius;
        const span = config.axis === 'horizontal' ? f.width : f.height;
        const length = Math.max(.001, span - Math.max(.005, span * .012,
          config.trimWidth * 4));
        const vertical = config.axis === 'vertical';
        const gripLength = Math.min(length * .18, .025);
        const gripWidth = Math.min(radius * .65, .014);
        const notchAngle = Math.asin(Math.min(.8, gripWidth / (2 * radius)));
        const notchCenter = vertical ? 0 : -Math.PI / 2;
        const wallSections = [
          {height: (length - gripLength) / 2, offset: -(length + gripLength) / 4,
            start: -3 * Math.PI / 4, sweep: 3 * Math.PI / 2},
          {height: (length - gripLength) / 2, offset: (length + gripLength) / 4,
            start: -3 * Math.PI / 4, sweep: 3 * Math.PI / 2},
          {height: gripLength, offset: 0,
            start: -3 * Math.PI / 4, sweep: notchCenter - notchAngle + 3 * Math.PI / 4},
          {height: gripLength, offset: 0,
            start: notchCenter + notchAngle, sweep: 3 * Math.PI / 4 - notchCenter - notchAngle}
        ];
        for (const [index, section] of wallSections.entries()) {
          const geometry = new THREE.CylinderGeometry(radius, radius, section.height, 24, 1, true,
            section.start, section.sweep);
          geometry.translate(0, section.offset, 0);
          const wall = add(item, item.motion, `cylindrical-wall.${index + 1}`, geometry, wood);
          if (config.axis === 'vertical') { wall.scale.z = depthScale; wall.rotation.x = Math.PI / 2; }
          else wall.rotation.z = Math.PI / 2;
          item.hit = wall;
        }
        const liner = add(item, item.motion, 'cylindrical-wallpaper-liner',
          new THREE.CylinderGeometry(radius - .0005, radius - .0005, length, 48, 1, true,
            -3 * Math.PI / 4, 3 * Math.PI / 2), item.interior);
        if (config.axis === 'vertical') { liner.scale.z = depthScale; liner.rotation.x = Math.PI / 2; }
        else liner.rotation.z = Math.PI / 2;
        // A compact rounded grip sits in the shell's front notch. Its shorter
        // length avoids reading as a crossbar while retaining the same color.
        const gripRadius = Math.min(gripWidth * .3, gripLength * .2);
        const gripSurfaceClearance = .0001;
        const notch = add(item, item.motion, 'grip-notch',
          new THREE.SphereGeometry(gripRadius, 12, 8), item.grip);
        // Keep the rounded grip just outside the shell's front tangent. It
        // fits within the cutout and shares the rotating parent with the wall,
        // preserving its clearance through the full door rotation.
        notch.position.y = -radiusDepth - gripRadius - gripSurfaceClearance;
        for (const sign of [-1, 1]) {
          const cap = add(item, item.motion, 'cylindrical-end',
            new THREE.CircleGeometry(radius - .0005, 48), edge);
          if (vertical) { cap.scale.y = depthScale; cap.position.z = sign * length / 2; }
          else { cap.rotation.y = Math.PI / 2; cap.position.x = sign * length / 2; }
          // A muted inset at each end makes the open shell read as a cavity
          // while its door turns and after it reaches the open position. Its
          // vertex alpha fades out toward the edge instead of showing a disk.
          const shadow = add(item, item.motion, 'cylindrical-cavity-shadow',
            cavityShadeGeometry(THREE, radius * .92), drumCavityShade);
          if (vertical) { shadow.scale.y = depthScale;
            shadow.position.z = sign * (length / 2 - .0015); }
          else { shadow.rotation.y = Math.PI / 2;
            shadow.position.x = sign * (length / 2 - .0015); }
        }
        if (config.trim) {
          const half = length / 2;
          const seam = radius * Math.SQRT1_2;
          const seamDepth = radiusDepth * Math.SQRT1_2;
          const tube = config.trimWidth / 2;
          const stripe = (side, axial, span, offset = 0) => {
            const stroke = add(item, item.motion, 'cylindrical-trim-edge',
              new THREE.CylinderGeometry(tube, tube, span, 6), trim);
            if (vertical) { stroke.rotation.x = Math.PI / 2;
              stroke.position.set(side * seam + offset, -seamDepth, axial); }
            else { stroke.rotation.z = Math.PI / 2;
              stroke.position.set(axial, -seam, side * seam + offset); }
          };
          const dot = (side, axial) => {
            const bead = add(item, item.motion, 'cylindrical-trim-dot',
              new THREE.SphereGeometry(tube * 1.5, 8, 6), trim);
            if (vertical) bead.position.set(side * seam, -seamDepth, axial);
            else bead.position.set(axial, -seam, side * seam);
          };
          for (const side of [-1, 1]) {
            if (config.trimStyle === 'dots') {
              const count = Math.max(2, Math.floor(length / Math.max(config.trimWidth * 4, .006)));
              for (let i = 0; i <= count; i++) dot(side, -half + .001 +
                (length - .002) * i / count);
            } else if (config.trimStyle === 'dashes') {
              const period = Math.max(config.trimWidth * 7, .012);
              for (let axial = -half + period / 2; axial < half; axial += period)
                stripe(side, axial, Math.min(period * .55, half - axial));
            } else {
              stripe(side, 0, length - .002);
              if (config.trimStyle === 'double') stripe(side, 0, length - .002,
                -side * Math.max(config.trimWidth * 2, .003));
              if (config.trimStyle === 'fancy') { dot(side, -half + .001); dot(side, half - .001); }
            }
          }
          if (!['dots', 'dashes'].includes(config.trimStyle)) for (const sign of [-1, 1]) {
            const end = add(item, item.motion, 'cylindrical-trim-end',
              new THREE.TorusGeometry(radius - .001, tube, 6, 48, 3 * Math.PI / 2), trim);
            if (vertical) { end.scale.y = depthScale; end.rotation.z = 3 * Math.PI / 4;
              end.position.z = sign * (half - .001); }
            else { end.rotation.y = Math.PI / 2; end.position.x = sign * (half - .001); }
          }
        }
      } else {
        const leaf = add(item, item.motion, 'leaf',
          shapeGeometry(THREE, relative, faceY), wood);
        item.hit = leaf;
        if (id === 'plaque' && PLAQUE_KEY_CLUE_ENABLED) add(item, item.motion, 'key-clue',
          createPlaqueKeyGeometry(THREE, f, {x: pivotX, z: pivotZ}, faceY), keyInk);
        add(item, item.motion, 'back', shapeGeometry(THREE, relative, faceY + .006), edge);
        add(item, item.motion, 'edge', bandGeometry(THREE,
          relative, faceY, faceY + .006), edge);
        trimMeshes(THREE, item, relative, faceY - config.trimWidth * .35, config, trim);
      }
      if (config.type === 'rotating') { updatePose(item); continue; }
      const handleX = config.type === 'hinged' && config.hinge === 'left' ? f.x + f.width * .34 :
        config.type === 'hinged' && config.hinge === 'right' ? f.x - f.width * .34 : f.x;
      const handleZ = config.hinge === 'bottom' ? f.z + f.height * .32 : f.z;
      const handle = new THREE.SphereGeometry(clamp(Math.min(f.width, f.height) * .04,
        .0028, .006), 8, 6);
      const knob = add(item, item.motion, 'handle', handle, trim);
      knob.position.set(handleX - pivotX, faceY - .004, handleZ - pivotZ);
      updatePose(item);
    }
    for (const id of ['leftBay', 'rightBay']) {
      if (current.doors[id].type !== 'rotating') continue;
      const item = doors.get(id), f = currentMetrics.faceFrames[id];
      const panel = add(item, item.interiorRoot, 'flat-solid-backing',
        new THREE.PlaneGeometry(Math.max(.001, f.width - .006), Math.max(.001, f.height - .006)),
        item.bayBacking);
      panel.rotation.x = Math.PI / 2;
      // Sit ahead of the opaque rear liner (rearY - .004).
      panel.position.y = currentMetrics.rearY - .006 - item.interiorRoot.position.y;
    }
    // One continuous flat sheet sits behind the three lower openings. The
    // cabinet fascia masks the wood between them, and cabinet-wide UVs keep
    // the flowers aligned instead of stretching a copy into each small bay.
    for (const id of lowerIds) {
      const item = doors.get(id);
      add(item, root, 'floral-backing', shapeGeometry(THREE, item.contour,
        currentMetrics.rearY - .006, 0, uvBounds), item.wallpaperBacking);
    }
  }
  function updatePose(item) {
    const config = current.doors[item.id], radians = config.angle * Math.PI / 180 * item.amount;
    item.motion.rotation.set(0, 0, 0);
    item.motion.position.y = 0;
    if (config.type === 'rotating') {
      const signed = config.direction === 'clockwise' ? -1 : 1;
      if (config.axis === 'horizontal') item.motion.rotation.x = signed * radians;
      else item.motion.rotation.z = signed * radians;
    } else if (config.hinge === 'left' || config.hinge === 'right') {
      const outward = config.direction === 'out' ? 1 : -1;
      item.motion.rotation.z = outward * (config.hinge === 'left' ? -1 : 1) * radians;
    } else {
      const outward = config.direction === 'out' ? 1 : -1;
      item.motion.rotation.x = outward * (config.hinge === 'bottom' ? 1 : -1) * radians;
    }
  }
  function configure(next, metrics) {
    if (disposed) return;
    const key = geometryKey(next, metrics);
    current = next; currentMetrics = metrics;
    root.visible = Boolean(next.cabinetEnabled && next.cabinetFrontEnabled && !next.cabinetCutaway);
    if (key !== lastKey) { lastKey = key; makeGeometry(); }
    else for (const item of doors.values()) updatePose(item);
    configureAppearance();
    for (const id of REFS_DOOR_IDS) emit(id);
  }
  function setWallpaperTexture(texture) {
    if (disposed || wallpaper === texture) return;
    wallpaper = texture; paper.map = texture; paperInner.map = texture;
    paper.needsUpdate = true; paperInner.needsUpdate = true;
    configureWallpaperMaterials();
  }
  configure(options, metrics);
  return {root, configure, setWallpaperTexture, setCabinetMaterials,
    setContrast(value) { gain = clamp(Number.isFinite(value) ? value : .5, .08, 2.4); configureAppearance(); },
    setFocused(value) { focused = Boolean(value); },
    settleTargets() { for (const item of doors.values()) {
      item.amount = Number(focused && current.doors[item.id].open); updatePose(item); emit(item.id);
    } },
    setReducedMotion(value) { reduced = Boolean(value); if (reduced) {
      for (const item of doors.values()) { item.amount = Number(focused && current.doors[item.id].open);
        updatePose(item); emit(item.id); }
    } },
    suspend() { suspended = true; }, resume() { suspended = false; },
    update(dt) {
      if (disposed || suspended) return;
      const speed = current.doorSpeed;
      for (const item of doors.values()) {
        const target = Number(focused && current.doors[item.id].open), before = item.amount;
        if (Math.abs(target - before) < 1e-4) continue;
        item.amount = reduced ? target : clamp(before + Math.sign(target - before) *
          Math.max(0, dt) * speed, 0, 1);
        if ((target - before) * (target - item.amount) < 0 || Math.abs(target - item.amount) < 1e-4)
          item.amount = target;
        updatePose(item); emit(item.id);
      }
    },
    getState, getStates: () => Object.fromEntries(REFS_DOOR_IDS.map(id => [id, getState(id)])),
    getPortal(id) { return doors.get(id)?.portal ?? null; },
    setPortalCollector(id, collector) {
      if (!doors.has(id) || typeof collector !== 'function') return () => {};
      portalCollectors.set(id, collector);
      return () => { if (portalCollectors.get(id) === collector) portalCollectors.delete(id); };
    },
    hasPortalCollector(id) { return portalCollectors.has(id); },
    collectFromPortal(id, ray) {
      const item = doors.get(id), collector = portalCollectors.get(id);
      if (!item || !collector || !current.doors[id].open || item.amount < .98) return false;
      return collector({id, ray, portal: item.portal, state: getState(id)}) === true;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    dispose() { if (disposed) return; disposed = true; listeners.clear(); portalCollectors.clear();
      for (const item of doors.values()) clear(item);
      root.removeFromParent(); for (const material of materials) material.dispose();
      for (const entry of stripeTextures.values()) entry.texture.dispose(); stripeTextures.clear(); }
  };
}
