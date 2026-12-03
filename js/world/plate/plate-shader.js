// ─────────────────────────────────────────────────────────────────────────────
//  The painted cove's plate pass — js/world/painted/plate-shader.js (v11, owner: cove builder).
//  One full-screen pass that composites the prepared layers of owner plate 36
//  (tools/cove_painted_prep.py → assets/cove-painted/*) and makes them live:
//    • the sky drifts very slowly behind the land (sky.webp: the sky continued behind everything),
//      in depth bands (higher = nearer = a little faster) with a slow breathing warp; the moon stays
//    • tree leaves, vines, plumes and grass sway in the shared wind (js/lib/wind-field.js GLSL), each
//      kind with its own stiffness, amplitude and flutter; what a swaying edge uncovers is bg.webp
//    • the sea: perspective ripples (ground-plane coordinates from the fixed camera), a slow swell, the
//      painted breakers brighten as each crest arrives and breaks (wave clock = water-waves.js
//      swellClock, the same clock the surf sound follows), whitewater, the swash running up the curved
//      beach and back with foam lace that dissolves, wet sand, small splashes at the rocks
//    • the three phases as art-directed grades of the same layers: blue = the plate; golden = a warm sky
//      (procedural gradient carrying the plate's own brushwork), sun-lit land and rocks (warm on the
//      lit faces), warm haze, a soft sun path; dawn = darker, more saturated, a rose horizon, low mist.
//  Plate px (P): the owner's 1600x726 plate; canvas px (C) = P + (160, 220), canvas 1920x1200.
// ─────────────────────────────────────────────────────────────────────────────
import { WIND_FIELD_GLSL } from '../../lib/wind-field.js';

export const CANVAS = { w: 1920, h: 1200, ox: 160, oy: 220, skyRows: 710 };
export const FRAME = { w: 1600, h: 900, top: 69.6 };     // the 16:9 reference frame in plate px
export const HORIZON = 487.5;
export const FOCAL = 965;                                 // px per unit tangent (fov 50° at 16:9, 1600 wide)
export const EYE = 4;                                     // camera height above the sea (m)

export const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uColor, uSky, uBg, uM1, uM2, uM3;
uniform vec4 uRect;        // the 16:9 reference frame in window fractions (x, y top, w, h)
uniform vec3 uGrade;       // golden, blue, dawn
uniform float uTime;       // scene time (s), held under motion 'still'
uniform vec4 uWave;        // phase 0..1 (0 = the bore reaches the waterline), period, strength, cycle index
uniform float uHover;      // tree hover 0..1
uniform vec4 uSplash[4];   // plate x, y, age (s), strength
uniform vec4 uShadow;      // telescope contact shadow: plate x, y, rx, ry (rx 0 = none)
uniform vec4 uShadow2;     // feet: plate x of leg 1..3 (xyz), strength (w)
uniform float uFrame;
varying vec2 vUv;

${WIND_FIELD_GLSL}

const vec2 CAN = vec2(1920.0, 1200.0);
const vec2 OFF = vec2(160.0, 220.0);
const float HOR = 487.5;

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y);
  float b = mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm2(vec2 p) { return 0.5 * noise2(p) + 0.3 * noise2(p * 2.07 + 5.3) + 0.2 * noise2(p * 4.31 + 1.7); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }

float swashCurve(float p) {
  float lvl = smoothstep(0.0, 0.22, p) * (1.0 - smoothstep(0.22, 0.85, p));
  return lvl - 0.2 * smoothstep(0.55, 0.8, p) * (1.0 - smoothstep(0.86, 1.0, p));
}

// the sky's drift (plate px): slow, bounded, in depth bands, plus a breathing warp
vec2 skyDrift(vec2 P, float T) {
  float hi = smoothstep(520.0, 0.0, P.y);
  float a = 58.0 * sin(T * 0.0041) + 12.0 * sin(T * 0.0107);
  vec2 d = vec2(a * mix(0.55, 1.0, hi), 4.0 * sin(T * 0.0063 + 1.3) * hi);
  d += 2.4 * vec2(noise3(vec3(P * 0.0045, T * 0.021)) - 0.5, noise3(vec3(P * 0.0045 + 9.1, T * 0.021)) - 0.5);
  return d;
}

void main() {
  vec2 win = vec2(vUv.x, 1.0 - vUv.y);
  vec2 P = (win - uRect.xy) / uRect.zw * vec2(1600.0, 900.0) - vec2(0.0, 69.6);
  vec2 C = P + OFF;
  vec2 cuv = C / CAN;
  float T = uTime;

  vec4 m1 = texture2D(uM1, cuv);   // sky, foliage, sky-behind-foliage, sway weight
  vec4 m2 = texture2D(uM2, cuv);   // sea, depth, shore v, kind
  vec4 m3 = texture2D(uM3, cuv);   // shore u, cloudness, lit faces, sand

  // ---------------------------------------------------------------- sway (inverse warp)
  vec2 disp = vec2(0.0);
  float W = m1.a;
  if (W > 0.003) {
    float k4 = m2.a * 4.0;
    float stiff = 0.38, amp = 5.5, dm = 5.0, flut = 0.55;
    if (k4 < 1.5)      { stiff = 0.2;  amp = 1.5 + 2.2 * uHover; dm = 110.0; flut = 0.7 + 0.9 * uHover; }
    else if (k4 < 2.5) { stiff = 0.15; amp = 3.6; dm = 7.0;  flut = 0.45; }
    else if (k4 < 3.5) { stiff = 0.25; amp = 2.4; dm = 4.0;  flut = 0.4; }
    vec2 xd = vec2((P.x - 800.0) / 965.0 * dm, dm);
    float s = windStrength(xd, T);
    float b = windBend(s, stiff);
    vec2 wd = windDir(T);
    float lean = (b - 0.24) * wd.x;                       // relative to the painted pose
    float fl = (noise3(vec3(P * 0.03, T * 0.8)) - 0.5) * 2.0 + (noise3(vec3(P * 0.085, T * 2.1 + 7.0)) - 0.5);
    float dx = W * amp * (lean + flut * 0.32 * fl * (0.35 + s));
    float dy = W * amp * (abs(lean) * 0.2 + flut * 0.12 * fl) * (k4 > 3.5 ? 1.0 : 0.35);
    disp = vec2(dx, dy);
  }
  vec2 Cd = C - disp;
  vec2 duv = Cd / CAN;
  float folD = texture2D(uM1, duv).g;

  // ---------------------------------------------------------------- the sky behind (drifting)
  vec2 drift = skyDrift(P, T);
  vec2 Cs = C - drift;
  vec2 suv = vec2(Cs.x / CAN.x, Cs.y / 710.0);
  vec3 skyc = texture2D(uSky, suv).rgb;
  float cloud = texture2D(uM3, Cs / CAN).g;

  vec3 col0 = texture2D(uColor, cuv).rgb;
  // the moon stays where it is painted
  float moonD = length(P - vec2(1348.0, 98.0));
  float moonA = (1.0 - smoothstep(13.0, 17.0, moonD)) * smoothstep(0.015, 0.08, luma(col0) - luma(skyc));
  vec3 skyHere = mix(skyc, col0, moonA);

  float S = m1.r;
  vec3 under = mix(col0, skyHere, S);
  float fol0 = m1.g;
  if (fol0 > 0.002 || folD > 0.002) {
    vec3 bgc = texture2D(uBg, cuv).rgb;
    vec3 behind = mix(bgc, skyHere, m1.b);
    under = mix(under, behind, smoothstep(0.0, 0.35, fol0));
    vec3 colD = texture2D(uColor, duv).rgb;
    under = mix(under, colD, folD);
  }
  vec3 c = toLin(under);

  // ---------------------------------------------------------------- the sea
  float sea = m2.r;
  float v = (m2.b - 0.5) * 128.0;                 // px from the mean waterline, + inland
  float dyH = max(P.y - HOR, 0.6);
  float dist = 4.0 * 965.0 / dyH;                 // metres along the sea
  vec2 G = vec2((P.x - 800.0) / 965.0 * dist, dist);
  float ph = uWave.x, Sg = uWave.z;
  float persp = clamp(dyH / 130.0, 0.15, 1.8);    // screen px per metre-ish, relative to the near shore
  float lumP = luma(col0);
  float sparkle = 0.0;
  if (sea > 0.002) {
    float nearF = smoothstep(2.0, 40.0, dyH);
    // ripples: perspective-correct, fade out toward the horizon where they would alias
    vec2 g1 = G * vec2(0.55, 1.4);
    float r1 = noise3(vec3(g1 * 0.9, T * 0.55)) - 0.5, r2 = noise3(vec3(g1 * 0.9 + 17.0, T * 0.55)) - 0.5;
    float r3 = noise3(vec3(G * vec2(1.6, 3.6), T * 1.1)) - 0.5;
    vec2 rip = vec2(r1 + 0.5 * r3, (r2 + 0.5 * r3) * 0.6) * (0.25 + 1.4 * nearF) * persp * 1.4;
    vec3 cs = texture2D(uColor, (C + rip) / CAN).rgb;
    vec3 sl = toLin(cs);
    // the long swell: a slow brightness ripple travelling in (crests arrive at the shore at phase 0)
    float swell = sin(6.2831 * (ph + (dist - 26.0) / 14.0)) * 0.035 * smoothstep(1.0, 12.0, dyH);
    sl *= 1.0 + swell;
    // glints: the bright parts of the water (the moon / sun path) shimmer
    sparkle = smoothstep(0.55, 0.85, noise3(vec3(G * vec2(1.3, 3.2), T * 1.6))) * smoothstep(0.32, 0.55, lumP);
    sl *= 1.0 + (sparkle - 0.12) * 0.55 * nearF;
    // painted breakers answer the arriving crest
    float q = clamp((ph - 0.42) / 0.58, 0.0, 1.0);
    float vc = mix(-80.0, 0.0, pow(q, 1.2)) * persp;
    float fr = v - vc;
    float pulse = fr > 0.0 ? exp(-fr * fr / (2.0 * 9.0)) : exp(fr / (16.0 * persp));
    float brk = smoothstep(-58.0, -30.0, vc / max(persp, 0.3)) * (ph > 0.42 ? 1.0 : 0.0);
    float pf = smoothstep(0.30, 0.56, lumP) * smoothstep(-75.0, -8.0, v) * (1.0 - smoothstep(4.0, 10.0, v));
    vec3 water = toLin(vec3(0.21, 0.29, 0.42));
    float gain = 0.82 + 0.6 * pulse * brk * (0.55 + 0.45 * Sg);
    sl = water + (sl - water) * mix(1.0, gain, pf);
    // whitewater: the bore rolling the last stretch in, a broken foam band behind the crest
    float fn = fbm2(G * vec2(0.9, 2.2) + vec2(0.0, -T * 0.6));
    float bore = smoothstep(0.42, 0.68, fn) * pulse * smoothstep(-34.0, -14.0, vc / max(persp, 0.3)) * smoothstep(-26.0, -2.0, v) * (ph > 0.42 ? 1.0 : 0.0);
    vec3 foamC = toLin(vec3(0.74, 0.77, 0.86));
    sl = mix(sl, foamC, bore * 0.75 * (0.5 + 0.5 * Sg));
    c = mix(c, sl, sea);
  }

  // ---------------------------------------------------------------- the swash over the beach
  float sand = m3.a;
  if (sand > 0.01 && v > -6.0) {
    float run = 22.0 * persp * (0.55 + 0.45 * Sg);
    float u = (P.x - 560.0) / 1040.0;            // along the shore (the waterline runs nearly level on screen)
    float vary = 1.0 + 0.7 * (fbm2(vec2(u * 16.0, uWave.w * 3.1)) - 0.5) + 0.12 * sin(u * 61.0 + uWave.w * 5.1 + 1.7);
    float R = run * vary;
    float lvl = swashCurve(ph);
    float edge = R * max(lvl, 0.0);
    float sheet = smoothstep(edge + 1.6, edge - 1.2, v) * smoothstep(-6.0, -1.0, v) * (lvl > 0.0 ? 1.0 : 0.0);
    float thin = smoothstep(edge, edge * 0.3, v);
    vec3 film = mix(toLin(vec3(0.27, 0.34, 0.48)), c, 0.45);
    float edgeN = fbm2(vec2(u * 90.0, T * 0.35 + uWave.w * 1.7));
    float fine = noise2(vec2(u * 700.0, uWave.w * 2.3));
    float lipW = (0.6 + 2.6 * edgeN * edgeN) * persp;
    float lip = smoothstep(lipW, 0.0, abs(v - edge + 0.6)) * smoothstep(-4.0, 0.0, v)
              * (0.25 + 0.75 * smoothstep(0.3, 0.75, edgeN)) * (0.7 + 0.3 * fine)
              * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.3, 0.6, ph)) * (lvl > 0.0 ? 1.0 : 0.0);
    // foam lace left behind on the sand, dissolving through the backwash
    float lf = fbm2(vec2(u * 110.0, v * 0.16 / max(persp, 0.3)) + vec2(uWave.w * 3.1, 0.0));
    float lace = smoothstep(0.035, 0.0, abs(lf - 0.56)) * smoothstep(0.35, 0.6, noise2(vec2(u * 40.0, uWave.w * 1.3)));   // thin foam threads
    float laceZ = smoothstep(R * 0.98, R * 0.6, v) * smoothstep(-2.0, 2.0, v) * smoothstep(0.15, 0.3, ph) * (1.0 - smoothstep(0.35, 0.95, ph));
    float wet = smoothstep(R, R * 0.4, v) * smoothstep(0.1, 0.25, ph) * (1.0 - smoothstep(0.5, 1.0, ph));
    vec3 cw = c * (1.0 - 0.22 * wet * sand);
    cw = mix(cw, film, sheet * (0.45 + 0.35 * thin) * sand);
    cw = mix(cw, toLin(vec3(0.66, 0.69, 0.80)), (lip * 0.55 + lace * laceZ * 0.3) * sand);
    c = cw;
  }

  // ---------------------------------------------------------------- splashes at the rocks
  for (int i = 0; i < 4; i++) {
    vec4 sp = uSplash[i];
    if (sp.w <= 0.0) continue;
    float age = sp.z;
    vec2 q = (P - sp.xy) / (vec2(9.0, 14.0) * (0.6 + 0.9 * age) * clamp((sp.y - HOR) / 90.0, 0.5, 1.6));
    q.y += 0.6 + age * 0.9;
    float blob = exp(-dot(q, q) * 1.6) * (0.55 + 0.6 * noise3(vec3(P * 0.25, age * 3.0)));
    float a = blob * sp.w * pow(max(1.0 - age / 1.7, 0.0), 1.6) * smoothstep(0.0, 0.12, age);
    c = mix(c, toLin(vec3(0.78, 0.81, 0.9)), clamp(a, 0.0, 0.85));
  }

  // ---------------------------------------------------------------- telescope contact shadow / AO
  if (uShadow.z > 0.0) {
    vec2 q = (P - uShadow.xy) / uShadow.zw;
    float sh = exp(-dot(q, q) * 2.2) * 0.55;
    for (int i = 0; i < 3; i++) {
      float fx = i == 0 ? uShadow2.x : (i == 1 ? uShadow2.y : uShadow2.z);
      vec2 qf = (P - vec2(fx, uShadow.y + 1.0)) / vec2(4.5, 2.2);
      sh += exp(-dot(qf, qf)) * 0.5;
    }
    c *= 1.0 - clamp(sh, 0.0, 0.8) * uShadow2.w;
  }

  // ---------------------------------------------------------------- phase grades
  float L = luma(c);
  float D = m2.g;
  float H = m3.b;
  float skyW = S * (1.0 - folD);
  vec3 outc = c * uGrade.y;

  float Ls = luma(toLin(mix(skyc, skyHere, 0.0)));            // the drifting sky alone (no moon, no land)
  float Lm = luma(toLin(skyHere));
  float hy = clamp((HOR - P.y) / 560.0, 0.0, 1.0);

  if (uGrade.x > 0.001) {   // golden hour: a gradient map of the plate's own sky (all its brushwork kept)
    float Ln = clamp(Ls / 0.30, 0.0, 1.5);
    vec3 low = mix(vec3(1.0, 0.55, 0.30), vec3(0.15, 0.15, 0.32), smoothstep(0.0, 0.8, hy));
    vec3 high = mix(vec3(1.35, 0.86, 0.52), vec3(1.0, 0.64, 0.56), smoothstep(0.1, 0.9, hy));
    vec3 skyG = mix(low, high, smoothstep(0.2, 1.15, Ln));
    vec3 cShade = mix(vec3(0.42, 0.25, 0.30), vec3(0.24, 0.17, 0.26), hy);
    skyG = mix(skyG, mix(cShade, high * 1.08, smoothstep(0.35, 1.25, Ln)), cloud * 0.85);
    vec2 sunP = vec2(1235.0, 466.0);
    float sd = length((P - sunP) * vec2(1.0, 1.7));
    skyG += vec3(1.0, 0.56, 0.24) * (0.55 * exp(-sd / 60.0) + 0.28 * exp(-sd / 340.0)) * (1.0 - 0.6 * cloud);
    skyG += vec3(1.6, 1.05, 0.6) * (1.0 - smoothstep(5.0, 8.0, length(P - sunP))) * (1.0 - cloud);
    // land and rocks: warm light from the low sun (right); lit faces take it most; shadows violet
    float litAmt = smoothstep(0.01, 0.14, L);
    vec3 shade = mix(c, vec3(L), 0.15) * vec3(1.05, 0.88, 1.08) * 1.25;          // shadows stay violet-blue
    vec3 sunlit = mix(c, vec3(L), 0.62) * vec3(2.25, 1.38, 0.78) * 1.32;         // lit parts turn warm
    vec3 landG = mix(shade, sunlit, litAmt);
    float rimSky = texture2D(uM1, cuv + vec2(3.0, -1.5) / CAN).r;
    float backSky = texture2D(uM1, cuv - vec2(4.0, -2.0) / CAN).r;              // thin things (sky on both sides) get no rim
    float rim = (1.0 - S) * rimSky * (1.0 - backSky) * (1.0 - fol0 * step(1.5, m2.a * 4.0));
    landG += vec3(1.0, 0.55, 0.26) * rim * 0.22 * (1.0 - 0.6 * D);
    float sunSide = smoothstep(100.0, 1500.0, P.x) * 0.5 + 0.5;
    landG += vec3(1.0, 0.56, 0.28) * smoothstep(0.5, 0.78, H) * L * 5.0 * sunSide * (1.0 - 0.5 * D);
    float shadowness = 1.0 - smoothstep(0.004, 0.05, L);
    landG = mix(landG, vec3(luma(landG)) * vec3(0.80, 0.64, 0.92) * 1.2, shadowness * 0.45);
    landG = mix(landG, vec3(0.78, 0.50, 0.40), smoothstep(0.55, 0.97, D) * 0.38);    // warm aerial haze
    // the sea: warm, the sky's warmth near the horizon, a soft sun path
    vec3 seaG = mix(c, vec3(L), 0.4) * vec3(1.75, 1.18, 0.84) * 1.3 + vec3(0.32, 0.16, 0.08) * exp(-dyH / 35.0);
    float pw = 24.0 + dyH * 0.42;
    float path = exp(-pow((P.x - 1235.0 - 0.02 * dyH) / pw, 2.0)) * smoothstep(0.0, 4.0, dyH) * exp(-dyH / 150.0);
    seaG += vec3(1.0, 0.6, 0.3) * path * (0.18 + 0.9 * sparkle) * 0.7;
    vec3 sandG = mix(c, vec3(L), 0.62) * vec3(2.3, 1.45, 0.84) * 1.42;
    vec3 g = mix(landG, seaG, sea);
    g = mix(g, sandG, sand * (1.0 - sea) * 0.7);
    g = mix(g, skyG, skyW);
    outc += g * uGrade.x;
  }

  if (uGrade.z > 0.001) {   // dawn: darker, more saturated, a rose horizon, quiet low mist
    float Ln = clamp(Lm / 0.30, 0.0, 1.5);
    vec3 low = mix(vec3(0.30, 0.15, 0.26), vec3(0.02, 0.03, 0.09), smoothstep(0.0, 0.55, hy));
    vec3 high = mix(vec3(0.56, 0.30, 0.40), vec3(0.12, 0.14, 0.30), smoothstep(0.05, 0.7, hy));
    vec3 skyD = mix(low, high, smoothstep(0.2, 1.15, Ln));
    skyD = mix(skyD, mix(vec3(0.07, 0.065, 0.15), high * 1.05, smoothstep(0.35, 1.3, Ln)), cloud * 0.85);
    float gd = length((P - vec2(980.0, 487.0)) * vec2(0.6, 1.8));
    skyD += vec3(0.32, 0.14, 0.18) * exp(-gd / 240.0) * (1.0 - 0.5 * cloud);
    skyD = mix(skyD, toLin(skyHere) * 1.1, moonA);
    vec3 landD = c * vec3(0.6, 0.66, 0.98) * 0.85;
    landD = mix(vec3(luma(landD)), landD, 1.25);
    landD = mix(landD, vec3(0.12, 0.10, 0.20), smoothstep(0.55, 0.97, D) * 0.35);
    vec3 seaD = c * vec3(0.66, 0.68, 1.0) * 0.9 + vec3(0.15, 0.065, 0.10) * exp(-dyH / 30.0);
    vec3 g = mix(landD, seaD, sea);
    g = mix(g, skyD, skyW);
    // low mist: over the sea toward the horizon and along the headland's foot, drifting slowly
    float mn = fbm2(vec2(P.x * 0.004 + T * 0.006, P.y * 0.02));
    float band = exp(-pow((P.y - 503.0) / 34.0, 2.0)) * smoothstep(420.0, 760.0, P.x);
    float foot = exp(-pow((P.y - 515.0) / 40.0, 2.0)) * smoothstep(1050.0, 700.0, P.x) * smoothstep(360.0, 600.0, P.x);
    float mist = clamp((band + foot * 0.7) * (0.35 + 0.9 * mn), 0.0, 1.0) * smoothstep(0.25, 0.6, D);
    g = mix(g, vec3(0.16, 0.15, 0.27), mist * 0.4);
    outc += g * uGrade.z;
  }

  vec3 srgb = pow(max(outc, 0.0), vec3(1.0 / 2.2));
  srgb += (hash12(gl_FragCoord.xy + fract(uFrame * 0.618) * 97.0) - 0.5) / 255.0;   // 1-LSB dither (no banding)
  gl_FragColor = vec4(srgb, 1.0);
}
`;
