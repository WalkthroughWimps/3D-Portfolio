// Keeps a 3D model's on-screen proportions correct and its framing smooth when
// the canvas changes size (window resize, docked developer tools, drawers).
//
// - The model is never stretched: the horizontal and vertical pixel scales of
//   the final projection are always equal, whatever aspect the page's camera has.
// - Optional fit: below `referenceAspect`, the view zooms out uniformly so the
//   width the page framed at that aspect still fits.
// - After a size change, placement and scale glide from the previous on-screen
//   framing to the new one instead of jumping. Reduced motion snaps.
//
// It works on the final projection matrix, after the page's own camera, view
// offset and panel logic, so pages keep their framing code. Raycasting and
// Vector3.project() use the same matrix, so picking and overlays stay aligned.
// camera.userData.viewportFit maps page NDC to shown NDC (shown = a * page + b).

import { prefersReducedMotion } from '../core/motion-preference.js';
import { panelViewport } from '../core/panel-viewport.js';

const easeInOut = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Pixel framing (viewport CSS px) of a perspective projection on a canvas rect. */
export function framingFromMatrix(e, rect) {
  return {
    sx: rect.width * e[0] / 2, ox: rect.left + rect.width * (1 - e[8]) / 2,
    sy: rect.height * e[5] / 2, oy: rect.top + rect.height * (1 + e[9]) / 2
  };
}

/** Writes a pixel framing back into projection elements for the given rect. */
export function writeFraming(e, f, rect) {
  e[0] = 2 * f.sx / rect.width; e[8] = 1 - 2 * (f.ox - rect.left) / rect.width;
  e[5] = 2 * f.sy / rect.height; e[9] = 2 * (f.oy - rect.top) / rect.height - 1;
}

/**
 * Target framing: uniform pixel scale, then the optional uniform fit. `strip` is the
 * horizontal part of the canvas left visible by side drawers ({left, right} in canvas
 * px); the fit uses its width and scales about its center.
 */
export function targetFraming(page, rect, referenceAspect, strip = null) {
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  let { sx, ox, sy, oy } = page;
  if (sy > 0 && Math.abs(sx - sy) > sy * 1e-4) {
    // Keep what the page puts at the canvas center there, with no stretch.
    const u = (cx - ox) / sx;
    sx = sy; ox = cx - sx * u;
  }
  const visible = strip ? Math.max(1, strip.right - strip.left) : rect.width;
  const fx = strip ? rect.left + (strip.left + strip.right) / 2 : cx;
  const aspect = visible / rect.height;
  const scale = referenceAspect && aspect < referenceAspect ? aspect / referenceAspect : 1;
  if (scale < 1) {
    sx *= scale; sy *= scale;
    ox = fx + (ox - fx) * scale; oy = cy + (oy - cy) * scale;
  }
  return { sx, ox, sy, oy };
}

export function blendFraming(from, to, t) {
  const mix = (a, b) => a + (b - a) * t;
  const log = (a, b) => (a > 0 && b > 0 ? Math.exp(mix(Math.log(a), Math.log(b))) : mix(a, b));
  return { sx: log(from.sx, to.sx), ox: mix(from.ox, to.ox), sy: log(from.sy, to.sy), oy: mix(from.oy, to.oy) };
}

/**
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {() => THREE.Camera|null} options.getCamera
 * @param {number|null} [options.referenceAspect] Aspect the page's framing was designed for. Null: no fit.
 * @param {number} [options.durationMs]
 * @param {() => void} [options.render] Draws one frame now; used to avoid a stale frame after a resize.
 * @param {boolean} [options.includeNavigation] Treat a vertical nav rail as covering the canvas, like panelViewport.
 */
export function installViewportFit({ canvas, getCamera, referenceAspect = null, durationMs = 380, render = null,
  includeNavigation = false }) {
  const view = canvas.ownerDocument.defaultView;
  let rect = null, shown = null, rendered = null, transition = null, active = true, disposed = false;
  let patched = null, renderingNow = false;
  let reference = referenceAspect;

  function measure() {
    const r = canvas.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
  }

  function patch(camera) {
    if (patched === camera || !camera?.isPerspectiveCamera) return;
    unpatch();
    const own = Object.prototype.hasOwnProperty.call(camera, 'updateProjectionMatrix') ? camera.updateProjectionMatrix : null;
    const base = own || Object.getPrototypeOf(camera).updateProjectionMatrix;
    camera.updateProjectionMatrix = function updateFittedProjection() {
      base.call(this);
      if (!disposed && active) applyTo(this);
    };
    camera.__viewportFitRestore = () => { if (own) camera.updateProjectionMatrix = own; else delete camera.updateProjectionMatrix; };
    patched = camera;
  }

  function unpatch() {
    if (!patched) return;
    patched.__viewportFitRestore?.();
    delete patched.__viewportFitRestore;
    delete patched.userData.viewportFit;
    patched.updateProjectionMatrix();
    patched = null;
  }

  function applyTo(camera) {
    if (!rect) rect = measure();
    if (!rect) return;
    const e = camera.projectionMatrix.elements;
    const page = framingFromMatrix(e, rect);
    // Drawers slide with their own CSS transition, so the strip is read live each frame.
    const strip = reference ? panelViewport(canvas, { includeNavigation }) : null;
    const target = targetFraming(page, rect, reference, strip?.width ? strip : null);
    let next = target;
    if (transition) {
      const t = Math.min(1, (view.performance.now() - transition.start) / transition.duration);
      next = t >= 1 ? target : blendFraming(transition.from, target, easeInOut(t));
      if (t >= 1) transition = null;
    }
    const e0 = e[0], e8 = e[8], e5 = e[5], e9 = e[9];
    writeFraming(e, next, rect);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const ax = e0 ? e[0] / e0 : 1, ay = e5 ? e[5] / e5 : 1;
    camera.userData.viewportFit = { ax, bx: ax * e8 - e[8], ay, by: ay * e9 - e[9] };
    shown = next;
  }

  /** Call once per frame before rendering. Returns true while a glide is running. */
  function update() {
    if (disposed) return false;
    const camera = getCamera();
    if (!camera?.isPerspectiveCamera) return false;
    patch(camera);
    const next = measure();
    if (next && (!rect || Math.abs(next.width - rect.width) > .5 || Math.abs(next.height - rect.height) > .5 ||
        Math.abs(next.left - rect.left) > .5 || Math.abs(next.top - rect.top) > .5)) {
      if (rect && rendered && active && !prefersReducedMotion())
        transition = { from: rendered, start: view.performance.now(), duration: durationMs };
      rect = next;
    }
    if (rect && Math.abs(camera.aspect - rect.width / rect.height) > 1e-3 && !camera.view?.enabled) {
      camera.aspect = rect.width / rect.height;
    }
    camera.updateProjectionMatrix();
    // Only the framing that is actually drawn seeds the next glide; pages may
    // clear view offsets after drawing, which also recomputes the projection.
    rendered = active ? shown : null;
    return Boolean(transition);
  }

  // Redraw in the same frame as a size change, after the page's own resize handler,
  // so the browser never paints a cleared or stretched canvas.
  const observer = new view.ResizeObserver(() => {
    if (disposed || renderingNow || !render) return;
    renderingNow = true;
    try { render(); } finally { renderingNow = false; }
  });
  observer.observe(canvas);

  return {
    update,
    /** Pauses fitting and gliding (e.g. while a page frames a focused item itself). */
    setActive(value) {
      active = Boolean(value);
      transition = null;
      getCamera()?.updateProjectionMatrix();
    },
    /** With glide, the change eases from the drawn framing like a resize does. */
    setReferenceAspect(value, { glide = false } = {}) {
      const next = value || null;
      if (next === reference) return;
      if (glide && rendered && active && !prefersReducedMotion())
        transition = { from: rendered, start: view.performance.now(), duration: durationMs };
      reference = next;
      getCamera()?.updateProjectionMatrix();
    },
    get transitioning() { return Boolean(transition); },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      unpatch();
    }
  };
}

/** Converts a shown NDC point back to the page's own NDC (for code that holds framing in page space). */
export function toPageNdc(camera, ndc) {
  const fit = camera?.userData?.viewportFit;
  if (!fit) return ndc;
  ndc.x = (ndc.x - fit.bx) / fit.ax;
  ndc.y = (ndc.y - fit.by) / fit.ay;
  return ndc;
}
