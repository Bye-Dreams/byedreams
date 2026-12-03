// The far land's dev fallback (module worker): generates and encodes ONE layer of land-defs.js off the main
// thread when the baked heightfields (assets/land/) are missing or stale, or with ?landgen=1. 4–13 s per
// layer on a laptop, so the site normally never runs it — tools/land_bake.py bakes the same bytes offline.
//   in:  { index }  (LAYER_DEFS[index])      out: { meta, h8, a8 } (land-gen.js encodeLayer) or { error }
import { LAYER_DEFS } from './land-defs.js';
import { generateLayer, encodeLayer } from './land-gen.js';

self.onmessage = (e) => {
  try {
    const out = encodeLayer(generateLayer(LAYER_DEFS[e.data.index]));
    self.postMessage(out, [out.h8.buffer, out.a8.buffer]);
  } catch (err) {
    self.postMessage({ error: String((err && err.message) || err) });
  }
};
