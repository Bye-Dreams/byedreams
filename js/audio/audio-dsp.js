// Cove soundscape: DSP helpers. Pure functions, no graph wiring, no AudioContext needed (except the
// make* wrappers), so audio-worker.js can compute everything off the main thread.
//
//   noiseData(sampleRate, seed, { fallback }) -> { sampleRate, <kind>: Float32Array, ... }   (mono)
//     The ONE-SHOT buffers every graph needs (white 4 s, pink 8 s, brown 8 s, fizz 4 s: drips' clicks,
//     fire pops, the breaker's thump, rock crashes, the cue each read a short stretch from a random
//     offset). With fallback: true (no AudioWorklet in this browser) also 9-12 s looped versions of every
//     texture for the persistent voices. All rendered by the streaming generators of audio-gen.js and
//     made seamless with a 0.25 s equal-power cross-fade of the tail into the head.
//   insectWaveData(spec) -> { real, imag }   one period of a cricket's song as PeriodicWave coefficients
//     (radix-2 FFT, ~0.1 ms; the old O(N·H) DFT stalled the main thread 17 ms at night onset, v5b audio-10)
//   coveIRData(sampleRate, seed) -> [left, right]  impulse response of the open cove (see below)
//   makeBuffers(ctx, data) / makeIRBuffer(ctx, [l, r], sampleRate)  -> AudioBuffers
//   envelope(param, t, attack, peak, tau) -> time the envelope has decayed by ~60 dB
//   fft(re, im)   in-place radix-2 FFT (also used by audio-preview.js)
import { mulberry32 } from '../lib/util.js';
import { createGen, GEN_KINDS } from './audio-gen.js';

const TAU = Math.PI * 2;
export const ONE_SHOT = { white: 4, pink: 8, brown: 8, fizz: 4 };                    // seconds
// (v11: no 'crackle' — the campfire is silent in both coves, so its texture is never synthesized; GEN_KINDS keeps it)
export const FALLBACK = { white: 9, pink: 12, brown: 12, fizz: 9, foam: 10, rustle: 10, leaves: 9, chorus: 11 };
const XFADE = 0.25;

// ------------------------------------------------------------------------------------ envelopes
// Linear attack to `peak`, then exponential decay with time constant `tau` (seconds).
export function envelope(param, t, attack, peak, tau) {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.setTargetAtTime(0, t + attack, tau);
  return t + attack + tau * 7;
}

// ------------------------------------------------------------------------------------ textures
// `seconds` of a generator as a seamless loop (the tail cross-faded into the head), zero mean.
export function renderTexture(kind, sampleRate, seconds, seed) {
  const n = Math.floor(seconds * sampleRate), x = Math.floor(XFADE * sampleRate);
  const raw = new Float32Array(n + x + 128), g = createGen(kind, sampleRate, seed);
  for (let i = 0; i < raw.length; i += 128) g.fill(raw.subarray(i, i + 128), 128);
  const d = raw.slice(0, n);
  for (let i = 0; i < x; i++) {
    const u = (i / x) * Math.PI / 2;
    d[i] = raw[i] * Math.sin(u) + raw[n + i] * Math.cos(u);
  }
  let mean = 0;
  for (let i = 0; i < n; i++) mean += d[i];
  mean /= n;
  for (let i = 0; i < n; i++) d[i] -= mean;
  return d;
}

export function noiseData(sampleRate = 32000, seed = 1, { fallback = false } = {}) {
  const set = fallback ? FALLBACK : ONE_SHOT, out = { sampleRate };
  GEN_KINDS.forEach((k, i) => { if (set[k]) out[k] = renderTexture(k, sampleRate, set[k], seed * 31 + i * 1013); });
  return out;
}
export const textureKeys = (data) => GEN_KINDS.filter((k) => data[k] instanceof Float32Array);

export function makeBuffers(ctx, data) {
  const out = {};
  for (const k of textureKeys(data)) {
    const b = ctx.createBuffer(1, data[k].length, data.sampleRate);
    b.copyToChannel(data[k], 0);
    out[k] = b;
  }
  return out;
}

// ------------------------------------------------------------------------------------ FFT
// In-place radix-2 FFT (re, im of length 2^k).
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -TAU / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// One period of an insect's song: the wing-stroke pulse train (max(0, sin)^power at pulseHz) amplitude-
// modulates a carrier on harmonic n = freq / pulseHz with a light FM warble (index beta at 2 × pulseHz),
// so the whole signal is periodic at pulseHz and plays from one static oscillator. Harmonics 1 … n + 48.
export function insectWaveData({ freq, pulseHz, power, beta = 0.8 }) {
  const N = 2048, n = Math.round(freq / pulseHz), H = Math.min(N / 2 - 1, n + 48);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const ph = (TAU * i) / N;
    re[i] = Math.max(0, Math.sin(ph)) ** power * Math.sin(n * ph + beta * Math.sin(2 * ph));
  }
  fft(re, im);
  const real = new Float32Array(H + 1), imag = new Float32Array(H + 1);
  for (let k = 1; k <= H; k++) { real[k] = (2 * re[k]) / N; imag[k] = (-2 * im[k]) / N; }
  return { real, imag };
}

// ------------------------------------------------------------------------------------ cove IR
// Stereo impulse response of the OPEN cove as heard from layout.VIEW: no enclosing cavern. One distinct,
// slightly dull slap from the limestone wall on the left (72 ms, much louder in the left ear: the
// "standing under rock" cue, v5b audio-13), a few weaker reflections behind it (88-108 ms), the right
// shoulder (130-160 ms) and the arch underside (240-300 ms), then a short, darkening diffuse tail
// (rt60 ≈ 0.85 s, slightly heavier on the wall side). Energy-normalised, so send levels read directly
// as dB. Used only on near sounds (swash, the breaker, drips, fire, near insects, the cue).
const TAPS = [ // [ms, left, right, smear (samples)]
  [72, 1.0, 0.3, 3.2],
  [88, 0.3, 0.13, 2], [104, 0.2, 0.1, 2],
  [131, 0.09, 0.26, 2], [158, 0.08, 0.18, 2],
  [243, 0.11, 0.1, 2.5], [292, 0.07, 0.08, 2.5],
];
export function coveIRData(sampleRate = 32000, seed = 7, { seconds = 1.0, rt60 = 0.85 } = {}) {
  const sr = sampleRate, n = Math.floor(seconds * sr), rand = mulberry32(seed);
  const decay = Math.exp(-6.907755 / (rt60 * sr));                       // -60 dB after rt60
  const fadeFrom = n - Math.floor(0.1 * sr);
  const chans = [new Float32Array(n), new Float32Array(n)];
  let energy = 0;
  chans.forEach((d, ch) => {
    for (const [ms, l, r, smear] of TAPS) {                               // smeared (dulled) reflections
      const i = Math.floor((ms + (rand() - 0.5) * 2) * 1e-3 * sr), a = (ch ? r : l) * (rand() < 0.5 ? -1 : 1);
      for (let j = 0; j < 12; j++) d[i + j] += a * Math.exp(-j / smear) * 0.55;
    }
    for (let k = 0; k < 14; k++) {                                        // sand and nearby rock
      const i = Math.floor((18 + 40 * rand()) * 1e-3 * sr);
      d[i] += 0.06 * rand() * (rand() < 0.5 ? -1 : 1);
    }
    const side = ch ? 0.88 : 1.12;                                        // the wall is on the left
    let lp1 = 0, lp2 = 0, env = 1, a = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if ((i & 63) === 0) a = 1 - Math.exp(-TAU * (1200 + 5200 * Math.exp(-t / 0.3)) / sr);
      const build = t < 0.08 ? 0 : t > 0.16 ? 1 : (t - 0.08) / 0.08;
      lp1 += a * (rand() * 2 - 1 - lp1);
      lp2 += a * (lp1 - lp2);
      d[i] += lp2 * build * env * 0.5 * side;
      env *= decay;
      if (i > fadeFrom) d[i] *= (n - i) / (n - fadeFrom);
    }
    for (let i = 0; i < n; i++) energy += d[i] * d[i];
  });
  const k = 1 / Math.sqrt(energy || 1);
  for (const d of chans) for (let i = 0; i < n; i++) d[i] *= k;
  return chans;
}

export function makeIRBuffer(ctx, chans, sampleRate) {
  const b = ctx.createBuffer(2, chans[0].length, sampleRate);
  b.copyToChannel(chans[0], 0);
  b.copyToChannel(chans[1], 1);
  return b;
}
