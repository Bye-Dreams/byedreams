// Shared plumbing for the post-processing passes (see post.js for the pipeline):
//   drawPass(renderer, material, target)  — draws one fullscreen triangle into `target` (null = canvas)
//   compilePass(renderer, material, target) — the same draw's program, compiled without blocking (Promise)
//   passMaterial(name, fragmentShader, uniforms, defines) — ShaderMaterial wired to the fullscreen vertex shader
//   createTarget(width, height, options)  — colour render target (HalfFloat RGBA HDR by default)
//   createViewUniforms(depthTexture) / updateViewUniforms(view, camera, renderer) — the uniforms VIEW_GLSL needs
//   VIEW_GLSL    depth buffer → view-space position (tDepth, uProjInv, uLogDepth, uSkyDepth); isSky(depth)
//   FINITE_GLSL  finiteColor(c): NaN / Inf → black, clamped to the half-float range
//   LUMA_GLSL    luma(c) with Rec.709 weights (linear light)
// Pass materials never tone map (toneMapped: false); the composite pass does it explicitly.
import * as THREE from 'three';

const triangle = new THREE.BufferGeometry();
triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(triangle);
quad.frustumCulled = false;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export function passMaterial(name, fragmentShader, uniforms, defines = {}) {
  return new THREE.ShaderMaterial({
    name, vertexShader: VERTEX, fragmentShader, uniforms, defines,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
}

export function drawPass(renderer, material, target) {
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(quad, quadCamera);
}

// Program variants depend on the bound target (colour space, tone mapping), so the pass is compiled with
// `target` bound, exactly as drawPass will draw it. KHR_parallel_shader_compile lets the driver build it while
// the page keeps running; without the extension compileAsync still resolves (after a synchronous build).
export function compilePass(renderer, material, target) {
  quad.material = material;
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  try {
    return renderer.compileAsync ? renderer.compileAsync(quad, quadCamera) : Promise.resolve(renderer.compile(quad, quadCamera));
  } finally {
    renderer.setRenderTarget(previous);
  }
}

export function createTarget(width, height, { type = THREE.HalfFloatType, format = THREE.RGBAFormat, filter = THREE.LinearFilter, samples = 0, depthTexture = null } = {}) {
  return new THREE.WebGLRenderTarget(width, height, {
    type, format, minFilter: filter, magFilter: filter, generateMipmaps: false,
    depthBuffer: !!depthTexture, stencilBuffer: false, depthTexture, samples,
  });
}

// Reconstructs view-space positions from the main pass's depth texture. Handles three's standard and
// logarithmic depth buffers (uLogDepth = (1, log2(far + 1)) when renderer.capabilities.logarithmicDepthBuffer).
// The sky dome never writes depth (sky.js draws it on the far plane with depthWrite off), so the sky
// keeps the cleared depth 1.0 (or ~0.999995 if a sky shader ever writes its far-plane depth).
// uSkyDepth = the depth-buffer value of a point SKY_DISTANCE away (set by updateViewUniforms), so the
// threshold follows camera.near / far and sits well beyond the farthest landform (~4.6 km).
export const VIEW_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform vec2 uLogDepth;
uniform float uSkyDepth;
bool isSky(float depth) { return depth >= uSkyDepth; }
vec3 viewPosition(vec2 uv, float depth) {
  if (uLogDepth.x > 0.5) {
    vec4 r = uProjInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = r.xyz / r.w;
    return dir * ((exp2(depth * uLogDepth.y) - 1.0) / max(-dir.z, 1e-6));
  }
  vec4 v = uProjInv * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
`;

// A single NaN / Inf pixel from any material would smear into a disc through the bloom pyramid or stick
// in the TAA history, so colours entering the post chain are sanitised. The exponent bit test cannot be
// folded away by fast-math compilers the way isnan() can.
export const FINITE_GLSL = /* glsl */ `
bool isFinite(vec3 c) {
  return all(notEqual(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u)));
}
vec3 finiteColor(vec3 c) {
  return isFinite(c) ? clamp(c, 0.0, 6.0e4) : vec3(0.0);
}
`;

export const LUMA_GLSL = /* glsl */ `
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

// Uniform block shared by every pass that reconstructs positions from depth (one object, many materials).
export function createViewUniforms(depthTexture) {
  return {
    tDepth: { value: depthTexture },
    uProjInv: { value: new THREE.Matrix4() },
    uLogDepth: { value: new THREE.Vector2(0, 1) },
    uSkyDepth: { value: 1 },
  };
}

const SKY_DISTANCE = 12000; // metres: anything farther than this counts as sky

// Copies the camera state that rendered the depth buffer (call right after the scene render, while a
// TAA jitter is still applied, so the reconstruction matches the pixels exactly).
export function updateViewUniforms(view, camera, renderer) {
  view.uProjInv.value.copy(camera.projectionMatrixInverse);
  const logDepth = !!renderer.capabilities.logarithmicDepthBuffer;
  const near = camera.near, far = camera.far;
  view.uLogDepth.value.set(logDepth ? 1 : 0, Math.log2(far + 1));
  const d = Math.min(SKY_DISTANCE, far * 0.999);
  view.uSkyDepth.value = Math.min(0.9999995, logDepth
    ? Math.log2(d + 1) / Math.log2(far + 1)
    : (far / (far - near)) * (1 - near / d)); // window depth of a point d away
}
