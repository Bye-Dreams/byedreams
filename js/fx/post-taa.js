// Temporal anti-aliasing and upscaling for post.js.
//
// createTaa(renderer) → {
//   nextJitter() → Vector2              sub-pixel offset (INPUT pixels) for this frame's projection; the content of
//                                       the frame moves by +jitter (see applyJitter in post.js)
//   resolve(current, inputSize) → Texture
//                                       output-resolution, anti-aliased image. `current` is the display-linear
//                                       composite at the render (input) resolution with the dynamic-object mask in
//                                       its alpha (post.js); inputSize its size in pixels
//   reset()                             ignore the history on the next resolve (output resize, first frame)
//   setSize(outputWidth, outputHeight)  the history / output resolution (the canvas); the input may be smaller
//   dispose()
// }
//
// Why TAA here: the camera never moves, so the history never needs reprojecting — it is fetched exactly at the
// output pixel, with none of the resampling blur that makes TAA soft in games (and no need for a Catmull-Rom
// history fetch, which only matters when the history is reprojected to fractional positions). Each frame
// renders the scene with the next offset of a 16-sample Halton(2,3) pattern. The dominant edges of this view —
// dark rock and vine curtains against a bright sky, palm fronds, alpha-tested leaves — get real anti-aliasing,
// which MSAA cannot give alpha-tested foliage and which an HDR MSAA resolve gets wrong. It runs AFTER the tone
// curve, so edges are weighted perceptually, not in HDR.
//
// Upscaling (PERFORMANCE.md §6): the scene may be rendered at env.renderScale × the output resolution. Every
// output pixel gathers the 3×3 input samples around the point where its centre falls in this frame's jittered
// input and weights each by a Gaussian of its distance to that centre, measured in OUTPUT pixels (sharpness
// KERNEL). The frame's contribution to the history is scaled by the summed weight (how well this jitter phase
// sampled this output pixel), so over the jitter cycle the history converges to the scene filtered by an
// output-pixel-sized kernel — native-resolution geometry detail from fewer shaded pixels. At render scale 1
// the same code is a plain TAA resolve with that kernel (σ ≈ 0.32 px: as crisp as the box filter of a centre
// tap, with less aliasing). Texture detail is limited by the mip level the materials chose for the input
// resolution (env.uniforms.uLodBias lets a material compensate).
//
// Robustness: the history (half float) and the result pass through finiteColor() (post-common.js), so a NaN /
// Inf from the resolve's own maths can never persist in the history (it would otherwise stay on screen for good
// with a static camera). The current frame needs no test: post.js stores it in an 8-bit target (compRT), which
// cannot hold NaN / Inf, and the grade's inputs are sanitised before it (the 9 extra tests cost 0.11 ms at 1080p).
//
// Anything that moves has no motion vectors, so three mechanisms keep it alive:
//   * variance clipping (YCoCg, Salvi 2016 / Playdead 2016) of the history to the current 3×3 input
//     neighbourhood: nothing can ghost; when the history had to be pulled in a long way (waves, foam,
//     swaying leaves) the frame is trusted more (MOTION), so moving water stays crisp instead of smearing;
//   * a new bright highlight (a glint on the water) is let through faster (NOVELTY) so sparkle keeps its life;
//   * the dynamic-object mask (post.js: opaque meshes whose transform, instances or skeleton move; since
//     v6e no animals are in the scene, so it is normally empty) in the input's alpha, dilated by one input pixel, plus the previous frames' mask
//     carried in the history's alpha (decaying by DYNAMIC_DECAY): those pixels blend at DYNAMIC_BLEND in both
//     directions, so a 2–3 px dark mover is neither averaged away nor leave a trail. Only
//     masked pixels get this treatment, so foliage and water cannot start shimmering the way a symmetric
//     luminance test would let them.
import * as THREE from 'three';
import { passMaterial, drawPass, createTarget, FINITE_GLSL } from './post-common.js';

const BLEND = 0.1;          // weight of a well-sampled new frame when nothing moves
const CLIP_GAMMA = 1.15;    // variance-clipping box half size in standard deviations
const NOVELTY = 0.6;        // how quickly a new bright highlight replaces the history
const KERNEL = 5.0;         // reconstruction sharpness: weight = exp(−KERNEL · d²), d in output pixels (σ ≈ 0.32)
const MOTION = 0.3;         // blend when the history had to be clipped far (content changed)
const DYNAMIC_BLEND = 0.5;  // blend on dynamic-object pixels (small movers)
const DYNAMIC_DECAY = 0.5;  // per-frame decay of the dynamic coverage remembered in the history's alpha
const CLIP_WIDEN = 3.0;     // clip box × (1 + CLIP_WIDEN · (1 − render scale)): sparse input misses thin detail
const PHASES = 16;          // jitter sequence length (≥ 8 / renderScale² phases cover each output pixel)

const RESOLVE = /* glsl */ `
uniform sampler2D tCurrent;   // display-linear RGB at the input resolution (jittered) + dynamic mask in A
uniform sampler2D tHistory;   // display-linear RGB at the output resolution + remembered dynamic coverage in A
uniform vec4 uSize;           // xy: input size, zw: output size (pixels)
uniform vec2 uJitter;         // this frame's jitter in input pixels (content at x appears at x + jitter)
uniform vec4 uParams;         // x: base blend, y: clip gamma, z: novelty, w: kernel sharpness
uniform vec4 uMotion;         // x: motion blend, y: dynamic blend, z: dynamic decay, w: clip widening when upscaling
uniform float uReset;         // 1 = ignore the history
${FINITE_GLSL}
vec3 toYCoCg(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
void main() {
  vec2 ratio = uSize.xy / uSize.zw;                 // input pixels per output pixel (the render scale)
  vec2 pin = gl_FragCoord.xy * ratio + uJitter;     // where this output pixel's centre lies in the jittered input
  ivec2 base = ivec2(floor(pin));
  vec2 f = pin - vec2(base) - 0.5;                  // its offset from the nearest input sample (input pixels)
  ivec2 last = ivec2(uSize.xy) - 1;

  vec3 m1 = vec3(0.0), m2 = vec3(0.0), sum = vec3(0.0);
  float wsum = 0.0, dynamic = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec4 s = texelFetch(tCurrent, clamp(base + ivec2(x, y), ivec2(0), last), 0);
      vec3 q = toYCoCg(s.rgb);
      m1 += q; m2 += q * q;
      vec2 d = (vec2(x, y) - f) / ratio;            // sample → output centre, in output pixels
      float w = exp(-uParams.w * dot(d, d));
      sum += q * w; wsum += w;
      dynamic = max(dynamic, s.a);
    }
  }
  vec3 cur = sum / max(wsum, 1e-6);
  if (uReset > 0.5) { gl_FragColor = vec4(finiteColor(fromYCoCg(cur)), dynamic); return; }

  vec4 past = texelFetch(tHistory, ivec2(gl_FragCoord.xy), 0);
  past.rgb = finiteColor(past.rgb);   // a NaN / Inf that ever reached the history must not stick in it
  past.a = min(finiteColor(vec3(past.a)).x, 1.0);
  vec3 mean = m1 / 9.0;
  // sparse input (upscaling) misses thin detail in some jitter phases: a wider box keeps it in the history
  float gamma = uParams.y * (1.0 + uMotion.w * clamp(1.0 - ratio.x, 0.0, 0.5));
  vec3 extent = gamma * sqrt(max(m2 / 9.0 - mean * mean, 0.0)) + 1e-4;
  vec3 hist = toYCoCg(past.rgb);
  vec3 offset = hist - mean;
  vec3 ratio3 = abs(offset / extent);
  float outside = max(ratio3.x, max(ratio3.y, ratio3.z));
  if (outside > 1.0) hist = mean + offset / outside; // clip toward the neighbourhood mean

  float alpha = uParams.x * min(wsum, 1.0);                                  // how well this frame sampled the pixel
  alpha = mix(alpha, uMotion.x, clamp(outside - 1.5, 0.0, 1.0));             // the history was far off: content moved
  float novelty = max(cur.x - hist.x, 0.0) / (hist.x + 0.03);
  alpha = mix(alpha, 0.5, clamp(novelty * uParams.z, 0.0, 1.0));             // a new highlight
  float moving = max(dynamic, past.a);
  alpha = mix(alpha, uMotion.y, moving);                                     // a moving object is here or just left
  gl_FragColor = vec4(finiteColor(fromYCoCg(mix(hist, cur, alpha))), max(dynamic, past.a * uMotion.z));
}`;

// Halton(2,3), centred on 0
function halton(index, base) {
  let f = 1, r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); }
  return r;
}
const SEQUENCE = Array.from({ length: PHASES }, (_, i) => new THREE.Vector2(halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5));

export function createTaa(renderer) {
  const material = passMaterial('post.taa', RESOLVE, {
    tCurrent: { value: null }, tHistory: { value: null },
    uSize: { value: new THREE.Vector4(1, 1, 1, 1) }, uJitter: { value: new THREE.Vector2() },
    uParams: { value: new THREE.Vector4(BLEND, CLIP_GAMMA, NOVELTY, KERNEL) },
    uMotion: { value: new THREE.Vector4(MOTION, DYNAMIC_BLEND, DYNAMIC_DECAY, CLIP_WIDEN) },
    uReset: { value: 1 },
  });
  const history = [createTarget(1, 1, { filter: THREE.NearestFilter }), createTarget(1, 1, { filter: THREE.NearestFilter })];
  const jitter = new THREE.Vector2();
  let index = 0, current = 0, valid = false;

  return {
    material,
    nextJitter() {
      index = (index + 1) % SEQUENCE.length;
      return jitter.copy(SEQUENCE[index]);
    },
    resolve(currentTexture, inputSize) {
      const u = material.uniforms;
      u.tCurrent.value = currentTexture;
      u.tHistory.value = history[current].texture;
      u.uSize.value.set(inputSize.x, inputSize.y, history[0].width, history[0].height);
      u.uJitter.value.copy(jitter);
      u.uReset.value = valid ? 0 : 1;
      current = 1 - current;
      drawPass(renderer, material, history[current]);
      valid = true;
      return history[current].texture;
    },
    reset() { valid = false; },
    setSize(width, height) {
      if (history[0].width === width && history[0].height === height) return;
      for (const rt of history) rt.setSize(width, height);
      valid = false;
    },
    dispose() {
      for (const rt of history) rt.dispose();
      material.dispose();
    },
  };
}
