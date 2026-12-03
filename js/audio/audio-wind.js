// Cove soundscape: wind. One system on a SoundGraph, layer 'wind' (ambience).
//
//   createWind(g) -> { setTod(now), gusts(gustAt, now) }
//   fallbackGust(x, z, t) -> 0..1   the shared wind field's formula (js/world/wind.js), used when env.wind
//                                   is absent and by the offline preview
//
// The wind itself is barely a sound inside a sheltered cove; what you hear is what it moves. Each
// source sits where the vegetation is (docs/ART_BIBLE.md §4) and follows the gust at ITS position
// (env.wind.gustAt), so a gust front coming in off the sea is heard first in the exterior trees, then in
// the young trees through the right-hand gap and the shoulder shrubs, the vines on the arch lip, the ferns on
// the wall ledges and the grass at your feet, exactly as the visuals bend. The gust sets both the level
// and the texture's event density (a lull is a few soft grains, a gust a busy shimmer).
//   trees (exterior beach + the gap)   v11h cove2: the palms are broadleaf coastal trees now (veg-trees.js), so
//                                      their dry leaflet clatter ('rustle') is a softer leaf rustle ('leaves'),
//                                      each on its own stream, at the trees' crowns; levels scaled by the two
//                                      textures' RMS (rustle 0.047, leaves 0.08: × 0.59) so they sit as before
//   shrubs / vines / ferns / grass     soft leafy shimmer ('leaves'); v11h cove2: a quiet high grass layer in
//                                      the beach drifts by the sketchbook rock and the left boulder
//   air                                a low breathy wash, two independent streams (wide, decorrelated)
// Phase character: the sea breeze dies at golden hour (weaker, with longer lulls: gusts are peakier),
// the night land breeze is calm and dark, and a fresh morning breeze picks up at dawn.
// gusts() is called ~10x per second; gains glide.
import { LISTENER } from './audio-space.js';

//   pos, texture, band-pass [Hz, Q], level, floor (fraction heard in a dead calm), curve (gust exponent)
const SOURCES = [
  { pos: [46, 12, -64], tex: 'leaves', own: true, bp: [2100, 0.5], level: 0.33, floor: 0.05, curve: 1.9 },  // exterior trees
  { pos: [30, 6, -6], tex: 'leaves', own: true, bp: [2700, 0.6], level: 0.25, floor: 0.04, curve: 1.9 },     // young trees in the gap
  { pos: [28, 12, 6], tex: 'leaves', bp: [1700, 0.5], level: 0.34, floor: 0.08, curve: 1.6 },     // sea grape + pandanus
  { pos: [-14, 20, -26], tex: 'leaves', bp: [2300, 0.7], level: 0.17, floor: 0.06, curve: 1.8 },  // vines, left group
  { pos: [18, 20, -28], tex: 'leaves', bp: [2300, 0.7], level: 0.17, floor: 0.06, curve: 1.8 },   // vines, right group
  { pos: [-21, 9, 1], tex: 'leaves', bp: [2000, 0.6], level: 0.17, floor: 0.06, curve: 1.6 },     // ferns on the wall ledges
  // (2026-12-03, owner: "the effect sounds of the grass are way too loud in the normal scenario"): the three grass drifts below -4 dB
  { pos: [5, 1.1, 12], tex: 'leaves', bp: [3600, 0.7], level: 0.06, floor: 0.07, curve: 1.4 },    // grass + morning glory (2026-12-03: louder in a gust, quieter in a lull)
  { pos: [0.5, 0.5, 9.8], tex: 'leaves', bp: [4400, 0.9], level: 0.038, floor: 0.06, curve: 1.5 },  // v11h cove2: the sketchbook rock's grass drift
  { pos: [-7, 0.5, 8.5], tex: 'leaves', bp: [4800, 0.9], level: 0.034, floor: 0.06, curve: 1.5 },    // v11h cove2: the left boulder's grass drift
];
const AIR = { level: 0.12, floor: 0.25, curve: 1.5 };
// wind strength by phase: day, golden (dusk), night; dawn (the morning share of the twilight) is fresher
const TOD = [1, 0.62, 0.5], DAWN = 0.8;

// Same field as js/world/wind.js (gust fronts travelling in from the sea), for when env.wind is missing.
const DIR = (() => { const l = Math.hypot(0.22, 1); return [0.22 / l, 1 / l]; })();
export function fallbackGust(x, z, t) {
  const tt = t - (x * DIR[0] + z * DIR[1]) / 9 + 0.6 * Math.sin((x * -DIR[1] + z * DIR[0]) * 0.045 + 1.3);
  const v = 0.55 * Math.sin(0.21 * tt) + 0.30 * Math.sin(0.53 * tt + 1.7) + 0.15 * Math.sin(1.37 * tt + 0.4);
  const u = Math.min(1, Math.max(0, (0.5 + 0.5 * v - 0.05) / 0.8));
  return u * u * (3 - 2 * u);
}

export function createWind(g) {
  // Streams: one leaves stream per tree group (own streams), two leaves hazes shared by the other foliage
  // sources through delay taps (dense: uncorrelated), two independent airs.
  const bank = g.streams(['leaves', 'leaves', 'leaves', 'leaves', 'pink', 'pink']);
  let tod = 1, peaky = 1, leafTap = 0;
  const voices = SOURCES.map((s, i) => {
    const gain = g.gain(0);
    // stream: trees 0 / 1; the foliage alternates between the two hazes, each later copy 0.35 s later
    let k = i, src;
    if (s.own) src = bank.out[k];
    else { k = 2 + (leafTap % 2); src = g.tap(bank.out[k], 0.35 * Math.floor(leafTap / 2)); leafTap++; }
    src.connect(g.filter('bandpass', s.bp[0], s.bp[1])).connect(gain);
    g.place('wind', gain, { pos: s.pos, ref: Infinity });
    return { ...s, k, gain: gain.gain };
  });
  const air = [-0.7, 0.7].map((pan, k) => {
    const gain = g.gain(0);
    bank.out[4 + k].connect(g.filter('bandpass', 480, 0.5)).connect(gain);
    g.place('wind', gain, { pan });
    return gain.gain;
  });

  const shape = (v, gust) => v.level * (v.floor + (1 - v.floor) * Math.pow(gust, v.curve * peaky)) * tod;
  return {
    setTod() {
      const w = g.weights;
      tod = w.day * TOD[0] + w.sunset * (TOD[1] + (DAWN - TOD[1]) * w.morning) + w.night * TOD[2];
      peaky = 1 + 0.6 * w.sunset * (1 - w.morning);     // golden hour: longer lulls between the gusts
    },
    // gustAt(x, z) -> 0..1 at a world point (env.wind.gustAt, or fallbackGust bound to a clock)
    gusts(gustAt, now) {
      const at = (x, z) => { const v = +gustAt(x, z); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.3; };
      for (const v of voices) {
        const gust = at(v.pos[0], v.pos[2]);
        v.gain.setTargetAtTime(shape(v, gust), now, 0.35);
        // texture density: the trees' leaves shimmer busily in a gust and thin to a few grains in a lull; the
        // other foliage hazes more gently (a shared haze follows the gust at the first source on it)
        if (v.own) bank.set(v.k, 'density', 0.3 + 1.5 * Math.pow(gust, 1.4));
        else if (v === voices[2] || v === voices[3]) bank.set(v.k, 'density', 0.45 + 1.1 * gust);
      }
      const here = shape(AIR, at(LISTENER[0], LISTENER[2]));
      for (const p of air) p.setTargetAtTime(here, now, 0.5);
    },
  };
}
