/**
 * Water — wind chop: a small Tessendorf ocean, evolved off the main thread and uploaded as a slope texture.
 *
 * Two cascades of a 64² FFT ocean (Phillips spectrum, cos² directional spreading around the wind,
 * waves running against the wind suppressed), each band-limited so they do not overlap:
 *   A  tile 5.3 m   wavelengths ≈ 0.35 – 2.6 m  (above it the analytic wind waves take over)
 *   B  tile 1.37 m  wavelengths ≈ 0.06 – 0.35 m (capillary-gravity chop that reacts to gusts)
 * Every update evolves h(k,t) = h0(k)·e^{iωt} + conj(h0(−k))·e^{−iωt} with deep-water dispersion
 * ω = √(g·k), so ripples move and change shape like real water (no sliding texture), and one complex
 * inverse FFT per cascade gives both slope fields at once (∂h/∂x + i·∂h/∂z).
 *
 * Where it runs: a Web Worker built from fftCore() below (a Blob URL, so it needs no import map and no
 * extra file). update(t) posts a request whenever the worker is idle and uploads the newest result
 * (≈ 0.65 ms of FFT per evaluation, now off the main thread: the main thread only copies 16 KB to
 * the GPU). The chop therefore lags the clock by a frame or two, which nothing else depends on.
 * If workers are unavailable it falls back to the same core on the main thread at half the frame rate.
 * The first texture is computed synchronously at create, so it is never blank.
 *
 * Output: `texture` 64² RGBA8 (repeat, mip-mapped so distant water filters instead of aliasing):
 *   R,G = cascade A slopes ∂h/∂x, ∂h/∂z    B,A = cascade B slopes
 * encoded as 0.5 + 0.5·s / range; decode with s = (texel·2 − 1)·range (`ranges` = [rangeA, rangeB]).
 * Each cascade is normalised to a target RMS slope per axis (`rms`), which the shader also uses to
 * turn the detail it filters away at distance into specular roughness.
 *
 * createChop({ windDir: [x, z], cascades?, worker = true }) →
 *   { texture, tiles, angles, ranges, rms, update(t), threaded: bool, dispose() }
 */
import * as THREE from 'three';

export const N = 64;

// tile (m), band (wavelength range kept, m), rotation of the tile in world (rad), RMS slope per axis
export const CASCADES = [
  { tile: 5.3, lmin: 0.35, lmax: 2.6, angle: 0.41, rms: 0.042, wind: 3.6, seed: 7 },
  { tile: 1.37, lmin: 0.06, lmax: 0.35, angle: -0.64, rms: 0.034, wind: 3.6, seed: 19 },
];

/**
 * The whole FFT ocean as ONE self-contained function (no closures, no imports), so the very same code
 * runs on the main thread and, stringified, as a worker. fftCore(N) → { init({ cascades, windDir }),
 * evaluate(t, out?) → Uint8Array(N·N·4), ranges }.
 */
function fftCore(N) {
  const G = 9.81;
  const LOG2N = Math.round(Math.log2(N));
  const REV = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    let r = 0;
    for (let b = 0; b < LOG2N; b++) r |= ((i >> b) & 1) << (LOG2N - 1 - b);
    REV[i] = r;
  }
  const TW_RE = new Float32Array(N / 2), TW_IM = new Float32Array(N / 2);
  for (let i = 0; i < N / 2; i++) { TW_RE[i] = Math.cos((2 * Math.PI * i) / N); TW_IM[i] = Math.sin((2 * Math.PI * i) / N); } // +i: inverse
  const bufRe = new Float32Array(N), bufIm = new Float32Array(N);

  // in-place inverse DFT (no 1/N) of N complex values at re/im[off + i·stride]
  function ifft1(re, im, off, stride) {
    for (let i = 0; i < N; i++) { const k = off + REV[i] * stride; bufRe[i] = re[k]; bufIm[i] = im[k]; }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let start = 0; start < N; start += size) {
        for (let j = 0; j < half; j++) {
          const wr = TW_RE[j * step], wi = TW_IM[j * step];
          const a = start + j, b = a + half;
          const xr = bufRe[b] * wr - bufIm[b] * wi, xi = bufRe[b] * wi + bufIm[b] * wr;
          bufRe[b] = bufRe[a] - xr; bufIm[b] = bufIm[a] - xi;
          bufRe[a] += xr; bufIm[a] += xi;
        }
      }
    }
    for (let i = 0; i < N; i++) { const k = off + i * stride; re[k] = bufRe[i]; im[k] = bufIm[i]; }
  }
  function ifft2(re, im) {
    for (let j = 0; j < N; j++) ifft1(re, im, j * N, 1);
    for (let i = 0; i < N; i++) ifft1(re, im, i, N);
  }
  // mulberry32 — a copy of lib/util.js (a worker cannot import it), so the chop keeps its seeds
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(rand) { // Box-Muller
    const u = Math.max(1e-9, rand()), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function createCascade(c, windDir) {
    const rand = rng(c.seed);
    // wind direction in the tile's own frame (the tile is rotated by c.angle in world xz)
    const ca = Math.cos(-c.angle), sa = Math.sin(-c.angle);
    const wx = windDir[0] * ca - windDir[1] * sa, wz = windDir[0] * sa + windDir[1] * ca;
    const Lw = (c.wind * c.wind) / G;        // Phillips: largest wave arising from the wind speed
    const h0r = new Float32Array(N * N), h0i = new Float32Array(N * N);
    const kx = new Float32Array(N * N), kz = new Float32Array(N * N), omega = new Float32Array(N * N);
    const kmin = (2 * Math.PI) / c.lmax, kmax = (2 * Math.PI) / c.lmin;
    for (let j = 0; j < N; j++) {
      const mz = j < N / 2 ? j : j - N;
      for (let i = 0; i < N; i++) {
        const mx = i < N / 2 ? i : i - N;
        const k = j * N + i;
        const x = (2 * Math.PI * mx) / c.tile, z = (2 * Math.PI * mz) / c.tile;
        const km = Math.hypot(x, z);
        kx[k] = x; kz[k] = z; omega[k] = Math.sqrt(G * km);
        const g1 = gauss(rand), g2 = gauss(rand);
        if (km < 1e-6) continue;
        // soft band edges so the two cascades and the analytic waves hand over without a gap
        const band = Math.min(1, Math.max(0, (km - kmin * 0.85) / (kmin * 0.3))) * Math.min(1, Math.max(0, (kmax * 1.15 - km) / (kmax * 0.3)));
        if (band <= 0) continue;
        const cosw = (x * wx + z * wz) / km;
        let spread = cosw * cosw;
        if (cosw < 0) spread *= 0.12;                   // little energy travels against the wind
        spread = 0.15 + 0.85 * spread;                  // short-crested: some energy in every direction
        const P = (Math.exp(-1 / (km * Lw * km * Lw)) / (km * km * km * km)) * spread * band;
        const a = Math.sqrt(P * 0.5);
        h0r[k] = g1 * a; h0i[k] = g2 * a;
      }
    }
    return { c, h0r, h0i, kx, kz, omega, scale: 1, re: new Float32Array(N * N), im: new Float32Array(N * N) };
  }

  // evolve to time t and transform: re = ∂h/∂x, im = ∂h/∂z (unscaled)
  function evolve(s, t) {
    const { h0r, h0i, kx, kz, omega, re, im } = s;
    for (let j = 0; j < N; j++) {
      const jm = (N - j) % N;
      for (let i = 0; i < N; i++) {
        const k = j * N + i, km = jm * N + ((N - i) % N);
        const w = omega[k] * t, cw = Math.cos(w), sw = Math.sin(w);
        // h = h0(k)·e^{iωt} + conj(h0(−k))·e^{−iωt}
        const hr = (h0r[k] + h0r[km]) * cw - (h0i[k] + h0i[km]) * sw;
        const hi = (h0i[k] - h0i[km]) * cw + (h0r[k] - h0r[km]) * sw;
        // Z = (i·kx − kz)·h  →  ifft: Re = ∂h/∂x, Im = ∂h/∂z
        re[k] = -kx[k] * hi - kz[k] * hr;
        im[k] = kx[k] * hr - kz[k] * hi;
      }
    }
    ifft2(re, im);
  }

  let states = [], ranges = [];
  return {
    get ranges() { return ranges; },
    init({ cascades, windDir }) {
      states = cascades.slice(0, 2).map((c) => createCascade(c, windDir));
      // normalise each cascade to its target RMS slope (per axis) from one evaluation
      for (const s of states) {
        evolve(s, 0);
        let sum = 0;
        for (let i = 0; i < N * N; i++) sum += s.re[i] * s.re[i] + s.im[i] * s.im[i];
        s.scale = s.c.rms / (Math.sqrt(sum / (2 * N * N)) || 1);
      }
      ranges = states.map((s) => 3.2 * s.c.rms);
    },
    evaluate(t, out = new Uint8Array(N * N * 4)) {
      for (let c = 0; c < states.length; c++) {
        const s = states[c];
        evolve(s, t);
        const k = s.scale / ranges[c], o = c * 2;
        for (let i = 0; i < N * N; i++) {
          const x = 0.5 + 0.5 * Math.max(-1, Math.min(1, s.re[i] * k));
          const z = 0.5 + 0.5 * Math.max(-1, Math.min(1, s.im[i] * k));
          out[i * 4 + o] = (x * 255 + 0.5) | 0;
          out[i * 4 + o + 1] = (z * 255 + 0.5) | 0;
        }
      }
      return out;
    },
  };
}

// worker body: { init } once, then { t, buffer? } → { t, buffer } (the buffer travels back and forth)
const WORKER_SRC = `
const core = (${fftCore.toString()})(${N});
self.onmessage = (e) => {
  const m = e.data;
  if (m.init) { core.init(m.init); return; }
  const out = m.buffer ? new Uint8Array(m.buffer) : new Uint8Array(${N * N * 4});
  core.evaluate(m.t, out);
  self.postMessage({ t: m.t, buffer: out.buffer }, [out.buffer]);
};`;

function startWorker(onResult, onFail) {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return null;
  let url = null;
  try {
    url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = (e) => onResult(e.data);
    w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); onFail(); };
    return { w, url };
  } catch (err) {
    if (url) URL.revokeObjectURL(url);
    return null;
  }
}

export function createChop({ windDir = [0.215, 0.977], cascades = CASCADES, worker = true } = {}) {
  const core = fftCore(N);
  core.init({ cascades, windDir });
  const texture = new THREE.DataTexture(core.evaluate(0), N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.name = 'water-chop';
  texture.needsUpdate = true;

  let busy = false, spare = null, frames = 0;
  let thread = null;
  const fail = () => {
    if (!thread) return;
    console.warn('[water] chop worker failed — evaluating on the main thread');
    thread.w.terminate(); URL.revokeObjectURL(thread.url); thread = null; busy = false;
  };
  if (worker) {
    thread = startWorker((m) => {
      busy = false;
      if (!m || !m.buffer) return;
      spare = texture.image.data;              // already uploaded (one request per frame at most)
      texture.image.data = new Uint8Array(m.buffer);
      texture.needsUpdate = true;
    }, fail);
    if (thread) thread.w.postMessage({ init: { cascades, windDir } });
  }

  function update(t) {
    if (thread) {
      if (busy) return;
      busy = true;
      const msg = { t };
      if (spare && spare.buffer.byteLength === N * N * 4) { msg.buffer = spare.buffer; spare = null; thread.w.postMessage(msg, [msg.buffer]); } else thread.w.postMessage(msg);
      return;
    }
    // main-thread fallback: half the frame rate is plenty for chop (≥ 6 samples per period of the shortest ripple)
    if (frames++ % 2) return;
    core.evaluate(t, texture.image.data);
    texture.needsUpdate = true;
  }

  return {
    texture,
    tiles: cascades.map((c) => c.tile),
    angles: cascades.map((c) => c.angle),
    ranges: core.ranges,
    rms: cascades.map((c) => c.rms),
    update,
    get threaded() { return !!thread; },
    dispose() {
      if (thread) { thread.w.terminate(); URL.revokeObjectURL(thread.url); thread = null; }
      texture.dispose();
    },
  };
}
