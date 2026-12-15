// Tester-only linkage around the production piano. Shape keys still own the
// case; the remaining pieces follow its measured, deformed world-space edges.
export function clipKeyInterval(keyLeft, keyRight, caseLeft, caseRight) {
  if (![keyLeft, keyRight, caseLeft, caseRight].every(Number.isFinite) || keyRight <= keyLeft || caseRight <= caseLeft) return null;
  const left = Math.max(keyLeft, caseLeft), right = Math.min(keyRight, caseRight);
  if (right <= left) return null;
  return { center: (left + right) / 2, fraction: (right - left) / (keyRight - keyLeft) };
}

export function findTerminalNaturalKeys(keys) {
  const black = midi => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
  const byMidi = new Map(keys.map(key => [key.midi, key.visible]));
  const whites = keys.filter(key => key.visible && !black(key.midi)).sort((a, b) => a.midi - b.midi);
  const capped = new Set();
  if (!whites.length) return capped;
  const low = whites[0].midi, high = whites.at(-1).midi;
  if (black(low - 1) && byMidi.has(low - 1) && !byMidi.get(low - 1)) capped.add(low);
  if (black(high + 1) && byMidi.has(high + 1) && !byMidi.get(high + 1)) capped.add(high);
  return capped;
}

export function createPianoShapeLinkage({ root, THREE, renderer, midiKeys, labelGroups = [] }) {
  const backing = root.getObjectByName('SK_backing');
  const keyboard = root.getObjectByName('SK_keyboard');
  const screen = root.getObjectByName('SK_backboard_screen');
  const pedal = root.getObjectByName('pedal_box');
  if (!backing) throw new Error('Piano shape linkage requires the backing mesh');
  root.updateMatrixWorld(true);
  const boxOf = object => new THREE.Box3().setFromObject(object, true);
  const originalBody = boxOf(backing);
  const leftParts = [], rightParts = [];
  root.traverse(object => {
    if (/^piano_leftLeg\d+$/i.test(object.name)) leftParts.push(object);
    else if (/^stripey_stripes\d+$/i.test(object.name)) rightParts.push(object);
  });
  const savePosition = object => ({ object, world: object.getWorldPosition(new THREE.Vector3()) });
  const left = leftParts.map(savePosition), right = rightParts.map(savePosition);
  const keyBounds = object => {
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    return object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld);
  };
  const keyStates = [...midiKeys].map(([midi, object]) => ({ midi: Number(midi), object,
    geometry: object.geometry, cap: null, bounds: keyBounds(object), localX: object.position.x, scaleX: object.scale.x, visible: object.visible }));
  const endKeyGeometry = midiKeys.get(108)?.geometry;
  const capGeometry = key => {
    if (key.cap || !endKeyGeometry) return key.cap;
    if (!endKeyGeometry.boundingBox) endKeyGeometry.computeBoundingBox();
    if (!key.geometry.boundingBox) key.geometry.computeBoundingBox();
    const center = box => (box.min.x + box.max.x) / 2;
    key.cap = endKeyGeometry.clone();
    key.cap.translate(center(key.geometry.boundingBox) - center(endKeyGeometry.boundingBox), 0, 0);
    key.cap.computeBoundingBox();
    return key.cap;
  };
  const labelStates = labelGroups.flatMap(group => (group?.children || []).map(object => ({ object,
    midi: Number(object.userData?.midi), visible: object.visible })));
  const previousScreenClip = screen?.userData?.testerShapeClip;
  if (screen) screen.userData.testerShapeClip = { left: originalBody.min.x, right: originalBody.max.x };
  // The backboard is a live canvas texture on 3D meshes, not a DOM element.
  // World-space clipping gives it overflow-hidden behavior without resizing it.
  const clipPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -originalBody.min.x),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), originalBody.max.x)];
  const originalClipping = renderer.localClippingEnabled;
  renderer.localClippingEnabled = true;
  const screenMaterials = [];
  screen?.traverse(object => {
    if (!object.isMesh || !object.material) return;
    const original = object.material;
    const clone = material => { const copy = material.clone(); copy.clippingPlanes = clipPlanes; copy.needsUpdate = true; return copy; };
    object.material = Array.isArray(original) ? original.map(clone) : clone(original);
    screenMaterials.push({ object, original });
  });

  // Only the bar's own meshes are deformed; pedal and rod children retain their
  // original positions and scale. Clone buffers so the source GLB stays intact.
  const bars = (pedal?.children || []).filter(object => object.isMesh && /^Cube/i.test(object.name)).map(object => {
    const original = object.geometry;
    object.geometry = original.clone();
    const position = object.geometry.getAttribute('position');
    const vertices = [];
    for (let i = 0; i < position.count; i++) {
      const local = new THREE.Vector3().fromBufferAttribute(position, i);
      vertices.push({ local, world: object.localToWorld(local.clone()) });
    }
    return { object, original, position, vertices, box: boxOf(object) };
  });
  const placeAtWorldX = (object, x) => {
    const world = object.getWorldPosition(new THREE.Vector3());
    world.x = x;
    object.position.copy(object.parent.worldToLocal(world));
    object.updateWorldMatrix(false, true);
  };
  function update() {
    root.updateMatrixWorld(true);
    const body = boxOf(backing);
    const keybed = keyboard ? boxOf(keyboard) : body;
    const leftDelta = body.min.x - originalBody.min.x;
    const rightDelta = body.max.x - originalBody.max.x;
    // Keep screen content inside the inner edges of the side pads, too.
    clipPlanes[0].constant = -keybed.min.x;
    clipPlanes[1].constant = keybed.max.x;
    if (screen) { screen.userData.testerShapeClip.left = keybed.min.x; screen.userData.testerShapeClip.right = keybed.max.x; }
    for (const part of left) placeAtWorldX(part.object, part.world.x + leftDelta);
    for (const part of right) placeAtWorldX(part.object, part.world.x + rightDelta);
    for (const key of keyStates) {
      key.clip = clipKeyInterval(key.bounds.min.x, key.bounds.max.x, keybed.min.x, keybed.max.x);
    }
    const capped = findTerminalNaturalKeys(keyStates.map(key => ({ midi: key.midi, visible: key.visible && !!key.clip })));
    const visibleByMidi = new Map();
    for (const key of keyStates) {
      const clipped = key.clip;
      key.object.geometry = (capped.has(key.midi) && capGeometry(key)) || key.geometry;
      key.object.visible = key.visible && !!clipped;
      key.object.position.x = key.localX;
      key.object.scale.x = key.scaleX * (clipped?.fraction ?? 0.001);
      key.object.updateWorldMatrix(true, true);
      if (clipped) {
        const bounds = keyBounds(key.object);
        const center = (bounds.min.x + bounds.max.x) / 2;
        placeAtWorldX(key.object, key.object.getWorldPosition(new THREE.Vector3()).x + clipped.center - center);
      }
      visibleByMidi.set(key.midi, key.object.visible);
    }
    for (const label of labelStates) if (visibleByMidi.has(label.midi)) label.object.visible = label.visible && visibleByMidi.get(label.midi);
    for (const bar of bars) {
      const minX = bar.box.min.x + leftDelta, maxX = bar.box.max.x + rightDelta;
      for (let i = 0; i < bar.vertices.length; i++) {
        const { local, world } = bar.vertices[i];
        const clipped = world.clone(); clipped.x = Math.max(minX, Math.min(maxX, world.x));
        const point = bar.object.worldToLocal(clipped);
        bar.position.setXYZ(i, point.x, local.y, local.z);
      }
      bar.position.needsUpdate = true;
      bar.object.geometry.computeBoundingBox(); bar.object.geometry.computeBoundingSphere();
    }
  }
  return { update, dispose() {
    for (const bar of bars) { bar.object.geometry.dispose(); bar.object.geometry = bar.original; }
    for (const { object, original } of screenMaterials) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      object.material = original;
    }
    renderer.localClippingEnabled = originalClipping;
    if (screen) {
      if (previousScreenClip === undefined) delete screen.userData.testerShapeClip;
      else screen.userData.testerShapeClip = previousScreenClip;
    }
    for (const key of keyStates) { key.object.geometry = key.geometry; key.cap?.dispose(); key.object.visible = key.visible; key.object.position.x = key.localX; key.object.scale.x = key.scaleX; }
    for (const label of labelStates) label.object.visible = label.visible;
  } };
}
