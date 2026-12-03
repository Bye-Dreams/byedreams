// Where plants can grow, found by probing the geology (env.rockSDF) from the one locked view.
// The camera never moves, so placement is art-directed in screen space (docs/ART_BIBLE.md §3) and
// resolved to world points on the real rock surfaces.
//
//   toScreen(x, y, z) → [sx, sy, depth]     normalized screen position in the locked 16:9 view (0 = top)
//   screenRay(sx, sy) → { o: Vector3, d: Vector3 }
//   createProbe(env) → probe | null (null when there is no geology)
//     probe.sdf(x, y, z)                    env.rockSDF
//     probe.march(o, d, maxT) → t | null    first rock hit along a ray (conservative sphere tracing)
//     probe.normal(x, y, z) → Vector3       outward rock normal (SDF gradient)
//     probe.screenHit(sx, sy, maxT) → { p, n, t } | null    the rock seen through a screen point
//     probe.edge(sx, sy0, sy1) → { p, n, sy } | null        scanning down a screen column from the top,
//                                            the last rock point above the opening (the arch's lip edge),
//                                            refined by bisection to ≈ 0.1 px
//     probe.surfaces({ sx:[a,b], sy:[a,b], step, up, maxT }) → [{ p, n, sx, sy }]
//                                            visible rock points facing up (n.y > up) — ledges, tops
//     probe.visible(p) → bool                no rock between the camera and p
//     probe.clearance(p, h) → bool           open air above p for a plant h metres tall
import * as THREE from 'three';
import { VIEW } from '../layout.js';

const cam = (() => {
  const c = new THREE.PerspectiveCamera(VIEW.fov, VIEW.refAspect, 0.1, 5000);
  c.position.set(...VIEW.position);
  c.lookAt(...VIEW.target);
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return c;
})();
const tv = new THREE.Vector3();

export function toScreen(x, y, z) {
  tv.set(x, y, z).project(cam);
  return [0.5 + 0.5 * tv.x, 0.5 - 0.5 * tv.y, tv.z];
}

export function screenRay(sx, sy) {
  const d = new THREE.Vector3(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  return { o: cam.position.clone(), d };
}

export function createProbe(env) {
  if (typeof env.rockSDF !== 'function') return null;
  const sdf = (x, y, z) => env.rockSDF(x, y, z);
  // the default SDF answers "no rock" everywhere
  let any = false;
  for (const p of [[-30, 10, -10], [0, 26, -30], [35, 10, -30], [-25, 5, 5], [30, 8, 0]]) {
    const v = sdf(p[0], p[1], p[2]);
    if (Number.isFinite(v) && v < 200) { any = true; break; }
  }
  if (!any) return null;

  const LIP = 2.2;   // conservative step factor (the geology's gradient can exceed 1)
  function march(o, d, maxT = 140) {
    let t = 0.2;
    for (let i = 0; i < 260 && t < maxT; i++) {
      const v = sdf(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
      if (v < 0.03) return t;
      t += Math.max(0.04, v / LIP);
    }
    return null;
  }
  function normal(x, y, z) {
    const e = 0.12;
    return new THREE.Vector3(
      sdf(x + e, y, z) - sdf(x - e, y, z),
      sdf(x, y + e, z) - sdf(x, y - e, z),
      sdf(x, y, z + e) - sdf(x, y, z - e),
    ).normalize();
  }
  function screenHit(sx, sy, maxT = 140) {
    const { o, d } = screenRay(sx, sy);
    const t = march(o, d, maxT);
    if (t == null) return null;
    const p = o.clone().addScaledVector(d, t);
    return { p, n: normal(p.x, p.y, p.z), t };
  }
  function edge(sx, sy0 = 0, sy1 = 0.6, maxT = 140) {
    let prev = null;
    for (let sy = sy0; sy <= sy1; sy += 0.008) {
      const h = screenHit(sx, sy, maxT);
      if (h) { prev = { h, sy }; continue; }
      if (!prev) continue;                       // sky from the top of the column: no lip here
      let a = prev.sy, b = sy, best = prev.h;
      for (let i = 0; i < 6; i++) {
        const m = (a + b) / 2, hm = screenHit(sx, m, maxT);
        if (hm) { a = m; best = hm; } else b = m;
      }
      return { p: best.p, n: best.n, sy: a };
    }
    return null;
  }
  function surfaces({ sx = [0, 1], sy = [0, 1], step = 0.01, up = 0.6, maxT = 140 } = {}) {
    const out = [];
    for (let y = sy[0]; y <= sy[1]; y += step) {
      for (let x = sx[0]; x <= sx[1]; x += step) {
        const h = screenHit(x, y, maxT);
        if (h && h.n.y > up) out.push({ ...h, sx: x, sy: y });
      }
    }
    return out;
  }
  function visible(p) {
    const o = cam.position, d = p.clone().sub(o);
    const L = d.length();
    d.divideScalar(L);
    const t = march(o, d, L - 0.4);
    return t == null;
  }
  function clearance(p, h) {
    return sdf(p.x, p.y + h * 0.4, p.z) > h * 0.25 && sdf(p.x, p.y + h * 0.85, p.z) > h * 0.3;
  }
  return { sdf, march, normal, screenHit, edge, surfaces, visible, clearance };
}
