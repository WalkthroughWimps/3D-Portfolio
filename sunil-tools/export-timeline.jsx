/* Export an inventory of the active timeline and every project sequence.
   Run in Premiere Pro with Adobe ExtendScript Debugger (target: Premiere Pro).
   This script only reads the project and writes the chosen JSON file. */
(function () {
    var TICKS_PER_SECOND = 254016000000;
    var result = {
        schemaVersion: 1, kind: "premiere-timeline",
        exportedAt: (new Date()).toUTCString(),
        project: {}, activeSequenceId: null, sequence: null,
        sequenceCount: 0, sequencesScanned: [], sequences: [],
        media: [], scanComplete: false, warnings: [], errors: [],
        rebuildBlockers: []
    };
    var mediaByPath = {};
    var sequenceByNodeId = {};

    function safeString(value) { return value === undefined || value === null ? "" : String(value); }
    function issue(list, message) { list.push(message); }
    function timeValue(value) {
        if (!value) { return null; }
        return { seconds: Number(value.seconds), ticks: safeString(value.ticks) };
    }
    function mediaEntry(path, name, nodeId, sequenceId) {
        if (!path) { return; }
        var key = path.toLowerCase();
        var entry = mediaByPath[key];
        if (!entry) {
            entry = { path: path, name: name || "", projectItemNodeIds: [], referencedBySequenceIds: [] };
            mediaByPath[key] = entry;
            result.media.push(entry);
        }
        if (nodeId) {
            var exists = false, i;
            for (i = 0; i < entry.projectItemNodeIds.length; i++) {
                if (entry.projectItemNodeIds[i] === nodeId) { exists = true; break; }
            }
            if (!exists) { entry.projectItemNodeIds.push(nodeId); }
        }
        if (sequenceId) {
            var found = false, j;
            for (j = 0; j < entry.referencedBySequenceIds.length; j++) {
                if (entry.referencedBySequenceIds[j] === sequenceId) { found = true; break; }
            }
            if (!found) { entry.referencedBySequenceIds.push(sequenceId); }
        }
    }
    function inspectRemap(item) {
        var state = { status: "unverifiable", keyframeCount: null };
        try {
            var components = item.components, i, j;
            if (!components) { return state; }
            for (i = 0; i < components.numItems; i++) {
                var component = components[i];
                var label = safeString(component.matchName) + " " + safeString(component.displayName);
                if (!/time\s*remap/i.test(label)) { continue; }
                state.status = "component-found";
                state.keyframeCount = 0;
                var properties = component.properties;
                for (j = 0; properties && j < properties.numItems; j++) {
                    var property = properties[j];
                    if (property.isTimeVarying && property.isTimeVarying()) {
                        var keys = property.getKeys ? property.getKeys() : null;
                        if (!keys || typeof keys.length !== "number") {
                            state.status = "unverifiable";
                            state.keyframeCount = null;
                            return state;
                        }
                        state.keyframeCount += keys.length;
                    }
                }
                state.status = state.keyframeCount > 0 ? "keyframes-present" : "no-keyframes-observed";
                return state;
            }
        } catch (error) { state.status = "inspection-error: " + error; }
        return state;
    }
    function scanClip(item, type, trackIndex, clipIndex, sequenceId) {
        var source = item.projectItem;
        var nodeId = source ? safeString(source.nodeId) : "";
        var path = "", sourceName = source ? safeString(source.name) : "";
        var nested = sequenceByNodeId[nodeId] || null;
        if (source && !nested) {
            try { path = safeString(source.getMediaPath()); } catch (ignored) {}
        }
        var rate = null, reverse = null;
        try { if (item.getSpeed) { rate = Number(item.getSpeed()); } } catch (ignoredSpeed) {}
        try { if (item.isSpeedReversed) { reverse = !!item.isSpeedReversed(); } } catch (ignoredReverse) {}
        if (rate !== null && !isFinite(rate)) { rate = null; }
        var clip = {
            trackType: type, trackIndex: trackIndex, clipIndex: clipIndex,
            name: safeString(item.name), sourceName: sourceName,
            sourceProjectItemNodeId: nodeId, sourcePath: path || null,
            nestedSequenceId: nested ? nested.id : null,
            nestedSequenceName: nested ? nested.name : null,
            start: timeValue(item.start), end: timeValue(item.end),
            sourceIn: timeValue(item.inPoint), sourceOut: timeValue(item.outPoint),
            speed: { rate: rate, reverse: reverse, remap: inspectRemap(item) },
            disabled: !!item.disabled
        };
        if (path) { mediaEntry(path, sourceName, nodeId, sequenceId); }
        var where = "Sequence " + sequenceId + " " + type + (trackIndex + 1) + " clip " + (clipIndex + 1);
        if (nested) { issue(result.rebuildBlockers, where + ": nested sequence requires manual reconstruction."); }
        if (!path && !nested) {
            issue(result.rebuildBlockers, where + ": source has no atomic media path.");
            issue(result.warnings, where + ": source path unavailable; this asset cannot be staged.");
        }
        if (rate === null || reverse === null) { issue(result.rebuildBlockers, where + ": speed or reverse state unavailable."); }
        else if (Math.abs(rate - 1) > 0.000001 || reverse) { issue(result.rebuildBlockers, where + ": speed/reverse cannot be recreated by this script."); }
        if (clip.speed.remap.status === "keyframes-present") {
            issue(result.rebuildBlockers, where + ": time remapping keyframes cannot be recreated.");
        }
        return clip;
    }
    function scanTracks(collection, type, sequenceId) {
        var tracks = [], i, j;
        if (!collection || typeof collection.numTracks !== "number") { throw new Error(type + " tracks unavailable"); }
        for (i = 0; i < collection.numTracks; i++) {
            var track = collection[i];
            var record = { index: i, name: safeString(track.name), clips: [], transitionCount: 0 };
            if (!track || !track.clips || typeof track.clips.numItems !== "number") { throw new Error(type + " track " + i + " unavailable"); }
            for (j = 0; j < track.clips.numItems; j++) {
                record.clips.push(scanClip(track.clips[j], type, i, j, sequenceId));
            }
            try { record.transitionCount = track.transitions ? track.transitions.numItems : 0; } catch (ignored) {}
            if (record.transitionCount) {
                issue(result.rebuildBlockers, "Sequence " + sequenceId + " " + type + (i + 1) + ": transitions are not recreated.");
            }
            tracks.push(record);
        }
        return tracks;
    }
    function scanSequence(sequence) {
        var id = safeString(sequence.sequenceID);
        var ticksPerFrame = safeString(sequence.timebase);
        var fps = Number(ticksPerFrame) ? TICKS_PER_SECOND / Number(ticksPerFrame) : null;
        var record = {
            id: id, name: safeString(sequence.name),
            projectItemNodeId: sequence.projectItem ? safeString(sequence.projectItem.nodeId) : null,
            frameRate: fps, ticksPerFrame: ticksPerFrame,
            width: Number(sequence.frameSizeHorizontal), height: Number(sequence.frameSizeVertical),
            tracks: { video: [], audio: [] }
        };
        record.tracks.video = scanTracks(sequence.videoTracks, "video", id);
        record.tracks.audio = scanTracks(sequence.audioTracks, "audio", id);
        return record;
    }
    function scanBin(item) {
        var children = item.children;
        if (!children) { return; }
        var i;
        for (i = 0; i < children.numItems; i++) {
            var child = children[i];
            if (!child) { throw new Error("Null project item in bin"); }
            if (child.children && child.children.numItems > 0) { scanBin(child); }
            var nodeId = safeString(child.nodeId);
            if (sequenceByNodeId[nodeId]) { continue; }
            var path = "";
            try { path = safeString(child.getMediaPath()); } catch (ignored) {}
            if (path) { mediaEntry(path, safeString(child.name), nodeId, null); }
        }
    }
    try {
        if (!app.project || !app.project.activeSequence) { throw new Error("Open a project and activate the original timeline first."); }
        if (typeof JSON === "undefined" || !JSON.stringify) { throw new Error("JSON.stringify unavailable in this ExtendScript host."); }
        var project = app.project;
        result.project = { name: safeString(project.name), path: safeString(project.path) };
        result.activeSequenceId = safeString(project.activeSequence.sequenceID);
        result.sequenceCount = project.sequences.numSequences;
        var i, seq;
        for (i = 0; i < result.sequenceCount; i++) {
            seq = project.sequences[i];
            if (!seq) { throw new Error("Sequence " + i + " inaccessible"); }
            if (seq.projectItem) {
                sequenceByNodeId[safeString(seq.projectItem.nodeId)] = { id: safeString(seq.sequenceID), name: safeString(seq.name) };
            }
        }
        for (i = 0; i < result.sequenceCount; i++) {
            seq = project.sequences[i];
            var record = scanSequence(seq);
            result.sequences.push(record);
            result.sequencesScanned.push(record.id);
            if (record.id === result.activeSequenceId) { result.sequence = record; }
        }
        if (!result.sequence) { throw new Error("Active sequence was not found in the project sequence collection."); }
        scanBin(project.rootItem);
        result.scanComplete = result.sequencesScanned.length === result.sequenceCount && result.errors.length === 0;
    } catch (error) {
        issue(result.errors, String(error));
        result.scanComplete = false;
    }
    var file = File.saveDialog("Save Premiere timeline manifest as sunil-timeline.json", "JSON:*.json");
    if (!file) { return; }
    try {
        file.encoding = "UTF-8";
        if (!file.open("w")) { throw new Error("Cannot open output file: " + file.fsName); }
        file.write(JSON.stringify(result, null, 2));
        file.close();
        alert("Timeline manifest saved to:\n" + file.fsName + "\n\nAll sequences scanned: " + result.scanComplete +
              "\nWarnings: " + result.warnings.length + "\nErrors: " + result.errors.length +
              "\nRebuild blockers: " + result.rebuildBlockers.length);
    } catch (writeError) {
        try { file.close(); } catch (ignoredClose) {}
        alert("Could not write manifest: " + writeError);
    }
}());
