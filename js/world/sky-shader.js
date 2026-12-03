// ─────────────────────────────────────────────────────────────────────────────
//  Sky dome shaders (used by sky.js). Output: linear HDR radiance (three's conditional tone-mapping /
//  colour-space chunks at the end are no-ops while post renders into its HDR target).
//
//  Everything is a function of the view direction only, so the dome sits at infinity (clip z = w)
//  and is exact for the main camera, the water's reflection camera and the environment cube alike.
//  Back to front: authored gradient (zenith → horizon, warmer toward the sun / moon azimuth, with a pale
//  transition band toward the sun so a sunset sky runs orange → cream → blue instead of mixing into
//  mauve) → the anti-twilight arch (earth shadow + Belt of Venus, dawn / blue hour) → forward-scatter glow
//  (a wide aerosol lobe in the haze colour + a tight pale aureole) → stars (power-law magnitudes, washed
//  out near the moon and in the low haze) → moon (NASA LRO albedo, ADDED to the sky in front of it, so a
//  fading daytime moon is a pale disc and never a dark hole) → sun → clouds (premultiplied, from the cloud
//  cache, looked up by direction in the cache's virtual frustum, cross-faded between the last two passes)
//  → the horizon haze band, which at elevation 0 is EXACTLY env.atmosphere's aerial-perspective colour
//  mix(atmoColor, atmoSunColor, max(dot(v, hazeDir), 0)^lobePower), so post's hazed far sea / headlands
//  meet the sky without a seam → at dawn and in the blue hour a thin warm line on the horizon (uDawnLine),
//  stronger toward the sun's azimuth (v7: peach before sunrise, the residual band after sunset).
//  uEnvMode = 1 (environment cube): no stars / discs, the land behind the cove masks the sky behind the
//  camera, the lower hemisphere fades to the ground-bounce radiance, everything × uEnvScale.
//  uSide = 1 (the water's reflection pass) and uEnvMode = 1: the low sky is desaturated toward a cool tint by
//  uReflTint.a (the palette's reflDesat; dawn only), so the Belt of Venus does not wash the bay or the shade.
// ─────────────────────────────────────────────────────────────────────────────
import { DITHER } from '../lib/glsl.js';
import { COVE_SKY_V2 } from './sky-flags.js';

export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  // Direction only (w = 0): no translation, so the dome sits at infinity around any camera.
  vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 0.0);
  clip.z = clip.w * 0.99999; // on the far plane, behind everything, whatever camera.far is
  gl_Position = clip;
}
`;

export const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uZenith, uHorizon, uHorizonSun, uSkyMid;
uniform float uMidAmount, uSunwardPow;
uniform vec3 uAtmoColor, uAtmoSunColor;
uniform float uHazePow;          // env.atmosphere.lobePower
uniform vec3 uBelt, uEarthShadow;
uniform float uBeltAmount, uShadowAmount, uHazeHeight;
uniform vec3 uSunDir, uMoonDir, uHazeDir;
uniform vec3 uSunDisc, uMoonDisc, uGlowColor, uAureoleColor, uMoonGlowColor;
uniform float uSunGlow, uMoonGlow, uSunSize, uMoonSize, uStars;
uniform sampler2D uMoonTex;
uniform sampler2D uCloudA, uCloudB;
uniform float uCloudMix, uCloudOn;
uniform vec3 uCRight, uCUp, uCFwd;
uniform vec2 uCTan;
uniform vec2 uCTexel;           // 1 / cloud-cache size
uniform float uEnvMode, uEnvScale;
uniform vec3 uEnvGround;        // radiance of the sand / sea below the horizon
uniform vec3 uEnvLand;          // radiance of the land and cliffs behind the cove
uniform float uSide;            // 1 while the water's reflection pass draws the dome
uniform vec4 uReflTint;         // rgb: cool tint (unit luminance), a: low-sky desaturation in reflections / IBL
uniform vec3 uDawnLine;         // the thin warm line on the horizon before sunrise (radiance)
uniform float uLineAmount;      // its strength (dawn and the blue hour)
uniform float uLineHeight;      // its e-folding height (rad): 0.016 the blue hour's line, 0.05 dawn's band

varying vec3 vDir;

#define PI 3.14159265

${DITHER}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float hgPhase(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * mu, 1e-5), 1.5); }
// NaN / Inf test on the bits (the D3D shader compiler may drop isnan() under its fast-math assumptions)
bool nonFinite(vec4 v) { return any(equal(floatBitsToUint(v) & uvec4(0x7f800000u), uvec4(0x7f800000u))); }

// The aerial-perspective colour along a view ray (env.atmosphere; post uses the same formula).
vec3 hazeColor(vec3 d) {
  return mix(uAtmoColor, uAtmoSunColor, pow(max(dot(d, uHazeDir), 0.0), uHazePow));
}

// ---------------------------------------------------------------- stars
// One candidate per occupied cell of a 3D grid the sphere passes through, ~1.3 px. Fluxes follow the real
// count-per-magnitude law (≈ ×3 more stars per magnitude, N(>F) ∝ F^-1.2): most are at the threshold of
// visibility, a handful are bright. Colour temperatures from blue-white to pale amber.
vec3 starLayer(vec3 d, float scale, float keep, float px) {
  vec3 p = d * scale, cell = floor(p), h = hash33(cell);
  if (h.x > keep) return vec3(0.0);
  vec3 off = p - (cell + 0.3 + 0.4 * hash33(cell + 19.19));
  off -= d * dot(off, d);
  float w = 0.65 * px * scale;
  float b = exp(-dot(off, off) / (w * w));
  float flux = min(pow(max(h.y, 0.003), -0.84), 40.0);
  // scintillation: slow and slight overhead, stronger through the thick air near the horizon
  float twinkle = 1.0 + (0.12 + 0.25 * (1.0 - smoothstep(0.1, 0.5, d.y))) * sin(uTime * (0.9 + 3.0 * h.z) + h.y * 40.0);
  vec3 tint = mix(vec3(0.76, 0.85, 1.0), vec3(1.0, 0.9, 0.78), h.z);
  return tint * b * flux * twinkle;
}

// (v11n Part S, the owner: "add those stars and stuff" as in Notes; the Notes sky's approach, js/worlds/notes-scene.js
// starLayer, carried to the dome) crisp points measured in SCREEN pixels: one candidate per cell of a 3D grid on the
// sphere, its radius set by its brightness (0.3 px .. ~1 px: at most ~2 px across), its edge one pixel soft; mostly
// faint, a few bright; never a blurred texture.
float starPoint(vec3 d, float scale, float keep, float px, float sizeK, float seed) {
  vec3 p = d * scale, cell = floor(p), h = hash33(cell + seed);
  if (h.x > keep) return 0.0;
  vec3 off = p - (cell + 0.25 + 0.5 * hash33(cell + seed + 19.19));
  off -= d * dot(off, d);
  float dpx = length(off) / (scale * px);                  // screen px from the star's centre
  float b = h.y * h.y * h.y;
  float rad = 0.32 + sizeK * b;
  return (1.0 - smoothstep(rad - 0.5, rad + 0.5, dpx)) * (0.22 + 0.78 * b);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash33(i).x, b = hash33(i + vec3(1, 0, 0)).x, c = hash33(i + vec3(0, 1, 0)).x, e = hash33(i + vec3(1, 1, 0)).x;
  float a2 = hash33(i + vec3(0, 0, 1)).x, b2 = hash33(i + vec3(1, 0, 1)).x, c2 = hash33(i + vec3(0, 1, 1)).x, e2 = hash33(i + vec3(1, 1, 1)).x;
  return mix(mix(mix(a, b, f.x), mix(c, e, f.x), f.y), mix(mix(a2, b2, f.x), mix(c2, e2, f.x), f.y), f.z);
}
// the Milky Way's band: a great circle crossing the opening diagonally (high on the left to low on the right)
#define V2 ${COVE_SKY_V2 ? 1 : 0}
#if V2
// (final review: the band across the UPPER sky: through az -45 deg el 24 and az 45 deg el 30, very faint)
const vec3 MW_N = vec3(0.0755, 0.808, 0.5843);
#else
const vec3 MW_N = vec3(0.607, 0.6843, 0.4042);
#endif

// ---------------------------------------------------------------- discs
vec2 discCoords(vec3 d, vec3 c, float size) {
  vec3 right = normalize(cross(c, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, c);
  return vec2(dot(d, right), dot(d, up)) / size;
}
// Moon: the near-side albedo (NASA SVS CGI Moon Kit / LRO), full phase, slight limb darkening.
// rgb = its radiance, a = disc coverage (it hides the stars behind it).
vec4 moonDisc(vec3 d, float px) {
  if (dot(d, uMoonDir) < 0.999 || uMoonDisc.b <= 0.0) return vec4(0.0);
  vec2 q = discCoords(d, uMoonDir, uMoonSize);
  float r = length(q), aa = 1.2 * px / uMoonSize;
  float disc = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * smoothstep(-0.0005, 0.0015, d.y);
  if (disc <= 0.0) return vec4(0.0);
  float albedo = texture2D(uMoonTex, q * 0.5 + 0.5).r;
  float z = sqrt(max(1.0 - r * r, 0.0));
  return vec4(uMoonDisc * (0.25 + 0.85 * albedo) * mix(0.82, 1.0, pow(z, 0.5)), disc);
}
vec3 sunDisc(vec3 d, float px) {
  if (dot(d, uSunDir) < 0.999 || uSunDisc.r <= 0.0) return vec3(0.0);
  vec2 q = discCoords(d, uSunDir, uSunSize);
  q.y *= 1.0 + 0.22 * (1.0 - smoothstep(0.0, 0.06, uSunDir.y)); // refraction squash near the sea
  float r = length(q), aa = 1.2 * px / uSunSize;
  float disc = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)) * smoothstep(-0.0005, 0.0015, d.y);
  float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 limb = mix(vec3(0.82, 0.58, 0.4), vec3(1.0), pow(z, 0.5));
  return uSunDisc * limb * disc;
}

// ---------------------------------------------------------------- clouds (cache lookup)
vec4 clouds(vec3 d) {
  if (uCloudOn < 0.5) return vec4(0.0);
  float z = dot(d, uCFwd);
  if (z <= 0.05) return vec4(0.0);
  vec2 ndc = vec2(dot(d, uCRight), dot(d, uCUp)) / (z * uCTan);
  float edge = 1.0 - smoothstep(0.94, 1.0, max(abs(ndc.x), abs(ndc.y)));
  if (edge <= 0.0) return vec4(0.0);
  vec2 uv = ndc * 0.5 + 0.5;
  // (v7) one bilinear tap: the cache is at full resolution and has no march grain to hide, so the photo's
  // edges stay crisp (the v6 3×3 tent softened them)
  vec4 c = texture2D(uCloudB, uv);
  if (uCloudMix < 0.999) c = mix(texture2D(uCloudA, uv), c, uCloudMix);
  // (a non-finite texel must never reach the frame or the environment cube: PMREM would spread it over the
  // whole IBL and the scene goes black)
  if (nonFinite(c)) return vec4(0.0);
  return c * edge;
}

void main() {
  vec3 d = normalize(vDir);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float e = max(el, 0.0);
  float px = length(fwidth(d)); // angular size of a pixel (uniform control flow here)

  // ---- gradient: sunward-warm horizon light over the lowest ~20°, zenith blue above
  vec2 dh = normalize(d.xz + vec2(1e-6, 0.0));
  float cosAz = dot(dh, normalize(uHazeDir.xz + vec2(1e-6, 0.0)));
  // (max: a dot product of unit vectors can land a hair below −1, and pow() of a negative base is NaN)
  float sunward = pow(max(0.5 + 0.5 * cosAz, 0.0), uSunwardPow);
  vec3 hor = mix(uHorizon, uHorizonSun, sunward * (1.0 - smoothstep(0.0, 0.4, e)));
  float t = exp(-e / 0.24);
  vec3 col = mix(sqrt(uZenith), sqrt(hor), t);
  col *= col;
  // (v7) where the warm horizon light meets the blue above, a real sky passes through a pale, cream-gold zone
  // instead of the mauve an orange → blue mix gives: the crossover takes the mid band's hue at its own value
  float cross = 4.0 * t * (1.0 - t) * uMidAmount * mix(0.4, 1.0, sunward);
  float cl0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, uSkyMid * (cl0 / max(dot(uSkyMid, vec3(0.2126, 0.7152, 0.0722)), 1e-6)), clamp(cross * 1.4, 0.0, 0.85));
  // the pale transition band (≈ 4–20°), strongest toward the sun: a real sunset sky turns cream and then
  // pale blue between the warm horizon and the blue above; a straight orange → blue mix reads as mauve
  float me = (e - 0.17) / 0.10;
  float mid = uMidAmount * smoothstep(0.0, 0.07, e) * exp(-me * me) * mix(0.3, 1.0, sunward);
  col = mix(col, uSkyMid, mid);

  // ---- anti-twilight arch opposite the sun: the earth's shadow under the Belt of Venus
  vec2 sh = normalize(uSunDir.xz + vec2(1e-6, 0.0));
  float anti = pow(max(0.5 - 0.5 * dot(dh, sh), 0.0), 1.2);
  float be = (e - 0.15) / 0.075;
  float belt = exp(-be * be);
  float shadowBand = 1.0 - smoothstep(0.012, 0.08, e);
  col = mix(col, uBelt, uBeltAmount * anti * belt);
  col = mix(col, uEarthShadow, uShadowAmount * anti * shadowBand);

  // ---- forward scattering around the sun and moon (stronger through the low, dense air): a wide aerosol
  // lobe in the haze's sun colour and a tight, paler aureole
  float aerosol = 0.3 + 0.7 * exp(-e / 0.12);
  float muS = dot(d, uSunDir), muM = dot(d, uMoonDir);
  vec3 glowS = uSunGlow * (uGlowColor * 0.012 * hgPhase(muS, 0.76) * aerosol + uAureoleColor * 0.0025 * hgPhase(muS, 0.94));
  vec3 glowM = uMoonGlowColor * uMoonGlow * ((V2 > 0 ? 0.00052 : 0.0007) * hgPhase(muM, 0.8) * aerosol + 0.0011 * hgPhase(muM, 0.955) + 0.0003 * hgPhase(muM, 0.99)); // (v7: a soft atmospheric halo a few degrees wide, never a glow disc)
  vec4 cl = clouds(d);

  if (uEnvMode < 0.5) {
    vec4 m = moonDisc(d, px);
    if (uStars > 0.001 && d.y > 0.0) {
      // extinction: clouds and the moon's disc hide them; the moon washes out its quarter of the sky
      // (a full moon drowns the faint ones within ~25°); the thick air near the horizon dims them
      // (v7: a bright moon also thins the whole field a little — fewer stars when the moon is up)
      float moonUp = clamp(uMoonGlow * 1.2, 0.0, 1.0);
      float moonWash = smoothstep(0.82, 0.9985, muM) * moonUp;
      float ext0 = uStars * pow(1.0 - cl.a, 3.0) * (1.0 - m.a) * (1.0 - 0.92 * sqrt(moonWash)) * (1.0 - 0.3 * moonUp);
      // (v11n, Part N: "stars only where the sky is dark"): none in the brighter sky (the afterglow low on the right,
      // the moon's quarter, the haze over the horizon), judged by the sky's own value here against the zenith's
      float ext = ext0 * smoothstep(0.05, 0.35, d.y);
      float skyV = dot(col, vec3(0.2126, 0.7152, 0.0722)) / max(dot(uZenith, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
      float darkK = 1.0 - smoothstep(3.5, 8.0, skyV);   // (Part S: a little more of the sky, still none in the glow)
      ext *= darkK;
      // (Part S) the crisp stars reach a little lower (from ~1 deg, fewer in the thick air near the horizon)
      float extS = uStars * pow(1.0 - cl.a, 3.0) * (1.0 - m.a) * (1.0 - 0.7 * sqrt(moonWash)) * darkK * smoothstep(0.02, 0.2, d.y) * (0.45 + 0.55 * smoothstep(0.05, 0.3, d.y));
      // (v11n Part S) crisp screen-pixel stars as in Notes, denser in a faint Milky Way band whose glow is billowy
      // star clouds with dark lanes (all generated here, at the screen's resolution), valued against the zenith
      float zenL = dot(uZenith, vec3(0.2126, 0.7152, 0.0722));
      float bandD = dot(d, MW_N) / (V2 > 0 ? 0.13 : 0.17);
      float band = exp(-bandD * bandD);
      float mwK = 0.0;
      if (band > 0.02 && extS > 0.001) {
        float sc = 0.65 * vnoise3(d * 18.0 + 3.1) + 0.35 * vnoise3(d * 47.0 + 7.7);
        float lanes = smoothstep(0.52, 0.72, vnoise3(d * 9.0 + vec3(3.7, 1.3, 5.1)));
        mwK = band * max(0.0, sc - 0.25) * (1.0 - 0.75 * lanes);
        col += vec3(0.8, 0.78, 1.0) * zenL * (V2 > 0 ? 0.7 : 0.9) * mwK * extS;
      }
#if V2
      // (final review: "the stars are very sparse": the Notes field's density, a third faint layer)
      float st = starPoint(d, 85.0, 0.32 + 0.45 * mwK, px, 0.3, 0.0) * 0.42 + starPoint(d, 140.0, 0.18 + 0.35 * mwK, px, 0.2, 57.0) * 0.3
               + starPoint(d, 28.0, 0.45, px, 0.7, 101.0);
#else
      float st = starPoint(d, 70.0, 0.22 + 0.4 * mwK, px, 0.35, 0.0) * 0.45 + starPoint(d, 24.0, 0.36, px, 0.7, 101.0);
#endif
      // scintillation: a few % of a star's own light, slow, each star at its own phase (no blinking)
      float tw = 1.0 + 0.12 * sin(uTime * 1.3 + dot(floor(d * 70.0), vec3(12.9, 78.2, 37.7)));
      // (valued against the sky right behind each star, so they read in the brighter low sky too, fading out there)
      float skyHere = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), zenL);
      col += vec3(0.86, 0.9, 1.0) * mix(zenL * 12.0, skyHere * 4.5, 0.5) * st * tw * extS;
    }
    // the moon lies behind the air: its light is ADDED to the sky in front of it (a daytime moon is a
    // pale disc fading into the blue, never darker than the sky around it)
    col += m.rgb * m.a;
    col += sunDisc(d, px);
  }
  col += glowS + glowM;

  // ---- clouds (premultiplied), with a little of the sun's glow in front of them (haze between); the moon's
  // halo lights the thin night clouds round it rather than being blocked by them (v7: no dark cut-outs)
  col = col * (1.0 - cl.a) + cl.rgb + (glowS * 0.3 + glowM * 0.85) * cl.a;

  // ---- the horizon haze band = env.atmosphere's colour at elevation 0
  float band = exp(-e / max(uHazeHeight, 1e-3));
  col = mix(col, hazeColor(d), band);

  // ---- dawn: a thin, faint warm line right on the horizon (≈ 1° deep), a little stronger toward the side
  // the sun will rise on; above it the sky stays a deep blue (no pink belt, no wash)
  if (uLineAmount > 0.0) {
    float toSun = 0.5 + 0.5 * dot(dh, sh);
    // (v7 fix: its height is per phase — a residual line in the blue hour, a ~4° peach band at dawn fading up
    // through the belt's pink, strongest toward the sun's side)
    vec3 lineCol = mix(uDawnLine, uBelt, smoothstep(0.6 * uLineHeight, 2.2 * uLineHeight, e) * step(0.03, uLineHeight));
    col = mix(col, lineCol, uLineAmount * mix(0.4, 1.0, toSun) * exp(-e / uLineHeight) * smoothstep(-0.004, 0.0, el));
  }

  // ---- what the water mirrors and the IBL sees (uReflTint.a > 0 only around dawn): a rough sea mirrors a
  // wide band of sky elevations, so the Belt of Venus reaches the bay and the shaded sand diluted by the
  // blue sky above it; the low sky is desaturated toward a cool tint there instead of mirrored as a band
  if (uReflTint.a > 0.0 && (uSide > 0.5 || uEnvMode > 0.5)) {
    float low = 1.0 - smoothstep(0.06, 0.8, e); // (the peach-lit clouds up to ~45° too)
    col = mix(col, dot(col, vec3(0.2126, 0.7152, 0.0722)) * uReflTint.rgb, uReflTint.a * low);
  }

  if (uEnvMode > 0.5) {
    // The cove's light comes from the opening: behind the camera, land and cliffs hide the sky up to
    // ~30° (lower toward the sides); below the horizon, sunlit sand and sea bounce light back up.
    float back = smoothstep(-0.15, 0.5, d.z);
    float skyline = mix(0.06, 0.5, back);
    col = mix(col, uEnvLand, back * (1.0 - smoothstep(skyline - 0.1, skyline + 0.1, d.y)));
    col = mix(col, uEnvGround, smoothstep(0.0, 0.22, -el));
    col *= uEnvScale;
  } else if (el < 0.0) {
    col *= 0.96; // below the sea horizon (seen only through gaps): a touch darker than the sky
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef TONE_MAPPING
  gl_FragColor.rgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0; // display-referred 8-bit: break up banding
  #endif
}
`;
