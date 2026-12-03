// The campfire (scenery and light only since v10: it opens nothing): a small beach fire of the kind someone builds for one evening and lets
// burn down. Read from the camera (11.5 m away, 7° above the sand: the ring is ~110 × 14 px at 1600 ×
// 900) it has to say "fire pit" in silhouette and value, so it is built from the cues that survive:
//   • a RING of ten pale coralline cobbles gathered from the beach, rounded and sea-worn (two split by
//     the heat), set close together and pressed 40–50 % into the sand, sooted black on the faces turned
//     to the fire, ash-dusted on top;
//   • a grey ASH BED filling the ring — pale ash, charcoal patches, a low mound;
//   • a SCORCHED sand disc around it (materials.js 'scorch', a multiply decal): soot and charcoal grit
//     trodden into the sand, darkest at the stones, fading out ~0.45 m beyond them with a ragged edge;
//   • six half-burnt STICKS laid radially over the stones, their inner ends burnt down to tapering,
//     alligator-cracked char where they meet in the middle (two still in their furrowed bark), their
//     outer ends bleached driftwood; two charred stubs and lumps of charcoal in the centre;
//   • a driftwood SEAT LOG 1.3 m to the fire's left (as the camera sees it): a straight, weathered trunk
//     with checks, a broken branch stub and remnants of bark, pressed into the sand, a contact shade
//     under it; two barked branches gathered for later lie by its far end.
// By day it is a cold ring of soot and ash; from golden hour the char's cracks smoulder (materials.js
// 'char', heat in aFx.w; level set by props.js) and fire.js adds the smoke wisp and, at night, flames.
//
//   buildCampfire(B, { at }) → { id, slot, center, anchor, proxy, fireAt, lightAt, decal }
//   (stones → B.parts 'stone'; wood, charcoal and ash → 'char' with aFx.y = bark, aFx.z = char,
//   aFx.w = heat; aAo = contact occlusion; `decal` is the scorch Mesh, not in Parts)
//
// Everything sits on the rendered sand through the probe, falling back to env.heightAt. The sticks
// rest by contact: each is the lowest straight line over the sand, ash and ring stones under it that
// touches two supports either side of its middle, so none floats or cuts through a stone; a stone a
// stick was laid across is pressed a little deeper so the stick lies low into the coals.
import * as THREE from 'three';
import { SLOT, rgb, mix3, brokenStone, stone, logGeo, grid } from './kit.js';
import { createNoise } from '../../lib/noise.js';
import { mulberry32, smoothstep } from '../../lib/util.js';

const CORAL = rgb([1.2, 1.1, 0.93]), GREY_STONE = rgb([1.06, 1.03, 0.97]), REDDENED = rgb([1.18, 0.84, 0.66]);
const SOOT = rgb([0.035, 0.032, 0.03]), ASH = rgb([0.3, 0.29, 0.275]), ASH_DARK = rgb([0.1, 0.096, 0.09]);
const CHARCOAL = rgb([0.028, 0.026, 0.025]);
const DRIFTWOOD = rgb([0.36, 0.335, 0.29]), BARK = rgb([0.11, 0.088, 0.07]), END_GRAIN = rgb([0.46, 0.4, 0.31]);
const RING_R = 0.5;           // stone centres (the ring is ~1.2 m across outside, ~0.8 m inside)
const STONES = 10;
const SCORCH = 0.58;          // how dark the scorched sand gets next to the stones (multiply 1 − this)
// the firewood: polar angle of the outer end (rad, x→z), length, butt radius, bark furrows, bow.
// The camera sees the camp along ≈ 2.15 rad (camp → camera), so the sticks at 0.4 and 3.75 lie across
// the view at full length, 4.7 and 5.55 point away (their pale ends show above the far stones).
const STICKS = [
  { an: 0.4, len: 0.68, r: 0.042, furrows: 0, bend: 0.04 },
  { an: 1.3, len: 0.6, r: 0.032, furrows: 7, bend: -0.03 },
  { an: 2.85, len: 0.64, r: 0.034, furrows: 0, bend: 0.03 },
  { an: 3.75, len: 0.7, r: 0.045, furrows: 0, bend: -0.05 },
  { an: 4.7, len: 0.62, r: 0.033, furrows: 8, bend: 0.02 },
  { an: 5.55, len: 0.66, r: 0.03, furrows: 0, bend: 0.04 },
];
const SEAT = { dist: 1.3, len: 1.45, r: 0.105 };

/** Does a ring stone (polar a, R; footprint ≈ 1.25 × size) sit under stick L's centre line? */
function underStick(a, R, size) {
  const x = Math.cos(a) * R, z = Math.sin(a) * R;
  return STICKS.some((L) => {
    const dx = Math.cos(L.an), dz = Math.sin(L.an);
    const t = Math.min(L.len + 0.1, Math.max(0.05, x * dx + z * dz));
    return Math.hypot(x - dx * t, z - dz * t) < size * 1.1 + L.r;
  });
}

export function buildCampfire(B, { at }) {
  const { parts, probe, env } = B;
  const slot = SLOT.campfire;
  const rand = mulberry32(7741);
  const noise = createNoise(4401);
  const cx = at[0], cz = at[2];
  // the rendered sand under (x, z): the probe's terrain triangles, unless something lying on the sand
  // (a shell of the shore's dressing) pokes above it
  const groundAt = (x, z) => {
    const s = probe.sand(x, z), y = probe.top('campfire', x, z, s + 0.25);
    return y !== null && Math.abs(y - s) < 0.03 ? y : s;
  };
  const sandAt = (x, z) => probe.sand(x, z);                     // analytic: cheap, for per-vertex AO
  const cy = groundAt(cx, cz);
  const rxz = (p) => Math.hypot(p.x - cx, p.z - cz);
  const flameY = cy + 0.14, _f = new THREE.Vector3();             // where the soot came from
  // contact occlusion: low surfaces near the sand see less sky; inside the ring the stones hide more
  const contact = (gy, reach = 0.1, floor = 0.5) => (p) => {
    const h = p.y - gy;
    const inRing = 1 - smoothstep(RING_R * 0.7, RING_R * 1.05, rxz(p));
    return (floor + (1 - floor) * smoothstep(0, reach, h)) * (1 - 0.3 * inRing * (1 - smoothstep(0.02, 0.14, h)));
  };

  // ---- the ring: ten cobbles, close-set, long side along the ring, pressed 40–50 % into the sand.
  //      Supports (centre, footprint radius, top) feed the sticks' rest.
  const supports = [];
  const ring = [];
  for (let i = 0; i < STONES; i++) {
    const a = (i / STONES) * Math.PI * 2 + 0.17 + (rand() - 0.5) * 0.16;
    const size = 0.085 + rand() * 0.035 + (i % 4 === 1 ? 0.015 : 0);
    const out = i === 6 ? 0.06 : 0;                                // one nudged out of line
    ring.push({ a, R: RING_R + out + (rand() - 0.5) * 0.04, size });
  }
  // the stones on the camera's side sit a little deeper (trodden in where people sat and fed the fire),
  // so the ash bed shows over them from the camera's low angle
  const cam = env.camera ? env.camera.position : new THREE.Vector3(-2.5, 2.6, 17);
  const camAng = Math.atan2(cam.z - cz, cam.x - cx);
  ring.forEach((c, i) => {
    const x = cx + Math.cos(c.a) * c.R, z = cz + Math.sin(c.a) * c.R;
    const facing = Math.max(0, Math.cos(c.a - camAng));
    const pressed = underStick(c.a, c.R, c.size);
    const split = i === 2 || i === 7;                              // heat-spalled: one flat fracture face
    const sq = [1.25 + rand() * 0.3, 0.6 + rand() * 0.14, 0.88 + rand() * 0.18];
    const geo = split
      ? brokenStone(c.size, 300 + i * 7, { detail: 2, squash: sq, cuts: 1, depth: [0.5, 0.62], round: 0.1 })
      : stone(c.size, 300 + i * 7, { detail: 2, squash: sq, rough: 0.11 });
    const cut = geo.userData.cut || null;
    geo.computeBoundingBox();
    const hY = geo.boundingBox.max.y;
    const sink = Math.min(0.62, (pressed ? 0.54 : 0.4 + rand() * 0.1) + 0.1 * facing);   // fraction under the sand
    const gy = groundAt(x, z);
    const y = gy + hY * (1 - 2 * sink);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.24, -c.a - Math.PI / 2 + (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.24)),
      new THREE.Vector3(1, 1, 1));
    supports.push({ x, z, rad: c.size * Math.max(sq[0], sq[2]) * 0.85, top: y + hY * 0.9 });
    const tint = 0.86 + rand() * 0.2;
    const base = i === 4 ? REDDENED : mix3(CORAL, GREY_STONE, rand() * 0.8);
    const sootLevel = 0.85 + rand() * 0.4;
    parts.add('stone', geo, {
      m, slot, rough: 1, ao: contact(gy, 0.07, 0.62),
      color: (p, n, k) => {
        // a fresh fracture face is paler and cleaner than the sea-worn cortex
        let col = rgb(base, tint * (cut && cut[k] ? 1.1 : 0.96));
        // soot: deposited where a surface faces the flames and is close to them, in patches
        _f.set(cx - p.x, flameY - p.y, cz - p.z);
        const dist = _f.length();
        const face = Math.max(0, n.dot(_f.normalize()));
        const patch = 0.6 + 0.55 * (0.5 + 0.5 * noise.perlin3(p.x * 26, p.y * 26, p.z * 26));
        const soot = Math.pow(face, 0.45) * smoothstep(0.66, 0.36, dist) * 1.8 * patch * sootLevel;
        col = mix3(col, SOOT, Math.min(0.95, soot));
        // ash dust settles on the upward faces nearest the fire
        const dust = Math.max(0, n.y - 0.35) * smoothstep(0.6, 0.38, dist) * 0.6 * smoothstep(0.3, 0.7, 0.5 + 0.5 * noise.perlin3(p.x * 50, 1, p.z * 50));
        return mix3(col, ASH, dust);
      },
    });
  });
  const supportAt = (x, z) => {
    let y = groundAt(x, z);
    for (const s of supports) {
      const d = Math.hypot(x - s.x, z - s.z) / s.rad;
      if (d < 1) y = Math.max(y, s.top - (s.top - y) * d * d);
    }
    return y;
  };

  // ---- ash bed: a low, irregular mound of grey ash filling the ring (its edge runs under the stones),
  //      pale where the last fire burnt hottest, charcoal-patched, darker and gritty toward the stones
  {
    const R0 = RING_R - 0.02, rings = 8, segs = 32;
    const g = grid(segs, rings, (i, j) => {
      const an = (i / segs) * Math.PI * 2, r = (j / rings) * R0 * (1 + 0.08 * noise.perlin2(Math.cos(an) * 2, Math.sin(an) * 2));
      const x = cx + Math.cos(an) * r, z = cz + Math.sin(an) * r;
      const mound = 0.045 * Math.max(0, 1 - (r / R0) ** 2) ** 1.5 + 0.007 * noise.perlin2(x * 9, z * 9);
      return [x, groundAt(x, z) + Math.max(0.003, mound), z];
    });
    parts.add('char', g, {
      slot, rough: 0, textured: false, metal: 0,
      ao: (p) => 0.62 + 0.25 * smoothstep(0.02, 0.035, p.y - cy),
      color: (p) => {
        const r = rxz(p) / R0;
        const coal = smoothstep(0.52, 0.72, 0.5 + 0.5 * noise.perlin2(p.x * 17, p.z * 17));
        const pale = smoothstep(0.45, 0.7, 0.5 + 0.5 * noise.perlin2(p.x * 7 + 4, p.z * 7)) * (1 - smoothstep(0.35, 0.8, r));
        const ash = mix3(mix3(ASH_DARK, ASH, 0.45 + 0.55 * pale), ASH_DARK, smoothstep(0.65, 1.0, r) * 0.6);
        return mix3(ash, CHARCOAL, coal * (0.85 - 0.35 * r));
      },
      extra: (p) => 0.55 * (1 - smoothstep(0.08, 0.6, rxz(p) / R0)),
    });
  }

  // ---- firewood: six half-burnt sticks laid radially over the ring, inner ends burnt down to char
  const charOf = (p) => smoothstep(0.36, 0.15, rxz(p));          // fully charred within ~15 cm of the core
  const heatOf = (p) => smoothstep(0.26, 0.04, rxz(p));
  STICKS.forEach((L, li) => {
    const dx = Math.cos(L.an), dz = Math.sin(L.an), sx = -dz, sz = dx;
    const inner = 0.05 + rand() * 0.05;
    const N = 20;
    // radius along the stick (s from the outer end): knobbly, the sea-worn outer end rounded off (barked
    // branches were snapped instead), tapering where it burnt
    const rAt = (s) => L.r * (1 - 0.08 * s / L.len) * (1 + 0.14 * noise.perlin2(s * 9 + li * 5, 0.5))
      * (1 - 0.6 * smoothstep(L.len - 0.3, L.len, s)) * (L.furrows ? 1 : Math.sqrt(0.3 + 0.7 * smoothstep(0, 0.045, s)));
    // rest: the lowest straight line that clears every support under the stick (sand, ash, stones) and
    // touches it at two points either side of its balance point (mid-length)
    const px = (s) => cx + dx * (inner + L.len - s) + sx * L.bend * Math.sin(Math.PI * s / L.len);
    const pz = (s) => cz + dz * (inner + L.len - s) + sz * L.bend * Math.sin(Math.PI * s / L.len);
    const body = (s) => L.r * (1 - 0.6 * smoothstep(L.len - 0.3, L.len, s));
    const S = Array.from({ length: N + 1 }, (_, k) => (k / N) * L.len);
    const need = S.map((s) => supportAt(px(s), pz(s)) + body(s) * 0.9);
    const com = 0.5 * L.len;
    let best = null;
    for (let i = 0; i < N; i++) {
      for (let j = i + 1; j <= N; j++) {
        if (S[i] > com || S[j] < com) continue;
        const b = (need[j] - need[i]) / (S[j] - S[i]), a = need[i] - b * S[i];
        if (need.some((y, k) => y > a + b * S[k] + 1e-4)) continue;
        const h = a + b * com;
        if (!best || h < best.h) best = { a, b, h };
      }
    }
    if (!best) best = { a: Math.max(...need), b: 0 };
    const pts = [];
    for (let k = 0; k <= 4; k++) { const s = (k / 4) * L.len; pts.push([px(s), best.a + best.b * s, pz(s)]); }
    const col = L.furrows ? BARK : rgb(DRIFTWOOD, 0.9 + 0.2 * rand());
    const g = logGeo(pts, (t) => rAt(t * L.len), { radial: L.furrows ? 20 : 12, rows: 22, seed: 51 + li * 17, furrows: L.furrows, furrowDepth: 0.16, flat: 0.1 });
    const capStart = g.userData.capStart;
    parts.add('char', g, {
      slot, rough: L.furrows ? 1 : 0, metal: charOf, extra: heatOf,
      ao: (p) => 0.55 + 0.45 * smoothstep(0, 0.06, p.y - sandAt(p.x, p.z) - L.r * 0.4),
      // the end caps: charcoal in the fire, pale end grain where the branch was snapped
      color: (p, n, k) => (k < capStart ? col : charOf(p) > 0.5 ? CHARCOAL : L.furrows ? END_GRAIN : col),
    });
  });
  // two charred stubs crossed in the middle, and lumps of charcoal in the ash
  for (const [an, len, r] of [[1.0, 0.22, 0.034], [2.6, 0.17, 0.028], [4.3, 0.14, 0.024]]) {
    const ax = cx + Math.cos(an) * 0.05, az = cz + Math.sin(an) * 0.05;
    const bx = ax + Math.cos(an + 0.35) * len, bz = az + Math.sin(an + 0.35) * len;
    const ya = groundAt(ax, az) + 0.03 + r * 0.6, yb = groundAt(bx, bz) + 0.012 + r * 0.8;
    const g = logGeo([[ax, ya, az], [(ax + bx) / 2, (ya + yb) / 2 + 0.004, (az + bz) / 2], [bx, yb, bz]], (t) => r * (0.55 + 0.45 * t), { radial: 9, rows: 6, seed: 300 + an * 10 });
    parts.add('char', g, { slot, rough: 1, color: (p, n, k) => (k < g.userData.capStart ? BARK : CHARCOAL), metal: 1, extra: (p) => 0.6 + 0.4 * heatOf(p), ao: 0.8 });
  }
  for (let i = 0; i < 12; i++) {
    const an = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (RING_R - 0.12), s = 0.014 + rand() * 0.02;
    const x = cx + Math.cos(an) * r, z = cz + Math.sin(an) * r;
    parts.add('char', brokenStone(s, 900 + i, { detail: 1, squash: [1.4, 0.75, 1], cuts: 3, depth: [0.4, 0.7], round: 0.1 }), {
      at: [x, groundAt(x, z) + 0.024, z], rot: [rand(), rand() * 6, rand()], slot, rough: 0, textured: false, color: CHARCOAL, metal: 1,
      extra: 0.4 + 0.6 * heatOf(new THREE.Vector3(x, 0, z)), ao: 0.75,
    });
  }

  // ---- the seat log: a straight driftwood trunk, ~1.3 m from the fire on its left, lying across the
  //      line to the fire (whoever sat there faced the fire and the sea), pressed into the sand
  const sa = seatLogAngle(env, cx, cz);
  const lx = cx + Math.cos(sa) * SEAT.dist, lz = cz + Math.sin(sa) * SEAT.dist;
  const ta = sa + Math.PI / 2 + 0.22, tx = Math.cos(ta), tz = Math.sin(ta);   // along the log
  const logA = [lx - tx * SEAT.len / 2, lz - tz * SEAT.len / 2], logB = [lx + tx * SEAT.len / 2, lz + tz * SEAT.len / 2];
  {
    // tapering from a slightly flared butt, swollen at two old knots, both ends worn round by the sea
    const radius = (t) => SEAT.r * (1 - 0.3 * t) * (1 + 0.22 * smoothstep(0.12, 0, t))
      * (1 + 0.1 * noise.perlin2(t * 6, 3.3) + 0.07 * Math.exp(-(((t - 0.38) / 0.04) ** 2)) + 0.06 * Math.exp(-(((t - 0.71) / 0.035) ** 2)))
      * Math.sqrt(0.25 + 0.75 * smoothstep(0, 0.035, t)) * Math.sqrt(0.3 + 0.7 * smoothstep(1, 0.965, t));
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const wig = 0.06 * Math.sin(t * Math.PI) + 0.025 * Math.sin(t * Math.PI * 3 + 0.7);
      const x = logA[0] + (logB[0] - logA[0]) * t - tz * wig;
      const z = logA[1] + (logB[1] - logA[1]) * t + tx * wig;
      pts.push([x, groundAt(x, z) + SEAT.r * (1 - 0.3 * t) * 0.62, z]);   // over a third of its girth in the sand
    }
    const g = logGeo(pts, (t) => radius(t), { radial: 18, rows: 44, seed: 613, flat: 0.16 });
    const capStart = g.userData.capStart;
    const barkPatch = (p, n) => smoothstep(0.58, 0.72, 0.5 + 0.5 * noise.perlin3(p.x * 4.5, p.y * 6, p.z * 4.5)) * (0.55 + 0.45 * smoothstep(0.3, -0.5, n.y));
    parts.add('char', g, {
      slot, metal: 0, extra: 0,
      rough: (p, n, k) => (k < capStart ? barkPatch(p, n) : 0),
      ao: (p) => 0.55 + 0.45 * smoothstep(0, 0.13, p.y - sandAt(p.x, p.z)),
      color: (p, n, k) => (k < capStart ? mix3(rgb(DRIFTWOOD, 1.45), rgb([0.15, 0.12, 0.095]), barkPatch(p, n)) : rgb(DRIFTWOOD, 1.3)),
    });
    // a branch broken off near the butt, its snapped end pale
    const s0 = 0.16, bx = logA[0] + (logB[0] - logA[0]) * s0, bz = logA[1] + (logB[1] - logA[1]) * s0;
    const base = new THREE.Vector3(bx - Math.cos(sa) * 0.06, groundAt(bx, bz) + SEAT.r * 1.15, bz - Math.sin(sa) * 0.06);
    const tip = base.clone().add(new THREE.Vector3(-Math.cos(sa) * 0.13 - tx * 0.05, 0.1, -Math.sin(sa) * 0.13 - tz * 0.05));
    const br = logGeo([base, base.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.01, 0)), tip], (t) => 0.034 * (1 - 0.4 * t), { radial: 9, rows: 5, seed: 81 });
    parts.add('char', br, { slot, rough: 0, metal: 0, extra: 0, color: (p, n, k) => (k < br.userData.capStart ? rgb(DRIFTWOOD, 1.08) : END_GRAIN) });
  }
  // two barked branches gathered for later, crossed, by the log's far end
  {
    const ex = logB[0] + tx * 0.25 - Math.cos(sa) * 0.12, ez = logB[1] + tz * 0.25 - Math.sin(sa) * 0.12;
    for (const [rot, len, r, seed] of [[0.5, 0.62, 0.022, 701], [-0.35, 0.5, 0.018, 702]]) {
      const d = ta + rot, ux = Math.cos(d), uz = Math.sin(d);
      const pts = [-0.5, -0.15, 0.2, 0.5].map((t, k) => {
        const x = ex + ux * len * t - uz * 0.02 * Math.sin(t * 6 + k), z = ez + uz * len * t + ux * 0.02 * Math.sin(t * 6 + k);
        return [x, groundAt(x, z) + r * 0.8 + (seed === 702 ? 0.02 * (1 - Math.abs(t) * 2) : 0), z];
      });
      const g = logGeo(pts, (t) => r * (1 - 0.35 * t), { radial: 10, rows: 10, seed, furrows: 6, furrowDepth: 0.14, flat: 0.12 });
      const capStart = g.userData.capStart;
      parts.add('char', g, {
        slot, rough: 1, metal: 0, extra: 0, color: (p, n, k) => (k < capStart ? BARK : END_GRAIN),
        ao: (p) => 0.55 + 0.45 * smoothstep(0, 0.04, p.y - sandAt(p.x, p.z) - r * 0.5),
      });
    }
  }

  // ---- the scorched sand: a multiply decal over a coarse grid lying 6 mm over the rendered sand,
  //      covering the soot disc and the seat log's footprint
  let decal = null;
  {
    const pad = 0.3;
    const xs = [cx - RING_R - 1.25, cx + RING_R + 1.25, logA[0] - pad, logB[0] - pad, logA[0] + pad, logB[0] + pad];
    const zs = [cz - RING_R - 1.25, cz + RING_R + 1.25, logA[1] - pad, logB[1] - pad, logA[1] + pad, logB[1] + pad];
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const nx = Math.ceil((x1 - x0) / 0.14), nz = Math.ceil((z1 - z0) / 0.14);
    const g = grid(nx, nz, (i, j) => {
      const x = x0 + (i / nx) * (x1 - x0), z = z0 + (j / nz) * (z1 - z0);
      return [x, groundAt(x, z) + 0.006, z];
    }, { flip: true });                                              // +x × +z rows: wound to face up
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const mat = B.M.mats.scorch;
    mat.uniforms.uCamp.value.set(cx, cz, RING_R, SCORCH);
    mat.uniforms.uLogA.value.set(logA[0], logA[1], SEAT.r, 0);
    mat.uniforms.uLogB.value.set(logB[0], logB[1], SEAT.r, 0);
    decal = new THREE.Mesh(g, mat);
    decal.name = 'props:scorch';
    decal.renderOrder = 1;
  }

  const center = new THREE.Vector3(cx, cy + 0.2, cz);
  return {
    id: 'campfire', slot, center,
    fireAt: new THREE.Vector3(cx, cy + 0.05, cz),
    lightAt: new THREE.Vector3(cx, cy + 0.6, cz),
    anchor: new THREE.Vector3(cx, cy + 0.8, cz),
    proxy: { center: new THREE.Vector3(cx, cy + 0.3, cz), size: [1.45, 0.8, 1.45] },
    decal,
  };
}

/**
 * Where the seat log goes around the fire: to the fire's LEFT as the camera sees it, a little behind
 * (seaward), so the fire is read against it at night and whoever sat there faced the fire and the sea.
 */
function seatLogAngle(env, cx, cz) {
  const cam = env.camera ? env.camera.position : new THREE.Vector3(-2.5, 2.6, 17);
  const vx = cx - cam.x, vz = cz - cam.z, l = Math.hypot(vx, vz) || 1;
  const leftX = vz / l, leftZ = -vx / l;                          // screen-left on the ground
  const ax = leftX * 0.82 + (vx / l) * 0.57, az = leftZ * 0.82 + (vz / l) * 0.57;
  return Math.atan2(az, ax);
}
