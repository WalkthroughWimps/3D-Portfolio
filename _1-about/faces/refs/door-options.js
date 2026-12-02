import {REFS_EXPORTED_DEFAULTS} from './exported-defaults.js';

export const REFS_DOOR_IDS = Object.freeze(['leftBay', 'rightBay', 'leftCrescent',
  'rightCrescent', 'leftArch', 'rightArch', 'plaque']);

export const REFS_WALLPAPER_GROUPS = Object.freeze({
  tall: Object.freeze(['leftBay', 'rightBay']),
  crescents: Object.freeze(['leftCrescent', 'rightCrescent']),
  arches: Object.freeze(['leftArch', 'rightArch']),
  plaque: Object.freeze(['plaque'])
});
export const REFS_DEFAULT_STRIPE_COLOR = '#B7DDF0';

const wallpaperGroupForDoor = id => id === 'leftBay' || id === 'rightBay' ? 'tall' :
  id === 'leftCrescent' || id === 'rightCrescent' ? 'crescents' :
    id === 'leftArch' || id === 'rightArch' ? 'arches' : 'plaque';

export const REFS_DEFAULT_DOORS = Object.freeze(Object.fromEntries(REFS_DOOR_IDS.map(id => {
  const crescent = id === 'leftCrescent' || id === 'rightCrescent';
  return [id, Object.freeze({...REFS_EXPORTED_DEFAULTS.doors[id],
    ...(crescent ? {type: 'none', open: false} : {}),
    ...(crescent ? {crescentDefaultVersion: 1} : {}),
    gripColor: '#153d67', interiorColor: '#a9a17e'})];
})));

const oneOf = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;
export function normalizeRefsDoors(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return Object.fromEntries(REFS_DOOR_IDS.map(id => {
    const prior = REFS_DEFAULT_DOORS[id];
    const candidate = source[id] && typeof source[id] === 'object' && !Array.isArray(source[id]) ? source[id] : {};
    const crescent = id === 'leftCrescent' || id === 'rightCrescent';
    // One-time migration clears the old hinged defaults while preserving any
    // later, explicitly saved choice for these compartments.
    const migrateCrescent = crescent && candidate.crescentDefaultVersion !== 1;
    const type = migrateCrescent ? 'none' : oneOf(candidate.type, ['hinged', 'rotating', 'none'], prior.type);
    const hinge = oneOf(candidate.hinge, ['left', 'right', 'top', 'bottom'], prior.hinge);
    const axis = oneOf(candidate.axis, ['vertical', 'horizontal'], prior.axis);
    const direction = oneOf(candidate.direction, type === 'rotating' ?
      ['clockwise', 'counterclockwise'] : ['out', 'in'], type === 'rotating' ?
      (prior.direction === 'counterclockwise' ? 'counterclockwise' : 'clockwise') : 'out');
    const numeric = Number(candidate.angle);
    const angle = Number.isFinite(numeric) ? Math.max(5, Math.min(type === 'rotating' ? 180 : 135, numeric)) : prior.angle;
    const trimStyle = oneOf(candidate.trimStyle, ['solid', 'dots', 'dashes', 'double', 'fancy'],
      prior.trimStyle ?? 'solid');
    const trimWidthValue = Number(candidate.trimWidth);
    const trimWidth = Number.isFinite(trimWidthValue) ? Math.max(.0005, Math.min(.006, trimWidthValue)) :
      (prior.trimWidth ?? .0015);
    const wallpaperType = oneOf(candidate.wallpaperType, ['floral', 'plain', 'stripes'],
      wallpaperGroupForDoor(id) === 'tall' ? 'stripes' : 'floral');
    const stripeWidthValue = Number(candidate.stripeWidth);
    const stripeWidth = Number.isFinite(stripeWidthValue) ?
      Math.max(.00025, Math.min(.006, stripeWidthValue)) : .0008;
    const stripeMultiplier = (value, fallback, min, max) => Number.isFinite(Number(value)) ?
      Math.max(min, Math.min(max, Number(value))) : fallback;
    const stripeMinWidthMultiplier = stripeMultiplier(candidate.stripeMinWidthMultiplier, 1, 1, 6);
    const stripeMaxWidthMultiplier = Math.max(stripeMinWidthMultiplier,
      stripeMultiplier(candidate.stripeMaxWidthMultiplier, 6, 1, 6));
    const stripeMinGapMultiplier = stripeMultiplier(candidate.stripeMinGapMultiplier, 2, 2, 8);
    const stripeMaxGapMultiplier = Math.max(stripeMinGapMultiplier,
      stripeMultiplier(candidate.stripeMaxGapMultiplier, 8, 2, 8));
    const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : fallback;
    return [id, {type, hinge, axis, direction, angle,
      open: migrateCrescent ? false : typeof candidate.open === 'boolean' ? candidate.open : prior.open,
      ...(crescent ? {crescentDefaultVersion: 1} : {}),
      trim: typeof candidate.trim === 'boolean' ? candidate.trim : Boolean(prior.trim),
      trimStyle, trimWidth,
      gripColor: color(candidate.gripColor, prior.gripColor ?? '#153d67'),
      interiorColor: color(candidate.interiorColor, prior.interiorColor ?? '#a9a17e'),
      stripeColor: color(candidate.stripeColor, REFS_DEFAULT_STRIPE_COLOR),
      wallpaperType, stripeWidth, stripeMinWidthMultiplier, stripeMaxWidthMultiplier,
      stripeMinGapMultiplier, stripeMaxGapMultiplier}];
  }));
}
