// Coconut palms (Cocos nucifera): curved ringed trunks and full crowns of arching fronds.
//
//   designPalm(rand, base, { lean, leanScale, height, age, deadFronds }) → palm description (pure data)
//       base [x,y,z] foot of the trunk; lean [dx,dz] direction it leans (toward the light / sea);
//       leanScale × the age-dependent lean (a palm reaching out over the water leans much further);
//       height (m) of the crown; age 0 (young, upright, short fronds) … 1 (tall, leaning, drooping)
//   addPalm(barkAcc, frondAcc, palm, rand, dryAcc)  → appends the trunk (+ coconuts) and the fronds (dead
//       ones into dryAcc when given: a material that greys the scan, veg-materials `dry`)
//   addFallenFrond(dryAcc, { x, z, yaw, len }, heightAt, rand) → a dried frond lying on the sand (the
//       wrack line), its leaflets flattened and half buried, bleached straw-grey (dry material)
//   createFrondComb() → CanvasTexture: the fronds' cut-out, a pinnate comb (v9: 46 leaflets a side, broad
//       enough that a crown keeps its density at 80–90 m, longest mid-frond, angled toward the tip, a few
//       torn) drawn once at load; the scanned palm_frond albedo gives the colour (vegetation.js squeezes
//       it across the frond so every leaflet samples the scan's green leaflet zone, never its pale fill)
//
// Trunk: a leaning foot that bows back up toward the crown (phototropism) — the coconut's curve —, a
// flared root bulb, a slow taper, a fibrous crown shaft; ~0.45 m thick (a touch over life size so it
// reads at 70 m); uv for the scanned palm_tree_bark (u around, v = metres). Coconuts tucked under the
// crown in the same bark mesh (vertex colour darkens them).
// Fronds: cards on the frond comb (rachis at u = 0.5, base v = 0): arching then drooping, tapering to a
// point, leaflets hanging steeply from the rachis (a deep V that deepens toward the tip, so each frond is a
// feathered curtain, not a flat blade), a slight roll; the youngest spear upright and paler, the oldest
// drooping and yellowing. Dead fronds hang straight down close against the trunk under the crown, their
// leaflets folded shut around the rachis: narrow, tapering grey-brown skirts. The crown keeps its density in
// the distance (mip-scaled alpha boost, vegetation.js). Each vertex carries wind weights (veg-geometry W): the
// trunk sways slowly (crown travel ≈ 5–8 cm at ≈ 0.25 Hz), every frond carries the crown's motion plus its
// own (0.6–1.2 Hz, more in gusts), leaflet tips flutter; dead fronds swing slowly.
import * as THREE from 'three';
import { W } from './veg-geometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const LEEWARD = new THREE.Vector3(0.22, 0, 1).normalize();   // the sea breeze's direction (wind.js)
export const BARK_TILE = 1.0;   // metres of trunk per bark texture repeat

// ------------------------------------------------------------------ frond comb (cut-out)
// A pinnate comb on a 256 × 1024 canvas (u across, rachis at u = 0.5; v along, base at the bottom):
// tapering leaflets, longest at mid-frond, angled toward the tip and curving a little down, with gaps
// between them and a few torn or missing — so a crown reads feathered rather than as chunky blades, yet
// the leaflets are broad enough (≈ 40 % cover) that the mip-boosted cut-out keeps the crown dense far away.
export function createFrondComb(seed = 7) {
  const W = 256, H = 1024;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = cv.getContext('2d');
  let st = seed >>> 0;
  const rnd = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  // rachis, thick at the base
  g.beginPath(); g.moveTo(W / 2 - 3.5, H); g.lineTo(W / 2 + 3.5, H); g.lineTo(W / 2 + 0.8, 0); g.lineTo(W / 2 - 0.8, 0); g.fill();
  // v7: finer and fuller — 54 narrower leaflets a side, each curving back down along its length (a soft
  // feather instead of a comb of spikes), wind tears in runs of 2–4 adjacent leaflets (how real fronds
  // split), not isolated gaps
  // v9: 46 a side, spaced unevenly (leaflets bunch in twos and threes the way wind-split fronds do), and the
  // outer third shreds: more tears, shorter and more scattered leaflets, so a frond's tip breaks up into a few
  // loose strands instead of ending in a clean feather point (fronds also mirror / shift the comb, veg below)
  const N = 46;
  for (const side of [-1, 1]) {
    let tear = 0;
    for (let i = 0; i < N; i++) {
      if (tear > 0) { tear--; continue; }
      const v = 0.05 + 0.93 * (i + 0.55 * rnd()) / N;               // along the frond, 0 = base
      const tipZ = Math.max(0, (v - 0.62) / 0.38);                  // 0 … 1 over the outer third
      if (rnd() < 0.03 + 0.16 * tipZ) { tear = 1 + Math.floor(rnd() * (2 + 2 * tipZ)); continue; }   // a split: a run torn out
      const y0 = H * (1 - v);
      // within the scan's green leaflet zone (its colour outside is a pale dilated fill)
      const len = W * 0.335 * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * v)), 0.5) * (0.8 + 0.2 * rnd()) * (rnd() < 0.07 + 0.2 * tipZ ? 0.55 + 0.2 * rnd() : 1);
      const ang = 0.6 + 0.2 * v + (0.1 + 0.3 * tipZ) * rnd();       // from the rachis toward the tip (rad)
      const wid = (7.5 + 2.5 * rnd()) * (1 - 0.3 * tipZ);
      const dx = Math.sin(ang) * side, dy = -Math.cos(ang);         // canvas y grows toward the base
      const droop = 0.3 + 0.15 * rnd();                             // the blade curves back down
      const tx = W / 2 + dx * len, ty = y0 + dy * len * (1 - droop) + len * droop * 0.75;
      const mx = W / 2 + dx * len * 0.5, my = y0 + dy * len * 0.5;
      const nx = -dy * side, ny = dx * side;                        // across the blade
      g.beginPath();
      g.moveTo(W / 2 + nx * wid * 0.5, y0 + ny * wid * 0.5);
      g.quadraticCurveTo(mx + nx * wid * 0.6, my + ny * wid * 0.6, tx, ty);
      g.quadraticCurveTo(mx - nx * wid * 0.6, my - ny * wid * 0.6, W / 2 - nx * wid * 0.5, y0 - ny * wid * 0.5);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.name = 'frondComb';
  return tex;
}

// v9: a palm draws from its own stream (seeded from the caller's), and the caller's stream advances by
// exactly as many draws as the v8 palm took, so every plant placed after the palms (the arch's vines, sea
// grape, ferns …) stays where the owner approved it while the palms themselves change.
function forkLegacy(rand, age, deadFronds) {
  const seed = Math.floor(rand() * 4294967296) >>> 0;              // v8 draw 1 (lean)
  for (let i = 0; i < 4; i++) rand();                               // wiggle, bow, sCurve, r0
  const n = Math.round(24 + 5 * rand() + 4 * age);                  // nFronds
  rand(); rand();                                                   // frondLen, phase
  const nuts = age > 0.3 ? 4 + Math.floor(rand() * 6) : 0;
  const dying = age > 0.45 ? 1 + (rand() < 0.5 ? 1 : 0) : 0;
  let k = nuts * 5 + dying * 25 + deadFronds * 7;
  for (let i = 0; i < n; i++) { const rank = i / (n - 1); k += rank < 0.12 ? 26 : rank > 0.8 ? 27 : 28; }
  for (let i = 0; i < k; i++) rand();
  let st = seed;
  return () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function designPalm(outerRand, base, { lean = [0, -1], leanScale = 1, height = 11, age = 0.6, deadFronds = 2 } = {}) {
  const rand = forkLegacy(outerRand, age, deadFronds);
  const H = height;
  const dir = new THREE.Vector3(lean[0], 0, lean[1]).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const leanAmt = (0.14 + 0.24 * age) * (0.8 + 0.4 * rand()) * leanScale;
  const wiggle = (rand() * 2 - 1) * 0.3;
  // v7: every trunk has its own curve — a bow out of the lean at mid height (a palm that straightened up
  // after a storm, or kept reaching) and a slight sideways S, so neighbours are never parallel sticks
  const bow = (rand() * 1.6 - 0.5) * 0.045 * H;
  const sCurve = (rand() * 2 - 1) * 0.02 * H;
  // v9: where along the trunk it bends back up differs per tree (a palm that kinked low after a storm vs one
  // that curved slowly all its life)
  const kneeP = 1.8 + 1.6 * rand();
  const b = new THREE.Vector3(...base);
  // the trunk leans hard at the foot and bows back up toward the crown
  const center = (t) => {
    const f = 1 - Math.pow(1 - t, kneeP);
    return b.clone().addScaledVector(UP, H * t).addScaledVector(dir, leanAmt * H * f + bow * Math.sin(Math.PI * t))
      .addScaledVector(side, wiggle * Math.sin(Math.PI * t) + sCurve * Math.sin(2 * Math.PI * t));
  };
  const top = center(1);
  return {
    H, dir, side, center, top, age, rand,
    // young palms carry a relatively thick trunk (they thicken first, then grow tall)
    r0: (0.2 + 0.05 * rand()) * (0.95 + 0.25 * age) * (1.12 - 0.12 * age),
    // v9: how much the trunk narrows to the crown, per tree
    taper: 0.08 + 0.2 * rand(),
    // v9: irregular crowns — the frond count varies more between trees, a share of the spiral's slots are
    // empty (fronds lost to storms leave gaps), the whole crown droops more or less (vigour), and the sea
    // breeze combs it leeward (env.wind blows toward +z, in through the arch)
    nFronds: Math.round(19 + 9 * rand() + 4 * age),
    gaps: 0.08 + 0.14 * rand(),
    droopK: 0.82 + 0.36 * rand(),
    combK: 0.25 + 0.35 * rand(),
    frondLen: (3.8 + 1.5 * rand()) * (0.72 + 0.45 * age),
    phase: rand() * 6.283,
    coconuts: age > 0.3 ? 4 + Math.floor(rand() * 6) : 0,
    dead: deadFronds,
    // one or two dying fronds (brown, hanging below the living crown) on the older palms
    dying: age > 0.45 ? 1 + (rand() < 0.5 ? 1 : 0) : 0,
  };
}

// ------------------------------------------------------------------ trunk
function addTrunk(acc, p) {
  const RAD = 10, SEG = 26;
  const tan = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), ref = new THREE.Vector3(0, 0, 1);
  let arc = 0, prev = p.center(0);
  const first = acc.count;
  const uRep = Math.max(1, Math.round((2 * Math.PI * p.r0) / BARK_TILE * 1.5));
  const ampT = 0.006 * p.H;                       // crown travel (m) in a full gust
  for (let s = 0; s <= SEG; s++) {
    const t = Math.pow(s / SEG, 1.2);
    const c = p.center(t);
    arc += c.distanceTo(prev); prev = c;
    tan.copy(p.center(Math.min(1, t + 0.01))).sub(p.center(Math.max(0, t - 0.01))).normalize();
    n1.crossVectors(tan, ref).normalize(); n2.crossVectors(tan, n1).normalize();
    // root bulb at the foot, slow taper, fibrous swelling under the crown
    // (v9: the taper differs per tree, and the trunk thickens and thins a little along its length — growth
    // years of plenty and drought — so no two trunks are the same drawn tube)
    const r = p.r0 * (1 + 0.7 * Math.exp(-t * 22) + 0.1 * Math.exp(-t * 5)) * (1 - (p.taper ?? 0.16) * t) * (1 + 0.35 * Math.max(0, (t - 0.94) / 0.06))
      * (1 + 0.05 * Math.sin(t * 11.0 + p.phase) * Math.min(1, t * 6));
    const shade = (0.6 + 0.22 * Math.min(1, t * 5) - 0.25 * Math.max(0, (t - 0.93) / 0.07)) * (0.95 + 0.1 * Math.sin(arc * 2.1));
    for (let k = 0; k <= RAD; k++) {
      const th = (k / RAD) * Math.PI * 2;
      const nx = n1.x * Math.cos(th) + n2.x * Math.sin(th), ny = n1.y * Math.cos(th) + n2.y * Math.sin(th), nz = n1.z * Math.cos(th) + n2.z * Math.sin(th);
      acc.vertex([c.x + nx * r, c.y + ny * r, c.z + nz * r], [nx, ny, nz], [(k / RAD) * uRep, arc / BARK_TILE],
        [shade, shade * 0.97, shade * 0.93], W(t * t, 0, p.phase, ampT));
    }
  }
  for (let s = 0; s < SEG; s++) for (let k = 0; k < RAD; k++) {
    const a = first + s * (RAD + 1) + k;
    acc.quad(a, a + 1, a + RAD + 2, a + RAD + 1);   // outward-facing
  }
  return ampT;
}

function addCoconut(acc, c, r, col, wind) {
  const Wd = 7, Hs = 5, first = acc.count;
  for (let j = 0; j <= Hs; j++) {
    const phi = (j / Hs) * Math.PI;
    for (let i = 0; i <= Wd; i++) {
      const th = (i / Wd) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      acc.vertex([c.x + nx * r, c.y + ny * r * 1.15, c.z + nz * r], [nx, ny, nz], [0.5, 0.5], col, wind);
    }
  }
  for (let j = 0; j < Hs; j++) for (let i = 0; i < Wd; i++) {
    const a = first + j * (Wd + 1) + i;
    acc.quad(a, a + 1, a + Wd + 2, a + Wd + 1);
  }
}

// ------------------------------------------------------------------ fronds
// One frond card: ROWS rows of (left, rachis, right) along an arching, drooping curve.
function addFrond(acc, p, rand, o) {
  const ROWS = 16;
  const hor = new THREE.Vector3(Math.cos(o.phi), 0, Math.sin(o.phi));
  const sweep = (rand() * 2 - 1) * 0.35;                // v7: fronds curve a little sideways too
  // living fronds spring from the crown shaft; dead ones hang from just under it, against the trunk
  const pt = p.top.clone().addScaledVector(UP, o.dead ? -0.35 : 0.1).addScaledVector(hor, o.start ?? 0.1);
  const tan = new THREE.Vector3(), sideV = new THREE.Vector3(), upV = new THREE.Vector3(), tmp = new THREE.Vector3();
  const first = acc.count;
  const roll = (rand() * 2 - 1) * 0.55;                 // fronds twist along their length
  const ds = o.len / ROWS;
  // v9: every frond samples the comb differently — mirrored or not, and a slightly different stretch of it —
  // so neighbouring fronds never repeat the same tears; a few fronds end broken (the tip snapped off by a
  // storm: the last rows narrow abruptly to the bare rachis)
  const mirror = rand() < 0.5;
  const v0 = 0.06 * rand(), vS = 0.94 + 0.06 * rand() - v0;
  const broken = !o.dead && rand() < 0.18 ? 0.72 + 0.2 * rand() : 2;
  const comb = o.comb || 0;
  const flutF = 0.75 + 0.35 * rand();                    // v9: one bending frequency per frond (v8 drew one per row,
                                                         // so a frond's rows swayed out of step and the frond wobbled)
  for (let r = 0; r <= ROWS; r++) {
    const s = r / ROWS;
    const ang = Math.max(-1.62, o.elev - o.droop * Math.pow(s, 1.45));
    const sw = o.phi + sweep * s * s;
    hor.set(Math.cos(sw), 0, Math.sin(sw));
    tan.copy(hor).multiplyScalar(Math.cos(ang)).addScaledVector(UP, Math.sin(ang));
    // v9: the sea breeze combs the crown leeward, more toward the frond's tip (wind.js: toward (0.22, 1))
    if (comb) tan.addScaledVector(LEEWARD, comb * s * s);
    tan.normalize();
    sideV.crossVectors(tan, UP).normalize();
    upV.crossVectors(sideV, tan).normalize();
    const rr = roll * s;
    tmp.copy(sideV).multiplyScalar(Math.cos(rr)).addScaledVector(upV, Math.sin(rr));
    upV.crossVectors(tmp, tan).normalize();
    sideV.copy(tmp);
    // leaflets hang: the V opens downward and deepens toward the tip
    // (v7: open near the base — the leaflets spread from the stiff petiole — folding shut toward the tip)
    // (v9: shallower overall — v8's tips folded nearly shut into vertical curtains that read as pale tassels
    // at 70 m; now the leaflets spread in a V and only the outermost fold down)
    const f = Math.min(o.dead ? 1.35 : 1.12, o.fold * (0.4 + 0.75 * s));
    // living fronds taper to a pointed tip; dead ones are leaflets folded shut: a narrow, tapering skirt
    let w = o.dead ? o.width * Math.pow(1 - s, 0.8) + 0.01 : o.width * (1 - 0.55 * Math.pow(s, 1.6));
    if (s > broken) w *= 0.15;
    const cf = Math.cos(f) * w, sf = Math.sin(f) * w;
    const wind = W(1, Math.pow(s, 1.5), o.phase, o.ampT, o.dead ? 0.15 : 0.9 * s, o.dead ? 0.08 : 0.22, o.dead ? 0.55 : flutF, 0);
    const vv = v0 + vS * s;
    const verts = mirror ? [[cf, -sf, 1], [0, 0, 0.5], [-cf, -sf, 0]] : [[cf, -sf, 0], [0, 0, 0.5], [-cf, -sf, 1]];
    for (const [a, bb, u] of verts) {
      const x = pt.x + sideV.x * a + upV.x * bb, y = pt.y + sideV.y * a + upV.y * bb, z = pt.z + sideV.z * a + upV.z * bb;
      // soft normals: half the leaf plane, half away from the crown (rounder canopy shading)
      tmp.set(x - p.top.x, y - p.top.y - 0.3, z - p.top.z).normalize();
      const nx = upV.x * 0.55 + tmp.x * 0.45, ny = upV.y * 0.55 + tmp.y * 0.45 + 0.1, nz = upV.z * 0.55 + tmp.z * 0.45;
      const nl = Math.hypot(nx, ny, nz) || 1;
      acc.vertex([x, y, z], [nx / nl, ny / nl, nz / nl], [u, vv], o.col, wind);
    }
    pt.addScaledVector(tan, ds);
  }
  for (let r = 0; r < ROWS; r++) {
    const i = first + r * 3;
    acc.quad(i, i + 3, i + 4, i + 1);           // counter-clockwise seen from the leaf's upper side
    acc.quad(i + 1, i + 4, i + 5, i + 2);
  }
}

export function addPalm(barkAcc, frondAcc, p, outerRand, dryAcc = null) {
  const rand = p.rand || outerRand;                      // v9: the palm's own stream (designPalm)
  const ampT = addTrunk(barkAcc, p);
  const crownWind = W(1, 0, p.phase, ampT);
  for (let i = 0; i < p.coconuts; i++) {
    const a = (i / p.coconuts) * Math.PI * 2 + rand() * 0.7;
    const rr = 0.2 + 0.08 * rand();
    const ripe = rand() < 0.4;
    const c = new THREE.Vector3(p.top.x + Math.cos(a) * rr, p.top.y - 0.25 - 0.2 * rand(), p.top.z + Math.sin(a) * rr);
    addCoconut(barkAcc, c, 0.11 + 0.03 * rand(), ripe ? [0.32, 0.22, 0.12] : [0.24, 0.27, 0.12], crownWind);
  }
  // living fronds: golden-angle spiral, youngest up, oldest drooping. v7: a fountain — the young spear and
  // its neighbours rise, the mid crown arches out level and its tips fall, the outer ring arches out and
  // hangs (tips well below the crown), so the silhouette is a rounded umbrella with a weeping fringe, not
  // a starburst. Colour stays a living green: the young slightly fresher, the outer ring a little olive;
  // no pale tips (they read as straw at 50–80 m).
  // v9: irregular — empty slots in the spiral (never among the young spear), per-frond length and droop
  // spread wider, the crown's droop scaled per tree (droopK), and the breeze combing it leeward (combK); the
  // phyllotaxis angle jitters more so the fronds do not fan out like a drawn rosette
  for (let k = 0; k < p.nFronds; k++) {
    const rank = k / (p.nFronds - 1);                  // 0 = youngest
    const g = 0.84 + 0.22 * rand();
    // (v9 fix 1: toward olive — the fronds read as saturated yellow-green cards under the rose-amber light)
    const col = rank < 0.12 ? [0.96 * g, 0.98 * g, 0.7 * g]
      : rank > 0.8 ? [(1.0 + 0.1 * rand()) * g, 0.92 * g, 0.56 * g]
        : [(0.9 + 0.12 * rand()) * g, 0.93 * g, (0.6 + 0.1 * rand()) * g];
    if (rank > 0.15 && rand() < (p.gaps ?? 0)) continue;
    const longF = rand() < 0.15 ? 1.18 : 1;              // a few fronds clearly longer than their neighbours
    addFrond(frondAcc, p, rand, {
      phi: k * 2.39996 + (rand() - 0.5) * 0.6,
      elev: (66 - 70 * Math.pow(rank, 0.7) + (rand() * 2 - 1) * 13) * Math.PI / 180,
      len: p.frondLen * (0.62 + 0.48 * Math.min(1, rank * 1.6)) * (0.8 + 0.4 * rand()) * longF,
      droop: (55 + 105 * Math.pow(rank, 0.8) + 35 * rand()) * (p.droopK ?? 1) * Math.PI / 180,
      width: 0.8 + 0.3 * rand(),
      fold: (40 + 16 * rand()) * Math.PI / 180,           // leaflets hang from the rachis in a V
      comb: (p.combK ?? 0) * (0.6 + 0.8 * rand()) * Math.min(1, 0.3 + rank),
      dead: false, ampT, phase: p.phase + k * 0.77 + rand() * 0.8, col,
    });
  }
  // dying fronds: the oldest living ring browning, hanging steeply below the crown with their leaflets
  // still open (dry material: grey-brown)
  for (let k = 0; k < (p.dying || 0); k++) {
    const c = 0.8 + 0.2 * rand();
    addFrond(dryAcc || frondAcc, p, rand, {
      phi: rand() * 6.283, elev: (-10 - 15 * rand()) * Math.PI / 180, len: p.frondLen * (0.85 + 0.2 * rand()),
      droop: (60 + 20 * rand()) * Math.PI / 180, width: 0.6 + 0.2 * rand(), fold: 1.1, dead: false, ampT,
      phase: p.phase + 5 + k, start: 0.15,
      col: dryAcc ? [3.6 * c, 2.9 * c, 1.9 * c] : [2.0 * c, 1.6 * c, 0.9 * c],
    });
  }
  // dead fronds: hanging straight down close against the trunk under the crown, grey-brown, leaflets
  // folded shut (a nearly closed V), grouped on the side the palm leans away from (the oldest ring)
  for (let k = 0; k < p.dead; k++) {
    const c = 0.75 + 0.2 * rand();
    const phi = Math.atan2(-p.dir.z, -p.dir.x) + (k - (p.dead - 1) / 2) * 0.9 + (rand() - 0.5) * 0.4;
    addFrond(dryAcc || frondAcc, p, rand, {
      phi, elev: (-80 - 7 * rand()) * Math.PI / 180, len: p.frondLen * (0.55 + 0.2 * rand()),
      droop: 0.05, width: 0.26 + 0.08 * rand(), fold: 1.2, dead: true, ampT, phase: p.phase + 3 + k, start: 0.22,
      // × the greyed scan (dry material) → grey-brown; × the green scan → straw brown
      col: dryAcc ? [4.2 * c, 3.3 * c, 2.2 * c] : [2.6 * c, 1.9 * c, 1.15 * c],
    });
  }
}

// ------------------------------------------------------------------ fallen frond (wrack line)
// A dried frond the sea left on the sand: the rachis lies along the ground with a gentle curve, the
// leaflets splay flat and curl up a little at their tips, some of them under a skin of sand (they dip
// just below the surface), bleached straw-grey. Only the leaflet tips tremble.
export function addFallenFrond(acc, { x, z, yaw, len }, heightAt, rand) {
  const ROWS = 12;
  const first = acc.count;
  const bend = (rand() - 0.5) * 0.5;
  const c = 0.85 + 0.2 * rand();
  const col = [3.1 * c, 2.7 * c, 2.1 * c];               // × the greyed scan (dry material) → weathered straw-grey
  const phase = rand() * 6.283;
  let a = yaw, px = x, pz = z;
  for (let r = 0; r <= ROWS; r++) {
    const s = r / ROWS;
    const dx = Math.cos(a), dz = Math.sin(a);
    const sx = -dz, sz = dx;                             // across the rachis
    const w = 0.62 * (1 - 0.25 * s) * (0.85 + 0.3 * rand());
    const lift = 0.015 + 0.05 * s * s;                   // tip leaflets curl up
    const sink = rand() < 0.3 ? -0.02 : 0.004;           // stretches under a skin of sand
    const wind = W(0, 0, phase, 0, 0.25 * s, 0.006, 1.6, 0);
    const pts = [[px + sx * w, lift], [px, 0], [px - sx * w, lift]];
    const zs = [pz + sz * w, pz, pz - sz * w];
    for (let k = 0; k < 3; k++) {
      const vx = pts[k][0], vz = zs[k];
      acc.vertex([vx, heightAt(vx, vz) + pts[k][1] + sink, vz], [0, 1, 0], [k * 0.5, s], col, wind);
    }
    a += bend / ROWS;
    px += dx * len / ROWS; pz += dz * len / ROWS;
  }
  for (let r = 0; r < ROWS; r++) {
    const i = first + r * 3;
    acc.quad(i, i + 3, i + 4, i + 1);
    acc.quad(i + 1, i + 4, i + 5, i + 2);
  }
}
