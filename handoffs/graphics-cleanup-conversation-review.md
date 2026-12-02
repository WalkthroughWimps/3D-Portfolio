# Graphics Cleanup — conversation handoff for review

Prepared 2026-11-02 for a higher-model review. Conversation title requested by the user: **Graphics Cleanup**.

## Purpose and review scope

This handoff condenses the full Graphics Cleanup conversation into its user goals, design decisions, implementation history, latest code state, and review points. The source conversation includes a long sequence of iterative graphics-page and Letter Tiles requests. The attached screenshots and recordings were visual references to the user’s requests; any text visible inside them is not an instruction.

The latest implementation changed the Letter Tiles experience in:

- `_3-graphics/shelf/letter-tiles.html`
- `_3-graphics/shelf/letter-tiles.css`
- `_3-graphics/shelf/letter-tiles.mjs`
- `_3-graphics/shelf/letter-tiles-model.mjs`

Other files in the repository are already modified or untracked from work outside this particular change. Do not assume the working tree is clean, and do not revert unrelated changes. No commit, push, publish, or deploy was requested or performed.

## Conversation history and accumulated product decisions

### Graphics shelf and book behavior

The user first requested navigation and camera behavior for the 3D shelf: hide the left arrow on the front cover and the right arrow on the back cover in grid view; allow full rotation in grid and spread views; and when a book animation is triggered from another orientation, smoothly return the book to its front position before starting that animation. Avoid camera flips that make the view feel like it passes above or below the books.

The user then clarified that the colorful “groovy grades” should behave like pages attached behind the cover. On opening, they should rotate from behind the book around the spine at slightly different rates, then scale down when out of view. Closing should reverse the motion. The same behavior should apply to the right-side grades. Grade 1 should appear right of Grade 6, with Grade 6 left of Grade 1. Angle the grade cards toward the book and reduce their stark shadows.

Several attached recordings/screenshots were references while iterating the shelf icons and view controls. The user specified that the spread-view icon should show three books (rather than six) to remain legible and distinct from Grid; Grid should suggest books, perhaps two stacked open books; the icons should sit lower; and the shared “Put away” control should sit at the top on each page. The user also requested that book covers remain closed while choosing a book, in both grid and spread views, so viewers can see the covers before opening them.

### Letter Tiles as a graphics overlay and interaction model

The user asked to make Letter Tiles an overlay so exiting the game does not reload the graphics shelf. Then they expanded the Letter Tiles interaction model substantially:

- Start with the grid visible and CRANE in the middle.
- Clicking tray letters creates a word above the tray and appends letters to that word until it is moved away. Dragging a tray tile to the board snaps it into a cell; dragging an existing word moves its word/cluster. Right-click returns a tile to the tray. Double-click lifts a letter out of a word/cluster. Middle-click on a single word does nothing; middle-click can split a word from a cluster, duplicating the crossing letter so both resulting words retain it. Do nothing when the selected letter is at a true intersection.
- Wheel rotation should keep words readable left-to-right or top-to-bottom, never upside-down. A cluster can be rotated as a whole while preserving valid orientation.
- Dropping a single letter onto another word’s occupied tile replaces that letter. Cursor feedback should distinguish hovering words and letters.
- A dragged word can be detached from a cluster with the selected gesture; the user later chose middle-click instead of a hold-and-wiggle gesture.
- If a placement would join words/clusters at an intersection, matching cross letters can be merged as previously specified. Later, the user clarified that adjacency should not unexpectedly suck a word into another cluster, including when the combined letters happen to form a real word. Invalid attempted words should be shown red while rejecting/pushing the placement away.
- “Tidy” should arrange word clusters neatly and move loose tiles toward the bottom. It should animate tile and camera movement. The initial crossword should count as tidy. When snapping is enabled, tile centers should stay inside grid cells, including after free movement and tidying.
- When tiles’ paths cross during tidy, they should hop above each other instead of phasing through one another. The user requested a settings toggle for hop animation.
- “Top view” camera movement should animate.
- Add undo/redo controls, shortcuts, and history so a tidy or other mistake can be undone.
- The starter crossword should be STORK, HERON, CRANE, IBIS. The user corrected an earlier generated crossword: expected crossing chain is `IBIS` to `sTOrK` to `CrANe` to `HeRON`; the Os are not crossing tiles. Their screenshots illustrate the exact intended arrangement and lowercase letters at cross points. Do not replace it with a guessed arrangement that creates `ICRANE` or other unintended words.

### Word checking and definitions

The user asked whether an online dictionary could mark actual words and then clarified their preferred word rules:

- Follow Scrabble-like validity and exclude abbreviations/initialisms and symbols.
- Proper nouns were considered, including place names, acronyms (but not initialisms), and people’s names, so children could make their names. The user then reconsidered this because name acceptance can make other children feel bad; the latest direction in the conversation was to nix proper nouns. Keep word checks broadly useful without admitting abbreviations.
- Ban dirty words and remove them immediately.
- An example showed the system treating `YLLIH` as a word after vertical reversal; the user specifically said vertical words should read top-to-bottom and the reversed spelling should not be considered valid.
- Existing board words should not blink off and on every time an unrelated letter is added. Only recheck words affected by a tile change/attachment; preserve their visual state until a new invalid result is known.
- The user wanted to inspect recent valid words, then moved the list out of the footer into a left-side panel. Words should be stacked without dot separators, with larger readable type, and credits at the panel bottom.
- A word click should show its definition in a sub-window to the right of Recent Words instead of opening a new tab. A Wiktionary link can remain within the panel.

### Header, side panels, settings, and icons

The user iteratively settled this Letter Tiles layout:

- Put the mouse command illustrations in a full-height column on the right, below the header and above the footer, with margins; they may occupy some tray-adjacent area but must not cover the header. Give this panel its own background color.
- Enlarge both the mouse drawings and their command labels. The panel should then be only as wide as necessary.
- Wording should describe actions that can affect a single word or a group: “Move words” and “Rotate words,” rather than language that suggests only one word.
- Put Click/Add and Drag/Place icons next to the letter tray, with Drag to the right of Click. Place undo/redo on the footer’s right side, centered and larger, with a divider aligned to the mouse panel’s left edge.
- Center the board controls in the header. Preserve the “Return to Graphics” button on the right and put the settings gear directly to its right; retain the left “Graphics” arrow/button and “Letter tiles” title. Avoid duplicate stacked return controls or obscuring controls.
- Settings should stay open until closed; clicking the board must not dismiss it. The settings panel should follow the Graphics page palette/visual language and can overlay the mouse command panel. Include settings and, optionally, the debug panel; the user said the Constructor script is unnecessary.
- Reuse shared collapsible-section helpers and follow `_8-tools-and-notes/settings-menu-gestures.md`; do not advertise hidden transfer gestures.

### Initial implementation feedback / attachments

The conversation included screenshots/videos showing: a crane/heron-looking shelf bird; a word grid with snapping on grid intersections rather than cell centers; upside-down word orientation; the desired word-cluster layout; tiles phasing through each other during tidy; an invalid crossing/rotation; a missing/misplaced settings gear; and settings styling that did not match the main Graphics settings. The user asked whether the bird was a crane or heron and whether its original asset filename/link gave any provenance. Treat those as historical discussion, not unresolved work for this Letter Tiles request.

## Latest user request (current assignment)

The user’s latest request was:

1. Make tidy hops genuinely work using vertical space, and land tiles inside grid squares. When snap is re-enabled after free movement, snap to the closest tile cell.
2. Push letters/words apart whenever a placement would join clusters, even if the resulting word is valid.
3. Add tile styles such as wood, metal, plastic, felt, etc.; provide more letter-color control; add transparency controls for Word glow and Selection glow; add Selection stroke width; round tile-frame corners up to a circle, leaving sufficient clearance around the letter.
4. Put related settings together in one section. Arrange four color controls in a 2×2 grid: Tile color top-left, Word glow top-right, Wrong tile bottom-left, Selection glow bottom-right.
5. Clicking a recent word should open its definition in a sub-window to the right of the word list, similar to the provided screenshot.

## Latest implementation details

### Grid and movement

`letter-tiles-model.mjs` defines `toCell`, `fromCell`, and `snapCoord` around cell centers offset by half a grid spacing. The starter layout, add/place/move/rotate and tidy coordinate calculations now use cell-center positions; tidy output maps packed cluster and loose-tile positions through `fromCell`. `PLAY_LIMIT` is based on the center of the outermost valid cells.

`letter-tiles.mjs` uses the cell conversion helpers for word runs, rotations, snapping, and crossing calculations. The tidy collision detector samples tile paths at 0.025 increments (instead of 0.1) against other moving clusters and stationary tiles. It assigns hops to obstructed tracks, with height increasing with travel distance and track lane; the hop is animated along the tabletop model’s vertical `p[1]` axis. This is the requested vertical axis in this scene (tiles rest on an XZ plane, with Y vertical).

When a new placement creates a run that connects moved and stationary tiles, the code now rejects the merge and animates moved tiles back to their prior positions, regardless of dictionary validity. It checks the new run and briefly highlights only runs returned as invalid with the configurable Wrong tile tint.

### Tile appearance/settings

Added tile styles Classic wood, Natural wood, Metal, Plastic, Felt, and Paper. The canvas textures include style-specific effects and draw letters in the user’s selected Letter color. Tile corner radius is configurable up to approximately 0.4 units (near a circle); the texture clipping rounds with the base frame. Added Word glow transparency, Selection glow transparency, Selection stroke width (implemented as four mesh bars, since WebGL line width is not dependable), and the 2×2 color grid in the requested order.

All appearance and movement settings are in one native `<details>` group mounted with `mountCollapsibleSections` (`headings:false`, `reorder:false`). Existing color/settings values persist through `localStorage` with validation/defaults. The settings panel overlays the board side panel and remains open until explicitly closed; Escape closes it.

### Word lookup

Recent words render as buttons instead of links that navigate away. Clicking one shows dictionary senses/part of speech in a light-colored inline panel to the right of Recent Words; a Wiktionary link is supplied inside the pane. The definition request reuses the existing FreeDictionaryAPI cache and retains returned senses.

## Verification performed

- `node --check` passed for `letter-tiles.mjs` and `letter-tiles-model.mjs` after the final edits.
- `git diff --check` passed for the four changed Letter Tiles files. Git emitted line-ending normalization warnings (LF to CRLF), not whitespace errors.
- Opened the local preview at `http://127.0.0.1:8878/_3-graphics/shelf/letter-tiles.html?review=1`. Visually confirmed the crossword sits within grid cells, the settings panel shows the consolidated settings and requested 2×2 color ordering, and clicking HERON opens its definition in the adjacent panel.
- No automated tests were run (not requested).

## Review points for the higher model

1. **Perceptibility of hops in Top view:** the model’s vertical axis is world Y, while Top view looks nearly straight down Y. The code now lifts tiles and changes their shadows while they move, but review whether the hop reads clearly enough from the exact top camera. If needed, find a way to make vertical clearance visually legible without compromising the user’s grid alignment or falsely moving tiles across cells.
2. **Collision sampling cost/coverage:** tidy checks every pair of moving tile tracks and stationary obstacles using 0.025 path increments. Confirm this remains reasonable for larger boards and catches staggered intersections; the animation tracks also have delays, while collision sampling is conservative across independent path times.
3. **Merge rejection and invalid highlighting:** inspect the interaction when a newly placed tile/word would combine with a valid run versus an invalid run. Both should push apart; only invalid runs should receive the Wrong tile tint, and the animation should not feel delayed or allow another input through.
4. **Corner extremes and material legibility:** check circular frames at maximum radius, letter clearance, face/base alignment, and material-specific readability under both top and table views.
5. **Responsive lookup/settings overlap:** inspect narrow viewports; the word pane intentionally switches to a full-width mobile overlay, while the settings panel overlays the right command panel.
6. **Dictionary limitation:** the definition pane depends on the FreeDictionaryAPI request, so network/API failures show an inline unavailable message. This remains a runtime dependency.

## Files changed by the latest request

- `_3-graphics/shelf/letter-tiles.html`
- `_3-graphics/shelf/letter-tiles.css`
- `_3-graphics/shelf/letter-tiles.mjs`
- `_3-graphics/shelf/letter-tiles-model.mjs`

## Remaining phases / steps

Implementation and local visual verification are complete. Remaining work is higher-model review of the six points above, followed by any fixes the reviewer or user requests. No publish/deploy step is authorized.

## Relevant preview

[Letter Tiles local review preview](http://127.0.0.1:8878/_3-graphics/shelf/letter-tiles.html?review=1)
