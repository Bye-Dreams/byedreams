// Cove soundscape: streaming texture generators — the single source of every noise and grain texture.
// Pure JS, no Web Audio, no imports: audio-worklet.js runs them on the audio thread (one generator per
// output channel) and audio-dsp.js uses them to pre-render the short one-shot buffers (and, only where
// AudioWorklet is unavailable, longer looped fallback textures).
//
//   createGen(kind, sampleRate, seed) -> { kind, fill(out: Float32Array, n ≤ 128), set(key, value) }
//
// Every stream is endless and non-repeating: each generator owns an xorshift32 state, so two voices of
// the same kind are uncorrelated (the old 2.5-6 s looped buffers repeated audibly; v5b audio-3). Grain
// kinds draw event times from unit-rate exponential countdowns, so a density change acts at once.
//   white, pink, brown   dense noises at RMS 0.2 (pink: Kellet's refined filter; brown: leaky integrator)
//   fizz                 dense foam: ~2200 bubble pops / s (Minnaert pitches 1.8-7.5 kHz, power-law sizes)
//   foam                 sparse clustered pops: foam left on the sand while the backwash drains
//   crackle              campfire: Poisson snaps with log-normal loudness and self-exciting flurries,
//                        resonant ticks, and the odd sap hiss (a fluttering 3-6 kHz whistle), high-passed
//   rustle               palm fronds: trains of leaflet knocks flapping at 9-28 Hz + stiff tip ticks
//   leaves               soft foliage: a dense haze of tiny grains over a breathy floor
//   chorus               a distant field of 16 crickets (pulse trains on 3.4-6.2 kHz carriers)
//   set('density', d)    event-rate multiplier of the grain kinds (crackle: the flame's flicker;
//                        rustle / leaves: the gust at the plant); 1 = nominal. Ignored by dense kinds.
// RMS at density 1 (gencal, 60 s at 32 kHz): white / pink / brown 0.20, fizz 0.13, foam 0.08,
// crackle 0.014 (crest ≈ 25 dB), rustle 0.047, leaves 0.08, chorus 0.15 — the old buffers' levels.
// Cost: 10-60 ns per sample per stream in Chrome (state is copied to locals per block; one shared
// white sample per sample drives every active noise grain).

const TAU = Math.PI * 2;
const BLOCK = 128;
const U31 = 4.656612873077393e-10;       // 2^-31: (s >>> 0) · U31 − 1 ∈ [-1, 1)
export const GEN_KINDS = ['white', 'pink', 'brown', 'fizz', 'foam', 'crackle', 'rustle', 'leaves', 'chorus'];

// xorshift32. u() → [0, 1) for events; white(o, n) → [-1, 1) for a whole block (state in a local).
class Rng {
  constructor(seed) {
    let s = (Math.imul((seed | 0) ^ 0x5bd1e995, 2654435761) ^ 0x9e3779b9) | 0;
    this.s = s === 0 ? 0x1234567 : s;
  }
  u() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s >>> 0) / 4294967296; }
  white(o, n) {
    let s = this.s;
    for (let i = 0; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; o[i] = (s >>> 0) * U31 - 1; }
    this.s = s;
  }
}
// standard normal (Box-Muller); exponential with unit rate
const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R.u())) * Math.cos(TAU * R.u());
const expo = (R) => -Math.log(1 - R.u());

// ------------------------------------------------------------------------------------ dense noises
function white(R) {
  return { fill(o, n) { R.white(o, n); for (let i = 0; i < n; i++) o[i] *= 0.3464; } };
}

// Paul Kellet's refined pink filter (-3 dB/oct within ~0.5 dB); 0.1143 = 0.2 / its RMS for uniform input.
function pinkFilter(R) {
  const st = new Float64Array(7), w = new Float32Array(BLOCK);
  return (o, n, k = 0.1143) => {
    R.white(w, n);
    let b0 = st[0], b1 = st[1], b2 = st[2], b3 = st[3], b4 = st[4], b5 = st[5], b6 = st[6];
    for (let i = 0; i < n; i++) {
      const x = w[i];
      b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852; b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
      o[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * k;
      b6 = x * 0.115926;
    }
    st[0] = b0; st[1] = b1; st[2] = b2; st[3] = b3; st[4] = b4; st[5] = b5; st[6] = b6;
  };
}
const pink = (R) => ({ fill: pinkFilter(R) });

// Leaky-integrated (-6 dB/oct above ~100 Hz) noise; 3.49 = 0.2 / its RMS.
function brown(R) {
  const st = new Float64Array(1);
  return {
    fill(o, n) {
      R.white(o, n);
      let b = st[0];
      for (let i = 0; i < n; i++) { b = (b + 0.02 * o[i]) / 1.02; o[i] = b * 3.49; }
      st[0] = b;
    },
  };
}

// ------------------------------------------------------------------------------------ grain pools
// Decaying resonators (bubble pops, wood ticks): y[n] = c·y[n-1] − r²·y[n-2], started at amp·r·sin(w).
class Resonators {
  constructor(max) {
    this.max = max; this.na = 0;
    this.y1 = new Float32Array(max); this.y2 = new Float32Array(max); this.c = new Float32Array(max);
    this.r2 = new Float32Array(max); this.left = new Int32Array(max); this.wait = new Int32Array(max);
  }
  add(freq, tauSamples, amp, delay, sr) {
    const j = this.na;
    if (j >= this.max) return;
    const w = TAU * freq / sr, r = Math.exp(-1 / tauSamples);
    this.y1[j] = amp * r * Math.sin(w); this.y2[j] = 0; this.c[j] = 2 * r * Math.cos(w); this.r2[j] = r * r;
    this.left[j] = Math.ceil(tauSamples * 4.5); this.wait[j] = delay; this.na = j + 1;   // 4.5 τ: −39 dB
  }
  // add the next `n` samples of every active resonator into o[from..from+n)
  mix(o, from, n) {
    const { y1, y2, c, r2, left, wait } = this;
    let na = this.na;
    for (let j = 0; j < na;) {
      let a = y1[j], b = y2[j], i = from, end = from + n;
      const cc = c[j], rr = r2[j];
      if (wait[j] > 0) { const w = Math.min(wait[j], n); wait[j] -= w; i += w; }
      let l = left[j];
      for (; i < end && l > 0; i++, l--) { o[i] += a; const y = cc * a - rr * b; b = a; a = y; }
      if (l <= 0) {                               // finished: swap-remove
        na--; y1[j] = y1[na]; y2[j] = y2[na]; c[j] = c[na]; r2[j] = r2[na]; left[j] = left[na]; wait[j] = wait[na];
        continue;
      }
      y1[j] = a; y2[j] = b; left[j] = l; j++;
    }
    this.na = na;
  }
}

// Exponentially decaying noise bursts (snaps, leaflet knocks). One white sample per output sample
// drives every active burst (the bursts rarely overlap, so this is indistinguishable from independent
// noise and much cheaper). env(o, from, n) writes the summed envelope; the caller multiplies.
class Bursts {
  constructor(max) { this.max = max; this.na = 0; this.amp = new Float32Array(max); this.dec = new Float32Array(max); this.left = new Int32Array(max); this.wait = new Int32Array(max); }
  add(lenSamples, a, delay = 0) {
    const j = this.na;
    if (j >= this.max || lenSamples < 1) return;
    this.amp[j] = a; this.dec[j] = Math.exp(-3 / lenSamples); this.left[j] = lenSamples | 0; this.wait[j] = delay; this.na = j + 1;
  }
  env(o, from, n) {
    const { amp, dec, left, wait } = this;
    let na = this.na;
    for (let j = 0; j < na;) {
      let i = from, a = amp[j], l = left[j];
      const end = from + n, d = dec[j];
      if (wait[j] > 0) { const w = Math.min(wait[j], n); wait[j] -= w; i += w; }
      for (; i < end && l > 0; i++, l--) { o[i] += a; a *= d; }
      if (l <= 0) { na--; amp[j] = amp[na]; dec[j] = dec[na]; left[j] = left[na]; wait[j] = wait[na]; continue; }
      amp[j] = a; left[j] = l; j++;
    }
    this.na = na;
  }
}

// Event times for a Poisson process of `rate` events / s × density: unit-rate exponential countdowns, so
// a density change applies immediately. each(n, perSample, fn) calls fn(i) at the events in the block.
class Events {
  constructor(R) { this.R = R; this.e = expo(R); }
  each(n, perSample, fn) {
    if (perSample <= 0) return;
    let e = this.e, i = 0;
    while (true) {
      const steps = Math.ceil(e / perSample);           // samples until the countdown reaches 0
      if (i + steps > n) { e -= (n - i) * perSample; break; }
      i += steps;
      e = expo(this.R);
      fn(i - 1);
    }
    this.e = e;
  }
}

// One-pole high-pass, in place. The state is flushed to zero once it is negligible: between sparse
// snaps it would otherwise decay into subnormal numbers, which are ~100x slower to compute.
function highpass(st, o, n, a) {
  let y = st[0], x1 = st[1];
  for (let i = 0; i < n; i++) { const x = o[i]; y = a * (y + x - x1); x1 = x; o[i] = y; }
  st[0] = Math.abs(y) < 1e-15 ? 0 : y; st[1] = x1;
}

// ------------------------------------------------------------------------------------ foam
// Bubbles bursting: Minnaert resonances f ≈ 3.3 / R(mm) kHz for radii ~0.3-2 mm, decaying in a few
// cycles; loudness follows a steep power law, so most pops are faint.
function bubbles(R, sr, { rate, cluster = 1, fMin, fMax, tauMin, tauMax, power, gain }) {
  const pool = new Resonators(96), ev = new Events(R);
  let density = 1;
  // a pop (or a small cluster of pops, scattered over 12 ms) starting `delay` samples from the pool's position
  const pop = (delay) => {
    const k = cluster > 1 ? 1 + Math.floor(R.u() * cluster * 2) : 1;
    for (let c = 0; c < k; c++) {
      const f = fMin * Math.pow(fMax / fMin, R.u());
      const a = Math.pow(R.u(), power) * (R.u() < 0.5 ? -gain : gain);
      pool.add(f, (tauMin + R.u() * (tauMax - tauMin)) * 1e-3 * sr, a, delay + (cluster > 1 ? Math.floor(R.u() * 0.012 * sr) : 0), sr);
    }
  };
  return {
    set(k, v) { if (k === 'density') density = Math.max(0, v); },
    fill(o, n) {
      for (let i = 0; i < n; i++) o[i] = 0;
      // events start at their sample: run the pool up to each event, then add it there
      let done = 0;
      ev.each(n, (rate / cluster) * density / sr, (i) => {
        if (i > done) { pool.mix(o, done, i - done); done = i; }
        pop(0);
      });
      if (n > done) pool.mix(o, done, n - done);
    },
  };
}

// ------------------------------------------------------------------------------------ fire
// Campfire crackle. Snaps arrive as a self-exciting Poisson process: a base rate of ~10 / s × density
// (the flame's flicker: 3-35 / s), and any snap may kick a flurry (+40 / s, relaxing over a dozen
// snaps, so a flurry is a short rattle of 10-30 snaps). Loudness is log-normal (σ 0.7: most snaps
// small, a few sharp); a smooth saturator (x / √(1 + (x/c)²), c = 0.18) rounds the loudest off so the
// stream's crest stays near 25 dB and a snap never spikes the mix's true peak. A snap is a
// sub-millisecond noise burst, sometimes with a resonant 1.8-6 kHz tick. Now and then wet wood vents
// sap: a soft, fluttering, narrow 3-6 kHz hiss for 0.3-1.4 s. One-pole high-pass at 700 Hz (snaps,
// not thumps).
function crackle(R, sr) {
  const bursts = new Bursts(48), ticks = new Resonators(24), snapEv = new Events(R), hissEv = new Events(R);
  const env = new Float32Array(BLOCK), w = new Float32Array(BLOCK), hp = new Float64Array(2);
  const hpA = Math.exp(-TAU * 700 / sr);
  let density = 1, burst = 0;
  // sap hiss: one voice at a time (RBJ band-pass, constant 0 dB peak)
  const hs = new Float64Array(4);
  let hissLeft = 0, hissLen = 1, hissAmp = 0, hb0 = 0, ha1 = 0, ha2 = 0, flut = 0.7;
  const snap = (i) => {
    burst = Math.max(0, burst * 0.85 + (R.u() < 0.06 ? 1 : 0));
    const a = Math.min(0.9, 0.2 * Math.exp(0.7 * gauss(R)));
    bursts.add(Math.floor((0.15 + R.u() * 1.6) * 1e-3 * sr), a, i);
    if (R.u() < 0.3) ticks.add(1800 + R.u() * 4200, (0.3 + R.u()) * 1e-3 * sr, a * 0.8 * (R.u() < 0.5 ? -1 : 1), i, sr);
  };
  const startHiss = () => {
    if (hissLeft > 0) return;
    const f = 3000 + 3200 * R.u(), Q = 3 + 4 * R.u(), wv = TAU * f / sr, al = Math.sin(wv) / (2 * Q), a0 = 1 + al;
    hb0 = al / a0; ha1 = -2 * Math.cos(wv) / a0; ha2 = (1 - al) / a0;
    hissLen = hissLeft = Math.floor((0.3 + 1.1 * R.u()) * sr);
    hissAmp = 0.5 + 0.9 * R.u();
  };
  return {
    set(k, v) { if (k === 'density') density = Math.max(0, v); },
    fill(o, n) {
      for (let i = 0; i < n; i++) { env[i] = 0; o[i] = 0; }
      snapEv.each(n, (10 * density + 40 * Math.min(1, burst)) / sr, snap);
      hissEv.each(n, (0.08 * Math.sqrt(density)) / sr, startHiss);      // ~ one every 12 s at density 1
      bursts.env(env, 0, n);
      ticks.mix(o, 0, n);
      R.white(w, n);
      for (let i = 0; i < n; i++) o[i] += env[i] * w[i];
      highpass(hp, o, n, hpA);
      for (let i = 0; i < n; i++) { const x = o[i] * 7; o[i] = x / Math.sqrt(1 + x * x * 30.9); }   // ceiling 0.18
      // the sap hiss is added after the saturator, at about half the crackle's RMS (a soft whistle)
      if (hissLeft > 0) {
        R.white(w, n);
        let x1 = hs[0], x2 = hs[1], y1 = hs[2], y2 = hs[3], left = hissLeft, fl = flut;   // locals: hot loop
        const b0 = hb0, a1 = ha1, a2 = ha2, k = hissAmp * 0.07, len = hissLen, att = 1 / (0.04 * sr), rel = 1 / (0.15 * sr);
        for (let i = 0; i < n && left > 0; i++, left--) {
          const x = w[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2;
          x2 = x1; x1 = x; y2 = y1; y1 = y;
          if ((i & 15) === 0) fl += 0.03 * ((R.u() < 0.5 ? 0.35 : 1) - fl);         // the whistle wavers
          o[i] += y * k * Math.min(1, (len - left) * att) * Math.min(1, left * rel) * fl;
        }
        hs[0] = x1; hs[1] = x2; hs[2] = y1; hs[3] = y2; hissLeft = left; flut = fl;
      }
      burst *= Math.pow(0.97, n / 128);       // a quiet fire does not hold a flurry forever
    },
  };
}

// ------------------------------------------------------------------------------------ foliage
// Palm fronds in the wind: leaflets flap in short trains (9-28 Hz, 0.08-0.5 s) and knock together,
// stiff tips tick, a breathy floor carries it. density (the gust) scales the train and tick rates, so a
// lull is a few dry ticks and a gust a busy clatter. One-pole high-pass at 500 Hz.
function rustle(R, sr) {
  const bursts = new Bursts(128), trainEv = new Events(R), tickEv = new Events(R), floor = pinkFilter(R);
  const MAXT = 24, tNext = new Float32Array(MAXT), tStep = new Float32Array(MAXT), tPos = new Float32Array(MAXT);
  const tDur = new Float32Array(MAXT), tAmp = new Float32Array(MAXT);
  const env = new Float32Array(BLOCK), w = new Float32Array(BLOCK), hp = new Float64Array(2);
  const hpA = Math.exp(-TAU * 500 / sr);
  let nt = 0, density = 1;
  const train = (i) => {
    if (nt >= MAXT) return;
    const hz = 9 + 19 * R.u();
    tStep[nt] = sr / hz; tNext[nt] = i; tPos[nt] = -i;
    tDur[nt] = (0.08 + 0.42 * R.u()) * sr; tAmp[nt] = 0.25 + 0.75 * R.u() * R.u(); nt++;
  };
  const tick = (i) => bursts.add(Math.floor((0.2 + 0.4 * R.u()) * 1e-3 * sr), 0.6 * Math.pow(R.u(), 1.5), i);
  return {
    set(k, v) { if (k === 'density') density = Math.max(0, v); },
    fill(o, n) {
      trainEv.each(n, 16 * density / sr, train);
      tickEv.each(n, 22 * density / sr, tick);
      // each train schedules its knocks inside this block (grain onsets at sample offsets)
      for (let j = 0; j < nt;) {
        while (tNext[j] < n) {
          const at = Math.max(0, tNext[j] | 0), p = tPos[j] + at;
          if (p >= tDur[j]) break;
          const wv = Math.sin(Math.PI * Math.max(0, p) / tDur[j]);          // the train swells and fades
          bursts.add(Math.floor((0.6 + 1.9 * R.u()) * 1e-3 * sr), tAmp[j] * wv * (0.5 + 0.5 * R.u()), at);
          tNext[j] += tStep[j] * (0.8 + 0.4 * R.u());
        }
        tNext[j] -= n; tPos[j] += n;
        if (tPos[j] >= tDur[j]) {
          nt--; tNext[j] = tNext[nt]; tStep[j] = tStep[nt]; tPos[j] = tPos[nt]; tDur[j] = tDur[nt]; tAmp[j] = tAmp[nt];
          continue;
        }
        j++;
      }
      for (let i = 0; i < n; i++) env[i] = 0;
      bursts.env(env, 0, n);
      R.white(w, n);
      floor(o, n, 0.1143 * 0.25);
      for (let i = 0; i < n; i++) o[i] += env[i] * w[i];
      highpass(hp, o, n, hpA);
      for (let i = 0; i < n; i++) o[i] *= 1.3;
    },
  };
}

// Soft foliage (sea grape, ferns, vines): a dense haze of tiny grains, dulled by a 2-pole 6.5 kHz
// low-pass, over a breathy floor; one-pole high-pass at 350 Hz. Much smoother than rustle.
function leaves(R, sr) {
  const bursts = new Bursts(48), ev = new Events(R), floor = pinkFilter(R);
  const env = new Float32Array(BLOCK), w = new Float32Array(BLOCK), fl = new Float32Array(BLOCK), st = new Float64Array(4);
  const lpA = 1 - Math.exp(-TAU * 6500 / sr), hpA = Math.exp(-TAU * 350 / sr);
  let density = 1;
  const grain = (i) => { const r = R.u(); bursts.add(Math.floor((0.3 + 0.9 * R.u()) * 1e-3 * sr), r * r, i); };
  return {
    set(k, v) { if (k === 'density') density = Math.max(0, v); },
    fill(o, n) {
      ev.each(n, 1400 * density / sr, grain);
      for (let i = 0; i < n; i++) env[i] = 0;
      bursts.env(env, 0, n);
      R.white(w, n);
      floor(fl, n, 0.1143 * 0.3);
      let l1 = st[0], l2 = st[1], y = st[2], x1 = st[3];
      for (let i = 0; i < n; i++) {
        l1 += lpA * (env[i] * w[i] - l1);
        l2 += lpA * (l1 - l2);
        const x = l2 + fl[i];
        y = hpA * (y + x - x1); x1 = x;
        o[i] = y * 0.97;
      }
      st[0] = Math.abs(l1) < 1e-15 ? 0 : l1; st[1] = Math.abs(l2) < 1e-15 ? 0 : l2; st[2] = y; st[3] = x1;   // no subnormals
    },
  };
}

// ------------------------------------------------------------------------------------ insects
// A distant field of 16 crickets: each a pulse train (wing strokes at 18-45 Hz, a sin² gate over 60 %
// of the stroke) on a 3.4-6.2 kHz carrier, chirping in groups of 2-6 strokes or trilling, at its own
// loudness, now and then pausing for a few seconds. Summed: the shimmering, never-quite-steady bed of a
// tropical night. Carriers are rotating phasors (renormalised every stroke), the gate a sine table.
const GATE = (() => { const t = new Float32Array(1025); for (let i = 0; i <= 1024; i++) { const s = Math.sin(Math.PI * i / 1024); t[i] = s * s; } return t; })();
function chorus(R, sr) {
  const K = 16;
  const re = new Float64Array(K), im = new Float64Array(K), cw = new Float64Array(K), sw = new Float64Array(K);
  const per = new Float32Array(K), pos = new Float32Array(K), amp = new Float32Array(K), strokes = new Int32Array(K);
  const gap = new Float32Array(K), trill = new Uint8Array(K);
  function phrase(k) {   // the next chirp / trill and the silence before it
    const pulse = sr / per[k];
    strokes[k] = trill[k] ? Math.floor(pulse * (0.8 + 2.5 * R.u())) : 2 + Math.floor(R.u() * 5);
    gap[k] = (trill[k] ? 0.6 + 1.6 * R.u() : 0.25 + 0.45 * R.u()) * sr;
    if (R.u() < 0.03) gap[k] += (2 + 4 * R.u()) * sr;            // falls silent for a while
  }
  for (let k = 0; k < K; k++) {
    const f = 3400 + 2800 * R.u(), wv = TAU * f / sr;
    cw[k] = Math.cos(wv); sw[k] = Math.sin(wv); re[k] = 1; im[k] = 0;
    per[k] = sr / (18 + 27 * R.u()); amp[k] = (0.15 + 0.85 * R.u() * R.u()) * 0.54; trill[k] = R.u() < 0.3 ? 1 : 0;
    phrase(k);
    gap[k] = R.u() * 0.6 * sr;
  }
  return {
    fill(o, n) {
      for (let i = 0; i < n; i++) o[i] = 0;
      for (let k = 0; k < K; k++) {
        let r = re[k], m = im[k], p = pos[k], g = gap[k], i = 0;
        if (g >= n) { gap[k] = g - n; continue; }
        if (g > 0) { i = Math.ceil(g); g = 0; }
        const c = cw[k], s = sw[k], P = per[k], a = amp[k], gs = 1024 / (0.6 * P), on = 0.6 * P;
        for (; i < n; i++) {
          if (g > 0) { if (--g > 0) continue; }
          if (p < on) o[i] += a * GATE[(p * gs) | 0] * r;
          const nr = r * c - m * s; m = r * s + m * c; r = nr;
          if (++p >= P) {
            p -= P;
            const l = 1 / Math.sqrt(r * r + m * m); r *= l; m *= l;
            if (--strokes[k] <= 0) { phrase(k); g = gap[k]; }
          }
        }
        re[k] = r; im[k] = m; pos[k] = p; gap[k] = Math.max(0, g);
      }
    },
  };
}

// ------------------------------------------------------------------------------------ factory
export function createGen(kind, sampleRate, seed = 1) {
  const R = new Rng(seed), sr = sampleRate;
  let g;
  switch (kind) {
    case 'pink': g = pink(R); break;
    case 'brown': g = brown(R); break;
    case 'fizz': g = bubbles(R, sr, { rate: 2200, fMin: 1800, fMax: 7500, tauMin: 0.3, tauMax: 1.4, power: 2.5, gain: 0.48 }); break;
    case 'foam': g = bubbles(R, sr, { rate: 260, cluster: 3, fMin: 1000, fMax: 7000, tauMin: 0.5, tauMax: 2.4, power: 2.0, gain: 0.53 }); break;
    case 'crackle': g = crackle(R, sr); break;
    case 'rustle': g = rustle(R, sr); break;
    case 'leaves': g = leaves(R, sr); break;
    case 'chorus': g = chorus(R, sr); break;
    default: g = white(R);
  }
  return { kind, fill: g.fill, set: g.set || (() => {}) };
}
