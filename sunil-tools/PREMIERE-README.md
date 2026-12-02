# Premiere timeline inventory and cautious rebuild

These two `.jsx` files use Premiere Pro's ExtendScript API. They do not move, delete, or rewrite media files. The export script reads the open project and writes a JSON manifest. The rebuild script modifies only the separate target Premiere project currently open in Premiere.

## Run the export

1. Open the original `.prproj` in Premiere Pro and make **Sunil Vid Complete** the active timeline if that is the montage you want to reconstruct. The export records whichever sequence is active, so check its name in the manifest before proceeding.
2. In VS Code, install or enable **Adobe ExtendScript Debugger** (the installed extension ID here is `adobe.extendscript-debug`). Open `export-timeline.jsx`, choose **Run and Debug**, select **ExtendScript**, and select the running **Premiere Pro** target. If VS Code asks for a launch configuration, use `type: "extendscript-debug"`, `request: "launch"`, `program: "${file}"`, and `stopOnEntry: false`. The debugger must target Premiere, not After Effects.
3. When prompted by the script, save the manifest as `sunil-tools/sunil-timeline.json`. Read the result alert. Inspect `scanComplete`, `warnings`, `errors`, and `rebuildBlockers` in the JSON.

The manifest contains the active sequence in `sequence`, all project sequences in `sequences`, and project bin media plus media referenced by every scanned timeline in `media[].path`. It records each clip's video/audio track, sequence start/end, source in/out in seconds and Premiere ticks, source project item ID and media path, nested sequence ID/name, speed multiplier, reverse state, and an attempted time remapping keyframe inspection. `scanComplete` is true only when the script reaches the end of the all-sequence and bin scan without an error. A complete scan is an inventory, not proof that every generated or dynamic asset has a usable file path.

## Run the rebuild

1. Keep the original project backed up. Create a **different, saved, clean Premiere project**. In it, create an **empty active sequence** with the original's frame rate, width, height, and at least as many video and audio tracks as `sequence.tracks` in the manifest. Check other sequence settings manually (audio sample rate, pixel aspect ratio, color management, and so on).
2. With the clean project active, use the same VS Code debugger procedure to run `rebuild-timeline.jsx` in Premiere Pro. Choose `sunil-timeline.json`.
3. The script checks prerequisites before importing. If a blocker exists, it writes `sunil-rebuild-report.json` beside the manifest and stops without changing the target project. For ordinary speed clips, it imports the needed media, sets source trims, places each clip on its recorded track at its recorded time, and checks its resulting start, end, in, out, and source path. It stops at the first mismatch and reports the target as incomplete. Do not use or save an incomplete rebuild as a finished edit.
4. Review the report and compare the target timeline against the original visually and by playback before relying on it. Save the target project only after review.

## Accuracy limits

- The rebuild **stops** for missing media, nested sequences, non-1x speed, reverse playback, known time remapping keyframes, disabled clips, transitions, incompatible target sequence dimensions/frame rate, missing tracks, or a nonempty target sequence. Nested sequences are nevertheless listed in the export, and all their component sequences are scanned separately when Premiere exposes them in `project.sequences`.
- Premiere's ExtendScript API does not provide a dependable, complete round trip for time remapping, effects, effect keyframes, audio mixing, linked clip groups, captions, graphics, synthetic media, proxies, multicamera state, sequence settings, or every source interpretation. An unverified remapping state triggers a separate confirmation and remains in the report. The script does not claim full project reconstruction.
- The source trim and track overwrite APIs have version dependent behavior and some public documentation is inconsistent on time argument units. The script checks the source trim before placing a clip and checks placed timings to one quarter of a frame. A mismatch is an incomplete rebuild, not a success.
- Paths in `media` are the original project paths. The rebuild script matches `sourcePath` exactly. Remux review files use different names and locations and are **not** a relink source for this script. If originals are moved, this rebuild will stop on missing paths. Re-export/revise paths with a verified mapping or relink in Premiere before trying again; do not assume a moved or remuxed path will resolve automatically.

## Manifest fields used by the batch helper

The media helper may use `sunil-timeline.json` only after confirming `schemaVersion: 1`, `scanComplete: true`, `sequenceCount === sequencesScanned.length`, no `errors` or `warnings`, and valid `media[].path` values. `rebuildBlockers` apply to timeline recreation; they do not by themselves prove that a source file is unused.

Reference: [Premiere Pro Scripting Guide](https://ppro-scripting.docsforadobe.dev/), especially the TrackItem, Track, ProjectItem, and Sequence API pages.
