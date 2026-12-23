// Board-table mouse and touch: left drags or clicks, right clicks or turns the view.
// No button combinations or double-click timing, so every click acts at once.
const CLICK_SLOP = 5;
export function installTablePointer({element, ready, getHit, getDrag, startDrag, moveDrag, endDrag, cancelDrag,
  select, rightClick, setCameraEnabled}) {
  let press = null, onPiece = false;
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const track = e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP) press.moved = true; };
  function down(e) {
    if (!ready()) return;
    if (getDrag()) { stop(e); return; }
    if (e.button !== 0 && e.button !== 2) return;
    const hit = getHit(e), id = hit?.body.id || '';
    press = {button: e.button, pointer: e.pointerId, id, busy: !!hit?.busy, x: e.clientX, y: e.clientY, moved: false};
    onPiece = !!id;
    if (id) select(id);
    if (e.button === 0 && id) {
      e.stopImmediatePropagation();
      if (press.busy) return;
      startDrag(e, hit); setCameraEnabled(false);
      try { element.setPointerCapture(e.pointerId); } catch { /* A cancelled pointer may already be inactive. */ }
    }
  }
  function finishDrag(e, click) { press = null; endDrag(e, click); setCameraEnabled(true); }
  function move(e) {
    const drag = getDrag();
    if (drag) {
      stop(e);
      if (e.pointerId !== drag.pointer) return;
      if (e.buttons & 1) moveDrag(e); else finishDrag(e, false);
      return;
    }
    if (press?.pointer === e.pointerId) track(e);
    else if (ready() && !e.buttons) element.style.cursor = getHit(e) ? 'grab' : '';
  }
  function up(e) {
    const drag = getDrag();
    if (drag) { stop(e); if (e.pointerId === drag.pointer) finishDrag(e, true); return; }
    if (press?.pointer !== e.pointerId) return;
    track(e);
    const done = press; press = null;
    if (done.moved || done.busy) return;
    if (done.button === 2 && done.id) rightClick(done.id);
    else if (done.button === 0 && !done.id) select('');
  }
  function cancel() { press = null; if (getDrag()) cancelDrag(); setCameraEnabled(true); }
  const lost = () => { if (getDrag()) cancel(); };
  const context = e => e.preventDefault();
  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', cancel],
    ['lostpointercapture', lost], ['contextmenu', context]];
  for (const [name, fn] of listeners) element.addEventListener(name, fn, {capture: true});
  return {
    cancel,
    // The view helpers leave a right press alone while it belongs to a piece.
    get state() { return {onPiece}; },
    dispose() { cancel(); for (const [name, fn] of listeners) element.removeEventListener(name, fn, {capture: true}); }
  };
}
