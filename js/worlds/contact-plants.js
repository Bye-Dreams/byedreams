// ─────────────────────────────────────────────────────────────────────────────
//  Contact world — the hill's flowering and leafy plants (js/worlds/contact-plants.js), v11h (docs/BRIEF_V11.md
//  Part H: "it will like just a stretch and play on an image rather than being a free flowing 3D asset").
//  The hill's FORM, camera and sky are unchanged; this only dresses the existing slope (contact-hill.js passes
//  its heightAt / crestOf / clearings / path / shared uniforms).
//
//  REAL GEOMETRY, no painted cards (the v11c/v11d atlas cards bent like a stretched picture and are retired):
//    · every stem is a curved ribbon whose bend grows along its length (stiff at the foot, θ(s) = a·s^1.6, plus a
//      heavy head's nod), integrated in the vertex shader, so it bends as a stem and not as a picture
//    · leaves, umbel rays and spikelets are small ribbons ATTACHED to their stem: each takes the stem's position
//      and tangent where it grows (t), stands off at its own angle and azimuth, droops under its weight, is pushed
//      along by the wind, flutters and twists about its midrib on its own clock
//    · florets are small camera-facing discs riding the tips of their rays / their place on the spike, so a
//      flower head sways on its stem and its florets shiver with it
//  The wind is the shared field (js/lib/wind-field.js via the hill's GLSL: the same gust fronts, the same big
//  blows) with per-stem stiffness; each stem leans its own way (own lean + yaw) and the wind's push is added to it
//  as a vector, so fronds arching into the wind straighten and those arching with it bow further; the tip traces a
//  small ellipse (a slight sway across the wind), never a single plane.
//
//  Species (iS.z):
//    0 grass tuft blades   1 dry tuft blades   2 dark sedge blades      (small clumps that fan out from one foot)
//    3 umbel (white, yarrow / wild carrot: rays and florets)            4 flower spike (lupin-like: whorled florets)
//    5 small leafy herb (a few stems with oval leaves)                   6 fern (arching fronds, paired pinnae)
//    7 wild oat (nodding stem, hanging spikelets)                        8 thrift (wiry stems, tiny rose heads)
//  Planted as ACCENTS on an open grass slope (Part H: the grass takes the hill back; no shrub masses): a hero group
//  at the lower right, drifts of one flower in the clearings, small clumps scattered in many sizes, oats on the
//  right of the crest; nothing pale in the lower-left corner ("Back to the cove"), no tall stems in the upper-left
//  / middle sky (hill.inThinZone).
//
//    createPlants(THREE, hill) → { mesh (Group), ready: Promise, counts, count, spots, dispose() }
//      hill = { heightAt, crestOf, clearings, pathX(d), uniforms (shared: uTime, uPxScale, uWdir, uSwell, uFogK,
//               uDim, uBlow, cFog, cSheen, uCrest…), rng, sizeRng, blowGLSL, blowBend, blowGust, inThinZone(a, r) }
// ─────────────────────────────────────────────────────────────────────────────
import { loadTexture } from '../lib/assets.js';
import { HILL_GUST_GLSL } from './contact-field.js';
import { SPEED, BASE } from '../lib/wind-field.js';

/** real scanned leaves (CC0: Poly Haven shrub_03, ambientCG LeafSet014/024), 4 tiles of 256 x 320, petiole at
 *  the bottom centre (tools/contact_plants.py): the herbs' broad leaves wear them */
export const LEAVES_URL = 'assets/contact/plants-leaves.webp';
const LEAF_TILES = 4, LEAF_ASPECT = 256 / 320;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2, GOLD = 2.39996;

/** the crest's distance by bearing, as a GLSL lookup (uCrest: 33 samples over bearing −1.2 … 1.2 rad) */
export const CREST_GLSL = /* glsl */`
uniform float uCrest[33];
float crestDist(float a) {
  float f = clamp((a + 1.2) / 2.4, 0.0, 1.0) * 32.0;
  int i = int(min(floor(f), 31.0));
  return mix(uCrest[i], uCrest[i + 1], f - float(i));
}`;

/** (v11p, Part P "the front should be slightly darker, further away slightly lighter because of atmospheric
 *  perspective") the hill's aerial perspective, shared by its grass, ground and plants: the nearest foreground a
 *  little darker, the far slope and the crest lighter and hazier toward the sky's colour (cFog, uFogK) */
export const AERIAL_GLSL = /* glsl */`
vec3 aerial(vec3 col, float d) {
  col *= mix(0.72, 1.0, smoothstep(0.6, 7.5, d));
  return mix(col, cFog, 1.0 - exp(-d * uFogK));
}`;
/** (v11p, Part P) how lively the wind is at this moment (0 a calm spell … 1 a gust): the small constant motions
 *  (flutter, sway, the leaves' rock) follow it, so the hill rests in the lulls instead of always moving */
export const LIVELY_GLSL = /* glsl */`
float lively(float s1) { return 0.45 + 0.55 * clamp((s1 - ${BASE.toFixed(3)}) / ${(1 - BASE).toFixed(3)} * 2.2, 0.0, 1.0); }`;
/** (v11q, Part Q) the pointer: each push is an event (where on the ground, when, how hard: the cursor's SPEED, and
 *  the sweep's direction); a plant near it answers like a damped spring: pushed along the sweep within ~0.1 s, then
 *  swaying back with one gentle overshoot, settled in ~2 s (never snapping back). PUSH_N events (contact-hill.js
 *  writes them); uPushBox bounds the live ones, so the plants elsewhere skip the loop. */
export const PUSH_N = 32;     // (~2 s of a fast sweep at one event per 60 ms: a slot is reused only once its spring has settled)
export const PUSH_GLSL = /* glsl */`
uniform vec4 uPushA[${PUSH_N}];  // x, d (m, viewer), start (world clock s), amplitude (rad)
uniform vec4 uPushB[${PUSH_N}];  // sweep direction (x, d), radius (m), -
uniform vec4 uPushBox;           // the live events' bounds: x0, d0, x1, d1
vec2 pushAt(vec2 xd) {
  if (xd.x < uPushBox.x || xd.x > uPushBox.z || xd.y < uPushBox.y || xd.y > uPushBox.w) return vec2(0.0);
  vec2 v = vec2(0.0);
  for (int i = 0; i < ${PUSH_N}; i++) {
    vec4 A = uPushA[i];
    float age = uTime - A.z;
    if (age <= 0.0 || age > 3.0) continue;
    vec4 B = uPushB[i];
    vec2 dv = xd - A.xy;
    float f = exp(-dot(dv, dv) / (B.z * B.z));
    if (f < 0.02) continue;
    float resp = (1.0 - exp(-age / 0.09)) * exp(-age / 0.62) * cos(age * 2.6);
    vec2 dir = normalize(B.xy * 1.2 + dv / max(length(dv), 0.03) * 0.45 + vec2(1e-4, 0.0));
    v += dir * (A.w * f * resp);
  }
  return v;
}`;

const PLANT_VS = /* glsl */`
in vec4 iA;      // stem: world x, y, z of its foot, height (m)
in vec4 iB;      // stem: width (m), own lean (rad), rnd, stiffness (0 limp … 1 stiff)
in vec4 iS;      // stem: own lean's yaw (rad, viewer frame), head nod (rad), species, colour variant
#if defined(PART) || defined(FLORET)
in vec4 iE;      // part: where on the stem (t), azimuth about the stem (rad), length (m), angle off the stem (rad)
in vec4 iF;      // part: kind (0 leaf, 2 ray, 3 oval leaf, 4 spikelet; 1 floret), width / size (m), droop, rnd
#endif
uniform float uTime, uSwell, uPxScale;
uniform vec2 uWdir;
out float vT;        // along the stem (stems) / along the part (leaves) / the floret's place on its stem
out float vStemT;    // where on its stem this piece grows (the foot of the clump is in shade)
out float vSide;
out float vDepth;
out float vG;
out float vWarm;
out float vShade;
flat out vec4 vInfo; // species, colour variant, part kind (−1 stem), rnd
#ifdef FLORET
out vec2 vQ;
#endif
${HILL_GUST_GLSL}
${CREST_GLSL}
${LIVELY_GLSL}
${PUSH_GLSL}
#pragma blow
const vec3 UP = vec3(0.0, 1.0, 0.0);
const vec3 LIGHT = vec3(0.33, 0.86, -0.39);
vec2 strength2(vec2 xd, float t1, float t0) {
  vec2 w = uWdir;
  float s = dot(xd, w), c = -xd.x * w.y + xd.y * w.x;
  float p1 = 0.07 * sin(c * 0.09 + 1.1), p2 = 0.37 + 0.05 * sin(c * 0.13 + 2.3);
  float cell = 0.6 + 0.4 * sin(c * 0.05 + 0.019 * t1);
  float a1 = t1 * ${SPEED.toFixed(3)} - s, a0 = t0 * ${SPEED.toFixed(3)} - s;
  vec2 g = vec2(0.65 * windFront(a1 / 38.0 + p1) + 0.45 * windFront(a1 / 23.0 + p2),
                0.65 * windFront(a0 / 38.0 + p1) + 0.45 * windFront(a0 / 23.0 + p2));
  g = clamp(g * cell, 0.0, 1.0);
  return ${BASE.toFixed(3)} + ${(1 - BASE).toFixed(3)} * g * (0.4 + 0.6 * uSwell)   /* (v11t, Part T "not really moving": the lulls keep 40 % of the gusts) */;
}
// the stem's tip leans toward a horizontal vector (length = bend, rad): its own lean plus the wind's push
vec3 bendVec(vec3 base, float rnd, float k, float own, float ownYaw, out float g, out vec3 wdir) {
  vec2 xd = vec2(base.x, -base.z);
  float lag = 0.12 + 0.45 * rnd * (0.5 + k);
  vec2 ss = strength2(xd, uTime - lag, uTime - lag - 0.6 - 0.7 * k);
  float s1 = ss.x, s0 = ss.y;
  float b1 = blowAt(xd, uTime - lag), b0 = blowAt(xd, uTime - lag - 0.5 - 0.5 * k);
  g = clamp(s1 + BLOW_G * b1, 0.0, 1.0);
  float nearK = 1.0 - smoothstep(2.5, 11.0, length(xd));
  float limp = 1.0 - k;
  float lv = lively(s1);
  // (v11q, Part Q "slightly bigger sways in general, and more with the wind")
  float fl = sin(uTime * (2.7 + rnd * 2.6) + rnd * 40.0 + base.x * 0.7) * (0.03 + 0.11 * s1 + 0.03 * b1) * (0.45 + 0.55 * nearK) * limp * lv;
  // the windswept lean with the breeze; (v11p, Part P "some plants face towards the left") about 3 in 10 stems lean
  // the other way at rest (to the left, or near upright), so the hill is not all combed to the right
  // (v11q, Part Q: fewer and gentler, near upright rather than combed left, where the left ones looked awkward)
  float sweep = fract(rnd * 3.71) < 0.2 ? -(0.03 + 0.12 * fract(rnd * 9.13)) * (1.0 - 0.5 * k) : (0.16 + 0.16 * rnd) * (1.0 - 0.6 * k);
  // (v11t, Part T) a continuous gentle sway at all times, travelling across the hill with the breeze (a windy hilltop)
  float wave = sin(uTime * (0.85 + 0.35 * rnd) - dot(xd, uWdir) * 0.42 + rnd * 2.0) * (0.07 + 0.05 * s1) * limp;
  float w = sweep + 1.22 * windBend(s1, k) + 0.58 * (s1 - s0) * limp + fl + wave;
  w += BLOW_BEND * b1 * (1.0 - 0.8 * k) + 0.22 * (b1 - b0) * limp;
  float yaw = atan(uWdir.y, uWdir.x) + (fract(rnd * 7.31) - 0.5) * 0.5;
  wdir = vec3(cos(yaw), 0.0, -sin(yaw));                         // viewer (x, d) → world (x, −z)
  vec3 perp = vec3(-wdir.z, 0.0, wdir.x);
  float sway = sin(uTime * (1.1 + 0.9 * rnd) + rnd * 23.0) * (0.036 + 0.09 * s1) * limp * lv;
  vec2 pv = pushAt(xd) * (1.0 - 0.6 * k);                         // (v11q) the pointer's push
  return vec3(cos(ownYaw), 0.0, -sin(ownYaw)) * own + wdir * w + perp * sway + vec3(pv.x, 0.0, -pv.y);
}
float thetaAt(float s, float a, float nod) { return a * pow(s, 1.6) + nod * s * s * s * s; }
// the stem's centre line at t (0 foot … 1 tip) and its tangent there: the bend grows along the stem
void stemFrame(float t, float h, float a, float nod, vec3 dir, vec3 base, out vec3 p, out vec3 tang) {
  p = base;
  float ds = t / 8.0;
  for (int i = 0; i < 8; i++) {
    float th = thetaAt((float(i) + 0.5) * ds, a, nod);
    p += (dir * sin(th) + UP * cos(th)) * (h * ds);
  }
  float th = thetaAt(t, a, nod);
  tang = dir * sin(th) + UP * cos(th);
}
void main() {
  vec3 base = iA.xyz;
  float h = iA.w, rnd = iB.z, k = iB.w;
  float g; vec3 wdir;
  vec3 V = bendVec(base, rnd, k, iB.y, iS.x, g, wdir);
  float a = length(V);
  vec3 dir = a > 1e-4 ? V / a : wdir;
  a = 1.45 * tanh(a / 1.45);                                      // never past lying flat
  float nod = iS.y * (1.0 + 0.3 * g);
  vec2 xw = vec2(base.x, -base.z);
  float al0 = atan(xw.x, max(0.01, xw.y));
  vWarm = smoothstep(-3.0, -0.2, length(xw) - crestDist(al0)) * (0.45 + 0.55 * smoothstep(-0.5, 0.6, al0));
  vG = g;
  vec3 p;
#if defined(PART) || defined(FLORET)
  float pt = iE.x, pr = iF.w;
  vec3 P, T;
  stemFrame(pt, h, a, nod, dir, base, P, T);
  // (v11k, Part K "these plants have weird movements") the part's frame is the stem's REST frame (azimuth 0 = the
  // stem's own lean yaw, fixed per stem) carried by the smallest rotation that takes the upright onto the stem's
  // tangent here. It used to be built from the bend's direction, which swings with every gust as the wind's push
  // and the stem's own lean trade places: every leaf then spun about its stem. Now a leaf keeps its place round the
  // stem and only tilts with the stem's local bend.
  vec3 own0 = vec3(cos(iS.x), 0.0, -sin(iS.x));
  vec3 ax = cross(UP, T);
  float sn = length(ax), cs = T.y;
  vec3 N0 = own0;
  if (sn > 1e-4) { vec3 kx = ax / sn; N0 = own0 * cs + cross(kx, own0) * sn + kx * dot(kx, own0) * (1.0 - cs); }
  N0 = normalize(N0 - T * dot(N0, T));
  vec3 S0 = normalize(cross(T, N0));
  // each part flutters on its own clock (livelier in the gusts, less on the stiffer plants); broad leaves are
  // heavier: slower and smaller. It lifts and lowers the part about its point on the stem; it barely swings it
  // round the stem (a rigid swing about the stem read as flapping)
  bool broad = iF.x > 2.5 && iF.x < 3.5;
  float fq = broad ? 1.6 + 1.5 * pr : 3.2 + 2.2 * pr;
  float lvp = lively(g);
  float flt = sin(uTime * fq + pr * 40.0 + pt * 2.0) * (0.03 + 0.12 * g) * (1.0 - 0.5 * k) * (broad ? 0.7 : 1.0) * lvp;
  float phi = iE.y + 0.12 * flt, al = iE.w + flt;
  vec3 radial = cos(phi) * N0 + sin(phi) * S0;
  vec3 L0 = normalize(T * cos(al) + radial * sin(al));
  vec3 Bv = vec3(0.0, -iF.z, 0.0) + wdir * (0.08 + 0.3 * g) * (1.0 - 0.7 * k) * (0.4 + iF.z);
  float L = iE.z;
  vStemT = pt;
  vInfo = vec4(iS.z, iS.w, iF.x, pr);
#ifdef FLORET
  {
  vec3 c = P + L * (L0 + Bv);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float depth = -(viewMatrix * vec4(c, 1.0)).z;
  float sz = max(iF.y, 1.5 * depth / uPxScale);                  // far florets stay a pixel or so, never shimmer
  p = c + (right * position.x + up * position.y) * sz;
  vQ = position.xy * 2.0; vT = pt; vSide = 0.0; vShade = 1.0;
  }
#else
  {
  float u = position.y;
  vec3 cU = P + L * (L0 * u + Bv * u * u);
  vec3 Lt = normalize(L0 + 2.0 * Bv * u);
  vec3 Wd = cross(radial, T);
  Wd = dot(Wd, Wd) > 1e-6 ? normalize(Wd) : S0;
  // rocks gently about its midrib (v11k: slower and smaller; the old 6–10 Hz rock stuttered at the frame rate)
  float tw = sin(uTime * (broad ? 1.9 + 1.4 * pr : 3.0 + 2.0 * pr) + pr * 17.0) * (0.06 + 0.2 * g) * (1.0 - 0.6 * k) * (broad ? 0.75 : 1.0) * lvp;
  vec3 Nn = normalize(cross(Lt, Wd));
  Wd = normalize(Wd * cos(tw) + Nn * sin(tw));
  Wd = normalize(Wd - Lt * dot(Wd, Lt) + 1e-5);
  vec3 toC = normalize(cameraPosition - cU);
  vec3 camS = normalize(cross(Lt, toC));
  // half turned toward the eye (v11k: continuously; the old sign flip snapped a leaf over as it passed edge-on)
  Wd = normalize(Wd + camS * dot(camS, Wd) * 0.45);
  float kind = iF.x;
  // the outline: lanceolate leaf, oval leaf, thin ray, narrow spikelet
  float prof = kind < 0.5 ? pow(max(0.0, sin(3.14159 * pow(u, 0.7))), 0.85)
             : kind < 2.5 ? 1.0 - 0.4 * u
             : kind < 3.5 ? 1.0                                       // a scanned leaf: its outline is in the texture
             : pow(max(0.0, sin(3.14159 * u)), 0.7);
  float depth = -(viewMatrix * vec4(cU, 1.0)).z;
  float wdt = iF.y * prof;
  if (kind > 1.5 && kind < 2.5) wdt = max(wdt, 0.9 * depth / uPxScale);
  p = cU + Wd * (position.x * wdt);
  vec3 n = normalize(cross(Lt, Wd));
  vShade = 0.45 + 0.55 * abs(dot(n, LIGHT));
  vT = u; vSide = position.x * 2.0;
  }
#endif
#else
  {
  // a stem or a blade: a ribbon along the curved centre line
  float t = position.y;
  vec3 P, T;
  stemFrame(t, h, a, nod, dir, base, P, T);
  vec3 toC = normalize(cameraPosition - P);
  vec3 camS = cross(T, toC);
  camS = dot(camS, camS) > 1e-6 ? normalize(camS) : vec3(1.0, 0.0, 0.0);
  float blade = step(iS.z, 2.5);
  // a blade shows its flat face to the way it bends (half turned to the eye); a stem is round (faces the eye)
  vec3 face = normalize(cross(UP, dir) + 1e-4);
  // (v11k: continuous in the face's turn, no sign flip, so a blade never snaps over as it turns edge-on)
  float fc = dot(face, camS);
  vec3 side = normalize(camS + blade * face * (fc / (sqrt(abs(fc)) + 0.05)));
  float taper = blade > 0.5 ? pow(max(0.0, 1.0 - t), 0.75) : mix(1.0, 0.65, t);
  float depth = -(viewMatrix * vec4(P, 1.0)).z;
  float wdt = max(iB.x, (blade > 0.5 ? 1.05 : 0.85) * depth / uPxScale) * taper;
  p = P + side * (position.x * wdt);
  vec3 n = normalize(cross(T, side));
  vShade = blade > 0.5 ? 0.55 + 0.45 * abs(dot(n, LIGHT)) : 1.0;
  vT = t; vStemT = t; vSide = position.x * 2.0;
  vInfo = vec4(iS.z, iS.w, -1.0, rnd);
  }
#endif
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vDepth = -vp.z;
  gl_Position = projectionMatrix * vp;
}`;

const PLANT_FS = /* glsl */`
precision highp float;
in float vT;
in float vStemT;
in float vSide;
in float vDepth;
in float vG;
in float vWarm;
in float vShade;
flat in vec4 vInfo;
#ifdef FLORET
in vec2 vQ;
#endif
uniform vec3 pDeep, pGreen, pViolet, pOchre, pTeal, pOlive, pSedge, pStem, pTip, pPeach, pWhite, pLilac, pYellow, pRose, pSeed, cFog, cSheen;
uniform float uFogK, uDim, uLeafOn;
uniform sampler2D tLeaf;
out vec4 fragColor;
${AERIAL_GLSL}
void main() {
  float sp = vInfo.x, vr = vInfo.y, part = vInfo.z, rnd = vInfo.w;
  vec3 col; float a = 1.0;
  // the plant's leaf colour: a desaturated green leaning to teal, olive or violet by plant
  vec3 leaf = vr < 0.4 ? pGreen : vr < 0.65 ? pTeal : vr < 0.85 ? pOlive : pViolet;
  if (sp > 5.5 && sp < 6.5) leaf = mix(pGreen, pOlive, 0.4);
  leaf *= 0.86 + 0.28 * fract(rnd * 17.3);
#ifdef FLORET
  float r = length(vQ);
  a = 1.0 - smoothstep(0.62, 1.0, r);
  if (sp > 3.5 && sp < 4.5) {
    // a pea flower seen from the side: a broad banner above, a small keel below it
    float ban = length((vQ - vec2(0.0, 0.25)) * vec2(1.0, 1.55));
    float keel = length((vQ - vec2(0.12, -0.42)) * vec2(1.7, 2.1));
    a = max(1.0 - smoothstep(0.6, 0.85, ban), 1.0 - smoothstep(0.6, 0.85, keel));
    r = min(ban, keel + 0.3);
  }
  if (a < 0.02) discard;
  vec3 fc = sp > 7.5 ? pRose : sp > 3.5 ? (vr < 0.72 ? pLilac : vr < 0.9 ? mix(pLilac, pRose, 0.5) : pWhite) : pWhite;
  // a spike's florets: deeper at the foot of the spike, paler buds toward its tip
  if (sp > 3.5 && sp < 4.5) fc = mix(fc * 0.78, mix(fc, pWhite, 0.25), smoothstep(0.5, 1.0, vT));
  col = fc * (0.8 + 0.2 * fract(rnd * 31.7)) * mix(1.0, 0.78, smoothstep(-0.2, 1.0, -vQ.y)) * mix(0.82, 1.0, smoothstep(0.0, 0.6, r));
  col = mix(col, pPeach * 0.95, vWarm * 0.22);
#else
  if (part < -0.5) {
    if (sp < 0.5) {
      col = mix(pDeep, mix(pGreen, pOlive, vr), pow(vT, 1.1) * (0.6 + 0.4 * fract(rnd * 9.1)));
      col = mix(col, pTip, smoothstep(0.55, 1.0, vT) * 0.28);
    } else if (sp < 1.5) {
      col = mix(pDeep, mix(pOchre, pSeed, vr), smoothstep(0.0, 0.75, vT));
      col = mix(col, pSeed * 1.12, smoothstep(0.6, 1.0, vT) * 0.45);
    } else if (sp < 2.5) {
      col = mix(pDeep, pSedge, smoothstep(0.0, 0.8, vT));
      col = mix(col, pTip * 0.7, smoothstep(0.7, 1.0, vT) * 0.25);
    } else if (sp > 6.5 && sp < 7.5) {
      col = mix(pDeep, mix(pStem, pSeed, 0.6), smoothstep(0.0, 0.8, vT));
    } else {
      col = mix(pDeep, mix(pStem, leaf, 0.35), smoothstep(0.0, 0.7, vT));
    }
    col *= vShade;
    // (2026-12-02, owner: "those black grass, make them lighter") the grass / dry / sedge tufts lifted toward the
    // slope's own lit grass, so a tuft reads as grass in the grass and never as a black clump
    if (sp < 2.5) col = mix(col, mix(pGreen, pTip, 0.5), 0.24) * 1.2;
  } else if (part > 3.5) {
    // an oat's spikelet: straw going grey in the dusk, a lit edge
    col = mix(pSeed * 0.8, pSeed * 1.2, vShade) * (0.85 + 0.25 * (1.0 - abs(vSide)));
  } else if (part > 1.5 && part < 2.5) {
    col = mix(pStem, pTip, 0.15) * (0.75 + 0.25 * vT);              // an umbel's ray
  } else if (part > 2.5 && uLeafOn > 0.5) {
    // a broad leaf wearing a real scanned leaf: the scan's value and veins, its hue pulled into the dusk palette
    float tile = floor(fract(rnd * 7.13) * ${LEAF_TILES.toFixed(1)});
    vec4 tx = texture(tLeaf, vec2((tile + clamp(vSide * 0.5 + 0.5, 0.01, 0.99)) / ${LEAF_TILES.toFixed(1)}, clamp(vT, 0.005, 0.995)));
    a = tx.a;
    if (a < 0.08) discard;
    float lum = dot(tx.rgb, vec3(0.3, 0.59, 0.11));
    vec3 tint = tx.rgb * dot(leaf, vec3(0.3333)) / max(0.05, dot(tx.rgb, vec3(0.3333)));
    float det = pow(clamp(lum / 0.5, 0.0, 2.0), 1.6);               // the scan's veins and serration, a little deepened
    col = mix(leaf * det, tint * det, 0.3) * 1.1;
    col = mix(pDeep, col, 0.3 + 0.7 * vShade);
    col = mix(col, pTip * (lum / 0.5), smoothstep(0.75, 1.0, vShade) * 0.22);
  } else {
    // a leaf: darker at its base and edges, a lighter midrib, lit by the sky on the faces turned up
    if (part > 2.5 && abs(vSide) > pow(max(0.0, sin(3.14159 * pow(vT, 0.85))), 0.6)) discard;   // (an oval outline)
    col = mix(pDeep, leaf, 0.35 + 0.65 * vShade);
    col = mix(col, mix(leaf, pTip, 0.45), (1.0 - smoothstep(0.0, 0.25, abs(vSide))) * smoothstep(0.15, 0.9, vT) * 0.3);
    col *= 0.78 + 0.22 * (1.0 - abs(vSide)) ;
    col = mix(col, pTip, smoothstep(0.6, 1.0, vT) * smoothstep(0.7, 1.0, vShade) * 0.25);
  }
  // the pocket at the foot of each plant: darkest at the ground (value rhythm, contact shade)
  col *= mix(part < -0.5 && sp < 2.5 ? 0.8 : 0.5, 1.0, smoothstep(0.0, 0.35, vStemT));   // (a tuft's foot less deep)
  col = mix(col, cSheen, vG * vG * smoothstep(0.5, 1.0, vT) * 0.18);
  col = mix(col, max(col, pPeach * 0.55), vWarm * smoothstep(0.5, 1.0, vStemT) * 0.25);
#endif
  col *= uDim;
  col = aerial(col, vDepth);                     // (v11p) near darker, far lighter and hazier
  fragColor = vec4(col, a);
}`;

// the plants' palette at blue hour (with the ribbons' own colours in contact-hill.js HILL_COLORS)
export const PLANT_COLORS = {
  pDeep: '#0e1218', pGreen: '#2b3631', pViolet: '#332f45', pOchre: '#5f5040', pTeal: '#213137', pOlive: '#35382f',
  pSedge: '#1a2523', pStem: '#353a40', pTip: '#56627e', pPeach: '#d59c86',
  pWhite: '#a4a7bb', pLilac: '#7468a0', pYellow: '#b0a36a', pRose: '#9d7a8d', pSeed: '#726756',
};

function ribbonGeometry(THREE, segs) {
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pos.push(-0.5, t, 0, 0.5, t, 0); }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
function quadGeometry(THREE) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export function createPlants(THREE, hill) {
  const { heightAt, crestOf, clearings, pathX, uniforms } = hill;
  const R = hill.rng;
  const Z = hill.sizeRng || R;           // sizes from their own stream
  const thin = hill.inThinZone || (() => false);
  const lowLeft = hill.lowLeft || (() => 0);
  const rightOpen = hill.rightOpen || (() => 0);
  /** (v11k) the tall kinds' stem height cap (m) while one is planted (put): low on the open right */
  let hCap = Infinity;
  const TALL = new Set(['umbel', 'spike', 'oat']), LOW_CAP = 0.3;
  const TUFT_CLEAR = 8;   // (2026-12-02) no dark grass tufts this close below the crest (see SP.tuft)
  /** a stem held short by the cap is stiffer (it swings its head less far: no dancing heads low in the grass) */
  const shortK = (k, h, h0) => lerp(k, 0.78, 1 - h / h0);
  const counts = {};
  const S = { A: [], B: [], S: [] };                 // stems and blades
  const L = { A: [], B: [], S: [], E: [], F: [] };   // leaves, rays, spikelets
  const F = { A: [], B: [], S: [], E: [], F: [] };   // florets
  const spots = [];

  const polar = (a, r) => [r * Math.sin(a), r * Math.cos(a)];
  const onSlope = (a, r, margin = 0.2) => r > 0.75 && r < crestOf(a).dist - margin;
  const pathOpen = (x, d) => Math.abs(x - pathX(d)) < 0.38 + 0.05 * d;
  /** many small, some medium, a few big */
  const sizeOf = () => { const u = Z(), v = Z(); return u < 0.45 ? lerp(0.6, 0.82, v) : u < 0.88 ? lerp(0.85, 1.12, v) : lerp(1.2, 1.5, v); };
  const far = (x, d) => lerp(1, 1.25, Math.min(1, Math.hypot(x, d) / 14));   // far plants a little larger, so they read

  /** a stem: foot (x, d), height h, width w, own lean (rad) toward yaw, stiffness k, head nod, species, colour variant */
  const stem = (x, d, h, w, own, yaw, k, nod, sp, vr) => {
    const rec = [[x, heightAt(x, d) - 0.03, -d, h], [w, own, R(), Math.min(0.95, k)], [yaw, nod, sp, vr]];
    S.A.push(...rec[0]); S.B.push(...rec[1]); S.S.push(...rec[2]);
    return rec;
  };
  const part = (into, rec, t, az, len, ang, kind, wid, droop) => {
    into.A.push(...rec[0]); into.B.push(...rec[1]); into.S.push(...rec[2]);
    into.E.push(t, az, len, ang); into.F.push(kind, wid, droop, R());
  };
  const leaf = (rec, t, az, len, ang, wid, droop, kind = 0) => part(L, rec, t, az, len, ang, kind, wid, droop);
  const floret = (rec, t, az, len, ang, size, droop) => part(F, rec, t, az, len, ang, 1, size, droop);
  const count = (sp) => { counts[sp] = (counts[sp] || 0) + 1; };

  // ---- the species
  const SP = {
    /** a small clump of blades fanning out from one foot: grass (0), dry (1) or dark sedge (2) */
    tuft(x, d, s, kind = 0) {
      // (v11k, Part K, owner screenshot 46: the dark upright spikes on the skyline were the sedge tufts standing
      // against the cloud) near the crest a tuft is a low, loosely fanned grass clump, never dark sedge; and every
      // tuft is a little lower (lowest in the lower-left foreground). The random stream is drawn as before.
      const a = Math.atan2(x, Math.max(0.01, d)), r = Math.hypot(x, d);
      const sky = 1 - Math.min(1, Math.max(0, (crestOf(a).dist - r - 1.2) / 2.3));   // 1 on the skyline … 0 below it
      // (2026-12-02, owner, circled near the crest: "what are those black grass, either make them lighter or just
      // remove them") a tuft on the upper slope (within TUFT_CLEAR m of the crest, past the near field) still draws
      // its random numbers, so every other plant keeps its place, but its blades are taken back out below
      const drop = r > 4 && crestOf(a).dist - r < TUFT_CLEAR, mk = [S.A.length, S.B.length, S.S.length];
      if (kind === 2 && sky > 0.2) kind = 0;
      const hk = 0.82 * lerp(1, 0.62, sky) * lerp(1, 0.72, lowLeft(a, r));
      const n = Math.round(lerp(10, 22, R()) * Math.min(1.3, s));
      const vr = R(), k = (kind === 2 ? 0.55 : kind === 1 ? 0.3 : 0.34) * lerp(1, 0.8, sky);
      for (let i = 0; i < n; i++) {
        const rr = R(), th = R() * TAU;
        const ox = Math.cos(th) * 0.025 * s * rr, od = Math.sin(th) * 0.025 * s * rr;
        const h = s * lerp(0.16, 0.38, Math.pow(R(), 0.8)) * (kind === 2 ? 1.15 : 1) * hk;
        stem(x + ox, d + od, h, lerp(0.006, 0.011, R()) * (kind === 2 ? 1.25 : 1), (lerp(0.12, 0.75, rr) + 0.3 * sky) * (kind === 2 ? 0.7 : 1), th + (R() - 0.5) * 0.6,
          k * lerp(0.85, 1.15, R()), kind === 2 ? 0.0 : 0.1 * R(), kind, vr);
      }
      if (drop) { S.A.length = mk[0]; S.B.length = mk[1]; S.S.length = mk[2]; return; }
      count(['tuft', 'dry', 'sedge'][kind]);
    },
    /** wild carrot / yarrow: a stem, a few leaves low on it, rays opening from its top, florets at the rays' tips */
    umbel(x, d, s) {
      const h0 = s * lerp(0.42, 0.7, R()), h = Math.min(hCap, h0);
      const rec = stem(x, d, h, 0.0032 * s, lerp(0.03, 0.16, R()), R() * TAU, shortK(0.36, h, h0), 0.06, 3, R());
      for (let i = 0; i < 3; i++) leaf(rec, lerp(0.08, 0.38, i / 2 + 0.2 * R()), i * GOLD + R(), s * lerp(0.08, 0.13, R()), lerp(0.7, 1.05, R()), 0.011 * s, 0.3);
      const n = 9 + Math.floor(R() * 6), rayLen = s * lerp(0.04, 0.06, R());
      for (let i = 0; i < n; i++) {
        const az = (i / n) * TAU + (R() - 0.5) * 0.4, ang = lerp(0.3, 0.85, R()), len = rayLen * lerp(0.8, 1.15, R());
        leaf(rec, 1, az, len, ang, 0.0012 * s, 0.06, 2);
        const m = 4 + Math.floor(R() * 3);
        for (let j = 0; j < m; j++) floret(rec, 1, az + (R() - 0.5) * 0.45, len * lerp(1.0, 1.18, R()), ang + (R() - 0.5) * 0.22, s * lerp(0.0065, 0.0095, R()), 0.06);
      }
      spots.push([x, d, h, 0.25 * s]);
      count('umbel');
    },
    /** a flower spike: whorled florets up the top half of a stem, narrow leaflets radiating at its foot */
    spike(x, d, s, vr) {
      const h0 = s * lerp(0.42, 0.66, R()), h = Math.min(hCap, h0);
      const rec = stem(x, d, h, 0.0045 * s, lerp(0.03, 0.14, R()), R() * TAU, shortK(0.44, h, h0), 0.05, 4, vr != null ? vr : R() * 0.7);
      const nl = 6 + Math.floor(R() * 3);
      for (let i = 0; i < nl; i++) leaf(rec, lerp(0.03, 0.12, R()), (i / nl) * TAU + R() * 0.5, s * lerp(0.08, 0.12, R()), lerp(1.0, 1.35, R()), 0.012 * s, 0.35);
      const n = 64 + Math.floor(R() * 16);
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        floret(rec, lerp(0.48, 0.995, u), i * GOLD, s * lerp(0.016, 0.004, u), lerp(1.2, 0.6, u), s * lerp(0.0125, 0.0065, u), 0.04);
      }
      spots.push([x, d, h, 0.2 * s]);
      count('spike');
    },
    /** a small leafy herb: a few stems from one foot, alternate oval leaves along them */
    herb(x, d, s) {
      const n = 2 + Math.floor(R() * 3), vr = R(), y0 = R() * TAU;
      for (let i = 0; i < n; i++) {
        const h = s * lerp(0.16, 0.3, R());
        const rec = stem(x + (R() - 0.5) * 0.03 * s, d + (R() - 0.5) * 0.03 * s, h, 0.003 * s, lerp(0.15, 0.5, R()), y0 + (i / n) * TAU, 0.5, 0.08, 5, vr);
        const m = 5 + Math.floor(R() * 4);
        for (let j = 0; j < m; j++) {
          const t = lerp(0.2, 1.0, j / (m - 1));
          const len = s * lerp(0.06, 0.038, t) * lerp(0.85, 1.15, R());
          leaf(rec, t, j * GOLD + R() * 0.4, len, lerp(0.8, 1.3, R()), len * LEAF_ASPECT, lerp(0.25, 0.5, R()), 3);
        }
      }
      spots.push([x, d, s * 0.3, 0.22 * s]);
      count('herb');
    },
    /** a fern: fronds arching out from one foot, paired pinnae shrinking toward each tip */
    fern(x, d, s) {
      const n = 4 + Math.floor(R() * 3), y0 = R() * TAU;
      for (let i = 0; i < n; i++) {
        const h = s * lerp(0.3, 0.46, R());
        const rec = stem(x, d, h, 0.0035 * s, lerp(0.5, 0.95, R()), y0 + (i / n) * TAU + (R() - 0.5) * 0.5, 0.42, 0.3, 6, R());
        const m = 11 + Math.floor(R() * 4);
        for (let j = 0; j < m; j++) {
          const t = lerp(0.14, 0.97, j / (m - 1));
          const len = s * 0.075 * Math.pow(1 - 0.78 * t, 0.8);
          for (const side of [-1, 1]) leaf(rec, t, side * Math.PI / 2, len, 1.3, 0.012 * s, 0.12);
        }
      }
      spots.push([x, d, s * 0.35, 0.3 * s]);
      count('fern');
    },
    /** a wild oat: a nodding stem with spikelets hanging from its top, a couple of grassy leaves */
    oat(x, d, s) {
      const h0 = s * lerp(0.48, 0.72, R()), h = Math.min(hCap, h0);
      const rec = stem(x, d, h, 0.0026 * s, lerp(0.08, 0.24, R()), R() * TAU, shortK(0.28, h, h0), 0.45 * (h / h0), 7, R());
      for (let i = 0; i < 2; i++) leaf(rec, lerp(0.1, 0.35, R()), R() * TAU, s * lerp(0.12, 0.18, R()), lerp(0.35, 0.6, R()), 0.006 * s, 0.45);
      const n = 7 + Math.floor(R() * 5);
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        leaf(rec, lerp(0.7, 1.0, i / (n - 1)), side * (Math.PI / 2 + (R() - 0.5) * 0.8), s * lerp(0.03, 0.042, R()), lerp(0.6, 1.0, R()), 0.009 * s, 0.9, 4);
      }
      count('oat');
    },
    /** thrift: a few wiry stems, each with a tiny round head of florets */
    thrift(x, d, s) {
      const n = 3 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) {
        const h = s * lerp(0.13, 0.25, R());
        const rec = stem(x + (R() - 0.5) * 0.04 * s, d + (R() - 0.5) * 0.04 * s, h, 0.0018 * s, lerp(0.05, 0.35, R()), R() * TAU, 0.4, 0.04, 8, R());
        for (let j = 0; j < 9; j++) floret(rec, 1, R() * TAU, s * 0.008 * R(), R() * 1.7, s * lerp(0.0055, 0.0075, R()), 0.0);
      }
      SP.tuft(x, d, s * 0.45, 0);
      count('thrift');
    },
  };
  const put = (type, a, r, s, ...rest) => {
    if (!onSlope(a, r)) return false;
    const [x, d] = polar(a, r);
    // (v11k, Part K, owner screenshot 47: "right should show the expansiveness and freeness") on the right ~60 % of
    // the frame the tall kinds stay low, within the grass (flowers in it, nothing standing into the clouds)
    const rk = rightOpen(a);
    hCap = TALL.has(type) && rk > 0 ? lerp(1.2, LOW_CAP, rk) : Infinity;
    // (v11q, Part Q) some plants are drawn (so the random stream, and every other plant's place, is unchanged) and
    // then taken out again: see dropAt
    const mark = dropAt(type, a, r) ? [S.A.length, S.B.length, S.S.length, L.A.length, L.B.length, L.S.length, L.E.length, L.F.length,
      F.A.length, F.B.length, F.S.length, F.E.length, F.F.length, spots.length] : null;
    SP[type](x, d, s * far(x, d), ...rest);
    hCap = Infinity;
    if (mark) {
      [S.A, S.B, S.S, L.A, L.B, L.S, L.E, L.F, F.A, F.B, F.S, F.E, F.F, spots].forEach((arr, i) => { arr.length = mark[i]; });
      return false;
    }
    return true;
  };
  /** (v11q, Part Q) taken out again after planting:
   *   · owner screenshot 66 ("don't want that right bottom side cluttered … keep the right … more just like grass"):
   *     in the bottom right, everything but the grass clumps and the low rose thrift (some of it moves left, below)
   *   · owner screenshot 68 (the odd area): the oats on the open right, held short there, read as odd dark stalks
   *     with blobs against the far slope and the sky */
  const BR_KEEP = new Set(['tuft', 'thrift']);
  let moving = false;                     // (true while the late plantings below run: they are never dropped)
  function dropAt(type, a, r) {
    if (moving) return false;
    const br = Math.min(1, Math.max(0, (a - 0.08) / 0.14)) * (r < 4.6 ? 1 : 0);
    if (br > 0.5 && !BR_KEEP.has(type)) return true;
    if (type === 'oat' && rightOpen(a) > 0.5) return true;
    // (leafy herbs and ferns near the skyline stood as dark spiky silhouettes against the bright far cloud)
    if ((type === 'herb' || type === 'fern') && r > crestOf(a).dist - 1.8) return true;
    return false;
  }
  /** a drift: n plants of one type around (a0, r0), spread (m), sizes from sizeOf, the path left open */
  const drift = (type, a0, r0, n, spread, s0, ...rest) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + ((R() - 0.5) * spread) / r0, r = r0 + (R() - 0.5) * spread * 0.8;
      const [x, d] = polar(a, r);
      if (pathOpen(x, d)) continue;
      if (thin(a, r) && (type === 'oat' || type === 'umbel' || type === 'spike') && r > 2.5) continue;
      put(type, a, r, s0 * sizeOf(), ...rest);
    }
  };

  // ---- the hero group: low at the lower right, cut by the frame (no shrub wall: umbels, spikes, a fern, herbs)
  put('umbel', 0.52, 2.3, 1.55); put('umbel', 0.6, 2.15, 1.35); put('umbel', 0.47, 2.65, 1.2); put('umbel', 0.66, 2.5, 1.45);
  put('spike', 0.42, 2.05, 1.5, 0.2); put('spike', 0.45, 2.3, 1.3, 0.5); put('spike', 0.56, 2.75, 1.2, 0.3); put('spike', 0.38, 2.5, 1.05, 0.15);
  put('fern', 0.6, 2.45, 1.45); put('herb', 0.49, 2.5, 1.45); put('herb', 0.35, 2.75, 1.2); put('oat', 0.58, 2.9, 1.2); put('oat', 0.68, 3.1, 1.1);
  put('thrift', 0.4, 2.45, 1.5); put('tuft', 0.55, 2.4, 1.2, 0); put('tuft', 0.44, 2.6, 1.0, 1); put('tuft', 0.7, 2.6, 1.3, 0);
  // ---- a low group at the lower middle (the frame's foot is ~2.4 m out): a fern, herbs, thrift, a dry clump
  put('fern', 0.12, 2.6, 1.35); put('herb', 0.2, 2.5, 1.35); put('herb', 0.03, 2.8, 1.15); put('thrift', 0.26, 2.7, 1.4); put('tuft', 0.08, 2.45, 1.0, 1);
  // ---- a small, dark counterweight at the lower left (grass only: "Back to the cove" stays readable)
  put('tuft', -0.62, 1.8, 0.9, 0); put('tuft', -0.72, 1.95, 1.0, 1); put('tuft', -0.48, 1.9, 0.9, 2); put('tuft', -0.4, 2.4, 0.8, 0);
  put('tuft', -0.55, 2.7, 0.9, 2); put('tuft', -0.32, 2.1, 0.8, 1);

  // ---- flower drifts in the clearings: one flower per drift (white umbels, lilac spikes, rose thrift)
  clearings.forEach(([a, r, rad], ci) => {
    if (a < -0.45 && r < 3.2) return;                                       // (the lower-left corner stays grass)
    const type = ['umbel', 'spike', 'umbel', 'thrift', 'spike', 'umbel', 'thrift', 'umbel', 'spike'][ci % 9];
    const n = Math.round((type === 'thrift' ? 2 : 1.5) + rad * (type === 'thrift' ? 2.5 : 2.2));
    const vr = R() * 0.7;
    for (let i = 0; i < n; i++) {
      const th = R() * TAU, kk = Math.sqrt(R()) * 0.85;
      const aa = a + (Math.sin(th) * rad * 1.2 * kk) / r, rr = r + Math.cos(th) * rad * kk;
      if (thin(aa, rr) && type !== 'thrift' && rr > 4) continue;
      put(type, aa, rr, (type === 'thrift' ? 1 : 0.8) * sizeOf(), type === 'spike' ? vr : undefined);
    }
  });
  // ---- a few more drifts on the open slope (sizes vary within each)
  drift('umbel', 0.32, 4.2, 4, 1.0, 0.85); drift('umbel', 0.55, 6.5, 4, 1.4, 0.9); drift('umbel', 0.08, 7.8, 3, 1.4, 0.9);
  drift('spike', -0.12, 4.4, 3, 0.9, 0.8, 0.1); drift('spike', 0.42, 7.6, 3, 1.2, 0.9, 0.4);
  drift('thrift', 0.1, 2.9, 3, 0.6, 1.0); drift('thrift', 0.34, 3.8, 3, 0.8, 1.0); drift('thrift', -0.2, 4.8, 3, 0.8, 1.0);
  drift('thrift', 0.52, 5.8, 3, 1.0, 1.0); drift('thrift', 0.66, 8.6, 3, 1.4, 1.0);
  // small leafy herbs and ferns: accents, never masses
  drift('herb', 0.15, 2.6, 2, 0.6, 0.9); drift('herb', -0.2, 3.4, 2, 0.8, 0.9); drift('herb', 0.38, 5.0, 3, 1.0, 1.0);
  drift('herb', 0.05, 6.0, 2, 1.2, 1.0); drift('herb', 0.62, 7.2, 2, 1.2, 1.1); drift('herb', -0.3, 6.8, 2, 1.2, 1.0);
  put('fern', 0.02, 2.25, 0.9); put('fern', -0.28, 3.3, 0.85); put('fern', 0.72, 4.5, 1.0); put('fern', 0.3, 5.6, 1.0);
  // wild oats: mid-right and on the right of the crest, nodding against the cloud
  drift('oat', 0.12, 3.2, 4, 0.9, 1.0); drift('oat', 0.4, 5.6, 4, 1.2, 1.0); drift('oat', 0.55, 9.0, 4, 1.6, 1.05); drift('oat', 0.25, 8.0, 3, 1.4, 1.0);
  for (let a = 0.18; a < 0.95; a += 0.07 + R() * 0.1) {
    const r = crestOf(a).dist - 0.35 - R() * 1.0;
    if (onSlope(a, r, 0.1)) put('oat', a, r, lerp(0.9, 1.15, R()));
  }
  // ---- small clumps scattered over the whole slope, in many sizes (grass, dry, sedge): rhythm in the grass
  for (let i = 0; i < 150; i++) {
    const a = lerp(-0.95, 0.95, R()), { dist } = crestOf(a);
    const r = lerp(1.3, dist - 0.3, Math.pow(R(), 1.1));
    const [x, d] = polar(a, r);
    if (pathOpen(x, d)) continue;
    const t = R();
    put('tuft', a, r, sizeOf() * lerp(0.8, 1.2, R()), t < 0.5 ? 0 : t < 0.8 ? 1 : 2);
  }
  // the lower-left corner (owner screenshot 40): more grass clumps, dark at the foot, nothing pale
  for (let i = 0; i < 26; i++) {
    const a = lerp(-0.75, -0.2, R()), r = lerp(1.1, 3.4, Math.pow(R(), 0.8));
    const t = R();
    put('tuft', a, r, sizeOf() * 0.9, t < 0.5 ? 0 : t < 0.75 ? 2 : 1);
  }
  // ---- (v11k, Part K, owner screenshot 47) the tall flowers moved to the LEFT, sparsely: a few groups low in the
  // left-middle (under the words' sky, clear of "Back to the cove" in the corner), not a wall. Planted last, so
  // every plant above keeps its place
  // (sized so their heads stay below the open form's last line at 16:9 and at 21:9)
  put('umbel', -0.31, 2.6, 1.05); put('umbel', -0.26, 2.9, 0.9); put('umbel', -0.21, 3.6, 0.85);
  put('spike', -0.23, 3.15, 1.0, 0.25); put('spike', -0.2, 3.4, 0.85, 0.4); put('spike', -0.37, 3.45, 0.9, 0.2);
  put('oat', -0.41, 3.0, 0.9); put('oat', -0.34, 3.9, 0.85);
  moving = true;
  // ---- (v11q, Part Q, owner screenshot 66) some of the bottom right's plants, moved to the left: herbs and thrift
  // low in the left-middle, a spike and an umbel a little further up the slope, spread out (the left is not walled)
  put('herb', -0.5, 2.9, 1.15); put('herb', -0.42, 2.6, 1.2); put('herb', -0.16, 2.9, 1.1); put('herb', -0.58, 3.6, 1.1);
  put('spike', -0.46, 3.9, 0.95, 0.3); put('umbel', -0.12, 4.0, 0.85); put('thrift', -0.27, 2.45, 1.3); put('thrift', -0.13, 3.4, 1.1);
  // ---- (v11q, Part Q, owner screenshot 68) the far slope on the right: low variety among the grass at the height of
  // the grass (rose thrift, small herbs, small white umbels held short, grass and dry clumps), nothing tall
  drift('thrift', 0.32, 8.0, 4, 2.2, 0.95); drift('herb', 0.5, 8.0, 3, 2.0, 0.9); drift('umbel', 0.22, 9.2, 3, 2.0, 0.75);
  drift('thrift', 0.7, 11.0, 3, 2.4, 1.0); drift('herb', 0.14, 5.4, 2, 1.2, 0.85); drift('umbel', 0.62, 7.4, 2, 1.8, 0.75);
  for (let i = 0; i < 26; i++) {
    const a = lerp(0.02, 0.9, R()), r = lerp(5.5, crestOf(a).dist - 0.6, R()), t = R();
    put('tuft', a, r, sizeOf() * 0.9, t < 0.6 ? 0 : 1);
  }
  // ---- (v11q, Part Q) a very few small plants at the very top of the hill, small with the distance (the hill feels
  // far and wide): rose thrift and two small umbels, spread along the skyline
  for (const [a, type, s] of [[-0.05, 'thrift', 1.0], [0.24, 'umbel', 0.8], [0.47, 'thrift', 0.9], [0.71, 'umbel', 0.75], [0.86, 'thrift', 1.0]]) {
    const r = crestOf(a).dist - 0.25;
    put(type, a, r, s);
  }

  // ---- the meshes: stems (opaque), leaves (opaque), florets (alpha to coverage)
  const colors = {};
  for (const [k, v] of Object.entries(PLANT_COLORS)) colors[k] = { value: new THREE.Color().setRGB(parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255) };
  const blow = (hill.blowGLSL || 'uniform vec4 uBlow; float blowAt(vec2 xd, float t) { return 0.0; }')
    + `\nconst float BLOW_BEND = ${(hill.blowBend ?? 0.3).toFixed(3)}, BLOW_G = ${(hill.blowGust ?? 0.3).toFixed(3)};`;
  const leafU = { tLeaf: { value: null }, uLeafOn: { value: 0 } };
  const group = new THREE.Group();
  const geos = [], mats = [];
  const build = (D, geo, defines, order, opts = {}) => {
    const n = D.A.length / 4;
    if (!n) return;
    geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(D.A), 4));
    geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(D.B), 4));
    geo.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(D.S), 4));
    if (D.E) {
      geo.setAttribute('iE', new THREE.InstancedBufferAttribute(new Float32Array(D.E), 4));
      geo.setAttribute('iF', new THREE.InstancedBufferAttribute(new Float32Array(D.F), 4));
    }
    geo.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: PLANT_VS.replace('#pragma blow', blow), fragmentShader: PLANT_FS,
      uniforms: { ...uniforms, ...colors, ...leafU }, defines, side: THREE.DoubleSide, toneMapped: false, ...opts,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = order;
    group.add(mesh); geos.push(geo); mats.push(mat);
  };
  build(S, ribbonGeometry(THREE, 6), {}, 0);
  build(L, ribbonGeometry(THREE, 3), { PART: 1 }, 0, { alphaToCoverage: true });
  build(F, quadGeometry(THREE), { FLORET: 1 }, 1, { alphaToCoverage: true });
  const total = (S.A.length + L.A.length + F.A.length) / 4;
  // the scanned leaves: until they are in (or if they fail) the broad leaves keep a drawn oval outline
  const ready = loadTexture(LEAVES_URL, { srgb: false, repeat: false }).then((tex) => {
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    leafU.tLeaf.value = tex; leafU.uLeafOn.value = 1;
    return true;
  }).catch((err) => { console.warn('[contact] scanned leaves unavailable (drawn leaves instead):', err && err.message); return false; });
  return {
    mesh: group, ready, counts, count: total, spots,
    parts: { stems: S.A.length / 4, leaves: L.A.length / 4, florets: F.A.length / 4 },
    dispose() { geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); },
  };
}
