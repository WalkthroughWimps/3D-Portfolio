import {getSharedSettings} from '../../../_7-shared-scripts/core/settings.js';
import {initPanelShell} from '../../../debug/panel-shell.js';
import {FINISHES, GEAR_STYLES, readFinishes} from './gear-appearance.js';

const kinds = ['hour', 'minute', 'second'];
const field = key => `about.clock.${key}`;
const slider = (kind, key, label, min, max, step) => `<label>${label} <output data-clock-value="${kind}${key}"></output><input data-setting="${field(`${kind}${key}`)}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${kind} hand ${label.toLowerCase()}"></label>`;
const styles = [['baton','Baton'],['tapered','Tapered'],['skeleton','Skeleton'],['slim-arrow','Slim arrow · modern'],['chevron','Chevron · modern'],['art-deco','Art deco · vintage'],['spade','Spade · ornate'],['breguet','Breguet · vintage'],['rocket','Rocket split arrow · futuristic']];

/** Face-owned settings content; backing switches remain pinned by the shell. */
export function createClockControls({onChange, onFocus, secondsLocked = false} = {}) {
  const store = getSharedSettings(), events = new AbortController();
  const root = document.createElement('div'); root.className = 'clock-settings';
  root.innerHTML = `<input type="hidden" data-setting="${field('gearFinishes')}"><section class="clock-settings-intro"><h3>Clock time</h3><p data-clock-time></p><p data-clock-announcement class="clock-visually-hidden" role="status" aria-live="polite"></p><div class="clock-actions"><button type="button" data-clock-focus>Focus clock</button></div><p>Hands and the seconds ring show your computer time.</p></section>
    ${secondsLocked ? `<section class="clock-gear-settings"><h3>Gear motion and finish</h3><label>Gear speed <select data-setting="${field('gearSpeed')}"><option value="1">Real time · 1×</option><option value="30">Calm · 30×</option><option value="60">Display · 60×</option><option value="120">Lively · 120×</option><option value="150">Lively · 150×</option></select></label><p data-clock-motion></p><p>The small drive spins the visible gear train at the selected speed. The gears are decorative; all hands follow computer time, and the seconds ring is synchronized separately because the exported gear ratios do not produce a one-minute output.</p><label>Finish target <select data-clock-gear-target><option value="all">All gears</option><option value="clock-drive">Rear drive</option>${Array.from({length: 9}, (_, i) => `<option value="clock-minute-${i + 1}">Minute spiral ${i + 1}</option>`).join('')}${Array.from({length: 6}, (_, i) => `<option value="clock-second-${i + 1}">Second spiral ${i + 1}</option>`).join('')}<option value="clock-ring">Seconds ring</option></select></label><label>Gear appearance <select data-clock-gear-preset><option value="brass">Brass</option><option value="steel">Brushed steel</option><option value="copper">Copper</option><option value="antique">Antique dark</option><option value="glass-clear">Clear glass</option><option value="glass-cloudy">Cloudy glass</option><option value="glass-frosted">Frosted glass</option><option value="custom">Custom</option></select></label><label>Gear face style <select data-clock-gear-style>${GEAR_STYLES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label><p>Cutout styles keep the authored toothed rim and replace the old spokes with a full-thickness center plate. The openings pass through the plate; the seconds ring and glass pane stay untouched.</p><label>Color <input type="color" data-clock-gear-color></label><div data-clock-metal-controls><label>Metalness <output data-clock-metal-value></output><input type="range" min="0" max="1" step=".01" data-clock-gear-metalness></label><label>Roughness <output data-clock-rough-value></output><input type="range" min="0" max="1" step=".01" data-clock-gear-roughness></label></div><div data-clock-glass-controls hidden><label>Transparency <output data-clock-glass-value="transparency"></output><input type="range" min="0" max="98" step="1" data-clock-glass-field="transparency"></label><label>Cloudiness <output data-clock-glass-value="cloudiness"></output><input type="range" min="0" max="100" step="1" data-clock-glass-field="cloudiness"></label><label>Polish <output data-clock-glass-value="polish"></output><input type="range" min="0" max="100" step="1" data-clock-glass-field="polish"></label><label>Side material <select data-clock-glass-field="sideFinish"><option value="none">None</option><option value="brass">Brass</option><option value="steel">Steel</option><option value="copper">Copper</option></select></label><label>Side band depth <output data-clock-glass-value="sideDepth"></output><input type="range" min="0" max="45" step="1" data-clock-glass-field="sideDepth"></label><p>Metal follows the preserved tooth walls and the new cutout walls. Side band depth applies to authored gears.</p></div><button type="button" data-clock-clear-override>Clear this gear’s override</button></section>` : ''}
    <section><h3>Seconds groove</h3><label><input type="checkbox" data-setting="${field('showGroove')}"> Show groove</label><label>Groove color <input type="color" data-setting="${field('grooveColor')}"></label></section>
    <section class="clock-spiral-settings"><h3>Backing spiral</h3><p>The colored paths follow the curved backing. At 1/60 turn per second, they match the seconds hand.</p>
      <label>Number of spirals <output></output><input type="range" min="2" max="10" step="1" data-setting="${field('spiralCount')}" aria-label="Number of backing spirals"></label>
      <label>Turn count mode <select data-setting="${field('spiralTurnsMode')}" aria-label="Spiral turn count mode"><option value="together">Together</option><option value="independent">Separately</option></select></label>
      <div data-clock-turns-shared><label>Spiral turns <output></output><input type="range" min=".5" max="3" step=".05" data-setting="${field('spiralTurns')}" aria-label="Shared spiral turns"></label></div>
      <div data-clock-turns-independent hidden><label>Blue spiral turns <output></output><input type="range" min=".5" max="3" step=".05" data-setting="${field('blueSpiralTurns')}" aria-label="Blue spiral turns"></label><label>Green spiral turns <output></output><input type="range" min=".5" max="3" step=".05" data-setting="${field('greenSpiralTurns')}" aria-label="Green spiral turns"></label></div>
      <label>Color mode <select data-setting="${field('spiralColorsMode')}" aria-label="Spiral color mode"><option value="together">Together</option><option value="independent">Separately</option></select></label>
      <div data-clock-colors-shared><label>Shared spiral color <input type="color" data-setting="${field('spiralColor')}" aria-label="Shared spiral color"></label></div>
      <div data-clock-colors-independent hidden><label>Blue spiral color <input type="color" data-setting="${field('blueSpiralColor')}" aria-label="Blue spiral color"></label><label>Green spiral color <input type="color" data-setting="${field('greenSpiralColor')}" aria-label="Green spiral color"></label></div>
      <label>Rotation mode <select data-setting="${field('spiralRotationMode')}" aria-label="Spiral rotation mode"><option value="together">Together</option><option value="independent">Separately</option></select></label>
      <div data-clock-rotation-shared><label>Direction <select data-setting="${field('spiralRotationDirection')}" aria-label="Shared spiral rotation direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Growth direction <select data-setting="${field('spiralGrowthDirection')}" aria-label="Shared spiral growth direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Speed (turns/s) <output></output><input type="range" min="0" max=".25" step="any" data-setting="${field('spiralRotationSpeed')}" aria-label="Shared spiral rotation speed"></label></div>
      <div data-clock-rotation-independent hidden><h4>Blue spiral</h4><label>Direction <select data-setting="${field('blueSpiralRotationDirection')}" aria-label="Blue spiral rotation direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Growth direction <select data-setting="${field('blueSpiralGrowthDirection')}" aria-label="Blue spiral growth direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Speed (turns/s) <output></output><input type="range" min="0" max=".25" step="any" data-setting="${field('blueSpiralRotationSpeed')}" aria-label="Blue spiral rotation speed"></label><h4>Green spiral</h4><label>Direction <select data-setting="${field('greenSpiralRotationDirection')}" aria-label="Green spiral rotation direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Growth direction <select data-setting="${field('greenSpiralGrowthDirection')}" aria-label="Green spiral growth direction"><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select></label><label>Speed (turns/s) <output></output><input type="range" min="0" max=".25" step="any" data-setting="${field('greenSpiralRotationSpeed')}" aria-label="Green spiral rotation speed"></label></div>
    </section>
    ${kinds.map((kind, i) => `<section><h3>${kind[0].toUpperCase() + kind.slice(1)} hand</h3><label><input type="checkbox" data-setting="${field(`${kind}Visible`)}"> Show ${kind} hand</label><label>Style <select data-setting="${field(`${kind}Style`)}">${styles.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>${slider(kind, 'Length', 'Length', i === 2 ? .04 : i === 1 ? .45 : .18, i === 2 ? .55 : i === 1 ? .82 : .7, .01)}${slider(kind, 'Girth', 'Girth', .008, .07, .002)}<label>Color <input type="color" data-setting="${field(`${kind}Color`)}"></label>${kind === 'minute' && secondsLocked ? '<p>The minute hand begins beyond the hour hand, leaving its inner reach clear.</p>' : ''}</section>`).join('')}
    <button type="button" data-clock-reset-hands>Reset hands</button>`;
  const unregister = initPanelShell().registerContext('clock', 'Clock', root);
  const fields = [...root.querySelectorAll('[data-setting]')];
  const target = root.querySelector('[data-clock-gear-target]');
  const gearControl = key => root.querySelector(`[data-clock-gear-${key}]`);
  function showFinish() {
    if (!target) return;
    const entries = readFinishes(store.get().about.clock.gearFinishes);
    const entry = entries[target.value] || (target.value !== 'all' && entries.all) || {preset: 'glass-cloudy'};
    const preset = FINISHES[entry.preset] || FINISHES.brass;
    gearControl('preset').value = entry.preset;
    gearControl('style').value = target.value === 'clock-ring' ? 'solid' : entry.gearStyle === 'authored' || !entry.gearStyle ? 'solid' : entry.gearStyle;
    gearControl('style').disabled = target.value === 'clock-ring';
    root.querySelector('[data-clock-glass-field="sideDepth"]').disabled = target.value === 'clock-ring';
    gearControl('color').value = entry.color || preset.color;
    gearControl('metalness').value = entry.metalness ?? preset.metalness;
    gearControl('roughness').value = entry.roughness ?? preset.roughness;
    const glass = String(entry.preset).startsWith('glass-'), glassControls = root.querySelector('[data-clock-glass-controls]');
    glassControls.hidden = !glass;
    root.querySelector('[data-clock-metal-controls]').hidden = glass;
    for (const key of ['transparency', 'cloudiness', 'polish', 'sideDepth']) {
      const value = entry[key] ?? preset[key] ?? (key === 'sideDepth' ? .15 : key === 'transparency' ? .88 : .2);
      const input = glassControls.querySelector(`[data-clock-glass-field="${key}"]`);
      input.value = String(Math.round(value * 100));
      glassControls.querySelector(`[data-clock-glass-value="${key}"]`).value = `${Math.round(value * 100)}%`;
    }
    glassControls.querySelector('[data-clock-glass-field="sideFinish"]').value = entry.sideFinish || preset.sideFinish || 'steel';
    root.querySelector('[data-clock-metal-value]').value = gearControl('metalness').value;
    root.querySelector('[data-clock-rough-value]').value = gearControl('roughness').value;
    root.querySelector('[data-clock-clear-override]').hidden = target.value === 'all' || !entries[target.value];
  }
  function setFinish(value) {
    const entries = readFinishes(store.get().about.clock.gearFinishes);
    if (target.value === 'all') {
      for (const key of Object.keys(entries)) delete entries[key];
      entries.all = value;
    } else entries[target.value] = value;
    store.patch({[field('gearFinishes')]: JSON.stringify(entries)});
  }
  function updateFinish(patch) {
    const entries = readFinishes(store.get().about.clock.gearFinishes);
    const current = entries[target.value] || (target.value !== 'all' && entries.all) || {preset: 'glass-cloudy'};
    setFinish({...current, ...patch});
  }
  const stop = store.subscribe(snapshot => {
    const settings = snapshot.about.clock;
    const minute = root.querySelector('[data-setting="about.clock.minuteLength"]');
    if (secondsLocked) minute.min = String(Number((settings.hourLength + .06).toFixed(3)));
    for (const control of fields) {
      const key = control.dataset.setting.split('.').at(-1), value = settings[key];
      if (control.type === 'checkbox') control.checked = Boolean(value);
      else control.value = String(value);
      const output = control.parentElement.querySelector('output');
      if (output) output.value = typeof value === 'number' ? value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : String(value);
    }
    root.querySelector('[data-clock-turns-independent]').hidden = settings.spiralTurnsMode !== 'independent';
    root.querySelector('[data-clock-turns-shared]').hidden = settings.spiralTurnsMode === 'independent';
    root.querySelector('[data-clock-colors-independent]').hidden = settings.spiralColorsMode !== 'independent';
    root.querySelector('[data-clock-colors-shared]').hidden = settings.spiralColorsMode === 'independent';
    root.querySelector('[data-clock-rotation-independent]').hidden = settings.spiralRotationMode !== 'independent';
    root.querySelector('[data-clock-rotation-shared]').hidden = settings.spiralRotationMode === 'independent';
    onChange?.(settings);
    showFinish();
  }, {immediate: true});
  root.addEventListener('input', event => {
    if (target && event.target.matches('[data-clock-gear-color], [data-clock-gear-metalness], [data-clock-gear-roughness]')) {
      updateFinish({
        ...(event.target.matches('[data-clock-gear-color]') ? {color: gearControl('color').value} : {}),
        ...(event.target.matches('[data-clock-gear-metalness]') ? {metalness: Number(gearControl('metalness').value)} : {}),
        ...(event.target.matches('[data-clock-gear-roughness]') ? {roughness: Number(gearControl('roughness').value)} : {})
      });
      return;
    }
    if (event.target.matches('[data-clock-glass-field]:not(select)')) {
      const key = event.target.dataset.clockGlassField;
      const value = event.target.type === 'range' ? Number(event.target.value) / 100 : event.target.value;
      const output = root.querySelector(`[data-clock-glass-value="${key}"]`);
      if (output) output.value = event.target.type === 'range' ? `${event.target.value}%` : value;
      updateFinish({[key]: value});
      return;
    }
    const control = event.target.closest('[data-setting]');
    if (!control || !root.contains(control)) return;
    const path = control.dataset.setting;
    const value = control.type === 'checkbox' ? control.checked : control.type === 'range' || path === field('gearSpeed') ? Number(control.value) : control.value;
    const current = store.get().about.clock;
    const linkedModes = {
      [field('spiralTurnsMode')]: ['spiralTurns', 'blueSpiralTurns', 'greenSpiralTurns'],
      [field('spiralColorsMode')]: ['spiralColor', 'blueSpiralColor', 'greenSpiralColor'],
      [field('spiralRotationMode')]: ['spiralRotation', 'blueSpiralRotation', 'greenSpiralRotation']
    };
    const modeValues = linkedModes[path];
    if (modeValues && value !== current[path.split('.').at(-1)]) {
      const [shared, blue, green] = modeValues, patch = {[path]: value};
      if (shared === 'spiralRotation') {
        if (value === 'independent') {
          for (const strand of [blue, green]) {
            patch[field(`${strand}Direction`)] = current[`${shared}Direction`];
            patch[field(`${strand}Speed`)] = current[`${shared}Speed`];
            patch[field(`${strand}GrowthDirection`)] = current.spiralGrowthDirection;
          }
        } else {
          patch[field(`${shared}Direction`)] = current[`${blue}Direction`];
          patch[field(`${shared}Speed`)] = current[`${blue}Speed`];
          patch[field('spiralGrowthDirection')] = current.blueSpiralGrowthDirection;
        }
      } else if (value === 'independent') {
        patch[field(blue)] = current[shared]; patch[field(green)] = current[shared];
      } else patch[field(shared)] = current[blue];
      store.patch(patch); return;
    }
    if (secondsLocked && path === field('hourLength')) {
      const current = store.get().about.clock.minuteLength, minimum = Number((value + .06).toFixed(3));
      store.patch({[path]: value, [field('minuteLength')]: Math.max(current, minimum)});
    } else if (secondsLocked && path === field('minuteLength')) {
      store.patch({[path]: Math.max(value, Number((store.get().about.clock.hourLength + .06).toFixed(3)))});
    } else store.patch({[path]: value});
  }, {signal: events.signal});
  root.addEventListener('change', event => {
    if (event.target === target) showFinish();
    if (event.target === gearControl('style')) updateFinish({gearStyle: gearControl('style').value});
    if (event.target === gearControl('preset')) {
      const chosen = gearControl('preset').value;
      const base = FINISHES[chosen] || {color: gearControl('color').value, metalness: Number(gearControl('metalness').value), roughness: Number(gearControl('roughness').value)};
      setFinish({preset: chosen, ...base});
    }
    if (event.target.matches('[data-clock-glass-field="sideFinish"]')) updateFinish({sideFinish: event.target.value});
  }, {signal: events.signal});
  root.addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-clock-focus')) onFocus?.();
    if (button.hasAttribute('data-clock-reset-hands')) store.reset(fields.filter(node => /(?:hour|minute|second)(?:Visible|Style|Length|Girth|Color)$/.test(node.dataset.setting)).map(node => node.dataset.setting));
    if (button.hasAttribute('data-clock-clear-override') && target) {
      const entries = readFinishes(store.get().about.clock.gearFinishes);
      delete entries[target.value]; store.patch({[field('gearFinishes')]: JSON.stringify(entries)});
    }
  }, {signal: events.signal});
  let lastSecond = null;
  return {root, show(date) {
    const second = Math.floor(date.getTime() / 1000);
    if (second !== lastSecond) {root.querySelector('[data-clock-time]').textContent = `Computer time: ${date.toLocaleTimeString()}`; lastSecond = second;}
  }, setContrast(value) {root.style.setProperty('--clock-contrast-strength', String(value));},
  showMotion(message) {const status = root.querySelector('[data-clock-motion]'); if (status) status.textContent = `Motion: ${message}`;},
  announce(message) {root.querySelector('[data-clock-announcement]').textContent = message;},
  dispose() {stop(); events.abort(); unregister(); root.remove();}};
}
