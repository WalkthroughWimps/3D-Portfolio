# Falling-note AE prototype data

`tools/music-after-effects-export.mjs` reads a Standard MIDI File and the Music page's `_5-music/piano_keymap.json`. Its output is a versioned JSON sidecar consumed by `tools/music-after-effects.jsx`.

## Schema version 1

- `source`: source MIDI path, format, PPQ, tempo map, and the score's first note-on time in source seconds.
- `geometry`: composition dimensions, the live renderer's 512 px backboard height and 1 second top-to-strike lead, plus the key-map path.
- `excerpt`: absolute score start/end, page-relative visual start/end, media-local origin, duration including pre/post-roll, frame rate, and selection summary.
- `notes[]`: stable ID, pitch, velocity, MIDI track/channel identity, page-relative onset/end/duration, live lane color, and note-bar `x`/`width` in composition pixels. `entrySec` and `exitSec` describe the live renderer's visible interval. `x` and `width` are derived from the existing key map and its white/black-key width rules.

All seconds in the `excerpt` and `notes` playback fields use the Music page's visual clock: the earliest MIDI note is zero, matching `startSec`/`endSec` produced by `buildPendingNotes`. The source timestamps remain represented by `firstNoteAbsoluteSec` and `absoluteStartSec`/`absoluteEndSec`, so future exports can map an excerpt to an audio position without modifying the original MIDI or audio.

The exporter uses MIDI tempo events and pairs repeated same-pitch/channel notes FIFO within their original track. It only accepts synchronous PPQ type 0/1 files. The comp begins at `mediaOriginVisualSec`; note expressions convert composition time back to the page's visual clock. The default comp is 4352×512 at 30 fps. The width comes from `SK_backboard_screen` in `assets/glb/toy-piano.glb`: its local bounds have a width/height aspect of about 8.4907, rounded by the existing canvas creation rule to the nearest 64-pixel multiple. Pass `--width` if the model or backboard setup changes.

Example:

```powershell
node tools/music-after-effects-export.mjs --midi midi/prepared/baby/baby-piano.mid --out _5-music/after-effects-prototype/baby-note-symbols.json
& 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe' -r tools/music-after-effects.jsx
ffmpeg -i _5-music/after-effects-prototype/output/baby-note-symbols.mov -an -c:v libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 -b:v 4M _5-music/after-effects-prototype/output/baby-note-symbols.webm
```

After Effects must permit scripts to write files for the JSX step to save the `.aep`, render the alpha intermediate, and write `output/render-status.json`. On the current workstation, the preference `Pref_SCRIPTING_FILE_NETWORK_SECURITY` is `0`, so application scripting was unable to complete those file operations. No `.aep`, `.mov`, or `.webm` should be treated as generated until the status file and media metadata verify them. The Music-page bridge is disabled by default; in a local or review page console, call `window.setMusicAfterEffectsPrototypeEnabled(true)` to try it after the WebM has been generated. It automatically falls back to the live renderer outside the selected section and pauses the hidden video when another track is selected.
