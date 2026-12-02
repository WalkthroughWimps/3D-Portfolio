import test from 'node:test';
import assert from 'node:assert/strict';
import { clipKeyInterval, findTerminalNaturalKeys } from '../_5-music/intro-tester/shape-linkage.mjs';

test('an edge key shrinks only by the portion passing under either pad', () => {
  assert.deepEqual(clipKeyInterval(10, 20, 0, 30), { center: 15, fraction: 1 });
  assert.deepEqual(clipKeyInterval(10, 20, 12, 30), { center: 16, fraction: 0.8 });
  assert.deepEqual(clipKeyInterval(10, 20, 0, 17), { center: 13.5, fraction: 0.7 });
  assert.deepEqual(clipKeyInterval(10, 20, 12, 17), { center: 14.5, fraction: 0.5 });
  assert.equal(clipKeyInterval(10, 20, 20, 30), null);
  assert.equal(clipKeyInterval(10, 20, 0, 10), null);
  assert.equal(clipKeyInterval(10, 20, NaN, 20), null);
});

test('only terminal white keys with hidden outside accidentals use the solid end shape', () => {
  const notes = Array.from({ length: 7 }, (_, i) => ({ midi: 60 + i, visible: true }));
  notes.find(key => key.midi === 61).visible = false;
  notes.find(key => key.midi === 60).visible = false;
  notes.find(key => key.midi === 66).visible = false;
  assert.deepEqual([...findTerminalNaturalKeys(notes)], [62, 65]);
  notes.find(key => key.midi === 61).visible = true;
  notes.find(key => key.midi === 66).visible = true;
  assert.deepEqual([...findTerminalNaturalKeys(notes)], []);
});
