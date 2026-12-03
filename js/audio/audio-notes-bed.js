// Notes world (the big moonlit tree): its ambience, all recorded (owner, 2026-11-22: the M5 idea, contained,
// no generated layers, milder wind than M5, and now and then no breeze at all). Replaces the canopy bed
// (audio-scenes.js createCanopy) on the same layer, 'canopy', with the same API:
//   createNotesBed(g, { gustAt?, seed?, only? }) -> { enable(on, now), gusts(t, now), tick(now), stop(), ready(), state(), active }
//     gusts(t, now): t = env.time (the scene clock the visuals use), now = the audio clock; ~10× per second.
//     The gust is the shared wind field (js/lib/wind-field.js) at the canopy's left and right, as the
//     visuals bend the leaves: gust · (0.45 + 0.55 · swell), 0..1. gustAt(t) -> 0..1 overrides it (previews).
// Layers (audio-recbed.js; clips are trims of the sound-lab recordings, assets/audio/beds/, credited in
// assets/CREDITS.md):
//   leaves  bruno.auzet "gusts in a tree" (Freesound 714265, CC0): the tree overhead
//   grass   klankbeeld reed-grass close (331999, CC BY 4.0) rotating with YleArkisto reeds and bulrushes
//           (326445, CC BY 4.0): a soft dry swish low around the tree
//   breeze  kyles forest breeze (637559, CC0) rotating with Hear_it_use_it pines (849627, CC BY 4.0):
//           a low, steady air, lifted at most ~2.5 dB by a gust
// Contained: each layer runs through a gentle compressor and a capped gust curve; calm stretches (every
// ~8-11 s, ~1-2 s long, quick fades) take the breeze out entirely and dip the leaves and grass a little.
// Levels: matched to the canopy bed it replaces (dev/sound-lab/recbed-lab.js; docs/sound-samples/README.txt).
import { windSample, BASE } from '../lib/wind-field.js';
import { createRecBed } from './audio-recbed.js';

const AT = { left: [-5, 3], right: [4, 6] };   // as the canopy bed (audio-scenes.js CANOPY_AT)
const URL_OF = (id) => new URL(`../../assets/audio/beds/${id}.webm`, import.meta.url).href;

export const NOTES_LAYERS = [
  {
    id: 'leaves', rate: 32000, grain: [16, 30], xfade: 2.5, switchP: 0, level: 1.66,
    files: [{ url: URL_OF('leaves-fs714265'), segments: [[0.8, 150.2]], gainDb: -6.55, hpfHz: 500 }],
    comp: { threshold: -38, knee: 12, ratio: 4, attack: 0.08, release: 0.7 },
    lift: { rangeDb: 6.5, curve: 1.2, capDb: 6.5, rise: 1.2, fall: 2.6, tauUp: 0.45, tauDown: 0.9 },
    lp: { closed: 12000, open: 16000 }, calm: 0, ebb: 0,
  },
  {
    // first (2026-12-03, owner: "the effect sounds of the grass are way too loud in the normal scenario") (0.559 → 0.28), then (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): 0.5 at a full gust with a
    // wider range (8 dB), so a lull is quieter than before and a gust you see is a gust you hear
    id: 'grass', rate: 32000, grain: [12, 22], xfade: 2.5, switchP: 0.5, level: 0.5,
    files: [
      { url: URL_OF('grass-fs331999'), segments: [[0.8, 76.2]], gainDb: -8.32, hpfHz: 300 },
      { url: URL_OF('grass-fs326445'), segments: [[0.8, 90.2]], gainDb: -8.81, hpfHz: 600 },
    ],
    comp: { threshold: -36, knee: 12, ratio: 4, attack: 0.06, release: 0.6 },
    lift: { rangeDb: 8, curve: 1.2, capDb: 8, rise: 1.2, fall: 2.6, tauUp: 0.45, tauDown: 0.9 },
    lp: { closed: 4500, open: 12000 }, calm: 0, ebb: 0,
  },
  {
    id: 'breeze', rate: 24000, grain: [18, 30], xfade: 3, switchP: 0.5, level: 0.055,
    files: [
      { url: URL_OF('wind-fs637559'), segments: [[0.8, 94.7]], gainDb: -9.31, hpfHz: 100 },
      { url: URL_OF('wind-fs849627'), segments: [[0.8, 90.2]], gainDb: -9.05, hpfHz: 100 },
    ],
    comp: { threshold: -38, knee: 10, ratio: 3, attack: 0.2, release: 1.2 },
    lift: { rangeDb: 5, curve: 1.1, capDb: 5, rise: 2, fall: 4, tauUp: 1.0, tauDown: 1.6 },
    lp: { closed: 800, open: 1100 },   // owner 2026-11-22 (3): soft air, not a white-noise hiss
    // (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): no random breaths or ebbs any more (they dipped the sound while the grass was moving); the quiet
    // spells are the wind's own lulls (wind-field.js windSwell), seen and heard together
    calm: 0, ebb: 0,
  },
];
// milder than Contact: longer and more frequent calm stretches
// owner 2026-11-22: short breaths, not long calms: every ~8-11 s the breeze fades out for ~1-2 s, then back
// owner 2026-11-22 (2): the whole bed is lower (leaves/grass -4 dB, breeze -6 dB) and a breath only dips it
// owner 2026-11-22 (3): 'a lot of wind, not a lot of leaves': the leaves lose their wind body (HPF 500 Hz) and
// keep their top (LP 12-16 kHz) at +4 dB; the breeze is 8 dB lower and low-passed so it is air, not hiss
export const NOTES_CALM = { first: [4, 6], every: [5.5, 7.5], last: [0.5, 1.2], fadeOut: 0.8, fadeIn: 1.0, breakGust: 0.9, minHold: 0.4 };
// owner 2026-11-22 (Part H): "the background wind sound can be a bit too 'much' sometimes, like it doesn't need
// to always be so constant": on top of the short breaths, every ~40-90 s a longer ebb: over ~3.5 s the breeze
// sinks ~10 dB (grass -2.5, leaves -1.5), stays down 5-12 s, then comes back over ~5 s
export const NOTES_EBB = { first: [30, 50], every: [40, 90], last: [5, 12], fadeOut: 3.5, fadeIn: 5 };

export function createNotesBed(g, { gustAt = null, seed, only, log } = {}) {
  const bed = createRecBed(g, { layer: 'canopy', layers: NOTES_LAYERS, calm: NOTES_CALM, ebb: NOTES_EBB, seed, only, log });
  const s = {};
  // (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"): exactly what bends the grass (notes-meadow.js strength2: the gust × (0.1 + 0.9 · swell), or the gust
  // on demand), normalised past the calm floor, a quarter second back (the grass's own lag behind the front)
  const LAG = 0.25;
  const at = (p, t) => { const w = windSample(p[0], p[1], t - LAG, s); return (w.strength - BASE) / (1 - BASE); };
  return {
    enable: bed.enable, tick: bed.tick, stop: bed.stop, ready: bed.ready, state: bed.state,
    gusts(t, now) {
      const v = gustAt ? gustAt(t) : 0.5 * (at(AT.left, t) + at(AT.right, t));
      bed.gusts(Number.isFinite(v) ? v : 0.3, now);
    },
    get active() { return bed.active; },
  };
}
