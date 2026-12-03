// Cove soundscape: the rock. One system on a SoundGraph, layer 'drips' (effects). Classic cove only.
//
//   createCove(g) -> { setTod(now), tick(now, until) }
//
//   drips  Seeps under the overhang of the left cove wall falling into the tide pools of the low shelf
//          (17-31 m away, docs/ART_BIBLE.md §4). Three fixed spots, each with its own pitch, so a spot
//          always sounds like itself. A drop is a tiny click plus a bubble resonance whose pitch rises as
//          it decays (brief FM sparkle at the onset). Occasional (one every ~4-12 s), soft and mostly
//          carried by the cove reverb: one of the few near sounds the rock reflects.
//
// v11 (BRIEF_V11 decision 7): the campfire's crackle, pops and breath are gone from both coves (the painted
// cove has no fire; the classic cove keeps its fire as a picture only, in silence). The 'crackle' generator
// stays in audio-gen.js unused.
import { envelope } from './audio-dsp.js';

const DRIPS = [ // pos, pitch (Hz), loudness
  { pos: [-13.5, 0.25, 3.8], freq: 1150, amp: 1.0 },
  { pos: [-16.5, 0.2, -0.8], freq: 1620, amp: 0.8 },
  { pos: [-19.5, 0.3, -7], freq: 2050, amp: 0.7 },
];

// ------------------------------------------------------------------------------------ drips
function createDrips(g) {
  const c = g.ctx, R = g.rand;
  let next = c.currentTime + 3 + 4 * R();

  function drip(spot, t, scale) {
    if (!g.claim('drips')) return;
    const f0 = spot.freq * (0.97 + 0.06 * R()), amp = 0.07 * spot.amp * scale * g.todMix(0.8, 0.9, 1), nodes = [];
    const out = g.gain(1);
    const car = g.osc('sine', f0), mod = g.osc('sine', f0 * 2.01), modG = g.gain(0), env = g.gain(0);
    car.frequency.setValueAtTime(f0, t);
    car.frequency.exponentialRampToValueAtTime(f0 * (1.3 + 0.35 * R()), t + 0.06 + 0.03 * R());
    modG.gain.setValueAtTime(f0 * 0.9, t);
    modG.gain.setTargetAtTime(0, t, 0.007);
    envelope(env.gain, t, 0.0015, amp, 0.028 + 0.03 * R());
    mod.connect(modG).connect(car.frequency);
    car.connect(env).connect(out);
    const click = g.noiseSrc('white', t), hp = g.filter('highpass', 3500, 0.7), clickG = g.gain(0);
    envelope(clickG.gain, t, 0.0004, amp * 0.3, 0.0015);
    click.connect(hp).connect(clickG).connect(out);
    car.start(t); mod.start(t);
    nodes.push(out, car, mod, modG, env, click, hp, clickG);
    g.place('drips', out, { pos: spot.pos, ref: 6, dry: 1, wet: 0.7, nodes });
    g.release('drips', nodes, t + 0.45);
  }

  return {
    tick(now, until) {
      if (next < now - 1) next = now + R();
      while (next < until) {
        const spot = DRIPS[Math.floor(R() * DRIPS.length)];
        drip(spot, next, 1);
        if (R() < 0.25) drip(spot, next + 0.4 + 0.7 * R(), 0.6 + 0.3 * R());   // a second drop
        next += 3 - Math.log(1 - R()) * 5;                                     // ~8 s on average
      }
    },
  };
}

export function createCove(g) {
  const drips = createDrips(g);
  return {
    setTod() {},
    tick(now, until) { drips.tick(now, until); },
  };
}
