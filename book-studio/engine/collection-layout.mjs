import * as THREE from '../vendor/three.module.js';

const depthAxis = new THREE.Vector3(0, 0, 1);
const faceForward = Math.PI / 2;

function bookBody(position, rotation, halfSize, scale) {
  const axes = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  ].map(axis => axis.applyQuaternion(rotation));
  const half = halfSize.clone().multiplyScalar(scale);
  const radius = axis => axes.reduce((sum, direction, i) => (
    sum + Math.abs(axis.dot(direction)) * half.getComponent(i)
  ), 0);
  return { position, axes, radius };
}

// Intersect the separating-axis intervals as the book moves in the depth
// direction. The upper endpoint is where the two oriented boxes touch.
function contactDepth(book, support) {
  const delta = book.position.clone().sub(support.position);
  const axes = [...book.axes, ...support.axes];
  for (const a of book.axes) {
    for (const b of support.axes) {
      const cross = new THREE.Vector3().crossVectors(a, b);
      if (cross.lengthSq() > 1e-12) axes.push(cross.normalize());
    }
  }
  let low = -Infinity;
  let high = Infinity;
  for (const axis of axes) {
    const center = delta.dot(axis);
    const speed = depthAxis.dot(axis);
    const radius = book.radius(axis) + support.radius(axis);
    if (Math.abs(speed) < 1e-8) {
      if (Math.abs(center) >= radius - 1e-8) return 0;
      continue;
    }
    const a = (-radius - center) / speed;
    const b = (radius - center) / speed;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
    if (low >= high) return 0;
  }
  return Math.max(0, high);
}

export function collectionLayout({ count, width, height, halfSize, grid, columns, settings }) {
  const size = Math.max(width, height);
  const scale = count <= 1 ? 1 : Math.min(grid ? .62 : .66, (grid ? 2.2 : 2.1) / size);
  const rows = Math.ceil(count / columns);
  const bounds = new THREE.Box3();
  const poses = [];
  const supports = [];

  for (let index = 0; index < count; index++) {
    const position = new THREE.Vector3();
    const rotation = new THREE.Euler(faceForward, 0, 0);
    if (grid) {
      const row = Math.floor(index / columns);
      const rowItems = Math.min(columns, count - row * columns);
      position.x = (index % columns - (rowItems - 1) / 2) * halfSize.x * 2 * scale * (1 + settings.gridX / 100);
      position.y = ((rows - 1) / 2 - row) * halfSize.z * 2 * scale * (1 + settings.gridY / 100);
    } else if (count > 1) {
      const offset = index - (count - 1) / 2;
      const along = index / (count - 1);
      const shape = settings.shapeAmount / 100;
      const contour = settings.shape === 'arc' ? 4 * along * (1 - along)
        : settings.shape === 'angle' ? along : 0;
      position.x = index * halfSize.x * 2 * scale * settings.horizontal / 100;
      position.y = (index * settings.vertical / 100 + shape * contour) * height * scale;
      rotation.set(
        faceForward + THREE.MathUtils.degToRad(offset * settings.pitch),
        THREE.MathUtils.degToRad(offset * settings.yaw),
        THREE.MathUtils.degToRad(offset * settings.roll),
        'YXZ',
      );
    }
    const quaternion = new THREE.Quaternion().setFromEuler(rotation);
    const body = bookBody(position, quaternion, halfSize, scale);
    const extent = new THREE.Vector3(
      body.radius(new THREE.Vector3(1, 0, 0)),
      body.radius(new THREE.Vector3(0, 1, 0)),
      body.radius(depthAxis),
    );
    if (!grid && settings.contact) {
      let depth = 0;
      for (const support of supports) {
        if (Math.abs(position.x - support.position.x) >= extent.x + support.extent.x
          || Math.abs(position.y - support.position.y) >= extent.y + support.extent.y) continue;
        depth = Math.max(depth, contactDepth(body, support));
      }
      position.z = depth;
      supports.push({ ...body, extent });
    } else if (!grid && index > 0) {
      const previous = poses[index - 1];
      position.z = previous.position.z + previous.extent.z + extent.z + .06 * scale;
    }
    bounds.expandByPoint(position.clone().sub(extent));
    bounds.expandByPoint(position.clone().add(extent));
    poses.push({ position, quaternion, scale, extent });
  }
  return { poses, bounds };
}
