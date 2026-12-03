// Overgrowth of the arch (docs/ART_BIBLE.md §3, §4 zone 1; BRIEF_V3 §1; Stray 7.webp): a few deliberate
// MASSES of hanging foliage with open sky between them — never an even fringe of separate ropes.
//
//   planOvergrowth(probe, rand, density) → { strands, roots, skirts, blobs, ferns, probe }
//     Authored in the locked view's screen space (MASSES below) and resolved on the real lip edge
//     (probe.edge): every strand top is seated on the rock and every strand DRAPES — it falls under
//     gravity and slides over the rock it meets, so the junction masses run down the walls.
//       strands   [{ pts: Vector3[], mass, u, edgeness, phase, freq, lag, amp, leaf, kind }]   leafy garlands;
//                 kind = 'ivy' (≈ 60 %), 'climber' (≈ 20 %: a broad heart-leaf climber, pothos / philodendron
//                 habit — bigger, lighter yellow-green leaves held flat) or 'fern' (≈ 20 %: a spray of hanging
//                 sword-fern fronds at the top instead of a garland); each curtain keeps 1–2 bare gaps
//       roots     [{ pts, r, phase }]       strangler-fig aerial roots among the junction masses
//       skirts    [{ p, n, w, h, mass, edgeness }]  columns of the dense leafy skirt under the lip edge
//                                           (h m tall, a ragged hem) that the garlands emerge from
//       blobs     [{ c, R, n, mass }]       jungle canopy sitting on the shoulders, silhouetted against
//                                           the sky so the frame edge is organic (pachira rosettes)
//       ferns     [{ p, n }]               epiphytic ferns tucked into the masses (vegetation.js places them)
//   addOvergrowth({ vines, canopy, bark, solid }, plan, rand)
//       vines  heart-leaf cards (scanned shrub_03 leaves tinted the bible's leaf green): garlands of big
//              leaves held out all round the stem (a leafy silhouette), thinning toward the tip; the skirts
//       canopy palmate rosette cards (scanned pachira leaves) filling the shoulder blobs
//       solid  the sword-fern fronds (vertex-colour pinnae on a rachis; vegetation.js's strap-leaf mesh)
//       bark   the aerial roots: a few, thick where they leave the lip (≈ 2 px), knotted, wandering a
//              little as they fall and tapering to a thread, so they fade out below a pixel instead of
//              ending as straight wires
//
// The four masses: the LEFT JUNCTION where the lintel meets the cove wall (the longest: 7–10 m, draping
// down the wall edge, roots, canopy on top), a medium LEFT CURTAIN free against the sky, a medium-long
// RIGHT CURTAIN, and the RIGHT JUNCTION draping down the right leg (roots, canopy). A few short tufts
// break the bare lip next to them; the middle of the lip stays bare sky. Free-hanging foliage stays above screen y 0.30 and away from the moon
// (0.33, 0.26) and the golden-hour sun (0.595, 0.461); only the wall-draping masses go lower, over rock.
//
// Shading is authored per leaf: the vertex colour darkens the inside of a mass (near the lip, among the
// middle strands, close to the rock) and lightens its outer strands and lower tips — a dark core with a
// lit rim — and the same depth goes into the leaf's ambient occlusion (VegAcc.sky → aSky), so the sky light
// does not flatten the core again; leaf normals lean toward the camera and out of the mass so it shades as
// one rounded form, and backlit leaves glow through (the material's translucency).
// Wind (veg-materials.js, the shared gust field): each mass sways as a body (shared phase), long strands
// slowly and wider (0.15–0.22 Hz, 4–10 cm at the tip), short ones quicker (0.25–0.35 Hz), all lagging the
// palms by 0.5–1.5 s; leaf blades flutter on top; roots barely move; the canopy rocks gently.
import * as THREE from 'three';
import { ATLAS, W } from './veg-geometry.js';
import { toScreen } from './veg-anchors.js';
import { addTube } from './veg-plants.js';
import { addSwordFronds } from './veg-rock.js';
import { VIEW } from '../layout.js';

// sx = screen range on the lip; len = [shortest, longest] strand (m); wall = which side drapes down the
// wall (−1 left, +1 right, 0 free); maxSy = how low the foliage may reach on screen; canopy = shoulder blobs;
// skirt = height (m) of the dense leafy band under the lip that the strands emerge from.
const MASSES = [
  { name: 'left junction', sx: [0.137, 0.212], len: [4.0, 11.0], skirt: 2.8, wall: -1, maxSy: 0.47, spacing: 0.26, roots: 3, canopy: 3, ferns: 1 },
  { name: 'left curtain', sx: [0.23, 0.27], len: [2.0, 6.6], skirt: 1.8, wall: 0, maxSy: 0.3, spacing: 0.3, roots: 0, canopy: 1, ferns: 1 },
  { name: 'right curtain', sx: [0.7, 0.748], len: [2.6, 8.2], skirt: 2.0, wall: 0, maxSy: 0.3, spacing: 0.3, roots: 1, canopy: 1, ferns: 1 },
  { name: 'right junction', sx: [0.826, 0.899], len: [3.5, 9.5], skirt: 2.6, wall: 1, maxSy: 0.44, spacing: 0.28, roots: 2, canopy: 3, ferns: 1 },
];
// short tufts on the bare lip between the masses: [sx, length m]
const TUFTS = [[0.291, 1.6], [0.302, 0.9], [0.783, 2.4], [0.795, 1.3]];
const AVOID = [{ x: 0.33, y: 0.26, r: 0.07 }, { x: 0.595, y: 0.461, r: 0.08 }];
const CLEAR = 0.3;                 // a strand hangs at least this far from the rock (its leaves reach ~0.3 m)
const STEP = 0.1;                  // strand resolution (m)
const CAM = new THREE.Vector3(...VIEW.position);
const DOWN = new THREE.Vector3(0, -1, 0);

const avoided = (sx, sy) => AVOID.some((a) => Math.hypot((sx - a.x) * 1.78, sy - a.y) < a.r * 1.78);

// Seat a point on the rock above it: climb from just below until the rock is reached (null if none).
function seat(probe, x, y, z) {
  let yy = y - 0.6;
  for (let s = 0; s < 40; s++) {
    const v = probe.sdf(x, yy, z);
    if (v < 0.04) return yy;
    yy += Math.max(0.04, v * 0.45);
    if (yy > y + 2.5) return null;
  }
  return null;
}

// Hang a strand from `top`: it falls straight down (with a slight lean), and where it meets rock it is
// pushed back out along the surface normal, so it drapes over bulges and runs down walls.
function drape(probe, top, len, lean, maxSy, clear = CLEAR) {
  const pts = [top.clone()];
  const p = top.clone();
  for (let d = STEP; d <= len; d += STEP) {
    p.x += lean[0] * STEP; p.z += lean[1] * STEP; p.y -= STEP;
    let v = probe.sdf(p.x, p.y, p.z);
    if (v < clear) {
      p.addScaledVector(probe.normal(p.x, p.y, p.z), clear - v + 0.02);
      v = probe.sdf(p.x, p.y, p.z);
      if (v < clear * 0.5) break;                               // wedged in a crack: the strand ends
    }
    const [sx, sy] = toScreen(p.x, p.y, p.z);
    if (sy > maxSy || avoided(sx, sy)) break;
    pts.push(p.clone());
  }
  return pts;
}

// Edge samples across a screen range (null columns skipped).
function traceEdge(probe, sx0, sx1, step) {
  const out = [];
  for (let sx = sx0; sx <= sx1 + 1e-6; sx += step) {
    const e = probe.edge(sx, 0, 0.5);
    if (e && e.p.y > 8) out.push({ ...e, sx });
  }
  return out;
}
const pickEdge = (edge, u) => edge[Math.max(0, Math.min(edge.length - 1, Math.round(u * (edge.length - 1))))];

export function planOvergrowth(probe, rand, density = 1) {
  const plan = { strands: [], roots: [], skirts: [], blobs: [], ferns: [], probe };
  if (!probe) return plan;
  MASSES.forEach((m, mi) => {
    const margin = (m.sx[1] - m.sx[0]) * 0.35;
    const edge = traceEdge(probe, m.sx[0] - margin, m.sx[1] + margin, 0.003);
    const core = edge.filter((e) => e.sx >= m.sx[0] && e.sx <= m.sx[1]);
    if (core.length < 2) return;
    const phase = rand() * 6.283;
    // ---- curtain strands
    const widthM = core[0].p.distanceTo(core[core.length - 1].p);
    const n = Math.max(3, Math.round((widthM / m.spacing) * Math.min(1.2, density)));
    const peak = m.wall ? (m.wall < 0 ? 0 : 1) : 0.3 + 0.4 * rand();   // where the longest strands hang
    // one or two bare gaps where the rock shows through (never at the wall side of a junction)
    const gaps = [];
    for (let g = 0; g < (n > 9 ? 2 : 1); g++) gaps.push(m.wall < 0 ? 0.5 + 0.4 * rand() : m.wall > 0 ? 0.1 + 0.4 * rand() : 0.2 + 0.6 * rand());
    for (let i = 0; i < n; i++) {
      const u = Math.min(1, Math.max(0, (i + 0.15 + 0.7 * rand()) / n));
      if (gaps.some((g) => Math.abs(u - g) < 0.07)) continue;
      const e = pickEdge(core, u);
      const x = e.p.x + (rand() - 0.5) * 0.3, z = e.p.z + (rand() - 0.7) * 1.1;   // a mass ~1 m deep
      const y = seat(probe, x, e.p.y, z);
      if (y == null) continue;
      const env = m.wall ? Math.pow(1 - Math.abs(u - peak), 1.6) : Math.exp(-(((u - peak) / 0.42) ** 2));
      let len = m.len[0] + (m.len[1] - m.len[0]) * env * (0.7 + 0.45 * rand());
      const r = rand();
      if (r < 0.14) len *= 0.35 + 0.25 * rand();                  // a few short ones break the hem
      else if (r > 0.8) len *= 1.35;                                // and some reach on as long curtains
      const lean = [(rand() - 0.5) * 0.08 + m.wall * 0.04, (rand() - 0.5) * 0.06];   // junction strands hug their wall
      const pts = drape(probe, new THREE.Vector3(x, y - 0.05, z), len, lean, m.maxSy);
      if (pts.length < 6) continue;
      const kr = rand();
      plan.strands.push({
        pts, mass: mi, u, edgeness: Math.abs(u - 0.5) * 2, phase: phase + 0.6 * rand(),
        freq: len > 5 ? 0.15 + 0.07 * rand() : 0.24 + 0.1 * rand(), lag: 0.5 + rand(),
        amp: 0.035 + 0.007 * len, leaf: 0.9 + 0.25 * rand(),
        kind: kr < 0.6 ? 'ivy' : kr < 0.8 ? 'climber' : 'fern',
      });
    }
    // ---- the overgrown lip: a dense skirt of foliage under the edge, its hem ragged, thinning out into
    // the margins (the strands above emerge from it)
    let hem = rand() * 10;
    for (const e of edge) {
      const inside = e.sx >= m.sx[0] && e.sx <= m.sx[1];
      const fall = inside ? 1 : 1 - Math.min(1, Math.min(Math.abs(e.sx - m.sx[0]), Math.abs(e.sx - m.sx[1])) / margin);
      if (rand() > 0.3 + 0.7 * fall) continue;
      hem += 0.7 + 0.6 * rand();
      const ragged = 0.65 + 0.35 * Math.sin(hem) * Math.sin(hem * 0.37 + 1.3) + 0.2 * rand();
      const u = (e.sx - m.sx[0]) / (m.sx[1] - m.sx[0]);
      plan.skirts.push({ p: e.p.clone(), n: e.n.clone(), w: 0.3 + 0.7 * fall, h: m.skirt * ragged * (0.45 + 0.55 * fall), mass: mi, edgeness: Math.min(1, Math.abs(u - 0.5) * 2) });
    }
    // ---- aerial roots (strangler fig) among the curtain, the longest down the wall
    for (let k = 0; k < m.roots; k++) {
      const u = m.wall ? Math.abs(peak - Math.pow(rand(), 1.5) * 0.7) : rand();
      const e = pickEdge(core, u);
      const x = e.p.x + (rand() - 0.5) * 0.4, z = e.p.z + (rand() - 0.6) * 0.8;
      const y = seat(probe, x, e.p.y, z);
      if (y == null) continue;
      const lean = [(rand() - 0.5) * 0.04 + m.wall * 0.12, (rand() - 0.5) * 0.04];   // roots seek the wall
      // roots end inside / just below the leaf mass (a long bare root reads as a cable at 60 m)
      const pts = drape(probe, new THREE.Vector3(x, y, z), m.len[1] * (0.45 + 0.3 * rand()), lean, m.maxSy, 0.12);
      if (pts.length > 8) plan.roots.push({ pts, r: 0.075 + 0.035 * rand(), phase: phase + rand(), wob: [rand() * 6.283, 0.5 + 0.7 * rand(), rand() * 6.283] });
    }
    // ---- shoulder canopy: rounded blobs of jungle foliage sitting on the edge, bulging out into the sky
    for (let k = 0; k < m.canopy; k++) {
      const e = pickEdge(edge, (k + 0.2 + 0.6 * rand()) / m.canopy);
      const R = 1.8 + 1.4 * rand();
      const c = e.p.clone().addScaledVector(e.n, R * 0.75).add(new THREE.Vector3(0, R * 0.1, -R * 0.3));
      plan.blobs.push({ c, R, n: e.n.clone(), mass: mi, phase: phase + rand() });
    }
    for (let k = 0; k < m.ferns; k++) {
      const e = pickEdge(core, 0.2 + 0.6 * rand());
      plan.ferns.push({ p: e.p.clone(), n: e.n.clone() });
    }
  });
  // ---- short tufts on the bare lip
  for (const [sx, len] of TUFTS) {
    const e = probe.edge(sx, 0, 0.5);
    if (!e || e.p.y < 8) continue;
    plan.skirts.push({ p: e.p.clone(), n: e.n.clone(), w: 0.6, h: 0.5 + 0.4 * rand(), mass: -1, edgeness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const x = e.p.x + (rand() - 0.5) * 0.7, z = e.p.z + (rand() - 0.6) * 0.6;
      const y = seat(probe, x, e.p.y, z);
      if (y == null) continue;
      const l = len * (0.5 + 0.6 * rand());
      const pts = drape(probe, new THREE.Vector3(x, y - 0.05, z), l, [0, 0], 0.3);
      if (pts.length < 4) continue;
      plan.strands.push({ pts, mass: -1, u: 0.5, edgeness: 0.6, phase: rand() * 6.283, freq: 0.26 + 0.1 * rand(), lag: 0.5 + rand(), amp: 0.03, leaf: 0.85 + 0.2 * rand(), kind: i === 0 ? 'fern' : 'ivy' });
    }
  }
  return plan;
}

// ------------------------------------------------------------------ geometry
// Leaf tints: shrub_03's scans are yellow-green (linear ≈ 0.23, 0.22, 0.03); VINE brings them to the art
// bible's leaf green (#4E6B3A, no neon). Each leaf drifts a little toward yellow-green or blue-green.
const VINE = [0.29, 0.62, 1.1];
const OLD = [0.62, 0.5, 0.55];                 // a rare yellowing leaf
const ROSETTE = [0.78, 0.86, 0.95];            // pachira is already a deep green
const CLIMBER = [0.4, 0.8, 0.8];               // the heart-leaf climber: lighter, yellower green than the ivy
const tmpN = new THREE.Vector3(), tmpD = new THREE.Vector3(), tmpO = new THREE.Vector3(), toCam = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function leafColor(base, shade, rand) {
  const old = rand() < 0.02;
  const c = old ? OLD : base;
  const v = shade * (0.8 + 0.4 * rand());
  const hue = (rand() - 0.5) * 0.3;                      // + yellower … − bluer
  return [c[0] * v * (1 + hue), c[1] * v, c[2] * v * (1 - hue)];
}

// One hanging leaf: petiole at p, blade drooping outward along `out`; its face turned half toward the
// camera, half out of the mass (rounded shading of the whole curtain).
function hangLeaf(acc, L, p, out, droop, size, col, wind) {
  tmpD.copy(out).multiplyScalar(1 - droop).addScaledVector(DOWN, droop).normalize();
  toCam.copy(CAM).sub(p).normalize();
  tmpN.copy(out).multiplyScalar(0.5).addScaledVector(toCam, 0.35).addScaledVector(UP, 0.25).normalize();
  acc.leaf(L, [p.x, p.y, p.z], [tmpD.x, tmpD.y, tmpD.z], [tmpN.x, tmpN.y, tmpN.z], size, col, wind);
}

export function addOvergrowth(A, plan, rand) {
  const hearts = ATLAS.heart.slice(0, 6), rosettes = ATLAS.rosette;
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const probe = plan.probe;
  // ---- garlands: big leaves all round the stem, held out sideways so the strand has a leafy silhouette
  for (const s of plan.strands) {
    if (s.kind === 'fern') {
      if (A.solid) {
        A.solid.sky = 0.5;                                                    // in the curtain's shade
        addSwordFronds(A.solid, s.pts[0], CAM, { phase: s.phase, amp: s.amp, freq: s.freq, lag: s.lag }, rand);
        A.solid.sky = 1;
      }
      continue;
    }
    if (s.kind === 'climber') { climber(A.vines, s, rand, hearts.slice(0, 2)); continue; }
    const N = s.pts.length;
    const len = (N - 1) * STEP;
    let ang = rand() * 6.283;
    for (let i = 0; i < N; i += 1 + (rand() < 0.35 ? 1 : 0)) {
      const t = i / Math.max(1, N - 1);
      if (rand() < 0.1 + 0.45 * t * t * t) continue;                           // gaps, thinning to the tip
      const p = s.pts[i];
      const near = Math.min(1, Math.max(0, probeFree(s, i)));
      // dark core, lit rim: under the lip / mid-mass darker, outer strands and lower tips lighter
      const shade = (0.36 + 0.26 * s.edgeness + 0.36 * Math.pow(t, 0.8)) * (0.72 + 0.28 * near);
      A.vines.sky = occlusion(shade);
      const perNode = t < 0.75 ? 2 + (rand() < 0.5 ? 1 : 0) : 1 + (rand() < 0.4 ? 1 : 0);
      const wind = W(0, Math.pow(t, 1.3), s.phase, 0, 0.7, s.amp * Math.min(1.6, 0.6 + len / 8), s.freq, s.lag);
      for (let k = 0; k < perNode; k++) {
        ang += 2.39996 + (rand() - 0.5) * 0.9;
        tmpO.set(Math.cos(ang), 0, Math.sin(ang));
        const size = (0.6 - 0.28 * t) * s.leaf * (0.7 + 0.55 * rand());
        hangLeaf(A.vines, pick(hearts), p.clone().addScaledVector(tmpO, 0.05), tmpO, 0.35 + 0.35 * rand(), size, leafColor(VINE, shade, rand), wind);
      }
    }
  }
  // ---- the skirt under the lip: a dense volume of leaves, dark inside, its lower hem lit
  for (const c of plan.skirts) {
    const k = Math.round((10 + 16 * c.h) * c.w * 0.7);
    const phase = rand() * 6.283;
    const p = new THREE.Vector3();
    for (let i = 0; i < k; i++) {
      const down = Math.pow(rand(), 0.75);                                     // 0 at the lip … 1 at the hem
      p.copy(c.p).add(new THREE.Vector3((rand() - 0.5) * 0.5, -down * c.h, (rand() - 0.65) * 1.0)).addScaledVector(c.n, 0.1);
      if (probe) {
        const v = probe.sdf(p.x, p.y, p.z);
        if (v < 0.2) p.addScaledVector(probe.normal(p.x, p.y, p.z), 0.2 - v);
      }
      const a = rand() * 6.283;
      tmpO.set(Math.cos(a), 0, Math.sin(a)).addScaledVector(c.n, 0.4).setY(0).normalize();
      const shade = (0.3 + 0.32 * Math.pow(down, 1.5) + 0.14 * c.edgeness) * (0.85 + 0.15 * c.w);
      A.vines.sky = occlusion(shade);
      hangLeaf(A.vines, pick(hearts), p, tmpO, 0.3 + 0.45 * rand(), (0.42 + 0.26 * rand()) * (1 - 0.25 * down),
        leafColor(VINE, shade, rand), W(0, 0.3 + 0.5 * down, phase + i * 0.05, 0, 0.6, 0.03, 0.3 + 0.15 * rand(), 0.8));
    }
  }
  // ---- shoulder canopy: rosettes filling a rounded blob; outer leaves lighter, the core dark
  for (const b of plan.blobs) {
    const count = Math.round(30 * b.R * b.R);
    for (let i = 0; i < count; i++) {
      // a point in the ellipsoid, biased to the shell (that is where leaves are)
      const r = Math.pow(rand(), 0.35);
      const th = rand() * 6.283, ph = Math.acos(2 * rand() - 1);
      tmpO.set(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.8, Math.sin(ph) * Math.sin(th));
      const p = b.c.clone().addScaledVector(tmpO, b.R * r);
      if (probe && probe.sdf(p.x, p.y, p.z) < 0.15) continue;
      tmpO.normalize();
      toCam.copy(CAM).sub(p).normalize();
      tmpN.copy(tmpO).multiplyScalar(0.6).addScaledVector(toCam, 0.25).add(new THREE.Vector3(0, 0.25, 0)).normalize();
      tmpD.set(rand() - 0.5, rand() - 0.3, rand() - 0.5).normalize();
      const shade = (0.38 + 0.5 * r * r) * (tmpO.y < -0.2 ? 0.8 : 1);
      A.canopy.sky = occlusion(shade);
      A.canopy.leaf(pick(rosettes), [p.x, p.y, p.z], [tmpD.x, tmpD.y, tmpD.z], [tmpN.x, tmpN.y, tmpN.z], 0.55 + 0.35 * rand(),
        leafColor(ROSETTE, shade, rand), W(r, 0.6, b.phase + i * 0.11, 0.04 * b.R, 0.7, 0.03, 0.5 + 0.3 * rand(), 0.7));
    }
  }
  A.vines.sky = 1; A.canopy.sky = 1;
  // ---- aerial roots: grey-brown, nearly still; thick at the lip with a few nodes, wandering a little as
  // they fall (roots twist around one another), tapering to a sub-pixel thread so they fade out
  for (const r of plan.roots) {
    const pts = r.pts.filter((_, i) => i % 2 === 0 || i === r.pts.length - 1).map((p, i, arr) => {
      const t = i / Math.max(1, arr.length - 1);
      const w = 0.45 * Math.sin(t * 6.283 * r.wob[1] + r.wob[0]) * Math.min(1, t * 3);
      return p.clone().add(new THREE.Vector3(Math.cos(r.wob[2]) * w, 0, Math.sin(r.wob[2]) * w));
    });
    const radiusAt = (t) => (r.r * Math.pow(1 - t, 1.6) + 0.01) * (1 + 0.35 * Math.exp(-((((t * 7 + r.wob[0]) % 1) - 0.5) ** 2) / 0.004));
    addTube(A.bark, pts, r.r, 0.01, [0.3, 0.27, 0.23], (t) => W(0, Math.pow(t, 1.6), r.phase, 0, 0, 0.03, 0.13, 1.2), { radial: 5, vScale: 1.5, radiusAt });
  }
}

// The heart-leaf climber (pothos / philodendron habit): one leaf per node, alternating sides, broad leaves
// (0.3–0.45 m, larger toward the top) held flat and turned out to the light, lighter yellow-green than the
// ivy — a different leaf scale and hue inside the same curtain (Stray 7.webp).
function climber(acc, s, rand, broad) {
  const N = s.pts.length;
  let side = 1;
  for (let i = 1; i < N; i += 2) {
    const t = i / Math.max(1, N - 1);
    if (rand() < 0.08 + 0.3 * t * t) continue;
    const p = s.pts[i];
    side = -side;
    toCam.copy(CAM).sub(p).setY(0).normalize();
    tmpO.set(-toCam.z * side, 0, toCam.x * side).addScaledVector(toCam, 0.6).normalize();
    const shade = (0.5 + 0.25 * s.edgeness + 0.25 * t) * (i < 6 ? 0.8 : 1);
    acc.sky = occlusion(shade);
    const size = (0.45 - 0.15 * t) * (0.85 + 0.3 * rand());
    hangLeaf(acc, broad[Math.floor(rand() * broad.length)], p.clone().addScaledVector(tmpO, 0.04), tmpO, 0.45 + 0.2 * rand(), size,
      leafColor(CLIMBER, shade, rand), W(0, Math.pow(t, 1.3), s.phase, 0, 0.6, s.amp, s.freq, s.lag));
  }
  acc.sky = 1;
}

// Ambient occlusion of a leaf from its authored depth in the mass (shade ≈ 0.3 core … 1 outer rim).
const occlusion = (shade) => Math.max(0.25, Math.min(1, 0.1 + 0.95 * shade));

// 0 = leaf right against the rock (occluded, darker) … 1 = free in the air. Strands drape at CLEAR from
// the rock wherever they touch it, so a point that was pushed out is "near".
function probeFree(s, i) {
  if (!s.pts.length || i === 0) return 0;
  const a = s.pts[i], b = s.pts[i - 1];
  const sideways = Math.hypot(a.x - b.x, a.z - b.z) / STEP;    // pushed out by the rock this step
  return 1 - Math.min(1, sideways * 2.5) * 0.6 - (i < 5 ? (5 - i) * 0.08 : 0);
}
