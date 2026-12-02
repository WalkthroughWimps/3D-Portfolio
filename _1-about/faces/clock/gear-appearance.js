import * as THREE from 'three';

export const FINISHES = Object.freeze({
  brass: {color: '#c6a55d', metalness: .82, roughness: .28},
  steel: {color: '#aebbc3', metalness: .88, roughness: .32},
  copper: {color: '#b7734e', metalness: .82, roughness: .3},
  antique: {color: '#6e6249', metalness: .68, roughness: .56},
  'glass-clear': {color: '#cceaf3', metalness: 0, roughness: .18, transparency: .9, cloudiness: .18, polish: .9, sideFinish: 'steel', sideDepth: .14},
  'glass-cloudy': {color: '#badde8', metalness: 0, roughness: .3, transparency: .88, cloudiness: .3, polish: .8, sideFinish: 'steel', sideDepth: .16},
  'glass-frosted': {color: '#d3e6eb', metalness: 0, roughness: .62, transparency: .78, cloudiness: .72, polish: .38, sideFinish: 'steel', sideDepth: .18}
});
const SIDE_FINISHES = Object.freeze({brass: FINISHES.brass, steel: FINISHES.steel, copper: FINISHES.copper});
export const GEAR_STYLES = Object.freeze([
  ['solid', 'Solid plate'], ['spokes', 'Spokes'], ['perforated', 'Perforated plate'],
  ['spiral-cw', 'Spiral · clockwise'], ['spiral-ccw', 'Spiral · counterclockwise'],
  ['ornate', 'Ornate openwork']
]);
const normalizeGearStyle = value => value === 'authored' || !GEAR_STYLES.some(([key]) => key === value) ? 'solid' : value;

function circlePath(x, y, radius) {
  const path = new THREE.Path(); path.absarc(x, y, radius, 0, Math.PI * 2, true); return path;
}

function sectorPath(cx, cy, inner, outer, start, end) {
  const path = new THREE.Path(), steps = 8;
  path.moveTo(cx + outer * Math.cos(end), cy + outer * Math.sin(end));
  for (let i = 1; i <= steps; i++) {
    const angle = end + (start - end) * i / steps;
    path.lineTo(cx + outer * Math.cos(angle), cy + outer * Math.sin(angle));
  }
  for (let i = 0; i <= steps; i++) {
    const angle = start + (end - start) * i / steps;
    path.lineTo(cx + inner * Math.cos(angle), cy + inner * Math.sin(angle));
  }
  path.closePath(); return path;
}

function spiralSlotPath(root, direction) {
  const center = [], left = [], right = [], steps = 260, halfWidth = root * .035;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, angle = direction * t * Math.PI * 2 * 1.12;
    const radius = root * (.13 + .73 * t);
    center.push({x: radius * Math.cos(angle), y: radius * Math.sin(angle)});
  }
  for (let i = 0; i <= steps; i++) {
    const a = center[Math.max(0, i - 1)], b = center[Math.min(steps, i + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / length, ny = (b.x - a.x) / length, p = center[i];
    left.push([p.x + nx * halfWidth, p.y + ny * halfWidth]);
    right.push([p.x - nx * halfWidth, p.y - ny * halfWidth]);
  }
  const path = new THREE.Path(), points = [...left, ...right.reverse()];
  path.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) path.lineTo(x, y);
  path.closePath(); return path;
}

function createStyleGeometry(entry, style) {
  const {centerX, centerZ, toothRootRadius: root, box} = entry;
  const radius = root * .91, hub = Math.max(root * .095, .009), holes = [];
  if (style === 'spokes') {
    const count = 6, width = Math.PI / 18;
    for (let i = 0; i < count; i++) {
      const center = i * Math.PI * 2 / count + Math.PI / count;
      holes.push(sectorPath(0, 0, hub * 1.7, radius * .82, center + width, center + Math.PI * 2 / count - width));
    }
  } else if (style === 'perforated') {
    for (const [count, radial, size] of [[10, .42, .052], [16, .72, .034]]) {
      for (let i = 0; i < count; i++) {
        const angle = i * Math.PI * 2 / count + (count === 16 ? Math.PI / 16 : 0);
        holes.push(circlePath(radial * radius * Math.cos(angle), radial * radius * Math.sin(angle), size * root));
      }
    }
  } else if (style === 'ornate') {
    const count = 10;
    for (let i = 0; i < count; i++) {
      const center = i * Math.PI * 2 / count;
      holes.push(sectorPath(0, 0, hub * 1.7, radius * .78, center + .12, center + Math.PI * 2 / count - .12));
      const angle = center + Math.PI / count;
      holes.push(circlePath(radius * .84 * Math.cos(angle), radius * .84 * Math.sin(angle), root * .018));
    }
  } else if (style === 'spiral-cw' || style === 'spiral-ccw') {
    holes.push(spiralSlotPath(root, style === 'spiral-cw' ? -1 : 1));
  }
  const shape = new THREE.Shape(); shape.absarc(0, 0, root * 1.01, 0, Math.PI * 2, false);
  shape.holes.push(circlePath(0, 0, hub), ...holes);
  const depth = Math.max(.002, box.max.y - box.min.y + .001);
  const geometry = new THREE.ExtrudeGeometry(shape, {depth,
    bevelEnabled: false, curveSegments: 20, steps: 1});
  geometry.rotateX(-Math.PI / 2); geometry.translate(centerX, box.min.y - .001, centerZ);
  return geometry;
}

function createToothBandGeometry(entry, sideDepth) {
  const {baseGeometry, indices, positions, centerX, centerZ, toothRootRadius: root} = entry;
  const depth = Math.min(entry.maxRadius * sideDepth, Math.max(0, entry.maxRadius - root));
  const sideInnerRadius = Math.max(root * .94, entry.maxRadius - depth);
  const geometry = baseGeometry.clone(), face = [], wall = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const radii = [a, b, c].map(index => Math.hypot(positions.getX(index) - centerX, positions.getZ(index) - centerZ));
    // Keep only the outer tooth band. The authored GLB gear mesh combines
    // its teeth with spokes and partial inner rings, so even triangles just
    // outside the measured root can otherwise leak those decorations through.
    const aboveRoot = radii.filter(radius => radius >= root * .94).length;
    if (aboveRoot < 2 || (radii[0] + radii[1] + radii[2]) / 3 < root * .9) continue;
    const ax = positions.getX(a), ay = positions.getY(a), az = positions.getZ(a);
    const abx = positions.getX(b) - ax, aby = positions.getY(b) - ay, abz = positions.getZ(b) - az;
    const acx = positions.getX(c) - ax, acy = positions.getY(c) - ay, acz = positions.getZ(c) - az;
    const ny = abz * acx - abx * acz, nx = aby * acz - abz * acy, nz = abx * acy - aby * acx;
    const normalLength = Math.hypot(nx, ny, nz) || 1;
    const radial = (radii[0] + radii[1] + radii[2]) / 3;
    const target = Math.abs(ny) / normalLength < .42 && radial >= sideInnerRadius ? wall : face;
    target.push(a, b, c);
  }
  geometry.setIndex(face.concat(wall)); geometry.clearGroups();
  if (wall.length) {geometry.addGroup(0, face.length, 0); geometry.addGroup(face.length, wall.length, 1);}
  else geometry.addGroup(0, face.length, 0);
  return geometry;
}

export function readFinishes(value) {
  try { const result = value ? JSON.parse(value) : {}; return result && typeof result === 'object' && !Array.isArray(result) ? result : {}; } catch { return {}; }
}

export function createGearAppearance(pivots, names) {
  const entries = [];
  const environment = makeSatinEnvironment();
  const roughnessGrain = makeBrushedRoughness();
  const pivotSet = new Set(pivots.values());
  for (const name of names) {
    const pivot = pivots.get(name);
    const meshNodes = [];
    pivot.traverse(node => {
      if (!node.isMesh) return;
      let parent = node.parent;
      while (parent && parent !== pivot) { if (pivotSet.has(parent)) return; parent = parent.parent; }
      meshNodes.push(node);
    });
    const radialSize = node => {
      node.geometry.computeBoundingBox();
      const positions = node.geometry.attributes.position, bounds = node.geometry.boundingBox;
      const cx = (bounds.min.x + bounds.max.x) / 2, cz = (bounds.min.z + bounds.max.z) / 2;
      let radius = 0;
      for (let i = 0; i < positions.count; i++)
        radius = Math.max(radius, Math.hypot(positions.getX(i) - cx, positions.getZ(i) - cz));
      return radius;
    };
    const sizes = new Map(meshNodes.map(node => [node, radialSize(node)]));
    const mainNode = meshNodes.reduce((largest, node) => !largest || sizes.get(node) > sizes.get(largest) ? node : largest, null);
    const mainRadius = mainNode ? sizes.get(mainNode) : 0;
    const styleGroup = {style: 'authored', entries: []};
    for (const node of meshNodes) {
      const original = node.material;
      const originalVisible = node.visible;
      const faceStyleEligible = node === mainNode;
      // The authored model stores inner decorative rings as separate meshes.
      // Hide substantial secondary wheel meshes when a cutout style replaces
      // them; small axle/pin cylinders remain visible through the openings.
      const hideWhenStyled = !faceStyleEligible && sizes.get(node) >= mainRadius * .2;
      const originalGeometry = node.geometry;
      {
        const geometry = originalGeometry.clone();
        if (!geometry.attributes.uv) {
          const positions = geometry.attributes.position, uvs = new Float32Array(positions.count * 2);
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i), z = positions.getZ(i);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
          }
          const width = Math.max(1e-6, maxX - minX), height = Math.max(1e-6, maxZ - minZ);
          for (let i = 0; i < positions.count; i++) {
            uvs[i * 2] = (positions.getX(i) - minX) / width;
            uvs[i * 2 + 1] = (positions.getZ(i) - minZ) / height;
          }
          geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        }
        node.geometry = geometry;
      }
      const owned = Array.isArray(original) ? original.map(m => m.clone()) : original.clone();
      for (const material of [owned].flat()) {
        if (!material.isMeshStandardMaterial && !material.isMeshPhysicalMaterial) continue;
        material.envMap = environment;
        material.envMapIntensity = .42;
        material.roughnessMap = roughnessGrain;
      }
      const glass = new THREE.MeshPhysicalMaterial({color: '#cceaf3', metalness: 0, roughness: .22,
        clearcoat: .86, clearcoatRoughness: .1, transparent: true, opacity: .12, depthWrite: false,
        side: THREE.DoubleSide, envMap: environment, envMapIntensity: .35, roughnessMap: roughnessGrain});
      const styleMaterial = ([owned].flat()[0] || new THREE.MeshStandardMaterial()).clone();
      styleMaterial.side = THREE.DoubleSide;
      styleMaterial.depthWrite = true;
      const side = new THREE.MeshPhysicalMaterial({color: '#aebbc3', metalness: .88, roughness: .32,
        transparent: true, opacity: 1, depthWrite: false, envMap: environment, envMapIntensity: .42,
        side: THREE.DoubleSide, roughnessMap: roughnessGrain});
      const baseGeometry = node.geometry, indices = baseGeometry.index ? Array.from(baseGeometry.index.array) : Array.from({length: baseGeometry.attributes.position.count}, (_, i) => i);
      const positions = baseGeometry.attributes.position;
      baseGeometry.computeBoundingBox();
      const box = baseGeometry.boundingBox;
      const centerX = (box.min.x + box.max.x) / 2, centerZ = (box.min.z + box.max.z) / 2;
      let maxRadius = 1e-6;
      const radialBins = new Map();
      for (let i = 0; i < positions.count; i++) {
        const radius = Math.hypot(positions.getX(i) - centerX, positions.getZ(i) - centerZ);
        maxRadius = Math.max(maxRadius, radius);
        const key = Math.round(radius / .0005);
        radialBins.set(key, (radialBins.get(key) || 0) + 1);
      }
      // The GLB repeats perimeter vertices around the teeth. The first strong
      // radial band below the tips is the tooth root, where trim must stop.
      const rootThreshold = Math.max(8, Math.ceil(positions.count * .02));
      const toothRootRadius = [...radialBins]
        .filter(([key, count]) => key * .0005 > maxRadius * .82 && key * .0005 < maxRadius - .002 && count >= rootThreshold)
        .reduce((rootRadius, [key]) => Math.min(rootRadius, key * .0005), Infinity);
      const measuredRootRadius = Number.isFinite(toothRootRadius) ? toothRootRadius : maxRadius - Math.min(.03, maxRadius * .12);
      const entry = {name, node, original, originalVisible, owned, originalGeometry, baseGeometry, indices, positions,
        centerX, centerZ, maxRadius, toothRootRadius: measuredRootRadius, box: box.clone(), glass, side,
        styleMaterial, appliedStyle: 'authored', faceStyleEligible, hideWhenStyled, styleGroup,
        rimGeometry: null, faceMesh: null,
        glassMaterials: [glass, side], activeGlass: false, geometrySignature: null};
      entries.push(entry); styleGroup.entries.push(entry);
    }
  }
  let viewActive = false;
  const setNodeMaterial = entry => {
    const glassMode = String(entry.item?.preset || '').startsWith('glass-');
    const customStyle = entry.faceStyleEligible && entry.name !== 'clock-ring' && entry.appliedStyle !== 'authored';
    const next = glassMode && viewActive ? entry.glassMaterials : customStyle ? [entry.styleMaterial, entry.styleMaterial] : entry.owned;
    if (entry.node.material !== next) entry.node.material = next;
    const plateMaterial = glassMode && viewActive ? entry.glass : entry.styleMaterial;
    const plateNext = [plateMaterial, plateMaterial];
    if (entry.faceMesh && entry.faceMesh.material !== plateNext) entry.faceMesh.material = plateNext;
    entry.activeGlass = glassMode && viewActive;
    for (const sibling of entry.styleGroup.entries)
      sibling.node.visible = sibling.originalVisible && !(entry.styleGroup.style !== 'authored' && sibling.hideWhenStyled);
  };
  const applyStyle = (entry, style, sideDepth) => {
    if (!entry.faceStyleEligible) {entry.appliedStyle = 'authored'; setNodeMaterial(entry); return;}
    const nextStyle = entry.name === 'clock-ring' ? 'authored' : normalizeGearStyle(style);
    const rimSignature = `${nextStyle}:${sideDepth}`;
    if (entry.appliedStyle === nextStyle && (nextStyle === 'authored' || entry.rimSignature === rimSignature)) return;
    if (entry.appliedStyle === nextStyle && nextStyle !== 'authored') {
      entry.rimGeometry?.dispose();
      entry.rimGeometry = createToothBandGeometry(entry, sideDepth);
      entry.node.geometry = entry.rimGeometry; entry.rimSignature = rimSignature;
      return;
    }
    if (entry.faceMesh) {
      entry.node.remove(entry.faceMesh); entry.faceMesh.geometry.dispose(); entry.faceMesh = null;
    }
    if (entry.rimGeometry) {entry.rimGeometry.dispose(); entry.rimGeometry = null;}
    entry.node.geometry = entry.baseGeometry;
    if (nextStyle !== 'authored') {
      entry.rimGeometry = createToothBandGeometry(entry, sideDepth);
      entry.rimSignature = rimSignature;
      entry.node.geometry = entry.rimGeometry;
      // The center plate has no metallic perimeter ring. Metallic side
      // material is reserved for the retained tooth band on entry.node.
      entry.faceMesh = new THREE.Mesh(createStyleGeometry(entry, nextStyle), [entry.styleMaterial, entry.styleMaterial]);
      entry.faceMesh.name = `Clock ${entry.name} ${nextStyle} cutout face`;
      entry.node.add(entry.faceMesh);
    }
    entry.appliedStyle = nextStyle;
    entry.styleGroup.style = nextStyle;
    entry.geometrySignature = null;
    setNodeMaterial(entry);
  };
  const updateGeometry = (entry, sideFinish, sideDepth) => {
    if (entry.appliedStyle !== 'authored') return;
    const useSide = sideFinish !== 'none' && sideDepth > 0;
    const signature = `${useSide}:${sideDepth}`;
    if (entry.geometrySignature === signature) return;
    const body = [], rim = [], {indices, positions, centerX, centerZ, maxRadius, toothRootRadius} = entry;
    const geometry = entry.baseGeometry;
    if (!useSide) {
      geometry.setIndex(indices); geometry.clearGroups(); geometry.addGroup(0, indices.length, 0);
      entry.geometrySignature = signature;
      return;
    }
    const requestedDepth = maxRadius * sideDepth;
    const depth = Math.min(requestedDepth, maxRadius - toothRootRadius);
    const innerRadius = maxRadius - depth;
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const ax = positions.getX(a), ay = positions.getY(a), az = positions.getZ(a);
      const abx = positions.getX(b) - ax, aby = positions.getY(b) - ay, abz = positions.getZ(b) - az;
      const acx = positions.getX(c) - ax, acy = positions.getY(c) - ay, acz = positions.getZ(c) - az;
      const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
      const normalLength = Math.hypot(nx, ny, nz) || 1;
      const x = (positions.getX(a) + positions.getX(b) + positions.getX(c)) / 3 - centerX;
      const z = (positions.getZ(a) + positions.getZ(b) + positions.getZ(c)) / 3 - centerZ;
      const radial = Math.hypot(x, z);
      const sideFace = Math.abs(ny) / normalLength < .42 && radial >= Math.max(innerRadius, toothRootRadius * .94);
      (useSide && sideFace ? rim : body).push(a, b, c);
    }
    geometry.setIndex(body.concat(rim)); geometry.clearGroups();
    if (useSide && rim.length) {
      geometry.addGroup(0, body.length, 0); geometry.addGroup(body.length, rim.length, 1);
    } else geometry.addGroup(0, body.length + rim.length, 0);
    entry.geometrySignature = signature;
  };
  return {
    apply(value, contrast = .5) {
      const settings = readFinishes(value), curve = .08 + 2.32 * contrast * contrast * (3 - 2 * contrast);
      for (const entry of entries) {
        const {name, owned, glass, side} = entry;
        const item = entry.item = settings[name] || settings.all || {preset: 'glass-cloudy'};
        const base = FINISHES[item.preset] || FINISHES.brass;
        for (const material of [owned].flat()) {
          if (!material.color) continue;
          material.color.set(item.color || base.color);
          if ('metalness' in material) material.metalness = item.metalness ?? base.metalness;
          if ('roughness' in material) material.roughness = item.roughness ?? base.roughness;
          if (material.envMap) material.envMapIntensity = .25 * curve;
          if (material.emissive && material.emissive.getHex() !== 0) material.emissiveIntensity = curve;
        }
        const isGlass = String(item.preset).startsWith('glass-');
        const transparency = THREE.MathUtils.clamp(Number(item.transparency ?? base.transparency ?? .88), 0, .98);
        const cloudiness = THREE.MathUtils.clamp(Number(item.cloudiness ?? base.cloudiness ?? .2), 0, 1);
        const polish = THREE.MathUtils.clamp(Number(item.polish ?? base.polish ?? .82), 0, 1);
        glass.color.set(item.color || base.color);
        glass.opacity = isGlass ? 1 - transparency : 0;
        glass.roughness = .08 + cloudiness * .72;
        glass.clearcoat = polish;
        glass.clearcoatRoughness = Math.max(.04, 1 - polish);
        glass.envMapIntensity = .25 * curve;
        const sideBase = SIDE_FINISHES[item.sideFinish] || SIDE_FINISHES.steel;
        side.color.set(sideBase.color); side.metalness = sideBase.metalness; side.roughness = sideBase.roughness;
        side.envMapIntensity = .25 * curve;
        entry.styleMaterial.color.set(item.color || base.color);
        if ('metalness' in entry.styleMaterial) entry.styleMaterial.metalness = item.metalness ?? base.metalness ?? .7;
        if ('roughness' in entry.styleMaterial) entry.styleMaterial.roughness = item.roughness ?? base.roughness ?? .35;
        entry.styleMaterial.transparent = false;
        entry.styleMaterial.opacity = 1;
        entry.styleMaterial.depthWrite = true;
        entry.styleMaterial.envMap = environment;
        entry.styleMaterial.envMapIntensity = .25 * curve;
        entry.styleMaterial.roughnessMap = roughnessGrain;
        const sideDepth = isGlass && viewActive ? THREE.MathUtils.clamp(Number(item.sideDepth ?? base.sideDepth ?? .15), 0, .45) : 0;
        applyStyle(entry, name === 'clock-ring' ? 'authored' : item.gearStyle || 'solid', sideDepth);
        updateGeometry(entry, isGlass && viewActive ? item.sideFinish || base.sideFinish || 'steel' : 'none',
          isGlass && viewActive ? THREE.MathUtils.clamp(Number(item.sideDepth ?? base.sideDepth ?? .15), 0, .45) : 0);
        setNodeMaterial(entry);
      }
    },
    setViewActive(value) {
      viewActive = Boolean(value);
      for (const entry of entries) {
        const item = entry.item || {preset: 'glass-cloudy'}, base = FINISHES[item.preset] || FINISHES.brass;
        const activeGlass = viewActive && String(item.preset).startsWith('glass-');
        updateGeometry(entry, activeGlass ? item.sideFinish || base.sideFinish || 'steel' : 'none',
          activeGlass ? THREE.MathUtils.clamp(Number(item.sideDepth ?? base.sideDepth ?? .15), 0, .45) : 0);
        setNodeMaterial(entry);
      }
    },
    dispose() {
      for (const {node, original, originalVisible, owned, glass, side, styleMaterial, originalGeometry, baseGeometry, rimGeometry, faceMesh} of entries) {
        if (faceMesh) {node.remove(faceMesh); faceMesh.geometry.dispose();}
        rimGeometry?.dispose();
        node.material = original; node.geometry = originalGeometry; node.visible = originalVisible;
        for (const material of [owned].flat()) material.dispose();
        glass.dispose(); side.dispose(); styleMaterial.dispose(); baseGeometry.dispose();
      }
      environment.dispose();
      roughnessGrain.dispose();
      entries.length = 0;
    }
  };
}

function makeBrushedRoughness() {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const grain = ((x * 17 + y * 11) % 9) - 4;
    const value = Math.max(232, Math.min(255, 245 + grain));
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = value; data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return texture;
}
function makeSatinEnvironment() {
  const width = 64, height = 32, data = new Uint8Array(width * height * 4);
  const highlights = [
    {x: .12, y: .28, w: .11, h: .46, power: .66},
    {x: .49, y: .18, w: .17, h: .32, power: .54},
    {x: .82, y: .34, w: .08, h: .52, power: .42}
  ];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width, v = y / height;
    let light = .025;
    for (const h of highlights) {
      const du = Math.min(Math.abs(u - h.x), 1 - Math.abs(u - h.x));
      const dx = du / h.w, dy = (v - h.y) / h.h;
      light += h.power * Math.exp(-2.8 * (dx * dx + dy * dy));
    }
    const i = (y * width + x) * 4;
    data[i] = Math.min(255, light * 225); data[i + 1] = Math.min(255, light * 232);
    data[i + 2] = Math.min(255, light * 240); data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
