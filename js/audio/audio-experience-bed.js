// Experience world (the open sky above the clouds): its ambience, all recorded (BRIEF_V11 Part Q, owner
// 2026-11-22: "I do want some wind sound in the experience section but not too much"). Replaces the faint
// synthesized air (audio-scenes.js createSky) on the same layer, 'sky', with the same API:
//   createExperienceBed(g, { gustAt?, seed?, only?, log? }) ->
//     { enable(on, now), gusts(t, now), tick(now), stop(), ready(), state(), active }
//     gusts(t, now): t = env.time (the scene clock), now = the audio clock; ~10× per second. The wind's
//       activity is the shared wind field's slow swell (js/lib/wind-field.js windSwell: calm spells, light
//       sways, now and then a bigger gust) with a gust front passing far off; gustAt(t) -> 0..1 overrides it.
// A high-altitude wind: soft, airy and low, with slow swells and lulls, no leaves, no grass (nothing grows up
// here). Layers (audio-recbed.js; clips are the trims in assets/audio/beds/, credited in assets/CREDITS.md):
//   air   inchadney wind on a bare hill (Freesound 60134, CC BY 4.0) rotating with Hear_it_use_it wind in
//         pines (849627, CC BY 4.0): the body of the wind, high-passed hard (no rumble, no mic buffeting)
//         and low-passed so it is air, not hiss; the low-pass opens a little in a swell
//   high  kyles forest breeze (637559, CC0) high-passed to its thin top: the faint airy edge of a swell
// Slow everything: the gust is rate-limited over seconds, calm breaths are long and soft (the wind sinks, never
// stops), and now and then a longer ebb. Level: ~14 dB under the Experience music at the default sliders
// (docs/sound-samples/Q/, dev/sound-lab/recbed-lab.js bed 'experience').
import { windSwell, windGust } from '../lib/wind-field.js';
import { createRecBed } from './audio-recbed.js';

const URL_OF = (id) => new URL(`../../assets/audio/beds/${id}.webm`, import.meta.url).href;
const FAR = [0, 30];   // where the gust front is read (viewer space, metres): far out in the open air

export const EXPERIENCE_LAYERS = [
  {
    id: 'air', rate: 24000, grain: [20, 32], xfade: 4, switchP: 0.5, level: 1.08,
    files: [
      { url: URL_OF('wind-fs60134'), segments: [[0.8, 90.2]], gainDb: -3.82, hpfHz: 260 },
      { url: URL_OF('wind-fs849627'), segments: [[0.8, 90.2]], gainDb: -9.05, hpfHz: 240 },
    ],
    comp: { threshold: -38, knee: 10, ratio: 3, attack: 0.25, release: 1.5 },
    lift: { rangeDb: 7, curve: 1.3, capDb: 7, rise: 4, fall: 7, tauUp: 2, tauDown: 2.5 },
    lp: { closed: 1500, open: 2800 },
    calm: -5, ebb: -6,
  },
  {
    id: 'high', rate: 24000, grain: [18, 30], xfade: 4, switchP: 0, level: 0.26,
    files: [{ url: URL_OF('wind-fs637559'), segments: [[0.8, 94.7]], gainDb: -9.31, hpfHz: 1100 }],
    comp: { threshold: -40, knee: 10, ratio: 3, attack: 0.25, release: 1.5 },
    lift: { rangeDb: 9, curve: 1.6, capDb: 9, rise: 5, fall: 8, tauUp: 2.5, tauDown: 3 },
    lp: { closed: 3800, open: 6500 },
    calm: -8, ebb: -8,
  },
];
// soft, slow breaths: every ~14-24 s the wind sinks a few dB for ~1.5-3 s (it never stops)
export const EXPERIENCE_CALM = { first: [10, 16], every: [14, 24], last: [1.5, 3], fadeOut: 2.5, fadeIn: 3.5, breakGust: 0.95, minHold: 1 };
// and every ~50-100 s a longer quieter spell
export const EXPERIENCE_EBB = { first: [35, 55], every: [50, 100], last: [8, 15], fadeOut: 5, fadeIn: 7 };

/** the wind's activity at scene time t, 0..1: mostly the slow swell, a far gust front riding on it */
export function experienceGust(t) {
  const sw = windSwell(t + 37), g = windGust(FAR[0], FAR[1], t);
  return Math.min(1, Math.max(0, 0.15 + 0.6 * sw + 0.25 * g * (0.3 + 0.7 * sw)));
}

export function createExperienceBed(g, { gustAt = null, seed, only, log } = {}) {
  const bed = createRecBed(g, { layer: 'sky', layers: EXPERIENCE_LAYERS, calm: EXPERIENCE_CALM, ebb: EXPERIENCE_EBB, seed, only, log });
  return {
    enable: bed.enable, tick: bed.tick, stop: bed.stop, ready: bed.ready, state: bed.state,
    gusts(t, now) {
      const v = gustAt ? gustAt(t) : experienceGust(t);
      bed.gusts(Number.isFinite(v) ? v : 0.3, now);
    },
    get active() { return bed.active; },
  };
}
