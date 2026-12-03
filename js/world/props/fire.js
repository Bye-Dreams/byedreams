// The campfire's fire: flames, embers and smoke. Everything is animated on the GPU from uTime (no
// per-frame buffer uploads); three draw calls, each skipped (visible = false) when its level is 0.
//
//   createFire(env, { root, fireAt, emberCount }) → { uniforms, flames, embers, smoke, setLevels(o), dispose() }
//     setLevels({ flame, ember, smoke, flicker, smokeLit, fireLit, hover })
//
//   flames  6 crossed, camera-facing (around Y) quads of a noise-driven flame: a soft layered body —
//           a wide dim back flame, three main tongues and two small licks — 0.3–0.5 m tall at full level,
//           leaning downwind with the shared wind field (WIND chunk; 45 % strength inside the cove).
//           Additive, linear HDR. Layer DEFAULT, so the water reflection carries them too.
//   embers  ≤ 12 tiny sparks (Points) rising 0.6–1.4 m, drifting downwind, cooling from yellow to red.
//   smoke   a soft, broken wisp over the ash bed (ART_BIBLE §8: thin, leaning downwind, gone within
//           2–3 m; never a line or a beam of light): two camera-facing ribbons (32 segments each) with a
//           Gaussian cross-section (≈ 4–6 px wide at the base at 1600 × 900, widening as it rises),
//           invisible at the ash and fading in over its first 0.35 m, gone by ~1.4 m. The path drifts
//           downwind with the shared wind field AS IT WAS when each parcel left the ash (a gust shows
//           as a bend climbing the column) and sways at two scales (λ ≈ 0.5 and 1.4 m) that travel up
//           at the rise speed, so no stretch of it is straight; tufts advected up the column break it
//           from the base. Lit by the sky (smokeLit) plus a little forward-scattered sun, CAPPED and
//           with halved opacity when backlit by a low sun; warm from the fire near its base at night
//           (fireLit, falling off with height). Premultiplied alpha.
//   embers + smoke live on LAYERS.NO_REFLECT (not worth a place in the reflection).
// The shaders include tonemapping/colorspace chunks so they match built-in materials both when post
// renders into its linear HDR target (the chunks are no-ops there) and when main renders to screen.
import * as THREE from 'three';
import { NOISE, WIND } from '../../lib/glsl.js';
import { LAYERS } from '../../env.js';
import { mulberry32 } from '../../lib/util.js';

const COVE_WIND = 0.45;     // wind inside the cove relative to outside (ART_BIBLE §8)

// ------------------------------------------------------------------------------------------ flames
const FLAME_VERT = /* glsl */`
attribute vec3 aRoot;
attribute vec4 aData;   // x width, y height, z seed, w gain
uniform float uTime;
uniform vec4 uWind;
uniform float uFlame;
uniform float uFlick;
varying vec2 vUv;
varying float vSeed;
varying float vGain;
${WIND}
void main() {
  vUv = position.xy;                       // x ∈ [-0.5, 0.5], y ∈ [0, 1]
  vSeed = aData.z;
  vec3 toCam = cameraPosition - aRoot;
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5, 0.0, 0.0));
  float lvl = smoothstep(0.0, 1.0, uFlame);
  float h = aData.y * mix(0.35, 1.0, lvl) * (0.9 + 0.12 * uFlick);
  float w = aData.x * mix(0.6, 1.0, lvl);
  float y = position.y;
  vec3 lean = vec3(uWind.x, 0.0, uWind.y) * (${COVE_WIND.toFixed(2)} * 0.42 * windStrength(aRoot.xz))
            + right * (sin(uTime * 1.7 + aData.z * 11.0) * 0.05 + sin(uTime * 3.9 + aData.z * 5.0) * 0.025);
  vec3 wp = aRoot + right * position.x * w + vec3(0.0, y * h, 0.0) + lean * (y * y) * h;
  vGain = aData.w * lvl;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FLAME_FRAG = /* glsl */`
uniform float uTime;
uniform float uFlick;
varying vec2 vUv;
varying float vSeed;
varying float vGain;
${NOISE}
// temperature 0..1 → linear HDR radiance (deep red → orange → yellow-white core); kept modest so
// bloom stays a halo, not a flare
vec3 fireRamp(float t) {
  vec3 c = mix(vec3(0.22, 0.02, 0.003), vec3(1.25, 0.3, 0.04), smoothstep(0.0, 0.4, t));
  c = mix(c, vec3(2.3, 1.0, 0.24), smoothstep(0.35, 0.75, t));
  return mix(c, vec3(3.0, 2.1, 1.0), smoothstep(0.78, 1.0, t));
}
void main() {
  if (vGain < 0.002) discard;
  vec2 p = vUv;
  float t = uTime + vSeed * 17.0;
  float n1 = fbm(vec2(p.x * 2.4 + vSeed * 7.0, p.y * 2.0 - t * 1.5));
  float n2 = fbm(vec2(p.x * 5.5 - vSeed * 3.0, p.y * 4.4 - t * 3.0));
  float x = p.x - (n1 - 0.5) * 0.6 * p.y;                         // licking sideways, more at the tip
  float prof = 0.34 * smoothstep(-0.02, 0.2, p.y) * pow(max(1.0 - p.y, 0.0), 0.6);
  float d = abs(x) / max(prof, 1e-3);
  float body = 1.0 - smoothstep(0.35, 1.0, d + (n2 - 0.5) * 1.0 * p.y);
  body *= 1.0 - smoothstep(0.38, 0.95, p.y + (n2 - 0.5) * 0.6);   // ragged top, detached licks
  body = clamp(body, 0.0, 1.0);
  float core = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.02, 0.55, p.y));
  float temp = clamp(body * 0.55 + core * 0.65, 0.0, 1.0);
  vec3 col = fireRamp(temp) * body;
  col += vec3(0.03, 0.06, 0.3) * (1.0 - smoothstep(0.0, 0.1, p.y)) * (1.0 - smoothstep(0.1, 0.6, d)) * 0.5; // blue root
  col *= smoothstep(0.0, 0.05, p.y) * vGain * (0.92 + 0.16 * uFlick) * 0.75;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function buildFlames(uniforms, root) {
  // [dx, dz, width, height, gain] around the root: back flame, three tongues, two licks
  const F = [
    [0.0, -0.02, 0.5, 0.52, 0.45], [0.02, 0.01, 0.32, 0.46, 0.9], [-0.09, 0.04, 0.24, 0.34, 0.8],
    [0.1, -0.03, 0.22, 0.3, 0.75], [-0.16, -0.06, 0.12, 0.16, 0.7], [0.17, 0.07, 0.1, 0.14, 0.65],
  ];
  const rand = mulberry32(81);
  const n = F.length;
  const P = new Float32Array(n * 12), R = new Float32Array(n * 12), D = new Float32Array(n * 16), I = new Uint16Array(n * 6);
  F.forEach(([dx, dz, w, h, gain], k) => {
    const seed = rand();
    [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]].forEach(([x, y], j) => {
      const i = k * 4 + j;
      P.set([x, y, 0], i * 3);
      R.set([root.x + dx, root.y, root.z + dz], i * 3);
      D.set([w, h, seed, gain], i * 4);
    });
    I.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aRoot', new THREE.BufferAttribute(R, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(D, 4));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'props:flames';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

// ------------------------------------------------------------------------------------------ embers
const EMBER_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uTime;
uniform vec4 uWind;
uniform float uFlame;
uniform float uPx;
uniform vec3 uRoot;
varying float vA;
varying float vHeat;
${WIND}
void main() {
  float life = 1.3 + 1.1 * aSeed.x;
  float age = fract(uTime / life + aSeed.y);
  vec3 p = uRoot + vec3(aSeed.z - 0.5, 0.0, aSeed.w - 0.5) * 0.22;
  p.y += 0.12 + (0.6 + 0.8 * aSeed.x) * age * (1.0 + 0.3 * age);
  float ph = aSeed.y * 40.0;
  p.x += (sin(uTime * 2.1 + ph) + 0.5 * sin(uTime * 4.3 + ph * 1.3)) * 0.07 * age;
  p.z += (cos(uTime * 1.7 + ph * 0.7) + 0.5 * sin(uTime * 3.7 + ph * 1.9)) * 0.07 * age;
  p.xz += uWind.xy * windStrength(uRoot.xz) * ${COVE_WIND.toFixed(2)} * 0.9 * age * age;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float px = (0.011 + 0.008 * aSeed.z) * uPx / max(-mv.z, 0.1);
  gl_PointSize = max(px, 1.2);
  // fewer embers as the fire dies: each one has its own threshold
  float on = step(aSeed.w * 0.9, uFlame);
  vA = on * smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(0.4, 1.0, age)) * clamp(px / 1.2, 0.25, 1.0);
  vA *= 0.55 + 0.45 * sin(uTime * (8.0 + aSeed.z * 9.0) + ph);
  vHeat = 1.0 - age;
  gl_Position = projectionMatrix * mv;
}`;

const EMBER_FRAG = /* glsl */`
varying float vA;
varying float vHeat;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  vec3 col = mix(vec3(0.9, 0.12, 0.015), vec3(3.0, 1.2, 0.3), vHeat * vHeat) * (1.0 - smoothstep(0.2, 1.0, r)) * vA;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function buildEmbers(uniforms, count) {
  const rand = mulberry32(93);
  const A = new Float32Array(count * 4), P = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) A.set([rand(), (i + rand() * 0.5) / count, rand(), rand()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(A, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.name = 'props:embers';
  pts.frustumCulled = false;
  pts.layers.set(LAYERS.NO_REFLECT);
  pts.renderOrder = 3;
  return pts;
}

// ------------------------------------------------------------------------------------------ smoke
// A smoulder's smoke seen from 11.5 m (≈ 92 px per metre at 1600 × 900): it must never read as a line
// of light. So it is a soft WISP, not a thread: Gaussian across (≈ 4–6 px wide at the base, widening as
// it rises), invisible at the ash and fading in over its first 0.35 m, sinuous from the start (no
// straight run longer than ~0.4 m ≈ 35 px), broken into drifting tufts, and gone by ~1.4 m.
// position.x ∈ [-0.5, 0.5] across the ribbon, position.y = s ∈ [0, 1] up the path; aSeed per ribbon.
const SMOKE_H = 1.45;        // path length (m); the visible wisp ends before it
const SMOKE_RISE = 0.32;     // m/s: how fast the smoke (and every kink in it) travels up
const SMOKE_VERT = /* glsl */`
attribute float aSeed;
uniform float uTime;
uniform vec4 uWind;
uniform vec3 uRoot;
varying vec2 vUv;
varying float vH;
varying float vSeed;
varying float vMu;
uniform vec3 uKeyDir;
${WIND}
// The shared wind field (WIND chunk) at an earlier time: a parcel at height h left the ash h / RISE
// seconds ago and has drifted with the wind it met since, so a gust front shows as a bend that climbs
// the column instead of the whole column swinging at once. (Same formula as windGust, time-shifted.)
float windThen(vec2 xz, float t) {
  float tt = t - dot(xz, uWind.xy) / uWind.w + 0.6 * sin(dot(xz, vec2(-uWind.y, uWind.x)) * 0.045 + 1.3);
  float g = 0.55 * sin(0.21 * tt) + 0.30 * sin(0.53 * tt + 1.7) + 0.15 * sin(1.37 * tt + 0.4);
  return ${COVE_WIND.toFixed(2)} * (uWind.z + (1.0 - uWind.z) * smoothstep(0.05, 0.85, 0.5 + 0.5 * g));
}
// the wisp's centre at path parameter s
vec3 smokePath(float s) {
  float h = s * ${SMOKE_H.toFixed(2)};
  float age = h / ${SMOKE_RISE.toFixed(2)};
  float wind = windThen(uRoot.xz, uTime - 0.6 * age);
  vec3 w = vec3(uWind.x, 0.0, uWind.y);
  vec3 side = vec3(-uWind.y, 0.0, uWind.x);
  // downwind drift grows with age (slower at first: the plume's own buoyancy carries it up)
  float drift = wind * 0.55 * age * smoothstep(0.0, 1.2, age) * 0.6;
  // meanders that travel up with the smoke: a short sway (λ ≈ 0.5 m) starting right above the ash,
  // a slower curl (λ ≈ 1.4 m) higher up; amplitudes grow as the plume turns turbulent
  float k1 = h * 12.5 - uTime * ${(12.5 * SMOKE_RISE).toFixed(2)} + aSeed * 13.0;
  float k2 = h * 4.5 - uTime * ${(4.5 * SMOKE_RISE).toFixed(2)} + aSeed * 5.0;
  float a1 = 0.055 * smoothstep(0.0, 0.25, h) * (1.0 + 0.4 * sin(k2 * 0.37 + 2.0));   // ≈ 5 px at 1600 × 900
  float a2 = 0.13 * smoothstep(0.15, 0.9, h);
  vec3 c = uRoot + vec3(0.0, 0.04 + h * (1.0 - 0.25 * wind), 0.0) + w * drift;
  c += side * (a1 * (sin(k1) + 0.4 * sin(k1 * 1.9 + 1.3)) + a2 * sin(k2));
  c += w * (a1 * 0.7 * cos(k1 * 1.1 + 0.7) + a2 * 0.6 * cos(k2 * 0.8 + 1.0));
  return c;
}
void main() {
  float s = position.y;
  vec3 c = smokePath(s);
  vec3 tang = smokePath(min(s + 0.015, 1.0)) - smokePath(max(s - 0.015, 0.0));
  vec3 toCam = cameraPosition - c;
  vec3 across = cross(tang, toCam);
  across = length(across) > 1e-6 ? normalize(across) : vec3(1.0, 0.0, 0.0);
  // ribbon width (the Gaussian's ±3σ): 0.14 m at the base → ~0.7 m where it dissolves
  float width = mix(0.14, 0.7, smoothstep(0.0, 1.0, s)) * (0.85 + 0.3 * aSeed);
  vec3 wp = c + across * position.x * width;
  vUv = vec2(position.x * 2.0, s);
  vH = s * ${SMOKE_H.toFixed(2)};
  vSeed = aSeed;
  vMu = dot(normalize(wp - cameraPosition), normalize(uKeyDir));   // > 0: looking toward the sun
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const SMOKE_FRAG = /* glsl */`
uniform float uTime;
uniform float uSmoke;
uniform vec3 uSmokeLit;
uniform vec3 uFireLit;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
varying vec2 vUv;
varying float vH;
varying float vSeed;
varying float vMu;
${NOISE}
void main() {
  float x = vUv.x, h = vH;
  // tufts advected up the column at the rise speed, stretched along it, domain-warped so their edges
  // curl; the warp also shifts the core sideways, so the wisp's spine is never a straight line
  float up = h * 3.2 - uTime * ${(3.2 * SMOKE_RISE).toFixed(2)} + vSeed * 9.0;
  float warp = vnoise(vec2(x * 1.3 + vSeed * 7.0, up * 0.8));
  float n = fbm(vec2(x * (1.0 + 1.2 * h) + (warp - 0.5) * 1.6, up));
  float xc = x - (warp - 0.5) * 0.45;
  // Gaussian cross-section, σ = 1/3 of the half-width (the ribbon's edges carry nothing)
  float core = exp(-4.5 * xc * xc);
  // broken from the base: tufts with gaps, more open as it rises; slow breathing pulses
  float tuft = mix(0.35 + 0.65 * smoothstep(0.25, 0.6, n), smoothstep(0.38, 0.72, n), smoothstep(0.1, 0.8, h));
  float pulse = 0.5 + 0.5 * smoothstep(0.2, 0.8, vnoise(vec2(h * 1.4 - uTime * 0.45, vSeed * 3.0)));
  float dens = core * tuft * pulse;
  // fades in over the first ~0.35 m above the ash, out quickly from ~0.85 m (raggedly), gone by ~1.4 m
  dens *= smoothstep(0.03, 0.35, h) * (1.0 - smoothstep(0.85, 1.4, h + 0.35 * (n - 0.5)));
  float a = dens * uSmoke * 1.2;
  // backlit (looking toward a low sun) a thin wisp would turn into a bright line: there the
  // forward scattering is capped and the opacity halved
  float back = smoothstep(0.35, 0.7, vMu);
  a *= 1.0 - 0.5 * back;
  if (a < 0.002) discard;
  float sunUp = smoothstep(-0.02, 0.08, uKeyDir.y);
  vec3 sun = uKeyColor * uKeyIntensity * sunUp * (0.03 + 0.05 * max(vMu, 0.0)) * (1.0 - 0.6 * back);
  // the fire lights the smoke from below, falling off with height
  vec3 col = uSmokeLit + uFireLit * exp(-h * 2.2) + sun;
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function buildSmoke(uniforms, ribbons = 2, segs = 32) {
  const rand = mulberry32(57);
  const vpr = (segs + 1) * 2;
  const P = new Float32Array(ribbons * vpr * 3), A = new Float32Array(ribbons * vpr), I = new Uint16Array(ribbons * segs * 6);
  for (let k = 0; k < ribbons; k++) {
    const seed = rand();
    for (let i = 0; i <= segs; i++) {
      for (let j = 0; j < 2; j++) {
        const v = k * vpr + i * 2 + j;
        P.set([j ? 0.5 : -0.5, i / segs, 0], v * 3);
        A[v] = seed;
      }
      if (i < segs) {
        const a = k * vpr + i * 2;
        I.set([a, a + 1, a + 3, a, a + 3, a + 2], (k * segs + i) * 6);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(A, 1));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'props:smoke';
  mesh.frustumCulled = false;
  mesh.layers.set(LAYERS.NO_REFLECT);
  mesh.renderOrder = 4;
  return mesh;
}

// ------------------------------------------------------------------------------------------ assembly
export function createFire(env, { root, fireAt, emberCount = 12 }) {
  const uniforms = {
    uTime: env.uniforms.uTime,
    uWind: env.uniforms.uWind || { value: new THREE.Vector4(0.215, 0.977, 0.32, 9) },
    uFlame: { value: 0 },
    uFlick: { value: 1 },
    uSmoke: { value: 0 },
    uSmokeLit: { value: new THREE.Color(0.4, 0.42, 0.45) },
    uFireLit: { value: new THREE.Color(0.3, 0.2, 0.14) },
    uPx: { value: 600 },
    uRoot: { value: fireAt.clone() },
    uKeyDir: env.uniforms.uKeyDir,
    uKeyColor: env.uniforms.uKeyColor,
    uKeyIntensity: env.uniforms.uKeyIntensity,
  };
  const flames = buildFlames(uniforms, fireAt);
  const embers = buildEmbers(uniforms, Math.max(1, Math.min(12, emberCount)));
  const smoke = buildSmoke(uniforms);
  root.add(flames, embers, smoke);
  return {
    uniforms, flames, embers, smoke,
    setLevels({ flame, smoke: s, flicker, smokeLit, fireLit }) {
      uniforms.uFlame.value = flame;
      uniforms.uFlick.value = flicker;
      uniforms.uSmoke.value = s;
      if (smokeLit) uniforms.uSmokeLit.value.copy(smokeLit);
      if (fireLit) uniforms.uFireLit.value.copy(fireLit);
      flames.visible = flame > 0.004;
      embers.visible = flame > 0.05;
      smoke.visible = s > 0.004;
    },
    setEmberCount(n) { embers.geometry.setDrawRange(0, Math.max(1, Math.min(12, n))); },
    dispose() {
      for (const o of [flames, embers, smoke]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
    },
  };
}
