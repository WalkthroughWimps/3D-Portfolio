import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const threeSource = read('_3-graphics/shelf/vendor/three.module.js');
const THREE = await import(`data:text/javascript;base64,${Buffer.from(threeSource).toString('base64')}`);
globalThis.__skillsAlignmentThree = THREE;
const alignmentSource = read('_1-about/cube-alignment.js')
  .replace("import * as THREE from 'three';", 'const THREE = globalThis.__skillsAlignmentThree;');
const {alignedCubeQuaternion} = await import(`data:text/javascript;base64,${Buffer.from(alignmentSource).toString('base64')}`);
delete globalThis.__skillsAlignmentThree;

test('Skills on physical -X aligns its authored +Y upright', () => {
  const skillsNormal = new THREE.Vector3(-1, 0, 0);
  const skillsUp = new THREE.Vector3(0, 1, 0);
  const skillsRight = new THREE.Vector3().crossVectors(skillsUp, skillsNormal);
  const authoredBasis = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(skillsRight, skillsUp, skillsNormal));
  const uprightSkills = authoredBasis.invert();
  const rolledSkills = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.62)
    .multiply(uprightSkills);

  const aligned = alignedCubeQuaternion(rolledSkills, new THREE.Quaternion());
  assert.ok(skillsNormal.clone().applyQuaternion(aligned).distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-7);
  assert.ok(skillsUp.clone().applyQuaternion(aligned).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-7);
});

test('ordinary +Z face keeps nearest-quarter alignment', () => {
  const nearestUpright = new THREE.Quaternion();
  const rolledCube = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.62);
  const aligned = alignedCubeQuaternion(rolledCube, new THREE.Quaternion());

  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(aligned).distanceTo(new THREE.Vector3(0, 0, 1)) < 1e-7);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(aligned).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-7);
  assert.ok(aligned.angleTo(nearestUpright) < 1e-7);
});
