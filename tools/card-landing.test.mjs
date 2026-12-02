import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

// Real three.js math; the card modules' `three` import is rebound to it.
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const THREE = await import(`data:text/javascript;base64,${Buffer.from(read('_3-graphics/shelf/vendor/three.module.js')).toString('base64')}`);
globalThis.__cardLandingThree = THREE;
const load = path => import(`data:text/javascript;base64,${Buffer.from(read(path)
  .replace("import * as THREE from 'three';", 'const THREE = globalThis.__cardLandingThree;')).toString('base64')}`);
const [{PanelMotion}, {PanelGraphicOrientation}] = await Promise.all([
  load('_7-shared-scripts/panel-assembly/preview-motion.mjs'),
  load('_7-shared-scripts/panel-assembly/PanelGraphicOrientation.mjs')]);

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const VISIBLE = .2;

function printMesh(name, transform) {
  const geometry = new THREE.PlaneGeometry(.1, .1);
  transform(geometry);
  const material = new THREE.MeshBasicMaterial();
  material.name = name;
  return new THREE.Mesh(geometry, material);
}

function fixture() {
  const pivot = new THREE.Object3D();
  // The back print is authored with an arbitrary quarter-turned UV layout.
  const front = printMesh('card front print', () => {});
  const back = printMesh('card back print', geometry => geometry.rotateZ(Math.PI / 2).rotateY(Math.PI));
  pivot.add(front, back);
  const s = Math.SQRT1_2;
  const panel = {record: {panelId: 'card', axes: [
    {name: 'H', axisGltf: [1, 0, 0]}, {name: 'V', axisGltf: [0, 1, 0]},
    {name: 'D+', axisGltf: [s, s, 0]}, {name: 'D-', axisGltf: [-s, s, 0]}]},
  pivot, meshes: [front, back], baseQuaternion: new THREE.Quaternion(), displayFlipped: false};
  const motion = Object.create(PanelMotion.prototype);
  Object.assign(motion, {panels: new Map([['card', panel]]), active: new Map(), queue: new Map(), righting: new Map(),
    displayBaseline: 'icon', focused: true, rig: {options: {}, isPanelVisible: () => true},
    _safeOptions: () => true, _changed: () => {}, onDisplayChange: () => {}});
  const graphics = new PanelGraphicOrientation(motion);
  return {motion, panel, graphics, prints: graphics.prints.get('card')};
}

/** Step one turn like PanelMotion.update, pre-loading as PanelAssembly does. */
function run({motion, panel, graphics, prints}, {exitAt = null, exit = null, preload = true} = {}) {
  const landing = new THREE.Quaternion();
  const prepare = () => preload && graphics.prepareLanding('card', motion.predictLanding(panel.turn, landing), panel.baseQuaternion);
  const turn = panel.turn;
  prepare();
  let exited = false;
  for (let guard = 0; guard < 400; guard++) {
    if (!exited && exitAt !== null && turn.angle >= exitAt) { motion.hoverExit('card', exit); exited = true; }
    const next = Math.min(turn.target, turn.angle + .09);
    const visible = THREE.MathUtils.clamp(new THREE.Vector3(0, 0, 1).applyQuaternion(panel.baseQuaternion).z, -1, 1);
    const before = {front: prints.front.angle, back: prints.back.angle};
    turn.angle = next;
    motion._turnQuaternion(turn, turn.angle, panel.baseQuaternion);
    // The print facing the viewer in the frame just drawn must never change.
    prepare();
    if (visible > VISIBLE) assert.equal(prints.front.angle, before.front, 'visible front print was re-oriented');
    if (visible < -VISIBLE) assert.equal(prints.back.angle, before.back, 'visible back print was re-oriented');
    if (turn.angle === turn.target && (exitAt === null || exited)) break;
  }
  return graphics.visibleUpScore('card', panel.baseQuaternion);
}

test('a plain flip in every direction lands upright', () => {
  for (const direction of DIRECTIONS) {
    const f = fixture();
    f.motion._start(f.panel, direction, Math.PI);
    assert.ok(run(f) > .98, `flip ${direction}`);
  }
});

test('a hover that leaves by any edge lands upright', () => {
  for (const enter of DIRECTIONS) for (const exit of DIRECTIONS) for (const exitAt of [.6, Math.PI]) {
    const f = fixture();
    f.motion._start(f.panel, enter, Math.PI, true, true);
    assert.ok(run(f, {exitAt, exit}) > .98, `enter ${enter}, exit ${exit} at ${exitAt.toFixed(2)}`);
  }
});

test('without pre-loading some hover exits land upside down', () => {
  let wrong = 0;
  for (const enter of DIRECTIONS) for (const exit of DIRECTIONS) {
    const f = fixture();
    f.motion._start(f.panel, enter, Math.PI, true, true);
    if (run(f, {exitAt: .6, exit, preload: false}) < .98) wrong++;
  }
  assert.ok(wrong > 0, 'the fixture should exercise orientations a fixed print gets wrong');
});
