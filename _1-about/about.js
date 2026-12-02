import { bootstrapPage } from '../_7-shared-scripts/core/bootstrap.js';
import { registerPageSummaryPoints } from '../_7-shared-scripts/core/page-summary.js';
import { ABOUT_MOUNT } from './faces/about/face.js';
import { NOTES_MOUNT } from './notes/notes-face.js';
import { CLOCK_MOUNT } from './faces/clock/face.js';
import { ODD_MOUNT } from './faces/odd/face-runtime.js?v=transport-ticks-1';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { withDraco, deinterleaveGeometry } from '../_7-shared-scripts/scene/gltf-loader.js';
import {installGlbLoadNotice} from '../js/glb-load-notice.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { alignedCubeQuaternion } from './cube-alignment.js';
import { circularizeCubeApertures } from './cube-apertures.mjs';
import { rotateCubeAtOrbitTarget } from './cube-orbit-focus.mjs';
import { applyStartPageMouseControlMode, installStartPageStyleMouseControls, transformResetDuration } from '../_7-shared-scripts/shared-glb-mouse-controls.js';
import { getSharedSettings } from '../_7-shared-scripts/core/settings.js';
import { prefersReducedMotion } from '../_7-shared-scripts/core/motion-preference.js';
import { panelViewport } from '../_7-shared-scripts/core/panel-viewport.js';
import { installViewportFit } from '../_7-shared-scripts/scene/viewport-fit.js';
import { createProjectedOverlapUi, projectModelBounds } from '../_7-shared-scripts/core/projected-overlap-ui.js';
import { resolveTransformResetEasing } from '../_7-shared-scripts/core/transform-easing.js';
import {bindAboutAppearance} from './scene-appearance.js';
import {createFaceRegistry, cubeAssets} from './faces/index.js?v=odd-zip-1';
import {createNotesFace} from './faces/notes/face.js';
import {createAboutStickyAdapter} from './sticky-notes-adapter.js';
import {trackPerformanceRenderer} from '../debug/performance-stats.js';
import {initPanelShell} from '../debug/panel-shell.js';

installGlbLoadNotice(GLTFLoader);

function mountAbout() {
const canvas = document.getElementById('about-cube');
const status = document.getElementById('cube-status');
const faceArrows = document.getElementById('about-face-arrows');
const faceArrowButtons = [...faceArrows.querySelectorAll('[data-face-edge]')];
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (error) {
  console.warn('[about] 3D renderer unavailable; showing the text view.', error);
  canvas.hidden = true;
  document.getElementById('about-fallback').hidden = false;
  document.body.classList.add('about-2d-fallback');
  document.querySelector('.scene-alternative')?.setAttribute('open', '');
  status.classList.add('is-hidden');
  const fallbackNotes = createNotesFace({stage: canvas.parentElement});
  return { suspend: () => fallbackNotes.suspend(), resume: () => fallbackNotes.resume(), dispose: () => fallbackNotes.dispose() };
}
const projectedOverlapUi = createProjectedOverlapUi({root: document,
  targets: '.page-summary-trigger, .header-mouse-controls, .header-gear, .header-beta-label'});
const projectedBoundsBox = new THREE.Box3();
let lastProjectedBoundsUpdate = -Infinity;
let projectedCubeMain = null;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;
const stopPerformanceTracking = trackPerformanceRenderer(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
camera.up.set(0, 1, 0); // Screen reference only; no cube face is classified as top or bottom.
const controls = new OrbitControls(camera, renderer.domElement);
applyStartPageMouseControlMode(controls, { enabled: true, allowRotate: false, allowZoom: true });
controls.mouseButtons.LEFT = -1;
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.2;
controls.zoomSpeed = 0.55;
controls.minPolarAngle = 0;
controls.maxPolarAngle = Math.PI;
const focusRaycaster = new THREE.Raycaster();
focusRaycaster.params.Line.threshold = 0.006;
focusRaycaster.params.Points.threshold = 0.006;
const focusPointer = new THREE.Vector2();
let activeSurfaceFocus = null;
let lastFocusHit = null;
function surfaceFocusForHit(hit) {
  const object = hit.object, instanceId = hit.instanceId;
  object.updateWorldMatrix(true, false);
  const localPoint = object.worldToLocal(hit.point.clone());
  const instanceMatrix = object.isInstancedMesh && Number.isInteger(instanceId) ? new THREE.Matrix4() : null;
  if (instanceMatrix) {
    object.getMatrixAt(instanceId, instanceMatrix);
    localPoint.applyMatrix4(instanceMatrix.clone().invert());
  }
  return {
    point: hit.point.clone(),
    resolve() {
      if (!cube || disposed || !object.parent) return null;
      for (let node = object; node && node !== scene; node = node.parent)
        if (!node.visible) return null;
      object.updateWorldMatrix(true, false);
      const point = localPoint.clone();
      if (instanceMatrix) {
        object.getMatrixAt(instanceId, instanceMatrix);
        point.applyMatrix4(instanceMatrix);
      }
      return object.localToWorld(point);
    }
  };
}
function getFocusHitPoint(event) {
  lastFocusHit = null;
  if (!cube || disposed || suspended) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  focusPointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1);
  focusRaycaster.setFromCamera(focusPointer, camera);
  const hits = focusRaycaster.intersectObjects(cube.children, true);
  for (const hit of hits) {
    let visible = true;
    for (let node = hit.object; node && node !== scene; node = node.parent) {
      if (!node.visible) { visible = false; break; }
    }
    if (!visible) continue;
    const material = Array.isArray(hit.object.material)
      ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
    if (!material?.visible || material.colorWrite === false || material.opacity <= 0.001) continue;
    targetCubeQuaternion.copy(cube.quaternion);
    alignAt = null;
    aligning = false;
    const focus = surfaceFocusForHit(hit);
    lastFocusHit = {focus, name: hit.object.name, x: event.clientX, y: event.clientY};
    return focus;
  }
  return null;
}
function getDefaultFocusPoint() {
  return cube && !disposed ? cube.position.clone() : null;
}
const mouseControls = installStartPageStyleMouseControls({ controls, camera, domElement: renderer.domElement,
  getHitPoint: getFocusHitPoint, getDefaultFocusPoint, focusDurationMs: () => reducedMotion ? 1 : 720,
  pivotOnRightDown: false, handleRightButton: false, interruptFocusOnMiddleDown: true,
  onMiddleDown: () => { activeSurfaceFocus = null; },
  onFocusStart: () => { activeSurfaceFocus = null; },
  onFocusComplete: target => { activeSurfaceFocus = typeof target.resolve === 'function' ? target : null; } });
const ambient=new THREE.HemisphereLight(0xffeee4, 0x17131d, 1.8);scene.add(ambient);
const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(4, 6, 5); scene.add(key);
const fill = new THREE.DirectionalLight(0xc4d5ff, 0.75); fill.position.set(-5, 1, -4); scene.add(fill);
let cube = null;
let apertureCorrection = null;
let appearance=null;
let stickyAdapter=null;
let showCubeShell = true;
const shellMeshes = [];
function applyCubeShellVisibility() {
  for (const mesh of shellMeshes) mesh.visible = showCubeShell;
}
function collectCubeShellMeshes(model) {
  shellMeshes.length = 0;
  model.traverse(node => {
    if (!node.isMesh) return;
    const name = node.userData?.source_object_name || node.name;
    if (/^(?:cube\.main|Trench Pipe [XYZ][+-]|Bevel Highlight (?:Triangles|Wire)|Cube Highlights)(?: Export)?$/i.test(name))
      shellMeshes.push(node);
  });
  applyCubeShellVisibility();
  projectedCubeMain = shellMeshes.find(mesh =>
    /^(?:cube\.main)(?: Export)?$/i.test(mesh.userData?.source_object_name || mesh.name)) || null;
}
function isRendered(node) {
  for (let current = node; current; current = current.parent) if (!current.visible) return false;
  return Boolean(node);
}
let reducedMotion = false;
let centerOnViewport = false;
let unsubscribeSettings = null;
let lastFrameTime = performance.now();
let frameDeltaSeconds = 0;
let settingsViewOffset = 0;
const targetCubeQuaternion = new THREE.Quaternion();
const arrowGeometries = [];
const faceArrowOcclusion = new Map();
let lastArrowOcclusionAt = 0, lastArrowFaceId = null;
let rotatePointer = null;
let alignAt = null;
let aligning = true;
let explicitRotationReset = null;
let entrance = null;
const entranceHome = new THREE.Vector3();
const entranceHomeScale = new THREE.Vector3(1, 1, 1);
let entranceFacesHeld = false;
// Long enough to read as a deliberate reveal, short enough not to keep visitors waiting.
const ENTRANCE_MS = 2000;
let faceSnap=false;
let lockedRotation=false, faceRotation=false, showFaceArrows=false, arrowSpeed=1;
const lockedBase = new THREE.Quaternion();
let lockedYaw=0, lockedTilt=0;
let pointerLockPending = false;
let disposed = false;
let suspended = false;
let failed3D = false;
let frameId = 0;
const assetAbort = new AbortController();
const input = new AbortController();
const ALIGN_DELAY_MS = 350;
const ALIGN_SPEED = 2.2;
let rotationEnvelope = 0;
// Closest zoom as a fraction of the default framing distance, so close-ups stop
// before compressed and low-poly detail reads as soft.
const CLOSEST_ZOOM_FRACTION = .42;
let closestZoomDistance = 0;
let launchClearance = 0, orbitRestoreDistance = null, orbitPushedDistance = null;
const faces = createFaceRegistry({stage: canvas.parentElement,
  focusFace, rotateBy,
  onInputOwnership: owned => { controls.enabled = !owned; } });
const summaryFaces = [
  ['Fish', 'about', () => ABOUT_MOUNT],
  ['Skills', 'skills', () => faces.physicalMount('skills', {normal: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0]})],
  ['About', 'refs', () => faces.physicalMount('refs', faces.get('refs').mount)],
  ['Clock', 'clock', () => CLOCK_MOUNT],
  ['Oddio', 'odd', () => faces.physicalMount('odd', ODD_MOUNT)],
  ['Notes', 'notes', () => faces.physicalMount('notes', NOTES_MOUNT)]
];
const cubeMenu = document.getElementById('about-cube-menu');
const menuTrigger = cubeMenu.querySelector('[data-cube-menu-open]');
const menuPanel = cubeMenu.querySelector('section');
const menuChoices = cubeMenu.querySelector('[data-cube-menu-choices]');
const menuFace = cubeMenu.querySelector('[data-cube-menu-face]');
const faceHeading = cubeMenu.querySelector('[data-cube-menu-heading]');
const faceSettings = cubeMenu.querySelector('[data-cube-menu-settings]');
let selectedMenuFace = null;

function faceIsAvailable(id, snapshot = getSharedSettings().get()) {
  return Boolean(faces.get(id)?.backing && snapshot.about?.[id]?.enabled !== false);
}

const menuEntries = summaryFaces.map(([label, id, mount]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.disabled = true;
  cubeMenu.querySelector('[data-cube-menu-buttons]').append(button);
  button.addEventListener('click', () => {
    const faceMount = mount();
    if (!faceMount || !focusFace(faceMount, { animate: !prefersReducedMotion(), speed: 1 })) return;
    selectedMenuFace = { id, button };
    menuChoices.hidden = true;
    menuFace.hidden = false;
    menuPanel.setAttribute('aria-labelledby', faceHeading.id);
    faceHeading.textContent = label;
    faceSettings.textContent = `${label} settings`;
    faceHeading.focus();
  }, { signal: input.signal });
  return { id, button };
});
function showMenuChoices(returnTo = null) {
  selectedMenuFace = null;
  menuFace.hidden = true;
  menuChoices.hidden = false;
  menuPanel.setAttribute('aria-labelledby', 'about-cube-menu-title');
  const target = returnTo && !returnTo.disabled ? returnTo :
    menuEntries.find(({ button }) => !button.disabled)?.button || cubeMenu.querySelector('[data-cube-menu-close]');
  target.focus();
}
function closeCubeMenu({ restoreFocus = true } = {}) {
  selectedMenuFace = null;
  menuPanel.hidden = true;
  menuTrigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) menuTrigger.focus();
}
function backToCubeMenu() { showMenuChoices(selectedMenuFace?.button); }
function updateCubeMenu(snapshot) {
  for (const { id, button } of menuEntries) button.disabled = !faceIsAvailable(id, snapshot);
  if (!selectedMenuFace?.button.disabled) return;
  if (menuFace.contains(document.activeElement)) backToCubeMenu();
  else closeCubeMenu({ restoreFocus: false });
}
menuTrigger.addEventListener('click', () => {
  if (!menuPanel.hidden) { closeCubeMenu(); return; }
  menuPanel.hidden = false;
  menuTrigger.setAttribute('aria-expanded', 'true');
  showMenuChoices();
}, { signal: input.signal });
cubeMenu.querySelector('[data-cube-menu-close]').addEventListener('click', closeCubeMenu, { signal: input.signal });
cubeMenu.querySelector('[data-cube-menu-back]').addEventListener('click', backToCubeMenu, { signal: input.signal });
faceSettings.addEventListener('click', () => {
  if (selectedMenuFace) initPanelShell().openSettings(selectedMenuFace.id, { opener: faceSettings });
}, { signal: input.signal });
cubeMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || menuPanel.hidden) return;
  event.preventDefault();
  if (selectedMenuFace) backToCubeMenu();
  else closeCubeMenu();
}, { signal: input.signal });
const unregisterSummary = registerPageSummaryPoints('about', summaryFaces.map(([label, id, mount]) => ({
  label,
  ready: () => Boolean(cube && !disposed && !suspended && !failed3D && faceIsAvailable(id) && mount()),
  run: options => { const face = faces.get(id); if (face?.backing) focusFace(mount(), options); }
})));
if (location.hostname === '127.0.0.1' && new URLSearchParams(location.search).has('review'))
  window.__aboutSkillsReview = { get assembly() { return faces.get('skills').assembly; }, faces, get cube() { return cube; }, camera, renderer,
    get frameId() { return frameId; }, get rotationEnvelope() { return rotationEnvelope; }, get apertureCorrection() { return apertureCorrection; }, controls, get notes() { return faces.get('notes').runtime; },
    get focusReview() {
      const bounds = canvas.getBoundingClientRect();
      const project = point => {
        if (!point) return null;
        const ndc = point.clone().project(camera);
        return {x: bounds.left + (ndc.x + 1) * bounds.width / 2,
          y: bounds.top + (1 - ndc.y) * bounds.height / 2};
      };
      const anchor = project(lastFocusHit?.focus.resolve());
      const target = project(controls.target);
      return {object: lastFocusHit?.name || null, pointer: lastFocusHit ? {x: lastFocusHit.x, y: lastFocusHit.y} : null,
        anchor, target, active: Boolean(activeSurfaceFocus),
        errorPixels: anchor && target ? Math.hypot(anchor.x - target.x, anchor.y - target.y) : null};
    }, cullFaces: () => cullTurnedAwayFaces(), suspend, resume, dispose };
function focusFace(mount, poiOptions = null) {
  if (!cube || disposed || suspended) return false;
  finishEntrance();
  explicitRotationReset = null;
  faces.endGestures();
  stopCubeRotation();
  mouseControls.startFocusAnimation(getDefaultFocusPoint(), poiOptions ? {
    durationMs: poiOptions.animate && !reducedMotion ? Math.round(700 / poiOptions.speed) : 1
  } : {});
  targetCubeQuaternion.copy(quaternionForFace(mount));
  resetLockedRotation();
  alignAt = null; aligning = true;
  if (poiOptions) {
    const duration = poiOptions.animate && !reducedMotion ? Math.round(700 / poiOptions.speed) : 0;
    explicitRotationReset = duration ? {from: cube.quaternion.clone(), to: targetCubeQuaternion.clone(),
      start: performance.now(), duration, easingId: 'inOutCubic', poi: true} : null;
    if (!duration) rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.copy(targetCubeQuaternion));
  }
  return true;
}
function resetLockedRotation() {
  lockedBase.copy(targetCubeQuaternion);
  lockedYaw = lockedTilt = 0;
}
function lockedFaceQuaternion(rotation) {
  const cameraRotation = camera.getWorldQuaternion(new THREE.Quaternion());
  const towardCamera = new THREE.Vector3(0, 0, 1).applyQuaternion(cameraRotation);
  const sideNormals = [
    new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)
  ];
  const normal = sideNormals.reduce((best, axis) =>
    axis.clone().applyQuaternion(rotation).dot(towardCamera) > best.clone().applyQuaternion(rotation).dot(towardCamera)
      ? axis : best);
  // Local +Y is the cube's vertical axis: Notes has +Y up and Clock sits at -Y.
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, normal).normalize();
  const localUp = new THREE.Vector3().crossVectors(normal, right).normalize();
  const localBasis = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, localUp, normal));
  return cameraRotation.multiply(localBasis.invert()).normalize();
}
function quaternionForFace(mount) {
  const normal = camera.getWorldPosition(new THREE.Vector3()).sub(controls.target).normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right).normalize();
  const world = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
  const local = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...mount.right), new THREE.Vector3(...mount.up), new THREE.Vector3(...mount.normal)));
  return world.multiply(local.invert());
}
function holdEntranceFaces() {
  if (entranceFacesHeld) return;
  entranceFacesHeld = true;
  faces.suspend();
}
function releaseEntranceFaces() {
  if (!entranceFacesHeld) return;
  entranceFacesHeld = false;
  if (!suspended && !failed3D && !disposed) faces.resume();
}
function finishEntrance() {
  if (!entrance || entrance.finishing) return;
  releaseEntranceFaces();
  entrance = {finishing: true, start: performance.now(), duration: reducedMotion ? 0 : 260,
    fromPosition: cube.position.clone(), fromScale: cube.scale.clone()};
  targetCubeQuaternion.copy(cube.quaternion);
}
function animateEntrance(now) {
  if (!entrance) return false;
  const t = Math.min(1, (now - entrance.start) / (entrance.duration || 1));
  const eased = t * t * (3 - 2 * t);
  if (entrance.finishing) {
    cube.position.lerpVectors(entrance.fromPosition, entranceHome, eased);
    cube.scale.lerpVectors(entrance.fromScale, entranceHomeScale, eased);
  } else {
    const lift = 1 - Math.pow(1 - t, 3);
    cube.position.copy(entranceHome).addScaledVector(camera.up, -entrance.offset * (1 - lift));
    cube.scale.copy(entranceHomeScale).multiplyScalar(.012 + .988 * lift);
    // Rotate around the cube's body diagonal, which passes through opposite
    // corners, and ease back to the intended face orientation.
    const spin = new THREE.Quaternion().setFromAxisAngle(entrance.axis,
      Math.PI * 2 * (1 - eased));
    cube.quaternion.copy(entrance.target).multiply(spin);
  }
  cube.updateMatrixWorld(true);
  if (t >= 1) {
    cube.position.copy(entranceHome);
    cube.scale.copy(entranceHomeScale);
    if (!entrance.finishing) {
      cube.quaternion.copy(entrance.target);
      targetCubeQuaternion.copy(cube.quaternion);
    }
    entrance = null;
    releaseEntranceFaces();
  }
  return true;
}
function applySettings(snapshot) {
  const nextSnap=Boolean(snapshot?.cube?.faceSnap);
  if(faceSnap!==nextSnap){faceSnap=nextSnap;alignAt=nextSnap?performance.now()+ALIGN_DELAY_MS:null;if(!nextSnap)aligning=false;}
  const nextLocked = Boolean(snapshot?.cube?.lockedRotation);
  const nextFaceRotation = Boolean(snapshot?.cube?.faceRotation);
  if (nextLocked !== lockedRotation) {
    lockedRotation = nextLocked;
    if (lockedRotation && cube) targetCubeQuaternion.copy(lockedFaceQuaternion(cube.quaternion));
    resetLockedRotation();
  }
  if (nextFaceRotation !== faceRotation) {
    faceRotation = nextFaceRotation;
    if (cube) {
      // Both transitions take over immediately, including an in-flight arrow or POI turn.
      explicitRotationReset = null;
      targetCubeQuaternion.copy(cube.quaternion);
      if (faceRotation) targetCubeQuaternion.copy(alignedCubeQuaternion(cube.quaternion, camera.getWorldQuaternion(new THREE.Quaternion())));
      alignAt = null; aligning = faceRotation; resetLockedRotation();
    }
  }
  showFaceArrows = faceRotation && Boolean(snapshot?.cube?.faceArrows);
  arrowSpeed = Number(snapshot?.cube?.arrowSpeed) || 1;
  faceArrows.hidden = !showFaceArrows || !cube || suspended || failed3D;
  reducedMotion = prefersReducedMotion();
  if (reducedMotion && entrance && cube) {
    cube.position.copy(entranceHome);
    cube.scale.copy(entranceHomeScale);
    cube.quaternion.copy(entrance.target || targetCubeQuaternion);
    targetCubeQuaternion.copy(cube.quaternion);
    entrance = null;
    releaseEntranceFaces();
  }
  centerOnViewport = Boolean(snapshot?.about?.centerOnViewport);
  if (canvas.parentElement) resize();
  showCubeShell = snapshot?.cube?.showShell !== false;
  applyCubeShellVisibility();
  faces.applySettings(snapshot);
  updateCubeMenu(snapshot);
  if ((reducedMotion || (snapshot?.interaction?.animateResets === false && !explicitRotationReset?.poi)) && cube && explicitRotationReset) {
    explicitRotationReset = null;
    rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.copy(targetCubeQuaternion));
    frameDeltaSeconds = 0; alignVisibleArrows();
  } else if (reducedMotion && cube) {
    rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.copy(targetCubeQuaternion));
    frameDeltaSeconds = 0; alignVisibleArrows();
  }
}
const aboutSettings = getSharedSettings();
unsubscribeSettings = aboutSettings.subscribe(applySettings, { immediate: true });
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
  if (reducedMotion !== prefersReducedMotion()) applySettings(aboutSettings.get());
}, { signal: input.signal });

function getUvAxes(mesh) {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const index = geometry.index;
  const arrowGroup = Array.isArray(mesh.material)
    ? geometry.groups.find((group) => mesh.material[group.materialIndex]?.name === 'arrow')
    : mesh.material?.name === 'arrow' ? { start: 0, count: index?.count || 0 } : null;
  if (!position || !uv || !index || !arrowGroup) return null;
  for (let offset = arrowGroup.start; offset < arrowGroup.start + arrowGroup.count; offset += 3) {
    const a = index.getX(offset), b = index.getX(offset + 1), c = index.getX(offset + 2);
    const p0 = new THREE.Vector3().fromBufferAttribute(position, a);
    const p1 = new THREE.Vector3().fromBufferAttribute(position, b);
    const p2 = new THREE.Vector3().fromBufferAttribute(position, c);
    const uv0 = new THREE.Vector2().fromBufferAttribute(uv, a);
    const uv1 = new THREE.Vector2().fromBufferAttribute(uv, b);
    const uv2 = new THREE.Vector2().fromBufferAttribute(uv, c);
    const edge1 = p1.sub(p0), edge2 = p2.sub(p0);
    const du1 = uv1.x - uv0.x, dv1 = uv1.y - uv0.y;
    const du2 = uv2.x - uv0.x, dv2 = uv2.y - uv0.y;
    const determinant = du1 * dv2 - du2 * dv1;
    if (Math.abs(determinant) < 0.00001) continue;
    const localU = edge1.clone().multiplyScalar(dv2).sub(edge2.clone().multiplyScalar(dv1)).multiplyScalar(1 / determinant).normalize();
    const localV = edge2.clone().multiplyScalar(du1).sub(edge1.clone().multiplyScalar(du2)).multiplyScalar(1 / determinant).normalize();
    return { localU, localV, localNormal: new THREE.Vector3().crossVectors(localU, localV).normalize() };
  }
  return null;
}
function hasMaterialNamed(mesh, name) {
  const materials = Array.isArray(mesh?.material) ? mesh.material : [mesh?.material];
  return materials.some((material) => material?.name === name);
}
function prepareArrowGeometries(model) {
  model.updateMatrixWorld(true);
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const axes = getUvAxes(mesh);
    if (!axes) return;
    if (!hasMaterialNamed(mesh, 'arrow')) return;
    mesh.geometry.computeBoundingBox();
    // Arrow primitives have their own local origin; rotate the vertices around that
    // primitive's center so the authored plate and the arrow's placement never drift.
    const centerInArrowSpace = mesh.geometry.boundingBox?.getCenter(new THREE.Vector3());
    if (!centerInArrowSpace) return;
    const position = mesh.geometry.getAttribute('position');
    arrowGeometries.push({
      mesh,
      center: centerInArrowSpace,
      localU: axes.localU,
      localV: axes.localV,
      localNormal: axes.localNormal,
      positions: position.array.slice(),
      angle: 0
    });
  });
}
function alignVisibleArrows() {
  if (!cube) return;
  cube.updateMatrixWorld(true);
  const viewDirection = camera.getWorldDirection(new THREE.Vector3()).normalize();
  const screenUp = new THREE.Vector3(0, 1, 0).projectOnPlane(viewDirection).normalize();
  arrowGeometries.forEach((arrow) => {
    const { mesh, center, localU, localNormal } = arrow;
    const worldQuaternion = mesh.getWorldQuaternion(new THREE.Quaternion());
    const normal = localNormal.clone().applyQuaternion(worldQuaternion).normalize();
    // The baked arrow graphic points along its U axis, not its texture-V axis.
    const arrowUp = localU.clone().negate().applyQuaternion(worldQuaternion).normalize();
    const desiredUp = screenUp.clone().projectOnPlane(normal);
    if (desiredUp.lengthSq() < 0.0001) return;
    desiredUp.normalize();
    const targetAngle = Math.atan2(normal.dot(new THREE.Vector3().crossVectors(arrowUp, desiredUp)), arrowUp.dot(desiredUp));
    const speed = 5;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-speed * frameDeltaSeconds);
    const difference = Math.atan2(Math.sin(targetAngle - arrow.angle), Math.cos(targetAngle - arrow.angle));
    arrow.angle += reducedMotion ? difference : THREE.MathUtils.clamp(difference * blend, -2.6 * frameDeltaSeconds, 2.6 * frameDeltaSeconds);
    const position = mesh.geometry.getAttribute('position');
    const vertex = new THREE.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromArray(arrow.positions, i * 3).sub(center).applyAxisAngle(localNormal, arrow.angle).add(center);
      position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
    position.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  });
}

function physicalFaceMounts() {
  return summaryFaces.map(([label, id, getMount]) => ({label, id, mount: getMount()})).filter(face => face.mount);
}
function frontFace(rotation = targetCubeQuaternion) {
  const towardCamera = camera.position.clone().sub(controls.target).normalize();
  return physicalFaceMounts().reduce((best, face) => {
    const score = new THREE.Vector3(...face.mount.normal).applyQuaternion(rotation).dot(towardCamera);
    return !best || score > best.score ? {...face, score} : best;
  }, null);
}
function adjacentFace(face, edge) {
  if (!face) return null;
  const axis = edge === 'left' || edge === 'right' ? face.mount.right : face.mount.up;
  const direction = new THREE.Vector3(...axis).multiplyScalar(edge === 'left' || edge === 'down' ? -1 : 1);
  return physicalFaceMounts().filter(other => other.id !== face.id).reduce((best, other) => {
    const score = new THREE.Vector3(...other.mount.normal).dot(direction);
    return !best || score > best.score ? {...other, score} : best;
  }, null);
}
function turnToAdjacentFace(edge, duration = 0) {
  if (!cube || disposed || suspended) return;
  const next = adjacentFace(frontFace(), edge);
  if (!next || next.score < .7) return;
  finishEntrance();
  explicitRotationReset = null;
  targetCubeQuaternion.copy(quaternionForFace(next.mount));
  alignAt = null; aligning = true; resetLockedRotation();
  if (duration > 0) explicitRotationReset = {from: cube.quaternion.clone(), to: targetCubeQuaternion.clone(),
    start: performance.now(), duration, easingId: 'inOutCubic', poi: true};
  else if (reducedMotion) rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.copy(targetCubeQuaternion));
}
function updateFaceArrows() {
  const visible = showFaceArrows && !selectedMenuFace && cube && !disposed && !suspended && !failed3D && !entrance && !explicitRotationReset;
  faceArrows.hidden = !visible;
  if (!visible) return;
  const face = frontFace(cube.quaternion);
  if (!face || face.score < .92) { faceArrowButtons.forEach(button => { button.hidden = true; }); return; }
  const now = performance.now();
  const checkOcclusion = face.id !== lastArrowFaceId || now - lastArrowOcclusionAt > 80;
  if (checkOcclusion) { lastArrowFaceId = face.id; lastArrowOcclusionAt = now; }
  const rect = canvas.getBoundingClientRect();
  const stageRect = faceArrows.getBoundingClientRect();
  const center = new THREE.Vector3(...(face.mount.center || new THREE.Vector3(...face.mount.normal).multiplyScalar(1.015).toArray()));
  const normal = new THREE.Vector3(...face.mount.normal);
  const raycaster = new THREE.Raycaster();
  for (const button of faceArrowButtons) {
    const edge = button.dataset.faceEdge;
    const next = adjacentFace(face, edge);
    const basis = new THREE.Vector3(...(edge === 'left' || edge === 'right' ? face.mount.right : face.mount.up));
    basis.multiplyScalar(edge === 'left' || edge === 'down' ? -1 : 1);
    const anchor = center.clone().addScaledVector(basis, .90).addScaledVector(normal, .055);
    cube.localToWorld(anchor);
    const ndc = anchor.clone().project(camera);
    const distance = anchor.distanceTo(camera.position);
    raycaster.setFromCamera(ndc, camera);
    raycaster.far = Math.max(0, distance - .035);
    if (checkOcclusion) faceArrowOcclusion.set(edge, raycaster.intersectObjects(cube.children, true).some(hit => {
      for (let node = hit.object; node && node !== cube; node = node.parent) if (!node.visible) return false;
      const material = Array.isArray(hit.object.material)
        ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
      return material?.visible !== false && material?.colorWrite !== false &&
        (material?.opacity ?? 1) > .2;
    }));
    const occluded = faceArrowOcclusion.get(edge);
    button.hidden = !next || next.score < .7 || occluded || ndc.z < -1 || ndc.z > 1 ||
      ndc.x < -.98 || ndc.x > .98 || ndc.y < -.98 || ndc.y > .98;
    if (!button.hidden) {
      button.style.left = `${rect.left - stageRect.left + (ndc.x + 1) * rect.width / 2}px`;
      button.style.top = `${rect.top - stageRect.top + (1 - ndc.y) * rect.height / 2}px`;
      button.setAttribute('aria-label', `Show ${next.label} face`);
    }
  }
}
faceArrows.addEventListener('click', event => {
  const button = event.target.closest('[data-face-edge]');
  if (!button || button.hidden || !showFaceArrows) return;
  faces.endGestures({preserveModes:true});
  turnToAdjacentFace(button.dataset.faceEdge, reducedMotion ? 0 : Math.round(640 / arrowSpeed));
}, {signal: input.signal});

// The cube owns right-button gestures. Keep OrbitControls from trying to
// capture the same pointer, especially during a rapid double-click.
canvas.addEventListener('pointerdown', event => {
  if (entrance && event.isTrusted) finishEntrance();
  if (event.button === 2) event.stopImmediatePropagation();
}, { capture: true, signal: input.signal });
canvas.addEventListener('wheel', () => finishEntrance(), {passive: true, signal: input.signal});
canvas.addEventListener('mousedown', (event) => {
  if (event.button !== 2 || !cube || selectedMenuFace) return;
  explicitRotationReset = null;
  mouseControls.cancelFocusAnimation();
  faces.endGestures({preserveModes:true});
  event.preventDefault();
  // A new drag interrupts settling immediately without jumping to its destination.
  targetCubeQuaternion.copy(cube.quaternion);
  alignAt = null;
  aligning = false;
  rotatePointer = { x: event.clientX, y: event.clientY, moved: false, axisX: 0, axisY: 0,
    intent: null, crossDrift: 0, faceDX: 0, faceDY: 0 };
  // Native pointer lock supplies unlimited relative motion, hides the cursor,
  // and restores its pre-lock position when released. Fall back to capture if denied.
  try {
    pointerLockPending = typeof canvas.requestPointerLock === 'function';
    const request = canvas.requestPointerLock?.();
    request?.then?.(() => { if (disposed && document.pointerLockElement === canvas) document.exitPointerLock(); })
      ?.catch?.(() => { pointerLockPending = false; });
  } catch { pointerLockPending = false; /* Keep visible dragging available. */ }
}, { signal: input.signal });
function rotateBy(dx, dy) {
  finishEntrance();
  explicitRotationReset = null;
  dx = THREE.MathUtils.clamp(dx, -22, 22);
  dy = THREE.MathUtils.clamp(dy, -22, 22);
  if (faceRotation) {
    if (!rotatePointer) turnToAdjacentFace(Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'left' : 'right' : dy > 0 ? 'up' : 'down');
    else {
      rotatePointer.faceDX += dx; rotatePointer.faceDY += dy;
      if (Math.max(Math.abs(rotatePointer.faceDX), Math.abs(rotatePointer.faceDY)) >= 44) {
        const edge = Math.abs(rotatePointer.faceDX) >= Math.abs(rotatePointer.faceDY)
          ? rotatePointer.faceDX > 0 ? 'left' : 'right' : rotatePointer.faceDY > 0 ? 'up' : 'down';
        rotatePointer.faceDX = rotatePointer.faceDY = 0;
        turnToAdjacentFace(edge);
      }
    }
    return;
  }
  if (lockedRotation) {
    lockedYaw += dx * .0045;
    lockedTilt = THREE.MathUtils.clamp(lockedTilt + dy * .0035, -Math.PI / 2, Math.PI / 2);
    const yaw = new THREE.Quaternion().setFromAxisAngle(camera.up, lockedYaw);
    const cameraRight = new THREE.Vector3().crossVectors(camera.getWorldDirection(new THREE.Vector3()), camera.up).normalize();
    const tilt = new THREE.Quaternion().setFromAxisAngle(cameraRight, lockedTilt);
    targetCubeQuaternion.copy(lockedBase).premultiply(yaw).premultiply(tilt).normalize();
    return;
  }
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * 0.0045);
  const cameraRight = new THREE.Vector3().crossVectors(camera.getWorldDirection(new THREE.Vector3()), camera.up).normalize();
  const pitch = new THREE.Quaternion().setFromAxisAngle(cameraRight, dy * 0.0035);
  targetCubeQuaternion.premultiply(yaw).premultiply(pitch).normalize();
}
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', 'About cube. Drag the right mouse button to rotate, or double-click it to true the nearest face. Click the middle mouse button to focus, drag it to pan, or double-click it to return to the default focus; scroll to zoom. Press L or R to turn left or right, U or D to turn up or down.');
canvas.setAttribute('aria-keyshortcuts', 'L R U D');
window.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  if (disposed || suspended || !cube || selectedMenuFace || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  if (event.target?.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) return;
  if (document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return;
  const movement = { l: [-22, 0], r: [22, 0], u: [0, -22], d: [0, 22] }[event.key.toLowerCase()];
  if (!movement) return;
  event.preventDefault();
  faces.endGestures({preserveModes:true});
  rotateBy(...movement);
  alignAt = faceSnap?performance.now() + ALIGN_DELAY_MS:null;
}, { signal: input.signal });
// Use one mouse-event stream for both modes. Cancelling pointerdown can suppress
// compatibility mouse events, leaving pointer lock active with no rotation input.
window.addEventListener('mousemove', (event) => {
  if (!rotatePointer) return;
  const locked = document.pointerLockElement === canvas;
  // Locked motion may report buttons=0 during the browser's lock transition.
  // Actual mouseup, Escape, blur and visibility loss end the drag explicitly.
  if (!locked && !pointerLockPending && !(event.buttons & 2)) { stopCubeRotation(); return; }
  const dx = locked ? event.movementX : event.clientX - rotatePointer.x;
  const dy = locked ? event.movementY : event.clientY - rotatePointer.y;
  if(Math.abs(dx)+Math.abs(dy)>2)rotatePointer.moved=true;
  rotatePointer.x = event.clientX;
  rotatePointer.y = event.clientY;
  let x = dx, y = dy;
  if (!lockedRotation && !faceRotation && rotatePointer.intent !== 'free') {
    rotatePointer.axisX += dx; rotatePointer.axisY += dy;
    if (!rotatePointer.intent && Math.hypot(rotatePointer.axisX, rotatePointer.axisY) >= 8)
      rotatePointer.intent = Math.abs(rotatePointer.axisX) > Math.abs(rotatePointer.axisY) * 1.8 ? 'horizontal' :
        Math.abs(rotatePointer.axisY) > Math.abs(rotatePointer.axisX) * 1.8 ? 'vertical' : 'free';
    if (rotatePointer.intent === 'horizontal') {
      rotatePointer.crossDrift += dy; y = 0;
      if (Math.abs(rotatePointer.crossDrift) > 18) { y = rotatePointer.crossDrift - Math.sign(rotatePointer.crossDrift) * 18; rotatePointer.intent = 'free'; }
    } else if (rotatePointer.intent === 'vertical') {
      rotatePointer.crossDrift += dx; x = 0;
      if (Math.abs(rotatePointer.crossDrift) > 18) { x = rotatePointer.crossDrift - Math.sign(rotatePointer.crossDrift) * 18; rotatePointer.intent = 'free'; }
    } else if (!rotatePointer.intent) x = y = 0;
  }
  rotateBy(x, y);
}, { capture: true, signal: input.signal });
function stopCubeRotation() {
  if (!rotatePointer) return;
  rotatePointer = null;
  alignAt = faceSnap?performance.now() + ALIGN_DELAY_MS:null;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
let lastRightClick=0;
function finishRightClick(event){
  if(event.button!==2)return;
  const wasClick=Boolean(rotatePointer&&!rotatePointer.moved);
  stopCubeRotation();
  if(!wasClick)return;
  const now=performance.now();
  if(now-lastRightClick<420&&cube){
    lastRightClick=0;alignAt=null;aligning=true;
    targetCubeQuaternion.copy(alignedCubeQuaternion(cube.quaternion,camera.getWorldQuaternion(new THREE.Quaternion())));
    resetLockedRotation();
    const duration = transformResetDuration('rotation', 560);
    const easingId = getSharedSettings().get().interaction.rotationResetEasing;
    explicitRotationReset = duration ? {from:cube.quaternion.clone(),to:targetCubeQuaternion.clone(),start:now,duration,easingId} : null;
    if (!duration) rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.copy(targetCubeQuaternion));
    event.preventDefault();
  }else lastRightClick=now;
}
window.addEventListener('mouseup', finishRightClick, { capture: true, signal: input.signal });
window.addEventListener('pointerup', finishRightClick, { capture: true, signal: input.signal });
window.addEventListener('blur', stopCubeRotation, { signal: input.signal });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { projectedOverlapUi.update(null); stopCubeRotation(); faces.suspend(); if (frameId) cancelAnimationFrame(frameId); frameId = 0; }
  else if (!suspended && !disposed) { projectedOverlapUi.update(null); lastProjectedBoundsUpdate = -Infinity; faces.resume(); if (!failed3D) { lastFrameTime = performance.now(); if (!frameId) frameId = requestAnimationFrame(render); } }
}, { signal: input.signal });
document.addEventListener('pointerlockchange', () => {
  pointerLockPending = false;
  if (document.pointerLockElement === canvas) {
    if (!rotatePointer) document.exitPointerLock();
  } else if (rotatePointer) stopCubeRotation();
}, { signal: input.signal });
document.addEventListener('pointerlockerror', () => { pointerLockPending = false; }, { signal: input.signal });

function resize() {
  const headerBottom = Math.max(0, Math.ceil(document.querySelector('.about-header')?.getBoundingClientRect().bottom || 0));
  canvas.parentElement.style.setProperty('--about-viewport-top', `${headerBottom}px`);
  canvas.parentElement.style.setProperty('--about-scene-top', `${document.body.dataset.headerLayout === 'legacy' && !centerOnViewport ? headerBottom : 0}px`);
  const width = canvas.clientWidth || window.innerWidth, height = canvas.clientHeight || window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  updateZoomLimit();
}
function frameBesideSettings() {
  const bounds = canvas.getBoundingClientRect();
  const width = bounds.width, height = bounds.height;
  if (!width || !height) return;
  const panelSpace = panelViewport(canvas);
  settingsViewOffset = panelViewport(canvas, {includeNavigation: true}).offsetX;
  const shift = `${settingsViewOffset}px`;
  if (canvas.parentElement.style.getPropertyValue('--notes-settings-shift') !== shift)
    canvas.parentElement.style.setProperty('--notes-settings-shift', shift);
  const notesLayout = faces.get('notes').frameLayout({bounds, availableLeft:panelSpace.left, availableRight:panelSpace.right});
  const aboutLayout = faces.get('about').frameLayout({bounds, availableRight:panelSpace.right-panelSpace.left});
  const skillsLayout = faces.get('skills').frameLayout({bounds, availableRight:panelSpace.right});
  const viewOffset = centerOnViewport ? settingsViewOffset : skillsLayout ? skillsLayout.offset-panelSpace.left/2 : notesLayout?.offset ?? settingsViewOffset;
  const viewOffsetY = notesLayout?.offsetY ?? 0;
  const zoom = notesLayout?.zoom ?? skillsLayout?.zoom ?? aboutLayout?.zoom ?? 1;
  const nextClearance = skillsLayout?.launchClearance ?? 0;
  const zoomChanged = Math.abs(camera.zoom - zoom) > .00001;
  if (zoomChanged) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
  if (Math.abs(launchClearance-nextClearance) > .00001 || zoomChanged) {
    const previousDistance = camera.position.distanceTo(controls.target);
    const entering = !launchClearance && nextClearance > 0;
    const exiting = launchClearance > 0 && !nextClearance;
    launchClearance = nextClearance;
    updateZoomLimit();
    if (entering && previousDistance < controls.minDistance - .001) {
      orbitRestoreDistance = previousDistance;
      orbitPushedDistance = camera.position.distanceTo(controls.target);
    }
    if (exiting) {
      const currentDistance = camera.position.distanceTo(controls.target);
      if (orbitRestoreDistance !== null && Math.abs(currentDistance-orbitPushedDistance) < .06) {
        camera.position.sub(controls.target).setLength(Math.max(controls.minDistance,orbitRestoreDistance)).add(controls.target);
        controls.update();
      }
      orbitRestoreDistance = orbitPushedDistance = null;
    }
  }
  if (viewOffset === 0 && viewOffsetY === 0) {
    if (camera.view?.enabled) camera.clearViewOffset();
  } else if (!camera.view?.enabled || Math.abs(camera.view.offsetX - viewOffset) > .01 || Math.abs(camera.view.offsetY - viewOffsetY) > .01 ||
      camera.view.fullWidth !== width || camera.view.fullHeight !== height) {
    camera.setViewOffset(width, height, viewOffset, viewOffsetY, width, height);
  }
}
function updateZoomLimit() {
  if (!rotationEnvelope) return;
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov * .5)) / camera.zoom;
  // Keep the entire near-plane rectangle outside the rotation envelope.
  const nearCorner = camera.near * Math.sqrt(1 + tangent * tangent * (1 + camera.aspect * camera.aspect));
  controls.minDistance = Math.max(closestZoomDistance, rotationEnvelope + nearCorner + .025) + launchClearance;
  controls.update();
}
function frameModel(model) {
  const box = new THREE.Box3().setFromObject(model);
  const center = model.position.clone();
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;
  const inverse = model.matrixWorld.clone().invert(), point = new THREE.Vector3(), matrix = new THREE.Matrix4();
  rotationEnvelope = 0;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      rotationEnvelope = Math.max(rotationEnvelope, point.length());
    }
  });
  // Covers the full carriage travel as well as every original static vertex.
  rotationEnvelope += .08;
  const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov * .5)) * Math.min(1, camera.aspect));
  const distance = Math.max(radius / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 2.25,
    rotationEnvelope / Math.sin(halfFov) * 1.06);
  controls.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(0.88, 0.48, 1).normalize().multiplyScalar(distance));
  controls.maxDistance = distance * 1.85;
  closestZoomDistance = distance * CLOSEST_ZOOM_FRACTION;
  updateZoomLimit();
  controls.update();
}
function disposeModel(model) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  model?.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [object.material].flat().filter(Boolean)) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  const images = new Set();
  textures.forEach(texture => { const image = texture.source?.data || texture.image; if (image?.close) images.add(image); texture.dispose(); });
  images.forEach(image => image.close());
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}
function showFallback() {
  if (disposed) return;
  failed3D = true;
  releaseEntranceFaces();
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  faces.suspend();
  canvas.hidden = true;
  cubeMenu.hidden = true;
  document.getElementById('about-fallback').hidden = false;
  document.body.classList.add('about-2d-fallback');
  status.classList.add('is-hidden');
  faces.detach();
  stickyAdapter?.dispose(); stickyAdapter=null;
}
async function loadCube() {
  let gltf;
  try {
    const metadataUrl = cubeAssets.metadata;
    const modelUrl = cubeAssets.model;
    const response = await fetch(metadataUrl, { signal: assetAbort.signal });
    if (!response.ok) throw new Error(`Skills metadata HTTP ${response.status}`);
    const manifest = await response.json();
    if (disposed) return;
    gltf = await withDraco(new GLTFLoader()).loadAsync(modelUrl.href);
    if (disposed) { disposeModel(gltf.scene); return; }
    cube = deinterleaveGeometry(gltf.scene); faceCulling = null;
    apertureCorrection = circularizeCubeApertures(cube);
    collectCubeShellMeshes(cube);
    document.body.dataset.hasGlb = 'true';
    targetCubeQuaternion.copy(cube.quaternion);
    prepareArrowGeometries(cube);
    cube.visible = false;
    scene.add(cube);
    appearance=bindAboutAppearance(cube,[ambient,key,fill]);
    frameModel(cube);
    viewportFit.setReferenceAspect(Math.min(1, camera.aspect));
    const facesReady = faces.attach({cube, gltf, manifest, renderer, camera, controls, canvas});
    holdEntranceFaces();
    let stickyControlsBeforeDialog = true;
    stickyAdapter = createAboutStickyAdapter({scene,cube,gltf,camera,canvas,onInputOwnership: owned => {
      if (owned) { stickyControlsBeforeDialog=controls.enabled; controls.enabled=false; }
      else controls.enabled=stickyControlsBeforeDialog;
    }});
    const assembly = faces.get('skills').assembly;
    // Include each skill card's orientation, Clicked morph, ripple and configured juts.
    for (const panel of assembly.motion.panels.values()) {
      rotationEnvelope = Math.max(rotationEnvelope, panel.center.clone().add(assembly.rig.lift).length() + panel.radius);
    }
    updateZoomLimit();
    // Wait only for the face the cube opens on; the others keep loading behind
    // it (held suspended until the entrance ends) instead of delaying it.
    const requestedFace = new URLSearchParams(location.search).get('face');
    const firstFace = requestedFace || 'refs', loadedScene = gltf.scene;
    void facesReady.then(() => {
      if (!disposed && cube === loadedScene) faces.applySettings(getSharedSettings().get());
    }, error => { if (!disposed && cube === loadedScene) showCubeFailure(error); });
    await (facesReady.byFace?.get(firstFace) ?? Promise.resolve());
    if (disposed || cube !== gltf.scene) return;
    await precompileCube();
    if (disposed || cube !== gltf.scene) return;
    cube.visible = true;
    faces.applySettings(getSharedSettings().get());
    updateCubeMenu(getSharedSettings().get());
    cubeMenu.hidden = false;
    const refsMount = faces.physicalMount('refs', faces.get('refs').mount);
    if (refsMount && !requestedFace) {
      const target = quaternionForFace(refsMount);
      targetCubeQuaternion.copy(target);
      entranceHome.copy(cube.position);
      entranceHomeScale.copy(cube.scale);
      if (!prefersReducedMotion() && !reducedMotion && !suspended && !document.hidden) {
        const cameraDistance = camera.position.distanceTo(controls.target);
        const viewHalfHeight = cameraDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov * .5)) / camera.zoom;
        entrance = {start: performance.now(), duration: ENTRANCE_MS, target,
          axis: new THREE.Vector3(1, 1, 1).normalize(),
          offset: viewHalfHeight + rotationEnvelope + .2};
      } else cube.quaternion.copy(target);
    } else if (!requestedFace)
      targetCubeQuaternion.copy(alignedCubeQuaternion(cube.quaternion, camera.getWorldQuaternion(new THREE.Quaternion())));
    resetLockedRotation();
    if (!entrance) {
      releaseEntranceFaces();
      if (requestedFace) {
        const entry = summaryFaces.find(([, id]) => id === requestedFace);
        if (entry) focusFace(entry[2]());
      }
    }
    status.classList.add('is-hidden');
  } catch (error) {
    if (disposed || error?.name === 'AbortError') { if (gltf?.scene && gltf.scene !== cube) disposeModel(gltf.scene); return; }
    showCubeFailure(error);
  }
}
let cubeFailureShown = false;
function showCubeFailure(error) {
  // Both the first face's wait and the all-faces watcher can report one failure.
  if (cubeFailureShown) return;
  cubeFailureShown = true;
  console.warn('[about] cube faces unavailable; showing text view.', error);
  entrance = null; entranceFacesHeld = false;
  faces.detach();
  stickyAdapter?.dispose(); stickyAdapter=null;
  appearance?.dispose();appearance=null;
  if (cube) { scene.remove(cube); disposeModel(cube); cube = null; }
  showFallback();
}
/**
 * Compiles every shader and uploads every texture the cube already has before
 * it appears, so faces turning into view during the entrance spin don't stall
 * frames. Faces that finish loading later warm up on their own.
 */
async function precompileCube() {
  const spaces = CULLED_FACE_IDS.map(id => cube.getObjectByName(`About ${id} authored space`)).filter(Boolean);
  const spaceVisibility = spaces.map(space => space.visible);
  for (const space of spaces) space.visible = true;
  const cubeVisible = cube.visible;
  cube.visible = true;
  const textures = new Set();
  cube.traverseVisible(object => {
    for (const material of [object.material].flat()) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      for (const uniform of Object.values(material.uniforms || {})) if (uniform?.value?.isTexture) textures.add(uniform.value);
    }
  });
  let compiled;
  try { compiled = renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), null); }
  finally {
    cube.visible = cubeVisible;
    spaces.forEach((space, index) => { space.visible = spaceVisibility[index]; });
  }
  // Upload in short slices so the page stays responsive meanwhile.
  let sliceStart = performance.now();
  for (const texture of textures) {
    if (disposed) return;
    try { renderer.initTexture(texture); } catch { /* an unready source uploads on first use */ }
    if (performance.now() - sliceStart > 12) { await new Promise(resolve => setTimeout(resolve, 0)); sliceStart = performance.now(); }
  }
  try { await compiled; } catch { /* shaders still compile on first draw */ }
}
void loadCube();
window.addEventListener('resize', resize, { signal: input.signal });
window.addEventListener('site:header-layout-change', resize, { signal: input.signal });
const headerObserver = new ResizeObserver(resize);
headerObserver.observe(document.querySelector('.about-header'));
renderer.domElement.addEventListener('contextmenu', (event) => event.preventDefault(), { signal: input.signal });
// A face pointing away from the camera is usually hidden behind the cube body,
// so its whole authored space is skipped (about half the draw calls). Parts that
// stand proud of a face (deployed boards, open doors, cards) can still show past
// the cube's outline, so a face is only skipped once every visible part of it
// is behind the body as seen from the camera.
const CULLED_FACE_IDS = ['about', 'skills', 'notes', 'odd', 'clock', 'refs'];
let faceCulling = null;
const cullNormal = new THREE.Vector3(), cullPoint = new THREE.Vector3(), cullEye = new THREE.Vector3(), cullView = new THREE.Vector3();
const cullToCube = new THREE.Matrix4(), cullMatrix = new THREE.Matrix4(), cullCenter = new THREE.Vector3(), cullProbe = new THREE.Vector3();
const cullBody = new THREE.Box3();
function cullTurnedAwayFaces() {
  if (!cube) return;
  if (!faceCulling) {
    // Each authored space sits on one side of the cube; its centre gives that
    // side and its outermost point at rest gives a quick "certainly in view" plane.
    cube.updateMatrixWorld(true);
    const toCube = cube.matrixWorld.clone().invert(), list = [];
    const shell = cube.getObjectByName('cubemain_Export') || cube.getObjectByName('cube.main');
    if (!shell) return;
    cullBody.makeEmpty();
    shell.traverse(object => {
      if (!object.geometry) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      cullBody.union(new THREE.Box3().copy(object.geometry.boundingBox).applyMatrix4(cullMatrix.multiplyMatrices(toCube, object.matrixWorld)));
    });
    // Shrink slightly so a part grazing the body's edge never counts as hidden.
    cullBody.expandByScalar(-.01);
    for (const id of CULLED_FACE_IDS) {
      const space = cube.getObjectByName(`About ${id} authored space`);
      if (!space) return;
      const box = new THREE.Box3(), part = new THREE.Box3(), matrix = new THREE.Matrix4();
      space.traverse(object => {
        if (!object.geometry) return;
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        box.union(part.copy(object.geometry.boundingBox).applyMatrix4(matrix.multiplyMatrices(toCube, object.matrixWorld)));
      });
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const axis = ['x', 'y', 'z'].reduce((best, key) => Math.abs(center[key]) > Math.abs(center[best]) ? key : best);
      const sign = Math.sign(center[axis]) || 1, normal = new THREE.Vector3(); normal[axis] = sign;
      list.push({space, normal, offset: (sign > 0 ? box.max[axis] : -box.min[axis]) + .08});
    }
    faceCulling = list;
  }
  camera.getWorldPosition(cullEye);
  cullToCube.copy(cube.matrixWorld).invert();
  const eye = cullProbe.copy(cullEye).applyMatrix4(cullToCube).clone();
  for (const face of faceCulling) {
    cullNormal.copy(face.normal).transformDirection(cube.matrixWorld);
    cullPoint.copy(face.normal).multiplyScalar(face.offset).applyMatrix4(cube.matrixWorld);
    cullView.subVectors(cullEye, cullPoint).normalize();
    if (cullNormal.dot(cullView) > 0) { face.space.visible = true; face.hiddenFrom = null; continue; }
    // A hidden face's parts stay put while the view is still, so the full
    // test reruns only when the view moves, plus a periodic recheck.
    if (face.hiddenFrom && face.hiddenFrom.distanceToSquared(eye) < 1e-8 && ++face.hiddenFrames % 20) continue;
    const hidden = faceBehindBody(face.space, eye);
    face.space.visible = !hidden;
    face.hiddenFrom = hidden ? (face.hiddenFrom || new THREE.Vector3()).copy(eye) : null;
    face.hiddenFrames = 0;
  }
}
/** True when every visible part of a face is hidden behind the cube body from `eye` (cube-local). */
function faceBehindBody(space, eye) {
  let hidden = true;
  const visit = object => {
    if (!hidden || !object.visible) return;
    if ((object.isMesh || object.isLine || object.isPoints) && object.geometry) {
      const geometry = object.geometry;
      cullMatrix.multiplyMatrices(cullToCube, object.matrixWorld);
      if (object.isSkinnedMesh || geometry.morphAttributes?.position) {
        // Posed and morphing parts can reach past their rest bounds: test a padded sphere.
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const sphere = geometry.boundingSphere, radius = sphere.radius * cullMatrix.getMaxScaleOnAxis() * 1.25 + .01;
        cullCenter.copy(sphere.center).applyMatrix4(cullMatrix);
        for (let corner = 0; corner < 8 && hidden; corner++)
          if (!pointBehindBody(eye, cullCenter, corner & 1 ? radius : -radius, corner & 2 ? radius : -radius, corner & 4 ? radius : -radius)) hidden = false;
      } else {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        for (let corner = 0; corner < 8 && hidden; corner++) {
          cullCenter.set(corner & 1 ? box.max.x : box.min.x, corner & 2 ? box.max.y : box.min.y, corner & 4 ? box.max.z : box.min.z).applyMatrix4(cullMatrix);
          if (!pointBehindBody(eye, cullCenter, 0, 0, 0)) hidden = false;
        }
      }
      if (!hidden) return;
    }
    for (const child of object.children) visit(child);
  };
  for (const child of space.children) visit(child);
  return hidden;
}
/** Whether the segment from the eye to a point passes through the cube body (slab test). */
function pointBehindBody(eye, center, dx, dy, dz) {
  const range = {near: 0, far: 1};
  return slab(eye.x, center.x + dx - eye.x, cullBody.min.x, cullBody.max.x, range)
    && slab(eye.y, center.y + dy - eye.y, cullBody.min.y, cullBody.max.y, range)
    && slab(eye.z, center.z + dz - eye.z, cullBody.min.z, cullBody.max.z, range);
}
function slab(origin, delta, min, max, range) {
  if (Math.abs(delta) < 1e-12) return origin >= min && origin <= max;
  let t0 = (min - origin) / delta, t1 = (max - origin) / delta;
  if (t0 > t1) { const swap = t0; t0 = t1; t1 = swap; }
  if (t0 > range.near) range.near = t0;
  if (t1 < range.far) range.far = t1;
  return range.near <= range.far;
}
resize();
// frameModel fits the cube for the canvas shape at load (never wider than square);
// narrower canvases after that zoom out uniformly and every size change glides.
const viewportFit = installViewportFit({ canvas, getCamera: () => camera, includeNavigation: true,
  render: () => {
    if (disposed || suspended || failed3D || !renderer) return;
    resize(); frameBesideSettings(); viewportFit.update(); cullTurnedAwayFaces(); renderer.render(scene, camera);
  } });
function render() {
  frameId = 0;
  if (disposed || suspended || failed3D || document.hidden) return;
  const now = performance.now();
  const deltaSeconds = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  frameDeltaSeconds = deltaSeconds;
  const settingsDrawer = document.querySelector('.review-panel--right');
  if (cube) {
    if (faceSnap && !rotatePointer && alignAt !== null && now >= alignAt) {
      alignAt = null;
      aligning = true;
      targetCubeQuaternion.copy(alignedCubeQuaternion(cube.quaternion, camera.getWorldQuaternion(new THREE.Quaternion())));
      resetLockedRotation();
    }
    // Drag follow-through stays responsive; face alignment is deliberately slower.
    const settle = reducedMotion ? 1 : 1 - Math.exp(-(aligning ? ALIGN_SPEED : 7) * deltaSeconds);
    if (faces.gestureActive) { explicitRotationReset = null; finishEntrance(); }
    if (entrance) animateEntrance(now);
    else if (!faces.gestureActive) {
      if (explicitRotationReset) {
        const tween = explicitRotationReset;
        const t = (tween.poi ? (prefersReducedMotion() ? 0 : tween.duration) : transformResetDuration('rotation', tween.duration)) <= 0 ? 1 :
          THREE.MathUtils.clamp((now-tween.start)/tween.duration,0,1);
        const eased = resolveTransformResetEasing(tween.easingId,t,'smoothstep');
        rotateCubeAtOrbitTarget(cube,camera,controls,()=>cube.quaternion.copy(tween.from).slerp(tween.to,eased));
        if (t >= 1) explicitRotationReset = null;
      } else rotateCubeAtOrbitTarget(cube, camera, controls, () => cube.quaternion.slerp(targetCubeQuaternion, settle));
    }
    else cube.updateMatrixWorld(true);
    alignVisibleArrows();
  }
  controls.update();
  faces.update(deltaSeconds, {rotating: Boolean(rotatePointer)});
  stickyAdapter?.update();
  if (activeSurfaceFocus) {
    const point = activeSurfaceFocus.resolve();
    if (!point) activeSurfaceFocus = null;
    else {
      const shift = point.sub(controls.target);
      camera.position.add(shift);
      controls.target.add(shift);
      camera.updateMatrixWorld(true);
    }
  }
  frameBesideSettings();
  if (now - lastProjectedBoundsUpdate >= 100) {
    lastProjectedBoundsUpdate = now;
    projectedOverlapUi.setTargets('.page-summary-trigger, .header-mouse-controls, .header-gear, .header-beta-label');
    if (projectedCubeMain && isRendered(projectedCubeMain)) {
      camera.updateMatrixWorld(true);
      projectedCubeMain.updateWorldMatrix(true, false);
      const geometry = projectedCubeMain.geometry;
      if (geometry && !geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry?.boundingBox) {
        projectedBoundsBox.copy(geometry.boundingBox);
        projectedOverlapUi.update(projectModelBounds(projectedBoundsBox, camera, canvas.getBoundingClientRect(), projectedCubeMain.matrixWorld));
      } else projectedOverlapUi.update(null);
    } else projectedOverlapUi.update(null);
  }
  updateFaceArrows();
  viewportFit.update();
  cullTurnedAwayFaces();
  renderer.info.reset();
  renderer.render(scene, camera);
  faces.afterRender({drawer: settingsDrawer});
  if (!document.hidden && !failed3D) frameId = requestAnimationFrame(render);
}
function suspend() {
  if (suspended || disposed) return;
  suspended = true;
  projectedOverlapUi.update(null);
  if (entrance && cube) {
    cube.position.copy(entranceHome);
    cube.scale.copy(entranceHomeScale);
    cube.quaternion.copy(entrance.target || targetCubeQuaternion);
    targetCubeQuaternion.copy(cube.quaternion);
    entrance = null;
  }
  releaseEntranceFaces();
  explicitRotationReset = null;
  faces.suspend();
  stickyAdapter?.suspend();
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  stopCubeRotation();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
function resume() {
  if (!suspended || disposed) return;
  suspended = false;
  lastProjectedBoundsUpdate = -Infinity;
  faces.resume();
  stickyAdapter?.resume();
  if (document.hidden || failed3D) return;
  lastFrameTime = performance.now();
  frameId = requestAnimationFrame(render);
}
function dispose() {
  if (disposed) return;
  disposed = true;
  viewportFit.dispose();
  entranceFacesHeld = false;
  entrance = null;
  unregisterSummary();
  projectedOverlapUi.dispose();
  explicitRotationReset = null;
  assetAbort.abort();
  unsubscribeSettings?.();
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  rotatePointer = null;
  input.abort();
  cubeMenu.hidden = true;
  headerObserver.disconnect();
  mouseControls?.dispose();
  controls.dispose();
  faces.dispose();
  stickyAdapter?.dispose(); stickyAdapter=null;
  appearance?.dispose();appearance=null;
  delete window.__aboutSkillsReview;
  disposeModel(cube);
  cube = null;
  projectedCubeMain = null;
  shellMeshes.length = 0;
  arrowGeometries.length = 0;
  renderer.dispose();
  stopPerformanceTracking();
}
if (!document.hidden) frameId = requestAnimationFrame(render);
return { suspend, resume, dispose };
}
void bootstrapPage({ pageId: 'about', mount: mountAbout }).catch(error => console.error('Shared bootstrap failed', error));
