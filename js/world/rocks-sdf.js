// The cove's geology as one signed distance field (CPU, pure JS — no three.js, so the same code runs in
// the meshing workers and on the main thread). docs/ART_BIBLE.md §4 is the brief: ONE warm karst limestone
// everywhere, bedding planes dipping 8° toward +x, vertical joints every 3–6 m, a tidal notch wherever rock
// meets the sea, jointed blocks with rounded weathering — never smooth blobs, pillars or stalactite teeth.
//
//   const geo = createGeology();
//   geo.sdf(x, y, z, cell)   > 0 air, < 0 rock (metres, |∇| ≈ 1–2.5). `cell` = the smallest feature the
//                            caller can resolve (mesh cell size, AO sample radius …): detail octaves shorter
//                            than ~2 cells are faded out, which both anti-aliases the mesh normals and makes
//                            far / coarse evaluations cheap.
//   geo.strata               { table: Float32Array [lo, hi, hard, hue] per layer, count, sMin, DIP,
//                              coord(x, y, z) } — the bedding planes, shared with the rock shader (the shader
//                              recomputes coord() identically and reads the table from a DataTexture)
//   geo.lipschitz            gradient bound for the narrow-band mesher
//   geo.places               a few named facts: telescopeTop, sketchbookTop, ledges (fern ledges), pools
//                            ({x, z, rx, rz, yaw, level, floor}: the tide pools and their still-water
//                            level), cobbles ({x, z, r, top}), ledgeCleft ([x, y, z]: a joint on the ledge's
//                            top where a tuft can grow)
//   sandAt(x, z)             (export) the bible's beach profile, used to bury the boulders correctly
//
// Bodies (layout coordinates, metres, water y = 0; camera at layout.VIEW):
//   LEFT     cove wall + left leg + arch lintel + right leg as ONE layered mass (so the strata run through)
//   RIGHT    right shoulder: a flat-topped, vegetated block on the back beach, gap to the right leg
//   SHELF    low wave-cut platform at the foot of the left wall, phytokarst-rough, with three tide pools
//   OUTCROP  the telescope ledge: a broad notched remnant growing out of the shelf's tip, its top broken
//            along the bedding into treads stepping down toward the bay and the camera; the highest is a
//            level solution bench at STORY.telescope.at[1] around the tripod, with no rim in front of it
//            (the eye stands below the bench: all three feet stay in view)
//   BOULDERS weathered limestone blocks half buried in the sand (the big foreground block, fallen blocks at
//            the wall foot and around the right leg) — never in open water
//   COBBLES  three flat, lumpy sea-worn stones mostly buried in the sand, lower left
//   SKROCK   the sketchbook rock: one eroded boulder (≈ 1.9 × 1.5 m) sunk a third in the sand, its top
//            falling away beyond a level solution pan under the book
// Nothing beyond the cove is rock here (v6): the sea stacks, the islet and headland H1 were removed at the
// owner's request; the far land (Faroe / Lofoten layers) is js/world/land.js, so sdf() is 1e4 for z ≤ −200.
// Cost: ≈ 3–6 µs per evaluation near the surface; cheap conservative bounds skip the big masses for most
// points (the small bodies are evaluated first), and every detail octave is LOD-limited by `cell`.
import { STORY } from '../layout.js';
import { createNoise } from '../lib/noise.js';
import { mulberry32 } from '../lib/util.js';

// ---------------------------------------------------------------- small math (allocation free)
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function smin(a, b, k) { const h = k - Math.abs(a - b); return h > 0 ? Math.min(a, b) - (h * h * 0.25) / k : Math.min(a, b); }
function smax(a, b, k) { const h = k - Math.abs(a - b); return h > 0 ? Math.max(a, b) + (h * h * 0.25) / k : Math.max(a, b); }
function hashI(n) { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function hash2I(a, b) { return hashI(Math.imul(a, 73856093) ^ Math.imul(b, 19349663)); }
// distance from p to an axis-aligned box (0 inside) — a lower bound of the distance to anything inside it
function boxDist(x, y, z, b) {
  const dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function sdEllipsoid(x, y, z, rx, ry, rz) {
  const ax = x / rx, ay = y / ry, az = z / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / rx, by = ay / ry, bz = az / rz;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}

// Signed distance to a 2D polyline in plan (x, z): negative on the RIGHT of the walking direction
// (rock side by convention). Open ends extend as rays so the sign stays meaningful past them.
function makePlanLine(pts) {
  const n = pts.length - 1, seg = [];
  for (let i = 0; i < n; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    seg.push({ ax, az, dx, dz, l2, first: i === 0, last: i === n - 1 });
  }
  return function planDist(x, z) {
    let best = Infinity, sign = 1;
    for (let i = 0; i < seg.length; i++) {
      const s = seg[i];
      let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2;
      if (t < 0 && !s.first) t = 0; else if (t > 1 && !s.last) t = 1;
      const ex = x - (s.ax + s.dx * t), ez = z - (s.az + s.dz * t);
      const d2 = ex * ex + ez * ez;
      if (d2 < best) { best = d2; sign = s.dx * ez - s.dz * ex >= 0 ? 1 : -1; }
    }
    return sign * Math.sqrt(best);
  };
}

// ---------------------------------------------------------------- the strata (bedding planes)
// s = y + DIP·x + warp: planes dip 8° down toward +x; a gentle warp keeps them from looking ruled.
export const DIP = Math.tan((8 * Math.PI) / 180);
export function strataCoord(x, y, z) {
  return y + DIP * x + 0.8 * Math.sin(0.029 * x + 1.3) * Math.cos(0.023 * z - 0.4) + 0.35 * Math.sin(0.061 * z + 0.017 * x);
}
const S_MIN = -60, S_MAX = 260, S_BIN = 0.25;
function buildStrata(seed) {
  const rand = mulberry32(seed);
  const lo = [], hi = [], hard = [], hue = [];
  let s = S_MIN;
  while (s < S_MAX) {
    const r = rand();
    // mostly 1.1–2.6 m beds with the odd massive 3.5–4.5 m bed (the cliff-forming layers)
    const t = r < 0.18 ? 3.4 + 1.2 * rand() : 1.1 + 1.6 * rand() * rand() + 0.3 * rand();
    lo.push(s); hi.push(s + t);
    hard.push(t > 3 ? 0.65 + 0.35 * rand() : rand()); // massive beds are hard → they stand proud
    hue.push(rand());
    s += t;
  }
  const count = lo.length;
  const table = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { table[i * 4] = lo[i]; table[i * 4 + 1] = hi[i]; table[i * 4 + 2] = hard[i]; table[i * 4 + 3] = hue[i]; }
  // s → layer lookup in S_BIN bins (each bin starts at the layer containing its lower edge)
  const bins = new Int32Array(Math.ceil((S_MAX - S_MIN) / S_BIN) + 2);
  let li = 0;
  for (let b = 0; b < bins.length; b++) {
    const sb = S_MIN + b * S_BIN;
    while (li < count - 1 && hi[li] <= sb) li++;
    bins[b] = li;
  }
  function layerOf(sv) {
    let b = Math.floor((sv - S_MIN) / S_BIN);
    if (b < 0) return 0; if (b >= bins.length) return count - 1;
    let l = bins[b];
    while (l < count - 1 && hi[l] <= sv) l++;
    return l;
  }
  return { table, count, lo, hi, hard, hue, layerOf, sMin: S_MIN, sMax: S_MAX, DIP, coord: strataCoord };
}


// Smooth 1D value noise from an integer hash (cheap; −0.5 … 0.5)
function vn1(t, seed) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return hash2I(i, seed) * (1 - u) + hash2I(i + 1, seed) * u - 0.5;
}

// A weathered limestone block: a convex polytope (top, bottom, 5–8 fractured side faces, bevels) with
// smoothed edges — reads as a broken, rounded block rather than a primitive. Planes in local space.
// opts: sides, bevels (weathered top chamfers), jitter (face depth variation), vertical (upright sides),
// tilt (random top tilt, default 0.12).
function makePolyRock(seed, hx, hy, hz, opts = {}) {
  const rand = mulberry32(seed);
  const planes = [];
  const add = (nx, ny, nz, d) => { const l = Math.hypot(nx, ny, nz); planes.push([nx / l, ny / l, nz / l, d]); };
  const topTilt = opts.tilt == null ? 0.12 : opts.tilt;
  add((rand() - 0.5) * topTilt, 1, (rand() - 0.5) * topTilt, hy);                // top
  add(0, -1, 0, hy);                                                              // bottom (buried)
  const sides = opts.sides || 6 + Math.floor(rand() * 3);
  const a0 = rand() * Math.PI * 2, jit = opts.jitter == null ? 0.14 : opts.jitter;
  for (let i = 0; i < sides; i++) {
    const a = a0 + (i + (rand() - 0.5) * 0.55) * (Math.PI * 2 / sides);
    const c = Math.cos(a), s = Math.sin(a);
    // ellipse support distance in that direction, jittered (fracture faces at different depths)
    const r = Math.sqrt((hx * c) ** 2 + (hz * s) ** 2) * (1 - jit / 2 + jit * rand());
    add(c, opts.vertical ? 0 : (rand() - 0.35) * 0.35, s, r);
  }
  const bevels = opts.bevels == null ? 4 : opts.bevels;
  for (let i = 0; i < bevels; i++) {                                              // weathered top edges
    const a = a0 + rand() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const r = Math.sqrt((hx * c) ** 2 + (hz * s) ** 2);
    add(c * 0.75, 0.66, s * 0.75, (r * 0.75 + hy * 0.66) * (0.86 + 0.08 * rand()));
  }
  return planes;
}
function sdPolyRock(planes, x, y, z, k) {
  let d = -Infinity;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const v = p[0] * x + p[1] * y + p[2] * z - p[3];
    d = i === 0 ? v : smax(d, v, k);
  }
  return d;
}

// The beach profile of ART_BIBLE §4 (the terrain module builds the same one): mean waterline polyline,
// 1:13 for 11 m inland, then a soft berm. Used to bury the boulders to the right depth.
const WATERLINE = [[-30, 11], [-14, 7], [-6, 4.5], [-2, 3], [2, 1], [6, -2.5], [10, -7], [14, -12], [18, -18], [23, -27], [28, -38], [36, -53], [48, -72], [66, -92], [90, -108], [130, -124]];
export function sandAt(x, z) {
  let best = 1e9, sign = 1;
  for (let i = 0; i < WATERLINE.length - 1; i++) {
    const [ax, az] = WATERLINE[i], [bx, bz] = WATERLINE[i + 1];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const ex = x - (ax + dx * t), ez = z - (az + dz * t), d = Math.hypot(ex, ez);
    if (d < best) { best = d; sign = dx * ez - dz * ex >= 0 ? 1 : -1; }
  }
  const s = sign * best;
  if (s < 0) return -Math.min(-s, 25) * 0.075;
  return Math.min(s, 11) / 13 + Math.max(0, Math.min(s - 11, 14)) * 0.028 + Math.max(0, s - 25) * 0.01;
}

// ---------------------------------------------------------------- geology
export function createGeology(seed = 2207) {
  const N = createNoise(seed);        // large forms
  const D = createNoise(seed + 11);   // surface detail
  const strata = buildStrata(seed + 5);
  const { lo, hi, hard, layerOf } = strata;
  const TEL = STORY.telescope.at;     // tripod foot on the ledge
  const SKB = STORY.sketchbook.at;    // sketchbook centre on its rock

  // Detail octave weight: features shorter than ~2 cells cannot be meshed — fade them out.
  const lod = (lambda, cell) => sstep(1.4 * cell, 2.8 * cell, lambda);

  // Joints: 2D cellular noise in plan → distance to the nearest joint plane (F2 − F1)/2 and a block id.
  const jt = { e: 0, id: 0 };
  function joints(x, z, size) {
    // rotate into the joint set's strike (N 20° E) so fissures are not axis aligned
    const u = (x * 0.94 + z * 0.342) / size, v = (z * 0.94 - x * 0.342) / size;
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    let f1 = 9, f2 = 9, id = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const h = hash2I(iu + a, iv + b), h2 = hash2I(iv + b + 911, iu + a - 313);
      // jittered, slightly elongated cells (blocks longer along the strike)
      const px = a + 0.15 + 0.7 * h - fu, py = (b + 0.15 + 0.7 * h2 - fv) * 1.25;
      const d = px * px + py * py;
      if (d < f1) { f2 = f1; f1 = d; id = (iu + a) * 7919 + (iv + b) * 104729; } else if (d < f2) f2 = d;
    }
    jt.e = 0.5 * (Math.sqrt(f2) - Math.sqrt(f1)) * size; jt.id = id;
    return jt;
  }

  // Multi-octave surface relief (positive = recess), LOD-limited. amp in metres at the 6.5 m octave.
  function relief(x, y, z, cell, amp) {
    let s = 0, a = amp, f = 1 / 6.5;
    for (let o = 0; o < 4; o++) {
      const w = lod(1 / f, cell);
      if (w <= 0) break;
      s += w * a * D.perlin3(x * f + o * 17.3, y * f * 1.15 - o * 9.1, z * f + o * 5.7);
      a *= 0.5; f *= 2.07;
    }
    return s;
  }

  // Karren: sharp-crested solution relief (pits, runnels, knife-edge ridges) at 0.4–2.2 m — the texture
  // that makes coastal limestone read as rock instead of a smooth blob. Positive = recess. LOD-limited.
  function karren(x, y, z, cell, amp) {
    let s = 0, a = amp, f = 1 / 2.2;
    for (let o = 0; o < 3; o++) {
      const w = sstep(3 * cell, 6 * cell, 1 / f);
      if (w <= 0) break;
      const r = 1 - Math.abs(D.perlin3(x * f - o * 3.1, y * f * 0.7 + o * 7.7, z * f + o * 1.9));
      s += w * a * (r * r - 0.45);
      a *= 0.55; f *= 2.2;
    }
    return s;
  }

  // Layered limestone: the face `base` (≈ horizontal distance, negative in rock) is split into bedding
  // slabs that each stand proud or recess by their own amount, with vertical joints cutting the beds into
  // blocks. Exact-ish SDF (union of rounded slabs) → flat ledges, square-ish overhangs, crisp bed edges.
  // Joints are narrow steep-walled slots (half-width 7.5 % of the spacing, but never narrower than the
  // mesh can resolve, so distant joints stay visible as wider grooves) and neighbouring joint blocks
  // stand out by different amounts, so the face reads as stacked, jointed blocks rather than rounded
  // pillows. P = protrusion range (m), J = joint slot depth (m), jsize = joint spacing (m).
  function layered(base, x, y, z, cell, P, J, jsize, roundR, jScale = 1) {
    const s = strataCoord(x, y, z);
    const L = layerOf(s);
    const bw = lod(jsize * 0.4, cell);
    let jid = 0, jg = 0;
    if (bw > 0) {
      const jn = joints(x, z, jsize);
      const hw = Math.max(0.075 * jsize, 1.3 * cell);
      const g = 1 - sstep(hw * 0.3, hw, jn.e);
      jg = J * jScale * g * bw;
      jid = jn.id;
    }
    const along = (x * 0.73 - z * 0.68) * 0.06;
    let best = Infinity, offMax = -Infinity;
    for (let l = L - 1; l <= L + 1; l++) {
      if (l < 0 || l >= strata.count) continue;
      // hard beds stand proud; each joint block steps in or out and its face leans by up to ±14° (a planar
      // fracture face: overhanging lips and set-back toes instead of convex pillows); ledges come and go
      // along the wall
      const lean = 0.5 * jScale * bw * (hash2I(jid + 911, l * 5 + 3) - 0.5) * (s - 0.5 * (lo[l] + hi[l]));
      const off = P * (0.8 * (0.5 - hard[l]) + 0.5 * jScale * bw * (hash2I(jid, l) - 0.5) + 0.3 * vn1(along + l * 3.17, l)) + lean + jg;
      if (off > offMax) offMax = off;
      const slab = Math.max(lo[l] - s, s - hi[l]);
      best = smin(best, smax(base + off, slab, roundR), 0.14);
    }
    // the core: the most recessed face of the neighbourhood (keeps the inside negative and metric)
    return smin(best, base + offMax + 0.05, 0.3);
  }

  // Phytokarst: the sharp, pitted relief of limestone in the spray zone (Krabi / Phang Nga shores) —
  // knife-edged crests along the zero set of a noise with broad solution pits between them. Positive =
  // recess (mean ≈ 0.3·amp). Wavelengths 1.3 m → 0.25 m, LOD-limited like the other octaves.
  function phyto(x, y, z, cell, amp) {
    let s = 0, a = amp, f = 1 / 1.3;
    for (let o = 0; o < 3; o++) {
      const w = sstep(2.5 * cell, 5 * cell, 1 / f);
      if (w <= 0) break;
      const r = 1 - Math.abs(D.perlin3(x * f + o * 5.3, y * f * 0.8 - o * 2.9, z * f + o * 8.1));
      const r2 = r * r;
      s += w * a * (0.5 - r2 * r2);
      a *= 0.42; f *= 2.3;
    }
    return s;
  }
  // Runnels: vertical solution flutes (rinnenkarren) on steep faces, 0.3–0.5 m apart, fading out
  // 0.4–1.6 m under the crest. `under` = metres below the crest. Positive = recess.
  function flutes(x, y, z, cell, amp, under) {
    const w = lod(0.32, cell) * sstep(0.02, 0.2, under) * (1 - sstep(0.4, 1.6, under));
    if (w <= 0) return 0;
    const r = Math.max(0, 1 - 2.4 * Math.abs(D.perlin3(x * 2.3 + 11, y * 0.32, z * 2.3 - 4)));
    return w * amp * (r * r - 0.3);
  }

  // Tidal notch: an undercut 0.5–1.5 m deep between y −0.3 and 1.6 wherever rock stands in the sea.
  function notch(x, y, z, depth) {
    const t = (y - 0.55) / 0.85;
    return depth * Math.exp(-t * t) * (0.8 + 0.4 * vn1((x - z) * 0.12, 77));
  }

  // ================================================================ LEFT: cove wall + arch + legs
  // Inner face of the cove wall in plan at the waterline (rock on the right of the walking direction,
  // i.e. toward −x). It runs from beside the camera to the left leg of the arch and bends seaward.
  const wallPlan = makePlanLine([[-11.5, 34], [-14.5, 18], [-16.6, 8.5], [-19.2, 0.5], [-22.2, -8.5], [-25.4, -17.5], [-28.6, -25.5], [-30.9, -31.5], [-34.5, -39], [-46, -47], [-70, -52]]);
  // Two fern ledges on the visible face (flat tops following the 8° dip) + a high one under the shoulder:
  // [z from, z to, top y at x = −22, thickness, protrusion]
  const LEDGES = [[-5, -17, 4.3, 1.0, 1.7], [-9, -22, 9.3, 1.1, 1.4], [-17, -27, 15.2, 1.3, 1.6]];
  // The bridge: a 15 m deep lintel (z −22…−37) spanning the bay mouth; the opening is a squarish arch
  // (superellipse) in the x-y plane: crown y ≈ 25 over x 0…8, shoulders y ≈ 18 at x −25 / +30.
  // The soffit flares seaward (+5 m over its depth), so the lip the camera sees against the sky — the
  // seaward edge — sits high in the frame while the cove-facing face stays a massive lintel.
  const AR = { z0: -21.5, z1: -37.5, xc: 4.6, w: 35.4, H: 24.2, flare: 0.36, p: 3.3, top: 41 };
  function archOpening(x, y, z) {
    // irregular lip: big asymmetric undulation + a little relief along the edge
    const lipN = 1.9 * N.perlin2(x * 0.045 + 2.2, 7.7) + 1.0 * N.perlin2(x * 0.13 - 1.1, 3.3) + 0.55 * N.perlin2(x * 0.27 + 5, z * 0.1) + 0.06 * (z + 29);
    // the sides (legs) get buttresses and bays so the opening never reads as a smooth tunnel mouth
    const side = 2.6 * N.perlin2(y * 0.075 + 3.1, z * 0.03 + x * 0.01) + 1.2 * N.perlin2(y * 0.19 - 2, z * 0.08);
    const u = (x - AR.xc - side * sstep(0.45, 0.85, Math.abs((x - AR.xc) / AR.w)) * Math.sign(x - AR.xc)) / AR.w;
    // a squarish opening (high exponent): the shoulders stay high, so the top corners open to the sky
    const H = AR.H + AR.flare * clamp01((AR.z0 - z) / (AR.z0 - AR.z1)) * (AR.z0 - AR.z1) + lipN - 0.5 * sstep(-0.2, 0.9, u);
    const v = Math.max(y, 0) / H;
    const r = Math.pow(Math.pow(Math.abs(u), AR.p) + Math.pow(v, AR.p), 1 / AR.p);
    return (r - 1) * Math.min(AR.w, H) * 0.9; // negative inside the opening
  }
  const LEFT_BOX = [-80, -12, -50, 60, 52, 40];
  // a cheap lower bound of leftMass (plan distance and the lintel's slab, minus every displacement)
  const lbBridgeOf = (y, z) => Math.max(z - AR.z0 - 1.6 - 0.06 * Math.max(0, 25 - y), AR.z1 - z, y - AR.top - 3.2);
  function leftMass(x, y, z, cell, wp, lbBridge) {
    // ---- cove wall: plan distance, leaning profile, big lateral bulges
    // The camera sees this face almost edge-on, so any bulge along z turns into a vertical rounded column
    // on screen: the bulges are stretched along the strike (≈ 33 m) and vary more with height, so the
    // face reads as stacked horizontal overhangs cut by joints rather than as pillows.
    const bulge = 2.0 * N.perlin2(z * 0.03 + 1.7, y * 0.05 + 0.4) + 0.5 * N.perlin2(z * 0.07 - 3.3, y * 0.13 + 2.2);
    // a bellied mid-section (y 3–12) over a notched foot, leaning back above 14 m
    const lean = -1.3 * sstep(1.5, 6, y) * (1 - sstep(10, 16, y)) + 0.07 * Math.max(0, y - 14) - 0.35 * Math.min(y, 0);
    let wall = wp + lean - bulge;
    // the headland top (jungle) ~ 34–42 m, lower toward the camera
    const wTop = 33 + 6 * sstep(10, -25, z) + 3 * N.perlin2(x * 0.03, z * 0.03);
    wall = smax(wall, y - wTop, 4);
    // ---- the bridge (rock between the cove-facing face z0 and the seaward face z1)
    let base = wall, open = 50;
    if (lbBridge < wall + 8 || z < -12) {
      const slab = Math.max(z - (AR.z0 + 1.6 * N.perlin2(x * 0.05, y * 0.05 + 5) - 0.06 * (y - 25)), AR.z1 - z);
      const aTop = AR.top + 3 * N.perlin2(x * 0.035 + 9, 1.3);
      let bridge = Math.max(slab, y - aTop, x - 58 - 2 * N.perlin2(y * 0.06, z * 0.06));
      open = archOpening(x, y, z);
      bridge = smax(bridge, -open, 2.5);
      // the left leg grows out of the cove wall; near the arch the wall must not close the opening
      // (the carve is an infinite tunnel in z, so it fades out toward the cove)
      base = smin(wall, bridge, 5);
      const carveW = sstep(-13, -21, z);
      if (carveW > 0) base = smax(base, -open - 30 * (1 - carveW), 2);
    }
    // far from the surface: no detail needed (the magnitude stays a safe bound for the mesher)
    if (base > 9 || base < -12) return base;
    // on the arch's soffit the small relief is calmed (no hanging "teeth" at the lip)
    const soffit = (1 - sstep(1, 7, open)) * sstep(11, 19, y);
    // (the soffit's beds step a little less than the walls': a curved roof cut by strongly stepped beds
    // turns into a contour map of flowing, agate-like bands; its joints stay calm, so no blocks hang from
    // the lip)
    let f = layered(base, x, y, z, cell, 1.5 - 0.2 * soffit, 1.0, 4.4, 0.1, 1 - 0.45 * soffit);
    // fern ledges: proud beds with flat tops that run part-way along the face
    for (let i = 0; i < LEDGES.length; i++) {
      const L = LEDGES[i];
      const top = L[2] - DIP * (x + 22) + 0.15 * vn1(z * 0.4, 31 + i);
      const zc = (L[0] + L[1]) / 2, zh = Math.abs(L[0] - L[1]) / 2;
      const span = Math.abs(z - zc) - zh;                         // > 0 past the ledge's ends
      const prot = L[4] * (0.75 + 0.5 * vn1(z * 0.3, 7 + i)) - Math.max(0, span) * 0.9;
      const ld = Math.max(wp + lean * 0.4 - prot, Math.abs(y - (top - L[3] / 2)) - L[3] / 2);
      if (ld < f + 1.2) f = smin(f, smax(ld, -wp - 3, 0.5) + karren(x, y, z, cell, 0.06), 0.45);
    }
    // alcove at the wall's foot (≈ 4 × 3 × 2 m), opening toward the cove near z −8
    const al = sdEllipsoid(x + 20.6, y - 1.0, z + 8.2, 1.7, 1.65, 2.2);
    f = smax(f, -al, 0.7);
    // notch where the wall stands in the sea, none under sand or high up
    f += notch(x, y, z, 1.05) * sstep(-6, 2, -x - 14 + 0.3 * z) * sstep(4, -6, y);
    f += relief(x, y, z, cell, 0.24 * (1 - 0.65 * soffit)) + karren(x, y, z, cell, 0.17 * (1 - 0.6 * soffit));
    return f;
  }

  // ================================================================ RIGHT: shoulder on the back beach
  // A flat-topped, vegetated block ~10 m high at the right edge of the frame (its sea face catches the
  // late sun); the beach runs out past it, under the arch's right shoulder.
  const rsPlan = makePlanLine([[44, 30], [31, 14], [24.5, 4], [21.5, -6], [20.2, -13.5], [21.4, -18.6], [26, -21.2], [34, -21.8], [48, -21]]);
  const RIGHT_BOX = [14, -10, -30, 70, 18, 36];
  function rightMass(x, y, z, cell, rp) {
    const bulge = 1.2 * N.perlin2(z * 0.07 + 5.1, y * 0.07) + 0.7 * N.perlin2(x * 0.09 - 2, y * 0.1 + 6);
    const lean = 0.08 * Math.max(0, y - 5) - 0.8 * sstep(1.5, 5, y) * (1 - sstep(6, 8.5, y)) + 0.3 * Math.max(0, -y);
    let base = rp + lean - bulge;   // rock on the left of this walking direction
    const top = 9.6 + 1.0 * N.perlin2(x * 0.07 + 3, z * 0.07) + 2.2 * sstep(26, 40, x);
    base = smax(base, y - top, 1.6);
    if (base > 8 || base < -10) return base;
    let f = layered(base, x, y, z, cell, 1.2, 0.95, 4.0, 0.2);
    f += relief(x, y, z, cell, 0.45) + karren(x, y, z, cell, 0.12);
    return f;
  }

  // ================================================================ SHELF + TIDE POOLS
  // A low wave-cut platform at the wall's foot, its top 0.25–0.6 m above the sea, rough with phytokarst
  // and cut by a 2.6 m joint net. Three tide pools are carved into it: irregular basins holding still
  // water at their own level, a few cm under the lowest point of their rim (`level`, measured on the
  // field itself below). The material draws that water surface; the sea never reaches them.
  const shelfPlan = makePlanLine([[-23, 9.5], [-12.5, 6.2], [-9.5, 3.4], [-8.6, 0.0], [-10.8, -4.0], [-14.5, -7.6], [-19.5, -10.2], [-26, -12]]);
  const SHELF_BOX = [-30, -6, -16, -5, 4, 14];
  const shelfPd = (x, z) => shelfPlan(x, z) - 0.9 * N.perlin2(x * 0.21, z * 0.21) - 0.4 * N.perlin2(x * 0.6 + 3, z * 0.6);
  // top 0.25–0.6 m above the sea, falling toward its seaward lip
  const shelfTop = (x, z, pd) => 0.42 + 0.14 * N.perlin2(x * 0.18 + 7, z * 0.18) - 0.18 * sstep(-2.5, 0.3, pd);
  // [x, z, rx, rz, depth, yaw]; `rim` = the shelf's top at the centre (the basin is cut down from it)
  const POOLS = [[-15.6, -2.2, 1.3, 0.95, 0.4, 0.5], [-12.3, 2.0, 0.9, 0.68, 0.42, -0.4], [-18.4, -6.3, 0.8, 0.6, 0.42, 0.9]].map(([x, z, rx, rz, depth, yaw], i) => ({
    i, x, z, rx, rz, depth, yaw, c: Math.cos(yaw), s: Math.sin(yaw), rim: shelfTop(x, z, shelfPd(x, z)), level: 0,
  }));
  function shelf(x, y, z, cell) {
    const pd = shelfPd(x, z);
    const top = shelfTop(x, z, pd) + 0.06 * D.perlin2(x * 0.9, z * 0.9) * lod(1.1, cell);
    let f = smax(pd + 0.25 * Math.max(0, -y - 1) - 0.3 * Math.min(0, y), y - top, 0.35);
    // tide pools: half-ellipsoid basins with wavy outlines
    let inPool = 0;
    for (let i = 0; i < POOLS.length; i++) {
      const p = POOLS[i], dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz > (p.rx + 1.2) * (p.rx + 1.2)) continue;
      const u = dx * p.c - dz * p.s, v = dx * p.s + dz * p.c;
      const e = sdEllipsoid(u + 0.15 * N.perlin2(v * 1.6 + i * 3.1, 2.2), y - p.rim, v + 0.12 * N.perlin2(u * 1.8 - i, 4.4), p.rx, p.depth, p.rz);
      f = smax(f, -e, 0.12);
      inPool = Math.max(inPool, 1 - sstep(-0.25, 0.1, e));
    }
    f += notch(x, y, z, 0.5) * sstep(-1.5, 0.5, pd);
    // the platform's top: phytokarst pits and knife-edged crests, open joints; calmer on the pool floors
    const joint = 0.06 * (1 - sstep(0.0, 0.4, joints(x, z, 2.6).e)) * lod(1.0, cell);
    f += relief(x, y, z, cell, 0.16) + (1 - 0.7 * inPool) * (phyto(x, y, z, cell, 0.12) + joint);
    return f;
  }
  // water levels: a few cm under the lowest point of each basin's rim (bisection on the field itself)
  for (const p of POOLS) {
    let rimMin = Infinity;
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, u = Math.cos(a) * p.rx * 1.18, v = Math.sin(a) * p.rz * 1.18;
      const x = p.x + u * p.c + v * p.s, z = p.z - u * p.s + v * p.c;
      let lo2 = -0.6, hi2 = 1.6;
      if (shelf(x, lo2, z, 0.04) > 0) continue;            // open to the sea here (no rim): ignore
      for (let it = 0; it < 22; it++) { const m = (lo2 + hi2) / 2; if (shelf(x, m, z, 0.04) < 0) lo2 = m; else hi2 = m; }
      rimMin = Math.min(rimMin, lo2);
    }
    p.level = (Number.isFinite(rimMin) ? rimMin : p.rim) - 0.04;
  }

  // ================================================================ OUTCROP (telescope ledge)
  // A remnant of the cove wall's beds left standing on the shelf's tip: ≈ 5.4 × 4 m where it grows out of
  // the shelf, 3.1 m high (wider than tall: never a pillar or a plinth). Its top is broken along the
  // bedding into treads: a level solution bench at STORY.telescope.at[1] around the tripod (≥ 1.25 m of
  // floor), dip-slope treads stepping down toward the bay (+x) and the camera, and scarp steps falling to
  // the shelf on the landward side — so its silhouette climbs from the shelf and steps down to the sea
  // instead of running flat. Profile: a flared foot merging into the shelf, the tidal notch cut deepest on
  // the sea sides, faces leaning back toward the treads. Convex edges are sharp (phytokarst crests and
  // pits), runnels flute the steep faces under each crest, soft beds recess as grooves along the 8° dip,
  // and two irregular joint clefts split the mass.
  const OC = { x: -9.4, z: 0.4, c: Math.cos(0.3), s: Math.sin(0.3), r0: 2.7, r1: 2.0 };
  // plan direction from the tripod toward the camera (layout.VIEW): the eye stands ≈ 0.5 m BELOW the
  // bench, 17.7 m away, so every bit of rim in front of the tripod rises into the line of sight to its feet
  const CAMV = (() => { const dx = -2.5 - TEL[0], dz = 17 - TEL[2], l = Math.hypot(dx, dz); return [dx / l, dz / l]; })();
  const OUTCROP_BOX = [-13.2, -3.4, -2.6, -5.8, 4.0, 3.4];
  const ocLocal = (x, z) => { const dx = x - OC.x, dz = z - OC.z; return [dx * OC.c - dz * OC.s, dx * OC.s + dz * OC.c]; };
  const ocW = (lx, lz) => lx * 0.86 + lz * 0.5 + 0.18 * N.perlin2(lz * 0.9 + 7.7, lx * 0.45 - 2.2);   // toward the bay
  const ocQ = (lx, lz) => lz * 0.95 - lx * 0.3 + 0.16 * N.perlin2(lx * 0.8 + 9.1, 1.9);                // toward the camera
  const ocL = (lx, lz) => -lx * 0.95 + lz * 0.3 + 0.16 * N.perlin2(lz * 1.1 - 6.3, lx * 0.5 + 4.4);    // landward
  // riser lines (each ≥ 1.25 m from the tripod's foot) and tread tops (bed boundaries, strata coordinate)
  const ocT = (() => {
    const [tx, tz] = ocLocal(TEL[0], TEL[2]);
    const sTop = strataCoord(TEL[0], TEL[1], TEL[2]);
    const bedIn = (a, b, dflt) => { for (let l = 0; l < strata.count; l++) if (lo[l] > a && lo[l] < b) return lo[l]; return dflt; };
    const w0 = tx * 0.86 + tz * 0.5, q0 = tz * 0.95 - tx * 0.3, l0 = -tx * 0.95 + tz * 0.3;
    const sB = bedIn(sTop - 0.85, sTop - 0.5, sTop - 0.65);
    const sC = bedIn(sB - 1.2, sB - 0.75, sB - 0.95);
    const sL1 = bedIn(sTop - 0.8, sTop - 0.45, sTop - 0.6), sL2 = bedIn(sL1 - 1.1, sL1 - 0.6, sL1 - 0.85);
    return { wB: w0 + 1.4, wC: w0 + 2.35, qF: q0 + 1.35, lL1: l0 + 1.35, lL2: l0 + 2.2, sB, sC, sF: sB + 0.1, sL1, sL2 };
  })();
  function outcrop(x, y, z, cell) {
    const [lx, lz] = ocLocal(x, z);
    const s = strataCoord(x, y, z);
    const sea = sstep(-1.6, 0.4, shelfPlan(x, z));
    // plan: a lobed superellipse
    // (v7: rounder and more irregular in plan — lobes at two scales — so it reads as an eroded remnant, not a
    // squared block)
    const wx = lx + 0.38 * N.perlin2(lz * 0.45 + 3.1, y * 0.12 + 0.7) + 0.12 * N.perlin2(lz * 1.3 - 2.2, y * 0.4 + 1.9);
    const wz = lz + 0.3 * N.perlin2(lx * 0.5 - 1.3, y * 0.12 + 5.5) + 0.1 * N.perlin2(lx * 1.4 + 4.4, y * 0.4 - 3.3);
    const pu = Math.abs(wx) / OC.r0, pv = Math.abs(wz) / OC.r1;
    const pd = (Math.pow(Math.pow(pu, 2.1) + Math.pow(pv, 2.1), 1 / 2.1) - 1) * 2.0;
    // profile (+ = recess): flared foot, the notch (deepest toward the sea), a slight bulge over it, lean-back
    const nt = (y - 0.6) / 0.38;
    // (v7 fix: the sea-facing tidal notch bites deeper — ≈ 0.6 m under a 0.9 m-high roof — so the seaward
    // side reads undercut by the water rather than standing on a plinth line)
    const nt2 = (y - 0.55) / 0.48;
    let prof = -0.45 * sstep(0.5, -0.4, y) + (0.06 + 0.3 * sea) * Math.exp(-nt * nt) * (0.7 + 0.6 * vn1((lx - lz) * 0.9, 6))
      + 0.34 * sea * Math.exp(-nt2 * nt2) * (0.75 + 0.5 * vn1((lx + lz) * 0.7 + 3.0, 7))
      + 0.12 * Math.max(0, y - 1.6)
      // v7: the upper beds are weathered back — the mass narrows as it rises (≈ 0.5 m over the top 1.7 m),
      // so the faces lean back from the notch like a worn remnant instead of standing as a plinth
      + 0.18 * sstep(1.2, 3.0, y) * (y - 1.2);
    // v6d: the camera-facing face (q ≈ 1.9) read as one flat slab: an eroded undercut bites into its left
    // half (≈ 0.6 m deep, y 0.75–1.65, its roof the bed above standing proud), and a shallower, ragged
    // notch runs on along the face under the bench's front-right corner
    const cf = sstep(1.0, 1.7, ocQ(lx, lz));
    if (cf > 0) {
      const bx = (x + 9.35) / 0.95, by = (y - 1.2) / 0.42;
      const bite = 0.62 * Math.exp(-bx * bx - by * by) * (0.8 + 0.5 * vn1(y * 3.1 + x * 1.3, 41));
      const ly = (y - 1.78) / 0.14;
      const lip = -0.1 * Math.exp(-ly * ly) * Math.exp(-bx * bx * 0.6);   // the bed over it stands proud
      const ny2 = (y - 1.05) / 0.3;
      const rag = 0.17 * Math.exp(-ny2 * ny2) * sstep(-8.6, -7.6, x) * (0.6 + 0.9 * vn1(x * 1.7, 43));
      prof += cf * (bite + rag + lip);
    }
    const b = pd + prof;
    if (b > 2.5) return b;
    // the bench: level over the tripod's floor, rising outside it into a broken rim on the landward side
    // and behind. In front of the tripod (the wedge the camera looks across) there is no rim: the bench
    // eases down 4 cm toward its front edge and then rolls off, so the line of sight to all three feet
    // clears the rock (camera 0.5 m below the bench)
    const tdx = x - TEL[0], tdz = z - TEL[2], tr = Math.sqrt(tdx * tdx + tdz * tdz);
    // (v7 fix: the level seat is only what the tripod needs — its feet stand on a 0.6 m circle — so the rest of
    // the top can tilt and step)
    const disc = 1 - sstep(0.85, 1.2, tr);
    const tf = tdx * CAMV[0] + tdz * CAMV[1], tlat = Math.abs(tdx * CAMV[1] - tdz * CAMV[0]);
    const front = sstep(0.55, 1.05, tf) * (1 - sstep(1.0, 1.5, tlat - 0.3 * tf));
    // (v7 fix: the top is no longer a table. It is tilted ≈ 7° down toward the bay and ≈ 3° toward the
    // camera, and broken along the long axis into eroded ledges of uneven height: an older, higher ledge
    // left of the seat (+0.1 m), the seat, then two treads stepping down toward the sea (−0.4, −1.0 m), with
    // ragged riser lines. Past the higher ledge the landward end weathers down in a long rounded ramp to the
    // shelf, so it merges into the shelf and the cove wall's foot instead of ending in a crest or spike.)
    const [tlx, tlz] = ocLocal(TEL[0], TEL[2]);
    const rl = lx - tlx;
    const stepR1 = sstep(0.0, 0.16, rl - 0.95 - 0.22 * N.perlin2(lz * 1.3 + 4.2, 1.7));
    const stepR2 = sstep(0.0, 0.2, rl - 1.75 - 0.3 * N.perlin2(lz * 1.1 - 2.6, 3.9));
    const stepL = sstep(0.0, 0.18, -rl - 0.95 - 0.2 * N.perlin2(lz * 1.4 + 8.1, 5.3));
    const ramp = sstep(-1.55, -3.0, lx + 0.15 * N.perlin2(lz * 0.9 + 1.1, 9.4));
    const tiltT = -0.12 * rl - 0.05 * (lz - tlz);
    const rim = (1 - disc) * (tiltT - 0.4 * stepR1 - 0.6 * stepR2 + 0.1 * stepL * (1 - ramp) - 2.3 * ramp
      + 0.13 * N.perlin2(x * 0.7 + 2, z * 0.7) + 0.07 * N.perlin2(x * 1.6 - 5, z * 1.6 + 1));
    const yTop = TEL[1] - 0.04 * sstep(0.3, 1.2, tf) + rim * (1 - front) - front * 0.14 * sstep(1.25, 1.9, tf);
    // (v7: the edge where the faces meet the top is worn round — tight only right at the tripod's floor; the
    // landward ramp rounded broadly into the shelf)
    let f = smax(b, y - yTop, 0.11 + 0.24 * (1 - disc) + 0.12 * front + 0.5 * ramp);
    // treads: the beds above each tread's bed boundary are gone beyond its broken riser line
    const w = ocW(lx, lz), w2 = w + 0.2 * N.perlin2(lz * 1.3 - 4.1, 2.7), q = ocQ(lx, lz), l = ocL(lx, lz), l2 = l + 0.18 * N.perlin2(lz * 1.5 + 2.2, 8.1);
    // (v7: the risers' edges worn round, k 0.06 → 0.16)
    f = smax(f, Math.min(w - ocT.wB, s - ocT.sB), 0.16);
    f = smax(f, Math.min(w2 - ocT.wC, s - ocT.sC), 0.16);
    f = smax(f, Math.min(q - ocT.qF, s - ocT.sF), 0.12);
    f = smax(f, Math.min(l - ocT.lL1, s - ocT.sL1), 0.16);
    f = smax(f, Math.min(l2 - ocT.lL2, s - ocT.sL2), 0.16);
    // joint clefts, widening upward: across the landward steps, and across the bay-side treads
    const j1 = lx * 0.96 + lz * 0.27 + 1.2 + 0.1 * vn1(lz * 1.4 + y * 0.3, 21);
    const j2 = lx * 0.9 - lz * 0.44 - 1.75 + 0.08 * vn1(lz * 1.6 - y * 0.4, 22);
    f = smax(f, -Math.max(Math.abs(j1) - 0.035 - 0.08 * sstep(1.0, 3.0, y), 0.9 - y), 0.05);
    f = smax(f, -Math.max(Math.abs(j2) - 0.03 - 0.06 * sstep(0.8, 2.6, y), 0.7 - y), 0.04);
    // v6d/v6e: two DIAGONAL joints of the conjugate set (≈ 60° and 64°, leaning toward each other at the top)
    // cut the camera-facing face into three blocks (below): V-grooves ≈ 0.4 m into
    // the rock (≈ 0.4 m wide at the surface) from its outer surface (the field so far: risers and the plan
    // wall alike), notching the rim where they reach the top. They run along z, so behind the face they only
    // touch the plan's edges — outside the tripod's floor.
    {
      const d1 = 0.864 * (x + 8.75) + 0.504 * (y - 3.2) + 0.05 * vn1(y * 2.3 + 1.1, 51);
      const d2 = 0.9 * (x + 9.6) - 0.43 * (y - 3.0) + 0.05 * vn1(y * 2.1 - 4.2, 52);
      const fs = f;                         // the surface so far (treads, risers, clefts): grooves cut from it
      const sk = clamp01((fs + 0.42) / 0.42);
      // v6e: the block left of the wedge stands clearly back from it (≈ 0.3 m, leaning back as it rises) and
      // the block right of it stands ≈ 0.2 m proud below the bench, so both steps turn their faces from the
      // camera and read as dark joints between planes that catch the light differently (set back only a few
      // cm, as in v6d, the face read as one slab; a set-back right block turned its step to the bright bay and
      // read as a pale smear). Off the tripod's floor (tr ≥ 1.35–1.7 m); below the rim on the right, so the
      // sight line to the tripod's feet stays clear.
      const sk2 = clamp01((fs + 0.8) / 0.8);
      const gate = cf * sstep(1.35, 1.7, tr);
      const below = sstep(TEL[1] - 0.15, TEL[1] - 0.6, y);
      f += gate * (0.3 * (0.8 + 0.3 * sstep(0.6, 2.6, y)) * sstep(0.06, -0.06, d2) - 0.2 * below * sstep(-0.06, 0.06, d1)) * sk2;
      f = smax(f, -Math.max(Math.abs(d1) - 0.045 - 0.15 * sk, -fs - 0.42, 0.45 - y, 0.8 * (0.3 - cf), 0.8 * (1.75 - tr)), 0.04);
      f = smax(f, -Math.max(Math.abs(d2) - 0.04 - 0.13 * sk, -fs - 0.36, 0.6 - y, 0.8 * (0.3 - cf), 0.8 * (1.75 - tr)), 0.04);
    }
    if (f > 1.0) return f;
    // soft beds recess as grooves along the dip (no joint blocks); never on the tripod's floor
    const f0 = f;
    f = layered(f, x, y, z, cell, 0.46, 0, 0.01, 0.05, 0);   // (v7: 0.32 → 0.46 — the beds read as layers)
    f = Math.min(f, f0 + 4 * Math.max(0, tr - 1.25));
    // weathering: phytokarst everywhere, runnels under each crest, softer relief — except the floor
    const uB = sstep(ocT.wB - 0.15, ocT.wB + 0.15, w), uC = sstep(ocT.wC - 0.15, ocT.wC + 0.15, w2), uF = sstep(ocT.qF - 0.15, ocT.qF + 0.15, q);
    const uL1 = sstep(ocT.lL1 - 0.15, ocT.lL1 + 0.15, l), uL2 = sstep(ocT.lL2 - 0.15, ocT.lL2 + 0.15, l2);
    let under = yTop - y;
    under += (ocT.sB - s - under) * uB;
    under += (ocT.sC - s - under) * uC;
    under += (ocT.sL1 - s - under) * uL1;
    under += (ocT.sL2 - s - under) * uL2;
    under = Math.min(under, under + (ocT.sF - s - under) * uF);
    const keep = Math.max(sstep(0.04, 0.22, TEL[1] - y), 1 - disc);
    // (v7: broader relief and karren — the faces swell and recess instead of standing as one plane)
    f += keep * (relief(x, y, z, cell, 0.17) + phyto(x, y, z, cell, 0.2) + flutes(x, y, z, cell, 0.16, under) + karren(x, y, z, cell, 0.09));
    // the tripod's floor stays level; elsewhere phytokarst crests may stand a little above the treads (never
    // in front; v7 fix: 0.3 → 0.12 m, so no lone crest spikes out of the silhouette)
    return smax(f, y - yTop - 0.12 * (1 - disc) * (1 - front), 0.05);
  }
  // the ledge's top at (x, z) (bisection on the outcrop alone; for geo.places)
  function ledgeTopAt(x, z) {
    let a = -0.5, b = 4.2;
    if (outcrop(x, a, z, 0.04) > 0) return 0;
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (outcrop(x, m, z, 0.04) < 0) a = m; else b = m; }
    return a;
  }

  // the side planes of a polygon plan (makePolyRock planes 2…) as a 2D smooth-edged convex distance
  function prism(P, x, z, k) {
    let d = -Infinity;
    for (let q = 2; q < P.length; q++) { const p = P[q]; const v = p[0] * x + p[2] * z - p[3]; d = q === 2 ? v : smax(d, v, k); }
    return d;
  }

  // ================================================================ BOULDERS (beach edges, never open water)
  // Weathered limestone blocks: faceted fracture faces with a few chamfers, half buried in the sand (the
  // bible's beach profile, sandAt — the terrain module builds the same one). Fields: x, z, h (top above the
  // sand), half sizes hx / hy / hz, yaw, seed, k (edge rounding), rel / kar (relief / karren, m), and
  // optionally jit (facet jitter), sides, bevels (chamfers), tilt (top tilt), bat (batter per metre down),
  // crack (an open joint), step ([depth, offset]: a top bed set back), pits (solution-pit depth, m).
  const BOULDERS = [
    // foreground group, lower left, cut by the frame edge: one big half-buried block + a small stone (the
    // sea-worn cobbles beside them are COBBLES)
    // (v7: edges worn rounder, k 0.13 → 0.22 — its crisp facets read as a plastic block)
    { x: -8.6, z: 10.8, h: 0.95, hx: 2.3, hy: 1.2, hz: 1.75, yaw: 0.55, seed: 21, k: 0.22, rel: 0.09, kar: 0.12, jit: 0.22, bevels: 3, bat: 0.06, crack: true, step: [0.28, 0.5], pits: 0.03 },
    { x: -5.9, z: 12.8, h: 0.3, hx: 0.62, hy: 0.38, hz: 0.48, yaw: -0.4, seed: 22, k: 0.045, rel: 0.015, kar: 0.05, jit: 0.34, sides: 6, bevels: 1, tilt: 0.3, bat: 0.04, crack: true, pits: 0.025 },
    // fallen blocks at the cove wall's foot and the shelf's landward end
    { x: -15.0, z: 7.2, h: 0.9, hx: 1.45, hy: 0.85, hz: 1.15, yaw: 0.3, seed: 25, k: 0.16, rel: 0.07, crack: true },
    { x: -12.9, z: 9.6, h: 0.45, hx: 0.8, hy: 0.5, hz: 0.7, yaw: -0.6, seed: 26, k: 0.12, rel: 0.05 },
    { x: -17.9, z: -9.2, h: 0.85, hx: 1.1, hy: 0.75, hz: 1.3, yaw: 0.9, seed: 27, k: 0.16, rel: 0.07 },
    // right: at the shoulder's foot and around the right leg (on sand / at the waterline)
    { x: 18.6, z: -14.8, h: 0.95, hx: 1.5, hy: 0.95, hz: 1.25, yaw: 0.2, seed: 28, k: 0.2, rel: 0.08 },
    { x: 19.8, z: -9.8, h: 0.4, hx: 0.8, hy: 0.5, hz: 0.7, yaw: 1.2, seed: 29, k: 0.14, rel: 0.05 },
    { x: 29.5, z: -31.5, h: 1.2, hx: 2.1, hy: 1.35, hz: 1.7, yaw: 0.7, seed: 30, k: 0.3, rel: 0.1 },
    { x: 32.6, z: -36.0, h: 0.8, hx: 1.4, hy: 0.9, hz: 1.2, yaw: -0.3, seed: 31, k: 0.22, rel: 0.08 },
    // v7: talus at the telescope ledge's foot — blocks fallen from its beds onto the shelf and into the
    // shallows, so the outcrop stands in its own debris instead of on a clean plinth line. `ground` = the
    // surface they rest on (the shelf's top / the seabed) instead of the beach profile.
    { x: -10.75, z: 2.95, ground: 0.38, h: 0.42, hx: 0.72, hy: 0.5, hz: 0.55, yaw: 0.9, seed: 61, k: 0.12, rel: 0.05, kar: 0.06, jit: 0.25, bevels: 2, tilt: 0.25, crack: true },
    { x: -7.75, z: 2.55, ground: -0.2, h: 0.55, hx: 0.6, hy: 0.45, hz: 0.5, yaw: -0.5, seed: 62, k: 0.1, rel: 0.04, kar: 0.06, jit: 0.3, sides: 6, bevels: 1, tilt: 0.35 },
    { x: -6.75, z: 1.0, ground: -0.3, h: 0.4, hx: 0.5, hy: 0.4, hz: 0.42, yaw: 0.3, seed: 63, k: 0.1, rel: 0.04, kar: 0.05, jit: 0.3, sides: 5, bevels: 1, tilt: 0.3 },
    { x: -9.35, z: 3.2, ground: 0.3, h: 0.22, hx: 0.36, hy: 0.24, hz: 0.3, yaw: 1.4, seed: 64, k: 0.06, rel: 0.02, kar: 0.04, jit: 0.3, sides: 6, bevels: 1, tilt: 0.4 },
  ].map((o) => {
    const b = { jit: 0.14, bevels: 4, tilt: 0.12, bat: 0.12, crack: false, step: null, pits: 0, ...o };
    if (b.kar == null) b.kar = Math.min(0.12, b.hy * 0.14);
    const R = Math.max(b.hx, b.hz) + 0.6;
    b.y = (b.ground ?? sandAt(b.x, b.z)) + b.h - b.hy;   // centre height: the top sits h above the sand (or `ground`)
    b.c = Math.cos(b.yaw); b.s = Math.sin(b.yaw);
    b.planes = makePolyRock(b.seed, b.hx, b.hy, b.hz, { sides: b.sides, bevels: b.bevels, jitter: b.jit, tilt: b.tilt });
    b.box = [b.x - R, b.y - b.hy - 0.6, b.z - R, b.x + R, b.y + b.hy + 0.6, b.z + R];
    return b;
  });
  function boulder(b, x, y, z, cell) {
    const dx = x - b.x, dz = z - b.z;
    // battered sides: the block widens toward its buried base
    const sc = 1 + b.bat * Math.max(0, b.y + b.hy - y);
    const lx = (dx * b.c - dz * b.s) / sc, lz = (dx * b.s + dz * b.c) / sc;
    let f = sdPolyRock(b.planes, lx, y - b.y, lz, b.k) * sc;
    if (b.crack) {
      // an open joint splitting the block (weathered wider at the top)
      const cd = Math.abs(lx * 0.8 + lz * 0.6 - 0.35 * b.hy) - 0.03 - 0.05 * clamp01((y - b.y) / b.hy + 0.3);
      f = smax(f, -cd, 0.05);
    }
    if (f > 1) return f;
    if (b.step) {
      // a thinner top bed set back on its far side (two beds of the same limestone)
      const step = smax(b.step[1] - (lx * 0.55 - lz * 0.83), (b.y + b.hy - b.step[0]) - y, 0.04);
      f = smax(f, -step, 0.05);
    }
    f += relief(x, y, z, cell, b.rel) + karren(x, y, z, cell, b.kar);
    if (b.pits) f += b.pits * sstep(0.28, 0.5, D.perlin3(x * 3.7 + b.seed, y * 3.7, z * 3.7)) * lod(0.25, cell);
    // a bedding seam or two across the block
    const s = strataCoord(x, y, z), l = layerOf(s);
    f += 0.06 * Math.min(b.hy, 0.6) * (1 - sstep(0.0, 0.1, Math.min(s - lo[l], hi[l] - s))) * lod(0.35, cell);
    return f;
  }

  // Sea-worn cobbles, mostly buried where the swash once reached (lower left of the frame): flat, tilted,
  // lumpy slabs of the same limestone (one broken face each), only their backs showing above the sand —
  // rounded by the waves, not jointed. The material darkens them (geo.places.cobbles).
  // [x, z, half sizes a, b (up), c, yaw, tilt, exposed height]
  const COBBLES = [
    // (v7: thicker and lumpier — they read as flat pancakes lying on the sand)
    [-6.45, 8.5, 0.58, 0.34, 0.44, 0.5, 0.1, 0.27],
    [-5.7, 9.05, 0.34, 0.24, 0.27, -0.7, -0.16, 0.19],
    [-7.25, 7.95, 0.29, 0.2, 0.22, 1.6, 0.2, 0.15],
  ].map(([x, z, a, b, c, yaw, tilt, h], i) => {
    const y = sandAt(x, z) + h - b, R = Math.max(a, c) + 0.3;
    return { x, y, z, a, b, c, i, top: y + b, cy: Math.cos(yaw), sy: Math.sin(yaw), ct: Math.cos(tilt), st: Math.sin(tilt), box: [x - R, y - b - 0.3, z - R, x + R, y + b + 0.3, z + R] };
  });
  function cobble(o, x, y, z, cell) {
    const dx = x - o.x, dy = y - o.y, dz = z - o.z;
    const lx = dx * o.cy - dz * o.sy, lz0 = dx * o.sy + dz * o.cy;
    const ly = dy * o.ct - lz0 * o.st, lz = dy * o.st + lz0 * o.ct;
    // lumpy outline (≈ 20 % of the size) and a lumpy back
    const wl = 0.2 * o.a * N.perlin2(lz * 2.4 + o.i * 5, ly * 2), wz = 0.18 * o.c * N.perlin2(lx * 2.2 - o.i * 3, 1.7);
    const wy = 0.4 * o.b * N.perlin2(lx * 2.6 + o.i * 2.3, lz * 2.6 - 1.1);
    let f = sdEllipsoid(lx + wl, (ly + wy) * (1 + 0.2 * sstep(0, o.b, ly)), lz + wz, o.a, o.b, o.c);  // a lumpy back
    // one face broken off (an old fracture, rounded since)
    f = smax(f, lx * 0.82 + lz * 0.57 - 0.62 * o.a, 0.08 * o.a);
    if (f > 0.4) return f;
    f += relief(x, y, z, cell, 0.03) + phyto(x, y, z, cell, 0.02) + 0.014 * sstep(0.3, 0.5, D.perlin3(x * 6 + o.i * 7, y * 6, z * 6)) * lod(0.12, cell);
    return f;
  }

  // The sketchbook rock (lower right foreground, 6 m from the camera): one eroded limestone boulder sunk
  // about a third of its height in the sand — a broken polygon of fracture faces with weathered, rounded
  // edges (≈ 1.9 × 1.5 m), lumpy shoulders pitted with phytokarst, runnels under the rim and a corner
  // broken off the far side. Its top falls away 3° toward the camera and 9° toward the sea beyond the pan,
  // so no seaward bulk rises behind the book. The top holds a shallow solution pan whose floor is level at
  // STORY.sketchbook.at[1] − 3 cm over ≥ 0.5 m around the book (where it lies); the pan's rim stands
  // 1–8 cm above it.
  const SKR = (() => {
    const yaw = STORY.sketchbook.yaw + 0.25, by = STORY.sketchbook.yaw, sand = sandAt(SKB[0], SKB[2]);
    return {
      x: SKB[0] + 0.1, z: SKB[2] - 0.04, c: Math.cos(yaw), s: Math.sin(yaw), bc: Math.cos(by), bs: Math.sin(by),
      floor: SKB[1] - 0.03, tilt: Math.tan((3 * Math.PI) / 180), tiltSea: Math.tan((9 * Math.PI) / 180), sand,
      plan: makePolyRock(41, 0.95, 1, 0.76, { sides: 7, bevels: 0, jitter: 0.2, vertical: true }),
      box: [SKB[0] - 1.6, sand - 0.7, SKB[2] - 1.5, SKB[0] + 1.7, SKB[1] + 0.25, SKB[2] + 1.5],
    };
  })();
  function skRock(x, y, z, cell) {
    const S = SKR;
    const dx = x - S.x, dz = z - S.z;
    const lx = dx * S.c - dz * S.s, lz = dx * S.s + dz * S.c;
    // the top: 2.5 cm over the pan floor around the book, falling away beyond it (3° toward the camera-right,
    // 9° toward the sea)
    const proj = (x - SKB[0]) * 0.45 + (z - SKB[2]) * 0.89;
    const yTop = S.floor + 0.025 - (proj > 0 ? S.tilt : S.tiltSea) * Math.abs(proj) * sstep(0.35, 0.95, Math.abs(proj));
    const h = yTop - y;                                               // depth under the top
    // plan: a broken polygon of fracture faces with weathered, rounded edges, lumpy, swelling a little
    // below the sand line (the buried foot)
    const wx = lx + 0.1 * N.perlin2(lz * 1.3 + 1.7, 3.3), wz = lz + 0.08 * N.perlin2(lx * 1.4 - 5.1, 7.9);
    const pd = prism(S.plan, wx, wz, 0.22) - 0.06 * Math.max(0, N.perlin3(x * 1.6, y * 1.6, z * 1.6 + 4));
    let f = smax(pd - 0.1 * sstep(0.15, 0.55, h) - 0.04 * sstep(0.0, 0.2, h), -h, 0.17);   // rounded shoulder
    f = smax(f, S.sand - 0.45 - y, 0.1);
    // a corner broken off the far side, a shallow bite out of the right flank
    f = smax(f, -0.7 * lx + 0.71 * lz - 0.87, 0.06);
    f = smax(f, 0.28 - Math.hypot(lx - 0.9, lz + 0.42, (y - yTop) * 0.8), 0.05);
    if (f > 0.5) return f;
    // the solution pan: level floor at S.floor, wavy outline, aligned with the book
    const bx = (x - SKB[0]) * S.bc - (z - SKB[2]) * S.bs, bz = (x - SKB[0]) * S.bs + (z - SKB[2]) * S.bc;
    const pan = (Math.hypot((bx + 0.04 * N.perlin2(bz * 4, 1.1)) / 0.72, (bz + 0.03 * N.perlin2(bx * 4, 2.2)) / 0.6) - 1) * 0.6;
    f = smax(f, Math.min(y - S.floor, -pan), 0.08);
    // weathering (pits, crests, runnels under the rim) everywhere but the pan's floor
    const keep = sstep(-0.05, 0.02, pan);
    f += keep * (relief(x, y, z, cell, 0.025) + phyto(x, y, z, cell, 0.065) + flutes(x, y, z, cell, 0.035, h) + karren(x, y, z, cell, 0.025))
      + (1 - keep) * 0.004 * D.perlin2(x * 9, z * 9);
    return f;
  }

  // ================================================================ the field
  function sdf(x, y, z, cell = 0.05) {
    let d = 1e4;
    if (z > -200) {
      // small bodies first (cheap, tight boxes), then the two big masses only if their cheap lower
      // bound can still beat what we have (most beach / boulder points never pay for the cove wall)
      if (boxDist(x, y, z, SHELF_BOX) < d) d = shelf(x, y, z, cell);
      if (boxDist(x, y, z, OUTCROP_BOX) < d + 0.45) d = smin(d, outcrop(x, y, z, cell), 0.45);   // grows out of the shelf
      for (let i = 0; i < BOULDERS.length; i++) {
        const bo = BOULDERS[i];
        if (boxDist(x, y, z, bo.box) < d + 0.12) d = smin(d, boulder(bo, x, y, z, cell), 0.12);
      }
      for (let i = 0; i < COBBLES.length; i++) {
        const co = COBBLES[i];
        if (boxDist(x, y, z, co.box) < d + 0.08) d = smin(d, cobble(co, x, y, z, cell), 0.08);
      }
      if (boxDist(x, y, z, SKR.box) < d + 0.12) d = smin(d, skRock(x, y, z, cell), 0.12);
      if (boxDist(x, y, z, RIGHT_BOX) < d + 0.3) {
        const rp = -rsPlan(x, z);
        const lb = Math.max(rp - 2.7, y - 13.8) - 4.5;
        if (lb < d + 0.3) d = smin(d, lb > 8 ? lb : rightMass(x, y, z, cell, rp), 0.3);
      }
      const wp = wallPlan(x, z), lbB = lbBridgeOf(y, z);
      const lbL = Math.min(wp - 4.8, lbB) - 7.5;
      if (lbL < d + 0.6) d = smin(d, lbL > 9 ? lbL : leftMass(x, y, z, cell, wp, lbB), 0.6);
      return d;
    }
    // nothing beyond the cove: the far land is js/world/land.js (a ray-marched heightfield matte)
    return d;
  }

  return {
    sdf, strata, lipschitz: 2.2,
    places: {
      telescopeTop: TEL[1], sketchbookTop: SKB[1] - 0.03, ledges: LEDGES,
      // tide pools: centre, half axes, yaw, the still water's level and the basin floor (rocks-material.js)
      pools: POOLS.map((p) => ({ x: p.x, z: p.z, rx: p.rx, rz: p.rz, yaw: p.yaw, level: p.level, floor: p.rim - p.depth })),
      // the sea-worn cobbles: centre, plan radius, top (the material darkens them)
      cobbles: COBBLES.map((o) => ({ x: o.x, z: o.z, r: Math.max(o.a, o.c) * 1.2, top: o.top })),
      // the ledge's back-left joint cleft (a foothold for a grass / fern tuft)
      ledgeCleft: (() => { const lz = 0.5, lx = -1.2 - 0.27 * lz, x = OC.x + lx * OC.c + lz * OC.s, z = OC.z - lx * OC.s + lz * OC.c; return [x, ledgeTopAt(x, z), z]; })(),
    },
  };
}
