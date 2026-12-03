// Coastal reeds / tall grass with pale golden seed heads (BRIEF v7): the beach-margin grass that grows where
// the sand is stable — at rock feet, on raised sand, at the rock-to-sand transitions — in loose clumps.
//
//   addReedClump(acc, base, rand, { n, h, radius, heads, heightAt, sky }) appends one clump to a VegAcc
//     base [x, y, z] the clump's centre on the sand; n stems; h the tallest stem (m); radius of the clump;
//     heads = share of stems carrying a seed head; heightAt(x, z) roots every stem on the sand; thick scales
//     the blades' width (≥ 1 for far clumps, so their stems stay about half a pixel wide and TAA resolves them).
//
// Each stem is a thin tapered strip (green at the foot, yellowing toward the top), slightly curved and
// leaning out of the clump and downwind; most end in a nodding, spindle-shaped panicle of pale gold seed
// (two crossed strips, so it keeps its volume from any side); two or three long, narrow leaves leave the
// lower stem, arch out and droop; a few short basal blades fill the foot. Heights are irregular (some
// stems half the height of the tallest). Wind: the stems sway on the shared field (veg-materials.js
// secondary motion, ≈ 0.6–0.9 Hz, amplitude growing toward the head), the leaves and heads flutter a little.
// All vertex colour (the shared strap-leaf material), no texture.
import * as THREE from 'three';
import { W } from './veg-geometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// a tapered strip along a polyline of centre points (pts), `side(i)` the across direction, widths w(i)
function strip(acc, pts, sides, widths, cols, nrms, winds) {
  const first = acc.count;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], sd = sides[i], w = widths[i];
    acc.vertex([p.x - sd.x * w, p.y - sd.y * w, p.z - sd.z * w], nrms[i], [0, i / (pts.length - 1)], cols[i], winds[i]);
    acc.vertex([p.x + sd.x * w, p.y + sd.y * w, p.z + sd.z * w], nrms[i], [1, i / (pts.length - 1)], cols[i], winds[i]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const k = first + i * 2;
    acc.quad(k, k + 2, k + 3, k + 1);
  }
}

export function addReedClump(acc, base, rand, { n = 12, h = 1.2, radius = 0.45, heads = 0.75, heightAt = null, thick = 1 } = {}) {
  const c = new THREE.Vector3(base[0], base[1], base[2]);
  const phase0 = rand() * 6.283;
  const windDir = new THREE.Vector3(0.215, 0, 0.977);
  const STEM0 = [0.07, 0.11, 0.035], STEM1 = [0.25, 0.27, 0.1], STRAW = [0.42, 0.35, 0.18];
  const LEAF0 = [0.06, 0.1, 0.03], LEAF1 = [0.2, 0.25, 0.08];
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, r = radius * Math.sqrt(rand());
    const rx = c.x + Math.cos(a) * r, rz = c.z + Math.sin(a) * r;
    const ry = (heightAt ? heightAt(rx, rz) : c.y) - 0.03;
    const root = new THREE.Vector3(rx, ry, rz);
    // irregular heights: the clump's middle tallest, a few short stems everywhere
    const H = h * (0.5 + 0.5 * rand()) * (1 - 0.25 * (r / Math.max(0.01, radius))) * (rand() < 0.2 ? 0.6 : 1);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.6).addScaledVector(windDir, 0.4).normalize();
    const lean = 0.04 + 0.16 * rand() * (0.4 + r / Math.max(0.01, radius));
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const phase = phase0 + i * 0.53 + rand();
    const freq = 0.55 + 0.3 * rand();
    const ampS = 0.035 * H;
    const dry = rand() < 0.22;                                     // last year's stems: straw all the way
    // ---- stem
    const SEG = 6;
    const pts = [], sides = [], widths = [], cols = [], nrms = [], winds = [];
    const at = (t) => root.clone().addScaledVector(UP, H * t * (1 - 0.3 * lean * t)).addScaledVector(out, H * lean * t * t);
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG;
      pts.push(at(t));
      sides.push(side);
      widths.push((0.0055 * (1 - 0.55 * t) + 0.0015) * thick);
      const sh = 0.55 + 0.45 * t;
      cols.push(dry ? mul3(STRAW, sh) : mul3(mix3(STEM0, mix3(STEM1, STRAW, 0.35), t), sh));
      nrms.push([out.x * 0.45, 0.85, out.z * 0.45]);
      winds.push(W(0, Math.pow(t, 1.6), phase, 0, 0.3 * t, ampS, freq, 0.2));
    }
    strip(acc, pts, sides, widths, cols, nrms, winds);
    const top = pts[SEG];
    const tanTop = top.clone().sub(pts[SEG - 1]).normalize();
    // ---- seed head: a nodding spindle-shaped panicle, pale gold, two crossed strips
    if (rand() < heads) {
      const L = 0.2 + 0.18 * rand();
      const nod = 0.4 + 0.8 * rand();                              // how far it bows over (rad at its tip)
      const HS = 4;
      const gold = [0.68 + 0.08 * rand(), 0.54 + 0.06 * rand(), 0.27 + 0.05 * rand()];
      const wHead = (0.011 + 0.006 * rand()) * (0.8 + 0.2 * H / h) * Math.sqrt(thick);
      const across = [side, new THREE.Vector3().crossVectors(side, tanTop).normalize()];
      for (const ax of across) {
        const hp = [], hs = [], hw = [], hc = [], hn = [], hwind = [];
        let p = top.clone();
        for (let s = 0; s <= HS; s++) {
          const u = s / HS;
          const ang = nod * u * u;
          const d = tanTop.clone().multiplyScalar(Math.cos(ang)).addScaledVector(out, Math.sin(ang)).addScaledVector(UP, -0.3 * Math.sin(ang)).normalize();
          if (s > 0) p = p.clone().addScaledVector(d, L / HS);
          hp.push(p);
          hs.push(ax);
          hw.push(wHead * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * u)), 0.7));
          hc.push(mul3(gold, 0.8 + 0.25 * u));
          hn.push([out.x * 0.3, 0.9, out.z * 0.3]);
          hwind.push(W(0, 1, phase, 0, 0.6 + 0.4 * u, ampS * (1 + 0.15 * u), freq, 0.2));
        }
        strip(acc, hp, hs, hw, hc, hn, hwind);
      }
    }
    // ---- stem leaves: long, narrow, arching out and drooping
    const nl = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < nl; k++) {
      const t0 = 0.08 + 0.4 * rand();
      const p0 = at(t0);
      const la = a + (rand() - 0.5) * 2.4;
      const lo = new THREE.Vector3(Math.cos(la), 0, Math.sin(la));
      const ls = new THREE.Vector3(-lo.z, 0, lo.x);
      const LL = (0.3 + 0.35 * rand()) * Math.min(1.2, H);
      const rise = 0.7 + 0.5 * rand(), hang = 0.6 + 0.6 * rand();
      const LS = 5;
      const lp = [], lsd = [], lw = [], lc = [], ln = [], lwd = [];
      const ldry = dry || rand() < 0.15;
      for (let s = 0; s <= LS; s++) {
        const u = s / LS;
        lp.push(p0.clone().addScaledVector(lo, LL * u * 0.75).addScaledVector(UP, LL * (rise * u - (rise * 0.4 + hang) * u * u) * 0.6));
        lsd.push(ls);
        lw.push((0.007 * (1 - 0.85 * u) + 0.001) * thick);
        const sh = 0.6 + 0.4 * u;
        lc.push(ldry ? mul3(STRAW, sh) : mul3(mix3(LEAF0, LEAF1, u), sh));
        ln.push([lo.x * 0.4, 0.88, lo.z * 0.4]);
        lwd.push(W(0, Math.pow(t0, 1.6) + 0.3 * u, phase + k, 0, u, ampS * 0.7, freq * 1.3, 0.2));
      }
      strip(acc, lp, lsd, lw, lc, ln, lwd);
    }
  }
  // ---- a few short basal blades fill the clump's foot
  const nb = Math.round(n * 0.8);
  for (let i = 0; i < nb; i++) {
    const a = rand() * Math.PI * 2, r = radius * 0.8 * Math.sqrt(rand());
    const rx = c.x + Math.cos(a) * r, rz = c.z + Math.sin(a) * r;
    const root = new THREE.Vector3(rx, (heightAt ? heightAt(rx, rz) : c.y) - 0.02, rz);
    const o = new THREE.Vector3(Math.cos(a + (rand() - 0.5)), 0, Math.sin(a + (rand() - 0.5)));
    const sd = new THREE.Vector3(-o.z, 0, o.x);
    const L = 0.18 + 0.22 * rand();
    const BS = 3, bp = [], bs = [], bw = [], bc = [], bn = [], bwd = [];
    const st = rand() < 0.3;
    for (let s = 0; s <= BS; s++) {
      const u = s / BS;
      bp.push(root.clone().addScaledVector(o, L * 0.6 * u * u + 0.05 * u).addScaledVector(UP, L * (u - 0.45 * u * u)));
      bs.push(sd);
      bw.push((0.006 * (1 - 0.8 * u) + 0.001) * thick);
      const sh = 0.55 + 0.45 * u;
      bc.push(st ? mul3(STRAW, sh) : mul3(mix3(LEAF0, LEAF1, u), sh));
      bn.push([o.x * 0.4, 0.88, o.z * 0.4]);
      bwd.push(W(0, u * u, phase0 + i, 0, u, 0.02, 1.2, 0.2));
    }
    strip(acc, bp, bs, bw, bc, bn, bwd);
  }
}
