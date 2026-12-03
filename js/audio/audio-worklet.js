// Cove soundscape: the texture bank, an AudioWorkletProcessor ('cove-textures') on the audio thread.
// Loaded by SoundGraph.prepare(ctx) (audio-graph.js); imports only audio-gen.js.
//
//   new AudioWorkletNode(ctx, 'cove-textures', { numberOfInputs: 0, outputChannelCount: [n],
//                        processorOptions: { streams: [kind, ...], seed } })
//     one output with one channel per stream; every channel is an endless, independent generator
//     (audio-gen.js), so nothing ever loops and two voices of a kind never correlate.
//   port messages:  { set: [[channel, key, value], ...] }   e.g. [3, 'density', 1.4]
//                   { stop: true }                          the processor ends (node can be collected)
// Cost: 10-35 ns per sample per stream (no allocation in process()).
import { createGen } from './audio-gen.js';

class CoveTextures extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    const seed = o.seed | 0;
    this.gens = (o.streams || []).map((kind, i) => createGen(kind, sampleRate, seed + 7919 * (i + 1)));
    this.alive = true;
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (Array.isArray(m.set)) {
        for (const [i, key, v] of m.set) { const g = this.gens[i]; if (g && Number.isFinite(v)) g.set(key, v); }
      }
      if (m.stop) this.alive = false;
    };
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (out) for (let i = 0; i < this.gens.length && i < out.length; i++) this.gens[i].fill(out[i], out[i].length);
    return this.alive;
  }
}

registerProcessor('cove-textures', CoveTextures);
