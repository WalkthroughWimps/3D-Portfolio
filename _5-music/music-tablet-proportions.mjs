// Reversible proportions trial: the model on disk and its lower assembly stay intact.
export const UPPER_TABLET_HEIGHT_SCALE = 1.25;
const originalTransforms = new WeakMap();

// The least-squares plane value = a*x + b*y + c through the given points.
function fitPlane(points) {
  const m = [[0,0,0,0],[0,0,0,0],[0,0,0,0]];
  for(const [x, y, value] of points){
    const row = [x, y, 1, value];
    for(let i = 0; i < 3; i++) for(let j = 0; j < 4; j++) m[i][j] += row[i] * row[j];
  }
  for(let i = 0; i < 3; i++){
    const pivot = [0,1,2].slice(i).reduce((best, row) => Math.abs(m[row][i]) > Math.abs(m[best][i]) ? row : best, i);
    [m[i], m[pivot]] = [m[pivot], m[i]];
    for(let row = 0; row < 3; row++) if(row !== i){
      const factor = m[row][i] / m[i][i];
      for(let j = i; j < 4; j++) m[row][j] -= factor * m[i][j];
    }
  }
  return m.map((row, i) => row[3] / row[i]);
}

// The lid has a shallow recess that the upper screen folds into. Its two ends slide inward with the
// screen's, keeping the original gap. The lid's outline, the rounded corners and the hinge slot stay as they are.
function narrowLidRecess(root, BufferAttribute, worldInward) {
  const lid = root.getObjectByName?.('SK_top');
  lid?.updateWorldMatrix(true, true);
  lid?.traverse(object => {
    if(!object.geometry) return;
    const inward = worldInward / Math.hypot(...object.matrixWorld.elements.slice(0, 3));
    const geometry = object.geometry = object.geometry.clone();
    const position = geometry.getAttribute('position');
    const moved = new Float32Array(position.count * 3);
    const {recessMid, recessInner, recessOuter} = LID;
    for(let i = 0; i < position.count; i++){
      const x = position.getX(i), side = Math.abs(x - recessMid);
      const ends = side > recessInner && side < recessOuter;
      moved.set([ends ? x - Math.sign(x - recessMid) * inward : x, position.getY(i), position.getZ(i)], i * 3);
    }
    geometry.setAttribute('position', new BufferAttribute(moved, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
// Where the recess ends lie across the lid, in the model's own units: centre, and the band holding only those ends.
const LID = {recessMid: .0134, recessInner: .4, recessOuter: .53};

// Standalone piano on Labs: no side panels, so the wide upper screen becomes 16:10.
// Edges move rather than stretch, which keeps the frame's border and corners even.
// The bottom edge stays put and the extra height goes upward.
export function shapeUpperTabletScreen(root, BufferAttribute, { aspect = 16 / 10, heightScale = 1.6 } = {}) {
  let tablet = null, screen = null;
  root?.traverse(object => {
    if(!object.geometry) return;
    if(!tablet && /^(?:pe'rpad|perpad)_tablet$/i.test(object.name || '')) tablet = object;
    if(!screen && /^(?:pe'rpad|perpad)_screen$/i.test(object.name || '')) screen = object;
  });
  if(!tablet || !screen) return null;
  screen.geometry.computeBoundingBox();
  const {min, max} = screen.geometry.boundingBox;
  const halfW = (max.x - min.x) / 2, midX = (max.x + min.x) / 2, midY = (max.y + min.y) / 2;
  tablet.updateWorldMatrix(true, true);
  const scaleOf = column => Math.hypot(...screen.matrixWorld.elements.slice(column * 4, column * 4 + 3));
  const height = (max.y - min.y) * heightScale;
  const halfTarget = height * aspect * scaleOf(1) / scaleOf(0) / 2;
  const grow = height - (max.y - min.y);
  const inward = halfW - halfTarget;
  for(const object of [tablet, screen]){
    const geometry = object.geometry = object.geometry.clone();
    const position = geometry.getAttribute('position');
    const moved = new Float32Array(position.count * 3);
    for(let i = 0; i < position.count; i++){
      const dx = position.getX(i) - midX;
      const x = Math.abs(dx) >= halfW * .5 ? dx - Math.sign(dx) * inward : dx * (halfW * .5 - inward) / (halfW * .5);
      const y = position.getY(i);
      moved.set([midX + x, y > midY ? y + grow : y, position.getZ(i)], i * 3);
    }
    const old = Array.from({length: position.count}, (_, i) => [(position.getX(i) - midX) / halfW, (position.getY(i) - midY) / (max.y - midY)]);
    geometry.setAttribute('position', new BufferAttribute(moved, 3));
    geometry.computeBoundingBox();
    const uv = object === screen && geometry.getAttribute('uv');
    if(uv){
      // The picture is laid flat across the screen; lay it flat across the new shape too.
      const u = fitPlane(old.map(([x, y], i) => [x, y, uv.getX(i)]));
      const v = fitPlane(old.map(([x, y], i) => [x, y, uv.getY(i)]));
      // The page tells which way up a picture goes by comparing the two spans with the
      // screen's shape, so the span that runs across is kept in step with the new shape.
      const across = Math.abs(u[0]) >= Math.abs(v[0]) ? u : v, upward = across === u ? v : u;
      across[0] = Math.sign(across[0]) * Math.abs(upward[1]) * aspect;
      const flat = new Float32Array(uv.count * 2);
      const halfH = height / 2, newMidY = midY + grow / 2;
      for(let i = 0; i < uv.count; i++){
        const x = (moved[i * 3] - midX) / halfTarget, y = (moved[i * 3 + 1] - newMidY) / halfH;
        flat.set([u[0] * x + u[1] * y + u[2], v[0] * x + v[1] * y + v[2]], i * 2);
      }
      geometry.setAttribute('uv', new BufferAttribute(flat, 2));
    }
    geometry.computeBoundingSphere();
  }
  narrowLidRecess(root, BufferAttribute, inward * scaleOf(0));
  return tablet;
}

export function growUpperTablet(root, heightScale = UPPER_TABLET_HEIGHT_SCALE) {
  if(!Number.isFinite(heightScale) || heightScale <= 0) throw new RangeError('Tablet height scale must be positive');
  let tablet = null;
  root?.traverse(object => {
    if(!tablet && /^(?:pe'rpad|perpad)_tablet$/i.test(object.name || '') && object.geometry) tablet = object;
  });
  if(!tablet) return null;
  if(!tablet.geometry.boundingBox) tablet.geometry.computeBoundingBox();
  const bounds = tablet.geometry.boundingBox;
  if(!bounds || !Number.isFinite(bounds.min.y) || !(bounds.max.y > bounds.min.y)) return null;
  if(!originalTransforms.has(tablet)){
    originalTransforms.set(tablet, {position:tablet.position.clone(),scaleY:tablet.scale.y,bottom:bounds.min.y});
  }
  const original = originalTransforms.get(tablet);
  tablet.scale.y = original.scaleY * heightScale;
  // Local Y is the display's vertical axis. Anchor its frame's bottom edge so
  // the extra height grows upward, preserving clearance above the lower screen.
  const shift = original.position.clone().set(0, original.bottom * original.scaleY * (1 - heightScale), 0)
    .applyQuaternion(tablet.quaternion);
  tablet.position.copy(original.position).add(shift);
  // Its screen is a child, so frame, UV surface, raycasting and focus bounds move together.
  tablet.updateWorldMatrix(true, true);
  return tablet;
}
