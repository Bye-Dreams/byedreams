// Shared GLSL snippets. Paste into shaders with template literals: `${NOISE}`.

// Hash / value noise / fbm (2D + 3D). Cheap and good enough for visuals.
export const NOISE = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y),
    u.z);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; mat2 r = mat2(0.8, 0.6, -0.6, 0.8); for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = r * p * 2.03 + 17.0; a *= 0.5; } return s; }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.02 + 31.0; a *= 0.5; } return s; }

// Voronoi-ish caustics pattern (0..1), animated by t.
float caustics(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash22(i + g);
    o = 0.5 + 0.45 * sin(t + 6.2831 * o);
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return pow(clamp(1.0 - (d2 - d1) * 2.2, 0.0, 1.0), 6.0);
}
`;

// Interleaved gradient noise for dithering ray-march start offsets (screen-space).
export const DITHER = /* glsl */ `
float ign(vec2 pix) { return fract(52.9829189 * fract(dot(pix, vec2(0.06711056, 0.00583715)))); }
`;

// FogExp2-equivalent fog for custom shaders. Needs uniforms uFogColor, uFogDensity.
export const FOG = /* glsl */ `
vec3 applyFog(vec3 col, float dist) {
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}
`;

// Shared wind (see js/world/wind.js — keep the math identical). Needs uniforms uTime, uWind.
// uWind = (dir.x, dir.z, base, frontSpeed). dir = direction the wind blows TOWARD.
export const WIND = /* glsl */ `
float windGust(vec2 xz) {
  float tt = uTime - dot(xz, uWind.xy) / uWind.w + 0.6 * sin(dot(xz, vec2(-uWind.y, uWind.x)) * 0.045 + 1.3);
  float g = 0.55 * sin(0.21 * tt) + 0.30 * sin(0.53 * tt + 1.7) + 0.15 * sin(1.37 * tt + 0.4);
  return smoothstep(0.05, 0.85, 0.5 + 0.5 * g);
}
float windStrength(vec2 xz) { return uWind.z + (1.0 - uWind.z) * windGust(xz); }
`;
