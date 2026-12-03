// Cove soundscape: living things. One system on a SoundGraph, layer 'insects' (ambience).
//
//   createLife(g) -> { setTod(now), tick(now, until) }
//
//   insects  The tropical night. A first single cricket in the grass at the wall foot starts in the blue
//            hour (night weight ≥ 0.12), pausing often; a second joins in the tufts in front, then a
//            katydid trilling on the right shoulder, and the distant chorus from the vegetation (right
//            shoulder, the jungle on the arch, the wall ledges) swells in with the night. At dawn the
//            chorus thins first and the singers fall silent in reverse order. Each near insect is one
//            persistent oscillator playing its whole song spectrum (insectWaveData, an FFT done once when
//            the graph is built) opened in chirps by a gate that tick() schedules; the chorus is three
//            endless worklet streams (audio-gen.js 'chorus'). Built when night begins, freed once the day
//            has faded it out (no cost by day).
// No birds: synthesized terns read as a synthesizer (v5b audio-8). Off for now: the scene has no
// animals (owner, 2026-11-19), so audio-graph.js does not build this system (its LIFE switch).
import { insectWaveData } from './audio-dsp.js';

const CHORUS = [ // the distant chorus, three patches of vegetation: pos, level
  { pos: [32, 8, 4], level: 0.032 }, { pos: [-6, 30, -36], level: 0.02 }, { pos: [-22, 10, -2], level: 0.023 },
];
const SINGERS = [ // near insects: pos, song, level, reverb send, trill, the night weight it joins at
  { pos: [-17, 4.2, 1], freq: 4450, pulseHz: 27, power: 2, level: 0.065, wet: 0.22, trill: false, from: 0.12 },
  { pos: [9, 1.1, 8], freq: 4780, pulseHz: 31, power: 2, level: 0.04, wet: 0.18, trill: false, from: 0.35 },
  { pos: [33, 12, -2], freq: 6100, pulseHz: 42, power: 3, level: 0.035, wet: 0.1, trill: true, from: 0.55 },
];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function createInsects(g) {
  const c = g.ctx, R = g.rand;
  const waves = SINGERS.map((s) => { const { real, imag } = insectWaveData(s); return c.createPeriodicWave(real, imag); });
  let live = null, quietSince = 0, rare = 0;

  function build(t) {
    const nodes = [], chorus = [], singers = [], mods = [];
    const bank = g.streams(CHORUS.map(() => 'chorus'));
    CHORUS.forEach((s, i) => {
      const swell = g.gain(1), amp = g.gain(0);
      bank.out[i].connect(swell).connect(amp);
      nodes.push(swell, amp);
      mods.push(g.wander([[swell.gain, (v) => 0.6 + 0.6 * v]], 3, 10));       // the chorus ebbs and swells
      g.place('insects', amp, { pos: s.pos, ref: Infinity, nodes });
      chorus.push([amp.gain, s.level]);
    });
    SINGERS.forEach((s, i) => {
      const osc = c.createOscillator(), gate = g.gain(0), amp = g.gain(0);
      osc.setPeriodicWave(waves[i]);
      osc.frequency.value = s.pulseHz;
      osc.connect(gate).connect(amp);
      osc.start(t);
      nodes.push(osc, gate, amp);
      g.place('insects', amp, { pos: s.pos, ref: 12, wet: s.wet, nodes });
      singers.push({ spec: s, amp: amp.gain, gate: gate.gain, next: t + R() * 2 });
    });
    return { bank, nodes, chorus, singers, mods };
  }

  // A chirp opens the gate for 3-5 wing strokes; now and then the insect falls silent for a while (more
  // often while the night is young).
  function chirp(v, t) {
    const len = (3 + Math.floor(R() * 3)) / v.spec.pulseHz;
    v.gate.setTargetAtTime(1, t, 0.004);
    v.gate.setTargetAtTime(0, t + len, 0.006);
    return R() < 0.07 + rare ? 2 + 4 * R() : 0.42 + 0.3 * R();
  }
  // The katydid trills in long bursts with breaths between them.
  function burst(v, t) {
    const len = 1.5 + 3 * R();
    v.gate.setTargetAtTime(1, t, 0.08);
    v.gate.setTargetAtTime(0, t + len, 0.15);
    return len + 1 + 2.5 * R();
  }

  return {
    setTod(now) {
      const n = g.weights.night, m = g.weights.morning;
      if (n > 0.03 && !live) live = build(now);
      if (!live) return;
      const w = Math.pow(n, 1.5) * (1 - 0.35 * m);                 // the chorus thins first at dawn
      for (const [p, level] of live.chorus) p.setTargetAtTime(level * w, now, 2);
      for (const v of live.singers) {
        const from = v.spec.from + 0.06 * m;                        // and the singers leave in reverse order
        v.amp.setTargetAtTime(v.spec.level * sstep(from, from + 0.2, n), now, 2);
      }
      rare = 0.25 * (1 - sstep(0.3, 0.8, n));
    },
    tick(now, until) {
      if (!live) return;
      if (g.weights.night < 0.02) {
        if (!quietSince) quietSince = now;
        if (now - quietSince > 8) {                                 // 4 fade time constants later: inaudible
          live.mods.forEach((m) => g.unwander(m));
          live.bank.stop();
          g.free(live.nodes);
          live = null;
        }
        return;
      }
      quietSince = 0;
      for (const v of live.singers) {
        if (v.next < now - 1) v.next = now + R();
        while (v.next < until) v.next += v.spec.trill ? burst(v, v.next) : chirp(v, v.next);
      }
    },
  };
}

export function createLife(g) {
  const insects = createInsects(g);
  insects.setTod(g.ctx.currentTime);
  return insects;
}
