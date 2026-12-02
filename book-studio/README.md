# Book Studio

An independently runnable starting point for a reusable, graphics-neutral 3D book viewer. This project has its own entry page, styles, local Three.js runtime, book geometry, material and interaction modules. It does not load the portfolio's shelf, site shell, cover artwork, or site scripts.

## Run locally

Requires Node.js 20 or later. From this directory:

```sh
npm start
```

Then open <http://127.0.0.1:4173/>. A static HTTP server is needed for ES modules; no network requests or package installation are required. In the portfolio's local review server, open <http://127.0.0.1:8878/book-studio/>.

## Current prototype

- One neutral book by default. Choose cover colors in the swatch grid, set a separate cover-edge color or link it to the cover color, focus a book to edit it, and explicitly add copies to a stack. Create and switch between named stacks. **Spread** and **Grid** arrange only the selected stack.
- Click a visible book page to turn it. Double-click a page to close the reader; double-click off the book to reset camera rotation. Drag rotates the camera, and wheel scrolls to zoom. Arrow buttons and keyboard arrows also turn pages. Right-click a setup section heading to expand all sections if any are closed, or collapse all when they are already open; the browser context menu is disabled.
- Configure physical trim width and height in millimeters or inches, printer-size presets, leaf count (1–414), page and cover thickness, binding flexibility, spine construction and shape, and joint details. One leaf contains two page faces. Long books collapse distant pages into grouped geometry and expand detailed pages around the active spread.
- Import a multipage interior PDF as individual pages or as two-page spreads split into independently reorderable pages. The imported trim area sets the physical book size; spread mode uses half of the PDF spread width. A thumbnail grid shows every imported page, with drag-and-drop and move controls for changing order. Import a one-page full cover-wrap PDF or a continuous outside cover image. For a continuous wrap, automatic slicing estimates the spine from the current book dimensions. When the artwork has known fold lines, enable explicit spine bounds and enter the two source-image edges as percentages from the left; those source regions stay fixed while the spine texture scales to the modeled thickness, in both open and closed views. Use the printer template's fold lines, measured from the full image including any bleed. A portrait cover sheet can also be interpreted as an outside wrap in its top half and an inside-cover spread in its bottom half; change the interpretation before or after upload. Raster images can also be interpreted as front-cover only, pages only, or a full reading-order set before or after upload. PDF imports read MediaBox, CropBox, BleedBox, TrimBox, and ArtBox, choose TrimBox automatically when declared, and provide per-edge manual insets for files without the expected boxes. Bleed and slug stay outside the finished trim; PDF does not define a standard SlugBox, so use the printer's supplied page boxes or manual insets. Cover direction and automatic or manual spine width remain adjustable after import.
- PDF pages and uploaded page images are loaded near the open spread and evicted from the GPU cache as you turn through the book. Oversized raster uploads are downsampled to at most 2800 pixels per side for the live preview, with a 192 MiB page-texture cache target; untouched source images are preserved in the local `.bookstudio` project. Textures remain attached to each deformed page surface during animation, rather than being repositioned as separate overlays.
- Choose cloth, paper, felt, or smooth surface appearance for covers and pages. Upload artwork in reading order (front cover, inside front, page faces, inside back, back cover). Unassigned surfaces use the selected material and color.
- Spine options include sewn, hollow, tube-back with a separate moving liner, and square; the cover joint uses a short pinch near the spine rather than a broad taper.
- Book dimensions, binding, colors, and material controls update live. Rebuilding the book preserves the current camera zoom and rotation, along with the focused book and page position.
- Save and reopen `.bookstudio` project files locally. A project includes stacks, book settings, page order, view state, and the original imported PDFs or image files; artwork stays on the user's device unless they choose to share the project file.
- Local Three.js modules are included under their upstream MIT license. The source files in `engine/` are an extracted, graphics-neutral derivative of the portfolio book engine.

## Productization work still needed

1. Benchmark large books and stacks on desktop and mobile. Set screen-based page resolutions and a memory-budgeted texture cache, then make distant page geometry genuinely lazy.
2. Validate the import workflow against printer-supplied interior and cover PDFs with varied trim, bleed, slug, crop marks, rotation, and binding setups; refine cover alignment and spine behavior from real samples.
3. Package a viewer-only export with a no-code embed. Local `.bookstudio` save/restore is implemented; keep user artwork in project/export files and out of Book Studio's servers by default.
4. Add account and purchase records tied to a stable book-project ID, allowing unlimited edits and re-exports of that project while treating a new project as a new purchase. Document embed workflows for popular site builders.
5. Complete responsive accessibility review, product documentation, commercial terms, and the dependency/attribution audit before sale.
6. Optional, request-only enhancement: add video textures and declarative interactive hotspots to selected books with hands-on setup. Keep media pages, playback, and per-book limits separate from the standard static-page kit; develop this only when a customer requests it.

The original portfolio sources and art remain untouched by this extraction.
