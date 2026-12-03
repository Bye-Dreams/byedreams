// Rock meshing (pure JS, no three.js — runs in js/world/rocks-worker.js or on the main thread).
//
// The camera never moves, so the visible rock is meshed on a FRUSTUM GRID: nodes sit on the camera's
// rays (uniform in screen space) at log-spaced depths, so every cell covers about the same number of
// pixels wherever it is — 5 cm cells on the boulders at 6 m, 30 cm on the arch at 45 m, 3 m on the
// stacks at 400 m. Surface nets on that grid gives a mesh whose detail is allocated exactly by what the
// view can resolve. A coarse regular-grid hull (shadow casters outside the frame) and the rockDist map
// use classic world grids.
//
//   frustumSpec(view, job)                       → spec (grid over job = {sx0,sx1,sy0,sy1,d0,d1,cellPx}, optional
//                                                  detail (LOD scale) and nblur: the normals are taken from the field
//                                                  at nblur × the cell, so far landforms light by their planes only)
//   frustumSlab(geo, spec, kb0, kb1, opts)       → {positions, normals, attrs, macro, indices, stats}
//        evaluates the narrow band of coarse-block layers [kb0, kb1) plus the upper half of layer kb0−1
//        (two-level refinement with centre tests), meshes the cells it owns, drops faces turned away from
//        both the camera and its mirror under the water (never visible: ~30 % of the faces), computes
//        SDF-gradient normals and bakes the per-vertex attributes (see bakeVertex). Slabs share
//        bit-identical seam vertices (the half layer reproduces the previous slab's last node layers
//        exactly); the overlap costs ~13 % extra evaluations instead of ~19 % for a full layer.
//        opts: { bake: false } skips the bake, { cull: false } keeps back faces, { skyBox: [x0,y0,z0,x1,y1,z1] }
//        leaves the sky term to bakeSkyVisibility inside that box.
//   slabRangesK(spec, count)                     → [{kb0, kb1}]
//   worldGridSpec(box, voxel)                    regular world grid
//   hullMesh(geo, box, voxel, erode)             the shadow hull (coarse, eroded, no attributes)
//   queryGridSlab(geo, box, voxel, kb0, kb1)     a slab of the env.rockSDF query grid (Int16 cm)
//   createGridSampler(spec, grid, fallback)      trilinear reader of the assembled query grid
//   rockDistMap(rockAt, bounds, width)           → {width, height, halfs, min, max}
//   bakeSkyVisibility(sdf, onSand, positions, normals, attrs, v0, v1, box) → vertices traced (writes aRock.y)
//
// Baked attributes (Uint8 ×4, normalized), read by rocks-material.js as `aRock`:
//   x occlusion   0 open … 1 deep crevice (multi-scale SDF samples along the normal)
//   y sky         0 … 1 visibility of the sky: inside the cove the sand's measure (bakeSkyVisibility, a second
//                 pass over the assembled query grid, cave.js); elsewhere two cone traces up and out
//                 through the opening
//   z sun         0 … 1 long-term exposure to the day sun (bleaching vs. moss / biofilm)
//   w drip        0 … 1 rock overhead within a few metres (water runs off the lip above: dark streaks)
// (v6: all rock is the cove's own — the distant stacks and headland are gone and the far land is land.js —
// so the old distant-rock bakes, low-sun visibility and canopy cover for z < −250, were removed)
// and `macro` (Uint8 ×4, normalized, `aRockM`): the material's metre-scale value noise, evaluated here once
// instead of in the vertex shader of every pass (macroNoise: the same value noise as rocks-material.js).
import { toHalf, mulberry32 } from '../lib/util.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const SUN_DAY = (() => { const v = [-0.326, 0.848, -0.418], l = Math.hypot(...v); return v.map((c) => c / l); })();

// ---------------------------------------------------------------- frustum grid
export function frustumSpec(view, job) {
  const P = view.position, T = view.target;
  let fx = T[0] - P[0], fy = T[1] - P[1], fz = T[2] - P[2];
  const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  // r = f × up, u = r × f
  let rx = -fz, ry = 0, rz = fx;
  const rl = Math.hypot(rx, rz); rx /= rl; rz /= rl;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  const th = Math.tan((view.fov * Math.PI) / 360), tw = th * view.refAspect;
  const delta = (2 * tw) / (job.refWidth || 1600) * job.cellPx; // tangent units per cell
  const a0 = (job.sx0 - 0.5) * 2 * tw, a1 = (job.sx1 - 0.5) * 2 * tw;
  const b0 = (0.5 - job.sy1) * 2 * th, b1 = (0.5 - job.sy0) * 2 * th;
  const cells = (len) => Math.max(4, Math.ceil(len / delta / 4) * 4);
  const ni = cells(a1 - a0), nj = cells(b1 - b0), nk = cells(Math.log(job.d1 / job.d0));
  return {
    kind: 'frustum', name: job.name, P: P.slice(), f: [fx, fy, fz], r: [rx, ry, rz], u: [ux, uy, uz],
    delta, a0, b0, d0: job.d0, nx: ni + 1, ny: nj + 1, nz: nk + 1, bx: ni / 4, by: nj / 4, bz: nk / 4,
    detail: job.detail == null ? 1 : job.detail, nblur: job.nblur || 1,
  };
}

export function slabRangesK(spec, count) {
  const out = [], n = Math.max(1, Math.min(count, spec.bz));
  for (let s = 0; s < n; s++) out.push({ kb0: Math.round((s * spec.bz) / n), kb1: Math.round(((s + 1) * spec.bz) / n) });
  return out;
}

// node / continuous-index → world position
function makeMapper(spec) {
  const { P, f, r, u, delta, a0, b0, d0 } = spec;
  return function toWorld(fi, fj, fk, out) {
    const a = a0 + fi * delta, b = b0 + fj * delta, D = d0 * Math.exp(fk * delta);
    out[0] = P[0] + D * (f[0] + a * r[0] + b * u[0]);
    out[1] = P[1] + D * (f[1] + a * r[1] + b * u[1]);
    out[2] = P[2] + D * (f[2] + a * r[2] + b * u[2]);
    // world size of one cell here (the ray stretches toward the frame edges)
    return delta * D * Math.sqrt(1 + a * a + b * b);
  };
}

// Narrow-band evaluation of the coarse-block layers [kbS, kb1): exact SDF only where the surface can
// be (hierarchical 4 → 2 → 1 refinement with a Lipschitz bound scaled by the local cell size); the rest
// is trilinearly interpolated, which keeps the sign.
// `seam`: layer kbS is the previous slab's last layer, evaluated only so that node layer 4·kbS + 3 (the
// cells just before this slab's first owned cell) comes out bit-identical to the previous slab's. Those
// nodes depend only on the block decisions and the UPPER sub-blocks (offset 2), so the lower sub-blocks
// are skipped and node layers 4·kbS … 4·kbS + 2 are left unfilled (callers start meshing at kk = 3).
function evaluateFrustum(geo, spec, kbS, kb1, seam) {
  const { nx, ny, bx, by } = spec;
  const L = geo.lipschitz;
  const k0 = kbS * 4, k1 = kb1 * 4, nzs = k1 - k0 + 1, sxy = nx * ny;
  const val = new Float32Array(sxy * nzs);
  const known = new Uint8Array(sxy * nzs);
  const nbz = kb1 - kbS;
  const blockFlag = new Uint8Array(bx * by * nbz);
  const toWorld = makeMapper(spec);
  const w = [0, 0, 0];
  const detail = spec.detail;
  let evals = 0;
  const ev = (i, j, kk) => {
    const id = i + nx * j + sxy * kk;
    if (known[id] === 0) {
      const cs = toWorld(i, j, k0 + kk, w);
      val[id] = geo.sdf(w[0], w[1], w[2], cs * detail);
      known[id] = 1; evals++;
    }
    return val[id];
  };
  const cube = new Float64Array(8);
  const loadCube = (i, j, kk, s) => {
    cube[0] = ev(i, j, kk); cube[1] = ev(i + s, j, kk); cube[2] = ev(i, j + s, kk); cube[3] = ev(i + s, j + s, kk);
    cube[4] = ev(i, j, kk + s); cube[5] = ev(i + s, j, kk + s); cube[6] = ev(i, j + s, kk + s); cube[7] = ev(i + s, j + s, kk + s);
  };
  const sameSign = () => { let neg = 0; for (let c = 0; c < 8; c++) if (cube[c] < 0) neg++; return neg === 0 || neg === 8; };
  const needs = (thr) => {
    let mn = Infinity, neg = 0;
    for (let c = 0; c < 8; c++) { const d = cube[c]; if (d < 0) neg++; const a = d < 0 ? -d : d; if (a < mn) mn = a; }
    return !((neg === 0 || neg === 8) && mn > thr);
  };
  for (let bk = 0; bk < nbz; bk++) {
    for (let bj = 0; bj < by; bj++) {
      for (let bi = 0; bi < bx; bi++) {
        const i = bi * 4, j = bj * 4, kk = bk * 4;
        loadCube(i, j, kk, 4);
        // world size of a cell at the block's far corner (largest)
        const cs = toWorld(i + 4, j + 4, k0 + kk + 4, w) * 1.0;
        const csA = Math.max(cs, toWorld(i, j, k0 + kk + 4, w));
        // the band is a few cells thick plus a small allowance for the field's non-metric detail
        const slack = csA + 0.03;
        const thrA = L * 4 * csA * 0.87 + slack, thrB = L * 2 * csA * 0.87 + slack;
        if (!needs(thrA)) continue;
        // no sign change at the corners: the block centre decides (every point of the block is within
        // half a diagonal of it) before paying for 27 nodes
        if (sameSign() && Math.abs(ev(i + 2, j + 2, kk + 2)) > L * 2 * csA * 1.74 + slack) continue;
        blockFlag[bi + bx * (bj + by * bk)] = 1;
        for (let s = seam && bk === 0 ? 4 : 0; s < 8; s++) {
          const si = i + (s & 1) * 2, sj = j + ((s >> 1) & 1) * 2, sk = kk + ((s >> 2) & 1) * 2;
          loadCube(si, sj, sk, 2);
          if (!needs(thrB)) continue;
          if (sameSign() && Math.abs(ev(si + 1, sj + 1, sk + 1)) > L * csA * 1.74 + slack) continue;
          for (let c = 0; c < 27; c++) ev(si + (c % 3), sj + (((c / 3) | 0) % 3), sk + ((c / 9) | 0));
        }
      }
    }
  }
  // fill the unknown nodes from the finest evaluated level
  const kStart = seam ? 3 : 0;
  for (let kk = kStart; kk < nzs; kk++) {
    const bk = Math.min(kk >> 2, nbz - 1);
    for (let j = 0; j < ny; j++) {
      const bj = Math.min(j >> 2, by - 1);
      for (let i = 0; i < nx; i++) {
        const id = i + nx * j + sxy * kk;
        if (known[id]) continue;
        const bi = Math.min(i >> 2, bx - 1);
        let ci = bi * 4, cj = bj * 4, ck = bk * 4, s = 4;
        if (blockFlag[bi + bx * (bj + by * bk)]) {
          ci += Math.min((i - ci) >> 1, 1) * 2; cj += Math.min((j - cj) >> 1, 1) * 2; ck += Math.min((kk - ck) >> 1, 1) * 2; s = 2;
          // the 2-level cube may itself be unevaluated (empty sub-block): its corners are known
        }
        const fx = (i - ci) / s, fy = (j - cj) / s, fz = (kk - ck) / s;
        const o = ci + nx * cj + sxy * ck, sx = s, sy = s * nx, sz = s * sxy;
        const c00 = val[o] + (val[o + sx] - val[o]) * fx;
        const c10 = val[o + sy] + (val[o + sy + sx] - val[o + sy]) * fx;
        const c01 = val[o + sz] + (val[o + sz + sx] - val[o + sz]) * fx;
        const c11 = val[o + sz + sy] + (val[o + sz + sy + sx] - val[o + sz + sy]) * fx;
        const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
        val[id] = c0 + (c1 - c0) * fz;
      }
    }
  }
  return { val, k0, nzs, evals, kStart };
}

// Surface nets over the cells of an evaluated block of node layers (from local layer kStart on); emits
// quads only for cells k ≥ kOwn. Vertices are in continuous index space (fi, fj, fk_global) — mapped to
// world by the caller.
function surfaceNetsIdx(nx, ny, val, k0, nzs, kOwn, kStart = 0) {
  const sxy = nx * ny;
  const cellVert = new Int32Array(sxy * 2).fill(-1);
  let cap = 1 << 14;
  let pos = new Float32Array(cap * 3);
  let icap = cap * 6, idx = new Uint32Array(icap);
  let vc = 0, ic = 0;
  const c = new Float64Array(8);
  const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const CX = [0, 1, 0, 1, 0, 1, 0, 1], CY = [0, 0, 1, 1, 0, 0, 1, 1], CZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const quad = (flip, a, b, cc, d) => {
    if (a < 0 || b < 0 || cc < 0 || d < 0) return;
    if (ic + 6 > icap) { icap *= 2; const n2 = new Uint32Array(icap); n2.set(idx); idx = n2; }
    if (!flip) { idx[ic++] = a; idx[ic++] = b; idx[ic++] = cc; idx[ic++] = a; idx[ic++] = cc; idx[ic++] = d; }
    else { idx[ic++] = a; idx[ic++] = cc; idx[ic++] = b; idx[ic++] = a; idx[ic++] = d; idx[ic++] = cc; }
  };
  for (let kk = kStart; kk < nzs - 1; kk++) {
    const cur = (kk & 1) * sxy, prev = ((kk + 1) & 1) * sxy;
    const owned = k0 + kk >= kOwn;
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const base = i + nx * j + sxy * kk;
        const cv = cur + i + nx * j;
        c[0] = val[base]; c[1] = val[base + 1]; c[2] = val[base + nx]; c[3] = val[base + nx + 1];
        c[4] = val[base + sxy]; c[5] = val[base + sxy + 1]; c[6] = val[base + sxy + nx]; c[7] = val[base + sxy + nx + 1];
        let mask = 0;
        for (let q = 0; q < 8; q++) if (c[q] < 0) mask |= 1 << q;
        if (mask === 0 || mask === 255) { cellVert[cv] = -1; continue; }
        let ax = 0, ay = 0, az = 0, n = 0;
        for (let e = 0; e < 24; e += 2) {
          const p = E[e], q = E[e + 1], a0 = c[p], a1 = c[q];
          if ((a0 < 0) === (a1 < 0)) continue;
          const t = a0 / (a0 - a1);
          ax += CX[p] + (CX[q] - CX[p]) * t; ay += CY[p] + (CY[q] - CY[p]) * t; az += CZ[p] + (CZ[q] - CZ[p]) * t;
          n++;
        }
        if (vc >= cap) { cap *= 2; const p2 = new Float32Array(cap * 3); p2.set(pos); pos = p2; }
        pos[vc * 3] = i + ax / n; pos[vc * 3 + 1] = j + ay / n; pos[vc * 3 + 2] = k0 + kk + az / n;
        cellVert[cv] = vc;
        if (owned) {
          const inside = c[0] < 0;
          if ((mask & 1) !== ((mask >> 1) & 1) && j > 0 && kk > 0) quad(!inside, cellVert[prev + i + nx * (j - 1)], cellVert[prev + i + nx * j], vc, cellVert[cur + i + nx * (j - 1)]);
          if ((mask & 1) !== ((mask >> 2) & 1) && i > 0 && kk > 0) quad(!inside, cellVert[prev + i - 1 + nx * j], cellVert[cur + i - 1 + nx * j], vc, cellVert[prev + i + nx * j]);
          if ((mask & 1) !== ((mask >> 4) & 1) && i > 0 && j > 0) quad(!inside, cellVert[cur + i - 1 + nx * (j - 1)], cellVert[cur + i + nx * (j - 1)], vc, cellVert[cur + i - 1 + nx * j]);
        }
        vc++;
      }
    }
  }
  return { pos: pos.subarray(0, vc * 3), idx: idx.subarray(0, ic), vc, ic };
}

// SDF gradient (tetrahedron technique, 4 evaluations) → unit normal in out
const TET = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]];
export function sdfNormal(geo, x, y, z, h, cell, out) {
  let gx = 0, gy = 0, gz = 0;
  for (let t = 0; t < 4; t++) {
    const k = TET[t], v = geo.sdf(x + k[0] * h, y + k[1] * h, z + k[2] * h, cell);
    gx += k[0] * v; gy += k[1] * v; gz += k[2] * v;
  }
  const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
  return out;
}

// Soft visibility along a direction: min over samples of d / (t · cone) — 1 = open, 0 = blocked.
function coneVis(geo, x, y, z, dx, dy, dz, ts, cone) {
  let vis = 1;
  for (let s = 0; s < ts.length; s++) {
    const t = ts[s];
    const d = geo.sdf(x + dx * t, y + dy * t, z + dz * t, t * 0.35);
    const v = d / (t * cone);
    if (v < vis) { vis = v; if (vis <= 0) return 0; }
  }
  return clamp01(vis);
}

// The material's per-vertex value noise (rocks-material.js NOISE / VERT_BODY, ported): x macro value drift
// (17–25 m), y greyer patches, z vertical iron-stain runs, w moss break-up (≈ 1.7 m) — all 0..1.
const fract = (v) => v - Math.floor(v);
function rH(x, y, z) {
  x = fract(x * 0.1031); y = fract(y * 0.1031); z = fract(z * 0.1031);
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function rN(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(rH(ix, iy, iz), rH(ix + 1, iy, iz), fx), l(rH(ix, iy + 1, iz), rH(ix + 1, iy + 1, iz), fx), fy),
    l(l(rH(ix, iy, iz + 1), rH(ix + 1, iy, iz + 1), fx), l(rH(ix, iy + 1, iz + 1), rH(ix + 1, iy + 1, iz + 1), fx), fy), fz);
}
const rFbm = (x, y, z) => 0.5 * rN(x, y, z) + 0.25 * rN(x * 2.03 + 7.1, y * 2.03 + 7.1, z * 2.03 + 7.1)
  + 0.125 * rN(x * 4.07 - 3.3, y * 4.07 - 3.3, z * 4.07 - 3.3) + 0.125 * rN(x * 8.1 + 1.7, y * 8.1 + 1.7, z * 8.1 + 1.7);
const sm = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function macroNoise(x, y, z, out, o) {
  const mac = rFbm(x * 0.045 + 3.7, y * 0.06 + 3.7, z * 0.045 + 3.7);
  const grey = sm(0.35, 0.75, rN(x * 0.021 - 9.1, y * 0.021 - 9.1, z * 0.021 - 9.1));
  const stainN = rN(x * 0.55 + z * 0.4, y * 0.07, z * 0.55 - x * 0.3);
  const stain = sm(0.66, 0.86, stainN) * sm(0.2, 0.7, rN(x * 0.09 + 5, y * 0.09 + 5, z * 0.09 + 5));
  const moss = rFbm(x * 0.6 + 2, y * 0.6 + 2, z * 0.6 + 2);
  out[o] = Math.round(clamp01(mac) * 255); out[o + 1] = Math.round(grey * 255);
  out[o + 2] = Math.round(stain * 255); out[o + 3] = Math.round(clamp01(moss) * 255);
}

// Per-vertex bake (see the header). cs = local cell size (m).
const AO_ABS = [0.8, 3.5], AO_W = [0.7, 0.5];
const SKY_T = [1.5, 5, 14], SUN_T = [1.0, 4, 14];
const DRIP_T = [0.9, 2.6];
export function bakeVertex(geo, x, y, z, nx, ny, nz, cs, out, o, skipSky = false) {
  // -- occlusion: two cell-relative scales (contact detail) + absolute scales (crevices, alcoves)
  let occ = 0, wsum = 0;
  const s0 = Math.max(cs * 1.6, 0.05), s1 = Math.max(cs * 4, 0.14);
  for (let s = 0; s < 2; s++) {
    const t = s === 0 ? s0 : s1, d = geo.sdf(x + nx * t, y + ny * t, z + nz * t, Math.max(cs, t * 0.45));
    occ += 0.8 * clamp01((t - d) / t); wsum += 0.8;
  }
  for (let s = 0; s < AO_ABS.length; s++) {
    const t = AO_ABS[s];
    if (t < s1 * 1.2) continue;
    const d = geo.sdf(x + nx * t, y + ny * t, z + nz * t, Math.max(cs, t * 0.3));
    occ += AO_W[s] * clamp01((t - d) / t); wsum += AO_W[s];
  }
  occ = clamp01((occ / wsum) * 1.35);
  // -- sky: up-ish and out through the opening (toward the sea), offset off the surface first
  const ox = x + nx * Math.max(cs, 0.08), oy = y + ny * Math.max(cs, 0.08), oz = z + nz * Math.max(cs, 0.08);
  let ux = nx * 0.6, uy = ny * 0.6 + 1, uz = nz * 0.6; let l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
  let sx = nx * 0.6, sy = ny * 0.6 + 0.35, sz = nz * 0.6 - 0.9; l = Math.hypot(sx, sy, sz); sx /= l; sy /= l; sz /= l;
  // (inside the cove the main thread replaces this with the sand's measure: bakeSkyVisibility)
  let sky = 1;
  if (!skipSky) {
    const fUp = Math.max(0, ux * nx + uy * ny + uz * nz), fSea = Math.max(0, sx * nx + sy * ny + sz * nz);
    const vUp = coneVis(geo, ox, oy, oz, ux, uy, uz, SKY_T, 0.45), vSea = coneVis(geo, ox, oy, oz, sx, sy, sz, SKY_T, 0.45);
    sky = (vUp * (0.3 + fUp) + vSea * (0.3 + fSea)) / (0.6 + fUp + fSea);
  }
  // -- day-sun exposure (facing × unshadowed)
  const facing = clamp01(nx * SUN_DAY[0] + ny * SUN_DAY[1] + nz * SUN_DAY[2]);
  const sun = facing > 0.02 ? facing * coneVis(geo, ox, oy, oz, SUN_DAY[0], SUN_DAY[1], SUN_DAY[2], SUN_T, 0.2) : 0;
  // -- drip: rock overhead (a lip or ledge above this face, within 0.6–5 m)
  let drip = 0;
  if (ny < 0.6) {
    const px = x + nx * 0.35, pz = z + nz * 0.35;
    for (let s = 0; s < DRIP_T.length; s++) {
      const t = DRIP_T[s], d = geo.sdf(px, y + t, pz, 0.3);
      if (d < 0.25) { drip = 1 - (t - 0.8) / 5; break; }
    }
  }
  out[o] = Math.round(occ * 255);
  out[o + 1] = Math.round(clamp01(sky) * 255);
  out[o + 2] = Math.round(clamp01(sun) * 255);
  out[o + 3] = Math.round(clamp01(drip) * 255);
}

// One slab of a frustum job: evaluate, mesh, map to world, normals, bake, compact.
export function frustumSlab(geo, spec, kb0, kb1, opts = {}) {
  const t0 = Date.now();
  const kbS = Math.max(0, kb0 - 1);
  const ev = evaluateFrustum(geo, spec, kbS, kb1, kbS < kb0);
  const t1 = Date.now();
  const net = surfaceNetsIdx(spec.nx, spec.ny, ev.val, ev.k0, ev.nzs, kb0 * 4, ev.kStart);
  // map every vertex to world space
  const toWorld = makeMapper(spec);
  const w = [0, 0, 0], n = [0, 0, 0];
  const wpos = new Float32Array(net.vc * 3), wcs = new Float32Array(net.vc);
  for (let v = 0; v < net.vc; v++) {
    wcs[v] = toWorld(net.pos[v * 3], net.pos[v * 3 + 1], net.pos[v * 3 + 2], w);
    wpos[v * 3] = w[0]; wpos[v * 3 + 1] = w[1]; wpos[v * 3 + 2] = w[2];
  }
  // The frustum basis (r, u, f) is left-handed, which mirrors the nets' winding: flip it back. Then drop
  // the triangles that face away from both the camera and its mirror image under the water (the
  // reflection's viewpoint): they can never be seen. Silhouette triangles are kept (margin).
  const flip = (spec.r[1] * spec.u[2] - spec.r[2] * spec.u[1]) * spec.f[0] + (spec.r[2] * spec.u[0] - spec.r[0] * spec.u[2]) * spec.f[1] + (spec.r[0] * spec.u[1] - spec.r[1] * spec.u[0]) * spec.f[2] < 0;
  const C = spec.P;
  const keep = new Uint8Array(net.ic / 3);
  let kept = 0;
  for (let t = 0; t < net.ic / 3; t++) {
    const a = net.idx[t * 3] * 3, b = net.idx[t * 3 + (flip ? 2 : 1)] * 3, c = net.idx[t * 3 + (flip ? 1 : 2)] * 3;
    const ux = wpos[b] - wpos[a], uy = wpos[b + 1] - wpos[a + 1], uz = wpos[b + 2] - wpos[a + 2];
    const vx = wpos[c] - wpos[a], vy = wpos[c + 1] - wpos[a + 1], vz = wpos[c + 2] - wpos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-12;
    const cx = (wpos[a] + wpos[b] + wpos[c]) / 3, cy = (wpos[a + 1] + wpos[b + 1] + wpos[c + 1]) / 3, cz = (wpos[a + 2] + wpos[b + 2] + wpos[c + 2]) / 3;
    const ex = C[0] - cx, ez = C[2] - cz;
    const e1y = C[1] - cy, e2y = -C[1] - cy;
    const l1 = Math.sqrt(ex * ex + e1y * e1y + ez * ez), l2 = Math.sqrt(ex * ex + e2y * e2y + ez * ez);
    const f1 = (nx * ex + ny * e1y + nz * ez) / (nl * l1), f2 = (nx * ex + ny * e2y + nz * ez) / (nl * l2);
    if (opts.cull === false || f1 > -0.22 || f2 > -0.22) { keep[t] = 1; kept++; }
  }
  // compact: keep only the vertices the kept triangles reference
  const remap = new Int32Array(net.vc).fill(-1);
  const indices = new Uint32Array(kept * 3);
  let vc = 0, io = 0;
  for (let t = 0; t < net.ic / 3; t++) {
    if (!keep[t]) continue;
    for (let q = 0; q < 3; q++) {
      const v = net.idx[t * 3 + (flip ? (3 - q) % 3 : q)];
      if (remap[v] < 0) remap[v] = vc++;
      indices[io++] = remap[v];
    }
  }
  const positions = new Float32Array(vc * 3), normals = new Float32Array(vc * 3), attrs = new Uint8Array(vc * 4), macro = new Uint8Array(vc * 4);
  const csArr = new Float32Array(vc);
  for (let v = 0; v < net.vc; v++) {
    const r = remap[v]; if (r < 0) continue;
    positions[r * 3] = wpos[v * 3]; positions[r * 3 + 1] = wpos[v * 3 + 1]; positions[r * 3 + 2] = wpos[v * 3 + 2];
    csArr[r] = wcs[v];
  }
  const t2 = Date.now();
  for (let r = 0; r < vc; r++) {
    const x = positions[r * 3], y = positions[r * 3 + 1], z = positions[r * 3 + 2], cs = csArr[r];
    sdfNormal(geo, x, y, z, cs * 0.45 * spec.nblur, cs * spec.detail * spec.nblur, n);
    normals[r * 3] = n[0]; normals[r * 3 + 1] = n[1]; normals[r * 3 + 2] = n[2];
    const sb = opts.skyBox;
    const skip = !!sb && x > sb[0] && y > sb[1] && z > sb[2] && x < sb[3] && y < sb[4] && z < sb[5];
    macroNoise(x, y, z, macro, r * 4);
    if (opts.bake !== false) bakeVertex(geo, x, y, z, n[0], n[1], n[2], cs, attrs, r * 4, skip);
    else { attrs[r * 4] = 0; attrs[r * 4 + 1] = 255; attrs[r * 4 + 2] = 128; attrs[r * 4 + 3] = 0; }
  }
  // safety net: the winding must agree with the SDF normals
  let agree = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    agree += cx * normals[a] + cy * normals[a + 1] + cz * normals[a + 2] > 0 ? 1 : -1;
  }
  if (agree < 0) for (let t = 0; t < indices.length; t += 3) { const s = indices[t + 1]; indices[t + 1] = indices[t + 2]; indices[t + 2] = s; }
  return { positions, normals, attrs, macro, indices, stats: { evals: ev.evals, evalMs: t1 - t0, bakeMs: Date.now() - t2, verts: vc, tris: indices.length / 3, culled: net.ic / 3 - kept, agree } };
}

// ---------------------------------------------------------------- regular world grid (the shadow hull)
export function worldGridSpec(box, voxel) {
  const cells = (a, b) => Math.ceil((b - a) / voxel / 4) * 4;
  const cx = cells(box[0], box[3]), cy = cells(box[1], box[4]), cz = cells(box[2], box[5]);
  return { kind: 'world', voxel, x0: box[0], y0: box[1], z0: box[2], nx: cx + 1, ny: cy + 1, nz: cz + 1, bx: cx / 4, by: cy / 4, bz: cz / 4 };
}
// Narrow-band evaluation of the world-grid node layers [4·kb0, 4·kb1] (exact near the surface, trilinear
// from the 4-block corners elsewhere — signs are always right). `offset` is added to every value.
function evaluateWorld(geo, spec, kb0, kb1, lodCell, offset) {
  const { nx, ny, bx, by, x0, y0, z0, voxel } = spec, sxy = nx * ny;
  const k0 = kb0 * 4, nzs = (kb1 - kb0) * 4 + 1, nbz = kb1 - kb0;
  const val = new Float32Array(sxy * nzs), known = new Uint8Array(sxy * nzs);
  const L = geo.lipschitz;
  const ev = (i, j, k) => {
    const id = i + nx * j + sxy * k;
    if (!known[id]) { val[id] = geo.sdf(x0 + i * voxel, y0 + j * voxel, z0 + (k0 + k) * voxel, lodCell) + offset; known[id] = 1; }
    return val[id];
  };
  // two-level narrow band (4-blocks → 2-sub-blocks → nodes) with centre tests, as in the frustum grid
  const slack = voxel + 0.05;
  const thrA = L * 4 * voxel * 0.87 + slack, thrB = L * 2 * voxel * 0.87 + slack;
  const cube = new Float64Array(8);
  const load = (i, j, k, s) => { for (let q = 0; q < 8; q++) cube[q] = ev(i + (q & 1) * s, j + ((q >> 1) & 1) * s, k + ((q >> 2) & 1) * s); };
  const same = () => { let n = 0; for (let q = 0; q < 8; q++) if (cube[q] < 0) n++; return n === 0 || n === 8; };
  const minAbs = () => { let m = Infinity; for (let q = 0; q < 8; q++) m = Math.min(m, Math.abs(cube[q])); return m; };
  const blockFlag = new Uint8Array(bx * by * nbz);
  for (let bk = 0; bk < nbz; bk++) for (let bj = 0; bj < by; bj++) for (let bi = 0; bi < bx; bi++) {
    const i = bi * 4, j = bj * 4, k = bk * 4;
    load(i, j, k, 4);
    if (same() && minAbs() > thrA) continue;
    if (same() && Math.abs(ev(i + 2, j + 2, k + 2)) > L * 2 * voxel * 1.74 + slack) continue;
    blockFlag[bi + bx * (bj + by * bk)] = 1;
    for (let sb = 0; sb < 8; sb++) {
      const si = i + (sb & 1) * 2, sj = j + ((sb >> 1) & 1) * 2, sk = k + ((sb >> 2) & 1) * 2;
      load(si, sj, sk, 2);
      if (same() && minAbs() > thrB) continue;
      if (same() && Math.abs(ev(si + 1, sj + 1, sk + 1)) > L * voxel * 1.74 + slack) continue;
      for (let c = 0; c < 27; c++) ev(si + (c % 3), sj + (((c / 3) | 0) % 3), sk + ((c / 9) | 0));
    }
  }
  for (let k = 0; k < nzs; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const id = i + nx * j + sxy * k;
    if (known[id]) continue;
    const bi = Math.min(i >> 2, bx - 1), bj = Math.min(j >> 2, by - 1), bk = Math.min(k >> 2, nbz - 1);
    let ci = bi * 4, cj = bj * 4, ck = bk * 4, st = 4;
    if (blockFlag[bi + bx * (bj + by * bk)]) {
      ci += Math.min((i - ci) >> 1, 1) * 2; cj += Math.min((j - cj) >> 1, 1) * 2; ck += Math.min((k - ck) >> 1, 1) * 2; st = 2;
    }
    const fx = (i - ci) / st, fy = (j - cj) / st, fz = (k - ck) / st;
    const o = ci + nx * cj + sxy * ck, sx = st, sy = st * nx, sz = st * sxy;
    const c00 = val[o] + (val[o + sx] - val[o]) * fx, c10 = val[o + sy] + (val[o + sy + sx] - val[o + sy]) * fx;
    const c01 = val[o + sz] + (val[o + sz + sx] - val[o + sz]) * fx, c11 = val[o + sz + sy] + (val[o + sz + sy + sx] - val[o + sz + sy]) * fx;
    const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
    val[id] = c0 + (c1 - c0) * fz;
  }
  return { val, k0, nzs };
}

// The hull: one world grid evaluated with coarse detail, iso surface at −erode (shrunk so it never
// shadows a lit face of the fine mesh). Returns world-space positions + indices (no normals needed).
export function hullMesh(geo, box, voxel, erode) {
  const spec = worldGridSpec(box, voxel);
  const { nx, ny, nz, x0, y0, z0 } = spec;
  const { val } = evaluateWorld(geo, spec, 0, spec.bz, voxel * 1.2, erode);
  const net = surfaceNetsIdx(nx, ny, val, 0, nz, 0);
  const positions = new Float32Array(net.vc * 3);
  for (let v = 0; v < net.vc; v++) {
    positions[v * 3] = x0 + net.pos[v * 3] * voxel; positions[v * 3 + 1] = y0 + net.pos[v * 3 + 1] * voxel; positions[v * 3 + 2] = z0 + net.pos[v * 3 + 2] * voxel;
  }
  return { positions, indices: net.idx.slice(), stats: { verts: net.vc, tris: net.ic / 3 } };
}

// The query grid behind env.rockSDF: SDF values (cm, Int16) on a regular world grid, one z-slab of
// coarse layers [kb0, kb1) per call (node layers 4·kb0 … 4·kb1). Assembled on the main thread and read
// back with trilinear interpolation (createGridSampler) — nanoseconds per query instead of µs.
export function queryGridSlab(geo, box, voxel, kb0, kb1) {
  const spec = worldGridSpec(box, voxel);
  const r = evaluateWorld(geo, spec, kb0, kb1, voxel * 0.9, 0);
  const q = new Int16Array(r.val.length);
  for (let i = 0; i < q.length; i++) q[i] = Math.max(-32000, Math.min(32000, Math.round(r.val[i] * 100)));
  return { k0: r.k0, values: q };
}
export function createGridSampler(spec, grid, fallback) {
  const { nx, ny, nz, x0, y0, z0, voxel } = spec, sxy = nx * ny, inv = 1 / voxel;
  const x1 = x0 + (nx - 1) * voxel, y1 = y0 + (ny - 1) * voxel, z1 = z0 + (nz - 1) * voxel;
  return function sample(x, y, z) {
    if (!(x > x0 && y > y0 && z > z0 && x < x1 && y < y1 && z < z1)) return fallback(x, y, z);
    const gx = (x - x0) * inv, gy = (y - y0) * inv, gz = (z - z0) * inv;
    const i = gx | 0, j = gy | 0, k = gz | 0, fx = gx - i, fy = gy - j, fz = gz - k;
    const o = i + nx * j + sxy * k;
    const c00 = grid[o] + (grid[o + 1] - grid[o]) * fx, c10 = grid[o + nx] + (grid[o + nx + 1] - grid[o + nx]) * fx;
    const c01 = grid[o + sxy] + (grid[o + sxy + 1] - grid[o + sxy]) * fx, c11 = grid[o + sxy + nx] + (grid[o + sxy + nx + 1] - grid[o + sxy + nx]) * fx;
    const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
    return (c0 + (c1 - c0) * fz) * 0.01;
  };
}

// ---------------------------------------------------------------- sky visibility (the sand's rule)
// The terrain dims the sand's ambient light by the fraction of the cosine-weighted sky a point sees past
// the rock (terrain.js skyVisibility: 9 cosine-weighted directions, soft cone traces through env.rockSDF,
// k = min v / (0.22·t)). The rock gets the SAME measure, so shaded rock never out-shines the shaded sand
// beside it: the same 9 directions (same seed and formula) turned into each vertex's normal frame and
// traced through the same query grid from 0.35 m off the surface (the sand's points sit 0.35 m above
// it). An up-facing top therefore gets exactly the sand's value. Directions that dip below the horizon
// end on the beach or the sea instead of the sky: they count fully over sand (the fill's ground term is
// sand-coloured) but only GROUND_SEA over water (the bay sends back little diffuse light), so undersides
// above the bay stay the dark repoussoir of ART_BIBLE §6.
const SKY_DIRS = (() => {
  const rand = mulberry32(51);
  const out = [];
  for (let i = 0; i < 9; i++) {
    const u = (i + rand()) / 9, phi = i * 2.39996;
    const ct = Math.sqrt(1 - u * 0.96), st = Math.sqrt(1 - ct * ct);
    out.push([Math.cos(phi) * st, ct, Math.sin(phi) * st]);
  }
  return out;
})();
const GROUND_SEA = 0.65;
// sdf: the query grid sampler (nanoseconds); onSand(x, z): is the beach above water there.
// Writes the visibility (0..255) into attrs[4·v + 1] for vertices v in [v0, v1) inside `box`.
export function bakeSkyVisibility(sdf, onSand, positions, normals, attrs, v0, v1, box) {
  let traced = 0;
  for (let v = v0; v < v1; v++) {
    const px = positions[v * 3], py = positions[v * 3 + 1], pz = positions[v * 3 + 2];
    if (px < box[0] || py < box[1] || pz < box[2] || px > box[3] || py > box[4] || pz > box[5]) continue;
    const nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
    // tangent frame around the normal
    let tx, ty, tz;
    if (Math.abs(ny) < 0.9) { tx = nz; ty = 0; tz = -nx; } else { tx = 0; ty = -nz; tz = ny; }
    const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const ox = px + nx * 0.35, oy = py + ny * 0.35, oz = pz + nz * 0.35;
    let vis = 0;
    for (let d = 0; d < SKY_DIRS.length; d++) {
      const s = SKY_DIRS[d];
      const dx = tx * s[0] + nx * s[1] + bx * s[2], dy = ty * s[0] + ny * s[1] + by * s[2], dz = tz * s[0] + nz * s[1] + bz * s[2];
      // below the horizon the ray ends on the beach / sea plane
      const tEnd = dy < -0.02 ? Math.min(90, Math.max(0.5, oy / -dy)) : 90;
      let t = 0.5, k = 1;
      for (let i = 0; i < 18 && t < tEnd; i++) {
        const sv = sdf(ox + dx * t, oy + dy * t, oz + dz * t);
        if (!(sv < 1e3)) break;
        k = Math.min(k, sv / (0.22 * t));
        if (k < 0.02) break;
        t += Math.max(0.5, sv * 0.9);
      }
      k = clamp01(k);
      if (dy < -0.02 && k > 0) k *= onSand(ox + dx * tEnd, oz + dz * tEnd) ? 1 : GROUND_SEA;
      vis += k;
    }
    attrs[v * 4 + 1] = Math.round(clamp01(vis / SKY_DIRS.length) * 255);
    traced++;
  }
  return traced;
}

// ---------------------------------------------------------------- rockDist map
// Signed horizontal distance (m) to rock at y = 0, clamped ±24, negative inside rock, as IEEE halfs over
// MAP_BOUNDS (u along x, v along z). Exact Euclidean distance transform (Felzenszwalb & Huttenlocher).
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt2d(mask, w, h, target) {
  const INF = 1e20, n = Math.max(w, h);
  const out = new Float64Array(w * h);
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < w * h; i++) out[i] = mask[i] === target ? 0 : INF;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = out[x + w * y]; edt1d(f, h, d, v, z); for (let y = 0; y < h; y++) out[x + w * y] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[x + w * y]; edt1d(f, w, d, v, z); for (let x = 0; x < w; x++) out[x + w * y] = d[x]; }
  return out;
}
export function rockDistMap(rockAt, bounds, width) {
  const w = width, h = Math.round((width * (bounds.maxZ - bounds.minZ)) / (bounds.maxX - bounds.minX));
  const px = (bounds.maxX - bounds.minX) / (w - 1), pz = (bounds.maxZ - bounds.minZ) / (h - 1);
  // the mask in two passes: a coarse lattice every 4 px, then full resolution only in 4×4 blocks the
  // coarse values cannot decide (a corner within a block diagonal of the rock boundary)
  const mask = new Uint8Array(w * h);
  const B = 4, cw = Math.ceil((w - 1) / B) + 1, ch = Math.ceil((h - 1) / B) + 1;
  const coarse = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) coarse[i + cw * j] = rockAt(bounds.minX + Math.min(i * B, w - 1) * px, bounds.minZ + Math.min(j * B, h - 1) * pz);
  const reach = 1.5 * B * Math.max(px, pz) * 1.42 * 2.6;
  for (let bj = 0; bj < ch - 1; bj++) for (let bi = 0; bi < cw - 1; bi++) {
    const c0 = coarse[bi + cw * bj], c1 = coarse[bi + 1 + cw * bj], c2 = coarse[bi + cw * (bj + 1)], c3 = coarse[bi + 1 + cw * (bj + 1)];
    const decided = Math.min(Math.abs(c0), Math.abs(c1), Math.abs(c2), Math.abs(c3)) > reach && (c0 < 0) === (c1 < 0) && (c0 < 0) === (c2 < 0) && (c0 < 0) === (c3 < 0);
    for (let j = bj * B; j < Math.min(h, bj * B + B + 1); j++) for (let i = bi * B; i < Math.min(w, bi * B + B + 1); i++) {
      mask[i + w * j] = decided ? (c0 < 0 ? 1 : 0) : rockAt(bounds.minX + i * px, bounds.minZ + j * pz) < 0 ? 1 : 0;
    }
  }
  const dOut = edt2d(mask, w, h, 1), dIn = edt2d(mask, w, h, 0);
  const halfs = new Uint16Array(w * h);
  const scale = Math.sqrt(px * pz);
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < w * h; i++) {
    let d = mask[i] ? -(Math.sqrt(dIn[i]) - 0.5) * scale : (Math.sqrt(dOut[i]) - 0.5) * scale;
    d = Math.max(-24, Math.min(24, d));
    mn = Math.min(mn, d); mx = Math.max(mx, d);
    halfs[i] = toHalf(d);
  }
  return { width: w, height: h, halfs, min: mn, max: mx };
}
