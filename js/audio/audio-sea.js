// Cove soundscape: the sea. One system on a SoundGraph, three layers.
//
//   createSea(g) -> { setTod(now), surf(phase, period, strength, now, cycle?), wave(pos, strength, t), tick(now, until),
//                     info() -> { clock: 'water' | 'internal', period, audioPeriod, speed, phase } }
//   (period = the water's current cycle, uWave.y, in scene seconds; audioPeriod = the same cycle in audio
//    seconds = period / speed, where speed = scene time per audio second, ≈ 1 unless frames are slow)
//
// The near cove leads; the open ocean is a backdrop (v5b audio-2, audio-5).
//   swash (effects)  what the eye sees in front:
//     · the near break: two voices on the visible break line, centre and centre-right (the bore that
//       forms 12-15 m off the waterline from surf phase ~0.45 and rolls in). Each crescendos and
//       brightens as the bore approaches (a low roar, then the wash, then more and more fizz), and its
//       pan and distance follow the bore in; it collapses with a soft thump at the waterline (phase 0).
//       v11 (shell fix r1): with g.world.crest (the painted cove, audio-surf.js) both voices and the thump
//       stand, crest by crest, where THAT crest runs highest along the waterline (the shader's own
//       crestVariation(x, z, m), m = the cove's crest index from uWaveCycle), so the breaks move along the
//       beach as drawn; the classic cove keeps its two fixed azimuths.
//     · the swash: five voices spread along the real waterline (findWaterline). The uprush (a rushing
//       body that brightens as the sheet climbs the sand, surging and stalling with turbulence), the
//       turn at maximum run-up (phase ≈ 0.22), the backwash (dense fizz, then sparse foam crackle
//       thinning out; v10: both kept ~14 dB under the waves, they read as trickling water), the odd wavelet lapping in the lull. Run-up length and loudness vary along the
//       beach and the wave reaches the outer beach first (0.15-0.6 s across the stereo image).
//     Both go to the cove reverb (the left wall's slap) at about −8 dB.
//   sea (ambience)   the open ocean beyond the arch: a dark (nothing above ~600 Hz but a faint mid edge
//     by day), dry, wide bed from two independent streams; it swells once a cycle as the swell breaks
//     on the outer reefs, rises and falls with the sets of bigger waves, and ducks ~3 dB under each
//     near break. A faint, dark reef murmur at the sides of the mouth on set waves only.
//   rocks (effects)  a crash only where a set wave really throws spray at the arch's right leg (water's
//     far 'wave:break' rock bursts): a boom, a wash and a fizz placed at the spray site.
//
// Clock. Everything is a function of the surf phase, not of a fixed period (the water owner may warp
// it, v5b audio-11 / audio-15): every CTRL seconds tick() places a control point AHEAD seconds ahead,
// predicting the phase from the last observed env.uniforms.uWave.x and its rate in audio time, and every
// envelope param glides to its value there (setTargetAtTime, GLIDE), evaluated where the picture will be
// when that sample reaches the speakers (+ the context's output latency). The rate is NOT a per-frame
// difference quotient (v5d A1: audio time advances in render-quantum steps, so d phase / d audio time per
// frame scattered by ±50 % and the old one-sided outlier test biased it ~10 % slow — 'periods' of 11 s
// against a water range of 6.7–9.8 s). Within a cycle the water's phase runs at exactly 1 / uWave.y per
// scene second (water-waves.js: the warp only changes the rate at crests), so rate = speed / uWave.y,
// where speed = scene seconds per audio second, measured over ≥ 1 s windows from the phase itself
// (Δphase · uWave.y) and held to 0.5–1.5 (it is < 1 only while the main loop's frame-time cap slows the
// scene clock). uWave.x: 0 = the bore
// reaches the waterline and the uprush starts, ~0.22 = maximum run-up, then the backwash; uWave.z = this
// cycle's strength 0.4..1. If the phase stops moving (no water module, time frozen) an internal clock
// (period uWave.y or 8.2 s, sets of 3-5 bigger waves every ~60 s) takes over without a jump; a near
// 'wave:break' then re-anchors it. Persistent voices only use setTargetAtTime (continuous, click-free);
// their spectral motion is a cross-fade between fixed filters, never filter automation.
import { envelope } from './audio-dsp.js';
import { spatial, distanceGain, LISTENER, findWaterline } from './audio-space.js';

const REEF = [[-16, 0, -42], [21, 0, -46]];         // reef edge inside the mouth
const NEAR = 32;                                    // m: without a kind, a closer wave:break is the shore break
const STALE = 1.5;                                  // s: uWave.x not moving this long → internal clock
const ROCK_GAP = 6;                                 // s between rock crashes (ART_BIBLE §8: slow white water)
const ROCK_GAP_PAINTED = 2.2;                       // v11 pass 2: the painted cove's smaller splashes, several rocks
const CTRL = 0.06, AHEAD = 0.15, GLIDE = 0.04;      // s: control-point spacing, lead, glide
const SPEED_WIN = 1.0;                              // s of audio time per scene-speed measurement
const LAT_MAX = 0.2;                                // s: output latency compensation is capped here
const P_DEFAULT = 8.2;
const RUSH_FLOOR = 0.03, FOAM_FLOOR = 0.05;         // residual lapping / foam between waves (v7: halved, the hiss read as running water)
// v10 (owner, 2026-11-20: "I want waves sound, but there's also this water trickling ... way too loud"). The
// trickle was the swash's bubble textures: the backwash fizz (~2200 bubble pops / s) and the foam crackle
// left on the sand (sparse clustered pops, plus its floor between waves) — together they measured ~5 dB
// LOUDER than the waves themselves (offline, sliders at 1: fizz −28.7, foam −31.2, the waves (uprush, near
// break, thump) −31.6 LUFS). TRICKLE takes both down 16 dB and WAVE lifts the wave body 3 dB, so the
// foam sits ~14 dB under the waves (.snaps/v10/audio/levels.txt). The near break's own fizz is halved.
const WAVE = 1.4, TRICKLE = 0.16, BRK_FIZZ = 0.5;
const BED = 0.2, BED_EDGE = 0.3, REEF_LV = 0.28;    // open-ocean bed, its mid edge (× bed), reef murmur
const SWASH_DRY = 0.63, SWASH_WET = 0.12;           // swash voice level, reverb send
const BRK_DRY = 0.52, BRK_WET = 0.14;               // near-break voice level, reverb send
const BREAKERS = [{ az: 4, lead: 0 }, { az: 19, lead: 0.3 }];   // azimuth (deg) of their waterline anchor, s ahead
export const PARTS = ['rush', 'fizz', 'foam', 'brk', 'thump'];  // the swash layer's parts (offline preview solos)

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => { const d = Math.abs(x - c) / w; return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d); };
const frac = (x) => x - Math.floor(x);
// uWave.z (this cycle's strength, 0.4 … 1) → wave amplitude 0.3 … 1
const ampOf = (s) => 0.3 + 0.7 * clamp01((s - 0.4) / 0.6);
// the swash of the biggest set waves is softened above 0.75 (2:1): sets still stand out, but the uprush
// of a big one does not set the mix's true peak (the swash solo peaks at −6.2 dBFS with sliders at 1, 2026-11-20)
const knee = (a) => (a < 0.75 ? a : 0.75 + 0.5 * (a - 0.75));

// Swash voice levels at local phase x (0 = this voice's uprush starts), amplitude a, brightness b.
// (v11 Part P) the water's uprush now takes 0.45 of the cycle (js/world/water-waves.js SWASH.up; it was 0.22):
// these windows were drawn for the old curve, so the local phase is warped onto it (0.45 -> 0.22, 1 -> 0.95)
// and the uprush hiss, the turn and the backwash fizz stay in step with the water edge
const SWASH_UP = 0.45;
const warpSwash = (x) => (x < SWASH_UP ? x * (0.22 / SWASH_UP) : 0.22 + (x - SWASH_UP) * (0.73 / (1 - SWASH_UP)));
function swashLevels(x, a, b, lap, o) {
  x = warpSwash(x);
  o.lo = RUSH_FLOOR + a * 0.55 * sstep(0, 0.06, x) * (1 - 0.71 * sstep(0.16, 0.25, x)) * (1 - sstep(0.32, 0.58, x));
  o.hi = a * b * 0.7 * sstep(0.015, 0.1, x) * (1 - sstep(0.16, 0.235, x));
  o.fz = a * b * 0.85 * sstep(0.1, 0.19, x) * (1 - sstep(0.24, 0.45, x));
  o.fm = FOAM_FLOOR + a * 0.75 * sstep(0.19, 0.27, x) * (1 - sstep(0.3, 0.75, x));
  if (lap) { o.lo += 0.12 * lap.a * bump(x, lap.u, 0.05); o.fm += 0.25 * lap.a * bump(x, lap.u + 0.03, 0.08); }
  o.lo *= WAVE; o.hi *= WAVE; o.fz *= TRICKLE; o.fm *= TRICKLE;
}

// Near-break voice levels at phase w of the incoming bore (it reaches the waterline at w = 1 ≡ 0).
function breakerLevels(w, A, b, o) {
  if (w >= 0.45) {
    const form = sstep(0.45, 0.66, w), near = sstep(0.6, 0.985, w);
    o.roar = A * (0.22 * form + 0.38 * near);
    o.wash = A * (0.1 * form + 0.5 * near);
    o.fizz = A * b * (0.04 * form + 0.55 * near * near);
    o.dist = 2 + 13 * (1 - sstep(0.45, 1.0, w));     // metres seaward of the waterline
  } else {                                            // collapsed: the whitewater hands over to the swash
    const t = 1 - sstep(0, 0.1, w);
    o.roar = A * 0.6 * t; o.wash = A * 0.6 * t; o.fizz = A * b * 0.59 * t * t;
    o.dist = 2;
  }
  o.roar *= WAVE; o.wash *= WAVE; o.fizz *= WAVE * BRK_FIZZ;
}

export function createSea(g) {
  const c = g.ctx, R = g.rand, t0 = c.currentTime;
  let P = P_DEFAULT;                                // nominal period (uWave.y)
  // Offline preview only (g.parts, audio-preview.js): hear one part of the swash layer alone — rush
  // (uprush body + hiss), fizz (backwash fizz), foam (foam crackle + its floor), brk (near break), thump
  const M = Object.fromEntries(PARTS.map((k) => [k, !g.parts || g.parts.has(k) ? 1 : 0]));

  const line = g.world.waterline && g.world.waterline.length ? g.world.waterline : findWaterline(null);
  const nearestTo = (deg) => line.reduce((b, p, i) => (Math.abs(spatial(p.pos).az * 180 / Math.PI - deg) < Math.abs(spatial(line[b].pos).az * 180 / Math.PI - deg) ? i : b), 0);
  // Streams: the bed's two independent sides, one dense 'shore' pink and one fizz shared by every near
  // voice through delay taps (0-0.6 s apart: uncorrelated), and three foam streams (sparse: never
  // tapped, so neighbouring voices never share a pattern).
  const bank = g.streams(['pink', 'pink', 'pink', 'fizz', 'foam', 'foam', 'foam']);
  const SHORE = bank.out[2], FIZZ = bank.out[3], FOAM = [4, 5, 6].map((i) => bank.out[i]);
  const taps = [0, 0.09, 0.19, 0.28, 0.37, 0.47, 0.6];

  // An envelope param that only gets a new event when its value really changes (by > 1 %, ~0.1 dB, or
  // to / from silence): most control points touch only the few voices that are moving.
  const ctl = (param, v0 = 0) => ({ param, v: v0 });
  const go = (p, v, t) => { const d = Math.abs(v - p.v); if (d < 1e-4 || d < 0.01 * Math.abs(p.v)) return; p.v = v; p.param.setTargetAtTime(v, t, GLIDE); };
  const goPan = (p, v, t) => { if (Math.abs(v - p.v) < 0.01) return; p.v = v; p.param.setTargetAtTime(v, t, GLIDE); };

  // ---------------------------------------------------------------- open ocean (two independent sides)
  const bed = [-0.8, 0.8].map((pan, i) => {
    const src = bank.out[i], out = g.gain(0), edge = g.gain(BED_EDGE), drift = g.gain(1);
    src.connect(g.filter('lowpass', 430, 0.55)).connect(g.filter('highpass', 55, 0.7)).connect(out);
    src.connect(g.filter('bandpass', 900, 0.7)).connect(edge).connect(out);
    out.connect(drift);
    g.place('sea', drift, { pan });
    g.wander([[drift.gain, (v) => 0.88 + 0.24 * v]], 3, 9);   // a far ocean is never quite steady: ±1 dB, 3-9 s
    return { gain: ctl(out.gain), edge: ctl(edge.gain, BED_EDGE) };
  });
  const reef = REEF.map((pos, i) => {
    const out = g.gain(0);
    bank.out[i].connect(g.filter('bandpass', 650, 0.9)).connect(g.filter('lowpass', 1100, 0.6)).connect(out);
    g.place('sea', out, { pos, ref: Infinity });
    return ctl(out.gain);
  });

  // ---------------------------------------------------------------- swash voices along the waterline
  const voices = line.map((p, i) => {
    const out = g.gain(1), rough = g.gain(1), lo = g.gain(RUSH_FLOOR * WAVE), hi = g.gain(0), fz = g.gain(0), fm = g.gain(FOAM_FLOOR * TRICKLE);
    const rush = g.tap(SHORE, taps[i]), fizz = g.tap(FIZZ, taps[(i + 3) % taps.length]), foam = g.tap(FOAM[i % 3], i >= 3 ? 0.9 + 0.2 * (i - 3) : 0);
    // turbulence: the water sheet surges and stalls a few times a second (no swash is a smooth fade)
    g.wander([[rough.gain, (v) => 0.6 + 0.4 * v]], 0.08, 0.35);
    rush.connect(g.filter('bandpass', 520, 0.8)).connect(lo).connect(out);
    rush.connect(g.filter('bandpass', 1650, 0.9)).connect(hi).connect(out);
    fizz.connect(fz).connect(out);
    foam.connect(fm).connect(out);
    out.connect(rough);
    g.place('swash', rough, { pos: p.pos, ref: 13, dry: SWASH_DRY, wet: SWASH_WET });
    return {
      pos: p.pos, u: line.length > 1 ? i / (line.length - 1) : 0.5,
      lo: ctl(lo.gain, RUSH_FLOOR * WAVE), hi: ctl(hi.gain), fz: ctl(fz.gain), fm: ctl(fm.gain, FOAM_FLOOR * TRICKLE),
    };
  });

  // ---------------------------------------------------------------- the near break (moving with the bore)
  const breakers = BREAKERS.map(({ az, lead }, j) => {
    const anchor = line[nearestTo(az)].pos;
    const dx = anchor[0] - LISTENER[0], dz = anchor[2] - LISTENER[2], l = Math.hypot(dx, dz) || 1;
    const dir = [dx / l, dz / l];
    const at = (dist) => [anchor[0] + dir[0] * dist, 0.3, anchor[2] + dir[1] * dist];
    const out = g.gain(1), roar = g.gain(0), wash = g.gain(0), fz = g.gain(0);
    const src = g.tap(SHORE, taps[5 + j]), fizz = g.tap(FIZZ, taps[(1 + 3 * j) % taps.length] + 0.05);
    src.connect(g.filter('lowpass', 380, 0.6)).connect(roar).connect(out);
    src.connect(g.filter('bandpass', 1100, 0.7)).connect(wash).connect(out);
    fizz.connect(fz).connect(out);
    const pl = g.place('swash', out, { pos: at(8), ref: 13, dry: BRK_DRY, wet: BRK_WET });
    return { at, lead, roar: ctl(roar.gain), wash: ctl(wash.gain), fz: ctl(fz.gain), pan: ctl(pl.pan.pan, pl.pan.pan.value), att: ctl(pl.att.gain, pl.att.gain.value) };
  });

  // v11: where crest k breaks highest along the visible waterline (the painted cove), else null (fixed anchors).
  // nOff maps this clock's cycle index to the cove's crest index (uWaveCycle), set while the water clock runs.
  const crest = g.world.crest && Array.isArray(g.world.crest.points) && typeof g.world.crest.varAt === 'function'
    ? { varAt: g.world.crest.varAt, points: g.world.crest.points.filter((p) => { const s = spatial(p); return Math.abs(s.az) <= 40 * Math.PI / 180 && s.d <= 110; }) }
    : null;
  let nOff = null;
  const anchors = new Map();
  function anchorsOf(k) {
    if (!crest || crest.points.length < 4 || nOff === null) return null;
    let a = anchors.get(k);
    if (a) return a;
    const m = k + nOff;
    const sc = crest.points.map((p) => ({ p, v: crest.varAt(p[0], p[2], m), az: spatial(p).az }));
    sc.sort((x, y) => y.v - x.v);
    const first = sc[0], second = sc.find((x) => Math.abs(x.az - first.az) >= 12 * Math.PI / 180) || sc[1];
    a = [first.p, second.p];
    anchors.set(k, a);
    for (const key of anchors.keys()) if (key < k - 3) anchors.delete(key);
    return a;
  }
  // a point dist metres seaward of a waterline anchor (along the line of sight)
  const seaward = (anchor, dist) => {
    const dx = anchor[0] - LISTENER[0], dz = anchor[2] - LISTENER[2], l = Math.hypot(dx, dz) || 1;
    return [anchor[0] + (dx / l) * dist, 0.3, anchor[2] + (dz / l) * dist];
  };

  // The bore collapsing at the waterline: a soft thump and a short splash a few metres out.
  function thump(t, A, k) {
    if (A < 0.35 || !M.thump || !g.claim('swash')) return;
    const an = anchorsOf(k);
    const p = an ? an[0] : line[nearestTo(4)].pos, s = spatial(p), k2 = (s.d + 2.5) / s.d;
    const pos = [LISTENER[0] + (p[0] - LISTENER[0]) * k2, 0.25, LISTENER[2] + (p[2] - LISTENER[2]) * k2];
    const a = WAVE * A * A * g.todMix(1, 0.97, 0.9), nodes = [], out = g.gain(1);
    const th = g.noiseSrc('brown', t), lp = g.filter('lowpass', 150, 0.9), tg = g.gain(0);
    envelope(tg.gain, t, 0.07, 0.75 * a, 0.22);
    const spl = g.noiseSrc('pink', t), bp = g.filter('bandpass', 1100, 0.6), sg = g.gain(0);
    envelope(sg.gain, t + 0.03, 0.06, 0.45 * a, 0.3);
    th.connect(lp).connect(tg).connect(out);
    spl.connect(bp).connect(sg).connect(out);
    nodes.push(out, th, lp, tg, spl, bp, sg);
    g.place('swash', out, { pos, ref: 13, dry: 0.8, wet: 0.16, nodes });
    g.release('swash', nodes, t + 2.4);
  }

  // ---------------------------------------------------------------- rock crashes (only with real spray)
  let lastRock = -1e9;
  // v11 pass 2, the painted cove: a wave hitting one of its soft rocks in the surf, close and visible — a slap
  // as the crest meets the rock, the spray thrown up and falling back as a hiss, a short wash around it. No
  // 7 s roar (that is the classic arch's set-wave burst). Shorter gap: its splashes come from several rocks.
  function rockSplash(pos, s, t) {
    if (t - lastRock < ROCK_GAP_PAINTED || !g.claim('rocks')) return;
    lastRock = t;
    const amp = 1.05 * (0.3 + 0.7 * s), dur = 2.6 + 1.6 * s, nodes = [], out = g.gain(1);
    g.tail(out.gain, t + dur, 0.8);
    // the slap: a broadband knock, fast attack, darker for a small wave
    const slap = g.noiseSrc('pink', t), slapBp = g.filter('bandpass', 520 + 380 * s, 0.7), slapG = g.gain(0);
    envelope(slapG.gain, t, 0.012, 0.6 * amp, 0.1 + 0.05 * R());
    // the body of water against the rock: a short low thud under it
    const boom = g.noiseSrc('brown', t), boomLp = g.filter('lowpass', 110 + 50 * s, 1.0), boomG = g.gain(0);
    envelope(boomG.gain, t, 0.05, 0.75 * amp, 0.35 + 0.2 * R());
    // the spray: thrown up (rises over ~0.3 s), falls back as a bright hiss that thins out
    const hiss = g.noiseSrc('fizz', t), hissHp = g.filter('highpass', 1600, 0.5), hissLp = g.filter('lowpass', 5200, 0.5), hissG = g.gain(0);
    envelope(hissG.gain, t + 0.12, 0.3 + 0.15 * R(), 0.42 * amp, (0.9 + 0.5 * R()) * (0.7 + 0.3 * s));
    // the wash swirling round the rock and draining off it
    const wash = g.noiseSrc('pink', t), washLp = g.filter('lowpass', 900, 0.5), washG = g.gain(0);
    washLp.frequency.setValueAtTime(900, t);
    washLp.frequency.setTargetAtTime(500, t + 0.5, 0.8);
    envelope(washG.gain, t + 0.18, 0.4, 0.5 * amp, 1.1 + 0.4 * R());
    slap.connect(slapBp).connect(slapG).connect(out);
    boom.connect(boomLp).connect(boomG).connect(out);
    hiss.connect(hissHp).connect(hissLp).connect(hissG).connect(out);
    wash.connect(washLp).connect(washG).connect(out);
    nodes.push(out, slap, slapBp, slapG, boom, boomLp, boomG, hiss, hissHp, hissLp, hissG, wash, washLp, washG);
    g.place('rocks', out, { pos, ref: 14, wet: 0.08, nodes });
    g.release('rocks', nodes, t + dur);
  }
  function crash(pos, s, t) {
    if (g.cove === 'painted') { rockSplash(pos, s, t); return; }
    if (t - lastRock < ROCK_GAP || !g.claim('rocks')) return;
    lastRock = t;
    // v7: bursts now also come from rock 8-20 m away; a small splash is a short wash, not a 7 s roar
    // (its decays shorten with it, k, so the 1.2 s tail fades a wash already ~25 dB down, never a gate)
    const amp = 2.2 * (0.35 + 0.65 * s) * g.todMix(1, 0.95, 0.85), dur = 4.5 + 4 * s, k = 0.55 + 0.45 * s, nodes = [], out = g.gain(1);
    g.tail(out.gain, t + dur, 1.2);
    const boom = g.noiseSrc('brown', t), boomLp = g.filter('lowpass', 85 + 40 * s, 1.2), boomG = g.gain(0);
    envelope(boomG.gain, t, 0.12 + 0.1 * R(), 1.1 * amp, 0.7 + 0.3 * R());
    const wash = g.noiseSrc('pink', t), washLp = g.filter('lowpass', 500, 0.5), washG = g.gain(0);
    washLp.frequency.setValueAtTime(500, t);
    washLp.frequency.exponentialRampToValueAtTime(1300 + 1300 * s, t + 0.45);
    washLp.frequency.setTargetAtTime(420, t + 0.6, 1.2);
    envelope(washG.gain, t + 0.06, 0.45 + 0.2 * R(), 0.85 * amp, (1.3 + 0.5 * R()) * k);
    const hiss = g.noiseSrc('fizz', t), hissHp = g.filter('highpass', 1000, 0.5), hissLp = g.filter('lowpass', 4000, 0.5), hissG = g.gain(0);
    envelope(hissG.gain, t + 0.3, 0.8 * (0.6 + 0.4 * k), 0.5 * amp, (1.3 + 0.4 * R()) * k);
    boom.connect(boomLp).connect(boomG).connect(out);
    wash.connect(washLp).connect(washG).connect(out);
    hiss.connect(hissHp).connect(hissLp).connect(hissG).connect(out);
    nodes.push(out, boom, boomLp, boomG, wash, washLp, washG, hiss, hissHp, hissLp, hissG);
    g.place('rocks', out, { pos, ref: 18, wet: 0.2, nodes });
    g.release('rocks', nodes, t + dur);
  }

  // ---------------------------------------------------------------- the surf clock
  // U(t) = n + phase + rate · (t − at): unwrapped surf phase (cycles) in audio time.
  const clk = { n: 0, phase: R(), at: t0, rate: 1 / P_DEFAULT, S: 0.6 };
  let obs = null, lastMove = -1e9, water = false;
  // scene seconds per audio second: a window accumulates the scene time the phase covered (Δphase · period)
  let speed = 1;
  const win = { at: t0, scene: 0 };
  // where the picture is when audio time t is heard (live context: output latency; offline: 0)
  const latency = () => Math.min(LAT_MAX, Math.max(0, (Number.isFinite(c.outputLatency) && c.outputLatency) || (Number.isFinite(c.baseLatency) && c.baseLatency) || 0));
  const U = (t) => clk.n + clk.phase + clk.rate * (t - clk.at);
  // the internal swell: sets of 3-5 bigger waves about once a minute
  let setLeft = 0, nextSet = 4 + Math.floor(4 * R());
  const internalStrength = (n) => {
    if (setLeft > 0) { setLeft--; return 0.82 + 0.18 * R(); }
    if (n >= nextSet) { setLeft = 2 + Math.floor(3 * R()); nextSet = n + 6 + Math.floor(3 * R()); return 0.85 + 0.15 * R(); }
    return 0.42 + 0.3 * R();
  };

  // Per-cycle draws (keyed by cycle index): random shape of each voice + the cycle's strength once known.
  const cycles = new Map();
  function cycle(k) {
    let d = cycles.get(k);
    if (d) return d;
    const sweep = (0.15 + 0.45 * R()) * (R() < 0.8 ? 1 : -1);     // mostly the outer beach first
    d = {
      S: null,
      voices: voices.map((v) => ({
        f: R() < 0.2 ? -1 : 0.8 + 0.4 * R(),                       // −1: a small wave may not reach this stretch
        len: 0.85 + 0.3 * R(),                                     // run-up length varies along the beach
        off: (v.u - 0.5) * -sweep + 0.05 * R(),                    // s
        lap: R() < 0.45 ? { u: 0.55 + 0.3 * R(), a: 0.25 + 0.35 * R() } : null,
      })),
      brk: breakers.map(() => ({ f: 0.85 + 0.3 * R(), off: 0.15 * (R() - 0.5) })),
    };
    cycles.set(k, d);
    for (const key of cycles.keys()) if (key < k - 3) cycles.delete(key);
    return d;
  }
  const strengthOf = (k) => { const d = cycle(k); return d.S ?? clk.S; };

  function newCycle(S) {
    clk.n += 1;
    clk.S = S;
    cycle(clk.n).S = S;
    setGoal = clamp01((S - 0.4) / 0.6);              // the bed follows the sets (glides over ~3 s)
  }

  function resync(phase, S, now) {
    // keep U continuous across a change of clock: pick the cycle index nearest the current estimate
    clk.n = Math.round(U(now) - phase);
    clk.phase = phase; clk.at = now; clk.S = S;
    cycle(clk.n).S = S;
  }

  // ---------------------------------------------------------------- control points
  let setSm = 0.4, setGoal = 0.4, nextCtrl = t0, lastThump = Math.floor(U(t0)), tod = { level: 1, bright: 1, bed: 1, edge: 1 };
  const sv = {}, bv = {};
  let lat = 0;
  function control(t) {
    const Ut = U(t + GLIDE + lat);                   // the param reaches the target about GLIDE later
    const ks = Math.floor(Ut + 0.1);                 // the swash cycle (voices may start up to ~0.07 early)
    const dS = cycle(ks), A = knee(ampOf(strengthOf(ks))), Pr = 1 / clk.rate;
    for (let i = 0; i < voices.length; i++) {
      const v = voices[i], d = dS.voices[i];
      const a = d.f < 0 ? (A < 0.5 ? 0 : A * 0.8) : A * d.f;
      const x = frac(Ut - d.off / Pr) / d.len;
      swashLevels(x, a * tod.level, tod.bright, d.lap, sv);
      go(v.lo, sv.lo * M.rush, t); go(v.hi, sv.hi * M.rush, t); go(v.fz, sv.fz * M.fizz, t); go(v.fm, sv.fm * M.foam, t);
    }
    const kb = Math.floor(Ut + 0.5), dB = cycle(kb), Ab = Math.pow(ampOf(strengthOf(kb)), 1.3);
    // the anchor moves while the voices are silent (local phase 0.1 … 0.45: collapsed, not yet forming)
    const an = anchorsOf(Math.floor(Ut + 0.7));
    for (let i = 0; i < breakers.length; i++) {
      const b = breakers[i], d = dB.brk[i];
      breakerLevels(frac(Ut + (b.lead + d.off) / Pr), Ab * d.f * tod.level, tod.bright, bv);
      const sp = spatial(an ? seaward(an[i], bv.dist) : b.at(bv.dist));
      go(b.roar, bv.roar * M.brk, t); go(b.wash, bv.wash * M.brk, t); go(b.fz, bv.fizz * M.brk, t);
      goPan(b.pan, sp.pan, t); go(b.att, BRK_DRY * distanceGain(sp.d, 13), t);
    }
    // the bed: swells as the swell breaks outside (u ≈ 0.45), follows the sets, ducks under the near break
    const u = frac(Ut);
    setSm += (setGoal - setSm) * (CTRL / 3);
    const lv = BED * tod.bed * (0.5 + 0.5 * setSm) * (0.72 + 0.28 * bump(u, 0.45, 0.32)) * (1 - 0.32 * bump(frac(u + 0.5), 0.52, 0.13));
    for (const s of bed) { go(s.gain, lv, t); go(s.edge, BED_EDGE * tod.edge, t); }
    const rv = REEF_LV * tod.bed * setSm * setSm * bump(u, 0.42, 0.18);
    for (const r of reef) go(r, rv, t);
    // the collapse at the waterline
    const Uh = U(t + lat), k = Math.floor(Uh);       // (heard with the picture, like the envelopes)
    if (k > lastThump) {
      lastThump = k;
      const tw = t - (Uh - k) / clk.rate;
      thump(Math.max(c.currentTime + 0.005, tw), ampOf(strengthOf(k)), k);
    }
  }

  const api = {
    info: () => ({ clock: water ? 'water' : 'internal', period: +P.toFixed(2), audioPeriod: +(1 / clk.rate).toFixed(2), speed: +speed.toFixed(3), phase: +frac(U(c.currentTime)).toFixed(3),
      // v11: azimuths (deg) of the near break's two anchors for the coming crest (null = the fixed classic ones)
      anchors: (() => { const a = anchorsOf(Math.floor(U(c.currentTime) + 0.7)); return a ? a.map((p) => Math.round((spatial(p).az * 180) / Math.PI)) : null; })() }),
    setTod() {
      tod = {
        level: g.todMix(1, 1.04, 0.9), bright: g.todMix(1, 0.96, 0.75),   // (v5d: golden sea +0.6 dB and a little more breeze, audio-wind TOD: golden sat at −24 LUFS, now −23.4)
        bed: g.todMix(1, 0.94, 0.85), edge: g.todMix(1, 0.7, 0.3),      // the night bed is darker
      };
    },

    // Called every frame with env.uniforms.uWave (phase null when there is no water module).
    surf(phase, period, strength, now, cycle) {
      if (period > 2 && period < 30) P = period;
      if (phase == null || !Number.isFinite(phase)) { obs = null; water = false; return; }
      const S = Number.isFinite(strength) ? Math.min(1, Math.max(0.4, strength)) : clk.S;
      if (obs && phase === obs.phase) { water = now - lastMove < STALE; return; }   // not moving (held / frozen)
      if (!obs || !water) { resync(phase, S, now); win.at = now; win.scene = 0; clk.rate = speed / P; }   // (re)joining the water clock
      else {
        let d = phase - obs.phase, wrapped = false;
        if (d < -0.5) { d += 1; wrapped = true; }
        const dt = now - obs.at;
        if (d < 0 || d > 0.5) { resync(phase, S, now); win.at = now; win.scene = 0; }   // a jump: re-anchor
        else if (dt >= 0.5) {                                                       // a stall: restart the window
          resync(phase, S, now); win.at = now; win.scene = 0;
        } else {
          win.scene += d * P;
          const span = now - win.at;
          if (span >= SPEED_WIN) {
            speed += (Math.min(1.5, Math.max(0.5, win.scene / span)) - speed) * 0.5;
            win.at = now; win.scene = 0;
          }
          if (wrapped) newCycle(S);
          clk.phase = phase; clk.at = now; clk.S = S;
        }
        clk.rate = speed / P;
      }
      // v11: the cove's crest index for this clock's cycle (uWaveCycle; re-read every frame, so a resync is followed)
      if (Number.isFinite(cycle) && nOff !== cycle - clk.n) { nOff = cycle - clk.n; anchors.clear(); }
      obs = { phase, at: now };
      lastMove = now;
      water = true;
    },

    // 'wave:break' {position, strength, kind: 'rock' | 'shore'} (v7: water.js names the kind; rock bursts
    // can come from the telescope rock ~16 m away, so the distance rule is only the fallback for an event
    // without one)
    wave(pos, strength, t, kind) {
      const s = Math.min(1, Math.max(0, +strength || 0.6));
      const shore = kind === 'shore' ? true : kind === 'rock' ? false : (spatial(pos).d < NEAR && s < 0.55);
      if (shore) {
        if (!water) resync(0, clk.S, t);           // the shore break re-anchors the internal clock
      } else crash(pos, s, t);
    },

    tick(now) {
      if (water && now - lastMove > STALE) water = false;
      if (!water) {                                  // internal clock: advance the anchor
        clk.rate = 1 / P;
        const u = U(now), k = Math.floor(u);
        while (clk.n < k) newCycle(internalStrength(clk.n + 1));
        clk.phase = u - clk.n; clk.at = now;
      }
      lat = latency();
      if (nextCtrl < now) nextCtrl = now + 0.005;    // after a stall: restart from now
      while (nextCtrl <= now + AHEAD) { control(nextCtrl); nextCtrl += CTRL; }
    },
  };
  api.setTod(t0);
  return api;
}
