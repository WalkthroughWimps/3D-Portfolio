import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const THREE = await import(`data:text/javascript;base64,${Buffer.from(read('_3-graphics/shelf/vendor/three.module.js')).toString('base64')}`);
globalThis.__cornerThree = THREE;
const {PanelMotion} = await import(`data:text/javascript;base64,${Buffer.from(read('_7-shared-scripts/panel-assembly/preview-motion.mjs')
  .replace("import * as THREE from 'three';", 'const THREE = globalThis.__cornerThree;')).toString('base64')}`);

function fixture() {
  const card = (id, clicked, front) => ({record: {panelId: id, axes: [{}]}, clicked, clickFrom: +clicked, clickTo: +clicked, clickProgress: 1,
    morphs: [], displayFlipped: false, baseQuaternion: front ? new THREE.Quaternion() : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)});
  // Card a: clicked, showing names. Card b: unclicked, showing icons.
  const panels = new Map([['a', card('a', true, false)], ['b', card('b', false, true)]]);
  panels.get('a').displayFlipped = true;
  const motion = Object.create(PanelMotion.prototype);
  Object.assign(motion, {panels, active: new Map(), queue: new Map(), righting: new Map(), displayBaseline: 'icon', clickedSide: 'name',
    focused: true, reducedMotion: false, rig: {options: {}, updateTransforms() {}, isPanelVisible: () => true},
    _safeOptions: () => true, _changed() {}, onDisplayChange() {}});
  return motion;
}
const sides = motion => [...motion.panels.keys()].map(id => motion.getLogicalSide(id));
const shapes = motion => [...motion.panels.values()].map(panel => panel.clicked);

test('bottom-right reshapes every card without flipping any', () => {
  const motion = fixture(), before = sides(motion), shapesBefore = shapes(motion);
  assert.equal(motion.toggleShapeKeepSide(), true);
  assert.deepEqual(sides(motion), before);
  assert.deepEqual(shapes(motion), shapesBefore.map(value => !value));
  assert.equal(motion.queue.size, 0, 'no card is queued to turn');
  // The shape/side pairing still holds, so later clicks stay consistent.
  for (const [id, panel] of motion.panels) assert.equal(panel.clicked, motion.getLogicalSide(id) === motion.clickedSide);
});

test('bottom-left flips every card and keeps each shape', () => {
  const motion = fixture(), before = sides(motion), shapesBefore = shapes(motion);
  motion.toggleDisplayBaselineAnimated();
  assert.deepEqual(sides(motion), before.map(side => side === 'icon' ? 'name' : 'icon'));
  assert.deepEqual(shapes(motion), shapesBefore);
  assert.equal(motion.queue.size, 2, 'both cards turn');
});
