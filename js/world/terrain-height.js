// Terrain shape — the crescent coral-sand beach of the cove, the exterior beach beyond the arch and
// the seabed of the bay (docs/ART_BIBLE.md §4). Pure JS (no three.js), deterministic.
//
//   WATERLINE                      re-export of layout.WATERLINE (the mean waterline, y = 0; sand on the
//                                  camera side) — kept here for older importers
//   createShape({ rockDist, mounds, logs }) → shape
//     shape.height(x, z)           ground height (m): sand above the water, seabed below it
//     shape.shore(x, z, out)       out.s = signed distance to the waterline (+ on the sand), out.a =
//                                  along-shore arc length (m), returns out
//     shape.normal(x, z, out)      unit ground normal (central differences, 8 cm) → out = [x, y, z]
//   rockDist(x, z)                 optional: distance (m) from the sand surface to the geology's rock
//                                  (a cached grid of env.rockSDF, see terrain.js). Wind-blown sand drifts
//                                  against the seaward (windward) foot of every rock on the dry beach and
//                                  the swash scours a shallow moat around rocks it reaches.
//   mounds = [{ x, z, r }]         extra stand-alone stones (used when there is no geology)
//   logs = [{ ax, az, bx, bz, r }] driftwood lying on the sand (capsules, r = half thickness): the wind
//                                  heaps a drift against the seaward (windward) side and a low skirt all
//                                  round, so the wood sits bedded in the sand instead of on it
//
// Profile (s = distance from the waterline, metres):
//   sand   1:13 foreshore for 11 m, a soft berm (+0.028 / m) up to the camera (y ≈ 0.92 at s ≈ 13),
//          then a gently rising back-beach; beyond the arch a low vegetated dune behind the exterior
//          beach (kept ≤ 2 m so headland H1 stays visible over it). Small undulations (5–15 cm over
//          3–8 m) on the dry sand only; faint beach cusps and a swash crest at the top of the swash.
//   seabed −0.075 / m for 25 m, then a flatter sandy bay 2–3 m deep, a reef step past the arch mouth
//          (z ≈ −40) and the open-sea drop to −15…−35 m beyond z −90; soft mounds grow with depth.
// No ridges, ripples or stripes in the geometry: grain-scale detail is the material's job.
import { createNoise } from '../lib/noise.js';
import { smoothstep, clamp } from '../lib/util.js';
import { WATERLINE } from '../layout.js';

export { WATERLINE };

const SEGS = (() => {
  const out = [];
  let acc = 0;
  for (let i = 0; i < WATERLINE.length - 1; i++) {
    const [ax, az] = WATERLINE[i], [bx, bz] = WATERLINE[i + 1];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz, len = Math.sqrt(len2);
    out.push({ ax, az, dx, dz, len2, len, s0: acc });
    acc += len;
  }
  return out;
})();

const sq = (v) => v * v;
// Smooth ramp: ≈ max(0, x) with the corner rounded over ±k.
const softRamp = (x, k) => (x <= -k ? 0 : x >= k ? x : (x + k) * (x + k) / (4 * k));

export function createShape({ rockDist = null, mounds = [], logs = [], seed = 4111 } = {}) {
  const N = createNoise(seed);
  const q = { s: 0, a: 0 };

  function shore(x, z, out = q) {
    let best = Infinity, sign = 1, arc = 0;
    for (let i = 0; i < SEGS.length; i++) {
      const g = SEGS[i];
      let t = ((x - g.ax) * g.dx + (z - g.az) * g.dz) / g.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (g.ax + g.dx * t), ez = z - (g.az + g.dz * t);
      const d2 = ex * ex + ez * ez;
      if (d2 < best) {
        best = d2;
        arc = g.s0 + g.len * t;
        // sand lies to the left of the walking direction (camera side)
        sign = g.dx * ez - g.dz * ex >= 0 ? 1 : -1;
      }
    }
    out.s = sign * Math.sqrt(best);
    out.a = arc;
    return out;
  }

  // Beach profile above the waterline.
  function landProfile(s) {
    const fore = s - softRamp(s - 11, 2.5);                    // 1:13 foreshore, rounded into the berm
    const berm = softRamp(s - 11, 2.5) - softRamp(s - 25, 4);   // +0.028 / m
    const back = softRamp(s - 25, 4);                           // back-beach
    return fore / 13 + berm * 0.028 + back * 0.012;
  }

  // Seabed depth below the waterline (positive metres) before the regional terms.
  function bayDepth(u) {
    return u * 0.075 - softRamp(u - 25, 4) * 0.03;              // −0.075 / m, then −0.045 / m
  }

  function rawHeight(x, z, sh) {
    const s = sh.s, a = sh.a;
    let h;
    if (s >= 0) {
      h = landProfile(s);
      // exterior beach: a low vegetated dune behind the sand (beyond the arch only)
      const ext = smoothstep(-34, -50, z) * smoothstep(18, 40, x);
      if (ext > 0) h += ext * 1.7 * smoothstep(17, 42, s) * (0.75 + 0.5 * N.perlin2(a * 0.03, 4.2));
    } else {
      const u = -s;
      h = -bayDepth(u);
      // reef step past the arch mouth, then the open-sea drop; both stay away from the beaches
      const offshore = smoothstep(6, 26, u);
      h -= 4.2 * smoothstep(-35, -48, z) * offshore;
      h -= 21 * smoothstep(-55, -112, z) * smoothstep(14, 60, u);
      // soft seabed mounds and sand patches, growing with depth
      h += 0.16 * N.fbm2(x / 9 + 3.3, z / 9, 3) * smoothstep(2, 12, u);
      h += 0.9 * N.fbm2(x / 31 + 5, z / 31, 2) * smoothstep(12, 40, u);
    }
    // dry sand: gentle undulations, 5–15 cm over 3–8 m (none in the swash, which smooths the sand)
    const dry = smoothstep(2.5, 8, s);
    if (dry > 0) {
      h += dry * (0.085 * N.fbm2(x / 6.5 + 40, z / 6.5, 3) + 0.018 * N.perlin2(x / 2.4, z / 2.4 + 7));
    }
    // swash zone: faint beach cusps (horns and bays every ~15 m) and the swash crest with a
    // shallow runnel behind it
    const swashW = smoothstep(-2.5, 0.5, s) * (1 - smoothstep(4.5, 8, s));
    if (swashW > 0) {
      const cusp = Math.sin(a * (2 * Math.PI / 15.5) + 1.8 * N.perlin2(a * 0.04, 3.1));
      h += 0.028 * cusp * swashW;
      const crestAt = 3.6 + 0.6 * cusp + 0.5 * N.perlin2(a * 0.07, 8.2);
      h += 0.03 * Math.exp(-sq((s - crestAt) / 1.3)) - 0.018 * Math.exp(-sq((s - crestAt - 2.4) / 1.4));
    }
    return h;
  }

  // Sand against rock: a drift heaped on the seaward (windward — the breeze comes off the sea) foot,
  // a thin skirt all round, and a shallow scour moat where the swash reaches the rock.
  const g = { x: 0, z: 0 };
  function rockSand(x, z, h, s) {
    if (!rockDist) return 0;
    const d = rockDist(x, z);
    if (!(d < 1.6) || d < -0.6) return 0;
    const e = 0.25;
    g.x = rockDist(x + e, z) - rockDist(x - e, z);
    g.z = rockDist(x, z + e) - rockDist(x, z - e);
    const gl = Math.hypot(g.x, g.z) || 1;
    // seaward = against the inland gradient of s (approximated by the local beach slope direction)
    const q1 = shore(x + e, z, { s: 0, a: 0 }).s - shore(x - e, z, { s: 0, a: 0 }).s;
    const q2 = shore(x, z + e, { s: 0, a: 0 }).s - shore(x, z - e, { s: 0, a: 0 }).s;
    const ql = Math.hypot(q1, q2) || 1;
    const sea = Math.max(0, -(g.x * q1 + g.z * q2) / (gl * ql));
    const w = Math.exp(-sq(Math.max(d, 0) / (0.45 + 0.5 * sea)));
    const dry = smoothstep(2.5, 6, s), wet = smoothstep(-0.5, 0.5, s) * (1 - dry);
    return w * (dry * (0.045 + 0.13 * sea) - wet * 0.05);
  }

  function height(x, z) {
    const sh = shore(x, z, q);
    const s = sh.s;
    let h = rawHeight(x, z, sh);
    if (s > -1) h += rockSand(x, z, h, s);
    // stand-alone stones: a sand drift wraps the base, heaped on the seaward side
    for (let i = 0; i < mounds.length; i++) {
      const m = mounds[i];
      const dx = x - m.x, dz = z - m.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > m.r * 2.6) continue;
      const sea = d > 1e-4 ? clamp(-(dx * m.sx + dz * m.sz) / d, -1, 1) : 0; // 1 on the seaward side
      const ring = Math.exp(-sq((d - m.r * 0.95) / (m.r * (0.45 + 0.35 * Math.max(0, sea)))));
      h += m.r * ring * (0.07 + 0.08 * Math.max(0, sea));
    }
    // driftwood: a drift heaped against the seaward side of each piece, a thin skirt all round
    for (let i = 0; i < logs.length; i++) {
      const L = logs[i];
      if (x < L.minX || x > L.maxX || z < L.minZ || z > L.maxZ) continue;
      const dx = L.bx - L.ax, dz = L.bz - L.az;
      const t = clamp(((x - L.ax) * dx + (z - L.az) * dz) / (dx * dx + dz * dz), 0, 1);
      const ex = x - (L.ax + dx * t), ez = z - (L.az + dz * t);
      const d = Math.sqrt(ex * ex + ez * ez) - L.r;
      if (d < -L.r * 0.6) continue;
      const sea = d > -L.r ? clamp(-(ex * L.sx + ez * L.sz) / (Math.hypot(ex, ez) + 1e-4), 0, 1) : 0;
      const w = 0.12 + 0.9 * L.r + 0.5 * L.r * sea;
      h += L.r * (0.22 + 0.45 * sea) * Math.exp(-sq(Math.max(d, 0) / w)) * (1 - 0.3 * Math.abs(2 * t - 1));
    }
    return h;
  }

  const E = 0.08;
  function normal(x, z, out = [0, 1, 0]) {
    const hx = (height(x + E, z) - height(x - E, z)) / (2 * E);
    const hz = (height(x, z + E) - height(x, z - E)) / (2 * E);
    const inv = 1 / Math.hypot(hx, 1, hz);
    out[0] = -hx * inv; out[1] = inv; out[2] = -hz * inv;
    return out;
  }

  // The seaward direction at each mound / log (downhill toward the waterline) is fixed once.
  for (const L of logs) {
    const mx = (L.ax + L.bx) / 2, mz = (L.az + L.bz) / 2, e = 0.5;
    const a = shore(mx + e, mz, { s: 0, a: 0 }).s - shore(mx - e, mz, { s: 0, a: 0 }).s;
    const b = shore(mx, mz + e, { s: 0, a: 0 }).s - shore(mx, mz - e, { s: 0, a: 0 }).s;
    const l = Math.hypot(a, b) || 1;
    L.sx = a / l; L.sz = b / l;
    const pad = L.r * 2.5 + 0.6;
    L.minX = Math.min(L.ax, L.bx) - pad; L.maxX = Math.max(L.ax, L.bx) + pad;
    L.minZ = Math.min(L.az, L.bz) - pad; L.maxZ = Math.max(L.az, L.bz) + pad;
  }
  for (const m of mounds) {
    const e = 0.5;
    const a = shore(m.x + e, m.z, { s: 0, a: 0 }).s - shore(m.x - e, m.z, { s: 0, a: 0 }).s;
    const b = shore(m.x, m.z + e, { s: 0, a: 0 }).s - shore(m.x, m.z - e, { s: 0, a: 0 }).s;
    const l = Math.hypot(a, b) || 1;
    m.sx = a / l; m.sz = b / l;   // points inland (away from the sea); the drift is on the opposite side
  }

  return { height, shore, normal };
}
