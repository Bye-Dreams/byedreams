// ─────────────────────────────────────────────────────────────────────────────
//  Notes canopy — the meadow (js/worlds/notes-meadow.js), v11 pass 2 (docs/BRIEF_V11.md Part E.4; guide 38)
//
//  The moonlit meadow under the tree: the ground rolls away from the eye, dips toward the valley in the
//  middle and rises into a hill on the right (its far edge authored in the design frame where 38 draws it,
//  EDGE below); behind that edge the valley (the far-land layer of notes-scene.js) shows.
//    · ground     dark green-blue, combed by the wind: long pale sheens run across it with the gust fronts
//    · grass      ~40 k GPU-instanced blades in three distance sets (fine blades, short dense clumps, long
//                 seed stems with loose panicles), clumped with bare patches, windswept to the right
//    · plants     (v11h, js/worlds/notes-plants.js) plantain, clover, yarrow, harebells, buttercups, wild oats,
//                 sorrel, hero tussocks and umbellifers: real geometry hung on stems that bend in the wind
//                 (the scanned seed-grass cards of pass 2 are retired: an image bent on a card is not wanted)
//    · plumes     silver grass (feathery heads of fine barbs) in groups: tall by the trunk, a few mid-left
//    · flowers    small white five-petalled flowers in twos and threes; lupins (violet spikes of florets)
//    · rocks      two soft mossy boulders (displaced spheres, Poly Haven mossy_rock CC0, triplanar)
//  Wind: the shared field (js/lib/wind-field.js), per-kind stiffness, a spring's overshoot as a gust
//  arrives, a permanent windswept lean, flutter livelier near the eye; the pointer stirs the grass under it.
//  v11j (Part J "fluffy grass filled, not blading"; Part L "the centre not blocked", "a strong shadow system"):
//    · tufts      most blades now grow in tufts that arch out from one heart (splay in kind's fraction), denser
//    · clumps     ~8.6 k scanned grass clumps on cards (assets/notes/grass-tufts.webp, Poly Haven CC0), graded into
//                 the night palette: fewer, bigger ones far off, seed-headed ones mixed in, a row along the far edge
//                 (its soft skyline), rings round the boulders' feet and small tufts lodged on their shoulders
//    · ground     a scanned turf's grain (assets/notes/grass-ground.webp), dark between the tufts
//    · shadow     occlusion toward the roots and in a tuft's / clump's heart, only the tips and the moon side lit;
//                 the big tree's shade on the meadow (uTreeSh); the right hill's sheen kept low
//    · centre     design u 0.25..0.75 stays open: nothing rises above a line just below the far edge (capH); the
//                 tall kinds (plumes, umbels, sorrel, oats) stand at the sides; the prompt kept clear of flowers
//    · rocks      grown in at the foot (ragged moss / shade band in ROCK_FS), plants round them (notes-plants.js)
//  Part M: the moon's backlight: a cool silver rim on blade and plant tips, seed heads, plumes and the boulders' top
//  edges (strongest looking toward the moon, none behind the prompt: vCalm); the right-hand lupins in loose groups.
//  Part N: a few fireflies (js/worlds/notes-fireflies.js), created and updated here.
//  Part P: the wind is occasional (calm spells, light sways, a few bigger gusts: wind-field.js windSwell scales the
//  gusts and the idle flutter), a gentler pointer stir, about a third of the stems lean left or stand upright, the
//  boulders in their own shadow (lit only where they face the moon, sky fill on top, crevices, base, tree shade).
//  Part Q: the pointer as springs (uPtrS: a sweep's speed kicks, the grass sways back with an overshoot or two),
//  more foreground clumps and a turfed hill on the right, no broad near tiles, softer herb patches and prompt calm,
//  atmospheric perspective (the near a little darker, the distance lifting), the plumes back to right-leaning.
//
//    createMeadow(THREE, { S2W, W2S, uniforms, grassAtlas, rock, rockN }) → { object, heightAt(x, d), update(t), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { SPEED, BASE } from '../lib/wind-field.js';
import { createPlants, herbPatch, HERB_T } from './notes-plants.js';
import { createFireflies } from './notes-fireflies.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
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
const clumpAt = (x, d) => clamp(0.62 * vnoise(x * 0.3 + 3.1, d * 0.3 + 7.7) + 0.38 * vnoise(x * 1.1 + 11.3, d * 1.1 + 2.9), 0, 1);

// the meadow's far edge in the design frame (u → v) and its distance (m): behind the tree on the left, the
// dip toward the valley in the middle, the hill rising on the right (38)
const EDGE_V = [[-0.4, 0.6], [0.1, 0.607], [0.2, 0.635], [0.3, 0.69], [0.38, 0.735], [0.46, 0.762], [0.54, 0.772], [0.62, 0.758], [0.7, 0.728], [0.8, 0.695], [0.9, 0.668], [1.0, 0.655], [1.4, 0.635]];
const EDGE_D = [[-0.4, 20], [0.1, 22], [0.3, 30], [0.5, 42], [0.7, 34], [1.0, 28], [1.4, 26]];
/** the meadow's far edge (design v) at design u (notes-scene.js stands the far tree belts on it) */
export function edgeVAt(u) { return interp(EDGE_V, u); }
function interp(tab, u) {
  if (u <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (u <= tab[i][0]) { const [u0, v0] = tab[i - 1], [u1, v1] = tab[i]; return lerp(v0, v1, (u - u0) / (u1 - u0)); }
  return tab[tab.length - 1][1];
}

const GRASS_VS = /* glsl */`
in vec4 iA;      // world x, y, z, height
in vec4 iB;      // width, yaw, rnd, kind
#if defined(BARB) || defined(LUPIN) || defined(CARD)
in vec4 iC;
#endif
uniform float uTime, uMotion, uPxScale, uSwell;
uniform vec2 uWdir;
uniform vec4 uPtr;
uniform vec4 uPtrS[3];
// (Part Q) the pointer's springs (notes-scene.js): each pocket's signed displacement, falling off around its place
float ptrStir(vec4 clip) {
  vec2 p = clip.xy / clip.w; float s = 0.0;
  for (int i = 0; i < 3; i++) s += uPtrS[i].z * (1.0 - smoothstep(0.0, 0.22, length(p - uPtrS[i].xy)));
  return s;
}
out float vT;
out float vGust;
out float vRnd;
out float vDepth;
out float vKind;
out float vSide;
out vec2 vQ;
out vec3 vBase;
out float vCalm;
out float vPocket;
out float vEr;
out float vVw;
out float vTsh;
out float vBack;
uniform vec4 uTreeSh;
uniform vec3 uMoonDir;
uniform float uEdgeR[33];
uniform vec4 uValleyA;
// (Part V) how much of the valley lies behind the meadow's edge on this bearing (1 in the middle, 0 at the sides,
// where the tree belts stand on the edge): only there does the crest take the valley's mist; under the trees the
// far grass keeps its own darker texture and a darker contact zone, so the trees stand on the ground
float valleyW(vec3 w) { float a = atan(w.x, max(0.01, -w.z)); return smoothstep(uValleyA.x, uValleyA.y, a) * (1.0 - smoothstep(uValleyA.z, uValleyA.w, a)); }
// (Part R / T) where a point stands between the eye and the meadow's far edge: 0 at the eye, 1 at the edge (its crest
// against the valley). Toward the crest the grass takes on the valley's own lower mist (Part T: neither a light nor a
// dark line, only a soft change of texture where the meadow meets the valley)
float edgeRatio(vec3 w) {
  float f = clamp((atan(w.x, max(0.01, -w.z)) + 1.15) / 2.3 * 32.0, 0.0, 31.99);
  int i = int(f);
  return length(w.xz) / mix(uEdgeR[i], uEdgeR[i + 1], fract(f));
}
float crestK(vec3 w) { return smoothstep(0.42, 0.9, edgeRatio(w)); }
float backlight(vec3 w) { float c = dot(normalize(w - cameraPosition), uMoonDir); return smoothstep(0.1, 0.95, c) * (0.55 + 0.45 * smoothstep(0.6, 0.95, c)); }
// (v11j, Part L) the big tree's shade on the meadow: the moon is high on the right, so the ground left of the trunk
// and behind it lies in its shadow (and a wider, fainter shade under the canopy)
float treeShade(vec2 xd) { vec2 q = (xd - uTreeSh.xy) / uTreeSh.zw; return clamp(exp(-dot(q, q)) + 0.35 * exp(-0.25 * dot(q, q)), 0.0, 1.0); }
float pkHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float pkNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pkHash(i), pkHash(i + vec2(1, 0)), f.x), mix(pkHash(i + vec2(0, 1)), pkHash(i + vec2(1, 1)), f.x), f.y);
}
// (Part U) the meadow's shadow pockets, taken once per plant / blade at its foot (cheaper than per pixel)
float pocketK(vec2 xd) { return smoothstep(0.5, 0.78, 0.6 * pkNoise(xd * 1.7 + 3.7) + 0.4 * pkNoise(xd * 3.6 - 1.3)); }
uniform vec3 uPromptW;
// (Part M) how near the prompt ("Read the notes") a vertex lands on screen: no backlit rim behind its words
float promptCalm(vec4 clip) {
  vec4 cp = projectionMatrix * viewMatrix * vec4(uPromptW, 1.0);
  return 0.0 * length(clip.xy / clip.w - cp.xy / cp.w);   // (Part T2: off; the meadow behind the prompt is left as it is)
}
#ifdef CARD
out vec4 vTile;
#endif
float windFront(float p) { float f = fract(p); return f < 0.18 ? smoothstep(0.0, 0.18, f) : exp(-(f - 0.18) * 4.2); }
uniform vec4 uGustPulse;
float gustPulse(vec2 xd, float t) {
  if (uGustPulse.y <= 0.0) return 0.0;
  float a = (t - uGustPulse.x) * uGustPulse.z - (xd.x + uGustPulse.w);
  return a <= 0.0 ? 0.0 : uGustPulse.y * (a < 6.5 ? smoothstep(0.0, 6.5, a) : exp(-(a - 6.5) * 0.11));   // (2026-12-02: a natural front's shape: rises over ~6.5 m, recovers over ~9 m, as windFront)
}
float stiffOf(float k) {
  return k < 0.5 ? 0.25 : k < 1.5 ? 0.42 : k < 2.5 ? 0.55 : k < 4.5 ? 0.38 : k < 5.5 ? 0.33 : k < 6.5 ? 0.3 : k < 8.5 ? 0.34 : k < 10.5 ? 0.72 : 0.5;
}
vec3 stemAt(float t, float h, float bend, vec3 wdir, vec3 base) {
  float phi = bend * t * 1.15;
  return base + wdir * (h * t * sin(phi) * 0.9) + vec3(0.0, h * t * cos(phi * 0.85), 0.0);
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
float windBend(float strength, float stiffness) {
  float s = clamp(strength, 0.0, 1.0);
  return clamp(s * (1.0 - 0.7 * stiffness), 0.0, 1.0) * (1.0 - 0.35 * stiffness * s);
}
void bendOf(vec3 base, float rnd, float kind, out float amt, out vec3 dir, out float g) {
  vec2 xd = vec2(base.x, -base.z);
  float k = stiffOf(kind);
  float lag = 0.12 + 0.45 * rnd * (0.5 + k);
  vec2 ss = strength2(xd, uTime - lag, uTime - lag - 0.6 - 0.7 * k);
  float s1 = ss.x, s0 = ss.y;
  g = s1;
  float nearK = 1.0 - smoothstep(2.5, 12.0, length(xd));
  float limp = 1.0 - k;
  // the pointer: grass under it is stirred for a moment
  vec4 cb = projectionMatrix * viewMatrix * vec4(base, 1.0);
  float stir = ptrStir(cb);
  // (Part P) the idle flutter follows the breeze's activity: in a lull the grass barely moves; the pointer's stir
  // is gentler (uPtr.z itself eases in and out slowly, notes-scene.js)
  float act = 0.2 + 0.8 * uSwell;
  float fl = sin(uTime * (3.1 + rnd * 3.2) + rnd * 40.0 + base.x * 0.7) * ((0.025 + 0.1 * s1) * act + 0.1 * abs(stir)) * (0.45 + 0.55 * nearK) * limp
           + sin(uTime * (6.9 + rnd * 2.4) + rnd * 13.0) * 0.022 * s1 * act * nearK * limp;
  // windswept: a permanent lean with the breeze; (fix round 2) varied blade to blade and clump to clump (some
  // stand nearly upright), and less in the distance, where 38's far slopes read as short combed grass
  float lean = (0.34 + 0.3 * rnd) * (1.0 - 0.55 * k) * (0.45 + 0.75 * fract(rnd * 3.71)) * (1.0 - 0.45 * smoothstep(8.0, 30.0, length(xd)));
  if (kind > 8.5 && kind < 10.5) lean *= 0.15 + 0.75 * fract(rnd * 5.37);   // lupins: mostly upright, a few leaning (Part M)
  if (kind > 10.5) lean *= 0.5;                                 // (v11j) a photo clump on a card: a gentle lean
  if (kind > 3.5 && kind < 4.5) lean += 0.1 + 0.16 * rnd;       // a plume's head weighs its stem over
  // (Part P) about a third lean the other way (left) or stand upright: not every stem to the right; the wind still
  // sways them all
  // (Part Q: not the plumes, whose heads lean with the wind; the left-leaning ones looked awkward there)
  float lv = fract(rnd * 11.37);
  if (kind < 3.5 || kind > 4.5) lean *= lv < 0.12 ? -0.55 : lv < 0.26 ? 0.1 : 1.0;
  // (Part Q) the pointer's spring: pushed, then swaying back past rest and settling
  amt = lean + 1.1 * windBend(s1, k) + 0.55 * (s1 - s0) * limp + fl + 0.55 * stir * (0.35 + 0.65 * limp);
  amt = (amt * uMotion + (lean + 0.25) * (1.0 - uMotion));
  amt = 1.35 * tanh(amt / 1.35);
  float yaw = atan(uWdir.y, uWdir.x) + (fract(rnd * 7.31) - 0.5) * 1.1;
  dir = vec3(cos(yaw), 0.0, -sin(yaw));
}
void main() {
  float h = iA.w, rnd = iB.z, kind = iB.w;
  vBase = iA.xyz; vCalm = 0.0; vPocket = pocketK(vec2(iA.x, -iA.z));
  vEr = edgeRatio(iA.xyz); vVw = valleyW(iA.xyz); vTsh = treeShade(vec2(iA.x, -iA.z)); vBack = backlight(iA.xyz + vec3(0.0, 0.3, 0.0));
  float bend; vec3 wdir; float g;
  bendOf(iA.xyz, rnd, kind, bend, wdir, g);
  vQ = vec2(0.0);
#ifdef FLOWER
  {
  vec3 c = stemAt(1.0, h, bend, wdir, iA.xyz);
  // the head faces up and a little toward the eye, tilted its own way and nodding with the stem: seen as an
  // ellipse in perspective, never a camera-facing badge
  vec3 toC = normalize(cameraPosition - c);
  vec3 nrm = normalize(vec3(0.0, 1.0, 0.0) * 0.55 + toC * 0.85 + vec3(sin(rnd * 17.0), 0.0, cos(rnd * 23.0)) * 0.28 + wdir * 0.2 * bend);
  vec3 right = normalize(cross(nrm, vec3(0.0, 0.0, 1.0)));
  vec3 up = cross(right, nrm);
  float sz = iB.x;
  vec3 p = c + (right * position.x + up * position.y) * sz;
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vQ = position.xy * 2.0; vT = 1.0; vGust = g; vRnd = rnd; vDepth = -vp.z; vKind = 8.0; vSide = 0.0;
  gl_Position = projectionMatrix * vp;
  return;
  }
#endif
#ifdef LUPIN
  {
  // a floret on a lupin's spike: iC = (t along the stem, angle around it, size, 0)
  vec3 c = stemAt(iC.x, h, bend * 0.6, wdir, iA.xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  // the spike is a cone: full florets low on it, buds tapering to a point at the top
  float taperL = clamp((1.0 - iC.x) / 0.58, 0.0, 1.0);
  float rad = iC.z * (0.35 + 1.0 * taperL);
  c += (right * cos(iC.y) + vec3(0.0, 0.0, 1.0) * sin(iC.y) * 0.5) * rad;
  vec3 p = c + (right * position.x + up * position.y) * iC.z * (0.6 + 0.7 * taperL);
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vQ = position.xy * 2.0; vT = iC.x; vGust = g; vRnd = fract(rnd * 31.7 + iC.y); vDepth = -vp.z; vKind = 10.0; vSide = sin(iC.y);
  gl_Position = projectionMatrix * vp;
  return;
  }
#endif
#ifdef BARB
  {
  float s = position.y;
  vec3 b0 = stemAt(iC.x, h, bend, wdir, iA.xyz);
  vec3 tang = normalize(stemAt(min(1.0, iC.x + 0.03), h, bend, wdir, iA.xyz) - stemAt(iC.x - 0.03, h, bend, wdir, iA.xyz));
  vec3 toC = normalize(cameraPosition - b0);
  vec3 sideC = normalize(cross(tang, toC));
  float fl = sin(uTime * (4.0 + rnd * 3.0) + iC.x * 23.0 + rnd * 17.0) * (0.06 + 0.16 * g) * (0.25 + 0.75 * uSwell) * uMotion;
  float ang = iC.y * (1.0 + 0.3 * fl + 0.2 * g);
  vec3 dir = normalize(tang * cos(ang) + sideC * sin(ang));
  vec3 hang = normalize(vec3(0.0, -1.0, 0.0) + wdir * (0.8 + 0.8 * clamp(bend, 0.0, 1.5)));
  vec3 p = b0 + dir * (iC.z * s) + hang * (iC.w * iC.z * s * s);
  vec3 bside = normalize(cross(dir, toC));
  vec4 vpB = viewMatrix * vec4(p, 1.0);
  float depthB = -vpB.z;
  float wB = max(iB.x * 0.75, 1.1 * depthB / uPxScale);
  p += bside * position.x * wB * (1.0 - 0.55 * s);
  vT = mix(iC.x, 1.0, 0.5 * s); vGust = g; vRnd = rnd; vDepth = depthB; vKind = 3.0; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vCalm = promptCalm(gl_Position);
  return;
  }
#endif
#ifdef CARD
  {
  // (v11j) a scanned grass clump on a card (assets/notes/grass-tufts.webp): it faces the eye and its top goes
  // with the wind (half the bend of a blade: a clump is a mass, not a stalk); iC = (tile, flip, tone, calm)
  float t = position.y;
  vec3 p = stemAt(t, h, bend * 0.5, wdir, iA.xyz);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  p += side * position.x * iB.x * (1.0 + 0.06 * t * sin(uTime * (1.7 + rnd) + rnd * 30.0) * uMotion);
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vQ = vec2(position.x + 0.5, t); vTile = iC; vT = t; vGust = g; vRnd = rnd; vDepth = -vp.z; vKind = 11.0; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * vp;
  vCalm = promptCalm(gl_Position);
  return;
  }
#endif
  float t = position.y;
  vec3 p = stemAt(t, h, bend, wdir, iA.xyz);
  // (v11j) a blade of a tuft arches out from the tuft's heart (its splay in kind's fraction), so a tuft is a
  // soft mound of blades, not a bundle of stakes
  if (kind < 2.5 && (kind < 0.5 || kind > 1.5)) p += (vec3(-sin(iB.y), 0.0, cos(iB.y)) * 0.85 - vec3(0.0, 0.32, 0.0)) * (h * t * t * fract(kind) * 2.5);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side0 = vec3(cos(iB.y), 0.0, sin(iB.y));
  vec3 camSide = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 side = normalize(mix(side0, camSide, 0.6));
  float stem = step(0.5, kind) * step(kind, 1.5);
  float panicle = clamp((t - 0.72) / 0.28, 0.0, 1.0);
  float taper = stem > 0.5
    ? (t > 0.72 ? 0.55 + 0.9 * sin(panicle * 3.14159) * (0.55 + 0.45 * sin(t * 61.0 + rnd * 20.0)) : 0.55)
    : (kind > 3.5 && kind < 4.5) || (kind > 5.5) ? mix(1.0, 0.7, t)
    : pow(max(0.0, 1.0 - t), kind > 1.5 && kind < 2.5 ? 0.9 : 0.7);
  vec4 vp = viewMatrix * vec4(p, 1.0);
  float depth = -vp.z;
  float w = max(iB.x, 1.05 * depth / uPxScale);
  p += side * position.x * w * taper;
  vT = t; vGust = g; vRnd = rnd; vDepth = depth; vKind = kind; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vCalm = promptCalm(gl_Position);
}`;

const GRASS_FS = /* glsl */`
precision highp float;
in float vT;
in float vGust;
in float vRnd;
in float vDepth;
in float vKind;
in float vSide;
in vec2 vQ;
in vec3 vBase;
in float vCalm;
in float vPocket;
#ifdef CARD
uniform sampler2D tAtlas;
in vec4 vTile;
#endif
uniform vec3 cDark, cMid, cOlive, cTip, cSheen, cStem, cPlume, cPlumeLit, cFog, cFlower, cLupin, cLupinLit, cGroundLit;
uniform float uFogK;
uniform vec3 cValley;
// (budget pass) the per-plant terms come from the vertex shader: vEr edge ratio, vVw valley weight, vTsh tree shade,
// vBack moon backlight
in float vEr;
in float vVw;
in float vTsh;
in float vBack;
out vec4 fragColor;
// (Part M) the moon is behind the meadow, high on the right: thin blades, tips and seed heads between the eye and the
// moon's side of the sky are backlit (light scattered through them), a cool silver edge; strongest looking toward it
const vec3 RIM = vec3(0.6, 0.65, 0.8);
void main() {
  float r2 = fract(vRnd * 13.17), r3 = fract(vRnd * 29.71);
  float rim = 0.0;                                  // (Part M) how much of the backlit rim this fragment takes
  float nearK = 1.0 - smoothstep(2.0, 9.0, vDepth);
  vec3 col; float a = 1.0;
#if defined(FLOWER)
  // five broad white petals (overlapping ellipses), a little cupped and veined, a yellow-green eye of stamens
  // five (sometimes six) petals of slightly different length and turn, veined, cupped: pale toward the tips,
  // a cool shade toward the heart; a small yellow-green eye of stamens
  float th0 = vRnd * 6.283;
  float np = fract(vRnd * 7.7) < 0.3 ? 6.0 : 5.0;
  float m = 0.0, shade = 0.0, along = 0.0;
  for (int k = 0; k < 6; k++) {
    if (float(k) >= np) break;
    float fk = float(k);
    float a = th0 + fk * 6.283 / np + (fract(sin(fk * 12.9 + vRnd * 78.2) * 437.5) - 0.5) * 0.35;
    float len = 0.88 + 0.2 * fract(sin(fk * 4.1 + vRnd * 31.3) * 913.7);
    vec2 dir = vec2(cos(a), sin(a));
    vec2 q = vec2(dot(vQ, dir) - 0.46 * len, dot(vQ, vec2(-dir.y, dir.x)));
    float e = length(q / (vec2(0.5, 0.31) * len));
    float pm = 1.0 - smoothstep(0.8, 1.0, e);
    // (fix round 1) each petal its own light: the ones turned up-right to the moon paler, the others in a cool
    // shade, a darker rim along the outline: a flower in the grass at night, not a white sticker
    float lit = 0.72 + 0.28 * clamp(dot(dir, vec2(0.6, 0.8)) * 0.5 + 0.5, 0.0, 1.0);
    if (pm > m) { m = pm; along = clamp(dot(vQ, dir) / len, 0.0, 1.0); shade = lit * (0.8 + 0.2 * smoothstep(1.0, 0.45, e)) + 0.05 * sin(q.y * 46.0 / len); }
  }
  float r = length(vQ);
  float eye = 1.0 - smoothstep(0.13, 0.18, r);
  if (m < 0.02 && eye < 0.02) discard;
  col = cFlower * shade * (0.86 + 0.14 * r2);
  col = mix(cFlower * vec3(0.62, 0.66, 0.82), col, smoothstep(0.1, 0.75, along));        // the cup's cool shade
  vec3 stam = mix(vec3(0.6, 0.58, 0.36), vec3(0.75, 0.72, 0.45), step(0.6, fract(sin(dot(floor(vQ * 18.0), vec2(12.9, 78.2))) * 437.5)));
  col = mix(col, stam, eye);
  a = max(m, eye);
#elif defined(LUPIN)
  // a floret: a small rounded pea-flower, violet, paler toward the spike's top, darker on its shaded side
  // a pea flower seen from the side: a rounded banner over a darker keel
  vec2 fq = vQ * vec2(1.0, 1.15);
  float r = length(fq);
  float m = 1.0 - smoothstep(0.55, 1.0, r + 0.15 * sin(atan(fq.y, fq.x) * 3.0 + vRnd * 9.0));
  if (m < 0.03) discard;
  col = mix(cLupin, cLupinLit, smoothstep(0.35, 1.0, vT) * (0.45 + 0.55 * r2)) * (0.7 + 0.4 * (0.5 + 0.5 * vSide));
  col *= mix(0.6, 1.0, smoothstep(-0.6, 0.3, vQ.y));                  // the keel below in shade
  col *= 1.0 - 0.3 * smoothstep(0.2, 0.9, r);
  a = m;
#elif defined(CARD)
  // (v11j) the scanned clump: its own light and shade (luminance) and dryness (straw vs green) graded into the
  // meadow's night palette, dark at the root, the upper blades catching the moon; calm behind the prompt
  vec2 q = vQ;
  if (vTile.y > 0.5) q.x = 1.0 - q.x;
  vec2 uv = vec2((mod(vTile.x, 4.0) + q.x) * 0.25, 1.0 - (floor(vTile.x * 0.25) + 1.0) * 0.25 + q.y * 0.2475);
  vec4 tx = texture(tAtlas, uv);
  // (the small mips lose coverage: thicken it with the mip level, then a crisp one-pixel edge for the a2c)
  vec2 du = fwidth(uv * vec2(2048.0, 1024.0));
  float al = tx.a * (1.0 + 0.45 * max(0.0, log2(max(max(du.x, du.y), 1.0))));
  a = clamp((al - 0.42) / max(fwidth(al), 1e-3) + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
  float l = dot(tx.rgb, vec3(0.3, 0.55, 0.15));
  float dry = clamp((tx.r - tx.g) * 4.0 + 0.25, 0.0, 1.0);
  // (calm < 0: a tuft lodged on a boulder's shoulder, out in the moonlight: less occluded, mossier)
  float calm = max(vTile.w, 0.0), onRock = max(-vTile.w, 0.0);
  vec3 g0 = mix(mix(cMid, cOlive, r3), vec3(0.33, 0.35, 0.36), dry * 0.4) * (0.72 + 0.6 * vTile.z);
  // dark in the clump's heart, the blades' own light and shade over it, the upper blades lit by the moon
  // (Part L) depth from shadow: the clump's heart and lower layers sink into occlusion, its moon side (screen
  // right) a little lighter, only the upper blades' tips catch the light
  float mside = 0.78 + 0.44 * vQ.x;
  col = mix(cDark * 0.7, g0 * mside, pow(smoothstep(0.0, 1.0, q.y), 1.3) * clamp(0.12 + 1.55 * l, 0.0, 1.3));
  col *= mix(0.3 + 0.35 * onRock, 1.0, smoothstep(0.0, 0.75, q.y));
  col = mix(col, mix(cOlive, cTip, 0.3) * (0.6 + 0.6 * l), onRock * 0.18);
  col = mix(col, cTip * 1.05, smoothstep(0.58, 1.0, q.y) * smoothstep(0.3, 0.75, l) * (0.55 - 0.22 * calm) * mside * (1.0 - smoothstep(6.0, 18.0, vDepth) * 0.45));
  col = mix(col, cSheen, vGust * vGust * pow(q.y, 1.4) * (0.32 - 0.22 * calm));
  col *= 1.0 - 0.06 * calm;
  // backlit: the clump's upper blades, most at their thin edges (where the scan's alpha falls off)
  rim = smoothstep(0.5, 1.0, q.y) * (0.3 + 0.7 * (1.0 - smoothstep(0.45, 0.95, al))) * 0.34 * (1.0 - calm) * (1.0 - onRock * 0.5);
#else
  if (vKind < 0.5 || (vKind > 1.5 && vKind < 2.5)) {
    // blades and clumps: dark at the root, the upper half catching the moon
    col = mix(cDark * 0.8, mix(cMid, cOlive, r3), pow(vT, 1.5) * (0.3 + 0.7 * r2));
    if (vKind > 1.5) col *= 0.85;
    // (Part L) occlusion toward the root, deeper in a tuft's heart (its splay: blades crowd there)
    col *= mix(0.18, 1.0, smoothstep(0.0, 0.9, vT)) * (1.0 - 0.35 * fract(vKind) * 2.5 * (1.0 - vT));
    // (fix round 2: the pale-tipped blades only near; far off they would read as scratches across the slope)
    col = mix(col, cTip, smoothstep(0.6, 1.0, vT) * (0.24 + 0.42 * step(0.84, r3) * (1.0 - smoothstep(5.0, 10.0, vDepth))));
    col = mix(col, cSheen, vGust * vGust * pow(vT, 1.4) * (0.3 + 0.35 * r2));
    rim = smoothstep(0.62, 1.0, vT) * (0.22 + 0.16 * r2) * (1.0 - 0.5 * smoothstep(10.0, 30.0, vDepth));
  } else if (vKind < 1.5) {
    col = mix(mix(cDark, cStem, smoothstep(0.3, 1.0, vT) * (0.5 + 0.5 * r2)), mix(cStem, cTip, 0.25), smoothstep(0.72, 0.97, vT));
    rim = smoothstep(0.7, 1.0, vT) * 0.38;
  } else if (vKind < 3.5) {
    // a plume's barbs: pale silver-lavender, brightest at the head's top
    col = mix(cPlume, cPlumeLit, smoothstep(0.55, 1.0, vT) * (0.45 + 0.4 * r2));
    a = 0.3 + 0.16 * r2;
    rim = 0.3 * smoothstep(0.5, 1.0, vT);
  } else if (vKind < 4.5) {
    col = mix(cDark, cStem, smoothstep(0.0, 0.9, vT));
    col = mix(col, cPlume * 0.75, smoothstep(0.6, 1.0, vT) * 0.5);
    rim = 0.25 * smoothstep(0.55, 1.0, vT);
  } else {
    // a flower's stem: (fix round 2) a little leaf-green catching the moon, so the stalk is seen
    col = mix(cStem, cOlive * 1.5, vT);
    rim = 0.15 * vT;
  }
#endif
  // (fix round 2) the right hill's moonlit sheen, as on the ground beneath (the blades on its upper slope paler)
#if !defined(FLOWER) && !defined(LUPIN)
  float hill = smoothstep(-0.6, 1.4, vBase.y) * smoothstep(-2.0, 8.0, vBase.x);
  float er = vEr, ck = smoothstep(0.42, 0.9, er);
  // (Part U) the shadow pockets: blades and clumps darker toward their roots there (plumes and flowers untouched)
  if (vKind < 2.5 || vKind > 10.5) col *= 1.0 - vPocket * (0.46 - 0.26 * vT) * (1.0 - 0.7 * ck);
  col = mix(col, cGroundLit * vec3(1.1, 1.12, 1.14), clamp(hill * (0.05 + 0.4 * vT * vT), 0.0, 0.32) * (1.0 - ck));
#else
  float er = vEr, ck = smoothstep(0.42, 0.9, er);
#endif
  float tsh = vTsh;
  col *= 1.0 - 0.5 * tsh;
#if !defined(FLOWER) && !defined(LUPIN)
  col += RIM * rim * vBack * (1.0 - 0.75 * tsh) * (1.0 - vCalm) * (1.0 - 0.9 * ck);
#endif
  // (Part Q) atmospheric perspective: the near foreground a little darker, the distance lifting into the haze
  // (Part R: but not on the crest itself, which stays a dark grass silhouette against the valley's mist)
  col *= mix(0.8, 1.0, smoothstep(1.5, 9.0, vDepth));
  col = mix(col, cFog * 0.95, smoothstep(10.0, 40.0, vDepth) * 0.16 * (1.0 - ck));
#ifdef FLOWER
  col = mix(col, cFog, 1.0 - exp(-vDepth * uFogK * 0.45));        // (the white specks far out stay white specks)
#else
  float vw = vVw;
  // (Part X: "the fog on these grass ... too abrupt") the haze colour itself eases toward the valley's mist with distance,
  // so the far grass never turns paler than the valley behind it (that drew a pale band below the crest), and the
  // blend into the valley runs over the whole far half of the meadow on a gentle curve
  float ramp = smoothstep(0.3, 1.0, er);
  col = mix(col, mix(cFog, cValley, ramp * vw), (1.0 - exp(-vDepth * uFogK)) * (1.0 - 0.45 * (1.0 - vw) * smoothstep(0.45, 0.9, er))
                  * (1.0 - 0.28 * smoothstep(5.0, 14.0, vDepth) * (1.0 - smoothstep(0.7, 0.98, er))));   // (Part Y)
  col = mix(col, cValley, ramp * ramp * 0.72 * vw);
  col *= 1.0 - 0.28 * (1.0 - vw) * smoothstep(0.8, 1.0, er);        // the trees' contact shade on the far grass
#endif
  fragColor = vec4(col, a);
}`;

const GROUND_VS = /* glsl */`
out float vDepth;
out vec3 vW;
out float vEdge;
in float aEdge;
void main() {
  vec4 vp = modelViewMatrix * vec4(position, 1.0);
  vDepth = -vp.z; vW = position; vEdge = aEdge;
  gl_Position = projectionMatrix * vp;
}`;
const GROUND_FS = /* glsl */`
precision highp float;
in float vDepth;
in vec3 vW;
in float vEdge;
uniform vec3 cGround, cGroundLit, cFog, cDark, cMid, cOlive;
uniform float uFogK, uTime, uMotion, uGroundOn;
uniform vec2 uWdir;
uniform sampler2D tGround;
uniform vec4 uTreeSh;
uniform vec3 cValley;
uniform vec4 uValleyA;
// (Part V) how much of the valley lies behind the meadow's edge on this bearing (1 in the middle, 0 at the sides,
// where the tree belts stand on the edge): only there does the crest take the valley's mist; under the trees the
// far grass keeps its own darker texture and a darker contact zone, so the trees stand on the ground
float valleyW(vec3 w) { float a = atan(w.x, max(0.01, -w.z)); return smoothstep(uValleyA.x, uValleyA.y, a) * (1.0 - smoothstep(uValleyA.z, uValleyA.w, a)); }
out vec4 fragColor;
float treeShade(vec2 xd) { vec2 q = (xd - uTreeSh.xy) / uTreeSh.zw; return clamp(exp(-dot(q, q)) + 0.35 * exp(-0.25 * dot(q, q)), 0.0, 1.0); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float windFront(float p) { float f = fract(p); return f < 0.18 ? smoothstep(0.0, 0.18, f) : exp(-(f - 0.18) * 4.2); }
void main() {
  vec2 xd = vec2(vW.x, -vW.z);
  // combed grass: streaks along the wind, a few metres long
  vec2 q = vec2(dot(xd, uWdir), -xd.x * uWdir.y + xd.y * uWdir.x);
  float comb = vnoise(q * vec2(0.35, 3.2)) * 0.6 + vnoise(q * vec2(1.1, 9.0) + 3.1) * 0.4;
  float patchy = vnoise(xd * 0.12 + 4.0);
  // the gust fronts as travelling sheens (blade backs turned up to the moon)
  float a = uTime * uMotion * ${SPEED.toFixed(3)} - dot(xd, uWdir);
  float gust = 0.65 * windFront(a / 38.0) + 0.45 * windFront(a / 23.0 + 0.37);
  float far = smoothstep(6.0, 30.0, vDepth);
  vec3 col = mix(cGround, cGroundLit, clamp(far * (0.35 + 0.5 * patchy) * (0.55 + 0.45 * comb) + gust * 0.22 * far, 0.0, 1.0));
  col *= 0.85 + 0.3 * comb;
  // (v11j) the ground between the tufts is grass, not soil: lifted to the grass's own shaded green-blue and
  // carrying a scanned turf's grain (Poly Haven sparse / leafy grass, luminance only: assets/notes/grass-ground.webp)
  // at two scales, combed a little along the wind
  vec2 gq = vec2(q.x * 0.8, q.y);
  vec3 gd = texture(tGround, gq * 0.62).rgb, gd2 = texture(tGround, xd * 0.11 + 0.37).rgb;
  float grain = ((gd.r - 0.5) * 0.9 + (gd.g - 0.5) * 0.35) * (1.0 - 0.6 * smoothstep(8.0, 30.0, vDepth)) + (gd2.b - 0.5) * 0.7;
  // (Part L) dark between the tufts: the ground is the deepest layer of the grass, in its shade
  vec3 turf = mix(cDark * 0.8, mix(cDark, cOlive, 0.4), patchy) * (1.0 + 0.6 * grain);
  turf *= 1.0 - 0.35 * smoothstep(0.5, 0.78, 0.6 * vnoise(xd * 1.7 + 3.7) + 0.4 * vnoise(xd * 3.6 - 1.3));   // (Part U) pockets
  col = mix(col, mix(turf, col, far * 0.55), uGroundOn);
  // fix round 2, the land's form (38): the hill rising on the right holds a moonlit sheen (short grass on its
  // upper slope, lighter the higher it climbs), the dip in front of the valley stays in shade, the near
  // meadow is darker
  float hill = smoothstep(-0.6, 1.4, vW.y) * smoothstep(-2.0, 8.0, vW.x);
  col = mix(col, cGroundLit * vec3(1.08, 1.1, 1.12), clamp(hill * (0.3 + 0.25 * comb + 0.2 * gust), 0.0, 0.48) * (1.0 - smoothstep(0.8, 0.98, vEdge)));
  col *= mix(0.7, 1.0, smoothstep(3.0, 14.0, vDepth));
  col = mix(col, cFog * 0.95, smoothstep(10.0, 40.0, vDepth) * 0.16 * (1.0 - smoothstep(0.42, 0.9, vEdge)));     // (Part Q) the distance lifts
  col *= 1.0 - 0.55 * treeShade(xd);
  // (Part R) toward the far edge the ground darkens into the grass's shade rather than paling into the haze: the
  // pale fall there drew a thin bright blue line along the crest; the grass on it makes the silhouette
  float vw = valleyW(vW);
  float ramp = smoothstep(0.3, 1.0, vEdge);                 // (Part X, as on the grass)
  col = mix(col, mix(cFog, cValley, ramp * vw), (1.0 - exp(-vDepth * uFogK)) * (1.0 - 0.45 * (1.0 - vw) * smoothstep(0.45, 0.9, vEdge)));
  // (Part T) toward the far edge the ground takes the valley's lower mist (beyond the crest, all of it) where the
  // valley lies behind; (Part V) under the side tree belts it darkens instead (the trees' contact zone)
  col = mix(col, cValley, (ramp * ramp * 0.8 + 0.15 * smoothstep(0.98, 1.03, vEdge)) * vw);
  col *= 1.0 - 0.3 * (1.0 - vw) * smoothstep(0.8, 1.0, vEdge);
  fragColor = vec4(col, 1.0);
}`;

const ROCK_VS = /* glsl */`
out vec3 vW;
out vec3 vN;
out float vDepth;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 vp = viewMatrix * wp;
  vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vDepth = -vp.z;
  gl_Position = projectionMatrix * vp;
}`;
const ROCK_FS = /* glsl */`
precision highp float;
in vec3 vW;
in vec3 vN;
in float vDepth;
uniform sampler2D tRock, tRockN;
uniform vec3 uMoonDir, cFog;
uniform float uFogK, uFoot;
uniform vec4 uTreeSh;
out vec4 fragColor;
float treeShade(vec2 xd) { vec2 q = (xd - uTreeSh.xy) / uTreeSh.zw; return clamp(exp(-dot(q, q)) + 0.35 * exp(-0.25 * dot(q, q)), 0.0, 1.0); }
float rh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float rn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 N = normalize(vN);
  vec3 bw = pow(abs(N), vec3(4.0)); bw /= dot(bw, vec3(1.0));
  float sc = 0.55;
  vec3 ax = texture(tRock, vW.zy * sc).rgb, ay = texture(tRock, vW.xz * sc).rgb, az = texture(tRock, vW.xy * sc).rgb;
  vec3 alb = ax * bw.x + ay * bw.y + az * bw.z;
  vec3 nx = texture(tRockN, vW.zy * sc).xyz * 2.0 - 1.0, ny = texture(tRockN, vW.xz * sc).xyz * 2.0 - 1.0, nz = texture(tRockN, vW.xy * sc).xyz * 2.0 - 1.0;
  vec3 n = normalize(N + (vec3(0.0, nx.y, nx.x) * bw.x + vec3(ny.x, 0.0, ny.y) * bw.y + vec3(nz.x, nz.y, 0.0) * bw.z) * 0.9);
  float l = dot(alb, vec3(0.3, 0.55, 0.15));
  vec3 base = mix(vec3(l) * vec3(0.8, 0.84, 0.95), alb, 0.45) * 1.2;
  float top = clamp(n.y, 0.0, 1.0);
  // moss on the upper faces (38's rocks: grey stone with a green-grey cap), lichen-pale where it is thin
  float mossK = smoothstep(0.35, 0.85, N.y) * (0.55 + 0.45 * smoothstep(0.3, 0.6, alb.g - alb.r * 0.6));
  base = mix(base, vec3(0.2, 0.26, 0.18) * (0.6 + 1.2 * l), mossK * 0.7);
  base *= 0.78;                                                          // stone at night
  // (Part P, a shadow system) the moon is BEHIND the stones and low on the right: the faces turned to the eye are in
  // their own shadow, only what faces the moon (upper right, away) is lit; the open sky lights the tops a little.
  // Contrast from shadow: the shaded side is dark, not lifted
  float moon = clamp(dot(n, uMoonDir), 0.0, 1.0);
  float wrap = clamp(dot(n, uMoonDir) * 0.5 + 0.5, 0.0, 1.0);
  // (the night sky still fills the shaded side a little, more on the faces turned right, toward the moon's side, so
  // the stone keeps its form in shadow)
  vec3 col = base * (vec3(0.07, 0.075, 0.11) + vec3(0.6, 0.65, 0.82) * moon * moon + vec3(0.3, 0.33, 0.46) * top * top * (0.55 + 0.45 * wrap) + vec3(0.07, 0.08, 0.11) * clamp(n.x, 0.0, 1.0));
  // the texture's relief as occlusion: cracks, pits and crevices deep, the worn faces paler
  col *= 0.5 + 0.65 * smoothstep(0.12, 0.58, l);
  // the lower faces and the foot in the grass's occlusion
  col *= mix(0.4, 1.0, smoothstep(-0.25, 0.3, N.y + (vW.y - uFoot) * 1.4));
  // the big tree's shade (falls over the left stone)
  col *= 1.0 - 0.45 * treeShade(vec2(vW.x, -vW.z));
  // (v11j) the foot grown over: a ragged band of moss and the grass's shade climbing the lower faces, so the stone
  // goes down into the turf with no hard line
  float fh = vW.y - uFoot + 0.09 * (rn(vW.xz * 7.0 + vW.y * 3.0) - 0.5) + 0.05 * (rn(vW.zx * 23.0) - 0.5);
  float footK = 1.0 - smoothstep(0.02, 0.2, fh);
  col = mix(col, vec3(0.085, 0.115, 0.115) * (0.75 + 0.6 * rn(vW.xz * 31.0)), footK * 0.85);
  // (Part M) the moon behind and above: its light grazes the stone's upper silhouette, a thin cool rim along the top
  vec3 V = normalize(cameraPosition - vW);
  float sil = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  float bk = smoothstep(0.1, 0.95, dot(-V, uMoonDir));
  col += vec3(0.6, 0.65, 0.8) * sil * smoothstep(0.05, 0.6, N.y) * (0.35 + 0.65 * bk) * 0.4 * (1.0 - footK) * (0.7 + 0.3 * l);
  col = mix(col, cFog, 1.0 - exp(-vDepth * uFogK));
  fragColor = vec4(col, 1.0);
}`;

const HEX = (THREE, h) => new THREE.Vector3(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// 38's meadow at night: deep green-blue grass, tips catching the moon, silver plumes, cool white flowers
export const MEADOW_COLORS = {
  cDark: '#0f1a20', cMid: '#31434f', cOlive: '#344641', cTip: '#667d94', cSheen: '#71849b', cStem: '#2f3d47',
  cPlume: '#9399b5', cPlumeLit: '#dedcea', cFog: '#36446c', cFlower: '#c4c8da', cLupin: '#403d72', cLupinLit: '#9a93cf',
  cGround: '#162229', cGroundLit: '#4c6276',
};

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

// the two boulders: [u, v, d (m), size (m), seed]; no grass grows inside them
// (fix round 2: the left one sits against the tree's foot, its root running over it; the right one is a broad
// flat stone with lupins behind it, as 38 has them)
const ROCKS = [[0.2, 0.835, 4.7, [0.72, 0.52, 0.62], 11], [0.84, 0.875, 5.0, [0.7, 0.46, 0.55], 23]];

export function createMeadow(THREE, { S2W, W2S, uniforms, grassAtlas, rock, rockN }) {
  const rockAt = ROCKS.map(([u, v, d, size]) => { const c = S2W(u, v, d); return { x: c[0], d: -c[2], rx: size[0] * 0.95, rd: size[2] * 0.95 }; });
  const inRock = (x, d) => rockAt.some((r) => ((x - r.x) / r.rx) ** 2 + ((d - r.d) / r.rd) ** 2 < 1);
  // (v11j) grass grows in to the boulders' flanks: only their core is kept clear (the blades and clumps at the
  // edge stand against the stone's lower faces, so there is no hard line where the rock meets the ground)
  const inRockCore = (x, d) => rockAt.some((r) => ((x - r.x) / (r.rx * 0.74)) ** 2 + ((d - r.d) / (r.rd * 0.74)) ** 2 < 1);
  const nearRock = (x, d) => rockAt.some((r) => ((x - r.x) / (r.rx * 1.5)) ** 2 + ((d - r.d) / (r.rd * 1.5)) ** 2 < 1);
  // the tree's foot (design frame): its root flare and the rock beside it, kept clear of tall grass
  const atFoot = (x, y, d) => { const s = W2S(x, y, -d); return d < 7.2 && s.u > 0.035 && s.u < 0.27 && s.v > 0.7 && s.v < 0.9; };
  // the grass between the eye and the right-hand stone: short, so the stone is seen (38 shows it whole)
  const beforeStone = (x, y, d) => { if (d > 5.2) return false; const s = W2S(x, y, -d); return Math.abs(s.u - 0.84) < 0.075 && s.v > 0.85; };
  const object = new THREE.Group();
  const disposables = [];
  const colors = {};
  for (const [k, v] of Object.entries(MEADOW_COLORS)) colors[k] = { value: HEX(THREE, v) };
  const fogK = { value: 0.042 };
  // (v11j) the meadow's own textures (Poly Haven CC0 scans prepared by tools/notes_meadow_build.py), loaded here
  const TEX = new URL('../../assets/notes/', import.meta.url).href;
  const loadTex = (name, repeat, onload) => {
    const t = new THREE.TextureLoader().load(TEX + name, () => { if (onload) onload(t); }, undefined, () => { /* optional layer */ });
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    disposables.push(t);
    return t;
  };
  // (Part L) the tree's shade: centred left of and behind the trunk's foot (design u 0.075, d 6.35 m), x / d radii (m)
  const footW = S2W(0.075, 0.75, 6.35);
  const treeSh = { value: new THREE.Vector4(footW[0] - 1.1, -footW[2] + 0.4, 2.8, 3.4) };
  // (Part T) the valley's lower mist just behind the crest (sampled from the rendered valley layer, display values)
  const cValley = { value: new THREE.Vector3(0.14, 0.176, 0.29) };
  // (Part V) the bearings (rad, right +) where the valley shows behind the edge: design u 0.36→0.46 in, 0.8→0.9 out
  const bearing = (u) => { const p = S2W(u, 0.7, 10); return Math.atan2(p[0], -p[2]); };
  const valleyA = { value: new THREE.Vector4(bearing(0.3), bearing(0.46), bearing(0.78), bearing(0.94)) };
  const groundOn = { value: 0 };
  const tGround = loadTex('grass-ground.webp', true, () => { groundOn.value = 1; });
  const cardMeshes = [];
  const tTufts = loadTex('grass-tufts.webp', false, () => { for (const m of cardMeshes) m.visible = true; });

  // ---- the edge, as a function of bearing: alpha (rad, right +) → { r (m), h (m) }
  const EDGE = [];
  for (let i = 0; i <= 90; i++) {
    const u = -0.4 + (1.8 * i) / 90;
    const p = S2W(u, interp(EDGE_V, u), interp(EDGE_D, u));
    EDGE.push([Math.atan2(p[0], -p[2]), Math.hypot(p[0], p[2]), p[1]]);
  }
  function edgeOf(a) {
    const T = EDGE;
    if (a <= T[0][0]) return { r: T[0][1], h: T[0][2] };
    for (let i = 1; i < T.length; i++) if (a <= T[i][0]) {
      const k = (a - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      return { r: lerp(T[i - 1][1], T[i][1], k), h: lerp(T[i - 1][2], T[i][2], k) };
    }
    const L = T[T.length - 1];
    return { r: L[1], h: L[2] };
  }
  /** ground height at x (m right), d (m ahead) */
  function heightAt(x, d) {
    const r = Math.hypot(x, d), a = Math.atan2(x, Math.max(0.01, d));
    const e = edgeOf(a);
    const s = r / e.r;
    const bumps = 0.12 * Math.sin(x * 0.41 + d * 0.23) + 0.08 * Math.sin(x * 0.97 - d * 0.51 + 1.2) + 0.04 * Math.sin(x * 2.3 + d * 1.7);
    // a little mound around the tree's foot on the left
    const mound = 0.35 * Math.exp(-((x + 4.6) ** 2 + (d - 6.3) ** 2) / 6);
    return e.h * Math.pow(Math.min(s, 1.08), 1.5) + bumps * Math.min(1, r / 4) + mound - 0.05;
  }

  // (Part L) the centre of the view (design u 0.25..0.75: the valley, the big cloud, the prompt) is kept open:
  // there a plant or a clump may not rise above a line just below the meadow's far edge (into the valley or the
  // sky); the tall kinds stand at the sides. → the greatest height (m) allowed at (x, y, d)
  // (grass: lim < 0, its soft tops may just touch the edge line, so the edge stays a fuzzy grass edge; at least
  // minH m, the far tufts stay tufts)
  const capH = (x, y, d, h, lim = 0.022, minH = 0.08) => {
    const s0 = W2S(x, y, -d);
    const w = sstep(0.17, 0.27, s0.u) * (1 - sstep(0.73, 0.83, s0.u));
    if (w <= 0 || s0.d <= 0) return h;
    const per = s0.v - W2S(x, y + 1, -d).v;
    const fit = Math.max(minH, (s0.v - (interp(EDGE_V, s0.u) + lim)) / Math.max(1e-4, per));
    return fit >= h ? h : h + (fit - h) * w;
  };

  // (the prompt stays clear: no flower head right over or under its words)
  const nearPrompt = (x, y, d, h) => { const s = W2S(x, y + h, -d); return Math.hypot((s.u - 0.585) / 0.035, (s.v - 0.83) / 0.025) < 1; };   // (T2: the words only)

  // ---- ground (a polar grid out to the edge)
  {
    const NR = 90, NA = 150, pos = [], edge = [], idx = [];
    for (let i = 0; i <= NR; i++) {
      const s = 0.02 + 1.04 * Math.pow(i / NR, 1.35);
      for (let j = 0; j <= NA; j++) {
        const a = -1.15 + (2.3 * j) / NA;
        const e = edgeOf(a);
        const r = s * e.r;
        const x = r * Math.sin(a), d = r * Math.cos(a);
        pos.push(x, heightAt(x, d) - (s > 1 ? (s - 1) * 6 : 0), -d);
        edge.push(s);
      }
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GROUND_VS, fragmentShader: GROUND_FS,
      uniforms: { uTreeSh: treeSh, cValley, uValleyA: valleyA, cGround: colors.cGround, cGroundLit: colors.cGroundLit, cFog: colors.cFog, cDark: colors.cDark, cMid: colors.cMid, cOlive: colors.cOlive, uFogK: fogK, uTime: uniforms.uTime, uMotion: uniforms.uMotion, uWdir: uniforms.uWdir, tGround: { value: tGround }, uGroundOn: groundOn },
      side: THREE.DoubleSide, toneMapped: false });
    disposables.push(g, m);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;              // after the grass: the blades in front reject it early
    object.add(mesh);
  }

  const edgeR = { value: Array.from({ length: 33 }, (_, i) => edgeOf(-1.15 + (2.3 * i) / 32).r) };   // (Part R)
  const U = { ...uniforms, uFogK: fogK, uTreeSh: treeSh, uEdgeR: edgeR, cValley, uValleyA: valleyA, uPromptW: { value: new THREE.Vector3(...S2W(0.585, 0.84, 3.5)) }, ...colors };
  const mat = (defines, transparent, extra) => {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GRASS_VS, fragmentShader: GRASS_FS, uniforms: { ...U, ...(extra || {}) }, defines: defines || {}, side: THREE.DoubleSide, transparent: !!transparent, depthWrite: !transparent, toneMapped: false });
    disposables.push(m);
    return m;
  };
  const grassMat = mat();
  const addSet = (geo, A, B, material, order = 0, C) => {
    const n = A.length / 4;
    if (!n) return null;
    geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
    geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
    if (C) geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C), 4));
    geo.instanceCount = n;
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material || grassMat);
    mesh.frustumCulled = false; mesh.renderOrder = order;
    // (fix round 2) the blended kinds (plume barbs, flowers) are drawn after the sky and the far land (renderOrder
    // 200+; notes-scene.js renders all in one call): drawn before, the sky quad overwrote them wherever they
    // stood against it
    if (mesh.material.transparent) mesh.renderOrder = 200 + order;
    object.add(mesh);
    return mesh;
  };
  const R = rng(3838);
  let blades = 0;
  const inView = (x, y, z, m = 0.08) => { const s = W2S(x, y, z); return s.d > 0.3 && s.u > -m && s.u < 1 + m && s.v > 0.45 && s.v < 1 + m * 2; };

  // ---- grass: three distance sets, clumped, bare patches
  const sets = [
    // (v11j: denser, and most blades now grow in tufts: tuft = chance of a tuft, tm = its extra blades)
    { segs: 4, n: 9000, r0: 1.4, r1: 6.0, h: [0.24, 0.6], w: [0.0085, 0.016], tuft: 0.6, tm: 6 },
    { segs: 3, n: 17000, r0: 6.0, r1: 15.0, h: [0.15, 0.36], w: [0.011, 0.02], tuft: 0.5, tm: 5 },
    { segs: 2, n: 9000, r0: 15.0, r1: 44.0, h: [0.1, 0.24], w: [0.016, 0.026], tuft: 0.25, tm: 3 },
  ];
  const stemA = [], stemB = [];
  for (const S of sets) {
    const A = [], B = [];
    let n = 0, guard = 0;
    while (n < S.n && guard++ < S.n * 10) {
      const a = (R() * 2 - 1) * 1.05;
      const r = Math.sqrt(R() * (S.r1 * S.r1 - S.r0 * S.r0) + S.r0 * S.r0);
      const e = edgeOf(a);
      if (r > e.r * 1.01) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a);
      const y = heightAt(x, d) - 0.03;
      if (!inView(x, y, -d) || inRockCore(x, d)) continue;
      const c = clumpAt(x, d);
      if (R() > 0.5 + 0.5 * sstep(0.2, 0.6, c)) continue;
      const clumpP = sstep(0.5, 0.72, vnoise(x * 0.7 + 21, d * 0.7 + 5)) * 0.5;
      const kind = R() < clumpP * 0.4 ? 2 : 0;
      let h = lerp(S.h[0], S.h[1], 0.45 * R() + 0.55 * c) * (kind === 2 ? 0.45 : 1);
      h *= lerp(0.75, 1, sstep(1.4, 3.0, r));
      // fix round 2: short toward the meadow's far edge (no long blade drawn across the valley), short around
      // the boulders and the tree's foot (its roots and the rock they wrap are seen, as in 38)
      h *= lerp(1, 0.4, sstep(0.72, 1.0, r / e.r));
      // (and a little shorter in the middle of the near meadow, below the valley: no tall blade drawn across it)
      if (nearRock(x, d)) h *= 0.8;
      // (v11h) the open patches where the low herbs grow: short, sparser grass (notes-plants.js herbPatch)
      if (r < 15) { const hp = sstep(HERB_T - 0.06, HERB_T + 0.12, herbPatch(x, d)); if (R() < hp * 0.08) continue; h *= 1 - 0.2 * hp; }
      if (atFoot(x, y, d)) { if (R() < 0.25) continue; h *= 0.6; }
      if (beforeStone(x, y, d)) h *= 0.7;
      // (Part T2) the open centre's cap shortens grass only a little: cut hard, the near grass behind the prompt left
      // bare dark ground (a near-black block)
      h = Math.max(capH(x, y, d, h, -0.006, 0.12), h * 0.7);
      // (v11j) a tuft: 3..tm+2 blades from one heart, arching out (splay in kind's fraction, < 0.5), finer
      const m = R() < S.tuft ? 3 + Math.floor(R() * S.tm) : 1;
      const spl = m > 1 ? lerp(0.12, 0.34, R()) : 0;
      for (let j = 0; j < m; j++) {
        const jx = j ? x + (R() - 0.5) * 0.05 : x, jd = j ? d + (R() - 0.5) * 0.05 : d;
        A.push(jx, y, -jd, h * (j ? lerp(0.65, 1.05, R()) : 1));
        B.push(lerp(S.w[0], S.w[1], R()) * (kind === 2 ? 1.5 : 1) * (m > 1 ? 0.85 : 1) * (S.r0 < 6 ? lerp(1, 0.6, sstep(3.2, 6.0, r)) : 1), R() * Math.PI * 2, R(), kind + spl * lerp(0.6, 1.15, R()));
      }
      n += m;
      const su0 = S.r0 < 6 ? W2S(x, y, -d).u : 0;
      if (S.r0 < 6 && R() < 0.02 && !atFoot(x, y, d) && (su0 < 0.3 || su0 > 0.76)) {   // long seed stems (near; Part V: sides only)
        stemA.push(x, y, -d, capH(x, y, d, h * lerp(1.3, 1.8, R())));
        stemB.push(lerp(0.0028, 0.004, R()), R() * Math.PI * 2, R(), 1);
      }
    }
    addSet(ribbon(THREE, S.segs), A, B);
    blades += A.length / 4;
  }
  addSet(ribbon(THREE, 6), stemA, stemB);
  blades += stemA.length / 4;

  // ---- (v11j) scanned grass clumps on cards (assets/notes/grass-tufts.webp): the field's soft, full body. Fewer,
  // bigger clumps far off; taller seed-headed clumps mixed in; a row along the far edge whose tops make a soft
  // skyline; a band in the middle distance below the valley (44's circle); rings round the boulders' feet.
  const card = [];
  const CR = rng(7171);
  const TILES = { clump: [0, 1, 2, 3, 4], wide: [14, 15, 0, 1, 3], broad: [5, 6, 7, 9, 10], seed: [11, 12, 13] };
  const pickT = (k) => { const t = TILES[k]; return t[Math.floor(CR() * t.length)]; };
  const mixPick = (mix) => { let u = CR(); for (const [p, k] of mix) { if ((u -= p) <= 0) return k; } return mix[0][1]; };
  // the prompt ("Read the notes", design u ≈ 0.585, v ≈ 0.83): the clumps behind it are calm (darker, no bright tips)
  const calmAt = () => 0;      // (Part T2: no darker 'calm' clumps behind the prompt; the prompt carries its own shadow)
  const addCardAt = (x, y, d, h, kindIn, tone, rockTuft) => {
    let kind = kindIn;
    const tall = kind === 'seed' ? lerp(1.45, 1.8, CR()) : kind === 'broad' ? 0.8 : 1;
    let hh = h * tall;
    const cap = capH(x, y, d, hh, -0.008, 0.18);
    if (cap < hh && kind === 'seed') kind = 'clump';                 // (no seed heads up in the open centre)
    hh = Math.max(Math.min(hh, cap), hh * 0.75);
    card.push([x, y - 0.035 - hh * 0.03, -d, hh, hh * 2.2 * lerp(0.9, 1.12, CR()), CR() * 6.28, CR(), 11, pickT(kind), CR() < 0.5 ? 1 : 0, tone == null ? CR() : tone, rockTuft ? -1 : calmAt(x, y + hh * 0.55, d)]);
  };
  const addCard = (x, d, h, kind, tone) => addCardAt(x, heightAt(x, d), d, h, kind, tone);
  const CARD_SETS = [
    // (Part Q: more of them in the foreground, low; no broad-bladed tiles near: they read too thick)
    { n: 1900, r0: 1.6, r1: 6, h: [0.14, 0.28], mix: [[0.94, 'clump'], [0.06, 'seed']] },   // (v11z: "less of the tube grass")
    // (Part V: the left middle field (120) is the look the owner likes: these clumps as they were, only without the
    // broad-bladed tiles; what read 'tube-y' above the prompt (119) were long single blades and stems, below)
    { n: 3400, r0: 6, r1: 16, h: [0.19, 0.34], mix: [[0.93, 'clump'], [0.07, 'seed']] },
    { n: 2400, r0: 16, r1: 46, h: [0.26, 0.46], mix: [[0.93, 'wide'], [0.07, 'seed']] },
  ];
  for (const S of CARD_SETS) {
    let n = 0, guard = 0;
    while (n < S.n && guard++ < S.n * 12) {
      const a = (CR() * 2 - 1) * 1.05;
      const r = Math.sqrt(CR() * (S.r1 * S.r1 - S.r0 * S.r0) + S.r0 * S.r0);
      const e = edgeOf(a);
      if (r > e.r * 1.0) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a);
      const y = heightAt(x, d);
      if (!inView(x, y, -d, 0.12) || inRockCore(x, d)) continue;
      if (r < 3.5 && CR() > 0.6 + 0.4 * sstep(1.6, 3.5, r)) continue;        // (fewer right under the eye)
      const c = clumpAt(x, d);
      let h = lerp(S.h[0], S.h[1], 0.4 * CR() + 0.6 * c);
      if (r < 15) { const hp = sstep(HERB_T - 0.06, HERB_T + 0.12, herbPatch(x, d)); if (CR() < hp * 0.1) continue; h *= 1 - 0.15 * hp; }
      if (atFoot(x, y, d)) { if (CR() < 0.3) continue; h *= 0.7; }
      if (beforeStone(x, y, d)) h *= 0.75;
      addCard(x, d, h, mixPick(S.mix));
      n++;
    }
  }
  {
    // (Part Q) the hill rising on the right: a soft, full turf of clumps over its whole slope, as on Contact's hill
    let hn = 0, hg = 0;
    while (hn < 1500 && hg++ < 30000) {
      const a = lerp(0.15, 1.05, CR()), r = lerp(7, 40, Math.sqrt(CR())), e = edgeOf(a);
      if (r > e.r * 0.98) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a), y = heightAt(x, d);
      const hill = sstep(-0.6, 1.4, y) * sstep(-2, 8, x);
      if (CR() > hill * 1.4 || !inView(x, y, -d, 0.12) || inRockCore(x, d)) continue;
      addCard(x, d, lerp(0.2, 0.34, CR()) * lerp(0.85, 1.15, clumpAt(x, d)), CR() < 0.06 ? 'seed' : 'wide', lerp(0.3, 0.9, CR()));
      hn++;
    }
    // (Part Y) under the side tree belts, the trees' feet stand in grass: taller, fuller clumps along the far edge
    let tn = 0, tg = 0;
    while (tn < 200 && tg++ < 9000) {
      const a = (CR() * 2 - 1) * 1.05, e = edgeOf(a);
      const r = e.r * lerp(0.88, 1.0, Math.sqrt(CR()));
      const x = r * Math.sin(a), d = r * Math.cos(a), y = heightAt(x, d);
      const su = W2S(x, y, -d).u;
      if (su > 0.36 && su < 0.8) continue;
      if (!inView(x, y, -d, 0.12)) continue;
      addCard(x, d, lerp(0.36, 0.58, CR()), CR() < 0.1 ? 'seed' : 'wide', lerp(0.1, 0.5, CR()));
      tn++;
    }
    // the far edge: full, soft tops against the valley haze (a little taller there than the slope before it)
    let n = 0, guard = 0;
    while (n < 1000 && guard++ < 20000) {
      const a = (CR() * 2 - 1) * 1.05, e = edgeOf(a);
      const r = e.r * lerp(0.84, 0.995, Math.sqrt(CR()));
      const x = r * Math.sin(a), d = r * Math.cos(a);
      if (!inView(x, heightAt(x, d), -d, 0.12)) continue;
      addCard(x, d, lerp(0.3, 0.52, CR()) * lerp(0.85, 1.15, clumpAt(x, d)), CR() < 0.12 ? 'seed' : 'wide', lerp(0.3, 0.8, CR()));
      n++;
    }
    // 44's circle: the middle distance below the valley: full grass whose tops make one soft band where the thin
    // stems stood alone against the mist (Part L: in the open centre it stays low, capH; the seed-headed, taller
    // grass is at its right end)
    for (let i = 0; i < 1100; i++) {
      const u = lerp(0.44, 0.9, CR()), d0 = lerp(4.4, 12.5, Math.pow(CR(), 0.75));
      const p = S2W(u, 0.85, d0);
      const x = p[0] + (CR() - 0.5) * 0.4, d = -p[2] + (CR() - 0.5) * 0.4;
      if (Math.hypot(x, d) > edgeOf(Math.atan2(x, d)).r * 0.95 || inRockCore(x, d) || beforeStone(x, heightAt(x, d), d)) continue;
      const k = CR() < 0.22 ? 'seed' : 'clump';   // (v11z: fewer tube stalks)
      // (taller toward the band's back, so their heads overlap into one soft skyline below the valley's hills)
      const back = sstep(4.4, 9, d0);
      addCard(x, d, (k === 'seed' ? lerp(0.4, 0.58, CR()) : lerp(0.34, 0.52, CR())) * lerp(0.8, 1.05, back) * lerp(0.85, 1.15, vnoise(x * 0.8 + 3, d * 0.8)), k);
      // (v11z: "slightly too cluttered" just above the prompt) about a third fewer in the band's left half (u < 0.66);
      // dropped after the draw so the rest of the field keeps its place
      if (u < 0.66 && ((Math.imul(i + 1, 2654435761) >>> 0) % 100) < 34) card.pop();
    }
    // the boulders' feet: clumps all round, some standing in against the stone's lower faces
    for (const r of rockAt) {
      for (let i = 0; i < 80; i++) {
        const th = CR() * Math.PI * 2, k = lerp(0.8, 1.3, Math.pow(CR(), 0.7));
        const x = r.x + Math.cos(th) * r.rx * k, d = r.d + Math.sin(th) * r.rd * k;
        let h = lerp(0.12, 0.28, CR());
        if (beforeStone(x, heightAt(x, d), d)) h *= 0.65;
        addCard(x, d, h, CR() < 0.3 ? 'wide' : 'clump');      // (v11z: no broad 'tuby' tiles; the fine wide clumps)
      }
    }
  }
  const addCards = () => {
    // near to far (the clumps in front reject what they hide early)
    const cam = S2W(0.5, 0.5, 0.01);
    card.sort((p, q) => Math.hypot(p[0] - cam[0], p[2] - cam[2]) - Math.hypot(q[0] - cam[0], q[2] - cam[2]));
    const A = [], B = [], Cc = [];
    for (const c of card) { A.push(c[0], c[1], c[2], c[3]); B.push(c[4], c[5], c[6], c[7]); Cc.push(c[8], c[9], c[10], c[11]); }
    const m = mat({ CARD: 1 }, false, { tAtlas: { value: tTufts } });
    m.alphaToCoverage = true;
    const mesh = addSet(ribbon(THREE, 3), A, B, m, 0, Cc);
    if (mesh) { mesh.visible = !!(tTufts.image && tTufts.image.width); cardMeshes.push(mesh); }
    return card.length;
  };

  // ---- silver grass plumes in groups: [u, d (m), count, spread (m), height range]
  const P = rng(9191);
  // (2026-12-03, owner: "slightly too many, maybe remove 2-3 of those dune grass stuffs to allow for slightly better
  // pacing in Notes": three more dropped, one near the lower left, two in the crowded right foreground)
  const groups = [
    // (fix round 2: thinned in front of the tree's foot and the rock; more of them right of the rock, tall,
    // their heads against the sky and the clouds as in 38)
    // (Part L: none in the open centre; the groups that stood at u 0.3..0.42 moved to the left side, by the trunk)
    // (v11z: "slightly too cluttered" under the trunk down to the lower left: the last index(es) listed after the height
    // range are built and then dropped, about a quarter of the left plumes, so the others keep their places)
    // (v11z, owner: "reduce the dune grass a little here, or make some of them smaller ... a better sense of balance, the
    // left side") two more dropped by the trunk, and the low ones near the corner and at the back a size smaller
    [0.115, 4.0, 4, 0.7, [1.05, 1.4], [2, 3]], [0.06, 3.4, 2, 0.4, [0.6, 0.85]], [0.2, 4.6, 4, 0.8, [1.0, 1.35], [1, 3]], [0.165, 6.0, 3, 0.9, [0.95, 1.25], [2]],
    [0.215, 7.0, 2, 0.6, [0.85, 1.1]], [0.03, 2.6, 2, 0.4, [0.5, 0.7]],
    // (Part T: "some of these dune grass on the circled red parts too, the right end could feel slightly empty") just
    // right of the trunk at mid distance; on the right hill; in the right foreground (loose groups; the centre open)
    [0.235, 8.6, 3, 1.1, [0.85, 1.1], [0, 2]], [0.26, 6.2, 2, 0.7, [0.9, 1.15], [1]],
    [0.78, 7.6, 3, 1.1, [1.05, 1.35]], [0.87, 8.8, 4, 1.4, [1.05, 1.4]], [0.95, 7.0, 3, 1.1, [1.1, 1.45]], [1.03, 9.5, 3, 1.2, [1.0, 1.3]],
    [0.88, 3.7, 3, 0.7, [1.1, 1.4]], [0.93, 4.6, 3, 0.8, [1.15, 1.5], [1]], [0.99, 5.4, 2, 0.6, [1.1, 1.4]],
    [0.93, 2.4, 3, 0.6, [0.85, 1.1], [2]], [1.0, 2.9, 2, 0.5, [0.95, 1.2]],          // (the lower right foreground)
    [0.2, 3.2, 2, 0.5, [0.75, 0.95], [0, 1]], [0.8, 3.0, 2, 0.5, [0.75, 0.95]],         // (Part U: a few in the near field's sides)
  ];
  const pStemA = [], pStemB = [], barbA = [], barbB = [], barbC = [];
  const plume = (x, d, hgt, near) => {
    const ia = [x, heightAt(x, d) - 0.03, -d, hgt];
    const ib = [lerp(0.0035, 0.005, P()), P() * Math.PI * 2, P(), 4];
    pStemA.push(...ia); pStemB.push(...ib);
    const nb = near ? 84 : 46;
    const far = sstep(3, 12, Math.hypot(x, d));
    for (let k = 0; k < nb; k++) {
      const up = Math.pow((k + 0.2 + 0.6 * P()) / nb, 0.85);
      barbA.push(...ia); barbB.push(...ib);
      barbC.push(lerp(0.52, 0.99, up), (P() < 0.5 ? 1 : -1) * lerp(0.06, 0.36, P()) * (1 - 0.4 * up), hgt * lerp(0.05, 0.1, P()) * (1 + 0.6 * far) * (1 - 0.45 * up), lerp(0.3, 0.8, P()));
    }
  };
  for (const [u0, d0, count, spread, hr, drop] of groups) for (let i = 0; i < count; i++) {
    const p = S2W(u0, 0.8, d0);
    const x = p[0] + (P() - 0.5) * spread, d = -p[2] + (P() - 0.5) * spread;
    const n0 = [pStemA.length, pStemB.length, barbA.length, barbB.length, barbC.length];
    plume(x, d, lerp(hr[0], hr[1], P()), d < 6);
    if (drop && drop.includes(i)) [pStemA, pStemB, barbA, barbB, barbC].forEach((arr, k) => { arr.length = n0[k]; });
  }
  addSet(ribbon(THREE, 8), pStemA, pStemB);
  {
    const geo = ribbon(THREE, 4);
    geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(barbC), 4));
    const m = mat({ BARB: 1 }, true);
    addSet(geo, barbA, barbB, m, 2);
  }

  // ---- small white flowers (twos and threes) and lupins: [u, d (m), n]
  {
    const A = [], B = [];
    // 38: two by the trunk's foot, two in the right foreground, a few further out (clear of the shell's Back control)
    // (fix round 2: a cluster of five by the trunk, nearer and taller, like 38's lit pair by the roots)
    const spots = [[0.04, 3.6, 1, 0.085], [0.064, 3.3, 1, 0.08], [0.028, 4.0, 1, 0.075], [0.085, 3.9, 1, 0.07], [0.052, 4.3, 1, 0.065], [0.255, 3.4, 1], [0.74, 3.2, 1], [0.785, 2.9, 1], [0.57, 5.6, 1], [0.8, 4.4, 2], [0.92, 7.5, 1], [0.35, 6.5, 1], [0.67, 9.5, 2],
      // (Part U) more of them through the near and middle field
      [0.3, 4.2, 2], [0.45, 3.0, 1], [0.66, 3.6, 2], [0.2, 5.5, 2], [0.9, 5.0, 1], [0.72, 6.5, 2], [0.52, 4.6, 1], [0.4, 8.0, 2], [0.86, 8.5, 2]];
    for (const [u0, d0, n, size] of spots) {
      for (let i = 0; i < n; i++) {
        const p = S2W(u0, 0.85, d0);
        const x = p[0] + (P() - 0.5) * 0.5, d = -p[2] + (P() - 0.5) * 0.5;
        if (nearPrompt(x, heightAt(x, d), d, 0.45)) continue;
        A.push(x, heightAt(x, d) - 0.03, -d, capH(x, heightAt(x, d), d, size ? lerp(0.62, 0.8, P()) : d0 < 4 ? lerp(0.5, 0.62, P()) : lerp(0.36, 0.48, P())));
        B.push(size ? size * lerp(0.92, 1.05, P()) : d0 < 4 ? lerp(0.07, 0.085, P()) : lerp(0.05, 0.06, P()), P() * Math.PI * 2, P(), 6);
        // (v11z: the lower-right white cluster a little thinner: one of each pair there dropped, after the draw)
        if (i === 1 && (u0 === 0.66 || u0 === 0.8) && d0 < 5) { A.length -= 4; B.length -= 4; }
        // (2026-12-02, owner: "those flowers, much less", the meadow left of the prompt) only the two nearest stay there
        else if (u0 > 0.17 && u0 < 0.57 && !(u0 === 0.255 && d0 === 3.4) && !(u0 === 0.45 && d0 === 3.0)) { A.length -= 4; B.length -= 4; }
      }
    }
    // a scatter of tiny ones far out in the meadow (specks of white in 38's middle distance)
    for (let i = 0; i < 150; i++) {
      const u0 = lerp(0.42, 0.85, P()), d0 = lerp(10, 26, P());
      const p = S2W(u0, 0.8, d0);
      const x = p[0], d = -p[2];
      const e = edgeOf(Math.atan2(x, d));
      if (Math.hypot(x, d) > e.r * 0.95 || vnoise(x * 0.3, d * 0.3) < 0.45) continue;
      A.push(x, heightAt(x, d) - 0.03, -d, capH(x, heightAt(x, d), d, lerp(0.4, 0.6, P())));
      B.push(Math.max(0.04, Math.hypot(x, d) * 0.0034), P() * Math.PI * 2, P(), 6);
      // (2026-12-02) the far specks left of the prompt: one in four kept (dropped after the draw)
      if (u0 < 0.57 && i % 4) { A.length -= 4; B.length -= 4; }
    }
    addSet(ribbon(THREE, 3), A, B.map((v, i) => (i % 4 === 0 ? 0.0022 : v)));
    addSet(quad(THREE), A.slice(), B.slice(), mat({ FLOWER: 1 }, true), 1);
  }
  {
    // lupins: a few spikes by the rock on the left and in the right foreground
    const A = [], B = [], fA = [], fB = [], fC = [];
    // (Part M: on the right, three loose groups of a few spikes with grass between, not a uniform stand; heights
    // and lean varied, a short young spike or two among them)
    const spots = [[0.17, 3.2, 3, 0.5], [0.215, 3.5, 2, 0.5], [0.875, 6.3, 3, 0.9], [0.945, 5.5, 2, 0.7], [1.0, 4.7, 2, 0.8], [0.91, 7.4, 1, 0.4], [0.24, 6.4, 2, 0.6], [0.78, 7.2, 2, 0.7], [0.12, 5.6, 2, 0.5]];
    for (const [u0, d0, n, spread] of spots) for (let i = 0; i < n; i++) {
      const p = S2W(u0, 0.85, d0);
      const x = p[0] + (P() - 0.5) * spread, d = -p[2] + (P() - 0.5) * spread * 0.9;
      const h = P() < 0.25 ? lerp(0.28, 0.42, P()) : lerp(0.48, 0.9, Math.pow(P(), 1.3));
      const ia = [x, heightAt(x, d) - 0.03, -d, h], ib = [0.006, P() * 6.28, P(), 9];
      A.push(...ia); B.push(...ib);
      const nf = 64 + Math.floor(P() * 30);
      for (let k = 0; k < nf; k++) {
        const t = lerp(0.42 + 0.08 * P(), 1.0, Math.min(1, (k + P() * 0.8) / nf));
        fA.push(...ia); fB.push(...ib);
        fC.push(t, k * 2.39996 + P() * 0.4, lerp(0.019, 0.025, P()) * (1.1 - 0.4 * t), 0);
      }
    }
    addSet(ribbon(THREE, 5), A, B);
    const geo = quad(THREE);
    geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(fC), 4));
    addSet(geo, fA, fB, mat({ LUPIN: 1 }, false), 1);
  }

  // ---- two soft mossy boulders
  {
    const make = (u, v, d, size, seed) => {
      const c0 = S2W(u, v, d);
      const rm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ROCK_VS, fragmentShader: ROCK_FS,
        uniforms: { tRock: { value: rock }, tRockN: { value: rockN }, uMoonDir: uniforms.uMoonDir, cFog: colors.cFog, uFogK: fogK, uFoot: { value: heightAt(c0[0], -c0[2]) }, uTreeSh: treeSh }, toneMapped: false });
      disposables.push(rm);
      const g = new THREE.IcosahedronGeometry(1, 5);
      const p = g.attributes.position;
      const r = rng(seed);
      const o = [r() * 10, r() * 10, r() * 10];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        // (fix round 2: more relief: worn lumps, a ledge or two, small facets; not a smooth ellipse)
        const n = 0.36 * (vnoise(x * 1.1 + o[0], y * 1.2 + z * 0.8 + o[1]) - 0.5) + 0.16 * (vnoise(x * 2.7 + o[2], z * 2.7 + y) - 0.5) + 0.08 * Math.abs(vnoise(x * 5.3 + o[1], z * 5.1 - y * 2.0) - 0.5) + 0.03 * (vnoise(x * 13 + o[2], y * 13 + z * 9) - 0.5);
        const flat = y < -0.2 ? 0.55 : y > 0.35 ? 0.82 : 1;     // a flattened underside, a broad worn top
        const k = 1 + n;
        p.setXYZ(i, x * k * size[0], y * k * size[1] * flat, z * k * size[2]);
      }
      g.computeVertexNormals();
      disposables.push(g);
      const m = new THREE.Mesh(g, rm);
      const c = S2W(u, v, d);
      m.position.set(c[0], heightAt(c[0], -c[2]) + size[1] * 0.02, c[2]);        // sunk into the ground
      m.rotation.y = r() * 6.28;
      m.frustumCulled = false;
      object.add(m);
      // (v11j) grass and moss tufts lodged on the stone's lower shoulders and ledges (the faces turned up and
      // toward the eye), a few small clumps each
      m.updateMatrixWorld(true);
      const nrm = g.attributes.normal, wp = new THREE.Vector3(), wn = new THREE.Vector3(), eye = new THREE.Vector3(...S2W(0.5, 0.5, 0.01));
      const foot = rm.uniforms.uFoot.value, got = [];
      for (let k = 0; k < 2500 && got.length < 26; k++) {
        const i = Math.floor(r() * p.count);
        wp.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        wn.fromBufferAttribute(nrm, i).transformDirection(m.matrixWorld);
        const hgt = wp.y - foot;
        if (wn.y < 0.25 || wn.y > 0.8 || hgt < 0.05 || hgt > size[1] * 0.75) continue;
        if (wn.dot(eye.clone().sub(wp).normalize()) < 0.05) continue;
        if (got.some((q) => q.distanceTo(wp) < 0.11)) continue;
        got.push(wp.clone());
        addCardAt(wp.x, wp.y + 0.03, -wp.z, lerp(0.08, 0.16, r()) * (1.1 - hgt / size[1] * 0.5), 'clump', lerp(0.5, 1.0, r()), true);
      }
    };
    for (const r of ROCKS) make(...r);
  }
  const cards = addCards();

  // ---- v11h: the meadow's plants (real geometry on stems; js/worlds/notes-plants.js)
  const plants = createPlants(THREE, {
    heightAt, W2S, S2W, uniforms, colors, fogK,
    edgeR: (a) => edgeOf(a).r,
    avoid: (x, y, d) => inRock(x, d) || nearRock(x, d) || atFoot(x, y, d) || beforeStone(x, y, d),
    avoidHard: (x, y, d) => inRock(x, d) || atFoot(x, y, d) || beforeStone(x, y, d),
    // (v11j) the boulders, for the plants round their feet (ferns, small flowers, a few tall stems)
    rocks: rockAt, inRock: inRockCore, beforeStone, capH, treeSh,
    // (the prompt stays clear: no flower head right over or under its words)
    nearPrompt,
  });
  object.add(plants.object);
  disposables.push(plants);
  // (v11j, Part N) a few fireflies over the meadow (js/worlds/notes-fireflies.js)
  const fireflies = createFireflies(THREE, { heightAt, S2W, uniforms, fog: { color: colors.cFog, k: fogK } });
  object.add(fireflies.object);
  disposables.push(fireflies);

  return {
    object, blades, cards, heightAt, plants: plants.parts,
    update(t) { fireflies.update(t); },      // (the rest runs on the shared uniforms)
    dispose() { for (const d of disposables) d.dispose(); },
  };
}
