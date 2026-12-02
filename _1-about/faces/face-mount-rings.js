import * as THREE from 'three';

const FACE_IDS = ['about', 'skills', 'notes', 'clock', 'refs', 'odd'];
const SKILLS_RING = 'V2 frame inner lip';
const OLD_RING = 'V16 Recessed Cube Mounting Ring GLB';
const RING_DEPTH = .961;
const FACE_NORMALS = Object.freeze({
  about: [1, 0, 0], skills: [0, 0, 1], notes: [-1, 0, 0],
  clock: [0, -1, 0], refs: [0, 0, -1], odd: [0, 1, 0]
});

/** Reuse the authored red Skills face ring and place matching copies on each backing. */
export function createFaceMountRings(layout, findNode) {
  const source = findNode(SKILLS_RING);
  if (!source) return {applySettings() {}, detach() {}};
  const originalVisible = source.visible;
  const oldRing = findNode(OLD_RING), oldRingVisible = oldRing?.visible;
  if (oldRing) oldRing.visible = false;
  source.geometry.computeBoundingBox();
  const sourceCenter = source.geometry.boundingBox.getCenter(new THREE.Vector3());
  const rings = new Map([['skills', source]]);
  const ownedGeometry = [];
  for (const id of FACE_IDS) {
    if (id === 'skills') continue;
    const normal = new THREE.Vector3(...FACE_NORMALS[id]);
    const center = normal.clone().multiplyScalar(RING_DEPTH);
    const geometry = source.geometry.clone();
    geometry.translate(-sourceCenter.x, -sourceCenter.y, -sourceCenter.z);
    ownedGeometry.push(geometry);
    const ring = new THREE.Mesh(geometry, source.material);
    ring.name = `${SKILLS_RING} · ${id}`;
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    ring.position.copy(center);
    ring.castShadow = source.castShadow;
    ring.receiveShadow = source.receiveShadow;
    ring.renderOrder = source.renderOrder;
    ring.frustumCulled = source.frustumCulled;
    ring.layers.mask = source.layers.mask;
    layout.space(id).add(ring);
    rings.set(id, ring);
  }

  return {
    applySettings(snapshot) {
      for (const [id, ring] of rings) ring.visible = snapshot?.about?.[id]?.enabled !== false && originalVisible;
    },
    detach() {
      for (const [id, ring] of rings) if (id !== 'skills') ring.removeFromParent();
      rings.clear();
      for (const geometry of ownedGeometry) geometry.dispose();
      source.visible = originalVisible;
      if (oldRing) oldRing.visible = oldRingVisible;
    }
  };
}
