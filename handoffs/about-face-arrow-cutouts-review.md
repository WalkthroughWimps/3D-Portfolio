# About face arrows and iris-slot review packet

**Status:** unresolved; review-only handoff. The latest user screenshot still shows two Three.js `BufferGeometry.computeBoundingSphere()` errors reporting a NaN radius and an empty `position` attribute. The fancy arrows and the cabinet cutouts are still not visible. Do not mark this work accepted based on source syntax checks or the preview endpoint returning HTTP 200.

## Requested outcome

On the About Refs face:

1. Show both portrait arrow controls with the supplied curled-arrow appearance: light-blue metal body, recessed blue-gem details, and a small inset blue arrow. The outer blue stroke from the reference can be omitted.
2. Cut two real openings through the cabinet front under those buttons so their recessed faces are visible.
3. Cut a lower-arc slot through the cabinet face for the iris slider, with close backing and curved cut walls. Keep it aligned between the aperture trim and the blue text-glass frame.
4. Keep the black-stone twin-arrow slider cap with its red diamond frame and raised center ridge.
5. Remove all geometry warnings and preserve arrow and slider interaction.

## Latest evidence

- User screenshot: `codex-clipboard-12f15692-717d-4258-801d-d878b4db9424.png` (attached to the November 2 follow-up). It shows two console errors from `THREE.BufferGeometry.computeBoundingSphere()`: computed radius is `NaN`; `position` is likely to contain NaN; the displayed geometry objects have no attributes. The two error blocks have separate UUIDs.
- Earlier visual evidence: `codex-clipboard-66f347a0-f71b-40ba-b202-94376b270a25.png` shows the arrows and arc control missing while the cabinet face renders.
- Live review URL: <http://127.0.0.1:8878/_1-about/about.html?review=1>. The HTTP endpoint was confirmed as 200, but a fresh browser render after the last source changes has not been confirmed.

## Current source state to inspect

- `_1-about/faces/refs/cabinet.js` builds `buttonOpenings` and `sliderOpening`, passes them alongside `REFS_POCKET_IDS` openings to `frontGeometry`, and adds recess walls. The button contour points now use `{x, y}` after an earlier attempt used `{x, z}`. The arc slot is represented by two 33-point half-ellipse paths joined into one contour.
- `_1-about/faces/refs/face-operations.js` builds a polygon `ShapeGeometry` for each portrait arrow, dark gem seats, blue gems, and a smaller inset arrow. The slider cap is two extruded stone triangles with a red diamond frame and raised red ridge. `updateAppearance()` has a local aperture reference; this fixed an earlier `ReferenceError: iris is not defined` that had sent the cube to its text fallback.
- Both source files already contained unrelated or earlier uncommitted work before this review request. Preserve the current worktree; do not reset or clean it. Review the current diff before attributing any changes.

## Review questions

1. Identify the exact two empty `BufferGeometry` instances from their construction sites. Add temporary names or inspect the geometry creation path as needed; do not guess from the console message alone.
2. Determine whether the empty geometries come from `ShapeGeometry`, `ExtrudeGeometry`, contour triangulation, or another path. The earlier `x`/`z` versus `x`/`y` mismatch has been corrected, but the latest screenshot proves the NaN issue remains.
3. Check the cabinet opening contours against `frontGeometry()`'s `{x, y}` drawing-space contract and confirm that the resulting openings actually intersect the solid front. The aperture itself is already a larger opening, so verify the slider slot produces a visible, correctly aligned cut in the finished scene rather than only an additional contour within an existing void.
4. Recommend the smallest robust correction and the evidence needed to accept it. Keep this bounded to the requested Refs arrows and iris slot; do not expand into other Refs backlog or site architecture.

## Acceptance evidence

- The live About face loads in a fresh browser view with no `computeBoundingSphere` NaN/empty-attribute errors.
- Every newly generated geometry has a non-empty position attribute with finite values.
- Both visible buttons show the intended light-blue metal and blue inset details, with actual cabinet openings behind them.
- The lower arc is a visible cut slot through the cabinet front, with backing/walls aligned to the slider's track.
- The slider cap retains its black-stone dual arrows, red frame and center ridge, and the slider plus both portrait arrows remain operable.

## Scope boundary

This packet requests a focused diagnosis/review of the unresolved About Refs controls only. Existing separate Refs follow-ups and the wider site architecture program are outside this packet. No commit, push, publication or deployment is authorized.
