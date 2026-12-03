// ─────────────────────────────────────────────────────────────────────────────
//  Notes canopy — the meadow's plants (js/worlds/notes-plants.js), v11h (docs/BRIEF_V11.md Part H: "employ same
//  technique there similar to the hill in terms of plants variety etc, use what's appropriate!" and "I don't
//  like how ... plants blow, it will like just a stretch and play on an image rather than being a free
//  flowing 3d asset")
//
//  Every plant is REAL GEOMETRY built from parts that hang on its own stem: the stem is a curve that bends in
//  the shared wind (js/lib/wind-field.js, the same gust fronts as the grass in notes-meadow.js), each leaf is
//  a ribbon that leaves the stem at its own height and angle, curves under its own weight and with the wind
//  and flutters on its own, each floret / seed / bell is a small shape fixed to its place on the stem (or on
//  its pedicel) and is carried with it. Nothing is a picture of a plant bent like an image.
//  Moonlit-meadow plants, kept dark (night palette of the meadow; only the moon side of a leaf lifts):
//    plantain   low rosettes of broad ribbed leaves, a few seed spikes (brown florets, pale anthers)
//    clover     low herb patches: small trifoliate leaves on short stalks
//    yarrow     feathery leaves up the stem, a flat umbel of tiny off-white florets (in drifts)
//    harebell   wiry stems, nodding pale violet bells (sparse)
//    buttercup  a little yellow, rare: two or three small cups on a branching stem
//    oats       wild oat / brome: a slender stem, nodding silvery spikelets on hair-fine pedicels
//    sorrel     a rusty seed panicle on a tall stem, arrow-shaped leaves at its foot
//    tussock    hero clumps: a fountain of long arching blades with a few flowering stems
//    umbel      hero umbellifers (cow parsley): a tall stem, compound umbels of off-white florets on rays
//    dock       (v11i) foreground burdock: a stout stem above the grass, big wavy veined leaves, dark
//    fern       (v11i) foreground bracken: a tall stalk, its frond spread level in arching slanted-pinnae branches
//  Planting: drifts of one kind (noise fields per kind), sizes varied plant to plant (many small, a few big),
//  a few hero clumps placed by hand; kept off the boulders, the tree's foot and the stone on the right.
//  v11i (Notes polish): the variety reads: drifts come in small clumps of their kind, larger in the middle
//  distance (where a true-size herb is a speck), more of them; the leaves' moon side lifts more (with a faint
//  cool sheen where a leaf mirrors the moon), the florets are a little paler; more tall plants stand against
//  the bright mist of the valley; dark docks and ferns in the bottom corners give the foreground depth.
//  Open grass between the drifts stays plain.
//  v11j (Part J / L): two more kinds (sedge: a broad-bladed tuft; fernclump: arching fronds from one crown), a ring
//  of ferns, small flowers and a few tall stems round each boulder; in the open centre of the view a plant that
//  would rise into the valley or the sky is shrunk to fit or left out (meadow.capH), none right at the prompt;
//  occlusion toward the ground (vH) and the tree's shade (uTreeSh) in the shading.
//
//    createPlants(THREE, meadow) → { object, parts, dispose() }
//      meadow = { heightAt, edgeR(a), avoid(x, y, d), W2S, S2W, uniforms, colors, fogK }
// ─────────────────────────────────────────────────────────────────────────────
import { SPEED, BASE } from '../lib/wind-field.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}

/** the open patches of the near meadow (0..1): the grass is short there (notes-meadow.js reads this) and the
 *  low herbs (plantain, clover, buttercups, harebells) grow in them, so they are seen, not buried */
export function herbPatch(x, d) {
  return clamp(0.65 * vnoise(x * 0.42 + 17.3, d * 0.42 - 4.1) + 0.35 * vnoise(x * 1.3 - 2.2, d * 1.3 + 9.4), 0, 1);
}
export const HERB_T = 0.52;            // (v11i: 0.56 → 0.52, a few more open patches for the herbs)

// part kinds (iB.z): 0 stem, 1 leaf (ribbon), 2 head (small shape on the quad mesh)
// leaf shapes (iD.x): 0 grass blade, 1 lanceolate, 2 ovate / round, 3 feathery (pinnate), 4 trifoliate leaflet
// head shapes (iD.x): 0 umbel floret, 1 bell, 2 spikelet, 3 yellow cup, 4 plantain floret, 5 sorrel seed
const COMMON_GLSL = /* glsl */`
in vec4 iA;      // plant base x, y, z, stem height (m)
in vec4 iB;      // rnd, stiffness, part kind, lean
in vec4 iC;      // t0 on the stem, yaw (rad), length / radius (m), width / size (m)
in vec4 iD;      // shape, elevation (rad) / pedicel (m), tone, droop
uniform float uTime, uMotion, uSwell, uPxScale;
uniform vec2 uWdir;
uniform vec4 uPtr;
uniform vec4 uPtrS[3];
// (Part Q) the pointer's springs (notes-scene.js): each pocket's signed displacement, falling off around its place
float ptrStir(vec4 clip) {
  vec2 p = clip.xy / clip.w; float s = 0.0;
  for (int i = 0; i < 3; i++) s += uPtrS[i].z * (1.0 - smoothstep(0.0, 0.22, length(p - uPtrS[i].xy)));
  return s;
}
out vec2 vQ;
out float vDepth;
out vec3 vN;
out float vG;
out float vS;
out vec3 vV;
flat out vec4 vD;
out float vH;       // (Part L) height above the plant's foot (m): occlusion toward the ground
out float vPk;      // (Part U) the shadow pocket at the plant's foot
float pkHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float pkNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pkHash(i), pkHash(i + vec2(1, 0)), f.x), mix(pkHash(i + vec2(0, 1)), pkHash(i + vec2(1, 1)), f.x), f.y);
}
// (Part U) the meadow's shadow pockets, taken once per plant / blade at its foot (cheaper than per pixel)
float pocketK(vec2 xd) { return smoothstep(0.5, 0.78, 0.6 * pkNoise(xd * 1.7 + 3.7) + 0.4 * pkNoise(xd * 3.6 - 1.3)); }
out vec2 vB;        // the plant's foot (x, d): the tree's shade
float windFront(float p) { float f = fract(p); return f < 0.18 ? smoothstep(0.0, 0.18, f) : exp(-(f - 0.18) * 4.2); }
uniform vec4 uGustPulse;
float gustPulse(vec2 xd, float t) {
  if (uGustPulse.y <= 0.0) return 0.0;
  float a = (t - uGustPulse.x) * uGustPulse.z - (xd.x + uGustPulse.w);
  return a <= 0.0 ? 0.0 : uGustPulse.y * (a < 6.5 ? smoothstep(0.0, 6.5, a) : exp(-(a - 6.5) * 0.11));   // (2026-12-02: a natural front's shape: rises over ~6.5 m, recovers over ~9 m, as windFront)
}
vec2 strength2(vec2 xd, float t1, float t0) {
  vec2 w = uWdir;
  float s = dot(xd, w);
  float c = -xd.x * w.y + xd.y * w.x;
  float p1 = 0.07 * sin(c * 0.09 + 1.1), p2 = 0.37 + 0.05 * sin(c * 0.13 + 2.3);
  float cell = 0.6 + 0.4 * sin(c * 0.05 + 0.019 * t1);
  float a1 = t1 * ${SPEED.toFixed(3)} - s, a0 = t0 * ${SPEED.toFixed(3)} - s;
  vec2 g = vec2(0.65 * windFront(a1 / 38.0 + p1) + 0.45 * windFront(a1 / 23.0 + p2),
                0.65 * windFront(a0 / 38.0 + p1) + 0.45 * windFront(a0 / 23.0 + p2));
  g = clamp(g * cell, 0.0, 1.0);
  // (2026-12-02) the strong gust after a way in (notes-scene.js gust(); the same pulse as wind-field.js windPulse,
  // so the tree, the grass and the plants take it together), on top of whatever the breeze is doing, lull or not
  vec2 pu = vec2(gustPulse(xd, t1), gustPulse(xd, t0));
  return ${BASE.toFixed(3)} + ${(1 - BASE).toFixed(3)} * max(g * (0.1 + 0.9 * uSwell), pu);      // (Part P: real lulls)
}
float windBend(float strength, float k) {
  float s = clamp(strength, 0.0, 1.0);
  return clamp(s * (1.0 - 0.7 * k), 0.0, 1.0) * (1.0 - 0.35 * k * s);
}
// the plant's bend (one per plant: every part reads the same base and seed, so all move together)
void plantBend(vec3 base, float rnd, float k, float lean, out float amt, out vec3 dir, out float g, out float stir) {
  vec2 xd = vec2(base.x, -base.z);
  float lag = 0.12 + 0.45 * rnd * (0.5 + k);
  vec2 ss = strength2(xd, uTime - lag, uTime - lag - 0.6 - 0.7 * k);
  g = ss.x;
  float limp = 1.0 - k;
  vec4 cb = projectionMatrix * viewMatrix * vec4(base, 1.0);
  stir = ptrStir(cb);
  // (Part P) idle flutter with the breeze's activity (still in a lull), a gentler pointer stir
  float act = 0.2 + 0.8 * uSwell;
  float fl = sin(uTime * (2.4 + rnd * 2.6) + rnd * 40.0 + base.x * 0.7) * ((0.03 + 0.11 * g) * act + 0.1 * abs(stir)) * limp
           + sin(uTime * (5.3 + rnd * 2.0) + rnd * 13.0) * 0.02 * g * act * limp;
  amt = lean + 1.05 * windBend(g, k) + 0.5 * (ss.x - ss.y) * limp + fl + 0.5 * stir * (0.35 + 0.65 * limp);   // (Part Q: the pointer's spring)
  amt = amt * uMotion + (lean + 0.2) * (1.0 - uMotion);
  amt = 1.3 * tanh(amt / 1.3);
  float yaw = atan(uWdir.y, uWdir.x) + (fract(rnd * 7.31) - 0.5) * 0.9;
  dir = vec3(cos(yaw), 0.0, -sin(yaw));
}
vec3 stemAt(float t, float h, float bend, vec3 wdir, vec3 base) {
  float phi = bend * t * 1.15;
  return base + wdir * (h * t * sin(phi) * 0.9) + vec3(0.0, h * t * cos(phi * 0.85), 0.0);
}
`;

const RIBBON_VS = /* glsl */`
${COMMON_GLSL}
void main() {
  vec3 base = iA.xyz; float h = iA.w, rnd = iB.x, k = iB.y, kind = iB.z;
  float bend, g, stir; vec3 wdir;
  plantBend(base, rnd, k, iB.w, bend, wdir, g, stir);
  vec3 toCam = normalize(cameraPosition - base);
  vec3 p, side, nrm;
  float s = position.y, w;
  if (kind < 0.5) {
    // the stem: from the ground to t1 (iC.x), facing the eye, tapering
    float t = s * iC.x;
    p = stemAt(t, h, bend, wdir, base);
    vec3 tang = normalize(stemAt(min(1.0, t + 0.02), h, bend, wdir, base) - stemAt(max(0.0, t - 0.02), h, bend, wdir, base));
    side = normalize(cross(tang, toCam));
    nrm = normalize(cross(side, tang));
    w = iC.w * (1.0 - 0.45 * s);
    vQ = vec2(position.x * 2.0, t);
  } else {
    // a leaf: leaves the stem at t0, out along its yaw and elevation (turned a little with the stem's bend),
    // sagging under its weight (droop) and pushed with the wind toward its tip; it flutters on its own
    vec3 p0 = stemAt(iC.x, h, bend, wdir, base);
    float el = iD.y, yaw = iC.y, L = iC.z;
    vec3 d0 = normalize(vec3(cos(el) * cos(yaw), sin(el), -cos(el) * sin(yaw)) + wdir * bend * 0.35 * iC.x);
    float lim = 1.0 - k;
    float fl = sin(uTime * (3.0 + rnd * 3.0) + rnd * 20.0 + iC.y * 3.0 + iC.x * 9.0) * ((0.05 + 0.2 * g) * (0.25 + 0.75 * uSwell) + 0.18 * abs(stir)) * uMotion;
    float push = (0.12 + 0.55 * lim) * (g * uMotion + 0.15) + 0.4 * stir;
    vec3 sideH = normalize(cross(vec3(0.0, 1.0, 0.0), d0) + vec3(1e-4, 0.0, 0.0));
    p = p0 + d0 * (L * s) + vec3(0.0, -1.0, 0.0) * (iD.w * L * s * s) + wdir * (push * L * s * s) + cross(d0, sideH) * (fl * L * s * s * 0.5);
    vec3 tang = normalize(d0 * L + vec3(0.0, -2.0, 0.0) * iD.w * L * s + wdir * 2.0 * push * L * s);
    side = normalize(cross(vec3(0.0, 1.0, 0.0), tang) + sideH * 0.05);
    // (the blade turns a little about its midrib as it flutters)
    nrm = normalize(cross(side, tang));
    side = normalize(side * cos(fl * 1.5) + nrm * sin(fl * 1.5));
    nrm = normalize(cross(side, tang));
    float sh = iD.x;
    float prof = sh < 0.5 ? pow(max(0.0, 1.0 - s), 0.8) * smoothstep(0.0, 0.08, s + 0.02)
               : sh < 1.5 ? pow(max(0.0, sin(3.14159 * pow(s, 0.75))), 0.85)
               : sh < 2.5 ? pow(max(0.0, sin(3.14159 * pow(s, 0.62))), 0.6)
               : sh < 3.5 ? pow(max(0.0, sin(3.14159 * pow(s, 0.8))), 0.9)
               : sh < 4.5 ? pow(max(0.0, sin(3.14159 * pow(s, 0.55))), 0.5)
               // (v11i) a dock leaf: a broad blade, widest low, a blunt tip (its stalk: the first 15 %)
               : sh < 5.5 ? (s < 0.15 ? 0.1 : pow(max(0.0, sin(3.14159 * pow((s - 0.15) / 0.85, 0.6))), 0.45))
               // (v11i) a fern frond: lanceolate, the pinnae cut in the fragment shader
               : pow(max(0.0, sin(3.14159 * pow(s, 0.8))), 0.7);
    w = iC.w * prof;
    vQ = vec2(position.x * 2.0, s);
  }
  vec4 vp = viewMatrix * vec4(p, 1.0);
  float depth = -vp.z;
  // (never thinner than about a pixel: a far stem stays a line; a leaf's own pointed tip stays pointed)
  w = max(w, (kind < 0.5 ? 0.9 : 0.6 * step(1e-4, w)) * depth / uPxScale);
  p += side * position.x * w;
  vp = viewMatrix * vec4(p, 1.0);
  vDepth = depth; vN = nrm; vG = g; vS = s; vD = vec4(iD.x, kind, iD.z, rnd); vH = p.y - base.y; vB = vec2(base.x, -base.z); vPk = pocketK(vB);
  vV = normalize(cameraPosition - p);
  gl_Position = projectionMatrix * vp;
}`;

const HEAD_VS = /* glsl */`
${COMMON_GLSL}
void main() {
  vec3 base = iA.xyz; float h = iA.w, rnd = iB.x, k = iB.y;
  float bend, g, stir; vec3 wdir;
  plantBend(base, rnd, k, iB.w, bend, wdir, g, stir);
  float sh = iD.x;
  vec3 c = stemAt(iC.x, h, bend, wdir, base);
  vec3 tang = normalize(stemAt(min(1.0, iC.x + 0.03), h, bend, wdir, base) - stemAt(max(0.0, iC.x - 0.03), h, bend, wdir, base));
  vec3 out1 = vec3(cos(iC.y), 0.0, -sin(iC.y));
  // its own small sway on top of the stem's (pedicels and rays are fine and lively)
  float jig = sin(uTime * (3.5 + rnd * 2.0) + iC.y * 5.0 + iC.x * 11.0) * ((0.15 + 0.5 * g) * (0.25 + 0.75 * uSwell) + 0.3 * abs(stir)) * uMotion;
  vec3 axis;
  if (sh > 0.5 && sh < 2.5) {
    // bells and spikelets hang on a pedicel: out from the stem, then down, swinging with the wind
    vec3 hang = normalize(out1 * (sh < 1.5 ? 0.55 : 0.35) + vec3(0.0, -1.0, 0.0) * (sh < 1.5 ? 0.8 : 0.9) + wdir * (0.35 + 0.6 * g + 0.25 * jig));
    c += (out1 * 0.6 + vec3(0.0, 0.35, 0.0)) * iD.y + hang * iC.z * 0.5;
    axis = hang;
  } else {
    // florets in an umbel, seeds in a panicle, cups: offset round the stem's top (radius iC.z, height iD.y)
    c += out1 * iC.z + tang * iD.y + wdir * jig * iC.z * 0.6;
    axis = tang;
  }
  vec3 toC = normalize(cameraPosition - c);
  vec3 right, up;
  if (sh > 0.5 && sh < 2.5) { up = -axis; right = normalize(cross(up, toC)); }
  else {
    right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  }
  vec4 vc = viewMatrix * vec4(c, 1.0);
  float depth = -vc.z;
  // (never thinner than ~1.2 px: a far floret stays a speck, not a flicker)
  float sz = max(iC.w, 1.2 * depth / uPxScale);
  vec3 p = c + (right * position.x * (sh > 1.5 && sh < 2.5 ? 0.32 : 1.0) + up * position.y) * sz;
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vH = c.y - base.y; vB = vec2(base.x, -base.z); vPk = pocketK(vB);
  vQ = position.xy * 2.0; vDepth = depth; vN = toC; vV = toC; vG = g; vS = clamp(iC.w / sz, 0.0, 1.0); vD = vec4(sh, 2.0, iD.z, rnd);   // (heads: vS = true size / drawn size)
  gl_Position = projectionMatrix * vp;
}`;

const PLANT_FS = /* glsl */`
precision highp float;
in vec2 vQ;
in float vDepth;
in vec3 vN;
in float vG;
in float vS;
in vec3 vV;
flat in vec4 vD;
in float vH;
in vec2 vB;
in float vPk;
uniform vec3 uMoonDir, cDark, cMid, cOlive, cTip, cFog, cFlower;
uniform float uFogK;
uniform vec4 uTreeSh;
out vec4 fragColor;
float treeShade(vec2 xd) { vec2 q = (xd - uTreeSh.xy) / uTreeSh.zw; return clamp(exp(-dot(q, q)) + 0.35 * exp(-0.25 * dot(q, q)), 0.0, 1.0); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float sh = vD.x, kind = vD.y, tone = vD.z, rnd = vD.w;
  vec3 col; float a = 1.0;
  if (kind < 1.5) {
    // stems and leaves: the meadow's night greens (deep blue-green, olive), the face turned to the moon a
    // little lifted, a faint sheen toward the tip in a gust, the midrib (and a broad leaf's veins) a hair paler
    vec3 base = mix(mix(cDark, cMid, 0.55), mix(cDark, cOlive, 0.7), min(tone, 1.0));
    // (tone > 1: a tussock's drier blades, a dull straw-grey toward their tips)
    base = mix(base, mix(base, vec3(0.3, 0.31, 0.29), smoothstep(0.2, 0.9, vS)), clamp(tone - 1.0, 0.0, 1.0));
    // (v11i) the herbs' broad leaves apart from the grass: a warmer olive and a touch paler than the blue-green
    // blades around them (so a plantain rosette or a clover patch reads as its own plant)
    if (kind > 0.5 && sh > 0.5 && sh < 4.5) base = mix(base, cOlive * vec3(1.25, 1.3, 1.05), 0.45);
    vec3 N = normalize(vN);
    float face = abs(dot(N, uMoonDir));
    // (v11i) the moon side lifts more: a broad leaf turned to the moon is clearly paler than one edge-on
    col = base * (0.55 + (sh > 0.5 && kind > 0.5 ? 1.5 : 0.9) * face * face + 0.25 * face) * (0.72 + 0.5 * vS);
    col = mix(col, cTip * 0.8, vG * vG * smoothstep(0.4, 1.0, vS) * 0.3);
    // a faint cool sheen where a leaf's face mirrors the moon toward the eye (no glow: a few % of its light)
    float sheen = pow(abs(dot(N, normalize(normalize(vV) + uMoonDir))), 18.0);
    // the foreground docks and ferns: darker (near, in the meadow's shade), so the meadow sits behind them;
    // a dock's broad glossy blade keeps a little more of the sheen (it is how a dark leaf reads at night)
    if (sh > 4.5) col *= 0.82;
    if (kind > 0.5 && sh > 0.5) col += cTip * (sh > 4.5 && sh < 5.5 ? 0.4 : 0.22) * sheen;
    if (kind > 0.5) {
      float x = abs(vQ.x);
      col *= 1.0 + 0.18 * (1.0 - smoothstep(0.0, 0.12, x));
      if (sh > 1.5 && sh < 2.5) col *= 1.0 + 0.08 * sin((vS * 9.0 - x * 3.0) * 3.14159);   // ribbed (plantain)
      // the feathery leaf: a comb of fine leaflets either side of its midrib
      if (sh > 2.5 && sh < 3.5 && x > 0.18 + 0.82 * pow(abs(sin(vS * 46.0 + rnd * 9.0)), 1.6)) discard;
      if (sh > 3.5 && sh < 4.5) { if (length(vec2(x, (fract(vS * 3.0 + 0.0) - 0.5) * 0.9)) > 0.75 && vS > 0.15) discard; }
      if (sh > 4.5 && sh < 5.5) {
        // the dock's wavy margin and its lateral veins running out from the pale midrib
        if (x > 0.9 + 0.1 * sin(vS * 38.0 + rnd * 6.0)) discard;
        col *= 1.0 + 0.1 * smoothstep(0.75, 1.0, sin((vS * 14.0 - x * 2.2) * 3.14159));
      }
      if (sh > 5.5) {
        // a fern frond: slanted pinnae either side of the rachis, gaps between them, each tapering outward
        float pin = abs(fract(vS * 17.0 - x * 0.85 + rnd) - 0.5);
        if (x > 0.07 && pin > 0.36 * (1.0 - 0.55 * x)) discard;
      }
    } else {
      col = mix(cDark, base, 0.75) * (0.75 + 0.5 * face);
    }
  } else {
    vec2 q = vQ;
    float r = length(q);
    if (sh < 0.5) {
      // an umbel floret: a tiny five-petalled off-white flower, its centre a little greener
      float an = atan(q.y, q.x) + rnd * 6.28;
      float m = 1.0 - smoothstep(0.62 + 0.25 * cos(an * 5.0), 0.95, r);
      if (m < 0.05) discard;
      col = cFlower * vec3(0.66, 0.67, 0.72) * (0.78 + 0.3 * h21(q * 7.0 + rnd)) * (1.0 + 0.4 * tone);
      col = mix(col, vec3(0.42, 0.45, 0.36), 1.0 - smoothstep(0.1, 0.32, r));
      a = m;
    } else if (sh < 1.5) {
      // a harebell: a bell hanging from its pedicel (q.y: +1 at the attachment, -1 at the mouth), five flared
      // lobes at its mouth, pale violet-blue, the inside of the mouth in shade
      float y = q.y;
      float hw = mix(0.28, 0.82, smoothstep(0.9, -0.85, y)) + 0.1 * smoothstep(-0.6, -1.0, y) * cos(q.x * 15.0);
      float m = (1.0 - smoothstep(hw - 0.08, hw, abs(q.x))) * step(-0.98, y) * (1.0 - smoothstep(0.8, 0.95, y));
      if (m < 0.05) discard;
      col = vec3(0.4, 0.42, 0.66) * (0.65 + 0.4 * smoothstep(-1.0, 0.6, y)) * (0.85 + 0.25 * (q.x + 0.5));
      col *= 1.0 - 0.35 * smoothstep(-0.55, -0.95, y) * (1.0 - smoothstep(0.2, 0.6, abs(q.x)));
      a = m;
    } else if (sh < 2.5) {
      // an oat spikelet: a slender pointed husk, silvery straw, its fine awn trailing below
      float y = q.y;
      float hw = 0.9 * sqrt(max(0.0, 1.0 - y * y)) * (0.55 + 0.45 * smoothstep(-1.0, 0.2, y));
      float awn = (1.0 - smoothstep(0.03, 0.09, abs(q.x - (y + 1.0) * 0.08))) * step(y, -0.55) * 0.0;
      float m = max(1.0 - smoothstep(hw - 0.12, hw, abs(q.x)), awn);
      if (m < 0.05) discard;
      col = mix(vec3(0.2, 0.22, 0.25), vec3(0.42, 0.44, 0.5), smoothstep(-0.8, 0.8, q.x * 0.6 + y * 0.4 + 0.2)) * 0.8;
      a = m;
    } else if (sh < 3.5) {
      // a buttercup: five glossy cups of petals, a muted gold in the moonlight
      float an = atan(q.y, q.x) + rnd * 6.28;
      float m = 1.0 - smoothstep(0.6 + 0.3 * pow(abs(cos(an * 2.5)), 0.6), 0.95, r);
      if (m < 0.05) discard;
      col = vec3(0.62, 0.56, 0.26) * (0.7 + 0.35 * smoothstep(0.9, 0.2, r)) * (0.85 + 0.2 * h21(q * 5.0 + rnd));
      col = mix(col, vec3(0.42, 0.42, 0.22), 1.0 - smoothstep(0.08, 0.22, r));
      a = m;
    } else if (sh < 4.5) {
      // a plantain floret on its spike: dark brown, now and then a pale anther
      float m = 1.0 - smoothstep(0.55, 0.95, r);
      if (m < 0.05) discard;
      col = mix(vec3(0.15, 0.15, 0.12), vec3(0.52, 0.52, 0.44), step(0.82, fract(rnd * 17.3)) * (1.0 - smoothstep(0.2, 0.55, r)));
      a = m;
    } else {
      // a sorrel seed: a small rusty three-winged nutlet, muted by the night
      float an = atan(q.y, q.x) + rnd * 6.28;
      float m = 1.0 - smoothstep(0.55 + 0.25 * cos(an * 3.0), 0.92, r);
      if (m < 0.05) discard;
      col = vec3(0.3, 0.17, 0.15) * (0.75 + 0.4 * h21(q * 3.0 + rnd));
      a = m;
    }
  }
  // (a far head drawn larger than it is, held at ~1.2 px, carries only its true share of light: a ring of
  //  florets at 8 m is a faint pale haze in the grass, not a row of white dashes)
  if (kind > 1.5) col = mix(mix(cDark, cMid, 0.5), col, mix(0.22, 1.0, vS * vS));
  // (Part L) the plant's lower parts in the grass's shade (deep near the ground), and the tree's shade
  col *= kind < 1.5 ? mix(0.28, 1.0, smoothstep(0.0, 0.45, vH)) : mix(0.6, 1.0, smoothstep(0.0, 0.3, vH));
  float tsh = treeShade(vB);
  col *= 1.0 - 0.5 * tsh;
  // (Part U) the meadow's shadow pockets reach the plants' lower parts too
  col *= 1.0 - vPk * 0.4 * (1.0 - smoothstep(0.05, 0.5, vH));
  // (Part Q) atmospheric perspective: the near foreground a little darker, the distance lifting into the haze
  col *= mix(0.8, 1.0, smoothstep(1.5, 9.0, vDepth));
  col = mix(col, cFog * 0.95, smoothstep(10.0, 40.0, vDepth) * 0.16);
  // (Part M) the moon's backlight through thin leaf tips, stems, seed heads and florets: a cool silver edge, strongest
  // looking toward the moon's side of the sky (no glow: a few tenths of the tip's light)
  float bc = dot(-normalize(vV), uMoonDir);
  float back = smoothstep(0.1, 0.95, bc) * (0.55 + 0.45 * smoothstep(0.6, 0.95, bc));
  float rk = kind < 0.5 ? 0.3 * smoothstep(0.25, 0.8, vH) : kind < 1.5 ? 0.3 * smoothstep(0.45, 1.0, vS) * (sh > 4.5 ? 0.6 : 1.0) : 0.18;
  col += vec3(0.6, 0.65, 0.8) * rk * back * (1.0 - 0.75 * tsh) * smoothstep(0.05, 0.3, vH);
  col = mix(col, cFog, 1.0 - exp(-vDepth * uFogK));
  // (a crisp edge one pixel wide for the alpha to coverage)
  float aa = kind > 1.5 ? clamp((a - 0.5) / max(fwidth(a), 1e-3) + 0.5, 0.0, 1.0) : 1.0;
  fragColor = vec4(col, aa);
}`;

function ribbon(THREE, segs) {
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) { const t = i / segs; pos.push(-0.5, t, 0, 0.5, t, 0); }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
function quad(THREE) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export function createPlants(THREE, M) {
  const { heightAt, edgeR, avoid, W2S, S2W, uniforms, colors, fogK } = M;
  const avoidHard = M.avoidHard || avoid;
  const R = rng(4141);
  const rib = { A: [], B: [], C: [], D: [] }, head = { A: [], B: [], C: [], D: [] };
  const TAU = Math.PI * 2;
  // a plant: base (x, y, z), stem height, seed, stiffness, lean
  let P = null;
  // (Part P) about a third of the plants lean the other way (left) or stand upright; the wind still sways them all
  const plant = (x, d, h, k, lean) => { const rnd = R(); P = { a: [x, heightAt(x, d) - 0.03, -d, h], rnd, k, lean: lean * (rnd < 0.12 ? -0.55 : rnd < 0.26 ? 0.1 : 1) }; };
  const pushTo = (S, kind, c, dd) => { S.A.push(...P.a); S.B.push(P.rnd, P.k, kind, P.lean); S.C.push(...c); S.D.push(...dd); };
  const stem = (t1, w) => pushTo(rib, 0, [t1, 0, 0, w], [0, 0, 0, 0]);
  const leaf = (t0, yaw, len, wid, shape, el, tone, droop) => pushTo(rib, 1, [t0, yaw, len, wid], [shape, el, tone, droop]);
  const headP = (t0, ang, rad, size, shape, lift, tone = 0) => pushTo(head, 2, [t0, ang, rad, size], [shape, lift, tone, 0]);
  // (Part L) the open centre: a plant whose nominal height (m at scale 1) would rise into the valley or the sky
  // there is shrunk to fit (a little) or not planted (the tall kinds stand at the sides); → scale or 0
  const HNOM = { plantain: 0.45, clover: 0.1, yarrow: 0.62, harebell: 0.42, buttercup: 0.4, oats: 0.95, sorrel: 0.8, tussock: 1.05, umbel: 1.3, dock: 0.95, fern: 0.92, fernclump: 0.45, sedge: 0.4 };
  const fitS = (kind, x, d, s) => {
    if (!M.capH) return s;
    const h = (HNOM[kind] || 0.5) * s, cap = M.capH(x, heightAt(x, d), d, h);
    if (M.nearPrompt && (M.nearPrompt(x, heightAt(x, d), d, h) || M.nearPrompt(x, heightAt(x, d), d, h * 0.55))) return 0;
    if (cap >= h) return s;
    return cap / h < 0.62 ? 0 : s * cap / h;
  };
  const sizeR = () => { const u = R(); return u < 0.65 ? lerp(0.6, 0.95, R()) : u < 0.93 ? lerp(0.95, 1.2, R()) : lerp(1.2, 1.5, R()); };
  // (v11z) a plant built and then taken out again (its random draws still made, so every other plant keeps its place)
  const mark = () => [rib, head].map((S) => [S.A.length, S.B.length, S.C.length, S.D.length]);
  const cut = (m) => [rib, head].forEach((S, i) => { S.A.length = m[i][0]; S.B.length = m[i][1]; S.C.length = m[i][2]; S.D.length = m[i][3]; });
  // (v11z: "the white-flower cluster lower right ... slightly less dense") about a third of the white heads in the
  // near lower right (design u 0.6..0.8, below v 0.74) dropped
  const WHITE = new Set(['yarrow', 'umbel']);
  // (2026-12-02, owner, the meadow left of the prompt circled: "those flowers, much less") there, from the near grass
  // to the valley's foot (design u 0.15..0.57, below v 0.62), about four in five flowering plants are taken out
  // (yarrow, umbels, harebells, buttercups), after they are drawn, so nothing else in the meadow moves
  const FLOWERING = new Set(['yarrow', 'umbel', 'harebell', 'buttercup']);
  const thinLR = (kind, x, y, d) => {
    if (!FLOWERING.has(kind)) return false;
    const q = W2S(x, y, -d);
    if (q.u > 0.15 && q.u < 0.57 && q.v > 0.62) return hash2(x * 2.3 + 0.7, d * 3.3) < 0.8;
    return WHITE.has(kind) && q.u > 0.6 && q.u < 0.8 && q.v > 0.74 && hash2(x * 3.1, d * 2.7) < 0.34;
  };

  const SPECIES = {
    plantain(x, d, s) {
      plant(x, d, lerp(0.22, 0.38, R()) * s, 0.45, 0.1);
      const nl = 5 + Math.floor(R() * 4), y0 = R() * TAU, tone = lerp(0.2, 0.7, R());
      for (let i = 0; i < nl; i++) leaf(0, y0 + (i / nl) * TAU + R() * 0.4, lerp(0.12, 0.22, R()) * s, lerp(0.04, 0.058, R()) * s, 2, lerp(0.5, 0.95, R()), tone, lerp(0.15, 0.32, R()));
      const ns = R() < 0.75 ? 1 + Math.floor(R() * 3) : 0;
      for (let j = 0; j < ns; j++) {
        // each spike is its own plant (its own stem in the wind), from the rosette's heart
        plant(x + (R() - 0.5) * 0.04, d + (R() - 0.5) * 0.04, lerp(0.24, 0.42, R()) * s, 0.5, 0.12 + 0.15 * R());
        stem(1, 0.0028);
        const nf = 26;
        for (let f = 0; f < nf; f++) headP(lerp(0.78, 1.0, f / nf), f * 2.4, 0.004 * s, 0.009 * s, 4, 0);
      }
    },
    clover(x, d, s) {
      const n = 12 + Math.floor(R() * 12);
      for (let i = 0; i < n; i++) {
        const xx = x + (R() - 0.5) * 0.45 * s, dd = d + (R() - 0.5) * 0.45 * s;
        plant(xx, dd, lerp(0.05, 0.1, R()) * s, 0.4, 0.05);
        stem(1, 0.0015);
        const y0 = R() * TAU;
        for (let k = 0; k < 3; k++) leaf(1, y0 + k * TAU / 3, 0.026 * s, 0.022 * s, 2, lerp(0.1, 0.35, R()), lerp(0.4, 0.9, R()), 0.05);
      }
    },
    yarrow(x, d, s) {
      plant(x, d, lerp(0.38, 0.62, R()) * s, 0.4, 0.08 + 0.1 * R());
      stem(1, 0.0032 * s);
      const tone = lerp(0.3, 0.8, R());
      for (let i = 0; i < 7; i++) leaf(lerp(0.0, 0.7, i / 7), R() * TAU, lerp(0.07, 0.12, R()) * s * (1 - 0.5 * i / 7), 0.022 * s, 3, lerp(0.5, 1.0, R()), tone, 0.12);
      const nf = 40 + Math.floor(R() * 16), rr = lerp(0.035, 0.06, R()) * s;
      for (let f = 0; f < nf; f++) { const q = Math.sqrt(R()); headP(1, R() * TAU, q * rr, lerp(0.013, 0.017, R()) * s, 0, 0.004 - q * q * 0.012 * s); }
    },
    harebell(x, d, s) {
      plant(x, d, lerp(0.24, 0.42, R()) * s, 0.3, 0.12 + 0.1 * R());
      stem(1, 0.0016);
      for (let i = 0; i < 4; i++) leaf(lerp(0.0, 0.4, i / 4), R() * TAU, lerp(0.05, 0.09, R()) * s, 0.006 * s, 0, lerp(0.6, 1.1, R()), 0.5, 0.15);
      const nb = 1 + Math.floor(R() * 2.4);
      for (let b = 0; b < nb; b++) headP(lerp(0.86, 1.0, b / Math.max(1, nb)), R() * TAU, 0.022 * s, lerp(0.02, 0.028, R()) * s, 1, 0.012 * s);
    },
    buttercup(x, d, s) {
      plant(x, d, lerp(0.24, 0.4, R()) * s, 0.4, 0.1);
      stem(1, 0.0022);
      for (let i = 0; i < 3; i++) leaf(0, R() * TAU, lerp(0.05, 0.08, R()) * s, 0.04 * s, 3, lerp(0.3, 0.6, R()), 0.6, 0.12);
      const nh = 1 + Math.floor(R() * 2.5);
      for (let i = 0; i < nh; i++) headP(1 - 0.12 * i, R() * TAU, i ? 0.03 * s : 0, lerp(0.016, 0.02, R()) * s, 3, 0);
    },
    oats(x, d, s) {
      plant(x, d, lerp(0.55, 0.95, R()) * s, 0.28, 0.16 + 0.15 * R());
      stem(1, 0.0026);
      for (let i = 0; i < 3; i++) leaf(lerp(0.05, 0.4, i / 3), R() * TAU, lerp(0.15, 0.26, R()) * s, 0.008 * s, 0, lerp(0.5, 0.9, R()), lerp(0.4, 0.9, R()), 0.3);
      const ns = 7 + Math.floor(R() * 7);
      for (let k = 0; k < ns; k++) headP(lerp(0.64, 0.99, k / ns), k * 2.6 + R() * 0.5, lerp(0.03, 0.05, R()) * s, lerp(0.022, 0.03, R()) * s, 2, lerp(0.01, 0.03, R()) * s);
    },
    sorrel(x, d, s) {
      plant(x, d, lerp(0.5, 0.8, R()) * s, 0.42, 0.06 + 0.08 * R());
      stem(1, 0.003 * s);
      for (let i = 0; i < 3; i++) leaf(0.02 * i, R() * TAU, lerp(0.09, 0.14, R()) * s, 0.035 * s, 1, lerp(0.6, 1.0, R()), 0.3, 0.1);
      const nseed = 40 + Math.floor(R() * 25);
      for (let k = 0; k < nseed; k++) { const t = lerp(0.6, 1.0, Math.pow(R(), 0.8)); headP(t, R() * TAU, (1.05 - t) * 0.16 * s * R(), 0.0085 * s, 5, 0); }
    },
    tussock(x, d, s) {
      const n = 26 + Math.floor(R() * 14), tone = lerp(0.2, 0.6, R());
      plant(x, d, 0.5 * s, 0.25, 0.05);
      // (tone above 1: the clump's own drier, paler blades, so the tussock reads apart from the meadow's grass)
      for (let i = 0; i < n; i++) leaf(0, R() * TAU, lerp(0.4, 0.85, R()) * s, lerp(0.009, 0.014, R()) * s, 0, lerp(0.9, 1.4, R()), 1.2 + R() * 0.6, lerp(0.35, 0.7, R()));
      const nf = 2 + Math.floor(R() * 3);
      for (let j = 0; j < nf; j++) SPECIES.oats(x + (R() - 0.5) * 0.12, d + (R() - 0.5) * 0.12, s * 1.15);
    },
    umbel(x, d, s) {
      plant(x, d, lerp(0.95, 1.3, R()) * s, 0.5, 0.06 + 0.06 * R());
      stem(1, 0.006 * s);
      for (let i = 0; i < 4; i++) leaf(lerp(0.0, 0.45, i / 4), R() * TAU, lerp(0.22, 0.34, R()) * s, 0.09 * s, 3, lerp(0.35, 0.7, R()), 0.5, 0.3);
      // the compound umbel: rays out from the top (thin leaves of the stem's own wind), an umbellet at each end
      const nr = 9 + Math.floor(R() * 4);
      for (let r = 0; r < nr; r++) {
        // (v11i) as in a real compound umbel the outer rays are longer and flatter, the inner ones short and
        // steep, so the umbellets make a lumpy dome, not a flat plate (side-on a flat plate read as a white dash)
        const inner = R(), ang = (r / nr) * TAU + R() * 0.3;
        const ray = lerp(0.13, 0.06, inner) * s * lerp(0.9, 1.1, R()), el = lerp(0.55, 1.3, inner) + (R() - 0.5) * 0.2;
        leaf(1, ang, ray, 0.003, 0, el, 0.6, 0.05);
        const off = ray * Math.cos(el), up = ray * Math.sin(el);
        const nf = 7 + Math.floor(R() * 4);
        for (let f = 0; f < nf; f++) {
          const a2 = R() * TAU, q = Math.sqrt(R()) * 0.02 * s;
          // the umbellet's florets sit round the ray's end in a small mound (higher at its centre), with gaps
          const fx = Math.cos(ang) * off + Math.cos(a2) * q, fz = Math.sin(ang) * off + Math.sin(a2) * q;
          headP(1, Math.atan2(fz, fx), Math.hypot(fx, fz), lerp(0.011, 0.015, R()) * s, 0, up + (0.02 * s - q) * 0.7, 0.45);
        }
      }
    },
    // (v11i) foreground plants for depth, in the bottom corners: real leaves on their own stalks in the wind
    dock(x, d, s) {
      // burdock: a stout leafy stem standing above the grass, big wavy heart-shaped leaves on long stalks low on
      // it, smaller ones higher up, a burr-headed top; and a few broad basal leaves bowed over the grass
      plant(x, d, lerp(0.85, 0.95, R()) * s, 0.62, 0.06);
      stem(1, 0.01 * s);
      const nl = 7 + Math.floor(R() * 3), y0 = R() * TAU;
      for (let i = 0; i < nl; i++) {
        const t0 = lerp(0.4, 0.88, i / nl), k = 1 - 0.45 * i / nl;
        leaf(t0, y0 + i * 2.4 + (R() - 0.5) * 0.4, lerp(0.36, 0.46, R()) * s * k, lerp(0.17, 0.22, R()) * s * k, 5, lerp(0.35, 0.75, R()), lerp(0.1, 0.5, R()), lerp(0.22, 0.4, R()));
      }
      for (let k = 0; k < 40; k++) { const t = lerp(0.78, 1.0, Math.pow(R(), 0.7)); headP(t, R() * TAU, (1.04 - t) * 0.22 * s * R(), 0.016 * s, 4, 0); }
      plant(x + 0.05, d - 0.04, 0.3 * s, 0.6, 0.04);
      for (let i = 0; i < 4; i++) leaf(0, R() * TAU, lerp(0.5, 0.65, R()) * s, lerp(0.22, 0.28, R()) * s, 5, lerp(0.75, 1.1, R()), lerp(0.1, 0.4, R()), lerp(0.25, 0.4, R()));
    },
    fern(x, d, s) {
      // bracken: a tall bare stalk, its broad frond spread out level above the grass in a few arching
      // branches, each cut into slanted pinnae; a younger frond or two lower beside it
      for (let f = 0; f < 2; f++) {
        plant(x + f * 0.12, d - f * 0.08, lerp(0.8, 0.92, R()) * s * (f ? 0.8 : 1), 0.5, 0.1 + 0.08 * R());
        stem(1, 0.006 * s);
        const nb = 7 + Math.floor(R() * 3), y0 = R() * TAU;
        for (let i = 0; i < nb; i++) {
          const t0 = lerp(0.62, 0.98, i / nb), k = 1 - 0.5 * i / nb;
          leaf(t0, y0 + i * 2.2 + (R() - 0.5) * 0.4, lerp(0.32, 0.42, R()) * s * k, lerp(0.12, 0.15, R()) * s * k, 6, lerp(0.05, 0.4, R()), lerp(0.3, 0.8, R()), lerp(0.25, 0.45, R()));
        }
      }
    },
    // (v11j) a lady-fern clump: arching fronds from one crown at the ground, bowed outward (round the boulders)
    fernclump(x, d, s) {
      plant(x, d, 0.3 * s, 0.45, 0.04);
      const nf = 6 + Math.floor(R() * 5), y0 = R() * TAU;
      for (let i = 0; i < nf; i++) leaf(0, y0 + (i / nf) * TAU + (R() - 0.5) * 0.5, lerp(0.32, 0.5, R()) * s, lerp(0.09, 0.12, R()) * s, 6, lerp(0.75, 1.2, R()), lerp(0.3, 0.8, R()), lerp(0.35, 0.6, R()));
    },
    // (v11j) a broad-bladed sedge / cocksfoot tuft: wider, stiffer blades in a fountain (a patch of another grass)
    sedge(x, d, s) {
      plant(x, d, 0.35 * s, 0.4, 0.05);
      const nb = 10 + Math.floor(R() * 8), tone = lerp(0.3, 0.9, R());
      // (Part Q: finer blades; the broad ones read as a too-thick plant)
      for (let i = 0; i < nb; i++) leaf(0, R() * TAU, lerp(0.22, 0.4, R()) * s, lerp(0.005, 0.008, R()) * Math.min(s, 1.1), 0, lerp(0.95, 1.45, R()), tone, lerp(0.3, 0.55, R()));
    },
  };

  // ---- drifts: each kind where its own noise field is high, sized by distance
  // (v11i: more of each, and each spot a small clump of its kind: 1..cl plants within ~0.5 m; the middle
  // distance's plants larger (mid), so a yarrow umbel or a sorrel panicle at 8 m is a shape, not a speck)
  const DRIFTS = [
    // kind, count, r range (m), noise scale, threshold, offset, clump size
    ['plantain', 150, [1.6, 13], 0.35, 0.5, 3.1, 2],
    ['clover', 80, [1.6, 10], 0.4, 0.52, 7.7, 1],
    ['yarrow', 190, [2.0, 15], 0.22, 0.52, 11.3, 4],
    ['oats', 300, [1.8, 14], 0.3, 0.42, 5.2, 3],
    ['sorrel', 60, [2.5, 14], 0.25, 0.6, 2.4, 3],
    ['harebell', 130, [1.8, 11], 0.45, 0.56, 9.9, 3],
    ['buttercup', 60, [2.0, 9], 0.5, 0.62, 13.7, 3],
    ['umbel', 16, [4.5, 13], 0.2, 0.62, 6.6, 2],
    // (v11j) more kinds through the field: broad-bladed sedge patches, a few fern clumps
    ['sedge', 70, [1.8, 12], 0.33, 0.56, 4.4, 3],
    ['fernclump', 18, [2.5, 10], 0.28, 0.66, 8.8, 2],
    // (Part Q) the background meadow gets the same variety: flowers, herbs and seed heads out to ~32 m, larger with
    // distance so they read as specks of white, violet, gold and rust in the grass, not nothing
    ['yarrow', 110, [13, 32], 0.18, 0.5, 21.3, 4],
    ['harebell', 50, [13, 26], 0.3, 0.55, 19.9, 3],
    ['buttercup', 40, [13, 26], 0.35, 0.58, 23.7, 3],
    ['sorrel', 45, [13, 32], 0.2, 0.55, 12.4, 3],
    ['oats', 80, [13, 32], 0.25, 0.48, 15.2, 4],
    ['plantain', 40, [13, 24], 0.3, 0.55, 13.1, 2],
  ];
  const LOW = new Set(['plantain', 'clover', 'buttercup', 'harebell']);
  const mid = (r) => lerp(1, 1.5, Math.min(1, Math.max(0, (r - 3.5) / 7.5))) * lerp(1, 1.5, Math.min(1, Math.max(0, (r - 13) / 18)));
  const TALL = { umbel: 1.2, sorrel: 1.45, oats: 1.4 };      // (the tall kinds: never taller than a person's chest)
  for (const [kind, count, [r0, r1], ns, thr, off, cl] of DRIFTS) {
    let n = 0, guard = 0;
    while (n < count && guard++ < count * 60) {
      const a = (R() * 2 - 1) * 1.0;
      const r = lerp(r0, r1, Math.pow(R(), 1.5));
      if (r > edgeR(a) * 0.92) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a);
      const y = heightAt(x, d);
      const sv = W2S(x, y, -d);
      if (sv.u < -0.2 || sv.u > 1.2 || sv.v > 1.05) continue;     // (the widest screens see design u -0.17 .. 1.17)
      if (LOW.has(kind) && r0 < 12 ? herbPatch(x, d) < HERB_T + 0.04 * (thr - 0.5) : vnoise(x * ns + off, d * ns - off) < thr) continue;
      if (avoid(x, y, d)) continue;
      const m = 1 + Math.floor(R() * cl);
      for (let j = 0; j < m && n < count; j++) {
        const xx = j ? x + (R() - 0.5) * 0.9 : x, dd = j ? d + (R() - 0.5) * 0.9 : d;
        if (j && avoid(xx, heightAt(xx, dd), dd)) continue;
        const sc = fitS(kind, xx, dd, Math.min(TALL[kind] || 9, sizeR() * mid(r)) * (j ? lerp(0.7, 1, R()) : 1));
        if (sc > 0) { const mk = mark(); SPECIES[kind](xx, dd, sc); if (thinLR(kind, xx, heightAt(xx, dd), dd)) cut(mk); }
        n++;
      }
    }
  }
  // ---- hero clumps (placed by hand in the design frame: u, d (m), kind, scale)
  // (umbellifers against the misty valley right of the prompt and on the far left; tussocks in the foreground)
  // (v11i: more tall plants whose heads stand against the bright mist of the valley and the hill's sky band:
  // umbels, sorrel and oat tussocks between the prompt and the right-hand stone)
  const HEROES = [
    [0.66, 3.0, 'tussock', 1.15], [0.99, 2.8, 'tussock', 1.3], [0.47, 4.6, 'tussock', 1.0], [0.3, 6.5, 'tussock', 0.95],
    [0.685, 3.9, 'umbel', 1.0], [0.715, 4.3, 'umbel', 0.85], [0.655, 5.6, 'umbel', 1.1], [0.36, 7.5, 'umbel', 1.0], [1.08, 4.2, 'umbel', 1.05],
    [0.42, 4.6, 'sorrel', 1.25], [0.88, 7.0, 'sorrel', 1.2],
    [0.53, 5.2, 'umbel', 1.15], [0.565, 6.4, 'umbel', 1.25], [0.61, 7.2, 'umbel', 1.3], [0.745, 6.8, 'umbel', 1.2], [0.79, 3.6, 'umbel', 0.9],
    [0.5, 6.0, 'sorrel', 1.4], [0.6, 4.4, 'sorrel', 1.2], [0.73, 5.6, 'sorrel', 1.35], [0.94, 6.4, 'sorrel', 1.3],
    [0.56, 4.0, 'tussock', 1.1], [0.77, 4.9, 'tussock', 1.15], [0.62, 8.5, 'tussock', 1.4], [0.9, 4.0, 'tussock', 1.0],
  ];
  for (const [u, d0, kind, sc] of HEROES) {
    const p = S2W(u, 0.85, d0);
    const x = p[0], d = -p[2];
    if (avoidHard(x, heightAt(x, d), d)) continue;
    // (v11j) below the valley (44's circle) the umbels and sorrel stand in the full grass, their heads in its
    // soft top rather than alone on thin stems against the mist
    const inBand = u > 0.46 && u < 0.86 && (kind === 'umbel' || kind === 'sorrel');
    const s2 = fitS(kind, x, d, sc * (inBand ? 0.8 : 1));
    // (v11z) one umbel of the lower-right group taken out (the white cluster a little lighter); (2026-12-02) and the
    // flowering ones in the thinned meadow left of the prompt
    if (s2 > 0) { const mk = mark(); SPECIES[kind](x, d, s2); if ((u === 0.715 && kind === 'umbel') || thinLR(kind, x, heightAt(x, d), d)) cut(mk); }
  }
  // (v11i) the dark foreground plants in the bottom corners (placed on the frame's bottom edge: u, d (m), kind,
  // scale); they stand outside the tree's foot and the stone's view, so no avoid test
  // (about 1.6 m out, in front of the near grass: the frame's bottom edge cuts their stems, their leaves rise
  // into the corners, dark against the paler meadow behind; a second one further back in each corner)
  // ---- (v11j) round the boulders' feet: fern clumps at the sides and behind, small flowers (harebells,
  // buttercups, yarrow) and a few tall stems (oats, sorrel); low in front of the right-hand stone so it is seen
  if (M.rocks) {
    M.rocks.forEach((rk, ri) => {
      // (Part M: round the right-hand stone fewer stalks, more low flowers in the grass)
      const ring = ri ? [['fernclump', 2, 1.0], ['harebell', 3, 0.85], ['buttercup', 2, 0.85], ['yarrow', 1, 0.8], ['oats', 1, 0.9], ['plantain', 2, 0.9], ['sedge', 2, 0.8], ['clover', 1, 0.9]]
        : [['fernclump', 3, 1.0], ['harebell', 4, 0.9], ['buttercup', 3, 0.9], ['yarrow', 3, 0.85], ['oats', 3, 1.0], ['plantain', 2, 0.9], ['sedge', 2, 0.8]];
      for (const [kind, n, sc] of ring) for (let i = 0; i < n; i++) {
        for (let tries = 0; tries < 12; tries++) {
          const th = R() * TAU, k = lerp(0.95, 1.55, R());
          const x = rk.x + Math.cos(th) * rk.rx * k, d = rk.d + Math.sin(th) * rk.rd * k;
          if (M.inRock && M.inRock(x, d)) continue;
          const front = d < rk.d - rk.rd * 0.3;                 // between the eye and the stone
          const tall = kind === 'oats' || kind === 'sorrel' || kind === 'fernclump';
          if (front && tall) continue;
          if (M.beforeStone && M.beforeStone(x, heightAt(x, d), d) && kind !== 'buttercup' && kind !== 'harebell' && kind !== 'plantain') continue;
          const s2 = fitS(kind, x, d, sc * lerp(0.8, 1.1, R()));
          if (s2 > 0) { const mk = mark(); SPECIES[kind](x, d, s2); if (thinLR(kind, x, heightAt(x, d), d)) cut(mk); }
          break;
        }
      }
    });
  }
  const CORNERS = [[0.03, 1.6, 'dock', 1.05], [0.17, 2.4, 'fern', 0.95], [0.955, 1.65, 'fern', 1.05], [1.0, 2.7, 'dock', 0.9]];
  for (const [u, d0, kind, sc] of CORNERS) {
    const p = S2W(u, 0.97, d0);
    SPECIES[kind](p[0], -p[2], sc);
  }
  // ---- (v11z: "those long tuby grass I don't like ... use the foreground's plants") the broad, tube-like grass tiles
  // are gone from the meadow's cards (notes-meadow.js); in their place, small patches of the near field's leafy mix
  // (plantain rosettes and clover, a few yarrow heads and harebells) through the middle field's sides, by the tree's
  // foot and on the right (the open centre and the lower-right flowers left as they are). Planted last, so nothing
  // before them moves.
  {
    const PATCHES = [[0.2, 11.0, 1.6], [0.3, 14.0, 1.8], [0.12, 9.0, 1.2], [0.22, 7.5, 1.2], [0.33, 9.5, 1.2],
      [0.12, 3.0, 0.8], [0.28, 3.6, 0.8], [0.9, 3.4, 0.8], [0.97, 4.4, 0.7], [0.75, 8.0, 1.2], [0.88, 10.0, 1.4], [0.8, 12.5, 1.4]];
    const MIX = [['plantain', 2], ['clover', 2], ['yarrow', 1], ['harebell', 1]];
    for (const [u, d0, rad] of PATCHES) {
      const c = S2W(u, 0.85, d0), far = Math.min(1, Math.max(0, (d0 - 4) / 6));
      for (const [kind, n] of MIX) for (let i = 0; i < n; i++) {
        const a = R() * TAU, q = Math.sqrt(R()) * rad;
        const x = c[0] + Math.cos(a) * q, d = -c[2] + Math.sin(a) * q * 0.8;
        if (avoid(x, heightAt(x, d), d)) continue;
        const s2 = fitS(kind, x, d, lerp(0.8, 1.15, R()) * lerp(1, 1.4, far));
        if (s2 > 0) { const mk = mark(); SPECIES[kind](x, d, s2); if (thinLR(kind, x, heightAt(x, d), d)) cut(mk); }
      }
    }
  }

  const object = new THREE.Group();
  const disposables = [];
  const U = { ...uniforms, uFogK: fogK, uTreeSh: M.treeSh || { value: { x: 0, y: -99, z: 1, w: 1 } }, cDark: colors.cDark, cMid: colors.cMid, cOlive: colors.cOlive, cTip: colors.cTip, cFog: colors.cFog, cFlower: colors.cFlower };
  const make = (S, geo, vs, a2c) => {
    const n = S.A.length / 4;
    if (!n) return 0;
    geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(S.A), 4));
    geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(S.B), 4));
    geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(S.C), 4));
    geo.setAttribute('iD', new THREE.InstancedBufferAttribute(new Float32Array(S.D), 4));
    geo.instanceCount = n;
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: PLANT_FS, uniforms: U, side: THREE.DoubleSide, toneMapped: false, alphaToCoverage: !!a2c });
    disposables.push(geo, m);
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    object.add(mesh);
    return n;
  };
  const parts = make(rib, ribbon(THREE, 6), RIBBON_VS, true) + make(head, quad(THREE), HEAD_VS, true);
  return { object, parts, dispose() { for (const d of disposables) d.dispose(); } };
}
