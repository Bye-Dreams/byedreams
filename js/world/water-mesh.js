/**
 * Water — the surface mesh, fitted to the fixed view.
 *
 * A polar sector around the camera: columns at equal azimuth steps over the view's horizontal field
 * (+ margin), rows at equal DEPRESSION-ANGLE steps from the nearest water out to the far plane. A
 * flat sea seen from eye height then gets an almost uniform vertex spacing on screen (a few pixels),
 * dense where the swash and breakers are 10–30 m away and coarse toward the horizon, where the sea is
 * shaded per pixel anyway. Nothing is built behind the camera or outside the frame.
 * Positions are world space at y = 0 (the mesh keeps an identity matrix); the vertex shader displaces.
 *
 * buildSectorGrid({ eye: Vector3, yaw, halfAngle, rMin, rMax, rowStep, colStep }) → BufferGeometry
 *   yaw = azimuth of the view direction (atan2(dir.x, −dir.z)), angles in radians.
 */
import * as THREE from 'three';

export function buildSectorGrid({ eye, yaw, halfAngle, rMin, rMax, rowStep, colStep }) {
  const h = Math.max(0.3, eye.y);
  const tMin = Math.atan(h / rMax), tMax = Math.atan(h / rMin);
  const rows = Math.max(8, Math.ceil((tMax - tMin) / rowStep));
  const cols = Math.max(8, Math.ceil((2 * halfAngle) / colStep));
  const pos = new Float32Array((rows + 1) * (cols + 1) * 3);
  let v = 0;
  for (let r = 0; r <= rows; r++) {
    // far → near; the first row sits exactly at rMax
    const t = tMin + ((tMax - tMin) * r) / rows;
    const dist = h / Math.tan(t);
    for (let c = 0; c <= cols; c++, v++) {
      const a = yaw - halfAngle + (2 * halfAngle * c) / cols;
      pos[v * 3] = eye.x + Math.sin(a) * dist;
      pos[v * 3 + 1] = 0;
      pos[v * 3 + 2] = eye.z - Math.cos(a) * dist;
    }
  }
  const index = new Uint32Array(rows * cols * 6);
  let k = 0;
  const row = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * row + c, b = a + 1, d = a + row, e = d + 1;
      // counter-clockwise seen from above (+Y normal)
      index[k++] = a; index[k++] = d; index[k++] = b;
      index[k++] = b; index[k++] = d; index[k++] = e;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(eye.x, 0, eye.z), rMax + 10);
  return g;
}
