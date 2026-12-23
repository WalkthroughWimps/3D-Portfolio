import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createPickerTimeline, createPromptText, layoutPianoPicker, pickerIcons, PICKER_TEXT } from '../_5-music/music-piano-picker.mjs';

const run = (timeline, from, to, step = 16) => { for (let t = from; t < to; t += step) timeline.sample(t); return timeline.sample(to); };

test('the picker fills the screen with four icons that do not overlap', () => {
  for (const [w, h] of [[1600, 1000], [844, 390 * 1.6]]) {
    const c = layoutPianoPicker(w, h, 4);
    assert.equal(c.length, 4);
    for (const a of c) assert.ok(a.x - a.r > 0 && a.x + a.r < w && a.y - a.r > h * .17 && a.y + a.r < h * .86);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) > c[i].r * 2);
  }
});

test('the prompt waits for hover to settle, holds each line, and returns after a pause', () => {
  const p = createPromptText({ settleMs: 120, holdMs: 450, returnMs: 600, fadeMs: 160 });
  assert.equal(p.sample(0).text, PICKER_TEXT.prompt);
  p.request('Song A', 1000);
  assert.equal(p.sample(1100).text, PICKER_TEXT.prompt, 'not before 120 ms');
  assert.equal(p.sample(1130).incoming, 'Song A', 'crossfade has begun');
  assert.equal(p.sample(1300).text, 'Song A');
  // sweeping across icons: A is replaced only after it has been shown for 450 ms
  p.request('Song B', 1310);
  assert.equal(p.sample(1500).text, 'Song A');
  assert.equal(p.sample(1500).incoming, null);
  assert.equal(p.sample(1800).incoming, 'Song B', 'B waits out the hold (1280 + 450 = 1730)');
  assert.equal(p.sample(1950).text, 'Song B');
  // leaving: the prompt comes back after 600 ms
  p.request(null, 2000);
  assert.equal(p.sample(2500).text, 'Song B');
  assert.equal(p.sample(2650).incoming, PICKER_TEXT.prompt);
  assert.equal(p.sample(2900).text, PICKER_TEXT.prompt);
});

test('a quick sweep over several icons never changes the line', () => {
  const p = createPromptText();
  const changes = new Set();
  ['A', 'B', 'C', 'D', 'A', 'B'].forEach((name, i) => {
    p.request(name, 5000 + i * 80);
    for (let t = 5000 + i * 80; t < 5000 + (i + 1) * 80; t += 8) { const s = p.sample(t); changes.add(s.text + '|' + s.incoming); }
  });
  assert.deepEqual([...changes], [PICKER_TEXT.prompt + '|null']);
  p.request(null, 5480);
  assert.equal(p.busy(5490), false, 'back on the prompt: nothing to do');
});

test('moving off an icon before it settles cancels the change', () => {
  const p = createPromptText();
  p.request('A', 100); p.request(null, 180);
  assert.equal(p.sample(900).incoming, null);
  assert.equal(p.sample(900).text, PICKER_TEXT.prompt);
  assert.equal(p.busy(900), false);
});

test('picking a song shows its title at once, whatever the hold', () => {
  const p = createPromptText();
  p.request('A', 0); p.sample(300);
  p.request('Picked', 310, { force: true });
  assert.equal(p.sample(320).incoming, 'Picked');
  assert.equal(p.sample(600).text, 'Picked');
});

test('reduced motion swaps the text without a fade but keeps the cooldown', () => {
  const p = createPromptText({ reduced: () => true });
  p.request('A', 0);
  assert.equal(p.sample(100).text, PICKER_TEXT.prompt);
  assert.equal(p.sample(130).text, 'A');
  assert.equal(p.sample(130).incoming, null);
});

test('pick: the others leave while the chosen icon glides, then it fades turning and shrinking', () => {
  const tl = createPickerTimeline();
  tl.sample(0);
  assert.equal(tl.sample(10).picker, true);
  tl.setActive(true, 100, 'forests');
  let f = tl.sample(100);
  assert.equal(f.others, 0); assert.equal(f.chosenAlpha, 1);
  f = run(tl, 116, 360);
  assert.ok(f.others > .3 && f.others < 1 && f.move === f.others && f.videoAlpha === 0, 'gliding');
  assert.equal(f.interactive, false);
  f = run(tl, 376, 100 + 520);
  assert.equal(f.others, 1); assert.equal(f.move, 1); assert.equal(f.turn, 0); assert.equal(f.chosenAlpha, 1);
  f = run(tl, 100 + 536, 100 + 520 + 240);
  assert.ok(f.turn > 0 && f.turn < Math.PI && f.chosenAlpha < 1 && f.scale < 1 && f.videoAlpha > 0, 'spinning out');
  f = run(tl, 100 + 520 + 256, 100 + 1100);
  assert.equal(f.turn, Math.PI); assert.equal(f.chosenAlpha, 0); assert.equal(f.videoAlpha, 1);
  assert.equal(f.atVideo, true); assert.equal(f.picker, false); assert.equal(tl.busy(), false);
});

test('return plays the same animation backwards and ends with every icon selectable', () => {
  const tl = createPickerTimeline();
  tl.setActive(true, 0, 'baby'); run(tl, 16, 1200);
  tl.setActive(false, 1300, 'baby');
  let f = run(tl, 1316, 1500);
  assert.ok(f.chosenAlpha > 0 && f.turn > 0 && f.turn < Math.PI, 'icon fading back in, still turning');
  f = run(tl, 1516, 1300 + 480);
  assert.equal(f.turn, 0); assert.equal(f.chosenAlpha, 1); assert.equal(f.move, 1);
  f = run(tl, 1796, 3000);
  assert.equal(f.others, 0); assert.equal(f.move, 0); assert.equal(f.interactive, true); assert.equal(tl.key, null);
});

test('interrupting reverses from where the animation is; another pick restarts', () => {
  const tl = createPickerTimeline();
  tl.setActive(true, 0, 'baby'); const mid = run(tl, 16, 300);
  tl.setActive(false, 300, 'baby');
  const back = tl.sample(316);
  assert.ok(back.t < mid.t, 'went back, not jumped');
  tl.setActive(true, 320, 'baby'); assert.equal(tl.sample(336).direction, 1);
  const tl2 = createPickerTimeline();
  tl2.setActive(true, 0, 'baby'); run(tl2, 16, 1200); tl2.setActive(false, 1210, 'baby'); run(tl2, 1226, 1300);
  tl2.setActive(true, 1310, 'raisins');
  assert.equal(tl2.key, 'raisins'); assert.equal(tl2.sample(1310).t, 0);
});

test('a hidden tab never jumps the animation', () => {
  const tl = createPickerTimeline();
  tl.setActive(true, 0, 'baby'); tl.sample(16);
  const f = tl.sample(60000);
  assert.ok(f.t <= 116 && f.t > 0);
});

test('reduced motion is a crossfade: nothing moves or turns', () => {
  const tl = createPickerTimeline({ reduced: () => true });
  tl.setActive(true, 0, 'baby'); tl.sample(0);
  const f = run(tl, 16, 90);
  assert.equal(f.move, 0); assert.equal(f.turn, 0); assert.equal(f.scale, 1);
  assert.ok(f.videoAlpha > 0 && f.videoAlpha < 1 && f.others > 0);
  assert.equal(run(tl, 106, 400).atVideo, true);
});

test('icon placement follows the frame', () => {
  const rest = layoutPianoPicker(1600, 1000, 4);
  const tl = createPickerTimeline();
  tl.setActive(true, 0, 'x'); tl.sample(0);
  const f = run(tl, 16, 540);
  const icons = pickerIcons(rest, f, 2, 1600, 1000);
  assert.equal(icons[2].x, 800); assert.equal(icons[2].y, 500); assert.ok(icons[2].r >= rest[2].r);
  assert.equal(icons[0].r, 0); assert.equal(icons[0].alpha, 0);
});

test('only the left button, touch or pen presses anything on the piano', () => {
  const source = readFileSync(new URL('../_5-music/music-piano-controls.v2.js', import.meta.url), 'utf8');
  const start = source.indexOf('function onPointerDown(e) {');
  const guard = source.slice(start, source.indexOf('if (trackVideo.active)', start));
  const pressed = button => new Function('e', `${guard}\nreturn true; }\nreturn onPointerDown(e);`)({ button });
  assert.equal(pressed(0), true);
  for (const button of [1, 2, 3, 4]) assert.equal(pressed(button), undefined, `button ${button}`);
});

test('Raisins leads the song list, and only the simplified piano hides the video panel', async () => {
  const { readFileSync } = await import('node:fs');
  const { isPianoOnly } = await import('../_5-music/music-screen-layout.mjs');
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(read('../_5-music/music-piano-controls.v2.js'), /TRACK_ICON_KEYS = \['raisins',/);
  assert.match(read('../_5-music/music.html'), /get\('embed'\)==='1'\)\{[^}]*MUSIC_PIANO_ONLY=true;\}/);
  assert.equal(isPianoOnly(), false);
  try { globalThis.MUSIC_PIANO_ONLY = true; assert.equal(isPianoOnly(), true); } finally { delete globalThis.MUSIC_PIANO_ONLY; }
});
