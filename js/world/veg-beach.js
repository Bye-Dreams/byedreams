// Beach vegetation drifts (v11h, BRIEF_V11 Part I + the owner's notes "grassland-ish areas … especially by some
// of those rocks so it can hide away some of those really sharp edges" and "a lot of different plants", "balance").
//
// Coastal strand plants grow where blown sand settles against rock: in drifts around the rocks' feet, thinning
// toward the waterline, with open sand left between them. Every plant is real geometry, stem by stem (no image
// is bent): each blade, stem, panicle and leaf is its own strip with its own phase, stiffness and frequency on
// the shared wind field (veg-materials.js windOffset), so a gust runs through a drift blade by blade.
//
//   addDuneGrass(acc, base, rand, { h, n, radius, dry, heightAt })   marram-like dune grass: long, rolled,
//        arching blades from a tight crown, green-olive to straw, the outer ones bowed over to the sand
//   addSeaOats(acc, base, rand, { h, n, heightAt })                  tall stems with a drooping, open panicle of
//        flat spikelets (Uniola-like), a few long leaves low on the stem
//   addFlowerTuft(acc, base, rand, { h, heightAt, tint })            a low rosette of narrow leaves and a few
//        thin wiry stems with small pale flower heads (beach daisy / sea-pink habit)
//   addPurslane(acc, base, rand, { len, heightAt, skyAt })            a creeping mat: reddish stems radiating
//        over the sand, small fleshy paired leaves along them (sea-purslane habit), lying nearly flat
//   addLowShrub(acc, base, rand, { h, radius, heightAt })             a low, wind-pruned shrub (salt-bush habit):
//        a dome of short twiggy stems clothed in small grey-green leaves
// All vertex colour on the shared strap-leaf material (veg-materials.js foliage); acc.sky set by the caller.
import * as THREE from 'three';
import { W } from './veg-geometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const WIND_DIR = new THREE.Vector3(0.215, 0, 0.977);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// one tapered strip along points `pts` (Vector3), across direction `side` (per point or one Vector3)
function strip(acc, pts, side, widths, cols, nrm, winds) {
  const first = acc.count;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], sd = Array.isArray(side) ? side[i] : side, w = widths[i];
    const n = Array.isArray(nrm[0]) ? nrm[i] : nrm;
    acc.vertex([p.x - sd.x * w, p.y - sd.y * w, p.z - sd.z * w], n, [0, i / (pts.length - 1)], cols[i], winds[i]);
    acc.vertex([p.x + sd.x * w, p.y + sd.y * w, p.z + sd.z * w], n, [1, i / (pts.length - 1)], cols[i], winds[i]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const k = first + i * 2;
    acc.quad(k, k + 2, k + 3, k + 1);
  }
}

// a blade / stem as a curve: from root, rising `h`, bowing out along `out` by `bow` (0 upright … 1 arched over)
function curve(root, out, h, bow, seg, droop = 0) {
  // the blade's angle from vertical grows along it (bow 0 upright, 1 arched over to about 75 degrees at the tip)
  const pts = [root.clone()];
  let p = root.clone();
  for (let s = 1; s <= seg; s++) {
    const t = (s - 0.5) / seg;
    const a = Math.min(1.45, bow * 1.3 * t + droop * 2.0 * t * t * t);
    p = p.clone().addScaledVector(UP, Math.cos(a) * h / seg).addScaledVector(out, Math.sin(a) * h / seg);
    pts.push(p);
  }
  return pts;
}

// (v11h cove2, the orchestrator: "the beach grass reads only as dark flat strips … give the drifts form and light:
// blade tips catching the sky, value variation, seed heads"): each blade's colour now rises from a dark, warm base
// in the clump's own shade to a pale, cool sky-catching tip (its normal turned up toward the sky there), every blade
// at its own value; about a fifth carry a slender seed head (a pale straw spike) above the clump.
export function addDuneGrass(acc, base, rand, { h = 0.7, n = 40, radius = 0.25, dry = 0.2, heightAt = null, thick = 1, seeds = 0.2 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const G0 = [0.06, 0.075, 0.045], G1 = [0.3, 0.33, 0.2], STRAW = [0.52, 0.48, 0.33], DEAD = [0.3, 0.27, 0.2];
  const SKY_TIP = [0.5, 0.55, 0.52], SEED = [0.62, 0.57, 0.42];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, r = radius * Math.sqrt(rand());
    const rx = c.x + Math.cos(a) * r, rz = c.z + Math.sin(a) * r;
    const root = new THREE.Vector3(rx, (heightAt ? heightAt(rx, rz) : c.y) - 0.03, rz);
    const edge = r / Math.max(0.01, radius);
    const out = new THREE.Vector3(Math.cos(a + (rand() - 0.5) * 0.8), 0, Math.sin(a + (rand() - 0.5) * 0.8)).multiplyScalar(0.75).addScaledVector(WIND_DIR, 0.25).normalize();
    const H = h * (0.45 + 0.55 * rand()) * (1 - 0.3 * edge);
    const bow = 0.2 + 0.75 * edge * rand() + 0.15 * rand();
    const SEG = 5;
    const pts = curve(root, out, H, bow, SEG);
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const w0 = (0.006 + 0.004 * rand()) * thick;
    const kind = rand();
    const top = kind < dry ? STRAW : kind < dry + 0.08 ? DEAD : G1;
    const phase = phase0 + i * 0.37 + rand() * 2;
    const freq = 0.9 + 0.7 * rand();
    const widths = [], cols = [], winds = [], nrms = [];
    const val = 0.75 + 0.5 * rand();                 // each blade at its own value
    const inner = 1 - 0.45 * (1 - edge) * (1 - edge); // the clump's heart is in its own shade
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      widths.push(w0 * (1 - 0.9 * t * t));
      const shade = (0.4 + 0.6 * t) * val * (inner + (1 - inner) * t);
      let col = mix3(G0, top, Math.min(1, t * 1.3));
      col = mix3(col, SKY_TIP, 0.45 * Math.max(0, (t - 0.55) / 0.45) * (0.5 + 0.5 * edge));
      cols.push(mul3(col, shade));
      // each blade on its own: its swing grows toward the tip, its own phase and frequency
      winds.push(W(0, t * t * (0.6 + 0.4 * bow), phase, 0, t * 0.6, 0.03 + 0.05 * H, freq, 0));
      // the tip turns its face up to the sky (the hemisphere's sky light reaches it), the base faces out
      nrms.push([out.x * (0.45 - 0.35 * t), 0.75 + 0.25 * t, out.z * (0.45 - 0.35 * t)]);
    }
    strip(acc, pts, side, widths, cols, nrms, winds);
    // a slender seed head standing on from the tip of a few upright blades
    if (rand() < seeds && bow < 0.7) {
      const tip = pts[SEG], prev = pts[SEG - 1];
      const d = tip.clone().sub(prev).normalize().lerp(UP, 0.5).normalize();
      const L = (0.06 + 0.07 * rand()) * Math.max(0.6, H / 0.6);
      const q = [tip.clone(), tip.clone().addScaledVector(d, L * 0.5), tip.clone().addScaledVector(d, L)];
      const ww = W(0, 1, phase, 0, 0.8, 0.03 + 0.05 * H, freq, 0);
      const sc = mul3(SEED, 0.85 + 0.3 * rand());
      strip(acc, q, side, [0.0025 * thick, 0.0045 * thick, 0.0012 * thick], [mul3(sc, 0.85), sc, sc], [0, 1, 0], [ww, ww, ww]);
    }
  }
}

export function addSeaOats(acc, base, rand, { h = 1.2, n = 7, radius = 0.3, heightAt = null, thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const STEM0 = [0.1, 0.12, 0.07], STEM1 = [0.38, 0.35, 0.23], SEED = [0.56, 0.5, 0.36], LEAF = [0.16, 0.19, 0.1];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, r = radius * Math.sqrt(rand());
    const rx = c.x + Math.cos(a) * r, rz = c.z + Math.sin(a) * r;
    const root = new THREE.Vector3(rx, (heightAt ? heightAt(rx, rz) : c.y) - 0.03, rz);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.4).addScaledVector(WIND_DIR, 0.6).normalize();
    const H = h * (0.6 + 0.4 * rand());
    const SEG = 7;
    const pts = curve(root, out, H, 0.12 + 0.18 * rand(), SEG, 0.06);
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + i * 0.9 + rand();
    const freq = 0.45 + 0.25 * rand();
    const amp = 0.05 * H;
    const widths = [], cols = [], winds = [];
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      widths.push((0.005 * (1 - 0.6 * t)) * thick);
      cols.push(mix3(STEM0, STEM1, t));
      winds.push(W(0, t * t, phase, 0, 0, amp, freq, 0));
    }
    strip(acc, pts, side, widths, cols, [out.x * 0.3, 0.9, out.z * 0.3], winds);
    // the panicle: spikelets on short drooping pedicels from the top third, hanging to leeward
    const ns = 7 + Math.floor(rand() * 6);
    for (let k = 0; k < ns; k++) {
      const t = 0.72 + 0.28 * (k / ns);
      const i0 = Math.min(SEG - 1, Math.floor(t * SEG));
      const at = pts[i0].clone().lerp(pts[i0 + 1], t * SEG - i0);
      const sa = a + k * 2.4;
      const dir = new THREE.Vector3(Math.cos(sa) * 0.5, -0.55 - 0.3 * rand(), Math.sin(sa) * 0.5).addScaledVector(WIND_DIR, 0.5).normalize();
      const len = 0.035 + 0.03 * rand();
      const p0 = at.clone().addScaledVector(dir, 0.02), p1 = p0.clone().addScaledVector(dir, len);
      const sd = new THREE.Vector3().crossVectors(dir, UP).normalize();
      const ww = W(0, t * t, phase, 0, 1, amp * 1.15, freq, 0);
      strip(acc, [p0, p0.clone().lerp(p1, 0.5), p1], sd, [0.004 * thick, 0.009 * thick, 0.002 * thick], [mul3(SEED, 0.8), SEED, mul3(SEED, 0.9)], [dir.x, 0.6, dir.z], [ww, ww, ww]);
    }
    // two long leaves low on the stem, arching out
    for (let k = 0; k < 2; k++) {
      const t = 0.08 + 0.15 * k;
      const at = pts[1].clone().lerp(pts[2], t);
      const la = a + (k ? 2.6 : -0.9) + rand();
      const lo = new THREE.Vector3(Math.cos(la), 0, Math.sin(la));
      const lp = curve(at, lo, H * (0.35 + 0.15 * rand()), 0.7 + 0.3 * rand(), 4);
      const lsd = new THREE.Vector3(-lo.z, 0, lo.x);
      const lw = [], lc = [], lwi = [];
      for (let s = 0; s <= 4; s++) { const u = s / 4; lw.push(0.006 * (1 - 0.85 * u) * thick); lc.push(mix3(LEAF, STEM1, u * 0.6)); lwi.push(W(0, 0.2 + 0.5 * u * u, phase + 1.3, 0, u, 0.03, freq * 1.6, 0)); }
      strip(acc, lp, lsd, lw, lc, [lo.x * 0.3, 0.9, lo.z * 0.3], lwi);
    }
  }
}

export function addFlowerTuft(acc, base, rand, { h = 0.28, heightAt = null, tint = [0.62, 0.6, 0.55], thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const LEAF0 = [0.08, 0.11, 0.06], LEAF1 = [0.18, 0.22, 0.12], STEM = [0.14, 0.16, 0.09];
  // rosette
  const nl = 9 + Math.floor(rand() * 7);
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * Math.PI * 2 + rand() * 0.5;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const root = c.clone(); if (heightAt) root.y = heightAt(c.x, c.z) - 0.01;
    const pts = curve(root, out, h * (0.3 + 0.25 * rand()), 0.9 + 0.4 * rand(), 3);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const ws = [], cs = [], wi = [];
    for (let s = 0; s <= 3; s++) { const t = s / 3; ws.push(0.009 * Math.sin(Math.PI * (0.15 + 0.8 * t)) * thick); cs.push(mix3(LEAF0, LEAF1, t)); wi.push(W(0, 0.3 * t, phase0 + i, 0, t * 0.4, 0.008, 1.6, 0)); }
    strip(acc, pts, sd, ws, cs, [0, 1, 0], wi);
  }
  // wiry flower stems with small heads (a flat disc of petals: two crossed short strips)
  // (v11h cove2: more stems and larger pale heads: at blue hour a white beach daisy is the brightest thing on the
  // sand after the fire, small points of light in the drifts)
  const ns = 5 + Math.floor(rand() * 6);
  for (let i = 0; i < ns; i++) {
    const a = rand() * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(WIND_DIR, 0.3).normalize();
    const root = c.clone().addScaledVector(out, 0.03); if (heightAt) root.y = heightAt(root.x, root.z) - 0.01;
    const H = h * (0.6 + 0.5 * rand());
    const pts = curve(root, out, H, 0.15 + 0.3 * rand(), 4);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + 2 + i * 1.1;
    const freq = 1.1 + 0.6 * rand();
    const ws = [], cs = [], wi = [];
    for (let s = 0; s <= 4; s++) { const t = s / 4; ws.push(0.0022 * thick); cs.push(STEM); wi.push(W(0, t * t, phase, 0, 0, 0.03 * H + 0.01, freq, 0)); }
    strip(acc, pts, sd, ws, cs, [0, 1, 0], wi);
    const hd = pts[pts.length - 1];
    const r = (0.022 + 0.012 * rand()) * Math.max(1, thick * 0.8);   // (a 4-7 cm sea daisy)
    const col = mul3(tint, 0.85 + 0.3 * rand());
    const ww = W(0, 1, phase, 0, 0.5, 0.03 * H + 0.01, freq, 0);
    for (let k = 0; k < 3; k++) {
      // three crossed petal strips (a star of six petals), the disc's centre a little darker (its eye)
      const ang = k * Math.PI / 3 + rand() * 0.3;
      const ax = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), sdv = new THREE.Vector3(-ax.z, 0, ax.x);
      strip(acc, [hd.clone().addScaledVector(ax, -r), hd.clone(), hd.clone().addScaledVector(ax, r)], sdv, [r * 0.35, r * 0.2, r * 0.35], [col, mul3(col, 0.6), col], [0, 1, 0], [ww, ww, ww]);
    }
  }
}

export function addPurslane(acc, base, rand, { len = 0.8, heightAt = null, thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const STEM = [0.24, 0.11, 0.09], LEAF0 = [0.12, 0.16, 0.08], LEAF1 = [0.2, 0.24, 0.13];
  const phase0 = rand() * 6.283;
  const nr = 4 + Math.floor(rand() * 4);
  for (let i = 0; i < nr; i++) {
    let a = (i / nr) * Math.PI * 2 + rand();
    let p = c.clone();
    const L = len * (0.5 + 0.5 * rand());
    const N = 9;
    const pts = [];
    for (let s = 0; s <= N; s++) {
      p = p.clone();
      if (heightAt) p.y = heightAt(p.x, p.z) + 0.012;
      pts.push(p);
      a += (rand() - 0.5) * 0.5;
      p = p.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(L / N));
    }
    const phase = phase0 + i;
    const ws = pts.map((_, s) => 0.004 * (1 - 0.5 * s / N) * thick), cs = pts.map(() => STEM);
    const sides = pts.map((q, s) => { const d = pts[Math.min(N, s + 1)].clone().sub(pts[Math.max(0, s - 1)]).normalize(); return new THREE.Vector3(-d.z, 0, d.x); });
    strip(acc, pts, sides, ws, cs, [0, 1, 0], pts.map(() => W(0, 0, phase, 0, 0, 0, 1, 0)));
    // paired fleshy leaves
    for (let s = 1; s <= N; s++) {
      for (const sgn of [-1, 1]) {
        if (rand() < 0.15) continue;
        const d = sides[s].clone().multiplyScalar(sgn);
        const q0 = pts[s].clone().addScaledVector(UP, 0.004);
        const ll = 0.025 + 0.02 * rand();
        const q1 = q0.clone().addScaledVector(d, ll).addScaledVector(UP, 0.012 * rand());
        const sd = new THREE.Vector3().crossVectors(d, UP).normalize();
        const col = mix3(LEAF0, LEAF1, rand());
        const ww = W(0, 0.15, phase + s, 0, 0.6, 0.004, 1.8, 0);
        strip(acc, [q0, q0.clone().lerp(q1, 0.5), q1], sd, [0.003 * thick, 0.008 * thick, 0.004 * thick], [col, col, col], [0, 1, 0], [ww, ww, ww]);
      }
    }
  }
}

export function addLowShrub(acc, base, rand, { h = 0.7, radius = 0.6, heightAt = null, thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const STEM = [0.14, 0.12, 0.1], L0 = [0.11, 0.13, 0.1], L1 = [0.26, 0.29, 0.23];
  const ns = 14 + Math.floor(rand() * 10);
  for (let i = 0; i < ns; i++) {
    const a = rand() * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const root = c.clone().addScaledVector(out, radius * 0.25 * rand());
    if (heightAt) root.y = heightAt(root.x, root.z) - 0.02;
    // a dome: outer stems shorter and bowed, the windward side trimmed by the salt wind
    const wind = Math.max(0, -out.dot(WIND_DIR));
    const H = h * (0.55 + 0.45 * rand()) * (1 - 0.3 * wind);
    const pts = curve(root, out, Math.hypot(H, radius * 0.8), 0.55 + 0.35 * rand(), 4);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + i * 0.7;
    const freq = 0.7 + 0.4 * rand();
    const wi = pts.map((_, s) => W(0, (s / 4) ** 2, phase, 0, 0, 0.03, freq, 0));
    strip(acc, pts, sd, pts.map((_, s) => 0.006 * (1 - 0.6 * s / 4) * thick), pts.map(() => STEM), [0, 1, 0], wi);
    // small leaves crowded along the outer half
    for (let k = 0; k < 10; k++) {
      const t = 0.4 + 0.6 * rand();
      const s0 = Math.min(3, Math.floor(t * 4));
      const at = pts[s0].clone().lerp(pts[s0 + 1], t * 4 - s0);
      const d = new THREE.Vector3(rand() - 0.5, 0.4 + rand() * 0.6, rand() - 0.5).normalize();
      const ll = 0.04 + 0.03 * rand();
      const q1 = at.clone().addScaledVector(d, ll);
      const lsd = new THREE.Vector3().crossVectors(d, out).normalize();
      const col = mix3(L0, L1, 0.3 + 0.7 * t * rand());
      const ww = W(0, t * t, phase, 0, 1, 0.035, freq, 0);
      strip(acc, [at, at.clone().lerp(q1, 0.5), q1], lsd, [0.004 * thick, 0.011 * thick, 0.003 * thick], [col, col, col], [d.x, d.y, d.z], [ww, ww, ww]);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// v11n (BRIEF_V11 Part N: "plant variety in real geometry, with shadows", the Contact and Notes lessons): three more
// coastal kinds, each built stem by stem like the rest of this file (every stem / leaf its own strip, phase and
// stiffness on the shared wind; nothing is a bent picture). Colours rise from a dark base in the plant's own shade
// to lighter tips that catch the sky (the tips' normals turned up); the moon rim is the material's (veg-materials).
//
//   addThrift(acc, base, rand, { r, n, heightAt, thick })       sea thrift (Armeria): a tight cushion of fine
//        grass-like leaves, and wiry leafless stems each holding a small round head of pale pink florets
//   addIcePlant(acc, base, rand, { len, heightAt, thick, dir, climb }) ice plant (Carpobrotus): fleshy three-angled
//        leaves in pairs along runners creeping over the sand and up a rock's foot, grey-green going red at the tips,
//        a few flat many-petalled flowers (muted magenta, pale yellow)
//   addFlowerStems(acc, base, rand, { h, n, heightAt, thick, tint }) slender flowering stems (sea-lavender /
//        evening-primrose habit): a basal rosette, stems that branch near the top into sprays of tiny florets

// a small round flower head: three crossed fans (six-sided discs), its centre a shade darker
function head(acc, p, r, col, ww, rand) {
  for (let k = 0; k < 3; k++) {
    const ang = k * Math.PI / 3 + rand() * 0.4;
    const ax = new THREE.Vector3(Math.cos(ang), 0.35 * (rand() - 0.5), Math.sin(ang)).normalize();
    const n = new THREE.Vector3().crossVectors(ax, UP).normalize();
    const up2 = new THREE.Vector3().crossVectors(n, ax).normalize();
    const c0 = acc.vertex([p.x, p.y, p.z], [0, 1, 0], [0.5, 0.5], mul3(col, 0.7), ww);
    const ring = [];
    for (let j = 0; j < 6; j++) {
      const a = j / 6 * Math.PI * 2;
      const q = p.clone().addScaledVector(ax, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r * 0.9);
      ring.push(acc.vertex([q.x, q.y, q.z], [up2.x * Math.sin(a), 0.6 + 0.4 * Math.sin(a), up2.z * Math.sin(a)], [0.5, 0.5], mul3(col, 0.9 + 0.2 * Math.sin(a)), ww));
    }
    for (let j = 0; j < 6; j++) acc.tri(c0, ring[j], ring[(j + 1) % 6]);
  }
}

export function addThrift(acc, base, rand, { r = 0.12, n = 9, heightAt = null, thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const L0 = [0.05, 0.07, 0.045], L1 = [0.2, 0.25, 0.15], STEM = [0.2, 0.22, 0.14];
  const PINK = [[0.78, 0.55, 0.66], [0.72, 0.6, 0.7], [0.85, 0.7, 0.76]];
  // the cushion: many short, fine leaves from a dome
  const nl = Math.round(70 * Math.min(1.6, r / 0.12));
  for (let i = 0; i < nl; i++) {
    const a = rand() * Math.PI * 2, rr = r * Math.sqrt(rand());
    const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
    const root = new THREE.Vector3(x, (heightAt ? heightAt(x, z) : c.y) - 0.01, z);
    const edge = rr / r;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const H = (0.05 + 0.05 * rand()) * (1 - 0.45 * edge * edge) + 0.02;
    const pts = curve(root, out, H, 0.25 + 0.9 * edge, 3);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const val = 0.75 + 0.5 * rand();
    const ws = [], cs = [], wi = [], ns = [];
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      ws.push(0.0035 * (1 - 0.8 * t) * thick);
      cs.push(mul3(mix3(L0, L1, t), val * (0.55 + 0.45 * t) * (0.7 + 0.3 * edge)));
      wi.push(W(0, 0.25 * t * t, phase0 + i * 0.3, 0, 0.3 * t, 0.006, 1.8, 0));
      ns.push([out.x * 0.4 * (1 - t), 0.8 + 0.2 * t, out.z * 0.4 * (1 - t)]);
    }
    strip(acc, pts, sd, ws, cs, ns, wi);
  }
  // the flowering stems: wiry, leafless, a round pink head on each
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, rr = r * 0.7 * Math.sqrt(rand());
    const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
    const root = new THREE.Vector3(x, (heightAt ? heightAt(x, z) : c.y) + 0.03, z);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.6).addScaledVector(WIND_DIR, 0.4).normalize();
    const H = 0.14 + 0.14 * rand();
    const pts = curve(root, out, H, 0.08 + 0.2 * rand(), 4);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + 1.7 * i;
    const freq = 1.3 + 0.7 * rand();
    const wi = pts.map((_, s) => W(0, (s / 4) ** 2, phase, 0, 0, 0.012 + 0.04 * H, freq, 0));
    strip(acc, pts, sd, pts.map(() => 0.0018 * thick), pts.map((_, s) => mul3(STEM, 0.6 + 0.1 * s)), [0, 1, 0], wi);
    head(acc, pts[4], (0.012 + 0.006 * rand()) * Math.max(1, thick * 0.8), mul3(PINK[Math.floor(rand() * 3)], 0.8 + 0.25 * rand()), wi[4], rand);
  }
}

export function addIcePlant(acc, base, rand, { len = 0.9, heightAt = null, thick = 1, dir = null, climb = null } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const STEM = [0.2, 0.12, 0.09], G0 = [0.08, 0.11, 0.08], G1 = [0.24, 0.3, 0.22], RED = [0.42, 0.16, 0.14];
  const FLOWERS = [[0.7, 0.36, 0.55], [0.82, 0.76, 0.5]];
  const nr = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < nr; i++) {
    let a = dir != null ? dir + (rand() - 0.5) * 1.6 : (i / nr) * Math.PI * 2 + rand();
    let p = c.clone();
    const L = len * (0.55 + 0.45 * rand());
    const N = 8;
    const pts = [];
    for (let s = 0; s <= N; s++) {
      p = p.clone();
      // on the sand it lies on the surface; `climb(x, z)` (optional) lifts it over a rock's foot
      const g = heightAt ? heightAt(p.x, p.z) : c.y;
      p.y = Math.max(g, climb ? climb(p.x, p.z) : -1e9) + 0.02;
      pts.push(p);
      a += (rand() - 0.5) * 0.45;
      p = p.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(L / N));
    }
    const phase = phase0 + i;
    const sides = pts.map((q, s) => { const d = pts[Math.min(N, s + 1)].clone().sub(pts[Math.max(0, s - 1)]).normalize(); return new THREE.Vector3(-d.z, 0, d.x); });
    strip(acc, pts, sides, pts.map((_, s) => 0.006 * (1 - 0.4 * s / N) * thick), pts.map(() => STEM), [0, 1, 0], pts.map(() => W(0, 0, phase, 0, 0, 0, 1, 0)));
    // fleshy leaves in opposite pairs, curving up from the runner: each a narrow three-angled blade (two strips
    // crossed along its length: it reads round, never a flat card)
    for (let s = 1; s <= N; s++) {
      for (const sgn of [-1, 1]) {
        if (rand() < 0.12) continue;
        const d = sides[s].clone().multiplyScalar(sgn).multiplyScalar(0.6).addScaledVector(UP, 0.7).normalize();
        const q0 = pts[s].clone();
        const ll = 0.05 + 0.04 * rand();
        const q1 = q0.clone().addScaledVector(d, ll * 0.55).addScaledVector(sides[s], sgn * ll * 0.12);
        const q2 = q1.clone().addScaledVector(d, ll * 0.5).addScaledVector(UP, -0.012);
        const red = Math.max(0, rand() - 0.55) * 1.6;
        const cB = mul3(G0, 0.9 + 0.3 * rand()), cT = mix3(G1, RED, red);
        const ww = W(0, 0.12, phase + s, 0, 0.4, 0.004, 1.5, 0);
        const fwd = new THREE.Vector3().crossVectors(d, UP).normalize();
        for (const sv of [fwd, new THREE.Vector3().crossVectors(d, fwd).normalize()]) {
          strip(acc, [q0, q1, q2], sv, [0.003 * thick, 0.006 * thick, 0.0015 * thick], [cB, mix3(cB, cT, 0.6), cT], [[0, 0.7, 0], [d.x, 0.9, d.z], [d.x, 1, d.z]], [ww, ww, ww]);
        }
      }
    }
    // a flower or two near the runner's tip: a flat disc of many thin petals
    if (rand() < 0.6) {
      const q = pts[N - 1 - Math.floor(rand() * 3)].clone().addScaledVector(UP, 0.035);
      const col = mul3(FLOWERS[rand() < 0.65 ? 0 : 1], 0.7 + 0.2 * rand());
      const r = 0.022 + 0.01 * rand();
      const ww = W(0, 0.2, phase, 0, 0.4, 0.004, 1.5, 0);
      const c0 = acc.vertex([q.x, q.y, q.z], [0, 1, 0], [0.5, 0.5], mul3(col, 0.55), ww);
      const ring = [];
      for (let j = 0; j < 14; j++) {
        const an = j / 14 * Math.PI * 2;
        const rr = r * (j % 2 ? 0.55 : 1);
        ring.push(acc.vertex([q.x + Math.cos(an) * rr, q.y + 0.004 * (j % 2), q.z + Math.sin(an) * rr], [0, 1, 0], [0.5, 0.5], col, ww));
      }
      for (let j = 0; j < 14; j++) acc.tri(c0, ring[j], ring[(j + 1) % 14]);
    }
  }
}

export function addFlowerStems(acc, base, rand, { h = 0.55, n = 5, heightAt = null, thick = 1, tint = [0.7, 0.66, 0.8] } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const L0 = [0.06, 0.08, 0.05], L1 = [0.17, 0.21, 0.13], STEM = [0.15, 0.17, 0.11];
  // the basal rosette: broad-ish leaves lying out over the sand
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rand() * 0.6;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const root = c.clone(); if (heightAt) root.y = heightAt(c.x, c.z) - 0.01;
    const pts = curve(root, out, 0.09 + 0.05 * rand(), 1.0 + 0.3 * rand(), 3);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const ws = [], cs = [], wi = [];
    for (let s = 0; s <= 3; s++) { const t = s / 3; ws.push(0.012 * Math.sin(Math.PI * (0.12 + 0.8 * t)) * thick); cs.push(mul3(mix3(L0, L1, t), 0.6 + 0.4 * t)); wi.push(W(0, 0.25 * t, phase0 + i, 0, 0.4 * t, 0.006, 1.4, 0)); }
    strip(acc, pts, sd, ws, cs, [0, 1, 0], wi);
  }
  // the stems: slender, branching near the top into sprays of tiny florets
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.5).addScaledVector(WIND_DIR, 0.5).normalize();
    const root = c.clone().addScaledVector(out, 0.02 * rand()); if (heightAt) root.y = heightAt(root.x, root.z) - 0.01;
    const H = h * (0.6 + 0.4 * rand());
    const SEG = 6;
    const pts = curve(root, out, H, 0.1 + 0.15 * rand(), SEG);
    const sd = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + 2.1 * i;
    const freq = 0.8 + 0.4 * rand();
    const amp = 0.02 + 0.05 * H;
    const wi = pts.map((_, s) => W(0, (s / SEG) ** 2, phase, 0, 0, amp, freq, 0));
    strip(acc, pts, sd, pts.map((_, s) => 0.003 * (1 - 0.5 * s / SEG) * thick), pts.map((_, s) => mul3(STEM, 0.55 + 0.08 * s)), [0, 1, 0], wi);
    // the spray: short side branches from the top third, each with a few tiny florets
    const nb = 3 + Math.floor(rand() * 3);
    for (let b = 0; b < nb; b++) {
      const t = 0.68 + 0.3 * (b / nb);
      const s0 = Math.min(SEG - 1, Math.floor(t * SEG));
      const at = pts[s0].clone().lerp(pts[s0 + 1], t * SEG - s0);
      const ba = a + b * 2.3 + rand();
      const bd = new THREE.Vector3(Math.cos(ba) * 0.6, 0.8, Math.sin(ba) * 0.6).normalize();
      const bl = 0.04 + 0.04 * rand();
      const tip = at.clone().addScaledVector(bd, bl);
      const ww = W(0, t * t, phase, 0, 0.5, amp * 1.1, freq, 0);
      strip(acc, [at, at.clone().lerp(tip, 0.5), tip], new THREE.Vector3(-bd.z, 0, bd.x).normalize(), [0.0018 * thick, 0.0015 * thick, 0.001 * thick], [STEM, STEM, STEM], [0, 1, 0], [ww, ww, ww]);
      for (let f = 0; f < 3; f++) {
        const q = at.clone().lerp(tip, 0.45 + 0.27 * f).add(new THREE.Vector3((rand() - 0.5) * 0.012, 0.004, (rand() - 0.5) * 0.012));
        head(acc, q, (0.006 + 0.003 * rand()) * Math.max(1, thick * 0.8), mul3(tint, 0.75 + 0.3 * rand()), ww, rand);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// v11n (BRIEF_V11 Part P: "the grass system could be better, similar to Contact and Notes"): scanned grass clumps on
// cards (assets/notes/grass-tufts.webp, the Notes meadow's 4 x 4 atlas, Poly Haven CC0), the soft, full body of a
// drift and the ground under its stems, so no plant stands on bare sand. Two crossed cards per clump, the first turned
// to the camera (the view never moves); each card is dark at its root (in the clump's own shade and the sand's contact)
// and lighter toward its tips, its normals bent up to the sky there; the tips swing with the shared wind, the root
// is pinned. On their own material (vegetation.js 'veg-grass-cards': the atlas, alpha-tested).
//   addTuftCards(acc, base, rand, { size, cam, heightAt, tiles, dry })
const TUFT_TILES = [0, 1, 2, 3, 4, 14, 15, 0, 1, 3, 11];       // full clumps mostly, a seed-headed one now and then
export function addTuftCards(acc, base, rand, { size = 0.4, cam = null, heightAt = null, tiles = TUFT_TILES, dry = 0 } = {}) {
  const x = base[0], z = base[2];
  const y = (heightAt ? heightAt(x, z) : base[1]) - 0.02;
  const tile = tiles[Math.floor(rand() * tiles.length)];
  const cx = tile % 4, cy = Math.floor(tile / 4);
  const u0 = cx / 4 + 0.004, u1 = (cx + 1) / 4 - 0.004, v0 = 1 - (cy + 1) / 4 + 0.002, v1 = 1 - cy / 4 - 0.002;
  const toCam = cam ? new THREE.Vector3(cam[0] - x, 0, cam[2] - z).normalize() : new THREE.Vector3(0, 0, 1);
  const w = size * (1.6 + 0.5 * rand()), h = size * (0.75 + 0.35 * rand());   // (the tiles are 2 : 1)
  const phase = rand() * 6.283, freq = 0.8 + 0.6 * rand();
  const val = 0.75 + 0.4 * rand();
  const tint = dry > 0 ? [1 + 0.25 * dry, 1, 1 - 0.3 * dry] : [1, 1, 1];
  for (let k = 0; k < 2; k++) {
    const yaw = k === 0 ? (rand() - 0.5) * 0.7 : Math.PI / 2.4 * (rand() < 0.5 ? 1 : -1) + (rand() - 0.5) * 0.4;
    const n = toCam.clone().applyAxisAngle(UP, yaw);
    const sd = new THREE.Vector3().crossVectors(UP, n).normalize();
    const flip = rand() < 0.5;
    const idx = [];
    for (const [ax, ay] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
      const lean = ay * h * 0.12;
      const p = [x + sd.x * ax * w + WIND_DIR.x * lean, y + ay * h, z + sd.z * ax * w + WIND_DIR.z * lean];
      const shade = (0.32 + 0.68 * ay) * val * (k === 0 ? 1 : 0.85);
      const nn = [n.x * (0.5 - 0.35 * ay), 0.6 + 0.4 * ay, n.z * (0.5 - 0.35 * ay)];
      const u = (ax < 0) !== flip ? u0 : u1;
      idx.push(acc.vertex(p, nn, [u, ay > 0 ? v1 : v0], [shade * tint[0], shade * tint[1], shade * tint[2]], W(0, ay * ay * 0.7, phase + k, 0, 0.3 * ay, 0.03 + 0.04 * h, freq, 0)));
    }
    acc.quad(idx[0], idx[1], idx[2], idx[3]);
  }
}
