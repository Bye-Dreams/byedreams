// v11n (BRIEF_V11 Part N, "particular the rocks rendering"; the Notes / Contact lessons): the primary scan is now a
// stratified, fractured sea-cliff rock (cove_coast, dark_rock_02) at 2.6 m with its scanned roughness, contrast 1.1,
// larger metre-scale value variation; a photographed crust (cove_crust) gives the tide band barnacles and the
// dry tops lichen; the fills see more of the scan's relief (beds and ledges catch the sky), the recesses, cracks and
// undersides fall into deep shadow, and a faint cool moon rim runs along the up-facing silhouettes. uCoast (A/B).
// v11h (BRIEF_V11 Part I, "those rocks feel way too plasticy"; the classic cove is blue hour only): the scanned sets
// are now photobashed (SETS below, tools/cove_rock_textures.py: cove_lime = the limestone scan with a seaside rock's
// pits and grain laid in and its cracks deepened; cove_shore = a pitted, salt-weathered seaside rock instead of the
// fort wall), the material keeps 82 % of the scan's contrast (was 55 %), the near stones take the seaside scan's
// relief, pits and occlusion firmly with lichen / salt crust on their tops, and the two blue-hour terms that had
// erased the scan (the whole wall "quiet" at night, the shade-side detail removal under the moon's weak key) are cut.
// The limestone material (ART_BIBLE §7) — MeshStandardMaterial + onBeforeCompile, so lights, shadows and
// the environment come for free. World-space BIPLANAR mapping (the two dominant of the three axis
// projections, Quilez; no UVs; the second fetch is skipped wherever its weight is 0) of three scanned CC0 sets:
//   marble_cliff_03     dry karst limestone, 5.75 m; its horizontal bedding cracks follow
//                       the 8° dip on the faces that cut across the beds. Its swirls read as marble / agate at
//                       this scale, so its hue variance is halved and its value contrast cut (more on
//                       undersides), and the result is held well back toward cream-grey.
//   mossy_rock          moss in damp shade (2 m; albedo only)
//   coral_fort_wall_01  the pitted splash band / tidal notch (1.36 m, within 40 m), and the pitting of the low
//                       shore rock nearest the camera (boulders, cobbles, sketchbook rock < 12 m; the telescope
//                       ledge < 22 m)
// Layers on top, from world-space masks + the baked per-vertex attributes:
//   macro value/hue drift (17–25 m) · per-bed tone from the shared strata table (the same bedding planes
//   the SDF carved) with a fine seam at each bed joint, dipping 8° — on faces that cut across the beds only
//   · iron stains (10–15 %) · dark biofilm streaks running down from lips and ledges (baked "drip") ·
//   solution pockets on steep faces within 18 m (the coral scan's pits as a mask) · grey-black biofilm
//   on overhang undersides · sun bleaching (baked "sun") · moss in damp shade, never in the salt-spray zone
//   nor on stones lying on the dry beach (its scan within 40 m, its mean colour beyond) · the wet band
//   breathing with the swell (uWave), its gloss broken into patches, a pale salt line above it and a dark
//   algae film at the water · greener submerged rock · fine vertical runnels (rillenkarren) in the normal of
//   the near steep faces · the TIDE POOLS: still water below each basin's level (geo.places.pools →
//   uPoolA/B), a calm, faintly rippled mirror over a dark algae-green floor, with a dark algae rim above ·
//   the sea-worn COBBLES (geo.places.cobbles → uCob): darker, greyer stone with biofilm · a thin sand skirt
//   where rock dives into the beach (env.maps.terrainHeight; it also keeps the sea's wetness off rock that
//   stands on dry sand) · a dark canopy on the lintel's crest. (All rock is the cove's own now: the distant
//   stacks / headland were removed in v6 and the far land is land.js, so the distant-rock terms are gone.)
// WEATHERING (v6, the cove only; FRAG_ALBEDO): grouped, not uniform — moss on up-facing ledges, cavities and
//   drip feet (crisp 0.4 m break-up within 45 m, colour varying per 1–3 m patch, never smeared on steep
//   faces), grey-olive seep films in vertical runs, rare orange Trentepohlia in damp shade, pale tufa beside
//   the black streaks, grey crustose lichen (rare orange) on dry lit faces above the spray, a salt bloom
//   above the wet band, a damp foot where the inner walls meet the shaded sand, 2–5 m grey water-stain
//   curtains under the lips of steep damp faces, and the cliff's vertical zonation (a damp, quiet base; a
//   bleached crown), and 1.5–3 m MOSS FIELDS over the shaded faces that are not overhangs (the left wall's
//   broad face and ledges, the right shoulder's shade side) so a weathered wall reads at 30–50 m. QUIET
//   ZONES divide out the scan's value detail and flatten its relief where the rock is damp, mossy, low or
//   shaded (more under a low sun; the whole wall at night), so the lit dry faces read as the accents; the
//   foreground stones (< 12 m) keep full contrast. Its masks are per vertex (vRockD / vRockE, VERT_BODY).
//   The TELESCOPE LEDGE (the storytelling rock, ≈ 18 m) gets a second, finer octave of the scan (1.4 m tile)
//   in value and relief, broken lip moss and salt (no tape-like strips) and a half-greyed bay fill.
// FRACTURE FACETS (v9 round 2; FRAG_ALBEDO, FRAG_AO): the meshed SDF is rounded at every scale below a few
//   metres, so its shade side (lit only by the sky and bounce fills, whose relief v9 round 1 flattened) read as one
//   soft, melted lump of plastic. A 2×2×2 cellular field (1 m × 0.6 m cells along the 8° beds, joints warped)
//   cuts the near rock (≤ 42 m) into tilted planes: the smooth normal is extrapolated to each cell's seed (so a
//   cell is one plane, not a patch of the lump; not on stones < 7–14 m, where the per-quad derivatives showed
//   as blocks) and tilted per cell; a third of the joints stand open in 1–2 m runs as crisp dark cracks, the closed
//   convex ones are pale chipped edges that catch the key. The planes go into the STRUCTURAL normal rockSN, which
//   the hemisphere, the environment's irradiance and every FRAG_AO fill see, and a painter's plane-value term
//   states each plane in the fill (tipped to the sky: lighter, cooler; to the sand: darker, warmer). Halved in
//   the darkness weight (the blue hour keeps its look). Also: deeper sand contact, dry specular cut to 0.2.
//   (r3) NEAR FADE: a 1 m cell spans most of a stone within ≈ 8 m (the foreground stone, the sketchbook rock), where
//   the planes read as a patchwork of flat cells; tilt, plane value and lit edges fade over 7.5–13 m, the open
//   joints over 7.5–12 m, and nearer the cells are not evaluated (the telescope ledge, ≥ 13.4 m, is unchanged).
// LIGHT: the ambient (environment + hemisphere) follows the sand's rule exactly (terrain-material.js):
// it is scaled by the baked sky visibility (rocks-mesher.js bakeSkyVisibility — the same cone-traced
// measure, in each vertex's normal frame) and a little crevice occlusion, so shaded rock never out-shines
// the shaded sand beside it (its albedo is about half the sand's). Undersides
// above the bay take a cooler, weaker bounce (rockBounce: the terrain map says water below). A multi-bounce
// lift (Jimenez et al. 2016, albedo-aware), an indirect floor (0.2; 0.6 under overhangs) and an albedo floor
// (0.04) keep recesses textured above 0.02 display value outside night (§6). Three more light terms:
//   * ground bounce: low rock's sides see the lit beach in front of them (the ground ≈ 4 m out along the
//     normal, sand vs shelf / shallows); the deficit over the hemisphere's ground colour is added at night
//     (faces turned from the moon no longer crush to black beside grey sand) and, less, under a low sun.
//   * low sun (golden hour, dawn): the frame's down-facing surfaces inside the arch's outer lip keep a
//     quarter of the direct light and their indirect floor drops 0.6 → 0.3 (an authored repoussoir).
// Two exact / near-exact savings inside three's light chunks: the key's PCF shadow lookup is skipped on
// faces turned away from it, and on rough rock (roughness ≥ 0.78) the environment's specular radiance is
// the already-fetched irradiance ÷ π (blended in from 0.62; same-load pixel diff at the noise floor).
//
// Cost (medium, 1600×900, Intel Arc iGPU): ~4–6 texture fetches per pixel on most rock (lime albedo +
// normal, one projection or two, strata row, terrain below 5 m), +1–2 for the pockets on steep faces within 18 m,
// +8 hashed cells for the fracture facets within 42 m and beyond ≈ 8 m (arithmetic only, no fetches), +2 in moss within 40 m, +4 in the splash band within 40 m and on the near shore rock (< 12 m; the ledge
// < 22 m), +2–4 for the telescope ledge's fine octave (its ≈ 2 % of the frame), +2–3 for the ground bounce
// on low rock by the beach (night and low sun only); the median projection's fetch is skipped wherever its
// (sharp, w⁴) weight is under 2 %. Every term is gated by the
// distance at which it stops resolving. All value noise at ≥ 1 m is per VERTEX (the mesh is ~9 px per
// cell): baked by the mesher into aRockM on the cove's mesh, evaluated in the vertex shader elsewhere; the
// weathering's moisture and 7 noises are evaluated per vertex too (no free attribute slot in cave.js's
// assembly; ~0.1 M vertices), leaving ≤ 3–4 value noises per pixel (moss edge, two lichen; salt flecks and
// the ledge's lip break-up in their bands), each gated by
// distance, by the mask it refines and skipped in side passes. Side renders (the water's reflection / refraction cameras: any
// camera other than env.camera) take a cheap path: no normal maps, no moss / coral fetches, no pockets,
// runnels or crowns.
//
//   import { createRockMaterial, loadRockTextures } from './rocks-material.js';
//   const mat = createRockMaterial(env, { baked: true, strata, pools, cobbles });  // geo.strata, geo.places.*
//   mat.userData.setTerrain(texture|null)                                 // hook up env.maps.terrainHeight
// `baked: true` expects normalized vec4 attributes aRock (occlusion, sky, sun, drip) and aRockM (macro,
// grey, stain, moss noise) — rocks-mesher.js.
//   mat.userData.facet                    Vector4 (v9 r2 A/B, shared): x fracture facets (0 = round 1's look, incl.
//                                         its contact and dry gloss), y open joints, z lit chipped edges, w plane
//                                         flattening (default 1, 1, 1, 0.6)
//   mat.userData.dbg                      Vector4 debug views, 0 = off: x no specular, y no normal relief,
//                                         z no occlusion, w flat grey albedo
//   mat.userData.dress                    Vector4 shared by every rock material (A/B): x weathering
//                                         (2 / 3 = debug views of the masks / the bakes), y quiet zones,
//                                         z softer light, w night light (incl. the blue-hour lift); 1 = on
//   nightHemiLuminance()                  the dark fill reference's luminance (also veg-materials.js)
// Without it the material works on any geometry with normals.
// Reads env.uniforms (uWave, uTime, uKeyDir, uKeyColor, uKeyIntensity, uNight; the hemisphere light through
// three's light uniforms), the dark fill reference (nightHemiLuminance), env.camera (main vs side
// pass) and env.quality (texture resolution). Writes nothing.
import * as THREE from 'three';
import { loadTexture, texRes } from '../lib/assets.js';
import { MAP_BOUNDS } from '../layout.js';
import { DIP } from './rocks-sdf.js';

// v6 dressing switches (x weathering, y quiet zones, z softer light, w night light), shared by every rock
// material so one call toggles the whole cove for an A/B: mat.userData.dress.set(…)
const DRESS = { value: new THREE.Vector4(1, 1, 1, 1) };
// v8 golden cohesion (low sun only): x the warm sand bounce on the near rocks' beach-facing faces, y the warm
// rim on faces turned toward the sun, z on / off (shared like DRESS: mat.userData.goldWarm.set(…) for an A/B)
const GOLD_WARM = { value: new THREE.Vector3(0.21, 0.12, 1) };   // (v9: bounce 0.17 → 0.21, the shade mass is quieter; fix 1: rim 0.35 → 0.12, narrower)
// v9 value grouping (BRIEF_V9 §4 "rocks"): x shade-detail suppression, y cavity deepening, z dry-gloss cut,
// w distant softening (shared like DRESS: mat.userData.group.set(0, 0, 0, 0) is the v8 look, for an A/B)
const GROUP = { value: new THREE.Vector4(1, 1, 1, 1) };
// debug views (all 0 = off; mat.userData.dbg): x no specular, y no normal relief, z no occlusion, w flat grey albedo
// v9 r2 fracture facets (x strength, y open joints, z lit chipped edges, w plane flattening; mat.userData.facet)
const FACET = { value: new THREE.Vector4(1, 1, 1, 0.6) };
const DBG = { value: new THREE.Vector4(0, 0, 0, 0) };
// v11n coastal rock (x deep recesses + less night compression, y crest moon rim, z tide crust + lichen, w macro value;
// mat.userData.coast; 1 = on, all 0 = the v11h look apart from the new texture set)
const COAST = { value: new THREE.Vector4(1, 1, 1, 1) };
// v11h (BRIEF_V11 Part I, "those rocks feel way too plasticy"): photobashed sets (tools/cove_rock_textures.py) —
// cove_lime: the limestone cliff scan with a seaside rock's grain and pits laid in four times per tile and its own
// cracks deepened (luminance matched back to the cliff scan, so every threshold below still holds); cove_shore: a
// pitted, salt-weathered seaside rock scan (rock_3) for the splash band and the near stones (was a plastered fort wall)
// v11n (BRIEF_V11 Part N, "particular the rocks rendering"): the primary set is now cove_coast (tools/cove_coast_textures.py:
// Poly Haven dark_rock_02, a stratified, fractured sea-cliff scan, luminance matched to the old set so every threshold
// below holds; its normal map carries the scanned roughness in B), tiled at 2.6 m instead of 5.75 m, and cove_crust
// (Poly Haven lichen_rock) gives the tide band its barnacle crust and the dry tops their lichen
const SETS = { lime: 'cove_coast', moss: 'mossy_rock', wet: 'cove_shore', crust: 'cove_crust' };
const shared = { promise: null, tex: null };

function placeholder(r, g, b) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}
function slots() {
  if (!shared.tex) {
    const alb = placeholder(160, 138, 112), nor = placeholder(128, 128, 255);
    shared.tex = { tLimeA: alb, tLimeN: nor, tMossA: alb, tWetA: alb, tWetN: nor, tCrustA: alb };
  }
  return shared.tex;
}

// Loads (once) the scanned sets. Resolves to the texture slots.
export function loadRockTextures(quality) {
  if (shared.promise) return shared.promise;
  const res = texRes(quality);
  const get = async (name, kind, srgb) => {
    try { return await loadTexture(`assets/tex/${name}/${kind}_${res}.jpg`, { srgb }); } catch (err) {
      if (res !== '1k') return loadTexture(`assets/tex/${name}/${kind}_1k.jpg`, { srgb });
      throw err;
    }
  };
  shared.promise = Promise.all([
    get(SETS.lime, 'diff', true), get(SETS.lime, 'nor', false),
    get(SETS.moss, 'diff', true),
    get(SETS.wet, 'diff', true), get(SETS.wet, 'nor', false),
    get(SETS.crust, 'diff', true),
  ]).then(([la, ln, ma, wa, wn, ca]) => Object.assign(slots(), { tLimeA: la, tLimeN: ln, tMossA: ma, tWetA: wa, tWetN: wn, tCrustA: ca }));
  return shared.promise;
}

// The strata table as a lookup texture: one texel per 1/8 m of strata coordinate → (lo, hi, hard, hue)
// of the bed containing that position.
const STRATA_BIN = 0.125;
function strataTexture(strata) {
  const n = Math.ceil((strata.sMax - strata.sMin) / STRATA_BIN);
  const data = new Float32Array(n * 4);
  for (let b = 0; b < n; b++) {
    const s = strata.sMin + (b + 0.5) * STRATA_BIN, l = strata.layerOf(s);
    data[b * 4] = strata.lo[l]; data[b * 4 + 1] = strata.hi[l]; data[b * 4 + 2] = strata.hard[l]; data[b * 4 + 3] = strata.hue[l];
  }
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return { texture: t, bins: n, sMin: strata.sMin };
}

// value noise shared by both stages
const NOISE = /* glsl */ `
float rH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float rN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rH(i), rH(i + vec3(1,0,0)), f.x), mix(rH(i + vec3(0,1,0)), rH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rH(i + vec3(0,0,1)), rH(i + vec3(1,0,1)), f.x), mix(rH(i + vec3(0,1,1)), rH(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

const VERT_HEAD = /* glsl */ `
#ifdef ROCK_BAKED
attribute vec4 aRock;
attribute vec4 aRockM;   // the per-vertex noise below, baked by the mesher (rocks-mesher.js macroNoise)
#endif
varying vec3 vRockP;
varying vec3 vRockN;
varying vec4 vRock;
varying vec4 vRockM;   // per-vertex noise: macro value, grey patches, iron stain, moss break-up
varying vec4 vRockD;   // weathering masks: moisture, 9–12 m zone noise, moss-colour patches, lichen / iron macro
varying vec4 vRockE;   // weathering noise: seep film, Trentepohlia, tufa curtains, macro water-stain curtains
${NOISE}
float rFbm(vec3 p) { return 0.5 * rN(p) + 0.25 * rN(p * 2.03 + 7.1) + 0.125 * rN(p * 4.07 - 3.3) + 0.125 * rN(p * 8.1 + 1.7); }
float rN2v(vec2 p) { return rN(vec3(p, 0.5)); }
`;
const VERT_BODY = /* glsl */ `
{
  vec4 rwp = vec4(transformed, 1.0);
  vec3 rwn = objectNormal;
  #ifdef USE_INSTANCING
    rwp = instanceMatrix * rwp;
    rwn = mat3(instanceMatrix) * rwn;
  #endif
  vec3 P = (modelMatrix * rwp).xyz;
  vRockP = P;
  vRockN = normalize(mat3(modelMatrix) * rwn);
  #ifdef ROCK_BAKED
    vRock = aRock;
  #else
    vRock = vec4(0.15, 0.8, 0.5, 0.0);
  #endif
  // every feature here is ≥ 1 m: the mesh resolves it (cells ≈ 9 px), so it costs nothing per pixel. The
  // cove's own mesh carries it baked (aRockM); other geometry evaluates it here.
  #ifdef ROCK_BAKED
    vRockM = aRockM;
  #else
    float mac = rFbm(P * vec3(0.045, 0.06, 0.045) + 3.7);              // 17–25 m value drift
    float grey = smoothstep(0.35, 0.75, rN(P * 0.021 - 9.1));           // greyer patches
    float stainN = rN(vec3(P.x * 0.55 + P.z * 0.4, P.y * 0.07, P.z * 0.55 - P.x * 0.3));
    float stain = smoothstep(0.66, 0.86, stainN) * smoothstep(0.2, 0.7, rN(P * 0.09 + 5.0)); // vertical iron runs
    vRockM = vec4(mac, grey, stain, rFbm(P * 0.6 + 2.0));
  #endif
  // The weathering masks (FRAG_ALBEDO "weathering"): all ≥ 1 m features, so per vertex too; still cheap
  // here: 7 value noises per vertex, against ≥ 1.2 M pixels.
  {
    // moisture, centred on the cove's own spread of the bakes (most of its walls see 0.1–0.7 of the sky,
    // no day sun, and rock overhead): shelter, shade, cavities, low rock, and a little from the drip
    float moist = clamp((0.6 - vRock.y) * 0.9 + (0.3 - vRock.z) * 0.6 + (vRock.x - 0.5) * 0.5
      + 0.35 * (1.0 - smoothstep(1.0, 6.0, P.y)) + 0.2 * vRock.w, 0.0, 1.0);
    vRockD = vec4(moist, rN(P * vec3(0.085, 0.11, 0.085) + 11.0), rN(P * 0.45 + 3.0), rN(P * 0.3 - 2.0));
    vRockE = vec4(
      rN(P * vec3(0.8, 0.09, 0.8) + 7.0),                                     // seep film: vertical runs ≈ 1.2 m wide
      rN(P * vec3(0.5, 0.25, 0.5) + 19.0),                                    // Trentepohlia patches ≈ 2 m
      rN2v(vec2((P.x + P.z) * 0.55, P.y * 0.045 + (P.x - P.z) * 0.02)),       // tufa curtains under the lips
      rN2v(vec2((P.x + P.z) * 0.2 + 13.0, P.y * 0.012 + 3.0)));                 // 2–5 m macro water-stain curtains
  }
}
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D tLimeA, tLimeN, tMossA, tWetA, tWetN, tCrustA;
uniform vec4 uCoast;              // v11n: x deep recesses, y crest moon rim, z tide crust + lichen, w macro value (1 = on)
uniform sampler2D tStrata;
uniform float uStrataMin, uStrataBins;
uniform sampler2D tTerrain;
uniform float uHasTerrain;
uniform vec4 uMapBounds;          // minX, minZ, 1/(maxX-minX), 1/(maxZ-minZ)
uniform vec3 uLimeGrade;
uniform float uSide;              // 1 in the water's side renders: cheap path
uniform vec4 uWave;
uniform vec4 uRockWet;          // water.js: x wet line above the sea (m), y last splash 0..1, zw its x, z
uniform float uTime;
uniform vec4 uPoolA[3];           // tide pools: centre x, z, half axes rx, rz
uniform vec4 uPoolB[3];           //             cos yaw, sin yaw, water level, basin floor
uniform vec4 uCob[3];             // sea-worn cobbles: centre x, z, plan radius, top y
uniform vec3 uKeyDir, uKeyColor;  // toward the sun / moon
uniform float uKeyIntensity, uNight;
uniform vec3 uGoldWarm;            // low-sun warm bounce gain, warm rim gain, on (v8 golden cohesion)
uniform vec4 uGroup;              // v9 value grouping: shade detail, cavities, dry gloss, distance (1 = on)
uniform float uNightHemi;         // the dark fill reference's luminance (nightHemiLuminance below)
uniform vec4 uDress;              // weathering, quiet zones, softer light, night light (1 = on; A/B switches)
uniform vec4 uFacet;              // v9 r2 fracture facets: x strength, y open joints, z lit edges, w plane flattening (1 = on)
uniform vec4 uRockDbg;            // DEBUG (0 = off): x no specular, y no normal relief, z no occlusion, w flat grey albedo
varying vec3 vRockP;
varying vec3 vRockN;
varying vec4 vRock;
varying vec4 vRockM;
varying vec4 vRockD;
varying vec4 vRockE;
${NOISE}
float rH2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rN2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rH2(i), rH2(i + vec2(1, 0)), f.x), mix(rH2(i + vec2(0, 1)), rH2(i + vec2(1, 1)), f.x), f.y);
}
// rN with its analytic gradient (Quilez): (value, d/dx, d/dy, d/dz) in noise units — the moss cushions'
// relief without extra taps
vec4 rNd(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = rH(i), b = rH(i + vec3(1,0,0)), c = rH(i + vec3(0,1,0)), d = rH(i + vec3(1,1,0));
  float e = rH(i + vec3(0,0,1)), g = rH(i + vec3(1,0,1)), h = rH(i + vec3(0,1,1)), k = rH(i + vec3(1,1,1));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = -a + b + c - d + e - g - h + k;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}

// strata coordinate — identical to rocks-sdf.js strataCoord()
float strataS(vec3 p) {
  return p.y + ${DIP.toFixed(6)} * p.x + 0.8 * sin(0.029 * p.x + 1.3) * cos(0.023 * p.z - 0.4) + 0.35 * sin(0.061 * p.z + 0.017 * p.x);
}

// Biplanar mapping: the two dominant axis projections with explicit gradients (safe inside branches;
// the world-position derivatives are taken once, in uniform control flow). Projection planes: x → (z, y),
// y → (x, z), z → (x, y + dip·x) so the scan's bedding cracks follow the 8° dip on faces looking along z.
struct Bi { vec2 a, b, ax, ay, bx, by, w; int ia, ib; };
vec2 bpUV(int i, vec3 q) { return i == 0 ? q.zy : (i == 1 ? q.xz : vec2(q.x, q.y + ${DIP.toFixed(6)} * q.x)); }
float bpC(int i, vec3 v) { return i == 0 ? v.x : (i == 1 ? v.y : v.z); }
Bi bpSetup(vec3 p, vec3 dpx, vec3 dpy, vec3 n, float s, vec2 off) {
  Bi t;
  vec3 an = abs(n);
  if (an.x >= an.y && an.x >= an.z) { t.ia = 0; t.ib = an.y >= an.z ? 1 : 2; }
  else if (an.y >= an.z) { t.ia = 1; t.ib = an.x >= an.z ? 0 : 2; }
  else { t.ia = 2; t.ib = an.x >= an.y ? 0 : 1; }
  vec3 q = p * s, qx = dpx * s, qy = dpy * s;
  t.a = bpUV(t.ia, q) + off; t.ax = bpUV(t.ia, qx); t.ay = bpUV(t.ia, qy);
  t.b = bpUV(t.ib, q) - off.yx; t.bx = bpUV(t.ib, qx); t.by = bpUV(t.ib, qy);
  // Quilez: the median weight reaches 0 where the median / minor axes swap, so there is no seam
  vec2 w = clamp((vec2(bpC(t.ia, an), bpC(t.ib, an)) - 0.5773) / (1.0 - 0.5773), 0.0, 1.0);
  // a sharp blend (w⁴): a wide one cross-fades two projections of the scan into smeared, doubled bands on
  // the 30–60° faces of the walls
  w = w * w; w = w * w;
  w.y *= step(0.02 * w.x, w.y);      // (a 2 % share is invisible: skip its fetch)
  t.w = w / (w.x + w.y);
  return t;
}
// The median projection carries weight only near the diagonals between two axes (about a quarter of the
// normals); everywhere else its weight is exactly 0 and its fetch is skipped (the gradients are explicit,
// so the branch is safe).
vec4 bpTex(sampler2D tex, Bi t) {
  vec4 c = textureGrad(tex, t.a, t.ax, t.ay);
  if (t.w.y > 0.0) c = c * t.w.x + textureGrad(tex, t.b, t.bx, t.by) * t.w.y;
  return c;
}
// whiteout-blended tangent normal of one projection, back to world space (Golus)
vec3 bpAxisN(vec3 tn, vec3 n, int i) {
  if (i == 0) { tn = vec3(tn.xy + n.zy, abs(tn.z) * n.x); return tn.zyx; }
  if (i == 1) { tn = vec3(tn.xy + n.xz, abs(tn.z) * n.y); return tn.xzy; }
  return vec3(tn.xy + n.xy, abs(tn.z) * n.z);
}
vec3 bpN(sampler2D tex, Bi t, vec3 n, float strength) {
  vec3 ta = textureGrad(tex, t.a, t.ax, t.ay).xyz * 2.0 - 1.0;
  ta.xy *= strength;
  vec3 wn = bpAxisN(ta, n, t.ia);
  if (t.w.y > 0.0) {
    vec3 tb = textureGrad(tex, t.b, t.bx, t.by).xyz * 2.0 - 1.0;
    tb.xy *= strength;
    wn = wn * t.w.x + bpAxisN(tb, n, t.ib) * t.w.y;
  }
  return normalize(wn);
}
float canopyMask(vec3 P, vec3 N0) { return smoothstep(0.55, 0.85, N0.y) * step(28.0, P.y) * step(P.z, -10.0); }
// v11n: the cove_coast set's normal map packs (x, y) in RG and the scanned roughness in B: z is rebuilt
vec3 bpPackN(vec3 c, float strength) { vec2 xy = c.xy * 2.0 - 1.0; return vec3(xy * strength, sqrt(max(1.0 - dot(xy, xy), 0.04))); }
vec3 bpNP(sampler2D tex, Bi t, vec3 n, float strength, out float rgh) {
  vec3 ca = textureGrad(tex, t.a, t.ax, t.ay).xyz;
  vec3 wn = bpAxisN(bpPackN(ca, strength), n, t.ia);
  rgh = ca.z;
  if (t.w.y > 0.0) {
    vec3 cb = textureGrad(tex, t.b, t.bx, t.by).xyz;
    wn = wn * t.w.x + bpAxisN(bpPackN(cb, strength), n, t.ib) * t.w.y;
    rgh = rgh * t.w.x + cb.z * t.w.y;
  }
  return normalize(wn);
}
// ---- v9 r2 FRACTURE FACETS: a 3D cellular field (2×2×2 cells) whose cells cut the rock's surface into flat,
// tilted planes with crisp joints between them — weathered limestone breaks along joints and beds into
// planes, where the meshed SDF (and its sky fill) shades as one soft, melted lump.
vec3 rH3(vec3 p) { return vec3(rH(p), rH(p + 17.31), rH(p + 41.73)); }
// nearest / second-nearest seed (offsets from x, cell units) and their cell ids. Seeds jitter within the middle
// half of their cell, so the nearest one always lies in the 2×2×2 block on x's side of each cell centre (8
// cells, not 27: a third of the cost; the second-nearest is approximate, which only moves a joint's width)
void rCells(vec3 x, out vec3 o1, out vec3 o2, out vec3 c1, out vec3 c2) {
  vec3 ip = floor(x), fp = fract(x), b = step(0.5, fp) - 1.0;
  float d1 = 9.0, d2 = 9.0;
  o1 = vec3(0.0); o2 = vec3(0.0); c1 = ip; c2 = ip;
  for (int k = 0; k <= 1; k++) for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
    vec3 g = b + vec3(float(i), float(j), float(k));
    vec3 o = g + 0.25 + 0.5 * rH3(ip + g) - fp;
    float d = dot(o, o);
    if (d < d1) { d2 = d1; o2 = o1; c2 = c1; d1 = d; o1 = o; c1 = ip + g; }
    else if (d < d2) { d2 = d; o2 = o; c2 = ip + g; }
  }
}
// one facet's plane normal: the smooth normal extrapolated to the facet's seed along the surface (screen
// derivatives; so the facet is ONE plane rather than a patch of the rounded lump), then tilted per cell
// (a joint-bounded block weathers back at its own angle; tilts lean toward the bed faces: up / down)
vec3 rFacetN(vec3 N0, vec3 O, mat2 inv, vec3 dPx, vec3 dPy, vec3 dNx, vec3 dNy, vec3 cid, float flatK, float amp) {
  vec2 c = inv * vec2(dot(O, dPx), dot(O, dPy));
  vec3 dN = c.x * dNx + c.y * dNy;
  float l = length(dN);
  dN *= min(1.0, 0.3 / max(l, 1e-4));
  vec3 Nc = normalize(N0 + dN * flatK);
  vec3 r = rH3(cid * 1.37 + 5.1) * 2.0 - 1.0;
  r.y *= 1.35;
  vec3 t = r - Nc * dot(r, Nc);
  return normalize(Nc + t * (0.2 + 0.45 * rH(cid + 3.3)) * amp);
}
`;

const FRAG_ALBEDO = /* glsl */ `
vec3 rockWN;
float rockRough;
float rockMicroAO;
float rockPool;      // 0..1: still tide-pool water covers this point (a flat mirror: no crevice occlusion)
vec3 rockBounce;     // tint of the ambient light: undersides above the bay see the water, not the sand
float rockAbove;     // metres above the beach / the sea under this point (only below 5 m with the beach map; else 99)
float rockQuiet = 0.0;  // 0..1: a quiet zone (weathering below) — its direct light is softened in FRAG_AO
// The NIGHT-LIGHT weight (uDress.w): the darkness term uNight (full at the blue-hour anchor), or any dusk in
// which the key is too weak to model the rock and the sky fill has fallen below its dark level (the early
// blue hour, 0.62–0.74: the hemisphere is ~⅓ of the anchor's lifted one) — so the night-light terms are already
// in when the arch would otherwise crush. rockLift scales the ambient back up toward that level (1 elsewhere).
float rockNightW = 0.0;
float rockLift = 1.0;
float rockLedge = 0.0;  // 0..1: the telescope ledge (FRAG_AO greys the bay's cyan fill on it)
float rockDetail = 1.0; // v9: the scan's value detail still in the albedo (FRAG_AO divides it out in shade)
vec3 rockSN;            // v9 r2: the STRUCTURAL normal (world): the smooth mesh normal broken into the fracture facets; the fills see it
float rockEdge = 0.0;   // v9 r2: 0..1 a convex, chipped facet edge (FRAG_AO: it catches the key)
float rockFillN = 0.6;  // v11n: the structural normal's share in the fills' normal (the rest is the scan's relief)
{
  float hemiL = 0.0;
  #if NUM_HEMI_LIGHTS > 0
    hemiL = dot(hemisphereLights[0].skyColor, vec3(0.2126, 0.7152, 0.0722));
  #endif
  float dusk = (1.0 - smoothstep(0.25, 0.8, uKeyIntensity)) * uDress.w;
  rockNightW = max(uNight, dusk * smoothstep(0.0, 0.4, 1.0 - hemiL / uNightHemi)) * uDress.w;
  rockLift = 1.0 + dusk * clamp(uNightHemi / max(hemiL, 1e-4) - 1.0, 0.0, 0.6);
}
{
  vec3 P = vRockP;
  vec3 dPx = dFdx(P), dPy = dFdy(P);
  vec3 N0 = normalize(vRockN);
  vec3 dNx = dFdx(N0), dNy = dFdy(N0);
  float dist = length(P - cameraPosition);
  // (v11n: the fills see 65 % of the scan's relief on the focus rock, settling back to 40 % on the far walls)
  rockFillN = mix(0.6, mix(0.35, 0.6, smoothstep(25.0, 50.0, dist)), uCoast.x);
  float sky = vRock.y, sunExp = vRock.z, drip = vRock.w;
  float mac = vRockM.x, grey = vRockM.y, stain = vRockM.z, mossN = vRockM.w;
  bool cheap = uSide > 0.5;
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  rockPool = 0.0;
  rockBounce = vec3(1.0);
  rockAbove = 99.0;
  float microAO = 1.0;

  // the beach under / beside this point (env.maps.terrainHeight): rock standing on dry sand is never
  // wetted by the sea; without the map, everything low counts as sea-side. Only low rock can touch it.
  float th = -1.0;
  if (uHasTerrain > 0.5 && P.y < 5.0) th = texture(tTerrain, (P.xz - uMapBounds.xy) * uMapBounds.zw).r;
  float seaSide = 1.0 - smoothstep(0.1, 0.35, th);
  if (th > -0.5) rockAbove = P.y - max(th, 0.0);
  // undersides above the bay (the arch's soffit: seaward of z ≈ −8, left of the right leg's beach) are
  // lit by the water below them (dark, cool), not by sunlit sand
  float down = smoothstep(-0.25, -0.75, N0.y);
  rockBounce = mix(vec3(1.0), vec3(0.8, 0.93, 1.06), down * smoothstep(-4.0, -12.0, P.z) * (1.0 - smoothstep(20.0, 28.0, P.x)));

  // ---- dry limestone
  // (v11n: the stratified sea-cliff scan at 2.6 m — its thin beds, open fractures and chipped ledges; relief × 1.3)
  // (Part P, painterly: the high walls and the lintel (seen at 25–40 m, the secondary rock) take the same scan at twice
  // the size, so their beds read as broad bands, not as a wall of small blocks; a two-fetch blend over 8–13 m only)
  float hiW = uCoast.w * smoothstep(8.0, 13.0, P.y);
  Bi bA = bpSetup(P, dPx, dPy, N0, 1.0 / 2.6, vec2(0.0));
  vec3 scan = vec3(0.2343);
  float scanR = 0.82, dumR;
  vec3 wn = N0;
  if (hiW < 1.0) {
    scan = bpTex(tLimeA, bA).rgb;
    if (!cheap) wn = bpNP(tLimeN, bA, N0, 1.3, scanR);
  }
  if (hiW > 0.0) {
    Bi bH = bpSetup(P, dPx, dPy, N0, 1.0 / 5.2, vec2(0.29, 0.47));
    float rHi = 0.82;
    vec3 wnH = cheap ? N0 : bpNP(tLimeN, bH, N0, 1.1, rHi);
    scan = mix(scan, bpTex(tLimeA, bH).rgb, hiW);
    wn = normalize(mix(wn, wnH, hiW));
    scanR = mix(scanR, rHi, hiW);
  }
  float scanL = dot(scan, LUM);
  // the scan's swirls read as marble or agate at this scale: halve its hue variance and cut its value
  // contrast around its mean (linear 0.344, 0.220, 0.116; luminance 0.234) — more on undersides, where a
  // cliff-face scan projected on a curved roof turns into wood grain
  float soffit = smoothstep(-0.3, -0.75, N0.y);
  const vec3 SCAN_MEAN = vec3(0.344, 0.22, 0.116);
  vec3 chroma = mix(SCAN_MEAN / 0.2343, scan / max(scanL, 1e-3), 0.5);
  // (v11h: 0.55 → 0.82 of the scan's contrast — the grain, pits and cracks of the photobashed set are the point)
  // (v11n: 0.82 → 1.1 of the scan's contrast with uCoast.w — at blue-hour values a 0.82 scan read as a flat skin)
  float scanK = mix(0.82, 1.1, uCoast.w);
  scan = chroma * max(0.2343 + (scanL - 0.2343) * mix(scanK, 0.42, soffit), 0.02);
  rockDetail = clamp((0.2343 + (scanL - 0.2343) * mix(scanK, 0.42, soffit)) / 0.2343, 0.45, 1.9);
  vec3 alb = scan * uLimeGrade;
  // karst limestone is cream-grey with orange only in its stains: hold the scan's saturation back
  alb = mix(alb, vec3(dot(alb, LUM)) * vec3(1.04, 1.0, 0.93), 0.45);
  // the telescope ledge (the storytelling rock, ≈ 18 m): a second, finer octave of the same scan (1.4 m
  // tile: 0.15–0.3 m cracks and joints) in value and relief, so its faces read crisp rather than soft
  vec2 tl = P.xz - vec2(-9.4, 0.3);
  float ledgeW = (1.0 - smoothstep(4.6, 5.6, length(tl))) * step(0.3, P.y) * (1.0 - smoothstep(18.0, 24.0, dist));
  rockLedge = ledgeW;
  if (!cheap && ledgeW > 0.01) {
    Bi bD = bpSetup(P, dPx, dPy, N0, 1.0 / 1.1, vec2(0.37, 0.71));
    float dL = dot(bpTex(tLimeA, bD).rgb, LUM);
    alb *= mix(1.0, clamp(dL / 0.2343, 0.55, 1.45), 0.45 * ledgeW);
    rockDetail *= mix(1.0, clamp(dL / 0.2343, 0.55, 1.45), 0.45 * ledgeW);
    wn = normalize(wn + (bpNP(tLimeN, bD, N0, 1.2, dumR) - N0) * 0.7 * ledgeW);
  }
  // (v7 fix) the right leg's sunlit, steep faces (≈ 30–40 m): at the 5.75 m tile alone their texture read as
  // soft vertical smears (the curtains' stretched noise had nothing finer over it) — a second octave of the
  // same scan at 1.6 m in value and relief gives them grain
  float rightW = smoothstep(13.0, 16.0, P.x) * (1.0 - smoothstep(42.0, 52.0, dist)) * (1.0 - smoothstep(0.55, 0.8, abs(N0.y)));
  if (!cheap && rightW > 0.01) {
    Bi bR = bpSetup(P, dPx, dPy, N0, 1.0 / 1.15, vec2(0.61, 0.23));
    float dR = dot(bpTex(tLimeA, bR).rgb, LUM);
    alb *= mix(1.0, clamp(dR / 0.2343, 0.55, 1.45), 0.55 * rightW);
    rockDetail *= mix(1.0, clamp(dR / 0.2343, 0.55, 1.45), 0.55 * rightW);
    wn = normalize(wn + (bpNP(tLimeN, bR, N0, 1.2, dumR) - N0) * 0.8 * rightW);
  }

  // ---- macro drift: value ±12 %, cream-grey ↔ warm ochre over 17–25 m (per vertex)
  alb = mix(alb, vec3(dot(alb, LUM)) * vec3(1.05, 1.0, 0.94), 0.35 * grey);
  alb *= 0.88 + 0.24 * mac;
  // (v11n, uCoast.w) LARGE-SCALE VALUE: real sea cliffs read as a few big value masses (darker weathered bands,
  // paler fresh scars) — ±18 % more over the 9–12 m zone noise and the 17–25 m drift (per vertex: free), which also
  // breaks the 2.6 m tile's repetition on the big walls (a coarse-mip fetch of the scan at 11 m was dropped for the budget)
  alb *= mix(1.0, (0.8 + 0.4 * vRockD.y) * (0.9 + 0.2 * mac), uCoast.w);

  // ---- bedding: per-bed tone + a fine dark seam at each joint (the same planes the SDF carved), dipping
  // 8°. Beds only show where a face cuts across them; on flat roofs and tops the same bed runs on.
  float s = strataS(P);
  float bin = clamp(floor((s - uStrataMin) / ${STRATA_BIN.toFixed(4)}), 0.0, uStrataBins - 1.0);
  vec4 bed = texelFetch(tStrata, ivec2(int(bin), 0), 0);
  float hard = bed.z, hue = bed.w;
  float cut = smoothstep(0.4, 0.7, 1.0 - abs(N0.y));
  alb *= mix(1.0, mix(0.86, 1.1, hard) * (0.95 + 0.1 * hue), 0.4 + 0.6 * cut);
  alb = mix(alb, alb * vec3(1.05, 0.99, 0.9), 0.5 * step(0.72, hue));    // a few warmer beds
  float seamW = max(fwidth(s) * 1.2, 0.035);
  float seam = 1.0 - smoothstep(0.0, seamW, min(s - bed.x, bed.y - s));
  alb *= 1.0 - 0.34 * seam * cut * (1.0 - smoothstep(30.0, 90.0, dist));

  // ---- iron stains (10–15 %): vertical runs and patches, mostly mid-height (per vertex); inside the cove
  // about a third fewer, so the films and tufa carry the variation there
  stain *= mix(1.0, smoothstep(0.3, 0.5, vRockD.w), uDress.x);
  alb = mix(alb, vec3(0.36, 0.17, 0.075) * (0.7 + 0.5 * mac), stain * 0.5);

  // ---- biofilm streaks: dark runs down from lips / ledges (baked drip) and on long-shaded faces
  float streakN = rN2(vec2((P.x + P.z) * 1.7, P.y * 0.09 + (P.x - P.z) * 0.05));
  float streak = smoothstep(0.42, 0.78, streakN) * clamp(drip * 1.4 + (1.0 - sunExp) * 0.35 * (1.0 - abs(N0.y)), 0.0, 1.0);
  alb = mix(alb, vec3(0.0685, 0.063, 0.0578) * 1.45, streak * 0.62);

  // ---- solution pockets: small dark cups pitting the steep faces (≈ 0.2–0.5 m, rock within 18 m — beyond
  // that a cup is under 6 px) — the coral scan's pits read at 2.4 m as a mask (two fetches; cheaper than a
  // 3D noise here)
  if (!cheap && dist < 18.0 && abs(N0.y) < 0.75) {
    float pk = dot(bpTex(tWetA, bpSetup(P, dPx, dPy, N0, 1.0 / 2.4, vec2(0.31, 0.62))).rgb, LUM);
    float pocket = smoothstep(0.17, 0.08, pk) * (1.0 - smoothstep(0.45, 0.75, abs(N0.y))) * (1.0 - smoothstep(12.0, 18.0, dist));
    alb *= 1.0 - 0.5 * pocket;
    microAO *= 1.0 - 0.35 * pocket;
  }

  // ---- undersides: overhang soffits carry grey-black biofilm and see only the bay — a dark repoussoir
  alb = mix(alb, vec3(dot(alb, LUM)) * vec3(0.95, 0.97, 1.0) * 0.82, down * 0.35);

  // ---- sun bleaching: long-exposed faces go paler and greyer
  float bleach = smoothstep(0.35, 0.9, sunExp);
  alb = mix(alb, vec3(dot(alb, vec3(0.3333))) * vec3(1.16, 1.12, 1.05), bleach * 0.3);

  // ---- damp shade + moss (low on the walls, in the alcove, on shaded ledges and shelves)
  float damp = (1.0 - sunExp) * (1.0 - smoothstep(2.5, 9.0, P.y)) * smoothstep(-0.2, 0.8, P.y) * (0.55 + 0.45 * (1.0 - sky));
  damp = max(damp, smoothstep(0.55, 0.9, N0.y) * (1.0 - sunExp) * smoothstep(0.2, 1.2, P.y) * (1.0 - smoothstep(14.0, 22.0, P.y)));
  // low, flat, splashed tops (the shelf, boulder tops near the swash) stay damp rather than glossy-wet
  damp = max(damp, (1.0 - smoothstep(0.35, 1.3, P.y)) * smoothstep(0.5, 0.85, N0.y) * 0.8 * seaSide);
  // the telescope ledge's treads: up-facing steps hold moss (ART_BIBLE §4) — the landward steps above the
  // reach of the spray; the bench under the tripod (y > 2.9) stays bare stone
  // (broken by a 0.1–0.4 m noise, ≈ 40 % gaps: one even strip along a lip reads as tape)
  float tread = smoothstep(0.6, 0.85, N0.y) * (1.0 - smoothstep(4.5, 5.5, length(tl))) * step(0.6, P.y) * step(P.y, 2.9);
  if (tread > 0.01) tread *= smoothstep(0.42, 0.56, rN(P * vec3(3.2, 5.0, 3.2) + 4.1)) * (0.75 + 0.25 * rN(P * 7.3));
  damp = max(damp, tread * 0.95);
  // salt spray kills moss: rock standing in the sea carries patches of black biofilm low down instead
  // and nothing grows on stones lying out on the hot, dry beach
  float spray = seaSide * (1.0 - smoothstep(2.6, 4.2, P.y)) * (1.0 - tread * smoothstep(1.0, 1.6, P.y) * smoothstep(-1.0, 1.5, tl.y));
  float onDrySand = smoothstep(0.3, 0.6, th) * (1.0 - smoothstep(2.0, 3.0, P.y - th));
  // ---- weathering masks (v6; per vertex: VERT_BODY). uDress.x switches it for A/B
  float dCove = uDress.x;
  float dMoist = vRockD.x, dZone = vRockD.y;
  float dUp = smoothstep(0.35, 0.8, N0.y);
  // the low-wall damp moss stays off steep faces (it smudged there at 30–50 m) except along the drip lines
  float mossSteep = mix(1.0, mix(0.35, 1.0, max(dUp, smoothstep(0.35, 0.75, drip))), dCove);
  float moss = smoothstep(0.42, 0.7, damp + 0.45 * (mossN - 0.5)) * (1.0 - smoothstep(60.0, 120.0, dist)) * (1.0 - spray) * (1.0 - onDrySand) * mossSteep;
  // moss CUSHIONS (v6d): ≈ 0.6 m clumps of ≈ 0.2 m cushions — a value noise with its analytic gradient, so the
  // cushion field breaks the moss edges into cushions and (after the weathering) gives the mat its relief and
  // value: dark gaps and cores, light up-facing tops, thin dry rims. mossH = height 0..1, mossG = its world
  // gradient (m/m), mossCore = how deep inside a patch
  float mossH = 0.5, mossCore = 0.0;
  vec3 mossG = vec3(0.0);
  // the RIGHT SHOULDER's west face (x ≈ 19.5–22, z −19…−5, seen at 33–42 m): two damp seeps running from
  // its bedding joints down the shaded lower face (art-directed: the face had no water history at all), with
  // moss along their fringes and in its crevices, and lichen crusts on the face between them (below)
  float rsF = smoothstep(17.5, 19.0, P.x) * (1.0 - smoothstep(24.0, 26.0, P.x)) * smoothstep(-21.0, -18.5, P.z)
    * (1.0 - smoothstep(-4.5, -2.5, P.z)) * (1.0 - smoothstep(9.0, 10.5, P.y)) * dCove;
  float seep = 0.0, seepCore = 0.0, seepHalo = 0.0;
  if (rsF > 0.01) {
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      float z0 = i == 0 ? -9.7 : -14.3, top = i == 0 ? 8.3 : 6.9;
      // a wandering line, widening as it runs down (0.3 m at its joint, ≈ 0.8 m at the foot)
      float c = z0 + 0.3 * sin(P.y * 0.8 + fi * 2.1) + 0.12 * sin(P.y * 2.3 + fi * 4.0);
      float wd = 0.3 + 0.075 * max(top - P.y, 0.0);
      float e = abs(P.z - c) + wd * 0.5 * (rN2(vec2(P.z * 2.4 + fi * 7.0, P.y * 0.8)) - 0.5);
      float run = smoothstep(top + 0.2, top - 1.0, P.y) * smoothstep(0.2, 0.9, P.y) * (0.75 + 0.25 * sin(P.y * 1.7 + fi));
      seep = max(seep, (1.0 - smoothstep(wd * 0.5, wd, e)) * run);
      seepCore = max(seepCore, (1.0 - smoothstep(0.0, wd * 0.3, e)) * run);
      seepHalo = max(seepHalo, (1.0 - smoothstep(wd, wd * 2.0, e)) * smoothstep(top, top - 2.5, P.y) * smoothstep(0.4, 1.4, P.y));
    }
    seep *= rsF; seepCore *= rsF; seepHalo *= rsF * (1.0 - seep);
  }
  if (dCove > 0.0) {
    // moss: up-facing ledges and lips up to the lintel, cavities and the wet feet of drip lines. Beyond
    // 32–40 m only the ledge mask (cavity / drip-foot moss turned to smudges there); the 0.4 m break-up
    // keeps the edges crisp near the camera
    float far40 = smoothstep(32.0, 40.0, dist);
    float mLedge = dUp * smoothstep(0.1, 0.45, dMoist) * (1.0 - smoothstep(26.0, 34.0, P.y));
    float mCav = smoothstep(0.6, 0.9, vRock.x) * smoothstep(0.25, 0.6, dMoist) * smoothstep(0.0, 0.4, N0.y) * (1.0 - far40);
    float mDrip = smoothstep(0.35, 0.75, drip) * smoothstep(0.3, 0.7, dMoist) * smoothstep(0.45, 0.7, mossN) * (1.0 - far40);
    // moss FIELDS: 1.5–3 m patches over the shaded faces that are not overhangs and not bone-dry (the left
    // wall's broad face and mid ledges, which no day sun reaches; the right shoulder's shaded face) — the area
    // that makes a weathered wall read at 30–50 m (≈ 25–35 % of those faces).
    // Their 3.3 m noise (vRockD.w) is the iron / lichen one inverted, so moss, stains and lichen never overlap.
    float mField = (1.0 - smoothstep(0.36, 0.48, vRockD.w)) * smoothstep(-0.05, 0.25, dMoist) * (1.0 - smoothstep(0.45, 0.75, sunExp))
      * smoothstep(-0.3, 0.05, N0.y) * smoothstep(1.8, 3.5, P.y) * (1.0 - smoothstep(20.0, 27.0, P.y))
      * smoothstep(8.0, 12.0, dist) * (1.0 - smoothstep(55.0, 75.0, dist));
    // (fields keep to niches: on smooth, open steep faces they are thinner — there they read as painted washes)
    mField *= mix(0.85, 1.0, max(dUp, smoothstep(0.3, 0.65, vRock.x)));
    // the right shoulder: moss in its crevices and along the seeps' damp fringes
    float mRs = rsF * max(smoothstep(0.45, 0.8, vRock.x) * smoothstep(1.2, 2.2, P.y), seepHalo * 0.9);
    float m = max(max(max(mLedge, mCav * 0.8), max(mDrip * 0.45, mField * 0.85)), mRs) + 0.5 * (mossN - 0.5) + 0.3 * (dZone - 0.5);
    // the cushion field (two value noises with gradients) wherever moss may be, within 70 m; the finer octave
    // only where a 0.2 m cushion spans >= ~4 px. It moves the edge, so the patches end in lobes of cushions.
    // (v6e: also over the low-wall damp moss, which was one unbroken, flat-valued mat on the low lips: the
    // cushions give it its value structure, and their deepest gaps open it to bare rock)
    if (!cheap && dist < 70.0 && (m > 0.15 || moss > 0.1)) {
      vec4 c1 = rNd(P * 1.7 + 4.3);
      float fp = max(length(dPx), length(dPy));
      float fine = 1.0 - smoothstep(0.035, 0.07, fp);
      vec4 c2 = fine > 0.0 ? rNd(P * 5.3 - 1.7) : vec4(0.5, 0.0, 0.0, 0.0);
      // (value noise spans ≈ 0.3–0.7: stretched ×2.2 so cushions and gaps actually separate)
      mossH = clamp(0.5 + 2.2 * (0.6 * c1.x + 0.4 * mix(0.5, c2.x, fine) - 0.5), 0.0, 1.0);
      mossG = 0.13 * 1.7 * c1.yzw + 0.05 * 5.3 * fine * c2.yzw;
      m += 0.42 * (mossH - 0.5);
      moss *= smoothstep(0.15, 0.4, mossH);
    }
    mossCore = smoothstep(0.62, 0.95, m);
    m = smoothstep(0.42, 0.6, m) * (1.0 - spray) * (1.0 - onDrySand) * (1.0 - smoothstep(70.0, 130.0, dist));
    // on the telescope ledge the lip moss is broken too (≈ 40 % gaps, 0.1–0.4 m): an even strip read as tape
    if (ledgeW > 0.01 && m > 0.01) m *= mix(1.0, smoothstep(0.42, 0.56, rN(P * vec3(3.2, 5.0, 3.2) + 4.1)), ledgeW);
    moss = max(moss, m * dCove);
  }
  alb = mix(alb, alb * vec3(0.55, 0.56, 0.56), spray * smoothstep(0.35, 0.7, mossN) * 0.5);
  // (v9: dry limestone is chalky, 0.84 → 0.9 base: its broad grazing sheen read as plastic; wet stays glossy)
  float roughness = mix(0.84, 0.9, uGroup.z) + 0.08 * mac;
  roughness = clamp(roughness + 0.6 * (scanR - 0.82), 0.62, 1.0);   // (v11n) the scan's own roughness: smoother worn faces, rough fractures
  if (moss > 0.01) {
    // the moss scan: a 2 m tile within 32 m, a 5 m tile beyond 40 m (a 2 m tile is ≤ 25 px there and went
    // to a flat mean colour, which read as a painted wash on the walls at 30–60 m); the mean beyond 75 m
    float mossFar = smoothstep(32.0, 40.0, dist);
    vec3 mA = vec3(0.165, 0.158, 0.103);
    if (!cheap && dist < 80.0) mA = mix(bpTex(tMossA, bpSetup(P, dPx, dPy, N0, mix(0.5, 0.2, mossFar), vec2(0.21, 0.83))).rgb, mA, smoothstep(65.0, 80.0, dist));
    alb = mix(alb, mA * vec3(0.95, 1.08, 0.86), moss * 0.85);
    wn = normalize(mix(wn, N0, moss * 0.4));          // a moss mat softens the relief
    roughness = mix(roughness, 0.68, moss);
  }
  alb *= 1.0 - 0.26 * damp;                       // damp rock is darker…
  roughness = mix(roughness, 0.7, damp * 0.6);    // …and a little glossier

  // ---- weathering (v6): life and water decide the surface, in GROUPS — a damp, filmed, quiet base, a
  // stained middle and a dry, bleached, lichened crown that keeps the scan's crisp detail as the accent
  // (Phang Nga / Faroe cliff zonation). Target in frame: ≈ 55 % bare banded limestone, 20 % films /
  // stains / tufa, 12 % moss, 5 % lichen. Noise is per vertex (vRockD / vRockE) except the two
  // sub-metre break-ups, which are distance-gated and skipped in the side passes.
  if (dCove > 0.0) {
    // moss is never one green: yellow-green where it gets light, deep green in shade, olive-brown where
    // it dries out between rains (1–3 m patches); its value stays near the rock beside it (velvet, not
    // a dark smear)
    // (display saturation ≈ 0.15–0.25: it must read as green at 30 m, not as grey rock; the ledge's tread
    // moss, seen at 18 m in the full key, keeps ≈ 0.6 of that chroma)
    vec3 mTint = mix(vec3(1.2, 1.32, 0.42), vec3(0.95, 1.12, 0.3), 1.0 - sunExp);
    mTint = mix(mTint, vec3(1.08, 0.96, 0.55), smoothstep(0.62, 0.85, vRockD.z) * 0.8);
    alb = mix(alb, vec3(dot(alb, LUM)) * mix(mTint, vec3(1.0), 0.4 * max(tread, ledgeW)) * 1.25, moss * dCove);
    // seep films: grey-olive algae in vertical, crisp runs down damp sheltered faces, biased to the drips
    float film = smoothstep(0.5, 0.75, dMoist) * (1.0 - abs(N0.y) * 0.6) * (1.0 - moss)
      * smoothstep(0.55, 0.68, vRockE.x + 0.15 * (vRock.x - 0.5));
    alb = mix(alb, alb * vec3(0.6, 0.68, 0.55), film * 0.6 * dCove);
    // macro water-stain curtains: 2–5 m wide grey "tiger stripes" under the lips of steep damp faces —
    // at 30–50 m they group the wall into big value shapes, which small masks cannot
    float curtain = smoothstep(0.6, 0.74, vRockE.w) * (1.0 - abs(N0.y)) * smoothstep(0.35, 0.65, dMoist) * drip * smoothstep(2.0, 6.0, P.y);
    alb = mix(alb, vec3(dot(alb, LUM)) * vec3(0.93, 0.96, 1.0) * 0.66, curtain * 0.6 * dCove);
    // Trentepohlia: a few rust-orange algae patches in damp shade, low on the walls
    float trent = smoothstep(0.55, 0.8, dMoist) * smoothstep(0.7, 0.84, vRockE.y) * (1.0 - smoothstep(9.0, 14.0, P.y)) * (1.0 - moss);
    alb = mix(alb, vec3(dot(alb, LUM)) * vec3(1.55, 0.95, 0.55), trent * 0.45 * dCove);
    // tufa / flowstone: pale cream curtains under the drip lips, beside the black streaks
    float tufa = smoothstep(0.62, 0.85, vRockE.z) * smoothstep(0.2, 0.6, drip) * smoothstep(0.3, 0.55, dMoist) * (1.0 - abs(N0.y)) * (1.0 - streak) * smoothstep(2.0, 5.0, P.y);
    if (!cheap) alb = mix(alb, vec3(0.43, 0.39, 0.31), tufa * 0.4 * dCove);
    // LICHEN CRUSTS (v6d) on the exposed faces above the spray (within 75 m) — the faces moss avoids: pale
    // grey-green crustose patches 0.4–1.5 m with crisp, lobed edges (two value noises), a few desaturated
    // ochre groups (Caloplaca) on the sunniest ones; and on the right shoulder's shaded lower face, between
    // its seeps, grey-green leprose crust. Value stays near the rock's (a rest area, not a pattern).
    float expo = max(smoothstep(0.3, 0.7, sunExp), smoothstep(0.5, 0.85, sky)) * (1.0 - smoothstep(0.35, 0.65, dMoist))
      * smoothstep(3.0, 5.0, P.y) * (1.0 - down);
    expo = max(expo, rsF * smoothstep(1.4, 2.4, P.y) * (1.0 - smoothstep(7.0, 9.0, P.y)) * 0.6);
    expo *= (1.0 - moss) * (1.0 - seep) * (1.0 - smoothstep(50.0, 75.0, dist));
    float lich = 0.0;
    if (!cheap && expo > 0.01) {
      float l1 = rN(P * vec3(1.1, 1.5, 1.1) + 5.0), l2 = rN(P * 4.3 + 9.0);
      lich = smoothstep(0.55, 0.63, l1 + 0.24 * (l2 - 0.5)) * smoothstep(0.3, 0.6, vRockD.w) * expo;
      vec3 lc = mix(vec3(0.43, 0.45, 0.39), vec3(0.44, 0.37, 0.23), smoothstep(0.62, 0.78, vRockE.y) * smoothstep(0.45, 0.8, sunExp));
      alb = mix(alb, lc * (0.88 + 0.24 * l2), lich * 0.55 * dCove);
      wn = normalize(mix(wn, N0, lich * 0.25));
    }
    // salt bloom: an irregular white crust on the seaward lower faces the spray reaches but the waves do not
    // — GRAINY: crisp 0.1–0.2 m flecks inside the patches (as a soft 1.7 m wash it lit pale, blue-white
    // "ghost" blobs on the telescope ledge's seaward face), and fainter on the ledge, the hero rock
    float saltB = seaSide * smoothstep(1.4, 2.2, P.y) * (1.0 - smoothstep(3.2, 4.8, P.y)) * smoothstep(0.5, 0.75, 1.0 - mossN) * (1.0 - dUp);
    if (!cheap && saltB > 0.01 && dist < 45.0) saltB *= smoothstep(0.55, 0.68, rN(P * vec3(7.0, 11.0, 7.0) + 2.7));
    else saltB *= 0.3;
    alb = mix(alb, vec3(0.6, 0.6, 0.57), saltB * mix(0.35, 0.22, ledgeW) * dCove);
    // the damp foot: a dark band 0.3–0.6 m tall where the inner walls meet the shaded sand
    float foot = (1.0 - smoothstep(0.3, 0.45 + 0.2 * mossN, rockAbove)) * smoothstep(0.1, 0.3, th) * (1.0 - smoothstep(0.4, 0.75, sunExp))
      * (1.0 - dUp * 0.6) * (1.0 - smoothstep(0.45, 0.7, sky)) * smoothstep(10.0, 14.0, dist);
    alb *= 1.0 - 0.2 * foot * dCove;
    roughness = mix(roughness, 0.62, foot * dCove);
    // vertical zonation: the damp, darker, quieter base of the inner walls; the dry, bleached crown
    float zBase = (1.0 - smoothstep(3.5, 9.0, P.y)) * (1.0 - seaSide) * (1.0 - dUp * 0.5) * smoothstep(12.0, 18.0, dist) * dCove;
    alb = mix(alb, vec3(dot(alb, LUM)) * vec3(0.9, 0.97, 0.9) * 0.74, zBase * 0.7);
    float zTop = smoothstep(13.0, 22.0, P.y) * (1.0 - down) * smoothstep(0.3, 0.7, sky) * dCove;
    alb = mix(alb, vec3(dot(alb, LUM)) * vec3(1.04, 1.03, 1.0) * 1.14, zTop * 0.4);
    roughness = mix(roughness, 0.7, film * 0.5);
    // ---- quiet zones: the contrast is GROUPED, not spread evenly. In damp, filmed, mossy, shaded and
    // low zones the scan's value detail is divided out and its relief flattened (more under a low sun,
    // whose grazing light exaggerates the scan), so the eye rests there and the lit, dry, convex faces
    // read as the accents.
    float detail = clamp((0.2343 + (scanL - 0.2343) * mix(scanK, 0.42, soffit)) / 0.2343, 0.45, 1.9);
    // (the foreground stones within 12 m stay the crisp accent: no quiet zones there)
    rockQuiet = clamp(smoothstep(0.4, 0.72, dZone) * 0.3 + dMoist * 0.5 + moss * 0.5 + down * 0.35 + zBase * 0.6, 0.0, 1.0) * smoothstep(9.0, 14.0, dist) * uDress.y;
    // at night the whole wall is quiet: the moonlit fills (FRAG_AO) would otherwise rake every ridge of
    // the scan into bright stripes — the forms carry the light, the scan only a little of it
    // (v11h, blue hour only: the whole wall quiet made every face a smooth, plastic skin — keep a third of the
    // quiet, so the moonlit fills find the cracks and grain, softly)
    // (v11n: a third → an eighth — the fractured scan's cracks and beds ARE the rock now)
    float nightQ = mix(0.32, 0.12, uCoast.x) * rockNightW * smoothstep(9.0, 14.0, dist) * uDress.y;
    float quietK = mix(0.65, 0.3, uCoast.x);   // (v11n: the quiet zones keep more of the fractured scan)
    alb /= mix(1.0, detail, max(rockQuiet * quietK * (1.0 - 0.8 * moss), nightQ));
    rockDetail /= mix(1.0, detail, max(rockQuiet * quietK * (1.0 - 0.8 * moss), nightQ));
    float lowSunQ = (1.0 - smoothstep(0.12, 0.45, uKeyDir.y)) * (1.0 - uNight);
    wn = normalize(mix(wn, N0, min(0.85, max(rockQuiet * mix(0.6, 0.25, uCoast.x) + 0.3 * lowSunQ * uDress.y, nightQ))));
    // the right shoulder's seeps: dark, olive-grey wet films, darkest along their core line, greener low
    // down, a little glossy; the relief under the film softened
    if (seep > 0.01) {
      vec3 sc = vec3(dot(alb, LUM)) * mix(vec3(0.8, 0.86, 0.76), vec3(0.74, 0.86, 0.66), 1.0 - smoothstep(1.5, 4.0, P.y)) * 0.46;
      alb = mix(alb, sc * (1.0 - 0.3 * seepCore), seep * 0.88);
      roughness = mix(roughness, 0.5, seep * 0.75);
      wn = normalize(mix(wn, N0, seep * 0.4));
    }
    // moss cushions: the relief of the cushion field (halved at night and under a low sun: the owner's "not
    // too much light contrast everywhere"), dark gaps between the cushions, darker deep-green cores, lighter
    // yellow-green tops that face the sky, and thin olive-brown rims where the mat dries out
    if (moss > 0.02) {
      vec3 g = mossG - N0 * dot(mossG, N0);
      vec3 wm = normalize(N0 - g * (1.0 - 0.5 * max(rockNightW, lowSunQ)));
      wn = normalize(mix(wn, wm, moss));
      float topF = smoothstep(-0.15, 0.75, wm.y) * (0.6 + 0.4 * smoothstep(0.4, 0.8, mossH));
      float rimF = (1.0 - mossCore) * (1.0 - smoothstep(0.3, 0.9, moss));
      float v = mix(0.62, 1.22, mossH) * mix(1.0, 0.8, mossCore) * (1.0 + 0.18 * topF) * (1.0 + 0.12 * rimF);
      vec3 tint = mix(vec3(1.0), vec3(0.9, 1.06, 0.8), mossCore);
      tint = mix(tint, vec3(1.07, 1.06, 0.82), topF * (1.0 - mossCore) * 0.8);
      tint = mix(tint, vec3(1.1, 1.0, 0.8), rimF * 0.7);
      alb = mix(alb, alb * v * tint, moss);
    }
    // debug view (uDress.x = 2): moss green, films / curtains blue, tufa yellow, Trentepohlia orange,
    // lichen white, salt cyan, damp foot magenta, quiet zones darken the grey
    if (uDress.x > 1.5) {
      alb = vec3(0.18) * (1.0 - 0.6 * rockQuiet);
      alb = mix(alb, vec3(0.05, 0.4, 0.05), moss);
      alb = mix(alb, vec3(0.05, 0.1, 0.45), max(film, curtain));
      alb = mix(alb, vec3(0.5, 0.45, 0.05), tufa);
      alb = mix(alb, vec3(0.6, 0.2, 0.0), trent);
      alb = mix(alb, vec3(0.6), lich * 2.0);
      alb = mix(alb, vec3(0.0, 0.2, 0.9), seep);
      alb = mix(alb, vec3(0.0, 0.5, 0.5), saltB);
      alb = mix(alb, vec3(0.5, 0.0, 0.5), foot);
      // uDress.x = 3: the baked inputs — red moisture, green day-sun exposure, blue sky visibility
      if (uDress.x > 2.5) alb = vec3(dMoist, sunExp, sky) * 0.5;
    }
  }

  alb = max(alb, vec3(0.062, 0.056, 0.048));
  // ---- the wet band: breathes with the swell; salt line above, algae film at the water. Its gloss is
  // broken into patches (pitted rock never holds an even film), so no uniform highlight runs along lips.
  float surf = 0.5 + 0.5 * sin(6.2832 * uWave.x);
  // (v7 fix: the line follows the water's own surge — env.uniforms.uRockWet.x, 0.25–0.7 m — with a ragged
  // 0.3 m fringe above it, and a splash wets a 2–3 m patch up to ≈ 1.5 m for a few seconds after a burst)
  float splashW = uRockWet.y * (1.0 - smoothstep(1.6, 3.0, length(P.xz - uRockWet.zw)));
  float wetTop = max(uRockWet.x + 0.3 + 0.2 * surf * uWave.z, 0.55 + 1.0 * splashW) + 0.25 * (rN2(P.xz * 0.5) - 0.5);
  float wet = (1.0 - smoothstep(wetTop - 0.25, wetTop + 0.2, P.y)) * seaSide;
  // up-facing surfaces drain: only the lowest few cm of a flat top stay glossy
  wet *= mix(1.0, 1.0 - smoothstep(0.08, 0.3, P.y), smoothstep(0.55, 0.85, N0.y));
  float band = (1.0 - smoothstep(1.2, 2.0, P.y)) * seaSide;
  // the band's scan within 40 m (a 1.36 m tile is ≤ 20 px beyond: a plain tint there)
  float bandT = band * (1.0 - smoothstep(30.0, 40.0, dist));
  alb = mix(alb, alb * vec3(0.92, 0.9, 0.82), (band - bandT) * 0.55);
  // pitting on the low rock nearest the camera (beach and shore rock is bio-eroded): the coral scan —
  // the boulders, the cobbles and the sketchbook rock (to 12 m) and the telescope ledge (to 22 m)
  float pitFar = mix(12.0, 22.0, 1.0 - smoothstep(3.6, 4.4, length(P.xz - vec2(-9.4, 0.3))));
  float pit = (1.0 - smoothstep(pitFar - 4.0, pitFar, dist)) * (1.0 - smoothstep(3.6, 4.6, P.y)) * (1.0 - band);
  if (!cheap && (bandT > 0.01 || pit > 0.01)) {
    Bi bW = bpSetup(P, dPx, dPy, N0, 1.0 / 1.36, vec2(0.53, 0.17));
    vec3 cA = bpTex(tWetA, bW).rgb;
    // (v11h: the near stones take the seaside scan's pits and grain much more firmly — relief, value and the
    // pits' own occlusion — and pale crustose lichen and salt crust gather on their up-facing tops, so a beach
    // stone at 6–12 m reads as weathered rock, not a smooth skin)
    wn = normalize(mix(wn, bpN(tWetN, bW, N0, 1.35), bandT * 0.6 + pit * 0.75));
    alb = mix(alb, cA * vec3(0.9, 0.88, 0.82) * 0.82, bandT * 0.55);
    float pkL = dot(cA, LUM) / 0.315;
    alb *= mix(1.0, clamp(pkL, 0.38, 1.3), pit * 0.9);
    microAO *= mix(1.0, clamp(pkL * 1.15, 0.55, 1.0), pit);
    if (pit > 0.01 && N0.y > 0.25) {
      float top = smoothstep(0.25, 0.75, N0.y) * pit;
      float l1 = rN(P * 2.3 + 3.1), l2 = rN(P * 9.0 + 1.7);
      float crust = smoothstep(0.56, 0.66, l1 + 0.3 * (l2 - 0.5)) * top;
      alb = mix(alb, vec3(0.42, 0.44, 0.39) * (0.85 + 0.3 * l2), crust * 0.6);
      float salt = smoothstep(0.62, 0.7, rN(P * 17.0 + 5.0)) * top * 0.5;
      alb = mix(alb, vec3(0.55, 0.55, 0.52), salt * 0.4);
    }
  } else {
    alb = mix(alb, alb * vec3(0.92, 0.9, 0.82), bandT * 0.55);
  }
  if (P.y < 2.4 && seaSide > 0.01) {
    // (a broken line of crisp flecks, ≈ 40 % gaps — not a soft pale stripe)
    float salt = smoothstep(1.3, 1.5, P.y) * (1.0 - smoothstep(1.65, 1.85, P.y)) * smoothstep(0.35, 0.7, rN(P * 2.3)) * seaSide;
    if (!cheap && salt > 0.01) salt *= smoothstep(0.45, 0.6, rN(P * vec3(6.0, 14.0, 6.0) + 8.3));
    alb = mix(alb, vec3(0.62, 0.6, 0.55), salt * 0.45 * (1.0 - wet));
    float algae = (1.0 - smoothstep(0.05, 0.45, P.y)) * smoothstep(-0.6, -0.05, P.y) * seaSide;
    alb = mix(alb, vec3(0.06, 0.075, 0.045), algae * 0.55);
  }
  // ---- v11n (uCoast.z) TIDE CRUST and LICHEN from a photographed crust (cove_crust: pale crustose specks on dark
  // rock, 0.9 m tile): a ragged barnacle band at the high-water line (≈ 0.25–1.3 m above the sea; pale grey-white
  // shells with their dark pits, over the wet band and under the salt line), and on the dry, up-facing tops above
  // the spray grey-green lichen crusts. Within 45 m (a fleck is under ~2 px beyond), not in the side passes.
  if (!cheap && uCoast.z > 0.0 && dist < 45.0) {
    float bandC = seaSide * smoothstep(0.15, 0.4, P.y) * (1.0 - smoothstep(1.0, 1.45, P.y + 0.35 * (rN2(P.xz * 1.3 + P.y) - 0.5)))
      * (1.0 - smoothstep(0.7, 0.92, N0.y));
    float topC = smoothstep(0.35, 0.75, N0.y) * smoothstep(2.4, 3.6, P.y) * (1.0 - spray) * (1.0 - moss) * (1.0 - onDrySand) * (1.0 - canopyMask(P, N0));
    float wC = max(bandC, topC * 0.8) * (1.0 - smoothstep(32.0, 45.0, dist)) * uCoast.z;
    if (wC > 0.01) {
      vec3 cr = bpTex(tCrustA, bpSetup(P, dPx, dPy, N0, mix(1.0 / 0.9, 1.0 / 1.6, topC), vec2(0.17, 0.59))).rgb;
      float cl = dot(cr, LUM);
      float speck = smoothstep(0.06, 0.17, cl);
      // barnacles: pale, a little warm, their pits dark (the crust's own dark texels deepen the rock under them)
      vec3 barn = vec3(0.40, 0.40, 0.36) * (0.75 + 0.5 * smoothstep(0.12, 0.27, cl));
      alb = mix(alb, barn, speck * bandC * 0.75 * uCoast.z);
      alb *= mix(1.0, 0.7 + 0.3 * speck, bandC * 0.6 * uCoast.z);
      microAO *= mix(1.0, 0.75 + 0.25 * speck, bandC * uCoast.z);
      roughness = mix(roughness, 0.95, speck * bandC);
      // lichen: grey-green crusts, a few ochre, value near the rock's own (a texture, not a paint)
      vec3 lic = mix(vec3(0.36, 0.39, 0.33), vec3(0.40, 0.35, 0.24), smoothstep(0.65, 0.8, vRockE.y));
      alb = mix(alb, lic * (0.8 + 0.4 * smoothstep(0.1, 0.25, cl)), speck * topC * 0.55 * uCoast.z);
    }
  }
  alb *= mix(1.0, 0.6, wet);
  // (the glossy film only within ≈ 0.6 m of the water: higher up the drying band stays satin — its glossy
  // patches mirrored the bright horizon as pale cyan ghosts on the telescope ledge's seaward face)
  // (v7 fix: the film's gloss floor 0.2 → 0.34: at 0.2 the low golden sun mirrored in it as a hot spot at the
  // telescope rock's sea foot, smeared into a glowing wisp by the water's reflection)
  float wetPatch = smoothstep(0.3, 0.75, rN2(P.xz * 1.7 + P.y * 1.3)) * (1.0 - smoothstep(0.35, 0.9, P.y + 0.6 * splashW));
  roughness = mix(roughness, mix(0.62, 0.34, wetPatch), wet);
  // submerged: greener, darker, never brighter than the sand beside it
  float under = smoothstep(0.0, -1.5, P.y);
  alb = mix(alb, alb * vec3(0.5, 0.75, 0.68), under);

  // ---- runnels: fine vertical flutes (rillenkarren, ≈ 11 cm) on the steep faces of the near rock that
  // nothing overhangs; a rounded-trough / sharp-crest profile in the normal, faded before it aliases
  if (!cheap && dist < 30.0 && abs(N0.y) < 0.6) {
    vec3 T = normalize(vec3(-N0.z, 0.0, N0.x));
    float h = dot(P, T);
    float u = h * 9.0 + 0.9 * sin(P.y * 2.1 + h * 1.3) + 0.5 * sin(P.y * 4.7 - h * 2.9);
    float fl = (1.0 - smoothstep(0.35, 0.6, abs(N0.y))) * (1.0 - smoothstep(0.25, 0.55, fwidth(u)))
      * (1.0 - smoothstep(20.0, 30.0, dist)) * smoothstep(0.35, 0.65, mossN) * (1.0 - drip);
    float fu = fract(u) - 0.5;
    wn = normalize(wn + T * (2.0 * fu * 0.32 * fl));
    microAO *= 1.0 - 0.14 * fl * (1.0 - 4.0 * fu * fu);
  }

  // ---- tide pools: still water below each basin's level (geo.places.pools), a wet algae rim above it
  if (P.y < 0.9 && dist < 60.0) {
    float poolDepth = 0.0, rim = 0.0;
    for (int i = 0; i < 3; i++) {
      vec2 d = P.xz - uPoolA[i].xy;
      vec2 q = vec2(d.x * uPoolB[i].x - d.y * uPoolB[i].y, d.x * uPoolB[i].y + d.y * uPoolB[i].x) / uPoolA[i].zw;
      float inside = 1.0 - smoothstep(1.1, 1.35, length(q));
      float depth = uPoolB[i].z - P.y;
      float water = inside * smoothstep(-0.003, 0.003, depth);
      if (water > rockPool) { rockPool = water; poolDepth = max(depth, 0.0); }
      rim = max(rim, inside * (1.0 - smoothstep(0.0, 0.1 + 0.06 * rN2(P.xz * 6.0), -depth)) * step(depth, 0.0));
    }
    // the rim: dark, a little glossy, green with algae
    alb = mix(alb, alb * vec3(0.42, 0.52, 0.36), rim);
    roughness = mix(roughness, 0.32, rim);
    if (rockPool > 0.0) {
      // the floor seen through clear, still water: a dark film of green algae over the basin rock, a
      // little darker with depth (no cyan cast: the pools are a few cm to 0.4 m deep), under a calm, faintly
      // rippled mirror that carries the sky
      vec3 floorC = mix(alb * vec3(0.3, 0.34, 0.27), vec3(0.03, 0.045, 0.026), 0.6) * exp(-poolDepth * vec3(2.2, 1.6, 1.5));
      alb = mix(alb, floorC, rockPool);
      vec2 rip = vec2(rN2(P.xz * 3.1 + uTime * 0.21) - 0.5, rN2(P.zx * 2.7 - uTime * 0.17 + 5.0) - 0.5) * 0.06;
      wn = normalize(mix(wn, normalize(vec3(rip.x, 1.0, rip.y)), rockPool));
      roughness = mix(roughness, 0.03, rockPool);
    }
  }

  // ---- the sea-worn cobbles (geo.places.cobbles): darker, greyer stone than the bleached blocks, with a
  // grey-green biofilm on the side that lies toward the sea; only their hollows hold sand (below)
  float cob = 0.0;
  if (P.y < 2.0 && dist < 14.0) {
    for (int i = 0; i < 3; i++) cob = max(cob, 1.0 - smoothstep(0.9, 1.15, length(P.xz - uCob[i].xy) / uCob[i].z));
    if (cob > 0.0) {
      float bio = smoothstep(0.35, 0.75, rN2(P.xz * 7.0 + P.y * 3.0)) * (0.4 + 0.6 * smoothstep(0.3, -0.6, N0.z));
      vec3 cobC = vec3(dot(alb, LUM)) * vec3(0.98, 0.97, 0.94) * 0.5;
      cobC = mix(cobC, vec3(0.05, 0.058, 0.044), bio * 0.7);
      alb = mix(alb, cobC, cob);
      roughness = mix(roughness, 0.62, cob);
    }
  }

  // ---- sand dusting where the rock dives into the beach
  if (th > -0.5 && P.y < 5.0) {
    float above = P.y - th;
    if (above < 1.6) {
      float onBeach = smoothstep(-0.05, 0.25, th) * (1.0 - 0.75 * cob * smoothstep(0.35, 0.65, rN2(P.xz * 5.0 + 1.3)));
      // (v8: grounded, not pasted on — the rock's foot is occluded by the beach it sits in (a contact
      // shadow over the lowest ≈ 0.2–0.5 m of its sides), and the sand clings to it in broken drifts, not as
      // an even pale skirt drawn round every stone)
      // (v9 r2, with uFacet.x: deeper, 0.38 → 0.5, and a little taller: the rock sits IN the sand)
      float contactR = (1.0 - smoothstep(0.0, mix(0.2, 0.25, uFacet.x) + mix(0.3, 0.35, uFacet.x) * rN2(P.xz * 2.1 + 3.7), above)) * onBeach * (1.0 - smoothstep(0.55, 0.9, N0.y));
      microAO *= 1.0 - mix(0.38, 0.5, uFacet.x) * contactR;
      float dust = (1.0 - smoothstep(0.015, 0.05 + 0.1 * rN2(P.xz * 1.7 + P.y), above)) * onBeach
                 * smoothstep(0.3, 0.62, rN2(P.xz * 3.3 + P.y * 2.0 + 1.9));
      dust = max(dust, smoothstep(0.8, 0.97, N0.y) * (1.0 - smoothstep(0.15, 0.7, above)) * onBeach * 0.35 * smoothstep(0.4, 0.8, rN2(P.xz * 2.3)));
      alb = mix(alb, vec3(0.62, 0.52, 0.36) * (0.85 + 0.3 * rN2(P.xz * 4.0)), dust * 0.7);
      roughness = mix(roughness, 0.95, dust);
    }
  }

  // ---- the lintel's crest (high, up-facing, behind the lip): dark jungle canopy, leaves rather than limestone
  float canopy = smoothstep(0.55, 0.85, N0.y) * step(28.0, P.y) * step(P.z, -10.0);
  wn = normalize(mix(wn, N0, canopy));
  alb = mix(alb, vec3(0.036, 0.062, 0.024) * (0.7 + 0.6 * mac), canopy);
  roughness = mix(roughness, 0.92, canopy);

  // ---- v9 r2 FRACTURE FACETS (FRAG_HEAD rCells): bed-flattened cells, 1 m across and 0.6 m tall, cut the
  // near rock (within ≈ 40 m, while a cell spans ≥ ~12 px) into planes; a third of the joints between them
  // stand open (in part) as crisp dark cracks, and the closed convex ones are chipped edges that catch the key
  // (FRAG_AO). The planes go into the structural normal, which the sky / bounce fills see too (the shade side
  // was one soft gradient, read as melted plastic). Halved in the darkness (the blue hour's fills are tuned).
  rockSN = N0;
  // (the footprint's geometric mean: on the steep walls seen at a grazing angle one axis stretches, and the
  // larger one alone switched the facets off on the very faces that read as wax)
  float fpx = max(length(dPx), length(dPy)), fpm = sqrt(length(dPx) * length(dPy));
  float facetW = uFacet.x * (1.0 - smoothstep(30.0, 42.0, dist)) * (1.0 - smoothstep(0.03, 0.05, fpm))
    * (1.0 - canopy) * (1.0 - rockPool) * (1.0 - 0.6 * moss) * (1.0 - under) * mix(1.0, 0.5, rockNightW);
  // (v9 r3) NEAR FADE by view distance: a 1 m cell spans most of a stone within ≈ 8 m, so there the planes read
  // as a patchwork of big flat cells (value seams, a lit patch with a hard border), not as fracture. The tilt,
  // the per-plane value, the lit chipped edges and the open joints fade out toward the camera (full from 13 m —
  // the telescope ledge, ≥ 13.4 m, keeps its look exactly; the joints, which read at a smaller scale, are full a
  // little sooner, by 12 m; none inside 7.5 m, where the stones keep only the scan's relief, pits and contact:
  // matte, gently broken boulders). Inside ≈ 8 m the cells are not evaluated at all (the foreground stone and
  // the sketchbook rock: a few % of the frame saved).
  float nearT = smoothstep(7.5, 13.0, dist), nearC = smoothstep(7.5, 12.0, dist);
  float crackF = 0.0;
  if (!cheap && facetW * nearC > 0.02) {
    const vec3 CELL = vec3(1.0, 0.6, 1.0);
    vec3 o1, o2, c1, c2;
    // (the joints wander: a cheap two-sine warp of the lookup, so no joint runs ruler-straight; they follow the
    // 8° dip of the beds)
    vec3 Pw = P + 0.09 * sin(P.yzx * vec3(4.3, 3.7, 4.1) + P.zxy * vec3(2.1, 2.9, 3.3))
                + 0.035 * sin(P.zxy * vec3(11.3, 9.7, 12.1) + 1.7);
    rCells(Pw / CELL + vec3(0.0, ${DIP.toFixed(6)} * P.x / CELL.y, 0.0), o1, o2, c1, c2);
    vec3 O1 = o1 * CELL, O2 = o2 * CELL;
    float a11 = dot(dPx, dPx), a12 = dot(dPx, dPy), a22 = dot(dPy, dPy);
    float det = max(a11 * a22 - a12 * a12, 1e-12);
    mat2 inv = mat2(a22, -a12, -a12, a11) / det;
    // (the plane flattening extrapolates over the seed's distance in pixels, and the derivatives are per 2×2
    // quad: on the near stones, tens of pixels from their seeds, it drew the quads as blocks — none there;
    // r3: and no steeper tilt in its place, which drew the near stones as big flat cells: they fade, above)
    float flatK = uFacet.w * smoothstep(7.0, 14.0, dist);
    vec3 N1 = rFacetN(N0, O1, inv, dPx, dPy, dNx, dNy, c1, flatK, 1.0);
    vec3 N2 = rFacetN(N0, O2, inv, dPx, dPy, dNx, dNy, c2, flatK, 1.0);
    vec3 D = normalize(O2 - O1 + 1e-5);
    float eW = max(dot(0.5 * (O1 + O2), D), 0.0);           // metres to the joint
    float conv = dot(N2 - N1, D);                          // > 0: a ridge between the planes
    // a third of the joints stand open, and each only along part of its length (1–2 m runs that taper out):
    // crisp but few, not a crazed net of flagstones
    float hp = rH(c1 + c2 + 0.5);
    float run = 0.5 + 0.5 * sin(dot(Pw, vec3(3.1, 5.3, 2.7)) + hp * 31.0);
    float open = smoothstep(0.64, 0.7, hp) * smoothstep(0.2, 0.55, run);
    float wC = (0.008 + 0.02 * rH(c1 + c2 + 7.7)) * (0.4 + 0.6 * smoothstep(0.2, 0.8, run)) * (0.6 + 0.4 * smoothstep(-0.05, -0.25, conv) + 0.4 * smoothstep(0.0, 0.2, conv));
    // (near: fewer and fainter, a crack that tapers out rather than a cell outline)
    crackF = (1.0 - smoothstep(wC * 0.4, wC + fpx * 1.2, eW)) * open * facetW * nearC * uFacet.y;
    float tiltW = facetW * nearT;
    // (the step between two planes is softened within ≈ 1.5 px of the joint: no aliasing)
    vec3 Nf = normalize(mix(N1, normalize(N1 + N2), 0.5 * (1.0 - smoothstep(0.0, fpx * 1.5, eW))));
    rockSN = normalize(N0 + (Nf - N0) * tiltW);
    rockEdge = (1.0 - smoothstep(0.012, 0.035 + fpx * 1.5, eW)) * smoothstep(0.04, 0.18, conv) * (1.0 - step(0.64, hp)) * tiltW * uFacet.z;
    // each plane weathered a little differently (± 7 %), the joints dark, the chipped edges paler
    alb *= mix(1.0, 0.93 + 0.14 * rH(c1 + 11.1), tiltW);
    alb *= 1.0 - 0.55 * crackF;
    alb *= 1.0 + 0.22 * rockEdge;
    microAO *= 1.0 - 0.5 * crackF;
    roughness = mix(roughness, 0.95, crackF);
  }
  // (v9 value grouping) faces turned from the key are one quiet shade mass: the scan's relief (which the sky
  // fill otherwise models into lumps of "melted" plastic) is mostly flattened there, and its crack occlusion
  // halved; the lit planes keep both. Not by darkness (the blue hour's fills are tuned on that relief: nightQ)
  float turnedG = (1.0 - smoothstep(-0.05, 0.3, dot(N0, uKeyDir))) * uGroup.x * (1.0 - rockNightW) * (1.0 - canopy);
  // (and under a low sun the lit secondary walls beyond ≈ 15 m: its raking light turned the scan's relief into
  // a texture-forward grain over the whole frame; a third of it goes, the near accents keep theirs)
  float rakeG = (1.0 - smoothstep(0.12, 0.45, uKeyDir.y)) * (1.0 - uNight) * smoothstep(13.0, 26.0, dist) * uGroup.w;
  wn = normalize(mix(wn, N0, max(0.7 * turnedG, 0.35 * rakeG)));
  // (v9 r2) the facets' planes sit under the scan's relief: they stay where the scan's relief was flattened
  wn = normalize(wn + rockSN - N0);
  // wet, algae-dark limestone is never darker than ≈ 0.04: keeps the frame textured in dim light
  if (uRockDbg.y > 0.5) wn = N0;
  if (uRockDbg.w > 0.5) alb = vec3(0.2);
  diffuseColor.rgb = max(alb, vec3(0.04, 0.039, 0.036));
  rockWN = wn;
  rockRough = roughness;
  // micro-occlusion from the scan's own cracks (its dark texels), a stand-in for an AO map
  // (v11n: 0.35 → 0.6: the fractured scan's cracks and bed joints hold their shadow in every light)
  rockMicroAO = mix(1.0, clamp(scanL / 0.239, 0.4, 1.0), mix(0.35, 0.6, uCoast.x) * (1.0 - 0.5 * turnedG)) * microAO;
  if (uRockDbg.z > 0.5) rockMicroAO = 1.0;
}
`;

// Ambient light follows the SAND'S rule (terrain-material.js): indirect × the baked sky visibility (the
// same cone-traced measure: rocks-mesher.js bakeSkyVisibility) × local crevice occlusion. No per-phase
// boosts: shaded rock and the shaded sand beside it get the same fill, so their albedos (rock ≈ half the
// sand's) set their values — the frame's repoussoir comes from its low visibility, its biofilm-dark
// undersides and the water's weak bounce. Two terms stand in for the light single-bounce visibility
// misses: a multi-bounce lift of occluded rock (albedo-aware) and a floor — 0.2 (the sand's own floor is
// 0.15, terrain.js), and 0.6 under overhangs, which see the lit beach or bay below them (0.3 when a low
// sun leaves that floor in shade) — so recesses stay above 0.02 display value outside night (ART_BIBLE §6).
// Then the two light terms of the header: the low-sun repoussoir and the ground bounce. And the v6 terms (the cove only): a shelter fill (sheltered rock gets more of the
// ambient: day 0.45, golden / dawn 0.55, full darkness weight 0.8 — a third of it on the foreground stones), quiet zones
// take the key 20 % softer, a key-proportional sun bounce (5 % of the key, 3.5 % under a low sun; a quarter
// of it on the soffit, so the lintel stays a dark repoussoir with a lit lip), a LOW-SUN LIGHT SPLIT (faces
// turned from the key or in its cast shadow take a cool sky fill and a blue-grey cast; the lit faces' copper
// is tempered toward warm cream and dimmed 28 %), and NIGHT LIGHT — keyed on the night-light weight
// (FRAG_ALBEDO: the darkness weight uNight, or a dusk when the key is weak and the sky fill below the dark
// fill reference; the ambient is lifted back toward that level then, ≤ 1.6×) — two cool wrapped fills on the forms
// (the bright opening, masked off the lintel, and the moonlit beach), the night floor 0.2 → 0.3, the moon's
// raking direct light halved and the scan's detail mostly divided out, so the walls read as calm, textured
// dark rock (≈ 20–25 / 255, ≥ 18 through the blue hour) and never as a hole or as zebra stripes.
const FRAG_AO = /* glsl */ `
{
  float occ = vRock.x * (1.0 - step(0.5, uRockDbg.z)), vis = vRock.y;
  // (the baked occlusion reaches 3.5 m; the visibility already holds the large-scale shelter, so the
  // occlusion only adds the crevice scale here)
  float ao = (1.0 - occ * 0.25) * rockMicroAO;
  vec3 Nr = rockSN;
  float ind = mix(vis * ao, vis, rockPool);     // the pools' water is a flat mirror
  // a low sun (golden hour, dawn) leaves the floor of the cove in shade, so undersides get less of its
  // bounce: their floor drops from 0.6 to 0.3 and the frame stays a dark repoussoir
  float lowSun = (1.0 - smoothstep(0.12, 0.4, uKeyDir.y)) * (1.0 - uNight);
  float downF = smoothstep(-0.2, -0.7, Nr.y);
  // (at night the open floor rises 0.2 → 0.4 and the underside floor stays 0.6: the moonlit sand and
  // sea are the brightest things around, and the frame must read as dark rock, not a hole)
  float nightL = rockNightW;     // the darkness weight / weak-key dusk (FRAG_ALBEDO); 0 with uDress.w off
  // (v7: the night floor is lower — 0.22 open, 0.45 under overhangs — so secondary rock may fall into
  // darkness and detail stays where light reaches: the moonlit rims and the campfire's pool)
  ind = max(ind, mix(mix(0.2, 0.22, nightL), mix(mix(0.6, 0.3, lowSun), 0.45, nightL), downF) * rockMicroAO);
  // multi-bounce (Jimenez et al. 2016): occluded rock still receives what its surroundings bounce,
  // in proportion to their albedo (≈ the rock's own here) — lifts recesses, leaves open faces alone
  vec3 mba = 2.0404 * diffuseColor.rgb - 0.3324, mbb = -4.7951 * diffuseColor.rgb + 0.6417, mbc = 2.7552 * diffuseColor.rgb + 0.6903;
  vec3 indMB = max(vec3(ind), ((ind * mba + mbb) * ind + mbc) * ind);
  reflectedLight.indirectDiffuse *= indMB * rockBounce * rockLift;   // (rockLift: the blue hour's weak sky fill)
  // the telescope ledge stands in the bay: its seaward notches see the bright sea and sky horizon and took
  // their fill as a pale cyan ghost — half-greyed there (value kept)
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse,
    vec3(dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.02, 1.0, 0.97), 0.5 * rockLedge * min(uDress.x, 1.0));
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float dotNVr = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNVr, ind, material.roughness);
  #else
    reflectedLight.indirectSpecular *= ind;
  #endif
  // authored (ART_BIBLE §6, golden: frame 1–2, lip rim 4): the low sun under the arch catches the outer
  // lip and the faces turned to it; the frame's down-facing surfaces inside the lip (the soffit and the
  // wall's overhangs, cove side of z ≈ −32) keep only a quarter of it, so they read as a dark repoussoir
  float soffit = smoothstep(-0.15, -0.5, Nr.y) * smoothstep(3.0, 8.0, vRockP.y) * smoothstep(-34.0, -29.0, vRockP.z);
  float keepSun = 1.0 - 0.75 * soffit * lowSun;
  reflectedLight.directDiffuse *= mix(1.0, ao, 0.35) * keepSun * (1.0 + 0.9 * rockEdge);
  reflectedLight.directSpecular *= mix(1.0, ao, 0.6) * keepSun;
  // (v7 fix) the key's highlight is soft-limited to ≈ 1.5× the face's own diffuse light: a wet film turned to
  // a low sun (or the moon) otherwise mirrors it as a lamp-bright spot on otherwise shaded rock
  {
    const vec3 LUMS = vec3(0.2126, 0.7152, 0.0722);
    float sL = dot(reflectedLight.directSpecular, LUMS);
    float cap = 1.5 * dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, LUMS) + 1e-4;
    reflectedLight.directSpecular *= cap / (cap + sL);
  }
  float camD = length(vRockP - cameraPosition);
  {
    float shelter = 1.0 - vis;
    // ---- softer, varied light (v6, uDress.z). In a sheltered cove the big secondary sources — the lit
    // sand, the bay, the opposite sunlit wall — fill the shadow sides (golden-hour ratios ≈ 3–5 : 1, not
    // 20 : 1). Shelter fill: sheltered rock gets more of the (already sky-visibility-scaled) ambient.
    // (the foreground stones within 12 m are the crisp accent: a third of the fill there)
    // (v7: full darkness 0.8 → 0.5 — the sheltered walls' flat fill is what showed their geometry as grey plastic;
    // the moonlit rims below carry the forms instead)
    float fill = mix(mix(0.45, 0.55, lowSun), 0.5, max(uNight, rockNightW)) * uDress.z * mix(0.35, 1.0, smoothstep(9.0, 14.0, camD));
    reflectedLight.indirectDiffuse *= 1.0 + fill * 0.6 * shelter;
    // quiet zones take the key as a broad wrap rather than hard grazing light
    reflectedLight.directDiffuse *= mix(1.0, 0.8, rockQuiet * (1.0 - uNight) * uDress.z);
    // sun bounce: a warm-neutral secondary light proportional to the key, strongest under a low sun
    // (when the shadow sides otherwise fall to black beside copper-lit faces). The soffit keeps only a
    // quarter of it — the lintel stays a dark repoussoir with a lit lip, never warm brown felt.
    float lowSunB = (1.0 - smoothstep(0.12, 0.5, uKeyDir.y)) * (1.0 - uNight);
    // LIGHT SPLIT under a low sun: faces the key does not reach (N·L < 0.2) are lit by the cool sky, not by
    // the copper bounce — warm lit planes against blue-grey shade planes instead of one copper slab. The
    // bounce there is half-desaturated and a third of the lit side's; the shade side gets half the
    // zenith-ward sky light on top.
    // (in shade = turned from the key OR in a cast shadow: the key's direct light, already summed here, is
    // small beside the fill)
    float litR = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)) / (dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)) + 1e-5);
    float shadeSide = max(1.0 - smoothstep(0.0, 0.2, dot(Nr, uKeyDir)), 1.0 - smoothstep(0.4, 1.6, litR)) * lowSunB;
    vec3 keyC = mix(uKeyColor, vec3(dot(uKeyColor, vec3(0.2126, 0.7152, 0.0722))), 0.5 * shadeSide);
    vec3 bounceC = keyC * uKeyIntensity * vec3(1.0, 0.965, 0.925) * mix(1.0, 0.35, shadeSide);
    reflectedLight.indirectDiffuse += fill * mix(1.0, 0.25, soffit) * mix(0.05, 0.035, lowSunB) * (0.6 + 0.4 * shelter) * (1.0 - uNight)
      * bounceC * ao * BRDF_Lambert(diffuseColor.rgb);
    #if NUM_HEMI_LIGHTS > 0
      reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * (0.5 * shadeSide * uDress.z * mix(0.5, 1.0, vis)) * ao * BRDF_Lambert(diffuseColor.rgb);
    #endif
    // …and the colour split itself (a painter's low-sun palette): a shade face's light is pulled toward a
    // cool blue-grey of the same value (the ochre albedo under a grey fill otherwise reads olive-brown), and
    // the lit faces' copper is tempered toward a warm cream (hue kept, saturation ≈ 0.45 → 0.35) and
    // dimmed 28 % — warm lit planes, cool shade planes, never one orange slab. Not on the foreground stones.
    const vec3 LUMW = vec3(0.2126, 0.7152, 0.0722);
    float farK = uDress.z * smoothstep(9.0, 14.0, camD);
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse,
      vec3(dot(reflectedLight.indirectDiffuse, LUMW)) * vec3(0.9, 1.0, 1.2), 0.6 * shadeSide * farK);
    // (v8, golden cohesion: 0.85 → 0.6 and less blue — under the warm sky the shade faces read as a neutral
    // grey-black slab cut out of the scene; they keep a cool lean, and the lit beach's warm bounce below)
    reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse,
      vec3(dot(reflectedLight.directDiffuse, LUMW)) * vec3(1.12, 0.98, 0.84), 0.45 * lowSunB * farK) * (1.0 - 0.28 * lowSunB * farK);
    // at night the moon rakes the walls' ribs from ahead: that direct light is compressed (× 0.5) and the
    // opening's wrapped fill carries the value instead — the owner's "not too much light contrast in every area"
    // (v11n: × 0.5 → × 0.75 — the light / shade split of the forms is what reads as rock, not plastic)
    reflectedLight.directDiffuse *= 1.0 - mix(0.5, 0.25, uCoast.x) * nightL * smoothstep(9.0, 14.0, camD);
    // ---- night (uDress.w): the moon is AHEAD of the camera, so every face we see is turned from it.
    // Two cool, wrapped fills stand in for what lights the frame then (a painter's moonlit rim; physically
    // the bright opening and the moonlit beach), so the walls read as dark textured rock (≈ 18–24 / 255)
    // with the lintel still the darkest plane. Weaker on the rock by the fire (< 12 m), where the warm
    // firelight must carry the contrast.
    if (nightL > 0.01) {
      float nearK = mix(0.5, 1.0, smoothstep(9.0, 14.0, camD));
      // the bright opening (moon, moonlit sky and sea): unshadowed, wrapped, strongest on grazing edges
      vec3 Ov = normalize((viewMatrix * vec4(-0.0995, 0.0796, -0.9919, 0.0)).xyz);
      // (both fills see the FORMS: the geometric normal, mostly, and broad wraps, and the two are balanced —
      // the opening lights the faces turned from us, the beach the faces turned to us — so the walls' ribs do
      // not alternate lit / black: on the scan's relief, with tight wraps and the opening alone they raked
      // every ridge into a bright stripe: zebra walls)
      // (v11n: 0.8 → 0.5 of the structural normal: the fractured scan's ledges and beds catch the opening's light)
      vec3 nF = normalize(mix(normal, normalize((viewMatrix * vec4(Nr, 0.0)).xyz), mix(0.8, 0.5, uCoast.x)));
      float lam = clamp((dot(nF, Ov) + 0.8) / 1.8, 0.0, 1.0);
      float graze = 1.0 - clamp(dot(nF, geometryViewDir), 0.0, 1.0);
      float lintel = smoothstep(-0.15, -0.5, Nr.y) * smoothstep(9.0, 15.0, vRockP.y);
      // (grazing edges get a little more, the arch's high lip less: full-strength silhouette rims there read
      // as white streaks along the lintel)
      // (v7: weighted toward the grazing edges — a selective cool rim on the forms' outlines; the broad faces
      // take a third less, so the walls fall darker without flat ambient revealing their geometry)
      // (v11n, Part P "only the top edges rimmed": the grazing share is held to the up-facing edges)
      float topE = mix(1.0, smoothstep(-0.2, 0.5, Nr.y), uCoast.y);
      float rimT = lam * (0.26 + 0.74 * graze * graze * topE * (1.0 - 0.7 * smoothstep(12.0, 20.0, vRockP.y))) * mix(0.5, 1.0, vis) * (1.0 - 0.85 * lintel);
      reflectedLight.indirectDiffuse += vec3(0.270, 0.371, 0.578) * (0.62 * nightL * rimT * ao * nearK) * BRDF_Lambert(diffuseColor.rgb);
      // the moonlit beach lights the faces turned toward it (not the far rock)
      vec3 Bv = normalize((viewMatrix * vec4(0.0, -0.3304, 0.9439, 0.0)).xyz);
      float lb = clamp((dot(nF, Bv) + 0.5) / 1.5, 0.0, 1.0);
      reflectedLight.indirectDiffuse += vec3(0.323, 0.381, 0.479) * (mix(0.2, 0.05, uCoast.x) * nightL * lb * ao * mix(0.6, 1.0, vis) * nearK * (1.0 - 0.3 * lintel)
        * smoothstep(-70.0, -35.0, vRockP.z)) * BRDF_Lambert(diffuseColor.rgb);
      // (v6e) the left wall above the telescope ledge read ≈ 30 / 255 at full night (target 18–28): its
      // fill is trimmed 15 % there — full night only (the dark dawn, uNight 0.72, keeps its value)
      float leftW = smoothstep(-10.0, -14.0, vRockP.x) * smoothstep(3.5, 5.0, vRockP.y) * smoothstep(0.8, 0.95, uNight);
      reflectedLight.indirectDiffuse *= 1.0 - 0.15 * leftW;
      // (v7 fix, night only) the near walls measured ≈ 8 / 255 against 10–18: a small cool lift on the walls
      // (beyond the foreground stones, crevices keep their occlusion: ao²) and a moon rim on the faces turned
      // toward the key — the moon — strongest at grazing view, so the forms' outlines read, not flat grey
      float nightOnly = smoothstep(0.6, 0.95, uNight) * uDress.w;
      if (nightOnly > 0.01) {
        float wallK = smoothstep(9.0, 14.0, camD) * (1.0 - 0.6 * lintel);
        reflectedLight.indirectDiffuse += vec3(0.30, 0.36, 0.48) * (mix(0.16, 0.05, uCoast.x) * nightOnly * wallK * ao * ao * mix(0.55, 1.0, vis)) * BRDF_Lambert(diffuseColor.rgb);
        vec3 Kv = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
        float toMoon = smoothstep(-0.1, 0.5, dot(nF, Kv));
        reflectedLight.indirectDiffuse += vec3(0.33, 0.42, 0.62) * (0.5 * nightOnly * wallK * toMoon * graze * graze * topE * ao) * BRDF_Lambert(diffuseColor.rgb);
      }
    }
  }
  // ground bounce: low rock's sides and fronts see the lit beach (or the shelf and shallows) in front of
  // them. The hemisphere light's ground colour stands for an average ground; near the sand the moonlit /
  // sunlit coral sand returns more, so add the difference (the sand's own irradiance x its albedo x the
  // face's view of the ground). Without it the faces turned from the moon read pure black at night while
  // the sand beside them is grey. Full at night (× 1.3: the second bounce off the bright sand around), × 0.6
  // under a low sun; by day the hemisphere's warm ground colour carries it (no extra term, no extra cost).
  // (v7: 1.3 → 0.85 at night — the faces toward the beach (the telescope ledge's front, the foreground
  // stones) read as flat grey slabs under the full bounce)
  // (v8: × 0.6 → 0.85 under a low sun: the sunlit sand's warm return on the rocks' beach-facing feet ties
  // them into the golden light)
  float gain = mix(0.85, 0.3, uCoast.x) * uNight + 0.85 * lowSun;   // (v11n Part Q: the beach's return at night much weaker)
  float gv = (0.5 - 0.5 * Nr.y) * (1.0 - smoothstep(1.5, 4.0, rockAbove)) * (1.0 - smoothstep(26.0, 32.0, length(vRockP - cameraPosition)));
  if (gain > 0.01 && gv > 0.01) {
    // what the face looks at: the ground ≈ 4 m out along its normal — dry coral sand 0.55, the wet shelf
    // and the moonlit / sunlit shallows 0.3 (the telescope ledge stands in the water but faces the beach)
    vec2 gp = vRockP.xz + normalize(Nr.xz + 1e-4) * 4.0;
    float gth = texture(tTerrain, (gp - uMapBounds.xy) * uMapBounds.zw).r;
    float gA = mix(0.3, 0.55, smoothstep(0.05, 0.3, gth));
    vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 eUp = uKeyColor * uKeyIntensity * max(uKeyDir.y, 0.0), hemiG = vec3(0.0);
    #if NUM_HEMI_LIGHTS > 0
      eUp += getHemisphereLightIrradiance(hemisphereLights[0], upV);
      hemiG = hemisphereLights[0].groundColor;
    #endif
    #ifdef USE_ENVMAP
      eUp += getIBLIrradiance(upV);
    #endif
    vec3 gE = max(vec3(0.0), gain * gA * eUp - hemiG);
    reflectedLight.indirectDiffuse += gv * gE * ao * BRDF_Lambert(diffuseColor.rgb);
  }
  // (v8 golden cohesion, fix round) under a low sun the near rocks' camera-side faces are in their own
  // shadow, but they look across the sunlit beach and bay: a warm bounce of the key off the coral sand
  // (faces turned toward the camera / beach, strongest low down, fading by ~5 m up and with distance), and a
  // thin warm rim where a face turns toward the sun at a grazing view. The cool shade core and the lintel's
  // repoussoir stay (the soffit takes none); the shaded body stays darker than the sand.
  float goldW = lowSun * (1.0 - nightL) * uGoldWarm.z;
  if (goldW > 0.01) {
    float nearG = 1.0 - smoothstep(22.0, 34.0, camD);
    vec3 toCam = cameraPosition - vRockP;
    float faceB = clamp(dot(normalize(Nr.xz + 1e-4), normalize(toCam.xz)) * 0.5 + 0.5, 0.0, 1.0);
    float seeG = clamp(0.55 - 0.6 * Nr.y, 0.0, 1.0);
    float lowH = 1.0 - smoothstep(2.0, 5.5, vRockP.y);
    // (the low key alone is a saturated copper: half-greyed, then tinted by the coral sand — a warm brown,
    // not an orange cast)
    vec3 warmB = mix(vec3(dot(uKeyColor, vec3(0.2126, 0.7152, 0.0722))), uKeyColor, 0.6) * uKeyIntensity * vec3(1.0, 0.86, 0.7);
    reflectedLight.indirectDiffuse += warmB * (uGoldWarm.x * goldW * faceB * faceB * seeG * lowH * nearG * (1.0 - soffit) * ao)
      * BRDF_Lambert(diffuseColor.rgb);
    float NVg = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
    float rimG = pow(1.0 - NVg, 5.0) * max(dot(Nr, uKeyDir), 0.0);
    // (v9: an edge in a cast shadow keeps no rim — not every edge reads; the key's own reach decides)
    float dRim = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)), iRim = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
    rimG *= mix(1.0, smoothstep(0.15, 0.8, dRim / (iRim + 1e-5)), uGroup.x);
    reflectedLight.indirectDiffuse += uKeyColor * uKeyIntensity * (uGoldWarm.y * goldW * rimG * nearG * (1.0 - soffit) * ao)
      * BRDF_Lambert(diffuseColor.rgb);
  }
  // ---- v9 VALUE GROUPING (BRIEF_V9 §4: plasticky, uniformly visible, hard-edged, texture-forward rock).
  // A painter's rock reads as a few big values: the light describes texture, the shade holds it back.
  //  * shade detail: on faces the key does not reach (its direct light small beside the fill) most of the
  //    scan's value detail is divided out of the fill — the shadow side becomes one quiet mass, the lit
  //    planes keep the grain (the foreground stones keep a little more of it: the crisp accent)
  //  * distance: beyond ≈ 25 m (the arch's far legs, the back wall) the scan fades into the form in the light too
  //  * cavities: the baked crevice occlusion deepens the shaded recesses selectively (less at night, whose
  //    floors are tuned), so the forms separate into lit masses and dark gaps instead of evenly lit relief
  //  * gloss: dry limestone is chalky — its specular (key and sky) is cut by about half; the wet band, the
  //    seeps and the pools (roughness < 0.66) keep theirs, so the sheen lives only near the waterline
  {
    const vec3 LUMG = vec3(0.2126, 0.7152, 0.0722);
    float dK = dot(reflectedLight.directDiffuse, LUMG), iK = dot(reflectedLight.indirectDiffuse, LUMG);
    float litG = smoothstep(0.25, 1.2, dK / (iK + 1e-5));
    float shadeG = 1.0 - litG;
    float kD = shadeG * mix(0.6, 0.95, smoothstep(9.0, 14.0, camD)) * uGroup.x * (1.0 - rockPool);
    // (v11h cove2: at blue hour every face we see is in the moon's shade, so dividing the shade side's detail out
    // erased the scan everywhere: the texture now survives in the mid-darks, a quarter of the grouping kept)
    kD *= 1.0 - 0.75 * nightL;
    // (v11n, Part P "some areas' details could be lessened, as in an art piece": the focus — the near rocks by the
    // beach and the arch's framing walls, within ≈ 25 m — keeps its scan; the secondary rock behind settles, and the
    // far back walls (40 m +) lose most of it)
    float kF = mix(0.35 * smoothstep(14.0, 30.0, camD) + 0.3 * smoothstep(30.0, 60.0, camD),
                   0.12 * smoothstep(18.0, 28.0, camD) + 0.5 * smoothstep(28.0, 50.0, camD), uCoast.x) * uGroup.w;
    reflectedLight.indirectDiffuse /= mix(1.0, rockDetail, max(kD, kF));
    reflectedLight.directDiffuse /= mix(1.0, rockDetail, kF);
    // …and the shade side's other mid-scale albedo marks (stains, streaks, beds) pulled toward one value: its
    // fill is renormalised part of the way to a mean limestone value (hue kept; ×0.65–1.5 so the wet band and
    // the algae-dark feet stay dark, and the pale crusts stay pale)
    float aL = dot(diffuseColor.rgb, LUMG);
    float wetG = 1.0 - smoothstep(0.62, 0.78, material.roughness);
    reflectedLight.indirectDiffuse *= mix(1.0, clamp(0.18 / max(aL, 1e-3), 0.65, 1.5), 0.45 * kD * (1.0 - wetG));
    float cav = smoothstep(0.3, 0.85, occ) * uGroup.y * (1.0 - rockPool) * mix(1.0, 0.45, nightL);
    reflectedLight.indirectDiffuse *= 1.0 - 0.32 * cav * shadeG;
    reflectedLight.directDiffuse *= 1.0 - 0.15 * cav;
    float dry = smoothstep(0.66, 0.82, material.roughness) * uGroup.z;
    // (v9 r2, with uFacet.x: 0.5 / 0.55 → 0.8, no sheen left on dry stone; the wet band, seeps and pools keep theirs)
    reflectedLight.directSpecular *= 1.0 - mix(0.5, 0.8, uFacet.x) * dry;
    reflectedLight.indirectSpecular *= 1.0 - mix(0.55, 0.8, uFacet.x) * dry;
  }
  // ---- v11h cove2 BLUE-HOUR REVEAL (the orchestrator: "rocks at blue hour are near-black masses, so the new texture
  // barely shows: let the moon and sky light reveal the surface — a cool skylight on upward faces, a moon-side rim,
  // wet sheen near the waterline, texture contrast surviving in the mid-darks"). Dark, but readable:
  //  * skylight: the up-facing planes (tops, ledges, the upper flanks) see the bright blue-hour sky — a cool fill
  //    × the albedo (so the scan's grain and lichen read in it), scaled by the baked sky visibility and occlusion;
  //  * moon rim: faces turned toward the moon (ahead, low left) brighten toward grazing view: the forms' outlines;
  //  * wet sheen: the wet band / seeps (low roughness) near the sea mirror the sky, broken by the scan's grain.
  if (nightL > 0.01) {
    const vec3 LUMR = vec3(0.2126, 0.7152, 0.0722);
    vec3 skyB = vec3(0.21, 0.30, 0.52);
    // (v11n: the skylight sees the scan's relief too — each bed's upper ledge catches the sky, its underside not)
    float upF = smoothstep(-0.15, 0.85, mix(Nr.y, rockWN.y, 0.6 * uCoast.x * (1.0 - 0.7 * smoothstep(18.0, 40.0, camD))));
    // (the foreground stones, pale scans close to the camera, take less: the sketchbook rock read as snow-capped)
    float nearR = (1.0 - 0.45 * smoothstep(30.0, 60.0, camD)) * mix(0.5, 1.0, smoothstep(7.0, 14.0, camD));
    float soff = smoothstep(-0.2, -0.6, Nr.y) * smoothstep(8.0, 14.0, vRockP.y);   // the arch's soffit stays dark
    reflectedLight.indirectDiffuse += skyB * (mix(0.36, 0.26, uCoast.x) * nightL * upF * mix(0.35, 1.0, vis) * ao * nearR * (1.0 - soff)) * BRDF_Lambert(diffuseColor.rgb);
    vec3 V2 = geometryViewDir;
    vec3 Nv2 = normalize((viewMatrix * vec4(Nr, 0.0)).xyz);
    float NV2 = clamp(dot(Nv2, V2), 0.0, 1.0);
    float toM = smoothstep(-0.25, 0.6, dot(Nr, uKeyDir));
    float rimM = pow(1.0 - NV2, 2.5) * toM * mix(0.5, 1.0, vis) * (1.0 - soff) * mix(1.0, smoothstep(-0.05, 0.55, Nr.y), uCoast.y);   // (v11n: top edges only)
    reflectedLight.indirectDiffuse += vec3(0.36, 0.45, 0.66) * (0.55 * nightL * rimM * ao * nearR) * BRDF_Lambert(diffuseColor.rgb);
    float wetR = (1.0 - smoothstep(0.5, 0.72, material.roughness)) * (1.0 - smoothstep(1.5, 4.5, rockAbove));
    float fres = 0.04 + 0.96 * pow(1.0 - NV2, 5.0);
    float grain = clamp(dot(diffuseColor.rgb, LUMR) / 0.16, 0.4, 1.6);
    reflectedLight.indirectSpecular += skyB * (0.22 * nightL * wetR * (0.25 + 0.75 * fres) * mix(0.4, 1.0, upF) * grain * ao);
  }
  // ---- v9 r2 PLANES IN THE FILL: a painter states each fracture plane as one value. In the shade, where the
  // dim, even sky barely tells a 20° tilt from the next, a facet tipped toward the sky (and toward the bright
  // opening, where the low sun's sky is) reads lighter and a little cooler, one tipped toward the ground darker
  // and warmer (it sees the sunlit sand). Weighted like the facets themselves (rockSN = N0 off them).
  {
    vec3 dF = rockSN - normalize(vRockN);
    vec3 kH = normalize(vec3(uKeyDir.x, 0.0, uKeyDir.z) + 1e-4);
    float pv = (1.3 * dF.y + 0.4 * dot(dF, kH) * (1.0 - nightL)) * uFacet.x;
    reflectedLight.indirectDiffuse *= clamp(1.0 + pv, 0.55, 1.4);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(1.1, 0.97, 0.84), smoothstep(0.0, -0.25, dF.y) * 0.6 * lowSun * uFacet.x);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.96, 0.99, 1.04), smoothstep(0.0, 0.25, dF.y) * 0.5 * uFacet.x);
  }
  // ---- v11n (BRIEF_V11 Part N; the Notes / Contact lessons: strong shadow, moon rims). Every fill above is
  // added on open and sheltered rock alike, so the recesses and overhangs stayed nearly as bright as the open faces
  // and the forms read as smooth, evenly lit plastic.
  //  * DEEP RECESSES (uCoast.x): the whole fill is scaled by how much sky the point sees (the baked visibility,
  //    0.45 at none, full from 0.6), by the crevice occlusion and on down-facing surfaces (overhangs, the soffit),
  //    so cracks, recesses and the undersides of ledges fall into deep shadow and the open faces carry the light;
  //  * CREST RIM (uCoast.y): the moon ahead and the bright opening graze the up-facing silhouettes: a faint, cool
  //    rim on the top edges of the rocks, strongest with the moon behind them, held to the sky-visible tops.
  {
    float downO = smoothstep(-0.2, -0.75, Nr.y);
    float deep = (0.55 + 0.6 * smoothstep(0.05, 0.6, vis)) * (1.0 - 0.38 * smoothstep(0.3, 0.85, occ)) * (1.0 - 0.3 * downO);
    // (Part P: occlusion at the base too — the lowest ≈ 1.5 m above the sand sees less of the sky and the opening)
    deep *= 0.62 + 0.38 * smoothstep(0.0, 1.6, rockAbove);
    reflectedLight.indirectDiffuse *= mix(1.0, deep, uCoast.x * (1.0 - rockPool));
    if (uCoast.y > 0.0 && nightL > 0.01) {
      vec3 Nv3 = normalize((viewMatrix * vec4(Nr, 0.0)).xyz);
      float NV3 = clamp(dot(Nv3, geometryViewDir), 0.0, 1.0);
      vec3 Vw = normalize(cameraPosition - vRockP);
      float bk = smoothstep(-0.1, 0.85, dot(-Vw, uKeyDir));
      vec2 kF2 = normalize(uKeyDir.xz + 1e-4);
      float toMoonH = smoothstep(-0.15, 0.45, dot(normalize(Nr.xz + 1e-4), kF2) * (1.0 - Nr.y * Nr.y) + 0.35 * Nr.y);
      float crest = pow(1.0 - NV3, 3.0) * smoothstep(0.05, 0.6, Nr.y) * (0.15 + 0.85 * bk) * toMoonH * smoothstep(0.15, 0.55, vis) * (1.0 - downO)
        * mix(0.55, 1.0, smoothstep(7.0, 14.0, camD))    // (fainter on the foreground stones: a rim, not a lit cap)
        * (1.0 - 0.5 * smoothstep(12.0, 18.0, vRockP.y)); // (and on the lintel's blocks: the frame stays a dark repoussoir)
      // (the moon key is weak at blue hour, ≈ 0.07: the rim is the moonlit sky's, a fixed cool light like the night fills)
      reflectedLight.indirectDiffuse += vec3(0.30, 0.38, 0.60) * (1.1 * uCoast.y * nightL * crest * ao) * BRDF_Lambert(diffuseColor.rgb + 0.02);
    }
  }
  // ---- v11n Part Q ("all the rocks are lit too well … the back of the telescope rock is sooo lit … in a blue hour
  // night"): the night fill is cut hard, and the faces turned from the moon (ahead, low left: the camera sides of every
  // rock) take less still, so the large faces sit in dark blue shade and only the moon-facing edges and the tops (the
  // crest rim above) carry light. The near stones keep a little more so their texture reads in the shade (deep blue,
  // never black: the fill is scaled, never clamped, so the scan's albedo still modulates it).
  if (nightL > 0.01 && uCoast.x > 0.0) {
    vec2 kQ = normalize(uKeyDir.xz + 1e-4);
    float moonSide = smoothstep(-0.25, 0.45, dot(normalize(Nr.xz + 1e-4), kQ)) * (1.0 - smoothstep(0.55, 0.9, Nr.y));
    float topQ = smoothstep(0.45, 0.9, Nr.y);
    float awayQ = (1.0 - moonSide) * (1.0 - topQ);
    float nearQ = 1.0 - smoothstep(8.0, 16.0, camD);
    float cut = mix(0.62, 0.42, awayQ) * mix(1.0, 1.25, nearQ) * mix(1.0, 1.2, topQ);
    reflectedLight.indirectDiffuse *= mix(1.0, cut, nightL * uCoast.x);
    reflectedLight.indirectSpecular *= mix(1.0, 0.6, nightL * uCoast.x * awayQ);
  }
  if (uRockDbg.x > 0.5) { reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0); }
}
`;

// The key light's shadow lookup (PCF soft: a dozen-odd shadow-map fetches) only where the key can reach the
// surface at all: faces turned from the sun or moon get no direct light whatever the shadow says (the
// overhanging wall, the soffit, every face turned away from the camera's sun) — exact, and a large share of
// the rock. three's own chunk, with that one condition added (unchanged if the chunk ever differs).
const SHADOW_IF = '( directLight.visible && receiveShadow )';
// (and the hemisphere fill, like the environment's irradiance below, sees the softened normal)
// (v9 r2 fix: replaceAll — a plain string replace patched only the FIRST match, the point-light loop, which
// the cove has none of, so the sun's / moon's shadow lookup ran on every rock pixel all along)
const LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin.replaceAll(SHADOW_IF,
  '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 )')
  .replace('getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )',
    'getHemisphereLightIrradiance( hemisphereLights[ i ], normalize( mix( geometryNormal, normalize( ( viewMatrix * vec4( rockSN, 0.0 ) ).xyz ), rockFillN ) ) )');

// The environment's specular radiance on rough rock: at roughness ≥ 0.78 three's lookup bends the
// reflection vector ≥ 60 % onto the normal and reads a mip nearly as blurred as the irradiance, so the
// irradiance already fetched (÷ π) stands in for it there; only the wet band, the tide pools and the
// damp rock (roughness < 0.78) pay the second cube lookup, blended over 0.62–0.78 (no seam).
// The environment's IRRADIANCE is taken on a normal 60 % of the way back to the mesh's smooth normal: the
// scan's large (1–2 m) normal-map bumps swung the full normal toward the bright sea and sky horizon in the
// environment and lit pale, blue-white "ghost" blobs on the faces that look across the bay (the telescope
// ledge's seaward face). The key and the hemisphere keep the full relief.
const IBL_SPEC = 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
const IBL_IRR = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
const LIGHTS_MAPS = THREE.ShaderChunk.lights_fragment_maps
  // (v11n: the fills see 65 % of the scan's relief, was 40 %: at blue hour every face we see is lit by the fills alone,
  // so their normal decides whether the beds and fractures read at all)
  .replace(IBL_IRR, 'iblIrradiance += getIBLIrradiance( normalize( mix( geometryNormal, normalize( ( viewMatrix * vec4( rockSN, 0.0 ) ).xyz ), rockFillN ) ) );')
  .replace(IBL_SPEC, `{
    float roughIbl = smoothstep(0.62, 0.78, material.roughness);
    vec3 rad = iblIrradiance * RECIPROCAL_PI;
    if (roughIbl < 1.0) rad = mix(getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ), rad, roughIbl);
    radiance += rad;
  }`);

// The dark fill reference: the luminance of the hemisphere sky light the darkness response is tuned against
// (the deep moonlit fill: '#26365a' × 1.0 linear, the darkest fill the cycle ever had). While the key is weak
// and the sky fill sits below it (the end of the golden → blue transition), the rock (and the foliage:
// veg-materials.js) bring in their night-light terms and lift their ambient back toward it. A fixed constant,
// so retuning a phase's fill never moves the threshold.
const DARK_FILL = ['#26365a', 1.0];
let nightHemi = 0;
export function nightHemiLuminance() {
  if (!nightHemi) {
    const c = new THREE.Color(DARK_FILL[0]);   // sRGB → linear (ColorManagement)
    nightHemi = Math.max(1e-3, (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * DARK_FILL[1]);
  }
  return nightHemi;
}

export function createRockMaterial(env, opts = {}) {
  const tex = slots();
  // envMapIntensity 1, as the sand: the baked sky visibility (FRAG_AO) is the only thing dimming the fill
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, envMapIntensity: 1.0 });
  mat.name = 'cove limestone';
  const st = opts.strata ? strataTexture(opts.strata) : null;
  const u = (env && env.uniforms) || {};
  const B = MAP_BOUNDS;
  const uniforms = {
    tLimeA: { value: tex.tLimeA }, tLimeN: { value: tex.tLimeN }, tMossA: { value: tex.tMossA },
    tWetA: { value: tex.tWetA }, tWetN: { value: tex.tWetN },
    tStrata: { value: st ? st.texture : placeholder(0, 255, 128) },
    uStrataMin: { value: st ? st.sMin : -60 }, uStrataBins: { value: st ? st.bins : 1 },
    tTerrain: { value: placeholder(0, 0, 0) }, uHasTerrain: { value: 0 },
    uMapBounds: { value: new THREE.Vector4(B.minX, B.minZ, 1 / (B.maxX - B.minX), 1 / (B.maxZ - B.minZ)) },
    // marble_cliff_03 mean linear (0.344, 0.220, 0.116) → ART_BIBLE lit albedo #A08A70 (0.352, 0.254, 0.162)
    uLimeGrade: { value: new THREE.Vector3(1.0, 1.13, 1.32) },
    uSide: { value: 0 },
    uWave: u.uWave || { value: new THREE.Vector4(0, 9, 1, 0) }, uTime: u.uTime || { value: 0 },
    // (v7 fix) the water's wet line and last splash — created here when the rock is built before the water,
    // so water.js (which only creates it when missing) writes into the same object
    uRockWet: (env && env.uniforms) ? (env.uniforms.uRockWet = env.uniforms.uRockWet || { value: new THREE.Vector4(0.3, 0, 1e4, 1e4) }) : { value: new THREE.Vector4(0.3, 0, 1e4, 1e4) },
    uPoolA: { value: [0, 1, 2].map(() => new THREE.Vector4(1e4, 1e4, 1, 1)) },
    uPoolB: { value: [0, 1, 2].map(() => new THREE.Vector4(1, 0, -100, -100)) },
    uCob: { value: [0, 1, 2].map(() => new THREE.Vector4(1e4, 1e4, 1, -100)) },
    uKeyDir: u.uKeyDir || { value: new THREE.Vector3(0, 1, 0) }, uKeyColor: u.uKeyColor || { value: new THREE.Color(1, 1, 1) },
    uKeyIntensity: u.uKeyIntensity || { value: 3 }, uNight: u.uNight || { value: 0 },
    // weathering, quiet zones, softer light, night light: 1 = on (one shared value for A/B: every rock
    // material made here points at it — mat.userData.dress)
    uDress: DRESS,
    uGoldWarm: GOLD_WARM,
    uGroup: GROUP,
    uRockDbg: DBG,
    uFacet: FACET,
    uCoast: COAST,
    tCrustA: { value: tex.tCrustA },
    uNightHemi: { value: nightHemiLuminance() },
  };
  (opts.pools || []).slice(0, 3).forEach((p, i) => {
    uniforms.uPoolA.value[i].set(p.x, p.z, p.rx, p.rz);
    uniforms.uPoolB.value[i].set(Math.cos(p.yaw), Math.sin(p.yaw), p.level, p.floor);
  });
  (opts.cobbles || []).slice(0, 3).forEach((c, i) => uniforms.uCob.value[i].set(c.x, c.z, c.r, c.top));
  const swap = () => { const t = slots(); for (const k of Object.keys(t)) if (uniforms[k]) uniforms[k].value = t[k]; };
  loadRockTextures(env && env.quality).then(swap, (err) => console.warn('[cave] rock textures failed to load:', err));
  if (opts.baked) mat.defines = { ROCK_BAKED: '' };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
      .replace('#include <map_fragment>', FRAG_ALBEDO)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rockRough;')
      .replace('#include <lights_fragment_begin>', LIGHTS_BEGIN)
      .replace('#include <lights_fragment_maps>', LIGHTS_MAPS)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(rockWN, 0.0)).xyz);')
      .replace('#include <aomap_fragment>', FRAG_AO);
  };
  mat.customProgramCacheKey = () => `cove-limestone-v15-${opts.baked ? 'b' : 'n'}`;
  // the water's side renders (any camera but the main one) take the cheap path. Uniforms are uploaded
  // on the first draw of each render() call (three resets its camera cache per call), so per-pass
  // values set here hold for every chunk of that pass.
  mat.onBeforeRender = (renderer, scene, camera) => {
    uniforms.uSide.value = env && env.camera && camera !== env.camera ? 1 : 0;
  };
  mat.userData.rockUniforms = uniforms;
  mat.userData.dress = DRESS.value;
  mat.userData.goldWarm = GOLD_WARM.value;
  mat.userData.group = GROUP.value;
  mat.userData.dbg = DBG.value;
  mat.userData.facet = FACET.value;
  mat.userData.coast = COAST.value;
  mat.userData.setTerrain = (t) => {
    uniforms.tTerrain.value = t || placeholder(0, 0, 0);
    uniforms.uHasTerrain.value = t ? 1 : 0;
  };
  return mat;
}
