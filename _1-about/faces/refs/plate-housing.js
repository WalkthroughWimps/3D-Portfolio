import {getRefsSelectorGeometry} from './selector-geometry.js';

// The convex outline of every plate/cradle position is the swept circular
// envelope. Sampling the whole orbit includes the bow between its three poses.
function convexHull(points) {
  const ordered = points.sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const lower = [], upper = [];
  for (const point of ordered) {
    while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
    lower.push(point);
  }
  for (let i = ordered.length - 1; i >= 0; i--) {
    const point = ordered[i];
    while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

export function getRefsHousingContour(config, cabinet) {
  const motion = getRefsSelectorGeometry(config, cabinet);
  const angle = motion.angle;
  const portrait = cabinet.faceFrames.portrait;
  const radius = Math.max(Math.max(motion.rx, motion.rz) *
      motion.cageOuterScale + motion.cageLip + .004,
    Math.hypot(motion.rx * .86, motion.rz * .86) + .008,
    Math.max(portrait.width, portrait.height) * .5 + .008);
  const points = [];
  for (let pose = 0; pose <= 64; pose++) {
    const theta = -angle + 2 * angle * pose / 64;
    const x = motion.cx + motion.armReach * Math.sin(theta);
    const z = motion.cz - motion.armReach + motion.armReach * Math.cos(theta);
    for (let edge = 0; edge < 96; edge++) {
      const a = edge * 2 * Math.PI / 96;
      points.push({x: x + radius * Math.cos(a), z: z + radius * Math.sin(a)});
    }
  }
  // At the narrowest angle the arm pivot projects below the two plate lobes.
  for (let edge = 0; edge < 96; edge++) {
    const a = edge * 2 * Math.PI / 96;
    points.push({x: motion.cx + .02 * Math.cos(a),
      z: motion.cz - motion.armReach + .02 * Math.sin(a)});
  }
  return {contour: convexHull(points), motion, radius};
}

function spacedPoints(contour, count) {
  const lengths = contour.map((a, i) => Math.hypot(
    contour[(i + 1) % contour.length].x - a.x,
    contour[(i + 1) % contour.length].z - a.z));
  const perimeter = lengths.reduce((sum, length) => sum + length, 0);
  return Array.from({length: count}, (_, index) => {
    let distance = perimeter * (index + .5) / count;
    for (let i = 0; i < contour.length; i++) {
      if (distance <= lengths[i]) {
        const a = contour[i], b = contour[(i + 1) % contour.length];
        const t = distance / lengths[i];
        return {x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t};
      }
      distance -= lengths[i];
    }
    return contour[0];
  });
}

/** Face-owned fixed cover and enclosure; the selector moves independently. */
export function createRefsPlateHousing(THREE, parent, options, cabinet, contrast = .5) {
  const root = new THREE.Group(); root.name = 'refs.plate-housing'; parent.add(root);
  const shell = new THREE.MeshStandardMaterial({color: '#182b3a', metalness: .32,
    roughness: .51, side: THREE.DoubleSide, emissive: '#1c3850', emissiveIntensity: 0});
  let meshes = [], key = '', metrics = null, disposed = false;
  function clear() {
    for (const mesh of meshes) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    meshes = [];
  }
  function add(name, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name;
    root.add(mesh); meshes.push(mesh); return mesh;
  }
  function configure(next, nextCabinet) {
    if (disposed) return;
    root.visible = Boolean(next.cabinetEnabled && next.mechanismEnabled && next.housingEnabled !== false);
    const nextKey = JSON.stringify([nextCabinet.faceFrames.portrait,
      nextCabinet.frontY, nextCabinet.rearY, next.selectorAngle,
      next.plateCount, next.plateSpacing]);
    if (nextKey === key) return;
    key = nextKey; clear();
    metrics = getRefsHousingContour(next, nextCabinet);
    const {contour} = metrics;
    const frontY = nextCabinet.frontY + Math.min(.005, nextCabinet.depth * .075) + .0001;
    const rearY = nextCabinet.rearY + .002;
    // Open dowels trace the swept plate envelope without hiding the portraits
    // or filling the space between the mechanism and the iris.
    const depth = rearY - frontY;
    for (const [index, point] of spacedPoints(contour, 20).entries()) {
      const dowel = add(`refs.plate-housing.dowel.${index + 1}`,
        new THREE.CylinderGeometry(.002, .002, depth, 8), shell);
      dowel.position.set(point.x, (frontY + rearY) / 2, point.z);
    }
    metrics = {...metrics, frontY, rearY};
  }
  function setContrast(value) {
    const gain = Math.max(.08, Math.min(2.4, Number.isFinite(value) ? value : .5));
    shell.emissiveIntensity = .005 + .055 * gain / 2.4;
  }
  configure(options, cabinet); setContrast(contrast);
  return {root, configure, setContrast, getMetrics: () => metrics,
    dispose() { if (disposed) return; disposed = true; clear(); root.removeFromParent();
      shell.dispose(); }};
}
