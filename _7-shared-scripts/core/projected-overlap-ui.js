const OFFSCREEN = '-10000px';
const PRESENTATION_EVENT = 'site:video-presentation-change';
const OVERLAP_CONTROL_RESTORED_EVENT = 'site:overlap-control-restored';
const MOTION_ATTR = 'data-projected-overlap-motion';
const HIDDEN_ATTR = 'data-projected-overlap-hidden';

function intersects(a, b, padding = 0) {
  return a.left <= b.right + padding && a.right >= b.left - padding &&
    a.top <= b.bottom + padding && a.bottom >= b.top - padding;
}

function validBounds(bounds) {
  return bounds && ['left', 'right', 'top', 'bottom'].every(key => Number.isFinite(bounds[key])) &&
    bounds.right >= bounds.left && bounds.bottom >= bounds.top;
}

function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function convexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const chain = sequence => {
    const edge = [];
    for (const point of sequence) {
      while (edge.length > 1 && cross(edge.at(-2), edge.at(-1), point) <= 0) edge.pop();
      edge.push(point);
    }
    return edge.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

function footprintIntersects(shape, rect, padding) {
  if (!intersects(shape, rect, padding)) return false;
  if (!shape.outline || shape.outline.length < 3) return true;
  // Axis-aligned separation was checked above. Check the projected box edges too.
  return shape.outline.every((a, index, outline) => {
    const b = outline[(index + 1) % outline.length];
    return cross(a, b, {
      x: b.y <= a.y ? rect.right + padding : rect.left - padding,
      y: b.x >= a.x ? rect.bottom + padding : rect.top - padding
    }) >= 0;
  });
}

function multiply4(matrix, x, y, z, w) {
  const m = matrix.elements || matrix;
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w];
}

/** Project a THREE.Box3, optionally in object-local space, into viewport CSS pixels. */
export function projectModelBounds(box, camera, viewport, matrixWorld = null, includeOutline = false) {
  const view = viewport && {
    left: viewport.left ?? 0, top: viewport.top ?? 0,
    width: viewport.width ?? viewport.right - viewport.left,
    height: viewport.height ?? viewport.bottom - viewport.top
  };
  if (!box?.min || !box?.max || !camera?.matrixWorldInverse || !camera?.projectionMatrix ||
      !view || !(view.width > 0 && view.height > 0)) return null;
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y])
    for (const z of [box.min.z, box.max.z]) {
      const world = matrixWorld ? multiply4(matrixWorld, x, y, z, 1) : [x, y, z, 1];
      corners.push(multiply4(camera.matrixWorldInverse, ...world));
    }
  const depths = corners.map(point => -point[2]);
  const near = Number.isFinite(camera.near) ? camera.near : 0;
  const maxDepth = Math.max(...depths);
  if (maxDepth < near) return null;
  const clipped = corners.filter((_, index) => depths[index] >= near);
  // Clip the box's 12 edges at the near plane. Projecting only surviving
  // corners can miss the clipped silhouette, while a full-viewport fallback
  // incorrectly hides controls for ordinary near-camera rotations.
  for (let first = 0; first < 8; first++) for (let bit of [1, 2, 4]) {
    const second = first ^ bit;
    if (second <= first || (depths[first] >= near) === (depths[second] >= near)) continue;
    const ratio = (near - depths[first]) / (depths[second] - depths[first]);
    clipped.push(corners[first].map((value, index) => value + (corners[second][index] - value) * ratio));
  }
  const points = clipped.map(([x, y, z, w]) => multiply4(camera.projectionMatrix, x, y, z, w));
  const screen = points.filter(point => point[3] > 0).map(([x, y, , w]) => ({
    x: view.left + (x / w + 1) * view.width / 2,
    y: view.top + (1 - y / w) * view.height / 2
  }));
  if (!screen.length) return null;
  const left = Math.max(view.left, Math.min(...screen.map(point => point.x)));
  const right = Math.min(view.left + view.width, Math.max(...screen.map(point => point.x)));
  const top = Math.max(view.top, Math.min(...screen.map(point => point.y)));
  const bottom = Math.min(view.top + view.height, Math.max(...screen.map(point => point.y)));
  if (right < left || bottom < top) return null;
  const bounds = { left, right, top, bottom };
  if (includeOutline) bounds.outline = convexHull(screen);
  return bounds;
}

/** Project visible opaque mesh boxes separately, with their screen-space outlines. */
export function projectObjectFootprint(object, camera, viewport, includeOutline = true) {
  if (!object) return [];
  object.updateWorldMatrix?.(true, true);
  const bounds = [];
  const visit = mesh => {
    if (!mesh?.isMesh || !mesh.geometry || mesh.visible === false) return;
    for (let ancestor = mesh.parent; ancestor; ancestor = ancestor.parent) if (ancestor.visible === false) return;
    if (camera?.layers?.test && mesh.layers && !camera.layers.test(mesh.layers)) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!materials.some(material => material?.visible !== false && !material?.transparent &&
        material?.opacity !== 0 && material?.colorWrite !== false)) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox?.();
    const rect = geometry.boundingBox && projectModelBounds(geometry.boundingBox, camera, viewport, mesh.matrixWorld, includeOutline);
    if (rect) bounds.push(rect);
  };
  if (typeof object.traverse === 'function') object.traverse(visit);
  else visit(object);
  return bounds;
}

/** Union projected bounds for the visible opaque meshes in an object subtree. */
export function projectObjectBounds(object, camera, viewport) {
  const bounds = projectObjectFootprint(object, camera, viewport, false);
  if (!bounds.length) return null;
  return {
    left: Math.min(...bounds.map(rect => rect.left)), right: Math.max(...bounds.map(rect => rect.right)),
    top: Math.min(...bounds.map(rect => rect.top)), bottom: Math.max(...bounds.map(rect => rect.bottom))
  };
}

/**
 * Moves only the supplied controls offscreen while their screen rectangles
 * overlap a projected 3D model rectangle. Call update(null) when projection is
 * unavailable. Bounds use viewport CSS pixels and inclusive edges.
 */
export function createProjectedOverlapUi({ root = document, targets = [], hysteresis = 14, clearance = 0, motion = false } = {}) {
  const win = root.defaultView || window;
  const media = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const entries = new Map();
  let modelBounds = [];
  let presentationActive = root.body?.dataset?.videoPresentation === 'active';
  const presentationSources = new Set();
  let disposed = false;

  function resolveTargets(nextTargets) {
    if (typeof nextTargets === 'string') return [...root.querySelectorAll(nextTargets)];
    if (typeof nextTargets === 'function') return [...(nextTargets(root) || [])];
    return [...(nextTargets || [])];
  }

  function remember(node) {
    if (!node || entries.has(node)) return;
    entries.set(node, {
      original: null, hidden: false, bounds: null, applied: null
    });
    if (motion) node.setAttribute(MOTION_ATTR, '');
  }
  function setMotionHidden(node, state, hidden) {
    if (hidden) {
      state.original = { ariaHidden: node.getAttribute('aria-hidden'), inert: node.inert };
      node.setAttribute(HIDDEN_ATTR, '');
      node.setAttribute('aria-hidden', 'true');
      node.inert = true;
    } else {
      node.removeAttribute(HIDDEN_ATTR);
      if (node.inert === true) node.inert = state.original.inert;
      if (node.getAttribute('aria-hidden') === 'true') {
        if (state.original.ariaHidden === null) node.removeAttribute('aria-hidden');
        else node.setAttribute('aria-hidden', state.original.ariaHidden);
      }
      state.original = null;
    }
  }
  function setHidden(node, state, hidden) {
    if (state.hidden === hidden || (hidden && !node.isConnected)) return;
    if (hidden && root.activeElement && node.contains(root.activeElement)) return;
    state.hidden = hidden;
    if (motion) {
      setMotionHidden(node, state, hidden);
      return;
    }
    if (hidden) {
      state.original = {
        position: node.style.position, left: node.style.left, top: node.style.top,
        transition: node.style.transition, ariaHidden: node.getAttribute('aria-hidden'), inert: node.inert
      };
      const rect = node.getBoundingClientRect();
      state.bounds = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      node.style.position = 'fixed';
      node.style.left = OFFSCREEN;
      node.style.top = OFFSCREEN;
      node.style.transition = media?.matches ? 'none' : 'left 180ms ease, top 180ms ease';
      node.setAttribute('aria-hidden', 'true');
      node.inert = true;
      state.applied = { position: 'fixed', left: OFFSCREEN, top: OFFSCREEN,
        transition: node.style.transition, ariaHidden: 'true', inert: true };
    } else {
      const applied = state.applied || {};
      const original = state.original || {};
      if (node.style.position === applied.position) node.style.position = original.position;
      if (node.style.left === applied.left) node.style.left = original.left;
      if (node.style.top === applied.top) node.style.top = original.top;
      if (node.style.transition === applied.transition) node.style.transition = original.transition;
      if (node.inert === applied.inert) node.inert = original.inert;
      if (node.getAttribute('aria-hidden') === applied.ariaHidden) {
        if (original.ariaHidden === null) node.removeAttribute('aria-hidden');
        else node.setAttribute('aria-hidden', original.ariaHidden);
      }
      state.bounds = null;
      state.applied = null;
      state.original = null;
      if (node.isConnected && win.CustomEvent) win.dispatchEvent(new win.CustomEvent(OVERLAP_CONTROL_RESTORED_EVENT, {
        detail: { source: 'projected-overlap-ui', target: node }
      }));
    }
  }

  function update(nextBounds) {
    if (disposed) return;
    modelBounds = (Array.isArray(nextBounds) ? nextBounds : [nextBounds]).filter(validBounds);
    for (const [node, state] of entries) {
      if (!node.isConnected) continue;
      if (presentationActive) { setHidden(node, state, false); continue; }
      const rect = node.getBoundingClientRect();
      // The animated translate is visual only. Compare the resting box even mid-transition.
      const shift = motion ? (win.getComputedStyle?.(node).translate || '').split(/\s+/) : [];
      const x = parseFloat(shift[0]) || 0;
      const y = parseFloat(shift[1]) || 0;
      const targetBounds = !motion && state.hidden ? state.bounds : {
        left: rect.left - x, right: rect.right - x, top: rect.top - y, bottom: rect.bottom - y
      };
      const collides = rect.right > rect.left && rect.bottom > rect.top &&
        modelBounds.some(shape => footprintIntersects(shape, targetBounds, clearance + (state.hidden ? hysteresis : 0)));
      setHidden(node, state, !!collides);
    }
  }

  function setTargets(nextTargets, nextBounds = modelBounds) {
    if (disposed) return;
    const nodes = new Set(resolveTargets(nextTargets));
    for (const [node, state] of entries) if (!nodes.has(node)) {
      setHidden(node, state, false);
      if (motion) node.removeAttribute(MOTION_ATTR);
      entries.delete(node);
    }
    nodes.forEach(remember);
    update(nextBounds);
  }

  function onPresentationChange(event) {
    const { source, active } = event?.detail || {};
    if (event?.detail?.managesChromeOverlap) return;
    if (typeof source === 'string' && source) {
      if (active) presentationSources.add(source);
      else presentationSources.delete(source);
    }
    presentationActive = presentationSources.size > 0 || root.body?.dataset?.videoPresentation === 'active';
    update(modelBounds);
    // The shared controller may be another listener on this same window and
    // updates the aggregate dataset later in the current event dispatch.
    win.queueMicrotask?.(() => {
      if (disposed) return;
      presentationActive = presentationSources.size > 0 || root.body?.dataset?.videoPresentation === 'active';
      update(modelBounds);
    });
  }
  win.addEventListener?.(PRESENTATION_EVENT, onPresentationChange);
  setTargets(targets);

  function dispose() {
    if (disposed) return;
    disposed = true;
    win.removeEventListener?.(PRESENTATION_EVENT, onPresentationChange);
    for (const [node, state] of entries) {
      setHidden(node, state, false);
      if (motion) node.removeAttribute(MOTION_ATTR);
    }
    entries.clear();
  }

  return { update, setTargets, dispose };
}
