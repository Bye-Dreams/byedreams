// Contact world soundscape: wind across the hill above the world (js/worlds/contact.js). One system on a
// SoundGraph, layer 'hill' (ambience). Silent and costless until the Contact world opens: its texture
// streams are built on the first enable and stopped a few seconds after it closes. Like every other
// ambience layer it is heard only while the visitor's Ambient switch is on (audio.js; off by default).
//
//   createHillSound(g) -> { enable(on, now), gusts(t, now), tick(now), stop() }
//     gusts(t) samples the world's wind field (js/worlds/contact-field.js → js/lib/wind-field.js, the
//     same gusts that bend the grass and plumes on screen) at a few points around the listener, ~10x per
//     second, at the WORLD's clock (contact-field.js clock.t, written by the world each frame; the t
//     passed in is used only while the world is not drawing), so a gust is heard where it is seen.
//
// v11 (BRIEF_V11 decision 3: sitting in the grass on a windswept hill, dune plumes nearest at the lower
// left): what you hear there, quiet and open (no reverb: no walls)
//   air      a soft, low breathy wash in two decorrelated streams (left / right), swelling with the
//            gusts and easing in the lulls; the faintest airy breath rides on the strongest gusts
//   reeds    the tall dry reeds close by on the left: a papery, brighter swish whose level and grain
//            density follow the gust passing through them, plus the odd tick of stalks touching in a
//            strong gust (rare and soft)
//   grass    the grass along the bottom, left and right: a dense, soft leafy haze following the gust on
//            that side (a front is heard crossing left → right as it is seen crossing the grass)
//   far      v11: now and then (every ~40–90 s, only when a gust is up out there) a faint, distant leaf
//            rustle, as of trees somewhere below the hill: swells over a few seconds and dies away
//   blow     v11d (BRIEF_V11 Part G): the hill's occasional BIG BLOWS (js/worlds/contact-hill.js hillBlow, the
//            same front that bends the plants far over) are heard: the air, the grass on that side and the
//            reeds swell with the front as it crosses left → right, the airy breath comes up, then all settle.
//            With no blow passing, every level is exactly as before.
// No animals, no tones, no music: wind and what it moves. Gains glide (setTargetAtTime), no LFOs.
// Level (offline, .snaps/v10/audio/levels.txt): ≈ −24 LUFS solo with every slider at 1; at the UI's default
// sliders the whole Contact mix is ≈ −36 LUFS, a little under the music (≈ −33).
import * as field from '../worlds/contact-field.js';
import { windSwell } from '../lib/wind-field.js';

// The shared field; a stand-in with the same character if the world's module ever stops exporting it
// (a missing named import would stop the whole sound module from loading).
const hillGust = typeof field.hillGust === 'function' ? field.hillGust : (x, d, t) => {
  const a = x - 4.4 * t, v = 0.5 + 0.25 * Math.sin(0.135 * a + 0.045 * d) + 0.15 * Math.sin(0.31 * a - 0.11 * d + 1.3);
  return Math.min(1, Math.max(0, v)) * (0.75 + 0.25 * Math.sin(0.071 * t + 0.8));
};

//   where (x right, d ahead, metres), pan
const AT = { left: [-6, 4, -0.5], right: [6, 4, 0.5], far: [0, 22, 0], reeds: [-1.6, 2, -0.62], trees: [14, 60, 0.4] };
// first (2026-12-03, owner: "the effect sounds of the grass are way too loud in the normal scenario") (grass 0.15 → 0.075, reeds 0.17 → 0.107), then (2026-12-03, owner: "sync sound effects to wind effects ... slightly louder again ... a more natural grass and wind feel"):
// grass 0.11 and reeds 0.14 at a full gust over lower floors (FLOOR): quieter in a lull, heard in a gust
const LEVEL = { air: 0.36, hiss: 0.06, grass: 0.11, reeds: 0.14, ticks: 0.12, trees: 0.05 };
const TREES_EVERY = [40, 90];   // s between distant rustles (world clock), at the earliest
const FLOOR = { air: 0.3, grass: 0.16, reeds: 0.13 };
const STOP_AFTER = 4;     // s after disable: the streams stop (no CPU while the cove is up)
const BLOW_GAIN = { air: 0.75, grass: 0.9, reeds: 0.8, hiss: 1.6 };   // v11d: how far each voice swells at a full blow

// v11d: the big blows' field lives with the hill (contact-hill.js hillBlow). It is fetched lazily, the first time
// the hill's sound runs (the Contact world, which loads that module, is open by then), so this module stays small
// and loads nothing more with the cove. Until it is in (or if it is missing), no blow is heard.
let blowAt = null, blowAsked = false;
function hillBlow(x, d, t) {
  if (!blowAsked) {
    blowAsked = true;
    import('../worlds/contact-hill.js').then((m) => { if (typeof m.hillBlow === 'function') blowAt = m.hillBlow; }).catch(() => { /* no blows */ });
  }
  if (!blowAt) return 0;
  const v = blowAt(x, d, t);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

export function createHillSound(g) {
  let bank = null, nodes = null, on = false, offAt = 0, made = [];

  function build() {
    // pink ×2 (air L / R), leaves ×2 (grass L / R), leaves (the reeds' swish), rustle (stalk ticks),
    // leaves (the distant trees)
    bank = g.streams(['pink', 'pink', 'leaves', 'leaves', 'leaves', 'rustle', 'leaves']);
    const voice = (src, chain, pan) => {
      const gain = g.gain(0);
      let n = src;
      for (const f of chain) n = n.connect(f);
      n.connect(gain);
      made.push(gain, ...g.place('hill', gain, { pan }).nodes);
      return gain.gain;
    };
    nodes = {
      airL: voice(bank.out[0], [g.filter('bandpass', 360, 0.55), g.filter('lowpass', 1400, 0.6)], -0.6),
      airR: voice(bank.out[1], [g.filter('bandpass', 410, 0.55), g.filter('lowpass', 1400, 0.6)], 0.6),
      // the airy breath: a delayed copy of the air streams, a higher band
      hissL: voice(g.tap(bank.out[0], 0.21), [g.filter('bandpass', 1500, 0.7)], -0.35),
      hissR: voice(g.tap(bank.out[1], 0.17), [g.filter('bandpass', 1650, 0.7)], 0.35),
      grassL: voice(bank.out[2], [g.filter('bandpass', 2900, 0.6), g.filter('highshelf', 6000, 0.7, -8)], AT.left[2]),
      grassR: voice(bank.out[3], [g.filter('bandpass', 2700, 0.6), g.filter('highshelf', 6000, 0.7, -8)], AT.right[2]),
      // reeds: drier and a little brighter than the grass (stiff leaves and seed heads), no harsh top
      reeds: voice(bank.out[4], [g.filter('bandpass', 4200, 0.8), g.filter('lowshelf', 1200, 0.7, -6), g.filter('lowpass', 7500, 0.6)], AT.reeds[2]),
      ticks: voice(bank.out[5], [g.filter('bandpass', 2600, 0.9), g.filter('lowpass', 4500, 0.6)], AT.reeds[2] + 0.08),
      // far below the hill: dull and soft (distance takes the top), a little to the right
      trees: voice(bank.out[6], [g.filter('bandpass', 1500, 0.7), g.filter('lowpass', 2600, 0.7)], AT.trees[2]),
    };
  }

  const shape = (floor, gust, curve) => floor + (1 - floor) * Math.pow(gust, curve);
  // (2026-12-03, synced) what bends the hill's grass: the gust × (0.4 + 0.6 · swell), a quarter second back
  const at = (p, t) => { const v = hillGust(p[0], p[1], t - 0.25) * (0.4 + 0.6 * windSwell(t)); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.3; };
  // the distant rustle: { next: world time it may come, until: when the current one ends }
  const trees = { next: 0, peakAt: 0, until: 0 };

  return {
    enable(next, now) {
      on = !!next;
      if (on && !bank) build();
      if (!on) offAt = now;
    },
    /** t: the world's clock (env.time), now: the audio context's time */
    gusts(tIn, now) {
      if (!bank) return;
      const t = field.clock && Number.isFinite(field.clock.t) ? field.clock.t : tIn;
      const gl = at(AT.left, t), gr = at(AT.right, t), gf = at(AT.far, t), gd = at(AT.reeds, t);
      // v11d: the big blow where each voice listens (0 when none is passing: then nothing below changes)
      const bl = hillBlow(AT.left[0], AT.left[1], t), br = hillBlow(AT.right[0], AT.right[1], t);
      const bd = hillBlow(AT.reeds[0], AT.reeds[1], t), bf = hillBlow(AT.far[0], AT.far[1], t);
      const up = (b, k) => 1 + k * b;
      const air = (x, b) => LEVEL.air * shape(FLOOR.air, 0.5 * x + 0.5 * gf, 1.3) * up(0.5 * b + 0.5 * bf, BLOW_GAIN.air);
      nodes.airL.setTargetAtTime(air(gl, bl), now, 0.6);
      nodes.airR.setTargetAtTime(air(gr, br), now, 0.6);
      nodes.hissL.setTargetAtTime(LEVEL.hiss * Math.max(Math.pow(gl, 2.4), 0.6 * bl) * up(bl, BLOW_GAIN.hiss), now, 0.5);
      nodes.hissR.setTargetAtTime(LEVEL.hiss * Math.max(Math.pow(gr, 2.4), 0.6 * br) * up(br, BLOW_GAIN.hiss), now, 0.5);
      nodes.grassL.setTargetAtTime(LEVEL.grass * shape(FLOOR.grass, Math.min(1, gl + bl), 1.5) * up(bl, BLOW_GAIN.grass), now, 0.35);
      nodes.grassR.setTargetAtTime(LEVEL.grass * shape(FLOOR.grass, Math.min(1, gr + br), 1.5) * up(br, BLOW_GAIN.grass), now, 0.35);
      nodes.reeds.setTargetAtTime(LEVEL.reeds * shape(FLOOR.reeds, Math.min(1, gd + bd), 1.7) * up(bd, BLOW_GAIN.reeds), now, 0.3);
      const gdB = Math.min(1, gd + bd);
      nodes.ticks.setTargetAtTime(LEVEL.ticks * Math.pow(Math.max(0, gdB - 0.45) / 0.55, 2), now, 0.4);
      bank.set(2, 'density', 0.35 + 1.4 * Math.min(1, gl + bl));
      bank.set(3, 'density', 0.35 + 1.4 * Math.min(1, gr + br));
      bank.set(4, 'density', 0.25 + 1.6 * Math.pow(gdB, 1.3));
      bank.set(5, 'density', 0.1 + 1.2 * Math.pow(gdB, 2));
      // a rare distant rustle, when a gust is up out there: it swells for ~2.5 s, then dies away (~4 s)
      if (!trees.next) trees.next = t + TREES_EVERY[0] * (0.3 + 0.7 * Math.random());
      const gt = at(AT.trees, t);
      if (t >= trees.next && t > trees.until && gt > 0.38) {
        trees.peakAt = t + 2.5; trees.until = t + 8;
        trees.next = t + TREES_EVERY[0] + Math.random() * (TREES_EVERY[1] - TREES_EVERY[0]);
      } else if (t < trees.next - TREES_EVERY[1] - 10) trees.next = t + TREES_EVERY[0];   // (the clock went back)
      const k = t < trees.until ? (t < trees.peakAt ? 1 : 0.0) : 0;
      nodes.trees.setTargetAtTime(LEVEL.trees * k * (0.6 + 0.4 * gt), now, k ? 0.9 : 1.4);
      bank.set(6, 'density', 0.3 + 1.1 * gt);
    },
    tick(now) {
      if (!on && bank && now - offAt > STOP_AFTER) this.stop();
    },
    stop() {
      if (!bank) return;
      bank.stop();
      for (const n of made) { try { n.disconnect(); } catch { /* gone */ } }
      bank = null; nodes = null; made = [];
    },
    get active() { return !!bank; },
  };
}
