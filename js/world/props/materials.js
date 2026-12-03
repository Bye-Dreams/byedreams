// Materials for the storytelling objects + the one shader patch they all share.
//
//   createMaterials({ scene, env, atlas, stoneSet }) →
//     { mats: { atlas, stone, char, scorch }, uniforms, setFill(slot, skyVisibility, nightFill), update(), dispose() }
//
// atlas / stone / char are MeshStandardMaterials (lights, shadows, tone mapping for free) patched in
// onBeforeCompile. The patch reads the per-vertex attributes written by kit.js Parts:
//   aFx.x  object slot → uHover[slot]: hover response = a thin warm catch-light on the silhouette edges
//          and a 10 % lift in value, scaled by the light already there, so it can never read as a glow
//          · uFill[slot] = (sky visibility, night fill gain), see "Indirect light" below
//          · sketchbook pages: uPaperLift, a low-sun share of the key on the pale upward faces (PAPER_LIFT)
//   aFx.y  'atlas' / 'stone': roughness multiplier · 'char': bark amount (0 bleached driftwood … 1 bark)
//   aFx.z  'atlas' / 'stone': metalness (brass 1, everything else 0) · 'char': char amount (0 bare wood … 1)
//   aFx.w  'atlas': > 0 page flutter weight (the top sheet's free corner lifts 1–2 cm in gusts),
//                   < 0 pendulum weight (the telescope's hanging leather cap sways a little)
//          'char': heat — where the wood / ash glows once the fire is lit (× uEmber)
//   aAo    baked local occlusion (contact with sand / rock, the book's gutter, inside the fire ring)
// Indirect light (ART_BIBLE §7 "bake sky visibility so the cove does not glow"): the sky module's
//   PMREM environment and the hemisphere fill see the whole open sky, but under the arch the cove floor
//   only sees part of it — the terrain multiplies its indirect light by a baked cone-traced sky
//   visibility. The props do the same with the visibility of THEIR spot (setFill, traced from
//   env.rockSDF by place.js skyVisibility, i.e. the same value the sand under them gets) × aAo, on both
//   indirect diffuse and (as specular occlusion) indirect specular, so a cobble in the shade is never
//   brighter than the sand it lies on. The visibility dims what comes from above only: faces turned
//   sideways or down keep most of the open ground bounce (GROUND_VIS), as the cove limestone treats its
//   undersides, so objects sit in the shade without going black. The night fill gain lets an object
//   match the surface it rests on: the cove limestone lifts its moonlit fill ×2.4 at night, so the
//   sketchbook on its rock takes the same gain or its paper would read darker than the stone (a dark
//   card); objects on the sand take 0.
// scorch: a multiply decal (dst × src, no depth write) lying on the sand around the fire ring — the soot
//   and charcoal grit trodden into the sand, the contact shade under the seat log; evaluated per pixel
//   from world xz (createScorch).
// Texturing:
//   atlas  the procedural paper atlas (sketchbook pages, cloth cover, pencil) by UV; parts with UV.x < 0
//          are untextured (vertex colour only: brass, wood and leather of the telescope are 3–5 px wide
//          on screen, where an atlas would only bleed through its low mips)
//   stone  world-space triplanar coral limestone (assets/tex/coral_fort_wall_01, ART_BIBLE §7) ×
//          vertex colour (soot, heat-reddening, ash dust), roughness + AO from its ARM map
//   char   procedural wood for the firewood (UVs in metres from kit.logGeo: u along the grain, v around):
//          vertex colour = the unburnt wood; bleached driftwood gets fibrous streaks and long checks, bark
//          long plates between dark furrows (aFx.y), both with a small screen-derivative bump; where
//          charred, the alligator pattern of burnt wood (irregular cellular blocks ~2.6 × 1.4 cm,
//          satin-black tops with a little white ash, deep cracks) through a brown scorch band. With
//          heat, the cracks glow (uEmber, breathing slowly cell by cell) — thin anti-aliased seams, not
//          a lit surface. Untextured parts (UV −1: ash bed, charcoal, end caps) take a fine world-space
//          grain and, with heat, scattered glowing specks. Branch-free (see CHAR_ALBEDO).
// Reflections: the brass needs a structured environment to read as metal. On top of the sky module's
// PMREM dome (scene.environment, sky only) the patch adds a small ANALYTIC environment along the
// reflected ray: the arch lintel ahead and the cove wall to the left as dark rock, the bay below
// reflecting the horizon at grazing angles, blurred toward its average with roughness. Its colours are
// uniforms refreshed every frame from env (update()), so it follows the time of day continuously at no
// cost; the bay and rock terms scale with the sky's horizon luminance, so the brass goes dark under the
// moon. Image-based DIFFUSE light is added only when the scene has no ambient light of its own.
import * as THREE from 'three';
import { WIND, NOISE } from '../../lib/glsl.js';
import { SLOT, SLOT_COUNT } from './kit.js';

// How much of the open ground bounce a face turned down / sideways keeps (the sand and water around
// each object are not under the props' own shelter).
const GROUND_VIS = 0.85;

function inject(src, anchor, code, where = 'after') {
  if (!src.includes(anchor)) throw new Error(`props material patch: missing chunk ${anchor}`);
  return src.replace(anchor, where === 'after' ? `${anchor}\n${code}` : `${code}\n${anchor}`);
}

// Analytic reflection environment (world-space direction d, roughness r) → linear radiance.
const PROP_ENV = /* glsl */`
uniform vec3 uEnvZenith;
uniform vec3 uEnvHorizon;
uniform vec3 uEnvBelow;
uniform vec3 uEnvRock;
uniform float uEnvGain;
uniform float uIblDiffuse;
vec3 propEnv(vec3 d, float r) {
  float up = d.y;
  vec3 sky = mix(uEnvHorizon, uEnvZenith, pow(clamp(up * 1.15, 0.0, 1.0), 0.6));
  float lintel = smoothstep(0.55, 0.66, up) * (1.0 - smoothstep(0.8, 0.9, up)) * smoothstep(0.1, 0.5, -d.z);
  float wall = smoothstep(0.35, 0.8, -d.x) * (1.0 - smoothstep(0.7, 0.85, up));
  sky = mix(sky, uEnvRock, clamp(max(lintel, wall), 0.0, 1.0));
  float graze = pow(clamp(1.0 + up, 0.0, 1.0), 6.0);
  vec3 below = mix(uEnvBelow, uEnvHorizon, 0.2 + 0.55 * graze);
  below = mix(below, uEnvRock, smoothstep(0.35, 0.8, -d.x) * 0.8);
  float w = 0.04 + 0.35 * r;
  vec3 c = mix(below, sky, smoothstep(-w, w, up));
  vec3 avg = 0.3 * (uEnvHorizon + uEnvZenith) + 0.4 * uEnvBelow;
  return mix(c, avg, smoothstep(0.3, 1.0, r) * 0.75);
}`;

// 'char' material: the wood / char / ash pattern, evaluated after the vertex colour is applied
// (diffuseColor.rgb = the unburnt wood colour on entry; vFx.y = bark amount, vFx.z = char amount).
// Writes wH (relief 0..1, ≈ 3 mm), wCrack (glowing seam mask), wRough. vWoodUv.x < −0.5 marks
// untextured parts. Everything is evaluated for every fragment, branch-free: screen derivatives of
// values computed under divergent flow are undefined (ANGLE / D3D11).
const CHAR_ALBEDO = /* glsl */`
float wH = 0.0, wCrack = 0.0, wRough = 0.9;
{
  float wChar = clamp(vFx.z, 0.0, 1.0);
  float wBark = clamp(vFx.y, 0.0, 1.0);
  float wTex = step(-0.5, vWoodUv.x);
  vec3 wN = normalize(vWNrm);
  vec2 uv = vWoodUv;
  // driftwood: fibrous streaks along the grain (the finest fade out before they can alias)
  float fibF = uv.y * 70.0;
  float fib = mix(0.5, vnoise(vec2(uv.x * 5.0, fibF)), 1.0 - smoothstep(0.35, 0.9, fwidth(fibF)));
  float streak = vnoise(vec2(uv.x * 4.0 + 2.0, uv.y * 55.0));
  float broad = vnoise(vec2(uv.x * 1.4 + 9.0, uv.y * 18.0));
  float grain = 0.3 * fib + 0.45 * smoothstep(0.15, 0.85, streak) + 0.25 * broad;
  // checks: long thin cracks along the grain (iso-lines of a noise stretched along u), anti-aliased
  float chkN = vnoise(vec2(uv.x * 2.5 + 3.0, uv.y * 16.0));
  float chkW = max(fwidth(chkN), 1e-4);
  float check = (1.0 - smoothstep(0.016, 0.016 + chkW * 1.5, abs(chkN - 0.5))) * (1.0 - smoothstep(0.03, 0.1, chkW));
  float chkN2 = vnoise(vec2(uv.x * 4.0 + 11.0, uv.y * 26.0));
  float chkW2 = max(fwidth(chkN2), 1e-4);
  check = max(check, 0.7 * (1.0 - smoothstep(0.01, 0.01 + chkW2 * 1.5, abs(chkN2 - 0.5))) * (1.0 - smoothstep(0.03, 0.1, chkW2)));
  // cells (F2 − F1): alligator char blocks, or on bark the long plates between its furrows
  vec2 q = uv + (vec2(vnoise(uv * 55.0), vnoise(uv.yx * 55.0 + 5.0)) - 0.5) * 0.006;
  vec2 cp = q / mix(vec2(0.026, 0.0135), vec2(0.075, 0.017), wBark * (1.0 - smoothstep(0.3, 0.7, wChar)));
  vec2 ip = floor(cp), fp = fract(cp);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 gq = vec2(float(x), float(y));
    vec2 o = 0.1 + 0.8 * hash22(ip + gq);
    float dq = length(gq + o - fp);
    id = mix(id, hash12(ip + gq), step(dq, d1));
    d2 = min(d2, max(d1, dq));
    d1 = min(d1, dq);
  }
  float edge = d2 - d1;                                         // 0 on a crack, in cell units
  vec2 cpW = fwidth(cp);
  float fw = max(0.7 * max(cpW.x, cpW.y), 1e-4);                // pixel footprint in cell units
  float cw = 0.06 + 0.07 * id;
  float crack = 1.0 - smoothstep(cw - fw, cw + fw, edge);
  crack *= mix(1.0, 0.45, smoothstep(0.25, 0.7, fw));           // far away: seams average out
  float dome = smoothstep(0.0, 0.45, edge);
  // unburnt wood: bleached driftwood grain, or bark plates (lighter, lichen-grey tops) and deep furrows
  vec3 drift = diffuseColor.rgb * mix(0.55, 1.25, grain) * (1.0 - 0.7 * check);
  float furrow = 1.0 - smoothstep(0.05, 0.3 + fw, edge);
  vec3 bark = diffuseColor.rgb * mix(1.0, 1.9, smoothstep(0.3, 0.8, fib * 0.5 + id * 0.5)) * (0.75 + 0.5 * dome);
  bark = mix(bark, diffuseColor.rgb * 0.25, furrow);
  vec3 wood = mix(drift, bark, wBark);
  // how charred: the vertex amount, broken up so the char front is ragged, not a clean band
  float ch = clamp(wChar + 0.35 * (vnoise(uv * vec2(9.0, 26.0)) - 0.5), 0.0, 1.0);
  float charM = smoothstep(0.38, 0.62, ch) * wTex;
  vec3 scorch = vec3(0.085, 0.05, 0.028) * (0.75 + 0.5 * fib);
  vec3 charC = vec3(0.024, 0.022, 0.021) * (0.7 + 0.7 * id) * (0.55 + 0.45 * dome);
  float ashy = smoothstep(0.3, 0.85, wN.y) * smoothstep(0.42, 0.72, vnoise(vWPos * 38.0)) * (1.0 - crack);
  charC = mix(charC, vec3(0.3, 0.29, 0.28), ashy * 0.55);
  charC = mix(charC, vec3(0.005), crack);
  vec3 alb = mix(wood, scorch, smoothstep(0.08, 0.4, ch));
  alb = mix(alb, charC, charM);
  // untextured parts (ash bed, charcoal, end caps): vertex colour with a fine world-space grain
  float gr = 0.6 * vnoise(vWPos.xz * 170.0) + 0.4 * vnoise(vWPos.xz * 40.0 + vWPos.y * 9.0);
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.78 + 0.44 * gr), alb, wTex);
  float woodH = mix(0.6 * grain - 0.7 * check, dome * (1.0 - furrow), wBark);
  wH = wTex * mix(woodH, dome * (1.0 - crack), charM);
  wCrack = mix(smoothstep(0.58, 0.86, vnoise(vWPos * 48.0)), crack * charM, wTex);
  wRough = mix(0.96, mix(0.86, mix(0.55, 1.0, max(crack, ashy)), charM), wTex);
}`;

// Indirect light: the spot's sky visibility × the baked local occlusion, with the slot's night gain
// (see the header). The sky visibility only dims what comes from ABOVE: a face turned sideways or down
// mostly sees the sand and water around it (open ground bounce), as the cove limestone treats its
// undersides. Runs where three applies an AO map (after all indirect light is accumulated).
const AMBIENT = /* glsl */`
{
  float propUp = inverseTransformDirection(geometryNormal, viewMatrix).y;
  float propSky = mix(${GROUND_VIS.toFixed(2)}, vAmb.x, smoothstep(-0.45, 0.6, propUp));
  float propOcc = clamp(propSky * vAmb.y, 0.0, 1.0);
  reflectedLight.indirectDiffuse *= propOcc * vAmb.z;
  float propNV = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(propNV, propOcc, material.roughness) * vAmb.z;
}`;

// The open pages at low sun (golden hour, dawn): the paper is the one pale, matte, upward-facing surface
// on the boulder, but with the key 6° above the horizon its top gets almost no direct light (N·L ≈ 0.1)
// and only the blue sky fill, so it read as a grey-blue card beside the sun-warmed rock (v5d: book luma
// 0.326 vs rock 0.287). A curled sheet catches far more of a grazing sun than its mean normal says, so
// the pale parts of the sketchbook (paper, not the cloth board or the pencil) facing up get an extra
// share of the key's light, uPaperLift = key colour × intensity × weight (props.js; 0 by day and at
// night). Matte diffuse like the rest of the page, × the local occlusion: it can never exceed a lit page.
const PAPER_LIFT = /* glsl */`
if (int(vFx.x + 0.5) == ${SLOT.sketchbook}) {
  float paperPale = smoothstep(0.2, 0.45, dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722)));
  float paperUp = saturate(inverseTransformDirection(geometryNormal, viewMatrix).y);
  reflectedLight.indirectDiffuse += uPaperLift * (paperPale * paperUp * vAmb.y) * BRDF_Lambert(material.diffuseColor);
}`;

export function createMaterials({ scene, env, atlas, stoneSet }) {
  const uniforms = {
    uHover: { value: new Array(SLOT_COUNT).fill(0) },
    uFill: { value: Array.from({ length: SLOT_COUNT }, () => new THREE.Vector2(1, 0)) },
    uNightW: env.uniforms.uNight || { value: 0 },
    uRim: { value: new THREE.Color(1.0, 0.78, 0.55) },
    uRimFloor: { value: 0.05 },                         // set by props.js from the ambient level
    uEmber: { value: new THREE.Color(0, 0, 0) },        // linear HDR colour of glowing char (× flicker)
    uPaperLift: { value: new THREE.Color(0, 0, 0) },    // the pages' low-sun key share (PAPER_LIFT; props.js)
    uEnvZenith: { value: new THREE.Color() },
    uEnvHorizon: { value: new THREE.Color() },
    uEnvBelow: { value: new THREE.Color() },
    uEnvRock: { value: new THREE.Color() },
    uEnvGain: { value: 1 },
    uIblDiffuse: { value: 0 },
    uTime: env.uniforms.uTime,
    uWind: env.uniforms.uWind || { value: new THREE.Vector4(0.215, 0.977, 0.32, 9) },
    uStoneScale: { value: 1 / 1.36 },                   // triplanar tiles per metre (the scan is 1.36 m)
    tStoneDiff: { value: stoneSet ? stoneSet.map : null },
    tStoneArm: { value: stoneSet ? stoneSet.armMap : null },
  };
  // A scene without its own ambient light (lighting module missing) gets the env's average as diffuse.
  let hasAmbient = false;
  scene.traverse((o) => { if (o.isHemisphereLight || o.isAmbientLight || o.isLightProbe) hasAmbient = true; });
  uniforms.uIblDiffuse.value = hasAmbient ? 0 : 1;
  const ENV_KEYS = ['uEnvZenith', 'uEnvHorizon', 'uEnvBelow', 'uEnvRock', 'uEnvGain', 'uIblDiffuse'];

  function basePatch(shader, { flutter = false, triplanar = false, wood = false, atlasGate = false } = {}) {
    for (const k of ['uHover', 'uFill', 'uNightW', 'uRim', 'uRimFloor', ...ENV_KEYS]) shader.uniforms[k] = uniforms[k];
    if (flutter) { shader.uniforms.uTime = uniforms.uTime; shader.uniforms.uWind = uniforms.uWind; }
    if (triplanar) for (const k of ['uStoneScale', 'tStoneDiff', 'tStoneArm']) shader.uniforms[k] = uniforms[k];
    if (wood) { shader.uniforms.uEmber = uniforms.uEmber; shader.uniforms.uTime = uniforms.uTime; }
    if (atlasGate) shader.uniforms.uPaperLift = uniforms.uPaperLift;
    const world = triplanar || wood;
    let v = shader.vertexShader, f = shader.fragmentShader;
    v = inject(v, '#include <common>', /* glsl */`
attribute vec4 aFx;
attribute float aAo;
uniform float uHover[${SLOT_COUNT}];
uniform vec2 uFill[${SLOT_COUNT}];
uniform float uNightW;
varying vec4 vFx;
varying float vHover;
varying vec3 vAmb;
${world ? 'varying vec3 vWPos; varying vec3 vWNrm;' : ''}
${wood ? 'varying vec2 vWoodUv;' : ''}
${flutter ? `uniform float uTime;\nuniform vec4 uWind;\n${WIND}` : ''}`);
    v = inject(v, '#include <begin_vertex>', /* glsl */`
vFx = aFx;
int propSlot = int(aFx.x + 0.5);
vHover = uHover[propSlot];
vAmb = vec3(uFill[propSlot].x, aAo, 1.0 + uFill[propSlot].y * uNightW);   // sky visibility, local AO, night gain
${flutter ? `
if (aFx.w > 0.0) {            // the top sheet: its free corner lifts in gusts, flutters a little
  float g = windGust(transformed.xz);
  float lift = aFx.w * aFx.w * (0.004 + 0.016 * g * g) * (0.75 + 0.25 * sin(uTime * 7.3 + transformed.x * 31.0));
  transformed.y += lift;
} else if (aFx.w < 0.0) {     // hanging things sway downwind like a slow pendulum
  float w = -aFx.w;
  float s = windStrength(transformed.xz);
  transformed.xz += uWind.xy * w * (0.012 * s + 0.006 * sin(uTime * 1.9 + transformed.y * 3.0));
}` : ''}`);
    if (world) {
      v = inject(v, '#include <worldpos_vertex>', /* glsl */`
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);
${wood ? 'vWoodUv = uv;' : ''}`);
    }
    f = inject(f, '#include <common>', /* glsl */`
uniform vec3 uRim;
uniform float uRimFloor;
varying vec4 vFx;
varying float vHover;
varying vec3 vAmb;
${PROP_ENV}
${world ? 'varying vec3 vWPos; varying vec3 vWNrm;' : ''}
${triplanar ? 'uniform float uStoneScale; uniform sampler2D tStoneDiff; uniform sampler2D tStoneArm;' : ''}
${wood ? `uniform vec3 uEmber;\nuniform float uTime;\nvarying vec2 vWoodUv;\n${NOISE}` : ''}
${atlasGate ? 'uniform vec3 uPaperLift;' : ''}`);
    if (atlasGate) {
      // Untextured parts carry UV.x < 0: they keep their vertex colour only.
      f = f.replace('#include <map_fragment>', /* glsl */`
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  diffuseColor *= mix( vec4( 1.0 ), sampledDiffuseColor, step( 0.0, vMapUv.x ) );
#endif`);
    }
    if (triplanar) {
      f = f.replace('#include <map_fragment>', /* glsl */`
vec3 triW = pow(abs(normalize(vWNrm)), vec3(4.0));
triW /= dot(triW, vec3(1.0));
vec3 tp = vWPos * uStoneScale;
vec4 triA = texture2D(tStoneDiff, tp.zy) * triW.x + texture2D(tStoneDiff, tp.xz) * triW.y + texture2D(tStoneDiff, tp.xy) * triW.z;
vec4 triM = texture2D(tStoneArm, tp.zy) * triW.x + texture2D(tStoneArm, tp.xz) * triW.y + texture2D(tStoneArm, tp.xy) * triW.z;
diffuseColor.rgb *= triA.rgb;`);
    }
    if (wood) f = inject(f, '#include <color_fragment>', CHAR_ALBEDO);
    f = inject(f, '#include <roughnessmap_fragment>', triplanar
      ? 'roughnessFactor = clamp(triM.g * vFx.y, 0.04, 1.0);'
      : wood ? 'roughnessFactor = clamp(wRough, 0.04, 1.0);'
        : 'roughnessFactor = clamp(roughnessFactor * vFx.y, 0.04, 1.0);');
    f = inject(f, '#include <metalnessmap_fragment>', wood ? 'metalnessFactor = 0.0;' : 'metalnessFactor = vFx.z;');
    if (wood) {
      // a few millimetres of relief from the pattern (surface-gradient bump on screen derivatives;
      // the derivatives are taken in uniform control flow)
      f = inject(f, '#include <normal_fragment_maps>', /* glsl */`
{
  vec2 wDh = vec2(dFdx(wH), dFdy(wH)) * 0.003;   // wH 0..1 → 3 mm of relief
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (wDh.x * r1 + wDh.y * r2);
  vec3 nb = abs(det) * normal - grad;
  float l2 = dot(nb, nb);
  if (l2 > 1e-24) normal = nb * inversesqrt(l2);   // edge-on pixels (det → 0) keep the plain normal
}`);
    }
    if (triplanar) f = inject(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(1.0, triM.r, 0.8);');
    f = inject(f, '#include <aomap_fragment>', atlasGate ? `${AMBIENT}\n${PAPER_LIFT}` : AMBIENT);
    f = inject(f, '#include <lights_fragment_maps>', /* glsl */`
{
  vec3 propR = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  radiance += propEnv(propR, material.roughness) * uEnvGain;
  if (uIblDiffuse > 0.0) iblIrradiance += PI * propEnv(inverseTransformDirection(normal, viewMatrix), 1.0) * uIblDiffuse;
}`);
    if (wood) {
      f = inject(f, '#include <emissivemap_fragment>', /* glsl */`
if (vFx.w > 0.001) {
  // seams breathe: each patch of the char swells and fades on its own slow beat
  float slow = smoothstep(0.2, 0.8, vnoise(vWPos * 11.0 + vec3(0.0, uTime * 0.12, uTime * 0.05)));
  float beat = 0.6 + 0.4 * sin(uTime * (0.6 + 0.5 * hash13(floor(vWPos * 30.0))) + hash13(floor(vWPos * 30.0) + 7.0) * 6.2831);
  totalEmissiveRadiance += uEmber * vFx.w * (wCrack * (0.3 + 0.7 * slow) * beat + 0.025 * slow);
}`);
    }
    f = inject(f, '#include <opaque_fragment>', /* glsl */`
if (vHover > 0.002) {
  // a thin warm catch-light on the silhouette edges + a 10 % lift; its floor follows the ambient
  // level (uRimFloor) so a backlit silhouette shows it by day without it ever glowing at night
  float ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
  float rim = pow(1.0 - ndv, 2.5);
  float lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  outgoingLight *= 1.0 + 0.1 * vHover;
  outgoingLight += uRim * rim * vHover * (uRimFloor + 0.5 * lum);
}`, 'before');
    shader.vertexShader = v;
    shader.fragmentShader = f;
  }

  const atlasMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, roughness: 1, metalness: 1 });
  atlasMat.onBeforeCompile = (s) => basePatch(s, { flutter: true, atlasGate: true });
  atlasMat.customProgramCacheKey = () => 'props-atlas';

  const stoneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  stoneMat.onBeforeCompile = (s) => basePatch(s, { triplanar: !!stoneSet });
  stoneMat.customProgramCacheKey = () => `props-stone-${stoneSet ? 1 : 0}`;

  const charMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  charMat.onBeforeCompile = (s) => basePatch(s, { wood: true });
  charMat.customProgramCacheKey = () => 'props-char';

  const scorchMat = createScorch();

  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const warmGrey = new THREE.Color(), sand = new THREE.Color(0.62, 0.53, 0.38), rock = new THREE.Color(0.2, 0.16, 0.12), sea = new THREE.Color(0.03, 0.11, 0.13);

  return {
    mats: { atlas: atlasMat, stone: stoneMat, char: charMat, scorch: scorchMat },
    uniforms,
    /** Indirect-light terms of an object slot: sky visibility of its spot (0..1), night fill gain. */
    setFill(slot, skyVisibility, nightFill = 0) {
      const v = uniforms.uFill.value[slot];
      if (v) v.set(Math.min(1, Math.max(0, skyVisibility)), Math.max(0, nightFill));
    },
    /**
     * Refresh the reflection environment from env (every frame; a handful of colour ops). Art-directed:
     * the sky in the reflections is half desaturated toward a warm grey, or warm brass under a blue sky
     * turns olive (yellow F0 × blue) and stops reading as brass from 18 m.
     */
    update() {
      const zen = env.skyZenith, hor = env.skyHorizon;
      const u = uniforms;
      u.uEnvZenith.value.copy(zen).lerp(warmGrey.setRGB(1.06, 1, 0.9).multiplyScalar(lum(zen)), 0.5);
      u.uEnvHorizon.value.copy(hor).lerp(warmGrey.setRGB(1.06, 1, 0.9).multiplyScalar(lum(hor)), 0.5);
      // the bay / beach and the rock are lit by the same sky: scale them with its horizon luminance
      // (keyed to the key light's height they stayed bright under the moon and the brass glowed at night)
      const lit = lum(hor);
      u.uEnvBelow.value.copy(sea).lerp(sand, 0.3).multiplyScalar(1.1 * lit).add(warmGrey.copy(hor).multiplyScalar(0.12));
      u.uEnvRock.value.copy(rock).multiplyScalar(0.8 * lit).lerp(hor, 0.12);
    },
    dispose() {
      atlasMat.dispose();
      stoneMat.dispose();
      charMat.dispose();
      scorchMat.dispose();
    },
  };
}

// ------------------------------------------------------------------------------------------ scorch
// The multiply decal around the fire ring. Its geometry (campfire.js) is a coarse grid lying a few mm
// over the rendered sand; the shading is per pixel from world xz, so the soft edges never show the
// tessellation:
//   uCamp  (x, z, ring radius R, strength) — soot + charcoal grit trodden into the sand: darkest just
//          outside the stones, a ragged edge fading out ~0.55–1.05 m beyond them, a few stray flecks further
//   uLogA / uLogB (x, z, radius, —) — the seat log's footprint (a capsule): contact shade along it
// Output = the factor the sand is multiplied by (1 = untouched). No tone mapping / colour-space chunks:
// it is a ratio, not a colour, and the scene pass renders linear HDR.
const SCORCH_VERT = /* glsl */`
varying vec2 vXZ;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vXZ = wp.xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SCORCH_FRAG = /* glsl */`
uniform vec4 uCamp;
uniform vec4 uLogA;
uniform vec4 uLogB;
varying vec2 vXZ;
${NOISE}
void main() {
  vec2 d = vXZ - uCamp.xy;
  float r = length(d), R = uCamp.z;
  float n = fbm(vXZ * 2.6 + 3.1);
  float fine = vnoise(vXZ * 23.0);
  // soot: dark under and just outside the stones, a ragged edge out to ~R + 0.55…1.05 m (seen from the
  // camera's low angle the disc is foreshortened ×0.18, so it has to be generous to read at all)
  float edge = R + 0.55 + 0.5 * n;
  float soot = 1.0 - smoothstep(R + 0.12, edge, r + 0.06 * (fine - 0.5));
  soot *= soot * (3.0 - 2.0 * soot);
  float k = 1.0 - uCamp.w * soot * (0.82 + 0.18 * fine);
  // stray charcoal flecks kicked out of the ring
  float fleck = step(0.86, vnoise(vXZ * 41.0 + 7.0)) * (1.0 - smoothstep(edge, edge + 0.35, r)) * step(R, r);
  k *= 1.0 - 0.3 * fleck;
  // the seat log's contact shade (capsule distance to its footprint)
  vec2 ab = uLogB.xy - uLogA.xy;
  float h = clamp(dot(vXZ - uLogA.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  float dl = length(vXZ - uLogA.xy - ab * h);
  k *= mix(0.58, 1.0, smoothstep(uLogA.z * 0.6, uLogA.z * 0.6 + 0.16, dl));
  // charcoal-grey, not brown: the darkest soot is a touch cooler than the warm sand it stains
  vec3 f = vec3(k) * mix(vec3(1.0), vec3(0.93, 0.97, 1.0), soot);
  gl_FragColor = vec4(f, 1.0);
}`;

function createScorch() {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uCamp: { value: new THREE.Vector4(0, 0, 0.5, 0) },
      uLogA: { value: new THREE.Vector4(1e3, 1e3, 0.1, 0) },
      uLogB: { value: new THREE.Vector4(1e3, 1e3, 0.1, 0) },
    },
    vertexShader: SCORCH_VERT, fragmentShader: SCORCH_FRAG,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  m.name = 'props:scorch';
  return m;
}
