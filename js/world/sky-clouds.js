// ─────────────────────────────────────────────────────────────────────────────
//  Cloud cache for the sky dome (used by sky.js only): photographic cloud layers, graded per phase (v7).
//
//  v11h (BRIEF_V11 Part I: "photographed or painted cloud strips and cards with depth (far banks, mid cumulus, high
//  wisps) that drift slowly in the wind"; the classic cove is blue hour only since v11h): the deck and upper plates
//  below are REPLACED by three strips in depth (assets/sky/strips/, tools/cove_classic_clouds.py): far.webp (low
//  banks on the horizon, −1…9.6°), mid.webp (cumulus / stratocumulus masses, 1…25.6°), high.webp (cirrus, quills,
//  altocumulus, 8…39°), each 360° wide and seamless, keyed from CC0 cloud photographs: r = the cloud's own light,
//  a = its cover. They are composited back to front (high, far, mid) with the same grade() (a blue-hour weight `bw`:
//  shaded bellies a little under the sky, lit tops brighter toward the moon), their feet paled into the horizon
//  haze, each drifting at its own rate (sky.js PLATE_DRIFT) while the slow coverage breathing erodes and fills
//  their thin parts. The notes on the deck's matte, sets and framings below are history (the golden photo stays,
//  reached only by a raw dev ?clock=).
//
//  Why the v6 clouds looked stretched, smeared and noisy (diagnosis, v7 brief): a matte pulled from a photo
//  was RE-LIT by a 6-tap 2D light march across its blurred mips (soft, airbrushed bodies with no photographic
//  edge), a high-pass "detail" channel multiplied back in at up to ×3 (noise), two sectors of one plate
//  dissolving into each other under noise masks, a coverage field and ~2° erosion noise fraying every edge,
//  v6's dark-sky "wind bands" stretching the deck 8 : 1, and a cache at 0.8× resolution read through a 3×3 tent.
//  v7 keeps the photo's own structure and only GRADES it:
//    • the plates (tools/sky_bake/bake_v7.py, from a CC0 Poly Haven sky; assets/CREDITS.md) store the photo's
//      crisp matte (_a), the cloud's OWN luminance unmixed from the sky behind it (_s: the real light — grey
//      bellies, bright lit tops and margins) and its warmth (_d: where the photo's low sun gilded it);
//    • golden hour (clouds round 3) shows a PHOTOGRAPHED SUNSET (the gold plate, tools/sky_bake/bake_golden.py, CC0
//      Poly Haven "The Sky Is On Fire": its sea-horizon window only) with its own sunset-lit clouds — gold round
//      the sun, coral / rose mid-tones, violet-grey bellies, soft edges, several scales — graded mildly: its level
//      follows the dome's gradient (darker overhead), a little of the palette's hue (all of it in its few cyan
//      gaps), its horizon sinks into the dome's haze, and it thins round our sun so the disc shows through. Its
//      glow is aligned with our golden sun (sky.js GOLD_TURN); palette cloudPhoto fades it out into the blue hour.
//      (Round 2 re-shaded the deck plate at golden hour with two flat fills: paper cut-outs. Re-shading that
//      fair-weather cumulus continuously was tried side by side and still read as a field of even blobs.)
//    • the deck's colour (blue hour and dawn; clouds round 3) is CONTINUOUS: a shade → rose / mauve mid-tone →
//      lit ramp indexed by the photo's own luminance and a soft light-facing term (two blurred matte taps: the
//      lit flank and underside), the photo's luminance also modulating every tone (structured interiors);
//      round 2's smoothstep split into two flat fills is gone; once dark (uNight) moonlit veils a few times the sky's
//      value, silver only near the moon;
//    • shape: the photo's crisp matte, eroded ~1 texel through a low mip; a soft MASS fade from a ~0.5° mip and a
//      size-weighted fade from a ~2° mip (an isolated 1–2° puff is a small part of its neighbourhood, a deck
//      fills it): strong in the dark blue hour (v7's low "popcorn" came from the deck's scattered cumulus), mild by
//      day; no hard gates, no noise on the edges;
//    • two depth layers: the far deck (the low plate) and a thinner upper layer (the high plate,
//      altocumulus) above ~7°, drifting at different rates (parallax), 1 : 1 in azimuth / elevation with the
//      photo (no stretch), at full cache resolution;
//    • evolution: slow drift only, plus a very low-frequency (≈ 45° cells, minutes) breathing of the matte's
//      threshold — never a fine noise on the edges;
//    • two framings ("sets") of the deck: set A (golden → blue hour) and set B (dawn) are two sectors of
//      the plate; sky.js swaps them only late in the blue hour (a slow fade of dim clouds) and at
//      the dawn → golden cut (hidden by post's dim dip).
//    • aerial perspective: low clouds pale toward the dome's own horizon-haze colour (env.atmosphere's formula).
//  No formations, banners, weather spells or mackerel bands any more (they read as synthetic).
//
//  The camera never moves and the clouds barely do, so the clouds are NOT shaded per screen pixel per frame:
//  they are rendered into a cache laid out in the main camera's own projection (a virtual frustum 10 %
//  larger than the view, any desktop aspect, lens shift included), a few rows per frame; when a pass
//  completes it becomes the newer of the two textures the dome cross-fades between. sky.js snapshots each
//  pass for the moment it peaks on screen (lighting.clockAt) and shortens passes during preset eases.
//  Any camera (the water's reflection, the environment cube) looks clouds up by direction.
//
//  loadCloudPlates(THREE, quality) → Promise<textures>  start the plate download / decode early (optional)
//  await createCloudCache(THREE, renderer, quality, pause?, plates?) → {
//    textures: [older, newer], mix (0 → 1), ready   what the dome samples (ready once a pass completed)
//    frame: { right, up, fwd, tan }                the virtual frustum the textures are laid out in
//    configure(camera, drawingBufferSize)          (re)allocate for the current view (then rebuildNow)
//    snapshot(params), step(), rebuildNow(params)  freeze a pass's parameters / render one strip /
//                                                  render a whole pass at once (resize, a still, a cut)
//    rebuildAsync(params, pause?)                  the same, a few rows per pause (start-up)
//    atPassStart, passFrames, setPassFrames(n | 0), setHeld(bool), restart(), setQuality(quality) → re-configure?
//    uniforms, material                            inspection / look-dev overrides
//    dispose() }
//  Pass params (sky.js cloudParams): time, lightDir, lightColor, sunEl, sunWeight, ambTop, ambBottom, cover,
//    high, aniso, night, turn (deg, set A), turn3 (deg, set B), setW (0 = A … 1 = B), turn2 (deg, high plate),
//    moonDir, moonClear, hazeColor, hazeSunColor, hazeDir, hazePow, skyZenith, skyHorizon, skyHorizonSun,
//    sunwardPow, warm (0..1, how much of the photo's own gold to keep), bias (per-visit coverage bias).
//    gold (0..1, palette cloudPhoto), goldTurn (deg: photo azimuth = view azimuth + goldTurn), goldGrade (Vector3:
//    level follows the dome's gradient by x, level y, palette hue z).
//  ?cloudlayers=<bits> (dev): 1 the deck, 2 the upper layer, 4 the golden photo (default 7: all).
//  Rejects when the plates cannot be loaded (sky.js then runs without clouds).
// ─────────────────────────────────────────────────────────────────────────────

import { COVE_SKY_V2 } from './sky-flags.js';

const PLATE_DIR = new URL('../../assets/sky/plates/', import.meta.url).href; // site-relative, from any page
const PLATE_EL = 34;
// v11h: the classic cove's cloud strips (tools/cove_classic_clouds.py): 360° wide, the elevations (deg) of their
// bottom and top rows
// (v11n final review, sky-flags.js COVE_SKY_V2: the photographic moonlit cumulus of strips-v2/, the far layer's rows
// moved up over the ranges: small distant heaps, never a band on the open horizon)
const STRIP_DIR = new URL(COVE_SKY_V2 ? '../../assets/sky/strips-v2/' : '../../assets/sky/strips/', import.meta.url).href;
const STRIPS = COVE_SKY_V2
  ? { high: [8.0, 39.0], far: [7.5, 14.0], mid: [1.0, 25.6] }
  : { high: [8.0, 39.0], far: [-1.0, 9.55], mid: [1.0, 25.6] };            // degrees covered by the plates' rows (0 at the bottom row)
const NOISE_SIZE = 128, NOISE_CELLS = 8;
// The golden-hour photo plate (tools/sky_bake/bake_golden.py; assets/CREDITS.md): a window of a photographed sunset,
// azimuth GOLD_AZ (photo degrees) × elevation GOLD_EL, stored as radiance / GOLD_MAX (sRGB-encoded) at the golden
// exposure and look, so it displays as the photo itself before the grade below. GOLD_REF: its mean radiance
// (luminance) between 2° and 10°.
const GOLD_AZ = [200, 320], GOLD_EL = [-1, 40], GOLD_MAX = 3.5059, GOLD_REF = 0.9733;  // the noise texture: texels per side, value-noise cells per tile

const QUAD_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// ---------------------------------------------------------------- the cache pass
const CACHE_FRAG = /* glsl */ `
precision highp float;
#define V2 ${COVE_SKY_V2 ? 1 : 0}   // (sky-flags.js)
uniform vec3 uRight, uUp, uFwd;   // virtual frustum basis (world)
uniform vec2 uTan;                // tan of its half-angles (x, y)
uniform vec2 uSize;               // target size in texels
uniform float uTime;              // cloud evolution time (s)
uniform vec3 uLightDir;           // toward the light shading the clouds (sun, handed to the moon)
uniform vec3 uLightColor;         // its radiance at cloud level
uniform float uSunEl;             // the sun's elevation (rad): earth shadow on the clouds after sunset
uniform float uSunWeight;         // 1 = the light is the sun, 0 = the moon
uniform vec3 uAmbTop, uAmbBottom; // the bodies' sky-lit colour / the bellies' shade colour
uniform float uCover;             // 0.3 = the plate's full matte; lower erodes thin parts (the blue hour: thinner)
uniform float uHigh;              // upper-layer (altocumulus) strength
uniform float uAniso;             // rim (forward-scatter) strength: 1 sun, lower = softer moonlit rims
uniform float uNight;             // 0..1: the darkness weight (full in the blue hour): the moonlit look
uniform float uWarm;              // how much of the photo's own gold to keep (golden hour)
uniform float uBias;              // per-visit coverage bias
uniform sampler2D uStripF, uStripM, uStripH, uGoldTex;  // v11h: far banks, mid masses, high wisps (r: own light, a: cover)
uniform float uGold;              // 0..1: the golden-hour photo sky (palette cloudPhoto)
uniform float uGoldTurn;          // photo azimuth = view azimuth + this (deg): its glow sits round our sun
uniform vec3 uGoldGrade;          // x: how far the photo's level follows the dome's gradient, y: level, z: palette hue
uniform float uTurn, uTurn2, uTurn3, uSetW; // set A / high plate / set B turns (deg), B's weight
uniform vec3 uMoonDir;
uniform float uMoonClear;         // darkness × moon above the horizon: thinner clouds round the moon
uniform vec3 uHazeColor, uHazeSunColor, uHazeDir;
uniform float uHazePow;           // env.atmosphere: the horizon haze colour along a ray
uniform vec3 uSkyZen, uSkyHor, uSkyHorSun; // the dome's gradient (radiance): what is behind a cloud
uniform float uSunwardPow;
uniform sampler2D uNoise;         // makeNoiseTexture()
uniform float uDebug;             // ?clouddebug=1: r = lit side, g = opacity, b = mass
uniform float uLayers;            // ?cloudlayers=<bits> (dev): 1 deck, 2 upper layer, 4 golden photo
uniform float uPlateLod;          // log2 of the low plate's load scale (0; −1 on low): mip levels in full-plate texels

#define DEG 0.017453293
#define EL_MAX ${PLATE_EL.toFixed(1)}

// Smooth tileable value noise (makeNoiseTexture), time as a third axis (a slide to a new offset per unit of t,
// cross-faded): used only for the very slow, very large breathing of the coverage.
vec4 noise4(vec2 p, float t) {
  float i = floor(t), f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  vec2 o0 = fract(vec2(0.1373, 0.5311) * i + vec2(0.31, 0.77)) * ${NOISE_CELLS}.0;
  vec2 o1 = fract(vec2(0.1373, 0.5311) * (i + 1.0) + vec2(0.31, 0.77)) * ${NOISE_CELLS}.0;
  return mix(texture(uNoise, (p + o0) / ${NOISE_CELLS}.0), texture(uNoise, (p + o1) / ${NOISE_CELLS}.0), f);
}
float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5); }
vec2 plateUV(float az, float el, float turn) { return vec2(fract((az + turn) / 360.0), 1.0 - el / EL_MAX); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
bool nonFinite(vec4 v) { return any(equal(floatBitsToUint(v) & uvec4(0x7f800000u), uvec4(0x7f800000u))); }

// The dome's own gradient along a direction (sky-shader.js, without its glow and bands): the sky a cloud
// stands against (moonlit clouds are valued relative to it).
vec3 skyBehind(vec3 d, float elDeg) {
  float e = max(elDeg, 0.0) * DEG;
  vec2 dh = normalize(d.xz + vec2(1e-6, 0.0));
  float sunward = pow(max(0.5 + 0.5 * dot(dh, normalize(uHazeDir.xz + vec2(1e-6, 0.0))), 0.0), uSunwardPow);
  vec3 hor = mix(uSkyHor, uSkyHorSun, sunward * (1.0 - smoothstep(0.0, 0.5, e)));
  vec3 c = mix(sqrt(uSkyZen), sqrt(hor), exp(-e / 0.24));
  return c * c;
}

// One cloud texel (v7 fix round): opacity a, the photo's own luminance L (1 ≈ a bright body), its warmth w
// (0.5 neutral, read blurred: its edges carry bake outlines), and side: how much this texel faces the light
// (the mass's soft density falls off toward the light / below it — the lit flank and underside).
// (clouds round 3: the tones below are joined by a continuous ramp through a rose / mauve mid-tone, see the end.)
// A two-tone model valued against the sky the cloud stands in (matte-painting practice): a SHADE (the palette's
// cool shade → body hues; the photo's luminance gives the structured interior; never a flat dark shape) and a
// LIT colour (the key's hue: amber near the light, rose further from it), mixed by the lit amount. The light
// lands on flanks and undersides, not as an outline: no pale rim round every cloud (the v7 review's halo).
vec3 grade(float a, float L, float w, float side, vec3 dir, float elDeg, vec3 sky) {
  vec3 Ld = normalize(uLightDir);
  float muL = dot(dir, Ld);
  float lightEl = asin(clamp(Ld.y, -1.0, 1.0)) / DEG;
  float lowLight = 1.0 - smoothstep(8.0, 28.0, lightEl);
  float sunlit = mix(1.0, smoothstep(-0.05, 0.01, uSunEl), uSunWeight); // the earth's shadow after sunset
  float near = smoothstep(0.45, 0.985, muL);      // toward the light (≈ 60° → 10°)
  float close = smoothstep(0.9, 0.995, muL);      // right round it
  float t = smoothstep(0.1, 1.25, clamp(L, 0.0, 1.8));
  float skyL = max(lum(sky), 1e-6);
  vec3 skyHue = sky / skyL;
  // ---- shade: the palette's shade → body hues, a little of its sky's; a value just under the sky's (deeper
  // toward a low light: backlit bodies), the photo's own light and dark inside it
  vec3 hueTop = uAmbTop / max(lum(uAmbTop), 1e-5), hueBot = uAmbBottom / max(lum(uAmbBottom), 1e-5);
  vec3 shadeHue = mix(mix(hueBot, hueTop, 0.3 + 0.7 * t), skyHue, 0.4);
  // toward a low sun the shade warms through violet-rose (amber lit → rose-violet shade → cool violet-blue away
  // from it: the colour relationship, not a grey mix of amber and blue)
  vec3 roseShade = vec3(1.0, 0.72, 0.86) / lum(vec3(1.0, 0.72, 0.86));
  shadeHue = mix(shadeHue, roseShade, 0.45 * near * lowLight * (1.0 - uNight) * uSunWeight);
  float shadeV = mix(0.68, 1.06, t) * mix(1.0, 0.86, close * lowLight * (1.0 - uNight));
  // dark (uNight → 1, the blue hour): moonlit veils a few times the dark sky's value (a quiet grey, brighter toward
  // the moon); the early blue hour and dawn (uNight ≈ 0.65–0.7) keep the evening values
  float nk = smoothstep(0.75, 1.0, uNight);
  shadeV = mix(shadeV, mix(0.96, 1.07, t), uNight);
  // (v11h, the classic cove's photographed strips, blue hour only: the darkness weight is 0.7 over the whole blue
  // hour plateau, so bw is full there) the photo's own light carries the form: shaded bellies a little darker than
  // the sky behind them, the tops lighter, more so toward the moon (depth, not a flat veil)
  float bw = smoothstep(0.5, 0.7, uNight);
  shadeV = mix(shadeV, mix(0.62, 2.1, t * t) * (1.0 + 0.9 * near), bw);
  vec3 shade = shadeHue * skyL * shadeV;
  // ---- lit: the key's hue (amber near a low sun, rose further from it), brighter than its sky near the light
  vec3 keyTint = uLightColor / max(lum(uLightColor), 1e-5);
  vec3 rose = keyTint * vec3(1.0, 0.76, 0.9);
  rose /= max(lum(rose), 1e-5);
  vec3 litHue = mix(mix(rose, keyTint, near), skyHue, 0.1);
  // (pre-saturated: post's AgX rolls a bright amber off toward tan; the palette's sky colours are inverted
  // through it, the clouds get this cheap stand-in so the lit sides read amber / coral, not khaki)
  litHue = pow(max(litHue, vec3(1e-4)), vec3(mix(1.6, 1.0, uNight)));
  litHue /= max(lum(litHue), 1e-5);
  float litV = mix(1.1, 1.55, near) * (0.72 + 0.5 * t);
  litV = mix(litV, mix(1.1, 1.45, close), uNight); // dark: moonlit edges only near the moon
  litV = mix(litV, mix(2.6, 4.6, close), bw);
  vec3 lit = litHue * skyL * litV;
  // ---- how lit: the flank / underside facing the light, the thin parts right round it (transmitted light,
  // inside the matte only), the photo's own gilding (blurred); in the earth's shadow nothing
  float thin = 1.0 - smoothstep(0.2, 0.8, a);
  // (clouds round 3: CONTINUOUS — the photo's own luminance and the soft facing term index a smooth ramp;
  // round 2's smoothstep(0.05, 0.6) split every cloud into two flat fills: the paper cut-out look)
  float facing = clamp(0.3 * t + 0.7 * side, 0.0, 1.0);
  float amt = facing * mix(0.6, 1.0, near) + thin * close * 0.4 + uWarm * clamp((w - 0.55) * 2.0, 0.0, 1.0) * 0.3 * near;
  amt *= mix(1.0, close * close, uNight);
  amt = smoothstep(0.0, 0.85, amt) * sunlit;
  // a rose / mauve mid-tone between the shade and the lit colour (not a grey half-mix of amber and blue)
  vec3 midHue = mix(shadeHue, litHue, 0.5);
  midHue = mix(midHue / max(lum(midHue), 1e-5), roseShade, 0.4 * (1.0 - uNight) * uSunWeight);
  vec3 mid = midHue / max(lum(midHue), 1e-5) * mix(lum(shade), lum(lit), 0.45);
  vec3 col = amt < 0.5 ? mix(shade, mid, amt * 2.0) : mix(mid, lit, amt * 2.0 - 1.0);
  // the photo's own light and dark inside every tone: structured interiors, never a flat fill
  col *= mix(0.9, 1.12, smoothstep(0.15, 1.3, L));
  return max(col, 0.0);
}

// v11h cove2 (the orchestrator's review: "the lit clouds are too bright and cyan-white for blue hour: at blue hour
// cumulus is mostly a soft dark slate with a gently moonlit or last-light top, close in value to the sky"): the
// strips' own grade. r = the photo's own light (0 shaded belly .. 1 lit crown), side = the flank facing the light
// (blurred matte taps), low = 0 .. 1 for the far banks on the horizon (silhouettes against its glow).
//   body: a slate a touch greyer and more violet than the sky behind, 0.72 (bellies) .. 1.2 of its value (the
//   dome adds its glow over this gradient, so on screen the bellies sit just under the sky);
//   top: a cool silver at 1.9 .. 2.7 of the gradient's value, strongest toward the moon, only where the photo's crown
//   is lit or the mass faces the light; the photo's own light still structures every tone (no flat fill).
vec3 gradeBlue(float r, float side, float crown, float detail, vec3 dir, vec3 sky, float low, float belly, float thinE) {
  float skyL = max(lum(sky), 1e-6);
  vec3 skyHue = sky / skyL;
  vec3 slate = mix(skyHue, vec3(0.95, 0.94, 1.04), 0.22);
  slate /= max(lum(slate), 1e-5);
  float t = smoothstep(0.15, 0.9, r);
  float nearM = smoothstep(0.55, 0.985, dot(dir, normalize(uMoonDir)));
  // bellies a shade under the sky, the upper body a shade over it; the photo's own small-scale light and dark
  // (r against its blurred mip) kept as relief, so the mass has billows, not a flat airbrushed fill
  // (v11n, Part N: "darker bodies"): the bellies a little deeper under the sky than before (0.8 -> 0.7)
  // (v11n Part P, "slightly more dramatic": the bellies a little deeper still, the lit crowns a little brighter)
  // (v11n fix 2, the lead: "dark, murky grey masses": the bellies only moderately under the sky, more relief inside)
  vec3 body = slate * skyL * mix(0.78, 1.25, t) * mix(0.92, 1.1, crown);
  body *= clamp(1.0 + 3.6 * detail, 0.6, 1.55);
  vec3 silver = mix(slate, vec3(0.9, 0.93, 1.0) / lum(vec3(0.9, 0.93, 1.0)), 0.5);
  vec3 lit = silver * skyL * mix(3.4, 4.6, nearM);
  // the light sits on the crowns (the upper ~1.5 deg of a mass: a lit region, never a thin contour) and on the
  // flank facing the moon
  // (v11n fix 2: the photo's own lit billows carry the moonlight too, so a mass reads fluffy and lit, lighter than
  // the sky round its crown; the flank toward the moon and the upper surfaces most)
  float tops = clamp(0.4 * side + 0.5 * crown * smoothstep(0.3, 0.8, r) + 0.85 * smoothstep(0.42, 0.95, r), 0.0, 1.0) * mix(0.75, 1.0, nearM);
  tops = smoothstep(0.0, 1.0, tops);
  // (Part Q: a rendered volume's thin margin scatters bright; away from the moon it must not read as a pale outline)
  tops *= 1.0 - 0.8 * thinE;
  vec3 col = mix(body, lit, tops * (1.0 - 0.7 * low));
  col *= mix(0.95, 1.05, smoothstep(0.2, 0.95, r));
  // the far banks: a little darker than the glowing horizon behind them
  col *= mix(1.0, mix(0.8, 0.92, t), low);
  // (v11n, Part N: "soft lit edges toward the afterglow") the sun is ~10 deg under the horizon to the right: the
  // low clouds on that side catch its last light on their undersides and thin margins (a muted lilac-rose, never
  // orange), fading with elevation and away from that side; a soft band inside the edge, never an outline
  vec2 dh = normalize(dir.xz + vec2(1e-6, 0.0));
  float toward = pow(max(0.5 + 0.5 * dot(dh, normalize(uHazeDir.xz + vec2(1e-6, 0.0))), 0.0), 3.0);
  float elD = asin(clamp(dir.y, -1.0, 1.0)) / DEG;
  float glowK = toward * (1.0 - smoothstep(5.0, 26.0, elD)) * (1.0 - 0.6 * low);
  vec3 ag = mix(uHazeSunColor / max(lum(uHazeSunColor), 1e-5), vec3(1.0, 0.86, 0.95), 0.55);
  ag /= max(lum(ag), 1e-5);
  float edgeLit = clamp(0.75 * belly + 0.5 * thinE, 0.0, 1.0);
  col = mix(col, ag * skyL * 1.9, glowK * edgeLit * 0.6);
  // (v11n Part Q: "clouds near the moon are brighter at their rims") a silver lining on the thin margins and the
  // flank facing the moon, strong right round it and fading over ~25 deg
  float mu = dot(dir, normalize(uMoonDir));
  float nearRim = smoothstep(0.9, 0.9995, mu);
#if !V2
  col += silver * skyL * (1.3 * nearRim * nearRim + 0.3 * nearRim) * clamp(thinE * 1.4 + 0.25 * side, 0.0, 1.0) * (1.0 - 0.6 * low);
#endif
  return col;
}

// (v11n final review, V2) the Notes cards' grade (js/worlds/notes-scene.js CLOUD_FS: the photo's own light, keyed,
// through a shadow -> body -> light ramp, never darker than its mid tone where the cover thins), valued against the
// sky behind it and lit from the low moon on the LEFT: the flank facing the moon's azimuth and the thin edges there
// a slightly warm silver (stronger toward the moon), the undersides dark; the far layer dimmer
vec3 gradeMoon(float r, float side, float belly, float thinE, float a0, float detail, vec3 dir, vec3 sky, float low) {
  float skyL = max(lum(sky), 1e-6);
  vec3 skyHue = sky / skyL;
  vec3 slate = mix(skyHue, vec3(0.92, 0.93, 1.05), 0.3);
  slate /= max(lum(slate), 1e-5);
  float l = pow(clamp((r - 0.06) / 0.9, 0.0, 1.0), 0.85);
  l = max(l, 0.5 * (1.0 - smoothstep(0.1, 0.75, a0)));
  vec3 silver = vec3(0.92, 0.94, 1.0) / lum(vec3(0.92, 0.94, 1.0));
  vec3 cS = slate * skyL * 0.85, cM = slate * skyL * 1.7, cL = silver * skyL * 3.4;
  vec3 col = l < 0.5 ? mix(cS, cM, l * 2.0) : mix(cM, cL, l * 2.0 - 1.0);
  float nearM = smoothstep(0.2, 0.98, dot(dir, normalize(uMoonDir)));
  vec3 warm = vec3(1.0, 0.985, 0.965) / lum(vec3(1.0, 0.985, 0.965));
  // (on the body's moon-facing flank, inside the outline: never a lit contour)
  // (final review: a flank band of even width read as a straight lit strip: the moonlight now follows the photo's
  // own lit billows on the moon-facing flank, never a band, and the clouds near the moon are not washed out)
  float lit = clamp(side * (0.4 + 0.6 * nearM), 0.0, 1.0) * smoothstep(0.35, 0.85, a0) * smoothstep(0.35, 0.8, r);
  col = mix(col, warm * skyL * mix(2.8, 3.6, nearM), lit * 0.45);
  // the photograph's own small-scale light and dark (its billows) kept crisp: relief against its blurred mip
  col *= clamp(1.0 + 3.2 * detail, 0.6, 1.55);
  col *= 1.0 - 0.25 * belly * (1.0 - lit);          // dark undersides
  col *= mix(1.0, 0.8, low);                        // the far layer dimmer
  return col;
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  vec3 dir = normalize(uFwd + ndc.x * uTan.x * uRight + ndc.y * uTan.y * uUp);
  float el = asin(clamp(dir.y, -1.0, 1.0)) / DEG;
  if (el < -2.0) { gl_FragColor = vec4(0.0); return; }
  float elc = max(el, 0.0);
  float az = atan(dir.x, -dir.z) / DEG;
  vec3 sky = skyBehind(dir, elc);

  // ---- the golden-hour photo sky (clouds round 3): a photographed sunset shown with its own colours and
  // structure, graded mildly (its level follows the dome's gradient: darker overhead, brightest round the sun;
  // a little of the palette's hue), its glow aligned with our sun; opaque, so the deck and the upper layer
  // only show where it fades (the window's edges, the hand-over to the blue hour)
  vec4 gold = vec4(0.0);
  if (uGold > 0.001 && mod(floor(uLayers / 4.0), 2.0) > 0.5) {
    float pAz = az + uGoldTurn;
    pAz -= 360.0 * floor(pAz / 360.0);
    vec2 guv = vec2((pAz - ${GOLD_AZ[0].toFixed(1)}) / ${(GOLD_AZ[1] - GOLD_AZ[0]).toFixed(1)}, (${GOLD_EL[1].toFixed(1)} - elc) / ${(GOLD_EL[1] - GOLD_EL[0]).toFixed(1)});
    float gm = smoothstep(${GOLD_AZ[0].toFixed(1)} + 1.0, ${GOLD_AZ[0].toFixed(1)} + 7.0, pAz) * (1.0 - smoothstep(${GOLD_AZ[1].toFixed(1)} - 13.0, ${GOLD_AZ[1].toFixed(1)} - 6.0, pAz))
             * (1.0 - smoothstep(${GOLD_EL[1].toFixed(1)} - 6.0, ${GOLD_EL[1].toFixed(1)} - 1.0, elc));
    if (gm > 0.001) {
      vec3 pc = textureLod(uGoldTex, guv, 0.0).rgb * ${GOLD_MAX.toFixed(4)};
      // (v8 fix round) inside our sun's glow (≈ 9°, fading by 14°) the photo's few small dark cloudlets read as
      // blue-grey stickers on the gold: a feature darker than its ≈ 1.5° neighbourhood is pulled toward it there
      // (the photo's larger dark bands, wider than the blur, keep their value)
      float nearSun = (1.0 - smoothstep(0.012, 0.03, 1.0 - dot(dir, normalize(uLightDir)))) * uSunWeight;
      if (nearSun > 0.001) {
        vec3 pcN = textureLod(uGoldTex, guv, 5.5).rgb * ${GOLD_MAX.toFixed(4)};
        float dark = smoothstep(0.05, 0.4, 1.0 - lum(pc) / max(lum(pcN), 1e-5));
        pc = mix(pc, pcN, 0.85 * nearSun * dark);
      }
      float ratio = lum(sky) / ${GOLD_REF.toFixed(4)};
      pc *= uGoldGrade.y * pow(max(ratio, 1e-4), uGoldGrade.x);
      float pl = lum(pc);
      // the palette's hue, a little everywhere and fully in the photo's few cyan-white gaps (no cyan in this sky)
      float cool = clamp((pc.b - pc.r) / (pc.b + pc.r + 1e-5) * 4.0, 0.0, 1.0);
      pc = mix(pc, pl * sky / max(lum(sky), 1e-6), max(uGoldGrade.z, 0.7 * cool));
      // aerial perspective: the photo's horizon sinks into the dome's haze band (seamless with land and sea)
      vec3 hz = mix(uHazeColor, uHazeSunColor, pow(max(dot(dir, uHazeDir), 0.0), uHazePow));
      float gfar = 1.0 - smoothstep(0.3, 5.0, elc);
      pc = mix(pc, hz * mix(1.0, pl / max(lum(hz), 1e-6), 0.5), 0.6 * gfar * gfar);
      float ga = uGold * gm * smoothstep(-0.4, 0.6, el);
      // the sun shines through: the photo thins round our disc (the dome's disc and aureole show), ≈ 1.4°
      ga *= 1.0 - 0.75 * uSunWeight * exp(-(1.0 - dot(dir, normalize(uLightDir))) / 3.0e-4);
      gold = vec4(pc * ga, ga);
    }
  }
  if (gold.a > 0.999) { gl_FragColor = clamp(gold, 0.0, 1e4); return; }

  // very slow, very large breathing of the coverage (≈ 45° cells, a new state every ~6 min): masses thin
  // and fill a little; the threshold moves, the edges stay the photo's own
  vec4 cv = noise4(vec2((az + uTurn) * ${(NOISE_CELLS / 360).toFixed(6)}, elc * 0.03 + 1.3), 31.0 + uTime / 360.0);
  float lo = clamp(clamp(0.3 - uCover, 0.0, 0.3) * 1.2 - uBias + 0.22 * (cv.x - 0.5), 0.0, 0.32);

  // the direction toward the light (azimuth, elevation in degrees): the lit flank of every layer
  vec3 Ld = normalize(uLightDir);
  float lAz = atan(Ld.x, -Ld.z) / DEG, lEl = asin(clamp(Ld.y, -1.0, 1.0)) / DEG;
  float dAz = lAz - az;
  dAz -= 360.0 * floor((dAz + 180.0) / 360.0);
  vec2 tv = normalize(vec2(dAz * cos(elc * DEG), lEl - elc) + vec2(1e-5, 0.0));
  float under = 1.0 - smoothstep(4.0, 20.0, lEl);
  vec3 haze = mix(uHazeColor, uHazeSunColor, pow(max(dot(dir, uHazeDir), 0.0), uHazePow));

  // ---- v11h: three photographed strips in depth (tools/cove_classic_clouds.py): the high wisps (behind),
  // the far banks on the horizon, the mid cumulus in front; each drifts at its own rate (sky.js), back to front
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 3; k++) {
    float e0 = k == 0 ? ${STRIPS.high[0].toFixed(2)} : k == 1 ? ${STRIPS.far[0].toFixed(2)} : ${STRIPS.mid[0].toFixed(2)};
    float e1 = k == 0 ? ${STRIPS.high[1].toFixed(2)} : k == 1 ? ${STRIPS.far[1].toFixed(2)} : ${STRIPS.mid[1].toFixed(2)};
    if (el < e0 - 0.2 || elc > e1) continue;
    // (v11n Part Q: the far strip is empty since the owner's screenshot 73, the pale band on the open horizon; not sampled)
    // (the far strip is empty: the open-horizon band of Part Q, and in V2 its hazy heaps read as smudges)
    if (k == 1) continue;
    float turn = k == 0 ? uTurn2 : k == 1 ? uTurn3 : uTurn;
    vec2 uv = vec2(fract((az + turn) / 360.0), (e1 - elc) / (e1 - e0));
#if V2
    // (the moon is low on the left: its light comes across, toward its azimuth)
    vec2 toward = vec2((dAz < 0.0 ? -1.5 : 1.5) / 360.0, 0.0);
#else
    vec2 toward = vec2(tv.x * 1.3 / 360.0, -tv.y * 1.3 / (e1 - e0));
#endif
    vec2 below = vec2(0.0, 1.1 / (e1 - e0));
    vec2 above = vec2(0.0, -2.2 / (e1 - e0));
    vec4 s0, sM, sT, sB, sU, sD;
    if (k == 0) { s0 = textureLod(uStripH, uv, 0.0); sM = textureLod(uStripH, uv, 2.2); sT = textureLod(uStripH, uv + toward, 2.2); sB = textureLod(uStripH, uv + below, 2.2); sU = textureLod(uStripH, uv + above, 2.6); sD = textureLod(uStripH, uv, 1.6); }
    else if (k == 1) { s0 = textureLod(uStripF, uv, 0.0); sM = textureLod(uStripF, uv, 2.6); sT = textureLod(uStripF, uv + toward, 2.6); sB = textureLod(uStripF, uv + below, 2.6); sU = textureLod(uStripF, uv + above, 2.6); sD = textureLod(uStripF, uv, 1.6); }
    else { s0 = textureLod(uStripM, uv, 0.0); sM = textureLod(uStripM, uv, 2.6); sT = textureLod(uStripM, uv + toward, 2.6); sB = textureLod(uStripM, uv + below, 2.6); sU = textureLod(uStripM, uv + above, 2.6); sD = textureLod(uStripM, uv, 1.6); }
    // cover: the photo's own matte, its thin parts eroded by the slow breathing (each layer at its own phase)
    float loK = lo * (k == 0 ? 1.2 : k == 1 ? 0.6 : 1.0) + (k == 0 ? 0.1 * (cv.y - 0.5) : 0.0);
    float a = smoothstep(loK, loK + 0.55, s0.a);
    if (mod(floor(uLayers / (k == 0 ? 2.0 : 1.0)), 2.0) < 0.5) a = 0.0;
    // a little thinner round the moon once dark (it shines through a thin place), never a round hole
    // (v11n Part Q: the thinning round the moon cut a round hole into any cloud passing it, the "odd blob with holes"
    // of screenshot 72: gone; a cloud in front of the moon covers it, and its thin edges there catch a silver rim)
    a *= smoothstep(-0.3, 0.5, el);
#if V2
    if (k == 0) a *= 0.95 * smoothstep(e0, e0 + 3.0, elc);
#else
    if (k == 0) a *= uHigh * 1.8 * smoothstep(e0, e0 + 4.0, elc);
#endif
    if (a < 0.002) continue;
    float side = max(clamp((sM.a - sT.a) * 2.6, 0.0, 1.0), clamp((sM.a - sB.a) * 2.2, 0.0, 1.0) * under);
    // (v11h cove2: the blue hour's own grade, gradeBlue(); the general grade() stays for a raw dev ?clock=)
    float L = s0.r * (k == 0 ? 1.25 : 1.75);
    float crown = clamp((sM.a - sU.a) * 1.3, 0.0, 1.0);
    float detail = s0.r - sD.r;
    float belly = clamp((sM.a - sB.a) * 2.4, 0.0, 1.0);
    float thinE = (1.0 - smoothstep(0.25, 0.85, s0.a)) * smoothstep(0.02, 0.2, s0.a);
#if V2
    side = clamp((sM.a - sT.a) * 2.8, 0.0, 1.0);
    vec3 col = uNight > 0.5 ? gradeMoon(s0.r, side, belly, thinE, s0.a, detail, dir, sky, k == 1 ? 1.0 : 0.0) : grade(a, L, 0.5, side, dir, elc, sky);
#else
    vec3 col = uNight > 0.5 ? gradeBlue(s0.r, side, crown, detail, dir, sky, k == 1 ? 1.0 : 0.0, belly, thinE) : grade(a, L, 0.5, side, dir, elc, sky);
#endif
    if (uDebug > 0.5 && k == 2) { gl_FragColor = vec4(vec3(side, a, sM.a), 1.0); return; }
    // aerial perspective: the far banks and the feet of the mid masses are tens of km away (the far banks only a
    // little: against the horizon's glow they stay a shade darker than it, never a pale smear)
    float far = 1.0 - smoothstep(0.5, k == 1 ? 10.0 : 8.0, elc);
    float hz = uNight > 0.5 ? (k == 1 ? 0.22 * far : 0.3 * far * far) : mix(0.55, 0.32, uNight) * far * far + 0.1 * far + (k == 1 ? 0.1 : 0.0);
    // (v11n Part Q: "not well integrated": the lower clouds sit deeper in the air, and every cloud's thin margin
    // takes the sky's own colour behind it, so an edge melts into the gradient instead of reading as a cut)
#if V2
    if (uNight > 0.5) hz += 0.05 * (1.0 - smoothstep(6.0, 22.0, elc));   // (final review: crisp, no pale veils)
#else
    if (uNight > 0.5) hz += (k == 1 ? 0.25 : 0.16) * (1.0 - smoothstep(6.0, 22.0, elc));
#endif
    col = mix(col, haze, clamp(hz, 0.0, 0.85));
#if V2
    col = mix(sky, col, smoothstep(0.0, 0.35, a));
#else
    col = mix(sky, col, smoothstep(0.0, 0.6, a));
#endif
    acc = vec4(col * a, a) + acc * (1.0 - a);
  }
  acc = gold + acc * (1.0 - gold.a);
  if (nonFinite(acc)) acc = vec4(0.0);
  gl_FragColor = clamp(acc, 0.0, 1e4);
}
`;

// ---------------------------------------------------------------- cache manager
// scale = cache texels per drawing-buffer pixel (the plates hold ≈ 22.8 texels / °, the view ≈ 20 px / ° at
// 1600×900); strips = frames per pass (a pass is cheap: short passes follow the drift and the light closely).
const QUALITY = {
  high: { scale: 1.0, strips: 16, plate: 1 },
  medium: { scale: 1.0, strips: 16, plate: 1 },  // (v7: full resolution — the plates hold ≈ 22.8 texels / °)
  low: { scale: 0.7, strips: 24, plate: 0.5 },   // the low plate loaded at 4096 wide
};
const MARGIN = 1.1;       // the virtual frustum is 10 % wider / taller than the view
// Cross-fade length while the clock is held: a new pass differs from the last by under a pixel of drift,
// so it fades in over this many frames and the dome samples one texture for the rest of the pass.
const HELD_FADE_FRAMES = 12;
const MAX_TEXELS = 2048;
const ROWS_PER_PAUSE = 256;         // start-up: cache rows rendered between yields to the page

// Smooth, tileable value noise in four channels (see noise4 in CACHE_FRAG): .rg NOISE_CELLS cells per tile,
// .ba twice as many. Bilinear filtering of a smoothstep-interpolated lattice at 16 texels per cell.
function makeNoiseTexture(THREE) {
  const N = NOISE_SIZE, data = new Uint8Array(N * N * 4);
  const lattice = (cells, seed) => {
    const v = new Float32Array(cells * cells);
    let s = seed >>> 0;
    for (let i = 0; i < v.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; v[i] = s / 4294967296; }
    return v;
  };
  const chans = [[NOISE_CELLS, 11], [NOISE_CELLS, 23], [NOISE_CELLS * 2, 37], [NOISE_CELLS * 2, 51]].map(([c, seed]) => ({ c, v: lattice(c, seed) }));
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    chans.forEach(({ c, v }, k) => {
      const fx = (x / N) * c, fy = (y / N) * c, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
      const at = (i, j) => v[((j + c) % c) * c + ((i + c) % c)];
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx, b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      data[(y * N + x) * 4 + k] = Math.round((a + (b - a) * ty) * 255);
    });
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.name = 'sky clouds noise';
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// One greyscale WebP → an R8 texture (decoded off the main thread; optionally resized there too).
async function loadChannel(THREE, url, scale, rgb = false, strip = false) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const blob = await res.blob();
  const opts = { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let bmp = await createImageBitmap(blob, opts);
  if (scale !== 1) {
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const big = bmp;
    bmp = await createImageBitmap(big, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    big.close();
  }
  const t = new THREE.Texture(bmp);
  t.name = `sky plate ${url.split('/').pop()}`;
  t.format = rgb || strip ? THREE.RGBAFormat : THREE.RedFormat;
  t.colorSpace = rgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; // (rgb: sRGB-encoded radiance, decoded by the GPU)
  t.flipY = false;                       // rows top = EL_MAX (see plateUV)
  t.wrapS = rgb ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; // seamless over 360° (the gold window: clamped)
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;              // the light march reads blurred mips
  t.needsUpdate = true;
  return t;
}

// Start downloading and decoding the plates (6 small requests in parallel, decoded off the main thread);
// sky.js calls this first thing so the network and the decoder overlap its shader compiles.
export function loadCloudPlates(THREE, quality) {
  const Q = QUALITY[(quality && quality.tier) || 'medium'] || QUALITY.medium;
  // v11h: the three strips (RGBA: the cloud's own light in r, its cover in a; seamless over 360°) and the golden
  // photo (reached only by a raw dev ?clock= now: the classic cove is blue hour only since v11h)
  return Promise.all([
    ...['far', 'mid', 'high'].map((n) => loadChannel(THREE, `${STRIP_DIR}${n}.webp`, Q.plate, false, true)),   // (v11n: high 8192 wide too)
    loadChannel(THREE, `${PLATE_DIR}gold.webp`, Q.plate, true),
  ]);
}

export async function createCloudCache(THREE, renderer, quality, pause = () => Promise.resolve(), plates = null) {
  let Q = QUALITY[(quality && quality.tier) || 'medium'] || QUALITY.medium;
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  // ---- plates (6 small requests in parallel; decoded off-thread; uploaded one per yield)
  // ---- plates (loadCloudPlates, unless the caller started it already): uploaded one per yield
  const tex = await (plates || loadCloudPlates(THREE, quality));
  for (const t of tex) { renderer.initTexture(t); await pause(); }
  const [stripF, stripM, stripH, goldTex] = tex;
  const noiseTex = makeNoiseTexture(THREE);

  // ---- the cache material
  const V3 = () => new THREE.Vector3(), V2 = () => new THREE.Vector2(), C3 = () => new THREE.Color();
  const uniforms = {
    uRight: { value: V3() }, uUp: { value: V3() }, uFwd: { value: V3() }, uTan: { value: V2() }, uSize: { value: V2() },
    uTime: { value: 0 }, uLightDir: { value: V3() }, uLightColor: { value: C3() },
    uSunEl: { value: 0 }, uSunWeight: { value: 1 },
    uAmbTop: { value: C3() }, uAmbBottom: { value: C3() },
    uCover: { value: 0.3 }, uHigh: { value: 0.42 }, uAniso: { value: 1 }, uNight: { value: 0 },
    uWarm: { value: 0 }, uBias: { value: 0 },
    uStripF: { value: stripF }, uStripM: { value: stripM }, uStripH: { value: stripH }, uGoldTex: { value: goldTex },
    uGold: { value: 0 }, uGoldTurn: { value: 0 }, uGoldGrade: { value: new THREE.Vector3(0.75, 1, 0.12) },
    uTurn: { value: 0 }, uTurn2: { value: 0 }, uTurn3: { value: 0 }, uSetW: { value: 0 },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonClear: { value: 0 },
    uHazeColor: { value: C3() }, uHazeSunColor: { value: C3() }, uHazeDir: { value: new THREE.Vector3(0, 0, -1) }, uHazePow: { value: 8 },
    uSkyZen: { value: C3() }, uSkyHor: { value: C3() }, uSkyHorSun: { value: C3() }, uSunwardPow: { value: 3 },
    uNoise: { value: noiseTex }, uPlateLod: { value: Math.log2(Q.plate) },
    uLayers: { value: (() => { const m = typeof location !== 'undefined' && /[?&]cloudlayers=(\d+)/.exec(location.search); return m ? +m[1] : 7; })() },
    uDebug: { value: typeof location !== 'undefined' && /[?&]clouddebug=1/.test(location.search) ? 1 : 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'sky clouds (cache pass)', uniforms, vertexShader: QUAD_VERT, fragmentShader: CACHE_FRAG,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(quadGeo, material);
  quad.frustumCulled = false;
  // Compile in the driver's threads (KHR_parallel_shader_compile) with a target of the cache's format
  // bound, as it will be drawn (the program key depends on it), instead of a synchronous link at first draw.
  if (renderer.compileAsync) {
    const probe = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const prev = renderer.getRenderTarget();
    let job;
    try { renderer.setRenderTarget(probe); job = renderer.compileAsync(quad, quadCam); } finally { renderer.setRenderTarget(prev); }
    await job;
    probe.dispose();
  }

  // ---- targets: a ring of three (shown older, shown newer, being built)
  const frame = { right: V3(), up: V3(), fwd: V3(), tan: V2() };
  const size = V2();
  let ring = [];
  const state = { building: 0, strip: 0, framesSinceSwap: 0 };
  let strips = Q.strips, pendingStrips = Q.strips; // frames per pass (fewer while the sky changes fast)
  let held = false;                                 // the light is static: short cross-fades
  const api = {
    textures: [null, null], mix: 1, frame, ready: false,
    get atPassStart() { return state.strip === 0; },
    get passFrames() { return state.strip === 0 ? pendingStrips : strips; }, // of the pass in progress / about to start
    configure, snapshot, step, rebuildNow, rebuildAsync, dispose, setQuality, setPassFrames, setHeld, restart,
    uniforms, material, // inspection / look-dev overrides
  };

  function makeTarget(w, h) {
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
    rt.texture.name = 'sky clouds';
    return rt;
  }
  const clearColor = new THREE.Color();
  function clearTarget(rt) {
    const prev = renderer.getRenderTarget(), a = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    renderer.setClearColor(0x000000, 0);
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
    renderer.setRenderTarget(rt);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(clearColor, a);
  }

  // Lay the cache out in the camera's projection (+ margin) at the quality's resolution.
  function configure(camera, bufferSize) {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    frame.right.set(e[0], e[1], e[2]).normalize();
    frame.up.set(e[4], e[5], e[6]).normalize();
    frame.fwd.set(-e[8], -e[9], -e[10]).normalize();
    // Half-extents (tan) of a frustum centred on the camera axis that contains the view, also when the
    // projection is off-axis (a lens shift: x_ndc = (P00·x + P08·z) / −z, so |x / z| ≤ (1 + |P08|) / P00).
    const p = camera.projectionMatrix.elements;
    const sx = 1 + Math.abs(p[8]), sy = 1 + Math.abs(p[9]);
    frame.tan.set((MARGIN * sx) / p[0], (MARGIN * sy) / p[5]);
    const w = Math.min(MAX_TEXELS, Math.max(64, Math.round(bufferSize.x * Q.scale * MARGIN * sx)));
    const h = Math.min(MAX_TEXELS, Math.max(32, Math.round(bufferSize.y * Q.scale * MARGIN * sy)));
    if (!ring.length || size.x !== w || size.y !== h) {
      ring.forEach((rt) => rt.dispose());
      ring = [makeTarget(w, h), makeTarget(w, h), makeTarget(w, h)];
      ring.forEach(clearTarget);
      size.set(w, h);
    }
    uniforms.uRight.value.copy(frame.right);
    uniforms.uUp.value.copy(frame.up);
    uniforms.uFwd.value.copy(frame.fwd);
    uniforms.uTan.value.copy(frame.tan);
    uniforms.uSize.value.copy(size);
    splitStrips();
  }

  // Strip boundaries: the plate pass costs the same per texel, so rows looking up are split evenly; rows
  // looking only below the horizon cost nothing.
  let bounds = [0];
  function splitStrips() {
    const n = strips, H = size.y;
    let first = 0;
    while (first < H && !rowLooksUp(first + 1)) first++;
    bounds = [0];
    for (let k = 1; k < n; k++) bounds.push(first + Math.round(((H - first) * k) / n));
    bounds.push(H);
  }

  // Freeze the parameters of the next pass (all of them, so a pass is one consistent moment).
  function snapshot(p) {
    const u = uniforms;
    u.uTime.value = p.time;
    u.uLightDir.value.copy(p.lightDir);
    u.uLightColor.value.copy(p.lightColor);
    u.uSunEl.value = p.sunEl;
    u.uSunWeight.value = p.sunWeight;
    u.uAmbTop.value.copy(p.ambTop);
    u.uAmbBottom.value.copy(p.ambBottom);
    u.uCover.value = p.cover;
    u.uHigh.value = p.high;
    u.uAniso.value = p.aniso;
    u.uNight.value = p.night;
    u.uTurn.value = p.turn;
    u.uTurn2.value = p.turn2;
    u.uTurn3.value = p.turn3 ?? p.turn;
    u.uSetW.value = p.setW || 0;
    u.uWarm.value = p.warm || 0;
    u.uBias.value = p.bias || 0;
    u.uGold.value = p.gold || 0;
    u.uGoldTurn.value = p.goldTurn || 0;
    if (p.goldGrade) u.uGoldGrade.value.copy(p.goldGrade);
    u.uMoonDir.value.copy(p.moonDir);
    u.uMoonClear.value = p.moonClear;
    u.uHazeColor.value.copy(p.hazeColor);
    u.uHazeSunColor.value.copy(p.hazeSunColor);
    u.uHazeDir.value.copy(p.hazeDir);
    u.uHazePow.value = p.hazePow;
    u.uSkyZen.value.copy(p.skyZenith);
    u.uSkyHor.value.copy(p.skyHorizon);
    u.uSkyHorSun.value.copy(p.skyHorizonSun);
    u.uSunwardPow.value = p.sunwardPow;
  }

  function renderRows(rt, y0, y1) {
    rt.viewport.set(0, y0, rt.width, y1 - y0);
    rt.scissor.set(0, y0, rt.width, y1 - y0);
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.render(quad, quadCam);
  }
  // Rows that only look below the horizon stay cleared.
  const dir = V3();
  function rowLooksUp(y1) {
    const v = (y1 / size.y) * 2 - 1;
    for (const u of [-1, 0, 1]) {
      dir.copy(frame.fwd).addScaledVector(frame.right, u * frame.tan.x).addScaledVector(frame.up, v * frame.tan.y).normalize();
      if (dir.y > -0.036) return true;
    }
    return false;
  }

  function withRenderer(fn) {
    const prevTarget = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    fn();
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
  }

  // One strip of the pass in progress; when the pass completes it becomes the newest texture.
  // Returns true on the frame a new texture was published.
  function step() {
    if (!ring.length) return false;
    if (state.strip === 0 && pendingStrips !== strips) { strips = pendingStrips; splitStrips(); }
    const n = strips, rt = ring[state.building];
    const y0 = bounds[state.strip], y1 = bounds[state.strip + 1];
    if (y1 > y0 && rowLooksUp(y1)) withRenderer(() => renderRows(rt, y0, y1));
    state.strip++;
    state.framesSinceSwap++;
    api.mix = Math.min(1, state.framesSinceSwap / (held ? Math.min(n, HELD_FADE_FRAMES) : n));
    if (state.strip < n) return false;
    publish();
    return true;
  }
  function publish() {
    // ring order: [older shown, newer shown, building] rotates
    const built = state.building;
    const newer = (built + 2) % 3; // previously newest
    api.textures[0] = ring[newer].texture;
    api.textures[1] = ring[built].texture;
    state.building = (built + 1) % 3;
    state.strip = 0;
    state.framesSinceSwap = 0;
    api.mix = 0;
    api.ready = true;
  }
  // A whole pass at once (resize, a still): shown immediately, no cross-fade.
  function rebuildNow(p) {
    if (!ring.length) return;
    snapshot(p);
    const rt = ring[state.building];
    withRenderer(() => renderRows(rt, 0, size.y));
    showBuilt();
  }
  // The same at start-up, ROWS_PER_PAUSE rows between yields so the page (and the loader) keeps painting.
  async function rebuildAsync(p, pausing = pause) {
    if (!ring.length) return;
    snapshot(p);
    const building = state.building, rt = ring[building];
    for (let y = 0; y < size.y; y += ROWS_PER_PAUSE) {
      const y1 = Math.min(size.y, y + ROWS_PER_PAUSE);
      if (rowLooksUp(y1)) withRenderer(() => renderRows(rt, y, y1));
      await pausing();
      if (state.building !== building || ring[building] !== rt) return; // re-configured meanwhile
    }
    showBuilt();
  }
  function showBuilt() {
    publish();
    api.textures[0] = api.textures[1];
    api.mix = 1;
    state.framesSinceSwap = strips;
  }
  // Frames per pass from the next pass on (the per-frame cost scales with 1 / n); 0 = the tier's default.
  function setPassFrames(n) { pendingStrips = n > 0 && Number.isFinite(n) ? Math.max(4, Math.round(n)) : Q.strips; }
  // The light is static (clock held): fade new passes in quickly (see HELD_FADE_FRAMES).
  function setHeld(h) { held = !!h; }
  // Abandon the pass in progress (its snapshot is stale): the next step() starts a new one.
  function restart() { state.strip = 0; }

  // A new tier changes the cache resolution (the plates stay as loaded).
  function setQuality(q) {
    const next = QUALITY[(q && q.tier) || 'medium'] || QUALITY.medium;
    if (next === Q) return false;
    Q = next;
    pendingStrips = Q.strips;
    return true; // caller re-configures (resolution changed)
  }

  function dispose() {
    ring.forEach((rt) => rt.dispose());
    tex.forEach((t) => { t.dispose(); if (t.image && t.image.close) t.image.close(); });
    noiseTex.dispose();
    material.dispose(); quadGeo.dispose();
  }

  return api;
}
