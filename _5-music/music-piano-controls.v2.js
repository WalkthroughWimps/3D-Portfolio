import { disposeMusicVideoControls } from './ui/video-controls-lifetime.js';
import { getMidiStateAtElapsed, midiEventKey } from './midi-seek-state.mjs';
import { firstAudibleOffsetMs, midiElapsedForAudioPosition, videoSourceTimeForAudioPosition } from './music-track-timing.mjs';
import { followRecordedVideo } from './music-video-follow.mjs';
import { markFlautistExpressions } from './flautist-expressions.mjs';
import { createRecordedTrackVolumeRoute } from './music-recorded-volume.mjs';
import { loadMusicDiagnostics } from '../debug/debug-loader.js';
import { normalizeSf2Name, extractSf2PresetList, computeSampleRangeFromMap, findNearestSoundfontKey, loadMusyngKiteSoundfont, decodeDataUriToArrayBuffer } from './instruments/loader.js';
import { createInstrumentCatalog } from './instruments/catalog.js';
import { loadDogBarkPlayer } from './instruments/dog-bark-player.js';
import { PICKER_COLUMNS, createLatestAuditionQueue } from './instruments/picker-state.mjs';
import { layoutMusicTrackIcons, layoutSelectedMusicTrackIcons, drawMusicTrackIcon, withMusicCanvasState } from './music-track-icon-layout.mjs';
import { createMusicAfterEffectsPrototype } from './after-effects-prototype/runtime.mjs';
import { createPickerTimeline, createPromptText, layoutPianoPicker, pickerIcons, PICKER_TEXT } from './music-piano-picker.mjs';
import { sampleInstrumentSlide, sampleScreenTransition, layoutInstrumentPanels, clipInstrumentHit, instrumentSpace, layoutMusicVideoZones, PIANO_ONLY_SCREEN, isPianoOnly, fitRecorderPreview, recorderPreviewSource } from './music-screen-layout.mjs';
import { growUpperTablet, shapeUpperTabletScreen } from './music-tablet-proportions.mjs';
import { mountPianoShapeControls } from './intro-tester/constructor.mjs';
import { createPianoShapeLinkage } from './intro-tester/shape-linkage.mjs';
import { createTrackTitleController, TRACK_TITLE_DEFAULTS } from './music-tablet-title-state.mjs';
import { bootstrapPage } from '../_7-shared-scripts/core/bootstrap.js';
import { registerPageSummaryPoints } from '../_7-shared-scripts/core/page-summary.js';
import { isInteractiveKeyboardTarget } from '../_7-shared-scripts/core/keyboard-actions.js';
import { getSharedSettings } from '../_7-shared-scripts/core/settings.js';
import { createProjectedOverlapUi, projectObjectFootprint } from '../_7-shared-scripts/core/projected-overlap-ui.js';

const PIANO_ONLY = isPianoOnly();
const babyAfterEffectsPrototype = PIANO_ONLY ? { setEnabled() {}, isActive: () => false, draw() {}, dispose() {} } : createMusicAfterEffectsPrototype({
  metadataUrl: './after-effects-prototype/baby-note-symbols.json',
  videoUrl: './after-effects-prototype/output/baby-note-symbols.webm'
});
const musicPrototypeDevEnabled = ['localhost', '127.0.0.1'].includes(location.hostname)
  || new URLSearchParams(location.search).get('review') === '1';
if (musicPrototypeDevEnabled) {
  window.setMusicAfterEffectsPrototypeEnabled = enabled => {
    const state = babyAfterEffectsPrototype.setEnabled(enabled);
    requestBackboardRedraw();
    return state;
  };
}
import { panelViewport } from '../_7-shared-scripts/core/panel-viewport.js';
import { installViewportFit } from '../_7-shared-scripts/scene/viewport-fit.js';
import { prefersReducedMotion } from '../_7-shared-scripts/core/motion-preference.js';
import { getEffectiveAudioSettings, patchAudioSettings } from '../_7-shared-scripts/audio-settings.js';
import { bindMusicHighlights } from './music-highlights.js?v=20261023-glow-1';
import { createSceneStickyAdapter, createSceneInputOwnership } from '../_7-shared-scripts/sticky-notes/scene-adapter.js';
let musicPageSignal = null;
// True only in the standalone copy on Labs: songs and instruments, with no
// Sunil video or recorder panel and a 16:10 upper screen.
let musicOverlapUi = null, musicOverlapAt = 0;
const MUSIC_OVERLAP_TARGETS = '.page-summary-trigger, .page-summary-panel, .header > .title, .header-utility-dock, .header-mouse-controls, .header-gear, .header-beta-label';
let musicHighlights = null;
let musicPageDisposed = false;
let musicPageSuspended = false;
let stopMusicCenterSetting = null;
let disposeImpactOverlay = () => {};
let stickyAdapter = null;
let musicAudioRequestGeneration = 0;
let trackTitleController = null;
let trackTitleSettings = { ...TRACK_TITLE_DEFAULTS };
let accidentalWidth = 1.45;
let instrumentPanelAnimationDuration = 480;
let instrumentSlide = { from: 0, to: 0, start: 0, duration: 0 };
void bootstrapPage({
  pageId: 'music', mount: ({ scope }) => {
    queueMicrotask(() => {
      if (scope.disposed) return;
      scope.defer(registerPageSummaryPoints('music', ['baby', 'snow-thanks', 'raisins', 'forests'].map(key => ({
        label: TRACKS[key].label,
        ready: () => !musicPageDisposed && !musicPageSuspended,
        run: () => selectTrack(key)
      })).concat([
        { label: 'Sunil performance video', ready: () => !musicPageDisposed && !musicPageSuspended && !!topPadMesh && topPadVideo.mode === 'idle', run: motion => launchSunilVideo(motion) },
        { label: '2D piano and recorder', selector: '.scene-alternative a[href="music-2d.html"]' }
      ])));
    });
    musicPageDisposed = false;
    musicPageSuspended = false;
    musicPageSignal = scope.signal;
    scope.defer(() => {
      ++musicAudioRequestGeneration; musicPageDisposed = true; musicPageSuspended = true; musicPageSignal = null;
      clearTimeout(musicAudioIdleTimer);
      audioCtx?.suspend().catch(() => {});
    });
    scope.defer(() => { musicOverlapUi?.dispose(); musicOverlapUi = null; });
    scope.defer(() => babyAfterEffectsPrototype.dispose());
    scope.defer(() => disposeImpactOverlay());
    scope.defer(() => { trackTitleController?.dispose(); trackTitleController = null; });
    scope.defer(() => { clearTimeout(instrumentNoticeTimer); instrumentNoticeTimer = null; window.showMusicInstrumentNotice = null; });
    scope.defer(() => window.removeEventListener('syncOffsetChanged', onMusicSyncOffsetChanged));
    scope.defer(() => { controls.removeEventListener('start', onMusicCameraGestureStart); controls.removeEventListener('end', onMusicCameraGestureEnd); });
    scope.defer(() => disposeMusicVideoControls(topPadVideo));
    scope.defer(() => disposeMusicVideoControls(trackVideo));
    scope.defer(() => { sunilBackButton?.remove(); sunilBackButton = null; if (sunilCanvasTabIndexAdded) canvas.removeAttribute('tabindex'); });
    scope.defer(() => {
      if (!musicVideoPresentationActive) return;
      musicVideoPresentationActive = false;
      window.dispatchEvent(new CustomEvent('site:video-presentation-change', { detail: { source: 'music', active: false, managesChromeOverlap: true } }));
    });
    scope.defer(() => { musicHighlights?.dispose(); musicHighlights = null; });
    scope.defer(() => stopMusicCenterSetting?.());
    scope.defer(getSharedSettings().subscribe((_snapshot, change) => {
      if (!change?.changed?.includes('music.midiSyncOffsets')) return;
      queueMicrotask(() => { if (!musicPageDisposed) applyTrackMidiSync(); });
    }));
    scope.defer(() => recordedTrackVolumeRoute.dispose());
    scope.defer(getSharedSettings().subscribe((_snapshot, change) => {
      if (!change?.changed?.some(key => key === 'audio.volume' || key === 'audio.muted')) return;
      queueMicrotask(() => {
        if (musicPageDisposed) return;
        applyRecordedTrackVolume();
        applyInstrumentMix();
        applyStoredAudioSettings(topPadVideo.audio);
        updateInstrumentMixReadouts();
        renderTopPadGrid();
      });
    }));
    scope.defer(() => {
      viewportFit.dispose();
      window.removeEventListener('resize', resizePianoScene);
      window.removeEventListener('site:header-layout-change', resizePianoScene);
      window.removeEventListener('site:music-center-change', resizePianoScene);
    });
    scope.defer(onAudioConsentChange(allowed => {
      if (musicPageDisposed) return;
      applyRecordedTrackVolume();
      if (allowed) return;
      ++musicAudioRequestGeneration;
      try { topPadVideo.audio?.pause(); } catch { /* best effort */ }
      applyStoredAudioSettings(topPadVideo.audio);
      if (trackVideo.hqVideo) trackVideo.hqVideo.muted = true;
      applyInstrumentMix();
    }));
    queueMicrotask(() => {
      if (scope.disposed || stickyAdapter) return;
      stickyAdapter = createSceneStickyAdapter({
        pageId: 'music', scene, canvas, getCamera: () => cam,
        getRoot: () => scene, scope, onInputOwnership: createSceneInputOwnership(() => controls)
      });
    });
    void loadMusicDiagnostics({ scope, pageId: '/_5-music/music.html' });
    return {
      suspend() {
        ++musicAudioRequestGeneration;
        pendingTrackAutoplay = null;
        musicPageSuspended = true;
        musicOverlapUi?.update(null);
        stickyAdapter?.suspend();
        syncSunilBackControl();
        for (const media of [topPadVideo.hqVideo, topPadVideo.audio, trackVideo.hqVideo, trackVideo.lqVideo]) {
          try { media?.pause(); } catch { /* best effort */ }
        }
      },
      resume() { if (!musicPageDisposed) { musicPageSuspended = false; stickyAdapter?.resume(); syncSunilBackControl(); } }
    };
  }
}).catch(error => console.error('Shared bootstrap failed', error));
// music-piano-controls.v2.js
// Fresh debug loader: isolates GLB visibility without previous logic
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {installGlbLoadNotice} from '../js/glb-load-notice.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { getSyncOffsetMs, setSyncOffsetMs } from '../_7-shared-scripts/global-sync.js';
import { createVideoControlsUI, syncAudioToVideo, seekMediaWithFreeze, getStoredPreservePitch, setStoredPreservePitch, setPreservePitchFlag, showVideoKeyboardShortcuts } from '../_7-shared-scripts/shared-video-controls.js';
import { assetUrl, safeDrawImage, corsProbe, isLocalDev } from '../_7-shared-scripts/assets-config.js';
import { ensureAudioConsentPrompt, isAudioAllowed, onAudioConsentChange } from '../_7-shared-scripts/audio-consent.js';
import { MEDIA_CATALOG } from '../_7-shared-scripts/media-catalog.js';
import { applyStandardGlbMouseControlMode, installStandardGlbMouseControls } from '../_7-shared-scripts/shared-glb-mouse-controls.js';
// Tablet helper currently a no-op; import kept so future
// tablet code can be re-enabled without touching this file.
import { setupMusicTabletScreen } from './music-tablet.js';

function unmuteMediaWithConsent(media, volume = media?.volume) {
  if (!media) return;
  const generation = ++musicAudioRequestGeneration;
  const unmute = () => {
    if (musicPageDisposed || musicPageSuspended || musicPageSignal?.aborted || generation !== musicAudioRequestGeneration || !isAudioAllowed() || topPadVideo.audio !== media || topPadVideo.mode !== 'playing') return;
    const saved = getStoredAudioSettings();
    const nextVolume = Number.isFinite(volume) && volume > 0.001 ? clamp01(volume) : saved.volume;
    setStoredAudioSettings(nextVolume, false);
    applyStoredAudioSettings(media);
  };
  if (isAudioAllowed()) unmute();
  else void ensureAudioConsentPrompt({ signal: musicPageSignal, requestAfterDeny: true }).then(state => {
    if (state.allowed) unmute();
  });
}

function muteTopPadAudio() {
  if (topPadVideo.mode !== 'playing' || !topPadVideo.audio) return;
  ++musicAudioRequestGeneration;
  const { volume } = getStoredAudioSettings();
  setStoredAudioSettings(volume, true);
  applyStoredAudioSettings(topPadVideo.audio);
}

function setTopPadAudioVolume(volume) {
  if (topPadVideo.mode !== 'playing' || !topPadVideo.audio || !Number.isFinite(volume)) return;
  const next = clamp01(volume);
  if (next > 0.001) unmuteMediaWithConsent(topPadVideo.audio, next);
  else {
    ++musicAudioRequestGeneration;
    setStoredAudioSettings(0, true);
    applyStoredAudioSettings(topPadVideo.audio);
  }
}

THREE.DefaultLoadingManager.setURLModifier((url) => assetUrl(url));
installGlbLoadNotice(GLTFLoader);

async function fetchAudioBuffer(url) {
  const resolved = assetUrl(url);
  const res = await fetch(resolved, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
  if (!res.ok) throw new Error(`Audio fetch failed ${res.status} for ${res.url}`);
  return res.arrayBuffer();
}
const USE_TOPPAD_GRID = true;
let showTopPadGrid = false;
let showTopPadGridButton = false;
if (isLocalDev() || new URLSearchParams(window.location.search || '').has('assetsDebug')) {
  corsProbe('assets/glb/toy-piano.glb');
  corsProbe('Videos/music-page/sunil-video.jpg');
  corsProbe('Renders/tablet_animation_1.opus');
}
window.addEventListener('DOMContentLoaded', async () => {
  await ensureAudioConsentPrompt({
    title: 'Allow sound?',
    message: 'This page can play sound for music playback and video previews. Allow audio playback?',
    signal: musicPageSignal
  });
  if (musicPageDisposed || musicPageSignal?.aborted) return;
  instrumentPickerEl = document.getElementById('instrumentPicker');
  if (instrumentPickerEl) {
    instrumentPickerEl.classList.add('instrument-picker--backboard');
    instrumentPickerEl.style.display = 'none';
  }
  // Hide original DOM label and rely on backboard UI
  try {
    const status = instrumentPickerEl.querySelector('div');
    if (status) status.style.display = 'none';
  } catch { }
  document.addEventListener('keydown', (e) => {
    if (e.code === 'F10') {
      showPanelHitRects = !showPanelHitRects;
      requestBackboardRedraw();
    } else if (e.code === 'F9') {
      logInstrumentMeterSnapshot();
    }
  });
  setupInstrumentLevelUi();
});

// Label display mode: 'qwerty' | 'note' | 'none'
try { window.qwertyLabelMode = window.qwertyLabelMode || 'qwerty'; } catch { }
window.setQwertyLabelMode = function (mode) {
  const valid = ['qwerty', 'note', 'none'];
  if (typeof mode === 'string' && valid.includes(mode)) {
    window.qwertyLabelMode = mode;
  } else {
    const idx = valid.indexOf(window.qwertyLabelMode || 'qwerty');
    window.qwertyLabelMode = valid[(idx + 1) % valid.length];
  }
  try {
    // toggle sprite visibility quickly; full rebuild happens on redraw where needed
    if (window.qwertyLabelMode === 'none') {
      if (qwertyLabelsGroup && qwertyLabelsGroup.children) qwertyLabelsGroup.children.forEach(c => c.visible = false);
    } else {
      if (qwertyLabelsGroup && qwertyLabelsGroup.children) qwertyLabelsGroup.children.forEach(c => c.visible = true);
      try { window.rebuildQwertyLabels(window.qwertyLabelMode); } catch { }
    }
  } catch { }
  try { requestBackboardRedraw(); } catch { }
  return window.qwertyLabelMode;
};
window.toggleQwertyLabelMode = function () { return window.setQwertyLabelMode(); };

// Rebuild qwerty label textures for all sprites based on current mode ('qwerty'|'note'|'none')
window.rebuildQwertyLabels = function (mode) {
  const useMode = mode || window.qwertyLabelMode || 'qwerty';
  if (!qwertyLabelsGroup || !qwertyLabelsGroup.children) return 0;
  qwertyLabelsGroup.children.forEach(s => {
    try {
      const midi = s.userData && s.userData.midi;
      const isDisabled = Number.isFinite(midi) && disabledKeySet.has(Number(midi));
      const q = s.userData && s.userData.qwerty;
      const n = s.userData && (s.userData.noteName || String(midi));
      const text = (useMode === 'note') ? (n || String(midi)) : ((useMode === 'qwerty') ? (q || '') : '');
      const Wc = 128, Hc = 96;
      const c = document.createElement('canvas'); c.width = Wc; c.height = Hc;
      const ctx = c.getContext('2d'); ctx.clearRect(0, 0, Wc, Hc);
      if (text) {
        const fontPx = Math.max(18, Math.round(Math.min(48, Wc * 0.28)));
        ctx.font = `bold ${fontPx}px system-ui, Arial, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const shadow = isDisabled ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.6)';
        const fill = isDisabled ? 'rgba(0,0,0,0.65)' : 'white';
        ctx.fillStyle = shadow; ctx.fillText(String(text).toUpperCase(), Wc / 2 + 1, Hc / 2 + 1);
        ctx.fillStyle = fill; ctx.fillText(String(text).toUpperCase(), Wc / 2, Hc / 2);
      }
      const tex = new THREE.CanvasTexture(c); try { tex.encoding = THREE.sRGBEncoding; } catch { }
      tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
      try { if (s.material && s.material.map && s.material.map.dispose) s.material.map.dispose(); } catch { }
      if (s.material) s.material.map = tex;
      s.visible = !!text;
    } catch {/* ignore per-sprite failures */ }
  });
  try { requestBackboardRedraw(); } catch { }
  return qwertyLabelsGroup.children.length;
};
const canvas = document.getElementById('pianoCanvas');
if (!canvas) { console.error('Canvas #pianoCanvas not found'); }
else {
  canvas.tabIndex = 0;
  canvas.addEventListener('pointerdown', () => canvas.classList.add('pointer-focus'), { capture: true });
  document.addEventListener('keydown', event => { if (event.key === 'Tab') canvas.classList.remove('pointer-focus'); }, { capture: true });
  canvas.setAttribute('aria-description', 'Piano keys work while the piano is active. The instrument controls contain lower and higher instrument panels, category tabs, instrument buttons, and a single or dual instrument toggle. Press Tab for controls; open Shortcuts (?) for the key list.');
}
let centerOnViewport = false;
let musicFeatherControls = true;
const FALLING_NOTE_IMPACT_DEFAULTS = Object.freeze({ effect: 'off', intensity: 100, particleSize: 125, particleCount: 8, duration: 350, spread: 100, glow: true, velocitySensitivity: true, pitchVariation: true, embers: true, shockwave: true, reducedMotion: false });
let fallingNoteImpactSettings = { ...FALLING_NOTE_IMPACT_DEFAULTS };
let fallingNoteEffect = 'off';
let fallingNoteVisibility = 'solid';
let fallingNoteIntensity = 135;
let fallingNotePattern = 'none';
let fallingNotePatternStyle = { blend: 'glow', scale: 100, thickness: 100, opacity: 45, speed: 30, direction: 90 };
let playbackParticles = [];
let lastParticleFrameMs = null;
const impactOverlayCanvas = document.createElement('canvas');
const impactOverlayCtx = impactOverlayCanvas.getContext('2d');
const impactOverlayWrap = canvas?.parentElement;
if (impactOverlayWrap && impactOverlayCtx) {
  impactOverlayCanvas.setAttribute('aria-hidden', 'true');
  impactOverlayCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:20;';
  impactOverlayWrap.append(impactOverlayCanvas);
}
disposeImpactOverlay = () => { playbackParticles = []; impactOverlayCanvas.remove(); };
let impactOverlayCssWidth = 0;
let impactOverlayCssHeight = 0;
function hexToRgba(hex, alpha) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return `rgba(255,255,255,${alpha})`;
  const r = Number.parseInt(value.slice(0, 2), 16);
  const g = Number.parseInt(value.slice(2, 4), 16);
  const b = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
// Sparks are pre-rendered once per color; per-frame drawing is a single
// additive drawImage, so hundreds of sparks cost far less than shadowBlur.
const IMPACT_PARTICLE_LIMIT = 1200;
const impactSpriteCache = new Map();
function getImpactSprite(color) {
  let sprite = impactSpriteCache.get(color);
  if (sprite) return sprite;
  if (impactSpriteCache.size >= 64) impactSpriteCache.clear();
  const size = 64;
  const c = size / 2;
  sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const g = sprite.getContext('2d');
  const halo = g.createRadialGradient(c, c, 0, c, c, c);
  halo.addColorStop(0, hexToRgba(color, 0.75));
  halo.addColorStop(0.35, hexToRgba(color, 0.28));
  halo.addColorStop(1, hexToRgba(color, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'lighter';
  const arm = c * 0.82;
  const armWidth = Math.max(1.5, c * 0.07);
  for (const horizontal of [true, false]) {
    const flare = horizontal ? g.createLinearGradient(c - arm, 0, c + arm, 0) : g.createLinearGradient(0, c - arm, 0, c + arm);
    flare.addColorStop(0, 'rgba(255,255,255,0)');
    flare.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    flare.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = flare;
    if (horizontal) g.fillRect(c - arm, c - armWidth / 2, arm * 2, armWidth);
    else g.fillRect(c - armWidth / 2, c - arm, armWidth, arm * 2);
  }
  const core = g.createRadialGradient(c, c, 0, c, c, c * 0.22);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.6, 'rgba(255,255,255,0.85)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, size, size);
  impactSpriteCache.set(color, sprite);
  return sprite;
}
function drawImpactSpark(ctx, x, y, radius, color, alpha) {
  if (!(alpha > 0)) return;
  const halo = Math.max(3, radius * 2.2);
  const prevAlpha = ctx.globalAlpha;
  const prevComposite = ctx.globalCompositeOperation;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(getImpactSprite(color), x - halo, y - halo, halo * 2, halo * 2);
  ctx.globalAlpha = prevAlpha;
  ctx.globalCompositeOperation = prevComposite;
}
// Expanding strike ring, flattened so it reads as lying on the key/strike line.
function drawImpactRing(ctx, x, y, unit, particle, alpha, flatten) {
  const t = Math.min(1, particle.lifeMs / Math.max(1, particle.durationMs));
  const ease = 1 - (1 - t) * (1 - t);
  const radius = unit * (0.3 + particle.size * ease);
  const prevComposite = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = Math.max(1, unit * 0.2 * (1 - t));
  ctx.strokeStyle = hexToRgba(particle.color, alpha);
  ctx.beginPath();
  ctx.ellipse(x, y, radius, Math.max(1, radius * flatten), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalCompositeOperation = prevComposite;
}
// Pattern tiles, built once per kind/size/thickness/ink and drawn over each note body.
// `scale` tracks key width: the backboard is shrunk several times onto the piano,
// so fixed-pixel detail would blur into a flat haze. `thickness` multiplies line weight.
const FALLING_NOTE_PATTERN_TILES = new Map();
function getFallingNotePatternTile(kind, scale = 1, thickness = 1, ink = '#ffffff') {
  const cacheKey = `${kind}:${scale}:${thickness}:${ink}`;
  if (FALLING_NOTE_PATTERN_TILES.has(cacheKey)) return FALLING_NOTE_PATTERN_TILES.get(cacheKey);
  if (FALLING_NOTE_PATTERN_TILES.size >= 64) FALLING_NOTE_PATTERN_TILES.clear();
  const tile = document.createElement('canvas');
  const g = tile.getContext('2d');
  if (kind === 'stripes') {
    const size = Math.round(16 * scale);
    tile.width = tile.height = size;
    g.strokeStyle = ink;
    g.lineWidth = Math.min(size * 0.85, 6 * scale * thickness);
    g.beginPath();
    for (const offset of [-size, 0, size]) {
      g.moveTo(offset, size);
      g.lineTo(offset + size, 0);
    }
    g.stroke();
  } else if (kind === 'scanlines') {
    tile.width = Math.round(8 * scale);
    tile.height = Math.round(8 * scale);
    g.fillStyle = ink;
    g.fillRect(0, 0, tile.width, Math.min(tile.height - 1, Math.max(1, Math.round(3 * scale * thickness))));
  } else if (kind === 'hex') {
    const s = 8 * scale;
    tile.width = Math.round(3 * s);
    tile.height = Math.round(14 * scale);
    const h = tile.height;
    g.strokeStyle = ink;
    g.lineWidth = 2 * scale * thickness;
    g.beginPath();
    for (let i = -1; i <= 2; i++) {
      for (let j = -1; j <= 1; j++) {
        const cx = i * 1.5 * s;
        const cy = j * h + (Math.abs(i) % 2 ? h / 2 : 0);
        for (let k = 0; k <= 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = cx + s * 0.92 * Math.cos(a);
          const py = cy + (h / 2) * 0.92 * Math.sin(a) / Math.sin(Math.PI / 3);
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
      }
    }
    g.stroke();
  } else {
    return null;
  }
  FALLING_NOTE_PATTERN_TILES.set(cacheKey, tile);
  return tile;
}
// Give each simultaneously visible part its own portion of a shared pitch.
// Accompaniment is the full-width base; higher-priority parts draw over it.
function layoutFallingNoteLayers(entries) {
  const byPitch = new Map();
  for (const entry of entries) {
    const pitch = Number(entry.note.noteNumber);
    if (!byPitch.has(pitch)) byPitch.set(pitch, []);
    byPitch.get(pitch).push(entry);
  }
  const result = [];
  const partOf = entry => String(entry.note.trackId || 'accomp').toLowerCase();
  const priority = part => part === 'accomp' ? 0 : part === 'harmony' ? 1 : 2;
  for (const group of byPitch.values()) {
    const boundaries = [...new Set(group.flatMap(entry => [entry.rectTop, entry.rectBottom]))].sort((a, b) => a - b);
    for (let i = 0; i < boundaries.length - 1; i++) {
      const top = boundaries[i], bottom = boundaries[i + 1];
      if (!(bottom > top)) continue;
      const overlapping = group.filter(entry => entry.rectTop < bottom && entry.rectBottom > top);
      const parts = [...new Set(overlapping.map(partOf))].sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
      for (const entry of overlapping) {
        const part = partOf(entry), rank = parts.indexOf(part);
        const width = rank === 0 ? entry.drawW : entry.drawW / parts.length;
        result.push({ ...entry, rectTop: top, rectBottom: bottom,
          drawX: rank === 0 ? entry.drawX : entry.drawX + entry.drawW * rank / parts.length,
          drawW: width, layer: priority(part), part, shared: parts.length > 1 });
      }
    }
  }
  return result.sort((a, b) => a.layer - b.layer || a.part.localeCompare(b.part));
}
function fallingNoteBend(entry, nowSec, laneRenderMap, playbackRate, strikeY, pixelsPerSec) {
  const { expression, startSec, endSec, noteNumber } = entry.note;
  const heldSec = nowSec - startSec;
  if (!expression || heldSec <= 0 || nowSec >= endSec) return null;
  // Let the tip lead at the keys, then carry the bend up the body.
  const phaseAtY = y => Math.max(0, heldSec - (strikeY - y) / (pixelsPerSec * 1.8)) * playbackRate * 10 * Math.PI;
  if (expression === 'trill') {
    // The score names a minor trill without giving its individual strikes.
    // Alternate from the written pitch to the upper semitone while held.
    const upperLane = laneRenderMap.get(noteNumber + 1);
    const distance = upperLane ? upperLane.centerX - entry.lane.centerX : entry.lane.w * 0.5;
    return y => distance * (1 - Math.cos(phaseAtY(y))) * 0.5;
  }
  const amplitude = Math.min(8.4, entry.drawW * (entry.shared ? 0.105 : 0.1925));
  return y => amplitude * Math.sin(phaseAtY(y));
}

function traceFallingNoteRibbon(ctx, entry, bend) {
  const { drawX, drawW, rectTop, rectBottom } = entry;
  const steps = Math.max(1, Math.ceil((rectBottom - rectTop) / 4));
  const edge = Array.from({ length: steps + 1 }, (_, index) => {
    const y = rectTop + (rectBottom - rectTop) * index / steps;
    return { x: drawX + bend(y), y };
  });
  ctx.beginPath();
  ctx.moveTo(edge[0].x, edge[0].y);
  for (let index = 1; index < edge.length; index++) ctx.lineTo(edge[index].x, edge[index].y);
  for (let index = edge.length - 1; index >= 0; index--) {
    const { x, y } = edge[index];
    ctx.lineTo(x + drawW, y);
  }
  ctx.closePath();
}

function drawFallingNoteLightning(ctx, entries, intensity, reducedMotion, getColor, clipHeight, curve) {
  if (!(intensity > 0) || !entries?.length) return 0;
  const bendSpacingPx = 18;
  const fxIntensity = intensity / 100;
  let drawn = 0;
  entries.forEach(entry => {
    const bodyTop = entry.rectTop;
    const bodyBottom = entry.rectBottom;
    const bodyHeight = bodyBottom - bodyTop;
    const boltTop = Math.max(0, bodyTop);
    const boltBottom = Math.min(clipHeight, bodyBottom);
    if (bodyHeight <= 0 || boltBottom <= boltTop) return;
    const centerX = entry.drawX + entry.drawW * 0.5;
    const glow = getColor(entry.note, entry.lane);
    const seed = Number(entry.note.startSec) * 31.7 + Number(entry.note.noteNumber) * 9.13;
    const framePulse = reducedMotion ? 1 : 0.86 + 0.14 * Math.sin(performance.now() / 46 + seed);
    const maxBendIndex = Math.max(0, Math.floor((bodyHeight - bendSpacingPx * 0.5) / bendSpacingPx));
    const bendX = index => centerX + Math.sin(seed + index * 17.31) * entry.drawW * 0.3;
    const xAtDistance = distance => {
      const d = Math.max(0, Math.min(bodyHeight, distance));
      const lowIndex = Math.min(maxBendIndex, Math.floor(d / bendSpacingPx));
      const lowDistance = lowIndex * bendSpacingPx;
      const lowX = lowIndex === 0 ? centerX : bendX(lowIndex);
      const nextIndex = lowIndex + 1;
      const nextDistance = nextIndex <= maxBendIndex ? nextIndex * bendSpacingPx : bodyHeight;
      const nextX = nextIndex <= maxBendIndex ? bendX(nextIndex) : centerX;
      const progress = (d - lowDistance) / Math.max(1, nextDistance - lowDistance);
      return lowX + (nextX - lowX) * progress;
    };
    const bottomDistance = bodyBottom - boltBottom;
    const topDistance = bodyBottom - boltTop;
    const bends = [];
    for (let bendIndex = 1; bendIndex <= maxBendIndex; bendIndex++) {
      const distance = bendIndex * bendSpacingPx;
      if (distance <= bottomDistance || distance >= topDistance) continue;
      bends.push({ x: bendX(bendIndex), y: bodyBottom - distance });
    }
    const boltPoints = [
      { x: xAtDistance(topDistance), y: boltTop },
      ...bends.slice().reverse(),
      { x: xAtDistance(bottomDistance), y: boltBottom }
    ];
    if (curve) for (const point of boltPoints) point.x += curve(point.y);
    ctx.save();
    ctx.globalAlpha = framePulse * Math.min(1, 0.08 + fxIntensity * 0.62);
    ctx.beginPath();
    boltPoints.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = glow;
    ctx.shadowBlur = entry.drawW * (0.35 + fxIntensity * 0.45);
    ctx.strokeStyle = hexToRgba(glow, Math.min(0.98, 0.3 + fxIntensity * 0.38));
    ctx.lineWidth = Math.max(0.8, entry.drawW * (0.1 + fxIntensity * 0.24));
    ctx.stroke();
    for (let bend = 0; bend < bends.length; bend += 3) {
      const point = bends[bend];
      const direction = bend % 2 === 0 ? -1 : 1;
      const branchX = entry.drawW * (0.34 + fxIntensity * 0.12) * direction;
      const branchY = Math.min(bendSpacingPx * 0.35, entry.drawW * 0.38);
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.lineTo(point.x + branchX * 0.56, point.y - branchY * 0.38);
      ctx.lineTo(point.x + branchX, point.y - branchY);
      ctx.strokeStyle = hexToRgba(glow, Math.min(0.9, 0.4 + fxIntensity * 0.2));
      ctx.lineWidth = Math.max(0.65, entry.drawW * (0.07 + fxIntensity * 0.1));
      ctx.stroke();
    }
    ctx.beginPath();
    boltPoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(0.5, entry.drawW * (0.025 + fxIntensity * 0.09));
    ctx.stroke();
    ctx.restore();
    drawn++;
  });
  return drawn;
}
function shouldDrawKeyImpact(mesh, showHiddenKeys) {
  if (!mesh) return false;
  if (showHiddenKeys) return true;
  for (let object = mesh; object; object = object.parent) if (object.visible === false) return false;
  return true;
}
function keyImpactOccludes(material) {
  return material?.visible && material.depthWrite && (!material.transparent || material.opacity >= 1);
}
function drawForegroundImpactEffects() {
  if (!impactOverlayCtx || !impactOverlayWrap) return;
  const width = impactOverlayWrap.clientWidth;
  const height = impactOverlayWrap.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (width !== impactOverlayCssWidth || height !== impactOverlayCssHeight || impactOverlayCanvas.width !== Math.round(width * dpr) || impactOverlayCanvas.height !== Math.round(height * dpr)) {
    impactOverlayCssWidth = width;
    impactOverlayCssHeight = height;
    impactOverlayCanvas.width = Math.round(width * dpr);
    impactOverlayCanvas.height = Math.round(height * dpr);
    impactOverlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  impactOverlayCtx.clearRect(0, 0, width, height);
  const showImpactParticles = playbackParticles.length && ['3d', 'both'].includes(fallingNoteImpactSettings.layers)
    && fallingNoteImpactSettings.effect === 'neon-sparks' && fallingNoteImpactSettings.intensity > 0;
  if (!showImpactParticles || !root) return;
  const rect = canvas.getBoundingClientRect();
  const overlayRect = impactOverlayWrap.getBoundingClientRect();
  const cameraPosition = cam.getWorldPosition(new THREE.Vector3());
  const cameraLocalZ = root.worldToLocal(cameraPosition.clone()).z;
  const raycaster = new THREE.Raycaster();
  raycaster.layers.mask = cam.layers.mask;
  raycaster.near = cam.near;
  const occluders = [];
  root.traverseVisible(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some(keyImpactOccludes)) occluders.push(object);
  });
  const anchors = new Map();
  const projectKey = midi => {
    if (anchors.has(midi)) return anchors.get(midi);
    anchors.set(midi, null);
    const mesh = midiKeyMap.get(midi);
    if (!shouldDrawKeyImpact(mesh, fallingNoteImpactSettings.hiddenKey3d)) return null;
    mesh.updateWorldMatrix(true, false);
    const bounds = new THREE.Box3().setFromObject(mesh);
    if (bounds.isEmpty()) return null;
    const y = bounds.max.y;
    const z = bounds.max.z;
    const point = new THREE.Vector3((bounds.min.x + bounds.max.x) * 0.5, y, z);
    // The CSS canvas has no depth buffer. The keyboard faces local +Z,
    // and the camera still needs a clear line of sight to the strike point.
    if (cameraLocalZ <= root.worldToLocal(point.clone()).z) return null;
    const center = point.clone().project(cam);
    if (center.z < -1 || center.z > 1) return null;
    const direction = point.sub(cameraPosition);
    raycaster.far = direction.length() - 0.00001;
    raycaster.set(cameraPosition, direction.normalize());
    const blocked = raycaster.intersectObjects(occluders, false).some(({ object, face }) => {
      const material = Array.isArray(object.material) ? object.material[face?.materialIndex] : object.material;
      return keyImpactOccludes(material);
    });
    if (blocked) return null;
    const left = new THREE.Vector3(bounds.min.x, y, z).project(cam);
    const right = new THREE.Vector3(bounds.max.x, y, z).project(cam);
    const result = {
      x: (center.x * 0.5 + 0.5) * rect.width + rect.left - overlayRect.left,
      y: (-center.y * 0.5 + 0.5) * rect.height + rect.top - overlayRect.top,
      width: Math.max(4, Math.abs(right.x - left.x) * 0.5 * rect.width)
    };
    anchors.set(midi, result);
    return result;
  };
  // One shared unit (the widest visible key) so black-key sparks travel as far as white-key sparks.
  let unit = 4;
  for (const particle of playbackParticles) {
    const anchor = projectKey(Number(particle.midi));
    if (anchor) unit = Math.max(unit, anchor.width);
  }
  for (const particle of playbackParticles) {
    const anchor = anchors.get(Number(particle.midi));
    if (!anchor) continue;
    const x = anchor.x + particle.x * unit;
    const y = anchor.y + particle.y * unit;
    const t = Math.min(1, particle.lifeMs / Math.max(1, particle.durationMs));
    const alpha = particle.alpha * (1 - t);
    if (particle.kind === 'spark') {
      const radius = Math.max(1, particle.size * unit * (1 - 0.45 * t));
      drawImpactSpark(impactOverlayCtx, x, y, radius, particle.color, alpha);
    } else if (particle.kind === 'ring') {
      drawImpactRing(impactOverlayCtx, anchor.x, anchor.y, unit, particle, alpha, 0.32);
    } else if (particle.kind === 'flash' && fallingNoteImpactSettings.glow) {
      const radius = Math.max(4, particle.size * anchor.width * (0.7 + 0.3 * (1 - t)));
      const gradient = impactOverlayCtx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, hexToRgba(particle.color, alpha));
      gradient.addColorStop(0.45, hexToRgba(particle.color, alpha * 0.4));
      gradient.addColorStop(1, hexToRgba(particle.color, 0));
      impactOverlayCtx.fillStyle = gradient;
      impactOverlayCtx.beginPath();
      impactOverlayCtx.arc(x, y, radius, 0, Math.PI * 2);
      impactOverlayCtx.fill();
    }
  }
}
let trackIconSettings = { iconSize: .27, horizontalSpacing: .26, verticalOffset: .22 };
stopMusicCenterSetting = getSharedSettings().subscribe((snapshot, change) => {
  centerOnViewport = Boolean(snapshot?.music?.centerOnViewport);
  showTopPadGrid = Boolean(snapshot?.music?.screenGrid);
  showTopPadGridButton = Boolean(snapshot?.music?.showGridButton);
  musicFeatherControls = snapshot?.music?.featherControls !== false;
  trackIconSettings = {
    iconSize: snapshot?.music?.trackIconSize ?? .27,
    horizontalSpacing: snapshot?.music?.trackIconSpacing ?? .26,
    verticalOffset: snapshot?.music?.trackIconVerticalOffset ?? .22
  };
  trackTitleSettings = {
    idleTimeout: snapshot?.music?.tabletTitleIdleTimeout ?? 1200,
    hoverDelay: snapshot?.music?.trackNameHoverDelay ?? 100,
    fadeDuration: snapshot?.music?.tabletTitleFadeDuration ?? 180,
    transitionGap: snapshot?.music?.tabletTitleTransitionGap ?? 80
  };
  trackTitleController?.setSettings(trackTitleSettings);
  accidentalWidth = snapshot?.music?.accidentalWidth ?? 1.45;
  const nextAnimationDuration = snapshot?.music?.instrumentPanelAnimationDuration ?? 480;
  if (nextAnimationDuration !== instrumentPanelAnimationDuration && instrumentSlide.duration) {
    const now = performance.now();
    const progress = instrumentSlideProgress(now);
    instrumentSlide = { from: progress, to: instrumentSlide.to, start: now, duration: nextAnimationDuration };
  }
  instrumentPanelAnimationDuration = nextAnimationDuration;
  const music = snapshot?.music || {};
  fallingNoteImpactSettings = {
    effect: music.impactEffect ?? FALLING_NOTE_IMPACT_DEFAULTS.effect,
    layers: music.impactLayers ?? '3d',
    hiddenKey3d: music.impactHiddenKey3d ?? false,
    tabletMode: music.impactTabletMode ?? 'match',
    intensity: music.impactIntensity ?? FALLING_NOTE_IMPACT_DEFAULTS.intensity,
    particleSize: music.impactParticleSize ?? FALLING_NOTE_IMPACT_DEFAULTS.particleSize,
    particleCount: music.impactParticleCount ?? FALLING_NOTE_IMPACT_DEFAULTS.particleCount,
    duration: music.impactDuration ?? FALLING_NOTE_IMPACT_DEFAULTS.duration,
    spread: music.impactSpread ?? FALLING_NOTE_IMPACT_DEFAULTS.spread,
    glow: music.impactGlow ?? FALLING_NOTE_IMPACT_DEFAULTS.glow,
    velocitySensitivity: music.impactVelocitySensitivity ?? FALLING_NOTE_IMPACT_DEFAULTS.velocitySensitivity,
    pitchVariation: music.impactPitchVariation ?? FALLING_NOTE_IMPACT_DEFAULTS.pitchVariation,
    embers: music.impactEmbers ?? FALLING_NOTE_IMPACT_DEFAULTS.embers,
    shockwave: music.impactShockwave ?? FALLING_NOTE_IMPACT_DEFAULTS.shockwave,
    reducedMotion: snapshot?.accessibility?.reducedMotion === true
  };
  fallingNoteEffect = music.fallingNoteEffect ?? 'off';
  fallingNoteVisibility = music.fallingNoteVisibility ?? 'solid';
  fallingNoteIntensity = music.fallingNoteIntensity ?? 135;
  fallingNotePattern = music.fallingNotePattern ?? 'none';
  fallingNotePatternStyle = {
    blend: music.fallingNotePatternBlend ?? 'glow',
    scale: music.fallingNotePatternScale ?? 100,
    thickness: music.fallingNotePatternThickness ?? 100,
    opacity: music.fallingNotePatternOpacity ?? 45,
    speed: music.fallingNotePatternSpeed ?? 30,
    direction: music.fallingNotePatternDirection ?? 90
  };
  if (fallingNoteImpactSettings.effect === 'off' || fallingNoteImpactSettings.intensity <= 0) playbackParticles = [];
  else if (fallingNoteImpactSettings.reducedMotion) playbackParticles = [];
  document.documentElement.dataset.musicCenterViewport = String(centerOnViewport);
  window.dispatchEvent(new Event('site:music-center-change'));
  if (change?.changed?.some(key => key.startsWith('music.tabletTitle') || key.startsWith('music.impact') || key === 'music.fallingNoteEffect' || key === 'music.fallingNoteVisibility' || key === 'music.fallingNoteIntensity' || key.startsWith('music.fallingNotePattern') || key === 'accessibility.reducedMotion' || key === 'music.trackNameHoverDelay' || key === 'music.accidentalWidth' || key === 'music.instrumentPanelAnimationDuration' || key === 'music.trackIconSize' || key === 'music.trackIconSpacing' || key === 'music.trackIconVerticalOffset' || key === 'music.screenGrid' || key === 'music.showGridButton' || key === 'music.featherControls')) queueMicrotask(() => { if (!musicPageDisposed) { requestBackboardRedraw(); renderTopPadGrid(); } });
}, { immediate: true });
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
try { renderer.outputColorSpace = THREE.SRGBColorSpace; } catch { }
// Match videos page renderer defaults for tone/shadows
try { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; } catch { }
try { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; } catch { }
try { renderer.physicallyCorrectLights = true; } catch { }
const clock = new THREE.Clock();
const scene = new THREE.Scene();
// Lighting rig — mirror videos page for consistent look
const cam = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.001, 500);
// Narrowest canvas shape at which the default piano framing still fits sideways.
// The focused video framing already fits the current shape, so fitting pauses there.
const MUSIC_REFERENCE_ASPECT = 1.6;
const viewportFit = installViewportFit({ canvas, getCamera: () => cam, referenceAspect: MUSIC_REFERENCE_ASPECT, includeNavigation: true,
  render: () => { if (musicPageDisposed || musicPageSuspended) return; resizePianoScene(); viewportFit.update(); renderer.render(scene, cam); } });
let viewportFitActive = true;
// Initial camera; final framing is driven by fit()/intro tween after GLB load
cam.position.set(-2.32, 2.14, 10.58);
cam.lookAt(0, 0, 0);
// Hemisphere + key + fill + rim + under + subtle ambient (videos.js style)
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.85); scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xffffff, 1.25); keyLight.position.set(4, 6, 8); keyLight.castShadow = true;
try { keyLight.shadow.mapSize.set(2048, 2048); keyLight.shadow.camera.near = 0.5; keyLight.shadow.camera.far = 30; } catch { }
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xffffff, 0.55); fillLight.position.set(-6, 3, -4); scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffffff, 0.7); rimLight.position.set(0, 5, -8); scene.add(rimLight);
const underLight = new THREE.DirectionalLight(0xffffff, 0.35); underLight.position.set(0, -3, 2); scene.add(underLight); scene.add(underLight.target);
const subtleAmbient = new THREE.AmbientLight(0xffffff, 0.15); scene.add(subtleAmbient);
const loader = new GLTFLoader();
loader.setCrossOrigin('anonymous');
const draco = new DRACOLoader(); draco.setDecoderPath('https://unpkg.com/three@0.159.0/examples/jsm/libs/draco/');
loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
const HUD = null;
let root = null; let keyMeshes = []; let stickerMeshes = []; let userStickersGroup = null;
let qwertyLabelsGroup = null;
let selectedKey = null; // middle key chosen for demo animation
let rootBaseY = 0;
let fitDistance = null;
let fitSizeY = null;
let pianoYOffset = 0;
let autoCenterOffsetY = 0;
const demoAngleWhite = THREE.MathUtils.degToRad(4);
const demoAngleBlack = THREE.MathUtils.degToRad(5);
// Orbit controls
const controls = new OrbitControls(cam, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
applyStandardGlbMouseControlMode(controls, { enabled: true, allowRotate: true, allowZoom: true });
controls.minDistance = 0.5;
controls.maxDistance = 20; // allow further zooming out
controls.target.set(0, 0.4, 0);
bindSharedMouseControls();
// MIDI structures
let midiEvents = []; // {timeMs, type:'on'|'off', note, velocity}
let tempoUsPerQuarter = 500000; // default 120 BPM (500000 microseconds per quarter note)
let tempoMap = [{ tick: 0, timeMs: 0, tempo: tempoUsPerQuarter }]; // record tempo changes
let midiLoaded = false;
let midiIndex = 0; // current event index during playback
let trackDebugUntil = 0;
let playingMIDI = false;
let audioStartCtxTime = 0; // AudioContext.start base time
let midiStartCtxTime = 0;  // When MIDI timeline starts relative to audioCtx
let midiFirstNoteMs = 0;    // earliest note-on for zero alignment
let trackLoadGeneration = 0;
let loadedTrackAudioUrl = '';
let pendingTrackAutoplay = null;
let trackSeekGeneration = 0;
let cancelPendingTrackSeek = null;
let sentinelFilteredCount = 0; // count of filtered sentinel notes
let midiStretch = 1.0;      // stretch factor to match audio active duration
let midiActiveDurationMs = 0; // MIDI active span (first on -> last off) after filtering
const STRETCH_CLAMP = 0.20; // +/-20% max stretch to cover export mismatches
const NOTE_FALL_LEAD_MS = 1000; // time from top to bottom
let midiNoteSpans = []; // {note, startMs, endMs}
let midiNoteSpansDirty = true;
let transportStartAudioTime = 0;
const SONG_LEAD_IN_SEC = 1.0;
const FALL_TIME_SEC = NOTE_FALL_LEAD_MS / 1000;
let pendingNotes = [];
let activeFallingNotes = [];
const midiKeyMap = new Map(); // noteNumber -> mesh
const pressState = new Map(); // mesh -> currentRotation
const WHITE_MAX = demoAngleWhite; // reuse deg limits
const BLACK_MAX = demoAngleBlack;
// Sign to apply for key press rotation: +1 means positive X rotates downward visually
// Adjusted after user feedback (keys were going up). If your model changes, flip to -1.
const KEY_PRESS_SIGN = 1;
// Sustain pedal (right) animation support
let sustainPedalMesh = null;
let sustainPedalGlowMat = null;
const SUSTAIN_PEDAL_BLUE = {
  color: 0x1a5bd7,
  emissive: 0x1a5bd7,
  emissiveIntensity: 1.0,
  metalness: 0.0,
  roughness: 0.35
};
function ensureSustainPedalGlowMat() {
  if (sustainPedalGlowMat) return sustainPedalGlowMat;
  const color = SUSTAIN_PEDAL_BLUE.color;
  const emissive = SUSTAIN_PEDAL_BLUE.emissive;
  const emissiveIntensity = SUSTAIN_PEDAL_BLUE.emissiveIntensity;
  const metalness = SUSTAIN_PEDAL_BLUE.metalness;
  const roughness = SUSTAIN_PEDAL_BLUE.roughness;
  sustainPedalGlowMat = new THREE.MeshStandardMaterial({
    name: 'sustain_pedal_glow',
    color: new THREE.Color(color),
    emissive: new THREE.Color(emissive),
    emissiveIntensity,
    metalness,
    roughness
  });
  sustainPedalGlowMat.side = THREE.DoubleSide;
  musicHighlights?.registerMaterial(sustainPedalGlowMat, .35);
  return sustainPedalGlowMat;
}
function applySustainPedalGlow(isOn) {
  if (!sustainPedalMesh) return;
  const mesh = sustainPedalMesh;
  if (!mesh.userData) mesh.userData = {};
  if (mesh.userData._origMaterial == null) {
    mesh.userData._origMaterial = mesh.material;
  }
  if (isOn) {
    const glow = ensureSustainPedalGlowMat();
    mesh.material = Array.isArray(mesh.userData._origMaterial) ? mesh.userData._origMaterial.map(() => glow) : glow;
  } else {
    mesh.material = mesh.userData._origMaterial;
  }
  if (mesh.material) mesh.material.needsUpdate = true;
}
const PEDAL_MAX_ANGLE = THREE.MathUtils.degToRad(6);
const PEDAL_PRESS_MS = 85;
const PEDAL_RELEASE_MS = 140;
const sustainAnim = { phase: 'idle', startMs: 0, fromAngle: 0, targetAngle: 0 };
let sustainKeyDown = false;
// Smooth animation & velocity scaling
// For predictive pedal bounce
let sustainEventTimes = []; // times (ms) of cc64 presses (value>=64) for lookahead
const PEDAL_BOUNCE_ANGLE = THREE.MathUtils.degToRad(0.9);
const PEDAL_LOOKAHEAD_MS = 160; // if next press within this after release start, force fast release
const PRESS_ATTACK_MS = 55;   // ramp press
const RELEASE_DECAY_MS = 110; // ramp release
const VELOCITY_MIN = 20;      // floor for depth scaling
const VELOCITY_MAX = 127;     // MIDI max
// NOTE fade / attack constants used for smoothing note start/stops
// 0.02–0.06 recommended
const NOTE_ATTACK = 0.02;
const NOTE_ATTACK_SCALE = 0.6;
const NOTE_ATTACK_MIN = 0.003;
const NOTE_DECAY = 0.22;
const NOTE_SUSTAIN = 0.65;
const NOTE_RELEASE = 0.18;
const NOTE_MAX_DUR = 120; // seconds, long enough to behave like “held”
const CAMERA_ZOOM_BOUNDS = { minDistance: 5.31, maxDistance: 10.86 };
const INSTRUMENT_MIX = {
  master: 0.85,
  categories: {
    keys: 1.0,
    electric: 0.9,
    pads: 0.85,
    solo: 0.95,
    fx: 0.9
  }
};
const INSTRUMENT_MASTER_STORAGE_KEY = 'music.instrument.master';
const INSTRUMENT_CATEGORY_STORAGE_PREFIX = 'music.instrument.category.';
const INSTRUMENT_MASTER_RANGE = { min: 0.2, max: 3.0 };
const INSTRUMENT_CATEGORY_RANGE = { min: 0.2, max: 2.5 };
const INSTRUMENT_AUTO_GAIN_STORAGE_PREFIX = 'music.instrument.autogain.';
const INSTRUMENT_AUTO_GAIN_RANGE = { min: 0.25, max: 4.0 };
const INSTRUMENT_AUTO_LEVEL_TARGET_DB = -6;
const INSTRUMENT_AUTO_LEVEL_WINDOW_MS = 420;
const INSTRUMENT_AUTO_LEVEL_HOLD_MS = 520;
const INSTRUMENT_LIMITER_SETTINGS = {
  threshold: -8,
  knee: 6,
  ratio: 4,
  attack: 0.006,
  release: 0.18
};
const INSTRUMENT_MASTER_BOOST = 3.16; // ~ +10 dB
const INSTRUMENT_MASTER_GAIN_MAX = 4.2;
const PAD_LOOP_SETTINGS = {
  startRatio: 0.25,
  endRatio: 0.75,
  minLoopDur: 0.6,
  crossfade: 0.08,
  scheduleAhead: 1.2,
  scheduleIntervalMs: 220,
  retriggerInterval: 1.4,
  retriggerFade: 0.12
};
// backward-compatible alias used elsewhere
// Per-note animation state: noteNumber -> { mesh, phase, startMs, fromAngle, targetAngle }
const keyAnimState = new Map();
// Audio context and sampler state
let audioCtx = null, audioBuffer = null, audioSource = null; let audioReady = false, audioPlaying = false; let audioError = false; let midiError = false;
const recordedTrackVolumeRoute = createRecordedTrackVolumeRoute();
const AUDIO_LATENCY_HINT = 'interactive';
const MUSIC_AUDIO_IDLE_MS = 1000;
let musicAudioIdleTimer = null;
let musicAudioTailUntil = 0;

function scheduleMusicAudioIdle() {
  clearTimeout(musicAudioIdleTimer);
  if (musicPageDisposed || audioCtx?.state !== 'running') return;
  musicAudioIdleTimer = setTimeout(() => {
    if (musicPageDisposed || audioCtx?.state !== 'running') return;
    if (audioPlaying || playingMIDI || heldNotes.size || noteRoutingByInput.size || sf2NoteOffTimers.size
        || sf2SynthState.synth?.isPlaying?.()
        || audioCtx.currentTime < musicAudioTailUntil) {
      scheduleMusicAudioIdle();
      return;
    }
    audioCtx.suspend().catch(scheduleMusicAudioIdle);
  }, MUSIC_AUDIO_IDLE_MS);
}

function retainMusicAudioTail(until) {
  musicAudioTailUntil = Math.max(musicAudioTailUntil, until);
  scheduleMusicAudioIdle();
}

function createAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx({ latencyHint: AUDIO_LATENCY_HINT });
  } catch {
    return new Ctx();
  }
}
function ensureAudioContext() {
  if (!audioCtx) {
    audioCtx = createAudioContext();
    if (audioCtx) {
      // Track and instrument decoders can preload while the hardware output is suspended.
      audioCtx.addEventListener('statechange', scheduleMusicAudioIdle);
      audioCtx.suspend().catch(scheduleMusicAudioIdle);
    }
  }
  return audioCtx;
}
let masterGain = null;
let instrumentLimiter = null;
let instrumentCategoryGains = null;
let instrumentGainLogged = new Set();
let instrumentAnalyser = null;
let instrumentMeterEnabled = false;
let audioMeterMix = null;
let instrumentAutoGainById = new Map();
let instrumentAutoLevelBtn = null;
let instrumentAutoGainReadout = null;
let lastInstrumentPanelId = null;
let instrumentAutoLevelInProgress = false;
let lastInstrumentMixLog = null;
let instrumentVizCanvas = null;
let instrumentVizCtx = null;
let instrumentVizDb = null;
let instrumentVizAnimation = null;
let instrumentVizPeakDb = -Infinity;
let instrumentVizPeakColor = '#2aa198';
let instrumentSiteVolumeSlider = null;
let instrumentSiteVolumeReadout = null;
let instrumentMasterSlider = null;
let instrumentMasterReadout = null;
let instrumentCategorySelect = null;
let instrumentCategorySlider = null;
let instrumentCategoryReadout = null;
let instrumentEffectiveReadout = null;
// Sampler (SoundFont) support
let instrumentPlayer = null; // Soundfont player instance for current instrument
let currentInstrumentName = null;
let currentInstrumentConfig = null;
const instrumentLoadFeedback = {
  left: { state: 'loading', id: 'keys_acoustic_piano', label: 'Grand Piano', generation: 0 },
  right: { state: 'idle', id: null, label: null, generation: 0 }
};
let instrumentNoticeTimer = null;
let lastUnavailableNotice = { key: '', at: 0 };
function showMusicInstrumentNotice(message, kind = 'loading') {
  if (musicPageDisposed) return;
  const notice = document.getElementById('musicInstrumentNotice');
  if (!notice) return;
  clearTimeout(instrumentNoticeTimer);
  notice.textContent = message;
  notice.dataset.kind = kind;
  notice.classList.add('is-visible');
  instrumentNoticeTimer = setTimeout(() => {
    notice.classList.remove('is-visible');
    notice.textContent = '';
    instrumentNoticeTimer = null;
  }, 2600);
}
window.showMusicInstrumentNotice = showMusicInstrumentNotice;
function beginInstrumentLoad(side, id, label) {
  const target = instrumentLoadFeedback[side] || instrumentLoadFeedback.left;
  target.state = 'loading';
  target.id = id;
  target.label = label || id || 'Instrument';
  target.generation += 1;
  updateDisabledKeysForConfig();
  return target.generation;
}
function finishInstrumentLoad(side, generation, player) {
  const target = instrumentLoadFeedback[side] || instrumentLoadFeedback.left;
  if (target.generation !== generation) return;
  target.state = player ? 'ready' : 'failed';
  if (player) {
    const notice = document.getElementById('musicInstrumentNotice');
    if (notice && notice.dataset.kind === 'loading') {
      clearTimeout(instrumentNoticeTimer);
      notice.classList.remove('is-visible');
      notice.textContent = '';
      instrumentNoticeTimer = null;
    }
  }
  updateDisabledKeysForConfig();
}
function getInstrumentAvailability(side) {
  const targetSide = dualInstrumentMode ? side : SINGLE_INSTRUMENT_SIDE;
  const feedback = instrumentLoadFeedback[targetSide] || instrumentLoadFeedback.left;
  if (feedback.state === 'loading' || feedback.state === 'failed') return feedback;
  const slot = instrumentPlayersBySide[targetSide];
  if ((slot && slot.player) || (!dualInstrumentMode && instrumentPlayer)) return { state: 'ready' };
  return { state: 'loading', label: feedback.label || 'Instrument' };
}
function notifyUnavailableInstrument(side) {
  const availability = getInstrumentAvailability(side);
  if (availability.state === 'ready') return false;
  const targetSide = dualInstrumentMode ? side : SINGLE_INSTRUMENT_SIDE;
  const label = availability.label || 'Instrument';
  const key = `${targetSide}:${availability.state}:${label}`;
  const now = performance.now();
  if (lastUnavailableNotice.key !== key || now - lastUnavailableNotice.at > 1600) {
    lastUnavailableNotice = { key, at: now };
    const prefix = dualInstrumentMode ? `${targetSide === 'left' ? 'Left' : 'Right'}: ` : '';
    showMusicInstrumentNotice(availability.state === 'failed'
      ? `${prefix}${label} could not load. Choose another instrument.`
      : `${prefix}${label} is loading. Try a key again shortly.`, availability.state);
  }
  return true;
}
const sf2SynthState = {
  loading: null,
  synth: null,
  node: null,
  currentUrl: null,
  apiLabel: null,
  ready: null
};
const heldNotes = new Map(); // midiNum -> [ { src, gain, startedAt, releasedPending, releasing, releaseTime } ]
let pianoLoadLoggedOk = false;
let pianoLoadLoggedFail = false;
function logPianoLoadStatus(ok, details) {
  if (ok) {
    if (pianoLoadLoggedOk) return;
    pianoLoadLoggedOk = true;
    console.log('[Instrument] Piano soundfont loaded OK', details || {});
  } else {
    if (pianoLoadLoggedFail) return;
    pianoLoadLoggedFail = true;
    console.warn('[Instrument] Piano soundfont FAILED', details || {});
  }
}
let audioTrimMs = 0; // detected leading silence trim
let audioOnsetMs = 0; // first audible sound in the original recording
const TRIM_THRESHOLD = 0.0025; // RMS amplitude threshold
const TRIM_WINDOW_SAMPLES = 2048; // window size for scanning
const MAX_TRIM_MS = 20000; // safety cap (allow long tails up to 20s)
let audioActiveDurationMs = 0; // duration between first audible and last audible
let currentPlaybackRate = 1.0;
let savedAudioPosSec = 0; // persisted playhead when paused
let playbackPaused = false;
let pausedTransportSec = 0;
let pausedMidiElapsedMs = 0;
let ignoreAudioEndedOnce = false;
const suppressedNoteOffEvents = new Set();
// Animation frame lock configuration
const LOCK_FRAME = 140; // target frame to freeze at
const LOCK_FPS = 30;    // assumed export FPS (adjust if different)
let animationMixer = null;
let tabletStandMesh = null; // auto-rotated display stand
let tabletStandTargetAngle = 0; // computed each frame
let tabletStandCurrentAngle = 0; // smoothed applied angle

// Backboard screen canvas (note display)
let backboardMesh = null;
let backboardCanvas = null;
let backboardCtx = null;
let backboardTexture = null;
let topPadMesh = null;
let topPadCanvas = null;
let topPadCtx = null;
let topPadTexture = null;
let musicVideoLayoutTransition = { from: 0, to: 0, start: 0, duration: 0 };
let musicTrackIconTransition = { from: 0, to: 0, start: 0, duration: 0 };
let topPadHoverCell = null;
let topPadHoverUi = null;
let topPadUiRects = { speedButtons: [], playRect: null, stopRect: null, instrumentModeToggle: null, syncSlider: null, volumeSlider: null, sunilCircle: null };
// Order of the song icons: left to right, top to bottom.
const TRACK_ICON_KEYS = ['raisins', 'snow-thanks', 'baby', 'forests'];
const TRACK_ICON_STROKES = { baby: '#f6b5c7', 'snow-thanks': '#a6dfff', raisins: '#f5bf56', forests: '#9bd15c' };
const topPadIconSources = TRACK_ICON_KEYS.map(key => assetUrl(`../assets/images/music-track-icons/${key}-icon.svg`));
const topPadIconImages = topPadIconSources.map((src) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.loading = 'eager';
  img.crossOrigin = 'anonymous';
  img.src = src;
  img.onload = () => { try { renderTopPadGrid(); } catch { } };
  return img;
});
const topPadVideo = {
  thumbImg: (() => { const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async'; img.loading = 'eager'; if (!PIANO_ONLY) img.src = assetUrl(MEDIA_CATALOG.music.topPad.thumbnail); img.onload = () => { try { renderTopPadGrid(); } catch { } }; return img; })(),
  lqVideo: (() => { const v = document.createElement('video'); v.crossOrigin = 'anonymous'; if (!PIANO_ONLY) v.src = assetUrl(MEDIA_CATALOG.music.topPad.preview); v.muted = true; v.loop = false; v.preload = 'auto'; v.playsInline = true; v.setAttribute('playsinline', ''); return v; })(),
  hqVideo: (() => { const v = document.createElement('video'); v.crossOrigin = 'anonymous'; if (!PIANO_ONLY) v.src = assetUrl(MEDIA_CATALOG.music.topPad.video); v.muted = true; v.loop = false; v.preload = 'auto'; v.playsInline = true; v.setAttribute('playsinline', ''); return v; })(),
  audio: (() => { const a = document.createElement('audio'); a.crossOrigin = 'anonymous'; if (!PIANO_ONLY) a.src = assetUrl(MEDIA_CATALOG.music.topPad.audio); a.preload = 'auto'; return a; })(),
  mode: 'idle',
  previewTimer: null,
  playing: false,
  ui: null,
  uiCanvas: null,
  uiCtx: null,
  syncState: { driftEma: 0, lastAdjustTs: 0, lastHardTs: 0, rateAdjusted: false },
  midRect: null,
  thumbRect: null,
  infoRect: null,
  videoRect: null,
  controlsRect: null,
  hoverThumb: false,
  focused: false,
  keyboardFocused: false,
  zoom: null,
  poiMotion: null,
  cameraRestore: null,
  orbitLimitsRestore: null
};
let sunilBackButton = null;
let sunilLaunchFocus = null;
let sunilCanvasTabIndexAdded = false;
function visibleMusicModal() {
  return [...document.querySelectorAll('dialog[open], [aria-modal="true"]')]
    .some(element => element.getClientRects().length > 0);
}
function syncSunilBackControl() {
  const visible = !musicPageDisposed && !musicPageSuspended && !trackVideo.active && topPadVideo.focused
    && (topPadVideo.mode === 'zooming' || topPadVideo.mode === 'playing');
  if (!visible && !sunilBackButton) return;
  if (!sunilBackButton) {
    sunilBackButton = document.createElement('button');
    sunilBackButton.type = 'button';
    sunilBackButton.className = 'music-sunil-back';
    sunilBackButton.textContent = 'Back to piano';
    sunilBackButton.addEventListener('click', () => {
      if (!visibleMusicModal()) returnFromSunilFocus();
    });
    document.body.append(sunilBackButton);
  }
  sunilBackButton.hidden = !visible;
}
const trackVideo = {
  active: false,
  keyboardFocused: false,
  key: null,
  hqVideo: null,
  lqVideo: null,
  ui: null,
  uiCanvas: null,
  uiCtx: null
};
const trackVideoElements = new Map();
function setMusicPlaybackKeyboardFocus(focused) {
  topPadVideo.keyboardFocused = focused && topPadVideo.mode === 'playing';
  trackVideo.keyboardFocused = focused && topPadVideo.mode === 'idle' && !musicWelcome;
  canvas.focus({ preventScroll: true });
}

let musicVideoPresentationActive = false;
function updateMusicVideoPresentation() {
  // Track playback uses the ordinary piano screen. Only the top-pad camera
  // focus expands a video for viewing.
  const active = topPadVideo.focused && (topPadVideo.mode === 'zooming' || topPadVideo.mode === 'playing');
  syncSunilBackControl();
  if (active === musicVideoPresentationActive) return;
  musicVideoPresentationActive = active;
  window.dispatchEvent(new CustomEvent('site:video-presentation-change', { detail: { source: 'music', active, managesChromeOverlap: true } }));
}


const TOPPAD_ZOOM_MS = 700;
const TOPPAD_FOCUS_COOLDOWN_MS = 1000;
let lastTopPadFocusToggleMs = 0;
const SYNC_OFFSET_MIN = -3000;
const SYNC_OFFSET_MAX = 3000;
const MUSIC_SYNC_SLIDER_RANGE = 3000;
const SYNC_OFFSET_STEP = 5;

let topPadSyncDragging = false;
let topPadVolumeDragging = false;
let topPadSyncPointerId = null;

function clamp01(value) {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function clampRange(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function gainToDb(gain) {
  if (!Number.isFinite(gain) || gain <= 0) return -Infinity;
  return 20 * Math.log10(gain);
}

function formatDb(db) {
  if (!Number.isFinite(db)) return '-inf';
  return db.toFixed(1);
}

function formatGainWithDb(gain) {
  const safeGain = Number.isFinite(gain) ? gain : 0;
  return `${safeGain.toFixed(2)} (${formatDb(gainToDb(safeGain))} dB)`;
}

function loadInstrumentMixFromStorage() {
  try {
    const storedMaster = parseFloat(localStorage.getItem(INSTRUMENT_MASTER_STORAGE_KEY) || '');
    if (Number.isFinite(storedMaster)) {
      INSTRUMENT_MIX.master = clampRange(storedMaster, INSTRUMENT_MASTER_RANGE.min, INSTRUMENT_MASTER_RANGE.max);
    }
    Object.keys(INSTRUMENT_MIX.categories).forEach((key) => {
      const stored = parseFloat(localStorage.getItem(INSTRUMENT_CATEGORY_STORAGE_PREFIX + key) || '');
      if (Number.isFinite(stored)) {
        INSTRUMENT_MIX.categories[key] = clampRange(stored, INSTRUMENT_CATEGORY_RANGE.min, INSTRUMENT_CATEGORY_RANGE.max);
      }
    });
  } catch { }
}

function getStoredAudioSettings() {
  return getEffectiveAudioSettings();
}
function applyRecordedTrackVolume() { recordedTrackVolumeRoute.update(getStoredAudioSettings()); }

function getInstrumentAutoGain(config) {
  const id = config && config.id ? String(config.id) : '';
  if (!id) return 1;
  if (instrumentAutoGainById.has(id)) {
    return instrumentAutoGainById.get(id);
  }
  let stored = 1;
  try {
    const raw = parseFloat(localStorage.getItem(INSTRUMENT_AUTO_GAIN_STORAGE_PREFIX + id) || '');
    if (Number.isFinite(raw)) stored = clampRange(raw, INSTRUMENT_AUTO_GAIN_RANGE.min, INSTRUMENT_AUTO_GAIN_RANGE.max);
  } catch { }
  instrumentAutoGainById.set(id, stored);
  return stored;
}

function setInstrumentAutoGain(id, value) {
  if (!id) return;
  const clamped = clampRange(value, INSTRUMENT_AUTO_GAIN_RANGE.min, INSTRUMENT_AUTO_GAIN_RANGE.max);
  instrumentAutoGainById.set(String(id), clamped);
  try { localStorage.setItem(INSTRUMENT_AUTO_GAIN_STORAGE_PREFIX + id, String(clamped)); } catch { }
}

function setStoredAudioSettings(volume, muted) {
  patchAudioSettings({ volume: clamp01(volume), muted: !!muted });
}

function requestMusicSiteAudio(volume, muted, stillCurrent = () => true) {
  const generation = ++musicAudioRequestGeneration;
  const apply = () => {
    if (musicPageDisposed || musicPageSuspended || musicPageSignal?.aborted || generation !== musicAudioRequestGeneration || (!muted && volume > 0.001 && !isAudioAllowed()) || !stillCurrent()) return;
    setStoredAudioSettings(volume, muted);
    applyRecordedTrackVolume();
    applyStoredAudioSettings(topPadVideo.audio);
    applyInstrumentMix();
    updateInstrumentMixReadouts();
    renderTopPadGrid();
  };
  if (muted || volume <= 0.001 || isAudioAllowed()) {
    apply();
    return;
  }
  void ensureAudioConsentPrompt({ signal: musicPageSignal, requestAfterDeny: true }).then(state => {
    if (state.allowed) apply();
    else if (!musicPageDisposed && generation === musicAudioRequestGeneration && stillCurrent()) updateInstrumentMixReadouts();
  });
}

function applyStoredAudioSettings(media) {
  if (!media) return;
  const { volume, muted } = getStoredAudioSettings();
  try { media.volume = muted ? 0 : volume; } catch { }
  try { media.muted = !!muted; } catch { }
  setPreservePitchFlag(media, getStoredPreservePitch());
}

function applyStoredPitchModeToMusicVideoSurfaces() {
  const preserve = getStoredPreservePitch();
  try { setPreservePitchFlag(topPadVideo.hqVideo, preserve); } catch { }
  try { setPreservePitchFlag(topPadVideo.audio, preserve); } catch { }
  // Recorded MIDI uses a BufferSource: changing speed always changes pitch.
  try { setPreservePitchFlag(trackVideo.hqVideo, false); } catch { }
}

function toggleStoredPitchMode() {
  const next = setStoredPreservePitch(!getStoredPreservePitch());
  applyStoredPitchModeToMusicVideoSurfaces();
  renderTopPadGrid();
  return next;
}

function stepMusicPlaybackRate(direction, wrap = false) {
  const rates = direction > 0 ? TOPPAD_SPEED_OPTIONS : [...TOPPAD_SPEED_OPTIONS].reverse();
  const current = topPadVideo.mode === 'playing' && topPadVideo.hqVideo
    ? topPadVideo.hqVideo.playbackRate : currentPlaybackRate;
  const next = rates.find(rate => direction > 0 ? rate > current + 1e-6 : rate < current - 1e-6);
  setPlaybackRate(next ?? (wrap ? rates[0] : current));
}

function cycleMusicPlaybackRate() {
  stepMusicPlaybackRate(1, true);
}

function getSiteVolume01() {
  const { volume, muted } = getStoredAudioSettings();
  return muted ? 0 : clamp01(volume);
}

loadInstrumentMixFromStorage();

function getSelectedInstrumentCategoryId() {
  const fallback = Object.keys(INSTRUMENT_MIX.categories)[0] || 'keys';
  if (!instrumentCategorySelect) return fallback;
  const value = instrumentCategorySelect.value;
  return INSTRUMENT_MIX.categories.hasOwnProperty(value) ? value : fallback;
}

function getActiveInstrumentConfigForUi() {
  if (!dualInstrumentMode) {
    return getInstrumentConfigById(selectedSingleInstrumentId) || currentInstrumentConfig;
  }
  const panelId = lastInstrumentPanelId || 'left';
  const slot = instrumentPlayersBySide[panelId];
  return (slot && slot.config) ? slot.config : currentInstrumentConfig;
}

function applyInstrumentMix() {
  if (!audioCtx || !masterGain) return;
  const siteVolume = getSiteVolume01();
  const boosted = siteVolume * INSTRUMENT_MIX.master * INSTRUMENT_MASTER_BOOST;
  const finalGain = Math.min(INSTRUMENT_MASTER_GAIN_MAX, boosted);
  masterGain.gain.value = finalGain;
  if (instrumentCategoryGains) {
    Object.keys(instrumentCategoryGains).forEach((key) => {
      if (INSTRUMENT_MIX.categories.hasOwnProperty(key)) {
        instrumentCategoryGains[key].gain.value = INSTRUMENT_MIX.categories[key];
      }
    });
  }
  const logSig = `${siteVolume.toFixed(3)}|${INSTRUMENT_MIX.master.toFixed(3)}|${finalGain.toFixed(3)}`;
  if (logSig !== lastInstrumentMixLog) {
    lastInstrumentMixLog = logSig;
    console.log('[InstrumentMixer] master', {
      siteVolume: Number(siteVolume.toFixed(3)),
      master: Number(INSTRUMENT_MIX.master.toFixed(3)),
      boost: INSTRUMENT_MASTER_BOOST,
      final: Number(finalGain.toFixed(3))
    });
  }
  updateInstrumentMixReadouts();
}

function updateInstrumentMixReadouts() {
  const settings = getStoredAudioSettings();
  const siteVolume = settings.muted ? 0 : settings.volume;
  if (instrumentSiteVolumeSlider) instrumentSiteVolumeSlider.value = String(Math.round(siteVolume * 100));
  if (instrumentSiteVolumeReadout) {
    instrumentSiteVolumeReadout.textContent = `${Math.round(siteVolume * 100)}% (${formatDb(gainToDb(siteVolume))} dB)`;
  }
  if (instrumentMasterReadout) {
    instrumentMasterReadout.textContent = formatGainWithDb(INSTRUMENT_MIX.master);
  }
  const categoryId = getSelectedInstrumentCategoryId();
  const categoryGain = INSTRUMENT_MIX.categories[categoryId] ?? 1;
  if (instrumentCategoryReadout) {
    instrumentCategoryReadout.textContent = formatGainWithDb(categoryGain);
  }
  if (instrumentEffectiveReadout) {
    const effective = siteVolume * INSTRUMENT_MIX.master * INSTRUMENT_MASTER_BOOST * categoryGain;
    instrumentEffectiveReadout.textContent = `Effective: ${formatGainWithDb(effective)}`;
  }
  if (instrumentAutoGainReadout) {
    const cfg = getActiveInstrumentConfigForUi();
    const autoGain = cfg ? getInstrumentAutoGain(cfg) : 1;
    instrumentAutoGainReadout.textContent = `Auto gain: ${formatGainWithDb(autoGain)}`;
  }
}

function ensureInstrumentAnalyser() {
  if (!instrumentMeterEnabled) return;
  ensureAudioContext();
  if (!audioCtx) return;
  if (!instrumentAnalyser) {
    instrumentAnalyser = audioCtx.createAnalyser();
    instrumentAnalyser.fftSize = 256;
  }
}

function ensureAudioMeterChain() {
  ensureAudioContext();
  if (!audioCtx) return;
  if (!audioMeterMix) {
    audioMeterMix = audioCtx.createGain();
    audioMeterMix.gain.value = 1;
  }
  if (instrumentMeterEnabled) {
    ensureInstrumentAnalyser();
    if (instrumentAnalyser) {
      try { audioMeterMix.disconnect(); } catch { }
      try { instrumentAnalyser.disconnect(); } catch { }
      audioMeterMix.connect(instrumentAnalyser);
      instrumentAnalyser.connect(audioCtx.destination);
      startInstrumentMeter();
    }
  } else {
    try { audioMeterMix.disconnect(); } catch { }
    audioMeterMix.connect(audioCtx.destination);
  }
}

function startInstrumentMeter() {
  if (!instrumentMeterEnabled || !instrumentAnalyser || !instrumentVizCtx || !instrumentVizCanvas) return;
  if (instrumentVizAnimation) return;
  const canvasCtx = instrumentVizCtx;
  const canvas = instrumentVizCanvas;
  const bufferLength = instrumentAnalyser.fftSize;
  const dataArray = new Uint8Array(bufferLength);
  const width = canvas.width;
  const height = canvas.height;
  const minDb = -54;
  const gateDb = -20;
  instrumentVizPeakDb = -Infinity;
  instrumentVizPeakColor = '#2aa198';
  function draw() {
    instrumentAnalyser.getByteTimeDomainData(dataArray);
    let peak = 0;
    for (let i = 0; i < dataArray.length; i++) {
      const centered = (dataArray[i] - 128) / 128;
      const abs = Math.abs(centered);
      if (abs > peak) peak = abs;
    }
    const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
    const belowGate = !(Number.isFinite(db)) || db < gateDb;
    const gatedDb = belowGate ? gateDb : db;
    const clampedDb = Math.max(minDb, Math.min(0, gatedDb));
    const norm = (clampedDb - minDb) / Math.abs(minDb);
    const level = norm * height;

    let meterColor = '#2aa198';
    if (db > -6) {
      meterColor = '#e44b4b';
    } else if (db > -18) {
      meterColor = '#e3c14a';
    }

    if (!belowGate && db > instrumentVizPeakDb) {
      instrumentVizPeakDb = db;
      instrumentVizPeakColor = meterColor;
    }

    canvasCtx.clearRect(0, 0, width, height);
    canvasCtx.fillStyle = meterColor;
    canvasCtx.fillRect(0, height - level, width, level);

    if (Number.isFinite(instrumentVizPeakDb)) {
      const peakClamped = Math.max(minDb, Math.min(0, instrumentVizPeakDb));
      const peakNorm = (peakClamped - minDb) / Math.abs(minDb);
      const peakY = height - (peakNorm * height);
      canvasCtx.fillStyle = instrumentVizPeakColor;
      canvasCtx.fillRect(0, Math.max(0, peakY - 1), width, 2);
    }

    if (instrumentVizDb) {
      instrumentVizDb.textContent = belowGate ? 'dB: < -20' : `dB: ${db.toFixed(1)}`;
    }
    instrumentVizAnimation = requestAnimationFrame(draw);
  }
  draw();
}

function logInstrumentMeterSnapshot() {
  if (!instrumentAnalyser) {
    console.warn('[InstrumentMeter] analyser not ready');
    return;
  }
  const data = new Uint8Array(instrumentAnalyser.fftSize);
  instrumentAnalyser.getByteTimeDomainData(data);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < data.length; i++) {
    const centered = (data[i] - 128) / 128;
    const abs = Math.abs(centered);
    if (abs > peak) peak = abs;
    sumSq += centered * centered;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, data.length));
  const peakDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  const rmsDb = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  console.log('[InstrumentMeter] snapshot', {
    peakDb: Number.isFinite(peakDb) ? peakDb.toFixed(1) : '-inf',
    rmsDb: Number.isFinite(rmsDb) ? rmsDb.toFixed(1) : '-inf'
  });
}

function setupInstrumentLevelUi() {
  instrumentVizCanvas = document.getElementById('instrumentVisualizer');
  instrumentVizDb = document.getElementById('instrumentVizDb');
  instrumentSiteVolumeSlider = document.getElementById('instrumentSiteVolume');
  instrumentSiteVolumeReadout = document.getElementById('instrumentSiteVolumeReadout');
  instrumentMasterSlider = document.getElementById('instrumentMasterGain');
  instrumentMasterReadout = document.getElementById('instrumentMasterGainReadout');
  instrumentCategorySelect = document.getElementById('instrumentCategorySelect');
  instrumentCategorySlider = document.getElementById('instrumentCategoryGain');
  instrumentCategoryReadout = document.getElementById('instrumentCategoryGainReadout');
  instrumentEffectiveReadout = document.getElementById('instrumentEffectiveReadout');
  instrumentAutoLevelBtn = document.getElementById('instrumentAutoLevelBtn');
  instrumentAutoGainReadout = document.getElementById('instrumentAutoGainReadout');

  if (instrumentCategorySelect) {
    instrumentCategorySelect.innerHTML = '';
    Object.keys(INSTRUMENT_MIX.categories).forEach((key) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = key;
      instrumentCategorySelect.appendChild(opt);
    });
  }

  if (instrumentSiteVolumeSlider) {
    const settings = getStoredAudioSettings();
    const vol = settings.muted ? 0 : settings.volume;
    instrumentSiteVolumeSlider.value = String(Math.round(vol * 100));
    instrumentSiteVolumeSlider.addEventListener('input', (e) => {
      const next = clamp01(Number(e.target.value || 0) / 100);
      requestMusicSiteAudio(next, next <= 0.001, () => instrumentSiteVolumeSlider?.value === String(Math.round(next * 100)));
    });
  }

  if (instrumentMasterSlider) {
    instrumentMasterSlider.value = String(INSTRUMENT_MIX.master);
    instrumentMasterSlider.addEventListener('input', (e) => {
      const next = clampRange(Number(e.target.value || 0), INSTRUMENT_MASTER_RANGE.min, INSTRUMENT_MASTER_RANGE.max);
      INSTRUMENT_MIX.master = next;
      try { localStorage.setItem(INSTRUMENT_MASTER_STORAGE_KEY, String(next)); } catch { }
      ensureAudio();
      applyInstrumentMix();
    });
  }

  if (instrumentCategorySelect) {
    const initialCategory = getSelectedInstrumentCategoryId();
    instrumentCategorySelect.value = initialCategory;
    instrumentCategorySelect.addEventListener('change', () => {
      if (instrumentCategorySlider) {
        const cat = getSelectedInstrumentCategoryId();
        instrumentCategorySlider.value = String(INSTRUMENT_MIX.categories[cat] ?? 1);
      }
      updateInstrumentMixReadouts();
    });
  }

  if (instrumentCategorySlider) {
    const cat = getSelectedInstrumentCategoryId();
    instrumentCategorySlider.value = String(INSTRUMENT_MIX.categories[cat] ?? 1);
    instrumentCategorySlider.addEventListener('input', (e) => {
      const categoryId = getSelectedInstrumentCategoryId();
      const next = clampRange(Number(e.target.value || 0), INSTRUMENT_CATEGORY_RANGE.min, INSTRUMENT_CATEGORY_RANGE.max);
      INSTRUMENT_MIX.categories[categoryId] = next;
      try { localStorage.setItem(INSTRUMENT_CATEGORY_STORAGE_PREFIX + categoryId, String(next)); } catch { }
      ensureAudio();
      applyInstrumentMix();
    });
  }

  updateInstrumentMixReadouts();

  if (instrumentVizCanvas) {
    instrumentVizCtx = instrumentVizCanvas.getContext('2d');
    instrumentMeterEnabled = true;
    ensureAudioMeterChain();
  }

  if (instrumentAutoLevelBtn) {
    instrumentAutoLevelBtn.addEventListener('click', () => {
      if (instrumentAutoLevelInProgress) return;
      autoLevelSelectedInstruments();
    });
  }
}

function getCalibrationMidiForConfigAndSide(config, side) {
  if (!config) return null;
  if (config.isDrums && config.drumMap) {
    const drumKeys = Object.keys(config.drumMap).map(Number).filter(n => Number.isFinite(n));
    if (drumKeys.length) return drumKeys.sort((a, b) => a - b)[0];
  }
  if (config.isFxKeyZone && config.keyZoneMap) {
    const fxKeys = Object.keys(config.keyZoneMap).map(Number).filter(n => Number.isFinite(n));
    if (fxKeys.length) return fxKeys.sort((a, b) => a - b)[0];
  }
  const minNote = Number.isFinite(config.minNote) ? config.minNote : 21;
  const maxNote = Number.isFinite(config.maxNote) ? config.maxNote : 108;
  const candidates = keymapEntriesSorted
    .map(entry => Number(entry.note))
    .filter(note => Number.isFinite(note) && note >= minNote && note <= maxNote);
  if (!candidates.length) return clampRange(60, minNote, maxNote);
  if (dualInstrumentMode && side) {
    const filtered = candidates.filter(note => getOwnerSideForMidiNote(note) === side);
    if (filtered.length) {
      return filtered[Math.floor(filtered.length / 2)];
    }
  }
  return candidates[Math.floor(candidates.length / 2)];
}

function measurePeakDb(durationMs) {
  return new Promise((resolve) => {
    if (!instrumentAnalyser) {
      resolve(null);
      return;
    }
    const start = performance.now();
    let peak = 0;
    const data = new Uint8Array(instrumentAnalyser.fftSize);
    const tick = () => {
      instrumentAnalyser.getByteTimeDomainData(data);
      for (let i = 0; i < data.length; i++) {
        const centered = (data[i] - 128) / 128;
        const abs = Math.abs(centered);
        if (abs > peak) peak = abs;
      }
      if (performance.now() - start < durationMs) {
        requestAnimationFrame(tick);
      } else {
        const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
        resolve(db);
      }
    };
    tick();
  });
}

async function autoLevelInstrumentForSide(side) {
  const config = getInstrumentConfigForSide(side);
  if (!config) {
    console.warn('[AutoLevel] missing instrument config', { side });
    return null;
  }
  const note = getCalibrationMidiForConfigAndSide(config, side);
  if (!Number.isFinite(note)) {
    console.warn('[AutoLevel] no calibration note', { side, id: config.id });
    return null;
  }
  if (audioPlaying || (topPadVideo && topPadVideo.mode === 'playing')) {
    console.warn('[AutoLevel] stop track playback before calibrating');
    return null;
  }
  if (!instrumentPlayer && !(instrumentPlayersBySide[side] && instrumentPlayersBySide[side].player)) {
    console.warn('[AutoLevel] instrument not loaded', { side, id: config.id });
    return null;
  }
  const previousAuto = getInstrumentAutoGain(config);
  const label = config.label || config.id || side;
  console.log('[AutoLevel] start', { side, label, note, previousAuto });
  try { NoteEngine.noteOn(note); } catch { }
  const measuredPromise = measurePeakDb(INSTRUMENT_AUTO_LEVEL_WINDOW_MS);
  const holdMs = Math.max(INSTRUMENT_AUTO_LEVEL_WINDOW_MS, INSTRUMENT_AUTO_LEVEL_HOLD_MS);
  await new Promise(resolve => setTimeout(resolve, holdMs));
  try { NoteEngine.noteOff(note); } catch { }
  const measuredDb = await measuredPromise;
  if (!Number.isFinite(measuredDb)) {
    console.warn('[AutoLevel] no audio detected', { side, label });
    return null;
  }
  const deltaDb = INSTRUMENT_AUTO_LEVEL_TARGET_DB - measuredDb;
  const factor = Math.pow(10, deltaDb / 20);
  const nextAuto = clampRange(previousAuto * factor, INSTRUMENT_AUTO_GAIN_RANGE.min, INSTRUMENT_AUTO_GAIN_RANGE.max);
  setInstrumentAutoGain(config.id, nextAuto);
  console.log('[AutoLevel] set', { side, label, measuredDb: measuredDb.toFixed(2), targetDb: INSTRUMENT_AUTO_LEVEL_TARGET_DB, nextAuto });
  return { id: config.id, label, measuredDb, nextAuto };
}

async function autoLevelSelectedInstruments() {
  if (instrumentAutoLevelInProgress) return;
  instrumentAutoLevelInProgress = true;
  if (instrumentAutoLevelBtn) instrumentAutoLevelBtn.disabled = true;
  ensureAudio();
  ensureAudioMeterChain();
  let results = [];
  try {
    if (dualInstrumentMode) {
      const leftResult = await autoLevelInstrumentForSide('left');
      if (leftResult) results.push(leftResult);
      const rightResult = await autoLevelInstrumentForSide('right');
      if (rightResult) results.push(rightResult);
    } else {
      const singleResult = await autoLevelInstrumentForSide(SINGLE_INSTRUMENT_SIDE);
      if (singleResult) results.push(singleResult);
    }
  } finally {
    instrumentAutoLevelInProgress = false;
    if (instrumentAutoLevelBtn) instrumentAutoLevelBtn.disabled = false;
    updateInstrumentMixReadouts();
  }
  if (results.length) {
    const summary = results.map(r => `${r.label}:${r.measuredDb.toFixed(1)}dB -> auto ${r.nextAuto.toFixed(2)}`).join(' | ');
    console.log('[AutoLevel] done', summary);
  }
}

function clampSyncOffset(ms) {
  if (!Number.isFinite(ms)) return 0;
  const stepped = Math.round(ms / SYNC_OFFSET_STEP) * SYNC_OFFSET_STEP;
  return Math.max(SYNC_OFFSET_MIN, Math.min(SYNC_OFFSET_MAX, stepped));
}

function normalizeSyncOffset(ms) {
  const clamped = clampSyncOffset(ms);
  return clamped;
}

function setTopPadSyncOffsetFromPx(px, rect) {
  if (!rect || !rect.w) return;
  const ratio = Math.max(0, Math.min(1, (px - rect.x) / rect.w));
  const raw = -MUSIC_SYNC_SLIDER_RANGE + ratio * (MUSIC_SYNC_SLIDER_RANGE * 2);
  const next = normalizeSyncOffset(raw);
  if (trackVideo.active) { setTrackMidiSyncOffsetMs(next); return; }
  if (next === getSyncOffsetMs()) return;
  setSyncOffsetMs(next);
}

function getTrackMidiSyncOffsetMs() {
  try {
    const offsets = JSON.parse(getSharedSettings().get().music.midiSyncOffsets);
    const savedOffset = offsets[currentTrackKey] ?? (currentTrackKey === 'snow-thanks' ? offsets.woods : undefined) ?? 0;
    return normalizeSyncOffset(savedOffset);
  } catch { return 0; }
}

function setTrackMidiSyncOffsetMs(value) {
  const next = normalizeSyncOffset(value);
  if (next === getTrackMidiSyncOffsetMs()) return;
  let offsets = {};
  try { offsets = JSON.parse(getSharedSettings().get().music.midiSyncOffsets); } catch { }
  if (currentTrackKey === 'snow-thanks') delete offsets.woods;
  getSharedSettings().patch({ music: { midiSyncOffsets: JSON.stringify({ ...offsets, [currentTrackKey]: next }) } });
}

function applyTrackMidiSync() {
  if (audioCtx && midiLoaded && (playingMIDI || audioPlaying || playbackPaused)) {
    const elapsedMs = getMidiElapsedMsForAudioPos(getPlaybackPositionSec());
    // Rebase MIDI only. The current audio source and video position stay intact.
    const anchor = audioPlaying ? Math.max(audioCtx.currentTime, audioStartCtxTime) : audioCtx.currentTime;
    midiStartCtxTime = anchor - elapsedMs / 1000;
    transportStartAudioTime = midiStartCtxTime;
    suppressedNoteOffEvents.clear();
    suppressNoteEventsUntilMs = 0;
    midiIndex = rebuildNoteStateAtElapsed(elapsedMs);
    rebuildFallingNotesAtElapsed(elapsedMs / 1000 - midiFirstNoteMs / 1000);
    if (playbackPaused) {
      pausedMidiElapsedMs = elapsedMs;
      pausedTransportSec = elapsedMs / 1000;
    }
  }
  renderTopPadGrid();
}

function onMusicSyncOffsetChanged() {
  if (musicPageDisposed) return;
  // This is video/audio calibration. It must not move the MIDI performance.
  if (playbackPaused) syncTrackVideoToPlayback(false);
  else updateTrackVideoSync();
  renderTopPadGrid();
}

function setTopPadSiteVolumeFromPx(px, rect) {
  if (!rect || !rect.w) return;
  const volume = Math.round(Math.max(0, Math.min(1, (px - rect.x) / rect.w)) * 100) / 100;
  const settings = getStoredAudioSettings();
  if (settings.volume === volume && settings.muted === (volume <= 0.001)) return;
  requestMusicSiteAudio(volume, volume <= 0.001);
}
function isTopPadSliderHit(px, py, rect) {
  if (!rect) return false;
  const pad = Math.max(12, rect.h);
  return px >= rect.x - pad && px <= rect.x + rect.w + pad && py >= rect.y - pad && py <= rect.y + rect.h + pad;
}



function stopTopPadPreview() {
  if (topPadVideo.previewTimer) { clearTimeout(topPadVideo.previewTimer); topPadVideo.previewTimer = null; }
  if (topPadVideo.mode === 'preview') {
    topPadVideo.lqVideo.loop = false;
    try { topPadVideo.lqVideo.pause(); } catch { }
    topPadVideo.mode = 'idle';
    renderTopPadGrid();
  }
}

function startTopPadZoom(to, poiMotion = null) {
  if (!to || !topPadMesh) return;
  const durationMs = poiMotion ? poiMotion.duration(TOPPAD_ZOOM_MS) : TOPPAD_ZOOM_MS;
  if (prefersReducedMotion() || durationMs <= 0) {
    topPadVideo.zoom = null;
    cam.position.copy(to.position);
    controls.target.copy(to.target);
    if (to.up) cam.up.copy(to.up);
    controls.update();
    to.onComplete?.();
    return;
  }
  const now = performance.now();
  const fromPos = cam.position.clone();
  const fromTarget = controls.target.clone();
  const fromUp = cam.up.clone();
  topPadVideo.zoom = {
    startMs: now,
    durationMs,
    fromPos,
    fromTarget,
    fromUp,
    toPos: to.position.clone(),
    toTarget: to.target.clone(),
    toUp: to.up ? to.up.clone() : fromUp.clone(),
    onComplete: to.onComplete || null
  };
  const zoom = topPadVideo.zoom;
  // Let OrbitControls receive the pointerup that triggered focus first.
  queueMicrotask(() => { if (topPadVideo.zoom === zoom) controls.enabled = false; });
}

function holdTopPadOrbitDamping() {
  const damping = controls.enableDamping;
  const visiblePos = cam.position.clone();
  const visibleTarget = controls.target.clone();
  controls.enableDamping = false;
  controls.update();
  cam.position.copy(visiblePos);
  controls.target.copy(visibleTarget);
  controls.update();
  return damping;
}

function relaxTopPadVideoZoomLimits() {
  if (!controls) return;
  if (!topPadVideo.orbitLimitsRestore) {
    topPadVideo.orbitLimitsRestore = {
      minDistance: controls.minDistance,
      maxDistance: controls.maxDistance
    };
  }
  controls.minDistance = 0.001;
  controls.maxDistance = Infinity;
}

function restoreTopPadVideoZoomLimits() {
  if (!controls || !topPadVideo.orbitLimitsRestore) return;
  controls.minDistance = topPadVideo.orbitLimitsRestore.minDistance;
  controls.maxDistance = topPadVideo.orbitLimitsRestore.maxDistance;
  topPadVideo.orbitLimitsRestore = null;
}

function setTabletStandVideoFocusAngle() {
  // The GLB's tablet stand is part of the lower piano assembly. Rotating it
  // for video focus bends the lower display out of shape, so focus is camera
  // only; the physical instrument is never mutated here.
}

function updateTopPadZoom() {
  if (!topPadVideo.zoom) return;
  const z = topPadVideo.zoom;
  const t = prefersReducedMotion() ? 1 : Math.max(0, Math.min(1, (performance.now() - z.startMs) / Math.max(1, z.durationMs)));
  cam.position.lerpVectors(z.fromPos, z.toPos, t);
  controls.target.lerpVectors(z.fromTarget, z.toTarget, t);
  cam.up.lerpVectors(z.fromUp, z.toUp, t).normalize();
  controls.update();
  if (t >= 1) {
    const cb = z.onComplete;
    topPadVideo.zoom = null;
    if (typeof cb === 'function') cb();
  }
}

function topPadWorldPointAtCanvasPixel(px, py) {
  const geometry = topPadMesh?.geometry;
  const uv = geometry?.attributes?.uv;
  const position = geometry?.attributes?.position;
  if (!uv || !position || !topPadCanvas) return null;
  let u = px / topPadCanvas.width;
  let v = py / topPadCanvas.height;
  if (topPadUvRemap.mirrorU) u = 1 - u;
  if (topPadUvRemap.mirrorV) v = 1 - v;
  if (topPadUvRemap.swap) [u, v] = [v, u];
  u = (u - topPadUvRemap.offsetU) / topPadUvRemap.repeatU;
  v = (v - topPadUvRemap.offsetV) / topPadUvRemap.repeatV;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const indices = geometry.index;
  const count = indices ? indices.count : position.count;
  let nearest = null;
  let nearestDistance = Infinity;
  for (let i = 0; i + 2 < count; i += 3) {
    const ia = indices ? indices.getX(i) : i;
    const ib = indices ? indices.getX(i + 1) : i + 1;
    const ic = indices ? indices.getX(i + 2) : i + 2;
    const ax = uv.getX(ia), ay = uv.getY(ia);
    const bx = uv.getX(ib), by = uv.getY(ib);
    const cx = uv.getX(ic), cy = uv.getY(ic);
    const abx = bx - ax, aby = by - ay, acx = cx - ax, acy = cy - ay;
    const det = abx * acy - aby * acx;
    if (Math.abs(det) < 1e-8) continue;
    const bu = ((u - ax) * acy - (v - ay) * acx) / det;
    const cu = (abx * (v - ay) - aby * (u - ax)) / det;
    const au = 1 - bu - cu;
    if (au < -0.001 || bu < -0.001 || cu < -0.001) continue;
    const point = new THREE.Vector3(
      position.getX(ia) * au + position.getX(ib) * bu + position.getX(ic) * cu,
      position.getY(ia) * au + position.getY(ib) * bu + position.getY(ic) * cu,
      position.getZ(ia) * au + position.getZ(ib) * bu + position.getZ(ic) * cu
    ).applyMatrix4(topPadMesh.matrixWorld);
    const distance = point.distanceToSquared(cam.position);
    if (distance < nearestDistance) { nearest = point; nearestDistance = distance; }
  }
  return nearest;
}

function musicVideoLayoutProgress(now = performance.now()) {
  const target = topPadVideo.mode === 'playing' || topPadVideo.mode === 'zooming'
    || (trackVideo.active && !!trackVideo.hqVideo)
    || (!musicWelcome && !!currentTrackKey) ? 1 : 0;
  if (target !== musicVideoLayoutTransition.to) {
    const from = sampleInstrumentSlide(musicVideoLayoutTransition, now);
    musicVideoLayoutTransition = { from, to: target, start: now, duration: prefersReducedMotion() ? 0 : 420 };
  }
  return sampleScreenTransition(musicVideoLayoutTransition, now);
}
function getTopPadPlayerRect(width, height) {
  return layoutMusicVideoZones(width, height, musicVideoLayoutProgress()).video;
}

function computeTopPadZoomTarget() {
  if (!topPadMesh) return null;
  setTabletStandVideoFocusAngle();
  topPadMesh.updateWorldMatrix(true, false);
  if (topPadMesh.geometry && !topPadMesh.geometry.boundingBox) topPadMesh.geometry.computeBoundingBox();
  const localBox = topPadMesh.geometry && topPadMesh.geometry.boundingBox
    ? topPadMesh.geometry.boundingBox
    : null;
  const worldBox = new THREE.Box3().setFromObject(topPadMesh);
  const center = localBox
    ? localBox.getCenter(new THREE.Vector3()).applyMatrix4(topPadMesh.matrixWorld)
    : worldBox.getCenter(new THREE.Vector3());
  const localSize = localBox
    ? localBox.getSize(new THREE.Vector3())
    : worldBox.getSize(new THREE.Vector3());
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const worldScale = new THREE.Vector3(1, 1, 1);
  topPadMesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);
  const axes = [
    { axis: new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat).normalize(), length: Math.abs(localSize.x * worldScale.x) },
    { axis: new THREE.Vector3(0, 1, 0).applyQuaternion(worldQuat).normalize(), length: Math.abs(localSize.y * worldScale.y) },
    { axis: new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize(), length: Math.abs(localSize.z * worldScale.z) }
  ].sort((a, b) => a.length - b.length);
  const normal = axes[0].axis.clone();
  const toCurrentCamera = cam.position.clone().sub(center).normalize();
  if (normal.dot(toCurrentCamera) < 0) normal.multiplyScalar(-1);
  const up = axes.slice(1).sort((a, b) => Math.abs(b.axis.dot(new THREE.Vector3(0, 1, 0))) - Math.abs(a.axis.dot(new THREE.Vector3(0, 1, 0))))[0].axis.clone();
  if (up.dot(cam.up) < 0) up.multiplyScalar(-1);
  // Fit the whole central player column, including its controls. The taller
  // tablet has more chrome above/below the unchanged 16:9 video aperture.
  const videoRect = topPadCanvas
    ? { ...layoutMusicVideoZones(topPadCanvas.width, topPadCanvas.height, 1).video, y: 0, h: topPadCanvas.height }
    : null;
  if (videoRect && topPadCanvas) {
    const corners = [
      topPadWorldPointAtCanvasPixel(videoRect.x, videoRect.y),
      topPadWorldPointAtCanvasPixel(videoRect.x + videoRect.w, videoRect.y),
      topPadWorldPointAtCanvasPixel(videoRect.x, videoRect.y + videoRect.h),
      topPadWorldPointAtCanvasPixel(videoRect.x + videoRect.w, videoRect.y + videoRect.h)
    ];
    if (corners.every(Boolean)) {
      const [topLeft, topRight, bottomLeft] = corners;
      const videoCenter = corners.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(0.25);
      const right = topRight.clone().sub(topLeft).normalize();
      const videoUp = topLeft.clone().sub(bottomLeft).normalize();
      const videoNormal = right.clone().cross(videoUp).normalize();
      if (videoNormal.dot(cam.position.clone().sub(videoCenter)) < 0) videoNormal.multiplyScalar(-1);
      // Parent transforms can shear the tablet. Fit the corners in the
      // orthogonal camera frame so the controls stay inside the viewport.
      const cameraRight = videoUp.clone().cross(videoNormal).normalize();
      const tanHalfY = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
      const tanHalfX = tanHalfY * Math.max(0.1, cam.aspect);
      const distance = Math.max(...corners.map(point => {
        const delta = point.clone().sub(videoCenter);
        return delta.dot(videoNormal) + 1.24 * Math.max(
          Math.abs(delta.dot(cameraRight)) / tanHalfX,
          Math.abs(delta.dot(videoUp)) / tanHalfY
        );
      }));
      return { position: videoCenter.clone().addScaledVector(videoNormal, distance), target: videoCenter, up: videoUp };
    }
  }
  const rightAxis = new THREE.Vector3().crossVectors(up, normal).normalize();
  const cameraUp = new THREE.Vector3().crossVectors(normal, rightAxis).normalize();
  const tanHalfY = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
  const tanHalfX = tanHalfY * Math.max(0.1, cam.aspect);
  let dist = 0;
  if (localBox) {
    const min = localBox.min;
    const max = localBox.max;
    const corners = [
      new THREE.Vector3(min.x, min.y, min.z), new THREE.Vector3(max.x, min.y, min.z),
      new THREE.Vector3(min.x, max.y, min.z), new THREE.Vector3(max.x, max.y, min.z),
      new THREE.Vector3(min.x, min.y, max.z), new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(min.x, max.y, max.z), new THREE.Vector3(max.x, max.y, max.z)
    ];
    corners.forEach(corner => {
      corner.applyMatrix4(topPadMesh.matrixWorld).sub(center);
      dist = Math.max(dist, corner.dot(normal) + 1.10 * Math.max(
        Math.abs(corner.dot(cameraUp)) / tanHalfY,
        Math.abs(corner.dot(rightAxis)) / tanHalfX
      ));
    });
  } else {
    dist = 1.10 * Math.max(axes[2].length / (2 * tanHalfX), axes[1].length / (2 * tanHalfY));
  }
  const pos = center.clone().add(normal.multiplyScalar(Math.max(dist, 0.001)));
  return { position: pos, target: center, up };
}

function bindSharedMouseControls() {
  try { renderer?.domElement?.__musicSharedMouse?.dispose?.(); } catch { }
  renderer.domElement.__musicSharedMouse = installStandardGlbMouseControls({
    controls,
    domElement: renderer.domElement,
    canInteract: () => !!(controls && controls.enabled && !topPadVideo.focused && topPadVideo.mode !== 'zooming')
  });
}

function launchSunilVideo(poiMotion = null) {
  pendingTrackAutoplay = null;
  // The track may still be loading, so the normal stop routine alone cannot
  // clear every selected-track state before the dedicated video starts.
  if (audioCtx && audioReady && midiLoaded) {
    stopPlayback();
  } else {
    disposeAudioSource('Sunil video selection');
    audioPlaying = false;
    playingMIDI = false;
    playbackPaused = false;
    savedAudioPosSec = 0;
    stopTrackVideoPlayback();
  }
  startTopPadVideoPlayback(poiMotion);
}

function startTopPadVideoPlayback(poiMotion = null) {
  stopTopPadPreview();
  if (topPadVideo.mode === 'playing' || topPadVideo.mode === 'zooming') return;
  sunilLaunchFocus = document.activeElement && document.activeElement !== document.body && document.activeElement !== document.documentElement
    ? document.activeElement : null;
  renderer.domElement.__musicSharedMouse?.cancelReset?.();
  topPadVideo.poiMotion = poiMotion;
  topPadVideo.cameraRestore = null;
  topPadVideo.mode = 'playing';
  topPadVideo.focused = false;
  setMusicPlaybackKeyboardFocus(true);
  const generation = topPadVideo.playbackGeneration = (topPadVideo.playbackGeneration || 0) + 1;
  lastMusicVideoControlsActivityTs = performance.now();
  updateMusicVideoPresentation();
  try { topPadVideo.audio.pause(); } catch { }
  try { topPadVideo.hqVideo.pause(); } catch { }
  try { topPadVideo.audio.currentTime = 0; } catch { }
  try { topPadVideo.hqVideo.currentTime = 0; } catch { }
  try { topPadVideo.hqVideo.load(); } catch { }
  try {
    topPadVideo.hqVideo.addEventListener('loadeddata', () => { renderTopPadGrid(); }, { once: true });
    topPadVideo.hqVideo.addEventListener('seeked', () => { renderTopPadGrid(); }, { once: true });
  } catch { }
  renderTopPadGrid();
  topPadVideo.syncState = { driftEma: 0, lastAdjustTs: 0, lastHardTs: 0, rateAdjusted: false };
  applyStoredAudioSettings(topPadVideo.audio);
  applyStoredPitchModeToMusicVideoSurfaces();
  const startAtFirstFrame = () => {
    if (topPadVideo.mode !== 'playing' || generation !== topPadVideo.playbackGeneration || musicPageDisposed || musicPageSuspended) return;
    try { topPadVideo.hqVideo.currentTime = 0; } catch { }
    topPadVideo.hqVideo.onended = () => { stopTopPadVideoPlayback(); };
    const syncMs = Number.isFinite(getSyncOffsetMs()) ? getSyncOffsetMs() : 0;
    const targetTime = Math.max(0, -syncMs / 1000);
    try { topPadVideo.audio.currentTime = targetTime; } catch { }
    // Start inline once the first picture is decoded. Camera focus is explicit.
    try { topPadVideo.hqVideo.play().catch(() => { }); } catch { }
    try { topPadVideo.audio.play().catch(() => { }); } catch { }
    renderTopPadGrid();
  };
  if (topPadVideo.hqVideo.readyState >= 2) startAtFirstFrame();
  else topPadVideo.hqVideo.addEventListener('canplay', startAtFirstFrame, { once: true });
}

function restoreTopPadFocusControls(restore) {
  restoreTopPadVideoZoomLimits();
  controls.enableDamping = restore.enableDamping;
  controls.enabled = restore.enabled;
  controls.enableRotate = restore.enableRotate;
  controls.enableZoom = restore.enableZoom;
  controls.enablePan = restore.enablePan;
  controls.update();
}

function leaveTopPadVideoFocus({ immediate = false } = {}) {
  const restore = topPadVideo.cameraRestore;
  if (!restore) return false;
  const backHadFocus = document.activeElement === sunilBackButton;
  const poiMotion = topPadVideo.poiMotion;
  topPadVideo.focused = false;
  updateMusicVideoPresentation();
  if (immediate) {
    topPadVideo.zoom = null;
    cam.position.copy(restore.pos);
    controls.target.copy(restore.target);
    cam.up.copy(restore.up);
    restoreTopPadFocusControls(restore);
    topPadVideo.poiMotion = null;
  } else {
    startTopPadZoom({
      position: restore.pos,
      target: restore.target,
      up: restore.up,
      onComplete: () => { restoreTopPadFocusControls(restore); topPadVideo.poiMotion = null; }
    }, poiMotion);
  }
  renderTopPadGrid();
  if (backHadFocus && !musicPageDisposed && !musicPageSuspended) {
    const launcher = sunilLaunchFocus?.isConnected && sunilLaunchFocus.getClientRects().length > 0
      ? sunilLaunchFocus : null;
    const destination = launcher || canvas;
    if (destination === canvas && !canvas.hasAttribute('tabindex')) {
      canvas.tabIndex = -1;
      sunilCanvasTabIndexAdded = true;
    }
    destination.focus?.({ preventScroll: true });
  }
  return true;
}

function returnFromSunilFocus() {
  if ((!topPadVideo.focused && !(topPadVideo.zoom && topPadVideo.cameraRestore)) || visibleMusicModal()) return;
  if (topPadVideo.mode === 'zooming') stopTopPadVideoPlayback({ immediateRestore: true });
  else leaveTopPadVideoFocus({ immediate: true });
}

function stopTopPadVideoPlayback({ immediateRestore = false } = {}) {
  topPadVideo.playbackGeneration = (topPadVideo.playbackGeneration || 0) + 1;
  ++musicAudioRequestGeneration;
  disposeMusicVideoControls(topPadVideo);
  if (topPadVideo.mode === 'idle') {
    if (immediateRestore && topPadVideo.zoom) leaveTopPadVideoFocus({ immediate: true });
    return;
  }
  try { topPadVideo.hqVideo.pause(); } catch { }
  try { topPadVideo.audio.pause(); } catch { }
  topPadVideo.mode = 'idle';
  topPadVideo.keyboardFocused = false;
  leaveTopPadVideoFocus({ immediate: immediateRestore });
  renderTopPadGrid();
}
// Manual overrides for UV orientation if needed.
const TOPPAD_FORCE_SWAP = false;
const TOPPAD_FORCE_MIRROR_V = true;
const TOPPAD_UV_OVERRIDE = { umin: 0.004085332155227661, umax: 1.0, vmin: 0.3804967403411865, vmax: 0.6195032596588135 };
let topPadSurfaceAspect = 1;
let topPadUvRemap = { repeatU: 1, repeatV: 1, offsetU: 0, offsetV: 0, swap: false, mirrorU: false, mirrorV: false };
let topPadUvDebugLogged = false;
let topPadLastDrawMs = 0;
let lastMusicVideoControlsActivityTs = performance.now();
const TOPPAD_MAX_FPS = 24;
// Backboard redraw throttle / dirty flag to avoid per-frame canvas uploads
let backboardDirty = true;
let lastBackboardDrawMs = 0;
const BACKBOARD_MAX_FPS = 20; // throttle canvas uploads to ~20 FPS
function requestBackboardRedraw() { backboardDirty = true; }
// The backboard redraws every frame during playback, so a draw bug would otherwise fire
// 60 times a second. Log the first failure in full, then at most one summary every 5 s.
const backboardDrawErrorLog = { lastLogMs: -Infinity, suppressed: 0 };
function reportBackboardDrawError(error) {
  const nowMs = performance.now();
  if (nowMs - backboardDrawErrorLog.lastLogMs < 5000) {
    backboardDrawErrorLog.suppressed += 1;
    return;
  }
  const repeats = backboardDrawErrorLog.suppressed;
  console.error(`[Backboard] screen draw failed${repeats ? ` (${repeats} more failures since the last report)` : ''}`, error);
  backboardDrawErrorLog.lastLogMs = nowMs;
  backboardDrawErrorLog.suppressed = 0;
}
// Surface aspect (world w/h) used to pre-compensate canvas drawing so
// circles/text look visually correct when mapped to the mesh UVs.
let backboardUvDebugLogged = false;
// logical CSS-pixel drawing size for the backboard canvas (set once at creation)
let backboardCssW = 2048;
let backboardCssH = 512;
const BACKBOARD_BASE_HEIGHT = 512;
const TOPPAD_GRID_COLS = 12;
const TOPPAD_GRID_ROWS = 12;
let showBackboardGridLabels = false;
let showPanelHitRects = false;
let qwertyZoneHover = { divider: 0, left: 0, right: 0 };
let qwertyZoneHoverLastMs = 0;
const TOPPAD_SPEED_OPTIONS = [0.75, 0.85, 1, 1.2, 1.6, 2];
let suppressNoteEventsUntilMs = 0;
// Instrument picker overlay targeting the backboard
let instrumentPickerEl = null;
let lastInstrumentPickerRect = { x: 0, y: 0, w: 0, h: 0 };
let screenPlane = null;


function toggleTopPadVideoFocus() {
  const now = performance.now();
  if (topPadVideo.mode !== 'playing' || topPadVideo.zoom || (now - lastTopPadFocusToggleMs) < TOPPAD_FOCUS_COOLDOWN_MS) return;
  lastTopPadFocusToggleMs = now;
  if (topPadVideo.focused) {
    if (!leaveTopPadVideoFocus()) return;
  } else {
    renderer.domElement.__musicSharedMouse?.cancelReset?.();
    const enableDamping = holdTopPadOrbitDamping();
    const target = computeTopPadZoomTarget();
    if (!target) {
      controls.enableDamping = enableDamping;
      return;
    }
    relaxTopPadVideoZoomLimits();
    topPadVideo.cameraRestore = {
      pos: cam.position.clone(), target: controls.target.clone(), up: cam.up.clone(),
      enabled: controls.enabled, enableRotate: controls.enableRotate,
      enableZoom: controls.enableZoom, enablePan: controls.enablePan, enableDamping
    };
    topPadVideo.focused = true;
    startTopPadZoom({
      position: target.position,
      target: target.target,
      up: target.up,
      onComplete: () => applyStandardGlbMouseControlMode(controls, { enabled: false, allowRotate: false, allowZoom: false })
    });
  }
  updateMusicVideoPresentation();
  renderTopPadGrid();
}

let uvDebugMode = false; // draw UV test card
const DEBUG_INSTRUMENTS = (typeof window !== 'undefined' && typeof window.DEBUG_INSTRUMENTS !== 'undefined')
  ? !!window.DEBUG_INSTRUMENTS
  : true;
const DEBUG_BEEP_FALLBACK = (typeof window !== 'undefined' && typeof window.DEBUG_BEEP_FALLBACK !== 'undefined')
  ? !!window.DEBUG_BEEP_FALLBACK
  : true;


const SOUND_FONT_BASE = assetUrl('../soundfonts/musyngkite/');
const LOCAL_SOUNDFONT_BASES = {
  musyngkite: assetUrl('../soundfonts/musyngkite/'),
  fluidr3_gm: assetUrl('../soundfonts/fluidr3_gm/'),
  arachno: assetUrl('../soundfonts/arachno/'),
  wappydog: assetUrl('../soundfonts/wappydog/')
};

const SF2_HYPERSOUND_URL = assetUrl('../soundfonts/hypersound/hypersound.sf2');



const SALAMANDER_DRUMS_BASE = assetUrl('../soundfonts/salamander drums/');
const SALAMANDER_DRUM_FILES = [
  '36_C2_kick-1.wav',
  '37_C#2_kick-2.wav',
  '38_D2_snare2-1.wav',
  '39_D#2_snare2-2.wav',
  '40_E2_snare2-ghost-1.wav',
  '41_F2_snare2-ghost-10.wav',
  '42_F#2_snare2-ghost-2.wav',
  '43_G2_snare2-ghost-3.wav',
  '44_G#2_snare2-ghost-4.wav',
  '45_A2_snare2-ghost-5.wav',
  '46_A#2_snare2-ghost-6.wav',
  '47_B2_snare2-ghost-7.wav',
  '48_C3_snare2-ghost-8.wav',
  '49_C#3_snare2-ghost-9.wav',
  '50_D3_snare-1.wav',
  '51_D#3_snarestick.wav',
  '52_E3_snare-2.wav',
  '53_F3_snare-ghost-1.wav',
  '54_F#3_snare-ghost-10.wav',
  '55_G3_snare-ghost-2.wav',
  '56_G#3_snare-ghost-3.wav',
  '57_A3_snare-ghost-4.wav',
  '58_A#3_snare-ghost-5.wav',
  '59_B3_snare-ghost-6.wav',
  '60_C4_snare-ghost-7.wav',
  '61_C#4_snare-ghost-8.wav',
  '62_D4_snare-ghost-9.wav',
  '63_D#4_hihatclosed.wav',
  '64_E4_hihatfootstomp.wav',
  '65_F4_hihatfoot.wav',
  '66_F#4_hihatopen.wav',
  '67_G4_hihatsemiopen1.wav',
  '68_G#4_hihatsemiopen1-p.wav',
  '69_A4_hihatsemiopen2.wav',
  '70_A#4_hihatsemiopen3.wav',
  '71_B4_hihatsemiopen4.wav',
  '72_C5_hihatsemiopen5.wav',
  '73_C#5_hihatsemiopen6.wav',
  '74_D5_hihatsemiopen7.wav',
  '75_D#5_hitom.wav',
  '76_E5_lotom.wav',
  '77_F5_ride1bell.wav',
  '78_F#5_ride-1.wav',
  '79_G5_ride2bell.wav',
  '80_G#5_ride2crashchoke.wav',
  '81_A5_ride2crash.wav',
  '82_A#5_ride-2.wav',
  '83_B5_china1choke.wav',
  '84_C6_china-1.wav',
  '85_C#6_china2choke.wav',
  '86_D6_china-2.wav',
  '87_D#6_crash1choke.wav',
  '88_E6_crash-1.wav',
  '89_F6_crash2choke.wav',
  '90_F#6_crash-2.wav',
  '91_G6_crash-3.wav',
  '92_G#6_splash1.wav',
  '93_A6_cowbell.wav',
  '94_A#6_bellchime.wav'
];
const SALAMANDER_DRUMS_BY_MIDI = new Map();
const SALAMANDER_DRUMS_BY_NOTE = new Map();
const SALAMANDER_DRUM_MIDIS = [];
let SALAMANDER_DRUM_RANGE = { min: 36, max: 94 };

function midiToSharpNoteName(midiNum) {
  const n = Number(midiNum);
  if (!Number.isFinite(n)) return null;
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const octave = Math.floor(n / 12) - 1;
  const name = names[((n % 12) + 12) % 12];
  return `${name}${octave}`;
}

SALAMANDER_DRUM_FILES.forEach((file) => {
  const match = file.match(/^(\d+)_([^_]+)_/);
  if (!match) return;
  const midi = Number(match[1]);
  const note = match[2];
  if (Number.isFinite(midi)) {
    if (!SALAMANDER_DRUMS_BY_MIDI.has(midi)) SALAMANDER_DRUMS_BY_MIDI.set(midi, file);
    SALAMANDER_DRUM_MIDIS.push(midi);
  }
  if (note && !SALAMANDER_DRUMS_BY_NOTE.has(note)) SALAMANDER_DRUMS_BY_NOTE.set(note, file);
});
SALAMANDER_DRUM_MIDIS.sort((a, b) => a - b);
if (SALAMANDER_DRUM_MIDIS.length) {
  SALAMANDER_DRUM_RANGE = {
    min: SALAMANDER_DRUM_MIDIS[0],
    max: SALAMANDER_DRUM_MIDIS[SALAMANDER_DRUM_MIDIS.length - 1]
  };
}

function getNearestSalamanderDrumMidi(midi) {
  if (!SALAMANDER_DRUM_MIDIS.length || !Number.isFinite(midi)) return null;
  let best = SALAMANDER_DRUM_MIDIS[0];
  let bestDist = Math.abs(best - midi);
  for (let i = 1; i < SALAMANDER_DRUM_MIDIS.length; i++) {
    const candidate = SALAMANDER_DRUM_MIDIS[i];
    const dist = Math.abs(candidate - midi);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function getSalamanderDrumFileForMidi(midiNum) {
  const midi = Number(midiNum);
  if (!Number.isFinite(midi)) return null;
  if (SALAMANDER_DRUMS_BY_MIDI.has(midi)) return SALAMANDER_DRUMS_BY_MIDI.get(midi);
  const noteName = midiToSharpNoteName(midi);
  if (noteName && SALAMANDER_DRUMS_BY_NOTE.has(noteName)) return SALAMANDER_DRUMS_BY_NOTE.get(noteName);
  const nearest = getNearestSalamanderDrumMidi(midi);
  return nearest != null ? SALAMANDER_DRUMS_BY_MIDI.get(nearest) : null;
}

function getSalamanderDrumUrlForMidi(midiNum) {
  const file = getSalamanderDrumFileForMidi(midiNum);
  if (!file) return null;
  return `${SALAMANDER_DRUMS_BASE}${encodeURIComponent(file)}`;
}

const salamanderDrumBuffers = new Map();
const salamanderDrumPending = new Map();

async function loadSalamanderDrumBuffer(midiNum) {
  const midi = Number(midiNum);
  if (!Number.isFinite(midi)) return null;
  const cached = salamanderDrumBuffers.get(midi);
  if (cached) return cached;
  const pending = salamanderDrumPending.get(midi);
  if (pending) return pending;
  const url = getSalamanderDrumUrlForMidi(midi);
  if (!url) return null;
  const promise = (async () => {
    const data = await fetchAudioBuffer(url);
    ensureAudioContext();
    if (!audioCtx) return null;
    return audioCtx.decodeAudioData(data);
  })();
  salamanderDrumPending.set(midi, promise);
  return promise.then((buffer) => {
    if (buffer) salamanderDrumBuffers.set(midi, buffer);
    return buffer;
  }).catch((err) => {
    console.warn('[Drums] sample decode failed', { midi, url }, err);
    return null;
  }).finally(() => {
    salamanderDrumPending.delete(midi);
  });
}

function createSalamanderDrumPlayer() {
  const player = {
    play: function (midiNum, whenSec, opts) {
      ensureAudioContext();
      if (!audioCtx) return null;
      const midi = Number(midiNum);
      if (!Number.isFinite(midi)) return null;
      const dest = (opts && opts.gainNode) ? opts.gainNode : audioCtx.destination;
      const startAt = (typeof whenSec === 'number') ? whenSec : audioCtx.currentTime;
      const wrapper = { _src: null, _stopped: false };
      const startSource = (buffer) => {
        if (wrapper._stopped || !buffer) return;
        const src = audioCtx.createBufferSource();
        src.buffer = buffer;
        if (opts && opts.preGain) {
          if (!opts.preGain._connectedToDest) {
            try { opts.preGain.connect(dest); } catch { }
            opts.preGain._connectedToDest = true;
          }
          src.connect(opts.preGain);
        } else {
          src.connect(dest);
        }
        src.start(startAt);
        wrapper._src = src;
      };
      const cached = salamanderDrumBuffers.get(midi);
      if (cached) {
        startSource(cached);
      } else {
        loadSalamanderDrumBuffer(midi).then(startSource);
      }
      wrapper.stop = function (stopWhenSec) {
        wrapper._stopped = true;
        if (wrapper._src) {
          try { wrapper._src.stop(stopWhenSec || audioCtx.currentTime); } catch { }
        }
      };
      return wrapper;
    },
    getBufferForMidi: function (midiNum) {
      const midi = Number(midiNum);
      if (!Number.isFinite(midi)) return null;
      return salamanderDrumBuffers.get(midi) || null;
    },
    loadBufferForMidi: function (midiNum) {
      return loadSalamanderDrumBuffer(midiNum);
    }
  };
  player._isLocal = true;
  return player;
}

async function loadSalamanderDrumsForConfig(config) {
  instrumentPlayer = createSalamanderDrumPlayer();
  currentInstrumentName = config.label || 'Drums';
  currentInstrumentConfig = config;
  updateNoteEngineMode(config);
  updateDisabledKeysForConfig();
  if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
  if (DEBUG_INSTRUMENTS) {
    console.log('[Instrument] Salamander drums ready', { range: SALAMANDER_DRUM_RANGE });
  }
  return instrumentPlayer;
}
const SF2_LIB_CACHE_BUST = '2026-01-05-2';
const SF2_LIB_CANDIDATES = [
  {
    label: 'js-synthesizer-local',
    scripts: [
      '../assets/vendor/js-synthesizer/externals/libfluidsynth-2.4.6.js',
      '../assets/vendor/js-synthesizer/dist/js-synthesizer.js'
    ]
  },
  {
    label: 'js-synthesizer-local-min',
    scripts: [
      '../assets/vendor/js-synthesizer/externals/libfluidsynth-2.4.6.js',
      '../assets/vendor/js-synthesizer/dist/js-synthesizer.min.js'
    ]
  },
  {
    label: 'js-synthesizer-libsndfile',
    scripts: [
      '../assets/vendor/js-synthesizer/externals/libfluidsynth-2.4.6-with-libsndfile.js',
      '../assets/vendor/js-synthesizer/dist/js-synthesizer.js'
    ]
  },
  {
    label: 'js-synthesizer-libsndfile-min',
    scripts: [
      '../assets/vendor/js-synthesizer/externals/libfluidsynth-2.4.6-with-libsndfile.js',
      '../assets/vendor/js-synthesizer/dist/js-synthesizer.min.js'
    ]
  }
];
console.log('[SF2] loader revision', SF2_LIB_CACHE_BUST);
const SOUND_LIBRARY_READY = true;
let loggedSoundfontShape = false;
let loggedLocalSoundfontKeys = false;
function logSoundfontShape(label, api) {
  if (loggedSoundfontShape || !api) return;
  loggedSoundfontShape = true;
  try {
    const keys = Object.keys(api || {}).slice(0, 24);
    console.log('[Instrument] soundfont-player API', { label, type: typeof api, keys });
  } catch { /* ignore */ }
}
function getSoundfontAPI() {
  const candidates = [
    ['Soundfont', window.Soundfont],
    ['SoundFont', window.SoundFont],
    ['soundfont', window.soundfont],
    ['soundfontPlayer', window.soundfontPlayer],
    ['SoundfontPlayer', window.SoundfontPlayer]
  ];
  for (const [label, api] of candidates) {
    if (!api) continue;
    logSoundfontShape(label, api);
    if (typeof api.instrument === 'function') return { api, label };
  }
  return null;
}

function getLocalGrandPianoMap() {
  return (window.LOCAL_SOUNDFONTS && window.LOCAL_SOUNDFONTS.grandPiano) ? window.LOCAL_SOUNDFONTS.grandPiano : null;
}
function hasLocalGrandPianoMap() {
  const map = getLocalGrandPianoMap();
  return !!(map && Object.keys(map).length);
}

async function loadLocalSoundfontForConfig(config) {
  instrumentPlayer = null;
  currentInstrumentConfig = config;
  updateNoteEngineMode(config);
  const baseUrl = (config && config.localBase) ? String(config.localBase) : SOUND_FONT_BASE;
  const mappingUrl = `${baseUrl}${config.patch}-mp3.js`;
  const sampleUrl = `${baseUrl}${config.patch}-mp3/C4.mp3`;
  console.log('[Instrument] SOUND_FONT_BASE', SOUND_FONT_BASE);
  console.log('[Instrument] mappingUrl', mappingUrl);
  try {
    const res = await fetch(sampleUrl, { method: 'HEAD' });
    console.log('[Instrument] sample check', { url: sampleUrl, status: res.status });
  } catch (e) {
    console.warn('[Instrument] sample check failed', { url: sampleUrl }, e);
  }
  try {
    const map = await loadMusyngKiteSoundfont(mappingUrl, config.patch);
    const mapKeys = map ? Object.keys(map) : [];
    console.log('[Soundfont] map loaded', { ok: !!map, keys: mapKeys.slice(0, 10) });
    if (!map || !mapKeys.length) throw new Error('soundfont map missing');
    if (!window.LOCAL_SOUNDFONTS) window.LOCAL_SOUNDFONTS = {};
    window.LOCAL_SOUNDFONTS.grandPiano = map;
    if (DEBUG_INSTRUMENTS && !loggedLocalSoundfontKeys) {
      loggedLocalSoundfontKeys = true;
      try { console.log('[Instrument] local soundfont keys', Object.keys(map).slice(0, 10)); } catch { }
    }
    config.sampleRange = computeSampleRangeFromMap(map);
    if (config.sampleRange && !Number.isFinite(config.minNote) && !Number.isFinite(config.maxNote)) {
      config.minNote = config.sampleRange.min;
      config.maxNote = config.sampleRange.max;
    }
    instrumentPlayer = createLocalSoundfontPlayer(map);
    currentInstrumentName = `${config.label} (local)`;
    updateNoteEngineMode(config);
    if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
    console.log(`[Instrument] bound: ${config.label} ${config.patch}`);
    updateDisabledKeysForConfig();
    logPianoLoadStatus(true, { instrument: config.label, source: baseUrl });
    return instrumentPlayer;
  } catch (e) {
    console.warn('[Instrument] local soundfont load failed', { instrument: config.label, url: mappingUrl }, e);
    logPianoLoadStatus(false, { instrument: config.label, source: baseUrl });
    currentInstrumentName = `${config.label} (stub)`;
    if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
    instrumentPlayer = null;
    config.sampleRange = null;
    updateDisabledKeysForConfig();
    return null;
  }
}

function getPanelConfigForSide(side) {
  if (!side) return currentInstrumentConfig;
  const slot = instrumentPlayersBySide[side];
  if (slot && slot.config) return slot.config;
  const selectedId = getSelectedInstrumentIdForSide(side);
  const selectedConfig = getInstrumentConfigById(selectedId);
  return selectedConfig || null;
}
function getSelectedInstrumentIdForSide(side) {
  if (!dualInstrumentMode) {
    return selectedSingleInstrumentId || (panelState[SINGLE_INSTRUMENT_SIDE] ? panelState[SINGLE_INSTRUMENT_SIDE].selected : null);
  }
  const ps = panelState[side];
  return ps ? ps.selected : null;
}

function getSplitKeyIndex() {
  const total = keymapEntriesSorted.length || keymapEntries.length || (midiKeyMap ? midiKeyMap.size : 0);
  if (!dualInstrumentMode || !total) return Math.max(0, total - 1);
  let splitIndex = null;
  if (qwertyDividerX != null && qwertyLaneByNote && qwertyLaneByNote.size && keymapEntriesSorted.length) {
    let best = -1;
    keymapEntriesSorted.forEach((entry, idx) => {
      const lane = qwertyLaneByNote.get(Number(entry.note));
      if (!lane || !Number.isFinite(lane.center)) return;
      if (lane.center <= qwertyDividerX) best = idx;
    });
    if (best >= 0) splitIndex = best;
  }
  if (splitIndex == null && qwertyDividerIndex != null && qwertyWhiteKeyLanes.length) {
    const rightWhite = qwertyWhiteKeyLanes[qwertyDividerIndex];
    if (rightWhite) {
      const rightIdx = getKeyIndexForMidi(rightWhite.note);
      if (typeof rightIdx === 'number') splitIndex = Math.max(0, rightIdx - 1);
    }
  }
  if (splitIndex == null) {
    splitIndex = Math.max(0, Math.floor((total - 1) * 0.5));
  }
  return Math.max(0, Math.min(total - 1, splitIndex));
}
function getOwnerSideForKeyIndex(keyIndex) {
  if (!dualInstrumentMode) return SINGLE_INSTRUMENT_SIDE;
  const splitIndex = getSplitKeyIndex();
  return Number(keyIndex) <= splitIndex ? 'left' : 'right';
}
function getOwnerSideForMidiNote(note) {
  if (!dualInstrumentMode) return SINGLE_INSTRUMENT_SIDE;
  const idx = getKeyIndexForMidi(note);
  if (typeof idx !== 'number') return 'left';
  return getOwnerSideForKeyIndex(idx);
}

function getInstrumentSideForNote(note) {
  if (categoryPickerState && categoryPickerState.open && categoryPickerState.panelId) {
    return categoryPickerState.panelId;
  }
  return getOwnerSideForMidiNote(note);
}
let lastRangeLogSignature = '';
let qwertyClampLogSignature = '';
let qwertyRangeWarned = { left: false, right: false };
let qwertyRebuildInProgress = false;
let qwertySyncInProgress = false;
function getKeymapNoteBounds() {
  let min = Infinity;
  let max = -Infinity;
  if (keymapEntries && keymapEntries.length) {
    keymapEntries.forEach(entry => {
      const n = Number(entry.note);
      if (!Number.isFinite(n)) return;
      min = Math.min(min, n);
      max = Math.max(max, n);
    });
  }
  if (min === Infinity && keyByNote && keyByNote.size) {
    keyByNote.forEach((_, note) => {
      const n = Number(note);
      if (!Number.isFinite(n)) return;
      min = Math.min(min, n);
      max = Math.max(max, n);
    });
  }
  if (min === Infinity || max === -Infinity) {
    return { min: 21, max: 108 };
  }
  return { min, max };
}
function getPlayableNoteRangeForSide(side) {
  const config = getPanelConfigForSide(side);
  const id = getSelectedInstrumentIdForSide(side);
  const fallback = getKeymapNoteBounds();
  let minNote = (config && Number.isFinite(config.minNote)) ? config.minNote : null;
  let maxNote = (config && Number.isFinite(config.maxNote)) ? config.maxNote : null;
  if ((minNote == null || maxNote == null) && config && config.sampleRange) {
    if (minNote == null && Number.isFinite(config.sampleRange.min)) minNote = config.sampleRange.min;
    if (maxNote == null && Number.isFinite(config.sampleRange.max)) maxNote = config.sampleRange.max;
  }
  if (minNote == null) minNote = fallback.min;
  if (maxNote == null) maxNote = fallback.max;
  if (minNote > maxNote) {
    const tmp = minNote; minNote = maxNote; maxNote = tmp;
  }
  return { minNote, maxNote, config, id };
}
function isNotePlayable(note, side) {
  const n = Number(note);
  if (!Number.isFinite(n)) return false;
  const targetSide = side || getOwnerSideForMidiNote(n) || SINGLE_INSTRUMENT_SIDE;
  const range = getPlayableNoteRangeForSide(targetSide);
  if (!range) return false;
  return n >= range.minNote && n <= range.maxNote;
}
function getPlayableKeyIndices(side) {
  if (!keymapEntriesSorted.length) return null;
  const range = getPlayableNoteRangeForSide(side);
  if (!range) return null;
  let minIndex = null;
  let maxIndex = null;
  for (let i = 0; i < keymapEntriesSorted.length; i++) {
    const note = Number(keymapEntriesSorted[i].note);
    if (!Number.isFinite(note)) continue;
    if (note < range.minNote || note > range.maxNote) continue;
    if (minIndex == null) minIndex = i;
    maxIndex = i;
  }
  if (minIndex == null || maxIndex == null) return null;
  return { minIndex, maxIndex, minNote: range.minNote, maxNote: range.maxNote, config: range.config, id: range.id };
}
function getPlayableWhiteKeyIndexBounds(side) {
  if (!qwertyWhiteKeyLanes.length) return null;
  const range = getPlayableNoteRangeForSide(side);
  if (!range) return null;
  let minIndex = null;
  let maxIndex = null;
  for (let i = 0; i < qwertyWhiteKeyLanes.length; i++) {
    const note = Number(qwertyWhiteKeyLanes[i].note);
    if (!Number.isFinite(note)) continue;
    if (note < range.minNote || note > range.maxNote) continue;
    if (minIndex == null) minIndex = i;
    maxIndex = i;
  }
  if (minIndex == null || maxIndex == null) return null;
  return { minIndex, maxIndex, minNote: range.minNote, maxNote: range.maxNote, id: range.id };
}
function getQwertyBoundsForGroup(groupSide, spanLen) {
  if (!qwertyWhiteKeyLanes.length) return null;
  const side = dualInstrumentMode ? groupSide : SINGLE_INSTRUMENT_SIDE;
  const playable = getPlayableWhiteKeyIndexBounds(side);
  let minIndex = 0;
  let maxIndex = Math.max(0, qwertyWhiteKeyLanes.length - 1);
  let minNote = null;
  let maxNote = null;
  if (playable) {
    minIndex = playable.minIndex;
    maxIndex = playable.maxIndex;
    minNote = playable.minNote;
    maxNote = playable.maxNote;
  }
  // Divider should not constrain QWERTY group movement; groups are only limited by playable ranges.
  const rangeLen = Math.max(1, maxIndex - minIndex + 1);
  const effectiveSpan = Math.min(spanLen, rangeLen);
  if (rangeLen < spanLen && !qwertyRangeWarned[groupSide]) {
    qwertyRangeWarned[groupSide] = true;
    console.warn('[QWERTY] range smaller than label span', { side: groupSide, rangeLen, spanLen });
  }
  const minEnd = minIndex + (effectiveSpan - 1);
  const maxStart = maxIndex - (effectiveSpan - 1);
  return { minIndex, maxIndex, minEnd, maxStart, span: effectiveSpan, spanFull: spanLen, rangeLen, minNote, maxNote };
}
function syncQwertyRangesToPlayable(reason) {
  if (qwertySyncInProgress || qwertyRebuildInProgress) return;
  if (!qwertyWhiteKeyLanes.length) return;
  const beforeLeft = qwertyLeftEndIndex;
  const beforeRight = qwertyRightStartIndex;
  qwertySyncInProgress = true;
  clampGroupIndices();
  qwertySyncInProgress = false;
  const changed = (beforeLeft !== qwertyLeftEndIndex) || (beforeRight !== qwertyRightStartIndex);
  if (changed) {
    const sig = `${beforeLeft}:${beforeRight}->${qwertyLeftEndIndex}:${qwertyRightStartIndex}:${reason || 'sync'}`;
    if (sig !== qwertyClampLogSignature) {
      qwertyClampLogSignature = sig;
      console.log('[QWERTY] clamp/snap', { reason, beforeLeft, beforeRight, afterLeft: qwertyLeftEndIndex, afterRight: qwertyRightStartIndex });
    }
    rebuildQwertyMapping();
  }
}

const sf2NoteOffTimers = new Map(); // key -> timeout id
const sf2PresetCache = new Map(); // url -> [{ name, preset, bank }]









function cacheSf2PresetList(url, arrayBuffer) {
  if (!url || !arrayBuffer) return [];
  if (sf2PresetCache.has(url)) return sf2PresetCache.get(url);
  const list = extractSf2PresetList(arrayBuffer);
  sf2PresetCache.set(url, list);
  return list;
}

function resolveSf2PresetByName(url, name) {
  if (!url || !name || !sf2PresetCache.has(url)) return null;
  const list = sf2PresetCache.get(url) || [];
  if (!list.length) return null;
  const target = normalizeSf2Name(name);
  let exact = null;
  let partial = null;
  for (const preset of list) {
    const norm = normalizeSf2Name(preset.name);
    if (!norm) continue;
    if (norm === target) {
      exact = preset;
      break;
    }
    if (!partial && norm.includes(target)) {
      partial = preset;
    }
  }
  return exact || partial;
}

function getSf2ApiCandidate() {
  const candidates = [
    ['JSSynthesizer', window.JSSynthesizer],
    ['JSSynth', window.JSSynth],
    ['JSSynth.Synthesizer', window.JSSynth && window.JSSynth.Synthesizer],
    ['Synthesizer', window.Synthesizer],
    ['JSSynthesizer.Synthesizer', window.JSSynthesizer && window.JSSynthesizer.Synthesizer]
  ];
  for (const [label, api] of candidates) {
    if (!api) continue;
    return { api, label };
  }
  return null;
}

function loadLocalScriptOnce(url) {
  if (!url) return Promise.resolve(false);
  if (loadLocalScriptOnce._loaded && loadLocalScriptOnce._loaded.has(url)) {
    return Promise.resolve(true);
  }
  if (!loadLocalScriptOnce._loaded) loadLocalScriptOnce._loaded = new Set();
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = () => { loadLocalScriptOnce._loaded.add(url); resolve(true); };
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

function appendCacheBuster(url) {
  if (!url) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(SF2_LIB_CACHE_BUST)}`;
}

async function ensureSf2SynthLibrary() {
  if (getSf2ApiCandidate()) return true;
  for (const candidate of SF2_LIB_CANDIDATES) {
    const scripts = Array.isArray(candidate)
      ? candidate
      : (candidate && candidate.scripts ? candidate.scripts : [candidate]).flat().filter(Boolean);
    if (!scripts.length) continue;
    const label = candidate && candidate.label ? candidate.label : 'sf2';
    console.log('[SF2] loading scripts', { label, scripts });
    let allOk = true;
    for (const url of scripts) {
      const scriptUrl = appendCacheBuster(url);
      const ok = await loadLocalScriptOnce(scriptUrl);
      if (!ok) { allOk = false; break; }
    }
    if (allOk && getSf2ApiCandidate()) return true;
  }
  return false;
}

async function ensureSf2SynthReady(apiInfo) {
  if (sf2SynthState.ready) return sf2SynthState.ready;
  const api = apiInfo && apiInfo.api ? apiInfo.api : null;
  if (!api || typeof api.waitForReady !== 'function') {
    sf2SynthState.ready = Promise.resolve(true);
    return sf2SynthState.ready;
  }
  sf2SynthState.ready = Promise.resolve()
    .then(() => api.waitForReady())
    .then(() => true)
    .catch((err) => {
      console.warn('[SF2] waitForReady failed', err);
      return false;
    });
  return sf2SynthState.ready;
}

function createSf2SynthInstance(api) {
  if (!api) return null;
  if (typeof api === 'function') return new api();
  if (api && typeof api.Synthesizer === 'function') return new api.Synthesizer();
  if (api && typeof api.createSynthesizer === 'function') return api.createSynthesizer();
  return null;
}

async function initSf2SynthInstance(synth) {
  if (!synth) return null;
  if (typeof synth.init === 'function') {
    const res = (synth.init.length >= 1) ? synth.init(audioCtx.sampleRate) : synth.init();
    if (res && typeof res.then === 'function') await res;
  } else if (typeof synth.initialize === 'function') {
    const res = (synth.initialize.length >= 1) ? synth.initialize(audioCtx.sampleRate) : synth.initialize();
    if (res && typeof res.then === 'function') await res;
  }
  return synth;
}

function getSf2AudioNode(synth) {
  if (!synth) return null;
  if (typeof synth.createAudioNode === 'function') return synth.createAudioNode(audioCtx);
  if (typeof synth.getAudioNode === 'function') return synth.getAudioNode(audioCtx);
  if (synth.output && typeof synth.output.connect === 'function') return synth.output;
  if (synth.node && typeof synth.node.connect === 'function') return synth.node;
  return null;
}

async function loadSf2IntoSynth(synth, arrayBuffer) {
  if (!synth) return false;
  const loaders = ['loadSoundFont', 'loadSFont', 'loadSf2', 'loadSF2', 'loadSFontFromArrayBuffer'];
  for (const fn of loaders) {
    if (typeof synth[fn] === 'function') {
      const res = synth[fn](arrayBuffer);
      if (res && typeof res.then === 'function') await res;
      return true;
    }
  }
  return false;
}

function sf2SendMidi(synth, bytes) {
  if (!synth || !bytes) return false;
  if (typeof synth.send === 'function') { synth.send(bytes); return true; }
  if (typeof synth.midiMessage === 'function') { synth.midiMessage(bytes); return true; }
  return false;
}

function sf2ProgramChange(synth, channel, program) {
  if (!synth) return;
  if (typeof synth.programChange === 'function') { synth.programChange(channel, program); return; }
  sf2SendMidi(synth, [0xC0 | (channel & 0x0f), program & 0x7f]);
}

function sf2BankSelect(synth, channel, bank) {
  if (!synth || !Number.isFinite(bank)) return;
  const bankValue = Math.max(0, Math.min(16383, Math.round(bank)));
  const msb = (bankValue >> 7) & 0x7f;
  const lsb = bankValue & 0x7f;
  sf2SendMidi(synth, [0xB0 | (channel & 0x0f), 0, msb]);
  sf2SendMidi(synth, [0xB0 | (channel & 0x0f), 32, lsb]);
}

function sf2SelectPreset(synth, channel, program, bank) {
  if (!synth || !Number.isFinite(program)) return;
  if (Number.isFinite(bank)) sf2BankSelect(synth, channel, bank);
  sf2ProgramChange(synth, channel, program);
}

function sf2NoteOn(synth, channel, note, velocity) {
  if (!synth) return;
  if (typeof synth.noteOn === 'function') { synth.noteOn(channel, note, velocity); return; }
  sf2SendMidi(synth, [0x90 | (channel & 0x0f), note & 0x7f, velocity & 0x7f]);
}

function sf2NoteOff(synth, channel, note) {
  if (!synth) return;
  if (typeof synth.noteOff === 'function') { synth.noteOff(channel, note); return; }
  sf2SendMidi(synth, [0x80 | (channel & 0x0f), note & 0x7f, 0]);
}

async function loadSf2InstrumentForConfig(config) {
  if (!config || !config.sf2Url) return null;
  ensureAudio();
  const ok = await ensureSf2SynthLibrary();
  if (!ok) {
    console.warn('[SF2] synth library missing. Provide assets/vendor/js-synthesizer/dist/js-synthesizer(.min).js plus externals/libfluidsynth-2.4.6.js');
    return null;
  }
  const apiInfo = getSf2ApiCandidate();
  if (!apiInfo) {
    console.warn('[SF2] synth API not found after load');
    return null;
  }
  const ready = await ensureSf2SynthReady(apiInfo);
  if (!ready) {
    console.warn('[SF2] synth not ready');
    return null;
  }
  if (!sf2SynthState.synth) {
    sf2SynthState.synth = createSf2SynthInstance(apiInfo.api);
    sf2SynthState.apiLabel = apiInfo.label;
    await initSf2SynthInstance(sf2SynthState.synth);
  }
  if (!sf2SynthState.synth) {
    console.warn('[SF2] synth init failed');
    return null;
  }
  const rawUrl = String(config.sf2Url);
  const url = assetUrl(rawUrl);
  if (sf2SynthState.currentUrl !== url) {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn('[SF2] fetch failed', { url, status: res.status });
      return null;
    }
    const buf = await res.arrayBuffer();
    cacheSf2PresetList(url, buf);
    const loaded = await loadSf2IntoSynth(sf2SynthState.synth, buf);
    if (!loaded) {
      console.warn('[SF2] loadSoundFont failed', { url });
      return null;
    }
    sf2SynthState.currentUrl = url;
  }
  sf2SynthState.node = getSf2AudioNode(sf2SynthState.synth);
  if (sf2SynthState.node) {
    try { sf2SynthState.node.disconnect(); } catch { }
    sf2SynthState.node.connect(getInstrumentCategoryGain(config));
  }
  const channel = config.sf2IsDrum ? 9 : 0;
  let program = Number.isFinite(config.sf2Program) ? config.sf2Program : null;
  let bank = Number.isFinite(config.sf2Bank) ? config.sf2Bank : null;
  if (config.sf2PresetName) {
    const preset = resolveSf2PresetByName(url, config.sf2PresetName);
    if (preset) {
      program = preset.preset;
      bank = Number.isFinite(preset.bank) ? preset.bank : bank;
    } else {
      if (Number.isFinite(config.sf2ProgramFallback)) program = config.sf2ProgramFallback;
      if (Number.isFinite(config.sf2BankFallback)) bank = config.sf2BankFallback;
      console.warn('[SF2] preset name not found', { label: config.label, preset: config.sf2PresetName });
    }
  }
  if (Number.isFinite(program)) {
    sf2SelectPreset(sf2SynthState.synth, channel, program, bank);
  }
  instrumentPlayer = { _sf2: true };
  currentInstrumentConfig = config;
  updateNoteEngineMode(config);
  currentInstrumentName = `${config.label} (SF2)`;
  if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
  updateDisabledKeysForConfig();
  return instrumentPlayer;
}




function updateDisabledKeysForConfig() {
  if (isTrackPlaybackActive()) {
    disabledKeySet.clear();
    clearDisabledKeyMaterials();
    try { if (window.rebuildQwertyLabels) window.rebuildQwertyLabels(window.qwertyLabelMode); } catch { }
    try { requestBackboardRedraw(); } catch { }
    return;
  }
  disabledKeySet.clear();
  const leftRange = getPlayableNoteRangeForSide('left');
  const rightRange = getPlayableNoteRangeForSide('right');
  const singleRange = getPlayableNoteRangeForSide(SINGLE_INSTRUMENT_SIDE);
  const splitIndex = getSplitKeyIndex();
  const leftReady = getInstrumentAvailability('left').state === 'ready';
  const rightReady = getInstrumentAvailability('right').state === 'ready';
  let deadLeft = 0;
  let deadRight = 0;
  midiKeyMap.forEach((mesh, note) => {
    const n = Number(note);
    if (!Number.isFinite(n)) return;
    let playable = false;
    if (dualInstrumentMode) {
      const idx = getKeyIndexForMidi(n);
      const owner = (typeof idx === 'number') ? getOwnerSideForKeyIndex(idx) : 'left';
      if (owner === 'left') {
        playable = leftReady && (n >= leftRange.minNote && n <= leftRange.maxNote);
        if (!playable) deadLeft += 1;
      } else {
        playable = rightReady && (n >= rightRange.minNote && n <= rightRange.maxNote);
        if (!playable) deadRight += 1;
      }
    } else {
      playable = getInstrumentAvailability(SINGLE_INSTRUMENT_SIDE).state === 'ready'
        && (n >= singleRange.minNote && n <= singleRange.maxNote);
    }
    if (!playable) {
      disabledKeySet.add(n);
    }
  });
  if (midiKeyMap && midiKeyMap.size) {
    midiKeyMap.forEach((mesh, note) => updateKeyGlowMaterial(mesh, note));
  }
  try { if (window.rebuildQwertyLabels) window.rebuildQwertyLabels(window.qwertyLabelMode); } catch { }
  try { requestBackboardRedraw(); } catch { }
  if (!qwertyRebuildInProgress) {
    syncQwertyRangesToPlayable('range-update');
  }
  const leftIdx = getPlayableKeyIndices('left');
  const rightIdx = getPlayableKeyIndices('right');
  const leftSpan = QWERTY_LOWER_WHITE_CODES.length;
  const rightSpan = QWERTY_UPPER_WHITE_CODES.length;
  const leftStart = (qwertyLeftEndIndex != null) ? (qwertyLeftEndIndex - (leftSpan - 1)) : null;
  const rightEnd = (qwertyRightStartIndex != null) ? (qwertyRightStartIndex + (rightSpan - 1)) : null;
  const leftBounds = getQwertyBoundsForGroup('left', leftSpan);
  const rightBounds = getQwertyBoundsForGroup('right', rightSpan);
  const mode = dualInstrumentMode ? 'dual' : 'single';
  const leftId = leftRange && (leftRange.id || (leftRange.config ? leftRange.config.id : null)) || 'none';
  const rightId = rightRange && (rightRange.id || (rightRange.config ? rightRange.config.id : null)) || 'none';
  const sig = [
    mode,
    splitIndex,
    leftId,
    rightId,
    `${leftRange.minNote}-${leftRange.maxNote}`,
    `${rightRange.minNote}-${rightRange.maxNote}`,
    leftIdx ? `${leftIdx.minIndex}-${leftIdx.maxIndex}` : 'none',
    rightIdx ? `${rightIdx.minIndex}-${rightIdx.maxIndex}` : 'none',
    disabledKeySet.size,
    deadLeft,
    deadRight,
    leftStart,
    qwertyLeftEndIndex,
    qwertyRightStartIndex,
    rightEnd,
    leftBounds ? `${leftBounds.minIndex}-${leftBounds.maxIndex}` : 'none',
    rightBounds ? `${rightBounds.minIndex}-${rightBounds.maxIndex}` : 'none'
  ].join('|');
  if (sig !== lastRangeLogSignature) {
    lastRangeLogSignature = sig;
    console.log('[Ranges]', {
      mode,
      splitIndex,
      left: { id: leftId, min: leftRange.minNote, max: leftRange.maxNote, idx: leftIdx ? [leftIdx.minIndex, leftIdx.maxIndex] : null },
      right: { id: rightId, min: rightRange.minNote, max: rightRange.maxNote, idx: rightIdx ? [rightIdx.minIndex, rightIdx.maxIndex] : null },
      deadLeft,
      deadRight,
      disabled: disabledKeySet.size,
      qwertyLeft: leftBounds ? { start: leftStart, end: qwertyLeftEndIndex, bounds: [leftBounds.minIndex, leftBounds.maxIndex] } : { start: leftStart, end: qwertyLeftEndIndex },
      qwertyRight: rightBounds ? { start: qwertyRightStartIndex, end: rightEnd, bounds: [rightBounds.minIndex, rightBounds.maxIndex] } : { start: qwertyRightStartIndex, end: rightEnd }
    });
  }
}








function createLocalSoundfontPlayer(map) {
  const bufferCache = new Map(); // noteName -> AudioBuffer
  const pending = new Map(); // noteName -> Promise
  const player = {
    play: function (midiNum, whenSec, opts) {
      ensureAudioContext();
      if (!audioCtx) return null;
      const noteKey = findNearestSoundfontKey(map, midiNum);
      if (!noteKey) return null;
      const dest = (opts && opts.gainNode) ? opts.gainNode : audioCtx.destination;
      const startAt = (typeof whenSec === 'number') ? whenSec : audioCtx.currentTime;
      const wrapper = { _src: null, _stopped: false };
      const startSource = (buffer) => {
        if (wrapper._stopped || !buffer) return;
        const src = audioCtx.createBufferSource();
        src.buffer = buffer;
        if (opts && opts.preGain) {
          if (!opts.preGain._connectedToDest) {
            try { opts.preGain.connect(dest); } catch { }
            opts.preGain._connectedToDest = true;
          }
          src.connect(opts.preGain);
        } else {
          src.connect(dest);
        }
        src.start(startAt);
        wrapper._src = src;
      };
      let buffer = bufferCache.get(noteKey);
      if (buffer) {
        startSource(buffer);
      } else {
        let promise = pending.get(noteKey);
        if (!promise) {
          const dataUri = map[noteKey];
          promise = (async () => {
            const arrayBuffer = decodeDataUriToArrayBuffer(dataUri);
            if (!arrayBuffer) throw new Error('invalid data uri');
            return audioCtx.decodeAudioData(arrayBuffer);
          })();
          pending.set(noteKey, promise);
        }
        promise.then((decoded) => {
          bufferCache.set(noteKey, decoded);
          startSource(decoded);
        }).catch((err) => {
          console.warn('[Instrument] soundfont decode failed', { note: noteKey }, err);
        }).finally(() => {
          pending.delete(noteKey);
        });
      }
      wrapper.stop = function (stopWhenSec) {
        wrapper._stopped = true;
        if (wrapper._src) {
          try { wrapper._src.stop(stopWhenSec || audioCtx.currentTime); } catch { }
        }
      };
      return wrapper;
    },
    getBufferForMidi: function (midiNum) {
      const noteKey = findNearestSoundfontKey(map, midiNum);
      if (!noteKey) return null;
      return bufferCache.get(noteKey) || null;
    },
    loadBufferForMidi: function (midiNum) {
      const noteKey = findNearestSoundfontKey(map, midiNum);
      if (!noteKey) return Promise.resolve(null);
      const cached = bufferCache.get(noteKey);
      if (cached) return Promise.resolve(cached);
      let promise = pending.get(noteKey);
      if (!promise) {
        const dataUri = map[noteKey];
        promise = (async () => {
          const arrayBuffer = decodeDataUriToArrayBuffer(dataUri);
          if (!arrayBuffer) throw new Error('invalid data uri');
          return audioCtx.decodeAudioData(arrayBuffer);
        })();
        pending.set(noteKey, promise);
      }
      return promise.then((decoded) => {
        bufferCache.set(noteKey, decoded);
        return decoded;
      }).catch((err) => {
        console.warn('[Instrument] soundfont decode failed', { note: noteKey }, err);
        return null;
      }).finally(() => {
        pending.delete(noteKey);
      });
    }
  };
  player._isLocal = true;
  return player;
}

function ensureLocalSoundfontCache() {
  if (!window.LOCAL_SOUNDFONTS) window.LOCAL_SOUNDFONTS = {};
  if (!window.LOCAL_SOUNDFONTS.cache) window.LOCAL_SOUNDFONTS.cache = {};
  return window.LOCAL_SOUNDFONTS.cache;
}

function normalizeSoundfontBase(baseUrl) {
  if (!baseUrl) return '';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

async function loadLocalSoundfontMap(baseUrl, patch) {
  const cache = ensureLocalSoundfontCache();
  const normalized = normalizeSoundfontBase(baseUrl);
  const cacheKey = `${normalized}${patch}`;
  if (cache[cacheKey]) return cache[cacheKey];
  const mappingUrl = `${normalized}${patch}-mp3.js`;
  const map = await loadMusyngKiteSoundfont(mappingUrl, patch);
  if (map) cache[cacheKey] = map;
  return map;
}

async function loadLocalSoundfontInstrument(baseUrl, patch, label) {
  const normalized = normalizeSoundfontBase(baseUrl);
  const instrumentLabel = label || patch;
  const config = {
    id: `local:${normalized}${patch}`,
    label: instrumentLabel,
    patch,
    minNote: 21,
    maxNote: 108,
    outOfRangeBehavior: 'clamp',
    mono: false,
    stub: false,
    localSoundfont: true,
    gainScale: 1.35,
    attack: 0.01,
    decay: 0.2,
    sustain: 0.55,
    release: 0.32
  };
  currentInstrumentConfig = config;
  updateNoteEngineMode(config);
  instrumentPlayer = null;
  try {
    const map = await loadLocalSoundfontMap(normalized, patch);
    const mapKeys = map ? Object.keys(map) : [];
    if (!map || !mapKeys.length) throw new Error('soundfont map missing');
    config.sampleRange = computeSampleRangeFromMap(map);
    instrumentPlayer = createLocalSoundfontPlayer(map);
    currentInstrumentName = `${instrumentLabel} (${normalized})`;
    if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
    console.log('[Instrument] local soundfont loaded', { label: instrumentLabel, patch, base: normalized });
    updateDisabledKeysForConfig(config);
    return instrumentPlayer;
  } catch (e) {
    console.warn('[Instrument] local soundfont load failed', { label: instrumentLabel, patch, base: normalized }, e);
    currentInstrumentName = `${instrumentLabel} (load failed)`;
    if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
    instrumentPlayer = null;
    config.sampleRange = null;
    updateDisabledKeysForConfig(config);
    return null;
  }
}

function playFullPianoSweep(options) {
  if (!instrumentPlayer) return false;
  ensureAudioContextRunning();
  ensureAudio();
  const opts = options || {};
  const cfg = currentInstrumentConfig || {};
  const minNote = Number.isFinite(cfg.minNote) ? cfg.minNote : 21;
  const maxNote = Number.isFinite(cfg.maxNote) ? cfg.maxNote : 108;
  const step = Math.max(1, Math.floor(opts.step || 1));
  const noteMs = Math.max(18, Math.floor(opts.noteMs || 34));
  const gain = (typeof opts.gain === 'number') ? opts.gain : 0.6;
  const durationSec = noteMs / 1000;
  const startAt = audioCtx.currentTime + 0.04;
  let idx = 0;
  const categoryGain = getInstrumentCategoryGain(cfg);
  for (let midi = minNote; midi <= maxNote; midi += step) {
    const when = startAt + (idx * durationSec);
    const playOpts = instrumentPlayer._isLocal ? { gain, duration: durationSec, gainNode: categoryGain } : { gain, duration: durationSec };
    const node = instrumentPlayer.play(midi, when, playOpts);
    if (node && typeof node.stop === 'function') {
      try { node.stop(when + durationSec); } catch { }
    }
    idx++;
  }
  retainMusicAudioTail(startAt + idx * durationSec);
  return true;
}

window.loadLocalSoundfontInstrument = loadLocalSoundfontInstrument;
window.playFullPianoSweep = playFullPianoSweep;
window.LOCAL_SOUNDFONT_BASES = LOCAL_SOUNDFONT_BASES;
const { SOUND_LIBRARY_CONFIG, INSTRUMENT_CONFIG, INSTRUMENT_BUTTONS, instrumentById, INSTRUMENT_CONFIG_BY_ID, INSTRUMENT_LAYOUT, LEFT_INSTRUMENT_LAYOUT, RIGHT_INSTRUMENT_LAYOUT, INSTRUMENT_TABS, INSTRUMENT_TAB_IDS, getInstrumentTabId, RANDOM_POOLS, getPreferredBasesForTab, getDefaultConfigForTab } = createInstrumentCatalog({ SOUND_FONT_BASE, LOCAL_SOUNDFONT_BASES, SF2_HYPERSOUND_URL, SALAMANDER_DRUM_RANGE });


const GRID_COLS = 24;
const GRID_ROWS = 12;









const LEGACY_ODD_FX_ID = 'fx_odd';
const STEEL_DRUM_ID = 'fx_steel_drum';
function normalizeFxInstrumentId(id) { return id === LEGACY_ODD_FX_ID ? STEEL_DRUM_ID : id; }
const categoryPickerState = { open: false, panelId: null, tabId: null, options: [], selectedIndex: null, columns: PICKER_COLUMNS, rows: 4, pageIndex: 0, pageCount: 0, session: 0, pending: null };
const instrumentBrowserQueue = createLatestAuditionQueue();
let categoryPickerEl = null;





function isTrackPlaybackActive() {
  return !!(audioPlaying || playingMIDI || playbackPaused || savedAudioPosSec > 0);
}



function buildRandomInstrumentConfig(tabId, patch, label, base) {
  const baseCfg = getDefaultConfigForTab(tabId) || {};
  const id = `random:${tabId}:${patch}`;
  const config = Object.assign({}, baseCfg);
  config.id = id;
  config.tab = tabId;
  config.library = tabId;
  config.patch = String(patch);
  config.label = label || humanizePatchName(patch);
  config.localSoundfont = true;
  config.localBase = base || (getPreferredBasesForTab(tabId)[0] || SOUND_FONT_BASE);
  config.stub = false;
  config.isRandom = true;
  config.minNote = null;
  config.maxNote = null;
  applyRandomInstrumentRangeHints(config);
  return config;
}
function applyRandomInstrumentRangeHints(config) {
  if (!config || !config.patch) return;
  const patch = String(config.patch).toLowerCase();
  const windCfg = getInstrumentConfigById('solo_wind');
  const brassCfg = getInstrumentConfigById('solo_brass');
  const windPatches = new Set(['clarinet', 'oboe', 'flute', 'alto_sax']);
  const brassPatches = new Set(['trumpet']);
  if (windPatches.has(patch) && windCfg && Number.isFinite(windCfg.minNote) && Number.isFinite(windCfg.maxNote)) {
    config.minNote = windCfg.minNote;
    config.maxNote = windCfg.maxNote;
  }
  if (brassPatches.has(patch) && brassCfg && Number.isFinite(brassCfg.minNote) && Number.isFinite(brassCfg.maxNote)) {
    config.minNote = brassCfg.minNote;
    config.maxNote = brassCfg.maxNote;
  }
}
function getFallbackInstrumentIdForSide(side) {
  const ps = panelState[side];
  const tabId = getPanelTabId(side);
  const firstByTab = getFirstInstrumentIdForTab(tabId);
  return normalizeFxInstrumentId((ps && ps.selected) ? ps.selected : (firstByTab || (INSTRUMENT_BUTTONS[0] ? INSTRUMENT_BUTTONS[0].id : null)));
}
async function ensureSideInstrumentLoaded(side) {
  if (!dualInstrumentMode) return;
  const slot = instrumentPlayersBySide[side];
  if (slot && slot.player && slot.config) return;
  const fallbackId = getFallbackInstrumentIdForSide(side);
  if (!fallbackId) return;
  const fallbackConfig = getInstrumentConfigById(fallbackId);
  const generation = beginInstrumentLoad(side, fallbackId, fallbackConfig?.label || fallbackId);
  try {
    const player = await loadInstrument(fallbackId);
    if (instrumentPlayersBySide[side]) {
      instrumentPlayersBySide[side].player = player;
      instrumentPlayersBySide[side].name = currentInstrumentName;
      instrumentPlayersBySide[side].id = fallbackId;
      instrumentPlayersBySide[side].config = fallbackConfig || currentInstrumentConfig;
    }
    finishInstrumentLoad(side, generation, player);
  } catch (error) {
    finishInstrumentLoad(side, generation, null);
    throw error;
  }
}
async function loadRandomInstrumentConfig(panelId, tabId, entry) {
  if (!entry) return null;
  if (dualInstrumentMode && panelId) {
    const other = panelId === 'left' ? 'right' : 'left';
    await ensureSideInstrumentLoaded(other);
  }
  if (entry.id && INSTRUMENT_CONFIG_BY_ID.has(entry.id)) {
    await triggerInstrumentButton(entry.id, panelId);
    const slot = instrumentPlayersBySide[panelId];
    if (getInstrumentAvailability(panelId).state !== 'ready' || !((slot?.id === entry.id && slot.player) || (!dualInstrumentMode && currentInstrumentConfig?.id === entry.id && instrumentPlayer))) return null;
    return { id: entry.id, label: entry.label || (instrumentById.get(entry.id)?.label || '') };
  }
  const previousPlayer = instrumentPlayer;
  const previousConfig = currentInstrumentConfig;
  const previousName = currentInstrumentName;
  const bases = entry.base ? [entry.base].flat() : getPreferredBasesForTab(tabId);
  const config = buildRandomInstrumentConfig(tabId, entry.patch, entry.label, bases[0]);
  const generation = beginInstrumentLoad(panelId || SINGLE_INSTRUMENT_SIDE, config.id, config.label);
  let loaded = null;
  try {
    for (const base of bases) {
      config.localBase = base;
      loaded = await loadLocalSoundfontForConfig(config);
      if (loaded) break;
    }
  } finally {
    finishInstrumentLoad(panelId || SINGLE_INSTRUMENT_SIDE, generation, loaded);
  }
  if (!loaded) {
    instrumentPlayer = previousPlayer;
    currentInstrumentConfig = previousConfig;
    currentInstrumentName = previousName;
    updateNoteEngineMode(previousConfig);
    console.warn('[Random] load failed', { tabId, patch: entry.patch, label: entry.label });
    return null;
  }
  if (panelId && instrumentPlayersBySide[panelId]) {
    instrumentPlayersBySide[panelId].player = instrumentPlayer;
    instrumentPlayersBySide[panelId].name = currentInstrumentName;
    instrumentPlayersBySide[panelId].id = config.id;
    instrumentPlayersBySide[panelId].config = config;
  }
  return { id: config.id, label: entry.label || config.label };
}

const SOUND_BANK_NAMES_URL = assetUrl('../soundfonts/musyngkite/names.json');
let soundfontCatalog = null;
let soundfontCatalogPromise = null;
const SOUNDFONT_PICKER_BASES = [
  { key: 'musyngkite', label: 'M', base: LOCAL_SOUNDFONT_BASES.musyngkite },
  { key: 'fluidr3_gm', label: 'F', base: LOCAL_SOUNDFONT_BASES.fluidr3_gm }
];

function humanizePatchName(patch) {
  if (!patch) return '';
  return String(patch)
    .replace(/__/g, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}
function simplifyInstrumentLabel(label) {
  return String(label || '')
    .replace(/\bSynth(esizer)?\b/gi, 'Synth')
    .replace(/\bAcoustic\b/gi, '')
    .replace(/\bGrand\b/gi, 'Grand')
    .replace(/\bPiano\b/gi, 'Piano')
    .replace(/\s+/g, ' ')
    .trim();
}
function getDefaultLabelSetForTab(tabId) {
  const set = new Set();
  INSTRUMENT_CONFIG.forEach(cfg => {
    if (!cfg || cfg.tab !== tabId || !cfg.label) return;
    const base = simplifyInstrumentLabel(cfg.label);
    if (base) set.add(base.toLowerCase());
  });
  return set;
}
function categorizeSoundfontPatch(patch) {
  const name = String(patch || '').toLowerCase();
  const keysOnly = new Set([
    'acoustic_grand_piano',
    'bright_acoustic_piano',
    'honkytonk_piano',
    'harpsichord',
    'celesta',
    'glockenspiel',
    'music_box',
    'vibraphone',
    'marimba',
    'xylophone',
    'tubular_bells',
    'dulcimer'
  ]);
  const electricOnly = new Set([
    'electric_piano_1',
    'electric_piano_2',
    'electric_grand_piano',
    'clavinet',
    'drawbar_organ',
    'percussive_organ',
    'rock_organ',
    'reed_organ',
    'church_organ'
  ]);
  const padOnly = new Set([
    'pad_1_new_age',
    'pad_2_warm',
    'pad_3_polysynth',
    'pad_4_choir',
    'pad_5_bowed',
    'pad_6_metallic',
    'pad_7_halo',
    'pad_8_sweep'
  ]);
  const fxOnly = new Set([
    'fx_1_rain',
    'fx_2_soundtrack',
    'fx_3_crystal',
    'fx_4_atmosphere',
    'fx_5_brightness',
    'fx_6_goblins',
    'fx_7_echoes',
    'fx_8_scifi',
    'tinkle_bell',
    'agogo',
    'steel_drums',
    'woodblock',
    'taiko_drum',
    'melodic_tom',
    'synth_drum',
    'reverse_cymbal',
    'guitar_fret_noise',
    'breath_noise',
    'seashore',
    'bird_tweet',
    'telephone_ring',
    'helicopter',
    'applause',
    'gunshot'
  ]);
  if (keysOnly.has(name)) return 'keys';
  if (electricOnly.has(name)) return 'electric';
  if (padOnly.has(name)) return 'pads';
  if (fxOnly.has(name)) return 'fx';
  if (/lead_/.test(name)) return 'solo';
  if (/sax|oboe|clarinet|flute|bassoon|trumpet|trombone|tuba|horn|soprano|tenor|baritone|english_horn/.test(name)) return 'solo';
  if (/violin|viola|cello|contrabass|fiddle|harp|string/.test(name)) return 'solo';
  return 'solo';
}
function loadSoundfontCatalog() {
  if (soundfontCatalogPromise) return soundfontCatalogPromise;
  soundfontCatalogPromise = fetch(SOUND_BANK_NAMES_URL)
    .then(res => res.ok ? res.json() : [])
    .then(data => {
      soundfontCatalog = Array.isArray(data) ? data.slice() : [];
      return soundfontCatalog;
    })
    .catch(() => {
      soundfontCatalog = [];
      return soundfontCatalog;
    });
  return soundfontCatalogPromise;
}
function buildCatalogOptionsForTab(tabId) {
  const patches = Array.isArray(soundfontCatalog) ? soundfontCatalog : [];
  if (!patches.length) {
    const pool = RANDOM_POOLS[tabId] || [];
    return pool.map(entry => ({
      id: entry.id || null,
      patch: entry.patch ? String(entry.patch) : null,
      label: entry.label || (entry.id ? (instrumentById.get(entry.id)?.label || '') : humanizePatchName(entry.patch)),
      labelBase: simplifyInstrumentLabel(entry.label || (entry.id ? (instrumentById.get(entry.id)?.label || '') : humanizePatchName(entry.patch))),
      base: entry.base || null,
      baseLabel: entry.baseLabel || null
    }));
  }
  const options = [];
  patches.forEach(patch => {
    if (categorizeSoundfontPatch(patch) !== tabId) return;
    SOUNDFONT_PICKER_BASES.forEach(base => {
      if (!base || !base.base) return;
      const baseLabel = simplifyInstrumentLabel(humanizePatchName(patch));
      options.push({
        id: null,
        patch: String(patch),
        label: baseLabel,
        labelBase: baseLabel,
        base: base.base,
        baseKey: base.key,
        baseLabel: base.label
      });
    });
  });
  return options;
}
function applyLibraryNumbering(options, tabId) {
  const defaults = getDefaultLabelSetForTab(tabId);
  const grouped = new Map();
  const ordered = options.slice().sort((a, b) => {
    const la = String(a.labelBase || a.label || '');
    const lb = String(b.labelBase || b.label || '');
    if (la === lb) {
      const ka = String(a.baseKey || '');
      const kb = String(b.baseKey || '');
      return ka.localeCompare(kb);
    }
    return la.localeCompare(lb);
  });
  ordered.forEach(opt => {
    const base = String(opt.labelBase || opt.label || '');
    const key = base.toLowerCase();
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(opt);
  });
  const numbered = [];
  grouped.forEach((group, key) => {
    const start = defaults.has(key) ? 2 : 1;
    group.forEach((opt, idx) => {
      const base = String(opt.labelBase || opt.label || '').trim();
      const label = base ? `${base} ${start + idx}` : String(opt.label || '');
      numbered.push(Object.assign({}, opt, { label }));
    });
  });
  return numbered;
}
function updateCategoryPickerColumns() {
  const projectedWidth = getBackboardScreenRect()?.w || window.innerWidth;
  const maxColumns = projectedWidth < 390 ? 2 : projectedWidth < 620 ? 3 : PICKER_COLUMNS;
  const desired = categoryPickerState.tabId === 'keys' ? Math.min(3, maxColumns) : maxColumns;
  const count = (categoryPickerState.options || []).length;
  const candidates = Array.from({ length: Math.max(1, desired - 1) }, (_, i) => desired - i).filter(n => n >= 2);
  categoryPickerState.columns = candidates.sort((a, b) => {
    const remA = count % (a * 4), remB = count % (b * 4);
    const penaltyA = remA === 1 ? 1 : 0, penaltyB = remB === 1 ? 1 : 0;
    return penaltyA - penaltyB || Math.abs(desired - a) - Math.abs(desired - b);
  })[0] || 2;
  categoryPickerState.rows = 4;
}





function buildCategoryPickerOptions(panelId, tabId) {
  // The first four options in this category already occupy the main panel.
  const mainPanelLayout = panelId === 'right' ? RIGHT_INSTRUMENT_LAYOUT : LEFT_INSTRUMENT_LAYOUT;
  const dedicated = mainPanelLayout.filter(item => getInstrumentTabId(item) === tabId).slice(0, 4);
  const dedicatedIds = new Set(dedicated.map(item => item.id).filter(Boolean));
  const dedicatedPatches = new Set(dedicated.map(item => instrumentById.get(item.id)?.patch).filter(Boolean));
  const pool = buildCatalogOptionsForTab(tabId);
  const fixed = INSTRUMENT_CONFIG.filter(cfg => cfg && cfg.tab === tabId && !dedicatedIds.has(cfg.id)).map(cfg => ({
    id: cfg.id, patch: cfg.patch || null, label: cfg.label, labelBase: simplifyInstrumentLabel(cfg.label), base: cfg.localBase || null
  }));
  const options = pool.filter(entry => !dedicatedIds.has(entry.id) && !dedicatedPatches.has(entry.patch) && (!entry.id || !fixed.some(cfg => cfg.id === entry.id))).map(entry => ({
    id: entry.id || null,
    patch: entry.patch ? String(entry.patch) : null,
    label: entry.label || (entry.id ? (instrumentById.get(entry.id)?.label || '') : humanizePatchName(entry.patch)),
    labelBase: entry.labelBase || entry.label || (entry.id ? (instrumentById.get(entry.id)?.label || '') : humanizePatchName(entry.patch)),
    base: entry.base || null,
    baseLabel: entry.baseLabel || null,
    baseKey: entry.baseKey || null
  }));
  return [...fixed, ...applyLibraryNumbering(options, tabId)];
}

function openCategoryPicker(panelId, tabId) {
  categoryPickerState.session++;
  instrumentBrowserQueue.cancel('picker');
  categoryPickerState.open = true;
  categoryPickerState.panelId = panelId;
  categoryPickerState.tabId = tabId;
  categoryPickerState.pageIndex = 0;
  categoryPickerState.pageCount = 0;
  if (categoryPickerEl) categoryPickerEl.style.display = 'none';
  const options = buildCategoryPickerOptions(panelId, tabId);
  categoryPickerState.options = options;
  categoryPickerState.selectedIndex = null;
  const ps = panelState[panelId];
  const selectedEntry = ps && ps.randomByTab ? ps.randomByTab[tabId] : null;
  if (selectedEntry) {
    const matchIndex = options.findIndex(opt => selectedEntry.patch
      ? opt.patch === selectedEntry.patch && opt.base === selectedEntry.base
      : selectedEntry.id && opt.id === selectedEntry.id);
    if (matchIndex >= 0) categoryPickerState.selectedIndex = matchIndex;
  } else if (options.length) {
    categoryPickerState.selectedIndex = 0;
  }
  updateCategoryPickerColumns();
  if (Number.isFinite(categoryPickerState.selectedIndex)) {
    const pageSize = Math.max(1, categoryPickerState.columns * categoryPickerState.rows);
    categoryPickerState.pageIndex = Math.floor(categoryPickerState.selectedIndex / pageSize);
  }
  categoryPickerState.pageCount = Math.max(1, Math.ceil(options.length / Math.max(1, categoryPickerState.columns * categoryPickerState.rows)));
  requestBackboardRedraw();
  const session = categoryPickerState.session;
  loadSoundfontCatalog().then(() => {
    if (!categoryPickerState.open || categoryPickerState.session !== session || categoryPickerState.panelId !== panelId || categoryPickerState.tabId !== tabId) return;
    const refreshed = buildCategoryPickerOptions(panelId, tabId);
    const selected = categoryPickerState.options[categoryPickerState.selectedIndex];
    categoryPickerState.options = refreshed;
    categoryPickerState.selectedIndex = selected ? refreshed.findIndex(entry => (selected.id && entry.id === selected.id) || (selected.patch && entry.patch === selected.patch && entry.base === selected.base)) : -1;
    if (categoryPickerState.selectedIndex < 0) categoryPickerState.selectedIndex = refreshed.length ? 0 : null;
    updateCategoryPickerColumns();
    if (Number.isFinite(categoryPickerState.selectedIndex)) {
      const pageSize = Math.max(1, categoryPickerState.columns * categoryPickerState.rows);
      categoryPickerState.pageIndex = Math.floor(categoryPickerState.selectedIndex / pageSize);
    }
    categoryPickerState.pageCount = Math.max(1, Math.ceil(refreshed.length / Math.max(1, categoryPickerState.columns * categoryPickerState.rows)));
    requestBackboardRedraw();
  });
}

function closeCategoryPicker() {
  categoryPickerState.session++;
  instrumentBrowserQueue.cancel('picker');
  categoryPickerState.open = false;
  categoryPickerState.panelId = null;
  categoryPickerState.tabId = null;
  categoryPickerState.pageIndex = 0;
  categoryPickerState.pageCount = 0;
  if (categoryPickerEl) categoryPickerEl.style.display = 'none';
  requestBackboardRedraw();
}

async function applyCategorySelection() {
  const session = categoryPickerState.session;
  try { await categoryPickerState.pending; } catch (error) { console.warn('[Instrument picker] audition failed', error); }
  if (session !== categoryPickerState.session) return;
  closeCategoryPicker();
}
async function previewCategorySelection(index) {
  if (!categoryPickerState.panelId || !categoryPickerState.tabId) return;
  const entry = categoryPickerState.options[index];
  if (!entry) return;
  const panelId = categoryPickerState.panelId;
  const tabId = categoryPickerState.tabId;
  const session = categoryPickerState.session;
  const load = instrumentBrowserQueue.run('picker', async () => {
    if (session !== categoryPickerState.session) return null;
    try { return await loadRandomInstrumentConfig(panelId, tabId, entry); }
    catch (error) { console.warn('[Instrument picker] audition failed', error); return null; }
  }, result => {
    if (session !== categoryPickerState.session) return;
    const ps = panelState[panelId];
    if (!ps) return;
    ps.selected = result.id;
    ps.randomActiveTab = tabId;
    if (!ps.randomByTab) ps.randomByTab = {};
    ps.randomByTab[tabId] = { id: result.id, label: result.label, patch: entry.patch, base: entry.base, baseLabel: entry.baseLabel };
    if (!dualInstrumentMode) selectedSingleInstrumentId = result.id;
    updateInstrumentMixReadouts();
    updateDisabledKeysForConfig();
    requestBackboardRedraw();
  });
  categoryPickerState.pending = load;
  return load;
}

async function selectCategoryInstrument(panelId, tabId) {
  const ps = panelState[panelId];
  const entry = ps && ps.randomByTab ? ps.randomByTab[tabId] : null;
  if (!entry) {
    openCategoryPicker(panelId, tabId);
    return;
  }
  const result = await loadRandomInstrumentConfig(panelId, tabId, entry);
  if (!result) return;
  ps.selected = result.id;
  ps.randomActiveTab = tabId;
  if (!ps.randomByTab) ps.randomByTab = {};
  ps.randomByTab[tabId] = { id: result.id, label: result.label, patch: entry.patch, base: entry.base };
  if (!dualInstrumentMode) {
    selectedSingleInstrumentId = result.id;
  }
  updateInstrumentMixReadouts();
  updateDisabledKeysForConfig();
  requestBackboardRedraw();
}
const KEYMAP_URL = 'piano_keymap.json';
const keymapEntries = [];
const keymapByMidi = new Map();
const keymapIndexByMidi = new Map();
let keymapEntriesSorted = [];
let keymapLoaded = false;
let keymapPromise = null;
let keymapBounds = { uMin: 0, uMax: 1, uSpan: 1 };
let keymapLogDone = false;
let activeKeymapUrl = null;
let keymapCalibration = null;
let keymapCalibrationLogged = false;
function updateKeymapBoundsFromEntries() {
  let min = Infinity;
  let max = -Infinity;
  keymapEntries.forEach(entry => {
    const u0 = Number(entry.u0);
    const u1 = Number(entry.u1);
    if (Number.isFinite(u0)) {
      min = Math.min(min, u0);
      max = Math.max(max, u0);
    }
    if (Number.isFinite(u1)) {
      min = Math.min(min, u1);
      max = Math.max(max, u1);
    }
  });
  if (min === Infinity || max === -Infinity) {
    keymapBounds = { uMin: 0, uMax: 1, uSpan: 1 };
    return;
  }
  const span = Math.max(1e-6, max - min);
  keymapBounds = { uMin: min, uMax: max, uSpan: span };
}
function getKeymapEntry(midi) {
  return keymapByMidi.get(Number(midi)) || null;
}
function getKeymapNoteName(midi) {
  const entry = getKeymapEntry(midi);
  return entry ? entry.label : null;
}
function getUMidForMidi(midi) {
  const entry = getKeymapEntry(midi);
  return entry ? entry.uMid : null;
}
function getKeyIndexForMidi(midi) {
  const entry = keymapIndexByMidi.get(Number(midi));
  return (typeof entry === 'number') ? entry : null;
}
function applyKeymapToKeyByNote() {
  if (!keymapEntries.length) return;
  keyByNote.clear();
  keymapEntries.forEach(entry => {
    keyByNote.set(Number(entry.note), {
      u0: Number(entry.u0),
      u1: Number(entry.u1),
      name: entry.label || String(entry.note)
    });
  });
  RAYCAST_KEYMAP_READY = keyByNote.size > 0;
}
function rebuildKeymapIndex() {
  keymapIndexByMidi.clear();
  const sorted = keymapEntries.slice().sort((a, b) => a.note - b.note);
  keymapEntriesSorted = sorted;
  sorted.forEach((entry, idx) => {
    keymapIndexByMidi.set(Number(entry.note), idx);
  });
}
function applyKeymapCalibration(uAbs) {
  if (!keymapCalibration) return uAbs;
  const slope = Number(keymapCalibration.slope);
  const offset = Number(keymapCalibration.offset);
  if (!Number.isFinite(slope) || !Number.isFinite(offset)) return uAbs;
  return (uAbs * slope) + offset;
}
function getScreenNormalForKeymap(screenMesh, sampleMesh, screenCenter) {
  if (!screenMesh) return null;
  const q = new THREE.Quaternion();
  screenMesh.getWorldQuaternion(q);
  const candidates = [
    new THREE.Vector3(0, 0, 1).applyQuaternion(q),
    new THREE.Vector3(0, 0, -1).applyQuaternion(q),
    new THREE.Vector3(0, 1, 0).applyQuaternion(q),
    new THREE.Vector3(0, -1, 0).applyQuaternion(q)
  ];
  const ray = new THREE.Raycaster();
  let screenNormal = null;
  if (sampleMesh) {
    const bbTest = new THREE.Box3().setFromObject(sampleMesh);
    const midY = (bbTest.min.y + bbTest.max.y) * 0.5;
    const midZ = (bbTest.min.z + bbTest.max.z) * 0.5;
    const leftTest = new THREE.Vector3(bbTest.min.x, midY, midZ);
    for (const cand of candidates) {
      if (!cand) continue;
      const dirTest = cand.clone().normalize();
      ray.set(leftTest, dirTest);
      const hits = ray.intersectObject(screenMesh, true);
      if (hits && hits.length) {
        screenNormal = dirTest;
        break;
      }
    }
  }
  if (!screenNormal) {
    const fallbackCenter = screenCenter || new THREE.Box3().setFromObject(screenMesh).getCenter(new THREE.Vector3());
    screenNormal = new THREE.Vector3().subVectors(cam.position, fallbackCenter).normalize();
  }
  return screenNormal;
}
function getKeyUvSpanFromScreen(mesh, screenMesh, screenCenter, screenNormal, ray) {
  if (!mesh || !screenMesh || !screenNormal) return null;
  try {
    const bb = new THREE.Box3().setFromObject(mesh);
    const min = bb.min;
    const max = bb.max;
    const midY = (min.y + max.y) * 0.5;
    const midZ = (min.z + max.z) * 0.5;
    const leftWorld = new THREE.Vector3(min.x, midY, midZ);
    const rightWorld = new THREE.Vector3(max.x, midY, midZ);
    const keyCenter = bb.getCenter(new THREE.Vector3());
    const toScreen = new THREE.Vector3().subVectors(screenCenter, keyCenter);
    const dir = screenNormal.clone();
    if (dir.dot(toScreen) < 0) dir.negate();
    const EPS = 0.01;
    const castUv = (origin) => {
      ray.set(origin.clone().addScaledVector(dir, -EPS), dir);
      const hits = ray.intersectObject(screenMesh, true);
      if (hits && hits.length && hits[0].uv) {
        return Number(hits[0].uv.x);
      }
      return null;
    };
    let uL = castUv(leftWorld);
    let uR = castUv(rightWorld);
    if (uL == null || uR == null) {
      ray.set(keyCenter, dir);
      const hits = ray.intersectObject(screenMesh, true);
      if (hits && hits.length && hits[0].uv) {
        const uC = Number(hits[0].uv.x);
        if (uL == null) uL = uC;
        if (uR == null) uR = uC;
      }
    }
    if (!Number.isFinite(uL) || !Number.isFinite(uR)) return null;
    const u0 = Math.min(uL, uR);
    const u1 = Math.max(uL, uR);
    return { u0, u1, uMid: (u0 + u1) * 0.5 };
  } catch {
    return null;
  }
}

function computeScreenKeymapAnalysis() {
  if (!backboardMesh || !midiKeyMap || !midiKeyMap.size) return null;
  if (!keymapEntries || !keymapEntries.length) return null;
  const screenMesh = backboardMesh;
  const screenCenter = new THREE.Box3().setFromObject(screenMesh).getCenter(new THREE.Vector3());
  const sampleMesh = midiKeyMap.get(60) || midiKeyMap.values().next().value;
  const screenNormal = getScreenNormalForKeymap(screenMesh, sampleMesh, screenCenter);
  if (!screenNormal) return null;
  const ray = new THREE.Raycaster();
  const computed = new Map();
  midiKeyMap.forEach((mesh, note) => {
    const uvSpan = getKeyUvSpanFromScreen(mesh, screenMesh, screenCenter, screenNormal, ray);
    if (!uvSpan) return;
    computed.set(Number(note), uvSpan);
  });
  if (!computed.size) return null;
  let minU = Infinity;
  let maxU = -Infinity;
  computed.forEach(span => {
    if (!Number.isFinite(span.u0) || !Number.isFinite(span.u1)) return;
    minU = Math.min(minU, span.u0, span.u1);
    maxU = Math.max(maxU, span.u0, span.u1);
  });
  const bounds = (minU === Infinity || maxU === -Infinity) ? null : { minU, maxU, span: Math.max(1e-6, maxU - minU) };
  let deltas = [];
  keymapEntries.forEach(entry => {
    const comp = computed.get(Number(entry.note));
    if (!comp) return;
    const delta = comp.uMid - entry.uMid;
    if (Number.isFinite(delta)) deltas.push(delta);
  });
  let stats = null;
  if (deltas.length) {
    const sum = deltas.reduce((a, b) => a + b, 0);
    const mean = sum / deltas.length;
    let min = Infinity, max = -Infinity;
    deltas.forEach(d => { min = Math.min(min, d); max = Math.max(max, d); });
    stats = { mean, min, max, count: deltas.length };
  }
  return { computed, bounds, stats, source: 'screen-uv' };
}
function computeWorldKeymapAnalysis() {
  if (!midiKeyMap || !midiKeyMap.size) return null;
  if (!keymapEntries || !keymapEntries.length) return null;
  const computed = new Map();
  midiKeyMap.forEach((mesh, note) => {
    const info = keyByNote.get(Number(note));
    if (!info) return;
    const u0 = (info.u0_abs != null) ? Number(info.u0_abs) : null;
    const u1 = (info.u1_abs != null) ? Number(info.u1_abs) : null;
    if (!Number.isFinite(u0) || !Number.isFinite(u1)) return;
    const uMin = Math.min(u0, u1);
    const uMax = Math.max(u0, u1);
    computed.set(Number(note), { u0: uMin, u1: uMax, uMid: (uMin + uMax) * 0.5 });
  });
  if (!computed.size) return null;
  let minU = Infinity;
  let maxU = -Infinity;
  computed.forEach(span => {
    if (!Number.isFinite(span.u0) || !Number.isFinite(span.u1)) return;
    minU = Math.min(minU, span.u0, span.u1);
    maxU = Math.max(maxU, span.u0, span.u1);
  });
  const bounds = (minU === Infinity || maxU === -Infinity) ? null : { minU, maxU, span: Math.max(1e-6, maxU - minU) };
  let deltas = [];
  keymapEntries.forEach(entry => {
    const comp = computed.get(Number(entry.note));
    if (!comp) return;
    const delta = comp.uMid - entry.uMid;
    if (Number.isFinite(delta)) deltas.push(delta);
  });
  let stats = null;
  if (deltas.length) {
    const sum = deltas.reduce((a, b) => a + b, 0);
    const mean = sum / deltas.length;
    let min = Infinity, max = -Infinity;
    deltas.forEach(d => { min = Math.min(min, d); max = Math.max(max, d); });
    stats = { mean, min, max, count: deltas.length };
  }
  return { computed, bounds, stats, source: 'world-lanes' };
}
function computeKeymapCalibrationFromScreen() {
  const analysis = computeScreenKeymapAnalysis() || computeWorldKeymapAnalysis();
  if (!analysis || !analysis.computed || !analysis.computed.size) return null;
  const pairs = [];
  keymapEntries.forEach(entry => {
    const comp = analysis.computed.get(Number(entry.note));
    if (!comp) return;
    const x = Number(entry.uMid);
    const y = Number(comp.uMid);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    pairs.push({ x, y, note: Number(entry.note) });
  });
  if (pairs.length < 2) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (const p of pairs) {
    sumX += p.x;
    sumY += p.y;
    sumXX += p.x * p.x;
    sumXY += p.x * p.y;
  }
  const n = pairs.length;
  const denom = (n * sumXX) - (sumX * sumX);
  let slope = 1;
  let offset = 0;
  if (Number.isFinite(denom) && Math.abs(denom) > 1e-8) {
    slope = ((n * sumXY) - (sumX * sumY)) / denom;
    offset = (sumY - (slope * sumX)) / n;
  } else {
    const sorted = pairs.slice().sort((a, b) => a.note - b.note);
    const low = sorted[0];
    const high = sorted[sorted.length - 1];
    const span = high.x - low.x;
    if (Number.isFinite(span) && Math.abs(span) > 1e-6) {
      slope = (high.y - low.y) / span;
      offset = low.y - (low.x * slope);
    }
  }
  if (!Number.isFinite(slope) || !Number.isFinite(offset)) return null;
  let err = 0;
  for (const p of pairs) {
    const pred = (p.x * slope) + offset;
    const d = pred - p.y;
    err += d * d;
  }
  const rms = Math.sqrt(err / Math.max(1, n));
  return { slope, offset, count: n, rms, source: analysis.source || 'unknown' };
}
function maybeComputeKeymapCalibration() {
  if (keymapCalibration) return;
  if (!keymapLoaded || !backboardMesh || !midiKeyMap || !midiKeyMap.size) return;
  const calibration = computeKeymapCalibrationFromScreen();
  if (calibration) {
    keymapCalibration = calibration;
    if (!keymapCalibrationLogged) {
      keymapCalibrationLogged = true;
      console.log('[Keymap] calibration', calibration);
    }
  }
}
window.analyzeBackboardKeymapAlignment = function () {
  const loaded = {
    backboardMesh: !!backboardMesh,
    midiKeyMap: midiKeyMap ? midiKeyMap.size : 0,
    keymapEntries: keymapEntries ? keymapEntries.length : 0
  };
  const analysis = computeScreenKeymapAnalysis() || computeWorldKeymapAnalysis();
  if (!analysis || !analysis.computed || !analysis.computed.size) {
    console.warn('[KeymapAnalysis] missing data: ensure GLB + keymap loaded', loaded);
    return null;
  }
  const a0 = keymapByMidi.get(21);
  const c8 = keymapByMidi.get(108);
  const a0c = analysis.computed.get(21);
  const c8c = analysis.computed.get(108);
  console.log('[KeymapAnalysis] backboardUVBounds', backboardUVBounds);
  console.log('[KeymapAnalysis] keymap bounds', keymapBounds);
  if (analysis.bounds) console.log('[KeymapAnalysis] computed bounds', analysis.bounds, 'source:', analysis.source);
  if (a0 && a0c) {
    console.log('[KeymapAnalysis] A0', { keymap: a0.uMid, screen: a0c.uMid, delta: a0c.uMid - a0.uMid });
  }
  if (c8 && c8c) {
    console.log('[KeymapAnalysis] C8', { keymap: c8.uMid, screen: c8c.uMid, delta: c8c.uMid - c8.uMid });
  }
  if (analysis.stats) console.log('[KeymapAnalysis] uMid delta stats', analysis.stats);
  const calibration = computeKeymapCalibrationFromScreen();
  if (calibration) console.log('[KeymapAnalysis] suggested calibration', calibration);
  return analysis;
};
async function fetchKeymap() {
  try {
    const resp = await fetch(KEYMAP_URL);
    if (!resp.ok) return null;
    const data = await resp.json();
    return { url: KEYMAP_URL, data };
  } catch {
    return null;
  }
}
function loadKeymap() {
  if (keymapPromise) return keymapPromise;
  keymapPromise = fetchKeymap().then(result => {
    if (!result || !result.data) throw new Error('no keymap available');
    const data = result.data;
    keymapEntries.length = 0;
    keymapByMidi.clear();
    keymapIndexByMidi.clear();
    activeKeymapUrl = result.url;
    const keys = (data && Array.isArray(data.keys)) ? data.keys : [];
    keys.forEach(entry => {
      const midi = Number(entry.note);
      if (!Number.isFinite(midi)) return;
      const u0 = Number(entry.u0);
      const u1 = Number(entry.u1);
      const cleanName = (entry.name || '').toString().replace(/^\d+_/, '');
      const uMid = (u0 + u1) * 0.5;
      const item = {
        note: midi,
        u0,
        u1,
        uMid,
        label: cleanName,
        isBlack: cleanName.includes('#')
      };
      keymapEntries.push(item);
      keymapByMidi.set(midi, item);
    });
    updateKeymapBoundsFromEntries();
    keymapULeft = keymapBounds.uMin;
    keymapURight = keymapBounds.uMax;
    applyComputedBackboardUVBounds();
    applyKeymapToKeyByNote();
    rebuildKeymapIndex();
    keymapLoaded = keymapEntries.length > 0;
    jsonKeymapLoaded = keymapLoaded;
    maybeComputeKeymapCalibration();
    if (!keymapLogDone) {
      const a0 = getUMidForMidi(21);
      const c8 = getUMidForMidi(108);
      console.log('[Keymap]', activeKeymapUrl, 'A0 uMid:', a0, 'C8 uMid:', c8, 'orientation:', 'as-authored');
      keymapLogDone = true;
    }
    requestBackboardRedraw();
    return keymapEntries;
  })
    .catch(err => {
      console.warn('Failed to load keymap', KEYMAP_URL, err);
      keymapLoaded = false;
      keymapBounds = { uMin: 0, uMax: 1, uSpan: 1 };
      return [];
    });
  return keymapPromise;
}
loadKeymap();
const panelState = {
  left: { offset: 0, selected: INSTRUMENT_BUTTONS[0].id, tab: INSTRUMENT_TABS[0].id, lastByTab: {}, randomByTab: {}, randomActiveTab: null },
  right: { offset: Math.max(0, INSTRUMENT_BUTTONS.length - 6), selected: INSTRUMENT_BUTTONS[1].id, tab: INSTRUMENT_TABS[0].id, lastByTab: {}, randomByTab: {}, randomActiveTab: null }
};
let dualInstrumentMode = false;
let contractedDualState = null;
function updateContractedInstrumentMode(fitsDual) {
  if (!fitsDual && dualInstrumentMode && !contractedDualState) {
    contractedDualState = {
      left: structuredClone(panelState.left), right: structuredClone(panelState.right),
      leftPlayer: { ...instrumentPlayersBySide.left }, rightPlayer: { ...instrumentPlayersBySide.right }
    };
    toggleInstrumentMode();
    instrumentSlide = { from: 0, to: 0, start: performance.now(), duration: 0 };
  } else if (fitsDual && contractedDualState) {
    const saved = contractedDualState;
    contractedDualState = null;
    Object.assign(panelState.left, saved.left);
    Object.assign(panelState.right, saved.right);
    Object.assign(instrumentPlayersBySide.left, saved.leftPlayer);
    Object.assign(instrumentPlayersBySide.right, saved.rightPlayer);
    if (!dualInstrumentMode) toggleInstrumentMode();
  }
}
function instrumentSlideProgress(now = performance.now()) {
  return sampleInstrumentSlide(instrumentSlide, now);
}
const SINGLE_INSTRUMENT_SIDE = 'left';
let selectedSingleInstrumentId = panelState[SINGLE_INSTRUMENT_SIDE] ? panelState[SINGLE_INSTRUMENT_SIDE].selected : (INSTRUMENT_BUTTONS[0] ? INSTRUMENT_BUTTONS[0].id : null);
function getPanelTabId(panelId) {
  const tab = panelState[panelId] ? panelState[panelId].tab : null;
  return INSTRUMENT_TAB_IDS.has(tab) ? tab : INSTRUMENT_TABS[0].id;
}
function setPanelTabId(panelId, tabId) {
  if (!panelState[panelId]) return INSTRUMENT_TABS[0].id;
  const next = INSTRUMENT_TAB_IDS.has(tabId) ? tabId : INSTRUMENT_TABS[0].id;
  panelState[panelId].tab = next;
  return next;
}
function toggleInstrumentMode() {
  const now = performance.now();
  const from = instrumentSlideProgress(now);
  dualInstrumentMode = !dualInstrumentMode;
  instrumentSlide = { from, to: dualInstrumentMode ? 1 : 0, start: now, duration: prefersReducedMotion() ? 0 : instrumentPanelAnimationDuration };
  closeCategoryPicker();
  if (!dualInstrumentMode) {
    const currentId = instrumentPlayersBySide[SINGLE_INSTRUMENT_SIDE]?.config?.id || panelState[SINGLE_INSTRUMENT_SIDE]?.selected;
    if (currentId) selectedSingleInstrumentId = currentId;
  } else {
    ensureSideInstrumentLoaded('left');
    ensureSideInstrumentLoaded('right');
  }
  updateDisabledKeysForConfig();
  requestBackboardRedraw();
  updateInstrumentMixReadouts();
  return dualInstrumentMode;
}
function getFirstInstrumentIdForTab(tabId) {
  for (const item of INSTRUMENT_LAYOUT) {
    if (getInstrumentTabId(item) === tabId) return item.id;
  }
  return INSTRUMENT_BUTTONS[0] ? INSTRUMENT_BUTTONS[0].id : null;
}
function selectPanelInstrumentForTab(panelId, tabId) {
  if (!panelState[panelId]) return;
  const nextTab = setPanelTabId(panelId, tabId);
  const ps = panelState[panelId];
  if (ps.randomActiveTab === nextTab && ps.randomByTab && ps.randomByTab[nextTab]) {
    ps.selected = ps.randomByTab[nextTab].id;
    void selectCategoryInstrument(panelId, nextTab);
    requestBackboardRedraw();
    return;
  }
  if (!ps.lastByTab) ps.lastByTab = {};
  const nextId = normalizeFxInstrumentId(ps.lastByTab[nextTab] || getFirstInstrumentIdForTab(nextTab));
  if (nextId && ps.selected !== nextId) {
    ps.selected = nextId;
    ps.randomActiveTab = null;
    if (!dualInstrumentMode) {
      selectedSingleInstrumentId = nextId;
    }
    triggerInstrumentButton(nextId, panelId);
  }
  requestBackboardRedraw();
}
const BACKBOARD_VIEW_MODES = ['record-mode', 'playback-mode'];
let backboardViewMode = 'record-mode';
try { window.backboardViewMode = backboardViewMode; } catch { }
function setBackboardViewMode(mode) {
  const next = String(mode || '').toLowerCase();
  backboardViewMode = BACKBOARD_VIEW_MODES.includes(next) ? next : 'record-mode';
  try { window.backboardViewMode = backboardViewMode; } catch { }
  requestBackboardRedraw();
  return backboardViewMode;
}
function toggleBackboardViewMode() {
  return setBackboardViewMode(backboardViewMode === 'record-mode' ? 'playback-mode' : 'record-mode');
}
try {
  window.setBackboardViewMode = setBackboardViewMode;
  window.toggleBackboardViewMode = toggleBackboardViewMode;
} catch { }
let panelHitRects = [];
let panelHover = null;
let lastBackboardPickLogMs = 0;
let backboardClickPanel = null;
let backboardPointerDown = false;
let backboardUvSampleLogged = false;
// Backboard UV orientation correction (detect if UV island is rotated/flipped)
// backboardUVCorrection: per-axis correction detected at load time
// { swap:bool, mirrorU:bool, mirrorV:bool }
let backboardUVCorrection = { swap: false, mirrorU: false, mirrorV: false };
// Backboard world-space horizontal span (used to derive per-key lanes)
let backboardHorizAxis = 'x';
let backboardWorldSpan = { min: 0, max: 1, span: 1 };
let computedBackboardUVBounds = null;
// Backboard UV bounds (uMin/uMax/vMin/vMax) used to crop the canvas texture to the
// mesh UV island so drawings are 1:1 and not stretched.
let backboardUVBounds = { uMin: 0, uMax: 1, vMin: 0, vMax: 1, uSpan: 1, vSpan: 1 };
let keyByNote = new Map();
let jsonKeymapLoaded = false;
let keymapULeft = 0;
let keymapURight = 1;
let RAYCAST_KEYMAP_READY = false;
const activeNotes = new Map(); // note -> { velocity, tOn }
const activeNoteSet = new Set(); // stores MIDI note numbers currently held down
const codeToMidiDown = new Map(); // ev.code -> latched midi number
const PERSISTENT_HIGHLIGHTS = []; // C2

// Debug lane guide toggle


const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
function isBlackNoteByNumber(n) { return BLACK_PCS.has(n % 12); }



// Draw a left->right UV gradient (red@0, green@0.5, blue@1) for debugging UV mapping


// V mapping constants for backboard "island" (local v in [0,1] maps into this UV range)
const V_MIN = 0.442326;
const V_MAX = 0.557674;
// 0.115348
const BACKBOARD_FLIP_V = false;

// Map backboard mesh to screen-space rect for DOM overlays (instrument picker)
function getBackboardScreenRect() {
  const target = screenPlane || backboardMesh;
  if (!target || !renderer || !cam) return null;
  const geom = target.geometry;
  if (!geom) return null;
  try { if (!geom.boundingBox) geom.computeBoundingBox(); } catch { }
  const bb = geom.boundingBox;
  if (!bb) return null;
  const min = bb.min, max = bb.max;
  const corners = [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z)
  ];
  const domRect = renderer.domElement.getBoundingClientRect();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of corners) {
    const v = c.clone();
    try { v.applyMatrix4(target.matrixWorld); } catch { }
    try { v.project(cam); } catch { }
    const x = (v.x * 0.5 + 0.5) * domRect.width + domRect.left;
    const y = (-v.y * 0.5 + 0.5) * domRect.height + domRect.top;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null;
  return { x: minX, y: minY, w: Math.max(0, maxX - minX), h: Math.max(0, maxY - minY) };
}


function updateInstrumentPickerPosition() {
  if (!instrumentPickerEl) return;
  const rect = getBackboardScreenRect();
  if (!rect) {
    instrumentPickerEl.style.opacity = '0';
    return;
  }
  instrumentPickerEl.style.opacity = '1';
  instrumentPickerEl.style.position = 'fixed';
  instrumentPickerEl.style.left = `${rect.x}px`;
  instrumentPickerEl.style.top = `${rect.y}px`;
  instrumentPickerEl.style.width = `${rect.w}px`;
  instrumentPickerEl.style.maxWidth = `${rect.w}px`;
  instrumentPickerEl.style.transform = 'translateY(0)';
  instrumentPickerEl.style.flexDirection = 'row';
  instrumentPickerEl.style.flexWrap = 'wrap';
  instrumentPickerEl.style.justifyContent = 'center';
  instrumentPickerEl.style.alignItems = 'center';
  // Avoid thrashing layout if unchanged
  const eps = 0.5;
  if (Math.abs(lastInstrumentPickerRect.x - rect.x) > eps ||
    Math.abs(lastInstrumentPickerRect.y - rect.y) > eps ||
    Math.abs(lastInstrumentPickerRect.w - rect.w) > eps ||
    Math.abs(lastInstrumentPickerRect.h - rect.h) > eps) {
    lastInstrumentPickerRect = rect;
  }
}

// Convert a local v (0..1 within the backboard island) into canvas Y pixels


// Convert an absolute UV v (0..1) into canvas Y pixels
function vAbsToYPx(vAbs, H) {
  return (1.0 - vAbs) * H; // y = (1 - v) * H
}

function computeBackboardUVBoundsFromGeometry(geom) {
  if (!geom || !geom.attributes || !geom.attributes.uv) return null;
  const uvAttr = geom.attributes.uv;
  const count = uvAttr.count || 0;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < count; i++) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (minU === Infinity || minV === Infinity || maxU === -Infinity || maxV === -Infinity) return null;
  if (!Number.isFinite(minU) || !Number.isFinite(maxU) || (maxU - minU) < 1e-6) { minU = 0; maxU = 1; }
  if (!Number.isFinite(minV) || !Number.isFinite(maxV) || (maxV - minV) < 1e-6) { minV = 0; maxV = 1; }
  return {
    uMin: minU,
    uMax: maxU,
    vMin: minV,
    vMax: maxV,
    uSpan: Math.max(1e-6, maxU - minU),
    vSpan: Math.max(1e-6, maxV - minV)
  };
}

function applyComputedBackboardUVBounds() {
  const base = computedBackboardUVBounds || { uMin: 0, uMax: 1, vMin: 0, vMax: 1 };
  const uSpan = Math.max(1e-6, base.uMax - base.uMin);
  const vSpan = Math.max(1e-6, base.vMax - base.vMin);
  backboardUVBounds = {
    uMin: base.uMin,
    uMax: base.uMax,
    vMin: base.vMin,
    vMax: base.vMax,
    uSpan,
    vSpan
  };
}

function logBackboardUvSamples(geom, sampleCount) {
  if (!geom || !geom.attributes || !geom.attributes.uv) return;
  const uvAttr = geom.attributes.uv;
  const count = uvAttr.count || 0;
  if (!count) return;
  const step = Math.max(1, Math.floor(count / Math.max(1, sampleCount)));
  const samples = [];
  for (let i = 0; i < count && samples.length < sampleCount; i += step) {
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
    samples.push({ u: Number(u.toFixed(4)), v: Number(v.toFixed(4)) });
  }
  if (samples.length) {
    console.log('[BackboardUV] sample uv', samples);
  }
}

// Simple UV test card
function drawUvTestCard(ctx, W, H) {
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 1;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * W;
    const y = (i / steps) * H;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.fillStyle = '#0f0';
  ctx.font = `${Math.max(16, Math.round(H * 0.05))}px monospace`;
  ctx.fillText('TOP', W * 0.45, H * 0.08);
  ctx.fillText('BOTTOM', W * 0.38, H * 0.95);
  ctx.fillText('(0,0)', 8, H - 8);
  ctx.fillText('(1,1)', W - 70, 20);
}

function createBackboardCanvas(aspect) {
  // IMPORTANT: This locks backboard canvas resolution to the measured surface aspect.
  // Do not resize this canvas after texture creation; changes will break UV mapping.
  if (backboardCanvas) return; // already created; do not resize
  const baseH = BACKBOARD_BASE_HEIGHT;
  const targetW = Math.round((baseH * aspect) / 64) * 64;
  backboardCssW = Math.max(64, targetW);
  backboardCssH = baseH;
  backboardCanvas = document.createElement('canvas');
  backboardCanvas.width = backboardCssW;
  backboardCanvas.height = backboardCssH;
  backboardCanvas.id = 'uiDebugCanvas';
  backboardCanvas.style.display = 'none'; // keep the duplicated UI canvas hidden

  backboardCtx = backboardCanvas.getContext('2d');
  backboardTexture = new THREE.CanvasTexture(backboardCanvas);
  try { backboardTexture.colorSpace = THREE.SRGBColorSpace; } catch { try { backboardTexture.encoding = THREE.sRGBEncoding; } catch { } }
  try { backboardTexture.flipY = false; } catch { }
  backboardTexture.needsUpdate = true;

  // Aggressive debug draw
  const ctx = backboardCtx;
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(0, 0, backboardCssW, backboardCssH);
  ctx.strokeStyle = '#0ff';
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, backboardCssW - 20, backboardCssH - 20);
  ctx.fillStyle = '#000';
  ctx.font = '72px Arial Black, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TOP', backboardCssW / 2, 90);
  ctx.fillText('BOTTOM', backboardCssW / 2, backboardCssH - 60);
  backboardTexture.needsUpdate = true;
}

function uvToCanvasPx(uv) {
  if (!backboardUVBounds || !backboardCanvas) return null;
  const bounds = backboardUVBounds || { uMin: 0, uMax: 1, vMin: 0, vMax: 1 };
  const uSpan = bounds.uSpan || (bounds.uMax - bounds.uMin) || 1;
  const vSpan = bounds.vSpan || (bounds.vMax - bounds.vMin) || 1;
  const padU = Math.abs(uSpan) * 0.01;
  const padV = Math.abs(vSpan) * 0.01;
  const uMin = bounds.uMin + padU;
  const uMax = bounds.uMax - padU;
  const vMin = bounds.vMin + padV;
  const vMax = bounds.vMax - padV;
  const clampU = Math.min(Math.max(uv.x, uMin), uMax);
  const clampV = Math.min(Math.max(uv.y, vMin), vMax);
  const uNorm = (clampU - bounds.uMin) / Math.max(1e-6, uSpan);
  const vNorm = (clampV - bounds.vMin) / Math.max(1e-6, vSpan);
  if (!isFinite(uNorm) || !isFinite(vNorm)) return null;
  try { window.BACKBOARD_FLIP_V = window.BACKBOARD_FLIP_V ?? BACKBOARD_FLIP_V; } catch { }
  const flipV = (typeof window !== 'undefined' && typeof window.BACKBOARD_FLIP_V !== 'undefined') ? !!window.BACKBOARD_FLIP_V : BACKBOARD_FLIP_V;
  const vNorm2 = flipV ? (1 - vNorm) : vNorm;
  const px = uNorm * backboardCssW;
  const py = vNorm2 * backboardCssH;
  return { px, py };
}

const surfaceHitNormalMatrix = new THREE.Matrix3();
const surfaceToCameraVec = new THREE.Vector3();

function isSurfaceHitFrontFacing(hit) {
  if (!hit || !hit.face || !hit.object || !cam) return false;
  surfaceHitNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
  const worldNormal = hit.face.normal.clone().applyMatrix3(surfaceHitNormalMatrix).normalize();
  surfaceToCameraVec.copy(cam.position).sub(hit.point);
  return worldNormal.dot(surfaceToCameraVec) > 0;
}

function isDescendantOf(target, object) {
  if (!target || !object) return false;
  let cur = object;
  while (cur) {
    if (cur === target) return true;
    cur = cur.parent;
  }
  return false;
}

function getFrontFacingSurfaceHit(target, clientX, clientY) {
  if (!target || !canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
  pointer.set(nx, ny);
  raycaster.setFromCamera(pointer, cam);
  const hits = root ? raycaster.intersectObject(root, true) : raycaster.intersectObject(target, true);
  if (!hits.length) return null;
  const hit = usingPianoShapeTester ? hits.find(candidate => {
    for (let object = candidate.object; object; object = object.parent) if (!object.visible) return false;
    const clip = backboardMesh?.userData?.testerShapeClip;
    return !clip || !isDescendantOf(backboardMesh, candidate.object)
      || (candidate.point.x >= clip.left && candidate.point.x <= clip.right);
  }) : hits[0];
  if (!hit) return null;
  if (!hit.face || !hit.object) return null;
  if (!isDescendantOf(target, hit.object)) return null;
  if (!isSurfaceHitFrontFacing(hit)) return null;
  return hit;
}



function raycastBackboardForUv(clientX, clientY) {
  const target = backboardMesh || screenPlane;
  const hit = getFrontFacingSurfaceHit(target, clientX, clientY);
  if (!hit || !hit.uv) return null;
  return hit.uv.clone ? hit.uv.clone() : { x: hit.uv.x, y: hit.uv.y };
}

function setBackboardDebug(uv) {
  if (!backboardClickPanel) return;
  if (!uv) {
    backboardClickPanel.textContent = 'backboard: none';
    return;
  }
  const pt = uvToCanvasPx(uv);
  const px = pt ? pt.px.toFixed(1) : 'n/a';
  const py = pt ? pt.py.toFixed(1) : 'n/a';
  backboardClickPanel.textContent = `backboard hit\nu:${uv.x.toFixed(4)} v:${uv.y.toFixed(4)}\npx:${px} py:${py}`;
}

function hitTestPanelUI(uv) {
  const pt = uvToCanvasPx(uv);
  if (!pt) return null;
  for (const hit of panelHitRects) {
    if (hit.type !== 'instrument-mode') continue;
    const r = hit.rect;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) return hit;
  }
  for (const hit of panelHitRects) {
    if (hit.type !== 'divider') continue;
    const r = hit.rect;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      return hit;
    }
  }
  for (const hit of panelHitRects) {
    if (hit.type === 'divider') continue;
    const r = hit.rect;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      return hit;
    }
  }
  return null;
}

function raycastTopPadForUv(clientX, clientY) {
  if (!topPadMesh) return null;
  const hit = getFrontFacingSurfaceHit(topPadMesh, clientX, clientY);
  if (!hit || !hit.uv) return null;
  return hit.uv.clone ? hit.uv.clone() : { x: hit.uv.x, y: hit.uv.y };
}

let musicTopPadCursor = '';
let musicInstrumentCursor = '';
function applyMusicCursor() {
  if (!canvas) return;
  const cursor = qwertyDividerDragging || qwertyGroupDragging ? 'ew-resize' : (musicTopPadCursor || musicInstrumentCursor);
  if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
}

function updateTopPadHover(clientX, clientY, pointerEvent = null) {
  if (!topPadMesh || !topPadCanvas) return;
  const uv = raycastTopPadForUv(clientX, clientY);
  if (!uv) {
    musicTopPadCursor = '';
    trackTitleController?.setHover(null);
    try { topPadVideo.ui?.clearHoverPreview?.(); } catch { }
    try { trackVideo.ui?.clearHoverPreview?.(); } catch { }
    if (topPadHoverCell) {
      topPadHoverCell = null;
      renderTopPadGrid();
    }
    if (topPadHoverUi) {
      topPadHoverUi = null;
      renderTopPadGrid();
    }
    if (topPadVideo.hoverThumb) {
      topPadVideo.hoverThumb = false;
      stopTopPadPreview();
    }
    return;
  }
  let u = (uv.x * topPadUvRemap.repeatU) + topPadUvRemap.offsetU;
  let v = (uv.y * topPadUvRemap.repeatV) + topPadUvRemap.offsetV;
  if (topPadUvRemap.swap) {
    const tmp = u;
    u = v;
    v = tmp;
  }
  if (topPadUvRemap.mirrorU) u = 1 - u;
  if (topPadUvRemap.mirrorV) v = 1 - v;
  const clampedU = Math.max(0, Math.min(1, u));
  const clampedV = Math.max(0, Math.min(1, v));
  const pt = { px: clampedU * topPadCanvas.width, py: clampedV * topPadCanvas.height };
  if (topPadVideo.mode === 'playing' && topPadVideo.controlsRect && topPadVideo.ui) {
    const cr = topPadVideo.controlsRect;
    topPadVideo.ui.setViewportRectProvider(() => ({
      left: 0,
      top: 0,
      width: Math.max(1, Math.round(cr.w)),
      height: Math.max(1, Math.round(cr.h))
    }));
    topPadVideo.ui.handlePointerMove?.({ canvasX: pt.px - cr.x, canvasY: pt.py - cr.y, type: 'pointermove', buttons: pointerEvent?.buttons, button: pointerEvent?.button, pointerType: pointerEvent?.pointerType }, { canvasWidth: cr.w, canvasHeight: cr.h });
  }
  if (!musicWelcome && topPadVideo.mode === 'idle' && trackVideo.ui && topPadVideo.controlsRect) {
    const cr = topPadVideo.controlsRect;
    trackVideo.ui.setViewportRectProvider(() => ({
      left: 0,
      top: 0,
      width: Math.max(1, Math.round(cr.w)),
      height: Math.max(1, Math.round(cr.h))
    }));
    trackVideo.ui.handlePointerMove?.({ canvasX: pt.px - cr.x, canvasY: pt.py - cr.y, type: 'pointermove', buttons: pointerEvent?.buttons, button: pointerEvent?.button, pointerType: pointerEvent?.pointerType }, { canvasWidth: cr.w, canvasHeight: cr.h });
  }
  if (showTopPadGrid) {
    const col = Math.floor(clampedU * TOPPAD_GRID_COLS);
    const row = Math.floor(clampedV * TOPPAD_GRID_ROWS);
    const next = { col: Math.max(0, Math.min(TOPPAD_GRID_COLS - 1, col)), row: Math.max(0, Math.min(TOPPAD_GRID_ROWS - 1, row)) };
    if (!topPadHoverCell || topPadHoverCell.col !== next.col || topPadHoverCell.row !== next.row) {
      topPadHoverCell = next;
      renderTopPadGrid();
    }
  } else if (topPadHoverCell) {
    topPadHoverCell = null;
    renderTopPadGrid();
  }
  let nextUi = null;
  if (topPadUiRects && topPadUiRects.speedButtons && topPadUiRects.speedButtons.length) {
    for (let i = 0; i < topPadUiRects.speedButtons.length; i++) {
      const r = topPadUiRects.speedButtons[i];
      if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
        nextUi = { type: 'speed', index: i };
        break;
      }
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.gridToggle) {
    const r = topPadUiRects.gridToggle;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      nextUi = { type: 'gridToggle' };
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.sunilCircle) {
    const c = topPadUiRects.sunilCircle;
    const dx = pt.px - c.x;
    const dy = pt.py - c.y;
    if ((dx * dx + dy * dy) <= (c.r * c.r)) nextUi = { type: 'sunil-video' };
  }
  if (!nextUi && topPadUiRects && topPadUiRects.trackCircles && topPadUiRects.trackCircles.length) {
    for (let i = 0; i < topPadUiRects.trackCircles.length; i++) {
      const c = topPadUiRects.trackCircles[i];
      const dx = pt.px - c.x;
      const dy = pt.py - c.y;
      if ((dx * dx + dy * dy) <= (c.r * c.r)) {
        nextUi = { type: 'track', index: i };
        break;
      }
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.playRect) {
    const r = topPadUiRects.playRect;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      nextUi = { type: 'play' };
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.stopRect) {
    const r = topPadUiRects.stopRect;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      nextUi = { type: 'stop' };
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.speedCircle) {
    const r = topPadUiRects.speedCircle;
    if (pt.px >= r.x && pt.px <= r.x + r.w && pt.py >= r.y && pt.py <= r.y + r.h) {
      nextUi = { type: 'speed-circle' };
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.syncSlider) {
    const r = topPadUiRects.syncSlider;
    if (isTopPadSliderHit(pt.px, pt.py, r)) {
      nextUi = { type: 'sync-slider' };
    }
  }
  if (!nextUi && topPadUiRects && topPadUiRects.volumeSlider) {
    const r = topPadUiRects.volumeSlider;
    if (isTopPadSliderHit(pt.px, pt.py, r)) {
      nextUi = { type: 'volume-slider' };
    }
  }
  if ((!topPadHoverUi && nextUi) || (topPadHoverUi && (!nextUi || topPadHoverUi.type !== nextUi.type || topPadHoverUi.index !== nextUi.index))) {
    topPadHoverUi = nextUi;
    trackTitleController?.setHover(nextUi?.type === 'track' ? MUSIC_TRACK_NAMES[TRACK_ICON_KEYS[nextUi.index]] : null);
    renderTopPadGrid();
  }
  if (topPadVideo.hoverThumb) {
    topPadVideo.hoverThumb = false;
    stopTopPadPreview();
  }
  if (canvas) {
    let playerControlHit = false;
    const activeUi = topPadVideo.mode === 'playing' ? topPadVideo.ui : (trackVideo.active ? trackVideo.ui : null);
    const cr = topPadVideo.controlsRect;
    if (activeUi && cr && pt.px >= cr.x && pt.px <= cr.x + cr.w && pt.py >= cr.y && pt.py <= cr.y + cr.h) {
      const hit = activeUi.inspectPointerEvent?.({ canvasX: pt.px - cr.x, canvasY: pt.py - cr.y }, { canvasWidth: cr.w, canvasHeight: cr.h });
      playerControlHit = !!hit?.handled;
    }
    // The video image itself is not a button. Restrict the hand cursor to a
    // real player control or a top-pad control so it cannot flicker hand/arrow
    // while the camera is being focused.
    musicTopPadCursor = (nextUi || playerControlHit) ? 'pointer' : '';
  }
}

function drawBackboardDebugGrid(ctx, W, H) {
  const cols = 24;
  const rows = 12;
  const cellW = W / cols;
  const cellH = H / rows;
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 200, 255, 0.35)';
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    const x = c * cellW;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = r * cellH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 220, 120, 0.9)';
  ctx.font = `${Math.max(14, Math.round(cellH * 0.6))}px "Source Sans 3", system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('TL', 6, 6);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('TR', W - 6, 6);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('BL', 6, H - 6);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('BR', W - 6, H - 6);
  ctx.restore();
}

function updateInstrumentHover(clientX, clientY) {
  if (qwertyDividerDragging) {
    if (panelHover !== 'qwerty:divider') {
      panelHover = 'qwerty:divider';
      requestBackboardRedraw();
    }
    musicInstrumentCursor = 'ew-resize';
    return;
  }
  const uv = raycastBackboardForUv(clientX, clientY);
  const hit = uv ? hitTestPanelUI(uv) : null;
  if (uv) {
    const pt = uvToCanvasPx(uv);
    const now = performance.now();
    if (pt && (now - lastBackboardPickLogMs) >= 200) {
      lastBackboardPickLogMs = now;
      const bounds = backboardUVBounds || { uMin: 0, vMin: 0, uSpan: 1, vSpan: 1 };
      const nx = (uv.x - bounds.uMin) / Math.max(1e-6, bounds.uSpan || 1);
      const ny = (uv.y - bounds.vMin) / Math.max(1e-6, bounds.vSpan || 1);
      const u = Number(uv.x).toFixed(4);
      const v = Number(uv.y).toFixed(4);
      const px = Number(pt.px).toFixed(1);
      const py = Number(pt.py).toFixed(1);
      const nxClamped = Math.min(Math.max(nx, 0), 1).toFixed(4);
      const nyClamped = Math.min(Math.max(ny, 0), 1).toFixed(4);
      console.log('[BackboardPick]', `uv=${u},${v}`, `nx=${nxClamped},${nyClamped}`, `px=${px},${py}`, bounds, 'hover=', hit ? hit.key : 'none');
    }
  }
  const nextHover = hit ? hit.key : null;
  if (nextHover !== panelHover) {
    panelHover = nextHover;
    requestBackboardRedraw();
  }
  if (canvas) {
    if (hit && (hit.type === 'divider' || hit.type === 'group-handle')) {
      musicInstrumentCursor = 'ew-resize';
    } else if (hit && hit.type === 'piano-shift') {
      musicInstrumentCursor = 'pointer';
    } else if (hit) {
      musicInstrumentCursor = 'pointer';
    } else {
      musicInstrumentCursor = '';
    }
  }
}

function updateQwertyZoneHover(nowMs) {
  const now = (typeof nowMs === 'number') ? nowMs : performance.now();
  const dt = Math.max(0, (now - (qwertyZoneHoverLastMs || now)) / 1000);
  qwertyZoneHoverLastMs = now;
  const target = {
    divider: (panelHover === 'qwerty:divider' || qwertyDividerDragging) ? 1 : 0,
    left: (panelHover === 'qwerty:group:left' || panelHover === 'qwerty:handle:left') ? 1 : 0,
    right: (panelHover === 'qwerty:group:right' || panelHover === 'qwerty:handle:right') ? 1 : 0
  };
  const speed = 14;
  let needsMore = false;
  ['divider', 'left', 'right'].forEach(key => {
    const cur = qwertyZoneHover[key] || 0;
    let next = cur;
    if (target[key] === 1) {
      next = 1;
    } else {
      next = cur + (target[key] - cur) * Math.min(1, dt * speed);
      if (next < 0.02) next = 0;
    }
    qwertyZoneHover[key] = next;
    if (next > 0.02) needsMore = true;
  });
  if (needsMore) requestBackboardRedraw();
}

function createTopPadCanvas(aspect = 1) {
  if (topPadCanvas) return;
  const width = 2048;
  const height = Math.max(320, Math.round(width / Math.max(0.1, aspect)));
  topPadCanvas = document.createElement('canvas');
  topPadCanvas.width = width;
  topPadCanvas.height = height;
  topPadCtx = topPadCanvas.getContext('2d');
  topPadTexture = new THREE.CanvasTexture(topPadCanvas);
  try { topPadTexture.colorSpace = THREE.SRGBColorSpace; } catch { try { topPadTexture.encoding = THREE.sRGBEncoding; } catch { } }
  try { topPadTexture.flipY = false; } catch { }
  topPadTexture.needsUpdate = true;
  renderTopPadGrid();
}

function remapTextureToUvBounds(mesh, texture) {
  if (!mesh || !mesh.geometry || !texture) return;
  const uv = mesh.geometry.attributes && mesh.geometry.attributes.uv;
  if (!uv || uv.count < 1) return;
  const pos = mesh.geometry.attributes && mesh.geometry.attributes.position;
  let umin = 1, vmin = 1, umax = 0, vmax = 0;
  let iMinX = 0, iMaxX = 0, iMinY = 0, iMaxY = 0, iMinZ = 0, iMaxZ = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (u < umin) umin = u;
    if (u > umax) umax = u;
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
    if (pos) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (x < minX) { minX = x; iMinX = i; }
      if (x > maxX) { maxX = x; iMaxX = i; }
      if (y < minY) { minY = y; iMinY = i; }
      if (y > maxY) { maxY = y; iMaxY = i; }
      if (z < minZ) { minZ = z; iMinZ = i; }
      if (z > maxZ) { maxZ = z; iMaxZ = i; }
    }
  }
  if (!PIANO_ONLY && TOPPAD_UV_OVERRIDE && Number.isFinite(TOPPAD_UV_OVERRIDE.umin) && Number.isFinite(TOPPAD_UV_OVERRIDE.umax) &&
    Number.isFinite(TOPPAD_UV_OVERRIDE.vmin) && Number.isFinite(TOPPAD_UV_OVERRIDE.vmax)) {
    umin = TOPPAD_UV_OVERRIDE.umin;
    umax = TOPPAD_UV_OVERRIDE.umax;
    vmin = TOPPAD_UV_OVERRIDE.vmin;
    vmax = TOPPAD_UV_OVERRIDE.vmax;
  }
  const ur = Math.max(1e-4, umax - umin);
  const vr = Math.max(1e-4, vmax - vmin);
  const repeatU = 1 / ur;
  const repeatV = 1 / vr;
  const offsetU = -umin / ur;
  const offsetV = -vmin / vr;
  let swap = false;
  let mirrorU = false;
  let mirrorV = false;
  if (pos && pos.count >= 2) {
    const spans = [
      { axis: 'X', span: Math.abs(maxX - minX), iMin: iMinX, iMax: iMaxX },
      { axis: 'Y', span: Math.abs(maxY - minY), iMin: iMinY, iMax: iMaxY },
      { axis: 'Z', span: Math.abs(maxZ - minZ), iMin: iMinZ, iMax: iMaxZ },
    ].sort((a, b) => b.span - a.span);
    const widthAxis = spans[0];
    const heightAxis = spans[1];
    const uAtMinW = uv.getX(widthAxis.iMin);
    const uAtMaxW = uv.getX(widthAxis.iMax);
    mirrorU = (uAtMaxW < uAtMinW);
    const vAtMinH = uv.getY(heightAxis.iMin);
    const vAtMaxH = uv.getY(heightAxis.iMax);
    mirrorV = (vAtMaxH < vAtMinH);
    const du = Math.abs(uAtMaxW - uAtMinW);
    const dv = Math.abs(uv.getY(widthAxis.iMax) - uv.getY(widthAxis.iMin));
    swap = (dv > du);
  }
  if (isFinite(topPadSurfaceAspect) && topPadSurfaceAspect > 0) {
    const uvAspect = ur / vr;
    const invUvAspect = 1 / Math.max(1e-6, uvAspect);
    swap = (Math.abs(invUvAspect - topPadSurfaceAspect) < Math.abs(uvAspect - topPadSurfaceAspect));
  }
  if (TOPPAD_FORCE_SWAP) swap = true;
  if (!topPadUvDebugLogged) {
    topPadUvDebugLogged = true;
    console.log('[TopPad] UV bounds', { umin, umax, vmin, vmax, ur, vr, swap, mirrorU, mirrorV, surfaceAspect: topPadSurfaceAspect });
  }
  let repU = repeatU;
  let repV = repeatV;
  let offU = offsetU;
  let offV = offsetV;
  if (swap) {
    const tmpR = repU; repU = repV; repV = tmpR;
    const tmpO = offU; offU = offV; offV = tmpO;
  }
  if (mirrorU) {
    repU = -repU;
    offU = 1 - offU;
  }
  if (TOPPAD_FORCE_MIRROR_V) mirrorV = !mirrorV;
  if (mirrorV) {
    repV = -repV;
    offV = 1 - offV;
  }
  texture.repeat.set(repU, repV);
  texture.offset.set(offU, offV);
  topPadUvRemap = { repeatU, repeatV, offsetU, offsetV, swap, mirrorU, mirrorV };
  texture.needsUpdate = true;
}

const MUSIC_SCREEN_THEME = { bg: '#082d1c', fg: '#e1efdf', accent: '#f45aab', bgAlpha: 1 };
const MUSIC_PLAYER_THEME = { bg: '#041b13', fg: '#ffa3d8', accent: '#ff8acf', rail: '#91b7a4', railOutline: '#03130c', bgAlpha: 1 };
const recorderPreviewImage = new Image();
recorderPreviewImage.crossOrigin = 'anonymous';
recorderPreviewImage.decoding = 'async';
recorderPreviewImage.onload = () => { if (!musicPageDisposed) renderTopPadGrid(); };
if (!PIANO_ONLY) recorderPreviewImage.src = assetUrl('../assets/svg/music-record-layout.png');

// Standalone piano: the song chooser and its pick / return animation. Timing and
// text rules live in music-piano-picker.mjs; this only paints them.
const pickerTimeline = createPickerTimeline({ reduced: () => prefersReducedMotion() });
const pickerPrompt = createPromptText({ reduced: () => prefersReducedMotion() });
let pickerSnap = null, pickerSnapKey = null, pickerPickedTitle = null;
function pickerNeedsFrames() {
  return PIANO_ONLY && (pickerTimeline.busy() || pickerPrompt.busy(performance.now()));
}
// Keep a recent clean picture of the song (no controls) so the return can fade it out
// after the video has stopped.
let pickerSnapMs = 0;
function refreshPickerSnapshot(rect) {
  const now = performance.now();
  if (now - pickerSnapMs < 400 && pickerSnapKey === pickerTimeline.key) return;
  pickerSnapMs = now;
  if (!pickerSnap) pickerSnap = document.createElement('canvas');
  pickerSnap.width = Math.max(1, Math.round(rect.w)); pickerSnap.height = Math.max(1, Math.round(rect.h));
  try { pickerSnap.getContext('2d').drawImage(topPadCanvas, rect.x, rect.y, rect.w, rect.h, 0, 0, pickerSnap.width, pickerSnap.height); pickerSnapKey = pickerTimeline.key; } catch { }
}
function updatePickerFrame(now) {
  pickerTimeline.setActive(!musicWelcome, now, currentTrackKey);
  const f = pickerTimeline.sample(now);
  if (!musicWelcome && f.direction === 1 && f.t <= 1) pickerSnapKey = null;
  const picked = !musicWelcome ? MUSIC_TRACK_NAMES[currentTrackKey] : null;
  const hovered = f.interactive && topPadHoverUi?.type === 'track' ? MUSIC_TRACK_NAMES[TRACK_ICON_KEYS[topPadHoverUi.index]] : null;
  pickerPrompt.request(picked || hovered, now, { force: picked !== pickerPickedTitle });
  pickerPickedTitle = picked;
  return f;
}
function drawPickerSnapshot(ctx, W, H, rect, f) {
  if (!pickerSnap || pickerSnapKey !== f.key || f.videoAlpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = f.videoAlpha;
  ctx.drawImage(pickerSnap, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}
function drawPianoOnlySongs(ctx, W, H, f) {
  const rest = layoutPianoPicker(W, H, TRACK_ICON_KEYS.length);
  const selectedIndex = f.key ? TRACK_ICON_KEYS.indexOf(f.key) : -1;
  const icons = pickerIcons(rest, f, selectedIndex, W, H);
  topPadUiRects = { speedButtons: [], playRect: null, stopRect: null, speedCircle: null, trackCircles: [], gridToggle: null, instrumentModeToggle: null, syncSlider: null, volumeSlider: null, sunilCircle: null };
  topPadUiRects.trackCircles = icons.map(c => ({ x: f.interactive ? c.x : -1e6, y: c.y, r: c.r }));
  if (!f.picker) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = MUSIC_SCREEN_THEME.fg;
  // The fading video sits under everything the picker paints.
  ctx.globalAlpha = f.textAlpha;
  ctx.font = `500 ${Math.round(H * .09)}px "Segoe UI", sans-serif`;
  ctx.fillText(PICKER_TEXT.heading, W / 2, H * .115, W * .9);
  ctx.globalAlpha = 1;
  icons.forEach((c, index) => {
    const key = TRACK_ICON_KEYS[index];
    const hover = f.interactive && topPadHoverUi?.type === 'track' && topPadHoverUi.index === index;
    withMusicCanvasState(ctx, () => {
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rotation);
      drawMusicTrackIcon(ctx, { x: 0, y: 0, r: c.r * (hover ? 1.04 : 1), alpha: c.alpha }, {
        image: topPadIconImages[index], hover, color: TRACK_ICON_STROKES[key], drawImage: safeDrawImage
      });
    });
  });
  const line = pickerPrompt.sample(performance.now());
  ctx.fillStyle = MUSIC_SCREEN_THEME.fg;
  ctx.font = `400 ${Math.round(H * .068)}px "Segoe UI", sans-serif`;
  if (line.text) { ctx.globalAlpha = f.promptAlpha * line.alpha; ctx.fillText(line.text, W / 2, H * .91, W * .94); }
  if (line.incoming) { ctx.globalAlpha = f.promptAlpha * line.incomingAlpha; ctx.fillText(line.incoming, W / 2, H * .91, W * .94); }
  ctx.restore();
}

// The bottom strip always shows. The top bar covers the video, so it fades while a song plays.
function drawPianoOnlyControls(ctx, source, video, playing) {
  const { width: W, height: H } = source;
  const stripY = Math.min(video.h, H * (1 - PIANO_ONLY_SCREEN.controlsRatio));
  ctx.drawImage(source, 0, stripY, W, H - stripY, 0, stripY, W, H - stripY);
  const idleMs = performance.now() - lastMusicVideoControlsActivityTs;
  const alpha = playing ? Math.max(0, Math.min(1, (2600 - idleMs) / 400)) : 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.drawImage(source, 0, 0, W, stripY, 0, 0, W, stripY);
  ctx.restore();
}

function renderTopPadGrid() {
  if (!topPadCanvas || !topPadCtx || !topPadTexture) return;
  const ctx = topPadCtx;
  const W = topPadCanvas.width;
  const H = topPadCanvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = MUSIC_SCREEN_THEME.bg;
  ctx.fillRect(0, 0, W, H);
  const cellW = W / TOPPAD_GRID_COLS;
  const cellH = H / TOPPAD_GRID_ROWS;
  const videoProgress = musicVideoLayoutProgress();
  const zones = layoutMusicVideoZones(W, H, videoProgress);
  const { leftW, midW, rightX } = zones;
  ctx.fillStyle = MUSIC_SCREEN_THEME.bg;
  ctx.fillRect(0, 0, leftW, H);
  ctx.fillStyle = MUSIC_SCREEN_THEME.bg;
  ctx.fillRect(leftW, 0, midW, H);
  ctx.fillStyle = MUSIC_SCREEN_THEME.bg;
  ctx.fillRect(rightX, 0, W - rightX, H);
  if (showTopPadGrid) {
    ctx.strokeStyle = 'rgba(210, 210, 210, 0.35)';
    ctx.lineWidth = 2;
    for (let c = 0; c <= TOPPAD_GRID_COLS; c++) {
      const x = c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let r = 0; r <= TOPPAD_GRID_ROWS; r++) {
      const y = r * cellH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }
  const midRect = {
    x: leftW,
    y: 0,
    w: midW,
    h: cellH * 8
  };
  topPadVideo.midRect = midRect;
  const playerControlsRect = { x: leftW, y: 0, w: midW, h: H };
  const greenPrimary = MUSIC_SCREEN_THEME.fg;
  const greenSecondary = '#457658';
  const greenTertiary = MUSIC_SCREEN_THEME.accent;
  const textLight = MUSIC_SCREEN_THEME.fg;
  const titleY = Math.round(cellH * 0.75);
  const pianoOnly = PIANO_ONLY;
  const pf = pianoOnly ? updatePickerFrame(performance.now()) : null;
  if (pianoOnly) { /* the picker is painted after the video, below */ }
  else {
  withMusicCanvasState(ctx, () => {
    ctx.translate(leftW / 2, H / 2);
    ctx.scale(zones.leftScale, zones.leftScale);
    ctx.translate(-leftW / 2, -H / 2);
    ctx.fillStyle = textLight;
    ctx.font = `500 ${Math.max(16, Math.round(cellH * 1.24))}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Play Tracks', leftW / 2, titleY);

    const nameY = cellH * 10.35;
    const iconTarget = !musicWelcome && topPadVideo.mode === 'idle' && (musicTrackSelectionPending || audioPlaying || playingMIDI || playbackPaused) ? 1 : 0;
    const iconNow = performance.now();
    if (iconTarget !== musicTrackIconTransition.to) {
      musicTrackIconTransition = { from: sampleInstrumentSlide(musicTrackIconTransition, iconNow), to: iconTarget, start: iconNow, duration: prefersReducedMotion() ? 0 : 520 };
    }
    const iconProgress = sampleScreenTransition(musicTrackIconTransition, iconNow);
    const circleRects = layoutSelectedMusicTrackIcons(
      layoutMusicTrackIcons({ leftW, cellW, cellH, titleY, nameY, ...trackIconSettings, trackCount: TRACK_ICON_KEYS.length }).circles,
      { selectedIndex: TRACK_ICON_KEYS.indexOf(currentTrackKey), progress: iconProgress, selectedProgress: iconProgress, leftW, height: H });
    topPadUiRects = { speedButtons: [], playRect: null, stopRect: null, speedCircle: null, trackCircles: circleRects, gridToggle: null, instrumentModeToggle: null, syncSlider: null, volumeSlider: null, sunilCircle: null };
    topPadUiRects.trackCircles = circleRects.map(c => ({
      x: (c.interactive || (musicWelcome && c.alpha > .15)) ? leftW / 2 + (c.x - leftW / 2) * zones.leftScale : -1e6,
      y: H / 2 + (c.y - H / 2) * zones.leftScale, r: c.r * zones.leftScale
    }));
    circleRects.forEach((c, idx) => {
      const hover = topPadHoverUi && topPadHoverUi.type === 'track' && topPadHoverUi.index === idx;
      drawMusicTrackIcon(ctx, c, {
        image: topPadIconImages[idx], hover,
        color: TRACK_ICON_STROKES[TRACK_ICON_KEYS[idx]], drawImage: safeDrawImage
      });
    });

    const titleState = trackTitleController?.get() || { text: 'Choose a Track', alpha: 1 };
    const drawTrackTitle = (trackLabel, opacity) => {
      if (!trackLabel || opacity <= 0) return;
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.fillStyle = textLight;
      ctx.font = `500 ${Math.round(cellH * .96)}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const preferredBreaks = {
        'Baby, Just Shut Up: A Lullaby': ['Baby, Just Shut Up:', 'A Lullaby'],
        'Those Raisins Are Mine!': ['Those Raisins', 'Are Mine!'],
        'No Forests Left to Give': ['No Forests', 'Left to Give'],
        'Who Invited the Flautist!?': ['Who Invited', 'the Flautist!?']
      };
      const lines = preferredBreaks[trackLabel] || [''];
      if (!preferredBreaks[trackLabel]) for (const word of String(trackLabel).split(' ')) {
        const i = lines.length - 1, next = lines[i] ? `${lines[i]} ${word}` : word;
        if (ctx.measureText(next).width > leftW * .88 && lines[i] && lines.length < 2) lines.push(word);
        else lines[i] = next;
      }
      lines.forEach((line, i) => ctx.fillText(line, leftW / 2, nameY + i * cellH * 1.05, leftW * .9));
      ctx.restore();
    };
    drawTrackTitle(titleState.text, titleState.alpha);
    if (titleState.incoming && titleState.incoming !== titleState.text) drawTrackTitle(titleState.incoming, titleState.incomingAlpha);
  });

  const rightPadX = Math.round(cellW * 0.2);

  const rightW = W - rightX;
  const rightCenterX = rightX + rightW / 2;

  // The standalone Sunil performance deliberately lives in its own right-hand
  // control panel. This keeps the center aperture reserved for the selected
  // song video and makes the choice of video unambiguous.
  ctx.save();
  ctx.fillStyle = textLight;
  ctx.font = `500 ${Math.max(16, Math.round(cellH * 1.24 * zones.rightScale))}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const videoTitleX = showTopPadGridButton ? rightX + rightW * .41 : rightCenterX;
  ctx.fillText('Play Video', videoTitleX, titleY);
  const sunilR = Math.min((rightW - rightPadX * 2) * 0.34, cellH * 1.85) * zones.rightScale;
  const sunilY = Math.round(cellH * (3.5 - .54 * videoProgress));
  const sunilHover = topPadHoverUi && topPadHoverUi.type === 'sunil-video';
  if (Number.isFinite(sunilR) && sunilR > 0) {
    ctx.beginPath();
    ctx.arc(rightCenterX, sunilY, sunilR, 0, Math.PI * 2);
    ctx.fillStyle = '#62b9d7';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sunilThumb = topPadVideo.thumbImg;
    const thumbW = sunilThumb && (sunilThumb.naturalWidth || sunilThumb.width);
    const thumbH = sunilThumb && (sunilThumb.naturalHeight || sunilThumb.height);
    if (thumbW && thumbH) {
      const scale = Math.max((sunilR * 2) / thumbW, (sunilR * 2) / thumbH);
      const drawW = thumbW * scale;
      const drawH = thumbH * scale;
      safeDrawImage(ctx, sunilThumb, rightCenterX - drawW / 2, sunilY - drawH / 2, drawW, drawH);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(rightCenterX, sunilY, sunilR, 0, Math.PI * 2);
    ctx.strokeStyle = sunilHover ? greenTertiary : greenSecondary;
    ctx.lineWidth = Math.max(2, Math.round(sunilR * (sunilHover ? 0.15 : 0.1)));
    ctx.stroke();
  }
  ctx.restore();
  topPadUiRects.sunilCircle = Number.isFinite(sunilR) && sunilR > 0 ? { x: rightCenterX, y: sunilY, r: sunilR } : null;

  if (showTopPadGridButton) {
    const gridBtnW = rightW * .18;
    const gridBtnH = cellH * 1.25;
    const gridBtnX = W - rightPadX - gridBtnW;
    const gridBtnY = titleY - gridBtnH / 2;
    ctx.fillStyle = showTopPadGrid ? greenSecondary : 'rgba(68, 7, 7, 0.85)';
    ctx.fillRect(gridBtnX, gridBtnY, gridBtnW, gridBtnH);
    ctx.strokeStyle = greenTertiary;
    ctx.lineWidth = 2;
    ctx.strokeRect(gridBtnX, gridBtnY, gridBtnW, gridBtnH);
    ctx.fillStyle = textLight;
    ctx.font = `700 ${Math.max(12, Math.round(cellH * .4))}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Grid', gridBtnX + gridBtnW / 2, gridBtnY + gridBtnH * .31);
    ctx.fillText(showTopPadGrid ? 'On' : 'Off', gridBtnX + gridBtnW / 2, gridBtnY + gridBtnH * .72);
    topPadUiRects.gridToggle = { x: gridBtnX, y: gridBtnY, w: gridBtnW, h: gridBtnH };
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textLight;
  ctx.font = `500 ${Math.round(cellH * .92 * zones.rightScale)}px "Segoe UI", sans-serif`;
  ctx.fillText('Record mode', rightCenterX, H * .565, rightW * .9);
  ctx.font = `600 ${Math.round(cellH * .8 * zones.rightScale)}px "Segoe UI", sans-serif`;
  ctx.fillStyle = '#ffe8a3';
  ctx.fillText('COMING SOON', rightCenterX, H * .635, rightW * .9);
  const recorderRect = fitRecorderPreview(zones.recorder);
  ctx.beginPath(); ctx.rect(rightX, 0, rightW, H); ctx.clip();
  if (recorderPreviewImage.complete && recorderPreviewImage.naturalWidth) {
    const source = recorderPreviewSource(recorderPreviewImage.naturalWidth, recorderPreviewImage.naturalHeight, recorderRect);
    ctx.drawImage(recorderPreviewImage, source.x, source.y, source.w, source.h, recorderRect.x, recorderRect.y, recorderRect.w, recorderRect.h);
  }
  ctx.restore();
  }

  // Middle section: thumbnail + info box
  const thumbBounds = {
    x: midRect.x,
    y: cellH * 0.5,
    w: midRect.w,
    h: (cellH * 7.5) - (cellH * 0.5)
  };
  const fitRectToAspect = (rect, aspect) => {
    if (!rect || !rect.w || !rect.h || !aspect) return rect;
    let w = rect.w;
    let h = w / aspect;
    if (h > rect.h) {
      h = rect.h;
      w = h * aspect;
    }
    const x = rect.x + (rect.w - w) * 0.5;
    const y = rect.y + (rect.h - h) * 0.5;
    return { x, y, w, h };
  };
  topPadVideo.thumbRect = fitRectToAspect(thumbBounds, 16 / 9);
  topPadVideo.infoRect = null;
  topPadVideo.videoRect = null;
  topPadVideo.controlsRect = null;

  const drawImageCover = (img, rect, crop = null) => {
    if (!img || !rect || !rect.w || !rect.h) return;
    const iw = img.videoWidth || img.naturalWidth || img.width;
    const ih = img.videoHeight || img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const sx = crop ? iw * crop.x : 0;
    const sw = crop ? iw * crop.w : iw;
    const fit = sw / ih >= rect.w / rect.h * .9 ? Math.max : Math.min;
    const scale = fit(rect.w / sw, rect.h / ih);
    const drawW = sw * scale;
    const drawH = ih * scale;
    const drawX = rect.x + (rect.w - drawW) * 0.5;
    const drawY = rect.y + (rect.h - drawH) * 0.5;
    const isVideo = (typeof HTMLVideoElement !== 'undefined' && img instanceof HTMLVideoElement)
      || (img && img.tagName === 'VIDEO');
    if (isVideo) {
      if ((img.readyState || 0) < 2) return;
      try { ctx.drawImage(img, sx, 0, sw, ih, drawX, drawY, drawW, drawH); } catch { }
      return;
    }
    safeDrawImage(ctx, img, drawX, drawY, drawW, drawH);
  };
  if (!musicWelcome && topPadVideo.mode === 'idle') {
    const videoEl = trackVideo.hqVideo;
    const viewRect = getTopPadPlayerRect(W, H);
    if (videoEl && !videoEl.seeking) {
      ctx.save();
      if (pianoOnly) ctx.globalAlpha = pf.videoAlpha;
      ctx.beginPath();
      ctx.rect(viewRect.x, viewRect.y, viewRect.w, viewRect.h);
      ctx.clip();
      drawImageCover(videoEl, viewRect, TRACKS[currentTrackKey]?.videoCrop);
      ctx.restore();
      if (pianoOnly && pf.videoAlpha >= .999) refreshPickerSnapshot(viewRect);
    }
    if (!videoEl && pianoOnly) drawPickerSnapshot(ctx, W, H, viewRect, pf);
    else if (!videoEl) {
      ctx.fillStyle = MUSIC_SCREEN_THEME.bg; ctx.fillRect(viewRect.x, viewRect.y, viewRect.w, viewRect.h);
      ctx.fillStyle = greenPrimary; ctx.font = `400 ${cellH * 1.5}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center'; ctx.fillText(TRACKS[currentTrackKey]?.label || 'Music', viewRect.x + viewRect.w / 2, viewRect.y + viewRect.h / 2);
    }
    topPadVideo.videoRect = viewRect;
    topPadVideo.controlsRect = pianoOnly && pf.videoAlpha < .98 ? null : playerControlsRect;
    ensureTrackVideoUi();
    if (trackVideo.ui) {
      if (!trackVideo.uiCanvas) {
        trackVideo.uiCanvas = document.createElement('canvas');
        trackVideo.uiCtx = trackVideo.uiCanvas.getContext('2d');
      }
      const uiW = playerControlsRect.w;
      const uiH = playerControlsRect.h;
      trackVideo.uiCanvas.width = Math.max(1, Math.round(uiW));
      trackVideo.uiCanvas.height = Math.max(1, Math.round(uiH));
      const settings = getStoredAudioSettings();
      const s = {
        title: (TRACKS[currentTrackKey] && TRACKS[currentTrackKey].label) ? TRACKS[currentTrackKey].label : 'Track Video',
        playing: !!(audioPlaying || playingMIDI),
        muted: !!settings.muted,
        volume: Number.isFinite(settings.volume) ? settings.volume : 1,
        currentTime: getPlaybackPositionSec(),
        duration: getTrackDurationSec(),
        playbackRate: currentPlaybackRate,
        previewVideo: trackVideo.lqVideo,
        canPlay: true,
        canSeek: true,
        preservePitch: false,
        syncMs: getTrackMidiSyncOffsetMs(),
        feather: musicFeatherControls,
        controls: {
          exit: true,
          play: true,
          mute: true,
          volume: true,
          seek: true,
          speed: true,
          pitch: false,
          sync: true,
          ...(pianoOnly ? { sync: false } : {}),
          tablet: false
        }
      };
      trackVideo.ui.setState(s);
      trackVideo.ui.draw(trackVideo.uiCtx, { alpha: 1 });
      if (pianoOnly) { ctx.save(); ctx.globalAlpha = pf.videoAlpha; drawPianoOnlyControls(ctx, trackVideo.uiCanvas, viewRect, s.playing); ctx.restore(); }
      else ctx.drawImage(trackVideo.uiCanvas, playerControlsRect.x, playerControlsRect.y, playerControlsRect.w, playerControlsRect.h);
    }
  } else if (pianoOnly) {
    if (musicWelcome) drawPickerSnapshot(ctx, W, H, getTopPadPlayerRect(W, H), pf);
  } else if (!pianoOnly && musicWelcome && topPadVideo.mode === 'idle') {
    const welcome = getTopPadPlayerRect(W, H);
    ctx.fillStyle = MUSIC_SCREEN_THEME.bg; ctx.fillRect(welcome.x, 0, welcome.w, H);
    const cx = welcome.x + welcome.w / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = MUSIC_SCREEN_THEME.accent;
    const welcomeRadius = cellH * .74;
    if (Number.isFinite(welcomeRadius) && welcomeRadius > 0) { ctx.beginPath(); ctx.arc(cx, H * .28, welcomeRadius, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#f4f7ee'; ctx.font = `400 ${cellH * 1.25}px "Segoe UI", sans-serif`; ctx.fillText('♪', cx, H * .28);
    ctx.fillStyle = greenPrimary; ctx.font = `400 ${cellH * 2.3}px "Segoe UI", sans-serif`;
    ctx.fillText('Welcome', cx, H * .50, welcome.w * .9);
    ctx.font = `400 ${cellH * .86}px "Segoe UI", sans-serif`;
    ctx.fillText('Pick a song or try the keys.', cx, H * .69, welcome.w * .88);
    topPadVideo.infoRect = null;
  }

  if (pianoOnly) drawPianoOnlySongs(ctx, W, H, pf);
  if (topPadVideo.mode !== 'idle' && !trackVideo.active) {
    const showingFocusedVideo = topPadVideo.mode === 'playing' || topPadVideo.mode === 'zooming';
    const videoEl = showingFocusedVideo ? topPadVideo.hqVideo : topPadVideo.lqVideo;
    if (videoEl && videoEl.readyState >= 2) {
      if (showingFocusedVideo) {
        const viewRect = getTopPadPlayerRect(W, H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(viewRect.x, viewRect.y, viewRect.w, viewRect.h);
        ctx.clip();
        drawImageCover(videoEl, viewRect);
        ctx.restore();
        topPadVideo.videoRect = viewRect;
        topPadVideo.controlsRect = playerControlsRect;
      } else {
        drawImageCover(videoEl, topPadVideo.thumbRect);
        topPadVideo.videoRect = { x: topPadVideo.thumbRect.x, y: topPadVideo.thumbRect.y, w: topPadVideo.thumbRect.w, h: topPadVideo.thumbRect.h };
        topPadVideo.controlsRect = { x: topPadVideo.thumbRect.x, y: topPadVideo.thumbRect.y, w: topPadVideo.thumbRect.w, h: topPadVideo.thumbRect.h };
      }
      if (topPadVideo.mode === 'playing') {
        if (!topPadVideo.ui) {
          topPadVideo.ui = createVideoControlsUI({ enablePointer: true, controlScale: 1.4, seekHitPadding: 18, showVolumeSlider: true, solidBars: true, compact: true, syncLabelLeft: true, feather: true, featherProfile: 'readable', speedMode: 'cycle', shortcutCapabilities: { playerView: true }, backAccent: '#c4ee75', theme: MUSIC_PLAYER_THEME });
          topPadVideo.ui.onAction = (action) => {
            if (action.type === 'togglePlay') {
              if (topPadVideo.hqVideo.paused) {
                const syncMs = Number.isFinite(getSyncOffsetMs()) ? getSyncOffsetMs() : 0;
                const targetTime = Math.max(0, (topPadVideo.hqVideo.currentTime || 0) - (syncMs / 1000));
                try { topPadVideo.audio.currentTime = targetTime; } catch { }
                try { topPadVideo.audio.play().catch(() => { }); } catch { }
                try { topPadVideo.hqVideo.play().catch(() => { }); } catch { }
              } else {
                try { topPadVideo.hqVideo.pause(); } catch { }
                try { topPadVideo.audio.pause(); } catch { }
              }
            } else if (action.type === 'seekToRatio') {
              const dur = topPadVideo.hqVideo.duration || 0;
              if (dur > 0) seekMediaWithFreeze(topPadVideo.hqVideo, dur * action.ratio, { audio: topPadVideo.audio, syncMs: getSyncOffsetMs(), canResume: () => topPadVideo.mode === 'playing' });
            } else if (action.type === 'toggleMute') {
              if (topPadVideo.audio.muted) unmuteMediaWithConsent(topPadVideo.audio);
              else muteTopPadAudio();
            } else if (action.type === 'setVolume') {
              const volume = Math.max(0, Math.min(1, Number.isFinite(action.volume) ? action.volume : 0));
              setTopPadAudioVolume(volume);
            } else if (action.type === 'setSyncMs') {
              if (Number.isFinite(action.value)) setSyncOffsetMs(normalizeSyncOffset(action.value));
            } else if (action.type === 'cyclePlaybackRate') {
              cycleMusicPlaybackRate();
            } else if (action.type === 'togglePitch') {
              toggleStoredPitchMode();
            } else if (action.type === 'exit') {
              stopTopPadVideoPlayback();
            } else if (action.type === 'toggleFullscreen') {
              toggleTopPadVideoFocus();
            }
          };
          topPadVideo.ui.setViewportRectProvider(() => ({
            left: 0,
            top: 0,
            width: Math.max(1, Math.round(topPadVideo.controlsRect ? topPadVideo.controlsRect.w : midRect.w)),
            height: Math.max(1, Math.round(topPadVideo.controlsRect ? topPadVideo.controlsRect.h : midRect.h))
          }));
        }
        if (!topPadVideo.uiCanvas) {
          topPadVideo.uiCanvas = document.createElement('canvas');
          topPadVideo.uiCtx = topPadVideo.uiCanvas.getContext('2d');
        }
        const uiW = topPadVideo.controlsRect ? topPadVideo.controlsRect.w : midRect.w;
        const uiH = topPadVideo.controlsRect ? topPadVideo.controlsRect.h : midRect.h;
        topPadVideo.uiCanvas.width = Math.max(1, Math.round(uiW));
        topPadVideo.uiCanvas.height = Math.max(1, Math.round(uiH));
        const s = {
          title: 'Music Videos',
          playing: !topPadVideo.hqVideo.paused,
          muted: !!topPadVideo.audio.muted,
          volume: Number.isFinite(topPadVideo.audio.volume) ? topPadVideo.audio.volume : 1,
          currentTime: topPadVideo.hqVideo.currentTime || 0,
          duration: topPadVideo.hqVideo.duration || 0,
          playbackRate: topPadVideo.hqVideo.playbackRate || 1,
          previewVideo: topPadVideo.lqVideo,
          canPlay: true,
          canSeek: true,
          preservePitch: getStoredPreservePitch(),
          syncMs: Number.isFinite(getSyncOffsetMs()) ? getSyncOffsetMs() : 0,
          feather: musicFeatherControls,
          fullscreen: !!topPadVideo.focused,
          controls: {
            exit: true,
            play: true,
            mute: true,
            volume: true,
            seek: true,
            speed: true,
            pitch: true,
            sync: true,
            tablet: false,
            fullscreen: true
          }
        };
        topPadVideo.ui.setState(s);
        const controlsVisible = (performance.now() - lastMusicVideoControlsActivityTs) < 2000;
        topPadVideo.ui.draw(topPadVideo.uiCtx, { alpha: controlsVisible ? 1 : 0 });
        const drawRect = topPadVideo.controlsRect || { x: midRect.x, y: midRect.y, w: midRect.w, h: midRect.h };
        ctx.drawImage(topPadVideo.uiCanvas, drawRect.x, drawRect.y, drawRect.w, drawRect.h);
      }
    }
  }
  if (!pianoOnly) {
    ctx.save();
    ctx.strokeStyle = '#eedb51';
    ctx.lineWidth = Math.max(2, cellW * .025);
    ctx.beginPath();
    ctx.moveTo(leftW, 0); ctx.lineTo(leftW, H);
    ctx.moveTo(rightX, 0); ctx.lineTo(rightX, H);
    ctx.stroke();
    ctx.restore();
  }
  if (showTopPadGrid) {
    const fontSize = Math.max(12, Math.round(Math.min(cellW, cellH) * 0.4));
    ctx.fillStyle = 'rgba(220, 220, 220, 0.9)';
    ctx.font = `${fontSize}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseChar = 'A'.charCodeAt(0);
    for (let r = 0; r < TOPPAD_GRID_ROWS; r++) {
      const rowNum = r + 1;
      const cy = (r + 0.5) * cellH;
      for (let c = 0; c < TOPPAD_GRID_COLS; c++) {
        const label = String.fromCharCode(baseChar + c) + rowNum;
        const cx = (c + 0.5) * cellW;
        ctx.fillText(label, cx, cy);
      }
    }
  }
  topPadTexture.needsUpdate = true;
}



async function triggerInstrumentButton(id, panelId) {
  id = normalizeFxInstrumentId(id);
  const side = panelId || SINGLE_INSTRUMENT_SIDE;
  const config = getInstrumentConfigById(id);
  const generation = beginInstrumentLoad(side, id, config?.label || id);
  try {
    await triggerInstrumentButtonInternal(id, panelId);
  } finally {
    const slot = instrumentPlayersBySide[side];
    const player = slot?.id === id ? slot.player : (!dualInstrumentMode ? instrumentPlayer : null);
    finishInstrumentLoad(side, generation, player);
  }
}
async function triggerInstrumentButtonInternal(id, panelId) {
  // keep selection per panel; caller sets desired panel before calling
  lastInstrumentPanelId = panelId || SINGLE_INSTRUMENT_SIDE;
  requestBackboardRedraw();
  try {
    if (!dualInstrumentMode && id) {
      selectedSingleInstrumentId = id;
    }
    if (dualInstrumentMode && panelId === 'right') {
      const leftSlot = instrumentPlayersBySide.left;
      const leftHas = !!(leftSlot && leftSlot.player && leftSlot.config);
      if (!leftHas) {
        const fallbackId = (panelState.left && panelState.left.selected)
          ? panelState.left.selected
          : (INSTRUMENT_BUTTONS[0] ? INSTRUMENT_BUTTONS[0].id : null);
        if (fallbackId) {
          const fallbackConfig = getInstrumentConfigById(fallbackId);
          const fallbackGeneration = beginInstrumentLoad('left', fallbackId, fallbackConfig?.label || fallbackId);
          if (panelState.left) panelState.left.selected = fallbackId;
          if (panelState.left) {
            if (!panelState.left.lastByTab) panelState.left.lastByTab = {};
            panelState.left.lastByTab[getPanelTabId('left')] = fallbackId;
          }
          let fallbackPlayer = null;
          try {
            fallbackPlayer = await loadInstrument(fallbackId);
          } finally {
            finishInstrumentLoad('left', fallbackGeneration, fallbackPlayer);
          }
          if (instrumentPlayersBySide.left) {
            instrumentPlayersBySide.left.player = fallbackPlayer;
            instrumentPlayersBySide.left.name = currentInstrumentName;
            instrumentPlayersBySide.left.id = fallbackId;
            instrumentPlayersBySide.left.config = fallbackConfig || currentInstrumentConfig;
          }
          console.log('[Instrument] left was unset; defaulted left=Grand Piano to preserve dual mode');
        }
      }
    }
    const config = getInstrumentConfigById(id);
    if (id === 'fx_drums' && config) {
      const ps = panelState[panelId] || panelState.left;
      if (!ps.customLabels) ps.customLabels = {};
      ps.customLabels[id] = 'Drums';
      const customConfig = Object.assign({}, config, {
        label: 'Drums',
        drumNoteRange: SALAMANDER_DRUM_RANGE,
        minNote: SALAMANDER_DRUM_RANGE.min,
        maxNote: SALAMANDER_DRUM_RANGE.max
      });
      await loadSalamanderDrumsForConfig(customConfig);
      if (panelId && instrumentPlayersBySide[panelId]) {
        instrumentPlayersBySide[panelId].player = instrumentPlayer;
        instrumentPlayersBySide[panelId].name = currentInstrumentName;
        instrumentPlayersBySide[panelId].id = id;
        instrumentPlayersBySide[panelId].config = customConfig;
      }
      updateDisabledKeysForConfig();
      updateInstrumentMixReadouts();
      requestBackboardRedraw();
      return;
    }
    await loadInstrument(id);
    if (panelId && instrumentPlayersBySide[panelId]) {
      instrumentPlayersBySide[panelId].player = instrumentPlayer;
      instrumentPlayersBySide[panelId].name = currentInstrumentName;
      instrumentPlayersBySide[panelId].id = id;
      instrumentPlayersBySide[panelId].config = config || currentInstrumentConfig;
      if (DEBUG_INSTRUMENTS && config) {
        console.log('[Instrument] selected', { side: panelId, label: config.label, id: config.id });
      }
    }
    updateDisabledKeysForConfig();
    updateInstrumentMixReadouts();
  } catch (e) {
    console.warn('Instrument load via backboard UI failed', id, e);
  }
}

// Backboard UV map mode: 'none' | 'u' | 'v'
let backboardUVMapMode = 'none';
// mirror current mode on window so non-module scripts can read it
try { window.backboardUVMapMode = backboardUVMapMode; } catch { }
let backboardDebugGrid = false;
try { window.backboardDebugGrid = window.backboardDebugGrid ?? backboardDebugGrid; } catch { }

// Set backboard UV map mode and request a texture update
function setBackboardUVMapMode(mode) {
  if (!mode) mode = 'none';
  mode = String(mode).toLowerCase();
  if (!['none', 'u', 'v', 'checker'].includes(mode)) mode = 'none';
  console.log('UV mode ->', mode);
  backboardUVMapMode = mode;
  try { window.backboardUVMapMode = backboardUVMapMode; } catch { }
  // trigger a redraw/update of the texture if canvas exists
  try {
    requestBackboardRedraw();
  } catch { }
  try {
    if (backboardTexture) {
      // re-apply repeat/offset so the live canvas remains cropped to the UV island
      try { backboardTexture.repeat.set(backboardUVBounds.uSpan, backboardUVBounds.vSpan); } catch { }
      try { backboardTexture.offset.set(backboardUVBounds.uMin, backboardUVBounds.vMin); } catch { }
      backboardTexture.needsUpdate = true;
      // One-time debug print
      try {
        if (!backboardUvDebugLogged) {
          console.log('Backboard UV', 'flipY:', backboardTexture.flipY, 'repeat:', backboardTexture.repeat.x, backboardTexture.repeat.y, 'offset:', backboardTexture.offset.x, backboardTexture.offset.y);
          backboardUvDebugLogged = true;
        }
      } catch { }
    }
  } catch { }
}

function toggleBackboardUVMap() {
  const order = ['none', 'u', 'v'];
  const idx = order.indexOf(backboardUVMapMode);
  const next = order[(idx + 1) % order.length];
  setBackboardUVMapMode(next);
}

// Draw U (horizontal) color map
function drawUMap(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = backboardCssW, H = backboardCssH;
  try { ctx.imageSmoothingEnabled = true; } catch { }
  // Draw gradient only across the U local viewport (keymapULeft..keymapURight)
  const uMin = Number(keymapULeft || 0);
  const uMax = Number(keymapURight || 1);
  const x0 = Math.round(uMin * W);
  const x1 = Math.round(uMax * W);
  const grad = ctx.createLinearGradient(x0, 0, x1, 0);
  grad.addColorStop(0.0, '#ff0000');
  grad.addColorStop(0.5, '#00ff00');
  grad.addColorStop(1.0, '#0000ff');
  // fill full vertical span but only in the U window horizontally
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = grad;
  ctx.fillRect(x0, 0, Math.max(1, x1 - x0), H);
}

// Map helpers: localU/localV in [0..1] -> absolute UV -> canvas px
// Map normalized local coords [0..1] -> absolute UV (0..1) taking into account
// the detected UV island bounds and any axis swap or per-axis mirroring.








// Convert absolute U (0..1) to backboard canvas X taking UV cropping into account
function absUToBackboardX(uAbs, W) {
  const uv = backboardUVBounds || { uMin: 0, uSpan: 1 };
  const uMin = Number(uv.uMin ?? 0);
  const span = Math.max(1e-6, Number(uv.uSpan ?? (uv.uMax - uv.uMin) ?? 1));
  return Math.round(((uAbs - uMin) / span) * W);
}

// Compute approximate world-per-UV scale for the backboard mesh so markers draw with correct aspect


// Derive backboard horizontal axis and span from its world-space bounding box
function computeBackboardWorldSpan(mesh) {
  if (!mesh || !mesh.isMesh) return false;
  try {
    const bb = new THREE.Box3().setFromObject(mesh);
    const size = bb.getSize(new THREE.Vector3());
    const axis = (size.x >= size.z) ? 'x' : 'z';
    const min = bb.min[axis];
    const max = bb.max[axis];
    const span = Math.max(1e-6, max - min);
    backboardHorizAxis = axis;
    backboardWorldSpan = { min, max, span };
    return true;
  } catch { return false; }
}

function testerInstrumentSpace(width, height) {
  const shapeClip = backboardHorizAxis === 'x' ? backboardMesh?.userData?.testerShapeClip : null;
  if (!shapeClip || !backboardWorldSpan) return null;
  const shapeX = worldX => {
    const u = (worldX - backboardWorldSpan.min) / backboardWorldSpan.span;
    const calibrated = applyKeymapCalibration(u);
    return keymapCalibration?.source === 'world-lanes'
      ? Math.min(Math.max(calibrated, 0), 1) * width : absUToBackboardX(calibrated, width);
  };
  const x0 = shapeX(shapeClip.left), x1 = shapeX(shapeClip.right);
  const cellWidth = width / GRID_COLS, cellHeight = height / GRID_ROWS;
  return instrumentSpace(Math.max(0, Math.min(x0, x1)), Math.min(width, Math.max(x0, x1)),
    cellWidth * 6, Math.max(10, cellWidth * .45) * .5, cellHeight * 6 * .58);
}

// Compute per-key lane boundaries in absolute U [0..1] derived from world positions
function computeKeyLanesFromWorld() {
  if (!backboardMesh || !midiKeyMap || !midiKeyMap.size) return;
  if (!computeBackboardWorldSpan(backboardMesh)) return;
  const lanes = new Map();
  let entries = [];
  midiKeyMap.forEach((mesh, note) => {
    try {
      const bb = new THREE.Box3().setFromObject(mesh);
      let u0 = (bb.min[backboardHorizAxis] - backboardWorldSpan.min) / backboardWorldSpan.span;
      let u1 = (bb.max[backboardHorizAxis] - backboardWorldSpan.min) / backboardWorldSpan.span;
      if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
      u0 = Math.max(0, Math.min(1, u0));
      u1 = Math.max(0, Math.min(1, u1));
      lanes.set(Number(note), { u0, u1 });
      // augment keyByNote entry so downstream consumers can use abs lanes
      const existing = keyByNote.get(Number(note)) || { name: mesh?.name };
      existing.u0_abs = u0; existing.u1_abs = u1;
      keyByNote.set(Number(note), existing);
      entries.push({ note: Number(note), mid: (u0 + u1) * 0.5 });
    } catch { /* ignore per-key failure */ }
  });
  // Mirror if mids decrease with ascending MIDI
  try {
    entries.sort((a, b) => a.note - b.note);
    let inversions = 0;
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].mid < entries[i - 1].mid) inversions++;
    }
    if (inversions > Math.max(2, Math.floor(entries.length * 0.05))) {
      lanes.forEach((v, k) => {
        const nu0 = 1 - v.u1;
        const nu1 = 1 - v.u0;
        v.u0 = Math.min(nu0, nu1);
        v.u1 = Math.max(nu0, nu1);
        lanes.set(k, v);
        const kb = keyByNote.get(Number(k));
        if (kb) { kb.u0_abs = v.u0; kb.u1_abs = v.u1; keyByNote.set(Number(k), kb); }
      });
      console.warn('Mirrored world-derived key lanes to enforce left-to-right order');
    }
  } catch { /* ignore mirror check */ }
  try { requestBackboardRedraw(); } catch { }
}


// Draw V (vertical) color map
function drawVMap(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = backboardCssW, H = backboardCssH;
  try { ctx.imageSmoothingEnabled = true; } catch { }
  // Map local V [0..1] into absolute V range V_MIN..V_MAX and draw gradient within that band
  const yTop = vAbsToYPx(V_MAX, H);    // top (smaller y)
  const yBottom = vAbsToYPx(V_MIN, H); // bottom (larger y)
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, yTop, 0, yBottom);
  grad.addColorStop(0.0, '#ff0000');
  grad.addColorStop(0.5, '#00ff00');
  grad.addColorStop(1.0, '#0000ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, yTop, W, Math.max(1, Math.round(yBottom - yTop)));
}

// Draw a small-cell checkerboard for high-resolution UV debugging
function drawCheckerMap(canvas, cellW = 16, cellH = 12) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = backboardCssW, H = backboardCssH;
  try { ctx.imageSmoothingEnabled = true; } catch { }
  // Draw checker only inside local UV viewport (u: keymapULeft..keymapURight, v: V_MIN..V_MAX)
  const uMin = Number(keymapULeft || 0);
  const uMax = Number(keymapURight || 1);
  const x0 = Math.round(uMin * W);
  const x1 = Math.round(uMax * W);
  const yTop = vAbsToYPx(V_MAX, H);
  const yBottom = vAbsToYPx(V_MIN, H);
  const y0 = Math.max(0, Math.min(H - 1, Math.round(yTop)));
  const y1 = Math.max(0, Math.min(H, Math.round(yBottom)));
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (let yy = y0; yy < y1; yy += cellH) {
    for (let xx = x0; xx < x1; xx += cellW) {
      const xi = Math.floor((xx - x0) / cellW);
      const yi = Math.floor((yy - y0) / cellH);
      const even = ((xi + yi) & 1) === 0;
      ctx.fillStyle = even ? '#e6e6e6' : '#444444';
      ctx.fillRect(xx, yy, Math.min(cellW, x1 - xx), Math.min(cellH, y1 - yy));
    }
  }
}

// Publicize control functions for the page UI
window.setBackboardUVMapMode = setBackboardUVMapMode;
window.toggleBackboardUVMap = toggleBackboardUVMap;
// Diagnostic helpers for note names and on-screen debug text



// radians: small threshold before target updates (~0.14deg)
let animActionsA = [];
let animActionsB = [];
// ---- Glow materials for active notes ----
// Blender-specified glow materials (provided spec)
const GlowMaterials = {
  'keys_black_glow': {
    color: 0x860B07,
    emissive: 0x860B07,
    emissiveIntensity: 1.000,
    metalness: 0.000,
    roughness: 0.353,
  },
  'keys_white_glow': {
    color: 0x17FF1C,
    emissive: 0x17FF1C,
    emissiveIntensity: 1.000,
    metalness: 0.000,
    roughness: 0.307,
  },
};
let glbGlowMaterial = null; // still capture if a unified 'glow' exists, but we prefer spec pair
const glowMatBlack = new THREE.MeshStandardMaterial({
  name: 'keys_black_glow',
  color: new THREE.Color(GlowMaterials['keys_black_glow'].color),
  emissive: new THREE.Color(GlowMaterials['keys_black_glow'].emissive),
  emissiveIntensity: GlowMaterials['keys_black_glow'].emissiveIntensity,
  metalness: GlowMaterials['keys_black_glow'].metalness,
  roughness: GlowMaterials['keys_black_glow'].roughness
});
const glowMatWhite = new THREE.MeshStandardMaterial({
  name: 'keys_white_glow',
  color: new THREE.Color(GlowMaterials['keys_white_glow'].color),
  emissive: new THREE.Color(GlowMaterials['keys_white_glow'].emissive),
  emissiveIntensity: GlowMaterials['keys_white_glow'].emissiveIntensity,
  metalness: GlowMaterials['keys_white_glow'].metalness,
  roughness: GlowMaterials['keys_white_glow'].roughness
});
glowMatBlack.side = THREE.DoubleSide; glowMatWhite.side = THREE.DoubleSide;
const disabledKeyMat = new THREE.MeshStandardMaterial({
  name: 'keys_disabled',
  color: new THREE.Color(0x050505),
  emissive: new THREE.Color(0x000000),
  emissiveIntensity: 0.0,
  metalness: 0.0,
  roughness: 0.6
});
disabledKeyMat.side = THREE.DoubleSide;
const makeTrackGlowMat = (name, hex) => {
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: new THREE.Color(hex),
    emissive: new THREE.Color(hex),
    emissiveIntensity: 1.0,
    metalness: 0.0,
    roughness: 0.3
  });
  mat.side = THREE.DoubleSide;
  return mat;
};
const glowMatMelody = makeTrackGlowMat('keys_melody_glow', 0x2a8bff);
const glowMatHarmony = makeTrackGlowMat('keys_harmony_glow', 0x8b4bff);
const snowThanksPartColors = { flute: 0x43b9ff, oboe: 0xff815e, clarinet: 0xa678ff, 'tenor-sax': 0xa678ff, horn: 0xe3c354, bassoon: 0x4bd6a0 };
const partGlowMaterials = new Map([
  ['melody', glowMatMelody], ['harmony', glowMatHarmony],
  ...Object.entries(snowThanksPartColors).map(([part, color]) => [part, makeTrackGlowMat('keys_snow_thanks_' + part, color)])
]);
const partGlowPriority = ['melody', 'harmony', 'accomp', ...Object.keys(snowThanksPartColors)];
// Track how many overlapping note-ons are active per key to safely restore material
const keyActiveCount = new Map(); // noteNumber -> count
const trackGlowState = new Map(); // noteNumber -> {melody,harmony,accomp}
const disabledKeySet = new Set(); // noteNumber -> disabled for current instrument
const safeRun = (fn, label = 'Non-critical failure') => {
  try { fn(); }
  catch (err) { console.warn(label, err); }
};
const disposeAudioSource = (reason) => {
  if (!audioSource) return;
  const source = audioSource;
  source.onended = null;
  audioSource = null;
  ignoreAudioEndedOnce = false;
  const prefix = reason ? `${reason}:` : 'audioSource cleanup';
  safeRun(() => source.stop(), `${prefix} stop failed`);
  safeRun(() => source.disconnect(), `${prefix} disconnect failed`);
};
// Clear all active glow states and restore original materials
function clearAllKeyGlow() {
  keyActiveCount.clear();
  trackGlowState.clear();
  if (keyMeshes && keyMeshes.length) {
    keyMeshes.forEach(m => {
      const orig = m?.userData?._origMaterial;
      if (orig && m.material !== orig) {
        m.material = orig;
        if (m.material) m.material.needsUpdate = true;
      }
    });
  }
}

// Load an instrument by id (SoundFont player preferred, WebAudioFont as fallback).
async function loadSoundfontInstrument(patch, sources, label) {
  const apiInfo = getSoundfontAPI();
  if (!apiInfo || !apiInfo.api) {
    if (DEBUG_INSTRUMENTS) console.warn('[Instrument] soundfont-player missing');
    return null;
  }
  const SF = apiInfo.api;
  ensureAudioContext();
  if (!audioCtx) return null;
  for (const source of sources || []) {
    try {
      const format = source.format || 'mp3';
      if (String(source.format || '').toLowerCase() === 'sf2') {
        console.warn('[Instrument] unsupported format for soundfont-player', { label, patch, source: source.name, format: source.format });
        continue;
      }
      const baseUrl = source.url;
      const folder = source.soundfont ? `${source.soundfont}/` : '';
      const mappingUrl = `${baseUrl}${folder}${patch}-${format}.js`;
      const sampleUrl = `${baseUrl}${folder}${patch}-${format}/C4.${format}`;
      if (DEBUG_INSTRUMENTS) {
        console.log('[Instrument] load request', { label, patch, baseUrl, format, mappingUrl, sampleUrl });
      }
      if (label === 'Grand Piano') {
        console.log('[Instrument] SOUND_FONT_BASE', SOUND_FONT_BASE);
        try {
          const res = await fetch(sampleUrl, { method: 'HEAD' });
          console.log('[Instrument] sample check', { url: sampleUrl, status: res.status });
        } catch (e) {
          console.warn('[Instrument] sample check failed', { url: sampleUrl }, e);
        }
      }
      const opts = { soundfont: source.soundfont, format, url: baseUrl };
      const inst = await SF.instrument(audioCtx, patch, opts);
      if (DEBUG_INSTRUMENTS) {
        console.log('[Instrument] library loaded', { label, patch, source: source.name, url: source.url });
      }
      return { player: inst, source };
    } catch (e) {
      if (DEBUG_INSTRUMENTS) {
        console.warn('[Instrument] library failed', { label, patch, source: source.name, url: source.url }, e);
      }
    }
  }
  return null;
}

async function loadWebAudioFontProgram(program, label) {
  ensureAudioContext();
  if (!audioCtx) return null;
  let wafScript = 'https://surikov.github.io/webaudiofont/npm/dist/WebAudioFontPlayer.js';
  if (window.PREFERRED_INSTRUMENT_BACKEND === 'webaudiofont-local') {
    wafScript = '../assets/vendor/WebAudioFontPlayer.js';
  }
  if (!window.WebAudioFontPlayer) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = wafScript;
      s.async = true;
      s.onload = () => { if (DEBUG_INSTRUMENTS) console.log('[Instrument] WebAudioFontPlayer loaded', wafScript); resolve(); };
      s.onerror = (e) => { console.warn('[Instrument] WebAudioFontPlayer load failed', wafScript, e); reject(e); };
      document.head.appendChild(s);
    });
  }
  if (!window._WAF_player) {
    window._WAF_player = new WebAudioFontPlayer();
  }
  const player = window._WAF_player;
  const idx = player.loader.findInstrument(program);
  const info = player.loader.instrumentInfo(idx);
  if (!info || !info.url || !info.variable) {
    console.warn('[Instrument] WebAudioFont info missing', { program, label, info });
    return null;
  }
  player.loader.startLoad(audioCtx, info.url, info.variable);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('WAF preset load timeout')), 10000);
    const check = () => {
      if (window[info.variable]) { clearTimeout(timeout); resolve(); }
      else setTimeout(check, 120);
    };
    check();
  });
  const preset = window[info.variable];
  const adapter = {
    _player: player,
    _preset: preset,
    play: function (midiNum, whenSec, opts) {
      const dur = (opts && opts.duration) ? opts.duration : USER_HOLD_DURATION_SEC;
      const vol = (opts && typeof opts.gain === 'number') ? opts.gain : 1;
      const dest = (opts && opts.gainNode) ? opts.gainNode : audioCtx.destination;
      const env = this._player.queueWaveTable(audioCtx, dest, this._preset, whenSec || audioCtx.currentTime, midiNum, dur, vol);
      return {
        _env: env,
        stop: function (stopWhenSec) { try { if (env && env.audioBufferSourceNode) { env.audioBufferSourceNode.stop(stopWhenSec || audioCtx.currentTime); } } catch { } }
      };
    }
  };
  if (DEBUG_INSTRUMENTS) {
    console.log('[Instrument] WebAudioFont loaded', { label, program, url: info.url });
  }
  return { player: adapter, source: { name: 'WebAudioFont', url: info.url } };
}

async function loadInstrument(id) {
  id = normalizeFxInstrumentId(id);
  const config = getInstrumentConfigById(id);
  if (!config) {
    console.warn('[Instrument] unknown id', id);
    return null;
  }
  if (config.id === 'fx_drums' && config.drumSampleSet === 'salamander') {
    return loadSalamanderDrumsForConfig(config);
  }
  if (config.dogBarkSet) {
    instrumentPlayer = null;
    currentInstrumentConfig = config;
    updateNoteEngineMode(config);
    try {
      ensureAudioContext();
      instrumentPlayer = await loadDogBarkPlayer(audioCtx, assetUrl('../assets/audio/'), { signal: musicPageSignal });
      currentInstrumentName = `${config.label} (bark samples)`;
      if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
      updateDisabledKeysForConfig();
      return instrumentPlayer;
    } catch (error) {
      console.warn('[Instrument] dog bark samples failed', error);
      currentInstrumentName = `${config.label} (load failed)`;
      instrumentPlayer = null;
      updateDisabledKeysForConfig();
      return null;
    }
  }
  if (config.engine === 'sf2') {
    const loaded = await loadSf2InstrumentForConfig(config);
    if (loaded) {
      if (config.id === 'fx_drums') {
        console.log('[Instrument] Arachno SF2 loaded OK');
        const range = config.drumNoteRange || { min: 35, max: 81 };
        console.log('[Instrument] drum map', { range, tapTest: [36, 42, 49] });
      }
      return loaded;
    }
    console.warn('[SF2] load failed; skipping non-SF2 fallback', { id: config.id, label: config.label });
    return null;
  }
  if (config.localSoundfont) {
    return loadLocalSoundfontForConfig(config);
  }
  if (SOUND_LIBRARY_READY === false || config.stub) {
    instrumentPlayer = null;
    currentInstrumentName = `${config.label} (stub)`;
    currentInstrumentConfig = config;
    updateNoteEngineMode(config);
    updateDisabledKeysForConfig();
    if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
    if (DEBUG_INSTRUMENTS) {
      console.warn('[Instrument] stubbed patch', { label: config.label, patch: config.patch, library: config.library });
    }
    return null;
  }
  const preferred = (window.PREFERRED_INSTRUMENT_BACKEND || 'auto').toString().toLowerCase();
  const trySoundfontFirst = (preferred === 'auto' || preferred === 'soundfont');
  const tryWebAudioFont = (preferred === 'auto' || preferred === 'webaudiofont' || preferred === 'webaudiofont-local');
  const library = SOUND_LIBRARY_CONFIG[config.library] || SOUND_LIBRARY_CONFIG.keys;
  if (trySoundfontFirst && library) {
    const loaded = await loadSoundfontInstrument(config.patch, library.sources, config.label);
    if (loaded && loaded.player) {
      instrumentPlayer = loaded.player;
      currentInstrumentName = `${config.label} (${loaded.source ? loaded.source.name : 'SoundFont'})`;
      currentInstrumentConfig = config;
      updateNoteEngineMode(config);
      updateDisabledKeysForConfig();
      if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
      if (config.id === 'keys_acoustic_piano' || config.id === 'keys_bright_piano') {
        logPianoLoadStatus(true, { instrument: config.label, source: loaded.source ? loaded.source.name : 'SoundFont' });
      }
      if (config.id === 'keys_acoustic_piano') {
        console.log('[Instrument] Grand Piano bound=true');
      }
      return instrumentPlayer;
    }
    if (preferred === 'soundfont') {
      if (HUD) HUD.textContent = `soundfont load failed`;
      if (config.id === 'keys_acoustic_piano' || config.id === 'keys_bright_piano') {
        logPianoLoadStatus(false, { instrument: config.label, source: library.id });
      }
      return null;
    }
  }
  if (tryWebAudioFont && config.allowWebAudioFont !== false) {
    try {
      const program = Number.isFinite(config.wafProgram) ? config.wafProgram : 1;
      const loaded = await loadWebAudioFontProgram(program, config.label);
      if (loaded && loaded.player) {
        instrumentPlayer = loaded.player;
        currentInstrumentName = `${config.label} (WebAudioFont)`;
        currentInstrumentConfig = config;
        updateNoteEngineMode(config);
        updateDisabledKeysForConfig();
        if (HUD) HUD.textContent = `instrument: ${currentInstrumentName}`;
        if (config.id === 'keys_acoustic_piano' || config.id === 'keys_bright_piano') {
          logPianoLoadStatus(true, { instrument: config.label, source: 'WebAudioFont' });
        }
        return instrumentPlayer;
      }
    } catch (e) {
      console.warn('[Instrument] WebAudioFont fallback failed', e);
    }
  }
  if (config.id === 'keys_acoustic_piano' || config.id === 'keys_bright_piano') {
    logPianoLoadStatus(false, { instrument: config.label, source: library ? library.id : 'unknown' });
  }
  if (HUD) HUD.textContent = `instrument load error: ${config.label}`;
  updateDisabledKeysForConfig();
  return null;
}
window.loadInstrument = loadInstrument;
window.getCurrentInstrumentName = () => currentInstrumentName;
// Initialize the playable keyboard when the module is ready. The hidden DOM
// picker is optional and must not be responsible for loading the default sound.
function loadDefaultInstrument() {
  if (musicPageDisposed || musicPageSignal?.aborted || instrumentPlayer || currentInstrumentName) return;
  const generation = beginInstrumentLoad(SINGLE_INSTRUMENT_SIDE, 'keys_acoustic_piano', 'Grand Piano');
  void loadInstrument('keys_acoustic_piano')
    .then(player => finishInstrumentLoad(SINGLE_INSTRUMENT_SIDE, generation, player))
    .catch(error => {
      console.warn('[Instrument] default piano load failed', error);
      finishInstrumentLoad(SINGLE_INSTRUMENT_SIDE, generation, null);
    });
}
function ensureAudio() {
  ensureAudioContext();
  if (!audioCtx) return;
  if (!instrumentLimiter) {
    instrumentLimiter = audioCtx.createDynamicsCompressor();
    instrumentLimiter.threshold.value = INSTRUMENT_LIMITER_SETTINGS.threshold;
    instrumentLimiter.knee.value = INSTRUMENT_LIMITER_SETTINGS.knee;
    instrumentLimiter.ratio.value = INSTRUMENT_LIMITER_SETTINGS.ratio;
    instrumentLimiter.attack.value = INSTRUMENT_LIMITER_SETTINGS.attack;
    instrumentLimiter.release.value = INSTRUMENT_LIMITER_SETTINGS.release;
  }
  if (!masterGain) {
    masterGain = audioCtx.createGain();
  }
  if (!instrumentCategoryGains) {
    instrumentCategoryGains = {};
    Object.keys(INSTRUMENT_MIX.categories).forEach((key) => {
      const gain = audioCtx.createGain();
      gain.gain.value = INSTRUMENT_MIX.categories[key];
      gain.connect(instrumentLimiter);
      instrumentCategoryGains[key] = gain;
    });
    instrumentLimiter.connect(masterGain);
  }
  if (masterGain) {
    try { masterGain.disconnect(); } catch { }
    ensureAudioMeterChain();
    if (audioMeterMix) {
      masterGain.connect(audioMeterMix);
    } else {
      masterGain.connect(audioCtx.destination);
    }
  }
  applyInstrumentMix();
}
function getInstrumentCategoryId(config) {
  const tab = config && config.tab ? String(config.tab).toLowerCase() : 'keys';
  return INSTRUMENT_MIX.categories.hasOwnProperty(tab) ? tab : 'keys';
}
function getInstrumentCategoryGain(config) {
  ensureAudio();
  const id = getInstrumentCategoryId(config);
  const node = instrumentCategoryGains ? instrumentCategoryGains[id] : null;
  if (node && !instrumentGainLogged.has(id)) {
    const siteVolume = getSiteVolume01();
    const master = siteVolume * INSTRUMENT_MIX.master * INSTRUMENT_MASTER_BOOST;
    const categoryGain = node.gain.value;
    console.log('[InstrumentMixer] gains', { category: id, master, categoryGain, effective: master * categoryGain });
    instrumentGainLogged.add(id);
  }
  return node || masterGain;
}
function getTrackGlowLevel(noteNumber) {
  const st = trackGlowState.get(noteNumber);
  if (!st) return null;
  return partGlowPriority.find(part => st[part] > 0) || null;
}
function updateKeyGlowMaterial(mesh, noteNumber) {
  if (!mesh) return;
  if (mesh.userData && mesh.userData._origMaterial === undefined) {
    mesh.userData._origMaterial = mesh.material;
  }
  const level = getTrackGlowLevel(noteNumber);
  if (disabledKeySet.has(noteNumber) && !level) {
    mesh.material = disabledKeyMat;
    if (mesh.material) mesh.material.needsUpdate = true;
    return;
  }
  let mat = null;
  if (partGlowMaterials.has(level)) {
    mat = partGlowMaterials.get(level);
  } else if (level === 'accomp') {
    mat = (isBlackKey(mesh) ? glowMatBlack : glowMatWhite);
  } else if ((keyActiveCount.get(noteNumber) || 0) > 0) {
    mat = (isBlackKey(mesh) ? glowMatBlack : glowMatWhite);
  }
  if (mat) {
    mesh.material = mat;
  } else {
    const orig = mesh.userData ? mesh.userData._origMaterial : null;
    if (orig) mesh.material = orig;
  }
  if (mesh.material) mesh.material.needsUpdate = true;
}
function applyTrackGlow(noteNumber, mesh, part, on) {
  const partName = String(part || '').toLowerCase();
  const tag = partGlowPriority.find(part => partName === part || partName.endsWith('-' + part)) || 'accomp';
  const st = trackGlowState.get(noteNumber) || {};
  st[tag] = Math.max(0, (st[tag] || 0) + (on ? 1 : -1));
  if (!Object.values(st).some(count => count > 0)) {
    trackGlowState.delete(noteNumber);
  } else {
    trackGlowState.set(noteNumber, st);
  }
  const targetMesh = mesh || midiKeyMap.get(noteNumber);
  updateKeyGlowMaterial(targetMesh, noteNumber);
  try { requestBackboardRedraw(); } catch { }
}
function applyKeyGlow(mesh, noteNumber, on) {
  if (!mesh) return;
  const cur = (keyActiveCount.get(noteNumber) || 0) + (on ? 1 : -1);
  const next = Math.max(0, cur);
  keyActiveCount.set(noteNumber, next);
  updateKeyGlowMaterial(mesh, noteNumber);
  // Request backboard redraw when visual key glow changes
  try { requestBackboardRedraw(); } catch { }
}
function applyPersistentHighlights() {
  PERSISTENT_HIGHLIGHTS.forEach((note) => {
    const mesh = midiKeyMap.get(note);
    if (mesh) applyKeyGlow(mesh, note, true);
  });
}
// ---- Track Metadata (moved earlier to avoid TDZ issues) ----
// Track metadata (adjust paths if actual filenames differ)
const TRACKS = {
  baby: {
    label: 'Baby',
    preserveMidiTempo: true,
    midiAudioOffsetMs: 0,
    videoCrop: { x: 60 / 1920, w: 1798 / 1920 },
    audioCandidates: [
      assetUrl('../music/Baby,-Just-Shut-Up!,-A-Lullaby.wav'),
      assetUrl('../music/Baby,-Just-Shut-Up!,-A-Lullaby.mp3')
    ],
    midi: assetUrl('../midi/prepared/baby/baby-piano.mid'),
    video: {
      // Matched against the video's companion Opus at landmarks across the song.
      // WAV is a faster score render; MP3 is the older video-matched export.
      timing: { scale: 1.0908, offsetMs: 1135 },
      mp3Timing: { scale: 1, offsetMs: -18 },
      lq: assetUrl('../Videos/music-page/baby-just-shut-up-a-lullaby-lq.webm'),
      hq: assetUrl('../Videos/music-page/baby-just-shut-up-a-lullaby-hq.webm')
    }
  },
  'snow-thanks': (() => {
    // Set this to false to restore the previous audio and five MIDI files.
    const USE_FLAUTIST_EXPORT = true;
    return {
    label: 'Who Invited the Flautist!?',
    audioCandidates: [assetUrl(USE_FLAUTIST_EXPORT ? '../music/who-invited-the-flautist.wav' : '../music/snow-thanks.mp3')],
    midi: USE_FLAUTIST_EXPORT ? assetUrl('../midi/who-invited-the-flautist.mid')
      : ['flute', 'oboe', 'clarinet', 'horn', 'bassoon'].map(part => assetUrl('../midi/prepared/snow-thanks/snow-thanks-' + part + '.mid')),
    // The export has a tempo track followed by five unnamed tracks. Their
    // order was matched to the previous parts by their note sequences.
    midiTrackParts: USE_FLAUTIST_EXPORT ? [null, 'flute', 'oboe', 'horn', 'tenor-sax', 'bassoon'] : null,
    preserveMidiTempo: true,
    video: {
      // [Current WAV seconds, original video seconds]. The video follows the
      // older tempo map, including a different ritardando and ending hold.
      timing: { landmarks: [
        [0, .12], [104.8695, 100.6206], [106.5059, 102.1206],
        [108.1275, 103.6206], [109.7347, 105.1206], [111.3276, 106.6206],
        [112.9065, 108.1206], [137.95, 132.1208], [142.3136, 136.9227],
        [146.8851, 141.7246], [148.0851, 142.9633], [149.2851, 144.3312],
        [150.4851, 145.8623], [151.6851, 147.5967], [157.539, 153.787]
      ] },
      mp3Timing: { scale: 1, offsetMs: 25 },
      lq: assetUrl('../Videos/music-page/snow-thanks-lq.webm'),
      hq: assetUrl('../Videos/music-page/snow-thanks-hq.webm')
    }
    };
  })(),
  raisins: {
    label: 'Raisins',
    preserveMidiTempo: true,
    // Musical landmarks in the WAV place the score about 0.94-0.98s later.
    midiAudioOffsetMs: 960,
    audioCandidates: [
      assetUrl('../music/Those-Raisins-Are-Mine!.wav'), // preferred if added later
      assetUrl('../music/Those-Raisins-Are-Mine!.mp3')
    ],
    midi: assetUrl('../midi/prepared/raisins/raisins-piano.mid'),
    video: {
      timing: { scale: 1, offsetMs: 34 },
      lq: assetUrl('../Videos/music-page/those-raisins-are-mine-lq.webm'),
      hq: assetUrl('../Videos/music-page/those-raisins-are-mine-hq.webm')
    }
  },
  forests: {
    label: 'Forests',
    preserveMidiTempo: true,
    midiAudioOffsetMs: 0,
    audioCandidates: [
      assetUrl('../music/No-Forests-Left-to-Give.wav'),
      assetUrl('../music/No-Forests-Left-to-Give.mp3')
    ],
    // Supports multiple MIDI parts to be merged
    midi: [
      assetUrl('../midi/prepared/forests/forests-accomp.mid'),
      assetUrl('../midi/prepared/forests/forests-harmony.mid'),
      assetUrl('../midi/prepared/forests/forests-melody.mid')
    ],
    video: {
      timing: { scale: 1, offsetMs: 80 },
      lq: assetUrl('../Videos/music-page/no-forests-left-to-give-lq.webm'),
      hq: assetUrl('../Videos/music-page/no-forests-left-to-give-hq.webm')
    }
  }
};
// Labs serves small MP3 copies made from these same WAV files (labs/standalone/score-audio),
// so they keep the WAV timing above. The portfolio keeps using the WAV files.
if (globalThis.SITE_STANDALONE) for (const [key, name] of [['baby', 'baby'], ['snow-thanks', 'flautist'], ['raisins', 'raisins'], ['forests', 'forests']]) {
  TRACKS[key].audioCandidates.unshift(assetUrl(`../score-audio/${name}.mp3`));
}
let currentTrackKey = 'baby';
let musicWelcome = true;
let musicTrackSelectionPending = false;
const MUSIC_TRACK_NAMES = Object.freeze({ baby: 'Baby, Just Shut Up: A Lullaby', 'snow-thanks': 'Who Invited the Flautist!?', raisins: 'Those Raisins Are Mine!', forests: 'No Forests Left to Give' });
trackTitleController = createTrackTitleController({ initial: 'Choose a Track', reducedMotion: prefersReducedMotion, onChange: () => renderTopPadGrid() });
trackTitleController.setSettings(trackTitleSettings);
trackTitleController.setContext({ isWelcome: true });

// Adjustable framing tightness (lower value = closer). Original was 1.55 (looser)
const FRAME_TIGHTNESS = 1; // higher => further camera distance
function fit(box) {
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z);
  const fov = cam.fov * Math.PI / 180;
  const dist = (maxDim / 2) / Math.tan(fov / 2) * FRAME_TIGHTNESS;
  fitDistance = dist;
  fitSizeY = size.y;

  if (controls && Number.isFinite(fitDistance)) {
    const hasMin = Number.isFinite(CAMERA_ZOOM_BOUNDS.minDistance);
    const hasMax = Number.isFinite(CAMERA_ZOOM_BOUNDS.maxDistance);
    controls.minDistance = hasMin ? Math.max(0.1, CAMERA_ZOOM_BOUNDS.minDistance) : Math.max(0.1, fitDistance * 0.9);
    controls.maxDistance = hasMax ? Math.max(controls.minDistance + 0.1, CAMERA_ZOOM_BOUNDS.maxDistance)
      : Math.max(controls.minDistance + 0.1, fitDistance * 1.25);
    const currentDist = cam.position.distanceTo(controls.target);
    if (currentDist < controls.minDistance || currentDist > controls.maxDistance) {
      const clamped = Math.min(controls.maxDistance, Math.max(controls.minDistance, currentDist));
      const dir = cam.position.clone().sub(controls.target).normalize();
      cam.position.copy(controls.target.clone().add(dir.multiplyScalar(clamped)));
    }
  }

  const direction = new THREE.Vector3(-0.26, -0.02, 0.95).normalize();
  const camPos = direction.clone().multiplyScalar(dist).add(center);

  cam.position.copy(camPos);
  cam.lookAt(center);
  controls.target.copy(center);
}
function collectKeys(node) {
  const found = [];
  const midiPattern = /^(\d{3})_([A-G](?:#|b)?\d)$/i; // extract MIDI number
  node.traverse(o => {
    if (o.isMesh) {
      const nm = o.name || '';
      const m = nm.match(midiPattern);
      if (m) {
        const midiNum = parseInt(m[1], 10);
        midiKeyMap.set(midiNum, o);
        found.push(o);
      } else if (/key|white|black/.test(nm.toLowerCase())) {
        found.push(o);
      }
    }
  });
  keyMeshes = found; console.log('Debug collect keys:', found.map(f => f.name));
  if (keyMeshes.length) {
    chooseMiddleKey();
  }
  // init pressState
  keyMeshes.forEach(k => pressState.set(k, 0));
  // Build animation state map for MIDI keys
  midiKeyMap.forEach((mesh, note) => {
    keyAnimState.set(note, { mesh, phase: 'idle', startMs: 0, fromAngle: 0, targetAngle: 0 });
  });
  applyPersistentHighlights();
  updateDisabledKeysForConfig(currentInstrumentConfig);
}
function chooseMiddleKey() {
  // Sort keys by world X position to find median (approx middle C)
  const positions = keyMeshes.map(k => {
    k.updateWorldMatrix(true, false);
    const p = new THREE.Vector3();
    k.getWorldPosition(p);
    return { mesh: k, x: p.x };
  }).sort((a, b) => a.x - b.x);
  const median = positions[Math.floor(positions.length / 2)];
  selectedKey = median.mesh;
  // Heuristic brighten highlight
  if (selectedKey.material && selectedKey.material.color) {
    selectedKey.material.emissive ||= new THREE.Color(0x000000);
    selectedKey.material.emissive.setHex(0x442266);
  }
  console.log('Selected middle key for demo:', selectedKey.name);
}
// Make all white keys share the C8 material so their finish matches visually
function unifyWhiteKeysToReference() {
  // Subtle ivory PBR material with vertex colors/maps disabled to avoid baked tints
  const ivory = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf8f3eb), // warm ivory
    metalness: 0.02,
    roughness: 0.30,
    envMapIntensity: 0.35,
    toneMapped: true,
    vertexColors: false
  });
  ivory.name = 'keys_white_ivory';
  midiKeyMap.forEach((mesh, note) => {
    if (isBlackNoteByNumber(Number(note))) return;
    if (!mesh || Array.isArray(mesh.material)) return;
    mesh.material = ivory;
    // Ensure no baked maps/vertex colors alter the tone
    if (mesh.material) {
      mesh.material.map = null;
      mesh.material.aoMap = null;
      mesh.material.lightMap = null;
      mesh.material.vertexColors = false;
    }
    // Gentle contact shadows on white keys; avoid them casting onto others
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    try { mesh.material.needsUpdate = true; } catch { }
    if (mesh.userData) mesh.userData._origMaterial = ivory;
  });
}
function isBlackKey(mesh) {
  // User guarantee: all black keys include a '#' in their name
  return /#/i.test(mesh?.name || '');
}
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  const dt = clock.getDelta();
  if (instrumentSlide.duration && performance.now() < instrumentSlide.start + instrumentSlide.duration + 100) requestBackboardRedraw();
  updateTopPadZoom();
  if (animationMixer) animationMixer.update(dt);
  const panelX = panelViewport(canvas, { includeNavigation: true }).offsetX;
  const viewWidth = canvas.clientWidth, viewHeight = canvas.clientHeight;
  if (panelX && viewWidth && viewHeight) {
    if (!cam.view?.enabled || Math.abs(cam.view.offsetX - panelX) > .01 || cam.view.fullWidth !== viewWidth || cam.view.fullHeight !== viewHeight)
      cam.setViewOffset(viewWidth, viewHeight, panelX, 0, viewWidth, viewHeight);
  } else if (cam.view?.enabled) cam.clearViewOffset();
  if (root && !musicPageDisposed && !musicPageSuspended && performance.now() >= musicOverlapAt) {
    musicOverlapAt = performance.now() + 50;
    musicOverlapUi ||= createProjectedOverlapUi({ motion: true, clearance: 8, hysteresis: 18 });
    cam.updateMatrixWorld(true);
    musicOverlapUi.setTargets(MUSIC_OVERLAP_TARGETS, projectObjectFootprint(root, cam, canvas.getBoundingClientRect()));
  }
  const fitWanted = !topPadVideo.focused && !topPadVideo.zoom;
  if (fitWanted !== viewportFitActive) { viewportFitActive = fitWanted; viewportFit.setActive(fitWanted); }
  viewportFit.update();
  stickyAdapter?.update();
  renderer.render(scene, cam);
  drawForegroundImpactEffects();
  if (root) {
    if (rootBaseY === 0 && typeof root.position?.y === 'number') {
      rootBaseY = root.position.y;
    }
    // The root is the video screen's parent. Freeze its view-dependent offset
    // throughout focus and return transitions so the camera's fitted target
    // cannot drift out of frame after projection.
    if (!topPadVideo.focused && !topPadVideo.zoom) {
      let autoYOffset = 0;
      try {
        const headerEl = document.getElementById('patterned-background');
        if (headerEl && typeof window !== 'undefined') {
          const rect = headerEl.getBoundingClientRect();
          const safeTop = document.body.dataset.headerLayout === 'legacy' && !centerOnViewport ? Math.max(0, rect.bottom || 0) : 0;
          const viewportH = Math.max(1, window.innerHeight || canvas.clientHeight || 1);
          const targetScreenY = (safeTop + viewportH) * 0.5;
          const boxCenter = new THREE.Vector3();
          new THREE.Box3().setFromObject(root).getCenter(boxCenter);
          const ndc = boxCenter.clone().project(cam);
          const desiredNdcY = 1 - (targetScreenY / viewportH) * 2;
          const desiredWorld = new THREE.Vector3(ndc.x, desiredNdcY, ndc.z).unproject(cam);
          autoYOffset = desiredWorld.y - boxCenter.y;
        }
      } catch { /* ignore auto-centering failures */ }
      autoCenterOffsetY = autoCenterOffsetY + (autoYOffset - autoCenterOffsetY) * Math.min(1, dt * 6);
      if (fitDistance && fitSizeY) {
        const currentDist = cam.position.distanceTo(controls.target);
        const shiftStart = fitDistance * 0.95;
        const shiftEnd = fitDistance * 0.7;
        const t = Math.max(0, Math.min(1, (shiftStart - currentDist) / Math.max(0.001, shiftStart - shiftEnd)));
        const shiftMax = fitSizeY * 0.14;
        root.position.y = rootBaseY - (shiftMax * t) + pianoYOffset + autoCenterOffsetY;
      }
    }
    const box = new THREE.Box3().setFromObject(root);
    const s = box.getSize(new THREE.Vector3());
    let midiLine = midiError ? 'midi:error' : (midiLoaded ? (playingMIDI ? `midi:${midiIndex}/${midiEvents.length}` : 'midi:ready') : 'midi:loading');
    let audioLine = audioError ? 'audio:error' : (audioReady ? (audioPlaying ? 'audio:playing' : 'audio:ready') : 'audio:loading');
    const trimInfo = audioReady ? ` trim:${audioTrimMs.toFixed(0)}ms` : '';
    // Live drift diagnostics: compare MIDI and audio elapsed clocks
    let driftLine = '';
    if (audioCtx && (audioPlaying || playingMIDI)) {
      const elapsedAudioMs = (audioCtx.currentTime - audioStartCtxTime) * 1000;
      const elapsedMidiMs = (audioCtx.currentTime - midiStartCtxTime) * 1000;
      const driftMs = elapsedMidiMs - elapsedAudioMs;
      driftLine = ` drift:${driftMs.toFixed(1)}ms`;
    }
    const camDist = cam.position.distanceTo(controls.target);
    const formatRangeLine = (label, cfg) => {
      const name = cfg && cfg.label ? cfg.label : 'Unknown';
      const min = (cfg && Number.isFinite(cfg.minNote)) ? cfg.minNote : 'n/a';
      const max = (cfg && Number.isFinite(cfg.maxNote)) ? cfg.maxNote : 'n/a';
      return `${label}: ${name}\nminNote: ${min} maxNote: ${max}`;
    };
    const leftCfg = getPanelConfigForSide('left');
    const rightCfg = getPanelConfigForSide('right');
    const leftRange = formatRangeLine('Lower instrument', leftCfg);
    const rightRange = formatRangeLine('Higher instrument', rightCfg);
    if (HUD) {
      HUD.textContent = `children:${root.children.length}\nsize:${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)}\nkeys:${keyMeshes.length}\n${midiLine}\n${audioLine}${trimInfo}${driftLine}\n${leftRange}\n${rightRange}\ntempos:${tempoMap.length} sentinels:${sentinelFilteredCount}\ncam:${cam.position.x.toFixed(2)},${cam.position.y.toFixed(2)},${cam.position.z.toFixed(2)}\nzoomDist:${camDist.toFixed(2)} pianoOffsetY:${pianoYOffset.toFixed(3)}`;
    }
    // Demo animation for selected key or fallback
    // Always update view-driven transforms (e.g., tablet stand)
    updateViewDrivenTransforms(dt);
    if (playingMIDI) {
      const elapsedMidiSec = audioCtx ? (audioCtx.currentTime - midiStartCtxTime) : 0;
      if (elapsedMidiSec >= 0) advanceMIDI(elapsedMidiSec * 1000);
    }
    updateKeyAnimations();
    keyAnimState.forEach(st => { if (st && st.mesh) clampKeyRotation(st.mesh); });
    updateTrackVideoSync();
    if (topPadVideo.mode !== 'idle' || trackVideo.active || (!musicWelcome && (audioPlaying || playingMIDI))
      || musicVideoLayoutTransition.duration > 0 || musicTrackIconTransition.duration > 0) {
      const nowMs = performance.now();
      if ((nowMs - topPadLastDrawMs) >= (1000 / TOPPAD_MAX_FPS)) {
        renderTopPadGrid();
        topPadLastDrawMs = nowMs;
      }
    } else if (pickerNeedsFrames()) {
      // Standalone piano: the picker's animation and text cooldown need frames of their own.
      const nowMs = performance.now();
      if ((nowMs - topPadLastDrawMs) >= (1000 / TOPPAD_MAX_FPS)) {
        renderTopPadGrid();
        topPadLastDrawMs = nowMs;
      }
    }
    if (topPadVideo.mode === 'playing' && !trackVideo.active) {
      try {
        syncAudioToVideo(topPadVideo.hqVideo, topPadVideo.audio, topPadVideo.syncState, {
          syncMs: getSyncOffsetMs()
        });
      } catch { }
    }
    // update backboard overlay
    try {
      const nowMs = performance.now();
      const playbackVisualsActive = (backboardViewMode === 'playback-mode')
        && (playingMIDI || audioPlaying || pendingNotes.length || activeFallingNotes.length || playbackParticles.length || savedAudioPosSec > 0);
      if (playbackVisualsActive) {
        try { renderBackboardOverlay(dt); } catch (error) { reportBackboardDrawError(error); }
        backboardDirty = false;
        lastBackboardDrawMs = nowMs;
      } else if (backboardDirty && (nowMs - lastBackboardDrawMs) >= (1000 / BACKBOARD_MAX_FPS)) {
        try { renderBackboardOverlay(dt); } catch (error) { reportBackboardDrawError(error); }
        backboardDirty = false;
        lastBackboardDrawMs = nowMs;
      }
    } catch { /* ignore */ }
  }
  updateInstrumentPickerPosition();
}
animate();
// Proper signature: (url, onLoad, onProgress, onError)
const MODEL_VERSION = 'v20261101-pedal-sleeve-1'; // bump to bust cache when GLB updated
const usingPianoShapeTester = /^(?:127\.0\.0\.1|localhost)$/.test(location.hostname)
  && new URLSearchParams(location.search).has('piano-shape-tester');
const pianoModelUrl = usingPianoShapeTester
  ? new URL('./intro-tester/current-piano-live.glb', import.meta.url).href
  : assetUrl('../assets/glb/toy-piano.glb');
loader.load(`${pianoModelUrl}?${MODEL_VERSION}`,
  gltf => {
    root = gltf.scene;
    if (PIANO_ONLY) shapeUpperTabletScreen(root, THREE.BufferAttribute);
    else growUpperTablet(root);
    scene.add(root);
    // Tablet screen content: skip the thumbnail player when using the top pad grid.
    if (!USE_TOPPAD_GRID) {
      try { setupMusicTabletScreen(root); } catch (e) { console.warn('setupMusicTabletScreen failed', e); }
    }
    // brightening + double side
    root.traverse(o => {
      if (/note_stickers|noteSticker|noteAccidental|noteText/i.test(o.name)) { stickerMeshes.push(o); o.visible = true; }
      if (!sustainPedalMesh && /(sustain|damper|right.*pedal|pedal.*right)/i.test(o.name)) {
        sustainPedalMesh = o;
      }
      if (!tabletStandMesh && /tablet_stand/i.test(o.name)) { tabletStandMesh = o; try { tabletStandCurrentAngle = (tabletStandMesh.rotation && typeof tabletStandMesh.rotation.x === 'number') ? tabletStandMesh.rotation.x : 0; tabletStandTargetAngle = tabletStandCurrentAngle; } catch { } }
      if (!topPadMesh && /(perpad_screen|pe'rpad_screen)/i.test(o.name)) {
        topPadMesh = o;
        console.log('Top pad mesh found:', topPadMesh?.name, topPadMesh?.type);
        try {
          let size = new THREE.Vector3(1, 1, 1);
          try {
            if (o.geometry) {
              if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
              const bb = o.geometry.boundingBox;
              if (bb) { bb.getSize(size); }
            }
          } catch { }
          if (!isFinite(size.x) || !isFinite(size.y) || !isFinite(size.z)) {
            try {
              o.updateMatrixWorld(true);
              size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
            } catch { }
          } else {
            try {
              o.updateMatrixWorld(true);
              const _p = new THREE.Vector3();
              const _q = new THREE.Quaternion();
              const _s = new THREE.Vector3(1, 1, 1);
              o.matrixWorld.decompose(_p, _q, _s);
              size.multiply(new THREE.Vector3(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z)));
            } catch { }
          }
          const dims = [size.x, size.y, size.z].map(v => Math.max(1e-6, v)).sort((a, b) => a - b);
          const planeH = dims[1];
          const planeW = dims[2];
          const aspect = planeW / planeH;
          topPadSurfaceAspect = aspect;
          createTopPadCanvas(aspect);
          const mats = Array.isArray(topPadMesh.material) ? topPadMesh.material : [topPadMesh.material];
          mats.forEach(m => {
            if (!m) return;
            m.map = topPadTexture;
            m.emissiveMap = topPadTexture;
            if (m.emissive && m.emissive.set) m.emissive.set(0xffffff);
            if (typeof m.emissiveIntensity === 'number') m.emissiveIntensity = 1.0;
            m.needsUpdate = true;
          });
          remapTextureToUvBounds(topPadMesh, topPadTexture);
        } catch (e) { console.warn('Top pad init failed', e); }
      }
      // Backboard screen for note info: look for mesh named SK_backboard_screen
      if (!backboardMesh && /SK_backboard_screen/i.test(o.name)) {
        backboardMesh = o;
        console.log('Backboard mesh found:', backboardMesh?.name, backboardMesh?.type);
        try {
          computedBackboardUVBounds = computeBackboardUVBoundsFromGeometry(o.geometry);
          if (computedBackboardUVBounds) {
            console.log('[BackboardUV] computed bounds', computedBackboardUVBounds);
            applyComputedBackboardUVBounds();
          }
          if (!backboardUvSampleLogged) {
            logBackboardUvSamples(o.geometry, 5);
            backboardUvSampleLogged = true;
          }
        } catch (e) { console.warn('[BackboardUV] bounds compute failed', e); }
        try {
          // Rotate 180 degrees around local Z so overlay is not upside-down
          backboardMesh.rotateZ(Math.PI);
        } catch (e) { console.warn('backboard rotate failed', e); }
        try {
          // Measure the backboard surface in LOCAL space so we don't double-apply parent scale
          let size = new THREE.Vector3(1, 1, 1);
          try {
            if (o.geometry) {
              if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
              const bb = o.geometry.boundingBox;
              if (bb) { bb.getSize(size); }
            }
          } catch { }
          if (!isFinite(size.x) || !isFinite(size.y) || !isFinite(size.z)) {
            try {
              o.updateMatrixWorld(true);
              size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
            } catch { }
          }
          const dims = [size.x, size.y, size.z].map(v => Math.max(1e-6, v)).sort((a, b) => a - b);
          const planeH = dims[1];
          const planeW = dims[2];
          const aspect = planeW / planeH;
          console.log('Backboard plane dims (local):', planeW.toFixed(4), planeH.toFixed(4), 'aspect:', aspect.toFixed(4));
          createBackboardCanvas(aspect);
          console.log('Backboard canvas:', backboardCanvas.width, backboardCanvas.height, 'css:', backboardCssW, backboardCssH, 'aspect:', (backboardCanvas.width / backboardCanvas.height).toFixed(4));
          backboardTexture = new THREE.CanvasTexture(backboardCanvas);
          try { backboardTexture.colorSpace = THREE.SRGBColorSpace; } catch { try { backboardTexture.encoding = THREE.sRGBEncoding; } catch { } }
          try { backboardTexture.flipY = false; } catch { }
          try { backboardTexture.generateMipmaps = true; } catch { }
          try { backboardTexture.minFilter = THREE.LinearMipmapLinearFilter; } catch { backboardTexture.minFilter = THREE.LinearFilter; }
          try { backboardTexture.magFilter = THREE.LinearFilter; } catch { backboardTexture.magFilter = THREE.LinearFilter; }
          try { backboardTexture.anisotropy = (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function') ? (renderer.capabilities.getMaxAnisotropy() || 1) : 1; } catch { }
          backboardTexture.wrapS = THREE.ClampToEdgeWrapping; backboardTexture.wrapT = THREE.ClampToEdgeWrapping;
          backboardTexture.needsUpdate = true;

          // Overlay plane only
          try {
            const planeGeom = new THREE.PlaneGeometry(planeW, planeH);
            const planeMat = new THREE.MeshBasicMaterial({
              map: backboardTexture,
              transparent: true,
              opacity: 1.0,
              depthWrite: false,
              toneMapped: false,
              side: THREE.DoubleSide
            });
            screenPlane = new THREE.Mesh(planeGeom, planeMat);
            screenPlane.name = 'UI_ScreenOverlay';
            screenPlane.position.set(0, 0, 0.01);
            // Rotate overlay 180deg so the canvas appears upright
            try { screenPlane.rotateZ(Math.PI); } catch { }
            screenPlane.renderOrder = 999;
            // Ensure overlay UI never writes to depth
            try { if (screenPlane.material) screenPlane.material.depthWrite = false; } catch { }
            backboardMesh.add(screenPlane);
            screenPlane.updateMatrixWorld(true);
          } catch (e) { console.warn('ScreenPlane creation failed', e); }

          // Hide the original backboard surface so only the overlay is visible
          try {
            const mats = Array.isArray(backboardMesh.material) ? backboardMesh.material : [backboardMesh.material];
            mats.forEach(m => {
              if (!m) return;
              m.transparent = true;
              m.opacity = 0;
              m.depthWrite = false;

              m.needsUpdate = true;
            });
          } catch (e) { console.warn('Unable to hide SK_backboard_screen base material', e); }

          // Overlay plane creation removed: we apply the backboard canvas texture
          // directly to the imported `SK_backboard_screen` material so the
          // circle drawn by `renderBackboardOverlay()` appears on the mesh.
          // Load piano_keymap.json for keyboard mapping.
          loadKeymap();
          // Detect UV island orientation to know if U runs left->right or was rotated/flipped in Blender
          try {
            const geom = o.geometry;
            if (geom && geom.isBufferGeometry && geom.attributes && geom.attributes.position && geom.attributes.uv) {
              const posAttr = geom.attributes.position;
              const uvAttr = geom.attributes.uv;
              const count = posAttr.count;
              // find extrema indices for X, Y, Z
              let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
              let iMinX = 0, iMaxX = 0, iMinY = 0, iMaxY = 0, iMinZ = 0, iMaxZ = 0;
              for (let i = 0; i < count; i++) {
                const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
                if (x < minX) { minX = x; iMinX = i; } if (x > maxX) { maxX = x; iMaxX = i; }
                if (y < minY) { minY = y; iMinY = i; } if (y > maxY) { maxY = y; iMaxY = i; }
                if (z < minZ) { minZ = z; iMinZ = i; } if (z > maxZ) { maxZ = z; iMaxZ = i; }
              }
              // choose vertical axis by span Y vs Z
              const spanY = maxY - minY; const spanZ = maxZ - minZ;
              const verticalAxis = (spanY >= spanZ) ? 'Y' : 'Z';
              // Compare UV.x at left-most and right-most mesh positions to detect mirrorU
              const uAtMinX = uvAttr.getX(iMinX); const uAtMaxX = uvAttr.getX(iMaxX);
              const mirrorU = (uAtMaxX < uAtMinX);
              // For V, compare UV.y at bottom vs top (using chosen vertical axis)
              const iBot = (verticalAxis === 'Y') ? iMinY : iMinZ;
              const iTop = (verticalAxis === 'Y') ? iMaxY : iMaxZ;
              const vAtBot = uvAttr.getY(iBot); const vAtTop = uvAttr.getY(iTop);
              const mirrorV = (vAtTop < vAtBot);
              // Detect axis swap: check whether UV changes more in U or V when moving along mesh X
              const du = Math.abs(uAtMaxX - uAtMinX);
              const dv = Math.abs(uvAttr.getY(iMaxX) - uvAttr.getY(iMinX));
              const swapped = dv > du;
              backboardUVCorrection = { swap: !!swapped, mirrorU: !!mirrorU, mirrorV: !!mirrorV };
              console.log('Backboard UV correction detected:', backboardUVCorrection, 'verticalAxis', verticalAxis, 'du', du.toFixed(3), 'dv', dv.toFixed(3));
            }
          } catch (e) { console.warn('backboard UV detect failed', e); }
          try { console.log('[BackboardUV] mirrorU', backboardUVCorrection ? backboardUVCorrection.mirrorU : false); } catch { }
        } catch (e) { console.warn('Backboard overlay setup failed', e); }
      }
      if (o.isMesh && o.material && o.material.color) {
        if (o.material.color.getHex() === 0x000000) o.material.color.set(0x333333);
        o.material.side = THREE.DoubleSide;
        o.frustumCulled = false;
      }
      // Set all shape keys (morph targets) to 1.0
      if (o.isMesh && Array.isArray(o.morphTargetInfluences)) {
        for (let i = 0; i < o.morphTargetInfluences.length; i++) {
          o.morphTargetInfluences[i] = usingPianoShapeTester ? 0.0 : 1.0;
        }
      }
      // Capture any material named 'glow' to use for active keys
      if (o.isMesh && o.material) {
        const mat = o.material;
        const name = (mat.name || '').toLowerCase();
        if (!glbGlowMaterial && /\bglow\b/.test(name)) {
          glbGlowMaterial = mat;
        }
      }
    });
    // initial box
    let box = new THREE.Box3().setFromObject(root);
    let size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    // Auto-scale if enormous (> 20 units) or microscopic (< 0.5)
    if (maxDim > 20 || maxDim < 0.5) {
      const scale = maxDim > 20 ? 10 / maxDim : 1 / maxDim; // shrink or enlarge toward ~10 units
      root.scale.setScalar(scale);
      root.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(root);
      size = box.getSize(new THREE.Vector3());
      console.warn('Applied auto-scale factor', scale.toFixed(5), 'new size:', size);
    }
    fit(box);
    collectKeys(root);
    computeKeyLanesFromWorld();
    maybeComputeKeymapCalibration();
    unifyWhiteKeysToReference();
    // Create our own sticker sprites (do not use mesh stickers). Hide original sticker meshes.
    try {
      // Build reverse map from CODE_TO_MIDI (midi -> display key char)
      const midiToKey = new Map();
      if (typeof CODE_TO_MIDI !== 'undefined') {
        const displayFromCode = (code) => {
          if (!code) return '';
          if (code.startsWith('Key')) return code.slice(3).toLowerCase();
          if (code.startsWith('Digit')) return code.slice(5);
          switch (code) {
            case 'Comma': return ',';
            case 'Period': return '.';
            case 'Slash': return '/';
            case 'Semicolon': return ';';
            case 'Quote': return "'";
            case 'BracketLeft': return '[';
            case 'BracketRight': return ']';
            case 'Backslash': return '\\';
            case 'Minus': return '−';
            case 'Equal': return '=';
            case 'Backspace': return '⌫';
            default: return code;
          }
        };
        CODE_TO_MIDI.forEach((v, k) => midiToKey.set(Number(v), displayFromCode(k)));
      }
      // helper: find nearest key mesh to a sticker mesh
      const findNearestMidiForMesh = (mesh) => {
        const p = new THREE.Vector3(); mesh.getWorldPosition(p);
        let best = null; let bestDist = Infinity;
        midiKeyMap.forEach((mMesh, mNum) => {
          try {
            const q = new THREE.Vector3(); mMesh.getWorldPosition(q);
            const d = p.distanceTo(q);
            if (d < bestDist) { bestDist = d; best = Number(mNum); }
          } catch { }
        });
        return (bestDist < 0.12) ? best : null; // threshold in world units
      };

      // Remove any previously created user stickers
      if (userStickersGroup) { safeRun(() => root.remove(userStickersGroup)); userStickersGroup = null; }
      userStickersGroup = new THREE.Group(); userStickersGroup.name = 'user_stickers_group';
      root.add(userStickersGroup);

      stickerMeshes.forEach(sm => {
        try {
          // hide original mesh so we can control clipping/appearance ourselves
          sm.visible = false;
          const midi = findNearestMidiForMesh(sm);
          if (midi == null) return; // no nearby key
          const keyChar = midiToKey.get(midi);
          if (!keyChar) return; // skip notes not mapped to keyboard

          // world position and slight offset toward camera to avoid z-fighting/clipping
          const pos = new THREE.Vector3(); sm.getWorldPosition(pos);
          const camPos = new THREE.Vector3(); cam.getWorldPosition(camPos);
          const towardCam = camPos.sub(pos).normalize();
          pos.add(towardCam.multiplyScalar(0.03));

          // size hint from sticker mesh bbox
          const bbox = new THREE.Box3().setFromObject(sm);
          const boxSize = bbox.getSize(new THREE.Vector3());
          const baseScale = Math.max(boxSize.x, boxSize.y, boxSize.z) * 1.8 || 0.12;

          // draw canvas texture for the key label (ASDF key char)
          const W = 256, H = 160;
          const c = document.createElement('canvas'); c.width = W; c.height = H;
          const ctx = c.getContext('2d');
          // rounded rect background (white) with subtle border
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(255,255,255,0.98)';
          const r = 12;
          ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(W - r, 0); ctx.quadraticCurveTo(W, 0, W, r); ctx.lineTo(W, H - r); ctx.quadraticCurveTo(W, H, W - r, H); ctx.lineTo(r, H); ctx.quadraticCurveTo(0, H, 0, H - r); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.stroke();
          // key character
          ctx.fillStyle = '#000'; ctx.font = 'bold 92px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(keyChar).toUpperCase(), W / 2, H / 2 + 6);

          const tex = new THREE.CanvasTexture(c); try { tex.encoding = THREE.sRGBEncoding; } catch { }
          tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;

          // Use sprite so it always faces camera and avoids complex UV/clipping
          const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false });
          const sprite = new THREE.Sprite(mat);
          sprite.position.copy(pos);
          sprite.scale.set(baseScale, baseScale * (H / W), 1);
          sprite.userData = { midi, key: keyChar };
          userStickersGroup.add(sprite);
        } catch (e) { console.warn('user sticker create failed', e); }
      });
      // Create QWERTY labels as camera-facing sprites so they never mirror and can be positioned above keys
      try {
        if (qwertyLabelsGroup) { safeRun(() => root.remove(qwertyLabelsGroup)); qwertyLabelsGroup = null; }
        qwertyLabelsGroup = new THREE.Group(); qwertyLabelsGroup.name = 'qwerty_labels_group';
        root.add(qwertyLabelsGroup);
        // Build midi->label from CODE_TO_MIDI if available
        const midiToKeyLabel = new Map();
        if (typeof CODE_TO_MIDI !== 'undefined') {
          const displayFromCode = (code) => {
            if (!code) return '';
            if (code.startsWith('Key')) return code.slice(3).toLowerCase();
            if (code.startsWith('Digit')) return code.slice(5);
            switch (code) { case 'Comma': return ','; case 'Period': return '.'; case 'Slash': return '/'; case 'Semicolon': return ';'; case 'BracketLeft': return '['; case 'BracketRight': return ']'; case 'Minus': return '-'; default: return code; }
          };
          CODE_TO_MIDI.forEach((midi, code) => midiToKeyLabel.set(Number(midi), displayFromCode(code)));
        }
        // Create a sprite per white key
        midiToKeyLabel.forEach((label, midi) => {
          try {
            const mNum = Number(midi);
            if (isBlackNoteByNumber(mNum)) return;
            const kMesh = midiKeyMap.get(mNum);
            if (!kMesh) return;
            // Position slightly above the key toward the camera to avoid black-key occlusion
            const pos = new THREE.Vector3(); kMesh.getWorldPosition(pos);
            const camPos = new THREE.Vector3(); cam.getWorldPosition(camPos);
            const towardCam = camPos.sub(pos).normalize();
            // small upward world offset plus toward-camera offset
            pos.y += 0.03;
            pos.addScaledVector(towardCam, 0.03);
            // Size based on key physical width
            const bbox = new THREE.Box3().setFromObject(kMesh);
            const bsz = bbox.getSize(new THREE.Vector3());
            const baseScale = Math.max(0.03, (bsz.x || 0.04) * 0.9);
            const Wc = 128, Hc = 96; const c = document.createElement('canvas'); c.width = Wc; c.height = Hc;
            const ctx = c.getContext('2d'); ctx.clearRect(0, 0, Wc, Hc);
            // Draw transparent background and text with subtle shadow
            const fontPx = Math.max(18, Math.round(Math.min(48, Wc * 0.28)));
            ctx.font = `bold ${fontPx}px system-ui, Arial, sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(String(label).toUpperCase(), Wc / 2 + 1, Hc / 2 + 1);
            ctx.fillStyle = 'white'; ctx.fillText(String(label).toUpperCase(), Wc / 2, Hc / 2);
            const tex = new THREE.CanvasTexture(c); try { tex.encoding = THREE.sRGBEncoding; } catch { }
            tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
            const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false });
            const sprite = new THREE.Sprite(mat);
            sprite.position.copy(pos);
            sprite.scale.set(baseScale, baseScale * (Hc / Wc) * 0.9, 1);
            // store metadata so labels can be rebuilt to show note names or QWERTY
            try { sprite.userData = { midi: mNum, qwerty: String(label), noteName: getKeymapNoteName ? getKeymapNoteName(mNum) : null }; } catch { sprite.userData = { midi: mNum, qwerty: String(label), noteName: null }; }
            qwertyLabelsGroup.add(sprite);
          } catch { /* ignore single-label failures */ }
        });
      } catch (e) { console.warn('qwerty label generation failed', e); }
    } catch (e) { console.warn('user sticker generation failed', e); }
    musicHighlights?.dispose();
    musicHighlights = bindMusicHighlights({
      model: root,
      lights: [hemi, keyLight, fillLight, rimLight, underLight, subtleAmbient],
      keyMaterials: [glowMatBlack, glowMatWhite, ...partGlowMaterials.values()],
      signal: musicPageSignal
    });
    if (sustainPedalGlowMat) musicHighlights.registerMaterial(sustainPedalGlowMat, .35);
    // After keys are collected and backboard identified, generate runtime keymap via raycasting
    try {
      if (backboardMesh && keyMeshes && keyMeshes.length) {
        if (!jsonKeymapLoaded) {
          generateRuntimeKeymap(backboardMesh, keyMeshes);
        } else {
          console.log('Skipping raycast keymap generation because keymap loaded');
        }
        applyPersistentHighlights();
      }
    } catch (e) { console.warn('generateRuntimeKeymap failed', e); }
    // Ensure all individual keys have scale 1
    safeRun(() => keyMeshes.forEach(k => { if (k && k.scale) k.scale.setScalar(1); }), 'key scale normalize');
    // Recenter origin after potential scaling
    const c = box.getCenter(new THREE.Vector3()); root.position.sub(c);
    // Recompute box after recenter to ensure framing updates for new geometry (e.g., pedals)
    const box2 = new THREE.Box3().setFromObject(root);
    fit(box2);
    renderer.domElement.__musicSharedMouse?.captureDefaultPose?.();
    // Refresh world-derived lanes after recenter so backboard mapping aligns
    computeKeyLanesFromWorld();
    if (usingPianoShapeTester && window.musicPianoIntroConstructor?.element) {
      const linkage = createPianoShapeLinkage({ root, THREE, renderer, midiKeys: midiKeyMap,
        labelGroups: [userStickersGroup, qwertyLabelsGroup] });
      const removeShapeControls = mountPianoShapeControls(window.musicPianoIntroConstructor.element, root, () => {
        linkage.update();
        const available = testerInstrumentSpace(backboardCssW, backboardCssH);
        if (available) updateContractedInstrumentMode(available.fitsDual);
        requestBackboardRedraw();
      });
      musicPageSignal?.addEventListener('abort', () => { removeShapeControls(); linkage.dispose(); }, { once: true });
    }
    console.log('GLB loaded. Final box size:', size, 'post-recenter size:', box2.getSize(new THREE.Vector3()));
    // If there are animations, prepare subclips and lock pose initially
    if (gltf.animations && gltf.animations.length) {
      const clips = gltf.animations;
      animationMixer = new THREE.AnimationMixer(root);
      clips.forEach(clip => {
        // Create subclips for requested ranges
        const subA = THREE.AnimationUtils.subclip(clip, (clip.name || 'clip') + ':A', 1, 140, LOCK_FPS);
        const subB = THREE.AnimationUtils.subclip(clip, (clip.name || 'clip') + ':B', 151, 300, LOCK_FPS);
        const actA = animationMixer.clipAction(subA); actA.setLoop(THREE.LoopOnce, 0); actA.clampWhenFinished = true; animActionsA.push(actA);
        const actB = animationMixer.clipAction(subB); actB.setLoop(THREE.LoopOnce, 0); actB.clampWhenFinished = true; animActionsB.push(actB);
        // Lock pose at frame 140 initially
        const baseAction = animationMixer.clipAction(clip);
        baseAction.play();
        const frameTime = LOCK_FRAME / LOCK_FPS;
        baseAction.time = Math.min(frameTime, clip.duration);
        animationMixer.update(0);
        baseAction.paused = true;
        console.log(`Prepared subclips for '${clip.name || '(unnamed)'}' and locked at frame ${LOCK_FRAME}`);
      });
    } else {
      console.log('No animations found to lock.');
    }
  },
  prog => {
    const pct = prog.total ? (prog.loaded / prog.total) * 100 : 0;
    if (HUD) HUD.textContent = `Loading GLB: ${pct.toFixed(1)}%`;
  },
  err => {
    console.error('GLB load FAILED', err);
    if (HUD) HUD.textContent = 'GLB load FAILED';
  }
);
// Resize listener
function resizePianoScene() {
  const w = canvas.parentElement.clientWidth; const h = canvas.parentElement.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  if (topPadVideo.focused) {
    const focus = computeTopPadZoomTarget();
    if (focus && topPadVideo.zoom) {
      topPadVideo.zoom.toPos.copy(focus.position);
      topPadVideo.zoom.toTarget.copy(focus.target);
      topPadVideo.zoom.toUp.copy(focus.up);
    } else if (focus) {
      cam.position.copy(focus.position);
      controls.target.copy(focus.target);
      cam.up.copy(focus.up);
      controls.update();
    }
  }
}
window.addEventListener('resize', resizePianoScene);
window.addEventListener('site:header-layout-change', resizePianoScene);
window.addEventListener('site:music-center-change', resizePianoScene);
resizePianoScene();
// ---- MIDI Parsing & Playback ----
function readVLQ(data, offset) {
  let value = 0; let i = offset; let byte;
  do { byte = data[i++]; value = (value << 7) | (byte & 0x7f); } while (byte & 0x80);
  return { value, next: i };
}
function getForestsPartFromUrl(url) {
  const u = String(url || '').toLowerCase();
  if (u.includes('melody')) return 'melody';
  if (u.includes('harmony')) return 'harmony';
  if (u.includes('accomp')) return 'accomp';
  return 'accomp';
}
async function loadMIDI(urlOrArray, generation = trackLoadGeneration, trackKey = currentTrackKey) {
  try {
    const urls = Array.isArray(urlOrArray) ? urlOrArray : [urlOrArray];
    const fetched = await Promise.all(urls.map(async url => {
      const response = await fetch(encodeURI(url));
      if (!response.ok) throw new Error('MIDI HTTP ' + response.status + ': ' + url);
      return { url, buffer: await response.arrayBuffer() };
    }));
    if (generation !== trackLoadGeneration || musicPageDisposed) return;
    const parsed = fetched.map(({ url, buffer }) => {
      const part = trackKey === 'snow-thanks'
        ? Object.keys(snowThanksPartColors).find(name => String(url).includes('snow-thanks-' + name))
        : trackKey === 'forests' ? getForestsPartFromUrl(url) : null;
      return parseMIDIToEventList(new Uint8Array(buffer), part, TRACKS[trackKey]?.midiTrackParts);
    });
    if (parsed.some(data => !data?.events?.some(event => event.type === 'on'))) throw new Error('A MIDI part has no notes');
    const expectedParts = TRACKS[trackKey]?.midiTrackParts?.filter(Boolean) || [];
    if (expectedParts.some(part => !parsed.some(data => data.events.some(event => event.type === 'on' && event.part === part)))) {
      throw new Error('A combined MIDI track has no notes for an expected instrument');
    }
    tempoMap = parsed[0].tempoMap;
    midiEvents = parsed.flatMap(data => data.events).sort((a, b) => a.timeMs - b.timeMs);
    sustainEventTimes = midiEvents.filter(e => e.type === 'cc64' && (e.value | 0) >= 64).map(e => e.timeMs);
    filterSentinelNotes(trackKey); computeMidiActiveSpan(); recomputeStretch();
    midiLoaded = true; midiError = false;
    console.log('[Track:' + trackKey + '] All MIDI parts ready:', parsed.length, 'events:', midiEvents.length);
    updatePlayButton();
  } catch (e) {
    if (generation !== trackLoadGeneration || musicPageDisposed) return;
    console.error('MIDI load failed:', e); midiError = true; updatePlayButton();
  }
}
function parseMIDIToEventList(bytes, partName, trackParts = null) {
  // Two-pass parser: collect events in ticks and tempo changes, then map ticks->ms.
  let p = 0;
  function readStr(n) { const s = String.fromCharCode(...bytes.slice(p, p + n)); p += n; return s; }
  const header = readStr(4); if (header !== 'MThd') { console.error('Bad MIDI header'); return; }
  const hdrLen = (bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]; p += 4;
  const format = (bytes[p] << 8) | bytes[p + 1]; p += 2;
  const nTracks = (bytes[p] << 8) | bytes[p + 1]; p += 2;
  const localTPQ = (bytes[p] << 8) | bytes[p + 1]; p += 2;
  p += hdrLen - 6;
  console.log('MIDI header', { format, nTracks, ticksPerQuarter: localTPQ });
  const eventsTicks = []; // {tick,type,note,velocity,chan,value}
  const tempoTicks = [{ tick: 0, tempo: tempoUsPerQuarter }];
  for (let track = 0; track < nTracks; track++) {
    const eventPart = trackParts ? (trackParts[track] ?? null) : partName;
    const id = readStr(4); if (id !== 'MTrk') { console.warn('Non-track chunk', id); break; }
    const len = (bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]; p += 4;
    const end = p + len; let tick = 0; let runningStatus = 0;
    while (p < end) {
      const { value: delta, next: nxt } = readVLQ(bytes, p); p = nxt; tick += delta;
      let status = bytes[p];
      if (status < 0x80) { status = runningStatus; } else { p++; runningStatus = status; }
      if (status === 0xff) {
        const type = bytes[p++];
        const { value: mlen, next: n2 } = readVLQ(bytes, p); p = n2;
        if (type === 0x51 && mlen === 3) {
          const tempo = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
          tempoTicks.push({ tick, tempo });
        }
        p += mlen; continue;
      }
      if (status === 0xf0 || status === 0xf7) { const { value: slen, next: n3 } = readVLQ(bytes, p); p = n3 + slen; continue; }
      const typeNib = status & 0xf0; const chan = status & 0x0f;
      if (typeNib === 0x90 || typeNib === 0x80) {
        const note = bytes[p++]; const vel = bytes[p++];
        const isOn = (typeNib === 0x90 && vel > 0);
        eventsTicks.push({ tick, type: isOn ? 'on' : 'off', note, velocity: vel, chan, part: eventPart });
      } else if (typeNib === 0xb0) {
        const controller = bytes[p++]; const value = bytes[p++];
        if (controller === 64) { // sustain pedal
          eventsTicks.push({ tick, type: 'cc64', value, chan, part: eventPart });
        }
      } else {
        if (typeNib === 0xc0 || typeNib === 0xd0) { p += 1; } else { p += 2; }
      }
    }
  }
  // Build segments
  tempoTicks.sort((a, b) => a.tick - b.tick);
  const localTempoMap = []; let accMs = 0; let prevTick = 0; let currentTempo = tempoTicks[0].tempo;
  localTempoMap.push({ tick: 0, timeMs: 0, tempo: currentTempo });
  for (let i = 1; i < tempoTicks.length; i++) {
    const T = tempoTicks[i].tick; const dt = T - prevTick;
    accMs += (dt * currentTempo) / localTPQ / 1000; prevTick = T; currentTempo = tempoTicks[i].tempo;
    localTempoMap.push({ tick: T, timeMs: accMs, tempo: currentTempo });
  }
  function tickToMs(T) {
    let idx = 0; for (let i = localTempoMap.length - 1; i >= 0; i--) { if (localTempoMap[i].tick <= T) { idx = i; break; } }
    const seg = localTempoMap[idx]; return seg.timeMs + ((T - seg.tick) * seg.tempo) / localTPQ / 1000;
  }
  const localEvents = eventsTicks.map(e => ({ timeMs: tickToMs(e.tick), type: e.type, note: e.note, velocity: e.velocity, chan: e.chan, value: e.value, part: e.part }));
  localEvents.sort((a, b) => a.timeMs - b.timeMs);
  return { events: localEvents, tempoMap: localTempoMap, ticksPerQuarter: localTPQ };
}
// Identify and remove the very first and very last export markers per MIDI part.
// Markers can share a boundary time with other markers or musical notes.
const SENTINEL_VEL_MAX = 8;      // <= 8 considered inaudible
const SENTINEL_DUR_MS_MAX = 120; // <= 120ms considered short
function filterSentinelNotes(trackKey) {
  const active = new Map();
  const pairs = [];
  const edgesByPart = new Map();
  for (let i = 0; i < midiEvents.length; i++) {
    const ev = midiEvents[i];
    if (ev.type === 'on') {
      const key = midiEventKey(ev);
      if (!active.has(key)) active.set(key, []);
      active.get(key).push(i);
    } else if (ev.type === 'off') {
      const key = midiEventKey(ev);
      const queue = active.get(key);
      const onIdx = queue?.shift();
      if (onIdx !== undefined) {
        const on = midiEvents[onIdx];
        pairs.push({ onIdx, offIdx: i, on, off: ev });
        const edges = edgesByPart.get(on.part) || { firstOn: Infinity, lastOff: -Infinity };
        edges.firstOn = Math.min(edges.firstOn, on.timeMs);
        edges.lastOff = Math.max(edges.lastOff, ev.timeMs);
        edgesByPart.set(on.part, edges);
        if (!queue.length) active.delete(key);
      }
    }
  }
  const toRemoveIdx = new Set();
  for (const { onIdx, offIdx, on, off } of pairs) {
    const { firstOn, lastOff } = edgesByPart.get(on.part);
    if (on.timeMs !== firstOn && off.timeMs !== lastOff) continue;
    const duration = off.timeMs - on.timeMs;
    const quietMarker = on.velocity <= SENTINEL_VEL_MAX && duration <= SENTINEL_DUR_MS_MAX;
    // This export used a full-velocity D#6 for both markers, at most two ticks.
    const raisinsMarker = trackKey === 'raisins' && on.note === 87 && on.velocity === 100 && duration <= 11;
    if (quietMarker || raisinsMarker) {
      toRemoveIdx.add(onIdx);
      toRemoveIdx.add(offIdx);
    }
  }
  if (toRemoveIdx.size) midiEvents = midiEvents.filter((_, i) => !toRemoveIdx.has(i));
  sentinelFilteredCount = toRemoveIdx.size / 2;
  midiFirstNoteMs = midiEvents.find(event => event.type === 'on')?.timeMs ?? 0;
  markMidiNoteSpansDirty();
}
function computeMidiActiveSpan() {
  // With sentinels removed, first ON is midiFirstNoteMs; find last OFF
  let lastOff = 0;
  for (let i = midiEvents.length - 1; i >= 0; i--) {
    const ev = midiEvents[i];
    if (ev.type === 'off') { lastOff = ev.timeMs; break; }
  }
  if (lastOff > midiFirstNoteMs) {
    midiActiveDurationMs = lastOff - midiFirstNoteMs;
  } else {
    midiActiveDurationMs = 0;
  }
}
function recomputeStretch() {
  if (TRACKS[currentTrackKey]?.preserveMidiTempo) {
    midiStretch = 1;
  } else if (audioActiveDurationMs > 0 && midiActiveDurationMs > 0) {
    const raw = audioActiveDurationMs / midiActiveDurationMs;
    const clamped = Math.min(1 + STRETCH_CLAMP, Math.max(1 - STRETCH_CLAMP, raw));
    midiStretch = clamped;
  } else {
    midiStretch = 1.0;
  }
  // Stretch impacts adjusted times; rebuild fall schedule if MIDI already loaded
}
function markMidiNoteSpansDirty() {
  midiNoteSpansDirty = true;
}
function rebuildMidiNoteSpans() {
  midiNoteSpansDirty = false;
  midiNoteSpans = [];
  if (!midiEvents || !midiEvents.length) return;
  const active = new Map(); // key "chan:note" -> stack of on events
  for (const ev of midiEvents) {
    if (ev.type === 'on') {
      const key = midiEventKey(ev);
      if (!active.has(key)) active.set(key, []);
      active.get(key).push(ev);
    } else if (ev.type === 'off') {
      const key = midiEventKey(ev);
      const stack = active.get(key);
      if (stack && stack.length) {
        const on = stack.shift();
        const startMs = on.timeMs;
        const endMs = ev.timeMs;
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
          midiNoteSpans.push({
            note: on.note,
            startMs,
            endMs,
            velocity: on.velocity,
            part: on.part || null
          });
        }
      }
    }
  }
  if (currentTrackKey === 'snow-thanks' && TRACKS[currentTrackKey].midiTrackParts) markFlautistExpressions(midiNoteSpans);
}
function ensureMidiNoteSpans() {
  if (midiNoteSpansDirty) rebuildMidiNoteSpans();
  return midiNoteSpans;
}
function adjustMidiTimeMs(rawMs) {
  return midiFirstNoteMs + (rawMs - midiFirstNoteMs) * (midiStretch / Math.max(1e-6, currentPlaybackRate));
}
function getTransportNowSec() {
  if (playbackPaused) return pausedTransportSec;
  if (!audioCtx) return 0;
  return audioCtx.currentTime - transportStartAudioTime;
}
// Smoothed display clock for falling notes. audioCtx.currentTime advances in audio-buffer
// chunks (often 10-20 ms, coarser in Firefox), so frames alternately repeat or double-step
// and the notes judder. This clock advances with the frame timer and is steered gently
// toward the audio clock, so it stays in sync without inheriting the steps. Audio and MIDI
// scheduling keep using getTransportNowSec() directly.
const VISUAL_CLOCK_SNAP_SEC = 0.15; // larger gaps are seeks, rebases or stalls: jump straight there
const VISUAL_CLOCK_STEER_PER_SEC = 6; // fraction of the remaining error corrected per second
const VISUAL_CLOCK_MAX_LEAD_SEC = 0.03; // never run more than 30 ms ahead of the audio clock
const visualClock = { sec: null, atMs: 0 };
function getSmoothedTransportSec() {
  const target = getTransportNowSec();
  const nowMs = performance.now();
  if (playbackPaused || !audioCtx || audioCtx.state !== 'running' || visualClock.sec == null) {
    visualClock.sec = target;
    visualClock.atMs = nowMs;
    return target;
  }
  const dt = Math.max(0, Math.min(0.1, (nowMs - visualClock.atMs) / 1000));
  let next = visualClock.sec + dt;
  const error = target - next;
  if (Math.abs(error) > VISUAL_CLOCK_SNAP_SEC) {
    next = target;
  } else {
    next += error * Math.min(1, dt * VISUAL_CLOCK_STEER_PER_SEC);
    // Never step backwards (that reads as flicker) and never outrun a stalled audio clock.
    next = Math.max(visualClock.sec, Math.min(next, target + VISUAL_CLOCK_MAX_LEAD_SEC));
  }
  visualClock.sec = next;
  visualClock.atMs = nowMs;
  return next;
}
function getVisualNowSec() {
  const baseSec = (midiFirstNoteMs || 0) / 1000;
  return getSmoothedTransportSec() - baseSec;
}

function getTrackMidiOnsetMs() {
  const offset = TRACKS[currentTrackKey]?.midiAudioOffsetMs;
  return Number.isFinite(offset) ? (midiFirstNoteMs || 0) + offset : audioOnsetMs;
}
function getMidiElapsedMsForAudioPos(posSec) {
  return midiElapsedForAudioPosition(posSec, midiFirstNoteMs || 0,
    getTrackMidiOnsetMs() - audioTrimMs, currentPlaybackRate, getTrackMidiSyncOffsetMs());
}
function resetPlaybackVisuals() {
  pendingNotes = [];
  activeFallingNotes = [];
  playbackParticles = [];
  lastParticleFrameMs = null;
  visualClock.sec = null;
}

function getPlaybackPositionSec() {
  if (!audioCtx) return savedAudioPosSec || 0;
  if (audioPlaying) {
    return savedAudioPosSec + Math.max(0, (audioCtx.currentTime - audioStartCtxTime) * currentPlaybackRate);
  }
  return savedAudioPosSec || 0;
}

function getTrackDurationSec() {
  if (audioBuffer && Number.isFinite(audioBuffer.duration)) return Math.max(0, audioBuffer.duration - audioTrimMs / 1000);
  if (audioActiveDurationMs > 0) return audioActiveDurationMs / 1000;
  const v = trackVideo && trackVideo.hqVideo;
  return v && Number.isFinite(v.duration) ? v.duration : 0;
}

function resumeSavedTrackPlayback() {
  const now = audioCtx.currentTime;
  const t0 = now + .05;
  const elapsedMs = getMidiElapsedMsForAudioPos(savedAudioPosSec);
  midiStartCtxTime = t0 - elapsedMs / 1000;
  transportStartAudioTime = midiStartCtxTime;
  buildPendingNotes();
  midiIndex = rebuildNoteStateAtElapsed(elapsedMs);
  rebuildFallingNotesAtElapsed(elapsedMs / 1000 - midiFirstNoteMs / 1000);
  playbackPaused = false;
  pausedTransportSec = 0;
  pausedMidiElapsedMs = 0;
  startAudio(50, t0);
  playingMIDI = true;
  startTrackVideoPlayback(currentTrackKey, { seek: false });
  setBackboardViewMode('playback-mode');
  updatePlayButton(); renderTopPadGrid();
}

function prepareTrackVideoSeek(posSec, resume) {
  const video = trackVideo.active && trackVideo.hqVideo;
  if (!video || video.error || typeof video.addEventListener !== 'function') return false;
  const target = Math.max(0, Math.min(Number.isFinite(video.duration) ? video.duration : Infinity,
    getTrackVideoTargetTime(posSec)));
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < .05) return false;
  const request = ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  const load = trackLoadGeneration;
  let timeout, decoderRetry;
  let finished = false;
  const cleanup = () => {
    finished = true;
    clearTimeout(timeout);
    clearTimeout(decoderRetry);
    video.removeEventListener('loadedmetadata', retryTarget);
    video.removeEventListener('error', finish);
    for (const event of ['seeked', 'canplay', 'loadeddata']) video.removeEventListener(event, ready);
    musicPageSignal?.removeEventListener('abort', cleanup);
    if (cancelPendingTrackSeek === cleanup) cancelPendingTrackSeek = null;
  };
  cancelPendingTrackSeek = cleanup;
  const finish = () => {
    if (finished) return;
    cleanup();
    if (request === trackSeekGeneration && load === trackLoadGeneration && !musicPageDisposed && savedAudioPosSec === posSec) resume();
  };
  const ready = () => {
    if (finished || video.seeking || video.readyState < 2) return;
    video.pause();
    finish();
  };
  const retryTarget = () => {
    if (finished) return;
    try { video.currentTime = target; } catch { }
    try { video.play().catch(() => { }); } catch { }
  };
  for (const event of ['seeked', 'canplay', 'loadeddata']) video.addEventListener(event, ready);
  video.addEventListener('error', finish);
  musicPageSignal?.addEventListener('abort', cleanup, { once: true });
  // Pausing and immediately seeking a running VP9 decoder can deadlock its
  // frame request. Keep the muted picture running while the audio clock waits.
  try { if (video.paused) video.play().catch(() => { }); } catch { }
  try { video.currentTime = target; } catch { }
  // Recover a decoder that accepted the time but never produced the sought
  // frame. Reset once, then seek from metadata; never chase the moving audio.
  decoderRetry = setTimeout(() => {
    if (finished || !video.seeking || video.readyState >= 2) return;
    video.addEventListener('loadedmetadata', retryTarget, { once: true });
    try { video.load(); } catch { }
  }, 300);
  // Stop chasing a moving audio position while a VP9 seek is still decoding.
  // If video fails, allow the recorded performance to continue on its own.
  timeout = setTimeout(finish, 8000);
  queueMicrotask(ready);
  return true;
}

function seekTrackToRatio(ratio) {
  if (!audioCtx || !audioReady || !midiLoaded) return;
  // A drag can issue another seek while decoding has temporarily stopped the
  // audio. Preserve the pending resume intent before cancelling that request.
  const wasPlaying = !!(audioPlaying || playingMIDI || cancelPendingTrackSeek);
  ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  const dur = getTrackDurationSec();
  if (!Number.isFinite(dur) || dur <= 0) return;
  const targetSec = Math.max(0, Math.min(dur, dur * Math.max(0, Math.min(1, ratio || 0))));
  // A stopped source may deliver `ended` after the new source starts. Its
  // callback must not reset the replacement transport or close its video.
  if (audioSource) audioSource.onended = null;
  ignoreAudioEndedOnce = false;
  disposeAudioSource('seekTrack cleanup');
  audioPlaying = false;
  playingMIDI = false;
  stopAllNotesAndPedal();
  suppressedNoteOffEvents.clear();
  suppressNoteEventsUntilMs = 0;
  savedAudioPosSec = targetSec;
  const now = audioCtx.currentTime;
  const lead = 0.05;
  const t0 = now + lead;
  const midiElapsedMs = getMidiElapsedMsForAudioPos(savedAudioPosSec);
  midiStartCtxTime = t0 - (midiElapsedMs / 1000);
  transportStartAudioTime = midiStartCtxTime;
  midiIndex = rebuildNoteStateAtElapsed(midiElapsedMs);
  const seekNowSec = (midiElapsedMs / 1000) - ((midiFirstNoteMs || 0) / 1000);
  rebuildFallingNotesAtElapsed(seekNowSec);
  if (wasPlaying && trackVideo.active && typeof trackVideo.hqVideo?.addEventListener === 'function'
    && prepareTrackVideoSeek(savedAudioPosSec, resumeSavedTrackPlayback)) {
    playbackPaused = true;
    pausedTransportSec = midiElapsedMs / 1000;
    pausedMidiElapsedMs = midiElapsedMs;
    updatePlayButton(); renderTopPadGrid();
    return;
  }
  if (wasPlaying) {
    playbackPaused = false;
    pausedTransportSec = 0;
    pausedMidiElapsedMs = 0;
    startAudio((t0 - now) * 1000, t0);
    audioStartCtxTime = t0;
    playingMIDI = true;
    if (trackVideo.active && trackVideo.key === currentTrackKey) syncTrackVideoToPlayback(true);
    else startTrackVideoPlayback(currentTrackKey);
  } else {
    playbackPaused = true;
    pausedTransportSec = midiElapsedMs / 1000;
    pausedMidiElapsedMs = midiElapsedMs;
    syncTrackVideoToPlayback(false);
  }
  setBackboardViewMode('playback-mode');
  updatePlayButton();
  updateDisabledKeysForConfig();
  renderTopPadGrid();
}

function getTrackVideoElements(key) {
  if (trackVideoElements.has(key)) return trackVideoElements.get(key);
  const track = TRACKS[key];
  if (!track || !track.video) return null;
  const lq = document.createElement('video');
  lq.crossOrigin = 'anonymous';
  lq.src = track.video.lq;
  lq.muted = true;
  lq.loop = false;
  lq.preload = 'auto';
  lq.playsInline = true;
  lq.setAttribute('playsinline', '');
  const hq = document.createElement('video');
  hq.crossOrigin = 'anonymous';
  // In the simplified piano, small touch screens play the lighter file.
  const light = PIANO_ONLY && globalThis.matchMedia?.('(pointer: coarse) and (max-width: 1100px)').matches;
  hq.src = light ? track.video.lq : track.video.hq;
  if (PIANO_ONLY) lq.preload = 'metadata';
  hq.muted = true;
  hq.loop = false;
  hq.preload = 'auto';
  hq.playsInline = true;
  hq.setAttribute('playsinline', '');
  const entry = { lq, hq };
  trackVideoElements.set(key, entry);
  return entry;
}

function getTrackVideoTiming(posSec) {
  const video = TRACKS[currentTrackKey]?.video;
  const timing = (/\.mp3(?:$|[?#])/i.test(loadedTrackAudioUrl) && !loadedTrackAudioUrl.includes('/score-audio/') ? video?.mp3Timing : null) || video?.timing;
  if (!timing) return { scale: 1, offsetMs: 0 };
  const { landmarks } = timing;
  if (!landmarks) return timing;
  const sourceSec = posSec + audioTrimMs / 1000;
  const next = landmarks.findIndex(([audioSec]) => audioSec > sourceSec);
  const end = next < 0 ? landmarks.length - 1 : Math.max(1, next);
  const [audioStart, videoStart] = landmarks[end - 1];
  const [audioEnd, videoEnd] = landmarks[end];
  const scale = (videoEnd - videoStart) / (audioEnd - audioStart);
  return { scale, offsetMs: (videoStart - audioStart * scale) * 1000 };
}

function getTrackVideoTargetTime(posSec, timing = getTrackVideoTiming(posSec)) {
  return videoSourceTimeForAudioPosition(posSec, audioTrimMs, getSyncOffsetMs(), timing);
}

function syncTrackVideoToPlayback(autoplay, seek = true) {
  if (!trackVideo.active || !trackVideo.hqVideo) return;
  const posSec = getPlaybackPositionSec();
  const timing = getTrackVideoTiming(posSec);
  const targetTime = getTrackVideoTargetTime(posSec, timing);
  trackVideo.followState ||= {};
  followRecordedVideo(trackVideo.hqVideo, {
    targetTime, rate: currentPlaybackRate * timing.scale,
    playing: !!(autoplay && audioPlaying && audioCtx.currentTime >= audioStartCtxTime),
    seek, nowMs: performance.now()
  }, trackVideo.followState);
  try { setPreservePitchFlag(trackVideo.hqVideo, false); } catch { }
}

function ensureTrackVideoUi() {
  if (trackVideo.ui) return;
  trackVideo.ui = createVideoControlsUI({ enablePointer: true, controlScale: 1.4, seekHitPadding: 18, showVolumeSlider: true, solidBars: true, compact: true, syncLabelLeft: true, feather: true, featherProfile: 'readable', speedMode: 'cycle', ...(PIANO_ONLY ? { barRatio: PIANO_ONLY_SCREEN.controlsRatio } : {}), shortcutCapabilities: { playerView: false, exit: false, pitch: false }, backAccent: '#c4ee75', theme: MUSIC_PLAYER_THEME });
  trackVideo.ui.onAction = (action) => {
    if (action.type === 'togglePlay') {
      togglePlayPause();
    } else if (action.type === 'seekToRatio') {
      seekTrackToRatio(action.ratio);
    } else if (action.type === 'setVolume') {
      const volume = Math.max(0, Math.min(1, Number.isFinite(action.volume) ? action.volume : 0));
      requestMusicSiteAudio(volume, volume <= 0.001, () => !!trackVideo.ui);
    } else if (action.type === 'setSyncMs') {
      if (Number.isFinite(action.value)) setTrackMidiSyncOffsetMs(action.value);
    } else if (action.type === 'cyclePlaybackRate') {
      cycleMusicPlaybackRate();
    } else if (action.type === 'toggleMute') {
      const settings = getStoredAudioSettings();
      const nextMuted = !settings.muted;
      requestMusicSiteAudio(settings.volume, nextMuted, () => !!trackVideo.ui);
    } else if (action.type === 'exit') {
      musicWelcome = true;
      trackTitleController?.setContext({ isWelcome: true });
      stopPlayback();
      renderTopPadGrid();
    }
  };
}

function startTrackVideoPlayback(key, { seek = true } = {}) {
  const track = TRACKS[key];
  if (!track || !track.video) return;
  const videos = getTrackVideoElements(key);
  if (!videos) return;
  if (trackVideo.active && trackVideo.key === key && trackVideo.hqVideo === videos.hq) {
    syncTrackVideoToPlayback(!playbackPaused && (audioPlaying || playingMIDI), seek);
    return;
  }
  ++musicAudioRequestGeneration;
  trackVideo.active = true;
  trackVideo.key = key;
  trackVideo.lqVideo = videos.lq;
  trackVideo.hqVideo = videos.hq;
  trackVideo.followState = { starting: true };
  ensureTrackVideoUi();
  // A selected track owns the center screen, even before its audio starts.
  // Showing its decoded first frame prevents a stale Sunil frame from ever
  // being mistaken for the selected song's video.
  try {
    videos.hq.pause();
    videos.hq.currentTime = 0;
    videos.hq.addEventListener('loadeddata', () => renderTopPadGrid(), { once: true });
    videos.hq.addEventListener('seeked', () => renderTopPadGrid(), { once: true });
    videos.hq.load();
  } catch { }
  syncTrackVideoToPlayback(!playbackPaused && (audioPlaying || playingMIDI));
  renderTopPadGrid();
}

function pauseTrackVideoPlayback() {
  if (!trackVideo.active || !trackVideo.hqVideo) return;
  try { trackVideo.hqVideo.pause(); } catch { }
}

function stopTrackVideoPlayback() {
  ++musicAudioRequestGeneration;
  disposeMusicVideoControls(trackVideo);
  try { if (trackVideo.hqVideo) { trackVideo.hqVideo.pause(); trackVideo.hqVideo.currentTime = 0; } } catch { }
  trackVideo.active = false;
  trackVideo.keyboardFocused = false;
  trackVideo.key = null;
  trackVideo.hqVideo = null;
  trackVideo.lqVideo = null;
  trackVideo.ui = null;
  trackVideo.uiCanvas = null;
  trackVideo.uiCtx = null;
  renderTopPadGrid();
}

function updateTrackVideoSync() {
  if (!trackVideo.active || !trackVideo.hqVideo) return;
  if (playbackPaused || (!audioPlaying && !playingMIDI)) return;
  syncTrackVideoToPlayback(true, false);
}
function stopAllNotesAndPedal() {
  try { NoteEngine.panic(); } catch { }
  try { allNotesOff(); } catch { }
  try { activeNotes.clear(); } catch { }
  try { activeNoteSet.clear(); } catch { }
  sustainKeyDown = false;
  try {
    if (sustainPedalMesh) {
      sustainPedalMesh.rotation.x = 0;
    }
  } catch { }
  sustainAnim.phase = 'idle';
  sustainAnim.startMs = 0;
  sustainAnim.fromAngle = 0;
  sustainAnim.targetAngle = 0;
  try { applySustainPedalGlow(false); } catch { }
  clearAllKeyGlow();
  resetKeys();
  trackDebugUntil = performance.now() + 1000;
  resetPlaybackVisuals();
}
function buildPendingNotes() {
  const spans = ensureMidiNoteSpans();
  pendingNotes = [];
  activeFallingNotes = [];
  playbackParticles = [];
  if (!spans || !spans.length) return;
  const baseMs = adjustMidiTimeMs(midiFirstNoteMs || 0);
  spans.forEach(span => {
    if (!span) return;
    const startAdj = adjustMidiTimeMs(span.startMs);
    const endAdj = adjustMidiTimeMs(span.endMs);
    if (!Number.isFinite(startAdj) || !Number.isFinite(endAdj)) return;
    if (endAdj < startAdj) return;
    pendingNotes.push({
      noteNumber: Number(span.note),
      startSec: (startAdj - baseMs) / 1000,
      endSec: (endAdj - baseMs) / 1000,
      velocity: span.velocity,
      trackId: span.part || null,
      expression: span.expression,
      hasStruck: false
    });
  },
    undefined,
    (err) => {
      console.error('GLTF LOAD FAILED:', `${assetUrl('../assets/glb/toy-piano.glb')}?${MODEL_VERSION}`, err);
    });
  pendingNotes.sort((a, b) => a.startSec - b.startSec);
}
function ingestPendingNotes(nowSec) {
  while (pendingNotes.length) {
    const next = pendingNotes[0];
    if (!next) { pendingNotes.shift(); continue; }
    if ((next.startSec - FALL_TIME_SEC) <= nowSec) {
      activeFallingNotes.push(pendingNotes.shift());
    } else {
      break;
    }
  }
}
function startMIDIPlayback() {
  if (!midiLoaded || playingMIDI || !audioCtx) return;
  playbackPaused = false;
  pausedTransportSec = 0;
  pausedMidiElapsedMs = 0;
  suppressedNoteOffEvents.clear();
  // Remove lingering glow from previous session before starting new playback
  clearAllKeyGlow();
  resetPlaybackVisuals();
  setBackboardViewMode('playback-mode');
  // Hard stop anything lingering and reset position to start
  disposeAudioSource('startMIDIPlayback cleanup');
  savedAudioPosSec = 0;
  midiIndex = 0;
  resetKeys();
  const firstNoteSec = (midiFirstNoteMs || 0) / 1000;
  const lead = 0.2; // schedule slightly in the future for stability
  const now = audioCtx.currentTime;
  const t0 = now + lead;
  const tAudio = t0 + SONG_LEAD_IN_SEC;
  const tMidiZero = tAudio + (getTrackMidiOnsetMs() - audioTrimMs - getTrackMidiSyncOffsetMs()) / 1000 / currentPlaybackRate;
  // One offset for the combined MIDI timeline; later instrument entrances stay intact.
  midiStartCtxTime = tMidiZero - firstNoteSec;
  transportStartAudioTime = midiStartCtxTime;
  buildPendingNotes();
  // Start audio at tAudio, skipping detected leading silence internally
  startAudio((tAudio - now) * 1000, tAudio);
  audioStartCtxTime = tAudio;
  playingMIDI = true; midiIndex = 0;
  startTrackVideoPlayback(currentTrackKey);
  console.log('Playback start (audioCtx)', { audioOnsetMs, firstNoteSec, t0, tAudio, tMidiZero, midiStartCtxTime });
}
function advanceMIDI(elapsedMs) {
  if (midiIndex >= midiEvents.length) return;
  while (midiIndex < midiEvents.length) {
    const evIndex = midiIndex;
    const ev = midiEvents[midiIndex];
    const adjTime = midiFirstNoteMs + (ev.timeMs - midiFirstNoteMs) * (midiStretch / Math.max(1e-6, currentPlaybackRate));
    if (adjTime > elapsedMs) break;
    midiIndex++;
    if (suppressNoteEventsUntilMs && performance.now() < suppressNoteEventsUntilMs) {
      continue;
    }
    if (ev.type === 'on' || ev.type === 'off') {
      const side = getInstrumentSideForNote(ev.note);
      if (!isNotePlayable(ev.note, side)) continue;
      const state = keyAnimState.get(ev.note);
      if (!state) continue;
      const mesh = state.mesh;
      if (ev.type === 'on') {
        const base = (isBlackKey(mesh) ? BLACK_MAX : WHITE_MAX) * KEY_PRESS_SIGN;
        const vel = Math.max(VELOCITY_MIN, ev.velocity);
        const depthScale = (vel - VELOCITY_MIN) / (VELOCITY_MAX - VELOCITY_MIN);
        const target = base * (0.55 + 0.45 * depthScale);
        state.phase = 'press'; state.startMs = elapsedMs; state.fromAngle = mesh.rotation.x; state.targetAngle = target;
        // Apply glow while the note is active
        if (ev.part) {
          applyTrackGlow(ev.note, mesh, ev.part, true);
        } else {
          applyKeyGlow(mesh, ev.note, true);
        }
        // Mark active note for backboard overlay
        const nnum = Number(ev.note);
        activeNotes.set(nnum, { velocity: Math.max(0, Math.min(1, ev.velocity / 127)), tOn: performance.now() });
        activeNoteSet.add(nnum);
        if (performance.now() < trackDebugUntil) {
          const uMid = getUMidForMidi(nnum);
          let xPx = null;
          if (Number.isFinite(uMid)) {
            const uMin = Number(keymapBounds && keymapBounds.uMin);
            const uSpan = Number(keymapBounds && keymapBounds.uSpan);
            if (Number.isFinite(uMin) && Number.isFinite(uSpan) && uSpan > 0) {
              xPx = ((uMid - uMin) / uSpan) * backboardCssW;
            }
          }
          const keyIndex = getKeyIndexForMidi(nnum);
          const meshName = midiKeyMap && midiKeyMap.get(nnum) ? midiKeyMap.get(nnum).name : null;
          console.log('[Track note]', { midi: nnum, uMid, xPx, keyIndex, meshName });
        }
      } else {
        if (suppressedNoteOffEvents.has(evIndex)) {
          suppressedNoteOffEvents.delete(evIndex);
          continue;
        }
        // Remove glow when the note-off occurs (respect overlapping notes via counter)
        if (ev.part) {
          applyTrackGlow(ev.note, mesh, ev.part, false);
        } else {
          applyKeyGlow(mesh, ev.note, false);
        }
        // Remove from overlay
        const deln = Number(ev.note);
        if (!getTrackGlowLevel(deln) && !(keyActiveCount.get(deln) > 0)) {
          state.phase = 'release'; state.startMs = elapsedMs; state.fromAngle = mesh.rotation.x; state.targetAngle = 0;
          activeNotes.delete(deln);
          activeNoteSet.delete(deln);
        }
      }
    } else if (ev.type === 'cc64') {
      if (!sustainPedalMesh) continue;
      const pressed = (ev.value | 0) >= 64;
      if (pressed) {
        sustainKeyDown = true;
        // If previous release was still mid-way, force full rest (bounce up) before press
        if (sustainAnim.phase === 'release') {
          sustainPedalMesh.rotation.x = 0;
          sustainAnim.fromAngle = 0;
        }
        // Optional quick bounce: small upward overshoot then press
        sustainAnim.phase = 'press';
        sustainAnim.startMs = elapsedMs;
        sustainAnim.fromAngle = sustainPedalMesh.rotation.x || 0;
        sustainAnim.targetAngle = PEDAL_MAX_ANGLE;
        applySustainPedalGlow(true);
        try { requestBackboardRedraw(); } catch { }
      } else {
        sustainKeyDown = false;
        // Release logic with lookahead: if next press soon, use fast release
        const nextPress = sustainEventTimes.find(t => t > ev.timeMs);
        const soon = nextPress !== undefined && (nextPress - ev.timeMs) < PEDAL_LOOKAHEAD_MS;
        sustainAnim.phase = 'release';
        sustainAnim.startMs = elapsedMs;
        sustainAnim.fromAngle = sustainPedalMesh.rotation.x || 0;
        sustainAnim.targetAngle = 0;
        if (soon) {
          // accelerate by temporarily adjusting constants (store original?)
          // We simulate by snapping closer to 0 immediately
          sustainPedalMesh.rotation.x = Math.max(0, sustainPedalMesh.rotation.x - PEDAL_BOUNCE_ANGLE);
        }
        // Once pedal goes up, apply sustain release to voices
        applySustainState();
        applySustainPedalGlow(false);
        try { requestBackboardRedraw(); } catch { }
      }
    }
  }
}
function updateKeyAnimations() {
  // elapsed MIDI time using context clock (freeze when paused)
  if (playbackPaused) return;
  const elapsed = playbackPaused
    ? pausedMidiElapsedMs
    : (audioCtx ? (audioCtx.currentTime - midiStartCtxTime) * 1000 : 0);
  keyAnimState.forEach(st => {
    const mesh = st.mesh; if (!mesh) return;
    let dur = 0;
    if (st.phase === 'press') dur = PRESS_ATTACK_MS; else if (st.phase === 'release') dur = RELEASE_DECAY_MS; else return;
    const t = (elapsed - st.startMs) / dur;
    if (t >= 1) {
      mesh.rotation.x = st.targetAngle;
      st.fromAngle = st.targetAngle;
      st.phase = (st.phase === 'press') ? 'held' : 'idle';
      return;
    }
    // smoothstep easing
    const e = t * t * (3 - 2 * t);
    mesh.rotation.x = st.fromAngle + (st.targetAngle - st.fromAngle) * e;
  });
  // Sustain pedal easing
  if (sustainPedalMesh && (sustainAnim.phase === 'press' || sustainAnim.phase === 'release')) {
    const dur = sustainAnim.phase === 'press' ? PEDAL_PRESS_MS : PEDAL_RELEASE_MS;
    const t = Math.max(0, (elapsed - sustainAnim.startMs) / Math.max(1, dur));
    if (t >= 1) {
      sustainPedalMesh.rotation.x = sustainAnim.targetAngle;
      sustainAnim.fromAngle = sustainAnim.targetAngle;
      sustainAnim.phase = (sustainAnim.phase === 'press') ? 'held' : 'idle';
    } else {
      const e2 = t * t * (3 - 2 * t);
      sustainPedalMesh.rotation.x = sustainAnim.fromAngle + (sustainAnim.targetAngle - sustainAnim.fromAngle) * e2;
    }
  }
}

function clampKeyRotation(mesh) {
  if (!mesh) return;
  const base = (isBlackKey(mesh) ? BLACK_MAX : WHITE_MAX) * KEY_PRESS_SIGN;
  const min = Math.min(0, base);
  const max = Math.max(0, base);
  if (!Number.isFinite(mesh.rotation?.x)) return;
  if (mesh.rotation.x < min) mesh.rotation.x = min;
  if (mesh.rotation.x > max) mesh.rotation.x = max;
}

function clearDisabledKeyMaterials() {
  if (!midiKeyMap || !midiKeyMap.size) return;
  midiKeyMap.forEach((mesh) => {
    if (!mesh || !mesh.userData) return;
    const orig = mesh.userData._origMaterial;
    if (orig && mesh.material === disabledKeyMat) {
      mesh.material = orig;
      if (mesh.material) mesh.material.needsUpdate = true;
    }
  });
}

function rebuildNoteStateAtElapsed(elapsedMs) {
  if (!midiEvents || !midiEvents.length) return 0;
  clearAllKeyGlow();
  activeNotes.clear();
  activeNoteSet.clear();
  disabledKeySet.clear();
  keyAnimState.forEach(st => {
    if (st.mesh) { st.mesh.rotation.x = 0; }
    st.phase = 'idle';
    st.startMs = 0;
    st.fromAngle = 0;
    st.targetAngle = 0;
  });
  const { nextIndex, heldNotes, sustainDown } = getMidiStateAtElapsed(midiEvents, elapsedMs, adjustMidiTimeMs);
  const noteState = new Map();
  for (const event of heldNotes) {
    const note = Number(event.note);
    if (!noteState.has(note)) noteState.set(note, []);
    noteState.get(note).push(event);
  }
  noteState.forEach((events, note) => {
    const state = keyAnimState.get(note);
    if (!state || !state.mesh) return;
    const mesh = state.mesh;
    const base = (isBlackKey(mesh) ? BLACK_MAX : WHITE_MAX) * KEY_PRESS_SIGN;
    const vel = Math.max(VELOCITY_MIN, events.at(-1).velocity || 0);
    const depthScale = (vel - VELOCITY_MIN) / (VELOCITY_MAX - VELOCITY_MIN);
    const target = base * (0.55 + 0.45 * depthScale);
    mesh.rotation.x = target;
    state.phase = 'held';
    state.fromAngle = target;
    state.targetAngle = target;
    for (const event of events) {
      if (event.part) applyTrackGlow(note, mesh, event.part, true);
      else applyKeyGlow(mesh, note, true);
    }
    activeNotes.set(note, { velocity: Math.max(0, Math.min(1, vel / 127)), tOn: performance.now() });
    activeNoteSet.add(note);
  });
  sustainKeyDown = sustainDown;
  sustainAnim.phase = sustainDown ? 'held' : 'idle';
  sustainAnim.startMs = elapsedMs;
  sustainAnim.fromAngle = sustainDown ? PEDAL_MAX_ANGLE : 0;
  sustainAnim.targetAngle = sustainAnim.fromAngle;
  if (sustainPedalMesh) sustainPedalMesh.rotation.x = sustainAnim.targetAngle;
  applySustainPedalGlow(sustainDown);
  keyAnimState.forEach(st => { if (st.mesh) clampKeyRotation(st.mesh); });
  clearDisabledKeyMaterials();
  requestBackboardRedraw();
  return nextIndex;
}

function rebuildFallingNotesAtElapsed(nowSec) {
  const spans = ensureMidiNoteSpans();
  pendingNotes = [];
  activeFallingNotes = [];
  playbackParticles = [];
  if (!spans || !spans.length) return;
  const baseMs = adjustMidiTimeMs(midiFirstNoteMs || 0);
  spans.forEach(span => {
    if (!span) return;
    const startAdj = adjustMidiTimeMs(span.startMs);
    const endAdj = adjustMidiTimeMs(span.endMs);
    if (!Number.isFinite(startAdj) || !Number.isFinite(endAdj)) return;
    if (endAdj < startAdj) return;
    const startSec = (startAdj - baseMs) / 1000;
    const endSec = (endAdj - baseMs) / 1000;
    const note = {
      noteNumber: Number(span.note),
      startSec,
      endSec,
      velocity: span.velocity,
      trackId: span.part || null,
      expression: span.expression,
      hasStruck: nowSec >= startSec
    };
    if (nowSec < (startSec - FALL_TIME_SEC)) {
      pendingNotes.push(note);
    } else if (nowSec <= (endSec + 0.5)) {
      activeFallingNotes.push(note);
    }
  });
  pendingNotes.sort((a, b) => a.startSec - b.startSec);
}

// --- Backboard overlay rendering (note bars) ---
function renderBackboardOverlay() {
  if (!backboardCanvas || !backboardCtx || !backboardTexture) return;
  const ctx = backboardCtx; const W = backboardCssW, H = backboardCssH; // logical CSS-pixel drawing units
  const debugGridEnabled = (typeof window !== 'undefined') ? !!window.backboardDebugGrid : false;
  try { ctx.imageSmoothingEnabled = true; } catch { }
  // Use canvas-derived aspect (width/height) for visual compensation
  // Clear canvas and draw base background
  panelHitRects = [];
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const cols = 24, rows = 12;
  const cellW = W / cols;
  const cellH = H / rows;
  backboardGridCellW = cellW;
  const toCssHex = (num) => {
    const v = (typeof num === 'number' && isFinite(num)) ? num : 0;
    return `#${(v >>> 0).toString(16).padStart(6, '0')}`;
  };
  const glowWhite = (typeof GlowMaterials === 'object' && GlowMaterials && GlowMaterials['keys_white_glow'])
    ? toCssHex(GlowMaterials['keys_white_glow'].emissive)
    : '#17ff1c';
  const glowBlack = (typeof GlowMaterials === 'object' && GlowMaterials && GlowMaterials['keys_black_glow'])
    ? toCssHex(GlowMaterials['keys_black_glow'].emissive)
    : '#860b07';
  const getTrackGlowHex = (trackId) => {
    if (!trackId) return null;
    const id = String(trackId).toLowerCase();
    if (partGlowMaterials.has(id)) return toCssHex(partGlowMaterials.get(id).emissive.getHex());
    if (id === 'melody' && glowMatMelody && glowMatMelody.emissive && glowMatMelody.emissive.getHex) {
      return toCssHex(glowMatMelody.emissive.getHex());
    }
    if (id === 'harmony' && glowMatHarmony && glowMatHarmony.emissive && glowMatHarmony.emissive.getHex) {
      return toCssHex(glowMatHarmony.emissive.getHex());
    }
    return null;
  };
  const getNoteGlowHex = (note, lane) => {
    const trackHex = getTrackGlowHex(note && note.trackId);
    if (trackHex) return trackHex;
    return (lane && lane.isBlack) ? glowBlack : glowWhite;
  };
  const drawRoundedRectCanvas = (x, y, w, h, r, fillStyle, strokeStyle) => {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.arcTo(x + w, y, x + w, y + radius, radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
    ctx.lineTo(x + radius, y + h);
    ctx.arcTo(x, y + h, x, y + h - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    }
  };
  if (categoryPickerState.open) {
    updateCategoryPickerColumns();
    const opts = categoryPickerState.options || [];
    const cols = Math.max(2, Math.min(PICKER_COLUMNS, categoryPickerState.columns || PICKER_COLUMNS));
    const backboardRows = rows;
    const pickerRows = 4;
    const pageSize = cols * pickerRows;
    const pageCount = Math.max(1, Math.ceil(opts.length / Math.max(1, pageSize)));
    const pageIndex = Math.max(0, Math.min(categoryPickerState.pageIndex || 0, pageCount - 1));
    categoryPickerState.columns = cols;
    categoryPickerState.rows = pickerRows;
    categoryPickerState.pageCount = pageCount;
    categoryPickerState.pageIndex = pageIndex;

    const panelTop = 0;
    const panelH = cellH * Math.max(1, backboardRows - 1);
    const cellHPicker = panelH / 6;
    const headerH = cellHPicker;
    const footerH = cellHPicker;
    const rowH = cellHPicker;
    const gridH = rowH * pickerRows;
    const showArrows = pageCount > 1;
    const arrowW = showArrows ? Math.max(20, Math.round(W * 0.035)) : 0;
    const arrowGap = showArrows ? Math.max(10, Math.round(W * 0.015)) : 0;
    const innerPad = Math.max(10, Math.round(W * 0.02));
    const panelRect = { x: 0, y: panelTop, w: W, h: panelH };
    const gridY = panelRect.y + headerH;
    const gridX = panelRect.x + innerPad + (showArrows ? (arrowW + arrowGap) : 0);
    const gridWFinal = Math.max(40, panelRect.w - innerPad * 2 - (showArrows ? (arrowW * 2 + arrowGap * 2) : 0));
    const gridCellW = gridWFinal / cols;

    const startIndex = pageIndex * pageSize;
    const pageOptions = opts.slice(startIndex, startIndex + pageSize);

    panelHitRects = [];
    drawRoundedRectCanvas(panelRect.x, panelRect.y, panelRect.w, headerH, Math.min(12, headerH * 0.45), '#6fb8d8', '#98d7ef');
    drawRoundedRectCanvas(panelRect.x, panelRect.y + panelRect.h - footerH, panelRect.w, footerH, Math.min(12, footerH * 0.45), 'rgba(8, 24, 16, 0.9)', 'rgba(90,200,140,0.7)');

    let headerText = `Browse ${categoryPickerState.tabId || ''} instruments · play the keys to audition`;
    if (pageCount > 1) {
      headerText += `   (${pageIndex + 1} / ${pageCount})`;
    }
    ctx.fillStyle = '#e7fff2';
    ctx.font = `700 ${Math.max(24, Math.round(headerH * 0.62))}px "Source Sans 3", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerText, panelRect.x + panelRect.w / 2, panelRect.y + headerH / 2);

    if (showArrows) {
      const arrowY = gridY;
      const arrowH = gridH;
      const leftRect = { x: panelRect.x + innerPad, y: arrowY, w: arrowW, h: arrowH };
      const rightRect = { x: panelRect.x + panelRect.w - innerPad - arrowW, y: arrowY, w: arrowW, h: arrowH };
      const leftKey = 'picker:prev';
      const rightKey = 'picker:next';
      const leftHover = panelHover === leftKey;
      const rightHover = panelHover === rightKey;
      const drawArrow = (rect, dir, hover) => {
        drawRoundedRectCanvas(rect.x, rect.y, rect.w, rect.h, Math.min(10, rect.w * 0.6), hover ? 'rgba(90,160,120,0.95)' : 'rgba(20,30,25,0.85)', 'rgba(90,200,140,0.6)');
        ctx.save();
        ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
        ctx.fillStyle = hover ? '#e8fff4' : '#bfe9d3';
        ctx.beginPath();
        const size = Math.min(rect.w, rect.h) * 0.35;
        if (dir === 'left') {
          ctx.moveTo(size * 0.6, -size);
          ctx.lineTo(-size * 0.6, 0);
          ctx.lineTo(size * 0.6, size);
        } else {
          ctx.moveTo(-size * 0.6, -size);
          ctx.lineTo(size * 0.6, 0);
          ctx.lineTo(-size * 0.6, size);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawArrow(leftRect, 'left', leftHover);
      drawArrow(rightRect, 'right', rightHover);
      panelHitRects.push({ panel: 'picker', type: 'picker-prev', key: leftKey, rect: leftRect });
      panelHitRects.push({ panel: 'picker', type: 'picker-next', key: rightKey, rect: rightRect });
    }

    const usedCols = cols;
    const usedColumnCount = Math.ceil(pageOptions.length / pickerRows);
    const columnOffsetX = Math.max(0, (usedCols - usedColumnCount) * gridCellW / 2);
    for (let index = 0; index < pageOptions.length; index++) {
        const opt = pageOptions[index];
        if (!opt) continue;
        const col = Math.floor(index / pickerRows);
        const row = index % pickerRows;
        const countInColumn = Math.min(pickerRows, pageOptions.length - col * pickerRows);
        const offsetY = (pickerRows - countInColumn) * rowH / 2;
        const optIndex = startIndex + index;
        const baseX = gridX + columnOffsetX + col * gridCellW;
        const baseY = gridY + offsetY + row * rowH;
        const inset = Math.max(4, Math.min(gridCellW, rowH) * 0.06);
        const btnRect = { x: baseX + inset, y: baseY + inset, w: Math.max(10, gridCellW - inset * 2), h: Math.max(10, rowH - inset * 2) };
        const hitKey = `picker:cell:${optIndex}`;
        const isSelected = categoryPickerState.selectedIndex === optIndex;
        const isHover = panelHover === hitKey;
        const grad = ctx.createLinearGradient(btnRect.x, btnRect.y, btnRect.x, btnRect.y + btnRect.h);
        const base = isSelected ? 'rgba(255,195,90,0.75)' : (isHover ? 'rgba(70,245,200,0.65)' : 'rgba(15,15,15,0.9)');
        grad.addColorStop(0, 'rgba(255,255,255,0.25)');
        grad.addColorStop(0.45, base);
        grad.addColorStop(1, 'rgba(0,0,0,0.45)');
        ctx.lineWidth = isSelected ? 2.5 : 1;
        const outline = isSelected ? '#f8dc74' : (isHover ? '#c9a940' : 'rgba(180,145,45,0.72)');
        drawRoundedRectCanvas(btnRect.x, btnRect.y, btnRect.w, btnRect.h, Math.min(12, btnRect.h * 0.35), grad, outline);
        ctx.fillStyle = '#fff';
        const baseFontSize = Math.max(20, Math.round(btnRect.h * 0.7));
        let fontSizeBtn = baseFontSize;
        ctx.font = `${fontSizeBtn}px "Source Sans 3", system-ui, sans-serif`;
        const maxLabelWidth = btnRect.w * 0.9;
        if (opt.label) {
          const width = ctx.measureText(opt.label).width;
          if (width > maxLabelWidth) {
            fontSizeBtn = Math.max(12, Math.floor(fontSizeBtn * (maxLabelWidth / width)));
            ctx.font = `${fontSizeBtn}px "Source Sans 3", system-ui, sans-serif`;
          }
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(opt.label || '', btnRect.x + btnRect.w / 2, btnRect.y + btnRect.h / 2);
        panelHitRects.push({ panel: 'picker', type: 'picker-cell', id: optIndex, key: hitKey, rect: btnRect, index: optIndex });
    }

    const footerY = panelRect.y + panelRect.h - footerH;
    const footerText = 'Play the keys to audition';
    const btnH = Math.max(30, Math.round(footerH * 0.8));
    ctx.font = `700 ${Math.max(14, Math.round(btnH * 0.6))}px "Source Sans 3", system-ui, sans-serif`;
    const useTextW = ctx.measureText('Done').width;
    const btnW = Math.ceil(useTextW + Math.max(22, btnH * 1.0));
    const footerFontSize = Math.max(16, Math.round(footerH * 0.55));
    ctx.font = `600 ${footerFontSize}px "Source Sans 3", system-ui, sans-serif`;
    const spaceW = ctx.measureText(' ').width || 6;
    const footerTextW = ctx.measureText(footerText).width;
    const textCenterX = panelRect.x + panelRect.w / 2;
    const textRightX = textCenterX + footerTextW / 2;
    const textGap = spaceW * 10;
    let buttonsStartX = textRightX + textGap;
    const buttonsGroupW = btnW;
    const maxButtonsX = panelRect.x + panelRect.w - innerPad - buttonsGroupW;
    if (buttonsStartX > maxButtonsX) buttonsStartX = maxButtonsX;
    const useRect = { x: buttonsStartX, y: footerY + (footerH - btnH) / 2, w: btnW, h: btnH };
    const useKey = 'picker:use';
    drawRoundedRectCanvas(useRect.x, useRect.y, useRect.w, useRect.h, Math.min(10, btnH * 0.45), panelHover === useKey ? 'rgba(90,200,140,0.95)' : 'rgba(40,130,80,0.9)', 'rgba(180,240,210,0.8)');
    ctx.fillStyle = '#e7fff2';
    ctx.font = `700 ${Math.max(14, Math.round(btnH * 0.6))}px "Source Sans 3", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Done', useRect.x + useRect.w / 2, useRect.y + useRect.h / 2);
    panelHitRects.push({ panel: 'picker', type: 'picker-use', key: useKey, rect: useRect });

    ctx.fillStyle = '#bfe9d3';
    ctx.font = `600 ${footerFontSize}px "Source Sans 3", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(footerText, textCenterX, footerY + footerH / 2);

    backboardTexture.needsUpdate = true;
    return;
  }
  const buildLaneData = () => {
    const sourceEntries = (keymapEntries && keymapEntries.length)
      ? keymapEntries.map(entry => ({
        note: entry.note,
        u0: entry.u0,
        u1: entry.u1,
        isBlack: !!entry.isBlack,
        noteName: entry.label
      }))
      : Array.from(keyByNote.entries()).map(([note, info]) => ({
        note: Number(note),
        u0: info.u0,
        u1: info.u1,
        isBlack: (info && typeof info.name === 'string') ? info.name.includes('#') : isBlackNoteByNumber(Number(note)),
        noteName: info && typeof info.name === 'string' ? info.name : undefined
      }));
    if (!sourceEntries.length) return null;

    const normX = (u) => {
      const uAbs = Number(u);
      if (!Number.isFinite(uAbs)) return 0;
      if (keymapCalibration && keymapCalibration.source === 'world-lanes') {
        const uNorm = applyKeymapCalibration(uAbs);
        return Math.min(Math.max(uNorm, 0), 1) * W;
      }
      const uCal = applyKeymapCalibration(uAbs);
      return absUToBackboardX(uCal, W);
    };
    const laneRowWhite = rows - 2; // row 11 (1-based labels)
    const laneRowBlack = rows - 3; // row 10 (1-based labels)
    const laneRowUpper = rows - 4; // row 9 (1-based labels)
    const laneWhiteY = { y0: Math.max(0, (laneRowBlack + 0.5) * cellH), y1: Math.min(H, (laneRowWhite + 1) * cellH) };
    const laneBlackY = { y0: Math.max(0, (laneRowBlack - 1) * cellH), y1: Math.min(H, (laneRowBlack + 0.5) * cellH) };
    const laneUpperY = { y0: Math.max(0, laneRowUpper * cellH), y1: Math.min(H, (laneRowUpper + 1) * cellH) };
    const laneEntries = sourceEntries;
    return { normX, sourceEntries, laneEntries, laneWhiteY, laneBlackY, laneUpperY };
  };
  const buildLaneRenderMap = (laneEntries, normX) => {
    const map = new Map();
    if (!laneEntries || !normX) return map;
    const blackLaneScale = 0.60;
    const whiteInsetScale = 0.18;
    laneEntries.forEach(entry => {
      if (!entry || entry.u0 == null || entry.u1 == null) return;
      const x0 = normX(entry.u0);
      const x1 = normX(entry.u1);
      const laneLeft = Math.min(x0, x1);
      const laneW = Math.max(1, Math.abs(x1 - x0));
      const isBlack = !!entry.isBlack;
      let drawX = laneLeft;
      let drawW = laneW;
      if (isBlack) {
        drawW = Math.max(1, laneW * blackLaneScale);
        drawX = laneLeft + (laneW - drawW) * 0.5;
      } else {
        const inset = laneW * whiteInsetScale;
        drawX = laneLeft + inset;
        drawW = Math.max(1, laneW - inset * 2);
      }
      map.set(Number(entry.note), {
        x: drawX,
        w: drawW,
        isBlack,
        centerX: drawX + drawW * 0.5
      });
    });
    return map;
  };
  const drawFallingNotes = (laneEntries, normX) => {
    if (!laneEntries || !normX || !midiLoaded) return;
    const laneRenderMap = buildLaneRenderMap(laneEntries, normX);
    if (!laneRenderMap.size) return;
    const nowSec = getVisualNowSec();
    ingestPendingNotes(nowSec);
    const nowMs = performance.now();
    const particleDt = lastParticleFrameMs == null ? 0 : Math.min(0.1, Math.max(0, (nowMs - lastParticleFrameMs) / 1000));
    lastParticleFrameMs = nowMs;
    const pixelsPerSec = H / Math.max(0.001, FALL_TIME_SEC);
    const strikeY = H;
    const topY = 0;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const drawRoundedRect = (x, y, w, h, r, fillStyle, strokeStyle) => {
      const radius = Math.min(r, w * 2, h * 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.arcTo(x + w, y, x + w, y + radius, radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
      ctx.lineTo(x + radius, y + h);
      ctx.arcTo(x, y + h, x, y + h - radius, radius);
      ctx.lineTo(x, y + radius);
      ctx.arcTo(x, y, x + radius, y, radius);
      ctx.closePath();
      if (fillStyle) {
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }
      if (strokeStyle) {
        ctx.strokeStyle = strokeStyle;
        ctx.stroke();
      }
    };
    const noteDrawables = [];
    const nextActive = [];
    activeFallingNotes.forEach(note => {
      if (!note || !Number.isFinite(note.startSec) || !Number.isFinite(note.endSec)) return;
      const appearSec = note.startSec - FALL_TIME_SEC;
      const durSec = Math.max(0, note.endSec - note.startSec);
      const heightFull = Math.max(2, durSec * pixelsPerSec);
      let rectTop = 0;
      let rectBottom = 0;
      if (nowSec < note.startSec) {
        const p = clamp01((nowSec - appearSec) / Math.max(0.001, FALL_TIME_SEC));
        const yHead = topY + (strikeY - topY) * p;
        rectBottom = yHead;
        rectTop = yHead - heightFull;
      } else {
        const remainingSec = Math.max(0, note.endSec - nowSec);
        const height = Math.max(2, remainingSec * pixelsPerSec);
        rectBottom = strikeY;
        rectTop = strikeY - height;
      }
      const lane = laneRenderMap.get(Number(note.noteNumber));
      if (lane) {
        const drawHeight = Math.max(1, rectBottom - rectTop);
        const widthScale = lane.isBlack ? 1.3 : 0.75;
        const drawW = Math.max(1, lane.w * widthScale);
        const drawX = lane.x + (lane.w - drawW) * 0.5;
        if (nowSec < note.endSec) {
          noteDrawables.push({
            note,
            lane,
            rectTop,
            rectBottom,
            drawX,
            drawW,
            height: drawHeight
          });
        }
        if (nowSec >= note.startSec && !note.hasStruck) {
          note.hasStruck = true;
          const options = fallingNoteImpactSettings;
          if (options.effect === 'neon-sparks' && options.intensity > 0) {
            const color = getNoteGlowHex(note, lane);
            const intensity = options.intensity / 100;
            const velocityValue = Number(note.velocity);
            const hasVelocity = note.velocity != null && Number.isFinite(velocityValue);
            const velocity = hasVelocity ? clamp01(velocityValue / 127) : 1;
            const pitchPosition = clamp01((Number(note.noteNumber) - 36) / 60);
            if (options.glow && playbackParticles.length < IMPACT_PARTICLE_LIMIT) {
              const reduced = options.reducedMotion;
              playbackParticles.push({
                kind: 'flash', midi: Number(note.noteNumber), x: 0, y: 0, lifeMs: 0,
                durationMs: reduced ? Math.min(120, options.duration) : options.duration,
                size: (reduced ? 0.8 : 1.15) * (0.8 + Math.sqrt(intensity) * 0.2),
                alpha: reduced ? 0.24 : Math.min(0.72, 0.42 * Math.sqrt(intensity)),
                color
              });
            }
            if (!options.reducedMotion && options.particleCount > 0) {
              const velocityScale = options.velocitySensitivity && hasVelocity ? 0.65 + velocity * 0.35 : 1;
              const burstCount = Math.min(options.particleCount, Math.max(1, Math.round(options.particleCount * velocityScale)));
              const pitchScale = options.pitchVariation ? 1.18 - pitchPosition * 0.32 : 1;
              const pitchSharpness = options.pitchVariation ? 0.9 + pitchPosition * 0.2 : 1;
              const sizeScale = (0.75 + intensity * 0.6) * (options.particleSize / 100);
              const spread = options.spread / 100;
              // Spray in an upward cone from across the key face, with varied speed and life so a
              // burst fans out instead of stacking on one point. Units are widest-key widths.
              const coneHalf = 0.45 + 0.35 * Math.min(1.5, spread);
              for (let i = 0; i < burstCount && playbackParticles.length < IMPACT_PARTICLE_LIMIT; i++) {
                const angle = -Math.PI / 2 + (Math.random() * 2 - 1) * coneHalf;
                const speed = (5 + Math.random() * 11) * spread * pitchSharpness;
                playbackParticles.push({
                  kind: 'spark', midi: Number(note.noteNumber), x: (Math.random() - 0.5) * 0.7, y: 0,
                  vx: Math.cos(angle) * speed,
                  vy: Math.sin(angle) * speed,
                  lifeMs: 0, durationMs: options.duration * (0.6 + Math.random() * 0.8),
                  size: (0.14 + Math.random() * 0.16) * pitchScale * sizeScale,
                  alpha: Math.min(1, intensity * (hasVelocity ? 0.65 + velocity * 0.35 : 1)), color
                });
              }
            }
            if (options.shockwave && !options.reducedMotion && playbackParticles.length < IMPACT_PARTICLE_LIMIT) {
              playbackParticles.push({
                kind: 'ring', midi: Number(note.noteNumber), x: 0, y: 0, lifeMs: 0,
                durationMs: options.duration * 1.4,
                size: (0.9 + velocity * 1.4) * Math.max(0.5, options.spread / 100),
                alpha: Math.min(0.85, 0.55 * Math.sqrt(intensity) * (0.6 + velocity * 0.4)), color
              });
            }
          }
        }
        // Held notes shed a slow trickle of buoyant embers. Embers stop at 75% of
        // the particle budget so strike bursts always have room.
        const emberOptions = fallingNoteImpactSettings;
        if (note.hasStruck && nowSec < note.endSec && emberOptions.embers && !emberOptions.reducedMotion
          && emberOptions.effect === 'neon-sparks' && emberOptions.intensity > 0 && particleDt > 0) {
          const intensity = emberOptions.intensity / 100;
          note.emberBudget = (note.emberBudget || 0) + particleDt * 14 * Math.sqrt(intensity);
          const color = note.emberBudget >= 1 ? getNoteGlowHex(note, lane) : null;
          const sizeScale = (0.75 + intensity * 0.6) * (emberOptions.particleSize / 100);
          while (note.emberBudget >= 1 && playbackParticles.length < IMPACT_PARTICLE_LIMIT * 0.75) {
            note.emberBudget -= 1;
            playbackParticles.push({
              kind: 'spark', midi: Number(note.noteNumber), x: (Math.random() - 0.5) * 0.8, y: 0,
              vx: (Math.random() - 0.5) * 1.4,
              vy: -1.5 - Math.random() * 2.5,
              gravity: -0.35,
              lifeMs: 0, durationMs: 650 + Math.random() * 700,
              size: (0.06 + Math.random() * 0.07) * sizeScale,
              alpha: Math.min(0.8, 0.5 * intensity), color
            });
          }
          if (note.emberBudget >= 1) note.emberBudget = 0;
        }
      }
      if (nowSec < note.endSec && rectTop <= (H + 20)) {
        nextActive.push(note);
      }
    });
    activeFallingNotes = nextActive;
    const afterEffectsActive = musicPrototypeDevEnabled && babyAfterEffectsPrototype.isActive({
      trackKey: currentTrackKey, playing: audioPlaying || playingMIDI || playbackPaused, nowSec: getVisualNowSec()
    });
    const lightningActive = fallingNoteEffect === 'lightning' && fallingNoteIntensity > 0;
    const noteBodyMode = fallingNoteVisibility === 'fx-only' && !lightningActive ? 'solid' : fallingNoteVisibility;
    if (afterEffectsActive) {
      babyAfterEffectsPrototype.draw(ctx, W, H, {
        playing: audioPlaying || playingMIDI,
        nowSec: getVisualNowSec(),
        playbackRate: currentPlaybackRate
      });
    }
    if (!afterEffectsActive) {
      const layers = layoutFallingNoteLayers(noteDrawables);
      let widestLane = 16;
      laneRenderMap.forEach(lane => { widestLane = Math.max(widestLane, lane.w); });
      // Eighth-step scale keeps the tile cache small while following key width and the user's scale.
      const patternStyle = fallingNotePatternStyle;
      const patternScale = Math.max(0.25, Math.round((widestLane / 16) * (patternStyle.scale / 100) * 8) / 8);
      const patternThickness = patternStyle.thickness / 100;
      const patternAlpha = (patternStyle.opacity / 100) * (noteBodyMode === 'dim' ? 1 : 0.9);
      const patternsOn = noteBodyMode !== 'fx-only' && layers.length && patternAlpha > 0
        && getFallingNotePatternTile(fallingNotePattern, patternScale, patternThickness);
      const patternComposite = patternStyle.blend === 'shadow' ? 'source-over' : 'lighter';
      // One CanvasPattern per ink color this frame (tint uses each note's color).
      const framePatterns = new Map();
      const getNotePattern = glow => {
        const ink = patternStyle.blend === 'tint' ? glow : patternStyle.blend === 'shadow' ? '#000000' : '#ffffff';
        if (framePatterns.has(ink)) return framePatterns.get(ink);
        const tile = getFallingNotePatternTile(fallingNotePattern, patternScale, patternThickness, ink);
        const pattern = tile ? ctx.createPattern(tile, 'repeat') : null;
        if (pattern) {
          // The tile falls with the notes, plus an optional drift toward a clock direction
          // (degrees clockwise from up; 100% speed = 40 tile-scaled px/s).
          const wrap = (value, size) => ((value % size) + size) % size;
          const still = patternStyle.direction === 'none';
          const driftPx = still ? 0 : nowSec * 40 * patternScale * (patternStyle.speed / 100);
          const heading = still ? 0 : (Number(patternStyle.direction) * Math.PI) / 180;
          pattern.setTransform(new DOMMatrix().translateSelf(
            wrap(driftPx * Math.sin(heading), tile.width),
            wrap(nowSec * pixelsPerSec - driftPx * Math.cos(heading), tile.height)
          ));
        }
        framePatterns.set(ink, pattern);
        return pattern;
      };
      const animateExpressions = currentTrackKey === 'snow-thanks' && !prefersReducedMotion();
      layers.forEach(entry => {
        ctx.save();
        const bend = animateExpressions && fallingNoteBend(entry, nowSec, laneRenderMap, currentPlaybackRate, strikeY, pixelsPerSec);
        if (bend) traceFallingNoteRibbon(ctx, entry, bend);
        // Keep shared FX within their portion so a glow cannot obscure its neighbor.
        if (entry.shared) {
          if (!bend) {
            ctx.beginPath();
            ctx.rect(entry.drawX, entry.rectTop, entry.drawW, entry.rectBottom - entry.rectTop);
          }
          ctx.clip();
        }
        if (noteBodyMode !== 'fx-only') {
          const glow = getNoteGlowHex(entry.note, entry.lane);
          const drawHeight = Math.max(1, entry.rectBottom - entry.rectTop);
          const radius = entry.shared ? 0 : Math.min(10, drawHeight * 0.45);
          const fillAlpha = noteBodyMode === 'dim' ? 0.18 : 0.8;
          const strokeAlpha = noteBodyMode === 'dim' ? 0.42 : 0.95;
          ctx.lineWidth = 1;
          const fill = hexToRgba(glow, fillAlpha);
          const stroke = hexToRgba(glow, strokeAlpha);
          if (bend) {
            ctx.fillStyle = fill;
            ctx.strokeStyle = stroke;
            ctx.fill();
            ctx.stroke();
          } else {
            drawRoundedRect(entry.drawX, entry.rectTop, entry.drawW, drawHeight, radius, fill, stroke);
          }
          // Re-fill the note's current path with the pattern: added light for glow/tint,
          // darkened bands for shadow.
          const notePattern = patternsOn ? getNotePattern(glow) : null;
          if (notePattern) {
            ctx.globalCompositeOperation = patternComposite;
            ctx.globalAlpha = patternAlpha;
            ctx.fillStyle = notePattern;
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
          }
        }
        if (lightningActive) drawFallingNoteLightning(ctx, [entry], fallingNoteIntensity, fallingNoteImpactSettings.reducedMotion, getNoteGlowHex, H, bend);
        ctx.restore();
      });
    }
    if (playbackParticles.length && fallingNoteImpactSettings.effect === 'neon-sparks' && fallingNoteImpactSettings.intensity > 0) {
      const gravity = 9;
      const drag = Math.exp(-2.2 * particleDt);
      const showTabletImpact = ['2d', 'both'].includes(fallingNoteImpactSettings.layers);
      const reflectedTabletImpact = fallingNoteImpactSettings.tabletMode === 'reflection';
      let unit = 1;
      laneRenderMap.forEach(lane => { unit = Math.max(unit, lane.w); });
      let write = 0;
      for (let index = 0; index < playbackParticles.length; index++) {
        const p = playbackParticles[index];
        if (!p) continue;
        p.lifeMs += particleDt * 1000;
        const t = Math.min(1, p.lifeMs / Math.max(1, p.durationMs));
        if (p.kind === 'spark') {
          p.vx *= drag;
          p.vy = p.vy * drag + gravity * (p.gravity ?? 1) * particleDt;
          p.x += p.vx * particleDt;
          p.y += p.vy * particleDt;
        }
        if (showTabletImpact) {
          const lane = laneRenderMap.get(Number(p.midi));
          if (lane) {
            const reflect = reflectedTabletImpact ? -1 : 1;
            const x = lane.centerX + p.x * unit * reflect;
            const y = H + p.y * unit;
            const opacity = p.alpha * (1 - t) * (reflectedTabletImpact ? 0.42 : 1);
            ctx.save();
            if (p.kind === 'spark') {
              const radius = Math.max(1, p.size * unit * (1 - 0.45 * t));
              drawImpactSpark(ctx, x, y, radius, p.color, opacity);
            } else if (p.kind === 'flash' && fallingNoteImpactSettings.glow) {
              const radius = Math.max(4, p.size * lane.w * (0.7 + 0.3 * (1 - t)));
              const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
              gradient.addColorStop(0, hexToRgba(p.color, opacity));
              gradient.addColorStop(0.45, hexToRgba(p.color, opacity * 0.4));
              gradient.addColorStop(1, hexToRgba(p.color, 0));
              ctx.fillStyle = gradient;
              ctx.beginPath();
              ctx.arc(x, y, radius, 0, Math.PI * 2);
              ctx.fill();
            } else if (p.kind === 'ring') {
              drawImpactRing(ctx, lane.centerX, H, unit, p, opacity, 0.45);
            }
            if (reflectedTabletImpact && p.kind !== 'ring' && p.gravity == null) {
              ctx.globalAlpha = 0.22 * (1 - t);
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.ellipse(lane.centerX, H - 1, Math.max(2, lane.w * 0.34), Math.max(1, lane.w * 0.08), 0, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
        if (t < 1 && (p.kind !== 'flash' || fallingNoteImpactSettings.glow)) playbackParticles[write++] = p;
      }
      playbackParticles.length = write;
    }
  };
  if (uvDebugMode) {
    drawUvTestCard(ctx, W, H);
  } else if (backboardViewMode === 'record-mode') {
    // Draw a light grid with labeled cells (A1 bottom-left -> J10 top-right)
    {
      const sustainRowIndex = rows - 1; // row 12 (bottom)
      const y = sustainRowIndex * cellH;
      ctx.fillStyle = 'rgba(20, 60, 140, 0.35)';
      ctx.fillRect(0, y, W, cellH);
      ctx.strokeStyle = 'rgba(110, 170, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(0, y, W, cellH);
      if (sustainKeyDown) {
        ctx.fillStyle = 'rgba(70, 170, 255, 0.55)';
        ctx.fillRect(0, y, W, cellH);
        ctx.strokeStyle = 'rgba(140, 210, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, y, W, cellH);
      }
    }
    const fontSize = Math.max(12, Math.round(Math.min(cellW, cellH) * 0.4));
    ctx.fillStyle = showBackboardGridLabels ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0)';
    ctx.font = `${fontSize}px "Source Sans 3", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseChar = 'A'.charCodeAt(0);
    for (let r = 0; r < rows; r++) {
      const rowNum = r + 1; // top = 1
      const cy = (r + 0.5) * cellH;
      for (let c = 0; c < cols; c++) {
        const label = String.fromCharCode(baseChar + c) + rowNum;
        const cx = (c + 0.5) * cellW;
        ctx.fillText(label, cx, cy);
      }
    }
    const laneData = buildLaneData();
    if (laneData) {
      const { normX, laneEntries, laneWhiteY, laneBlackY } = laneData;
      updateQwertyZoneHover();
      const newWhites = computeQwertyWhiteKeyLanes(laneEntries, normX);
      const newSig = newWhites.length
        ? `${newWhites.length}:${newWhites[0].note}:${newWhites[newWhites.length - 1].note}`
        : '0';
      if (newSig !== qwertyLaneSignature) {
        qwertyWhiteKeyLanes = newWhites;
        qwertyLaneSignature = newSig;
        qwertyDividerIndex = null;
        qwertyLeftEndIndex = null;
        qwertyRightStartIndex = null;
        ensureQwertyDivider();
        qwertyDividerX = getDividerX();
        rebuildQwertyMapping();
      } else if (!qwertyWhiteKeyLanes.length && newWhites.length) {
        qwertyWhiteKeyLanes = newWhites;
        qwertyDividerIndex = null;
        qwertyLeftEndIndex = null;
        qwertyRightStartIndex = null;
        ensureQwertyDivider();
        qwertyDividerX = getDividerX();
        rebuildQwertyMapping();
      } else if (qwertyDividerX == null) {
        qwertyDividerX = getDividerX();
      }
      if (laneEntries && laneEntries.length) {
        const laneMap = new Map();
        laneEntries.forEach(entry => {
          if (!entry || entry.u0 == null || entry.u1 == null) return;
          const x0 = normX(entry.u0);
          const x1 = normX(entry.u1);
          const left = Math.min(x0, x1);
          const right = Math.max(x0, x1);
          laneMap.set(Number(entry.note), { x0: left, x1: right, center: (left + right) * 0.5, isBlack: !!entry.isBlack });
        });
        qwertyLaneByNote = laneMap;
      }
      const whiteEntries = [];
      const blackEntries = [];
      let noteToCodes = new Map();
      const getCssVarLocal = (name, fallback) => {
        try {
          const val = getComputedStyle(document.body || document.documentElement).getPropertyValue(name);
          if (val && val.trim()) return val.trim();
        } catch { }
        return fallback;
      };
      if (typeof CODE_TO_MIDI !== 'undefined') {
        const displayFromCode = (code) => {
          if (!code) return '';
          if (code.startsWith('Key')) return code.slice(3).toUpperCase();
          if (code.startsWith('Digit')) return code.slice(5);
          switch (code) {
            case 'Comma': return ',';
            case 'Period': return '.';
            case 'Slash': return '/';
            case 'Semicolon': return ';';
            case 'Quote': return "'";
            case 'BracketLeft': return '[';
            case 'BracketRight': return ']';
            case 'Backslash': return '\\';
            case 'Minus': return '-';
            case 'Equal': return '=';
            case 'Backspace': return '⌫';
            default: return code;
          }
        };
        CODE_TO_MIDI.forEach((midi, code) => {
          const label = displayFromCode(code);
          if (!noteToCodes.has(Number(midi))) noteToCodes.set(Number(midi), []);
          if (label) noteToCodes.get(Number(midi)).push(label);
        });
      }
      const SHOW_LANE_LINES = false;
      if (SHOW_LANE_LINES) {
        ctx.save();
        // Subtle full-height guide for all keys
        ctx.strokeStyle = 'rgba(110, 200, 255, 0.15)';
        ctx.lineWidth = 1;
        laneEntries.forEach(entry => {
          if (!entry || entry.u0 == null || entry.u1 == null) return;
          const x0 = normX(entry.u0);
          const x1 = normX(entry.u1);
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x0, H);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x1, 0);
          ctx.lineTo(x1, H);
          ctx.stroke();
        });
        // Strong lanes: white keys on row 11, black keys on row 10
        laneEntries.forEach(entry => {
          if (!entry || entry.u0 == null || entry.u1 == null) return;
          const x0 = normX(entry.u0);
          const x1 = normX(entry.u1);
          const band = entry.isBlack ? laneBlackY : laneWhiteY;
          ctx.strokeStyle = entry.isBlack ? 'rgba(255, 210, 90, 0.85)' : 'rgba(160, 230, 255, 0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x0, band.y0 + 1);
          ctx.lineTo(x0, band.y1 - 1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x1, band.y0 + 1);
          ctx.lineTo(x1, band.y1 - 1);
          ctx.stroke();
        });
        ctx.restore();
      }
      laneEntries.forEach(entry => {
        if (!entry || entry.u0 == null || entry.u1 == null) return;
        const labels = noteToCodes.get(Number(entry.note)) || [];
        const u0 = Number(entry.u0);
        const u1 = Number(entry.u1);
        const mid = (u0 + u1) * 0.5;
        if (!isFinite(mid)) return;
        const x0 = normX(u0);
        const x1 = normX(u1);
        const x = (x0 + x1) * 0.5;
        let label = '';
        let wide = false;
        let parts = null;
        let partColors = null;
        if (labels.length) {
          if (qwertyDualLabelMode === 'wide' && labels.length > 1) {
            const ordered = labels.slice();
            if (ordered.includes("'") && ordered.includes('1')) {
              ordered.sort((a, b) => {
                if (a === "'" && b === '1') return -1;
                if (a === '1' && b === "'") return 1;
                return a.localeCompare(b);
              });
              parts = [ordered[0], "|", ordered[1]];
              const sepColor = getCssVarLocal('--red-dark', 'rgba(255, 120, 120, 0.95)');
              partColors = [null, sepColor, null];
              label = parts.join(' ');
            } else {
              label = ordered.join(' ');
            }
            wide = true;
          } else if (qwertyDualLabelMode === 'alternate' && labels.length > 1) {
            const flip = Math.floor(performance.now() / 2000) % labels.length;
            label = labels[flip] || labels[0];
          } else {
            label = labels[0];
          }
        }
        const target = { x, label, w: Math.abs(x1 - x0), midi: Number(entry.note), wide, parts, partColors };
        if (entry.isBlack) blackEntries.push(target);
        else whiteEntries.push(target);
      });
      const drawGroupBackgrounds = () => {
        const rowTop = (8 - 1) * cellH;
        const rowBottom = 11 * cellH;
        const bgY = Math.max(0, rowTop);
        const bgH = Math.max(0, rowBottom - rowTop);
        const leftBounds = getGroupBoundsForSide('left');
        const rightBounds = getGroupBoundsForSide('right');
        if (leftBounds && rightBounds && leftBounds.maxX >= rightBounds.minX) {
          const mid = (leftBounds.maxX + rightBounds.minX) * 0.5;
          leftBounds.maxX = mid;
          rightBounds.minX = mid;
        }
        const handleW = Math.max(18, cellW * 0.7);
        const handleH = Math.max(22, bgH * 0.6);
        const handleY = bgY;
        const radius = Math.min(12, bgH * 0.18);
        const dividerZoneW = Math.max(10, cellW * 0.45);
        const dividerLeft = (qwertyDividerX != null) ? (qwertyDividerX - dividerZoneW * 0.5) : null;
        const dividerRight = (dividerLeft != null) ? (dividerLeft + dividerZoneW) : null;
        const hoverAlphaLeft = qwertyZoneHover.left || 0;
        const hoverAlphaRight = qwertyZoneHover.right || 0;
        const glowFill = (alpha) => `rgba(255, 180, 205, ${0.36 * alpha})`;
        const glowStroke = (alpha) => `rgba(255, 220, 235, ${0.75 * alpha})`;
        const drawGroupBackground = (side, x, y, w, h, r, fillStyle, strokeStyle) => {
          ctx.beginPath();
          if (side === 'left') {
            ctx.moveTo(x, y);
            ctx.lineTo(x + w - r, y);
            ctx.arcTo(x + w, y, x + w, y + r, r);
            ctx.lineTo(x + w, y + h - r);
            ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
            ctx.lineTo(x, y + h);
            ctx.lineTo(x, y);
          } else {
            ctx.moveTo(x + r, y);
            ctx.arcTo(x, y, x, y + r, r);
            ctx.lineTo(x, y + h - r);
            ctx.arcTo(x, y + h, x + r, y + h, r);
            ctx.lineTo(x + w, y + h);
            ctx.lineTo(x + w, y);
            ctx.lineTo(x + r, y);
          }
          ctx.closePath();
          if (fillStyle) {
            ctx.fillStyle = fillStyle;
            ctx.fill();
          }
          if (strokeStyle) {
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        };
        const drawHandle = (side, x, y, w, h, img, hoverAlpha) => {
          const visualRect = { x, y, w, h };
          const hitPad = Math.max(6, Math.round(cellW * 0.25));
          const hitX = Math.max(0, x - hitPad);
          const hitW = Math.min(W - hitX, w + hitPad * 2);
          const hitRect = { x: hitX, y, w: hitW, h };
          panelHitRects.push({ panel: 'qwerty', type: 'group-handle', id: side, key: `qwerty:handle:${side}`, rect: hitRect, side });
          if (side === 'left') qwertyHandleRects.left = visualRect;
          if (side === 'right') qwertyHandleRects.right = visualRect;
          ctx.fillStyle = 'rgba(80, 8, 18, 0.9)';
          ctx.fillRect(x, y, w, h);
          if (hoverAlpha > 0.01) {
            ctx.fillStyle = glowFill(hoverAlpha);
            ctx.fillRect(x, y, w, h);
            ctx.strokeStyle = glowStroke(hoverAlpha);
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
          }
          if (img && img.complete) {
            const inset = Math.max(6, Math.min(w, h) * 0.2);
            const iw = w - inset * 2;
            const ih = h - inset * 2;
            safeDrawImage(ctx, img, x + inset, y + inset, iw, ih);
          }
        };
        if (leftBounds) {
          const bgX = Math.max(0, leftBounds.minX);
          const bgW = Math.min(W, leftBounds.maxX) - bgX;
          drawGroupBackground('left', bgX, bgY, bgW, bgH, radius, 'rgba(80, 8, 18, 0.9)', null);
          if (hoverAlphaLeft > 0.01) {
            drawGroupBackground('left', bgX, bgY, bgW, bgH, radius, glowFill(hoverAlphaLeft), glowStroke(hoverAlphaLeft));
          }
          if (dividerLeft != null) {
            const hitW = Math.max(0, Math.min(bgW, dividerLeft - bgX));
            if (hitW > 0) {
              panelHitRects.push({
                panel: 'qwerty',
                type: 'group-handle',
                id: 'left',
                key: 'qwerty:group:left',
                rect: { x: bgX, y: bgY, w: hitW, h: bgH },
                side: 'left'
              });
            }
          } else {
            panelHitRects.push({
              panel: 'qwerty',
              type: 'group-handle',
              id: 'left',
              key: 'qwerty:group:left',
              rect: { x: bgX, y: bgY, w: bgW, h: bgH },
              side: 'left'
            });
          }
          const handleX = Math.max(0, leftBounds.minX - handleW);
          drawHandle('left', handleX, handleY, handleW, handleH, qwertyArrowLeftImg, hoverAlphaLeft);
          ctx.fillStyle = 'rgba(90, 20, 30, 0.9)';
          ctx.fillRect(bgX - 1, bgY, 2, bgH);
        }
        if (rightBounds) {
          const bgX = Math.max(0, rightBounds.minX);
          const bgW = Math.min(W, rightBounds.maxX) - bgX;
          drawGroupBackground('right', bgX, bgY, bgW, bgH, radius, 'rgba(80, 8, 18, 0.9)', null);
          if (hoverAlphaRight > 0.01) {
            drawGroupBackground('right', bgX, bgY, bgW, bgH, radius, glowFill(hoverAlphaRight), glowStroke(hoverAlphaRight));
          }
          if (dividerRight != null) {
            const startX = Math.max(bgX, dividerRight);
            const hitW = Math.max(0, (bgX + bgW) - startX);
            if (hitW > 0) {
              panelHitRects.push({
                panel: 'qwerty',
                type: 'group-handle',
                id: 'right',
                key: 'qwerty:group:right',
                rect: { x: startX, y: bgY, w: hitW, h: bgH },
                side: 'right'
              });
            }
          } else {
            panelHitRects.push({
              panel: 'qwerty',
              type: 'group-handle',
              id: 'right',
              key: 'qwerty:group:right',
              rect: { x: bgX, y: bgY, w: bgW, h: bgH },
              side: 'right'
            });
          }
          const handleX = Math.min(W - handleW, rightBounds.maxX);
          drawHandle('right', handleX, handleY, handleW, handleH, qwertyArrowRightImg, hoverAlphaRight);
          ctx.fillStyle = 'rgba(90, 20, 30, 0.9)';
          ctx.fillRect(bgX + bgW - 1, bgY, 2, bgH);
        }
      };
      const qwertyFontSize = Math.max(18, Math.round(fontSize * 2));
      const getCssVar = (name, fallback) => {
        try {
          const val = getComputedStyle(document.body || document.documentElement).getPropertyValue(name);
          if (val && val.trim()) return val.trim();
        } catch { }
        return fallback;
      };
      const greenDark = getCssVar('--green-dark', '#00130d');

      const greenSecondary = getCssVar('--green-secondary', '#0d5023');
      const labelStyles = {
        white: { fill: '#ffffff', text: greenDark, line: greenDark },
        black: { fill: greenSecondary, text: '#ffffff', line: greenSecondary }
      };
      const getActiveStyle = (entry, baseStyle) => {
        if (!entry || entry.midi == null) return baseStyle;
        const midi = Number(entry.midi);
        if (disabledKeySet && disabledKeySet.has(midi)) {
          return { fill: 'rgba(0,0,0,0.85)', text: '#111', line: '#111' };
        }
        if (!activeNoteSet || !activeNoteSet.has(midi)) return baseStyle;
        const isBlack = isBlackNoteByNumber ? isBlackNoteByNumber(midi) : false;
        const glow = isBlack ? glowBlack : glowWhite;
        return { fill: glow, text: baseStyle.text, line: glow };
      };
      let labelClampMinX = 0;
      let labelClampMaxX = W;
      if (laneEntries && laneEntries.length && typeof normX === 'function') {
        let laneMinX = Infinity;
        let laneMaxX = -Infinity;
        laneEntries.forEach(entry => {
          if (!entry || entry.u0 == null || entry.u1 == null) return;
          const x0 = normX(entry.u0);
          const x1 = normX(entry.u1);
          if (!Number.isFinite(x0) || !Number.isFinite(x1)) return;
          laneMinX = Math.min(laneMinX, x0, x1);
          laneMaxX = Math.max(laneMaxX, x0, x1);
        });
        if (Number.isFinite(laneMinX) && Number.isFinite(laneMaxX) && laneMaxX > laneMinX) {
          const pad = Math.max(6, cellW * 0.2);
          labelClampMinX = Math.max(0, laneMinX - pad);
          labelClampMaxX = Math.min(W, laneMaxX + pad);
        }
      }
      const drawQwertyLabel = (entry, textBand, shapeBand, style) => {
        const keyW = Math.max(6, entry.w || 0);
        const maxW = entry.wide ? (cellW * 3.2) : (cellW * 1.6);
        const scaleW = entry.wide ? 1.6 : 0.9;
        const baseText = entry.parts && entry.parts.length ? entry.parts.join(' ') : entry.label;
        const textW = baseText ? ctx.measureText(baseText).width : 0;
        const textPad = 8;
        const baseLabelW = Math.max(14, Math.min(Math.max(keyW * scaleW, textW + textPad * 2), maxW));
        const labelW = Math.min(maxW, baseLabelW * (entry.isBlack ? accidentalWidth : 1));
        const shapeTop = Math.min(shapeBand.y1 - 2, textBand.y0 + 1);
        const shapeBottom = Math.max(shapeTop + 10, shapeBand.y1 - 1);
        const labelH = Math.max(10, shapeBottom - shapeTop);
        const minLeft = labelClampMinX;
        const maxLeft = Math.max(minLeft, labelClampMaxX - labelW);
        const left = Math.max(minLeft, Math.min(maxLeft, entry.x - labelW / 2));
        const top = Math.min(shapeBottom - labelH, shapeTop);
        const radius = Math.min(labelH * 0.55, labelW * 0.35);
        ctx.fillStyle = style.fill;
        ctx.beginPath();
        ctx.moveTo(left, top + labelH);
        ctx.lineTo(left + labelW, top + labelH);
        ctx.lineTo(left + labelW, top + radius);
        ctx.arcTo(left + labelW, top, left + labelW - radius, top, radius);
        ctx.lineTo(left + radius, top);
        ctx.arcTo(left, top, left, top + radius, radius);
        ctx.lineTo(left, top + labelH);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = style.line;
        ctx.lineWidth = Math.max(1, Math.round(labelH * 0.08));
        ctx.beginPath();
        ctx.moveTo(left, top + labelH);
        ctx.lineTo(left + labelW, top + labelH);
        ctx.stroke();
        const textY = Math.min(textBand.y1 - 2, Math.max(textBand.y0 + 2, (textBand.y0 + textBand.y1) * 0.5));
        if (entry.parts && entry.parts.length) {
          const widths = entry.parts.map(p => ctx.measureText(p).width);
          const gap = 6;
          const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, entry.parts.length - 1) * gap;
          const pad = 6;
          let cursor = (left + labelW / 2) - (total + pad * 2) / 2 + pad;
          entry.parts.forEach((part, idx) => {
            const color = (entry.partColors && entry.partColors[idx]) ? entry.partColors[idx] : style.text;
            ctx.fillStyle = color;
            ctx.fillText(part, cursor + widths[idx] / 2, textY);
            cursor += widths[idx] + gap;
          });
        } else {
          ctx.fillStyle = style.text;
          ctx.fillText(entry.label, left + labelW / 2, textY);
        }
      };
      const drawLabelRow = (entries, textBand, shapeBand, style, isBlack = false) => {
        if (!entries.length) return;
        entries.sort((a, b) => a.x - b.x);
        const bandHeight = Math.max(1, shapeBand.y1 - textBand.y0);
        const labelFontSize = Math.max(16, Math.round(Math.min(qwertyFontSize, bandHeight * 0.6)));
        ctx.font = `700 ${labelFontSize}px "Source Sans 3", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        entries.forEach(entry => {
          if (!entry.label) return;
          const entryStyle = getActiveStyle(entry, style);
          drawQwertyLabel({ ...entry, isBlack }, textBand, shapeBand, entryStyle, bandHeight);
        });
      };
      const drawTopRoundedRect = (x, y, w, h, r, fillStyle, strokeStyle) => {
        const radius = Math.min(r, w * 0.5, h * 0.5);
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x, y + radius);
        ctx.arcTo(x, y, x + radius, y, radius);
        ctx.lineTo(x + w - radius, y);
        ctx.arcTo(x + w, y, x + w, y + radius, radius);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
        if (fillStyle) {
          ctx.fillStyle = fillStyle;
          ctx.fill();
        }
        if (strokeStyle) {
          ctx.strokeStyle = strokeStyle;
          ctx.stroke();
        }
      };
      const drawSlotRow = (entries, textBand, shapeBand, isBlackRow) => {
        if (!entries.length) return;
        const slotFill = isBlackRow ? 'rgba(20, 30, 45, 0.55)' : 'rgba(30, 40, 55, 0.5)';
        const slotStroke = isBlackRow ? 'rgba(120, 150, 200, 0.2)' : 'rgba(140, 170, 220, 0.2)';
        entries.forEach(entry => {
          const keyW = Math.max(6, entry.w || 0);
          const maxW = entry.wide ? (cellW * 3.2) : (cellW * 1.6);
          const scaleW = entry.wide ? 1.6 : 0.9;
          const slotW = Math.min(maxW, Math.max(14, Math.min(keyW * scaleW, maxW)) * (isBlackRow ? accidentalWidth : 1));
          const shapeTop = Math.min(shapeBand.y1 - 2, textBand.y0 + 1);
          const shapeBottom = Math.max(shapeTop + 10, shapeBand.y1 - 1);
          const slotH = Math.max(10, shapeBottom - shapeTop);
          const slotY = Math.min(shapeBottom - slotH, shapeTop);
          const slotRadius = Math.min(slotH * 0.55, slotW * 0.35);
          const left = Math.max(0, Math.min(W - slotW, entry.x - slotW / 2));
          const entryStyle = getActiveStyle(entry, { fill: slotFill, text: '', line: slotStroke });
          const slotLine = disabledKeySet && disabledKeySet.has(Number(entry.midi))
            ? entryStyle.line
            : slotStroke;
          drawTopRoundedRect(left, slotY, slotW, slotH, slotRadius, entryStyle.fill, slotLine);
        });
      };
      const labelBlackShapeBand = { y0: laneBlackY.y0, y1: laneWhiteY.y1 };
      drawSlotRow(blackEntries, laneBlackY, labelBlackShapeBand, true);
      drawSlotRow(whiteEntries, laneWhiteY, laneWhiteY, false);
      drawGroupBackgrounds();

      const dividerReady =
        dualInstrumentMode &&
        instrumentSlideProgress() >= 0.999 &&
        performance.now() >= instrumentSlide.start + instrumentSlide.duration;

      if (dividerReady && qwertyDividerX != null) {
        const dividerZoneW = Math.max(10, cellW * 0.45);
        const dividerLineW = 4;
        const dividerRect = { x: qwertyDividerX - dividerZoneW * 0.5, y: 0, w: dividerZoneW, h: H };
        panelHitRects.push({ panel: 'qwerty', type: 'divider', id: 'split', key: 'qwerty:divider', rect: dividerRect });


        const lineX = qwertyDividerX - dividerLineW * 0.5;
        const midY = laneBlackY.y1;
        ctx.fillStyle = 'rgba(160, 70, 255, 0.8)';
        ctx.fillRect(lineX, 0, dividerLineW, Math.max(0, midY));
        ctx.strokeStyle = 'rgba(220, 190, 255, 0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lineX + 0.5, 0.5, dividerLineW - 1, Math.max(0, midY) - 1);
      }
      drawLabelRow(blackEntries, laneBlackY, labelBlackShapeBand, labelStyles.black, true);
      drawLabelRow(whiteEntries, laneWhiteY, laneWhiteY, labelStyles.white);
      if (dividerReady && qwertyDividerX != null) {
        const dividerLineW = 4;
        const lineX = qwertyDividerX - dividerLineW * 0.5;
        const midY = laneBlackY.y1;
        ctx.fillStyle = 'rgba(160, 70, 255, 0.8)';
        ctx.fillRect(lineX, midY, dividerLineW, Math.max(0, H - midY));
        ctx.strokeStyle = 'rgba(220, 190, 255, 0.85)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lineX + 0.5, midY + 0.5, dividerLineW - 1, Math.max(0, H - midY) - 1);
        const dividerHover = qwertyZoneHover.divider || 0;
        const suppressDividerGlow = panelHover && (panelHover === 'qwerty:group:left' || panelHover === 'qwerty:group:right' || panelHover === 'qwerty:handle:left' || panelHover === 'qwerty:handle:right');
        if (dividerHover > 0.01 && !suppressDividerGlow) {
          const dividerZoneW = Math.max(10, cellW * 0.45);
          const dividerRect = { x: qwertyDividerX - dividerZoneW * 0.5, y: 0, w: dividerZoneW, h: H };
          ctx.fillStyle = `rgba(225, 190, 255, ${0.65 * dividerHover})`;
          ctx.fillRect(dividerRect.x, dividerRect.y, dividerRect.w, dividerRect.h);
          ctx.strokeStyle = `rgba(210, 170, 255, ${0.8 * dividerHover})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(dividerRect.x + 1, dividerRect.y + 1, Math.max(0, dividerRect.w - 2), Math.max(0, dividerRect.h - 2));
          ctx.fillStyle = 'rgba(170, 90, 255, 0.95)';
          ctx.fillRect(lineX, 0, dividerLineW, H);
          ctx.strokeStyle = 'rgba(235, 210, 255, 0.95)';
          ctx.lineWidth = 1;
          ctx.strokeRect(lineX + 0.5, 0.5, dividerLineW - 1, Math.max(0, H - 1));
        }
      }
      if (showPanelHitRects && panelHitRects.length) {
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 120, 120, 0.9)';
        ctx.fillStyle = 'rgba(255, 120, 120, 0.15)';
        ctx.font = '12px "Source Sans 3", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        panelHitRects.forEach(hit => {
          const r = hit.rect;
          if (!r) return;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          ctx.fillStyle = 'rgba(255, 220, 220, 0.9)';
          ctx.fillText(`${hit.type}${hit.id ? `:${hit.id}` : ''}`, r.x + 4, r.y + 2);
          ctx.fillStyle = 'rgba(255, 120, 120, 0.15)';
        });
        ctx.restore();
      }
    }
  } else if (backboardViewMode === 'playback-mode') {
    const laneData = buildLaneData();
    if (laneData) {
      const { normX, laneEntries } = laneData;
      drawFallingNotes(laneEntries, normX);
    }
  }

  // Draw selected UV map mode if enabled
  if (backboardUVMapMode === 'u') {
    drawUMap(backboardCanvas);
  } else if (backboardUVMapMode === 'v') {
    drawVMap(backboardCanvas);
  } else if (backboardUVMapMode === 'checker') {
    drawCheckerMap(backboardCanvas);
  } else {
    // none: keep solid black background (already filled above)
  }

  // Instrument buttons now live inside the grid cells (record mode only)
  if (backboardViewMode === 'record-mode') {
    try {
      const cellCols = GRID_COLS;
      const cellRows = GRID_ROWS;
      const cellW = W / cellCols;
      const cellH = H / cellRows;
      const dividerX = (qwertyDividerX != null) ? qwertyDividerX : (W * 0.5);
      const dividerZoneW = Math.max(10, cellW * 0.45);
      const panelGap = dividerZoneW * 0.5;
      const panelCols = 6;
      const nominalPanelW = panelCols * cellW;

      const headerRow = 2;
      const panelTop = (headerRow - 1) * cellH;
      const panelBottom = (headerRow + 5) * cellH;
      const panelH = Math.max(0, panelBottom - panelTop);
      const shapeClip = usingPianoShapeTester && backboardHorizAxis === 'x' ? backboardMesh?.userData?.testerShapeClip : null;
      const available = (shapeClip && testerInstrumentSpace(W, H)) || instrumentSpace(0, W, nominalPanelW, panelGap, panelH * .58);
      const panelW = Math.min(nominalPanelW, available.width);
      if (shapeClip) updateContractedInstrumentMode(available.fitsDual);
      const tabH = Math.round(cellH * 1.6);
      const tabsY = panelTop;
      const buttonsY = tabsY + tabH;
      const buttonsH = Math.max(0, panelBottom - buttonsY);
      const slideProgress = instrumentSlideProgress();
      const dividerHalf = Math.max(2, cellW * 0.225);
      const dividerEdge = dividerX + dividerHalf;
      const slide = layoutInstrumentPanels({ width: W, panelWidth: panelW, rowTop: tabsY, rowHeight: panelBottom - tabsY, gap: panelGap, divider: dividerEdge, progress: slideProgress });
      if (shapeClip) {
        const shift = available.center - W / 2;
        slide.leftX += shift * (1 - slideProgress);
        slide.rightX += shift * (1 - slideProgress);
        slide.button.x += shift * (1 - slideProgress);
        slide.clipRight += shift * (1 - slideProgress);
      }
      // Interpolate to matching inner edges so neither panel covers the drag line.
      const leftTarget = dividerX - dividerHalf - panelW;
      const rightTarget = dividerX + dividerHalf;
      slide.leftX += (leftTarget - slide.leftX) * slideProgress;
      slide.rightX += (rightTarget - slide.rightX) * slideProgress;
      const leftPanelX = slide.leftX;
      const rightPanelX = slide.rightX;
      const panelHitsStart = panelHitRects.length;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, panelTop, slide.clipRight, panelH);
      ctx.clip();
      const drawInstrumentTabs = (panelId, x, y, w, h) => {
        // Share the width reduction evenly across the other tabs to give the
        // longer ELECTRIC label comfortable side padding.
        const weights = INSTRUMENT_TABS.map(tab => tab.id === 'electric' ? 1.6 : 0.85);
        const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
        const activeTab = getPanelTabId(panelId);
        const inset = Math.max(3, Math.round(h * 0.06));
        const radius = Math.min(10, h * 0.4);
        const fontSize = Math.max(15, Math.round(h * 0.67));
        let tabX = x;
        INSTRUMENT_TABS.forEach((tab, index) => {
          const tabW = w * weights[index] / totalWeight;
          const baseRect = {
            x: tabX,
            y,
            w: tabW,
            h
          };
          const tabRect = {
            x: baseRect.x + inset,
            y: baseRect.y + inset,
            w: Math.max(0, baseRect.w - inset * 2),
            h: Math.max(0, baseRect.h - inset * 2)
          };
          const hitKey = `${panelId}:tab:${tab.id}`;
          panelHitRects.push({ panel: panelId, type: 'tab', id: tab.id, key: hitKey, rect: tabRect });
          const isActive = tab.id === activeTab;
          const isHover = panelHover === hitKey;
          const fill = isActive
            ? (isHover ? 'rgba(43, 79, 49, 0.98)' : 'rgba(21, 51, 31, 0.98)')
            : (isHover ? 'rgba(210, 233, 188, 0.96)' : 'rgba(182, 215, 150, 0.85)');
          const stroke = isActive || isHover ? '#f1e58a' : '#cfe8b4';
          drawRoundedRectCanvas(tabRect.x, tabRect.y, tabRect.w, tabRect.h, radius, fill, stroke);
          ctx.fillStyle = isActive ? '#b6d796' : '#15331f';
          ctx.font = `800 ${fontSize}px "Source Sans 3", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tab.label, tabRect.x + tabRect.w / 2, tabRect.y + tabRect.h / 2);
          tabX += tabW;
        });
      };
      drawInstrumentTabs('left', leftPanelX, tabsY, panelW, tabH);
      if (slide.rightVisible) {
        drawInstrumentTabs('right', rightPanelX, tabsY, panelW, tabH);
      }
      const drawInstrumentGrid = (panelId, layout, x, y, w, h) => {
        const ps = panelState[panelId] || {};
        const gridCols = 2;
        const gridRows = 2;
        const gridW = Math.round(w * 0.67);
        const randomW = Math.max(0, w - gridW);
        const cellW = gridW / gridCols;
        const cellH = h / gridRows;
        const list = layout.map(item => ({
          id: item.id || null,
          label: item.label || (item.id ? (instrumentById.get(item.id)?.label || '') : '')
        }));
        const activeTab = getPanelTabId(panelId);
        const visible = list.filter(item => getInstrumentTabId(item) === activeTab).slice(0, 4);
        const rowsUsed = Math.max(1, Math.min(gridRows, Math.ceil(visible.length / gridCols)));
        const gridHeight = rowsUsed * cellH;
        const gridYOffset = Math.round((h - gridHeight) / 2);
        for (let i = 0; i < gridCols * gridRows; i++) {
          const item = visible[i] || null;
          const col = i % gridCols;
          const row = Math.floor(i / gridCols);
          const baseRect = {
            x: x + col * cellW,
            y: y + gridYOffset + row * cellH,
            w: cellW,
            h: cellH
          };
          const inset = Math.max(4, Math.min(cellW, cellH) * 0.06);
          const btnRect = {
            x: baseRect.x + inset,
            y: baseRect.y + inset,
            w: Math.max(0, baseRect.w - inset * 2),
            h: Math.max(0, baseRect.h - inset * 2)
          };
          const instrumentInfo = item && item.id ? instrumentById.get(item.id) : null;
          let label = item ? item.label : '';
          const psCustom = panelState[panelId] && panelState[panelId].customLabels;
          if (item && psCustom && psCustom[item.id]) {
            label = psCustom[item.id];
          }
          if (instrumentInfo) {
            const btn = instrumentInfo;
            const hitKey = `${panelId}:${btn.id}`;
            panelHitRects.push({ panel: panelId, type: 'button', id: btn.id, key: hitKey, rect: btnRect });
            const isSelected = panelState[panelId].selected === btn.id;
            const isHover = panelHover === hitKey;
            ctx.lineWidth = isSelected ? 2.5 : 1;
            const grad = ctx.createLinearGradient(btnRect.x, btnRect.y, btnRect.x, btnRect.y + btnRect.h);
            const base = isSelected ? (isHover ? 'rgba(255,220,125,0.82)' : 'rgba(255,195,90,0.75)') : (isHover ? 'rgba(70,245,200,0.65)' : 'rgba(15,15,15,0.9)');
            grad.addColorStop(0, 'rgba(255,255,255,0.25)');
            grad.addColorStop(0.45, base);
            grad.addColorStop(1, 'rgba(0,0,0,0.45)');
            drawRoundedRectCanvas(btnRect.x, btnRect.y, btnRect.w, btnRect.h, Math.min(10, btnRect.h * 0.35), grad, isSelected ? '#ffe27a' : 'rgba(210,180,95,0.48)');
          } else {
            drawRoundedRectCanvas(btnRect.x, btnRect.y, btnRect.w, btnRect.h, Math.min(10, btnRect.h * 0.35), 'rgba(255,255,255,0.08)', '#7fb9d8');
          }
          ctx.fillStyle = '#fff';
          const baseFontSize = Math.max(16, Math.round(btnRect.h * 0.61));
          let fontSizeBtn = baseFontSize;
          ctx.font = `${fontSizeBtn}px "Source Sans 3", system-ui, sans-serif`;
          const maxLabelWidth = btnRect.w * 0.9;
          if (label) {
            const width = ctx.measureText(label).width;
            if (width > maxLabelWidth) {
              fontSizeBtn = Math.max(12, Math.floor(fontSizeBtn * (maxLabelWidth / width)));
              ctx.font = `${fontSizeBtn}px "Source Sans 3", system-ui, sans-serif`;
            }
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label || '', btnRect.x + btnRect.w / 2, btnRect.y + btnRect.h * 0.58);
        }
        if (randomW > 0) {
          const randomRect = {
            x: x + gridW,
            y,
            w: randomW,
            h
          };
          const inset = Math.max(4, Math.min(randomRect.w, randomRect.h) * 0.06);
          const btnRect = {
            x: randomRect.x + inset,
            y: randomRect.y + inset,
            w: Math.max(0, randomRect.w - inset * 2),
            h: Math.max(0, randomRect.h - inset * 2)
          };
          const selectKey = `${panelId}:picker:${activeTab}`;
          const menuKey = `${panelId}:picker-menu:${activeTab}`;
          const topH = btnRect.h * 0.45;
          const selectRect = { x: btnRect.x, y: btnRect.y, w: btnRect.w, h: topH };
          const menuRect = { x: btnRect.x, y: btnRect.y + topH, w: btnRect.w, h: btnRect.h - topH };
          panelHitRects.push({ panel: panelId, type: 'picker-select', id: activeTab, key: selectKey, rect: selectRect, tab: activeTab });
          panelHitRects.push({ panel: panelId, type: 'picker-menu', id: activeTab, key: menuKey, rect: menuRect, tab: activeTab });
          const randomInfo = (ps.randomByTab && ps.randomByTab[activeTab]) ? ps.randomByTab[activeTab] : null;
          const isSelected = ps.randomActiveTab === activeTab && randomInfo;
          const isHover = panelHover === selectKey || panelHover === menuKey;
          // This combined random/MORE card is a separate selection target;
          // do not inherit lineWidth from whichever instrument slot drew last.
          ctx.lineWidth = isSelected ? 2.5 : 1;
          const grad = ctx.createLinearGradient(btnRect.x, btnRect.y, btnRect.x, btnRect.y + btnRect.h);
          const base = isSelected ? 'rgba(255,195,90,0.75)' : (isHover ? 'rgba(70,245,200,0.65)' : 'rgba(15,15,15,0.9)');
          grad.addColorStop(0, 'rgba(255,255,255,0.25)');
          grad.addColorStop(0.45, base);
          grad.addColorStop(1, 'rgba(0,0,0,0.45)');
          drawRoundedRectCanvas(btnRect.x, btnRect.y, btnRect.w, btnRect.h, Math.min(12, btnRect.w * 0.2), grad, isSelected ? '#ffe27a' : 'rgba(210,180,95,0.48)');
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(menuRect.x, menuRect.y, menuRect.w, menuRect.h);
          ctx.restore();
          const labelText = randomInfo ? randomInfo.label : '???';
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const baseNameSize = Math.max(11, Math.round(btnRect.h * 0.3));
          let nameSize = baseNameSize;
          const centerX = btnRect.x + btnRect.w / 2;
          const labelY = btnRect.y + topH * 0.6;
          ctx.font = `700 ${nameSize}px "Source Sans 3", system-ui, sans-serif`;
          const maxNameWidth = btnRect.w * 0.9;
          if (labelText) {
            const width = ctx.measureText(labelText).width;
            if (width > maxNameWidth) {
              nameSize = Math.max(12, Math.floor(nameSize * (maxNameWidth / width)));
              ctx.font = `700 ${nameSize}px "Source Sans 3", system-ui, sans-serif`;
            }
          }
          ctx.fillText(labelText, centerX, labelY);
          ctx.fillStyle = '#c7f7dd';
          ctx.font = `700 ${Math.max(11, Math.round(menuRect.h * 0.55))}px "Source Sans 3", system-ui, sans-serif`;
          ctx.fillText('MORE…', centerX, menuRect.y + menuRect.h / 2);
        }
      };
      drawInstrumentGrid('left', LEFT_INSTRUMENT_LAYOUT, leftPanelX, buttonsY, panelW, buttonsH);
      if (slide.rightVisible) drawInstrumentGrid('right', RIGHT_INSTRUMENT_LAYOUT, rightPanelX, buttonsY, panelW, buttonsH);
      ctx.restore();
      if (
        dualInstrumentMode &&
        qwertyDividerX != null &&
        instrumentSlideProgress() >= 0.999 &&
        performance.now() >= instrumentSlide.start + instrumentSlide.duration
      ) {
        const dividerLineW = 4;
        const lineX = qwertyDividerX - dividerLineW * 0.5;
        ctx.fillStyle = 'rgba(160, 70, 255, 0.9)';
        ctx.fillRect(lineX, 0, dividerLineW, H);
        ctx.strokeStyle = 'rgba(235, 210, 255, 0.95)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lineX + 0.5, 0.5, dividerLineW - 1, Math.max(0, H - 1));
      }
      const newHits = panelHitRects.splice(panelHitsStart);
      for (const hit of newHits) {
        const clipped = clipInstrumentHit(hit.rect, slide.clipRight);
        if (clipped) panelHitRects.push({ ...hit, rect: clipped });
      }
      if (!shapeClip || available.fitsDual) {
      const button = slide.button;
      drawRoundedRectCanvas(button.x, button.y, button.w, button.h, Math.min(10, button.h * .08), panelHover === 'instrument-mode' ? '#237b48' : '#104a2b', '#b8e4c3');
      ctx.save();
      ctx.strokeStyle = '#f1fff6';
      ctx.lineWidth = button.h * .075;
      ctx.lineCap = 'round';
      const cx = button.x + button.w / 2, cy = button.y + button.h / 2, arm = button.w * .23;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
      const strokeAngle = (1 - slideProgress) * Math.PI / 2;
      const strokeX = Math.cos(strokeAngle) * arm;
      const strokeY = Math.sin(strokeAngle) * arm;
      ctx.moveTo(cx - strokeX, cy - strokeY);
      ctx.lineTo(cx + strokeX, cy + strokeY);
      ctx.stroke();
      ctx.restore();
      panelHitRects.push({ panel: 'mode', type: 'instrument-mode', key: 'instrument-mode', rect: button });
      }
    } catch { /* ignore draw panel errors */ }
  }
  if (debugGridEnabled) {
    drawBackboardDebugGrid(ctx, W, H);
  }
  // Ensure texture is updated for three.js
  backboardTexture.needsUpdate = true;
}
// Update camera-dependent transforms (runs every frame)
function updateViewDrivenTransforms(dt) {
  if (!tabletStandMesh || !root) return;
  if (usingPianoShapeTester) {
    // The regular view does not need the extremely close focus plane. Moving it
    // out gives adjacent piano surfaces more depth precision while orbiting.
    const near = topPadVideo?.focused ? 0.001 : 0.03;
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
  }
  if (topPadVideo && topPadVideo.focused) return;
  // ensure dt is defined (fallback to small step)
  const dtSafe = (typeof dt === 'number' && isFinite(dt) && dt > 0)
    ? Math.min(dt, 0.1)
    : Math.min(Math.max(clock.getDelta(), 0.001), 0.1);
  const center = new THREE.Vector3();
  new THREE.Box3().setFromObject(root).getCenter(center);
  const toCam = new THREE.Vector3().subVectors(cam.position, center).normalize();
  const front = new THREE.Vector3(0, 0, 1);
  const frontDot = THREE.MathUtils.clamp(front.dot(toCam), -1, 1);
  const frontWeight = THREE.MathUtils.smoothstep(frontDot, 0.02, 0.78);
  tabletStandTargetAngle = THREE.MathUtils.degToRad(90 * frontWeight);
  // Keep the same slow response in either direction so the recess stays visible.
  const response = 0.35;
  const alpha = 1 - Math.exp(-response * dtSafe);
  tabletStandCurrentAngle += (tabletStandTargetAngle - tabletStandCurrentAngle) * alpha;
  tabletStandMesh.rotation.x = tabletStandCurrentAngle;
}

// Generate authoritative keymap by raycasting key edge midpoints to the screen mesh
function generateRuntimeKeymap(screenMesh, keys) {
  if (!screenMesh || !keys || !keys.length) return;
  const ray = new THREE.Raycaster();
  ray.near = 0;
  ray.far = 10000;
  // ensure world matrices are current
  screenMesh.updateWorldMatrix(true, false);
  const screenBox = new THREE.Box3().setFromObject(screenMesh);
  const screenCenter = screenBox.getCenter(new THREE.Vector3());
  // compute a stable world-space normal from the mesh geometry

  // Prefer a reliable screen normal computed from the mesh world quaternion.
  // Try common local axes in order: +Z, -Z, +Y, -Y transformed to world space.
  const q = new THREE.Quaternion(); screenMesh.getWorldQuaternion(q);
  const candidates = [
    new THREE.Vector3(0, 0, 1).applyQuaternion(q),
    new THREE.Vector3(0, 0, -1).applyQuaternion(q),
    new THREE.Vector3(0, 1, 0).applyQuaternion(q),
    new THREE.Vector3(0, -1, 0).applyQuaternion(q)
  ];
  let screenNormal = null;
  // We'll pick the first candidate that yields hits for a sample key; fallback to camera->center direction
  const sampleMesh = keys[0];
  for (const cand of candidates) {
    if (!cand) continue;
    const dirTest = cand.clone().normalize();
    // choose a sample origin from sampleMesh bounds
    const bbTest = new THREE.Box3().setFromObject(sampleMesh);
    const midYt = (bbTest.min.y + bbTest.max.y) * 0.5; const midZt = (bbTest.min.z + bbTest.max.z) * 0.5;

    const leftTest = new THREE.Vector3(bbTest.min.x, midYt, midZt).addScaledVector(dirTest, -0.01);
    ray.set(leftTest, dirTest);
    const hits = ray.intersectObject(screenMesh, true);
    if (hits && hits.length) { screenNormal = dirTest; break; }
  }
  if (!screenNormal) { screenNormal = new THREE.Vector3().subVectors(cam.position, screenCenter).normalize(); }
  keyByNote.clear();
  for (const mesh of keys) {
    if (!mesh) continue;
    try {
      const bb = new THREE.Box3().setFromObject(mesh);
      const min = bb.min; const max = bb.max;
      const midY = (min.y + max.y) * 0.5; const midZ = (min.z + max.z) * 0.5;
      const leftWorld = new THREE.Vector3(min.x, midY, midZ);
      const rightWorld = new THREE.Vector3(max.x, midY, midZ);
      const keyCenter = bb.getCenter(new THREE.Vector3());
      // Use the precomputed screen normal as the ray direction for stable horizontal mapping
      const toScreen = new THREE.Vector3().subVectors(screenCenter, keyCenter);
      let dir = screenNormal.clone();
      if (dir.dot(toScreen) < 0) dir.negate();
      // Nudge origins slightly toward the screen to avoid starting behind the plane
      const EPS = 0.01;
      const originL = leftWorld.clone().addScaledVector(dir, -EPS);
      const originR = rightWorld.clone().addScaledVector(dir, -EPS);
      // cast from left
      ray.set(originL, dir);
      let iL = ray.intersectObject(screenMesh, true);
      // cast from right
      ray.set(originR, dir);
      let iR = ray.intersectObject(screenMesh, true);
      // Log hit counts for diagnostics
      try { console.log('NOTE', mesh.name, 'note?', midiNameToNumber(mesh.name), 'hitsL', (iL ? iL.length : 0), 'hitsR', (iR ? iR.length : 0), 'screenMesh.type', screenMesh.type); } catch { }
      let uL = null, uR = null;
      if (iL && iL.length && iL[0].uv) uL = iL[0].uv.x;
      if (iR && iR.length && iR[0].uv) uR = iR[0].uv.x;
      // fallback: try casting from center if edges missed
      if (uL == null || uR == null) {
        ray.set(keyCenter, dir);
        const ic = ray.intersectObject(screenMesh, true);
        if (ic && ic.length && ic[0].uv) { const uc = ic[0].uv.x; if (uL == null) uL = uc; if (uR == null) uR = uc; }
      }
      if (uL == null || uR == null) {
        // nothing hit — skip
        continue;
      }
      // clamp
      uL = Math.min(1, Math.max(0, uL));
      uR = Math.min(1, Math.max(0, uR));
      let u0 = Math.min(uL, uR), u1 = Math.max(uL, uR);
      const note = midiNameToNumber(mesh.name);
      // If the backboard UVs were mirrored horizontally, mirror per-key lanes
      try {
        if (backboardUVCorrection && backboardUVCorrection.mirrorU) {
          const ub = backboardUVBounds || { uMin: 0, uMax: 1 };
          const nu0 = (ub.uMin + ub.uMax) - u1;
          const nu1 = (ub.uMin + ub.uMax) - u0;
          u0 = Math.min(nu0, nu1); u1 = Math.max(nu0, nu1);
        }
      } catch { /* ignore mirror failures */ }
      if (Number.isInteger(note)) {
        keyByNote.set(Number(note), { u0, u1, name: mesh.name });
      }
    } catch (e) { console.warn('raycast keymap fail for', mesh.name, e); }
  }
  // Harden generated keymap: detect ordering/inversions and auto-flip U if needed
  try {
    const entries = Array.from(keyByNote.entries()).map(([note, obj]) => ({ note: Number(note), u0: obj.u0, u1: obj.u1, mid: (obj.u0 + obj.u1) * 0.5 }));
    entries.sort((a, b) => a.note - b.note);
    // count inversions (monotonicity violations)
    let inversions = 0;
    for (let i = 1; i < entries.length; i++) if (entries[i].mid < entries[i - 1].mid) inversions++;
    // detect sharp decreases (large backward jumps) as another heuristic
    let sharpDrops = 0; let prev = entries.length ? entries[0].mid : 0;
    for (let i = 1; i < entries.length; i++) { const cur = entries[i].mid; if (cur + 0.15 < prev) sharpDrops++; prev = cur; }
    if (inversions > Math.max(5, Math.floor(entries.length * 0.03)) || sharpDrops > Math.max(1, Math.floor(entries.length * 0.02))) {
      // flip U for all keys: u0' = 1 - u1, u1' = 1 - u0
      keyByNote.forEach((v, k) => {
        const nu0 = 1 - v.u1; const nu1 = 1 - v.u0; v.u0 = nu0; v.u1 = nu1; keyByNote.set(k, v);
      });
      console.warn('Runtime keymap: detected non-monotonic U mids; auto-flipped U coordinates for all keys');
    }
  } catch (e) { console.warn('Keymap hardening check failed', e); }
  RAYCAST_KEYMAP_READY = keyByNote.size > 0;
  console.log('Runtime keymap generated, keys:', keyByNote.size, 'ready=', RAYCAST_KEYMAP_READY);
  try { requestBackboardRedraw(); } catch { }
}
// Hook play button if exists
const playBtn = document.getElementById('playPerformance');
if (playBtn) {
  playBtn.addEventListener('click', () => {
    togglePlayPause();
  });
}
const trackBabyBtn = document.getElementById('trackBaby');
if (trackBabyBtn) { trackBabyBtn.addEventListener('click', () => selectTrack('baby')); }
const trackSnowThanksBtn = document.getElementById('trackSnowThanks');
if (trackSnowThanksBtn) { trackSnowThanksBtn.addEventListener('click', () => selectTrack('snow-thanks')); }
const trackRaisinsBtn = document.getElementById('trackRaisins');
if (trackRaisinsBtn) { trackRaisinsBtn.addEventListener('click', () => selectTrack('raisins')); }
const trackForestsBtn = document.getElementById('trackForests');
if (trackForestsBtn) { trackForestsBtn.addEventListener('click', () => selectTrack('forests')); }
const restartBtn = document.getElementById('restartPlayback');
if (restartBtn) { restartBtn.addEventListener('click', () => restartFromBeginning()); }
const rateSel = document.getElementById('playbackRate');
if (rateSel) { rateSel.addEventListener('change', () => setPlaybackRate(parseFloat(rateSel.value || '1'))); }
// Animation buttons
const animA = document.getElementById('animRangeA');
const animB = document.getElementById('animRangeB');
if (animA) { animA.addEventListener('click', () => playAnimRange('A')); }
if (animB) { animB.addEventListener('click', () => playAnimRange('B')); }
// Initialize button label
updatePlayButton();
updateTrackButtons();
// Initial default track load
// ?track=raisins opens with that song loaded and waiting for Play.
const requestedTrack = new URLSearchParams(location.search).get('track');
if (requestedTrack && Object.hasOwn(TRACKS, requestedTrack)) selectTrack(requestedTrack, { autoplay: false });
else selectTrack(currentTrackKey, { welcome: true });
// ---- Audio loading ----
async function loadAudio(url, generation = trackLoadGeneration, trackKey = currentTrackKey) {
  try {
    ensureAudioContext();
    if (!audioCtx) throw new Error('AudioContext unavailable');
    const resp = await fetch(encodeURI(url));
    if (!resp.ok) throw new Error('Audio HTTP ' + resp.status);
    const arr = await resp.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arr);
    if (generation !== trackLoadGeneration || musicPageDisposed) return;
    audioBuffer = decoded;
    loadedTrackAudioUrl = url;
    audioOnsetMs = firstAudibleOffsetMs(decoded);
    // Keep the recording's original time axis for its matching video. Move the
    // combined MIDI timeline to the audible onset instead of trimming the song.
    audioTrimMs = 0;
    // trailing end detection to get active duration
    const trailMs = detectTrailingSilence(audioBuffer);
    const totalMs = audioBuffer.duration * 1000;
    const endActiveMs = Math.max(audioTrimMs, totalMs - trailMs);
    audioActiveDurationMs = Math.max(0, endActiveMs - audioOnsetMs);
    recomputeStretch();
    localStorage.setItem('audioLeadTrimMs', String(audioTrimMs));
    audioReady = true; audioError = false; console.log('[Track:' + trackKey + '] Audio loaded trimMs=', audioTrimMs.toFixed(1)); updatePlayButton();
    // Diagnostics for Baby: summarize audio vs MIDI duration and raw stretch
    if (trackKey === 'baby') {
      console.log('[Diag:BABY] Audio total(ms)=', Math.round(totalMs), 'active(ms)=', Math.round(audioActiveDurationMs), 'trim(ms)=', Math.round(audioTrimMs));
      if (midiActiveDurationMs > 0) {
        const raw = audioActiveDurationMs / midiActiveDurationMs;
        console.log('[Diag:BABY] raw stretch audio/midi =', raw.toFixed(6));
      }
    }
  } catch (e) {
    if (generation !== trackLoadGeneration || musicPageDisposed) return;
    console.error('Audio load failed', e); audioError = true; updatePlayButton();
  }
}
async function loadTrackAudio(candidates, generation = trackLoadGeneration, trackKey = currentTrackKey) {
  if (!Array.isArray(candidates) || candidates.length === 0) { audioError = true; updatePlayButton(); return; }
  console.log('[loadTrackAudio] candidates=', candidates);
  for (let i = 0; i < candidates.length; i++) {
    if (generation !== trackLoadGeneration || musicPageDisposed) return;
    const url = candidates[i];
    const resolved = assetUrl(url);
    audioReady = false; audioError = false;
    try {
      await loadAudio(resolved, generation, trackKey);
      if (generation !== trackLoadGeneration || musicPageDisposed) return;
      if (audioReady) {
        console.log('[Track:' + currentTrackKey + '] Using audio source:', resolved);
        return;
      }
    } catch (e) {
      console.warn('[loadTrackAudio] candidate failed', resolved, e);
    }
  }
  if (generation !== trackLoadGeneration || musicPageDisposed) return;
  audioError = true; audioReady = false; console.error('[Track:' + currentTrackKey + '] All audio candidates failed'); updatePlayButton();
}
function startAudio(delayMs = 0, scheduledTime = null) {
  if (!audioReady || audioPlaying) return;
  ensureAudioContextRunning();
  // Ensure no overlapping sources
  disposeAudioSource('startAudio cleanup');
  audioSource = audioCtx.createBufferSource();
  const source = audioSource;
  audioSource.buffer = audioBuffer;
  audioSource.playbackRate.setValueAtTime(currentPlaybackRate, audioCtx.currentTime);
  ensureAudio();
  ensureAudioMeterChain();
  recordedTrackVolumeRoute.connectSource(audioSource, audioCtx, audioMeterMix || audioCtx.destination, getStoredAudioSettings());
  const when = Math.max(audioCtx.currentTime, scheduledTime ?? (audioCtx.currentTime + Math.max(0, delayMs) / 1000));
  const offset = Math.min(Math.max(0, audioBuffer.duration - 1 / audioBuffer.sampleRate), Math.max(0, (audioTrimMs / 1000) + savedAudioPosSec));
  audioSource.onended = () => {
    if (audioSource !== source) return;
    if (ignoreAudioEndedOnce) {
      ignoreAudioEndedOnce = false;
      return;
    }
    audioPlaying = false;
    playingMIDI = false;
    playbackPaused = false;
    savedAudioPosSec = 0;
    const returnFromTrackPlayer = trackVideo.active;
    stopAllNotesAndPedal();
    setBackboardViewMode('record-mode');
    updatePlayButton();
    stopTrackVideoPlayback();
    if (returnFromTrackPlayer) {
      musicWelcome = true;
      trackTitleController?.setContext({ isWelcome: true });
      renderTopPadGrid();
    }
  };
  audioSource.start(when, offset);
  audioStartCtxTime = when;
  audioPlaying = true;
}
function detectTrailingSilence(buffer) {
  try {
    const ch = buffer.getChannelData(0);
    const len = ch.length;
    let idx = len;
    while (idx > 0) {
      const start = Math.max(0, idx - TRIM_WINDOW_SAMPLES);
      let sumSq = 0; const count = idx - start;
      for (let i = start; i < idx; i++) { const v = ch[i]; sumSq += v * v; }
      const rms = Math.sqrt(sumSq / Math.max(1, count));
      if (rms > TRIM_THRESHOLD) break;
      idx = start;
      const elapsedMs = ((len - idx) / buffer.sampleRate) * 1000;
      if (elapsedMs > MAX_TRIM_MS) break;
    }
    const ms = Math.min(MAX_TRIM_MS, ((len - idx) / buffer.sampleRate) * 1000);
    return ms;
  } catch (e) { console.warn('detectTrailingSilence failed', e); return 0; }
}
async function selectTrack(key, { welcome = false, autoplay = !welcome } = {}) {
  if (!TRACKS[key]) { console.warn('Unknown track', key); return; }
  ++trackLoadGeneration;
  const generation = trackLoadGeneration;
  pendingTrackAutoplay = autoplay ? generation : null;
  if (autoplay) ensureAudioContextRunning();
  ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  currentTrackKey = key;
  loadedTrackAudioUrl = '';
  musicWelcome = welcome;
  musicTrackSelectionPending = !welcome;
  if (typeof trackTitleController !== 'undefined' && trackTitleController) {
    trackTitleController.setContext({ selectedKey: welcome ? null : MUSIC_TRACK_NAMES[key], isWelcome: welcome });
  }
  console.log('[selectTrack]', key, TRACKS[key]);
  // A track selection is authoritative: it replaces the standalone Sunil
  // performance before any first frame can be displayed.
  if (topPadVideo.mode !== 'idle') stopTopPadVideoPlayback();
  // Stop current playback and reset state
  disposeAudioSource('selectTrack cleanup');
  audioPlaying = false; playingMIDI = false;
  playbackPaused = false;
  suppressedNoteOffEvents.clear();
  savedAudioPosSec = 0; midiIndex = 0; midiLoaded = false; audioReady = false; midiError = false; audioError = false;
  audioBuffer = null; audioOnsetMs = 0; audioTrimMs = 0; audioActiveDurationMs = 0;
  midiEvents = []; midiFirstNoteMs = 0; midiActiveDurationMs = 0; midiStretch = 1.0; sentinelFilteredCount = 0;
  markMidiNoteSpansDirty();
  stopAllNotesAndPedal();
  updatePlayButton();
  stopTrackVideoPlayback();
  // Load assets for track
  const t = TRACKS[key];
  const ready = Promise.all([
    loadTrackAudio(t.audioCandidates || [t.audio], generation, key),
    loadMIDI(t.midi, generation, key)
  ]);
  if (!musicWelcome) {
    startTrackVideoPlayback(key);
    if (autoplay) setMusicPlaybackKeyboardFocus(true);
    else trackVideo.keyboardFocused = true; // Space plays, without taking focus while the page opens
  }
  updateTrackButtons();
  renderTopPadGrid();
  await ready;
  const canAutoplay = pendingTrackAutoplay === generation && generation === trackLoadGeneration && currentTrackKey === key
    && !musicWelcome && !musicPageDisposed && !musicPageSuspended && topPadVideo.mode === 'idle';
  if (!canAutoplay) {
    if (generation === trackLoadGeneration && currentTrackKey === key) {
      musicTrackSelectionPending = false;
      renderTopPadGrid();
    }
    return;
  }
  pendingTrackAutoplay = null;
  if (audioReady && midiLoaded && !audioError && !midiError) {
    startMIDIPlayback();
    musicTrackSelectionPending = false;
    updatePlayButton();
    renderTopPadGrid();
  } else {
    musicTrackSelectionPending = false;
    renderTopPadGrid();
  }
}
function updateTrackButtons() {
  const all = [
    document.getElementById('trackBaby'),
    document.getElementById('trackSnowThanks'),
    document.getElementById('trackRaisins'),
    document.getElementById('trackForests')
  ];
  all.forEach(btn => {
    if (!btn) return;
    const isActive = btn.dataset.track === currentTrackKey;
    btn.style.background = isActive ? 'rgba(90,200,160,0.6)' : 'rgba(255,255,255,0.15)';
    btn.style.color = '#fff';
    btn.style.border = isActive ? '1px solid #6ff' : '1px solid #444';
  });
}
// ---- Player controls logic ----
function updatePlayButton() {
  const btn = document.getElementById('playPerformance');
  if (!btn) {
    if (topPadCanvas) renderTopPadGrid();
    return;
  }
  if (audioError || midiError) {
    btn.textContent = 'Load Error';
    btn.disabled = true; return;
  }
  btn.textContent = (audioPlaying || playingMIDI) ? 'Pause' : 'Play';
  btn.disabled = !midiLoaded || !audioReady;
  if (topPadCanvas) {
    renderTopPadGrid();
  }
}
function togglePlayPause() {
  pendingTrackAutoplay = null;
  ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  try { ensureAudio(); } catch { }
  if (!audioCtx || !audioReady || !midiLoaded) { return; }
  if (audioPlaying) {
    // Pause: capture position, stop source, freeze MIDI index and clock origin
    const now = audioCtx.currentTime;
    const playedSec = (now - audioStartCtxTime) * currentPlaybackRate;
    savedAudioPosSec += Math.max(0, playedSec);
    playbackPaused = true;
    pausedMidiElapsedMs = getMidiElapsedMsForAudioPos(savedAudioPosSec);
    pausedTransportSec = pausedMidiElapsedMs / 1000;
    rebuildFallingNotesAtElapsed(getVisualNowSec());
    ignoreAudioEndedOnce = true;
    flushUpcomingNoteOffs(150);
    disposeAudioSource('togglePlayPause cleanup');
    audioPlaying = false; playingMIDI = false; // will resume from savedAudioPosSec
    pauseTrackVideoPlayback();
    updatePlayButton();
    renderTopPadGrid();
  } else {
    // If starting fresh (no saved position), use full alignment path
    if (savedAudioPosSec === 0) {
      playbackPaused = false;
      startMIDIPlayback();
      updatePlayButton();
    } else {
      // Resume the audio and MIDI clocks together. The muted video follows
      // on subsequent frames, even if it is still buffering or unavailable.
      ensureAudioContextRunning();
      resumeSavedTrackPlayback();
    }
  }
}

function applyMidiNoteOffForPause(ev, elapsedMs) {
  const side = getInstrumentSideForNote(ev.note);
  if (!isNotePlayable(ev.note, side)) return false;
  const state = keyAnimState.get(ev.note);
  if (!state) return false;
  const mesh = state.mesh;
  if (ev.part) {
    applyTrackGlow(ev.note, mesh, ev.part, false);
  } else {
    applyKeyGlow(mesh, ev.note, false);
  }
  const deln = Number(ev.note);
  if (!getTrackGlowLevel(deln) && !(keyActiveCount.get(deln) > 0)) {
    state.phase = 'release'; state.startMs = elapsedMs; state.fromAngle = mesh.rotation.x; state.targetAngle = 0;
    activeNotes.delete(deln);
    activeNoteSet.delete(deln);
  }
  return true;
}

function flushUpcomingNoteOffs(windowMs) {
  if (!midiEvents || midiIndex >= midiEvents.length) return;
  const elapsedMs = pausedMidiElapsedMs || 0;
  const limitMs = elapsedMs + Math.max(0, windowMs || 0);
  for (let i = midiIndex; i < midiEvents.length; i++) {
    const ev = midiEvents[i];
    const adjTime = midiFirstNoteMs + (ev.timeMs - midiFirstNoteMs) * (midiStretch / Math.max(1e-6, currentPlaybackRate));
    if (adjTime > limitMs) break;
    if (ev.type !== 'off') continue;
    const noteNum = Number(ev.note);
    if (!activeNoteSet.has(noteNum)) continue;
    if (applyMidiNoteOffForPause(ev, elapsedMs)) {
      suppressedNoteOffEvents.add(i);
    }
  }
}
function stopPlayback() {
  pendingTrackAutoplay = null;
  ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  disposeAudioSource('stopPlayback cleanup');
  audioPlaying = false; playingMIDI = false;
  playbackPaused = false;
  suppressedNoteOffEvents.clear();
  savedAudioPosSec = 0;
  midiIndex = 0;
  stopAllNotesAndPedal();
  setBackboardViewMode('record-mode');
  updatePlayButton();
  renderTopPadGrid();
  stopTrackVideoPlayback();
}
function restartFromBeginning() {
  ++trackSeekGeneration;
  cancelPendingTrackSeek?.();
  if (!audioCtx || !audioReady || !midiLoaded) return;
  // Stop any current playback
  disposeAudioSource('restartFromBeginning cleanup');
  audioPlaying = false; playingMIDI = false;
  playbackPaused = false;
  suppressedNoteOffEvents.clear();
  savedAudioPosSec = 0;
  midiIndex = 0;
  stopAllNotesAndPedal();
  // Schedule fresh start with current offset and rate
  startMIDIPlayback();
  updatePlayButton();
  renderTopPadGrid();
  stopTrackVideoPlayback();
}
function setPlaybackRate(rate) {
  if (!isFinite(rate) || rate <= 0) return;
  if (topPadVideo.mode === 'playing' && !trackVideo.active) {
    currentPlaybackRate = rate;
    for (const media of [topPadVideo.hqVideo, topPadVideo.audio]) {
      if (media) media.playbackRate = rate;
    }
    applyStoredPitchModeToMusicVideoSurfaces();
    renderTopPadGrid();
    return;
  }
  const wasPlaying = !!audioPlaying;
  // If currently playing, adjust timing/rate without stopping playback
  if (audioCtx && wasPlaying) {
    const posSec = getPlaybackPositionSec();
    ignoreAudioEndedOnce = true;
    disposeAudioSource('playbackRate restart');
    audioPlaying = false;
    playingMIDI = false;
    savedAudioPosSec = posSec;
    currentPlaybackRate = rate;
    const now = audioCtx.currentTime;
    const lead = 0.05;
    const t0 = now + lead;
    const midiElapsedMs = getMidiElapsedMsForAudioPos(savedAudioPosSec);
    midiStartCtxTime = t0 - (midiElapsedMs / 1000);
    transportStartAudioTime = midiStartCtxTime;
    buildPendingNotes();
    midiIndex = rebuildNoteStateAtElapsed(midiElapsedMs);
    const rateNowSec = (midiElapsedMs / 1000) - ((midiFirstNoteMs || 0) / 1000);
    rebuildFallingNotesAtElapsed(rateNowSec);
    startAudio((t0 - now) * 1000, t0);
    audioStartCtxTime = t0;
    playingMIDI = true;
    // The rebuilt cursor already excludes historical events. Dropping the next
    // 200 ms loses note-offs and pedal releases, leaving their glow latched.
    suppressedNoteOffEvents.clear();
    suppressNoteEventsUntilMs = 0;
    if (trackVideo.active) {
      syncTrackVideoToPlayback(true, false);
    }
    renderTopPadGrid();
    return;
  }
  currentPlaybackRate = rate;
  if (playbackPaused) applyTrackMidiSync();
  // Resume only if we were playing
  if (audioCtx && audioReady && midiLoaded && wasPlaying) {
    togglePlayPause(); // resumes from saved position at new rate
  }
  if (trackVideo.active) {
    syncTrackVideoToPlayback(audioPlaying || playingMIDI);
  }
  renderTopPadGrid();
}
function resetKeys() {
  // Zero out all key rotations and clear animation state
  keyAnimState.forEach(st => {
    if (st.mesh) { st.mesh.rotation.x = 0; }
    st.phase = 'idle';
    st.startMs = 0;
    st.fromAngle = 0;
    st.targetAngle = 0;
  });
  pressState.forEach((_, mesh) => { if (mesh) pressState.set(mesh, 0); });
}
function stopAllAnimActions() {
  const all = [...animActionsA, ...animActionsB];
  all.forEach(action => {
    if (!action) return;
    safeRun(() => action.stop(), 'anim action stop');
    safeRun(() => action.reset(), 'anim action reset');
  });
}
function playAnimRange(which) {
  if (!animationMixer) return;
  stopAllAnimActions();
  const list = which === 'A' ? animActionsA : animActionsB;
  list.forEach(action => {
    action.reset();
    action.setLoop(THREE.LoopOnce, 0);
    action.clampWhenFinished = true;
    action.play();
  });
}
// ---- Key picking & basic synth note playback ----
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
// pointer tracking to distinguish click vs drag for playing notes
let pointerDownInfo = null; // { startX, startY, moved, midiNum, mesh, played, playedAt, glowApplied, lastMidi, lastSwitchAt }
let pendingPlayTimer = null;

const USER_HOLD_DURATION_SEC = 60; // allow long holds; noteOff will stop immediately
function midiNameToNumber(name) { const m = name.match(/^(\d{3})_/); return m ? parseInt(m[1], 10) : null; }
// Simple polyphonic piano-like synth with sustain support
const activeVoices = new Map(); // midiNum -> {osc, gain, startTime, stopping, releasedPending}
const noteTriggerCount = new Map(); // midi -> trigger count
function bumpTrigger(midi) {
  noteTriggerCount.set(midi, (noteTriggerCount.get(midi) || 0) + 1);
}
function buildInstrumentFilterChain(config, inputNode) {
  if (!config || !config.eq || !Array.isArray(config.eq) || !inputNode) return { output: inputNode, nodes: [] };
  let last = inputNode;
  const nodes = [];
  config.eq.forEach(stage => {
    if (!stage || !stage.type) return;
    const filter = audioCtx.createBiquadFilter();
    filter.type = stage.type;
    if (Number.isFinite(stage.freq)) filter.frequency.value = stage.freq;
    if (Number.isFinite(stage.gain)) filter.gain.value = stage.gain;
    if (Number.isFinite(stage.q)) filter.Q.value = stage.q;
    last.connect(filter);
    last = filter;
    nodes.push(filter);
  });
  return { output: last, nodes };
}

function getHeldEntries(midiNum) {
  const entry = heldNotes.get(midiNum);
  if (!entry) return [];
  return Array.isArray(entry) ? entry.slice() : [entry];
}
function setHeldEntries(midiNum, entries) {
  if (entries && entries.length) {
    heldNotes.set(midiNum, entries);
  } else {
    heldNotes.delete(midiNum);
  }
}
function releaseHeldEntry(entry) {
  if (!entry || entry.releasing) return;
  entry.releasing = true;
  const now = (audioCtx && audioCtx.currentTime) ? audioCtx.currentTime : 0;
  const releaseTime = (entry && typeof entry.releaseTime === 'number') ? entry.releaseTime : NOTE_RELEASE;
  retainMusicAudioTail(now + releaseTime + 0.03);
  if (entry.loopState && typeof entry.loopState.stop === 'function') {
    try { entry.loopState.stop(now, releaseTime); } catch { /* ignore */ }
  }
  if (entry.retriggerTimer) {
    try { clearTimeout(entry.retriggerTimer); } catch { /* ignore */ }
    entry.retriggerTimer = null;
  }
  try {
    if (entry.gain) {
      entry.gain.gain.cancelScheduledValues(now);
      const currentGain = entry.gain.gain.value || 1.0;
      entry.gain.gain.setValueAtTime(currentGain, now);
      entry.gain.gain.linearRampToValueAtTime(0.0, now + releaseTime);
    }
  } catch { /* ignore */ }
  if (entry.src && entry.src.stop) {
    try { entry.src.stop(now + releaseTime + 0.03); } catch { /* ignore */ }
  }
}

function startPadLoopPlayback(buffer, gainNode, startAt, settings) {
  if (!audioCtx || !buffer || !gainNode) return null;
  const opts = settings || PAD_LOOP_SETTINGS;
  const loopStart = Math.max(0, buffer.duration * opts.startRatio);
  const loopEnd = Math.max(loopStart, buffer.duration * opts.endRatio);
  const loopDur = loopEnd - loopStart;
  if (!Number.isFinite(loopDur) || loopDur < opts.minLoopDur) return null;
  const fade = Math.min(opts.crossfade, loopDur * 0.45);
  const state = { active: true, timer: null, sources: [] };
  const scheduleSegment = (timeSec) => {
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const segGain = audioCtx.createGain();
    segGain.gain.setValueAtTime(0.0001, timeSec);
    segGain.gain.linearRampToValueAtTime(1.0, timeSec + fade);
    segGain.gain.setValueAtTime(1.0, timeSec + loopDur - fade);
    segGain.gain.linearRampToValueAtTime(0.0001, timeSec + loopDur);
    src.connect(segGain);
    segGain.connect(gainNode);
    src.start(timeSec, loopStart, loopDur);
    src.stop(timeSec + loopDur + 0.05);
    state.sources.push({ src, gain: segGain });
  };
  const initSrc = audioCtx.createBufferSource();
  initSrc.buffer = buffer;
  const initGain = audioCtx.createGain();
  initGain.gain.setValueAtTime(1.0, startAt);
  initGain.gain.setValueAtTime(1.0, startAt + loopEnd - fade);
  initGain.gain.linearRampToValueAtTime(0.0001, startAt + loopEnd);
  initSrc.connect(initGain);
  initGain.connect(gainNode);
  initSrc.start(startAt);
  initSrc.stop(startAt + loopEnd + 0.05);
  state.sources.push({ src: initSrc, gain: initGain });

  let nextStart = startAt + loopEnd - fade;
  const scheduleAhead = () => {
    if (!state.active) return;
    const now = audioCtx.currentTime;
    const ahead = now + Math.max(0.2, opts.scheduleAhead);
    while (nextStart < ahead) {
      scheduleSegment(nextStart);
      nextStart += Math.max(0.05, loopDur - fade);
    }
    state.timer = setTimeout(scheduleAhead, opts.scheduleIntervalMs);
  };
  scheduleAhead();
  state.stop = (stopAt, releaseTime) => {
    state.active = false;
    if (state.timer) clearTimeout(state.timer);
    const stopTime = (typeof stopAt === 'number') ? stopAt : audioCtx.currentTime;
    const rel = (typeof releaseTime === 'number') ? releaseTime : NOTE_RELEASE;
    state.sources.forEach((item) => {
      if (item && item.gain) {
        try {
          item.gain.gain.cancelScheduledValues(stopTime);
          const cur = item.gain.gain.value || 1.0;
          item.gain.gain.setValueAtTime(cur, stopTime);
          item.gain.gain.linearRampToValueAtTime(0.0001, stopTime + rel);
        } catch { /* ignore */ }
      }
      if (item && item.src && item.src.stop) {
        try { item.src.stop(stopTime + rel + 0.08); } catch { /* ignore */ }
      }
    });
  };
  return state;
}

function startPadRetriggerPlayback(buffer, gainNode, startAt, settings) {
  if (!audioCtx || !buffer || !gainNode) return null;
  const opts = settings || PAD_LOOP_SETTINGS;
  const interval = Math.max(0.4, opts.retriggerInterval);
  const fade = Math.min(opts.retriggerFade, interval * 0.45);
  const state = { active: true, timer: null, sources: [] };
  const scheduleOnce = (timeSec) => {
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const segGain = audioCtx.createGain();
    segGain.gain.setValueAtTime(0.0001, timeSec);
    segGain.gain.linearRampToValueAtTime(1.0, timeSec + fade);
    segGain.gain.linearRampToValueAtTime(0.0001, timeSec + interval);
    src.connect(segGain);
    segGain.connect(gainNode);
    src.start(timeSec);
    src.stop(timeSec + interval + 0.05);
    state.sources.push({ src, gain: segGain });
  };
  const scheduleLoop = () => {
    if (!state.active) return;
    const now = audioCtx.currentTime;
    scheduleOnce(Math.max(startAt, now));
    state.timer = setTimeout(scheduleLoop, interval * 1000);
  };
  scheduleLoop();
  state.stop = (stopAt, releaseTime) => {
    state.active = false;
    if (state.timer) clearTimeout(state.timer);
    const stopTime = (typeof stopAt === 'number') ? stopAt : audioCtx.currentTime;
    const rel = (typeof releaseTime === 'number') ? releaseTime : NOTE_RELEASE;
    state.sources.forEach((item) => {
      if (item && item.gain) {
        try {
          item.gain.gain.cancelScheduledValues(stopTime);
          const cur = item.gain.gain.value || 1.0;
          item.gain.gain.setValueAtTime(cur, stopTime);
          item.gain.gain.linearRampToValueAtTime(0.0001, stopTime + rel);
        } catch { /* ignore */ }
      }
      if (item && item.src && item.src.stop) {
        try { item.src.stop(stopTime + rel + 0.05); } catch { /* ignore */ }
      }
    });
  };
  return state;
}

function startPadRetriggerInstrument(playFn, midi, gainNode, startAt, settings) {
  if (!audioCtx || !gainNode || typeof playFn !== 'function') return null;
  const opts = settings || PAD_LOOP_SETTINGS;
  const interval = Math.max(0.4, opts.retriggerInterval);
  const fade = Math.min(opts.retriggerFade, interval * 0.45);
  const state = { active: true, timer: null, sources: [] };
  const scheduleOnce = (timeSec) => {
    const segGain = audioCtx.createGain();
    segGain.gain.setValueAtTime(0.0001, timeSec);
    segGain.gain.linearRampToValueAtTime(1.0, timeSec + fade);
    segGain.gain.linearRampToValueAtTime(0.0001, timeSec + interval);
    segGain.connect(gainNode);
    const node = playFn(midi, timeSec, { gain: 1, gainNode: segGain, duration: interval });
    state.sources.push({ src: node, gain: segGain });
  };
  const scheduleLoop = () => {
    if (!state.active) return;
    const now = audioCtx.currentTime;
    scheduleOnce(Math.max(startAt, now));
    state.timer = setTimeout(scheduleLoop, interval * 1000);
  };
  scheduleLoop();
  state.stop = (stopAt, releaseTime) => {
    state.active = false;
    if (state.timer) clearTimeout(state.timer);
    const stopTime = (typeof stopAt === 'number') ? stopAt : audioCtx.currentTime;
    const rel = (typeof releaseTime === 'number') ? releaseTime : NOTE_RELEASE;
    state.sources.forEach((item) => {
      if (item && item.gain) {
        try {
          item.gain.gain.cancelScheduledValues(stopTime);
          const cur = item.gain.gain.value || 1.0;
          item.gain.gain.setValueAtTime(cur, stopTime);
          item.gain.gain.linearRampToValueAtTime(0.0001, stopTime + rel);
        } catch { /* ignore */ }
      }
      if (item && item.src && item.src.stop) {
        try { item.src.stop(stopTime + rel + 0.05); } catch { /* ignore */ }
      }
    });
  };
  return state;
}

function playHeldSample(midiNum, playMidi, envelope, config) {
  if (!instrumentPlayer) return null;
  ensureAudio();
  const now = audioCtx.currentTime;
  if (!isSustainDown() && heldNotes.has(midiNum)) {
    releaseHeldSample(midiNum);
  }
  const targetMidi = Number.isFinite(Number(playMidi)) ? Number(playMidi) : Number(midiNum);
  const env = envelope || {};
  const attack = (typeof env.attack === 'number') ? env.attack : NOTE_ATTACK;
  const decay = (typeof env.decay === 'number') ? env.decay : NOTE_DECAY;
  const sustain = (typeof env.sustain === 'number') ? env.sustain : NOTE_SUSTAIN;
  const release = (typeof env.release === 'number') ? env.release : NOTE_RELEASE;
  const baseGain = (config && typeof config.gainScale === 'number') ? config.gainScale : 1.0;
  const autoGain = getInstrumentAutoGain(config);
  const gainScale = baseGain * autoGain;
  const isPad = config && String(config.tab || '').toLowerCase() === 'pads';
  const gainNode = audioCtx.createGain();
  gainNode.gain.setValueAtTime(0.0001, now);
  const sustainLevel = Math.max(0.05, Math.min(1, sustain));
  gainNode.gain.linearRampToValueAtTime(1.0 * gainScale, now + attack);
  gainNode.gain.linearRampToValueAtTime(sustainLevel * gainScale, now + attack + decay);
  const chain = buildInstrumentFilterChain(config, gainNode);
  chain.output.connect(getInstrumentCategoryGain(config));
  let loopState = null;
  let node = null;
  if (isPad && instrumentPlayer && instrumentPlayer._isLocal && typeof instrumentPlayer.getBufferForMidi === 'function') {
    const buffer = instrumentPlayer.getBufferForMidi(targetMidi);
    if (buffer) {
      loopState = startPadLoopPlayback(buffer, gainNode, now, PAD_LOOP_SETTINGS)
        || startPadRetriggerPlayback(buffer, gainNode, now, PAD_LOOP_SETTINGS);
    } else if (typeof instrumentPlayer.loadBufferForMidi === 'function') {
      instrumentPlayer.loadBufferForMidi(targetMidi);
    }
  }
  if (!loopState && isPad) {
    loopState = startPadRetriggerInstrument(
      instrumentPlayer.play.bind(instrumentPlayer),
      targetMidi,
      gainNode,
      now,
      PAD_LOOP_SETTINGS
    );
  }
  if (!loopState) {
    node = instrumentPlayer.play(targetMidi, now, { gain: 1, gainNode, duration: NOTE_MAX_DUR });
  }
  const entry = { src: node, gain: gainNode, loopState, startedAt: now, releasedPending: false, releasing: false, releaseTime: release };
  const entries = getHeldEntries(midiNum);
  entries.push(entry);
  setHeldEntries(midiNum, entries);
  return entry;
}
function releaseHeldSample(midiNum, options) {
  const opts = options || {};
  const entries = getHeldEntries(midiNum);
  if (!entries.length) return;
  if (opts.latest) {
    const entry = entries.pop();
    releaseHeldEntry(entry);
    setHeldEntries(midiNum, entries);
    return;
  }
  entries.forEach((entry) => releaseHeldEntry(entry));
  setHeldEntries(midiNum, []);
}
function markHeldReleasePending(midiNum) {
  const entries = getHeldEntries(midiNum);
  if (!entries.length) return;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (!entries[i].releasedPending) {
      entries[i].releasedPending = true;
      break;
    }
  }
  setHeldEntries(midiNum, entries);
}
function onGlobalPointerMove(e) {
  // Safety: if we think pointer is down but no buttons are pressed (lost release), treat as pointer up
  if (pointerDownInfo && typeof e.buttons === 'number' && e.buttons === 0) {
    const pid = pointerDownInfo.pointerId;
    onGlobalPointerUp();
    try { if (pid !== undefined && pid !== null) canvas.releasePointerCapture(pid); } catch { }
    return;
  }
  if (topPadSyncDragging || topPadVolumeDragging) {
    if (topPadMesh && topPadCanvas && topPadUiRects) {
      const uv = raycastTopPadForUv(e.clientX, e.clientY);
      if (uv) {
        let u = (uv.x * topPadUvRemap.repeatU) + topPadUvRemap.offsetU;
        let v = (uv.y * topPadUvRemap.repeatV) + topPadUvRemap.offsetV;
        if (topPadUvRemap.swap) { const tmp = u; u = v; v = tmp; }
        if (topPadUvRemap.mirrorU) u = 1 - u;
        if (topPadUvRemap.mirrorV) v = 1 - v;
        const px = Math.max(0, Math.min(1, u)) * topPadCanvas.width;
        if (topPadSyncDragging) setTopPadSyncOffsetFromPx(px, topPadUiRects.syncSlider);
        if (topPadVolumeDragging) setTopPadSiteVolumeFromPx(px, topPadUiRects.volumeSlider);
      }
    }
    e.preventDefault();
    return;
  }
  if (qwertyDividerDragging) {
    const uv = raycastBackboardForUv(e.clientX, e.clientY);
    const pt = uv ? uvToCanvasPx(uv) : null;
    if (pt) {
      setDividerFromCanvasX(pt.px - (qwertyDividerDragOffsetPx || 0));
      requestBackboardRedraw();
    }
    e.preventDefault();
    return;
  }
  if (qwertyGroupDragging) {
    const uv = raycastBackboardForUv(e.clientX, e.clientY);
    const pt = uv ? uvToCanvasPx(uv) : null;
    if (pt) {
      const edgeX = pt.px - (qwertyGroupDragOffsetPx || 0);
      setGroupByEdgeX(qwertyGroupDragging, edgeX);
      requestBackboardRedraw();
    }
    e.preventDefault();
    return;
  }
  if (!pointerDownInfo) return;
  const dx = e.clientX - pointerDownInfo.startX;
  const dy = e.clientY - pointerDownInfo.startY;
  const dist2 = dx * dx + dy * dy;
  if (!pointerDownInfo.moved && dist2 > (8 * 8)) {
    pointerDownInfo.moved = true;
    if (pendingPlayTimer) { clearTimeout(pendingPlayTimer); pendingPlayTimer = null; }
    // do not re-enable rotate here if the pointer started on a key; rotation remains disabled until release
  }
  // Glissando: when pointer moved while down on a key, play notes encountered under pointer
  if (pointerDownInfo && pointerDownInfo.moved) {
    if (pointerDownInfo.played && pointerDownInfo.lastMidi == null && !pointerDownInfo.offKey) {
      pointerDownInfo.lastMidi = pointerDownInfo.midiNum;
    }
    // Only allow glissando playback while the primary button is held.
    if (typeof e.buttons === 'number' && ((e.buttons & 1) === 0)) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, cam);
    const intersects = root ? raycaster.intersectObject(root, true) : [];
    if (intersects.length) {
      const hit = intersects[0].object;
      const res = findKeyFromObject(hit);
      if (res) {
        const prev = pointerDownInfo.lastMidi;
        const now = performance.now();
        if (res.midiNum !== prev) {
          const lastSwitchAt = pointerDownInfo.lastSwitchAt || 0;
          if (now - lastSwitchAt < 40) {
            return;
          }
          pointerDownInfo.lastSwitchAt = now;
          if (!pointerDownInfo.played && pointerDownInfo.glowApplied && pointerDownInfo.midiNum !== res.midiNum) {
            try { applyKeyGlow(pointerDownInfo.mesh, pointerDownInfo.midiNum, false); } catch { }
            try { resetKeyVisuals(pointerDownInfo.midiNum); } catch { }
            try { clearNoteActive(pointerDownInfo.midiNum); } catch { }
            pointerDownInfo.glowApplied = false;
          }
          if (prev != null) {
            try { NoteEngine.noteOff(prev); } catch { }
          }
          pointerDownInfo.lastMidi = res.midiNum;
          pointerDownInfo.offKey = false;
          const playable = isNotePlayable(res.midiNum, getInstrumentSideForNote(res.midiNum));
          if (playable) {
            NoteEngine.noteOn(res.midiNum, res.mesh);
            applyKeyGlow(res.mesh, res.midiNum, true);
            pointerDownInfo.played = true;
          }
        }
      } else {
        const currentMidi = (pointerDownInfo.lastMidi != null) ? pointerDownInfo.lastMidi
          : (pointerDownInfo.played ? pointerDownInfo.midiNum : null);
        if (currentMidi != null) {
          try { NoteEngine.noteOff(currentMidi); } catch { }
        } else if (pointerDownInfo.glowApplied) {
          try { applyKeyGlow(pointerDownInfo.mesh, pointerDownInfo.midiNum, false); } catch { }
          try { resetKeyVisuals(pointerDownInfo.midiNum); } catch { }
          try { clearNoteActive(pointerDownInfo.midiNum); } catch { }
        }
        pointerDownInfo.lastMidi = null;
        pointerDownInfo.offKey = true;
      }
    } else {
      const currentMidi = (pointerDownInfo.lastMidi != null) ? pointerDownInfo.lastMidi
        : (pointerDownInfo.played ? pointerDownInfo.midiNum : null);
      if (currentMidi != null) {
        try { NoteEngine.noteOff(currentMidi); } catch { }
      } else if (pointerDownInfo.glowApplied) {
        try { applyKeyGlow(pointerDownInfo.mesh, pointerDownInfo.midiNum, false); } catch { }
        try { resetKeyVisuals(pointerDownInfo.midiNum); } catch { }
        try { clearNoteActive(pointerDownInfo.midiNum); } catch { }
      }
      pointerDownInfo.lastMidi = null;
      pointerDownInfo.offKey = true;
    }
  }
}

function ensureAudioContextRunning() {
  ensureAudioContext();
  if (!audioCtx) return;
  // A note can arrive while a previously queued suspension is still settling.
  audioCtx.resume().catch(error => console.warn('audioCtx resume', error));
  scheduleMusicAudioIdle();
}

function midiToFrequency(midiNum) {
  return 440 * Math.pow(2, (midiNum - 69) / 12);
}

function playDebugBeep(midiNum, playMidi) {
  if (!DEBUG_BEEP_FALLBACK) return;
  ensureAudio();
  const now = audioCtx.currentTime;
  const targetMidi = Number.isFinite(Number(playMidi)) ? Number(playMidi) : Number(midiNum);
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.35, now + 0.01);
  gain.gain.linearRampToValueAtTime(0.0001, now + 0.18);
  const osc = audioCtx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(midiToFrequency(targetMidi), now);
  osc.connect(gain);
  gain.connect(getInstrumentCategoryGain(currentInstrumentConfig));
  osc.start(now);
  osc.stop(now + 0.22);
}

function startOscillatorVoice(midiNum, playMidi, envelope, config) {
  if (activeVoices.has(midiNum)) return activeVoices.get(midiNum);
  ensureAudio();
  const now = audioCtx.currentTime;
  const targetMidi = Number.isFinite(Number(playMidi)) ? Number(playMidi) : Number(midiNum);
  const env = envelope || {};
  const attack = (typeof env.attack === 'number') ? env.attack : NOTE_ATTACK;
  const decay = (typeof env.decay === 'number') ? env.decay : NOTE_DECAY;
  const sustain = (typeof env.sustain === 'number') ? env.sustain : NOTE_SUSTAIN;
  const release = (typeof env.release === 'number') ? env.release : NOTE_RELEASE;
  const baseGain = (config && typeof config.gainScale === 'number') ? config.gainScale : 1.0;
  const autoGain = getInstrumentAutoGain(config);
  const gainScale = baseGain * autoGain;
  const gainNode = audioCtx.createGain();
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.connect(getInstrumentCategoryGain(config));
  const osc = audioCtx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(midiToFrequency(targetMidi), now);
  osc.connect(gainNode);
  osc.start(now);
  const peakGain = 0.7 * gainScale;
  const sustainLevel = Math.max(0.05, Math.min(1, sustain));
  gainNode.gain.linearRampToValueAtTime(peakGain, now + attack);
  gainNode.gain.linearRampToValueAtTime(peakGain * sustainLevel, now + attack + decay);
  const entry = { osc, gain: gainNode, startTime: now, stopping: false, releasedPending: false, releaseTime: release };
  activeVoices.set(midiNum, entry);
  return entry;
}

function releaseOscillatorVoice(midiNum) {
  const entry = activeVoices.get(midiNum);
  if (!entry || entry.stopping) return;
  entry.stopping = true;
  const now = (audioCtx && audioCtx.currentTime) ? audioCtx.currentTime : 0;
  const releaseTime = (entry && typeof entry.releaseTime === 'number') ? entry.releaseTime : NOTE_RELEASE;
  retainMusicAudioTail(now + releaseTime + 0.02);
  try {
    entry.gain.gain.cancelScheduledValues(now);
    const currentGain = entry.gain.gain.value || 1.0;
    entry.gain.gain.setValueAtTime(currentGain, now);
    entry.gain.gain.exponentialRampToValueAtTime(0.0001, now + releaseTime);
  } catch { /* ignore */ }
  try { entry.osc.stop(now + releaseTime + 0.02); } catch { /* ignore */ }
  setTimeout(() => { activeVoices.delete(midiNum); }, Math.ceil((releaseTime + 0.05) * 1000));
}

function notifyInstrumentPicker(midiNum) {
  try {
    const status = document.querySelector('#instrumentPicker > div');
    if (status) status.textContent = 'Playing: ' + (currentInstrumentName || '') + ' ' + midiNum;
    setTimeout(() => { if (status) status.textContent = 'Loaded: ' + (currentInstrumentName || ''); }, 120);
  } catch { /* ignore */ }
}

function markNoteActive(midiNum) {
  const mn = Number(midiNum);
  if (Number.isNaN(mn)) return;
  activeNotes.set(mn, { velocity: 1, tOn: performance.now() });
  activeNoteSet.add(mn);
  try { requestBackboardRedraw(); } catch { }
}

function clearNoteActive(midiNum) {
  const mn = Number(midiNum);
  if (Number.isNaN(mn)) return;
  activeNotes.delete(mn);
  activeNoteSet.delete(mn);
  try { requestBackboardRedraw(); } catch { }
}

function resetKeyVisuals(midiNum) {
  const mesh = midiKeyMap.get(midiNum);
  try {
    keyActiveCount.set(midiNum, 0);
    updateKeyGlowMaterial(mesh, midiNum);
  } catch { /* ignore */ }
  try {
    const currentAngle = mesh ? mesh.rotation.x : 0;
    if (mesh) mesh.rotation.x = 0;
    const st = keyAnimState.get(midiNum);
    if (st) {
      st.phase = 'release';
      st.startMs = (audioCtx ? (audioCtx.currentTime - (midiStartCtxTime || 0)) * 1000 : 0);
      st.fromAngle = currentAngle;
      st.targetAngle = 0;
    }
  } catch { /* ignore */ }
}

const noteRoutingByInput = new Map(); // routeKey -> { inputMidi, playMidi, config, side }
const monoStateBySide = { left: null, right: null }; // side -> { inputMidi, routeKey, instrumentId }
function getNoteRouteKey(side, midi) {
  const keySide = side || 'global';
  return `${keySide}:${midi}`;
}
function getInstrumentConfigById(id) {
  id = normalizeFxInstrumentId(id);
  return (id && INSTRUMENT_CONFIG_BY_ID.has(id)) ? INSTRUMENT_CONFIG_BY_ID.get(id) : null;
}
function getInstrumentConfigForSide(side) {
  if (!side) return currentInstrumentConfig;
  const slot = instrumentPlayersBySide[side];
  if (slot && slot.config) return slot.config;
  const fallbackId = getSelectedInstrumentIdForSide(side);
  return getInstrumentConfigById(fallbackId);
}
function mapDrumMidiForInput(note, config) {
  const drumMin = config && config.drumNoteRange ? config.drumNoteRange.min : 35;
  const drumMax = config && config.drumNoteRange ? config.drumNoteRange.max : 81;
  const total = keymapEntriesSorted.length || keymapEntries.length || 0;
  if (!total || !Number.isFinite(note)) return Math.max(drumMin, Math.min(drumMax, note));
  const idx = getKeyIndexForMidi(note);
  const t = (typeof idx === 'number' && total > 1) ? (idx / (total - 1)) : 0;
  const mapped = Math.round(drumMin + t * (drumMax - drumMin));
  return Math.max(drumMin, Math.min(drumMax, mapped));
}
function resolveInstrumentNoteRoute(midi, config) {
  const note = Number(midi);
  if (Number.isNaN(note)) return null;
  if (config && config.isDrums) {
    const mapped = mapDrumMidiForInput(note, config);
    if (!Number.isFinite(mapped)) return null;
    return { playMidi: Number(mapped), clamped: true };
  }
  if (config && Number.isFinite(config.minNote) && Number.isFinite(config.maxNote)) {
    if (note < config.minNote || note > config.maxNote) return null;
  }
  if (!config || !Number.isFinite(config.minNote) || !Number.isFinite(config.maxNote)) {
    return { playMidi: note, clamped: false };
  }
  if (note < config.minNote || note > config.maxNote) {
    if (String(config.outOfRangeBehavior || '').toLowerCase() === 'ignore') return null;
    const clamped = Math.min(config.maxNote, Math.max(config.minNote, note));
    return { playMidi: clamped, clamped: clamped !== note };
  }
  const sampleLabel = (config && config.isFxKeyZone && config.keyZoneMap) ? (config.keyZoneMap[note] || null) : null;
  return { playMidi: note, clamped: false, sampleLabel };
}
function getEnvelopeForConfig(config) {
  const tab = config && config.tab ? String(config.tab).toLowerCase() : '';
  const attackScale = (tab === 'pads') ? 1.0 : NOTE_ATTACK_SCALE;
  const rawAttack = (config && typeof config.attack === 'number') ? config.attack : NOTE_ATTACK;
  const attack = Math.max(NOTE_ATTACK_MIN, rawAttack * attackScale);
  const decay = (config && typeof config.decay === 'number') ? config.decay : NOTE_DECAY;
  const sustain = (config && typeof config.sustain === 'number') ? config.sustain : NOTE_SUSTAIN;
  const release = (config && typeof config.release === 'number') ? config.release : NOTE_RELEASE;
  return { attack, decay, sustain, release };
}
function forceStopNote(inputMidi, side) {
  const routeKey = getNoteRouteKey(side, inputMidi);
  if (noteRoutingByInput.has(routeKey)) noteRoutingByInput.delete(routeKey);
  if (heldNotes.has(inputMidi)) releaseHeldSample(inputMidi);
  if (activeVoices.has(inputMidi)) releaseOscillatorVoice(inputMidi);
  try { resetKeyVisuals(inputMidi); } catch { }
  try { clearNoteActive(inputMidi); } catch { }
}
function resolveNoteEngineMode(config) {
  if (config && config.engine === 'osc') return 'osc';
  if (config && config.engine === 'sf2') return 'sf2';
  return 'sample';
}
function updateNoteEngineMode(config) {
  if (typeof NoteEngine === 'object' && NoteEngine) {
    NoteEngine.mode = resolveNoteEngineMode(config || currentInstrumentConfig);
  }
}

function playSf2NoteOn(inputMidi, playMidi, config) {
  if (!sf2SynthState.synth) return;
  const target = Number.isFinite(Number(playMidi)) ? Number(playMidi) : Number(inputMidi);
  const channel = config && config.sf2IsDrum ? 9 : 0;
  const velocity = 100;
  sf2NoteOn(sf2SynthState.synth, channel, target, velocity);
  const oneShotMs = config && Number.isFinite(config.oneShotMs) ? config.oneShotMs : null;
  if (oneShotMs && oneShotMs > 0) {
    const key = `${channel}:${target}`;
    if (sf2NoteOffTimers.has(key)) {
      clearTimeout(sf2NoteOffTimers.get(key));
    }
    const timer = setTimeout(() => {
      sf2NoteOffTimers.delete(key);
      sf2NoteOff(sf2SynthState.synth, channel, target);
    }, oneShotMs);
    sf2NoteOffTimers.set(key, timer);
  }
}

function stopSf2Note(midi, config) {
  if (!sf2SynthState.synth) return;
  if (config && config.sf2IsDrum) return;
  const target = Number.isFinite(Number(midi)) ? Number(midi) : null;
  if (target == null) return;
  const channel = config && config.sf2IsDrum ? 9 : 0;
  sf2NoteOff(sf2SynthState.synth, channel, target);
}

const NoteEngine = {
  mode: 'sample',
  noteOn(midiNum, mesh) {
    const midi = Number(midiNum);
    if (Number.isNaN(midi)) return;
    const side = getInstrumentSideForNote(midi);
    if (notifyUnavailableInstrument(side)) return;
    if (!isNotePlayable(midi, side)) return;
    const leftPlayer = instrumentPlayersBySide.left && instrumentPlayersBySide.left.player;
    const rightPlayer = instrumentPlayersBySide.right && instrumentPlayersBySide.right.player;
    const hasAnySidePlayer = !!(leftPlayer || rightPlayer);
    if (dualInstrumentMode && side && hasAnySidePlayer && (!instrumentPlayersBySide[side] || !instrumentPlayersBySide[side].player)) {
      return;
    }
    const config = getInstrumentConfigForSide(side);
    const route = resolveInstrumentNoteRoute(midi, config);
    const routeKey = getNoteRouteKey(side, midi);
    if (!route) return;
    const isStub = !!(config && config.stub);
    const hasBound = !!(side && instrumentPlayersBySide[side] && instrumentPlayersBySide[side].player) || !!instrumentPlayer;
    if (config && config.mono && side) {
      const prev = monoStateBySide[side];
      if (prev && prev.instrumentId === config.id && prev.routeKey !== routeKey) {
        try { forceStopNote(prev.inputMidi, side); } catch { }
      }
      monoStateBySide[side] = route ? { inputMidi: midi, routeKey, instrumentId: config.id } : null;
    }
    if (DEBUG_INSTRUMENTS && config) {
      console.log('[Instrument] selection', { side, label: config.label, stub: isStub, bound: hasBound });
    }
    if (route) {
      noteRoutingByInput.set(routeKey, { inputMidi: midi, playMidi: route.playMidi, config, side });
      if (route.clamped && DEBUG_INSTRUMENTS) {
        console.log('[Instrument] clamp', { side, label: config ? config.label : '', input: midi, output: route.playMidi });
      }
      if (DEBUG_INSTRUMENTS && config) {
        console.log('[Instrument] note-on', { side, label: config.label, input: midi, play: route.playMidi });
      }
      if (!instrumentPlayer && config && DEBUG_INSTRUMENTS) {
        const localOk = (config.localSoundfont && hasLocalGrandPianoMap());
        if (!localOk) {
          const expected = route.sampleLabel ? `${config.patch}:${route.sampleLabel}` : config.patch;
          console.warn('[Instrument] missing patch', { side, label: config.label, expected });
        }
      }
    } else if (DEBUG_INSTRUMENTS && config && config.isDrums) {
      console.log('[Instrument] drum map miss', { side, label: config.label, input: midi });
    } else if (DEBUG_INSTRUMENTS && config && String(config.outOfRangeBehavior).toLowerCase() === 'ignore') {
      console.log('[Instrument] ignore out-of-range', { side, label: config ? config.label : '', input: midi });
    }
    const envelope = getEnvelopeForConfig(config);
    const perform = () => {
      bumpTrigger(midi);
      ensureAudioContextRunning();
      ensureAudio();
      if (this.mode === 'sample') {
        if (route && instrumentPlayer) {
          playHeldSample(midi, route.playMidi, envelope, config);
        } else if (route) {
          const localOk = (config && config.localSoundfont && hasLocalGrandPianoMap());
          if (!localOk) {
            playDebugBeep(midi, route.playMidi);
          }
        }
        if (instrumentPlayer) { notifyInstrumentPicker(midi); }
      } else if (this.mode === 'sf2') {
        if (route) {
          playSf2NoteOn(midi, route.playMidi, config);
        }
      } else {
        if (route) startOscillatorVoice(midi, route.playMidi, envelope, config);
      }
      const targetMesh = mesh || midiKeyMap.get(midi);
      if (targetMesh) {
        const base = (isBlackKey(targetMesh) ? BLACK_MAX : WHITE_MAX) * KEY_PRESS_SIGN;
        targetMesh.rotation.x = base * 0.6;
      }
      markNoteActive(midi);
    };
    if (side && instrumentPlayersBySide[side] && instrumentPlayersBySide[side].player) {
      withInstrumentForSide(side, perform);
    } else {
      perform();
    }
  },
  noteOff(midiNum) {
    const midi = Number(midiNum);
    if (Number.isNaN(midi)) return;
    const side = getInstrumentSideForNote(midi);
    const routeKey = getNoteRouteKey(side, midi);
    let route = null;
    if (noteRoutingByInput.has(routeKey)) {
      route = noteRoutingByInput.get(routeKey);
      if (DEBUG_INSTRUMENTS && route && route.config) {
        console.log('[Instrument] note-off', { side, label: route.config.label, input: midi, play: route.playMidi });
      }
      noteRoutingByInput.delete(routeKey);
    }
    if (side && monoStateBySide[side] && monoStateBySide[side].routeKey === routeKey) {
      monoStateBySide[side] = null;
    }
    if (this.mode === 'sample') {
      const entries = getHeldEntries(midi);
      if (entries.length) {
        if (isSustainDown()) {
          markHeldReleasePending(midi);
        } else {
          releaseHeldSample(midi, { latest: true });
        }
      }
    } else if (this.mode === 'sf2') {
      const cfg = (route && route.config) ? route.config : getInstrumentConfigForSide(side);
      stopSf2Note(route ? route.playMidi : midi, cfg);
    } else {
      const entry = activeVoices.get(midi);
      if (entry) {
        if (isSustainDown()) {
          entry.releasedPending = true;
        } else {
          releaseOscillatorVoice(midi);
        }
      }
    }
    resetKeyVisuals(midi);
    clearNoteActive(midi);
  },
  panic() {
    heldNotes.forEach((_, midi) => { releaseHeldSample(midi); });
    heldNotes.clear();
    const oscKeys = Array.from(activeVoices.keys());
    oscKeys.forEach(midi => releaseOscillatorVoice(midi));
    activeVoices.clear();
    noteRoutingByInput.clear();
    monoStateBySide.left = null;
    monoStateBySide.right = null;
  }
};

function onGlobalPointerUp() {
  try { topPadVideo.ui?.endPointerInteraction?.(); } catch { }
  try { trackVideo.ui?.endPointerInteraction?.(); } catch { }
  if (topPadSyncDragging || topPadVolumeDragging) {
    topPadSyncDragging = false;
    topPadVolumeDragging = false;
    topPadSyncPointerId = null;
    return;
  }
  if (!pointerDownInfo) return;
  const primaryMidi = pointerDownInfo.midiNum;
  const primaryMesh = pointerDownInfo.mesh;
  const currentMidi = (pointerDownInfo.lastMidi != null) ? pointerDownInfo.lastMidi : primaryMidi;
  const playedAny = !!pointerDownInfo.played || (pointerDownInfo.lastMidi != null);

  if (pendingPlayTimer) { clearTimeout(pendingPlayTimer); pendingPlayTimer = null; }

  // If we haven't played yet (quick tap), play briefly then stop.
  if (!pointerDownInfo.moved && !playedAny) {
    try { NoteEngine.noteOn(primaryMidi, primaryMesh); } catch { }
  }

  // Always stop the currently-active note on release (works for both tap and glissando).
  try { if (currentMidi != null) NoteEngine.noteOff(currentMidi); } catch { }

  // If a glow was applied but a note never started (tap-move-cancel), clear it.
  if (!playedAny && primaryMesh) {
    try { applyKeyGlow(primaryMesh, primaryMidi, false); } catch { }
    try { resetKeyVisuals(primaryMidi); } catch { }
    try { clearNoteActive(primaryMidi); } catch { }
  }
  pointerDownInfo = null;
}
// Handle pedal release affecting sustained voices
function isSustainDown() {
  return (sustainAnim.phase === 'press' || sustainAnim.phase === 'held');
}
function applySustainState() {
  if (!isSustainDown()) {
    const pendingOsc = [];
    activeVoices.forEach((entry, midi) => {
      if (entry && entry.releasedPending && !entry.stopping) pendingOsc.push(midi);
    });
    pendingOsc.forEach(m => releaseOscillatorVoice(m));
    const pendingSamples = [];
    heldNotes.forEach((entries, midi) => {
      const list = Array.isArray(entries) ? entries : (entries ? [entries] : []);
      if (!list.length) return;
      const remaining = [];
      list.forEach((entry) => {
        if (entry && entry.releasedPending) {
          pendingSamples.push(entry);
        } else if (entry) {
          remaining.push(entry);
        }
      });
      setHeldEntries(midi, remaining);
    });
    pendingSamples.forEach((entry) => releaseHeldEntry(entry));
  }
}
function findKeyFromObject(obj) {
  let cur = obj;
  while (cur) {
    const n = cur.name || '';
    const num = midiNameToNumber(n);
    if (Number.isInteger(num)) return { mesh: cur, midiNum: num };
    // Compare against midiKeyMap values
    for (const [nn, m] of midiKeyMap.entries()) { if (m === cur) return { mesh: cur, midiNum: nn }; }
    cur = cur.parent;
  }
  return null;
}
let suppressRotate = false;
function onPointerDown(e) {
  if (e.button > 0) return; // left button, touch or pen only: the side buttons (3 and 4) do nothing here
  if (trackVideo.active) lastMusicVideoControlsActivityTs = performance.now();
  // Top pad UI hit test (track icons + play + speed buttons)
  try {
    if (topPadMesh && topPadCanvas && topPadUiRects) {
      const uv = raycastTopPadForUv(e.clientX, e.clientY);
      if (uv) {
        if (topPadVideo.mode === 'playing' || !musicWelcome) setMusicPlaybackKeyboardFocus(true);
        let u = (uv.x * topPadUvRemap.repeatU) + topPadUvRemap.offsetU;
        let v = (uv.y * topPadUvRemap.repeatV) + topPadUvRemap.offsetV;
        if (topPadUvRemap.swap) { const tmp = u; u = v; v = tmp; }
        if (topPadUvRemap.mirrorU) u = 1 - u;
        if (topPadUvRemap.mirrorV) v = 1 - v;
        const px = Math.max(0, Math.min(1, u)) * topPadCanvas.width;
        const py = Math.max(0, Math.min(1, v)) * topPadCanvas.height;
        let handled = false;
        if (topPadUiRects.gridToggle) {
          const r = topPadUiRects.gridToggle;
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
            getSharedSettings().patch({ music: { screenGrid: !showTopPadGrid } });
            renderTopPadGrid();
            handled = true;
          }
        }
        if (!handled && topPadUiRects.sunilCircle) {
          const c = topPadUiRects.sunilCircle;
          const dx = px - c.x;
          const dy = py - c.y;
          if ((dx * dx + dy * dy) <= (c.r * c.r)) {
            launchSunilVideo();
            handled = true;
          }
        }
        if (topPadUiRects.trackCircles && topPadUiRects.trackCircles.length) {
          const trackKeys = TRACK_ICON_KEYS;
          for (let i = 0; i < topPadUiRects.trackCircles.length; i++) {
            const c = topPadUiRects.trackCircles[i];
            const dx = px - c.x;
            const dy = py - c.y;
            if ((dx * dx + dy * dy) <= (c.r * c.r)) {
              const key = trackKeys[i] || null;
              if (key) {
                if (key === currentTrackKey && !musicWelcome && (audioPlaying || playingMIDI) && audioReady && midiLoaded) {
                  // Re-selecting the active song is a transport restart; the
                  // selected icon and expanded screen layout are already in place.
                  restartFromBeginning();
                  setMusicPlaybackKeyboardFocus(true);
                } else {
                  selectTrack(key);
                }
              }
              handled = true;
              break;
            }
          }
        }
        if (!handled && topPadUiRects.playRect) {
          const r = topPadUiRects.playRect;
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
            togglePlayPause();
            handled = true;
          }
        }
        if (!handled && topPadUiRects.stopRect) {
          const r = topPadUiRects.stopRect;
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
            stopPlayback();
            handled = true;
          }
        }
        if (!handled && topPadUiRects.speedCircle) {
          const r = topPadUiRects.speedCircle;
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
            const idx = Math.max(0, TOPPAD_SPEED_OPTIONS.indexOf(currentPlaybackRate));
            const next = (idx + 1) % TOPPAD_SPEED_OPTIONS.length;
            setPlaybackRate(TOPPAD_SPEED_OPTIONS[next]);
            handled = true;
          }
        }
        if (!handled && topPadUiRects.syncSlider) {
          const r = topPadUiRects.syncSlider;
          if (isTopPadSliderHit(px, py, r)) {
            topPadSyncDragging = true;
            topPadSyncPointerId = e.pointerId;
            setTopPadSyncOffsetFromPx(px, r);
            handled = true;
          }
        }
        if (!handled && topPadUiRects.volumeSlider) {
          const r = topPadUiRects.volumeSlider;
          if (isTopPadSliderHit(px, py, r)) {
            topPadVolumeDragging = true;
            topPadSyncPointerId = e.pointerId;
            setTopPadSiteVolumeFromPx(px, r);
            handled = true;
          }
        }
        if (!handled && topPadUiRects.speedButtons && topPadUiRects.speedButtons.length) {
          const speeds = [0.75, 0.85, 1, 1.2, 1.6, 2];
          for (let i = 0; i < topPadUiRects.speedButtons.length; i++) {
            const r = topPadUiRects.speedButtons[i];
            if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
              const rate = speeds[i];
              if (Number.isFinite(rate)) setPlaybackRate(rate);
              handled = true;
              break;
            }
          }
        }
        if (!handled && topPadVideo.mode === 'playing' && topPadVideo.controlsRect && topPadVideo.ui) {
          const cr = topPadVideo.controlsRect;
          if (px >= cr.x && px <= cr.x + cr.w && py >= cr.y && py <= cr.y + cr.h) {
            topPadVideo.ui.setViewportRectProvider(() => ({
              left: 0,
              top: 0,
              width: Math.max(1, Math.round(cr.w)),
              height: Math.max(1, Math.round(cr.h))
            }));
            const ev = { canvasX: px - cr.x, canvasY: py - cr.y, type: e.type || 'pointerdown', button: e.button, buttons: e.buttons, pointerId: e.pointerId };
            const hit = topPadVideo.ui.inspectPointerEvent(ev, { canvasWidth: cr.w, canvasHeight: cr.h });
            handled = !!topPadVideo.ui.handlePointerEvent(ev, { canvasWidth: cr.w, canvasHeight: cr.h });
            const chromeBand = Math.max(32, cr.h * 0.19);
            if (!handled && (hit.hit || ev.canvasY <= chromeBand || ev.canvasY >= cr.h - chromeBand)) {
              handled = true;
            } else if (!handled) {
              topPadVideo.ui.notifyTransportToggle?.(topPadVideo.hqVideo.paused ? 'play' : 'pause');
              topPadVideo.ui.onAction?.({ type: 'togglePlay' });
              handled = true;
            }
          }
        }
        if (!handled && !musicWelcome && topPadVideo.mode === 'idle' && trackVideo.ui && topPadVideo.controlsRect) {
          const cr = topPadVideo.controlsRect;
          if (px >= cr.x && px <= cr.x + cr.w && py >= cr.y && py <= cr.y + cr.h) {
            trackVideo.ui.setViewportRectProvider(() => ({
              left: 0,
              top: 0,
              width: Math.max(1, Math.round(cr.w)),
              height: Math.max(1, Math.round(cr.h))
            }));
            const ev = { canvasX: px - cr.x, canvasY: py - cr.y, type: e.type || 'pointerdown', button: e.button, buttons: e.buttons, pointerId: e.pointerId };
            const hit = trackVideo.ui.inspectPointerEvent(ev, { canvasWidth: cr.w, canvasHeight: cr.h });
            handled = !!trackVideo.ui.handlePointerEvent(ev, { canvasWidth: cr.w, canvasHeight: cr.h });
            const chromeBand = Math.max(32, cr.h * 0.19);
            if (!handled && (hit.hit || ev.canvasY <= chromeBand || ev.canvasY >= cr.h - chromeBand)) {
              handled = true;
            } else if (!handled) {
              trackVideo.ui.notifyTransportToggle?.(trackVideo.hqVideo.paused ? 'play' : 'pause');
              trackVideo.ui.onAction?.({ type: 'togglePlay' });
              handled = true;
            }
          }
        }
        if (handled) {
          updateTopPadHover(e.clientX, e.clientY, e);
          try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
          e.preventDefault();
          return;
        }
      }
    }
  } catch { /* ignore top pad UI hit errors */ }
  // Check backboard instrument UI first
  const uiUv = raycastBackboardForUv(e.clientX, e.clientY);
  const uiHit = uiUv ? hitTestPanelUI(uiUv) : null;
  if (uiUv) setBackboardDebug(uiUv);
  if (uiHit) {
    if (uiHit.type === 'instrument-mode') {
      toggleInstrumentMode();
    } else if (uiHit.type === 'button') {
      const ps = panelState[uiHit.panel];
      ps.selected = normalizeFxInstrumentId(uiHit.id);
      if (!ps.lastByTab) ps.lastByTab = {};
      ps.lastByTab[getPanelTabId(uiHit.panel)] = ps.selected;
      ps.randomActiveTab = null;
      triggerInstrumentButton(ps.selected, uiHit.panel);
    } else if (uiHit.type === 'picker-cell') {
      categoryPickerState.selectedIndex = Number(uiHit.index);
      previewCategorySelection(Number(uiHit.index));
      requestBackboardRedraw();
    } else if (uiHit.type === 'picker-prev') {
      const total = Math.max(1, categoryPickerState.pageCount || 1);
      const next = (categoryPickerState.pageIndex || 0) - 1;
      categoryPickerState.pageIndex = (next < 0) ? (total - 1) : next;
      requestBackboardRedraw();
    } else if (uiHit.type === 'picker-next') {
      const total = Math.max(1, categoryPickerState.pageCount || 1);
      const next = (categoryPickerState.pageIndex || 0) + 1;
      categoryPickerState.pageIndex = (next >= total) ? 0 : next;
      requestBackboardRedraw();
    } else if (uiHit.type === 'picker-use') {
      applyCategorySelection();
    } else if (uiHit.type === 'picker-select') {
      selectCategoryInstrument(uiHit.panel, uiHit.tab || uiHit.id);
    } else if (uiHit.type === 'picker-menu') {
      openCategoryPicker(uiHit.panel, uiHit.tab || uiHit.id);
    } else if (uiHit.type === 'tab') {
      selectPanelInstrumentForTab(uiHit.panel, uiHit.id);
    } else if (uiHit.type === 'piano-shift') {
      const step = fitSizeY ? fitSizeY * 0.02 : 0.1;
      if (uiHit.id === 'up') {
        pianoYOffset += step;
      } else if (uiHit.id === 'down') {
        pianoYOffset -= step;
      }
      requestBackboardRedraw();
    } else if (uiHit.type === 'divider') {
      qwertyDividerDragging = true;
      qwertyDividerDragOffsetPx = 0;
      const uv = raycastBackboardForUv(e.clientX, e.clientY);
      const pt = uv ? uvToCanvasPx(uv) : null;
      if (pt && qwertyDividerX != null) {
        qwertyDividerDragOffsetPx = pt.px - qwertyDividerX;
      }
      backboardPointerDown = true;
      controls.enableRotate = false;
      suppressRotate = true;
      try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
      e.preventDefault();
      return;
    } else if (uiHit.type === 'group-handle') {
      qwertyGroupDragging = uiHit.side;
      qwertyGroupDragOffsetPx = 0;
      const uv = raycastBackboardForUv(e.clientX, e.clientY);
      const pt = uv ? uvToCanvasPx(uv) : null;
      const rect = (uiHit.side === 'left') ? qwertyHandleRects.left : qwertyHandleRects.right;
      if (pt && rect) {
        const edgeX = (uiHit.side === 'left') ? (rect.x + rect.w) : rect.x;
        qwertyGroupDragOffsetPx = pt.px - edgeX;
      }
      backboardPointerDown = true;
      controls.enableRotate = false;
      suppressRotate = true;
      try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
      e.preventDefault();
      return;
    } else if (uiHit.type === 'arrow-up') {
      const ps = panelState[uiHit.panel];
      ps.offset = Math.max(0, ps.offset - 1);
      requestBackboardRedraw();
    } else if (uiHit.type === 'arrow-down') {
      const ps = panelState[uiHit.panel];
      const maxOffset = Math.max(0, INSTRUMENT_BUTTONS.length - 6);
      ps.offset = Math.min(maxOffset, ps.offset + 1);
      requestBackboardRedraw();
    }
    updateInstrumentHover(e.clientX, e.clientY);
    // prevent camera rotation while down on backboard
    backboardPointerDown = true;
    controls.enableRotate = false;
    suppressRotate = true;
    try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
    e.preventDefault();
    return;
  }
  // If we hit the backboard plane but not UI (e.g., empty space), still suppress rotate like keys
  if (uiUv) {
    backboardPointerDown = true;
    controls.enableRotate = false;
    suppressRotate = true;
    try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
    e.preventDefault();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, cam);
  const intersects = root ? raycaster.intersectObject(root, true) : [];
  if (intersects.length) {
    const hit = intersects[0].object;
    const res = findKeyFromObject(hit);
    if (res) {
      setMusicPlaybackKeyboardFocus(false);
      const introEditor = window.musicPianoIntroConstructor;
      if (introEditor?.selectedCluster) {
        const changed = introEditor.toggleNote(res.midiNum);
        if (changed !== null) {
          try {
            NoteEngine.noteOn(res.midiNum, res.mesh);
            setTimeout(() => { try { NoteEngine.noteOff(res.midiNum); } catch { /* audition already stopped */ } }, 170);
          } catch { /* The selection still works before an instrument has loaded. */ }
        }
        e.preventDefault();
        return;
      }
      const keySide = getInstrumentSideForNote(res.midiNum);
      const available = !notifyUnavailableInstrument(keySide);
      const playable = available && isNotePlayable(res.midiNum, keySide);
      pointerDownInfo = { startX: e.clientX, startY: e.clientY, moved: false, midiNum: res.midiNum, mesh: res.mesh, played: false, playedAt: null, glowApplied: false, pointerId: e.pointerId, lastMidi: null, lastSwitchAt: 0, offKey: false };
      // capture the pointer so we reliably receive pointerup even if the cursor leaves the canvas
      try { if (typeof e.pointerId !== 'undefined') canvas.setPointerCapture(e.pointerId); } catch { }
      // immediate visual feedback so quick taps show highlight
      if (playable) {
        applyKeyGlow(res.mesh, res.midiNum, true);
        pointerDownInfo.glowApplied = true;
      }
      // disable rotate while pointer is down on a key
      controls.enableRotate = false; suppressRotate = true;
      pendingPlayTimer = setTimeout(() => {
        if (pointerDownInfo && !pointerDownInfo.moved) {
          const noteSide = getInstrumentSideForNote(pointerDownInfo.midiNum);
          const playableNow = getInstrumentAvailability(noteSide).state === 'ready' && isNotePlayable(pointerDownInfo.midiNum, noteSide);
          if (playableNow) {
            NoteEngine.noteOn(pointerDownInfo.midiNum, pointerDownInfo.mesh);
            pointerDownInfo.played = true;
            pointerDownInfo.lastMidi = pointerDownInfo.midiNum;
            pointerDownInfo.playedAt = performance.now();
            pointerDownInfo.lastSwitchAt = performance.now();
          }
        }
        pendingPlayTimer = null;
      }, 15);
      e.preventDefault();
      return;
    }
  }
}

function onPointerUp() {
  try { topPadVideo.ui?.endPointerInteraction?.(); trackVideo.ui?.endPointerInteraction?.(); } catch { }
  const e = arguments[0];
  if (e && (e.button === 1 || e.button === 2)) return;
  // Release pointer capture if we had one
  const pid = pointerDownInfo && pointerDownInfo.pointerId;
  onGlobalPointerUp();
  try { if (pid !== undefined && pid !== null) canvas.releasePointerCapture(pid); } catch { }
  if (topPadSyncPointerId !== null && topPadSyncPointerId !== undefined) {
    try { canvas.releasePointerCapture(topPadSyncPointerId); } catch { }
    topPadSyncPointerId = null;
  }
  if (qwertyDividerDragging) {
    qwertyDividerDragging = false;
    qwertyDividerDragOffsetPx = 0;
    applyMusicCursor();
  }
  if (qwertyGroupDragging) {
    qwertyGroupDragging = null;
    qwertyGroupDragOffsetPx = 0;
    applyMusicCursor();
  }
  if (suppressRotate) { controls.enableRotate = true; suppressRotate = false; }
  if (backboardPointerDown) {
    backboardPointerDown = false;
    controls.enableRotate = true;
  }
  setBackboardDebug(null);
}
canvas.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointerup', onPointerUp);
// Also handle pointercancel to avoid sticky state on unexpected cancels
canvas.addEventListener('pointercancel', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);
window.addEventListener('pointermove', onGlobalPointerMove);
canvas.addEventListener('pointermove', (e) => {
  if (topPadVideo.mode === 'playing' || trackVideo.active) {
    lastMusicVideoControlsActivityTs = performance.now();
  }
  updateInstrumentHover(e.clientX, e.clientY);
  updateTopPadHover(e.clientX, e.clientY, e);
  applyMusicCursor();
});
// Keep pointer-down glissando active even if cursor leaves the canvas
canvas.addEventListener('pointerleave', () => { try { topPadVideo.ui?.clearHoverPreview?.(); } catch { } try { trackVideo.ui?.clearHoverPreview?.(); } catch { } trackTitleController?.setHover(null); if (panelHover) { panelHover = null; requestBackboardRedraw(); } if (topPadHoverCell) { topPadHoverCell = null; renderTopPadGrid(); } if (topPadHoverUi) { topPadHoverUi = null; renderTopPadGrid(); } if (topPadVideo.hoverThumb) { topPadVideo.hoverThumb = false; stopTopPadPreview(); } musicTopPadCursor = ''; musicInstrumentCursor = ''; applyMusicCursor(); });
// prevent context menu on canvas
canvas.addEventListener('contextmenu', ev => { ev.preventDefault(); });

function handleTopPadVideoKeys(ev) {
  if (ev.defaultPrevented || ev.isComposing || ev.ctrlKey || ev.altKey || ev.metaKey ||
    document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])') ||
    ev.target?.closest?.('input, textarea, select, [contenteditable], [role="textbox"]')) return;
  const key = (ev.key || '').toLowerCase();
  if (key === 'escape' && (topPadVideo.focused || (topPadVideo.zoom && topPadVideo.cameraRestore))) {
    ev.preventDefault();
    ev.stopPropagation();
    returnFromSunilFocus();
    return;
  }
  const topPadActive = topPadVideo.mode === 'playing' && topPadVideo.keyboardFocused && !!topPadVideo.hqVideo;
  const trackActive = topPadVideo.mode === 'idle' && trackVideo.keyboardFocused;
  if (!topPadActive && !trackActive) return;
  if (key === ' ' && ev.target?.closest?.('button, a, [role="button"]')) return;
  const shift = !!ev.shiftKey;
  const prevent = () => { try { ev.preventDefault(); } catch { } };
  const video = topPadActive ? topPadVideo.hqVideo : trackVideo.hqVideo || (trackActive ? { paused: !audioPlaying, duration: getTrackDurationSec(), currentTime: getPlaybackPositionSec() } : null);
  const audio = topPadActive ? topPadVideo.audio : null;
  if (!video) return;
  const seekVideoSeconds = seconds => {
    const duration = trackActive ? getTrackDurationSec() : video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const target = Math.max(0, Math.min(duration, seconds));
    if (trackActive) seekTrackToRatio(target / duration);
    else seekMediaWithFreeze(video, target, { audio, syncMs: getSyncOffsetMs(), canResume: () => topPadVideo.mode === 'playing' });
  };
  if (shift && (key === '?' || ev.code === 'Slash')) { prevent(); showVideoKeyboardShortcuts(topPadActive ? { playerView: true } : { playerView: false, exit: false }); return; }
  if (key === 'f' && topPadActive) { prevent(); toggleTopPadVideoFocus(); return; }
  if (key === 'home') { prevent(); seekVideoSeconds(0); return; }
  if (key === 'end') { prevent(); seekVideoSeconds(trackActive ? getTrackDurationSec() : video.duration); return; }
  if (key === ' ' || key === 'k') {
    prevent();
    if (topPadActive) topPadVideo.ui?.notifyTransportToggle?.(video.paused ? 'play' : 'pause');
    if (trackActive) trackVideo.ui?.notifyTransportToggle?.(video.paused ? 'play' : 'pause');
    if (trackActive) {
      togglePlayPause();
    } else if (video.paused) {
      const syncMs = Number.isFinite(getSyncOffsetMs()) ? getSyncOffsetMs() : 0;
      const targetTime = Math.max(0, (video.currentTime || 0) - (syncMs / 1000));
      try { if (audio) audio.currentTime = targetTime; } catch { }
      try { if (audio) audio.play().catch(() => { }); } catch { }
      try { video.play().catch(() => { }); } catch { }
    } else {
      try { video.pause(); } catch { }
      try { if (audio) audio.pause(); } catch { }
    }
    renderTopPadGrid();
    return;
  }
  if (key === 'm') {
    prevent();
    if (trackActive) {
      const settings = getStoredAudioSettings();
      requestMusicSiteAudio(settings.volume, !settings.muted, () => !musicWelcome && topPadVideo.mode === 'idle');
    } else if (audio) {
      if (audio.muted) unmuteMediaWithConsent(audio);
      else muteTopPadAudio();
    }
    renderTopPadGrid();
    return;
  }
  if (key === 'j') { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) - 10); return; }
  if (key === 'l') { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) + 10); return; }
  if (key === 'arrowleft') { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) - 5); return; }
  if (key === 'arrowright') { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) + 5); return; }
  if (key === 'arrowup') {
    prevent();
    if (trackActive) {
      const settings = getStoredAudioSettings();
      const next = Math.min(1, (settings.volume || 0) + 0.05);
      requestMusicSiteAudio(next, next <= 0.001, () => !musicWelcome && topPadVideo.mode === 'idle');
    } else if (audio) {
      const next = Math.min(1, (getStoredAudioSettings().volume || 0) + 0.05);
      setTopPadAudioVolume(next);
    }
    renderTopPadGrid();
    return;
  }
  if (key === 'arrowdown') {
    prevent();
    if (trackActive) {
      const settings = getStoredAudioSettings();
      const next = Math.max(0, (settings.volume || 0) - 0.05);
      requestMusicSiteAudio(next, next <= 0.001, () => !musicWelcome && topPadVideo.mode === 'idle');
    } else if (audio) {
      const next = Math.max(0, (getStoredAudioSettings().volume || 0) - 0.05);
      setTopPadAudioVolume(next);
    }
    renderTopPadGrid();
    return;
  }
  if (shift && (ev.code === 'Comma' || key === ',' || key === '<')) {
    prevent(); stepMusicPlaybackRate(-1); return;
  }
  if (shift && (ev.code === 'Period' || key === '.' || key === '>')) {
    prevent(); stepMusicPlaybackRate(1); return;
  }
  if (!shift && (key === ',' || ev.code === 'Comma') && video.paused) { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) - (1 / 30)); return; }
  if (!shift && (key === '.' || ev.code === 'Period') && video.paused) { prevent(); seekVideoSeconds((trackActive ? getPlaybackPositionSec() : video.currentTime) + (1 / 30)); return; }
  if (/^[0-9]$/.test(key)) {
    prevent();
    const digit = parseInt(key, 10);
    const dur = trackActive ? getTrackDurationSec() : video.duration;
    if (dur > 0) {
      const ratio = digit === 0 ? 0 : digit / 10;
      seekVideoSeconds(dur * ratio);
    }
    return;
  }
}
document.addEventListener('keydown', handleTopPadVideoKeys);

// QWERTY piano mapping by `event.code` -> MIDI
const CODE_TO_MIDI = new Map(Object.entries({
  // Bottom whites
  "KeyZ": 48, "KeyX": 50, "KeyC": 52, "KeyV": 53, "KeyB": 55, "KeyN": 57, "KeyM": 59,
  "Comma": 60, "Period": 62, "Slash": 64,

  // Bottom accidentals
  "KeyS": 49, "KeyD": 51, "KeyG": 54, "KeyH": 56, "KeyJ": 58, "KeyL": 61, "Semicolon": 63,

  // Top whites (F4 -> C6)
  "KeyQ": 65, "KeyW": 67, "KeyE": 69, "KeyR": 71, "KeyT": 72, "KeyY": 74, "KeyU": 76,
  "KeyI": 77, "KeyO": 79, "KeyP": 81, "BracketLeft": 83, "BracketRight": 84,

  // Top accidentals (skip where no black key exists)
  "Digit2": 66, "Digit3": 68, "Digit4": 70, "Digit6": 73, "Digit7": 75, "Digit9": 78, "Digit0": 80, "Minus": 82
}));
const QWERTY_LOWER_WHITE_CODES = ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"];
const QWERTY_LOWER_BLACK_CODES = [
  "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote"
];
const QWERTY_LOWER_EXTRA_CODE = "KeyA";
const QWERTY_UPPER_WHITE_CODES = ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash"];
const QWERTY_UPPER_BLACK_CODES = [
  "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8",
  "Digit9", "Digit0", "Minus", "Equal", "Backspace"
];
const QWERTY_UPPER_EXTRA_CODE = "Digit1";
let qwertyWhiteKeyLanes = []; // [{note, x0, x1, center}]
let qwertyLaneSignature = '';
let qwertyDividerIndex = null; // index of first white key on the right side
let qwertyDividerX = null;
let qwertyDividerDragging = false;
const qwertyNoteSide = new Map(); // midi -> 'left' | 'right'
let qwertyGroupDragging = null; // 'left' | 'right'
let qwertyDualLabelMode = 'alternate'; // 'alternate' | 'wide'
let qwertyLeftEndIndex = null;
let qwertyRightStartIndex = null;
let qwertyLaneByNote = new Map(); // midi -> {x0,x1,center}
let qwertyGroupDragOffsetPx = 0;
let qwertyDividerDragOffsetPx = 0;
let qwertyHandleRects = { left: null, right: null };
let qwertySplitLogSignature = '';
let backboardGridCellW = 0;
const instrumentPlayersBySide = {
  left: { player: null, name: null, id: null, config: null },
  right: { player: null, name: null, id: null, config: null }
};
const qwertyArrowLeftImg = new Image();
qwertyArrowLeftImg.crossOrigin = 'anonymous';
qwertyArrowLeftImg.decoding = 'async';
qwertyArrowLeftImg.loading = 'eager';
const qwertyArrowRightImg = new Image();
qwertyArrowRightImg.crossOrigin = 'anonymous';
qwertyArrowRightImg.decoding = 'async';
qwertyArrowRightImg.loading = 'eager';
qwertyArrowLeftImg.src = '../assets/svg/piano-arrows-left.svg';
qwertyArrowRightImg.src = '../assets/svg/piano-arrows-right.svg';
function isBlackMidi(note) {
  const n = Number(note);
  if (!Number.isFinite(n)) return false;
  return BLACK_PCS.has(n % 12);
}
function logQwertySplitState() {
  if (qwertyDividerIndex == null || !qwertyWhiteKeyLanes.length) return;
  const leftNotes = [];
  const rightNotes = [];
  qwertyNoteSide.forEach((side, midi) => {
    if (side === 'left') leftNotes.push(Number(midi));
    if (side === 'right') rightNotes.push(Number(midi));
  });
  if (!leftNotes.length || !rightNotes.length) return;
  const leftMin = Math.min(...leftNotes);
  const leftMax = Math.max(...leftNotes);
  const rightMin = Math.min(...rightNotes);
  const rightMax = Math.max(...rightNotes);
  const rightWhite = qwertyWhiteKeyLanes[qwertyDividerIndex] || null;
  const splitMidi = rightWhite ? Number(rightWhite.note) : null;
  const sig = `${qwertyDividerIndex}:${qwertyLeftEndIndex}:${qwertyRightStartIndex}:${leftMin}:${leftMax}:${rightMin}:${rightMax}`;
  if (sig === qwertySplitLogSignature) return;
  qwertySplitLogSignature = sig;
  console.log('[QWERTY split]', {
    splitMidi,
    left: { min: leftMin, max: leftMax },
    right: { min: rightMin, max: rightMax }
  });
}
function computeQwertyWhiteKeyLanes(laneEntries, normX) {
  if (!laneEntries || !normX) return [];
  const whites = laneEntries
    .filter(entry => entry && !entry.isBlack && entry.u0 != null && entry.u1 != null)
    .map(entry => {
      const x0 = normX(entry.u0);
      const x1 = normX(entry.u1);
      const left = Math.min(x0, x1);
      const right = Math.max(x0, x1);
      return { note: Number(entry.note), x0: left, x1: right, center: (left + right) * 0.5 };
    })
    .filter(entry => Number.isFinite(entry.note) && Number.isFinite(entry.x0) && Number.isFinite(entry.x1));
  whites.sort((a, b) => a.center - b.center);
  return whites;
}
function ensureQwertyDivider() {
  if (qwertyDividerIndex != null) return;
  const targetRightMidi = 65; // F4
  let idx = qwertyWhiteKeyLanes.findIndex(entry => entry.note === targetRightMidi);
  if (idx < 1) idx = Math.max(1, Math.floor(qwertyWhiteKeyLanes.length * 0.5));
  qwertyDividerIndex = idx;
}
function clampIndex(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function clampGroupIndices(dragSide) {
  if (!qwertyWhiteKeyLanes.length || qwertyDividerIndex == null) return;
  const leftSpan = QWERTY_LOWER_WHITE_CODES.length;
  const rightSpan = QWERTY_UPPER_WHITE_CODES.length;
  const leftBounds = getQwertyBoundsForGroup('left', leftSpan);
  const rightBounds = getQwertyBoundsForGroup('right', rightSpan);
  if (!leftBounds || !rightBounds) return;
  if (qwertyLeftEndIndex == null) {
    qwertyLeftEndIndex = clampIndex(qwertyDividerIndex - 1, leftBounds.minEnd, leftBounds.maxIndex);
  }
  if (qwertyRightStartIndex == null) {
    qwertyRightStartIndex = clampIndex(qwertyDividerIndex, rightBounds.minIndex, rightBounds.maxStart);
  }
  let leftEnd = clampIndex(qwertyLeftEndIndex, leftBounds.minEnd, leftBounds.maxIndex);
  let rightStart = clampIndex(qwertyRightStartIndex, rightBounds.minIndex, rightBounds.maxStart);
  if (leftEnd >= rightStart) {
    if (dragSide === 'right') {
      let desiredLeft = clampIndex(rightStart - 1, leftBounds.minEnd, leftBounds.maxIndex);
      if (desiredLeft >= rightStart) {
        rightStart = clampIndex(desiredLeft + 1, rightBounds.minIndex, rightBounds.maxStart);
      }
      leftEnd = desiredLeft;
    } else {
      let desiredRight = clampIndex(leftEnd + 1, rightBounds.minIndex, rightBounds.maxStart);
      if (desiredRight <= leftEnd) {
        leftEnd = clampIndex(desiredRight - 1, leftBounds.minEnd, leftBounds.maxIndex);
      }
      rightStart = desiredRight;
    }
  }
  qwertyLeftEndIndex = leftEnd;
  qwertyRightStartIndex = rightStart;
}
function setGroupIndex(side, targetIndex) {
  if (side === 'left') {
    qwertyLeftEndIndex = targetIndex;
  } else if (side === 'right') {
    qwertyRightStartIndex = targetIndex;
  }
  clampGroupIndices(side);
  rebuildQwertyMapping();
}
function setGroupByEdgeX(side, edgeX) {
  const idx = getNearestWhiteIndexByEdgeX(side, edgeX);
  if (idx == null) return;
  if (side === 'left') {
    const leftStart = idx;
    const endIndex = leftStart + (QWERTY_LOWER_WHITE_CODES.length - 1);
    setGroupIndex('left', endIndex);
  } else if (side === 'right') {
    const rightEnd = idx;
    const startIndex = rightEnd - (QWERTY_UPPER_WHITE_CODES.length - 1);
    setGroupIndex('right', startIndex);
  }
}
function getGroupBoundsForSide(side) {
  const codes = (side === 'left')
    ? [...QWERTY_LOWER_WHITE_CODES, ...QWERTY_LOWER_BLACK_CODES, QWERTY_LOWER_EXTRA_CODE]
    : [...QWERTY_UPPER_WHITE_CODES, ...QWERTY_UPPER_BLACK_CODES, QWERTY_UPPER_EXTRA_CODE];
  let minX = Infinity;
  let maxX = -Infinity;
  codes.forEach(code => {
    const midi = CODE_TO_MIDI.get(code);
    const lane = (midi != null) ? qwertyLaneByNote.get(Number(midi)) : null;
    if (!lane) return;
    minX = Math.min(minX, lane.x0);
    maxX = Math.max(maxX, lane.x1);
  });
  if (!isFinite(minX) || !isFinite(maxX)) return null;
  return { minX, maxX };
}

function getNearestWhiteIndexByEdgeX(side, xPx) {
  if (!qwertyWhiteKeyLanes.length || !Number.isFinite(xPx)) return null;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < qwertyWhiteKeyLanes.length; i++) {
    const lane = qwertyWhiteKeyLanes[i];
    const edge = (side === 'right') ? lane.x1 : lane.x0;
    const d = Math.abs(xPx - edge);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
function getDividerX() {
  if (!qwertyWhiteKeyLanes.length || qwertyDividerIndex == null) return null;
  const left = qwertyWhiteKeyLanes[qwertyDividerIndex - 1];
  const right = qwertyWhiteKeyLanes[qwertyDividerIndex];
  if (!left || !right) return null;
  return (left.x1 + right.x0) * 0.5;
}
function qwertyLabelFromCode(code) {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Comma': return ',';
    case 'Period': return '.';
    case 'Slash': return '/';
    case 'Semicolon': return ';';
    case 'Quote': return "'";
    case 'BracketLeft': return '[';
    case 'BracketRight': return ']';
    case 'Backslash': return '\\';
    case 'Minus': return '-';
    case 'Equal': return '=';
    case 'Backspace': return 'Backspace';
    default: return code;
  }
}
function syncQwertyLabelSprites() {
  if (!qwertyLabelsGroup || !qwertyLabelsGroup.children) return 0;
  if (typeof CODE_TO_MIDI === 'undefined') return 0;
  const midiToLabel = new Map();
  CODE_TO_MIDI.forEach((midi, code) => {
    midiToLabel.set(Number(midi), qwertyLabelFromCode(code));
  });
  let updated = 0;
  qwertyLabelsGroup.children.forEach(sprite => {
    if (!sprite || !sprite.userData) return;
    const midi = Number(sprite.userData.midi);
    if (!Number.isFinite(midi)) return;
    sprite.userData.qwerty = midiToLabel.get(midi) || '';
    if (typeof getKeymapNoteName === 'function') {
      sprite.userData.noteName = getKeymapNoteName(midi) || sprite.userData.noteName;
    }
    updated += 1;
  });
  try { window.rebuildQwertyLabels(window.qwertyLabelMode); } catch { }
  return updated;
}
function mapBlackCodesSequential(whiteNotes, blackCodes, side) {
  if (!whiteNotes || !whiteNotes.length || !blackCodes || !blackCodes.length) return;
  let codeIdx = 0;
  for (let i = 0; i < whiteNotes.length - 1 && codeIdx < blackCodes.length; i++) {
    const left = Number(whiteNotes[i]);
    const right = Number(whiteNotes[i + 1]);
    const code = blackCodes[codeIdx];
    if (right - left === 2) {
      const black = left + 1;
      if (isBlackMidi(black)) {
        CODE_TO_MIDI.set(code, black);
        if (side) qwertyNoteSide.set(black, side);
      }
    }
    codeIdx += 1;
  }
}
function rebuildQwertyMapping() {
  if (!qwertyWhiteKeyLanes.length || qwertyDividerIndex == null) return;
  if (qwertyRebuildInProgress) return;
  qwertyRebuildInProgress = true;
  clampGroupIndices();
  CODE_TO_MIDI.clear();
  qwertyNoteSide.clear();
  const whiteNotes = qwertyWhiteKeyLanes.map(entry => entry.note);
  const lowerEndIndex = qwertyLeftEndIndex;
  const upperStartIndex = qwertyRightStartIndex;
  const lowerWhiteNotes = [];
  for (let i = 0; i < QWERTY_LOWER_WHITE_CODES.length; i++) {
    const whiteIndex = lowerEndIndex - (QWERTY_LOWER_WHITE_CODES.length - 1 - i);
    if (whiteIndex < 0 || whiteIndex >= whiteNotes.length) continue;
    const midi = whiteNotes[whiteIndex];
    CODE_TO_MIDI.set(QWERTY_LOWER_WHITE_CODES[i], midi);
    qwertyNoteSide.set(midi, 'left');
    lowerWhiteNotes.push(midi);
  }
  const upperWhiteNotes = [];
  for (let i = 0; i < QWERTY_UPPER_WHITE_CODES.length; i++) {
    const whiteIndex = upperStartIndex + i;
    if (whiteIndex < 0 || whiteIndex >= whiteNotes.length) continue;
    const midi = whiteNotes[whiteIndex];
    CODE_TO_MIDI.set(QWERTY_UPPER_WHITE_CODES[i], midi);
    qwertyNoteSide.set(midi, 'right');
    upperWhiteNotes.push(midi);
  }
  lowerWhiteNotes.sort((a, b) => a - b);
  upperWhiteNotes.sort((a, b) => a - b);
  const lowerMappedBlackNotes = [];
  const upperMappedBlackNotes = [];
  mapBlackCodesSequential(lowerWhiteNotes, QWERTY_LOWER_BLACK_CODES, 'left');
  mapBlackCodesSequential(upperWhiteNotes, QWERTY_UPPER_BLACK_CODES, 'right');
  QWERTY_LOWER_BLACK_CODES.forEach(code => {
    const midi = CODE_TO_MIDI.get(code);
    if (midi != null) lowerMappedBlackNotes.push(midi);
  });
  QWERTY_UPPER_BLACK_CODES.forEach(code => {
    const midi = CODE_TO_MIDI.get(code);
    if (midi != null) upperMappedBlackNotes.push(midi);
  });
  const lowerFirst = lowerWhiteNotes[0];
  if (lowerFirst != null) {
    const extra = lowerFirst - 1;
    if (isBlackMidi(extra)) {
      CODE_TO_MIDI.set(QWERTY_LOWER_EXTRA_CODE, extra);
      qwertyNoteSide.set(extra, 'left');
    }
  }
  const upperFirst = upperWhiteNotes[0];
  if (upperFirst != null) {
    const extra = upperFirst - 1;
    if (isBlackMidi(extra)) {
      CODE_TO_MIDI.set(QWERTY_UPPER_EXTRA_CODE, extra);
      qwertyNoteSide.set(extra, 'right');
    }
  }
  if (!CODE_TO_MIDI.has('Quote')) {
    const groupsAdjacent = (qwertyLeftEndIndex != null && qwertyRightStartIndex != null)
      ? (qwertyRightStartIndex === qwertyLeftEndIndex + 1)
      : false;
    if (groupsAdjacent && CODE_TO_MIDI.has('Digit1')) {
      const shared = CODE_TO_MIDI.get('Digit1');
      CODE_TO_MIDI.set('Quote', shared);
      qwertyNoteSide.set(shared, 'right');
    }
  }
  logQwertySplitState();
  syncQwertyLabelSprites();
  updateDisabledKeysForConfig();
  requestBackboardRedraw();
  qwertyRebuildInProgress = false;
}
function setDividerFromCanvasX(xPx) {
  if (!qwertyWhiteKeyLanes.length || !Number.isFinite(xPx)) return;
  const cellW = backboardGridCellW || (backboardCssW / Math.max(1, GRID_COLS));
  const clampMin = cellW * 7;
  const clampMax = backboardCssW - (cellW * 7);
  const clampedX = Math.max(clampMin, Math.min(clampMax, xPx));
  let bestIndex = null;
  let bestDist = Infinity;
  for (let i = 1; i < qwertyWhiteKeyLanes.length; i++) {
    const left = qwertyWhiteKeyLanes[i - 1];
    const right = qwertyWhiteKeyLanes[i];
    if (!left || !right) continue;
    const boundary = (left.x1 + right.x0) * 0.5;
    if (boundary < clampMin || boundary > clampMax) continue;
    const d = Math.abs(clampedX - boundary);
    if (d < bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }
  if (bestIndex != null && bestIndex !== qwertyDividerIndex) {
    qwertyDividerIndex = bestIndex;
    qwertyDividerX = getDividerX();
    rebuildQwertyMapping();
  }
}

const downCodes = new Set();
let keyboardSpaceDown = false;

function withInstrumentForSide(side, fn) {
  if (!side || !instrumentPlayersBySide[side] || !instrumentPlayersBySide[side].player) {
    return fn();
  }
  const prevPlayer = instrumentPlayer;
  const prevName = currentInstrumentName;
  const prevConfig = currentInstrumentConfig;
  const prevMode = (typeof NoteEngine === 'object' && NoteEngine) ? NoteEngine.mode : null;
  instrumentPlayer = instrumentPlayersBySide[side].player;
  currentInstrumentName = instrumentPlayersBySide[side].name || prevName;
  currentInstrumentConfig = instrumentPlayersBySide[side].config || prevConfig;
  if (prevMode != null) {
    try { NoteEngine.mode = resolveNoteEngineMode(currentInstrumentConfig); } catch { }
  }
  try {
    return fn();
  } finally {
    instrumentPlayer = prevPlayer;
    currentInstrumentName = prevName;
    currentInstrumentConfig = prevConfig;
    if (prevMode != null) {
      try { NoteEngine.mode = prevMode; } catch { }
    }
  }
}

function noteOn(midi) {
  try {
    const side = getInstrumentSideForNote(Number(midi));
    if (notifyUnavailableInstrument(side)) return;
    if (!isNotePlayable(midi, side)) return;
    const mesh = midiKeyMap.get(Number(midi));
    // Visual feedback: apply glow for keyboard-triggered notes
    if (mesh) try { applyKeyGlow(mesh, Number(midi), true); } catch { }
    withInstrumentForSide(side, () => NoteEngine.noteOn(Number(midi), mesh));
  } catch (e) { console.warn('noteOn failed', e); }
}
function noteOff(midi) {
  try { NoteEngine.noteOff(Number(midi)); } catch (e) { console.warn('noteOff failed', e); }
}

function sustainPedalDown() {
  // Use the same timebase as updateKeyAnimations() (audioCtx-relative ms).
  try { ensureAudio(); } catch { }
  const elapsedMs = audioCtx ? (audioCtx.currentTime - midiStartCtxTime) * 1000 : 0;
  if (sustainPedalMesh) {
    if (sustainAnim.phase === 'release') {
      sustainPedalMesh.rotation.x = 0;
      sustainAnim.fromAngle = 0;
    }
    sustainAnim.phase = 'press';
    sustainAnim.startMs = elapsedMs;
    sustainAnim.fromAngle = sustainPedalMesh.rotation.x || 0;
    sustainAnim.targetAngle = PEDAL_MAX_ANGLE;
    applySustainPedalGlow(true);
  } else {
    sustainAnim.phase = 'held';
  }
  try { requestBackboardRedraw(); } catch { }
}
function sustainPedalUp() {
  try { ensureAudio(); } catch { }
  const elapsedMs = audioCtx ? (audioCtx.currentTime - midiStartCtxTime) * 1000 : 0;
  if (sustainPedalMesh) {
    sustainAnim.phase = 'release';
    sustainAnim.startMs = elapsedMs;
    sustainAnim.fromAngle = sustainPedalMesh.rotation.x || 0;
    sustainAnim.targetAngle = 0;
    applySustainPedalGlow(false);
  } else {
    sustainAnim.phase = 'idle';
  }
  applySustainState();
  try { requestBackboardRedraw(); } catch { }
}

function handleKeyDown(ev) {
  if (ev.defaultPrevented || ev.isComposing || ev.key === 'Process' || ev.keyCode === 229 ||
    isInteractiveKeyboardTarget(ev.target) ||
    document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return;
  // Video owns the keyboard while it is focused. In particular, frame-step
  // punctuation and YouTube-style shortcuts must never sound piano notes.
  if (topPadVideo.keyboardFocused || trackVideo.keyboardFocused) return;
  // Allow modifier shortcuts to pass through
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const code = ev.code;

  if (backboardViewMode === 'record-mode') {
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      ev.preventDefault();
      const delta = (code === 'ArrowRight') ? 1 : -1;
      if (qwertyLeftEndIndex == null) clampGroupIndices();
      if (qwertyLeftEndIndex != null) setGroupIndex('left', qwertyLeftEndIndex + delta);
      return;
    }
    if (code === 'ArrowUp' || code === 'ArrowDown') {
      ev.preventDefault();
      const delta = (code === 'ArrowUp') ? 1 : -1;
      if (qwertyRightStartIndex == null) clampGroupIndices();
      if (qwertyRightStartIndex != null) setGroupIndex('right', qwertyRightStartIndex + delta);
      return;
    }
  }

  // Prevent browser single-key shortcuts (e.g. Firefox quick find on Quote)
  if (code === 'Quote' && !CODE_TO_MIDI.has(code)) {
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
  // Spacebar controls sustain pedal
  if (code === 'Space') {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.repeat || sustainKeyDown) return;
    keyboardSpaceDown = true;
    sustainKeyDown = true;
    sustainPedalDown();
    return;
  }

  const midi = CODE_TO_MIDI.get(code);
  if (midi == null) return;

  // Prevent default browser actions for any mapped piano key (slash, find, scroll, etc.)
  ev.preventDefault();

  // Avoid repeats and track by code
  if (ev.repeat) return;
  if (downCodes.has(code)) return;
  downCodes.add(code);

  // IMPORTANT: latch MIDI by `code` so keyup releases the same note regardless of layout/modifiers
  const m = Number(midi);
  codeToMidiDown.set(code, m);

  // Track active MIDI notes by number
  activeNoteSet.add(m);
  noteOn(m);
}

function handleKeyUp(ev) {
  const code = ev.code;
  if (code === 'Space') {
    if (!keyboardSpaceDown) return;
    ev.preventDefault();
    ev.stopPropagation();
    keyboardSpaceDown = false;
    sustainKeyDown = false;
    sustainPedalUp();
    return;
  }
  // ALWAYS release by the latched value, not by recomputing from key/code
  const m = codeToMidiDown.get(code);
  if (m == null) return;

  ev.preventDefault();

  downCodes.delete(code);
  codeToMidiDown.delete(code);
  activeNoteSet.delete(m);
  noteOff(m);
}

function allNotesOff() {
  for (const m of Array.from(activeNoteSet)) {
    try { noteOff(m); } catch { }
  }
  activeNoteSet.clear();
  downCodes.clear();
  codeToMidiDown.clear();
}

// Panic: stop audio and visuals for all sources (keyboard, pointer, samples, oscillators)
function panicAllNotes() {
  try { NoteEngine.panic(); } catch { }
  try { allNotesOff(); } catch { }
  try {
    if (pointerDownInfo) {
      try {
        const midiToStop = (pointerDownInfo.lastMidi != null) ? pointerDownInfo.lastMidi : pointerDownInfo.midiNum;
        if (midiToStop != null) NoteEngine.noteOff(midiToStop);
        if (pointerDownInfo.glowApplied) applyKeyGlow(pointerDownInfo.mesh, pointerDownInfo.midiNum, false);
      } catch { }
    }
    pointerDownInfo = null;
  } catch { }
  try { if (typeof pendingPlayTimer !== 'undefined' && pendingPlayTimer) { clearTimeout(pendingPlayTimer); pendingPlayTimer = null; } } catch { }
  try { requestBackboardRedraw(); } catch { }
}

window.addEventListener('keydown', handleKeyDown, { capture: true, passive: false });
window.addEventListener('syncOffsetChanged', onMusicSyncOffsetChanged);
const onMusicCameraGestureStart = () => { topPadVideo.ui?.setCameraGestureActive?.(true); trackVideo.ui?.setCameraGestureActive?.(true); };
const onMusicCameraGestureEnd = () => { topPadVideo.ui?.setCameraGestureActive?.(false); trackVideo.ui?.setCameraGestureActive?.(false); };
controls.addEventListener('start', onMusicCameraGestureStart);
controls.addEventListener('end', onMusicCameraGestureEnd);
window.addEventListener('keyup', handleKeyUp, { capture: true, passive: false });
window.addEventListener('blur', panicAllNotes);
document.addEventListener('visibilitychange', () => { if (document.hidden) panicAllNotes(); });

if (document.readyState === 'complete') loadDefaultInstrument();
else window.addEventListener('load', loadDefaultInstrument, { once: true });
