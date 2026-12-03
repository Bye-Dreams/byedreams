// ─────────────────────────────────────────────────────────────────────────────
//  Contact world — js/worlds/contact.js (v11, docs/BRIEF_V11.md decision 3 and Part E.5; reference 34 is
//  the guide for composition, values and light, never the pixels)
//
//  A full world (the cove is paused while it is up): a windswept hill above the world at blue hour.
//  Seen from low among the grass, tilted up: the hill rises high on the left and falls away to the
//  right over the lower third, tall feathery dune plumes against the cloud, a great band of cumulus with
//  peach-lit crowns, a violet-grey body and a deep blue-grey underside across the middle, wisps in a deep
//  indigo sky, a thin crescent moon high on the right. ONE look whatever the cove's hour. The camera is
//  fixed; only nature moves. The UI is hidden until asked (js/ui/sections/contact.js: a quiet "Get in
//  touch" in the cloud opens the words, written across the cloud's calm body where 34 writes them).
//
//  Layers:
//    1 · hill     contact-hill.js: the slope, ~35 k blades of several species, plumes, broad-leaf clumps,
//                 seed stalks, low bushy masses, flowers, a few out-of-focus near stems, in the shared wind
//                 field (contact-field.js → js/lib/wind-field.js); drawn ALONE into a 4× MSAA target over a
//                 transparent clear
//    2 · sky      computed in the copy to the screen, only where the hill leaves it uncovered (BG_GLSL):
//                 the open sky's gradient (deep indigo above, dusty blue toward the crest), a few stars and a
//                 faint hint of the Milky Way (galaxy.webp), and the moon (moon.webp, the real near side lit as
//                 a sphere into a thin crescent, earthshine, a small glow), all fixed; over them three strips
//                 built from cloud photography by tools/contact_sky.py, each composited over what lies behind
//                 (so a cloud passing the moon hides it): the FAR strip (PANO 'far': high dusk wisps and
//                 wind-drawn stratocumulus streaks), the LOW strip (PANO 'low', v11h: rows of far cumulus banks
//                 between the band's base and the hill) and the BAND, a 9216-texel seamless panorama of cumulus
//                 ending in a ragged base above the crest (PANO 'band'), sliding right 2.4 times faster than the
//                 far strip (parallax), breathing (a slowly evolving displacement reshapes its billows a few
//                 pixels), the light on its crowns coming and going a little. v11h (Part H): the sky and the
//                 clouds a little darker (SKY_K, CLOUD_K); no calm zone or press under the words any more
//  Motion of the sky: the panoramas slide steadily (band ≈ 1 design frame per 105 s: ~15 px/s at 1600
//  wide, readable within a few seconds and still calm); they wrap with no seam, and their loops (7.2, 14 and
//  17 min) never line up the same way twice. The band is a continuous body with great crowns rising out of
//  it about 0.45 frame widths apart all along the strip, so every moment holds 34's composition (a big lit
//  band across the middle, open sky above). The texture coordinate runs unbounded on a repeating texture
//  (no fract(): no mip seam), its offset kept modulo the strip's length.
//
//  The way in and out (def.cover, worlds.js coverTransition): big clouds roll in over the screen (the
//  cove, or the hill on the way out), then part to reveal the other side. Drawn in the cover's own layer
//  on a 2D canvas (3/4 of the window's size) from the band's own masses (assets/contact/veil.webp), no
//  second WebGL context. Reduced motion / Still: the framework's plain fades, and nature nearly still.
//
//  Sound: js/audio/audio-contact.js (switched by audio.js on 'world:changed'); it reads the same wind at
//  the same clock (contact-field.js clock, written here every frame).
//  Header ink: env.worldLum = 'blue' asks the shell's backdrop probe (js/ui/backdrop.js) to read this
//  world as a dusk (light ink over a darker sky).
// ─────────────────────────────────────────────────────────────────────────────
import { composition, VIEW, PANO, MOON, framesOf } from './contact-layout.js';
import { createHill } from './contact-hill.js';
import { clock as fieldClock } from './contact-field.js';
import { loadTexture } from '../lib/assets.js';
import { windSwell } from '../lib/wind-field.js';

const START_T = 64;            // seconds into the breeze the visit opens on (a gust front is crossing)
const STILL_RATE = 0.04;       // reduced motion: nature nearly still
const DURATION = 700;          // the framework's plain dissolve (only used under Still: the cover replaces it)
const VEIL_URL = 'assets/contact/veil.webp';
const MOON_URL = 'assets/contact/moon.webp';       // tools/contact_sky.py --moon (NASA SVS CGI Moon Kit, LROC)
const GALAXY_URL = 'assets/contact/galaxy.webp';
// (v11q, Part Q: "why are there still so many grey areas", owner screenshot 67) where the band panorama is a flat filled
// body, the cumulus' own photographed light and shade is laid in (tools/contact_cloud_detail.py: both from the band)
const BAND_FLAT_URL = 'assets/contact/pano-band-flat.webp?v=11z5';
// (v11q, Part Q; owner, later: "no interactions with the grass and stuff for now") the pointer's push on the grass and
// plants (contact-hill.js pointer, contact-plants.js PUSH_GLSL) stays built but OFF: no listener while this is false
const POINTER_PUSH = false;
const DETAIL_URL = 'assets/contact/cloud-detail.webp?v=11z5';   // tools/contact_sky.py --galaxy (ESO / S. Brunier, eso0932a)
// (v11h, Part H) the whole sky a little darker, blue hour, moody: the open sky and the clouds are scaled by these
// (display values) in the copy; the hill is the hill's own (contact-hill.js)
const SKY_K = 0.8;
const CLOUD_K = 0.84;
// v11h: no calm zone, press or luminance cap under the words any more (the owner: no shadow behind the form that
// hides the clouds). The words keep their legibility with a close text shadow in css/s-contact.css.

const QUAD_VS = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;
// The value noise's lattice is hashed on INTEGERS (v11 fix round 2): the old float hash (fract of a product)
// gave neighbouring cells slightly different values for the same lattice point when the compiler fused
// i + 1 into the multiply, so the noise jumped at cell borders, and the crowns' light, which follows it, was
// cut by straight vertical lines travelling across the sky. The float hash is kept only for the dither.
const NOISE_GLSL = /* glsl */`
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ihash(ivec2 c) {
  uvec2 q = uvec2(c + 65536);
  uint h = q.x * 1597334677u ^ q.y * 3812015801u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return float(h) * (1.0 / 4294967295.0);
}
float vnoise(vec2 p) {
  vec2 fl = floor(p), f = p - fl; f = f * f * (3.0 - 2.0 * f);
  ivec2 i = ivec2(fl);
  return mix(mix(ihash(i), ihash(i + ivec2(1, 0)), f.x), mix(ihash(i + ivec2(0, 1)), ihash(i + ivec2(1, 1)), f.x), f.y);
}`;

// The whole sky, computed in the final copy pass, only where the hill leaves it uncovered (the hill is drawn
// alone into the MSAA target over a transparent clear; computing the sky there would cost four samples'
// bandwidth and the hidden lower third). v11h (Part H), back to front:
//   1 · the open sky (fixed): deep indigo above, dusty blue toward the crest, a little lighter toward the right
//   2 · a few stars and a very faint hint of the Milky Way in the open sky (fixed; never through a cloud: they
//       are weighted by the clouds' transmittance cubed, so a thin veil already hides them)
//   3 · the moon: the real near side (moon.webp, LROC) lit as a sphere into a thin crescent, a faint earthshine
//       on its dark side, the sky's own air in front of it (no dark disc, no halo of shadow), a small soft glow
//   4 · the far strip (wisps and wind-drawn streaks), the low strip (far banks above the hill), the band: each
//       composited over what lies behind, so a cloud passing the moon hides it
// A strip slides right (its offset, design frames), its texture coordinate unbounded on a repeating texture;
// it breathes (a slowly evolving displacement in the cloud's own coordinates, so it travels with the cloud).
// Light is added in linear (stars, moon, glow) and the result returned as display values.
const BG_GLSL = /* glsl */`
uniform sampler2D tFar, tLow, tBand, tMoon, tGal, tBandFlat, tDetail;
uniform vec2 uView;
uniform vec4 uFrame;       // the design frame x, y, w, h (CSS px)
uniform vec4 uMoon;        // x, y (CSS px from the top left), radius (px), unused
uniform vec3 uSun;         // toward the sun in the moon's frame (x right, y up, z toward the viewer)
uniform vec3 cMoon;        // the moonlight's colour (linear)
uniform float uTime, uFade, uSkyK, uCloudK, uStarK, uGalK;
uniform vec4 uFarP, uLowP, uBandP; // per strip: offset, length (frames), vspan, unused
uniform vec4 uFarF, uLowF, uBandF; // per strip: flow amplitude, flow frequency, crown light, finer octave weight
${NOISE_GLSL}
// (34's dusky indigo, sampled: tools/contact_sky.py SKY_STOPS, the same stops; lighter toward the right)
vec3 sky(float v, float u) {
  vec3 c0 = vec3(42.0, 63.0, 102.0) / 255.0, c1 = vec3(52.0, 74.0, 116.0) / 255.0, c2 = vec3(64.0, 84.0, 128.0) / 255.0;
  vec3 c3 = vec3(78.0, 92.0, 136.0) / 255.0, c4 = vec3(86.0, 98.0, 140.0) / 255.0;
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.3, v));
  c = mix(c, c2, smoothstep(0.3, 0.55, v));
  c = mix(c, c3, smoothstep(0.55, 0.75, v));
  c = mix(c, c4, smoothstep(0.75, 1.0, v));
  return c * (0.86 + 0.28 * clamp(u, 0.0, 1.0));
}
// a strip's texture coordinate at the design-frame uv (and its cloud-space coordinate q, for the noise)
vec2 stripUv(vec2 fuv, vec4 P, vec4 F, out vec2 q) {
  q = vec2((fuv.x - P.x) * 16.0 / 9.0, fuv.y) * F.y;
  float t = uTime;
  vec2 w1 = vec2(vnoise(q + vec2(0.0, t * 0.021)), vnoise(q + vec2(7.3, 2.1) + vec2(t * 0.017, 0.0))) - 0.5;
  // (the finer octave only where F.w asks for it: the band; the others breathe on one octave)
  vec2 w2 = F.w > 0.0 ? vec2(vnoise(q * 2.7 + vec2(3.1, t * 0.05)), vnoise(q * 2.7 + vec2(1.7, 9.2) - vec2(t * 0.043, 0.0))) - 0.5 : vec2(0.0);
  vec2 dsp = (w1 + F.w * w2) * F.x;
  return vec2((fuv.x - P.x + dsp.x * 9.0 / 16.0) / P.y, 1.0 - min(fuv.y + dsp.y, P.z * 0.998) / P.z);
}
vec4 strip(sampler2D tx, vec2 fuv, vec4 P, vec4 F, out vec2 uv, vec2 dpx, float sharp) {
  uv = vec2(0.0);
  if (fuv.y >= P.z) return vec4(0.0);
  vec2 q;
  uv = stripUv(fuv, P, F, q);
  // (v11q, Part Q "a bit blurry sometimes") read a little toward the sharper mip: the strips are ~1.4 texels per
  // pixel at 16:9, where the trilinear blend had been half-way into the next, blurrier level
  vec4 s = texture(tx, uv, -0.6);
  // (v11t, Part T "those clouds are way too blurry") the frame is drawn at the tier's render scale and stretched to the
  // window: a small unsharp mask at the drawn pixel's own spacing restores the photographs' crispness
  if (sharp > 0.0 && s.a > 0.01) {
    vec2 d = vec2(dpx.x / P.y, dpx.y / P.z);
    vec4 n1 = texture(tx, uv + vec2(d.x, 0.0), -0.6), n2 = texture(tx, uv - vec2(d.x, 0.0), -0.6);
    vec4 n3 = texture(tx, uv + vec2(0.0, d.y), -0.6), n4 = texture(tx, uv - vec2(0.0, d.y), -0.6);
    // (v11u: only inside the cloud: at a silhouette the neighbours are the bled colour of the sky side, and the
    // unsharp mask drew a thin bright ring along the lit crowns)
    float solid = smoothstep(0.85, 0.99, min(min(min(n1.a, n2.a), min(n3.a, n4.a)), s.a));
    s.rgb = clamp(s.rgb + sharp * solid * (s.rgb - 0.25 * (n1.rgb + n2.rgb + n3.rgb + n4.rgb)), 0.0, 1.0);
  }
  if (F.z > 0.0 && s.a > 0.002) {
    // the light on the lit crowns comes and goes a little (warm texels only)
    float warm = clamp((s.r - s.b) * 4.0 + 0.15, 0.0, 1.0);
    s.rgb *= 1.0 + F.z * (vnoise(q * 1.3 + vec2(uTime * 0.03, -uTime * 0.012)) - 0.5) * warm;
  }
  return s;
}
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toDisp(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
// the stars: one candidate per cell of the design frame (cells ~1/90 of its width), most cells empty, a steep
// brightness distribution (a handful clear, many barely there), each a tiny round point; a slow faint scintillation
vec3 stars(vec2 vPx) {
  float cs = uFrame.z / 90.0;
  vec2 g = (vPx - uFrame.xy) / cs;
  vec2 cell = floor(g);
  ivec2 ic = ivec2(cell) + ivec2(4096);
  float pr = ihash(ic);
  // (v11k, Part K "slightly bit more stars") the cells up to 0.11 keep their stars as they were; the cells from
  // 0.11 to 0.155 add about 40 % more, all of them faint
  if (pr > 0.155) return vec3(0.0);
  vec2 pos = cell + 0.18 + 0.64 * vec2(ihash(ic + ivec2(17, 3)), ihash(ic + ivec2(5, 29)));
  float hb = ihash(ic + ivec2(11, 7));
  float b = pr > 0.11 ? 0.025 + 0.1 * hb * hb : pow(hb, 7.0);
  float r = length((g - pos) * cs);
  float tw = 1.0 + 0.18 * (vnoise(cell * 3.1 + vec2(uTime * 0.6, 0.0)) - 0.5);
  float sig = 0.62 + 0.25 * b;
  vec3 tint = mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.93, 0.84), ihash(ic + ivec2(23, 13)));
  return tint * (0.03 + 0.85 * b) * tw * exp(-r * r / (sig * sig));
}
vec3 skyAt(vec2 vPx) {
  vec2 fuv = (vPx - uFrame.xy) / uFrame.zw;
  vec3 c = sky(fuv.y, fuv.x);
  // the air is never perfectly even: a very broad, faint unevenness
  c *= (0.985 + 0.03 * vnoise(fuv * vec2(2.2, 3.0) + 3.7)) * uSkyK;
  // the strips first (their cover decides where the stars may show)
  vec2 fuvS, luvS, buv;
  vec2 dpx = vec2(abs(dFdx(fuv.x)), abs(dFdy(fuv.y)));
  vec4 f = strip(tFar, fuv, uFarP, uFarF, fuvS, dpx, 0.0);
  vec4 l = strip(tLow, fuv, uLowP, uLowF, luvS, dpx, 0.25);
  vec4 b = strip(tBand, fuv, uBandP, uBandF, buv, dpx, 0.4);   // (v11w: definition back in the lit parts; interior only)
  // (v11q, Part Q, 67) the band's flat filled bodies take the photographed cumulus' own small light and shade (at the
  // photographs' scale, travelling with the cloud), over broad soft billows: real cloud, not a grey fill
  // (owner 2026-11-22: "these filled in sections just look blurry and ugly ... remove it and keep the one before") -- off
  const bool BAND_DETAIL = false;
  if (BAND_DETAIL && b.a > 0.5) {
    float fl = texture(tBandFlat, buv).r * smoothstep(0.55, 0.95, b.a);
    if (fl > 0.02) {
      vec2 dq = vec2(buv.x * uBandP.y * 1.7778 / 0.6135, (1.0 - buv.y) * uBandP.z / 0.3067) * 0.7;   // (a little larger than the photographs' own grain)
      float d1 = texture(tDetail, dq).r - 0.5;
      float d2 = texture(tDetail, dq * 0.53 + vec2(0.37, 0.21)).r - 0.5;
      float lit = texture(tDetail, dq * 0.53 + vec2(0.37, 0.21 + 0.035)).r - 0.5 - d2;   // (lighter where it rises toward the light above)
      float big = vnoise(dq * vec2(0.9, 1.6) + 3.7) - 0.5;
      // (soft: a lift where the cloud's own lumps catch the light, a gentler shade between them)
      float m = 0.12 * d1 + 0.16 * d2 + 0.28 * lit + 0.2 * big;
      b.rgb *= 1.0 + fl * (m > 0.0 ? m : 0.55 * m);
    }
  }
  float tr = (1.0 - f.a) * (1.0 - l.a) * (1.0 - b.a);
  vec3 lin = toLin(c);
  // the open sky's lights (linear): only high in the open sky, and only where the clouds leave it clear
  float high = 1.0 - smoothstep(0.18, 0.55, fuv.y);
  vec2 m = (vPx - uMoon.xy) / uMoon.z;
  float d = length(m);
  if (tr > 0.01 && high > 0.0) {
    float clear = tr * tr * tr * high;
    // the Milky Way's hint: a stretch of its glow and dust lanes crossing the upper left, tilted
    vec2 gp = fuv - vec2(0.3, 0.1);
    gp = mat2(0.906, 0.423, -0.423, 0.906) * gp;                  // ~25 degrees
    vec2 guv = vec2(gp.x / 1.25 + 0.5, gp.y / 0.62 + 0.5);
    if (guv.x > 0.0 && guv.x < 1.0 && guv.y > 0.0 && guv.y < 1.0) {
      float gl = texture(tGal, vec2(guv.x, 1.0 - guv.y)).r;
      gl = max(gl * gl - 0.02, 0.0);
      lin += vec3(0.8, 0.82, 1.0) * gl * uGalK * clear;
    }
    // (owner Part L: the moon is only its lit crescent; the dark side is see-through, so stars show behind it.
    //  They thin out only right at the lit crescent, not in a ring round the whole disc)
    vec2 lsS = normalize(vec2(uSun.x, -uSun.y));
    float rS = max(length(m - lsS * 0.78) - 0.28, 0.0);
    lin += stars(vPx) * uStarK * clear * smoothstep(0.05, 1.2, rS);
  }
  // the moon: sky air in front of it, the lit crescent and earthshine added (linear)
  if (d < 6.0) {
    float aa = 1.1 / uMoon.z;
    float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.4, d);
    if (disc > 0.0) {
      vec2 mm = m / max(d, 1.0);
      float z = sqrt(max(0.0, 1.0 - dot(mm, mm)));
      vec3 N = vec3(mm.x, -mm.y, z);
      // (a slight atmospheric softening: a coarser mip of the albedo)
      float alb = texture(tMoon, vec2(0.5 + 0.5 * mm.x, 0.5 - 0.5 * mm.y), 0.6).r;
      alb = alb * alb;
      float mu0 = dot(N, uSun);
      // Lommel-Seeliger (the moon's flat, bright-to-the-limb look), the terminator a touch soft
      float ls = 2.0 * max(mu0, 0.0) / (max(mu0, 0.0) + z + 0.05);
      ls *= smoothstep(-0.04, 0.1, mu0);
      // (no earthshine: owner Part L, the dark side must not read as a disc)
      vec3 moon = cMoon * (min(ls, 1.4) * 1.05) * (0.35 + 1.1 * alb);
      lin += moon * disc;
    }
    // a small soft glow in the air round the LIT crescent (no wide halo); it does not follow the disc's outline,
    // so the dark side never shows as a lighter disc
    vec2 ls2 = normalize(vec2(uSun.x, -uSun.y));
    float r1 = max(length(m - ls2 * 0.78) - 0.28, 0.0);
    lin += cMoon * (0.02 * exp(-r1 * 3.0) + 0.005 * exp(-r1 * 0.9));
  }
  c = toDisp(lin);
  // the clouds over it all (display values), each darker for the hour; the moon's glow lights their thin parts
  float glowK = d < 7.0 ? 0.06 * exp(-max(d - 1.0, 0.0) * 1.1) : 0.0;
  vec3 gc = toDisp(cMoon) * glowK;
  if (f.a > 0.002) c = mix(c, f.rgb * uCloudK + gc * (1.0 - f.a), f.a);
  if (l.a > 0.002) c = mix(c, l.rgb * uCloudK, l.a);
  if (b.a > 0.002) c = mix(c, b.rgb * uCloudK + gc * (1.0 - b.a), b.a * uFade);
  return c;
}`;

// The copy to the screen: the hill over the sky, a gentle vignette and a 1-LSB dither. (v11h: no calm zone and
// no luminance cap under the words any more.)
const COPY_FS = /* glsl */`
precision highp float;
in vec2 vUv;
uniform sampler2D tSrc;
out vec4 fragColor;
${BG_GLSL}
void main() {
  // the hill (premultiplied over a transparent clear), and the sky only where it shows through
  vec4 h = texture(tSrc, vUv);
  vec3 c = h.rgb;
  vec2 vPx = vec2(vUv.x, 1.0 - vUv.y) * uView;
  if (h.a < 0.998) c += skyAt(vPx) * (1.0 - h.a);
  vec2 d = (vUv - vec2(0.5, 0.52)) * vec2(1.0, 0.85);
  c *= 1.0 - 0.16 * smoothstep(0.32, 0.82, length(d));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  fragColor = vec4(c, 1.0);
}`;

// the moonlight (linear): a cool cream, a little bluer than daylight moonlight, for the blue hour's air
// (v11p, Part P "the moon shouldn't be that yellowish, make it whiter": a neutral, faintly cool white)
const MOON_LIGHT = [0.87, 0.89, 0.93];

let S = null;        // the built world (load once, kept across visits)

async function build(ctx) {
  const THREE = ctx.THREE, renderer = ctx.renderer;
  const W = innerWidth, H = innerHeight;
  const comp = composition(W, H);
  // (v11w, the lead: "world contact failed to load" seen intermittently) a texture that fails (a 404, or a strip read
  // while it was being rewritten) is retried twice, the retries bypassing the HTTP cache; if it still fails, the world
  // loads anyway with an empty stand-in (no clouds, or no moon / galaxy hint) and says so, instead of falling back
  // to the cove
  const empty = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };
  const tex = async (url, opts) => {
    for (let k = 0; k < 3; k++) {
      try { return await loadTexture(k ? `${url}?retry=${k}-${Date.now()}` : url, opts); } catch (err) {
        if (k === 2) { console.warn('[contact] texture unavailable, drawn without it:', url, err && (err.message || err.type || err)); return empty(); }
        await new Promise((r) => setTimeout(r, 300 + 500 * k));
      }
    }
    return empty();
  };
  const [moonTex, galTex, flatTex, detailTex, ...maps] = await Promise.all([tex(MOON_URL, { repeat: false }), tex(GALAXY_URL, { repeat: false }),
    tex(BAND_FLAT_URL, { repeat: false }), tex(DETAIL_URL, { repeat: true }), ...PANO.map((p) => tex(p.src, { srgb: false, repeat: false }))]);
  flatTex.wrapS = THREE.RepeatWrapping; flatTex.wrapT = THREE.ClampToEdgeWrapping; flatTex.needsUpdate = true;
  for (const t of [moonTex, galTex]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; }
  // the strips repeat along x (the texture coordinate runs on, unbounded) and clamp in y
  for (const m of maps) { m.wrapS = THREE.RepeatWrapping; m.wrapT = THREE.ClampToEdgeWrapping; m.anisotropy = Math.min(4, m.anisotropy || 1); m.needsUpdate = true; }

  const camera = new THREE.PerspectiveCamera(VIEW.fov, W / H, 0.05, 400);
  camera.position.set(0, VIEW.eye, 0);
  camera.rotation.set((VIEW.pitch * Math.PI) / 180, 0, 0, 'YXZ');
  camera.updateMatrixWorld();

  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(1, 1);
  const view = { value: new THREE.Vector2(W, H) };
  const frameU = { value: new THREE.Vector4() };
  const time = { value: 0 };
  const fade = { value: 1 };
  const moonU = { value: new THREE.Vector4() };
  const far = PANO.find((p) => p.id === 'far'), low = PANO.find((p) => p.id === 'low'), band = PANO.find((p) => p.id === 'band');
  const mapOf = (p) => maps[PANO.indexOf(p)];
  const layers = [far, low, band].map((p) => ({ def: p, frames: framesOf(p), P: new THREE.Vector4(p.phase, framesOf(p), p.vspan, 0), F: new THREE.Vector4(p.flow[0], p.flow[1], p.light, p.id === 'band' ? 0.5 : 0) }));
  // the sun's direction in the moon's own frame: the crescent's lit limb faces MOON.lit (screen, x right, y up),
  // the phase angle MOON.phase (degrees) leaves a thin crescent
  const ph = (MOON.phase * Math.PI) / 180, ln = Math.hypot(MOON.lit[0], MOON.lit[1]);
  const sun = new THREE.Vector3((Math.sin(ph) * MOON.lit[0]) / ln, (Math.sin(ph) * MOON.lit[1]) / ln, Math.cos(ph));
  const skyU = {
    tFar: { value: mapOf(far) }, tLow: { value: mapOf(low) }, tBand: { value: mapOf(band) }, tMoon: { value: moonTex }, tGal: { value: galTex }, tBandFlat: { value: flatTex }, tDetail: { value: detailTex },
    uView: view, uFrame: frameU, uMoon: moonU, uSun: { value: sun }, cMoon: { value: new THREE.Vector3(...MOON_LIGHT) },
    uTime: time, uFade: fade, uSkyK: { value: SKY_K }, uCloudK: { value: CLOUD_K }, uStarK: { value: 1 }, uGalK: { value: 0.03 },
    uFarP: { value: layers[0].P }, uLowP: { value: layers[1].P }, uBandP: { value: layers[2].P },
    uFarF: { value: layers[0].F }, uLowF: { value: layers[1].F }, uBandF: { value: layers[2].F },
  };
  let layoutNow = comp;
  /** the strips' offsets at world time t (design frames, growing: the clouds travel to the right; the visit
   *  opens, at START_T, on each strip's phase) */
  // (v11u, owner: "the contact cloud speeds sometimes can slow down a bit … a more natural feel") each strip's drift
  // speed wanders slowly, ~0.55 … 1.15 x its base: two slow waves (periods of ~20 … 60 s, different for each strip)
  // and the wind's swell, smoothed over ~8 s (calmer in the lulls). The speed is INTEGRATED into the strip's offset
  // frame by frame, so its place never jumps; a jump of the clock (a long pause, a seek) just carries on from there.
  const drift = layers.map((L, i) => ({ off: 0, sw: 0.5, w1: (2 * Math.PI) / (31 + 9 * i), w2: (2 * Math.PI) / (19 + 6 * i), p1: 1.7 * i + 0.4, p2: 2.9 * i + 1.1 }));
  let driftT = null;
  function placeLayers(t) {
    const dt = driftT == null ? 0 : t - driftT;
    driftT = t;
    const step = dt > 0 && dt < 2 ? dt : 0;
    const sw = windSwell(t);
    layers.forEach((L, i) => {
      const D = drift[i];
      if (step > 0) {
        D.sw += (sw - D.sw) * (1 - Math.exp(-step / 8));
        const k = 0.7 + 0.3 * D.sw + 0.11 * Math.sin(D.w1 * t + D.p1) + 0.07 * Math.sin(D.w2 * t + D.p2);
        D.off += L.def.speed * k * step;
      }
      L.P.x = (((L.def.phase + D.off) % L.frames) + L.frames) % L.frames;
    });
  }
  function placeFrame() {
    const f = layoutNow.frame, m = layoutNow.moon;
    frameU.value.set(f.x, f.y, f.w, f.h);
    moonU.value.set(m.x, m.y, m.r, 0);
  }
  placeFrame();

  const hill = createHill(THREE, camera);

  const copyScene = new THREE.Scene();
  const copyU = { tSrc: { value: null }, ...skyU };
  const copy = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_VS, fragmentShader: COPY_FS, uniforms: copyU, depthTest: false, depthWrite: false, toneMapped: false }));
  copy.frustumCulled = false;
  copyScene.add(copy);

  let rt = null;
  const size = new THREE.Vector2();
  function ensureTarget() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    if (rt && rt.width === w && rt.height === h) return;
    if (rt) rt.dispose();
    rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    copyU.tSrc.value = rt.texture;
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    view.value.set(w, h);
    layoutNow = composition(w, h);
    placeFrame();
    ensureTarget();
  }
  return {
    THREE, renderer, camera, ortho, layers, placeLayers, fade, time, hill, copyScene, copyU, clearColor: new THREE.Color(),
    ensureTarget, resize, get rt() { return rt; }, t: START_T, lastT: null,
  };
}

function render(ctx, w) {
  const r = w.renderer;
  w.ensureTarget();
  const pr = r.getPixelRatio();
  w.time.value = w.t;
  fieldClock.t = w.t;
  w.placeLayers(w.t);
  w.hill.update(w.t, (innerHeight * pr) / (2 * Math.tan((VIEW.fov * Math.PI) / 360)));
  const prevRT = r.getRenderTarget(), ac = r.autoClear;
  try {
    r.getClearColor(w.clearColor); const ca = r.getClearAlpha();
    r.setRenderTarget(w.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.autoClear = false;
    r.render(w.hill.scene, w.camera);
    r.setClearColor(w.clearColor, ca);
  } finally { r.autoClear = ac; r.setRenderTarget(prevRT); }
  ctx.renderToScreen(w.copyScene, w.ortho);
}

// ---------------------------------------------------------------- the way in / out: clouds roll over, then part
// Big masses of the band's own cumulus (veil.webp: its hero stretch, tools/contact_sky.py) rise and close over the screen on a soft
// violet-grey body, then drift apart and thin out. Drawn on a 2D canvas at 3/4 of the window's size in
// the cover's layer (T.layer), so the one WebGL context keeps rendering the side beneath.
let veilImg = null;
function veilImage() {
  if (!veilImg) {
    veilImg = new Image();
    veilImg.decoding = 'async';
    veilImg.src = VEIL_URL;
  }
  return veilImg;
}
//  each mass: where it starts (outside / low), where it covers, where it parts to: [u, v, scale, flip] in
//  window shares (u, v = the mass's centre; scale = its width in window widths), its brightness
const MASSES = [
  { from: [0.5, 1.7, 1.8, 0], at: [0.5, 0.55, 2.3, 0], to: [0.5, 1.8, 2.5, 0], b: 0.9 },
  { from: [-0.55, 1.25, 1.5, 0], at: [0.14, 0.66, 1.9, 0], to: [-0.85, 0.55, 2.1, 0], b: 1.0 },
  { from: [1.5, 1.2, 1.5, 1], at: [0.86, 0.64, 1.9, 1], to: [1.85, 0.55, 2.1, 1], b: 1.04 },
  { from: [0.5, 1.6, 1.6, 1], at: [0.5, 0.92, 2.0, 1], to: [0.5, 1.75, 2.3, 1], b: 0.92 },
  { from: [0.2, -0.6, 1.4, 1], at: [0.3, 0.2, 1.8, 1], to: [-0.4, -0.45, 2.0, 1], b: 1.1 },
  { from: [0.85, -0.65, 1.4, 0], at: [0.72, 0.24, 1.8, 0], to: [1.45, -0.4, 2.0, 0], b: 1.14 },
];
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function veilDraw(T, k, part) {
  const v = T.veil;
  const { g, cv } = v;
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  // the body: a soft violet-grey that thickens as the masses close, thins as they part
  const body = 0.9 * (part ? 1 - Math.min(1, part * 1.6) : Math.max(0, Math.min(1, (k - 0.4) / 0.5)));
  if (body > 0.001) {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#3d4a74'); gr.addColorStop(0.55, '#4f5884'); gr.addColorStop(1, '#3a4166');
    g.globalAlpha = body;
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  const img = v.img;
  if (img && img.complete && img.naturalWidth) {
    const ar = img.naturalHeight / img.naturalWidth;
    for (const M of MASSES) {
      const a = part ? M.at : M.from, b = part ? M.to : M.at;
      const e = part ? ease(Math.min(1, part)) : ease(k);
      const u = a[0] + (b[0] - a[0]) * e, vv = a[1] + (b[1] - a[1]) * e, s = a[2] + (b[2] - a[2]) * e;
      const ww = s * W, hh = ww * ar;
      g.save();
      g.globalAlpha = part ? Math.max(0, 1 - Math.pow(part, 1.6)) : Math.min(1, k * 2.2);
      g.filter = `brightness(${M.b})`;
      g.translate(u * W, vv * H);
      if (M.from[3]) g.scale(-1, 1);
      g.drawImage(img, -ww / 2, -hh / 2, ww, hh);
      g.restore();
    }
  }
  g.globalAlpha = 1;
}
function veilRun(T, ms, part) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      veilDraw(T, part ? 1 : k, part ? k : 0);
      if (k < 1) requestAnimationFrame(step); else resolve();
    };
    step();
  });
}
const cover = {
  async cover(T) {
    const img = veilImage();
    try { if (img.decode) await Promise.race([img.decode(), new Promise((r) => setTimeout(r, 500))]); } catch { /* drawn when ready */ }
    const cv = document.createElement('canvas');
    const sc = 0.75;
    cv.width = Math.max(2, Math.round(T.size.width * sc)); cv.height = Math.max(2, Math.round(T.size.height * sc));
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    T.layer.append(cv);
    T.veil = { cv, g: cv.getContext('2d'), img };
    await veilRun(T, T.direction === 'in' ? 1500 : 1300, false);
  },
  async reveal(T) {
    if (!T.veil) return;
    await veilRun(T, T.direction === 'out' ? 1700 : 2100, true);
  },
};

export default {
  section: 'contact',
  kind: 'full',
  cove: 'paused',
  duration: DURATION,
  veil: 0.2,
  veilColor: '#3e4870',
  // v11 Part P: the way in is the shared GL cloud veil (js/worlds/transitions.js: these same cumulus masses,
  // gathering and parting); worlds.js prefers it to `cover` below, which stays as the 2D fallback
  entrance: 'clouds',
  cover,
  // v11 Part T: once the clouds have parted, grass blades and seed heads blow away inside the hill's own scene
  // (js/worlds/scene-blow.js adds its pieces to it, depth-tested, and removes them when done)
  blowTarget: () => (S && S.hill && S.hill.scene ? { scene: S.hill.scene, camera: S.camera, clock: () => S.t } : null),
  async load(ctx) {
    if (!ctx.renderer || !ctx.THREE) throw new Error('no renderer');
    veilImage();
    if (!S) {
      S = await build(ctx);
      // compile while the cove still runs, so entering does not hitch. (v11q, Part Q: the old call compiled a scene that
      // does not exist first, threw, and so compiled nothing: the first visit froze on its shaders. Now the hill and the
      // copy, asynchronously where the browser can compile in parallel)
      try {
        S.ensureTarget();
        const r = ctx.renderer;
        if (r.compileAsync) { await r.compileAsync(S.hill.scene, S.camera); await r.compileAsync(S.copyScene, S.ortho); }
        else { r.compile(S.hill.scene, S.camera); r.compile(S.copyScene, S.ortho); }
      } catch { /* compiled on first use */ }
    }
  },
  enter(ctx) {
    S.resize();
    S.lastT = null;
    const env = ctx.env;
    env.worldLum = 'blue';       // js/ui/backdrop.js lumWeights: read the header's backdrop as a dusk
    if (ctx.layer) ctx.layer.classList.add('world-layer--contact');
    // (v11q, Part Q) the pointer pushes the grass and plants it sweeps over (contact-hill.js pointer)
    if (POINTER_PUSH) {
      if (!S.onPtr) S.onPtr = (e) => { if (S && S.hill && e.pointerType !== 'touch') S.hill.pointer(e.clientX, e.clientY); };
      addEventListener('pointermove', S.onPtr, { passive: true });
    }
    // draw the first frame right away (the cover parts on it)
    render(ctx, S);
  },
  frame(dt, t, ctx) {
    // time: the shared clock when it runs (frozen under ?freeze), nature nearly still under reduced motion
    const adv = S.lastT == null || t === S.lastT ? 0 : Math.max(0, Math.min(0.1, dt));
    S.lastT = t;
    S.t += adv * (ctx.still ? STILL_RATE : 1);
    if (ctx.canDraw) render(ctx, S);
  },
  resize() { if (S) S.resize(); },
  /** (2026-12-02) the way in is done: a strong blow across the hill now (worlds.js arrived; the hill's sound swells
   *  with it: audio-contact.js reads hillBlow) */
  gust() { if (S && S.hill && S.hill.gust) S.hill.gust(S.t); },
  exit(ctx) {
    if (ctx.env.worldLum === 'blue') ctx.env.worldLum = null;
    if (S && S.onPtr) removeEventListener('pointermove', S.onPtr);
    fieldClock.t = null;
  },
  /** dev: the built world (inspection; S.t is the world's clock, settable to test the motion) */
  get debug() { return S; },
};
