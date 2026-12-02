import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntroAudio, normalizeIntroAudioSettings } from '../_5-music/intro-tester/audio.mjs';

test('cluster notes are sanitized and stay independently editable', () => {
  const s = normalizeIntroAudioSettings({ clusters: { first: [67, 60, 60, 200, -1, 64] } });
  assert.deepEqual(s.clusters.first, [60, 64, 67]);
  assert.ok(s.clusters.left.includes(36));
});

test('audio unlock, scheduled cluster, and stop keep voices bounded', async () => {
  const events = [];
  const param = name => ({ setValueAtTime: (...args) => events.push([name, 'set', ...args]), linearRampToValueAtTime: (...args) => events.push([name, 'linear', ...args]), exponentialRampToValueAtTime: (...args) => events.push([name, 'exp', ...args]) });
  const ctx = {
    state: 'suspended', currentTime: 10, destination: {},
    async resume() { this.state = 'running'; },
    createOscillator() { return { frequency: param('frequency'), connect() {}, disconnect() {}, start(t) { events.push(['start', t]); }, stop(t) { events.push(['stop', t]); } }; },
    createGain() { return { gain: param('gain'), connect() {}, disconnect() {} }; }
  };
  const audio = createIntroAudio({ context: ctx, settings: { clusters: { first: [60, 64, 67] } } });
  assert.equal(audio.cluster('first'), 0);
  assert.equal(await audio.unlock(), true);
  assert.equal(audio.cluster('first'), 3);
  assert.equal(events.filter(e => e[0] === 'start').length, 3);
  audio.stop();
  assert.ok(events.filter(e => e[0] === 'stop').length >= 6);
  audio.dispose();
});
