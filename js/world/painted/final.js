// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the frame (js/world/painted/final.js, v11b, cove builder).
//  The scene renders LINEAR radiance into a multisampled half-float target (MSAA: soft, unaliased grass,
//  leaves, tripod legs; alpha-to-coverage for the cards), then ONE full-screen pass grades it: exposure, a
//  soft shoulder (no clipped highlights), the painting's indigo lift in the darks, a whisper of vignette,
//  sRGB, and a 1-LSB blue-noise dither (no banding in the sky gradients). No bloom, no grain, no aberration.
//    createFinal(THREE, renderer, { samples }) → { target, resize(w, h), render(), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uScene;
uniform float uExposure;
uniform float uFrame;
varying vec2 vUv;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 toSRGB(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec3 c = texture2D(uScene, vUv).rgb * uExposure;
  // 36's balance: a touch lighter overall and a little more blue-green in the shadows and mid tones
  c *= vec3(1.04, 1.11, 1.10);
  // soft shoulder above ~0.6 (linear), identity below
  vec3 k = max(c - 0.6, 0.0);
  c = min(c, 0.6) + k / (1.0 + k * 1.6);
  // indigo lift in the darks (36 never goes to black)
  c += vec3(0.0035, 0.004, 0.0105) * (1.0 - smoothstep(0.0, 0.08, c));
  // a whisper of vignette
  vec2 q = vUv - 0.5;
  c *= 1.0 - 0.16 * smoothstep(0.25, 0.85, dot(q * vec2(1.2, 1.0), q * vec2(1.2, 1.0)) * 2.0);
  vec3 s = toSRGB(c);
  float n = hash12(gl_FragCoord.xy + fract(uFrame * 0.618) * 97.0) + hash12(gl_FragCoord.xy * 1.7 + 13.1) - 1.0;
  gl_FragColor = vec4(s + n / 255.0, 1.0);
}
`;

export function createFinal(THREE, renderer, { samples = 4 } = {}) {
  const target = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false,
    colorSpace: THREE.LinearSRGBColorSpace,
  });
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uScene: { value: target.texture }, uExposure: { value: 1.0 }, uFrame: { value: 0 } },
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return {
    target, uniforms: mat.uniforms,
    resize(w, h) { if (target.width !== w || target.height !== h) target.setSize(w, h); },
    render() {
      mat.uniforms.uFrame.value = (mat.uniforms.uFrame.value + 1) % 4096;
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
    },
    dispose() { target.dispose(); mat.dispose(); quad.geometry.dispose(); },
  };
}
