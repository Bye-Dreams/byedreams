// Contact world (the windswept grassy hill): its ambience, all recorded (owner, 2026-11-22: the M6 idea,
// contained, a bit more wind than M5 / M6, and now and then a short moment with no breeze). Replaces the hill
// sound (audio-contact.js createHillSound) on the same layer, 'hill', with the same API plus the big blow:
//   createContactBed(g, { gustAt?, seed?, only? }) ->
//     { enable(on, now), gusts(t, now), bigBlow(b, now), tick(now), stop(), ready(), state(), active }
//     gusts(t, now): t = the world's clock (as createHillSound: contact-field.js clock.t when the world is
//       drawing, else the t passed in), now = the audio clock; ~10× per second. The gust is the hill's wind
//       field (contact-field.js hillGust) where each sound stands. gustAt(t) -> 0..1 overrides it (previews).
//     bigBlow(b, now): b = 0..1, the occasional big wind blow; lifts the layers a little more (still capped)
//       and ends a calm.
// Layers (audio-recbed.js; clips are trims of the sound-lab recordings, assets/audio/beds/, credited in
// assets/CREDITS.md):
//   leaves  juskiddink birch trees on a Baltic hillside (Freesound 127596, CC BY 4.0), two stretches of it
//   grass   klankbeeld marram grass on Dutch dunes (768388, CC BY 4.0)
//   breeze  kyles forest breeze (637559, CC0) rotating with inchadney wind on a bare hill (60134, CC BY 4.0)
// Contained: gentle compressor and capped gust curve per layer; calm stretches are rarer and shorter than in
// Notes (every ~9-12 s, ~1-1.5 s). Levels: matched to the hill sound it replaces (dev/sound-lab/recbed-lab.js).
// Part Q (owner 2026-11-22: "sometimes we can have a bit more like sound"): the bigger gusts and swells come
// through about +2-3 dB louder, and more often than the rare big blows: each layer's lift.peakDb rides on a peak
// signal = the shared wind field's swell (js/lib/wind-field.js windSwell, what the plants' sway is scaled by) ×
// the gust where the layer stands (both past a threshold), or the big blow, whichever is more. Lulls and calm
// breaths are untouched (no peak there: the swell is low).
import * as field from '../worlds/contact-field.js';
import { windSwell } from '../lib/wind-field.js';
import { createRecBed } from './audio-recbed.js';

// the shared field; a stand-in if the world's module ever stops exporting it (as audio-contact.js)
const hillGust = typeof field.hillGust === 'function' ? field.hillGust : (x, d, t) => {
  const a = x - 4.4 * t, v = 0.5 + 0.25 * Math.sin(0.135 * a + 0.045 * d) + 0.15 * Math.sin(0.31 * a - 0.11 * d + 1.3);
  return Math.min(1, Math.max(0, v)) * (0.75 + 0.25 * Math.sin(0.071 * t + 0.8));
};
// where (x right, d ahead, metres): the grass around you, the birches a little way down the hill, the open air
const AT = { left: [-6, 4], right: [6, 4], reeds: [-1.6, 2], trees: [8, 14], far: [0, 22] };
const URL_OF = (id) => new URL(`../../assets/audio/beds/${id}.webm`, import.meta.url).href;

export const CONTACT_LAYERS = [
  {
    id: 'leaves', rate: 32000, grain: [16, 30], xfade: 2.5, switchP: 0, level: 1.4,
    files: [{ url: URL_OF('leaves-fs127596'), segments: [[0.8, 159.7]], gainDb: -7.11, hpfHz: 450 }],
    comp: { threshold: -38, knee: 12, ratio: 4, attack: 0.08, release: 0.7 },
    lift: { rangeDb: 6.5, curve: 1.2, capDb: 7.5, blowDb: 1.5, rise: 1.2, fall: 2.6, tauUp: 0.45, tauDown: 0.9, peakDb: 3 },
    lp: { closed: 12000, open: 16000 }, calm: 0, ebb: 0,
  },
  {
    // first (2026-12-03, owner: "the effect sounds of the grass are way too loud in the normal scenario") (0.3 → 0.15), then (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): 0.28 at a full gust with a wider
    // range (8 dB): a lull is quieter than before, a gust you see is heard
    id: 'grass', rate: 32000, grain: [14, 24], xfade: 2.5, switchP: 0, level: 0.28,
    files: [{ url: URL_OF('grass-fs768388'), segments: [[0.8, 100.2]], gainDb: -5.0, hpfHz: 600 }],
    comp: { threshold: -36, knee: 12, ratio: 3, attack: 0.06, release: 0.6 },
    lift: { rangeDb: 8, curve: 1.2, capDb: 9, blowDb: 1.5, rise: 1.2, fall: 2.6, tauUp: 0.45, tauDown: 0.9, peakDb: 3 },
    lp: { closed: 6000, open: 12000 }, calm: 0, ebb: 0,
  },
  {
    id: 'breeze', rate: 24000, grain: [18, 30], xfade: 3, switchP: 0.5, level: 0.18,
    files: [
      { url: URL_OF('wind-fs637559'), segments: [[0.8, 94.7]], gainDb: -9.31, hpfHz: 100 },
      { url: URL_OF('wind-fs60134'), segments: [[0.8, 90.2]], gainDb: -3.82, hpfHz: 150 },
    ],
    comp: { threshold: -38, knee: 10, ratio: 3, attack: 0.2, release: 1.2 },
    lift: { rangeDb: 4.5, curve: 1.1, capDb: 5.5, blowDb: 1, rise: 2, fall: 4, tauUp: 1.0, tauDown: 1.6, peakDb: 3.5, peakRise: 2.5, peakFall: 5 },
    lp: { closed: 900, open: 1400 },   // owner 2026-11-22 (3): soft air, not a white-noise hiss (Part Q: a touch brighter at a peak)
    // (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): no random breaths or ebbs any more (they dipped the sound while the grass was moving); the quiet
    // spells are the wind's own lulls (wind-field.js windSwell), seen and heard together
    calm: 0, ebb: 0,
  },
];
// windier than Notes: fewer, shorter calm stretches; a gust ends them sooner
// owner 2026-11-22: short breaths: every ~9-12 s the breeze fades out for ~1-1.5 s (a touch windier than Notes)
// owner 2026-11-22 (2): the whole bed is lower (leaves/grass -6 dB, breeze -8 dB) and a breath only dips it
// owner 2026-11-22 (3): 'a lot of wind, not a lot of leaves': leaves HPF 450 Hz +4 dB with their top kept, grass
// HPF 600 Hz, breeze 10 dB lower and low-passed so it is air, not hiss
export const CONTACT_CALM = { first: [5, 7], every: [6.5, 8.5], last: [0.4, 0.9], fadeOut: 0.7, fadeIn: 0.9, breakGust: 0.8, minHold: 0.4 };
// owner 2026-11-22 (Part H): "the background wind sound can be a bit too 'much' sometimes, like it doesn't need
// to always be so constant": on top of the short breaths, every ~40-90 s a longer ebb: over ~3.5 s the breeze
// sinks ~10 dB (grass -2.5, leaves -1.5), stays down 5-12 s, then comes back over ~5 s
export const CONTACT_EBB = { first: [30, 50], every: [40, 90], last: [5, 12], fadeOut: 3.5, fadeIn: 5 };

const sstep = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

// swellAt(t) -> 0..1 (previews, with gustAt): the swell that scales the peaks; omitted = only big blows peak.
// peaks: false = no peak lift at all (the bed as it was before Part Q; A/B renders only)
export function createContactBed(g, { gustAt = null, swellAt = null, peaks = true, seed, only, log } = {}) {
  const bed = createRecBed(g, { layer: 'hill', layers: CONTACT_LAYERS, calm: CONTACT_CALM, ebb: CONTACT_EBB, seed, only, log });
  // (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): what bends the hill's grass (contact-hill.js strength2: the gust × (0.4 + 0.6 · swell)), a quarter
  // second back (the grass's lag behind the front)
  const at = (p, t) => { const v = hillGust(p[0], p[1], t - 0.25) * (0.4 + 0.6 * windSwell(t)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.3; };
  let blow = 0;
  // Part Q: the peak signal of one layer: the swell (past ~0.3) × its gust (past ~0.4), or the big blow
  const peakOf = (g, sw) => (peaks ? Math.max(blow, sstep(0.28, 0.7, sw) * sstep(0.4, 0.82, g)) : 0);
  return {
    enable: bed.enable, tick: bed.tick, stop: bed.stop, ready: bed.ready, state: bed.state,
    bigBlow(b, now) { blow = Math.min(1, Math.max(0, +b || 0)); bed.bigBlow(b, now); },
    gusts(tIn, now) {
      if (gustAt) {
        const v = gustAt(tIn), g = Number.isFinite(v) ? v : 0.3;
        bed.peaks(swellAt ? peakOf(g, swellAt(tIn)) : peaks ? blow : 0);
        bed.gusts(g, now);
        return;
      }
      const t = field.clock && Number.isFinite(field.clock.t) ? field.clock.t : tIn;
      const gl = at(AT.left, t), gr = at(AT.right, t), gd = at(AT.reeds, t);
      const g = { leaves: at(AT.trees, t), grass: (gl + gr + gd) / 3, breeze: 0.5 * at(AT.far, t) + 0.25 * (gl + gr) };
      const sw = windSwell(t);
      bed.peaks({ leaves: peakOf(g.leaves, sw), grass: peakOf(g.grass, sw), breeze: peakOf(g.breeze, sw) });
      bed.gusts(g, now);
    },
    get active() { return bed.active; },
  };
}
