# Local media check and review organizer

`check-media.bat` runs `check-media.ps1` on Windows. It needs local `ffmpeg` and `ffprobe` executables on `PATH`. It does not upload media.

## Examples

```bat
check-media.bat -MediaRoot "D:\Video\Media"
check-media.bat -MediaRoot "D:\Video\Media" -Manifest "D:\Video\sunil-timeline.json" -StageUnused
check-media.bat -MediaRoot "D:\Video\Media" -Remux
```

With no manifest specified, it uses `sunil-tools\sunil-timeline.json` when present, then falls back to the repository's `timeline-extract.json`. The timeline extraction contains selected sequences only, so it is useful for integrity checks and reference hints but cannot prove that any file is unused. Unused staging is blocked for it.

The script checks supported audio/video files under the media folder recursively. For each file it runs `ffprobe`, then fully decodes audio/video streams with `ffmpeg`. Reports are CSV files in `sunil-tools\reports` by default (or `-OutputDirectory`). No action switches means report-only.

`-StageUnused` copies files missing from the manifest's path list into a timestamped sibling `*_unused-review_*` folder. It only runs when the manifest has `scanComplete: true`, at least one recognized path, empty `warnings` and `errors` arrays, and every declared `media[].path` resolves to a file inside the selected media folder. This intentionally conservative gate prevents partial scans or mismatched source folders from labeling media unused. Copies keep the source files and project links intact. Compare the CSV and review folder before doing anything with those copies.

`-Remux` creates stream-copy outputs in a timestamped sibling `*_remux-review_*` folder. It copies each eligible source into that folder's `_originals` directory first. Outputs have `.remuxed` added to their filename; source files are never replaced. Only files that probe and fully decode without errors are eligible, and each result receives a fresh probe/decode check. A remux can rewrite container metadata and packaging, but cannot repair damaged/unsupported decoded content; decode-error files are skipped and called out in the report. Review outputs before using them.

The script never deletes media, overwrites existing destinations, or changes Premiere project files. All review folders can be removed manually after review if no longer needed.
