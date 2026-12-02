/**
 * Pure per-feature contrast endpoints for Fish highlights.
 * Endpoint values are percentage multipliers: 100 means 1× emissive intensity.
 */
export const HIGHLIGHT_FEATURES = Object.freeze([
  Object.freeze({ key: 'rings', label: 'Rings' }),
  Object.freeze({ key: 'fish', label: 'Fish' }),
  Object.freeze({ key: 'clouds', label: 'Clouds' }),
  Object.freeze({ key: 'cloudBlue', label: 'Cloud blue' }),
  Object.freeze({ key: 'sky', label: 'Sky' }),
  Object.freeze({ key: 'wood', label: 'Wood' }),
  Object.freeze({ key: 'metalPlate', label: 'Metal plate' }),
  Object.freeze({ key: 'redButton', label: 'Red button' }),
  Object.freeze({ key: 'blackButton', label: 'Black button' }),
  Object.freeze({ key: 'scales', label: 'Scales' }),
  Object.freeze({ key: 'trim', label: 'Trim' }),
  Object.freeze({ key: 'frame', label: 'Frame' }),
]);

// Retain the former per-region controls in persisted settings and archives.
// Scales now use a virtual physical light, so these values stay for round-trip
// compatibility but no longer appear as glow controls.
const HIDDEN_FEATURES = Object.freeze([
  Object.freeze({ key: 'scaleLines', label: 'Scale lines' }),
  Object.freeze({ key: 'darkScaleLines', label: 'Dark scale lines' }),
]);
export const HIGHLIGHT_SETTING_KEYS = Object.freeze([
  ...HIGHLIGHT_FEATURES.map(({ key }) => key), ...HIDDEN_FEATURES.map(({ key }) => key),
]);

export const HIGHLIGHT_ENDPOINT_MIN = 0;
export const HIGHLIGHT_ENDPOINT_MAX = 300;

// Existing shared contrast gain is (.08 + 2.32*smoothstep(c)) / 1.24.
// Keep precise percentage defaults in the math; integer sliders may display
// these as 6% and 194% until the user changes either endpoint.
const DEFAULT_MIN = 100 * 0.08 / 1.24;
const DEFAULT_MAX = 100 * 2.4 / 1.24;

export const DEFAULT_HIGHLIGHT_SETTINGS = Object.freeze(Object.fromEntries(
  HIGHLIGHT_SETTING_KEYS.map(key => [key, Object.freeze({ min: DEFAULT_MIN, max: DEFAULT_MAX })]),
));

const featureKeys = new Set(HIGHLIGHT_SETTING_KEYS);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isEndpoint = value => Number.isFinite(value)
  && value >= HIGHLIGHT_ENDPOINT_MIN && value <= HIGHLIGHT_ENDPOINT_MAX;

/** Validate complete settings; values must be integer percentages or exact defaults. */
export function validateHighlightSettings(settings) {
  if (!isRecord(settings)) return false;
  if (Object.keys(settings).length !== featureKeys.size
    || Object.keys(settings).some(key => !featureKeys.has(key))) return false;
  for (const key of featureKeys) {
    const pair = settings[key];
    if (!isRecord(pair) || !isEndpoint(pair.min) || !isEndpoint(pair.max)
      || Object.keys(pair).length !== 2 || Object.keys(pair).some(key => key !== 'min' && key !== 'max')
      || !isSliderValue(pair.min, DEFAULT_MIN) || !isSliderValue(pair.max, DEFAULT_MAX)
      || pair.min > pair.max) return false;
  }
  return true;
}

/** Accept current archives plus the pre-Sky/pre-dark-trace v1 shape for migration. */
export function validateHighlightArchiveSettings(settings) {
  if (validateHighlightSettings(settings)) return true;
  if (!isRecord(settings)) return false;
  const legacyKeys = HIGHLIGHT_SETTING_KEYS.filter(key => key !== 'sky' && key !== 'darkScaleLines');
  if (Object.keys(settings).length !== legacyKeys.length
    || Object.keys(settings).some(key => !legacyKeys.includes(key))) return false;
  for (const key of legacyKeys) {
    const pair = settings[key];
    if (!isRecord(pair) || !isEndpoint(pair.min) || !isEndpoint(pair.max)
      || Object.keys(pair).length !== 2 || Object.keys(pair).some(key => key !== 'min' && key !== 'max')
      || !isSliderValue(pair.min, DEFAULT_MIN) || !isSliderValue(pair.max, DEFAULT_MAX)
      || pair.min > pair.max) return false;
  }
  return true;
}

/**
 * Normalize partial, imported, or stale settings to a complete safe object.
 * Invalid/missing endpoints use that feature's defaults; valid inverted pairs
 * are swapped so a malformed archive cannot create a descending range.
 */
export function normalizeHighlightSettings(settings) {
  const source = isRecord(settings) ? settings : {};
  const result = {};
  for (const key of HIGHLIGHT_SETTING_KEYS) {
    const pair = isRecord(source[key]) ? source[key] : {};
    let min = normalizeEndpoint(pair.min, DEFAULT_MIN);
    let max = normalizeEndpoint(pair.max, DEFAULT_MAX);
    if (min > max) [min, max] = [max, min];
    result[key] = { min, max };
  }
  return result;
}

function normalizeEndpoint(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value === fallback) return fallback;
  return Math.round(Math.min(HIGHLIGHT_ENDPOINT_MAX, Math.max(HIGHLIGHT_ENDPOINT_MIN, value)));
}

function isSliderValue(value, preciseDefault) {
  return Number.isInteger(value) || value === preciseDefault;
}

/** Return the feature's interpolated emissive multiplier for shared contrast. */
export function interpolateHighlightGain(settings, feature, contrast) {
  if (!featureKeys.has(feature)) throw new RangeError(`Unknown Fish highlight feature: ${feature}`);
  const normalized = normalizeHighlightSettings(settings);
  const pair = normalized[feature];
  const c = Number.isFinite(contrast) ? Math.min(1, Math.max(0, contrast)) : 0.5;
  const eased = c * c * (3 - 2 * c);
  return (pair.min + (pair.max - pair.min) * eased) / 100;
}
