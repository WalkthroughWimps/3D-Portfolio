/* Rebuild the exported active timeline in an empty sequence of a different project.
   This deliberately stops rather than approximating unsupported edits. */
(function () {
    var TICKS_PER_SECOND = 254016000000;
    var report = { status: "preflight", inserted: 0, checked: 0, warnings: [], errors: [] };
    function fail(message) { report.errors.push(message); }
    function same(a, b) { return String(a || "").toLowerCase() === String(b || "").toLowerCase(); }
    function approximately(a, b, tolerance) { return isFinite(a) && isFinite(b) && Math.abs(a - b) <= tolerance; }
    function timeSeconds(time) { return time && typeof time.seconds === "number" ? time.seconds : NaN; }
    function allClips(sequence) {
        var list = [], types = ["video", "audio"], t, i, j, tracks;
        for (t = 0; t < types.length; t++) {
            tracks = sequence.tracks[types[t]];
            for (i = 0; i < tracks.length; i++) {
                for (j = 0; j < tracks[i].clips.length; j++) { list.push(tracks[i].clips[j]); }
            }
        }
        list.sort(function (a, b) {
            return a.start.seconds - b.start.seconds || a.trackIndex - b.trackIndex || a.clipIndex - b.clipIndex;
        });
        return list;
    }
    function findItem(bin, path) {
        var children = bin.children, i, child, found, mediaPath;
        if (!children) { return null; }
        for (i = 0; i < children.numItems; i++) {
            child = children[i];
            mediaPath = "";
            try { mediaPath = child.getMediaPath(); } catch (ignored) {}
            if (same(mediaPath, path)) { return child; }
            if (child.children) {
                found = findItem(child, path);
                if (found) { return found; }
            }
        }
        return null;
    }
    function writeReport(manifestFile) {
        var file = new File(manifestFile.parent.fsName + "/sunil-rebuild-report.json");
        try {
            file.encoding = "UTF-8";
            if (!file.open("w")) { throw new Error("Cannot open report file"); }
            file.write(JSON.stringify(report, null, 2));
            file.close();
            return file.fsName;
        } catch (error) {
            try { file.close(); } catch (ignored) {}
            return "Report write failed: " + error;
        }
    }
    function verifyClip(track, previousCount, spec, tolerance) {
        var clips = track.clips, i, item, candidate = null;
        if (clips.numItems !== previousCount + 1) {
            fail("Clip count changed unexpectedly on " + spec.trackType + (spec.trackIndex + 1) +
                 ": expected " + (previousCount + 1) + ", found " + clips.numItems);
            return;
        }
        for (i = 0; i < clips.numItems; i++) {
            item = clips[i];
            if (approximately(Number(item.start.seconds), spec.start.seconds, tolerance)) { candidate = item; break; }
        }
        if (!candidate) { fail("Inserted clip not found at " + spec.start.seconds + "s"); return; }
        var checks = [
            ["start", candidate.start, spec.start], ["end", candidate.end, spec.end],
            ["source in", candidate.inPoint, spec.sourceIn], ["source out", candidate.outPoint, spec.sourceOut]
        ];
        for (i = 0; i < checks.length; i++) {
            if (!approximately(Number(checks[i][1].seconds), checks[i][2].seconds, tolerance)) {
                fail(spec.trackType + (spec.trackIndex + 1) + " " + spec.sourceName +
                     ": " + checks[i][0] + " mismatch, expected " + checks[i][2].seconds +
                     "s, found " + checks[i][1].seconds + "s");
            }
        }
        if (!same(candidate.projectItem.getMediaPath(), spec.sourcePath)) {
            fail("Source path mismatch for " + spec.sourceName);
        }
        report.checked++;
    }
    var manifestFile = File.openDialog("Choose sunil-timeline.json", "JSON:*.json");
    if (!manifestFile) { return; }
    var manifest = null;
    try {
        if (typeof JSON === "undefined" || !JSON.parse || !JSON.stringify) { throw new Error("JSON support unavailable."); }
        manifestFile.encoding = "UTF-8";
        if (!manifestFile.open("r")) { throw new Error("Cannot read manifest."); }
        manifest = JSON.parse(manifestFile.read());
        manifestFile.close();
    } catch (readError) {
        try { manifestFile.close(); } catch (ignoredClose) {}
        alert("Could not read manifest: " + readError);
        return;
    }
    try {
        if (manifest.schemaVersion !== 1 || manifest.kind !== "premiere-timeline" || !manifest.sequence) {
            throw new Error("Unsupported or incomplete manifest schema.");
        }
        if (!manifest.scanComplete || (manifest.errors && manifest.errors.length)) {
            throw new Error("Export did not complete the project scan. Re-export before rebuilding.");
        }
        if (!app.project || !app.project.activeSequence) {
            throw new Error("Open a separate clean Premiere project with an empty target sequence first.");
        }
        if (same(app.project.path, manifest.project.path) || !app.project.path) {
            throw new Error("Save and open a different clean project first. The original project must stay untouched.");
        }
        var target = app.project.activeSequence;
        if (!same(target.name, manifest.sequence.name)) {
            report.warnings.push("Target sequence name differs from source; check sequence settings manually.");
        }
        report.warnings.push("Effects, effect keyframes, linked groups, audio mixing, and non-frame-size sequence settings are not reconstructed; compare the result manually.");
        var sourceFps = Number(manifest.sequence.frameRate);
        var targetFps = TICKS_PER_SECOND / Number(target.timebase);
        if (!approximately(sourceFps, targetFps, 0.0001) ||
            Number(target.frameSizeHorizontal) !== Number(manifest.sequence.width) ||
            Number(target.frameSizeVertical) !== Number(manifest.sequence.height)) {
            throw new Error("Target frame rate or frame size differs from source. Create a matching empty sequence.");
        }
        var types = ["video", "audio"], t, i, collection, required;
        for (t = 0; t < types.length; t++) {
            collection = types[t] === "video" ? target.videoTracks : target.audioTracks;
            required = manifest.sequence.tracks[types[t]].length;
            if (collection.numTracks < required) {
                fail("Target needs at least " + required + " " + types[t] + " tracks.");
            }
            for (i = 0; i < collection.numTracks; i++) {
                if (collection[i].clips.numItems) { fail("Target sequence is not empty: " + types[t] + " track " + (i + 1)); }
            }
        }
        var specs = allClips(manifest.sequence), spec, source, remap;
        for (i = 0; i < specs.length; i++) {
            spec = specs[i];
            if (spec.nestedSequenceId) { fail("Nested sequence cannot be rebuilt: " + spec.nestedSequenceName); }
            if (!spec.sourcePath || !(new File(spec.sourcePath)).exists) { fail("Missing source file: " + spec.sourcePath); }
            if (!spec.start || !spec.end || !spec.sourceIn || !spec.sourceOut) { fail("Missing timing for " + spec.sourceName); }
            if (!spec.speed || spec.speed.rate === null || spec.speed.reverse === null ||
                Math.abs(Number(spec.speed.rate) - 1) > 0.000001 || spec.speed.reverse) {
                fail("Unsupported speed/reverse for " + spec.sourceName);
            }
            remap = spec.speed ? spec.speed.remap : null;
            if (remap && remap.status === "keyframes-present") {
                fail("Time remapping keyframes cannot be recreated for " + spec.sourceName);
            } else if (!remap ||
                (remap.status !== "no-keyframes-observed" && remap.status !== "component-found")) {
                report.warnings.push("Time remapping cannot be excluded for " + spec.sourceName +
                                     " (" + (remap ? remap.status : "unknown") + ").");
            }
            if (spec.disabled) { fail("Disabled clip state is not rebuilt: " + spec.sourceName); }
        }
        if (manifest.sequence.tracks.video.length === 0 && manifest.sequence.tracks.audio.length === 0) {
            fail("Source sequence has no tracks.");
        }
        for (t = 0; t < types.length; t++) {
            required = manifest.sequence.tracks[types[t]];
            for (i = 0; i < required.length; i++) {
                if (required[i].transitionCount) { fail("Transitions are unsupported on " + types[t] + (i + 1)); }
            }
        }
        if (report.errors.length) { throw new Error("Preflight found " + report.errors.length + " blocker(s)."); }
        if (report.warnings.length && !confirm(
            "The rebuild has " + report.warnings.length + " accuracy warning(s), including effects and/or " +
            "unverified time remapping. It will place ordinary clips and check timings only. " +
            "Continue in this separate clean project?")) {
            throw new Error("User stopped at accuracy review.");
        }
        report.status = "building";
        var tolerance = 0.25 / sourceFps;
        for (i = 0; i < specs.length; i++) {
            spec = specs[i];
            source = findItem(app.project.rootItem, spec.sourcePath);
            if (!source) {
                if (!app.project.importFiles([spec.sourcePath], true, app.project.rootItem, false)) {
                    fail("Import failed: " + spec.sourcePath); break;
                }
                source = findItem(app.project.rootItem, spec.sourcePath);
                if (!source) { fail("Imported item not found: " + spec.sourcePath); break; }
            }
            var mediaType = spec.trackType === "video" ? 1 : 2;
            source.setInPoint(spec.sourceIn.seconds, mediaType);
            source.setOutPoint(spec.sourceOut.seconds, mediaType);
            var actualIn = source.getInPoint(), actualOut = source.getOutPoint(mediaType);
            if (!approximately(Number(actualIn.seconds), spec.sourceIn.seconds, tolerance) ||
                !approximately(Number(actualOut.seconds), spec.sourceOut.seconds, tolerance)) {
                fail("Premiere did not accept source trims for " + spec.sourceName + "; stopped before placement.");
                break;
            }
            var track = spec.trackType === "video" ? target.videoTracks[spec.trackIndex] : target.audioTracks[spec.trackIndex];
            var before = track.clips.numItems;
            track.overwriteClip(source, String(spec.start.ticks));
            report.inserted++;
            verifyClip(track, before, spec, tolerance);
            if (report.errors.length) { break; }
        }
        report.status = report.errors.length ? "incomplete-verify-in-target-project" : "placed-and-timing-verified";
    } catch (error) {
        fail(String(error));
        if (report.status === "preflight") { report.status = "blocked-before-change"; }
        else { report.status = "incomplete-verify-in-target-project"; }
    }
    var reportPath = writeReport(manifestFile);
    alert("Rebuild status: " + report.status + "\nInserted: " + report.inserted +
          "\nChecked: " + report.checked + "\nWarnings: " + report.warnings.length +
          "\nErrors: " + report.errors.length + "\nReport: " + reportPath +
          "\n\nReview the target sequence visually before using it.");
}());
