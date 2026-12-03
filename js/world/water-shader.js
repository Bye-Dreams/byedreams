/**
 * Water — surface shaders (THREE.ShaderMaterial, WebGL2). Output: linear HDR radiance with
 * PREMULTIPLIED alpha (material.premultipliedAlpha = true). With the below-water pass the surface is
 * opaque except the last centimetres of the sheet on the sand (the real full-resolution sand shows
 * through); without it (low tier) the seabed's least-transmitted share is left to the real terrain
 * behind the surface. No fog: post applies aerial perspective from depth.
 *
 * Vertex    rest position on the view-fitted sector grid → shore swell + swash + wind waves
 *           (water-waves.js; the swell runs on the warped clock swellClock) using the sea field.
 * Fragment  1. normal: analytic shore-swell and wind-wave slopes + two FFT chop cascades (water-fft.js)
 *              + click ripples + (on the near swash sheet) bubbles on the uprush and rills in the backwash.
 *              Every component is band-limited to the pixel footprint and the slope variance it loses
 *              (lostVar) is added to the GGX roughness, so far water gets finer apparent waves, a softer,
 *              wider glitter and blurrier reflections instead of shimmer or stripes. Each component is
 *              also split for the reflection: the part whose image shift stays within KC × its own
 *              wavelength on screen (slopeC, coherent) and the rest (varD, smeared) — see 2.
 *           2. reflection: the band-limited planar reflection (water-passes.js; rgb = clamped radiance,
 *              a = coverage of DISTANT geometry). Two lookups:
 *              A "lively" — the exact shift of the direction this pixel's facet reflects, one
 *                anisotropic tap smeared vertically over the unresolved slopes (±2σ) and centred on
 *                the mean tilt of the facets actually seen (E[β] = σΦ(d)/(dΦ(d)+φ(d)), d = depression/σ:
 *                at grazing angles the far sea mirrors sky from higher up and stays a little darker than
 *                the horizon haze). A follows the resolved waves only: the fine chop and the sheet's
 *                micro-relief (a few pixels or less on screen, evolving at ~4 Hz) are smeared, never
 *                followed — following them sprinkled the near sheet and the alcove with flickering
 *                pixel-sized flecks of sky in the reflection of the dark rock;
 *              B "anchored" — only the coherent shift, plus three anisotropic taps over ±2σ of the
 *                unresolved + de-cohered slopes weighted by the slope distribution × projected area;
 *                art-directed: each de-cohered wave face also shifts B's image sideways by up to EDGE_PX
 *                (normalised by the local spread of those faces), so a distant stack's column has
 *                zig-zag, broken sides instead of the ruler-straight ones the physics alone leaves.
 *              A where the reflection shows sky or the near cove; B wherever either lookup sees a distant
 *              object (stacks, headlands): A's shift — the same in angle at any distance while the waves
 *              shrink on screen — would scatter those into isolated islands, B leaves the vertical
 *              streaks a rippled sea draws from an island's waterline down. B runs where the mid-scale
 *              waves de-cohere and a coarse alpha probe finds such an object, and hands over to A
 *              smoothly (no gate edge). Fresnel uses the facets actually seen (rough far water ≈ 30 %),
 *              times a daylight-only "polariser" on the bay.
 *           3. refraction: the refracted ray's hit on the real seabed / rocks, read from the below-water
 *              pass (colour + depth; both the refracted hit and the surface point straight behind are
 *              reconstructed bilinearly from 4 depth texels — a single nearest texel stair-stepped the
 *              half-resolution pass along every rock contact); hits above / in front of the surface or
 *              on nothing fall back softly to the pixel straight behind. Where the pass has no seabed
 *              (open water; the terrain mesh's rim) the bed continues analytically at the map depth,
 *              coloured like the nearby real seabed. Its radiance is held to twice the brightest diffuse
 *              return. Beer-Lambert absorption along the true path to the eye and of the light on its way
 *              down, single scattering (+ stirred sand in the surf zone) for the water's own colour,
 *              caustics on the sunlit bed (two drifting layers of the foam texture's lace web, mip-
 *              filtered; shadow-map tested), depth blur; the underwater colour fades toward a dim
 *              blue-grey at night. Past 100 m the pass is not read (the bed there is analytic anyway).
 *              Without the pass (low tier): an analytic bed and the same optics.
 *           4. glitter (sun / moon): the GGX lobe of the actual wave normal (roughness = the glassy base
 *              + the slope variance the band-limiting removed + capillaries), past a soft knee, is the
 *              EXPECTED glint e. On
 *              water it arrives as separate flashes of roughly one radiance g (a facet mirroring the
 *              light), so a share p = 1 − exp(−e/g) of the surface is lit: the glints are the tops of a
 *              round-spot noise (water-maps.js buildGlintTexture, equalised, so "above 1 − p" lights
 *              exactly p of it) on a jitter-free view-plane grid of output pixels (the camera never moves,
 *              so every spot stays on the same patch of water while TAA jitters the samples), each lit
 *              spot carrying e / p. On the path's axis p → 1 and the glitter merges into a broken band;
 *              toward the sides it thins into sparse glints with the slope distribution's Gaussian; the
 *              resolved waves' own tilts move p, so the glitter follows the crests. Each spot twinkles on
 *              its own slow pulse (0.12–0.4 Hz) where the path is sparse. Spots are 1–1.6 px wide and a
 *              little taller than wide: round, soft, never a lattice of squares.
 *           5. foam, lit like a diffuse surface (never emissive): the bore's torn roller and its trail after
 *              the break, dissolving into lace over ~5 s; the swash edge running up and draining back in
 *              broken patches (none on the bare sand past the water's edge); surge foam where water meets
 *              rock (rock map, or the refraction depth showing an obstacle); and a thin line of white
 *              water at the feet of the distant stacks and headland H1 (uFarRock, from water-maps.js):
 *              the one pixel row in front of each foot (four probes up to ~1.2 rows behind the point),
 *              broken into patches and pulsing with the swell; post's haze then weights it by distance.
 *           v7: by night the glitter's knee is far lower and the core keeps twinkling, a multi-scale breakup
 *              (drifting fbm along the crests, now and then a passing train of larger ripples, view-plane
 *              patches far off) leaves irregular gaps, and a soft wide lobe carries the roll-off: the moon's
 *              path is a shimmering field, not a white stripe; by day the breakup only takes light away
 *              (the sun's path does not clip). Foam: a surge out from each rock foot after every crest
 *              (ragged edge, lingering ~3 s), the last splash's foam (uSplash), the swash edge's foam varying
 *              along the shore with draining islands on the backwash, the bore's white water varying along
 *              each crest.
 * Dev views (?waterdebug=n): 1 underwater, 2 reflection·F, 3 foam, 4 normal, 5 thickness/path,
 *   6 Fresnel/roughness, 7 shore-swell phase/breaking, 8 reflection, 9 glint, 10 where B runs
 *   (r: de-cohered mid-scale spread, g: B's probe, b: A's distant-object coverage).
 * Ends with three's tonemapping/colorspace chunks: no-ops when rendering into post's render target,
 * and matching the built-in materials when main renders straight to the screen.
 */
import { NOISE, WIND } from '../lib/glsl.js';
import { wavesGLSL, SURF } from './water-waves.js';
import { GRID, NO_ROCK } from './water-maps.js';

export const RIPPLE_SLOTS = 8;
const f = (x) => Number(x).toFixed(5);
// GLSL sources stay ASCII (the comments here use maths symbols; some drivers reject them).
const ascii = (s) => s.replace(/[^\x00-\x7F]/g, '');

const COMMON = /* glsl */ `
float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
uniform sampler2D uBed;          // RGBA: seabed height, travel time τ, ∂τ/∂x, ∂τ/∂z
uniform sampler2D uRock;         // R: signed distance to rock (m)
vec2 gridUV(vec2 xz) { return (xz - vec2(${f(GRID.minX)}, ${f(GRID.minZ)})) / vec2(${f(GRID.maxX - GRID.minX)}, ${f(GRID.maxZ - GRID.minZ)}); }
float gridOutside(vec2 xz) {
  vec2 o = max(max(vec2(${f(GRID.minX)}, ${f(GRID.minZ)}) - xz, xz - vec2(${f(GRID.maxX)}, ${f(GRID.maxZ)})), 0.0);
  return length(o);
}
// seabed sample; outside the grid the open sea (35 m deep)
vec4 seaAt(vec2 xz, out float outside) {
  vec4 b = texture2D(uBed, gridUV(xz));
  outside = gridOutside(xz);
  b.r = mix(b.r, -35.0, sstep(0.0, 1.0, outside));
  return b;
}
`;

export function waterVertexShader(waves) {
  return ascii(/* glsl */ `
uniform float uTime;
uniform vec4 uWave;
uniform float uWaveCycle;
${NOISE}
${COMMON}
${wavesGLSL(waves)}
varying vec3 vWorld;

void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  float outside;
  vec4 sea = seaAt(p.xz, outside);
  float d = -sea.r;
  float h = 0.0;
  float fade = 1.0 - sstep(0.0, ${f(SURF.outsideFade)}, outside);
  float gf = geometryFade(length(p.xz - cameraPosition.xz));
  if (d > 0.0 && fade > 0.0 && gf > 0.0) {
    float dhdu; vec4 info;
    h += (shoreSwell(d, swellClock(uTime + sea.g).x, p.xz, dhdu, info) - shoreMean(d)) * fade * gf;
  }
  // the swash level runs on the waterline clock, which water.js publishes (uWaveCycle + uWave.x)
  h += swashLevel(p.xz, uWaveCycle + uWave.x) * swashWeight(d);
  vec2 sl; float lv;
  if (gf > 0.0) h += windWaves(p.xz, uTime, windMask(p.z, d), vec2(0.0), vec2(0.0), sl, lv) * gf;
  p.y += h;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`);
}

export function waterFragmentShader(waves, defines) {
  return ascii(/* glsl */ `
#include <packing>
#define PI 3.14159265
#define RIPPLES ${RIPPLE_SLOTS}
#define REFRACTION ${defines.refraction ? 1 : 0}
#define REFLECTION ${defines.reflection ? 1 : 0}

uniform float uTime;
uniform vec4 uWave;
uniform float uWaveCycle;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform float uNight;
uniform float uExposure;          // the frame's exposure (lighting.js): the glints are soft-limited in exposed units
uniform vec4 uWind;
uniform mat4 projectionMatrix;

uniform sampler2D uChop;          // RG cascade A slopes, BA cascade B slopes
uniform vec4 uChopRot;            // cos/sin of the two tile rotations
uniform vec2 uChopInvTile;
uniform vec2 uChopRange;
uniform vec2 uChopRms;
uniform sampler2D uFoam;          // R fine lace, G coarse cells, B/A fbm
uniform float uCausticGain;       // 1 / mean of the caustic web built from the lace (water-maps.js)

uniform sampler2D uReflTex;
uniform mat4 uReflMatrix;
uniform vec4 uReflInfo;           // x: 1 / band height, y: uv per radian (vertical), z: uv per radian (horizontal), w: uv.y of the horizon
uniform float uPxAngle;           // radians per screen pixel (vertical)
uniform sampler2D uRefrTex;
uniform sampler2D uRefrDepth;
uniform mat4 uRefrMatrix;
uniform mat4 uRefrInv;

uniform sampler2D uShadowMap;     // RGBA-packed depth of the key light
uniform mat4 uShadowMatrix;
uniform vec2 uShadowTexel;
uniform float uShadowOn;
uniform vec4 uRipples[RIPPLES];   // x, z, start time, strength
uniform sampler2D uGlintTex;      // glint spot noise (R equalised spots, G phase, B rate), one texel per output px
uniform vec4 uGlint;              // x: glint-noise tiles per unit of view-plane tangent (water.js, from the OUTPUT size); y: glint gain
uniform sampler2D uFarRock;       // R: signed horizontal distance (m) to the distant rock at the sea surface
uniform vec4 uFarBox;             // xy: min x, z of uFarRock; zw: 1 / its size in x, z
uniform float uFarOn;             // 1 once the distant rock map is built
uniform vec4 uSplash;             // the last rock splash: x, z, start time, strength (water.js)
uniform float uDebug;             // dev views (?waterdebug=n), 0 = off

varying vec3 vWorld;

${NOISE}
${WIND}
${COMMON}
${wavesGLSL(waves)}

// ---- optics (per metre). Red dies within a few metres, blue survives longest: turquoise over sand,
// deep blue past the reef. Scattering is weak (clear tropical water) and bluish.
const vec3 SIG_A = vec3(0.44, 0.058, 0.045);
const vec3 SIG_S = vec3(0.0045, 0.0095, 0.012);
const vec3 SEDIMENT = vec3(0.16, 0.17, 0.17);    // scattering of stirred sand (per metre, neutral)
const vec3 SAND = vec3(0.6, 0.52, 0.38);          // analytic seabed (pale coral sand; darker deeper, see bedAlbedo)
const vec3 FOAM_ALB = vec3(0.8, 0.81, 0.79);
const float IOR = 1.333;
// capillary ripples below the finest cascade: invisible in the sky reflection, but each catches the sun
// (Cox-Munk: a light breeze leaves ~0.01 of unresolved slope variance) — the glints' raw material
const float MICRO_SPEC = 0.0025;
const vec2 SPEC_KNEE = vec2(1.5, 2.5);       // glint radiance where compression starts, and its soft limit above it
const float SPEC_MAX = 9.0;                  // a glint never exceeds this (linear HDR, before exposure)
// radiance of one glint (near, far): far pixels hold more, dimmer flashes, so the far path is finer
const vec2 GLINT_RAD = vec2(1.2, 0.6);
// the reflection follows a wave component coherently while the image shift it causes stays within
// KC × its own wavelength on screen (see windWavesR); beyond that it becomes vertical smear
const float KC = 3.0;
const float CHOP_LA = 1.2, CHOP_LB = 0.18;   // typical wavelengths (m) of the two chop cascades
// how much of the de-cohered resolved slope the anchored lookup B still follows (its image shift):
// enough to break a distant object's reflection along the wave faces, too little to scatter it
const float B_FOLLOW = 0.4;
// sideways break of B's image at the most tilted wave faces (output pixels) — see B
const float EDGE_PX = 32.0;

float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// analytic seabed albedo: pale sand in the inner bay, seagrass and rubble from ~2.5 m down (ART_BIBLE §4)
vec3 bedAlbedo(float depth) { return SAND * mix(1.0, 0.42, sstep(2.5, 9.0, depth)); }

float shadowTap(vec2 uv, float z) { return step(z, unpackRGBAToDepth(texture2D(uShadowMap, uv))); }
// Key-light visibility at a world point: bilinear 2×2 PCF over 'radius' texels, jittered per pixel.
float shadowAt(vec3 wp, float radius) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(wp, 1.0);
  vec3 c = sc.xyz / sc.w;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float z = c.z - 0.0008;
  vec2 texel = uShadowTexel * radius * mix(3.0, 1.0, sstep(0.08, 0.35, uKeyDir.y));
  vec2 jitter = vec2(hash12(gl_FragCoord.xy), hash12(gl_FragCoord.yx + 17.0)) - 0.5;
  vec2 tc = c.xy / texel - 0.5 + jitter;
  vec2 fr = fract(tc);
  vec2 base = (floor(tc) + 0.5) * texel;
  float s00 = shadowTap(base, z), s10 = shadowTap(base + vec2(texel.x, 0.0), z);
  float s01 = shadowTap(base + vec2(0.0, texel.y), z), s11 = shadowTap(base + texel, z);
  return mix(mix(s00, s10, fr.x), mix(s01, s11, fr.x), fr.y);
}

vec3 skyRadiance(vec3 R) {
  float up = clamp(R.y, 0.0, 1.0);
  return mix(uSkyHorizon, uSkyZenith, sqrt(up));
}

mat2 rot2(float c, float s) { return mat2(c, s, -s, c); }

// Caustic web on the seabed: two layers of the foam texture's lace (a Worley-edge network, mip-mapped so
// it filters itself with distance) drifting apart; where their filaments cross the light gathers into
// knots, and a slow focus makes the brightness uneven. Mean ≈ 1 (uCausticGain).
float causticPattern(vec2 p, float t) {
  vec2 q = p * 0.31;
  float a = texture2D(uFoam, q + vec2(0.017, 0.011) * t).r;
  float b = texture2D(uFoam, rot2(0.8, 0.6) * q * 1.43 + vec2(0.4, 0.7) - vec2(0.013, -0.019) * t).r;
  float focus = 0.45 + 1.1 * texture2D(uFoam, q * 0.23 + vec2(0.003, -0.002) * t).b;
  return (a * b * 0.8 + (a + b) * 0.1) * uCausticGain * focus;
}

float D_GGX(float NoH, float a) { float a2 = a * a; float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float V_GGX(float NoV, float NoL, float a) {
  float a2 = a * a;
  float gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  float gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-5);
}

#if REFRACTION
// The below-water pass's surface point at uv, reconstructed bilinearly from its 4 nearest depth texels
// (the pass is half resolution and depth cannot be filtered: a single texel would stair-step the soft
// waterline and the rock contacts). w = share of those texels where it drew nothing.
vec4 refrHit(vec2 uv) {
  vec2 ts = vec2(textureSize(uRefrDepth, 0));
  vec2 tc = uv * ts - 0.5, tf = fract(tc), tb = (floor(tc) + 0.5) / ts;
  vec3 acc = vec3(0.0); float wv = 0.0, we = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1));
    vec2 tx = tb + o / ts;
    float z = texture2D(uRefrDepth, tx).r;
    vec4 q = uRefrInv * vec4(tx * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
    float w = mix(1.0 - tf.x, tf.x, o.x) * mix(1.0 - tf.y, tf.y, o.y);
    float e = step(0.99999, z);
    acc += q.xyz / q.w * (w * (1.0 - e));
    wv += w * (1.0 - e); we += w * e;
  }
  return vec4(wv > 1e-4 ? acc / wv : vec3(0.0), we);
}
#endif

// Horizontal distance (m) to the distant rock at the sea surface; "none" outside its map (no edge clamp).
float farRockAt(vec2 xz) {
  vec2 b = (xz - uFarBox.xy) * uFarBox.zw;
  return min(b.x, b.y) > 0.0 && max(b.x, b.y) < 1.0 ? textureLod(uFarRock, b, 0.0).r : 24.0;
}

// Breaking amount of crest n at depth d (same formula as shoreSwell).
float breaking(float d, float n, vec2 xz) {
  float dd = max(d, 0.02);
  float Hu = ${f(SURF.H0)} * crestStrength(n) * (1.0 + crestVariation(xz, n)) * pow(${f(SURF.dRef)} / max(dd, 0.3), 0.25);
  return sstep(0.85, 1.25, Hu / (${f(SURF.breakRatio)} * dd)) * sstep(0.0, 0.08, d);
}

void main() {
  vec3 P = vWorld;
  vec3 toCam = cameraPosition - P;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);
  float t = uTime;

  // ---------------------------------------------------------------- sea field
  float outside;
  vec4 sea = seaAt(P.xz, outside);
  float d0 = -sea.r;                         // seabed depth below mean sea level (< 0: beach)
  float depthMap = P.y - sea.r;              // water column from the map (coarse)
  float rockD = outside > 0.5 ? ${f(NO_ROCK)} : texture2D(uRock, gridUV(P.xz)).r;
  float fade = 1.0 - sstep(0.0, ${f(SURF.outsideFade)}, outside);
  float inCove = 1.0 - sstep(-22.0, -48.0, P.z);   // sheltered water inside the arch

  vec2 fpx = dFdx(P.xz), fpy = dFdy(P.xz);
  float fMaj = max(length(fpx), length(fpy)), fMin = min(length(fpx), length(fpy));
  float fEff = max(fMin, fMaj * 0.125);      // footprint the 8× anisotropic filter resolves

  // ---------------------------------------------------------------- slopes
  vec2 slope = vec2(0.0);
  float lostVar = 0.0;
  vec3 clk = swellClock(t + sea.g);          // (phase, dPhase/ds, this cycle's period) here
  float theta = clk.x;
  vec4 sw = vec4(0.5, 0.0, 0.0, 0.0);
  // what the reflection follows: slopeC (the coherent part of every component) and varD (the variance of
  // the parts too short on screen to follow, smeared vertically instead) — see the reflection below.
  // slopeF / varF: the fine detail lookup A must not follow either (fine chop, sheet micro-relief)
  vec2 slopeC = vec2(0.0), slopeF = vec2(0.0);
  float varD = 0.0, varF = 0.0;
  float coh = KC * uPxAngle / (1.4 * max(length(fpy), 1e-5));
  if (d0 > 0.0 && fade > 0.0) {
    float dhdu;
    shoreSwell(d0, theta, P.xz, dhdu, sw);
    vec2 g = sea.ba * clk.y;                 // gradient of the phase
    vec2 s = dhdu * g * fade;
    float len = length(s);
    // (v9: a steepening face 20-60 m out is only a pixel or two tall: at the full 0.9 slope it mirrored the
    // dim upper sky and drew a thin dark stroke right across the golden glitter. Farther out the face's
    // slope is capped lower and the rest becomes roughness, so it reads as a soft darker swell instead)
    float capS = mix(0.9, 0.28, sstep(12.0, 40.0, dist));
    lostVar += 0.25 * max(len - capS, 0.0) * max(len - capS, 0.0);
    slope += s * min(1.0, capS / max(len, 1e-4));
    slopeC = slope;
  }
  // the crest that last passed here: did it break, and how long ago (s)
  float lastN = floor(theta), age = (theta - lastN) * clk.z;
  float brkPrev = d0 > 0.0 ? breaking(d0, lastN, P.xz) : 0.0;
  // white-water turbulence in the surf zone and on the swash sheet: churned, choppy surface
  // v11n: every swash term below runs on envelopes that are 0 (or equal) on both sides of the waterline
  // clock's wrap (uWave.x 1 → 0): the old ones restarted at full strength there (churn, the sheet's foam, the
  // edge's brightness and width) and the swash strength switched to the next wave's, so the beach popped
  // the moment the next bore arrived. upr = the new uprush's onset; Sw = the swash's strength, handed from
  // the previous wave to the new one over its uprush (uWave.z alone jumps at the wrap).
  float ph = uWave.x;
  float upr = sstep(0.0, 0.06, ph);
  // (Part P: the uprush runs until uWave.x = SWASH_UP ≈ 0.45, not 0.22 — the swash phases below follow it)
  float Sw = mix(crestStrength(uWaveCycle - 1.0), uWave.z, sstep(0.0, SWASH_UP, ph));
  float turbS = (1.0 - sstep(0.2, 1.6, d0)) * (0.25 + brkPrev * exp(-age / 2.5) * sstep(0.0, 0.25, age))
              + (1.0 - sstep(-0.1, 0.25, d0)) * upr * (1.0 - sstep(0.25, 0.7, ph)) * 0.8;

  vec2 ws, wsC; float wl, wvD;
  windWavesR(P.xz, t, windMask(P.z, d0), fpx, fpy, coh, ws, wl, wsC, wvD);
  slope += ws; lostVar += wl; slopeC += wsC; varD += wvD;

  // FFT chop: gust fronts and slow patches modulate it (cat's paws), calmer inside the cove
  float gust = windGust(P.xz);
  float gpatch = texture2D(uFoam, P.xz * 0.011 + vec2(0.31, 0.77)).b;
  float chop = (0.3 + 0.95 * gust) * mix(0.45, 1.4, gpatch) * mix(1.0, 0.62, inCove) * mix(0.35, 1.0, sstep(0.0, 0.3, depthMap))
             * (1.0 + 1.8 * turbS);
  mat2 RA = rot2(uChopRot.x, uChopRot.y), RB = rot2(uChopRot.z, uChopRot.w);
  vec4 cA = texture2D(uChop, (RA * P.xz) * uChopInvTile.x);
  vec4 cB = texture2D(uChop, (RB * P.xz) * uChopInvTile.y);
  vec2 sA = (cA.rg * 2.0 - 1.0) * uChopRange.x, sB = (cB.ba * 2.0 - 1.0) * uChopRange.y;
  vec2 chA = transpose(RA) * sA * chop, chB = transpose(RB) * sB * chop;
  slope += chA + chB;
  float keepA = 1.0 - sstep(0.06, 1.2, fEff), keepB = 1.0 - sstep(0.015, 0.3, fEff);
  float vA = chop * chop * 2.0 * uChopRms.x * uChopRms.x, vB = chop * chop * 2.0 * uChopRms.y * uChopRms.y;
  lostVar += vA * (1.0 - keepA * keepA) + vB * (1.0 - keepB * keepB);
  float kcA = clamp(coh * CHOP_LA / (chop * uChopRms.x * 1.41 + 1e-6), 0.0, 1.0);
  float kcB = clamp(coh * CHOP_LB / (chop * uChopRms.y * 1.41 + 1e-6), 0.0, 1.0);
  slopeC += chA * kcA + chB * kcB;
  varD += vA * keepA * keepA * (1.0 - kcA * kcA);
  float varDm = varD;          // the de-cohered MID-scale waves (wind, chop A): what scatters islands
  varD += vB * keepB * keepB * (1.0 - kcB * kcB);
  slopeF += chB * (1.0 - kcB);
  varF += vB * keepB * keepB * (1.0 - kcB * kcB);

  // swash sheet micro-relief (near only): the thin uprush is churned into bubbles, the draining backwash
  // into rills down the fall line. Too fine for the reflection to follow (varD, varF), but they break the
  // low sun's or moon's reflection on the sheet into glints instead of a smooth bright strip.
  vec2 shoreDir = -normalize(sea.ba + 1e-5);                     // toward the beach
  // foam rides shoreward behind the bore, then drifts back with the backwash (foam below too)
  // (v11n: all the way back by the next crest — it used to stop 1.25 m shoreward and snap back to 0 when the
  // next crest passed, so every bit of foam still lying there jumped as the next wave came in)
  float drift = (1.6 * (1.0 - exp(-age / 1.1)) - 0.35 * sstep(2.5, 6.0, age)) * (1.0 - sstep(0.6, 1.0, theta - lastN));
  vec2 fuv = P.xz - shoreDir * drift;
  float sheetZ = (1.0 - sstep(0.05, 0.8, d0)) * (1.0 - sstep(0.02, 0.12, fEff)) * (1.0 - sstep(16.0, 24.0, dist)) * Sw;
  if (sheetZ > 0.0) {
    vec2 across = vec2(-shoreDir.y, shoreDir.x);
    // rills: fbm stretched 6:1 along the fall line, sliding seaward through the backwash
    vec2 rq = vec2(dot(P.xz, across) * 1.7, dot(P.xz, shoreDir) * 0.28 + ph * 0.9);
    float r0 = texture2D(uFoam, rq).a, r1 = texture2D(uFoam, rq + vec2(0.004, 0.0)).a;
    float back = sstep(0.38, 0.6, ph) * (1.0 - sstep(0.88, 1.0, ph));
    vec2 rill = across * ((r1 - r0) / (0.004 / 1.7)) * 0.006 * back;
    // bubbles: the cells of the foam lace as little domes, riding with the foam
    mat2 BR = rot2(0.8, 0.6);
    vec2 bq = BR * fuv * 1.1 + 0.37;
    float b0 = texture2D(uFoam, bq).r;
    float bx = texture2D(uFoam, bq + BR * vec2(0.0165, 0.0)).r, bz = texture2D(uFoam, bq + BR * vec2(0.0, 0.0165)).r;
    float churn = upr * (1.0 - sstep(0.25, 0.55, ph)) * 0.8 + 0.2;
    vec2 bub = vec2(bx - b0, bz - b0) / 0.015 * 0.0018 * churn;
    vec2 ms = (rill + bub) * sheetZ;
    slope += ms;
    varD += dot(ms, ms);
    slopeF += ms; varF += dot(ms, ms);
  }

  // click ripples: a packet of rings (λ ≈ 0.5 m) whose envelope travels at the group velocity —
  // half the speed of the crests, so crests appear at its back, run through it and fade at its front
  for (int i = 0; i < RIPPLES; i++) {
    vec4 rp = uRipples[i];
    float ra = t - rp.z;
    if (rp.w <= 0.0 || ra < 0.0 || ra > 7.0) continue;
    vec2 dv = P.xz - rp.xy;
    float r = length(dv) + 1e-4;
    float x = r - ra * 0.46;
    float env = rp.w * exp(-x * x / (0.12 + ra * 0.2)) * exp(-ra * 0.45) * inversesqrt(1.0 + r * 1.5) * sstep(0.0, 0.1, ra);
    vec2 rs = (dv / r) * cos(r * 12.5 - ra * 11.5) * env * 0.3;
    slope += rs; slopeC += rs;
  }

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float NoV = max(dot(N, V), 1e-3);
  // unresolved slope variance (band-limited waves + capillaries): roughness of the smooth glint lobe
  float varU = lostVar + MICRO_SPEC;
  float rough = clamp(sqrt(0.00015 + varU), 0.012, 0.5);

  // ---------------------------------------------------------------- light
  float sunUp = sstep(-0.04, 0.06, uKeyDir.y);
  vec3 Ekey = uKeyColor * uKeyIntensity * sunUp;
  // sky irradiance: from the palette, or from what the reflection pass actually saw around the
  // horizon (the real sky dome can be brighter than the palette's colours) — whichever is brighter
  vec3 Lamb = mix(uSkyHorizon, uSkyZenith, 0.55);
#if REFLECTION
  vec3 Lseen = textureLod(uReflTex, vec2(0.5, 0.82), 9.0).rgb;
  Lamb = max(Lamb, min(Lseen, vec3(4.0 * lum(Lamb) + 0.05)) * 0.9);
#endif
  vec3 Esky = PI * Lamb;
  float muS = max(uKeyDir.y, 0.0);
  float transS = 1.0 - (0.02 + 0.98 * pow(1.0 - muS, 5.0));          // sunlight entering the water
  vec3 Lw = refract(-uKeyDir, vec3(0.0, 1.0, 0.0), 1.0 / IOR);
  float muW = max(-Lw.y, 0.25);
  float litSurf = sunUp > 0.0 ? shadowAt(P + uKeyDir * 0.12, 1.0) : 0.0;

  // ---------------------------------------------------------------- reflection
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);                                                    // facets tilted past grazing
  // Fresnel of the facets actually seen: where slopes were filtered away (far water) the visible facets
  // lean toward the eye by about their RMS tilt, so a rough sea near the horizon reflects ~30 %, not
  // the ~80 % of a flat mirror at that angle (cf. Cox-Munk / Mobley sea-surface reflectance)
  float NoVf = clamp(NoV + 1.6 * sqrt(lostVar), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NoVf, 5.0);
  // Art direction: a landscape photographer's polariser. Less sky glare on the bay so its turquoise,
  // the sand and the caustics read (ART_BIBLE §6: inner bay #3FB3B0); it fades out over the last
  // few degrees above the horizon, where the open sea keeps its full sheen and stays a distance cue.
  // (V.y = sine of the depression angle). Daylight only: at night the dark sky's reflection keeps
  // the bay a restrained blue-grey instead of revealing a moonlit, turquoise-glowing bed.
  fres *= mix(mix(1.0, 0.6, sstep(0.012, 0.07, V.y)), 1.0, uNight);
  vec3 refl;
  vec3 dbgRefl = vec3(0.0);     // ?waterdebug=10: where the anchored lookup runs
#if REFLECTION
  {
    // The planar mirror image at this point, then what the waves do to it. A facet tilted by β toward
    // the eye reflects the sky 2β higher, so a rippled sea smears the image VERTICALLY (sideways tilts
    // move it by only 2β·tan(depression)). Two lookups:
    //   A  "lively": the exact shift of the direction the resolved facet reflects (distant objects;
    //      × 0.7 because nearby ones shift less) — the sky gradient it lands on draws the waves;
    //   B  "anchored": only the shift of the components long enough on screen to follow coherently
    //      (slopeC), the rest (varD) and the unresolved slopes smeared vertically.
    // On the sky and the near cove A is right. On a distant object (stack, headland, far coast) A's
    // shift — the same in angle at any distance while the waves shrink on screen — scatters the image
    // into isolated islands, so wherever A or B sees one (the target's alpha: distant-object coverage,
    // water-passes.js) B takes over: the stacks and headlands leave streaks that start at their
    // waterline and fade with roughness, as on a real sea.
    vec4 rc = uReflMatrix * vec4(P, 1.0);
    vec2 uv = rc.xy / rc.w;
    vec2 ts = vec2(textureSize(uReflTex, 0));
    float sinD = max(V.y, 0.0);                                     // depression of the view ray (≈ rad)
    vec2 lo = 0.5 / ts, hi = vec2(1.0 - 0.5 / ts.x, uReflInfo.w - 0.5 / ts.y);   // never above the horizon row
    vec4 c0 = projectionMatrix * vec4(mat3(viewMatrix) * -V, 0.0);
    vec2 s0 = c0.xy / max(c0.w, 0.05);
    // A follows the resolved waves without the fine detail (slopeF): its variance joins the smear
    vec3 RA = reflect(-V, normalize(vec3(-(slope.x - slopeF.x), 1.0, -(slope.y - slopeF.y))));
    RA.y = abs(RA.y);
    vec4 cA = projectionMatrix * vec4(mat3(viewMatrix) * vec3(RA.x, -RA.y, RA.z), 0.0);
    vec2 duvA = (cA.xy / max(cA.w, 0.05) - s0) * 0.5;
    // B follows the coherent part fully and the rest of the resolved slope by B_FOLLOW: the distant image
    // stays anchored at its waterline but breaks along the wave faces instead of a smooth smear
    vec2 slopeB = slopeC + B_FOLLOW * (slope - slopeF - slopeC);
    vec3 Rc = reflect(-V, normalize(vec3(-slopeB.x, 1.0, -slopeB.y)));
    Rc.y = abs(Rc.y);
    vec4 cB = projectionMatrix * vec4(mat3(viewMatrix) * vec3(Rc.x, -Rc.y, Rc.z), 0.0);
    vec2 duvB = (cB.xy / max(cB.w, 0.05) - s0) * 0.5;
    duvA.y *= uReflInfo.x; duvB.y *= uReflInfo.x;

    // A: one anisotropic tap. Its footprint covers the unresolved (+ fine) slopes (±2σ), centred on the
    // mean tilt of the facets actually seen: weighting a Gaussian slope distribution by the projected
    // area (∝ depression + β) gives E[β] = σ·Φ(d) / (d·Φ(d) + φ(d)), d = depression / σ — at grazing
    // angles the visible facets lean toward the eye and mirror sky from higher up, so the far sea
    // stays a little darker than the horizon haze and the horizon line never dissolves.
    float sigA = sqrt(0.5 * (lostVar + varF)) + 1e-4;
    float dA = sinD / sigA, PhiA = 1.0 / (1.0 + exp(-1.702 * dA)), phiA = 0.3989 * exp(-0.5 * dA * dA);
    float muA = sigA * PhiA / (dA * PhiA + phiA);
    vec2 qA = clamp(uv + clamp(duvA * 0.7, vec2(-0.15), vec2(0.15)) - vec2(0.0, 2.0 * muA * uReflInfo.y), lo, hi);
    vec2 gX = vec2(max(2.0 * sigA * sinD * uReflInfo.z, 1.0 / ts.x), 0.0);   // sideways smear
    vec4 A = textureGrad(uReflTex, qA, gX, vec2(0.0, max(4.0 * sigA * uReflInfo.y, 1.0 / ts.y)));

    // B: three facet tilts β = σ·s (s = −1.4, 0, 1.4) around the coherent shift, weighted by the slope
    // distribution and the projected area; each anisotropic tap's vertical footprint spans a third of
    // the ±2σ window, so together they integrate it. (Two taps at ±σ were tried in v5d: at grazing angles
    // the projected area zeroes the upper one and the bay turned greyer — not worth ~0.1 ms.) Only where islands can form at all — the mid-scale
    // waves (wind, chop A) de-cohere, which happens between ~20 and ~150 m (nearer they are followed,
    // farther they are unresolved and already in A's smear; the fine chop's shift is mere noise) — and
    // an object is in reach of B's window (one coarse probe: most of the sea mirrors open sky). The
    // probe's verdict fades B in (wB), so where it stops looking the two lookups already agree.
    refl = A.rgb;
    float sigB = sqrt(0.5 * (lostVar + varF + max(varD - varF, 0.0) * (1.0 - B_FOLLOW) * (1.0 - B_FOLLOW))) + 1e-4;
    vec2 uvB = uv + clamp(duvB * 0.7, vec2(-0.15), vec2(0.15));
    // Art direction: a facet's sideways tilt moves the image by only 2 beta_x * sin(depression), so B alone
    // leaves a distant stack's column with ruler-straight sides. Each de-cohered wave face (both tilts:
    // the faces seen at grazing angles are skewed), measured against the spread of those faces here, shifts
    // its slice of the column sideways by up to EDGE_PX pixels: inside the column nothing changes (it is
    // uniformly dark), at its sides the edge zig-zags from wave to wave and the column reads as a broken
    // streak. (Normalised, so the calm water inside the arch breaks it as much as the open bay.)
    vec2 sR = slope - slopeF - slopeC;
    float zig = (sR.x + 0.6 * sR.y) / (1.6 * sqrt(varDm + 0.5 * varF) + 0.002);
    uvB.x += EDGE_PX * clamp(zig, -1.0, 1.0) * uPxAngle * uReflInfo.z;
    float reachB = 4.0 * sigB * uReflInfo.y;                        // half the window's height (uv)
    float midDe = sstep(0.6e-4, 2.0e-4, varDm);                     // the mid-scale waves de-cohere here
    float probe = midDe > 0.0
      ? textureLod(uReflTex, clamp(uvB - vec2(0.0, 0.5 * reachB), lo, hi), log2(max(reachB * ts.y, 1.0)) + 1.0).a : 0.0;
    float wB = sstep(0.002, 0.03, probe + A.a) * midDe;
    dbgRefl = vec3(sqrt(varDm) * 40.0, probe, A.a);
    if (wB > 0.0) {
      vec2 gXB = vec2(max(2.0 * sigB * sinD * uReflInfo.z, 1.0 / ts.x), 0.0);
      vec2 gYB = vec2(0.0, max(2.8 * sigB * uReflInfo.y, 1.0 / ts.y));
      vec4 B = vec4(0.0); float wsum = 0.0;
      for (int i = 0; i < 3; i++) {
        float sb = float(i) * 1.4 - 1.4;
        float b = sigB * sb;
        float w = exp(-0.5 * sb * sb) * max(sinD + b, 0.0) + 1e-6;
        B += textureGrad(uReflTex, clamp(uvB - vec2(0.0, 2.0 * b * uReflInfo.y), lo, hi), gXB, gYB) * w;
        wsum += w;
      }
      B /= wsum;
      refl = mix(A.rgb, B.rgb, max(A.a, B.a) * wB);
    }
  }
#else
  refl = skyRadiance(R);
#endif

  // ---------------------------------------------------------------- underwater (refraction)
  vec3 sigT = SIG_A + SIG_S;
  vec3 Tr = refract(-V, N, 1.0 / IOR);
  float thick = max(depthMap, 0.0);           // vertical water column at this pixel
  float pathV, colH;
  vec3 bedRad;
  vec3 hitP;
  float obstacle = 0.0, pocketW = 0.0;
  vec3 dbgW = vec3(0.0);
#if REFRACTION
  // (past 100 m the pass is not read at all: the bed there is the analytic one either way, see 'miss')
  if (dist < 100.0) {
    // where the refracted ray meets a bed at the map depth → its pixel in the below-water pass
    vec3 guess = P + Tr * (max(depthMap, 0.05) / max(-Tr.y, 0.12));
    vec4 rc = uRefrMatrix * vec4(guess, 1.0);
    vec2 uv = clamp(rc.xy / rc.w, vec2(0.001), vec2(0.999));
    vec4 rc0 = uRefrMatrix * vec4(P, 1.0);
    vec2 uv0 = rc0.xy / rc0.w;
    vec4 hp = refrHit(uv);                       // the refracted hit, bilinear (w: share of nothing drawn)
    float dz = hp.w;
    vec4 hp0 = refrHit(uv0);                     // straight behind (the soft waterline needs it)
    float dz0 = hp0.w;
    // a refracted hit above the surface or in front of it leaks past an edge: fall back (softly, so
    // the half-resolution pass leaves no blocky seams) to what lies straight behind this pixel
    float leak = (1.0 - dz) * max(sstep(0.0, 0.08, hp.y - P.y), sstep(0.0, 0.25, dist - dot(hp.xyz - cameraPosition, -V)));
    // at a rock's waterline that 'leak' is the rock's own foot (the ray meets the wall just at / above the
    // surface): falling back to what lies behind showed a deep pale-blue pocket with the half-resolution
    // pass's stair-stepped edge. There the refracted hit is kept — the dark rock foot seen through a few
    // centimetres of water (its column is clamped below) — so the contact stays continuous and soft
    float nearRockL = 1.0 - sstep(2.5, 6.0, rockD);
    float footHit = leak * nearRockL;
    leak *= 1.0 - nearRockL;
    // (the pass keeps only what lies below the highest swash: where the refracted pixel shows nothing —
    // an above-water rock clipped away — but the pixel straight behind has seabed, use that)
    leak = max(leak, dz * (1.0 - dz0));
    hitP = mix(hp.xyz, hp0.xyz, leak);
    // where the pass found no seabed (the terrain mesh stops short of the open water, or only sky
    // behind), continue the bed analytically at the map depth so the mesh's edge leaves no seam
    float miss = max(mix(dz, dz0, leak), sstep(2.0, 4.0, sea.r - hitP.y));
    // the terrain mesh ends short of the open water (a jagged rim ~50 m out at the reef): coverage of
    // the pass around this pixel (its alpha, mip-filtered) hands over to the analytic bed softly, and
    // just past the rim the bed keeps the colour of the nearby real seabed instead of a guessed one
    vec4 nearC = textureLod(uRefrTex, clamp(uv0, vec2(0.001), vec2(0.999)), 3.5);
    float cover = nearC.a;
    miss = max(miss, 1.0 - sstep(0.55, 0.95, cover));
    // far out the terrain mesh ends (its jagged rim ~100–140 m away) and, seen this flat, the screen-space
    // lookup gets unreliable anyway: hand the bed over to the analytic one between 60 and 100 m
    miss = max(miss, sstep(60.0, 100.0, dist));
    vec3 mapHit = P + Tr * (max(depthMap, 0.0) / max(-Tr.y, 0.12));
    hitP = mix(hitP, mapHit, miss);
    colH = max(P.y - hitP.y, 0.0);
    pathV = length(hitP - P);
    // true thickness straight below this pixel (for the soft waterline and contact foam); where the
    // pass drew nothing, the map's seabed
    thick = max(P.y - mix(hp0.y, sea.r, dz0), 0.0);
    // something much shallower than the seabed map right here = a rock (or a stack) in the water
    obstacle = sstep(0.5, 1.5, (P.y - sea.r) - thick) * (1.0 - sstep(0.0, 0.25, dz0));
    // at a rock's waterline the refracted ray slips under the overhang / past the foot into a deep
    // pocket the seabed map does not have: a long, pale-blue path with the half-resolution pass's
    // stair-stepped edge. Near rock the column is held to about the map's depth and the bed is read
    // blurrier, so the waterline reads as a soft wet contact (the dark rock foot under a little water)
    // (the rock map is measured at sea level, so under an overhang it reads a few metres: wide falloff)
    float nearRock = nearRockL;
    float dMap = max(depthMap, 0.0), excess = max(colH - dMap, 0.0);
    float pocket = nearRock * sstep(0.1, 0.8, excess);
    pocketW = max(pocket, footHit) * (1.0 - miss);
    colH = mix(colH, dMap + excess / (1.0 + excess / 0.5), nearRock);    // soft limit ≈ map + 0.5 m
    colH = mix(colH, clamp(colH, 0.1, 0.35), footHit * (1.0 - miss));    // the rock foot: a little water over it
    pathV = mix(pathV, min(pathV, colH / max(-Tr.y, 0.3)), nearRock);
    float blur = log2(1.0 + colH * 0.8) + 1.5 * pocket;
    bedRad = mix(textureLod(uRefrTex, uv, blur).rgb, textureLod(uRefrTex, clamp(uv0, vec2(0.001), vec2(0.999)), blur).rgb, leak);
    // the pass lit the seabed as if dry: a wet-sand or wet-rock glint of the low sun / moon would shine
    // up through the water as a smooth bright smear. Sand under water has no such sheen, so the bed is
    // held to twice the brightest diffuse return (pale sand on a sunward slope, full sky).
    vec3 bedMax = 1.6 * (Ekey * (muS + 0.15) / PI + Lamb);
    // (held by its luminance, keeping the bed's own hue and greying what was over: a per-channel min took
    // bedMax's hue — the warm sun plus the blue sky, lilac at golden hour — and its partly clipped rim went
    // green under the water's teal, so the sun's path had lilac and green patches beside its glitter)
    float bedOver = max(lum(bedRad) / max(lum(bedMax), 1e-5) - 1.0, 0.0);
    bedRad /= 1.0 + bedOver;
    bedRad = mix(bedRad, vec3(lum(bedRad)), 0.6 * sstep(0.0, 1.5, bedOver));
    // near rock the pass's half-resolution coverage edges (rock foot vs. sand) stair-step: lean on its
    // mip-filtered neighbourhood there so the contact under the water stays soft
    bedRad = mix(bedRad, min(nearC.rgb / max(cover, 1e-3), bedMax), 0.7 * pocket * sstep(0.3, 0.8, cover));
    vec3 bedMap = bedAlbedo(depthMap) * (Ekey * muS * litSurf + Esky * 0.7) / PI;
    bedMap = mix(bedMap, min(nearC.rgb / max(cover, 1e-3), bedMax), sstep(0.03, 0.4, cover) * (1.0 - sstep(60.0, 100.0, dist)));
    bedRad = mix(bedRad, bedMap, miss);
    dbgW = vec3(nearRock, miss, leak);
  } else {
    colH = thick;
    pathV = colH / max(-Tr.y, 0.12);
    hitP = P + Tr * pathV;
    bedRad = bedAlbedo(depthMap) * (Ekey * muS * litSurf + Esky * 0.7) / PI;
  }
#else
  {
    colH = thick;
    pathV = colH / max(-Tr.y, 0.12);
    hitP = P + Tr * pathV;
    bedRad = bedAlbedo(depthMap) * (Ekey * muS * litSurf + Esky * 0.7) / PI;
  }
#endif
  // the scene below was lit as if dry: the water absorbs the light on its way down …
  vec3 Tdown = exp(-sigT * (colH / muW));
  vec3 Tsky = exp(-sigT * colH * 1.25);
  float sunFrac = lum(Ekey * muS) / max(lum(Ekey * muS + Esky * 0.5), 1e-4);
  vec3 Tbed = mix(Tsky, Tdown, sunFrac);
  // … and the sunlit part of the bed gathers into caustics
  float caust = 1.0;
  if (sunUp > 0.0 && colH > 0.04 && colH < 7.0 && pathV < 60.0) {
    // (filtered out once the web is finer than the pixel footprint: no distant sparkle)
    float k = sstep(0.04, 0.5, colH) * (1.0 - sstep(2.5, 7.0, colH)) * sunFrac * transS * (1.0 - sstep(0.08, 0.35, fMaj))
            * (1.0 - uNight);   // moonlight is far too weak for visible caustics
    if (k > 0.01) {
      float lit = shadowAt(hitP + uKeyDir * 0.1, 1.5);
      vec2 cp = hitP.xz + (Lw.xz / max(-Lw.y, 0.2)) * colH;     // where that light entered the surface
      caust = mix(1.0, causticPattern(cp, t), k * lit);
    }
  }
  // sand stirred up in the surf zone (milky aquamarine), strongest just after a breaker passed
  // (ramping in over the first ~0.5 s behind the crest, so the crest line itself is not a hard edge)
  float turb = (1.0 - sstep(0.3, 2.2, d0)) * (0.35 + 0.65 * brkPrev * exp(-age / 3.5) * sstep(0.0, 0.5, age));
  vec3 sigS = SIG_S + SEDIMENT * turb;
  sigT += SEDIMENT * turb;
  vec3 Tview = exp(-sigT * pathV);
  // (the sun's share only where the surface above is sunlit — a little still arrives sideways from the
  // sunlit water around, so a shaded pool reads dim teal instead of glowing cyan)
  vec3 Ein = Ekey * (muS * transS) * exp(-sigT * min(pathV, 8.0) * 0.5) * mix(0.25, 1.0, litSurf) + Esky * 0.8;
  vec3 inscatter = (sigS / sigT) * Ein * (1.0 - Tview) * (0.62 / PI);
  vec3 under = bedRad * Tbed * caust * Tview + inscatter;
  if (uDebug > 11.5) dbgW = uDebug < 12.5 ? inscatter : uDebug < 13.5 ? Tbed * Tview : vec3(colH, pathV, dist * 0.01) * 0.25;
  // night vision: colour fades with the light (scotopic), the shallows stay a dim blue-grey
  under = mix(under, vec3(lum(under)) * vec3(0.78, 0.9, 1.12) * 0.75, 0.7 * uNight);

  // ---------------------------------------------------------------- glitter
  // (the view-plane position of this point's REST position: jitter-free, so the glints stay on the water
  // while TAA jitters the samples; in glint-noise texels = output pixels, turned 7 degrees off the axes)
  vec3 vd = mat3(viewMatrix) * (vec3(P.x, 0.0, P.z) - cameraPosition);
  vec2 gq = mat2(0.99255, 0.12187, -0.12187, 0.99255) * (vd.xy / max(-vd.z, 1e-3)) * uGlint.x;
  // (one render pixel's footprint in glint texels: the spots are 1–1.6 OUTPUT px, smaller than a render
  // pixel below scale 1, so a single tap lit whole render pixels — blocky squares at the path's sparse edge)
  vec2 gqx = dFdx(gq), gqy = dFdy(gq);
  vec3 H = normalize(uKeyDir + V);
  float NoL = max(dot(N, uKeyDir), 0.0);
  float VoH = max(dot(V, H), 0.0);
  float Fh = 0.02 + 0.98 * pow(1.0 - VoH, 5.0);
  // v7: the moon's path was a solid white stripe (the knee's limit, ~6x the clip level after exposure, on
  // every pixel of the core). By night (nm) the knee is far lower, the core stays a broken field of
  // twinkling highlights instead of a steady band, and a multi-scale breakup field (below) leaves
  // irregular darker gaps; a soft, much wider lobe (sheen) carries the roll-off around it.
  float nm = sstep(0.1, 0.6, uNight);
  // the expected glint of all the facets (the smooth lobe) … (v7 fix: by night the facets' lobe is ~20 %
  // wider: a lower, softer peak and less pixel-sized sparkle aliasing in the moon's path)
  float NoH = max(dot(N, H), 0.0);
  float roughG = rough * mix(1.0, 1.2, nm);
  vec3 spec = Ekey * (D_GGX(NoH, roughG) * V_GGX(NoV, NoL, roughG) * Fh * NoL * litSurf);
  float hot = max(spec.r, max(spec.g, spec.b));
  // breakup: two drifting octaves of the foam texture's fbm, stretched along the crests (across the view),
  // and now and then a passing train of larger ripples that breaks the path into bands. Mean about 1.
  vec2 bq = vec2(P.x * 0.03, P.z * 0.1);
  float b1 = texture2D(uFoam, bq + vec2(0.003, 0.011) * t).b;
  float b2 = texture2D(uFoam, rot2(0.8, 0.6) * vec2(P.x * 0.09, P.z * 0.27) + vec2(-0.017, 0.023) * t + 0.41).a;
  float rippleTrain = sin(dot(P.xz, normalize(cameraPosition.xz - P.xz)) * 0.55 - t * 1.3 + 5.0 * b1);
  // (band-limited: where a pixel row spans a good part of its ~11 m wavelength it would alias into regular
  // stripes near the horizon, so it fades out with the footprint)
  float episode = sstep(0.35, 0.9, sin(t * 0.071 + 1.3) * 0.5 + 0.5 + 0.35 * sin(t * 0.193))
                * (1.0 - sstep(0.6, 2.0, length(fpy))) * sstep(0.3, 0.7, b2 + 0.25);
  float brkRaw = mix(0.2, 1.65, sstep(0.22, 0.78, b1)) * mix(0.55, 1.35, b2) * (1.0 - 0.6 * episode * sstep(0.2, 0.85, rippleTrain));
  // (by day it only takes light away: the sun's path must not clip)
  float brk = min(mix(1.0, brkRaw, mix(0.45, 1.0, nm)), mix(1.05, 2.0, nm));
  // v9: by day the path's dense core was still one even column with ruler-straight sides: below the knee
  // every core pixel sits near p = 1, so a breakup that takes ≤ 45 % away barely shows. Two things now
  // break it, both only taking light away: (1) the waves' own normals — where the resolved waves turn a
  // face toward the sun its patch of facets mirrors it, where they turn away it falls to sparse glints
  // (the change of N.H against the lobe's width); (2) a slow, drifting field of calmer slicks and rougher
  // cat's paws (two octaves, ~30 m and ~10 m, stretched along the crests) that tears the core into
  // irregular patches and makes the path's sides ragged. Both fade where a pixel row spans too much sea.
  {
    float rowM = length(fpy);
    float NoHs = dot(normalize(vec3(-(slope.x - slopeC.x), 1.0, -(slope.y - slopeC.y))), H);
    float wv = clamp((NoH - NoHs) / (roughG * roughG + 4e-4), -2.5, 2.5) * (1.0 - sstep(1.5, 6.0, rowM));
    float c1 = texture2D(uFoam, vec2(P.x * 0.03, P.z * 0.075) + vec2(0.0021, 0.0057) * t + 0.27).b;
    float c2 = texture2D(uFoam, rot2(0.96, 0.28) * vec2(P.x * 0.09, P.z * 0.21) + vec2(-0.0043, 0.0091) * t + 0.61).a;
    c2 = mix(c2, 0.5, sstep(1.0, 4.0, rowM));
    c1 = mix(c1, 0.5, sstep(8.0, 30.0, rowM));
    float field = c1 * 0.62 + c2 * 0.38;
    float dayBrk = mix(0.14, 1.05, sstep(0.33, 0.66, field)) * clamp(exp2(0.55 * wv), 0.45, 1.3);
    brk *= mix(min(dayBrk, 1.05), 1.0, nm);
  }
  // the wide soft lobe: no glints, just the sheen the many small facets around the path send back
  float roughS = clamp(rough * 2.5 + 0.06, 0.0, 0.6);
  vec3 sheen = Ekey * (D_GGX(NoH, roughS) * V_GGX(NoV, NoL, roughS) * Fh * NoL * litSurf);
  float shm = max(sheen.r, max(sheen.g, sheen.b));
  float sheenMax = mix(0.5, 0.16, nm);
  sheen *= (sheenMax / (sheenMax + shm)) * mix(0.1, 0.22, nm) * uGlint.y * mix(0.75, 1.15, b1);
  vec2 knee = mix(SPEC_KNEE * vec2(0.8, 0.72), vec2(0.16, 0.27), nm);
  if (hot > 1e-4) {
    // near the shore at a low sun the lobe is tens of times brighter than any glint should be: a soft knee
    // on the expected value first, so the dense core of the path keeps its texture below the limit
    if (hot > knee.x) { float hc = knee.x + (hot - knee.x) / (1.0 + (hot - knee.x) / knee.y); spec *= hc / hot; hot = hc; }
    // (the breakup after the knee: inside the saturated core it is the only texture left)
    spec *= brk; hot *= brk;
    // far off, the few resolved wind-wave crests turn the path into evenly spaced horizontal lines: patches
    // of view-plane noise (~40 output px, anchored to the water, drifting) break them into dashes
    float farW = sstep(25.0, 110.0, dist) * mix(0.6, 1.0, nm);
    if (farW > 0.0) {
      float fb = textureLod(uFoam, gq * vec2(0.0035, 0.013) + vec2(0.004, -0.003) * t + 0.53, 0.0).b;
      float fbk = mix(1.0, mix(0.25, 1.5, sstep(0.25, 0.75, fb)), farW);
      spec *= fbk; hot *= fbk;
    }
    // (v7 fix: by night the near-shore half of the moon's path thins out — fewer, dimmer facets close to
    // the camera, so the path is not one continuous bright patch at the waterline)
    // (v11h cove2: the moon stands over the telescope rock, so its path is hidden but for the near water in
    // front of the rock: that part thins less (0.35 → 0.6), a narrow broken column of glints below the moon)
    float nearThin = mix(1.0, mix(0.6, 1.0, sstep(14.0, 60.0, dist)), nm);
    spec *= nearThin; hot *= nearThin;
    // … it arrives as flashes of about one glint's radiance: a share p of the water is lit
    float gR = mix(GLINT_RAD.x, GLINT_RAD.y, sstep(40.0, 400.0, dist)) * mix(1.0, 0.5, nm);
    float p = 1.0 - exp(-hot / gR);
    // sparse glints twinkle (each spot on its own slow pulse, lit about half the time); the dense core
    // of the path is a steady broken band by day, still twinkling by night
    float dense = sstep(0.4, 0.9, p) * (1.0 - 0.7 * nm);
    float share = min(1.0, 2.0 * p);
    float thr = 1.0 - share;
    // a lit spot keeps its round profile: brightest at its centre, fading to its rim (the equalised field
    // rises monotonically inside each spot), so the mean of lit is share / 2. Four taps over the render
    // pixel's footprint (rotated grid): a glint smaller than the pixel lights only its share of it
    float lit = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = k == 0 ? vec2(-0.125, -0.375) : k == 1 ? vec2(0.375, -0.125) : k == 2 ? vec2(0.125, 0.375) : vec2(-0.375, 0.125);
      vec4 gn = textureLod(uGlintTex, gq + gqx * o.x + gqy * o.y, 0.0);
      float tw = sstep(0.3, 0.7, 0.5 + 0.5 * sin(6.2831853 * (gn.g + (0.12 + 0.28 * gn.b) * t)));
      lit += clamp((gn.r - thr) / max(share, 1e-3), 0.0, 1.0) * mix(tw, 1.0, dense);
    }
    lit *= 0.25;
    // the glint radiance is fixed, so under the (10× dimmer) moon the path's sparse flanks were full-white
    // flecks far brighter than its core: by night they dim with p, so the path feathers out at its edges
    // (full strength from night ≈ 0.6: the dark dawn / blue hour, lit by the fading moon, is night 0.6–0.75)
    float feather = mix(1.0, mix(0.18, 1.0, sstep(0.03, 0.65, p)), sstep(0.1, 0.6, uNight));
    // (uGlint.y: the glints' source in the sky — 1 for the sun and the full moon, → 0 as the moon's disc
    // fades out at the dark dawn, so no sparkles are left with nothing in the sky to cast them)
    // (v7 fix: the moon's glints ~30 % lower)
    spec *= uGlint.y * mix(1.0, 0.7, nm) * feather * lit / max(0.5 * share * mix(0.5, 1.0, dense), 1e-3);
    spec = min(spec, vec3(mix(SPEC_MAX * 0.55, 1.6, nm)));
  }
  spec += sheen;
  // v7 fix: soft limit in EXPOSED units (what the tone curve sees): the sun's glitter clipped to flat white
  // (AgX displays ~1.85 as ≈ 238) and single moon sparkles reached 240; a knee at 75 % of the limit rolls
  // the brightest glints off toward ~240 by day and ~200 by night, leaving everything dimmer untouched
  {
    float ex = max(uExposure, 1e-4);
    float sm = max(spec.r, max(spec.g, spec.b)) * ex;
    float lim = mix(1.85, 0.6, nm), kn = 0.75 * lim;
    if (sm > kn) { float sc = kn + (sm - kn) / (1.0 + (sm - kn) / (lim - kn)); spec *= sc / sm; }
  }

  // ---------------------------------------------------------------- composite (premultiplied)
  vec3 colP; float a;
#if REFRACTION
  // opaque water; only the last centimetres of the sheet fade out so the real full-resolution sand
  // shows through the edge
  a = sstep(0.0, 0.045, thick);
  colP = (mix(under, refl, fres) + spec) * a;
#else
  // no below-water pass: the least-transmitted share of the seabed is left to the real terrain behind
  // the surface (premultiplied blending), the coloured excess and the water's own light are added here
  vec3 TT = Tbed * Tview;
  float s = min(min(TT.r, TT.g), TT.b) * (1.0 - sstep(1.5, 3.0, thick)) * (1.0 - 0.6 * uNight);
  vec3 underX = max(bedRad * (TT * caust - s), 0.0) + inscatter;
  float e = sstep(0.0, 0.02, thick);
  a = (1.0 - (1.0 - fres) * s) * e;
  colP = (mix(underX, refl, fres) + spec) * e;
#endif

  // ---------------------------------------------------------------- foam
  // How much white water there could be here (smooth fields only); the textured lace below runs only
  // where this is not zero (most of the open sea never pays for it).
  float brkNext = d0 > 0.0 ? breaking(d0, lastN + 1.0, P.xz) : 0.0;
  float uNext = fract(theta) - 1.0;                              // phase until the next crest (< 0)
  float wFaceMax = 0.075;
  float faceZone = brkNext * sstep(-wFaceMax, -0.006, uNext) * (1.0 - sstep(-0.004, 0.0, uNext));
  float surfZone = (faceZone + brkPrev * (exp(-age / 0.6) + exp(-age / 2.8)) + sstep(0.55, 0.9, sw.y) * exp(-abs(sw.x) * 60.0))
                 * sstep(0.02, 0.25, d0 + 0.4);
  float sheet = 1.0 - sstep(-0.05, 0.6, d0);
  float contact = max(1.0 - sstep(0.0, mix(0.9, 2.6, 1.0 - inCove), rockD), obstacle * (1.0 - sstep(0.05, 0.6, thick)));
  contact = max(contact, 0.5 * pocketW);    // the water lapping into a rock's undercut: a thin lace only
  // v7: the surge around the rocks reaches out to ~3 m after a strong crest (rockFoam below), and the last
  // splash's foam (uSplash) lingers where it fell
  float nearRockF = (1.0 - sstep(0.0, 4.5, rockD)) * sstep(-0.3, 0.2, d0);
  float splashAge = t - uSplash.z;
  float splashF = splashAge > 0.0 && splashAge < 9.0 ? uSplash.w * (1.0 - sstep(2.0, 6.5, length(P.xz - uSplash.xy))) : 0.0;
  // the distant rock's feet: white water lapping a few metres out from the stacks and H1, pulsing with the
  // swell. At 400–700 m one pixel row spans tens of metres of sea, so the band is widened to about half a
  // row along the view (two probes behind this point: is the rock right there?) but never sideways
  float farFoot = 0.0;
  if (uFarOn > 0.5 && dist > 150.0) {
    vec2 dir = normalize(P.xz - cameraPosition.xz);
    float row = length(fpy);                       // metres of sea one pixel row spans here (40-80 m)
    // Is the rock's foot within about one row behind this point? Four probes along the view ray (the
    // 4 m map would slip between two); outside the map farRockAt returns 'none' without a fetch, so only
    // the ~10 rows at the stacks' and H1's distance pay for them.
    float rB = 24.0;
    for (int i = 1; i <= 4; i++) rB = min(rB, farRockAt(P.xz + dir * (3.0 + 0.3 * float(i) * row)));
    if (rB < 3.0) {
      float r0 = farRockAt(P.xz);
      float swell = fract(swellClock(t + sea.g + 0.013 * (P.x - P.z)).x);
      // broken: the white water gathers in patches along the foot (coarse fbm, drifting slowly; fixed
      // lod: this branch is not uniform)
      float patchy = sstep(0.36, 0.62, textureLod(uFoam, P.xz * 0.021 + vec2(0.0011, -0.0007) * t, 3.0).b);
      // (the real band is ~6-10 m of white water, a fraction of the 40-80 m row; drawn as the whole row:
      // art direction asks for a line that just reads after the haze, which takes most of its contrast)
      // (v11n: the pulse rises over the first 3 % of the cycle and has decayed to 0 by its end: no step)
      farFoot = sstep(-0.5, 1.5, r0) * (1.0 - sstep(0.5, 3.0, rB)) * (0.7 + 0.3 * sstep(0.0, 0.03, swell) * (exp(-swell * 2.2) - 0.11) / 0.89)
              * mix(0.2, 1.0, patchy);
    }
  }
  // (v8 fix round) how fast the film thickens per pixel (outside the branch: derivatives need uniform flow)
  float thickPx = abs(dFdx(thick)) + abs(dFdy(thick));
  float foam = 0.0, amt = 0.0;
  vec3 dbgFoam = vec3(0.0);     // ?waterdebug=15: (surf, swash, rock) white-water amounts
  if (surfZone + sheet + contact + farFoot + nearRockF + splashF > 0.002) {
    float lace = texture2D(uFoam, fuv * 0.42).r * 0.6 + texture2D(uFoam, rot2(0.8, 0.6) * fuv * 1.1 + 0.37).r * 0.55;
    float cells = texture2D(uFoam, fuv * 0.09 + 0.2).g;
    float dissolve = texture2D(uFoam, fuv * 0.21 + 0.6).b;

    // bore face of the approaching crest, and the white water it leaves behind
    float wFace = mix(0.03, wFaceMax, texture2D(uFoam, P.xz * 0.05 + 0.13).a);   // roller width varies along the crest
    float face = brkNext * sstep(-wFace, -0.006, uNext) * (1.0 - sstep(-0.004, 0.0, uNext));
    float trail = brkPrev * (exp(-age / 0.6) * 0.8 * mix(0.55, 1.25, cells) + exp(-age / 2.8) * 0.6 * cells);
    // the lip whitening where it is just starting to break
    float lip = sstep(0.55, 0.9, sw.y) * (1.0 - sstep(0.9, 1.0, sw.y)) * exp(-abs(sw.x) * 60.0) * 0.6;
    // (v7: the white water varies along each crest, so the bore never draws one even line across the bay;
    // each crest keeps its own pattern from its face to its trail, so nothing pops as it passes)
    vec2 cq = P.xz * vec2(0.021, 0.05) + vec2(0.29, 0.61);
    float mT = mix(0.4, 1.2, sstep(0.28, 0.7, texture2D(uFoam, cq + 0.173 * lastN).b));
    float mF = mix(0.4, 1.2, sstep(0.28, 0.7, texture2D(uFoam, cq + 0.173 * (lastN + 1.0)).b));
    float surf = (face * mF + trail * mT + lip * mix(mT, mF, step(0.5, fract(theta)))) * sstep(0.02, 0.25, d0 + 0.4);
    // v9: in the last metre before the beach the bore's white water drew one even strip along the left
    // rock's foot (the 20-50 m pattern above is too broad there): a finer ~8 m pattern per crest tears it
    float fineS = sstep(0.28, 0.72, texture2D(uFoam, P.xz * vec2(0.12, 0.2) + 0.311 * lastN + 0.05).b);
    float fineM = mix(1.0, mix(0.2, 1.15, fineS), 1.0 - sstep(0.4, 1.6, d0));
    surf *= fineM;

    // swash: a bright edge on the uprush, a thinning lace sheet as it drains back
    // (v8 fix round) on the flat left beach a ±1 cm lace swing drew an even-width strip whose landward side
    // was the waterline itself: a white band with a hard straight edge. Now the lace moves the band ±2.5 cm
    // and the band's width varies along the shore, its landward side is eroded too (in places the thin film
    // runs clear ahead of the foam), and once the uprush ends the edge breaks into patches.
    float wclk = uWaveCycle + ph;
    float alongS = sstep(0.25, 0.72, texture2D(uFoam, P.xz * 0.034 + vec2(0.011, 0.004) * wclk).b);
    float thickL = thick + (lace - 0.45) * 0.05;                   // the edge is lace, not a contour line
    // (v11n: the band widens and closes up with the new uprush instead of switching back at the wrap)
    float run = upr * (1.0 - sstep(0.45, 0.8, ph));                // 0 at the wrap, 1 while the uprush runs
    float bandW = mix(0.025, 0.05, alongS) * mix(0.45, 1.0, run);
    float edge = (1.0 - sstep(0.0, bandW, thickL)) * sstep(-0.012, 0.004, thickL) * sheet;
    edge *= mix(1.0, sstep(0.35, 0.65, lace), 1.0 - upr * (1.0 - sstep(0.3, 0.5, ph)));
    // where the water meets a steep rise (the shelf and the rock feet behind the reeds) the band is only a
    // pixel or two wide on screen: a drawn contour line, not foam — it fades out there
    edge *= sstep(1.5, 5.0, bandW / max(thickPx, 1e-6));
    // v9: within a few metres of a rock (the left rock's foot) the edge still drew one straight bright line:
    // there it comes and goes in short patches (a ~3 m field drifting with the waterline clock)
    float rockPatch = sstep(0.36, 0.62, texture2D(uFoam, P.xz * 0.16 + vec2(0.013, -0.007) * wclk + 0.47).b);
    float nearR3 = 1.0 - sstep(1.0, 5.0, rockD);
    edge *= mix(1.0, rockPatch, nearR3);
    float uprush = upr * (1.0 - sstep(0.36, 0.58, ph));
    // the edge carries foam while it runs up and early in the backwash, in broken patches; the sheet's lace
    // thins out through the backwash (v11n: and builds up with the new bore instead of appearing at once)
    float swash = edge * mix(0.15, 0.75, uprush) * mix(0.35, 1.2, cells)
                + sheet * sstep(0.0, 0.04, thick) * upr * (1.0 - sstep(0.08, 0.7, ph)) * 0.45 * cells;
    // v7: the swash edge is not one even line along the whole beach: its foam comes and goes along the shore
    // (a broad pattern drifting with the waterline clock, so it never pops at a cycle wrap), and the
    // backwash leaves scattered islands of foam that drain seaward and thin out
    swash *= mix(0.3, 1.3, alongS);
    float isl = texture2D(uFoam, fuv * 0.12 + vec2(0.37, 0.11) + 0.021 * wclk).b * 0.75 + lace * 0.3;
    swash += sheet * sstep(0.0, 0.03, thick) * sstep(0.4, 0.55, ph) * (1.0 - sstep(0.7, 0.98, ph))
           * sstep(0.62, 0.86, isl) * mix(0.25, 0.6, alongS);
    swash *= Sw;

    // water meeting rock: surge foam when a crest arrives, a thin lapping ring otherwise
    // (v11n: the surge builds over a quarter second instead of flashing on in one frame)
    float rock = contact * (0.18 + 0.75 * exp(-age / 2.0) * sstep(0.0, 0.25, age)) * mix(0.5, 1.0, 1.0 - inCove) * mix(0.5, 1.1, cells);
    // v9: the lapping ring hugged every rock at one even width: now its reach wanders along the rock (a
    // ragged 1-2 m field on the distance) and it gathers in pockets, thinning to almost nothing between them
    // (the same pockets break up the surge foam below: where it ran onto the sand beside the left rock it
    // lay as one bright strip along the rock's foot)
    float pockets = mix(0.15, 1.0, sstep(0.34, 0.64, texture2D(uFoam, P.xz * 0.12 + vec2(0.0031, -0.0017) * t + 0.83).b));
    {
      float rr = rockD + (texture2D(uFoam, P.xz * 0.31 + 0.12).b - 0.5) * 1.3 + (lace - 0.5) * 0.35;
      float ringR = 1.0 - sstep(0.0, mix(0.7, 2.2, 1.0 - inCove), rr);
      rock *= mix(1.0, ringR * pockets, 1.0 - obstacle);
    }
    // v7 contact foam: each crest that reaches a rock throws a surge of white water out from its foot (up to
    // ~1–3 m with the crest's strength), which lingers and drifts outward for a few seconds as torn lace
    // before it dissolves; the edge of the patch is ragged (noise on the distance), never a contour ring
    if (nearRockF > 0.0) {
      float rx = texture2D(uRock, gridUV(P.xz + vec2(1.5, 0.0))).r - rockD;
      float rz = texture2D(uRock, gridUV(P.xz + vec2(0.0, 1.5))).r - rockD;
      vec2 outDir = normalize(vec2(rx, rz) + 1e-5);
      float Sc = crestStrength(lastN) * mix(0.8, 1.0, 1.0 - inCove);
      float spread = 1.0 - exp(-age / 0.7);
      vec2 ruv = P.xz - outDir * (0.4 + 1.1 * spread);
      float laceR = texture2D(uFoam, ruv * 0.47 + 0.19).r;
      // (v8 fix round: along the low shelf behind the reeds the patch read as a white strip with a straight
      // seaward edge — the 7 m noise barely bends it over a few metres; a 1.8 m octave and more lace now tear
      // the edge, and the patch thins in places along the rock)
      float ragM = texture2D(uFoam, P.xz * 0.55 + 0.41).b - 0.5;
      float rag = (texture2D(uFoam, P.xz * 0.13 + 0.71).b - 0.5) * 1.6 + (laceR - 0.5) * 1.1 + ragM * 1.5;
      float reach = 0.35 + (0.6 + 2.6 * Sc * Sc) * spread;
      float band = (1.0 - sstep(reach * 0.3, reach, rockD + rag))
                 * mix(0.4, 1.0, sstep(0.3, 0.7, texture2D(uFoam, P.xz * 0.27 + 0.9).b));
      float linger = exp(-age / 3.4) * sstep(0.0, 0.25, age);
      // (v11n: the whole patch thins away over the last 40 % of the cycle and the next one builds up from
      // nothing: its 0.2 floor used to stay at full reach until the next crest, then the patch shrank from
      // ~3 m to 0.35 m and its lace jumped in one frame)
      float rockFoam = band * (0.2 + 1.3 * Sc * linger) * sstep(0.0, 0.25, age) * (1.0 - sstep(0.6, 1.0, theta - lastN))
                     * mix(0.5, 1.2, cells);
      rock = max(rock, rockFoam * nearRockF * mix(pockets, 1.0, sstep(0.3, 1.2, d0)));
    }
    // the last splash's foam: falls in a patch around the burst, spreads a little and dissolves (~6 s)
    if (splashF > 0.0) {
      float r = length(P.xz - uSplash.xy) + (texture2D(uFoam, P.xz * 0.21 + 0.33).b - 0.5) * 2.2;
      float rad = 1.2 + 3.0 * (1.0 - exp(-splashAge / 1.2));
      rock = max(rock, splashF * (1.0 - sstep(rad * 0.4, rad, r)) * sstep(0.2, 0.7, splashAge) * exp(-splashAge / 2.6) * 1.3);
    }

    amt = clamp(surf + swash + rock, 0.0, 1.4);
    dbgFoam = vec3(surf, swash, rock);
    // dissolve: dense foam fills the lace, thin foam keeps only its brightest filaments
    float thr = 1.0 - clamp(amt, 0.0, 1.0) * 0.92 + (dissolve - 0.5) * 0.25;
    foam = sstep(thr - 0.14, thr + 0.14, lace) * clamp(amt * 1.4, 0.0, 1.0);
    foam = max(foam, face * mF * min(fineM, 1.0) * sstep(0.3, 0.62, lace * 0.75 + cells * 0.65) * 0.8);   // the roller: dense, torn
    // distant foam: let the lace average out instead of sparkling
    foam = mix(foam, clamp(amt, 0.0, 1.0) * 0.45, sstep(0.05, 0.4, fEff));
    foam = max(foam, farFoot);
  }
  // white water is lit by the sun, the whole sky and (from below) light scattered off the sand
  vec3 foamCol = FOAM_ALB * ((Ekey * (max(dot(N, uKeyDir), 0.0) * 0.8 + 0.2) * litSurf + Esky) / PI + under * 0.35);
  // foam lies on top of the water, never on the bare sand past its edge
  float fa = foam * 0.94 * sstep(0.0, 0.006, thick);
  colP = colP * (1.0 - fa) + foamCol * fa;
  a = a * (1.0 - fa) + fa;
  gl_FragColor = vec4(colP, a);
  if (uDebug > 0.5) {
    vec3 dv = uDebug < 1.5 ? under : uDebug < 2.5 ? refl * fres : uDebug < 3.5 ? vec3(foam, amt, farFoot)
            : uDebug < 4.5 ? N * 0.5 + 0.5 : uDebug < 5.5 ? vec3(thick, colH, pathV) * 0.25 : uDebug < 6.5 ? vec3(fres, rough * 4.0, sqrt(lostVar) * 10.0)
            : uDebug < 7.5 ? vec3(sw.x + 0.5, sw.y, d0 * 0.2) : uDebug < 8.5 ? refl : uDebug < 9.5 ? spec : uDebug < 10.5 ? dbgRefl : uDebug > 14.5 ? dbgFoam : dbgW;
    gl_FragColor = vec4(dv, 1.0);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`);
}
