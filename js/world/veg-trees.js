// Windswept coastal trees (v11h, BRIEF_V11 Part I + the owner's note "more interesting trees … I don't want those
// palm trees, make sure they are realistic"). They replace every palm in the classic cove: on the exterior beach
// (the Notes hotspot, vegetation.js) and in the thicket at the right leg's foot.
//
// The form is a salt-wind-sheared coastal broadleaf (the pōhutukawa / coastal-oak habit): a short, twisted
// trunk that leans with the prevailing wind, forks low into a few heavy limbs that spread more than they rise,
// and a broad, flat-topped crown combed out to leeward, built from many separate foliage clumps with sky
// between them. Everything is grown from a seeded random stream, so a tree is the same on every visit.
//
//   designTree(rand, base, { height, spread, lean: [x, z], age, flat }) → tree
//     { base, top (Vector3: the crown's highest point), crownC, crownR, frondLen (for the hotspot box),
//       center(t) (a point on the trunk axis, t 0..1), branches [ … ], clumps [ … ] }
//   addTree(barkAcc, leafAcc, tree, rand, camPos)
//     barkAcc: tapered tubes for the trunk and every limb / branch / twig (bark texture, uv along the length)
//     leafAcc: two crossed cards per foliage clump, cut from assets/cove-classic/leaf-clumps.webp (4 x 2 cells:
//              0–3 domed clumps, 4–5 spreading sprays, 6–7 side sprays), turned mostly toward the camera
//              (the view never moves) with their own tilt; shading normals bent out from the crown's centre,
//              so the crown shades as a volume; inner clumps darker (aSky), outer ones a little lighter.
//
// Wind (veg-materials.js windOffset, the shared gust field): the trunk sways slowly by height (primary); every
// branch adds its own swing (secondary weight growing along it, its own frequency), with the phase drifting
// along the branch from its parent's, so each limb moves on its own but never tears from the one it grows
// out of; clumps ride on their branch and flutter (leaves trembling, stronger in gusts).
//
// v11n (BRIEF_V11 Part N, "realistic trees … similar to Contact and Notes": fuller, varied crowns, a shadow side and a
// moon rim): the clump atlas is now grown and rendered in Blender (tools/cove_tree_clumps_blender.py: real twigs and
// scanned leaves, self-shadowed under a night-sky dome, lobed with gaps). The crowns are built as a few rounded
// MASSES (shade cores: big dark clumps deep in each limb's foliage, so the crown is full and dark inside, not a
// sieve of pads), outer clumps round them, and sprays at the edge. The crown-scale light follows the scene's moon,
// low, ahead and to the left (behind the trees as the camera sees them): the clumps on the moon side and on top are
// lighter, the side toward the camera and the underside sit in the crown's own shadow; veg-materials.js adds the
// moon rim along the silhouettes (backlight, `rim`).
import * as THREE from 'three';
import { W } from './veg-geometry.js';

// toward the blue-hour moon (sky-palette.js MOON: azimuth -18.6 deg, elevation 6.3 deg)
const MOON = new THREE.Vector3(-0.3170, 0.1097, -0.9420).normalize();

const UP = new THREE.Vector3(0, 1, 0);
const RING = 7;                 // sides of a branch tube
const CELLS = 8;                // leaf-clump atlas cells (4 x 2)

// a random unit vector in the cone of half-angle `ang` round `dir`
function cone(rand, dir, ang) {
  const a = rand() * Math.PI * 2, c = Math.cos(ang * Math.sqrt(rand()));
  const s = Math.sqrt(1 - c * c);
  const t = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(dir, t).normalize();
  const v = new THREE.Vector3().crossVectors(dir, u);
  return dir.clone().multiplyScalar(c).addScaledVector(u, s * Math.cos(a)).addScaledVector(v, s * Math.sin(a)).normalize();
}

export function designTree(rand, base, { height = 10, spread = 1.1, lean = [-0.8, 0.2], age = 0.7, flat = 0.6, clumpScale = 1, limbs = 0, rise = 0, bole = 0 } = {}) {
  const b = new THREE.Vector3(base[0], base[1], base[2]);
  const leanDir = new THREE.Vector3(lean[0], 0, lean[1]);
  const leanAmt = Math.min(0.85, leanDir.length());
  if (leanDir.lengthSq() > 1e-6) leanDir.normalize(); else leanDir.set(-1, 0, 0);
  const H = height;
  const branches = [];
  const clumps = [];
  const phaseT = rand() * 6.283;
  const r0 = H * (0.028 + 0.012 * age);
  // ---- trunk: short, twisted, leaning with the wind; it forks at 30–45 % of the height
  const trunkLen = H * (0.32 + 0.14 * rand() + bole);     // (bole > 0: a tall clear stem, the crown held high)
  const tpts = [];
  {
    const N = 8;
    let dir = UP.clone().lerp(leanDir, 0.35 * leanAmt).normalize();
    let p = b.clone().addScaledVector(UP, -0.3);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      tpts.push({ p: p.clone(), r: r0 * (1.35 - 0.55 * t) * (i === 0 ? 1.25 : 1), t });
      // a twisted, gnarled axis: it wanders, and the lean grows toward the fork
      dir = dir.clone().add(new THREE.Vector3((rand() - 0.5) * 0.35, 0, (rand() - 0.5) * 0.35)).addScaledVector(leanDir, 0.08 * leanAmt).normalize();
      p = p.clone().addScaledVector(dir, (trunkLen + 0.3) / N);
    }
  }
  branches.push({ pts: tpts, level: 0, phase0: phaseT, dPhase: 0, s0: 0, len: trunkLen, hFrac0: 0 });
  const fork = tpts[tpts.length - 1].p.clone();
  const crownTopY = b.y + H;
  // ---- limbs and branches, recursively: they spread more than they rise (a sheared, flat-topped crown) and
  // reach further to leeward; the top of the crown is held near crownTopY (the wind trims what pokes above)
  const maxLevel = 3;
  function grow(start, dir, len, r, level, phase0, parentS) {
    const N = level === 1 ? 7 : level === 2 ? 5 : 4;
    const pts = [];
    let p = start.clone(), d = dir.clone();
    const dPhase = 0.6 + 0.9 * rand();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      pts.push({ p: p.clone(), r: Math.max(0.015, r * (1 - 0.6 * t)), t });
      // bend: up toward light low in the crown, flattening as it nears the crown's top; a little droop at the
      // tips of long limbs; to leeward with the wind
      const roomUp = (crownTopY - p.y) / H;
      const want = d.clone();
      want.y += (roomUp > 0.18 ? 0.06 : -0.08 * flat) - 0.05 * t * (level === 1 ? 1 : 0.5);
      want.addScaledVector(leanDir, 0.05 * leanAmt);
      want.x += (rand() - 0.5) * 0.25; want.z += (rand() - 0.5) * 0.25;
      d = want.normalize();
      p = p.clone().addScaledVector(d, len / N);
    }
    const br = { pts, level, phase0, dPhase, s0: parentS, len };
    branches.push(br);
    // children along the outer part of this branch
    if (level < maxLevel) {
      const kids = level === 1 ? 3 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
      for (let k = 0; k < kids; k++) {
        const t = 0.45 + 0.55 * (k + rand() * 0.8) / kids;
        const i = Math.min(N - 1, Math.floor(t * N));
        const at = pts[i].p.clone().lerp(pts[i + 1].p, t * N - i);
        const cdir = cone(rand, d, 0.55 + 0.35 * rand());
        cdir.y = Math.min(cdir.y, 0.55) * (1 - 0.4 * flat);
        cdir.normalize();
        grow(at, cdir, len * (0.55 + 0.2 * rand()), pts[i].r * 0.7, level + 1, phase0 + dPhase * t, parentS + t);
      }
    }
    // foliage: at the tips of the last two levels, and along the outermost twigs
    // (v11h cove2: the crowns read as a few flat bonsai pads — now about twice as many, smaller clumps, scattered
    // round each twig (not on a line), a few hanging below it and a few standing above, so a crown has depth,
    // gaps and an irregular, rounded outline; foliage.leaf = how far up / out it sits, for its light)
    if (level >= maxLevel - 1) {
      const n = level === maxLevel ? 5 + Math.floor(rand() * 3) : 3;
      for (let k = 0; k < n; k++) {
        const t = level === maxLevel ? 0.3 + 0.7 * (k + 0.5 + 0.5 * rand()) / n : 0.75 + 0.25 * rand();
        const i = Math.min(N - 1, Math.floor(t * N));
        const at = pts[i].p.clone().lerp(pts[i + 1].p, Math.min(1, t * N - i));
        const sz = H * (0.085 + 0.065 * rand()) * clumpScale;
        const off = cone(rand, UP, 1.4).multiplyScalar(sz * (0.25 + 0.45 * rand()));
        off.y *= rand() < 0.3 ? -0.8 : 0.6;
        at.add(off);
        clumps.push({ p: at, dir: d.clone(), level, phase: phase0 + dPhase * t, s: parentS + t, size: sz });
      }
      // (v11n) a shade core: one or two big, dark clumps deep in this branch's foliage, so the crown's masses are
      // full and dark inside and the sky shows only through real gaps between masses
      if (level === maxLevel - 1) {
        for (let k = 0; k < 2; k++) {
          const t = 0.62 + 0.3 * rand();
          const i = Math.min(N - 1, Math.floor(t * N));
          const at = pts[i].p.clone().lerp(pts[i + 1].p, Math.min(1, t * N - i));
          at.y += H * 0.02;
          clumps.push({ p: at, dir: d.clone(), level, phase: phase0 + dPhase * t, s: parentS + t, size: H * (0.1 + 0.04 * rand()) * clumpScale, core: true });
        }
      }
    }
  }
  const nLimbs = limbs || 4 + Math.floor(rand() * 2);
  for (let k = 0; k < nLimbs; k++) {
    const az = (k / nLimbs) * Math.PI * 2 + rand() * 0.8;
    const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    // limbs reach out to leeward more than to windward
    const lee = 0.5 + 0.5 * Math.max(0, out.dot(leanDir));
    // (rise > 0: a taller, rounder crown — the limbs climb before they spread)
    const dir = out.clone().multiplyScalar(0.9 * spread).add(new THREE.Vector3(0, 0.7 + 0.35 * rand() + rise, 0)).addScaledVector(leanDir, 0.65 * leanAmt).normalize();
    grow(fork, dir, H * (0.3 + 0.14 * rand()) * (0.55 + 0.9 * lee) * spread, r0 * 0.78, 1, phaseT, 0);
  }
  // the crown: its centre and radius (hotspot, shading normals)
  const box = new THREE.Box3();
  for (const c of clumps) box.expandByPoint(c.p);
  const crownC = new THREE.Vector3(); box.getCenter(crownC);
  const sz = new THREE.Vector3(); box.getSize(sz);
  const crownR = 0.5 * Math.max(sz.x, sz.z) + H * 0.1;
  let topY = -Infinity; for (const c of clumps) topY = Math.max(topY, c.p.y + c.size * 0.6);
  const top = new THREE.Vector3(crownC.x, topY, crownC.z);
  const center = (t) => {
    const f = t * (tpts.length - 1), i = Math.min(tpts.length - 2, Math.floor(f));
    const a = tpts[i].p.clone().lerp(tpts[i + 1].p, f - i);
    return t <= 1 ? a : a;
  };
  // (v11n, Part P "the Notes is bugged for the tree where it's way too high up": the hotspot takes the crown's real
  // extent, the clumps' centres grown by their own half size, not a box sized from crownR)
  const crownBox = new THREE.Box3();
  for (const c of clumps) crownBox.expandByPoint(c.p.clone().addScalar(c.size * 0.45)).expandByPoint(c.p.clone().addScalar(-c.size * 0.45));
  return { base: b, H, top, crownC, crownR, crownBox, frondLen: crownR / 0.8, center, branches, clumps, phaseT, leanDir, trunkTop: fork, r0 };
}

// wind weights for a point on a branch: the trunk's sway by height (primary) and the branch's own swing
function windAt(tree, br, t, extra = 0) {
  const hT = Math.max(0, Math.min(1, (br.pts[0].p.y - tree.base.y + (br.pts[br.pts.length - 1].p.y - br.pts[0].p.y) * t) / tree.H));
  const prim = hT * hT;
  const s = br.level === 0 ? 0 : Math.min(1, (br.s0 + t) / 2.2);
  const sec = Math.pow(s, 1.4) + extra;
  const phase = br.phase0 + br.dPhase * t;
  const ampP = tree.H * 0.012;
  const ampS = 0.05 + 0.05 * br.level + 0.04 * extra;
  const freq = 0.32 + 0.12 * br.level;
  return W(prim, sec, phase, ampP, extra > 0 ? 1 : 0, ampS, freq, 0);
}

export function addTree(barkAcc, leafAcc, tree, rand, camPos) {
  const cam = new THREE.Vector3(camPos[0], camPos[1], camPos[2]);
  // ---- bark: tubes
  for (const br of tree.branches) {
    const pts = br.pts;
    const first = barkAcc.count;
    let vAcc = 0;
    const tint = 0.85 + 0.25 * rand();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i].p, r = pts[i].r;
      const nxt = pts[Math.min(pts.length - 1, i + 1)].p, prv = pts[Math.max(0, i - 1)].p;
      const tan = nxt.clone().sub(prv).normalize();
      const ref = Math.abs(tan.y) < 0.95 ? UP : new THREE.Vector3(1, 0, 0);
      const u = new THREE.Vector3().crossVectors(tan, ref).normalize();
      const v = new THREE.Vector3().crossVectors(tan, u);
      if (i > 0) vAcc += pts[i].p.distanceTo(pts[i - 1].p) / (2 * Math.PI * Math.max(r, 0.05)) * 0.5;
      const t = pts[i].t;
      const wnd = windAt(tree, br, t);
      // the trunk's foot flares into the sand (buttress lobes)
      const flare = br.level === 0 && i === 0 ? 1.0 : 0;
      for (let k = 0; k <= RING; k++) {
        const a = (k / RING) * Math.PI * 2;
        const lobe = 1 + flare * 0.35 * Math.max(0, Math.sin(3 * a + tree.phaseT));
        const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
        const q = p.clone().addScaledVector(n, r * lobe * (1 + 0.08 * Math.sin(5 * a + i)));
        const shade = (0.7 + 0.3 * Math.min(1, (p.y - tree.base.y) / tree.H + 0.3)) * tint;
        barkAcc.vertex([q.x, q.y, q.z], [n.x, n.y, n.z], [k / RING * 2, vAcc], [shade, shade * 0.97, shade * 0.93], wnd);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < RING; k++) {
      const a = first + i * (RING + 1) + k, c = a + RING + 1;
      barkAcc.quad(a, c, c + 1, a + 1);
    }
  }
  // ---- foliage clumps: two crossed cards each, turned mostly toward the camera
  const cellUV = (cell) => {
    const cx = cell % 4, cy = Math.floor(cell / 4);
    // atlas v: glTF / three uv with flipY false? (three's default flipY = true: v = 1 at the top row)
    return { u0: cx / 4, u1: (cx + 1) / 4, v0: 1 - (cy + 1) / 2, v1: 1 - cy / 2 };
  };
  const C = tree.crownC;
  // (v11n) the moon as the camera sees it beside this crown: its direction in the picture plane (to the left and a
  // little up: the moon is low, ahead-left), for the crown's lit flank and rim
  const viewD = C.clone().sub(cam).normalize();
  const moonP = MOON.clone().addScaledVector(viewD, -MOON.dot(viewD)).normalize();
  let yMin = Infinity, yMax = -Infinity;
  for (const c of tree.clumps) { yMin = Math.min(yMin, c.p.y); yMax = Math.max(yMax, c.p.y); }
  for (const c of tree.clumps) {
    // which cell: domes inside and on top of the crown, sprays at its edge
    const edge = Math.min(1, new THREE.Vector2(c.p.x - C.x, c.p.z - C.z).length() / Math.max(1, tree.crownR));
    // (v11n, Part P: "leaf blocks too rounded … more free flowing": the outer half of a crown is mostly open sprays
    // and hanging sprays, the rounded domes kept for its body)
    const cell = !c.core && (edge > 0.5 || c.p.y < C.y - 0.15 * tree.H) && rand() < 0.75 ? 4 + Math.floor(rand() * 4) : Math.floor(rand() * 4);
    const uv = cellUV(cell);
    const toCam = cam.clone().sub(c.p).setY(0).normalize();
    const depth = Math.max(0, Math.min(1, (C.clone().sub(c.p)).dot(toCam) / Math.max(1, tree.crownR) * 0.5 + 0.5));
    // (v11h cove2) the crown as a lit volume: clumps high and on the outside of the crown see the bright sky
    // (lighter, a little cooler: their leaves catch it), the ones deep inside and underneath are in the crown's
    // own shade (darker, warmer); a per-clump value scatter so neighbouring clumps separate
    const up = (c.p.y - yMin) / Math.max(0.5, yMax - yMin);
    const outer = Math.max(edge, 1 - depth);
    // (v11n) the crown-scale light: the moon side (low, ahead-left: the crown's far-left side as the camera sees it)
    // and the top take the light; the near side and the underside are in the crown's own shadow; the shade cores
    // darkest of all (the Blender clumps carry the occlusion inside each clump)
    const rel = c.p.clone().sub(C); rel.y *= 1.3;
    const moonK = Math.max(0, rel.normalize().dot(MOON));
    // the flank toward the moon in the picture and its outermost clumps: the lit side and its rim (a cool silver
    // lift on the leaves that stand out against the sky there); the other flank stays in the crown's shadow
    const relP = c.p.clone().sub(C).addScaledVector(viewD, -c.p.clone().sub(C).dot(viewD));
    const flank = relP.dot(moonP) / Math.max(1, tree.crownR);
    const rimK = c.core ? 0 : Math.max(0, Math.min(1, (flank - 0.35) / 0.55)) * (0.6 + 0.4 * edge);
    // (v11n fix 2, the lead: the trees "almost dissolve": deeper shadow cores and a darker camera-side flank, a
    // clearer moonlit side)
    const litK = Math.min(1, 0.45 * up + 0.15 * outer + 0.25 * moonK + 0.4 * Math.max(0, flank)) * (c.core ? 0.4 : 1) * (1 - 0.4 * Math.max(0, -flank));
    leafAcc.sky = (0.2 + 0.8 * litK) * (c.core ? 0.5 : 1);
    const val = (0.32 + 1.05 * litK) * (0.85 + 0.3 * rand()) * (c.core ? 0.55 : 1) * (1 + 0.5 * rimK);
    const hue = (rand() - 0.5) * 0.1 - 0.05 * litK - 0.08 * rimK;
    const col = [val * (1 + hue), val, val * (1 - hue)];
    for (let card = 0; card < 2; card++) {
      const yaw = (card === 0 ? (rand() - 0.5) * 0.9 : Math.PI / 2.3 * (rand() < 0.5 ? 1 : -1) + (rand() - 0.5) * 0.4);
      const n = toCam.clone().applyAxisAngle(UP, yaw);
      const side = new THREE.Vector3().crossVectors(UP, n).normalize();
      // the card's up: world up, tilted in its plane (and along the branch for sprays)
      const roll = (rand() - 0.5) * 0.7 + (cell >= 4 ? Math.atan2(c.dir.dot(side), Math.max(0.2, c.dir.y)) * 0.6 : 0);
      const up = UP.clone().applyAxisAngle(n, roll);
      const sd = new THREE.Vector3().crossVectors(up, n).normalize();
      const s = c.size * (card === 0 ? 1 : 0.85);
      const foot = c.p.clone().addScaledVector(up, -0.18 * s);
      const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
      const idx = [];
      for (const [cx, cy] of corners) {
        const q = foot.clone().addScaledVector(sd, cx * s).addScaledVector(up, cy * s);
        // shading normal: the card's facing bent out from the crown's centre (a volume, not flat cards)
        const out = q.clone().sub(C); out.y *= 1.4; out.normalize();
        const nn = n.clone().multiplyScalar(0.35).addScaledVector(out, 0.65).normalize();
        const wnd = windAt(tree, { pts: [{ p: c.p }, { p: c.p }], level: c.level, s0: c.s - 1, phase0: c.phase, dPhase: 0 }, 1, 0.25 + 0.5 * cy);
        idx.push(leafAcc.vertex([q.x, q.y, q.z], [nn.x, nn.y, nn.z], [cx < 0 ? uv.u0 : uv.u1, cy > 0 ? uv.v1 : uv.v0], col, wnd));
      }
      leafAcc.quad(idx[0], idx[1], idx[2], idx[3]);
    }
  }
  leafAcc.sky = 1;
}
