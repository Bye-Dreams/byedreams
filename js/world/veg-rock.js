// Rock flora — the mixed plant life the cove's rock carries (docs/ART_BIBLE.md §4; BRIEF_V3 §1, §5; v6 rock
// dressing). Geology first: water, light and salt decide what lives where, and life comes in CLUSTERS of
// 3–5 species with one dominant, with bare banded rock between — never scatter, never a carpet.
//
//   addRockFlora(A, ctx) → stats
//   addSwordFronds(acc, top, camPos, { n, scale, phase, amp, freq, lag, broad }, rand)   a spray of hanging
//                                         sword-fern fronds (also the vine curtains' fern tops, veg-vines.js);
//                                         broad = wide, overlapping leaf-shaped pinnae (the hero form)
//     A    accumulators (veg-geometry VegAcc): solid (vertex-colour blades, straps, succulents; above the
//          water's reflection band), salt (the same material, for the plants low by the sea that the water
//          reflects), fern (fern_02 GLB parts), cala + bark (sea grape: the shared round-leaf and bark
//          meshes), creeper (heart leaves lying on the rock), vines (optional: the arch foliage's heart-leaf
//          mesh — the hanging heart-leaf clumps of the hero clusters)
//     ctx  { probe, rand, density, camera: [x, y, z] (layout.VIEW.position), skyVis(p[3]) → 0..1,
//            clearOf(x, z, r), heightAt(x, z), skyAt(x, z), fernParts: [{ geometry, box }], telescope: [x, y, z] }
//     stats  { clusters, heroes, ferns, nestFerns, sedges, grasses, succulents, shrubs, creepers, foot, ledge, niches }
//
// Habitats, from the rock surface the probe finds (veg-anchors.js) and the sand's sky-visibility measure:
//   salt   y < 3.2 m on the seaward rock (the telescope ledge's foot, the shelf): succulent cushions
//          (sea-purslane habit: fat finger leaves, dark grey-green, each finger three crossed cards) and
//          wiry salt grass; rarely a low sea grape
//   shade  sky visibility < 0.5 (the left wall's ledges, the alcove, the arch junctions): fern_02 clumps
//          (darkened by the shade they sit in), bird's-nest ferns (broad apple-green straps), dark arching
//          sedges flopping over the lip; creeping-fig mats pressed to damp walls
//   lit    sky visibility ≥ 0.5: pale yellow-green ledge grass, half of it hanging 0.3–0.6 m over the lip,
//          small sea-grape shrubs (only beyond 15 m), a fern, a succulent
//   foot   where the walls meet the dry sand: a broken fringe of grass and dark sedge, every 2–4 m, never a ring
// HERO clusters sit where a plant can read at 35–60 m — as MASSES, not strands: the lintel's lip either side
// of the opening (3–5 hanging clumps of a broad heart-leaf climber per window, 0.6–1.2 m × k, with a few
// broad sword-fern fronds and now and then a small sea grape), the left wall's sky-facing outer edge (lip
// footholds n.y > 0.3, the blades hanging over) and its mid ledge, the right shoulder's top ledges and the
// shelf behind the ledge (a hanging clump over each hero ledge's lip). The telescope ledge, the storytelling rock, is dressed by hand: a
// succulent cushion with wiry grass on its seaward foot and a sedge in the shaded joint at its back.
// Scale rule: a plant must span ≥ ~25 px, so sizes grow with k = max(1, distance / 16 m). The foreground stones
// (< 12 m) stay bare: a fern there read as a potted plant and a succulent sprig as litter.
// Keep clear: the telescope bench, the sketchbook rock, the fire (ctx.clearOf), the sun and moon sight lines.
// Wind: blades and fronds answer the shared gust field at their own rates (veg-geometry W; felt, not drawn:
// 1–3 cm at 0.7–1.4 Hz); creepers and cushions barely move.
import * as THREE from 'three';
import { ATLAS, W } from './veg-geometry.js';
import { addSeaGrape, addTube } from './veg-plants.js';
import { toScreen } from './veg-anchors.js';

const UP = new THREE.Vector3(0, 1, 0);

// Art-directed screen windows (the camera never moves), resolved on the real rock. Lip windows scan the
// arch's lip edge (probe.edge) across sx; ledge windows search a box for the best foothold.
const LIP_HEROES = [
  { sx: [0.30, 0.44], n: 5 },     // the lintel lip left of the opening's centre (between the vine curtains)
  { sx: [0.63, 0.69], n: 3 },     // and right of it
];
const LEDGE_HEROES = [
  { sx: [0.115, 0.165], sy: [0.30, 0.46], up: 0.3 },   // the left wall's sky-facing outer edge
  { sx: [0.02, 0.10], sy: [0.26, 0.50], up: 0.5 },     // the left wall's mid ledge (reads at 1600 × 900)
  { sx: [0.86, 0.97], sy: [0.30, 0.38], up: 0.45 },    // the right shoulder's top ledges
  { sx: [0.03, 0.09], sy: [0.55, 0.64], up: 0.45 },    // the shelf behind the telescope ledge
];
// v6d: niches in the right shoulder's west face (its bedding ledges and joint steps, y 1.8–7 m, seen at
// 33–42 m): small mixed clusters (fern / sedge / grass tufts by the habitat's light), no hanging climber —
// the face had no plant life between its top and its foot. The best foothold per window; none → skipped.
const FACE_NICHES = [
  { sx: [0.865, 0.925], sy: [0.40, 0.58], up: 0.3 },
  { sx: [0.935, 0.995], sy: [0.38, 0.56], up: 0.3 },
];
// moon (night) and golden-hour sun on screen: nothing may hang across them
const AVOID = [{ x: 0.33, y: 0.26, r: 0.08 }, { x: 0.595, y: 0.461, r: 0.09 }];
const avoided = (p) => { const [sx, sy] = toScreen(p.x, p.y, p.z); return AVOID.some((a) => Math.hypot((sx - a.x) * 1.78, sy - a.y) < a.r * 1.78); };

// A spray of hanging sword-fern fronds (Nephrolepis) from a lip or a curtain top: n fronds 0.9–1.8 m (× scale),
// arching out toward the camera and falling, each a rachis with paired pinnae that shorten toward the tip;
// vertex-colour quads (the strap-leaf material). Shared with veg-vines.js (the curtains' fern tops).
const FROND = [0.13, 0.25, 0.06];
const DOWN = new THREE.Vector3(0, -1, 0);
// `broad`: the hero form — wider, overlapping leaf-shaped pinnae (14 rows) so a spray reads as a leafy mass
// against the sky at 40–55 m instead of a dotted ladder.
export function addSwordFronds(acc, top, camPos, { n = 0, scale = 1, phase = 0, amp = 0.04, freq = 0.25, lag = 0.8, broad = false } = {}, rand = Math.random) {
  const count = n || 4 + Math.floor(rand() * 4);
  const toCam = new THREE.Vector3(...(camPos.isVector3 ? camPos.toArray() : camPos)).sub(top).setY(0).normalize();
  const nrm = toCam.clone().addScaledVector(UP, 0.3).normalize();
  for (let f = 0; f < count; f++) {
    const a = rand() * 6.283;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).lerp(toCam, 0.45).normalize();
    const len = (0.9 + 0.9 * rand()) * scale;
    const root = top.clone().add(new THREE.Vector3((rand() - 0.5) * 0.5 * scale, -0.1 * rand() * scale, (rand() - 0.5) * 0.4 * scale));
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const ROWS = broad ? 14 : 10, ph = phase + rand();
    const g = 0.85 + 0.3 * rand();
    let prev = root.clone();
    for (let r = 1; r <= ROWS; r++) {
      const t = r / ROWS;
      // out first, then down: a frond falling under its own weight
      const p = root.clone().addScaledVector(out, len * 0.45 * Math.sin(t * 1.4)).addScaledVector(DOWN, len * (t * t * 0.9 + 0.05 * t));
      const pin = (broad ? 0.2 : 0.15) * scale * (1 - 0.65 * t);  // pinna length, shorter to the tip
      const col = [FROND[0] * g * (0.8 + 0.5 * t), FROND[1] * g * (0.8 + 0.4 * t), FROND[2] * g];
      const wind = W(0, t * t, ph, 0, 0.6, amp * 0.8, freq * 1.6, lag);
      const w = broad ? 0.16 * pin : 0.022 * scale;
      const mid = prev.clone().lerp(p, 0.5);
      for (const sg of [-1, 1]) {
        const tip = mid.clone().addScaledVector(side, sg * pin).addScaledVector(DOWN, pin * 0.35);
        const first = acc.count;
        acc.vertex([mid.x, mid.y + w, mid.z], [nrm.x, nrm.y, nrm.z], [0, t], col, wind);
        acc.vertex([mid.x, mid.y - w, mid.z], [nrm.x, nrm.y, nrm.z], [0, t], col, wind);
        acc.vertex([tip.x, tip.y - w * 0.3, tip.z], [nrm.x, nrm.y, nrm.z], [1, t], col, wind);
        acc.vertex([tip.x, tip.y + w * 0.3, tip.z], [nrm.x, nrm.y, nrm.z], [1, t], col, wind);
        acc.quad(first, first + 1, first + 2, first + 3);
        if (broad) {
          // the leaf's widest part, two fifths of the way out: a lens, not a needle
          const b = mid.clone().lerp(tip, 0.4), bw = pin * 0.42;
          const k = acc.count;
          acc.vertex([mid.x, mid.y, mid.z], [nrm.x, nrm.y, nrm.z], [0, t], col, wind);
          acc.vertex([b.x, b.y + bw, b.z], [nrm.x, nrm.y, nrm.z], [0.5, t], col, wind);
          acc.vertex([tip.x, tip.y, tip.z], [nrm.x, nrm.y, nrm.z], [1, t], col, wind);
          acc.vertex([b.x, b.y - bw, b.z], [nrm.x, nrm.y, nrm.z], [0.5, t], col, wind);
          acc.quad(k, k + 1, k + 2, k + 3);
        }
      }
      prev = p;
    }
  }
}

const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

// A hanging clump of a broad heart-leaf climber (pothos / philodendron habit) from a lip: 5–8 strands
// 0.6–1.2 m (× s) falling from one root, two overlapping leaves per node, larger near the top — a leafy MASS
// against the sky, on the arch foliage's material (heart-leaf cards; acc = the vines accumulator). Tints
// multiply shrub_03's scan: CLIMBER (lighter yellow-green, as in the curtains) or IVY (their darker green).
const CLIMBER_TINT = [0.4, 0.8, 0.8], IVY_TINT = [0.29, 0.62, 1.1];
function addHangingClump(acc, root, camPos, s, rand) {
  const strands = 5 + Math.floor(rand() * 4), phase = rand() * 6.283;
  const toCam = new THREE.Vector3(...camPos).sub(root).setY(0).normalize();
  for (let j = 0; j < strands; j++) {
    const tint = rand() < 0.65 ? CLIMBER_TINT : IVY_TINT;
    const a = rand() * 6.283;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).lerp(toCam, 0.5).normalize();
    const len = (0.6 + 0.6 * rand()) * s;
    const top = root.clone().add(new THREE.Vector3((rand() - 0.5) * 0.6 * s, 0, (rand() - 0.5) * 0.3 * s));
    const nodes = Math.max(4, Math.round(len / (0.11 * s)));
    for (let i = 0; i <= nodes; i++) {
      const t = i / nodes;
      if (i > 0 && rand() < 0.08 + 0.3 * t * t) continue;
      const p = top.clone().addScaledVector(out, 0.25 * s * Math.sin(t * 1.6)).addScaledVector(DOWN, len * t);
      // (a dark core under the lip, lighter lower tips — and in the lip's shade: at night a fully sky-lit clump
      // caught the moonlit opening and read as a green glow against the dark lintel)
      const shade = (0.4 + 0.3 * t) * (0.85 + 0.3 * rand());
      acc.sky = Math.max(0.25, Math.min(0.7, 0.1 + 0.75 * shade));
      const wind = W(0, t * t, phase + j * 0.4, 0, 0.6, 0.05 * Math.min(2, s), 0.22 + 0.08 * rand(), 0.9);
      for (let k = 0; k < 2; k++) {
        const la = a + (k ? 1 : -1) * (0.9 + 0.6 * rand());
        const lo = new THREE.Vector3(Math.cos(la), 0, Math.sin(la)).lerp(toCam, 0.35).normalize();
        const droop = 0.45 + 0.3 * rand();
        const d = lo.clone().multiplyScalar(1 - droop).addScaledVector(DOWN, droop).normalize();
        const n = lo.clone().multiplyScalar(0.45).addScaledVector(toCam, 0.4).addScaledVector(UP, 0.25).normalize();
        const v = shade * (0.85 + 0.3 * rand()), hue = (rand() - 0.5) * 0.3;
        acc.leaf(ATLAS.heart[Math.floor(rand() * 2)], [p.x, p.y, p.z], d.toArray(), n.toArray(), (0.3 + 0.12 * rand()) * (1.15 - 0.3 * t) * s,
          [tint[0] * v * (1 + hue), tint[1] * v, tint[2] * v * (1 - hue)], wind);
      }
    }
  }
  acc.sky = 1;
}

export function addRockFlora(A, ctx) {
  const { probe, rand, density = 1, skyVis, clearOf, heightAt, skyAt, fernParts = [], telescope } = ctx;
  const stats = { clusters: 0, heroes: 0, ferns: 0, nestFerns: 0, sedges: 0, grasses: 0, succulents: 0, shrubs: 0, creepers: 0, foot: 0, ledge: 0, niches: 0 };
  if (!probe) return stats;
  const cam = new THREE.Vector3(...ctx.camera);
  const camDist = (p) => p.distanceTo(cam);
  const used = [];
  const free = (p, r) => used.every((u) => u.distanceTo(p) > r);

  // ---------------------------------------------------------------- species
  // Blades — ledge grass (fine, yellow-green, straw tips), sedge (broad, long, dark olive, arching over),
  // wiry salt grass, and the hanging lip grass: blades rise, arch out over the lip along `out0` and fall.
  function bladeTuft(acc, base, { n = 30, h = 0.5, w = 0.01, lean = 0.4, hang = 0, col0 = [0.12, 0.17, 0.06], col1 = [0.32, 0.36, 0.12], straw = 0.2, out0 = null, spread = 2.2 }) {
    const phase = rand() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = out0 ? Math.atan2(out0.z, out0.x) + (rand() - 0.5) * spread : rand() * Math.PI * 2;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const side = new THREE.Vector3(-out.z, 0, out.x);
      const L = h * (0.5 + 0.5 * rand()), ln = lean * (0.5 + rand()), ww = w * (0.7 + 0.6 * rand());
      const dry = rand() < straw;
      const root = base.clone().addScaledVector(out, 0.05 * rand() * Math.max(1, h));
      const SEG = 5, first = acc.count;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const up = L * (t - (ln * 0.6 + hang) * t * t);
        const p = root.clone().addScaledVector(UP, up).addScaledVector(out, L * ln * t * (0.6 + 0.4 * t));
        const sh = 0.5 + 0.5 * t;
        const c = dry ? [0.4 * sh, 0.34 * sh, 0.2 * sh] : mul3(mix3(col0, col1, t), sh);
        const wnd = W(0, t * t, phase + i * 0.37, 0, t, 0.02 + 0.01 * Math.min(3, h), 0.9 + 0.5 * rand(), 0.3);
        const wd = ww * (1 - 0.8 * t);
        const nrm = [out.x * 0.5, 0.85, out.z * 0.5];
        acc.vertex([p.x - side.x * wd, p.y, p.z - side.z * wd], nrm, [0, t], c, wnd);
        acc.vertex([p.x + side.x * wd, p.y, p.z + side.z * wd], nrm, [1, t], c, wnd);
      }
      for (let s = 0; s < SEG; s++) { const k = first + s * 2; acc.quad(k, k + 2, k + 3, k + 1); }
    }
  }
  // Bird's-nest fern (Asplenium nidus): a funnel of broad, glossy apple-green straps with a dark midrib.
  function nestFern(acc, base, size) {
    const n = 11 + Math.floor(rand() * 6), phase = rand() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.4;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const side = new THREE.Vector3(-out.z, 0, out.x);
      const L = size * (0.7 + 0.4 * rand()), wmax = size * (0.09 + 0.04 * rand());
      const rise = 1.0 + 0.6 * rand(), droop = 0.5 + 0.5 * rand();
      const g = 0.85 + 0.15 * rand();
      const SEG = 6, first = acc.count;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const p = base.clone().addScaledVector(out, L * t * 0.85).addScaledVector(UP, L * (rise * t - droop * t * t) * 0.6);
        const wd = wmax * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05));
        const wnd = W(0, t * t, phase + i, 0, 0.5 * t, 0.02, 0.8, 0.4);
        const pm = p.clone().addScaledVector(UP, -wd * 0.25);       // the midrib, lowered: a keel
        acc.vertex([p.x - side.x * wd, p.y, p.z - side.z * wd], [0, 1, 0], [0, t], [0.2 * g, 0.36 * g, 0.08 * g], wnd);
        acc.vertex([pm.x, pm.y, pm.z], [0, 1, 0], [0.5, t], [0.1, 0.16, 0.05], wnd);
        acc.vertex([p.x + side.x * wd, p.y, p.z + side.z * wd], [0, 1, 0], [1, t], [0.2 * g, 0.36 * g, 0.08 * g], wnd);
      }
      for (let s = 0; s < SEG; s++) { const k = first + s * 3; acc.quad(k, k + 3, k + 4, k + 1); acc.quad(k + 1, k + 4, k + 5, k + 2); }
    }
  }
  // Succulent cushion (sea-purslane / ice-plant habit): a low mat of fat finger leaves, dark grey-green
  // (#3E4A34) with a dull olive tip — no red: every cushion is ≥ 12 m away, where red tips read as salmon
  // confetti. Each finger is three cards crossed at 60° (a solid finger from any side, never a flat sprig).
  // Leaf size scales with k and the count with √k, so a far cushion stays a cushion.
  function succulentMat(acc, base, n0, radius, nrm0, k = 1) {
    const n = Math.round((n0 + rand() * n0 * 0.5) * Math.sqrt(k)), phase = rand() * 6.283;
    for (let i = 0; i < n; i++) {
      const r = radius * Math.sqrt(rand()), a = rand() * Math.PI * 2;
      const p0 = base.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      const sd0 = probe.sdf(p0.x, p0.y + 0.1 * k, p0.z);
      if (sd0 < 0.02) continue;                                     // the offset ran into the rock
      if (sd0 > 0.35 * k) p0.y -= Math.min(0.3 * k, sd0 - 0.1 * k);   // follow the rock down a little
      const dir = new THREE.Vector3((rand() - 0.5) * 0.8, 1, (rand() - 0.5) * 0.8).normalize()
        .lerp(new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)), 0.4 + 0.4 * r / Math.max(1e-3, radius)).normalize();
      const L = (0.06 + 0.05 * rand()) * k, wd = (0.016 + 0.008 * rand()) * k;
      const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      const side2 = new THREE.Vector3().crossVectors(dir, side).normalize();
      const g = 0.85 + 0.3 * rand();
      const cards = [0, 2.094, 4.189].map((r) => side.clone().multiplyScalar(Math.cos(r)).addScaledVector(side2, Math.sin(r)));
      for (const sd of cards) {
        const first = acc.count;
        for (let s = 0; s <= 2; s++) {
          const t = s / 2, p = p0.clone().addScaledVector(dir, L * t);
          const c = t > 0.6 ? [0.068 * g, 0.072 * g, 0.036 * g] : [0.058 * g, 0.083 * g, 0.041 * g];
          const wnd = W(0, 0, phase, 0, 0.1 * t, 0.002, 1, 0);
          const w = wd * (t < 1 ? 1 : 0.55);
          acc.vertex([p.x - sd.x * w, p.y - sd.y * w, p.z - sd.z * w], [nrm0.x, nrm0.y, nrm0.z], [0, t], c, wnd);
          acc.vertex([p.x + sd.x * w, p.y + sd.y * w, p.z + sd.z * w], [nrm0.x, nrm0.y, nrm0.z], [1, t], c, wnd);
        }
        for (let s = 0; s < 2; s++) { const q = first + s * 2; acc.quad(q, q + 2, q + 3, q + 1); }
      }
    }
  }
  // Creeping fig pressed flat to a damp wall: 2–3 parallel stems from a crack, following the surface (each
  // step re-projected on the SDF) down the drip line, overlapping heart leaves (a continuous mat, lighter
  // than the shaded rock), a thin woody stem.
  function creeper(leafAcc, stemAcc, start, length, leafSize) {
    const phase = rand() * 6.283;
    const n0 = probe.normal(start.x, start.y, start.z);
    const across = new THREE.Vector3().crossVectors(n0, UP).normalize();
    const stems = 2 + (rand() < 0.5 ? 1 : 0);
    for (let k = 0; k < stems; k++) {
      let p = start.clone().addScaledVector(across, (k - (stems - 1) / 2) * 0.3);
      let d = new THREE.Vector3(0, -1, 0);
      const pts = [];
      const step = 0.16, L = length * (0.7 + 0.4 * rand());
      for (let s = 0; s < L / step; s++) {
        d.add(new THREE.Vector3((rand() - 0.5) * 0.45, (rand() - 0.5) * 0.25 - 0.12, (rand() - 0.5) * 0.45)).normalize();
        p.addScaledVector(d, step);
        const n = probe.normal(p.x, p.y, p.z);
        const v = probe.sdf(p.x, p.y, p.z);
        if (Math.abs(v) > 0.6) break;                              // ran off an edge
        p.addScaledVector(n, -(v - 0.03));                         // back onto the surface…
        d.addScaledVector(n, -d.dot(n)).normalize();                // …and tangent to it
        pts.push(p.clone());
        for (const sgn of [-1, 1]) {
          if (rand() < 0.05) continue;
          const Lf = ATLAS.heart[Math.floor(rand() * 4)];
          const side = new THREE.Vector3().crossVectors(d, n).normalize().multiplyScalar(sgn);
          const ld = side.clone().lerp(d, 0.35).addScaledVector(n, 0.2).normalize();
          const g = 0.85 + 0.3 * rand();
          leafAcc.leaf(Lf, p.clone().addScaledVector(n, 0.02).toArray(), ld.toArray(), n.toArray(), leafSize * (0.7 + 0.6 * rand()),
            [0.55 * g, 0.72 * g, 0.48 * g], W(0, 0.15, phase + s, 0, 0.4, 0.003, 1.2, 0.2));
        }
      }
      if (pts.length > 2) addTube(stemAcc, pts, 0.012, 0.006, [0.35, 0.3, 0.24], () => W(0, 0, 0, 0, 0, 0, 1, 0), { radial: 3 });
    }
    stats.creepers++;
  }
  // fern_02 (GLB): in shade its vertex colour darkens with the shade it sits in, so a fern 40 m up a shaded
  // wall does not catch the golden key as a pale, pasted frond
  function fern(pos, scale, tilt, sky) {
    if (!fernParts.length) return;
    const part = fernParts[Math.floor(rand() * fernParts.length)];
    // (v6e) the rock-face fronds read as flat black cut-outs in the blue hour and at dawn: they take the full ambient
    // (aSky is clamped to 1 there) and, with aSky 2, 1.4× the opening's night fill (mix(0.6, 1, aSky) in
    // veg-materials.js), so they sit a value step below the rock instead of at black. The vertex darkening
    // below still keeps a shaded frond off the key.
    A.fern.sky = 2;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, rand() * 6.283);
    if (tilt) q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, tilt));
    const m4 = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(scale, scale, scale));
    const hgt = Math.max(0.05, part.box.max.y - part.box.min.y), phase = rand() * 6.283;
    const v = 0.55 + 0.4 * Math.min(1, sky / 0.6);
    A.fern.mesh(part.geometry, m4, [0.85 * v, 0.9 * v, 0.85 * v], (wp, lp) => {
      const h = Math.min(1, Math.max(0, (lp.y - part.box.min.y) / hgt));
      return W(0, h * h, phase, 0, 0.7 * h, 0.025 * Math.min(2, scale), 0.7, 0.1);
    });
    A.fern.sky = 1;
    stats.ferns++;
  }
  const seaGrape = (p, size, sky) => {
    // (a sprawling shrub never grows on the storytelling ledge: it reached up past the bench's rim)
    if (telescope && Math.hypot(p.x - telescope[0], p.z - telescope[2]) < 3.4) return;
    A.cala.sky = A.bark.sky = sky;
    addSeaGrape(A.cala, A.bark, p.toArray(), size, rand);
    A.cala.sky = A.bark.sky = 1;
    stats.shrubs++;
  };

  // ---------------------------------------------------------------- placement helpers
  // (clearOf's bench zone is the ledge's top only) — and no cluster plants on the ledge's top within 2.4 m of
  // the tripod (v6e: a sea grape seeded there sat against the telescope's feet)
  const onBench = (p) => telescope && p.y > 2.6 && Math.hypot(p.x - telescope[0], p.z - telescope[2]) < 2.4;
  const keepClear = (p, r = 0) => (clearOf(p.x, p.z, r) || p.y < 2.6) && !onBench(p);
  // a surface point near (x, z) at about height y: drop a ray from above
  const dropTo = (x, y, z, minUp = 0.45) => {
    const o = new THREE.Vector3(x, y + 1.2, z), d = new THREE.Vector3(0, -1, 0);
    if (probe.sdf(o.x, o.y, o.z) < 0.1) return null;
    const t = probe.march(o, d, 2.6);
    if (t == null) return null;
    const p = o.addScaledVector(d, t), n = probe.normal(p.x, p.y, p.z);
    return n.y > minUp ? { p, n } : null;
  };
  const habitat = (p, sky) => (p.y < 3.2 && p.z < 6 && p.x < 0 ? 'salt' : sky < 0.5 ? 'shade' : 'lit');
  const outOf = (n) => { const o = new THREE.Vector3(n.x, 0, n.z); return o.lengthSq() > 0.02 ? o.normalize() : null; };

  // One cluster: a dominant species at the seed, 2–4 companions around it from the habitat's palette.
  function cluster(seed, { hero = false } = {}) {
    const dist = camDist(seed.p), k = Math.max(1, dist / 16);
    const sky = seed.sky;
    const hab = habitat(seed.p, sky);
    const acc = hab === 'salt' ? A.salt : A.solid;
    if (dist < 12) {
      // the foreground stones: one small succulent in a crack, nothing more
      acc.sky = sky;
      succulentMat(acc, seed.p.clone().addScaledVector(UP, -0.03), 14, 0.12, seed.n, 1);
      acc.sky = 1;
      stats.succulents++;
      return;
    }
    const R = hero ? 1.4 * Math.min(2, k) : Math.min(2.6, 0.9 + 0.035 * dist);
    const n = Math.round((hero ? 10 : 5 + Math.floor(rand() * 4)) * Math.min(1.2, density));
    const out0 = outOf(seed.n);
    stats.clusters++;
    // species: the dominant one first (rr = 0), then the companions in turn (rr steps through the habitat's
    // palette from a random start), so a ledge carries 3–5 species instead of one sprig. A foothold that a
    // narrow ledge does not give at the drawn radius is tried again closer in.
    const r0 = rand();
    // a hero ledge also lets a clump of the heart-leaf climber hang over its lip (a mass that reads at 40 m)
    if (hero && A.vines && out0) addHangingClump(A.vines, seed.p.clone().addScaledVector(out0, 0.2), ctx.camera, Math.min(2.2, 0.75 * k) * 0.8, rand);
    for (let i = 0; i < n; i++) {
      let s = i === 0 ? { p: seed.p.clone(), n: seed.n } : null;
      for (let tries = 0; !s && tries < 3; tries++) {
        const a = rand() * 6.283, r = R * Math.sqrt(rand()) * [1, 0.5, 0.25][tries];
        s = dropTo(seed.p.x + Math.cos(a) * r, seed.p.y, seed.p.z + Math.sin(a) * r, hero ? 0.3 : 0.45);
      }
      if (!s || !keepClear(s.p, 0.2) || !free(s.p, 0.25 * Math.min(2, k)) || avoided(s.p)) continue;
      used.push(s.p);
      const p = s.p.clone().addScaledVector(UP, -0.04 * k);             // seated into the rock
      const rr = i === 0 ? 0 : (r0 + i * 0.618) % 1;                    // i = 0: the dominant species
      const o = outOf(s.n) || out0;
      acc.sky = sky;
      if (hab === 'salt') {
        if (rr < 0.6) { succulentMat(acc, p, 40, 0.35 * k, s.n, k); stats.succulents++; }
        else if (rr < 0.92) { bladeTuft(acc, p, { n: 24, h: 0.3 * k, w: 0.008 * k, lean: 0.4, col0: [0.1, 0.12, 0.06], col1: [0.26, 0.28, 0.13], straw: 0.15 }); stats.grasses++; }
        else seaGrape(p, 0.7 * k, sky);
      } else if (hab === 'shade') {
        if (rr < 0.4) fern(p, (1.2 + 0.7 * rand()) * Math.min(k, 2.2), s.n.clone().lerp(UP, 0.5).normalize(), sky);
        else if (rr < 0.65) { nestFern(acc, p, (0.6 + 0.4 * rand()) * k); stats.nestFerns++; }
        else { bladeTuft(acc, p, { n: 30, h: 0.7 * k, w: 0.014 * k, lean: 0.9, hang: 0.3, col0: [0.07, 0.11, 0.04], col1: [0.2, 0.27, 0.1], straw: 0.08, out0: o }); stats.sedges++; }
      } else {
        if (rr < 0.55) { bladeTuft(acc, p, { n: 40, h: (0.55 + 0.35 * rand()) * k, w: 0.01 * k, lean: 0.6, hang: rand() < 0.6 ? 0.55 : 0, col0: [0.15, 0.19, 0.06], col1: [0.46, 0.46, 0.17], straw: 0.3, out0: o }); stats.grasses++; }
        else if (rr < 0.75 && dist > 15) seaGrape(p, (0.8 + 0.5 * rand()) * Math.min(k, 2.5), sky);
        else if (rr < 0.88) fern(p, (1.1 + 0.6 * rand()) * Math.min(k, 2.2), s.n.clone().lerp(UP, 0.4).normalize(), sky);
        else { succulentMat(acc, p, 30, 0.3 * k, s.n, k); stats.succulents++; }
      }
      acc.sky = 1;
    }
  }

  // ---------------------------------------------------------------- 1. heroes on silhouette edges
  // the lintel lip either side of the opening's centre: sprays of sword-fern fronds rooted along the lip
  // edge, arching out and hanging 0.7–1.4 m (× k) below it against the sky, now and then a small sea grape
  for (const w of LIP_HEROES) {
    const edge = [];
    for (let sx = w.sx[0]; sx <= w.sx[1]; sx += 0.006) {
      const e = probe.edge(sx, 0, 0.5);
      if (e && e.p.y > 8 && !avoided(e.p)) edge.push(e);
    }
    if (!edge.length) continue;
    const picks = [];
    for (let i = 0; i < Math.round(w.n * Math.min(1.2, density)); i++) {
      const e = edge[Math.min(edge.length - 1, Math.floor(((i + 0.2 + 0.6 * rand()) / w.n) * edge.length))];
      if (picks.some((q) => q.p.distanceTo(e.p) < 2.0)) continue;
      picks.push(e);
    }
    picks.forEach((e, i) => {
      const k = Math.max(1, camDist(e.p) / 16), s = Math.min(2.2, 0.75 * k);
      const sky = 0.45;                                 // under the lip: half the sky (no pale wisps at night)
      const root = e.p.clone().addScaledVector(e.n, -0.05).addScaledVector(UP, 0.05);
      // a MASS, not strands: a hanging clump of the broad heart-leaf climber (on the arch foliage's
      // material, when given), every other one doubled, with a few broad sword-fern fronds through it
      // (thin fronds alone read as dotted ladders at 45 m; hanging grass blades caught the moon as white
      // streaks and were dropped)
      if (A.vines) {
        addHangingClump(A.vines, root, ctx.camera, s, rand);
        if (i % 2 === 1) addHangingClump(A.vines, root.clone().add(new THREE.Vector3(0.45 * k, 0, 0.1 * k)), ctx.camera, s * 0.8, rand);
      }
      A.solid.sky = sky;
      const p = root.clone().add(new THREE.Vector3((rand() - 0.5) * 0.6 * k, 0, (rand() - 0.5) * 0.3 * k));
      addSwordFronds(A.solid, p, cam, { n: (A.vines ? 2 : 6) + Math.floor(rand() * 2), scale: s, phase: rand() * 6.283, broad: true }, rand);
      A.solid.sky = 1;
      if (rand() < 0.3) seaGrape(root.clone().addScaledVector(UP, -0.1 * k), 0.6 * Math.min(k, 3), sky);
      stats.heroes++;
    });
  }
  // ledge heroes: the best foothold in each window (lip footholds allowed: n.y > 0.3)
  for (const w of LEDGE_HEROES) {
    let best = null;
    for (let y = w.sy[0]; y <= w.sy[1]; y += 0.006) {
      for (let x = w.sx[0]; x <= w.sx[1]; x += 0.006) {
        const h = probe.screenHit(x, y);
        if (!h || h.n.y < w.up || h.p.y < 0.7 || !keepClear(h.p, 0.3) || !probe.clearance(h.p, 0.6)) continue;
        const score = h.n.y + 0.4 * Math.min(1, skyVis(h.p.toArray()));
        if (!best || score > best.score) best = { ...h, score };
      }
    }
    if (!best) continue;
    best.sky = skyVis(best.p.toArray());
    cluster(best, { hero: true });
    stats.heroes++;
  }

  // face niches (v6d): a small, non-hero cluster on the best foothold of each window
  for (const w of FACE_NICHES) {
    let best = null;
    for (let y = w.sy[0]; y <= w.sy[1]; y += 0.006) {
      for (let x = w.sx[0]; x <= w.sx[1]; x += 0.006) {
        const h = probe.screenHit(x, y);
        if (!h || h.n.y < w.up || h.p.y < 1.8 || h.p.y > 7.5 || !free(h.p, 2.5) || !probe.clearance(h.p, 0.5)) continue;
        const score = h.n.y + 0.3 * (1 - Math.abs(h.p.y - 4.5) / 3);
        if (!best || score > best.score) best = { ...h, score };
      }
    }
    if (!best) continue;
    best.sky = skyVis(best.p.toArray());
    cluster(best);
    stats.niches++;
  }

  // ---------------------------------------------------------------- 2. the telescope ledge
  // its seaward foot (y 0.8–2.5): a succulent cushion 0.5–0.8 m with wiry salt grass; a dark arching sedge
  // in the shaded joint at its back. The bench under the tripod stays bare.
  if (telescope) {
    const [tx, , tz] = telescope;
    let foot = null, joint = null;
    for (let y = 0.6; y <= 0.8; y += 0.008) {
      for (let x = 0.08; x <= 0.32; x += 0.008) {
        const h = probe.screenHit(x, y);
        if (!h || Math.hypot(h.p.x - tx, h.p.z - tz) > 6) continue;
        // the seaward foot as the camera sees it: the lower step at the ledge's front-left (screen ≈ 0.15, 0.72)
        const fd = Math.hypot(x - 0.15, y - 0.72);
        if (h.p.y > 0.8 && h.p.y < 2.5 && h.n.y > 0.45 && (!foot || fd < foot.fd)) foot = { ...h, fd };
        if (h.p.y > 1.2 && h.p.y < 2.6 && Math.abs(h.n.y) < 0.4 && h.p.x < tx - 1 && (!joint || h.p.x < joint.p.x)) joint = h;
      }
    }
    if (foot) {
      const p = foot.p.clone().addScaledVector(UP, -0.03);
      A.salt.sky = skyVis(p.toArray());
      succulentMat(A.salt, p, 40, 0.4, foot.n, 1.5);
      for (let j = 0; j < 2; j++) {
        const q = p.clone().add(new THREE.Vector3((rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9));
        const s = dropTo(q.x, q.y, q.z, 0.4);
        if (s) bladeTuft(A.salt, s.p.addScaledVector(UP, -0.03), { n: 26, h: 0.32, w: 0.006, lean: 0.4, col0: [0.1, 0.12, 0.06], col1: [0.26, 0.28, 0.13], straw: 0.15 });
      }
      A.salt.sky = 1;
      stats.ledge++;
    }
    if (joint) {
      const p = joint.p.clone().addScaledVector(joint.n, -0.04);
      A.solid.sky = Math.min(0.5, skyVis(p.toArray()));
      bladeTuft(A.solid, p, { n: 26, h: 0.6, w: 0.012, lean: 1.0, hang: 0.5, col0: [0.07, 0.11, 0.04], col1: [0.2, 0.27, 0.1], straw: 0.08, out0: outOf(joint.n) });
      A.solid.sky = 1;
      stats.ledge++;
    }
  }

  // ---------------------------------------------------------------- 3. habitat clusters on the frame's rock
  const raw = [
    ...probe.surfaces({ sx: [0.0, 0.25], sy: [0.04, 0.78], step: 0.011, up: 0.55 }),
    ...probe.surfaces({ sx: [0.8, 1.0], sy: [0.1, 0.72], step: 0.011, up: 0.55 }),
  ].filter((h) => h.p.y > 0.7 && h.p.z > -60 && keepClear(h.p, 0.3) && probe.clearance(h.p, 0.5) && !avoided(h.p));
  for (const h of raw) { h.sky = skyVis(h.p.toArray()); h.score = Math.min(h.sky, 0.6) + 0.5 * rand(); }
  raw.sort((a, b) => b.score - a.score);
  const seeds = [];
  const maxClusters = Math.round(13 * density);
  for (const h of raw) {
    if (seeds.length >= maxClusters) break;
    if (!free(h.p, 3.2) || seeds.some((s) => s.p.distanceTo(h.p) < 3.2)) continue;
    if (camDist(h.p) < 12) continue;                                  // the foreground stones stay bare (a sprig read as litter)
    seeds.push(h);
  }
  for (const s of seeds) cluster(s);

  // ---------------------------------------------------------------- 4. creeping fig on damp, shaded walls
  const walls = [
    ...probe.surfaces({ sx: [0.0, 0.2], sy: [0.15, 0.7], step: 0.02, up: -2 }),
    ...probe.surfaces({ sx: [0.84, 1.0], sy: [0.25, 0.68], step: 0.02, up: -2 }),
  ].filter((h) => Math.abs(h.n.y) < 0.45 && h.p.y > 1.5 && h.p.y < 14 && camDist(h.p) > 16 && camDist(h.p) < 30
    && (!telescope || Math.hypot(h.p.x - telescope[0], h.p.z - telescope[2]) > 7));   // never on the storytelling ledge
  for (let i = walls.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [walls[i], walls[j]] = [walls[j], walls[i]]; }
  const creepers = [];
  for (const h of walls) {
    if (creepers.length >= Math.round(6 * density)) break;
    const sky = skyVis(h.p.toArray());
    if (sky > 0.55 || creepers.some((c) => c.distanceTo(h.p) < 4)) continue;
    creepers.push(h.p);
    A.creeper.sky = A.bark.sky = Math.max(0.35, sky);
    creeper(A.creeper, A.bark, h.p, 3 + 4 * rand(), 0.26);
    A.creeper.sky = A.bark.sky = 1;
  }

  // ---------------------------------------------------------------- 5. the foot fringe
  // where the walls meet the dry sand: seeded from the visible wall base, a broken fringe of up to 9 groups
  // 2–4 m apart of pale grass and dark sedge — never a ring (in this view the walls meet dry sand only on the
  // right and at the alcove; the left wall stands in the sea)
  const base = [];
  for (const w of [{ sx: [0.0, 0.22], sy: [0.5, 0.9] }, { sx: [0.76, 1.0], sy: [0.5, 0.8] }]) {
    for (let y = w.sy[0]; y <= w.sy[1]; y += 0.01) {
      for (let x = w.sx[0]; x <= w.sx[1]; x += 0.008) {
        const h = probe.screenHit(x, y);
        if (!h || camDist(h.p) < 9) continue;                                          // not the foreground stones
        const ground = heightAt(h.p.x, h.p.z);
        if (ground < 0.5 || h.p.y - ground > 0.9 || Math.abs(h.n.y) > 0.75) continue;  // rock face at the upper beach
        const o = outOf(h.n);
        if (!o) continue;
        const q = h.p.clone().addScaledVector(o, 0.25);
        q.y = heightAt(q.x, q.z) - 0.03;
        if (probe.sdf(q.x, q.y + 0.15, q.z) < 0.05 || !clearOf(q.x, q.z, 0.4)) continue;
        base.push({ p: q, o });
      }
    }
  }
  for (let i = base.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  const footSeeds = [];
  for (const b of base) {
    if (footSeeds.length >= Math.round(9 * density)) break;
    if (footSeeds.some((f) => f.p.distanceTo(b.p) < 2.2 + 1.6 * rand())) continue;
    footSeeds.push(b);
  }
  for (const f of footSeeds) {
    const sky = skyAt(f.p.x, f.p.z);
    A.solid.sky = sky;
    const k = 1 + Math.floor(rand() * 3);
    for (let j = 0; j < k; j++) {
      const p = f.p.clone().add(new THREE.Vector3((rand() - 0.5) * 0.7, 0, (rand() - 0.5) * 0.7));
      p.y = heightAt(p.x, p.z) - 0.03;
      if (probe.sdf(p.x, p.y + 0.12, p.z) < 0.04) continue;
      if (rand() < 0.55) bladeTuft(A.solid, p, { n: 30, h: 0.45 + 0.1 * rand(), w: 0.008, lean: 0.55, col0: [0.15, 0.18, 0.07], col1: [0.44, 0.44, 0.18], straw: 0.4 });
      else bladeTuft(A.solid, p, { n: 22, h: 0.65 + 0.1 * rand(), w: 0.013, lean: 1.0, col0: [0.09, 0.13, 0.05], col1: [0.24, 0.3, 0.11], straw: 0.15, out0: f.o });
    }
    A.solid.sky = 1;
    stats.foot++;
  }
  return stats;
}
