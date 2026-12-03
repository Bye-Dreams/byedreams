// Vegetation materials: wind motion from the shared WIND field, leaf translucency, alpha-coverage
// preservation in the distance, and matching shadow-depth materials.
//
//   foliage(material, { env, translucency, backlit, sheen, alphaBoost, dry, gloss }) → { material, depth }
//     Patches any MeshStandardMaterial (our own, or a scanned GLB plant's) in place:
//       • vertex: world-space wind offset from the aWind / aWind2 attributes (veg-geometry.js) — the
//         meshes are merged in world space (identity model matrix);
//       • fragment: back-lit transmission (`translucency`, linear RGB) through the already-shadowed
//         key light — with `backlit` (0..1) only when we look toward the light through the leaf (palm
//         fronds: a crown glows against a low sun, never as a pale frosting under a high one) —, a soft
//         sheen at grazing angles, alpha boosted with the mip level (alphaBoost per
//         mip, default 0.3) so alpha-tested leaves do not thin out with distance — palm fronds use less, so
//         the gaps between their leaflets stay open and the crown keeps its feathered silhouette;
//         `dry` greys the scan before the vertex colour tints it (dead and fallen palm fronds: straw-grey
//         from a green scan without extreme tint factors).
//       • ambient: indirect light × the per-vertex aSky (sky visibility of ground plants on the sand,
//         occlusion inside the arch's leaf masses) with the sand's warm bounce from the occluded part
//         (terrain-material ambientChunk), so plants on the sand sit in the same light as the sand;
//         `gloss` (default 1) scales the environment reflection (a dense leaf mass hides most of its sheen).
//       • night / blue hour: the same night-light weight as the rock (rocks-material.js): an ambient floor
//         (0.3 of the sky light, like the rock's) and, while the key is weak, the ambient lifted back toward the
//         night palette's level; plus a cool, wrapped fill from the bright opening (moonlit sky and sea seen
//         through the leaf: `nightFill`, default 0.5 — the arch's ivy and canopy take more; a lit fern must not
//         out-shine the rock it grows on), so leaf masses keep
//         value inside them at night (≈ 0.6 × the rock behind) instead of going pure black.
//       • `rim` (v11n, linear RGB × strength, translucency materials only): a thin moon rim on silhouettes turned
//         toward the low moon ahead of the camera, through the shadowed key (so only where the moon reaches).
//       • (v11n) wind activity (env.uniforms.uWindAct, wind.js: calm spells / light sways / a bigger blow scale the
//         whole motion) and the pointer's push (uVegPush / uVegPushD, veg-push.js: a damped spring driven by the
//         cursor's speed, added near the cursor's ground point, tips most).
//     depth = MeshDepthMaterial (RGBA packing) with the same wind and cut-out, for mesh.customDepthMaterial.
//
// Wind (no private clocks, nothing synchronised): the gust strength comes from the shared field
// (GLSL `WIND`, env.uniforms.uWind), sampled `lag` seconds in the past by moving upwind
// (gust(xz + dir·speed·lag) = gust at t − lag), so vines answer the palms' gusts a beat later.
// Inside the cove the breeze is 40 % of the open-air strength. Each vertex carries its own response:
//   primary   slow sway of a trunk / stem (≈ 0.22 + 0.36 Hz), leaning downwind in gusts  (aWind.x · aWind.w)
//   secondary a frond / leaf / vine strand at its own frequency (aWind2.z Hz)            (aWind.y · aWind2.y)
//   flutter   fast small trembling of leaf blades, stronger in gusts                     (aWind2.x)
// Phases (aWind.z) differ per plant, frond, leaf and strand; frequencies are incommensurate.
// v11 pass 4 (BRIEF_V11 Part G, the palms open Notes): env.uniforms.uHoverSway = (centre x, centre z, radius m,
// amount 0..1), shared by every foliage material. While a story object made of plants is hovered (the
// exterior palms, vegetation.js), the plants above 1.5–4 m within the radius sway a little more, a
// gust-like extra lean and frond swing (no light, no glow). 0 = no change (one multiply-add per vertex).
import * as THREE from 'three';
import { WIND } from '../lib/glsl.js';
import { AMBIENT_PARS, ambientChunk, ambientUniforms } from './terrain-material.js';
import { nightHemiLuminance } from './rocks-material.js';
import { firelightUniforms } from './props/firelight.js';

const VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec4 uWind;
uniform vec4 uHoverSway;
uniform float uWindAct;
uniform vec4 uPush;     // (v11n Part Q) the pointer's push: centre x, z, radius (m), centre y
uniform vec4 uPushD;    // its damped-spring displacement (x, z, m)
attribute vec4 aWind;
attribute vec4 aWind2;
attribute float aSky;
varying float vSkyV;
${WIND}
vec3 windOffset(vec3 wp, vec4 a, vec4 b) {
  float shelter = mix(1.0, 0.4, smoothstep(-40.0, -24.0, wp.z));
  float s = windStrength(wp.xz + uWind.xy * uWind.w * b.w) * shelter;
  // the hovered story object's extra sway (uHoverSway above), fading out toward the radius
  float hv = uHoverSway.w * (1.0 - smoothstep(0.55, 1.0, length(wp.xz - uHoverSway.xy) / max(uHoverSway.z, 1.0))) * smoothstep(1.5, 4.0, wp.y);
  s += hv * (0.42 + 0.22 * sin(0.83 * uTime + a.z));
  vec3 down = vec3(uWind.x, 0.0, uWind.y);
  vec3 side = vec3(-uWind.y, 0.0, uWind.x);
  float t = uTime;
  // primary: the whole plant sways slowly around a gust-driven lean
  float p1 = 0.62 * sin(1.38 * t + a.z) + 0.38 * sin(2.27 * t + 1.7 * a.z);
  vec3 off = (down * (0.55 * s + (0.15 + 0.45 * s) * p1) + side * (0.22 * s * sin(0.97 * t + 2.3 * a.z))) * (a.x * a.w);
  // secondary: fronds, leaves and vine strands at their own natural frequency
  float w2 = 6.2831853 * b.z;
  float p2 = 0.65 * sin(w2 * t + 3.1 * a.z) + 0.35 * sin(w2 * 1.618 * t + 5.3 * a.z);
  off += (down * (0.45 * s + (0.25 + 0.6 * s) * p2) + side * (0.3 * p2 * (0.3 + s)) + vec3(0.0, 0.25 * p2 * s, 0.0)) * (a.y * b.y);
  // flutter: fast, small, stronger in gusts
  float f = sin(w2 * 4.3 * t + dot(wp, vec3(3.1, 2.3, 2.7)) + 7.0 * a.z);
  off += (vec3(0.0, 0.7, 0.0) + side * 0.5) * f * b.x * (0.003 + 0.02 * s);
  // (v11n, Part P) calm spells, light sways, now and then a bigger blow (wind.js activity), never constant motion;
  // the hovered story object's own sway is kept whatever the wind does
  // (v11n, Part Q: "when I push the leaves ... depending on the speed of my cursor ... sway back naturally, not sharp
  // returns") the pointer's push: a damped spring driven by the cursor's speed over the ground (vegetation.js), felt
  // by the plants near it on the ground, the tips most; it overshoots gently and settles
  float pk = (1.0 - smoothstep(0.35, 1.0, length(wp.xz - uPush.xy) / max(uPush.z, 0.1))) * (1.0 - smoothstep(1.2, 2.6, abs(wp.y - uPush.w)));
  vec3 push = vec3(uPushD.x, -0.25 * length(uPushD.xy), uPushD.y) * pk * clamp(a.y * clamp(b.y * 14.0, 0.4, 1.6) + 0.4 * a.x + 0.6 * b.x, 0.0, 1.4);
  return off * max(uWindAct, hv * 0.8) + push;
}
`;
const VERT_MAIN = /* glsl */ `
#include <begin_vertex>
transformed += windOffset((modelMatrix * vec4(transformed, 1.0)).xyz, aWind, aWind2);
vSkyV = aSky;
`;

const LIGHTS_PARS = /* glsl */ `
#include <lights_physical_pars_fragment>
uniform vec3 uTrans;
uniform float uSheen;
uniform float uBacklit;
uniform vec3 uRim;
void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal,
    const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
    inout ReflectedLight reflectedLight) {
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  // light through the blade from behind (thin-leaf transmission), strongest looking toward the light
  float back = saturate(-dot(geometryNormal, directLight.direction));
  float toward = dot(geometryViewDir, -directLight.direction);
  float fwd = pow(saturate(toward), 3.0);
  float gate = mix(1.0, smoothstep(0.0, 0.55, toward), uBacklit);   // backlit-only materials
  // (v7 fix: the moon does not shine through a leaf the way the sun does — at night and in the blue hour the
  // transmission keeps a fifth, so fronds stop glowing green against the dark rock)
  float nT = 1.0 - 0.8 * max(uNight, 1.0 - smoothstep(0.25, 0.8, uKeyIntensity));
  reflectedLight.directDiffuse += directLight.color * material.diffuseColor * uTrans * (0.6 * back + 0.8 * fwd * back + 0.15 * fwd) * gate * nT * RECIPROCAL_PI;
  // velvety sheen at grazing angles
  float rim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 4.0);
  reflectedLight.directSpecular += directLight.color * saturate(dot(geometryNormal, directLight.direction) + 0.3) * rim * uSheen * 0.05 * nT;
  // (v11n, BRIEF_V11 Part N with the Notes lessons, Part M: "rim light on some of the stuff from the moon") the
  // moon is low and ahead of the camera: silhouettes turned toward it catch a thin cool rim (backlight through the
  // edge leaves / blades), only where the moon reaches (directLight.color carries the shadow), never a glow
  // (|N.V|: a card or blade turned away from us is not an edge; only surfaces seen edge-on are)
  float mr = pow(1.0 - abs(dot(geometryNormal, geometryViewDir)), 3.0) * saturate(0.2 + 0.8 * dot(geometryNormal, directLight.direction)) * smoothstep(0.0, 0.7, toward);
  reflectedLight.directDiffuse += directLight.color * uRim * mr;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`;

// Night / blue-hour light (see the header): the weight, the ambient lift, the floor and the opening fill.
const NIGHT_PRE = /* glsl */ `
float vegNightW = 0.0;
{
  float hemiL = 0.0;   // (v11n Part Q: "everything too well lit": the night fills below are lowered for the cove)
  #if NUM_HEMI_LIGHTS > 0
    hemiL = dot(hemisphereLights[0].skyColor, vec3(0.2126, 0.7152, 0.0722));
  #endif
  float dusk = 1.0 - smoothstep(0.25, 0.8, uKeyIntensity);
  vegNightW = max(uNight, dusk * smoothstep(0.0, 0.4, 1.0 - hemiL / uNightHemi));
  reflectedLight.indirectDiffuse *= 1.0 + dusk * clamp(uNightHemi / max(hemiL, 1e-4) - 1.0, 0.0, 0.6);
}
`;
const NIGHT_POST = /* glsl */ `
if (vegNightW > 0.01) {
  // the bright opening (moon, moonlit sky and sea) ahead of the camera, wrapped and seen through the leaf
  vec3 Ov = normalize((viewMatrix * vec4(-0.0995, 0.0796, -0.9919, 0.0)).xyz);
  float wrapO = 0.55 + 0.45 * abs(dot(normal, Ov));
  reflectedLight.indirectDiffuse += vec3(0.270, 0.371, 0.578) * (0.5 * uNightFill * vegNightW * wrapO * mix(0.6, 1.0, vSkyV)) * BRDF_Lambert(material.diffuseColor);
  // (v7 fix) foliage in moonlight: the ambient scaled by (1 − 0.3·w) and the colour pulled toward a grey-blue
  // of the same value (scotopic vision loses the green), so leaf masses sit near the rock's value (≈ 1.5×),
  // never as saturated, self-lit green
  const vec3 LUMV = vec3(0.2126, 0.7152, 0.0722);
  const vec3 NIGHT_GREY = vec3(0.84, 0.96, 1.14);
  reflectedLight.indirectDiffuse *= 1.0 - 0.3 * vegNightW;
  // (and the moon's glint on blades and seed heads: pale reed heads read as white feathers against the rock)
  reflectedLight.directSpecular *= 1.0 - 0.75 * vegNightW;
  // (v8: the palms and ledge plants still read as saturated, faintly self-lit green against the blue-hour
  // sky: more of the moonlight greyed, except within the campfire's reach, where its warm light must stay)
  float fireK = 1.0 - smoothstep(4.0, 9.0, length((viewMatrix * vec4(uVegFire, 1.0)).xyz - geometryPosition));
  // (v9: uNightGrey per material, 0.75 as before; the palms take more: their crowns read as dark blue-grey)
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, LUMV)) * NIGHT_GREY, uNightGrey * vegNightW);
  reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(dot(reflectedLight.directDiffuse, LUMV)) * NIGHT_GREY, mix(0.6, 0.35, fireK) * vegNightW * (uNightGrey / 0.75));
}
`;

// Keep alpha-tested foliage from thinning out in the distance: raise alpha with the mip level.
const ALPHA_BOOST = /* glsl */ `
#include <map_fragment>
#ifdef USE_MAP
{
  vec2 tsz = vec2(textureSize(map, 0));
  vec2 ddx = dFdx(vMapUv * tsz), ddy = dFdy(vMapUv * tsz);
  float mip = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
  diffuseColor.a *= 1.0 + mip * uAlphaBoost;
}
#endif
`;
const ALPHAMAP_BOOST = /* glsl */ `
#include <alphamap_fragment>
#ifdef USE_ALPHAMAP
{
  vec2 tsz = vec2(textureSize(alphaMap, 0));
  vec2 ddx = dFdx(vAlphaMapUv * tsz), ddy = dFdy(vAlphaMapUv * tsz);
  float mip = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
  diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + mip * uAlphaBoost));
}
#endif
`;

export function foliage(material, { env, translucency = null, backlit = 0, sheen = 0.4, alphaBoost = 0.3, dry = false, gloss = 1, nightFill = 0.5, nightGrey = 0.75, rim = null, farHaze = 0 } = {}) {
  // one shared hover-sway uniform for every foliage material (created by whoever asks first)
  if (env.uniforms && !env.uniforms.uHoverSway) env.uniforms.uHoverSway = { value: new THREE.Vector4(0, 0, 1, 0) };
  const uniforms = {
    uTime: env.uniforms.uTime,
    uHoverSway: (env.uniforms && env.uniforms.uHoverSway) || { value: new THREE.Vector4(0, 0, 1, 0) },
    uWindAct: env.uniforms.uWindAct || (env.uniforms.uWindAct = { value: 1 }),
    uPush: env.uniforms.uVegPush || (env.uniforms.uVegPush = { value: new THREE.Vector4(0, 0, 1, -99) }),
    uPushD: env.uniforms.uVegPushD || (env.uniforms.uVegPushD = { value: new THREE.Vector4(0, 0, 0, 0) }),
    uWind: env.uniforms.uWind || { value: new THREE.Vector4(0.215, 0.977, 0.32, 9) },
    uTrans: { value: new THREE.Color(...(translucency || [0, 0, 0])) },
    uRim: { value: new THREE.Color(...(rim || [0, 0, 0])) },     // (v11n) the moon rim's colour × strength (linear)
    uFarHaze: { value: env.uniforms && env.uniforms.uAtmoColor ? farHaze : 0 },                                // (v11n) extra aerial perspective, 0..1 at 120 m
    uAtmoColor: (env.uniforms && env.uniforms.uAtmoColor) || { value: new THREE.Color(0, 0, 0) },
    uSheen: { value: sheen },
    uBacklit: { value: backlit },
    uAlphaBoost: { value: alphaBoost },
    uGloss: { value: gloss },
    uNightFill: { value: nightFill },
    uNightGrey: { value: nightGrey },
    uNightHemi: { value: nightHemiLuminance() },
    uVegFire: firelightUniforms(env).uFireLightPos,
    ...ambientUniforms(env),
  };
  const cutout = material.alphaTest > 0;
  // The injected code depends only on these two switches, so materials with the same switches (and the
  // same maps) share one compiled program; their uniform values stay per material.
  const key = `veg5-t${translucency ? 1 : 0}c${cutout ? 1 : 0}d${dry ? 1 : 0}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT_MAIN);
    let fs = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vSkyV;
uniform float uGloss, uNightFill, uNightHemi, uNightGrey, uFarHaze;
uniform vec3 uVegFire, uAtmoColor;
${AMBIENT_PARS}`)
      .replace('#include <aomap_fragment>', `${NIGHT_PRE}
${ambientChunk('max(vSkyV * (1.0 - 0.35 * vegNightW), 0.18 * vegNightW)')}
reflectedLight.indirectSpecular *= uGloss;
${NIGHT_POST}`);
    if (translucency) fs = fs.replace('#include <lights_physical_pars_fragment>', LIGHTS_PARS);
    if (cutout) {
      fs = fs.replace('#include <common>', '#include <common>\nuniform float uAlphaBoost;')
        .replace('#include <map_fragment>', ALPHA_BOOST).replace('#include <alphamap_fragment>', ALPHAMAP_BOOST);
    }
    if (dry) fs = fs.replace('#include <color_fragment>', 'diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));\n#include <color_fragment>');
    // (v11n, Part P: "atmospheric perspective … far vegetation hazier and lighter", painterly: the far trees lose
    // contrast into the hour's horizon haze, on top of the post pass's air; nothing within ~25 m changes)
    fs = fs.replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, uAtmoColor, uFarHaze * smoothstep(25.0, 120.0, length(vViewPosition)));
#include <opaque_fragment>`);
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => key;

  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: material.map || null, alphaMap: material.alphaMap || null, alphaTest: material.alphaTest || 0,
    side: material.side,
  });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT_MAIN);
  };
  depth.customProgramCacheKey = () => `${key}-depth`;
  return { material, depth, uniforms };
}
