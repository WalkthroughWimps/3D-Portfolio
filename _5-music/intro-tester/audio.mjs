// Sound cues for the isolated piano introduction tester. The visual timeline
// owns scheduling; this module only voices the notes requested at each event.
const DEFAULT_CLUSTERS = Object.freeze({
  first: [48, 55, 60, 64, 67],
  left: [36, 43, 48, 55, 60, 64, 67],
  final: [36, 48, 55, 60, 64, 67, 72]
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const validNotes = notes => [...new Set((Array.isArray(notes) ? notes : [])
  .map(Number).filter(note => Number.isInteger(note) && note >= 21 && note <= 108))].sort((a, b) => a - b);

export const INTRO_AUDIO_DEFAULTS = Object.freeze({
  enabled: true,
  volume: 0.45,
  waveform: 'triangle',
  noteDuration: 0.38,
  clangDuration: 1.15,
  clusters: DEFAULT_CLUSTERS
});

export function normalizeIntroAudioSettings(input = {}) {
  const clusters = Object.fromEntries(Object.entries(DEFAULT_CLUSTERS).map(([name, fallback]) =>
    [name, validNotes(input.clusters?.[name] ?? fallback)]));
  return {
    enabled: input.enabled !== false,
    volume: clamp(Number.isFinite(Number(input.volume)) ? Number(input.volume) : INTRO_AUDIO_DEFAULTS.volume, 0, 1),
    waveform: ['sine', 'triangle', 'square', 'sawtooth'].includes(input.waveform) ? input.waveform : INTRO_AUDIO_DEFAULTS.waveform,
    noteDuration: clamp(Number(input.noteDuration) || INTRO_AUDIO_DEFAULTS.noteDuration, 0.05, 5),
    clangDuration: clamp(Number(input.clangDuration) || INTRO_AUDIO_DEFAULTS.clangDuration, 0.05, 8),
    clusters
  };
}

export function createIntroAudio({ context = null, AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext, settings = {}, onState = () => {} } = {}) {
  let ctx = context;
  let ownContext = false;
  let config = normalizeIntroAudioSettings(settings);
  const voices = new Set();
  let disposed = false;

  function ensureContext() {
    if (disposed) return null;
    if (!ctx && AudioContextClass) { ctx = new AudioContextClass(); ownContext = true; }
    return ctx;
  }

  async function unlock() {
    const audio = ensureContext();
    if (!audio) { onState('unavailable'); return false; }
    try {
      if (audio.state === 'suspended') await audio.resume();
      const ready = audio.state === 'running';
      onState(ready ? 'ready' : 'blocked');
      return ready;
    } catch { onState('blocked'); return false; }
  }

  function noteOn(midi, { velocity = 0.65, duration = config.noteDuration, delay = 0 } = {}) {
    const audio = ensureContext();
    if (!config.enabled || !audio || audio.state !== 'running' || !Number.isInteger(midi) || midi < 21 || midi > 108) return false;
    const start = audio.currentTime + clamp(Number(delay) || 0, 0, 30);
    const end = start + clamp(Number(duration) || config.noteDuration, 0.05, 8);
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = config.waveform;
    osc.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), start);
    const peak = clamp(Number(velocity) || 0, 0, 1) * config.volume * 0.12;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(audio.destination);
    const voice = { osc, gain };
    voices.add(voice);
    osc.onended = () => { voices.delete(voice); osc.disconnect(); gain.disconnect(); };
    osc.start(start);
    osc.stop(end + 0.01);
    return true;
  }

  function cluster(name, { duration = config.clangDuration, spread = 0.035 } = {}) {
    const notes = config.clusters[name] || [];
    return notes.reduce((count, midi, index) => count + Number(noteOn(midi, {
      duration, delay: index * clamp(Number(spread) || 0, 0, 0.2), velocity: 0.8 / Math.sqrt(Math.max(1, notes.length / 4))
    })), 0);
  }

  function stop() {
    for (const { osc, gain } of voices) {
      try { osc.stop(); } catch { /* already stopped */ }
      try { osc.disconnect(); gain.disconnect(); } catch { /* already disconnected */ }
    }
    voices.clear();
  }

  return {
    unlock, noteOn, cluster, stop,
    setSettings(next) { config = normalizeIntroAudioSettings({ ...config, ...next, clusters: { ...config.clusters, ...next.clusters } }); return config; },
    get settings() { return config; },
    get state() { return ctx?.state || 'uninitialized'; },
    dispose() { if (disposed) return; disposed = true; stop(); if (ownContext) void ctx.close(); }
  };
}
