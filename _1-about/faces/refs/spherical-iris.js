/** The rear mound and its wallpaper liner share one height field and X/Z UVs. */
function inertGeometry(THREE) {
  const geometry = new THREE.BufferGeometry();
  // A single unindexed vertex is not drawn, and gives the renderer a finite
  // sphere during the synchronous surround-geometry replacement.
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  return geometry;
}

function ellipseRadius(angle, rx, rz) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return 1 / Math.sqrt(c * c / (rx * rx) + s * s / (rz * rz));
}

function annulusSurfaceGeometry(THREE, frame, innerAt, outerAt, slot, scale = 1,
  plane = 'xz', planeY = 0, steps = 256) {
  const positions = [], uvs = [], indices = [];
  const point = (angle, radius) => {
    const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
    return plane === 'xy' ? [x, z, 0] : [x, planeY, z];
  };
  const appendQuad = (a0, a1, inner0, outer0, inner1, outer1) => {
    if (outer0 - inner0 < 1e-9 && outer1 - inner1 < 1e-9) return;
    const vertices = [point(a0, inner0), point(a1, inner1),
      point(a1, outer1), point(a0, outer0)];
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = vertices[i];
      positions.push(x, y, z);
      const worldX = frame.x + x * scale, worldZ = frame.z +
        (plane === 'xy' ? y : z) * scale;
      uvs.push(worldX / .5, worldZ / .5);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const clampRadius = (radius, lower, upper) => Math.max(lower, Math.min(upper, radius));
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI * 2 * i / steps, a1 = Math.PI * 2 * (i + 1) / steps;
    const midpoint = (a0 + a1) / 2;
    const inner0 = innerAt(a0), outer0 = outerAt(a0);
    const inner1 = innerAt(a1), outer1 = outerAt(a1);
    if (!slot || midpoint < Math.PI || midpoint > Math.PI * 2) {
      appendQuad(a0, a1, inner0, outer0, inner1, outer1);
      continue;
    }
    const center0 = ellipseRadius(a0, slot.rx, slot.rz);
    const center1 = ellipseRadius(a1, slot.rx, slot.rz);
    const slotInner0 = center0 - slot.halfWidth, slotInner1 = center1 - slot.halfWidth;
    const slotOuter0 = center0 + slot.halfWidth, slotOuter1 = center1 + slot.halfWidth;
    const below0 = clampRadius(slotInner0, inner0, outer0);
    const below1 = clampRadius(slotInner1, inner1, outer1);
    appendQuad(a0, a1, inner0, below0, inner1, below1);
    const above0 = clampRadius(slotOuter0, inner0, outer0);
    const above1 = clampRadius(slotOuter1, inner1, outer1);
    appendQuad(a0, a1, above0, outer0, above1, outer1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

export function refsIrisPocketRim(pocket) {
  return pocket.outerRadius;
}
export function refsIrisPocketHeight(pocket, radius) {
  if (radius <= pocket.plateauRadius) return pocket.height;
  const span = pocket.outerRadius - pocket.plateauRadius;
  const t = Math.max(0, Math.min(1, (pocket.outerRadius - radius) / span));
  return pocket.height * t * t * (3 - 2 * t);
}
export function createRefsIrisPocketGeometry(THREE, pocket, offset = 0, uvBounds = null) {
  const positions = [], uvs = [], indices = [], around = 128, radialSteps = 64;
  for (let j = 0; j <= radialSteps; j++) {
    const r = pocket.outerRadius * (1 - j / radialSteps);
    const y = pocket.rearY + offset + refsIrisPocketHeight(pocket, r);
    for (let i = 0; i <= around; i++) {
      const a = 2 * Math.PI * i / around;
      const x = pocket.x + r * Math.cos(a), z = pocket.z + r * Math.sin(a);
      positions.push(x, y, z);
      uvs.push(uvBounds ? (x - uvBounds.minX) / uvBounds.width : x / .5,
        uvBounds ? (z - uvBounds.minZ) / uvBounds.height : z / .5);
      if (j && i) {
        const here = j * (around + 1) + i;
        const last = here - (around + 1);
        indices.push(last - 1, here - 1, here, last - 1, here, last);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

/** Six shared spherical leaves from the twisting spherical iris specimen. */
export function createRefsSphericalIris(THREE, parent, options, metrics, contrast) {
  const root = new THREE.Group(); root.name = 'refs.spherical-iris'; parent.add(root);
  const mechanism = new THREE.Group(); mechanism.rotation.x = Math.PI / 2; root.add(mechanism);
  const shellMaterial = new THREE.MeshStandardMaterial({color: '#8195a1', metalness: .36,
    roughness: .56, side: THREE.DoubleSide, emissive: '#294153'});
  const frameMaterial = new THREE.MeshStandardMaterial({color: '#172a38', metalness: .28,
    roughness: .38, side: THREE.DoubleSide, emissive: '#10202d'});
  const surroundMaterial = new THREE.MeshStandardMaterial({color: '#182b3a', metalness: .31,
    roughness: .5, side: THREE.DoubleSide});
  const seamMaterial = new THREE.LineBasicMaterial({color: '#9db8c5', transparent: true, opacity: .74});
  const wellMaterial = new THREE.MeshStandardMaterial({color: '#152837', metalness: .36,
    roughness: .67, side: THREE.DoubleSide, emissive: '#29485a'});
  const materials = [shellMaterial, frameMaterial, seamMaterial, wellMaterial, surroundMaterial];
  // Extend the curved rear edge almost to the frame plane at rest. A slightly
  // shorter pullback keeps the original round 82.2 bore clear when fully open.
  const cap = 60.4 * Math.PI / 180, retractAngle = 63.5 * Math.PI / 180;
  const k = -.4, radius = 100, thickness = .52;
  const thetaSteps = 48, phiSteps = 24;
  const point = (r, theta, phi) => [r * Math.sin(theta) * Math.cos(phi),
    r * Math.sin(theta) * Math.sin(phi), r * Math.cos(theta)];
  const smooth = v => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
  const halfWidth = theta => Math.acos(Math.max(-1, Math.min(1, k * Math.tan(theta / 2))));
  const bladeRadius = (theta, across) => radius + 1.1 * across * smooth(theta / .1);
  function petalGeometry() {
    const positions = [], indices = [];
    const push = p => { positions.push(...p); return positions.length / 3 - 1; };
    const quad = (a, b, c, d, reverse = false) => {
      if (reverse) indices.push(a, c, b, a, d, c);
      else indices.push(a, b, c, a, c, d);
    };
    const surface = (inset, reverse) => {
      const rows = [];
      for (let t = 0; t <= thetaSteps; t++) {
        const row = [], theta = cap * t / thetaSteps;
        for (let p = 0; p <= phiSteps; p++) {
          const across = 2 * p / phiSteps - 1;
          const phi = across * halfWidth(theta);
          const r = bladeRadius(theta, across) - inset;
          row.push(t === 0 ? (row[0] ?? push(point(r, 0, 0))) : push(point(r, theta, phi)));
        }
        rows.push(row);
      }
      for (let t = 0; t < thetaSteps; t++) for (let p = 0; p < phiSteps; p++) {
        if (t === 0) indices.push(...(reverse ?
          [rows[0][0], rows[1][p + 1], rows[1][p]] :
          [rows[0][0], rows[1][p], rows[1][p + 1]]));
        else quad(rows[t][p], rows[t + 1][p], rows[t + 1][p + 1], rows[t][p + 1], reverse);
      }
      return rows;
    };
    const outer = surface(0, false), inner = surface(thickness, true);
    for (let p = 0; p < phiSteps; p++) quad(outer[thetaSteps][p], inner[thetaSteps][p],
      inner[thetaSteps][p + 1], outer[thetaSteps][p + 1]);
    for (let t = 0; t < thetaSteps; t++) {
      quad(outer[t][0], inner[t][0], inner[t + 1][0], outer[t + 1][0]);
      quad(outer[t + 1][phiSteps], inner[t + 1][phiSteps], inner[t][phiSteps], outer[t][phiSteps]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  }
  const shellGeometry = petalGeometry();
  const seamGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({length: 49}, (_, t) => {
    const theta = cap * t / 48;
    return new THREE.Vector3(...point(bladeRadius(theta, 1) + .08, theta, halfWidth(theta)));
  }));
  // A fixed relieved return keeps the 82.2 bore round at every opening.
  // Its spherical radius stays outside the leaves through their whole sweep.
  let collarGeometry = new THREE.RingGeometry(91.5, 103, 128);
  const collar = new THREE.Mesh(collarGeometry, surroundMaterial);
  collar.name = 'refs.iris.collar'; collar.position.z = 48.5; mechanism.add(collar);
  // Carry the cabinet finish to the relieved return, without a separate
  // decorative ring. Native XY maps to cabinet X/Z after the iris rotation.
  const lipGeometry = new THREE.RingGeometry(82.2, 91.5, 128);
  const lipVertices = lipGeometry.getAttribute('position');
  for (let i = 0; i <= 128; i++) lipVertices.setZ(i, 12);
  lipGeometry.computeVertexNormals();
  const lip = new THREE.Mesh(lipGeometry, frameMaterial);
  lip.name = 'refs.iris.fixed-relieved-return'; lip.position.z = 48.5; mechanism.add(lip);
  // The return's inner edge lies on a sphere outside every moving leaf.
  // Continue that surface to a dark rear display seat, leaving a measured
  // six-source-unit bay behind the deepest leaf for the future lens.
  const wellFrontZ = 60.5, wellBackZ = -62;
  const wellRadius = Math.hypot(82.2, wellFrontZ);
  const wellBackRadius = Math.sqrt(wellRadius ** 2 - wellBackZ ** 2);
  const wellPositions = [], wellIndices = [], around = 128, along = 80;
  for (let j = 0; j <= along; j++) {
    const z = wellFrontZ + (wellBackZ - wellFrontZ) * j / along;
    const r = Math.sqrt(wellRadius ** 2 - z ** 2);
    for (let i = 0; i <= around; i++) {
      const a = 2 * Math.PI * i / around;
      wellPositions.push(r * Math.cos(a), r * Math.sin(a), z);
      if (j && i) {
        const here = j * (around + 1) + i, previous = here - (around + 1);
        wellIndices.push(previous - 1, here - 1, here, previous - 1, here, previous);
      }
    }
  }
  const wellGeometry = new THREE.BufferGeometry();
  wellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wellPositions, 3));
  wellGeometry.setIndex(wellIndices); wellGeometry.computeVertexNormals();
  const well = new THREE.Mesh(wellGeometry, wellMaterial);
  well.name = 'refs.iris.opaque-inner-well'; mechanism.add(well);
  const displayMount = new THREE.Group();
  displayMount.name = 'refs.iris.display-mount'; displayMount.position.z = wellBackZ;
  mechanism.add(displayMount);
  const seatGeometry = new THREE.CircleGeometry(wellBackRadius, 128);
  const seat = new THREE.Mesh(seatGeometry, wellMaterial);
  seat.name = 'refs.iris.opaque-display-seat'; displayMount.add(seat);
  const leaves = [];
  for (let i = 0; i < 6; i++) {
    const mount = new THREE.Group(); mount.rotation.z = i * Math.PI / 3;
    const sweep = new THREE.Group(), retract = new THREE.Group(), petal = new THREE.Group();
    const shell = new THREE.Mesh(shellGeometry, shellMaterial);
    shell.name = 'refs.iris.leaf-' + (i + 1);
    const seam = new THREE.Line(seamGeometry, seamMaterial);
    petal.add(shell, seam); retract.add(petal); sweep.add(retract); mount.add(sweep); mechanism.add(mount);
    leaves.push({sweep, retract, petal});
  }
  const surround = new THREE.Mesh(inertGeometry(THREE), surroundMaterial);
  surround.name = 'refs.iris.fitted-surround';
  surround.geometry.name = surround.name; root.add(surround);
  let disposed = false, reduced = false, suspended = false, opening = 0, target = 0,
    speed = options.irisSpeed, key = '', initialized = false, animating = false,
    animationFrom = 0, animationElapsed = 0, animationDuration = 0;
  // The six sector/sweep rotations are about native Z, so only the inner
  // twist and Y retract can change a vertex's depth. Measure their complete
  // sweep once from the actual shared mesh, including both leaf surfaces.
  const vertex = shellGeometry.getAttribute('position');
  let deepestZ = 0;
  const radialStep = .5, radialDepth = new Float64Array(256).fill(Infinity);
  for (let step = 0; step <= 256; step++) {
    const motion = smooth(step / 256);
    const twist = motion * -8 * Math.PI / 180;
    const retract = motion * retractAngle;
    const ct = Math.cos(twist), st = Math.sin(twist);
    const cr = Math.cos(retract), sr = Math.sin(retract);
    for (let i = 0; i < vertex.count; i++) {
      const twistedX = ct * vertex.getX(i) - st * vertex.getY(i);
      const twistedY = st * vertex.getX(i) + ct * vertex.getY(i);
      const x = cr * twistedX + sr * vertex.getZ(i);
      const z = -sr * twistedX + cr * vertex.getZ(i);
      deepestZ = Math.min(deepestZ, z);
      const radial = Math.hypot(x, twistedY);
      radialDepth[Math.min(radialDepth.length - 1, Math.floor(radial / radialStep))] =
        Math.min(radialDepth[Math.min(radialDepth.length - 1, Math.floor(radial / radialStep))], z);
    }
  }
  const crownZ = Math.max(...Array.from({length: vertex.count}, (_, i) => vertex.getZ(i)));
  // Seam rises .08 source units above the shell; include it in the flush crown.
  const closedCrownZ = Math.max(crownZ, ...Array.from({length: seamGeometry.getAttribute('position').count},
    (_, i) => seamGeometry.getAttribute('position').getZ(i)));
  let pocket = null;
  function makeSurround(frame, collarY, scale, sliderArc) {
    const rx = frame.width / 2, rz = frame.height / 2, irisOuter = 103 * scale;
    const ellipse = angle => ellipseRadius(angle, rx, rz);
    return annulusSurfaceGeometry(THREE, frame, () => irisOuter, ellipse,
      sliderArc, 1, 'xz', collarY);
  }
  function pose(value) {
    opening = value;
    const motion = smooth(value);
    for (const leaf of leaves) {
      leaf.sweep.rotation.z = motion * 28 * Math.PI / 180;
      leaf.retract.rotation.y = motion * retractAngle;
      leaf.petal.rotation.z = motion * -8 * Math.PI / 180;
    }
  }
  function durationForSpeed() {
    const t = THREE.MathUtils.clamp((speed - .5) / 7.5, 0, 1);
    return THREE.MathUtils.lerp(1.1, .35, t);
  }
  function animateTo(value) {
    target = THREE.MathUtils.clamp(value, 0, 1);
    animationFrom = opening;
    animationElapsed = 0;
    animationDuration = durationForSpeed();
    animating = Math.abs(target - opening) > .0001;
    if (!animating) pose(target);
  }
  function configure(next, cabinet) {
    if (disposed) return;
    root.visible = Boolean(next.cabinetEnabled && next.dummyIrisEnabled);
    speed = next.irisSpeed;
    const nextTarget = next.irisOpening / 100;
    if (!initialized) { target = nextTarget; initialized = true; }
    else if (Math.abs(nextTarget - target) > .000001) animateTo(nextTarget);
    if (reduced) { animating = false; pose(target); }
    const frame = cabinet.faceFrames.aperture;
    const sliderArc = cabinet.irisSliderArc ?? null;
    const nextKey = JSON.stringify([frame, cabinet.frontY, cabinet.rearY,
      next.irisSize, sliderArc]);
    if (nextKey === key) return;
    key = nextKey;
    const scale = next.irisSize * Math.min(frame.width, frame.height) / (2 * 103);
    mechanism.scale.setScalar(scale);
    // The prototype collar is the visible frame. Seat that frame at the
    // cabinet front; its curved leaves can crown outward in front of it.
    const collarY = cabinet.frontY - .003;
    const originY = collarY + 48.5 * scale;
    mechanism.position.set(0, originY, 0);
    root.position.set(frame.x, 0, frame.z);
    const slotNative = sliderArc && {rx: sliderArc.rx / scale,
      rz: sliderArc.rz / scale, halfWidth: sliderArc.halfWidth / scale};
    const collarReplacement = annulusSurfaceGeometry(THREE, frame, () => 91.5,
      () => 103, slotNative, scale, 'xy');
    collarReplacement.name = collar.name;
    collarGeometry.dispose(); collarGeometry = collarReplacement; collar.geometry = collarGeometry;
    const rearY = cabinet.rearY;
    const height = Math.max(0, originY - Math.min(deepestZ, wellBackZ) * scale - rearY + .004);
    if (height > .00401) {
      let requiredRadius = 0;
      for (let i = 0; i < radialDepth.length; i++) {
        if (Number.isFinite(radialDepth[i]) && originY - radialDepth[i] * scale > rearY - .002)
          requiredRadius = (i + 1) * radialStep * scale;
      }
      for (let j = 0; j <= along; j++) {
        const z = wellFrontZ + (wellBackZ - wellFrontZ) * j / along;
        if (originY - z * scale > rearY - .002)
          requiredRadius = Math.max(requiredRadius,
            Math.sqrt(wellRadius ** 2 - z ** 2) * scale);
      }
      const plateauRadius = requiredRadius + Math.max(.012, 4 * scale);
      pocket = {x: frame.x, z: frame.z, rearY, height, plateauRadius,
        outerRadius: plateauRadius + Math.max(.07, .2 * Math.min(frame.width, frame.height))};
    } else pocket = null;
    const replacement = makeSurround(frame, collarY, scale, sliderArc);
    replacement.name = surround.name;
    surround.geometry.dispose(); surround.geometry = replacement;
  }
  function setContrast(gain) {
    const v = Math.max(0, Math.min(2.4, Number.isFinite(gain) ? gain : .08));
    frameMaterial.emissiveIntensity = .02 + .22 * v / 2.4;
    surroundMaterial.emissiveIntensity = .005 + .055 * v / 2.4;
    shellMaterial.emissiveIntensity = .004 + .055 * v / 2.4;
    wellMaterial.emissiveIntensity = .004 + .07 * v / 2.4;
    seamMaterial.opacity = .42 + .32 * v / 2.4;
  }
  configure(options, metrics); pose(target); setContrast(contrast);
  return {root, configure, setContrast, setCabinetMaterials(sources) {
    const source = sources?.face;
    if (!source) return;
    if (surroundMaterial.map !== source.map || surroundMaterial.bumpMap !== source.bumpMap) {
      surroundMaterial.map = source.map; surroundMaterial.bumpMap = source.bumpMap;
      surroundMaterial.needsUpdate = true;
    }
    surroundMaterial.color.copy(source.color);
    surroundMaterial.emissive.copy(source.emissive);
    surroundMaterial.metalness = source.metalness;
    surroundMaterial.roughness = source.roughness;
    surroundMaterial.bumpScale = source.bumpScale;
    surroundMaterial.emissiveIntensity = source.emissiveIntensity;
  }, update(dt) {
    if (disposed || suspended || !root.visible || reduced) return;
    if (!animating) return;
    animationElapsed = Math.min(animationDuration, animationElapsed + Math.max(0, dt));
    const t = Math.min(1, animationElapsed / animationDuration);
    const eased = 1 - (1 - t) ** 3;
    pose(animationFrom + (target - animationFrom) * eased);
    if (t >= 1) { animating = false; pose(target); }
  }, setOpeningImmediately(value) {
    target = THREE.MathUtils.clamp(value, 0, 1);
    animating = false; animationElapsed = 0;
    pose(target);
  }, setReducedMotion(value) {
    reduced = Boolean(value);
    if (reduced) { animating = false; pose(target); }
  },
  suspend() { suspended = true; }, resume() { suspended = false; },
  getPocket() { return pocket && {...pocket}; },
  getDisplayMount() { return displayMount; },
  getDisplayMetrics() { return {centerX: root.position.x, centerZ: root.position.z,
    radius: wellBackRadius * mechanism.scale.x, nativeRadius: wellBackRadius,
    nativePlaneZ: wellBackZ, nativeFrontLimitZ: 47.5, nativeFrameZ: 48.5,
    planeY: mechanism.position.y - wellBackZ * mechanism.scale.x,
    leafRearY: mechanism.position.y - deepestZ * mechanism.scale.x}; },
  getState() { return {opening, target, scale: mechanism.scale.x,
    crownY: mechanism.position.y - closedCrownZ * mechanism.scale.x,
    collarY: mechanism.position.y - 48.5 * mechanism.scale.x,
    leafRearY: mechanism.position.y - deepestZ * mechanism.scale.x,
    lipOuterRadius: 91.5,
    pocketApexY: pocket && pocket.rearY + pocket.height}; },
  dispose() { if (disposed) return; disposed = true; root.removeFromParent();
    for (const geometry of [shellGeometry, seamGeometry, collarGeometry, lipGeometry,
      wellGeometry, seatGeometry,
      surround.geometry]) geometry.dispose();
    for (const material of materials) material.dispose();
  }};
}
