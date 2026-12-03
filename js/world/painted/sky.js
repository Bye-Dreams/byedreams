// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the sky (js/world/painted/sky.js, v11b, cove builder).
//  A full-screen pass behind everything: the blue-hour dome from common.js skyBase (indigo zenith, a lavender
//  band, the rose afterglow low on the right), a few faint stars high up, and a thin crescent moon top
//  right with a small soft glow (no halo). The clouds are separate layers (clouds.js) drawn over it.
//    createSky(THREE) → { mesh, update(t), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { rayDir, MOON } from './layout.js';

const VERT = /* glsl */`
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }
`;

const FRAG = /* glsl */`
precision highp float;
uniform mat4 uInvProj, uCamWorld;
uniform vec3 uMoonDir;
uniform float uTime;
varying vec2 vNdc;
${COMMON_GLSL}
void main() {
  vec4 v = uInvProj * vec4(vNdc, 1.0, 1.0);
  vec3 d = normalize((uCamWorld * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
  vec3 col = skyBase(d);
  // wisps: thin brushed streaks rising to the right (36's upper sky), patchy, drifting very slowly; their
  // undersides on the right warmed by the afterglow
  {
    float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
    float ca = cos(0.38), sa = sin(0.38);
    vec2 st = vec2(az * ca + el * sa, -az * sa + el * ca);
    st.x -= uTime * 0.00035;
    // broad wind-brushed masses (36's upper right), combed into long strokes along the wind, soft-edged
    vec2 wq = vec2(fbm3(st * vec2(1.6, 4.0) + 3.1), fbm3(st * vec2(1.6, 4.0) + 7.7));
    float mass = fbm(st * vec2(2.0, 4.5) + wq * vec2(1.1, 0.9) + vec2(0.4, 2.0));
    float strokes = fbm(vec2(st.x * 3.0, st.y * 34.0) + wq * vec2(0.6, 3.0));
    float region = 0.6 + 0.32 * sstep(-0.05, 0.45, az);                 // heavier on the right, a few on the left
    float band = sstep(0.17, 0.27, el) * (1.0 - sstep(0.55, 0.78, el));   // high only: never streaks between the low clouds
    float m = sstep(0.46, 0.76, mass * region + 0.08 * (strokes - 0.5)) * (0.78 + 0.22 * sstep(0.35, 0.7, strokes)) * band;
    // lit from below-right (the sunken sun): the lower, right edges warm, the masses lavender-grey
    float warm = sstep(-0.1, 0.5, az) * (1.0 - sstep(0.12, 0.42, el));
    vec3 wc = vec3(0.115, 0.13, 0.26) * (0.85 + 0.35 * strokes) + vec3(0.09, 0.045, 0.05) * warm;
    col = mix(col, wc, m * 0.6);
    // and over the whole sky, the faint diagonal brush of the painting's wind
    float brush = fbm3(vec2(st.x * 2.2, st.y * 60.0) + wq * vec2(0.3, 4.0));
    col *= 1.0 + 0.07 * (brush - 0.5) * band;
  }
  // the low bank on the right: soft blue-grey stratocumulus along the horizon behind the big cumulus, its
  // crests warmed by the sun below the horizon, thin rose streaks at the far right (36)
  {
    float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
    vec2 q = vec2(az * 4.0 - uTime * 0.0006, el * 22.0);
    float body = fbm(q + vec2(fbm3(q * 0.7 + 2.0) * 1.2, 0.0));
    float top = 0.02 + 0.09 * sstep(0.25, 0.75, fbm3(vec2(az * 9.0 + 1.3, 0.5))) + 0.02 * vnoise(vec2(az * 40.0, 1.0));   // ragged, heaped upper edge
    float inBank = sstep(top, top - 0.05, el) * sstep(0.004, 0.02, el) * sstep(0.2, 0.55, az);
    float m = inBank * sstep(0.3, 0.62, body) * (0.55 + 0.45 * vnoise(vec2(az * 18.0, el * 60.0)));
    float crest = sstep(top - 0.025, top - 0.004, el) * sstep(0.1, 0.55, az);
    vec3 bc = mix(vec3(0.11, 0.125, 0.24), vec3(0.30, 0.21, 0.26), crest * 0.3 * sstep(0.45, 0.7, body));
    col = mix(col, bc, m * 0.75);
    float streak = sstep(0.55, 0.8, fbm(vec2(az * 3.0, el * 120.0) + 4.0)) * sstep(0.03, 0.05, el) * sstep(0.1, 0.07, el) * sstep(0.3, 0.6, az);
    col = mix(col, vec3(0.34, 0.19, 0.22), streak * 0.6);
  }
  // faint stars, high only (blue hour: a few, barely there)
  vec2 sp = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0))) * 380.0;
  vec2 cell = floor(sp); vec2 f = fract(sp) - 0.5;
  float h = hash12(cell);
  if (h > 0.9965) {
    vec2 o = vec2(hash12(cell + 7.1), hash12(cell + 3.3)) - 0.5;
    float r = length(f - o * 0.6);
    float tw = 0.75 + 0.25 * sin(uTime * (1.3 + h * 2.0) + h * 40.0);
    col += vec3(0.75, 0.78, 0.95) * exp(-r * r * 22.0) * (h - 0.9965) / 0.0035 * 0.10 * tw * sstep(0.18, 0.5, d.y);
  }
  // the crescent: a lit disc minus an offset disc, soft edged; a tiny glow around it
  vec3 md = normalize(uMoonDir);
  float ang = acos(clamp(dot(d, md), -1.0, 1.0));
  float R = 0.0072;
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) - md * md.y);
  vec3 rt = normalize(cross(md, up));
  vec2 q = vec2(dot(d - md, rt), dot(d - md, up));
  float disc = sstep(R, R * 0.86, length(q));
  float shadow = sstep(R * 0.98, R * 0.8, length(q - vec2(-0.0042, 0.0026)));
  float lit = disc * (1.0 - shadow);
  col += vec3(1.0, 0.94, 0.86) * lit * 1.7;
  col += vec3(0.30, 0.30, 0.42) * exp(-ang * ang / (0.035 * 0.035)) * 0.08;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky(THREE) {
  const r = rayDir(MOON.x, MOON.y);
  const uniforms = {
    uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uMoonDir: { value: new THREE.Vector3(r[0], r[1], r[2]) }, uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, depthWrite: false, depthTest: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;          // drawn after the opaque land, rocks and foliage: early-z skips every covered pixel
  mesh.onBeforeRender = (renderer, scene, camera) => {
    uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(camera.matrixWorld);
  };
  return {
    mesh, uniforms,
    update(t) { uniforms.uTime.value = t; },
    dispose() { mesh.geometry.dispose(); mat.dispose(); },
  };
}
