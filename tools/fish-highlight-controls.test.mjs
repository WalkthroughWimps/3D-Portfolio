import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HIGHLIGHT_SETTINGS,
  HIGHLIGHT_FEATURES,
  HIGHLIGHT_SETTING_KEYS,
  HIGHLIGHT_ENDPOINT_MIN,
  HIGHLIGHT_ENDPOINT_MAX,
  interpolateHighlightGain,
  normalizeHighlightSettings,
  validateHighlightArchiveSettings,
  validateHighlightSettings,
} from '../_1-about/faces/about/highlight-controls.mjs';

test('defaults preserve the existing curve at both endpoints and its midpoint', () => {
  assert.equal(HIGHLIGHT_FEATURES.length, 12);
  assert.deepEqual(Object.keys(DEFAULT_HIGHLIGHT_SETTINGS), HIGHLIGHT_SETTING_KEYS);
  assert.equal(validateHighlightSettings(DEFAULT_HIGHLIGHT_SETTINGS), true);
  for (const contrast of [0, 0.5, 1]) {
    const expected = (0.08 + 2.32 * contrast * contrast * (3 - 2 * contrast)) / 1.24;
    assert.ok(Math.abs(interpolateHighlightGain(DEFAULT_HIGHLIGHT_SETTINGS, 'fish', contrast) - expected) < 1e-12);
  }
  assert.deepEqual(normalizeHighlightSettings(DEFAULT_HIGHLIGHT_SETTINGS), DEFAULT_HIGHLIGHT_SETTINGS);
});

test('older saved highlight settings keep their values and default the new regions', () => {
  const previous = Object.fromEntries(HIGHLIGHT_SETTING_KEYS
    .filter(key => key !== 'sky' && key !== 'darkScaleLines')
    .map(key => [key, { min: 20, max: 160 }]));
  const migrated = normalizeHighlightSettings(previous);
  assert.equal(validateHighlightSettings(previous), false);
  assert.equal(validateHighlightArchiveSettings(previous), true);
  assert.deepEqual(migrated.cloudBlue, { min: 20, max: 160 });
  assert.deepEqual(migrated.scaleLines, { min: 20, max: 160 });
  assert.deepEqual(migrated.sky, DEFAULT_HIGHLIGHT_SETTINGS.sky);
  assert.deepEqual(migrated.darkScaleLines, DEFAULT_HIGHLIGHT_SETTINGS.darkScaleLines);
  assert.equal(validateHighlightSettings(migrated), true);
});

test('normalization fills missing/invalid endpoints, clamps bounds, and repairs inverted ranges', () => {
  const normalized = normalizeHighlightSettings({
    fish: { min: 240, max: 10 },
    rings: { min: -20, max: 450 },
    scales: { min: Number.NaN, max: 150 },
  });
  assert.deepEqual(normalized.fish, { min: 10, max: 240 });
  assert.deepEqual(normalized.rings, { min: HIGHLIGHT_ENDPOINT_MIN, max: HIGHLIGHT_ENDPOINT_MAX });
  assert.deepEqual(normalized.scales, { min: DEFAULT_HIGHLIGHT_SETTINGS.scales.min, max: 150 });
  assert.deepEqual(normalized.clouds, DEFAULT_HIGHLIGHT_SETTINGS.clouds);
  assert.equal(validateHighlightSettings(normalized), true);
});

test('validation rejects incomplete, out-of-range, fractional, and inverted values', () => {
  assert.equal(validateHighlightSettings(null), false);
  assert.equal(validateHighlightSettings({}), false);
  const base = normalizeHighlightSettings();
  for (const candidate of [
    { ...base, fish: { min: -1, max: 100 } },
    { ...base, fish: { min: 0.5, max: 100 } },
    { ...base, fish: { min: 101, max: 100 } },
    { ...base, fish: { min: 0, max: 301 } },
  ]) assert.equal(validateHighlightSettings(candidate), false);
  assert.equal(validateHighlightSettings({ ...base, unexpected: { min: 1, max: 2 } }), false);
  assert.equal(validateHighlightSettings({ ...base, fish: { min: base.fish.min, max: base.fish.max, legacy: true } }), false);
});

test('feature endpoints interpolate independently with clamped smoothstep contrast', () => {
  const settings = normalizeHighlightSettings({
    fish: { min: 0, max: 200 },
    scales: { min: 100, max: 300 },
  });
  assert.equal(interpolateHighlightGain(settings, 'fish', 0), 0);
  assert.equal(interpolateHighlightGain(settings, 'fish', 1), 2);
  assert.equal(interpolateHighlightGain(settings, 'scales', 0), 1);
  assert.equal(interpolateHighlightGain(settings, 'scales', 1), 3);
  assert.equal(interpolateHighlightGain(settings, 'fish', -2), 0);
  assert.equal(interpolateHighlightGain(settings, 'fish', 2), 2);
  assert.equal(interpolateHighlightGain(settings, 'fish', 0.5), 1);
  assert.throws(() => interpolateHighlightGain(settings, 'unknown', 0.5), RangeError);
});
