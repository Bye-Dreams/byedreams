// v11 scene beds (BRIEF_V11 decision 7): what the painted cove, Notes and Experience add to the shared
// SoundGraph. Each is one system on its own layer (ambience bus, so the Ambient switch and slider govern it)
// and, like Contact's hill (audio-contact.js), it is silent and costless until its scene opens: its texture
// streams are built on the first enable() and stopped STOP_AFTER seconds after the scene closes.
//
//   createLeaves(g)  layer 'leaves'  painted cove: a little wind in the grass, the pampas plumes, the tree on
//                                    the cliff and the vines under the overhang, each following the SHARED
//                                    wind field (js/lib/wind-field.js) where it stands, so a gust heard is a
//                                    gust seen; under it a soft breathy air. The sea is the classic sea graph
//                                    (audio-sea.js, with the v10 trickle balance) on the painted shore.
//   createCanopy(g)  layer 'canopy'  Notes: soft leaf movement high in the canopy (left and right, the shared
//                                    wind field) over a very low, steady air. No animals, no drips, no tones.
//   createSky(g)     layer 'sky'     Experience: almost silent — a very faint, high, thin air that drifts
//                                    in level over many seconds. No sparkle, no tones. (Part Q: no longer used
//                                    by the graph; Experience plays the recorded wind, audio-experience-bed.js.)
//   each -> { enable(on, now), gusts(t, now), tick(now), stop(), active }
//     gusts(t, now): t = env.time (the scene clock the visuals use), now = the audio clock; ~10× per second.
//
// Space: viewer space (x metres to the right, d metres ahead), as the wind field. Pan from the azimuth.
// No reverb on any of them (no walls: the hill, the canopy and the sky are open). Gains glide, no LFOs.
// Levels (offline, audio-preview.js runs paintedDefaults* / notesDefaults / experienceDefaults): see the
// table in docs/AUDIT_V11.md §Audio (or .snaps/v11/audio/levels.txt).
import { windSample, windSwell } from '../lib/wind-field.js';

const STOP_AFTER = 4;    // s after disable: the streams stop (no CPU while the scene is down)
const panOf = (x, d) => Math.max(-1, Math.min(1, Math.sin(Math.atan2(x, Math.max(0.5, d))) * 0.9));
const shape = (floor, v, curve) => floor + (1 - floor) * Math.pow(Math.min(1, Math.max(0, v)), curve);

/** the lazy-build / delayed-stop shell shared by the three beds */
function lazyBed(g, layer, kinds, build, update) {
  let bank = null, v = null, made = [], on = false, offAt = 0;
  const voice = (src, chain, pan) => {
    const gain = g.gain(0);
    let n = src;
    for (const f of chain) n = n.connect(f);
    n.connect(gain);
    made.push(gain, ...chain, ...g.place(layer, gain, { pan }).nodes);
    return gain.gain;
  };
  const api = {
    enable(next, now) {
      on = !!next;
      if (on && !bank) { bank = g.streams(kinds); v = build(bank, voice, made); }
      if (!on) offAt = now;
    },
    gusts(t, now) { if (bank && v) update(v, bank, t, now); },
    tick(now) { if (!on && bank && now - offAt > STOP_AFTER) api.stop(); },
    stop() {
      if (!bank) return;
      if (v && v.mods) v.mods.forEach((m) => g.unwander(m));
      bank.stop();
      for (const n of made) { try { n.disconnect(); } catch { /* gone */ } }
      bank = null; v = null; made = [];
    },
    get active() { return !!bank; },
  };
  return api;
}

// ------------------------------------------------------------------------------------ painted cove
// Where things stand in the painted cove (owner plate 36; viewer space, metres): the pampas and grass close
// at the lower left, the tree on the grassy cliff further left, the vines hanging from the overhang above
// the left, a few tufts low on the right.
const COVE_AT = { grass: [-3, 3], tree: [-26, 38], vines: [-4, 5], right: [6, 7], air: [0, 12] };
// (2026-12-03, owner: "the effect sounds of the grass are way too loud in the normal scenario"): the painted cove's grass -4 dB (0.24 → 0.15)
const COVE_LV = { air: 0.2, grass: 0.2, tree: 0.3, vines: 0.12, right: 0.09 };   // (2026-12-03: grass 0.15 → 0.2 over a lower floor)
const COVE_FLOOR = { air: 0.3, grass: 0.08, tree: 0.08, vines: 0.1, right: 0.14 };
// the breeze by phase: [day, golden (dusk), night]; the dawn share of the twilight is fresher
const COVE_TOD = [1, 0.72, 0.6], COVE_DAWN = 0.85;

export function createLeaves(g) {
  let tod = 1;
  const s = {};
  const bed = lazyBed(g, 'leaves', ['pink', 'pink', 'leaves', 'leaves'], (bank, voice) => ({
    airL: voice(bank.out[0], [g.filter('bandpass', 470, 0.5), g.filter('lowpass', 1600, 0.6)], -0.6),
    airR: voice(bank.out[1], [g.filter('bandpass', 520, 0.5), g.filter('lowpass', 1600, 0.6)], 0.6),
    // the fine grass and the pampas plumes at your feet: a soft, bright-ish haze, no harsh top
    grass: voice(bank.out[2], [g.filter('bandpass', 3300, 0.6), g.filter('highshelf', 6000, 0.7, -8)], panOf(...COVE_AT.grass)),
    // the tree on the cliff: fuller leaves, further away (darker)
    tree: voice(bank.out[3], [g.filter('bandpass', 1800, 0.5), g.filter('lowpass', 4800, 0.6)], panOf(...COVE_AT.tree)),
    // the vines under the overhang and the tufts on the right: delayed copies of the dense hazes (uncorrelated)
    vines: voice(g.tap(bank.out[3], 0.31), [g.filter('bandpass', 2500, 0.7), g.filter('highshelf', 6000, 0.7, -6)], panOf(...COVE_AT.vines)),
    right: voice(g.tap(bank.out[2], 0.27), [g.filter('bandpass', 3000, 0.6), g.filter('highshelf', 6000, 0.7, -8)], panOf(...COVE_AT.right)),
  }), (v, bank, t, now) => {
    const at = (p) => windSample(p[0], p[1], t, s).strength;
    const grass = at(COVE_AT.grass), tree = at(COVE_AT.tree), vines = at(COVE_AT.vines), right = at(COVE_AT.right), air = at(COVE_AT.air);
    const a = COVE_LV.air * shape(COVE_FLOOR.air, air, 1.3) * tod;
    v.airL.setTargetAtTime(a, now, 0.6);
    v.airR.setTargetAtTime(a, now, 0.6);
    v.grass.setTargetAtTime(COVE_LV.grass * shape(COVE_FLOOR.grass, grass, 1.6) * tod, now, 0.3);
    v.tree.setTargetAtTime(COVE_LV.tree * shape(COVE_FLOOR.tree, tree, 1.8) * tod, now, 0.45);
    v.vines.setTargetAtTime(COVE_LV.vines * shape(COVE_FLOOR.vines, vines, 1.5) * tod, now, 0.35);
    v.right.setTargetAtTime(COVE_LV.right * shape(COVE_FLOOR.right, right, 1.6) * tod, now, 0.35);
    // grain density: a lull is a few soft ticks, a gust a busier hush
    bank.set(2, 'density', 0.3 + 1.3 * grass);
    bank.set(3, 'density', 0.3 + 1.2 * tree);
  });
  return {
    ...bed,
    get active() { return bed.active; },
    setTod() {
      const w = g.weights;
      tod = w.day * COVE_TOD[0] + w.sunset * (COVE_TOD[1] + (COVE_DAWN - COVE_TOD[1]) * w.morning) + w.night * COVE_TOD[2];
    },
  };
}

// ------------------------------------------------------------------------------------ Notes: the canopy
const CANOPY_AT = { left: [-5, 3], right: [4, 6] };
const CANOPY_LV = { leaves: 0.055, low: 0.15 };
const CANOPY_FLOOR = { leaves: 0.12, low: 0.55 };

export function createCanopy(g) {
  const s = {};
  const bed = lazyBed(g, 'canopy', ['pink', 'pink', 'leaves', 'leaves'], (bank, voice) => ({
    // a very low, steady air: under 400 Hz, wide and soft (felt more than heard)
    lowL: voice(bank.out[0], [g.filter('bandpass', 170, 0.6), g.filter('lowpass', 420, 0.6)], -0.45),
    lowR: voice(bank.out[1], [g.filter('bandpass', 190, 0.6), g.filter('lowpass', 420, 0.6)], 0.45),
    // leaves overhead: soft and a little distant (no bright top), left and right of the big tree
    left: voice(bank.out[2], [g.filter('bandpass', 2100, 0.5), g.filter('highshelf', 5000, 0.7, -9)], panOf(...CANOPY_AT.left)),
    right: voice(bank.out[3], [g.filter('bandpass', 2400, 0.5), g.filter('highshelf', 5000, 0.7, -9)], panOf(...CANOPY_AT.right)),
  }), (v, bank, t, now) => {
    const l = windSample(CANOPY_AT.left[0], CANOPY_AT.left[1], t, s).strength;
    const r = windSample(CANOPY_AT.right[0], CANOPY_AT.right[1], t, s).strength;
    const low = CANOPY_LV.low * shape(CANOPY_FLOOR.low, 0.5 * (l + r), 1.2);
    v.lowL.setTargetAtTime(low, now, 1.2);
    v.lowR.setTargetAtTime(low, now, 1.2);
    v.left.setTargetAtTime(CANOPY_LV.leaves * shape(CANOPY_FLOOR.leaves, l, 1.8), now, 0.45);
    v.right.setTargetAtTime(CANOPY_LV.leaves * shape(CANOPY_FLOOR.leaves, r, 1.8), now, 0.45);
    bank.set(2, 'density', 0.25 + 1.1 * l);
    bank.set(3, 'density', 0.25 + 1.1 * r);
  });
  return bed;
}

// ------------------------------------------------------------------------------------ Experience: the sky
const SKY_LV = 0.03;

export function createSky(g) {
  const bed = lazyBed(g, 'sky', ['pink', 'pink'], (bank, voice) => {
    const chain = (f) => [g.filter('highpass', 1300, 0.5), g.filter('bandpass', f, 0.35), g.filter('lowpass', 6500, 0.6)];
    return { l: voice(bank.out[0], chain(2500), -0.5), r: voice(bank.out[1], chain(2800), 0.5) };
  }, (v, bank, t, now) => {
    // the thin air rises and falls with the breeze's slowest term (minutes), never steady, never a pulse
    const a = SKY_LV * (0.55 + 0.45 * windSwell(t + 37));
    v.l.setTargetAtTime(a, now, 2.5);
    v.r.setTargetAtTime(a * (0.9 + 0.1 * windSwell(t * 1.3 + 90)), now, 2.5);
  });
  return bed;
}
