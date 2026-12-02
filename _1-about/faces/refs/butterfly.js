import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const ASSET = new URL('../../../assets/butterfly/butterfly-flap.glb', import.meta.url).href;
const clamp = value => Math.max(0, Math.min(1, value));
const WING_SPAN = .08;
const REST_PITCH = Math.PI / 2;
const DISPLAY_PITCH = REST_PITCH + 40 * Math.PI / 180;
const randomBetween = (min, max) => min + Math.random() * (max - min);

function flightPoint(flight, t) {
  const radius = flight.startRadius + (flight.endRadius - flight.startRadius) * t;
  const turn = Math.min(1, t);
  const wander = Math.sin(Math.PI * turn) * (
    flight.wander * Math.sin(2 * Math.PI * flight.wanderCycles * turn + flight.wanderPhase) +
    flight.flutter * Math.sin(2 * Math.PI * flight.flutterCycles * turn + flight.flutterPhase));
  const angle = flight.angle + flight.headingShift * turn + wander;
  return flight.origin.clone()
    .addScaledVector(flight.right, radius * Math.cos(angle))
    .addScaledVector(flight.up, radius * Math.sin(angle));
}

/** A single borrowed-camera, door-triggered visitor. No independent render loop. */
export function createRefsButterfly(THREE, placement, doors, options, loader = new GLTFLoader()) {
  const root = new THREE.Group(); root.name = 'refs.butterfly'; root.userData.refsTransient = true;
  const turn = new THREE.Group(); root.add(turn);
  let current = options, portal = null, scene = null, model = null, mixer = null, action = null;
  let camera = null, canvas = null, cube = null, state = 'loading', elapsed = 0, reduced = false;
  let suspended = false, disposed = false, armed = true;
  let generation = 0, flight = null;
  const listeners = new Set();
  const emit = () => { for (const listener of listeners) listener(state); };
  const setState = next => { if (state !== next) { state = next; emit(); } };
  function disposeRig(rig) {
    const geometries = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
    rig.traverse(node => {
      if (node.geometry) geometries.add(node.geometry);
      for (const material of [node.material].flat().filter(Boolean)) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
      if (node.skeleton) skeletons.add(node.skeleton);
    });
    rig.removeFromParent();
    for (const skeleton of skeletons) skeleton.dispose();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of textures) {
      texture.dispose();
      texture.source?.data?.close?.(); // GLTFLoader may decode the owned image as an ImageBitmap.
    }
  }
  function perch() {
    portal = doors.getPortal(current.butterflyHost);
    if (!scene || !portal) return;
    portal.interiorRoot.add(root);
    root.position.set(0, portal.frontY + .022 - portal.interiorRoot.position.y, 0);
    root.rotation.set(0, 0, 0); root.scale.setScalar(1); turn.rotation.z = 0;
    model.rotation.x = REST_PITCH;
    scene.visible = true;
  }
  function reset() {
    elapsed = 0; flight = null;
    armed = true;
    if (scene) { perch(); scene.visible = current.butterflyEnabled;
      setState(current.butterflyEnabled ? 'perched' : 'disabled'); }
  }
  function launch() {
    if (!scene) return;
    root.updateWorldMatrix(true, false);
    const launchStart = root.getWorldPosition(new THREE.Vector3());
    placement.attach(root);
    if (camera && canvas) {
      camera.updateWorldMatrix(true, false);
      const projected = launchStart.clone().project(camera);
      const cubeWorld = cube?.getWorldPosition(new THREE.Vector3()) ??
        placement.getWorldPosition(new THREE.Vector3());
      const cubeScreen = cubeWorld.project(camera);
      // The origin shares the butterfly's camera depth. Its offset from the
      // actual cube is perpendicular to the flight plane, so increasing this
      // radius also increases the true distance from the cube.
      const origin = new THREE.Vector3(cubeScreen.x, cubeScreen.y, projected.z).unproject(camera);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      const offset = launchStart.clone().sub(origin);
      const x = offset.dot(right), y = offset.dot(up);
      const angle = Math.hypot(x, y) > .001 ? Math.atan2(y, x) : Math.PI / 4;
      const startRadius = Math.hypot(x, y);
      flight = {origin, right, up, angle, startRadius, endRadius: Math.max(startRadius + .1, .1)};
    } else {
      const origin = placement.getWorldPosition(new THREE.Vector3());
      const outward = launchStart.clone().sub(origin).normalize();
      if (outward.lengthSq() < .001) outward.set(1, 0, 0);
      const up = new THREE.Vector3(0, 1, 0);
      const right = outward.clone().cross(up).normalize();
      if (right.lengthSq() < .001) right.set(1, 0, 0);
      flight = {origin, right, up: outward, angle: Math.PI / 2,
        startRadius: launchStart.distanceTo(origin), endRadius: launchStart.distanceTo(origin) + 3};
    }
    Object.assign(flight, {
      duration: randomBetween(1.4, 2.1),
      headingShift: randomBetween(-.55, .55),
      wander: randomBetween(.13, .3), wanderCycles: randomBetween(1.1, 2.1),
      wanderPhase: randomBetween(0, Math.PI * 2),
      flutter: randomBetween(.045, .11), flutterCycles: randomBetween(3, 5),
      flutterPhase: randomBetween(0, Math.PI * 2),
      rollPhase: randomBetween(0, Math.PI * 2)
    });
    // The endpoint includes the new heading, so every flight clears the view.
    if (camera && canvas) for (let i = 0; i < 20; i++) {
      const edge = flightPoint(flight, 1).project(camera);
      if (Math.abs(edge.x) > 1.25 || Math.abs(edge.y) > 1.25) break;
      flight.endRadius *= 1.5;
    }
    elapsed = 0; setState('flying');
  }
  function load() {
    const ticket = ++generation;
    loader.load(ASSET, gltf => {
      if (disposed || ticket !== generation) { disposeRig(gltf.scene); return; }
      scene = gltf.scene;
      model = new THREE.Group(); model.rotation.x = REST_PITCH; model.add(scene);
      turn.add(model);
      model.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3().setFromObject(model);
      const span = Math.max(bounds.getSize(new THREE.Vector3()).x, .001);
      model.scale.setScalar(WING_SPAN / span);
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.copy(center).multiplyScalar(-WING_SPAN / span);
      mixer = new THREE.AnimationMixer(scene);
      if (gltf.animations[0]) { action = mixer.clipAction(gltf.animations[0]); action.play(); mixer.update(0); }
      perch(); scene.visible = current.butterflyEnabled;
      setState(current.butterflyEnabled ? 'perched' : 'disabled');
    }, undefined, () => { if (!disposed && ticket === generation) setState('load failed'); });
  }
  load();
  return {
    root, get status() { return state; }, subscribe(listener) { listeners.add(listener); listener(state); return () => listeners.delete(listener); },
    setViewContext(value) { camera = value?.camera ?? null; canvas = value?.canvas ?? null;
      cube = value?.physicalCube ?? null; },
    configure(next) {
      if (disposed) return;
      const changedHost = next.butterflyHost !== current.butterflyHost;
      current = next;
      root.visible = Boolean(next.cabinetEnabled && next.cabinetFrontEnabled && !next.cabinetCutaway);
      if (!next.butterflyEnabled) { scene && (scene.visible = false); setState('disabled'); return; }
      if (changedHost || state === 'disabled') reset();
      else if (scene && state === 'perched') perch();
    },
    reset,
    setReducedMotion(value) {
      reduced = Boolean(value);
      if (reduced && ['emerging', 'turning', 'flapping', 'flying'].includes(state)) {
        root.removeFromParent(); setState('gone');
      }
    },
    suspend() { suspended = true; }, resume() { suspended = false; },
    update(dt) {
      if (disposed || suspended || !current.butterflyEnabled || !scene) return;
      const door = doors.getState(current.butterflyHost);
      if (!door) return;
      if (state === 'perched') {
        if (!door.openTarget && door.openAmount < .05) armed = true;
        if (armed && door.openTarget && door.openAmount >= .55) {
          armed = false;
          if (reduced) { root.removeFromParent(); setState('gone'); }
          else { elapsed = 0; setState('emerging'); }
        }
      } else if (state === 'emerging' || state === 'turning' || state === 'flapping') {
        if (!door.openTarget) { reset(); return; }
        elapsed += Math.max(0, dt);
        if (state === 'emerging') {
          const t = clamp(elapsed / .22);
          root.position.y = portal.frontY + .022 - portal.interiorRoot.position.y - .055 * t;
          model.rotation.x = REST_PITCH + (DISPLAY_PITCH - REST_PITCH) * t;
          if (t === 1) { elapsed = 0; setState('turning'); }
        } else if (state === 'turning') {
          const t = clamp(elapsed / .46); turn.rotation.z = Math.PI * (t * t * (3 - 2 * t));
          mixer?.update(Math.max(0, dt));
          if (t === 1) { elapsed = 0; setState('flapping'); }
        } else {
          mixer?.update(Math.max(0, dt));
          if (elapsed >= .75) launch();
        }
      } else if (state === 'flying') {
        elapsed += Math.max(0, dt);
        const t = elapsed / flight.duration;
        const world = flightPoint(flight, t);
        root.position.copy(placement.worldToLocal(world));
        root.scale.setScalar(1 + .35 * Math.min(1, t));
        const tangent = flightPoint(flight, t + .003)
          .sub(flightPoint(flight, Math.max(0, t - .003))).normalize();
        tangent.applyQuaternion(placement.getWorldQuaternion(new THREE.Quaternion()).invert());
        root.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tangent.normalize());
        root.rotateOnAxis(new THREE.Vector3(0, -1, 0),
          Math.sin(t * 26 + flight.rollPhase) * .10);
        mixer?.update(Math.max(0, dt));
        if (t >= 1) {
          // A camera move can bring the planned endpoint back into view.
          // Keep moving outward until the complete rig leaves the current view.
          camera?.updateWorldMatrix(true, false);
          root.updateWorldMatrix(true, true);
          const visible = camera && new THREE.Frustum().setFromProjectionMatrix(
            new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
            .intersectsBox(new THREE.Box3().setFromObject(root, true));
          if (!visible) { root.removeFromParent(); setState('gone'); }
        }
      } else if (state === 'gone' && !door.openTarget && door.openAmount < .05) reset();
    },
    dispose() {
      if (disposed) return; disposed = true; ++generation;
      listeners.clear(); action?.stop();
      if (scene) { mixer?.stopAllAction(); mixer?.uncacheRoot(scene); disposeRig(scene); }
      root.removeFromParent();
    }
  };
}
