/**
 * Water — bathymetry, wave travel time and the procedural foam texture.
 *
 *  SeaField          one grid over GRID (larger than layout.MAP_BOUNDS: the bay plus the open sea out to
 *                    ~400 m) holding, per cell, the seabed height, the swell's travel time τ to the beach
 *                    and its gradient, and the rock distance. GPU copies:
 *                      bedTexture  RGBA HalfFloat: R seabed height (m), G τ (s), B ∂τ/∂x, A ∂τ/∂z (s/m)
 *                      rockTexture R HalfFloat: signed horizontal distance to rock (m, < 0 inside rock)
 *                    CPU twins (bilinear, texel centres, clamp-to-edge) match the GPU lookups, so
 *                    env.waterHeightAt agrees with the rendered surface.
 *  Travel time τ     solved once per bathymetry with a fast-sweeping eikonal solver,
 *                    |∇τ| = 1 / √(g·depth): crests slow down and bunch up in the shallows, bend to follow
 *                    the beach and wrap around rocks, exactly the way swell refracts into a cove. Sources are
 *                    dry beach cells (τ = 0), rock cells are obstacles. Smoothed by two 3×3 passes (the
 *                    first-order solver's diagonal staircase would show in every crest line).
 *  Seabed sources    env.maps.terrainHeight (terrain, over MAP_BOUNDS) → else env.heightAt when terrain
 *                    replaced layout.approxBeachHeight (the v2 default) → else the ART_BIBLE §4 profile
 *                    (fallbackBed, from layout.WATERLINE via shoreSignedDistance). Outside MAP_BOUNDS the
 *                    ART_BIBLE profile continues the seabed into the open sea.
 *  Rock              env.maps.rockDist (cave) → else "no rock" (NO_ROCK metres everywhere).
 *  buildFoamTexture  256² tileable RGBA8 (mip-mapped): R fine bubble lace, G soft foam patches,
 *                    B smooth fbm, A second fbm. All tile seamlessly; the shader rotates and scales them.
 *                    texture.userData.causticGain = 1 / mean of the caustic web the shader builds from
 *                    two lace layers (so the caustics keep a mean of ≈ 1).
 *  buildGlintTexture 256² tileable spot noise for the stochastic glitter (equalised spot field, each
 *                    spot's twinkle phase and rate).
 *  FarRockField      the distant rock at the sea surface (stacks A–C, H1 and its stack, 300–800 m out:
 *                    outside every sibling map) — env.rockSDF(x, 0, z) sampled on FAR_BOX (4 m cells,
 *                    coarse 16 m pass first, fine samples only near rock), a few hundred samples per
 *                    step() so it never blocks a frame. texture: R HalfFloat, signed horizontal distance to
 *                    rock (m, clamped −8 … 24); for the white water at their feet. ready = false until done,
 *                    or for good when env.rockSDF finds no rock there.
 */
import * as THREE from 'three';
import { MAP_BOUNDS, approxBeachHeight, shoreSignedDistance } from '../layout.js';
import { mulberry32 } from '../lib/util.js';

export const G = 9.81;
export const NO_ROCK = 24;          // rock distance assumed where no rock map exists (m)
// The sea grid: wide enough that the refracting swell reaches the view's horizon sector smoothly.
export const GRID = { minX: -210, maxX: 210, minZ: -390, maxZ: 60, cell: 1.5 };
const NX = Math.round((GRID.maxX - GRID.minX) / GRID.cell);
const NZ = Math.round((GRID.maxZ - GRID.minZ) / GRID.cell);
const MIN_DEPTH = 0.06;             // depth floor for the wave speed (avoids infinite slowness at the shore)

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------------------ fallback seabed
/**
 * Seabed / beach height from the ART_BIBLE profile: 1:13 foreshore, a soft berm, then the inner bay
 * sloping 0.075 m/m to 25 m out, 0.2 m/m beyond, the reef edge at z ≈ −40 and open sea of −15…−35 m
 * past z −90. Smooth (no noise): it only steers the waves where the terrain gives no data.
 */
export function fallbackBed(x, z) {
  const s = shoreSignedDistance(x, z);         // layout.WATERLINE, + on the sand
  if (s >= 0) return Math.min(s, 11) / 13 + Math.max(0, Math.min(s - 11, 14)) * 0.028;
  const u = -s;
  let h = -Math.min(u, 25) * 0.075 - Math.max(0, u - 25) * 0.2;
  h -= sstep(-34, -60, z) * 7 + sstep(-60, -110, z) * 14;   // reef edge, then the open-sea shelf
  return Math.max(h, -35);
}

// ------------------------------------------------------------------------- texture decoding
/** Decode a single-channel float/half DataTexture into { data: Float32Array, w, h } (or null). */
function decodeTexture(tex) {
  const img = tex && tex.image;
  if (!img || !img.data || !(img.width > 0) || !(img.height > 0)) return null;
  const n = img.width * img.height, src = img.data, stride = Math.round(src.length / n);
  if (!(stride >= 1)) return null;
  const out = new Float32Array(n);
  if (src instanceof Float32Array) {
    for (let i = 0; i < n; i++) out[i] = src[i * stride];
  } else if (src instanceof Uint16Array && tex.type === THREE.HalfFloatType) {
    for (let i = 0; i < n; i++) out[i] = THREE.DataUtils.fromHalfFloat(src[i * stride]);
  } else {
    return null;
  }
  for (let i = 0; i < n; i++) if (!Number.isFinite(out[i])) out[i] = NaN;
  return { data: out, w: img.width, h: img.height };
}

/** Bilinear sampler over MAP_BOUNDS for a decoded sibling map (texel centres, clamp-to-edge). */
function mapSampler(dec) {
  const { minX, maxX, minZ, maxZ } = MAP_BOUNDS;
  const { data, w, h } = dec;
  return (x, z) => {
    const fx = Math.min(w - 1, Math.max(0, ((x - minX) / (maxX - minX)) * w - 0.5));
    const fz = Math.min(h - 1, Math.max(0, ((z - minZ) / (maxZ - minZ)) * h - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(w - 1, i0 + 1), j1 = Math.min(h - 1, j0 + 1);
    const tx = fx - i0, tz = fz - j0;
    const a = data[j0 * w + i0] + (data[j0 * w + i1] - data[j0 * w + i0]) * tx;
    const b = data[j1 * w + i0] + (data[j1 * w + i1] - data[j1 * w + i0]) * tx;
    return a + (b - a) * tz;
  };
}

/** Metres a point lies outside MAP_BOUNDS (0 inside). */
function outsideMap(x, z) {
  const { minX, maxX, minZ, maxZ } = MAP_BOUNDS;
  return Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0));
}

// ----------------------------------------------------------------------------- eikonal solver
/**
 * Fast sweeping (Zhao 2005) for |∇τ| = slow(x): τ = 0 on sources, Infinity on obstacles.
 * slow: Float32Array slowness × cell size (s per cell); state: 0 free, 1 source, 2 obstacle.
 */
function solveEikonal(tau, slow, state, nx, nz) {
  const INF = 1e9;
  for (let i = 0; i < tau.length; i++) tau[i] = state[i] === 1 ? 0 : INF;
  const orders = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let iter = 0; iter < 3; iter++) {
    for (const [sx, sz] of orders) {
      const x0 = sx > 0 ? 0 : nx - 1, x1 = sx > 0 ? nx : -1;
      const z0 = sz > 0 ? 0 : nz - 1, z1 = sz > 0 ? nz : -1;
      for (let j = z0; j !== z1; j += sz) {
        const row = j * nx;
        for (let i = x0; i !== x1; i += sx) {
          const k = row + i;
          if (state[k] !== 0) continue;
          const a = Math.min(i > 0 ? tau[k - 1] : INF, i < nx - 1 ? tau[k + 1] : INF);
          const b = Math.min(j > 0 ? tau[k - nx] : INF, j < nz - 1 ? tau[k + nx] : INF);
          if (a >= INF && b >= INF) continue;
          const f = slow[k];
          let t;
          if (Math.abs(a - b) >= f) t = Math.min(a, b) + f;
          else t = 0.5 * (a + b + Math.sqrt(2 * f * f - (a - b) * (a - b)));
          if (t < tau[k]) tau[k] = t;
        }
      }
    }
  }
}

/** 3×3 box blur of a field in place (ignores cells flagged in skip). */
function blur3(src, nx, nz, skip) {
  const out = new Float32Array(src.length);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj; if (jj < 0 || jj >= nz) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di; if (ii < 0 || ii >= nx) continue;
          const k = jj * nx + ii; if (skip && skip[k]) continue;
          s += src[k]; n++;
        }
      }
      out[j * nx + i] = n ? s / n : src[j * nx + i];
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------ SeaField
export class SeaField {
  constructor() {
    const n = NX * NZ;
    this.nx = NX; this.nz = NZ;
    this.bed = new Float32Array(n);
    this.tau = new Float32Array(n);
    this.tx = new Float32Array(n);
    this.tz = new Float32Array(n);
    this.rock = new Float32Array(n).fill(NO_ROCK);
    this.bedTexture = null;
    this.rockTexture = null;
    this.bedSource = undefined;    // the sibling texture / function last built from
    this.bedVersion = -1;
    this.rockSource = undefined;
    this.rockVersion = -1;
  }

  /** Rebuild when the siblings' maps appear or change. Returns true when the textures changed. */
  sync(env) {
    const maps = env.maps || {};
    const th = maps.terrainHeight || null, rd = maps.rockDist || null;
    const heightFn = typeof env.heightAt === 'function' && env.heightAt !== approxBeachHeight ? env.heightAt : null;
    const bedKey = th || heightFn || null;
    const bedDirty = bedKey !== this.bedSource || (th && th.version !== this.bedVersion);
    const rockDirty = rd !== this.rockSource || (rd && rd.version !== this.rockVersion);
    if (!bedDirty && !rockDirty && this.bedTexture) return false;

    if (rockDirty || !this.rockTexture) {
      const dec = rd ? decodeTexture(rd) : null;
      const sample = dec ? mapSampler(dec) : null;
      this.forEachCell((k, x, z) => {
        if (!sample || outsideMap(x, z) > 0) { this.rock[k] = NO_ROCK; return; }
        const v = sample(x, z);
        this.rock[k] = Number.isFinite(v) ? v : NO_ROCK;
      });
      this.rockSource = rd; this.rockVersion = rd ? rd.version : -1;
    }

    // seabed: sibling map inside MAP_BOUNDS, blended into the ART_BIBLE profile over 12 m outside it
    const dec = th ? decodeTexture(th) : null;
    const sample = dec ? mapSampler(dec) : (heightFn ? (x, z) => heightFn(x, z) : null);
    this.forEachCell((k, x, z) => {
      const fb = fallbackBed(x, z);
      if (!sample) { this.bed[k] = fb; return; }
      const o = outsideMap(x, z);
      if (o > 12) { this.bed[k] = fb; return; }
      let v = sample(x, z);
      if (!Number.isFinite(v)) v = fb;
      this.bed[k] = v + (fb - v) * sstep(0, 12, o);
    });
    this.bedSource = bedKey; this.bedVersion = th ? th.version : -1;

    this.solveTravelTime();
    this.upload();
    return true;
  }

  forEachCell(fn) {
    for (let j = 0; j < NZ; j++) {
      const z = GRID.minZ + (j + 0.5) * GRID.cell;
      for (let i = 0; i < NX; i++) fn(j * NX + i, GRID.minX + (i + 0.5) * GRID.cell, z);
    }
  }

  solveTravelTime() {
    const n = NX * NZ;
    const slow = new Float32Array(n), state = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const d = -this.bed[k];
      if (this.rock[k] < 0.4) state[k] = 2;          // rock: the swell goes around it
      else if (d <= 0) state[k] = 1;                 // dry beach: the waves arrive here
      slow[k] = GRID.cell / Math.sqrt(G * Math.max(d, MIN_DEPTH));
    }
    solveEikonal(this.tau, slow, state, NX, NZ);
    // cells nothing reached (enclosed rock pockets, obstacles): no swell there
    let maxT = 0;
    for (let k = 0; k < n; k++) if (this.tau[k] < 1e8) maxT = Math.max(maxT, this.tau[k]);
    for (let k = 0; k < n; k++) if (this.tau[k] >= 1e8) this.tau[k] = state[k] === 2 ? 0 : maxT;
    // gradient (s/m) by central differences, smoothed so crest lines bend without kinks
    const gx = new Float32Array(n), gz = new Float32Array(n);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const il = Math.max(0, i - 1), ir = Math.min(NX - 1, i + 1);
        const jd = Math.max(0, j - 1), ju = Math.min(NZ - 1, j + 1);
        gx[k] = (this.tau[j * NX + ir] - this.tau[j * NX + il]) / ((ir - il) * GRID.cell);
        gz[k] = (this.tau[ju * NX + i] - this.tau[jd * NX + i]) / ((ju - jd) * GRID.cell);
      }
    }
    // two box passes: the first-order solver leaves a staircase along diagonals (one grid cell, 1.5 m —
    // ~25 px at 50 m) that would show in every crest line and the stirred water behind it
    this.tau.set(blur3(blur3(this.tau, NX, NZ, null), NX, NZ, null));
    this.tx.set(blur3(blur3(gx, NX, NZ, null), NX, NZ, null));
    this.tz.set(blur3(blur3(gz, NX, NZ, null), NX, NZ, null));
  }

  upload() {
    const n = NX * NZ;
    const toH = THREE.DataUtils.toHalfFloat;
    const clampH = (v) => toH(Math.max(-60000, Math.min(60000, v)));
    const bed = new Uint16Array(n * 4), rock = new Uint16Array(n);
    for (let k = 0; k < n; k++) {
      bed[k * 4] = clampH(this.bed[k]);
      bed[k * 4 + 1] = clampH(this.tau[k]);
      bed[k * 4 + 2] = clampH(this.tx[k]);
      bed[k * 4 + 3] = clampH(this.tz[k]);
      rock[k] = clampH(this.rock[k]);
    }
    const make = (data, format) => {
      const t = new THREE.DataTexture(data, NX, NZ, format, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    if (this.bedTexture) this.bedTexture.dispose();
    if (this.rockTexture) this.rockTexture.dispose();
    this.bedTexture = make(bed, THREE.RGBAFormat);
    this.rockTexture = make(rock, THREE.RedFormat);
  }

  /** Bilinear CPU lookup of a field (texel centres, clamp-to-edge), like the GPU. */
  sample(field, x, z) {
    const fx = Math.min(NX - 1, Math.max(0, (x - GRID.minX) / GRID.cell - 0.5));
    const fz = Math.min(NZ - 1, Math.max(0, (z - GRID.minZ) / GRID.cell - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(NX - 1, i0 + 1), j1 = Math.min(NZ - 1, j0 + 1);
    const tx = fx - i0, tz = fz - j0;
    const a = field[j0 * NX + i0] + (field[j0 * NX + i1] - field[j0 * NX + i0]) * tx;
    const b = field[j1 * NX + i0] + (field[j1 * NX + i1] - field[j1 * NX + i0]) * tx;
    return a + (b - a) * tz;
  }

  /** Seabed height at (x, z); the open sea (35 m deep) outside the grid, like the shaders. */
  bedAt(x, z) {
    const v = this.sample(this.bed, x, z), o = gridOutside(x, z);
    return o > 0 ? v + (-35 - v) * sstep(0, 1, o) : v;
  }
  tauAt(x, z) { return this.sample(this.tau, x, z); }
  rockAt(x, z) { return gridOutside(x, z) > 0 ? NO_ROCK : this.sample(this.rock, x, z); }

  dispose() {
    if (this.bedTexture) this.bedTexture.dispose();
    if (this.rockTexture) this.rockTexture.dispose();
  }
}

/** Metres a point lies outside the sea grid (0 inside). Twin of gridOutside() in the shaders. */
export function gridOutside(x, z) {
  return Math.hypot(Math.max(GRID.minX - x, x - GRID.maxX, 0), Math.max(GRID.minZ - z, z - GRID.maxZ, 0));
}

// --------------------------------------------------------------------------------- foam texture
function tileableValueFbm(N, rand, octaves = 4, base = 4) {
  const out = new Float32Array(N * N);
  let norm = 0;
  for (let o = 0, period = base, amp = 0.5; o < octaves; o++, period *= 2, amp *= 0.5) {
    const lat = new Float32Array(period * period);
    for (let i = 0; i < lat.length; i++) lat[i] = rand();
    for (let j = 0; j < N; j++) {
      const v = (j / N) * period, j0 = Math.floor(v), tv = v - j0, sv = tv * tv * (3 - 2 * tv);
      const r0 = (j0 % period) * period, r1 = ((j0 + 1) % period) * period;
      for (let i = 0; i < N; i++) {
        const u = (i / N) * period, i0 = Math.floor(u), tu = u - i0, su = tu * tu * (3 - 2 * tu);
        const c0 = i0 % period, c1 = (i0 + 1) % period;
        const a = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * su;
        const b = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * su;
        out[j * N + i] += amp * (a + (b - a) * sv);
      }
    }
    norm += amp;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < out.length; i++) { out[i] /= norm; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

/** Tileable Worley: F2 − F1 (distance to the nearest cell border, cell units) per texel; F1 into f1Out. */
function tileableWorleyEdge(N, cells, rand, f1Out = null) {
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = 0.1 + 0.8 * rand(); py[i] = 0.1 + 0.8 * rand(); }
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const v = ((j + 0.5) / N) * cells, gy = Math.floor(v);
    for (let i = 0; i < N; i++) {
      const u = ((i + 0.5) / N) * cells, gx = Math.floor(u);
      let f1 = 9, f2 = 9;
      for (let dy = -1; dy <= 1; dy++) {
        const cy = gy + dy, wy = ((cy % cells) + cells) % cells;
        for (let dx = -1; dx <= 1; dx++) {
          const cx = gx + dx, wx = ((cx % cells) + cells) % cells, k = wy * cells + wx;
          const ex = cx + px[k] - u, ey = cy + py[k] - v, dd = Math.sqrt(ex * ex + ey * ey);
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
      }
      out[j * N + i] = f2 - f1;
      if (f1Out) f1Out[j * N + i] = f1;
    }
  }
  return out;
}

/**
 * Foam texture. R: fine bubble lace — thin bright filaments around dark bubble cells at two scales,
 * as surf foam looks once it starts to break up; G: soft rounded foam patches (where foam lingers,
 * blobs rather than a cell network); B, A: smooth fbm (dissolve thresholds, mottling, gust patches).
 */
export function buildFoamTexture(renderer, N = 256, seed = 11) {
  let laceSum = 0, laceSq = 0;
  const rand = mulberry32(seed);
  const f1 = new Float32Array(N * N);
  const w1 = tileableWorleyEdge(N, 9, rand), w2 = tileableWorleyEdge(N, 23, rand);
  tileableWorleyEdge(N, 5, rand, f1);
  const fbmA = tileableValueFbm(N, rand, 5, 4), fbmB = tileableValueFbm(N, rand, 4, 8);
  const px = new Uint8Array(N * N * 4);
  const to8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < N * N; i++) {
    const lace1 = Math.pow(Math.max(0, 1 - w1[i] / 0.42), 2.4);
    const lace2 = Math.pow(Math.max(0, 1 - w2[i] / 0.38), 2.0);
    const lace = Math.min(1, (0.68 * lace1 + 0.5 * lace2) * (0.55 + 0.6 * fbmB[i]));
    const blob = Math.max(0, 1 - f1[i] / 0.75);
    px[i * 4] = to8(lace);
    laceSum += px[i * 4] / 255; laceSq += (px[i * 4] / 255) ** 2;
    px[i * 4 + 1] = to8(Math.min(1, blob * blob * 0.55 + fbmA[i] * 0.6));
    px[i * 4 + 2] = to8(fbmA[i]);
    px[i * 4 + 3] = to8(fbmB[i]);
  }
  const tex = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  // the shader's caustic web: a·b·0.8 + (a + b)·0.1 of two independent lace layers (water-shader.js)
  const m = laceSum / (N * N);
  tex.userData.causticGain = 1 / Math.max(1e-3, 0.8 * m * m + 0.2 * m);
  return tex;
}

/**
 * Glint spot noise (the stochastic glitter, water-shader.js §4): N² tileable RGBA8, one texel ≈ one output
 * pixel on the view plane. Round spots (a compact (1 − r²)² profile, 1.0–1.6 px wide, 1.3–1.7× as tall)
 * at random places with random heights, overlapping by max:
 *   R  the spot field, histogram-EQUALISED (its value is its rank, uniform on 0..1; the gaps between
 *      spots share one plateau), so "R > 1 − p" lights a share p of the water whatever p is
 *   G  the dominant spot's phase, B its twinkle rate (0..1 → 0.12–0.4 Hz in the shader), A spare
 */
export function buildGlintTexture(N = 256, seed = 23) {
  const rand = mulberry32(seed);
  const field = new Float32Array(N * N), phase = new Float32Array(N * N), rate = new Float32Array(N * N);
  const count = Math.round((N * N) / 11);
  for (let s = 0; s < count; s++) {
    const cx = rand() * N, cy = rand() * N, amp = 0.3 + 0.7 * rand(), ph = rand(), rt = rand();
    const rx = 1.0 + 0.6 * rand(), ry = rx * (1.3 + 0.4 * rand());
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
        const ex = (x + 0.5 - cx) / rx, ey = (y + 0.5 - cy) / ry, r2 = ex * ex + ey * ey;
        if (r2 >= 1) continue;
        const v = amp * (1 - r2) * (1 - r2);
        const k = (((y % N) + N) % N) * N + (((x % N) + N) % N);
        if (v > field[k]) { field[k] = v; phase[k] = ph; rate[k] = rt; }
      }
    }
  }
  // equalise: rank / count (ties — the empty gaps — share their mean rank)
  const order = Array.from({ length: N * N }, (_, i) => i).sort((a, b) => field[a] - field[b]);
  const rank = new Float32Array(N * N);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && field[order[j + 1]] === field[order[i]]) j++;
    const r = (i + j + 1) / 2 / order.length;
    for (let q = i; q <= j; q++) rank[order[q]] = r;
    i = j + 1;
  }
  const px = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    px[i * 4] = Math.round(rank[i] * 255);
    px[i * 4 + 1] = Math.round(phase[i] * 255);
    px[i * 4 + 2] = Math.round(rate[i] * 255);
    px[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(px, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.name = 'water-glint-noise';
  return tex;
}

// ------------------------------------------------------------------------------- distant rock
// Where the stacks (A ≈ (−74, −380), B, C) and headland H1 (its point ≈ (120, −500), its foot running to
// ≈ (600, −700)) stand in the sea; the frame's right edge cuts H1 at ≈ x 640.
export const FAR_BOX = { minX: -150, maxX: 660, minZ: -800, maxZ: -300, cell: 4 };
const FAR_COARSE = 4;               // the coarse pass samples every 4th fine cell (16 m)
const FAR_NEAR = 26;                // fine samples only where the coarse field is within this of rock (m)

export class FarRockField {
  constructor() {
    const B = FAR_BOX;
    this.nx = Math.round((B.maxX - B.minX) / B.cell);
    this.nz = Math.round((B.maxZ - B.minZ) / B.cell);
    this.cx = Math.floor(this.nx / FAR_COARSE) + 2;
    this.cz = Math.floor(this.nz / FAR_COARSE) + 2;
    this.coarse = new Float32Array(this.cx * this.cz);
    this.data = new Float32Array(this.nx * this.nz);
    this.texture = null;
    this.ready = false;
    this.done = false;
    this.k = 0;                     // progress through the two passes
    this.minSeen = Infinity;
    this.samples = 0;
    this.box = B;
  }

  /** Spend at most `budgetMs` sampling sdf(x, y, z); true once the texture exists. */
  step(sdf, budgetMs = 1.5) {
    if (this.done) return this.ready;
    const B = FAR_BOX, t0 = performance.now();
    const at = (x, z) => { this.samples++; const v = sdf(x, 0, z); return Number.isFinite(v) ? v : 1e3; };
    const nc = this.cx * this.cz, nf = this.nx * this.nz;
    while (this.k < nc + nf) {
      if ((this.k & 31) === 0 && performance.now() - t0 > budgetMs) return false;
      if (this.k < nc) {            // coarse pass (16 m)
        const i = this.k % this.cx, j = Math.floor(this.k / this.cx);
        const v = at(B.minX + (i * FAR_COARSE + 0.5) * B.cell, B.minZ + (j * FAR_COARSE + 0.5) * B.cell);
        this.coarse[this.k] = v;
        this.minSeen = Math.min(this.minSeen, v);
      } else {                      // fine pass (4 m), only near rock
        const k = this.k - nc, i = k % this.nx, j = Math.floor(k / this.nx);
        const ci = Math.floor(i / FAR_COARSE), cj = Math.floor(j / FAR_COARSE);
        let near = Infinity;
        for (let dj = 0; dj <= 1; dj++) for (let di = 0; di <= 1; di++) near = Math.min(near, this.coarse[Math.min(this.cz - 1, cj + dj) * this.cx + Math.min(this.cx - 1, ci + di)]);
        if (this.minSeen > FAR_NEAR) { this.k = nc + nf; break; }   // no rock anywhere out there
        this.data[k] = near < FAR_NEAR ? at(B.minX + (i + 0.5) * B.cell, B.minZ + (j + 0.5) * B.cell) : near;
      }
      this.k++;
    }
    this.done = true;
    if (this.minSeen > FAR_NEAR) return false;
    const half = new Uint16Array(nf);
    for (let k = 0; k < nf; k++) half[k] = THREE.DataUtils.toHalfFloat(Math.max(-8, Math.min(24, this.data[k])));
    const tex = new THREE.DataTexture(half, this.nx, this.nz, THREE.RedFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    tex.name = 'water-far-rock';
    this.texture = tex;
    this.ready = true;
    return true;
  }

  dispose() { if (this.texture) this.texture.dispose(); }
}
