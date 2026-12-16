// Standalone toy piano: the song picker's layout, its text cooldown and the
// timing of the pick / return animation. Everything here is pure (time is
// passed in), so tests can step it frame by frame.

const clamp01 = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const smooth = t => { const p = clamp01(t); return p * p * (3 - 2 * p); };
const lerp = (a, b, t) => a + (b - a) * t;

export const PICKER_TIMING = Object.freeze({
  glideMs: 520,       // the others leave while the chosen icon glides to the center
  spinMs: 480,        // the chosen icon fades out, turning half a circle and shrinking
  reducedMs: 180,     // reduced motion: a plain crossfade, nothing moves
  maxStepMs: 100      // a hidden tab never jumps the animation
});

export const PICKER_TEXT = Object.freeze({
  heading: 'Play tracks',
  prompt: 'Choose a track',
  settleMs: 120,      // hover must rest on an icon this long before the line changes
  holdMs: 450,        // a line stays at least this long
  returnMs: 600,      // after the pointer leaves, the prompt waits this long
  fadeMs: 160
});

// Two rows of two big pictures between the heading and the prompt.
export function layoutPianoPicker(width, height, count = 4) {
  const rows = Math.ceil(count / 2);
  const top = height * .2, bottom = height * .84;
  const rowGap = height * .05;
  const r = Math.min((bottom - top - rowGap * (rows - 1)) / rows / 2, width * .16);
  const colGap = height * .24;
  const pitchX = r * 2 + colGap, pitchY = r * 2 + rowGap;
  const startY = (top + bottom) / 2 - pitchY * (rows - 1) / 2;
  return Array.from({ length: count }, (_, i) => {
    const alone = i === count - 1 && count % 2 === 1;
    return { x: width / 2 + (alone ? 0 : ((i % 2) - .5) * pitchX), y: startY + Math.floor(i / 2) * pitchY, r };
  });
}

// Where the chosen icon waits at the center, and how big it is there.
export function pickerCenterIcon(width, height, rest) {
  return { x: width / 2, y: height / 2, r: Math.max(rest.r, Math.min(height * .2, width * .16)) };
}

// One scalar position on a timeline: 0 = picker showing, total = song showing.
// Playing forward is the pick, playing it back is the return, so an
// interruption simply reverses from wherever the animation is.
export function createPickerTimeline({ reduced = () => false, timing = PICKER_TIMING } = {}) {
  let t = 0, dir = 0, last = null, key = null;
  const total = () => reduced() ? timing.reducedMs : timing.glideMs + timing.spinMs;
  const rescale = (wasReduced) => { if (wasReduced !== reduced()) t = t / (wasReduced ? timing.reducedMs : timing.glideMs + timing.spinMs) * total(); };
  let lastReduced = reduced();

  function advance(now) {
    const nowReduced = reduced();
    if (nowReduced !== lastReduced) { rescale(lastReduced); lastReduced = nowReduced; }
    if (last !== null && dir !== 0) {
      const step = Math.max(0, Math.min(timing.maxStepMs, now - last));
      t = Math.max(0, Math.min(total(), t + dir * step));
      if (dir < 0 && t === 0) { key = null; dir = 0; }
      else if (dir > 0 && t === total()) dir = 0;
    }
    last = now;
  }
  function frame() {
    const T = total();
    const reducedNow = reduced();
    const glide = reducedNow ? 0 : smooth(t / timing.glideMs);
    const spinP = reducedNow ? 0 : smooth((t - timing.glideMs) / timing.spinMs);
    const fade = reducedNow ? smooth(t / T) : 0;
    const others = reducedNow ? fade : glide;
    const chosenAlpha = reducedNow ? 1 - fade : 1 - spinP;
    return {
      key, t, total: T, direction: dir,
      others,                                  // 0 all shown ... 1 the others are gone
      move: glide,                             // chosen icon: 0 in its place ... 1 at the center
      turn: spinP * Math.PI,                   // chosen icon's rotation
      scale: reducedNow ? 1 : 1 - .9 * spinP,  // chosen icon's size factor
      chosenAlpha,
      videoAlpha: reducedNow ? fade : spinP,
      textAlpha: 1 - others,                   // heading
      promptAlpha: chosenAlpha,                // prompt / title line
      picker: t < T,                           // anything of the picker is visible
      atVideo: t >= T,
      // Icons can be chosen once they are (nearly) back and nothing is moving away.
      interactive: t === 0 || (dir <= 0 && t < (reducedNow ? T * .3 : timing.glideMs * .35))
    };
  }
  return {
    // on = a song is chosen (or playing); off = back to the picker
    setActive(on, now, chosenKey = key) {
      advance(now);
      if (on) {
        if (chosenKey !== key) { if (key !== null) t = 0; key = chosenKey; }
        if (t < total()) dir = 1;
      } else if (t > 0) dir = -1;
      if (!on && t === 0) key = null;
    },
    sample(now) { advance(now); return frame(); },
    busy() { return dir !== 0; },
    get key() { return key; }
  };
}

// The picker's second line. It follows a requested text, but never changes
// faster than a person can read, and crossfades when it does.
export function createPromptText({ rest = PICKER_TEXT.prompt, settleMs = PICKER_TEXT.settleMs, holdMs = PICKER_TEXT.holdMs,
  returnMs = PICKER_TEXT.returnMs, fadeMs = PICKER_TEXT.fadeMs, reduced = () => false } = {}) {
  let shown = rest, since = -Infinity;      // the text on screen and when it appeared
  let want = rest, wantSince = 0, immediate = false;
  let fade = null;                          // { to, start }

  function settle(now) {
    if (fade) {
      const ms = reduced() ? 0 : fadeMs;
      if (now - fade.start >= ms) { shown = fade.to; since = fade.start + ms; fade = null; } else return;
    }
    if (want === shown) return;
    const delay = immediate ? 0 : (want === rest ? returnMs : settleMs);
    const due = immediate ? wantSince : Math.max(wantSince + delay, since + holdMs);
    if (now >= due) { fade = { to: want, start: due }; settle(now); }
  }
  return {
    // text = a title, or null for the prompt. immediate skips the cooldown (a song was picked).
    request(text, now, { force = false } = {}) {
      const next = text || rest;
      settle(now);
      if (next === want && !force) return;
      if (next !== want) { want = next; wantSince = now; }
      immediate = force;
    },
    sample(now) {
      settle(now);
      if (!fade) return { text: shown, alpha: 1, incoming: null, incomingAlpha: 0 };
      const p = clamp01((now - fade.start) / Math.max(1, reduced() ? 0 : fadeMs));
      return { text: shown, alpha: 1 - p, incoming: fade.to, incomingAlpha: p };
    },
    busy(now) { settle(now); return !!fade || want !== shown; },
    get shown() { return shown; }
  };
}

// The chosen icon and the others, drawn from a timeline frame.
export function pickerIcons(circles, f, selectedIndex, width, height) {
  const center = selectedIndex >= 0 ? pickerCenterIcon(width, height, circles[selectedIndex]) : null;
  return circles.map((c, i) => {
    if (i !== selectedIndex) return { x: c.x, y: c.y, r: c.r * (1 - f.others), alpha: 1 - f.others, rotation: 0 };
    return {
      x: lerp(c.x, center.x, f.move), y: lerp(c.y, center.y, f.move),
      r: lerp(c.r, center.r, f.move) * f.scale, alpha: f.chosenAlpha, rotation: f.turn
    };
  });
}
