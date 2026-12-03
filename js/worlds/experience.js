// ─────────────────────────────────────────────────────────────────────────────
//  Experience world — js/worlds/experience.js (v11: the night above the clouds, painted background)
//
//  BRIEF_V11 Part E.3, owner reference 35 for composition, values and light: a deep indigo sky that stays blue down to the cloud tops, a real star field and a subtle Milky
//  Way falling from the upper left, and broken, sculptural cloud banks below (high on the left, open night
//  low in the middle, rising on the right), their crowns warm with the last light. No land, no sea.
//  The constellation (stars as buttons, lines, labels, preview, details) is the section view's DOM
//  (js/ui/sections/experience.js), laid out in the same 16:9 reference frame (env.view.refRect).
//
//  BRIEF_V11 Part H (owner, verbatim: "for experience's background, can you just use the 2d painting
//  version backup? ... can you extend it so that the clouds move? like similar to contacts, but for
//  experience, make them move slower"): the background is the pass-1 painting again (owner reference 35's
//  own sky and cloud banks, owner-supplied; the v11a plates backup), its clouds now a seamless strip that
//  slides slowly to the right. The effects of pass 2 stay: the catalogue stars, the slow turn of the sky,
//  the haze, the rare meteor, the cloud wall of the way in / out.
//  Drawn in two passes, back to front (plus the veil on the way in / out):
//    night    one full-screen pass, composited in linear light as pass 1 did:
//             sky      assets/experience/sky.webp: 35's own open sky as a smooth field (blue right down to
//                      the cloud tops), deeper above the frame on taller windows; faint haze that brightens
//                      and thins very slowly; now and then (minutes apart) a faint short meteor.
//             galaxy   assets/experience/painted/milkyway.webp (pass 1's: ESO / S. Brunier, its diffuse light
//                      and dust lanes, stars removed) on its canvas in the reference frame (GALAXY), turning
//                      with the stars; tinted and kept faint; a fine dust of unresolved stars along it.
//             clouds   (v11t, BRIEF_V11 Part T: the painting is gone, its light "too strong ... too AI feeling") a sea
//                      of cloud tops made only of real photographs (tools/experience_cloudsea.py; sea-of-clouds and
//                      above-the-clouds pictures, credited in assets/CREDITS.md), graded to a cool moonlit night:
//                      three strips in assets/experience/cloudsea/ (far belt, middle rows, near masses), each one
//                      texture whose width is its loop, alpha from the clouds' own crowns (soft, no keyed rims),
//                      the far belt hazy and fading into a faint blue horizon glow, thin stratus veils drawn over
//                      it. They slide right at their own rates (parallax: the middle rows ~65% of Contact's band,
//                      the near masses faster, the far belt slower), the speed wandering gently; the near and
//                      middle layers breathe by a pixel or two and the faint warmth on a few crowns comes and goes.
//    stars    the catalogue (HYG v4.0, ~16 k stars to magnitude 9 in and around the view) as points: real
//             positions, magnitudes and colours; gentle scintillation, stronger low over the clouds where
//             the air is thicker; now and then one of the bright stars glints (a soft rise and fall); each
//             hidden by the cloud sea where it lies behind it. The sky (stars, Milky Way, dust) turns very
//             slowly about a pole above the frame.
//    veil     the way in / out only: the cove's last frame and a wall of cloud (soft domain-warped billows drawn
//             here, never a photograph magnified), flowing upward through the frame while it passes.
//  Output is display sRGB (toneMapped false, own encode, 1-LSB dither against banding).
//
//  The way in (telescope or nav), about 3.8 s, compositing only (the camera never moves; the cove's frame
//  never moves): a wall of cloud rises from below over the cove with a row of lit heads along its top and
//  closes; inside it the billows flow upward (no held frame) while the cove gives way to the night; then it
//  thins from the top, its dark hollows before its lit billows, uncovering the night above the sea of tops,
//  which settles a little into place; the stars come out last. From another world (no fresh cove frame) the
//  steps start inside the cloud; a deep link or reduced motion starts on the night. The way out (def.leave):
//  the wall rises again over the night (LEAVE_MS), then the framework dissolves it into the live cove (DURATION_OUT).
//  env written: worldLum = 'blue' while up (backdrop.js: the header reads the night's luminance).
//  dev: `debug` (the built world; S.t is the night's clock, settable to test motion headless; S.tIn the way
//  in, S.out the way out, frozen at what you set while S.hold is true; S.meteorAt forces a meteor).
// ─────────────────────────────────────────────────────────────────────────────
import { loadTexture } from '../lib/assets.js';

const IN_SECONDS = 3.0;        // the staged way in (cove → cloud → night; v11 Part P: 3.8 → 3.0 s, from any held frame)
const IN_FROM_MIST = 0.40;     // where the way in starts without a fresh cove frame (inside the cloud)
const LEAVE_MS = 1000;         // the way out, before the framework's dissolve
const START_T = 37;            // the night's slow clock on the first visit (the clouds' drift is under way)
const DURATION_IN = 300, DURATION_OUT = 1300;
const VEIL_OUT = 0.3, VEIL_COLOR = '#3c3f62';
const BASE = 'assets/experience/';
// the view the star catalogue was baked for (tools/experience_layers.py VIEW)
const HFOV = 72;
const TAN_H = Math.tan((HFOV / 2) * Math.PI / 180), TAN_V = TAN_H * 9 / 16;
// the sky turns about a pole above the frame, slightly left and toward the viewer (view frame: x right,
// y up, z forward): ±ROT_AMP over ROT_T seconds — near the sidereal rate, and the composition holds
const POLE = [-0.22, 0.95, -0.22];
const ROT_AMP = 5 * Math.PI / 180, ROT_T = 7200;
// pass 1's sky and galaxy: the galaxy canvas in the reference frame (x0, y0, w, h; pass 1's experience-sky.js GALAXY)
// (2026-12-03) the galaxy: tools/experience_galaxy.py (ESO/S. Brunier's panorama, the centre and its dust lanes, in colour)
const PAINTED = { sky: 'sky.webp', galaxy: 'painted/milkyway2.webp' };
const GALAXY = [-0.25, -0.5, 1.5, 1.5];
// the clouds' slide to the right (reference widths per second; v11t, owner: "the experience clouds should move
// faster-ish as well, just slightly slower than contact", then "maybe slightly slower"): the middle rows at
// DRIFT = 0.0050 (8 px/s at 1600 wide, ~65% of Contact's cloud band, 1/130 frames/s, both with a similar wander),
// the near masses faster and the far belt slower (meta drift factors).
// The speed wanders gently (SEA_SWAY: ~0.70 ... 1.0 x, two slow waves per layer), integrated in closed form, so a
// place never jumps and any clock time (a seek, a test) has its exact offset.
const DRIFT = 0.0050;
const SEA_SWAY = { base: 0.85, a1: 0.10, a2: 0.05 };
// v11t (Part T): the cloud sea, three photographic strips (tools/experience_cloudsea.py): far belt, middle rows, near
// masses; each slides right at its own rate (its meta drift x DRIFT: a gentle parallax) and opens at its own offset
// (meta x0, reference widths, chosen for the opening frame; SEA_X0 if absent). SEA_SETTLE: how far each settles on
// the way in (reference heights).
const SEA = { meta: 'cloudsea/cloudsea.json', layers: ['far', 'mid', 'near'] };
const SEA_X0 = { far: 1.10, mid: 0.35, near: 0.10 };
const SEA_SETTLE = { far: 0.03, mid: 0.045, near: 0.06 };

const VERT = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// the cloud sea (v11t): three strips, far / mid / near, each one texture whose width is its period (repeat wrap).
// uSea*: top (ref y), height (ref heights), period (ref widths), offset (ref widths: the slide). A layer's point:
// sp = ((ref.x - offset) / period, (ref.y - top) / height); texture (fract(sp.x), 1 - sp.y), sampled with explicit
// gradients from the unwrapped coordinate (the wrap leaves no mip seam). Premultiplied: rgb = sRGB-encoded linear a·F.
const STRIP_GLSL = /* glsl */`
uniform sampler2D tSeaF, tSeaM, tSeaN;
uniform vec4 uSeaF, uSeaM, uSeaN;
uniform vec3 uSeaSettle;       // far, mid, near: the way in's settle (ref heights, at its start)
vec2 seaPoint(vec4 L, vec2 ref, float settle) { return vec2((ref.x - L.w) / L.z, (ref.y + settle - L.x) / L.y); }
float seaAlphaLod(sampler2D tx, vec2 sp) {
  return sp.y < 0.0 ? 0.0 : textureLod(tx, vec2(fract(sp.x), 1.0 - clamp(sp.y, 0.0, 1.0)), 0.0).a;
}`;
// (fragment stage only: the night pass)
const SEA_GRAD_GLSL = /* glsl */`
vec4 seaGrad(sampler2D tx, vec2 sp) {
  vec2 gu = vec2(sp.x, -sp.y);
  return textureGrad(tx, vec2(fract(sp.x), 1.0 - clamp(sp.y, 0.0, 1.0)), dFdx(gu), dFdy(gu)) * smoothstep(-0.004, 0.0, sp.y);
}`;

const COMMON = /* glsl */`
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm4(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.31; a *= 0.5; }
  return s;
}
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 S(float r, float g, float b) { return toLinear(vec3(r, g, b) / 255.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
uniform vec4 uRef;             // refRect: x, y (top-down), w, h in window fractions
uniform vec2 uRes;             // canvas px
uniform float uDpr, uTime;
vec2 refOf(vec2 uv) { return vec2((uv.x - uRef.x) / uRef.z, (1.0 - uv.y - uRef.y) / uRef.w); }`;

// ------------------------------------------------------------------ the sky
const SKY_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 outColor;
${COMMON}
uniform sampler2D tGalaxy;     // pass 1's Milky Way: greyscale display sRGB on the GALAXY canvas
uniform sampler2D tSky;        // 35's open sky, display sRGB, smooth
${STRIP_GLSL}
${SEA_GRAD_GLSL}
uniform float uHasGalaxy, uHasSky, uHasStrip, uStarsIn;
uniform mat3 uRotT;            // the sky's rotation, inverse (view → sky at rest)
uniform vec2 uTan;             // tanH, tanV of the 16:9 frame
uniform vec4 uGal;             // the galaxy canvas: x0, y0, w, h (reference frame)
uniform float uIn;             // the way in (the banks settle into place)
uniform vec4 uMeteor;          // start (ref x, y), direction angle, phase 0..1 (< 0: none)
uniform float uVeil;           // the thin veils' slide (ref widths, unwrapped)
uniform float uMeteorLen;

// a fine dust of unresolved stars: cells on the sky's tangent plane (they turn with it), CSS-px sized
float dust(vec2 P, float cell, float dens, float seed, float gain) {
  vec2 c = floor(P / cell);
  if (hash12(c * 1.37 + seed) > dens) return 0.0;
  vec2 h = hash22(c + seed);
  vec2 at = (c + 0.2 + 0.6 * h) * cell;
  float d2 = dot(P - at, P - at) * uDpr * uDpr;
  float b = pow(hash12(c + seed * 2.1), 3.0);
  return gain * (0.25 + b) * exp(-d2 / (2.0 * 0.36));
}

void main() {
  vec2 ref = refOf(vUv);
  float y = ref.y;
  float t = uTime;
  vec2 q = vec2(ref.x * 16.0 / 9.0, y);
  // 35's own open sky (pass 1); deeper above the frame (taller windows)
  vec3 sky;
  if (uHasSky > 0.5) sky = toLinear(texture(tSky, vec2(clamp(ref.x, 0.003, 0.997), 1.0 - clamp(y, 0.005, 0.995))).rgb);
  else sky = mix(S(8.0, 13.0, 28.0), S(33.0, 45.0, 74.0), pow(ease(y / 0.70), 1.3));
  sky *= mix(0.78, 1.0, smoothstep(-0.25, 0.0, y));
  // (v11t) graded to the cloud sea's moonlit blue: a deeper navy-indigo, one environment with the clouds
  sky *= vec3(0.84, 0.97, 1.14);
  // faint haze: bands that brighten and thin by a few per cent, drifting very slowly
  float drift = t * 0.0009;
  float hb = fbm4(vec2(q.x * 1.1 - drift, q.y * 4.2) + vec2(4.0, 0.0));
  float breathe = 0.7 + 0.3 * sin(t * 0.027 + q.x * 1.3);
  float haze = smoothstep(0.50, 0.82, hb) * smoothstep(0.18, 0.40, y) * (1.0 - smoothstep(0.56, 0.70, y)) * breathe;
  float hb2 = fbm4(vec2(q.x * 2.0 - drift * 1.6, q.y * 6.5) + vec2(13.0, 5.0));
  haze += 0.5 * smoothstep(0.56, 0.84, hb2) * smoothstep(0.05, 0.16, y) * (1.0 - smoothstep(0.30, 0.44, y)) * (1.2 - breathe);
  sky *= 1.0 + 0.07 * clamp(haze, 0.0, 1.0);

  // the view ray → the sky at rest (it turns very slowly) → the galaxy's tangent plane
  vec3 d = normalize(vec3((ref.x * 2.0 - 1.0) * uTan.x, (1.0 - 2.0 * y) * uTan.y, 1.0));
  vec3 d0 = uRotT * d;
  vec2 T = d0.xy / max(d0.z, 1e-3);                       // tangent-plane coords (tan units)
  // pass 1's Milky Way, laid on the reference frame at rest and turning with the stars
  vec2 ref0 = vec2(0.5 + 0.5 * T.x / uTan.x, 0.5 - 0.5 * T.y / uTan.y);
  vec2 gp = (ref0 - uGal.xy) / uGal.zw;                   // its canvas (top-down)
  vec2 guv = vec2(gp.x, 1.0 - gp.y);
  float g = 0.0;
  if (uHasGalaxy > 0.5) {
    // (2026-12-03, owner: "a better looking galaxy") the band in its own colour (the core warm, the arms cooler, the
    // dust lanes dark), graded a little toward the night's blue, with a broad soft glow around it
    vec3 gc = toLinear(texture(tGalaxy, guv).rgb);
    vec3 gwc = toLinear(textureLod(tGalaxy, guv, 4.5).rgb);
    float gin = step(0.0, gp.x) * step(gp.x, 1.0) * step(0.0, gp.y) * step(gp.y, 1.0) * (1.0 - smoothstep(0.40, 0.60, y));
    gc *= gin; gwc *= gin;
    g = clamp(luma(gc) * 2.4, 0.0, 1.0);
    float gw = luma(gwc) * 2.4;
    vec3 tint = vec3(0.84, 0.92, 1.14);
    sky += (gc * tint * 0.23 + S(92.0, 112.0, 190.0) * gw * 0.09) * uStarsIn * (1.0 - 0.4 * clamp(haze, 0.0, 1.0));
  }
  // the unresolved stars, denser along the band (CSS px on the tangent plane: they turn with the sky)
  float pxPerTan = 0.5 * uRef.z * uRes.x / uDpr / uTan.x;
  vec2 P = T * pxPerTan;
  float dens = clamp(g * 1.8, 0.0, 1.0);
  float fieldD = dust(P, 4.0, 0.02 + 0.75 * dens, 3.1, 0.010)
               + dust(P + 1.7, 7.0, 0.05 + 0.45 * dens, 7.7, 0.011)
               + dust(P * 0.5 + 9.3, 3.0, 0.35 * dens * dens, 5.3, 0.006);
  float extS = 1.0 - smoothstep(0.42, 0.66, y);
  sky += S(205.0, 214.0, 255.0) * fieldD * extS * uStarsIn;

  // a rare faint meteor: a short thin streak with a soft head, fading in a fraction of a second
  if (uMeteor.w >= 0.0 && uMeteor.w <= 1.0) {
    vec2 dir = vec2(cos(uMeteor.z), sin(uMeteor.z));
    vec2 aspect = vec2(16.0 / 9.0, 1.0);
    vec2 p0 = uMeteor.xy * aspect;
    float ph = uMeteor.w;
    vec2 head = p0 + dir * uMeteorLen * ph;
    vec2 rel = q - head;
    float along = dot(rel, -dir);                         // behind the head
    float across = abs(dot(rel, vec2(-dir.y, dir.x)));
    float tail = uMeteorLen * 0.45 * smoothstep(0.0, 0.3, ph);
    float w = 0.00055 * (uRes.y / uDpr / 900.0) / max(uRef.w, 0.3);
    float m = step(0.0, along) * (1.0 - smoothstep(0.0, tail, along)) * exp(-across * across / (w * w));
    float life = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.55, 1.0, ph));
    sky += S(220.0, 226.0, 255.0) * 0.32 * m * life * (1.0 - smoothstep(0.35, 0.6, y));
  }

  // the cloud sea: far belt, middle rows, near masses, back to front, each sliding right at its own rate (explicit
  // gradients: no mip seam), composited in linear light over the night (premultiplied: night·(1 − a) + a·F)
  if (uHasStrip > 0.5) {
    float settle = 1.0 - smoothstep(0.5, 1.0, uIn); settle *= settle;
    // a faint cool glow of the air along the horizon, behind the far deck (the owner's references: the sky bluer and
    // a little lighter just above the cloud sea)
    float hzY = uSeaF.x + 0.035 - uSeaSettle.x * settle;
    sky += vec3(0.0045, 0.0085, 0.0200) * exp(-max(hzY - y, 0.0) / 0.06) * smoothstep(hzY + 0.25, hzY, y);
    vec4 cF = seaGrad(tSeaF, seaPoint(uSeaF, ref, uSeaSettle.x * settle));
    // (2026-12-03, owner: "some of the clouds towards background are more gray and dull than the same saturation /
    // colour scale") the far belt graded into the near layers' moonlit blue: its grey lifted back to their saturation
    vec3 fL = toLinear(cF.rgb);
    float fl = luma(fL);
    fL = max(mix(vec3(fl), fL, 1.22) * vec3(0.90, 0.97, 1.06) * 0.95, 0.0);
    sky = sky * (1.0 - cF.a) + fL;
    // thin veils of stratus over the far deck and just above it: long faint streaks, drifting between the far and the
    // middle layers' rates (soft, moonlit, never more than a breath of white)
    {
      float vy = y + uSeaSettle.y * settle - hzY;            // 0 at the horizon glow's line
      float env = smoothstep(-0.05, 0.0, vy) * (1.0 - smoothstep(0.03, 0.16, vy));
      if (env > 0.0) {
        vec2 vq = vec2((ref.x - uVeil) * 16.0 / 9.0 * 1.6, y * 34.0);
        float wq = fbm4(vq * vec2(0.6, 0.5) + vec2(3.1, 7.7));
        float st = fbm4(vq + vec2(0.0, 2.2 * (wq - 0.5)));
        float va = smoothstep(0.52, 0.80, st) * env * 0.30;
        vec3 veilC = mix(sky * 1.8, S(112.0, 132.0, 176.0), 0.55);
        sky = mix(sky, veilC, va);
      }
    }
    for (int k = 0; k < 2; k++) {
      vec4 L = k == 0 ? uSeaM : uSeaN;
      vec2 sp = seaPoint(L, ref, (k == 0 ? uSeaSettle.y : uSeaSettle.z) * settle);
      // breathing: a pixel or two of slowly evolving displacement, in the cloud's own coordinates (it travels with it)
      vec2 bq = vec2(sp.x * L.z * 9.0, sp.y * 3.0) + float(k) * 3.7;
      sp += (vec2(vnoise(bq + vec2(0.0, t * 0.012)), vnoise(bq + vec2(5.2, 1.3) + vec2(t * 0.010, 0.0))) - 0.5)
            * vec2(0.0007 / L.z, 0.0012 / L.y);
      vec4 c = k == 0 ? seaGrad(tSeaM, sp) : seaGrad(tSeaN, sp);
      vec3 pm = toLinear(c.rgb);
      // the faint warm light on a few crowns comes and goes by a few per cent, place by place
      vec3 F = pm / max(c.a, 1e-3);
      float warm = clamp((sqrt(F.r) - sqrt(F.b)) * 3.0, 0.0, 1.0);
      pm *= 1.0 + 0.05 * warm * smoothstep(0.04, 0.20, luma(F)) * sin(t * 0.07 + sp.x * L.z * 4.0 + sp.y * 2.0);
      sky = sky * (1.0 - c.a) + pm;
    }
  }

  vec3 o = toSrgb(sky);
  o += (hash12(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 255.0;
  outColor = vec4(o, 1.0);
}`;

// ------------------------------------------------------------------ the stars (catalogue points)
const STAR_VERT = /* glsl */`
in vec3 dir;                   // unit vector, view frame at rest
in vec2 mc;                    // magnitude, colour index (B-V)
out vec3 vColor;
out float vSigma, vSize, vSpike;
uniform mat3 uRot;
uniform vec2 uTan;
uniform vec4 uRef;
uniform vec2 uRes;
uniform float uDpr, uTime, uStarsIn;
${STRIP_GLSL}
// (the cloud sea: a star behind it is hidden by its alpha)
uniform float uHasStrip, uIn;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 bv2rgb(float bv) {
  // a soft blackbody tint: blue-white (-0.3) … white (0.6) … warm (1.5+), desaturated
  float t = clamp((bv + 0.3) / 2.0, 0.0, 1.0);
  vec3 c = mix(vec3(0.72, 0.81, 1.0), vec3(1.0, 0.97, 0.92), smoothstep(0.0, 0.45, t));
  return mix(c, vec3(1.0, 0.80, 0.62), smoothstep(0.45, 1.0, t));
}
void main() {
  vec3 d = uRot * dir;
  if (d.z <= 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  vec2 n = vec2(d.x / d.z / uTan.x, d.y / d.z / uTan.y);    // ±1 at the 16:9 frame's edges
  vec2 ref = vec2(0.5 + 0.5 * n.x, 0.5 - 0.5 * n.y);
  vec2 w = vec2(uRef.x + ref.x * uRef.z, uRef.y + ref.y * uRef.w);
  gl_Position = vec4(w.x * 2.0 - 1.0, 1.0 - 2.0 * w.y, 0.0, 1.0);
  float mag = mc.x, bv = mc.y;
  float id = float(gl_VertexID);
  float f = pow(10.0, -0.4 * (mag - 1.0));                  // flux, 1 at magnitude 1
  float I = clamp(0.70 * pow(f, 0.5), 0.0, 1.5);             // perceptual (2026-12-03: "some more sharper stars")
  I *= 1.0 - 0.80 * smoothstep(4.6, 7.6, mag);               // the faintest only as a fine dust (35: a clean sky)
  // extinction toward the cloud line (thicker air), and the stars come out on the way in
  float ext = 1.0 - smoothstep(0.50, 0.68, ref.y);
  float air = smoothstep(0.15, 0.62, ref.y);                // 0 high up, 1 low over the clouds
  // scintillation: each star its own two rates; gentle high up, more low down; only the brighter ones show it
  float r1 = 0.9 + 2.6 * h1(id * 1.7), r2 = 2.3 + 3.1 * h1(id * 3.1), ph = 6.2832 * h1(id * 5.3);
  float tw = (0.06 + 0.20 * air) * smoothstep(0.05, 0.35, I);
  float k = 1.0 + tw * (0.6 * sin(uTime * r1 + ph) + 0.4 * sin(uTime * r2 + ph * 1.7));
  // now and then a bright star glints: a soft rise and fall over ~2 s, each every 50–150 s
  float P = 50.0 + 100.0 * h1(id * 7.9);
  float g = pow(max(0.0, sin(6.2832 * (uTime / P) + ph * 3.0)), 220.0) * step(mag, 4.2);
  k += 0.65 * g;
  vec3 col = bv2rgb(bv);
  // low down, the brightest flicker a touch in colour too (atmospheric dispersion), very slight
  col *= 1.0 + 0.05 * air * smoothstep(0.4, 1.0, I) * vec3(sin(uTime * r2 * 1.3 + ph), sin(uTime * r2 * 1.1 + ph + 2.0), sin(uTime * r2 * 0.9 + ph + 4.0));
  // behind the clouds: hidden by the strip's alpha where the star lies (the strip as the night pass reads it)
  float cover = 0.0;
  if (uHasStrip > 0.5) {
    float settle = 1.0 - smoothstep(0.5, 1.0, uIn); settle *= settle;
    float aF = seaAlphaLod(tSeaF, seaPoint(uSeaF, ref, uSeaSettle.x * settle));
    float aM = seaAlphaLod(tSeaM, seaPoint(uSeaM, ref, uSeaSettle.y * settle));
    float aN = seaAlphaLod(tSeaN, seaPoint(uSeaN, ref, uSeaSettle.z * settle));
    cover = 1.0 - (1.0 - aF) * (1.0 - aM) * (1.0 - aN);
  }
  vColor = col * I * k * ext * uStarsIn * (1.0 - cover);
  float scale = clamp(uRes.y / uDpr / 900.0, 0.8, 1.4) / max(uRef.w, 0.75);
  // (v11t, owner: the stars "really high quality": crisp points, about a pixel across, not soft discs)
  vSigma = (0.34 + 0.30 * clamp(pow(f, 0.28), 0.0, 1.6)) * clamp(scale, 0.9, 1.25) * uDpr;   // device px
  // the few brightest: four faint, fine diffraction spikes (a lens's, not a cartoon's)
  vSpike = smoothstep(2.6, 0.4, mag) * ext * (1.0 - cover);
  vSize = max(ceil(vSigma * 7.0) + 1.0, vSpike > 0.01 ? ceil(26.0 * clamp(scale, 0.9, 1.25) * uDpr) : 0.0);
  gl_PointSize = vSize;
}`;
const STAR_FRAG = /* glsl */`
precision highp float;
in vec3 vColor;
in float vSigma, vSize, vSpike;
out vec4 outColor;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * vSize;
  float r2 = dot(p, p);
  float core = exp(-r2 / (2.0 * vSigma * vSigma));
  // a small natural glow under the brightest (tiny: never a halo)
  float glow = 0.05 * exp(-r2 / (2.0 * 9.0 * vSigma * vSigma));
  vec3 c = vColor * (core + glow * smoothstep(0.6, 1.2, max(vColor.r, vColor.b)));
  if (vSpike > 0.01) {
    float w2 = 2.0 * (0.45 * vSigma) * (0.45 * vSigma);
    float L = 0.5 * vSize;
    float sp = exp(-p.y * p.y / w2) * pow(max(0.0, 1.0 - abs(p.x) / L), 2.2) + exp(-p.x * p.x / w2) * pow(max(0.0, 1.0 - abs(p.y) / L), 2.2);
    c += vColor * sp * 0.22 * vSpike;
  }
  // display-space light (additive over the sky's sRGB): a perceptual encode of the linear intensity
  outColor = vec4(pow(c, vec3(1.0 / 2.2)) * 0.95, 1.0);
}`;

// ------------------------------------------------------------------ the way in / out: a wall of cloud
const VEIL_FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 outColor;
${COMMON}
uniform sampler2D tCove;
uniform float uHasCove, uIn, uOut;
// inside a cloud: soft billows, domain-warped (no photograph magnified: nothing to go soft or streak)
float billow(vec2 p, float flow) {
  vec2 w = vec2(fbm4(p * 0.8 + vec2(1.7, 9.2) + vec2(0.0, flow * 0.5)), fbm4(p * 0.8 + vec2(8.3, 2.8) - vec2(flow * 0.2, 0.0)));
  return fbm4(p + 1.6 * (w - 0.5) + vec2(0.0, flow));
}
void main() {
  vec2 ref = refOf(vUv);
  float t = uTime, tIn = clamp(uIn, 0.0, 1.0);
  vec2 q = vec2(ref.x * 16.0 / 9.0, ref.y);
  // the wall's front (reference y): rises from below over the view (the way in, its first part; the way out)
  float rise = uOut > 0.0 ? ease(uOut) : ease(tIn / 0.40);
  float y0 = mix(1.30, -0.40, rise);
  // while it passes, the cloud flows upward through the frame: inside it, billows go by (never a held frame)
  float flow = (uOut > 0.0 ? uOut : tIn) * 2.4;
  vec2 p = q * vec2(1.5, 2.1);
  float n = billow(p, flow);
  float n2 = fbm4(p * 2.6 + vec2(4.1, 1.3) + vec2(0.0, flow * 1.6));
  // its front is a row of rounded heads (the billows' own tops), not a line
  float heads = 0.16 * (billow(vec2(q.x * 1.8, 0.0), flow * 0.3) - 0.5) + 0.05 * (n2 - 0.5);
  float below = ref.y - (y0 + heads);
  float na = smoothstep(-0.015, 0.11, below);
  // colour: the night's indigo inside, lavender where the billows face the light, warm along the heads
  vec3 deep = S(36.0, 40.0, 70.0), lit = S(104.0, 92.0, 126.0), crown = S(184.0, 136.0, 138.0);
  float tone = smoothstep(0.30, 0.78, 0.7 * n + 0.3 * n2);
  vec3 c = mix(deep, lit, tone);
  float rim = exp(-max(below, 0.0) / 0.045) * smoothstep(0.35, 0.75, n);
  c = mix(c, crown, 0.55 * rim);
  if (uOut <= 0.0 && tIn > 0.46) {
    // it thins away: from the top first, its dark hollows before its lit billows
    float clear = ease((tIn - 0.46) / 0.54);
    float lift = mix(-0.35, 1.55, clear);
    float v = ref.y + 0.40 * (tone - 0.45) + 0.18 * (n2 - 0.5);
    na *= smoothstep(lift - 0.16, lift + 0.16, v);
  }
  // beneath the wall: the cove until the wall has closed over it (then the night shows through: alpha)
  vec3 under = vec3(0.0); float ua = 0.0;
  if (uHasCove > 0.5 && tIn < 0.46 && uOut <= 0.0) { under = texture(tCove, vUv).rgb; ua = 1.0 - smoothstep(0.40, 0.46, tIn); }
  vec3 lin = mix(under, c, na);
  float a = na + ua * (1.0 - na);
  vec3 o = toSrgb(lin / max(a, 1e-4)) + (hash12(gl_FragCoord.xy + fract(t) * 53.0) - 0.5) / 255.0;
  outColor = vec4(o * a, a);
}`;

let S = null;

function quad(THREE, mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  return m;
}

async function loadStars(THREE) {
  const r = await fetch(BASE + 'stars.bin');
  if (!r.ok) throw new Error('stars.bin ' + r.status);
  const buf = await r.arrayBuffer();
  const dv = new DataView(buf);
  const n = dv.getUint32(4, true);
  const rec = new Int16Array(buf, 8, n * 5);
  const u16 = new Uint16Array(buf, 8, n * 5);
  const dir = new Float32Array(n * 3), mc = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    dir[i * 3] = rec[i * 5] / 32767; dir[i * 3 + 1] = rec[i * 5 + 1] / 32767; dir[i * 3 + 2] = rec[i * 5 + 2] / 32767;
    mc[i * 2] = u16[i * 5 + 3] / 1000 - 2.0; mc[i * 2 + 1] = u16[i * 5 + 4] / 10000 - 0.5;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('mc', new THREE.BufferAttribute(mc, 2));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));   // (unused; three wants one)
  return g;
}

async function build(ctx) {
  const { THREE } = ctx;
  const scene = new THREE.Scene();
  const veilScene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // the night's sky and galaxy (pass 1's), the cloud sea (three photographic strips)
  let meta = null, skyTex = null, galaxy = null, starGeo = null, sea = null;
  try {
    [skyTex, galaxy] = await Promise.all([PAINTED.sky, PAINTED.galaxy].map((u) => loadTexture(BASE + u, { repeat: false })));
    skyTex.wrapS = skyTex.wrapT = THREE.ClampToEdgeWrapping;
    skyTex.generateMipmaps = false; skyTex.minFilter = THREE.LinearFilter;
    galaxy.wrapS = galaxy.wrapT = THREE.ClampToEdgeWrapping;   // (its canvas fades to black well inside its border)
    skyTex.needsUpdate = galaxy.needsUpdate = true;
  } catch (err) { console.warn('[experience] sky failed to load; the night alone', err); skyTex = galaxy = null; }
  try {
    meta = (await (await fetch(BASE + SEA.meta)).json()).layers;
    // (a layer made with a source that is not openly licensed would live in assets/private/: meta.src)
    const tex = await Promise.all(SEA.layers.map((k) => loadTexture(meta[k].src || BASE + 'cloudsea/' + meta[k].file, { repeat: false })));
    sea = {};
    SEA.layers.forEach((k, i) => {
      const st = tex[i];
      st.wrapS = THREE.RepeatWrapping; st.wrapT = THREE.ClampToEdgeWrapping;   // (one period per texture width)
      st.premultiplyAlpha = false;                                             // (stored premultiplied already)
      st.needsUpdate = true;
      sea[k] = st;
    });
  } catch (err) { console.warn('[experience] cloud sea failed to load; the night alone', err); meta = sea = null; }
  try { starGeo = await loadStars(THREE); } catch (err) { console.warn('[experience] stars failed to load', err); }
  const ref = new THREE.Vector4(0, 0, 1, 1), res = new THREE.Vector2(1, 1);
  const shared = { uRef: { value: ref }, uRes: { value: res }, uDpr: { value: 1 }, uTime: { value: START_T } };
  // the strip (shared by the night pass, which draws it, and the stars, which it hides): top, height, period, drift
  const layerU = (k) => new THREE.Vector4(meta ? meta[k].top : 0, meta ? meta[k].height : 1, meta ? meta[k].period : 1, 0);
  const stripU = {
    tSeaF: { value: sea && sea.far }, tSeaM: { value: sea && sea.mid }, tSeaN: { value: sea && sea.near },
    uSeaF: { value: layerU('far') }, uSeaM: { value: layerU('mid') }, uSeaN: { value: layerU('near') },
    uSeaSettle: { value: new THREE.Vector3(SEA_SETTLE.far, SEA_SETTLE.mid, SEA_SETTLE.near) },
    uHasStrip: { value: sea && meta ? 1 : 0 }, uIn: { value: 1 },
  };
  const tan = new THREE.Vector2(TAN_H, TAN_V);
  const rot = new THREE.Matrix3(), rotT = new THREE.Matrix3();

  const sky = new THREE.ShaderMaterial({
    name: 'experience.sky', glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: SKY_FRAG,
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      ...shared, ...stripU, tGalaxy: { value: galaxy }, uHasGalaxy: { value: galaxy ? 1 : 0 }, uStarsIn: { value: 1 },
      tSky: { value: skyTex }, uHasSky: { value: skyTex ? 1 : 0 },
      uRotT: { value: rotT }, uTan: { value: tan }, uGal: { value: new THREE.Vector4(...GALAXY) },
      uMeteor: { value: new THREE.Vector4(0, 0, 0, -1) }, uMeteorLen: { value: 0.12 }, uVeil: { value: 0 },
    },
  });
  const skyMesh = quad(THREE, sky); skyMesh.renderOrder = 0; scene.add(skyMesh);

  let starMat = null;
  if (starGeo) {
    starMat = new THREE.ShaderMaterial({
      name: 'experience.stars', glslVersion: THREE.GLSL3, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
      depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      uniforms: { ...shared, ...stripU, uRot: { value: rot }, uTan: { value: tan }, uStarsIn: { value: 1 } },
    });
    const pts = new THREE.Points(starGeo, starMat);
    pts.frustumCulled = false; pts.renderOrder = 1;
    scene.add(pts);
  }

  const veilMat = new THREE.ShaderMaterial({
    name: 'experience.veil', glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: VEIL_FRAG,
    depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    uniforms: { ...shared, tCove: { value: null }, uHasCove: { value: 0 }, uIn: { value: 1 }, uOut: { value: 0 } },
  });
  const vm = quad(THREE, veilMat); vm.renderOrder = 3; veilScene.add(vm);
  const axis = new THREE.Vector3(...POLE).normalize();
  return { THREE, scene, veilScene, cam, sky, starMat, veilMat, shared, stripU, seaMeta: meta, rot, rotT, axis, m4: new THREE.Matrix4(),
    t: START_T, lastT: null, tIn: 1, inFrom: 1, t0: 0, leaving: 0, out: 0, hold: false,
    meteorAt: START_T + 70, meteor: null };
}

function syncView(ctx) {
  const v = ctx.env.view || {}, sh = S.shared;
  sh.uRes.value.set(ctx.size.bufferWidth, ctx.size.bufferHeight);
  sh.uDpr.value = ctx.size.bufferWidth / Math.max(1, ctx.size.width);
  const rr = v.refRect;
  if (rr && rr.w > 0) sh.uRef.value.set(rr.x, rr.y, rr.w, rr.h); else sh.uRef.value.set(0, 0, 1, 1);
}

const h1 = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

function update(ctx) {
  const t = S.t;
  S.shared.uTime.value = t;
  // the sky's slow turn
  const th = ROT_AMP * Math.sin((2 * Math.PI * t) / ROT_T);
  S.m4.makeRotationAxis(S.axis, th);
  S.rot.setFromMatrix4(S.m4);
  S.rotT.copy(S.rot).transpose();
  const starsIn = smooth(0.74, 1.0, S.tIn);
  S.sky.uniforms.uStarsIn.value = starsIn;
  if (S.starMat) S.starMat.uniforms.uStarsIn.value = starsIn;
  // the clouds' slide to the right: each layer at its own rate (the far belt slowest: parallax), wandering gently,
  // kept modulo its period (each strip is seamless all round); at the night's opening time (START_T) each at its
  // opening offset
  if (S.seaMeta) {
    for (const [k, u] of [['far', S.stripU.uSeaF], ['mid', S.stripU.uSeaM], ['near', S.stripU.uSeaN]]) {
      const m = S.seaMeta[k], su = u.value, x = (m.x0 != null ? m.x0 : SEA_X0[k]) + m.drift * DRIFT * seaTravel(k, t);
      su.w = x - su.z * Math.floor(x / su.z);
    }
    S.sky.uniforms.uVeil.value = 0.7 * DRIFT * seaTravel('mid', t);
  }
  S.stripU.uIn.value = S.tIn;
  // a rare faint meteor: every 2–5 minutes, high in the sky, ~0.7 s
  const mu = S.sky.uniforms.uMeteor.value;
  if (!ctx.still && S.tIn >= 1 && t >= S.meteorAt && !S.meteor) {
    const k = Math.floor(S.meteorAt);
    S.meteor = { t0: t, x: 0.15 + 0.7 * h1(k), y: 0.13 + 0.18 * h1(k + 1), ang: (0.35 + 0.5 * h1(k + 2)) * (h1(k + 3) < 0.5 ? 1 : -1) + (h1(k + 3) < 0.5 ? 0 : Math.PI), dur: 0.6 + 0.4 * h1(k + 4) };
    S.meteorAt = t + 120 + 180 * h1(k + 5);
  }
  if (S.meteor) {
    const ph = (t - S.meteor.t0) / S.meteor.dur;
    if (ph > 1 || ph < 0) { S.meteor = null; mu.w = -1; } else mu.set(S.meteor.x, S.meteor.y, S.meteor.ang, ph);
  } else mu.w = -1;
  if (S.veilMat) { S.veilMat.uniforms.uIn.value = S.tIn; S.veilMat.uniforms.uOut.value = S.out; }
}
// the integral of the speed factor from START_T to t (seconds): base + a1 sin(w1 t + p1) + a2 sin(w2 t + p2), per layer
const SWAY_W = { far: [2 * Math.PI / 53, 2 * Math.PI / 29], mid: [2 * Math.PI / 41, 2 * Math.PI / 23], near: [2 * Math.PI / 37, 2 * Math.PI / 19] };
const SWAY_P = { far: [0.4, 2.1], mid: [1.9, 0.7], near: [3.1, 4.4] };
function seaTravel(k, t) {
  const [w1, w2] = SWAY_W[k], [p1, p2] = SWAY_P[k], s = SEA_SWAY;
  const F = (x) => s.base * x - (s.a1 / w1) * Math.cos(w1 * x + p1) - (s.a2 / w2) * Math.cos(w2 * x + p2);
  return F(t) - F(START_T);
}
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

function render(ctx) {
  update(ctx);
  ctx.renderToScreen(S.scene, S.cam);
  if (S.veilMat && (S.tIn < 1 || S.out > 0)) ctx.renderToScreen(S.veilScene, S.cam, { clear: false });
}

export default {
  section: 'experience',
  kind: 'overlay',
  cove: 'paused',
  duration: DURATION_IN,
  veil: 0,
  // v11 Part V (owner: "those transition clouds could be more beautiful in the transition to Contact and to
  // Experience"): the way in is the shared GL cloud veil in its moonlit 'rise' style (js/worlds/transitions.js
  // CLOUD_STYLES.experience: the cloud rises over the frame, then sinks below as the night opens from the top).
  // The world is entered at rest beneath it (ctx.instant); its own staged veil below stays for a world without it.
  entrance: 'clouds',
  async load(ctx) {
    if (!ctx.renderer || !ctx.THREE) throw new Error('no renderer');
    if (!S) {
      S = await build(ctx);
      try { ctx.renderer.compile(S.scene, S.cam); ctx.renderer.compile(S.veilScene, S.cam); } catch { /* compiled on first use */ }
    }
  },
  enter(ctx) {
    if (!S) return;
    const cove = ctx.fromCove ? ctx.coveTexture() : null;
    if (S.veilMat) { S.veilMat.uniforms.tCove.value = cove; S.veilMat.uniforms.uHasCove.value = cove ? 1 : 0; }
    S.tIn = ctx.still || ctx.instant ? 1 : cove ? 0 : IN_FROM_MIST;
    S.inFrom = S.tIn;
    S.t0 = performance.now();
    S.lastT = null;
    S.leaving = 0; S.out = 0;
    syncView(ctx);
    ctx.env.worldLum = 'blue';
    ctx.def.duration = DURATION_OUT;
    ctx.def.veil = VEIL_OUT;
    ctx.def.veilColor = VEIL_COLOR;
    if (ctx.canDraw) render(ctx);
  },
  frame(dt, t, ctx) {
    if (!S) return;
    // the night's own clock: advances with the shared one (frozen under ?freeze), held under reduced motion
    const adv = S.lastT == null || t === S.lastT ? 0 : Math.max(0, Math.min(0.1, dt));
    S.lastT = t;
    if (!ctx.still) S.t += adv;
    if (!S.hold) {
      if (S.tIn < 1) S.tIn = ctx.still ? 1 : Math.min(1, S.inFrom + (performance.now() - S.t0) / 1000 / IN_SECONDS);
      if (S.leaving) S.out = Math.min(1, (performance.now() - S.leaving) / LEAVE_MS);
    }
    if (ctx.canDraw) render(ctx);
  },
  /** the way out, while this world still renders (worlds.js awaits it before capturing the frame) */
  leave(ctx) {
    if (!S || ctx.still) return Promise.resolve();
    S.leaving = performance.now();
    return new Promise((r) => setTimeout(r, LEAVE_MS + 40));
  },
  resize(ctx) { if (S) syncView(ctx); },
  exit(ctx) {
    if (ctx.env.worldLum === 'blue') delete ctx.env.worldLum;
    if (S) {
      if (S.veilMat) { S.veilMat.uniforms.tCove.value = null; S.veilMat.uniforms.uHasCove.value = 0; }
      S.leaving = 0; S.out = 0; S.hold = false;
    }
    ctx.def.duration = DURATION_IN;
    ctx.def.veil = 0;
  },
  /** dev: the built world (S.t is the night's clock, settable to test the motion; S.tIn the way in and
   *  S.out the way out, frozen at what you set while S.hold is true; S.meteorAt = S.t forces a meteor) */
  get debug() { return S; },
};
