// Restrained HDR bloom for post.js — a downsample / upsample pyramid (Jimenez, "Next Generation Post
// Processing in Call of Duty: Advanced Warfare", 2014).
//
// createBloom(renderer) → {
//   render(sceneTexture, { threshold, knee, exposure }) → Texture   half of the render resolution, linear HDR
//   materials                         the pass materials (post.js pre-compiles them)
//   setSize(renderWidth, renderHeight), dispose()
// }
// The prefilter reads the scene at render resolution with four bilinear taps (a 4×4-texel footprint, so
// a one-pixel glint cannot flicker in and out of the half-res grid), averages them with Karis weights
// (1 / (1 + luma): single-pixel fireflies cannot dominate) and keeps only what is brighter than `threshold`
// after exposure, with a soft knee. Only genuinely bright sources pass — the sun and moon and their
// glow, the glitter path, the campfire — never lit sand, foam or open sky. Each upsample tent-filters the coarser level and
// blends it with the finer one (SCATTER), so the result is energy-normalised and the composite scales
// it with a single small strength.
import * as THREE from 'three';
import { passMaterial, drawPass, createTarget, FINITE_GLSL } from './post-common.js';

const LEVELS = 6;      // 1/2 … 1/64 of the render resolution
const SCATTER = 0.65;  // how much each coarser level spreads into the next finer one

const PREFILTER = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;     // texel of tInput (render resolution)
uniform vec3 uThreshold; // x: threshold, y: knee, z: exposure
varying vec2 vUv;
${FINITE_GLSL}
float karis(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * uThreshold.z); }
void main() {
  vec3 a = finiteColor(texture2D(tInput, vUv + vec2(-1.0, -1.0) * uTexel).rgb);
  vec3 b = finiteColor(texture2D(tInput, vUv + vec2(1.0, -1.0) * uTexel).rgb);
  vec3 c = finiteColor(texture2D(tInput, vUv + vec2(-1.0, 1.0) * uTexel).rgb);
  vec3 d = finiteColor(texture2D(tInput, vUv + vec2(1.0, 1.0) * uTexel).rgb);
  float wa = karis(a), wb = karis(b), wc = karis(c), wd = karis(d);
  vec3 color = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  float bright = max(color.r, max(color.g, color.b)) * uThreshold.z;
  float soft = clamp(bright - uThreshold.x + uThreshold.y, 0.0, 2.0 * uThreshold.y);
  soft = soft * soft / (4.0 * uThreshold.y + 1e-5);
  color *= max(soft, bright - uThreshold.x) / max(bright, 1e-5);
  gl_FragColor = vec4(color, 1.0);
}`;

const DOWNSAMPLE = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 tap(float x, float y) { return texture2D(tInput, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
  vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
  vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
  vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
  vec3 color = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(color, 1.0);
}`;

const UPSAMPLE = /* glsl */ `
uniform sampler2D tInput;  // coarser level
uniform sampler2D tSkip;   // this level's downsample
uniform vec2 uTexel;       // texel of tInput
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tInput, vUv).rgb * 4.0;
  s += (texture2D(tInput, vUv + vec2(-uTexel.x, 0.0)).rgb + texture2D(tInput, vUv + vec2(uTexel.x, 0.0)).rgb
      + texture2D(tInput, vUv + vec2(0.0, -uTexel.y)).rgb + texture2D(tInput, vUv + vec2(0.0, uTexel.y)).rgb) * 2.0;
  s += texture2D(tInput, vUv - uTexel).rgb + texture2D(tInput, vUv + uTexel).rgb
     + texture2D(tInput, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tInput, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  gl_FragColor = vec4(mix(texture2D(tSkip, vUv).rgb, s / 16.0, ${SCATTER.toFixed(3)}), 1.0);
}`;

export function createBloom(renderer) {
  const prefilter = passMaterial('post.bloom.prefilter', PREFILTER, {
    tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: new THREE.Vector3(1, 0.5, 1) },
  });
  const downsample = passMaterial('post.bloom.down', DOWNSAMPLE, { tInput: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const upsample = passMaterial('post.bloom.up', UPSAMPLE, {
    tInput: { value: null }, tSkip: { value: null }, uTexel: { value: new THREE.Vector2() },
  });
  const down = Array.from({ length: LEVELS }, () => createTarget(1, 1));
  const up = Array.from({ length: LEVELS - 1 }, () => createTarget(1, 1));
  const inputTexel = new THREE.Vector2(1, 1);

  function render(sceneTexture, { threshold, knee, exposure }) {
    prefilter.uniforms.tInput.value = sceneTexture;
    prefilter.uniforms.uTexel.value.copy(inputTexel);
    prefilter.uniforms.uThreshold.value.set(threshold, knee, exposure);
    drawPass(renderer, prefilter, down[0]);
    for (let i = 1; i < LEVELS; i++) {
      downsample.uniforms.tInput.value = down[i - 1].texture;
      downsample.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
      drawPass(renderer, downsample, down[i]);
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      const coarser = i === LEVELS - 2 ? down[LEVELS - 1] : up[i + 1];
      upsample.uniforms.tInput.value = coarser.texture;
      upsample.uniforms.tSkip.value = down[i].texture;
      upsample.uniforms.uTexel.value.set(1 / coarser.width, 1 / coarser.height);
      drawPass(renderer, upsample, up[i]);
    }
    return up[0].texture;
  }

  return {
    render,
    materials: [prefilter, downsample, upsample],
    setSize(width, height) {
      inputTexel.set(1 / Math.max(1, width), 1 / Math.max(1, height));
      for (let i = 0; i < LEVELS; i++) {
        const w = Math.max(1, Math.round(width / 2 ** (i + 1))), h = Math.max(1, Math.round(height / 2 ** (i + 1)));
        down[i].setSize(w, h);
        if (i < LEVELS - 1) up[i].setSize(w, h);
      }
    },
    dispose() {
      for (const rt of [...down, ...up]) rt.dispose();
      for (const mat of [prefilter, downsample, upsample]) mat.dispose();
    },
  };
}
