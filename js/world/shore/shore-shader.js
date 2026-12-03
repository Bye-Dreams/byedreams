// ─────────────────────────────────────────────────────────────────────────────
//  The shore's one pass — js/world/shore/shore-shader.js ("This Way Home", docs/BRIEF_SHORE.md Part III:
//  "offline Blender plate + animated foreground layers (2.5D) + live where it pays (ocean, sky)").
//
//  Layers (tools/shore_blender.py --layers, packed by tools/shore_layers.py into assets/shore/), every one the
//  same camera, the 16:9 frame plus OVER of overscan:
//    bg     everything but the near grass, the sky cut out (alpha)
//    fg     the near grass alone (alpha: what the rest hides is already cut away)
//    mask   R the grass's flex (0 at the root, 1 at the tips), G the sea, B the foam
//    sky    the sky all round (equirectangular, level, latitudes meta.sky.lat), so it can turn
//  What moves (all slow, nothing loops short):
//    the sky turns very slowly about the zenith (the clouds drift; the panorama is seamless all round)
//    the sea: swell bands rolling in (perspective: their spacing from the ground plane), the reflections
//      wavering, now and then a glint, the foam washing in and out with the wave clock (water-waves.js)
//    the near grass sways in the shared wind (js/lib/wind-field.js: the same gusts the sound hears), each
//      pixel by its flex, so roots hold and tips move; what a moving blade uncovers is the bg beneath
//    hover on the telescope: a faint cool lift of the light around it (no glow, no ring)
//  Composited in linear light; output display sRGB with a 1-LSB dither.
// ─────────────────────────────────────────────────────────────────────────────
import { WIND_FIELD_GLSL } from '../../lib/wind-field.js';

export const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uBg, uFg, uMask, uSky;
uniform vec4 uRect;        // the 16:9 reference frame in window fractions (x, y top, w, h)
uniform float uOver;       // the plates' overscan (1.2: the frame plus 10 % each side)
uniform vec4 uCam;         // tanH, tanV (the 16:9 frame), pitch (rad), eye (m)
uniform vec4 uSkyMap;      // u of the camera's heading, direction (+1 / −1), lat min, lat max (rad)
uniform float uHorizon;    // the sea horizon (frame y, 0 top)
uniform float uTime, uDrift, uHover, uMotion;
uniform vec4 uWave;        // phase 0..1 (0: the bore reaches the waterline), period s, strength, cycle
uniform vec4 uTele;        // the telescope: frame x, y, radius (frame heights), 0
uniform vec2 uPx;          // one plate pixel (uv units)
varying vec2 vUv;

${WIND_FIELD_GLSL}

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm3(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.15 * vnoise(p * 4.1 + 3.3); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

// frame (0..1, y down) → plate uv (the overscanned images)
vec2 plateUv(vec2 f) { return (f - 0.5) / uOver + 0.5; }

// the camera ray through a frame point → the sky panorama
vec3 skyAt(vec2 f) {
  float x = (2.0 * f.x - 1.0) * uCam.x, y = (1.0 - 2.0 * f.y) * uCam.y;
  float cp = cos(uCam.z), sp = sin(uCam.z);
  float up = y * cp + sp, fwd = cp - y * sp;
  float lon = atan(x, fwd);
  float lat = atan(up, length(vec2(x, fwd)));
  vec2 su = vec2(uSkyMap.x + uSkyMap.y * lon / 6.2831853 + uDrift, (uSkyMap.w - lat) / (uSkyMap.w - uSkyMap.z));
  su.x = fract(su.x);
  // (no mipmaps: the panorama is finer than the screen; explicit lod 0 keeps the wrap seamless)
  return toLin(texture2D(uSky, su).rgb);
}

// a frame point on the ground / sea → viewer metres (x right, d ahead); rows above the horizon go far
vec2 groundAt(vec2 f) {
  float x = (2.0 * f.x - 1.0) * uCam.x, y = (1.0 - 2.0 * f.y) * uCam.y;
  float cp = cos(uCam.z), sp = sin(uCam.z);
  float up = y * cp + sp, fwd = cp - y * sp;
  float down = max(-up, 0.004);
  float d = uCam.w * fwd / down;
  return vec2(x / max(fwd, 1e-3) * d, min(d, 2500.0));
}

void main() {
  vec2 win = vec2(vUv.x, 1.0 - vUv.y);
  vec2 f = (win - uRect.xy) / uRect.zw;            // the 16:9 frame (may run past 0..1 on odd windows)
  vec2 uv = plateUv(f);
  float T = uTime;
  float mv = uMotion;                              // 0 under reduced motion: everything holds

  vec3 m = texture2D(uMask, uv).rgb;
  // ---- the sea: wavering reflections, swell bands, glints, the foam's wash
  vec2 g = groundAt(f);
  float sea = m.g, foam = m.b;
  vec2 buv = uv;
  if (sea + foam > 0.01) {
    float near = clamp(30.0 / max(g.y, 1.0), 0.0, 1.0);          // ripples shrink with distance
    float w1 = vnoise(vec2(g.x * 0.35, g.y * 1.6) + vec2(0.0, T * 0.55) * mv);
    float w2 = vnoise(vec2(g.x * 0.9 + 3.1, g.y * 4.0) - vec2(T * 0.2, T * 0.9) * mv);
    vec2 off = vec2((w1 - 0.5) * 0.0026 + (w2 - 0.5) * 0.0012, (w2 - 0.5) * 0.0018) * (0.25 + 0.75 * near) * mv;
    vec2 cand = uv + off * sea;
    // only borrow from the sea itself (never pull a rock's edge into the water)
    if (texture2D(uMask, cand).g > 0.5) buv = cand;
  }
  vec4 bg = texture2D(uBg, buv);
  vec3 col = skyAt(f);
  vec3 land = toLin(bg.rgb);
  if (sea > 0.01) {
    // swell bands: crests ~11 m apart rolling in at ~3 m/s, softer far out
    float ph = g.y / 11.0 + T * 0.27 * mv + 0.4 * vnoise(vec2(g.x * 0.05, g.y * 0.02));
    float band = 0.5 + 0.5 * sin(6.2831853 * ph);
    float fade = smoothstep(260.0, 40.0, g.y);
    land *= 1.0 + sea * fade * (0.10 * (band - 0.5) + 0.05 * (vnoise(vec2(g.x * 0.6, g.y * 0.9) + T * 0.3 * mv) - 0.5));
    // glints: a few points of the sky's light catching on the facets, each a moment
    vec2 gc = floor(vec2(g.x * 2.2, g.y * 0.9));
    float h = hash12(gc + floor(T * 1.7 * mv) * 0.37);
    float gl = step(0.985, h) * smoothstep(1.0, 0.6, fract(T * 1.7)) * fade;
    land += vec3(0.020, 0.028, 0.045) * gl * sea * mv;
  }
  if (foam > 0.01) {
    // the wash: with each wave the foam brightens as it runs in, then thins as it drains
    float ph = uWave.x;
    float run = ph < 0.25 ? smoothstep(0.0, 0.25, ph) : 1.0 - smoothstep(0.25, 0.9, ph);
    float lace = fbm3(vec2(g.x * 0.8, g.y * 2.5) + vec2(T * 0.05, -T * 0.4) * mv);
    land *= 1.0 + foam * (0.55 * run * uWave.z * (0.6 + 0.8 * lace) - 0.18) * mv;
  }
  col = mix(col, land, bg.a);

  // ---- the near grass in the wind
  float flex = m.r;
  vec2 fuv = uv;
  if (mv > 0.0) {
    vec2 xd = vec2(g.x, max(g.y, 1.5));
    float s = windStrength(xd, T);
    vec2 wd = windDir(T);
    float flut = vnoise(vec2(uv.x * 140.0, uv.y * 40.0) + T * 1.9) - 0.5;
    float sway = (0.35 + 0.65 * s) * (0.75 + 0.5 * sin(T * 1.25 + uv.x * 22.0 + flut * 2.0)) + 0.35 * flut;
    // bend toward the wind's side; a near blade moves more on screen than a far one (depth from its row)
    float k = clamp(6.0 / max(xd.y, 1.0), 0.35, 1.0);
    vec2 bend = vec2(wd.x, 0.12) * sway * k;
    // backward map: the colour here came from up-wind; flex measured where it stands (roots hold)
    vec2 back = bend * vec2(0.0048, 0.0012);
    float fx = texture2D(uMask, uv - back * flex).r;
    fuv = uv - back * pow(fx, 1.4);
  }
  vec4 fg = texture2D(uFg, fuv);
  col = mix(col, toLin(fg.rgb), fg.a);

  // ---- hover on the telescope: a faint lift of the light around it
  if (uHover > 0.001) {
    vec2 dv = (f - uTele.xy) * vec2(16.0 / 9.0, 1.0);
    float r = length(dv) / uTele.z;
    col *= 1.0 + uHover * 0.22 * exp(-r * r * 1.4);
    col += vec3(0.004, 0.006, 0.010) * uHover * exp(-r * r * 0.9);
  }

  // a soft falloff toward the frame's edges and corners (the eye rests on the path and the sea)
  vec2 vq = (f - vec2(0.5, 0.52)) * vec2(1.0, 1.15);
  col *= 1.0 - 0.26 * smoothstep(0.30, 0.85, length(vq));

  vec3 o = toSrgb(col);
  o += (hash12(gl_FragCoord.xy + fract(T) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(o, 1.0);
}
`;
