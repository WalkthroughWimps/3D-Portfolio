import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { markFlautistExpressions } from '../_5-music/flautist-expressions.mjs';
import { midiEventKey } from '../_5-music/midi-seek-state.mjs';

const source = readFileSync(new URL('../_5-music/music-piano-controls.v2.js', import.meta.url), 'utf8');

function extractFunction(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `${name} should exist`);
  let brace = source.indexOf('{', start + marker.length);
  let depth = 0;
  for (let index = brace; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`Could not extract ${name}`);
}

function createCanvasContext() {
  let path = [];
  const strokes = [];
  let noteIndex = 0;
  return {
    strokes,
    save() { noteIndex++; },
    restore() {},
    beginPath() { path = []; },
    moveTo(x, y) { path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    stroke() { strokes.push({ noteIndex, path: path.map(point => [...point]), style: this.strokeStyle, width: this.lineWidth }); }
  };
}

function loadLightningRenderer() {
  return runInNewContext(
    `${extractFunction('drawFallingNoteLightning')}\ndrawFallingNoteLightning;`,
    { hexToRgba: (color, alpha) => `${color}:${alpha}`, performance: { now: () => 100 } }
  );
}

test('Flautist expressions match by instrument, pitch and score onset', () => {
  const spans = [
    { part: 'flute', note: 74, startMs: 32871.3 },
    { part: 'flute', note: 68, startMs: 29741.2 },
    { part: 'oboe', note: 74, startMs: 32871.3 },
    { part: 'flute', note: 75, startMs: 32871.3 },
    { part: 'flute', note: 74, startMs: 32881.3 }
  ];
  markFlautistExpressions(spans);
  assert.deepEqual(spans.map(note => note.expression), ['trill', 'vibrato', undefined, undefined, undefined]);
});

const flautistMidi = new URL('../midi/who-invited-the-flautist.mid', import.meta.url);
test('the current Flautist MIDI matches all 19 trills and 38 vibrato notes', { skip: !existsSync(flautistMidi) }, () => {
  const code = ['readVLQ', 'parseMIDIToEventList', 'rebuildMidiNoteSpans'].map(extractFunction).join('\n');
  const spans = runInNewContext(`${code}
    let midiNoteSpans, midiNoteSpansDirty;
    const midiEvents = parseMIDIToEventList(bytes, null, TRACKS[currentTrackKey].midiTrackParts).events;
    rebuildMidiNoteSpans();
    midiNoteSpans;
  `, {
    bytes: new Uint8Array(readFileSync(flautistMidi)), markFlautistExpressions, midiEventKey, currentTrackKey: 'snow-thanks',
    TRACKS: { 'snow-thanks': { midiTrackParts: [null, 'flute', 'oboe', 'horn', 'tenor-sax', 'bassoon'] } },
    tempoUsPerQuarter: 500000, console: { log() {}, warn() {} }
  });
  assert.equal(spans.filter(note => note.expression === 'trill').length, 19);
  assert.equal(spans.filter(note => note.expression === 'vibrato').length, 38);
});

test('a struck minor trill leads with its tip and sends the bend up the ribbon', () => {
  const fallBend = runInNewContext(`${extractFunction('fallingNoteBend')}\nfallingNoteBend;`);
  const trace = runInNewContext(`${extractFunction('traceFallingNoteRibbon')}\ntraceFallingNoteRibbon;`);
  const lane = { centerX: 100, w: 40 };
  const lanes = new Map([[74, lane], [75, { centerX: 126 }]]);
  const bar = { drawX: 80, drawW: 40, rectTop: 60, rectBottom: 100, lane,
    note: { noteNumber: 74, startSec: 2, endSec: 2.5, expression: 'trill' } };
  const at = (when, rate = 1) => fallBend(bar, when, lanes, rate, 100, 100);
  assert.equal(at(1.95), null);
  assert.equal(at(2), null);
  assert.equal(at(2.1)(100), 26);
  assert.equal(at(2.1)(60), 0);
  assert.ok(at(2.1)(91) > 0 && at(2.1)(91) < 26);
  assert.equal(at(2.2)(100), 0);
  assert.equal(at(2.2)(82), 26);
  assert.equal(at(2.05, 2)(100), 26);
  assert.equal(at(2.5), null);

  const path = [];
  trace({ beginPath() {}, moveTo: (x, y) => path.push([x, y]),
    lineTo: (x, y) => path.push([x, y]), closePath() {} }, bar, at(2.1));
  assert.deepEqual(path[0], [80, 60]);
  assert.ok(path.some(([x, y]) => x === 106 && y === 100));
  assert.ok(path.every(([, y]) => y >= 60 && y <= 100));

  bar.note.expression = 'vibrato';
  assert.equal(at(1.95), null);
  assert.ok(at(2.05)(100) > 5 && at(2.05)(100) < 10);
  assert.ok(at(2.15)(100) < -5 && at(2.15)(100) > -10);
  delete bar.note.expression;
  assert.equal(at(2.1), null);
});

test('shared notes keep accompaniment below solo and split only the overlap', () => {
  const layout = runInNewContext(`${extractFunction('layoutFallingNoteLayers')}\nlayoutFallingNoteLayers;`);
  const entry = (trackId, rectTop, rectBottom) => ({ note: { noteNumber: 60, trackId }, rectTop, rectBottom, drawX: 10, drawW: 20 });
  for (const inputs of [[entry('melody', 0, 80), entry('accomp', 40, 100)], [entry('accomp', 40, 100), entry('melody', 0, 80)]]) {
    const layers = layout(inputs);
    const shared = layers.filter(item => item.rectTop === 40 && item.rectBottom === 80);
    assert.equal(shared.length, 2);
    assert.equal(shared[0].part, 'accomp');
    assert.equal(shared[0].drawW, 20);
    assert.equal(shared[1].part, 'melody');
    assert.equal(shared[1].drawX, 20);
    assert.equal(shared[1].drawW, 10);
    assert.ok(layers.some(item => item.part === 'melody' && item.rectTop === 0 && item.rectBottom === 40 && item.drawW === 20));
    assert.ok(layers.some(item => item.part === 'accomp' && item.rectTop === 80 && item.rectBottom === 100 && item.drawW === 20));
  }
});

test('three Flautist parts remain visible at the same pitch', () => {
  const layout = runInNewContext(`${extractFunction('layoutFallingNoteLayers')}\nlayoutFallingNoteLayers;`);
  const layers = layout(['oboe', 'flute', 'clarinet'].map(trackId => ({ note: { noteNumber: 64, trackId }, rectTop: 0, rectBottom: 50, drawX: 0, drawW: 30 })));
  assert.deepEqual(Array.from(layers, item => item.part), ['clarinet', 'flute', 'oboe']);
  assert.deepEqual(Array.from(layers, item => item.drawW), [30, 10, 10]);
  assert.deepEqual(Array.from(layers, item => item.drawX), [0, 10, 20]);
});

function createImpactRenderer() {
  const strokes = [];
  const mesh = { visible: false, parent: { visible: true, parent: null }, updateWorldMatrix() {} };
  const settings = { layers: 'both', effect: 'neon-sparks', intensity: 100, hiddenKey3d: false };
  const rectangle = { width: 200, height: 100, left: 0, top: 0 };
  const camera = { z: 2, layers: {}, getWorldPosition: () => new Vector3(0, 0, camera.z) };
  const cabinet = { isMesh: true, visible: false, material: { visible: true, depthWrite: true, opacity: 1 } };
  const root = {
    worldToLocal(point) { return point; },
    traverseVisible(visit) { if (cabinet.visible) visit(cabinet); }
  };
  class Vector3 {
    constructor(x, y, z) { Object.assign(this, { x, y, z }); }
    project() { return this; }
    clone() { return new Vector3(this.x, this.y, this.z); }
    sub() { return this; }
    length() { return 1; }
    normalize() { return this; }
  }
  class Box3 { constructor() { this.min = { x: 0, y: 0, z: 0 }; this.max = { x: 0.1, y: 0.1, z: 0 }; } setFromObject() { return this; } isEmpty() { return false; } }
  class Raycaster {
    layers = {};
    set() {}
    intersectObjects(objects) { return objects.map(object => ({ object, face: { materialIndex: 0 } })); }
  }
  const draw = runInNewContext(`${extractFunction('shouldDrawKeyImpact')}\n${extractFunction('keyImpactOccludes')}\n${extractFunction('drawForegroundImpactEffects')}\ndrawForegroundImpactEffects;`, {
    impactOverlayCtx: { clearRect() {}, setTransform() {} }, impactOverlayWrap: { clientWidth: 200, clientHeight: 100, getBoundingClientRect: () => rectangle },
    impactOverlayCanvas: { width: 200, height: 100 }, impactOverlayCssWidth: 200, impactOverlayCssHeight: 100,
    window: { devicePixelRatio: 1 }, canvas: { getBoundingClientRect: () => rectangle },
    playbackParticles: [{ midi: 60, x: 0, y: 0, lifeMs: 0, durationMs: 100, size: 1, alpha: 1, color: '#ffffff', kind: 'spark' }],
    fallingNoteImpactSettings: settings, midiKeyMap: new Map([[60, mesh]]), root, cam: camera, THREE: { Box3, Vector3, Raycaster },
    drawImpactSpark: (...args) => strokes.push(args)
  });
  return { draw, strokes, mesh, settings, camera, cabinet };
}

test('3D impacts follow live key visibility and the hidden-key setting', () => {
  const { draw, strokes, mesh, settings } = createImpactRenderer();
  draw(); assert.equal(strokes.length, 0);
  settings.hiddenKey3d = true; draw(); assert.equal(strokes.length, 1);
  settings.hiddenKey3d = false; mesh.visible = true; draw(); assert.equal(strokes.length, 2);
  mesh.parent.visible = false; draw(); assert.equal(strokes.length, 2);
  mesh.parent.visible = true; draw(); assert.equal(strokes.length, 3);
});

test('3D impacts follow the camera and stay off occluded keys', () => {
  const { draw, strokes, settings, camera, cabinet } = createImpactRenderer();
  settings.hiddenKey3d = true;
  draw(); assert.equal(strokes.length, 1);
  camera.z = -2; draw(); assert.equal(strokes.length, 1);
  camera.z = 2; cabinet.visible = true; draw(); assert.equal(strokes.length, 1);
  cabinet.material = [{ depthWrite: false, visible: true }, cabinet.material];
  draw(); assert.equal(strokes.length, 2);
  cabinet.visible = false; draw(); assert.equal(strokes.length, 3);
});

test('Lightning remains on the same note body before and after impact', () => {
  const drawLightning = loadLightningRenderer();
  const entries = [
    { note: { hasStruck: false, startSec: 1, noteNumber: 60, color: '#80c8ff' }, lane: {}, rectTop: 0, rectBottom: 200, drawX: 10, drawW: 20 },
    { note: { hasStruck: true, startSec: 1, noteNumber: 60, color: '#80c8ff' }, lane: {}, rectTop: 100, rectBottom: 200, drawX: 10, drawW: 20 }
  ];
  const ctx = createCanvasContext();
  const drawn = drawLightning(ctx, entries, 135, false, note => note.color, 300);
  const beforeImpact = ctx.strokes.find(stroke => stroke.noteIndex === 1).path;
  const afterImpact = ctx.strokes.find(stroke => stroke.noteIndex === 2).path;
  const beforeByY = new Map(beforeImpact.map(([x, y]) => [y, x]));
  const sharedBends = afterImpact.filter(point => beforeByY.has(point[1]));

  assert.equal(drawn, 2);
  assert.equal(beforeImpact[0][1], 0);
  assert.equal(beforeImpact.at(-1)[1], 200);
  assert.equal(afterImpact[0][1], 100);
  assert.equal(afterImpact.at(-1)[1], 200);
  assert.ok(sharedBends.length >= 5);
  sharedBends.forEach(([x, y]) => assert.equal(x, beforeByY.get(y)));
  assert.equal(drawLightning(createCanvasContext(), entries, 0, false, note => note.color, 300), 0);
});

test('Lightning bend spacing stays in render-space units across short and long notes', () => {
  const drawLightning = loadLightningRenderer();
  const entries = [
    { note: { startSec: 1, noteNumber: 60, color: '#80c8ff' }, lane: {}, rectTop: 0, rectBottom: 200, drawX: 10, drawW: 20 },
    { note: { startSec: 1, noteNumber: 64, color: '#ff90c0' }, lane: {}, rectTop: 260, rectBottom: 300, drawX: 30, drawW: 20 },
    { note: { startSec: 1, noteNumber: 67, color: '#b0ff90' }, lane: {}, rectTop: 292, rectBottom: 300, drawX: 50, drawW: 20 }
  ];
  const ctx = createCanvasContext();
  assert.equal(drawLightning(ctx, entries, 135, false, note => note.color, 300), 3);
  const pathFor = noteIndex => ctx.strokes.find(stroke => stroke.noteIndex === noteIndex).path;
  const longPath = pathFor(1);
  const shortPath = pathFor(2);
  const veryShortPath = pathFor(3);
  const longGaps = longPath.slice(1).map((point, index) => point[1] - longPath[index][1]);
  const shortGaps = shortPath.slice(1).map((point, index) => point[1] - shortPath[index][1]);
  const mainStrokes = ctx.strokes.filter(stroke => stroke.path.length > 1 && stroke.style !== 'rgba(255,255,255,0.92)');
  const longMain = mainStrokes.find(stroke => stroke.noteIndex === 1);
  const shortMain = mainStrokes.find(stroke => stroke.noteIndex === 2);
  const veryShortMain = mainStrokes.find(stroke => stroke.noteIndex === 3);

  assert.equal(longPath.length - 2, 10);
  assert.equal(shortPath.length - 2, 1);
  assert.equal(veryShortPath.length - 2, 0);
  assert.ok(longGaps.every(gap => gap >= 18 && gap <= 20));
  assert.ok(shortGaps.every(gap => gap >= 18 && gap <= 22));
  assert.equal(longMain.width, shortMain.width);
  assert.equal(shortMain.width, veryShortMain.width);
  assert.equal(ctx.strokes.filter(stroke => stroke.noteIndex === 2 && stroke.style !== 'rgba(255,255,255,0.92)' && stroke.width < shortMain.width).length, 1);
});

test('note bodies are not recreated on the foreground impact overlay', () => {
  assert.doesNotMatch(source, /fallingNotesThroughKeys/);
  const start = source.indexOf('function drawForegroundImpactEffects(');
  const end = source.indexOf('\nlet trackIconSettings', start);
  assert.ok(start >= 0 && end > start);
  const impactRenderer = source.slice(start, end);
  assert.match(impactRenderer, /drawImpactSpark/);
  assert.doesNotMatch(impactRenderer, /drawRoundedRect|drawFallingNoteLightning/);
});

test('note visuals leave the active renderer at MIDI note-off without a visual tail', () => {
  assert.match(source, /if \(nowSec < note\.endSec\) \{\s*noteDrawables\.push/);
  assert.match(source, /if \(nowSec < note\.endSec && rectTop <= \(H \+ 20\)\)\s*\{\s*nextActive\.push\(note\);/);
  assert.doesNotMatch(source, /tailSec/);
});
