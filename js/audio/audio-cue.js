// Cove soundscape: the only interface sound. One system on a SoundGraph, layer 'cue' (effects).
//
//   createCue(g) -> { cue(open, t, level = 1) }   (level: the scene's gain for the breath, audio-graph CUE_LEVEL)
//     A single soft breath of air, like a page lifting in the breeze, when a section opens
//     ('section:changed' {id}); a quieter, falling one when it closes ({id: null}). Band-passed noise
//     whose two fixed bands cross-fade (no filter sweep), ~0.7 s, with a touch of the cove's reverb. It
//     sits a few LU under the bed: felt rather than heard (v5b audio-12: the old one was 26 LU under,
//     i.e. inaudible). Nothing else in the interface makes a sound: no hovers, no flights, no chimes.
const MIN_GAP = 0.35;   // s

export function createCue(g) {
  const R = g.rand;
  let last = -1e9;
  return {
    cue(open, t, level = 1) {
      if (t - last < MIN_GAP || !g.claim('cue')) return;
      last = t;
      const nodes = [], out = g.gain(1), amp = (open ? 0.32 : 0.21) * Math.max(0, Math.min(1, +level || 0));
      const src = g.noiseSrc('pink', t), lo = g.filter('bandpass', 700, 0.8), hi = g.filter('bandpass', 1900, 0.9);
      const lg = g.gain(0), hg = g.gain(0);
      const [first, second] = open ? [lg, hg] : [hg, lg];     // rising on open, falling on close
      first.gain.setValueAtTime(0, t);
      first.gain.linearRampToValueAtTime(amp, t + 0.22);
      first.gain.setTargetAtTime(0, t + 0.26, 0.11);
      second.gain.setValueAtTime(0, t + 0.12);
      second.gain.linearRampToValueAtTime(amp * 0.65, t + 0.34);
      second.gain.setTargetAtTime(0, t + 0.38, 0.13);
      src.connect(lo).connect(lg).connect(out);
      src.connect(hi).connect(hg).connect(out);
      nodes.push(out, src, lo, hi, lg, hg);
      g.place('cue', out, { pan: (R() - 0.5) * 0.3, wet: 0.2, nodes });
      g.release('cue', nodes, t + 1.4);
    },
  };
}
