// ─────────────────────────────────────────────────────────────────────────────
//  Contact world — the hill (js/worlds/contact-hill.js), v11 (docs/BRIEF_V11.md decision 3; owner
//  reference 34). Sitting low in the grass on a windswept hill above the world, tilted up into the
//  clouds: the hillside rises high on the left (above the eye: we sit on its flank) and falls away to
//  the right, filling the lower third; tall feathery dune plumes stand against the cloud, nearest at the
//  lower left; fine dark grass covers the slope; a few small white flowers.
//
//  Ground: H(r, α) = s(α)·r − q(α)·r² (+ small undulations), r and α the distance and bearing from the
//  viewer; its silhouette is the tangent point at r = √(eye / q), seen at exactly atan(crest(α)). The
//  crest is authored in 34's own screen coordinates (CREST_V: the painted hill line at 16:9, lowered by
//  the grass that stands on it) and turned into elevations through the fixed camera, so the hill sits
//  where 34 draws it.
//
//  Plants (GPU-instanced ribbons, ~35 k, one shader; kinds = species, each with its own stiffness):
//    0 fine blades     the slope's dark grass (three distance sets: 5 / 3 / 2 segments)
//    1 reeds           long thin bending stems with a small loose panicle (sparse)
//    2 clumps          short, dense, stiffer tufts, in patches
//    4 plume stems     dune / pampas grass: tall stems carrying soft translucent feathery heads (the
//                      heads: many fine barbs, #define BARB), in groups, nearest at the lower left
//    5 dried blades    straw-coloured, in patches
//    6 flower stems    + their heads (#define FLOWER): sparse small white five-petalled flowers
//    7 near stems      a few very close, out-of-focus stems and plumes at the frame's lower edges (wide,
//                      soft-edged, translucent: depth of field where it helps the picture)
//   10 broad leaves    (Part F) fans of 6–10 wide arching leaves; stiff-ish, they fan along their own direction and
//                      shiver in the gusts. (v11h, Part H) cut way back to a few small fans: no masses
//   11 seed stalks     (Part F) thin stems with dense ochre heads, standing above the grass in families,
//                      some against the cloud on the crest
//   12 turf            (fix round 1) short, lighter, sheened blades: the open patches and the path of shorter
//                      grass winding up the slope read as lighter clearings among the dark tall grass
//    + plants          (v11h, contact-plants.js) real-geometry umbels, flower spikes, small leafy herbs (scanned
//                      leaves), ferns, wild oats, thrift and small grass / dry / sedge clumps, as accents: every stem,
//                      leaf and floret bends on its own in the shared wind (the v11c/v11d painted cards and the dark
//                      shrub masses are gone: they bent like a stretched picture and walled the slope off)
//  Colour: the slope is dressed in patches (a desaturated green, violet-grey pockets, tips that catch the
//  light more in some patches than others), dry ochre drifts, open clearings and a path of short lighter turf
//  winding up the slope; flowers (sized in the world, so near ones are larger than far ones, dimmed by the
//  dusk) white, pale lilac and pale yellow, in drifts in the clearings. The hill's FORM is unchanged (Part F).
//  Placement: a clumping field (value noise) gives dense patches, short patches and bare negative space;
//  plumes and flowers grow in small groups, not a uniform scatter.
//  Wind: the shared field (js/lib/wind-field.js via contact-field.js; the hill's sound reads the same):
//  a coherent breeze from the left that slowly turns, gust fronts travelling across the hill (fast rise,
//  slow recovery), per-species stiffness (windBend), a spring-like overshoot / rebound from the gust's
//  rate of change, a permanent windswept lean, flutter that is livelier near the eye than far away.
//  A gust front shows as a wave of paler blade-backs running across the slope.
//  BIG BLOWS (v11d, Part G; v11h, Part H "only slightly stronger … way less often"): about every 2–4 minutes
//  (irregular; the first ~1¾ min into the first visit) a stronger gust front sweeps across the hill from the left
//  (BLOW_*): it reaches each plant a little after its neighbour upwind and leans everything a little further than
//  a normal gust (BLOW_BEND, a modest extra bend, no flattening), then settles over a few seconds.
//  hillBlow(x, d, t) is its normalised strength at a point (0..1), the same formula as the shaders' blowAt();
//  js/audio/audio-contact.js swells the wind and grass with it (that interface is unchanged).
//  Blue hour: the whole hill darker (uDim 0.77 since v11h, the fog's colour a little deeper), warm tips subtle.
//
//    createHill(THREE, camera) → { scene, update(t, pxScale), heightAt(x, d), crestOf(α), dispose() }
//    hillBlow(x, d, t) → 0..1      the big blow at a point (viewer metres, world clock)
// ─────────────────────────────────────────────────────────────────────────────
import { VIEW } from './contact-layout.js';
import { HILL_GUST_GLSL } from './contact-field.js';
import { windDir, windSwell, SPEED, BASE } from '../lib/wind-field.js';
import { createPlants, CREST_GLSL, AERIAL_GLSL, LIVELY_GLSL, PUSH_GLSL, PUSH_N } from './contact-plants.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const lerp = (a, b, t) => a + (b - a) * t;

// 34's hill line at 16:9 (u → v, design frame), lowered a little where its grass stands tallest, and the
// crest's distance (m): near on the left (the flank we sit on), far on the right (the hill falling away)
const CREST_V = [[-0.4, 0.6], [0.0, 0.655], [0.12, 0.674], [0.25, 0.703], [0.38, 0.728], [0.5, 0.752], [0.62, 0.775], [0.75, 0.797], [0.88, 0.815], [1.0, 0.83], [1.4, 0.875]];
const CREST_D = [[-0.4, 4.2], [0.0, 5.0], [0.3, 7.5], [0.6, 11], [1.0, 15], [1.4, 18]];

function interp(tab, u) {
  if (u <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (u <= tab[i][0]) { const [u0, v0] = tab[i - 1], [u1, v1] = tab[i]; return lerp(v0, v1, (u - u0) / (u1 - u0)); }
  return tab[tab.length - 1][1];
}

// screen (u, v) at 16:9 → world bearing / elevation through the fixed camera
const TAN_V = Math.tan((VIEW.fov / 2) * DEG), TAN_H = TAN_V * (16 / 9);
const CP = Math.cos(VIEW.pitch * DEG), SP = Math.sin(VIEW.pitch * DEG);
function rayOf(u, v) {
  const xc = (2 * u - 1) * TAN_H, yc = (1 - 2 * v) * TAN_V, zc = 1;
  const y = yc * CP + zc * SP, f = zc * CP - yc * SP;
  return { alpha: Math.atan2(xc, f), elev: Math.atan2(y, Math.hypot(xc, f)) };
}
const CREST_TAB = [];
for (let i = 0; i <= 72; i++) {
  const u = -0.4 + (1.8 * i) / 72;
  const r = rayOf(u, interp(CREST_V, u));
  CREST_TAB.push([r.alpha, r.elev / DEG, interp(CREST_D, u)]);
}

/** Crest elevation (degrees) and distance (m) by bearing α (radians, right +). */
export function crestOf(alpha) {
  const T = CREST_TAB;
  if (alpha <= T[0][0]) return { ang: T[0][1], dist: T[0][2] };
  for (let i = 1; i < T.length; i++) if (alpha <= T[i][0]) {
    const k = (alpha - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
    return { ang: lerp(T[i - 1][1], T[i][1], k), dist: lerp(T[i - 1][2], T[i][2], k) };
  }
  const L = T[T.length - 1];
  return { ang: L[1], dist: L[2] };
}
function slopeOf(alpha) {
  const { ang, dist } = crestOf(alpha);
  const q = VIEW.eye / (dist * dist);
  return { s: Math.tan(ang * DEG) + (2 * VIEW.eye) / dist, q, dist };
}
/** Ground height at x (m, right +), d (m, ahead). */
export function heightAt(x, d) {
  const r = Math.hypot(x, d), a = Math.atan2(x, Math.max(0.01, d));
  const { s, q } = slopeOf(a);
  const bumps = 0.04 * Math.sin(x * 0.61 + d * 0.23) + 0.03 * Math.sin(x * 1.37 - d * 0.71 + 1.2);
  return s * r - q * r * r + bumps * Math.min(1, r / 5);
}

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
// ---- (v11d) big blows: a fixed, irregular schedule on the world's clock (contact.js opens the first visit at
// START_T = 64 s, so the first blow arrives ~9 s in). Each: [start (s), amplitude]; the list repeats.
// (v11h, Part H "only slightly stronger … occur way less often") about every 2–4 minutes, irregular; the first ~1¾
// minutes into the first visit. How far a blow bends the plants is BLOW_BEND (rad at the tip of a limp stem, on top
// of the gust's own bend: a modest extra lean, not a flattening) and how much it adds to the gust's sheen and
// flutter BLOW_GUST; hillBlow() stays the blow's normalised strength 0..1 (what the sound swells with).
const BLOW_FIRST = 170, BLOW_SPEED = 7.5, BLOW_FROM = 16, BLOW_LIFE = 14;
export const BLOW_BEND = 0.3, BLOW_GUST = 0.3;
const BLOWS = [];
{
  const r = rng(6061);
  let t = BLOW_FIRST;
  for (let i = 0; i < 240; i++) { BLOWS.push([t, 0.85 + 0.15 * r()]); t += 120 + 120 * Math.pow(r(), 1.1); }
  BLOWS.period = t - BLOW_FIRST;
}
// (2026-12-02, owner: "start off every transition with a strong wind blow, only after the transition is done") a blow
// on demand (gust(t), as Contact's way in finishes): about two and a half times a scheduled one, its front already
// close upwind, so it reaches the near grass within a second; while it runs it takes the schedule's place
export const ARRIVAL_BLOW = { amp: 2.5, lead: 1.4 };
let forcedBlow = null;                        // [start, amplitude] of the blow on demand
/** the blow whose front is crossing (or last crossed) the hill at world time t: [start, amplitude] */
function blowNow(t) {
  if (forcedBlow && t >= forcedBlow[0] && t - forcedBlow[0] < BLOW_LIFE + 4) return forcedBlow;
  const P = BLOWS.period, k = Math.floor((t - BLOW_FIRST) / P), tc = t - k * P;
  let lo = 0, hi = BLOWS.length - 1;
  if (tc < BLOWS[0][0]) return [BLOWS[hi][0] + (k - 1) * P, BLOWS[hi][1]];
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (BLOWS[m][0] <= tc) lo = m; else hi = m - 1; }
  return [BLOWS[lo][0] + k * P, BLOWS[lo][1]];
}
const blowShape = (tau, c, amp) => {
  if (tau <= 0 || tau > BLOW_LIFE) return 0;
  const e = sstep(0, 1.1, tau) * (tau < 2.2 ? 1 : Math.exp(-(tau - 2.2) / 1.9));
  return amp * e * (0.82 + 0.18 * Math.sin(tau * 5.3 + c * 0.35));
};
/** (v11d) the big blow's strength at a point (x m right, d m ahead) at world time t, 0..1 (GLSL twin: blowAt) */
export function hillBlow(x, d, t) {
  const w = windDir(t), [t0, amp] = blowNow(t);
  const s = x * w.x + d * w.d, c = -x * w.d + d * w.x;
  return blowShape((t - t0) - (s + BLOW_FROM + 1.2 * Math.sin(c * 0.12 + 0.7)) / BLOW_SPEED, c, amp);
}
/** GLSL: uBlow = (start, amplitude) of the current blow, written per frame by update() */
export const BLOW_GLSL = /* glsl */`
uniform vec4 uBlow;
float blowAt(vec2 xd, float t) {
  vec2 w = uWdir;
  float s = dot(xd, w), c = -xd.x * w.y + xd.y * w.x;
  float tau = (t - uBlow.x) - (s + ${BLOW_FROM.toFixed(1)} + 1.2 * sin(c * 0.12 + 0.7)) / ${BLOW_SPEED.toFixed(2)};
  if (tau <= 0.0 || tau > ${BLOW_LIFE.toFixed(1)}) return 0.0;
  float e = smoothstep(0.0, 1.1, tau) * (tau < 2.2 ? 1.0 : exp(-(tau - 2.2) / 1.9));
  return uBlow.y * e * (0.82 + 0.18 * sin(tau * 5.3 + c * 0.35));
}`;

/** distance (m) from a winding path of shorter grass up the slope, from the lower middle toward the right */
function pathX(d) { return 0.35 + 0.42 * d + 0.55 * Math.sin(d * 0.45 + 0.6); }
function pathDist(x, d) { return Math.abs(x - pathX(d)) / (0.5 + 0.06 * d); }
/** open clearings of short turf on the slope (0 none … 1 open): a few soft-edged patches where the tall grass
 *  gives way, so the broad leaves, flowers and low bushes planted there show from the low eye */
const CLEARINGS = [[0.02, 1.75, 0.55], [0.36, 2.35, 0.6], [-0.55, 2.6, 0.75], [0.1, 3.6, 0.9], [0.45, 5.2, 1.2], [-0.28, 6.4, 1.3], [0.62, 2.3, 0.6], [0.2, 8.8, 1.6], [-0.05, 11.5, 1.8]];
function openAt(x, d) {
  let o = 0;
  for (const [a, r, rad] of CLEARINGS) {
    const cx = r * Math.sin(a), cd = r * Math.cos(a);
    const e = Math.hypot((x - cx) / (rad * 1.4), (d - cd) / rad) + 0.35 * (vnoise(x * 1.7 + a * 9, d * 1.7) - 0.5);
    o = Math.max(o, 1 - sstep(0.55, 1.0, e));
  }
  return o;
}
/** (v11d, Part G) a plant's size class: many small, some medium, a few big (spread 0 … 1 narrows / widens it) */
function sizeClass(R, spread = 1) {
  const u = R(), v = R();
  const k = u < 0.42 ? lerp(0.55, 0.8, v) : u < 0.88 ? lerp(0.85, 1.15, v) : lerp(1.25, 1.7, v);
  return 1 + (k - 1) * spread;
}
/** (v11d, owner screenshot 39) the upper-left / middle slope where the tall plumes stood thick against the sky */
export function inThinZone(a, r) { return a < 0.12 && a > -1.0 && r > 1.5; }
/** (v11k, Part K "grass here in contact is too long", owner screenshot 46) the meadow is lower overall (GRASS_K on
 *  the slope's grass, PLUME_K on the plumes, TALL_K on reeds and seed stalks), and lowest of all in the lower-left
 *  foreground, where the tall sweep filled the corner: lowLeft(a, r) 0 … 1 there, scaling heights toward LL_K */
export const GRASS_K = 0.74, PLUME_K = 0.84, TALL_K = 0.78, LL_K = 0.6;
export function lowLeft(a, r) { return (1 - sstep(-0.42, -0.05, a)) * (1 - sstep(2.8, 6.5, r)); }
/** (v11k, Part K, owner screenshot 47) the open right of the frame (bearing a, rad; 0 … 1): nothing tall stands into
 *  the clouds there (the tall flowers are planted on the left; plumes, reeds and seed stalks stay low) */
export function rightOpen(a) { return sstep(-0.17, -0.06, a); }
/** (v11q, Part Q, owner screenshot 66: "don't want that right bottom side cluttered") the bottom right of the frame:
 *  grass there, with a few low flowers (contact-plants.js dropAt uses the same bounds) */
export function bottomRight(a, r) { return a > 0.15 && r < 4.6; }
/** the clumping field: 0 bare … 1 dense (patches a few metres across, finer tufts inside) */
function clumpAt(x, d) { return clamp(0.62 * vnoise(x * 0.32 + 3.1, d * 0.32 + 7.7) + 0.38 * vnoise(x * 1.1 + 11.3, d * 1.1 + 2.9), 0, 1); }

const GRASS_VS = /* glsl */`
in vec4 iA;      // world x, y, z, height
in vec4 iB;      // width, yaw, rnd, kind
#if defined(BARB) || defined(CARD)
in vec4 iC;      // a plume's barb: where on its stem (t), angle off the stem (rad, sign = side), length (m), droop;
                 // (v11p) an undergrowth card: atlas tile, flip, tone, -
#endif
uniform float uTime, uPxScale, uSwell;
uniform vec2 uWdir;
out float vT;
out float vGust;
out float vRnd;
out float vDepth;
out float vKind;
out float vSide;
out float vPatch;   // the slope's colour patches (low-frequency, 0..1)
out float vPatch2;
out float vWarm;    // (v11c) near the crest, where the cloud's light reaches over the hill
#if defined(FLOWER) || defined(CARD)
out vec2 vQ;
#endif
#ifdef CARD
flat out vec4 vTile;
#endif
${HILL_GUST_GLSL}
${CREST_GLSL}
${BLOW_GLSL}
${LIVELY_GLSL}
${PUSH_GLSL}
float stiffOf(float k) {
  return k < 0.5 ? 0.25 : k < 1.5 ? 0.45 : k < 2.5 ? 0.58 : k < 4.5 ? 0.38 : k < 5.5 ? 0.33 : k < 6.5 ? 0.3 : k < 9.5 ? 0.34 : k < 10.5 ? 0.62 : k < 11.5 ? 0.4 : 0.5;
}
float patchAt(vec2 xd, float o) {
  return 0.5 + 0.5 * (0.6 * sin(xd.x * 0.37 + xd.y * 0.21 + o) * sin(xd.y * 0.29 - xd.x * 0.13 + 1.7 * o) + 0.4 * sin(xd.x * 0.93 - xd.y * 0.61 + 2.3 * o));
}
vec3 stemAt(float t, float h, float bend, vec3 wdir, vec3 base) {
  float phi = bend * t * 1.15;
  return base + wdir * (h * t * sin(phi) * 0.9) + vec3(0.0, h * t * cos(phi * 0.85), 0.0);
}
// the plant's bend now (amount ~ radians at the tip) and the direction it bends toward
// the shared field's strength at two moments (now − lag, a little earlier) at one point. The direction and
// the swell turn over minutes, so they are taken once per frame (uWdir, uSwell = wind-field.js windDir(t),
// windSwell(t) from the CPU); the gust fronts are the shared formula, evaluated here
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
  return ${BASE.toFixed(3)} + ${(1 - BASE).toFixed(3)} * g * (0.4 + 0.6 * uSwell)   /* (v11t, Part T "not really moving": the lulls keep 40 % of the gusts) */;
}
void bendOf(vec3 base, float rnd, float kind, out float amt, out vec3 dir, out float g) {
  vec2 xd = vec2(base.x, -base.z);
  float k = stiffOf(kind);
  float lag = 0.12 + 0.45 * rnd * (0.5 + k);
  vec2 ss = strength2(xd, uTime - lag, uTime - lag - 0.6 - 0.7 * k);
  float s1 = ss.x, s0 = ss.y;
  // (v11d) the big blow: its own front, a little later on the stiffer plants
  float b1 = blowAt(xd, uTime - lag), b0 = blowAt(xd, uTime - lag - 0.5 - 0.5 * k);
  g = clamp(s1 + ${BLOW_GUST.toFixed(2)} * b1, 0.0, 1.0);
  float nearK = 1.0 - smoothstep(2.5, 11.0, length(xd));
  float limp = 1.0 - k;
  // (v11q, Part Q "slightly bigger sways in general, and more with the wind": flutter, gust bend and overshoot up)
  float fl = (sin(uTime * (3.1 + rnd * 3.2) + rnd * 40.0 + base.x * 0.7) * (0.03 + 0.125 * s1 + 0.03 * b1) * (0.45 + 0.55 * nearK) * limp
           + sin(uTime * (6.9 + rnd * 2.4) + rnd * 13.0) * (0.022 * s1 + 0.02 * b1) * nearK * limp) * lively(s1);   // (v11p: rests in the lulls)
  float lean = (0.3 + 0.28 * rnd) * (1.0 - 0.55 * k);            // windswept: a permanent lean with the breeze
  // (v11c) plumes: each its own lean, from nearly upright to well over, so the plumes do not all bow alike
  if (kind > 3.5 && kind < 4.5) lean = (0.02 + 0.62 * fract(rnd * 5.31)) * (1.0 - 0.55 * k) + 0.04 + 0.1 * rnd;
  // (v11p, Part P "put some plants that face towards the left a bit as well") about 3 in 10 plumes, reeds, dry blades,
  // flower and seed stems (and 2 in 10 fine blades) lean the other way at rest: to the left, or near upright in a gust
  bool stemmy = (kind > 0.5 && kind < 1.5) || (kind > 3.5 && kind < 6.5) || (kind > 10.5 && kind < 11.5);
  // (v11q, Part Q "keep plants right-facing where the left-leaning ones look awkward"): no plumes or near stems any
  // more, fewer of the rest, and only a little past upright
  stemmy = stemmy && !(kind > 3.5 && kind < 4.5);
  if (kind < 6.5 && kind != 2.0 && fract(rnd * 3.71) < (stemmy ? 0.2 : kind < 0.5 ? 0.12 : 0.0)) lean = -(0.03 + 0.14 * fract(rnd * 9.13)) * (1.0 - 0.45 * k);
  // bend with the gust, plus a spring's overshoot as a gust arrives and a slight rebound as it leaves
  // (v11t, Part T "the contact grass and plants are not really moving") a continuous gentle sway at all times, a slow wave
  // travelling across the hill with the breeze, on top of the gusts (a windy hilltop, even in a lull)
  float wave = sin(uTime * (0.85 + 0.35 * rnd) - dot(xd, uWdir) * 0.42 + rnd * 2.0) * (0.08 + 0.06 * s1) * limp;
  amt = lean + 1.32 * windBend(s1, k) + 0.62 * (s1 - s0) * limp + fl + wave;
  amt += ${BLOW_BEND.toFixed(2)} * b1 * (1.0 - 0.8 * k) + 0.2 * (b1 - b0) * limp;   // (v11h) the big blow: a little further over, a small rebound
  float cap = 1.35 + 0.06 * b1;
  amt = cap * tanh(amt / cap);                                   // never past lying flat
  vec2 w = uWdir;
  float yaw = atan(w.y, w.x) + (fract(rnd * 7.31) - 0.5) * (kind > 3.5 && kind < 4.5 ? 1.25 : 0.55);
  dir = vec3(cos(yaw), 0.0, -sin(yaw));                          // viewer (x, d) → world (x, −z)
  if (kind > 9.5 && kind < 10.5) {
    // a broad leaf of a clump: it fans out along its own direction and arches under its weight; the wind
    // only lifts and shivers it
    vec3 own = vec3(cos(rnd * 6.2832), 0.0, sin(rnd * 6.2832));
    dir = normalize(own * 1.6 + dir * (0.25 + 0.6 * s1 + 0.5 * b1));
    amt = 0.75 + 0.45 * fract(rnd * 3.7) + 0.35 * windBend(s1, k) + 0.25 * (s1 - s0) + fl * 0.6 + 0.12 * b1 + 0.08 * (b1 - b0);
  }
  // (v11q, Part Q) the pointer's push (contact-plants.js PUSH_GLSL: a damped spring after each sweep), added to the
  // bend as a vector; the stiffer kinds give less
  vec2 pv = pushAt(xd) * (1.0 - 0.6 * k) * (kind > 9.5 && kind < 10.5 ? 0.6 : 1.0);
  if (dot(pv, pv) > 1e-8) {
    vec3 V = dir * amt + vec3(pv.x, 0.0, -pv.y);
    float m = length(V);
    if (m > 1e-4) { dir = V / m; amt = 1.4 * tanh(m / 1.4); }
  }
}
void main() {
  float h = iA.w, rnd = iB.z, kind = iB.w;
  float bend; vec3 wdir; float g;
  bendOf(iA.xyz, rnd, kind, bend, wdir, g);
  bool soft = kind > 6.5 && kind < 9.5;
  vPatch = patchAt(vec2(iA.x, -iA.z), 0.0); vPatch2 = patchAt(vec2(iA.x, -iA.z) * 1.7, 3.1);
  {
    vec2 xw = vec2(iA.x, -iA.z);
    float al = atan(xw.x, max(0.01, xw.y));
    vWarm = smoothstep(-3.0, -0.2, length(xw) - crestDist(al)) * (0.45 + 0.55 * smoothstep(-0.5, 0.6, al));
  }
#ifdef FLOWER
  {
  // a flower's head: a small disc facing the eye at its stem's top, riding the stem's bend
  vec3 c = stemAt(1.0, h, bend, wdir, iA.xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float sz = iB.x;
  vec3 p = c + (right * position.x + up * position.y * 0.62) * sz;
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vQ = position.xy * 2.0; vT = 1.0; vGust = g; vRnd = rnd; vDepth = -vp.z; vKind = 8.0; vSide = 0.0;
  gl_Position = projectionMatrix * vp;
  return;
  }
#endif
#ifdef BARB
  {
  // a barb of a plume's feathery head: a fine fibre off the stem's top third, riding the stem's bend, splayed
  // to either side as seen from the eye, hanging along the bend under its own weight, fluttering
  float s = position.y;
  vec3 b0 = stemAt(iC.x, h, bend, wdir, iA.xyz);
  vec3 tang = normalize(stemAt(min(1.0, iC.x + 0.03), h, bend, wdir, iA.xyz) - stemAt(iC.x - 0.03, h, bend, wdir, iA.xyz));
  vec3 toC = normalize(cameraPosition - b0);
  vec3 sideC = normalize(cross(tang, toC));
  float fl = sin(uTime * (4.0 + rnd * 3.0) + iC.x * 23.0 + rnd * 17.0) * (0.06 + 0.16 * g);
  float ang = iC.y * (1.0 + 0.3 * fl + 0.2 * g);
  vec3 dir = normalize(tang * cos(ang) + sideC * sin(ang));
  vec3 hang = normalize(vec3(0.0, -1.0, 0.0) + wdir * (bend < 0.0 ? -1.0 : 1.0) * (0.8 + 0.8 * clamp(abs(bend), 0.0, 1.5)));   // (hangs the way its stem leans)
  vec3 p = b0 + dir * (iC.z * s) + hang * (iC.w * iC.z * s * s);
  vec3 bside = normalize(cross(dir, toC));
  vec4 vpB = modelViewMatrix * vec4(p, 1.0);
  float depthB = -vpB.z;
  float wB = soft ? iB.x * 3.2 : max(iB.x * 0.75, 1.15 * depthB / uPxScale);
  p += bside * position.x * wB * (1.0 - 0.55 * s);
  vT = mix(iC.x, 1.0, 0.5 * s); vGust = g; vRnd = rnd; vDepth = depthB; vKind = soft ? 9.0 : 3.0; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  return;
  }
#endif
#ifdef CARD
  {
  // (v11p, Part P "grassed up with soft and fluffy texture at its base") a scanned grass clump on a card
  // (assets/notes/grass-tufts.webp): low, facing the eye, its top going a little with the wind (a mass, not a stalk)
  float t = position.y;
  vec3 p = stemAt(t, h, bend * 0.35, wdir, iA.xyz);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  p += side * position.x * iB.x;
  vec4 vp = viewMatrix * vec4(p, 1.0);
  vQ = vec2(position.x + 0.5, t); vTile = iC; vT = t; vGust = g; vRnd = rnd; vDepth = -vp.z; vKind = 13.0; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * vp;
  return;
  }
#endif
  float t = position.y;
  vec3 p = stemAt(t, h, bend, wdir, iA.xyz);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side0 = vec3(cos(iB.y), 0.0, sin(iB.y));
  vec3 camSide = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 side = normalize(mix(side0, camSide, 0.6));
  float stem = step(0.5, kind) * step(kind, 1.5);
  // blade: tapering; reed: thin, a loose panicle at the top; plume / flower / near stem: thin, even
  float panicle = clamp((t - 0.74) / 0.26, 0.0, 1.0);
  float taper = stem > 0.5
    ? (t > 0.74 ? 0.55 + 0.9 * sin(panicle * 3.14159) * (0.55 + 0.45 * sin(t * 61.0 + rnd * 20.0)) : 0.55)
    : kind > 9.5 && kind < 10.5 ? max(0.12, pow(sin(min(t * 1.08, 1.0) * 3.14159), 0.6) * (1.0 - 0.25 * t))
    : kind > 10.5 && kind < 11.5 ? (t > 0.82 ? 0.9 + 2.6 * sin(clamp((t - 0.82) / 0.18, 0.0, 1.0) * 3.14159) : 0.6)
    : (kind > 3.5 && kind < 4.5) || (kind > 5.5 && kind < 11.5) ? mix(1.0, 0.7, t)
    : pow(max(0.0, 1.0 - t), kind > 1.5 && kind < 2.5 ? 0.9 : 0.7);
  vec4 vp = modelViewMatrix * vec4(p, 1.0);
  float depth = -vp.z;
  float w = soft ? iB.x : max(iB.x, 1.1 * depth / uPxScale);
  p += side * position.x * w * taper;
  vT = t; vGust = g; vRnd = rnd; vDepth = depth; vKind = kind; vSide = position.x * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const GRASS_FS = /* glsl */`
precision highp float;
in float vT;
in float vGust;
in float vRnd;
in float vDepth;
in float vKind;
in float vSide;
in float vPatch;
in float vPatch2;
in float vWarm;
#if defined(FLOWER) || defined(CARD)
in vec2 vQ;
#endif
#ifdef CARD
flat in vec4 vTile;
uniform sampler2D tTufts;
#endif
uniform vec3 cTurf, cLeaf, cLeafLit, cSeed, cGreen, cViolet, cLilac, cYellow, cDark, cMid, cOlive, cTip, cSheen, cDry, cDryTip, cStem, cPlume, cPlumeLit, cWarm, cFog, cFlower, cNear;
uniform float uFogK, uDim;
out vec4 fragColor;
${AERIAL_GLSL}
void main() {
  float r2 = fract(vRnd * 13.17), r3 = fract(vRnd * 29.71);
  float nearK = 1.0 - smoothstep(2.0, 9.0, vDepth);
  vec3 col; float a = 1.0;
#ifdef FLOWER
  // six small white petals around a pale yellow centre, a little shading toward the middle
  float r = length(vQ), th = atan(vQ.y, vQ.x) + vRnd * 6.283;
  float k6 = abs(cos(3.0 * th));
  float petal = 0.32 + 0.68 * k6 * k6 * (3.0 - 2.0 * k6);
  float m = 1.0 - smoothstep(petal - 0.1, petal + 0.02, r);
  float eye = 1.0 - smoothstep(0.14, 0.2, r);
  if (m < 0.02 && eye < 0.02) discard;
  // mostly white, some pale lilac, a few pale yellow (by plant)
  float r4 = fract(vRnd * 53.3);
  vec3 fc = r4 < 0.58 ? cFlower : r4 < 0.86 ? cLilac : cYellow;
  // (dusk: petals in the sky's cool light, a little darker toward the centre and on the far side)
  col = fc * mix(0.72, 1.0, smoothstep(0.15, 0.85, r)) * (0.8 + 0.14 * r2) * mix(1.0, 0.82, smoothstep(0.0, 1.0, -vQ.y));
  col = mix(col, vec3(0.62, 0.55, 0.38), eye);
  a = max(m, eye);
#elif defined(CARD)
  // (v11p) the undergrowth: a scanned clump's own light and shade graded into the slope's palette: dark in its
  // heart and at the root, its upper blades a little lighter, the tips catching the sky only faintly (the tall grass
  // above stays the main read)
  vec2 q = vQ;
  if (vTile.y > 0.5) q.x = 1.0 - q.x;
  vec2 uv = vec2((mod(vTile.x, 4.0) + q.x) * 0.25, 1.0 - (floor(vTile.x * 0.25) + 1.0) * 0.25 + q.y * 0.2475);
  vec4 tx = texture(tTufts, uv);
  vec2 du = fwidth(uv * vec2(2048.0, 1024.0));
  float al = tx.a * (1.0 + 0.45 * max(0.0, log2(max(max(du.x, du.y), 1.0))));
  a = clamp((al - 0.42) / max(fwidth(al), 1e-3) + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
  float l = dot(tx.rgb, vec3(0.3, 0.55, 0.15));
  vec3 mid = mix(cMid, cOlive, r3);
  mid = mix(mid, cGreen, smoothstep(0.45, 0.85, vPatch) * 0.6);
  mid = mix(mid, cViolet, smoothstep(0.55, 0.9, vPatch2) * (1.0 - smoothstep(0.5, 0.8, vPatch)) * 0.5);
  // (soft: the scan's light and shade at reduced contrast, so the undergrowth reads as a fluffy mass, not a speckle)
  col = mix(cDark * 0.8, mid * (0.7 + 0.35 * vTile.z), pow(smoothstep(0.0, 1.0, q.y), 1.3) * clamp(0.35 + 0.8 * l, 0.0, 1.05));
  col *= mix(0.55, 0.92, smoothstep(0.0, 0.7, q.y));
  col = mix(col, cTip, smoothstep(0.65, 1.0, q.y) * smoothstep(0.35, 0.8, l) * 0.1);
  col = mix(col, cSheen, vGust * vGust * pow(q.y, 1.4) * 0.2);
  col = mix(col, max(col, cWarm * 0.5), vWarm * smoothstep(0.5, 1.0, q.y) * 0.25);
#else
  if (vKind < 0.5 || (vKind > 1.5 && vKind < 2.5)) {
    // fine blades and clumps: dark at the root, the upper half catching the sky's cool light
    // the slope is not one colour: patches lean to a desaturated green, to violet-grey pockets, and the
    // tips catch the light more in some patches than in others (a dusk field, not a carpet)
    vec3 mid = mix(cMid, cOlive, r3);
    mid = mix(mid, cGreen, smoothstep(0.45, 0.85, vPatch) * 0.75);
    mid = mix(mid, cViolet, smoothstep(0.55, 0.9, vPatch2) * (1.0 - smoothstep(0.5, 0.8, vPatch)) * 0.7);
    col = mix(cDark, mid, pow(vT, 1.3) * (0.35 + 0.65 * r2));
    if (vKind > 1.5) col *= 0.85;
    float lit = 0.6 + 0.8 * smoothstep(0.35, 0.8, vPatch2);
    col = mix(col, cTip, smoothstep(0.5, 1.0, vT) * (0.22 + 0.45 * step(0.88, r3)) * lit);
    // drifts of lighter grass and darker pockets between them, in the light from the clouds (rhythm, not one
    // even fur)
    col *= 0.82 + 0.42 * smoothstep(0.3, 0.85, vPatch2) * smoothstep(0.2, 1.0, vT);
    // where a patch catches the crowns' light, its tips warm a little toward olive-straw
    col += cWarm * 0.06 * smoothstep(0.6, 1.0, vT) * smoothstep(0.55, 0.9, vPatch2) * (0.5 + r2);
    col = mix(col, cSheen, vGust * vGust * pow(vT, 1.4) * (0.28 + 0.32 * r2));
  } else if (vKind > 11.5) {
    // turf: short and dense, lighter than the tall grass, its tips catching the sky (the clearings, the path)
    col = mix(cDark * 1.15, cTurf, pow(vT, 0.9) * (0.55 + 0.45 * r2));
    col = mix(col, cTip, smoothstep(0.55, 1.0, vT) * 0.35 * (0.5 + r3));
    col *= 0.88 + 0.24 * smoothstep(0.3, 0.85, vPatch2);
    col = mix(col, cSheen, vGust * vGust * pow(vT, 1.2) * 0.35);
  } else if (vKind < 1.5) {
    col = mix(mix(cDark, cStem, smoothstep(0.3, 1.0, vT) * (0.5 + 0.5 * r2)), mix(cStem, cTip, 0.25), smoothstep(0.74, 0.97, vT));
  } else if (vKind < 3.5) {
    // a plume's barbs: pale soft feathery heads, warmer near the eye (the last light of the crowns)
    col = mix(cPlume, cPlumeLit, smoothstep(0.55, 1.0, vT) * (0.45 + 0.4 * r2));
    col = mix(col, cWarm, nearK * 0.3);
    a = 0.2 + 0.12 * r2;
  } else if (vKind < 4.5) {
    col = mix(cDark, cStem, smoothstep(0.0, 0.9, vT));
    col = mix(col, cPlume * 0.75, smoothstep(0.6, 1.0, vT) * 0.5);
  } else if (vKind < 5.5) {
    // dried grass: straw, muted by the dusk
    col = mix(cDark, cDry, smoothstep(0.0, 0.7, vT) * (0.6 + 0.4 * r2));
    col = mix(col, cDryTip, smoothstep(0.55, 1.0, vT) * 0.6);
  } else if (vKind < 6.5) {
    col = mix(cDark, cStem, vT * 0.8);
  } else if (vKind > 9.5 && vKind < 10.5) {
    // a broad leaf: deep green-teal, lighter toward the tip and along its midrib, a sheen in the gusts
    col = mix(cDark, mix(cLeaf, cLeafLit, 0.25 * r2), smoothstep(0.0, 0.75, vT));
    col = mix(col, cLeafLit, (1.0 - smoothstep(0.0, 0.22, abs(vSide))) * smoothstep(0.2, 0.9, vT) * 0.35);
    col = mix(col, cSheen, vGust * vGust * smoothstep(0.3, 1.0, vT) * 0.3);
    col *= (0.9 + 0.2 * vPatch) * (0.74 + 0.26 * (1.0 - abs(vSide)));   // rounded across its width: darker at the edges
  } else if (vKind > 10.5) {
    // a seed stalk: a thin stem, a small dense head of seed, ochre going grey in the dusk
    float hd = smoothstep(0.8, 0.84, vT);
    col = mix(mix(cDark, cStem, vT * 0.8), mix(cSeed, cDryTip, 0.3 * r2) * (0.7 + 0.35 * (1.0 - abs(vSide))), hd);
    col = mix(col, col + cWarm * 0.08, hd * nearK);
  } else if (vKind < 8.5) {
    // a near stem, out of focus: wide, soft-edged, translucent, low in contrast
    col = cNear * (0.85 + 0.3 * vT);
    a = (1.0 - smoothstep(0.15, 1.0, abs(vSide))) * 0.78;
  } else {
    // a near plume's head, out of focus
    col = mix(cPlume, cPlumeLit, 0.4) * 0.8;
    col = mix(col, cWarm, 0.25);
    a = (1.0 - smoothstep(0.0, 1.0, abs(vSide))) * 0.12;
  }
  // the last warm light from the crowns touches the nearest tips
  col = mix(col, col + cWarm * 0.12, nearK * smoothstep(0.55, 1.0, vT) * step(vKind, 6.5));
  // (v11c) the crest: tips along the skyline take the cloud's peach light
  col = mix(col, max(col, cWarm * 0.62), vWarm * smoothstep(0.5, 1.0, vT) * 0.36);
#endif
  col *= uDim;                                   // (v11d) blue hour: the whole hill a little darker
  col = aerial(col, vDepth);                     // (v11p) near darker, far lighter and hazier
  fragColor = vec4(col, a);
}`;

const GROUND_VS = /* glsl */`
out float vDepth;
out vec2 vXZ;
void main() {
  vec4 vp = modelViewMatrix * vec4(position, 1.0);
  vDepth = -vp.z; vXZ = position.xz;
  gl_Position = projectionMatrix * vp;
}`;
const GROUND_FS = /* glsl */`
precision highp float;
in float vDepth;
in vec2 vXZ;
uniform vec3 cGround, cFog, cDark, cOlive, cGreen;
uniform float uFogK, uDim, uGroundOn;
uniform sampler2D tGround;
out vec4 fragColor;
${AERIAL_GLSL}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float n = hash(floor(vXZ * 9.0)) * 0.5 + hash(floor(vXZ * 2.3)) * 0.5;
  vec3 col = cGround * (0.8 + 0.4 * n);
  // (v11p, Part P "the plants are just planted on top of a nothing") the ground between the stems is dark turf, not
  // a void: the grass's own shaded green-blue carrying a scanned turf's grain (Poly Haven sparse / leafy grass,
  // luminance only: assets/notes/grass-ground.webp) at two scales, in soft patches
  vec2 xd = vec2(vXZ.x, -vXZ.y);
  vec3 gd = texture(tGround, xd * 0.85).rgb, gd2 = texture(tGround, xd * 0.16 + 0.37).rgb;
  float grain = ((gd.r - 0.5) * 0.9 + (gd.g - 0.5) * 0.4) * (1.0 - 0.6 * smoothstep(5.0, 20.0, vDepth)) + (gd2.b - 0.5) * 0.6;
  float patchy = 0.5 + 0.5 * sin(xd.x * 0.37 + xd.y * 0.21) * sin(xd.y * 0.29 - xd.x * 0.13);
  vec3 turf = mix(cDark * 0.85, mix(cDark, mix(cOlive, cGreen, 0.4), 0.42), patchy) * (1.0 + 0.75 * grain);
  col = mix(col, turf, uGroundOn);
  col *= uDim;
  fragColor = vec4(aerial(col, vDepth), 1.0);
}`;

const HEX = (THREE, h) => new THREE.Color().setRGB(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// 34's hill at blue hour: blue-grey charcoal grass with a little olive, tips catching the cool sky, pale
// cream plumes warmed near the eye by the crowns' last light, a haze that lifts the far slope toward blue
export const HILL_DIM = 0.77;     // (v11d, Part G "slightly darker … blue hour"; v11h, Part H: darker again, moodier)
export const HILL_COLORS = {
  cDark: '#161b23', cMid: '#2c333d', cOlive: '#33372f', cTip: '#56627c', cSheen: '#6b7491', cDry: '#625443', cDryTip: '#8a765f',
  cStem: '#3a3e4a', cPlume: '#7e7d93', cPlumeLit: '#cdb5aa', cWarm: '#d8a28b', cFog: '#4a537e', cFlower: '#b9bbcd', cNear: '#141820',
  cGround: '#151920',
  // Part F's variety: desaturated greens leaning violet, broad leaves, seed heads, flowers in three colours
  cGreen: '#36452f', cViolet: '#3a3552', cLeaf: '#2b3632', cLeafLit: '#5f6d66', cSeed: '#73685b', cLilac: '#a596cf', cYellow: '#cbbd7c',
  cBush: '#1a2420', cBushTop: '#3e4c43', cBushLit: '#7e6f66', cTurf: '#56616d',
};

/** Ribbon: `segs` segments, (side, t) per vertex. */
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

export function createHill(THREE, camera) {
  const scene = new THREE.Scene();
  const R = rng(3434);
  const colors = {};
  for (const [k, v] of Object.entries(HILL_COLORS)) colors[k] = { value: HEX(THREE, v) };
  const fogK = { value: 0.054 };   // (fix round 2: the far right slope lifted toward 34's blue-violet; v11p, Part P: more
                                   // aerial perspective, the haze a little lighter, so the far slope and crest lift toward the sky)
  const dimU = { value: HILL_DIM };   // (v11d) blue hour: plants and ground a little darker (not the sky)
  const disposables = [];
  // (v11p, Part P) the Notes meadow's scanned turf grain and grass clumps (assets/notes/, Poly Haven CC0), shared:
  // optional layers (the ground keeps its plain dark until the grain is in; the undergrowth shows once its atlas is)
  const TEX = new URL('../../assets/notes/', import.meta.url).href;
  const loadTex = (name, repeat, onload) => {
    const t = new THREE.TextureLoader().load(TEX + name, () => onload(t), undefined, () => { /* optional layer */ });
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    disposables.push(t);
    return t;
  };
  const groundOn = { value: 0 };
  const tGround = loadTex('grass-ground.webp', true, () => { groundOn.value = 1; });
  const cardMeshes = [];
  const tTufts = loadTex('grass-tufts.webp', false, () => { for (const m of cardMeshes) m.visible = true; });

  // ---- the ground (a polar grid around the viewer)
  {
    const NR = 96, NA = 140, pos = [], idx = [];
    for (let i = 0; i <= NR; i++) {
      const r = 0.3 + 40 * Math.pow(i / NR, 1.7);
      for (let j = 0; j <= NA; j++) {
        const a = -1.3 + (2.6 * j) / NA;
        const x = r * Math.sin(a), d = r * Math.cos(a);
        pos.push(x, heightAt(x, d) - 0.04, -d);
      }
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GROUND_VS, fragmentShader: GROUND_FS, uniforms: { cGround: colors.cGround, cFog: colors.cFog, cDark: colors.cDark, cOlive: colors.cOlive, cGreen: colors.cGreen, uFogK: fogK, uDim: dimU, uGroundOn: groundOn, tGround: { value: tGround } }, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // the crest's distance by bearing for the shaders (contact-plants.js CREST_GLSL: the warm light near the skyline)
  const crestTab = [];
  for (let i = 0; i <= 32; i++) crestTab.push(crestOf(-1.2 + (2.4 * i) / 32).dist);
  const uniforms = { uTime: { value: 0 }, uPxScale: { value: 900 }, uWdir: { value: new THREE.Vector2(1, 0) }, uSwell: { value: 0.5 }, uFogK: fogK, uDim: dimU, uBlow: { value: new THREE.Vector4(-1e4, 0, 0, 0) }, uCrest: { value: crestTab }, tTufts: { value: tTufts }, ...colors,
    // (v11q, Part Q) the pointer's pushes (see pointer() below)
    uPushA: { value: Array.from({ length: PUSH_N }, () => new THREE.Vector4(0, 0, -1e4, 0)) },
    uPushB: { value: Array.from({ length: PUSH_N }, () => new THREE.Vector4(1, 0, 0.3, 0)) },
    uPushBox: { value: new THREE.Vector4(1e5, 1e5, -1e5, -1e5) } };
  const mat = (defines, transparent) => {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GRASS_VS, fragmentShader: GRASS_FS, uniforms, defines: defines || {}, side: THREE.DoubleSide, transparent: !!transparent, depthWrite: !transparent, toneMapped: false });
    disposables.push(m);
    return m;
  };
  const grassMat = mat();
  // ---- the plants (contact-plants.js; v11h: real-geometry umbels, spikes, herbs, ferns, oats, thrift, clumps),
  // planted with intent on the same slope. Planted FIRST (v11d), so the tall grass can part around each leafy or
  // flowering plant (roomAt):
  // a plant stands in its own little space instead of drowning in the fur, as in a painted meadow
  const plants = createPlants(THREE, { heightAt, crestOf, clearings: CLEARINGS, pathX, uniforms, rng: rng(7272), sizeRng: rng(7373), blowGLSL: BLOW_GLSL, blowBend: BLOW_BEND, blowGust: BLOW_GUST, inThinZone, lowLeft, rightOpen });
  const room = new Map();
  const ROOM_FRONT = 1.3;   // m: the grass is kept lower this far in front of a plant (toward the eye), so it shows
  for (const [x, d, h, w] of plants.spots) {
    const r = Math.hypot(x, d), rad = Math.max(0.16, 0.55 * w), ux = x / r, ud = d / r;
    const fx = x - ux * ROOM_FRONT, fd = d - ud * ROOM_FRONT;
    const k0 = Math.floor((Math.min(x, fx) - rad) / 0.5), k1 = Math.floor((Math.max(x, fx) + rad) / 0.5);
    const j0 = Math.floor((Math.min(d, fd) - rad) / 0.5), j1 = Math.floor((Math.max(d, fd) + rad) / 0.5);
    for (let i = k0; i <= k1; i++) for (let j = j0; j <= j1; j++) { const key = i * 4096 + j; if (!room.has(key)) room.set(key, []); room.get(key).push([x, d, rad, h, ux, ud, r]); }
  }
  /** 0.35 … 1: how tall the grass may stand here: lower at a plant's foot and in front of it (toward the eye),
   *  so the plant shows over it; the taller the plant, the less the grass gives way */
  const roomAt = (x, d) => {
    const L = room.get(Math.floor(x / 0.5) * 4096 + Math.floor(d / 0.5));
    if (!L) return 1;
    let k = 1;
    for (const [px, pd, rad, ph, ux, ud, pr] of L) {
      const along = x * ux + d * ud, lat = Math.abs(-x * ud + d * ux);
      const ahead = pr - along;                                   // > 0: between the eye and the plant
      if (ahead < -rad || ahead > ROOM_FRONT) continue;
      const wdt = rad * (1 + 0.3 * Math.max(0, ahead) / ROOM_FRONT);
      if (lat > wdt) continue;
      const e = Math.max(lat / wdt, ahead < 0 ? -ahead / rad : 0.6 * ahead / ROOM_FRONT);
      k = Math.min(k, lerp(0.35 + 0.3 * Math.min(1, ph / 1.2), 1, sstep(0.35, 1, e)));
    }
    return k;
  };
  const addSet = (segs, A, B, material, order = 0) => {
    const n = A.length / 4;
    if (!n) return null;
    const g = ribbon(THREE, segs);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, material || grassMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };
  const inView = (a) => a > -1.0 && a < 1.0;
  let blades = 0;

  // ---- Part F: more kinds of plant, planted with intent (on the same slope)
  const V = rng(5151);
  {
    // broad-leaf clumps: a fan of 6–10 wide arching leaves; at the feet of the plume groups and the bushes,
    // and in a few loose drifts up the slope
    const A = [], B = [];
    const clump = (x, d, size) => {
      const n = 6 + Math.floor(V() * 5), y = heightAt(x, d) - 0.03;
      for (let i = 0; i < n; i++) {
        const ox = (V() - 0.5) * 0.06 * size, od = (V() - 0.5) * 0.06 * size;
        A.push(x + ox, y, -(d + od), size * lerp(0.6, 1.0, V()));
        B.push(size * lerp(0.07, 0.11, V()), V() * Math.PI * 2, (i + V() * 0.7) / n, 10);
      }
    };
    // (v11h, Part H, owner screenshot 41: the broad-leaf masses filling the middle and right are cut way back)
    // a few small fans only, as accents in the grass: none in the middle foreground, none in big groups
    const spots = [[-0.5, 2.3, 0.26], [0.22, 3.0, 0.24], [0.48, 4.2, 0.28], [-0.15, 5.4, 0.3], [0.62, 6.6, 0.32], [0.12, 8.4, 0.36], [0.86, 3.4, 0.3]];
    const Z = rng(5353);          // (v11d) sizes from their own stream (the clumps keep their places)
    for (const [a0, r0, sz] of spots) {
      const k = 1;
      for (let j = 0; j < k; j++) {
        const a = a0 + ((V() - 0.5) * 0.35) / r0, r = r0 + (V() - 0.5) * 0.5;
        if (r > crestOf(a).dist + 0.5) continue;
        // (v11d, Part G "more variation in plant sizes"): many small clumps, some medium, a few big ones
        const n0 = A.length;
        clump(r * Math.sin(a), r * Math.cos(a), sz * lerp(0.85, 1.3, V()) * sizeClass(Z));
        if (bottomRight(a, r)) { A.length = n0; B.length = n0; }      // (v11q, Part Q, 66: the bottom right stays grass)
      }
    }
    addSet(5, A, B);
    blades += A.length / 4;
  }
  {
    // seed stalks: thin stems with small dense heads, in loose families (rhythm against the fine grass)
    const A = [], B = [];
    const fams = [[-0.5, 2.8, 9], [0.1, 3.2, 8], [0.35, 5.0, 10], [-0.25, 6.5, 8], [0.55, 8.0, 7], [-0.65, 2.0, 6], [0.7, 2.6, 7], [0.25, 2.1, 5]];
    // and families on the crest, where their heads stand against the cloud
    for (const a of [-0.75, -0.55, -0.32, -0.1, 0.18, 0.4, 0.62, 0.8]) fams.push([a, crestOf(a).dist - 0.3, 5]);
    const T = rng(5454);
    for (const [a0, r0, n] of fams) for (let i = 0; i < n; i++) {
      const a = a0 + ((V() - 0.5) * 0.5) / r0, r = r0 + (V() - 0.5) * 0.9;
      if (r > crestOf(a).dist + 0.5) continue;
      if (inThinZone(a, r) && T() > 0.4) { V(); V(); V(); V(); continue; }     // (v11d) fewer tall stems against the sky there
      const x = r * Math.sin(a), d = r * Math.cos(a);
      A.push(x, heightAt(x, d) - 0.03, -d, lerp(0.62, 0.95, V()) * lerp(1, 0.75, sstep(4, 12, r)) * Math.min(1, sizeClass(T, 0.8)) * TALL_K * lerp(1, LL_K, lowLeft(a, r)) * lerp(1, 0.55, rightOpen(a)));
      B.push(lerp(0.006, 0.009, V()) * (1 + 0.4 * sstep(5, 14, r)), V() * Math.PI * 2, V(), 11);
    }
    addSet(6, A, B);
    blades += A.length / 4;
  }
  // ---- the slope's grass: three distance sets; species by patch; clumped with negative space
  const sets = [
    { segs: 5, n: 5300, r0: 1.15, r1: 4.0, h: [0.22, 0.6], w: [0.0075, 0.014] },
    { segs: 3, n: 17500, r0: 4.0, r1: 9.0, h: [0.24, 0.55], w: [0.008, 0.014] },
    { segs: 2, n: 22000, r0: 9.0, r1: 19.0, h: [0.26, 0.55], w: [0.01, 0.018] },
  ];
  const reedA = [], reedB = [];
  for (const S of sets) {
    const A = [], B = [];
    let n = 0, guard = 0;
    while (n < S.n && guard++ < S.n * 8) {
      const a = (R() * 2 - 1) * 0.98;
      const r = Math.sqrt(R() * (S.r1 * S.r1 - S.r0 * S.r0) + S.r0 * S.r0);
      const { dist } = crestOf(a);
      if (r > dist + 1.2) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a);
      const c = clumpAt(x, d);
      if (R() > 0.14 + 0.86 * sstep(0.22, 0.6, c)) continue;          // bare patches
      // the clearings and the path: short lighter turf (kind 12) instead of the tall grass
      const open = Math.max(openAt(x, d), 1 - sstep(0.25, 0.9, pathDist(x, d)));
      const dryP = sstep(0.5, 0.7, vnoise(x * 0.5 + 40, d * 0.5 + 9)) * 0.65;
      const clumpP = sstep(0.5, 0.72, vnoise(x * 0.7 + 21, d * 0.7 + 5)) * 0.6;
      const pick = R();
      const kind = R() < open * 0.92 ? 12 : pick < dryP * 0.5 ? 5 : pick < dryP * 0.5 + clumpP * 0.4 ? 2 : 0;
      let h = lerp(S.h[0], S.h[1], 0.45 * R() + 0.55 * c) * (kind === 2 ? 0.45 : kind === 5 ? 1.08 : kind === 12 ? lerp(0.22, 0.4, R()) : 1);
      // a little shorter right at the eye's feet, so the near blades do not wall off the frame
      h *= lerp(0.7, 1, sstep(0.9, 2.2, r));
      h *= roomAt(x, d);                                              // (v11d) parted around the plants
      // (v11c) the height changes across the slope in broad drifts: low swales of short grass, tall stands
      if (kind !== 12) h *= lerp(0.5, 1.25, sstep(0.28, 0.72, vnoise(x * 0.21 + 5.3, d * 0.21 + 1.7)));
      // (v11k) a lower meadow, lowest in the lower-left foreground (the turf is short already)
      if (kind !== 12) h *= GRASS_K * lerp(1, LL_K, lowLeft(a, r));
      A.push(x, heightAt(x, d) - 0.03, -d, h);
      B.push(lerp(S.w[0], S.w[1], R()) * (kind === 2 ? 1.5 : kind === 12 ? 1.3 : 1), R() * Math.PI * 2, R(), kind);
      n++;
      // the odd long bending reed
      if (S.r0 < 9 && R() < 0.0028 && inView(a)) {
        // (v11k) shorter, and none in the lower-left foreground, where their long lines crossed the words' sky
        // (the stream is drawn either way, so every other plant keeps its place)
        const ia = [x, heightAt(x, d) - 0.03, -d, lerp(0.7, 1.1, R()) * TALL_K * lerp(1, 0.65, rightOpen(a))], ib = [lerp(0.0028, 0.0042, R()), R() * Math.PI * 2, R(), 1];
        if (lowLeft(a, r) < 0.05) { reedA.push(...ia); reedB.push(...ib); }
      }
    }
    addSet(S.segs, A, B);
    blades += A.length / 4;
  }
  addSet(6, reedA, reedB);
  blades += reedA.length / 4;
  {
    // (v11d, Part G: the circled lower-left foreground) denser, varied grass filling the corner around "Back to
    // the cove": fine blades, a few clumps and dry blades, short, medium and a few tall, densest toward the
    // corner and thinning toward the middle; dark at the root, so the control stays readable over it
    const A = [], B = [], G = rng(8181);
    let n = 0, guard = 0;
    while (n < 5200 && guard++ < 60000) {
      const a = lerp(-0.8, -0.1, G()), r = lerp(0.7, 4.4, Math.pow(G(), 0.85));
      const wgt = (1 - sstep(-0.42, -0.1, a)) * (1 - sstep(2.4, 4.4, r));
      if (G() > wgt || r > crestOf(a).dist - 0.3) continue;
      const x = r * Math.sin(a), d = r * Math.cos(a);
      const pick = G(), kind = pick < 0.12 ? 5 : pick < 0.26 ? 2 : 0;
      const u = G();
      let h = u < 0.38 ? lerp(0.12, 0.26, G()) : u < 0.86 ? lerp(0.26, 0.46, G()) : lerp(0.46, 0.64, G());
      h *= lerp(0.6, 1.2, sstep(0.25, 0.75, vnoise(x * 1.3 + 17.1, d * 1.3 + 3.3)));    // tufts and low swales
      if (kind === 2) h *= 0.6;
      h *= 0.52;                                                   // (v11k, Part K) the corner's sweep, much lower
      A.push(x, heightAt(x, d) - 0.03, -d, h);
      B.push(lerp(0.008, 0.016, G()) * (kind === 2 ? 1.5 : 1), G() * Math.PI * 2, G(), kind);
      n++;
    }
    addSet(4, A, B);
    blades += A.length / 4;
  }

  {
    // (v11p, Part P "a bit more grassed up with soft and fluffy texture at its base") a dense, low undergrowth of
    // scanned grass clumps on cards over the whole slope, under the blades and at every plant's foot, so nothing
    // stands on bare ground: short near the eye, fuller far off (where they make the slope's soft body), lower in
    // the clearings and on the path. Its own stream: every other plant keeps its place.
    const U = rng(6262), card = [];
    const TL = { clump: [0, 1, 2, 3, 4], wide: [14, 15, 0, 1, 3], broad: [5, 6, 7, 9, 10] };
    const pickT = () => { const u = U(), t = u < 0.6 ? TL.clump : u < 0.85 ? TL.wide : TL.broad; return t[Math.floor(U() * t.length)]; };
    for (const S of [{ n: 1500, r0: 0.9, r1: 4, h: [0.055, 0.115] }, { n: 2200, r0: 4, r1: 9, h: [0.065, 0.125] }, { n: 2000, r0: 9, r1: 19, h: [0.08, 0.16] }]) {
      let n = 0, guard = 0;
      while (n < S.n && guard++ < S.n * 8) {
        const a = (U() * 2 - 1) * 0.98;
        const r = Math.sqrt(U() * (S.r1 * S.r1 - S.r0 * S.r0) + S.r0 * S.r0);
        if (r > crestOf(a).dist + 0.8) continue;
        const x = r * Math.sin(a), d = r * Math.cos(a);
        const open = Math.max(openAt(x, d), 1 - sstep(0.25, 0.9, pathDist(x, d)));
        let h = lerp(S.h[0], S.h[1], U()) * lerp(0.75, 1.2, clumpAt(x, d)) * lerp(1, 0.6, open) * lerp(1, 0.8, lowLeft(a, r));
        h *= lerp(0.75, 1, sstep(0.9, 2.0, r));                         // (lowest right at the eye's feet)
        const tile = pickT();
        card.push([r, x, heightAt(x, d) - 0.035 - h * 0.04, -d, h, h * 2 * lerp(0.9, 1.15, U()), U() * Math.PI * 2, U(), 13, tile, U() < 0.5 ? 1 : 0, U()]);
        n++;
      }
    }
    card.sort((p, q) => p[0] - q[0]);                                     // near to far (early depth rejection)
    const A = [], B = [], C = [];
    for (const c of card) { A.push(c[1], c[2], c[3], c[4]); B.push(c[5], c[6], c[7], c[8]); C.push(c[9], c[10], c[11], 0); }
    const g = ribbon(THREE, 3);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C), 4));
    g.instanceCount = card.length;
    const m = mat({ CARD: 1 });
    m.alphaToCoverage = true;
    const cards = new THREE.Mesh(g, m);
    cards.frustumCulled = false; cards.renderOrder = -1;
    cards.visible = !!(tTufts.image && tTufts.image.width);
    cardMeshes.push(cards);
    scene.add(cards);
    blades += card.length;
  }

  const P = rng(9191);          // plumes and flowers draw from their own stream (the grass can be retuned alone)
  // ---- dune plumes in groups: [bearing, distance, count, spread (m), stem height range]
  const groups = [
    [-0.8, 1.7, 3, 0.4, [0.82, 1.0]], [-0.7, 2.5, 5, 0.6, [0.66, 0.9]], [-0.8, 3.3, 3, 0.5, [0.75, 0.95]],
    [-0.6, 3.7, 5, 0.8, [0.62, 0.86]], [-0.45, 4.9, 4, 0.8, [0.68, 0.9]], [-0.24, 5.6, 4, 1.0, [0.9, 1.15]],
    [-0.06, 6.8, 4, 1.0, [0.9, 1.12]], [0.12, 8.2, 3, 1.2, [0.85, 1.05]], [0.27, 9.6, 3, 1.2, [0.85, 1.05]],
    [0.4, 11, 4, 1.4, [0.75, 0.95]], [0.53, 12.5, 3, 1.4, [0.75, 0.95]], [0.66, 14, 3, 1.5, [0.75, 0.95]],
    [0.5, 1.45, 1, 0.3, [0.6, 0.72]], [0.58, 1.8, 2, 0.4, [0.62, 0.78]],
    // short ones in the near foreground (pale heads low in the frame, as in 34)
    [-0.42, 1.45, 2, 0.4, [0.5, 0.66]], [-0.18, 1.8, 2, 0.4, [0.52, 0.7]], [0.16, 1.6, 1, 0.3, [0.5, 0.64]],
  ];
  const stemA = [], stemB = [], barbA = [], barbB = [], barbC = [];
  const plume = (x, d, hgt, near, kind, R = P) => {
    // (v11k, Part K) lower plumes, lowest in the lower-left foreground (they still stand over the lower grass)
    const pa = Math.atan2(x, Math.max(0.01, d));
    hgt *= PLUME_K * lerp(1, 0.7, lowLeft(pa, Math.hypot(x, d))) * lerp(1, 0.72, rightOpen(pa));
    const ia = [x, heightAt(x, d) - 0.03, -d, hgt];
    const ib = [kind === 7 ? 0.011 : lerp(0.0032, 0.0048, R()), R() * Math.PI * 2, R(), kind];
    stemA.push(...ia); stemB.push(...ib);
    // the head: many fine fibres along the stem's top 45 %, lying close to it (a feather, not a comb),
    // longest at the head's base, hanging along the bend
    const nb = kind === 7 ? 0 : near ? 110 : 56;
    const far = sstep(3, 12, Math.hypot(x, d));          // (far heads drawn a little larger, so they still read)
    for (let k = 0; k < nb; k++) {
      const up = Math.pow((k + 0.2 + 0.6 * R()) / nb, 0.85);
      const tb = lerp(0.55, 0.99, up);
      barbA.push(...ia); barbB.push(...ib);
      barbC.push(tb, (R() < 0.5 ? 1 : -1) * lerp(0.06, 0.34, R()) * (1 - 0.4 * up), hgt * lerp(0.06, 0.12, R()) * (1 + 0.7 * far) * (1 - 0.45 * up), lerp(0.3, 0.8, R()));
    }
  };
  // (v11d, Part G: owner screenshot 39) clearly fewer tall plumes against the sky on the upper-left / middle
  // slope (a few kept), and plume sizes that vary (short ones, a few tall heroes): drawn from their own stream,
  // so every other plume keeps its place
  const PT = rng(4242);
  const keepPlume = (a, r) => !inThinZone(a, r) || PT() < (r < 2.2 ? 0.55 : 0.3);
  for (const [a0, r0, count, spread, hr] of groups) for (let i = 0; i < count; i++) {
    const a = a0 + ((P() - 0.5) * spread) / r0;
    const r = Math.max(0.9, r0 + (P() - 0.5) * spread);
    const x = r * Math.sin(a), d = r * Math.cos(a);
    const hgt = lerp(hr[0], hr[1], P());
    let sc = sizeClass(PT, 0.7);
    if (inThinZone(a, r) || r < 2.6) sc = Math.min(sc, 1);     // (no taller plumes near the eye or into the words' sky)
    if (keepPlume(a, r)) plume(x, d, hgt * sc, r < 4, 4);
    else for (let k = 0; k < (r < 4 ? 110 : 56) * 5 + 3; k++) P();        // (the stream advances as if drawn)
  }
  // (fix round 2) 34 spreads its cream plumes across the whole lower third: groups in the middle and right
  // foreground and mid-slope too, from their own stream (the plumes and flowers above keep their places)
  const P2 = rng(9393);
  for (const [a0, r0, count, spread, hr] of [[0.06, 2.4, 3, 0.6, [0.6, 0.84]], [0.3, 2.1, 3, 0.6, [0.58, 0.8]], [0.44, 3.0, 3, 0.7, [0.62, 0.86]],
    [0.22, 4.3, 3, 0.8, [0.7, 0.92]], [0.62, 4.8, 3, 0.9, [0.7, 0.9]], [0.75, 7.5, 3, 1.2, [0.75, 0.95]]]) for (let i = 0; i < count; i++) {
    const a = a0 + ((P2() - 0.5) * spread) / r0;
    const r = Math.max(0.9, r0 + (P2() - 0.5) * spread);
    plume(r * Math.sin(a), r * Math.cos(a), lerp(hr[0], hr[1], P2()) * sizeClass(PT, 0.7), r < 4, 4, P2);
  }
  // scattered singles up the slope
  for (let i = 0; i < 10; i++) {
    const a = lerp(-0.6, 0.9, P()), { dist } = crestOf(a);
    const r = lerp(3.5, dist + 0.6, Math.pow(P(), 0.8));
    const hgt = lerp(0.75, 1.05, P());
    if (keepPlume(a, r)) plume(r * Math.sin(a), r * Math.cos(a), hgt * sizeClass(PT, 0.7), false, 4);
    else for (let k = 0; k < 56 * 5 + 3; k++) P();
  }
  // a few very near, out of focus, at the frame's lower corners
  for (const [a, r, hgt] of [[-0.66, 0.7, 0.62], [-0.58, 0.6, 0.5], [0.62, 0.66, 0.58], [0.55, 0.8, 0.5]]) plume(r * Math.sin(a), r * Math.cos(a), hgt, true, 7);
  {
    // stems (opaque, near ones soft: drawn last with the soft set below)
    const oA = [], oB = [], sA = [], sB = [];
    for (let i = 0; i < stemB.length; i += 4) {
      const dst = stemB[i + 3] === 7 ? [sA, sB] : [oA, oB];
      dst[0].push(...stemA.slice(i, i + 4)); dst[1].push(...stemB.slice(i, i + 4));
    }
    addSet(8, oA, oB);
    blades += oA.length / 4;
    const g = ribbon(THREE, 4);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(barbA), 4));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(barbB), 4));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(barbC), 4));
    g.instanceCount = barbA.length / 4;
    const plumes = new THREE.Mesh(g, mat({ BARB: 1 }, true));
    plumes.frustumCulled = false; plumes.renderOrder = 2;
    scene.add(plumes);
    addSet(8, sA, sB, mat({}, true), 3);
  }

  // ---- sparse small flowers (white, a few pale lilac and pale yellow), in twos and threes
  {
    const A = [], B = [];
    const spots = [[-0.5, 1.7], [-0.42, 2.6], [-0.62, 1.4], [-0.2, 3.0], [0.08, 4.6], [0.24, 3.4], [0.33, 2.4], [0.45, 7], [-0.05, 8],
      [0.62, 2.0], [-0.3, 5.2], [0.18, 6.0], [0.52, 9.5], [-0.12, 11], [0.7, 4.2]];
    const put = (a, r, hgt, col) => {
      const x = r * Math.sin(a), d = r * Math.cos(a);
      A.push(x, heightAt(x, d) - 0.03, -d, hgt);
      // a head ~4 cm across (~20 px at 2 m, ~5 px at 8 m: sized in the world); the colour by plant (rnd's
      // fract(·53.3) band: < 0.58 white, < 0.86 lilac, else yellow), chosen per drift
      let rr = P();
      if (col !== undefined) for (let k = 0; k < 40; k++) { const f = (rr * 53.3) % 1; if ((col === 0 && f < 0.58) || (col === 1 && f >= 0.58 && f < 0.86) || (col === 2 && f >= 0.86)) break; rr = P(); }
      B.push(lerp(0.034, 0.048, P()), P() * Math.PI * 2, rr, 6);
      if (bottomRight(a, r) && (A.length / 4) % 2 === 0) { A.length -= 4; B.length -= 4; }   // (v11q: half as many there)
    };
    for (const [a0, r0] of spots) {
      const n = 1 + Math.floor(P() * 1.6);
      for (let i = 0; i < n; i++) put(a0 + (P() - 0.5) * 0.12 / Math.max(1, r0 * 0.3), r0 + (P() - 0.5) * 0.5, lerp(0.18, 0.34, P()));
    }
    // drifts in the clearings: one colour per drift, white most, then lilac, a little yellow
    CLEARINGS.forEach(([a, r, rad], ci) => {
      const col = [0, 1, 0, 2, 1, 0, 1, 0, 2][ci % 9];
      const n = Math.round(6 + rad * 5);
      for (let i = 0; i < n; i++) {
        const th = P() * Math.PI * 2, k = Math.sqrt(P()) * 0.8;
        put(a + (Math.sin(th) * rad * 1.2 * k) / r, r + Math.cos(th) * rad * k, lerp(0.12, 0.26, P()), P() < 0.8 ? col : undefined);
      }
    });
    // their stems (thin), then their heads
    addSet(4, A, B.map((v, i) => (i % 4 === 0 ? 0.003 : v)));
    const g = quad(THREE);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
    g.instanceCount = A.length / 4;
    const heads = new THREE.Mesh(g, mat({ FLOWER: 1 }, true));
    heads.frustumCulled = false; heads.renderOrder = 1;
    scene.add(heads);
  }

  // ---- the plants (contact-plants.js, v11h: real geometry), planted with intent on the same slope
  scene.add(plants.mesh);
  disposables.push({ dispose: plants.dispose });

  // ---- (v11q, Part Q) the pointer: a sweep over the hill pushes the grass and plants under it, by the cursor's SPEED
  // (a fast sweep pushes more, a slow drift barely), along the sweep; each push is an event the shaders answer with a
  // damped spring (PUSH_GLSL). The cursor's place on the ground: its ray marched down to the slope.
  const push = { slot: 0, lastPx: null, lastHit: null, lastEv: -1e9, t: 0 };
  const ray = new THREE.Vector3(), cam = new THREE.Vector3();
  function groundHit(cx, cy) {
    ray.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1, 0.5).unproject(camera);
    camera.getWorldPosition(cam);
    ray.sub(cam).normalize();
    if (ray.y > 0.35) return null;
    for (let s = 0.3; s < 24; s += 0.04 + s * 0.02) {
      const x = cam.x + ray.x * s, y = cam.y + ray.y * s, d = -(cam.z + ray.z * s);
      if (y <= heightAt(x, d)) return [x, d, Math.hypot(x, d)];
    }
    return null;
  }
  function pointer(cx, cy) {
    const now = performance.now();
    const L = push.lastPx;
    push.lastPx = [cx, cy, now];
    if (!L) return;
    const dt = Math.max(1, now - L[2]) / 1000, dpx = Math.hypot(cx - L[0], cy - L[1]);
    const speed = dpx / dt;                                           // CSS px / s
    if (speed < 80 || now - push.lastEv < 60) return;  // (a resting or creeping cursor does not push)
    const hit = groundHit(cx, cy);
    if (!hit) { push.lastHit = null; return; }
    const prev = push.lastHit;
    push.lastHit = hit; push.lastEv = now;
    let dx = 1, dd = 0;
    if (prev) { dx = hit[0] - prev[0]; dd = hit[1] - prev[1]; const m = Math.hypot(dx, dd); if (m > 1e-4) { dx /= m; dd /= m; } else { dx = 1; dd = 0; } }
    else { const m = Math.hypot(cx - L[0], cy - L[1]) || 1; dx = (cx - L[0]) / m; dd = -(cy - L[1]) / m * 0.6; }
    const amp = 0.2 * Math.min(1.6, speed / 1300);
    const i = push.slot; push.slot = (i + 1) % PUSH_N;
    uniforms.uPushA.value[i].set(hit[0], hit[1], push.t, amp);
    uniforms.uPushB.value[i].set(dx, dd, 0.24 + 0.035 * hit[2], 0);
  }

  return {
    scene, blades, plants: plants.count, ready: plants.ready, pointer,
    /** dev: the live pushes (x, d, start, amplitude) */
    get pushes() { return uniforms.uPushA.value.filter((v) => uniforms.uTime.value - v.z < 3).map((v) => v.toArray().map((n) => +n.toFixed(2))); },
    update(t, pxScale) {
      uniforms.uTime.value = t; uniforms.uPxScale.value = pxScale;
      const w = windDir(t); uniforms.uWdir.value.set(w.x, w.d); uniforms.uSwell.value = windSwell(t);
      const b = blowNow(t); uniforms.uBlow.value.set(b[0], b[1], 0, 0);
      // the live pushes' bounds (the plants elsewhere skip the push loop)
      push.t = t;
      let x0 = 1e5, d0 = 1e5, x1 = -1e5, d1 = -1e5;
      for (let i = 0; i < PUSH_N; i++) {
        const A = uniforms.uPushA.value[i], rad = uniforms.uPushB.value[i].z * 2.0;
        if (t - A.z > 3.0 || t < A.z) continue;
        x0 = Math.min(x0, A.x - rad); x1 = Math.max(x1, A.x + rad); d0 = Math.min(d0, A.y - rad); d1 = Math.max(d1, A.y + rad);
      }
      uniforms.uPushBox.value.set(x0, d0, x1, d1);
    },
    heightAt, crestOf, blowAt: hillBlow,
    /** (2026-12-02) a strong blow now (world time t): Contact's way in has finished */
    gust(t) { if (Number.isFinite(t)) forcedBlow = [t - ARRIVAL_BLOW.lead, ARRIVAL_BLOW.amp]; },
    dispose() { scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); for (const m of disposables) m.dispose(); },
  };
}
