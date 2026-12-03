// Cove soundscape: offline verification. Nobody on the team can listen to the headless browser, so the
// mix is checked numerically (and visually, via the optional spectrograms).
//
//   renderPreview(seconds = 24, { seed, runs, spectrogram, cpu }) -> Promise<report>
//     runs        names from RUNS below (default: all)
//     spectrogram true → each run also returns { bands (Hz), frames: [[dB × bands] × 10/s] }
//     cpu         true (default) → one more full-mix blue-hour render, timed
//     music       true → also measure the owner's track at the default sliders and at full (musicDefaults, musicFull)
//
// Each run builds the exact live graph (SoundGraph, with the texture worklet when the browser has it)
// inside an OfflineAudioContext at the live sample rate with the listener at layout.VIEW, drives it every
// 0.1 s via suspend()/resume() exactly like the live update loop (setSurf with a simulated water clock,
// setWind with the classic gust field, setSceneWind / setHillWind for the v11 scene beds, tick) and fires scripted
// events: rock spray 'wave:break's at the arch's right leg and a 'section:changed' open (5 s) + close
// (13 s). Full mixes at golden / blue / dawn (v8: three phases, no daytime; sliders at 1, and the UI defaults) and every layer
// solo (muted layers still run, so the reverb and the voice budget behave as live). v11: the same for the
// painted cove (cove 'painted': its own shore and leaves) and the scenes Contact, Notes and Experience. Per run:
//   peak / peakDb (sample peak), clipped (samples ≥ 0.99), rmsDb, lufs (ungated BS.1770 K-weighted
//   loudness of the whole render), lufsI (gated integrated loudness, BS.1770-4), lufsMax / lufsMin (max / min momentary loudness, 400 ms windows),
//   dc (per-channel mean), nan (non-finite samples), voices (peak one-shot voices), ms (wall clock).
// cpu: realtimeFactor = audio seconds rendered per wall-clock second, scheduler stepping included (the
// live audio-thread load is roughly 1 / realtimeFactor of one core; noisy on a busy machine).
import { SoundGraph, LAYER_NAMES } from './audio-graph.js';
import { noiseData, coveIRData, fft } from './audio-dsp.js';
import { findWaterline, paintedWaterline, setListener, listenerPose } from './audio-space.js';
import { VIEW } from '../layout.js';
import { fallbackGust } from './audio-wind.js';
import { musicLevel } from './audio-music.js';
import { loadPaintedSurf, createRockGate, createCoveRockMirror } from './audio-surf.js';
import { surfState } from '../world/water-waves.js';

const SR = 32000, STEP = 0.1, PERIOD = 8.2;
// [day, sunset, night] = the sky palette's weights per phase (js/world/sky-palette.js KEYS) + morning (audio.js morningOf)
const TOD = { golden: [0, 1, 0, 0], blue: [0, 0.2, 0.8, 0], dawn: [0.05, 0.3, 0.65, 1] };
// The UI's default sliders (js/ui/settings.js DEFAULTS.volumes; keep in step with it)
export const UI_DEFAULTS = { master: 0.5, music: 0.6, ambience: 0.7, effects: 0.6 };
// name: [solo layers or null (= full mix), time of day, volumes (null = every slider at 1), scene (v9: true =
//        'contact'; v11: 'contact' | 'notes' | 'experience'; false = the cove), swash parts, cove ('classic' default | 'painted')]
const P = 'painted';
const RUNS = {
  mixGolden: [null, 'golden'], mixBlue: [null, 'blue'], mixDawn: [null, 'dawn'],
  defaultsGolden: [null, 'golden', UI_DEFAULTS], defaultsBlue: [null, 'blue', UI_DEFAULTS], defaultsDawn: [null, 'dawn', UI_DEFAULTS],
  ambienceGolden: [['sea', 'wind', 'insects'], 'golden'], effectsGolden: [['swash', 'rocks', 'drips', 'cue'], 'golden'],
  sea: [['sea'], 'golden'], swash: [['swash'], 'golden'], rocks: [['rocks'], 'golden'], wind: [['wind'], 'golden'],
  insects: [['insects'], 'blue'], drips: [['drips'], 'blue'],
  cue: [['cue'], 'golden'],
  // v11: the painted cove (its shore, its leaves in the shared wind field, a little of the cave reverb)
  paintedGolden: [null, 'golden', null, false, null, P], paintedBlue: [null, 'blue', null, false, null, P], paintedDawn: [null, 'dawn', null, false, null, P],
  paintedDefaultsGolden: [null, 'golden', UI_DEFAULTS, false, null, P], paintedDefaultsBlue: [null, 'blue', UI_DEFAULTS, false, null, P],
  paintedDefaultsDawn: [null, 'dawn', UI_DEFAULTS, false, null, P],
  paintedSwash: [['swash'], 'golden', null, false, null, P], leaves: [['leaves'], 'golden', null, false, null, P],
  // v11 pass 2: the painted cove is blue hour only; its rock splashes alone (audio-sea.js rockSplash)
  paintedRocks: [['rocks'], 'blue', null, false, null, P], paintedLeavesBlue: [['leaves'], 'blue', null, false, null, P],
  // v11: Notes (the canopy) and Experience (the sky), full mix with the cove faded out
  notesMix: [null, 'blue', null, 'notes', null, P], notesDefaults: [null, 'blue', UI_DEFAULTS, 'notes', null, P],
  experienceMix: [null, 'blue', null, 'experience', null, P], experienceDefaults: [null, 'blue', UI_DEFAULTS, 'experience', null, P],
  // the swash layer's parts alone (audio-sea.js PARTS): the waves themselves vs the foam / fizz on the sand
  swashWaves: [['swash'], 'golden', null, false, ['rush', 'brk', 'thump']],
  swashRush: [['swash'], 'golden', null, false, ['rush']], swashBreak: [['swash'], 'golden', null, false, ['brk', 'thump']],
  swashFizz: [['swash'], 'golden', null, false, ['fizz']], swashFoam: [['swash'], 'golden', null, false, ['foam']],
  // v9: the Contact world's hill (v11 Part H: the recorded bed, audio-contact-bed.js), full mix with the cove faded out
  contactMix: [null, 'blue', null, true], contactDefaults: [null, 'blue', UI_DEFAULTS, true],
  hill: [['hill'], 'blue', null, true],
};
// [time s, action, ...args] — rock spray at the right leg (water.js' spray sites), the section cue
const SCRIPT = [
  [2.4, 'wave', [26, 0.4, -32], 0.8, 'rock'], [5.0, 'cue', true], [13.0, 'cue', false], [21.5, 'wave', [26, 0.4, -32], 0.9, 'rock'],
];
// v11 pass 2, the painted cove: its camera is the listener (as live, audio.js placeListener). Shell fix r1: no
// scripted rock events any more — the painted runs drive the graph with the cove's own surf clock
// (water-waves.js surfState at scene time PAINTED_T0 + t, uWaveCycle included) and take their rock hits, the
// waterline and the moving near break from audio-surf.js exactly as the live page does (what is measured is
// what the site plays). Shell fix r2: the cove now names its own rock hits (a volley per crest); the run
// replays that rule (audio-surf.js createCoveRockMirror) through the same one-per-crest gate as live.
const PAINTED_POSE = () => {
  const c = typeof window !== 'undefined' && window.__env && window.__env.cove === 'painted' && window.__env.flags && window.__env.flags.cam;
  return Array.isArray(c) && c.length >= 6 ? [c.slice(0, 3), c.slice(3, 6)] : [[0, 2, 0], [0, 13.1, -100]];
};
const PAINTED_SCRIPT = () => [[5.0, 'cue', true], [13.0, 'cue', false]];
// scene time of the painted runs' start: a stretch with a set (the live cove's clock is env.time, any value)
const PAINTED_T0 = 52;
// The water clock (as js/world/water-waves.js): cycle strengths 0.4..1 with a set of three big waves.
const strengthOf = (cycle) => [0.5, 0.62, 0.55, 0.92, 1.0, 0.86, 0.45, 0.58][cycle % 8];

function heightAtOrNull() {
  const env = typeof window !== 'undefined' && window.__env;
  return env && typeof env.heightAt === 'function' ? env.heightAt : null;
}

async function renderOne(seconds, { solo, tod, seed, ir, waterline, volumes, contact, parts, cove = 'classic', surf = null }) {
  const oac = new OfflineAudioContext(2, Math.round(SR * seconds), SR);
  const worklet = await SoundGraph.prepare(oac);
  const data = noiseData(SR, seed, { fallback: !worklet });
  const pose = listenerPose();                   // the live page's listener, put back after this render
  if (cove === 'painted') setListener(...PAINTED_POSE()); else setListener(VIEW.position, VIEW.target);
  const painted = cove === 'painted';
  const line = painted ? paintedWaterline(surf && surf.shoreline) : waterline;
  const g = new SoundGraph(oac, { seed, data, ir, worklet, cove, world: { waterline: line, crest: painted && surf ? surf.crest : null }, solo: solo ? new Set(solo) : null, parts, lookahead: STEP + 0.05 });
  const mirror = painted && surf ? createCoveRockMirror(surf) : null, gate = painted && surf ? createRockGate(surf) : null, hits = [], ss = {};
  let rockHits = 0;
  g.fade.gain.value = 1;
  if (volumes) g.setVolumes(volumes);   // ramps settle long before the analysis starts (1.5 s)
  g.setTod(...TOD[tod]);
  const scene = contact === true ? 'contact' : contact || null;
  if (scene) g.setScene(scene, 0.03);
  // v11 Part H: the recorded beds (Contact, Notes) fetch and decode their clips on enable: wait for them, so
  // the render hears them from its first grain (the live page starts them as the clips arrive)
  await Promise.all([g.hill, g.canopy].map((b) => b.ready?.()));
  const events = (cove === 'painted' ? PAINTED_SCRIPT() : SCRIPT).filter((e) => e[0] < seconds - 0.5);
  let next = 0;
  const step = (t) => {
    if (painted) {
      surfState(PAINTED_T0 + t, ss);
      g.setSurf(ss.phase, ss.period, ss.strength, ss.cycle);
      if (mirror && !scene) {
        hits.length = 0;
        mirror.step(PAINTED_T0 + t, hits);
        for (const ev of hits) { const e = gate.push(ev, PAINTED_T0 + t); if (e) { rockHits++; g.waveBreak(e.pos, e.strength, t, 'rock'); } }
        const e = gate.poll(PAINTED_T0 + t);
        if (e) { rockHits++; g.waveBreak(e.pos, e.strength, t, 'rock'); }
      }
    } else {
      const cyc = Math.floor(t / PERIOD);
      g.setSurf((t / PERIOD) % 1, PERIOD, strengthOf(cyc));
    }
    if (!scene) g.setWind((x, z) => fallbackGust(x, z, t + 140));
    if (scene === 'contact') g.setHillWind(t + 40);
    g.setSceneWind(t + 140);
    g.tick(t);
    while (next < events.length && events[next][0] < t + STEP) {
      const [te, action, a, b, kind] = events[next++];
      if (action === 'wave') g.waveBreak(a, b, te, kind); else if (action === 'cue') g.cue(a, te);
    }
  };
  step(0);
  for (let i = 1; i * STEP < seconds - 1e-6; i++) {
    const t = (Math.round((i * STEP * SR) / 128) * 128) / SR;
    if (t >= seconds) break;
    oac.suspend(t).then(() => { step(t); oac.resume(); });
  }
  const buffer = await oac.startRendering();
  setListener(...pose);
  return { buffer, voices: g.peakVoices, worklet, rockHits, gate: gate ? { ...gate.stats } : null };
}

// ------------------------------------------------------------------------------------ analysis
// BS.1770 K-weighting at any sample rate (high shelf + RLB high-pass, RBJ forms as in pyloudnorm).
function kCoefficients(fs) {
  const shelf = (() => {
    const G = 3.999843853973347, Q = 0.7071752369554196, fc = 1681.974450955533;
    const A = Math.pow(10, G / 40), w = 2 * Math.PI * fc / fs, al = Math.sin(w) / (2 * Q), cs = Math.cos(w), sA = 2 * Math.sqrt(A) * al;
    const a0 = (A + 1) - (A - 1) * cs + sA;
    return {
      b: [A * ((A + 1) + (A - 1) * cs + sA) / a0, -2 * A * ((A - 1) + (A + 1) * cs) / a0, A * ((A + 1) + (A - 1) * cs - sA) / a0],
      a: [2 * ((A - 1) - (A + 1) * cs) / a0, ((A + 1) - (A - 1) * cs - sA) / a0],
    };
  })();
  const hp = (() => {
    const Q = 0.5003270373238773, fc = 38.13547087602444, w = 2 * Math.PI * fc / fs, al = Math.sin(w) / (2 * Q), cs = Math.cos(w);
    const a0 = 1 + al;
    return { b: [1 / a0, -2 / a0, 1 / a0], a: [-2 * cs / a0, (1 - al) / a0] };
  })();
  return [shelf, hp];
}
function kWeight(x, coeffs) {
  let y = x;
  for (const { b, a } of coeffs) {
    const out = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      x2 = x1; x1 = y[i]; y2 = y1; y1 = v; out[i] = v;
    }
    y = out;
  }
  return y;
}

const db = (v) => (v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -Infinity);
const lufsOf = (ms) => (ms > 0 ? +(-0.691 + 10 * Math.log10(ms)).toFixed(1) : -Infinity);

// Log-frequency spectrogram (mono sum): 40 bands 60 Hz … 15 kHz, 10 frames per second, dB (rounded).
function spectrogram(chans) {
  const N = 2048, hop = SR / 10, n = chans[0].length, bands = [];
  for (let k = 0; k <= 40; k++) bands.push(60 * Math.pow(15000 / 60, k / 40));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const frames = [];
  for (let s = 0; s + N <= n; s += hop) {
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = 0.5 * (chans[0][s + i] + chans[1][s + i]) * win[i];
    fft(re, im);
    const row = [];
    for (let b = 0; b < 40; b++) {
      const lo = Math.max(1, Math.floor(bands[b] * N / SR)), hi = Math.max(lo + 1, Math.ceil(bands[b + 1] * N / SR));
      let e = 0;
      for (let k = lo; k < hi; k++) e += re[k] * re[k] + im[k] * im[k];
      row.push(Math.round(10 * Math.log10(e / (hi - lo) + 1e-12)));
    }
    frames.push(row);
  }
  return { bands: bands.map((f) => Math.round(f)), frames };
}

function analyse(buffer, withSpec) {
  const chans = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const n = chans[0].length;
  let peak = 0, sq = 0, nan = 0, clipped = 0;
  const dc = chans.map((d) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const v = d[i];
      if (!Number.isFinite(v)) { nan++; continue; }
      s += v; sq += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a >= 0.99) clipped++;
    }
    return +(s / n).toExponential(2);
  });
  const coeffs = kCoefficients(SR);
  const k = chans.map((d) => kWeight(d, coeffs));
  const win = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
  const cum = k.map((d) => { const c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + d[i] * d[i]; return c; });
  let maxMs = 0, minMs = Infinity;
  const momentary = [], blocks = [];
  for (let s = Math.round(1.5 * SR); s + win <= n; s += hop) {          // skip the first 1.5 s (start-up)
    const ms = (cum[0][s + win] - cum[0][s] + cum[1][s + win] - cum[1][s]) / win;
    maxMs = Math.max(maxMs, ms); minMs = Math.min(minMs, ms); blocks.push(ms);
    momentary.push(lufsOf(ms));
  }
  // BS.1770-4 gated integrated loudness of the 400 ms blocks (75 % overlap): −70 LUFS absolute, then −10 LU relative
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const absG = blocks.filter((ms) => ms > Math.pow(10, (-70 + 0.691) / 10));
  const rel = mean(absG) * 0.1;
  const out = {
    peak: +peak.toFixed(3), peakDb: db(peak), clipped, rmsDb: db(Math.sqrt(sq / (2 * n))),
    lufs: lufsOf((cum[0][n] + cum[1][n]) / n), lufsI: lufsOf(mean(absG.filter((ms) => ms > rel))),
    lufsMax: lufsOf(maxMs), lufsMin: lufsOf(minMs), dc, nan,
  };
  if (withSpec) { out.spectrogram = spectrogram(chans); out.momentary = momentary; }
  return out;
}

export async function renderPreview(seconds = 24, { seed = 4242, runs = Object.keys(RUNS), spectrogram: spec = false, cpu = true, music = false } = {}) {
  const t0 = performance.now();
  const ir = coveIRData(SR, seed + 11);
  const synthMs = Math.round(performance.now() - t0);
  const waterline = findWaterline(heightAtOrNull());
  const surf = runs.some((n) => RUNS[n] && RUNS[n][5] === P)
    ? await loadPaintedSurf(new URL('../../', import.meta.url).href).catch(() => null) : null;
  const layers = {};
  for (const name of runs) {
    const [solo, tod, volumes, contact, parts, cove] = RUNS[name];
    const t1 = performance.now();
    const { buffer, voices, worklet, rockHits, gate } = await renderOne(seconds, { solo, tod, seed, ir, waterline, volumes, contact, parts, cove, surf });
    layers[name] = { ...analyse(buffer, spec), voices, worklet, ms: Math.round(performance.now() - t1), ...(cove === P ? { rockHits, gate } : {}) };
  }
  // The owner's track (audio-music.js), decoded and played through its slider gain, resampled to SR:
  // musicDefaults at the UI's default sliders, musicFull with master and music at 1.
  if (music) {
    const enc = await (await fetch(new URL('../../assets/audio/Cove.mp3', import.meta.url))).arrayBuffer();
    const track = await new OfflineAudioContext(2, SR, SR).decodeAudioData(enc);
    for (const [name, vols] of [['musicDefaults', UI_DEFAULTS], ['musicFull', { master: 1, music: 1 }]]) {
      const t1 = performance.now();
      const oac = new OfflineAudioContext(2, Math.ceil(track.duration * SR), SR);
      const src = oac.createBufferSource(), gain = oac.createGain();
      src.buffer = track; gain.gain.value = musicLevel(vols);
      src.connect(gain).connect(oac.destination); src.start(0);
      layers[name] = { ...analyse(await oac.startRendering(), false), voices: 0, worklet: false, ms: Math.round(performance.now() - t1) };
    }
  }
  let bench = null;
  if (cpu) {
    const tb = performance.now();
    await renderOne(seconds, { solo: null, tod: 'blue', seed, ir, waterline });
    const ms = performance.now() - tb;
    bench = { fullGraphMs: Math.round(ms), realtimeFactor: +((seconds * 1000) / ms).toFixed(1) };
  }
  const all = Object.values(layers);
  const checks = {
    noClipping: all.every((r) => r.clipped === 0),
    masterPeakBelow089: ['mixGolden', 'mixBlue', 'mixDawn'].every((k) => !layers[k] || layers[k].peak < 0.89),
    noNaN: all.every((r) => r.nan === 0),
    noDC: all.every((r) => r.dc.every((v) => Math.abs(v) < 1e-3)),
  };
  return {
    seconds, sampleRate: SR, synthMs, renderMs: Math.round(performance.now() - t0), checks, cpu: bench,
    waterline: waterline.map((p) => ({ pos: p.pos.map((v) => +v.toFixed(1)), d: +p.d.toFixed(1), source: p.source })),
    layerNames: LAYER_NAMES, layers,
  };
}
