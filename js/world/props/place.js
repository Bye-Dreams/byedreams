// Surface probing: where exactly is the rock / sand under a storytelling object?
//
//   const probe = createProbe(scene, env, regions)
//     regions: [{ id, x, z, r, yLo, yHi }] — vertical columns (metres) around each object
//   probe.top(id, x, z, below = +Infinity) → highest upward-facing surface y at (x, z) inside the
//     region and ≤ `below`, or null. Falls back to env.rockSDF (bisection) and finally env.heightAt.
//   probe.sand(x, z) → env.heightAt(x, z) (NaN-safe)
//
//   skyVisibility(env, x, y, z) → 0..1, the cosine-weighted fraction of the sky a point sees past the
//     rock (soft cone traces through env.rockSDF; 1 when there is no geology). The same trace, ray set
//     and lift (0.35 m above the sand) as the terrain's baked aSky, so an object lit with it matches the
//     sand around it.
//
// The props are created after the cave, terrain and vegetation modules, so their geometry is in the
// scene: the triangles that fall inside each column are gathered ONCE (one pass over every opaque
// rock / ground mesh, instanced rocks included) and the vertical rays then only test those few. That
// lets the telescope's feet and the sketchbook stand on whatever rock a sibling actually built,
// whatever its shape, without a raycast over a 200k-triangle cave per query.
// Skipped: water, sky, vegetation (alpha-tested leaves would hold a book in mid-air), transparent
// or hidden meshes, shadow / depth-only proxies (colorWrite false: the cave's coarse shadow hull would
// hold the telescope's feet above the rock you see), points / lines, skinned meshes and this module's
// own objects.
import * as THREE from 'three';
import { mulberry32 } from '../../lib/util.js';

// 9 cosine-weighted directions over the upper hemisphere, skipping the horizon (terrain.js SKY_DIRS)
const SKY_DIRS = (() => {
  const out = [];
  const rand = mulberry32(51);
  for (let i = 0; i < 9; i++) {
    const u = (i + rand()) / 9, phi = i * 2.39996;
    const ct = Math.sqrt(1 - u * 0.96), st = Math.sqrt(1 - ct * ct);
    out.push([Math.cos(phi) * st, ct, Math.sin(phi) * st]);
  }
  return out;
})();

export function skyVisibility(env, x, y, z) {
  const sdf = env.rockSDF;
  if (typeof sdf !== 'function') return 1;
  try {
    if (sdf(x, y, z) < 0.05) return 0.15;                 // inside rock (as the terrain's bake)
    let vis = 0;
    for (const d of SKY_DIRS) {
      let t = 0.5, k = 1;
      for (let i = 0; i < 18 && t < 90; i++) {
        const v = sdf(x + d[0] * t, y + d[1] * t, z + d[2] * t);
        if (!(v < 1e3)) break;                            // no rock out there (or the default field)
        k = Math.min(k, v / (0.22 * t));
        if (k < 0.02) break;
        t += Math.max(0.5, v * 0.9);
      }
      vis += Math.max(0, Math.min(1, k));
    }
    return vis / SKY_DIRS.length;
  } catch { return 1; }
}

const SKIP_NAMES = /water|sky|veg|grass|fern|shrub|vine|palm|leaf|frond|creature|props|spray|cloud|blockout-ignore/i;

function skipped(o) {
  for (let p = o; p; p = p.parent) if (p.name && SKIP_NAMES.test(p.name)) return true;
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!m || m.visible === false || m.transparent || m.alphaTest > 0 || m.alphaToCoverage || m.wireframe) return true;
  if (m.colorWrite === false) return true;   // shadow / depth-only proxies (e.g. the cave's coarse shadow hull)
  return false;
}

export function createProbe(scene, env, regions) {
  scene.updateMatrixWorld(true);
  const boxes = regions.map((r) => ({
    ...r, tris: [], box: new THREE.Box3(new THREE.Vector3(r.x - r.r, r.yLo, r.z - r.r), new THREE.Vector3(r.x + r.r, r.yHi, r.z + r.r)),
  }));
  const meshes = [];
  scene.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || skipped(o)) return;
    const g = o.geometry;
    if (!g || !g.attributes.position || g.morphAttributes.position) return;
    meshes.push(o);
  });

  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), tb = new THREE.Box3(), wb = new THREE.Box3();
  const mi = new THREE.Matrix4(), mw = new THREE.Matrix4();

  function gather(mesh, matrix) {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    wb.copy(g.boundingBox).applyMatrix4(matrix);
    const hit = boxes.filter((b) => wb.intersectsBox(b.box));
    if (!hit.length) return;
    const pos = g.attributes.position, idx = g.index;
    const count = idx ? idx.count : pos.count;
    const flip = matrix.determinant() < 0;
    const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const both = m.side === THREE.DoubleSide;
    for (let i = 0; i + 2 < count; i += 3) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      A.fromBufferAttribute(pos, a).applyMatrix4(matrix);
      B.fromBufferAttribute(pos, b).applyMatrix4(matrix);
      C.fromBufferAttribute(pos, c).applyMatrix4(matrix);
      tb.makeEmpty().expandByPoint(A).expandByPoint(B).expandByPoint(C);
      for (const bx of hit) {
        if (!tb.intersectsBox(bx.box)) continue;
        n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A));
        if (flip) n.negate();
        const ny = n.y / (n.length() || 1);
        if (ny < 0.15 && !(both && ny < -0.15)) continue;   // tops only (a ray coming down)
        bx.tris.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
      }
    }
  }

  for (const mesh of meshes) {
    if (mesh.isInstancedMesh) {
      for (let k = 0; k < mesh.count; k++) {
        mesh.getMatrixAt(k, mi);
        gather(mesh, mw.multiplyMatrices(mesh.matrixWorld, mi));
      }
    } else gather(mesh, mesh.matrixWorld);
  }
  const byId = Object.fromEntries(boxes.map((b) => [b.id, b]));

  // Vertical ray through (x, z): barycentric interpolation of y on every triangle containing the point.
  function rayTop(tris, x, z, below) {
    let best = null;
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i], ay = tris[i + 1], az = tris[i + 2], bx = tris[i + 3], by = tris[i + 4], bz = tris[i + 5];
      const cx = tris[i + 6], cy = tris[i + 7], cz = tris[i + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const y = l1 * ay + l2 * by + l3 * cy;
      if (y <= below && (best === null || y > best)) best = y;
    }
    return best;
  }

  function sdfTop(x, z, yHi, yLo) {
    const f = env.rockSDF;
    if (typeof f !== 'function') return null;
    let prev = yHi, inside = false;
    try {
      if (!(Math.abs(f(x, yHi, z)) < 500)) return null;     // the default "no rock" field
      for (let y = yHi; y >= yLo; y -= 0.05) {
        if (f(x, y, z) < 0) { inside = true; let lo = y, hi = prev; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (f(x, m, z) < 0) lo = m; else hi = m; } return (lo + hi) / 2; }
        prev = y;
      }
    } catch { return null; }
    return inside ? prev : null;
  }

  return {
    meshes: meshes.length,
    triangles: (id) => (byId[id] ? byId[id].tris.length / 9 : 0),
    top(id, x, z, below = Infinity) {
      const b = byId[id];
      if (!b) return null;
      const y = rayTop(b.tris, x, z, Math.min(below, b.yHi));
      if (y !== null && y >= b.yLo) return y;
      return sdfTop(x, z, Math.min(below, b.yHi), b.yLo);
    },
    sand(x, z) {
      let h = NaN;
      try { h = env.heightAt(x, z); } catch { /* terrain missing */ }
      return Number.isFinite(h) ? h : 0;
    },
  };
}
