// Procedural coastal plants (pure geometry, appended to veg-geometry accumulators):
//
//   addSeaGrape(leafAcc, woodAcc, base, size, rand)     Coccoloba uvifera: a sprawling shrub of grey
//        branches ending in rosettes of round leathery leaves (the scanned round calathea leaves,
//        tinted yellow-green, a few old ones red-bronze). leafAcc uses the calathea texture.
//   addPandanus(barkAcc, solidAcc, base, height, lean, rand)  Pandanus tectorius (screw pine): a
//        leaning trunk on a cone of stilt roots, forking once or twice, each branch ending in a
//        spiral tuft of long, drooping, keeled strap leaves (solid vertex-coloured strips).
//   addMorningGlory(leafAcc, solidAcc, { start, angle, length, branches }, heightAt, rand, avoid, { skyAt, contacts })
//        Ipomoea pes-caprae: a reddish runner meandering and forking over the dry sand, partly buried in
//        it, a cluster of 2–3 overlapping goat's-foot leaves at each node (heart-leaf texture turned so the
//        notch is at the apex, a light, slightly blue-green, 6–14 cm) held up on petioles and folded along
//        the midrib, so the runner reads as one leafy mass; a rare pale purple trumpet. avoid(x, y, z) stops
//        a runner (rocks, the UI zone); skyAt gives the leaves the sand's ambient (sky visibility + warm
//        bounce, as the sand); contacts collects what touches the sand (terrain.addContacts).
//   addGrassTuft(solidAcc, base, height, rand, dry)     a clump of arching beach-grass blades.
//
// Wind per part (veg-geometry W): trunks sway slowly, leaves and blades answer at their own rates;
// runners on the sand barely tremble.
import * as THREE from 'three';
import { ATLAS, W } from './veg-geometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// A tapered tube along a polyline of points (for branches, stems, roots, trunks); radiusAt(t) replaces the
// linear r0 → r1 taper when given (knotted roots).
export function addTube(acc, pts, r0, r1, col, windAt, { radial = 6, uRep = 1, vScale = 1, radiusAt = null } = {}) {
  const tan = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
  const first = acc.count;
  let arc = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) arc += p.distanceTo(pts[i - 1]);
    tan.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    n1.crossVectors(tan, Math.abs(tan.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
    n2.crossVectors(tan, n1).normalize();
    const t = i / (pts.length - 1);
    const r = radiusAt ? radiusAt(t) : r0 + (r1 - r0) * t;
    const w = windAt(t, p);
    for (let k = 0; k <= radial; k++) {
      const th = (k / radial) * Math.PI * 2;
      const nx = n1.x * Math.cos(th) + n2.x * Math.sin(th), ny = n1.y * Math.cos(th) + n2.y * Math.sin(th), nz = n1.z * Math.cos(th) + n2.z * Math.sin(th);
      acc.vertex([p.x + nx * r, p.y + ny * r, p.z + nz * r], [nx, ny, nz], [(k / radial) * uRep, arc * vScale], col, w);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < radial; k++) {
    const a = first + i * (radial + 1) + k;
    acc.quad(a, a + 1, a + radial + 2, a + radial + 1);
  }
}

// Points along a quadratic curve from a to c bending through b.
const curve = (a, b, c, n) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return new THREE.Vector3().addScaledVector(a, (1 - t) * (1 - t)).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(c, t * t);
});

// ------------------------------------------------------------------ sea grape
export function addSeaGrape(leafAcc, woodAcc, base, size, rand) {
  const b = v3(base);
  const phase = rand() * 6.283;
  const branches = 4 + Math.floor(rand() * 4);
  const L = ATLAS.calathea;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + rand() * 0.8;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const reach = size * (0.45 + 0.4 * rand()), rise = size * (0.45 + 0.5 * rand());
    const tip = b.clone().addScaledVector(out, reach).addScaledVector(UP, rise);
    const mid = b.clone().addScaledVector(out, reach * 0.35).addScaledVector(UP, rise * 0.75);
    const pts = curve(b, mid, tip, 5);
    addTube(woodAcc, pts, 0.035 * size, 0.012 * size, [0.3, 0.27, 0.24], (t) => W(t * t, 0, phase, 0.03 * size, 0, 0, 0.8, 0), { radial: 5 });
    // leaf rosettes along the outer half of the branch and at its tip
    const nLeaves = Math.round(16 + 10 * rand());
    for (let k = 0; k < nLeaves; k++) {
      const t = 0.45 + 0.55 * Math.pow(rand(), 0.6);
      const p = pts[Math.min(pts.length - 1, Math.round(t * (pts.length - 1)))].clone();
      p.add(new THREE.Vector3((rand() - 0.5) * 0.25, (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.25).multiplyScalar(size));
      const la = rand() * Math.PI * 2;
      const dir = new THREE.Vector3(Math.cos(la), 0.25 + 0.6 * rand(), Math.sin(la)).normalize();
      const nrm = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -0.4).add(out.clone().multiplyScalar(0.4)).normalize();
      const old = rand() < 0.12;
      const g = 0.85 + 0.3 * rand();
      const col = old ? [1.9 * g, 0.75 * g, 0.4 * g] : [0.95 * g, 1.05 * g, 0.62 * g];   // calathea → leathery yellow-green / bronze
      leafAcc.leaf(L[Math.floor(rand() * L.length)], [p.x, p.y, p.z], [dir.x, dir.y, dir.z], [nrm.x, nrm.y, nrm.z],
        (0.13 + 0.1 * rand()) * Math.min(1.3, 0.7 + size * 0.2), col,
        W(t * t, 1, phase + k * 0.37, 0.03 * size, 0.7, 0.025, 0.9 + 0.4 * rand(), 0.1), { fold: 0.2 });
    }
  }
}

// ------------------------------------------------------------------ pandanus
function addStrapLeaf(acc, base, dir, len, width, col, wind, rand) {
  // keeled strap leaf: 3 columns (edge, midrib, edge), arching then drooping; tip narrows to a point
  const ROWS = 7;
  const hor = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  const elev = Math.asin(Math.max(-1, Math.min(1, dir.y)));
  const droop = 1.9 + 0.9 * rand();
  const p = base.clone();
  const tan = new THREE.Vector3(), side = new THREE.Vector3(), upv = new THREE.Vector3();
  const first = acc.count;
  for (let r = 0; r <= ROWS; r++) {
    const s = r / ROWS;
    const ang = Math.max(-1.45, elev - droop * s * s);
    tan.copy(hor).multiplyScalar(Math.cos(ang)).addScaledVector(UP, Math.sin(ang)).normalize();
    side.crossVectors(tan, UP).normalize();
    upv.crossVectors(side, tan).normalize();
    const w = width * (1 - Math.pow(s, 2.2)) * 0.5 + 0.004;
    const keel = w * 0.45;
    const shade = 0.82 + 0.18 * s;
    const ww = wind.slice(); ww[1] *= s * s; ww[4] *= s;
    for (const k of [-1, 0, 1]) {
      const drop = k === 0 ? 0 : keel;
      acc.vertex([p.x + side.x * w * k - upv.x * drop, p.y + side.y * w * k - upv.y * drop, p.z + side.z * w * k - upv.z * drop],
        [upv.x + side.x * k * 0.35, upv.y + 0.1, upv.z + side.z * k * 0.35], [0.5, s], [col[0] * shade, col[1] * shade, col[2] * shade], ww);
    }
    p.addScaledVector(tan, len / ROWS);
  }
  for (let r = 0; r < ROWS; r++) {
    const i = first + r * 3;
    acc.quad(i, i + 1, i + 4, i + 3);             // counter-clockwise seen from the upper face
    acc.quad(i + 1, i + 2, i + 5, i + 4);
  }
}

export function addPandanus(barkAcc, solidAcc, base, height, lean, rand) {
  const b = v3(base);
  const phase = rand() * 6.283;
  const dir = new THREE.Vector3(lean[0], 0, lean[1]).normalize();
  const amp = 0.012 * height;
  const forkH = height * (0.5 + 0.15 * rand());
  const fork = b.clone().addScaledVector(UP, forkH).addScaledVector(dir, height * 0.18);
  const trunkW = (t) => W(t * t * 0.5, 0, phase, amp);
  addTube(barkAcc, curve(b.clone().addScaledVector(UP, height * 0.12), b.clone().addScaledVector(UP, forkH * 0.6).addScaledVector(dir, height * 0.04), fork, 6),
    0.11, 0.085, [0.36, 0.33, 0.3], trunkW, { radial: 7, uRep: 1, vScale: 1.5 });
  // stilt roots: a cone of props from the lower trunk into the sand
  const nRoots = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < nRoots; i++) {
    const a = (i / nRoots) * Math.PI * 2 + rand() * 0.6;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const top = b.clone().addScaledVector(UP, height * (0.12 + 0.14 * rand()));
    const foot = b.clone().addScaledVector(out, 0.5 + 0.7 * rand()).addScaledVector(UP, -0.15);
    const mid = top.clone().lerp(foot, 0.5).addScaledVector(out, 0.2).addScaledVector(UP, 0.1);
    addTube(barkAcc, curve(top, mid, foot, 4), 0.04, 0.03, [0.42, 0.36, 0.28], () => W(0, 0, phase, 0), { radial: 5, vScale: 2 });
  }
  // branches → leaf tufts
  const nb = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rand();
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(dir, 0.6).normalize();
    const len = height * (0.22 + 0.14 * rand());
    const tip = fork.clone().addScaledVector(out, len * 0.7).addScaledVector(UP, len * 0.75);
    const mid = fork.clone().addScaledVector(out, len * 0.45).addScaledVector(UP, len * 0.3);
    addTube(barkAcc, curve(fork, mid, tip, 5), 0.075, 0.05, [0.36, 0.33, 0.3], (t) => W(0.5 + 0.5 * t, 0, phase, amp), { radial: 6, vScale: 1.5 });
    const nl = 46 + Math.floor(rand() * 16);
    for (let k = 0; k < nl; k++) {
      const rank = k / nl;
      const az = k * 2.4 + rand() * 0.3;                      // spiral phyllotaxis
      const elev = 1.25 - 1.6 * rank + (rand() - 0.5) * 0.3;   // young leaves up, old ones drooping
      const d = new THREE.Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
      const g = 0.8 + 0.3 * rand();
      const dead = rank > 0.9 && rand() < 0.5;
      const col = dead ? [0.36 * g, 0.28 * g, 0.15 * g] : [0.085 * g, 0.15 * g, 0.06 * g];
      addStrapLeaf(solidAcc, tip.clone().addScaledVector(d, 0.05), d, (1.3 + 0.7 * rand()) * (0.6 + 0.4 * height / 6), 0.085 + 0.03 * rand(), col,
        W(1, 1, phase + k * 0.21, amp, 0.6, 0.07, 0.65 + 0.3 * rand(), 0.15), rand);
    }
  }
}

// ------------------------------------------------------------------ beach morning glory
// A runner creeps over the sand from `start` (heading `angle`, radians from +x toward +z) along a meandering
// path (two slow sinuous swings and a drifting heading), forking `branches` times; it follows the sand, a
// reddish stem lying on it, under a skin of sand for a stretch now and then. At each node (every 7–12 cm,
// alternating sides) a cluster of 2–3 leaves fanned over each other: petioles rising 2–6 cm, thick, round
// blades 6–14 cm long (smaller toward the growing tip) tilted 15–38° up and folded along the midrib — so,
// seen from eye level at 5–10 m, the leaves overlap into a continuous runner mass, not scattered litter.
// Their albedo (≈ 0.2) and shading normals bent toward up (they light like the sand under them, also under
// a low moon ahead) keep them mid-dark beside the moonlit sand at night. A rare pale trumpet.
// opts: skyAt(x, z) → ambient visibility of the sand there (VegAcc.sky); contacts = [] collects capsules /
// discs of what touches the sand (the terrain darkens the sand under them).
export function addMorningGlory(leafAcc, solidAcc, { start, angle, length, branches = 1 }, heightAt, rand, avoid = () => false, { skyAt = null, contacts = null } = {}) {
  const L = ATLAS.heart;
  const phase = rand() * 6.283;
  const walk = (x0, z0, a0, len, depth) => {
    const stem = [];
    let x = x0, z = z0, drift = 0, side = rand() < 0.5 ? 1 : -1;
    const step = 0.05;
    const l1 = 0.7 + 0.6 * rand(), l2 = 2.2 + 1.5 * rand();              // meander wavelengths (m)
    const A1 = 0.3 + 0.2 * rand(), A2 = 0.25 + 0.2 * rand();             // and swings (rad)
    const p1 = rand() * 6.283, p2 = rand() * 6.283, pb = rand() * 6.283;
    const forks = depth === 0 ? Array.from({ length: branches }, () => len * (0.2 + 0.55 * rand())).sort((u, v) => u - v) : [];
    let nextNode = 0.05 + 0.05 * rand(), lastC = null;
    for (let d = 0; d < len; d += step) {
      drift += (rand() - 0.5) * 0.06;
      const a = a0 + drift + A1 * Math.sin(6.283 * d / l1 + p1) + A2 * Math.sin(6.283 * d / l2 + p2);
      x += Math.cos(a) * step; z += Math.sin(a) * step;
      const y = heightAt(x, z);
      if (avoid(x, y, z)) break;
      if (skyAt) { const v = skyAt(x, z); leafAcc.sky = v; solidAcc.sky = v; }
      const buried = Math.sin(d * 2.3 + pb) > 0.85;                     // a stretch under a skin of sand
      stem.push(new THREE.Vector3(x, y + (buried ? -0.007 : 0.002), z));
      if (contacts && (!lastC || Math.hypot(x - lastC[0], z - lastC[1]) > 0.25)) {
        if (lastC) contacts.push({ ax: lastC[0], az: lastC[1], bx: x, bz: z, r: 0.008 });
        lastC = [x, z];
      }
      if (d >= nextNode) {
        nextNode += 0.07 + 0.05 * rand();
        side = -side;
        const tipT = d / len;
        const fwd = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const lat = new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(side);
        // a cluster of 2–3 leaves fanned out from the node, overlapping (the first is the largest)
        const nLeaf = tipT > 0.85 ? 1 : 2 + (rand() < 0.6 ? 1 : 0);
        for (let li = 0; li < nLeaf; li++) {
          const size = (0.08 + 0.06 * rand()) * (1 - 0.45 * tipT * tipT) * (depth ? 0.85 : 1) * (li ? 0.72 + 0.2 * rand() : 1);
          // the petiole rises out and forward from the node (the leaves of a cluster fanned a little apart)
          const fan = (li - (nLeaf - 1) / 2) * (0.7 + 0.3 * rand());
          const pdir = lat.clone().multiplyScalar(0.75 + 0.2 * rand()).addScaledVector(fwd, 0.35 + 0.3 * rand() + fan * 0.45).normalize();
          const pet = 0.025 + 0.035 * rand();
          const base = new THREE.Vector3(x, y + 0.02 + 0.04 * rand(), z).addScaledVector(pdir, pet);
          petiole(solidAcc, [x, y + 0.003, z], base, phase);
          // the blade, carried on along the petiole's line and tilted up toward the light
          const dir = pdir.clone().addScaledVector(fwd, (rand() - 0.4) * 0.4).normalize();
          dir.y = Math.tan((15 + 23 * rand()) * Math.PI / 180);
          dir.normalize();
          const nrm = new THREE.Vector3(-dir.x * dir.y, 1, -dir.z * dir.y).normalize();
          // thick, glossy, slightly blue-green leaves, never the scan's yellow-green; albedo ≈ 0.2 (scan ×
          // colour): light enough to stay mid-dark beside the moonlit sand instead of crushing to black
          const g = 0.85 + 0.3 * rand();
          const yellow = rand() < 0.04;
          const col = yellow ? [0.82 * g, 0.7 * g, 0.6 * g] : [0.74 * g, 1.0 * g, 2.3 * g];
          const leaf = L[Math.floor(rand() * L.length)];
          leafAcc.leaf({ base: leaf.tip, tip: leaf.base, halfW: leaf.halfW }, [base.x, base.y, base.z], [dir.x, dir.y, dir.z], [nrm.x, nrm.y, nrm.z], size, col,
            W(0, 0.25, phase + d * 3 + li, 0, 1, 0.003, 1.8 + 0.6 * rand(), 0), { fold: -0.4, upNormal: 0.6 });
          if (contacts) contacts.push({ x: base.x + dir.x * size * 0.45, z: base.z + dir.z * size * 0.45, r: size * 0.3 });
        }
        if (rand() < 0.012 && tipT > 0.2) addFlower(solidAcc, new THREE.Vector3(x, y + 0.012, z).addScaledVector(lat, -0.05), rand, phase);
      }
      if (forks.length && d >= forks[0]) {
        forks.shift();
        walk(x, z, a + (rand() < 0.5 ? 1 : -1) * (0.5 + 0.45 * rand()), (len - d) * (0.4 + 0.3 * rand()), depth + 1);
      }
    }
    // the runner: a reddish stem (purple-red in life, faded by sun and sand) lying on the sand
    if (stem.length > 1) addTube(solidAcc, stem.filter((_, i) => i % 2 === 0 || i === stem.length - 1), 0.0065, 0.0035, [0.34, 0.17, 0.12], () => W(0, 0, phase, 0, 0.2, 0.002, 2.0, 0), { radial: 4 });
  };
  walk(start[0], start[1], angle, length, 0);
  leafAcc.sky = 1; solidAcc.sky = 1;
}

// A petiole from the stem node to the leaf blade: a thin flat ribbon, reddish brown like the runner.
function petiole(acc, a, b, phase) {
  const dx = b.x - a[0], dz = b.z - a[2], l = Math.hypot(dx, dz) || 1;
  const sx = -dz / l * 0.002, sz = dx / l * 0.002;
  const col = [0.3, 0.17, 0.1], w = W(0, 0.2, phase, 0, 0.6, 0.002, 1.9, 0);
  const i0 = acc.vertex([a[0] - sx, a[1], a[2] - sz], [0, 1, 0], [0.5, 0.5], col, w);
  acc.vertex([a[0] + sx, a[1], a[2] + sz], [0, 1, 0], [0.5, 0.5], col, w);
  acc.vertex([b.x - sx, b.y, b.z - sz], [0, 1, 0], [0.5, 0.5], col, w);
  acc.vertex([b.x + sx, b.y, b.z + sz], [0, 1, 0], [0.5, 0.5], col, w);
  acc.quad(i0, i0 + 1, i0 + 3, i0 + 2);                         // facing up
}

function addFlower(acc, p, rand, phase) {
  const SEG = 9, first = acc.count;
  const axis = new THREE.Vector3((rand() - 0.5) * 0.6, 1, (rand() - 0.5) * 0.6).normalize();
  const n1 = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(1, 0, 0)).normalize();
  const n2 = new THREE.Vector3().crossVectors(axis, n1);
  const rings = [[0, 0.004, [0.55, 0.25, 0.42]], [0.035, 0.012, [0.72, 0.42, 0.66]], [0.055, 0.03, [0.86, 0.6, 0.82]]];
  for (const [h, r, col] of rings) {
    for (let k = 0; k <= SEG; k++) {
      const th = (k / SEG) * Math.PI * 2;
      const o = n1.clone().multiplyScalar(Math.cos(th)).addScaledVector(n2, Math.sin(th));
      const pos = p.clone().addScaledVector(axis, h).addScaledVector(o, r * (1 + 0.12 * Math.cos(th * 5)));
      const n = o.clone().multiplyScalar(0.6).addScaledVector(axis, 0.8).normalize();
      acc.vertex([pos.x, pos.y, pos.z], [n.x, n.y, n.z], [0.5, 0.5], col, W(0, 0.5, phase, 0, 1, 0.01, 2.2, 0));
    }
  }
  for (let r = 0; r < 2; r++) for (let k = 0; k < SEG; k++) {
    const a = first + r * (SEG + 1) + k;
    acc.quad(a, a + 1, a + SEG + 2, a + SEG + 1);
  }
}

// ------------------------------------------------------------------ grass tuft
export function addGrassTuft(acc, base, height, rand, dry = 0) {
  const b = v3(base);
  const phase = rand() * 6.283;
  const n = 30 + Math.floor(rand() * 18);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const lean = 0.1 + 0.45 * rand() * rand();
    const h = height * (0.55 + 0.45 * rand());
    const w = 0.008 + 0.005 * rand();
    const root = b.clone().addScaledVector(out, 0.04 * rand());
    const SEG = 4, first = acc.count;
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const straw = rand() < 0.25 + 0.5 * dry;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      const p = root.clone().addScaledVector(UP, h * t * (1 - 0.25 * lean * t)).addScaledVector(out, h * lean * t * t);
      const ww = w * (1 - 0.85 * t);
      const shade = 0.55 + 0.45 * t;
      const col = straw ? [0.42 * shade, 0.36 * shade, 0.2 * shade] : [(0.12 + 0.18 * t) * shade, (0.19 + 0.12 * t) * shade, 0.06 * shade];
      const nrm = [out.x * 0.4, 0.9, out.z * 0.4];
      const wind = W(0, t * t, phase + i * 0.4, 0, t, 0.025, 1.4 + 0.5 * rand(), 0);
      acc.vertex([p.x - side.x * ww, p.y, p.z - side.z * ww], nrm, [0, t], col, wind);
      acc.vertex([p.x + side.x * ww, p.y, p.z + side.z * ww], nrm, [1, t], col, wind);
    }
    for (let s = 0; s < SEG; s++) {
      const k = first + s * 2;
      acc.quad(k, k + 2, k + 3, k + 1);
    }
  }
}
