import { Box3, Ray, Triangle, Vector3 } from 'three';

// Walk a camera-sized sphere along the entire move, including large wheel
// jumps. Return the last clear fraction instead of allowing a thin wall to be
// skipped merely because the destination is clear on its other side.
export function clearCameraFraction(from, to, radius, blocked) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance < 1e-9) return 1;
  const steps = Math.max(1, Math.ceil(distance / (radius * 0.5)));
  const at = t => blocked(from.x + dx * t, from.y + dy * t, from.z + dz * t, radius);
  let safe = 0;
  for (let step = 1; step <= steps; step++) {
    const next = step / steps;
    if (at(next)) {
      let contact = next;
      for (let i = 0; i < 10; i++) {
        const mid = (safe + contact) / 2;
        if (at(mid)) contact = mid; else safe = mid;
      }
      return safe;
    }
    safe = next;
  }
  return 1;
}

// Sort every triangle of the model into a grid of boxes, so a sphere only has to
// look at the few nearby. The cabinet has about 170,000 triangles: splitting them
// into a three.js Octree froze the page for seconds before the menu could appear.
export function createTriangleGrid(root, divisions = 64) {
  const meshes = [];
  let total = 0;
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    const position = node.isMesh && node.geometry?.attributes.position;
    if (!position) return;
    const index = node.geometry.index, count = Math.floor((index ? index.count : position.count) / 3);
    meshes.push({ matrix: node.matrixWorld, position, index, count });
    total += count;
  });
  const points = new Float32Array(total * 9), vertex = new Vector3();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let at = 0;
  for (const { matrix, position, index, count } of meshes) {
    const world = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) vertex.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(world, i * 3);
    for (let i = 0; i < count * 3; i++) {
      const from = (index ? index.getX(i) : i) * 3;
      for (let axis = 0; axis < 3; axis++) {
        const value = points[at++] = world[from + axis];
        if (value < min[axis]) min[axis] = value;
        if (value > max[axis]) max[axis] = value;
      }
    }
  }
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-6) / divisions;
  const dims = min.map((low, axis) => total ? Math.floor((max[axis] - low) / size) + 1 : 0);
  const clampCell = (value, axis) => Math.min(dims[axis] - 1, Math.max(0, Math.floor((value - min[axis]) / size)));
  const eachCell = (x0, x1, y0, y1, z0, z1, visit) => {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) visit(x + dims[0] * (y + dims[1] * z));
  };
  const eachCellOfTriangle = (t, visit) => {
    const p = t * 9, range = [];
    for (let axis = 0; axis < 3; axis++) {
      const a = points[p + axis], b = points[p + 3 + axis], c = points[p + 6 + axis];
      range.push(clampCell(Math.min(a, b, c), axis), clampCell(Math.max(a, b, c), axis));
    }
    eachCell(...range, visit);
  };
  // starts[cell]..starts[cell + 1] is that cell's slice of `entries`.
  const starts = new Uint32Array(dims[0] * dims[1] * dims[2] + 1);
  for (let t = 0; t < total; t++) eachCellOfTriangle(t, cell => { starts[cell + 1]++; });
  for (let cell = 1; cell < starts.length; cell++) starts[cell] += starts[cell - 1];
  const entries = new Uint32Array(starts[starts.length - 1]), next = starts.slice();
  for (let t = 0; t < total; t++) eachCellOfTriangle(t, cell => { entries[next[cell]++] = t; });

  const triangle = new Triangle(), centre = new Vector3(), closest = new Vector3();
  return {
    // True if any triangle passes within `radius` of the point.
    touches(x, y, z, radius) {
      if (!total) return false;
      const point = [x, y, z], range = [];
      for (let axis = 0; axis < 3; axis++) {
        if (point[axis] + radius < min[axis] || point[axis] - radius > max[axis]) return false;
        range.push(clampCell(point[axis] - radius, axis), clampCell(point[axis] + radius, axis));
      }
      centre.set(x, y, z);
      for (let cz = range[4]; cz <= range[5]; cz++) for (let cy = range[2]; cy <= range[3]; cy++) for (let cx = range[0]; cx <= range[1]; cx++) {
        const cell = cx + dims[0] * (cy + dims[1] * cz);
        for (let i = starts[cell]; i < starts[cell + 1]; i++) {
          const p = entries[i] * 9;
          triangle.a.fromArray(points, p); triangle.b.fromArray(points, p + 3); triangle.c.fromArray(points, p + 6);
          triangle.closestPointToPoint(centre, closest);
          if (closest.distanceToSquared(centre) < radius * radius) return true;
        }
      }
      return false;
    }
  };
}

export function createCabinetCameraCollision(root) {
  // Build once from the actual static model, including the screen and props.
  // Closest-point sphere checks work on either side of a triangle, regardless
  // of its material sidedness or whether a shell has outward-facing normals.
  let grid = createTriangleGrid(root);
  const bounds = new Box3().setFromObject(root);
  const expanded = new Box3(), ray = new Ray();
  const previous = new Vector3(), desired = new Vector3(), direction = new Vector3();
  const from = new Vector3(), to = new Vector3();
  let cameraRef = null;
  const blocked = (x, y, z, radius) => Boolean(grid?.touches(x, y, z, radius));
  return {
    constrain(camera) {
      camera.updateWorldMatrix(true, false);
      camera.getWorldPosition(desired);
      if (cameraRef !== camera) { cameraRef = camera; previous.copy(desired); return false; }
      const distance = previous.distanceTo(desired);
      if (distance < 1e-9) return false;
      // Protect the near-plane corners too, so the shell never clips into view.
      const halfHeight = camera.near * Math.tan((camera.fov || 45) * Math.PI / 360);
      const radius = Math.max(0.035, Math.hypot(camera.near, halfHeight, halfHeight * (camera.aspect || 1)) + 0.005);
      expanded.copy(bounds).expandByScalar(radius);
      direction.subVectors(desired, previous).normalize();
      from.copy(previous); to.copy(desired);
      // Only sample the part near the model, keeping distant pan/zoom cheap.
      if (!expanded.containsPoint(from) && !ray.set(previous, direction).intersectBox(expanded, from)) {
        previous.copy(desired); return false;
      }
      if (from.distanceTo(previous) > distance) { previous.copy(desired); return false; }
      if (!expanded.containsPoint(to)) ray.set(desired, direction.clone().negate()).intersectBox(expanded, to);
      const fraction = clearCameraFraction(from, to, radius, blocked);
      const collided = fraction < 1;
      if (collided) {
        desired.copy(from).lerp(to, fraction);
        camera.position.copy(desired);
        camera.parent?.worldToLocal(camera.position);
        camera.updateMatrixWorld(true);
      }
      previous.copy(desired);
      return collided;
    },
    dispose() { grid = null; cameraRef = null; }
  };
}
