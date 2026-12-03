// Cove soundscape: renders the one-shot buffers and the cove impulse response off the main thread
// (~40 ms; ~0.3 s with the looped fallback textures a browser without AudioWorklet needs).
// Module worker; imports only audio-dsp.js (+ audio-gen.js, lib/util.js), never 'three'.
//   in : { sampleRate, seed, fallback }
//   out: { data: noiseData(...), ir: [left, right] }   all Float32Array buffers transferred
import { noiseData, coveIRData, textureKeys } from './audio-dsp.js';

self.onmessage = (e) => {
  const { sampleRate, seed, fallback } = e.data || {};
  const data = noiseData(sampleRate, seed, { fallback: !!fallback });
  const ir = coveIRData(sampleRate, seed + 11);
  self.postMessage({ data, ir }, [...textureKeys(data).map((k) => data[k].buffer), ir[0].buffer, ir[1].buffer]);
};
