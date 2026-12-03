// Aerial perspective for post.js (docs/ART_BIBLE.md §6, BRIEF_V3 §7, ARCHITECTURE §11, lighting.js header).
//
// coveControl = { amount }            live switch of the cove air + mist (A/B; 1 = as authored)
// createAtmosphere() → {
//   uniforms                          spread into the composite pass (see ATMOSPHERE_GLSL)
//   update(env, camera, amount)       resolve this frame's state and copy it into the uniforms
//   state                             the resolved { color, sunColor, sunDir, lobePower, density,
//                                     heightFalloff, start, maxOpacity, source: 'env' | 'fallback' }
//   cove                              this frame's cove air { density, height, max, mist, pulse, color, mistColor }
// }
// ATMOSPHERE_GLSL needs VIEW_GLSL + LUMA_GLSL and provides
//   float atmosphere(vec3 viewPos, out vec3 inscatter)   opacity 0..maxOpacity of the air in front of a surface
//   vec3  applyAtmosphere(vec3 col, float haze, vec3 inscatter)
//
// The model (per pixel; the caller excludes the sky):
//   * Optical depth along the view ray, counted only beyond `start` metres so the foreground stays crisp:
//       tau = density · max(0, d − start) · ⟨e^(−heightFalloff·y)⟩
//     where ⟨…⟩ is the exact average of the exponential height profile along the ray segment rather than
//     its value at the end point: the top of a 650 m ridge 4 km away is still seen through 4 km of low air,
//     as in reality, instead of turning crisp (at sea level both forms agree).
//   * A thin sea-level mist layer on top (MIST_RATIO × density at y = 0, scale height MIST_HEIGHT): it
//     dissolves the feet of distant stacks and headlands into the sea air while their tops stay clearer,
//     so successive landforms read as separate planes (Phang Nga, Ha Long Bay, Witcher 3 coasts).
//   * opacity = min(maxOpacity, 1 − e^(−tau)); maxOpacity < 1 keeps the far sea a little darker than the
//     sky so the horizon line never vanishes.
//   * In-scattered colour = mix(color, sunColor, max(dot(view, sunDir), 0)^lobePower) — exactly the sky
//     dome's horizon colour in that direction (lighting / sky contract), so a landform fading toward
//     maxOpacity melts into the sky behind it without a halo: sunward haze warms at golden hour, the air
//     around the moon is silvered in the blue hour.
//   * After the in-scatter mix, saturation drops by SATURATION_LOSS × opacity (ART_BIBLE §6; contrast falls
//     through the mix itself, toward the air colour). Applied after the mix, the loss also tempers the
//     sun's forward-scatter colour on land, so distant headlands grey toward the haze instead of taking
//     the golden-hour lobe at full chroma (aerial perspective must not run backwards).
//
// COVE AIR (v6; BRIEF_V3 §6–7: haze / mist allowed where subtle and natural; ART_BIBLE §6 updated by the lead):
//   * a faint, ground-hugging humid air inside the sheltered cove only. Optical depth = density × (the
//     part of the view ray that lies on the cove side of the arch's exit plane z = COVE_EXIT, beyond
//     `start` = 10 m) × e^(−y_mid / H); opacity capped per phase (max 0.12–0.20; in the dark blue hour up to +0.04 more
//     on surfaces beyond 25 m, so the far walls separate from the near ones). Nothing on surfaces closer
//     than COVE_NEAR (12 m): the boulders, the sketchbook rock and the fire stay crisp. Surfaces beyond
//     the arch keep a quarter of it (the exterior has its own aerial perspective above); never the sky.
//     Colour = what the shaded air scatters toward us: the hemisphere sky light × airK (+ a moonlit share
//     once dark) + a trace of the key — cool blue-grey by day, lilac-warm at golden / dawn, moonlit
//     blue-grey in the blue hour (no colour wash: at most a fifth of the way to a grey close to the fill).
//   * low spray mist where the swell breaks on the arch legs and the exterior reef (MIST): flattened
//     Gaussian volumes integrated along the view ray at their closest approach. It breathes gently with
//     each set (uWave strength) and rises to ≤ 1.5× for a few seconds after a rock burst ('wave:break'
//     beyond the arch), easing in and out — never a flash, never smoke.
// DAWN SEA FOG (v9, BRIEF_V9 §5: dawn misty or lightly fogged; the world waking, still suspended in a dream):
//   * a thin, low fog lying on the water beyond the cove (from FOG.start m out), scale height FOG.height m, so
//     a ray grazing the sea crosses a lot of it and the rock standing in it keeps its upper parts clear. Broken
//     into slow drifting banks (two octaves of value noise at the surface the ray reaches, 60–160 m), capped at
//     FOG.max. Its colour is the hour's open-air mist (env.atmosphere.mistColor), held a little below it so the
//     darker, richer dawn palette stays. Weight: land-mist.js mistPhase().band remapped so it is full at dawn
//     and nothing in golden hour or the blue hour. Nothing on the sky or the far land (the land does its own).
//   Lighting may publish env.atmosphere.cove = { color?, density?, height?, max?, mist? } to override the
//   per-phase table (COVE); it publishes the cove-air table there, and env.atmosphere.mistColor (the per-phase
//   mist colour) sets the hue of the cove air and the spray mist (their values stay the shaded cove's own).
//   GLSL: atmosphere() also resolves the cove air for that pixel (globals gCoveA / gMist);
//   applyAtmosphere() applies it after the distant haze (the cove air lies in front of it).
//
// env read: atmosphere (lighting; linear Colors; sunDir + lobePower optional → env.keyDir and 8; cove, mistColor), keyDir,
// day / sunset / night (lighting weights; night = darkness), phase, time, scene (its HemisphereLight: the cove air's colour), uniforms.uWave,
// keyColor / keyIntensity, and the 'wave:break' event (the mist's swell after a rock burst). While env.atmosphere is missing (lighting absent or older) the ART_BIBLE §6
// table below is blended with the phase weights instead, so the pass also works stand-alone.
import * as THREE from 'three';
import { mistPhase } from '../world/land-mist.js';

const SATURATION_LOSS = 0.6;   // ART_BIBLE §6: saturation × (1 − 0.6 · haze)
const MIST_RATIO = 0.35;       // sea-level mist density relative to `density` at y = 0
const MIST_HEIGHT = 15;        // m — scale height of that mist
const LOBE_POWER = 8;          // default forward-scatter lobe exponent (lighting publishes its own)

// Cove air per phase (see the header): density /m, scale height m, max opacity, mist strength, airK (the
// share of the hemisphere sky light the shaded air scatters). Golden / dawn take the `sunset` weight, `dark` the
// darkness weight (env.night).
const COVE = {
  day: { density: 0.0045, height: 9, max: 0.16, mist: 0.08, airK: 0.16 },
  golden: { density: 0.0050, height: 9, max: 0.20, mist: 0.12, airK: 0.16 },
  dawn: { density: 0.0055, height: 8, max: 0.12, mist: 0.12, airK: 0.12 },
  dark: { density: 0.0050, height: 9, max: 0.20, mist: 0.12, airK: 0.16 },   // the darkness weight (env.night: the blue hour)
};
const COVE_START = 10;        // m: no cove air on the first 10 m of a ray
const COVE_NEAR = 12;         // m: and none at all on surfaces closer than this
const COVE_EXIT = -32;        // z of the arch's exit plane (ART_BIBLE §4: the arch spans z −22…−36)
const DARK_FAR_EXTRA = 0.04; // dark (blue hour): extra max opacity on surfaces beyond 25 m
const FAR_EXTRA = 0.05;      // v9, golden / dawn: the same for the secondary rock forms (the arch's far legs, the back wall)
// spray mist volumes: centre x, y, z, radius (m) — the right leg, the left leg, the exterior reef
const MIST = [[37, 0.6, -33, 9], [-28, 0.6, -30, 8], [60, 0.6, -95, 14]];
// dawn sea fog (header): density /m at full weight, scale height m, start m, max opacity, colour gain
const FOG = { density: 0.0055, height: 4.5, start: 35, max: 0.45, gain: 0.95 };
// Live switch for A/B and debugging (0 = no cove air / mist, 1 = as authored): import it and set .amount.
export const coveControl = { amount: 1 };
const MIST_GLSL = MIST.map((m) => `vec4(${m.map((v) => v.toFixed(1)).join(', ')})`).join(', ');

// ART_BIBLE §6 "Atmospheric perspective" (sRGB hex → linear on load). `sunset` weight → golden (or dawn).
const FALLBACK = {
  day: { color: 0xc9dae6, sunColor: 0xfff1dc, density: 2.4e-4, heightFalloff: 1 / 180, start: 60, maxOpacity: 0.8 },
  golden: { color: 0xa7a5b6, sunColor: 0xffc48a, density: 3.4e-4, heightFalloff: 1 / 140, start: 60, maxOpacity: 0.86 },
  dark: { color: 0x1b2638, sunColor: 0x6e83a6, density: 3.0e-4, heightFalloff: 1 / 150, start: 80, maxOpacity: 0.8 },
  dawn: { color: 0xc9aeb8, sunColor: 0xf6c3b4, density: 3.8e-4, heightFalloff: 1 / 120, start: 60, maxOpacity: 0.88 },
};
const FALLBACK_LINEAR = Object.fromEntries(Object.entries(FALLBACK).map(([k, v]) =>
  [k, { ...v, color: new THREE.Color(v.color), sunColor: new THREE.Color(v.sunColor) }]));

export const ATMOSPHERE_GLSL = /* glsl */ `
uniform vec3 uAtmColor;
uniform vec3 uAtmSunColor;
uniform vec4 uAtmSunDir;   // xyz: toward the sun / moon (haze lobe), w: lobe power
uniform vec4 uAtm;         // density (1/m), heightFalloff (1/m), start (m), maxOpacity
uniform vec4 uAtmShape;    // saturation loss, mist ratio, mist scale height (m), master amount
uniform vec3 uCamPos;
uniform mat4 uCamWorld;
uniform vec4 uCove;        // cove air: density (1/m), scale height (m), start (m), max opacity
uniform vec4 uCoveB;       // exit plane z, near cut (m), extra max beyond 25 m once dark, mist strength
uniform vec3 uCoveColor;   // radiance the shaded cove air scatters toward us
uniform vec3 uMistColor;   // radiance of the spray mist (whiter, brighter)
uniform vec4 uFog;         // dawn sea fog: density (1/m, 0 = off), scale height (m), start (m), max opacity
uniform vec4 uFogB;        // time (s), —
uniform vec3 uFogColor;
float gFog = 0.0;
float atmFogH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float atmFogN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(atmFogH(i), atmFogH(i + vec2(1, 0)), f.x), mix(atmFogH(i + vec2(0, 1)), atmFogH(i + vec2(1, 1)), f.x), f.y); }
const vec4 MIST_V[3] = vec4[3](${MIST_GLSL});
float gCoveA = 0.0;        // this pixel's cove-air opacity and mist: atmosphere() → applyAtmosphere()
float gMist = 0.0;

// The cove's own air along a view ray (world direction dir) to a surface at dist; mist → the spray mist.
float coveAir(float dist, vec3 dir, out float mist) {
  float tExit = dir.z < -1e-3 ? (uCamPos.z - uCoveB.x) / -dir.z : 1e4;
  float seg = min(dist, tExit);
  float inside = max(0.0, seg - uCove.z);
  float yMid = max(0.0, uCamPos.y + dir.y * 0.5 * seg);
  float a = 1.0 - exp(-uCove.x * inside * exp(-yMid / uCove.y));
  float zEnd = uCamPos.z + dir.z * dist;
  a *= mix(0.25, 1.0, smoothstep(uCoveB.x - 8.0, uCoveB.x + 6.0, zEnd));
  float nearCut = smoothstep(uCoveB.y, uCoveB.y + 4.0, dist);
  a = min(a * nearCut, uCove.w + uCoveB.z * smoothstep(25.0, 35.0, dist));
  mist = 0.0;
  if (uCoveB.w > 0.0) {
    for (int i = 0; i < 3; i++) {
      vec3 c = MIST_V[i].xyz;
      float t = clamp(dot(c - uCamPos, dir), 0.0, dist);
      vec3 q = uCamPos + dir * t - c;
      q.y *= 2.2;                                     // flattened: it hangs low over the water
      mist += exp(-dot(q, q) / (MIST_V[i].w * MIST_V[i].w));
    }
    mist = min(1.0, mist) * uCoveB.w * nearCut;
  }
  return a;
}

// average of e^(-k*y) along a straight segment from height a to height b
float heightAverage(float a, float b, float k) {
  float d = (b - a) * k;
  float ea = exp(-k * a);
  return abs(d) < 1e-3 ? ea * (1.0 - 0.5 * d) : (ea - exp(-k * b)) / d;
}

float atmosphere(vec3 viewPos, out vec3 inscatter) {
  float dist = length(viewPos);
  vec3 dir = mat3(uCamWorld) * (viewPos / max(dist, 1e-4));
  float len = max(0.0, dist - uAtm.z);
  float y0 = max(uCamPos.y + dir.y * min(uAtm.z, dist), 0.0);
  float y1 = max(uCamPos.y + dir.y * dist, 0.0);
  float profile = heightAverage(y0, y1, uAtm.y) + uAtmShape.y * heightAverage(y0, y1, 1.0 / uAtmShape.z);
  float haze = min(uAtm.w, 1.0 - exp(-uAtm.x * len * profile)) * uAtmShape.w;
  inscatter = mix(uAtmColor, uAtmSunColor, pow(max(dot(dir, uAtmSunDir.xyz), 0.0), uAtmSunDir.w));
  gCoveA = uCove.x > 0.0 ? coveAir(dist, dir, gMist) * uAtmShape.w : 0.0;
  gFog = 0.0;
  if (uFog.x > 0.0 && dist > uFog.z) {
    // the low sea fog: exact height average along the ray beyond its start, in banks at the surface reached
    float ys = max(uCamPos.y + dir.y * uFog.z, 0.0);
    vec2 q = (uCamPos.xz + dir.xz * dist) + vec2(uFogB.x * 0.6, uFogB.x * 0.25);
    // (fix 1: far out every ray saturated to the cap, one flat pale stripe under the horizon: the banks now
    //  grow with distance, the cap itself follows them so clear water shows between, and the fog thins on
    //  the last kilometres to the sea line)
    float sc = 1.0 + dist / 900.0;
    float bank = 0.62 * atmFogN(q / (160.0 * sc)) + 0.38 * atmFogN(q / (60.0 * sc) + 4.7);
    float bk = smoothstep(0.32, 0.72, bank);
    float k = uFog.x * (0.2 + 1.4 * bk);
    gFog = min(uFog.w * (0.12 + 0.88 * bk), 1.0 - exp(-k * (dist - uFog.z) * heightAverage(ys, y1, 1.0 / uFog.y))) * uAtmShape.w;
    gFog *= smoothstep(uFog.z, uFog.z + 25.0, dist) * (1.0 - 0.45 * smoothstep(1200.0, 6000.0, dist));
  }
  gMist *= uAtmShape.w;
  return haze;
}

vec3 applyAtmosphere(vec3 col, float haze, vec3 inscatter) {
  col = mix(col, inscatter, haze);
  col = mix(vec3(luma(col)), col, 1.0 - uAtmShape.x * haze);
  col = mix(col, uFogColor * vec3(1.05, 0.96, 1.07), gFog);    // the hour's rose / blue in it, not a neutral grey
  // the cove's air and the spray mist lie in front of the distant haze
  col = mix(col, uCoveColor, gCoveA);
  return mix(col, uMistColor, gMist);
}
`;

const isColor = (c) => c && typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number';
const isDir = (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) && v.x * v.x + v.y * v.y + v.z * v.z > 1e-8;
const finite = (x, d) => (Number.isFinite(x) ? x : d);
const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

export function createAtmosphere() {
  const uniforms = {
    uAtmColor: { value: new THREE.Color() },
    uAtmSunColor: { value: new THREE.Color() },
    uAtmSunDir: { value: new THREE.Vector4(0, 1, 0, LOBE_POWER) },
    uAtm: { value: new THREE.Vector4() },
    uAtmShape: { value: new THREE.Vector4(SATURATION_LOSS, MIST_RATIO, MIST_HEIGHT, 1) },
    uCamPos: { value: new THREE.Vector3() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCove: { value: new THREE.Vector4(0, 9, COVE_START, 0) },
    uCoveB: { value: new THREE.Vector4(COVE_EXIT, COVE_NEAR, 0, 0) },
    uCoveColor: { value: new THREE.Color() },
    uMistColor: { value: new THREE.Color() },
    uFog: { value: new THREE.Vector4(0, FOG.height, FOG.start, FOG.max) },
    uFogB: { value: new THREE.Vector4() },
    uFogColor: { value: new THREE.Color() },
  };
  const fogPh = {};
  const cove = { density: 0, height: 9, max: 0, mist: 0, airK: 0, pulse: 1, color: new THREE.Color(), mistColor: new THREE.Color() };
  let hemi = null, hemiSearched = false, offBreak = null, burstAt = -1e9, boundEnv = null;
  const tmpC = new THREE.Color();
  const state = {
    color: new THREE.Color(), sunColor: new THREE.Color(), sunDir: new THREE.Vector3(0, 1, 0), lobePower: LOBE_POWER,
    density: 0, heightFalloff: 0, start: 0, maxOpacity: 0, source: 'fallback',
  };

  // Blend the ART_BIBLE table with the lighting module's phase weights.
  function fallback(env) {
    let wd = finite(env.day, 1), wg = finite(env.sunset, 0), wn = finite(env.night, 0);
    const total = wd + wg + wn || 1;
    wd /= total; wg /= total; wn /= total;
    const golden = env.phase === 'dawn' ? FALLBACK_LINEAR.dawn : FALLBACK_LINEAR.golden;
    state.color.setRGB(0, 0, 0); state.sunColor.setRGB(0, 0, 0);
    state.density = state.heightFalloff = state.start = state.maxOpacity = 0;
    for (const [p, w] of [[FALLBACK_LINEAR.day, wd], [golden, wg], [FALLBACK_LINEAR.dark, wn]]) {
      if (!(w > 0)) continue;
      state.color.r += p.color.r * w; state.color.g += p.color.g * w; state.color.b += p.color.b * w;
      state.sunColor.r += p.sunColor.r * w; state.sunColor.g += p.sunColor.g * w; state.sunColor.b += p.sunColor.b * w;
      state.density += p.density * w; state.heightFalloff += p.heightFalloff * w;
      state.start += p.start * w; state.maxOpacity += p.maxOpacity * w;
    }
    state.lobePower = LOBE_POWER;
    if (isDir(env.keyDir)) state.sunDir.copy(env.keyDir).normalize();
    state.source = 'fallback';
  }

  function resolve(env) {
    const a = env.atmosphere;
    if (!(a && isColor(a.color) && Number.isFinite(a.density))) { fallback(env); return; }
    state.color.copy(a.color);
    state.sunColor.copy(isColor(a.sunColor) ? a.sunColor : a.color);
    state.density = Math.max(0, a.density);
    state.heightFalloff = Math.max(1e-5, finite(a.heightFalloff, 1 / 180));
    state.start = Math.max(0, finite(a.start, 60));
    state.maxOpacity = THREE.MathUtils.clamp(finite(a.maxOpacity, 0.8), 0, 1);
    state.lobePower = THREE.MathUtils.clamp(finite(a.lobePower, LOBE_POWER), 1, 256);
    if (isDir(a.sunDir)) state.sunDir.copy(a.sunDir).normalize();
    else if (isDir(env.keyDir)) state.sunDir.copy(env.keyDir).normalize();
    state.source = 'env';
  }

  // The cove air for this frame: the per-phase table blended with the phase weights (or lighting's
  // env.atmosphere.cove), its colour from the hemisphere light, the mist's swell from the sea.
  function resolveCove(env) {
    let wd = finite(env.day, 1), wg = finite(env.sunset, 0), wn = finite(env.night, 0);
    const total = wd + wg + wn || 1;
    wd /= total; wg /= total; wn /= total;
    const golden = env.phase === 'dawn' ? COVE.dawn : COVE.golden;
    for (const k of ['density', 'height', 'max', 'mist', 'airK']) cove[k] = COVE.day[k] * wd + golden[k] * wg + COVE.dark[k] * wn;
    const o = env.atmosphere && env.atmosphere.cove;
    if (o) for (const k of ['density', 'height', 'max', 'mist']) if (Number.isFinite(o[k])) cove[k] = o[k];
    // colour: the hemisphere sky light the shaded air scatters (+ a moonlit share once dark) + a trace of the key
    if (!hemiSearched && env.scene) { hemi = env.scene.getObjectByProperty('isHemisphereLight', true) || null; hemiSearched = true; }
    if (o && isColor(o.color)) cove.color.copy(o.color);
    else if (hemi) cove.color.copy(hemi.color).multiplyScalar(hemi.intensity * (cove.airK + 0.2 * wn));
    else cove.color.copy(state.color).multiplyScalar(0.25);
    const kc = isColor(env.keyColor) ? env.keyColor : null, ki = finite(env.keyIntensity, 0);
    if (kc && !(o && isColor(o.color))) cove.color.add(tmpC.copy(kc).multiplyScalar(ki * 0.012));
    if (hemi) cove.mistColor.copy(hemi.color).multiplyScalar(hemi.intensity * 0.35);
    else cove.mistColor.copy(cove.color).multiplyScalar(1.6);
    if (kc) cove.mistColor.add(tmpC.copy(kc).multiplyScalar(ki * 0.06));
    // the sky owner's per-phase mist colour (env.atmosphere.mistColor: one colour for every mist in the frame)
    // sets the HUE of the cove air and the spray mist; their values stay the shaded cove's own (the open-air
    // mist is several times brighter — taken whole it would read as a fog wash under the arch)
    const mc = env.atmosphere && isColor(env.atmosphere.mistColor) ? env.atmosphere.mistColor : null;
    if (mc && !(o && isColor(o.color))) {
      const lm = luminance(mc);
      if (lm > 1e-5) {
        cove.color.lerp(tmpC.copy(mc).multiplyScalar(luminance(cove.color) / lm), 0.6);
        cove.mistColor.lerp(tmpC.copy(mc).multiplyScalar(luminance(cove.mistColor) / lm), 0.6);
      }
    }
    // the mist breathes with each set (stronger cycles a little thicker) and swells for a few seconds after
    // a rock burst beyond the arch: an eased rise over 1 s and a 4 s fall — never a flash
    if (boundEnv !== env && typeof env.on === 'function') {
      if (offBreak) offBreak();
      boundEnv = env;
      const off = env.on('wave:break', (e) => { if (e && e.position && e.position[2] < -15) burstAt = finite(env.time, 0); });
      offBreak = typeof off === 'function' ? off : null;
    }
    const w = env.uniforms && env.uniforms.uWave ? env.uniforms.uWave.value : null;
    const set = w ? THREE.MathUtils.clamp((w.z - 0.4) / 0.6, 0, 1) : 0;
    const age = finite(env.time, 0) - burstAt;
    const swell = age < 0 ? 0 : age < 1 ? THREE.MathUtils.smoothstep(age, 0, 1) : 1 - THREE.MathUtils.smoothstep(age, 1, 5);
    cove.pulse = (0.9 + 0.2 * set) * (1 + 0.5 * swell);
  }

  function update(env, camera, amount = 1) {
    resolve(env);
    resolveCove(env);
    const u = uniforms;
    u.uAtmColor.value.copy(state.color);
    u.uAtmSunColor.value.copy(state.sunColor);
    u.uAtmSunDir.value.set(state.sunDir.x, state.sunDir.y, state.sunDir.z, state.lobePower);
    u.uAtm.value.set(state.density, state.heightFalloff, state.start, state.maxOpacity);
    u.uAtmShape.value.w = THREE.MathUtils.clamp(amount, 0, 2);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    const k = THREE.MathUtils.clamp(finite(coveControl.amount, 1), 0, 2);
    u.uCove.value.set(cove.density * k, Math.max(1, cove.height), COVE_START, cove.max * k);
    const nt = THREE.MathUtils.clamp(finite(env.night, 0), 0, 1);
    u.uCoveB.value.set(COVE_EXIT, COVE_NEAR, (DARK_FAR_EXTRA * nt + FAR_EXTRA * (1 - nt)) * k, cove.mist * cove.pulse * k);
    u.uCoveColor.value.copy(cove.color);
    u.uMistColor.value.copy(cove.mistColor);
    // dawn sea fog: full at dawn (mistPhase band 1.0), none in golden hour (0.14) or the blue hour (0.32)
    mistPhase(finite(env.clock, 0.54), fogPh);
    const fw = THREE.MathUtils.smoothstep(fogPh.band, 0.4, 0.95) * k;
    u.uFog.value.set(FOG.density * fw, FOG.height, FOG.start, FOG.max);
    u.uFogB.value.x = finite(env.time, 0) % 4096;
    const mc = env.atmosphere && isColor(env.atmosphere.mistColor) ? env.atmosphere.mistColor : state.color;
    u.uFogColor.value.copy(mc).multiplyScalar(FOG.gain);
  }

  return { uniforms, update, state, cove };
}
