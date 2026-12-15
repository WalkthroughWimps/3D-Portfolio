import { getSettingsArchive } from '../../_7-shared-scripts/panel-assembly/SettingsArchive.mjs';

const STORAGE_KEY = 'site.music.piano-intro-tester.v1';
const MIDI_MIN = 21;
const MIDI_MAX = 108;

export const DEFAULT_INTRO_SETTINGS = Object.freeze({
  timing: Object.freeze({ settle: 900, entrance: 1500, firstImpact: 180, leftExtend: 1800, leftRipple: 480, bounce: 420, rightExtend: 1700, ending: 900 }),
  tablet: Object.freeze({ startWidth: 0.44, endWidth: 0.91 }),
  clangs: Object.freeze({
    first: Object.freeze({ enabled: true, notes: Object.freeze([48, 55, 60, 64, 67]), duration: 0.85 }),
    left: Object.freeze({ enabled: true, notes: Object.freeze([36, 43, 48, 55, 60, 64, 67]), duration: 1.1 }),
    final: Object.freeze({ enabled: false, notes: Object.freeze([48, 55, 60, 64, 67, 72]), duration: 1.2 })
  }),
  ending: 'ascend',
  revealNotes: true,
  rippleNotes: true
});

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const finite = (value, fallback, min, max) => Number.isFinite(Number(value)) ? clamp(Number(value), min, max) : fallback;
const validNotes = value => [...new Set((Array.isArray(value) ? value : [])
  .map(Number).filter(n => Number.isInteger(n) && n >= MIDI_MIN && n <= MIDI_MAX))].sort((a, b) => a - b);

export function setPianoShape(root, side, amount) {
  const name = side === 'left' ? 'Left contraction' : side === 'right' ? 'Right contraction' : null;
  const value = Number(amount);
  if (!name || !Number.isFinite(value) || !root?.traverse) return 0;
  let changed = 0;
  root.traverse(object => {
    const index = object.morphTargetDictionary?.[name];
    if (Number.isInteger(index) && object.morphTargetInfluences && index < object.morphTargetInfluences.length) {
      object.morphTargetInfluences[index] = clamp(value, 0, 1);
      changed++;
    }
  });
  return changed;
}

export function mountPianoShapeControls(container, root, onChange = () => {}) {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.textContent = 'Piano shape';
  section.append(heading);
  const note = document.createElement('p');
  note.textContent = 'Adjust each side of the case; keys outside the case are hidden.';
  section.append(note);
  for (const side of ['left', 'right']) {
    const input = document.createElement('input');
    input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1'; input.value = '0';
    input.setAttribute('aria-label', `${side === 'left' ? 'Left' : 'Right'} side contraction`);
    const output = document.createElement('output'); output.textContent = '0%';
    input.addEventListener('input', () => {
      setPianoShape(root, side, Number(input.value) / 100);
      onChange();
      output.textContent = `${input.value}%`;
    });
    const label = document.createElement('label');
    label.append(document.createTextNode(`${side === 'left' ? 'Left' : 'Right'} side contraction `), input, output);
    section.append(label);
  }
  container.insertBefore(section, container.children[1] || null);
  section.dispatchEvent(new CustomEvent('settings-sections-refresh', { bubbles: true }));
  return () => section.remove();
}

export function normalizeIntroSettings(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  const timing = {};
  for (const [key, fallback] of Object.entries(DEFAULT_INTRO_SETTINGS.timing)) {
    timing[key] = finite(source.timing?.[key], fallback, 0, 10000);
  }
  const clangs = {};
  for (const [name, fallback] of Object.entries(DEFAULT_INTRO_SETTINGS.clangs)) {
    const supplied = source.clangs?.[name];
    clangs[name] = {
      enabled: typeof supplied?.enabled === 'boolean' ? supplied.enabled : fallback.enabled,
      notes: supplied?.notes === undefined ? [...fallback.notes] : validNotes(supplied.notes),
      duration: finite(supplied?.duration, fallback.duration, 0.05, 8)
    };
  }
  return {
    timing,
    tablet: {
      startWidth: finite(source.tablet?.startWidth, DEFAULT_INTRO_SETTINGS.tablet.startWidth, 0.1, 1.5),
      endWidth: finite(source.tablet?.endWidth, DEFAULT_INTRO_SETTINGS.tablet.endWidth, 0.1, 1.5)
    },
    clangs,
    ending: ['ascend', 'final-clang', 'none'].includes(source.ending) ? source.ending : DEFAULT_INTRO_SETTINGS.ending,
    revealNotes: typeof source.revealNotes === 'boolean' ? source.revealNotes : DEFAULT_INTRO_SETTINGS.revealNotes,
    rippleNotes: typeof source.rippleNotes === 'boolean' ? source.rippleNotes : DEFAULT_INTRO_SETTINGS.rippleNotes
  };
}

export function toggleClusterNote(settings, cluster, midi) {
  if (!Object.hasOwn(settings.clangs, cluster) || !Number.isInteger(midi) || midi < MIDI_MIN || midi > MIDI_MAX) return null;
  const notes = settings.clangs[cluster].notes;
  const selected = !notes.includes(midi);
  settings.clangs[cluster].notes = selected ? validNotes([...notes, midi]) : notes.filter(note => note !== midi);
  return selected;
}

export function loadIntroSettings(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage;
    return normalizeIntroSettings(JSON.parse(store?.getItem(STORAGE_KEY) || '{}'));
  }
  catch { return normalizeIntroSettings(); }
}

export function saveIntroSettings(settings, storage) {
  const next = normalizeIntroSettings(settings);
  try {
    const store = storage === undefined ? globalThis.localStorage : storage;
    store?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch { /* Keep working in memory. */ }
  return next;
}

function field(label, input) {
  const row = document.createElement('label');
  row.style.cssText = 'display:grid;gap:3px;margin:5px 0';
  row.append(document.createTextNode(label), input);
  return row;
}

function numberInput(value, min, max, step, onInput) {
  const input = document.createElement('input');
  input.type = 'number'; input.min = String(min); input.max = String(max); input.step = String(step);
  input.value = String(value); input.addEventListener('change', () => onInput(input.value));
  return input;
}

function checkbox(value, onInput) {
  const input = document.createElement('input');
  input.type = 'checkbox'; input.checked = value;
  input.addEventListener('change', () => onInput(input.checked));
  return input;
}

/** The tester owns keyboard hit detection and passes MIDI notes to toggleNote(). */
export function createPianoIntroConstructor({ shell = null, storage, settings = loadIntroSettings(storage), onChange = () => {}, onAudition = () => {}, archive = getSettingsArchive() } = {}) {
  let current = normalizeIntroSettings(settings);
  let selectedCluster = null;
  let disposed = false;
  const element = document.createElement('section');
  element.id = 'piano-intro-constructor';
  element.innerHTML = '<h2>Piano introduction</h2><p>Adjust the entrance, impacts, and key sounds. Use Replay in the tester to hear changes.</p>';
  const sections = new Map();
  const section = (title) => {
    const node = document.createElement('section');
    const heading = document.createElement('h3'); heading.textContent = title;
    node.append(heading); element.append(node); return node;
  };
  const timing = section('Timing');
  const timingLabels = { settle: 'Settle after load (ms)', entrance: 'Entrance (ms)', firstImpact: 'Top drop (ms)', leftExtend: 'Left extension (ms)', leftRipple: 'Left ripple (ms)', bounce: 'Bounce (ms)', rightExtend: 'Right extension (ms)', ending: 'Ending (ms)' };
  for (const [key, label] of Object.entries(timingLabels)) timing.append(field(label,
    numberInput(current.timing[key], 0, 10000, 10, value => update({ ...current, timing: { ...current.timing, [key]: value } }))));
  const notes = section('Key sounds');
  notes.append(field('Play notes when revealed', checkbox(current.revealNotes, value => update({ ...current, revealNotes: value }))));
  notes.append(field('Play notes in the left ripple', checkbox(current.rippleNotes, value => update({ ...current, rippleNotes: value }))));
  const ending = document.createElement('select');
  for (const [value, label] of [['ascend', 'Ascending left notes'], ['final-clang', 'Final clang'], ['none', 'No final sound']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; ending.append(option);
  }
  ending.value = current.ending;
  ending.addEventListener('change', () => update({ ...current, ending: ending.value }));
  notes.append(field('Ending', ending));
  const clangs = section('Clang clusters');
  for (const name of ['first', 'left', 'final']) {
    const box = document.createElement('div');
    box.style.cssText = 'border:1px solid #657283;border-radius:6px;padding:6px;margin:6px 0';
    const enabled = checkbox(current.clangs[name].enabled, value => update({ ...current, clangs: { ...current.clangs, [name]: { ...current.clangs[name], enabled: value } } }));
    box.append(field(`${name[0].toUpperCase()}${name.slice(1)} impact`, enabled));
    box.append(field('Duration (seconds)', numberInput(current.clangs[name].duration, 0.05, 8, 0.05, value => update({ ...current, clangs: { ...current.clangs, [name]: { ...current.clangs[name], duration: value } } }))));
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Choose notes on keyboard';
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => { selectedCluster = selectedCluster === name ? null : name; refreshEditButtons(); });
    const count = document.createElement('span'); count.style.marginLeft = '6px';
    box.append(button, count); clangs.append(box);
    sections.set(name, { button, count });
  }
  function refreshEditButtons() {
    for (const [name, { button, count }] of sections) {
      button.setAttribute('aria-pressed', String(selectedCluster === name));
      button.textContent = selectedCluster === name ? 'Stop choosing notes' : 'Choose notes on keyboard';
      count.textContent = `${current.clangs[name].notes.length} notes`;
    }
  }
  function update(value) {
    if (disposed) return;
    current = saveIntroSettings(value, storage);
    refreshEditButtons(); archive?.capture('music.piano-intro'); onChange(current);
    element.dispatchEvent(new CustomEvent('piano-intro-settings-change', { detail: current, bubbles: true }));
  }
  refreshEditButtons();
  const unregisterArchive = archive?.register('music.piano-intro', {
    page: 'music', read: () => current,
    validate: value => value && typeof value === 'object' && !Array.isArray(value) && JSON.stringify(value).length < 6000,
    apply: value => update(value)
  });
  const unregister = shell?.registerConstructorContext?.('piano', 'Piano', element);
  return {
    element,
    get settings() { return current; },
    get selectedCluster() { return selectedCluster; },
    setSettings(value) { update(value); },
    setEditCluster(value) { selectedCluster = value && Object.hasOwn(current.clangs, value) ? value : null; refreshEditButtons(); },
    toggleNote(midi) {
      if (!selectedCluster || disposed) return null;
      const next = normalizeIntroSettings(current);
      const selected = toggleClusterNote(next, selectedCluster, Number(midi));
      if (selected === null) return null;
      update(next); onAudition(Number(midi), selected); return selected;
    },
    dispose() { if (disposed) return; if (typeof unregisterArchive === 'function') unregisterArchive(); disposed = true; selectedCluster = null; if (typeof unregister === 'function') unregister(); element.remove(); }
  };
}
