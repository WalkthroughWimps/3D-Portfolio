import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { midiEventKey } from '../_5-music/midi-seek-state.mjs';

test('combined Flautist export preserves five independent instrument lanes', { skip: !existsSync('midi/who-invited-the-flautist.mid') }, () => {
  const source = readFileSync('_5-music/music-piano-controls.v2.js', 'utf8');
  const vlq = source.slice(source.indexOf('function readVLQ('), source.indexOf('function getForestsPartFromUrl('));
  const parser = source.slice(source.indexOf('function parseMIDIToEventList('), source.indexOf('// Identify and remove the very first'));
  const context = vm.createContext({ tempoUsPerQuarter: 500000, console: { log() {}, warn() {}, error() {} } });
  const parse = vm.runInContext(`${vlq}\n${parser}\nparseMIDIToEventList`, context);
  const parts = [null, 'flute', 'oboe', 'horn', 'tenor-sax', 'bassoon'];
  const result = parse(new Uint8Array(readFileSync('midi/who-invited-the-flautist.mid')), null, parts);
  const on = result.events.filter(event => event.type === 'on');
  assert.deepEqual(Object.fromEntries(parts.slice(1).map(part => [part, on.filter(event => event.part === part).length])),
    { flute: 234, oboe: 268, horn: 254, 'tenor-sax': 266, bassoon: 180 });
  assert(result.events.every(event => event.part && Number.isFinite(event.timeMs)));
  assert.equal(result.ticksPerQuarter, 1440);
  const sharedPitch = on.find(event => on.some(other => other !== event && other.part !== event.part && other.note === event.note && other.timeMs === event.timeMs));
  assert(sharedPitch, 'the export contains simultaneously shared notes');
  const other = on.find(event => event.part !== sharedPitch.part && event.note === sharedPitch.note && event.timeMs === sharedPitch.timeMs);
  assert.notEqual(midiEventKey(sharedPitch), midiEventKey(other));
});
