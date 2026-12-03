// ─────────────────────────────────────────────────────────────────────────────
//  Shared wind field (v11) — js/lib/wind-field.js. Pure, no imports, no state: every reader computes
//  the SAME wind from the same (x, d, t), so a gust is seen in the grass, the leaves and the vines of
//  any scene and heard in the audio at the same moment. Used by the painted cove, Contact and Notes
//  (and their sounds). The classic cove keeps its own field (js/world/wind.js, env.wind, uWind:
//  untouched, so its frames stay identical); Contact's v10 field (js/worlds/contact-field.js) stays
//  until the Contact owner moves to this one.
//
//  Space: VIEWER space in metres — x to the right of the viewer, d in front of the viewer (depth),
//  t in seconds (env.time; frozen under ?freeze, so stills are deterministic).
//
//  The model (all slow, no short loops: periods are incommensurate, the longest ~6 min):
//    direction  a prevailing breeze from the left (+x) that slowly TURNS: ±0.42 rad (~±24°) around
//               PREVAILING over minutes, a little toward / away from the viewer as well.
//    swell      the breeze's ACTIVITY (v11j, Part P: "it should move occasionally ... sometimes light sways,
//               sometimes slightly bigger, but not same constant motion"): an irregular envelope with real
//               lulls: calm spells (~45 % of the time, typically 15–40 s, the grass barely moving), light
//               sways (~45 %) and now and then a slightly bigger gust (~10 %); periods incommensurate
//               (~25 s to ~3.5 min), so it never settles into a rhythm. Gusts are scaled by it almost to nothing
//               in a lull (windStrength: 0.1 + 0.9 · swell).
//    gusts      fronts that travel ALONG the current direction at ~SPEED m/s; a front rises quickly and
//               decays slowly (asymmetric shape), so plants bend with the gust and RECOVER after it.
//    flutter    a small, fast, local term for leaves (per-point phase), never the main motion.
//
//  API
//    windDir(t)                 → { x, d, angle }   unit direction the wind blows TOWARD (viewer space)
//    windSwell(t)               → 0..1              the breeze's activity (calm spells, light sways, a few gusts)
//    windGust(x, d, t)          → 0..1              gust amount at a point (fast rise, slow recovery)
//    windStrength(x, d, t)      → 0..1              BASE + (1 − BASE) · gust · (0.1 + 0.9 · swell)
//    windSample(x, d, t, out?)  → { x, d, gust, strength, swell }   one call for audio / CPU sway
//    bend(strength, kind)       → 0..1              per-species response: stiff types bend less and
//                                                    saturate later (STIFFNESS below)
//    STIFFNESS                  { grass, pampas, reed, flower, shrub, leaves, vines, branch }
//    WIND_FIELD_GLSL            the same functions in GLSL (windDir(t) → vec2, windSwell(t),
//                               windGust(vec2 xd, float t), windStrength(vec2 xd, float t),
//                               windBend(float strength, float stiffness)); uniforms are not needed:
//                               pass the scene's time (env.uniforms.uTime) as t.
//                               v11 Part T: the GLSL also reads uniform vec4 uGustPulse (one gust on demand,
//                               js/worlds/scene-blow.js); a material that does not set it has 0 there: no change.
//                               The JS twin does not have it (the pulse is visual only).
//  Keep the JS and GLSL in sync (one formula, written twice).
// ─────────────────────────────────────────────────────────────────────────────

export const PREVAILING = 0.0;      // rad: 0 = blowing toward +x (from the viewer's left to the right)
export const TURN = 0.42;           // rad: how far the direction wanders around PREVAILING
export const SPEED = 4.2;           // m/s: gust fronts travel speed
export const BASE = 0.22;           // calm floor of the strength

// per-species stiffness (0 = limp, 1 = rigid): bend() and windBend() use it
export const STIFFNESS = { grass: 0.25, flower: 0.3, pampas: 0.38, reed: 0.45, leaves: 0.2, vines: 0.15, shrub: 0.6, branch: 0.82 };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => { const u = clamp01((v - a) / (b - a)); return u * u * (3 - 2 * u); };

export function windDir(t) {
  const a = PREVAILING + TURN * (0.62 * Math.sin(0.0173 * t + 0.4) + 0.38 * Math.sin(0.0071 * t + 2.1));
  const tilt = 0.25 * Math.sin(0.0113 * t + 1.3);          // a little toward / away from the viewer
  const x = Math.cos(a), d = Math.sin(a) + tilt;
  const n = Math.hypot(x, d) || 1;
  return { x: x / n, d: d / n, angle: Math.atan2(d / n, x / n) };
}

export function windSwell(t) {
  // two slow irregular fields: one wakes the light sways, the other (rarer) the bigger gusts; both low = a lull
  const n1 = 0.5 + 0.5 * (0.55 * Math.sin(0.11 * t + 0.3) + 0.3 * Math.sin(0.047 * t + 1.9) + 0.15 * Math.sin(0.23 * t + 4.1));
  const n2 = 0.5 + 0.5 * (0.5 * Math.sin(0.031 * t + 2.2) + 0.3 * Math.sin(0.083 * t + 0.7) + 0.2 * Math.sin(0.17 * t + 5.3));
  return clamp01(Math.max(0.5 * sstep(0.48, 0.82, n1), sstep(0.64, 0.93, n2)) + 0.03);
}

// a travelling front, fast rise / slow decay: the phase p runs 0..1 per front; the shape peaks early
function front(p) {
  const f = p - Math.floor(p);
  return f < 0.18 ? sstep(0, 0.18, f) : Math.exp(-(f - 0.18) * 4.2);
}

// (2026-12-03, owner: "can you sync sound effects to wind effects?") the JS twin of the GLSL uGustPulse: the one gust on
// demand (notes-scene.js gust() sets both), so everything that samples the field on the CPU (the Notes sound bed)
// hears the gust the grass shows. The field's only state: off (k 0) until a gust is set.
const PULSE = { t0: 0, k: 0, speed: SPEED, from: 4 };
export function setGustPulse(t0, k, speed = SPEED, from = 4) { PULSE.t0 = +t0 || 0; PULSE.k = Math.max(0, +k || 0); PULSE.speed = speed; PULSE.from = from; }
export function windPulse(x, d, t) {
  if (PULSE.k <= 0) return 0;
  const a = (t - PULSE.t0) * PULSE.speed - (x + PULSE.from);
  return a <= 0 ? 0 : PULSE.k * (a < 6.5 ? sstep(0, 6.5, a) : Math.exp(-(a - 6.5) * 0.11));
}

export function windGust(x, d, t) {
  const w = windDir(t);
  const s = x * w.x + d * w.d;                               // distance along the wind
  const c = -x * w.d + d * w.x;                              // across the wind (breaks fronts into cells)
  const a = (t * SPEED - s);
  const g1 = front(a / 38 + 0.07 * Math.sin(c * 0.09 + 1.1));
  const g2 = front(a / 23 + 0.37 + 0.05 * Math.sin(c * 0.13 + 2.3));
  const cell = 0.6 + 0.4 * Math.sin(c * 0.05 + 0.019 * t);
  return clamp01((0.65 * g1 + 0.45 * g2) * cell + windPulse(x, d, t));
}

export function windStrength(x, d, t) {
  return BASE + (1 - BASE) * Math.max(windGust(x, d, t) * (0.1 + 0.9 * windSwell(t)), windPulse(x, d, t));
}

export function windSample(x, d, t, out = {}) {
  const w = windDir(t);
  const swell = windSwell(t);
  const gust = windGust(x, d, t);
  out.x = w.x; out.d = w.d; out.gust = gust; out.swell = swell;
  out.strength = BASE + (1 - BASE) * Math.max(gust * (0.1 + 0.9 * swell), windPulse(x, d, t));
  return out;
}

export function bend(strength, kind) {
  const k = typeof kind === 'number' ? kind : (STIFFNESS[kind] != null ? STIFFNESS[kind] : 0.4);
  const s = clamp01(strength);
  return clamp01(s * (1 - 0.7 * k)) * (1 - 0.35 * k * s);
}

export const WIND_FIELD_GLSL = /* glsl */`
// v11 shared wind field (js/lib/wind-field.js): viewer space xd = (metres right, metres ahead), t = seconds
vec2 windDir(float t) {
  float a = ${PREVAILING.toFixed(4)} + ${TURN.toFixed(4)} * (0.62 * sin(0.0173 * t + 0.4) + 0.38 * sin(0.0071 * t + 2.1));
  vec2 w = vec2(cos(a), sin(a) + 0.25 * sin(0.0113 * t + 1.3));
  return w / max(length(w), 1e-4);
}
float windSwell(float t) {
  float n1 = 0.5 + 0.5 * (0.55 * sin(0.11 * t + 0.3) + 0.3 * sin(0.047 * t + 1.9) + 0.15 * sin(0.23 * t + 4.1));
  float n2 = 0.5 + 0.5 * (0.5 * sin(0.031 * t + 2.2) + 0.3 * sin(0.083 * t + 0.7) + 0.2 * sin(0.17 * t + 5.3));
  return clamp(max(0.5 * smoothstep(0.48, 0.82, n1), smoothstep(0.64, 0.93, n2)) + 0.03, 0.0, 1.0);
}
float windFront(float p) { float f = fract(p); return f < 0.18 ? smoothstep(0.0, 0.18, f) : exp(-(f - 0.18) * 4.2); }
// (v11 Part T) one passing gust on demand (js/worlds/scene-blow.js, as a world's way in opens): x = its start on the
// reader's clock t, y = strength (0: none, the default of a material that does not set it), z = speed (m/s); its
// front comes from w m left of the viewer and crosses to the right, rising fast and recovering slowly
uniform vec4 uGustPulse;
float windPulse(vec2 xd, float t) {
  if (uGustPulse.y <= 0.0) return 0.0;
  float a = (t - uGustPulse.x) * uGustPulse.z - (xd.x + uGustPulse.w);
  return a <= 0.0 ? 0.0 : uGustPulse.y * (a < 6.5 ? smoothstep(0.0, 6.5, a) : exp(-(a - 6.5) * 0.11));   // (2026-12-02: a natural front's shape: rises over ~6.5 m, recovers over ~9 m, as windFront)
}
float windGust(vec2 xd, float t) {
  vec2 w = windDir(t);
  float s = dot(xd, w);
  float c = -xd.x * w.y + xd.y * w.x;
  float a = t * ${SPEED.toFixed(3)} - s;
  float g1 = windFront(a / 38.0 + 0.07 * sin(c * 0.09 + 1.1));
  float g2 = windFront(a / 23.0 + 0.37 + 0.05 * sin(c * 0.13 + 2.3));
  float cell = 0.6 + 0.4 * sin(c * 0.05 + 0.019 * t);
  return clamp((0.65 * g1 + 0.45 * g2) * cell + windPulse(xd, t), 0.0, 1.0);
}
float windStrength(vec2 xd, float t) {
  return ${BASE.toFixed(3)} + ${(1 - BASE).toFixed(3)} * max(windGust(xd, t) * (0.1 + 0.9 * windSwell(t)), windPulse(xd, t));
}
float windBend(float strength, float stiffness) {
  float s = clamp(strength, 0.0, 1.0);
  return clamp(s * (1.0 - 0.7 * stiffness), 0.0, 1.0) * (1.0 - 0.35 * stiffness * s);
}
`;
