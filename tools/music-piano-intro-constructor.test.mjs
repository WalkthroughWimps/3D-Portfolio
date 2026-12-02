import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_INTRO_SETTINGS, normalizeIntroSettings, toggleClusterNote, loadIntroSettings, saveIntroSettings, setPianoShape } from '../_5-music/intro-tester/constructor.mjs';

test('shape controls independently update named targets and clamp values', () => {
  const meshes = [
    { morphTargetDictionary: { 'Right contraction': 0, 'Left contraction': 1 }, morphTargetInfluences: [0, 0] },
    { morphTargetDictionary: { 'Left contraction': 0, 'Right contraction': 1 }, morphTargetInfluences: [0, 0] },
    { morphTargetDictionary: { unrelated: 0 }, morphTargetInfluences: [0.4] }
  ];
  const root = { traverse: callback => meshes.forEach(callback) };
  assert.equal(setPianoShape(root, 'left', 0.6), 2);
  assert.deepEqual(meshes.map(mesh => mesh.morphTargetInfluences), [[0, 0.6], [0.6, 0], [0.4]]);
  assert.equal(setPianoShape(root, 'right', 3), 2);
  assert.deepEqual(meshes.map(mesh => mesh.morphTargetInfluences), [[1, 0.6], [0.6, 1], [0.4]]);
  assert.equal(setPianoShape(root, 'left', NaN), 0);
  assert.equal(setPianoShape(root, 'invalid', 0.2), 0);
});

test('constructor settings accept bounded stage timing and three distinct clusters', () => {
  const settings = normalizeIntroSettings({
    timing: { leftExtend: 30000, bounce: -50 },
    clangs: { left: { enabled: false, notes: [64, 36, 64, 4, 109], duration: 99 } },
    ending: 'final-clang'
  });
  assert.equal(settings.timing.leftExtend, 10000);
  assert.equal(settings.timing.bounce, 0);
  assert.deepEqual(settings.clangs.left.notes, [36, 64]);
  assert.equal(settings.clangs.left.duration, 8);
  assert.equal(settings.clangs.left.enabled, false);
  assert.equal(settings.ending, 'final-clang');
  assert.deepEqual(settings.clangs.first.notes, DEFAULT_INTRO_SETTINGS.clangs.first.notes);
});

test('key selection toggles only the chosen cluster', () => {
  const settings = normalizeIntroSettings();
  assert.equal(toggleClusterNote(settings, 'left', 72), true);
  assert.equal(toggleClusterNote(settings, 'left', 72), false);
  assert.equal(toggleClusterNote(settings, 'left', 12), null);
  assert.equal(toggleClusterNote(settings, 'unknown', 60), null);
  assert.deepEqual(settings.clangs.first.notes, DEFAULT_INTRO_SETTINGS.clangs.first.notes);
});

test('saved constructor settings reload and invalid storage falls back', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const saved = saveIntroSettings({ ...normalizeIntroSettings(), ending: 'none' }, storage);
  assert.deepEqual(loadIntroSettings(storage), saved);
  data.set('site.music.piano-intro-tester.v1', '{oops');
  assert.deepEqual(loadIntroSettings(storage), normalizeIntroSettings());
});
