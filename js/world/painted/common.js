// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — shared light, air and noise (js/world/painted/common.js, v11b, cove builder).
//  ONE light model and ONE aerial perspective for every part (sky, land, sea, rocks, plants, tree, the
//  telescope), so sources as different as photographs, scans and procedural geometry read as one painting:
//    • blue hour (BRIEF_V11 E.2: the only time here): a deep indigo sky, the sun below the horizon to the
//      right (its last light on the cloud crowns and a rose band low on the right), a thin moon top right
//    • key: the bright western sky on the right (soft, lavender-rose), so faces turned right are lifted (the
//      near cliff's sheer face, rock tops); fill: the indigo dome above; bounce: the dim sea and sand
//    • air: distance haze toward the sky colour of that bearing (warmer on the right, cooler on the left),
//      denser low over the sea; values compress with distance as in 36 (no black far land)
//  Output of every scene shader: LINEAR radiance (final.js grades, tone-maps and dithers once).
// ─────────────────────────────────────────────────────────────────────────────
export const LIGHT = {
  keyDir: [0.72, 0.38, -0.58],         // toward the light (normalised in GLSL)
  moonDir: [0.43, 0.42, -0.80],
};

export const COMMON_GLSL = /* glsl */`
#define PI 3.14159265
const vec3 KEY_DIR = normalize(vec3(${LIGHT.keyDir.join(', ')}));
const vec3 MOON_DIR = normalize(vec3(${LIGHT.moonDir.join(', ')}));
const vec3 KEY_COL = vec3(0.18, 0.17, 0.25);          // the western afterglow (soft key)
const vec3 SKY_UP = vec3(0.048, 0.074, 0.19);           // the indigo dome (fill from above)
const vec3 SKY_SIDE = vec3(0.082, 0.108, 0.22);        // the horizon band (fill from the side)
const vec3 BOUNCE = vec3(0.024, 0.031, 0.055);           // the sea and sand below

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
float fbm3(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.07 + 5.3) + 0.2 * vnoise(p * 4.31 + 1.7); }
float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// The sky's radiance by view direction (no clouds, no moon): the dome, the horizon band, the rose glow low on
// the right where the sun went down, a faint violet anti-glow on the left.
vec3 skyBase(vec3 d) {
  float e = clamp(d.y, -0.2, 1.0);
  float az = atan(d.x, -d.z);                       // 0 = straight ahead, + right
  vec3 zen = vec3(0.034, 0.056, 0.165);
  vec3 mid = vec3(0.050, 0.088, 0.235);
  vec3 hor = vec3(0.093, 0.126, 0.268);
  float t1 = sstep(0.0, 0.42, e);
  vec3 c = mix(hor, mid, sstep(0.0, 0.16, e));
  c = mix(c, zen, sstep(0.12, 0.85, e));
  // the afterglow: low, to the right, rose-peach, falling off upward and to the left
  float glowAz = sstep(-0.15, 0.55, az);
  float glow = glowAz * exp(-max(e, 0.0) * 9.0);
  c += vec3(0.075, 0.03, 0.05) * glow;
  // a cooler, violet left
  c = mix(c, c * vec3(0.9, 0.92, 1.1), sstep(0.0, -0.6, az) * (1.0 - t1));
  return c;
}

// haze colour for a bearing (the low sky there, a little greyer)
vec3 hazeColor(vec3 d) {
  vec3 h = skyBase(normalize(vec3(d.x, max(d.y, 0.0) * 0.35 + 0.015, d.z)));
  return mix(h, vec3(luma(h)), 0.12);
}

// aerial perspective: dist in metres, wp the point; denser low over the sea, thinner up high
vec3 applyAir(vec3 col, vec3 wp, vec3 camPos, float extra) {
  vec3 v = wp - camPos;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-3);
  float hAvg = max(0.0, 0.5 * (wp.y + camPos.y));
  float dens = (1.0 / 4200.0) * exp(-hAvg / 260.0) + (1.0 / 2400.0) * exp(-hAvg / 18.0);
  float T = exp(-dist * dens * (1.0 + extra));
  return mix(hazeColor(d), col, T);
}

// the light on a surface: albedo a, normal n, sky-visibility ao, a "wrap" for soft painterly terminators
vec3 shade(vec3 a, vec3 n, float ao, float wrap) {
  float k = clamp((dot(n, KEY_DIR) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float up = n.y * 0.5 + 0.5;
  vec3 amb = mix(BOUNCE, mix(SKY_SIDE, SKY_UP, sstep(0.4, 1.0, up)), sstep(0.0, 0.7, up));
  return a * (KEY_COL * k + amb * ao * 1.35);
}
`;
