// Natural set dressing on the beach (docs/ART_BIBLE.md §4 "Foreground dressing", BRIEF_V3 §3).
// Placed by environmental logic, never scattered:
//   • the wrack line is what the last high water deposited, just above today's swash (s ≈ 4.5–6 m: the
//     bible's 7–9 m lies under the bottom edge of the frame and in UI zone C, so the line is drawn where it
//     reads, along the projected shore curve from the centre of the beach out under the right leg). Three
//     drifts along it — a long low one in the middle of the beach, the hero drift seaward of the camp (a
//     silver-grey trunk), a small one far along the curve — each a few mats of dried seagrass, shells,
//     white finger-coral, one coconut husk, red-brown sea-almond leaves, a twig, all half sunk; between
//     them the line is broken (the sand shader paints the same line and drifts: grit, seagrass fibres, shell
//     fragments, and an older bleached spring-tide line higher up). Where the painted line crosses the
//     open beach right of the sketchbook rock, small loose mats of seagrass lie ON it between the drifts
//     (placed on the shader's own centre line and only where its noise leaves matter, so the gaps match).
//   • driftwood: long, nearly straight, sun-bleached silver-grey trunks and branches (procedural: a
//     flattened, tapering, slightly bent tube with split grain, bark remnants near the butt, a splintered
//     root flare or a snapped end, one or two broken branch stubs), lying ALONG the shore as the swash
//     left them and bedded: the sand shape heaps a drift against the seaward side (terrain-height `logs`)
//     and the foreground decal gives each a contact line and a sand shadow in its lee. Dried palm fronds lie
//     with the wood (planned here, built by vegetation.js with the frond material). ≈ 45 objects in view
//     (mostly low seagrass mats), none in UI zone C (screen x 0.16–0.66, y 0.86–0.97), on rock, at the camp
//     or against the sketchbook
//     rock.
//   • the rocks belong to the geology module (boulder group, sketchbook rock, fallen blocks): the terrain
//     drifts sand against their feet, damps the sand around them and the decal trails sand shadows behind
//     them. Stand-alone stones (with pebbles at their feet) are made here only when there is no geology.
// Everything lying on the sand takes its ambient light from the sand's sky visibility and warm bounce
// (terrain-material ambientChunk, aSky = skyAt(x, z) per vertex), so wood, wrack and sand sit in one light.
//
//   planRocks(env, rocky)  → [] with geology, else [{ x, z, r, top, yaw, model, scale:[sx,sy,sz], sink }]
//   planDrifts(shape)      → [{ x, z, arc, s, len, strength, items, mats, husk, fronds: [{ x, z, yaw, len }] }]
//   planWood(drifts)       → [{ kind, x, z, theta, ax, az, bx, bz, r, r0, r1, h, sink, roots, stubs, bend }]
//                            (r = mean half thickness, h = height above the sand: for the shape and the decal)
//   buildDressing({ env, shape, rocks, drifts, wood, quality, rockAt, skyAt }) →
//                            Promise<{ group, stats, items: [{ x, z, r, h } | { ax, az, bx, bz, r, h }], dispose }>
//   bakeForeground({ items, rockAt, wind, rocky, trails, heightAt }) → Promise<{ texture, box, addContacts(items) }>
//                            the foreground decal (see there) with the footprint walks baked in; addContacts
//                            darkens the sand under things built later (vegetation's runners) without re-baking
//
// Draw calls: small debris + seagrass (1, vertex colour, LAYERS.NO_REFLECT, no shadow), driftwood (1, casts),
// stand-alone stones (1, triplanar limestone; fallback only).
import * as THREE from 'three';
import { VIEW, WATERLINE, CAMPFIRE, STORY } from '../layout.js';
import { LAYERS } from '../env.js';
import { mulberry32 } from '../lib/util.js';
import { createNoise } from '../lib/noise.js';
import { loadGLTF, loadTextureSet, texRes } from '../lib/assets.js';
import { AMBIENT_PARS, ambientChunk, ambientUniforms, getNoiseTexture } from './terrain-material.js';

const UP = new THREE.Vector3(0, 1, 0);
const sq = (v) => v * v;
const ZONE_C = [0.16, 0.86, 0.66, 0.97];        // ART_BIBLE §9: foreground sand kept calm for the UI
// the camp and the sketchbook rock keep their sand clear of debris: [x, z, radius]
const KEEP = [[CAMPFIRE.at[0], CAMPFIRE.at[2], 1.9], [STORY.sketchbook.at[0], STORY.sketchbook.at[2], 1.3]];
const kept = (x, z, pad = 0) => KEEP.some(([kx, kz, r]) => Math.hypot(x - kx, z - kz) < r + pad);

// ------------------------------------------------------------------ the locked view (screen tests)
const viewCam = (() => {
  const c = new THREE.PerspectiveCamera(VIEW.fov, VIEW.refAspect, 0.1, 3000);
  c.position.set(...VIEW.position);
  c.lookAt(...VIEW.target);
  c.updateMatrixWorld(true);
  return c;
})();
const tmpV = new THREE.Vector3();
function toScreen(x, y, z) {
  tmpV.set(x, y, z).project(viewCam);
  return [0.5 + 0.5 * tmpV.x, 0.5 - 0.5 * tmpV.y, tmpV.z];
}
const inZoneC = (x, y, z, pad = 0) => {
  const [sx, sy, sz] = toScreen(x, y, z);
  return sz < 1 && sx > ZONE_C[0] - pad && sx < ZONE_C[2] + pad && sy > ZONE_C[1] - pad && sy < ZONE_C[3] + pad;
};

// ------------------------------------------------------------------ waterline frame: (arc, s) → (x, z)
const WL = (() => {
  const segs = [];
  let acc = 0;
  for (let i = 0; i < WATERLINE.length - 1; i++) {
    const [ax, az] = WATERLINE[i], [bx, bz] = WATERLINE[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s0: acc });
    acc += len;
  }
  return segs;
})();
function shorePoint(arc, s) {
  let g = WL[WL.length - 1];
  for (const seg of WL) if (arc <= seg.s0 + seg.len) { g = seg; break; }
  const t = Math.max(0, Math.min(g.len, arc - g.s0));
  // sand side = left of the walking direction
  return [g.ax + g.dx * t - g.dz * s, g.az + g.dz * t + g.dx * s];
}
// Direction of the shore (walking out to sea) at an arc length, as an angle in the xz plane.
function shoreYaw(arc) {
  const [ax, az] = shorePoint(arc - 1.5, 0), [bx, bz] = shorePoint(arc + 1.5, 0);
  return Math.atan2(bz - az, bx - ax);
}

// ------------------------------------------------------------------ plans
// Rocks: model = 'boulder' (boulder_01, rounded) or 'lump' (coast_rocks_05, flat-topped lump).
const ROCKS = [
  { x: -8.2, z: 10.4, r: 1.15, top: 1.05, yaw: 0.7, model: 'lump', scale: [0.62, 1.15, 0.6], sink: 0.32 },   // the big foreground stone
  { x: -10.5, z: 8.1, r: 0.62, top: 0.62, yaw: 2.1, model: 'boulder', scale: [0.75, 0.8, 0.7], sink: 0.2 },
  { x: -6.9, z: 12.2, r: 0.32, top: 0.3, yaw: 4.0, model: 'boulder', scale: [0.36, 0.34, 0.33], sink: 0.08 },
  { x: 15.6, z: -2.2, r: 0.85, top: 0.7, yaw: 1.1, model: 'lump', scale: [0.42, 0.75, 0.42], sink: 0.2 },    // where the beach meets the right shoulder
  { x: 17.6, z: -4.6, r: 0.45, top: 0.45, yaw: 5.2, model: 'boulder', scale: [0.5, 0.52, 0.48], sink: 0.12 },
];

// The geology module owns every rock (boulder group, sketchbook rock, fallen blocks); these stand-alone
// stones exist only when it is absent, so the beach is never bare in isolation.
export function planRocks(env, rocky) {
  return rocky ? [] : ROCKS.map((r) => ({ ...r }));
}

// Three drifts on the wrack line, given along the shore (arc = metres along WATERLINE, s = metres up the
// beach). On screen (16:9): the middle drift runs x 0.49–0.71 at y 0.80–0.86 (its left end at the top edge
// of zone C keeps only the painted seagrass), the hero drift x 0.86–0.93 at y 0.72–0.77 seaward of the camp,
// the far one x 0.89–0.93 at y 0.66–0.70 under the right shoulder. Strength drives the painted wrack too.
// mats = dried-seagrass mats; husk = one coconut husk in the drift.
const DRIFTS = [
  { arc: 69.4, s: 4.9, len: 3.4, strength: 0.8, items: 7, mats: 3, husk: true, fronds: [] },
  { arc: 76.8, s: 5.5, len: 4.4, strength: 0.95, items: 8, mats: 4, husk: true, fronds: [{ at: 0.36, ds: 0.6, len: 2.8, turn: 0.4 }] },
  { arc: 86.5, s: 4.9, len: 5.0, strength: 0.65, items: 5, mats: 2, husk: false, fronds: [{ at: -0.28, ds: 0.3, len: 2.6, turn: -0.3 }] },
];
export function planDrifts(shape) {
  return DRIFTS.map((d) => {
    const [x, z] = shorePoint(d.arc, d.s);
    const q = shape.shore(x, z, { s: 0, a: 0 });
    const fronds = d.fronds.map((f) => {
      const [fx, fz] = shorePoint(d.arc + d.len * f.at, d.s + f.ds);
      return { x: fx, z: fz, yaw: shoreYaw(d.arc + d.len * f.at) + f.turn, len: f.len };
    });
    return { x, z, arc: q.a, s: q.s, len: d.len, strength: d.strength, items: d.items, mats: d.mats, husk: d.husk, fronds };
  });
}

// Driftwood: [drift, kind, along (fraction of the drift), ds (m up the beach), turn (rad off the shore
// direction), length m, butt radius m, tip radius m, root flare, branch stubs, bend (lateral, fraction of L)].
// A sun-bleached trunk in the hero drift (its splintered root flare toward the camp), a branch in the
// middle drift, a stick far along the curve. Each is turned off the shore line (as an oblique swash leaves
// wood) so that it lies across the line of sight (55–70° to it): never seen end-on.
const WOOD = [
  [1, 'trunk', -0.05, 0.1, 0.95, 2.9, 0.17, 0.07, true, 2, 0.05],
  [0, 'branch', 0.12, 0.2, 0.32, 2.2, 0.08, 0.025, false, 2, 0.06],
  [2, 'branch', 0.15, 0.25, -1.05, 1.6, 0.055, 0.02, false, 1, 0.05],
];
export function planWood(drifts) {
  const out = [];
  for (const [di, kind, along, ds, turn, len, r0, r1, roots, stubs, bend] of WOOD) {
    const d = drifts[di];
    if (!d) continue;
    const arc = d.arc + d.len * along;
    const [x, z] = shorePoint(arc, d.s + ds);
    const theta = shoreYaw(arc) + turn;                         // direction of the piece's long axis
    const half = len * 0.5;
    const cx = Math.cos(theta), cz = Math.sin(theta);
    const sink = kind === 'trunk' ? 0.32 : 0.28;                 // share of the thickness under the sand
    const r = (r0 + r1) * 0.5;
    out.push({
      kind, x, z, theta, r0, r1, r, roots, stubs, bend, sink, len,
      h: 2 * r * (1 - sink),
      ax: x - cx * half, az: z - cz * half, bx: x + cx * half, bz: z + cz * half,
    });
  }
  return out;
}

// ------------------------------------------------------------------ the painted wrack line (CPU mirror)
// terrain-material FRAG_ALBEDO: the line's centre (s up the beach) at a point, from the drifts and the
// shared noise texture (bilinear, repeat), so 3D mats can lie on the painted ribbon and leave its gaps.
function noiseSampler() {
  const tex = getNoiseTexture(), { data, width: N } = tex.image;
  return (u, v, ch) => {
    const x = u * N - 0.5, y = v * N - 0.5;
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const at = (a, b) => data[((((b % N) + N) % N) * N + (((a % N) + N) % N)) * 4 + ch] / 255;
    const a0 = at(i, j) + (at(i + 1, j) - at(i, j)) * fx, a1 = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return a0 + (a1 - a0) * fy;
  };
}
const smoothJS = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function wrackLine(drifts) {
  const nz = noiseSampler();
  return (x, z, arc) => {
    let drift = 0, dS = 0, dW = 0;
    for (const d of drifts) {
      const half = d.len * 0.5, k = 1 - smoothJS(half * 0.45, half * 1.1, Math.abs(arc - d.arc));
      drift += d.strength * k; dS += d.s * k; dW += k;
    }
    const lineS = 5.1 + (dS / Math.max(dW, 1e-3) - 5.1) * Math.min(1, dW);
    const mR = nz(x * 0.105 + 0.37, z * 0.105 + 0.37, 0), mG = nz(x * 0.105 + 0.37, z * 0.105 + 0.37, 1);
    const sR = nz(x * 0.46 + 0.11, z * 0.46 + 0.11, 0);
    return {
      centre: lineS + 0.9 * (mR - 0.5) + 0.35 * Math.sin(arc * 0.23 + 1.3),
      gaps: smoothJS(0.43, 0.5, sR * 0.75 + mG * 0.25 + drift * 0.15),     // 1 where the line has matter
      inDrift: drifts.some((d) => Math.abs(arc - d.arc) < d.len * 0.55),
    };
  };
}

// ------------------------------------------------------------------ small procedural pieces (unit size)
function proto(pos, col, idx, rough) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.rough = rough;
  return g;
}

// lat/long ellipsoid with a deformation callback (x, y, z, u, v) → [x, y, z, shade]
function blob(W, Hs, fn) {
  const pos = [], col = [], idx = [];
  for (let j = 0; j <= Hs; j++) {
    const v = j / Hs, phi = v * Math.PI;
    for (let i = 0; i <= W; i++) {
      const u = i / W, th = u * Math.PI * 2;
      const r = fn(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th), u, v);
      pos.push(r[0], r[1], r[2]);
      col.push(r[3], r[3], r[3]);
    }
  }
  for (let j = 0; j < Hs; j++) for (let i = 0; i < W; i++) {
    const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);     // outward-facing
  }
  return { pos, col, idx };
}

function cowrie(rand) {
  const spots = rand() * 10;
  const b = blob(10, 6, (x, y, z, u, v) => {
    const yy = y > 0 ? y * 0.62 : y * 0.22;              // domed back, flat base
    const sp = 0.78 + 0.22 * Math.sin(u * 37 + spots) * Math.sin(v * 23);
    return [x * 0.5, yy * 0.5 + 0.11, z * 0.8, y > -0.2 ? sp : 0.95];
  });
  return proto(b.pos, b.col, b.idx, 0.3);
}

function coneShell() {
  const AR = 8, LEN = 9, pos = [], col = [], idx = [];
  for (let j = 0; j <= LEN; j++) {
    const t = j / LEN;
    const r = 0.3 * Math.pow(1 - t, 0.85) * (1 + 0.1 * Math.sin(t * 24)) + 0.01;
    for (let i = 0; i <= AR; i++) {
      const a = (i / AR) * Math.PI * 2 + t * 3.5;
      pos.push(t - 0.5, Math.sin(a) * r * 0.85 + 0.24, Math.cos(a) * r);
      const band = 0.7 + 0.3 * Math.sign(Math.sin(t * 19 + a * 0.5));
      col.push(band, band * 0.94, band * 0.86);
    }
  }
  for (let j = 0; j < LEN; j++) for (let i = 0; i < AR; i++) {
    const a = j * (AR + 1) + i, b = a + 1, c = a + AR + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return proto(pos, col, idx, 0.45);
}

function shard(rand) {
  // a broken bivalve: ribbed shallow dome with a jagged edge
  const ANG = 9, RAD = 4, pos = [], col = [], idx = [];
  const cut = 0.45 + 0.4 * rand();
  for (let j = 0; j <= RAD; j++) {
    const t = j / RAD;
    for (let i = 0; i <= ANG; i++) {
      const a = (-1 + 2 * i / ANG) * 0.9 * cut;
      const rib = Math.pow(Math.abs(Math.cos(a * 9)), 3);
      const jag = j === RAD ? 0.8 + 0.25 * rand() : 1;
      pos.push(Math.sin(a) * t * jag, 0.2 * Math.sqrt(Math.max(0, 1 - t * t * 0.9)) * Math.min(1, t * 3) + 0.03 * rib * t, Math.cos(a) * t * jag - 0.45);
      const c = 0.88 - 0.15 * rib * t;
      col.push(c, c * 0.97, c * 0.93);
    }
  }
  for (let j = 0; j < RAD; j++) for (let i = 0; i < ANG; i++) {
    const a = j * (ANG + 1) + i, b = a + 1, c = a + ANG + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return proto(pos, col, idx, 0.6);
}

// White finger-coral rubble: 2–4 knobbly tapered branches from a common stub.
function coralPiece(rand, noise) {
  const pos = [], col = [], idx = [];
  const arms = 3 + Math.floor(rand() * 3);
  for (let k = 0; k < arms; k++) {
    const dir = new THREE.Vector3(rand() - 0.5, 0.15 + 0.3 * rand(), rand() - 0.5).normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const up = new THREE.Vector3().crossVectors(side, dir);
    const L = 0.55 + 0.45 * rand(), R0 = 0.06 + 0.025 * rand();
    const base = pos.length / 3;
    const SEG = 4, RAD = 6;
    for (let j = 0; j <= SEG; j++) {
      const t = j / SEG;
      const r = R0 * (1 - 0.45 * t) * (j === SEG ? 0.55 : 1);
      for (let i = 0; i <= RAD; i++) {
        const a = (i / RAD) * Math.PI * 2;
        const kn = 1 + 0.25 * noise.perlin3(t * 4 + k * 3, Math.cos(a) * 1.5, Math.sin(a) * 1.5);
        const c = new THREE.Vector3().copy(dir).multiplyScalar(L * t)
          .addScaledVector(side, Math.cos(a) * r * kn).addScaledVector(up, Math.sin(a) * r * kn);
        pos.push(c.x, c.y + 0.08, c.z);
        const w = 0.92 - 0.12 * Math.max(0, -Math.sin(a)) - 0.08 * rand();
        col.push(w, w * 0.98, w * 0.94);
      }
    }
    for (let j = 0; j < SEG; j++) for (let i = 0; i < RAD; i++) {
      const a = base + j * (RAD + 1) + i, b = a + 1, c = a + RAD + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return proto(pos, col, idx, 0.92);
}

function pebble(noise, seed) {
  const b = blob(8, 5, (x, y, z) => {
    const n = 1 + 0.18 * noise.perlin3(x * 1.7 + seed, y * 1.7, z * 1.7);
    const yy = y * 0.55;
    return [x * n, (yy < -0.15 ? -0.15 + (yy + 0.15) * 0.3 : yy) * n + 0.15, z * n * 0.85, 0.85 + 0.15 * noise.perlin3(x * 3 + seed, y * 3, z * 3)];
  });
  return proto(b.pos, b.col, b.idx, 0.75);
}

// Weathered coconut husk: a fibrous, slightly three-sided ovoid split open on top.
function husk(noise) {
  const b = blob(12, 8, (x, y, z, u, v) => {
    const tri = 1 + 0.08 * Math.cos(u * Math.PI * 6);
    const fib = 1 + 0.035 * noise.perlin3(u * 40, v * 6, 1.3);
    const open = y > 0.55 ? 0.82 : 1;
    const r = tri * fib * open;
    const shade = 0.75 + 0.25 * noise.perlin3(u * 30, v * 12, 7.7);
    return [x * r * 0.62, y * 0.5 * (y > 0.6 ? 0.7 : 1) + 0.42, z * r * 0.85, shade];
  });
  return proto(b.pos, b.col, b.idx, 0.95);
}

// Sea-almond leaf lying on the sand: obovate blade, slightly cupped and curled, midrib + veins.
function leaf(rand) {
  const pos = [], col = [], idx = [];
  const ROWS = 7, COLS = 4;
  const curl = 0.15 + 0.25 * rand(), cup = 0.08 + 0.1 * rand();
  for (let j = 0; j <= ROWS; j++) {
    const t = j / ROWS;
    const w = 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.7) * (0.55 + 0.45 * t) + 0.01;
    for (let i = 0; i <= COLS; i++) {
      const u = i / COLS * 2 - 1;
      const x = u * w, z = t - 0.5;
      const y = cup * u * u + curl * Math.pow(Math.abs(t - 0.5) * 2, 2) * 0.5 + 0.01;
      pos.push(x, y, z);
      const vein = 1 - 0.12 * Math.exp(-u * u * 40) - 0.05 * (0.5 + 0.5 * Math.cos(t * 30 + Math.abs(u) * 10));
      col.push(vein, vein, vein);
    }
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
    idx.push(a, b, c, b, d, c);     // both faces (thin, no culling issues)
  }
  return proto(pos, col, idx, 0.7);
}


// ------------------------------------------------------------------ driftwood (procedural)
// A piece of driftwood lying on the beach, built in world space: a weathered, slightly bent, flattened,
// tapering tube with low knots and swellings and two or three open splits running along the grain; a
// splintered root flare (broken root stubs splayed into the sand) or a snapped, jagged end; 0–2 broken
// branch stubs. It is rigid: a straight axis from end to end resting at `sink` of its thickness in the sand
// (the sand shape heaps against it). Attributes: aWood = (metres around, metres along) for the grain shader,
// aGround = metres above the local sand, aBark = where bark still clings (0..1), aSky = the sand's sky
// visibility; colour = a per-piece tint.
function woodGeometry(w, heightAt, skyAt, rand, noise) {
  const pos = [], wuv = [], bark = [], col = [], idx = [];
  const tint = 0.9 + 0.2 * rand();
  const tcol = [tint, tint * (0.98 + 0.03 * rand()), tint * (0.95 + 0.04 * rand())];
  const seed = rand() * 40;
  const L = Math.hypot(w.bx - w.ax, w.bz - w.az);
  const T = new THREE.Vector3(w.bx - w.ax, 0, w.bz - w.az).normalize();
  const S = new THREE.Vector3(-T.z, 0, T.x);
  // rest the axis on the sand: a straight line between the two ends, each sunk `sink` of its thickness
  const ya = heightAt(w.ax, w.az) + w.r0 * (1 - 2 * w.sink) * (w.roots ? 1.1 : 1);
  const yb = heightAt(w.bx, w.bz) + w.r1 * (1 - 2 * w.sink);
  // a gentle bow plus a couple of soft kinks: wood grows crooked
  const axis = (t) => new THREE.Vector3(w.ax + T.x * L * t, ya + (yb - ya) * t, w.az + T.z * L * t)
    .addScaledVector(S, L * (w.bend * Math.sin(Math.PI * t) + 0.07 * noise.perlin3(t * 2.4 + seed, 1.7, 0.3) * Math.sin(Math.PI * t)));
  const splits = Array.from({ length: 2 + Math.floor(rand() * 2) }, () => ({ th: rand() * 6.283, tw: (rand() - 0.5) * 2.5, w: 0.06 + 0.06 * rand() }));
  const flat = 0.78 + 0.12 * rand();

  // one tube (the stem or a stub): rings along a centreline with a local frame
  function tube(centre, radius, n, rad, frameT, { v0 = 0, barkAt = () => 0, jagEnd = false, jagStart = false, capStart = false, splitsOn = true } = {}) {
    const first = pos.length / 3;
    let vAlong = v0, prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const c = centre(t);
      if (prev) vAlong += c.distanceTo(prev);
      prev = c;
      const Tt = frameT(t);
      const St = new THREE.Vector3().crossVectors(Tt, UP);
      if (St.lengthSq() < 1e-6) St.set(1, 0, 0);
      St.normalize();
      const Ut = new THREE.Vector3().crossVectors(St, Tt).normalize();
      const r = radius(t);
      const jag = (jagEnd && i === n) || (jagStart && i === 0);
      for (let k = 0; k <= rad; k++) {
        const th = (k / rad) * Math.PI * 2 - Math.PI / 2;            // the seam runs along the buried underside
        let rr = r * (1 + 0.05 * noise.perlin3(vAlong * 2.2 + seed, Math.cos(th), Math.sin(th)));
        if (splitsOn) for (const sp of splits) {
          const d = Math.atan2(Math.sin(th - sp.th - sp.tw * t), Math.cos(th - sp.th - sp.tw * t));
          rr *= 1 - 0.09 * Math.exp(-sq(d / sp.w));                  // an open split along the grain
        }
        const cs = Math.cos(th), sn = Math.sin(th);
        const p = c.clone().addScaledVector(St, cs * rr).addScaledVector(Ut, sn * rr * flat);
        if (jag) p.addScaledVector(Tt, (i === 0 ? -1 : 1) * (rand() - 0.3) * r * 1.4);   // splintered, snapped end
        pos.push(p.x, p.y, p.z);
        wuv.push((k / rad) * 2 * Math.PI * r, vAlong);
        bark.push(barkAt(t, th));
        col.push(...tcol);
      }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < rad; k++) {
      const a = first + i * (rad + 1) + k;
      idx.push(a, a + rad + 1, a + 1, a + 1, a + rad + 1, a + rad + 2);
    }
    // caps: a fan at the end (and at the start for stubs that stick out of the sand)
    const cap = (ring, centreP, along, atStart) => {
      const c0 = pos.length / 3;
      pos.push(centreP.x, centreP.y, centreP.z); wuv.push(0, along); bark.push(0); col.push(tcol[0] * 1.08, tcol[1] * 1.04, tcol[2]);
      for (let k = 0; k < rad; k++) {
        const a = first + ring * (rad + 1) + k;
        if (atStart) idx.push(c0, a, a + 1); else idx.push(c0, a + 1, a);   // facing out of the tube
      }
    };
    const end = centre(1).addScaledVector(frameT(1), jagEnd ? radius(1) * 0.3 : 0);
    cap(n, end, vAlong, false);
    if (capStart) cap(0, centre(0).addScaledVector(frameT(0), jagStart ? -radius(0) * 0.3 : 0), v0, true);
    return vAlong;
  }

  const SEG = Math.max(10, Math.round(L / 0.06)), RAD = w.r0 > 0.08 ? 14 : 9;
  const flare = (t) => (w.roots ? 0.8 * Math.exp(-t * L / 0.25) : 0);
  // taper, the butt's flare, slow swellings and a few knots
  const radius = (t) => (w.r0 + (w.r1 - w.r0) * Math.pow(t, 0.8)) * (1 + flare(t))
    * (1 + 0.05 * Math.sin(t * L * 1.7 + seed) + 0.1 * Math.max(0, noise.perlin3(t * L * 1.4 + seed, 3.3, 0.7)));
  const frame = () => T.clone().setY((yb - ya) / L).normalize();
  // bark hangs on near the butt and on the sheltered underside (the sea and the sun strip the rest)
  const barkAt = (t, th) => Math.max(0, 1 - t * 2.2) * (0.6 + 0.4 * Math.max(0, -Math.sin(th)));
  tube(axis, radius, SEG, RAD, frame, { barkAt: w.kind === 'trunk' ? barkAt : () => 0, jagEnd: true, jagStart: !w.roots, capStart: true });

  // broken root stubs splayed low from the butt (a torn-out root plate seen side-on), bending down into
  // the sand: they break the silhouette, so the piece reads as a tree the sea brought, not a pole
  if (w.roots) {
    const base = axis(0);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 2.6 + (rand() - 0.5) * 0.4;   // fanned sideways and back
      const dir = T.clone().multiplyScalar(-0.6).addScaledVector(S, Math.sin(a)).addScaledVector(UP, 0.08 * rand()).normalize();
      const len = w.r0 * (1.1 + 0.9 * rand());
      const start = base.clone().addScaledVector(T, w.r0 * 0.5).addScaledVector(dir, w.r0 * 0.6);
      const sag = 0.2 + 0.2 * rand();
      const c = (t) => start.clone().addScaledVector(dir, len * t).addScaledVector(UP, -sag * len * t * t);
      tube(c, (t) => w.r0 * (0.55 - 0.3 * t), 3, 6, (t) => dir.clone().addScaledVector(UP, -2 * sag * t).normalize(), { jagEnd: true, barkAt: () => 0.15, splitsOn: false });
    }
  }
  // broken-off branch stubs, lying low over the sand
  for (let i = 0; i < w.stubs; i++) {
    const t0 = 0.3 + 0.45 * (i + rand()) / Math.max(1, w.stubs);
    const side = i % 2 ? 1 : -1;
    const ang = (0.55 + 0.4 * rand()) * side;
    const dir = T.clone().multiplyScalar(Math.cos(ang)).addScaledVector(S, Math.sin(ang)).addScaledVector(UP, 0.2 + 0.25 * rand()).normalize();
    const r0 = radius(t0) * (0.5 + 0.12 * rand());
    const len = r0 * (4 + 4 * rand());
    const start = axis(t0);
    const c = (t) => start.clone().addScaledVector(dir, len * t);
    tube(c, (t) => r0 * (1 - 0.4 * t), 3, 7, () => dir, { jagEnd: true, splitsOn: false });
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aWood', new THREE.Float32BufferAttribute(wuv, 2));
  g.setAttribute('aBark', new THREE.Float32BufferAttribute(bark, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  // height above the sand and the sand's sky visibility, per vertex
  const n = pos.length / 3, gnd = new Float32Array(n), sky = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    gnd[i] = y - heightAt(x, z);
    sky[i] = skyAt(x, z);
  }
  g.setAttribute('aGround', new THREE.BufferAttribute(gnd, 1));
  g.setAttribute('aSky', new THREE.BufferAttribute(sky, 1));
  return g;
}

// Sun-bleached silver-grey driftwood (ART_BIBLE §7 #9C978C): weathered grain in long streaks, open splits
// along it (dark, with sand caught in them), greyer flanks and a paler sun-bleached top, dark bark
// remnants near the butt; bedded: sand-coloured where banked in, a dark damp line just above the sand.
// Ambient from the sand's sky visibility + bounce (ambientChunk).
function driftwoodMaterial(env) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, vertexColors: true });
  const uniforms = { tNoise: { value: getNoiseTexture() }, ...ambientUniforms(env) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aWood;
attribute float aBark, aGround, aSky;
varying vec2 vWood;
varying float vBark, vGround, vSkyV;
varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vWood = aWood; vBark = aBark; vGround = aGround; vSkyV = aSky;
vWN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
${AMBIENT_PARS}
varying vec2 vWood;
varying float vBark, vGround, vSkyV;
varying vec3 vWN;
float gWoodH = 0.0;
float gWoodR = 0.86;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 w = vWood;
  float n1 = texture2D(tNoise, vec2(w.x * 6.0, w.y * 0.32) + 0.17).r;     // long streaks along the grain
  float n2 = texture2D(tNoise, vec2(w.x * 16.0, w.y * 0.9) + 0.61).g;     // finer grain
  float n3 = texture2D(tNoise, vec2(w.x * 1.6, w.y * 0.7) + 0.33).b;      // bark islands
  float split = 1.0 - smoothstep(0.012, 0.06, abs(n1 - 0.5));           // open splits
  float up = normalize(vWN).y;
  vec3 a = vec3(0.33, 0.31, 0.265) * (0.8 + 0.4 * n2);
  a *= mix(0.55, 1.15, smoothstep(-0.5, 0.85, up));                     // bleached top, darker stained flanks
  float bark = smoothstep(0.35, 0.65, vBark * (0.4 + 0.9 * n3));
  a = mix(a, vec3(0.1, 0.078, 0.06) * (0.8 + 0.5 * n2), bark * 0.92);
  a *= 1.0 - 0.62 * split * (1.0 - bark);
  // bedded: sand banked against the lower part, a dark damp line just above it; sand in the splits on top
  float buried = 1.0 - smoothstep(0.012, 0.06, vGround);
  float wetLine = smoothstep(0.02, 0.06, vGround) * (1.0 - smoothstep(0.07, 0.16, vGround));
  a *= 1.0 - 0.3 * wetLine;
  a = mix(a, vec3(0.55, 0.47, 0.35), buried * 0.85);
  a = mix(a, vec3(0.6, 0.53, 0.4), smoothstep(0.55, 0.95, up) * (0.12 + 0.5 * split) * (1.0 - bark));
  diffuseColor.rgb *= a;
  gWoodH = -0.004 * split + 0.0015 * (n2 - 0.5) + 0.002 * bark;
  gWoodR = mix(0.86, 0.93, bark) - 0.2 * wetLine;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gWoodR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // bump from the split / grain height (screen-space derivatives)
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec2 dH = vec2(dFdx(gWoodH), dFdy(gWoodH));
  vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
  normal = normalize(abs(det) * normal - grad);
}`)
      .replace('#include <aomap_fragment>', ambientChunk('vSkyV'));
  };
  m.customProgramCacheKey = () => 'cove-driftwood-v2';
  return m;
}

// A mat of dried seagrass the tide left (Thalassia / Syringodium blades): 30–70 flat blades, 0.6–1 cm wide
// and 8–30 cm long, roughly aligned with the shore, overlapping and matted, darkest at the bottom of the mat,
// grey-brown on top, a few straw-pale ones; the ends of some blades run under the sand. `thick` > 1 makes
// a denser mat of broader blades (loose mats seen at 8–15 m, where single 1 cm blades are sub-pixel).
function addSeagrassMat(acc, x, z, theta, len, wid, heightAt, rand, thick = 1) {
  const n = Math.round((40 + 80 * Math.min(1, len * wid * 3)) * thick);
  const ca = Math.cos(theta), sa = Math.sin(theta);
  for (let i = 0; i < n; i++) {
    const u = (rand() + rand() + rand() - 1.5) / 1.5 * len * 0.5, v = (rand() + rand() - 1) * wid * 0.5;
    const px0 = x + ca * u - sa * v, pz0 = z + sa * u + ca * v;
    const a0 = theta + (rand() + rand() - 1) * 0.45;
    const L = 0.1 + 0.25 * rand(), w = (0.004 + 0.002 * rand()) * thick;
    const layer = Math.floor(rand() * 4);
    const g = 0.75 + 0.5 * rand();
    const straw = rand() < 0.08;
    const c = straw ? [0.3 * g, 0.26 * g, 0.17 * g] : layer === 0 ? [0.06 * g, 0.048 * g, 0.032 * g] : [0.13 * g, 0.11 * g, 0.075 * g];
    const sinkA = rand() < 0.3 ? -0.006 : 0, sinkB = rand() < 0.3 ? -0.006 : 0;
    const SEG = 3, first = acc.pos.length / 3;
    let a = a0, px = px0 - Math.cos(a0) * L / 2, pz = pz0 - Math.sin(a0) * L / 2;
    const curl = (rand() - 0.5) * 0.6;
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const sx = -Math.sin(a), sz = Math.cos(a);
      const y = heightAt(px, pz) + 0.0015 + layer * 0.0018 + (k === 0 ? sinkA : k === SEG ? sinkB : 0);
      vtx(acc, px - sx * w, y, pz - sz * w, [0, 1, 0], c, 0.9);
      vtx(acc, px + sx * w, y, pz + sz * w, [0, 1, 0], c, 0.9);
      a += curl / SEG;
      px += Math.cos(a) * L / SEG; pz += Math.sin(a) * L / SEG;
      if (t >= 1) break;
    }
    for (let k = 0; k < SEG; k++) {
      const q = first + k * 2;
      acc.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);           // facing up
    }
  }
}

// ------------------------------------------------------------------ merge helpers
function makeAcc() { return { pos: [], nrm: [], col: [], rough: [], idx: [] }; }
const nm3 = new THREE.Matrix3(), tv = new THREE.Vector3();
function append(acc, geo, matrix, color, rough) {
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), c = geo.getAttribute('color');
  nm3.getNormalMatrix(matrix);
  const base = acc.pos.length / 3;
  const r = rough ?? geo.userData.rough ?? 0.8;
  for (let i = 0; i < p.count; i++) {
    tv.fromBufferAttribute(p, i).applyMatrix4(matrix);
    acc.pos.push(tv.x, tv.y, tv.z);
    tv.fromBufferAttribute(n, i).applyMatrix3(nm3).normalize();
    acc.nrm.push(tv.x, tv.y, tv.z);
    const k = c ? c.getX(i) : 1;
    acc.col.push(color[0] * k, color[1] * k, color[2] * k);
    acc.rough.push(r);
  }
  const ix = geo.getIndex();
  if (ix) for (let i = 0; i < ix.count; i++) acc.idx.push(base + ix.getX(i));
  else for (let i = 0; i < p.count; i++) acc.idx.push(base + i);
}
// skyAt(x, z) → aSky per vertex (the sand's sky visibility where the piece lies)
function accGeometry(acc, { rough = true, skyAt = null } = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(acc.col, 3));
  if (rough) g.setAttribute('aRough', new THREE.Float32BufferAttribute(acc.rough, 1));
  if (skyAt) {
    const n = acc.pos.length / 3, sky = new Float32Array(n);
    for (let i = 0; i < n; i++) sky[i] = skyAt(acc.pos[i * 3], acc.pos[i * 3 + 2]);
    g.setAttribute('aSky', new THREE.BufferAttribute(sky, 1));
  }
  g.setIndex(acc.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(acc.idx, 1) : new THREE.Uint16BufferAttribute(acc.idx, 1));
  g.computeBoundingSphere();
  return g;
}
// Merge indexed geometries with the same attributes (already in world space).
function mergeGeometries(geos) {
  const names = Object.keys(geos[0].attributes);
  let n = 0, ni = 0;
  for (const g of geos) { n += g.getAttribute('position').count; ni += g.index.count; }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const size = geos[0].getAttribute(name).itemSize, arr = new Float32Array(n * size);
    let o = 0;
    for (const g of geos) { const a = g.getAttribute(name); arr.set(a.array, o); o += a.count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  const idx = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let o = 0, oi = 0;
  for (const g of geos) {
    for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.getX(i) + o;
    o += g.getAttribute('position').count;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function firstMesh(gltf, name) {
  let found = null;
  gltf.scene.traverse((o) => { if (!found && o.isMesh && (!name || o.name === name || (o.parent && o.parent.name === name))) found = o; });
  return found;
}

// ------------------------------------------------------------------ materials
// Small debris and seagrass: vertex colour, per-vertex roughness, the sand's ambient (aSky + bounce).
function debrisMaterial(env) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const uniforms = ambientUniforms(env);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough, aSky;\nvarying float vRough, vSkyV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough; vSkyV = aSky;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vRough, vSkyV;\n${AMBIENT_PARS}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      .replace('#include <aomap_fragment>', ambientChunk('vSkyV'));
  };
  m.customProgramCacheKey = () => 'cove-debris-v2';
  return m;
}

// Partially buried limestone: triplanar coral_fort_wall_01 (pitted coralline limestone, 1.36 m) with
// a broad marble_cliff_03 value break-up; sand dusting on the up-facing tops, a damp dark band where
// the stone meets the sand, green-black algae / moss on the shaded lower flanks.
function rockMaterial(env, set, macro) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 });
  const uniforms = {
    tRockA: { value: set.map }, tRockN: { value: set.normalMap },
    tMacro: { value: macro ? macro.map : set.map },
    uRockTint: { value: new THREE.Vector3(0.36 / 0.32, 0.29 / 0.3168, 0.21 / 0.2836) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGround;\nvarying vec3 vWP;\nvarying vec3 vWN;\nvarying float vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);\nvGround = aGround;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tRockA, tRockN, tMacro;
uniform vec3 uRockTint;
varying vec3 vWP;
varying vec3 vWN;
varying float vGround;
vec3 gRockN = vec3(0.0, 1.0, 0.0);
float gRockR = 0.86;`)
      .replace('#include <map_fragment>', `
{
  vec3 n = normalize(vWN);
  vec3 bw = pow(abs(n), vec3(4.0)); bw /= dot(bw, vec3(1.0));
  const float S = 1.0 / 1.36;
  vec2 uX = vWP.zy * S, uY = vWP.xz * S + 0.37, uZ = vWP.xy * S + 0.71;
  vec3 a = texture2D(tRockA, uX).rgb * bw.x + texture2D(tRockA, uY).rgb * bw.y + texture2D(tRockA, uZ).rgb * bw.z;
  float mac = dot(texture2D(tMacro, vWP.xz * 0.07 + vWP.y * 0.05).rgb, vec3(0.333));
  a *= uRockTint * (0.8 + 0.45 * mac);
  // whiteout-blended triplanar normal
  vec3 tX = texture2D(tRockN, uX).xyz * 2.0 - 1.0, tY = texture2D(tRockN, uY).xyz * 2.0 - 1.0, tZ = texture2D(tRockN, uZ).xyz * 2.0 - 1.0;
  vec3 nX = vec3(tX.xy + n.zy, abs(tX.z) * n.x), nY = vec3(tY.xy + n.xz, abs(tY.z) * n.y), nZ = vec3(tZ.xy + n.xy, abs(tZ.z) * n.z);
  vec3 nw = normalize(nX.zyx * bw.x + nY.xzy * bw.y + nZ.xyz * bw.z);
  float hAbove = vGround;                 // metres above the sand at this vertex
  float base = 1.0 - smoothstep(0.03, 0.35, hAbove);
  float shadeSide = (1.0 - smoothstep(-0.6, 0.2, n.y)) * (1.0 - smoothstep(0.2, 0.9, hAbove));
  // damp, darker foot; algae / moss on the low shaded flanks
  a *= mix(1.0, 0.55, base);
  a = mix(a, vec3(0.05, 0.065, 0.035), shadeSide * 0.55);
  // wind-blown sand caught on the up-facing tops and in pits
  float dust = smoothstep(0.55, 0.9, n.y) * smoothstep(0.35, 0.6, dot(a, vec3(0.3)) * 0.2 + texture2D(tMacro, vWP.xz * 0.9).g);
  a = mix(a, vec3(0.6, 0.52, 0.37), dust * 0.5);
  diffuseColor.rgb *= a;
  gRockN = normalize(mix(nw, n, 0.25));
  gRockR = mix(0.88, 0.62, base) - 0.06 * dust;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRockR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gRockN, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'cove-dressing-rock';
  return m;
}


// ------------------------------------------------------------------ build
export async function buildDressing({ env, shape, rocks, drifts, wood = [], quality, rockAt, skyAt = () => 1 }) {
  const group = new THREE.Group();
  group.name = 'beach-dressing';
  const stats = { triangles: 0, drawCalls: 0, rocks: 0, debris: 0, mats: 0, looseMats: 0, pebbles: 0, wood: 0 };
  const disposables = [];
  const add = (mesh, cast) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
    stats.drawCalls++;
    stats.triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute('position').count) / 3;
    disposables.push(mesh.geometry, mesh.material);
  };
  const rand = mulberry32(3131);
  const noise = createNoise(733);
  const heightAt = (x, z) => shape.height(x, z);
  const nrm = [0, 1, 0];
  const groundQuat = (x, z, out) => { shape.normal(x, z, nrm); return out.setFromUnitVectors(UP, tv.set(nrm[0], nrm[1], nrm[2])); };
  const res = texRes(quality);

  const [boulderG, lumpG, rockSet, macroSet] = await Promise.all([
    rocks.length ? loadGLTF('assets/models/boulder_01_lod1.glb').catch(() => null) : null,
    rocks.length ? loadGLTF('assets/models/coast_rocks_05_lod1.glb').catch(() => null) : null,
    rocks.length ? loadTextureSet('coral_fort_wall_01', res).catch(() => null) : null,
    rocks.length ? loadTextureSet('marble_cliff_03', '1k').catch(() => null) : null,
  ]);

  // ---------------------------------------------------------------- rocks (no geology only)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  const rockAcc = makeAcc();
  const groundAttr = [];
  for (const r of rocks) {
    const src = r.model === 'lump' ? lumpG : boulderG;
    const mesh = src && firstMesh(src);
    if (!mesh) continue;
    const geo = mesh.geometry;
    const box = new THREE.Box3().setFromBufferAttribute(geo.getAttribute('position'));
    const h0 = heightAt(r.x, r.z);
    qy.setFromAxisAngle(UP, r.yaw);
    sc.set(...r.scale);
    // sit the stone so that `sink` of its height is under the sand
    const hgt = (box.max.y - box.min.y) * r.scale[1];
    p3.set(r.x, h0 - box.min.y * r.scale[1] - hgt * r.sink, r.z);
    m4.compose(p3, qy, sc);
    const before = rockAcc.pos.length / 3;
    append(rockAcc, geo, m4, [1, 1, 1], 0.86);
    // per-vertex height above the local sand (damp foot, algae, sand dusting)
    for (let i = before; i < rockAcc.pos.length / 3; i++) {
      const x = rockAcc.pos[i * 3], y = rockAcc.pos[i * 3 + 1], z = rockAcc.pos[i * 3 + 2];
      groundAttr.push(y - heightAt(x, z));
    }
    r.top = p3.y + box.max.y * r.scale[1] - h0;
    stats.rocks++;
  }
  if (stats.rocks && rockSet) {
    const g = accGeometry(rockAcc, { rough: false });
    g.setAttribute('aGround', new THREE.Float32BufferAttribute(groundAttr, 1));
    const mesh = new THREE.Mesh(g, rockMaterial(env, rockSet, macroSet));
    mesh.name = 'beach-rocks';
    add(mesh, true);
  }

  // ---------------------------------------------------------------- small debris
  // `items` lists everything lying on the sand for the foreground decal: discs { x, z, r, h } and
  // capsules { ax, az, bx, bz, r, h } (r = half width, h = height above the sand, metres).
  const items = [];
  const P = {
    cowrie: [0, 1].map(() => cowrie(rand)), cone: [coneShell()], shard: [0, 1, 2].map(() => shard(rand)),
    coral: [0, 1, 2].map(() => coralPiece(rand, noise)), pebble: [0, 1, 2, 3].map((k) => pebble(noise, k * 7.1)),
    husk: [husk(noise)], leaf: [0, 1, 2].map(() => leaf(rand)),
  };
  const acc = makeAcc();
  const place = (kind, x, z, size, color, { yaw = rand() * 6.283, sink = 0.15, tilt = 0, r = size * 0.6, h = size * 0.35 } = {}) => {
    const hh = heightAt(x, z);
    groundQuat(x, z, q);
    qy.setFromAxisAngle(UP, yaw);
    q.multiply(qy);
    if (tilt) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt));
    m4.compose(p3.set(x, hh - size * sink, z), q, sc.set(size, size, size));
    const list = P[kind];
    append(acc, list[Math.floor(rand() * list.length)], m4, color);
    items.push({ x, z, r, h });
  };
  const free = (x, z, pad = 0) => {
    const h = heightAt(x, z);
    return !inZoneC(x, h, z, 0.01) && !kept(x, z, pad) && rockAt(x, h, z) > 0.15 + pad;
  };

  // pebbles gathered at the feet of the rocks (on the seaward side mostly)
  for (const r of rocks) {
    const n = Math.round(4 + r.r * 6);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const d = r.r * (1.0 + 0.5 * Math.pow(rand(), 1.5));
      const x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d;
      if (inZoneC(x, heightAt(x, z), z)) continue;
      const g = 0.32 + 0.22 * rand(), size = 0.035 + 0.06 * Math.pow(rand(), 2);
      place('pebble', x, z, size, [g * 1.06, g, g * 0.88], { sink: 0.25, r: size, h: size * 0.5 });
      stats.pebbles++;
    }
  }

  // wrack drifts: what the last high water left, matted along the line in two or three lobes
  drifts.forEach((d, di) => {
    // dried seagrass mats first (the rest is caught in and around them)
    const lobes = [];
    for (let i = 0, tries = 0; i < d.mats && tries < d.mats * 8; tries++) {
      const arc = d.arc + d.len * ((i + 0.5) / d.mats - 0.5 + (rand() - 0.5) * 0.25);
      const s = d.s + (rand() - 0.5) * 0.5;
      const [x, z] = shorePoint(arc, s);
      if (!free(x, z, 0.1)) continue;
      const th = shoreYaw(arc) + (rand() - 0.5) * 0.5;
      const len = 0.7 + 0.7 * rand() * d.strength, wid = 0.2 + 0.2 * rand();
      addSeagrassMat(acc, x, z, th, len, wid, heightAt, rand);
      const c = Math.cos(th) * len * 0.5, sn = Math.sin(th) * len * 0.5;
      items.push({ ax: x - c, az: z - sn, bx: x + c, bz: z + sn, r: wid * 0.45, h: 0.01 });
      lobes.push([arc, s]);
      stats.mats++; i++;
    }
    // shells, coral fingers, sea-almond leaves: caught in and just around the mats
    let made = 0;
    for (let tries = 0; tries < d.items * 12 && made < d.items; tries++) {
      const lobe = lobes.length ? lobes[Math.floor(rand() * lobes.length)] : [d.arc, d.s];
      const arc = lobe[0] + (rand() + rand() - 1) * 0.7;
      const s = lobe[1] + (rand() - 0.5) * 0.7;
      const [x, z] = shorePoint(arc, s);
      if (!free(x, z)) continue;
      const roll = rand();
      if (roll < 0.3) {
        const pink = rand() < 0.3, c = 0.62 + 0.22 * rand(), size = 0.035 + 0.025 * rand();
        place(rand() < 0.6 ? 'cowrie' : 'cone', x, z, size, pink ? [c, c * 0.78, c * 0.68] : [c, c * 0.9, c * 0.76], { sink: 0.3 });
      } else if (roll < 0.48) {
        const c = 0.7 + 0.2 * rand();
        place('shard', x, z, 0.04 + 0.03 * rand(), [c, c * 0.93, c * 0.85], { sink: 0.2, h: 0.012 });
      } else if (roll < 0.74) {
        const size = 0.06 + 0.07 * rand();
        place('coral', x, z, size, [0.86, 0.84, 0.78], { sink: 0.45, r: size * 0.7, h: size * 0.22 });
      } else {
        // fallen sea-almond leaves: red-brown, ochre and dull green-brown
        const pal = [[0.3, 0.12, 0.05], [0.36, 0.2, 0.08], [0.22, 0.13, 0.07], [0.4, 0.27, 0.12]][Math.floor(rand() * 4)];
        place('leaf', x, z, 0.12 + 0.07 * rand(), pal, { sink: 0.02, r: 0.05, h: 0.006 });
      }
      made++;
    }
    stats.debris += made;
    // a strand of dried sargassum and a bleached twig tangled with the drift
    {
      const arc = d.arc + d.len * (rand() - 0.5) * 0.6;
      const [x, z] = shorePoint(arc, d.s + (rand() - 0.5) * 0.6);
      if (free(x, z, 0.2)) { addSeaweed(acc, x, z, shoreYaw(arc) + (rand() - 0.5) * 1.2, 0.3 + 0.3 * rand(), heightAt, rand); stats.debris++; }
    }
    {
      const arc = d.arc + d.len * (rand() - 0.5) * 0.8;
      const [x, z] = shorePoint(arc, d.s + (rand() - 0.5) * 0.8);
      if (free(x, z, 0.15)) {
        const th = shoreYaw(arc) + (rand() - 0.5) * 1.2, len = 0.25 + 0.3 * rand(), r = 0.007 + 0.006 * rand();
        const it = addTwig(acc, x, z, th, len, r, heightAt, rand);
        items.push({ ...it, r: r * 1.6, h: r * 1.5 });
        stats.debris++;
      }
    }
    // one weathered coconut husk, half buried, split side up
    if (d.husk) {
      for (let tries = 0; tries < 6; tries++) {
        const [x, z] = shorePoint(d.arc + d.len * (rand() - 0.5) * 0.7, d.s + 0.2 + rand() * 0.5);
        if (!free(x, z, 0.1)) continue;
        place('husk', x, z, 0.16 + 0.03 * rand(), [0.3, 0.2, 0.11], { sink: 0.4, tilt: 1.4 + 0.4 * rand(), r: 0.08, h: 0.08 });
        stats.debris++;
        break;
      }
    }
    for (const f of d.fronds) {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
      items.push({ ax: f.x, az: f.z, bx: f.x + c * f.len * 0.8, bz: f.z + s * f.len * 0.8, r: 0.1, h: 0.04 });
    }
  });

  // ---------------------------------------------------------------- driftwood (procedural, bleached, bedded)
  const woodGeos = [];
  for (const w of wood) {
    woodGeos.push(woodGeometry(w, heightAt, skyAt, rand, noise));
    items.push({ ax: w.ax, az: w.az, bx: w.bx, bz: w.bz, r: w.r, h: w.h });
    stats.wood++;
  }
  if (woodGeos.length) {
    const merged = mergeGeometries(woodGeos);
    woodGeos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, driftwoodMaterial(env));
    mesh.name = 'beach-driftwood';
    add(mesh, true);
  }

  // loose mats on the painted line between the drifts, where it crosses the open beach right of the
  // sketchbook rock (screen x 0.55–1, y 0.66–0.9): only where the painted line has matter (its gaps stay
  // empty), 0.5–1.1 m apart, a sea-almond leaf or a shell caught in a few of them. Made after the
  // driftwood, so the wood's random sequence (its shape) is unchanged.
  {
    const line = wrackLine(drifts);
    const q = { s: 0, a: 0 };
    let loose = 0;
    for (let a = 55; a < 100 && loose < 10; a += 0.5 + 0.6 * rand()) {
      // find the point at this arc where the beach coordinate s meets the painted centre
      let best = null;
      for (let s0 = 3.4; s0 < 7.4; s0 += 0.05) {
        const [x, z] = shorePoint(a, s0);
        shape.shore(x, z, q);
        const L = line(x, z, q.a);
        const e = Math.abs(q.s - L.centre);
        if (!best || e < best.e) best = { e, x, z, L };
      }
      if (!best || best.e > 0.08 || best.L.inDrift || best.L.gaps < 0.6) continue;
      const { x, z } = best;
      const [sx, sy, sz] = toScreen(x, heightAt(x, z), z);
      if (sz > 1 || sx < 0.55 || sx > 1.0 || sy < 0.66 || sy > 0.9) continue;
      if (!free(x, z, 0.15) || rand() < 0.25) continue;
      const th = shoreYaw(a) + (rand() - 0.5) * 0.6;
      const len = 0.4 + 0.45 * rand(), wid = 0.12 + 0.14 * rand();
      addSeagrassMat(acc, x, z, th, len, wid, heightAt, rand, 1.6);
      const c = Math.cos(th) * len * 0.5, sn = Math.sin(th) * len * 0.5;
      items.push({ ax: x - c, az: z - sn, bx: x + c, bz: z + sn, r: wid * 0.45, h: 0.01 });
      stats.mats++; loose++;
      if (rand() < 0.35) {
        const ox = x + (rand() - 0.5) * 0.3, oz = z + (rand() - 0.5) * 0.3;
        if (free(ox, oz)) {
          if (rand() < 0.5) {
            const pal = [[0.3, 0.12, 0.05], [0.36, 0.2, 0.08], [0.4, 0.27, 0.12]][Math.floor(rand() * 3)];
            place('leaf', ox, oz, 0.1 + 0.06 * rand(), pal, { sink: 0.02, r: 0.05, h: 0.006 });
          } else {
            const c2 = 0.7 + 0.2 * rand();
            place('shard', ox, oz, 0.035 + 0.025 * rand(), [c2, c2 * 0.93, c2 * 0.85], { sink: 0.2, h: 0.012 });
          }
          stats.debris++;
        }
      }
    }
    stats.looseMats = loose;
  }

  // (v6e review: the half-buried foreground cobbles tried this round read as dark pits in the sand at
  // golden hour and night, so they were dropped)

  if (acc.pos.length) {
    const mesh = new THREE.Mesh(accGeometry(acc, { skyAt }), debrisMaterial(env));
    mesh.name = 'beach-debris';
    mesh.layers.set(LAYERS.NO_REFLECT);          // never seen in the water's reflection / refraction
    add(mesh, false);
  }

  for (const list of Object.values(P)) list.forEach((g) => g.dispose());
  return {
    group, stats, items,
    dispose() { for (const d of disposables) if (d && d.dispose) d.dispose(); },
  };
}

// ------------------------------------------------------------------ procedural debris (per instance)
function vtx(acc, x, y, z, n, c, rough) {
  acc.pos.push(x, y, z); acc.nrm.push(n[0], n[1], n[2]); acc.col.push(c[0], c[1], c[2]); acc.rough.push(rough);
  return acc.pos.length / 3 - 1;
}

// A weathered grey twig lying on the sand: a thin, slightly crooked tube, one end a little buried.
// Returns its capsule { ax, az, bx, bz } for the decal.
function addTwig(acc, x, z, theta, len, r, heightAt, rand) {
  const SEG = 5, RAD = 4;
  const c = 0.3 + 0.1 * rand(), col = [c, c * 0.95, c * 0.86];
  const pts = [];
  let a = theta;
  const x0 = x - Math.cos(theta) * len / 2, z0 = z - Math.sin(theta) * len / 2;
  let px = x0, pz = z0;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    pts.push([px, heightAt(px, pz) + r * (0.1 + 0.6 * t), pz]);
    a += (rand() - 0.5) * 0.3;
    px += Math.cos(a) * len / SEG; pz += Math.sin(a) * len / SEG;
  }
  const first = acc.pos.length / 3;
  for (let i = 0; i <= SEG; i++) {
    const p = pts[i], q = pts[Math.min(SEG, i + 1)], o = pts[Math.max(0, i - 1)];
    const tx = q[0] - o[0], tz = q[2] - o[2], tl = Math.hypot(tx, tz) || 1;
    const sx = -tz / tl, sz = tx / tl;
    const rr = r * (1 - 0.4 * i / SEG);
    for (let k = 0; k <= RAD; k++) {
      const th = (k / RAD) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      vtx(acc, p[0] + sx * cs * rr, p[1] + sn * rr, p[2] + sz * cs * rr, [sx * cs, sn, sz * cs], col, 0.85);
    }
  }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < RAD; k++) {
    const a0 = first + i * (RAD + 1) + k;
    acc.idx.push(a0, a0 + RAD + 1, a0 + 1, a0 + 1, a0 + RAD + 1, a0 + RAD + 2);
  }
  return { ax: pts[0][0], az: pts[0][2], bx: pts[SEG][0], bz: pts[SEG][2] };
}

// A strand of dried sargassum: a flat, dark olive-brown ribbon meandering on the sand with a few short
// side branches and berry-like float bladders (a darker bead now and then).
function addSeaweed(acc, x, z, theta, len, heightAt, rand) {
  const ribbon = (x0, z0, a0, L, w) => {
    const SEG = Math.max(4, Math.round(L / 0.04));
    let a = a0, px = x0, pz = z0;
    const first = acc.pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const sx = -Math.sin(a), sz = Math.cos(a);
      const ww = w * (1 - 0.5 * t);
      const g = 0.8 + 0.4 * rand(), bead = rand() < 0.12 ? 0.6 : 1;
      const col = [0.11 * g * bead, 0.085 * g * bead, 0.04 * g * bead];
      const y = heightAt(px, pz) + 0.004 + 0.006 * rand();
      vtx(acc, px - sx * ww, y, pz - sz * ww, [0, 1, 0], col, 0.75);
      vtx(acc, px + sx * ww, y, pz + sz * ww, [0, 1, 0], col, 0.75);
      a += (rand() - 0.5) * 0.9;
      px += Math.cos(a) * L / SEG; pz += Math.sin(a) * L / SEG;
      if (i > 1 && i < SEG - 2 && rand() < 0.1 && w > 0.006) ribbon(px, pz, a + (rand() < 0.5 ? 1 : -1) * (0.6 + 0.6 * rand()), L * 0.3, w * 0.6);
    }
    for (let i = 0; i < SEG; i++) {
      const k = first + i * 2;
      acc.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3, k, k + 1, k + 2, k + 1, k + 3, k + 2);   // both faces
    }
  };
  ribbon(x - Math.cos(theta) * len / 2, z - Math.sin(theta) * len / 2, theta, len, 0.011);
}

// ------------------------------------------------------------------ foreground decal
// A top-down RGBA8 map (4 cm texels) over the sand the camera sees closely (x −16…22, z −8…16.5),
// baked once from what lies on it — the fixed view makes it exact:
//   R, G  relief normal (−∂h/∂x, +∂h/∂z; 0.5 = flat) of: a sand shadow in the lee of every object (a tapering
//         tongue of wind-blown sand downwind, 3–5× the object's height long), a low drift on its windward
//         side, and, behind the geology's rocks, longer lee tongues;
//         and the footprints of a few walks (trails: discrete, alternating, slumped prints);
//   B     albedo × (B + 0.5): a dark contact line where an object meets the sand (moisture and shadow kept
//         in the gap), slightly paler fresh sand on the lee tongues, a faint cavity shade under the rim of
//         each print (nothing else darkens a print: no drag stain between them);
//   A     where aeolian ripples may form (none against objects, on their tongues, behind rocks or in prints).
// The prints are baked here rather than evaluated per pixel (they cost ≈ 1 ms in the sand shader): the
// swash erases them below the saturated sand (heightAt), and they are shallower under the captions of UI
// zone C.
//   trails = [{ pts: [[x, z], ...], stride m, depth m, from, to (fractions of the length) }]
export const FORE_BOX = { x0: -16, z0: -8, x1: 22, z1: 16.5 };
const PRINT_TOP = 0.255;                        // ≈ the top of the saturated sand (SURF run-up × 1.06)
const PRINT_RELIEF = 1.0;                       // the sand shader multiplies the decal relief by 1–2.3 (sun height)
const PRINT_CAVITY = 0.1;                       // albedo shade on the walls of a print (multiplier 1 − this)

// One bare footprint in dry sand, local metres (u along the walk, v across): the sand slumps, so it is a
// soft, shapeless heel-and-ball hollow (≈ 28 × 12 cm) with a low crumbled rim pushed up behind the heel
// and a little sand kicked out past the toe. Returns the height in units of the print's depth.
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function printShape(u, v) {
  const heel = 1 - smooth(-0.07, 0.07, u);
  const w = 0.066 + (0.052 - 0.066) * heel;                          // narrower heel, broad ball of the foot
  const q = sq(u / 0.15) + sq(v / w);
  const toe = Math.exp(-sq(u - 0.12) / 0.002 - v * v / 0.0025);
  const kick = Math.exp(-sq(u - 0.24) / 0.004 - v * v / 0.004);
  return -(1 - smooth(0.15, 1.45, q)) * (0.75 + 0.25 * (1 - heel)) - 0.15 * toe
    + 0.14 * Math.exp(-sq(q - 1.5) * 2) * (0.6 + 0.7 * heel) + 0.12 * kick;
}
export async function bakeForeground({ items, rockAt, wind = [0.215, 0.977], rocky = false, trails = [], heightAt = null }) {
  const B = FORE_BOX, res = 0.04;
  const W = Math.round((B.x1 - B.x0) / res), H = Math.round((B.z1 - B.z0) / res);
  const hgt = new Float32Array(W * H), alb = new Float32Array(W * H), rip = new Float32Array(W * H).fill(1);
  const wl = Math.hypot(wind[0], wind[1]) || 1;
  const wx = wind[0] / wl, wz = wind[1] / wl;          // downwind
  const px = -wz, pz = wx;                             // across the wind

  // one obstacle footprint disc: centre, radius, height
  const disc = (cx, cz, r, h) => {
    const Lt = 3.5 * h + 1.2 * r;                      // lee tongue length
    const up = r * 1.6 + 0.06, side = r * 1.4 + 0.05;
    const corners = [[-up, -side], [-up, side], [Lt + r, -side], [Lt + r, side]];
    let i0 = W, i1 = 0, j0 = H, j1 = 0;
    for (const [u, v] of corners) {
      const x = cx + wx * u + px * v, z = cz + wz * u + pz * v;
      i0 = Math.min(i0, Math.floor((x - B.x0) / res)); i1 = Math.max(i1, Math.ceil((x - B.x0) / res));
      j0 = Math.min(j0, Math.floor((z - B.z0) / res)); j1 = Math.max(j1, Math.ceil((z - B.z0) / res));
    }
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(W - 1, i1); j1 = Math.min(H - 1, j1);
    for (let j = j0; j <= j1; j++) {
      const z = B.z0 + (j + 0.5) * res;
      for (let i = i0; i <= i1; i++) {
        const x = B.x0 + (i + 0.5) * res;
        const dx = x - cx, dz = z - cz;
        const u = dx * wx + dz * wz, v = dx * px + dz * pz;
        const dist = Math.hypot(u, v), d = dist - r;
        const k = j * W + i;
        // contact line: a dark hairline right at the foot, softer shading a little further out
        if (d > -0.02) alb[k] = Math.min(alb[k], -0.24 * Math.exp(-sq((d + 0.005) / 0.025)) - 0.13 * Math.exp(-sq(Math.max(d, 0) / (0.05 + 0.55 * h))));
        // windward drift: a low ramp of sand against the seaward side
        if (u < 0 && d > -0.01) hgt[k] = Math.max(hgt[k], h * 0.3 * Math.exp(-sq(d / (0.04 + 0.6 * r))) * Math.min(1, -u / (r + 1e-3)));
        // lee tongue: starts at the back of the object, tapers and thins downwind
        const ul = u - Math.sqrt(Math.max(0, r * r - v * v));
        if (ul > 0 && ul < Lt && Math.abs(v) < r) {
          const t = ul / Lt, wv = r * (1 - 0.55 * t);
          const across = Math.max(0, 1 - sq(v / wv));
          const th = h * 0.42 * Math.pow(1 - t, 1.4) * across * Math.min(1, ul / 0.03 + 0.4);
          if (th > hgt[k]) { hgt[k] = th; alb[k] = Math.max(alb[k], 0.035 * across * (1 - t)); }
          rip[k] = Math.min(rip[k], 0.25 + 0.75 * t);
        }
        if (dist < r * 2.6 + 0.1) rip[k] = Math.min(rip[k], Math.max(0, (dist - r) / (r * 1.6 + 0.1)));
      }
    }
  };
  for (const it of items) {
    if (it.ax !== undefined) {
      // capsule → discs along the axis
      const L = Math.hypot(it.bx - it.ax, it.bz - it.az), n = Math.max(1, Math.ceil(L / Math.max(0.02, it.r * 0.7)));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        disc(it.ax + (it.bx - it.ax) * t, it.az + (it.bz - it.az) * t, it.r, it.h);
      }
    } else disc(it.x, it.z, it.r, it.h);
  }
  // the geology's rocks: long lee tongues behind the parts of them that sit on the dry sand
  if (rocky && rockAt) {
    const STEP = 0.2, N = 14;
    let t0 = performance.now();
    for (let j = 0; j < H; j += 1) {
      if (performance.now() - t0 > 30) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }   // keep the loader animating
      const z = B.z0 + (j + 0.5) * res;
      for (let i = 0; i < W; i += 1) {
        const x = B.x0 + (i + 0.5) * res;
        const k = j * W + i;
        const d0 = rockAt(x, 0, z);
        if (d0 > STEP * N || d0 < 0) continue;
        for (let n = 1; n <= N; n++) {
          const ux = x - wx * STEP * n, uz = z - wz * STEP * n;
          if (rockAt(ux, 0, uz) < 0.05) {
            const t = (n * STEP) / (STEP * N);
            hgt[k] = Math.max(hgt[k], 0.07 * Math.pow(1 - t, 1.3) * Math.min(1, d0 / 0.15));
            rip[k] = Math.min(rip[k], 0.2 + 0.8 * t);
            break;
          }
        }
      }
    }
  }
  // footprints: alternating left / right prints every `stride` along each walk (toes turned out a little,
  // each a little different). Their slope is taken analytically at each texel (a 12 cm wide hollow spans
  // only three 4 cm texels: finite differences of a baked height would flatten it) and added unsmoothed.
  const pgx = new Float32Array(W * H), pgz = new Float32Array(W * H);
  for (let t = 0; t < trails.length; t++) {
    const tr = trails[t];
    const seg = [];
    let L = 0;
    for (let i = 0; i + 1 < tr.pts.length; i++) {
      const [ax, az] = tr.pts[i], [bx, bz] = tr.pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      seg.push({ ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, l, a0: L });
      L += l;
    }
    const a0 = L * (tr.from || 0), a1 = L * (tr.to ?? 1);
    for (let kk = 0, ac = a0; ac <= a1; kk++, ac += tr.stride) {
      const g = seg.find((sg) => ac <= sg.a0 + sg.l) || seg[seg.length - 1];
      const lr = kk % 2 === 0 ? 1 : -1;
      const ji = Math.abs((Math.sin(kk * 12.9898 + t * 7.31) * 43758.5453) % 1);
      const off = lr * (0.1 + 0.03 * ji);                          // left / right of the walking line
      const along = ac - g.a0 + 0.02 * ji;
      const cx = g.ax + g.dx * along - g.dz * off, cz = g.az + g.dz * along + g.dx * off;
      const sn = lr * 0.12;                                        // toes turn out a little
      const depth = tr.depth * (0.75 + 0.5 * ji);
      // the swash erases prints below the saturated sand; under the captions they are shallower
      const h0 = heightAt ? heightAt(cx, cz) : 1;
      let keep = Math.max(0, Math.min(1, (h0 - PRINT_TOP) / 0.08));
      if (keep <= 0) continue;
      if (inZoneC(cx, h0, cz, 0.02)) keep *= 0.6;
      const R = 0.34;
      const i0 = Math.max(0, Math.floor((cx - R - B.x0) / res)), i1 = Math.min(W - 1, Math.ceil((cx + R - B.x0) / res));
      const j0 = Math.max(0, Math.floor((cz - R - B.z0) / res)), j1 = Math.min(H - 1, Math.ceil((cz + R - B.z0) / res));
      for (let j = j0; j <= j1; j++) {
        const z = B.z0 + (j + 0.5) * res;
        for (let i = i0; i <= i1; i++) {
          const x = B.x0 + (i + 0.5) * res;
          const ex = x - cx, ez = z - cz;
          const u0 = ex * g.dx + ez * g.dz, v0 = -ex * g.dz + ez * g.dx;
          const uu = u0 + sn * v0, vv = -sn * u0 + v0;
          const f = printShape(uu, vv);
          if (Math.abs(f) < 1e-3) continue;
          const k = j * W + i;
          // d/du, d/dv of the print (1 cm differences) → world d/dx, d/dz (rotation by the walk and toe-out)
          const e = 0.01, fu = (printShape(uu + e, vv) - f) / e, fv = (printShape(uu, vv + e) - f) / e;
          const du0 = fu - sn * fv, dv0 = sn * fu + fv;                // d/du0, d/dv0
          pgx[k] += (du0 * g.dx - dv0 * g.dz) * depth * keep;
          pgz[k] += (du0 * g.dz + dv0 * g.dx) * depth * keep;
          // cavity shade under the rim: the hollow's walls (half depth), not its floor or the sand around it
          const c = Math.max(0, Math.min(1, -f));
          alb[k] -= PRINT_CAVITY * keep * 4 * c * (1 - c) * Math.min(1, depth / 0.025);
          rip[k] = Math.min(rip[k], 1 - Math.min(1, c * 3));
        }
      }
    }
  }

  // pack: relief normal from central differences of the (lightly smoothed) height, plus the prints' slope
  const data = new Uint8Array(W * H * 4);
  const hs = (i, j) => hgt[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  const hsm = (i, j) => (hs(i, j) * 4 + hs(i - 1, j) + hs(i + 1, j) + hs(i, j - 1) + hs(i, j + 1)) / 8;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    const dhx = (hsm(i + 1, j) - hsm(i - 1, j)) / (2 * res) + PRINT_RELIEF * pgx[k];
    const dhz = (hsm(i, j + 1) - hsm(i, j - 1)) / (2 * res) + PRINT_RELIEF * pgz[k];
    data[k * 4] = Math.max(0, Math.min(255, Math.round(128 - dhx * 127)));
    data[k * 4 + 1] = Math.max(0, Math.min(255, Math.round(128 + dhz * 127)));
    data[k * 4 + 2] = Math.max(0, Math.min(255, Math.round(128 + alb[k] * 255)));
    data[k * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, rip[k])));
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.name = 'sandForeground';
  tex.needsUpdate = true;

  // Things laid on the sand after the bake (vegetation's runners): a soft dark contact under them and no
  // ripples there, written straight into the packed map (only their texels; one re-upload per call).
  const addContacts = (list) => {
    // (v11h cove2: an item may carry k / fall: a soft occlusion pool under a grass clump, wider than the hairline)
    const touch = (cx, cz, r, kk = 0.12, fall = 0.035) => {
      const R = r + Math.max(0.06, 2 * fall);
      const i0 = Math.max(0, Math.floor((cx - R - B.x0) / res)), i1 = Math.min(W - 1, Math.ceil((cx + R - B.x0) / res));
      const j0 = Math.max(0, Math.floor((cz - R - B.z0) / res)), j1 = Math.min(H - 1, Math.ceil((cz + R - B.z0) / res));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = B.x0 + (i + 0.5) * res, z = B.z0 + (j + 0.5) * res;
        const d = Math.hypot(x - cx, z - cz) - r;
        const k = (j * W + i) * 4;
        const a = -kk * Math.exp(-sq(Math.max(d, 0) / fall));
        data[k + 2] = Math.min(data[k + 2], Math.max(0, Math.round(128 + a * 255)));
        if (d < 0.08) data[k + 3] = Math.min(data[k + 3], Math.round(255 * Math.max(0, d / 0.08)));
      }
    };
    let any = false;
    for (const it of list) {
      if (it.ax !== undefined) {
        const L = Math.hypot(it.bx - it.ax, it.bz - it.az), n = Math.max(1, Math.ceil(L / Math.max(0.02, it.r)));
        for (let k = 0; k <= n; k++) touch(it.ax + (it.bx - it.ax) * k / n, it.az + (it.bz - it.az) * k / n, it.r, it.k, it.fall);
      } else touch(it.x, it.z, it.r, it.k, it.fall);
      any = true;
    }
    if (any) tex.needsUpdate = true;
  };
  return { texture: tex, box: B, addContacts };
}
