import { TRANSFORM_RESET_EASINGS } from './transform-easing.js';

export const SCHEMA_VERSION = 3;
export const A11Y_KEY = 'site.a11y.settings';
export const SCHEMA_KEY = 'site.settings.schemaVersion';
// Declare new faces here so their persistent fields and common controls agree.
export const ABOUT_FACES = Object.freeze({about: 'Fish', skills: 'Skills', notes: 'Notes', clock: 'Clock', refs: 'About', odd: 'Oddio'});
export const VIDEO_EXPLAINER_DEFAULTS = Object.freeze({
  'online-classes': { title: 'Online Classes', text: 'Remote learning cuts and overlays.' },
  'a-list-videos': { title: 'A-List Videos', text: 'Promo edits and highlights.' },
  'news-broadcast': { title: 'News Broadcast', text: 'Broadcast-style segments.' },
  'neotube-studios': { title: 'NeoTube Studios', text: 'Studio-branded content.' },
  'music-videos': { title: 'Music Videos', text: 'Music-driven visuals and edits.' },
  'random-vids': { title: 'Random Vids', text: 'Favorite mixes and experiments.' }
});
const numeric = (min, max, snap = false) => value => {
  if (value === null || value === undefined || value === '' || (typeof value === 'string' && !value.trim())) return undefined;
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  const clamped = Math.max(min, Math.min(max, n));
  return snap ? Math.round(clamped / 5) * 5 : clamped;
};
const steppedNumeric = (min, max, step) => value => {
  const parsed = numeric(min, max)(value);
  if (parsed === undefined) return undefined;
  const precision = Math.max(0, String(step).split('.')[1]?.length || 0);
  const snapped = Math.round(parsed / step) * step;
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(precision));
};
const bool = value => value === true || value === 'true' ? true : value === false || value === 'false' ? false : undefined;
const choice = (...values) => value => values.includes(value) ? value : undefined;
const resetEasing = value => value === null || value === '' || value === 'null' ? null : choice(...TRANSFORM_RESET_EASINGS.map(([id]) => id))(value);
const explainerText = value => typeof value === 'string' && value.length <= 1200 ? value.replace(/\r\n?/g, '\n') : undefined;
const color = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
const musicMidiSyncOffsets = value => {
  if (typeof value !== 'string' || value.length > 8000) return undefined;
  try {
    const data = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
    const entries = Object.entries(data);
    if (entries.some(([song, ms]) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(song) || song.length > 64 ||
      typeof ms !== 'number' || !Number.isFinite(ms) || Math.abs(ms) > 3000)) return undefined;
    return JSON.stringify(Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)).map(([song, ms]) => [song, Math.round(ms / 5) * 5])));
  } catch { return undefined; }
};
const clockFinishes = value => {
  if (typeof value !== 'string' || value.length > 12000) return undefined;
  try {
    const data = JSON.parse(value);
    const names = ['all', 'clock-drive', ...Array.from({length: 9}, (_, i) => `clock-minute-${i + 1}`), ...Array.from({length: 6}, (_, i) => `clock-second-${i + 1}`), 'clock-ring'];
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(name => !names.includes(name))) return undefined;
    if (Object.values(data).some(item => !item || typeof item !== 'object' || !['brass', 'steel', 'copper', 'antique', 'custom', 'glass-clear', 'glass-cloudy', 'glass-frosted'].includes(item.preset) ||
      (item.color !== undefined && !color(item.color)) || (item.metalness !== undefined && numeric(0, 1)(item.metalness) === undefined) ||
      (item.roughness !== undefined && numeric(0, 1)(item.roughness) === undefined) ||
      (item.transparency !== undefined && numeric(0, .98)(item.transparency) === undefined) ||
      (item.cloudiness !== undefined && numeric(0, 1)(item.cloudiness) === undefined) ||
      (item.polish !== undefined && numeric(0, 1)(item.polish) === undefined) ||
      (item.gearStyle !== undefined && !['authored', 'spokes', 'perforated', 'solid', 'spiral-cw', 'spiral-ccw', 'ornate'].includes(item.gearStyle)) ||
      (item.sideFinish !== undefined && !['none', 'brass', 'steel', 'copper'].includes(item.sideFinish)) ||
      (item.sideDepth !== undefined && numeric(0, .45)(item.sideDepth) === undefined))) return undefined;
    return value;
  } catch { return undefined; }
};
const podConfig = value => {
  if (typeof value !== 'string' || value.length > 180000) return undefined;
  if (!value) return '';
  try {
    const slots = JSON.parse(value);
    const actions = new Set(['play','reverse','stop','record','wind:1','wind:5','wind:-1','wind:-5','bell','loop','output','upload','undo','redo','console','audition','split','join','reverse-clip']);
    const icons = new Set(['auto',...actions]);
    if (!Array.isArray(slots) || slots.length !== 4 || new Set(slots.map(slot => slot?.action)).size !== 4) return undefined;
    if (!slots.every(slot => slot && actions.has(slot.action) && (slot.color === '' || color(slot.color)) && icons.has(slot.icon) && (slot.image === '' || (typeof slot.image === 'string' && slot.image.length <= 44000 && /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(slot.image))))) return undefined;
    return value;
  } catch { return undefined; }
};
export const SETTINGS_FIELDS = Object.freeze({
  'header.useLegacy': { key: 'site.header.useLegacy', default: false, parse: bool },
  'header.showFull': { key: 'site.header.showFull', default: false, parse: bool },
  'header.useLegacyNavbar': { key: 'site.header.useLegacyNavbar', default: false, parse: bool },
  'about.centerOnViewport': { key: 'site.about.centerOnViewport', default: false, parse: bool },
  'music.centerOnViewport': { key: 'site.music.centerOnViewport', default: false, parse: bool },
  'graphics.centerOnViewport': { key: 'site.graphics.centerOnViewport', default: false, parse: bool },
  'graphics.shelfRotation': { key: 'site.graphics.shelfRotation', default: false, parse: bool },
  'graphics.videoRotation': { key: 'site.graphics.videoRotation', default: false, parse: bool },
  'graphics.videoZoom': { key: 'site.graphics.videoZoom', default: false, parse: bool },
  'graphics.pageSurfaceType': { key: 'site.graphics.pageSurfaceType', default: 'paper', parse: choice('paper', 'felt', 'woven', 'smooth') },
  'graphics.pageSurfaceStrength': { key: 'site.graphics.pageSurfaceStrength', default: .18, parse: numeric(0, 2) },
  'graphics.pageSurfaceScale': { key: 'site.graphics.pageSurfaceScale', default: 1, parse: numeric(.5, 3) },
  'graphics.pageSurfaceInk': { key: 'site.graphics.pageSurfaceInk', default: .35, parse: numeric(0, 1) },
  'games.centerOnViewport': { key: 'site.games.centerOnViewport', default: false, parse: bool },
  'videos.centerOnViewport': { key: 'site.videos.centerOnViewport', default: false, parse: bool },
  ...Object.fromEntries(Object.entries(VIDEO_EXPLAINER_DEFAULTS).map(([id, item]) => [
    `videos.explainer.${id}`, { key: `site.videos.explainer.${id}`, default: item.text, parse: explainerText }
  ])),
  'videos.explainerSize': { key: 'site.videos.explainerSize', default: 46, parse: numeric(18, 72) },
  'videos.explainerFont': { key: 'site.videos.explainerFont', default: 'sans', parse: choice('sans', 'serif', 'mono') },
  'videos.explainerStyle': { key: 'site.videos.explainerStyle', default: 'normal', parse: choice('normal', 'bold', 'italic', 'bold italic') },
  'videos.explainerAlign': { key: 'site.videos.explainerAlign', default: 'center', parse: choice('left', 'center', 'right') },
  'videos.explainerPlacement': { key: 'site.videos.explainerPlacement', default: 'center', parse: choice('center', 'follow', ...Object.keys(VIDEO_EXPLAINER_DEFAULTS)) },
  'docs.centerOnViewport': { key: 'site.docs.centerOnViewport', default: false, parse: bool },
  'cube.faceSnap': { key: 'site.cube.faceSnap', default: false, parse: bool },
  'cube.lockedRotation': { key: 'site.cube.lockedRotation', default: false, parse: bool },
  'cube.faceRotation': { key: 'site.cube.faceRotation', default: false, parse: bool },
  'cube.faceArrows': { key: 'site.cube.faceArrows', default: false, parse: bool },
  'cube.arrowSpeed': { key: 'site.cube.arrowSpeed', default: 1, parse: numeric(.25, 3) },
  'cube.uprightFaces': { key: 'site.cube.uprightFaces', default: true, parse: bool },
  'cube.showShell': { key: 'site.cube.showShell', default: true, parse: bool },
  ...Object.fromEntries(Object.keys(ABOUT_FACES).flatMap(face => [
    [`about.${face}.enabled`, {key: `site.about.${face}.enabled`, default: true, parse: bool}],
    [`about.${face}.showBacking`, {key: `site.about.${face}.showBacking`, default: true, parse: bool}]
  ])),
  'about.odd.armSpeed': {key: 'site.about.odd.armSpeed', default: 1.75, parse: numeric(.25, 3)},
  'about.odd.sewingAnimations': {key:'site.about.odd.sewing-animations',default:true,parse:bool},
  'about.odd.innerRotation': {key:'site.about.odd.inner-rotation',default:'none',parse:choice('none','clockwise','counterclockwise')},
  'about.odd.innerSpeed': {key:'site.about.odd.inner-speed',default:1,parse:numeric(.2,5)},
  ...Object.fromEntries(Object.entries({mainMeterWidth:1,mainMeterHeight:1,trackMeterWidth:1.1,trackMeterHeight:1.1}).map(([name,value])=>[
    'about.odd.'+name,{key:'site.about.odd.'+name,default:value,parse:numeric(.6,1.1)}
  ])),
  'about.odd.separateSpeeds': {key: 'site.about.odd.separateSpeeds', default: false, parse: bool},
  'about.odd.foldSpeed': {key: 'site.about.odd.foldSpeed', default: 1.8, parse: numeric(.25, 3)},
  'about.odd.jams': {key: 'site.about.odd.jams', default: false, parse: bool},
  'about.odd.jamFrequency': {key: 'site.about.odd.jamFrequency', default: 100, parse: numeric(0, 100)},
  'about.odd.highlightColor': {key: 'site.about.odd.highlightColor', default: '#d9f5ff', parse: color},
  'about.odd.trackMetersReady': {key:'site.about.odd.track-meters-ready',default:true,parse:bool},
  ...Object.fromEntries(['Transport','Shuttle'].flatMap(id=>[
    [`about.odd.addon${id}FlipX`,{key:`site.about.odd.addon-${id.toLowerCase()}-flip-x`,default:id==='Shuttle',parse:bool}],
    [`about.odd.addon${id}FlipY`,{key:`site.about.odd.addon-${id.toLowerCase()}-flip-y`,default:id==='Transport',parse:bool}],
    [`about.odd.pod${id}Config`,{key:`site.about.odd.pod-${id.toLowerCase()}-config`,default:id==='Shuttle'?JSON.stringify(['wind:-1','wind:1','wind:-5','wind:5'].map(action=>({action,color:'',icon:'auto',image:''}))):'',parse:podConfig}]
  ])),
  ...Object.fromEntries(Object.entries({Meter:{side:'right',host:'upper',gap:2.5,y:39},Transport:{side:'right',host:'lower',gap:7,y:-27.95},Shuttle:{side:'left',host:'lower',gap:7,y:-27.95},TrackMeters:{side:'left',host:'upper',gap:2.5,y:39}}).flatMap(([id,value])=>[
    [`about.odd.addon${id}Side`,{key:`site.about.odd.addon-${id.toLowerCase()}-side`,default:value.side,parse:choice('left','right')}],
    [`about.odd.addon${id}Host`,{key:`site.about.odd.addon-${id.toLowerCase()}-host`,default:value.host,parse:choice('upper','lower')}],
    [`about.odd.addon${id}Gap`,{key:`site.about.odd.addon-${id.toLowerCase()}-gap`,default:value.gap,parse:numeric(0,30)}],
    [`about.odd.addon${id}Y`,{key:`site.about.odd.addon-${id.toLowerCase()}-y`,default:value.y,parse:numeric(-82,82)}]
  ])),
  'about.odd.layoutSnapCtrl': {key:'site.about.odd.layout-snap-ctrl',default:1,parse:numeric(.01,10)},
  'about.odd.layoutSnapShift': {key:'site.about.odd.layout-snap-shift',default:.01,parse:numeric(.01,10)},
  'about.odd.layoutSnapBoth': {key:'site.about.odd.layout-snap-both',default:.1,parse:numeric(.01,10)},
  'about.odd.stackBlends': {key: 'site.about.odd.stackBlends', default: true, parse: bool},
  'about.odd.tickSpacingMs': {key: 'site.about.odd.tickSpacingMs', default: 200, parse: value => {const parsed=numeric(50,1000)(value);return parsed===undefined?undefined:Math.round(parsed);}},
  'about.odd.particles': {key: 'site.about.odd.particles', default: true, parse: bool},
  'about.odd.particleDensity': {key: 'site.about.odd.particleDensity', default: 180, parse: numeric(0, 240)},
  'about.odd.particleLife': {key: 'site.about.odd.particleLife', default: 1.15, parse: numeric(.25, 3)},
  'about.odd.particleSize': {key: 'site.about.odd.particleSize', default: 2.15, parse: numeric(.25, 3)},
  'about.odd.particleWind': {key: 'site.about.odd.particleWind', default: -2, parse: numeric(-2, 2)},
  'about.odd.particleSpread': {key: 'site.about.odd.particleSpread', default: 3, parse: numeric(0, 3)},
  ...Object.fromEntries(['#cf542c', '#188b91', '#dfaa27', '#788b36'].map((value, i) =>
    [`about.odd.color${i + 1}`, {key: `site.about.odd.color${i + 1}`, default: value, parse: color}])),
  'about.notes.armSpeed': {key: 'site.about.notes.armSpeed', default: 1, parse: numeric(.25, 3)},
  'about.notes.separateSpeeds': {key: 'site.about.notes.separateSpeeds', default: false, parse: bool},
  'about.notes.foldSpeed': {key: 'site.about.notes.foldSpeed', default: 1, parse: numeric(.25, 3)},
  'about.notes.showClippedArt': {key: 'site.about.notes.clipped', default: true, parse: bool},
  'about.notes.rearArtwork': {key: 'site.about.notes.rearArtwork', default: true, parse: bool},
  'about.notes.projector': {key: 'site.about.notes.projector', default: true, parse: bool},
  'about.notes.backingProjection': {key: 'site.about.notes.backingProjection', default: true, parse: bool},
  'about.notes.fitInterior': {key: 'site.about.notes.fitInterior', default: false, parse: bool},
  'about.clock.timeOffsetSeconds': {key: 'site.about.clock.timeOffsetSeconds', default: 0, parse: numeric(-1000000000, 1000000000)},
  'about.clock.markerPhase': {key: 'site.about.clock.markerPhase', default: 0, parse: numeric(-1000000, 1000000)},
  'about.clock.showGroove': {key: 'site.about.clock.showGroove', default: true, parse: bool},
  'about.clock.grooveColor': {key: 'site.about.clock.grooveColor', default: '#a98b55', parse: color},
  'about.clock.gearSpeed': {key: 'site.about.clock.gearSpeed', default: 150, parse: value => {
    const speed = Number(value);
    return value !== null && value !== undefined && value !== '' && [1, 30, 60, 120, 150].includes(speed) ? speed : undefined;
  }},
  'about.clock.gearFinishes': {key: 'site.about.clock.gearFinishes', default: '', parse: value => value === '' ? '' : clockFinishes(value)},
  'about.clock.spiralCount': {key: 'site.about.clock.spiral-count', default: 2, parse: value => Math.round(numeric(2, 10)(value) ?? 2)},
  'about.clock.spiralTurnsMode': {key: 'site.about.clock.spiral-turns-mode', default: 'together', parse: choice('together', 'independent')},
  'about.clock.spiralTurns': {key: 'site.about.clock.spiral-turns', default: 1.35, parse: numeric(.5, 3)},
  'about.clock.blueSpiralTurns': {key: 'site.about.clock.blue-spiral-turns', default: 1.35, parse: numeric(.5, 3)},
  'about.clock.greenSpiralTurns': {key: 'site.about.clock.green-spiral-turns', default: 1.35, parse: numeric(.5, 3)},
  'about.clock.spiralColorsMode': {key: 'site.about.clock.spiral-colors-mode', default: 'independent', parse: choice('together', 'independent')},
  'about.clock.spiralColor': {key: 'site.about.clock.spiral-color', default: '#65baff', parse: color},
  'about.clock.blueSpiralColor': {key: 'site.about.clock.blue-spiral-color', default: '#65baff', parse: color},
  'about.clock.greenSpiralColor': {key: 'site.about.clock.green-spiral-color', default: '#65c878', parse: color},
  'about.clock.spiralRotationMode': {key: 'site.about.clock.spiral-rotation-mode', default: 'together', parse: choice('together', 'independent')},
  'about.clock.spiralRotationDirection': {key: 'site.about.clock.spiral-rotation-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.spiralGrowthDirection': {key: 'site.about.clock.spiral-growth-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.spiralRotationSpeed': {key: 'site.about.clock.spiral-rotation-speed', default: 1 / 60, parse: numeric(0, .25)},
  'about.clock.blueSpiralRotationDirection': {key: 'site.about.clock.blue-spiral-rotation-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.blueSpiralGrowthDirection': {key: 'site.about.clock.blue-spiral-growth-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.blueSpiralRotationSpeed': {key: 'site.about.clock.blue-spiral-rotation-speed', default: 1 / 60, parse: numeric(0, .25)},
  'about.clock.greenSpiralRotationDirection': {key: 'site.about.clock.green-spiral-rotation-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.greenSpiralGrowthDirection': {key: 'site.about.clock.green-spiral-growth-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.clock.greenSpiralRotationSpeed': {key: 'site.about.clock.green-spiral-rotation-speed', default: 1 / 60, parse: numeric(0, .25)},
  ...Object.fromEntries(['hour', 'minute', 'second'].flatMap((hand, i) => [
    [`about.clock.${hand}Visible`, {key: `site.about.clock.${hand}Visible`, default: true, parse: bool}],
    [`about.clock.${hand}Style`, {key: `site.about.clock.${hand}Style`, default: hand === 'second' ? 'baton' : 'tapered', parse: choice('baton', 'tapered', 'skeleton', 'slim-arrow', 'chevron', 'art-deco', 'spade', 'breguet', 'rocket')}],
    [`about.clock.${hand}Length`, {key: `site.about.clock.${hand}Length`, default: [0.39, 0.58, 0.30][i], parse: numeric(hand === 'second' ? .04 : hand === 'minute' ? .45 : .18, hand === 'second' ? .55 : hand === 'minute' ? .82 : .7)}],
    [`about.clock.${hand}Girth`, {key: `site.about.clock.${hand}Girth`, default: [0.035, 0.026, 0.018][i], parse: numeric(.008, .07)}],
    [`about.clock.${hand}Color`, {key: `site.about.clock.${hand}Color`, default: ['#f4f0d9', '#c7e7ff', '#e27d66'][i], parse: color}]
  ])),
  'about.spheroid.enabled': { key: 'site.about.spheroid.enabled', default: true, parse: bool },
  'about.spheroid.pattern': { key: 'site.about.spheroid.pattern', default: 'crossed', parse: choice('crossed', 'ascending', 'descending') },
  'about.spheroid.strands': { key: 'site.about.spheroid.strands', default: 9, parse: numeric(4, 18) },
  'about.spheroid.turns': { key: 'site.about.spheroid.turns', default: 1.35, parse: numeric(.5, 3) },
  'about.spheroid.glow': { key: 'site.about.spheroid.glow', default: .65, parse: numeric(0, 1) },
  'about.spheroid.speed': { key: 'site.about.spheroid.speed', default: .24, parse: numeric(0, 1) },
  'about.spheroid.color': { key: 'site.about.spheroid.color', default: 'cyan', parse: choice('cyan', 'amber', 'violet') },
  'about.spheroid.rotationMode': {key: 'site.about.spheroid.rotation-mode', default: 'together', parse: choice('together', 'independent')},
  'about.spheroid.rotationDirection': {key: 'site.about.spheroid.rotation-direction', default: 'counterclockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.spheroid.rotationSpeed': {key: 'site.about.spheroid.rotation-speed', default: .015, parse: numeric(0, .25)},
  'about.spheroid.ascendingRotationDirection': {key: 'site.about.spheroid.ascending-rotation-direction', default: 'counterclockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.spheroid.ascendingRotationSpeed': {key: 'site.about.spheroid.ascending-rotation-speed', default: .015, parse: numeric(0, .25)},
  'about.spheroid.descendingRotationDirection': {key: 'site.about.spheroid.descending-rotation-direction', default: 'clockwise', parse: choice('clockwise', 'counterclockwise')},
  'about.spheroid.descendingRotationSpeed': {key: 'site.about.spheroid.descending-rotation-speed', default: .015, parse: numeric(0, .25)},
  'about.spheroid.bridgeEnabled': {key: 'site.about.spheroid.bridge-enabled', default: true, parse: bool},
  'about.spheroid.bridgeCount': {key: 'site.about.spheroid.bridge-count', default: 4, parse: numeric(1, 36)},
  'about.spheroid.bridgeGlow': {key: 'site.about.spheroid.bridge-glow', default: .8, parse: numeric(0, 1.5)},
  'about.spheroid.bridgeSpeed': {key: 'site.about.spheroid.bridge-speed', default: .8, parse: numeric(0, 3)},
  'about.spheroid.rearPull': {key: 'site.about.spheroid.rear-pull', default: .025, parse: numeric(0, .08)},
  'about.spheroid.rearPullEnabled': {key: 'site.about.spheroid.rear-pull-enabled', default: true, parse: bool},
  'about.spheroid.rearPullInfluence': {key: 'site.about.spheroid.rear-pull-influence', default: .22, parse: numeric(.10, .85)},
  'audio.volume': { key: 'site.audio.volume', legacy: ['a11y:masterVolume'], default: 0.3, parse: numeric(0, 1) },
  'audio.muted': { key: 'site.audio.muted', legacy: ['a11y:mute'], default: false, parse: bool },
  'audio.syncMs': { key: 'site.audio.sync', legacy: ['globalAudioMidiOffsetMs', 'a11y:audioSyncMs'], default: 0, parse: numeric(-3000, 3000, true) },
  'audio.preservePitch': { key: 'site.audio.preservePitch', default: false, parse: bool },
  'accessibility.reducedMotion': { key: A11Y_KEY, prop: 'reducedMotion', default: null, parse: bool },
  'accessibility.highContrast': { key: A11Y_KEY, prop: 'highContrast', default: false, parse: bool },
  'accessibility.textScale': { key: A11Y_KEY, prop: 'textScale', default: 1, parse: numeric(1, 1.25) },
  'accessibility.focusOutline': { key: A11Y_KEY, prop: 'focusOutline', default: 'auto', parse: choice('auto', 'always') },
  'accessibility.shortcutHints': { key: A11Y_KEY, prop: 'shortcutHints', default: 'auto', parse: choice('auto', 'always', 'hidden') },
  'interaction.animateResets': { key: 'site.interaction.animate-resets', default: true, parse: bool },
  'interaction.focusUiMoveAway': { key: 'site.interaction.focus-ui-move-away', default: true, parse: bool },
  'interaction.focusUiAnimate': { key: 'site.interaction.focus-ui-animate', default: true, parse: bool },
  // Retained for older archives; focused site chrome now always stays behind media.
  'interaction.focusUiKeepBehind': { key: 'site.interaction.focus-ui-keep-behind', default: true, parse: bool },
  'interaction.focusUiHideHeader': { key: 'site.interaction.focus-ui-hide-header', default: true, parse: bool },
  'interaction.focusUiHideNavbar': { key: 'site.interaction.focus-ui-hide-navbar', default: true, parse: bool },
  'interaction.focusUiHideGear': { key: 'site.interaction.focus-ui-hide-gear', default: false, parse: bool },
  'interaction.focusUiHideTopRight': { key: 'site.interaction.focus-ui-hide-top-right', default: true, parse: bool },
  'interaction.focusUiOutSpeedMs': { key: 'site.interaction.focus-ui-out-speed-ms', default: 460, parse: numeric(0, 2000) },
  'interaction.focusUiSeparateInSpeed': { key: 'site.interaction.focus-ui-separate-in-speed', default: true, parse: bool },
  'interaction.focusUiInSpeedMs': { key: 'site.interaction.focus-ui-in-speed-ms', default: 460, parse: numeric(0, 2000) },
  'interaction.poiAnimate': { key: 'site.interaction.poi-animate', default: true, parse: bool },
  'interaction.poiSpeed': { key: 'site.interaction.poi-speed', default: 1, parse: numeric(.25, 3) },
  'stickyNotes.preview': { key: 'site.sticky-notes.preview', default: true, parse: bool },
  'interaction.panResetSpeed': { key: 'site.interaction.pan-reset-speed', default: 1, parse: numeric(.25, 3) },
  'interaction.rotationResetSpeed': { key: 'site.interaction.rotation-reset-speed', default: 1, parse: numeric(.25, 3) },
  'interaction.panResetEasing': { key: 'site.interaction.pan-reset-easing', default: null, parse: resetEasing },
  'interaction.rotationResetEasing': { key: 'site.interaction.rotation-reset-easing', default: null, parse: resetEasing },
  'scene.lighting': { key: 'site.scene.lighting', default: null, parse: numeric(0, 1) },
  'start.animationAllowed': { key: 'site.start.animation.allowed', default: null, parse: bool },
  'start.centerOnViewport': { key: 'site.start.centerOnViewport', default: true, parse: bool },
  'media.syncDrag': { key: 'video-sync-unlimited-drag', default: null, parse: choice('enabled', 'disabled') },
  'media.tabletFocus': { key: 'video.tablet.focus', default: false, parse: bool },
  'interface.scrollbarThickness': { key: 'site.interface.scrollbar-thickness', default: 32, parse: numeric(12, 64) },
  'start.contrast': { key: 'site.contrast.value', default: 0.5, parse: numeric(0, 1) },
  'start.brightness': { key: 'site.start.brightness', default: 0.5, parse: numeric(0, 1) },
  'start.backgroundContrast': { key: 'site.start.background.contrast', default: 0.5, parse: numeric(0, 1) },
  'start.look.underlight': { key: 'site.start.look.underlight', default: 0.65, parse: numeric(0, 3) },
  'start.look.speakerPurple': { key: 'site.start.look.speaker-purple', default: 0.65, parse: numeric(0, 3) },
  'music.masterGain': { key: 'music.instrument.master', default: 0.85, parse: numeric(0.2, 3) },
  'music.midiSyncOffsets': { key: 'site.music.midi-sync-offsets', default: '{}', parse: musicMidiSyncOffsets },
  'music.trackIconSize': { key: 'site.music.track-icon-size', default: .27, parse: numeric(.16, .32) },
  'music.trackIconSpacing': { key: 'site.music.track-icon-spacing', default: .26, parse: numeric(.12, .36) },
  'music.trackIconVerticalOffset': { key: 'site.music.track-icon-vertical-offset', default: .22, parse: numeric(0, .34) },
  'music.screenGrid': { key: 'site.music.screen-grid', default: false, parse: bool },
  'music.showGridButton': { key: 'site.music.show-grid-button', default: false, parse: bool },
  'music.featherControls': { key: 'site.music.feather-controls', default: true, parse: bool },
  'music.highlightsEnabled': { key: 'site.music.highlights-enabled', default: true, parse: bool },
  'music.tabletTitleIdleTimeout': { key: 'site.music.tablet-title-idle-timeout', default: 1200, parse: steppedNumeric(0, 3000, 50) },
  'music.trackNameHoverDelay': { key: 'site.music.track-name-hover-delay', default: 100, parse: steppedNumeric(0, 500, 25) },
  'music.tabletTitleFadeDuration': { key: 'site.music.tablet-title-fade-duration', default: 180, parse: steppedNumeric(0, 600, 20) },
  'music.tabletTitleTransitionGap': { key: 'site.music.tablet-title-transition-gap', default: 80, parse: steppedNumeric(0, 400, 20) },
  'music.accidentalWidth': { key: 'site.music.accidental-width', default: 1.45, parse: steppedNumeric(1, 2.4, .05) },
  'music.instrumentPanelAnimationDuration': { key: 'site.music.instrument-panel-animation-duration', default: 480, parse: steppedNumeric(0, 1200, 20) },
  'music.impactEffect': { key: 'site.music.impact-effect', default: 'neon-sparks', parse: choice('off', 'neon-sparks') },
  'music.impactLayers': { key: 'site.music.impact-layers', default: '3d', parse: choice('3d', '2d', 'both') },
  'music.impactHiddenKey3d': { key: 'site.music.impact-hidden-key-3d', default: false, parse: bool },
  'music.impactTabletMode': { key: 'site.music.impact-tablet-mode', default: 'match', parse: choice('match', 'reflection') },
  'music.fallingNoteEffect': { key: 'site.music.falling-note-effect', default: 'lightning', parse: choice('off', 'lightning') },
  'music.fallingNoteVisibility': { key: 'site.music.falling-note-visibility', default: 'dim', parse: choice('solid', 'dim', 'fx-only') },
  'music.fallingNoteIntensity': { key: 'site.music.falling-note-intensity', default: 135, parse: steppedNumeric(0, 200, 1) },
  'music.impactIntensity': { key: 'site.music.impact-intensity', default: 100, parse: steppedNumeric(0, 200, 1) },
  'music.impactParticleSize': { key: 'site.music.impact-particle-size', default: 125, parse: steppedNumeric(50, 200, 1) },
  'music.impactParticleCount': { key: 'site.music.impact-particle-count', default: 8, parse: steppedNumeric(0, 20, 1) },
  'music.impactDuration': { key: 'site.music.impact-duration', default: 350, parse: steppedNumeric(100, 1000, 10) },
  'music.impactSpread': { key: 'site.music.impact-spread', default: 100, parse: steppedNumeric(0, 200, 1) },
  'music.impactGlow': { key: 'site.music.impact-glow', default: true, parse: bool },
  'music.impactVelocitySensitivity': { key: 'site.music.impact-velocity-sensitivity', default: true, parse: bool },
  'music.impactPitchVariation': { key: 'site.music.impact-pitch-variation', default: true, parse: bool },
  'music.impactEmbers': { key: 'site.music.impact-embers', default: true, parse: bool },
  'music.impactShockwave': { key: 'site.music.impact-shockwave', default: true, parse: bool },
  'music.fallingNotePattern': { key: 'site.music.falling-note-pattern', default: 'none', parse: choice('none', 'stripes', 'scanlines', 'hex') },
  'music.fallingNotePatternBlend': { key: 'site.music.falling-note-pattern-blend', default: 'glow', parse: choice('glow', 'tint', 'shadow') },
  'music.fallingNotePatternScale': { key: 'site.music.falling-note-pattern-scale', default: 100, parse: steppedNumeric(10, 300, 5) },
  'music.fallingNotePatternThickness': { key: 'site.music.falling-note-pattern-thickness', default: 100, parse: steppedNumeric(25, 200, 5) },
  'music.fallingNotePatternOpacity': { key: 'site.music.falling-note-pattern-opacity', default: 45, parse: steppedNumeric(0, 100, 1) },
  'music.fallingNotePatternSpeed': { key: 'site.music.falling-note-pattern-speed', default: 30, parse: steppedNumeric(0, 100, 5) },
  // Degrees clockwise from up in 45° steps (0 = up, 90 = right), or 'none' for no drift.
  'music.fallingNotePatternDirection': { key: 'site.music.falling-note-pattern-direction', default: 90, parse: value => value === 'none' ? 'none' : steppedNumeric(0, 315, 45)(value) }
});
export const SETTINGS_KEYS = new Set([SCHEMA_KEY, A11Y_KEY, ...Object.values(SETTINGS_FIELDS).flatMap(field => [field.key, ...(field.legacy || []).filter(key => !key.startsWith('a11y:'))])]);
export function flattenPatch(input, prefix = '') {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const values = {};
  for (const [name, value] of Object.entries(input)) {
    const path = prefix ? `${prefix}.${name}` : name;
    if (SETTINGS_FIELDS[path]) values[path] = value;
    else if (value && typeof value === 'object' && !Array.isArray(value)) {
      const nested = flattenPatch(value, path);
      if (nested === null) return null;
      Object.assign(values, nested);
    } else values[path] = value;
  }
  return values;
}
