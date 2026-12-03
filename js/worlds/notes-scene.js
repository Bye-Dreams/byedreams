// ─────────────────────────────────────────────────────────────────────────────
//  Notes canopy — js/worlds/notes-scene.js (v11 pass 2, docs/BRIEF_V11.md Part E.4; GUIDE: reference 38)
//
//  A BUILT scene (38 sets the composition, light and palette; none of its pixels are used): sitting in a
//  moonlit meadow under a huge old tree, looking out over a misty valley at night.
//
//  Layers, drawn into one 2x MSAA target at the canvas size, then copied to the screen (grade, vignette, dither):
//    1 · sky       (2D, design-frame space) indigo gradient, the Milky Way's glow and dust (ESO panorama crop,
//                  CC BY 4.0), a crisp star field (tools/notes_scene_build.py), and (v11h) the real moon: the
//                  NASA LROC near side lit as a sphere into a crescent ((v11j, Part L) only the lit crescent is
//                  drawn: the dark side transparent, no earthshine, no aureole)
//    2 · clouds    (2.5D cards) keyed cumulus photographs graded violet-grey, lit from the moon's side,
//                  breathing (a slow displacement); (v11h) a slow seamless panorama sliding right, layer by
//                  layer, more cumulus upwind; a cloud over the moon hides it, its thin edges lit from behind;
//                  (v11j) every layer spread round the whole panorama (far banks, cumulus, mid stratocumulus,
//                  high billows, streaks): no empty stretch at any time
//    3 · far land  (2D) the valley: layered ridges, far to near (each darker and less hazed), mist lying in
//                  the folds between them and drifting, a painted tree line on the near ridge; (v11h) painted
//                  tree-line cards on the meadow's edges; (v11i) the trees on them grown and rendered as real
//                  branching trees (tools/notes_trees_blender.py, tools/notes_treeline_build.py); (v11j) single
//                  trees at their own distances and depths (TREE_SOLO), a tree line on a farther ridge too
//    4 · meadow    (3D, js/worlds/notes-meadow.js) the rolling ground, ~40 k instanced grass blades of several
//                  kinds, silver-grass plumes, small white flowers, lupins, two mossy boulders, and (v11h,
//                  js/worlds/notes-plants.js) herbs, seed heads, sparse flowers and hero clumps as geometry
//    5 · the tree  (3D, js/worlds/notes-tree.js) a procedural old tree authored on 38's composition: the
//                  trunk at the left edge, limbs sweeping overhead (v11h: lifted clear of the view), branches
//                  and twigs, scanned leaves
//  Everything moves in the shared wind (js/lib/wind-field.js, viewer space: x right, d ahead, metres; t =
//  the world clock), each kind with its own stiffness; the pointer stirs the leaves and the grass it
//  passes over (a small local gust, no glow). The camera never moves.
//
//  createCanopy(THREE, renderer) → { load(), render(t, ctx), resize(), toScreen(px, py), sample(t), state,
//                                    pointer(x, y), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { WIND_FIELD_GLSL, windSample, windDir, windSwell, setGustPulse } from '../lib/wind-field.js';
import { createTree } from './notes-tree.js';
import { createMeadow, edgeVAt } from './notes-meadow.js';

const BASE = new URL('../../assets/notes/', import.meta.url).href;
// the fixed view (16:9 design frame): low in the meadow, tilted a little up
export const DESIGN = { fov: 50, pitch: 9.5, eye: 1.0, aspect: 16 / 9 };
export const PLATE = { w: 2560, h: 1440 };           // design-frame px (the reader places its prompt in them)
const DEG = Math.PI / 180;
// (2026-12-02) the gust after a way in: strength (1 = the wind at its fullest), front speed (m/s), and how far left
// of the eye its front starts (m). (Owner, the first try at 1.0 / 9 m/s: "WAY too fast and strong, I meant more like
// those occasional strong blows": now the breeze's own fronts' speed and shape, at a big gust's strength)
export const ARRIVAL_GUST = { strength: 0.6, speed: 4.2, from: 4 };
const TV = Math.tan((DESIGN.fov / 2) * DEG), TH = TV * DESIGN.aspect;
const CP = Math.cos(DESIGN.pitch * DEG), SP = Math.sin(DESIGN.pitch * DEG);

/** the camera's vertical fov for a w×h screen: 16:9 or wider keeps the design's vertical fov (more at the
 *  sides), narrower keeps its horizontal fov (more sky and meadow) */
export function fovFor(w = innerWidth, h = innerHeight) {
  const a = w / Math.max(1, h);
  return a >= DESIGN.aspect ? DESIGN.fov : 2 * Math.atan(TH / a) / DEG;
}
/** design-frame (u, v ∈ 0..1 at 16:9) → CSS px on a w×h screen */
export function designToScreen(u, v, w = innerWidth, h = innerHeight) {
  const tv = Math.tan((fovFor(w, h) / 2) * DEG), th = tv * (w / Math.max(1, h));
  return { x: (0.5 + (u - 0.5) * (TH / th)) * w, y: (0.5 + (v - 0.5) * (TV / tv)) * h };
}
/** design px (2560×1440 frame) → CSS px (the reader lays its prompt on the meadow with it) */
export function plateToScreen(px, py, w = innerWidth, h = innerHeight) { return designToScreen(px / PLATE.w, py / PLATE.h, w, h); }
/** the world point on the ray through design (u, v), d metres ahead along the camera's axis */
export function S2W(u, v, d) {
  const xc = (2 * u - 1) * TH * d, yc = (1 - 2 * v) * TV * d;
  return [xc, DESIGN.eye + yc * CP + d * SP, yc * SP - d * CP];
}
/** world → design (u, v) */
export function W2S(x, y, z) {
  const yr = y - DESIGN.eye;
  const yc = yr * CP + z * SP, zc = -yr * SP + z * CP;          // inverse pitch
  const d = -zc;
  return { u: 0.5 + (x / d) / (2 * TH), v: 0.5 - (yc / d) / (2 * TV), d };
}
// where the moon sits (design frame) and the direction its light comes from (world, toward the moon)
export const MOON = { u: 0.884, v: 0.152, r: 0.023 };
// (Part V, owner: "try notes without the moon there") the crescent drawn or not; its light (MOON_DIR: the rims, the
// clouds' moon side) stays either way. One-line switch: true brings the disc back.
const SHOW_MOON = false;
// v11h: the sun's direction in the moon's frame (x right, y up, z toward the eye): a waxing crescent in the
// evening, its lit limb toward the lower right (the sun below the horizon there, as 38 paints it); phase
// angle 128 deg (about a fifth of the disc lit)
const SUN_M = (() => { const a = 128 * Math.PI / 180, d = [0.7, -0.714]; return [Math.sin(a) * d[0], Math.sin(a) * d[1], Math.cos(a)]; })();
export const MOON_DIR = (() => { const p = S2W(MOON.u, MOON.v, 1); const v = [p[0], p[1] - DESIGN.eye, p[2]]; const n = Math.hypot(...v); return v.map((c) => c / n); })();

// ---------------------------------------------------------------- 2D layers (sky, clouds, far land)
const QUAD_VS = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;
// the background quads sit on the far plane: drawn after the 3D layers, they are rejected wherever the tree or
// the meadow is in front (early depth test), so only the visible sky / cloud / far land is shaded
const BACK_VS = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 1.0, 1.0); }`;
// the far land only shades its band of the frame (design v 0.6..0.82)
const FAR_VS = /* glsl */`
uniform vec2 uFovK;
out vec2 vUv;
void main() {
  vec2 d = vec2(-1.0 + uv.x * 3.0, 0.6 + (1.0 - uv.y) * 0.22);
  vec2 s = 0.5 + (d - 0.5) * uFovK;
  vUv = vec2(s.x, 1.0 - s.y);
  gl_Position = vec4(s.x * 2.0 - 1.0, 1.0 - s.y * 2.0, 1.0, 1.0);
}`;
// screen uv → design (u, v): the same rays as the 3D camera, whatever the screen's shape
const DESIGN_GLSL = /* glsl */`
uniform vec2 uFovK;          // (TH_design / th_screen, TV_design / tv_screen)
vec2 toDesign(vec2 suv) { vec2 s = vec2(suv.x, 1.0 - suv.y); return 0.5 + (s - 0.5) / uFovK; }
`;
// fix round 1: the lattice hash is an integer hash. The old fract(sin-like) float hash is chaotic, and the
// compiler re-associating (i + 1) * k gave the two sides of a lattice line different values: the far ridges
// showed vertical steps there.
const NOISE_GLSL = /* glsl */`
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 32768);
  uint h = q.x * 1597334677u ^ q.y * 3812015801u;
  h = (h ^ (h >> 16u)) * 0x45d9f3bu; h ^= h >> 16u; h *= 0x45d9f3bu; h ^= h >> 16u;
  return float(h) * (1.0 / 4294967295.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
`;

const SKY_FS = /* glsl */`
precision highp float;
in vec2 vUv;
uniform sampler2D tMW, tMoon;
uniform float uTime, uMotion;
uniform vec3 uMoon;          // design u, v, radius (in v units)
uniform vec3 uSunM;          // the sun's direction in the moon's frame
uniform float uShowMoon;     // (Part V) 0: the crescent is not drawn
uniform vec2 uAspectD;       // (16/9, 1)
out vec4 fragColor;
${DESIGN_GLSL}
${NOISE_GLSL}
// one star per cell (or none): its place inside the middle of the cell, its brightness mostly faint
float starLayer(vec2 pd, float cell, float prob, float ppd, float seed, float sizeK) {
  vec2 c = floor(pd / cell);
  if (hash(c + seed) > prob) return 0.0;
  vec2 o = vec2(hash(c + seed + 17.0), hash(c + seed + 31.0)) * 0.5 + 0.25;
  float dpx = length(pd - (c + o) * cell) * ppd;
  float b = hash(c + seed + 53.0); b = b * b * b;
  float rad = 0.32 + sizeK * b;
  // (Part U: "the bigger stars ... blurry") a solid core with only a hair of falloff (a quarter pixel each side)
  return (1.0 - smoothstep(rad - 0.25, rad + 0.25, dpx)) * (0.22 + 0.78 * b);
}
void main() {
  vec2 d = toDesign(vUv);
  float v = d.y;
  // 38's night: deep indigo at the zenith, a violet-blue toward the far land
  vec3 zen = vec3(0.06, 0.09, 0.21), mid = vec3(0.09, 0.14, 0.31), low = vec3(0.21, 0.27, 0.46);
  vec3 col = mix(zen, mid, smoothstep(-0.25, 0.42, v));
  col = mix(col, low, smoothstep(0.36, 0.68, v));
  vec3 air = col;              // the air's own light (in front of the moon too)
  vec2 md = (d - uMoon.xy) * uAspectD;
  float rm = length(md);
  float r = uMoon.z;
  // v11h, the moon (Part H: "realistic, not pasted on"): the real near side (NASA SVS CGI Moon Kit, LROC
  // mosaic, assets/notes/moon.webp) lit as a sphere by the sun (Lommel-Seeliger: the lunar regolith's
  // flat, bright limb), a soft terminator, the rest of the disc in faint earthshine; the air in front of it
  // keeps the sky's own light (so the dark limb is never darker than the sky: no dark disc, no ring)
  vec2 p = vec2(md.x, -md.y) / r;
  float pl = length(p);
  float pxr = max(fwidth(d.y) / r, 1e-4);
  float cover = 1.0 - smoothstep(1.0 - 1.4 * pxr, 1.0 + 0.4 * pxr, pl);
  // the Milky Way: glow and dust lanes (violet, faint), then the stars (behind the moon: hidden by it)
  vec3 mw = texture(tMW, vec2(clamp(d.x, 0.0, 1.0), 1.0 - clamp(d.y, 0.0, 1.0))).rgb;
  float inside = step(0.0, d.x) * step(d.x, 1.0) * step(0.0, d.y) * step(d.y, 1.0);
  float ml = dot(mw, vec3(0.33));
  // (v11j, Part Q: "the stars or galaxy ... it's still really blurry") the ESO crop is low resolution: it now gives
  // only the band's large shape and colour; its texture is generated here at the screen's resolution: billowy
  // star clouds, a fine grain, and dark dust lanes winding through the band
  vec2 mq = d * vec2(1.7778, 1.0);
  float bandN = smoothstep(0.03, 0.3, ml);
  float sc = fbm(mq * 22.0 + 4.1);
  float fine = vnoise(mq * 150.0);
  float lanes = smoothstep(0.5, 0.7, fbm(mq * 8.5 + vec2(3.7, 1.3)));
  float mwK = max(0.0, 0.5 + 1.0 * (sc - 0.5) + 0.3 * (fine - 0.5)) * (1.0 - 0.7 * lanes * bandN);
  // (Part U: the band's soft glow read as blur) the texture's glow only a faint tint; the band is drawn by crisp
  // structure instead: dense pin-point star clouds (below, in the stars) thinned by the dark lanes
  vec3 mwAdd = (mix(vec3(ml), mw, 0.45) * vec3(0.78, 0.72, 1.0)) * 0.19 * mwK * inside;   // (U4: ~55% of the old glow)
  col += mwAdd;
  air += mwAdd;              // (its diffuse glow is kept over the disc too: the disc is never a dark hole)
  // (Part Q) the stars are generated too, crisp at any screen size: each a disc measured in SCREEN pixels (its
  // radius by its brightness, its edge one pixel soft), fixed in the design frame; many faint ones (more in the
  // Milky Way's band) and fewer bright ones. (The star texture's soft dots are retired.)
  vec2 pd = d * vec2(2560.0, 1440.0);
  float ppd = 1.0 / max(fwidth(pd.x), 1e-4);                  // screen px per design px
  // (points, not discs: a bright star is brighter more than it is bigger; at most ~2 px across)
  // (Part U: "I do want a bit more stars back") about 1.7x the field; a little denser along the band
  // (U4: "more stars and the starry night and galaxy") about 1.5x again
  float st = starLayer(pd, 11.0, 0.5 + 0.4 * bandN, ppd, 0.0, 0.35) * 0.42 + starLayer(pd, 34.0, 0.62, ppd, 101.0, 0.75);
  // the Milky Way's star clouds: many faint sharp points, densest in its bright clouds, gone in the dust lanes
  float mwDen = bandN * smoothstep(0.35, 0.75, sc) * (1.0 - 0.85 * lanes) * inside;
  st += starLayer(pd, 4.0, 0.85 * mwDen, ppd, 211.0, 0.1) * 0.34 + starLayer(pd, 7.0, 0.75 * mwDen, ppd, 307.0, 0.2) * 0.42;
  // scintillation: a few % of a star's own light, slow, each star its own phase (no blinking)
  float tw = 1.0 + (vnoise(d * vec2(900.0, 506.0) + vec2(uTime * 0.7, -uTime * 0.45)) - 0.5) * 0.32 * uMotion;
  float horizonDim = 1.0 - smoothstep(0.5, 0.66, v);
  // (the stars near the moon drowned a little by its light in the air; v11j Part L: not behind its dark side,
  // which is transparent: only the lit crescent is drawn)
  float nearMoon = 1.0 - 0.3 * uShowMoon * exp(-max(rm - r, 0.0) * 30.0);
  col += vec3(0.86, 0.88, 1.0) * st * tw * (0.62 + 0.38 * horizonDim) * horizonDim * nearMoon;
  cover *= uShowMoon;
  if (cover > 0.0) {
    vec2 q = p * min(1.0, 1.0 / max(pl, 1e-4));
    vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
    // (a hair of softening: the image a touch out of focus through the air)
    vec3 alb = texture(tMoon, q * 0.49 + 0.5, 0.35).rgb;
    float mu0 = dot(n, uSunM), mu = max(n.z, 0.06);
    float ls = max(mu0, 0.0) / (max(mu0, 0.0) + mu) * 2.0;
    // v11j (Part L: "why can't you just put it as the moon thing itself, and not that circle"): ONLY the lit
    // crescent is drawn. The dark side is fully transparent (no earthshine, no disc: the stars and the sky show
    // through it); the crescent's coverage follows its light, so the terminator fades out softly
    float term = smoothstep(-0.05, 0.11, mu0);
    float I = ls * term;
    // (Part P: "shouldn't be that yellowish, make it whiter") neutral, a touch cool: the albedo's own colour
    // dropped, the light a cool white
    vec3 sunlit = vec3(dot(alb, vec3(0.3333))) * I * vec3(0.96, 0.98, 1.0);
    vec3 m = sunlit * 2.7;
    m = 1.0 - exp(-m * 1.9);                                     // the bright limb rolls off, never clips
    // the air's colour over it (a moon seen through the night air is never paper white); (Part M: "be a little
    // whiter": a lighter tint, and less of the blue sky laid over it)
    m *= mix(vec3(1.0), vec3(0.93, 0.95, 1.0), 0.2);
    float lit = cover * smoothstep(0.0, 0.35, I);
    col = mix(col, air * 0.4 + m * (1.0 - air * 0.4), lit);
  }
  // (v11j Part L: no aureole and no halo round it)
  fragColor = vec4(col, 1.0);
}`;

// a cloud card: a keyed photograph (alpha = the cloud, rgb = its own light), graded to the night
const CLOUD_VS = /* glsl */`
uniform vec4 uRect;          // design x0, y0, w, h
uniform vec2 uFovK;
uniform vec2 uShift;         // drift (design units)
uniform float uSkew;         // shear: design v per design u across the card (a streak drawn along the wind)
out vec2 vUv;
out vec2 vD;
void main() {
  vUv = uv;
  vec2 d = vec2(uRect.x + uv.x * uRect.z, uRect.y + (1.0 - uv.y) * uRect.w + uSkew * (uv.x - 0.5) * uRect.z) + uShift;
  vD = d;
  vec2 s = 0.5 + (d - 0.5) * uFovK;
  gl_Position = vec4(s.x * 2.0 - 1.0, 1.0 - s.y * 2.0, 1.0, 1.0);
}`;
const CLOUD_FS = /* glsl */`
precision highp float;
in vec2 vUv;
in vec2 vD;
uniform sampler2D tMap;
uniform float uTime, uMotion, uFlow, uOpacity, uKey, uFadeT;
uniform vec4 uSub;           // the part of the photograph on this card: u0, v0, u1, v1 (u0 > u1 mirrors it)
uniform vec3 cShadow, cMid, cLight;
uniform vec4 uFade;          // fade edges: left, right, top, bottom widths (uv)
uniform float uLow;          // fade toward the far land (design v where it is gone)
uniform vec3 uMoon;
uniform float uWisp, uFlat;  // (Part T) how much the thinning parts feather into vapour; a flat base at this card v
uniform float uTopClear;     // (Part U2) 1: this card thins away in the top-centre sky (the high drifting layers)
uniform float uShowMoon;     // (Part V) without the disc, no silver edge round where it would be
uniform float uSimpLow;      // (Part Y) the same, only on the card's lower, shadowed half
uniform float uSimp;         // (Part U4) 0..1: the photograph's fine lumps softened (a painterly, simpler cloud)
out vec4 fragColor;
${NOISE_GLSL}
void main() {
  // breathing: a slowly evolving displacement reshapes the billows by a few texels
  vec2 q = vUv * vec2(3.0, 2.0);
  vec2 w = (vec2(vnoise(q + vec2(0.0, uTime * 0.013)), vnoise(q + vec2(5.2, 1.3) + vec2(uTime * 0.011, 0.0))) - 0.5) * uFlow * uMotion;
  vec2 tuv = mix(uSub.xy, uSub.zw, vUv) + w;
  vec4 c = texture(tMap, tuv);
  // (Part T: "everything could be too sharp sometimes, I want some of that wispiness") where a cloud thins (its
  // sides, its base, its trailing ends; not the crown that faces the light) its keyed outline is eroded into
  // vapour drawn out along the wind, and a feathered veil (the mass blurred by a coarse mip, streaked) carries it
  // a little way out into the sky
  float a0 = c.a;
  float aB = texture(tMap, tuv, 4.5).a;
  if (a0 < 0.003 && aB < 0.02) discard;
  float side = 1.0 - smoothstep(0.0, 0.45, min(vUv.x, 1.0 - vUv.x));
  float base = 1.0 - smoothstep(0.0, 0.55, vUv.y);
  float wk = clamp(0.25 + side + base, 0.0, 1.0) * uWisp;
  // (Part U3: less drawn out than before: long horizontal smears read as banding on a soft body)
  float s1 = vnoise(vec2(vD.x * 24.0 - uTime * 0.0008 * uMotion, vD.y * 58.0));
  float s2 = vnoise(vec2(vD.x * 45.0, vD.y * 190.0));
  float wisp = s1 * 0.65 + s2 * 0.35;
  // (the band within ~20 texels of the outline, found from the blurred alpha, is eaten into streaks)
  float er = (1.0 - smoothstep(0.55, 0.98, aB)) * wk;
  float a = a0 * mix(1.0, smoothstep(0.3, 0.72, wisp + 0.55 * aB - 0.3), er);
  // (Part U: "you still haven't fixed the blurry stuff") the veil only hugs the outline (a few texels out), never a
  // haze floating in open sky
  float veil = smoothstep(0.32, 0.62, aB) * smoothstep(0.35, 0.78, wisp) * wk * 0.5;
  float vap = clamp((veil - a) / max(veil, 1e-3), 0.0, 1.0);
  a = max(a, veil);
  // (Part T: "some part of it slightly flatter") a flat base: the bottom cut along a soft, slightly wavering line
  if (uFlat > 0.0) a *= smoothstep(uFlat - 0.04, uFlat + 0.07, vUv.y + (s1 - 0.5) * 0.035);
  // (v11h) the card's fades are ragged (their width wanders along the edge): a cloud the photograph's crop cut
  // through melts out along a broken line, never a straight soft edge
  vec4 rg = 0.45 + 1.1 * vec4(vnoise(vec2(vUv.y * 6.0, 1.7)), vnoise(vec2(vUv.y * 6.0, 8.3)), vnoise(vec2(vUv.x * 6.0, 3.1)), vnoise(vec2(vUv.x * 6.0, 5.9)));
  vec4 fw = max(uFade * rg, vec4(1e-3));
  a *= smoothstep(0.0, fw.x, vUv.x) * smoothstep(0.0, fw.y, 1.0 - vUv.x) * smoothstep(0.0, fw.z, 1.0 - vUv.y) * smoothstep(0.0, fw.w, vUv.y);
  a *= 1.0 - smoothstep(uLow - 0.08, uLow, vD.y);
  // (Part U2: "I still wanna see the starry sky at the top there") the high layers' clouds dissolve as they drift
  // through the top-centre of the sky and form again beyond it: that band stays open and starry at every moment
  a *= 1.0 - uTopClear * (1.0 - smoothstep(0.22, 0.34, vD.y)) * (1.0 - smoothstep(0.16, 0.3, abs(vD.x - 0.56)));
  if (a < 0.003) discard;
  float l = dot(c.rgb, vec3(0.3, 0.5, 0.2));
  // (Part U4: "the right cloud can look a bit too realistic, make it slightly simpler") the small lumps' light pulled
  // toward a coarser mip's: the big billows and lit crowns stay, the photographic micro-detail softens
  float simpK = uSimp + uSimpLow * (1.0 - smoothstep(0.35, 0.62, vUv.y));
  if (simpK > 0.0) l = mix(l, dot(texture(tMap, tuv, 2.4).rgb, vec3(0.3, 0.5, 0.2)), 0.65 * simpK);
  l = pow(clamp((l - 0.08) / 0.92, 0.0, 1.0), uKey);
  // (Part V: "these weird edges") no dark outline: where the keyed alpha thins, the un-mixed light of the photo's
  // edge pixels is unreliable (a dark fringe of sky); there the cloud keeps at least its body's mid tone
  l = max(l, 0.5 * (1.0 - smoothstep(0.1, 0.75, a0)));      // (Part W: a little stronger: no dark cuts)
  l = mix(l, 0.36, vap);                                         // (the veil: the cloud's soft mid tone)
  vec3 col = l < 0.5 ? mix(cShadow, cMid, l * 2.0) : mix(cMid, cLight, (l - 0.5) * 2.0);
  // the moon's side of a cloud a touch brighter
  float dm = length((vD - uMoon.xy) * vec2(1.78, 1.0));
  float toward = clamp(1.0 - dm * 0.9, 0.0, 1.0);
  col *= 0.92 + 0.22 * toward;
  // v11h: a cloud passing over the moon hides it (it is drawn over the sky), its thin edges lit from behind
  // (the moonlight through the vapour: a silver edge, not a glow) and its body a little lifted near the disc
  float near = exp(-max(dm - uMoon.z, 0.0) * 34.0);
  float thin = 1.0 - smoothstep(0.15, 0.85, a);
  col += vec3(0.42, 0.43, 0.5) * near * (0.25 + 0.75 * thin) * uShowMoon;
  fragColor = vec4(col, a * uOpacity * uFadeT);
}`;

const FAR_FS = /* glsl */`
precision highp float;
in vec2 vUv;
uniform float uTime, uMotion;
// fix round 2: 38's valley as a few real mountains, not a strip of noise. Each range is a set of authored
// peaks (rounded tops, long falling flanks: FAR_PEAKS below) with a little ridge noise on top; far ranges pale
// and blue, near ones darker; mist lies in the bottom of each fold. (v11h) The tree belts at the meadow's edges
// are no longer drawn here: they are painted tree-line cards (TREE_CARDS below); the near ridge carries a
// painted tree line read from the same atlas.
// The data comes in uniforms and every loop is bounded through uOne (always 1): the D3D compiler under ANGLE
// cannot unroll them, so the shader compiles in well under a second (authored inline and unrolled, ~13 s).
uniform int uOne;
uniform vec4 uPeaks[16];      // u, height (design v), half-width, range
uniform vec4 uRanges[4];      // base (design v), noise frequency, noise amplitude, seed
uniform sampler2D tTree;      // v11h: the painted tree lines (tools/notes_treeline_build.py), row 0 = a ridge's line
out vec4 fragColor;
${DESIGN_GLSL}
${NOISE_GLSL}
float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
// the crest (design v) of range k at u; sm = its smooth part (no ridge noise), for the flank's light
float crest(int k, float u, out float sm) {
  float h = 0.0;
  for (int i = 0; i < 16 * uOne; i++) {
    vec4 p = uPeaks[i];
    if (int(p.w + 0.5) != k) continue;
    float x = (u - p.x) / p.z;
    // (a soft |x|: the summit is rounded, so the lit and the shaded flank meet softly)
    h = smax(h, p.y * exp(-sqrt(x * x + 0.06) * 0.9 - x * x * 1.3 + 0.22), 0.009);
  }
  vec4 R = uRanges[k];
  sm = R.x - h;
  return sm - R.z * (vnoise(vec2(u * R.y, R.w)) - 0.5) - R.z * 0.45 * (vnoise(vec2(u * R.y * 3.0, R.w + 2.0)) - 0.5);
}
void main() {
  vec2 d = toDesign(vUv);
  float u = d.x, v = d.y;
  if (v < 0.6) discard;
  float t = uTime * uMotion;
  float px = max(fwidth(v), 1e-5);
  vec3 sky = vec3(0.3, 0.34, 0.54);
  vec3 col = vec3(0.0); float a = 0.0;
  float sm, smN;
  float c = crest(0, u, sm);
  float c3 = 0.76;                                          // (v11j Part M) the near ridge's crest, for the lake
  for (int k = 0; k < 4 * uOne; k++) {
    if (k == 3) c3 = c;
    // the next (nearer) range's crest: the mist in this fold lies just above it
    float cN = k < 3 ? crest(k + 1, u, smN) : 0.775;
    float sl = dFdx(sm) / max(abs(dFdx(u)), 1e-6);         // (outside the branch: a derivative needs the quad)
    if (v >= c - 0.008) {
      float cover = smoothstep(c - px, c + px, v);
      float fk = float(k) / 3.0;
      // (38: the hills darker than the low sky behind them, blue; the nearer, the deeper) the flank turned to
      // the moon (falling to the right) lighter, the other a little darker: the smooth crest's slope here
      // (Part Q: "so absorbed into the atmosphere that it's almost invisible") the ranges a little darker
      // (Part R: "slightly lighter again but not as light as before": halfway back, softly in the haze)
      vec3 L = mix(vec3(0.1825, 0.2275, 0.395), vec3(0.095, 0.1325, 0.23), pow(fk, 0.8));
      float lit = clamp(sl * 1.6, -1.0, 1.0);
      L *= 1.0 + 0.3 * max(lit, 0.0) - 0.12 * max(-lit, 0.0);
      // forest and gullies on the slopes (faint; coarser on the near ranges)
      float below = v - c;
      L *= 0.92 + 0.12 * vnoise(vec2(u * (180.0 + fk * 260.0), v * (300.0 + fk * 500.0)));
      L *= 1.0 - 0.1 * smoothstep(0.0, 0.03, below) * (1.0 - fk);
      // the near ridge: (v11h) a PAINTED tree line standing on its crest, in stands with gaps between them
      // (row 0 of the tree-line atlas read as a silhouette above the crest; no repeated rounded bumps)
      // (v11j, Part J: "not all in one line ... some closer, some further") the farther range 2 carries a tree
      // line too: smaller trees (each atlas px fewer design v), its own stands and gaps, paler with the haze
      if (k >= 2) {
        bool nearR = k == 3;
        float tm = nearR ? smoothstep(0.42, 0.62, vnoise(vec2(u * 7.0, 4.0))) : smoothstep(0.38, 0.6, vnoise(vec2(u * 11.0, 9.0))) * smoothstep(0.3, 0.42, u);
        float above = c - v;                                    // design v above the crest
        // (atlas px: 1 px = 1.1e-4 design v on the near ridge, 0.62e-4 on range 2; the strip's base at y 300 of
        // the 2048 px atlas, its crowns up to ~150 px tall)
        float pv = nearR ? 1.1e-4 : 0.62e-4;
        vec2 tuv = vec2(fract(nearR ? u * 7.9 + 0.31 : u * 13.7 + 0.57), 1.0 - (300.0 - above / pv) / 2048.0);
        vec4 tt = above > 0.0 && above < 150.0 * pv ? texture(tTree, tuv) : vec4(0.0);
        float tA = tt.a * tm;
        cover = max(cover, tA * step(-0.0005, above));
        // (Part Q: "too dark compared to the mountain") the trees only a shade off their ridge, in its air
        // (Part R: "it still has that dark line") never darker than the ridge: the trees take a little of the
        // fold's mist (they stand in its air) and their crowns' light only lifts them
        L = mix(L, mix(L, vec3(0.25, 0.29, 0.47), nearR ? 0.12 : 0.18) * (1.0 + 0.08 * tt.r), tA);
      }
      // mist lying in the bottom of the fold in front of this range (just above the next range's crest), its
      // top puffy and drifting along the valley: the range's upper flanks stand clear of it, as in 38
      float n = fbm(vec2(u * (9.0 + float(k) * 3.0) - t * (0.006 + float(k) * 0.002), float(k) * 3.3 + t * 0.002));
      float n2 = vnoise(vec2(u * 70.0 - t * 0.02, float(k) * 5.0));
      float mtop = cN - 0.01 - 0.016 * n - 0.005 * n2;
      // (v11j, Part M: "there's the trees ... then there's a random mist line in between") the mist keeps clear of
      // this range's own crest and the trees standing on it: it starts well down its flank and thickens softly, so
      // it never runs as a band just under a tree line
      mtop = max(mtop, c + (k >= 2 ? 0.016 : 0.008) + 0.004 * n2);
      float mist = smoothstep(mtop - 0.002, mtop + 0.024, v) * (0.73 - fk * 0.275);
      // (Part P: "the white lines on them") the mist thinned where it meets the next ridge's crest: densest at the
      // fold's bottom it made a pale line along every crest and tree line; now the ridge meets it softly
      mist *= 1.0 - 0.75 * smoothstep(cN - 0.016, cN - 0.001, v);
      mist *= smoothstep(0.3, 0.46, u) * (1.0 - smoothstep(0.9, 1.0, u));
      vec3 mc = mix(vec3(0.27, 0.31, 0.5), vec3(0.38, 0.41, 0.6), n);        // 38's mist: paler than the hills
      L = mix(L, mc, clamp(mist * (0.55 + 0.7 * n), 0.0, 0.92));
      // ... and the top of this ridge just below its crest lies a little in the mist behind it (a soft veil, no
      // edge): the crest no longer cuts dark against a bright band
      if (k > 0) L = mix(L, vec3(0.25, 0.29, 0.47), 0.3 * step(c, v) * (1.0 - smoothstep(c, c + 0.014, v)) * smoothstep(0.3, 0.46, u));
      // haze with distance
      L = mix(L, sky, (1.0 - fk) * 0.185);
      col = a > 0.0 ? mix(col, L, cover) : L; a = max(a, cover);
    }
    c = cN; sm = smN;
  }
  // the pale mist lake at the valley's foot (38: a white veil between the near ridge and the meadow)
  {
    float n = fbm(vec2(u * 14.0 - t * 0.01, 9.0 + t * 0.003));
    float top = 0.742 + 0.01 * (1.0 - n) - 0.012 * smoothstep(0.5, 0.62, u) * (1.0 - smoothstep(0.66, 0.78, u));
    top = max(top, c3 + 0.014);                             // (Part M: below the near ridge's tree line, never across it)
    float m = smoothstep(top, top + 0.024, v) * smoothstep(0.44, 0.54, u) * (1.0 - smoothstep(0.72, 0.84, u));
    // (v11j Part R, meadow agent: "this slightly blue bright line at the end of the hill ... so abrupt") the lake lies
    // in a thin strip right above the meadow's crest, so at full strength it drew a bright blue line along it: now a
    // faint veil, closer to the ridges' tone, thinning toward the crest
    m *= 1.0 - 0.6 * smoothstep(top + 0.012, top + 0.03, v);
    col = mix(col, mix(vec3(0.3, 0.34, 0.52), vec3(0.38, 0.42, 0.6), n), clamp(m * (0.2 + 0.25 * n), 0.0, 0.38) * a);
  }
  if (a < 0.01) discard;
  fragColor = vec4(col, a);
}`;
// the valley's mountains: [u, height, half-width, range] (range 0 the farthest); the ranges: [base v, ridge
// noise frequency, its amplitude, seed]
const FAR_PEAKS = [
  [0.62, 0.021, 0.16, 0], [0.84, 0.03, 0.14, 0], [0.44, 0.012, 0.12, 0],
  [0.43, 0.026, 0.085, 1], [0.755, 0.05, 0.11, 1], [0.58, 0.016, 0.06, 1], [0.31, 0.02, 0.07, 1],
  [0.37, 0.024, 0.07, 2], [0.51, 0.02, 0.06, 2], [0.66, 0.018, 0.07, 2], [0.86, 0.026, 0.07, 2],
  [0.42, 0.016, 0.08, 3], [0.63, 0.012, 0.07, 3],
];
const FAR_RANGES = [[0.684, 38, 0.0035, 1], [0.708, 46, 0.004, 7], [0.73, 60, 0.003, 11], [0.758, 80, 0.0025, 13]];
// ---------------------------------------------------------------- v11h: tree-line cards
// Part H: "some of those tree models in the back could be painting as well or 2d stuffs". The belts of
// rounded discs the valley shader drew (a row of repeated blobs) are replaced by cards. Each card stands on
// the meadow's far edge (its foot hidden by the grass) and is hazed by its distance. They do not sway: far
// trees barely move, and a card is never bent like an image.
// v11i (Notes polish): the v11h crowns of round foliage clumps read as broccoli. The trees are now GROWN as
// real 3D branch structures and rendered in Blender (tools/notes_trees_blender.py: a spreading oak, rounded
// limes, Lombardy poplars, Scots pines, birches, hawthorn bushes; trunks forking into limbs, twigs ending in
// leaf clusters, sky through the gaps, a ragged outline), lit by the night sky's dome and, separately, by the
// moon low behind them; tools/notes_treeline_build.py stands them in groups on the atlas. Here: deep blue-grey
// masses, the crown tops a little paler, only a faint cool rim on the moon side (upper right), and the air
// between: haze by distance and a little more at their feet, where the meadow's mist lies.
const TREE_VS = /* glsl */`
uniform vec4 uRect;          // design x0, y0 (top), w, h
uniform vec2 uFovK;
uniform float uZ;            // (v11j) clip depth: 1 = the far plane (the belts), else the tree's own distance
out vec2 vUv;
void main() {
  vUv = uv;
  vec2 d = vec2(uRect.x + uv.x * uRect.z, uRect.y + (1.0 - uv.y) * uRect.w);
  vec2 s = 0.5 + (d - 0.5) * uFovK;
  gl_Position = vec4(s.x * 2.0 - 1.0, 1.0 - s.y * 2.0, uZ, 1.0);
}`;
const TREE_FS = /* glsl */`
precision highp float;
in vec2 vUv;
uniform sampler2D tMap;
uniform vec4 uSub;           // atlas part: u0, v0, u1, v1 (texture space; u0 > u1 mirrors)
uniform float uHaze, uLift, uFoot, uRim;
out vec4 fragColor;
void main() {
  vec4 t = texture(tMap, mix(uSub.xy, uSub.zw, vUv));
  if (t.a < 0.01) discard;
  // night trees: deep blue-grey, the sky dome's light on the crown tops (R) a little paler, the moon's rim (G)
  // a faint cool edge on the upper right
  vec3 dark = vec3(0.075, 0.1, 0.16), lit = vec3(0.14, 0.175, 0.255);      // (Part Q: the lit side gentler)
  // (v11j Part M) uRim: the moon's rim stronger on the nearer trees (the moon behind them, upper right)
  vec3 col = mix(dark, lit, t.r) * uLift + vec3(0.09, 0.1, 0.13) * t.g * uRim;
  // the air between: toward the valley's haze with distance, and more toward the foot (the meadow's mist;
  // (v11j) uFoot: how much of it the tree stands in: none for the near trees on the meadow)
  float foot = (1.0 - smoothstep(0.02, 0.45, vUv.y)) * uFoot;
  col = mix(col, vec3(0.27, 0.31, 0.5), clamp(uHaze + 0.3 * foot * (1.0 - uHaze), 0.0, 0.9));
  fragColor = vec4(col, t.a);
}`;
// atlas parts in px (2048 x 2048 since v11j, y from the top; printed by tools/notes_treeline_build.py), their
// width in metres (the trees in a part share one scale) and (singles) where the trunk stands across the cell:
// the left belts (row 1), the right hill (row 2), (v11j) single trees (s_*)
const AH = 2048;
const TA = (x0, y0, x1, y1, wm, trunk = 0.5) => ({ sub: [x0 / 2048, 1 - y1 / AH, x1 / 2048, 1 - y0 / AH], wm, trunk, px: [x1 - x0, y1 - y0] });
const NA = (x0, y0, x1, y1, wm, trunk = 0.5) => ({ sub: [x0 / 2048, 1 - y1 / 1024, x1 / 2048, 1 - y0 / 1024], wm, trunk, px: [x1 - x0, y1 - y0] });
const TREE_PARTS = {
  beltA: TA(0, 318, 676, 662, 42.2), beltB: TA(684, 318, 1360, 662, 42.2), beltC: TA(1368, 318, 2048, 662, 42.5),
  hero: TA(0, 668, 560, 1024, 26.7), clumpA: TA(568, 668, 1000, 1024, 20.6), clumpB: TA(1008, 668, 1440, 1024, 20.6),
  cones: TA(1448, 668, 1680, 1024, 14.5), oakC: TA(1688, 668, 2048, 1024, 22.5),
  s_round_c_r: TA(0, 1032, 387, 1519, 14.9, 0.512), s_oak_hero_r: TA(393, 1032, 877, 1437, 18.6, 0.585),
  s_oak_d: TA(883, 1032, 1152, 1261, 12.2, 0.493), s_oak_e: TA(1158, 1032, 1413, 1245, 11.6, 0.438),
  s_round_e: TA(1419, 1032, 1648, 1303, 10.4, 0.466), s_round_f: TA(1654, 1032, 1859, 1270, 9.3, 0.536),
  s_spruce_a: TA(1865, 1032, 2010, 1388, 6.6, 0.467), s_spruce_b: TA(0, 1525, 125, 1777, 5.7, 0.459),
  s_pine_c: TA(131, 1525, 331, 1810, 9.1, 0.472), s_birch_c: TA(337, 1525, 519, 1752, 8.3, 0.514),
  s_poplar_c: TA(525, 1525, 661, 1908, 6.2, 0.500), s_round_b: TA(667, 1525, 904, 1823, 10.8, 0.492),
  s_birch_a: TA(910, 1525, 1075, 1807, 7.5, 0.490), s_oak_b: TA(1081, 1525, 1345, 1805, 12.0, 0.602),
  s_poplar_d: TA(1351, 1525, 1502, 1864, 6.9, 0.491), s_round_g: TA(1508, 1525, 1729, 1776, 10.0, 0.489),
  s_spruce_c: TA(1735, 1525, 1879, 1822, 6.5, 0.463), s_birch_d: TA(1885, 1525, 2010, 1749, 5.7, 0.605),
  // (Part P) the near trees' own atlas, assets/notes/treeline-near.webp (2048 x 1024, 48 px / m)
  n_near_oak3: NA(0, 0, 562, 445, 11.7, 0.488), n_near_round: NA(568, 0, 1122, 688, 11.5, 0.508),
  n_bush_a: NA(1128, 0, 1439, 251, 6.5, 0.428), n_bush_free: NA(1445, 0, 1827, 273, 8.0, 0.490),
  n_bush_c: NA(0, 694, 246, 902, 5.1, 0.498),
};
// v11j (Part J: "I need more trees in the background too, and not all in one line, like different sizes,
// different view points, some closer, some further"): single trees stood one by one in the world at their own
// distance, each card at its own depth (the meadow in front of it hides its foot; a tree beyond the meadow's
// edge is sunk until the edge hides its foot, and a little more by `sink`, so their tops do not line up).
// [part, design u of the trunk, distance (m), size (x the sprite's metres), mirrored, sink (m)]. Haze and light
// follow the distance: the near ones darker and crisper, the far ones hazier and bluer. Several are other
// renders of the same species from another side (tools/notes_trees_blender.py, the azimuth field).
const TREE_SOLO = [
  // far, on the valley's slopes beyond the meadow (small, hazy, their tops at different heights)
  // (Part T2: "these two trees look the same": no sprite twice in one view)
  ['s_round_g', 0.455, 170, 1.0, false, 4],
  // (Part U2: "maybe add a tree there, it feels empty") a spruce at mid distance by the valley's left side (U3: smaller)
  ['s_spruce_c', 0.43, 95, 0.62, true, 2], ['s_round_f', 0.49, 210, 1.0, false, 6],
  ['s_poplar_d', 0.625, 150, 0.58, false, 4]   /* (Part V: half its height) */, ['s_round_e', 0.655, 190, 0.9, true, 7.5, 0.8], ['clumpA', 0.685, 185, 0.42, false, 4.5, 0.8],
  ['s_round_b', 0.37, 150, 1.0, true, 3.2], ['s_birch_d', 0.39, 120, 1.1, false, 3.2], ['s_oak_d', 0.3, 130, 1.0, false, 4.2],
  // the hill on the right, beyond its edge: groups at mid distance, overlapping
  // (v11z: "ONLY these particular trees": the mid-right group in front of the big cumulus read as floating and merging
  // with the cloud: their feet sunk into the far grass, and a little less haze (7th field, hazeK) so they stand clear)
  ['s_pine_c', 0.715, 95, 1.0, false, 3.2, 0.6], ['s_birch_a', 0.735, 80, 1.0, false, 2.6, 0.6], ['s_oak_hero_r', 0.85, 120, 1.0, false, 2.5],
  ['s_spruce_a', 0.815, 70, 0.95, true, 1], ['s_round_c_r', 1.07, 90, 1.0, false, 1.5], ['s_oak_e', 0.9, 60, 0.9, false, 0.5],
  ['s_oak_b', 1.13, 70, 1.0, true, 1],
  // the left, beyond the edge behind the trunk's side
  ['s_birch_c', 0.265, 55, 1.0, true, 1.7], ['s_poplar_c', 0.33, 85, 0.95, false, 2.7],
  // nearer, on the meadow's slopes at the sides (larger, darker, crisper): bushes and a young tree on the left,
  // a broad oak on the right hill
  // (Part P: from the near atlas, n_*: never magnified; the oak and the shrub re-grown free-flowing)
  ['n_bush_a', 0.3, 21, 0.5, false, 0.15], ['n_near_round', 0.21, 20, 0.42, false, 0.2], ['n_bush_c', 0.245, 18, 0.55, true, 0.15],
  ['n_bush_free', 0.83, 23, 0.55, true, 0.15], ['n_near_oak3', 0.985, 22, 0.6, false, 0.25], ['n_bush_a', 1.09, 19, 0.62, true, 0.15],
];
// [part, centre u, scale (design u per metre: the nearer, the larger), sink (design v below the meadow's edge
//  where the card's foot is), haze, lift (light), mirrored]; drawn in this order (far first). Heights follow
//  the part's aspect at 16:9.
const TREE_CARDS = [
  ['beltC', 0.405, 0.0024, 0.042, 0.36, 0.95],
  ['beltB', 0.33, 0.0026, 0.042, 0.3, 1.0],
  ['beltA', 0.235, 0.0028, 0.044, 0.26, 1.0],
  ['clumpA', 0.70, 0.0031, 0.012, 0.26, 0.95],
  ['clumpB', 0.80, 0.0032, 0.012, 0.24, 0.95, true],
  ['cones', 0.758, 0.0032, 0.01, 0.26, 0.95],
  ['oakC', 1.05, 0.0036, 0.018, 0.16, 1.0, true],
  ['hero', 0.95, 0.0039, 0.02, 0.12, 1.0],
];

const COPY_FS = /* glsl */`
precision highp float;
in vec2 vUv;
uniform sampler2D tSrc;
uniform float uTime;
out vec4 fragColor;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec3 c = texture(tSrc, vUv).rgb;
  // a soft vignette (the corners settle into the night) and 1-LSB dither against banding
  vec2 q = vUv - 0.5;
  c *= 1.0 - 0.32 * smoothstep(0.25, 0.95, dot(q * vec2(1.25, 1.0), q * vec2(1.25, 1.0)) * 2.2);
  c += (hash(gl_FragCoord.xy + fract(uTime * 7.13) * 91.0) - 0.5) / 255.0;
  fragColor = vec4(c, 1.0);
}`;

// cloud cards (design frame): file, rect [x0, y0, w, h], pan (design frames / s), flow, key,
// opacity, grade, fade [l, r, t, b] (card uv), low (design v where it is gone), sub (the photo's part [u0 v0 u1 v1])
// The grade ramps are 38's: blue-violet shadow, a violet-grey body, a soft lavender light (never white)
const CLOUD_GRADES = {
  body: [[0.15, 0.18, 0.33], [0.3, 0.32, 0.53], [0.56, 0.56, 0.76]],
  soft: [[0.14, 0.17, 0.31], [0.26, 0.29, 0.48], [0.5, 0.51, 0.7]],
  high: [[0.14, 0.17, 0.31], [0.25, 0.28, 0.47], [0.46, 0.47, 0.67]],
  wisp: [[0.15, 0.18, 0.35], [0.28, 0.32, 0.54], [0.55, 0.56, 0.76]],
  streak: [[0.12, 0.15, 0.3], [0.22, 0.26, 0.45], [0.46, 0.47, 0.68]],      // (fix round 2) the streaks: dimmer than the cumulus
};
/// the cloud cards, far → near (h follows the photo part's aspect at 16:9, divided by `stretch`). 38: a broad
// cumulus mass low in the middle (its lit billows left of centre, a darker flat base running right), more
// billows seen through the leaves at upper left, and wind-drawn streaks across the right half of the sky.
// fix round 2: the cumulus photographs are solid below their outline (tools/notes_clouds_build.py), so no star
// shows through a cloud's body; the streaks are elongated stratocumulus and a quill cirrus (cloud-streaks.webp),
// sheared along the wind (skew) and drawn out (stretch).
// v11h (Part H: "that cloud is amazing keep that cloud up, and make similar ones so that it also has that
// scroll wind effect similar to the Contact section ... they must move much slower"): the sky is a PANORAMA,
// PAN design frames wide, that slides steadily right and wraps out of sight (seamless: a card leaves the
// right edge and comes round again far off the left). The cards at x0 0..1 are 38's composition as before
// (where the scene opens); more cumulus of the same build wait upwind (x0 < 0) and drift in from behind the
// tree: a second towering cumulus (Gaseberg 4, cloud-tower2.webp), a far low bank, more billows, two more
// streaks. pan = speed in design frames / s (Contact's band ~1/105; here 1/950 .. 1/2000, about 10x slower);
// layers at different speeds (far and low slowest). The clock is the canopy's own cloud clock (see update()).
const card = (file, x0, y0, w, aspect, more) => {
  const sub = more.sub || [0, 0, 1, 1];
  const a = aspect * Math.abs(sub[2] - sub[0]) / Math.abs(sub[3] - sub[1]);
  return { file, rect: [x0, y0, w, (w * DESIGN.aspect) / a / (more.stretch || 1)], ...more };
};
const PUFFS = 1600 / 765, TOWER = 1800 / 928, BANK = 2400 / 864, STREAKS = 900 / 1129, TOWER2 = 1800 / 1714;
// (Part Q) one more fluffy cumulus on clear sky (tools/notes_clouds_build.py cloud-cute), in place of the thin streaks
const CUTE = 1800 / 523;   // (Part U3: no longer used: its wide, soft cloud read stretched and smeared)
// (Part U: "there are so many beautiful clouds around ... come up with better assets ... more integrated") four more
// cumulus photographs (tools/notes_clouds_build.py) and three cards cut from the owner's own moonlit reference
// panorama (owner-supplied, source unknown: in assets/private/notes/; (Part V: no longer used, they read dark and cut out)), in place
// of most repeats of the five photos
const MASS2 = 2000 / 1227, TOWER4 = 1800 / 1080, PAIR = 1800 / 985, TOWER5 = 1600 / 1097;
const OTOWER = 1500 / 724, OLEFT = 1000 / 444, ORIGHT = 1300 / 738;
// (sub-rects in texture space: v from the image's bottom; the atlas rows printed by the build are from its top)
const ST = { roll: [0, 0.6705, 1, 1], loose: [0, 0.4526, 1, 0.6634], quill: [0, 0.0071, 0.95, 0.4455] };
const mirror = (s) => [s[2], s[1], s[0], s[3]];
export const PAN = 3.6;
const DRIFT = { streak: 1 / 950, low: 1 / 2000, far: 1 / 1700, main: 1 / 1400, high: 1 / 1200, mid: 1 / 1100, upper: 1 / 1030 };
// v11j (Part J: "it's supposed to have a full scroll of various clouds right, why do some places feel so empty?"):
// every LAYER is now spread round the whole panorama on its own (its cards about evenly spaced over PAN), so
// however the layers slide against each other there is always something in view: far banks along the horizon
// (slowest), cumulus bodies, a mid-level stratocumulus layer, the high billows and the streaks (fastest). The
// cards at x0 0..1 are still 38's composition (where the scene opens). tools/notes_clouds_cover.py measures it.
// (Part P: "look at how the original clouds we have look, they look so fluffy, lit properly": the v11j sunset
// and stratocumulus photographs read dark, flat and cut out next to them; every added card is now one of the
// loved Gaseberg cumulus (tower, tower2, billows, bank) at its own scale, crop and mirror, layer by layer)
// (j: 1 marks a card added in v11j: dev, state.v11j lists them with the single trees, to measure their cost)
export const CLOUDS = [
  // (Part U4: "some of the emptiness ... can we just put a bit of clouds in?") three more in the far layer's gaps
  card('cloud-mass2.webp', 1.45, 0.52, 0.26, MASS2, { j: 1, sub: mirror([0, 0, 1, 1]), grade: 'soft', pan: DRIFT.far, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.25, 0.25, 0.1, 0.4], low: 0.66 }),
  card('cloud-tower4.webp', -1.6, 0.44, 0.24, TOWER4, { j: 1, simp: 0.4, sub: mirror([0, 0, 1, 1]), grade: 'soft', pan: DRIFT.far, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.22, 0.22, 0.08, 0.4], low: 0.66 }),
  // (Part V: "this section feels slightly empty when it moves to this part of the clouds scroll") lit cumulus placed
  // in the loop's thinnest moments for the mid and low sky on the left and centre (tools/notes_clouds_cover.py)
  card('cloud-tower.webp', 1.253, 0.35, 0.3, TOWER, { j: 1, sub: mirror([0.06, 0.15, 1.0, 1.0]), grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.3, opacity: 0.95, fade: [0.2, 0.2, 0.05, 0.35], low: 0.66 }),
  card('cloud-puffs.webp', -1.25, 0.585, 0.3, PUFFS, { j: 1, sub: [0.0, 0.3, 0.68, 1.0], grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.95, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.655 }),
  card('cloud-tower2.webp', 1.668, 0.36, 0.26, TOWER2, { j: 1, sub: mirror([0.0, 0.33, 1.0, 1.0]), grade: 'high', pan: DRIFT.mid, flow: 0.004, key: 1.4, opacity: 0.9, fade: [0.2, 0.24, 0.06, 0.34], low: 0.62 }),
  card('cloud-mass2.webp', -1.088, 0.47, 0.28, MASS2, { j: 1, grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.3, opacity: 0.9, fade: [0.2, 0.2, 0.06, 0.38], low: 0.66 }),
  card('cloud-tower4.webp', 1.3, 0.51, 0.26, TOWER4, { j: 1, simp: 0.4, grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.22, 0.22, 0.08, 0.4], low: 0.655 }),
  // (Part Y: "here is a bit empty in between, add maybe one or two clouds") two medium cumulus in the gap between the
  // main mass and the right tower of the opening view, just above the tree tops
  card('cloud-tower2.webp', 0.655, 0.43, 0.17, TOWER2, { j: 1, sub: mirror([0.0, 0.4, 1.0, 1.0]), grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.4, opacity: 0.92, fade: [0.2, 0.24, 0.06, 0.36], low: 0.66 }),
  card('cloud-puffs.webp', 0.6, 0.355, 0.16, PUFFS, { j: 1, sub: [0.1, 0.45, 0.62, 1.0], grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.88, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.62 }),
  // (Part U3: "isn't the left supposed to be these clouds, where are they? put them back") two lit cumulus PINNED
  // on the left (pan 0: they do not drift), behind the tree, so the left and mid-left sky always hold one
  card('cloud-tower2.webp', 0.06, 0.31, 0.3, TOWER2, { j: 1, sub: [0.0, 0.33, 1.0, 1.0], grade: 'body', pan: 0, flow: 0.004, key: 1.4, fade: [0.22, 0.22, 0.06, 0.34], low: 0.7 }),
  card('cloud-tower.webp', -0.1, 0.46, 0.3, TOWER, { j: 1, sub: mirror([0.06, 0.0, 1.0, 1.0]), grade: 'soft', pan: 0, flow: 0.004, key: 1.35, opacity: 0.95, fade: [0.2, 0.2, 0.05, 0.35], low: 0.7 }),
  // (Part U: "these clouds are beautiful! can you add a bit to the left side as well") ADDITIONS on the left of the
  // opening view (and just upwind of it, so more keep drifting in), behind everything else: a far bank cut from the
  // owner's moonlit panorama low behind the trunk, a tower and a mass at mid height, the owner's tower high behind
  // the canopy; new photographs (no repeat of the approved cards)
  card('cloud-puffs.webp', 0.02, 0.42, 0.34, PUFFS, { sub: [0.0, 0.3, 0.68, 1.0], j: 1, grade: 'soft', pan: DRIFT.far, flow: 0.004, opacity: 0.9, key: 1.2, fade: [0.25, 0.25, 0.15, 0.4], low: 0.66 }),
  // (v11z: "a cloud with a bad edge": the mirrored tower2 that stood here (0.18, 0.43, w 0.27, mid layer) drew its
  // crown's outline as a thin dark crease across the lit body behind it, right of the trunk; removed, the bodies
  // behind it (tower2 at 0.06, puffs at 0.02) fill the spot)
  card('cloud-tower.webp', 0.1, 0.29, 0.25, TOWER, { sub: [0.06, 0.0, 1.0, 1.0], j: 1, grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.9, key: 1.35, fade: [0.22, 0.22, 0.08, 0.4], low: 0.62 }),
  card('cloud-mass2.webp', -0.42, 0.38, 0.34, MASS2, { j: 1, grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.3, fade: [0.2, 0.2, 0.06, 0.38], low: 0.7 }),
  card('cloud-tower2.webp', -0.08, 0.09, 0.32, TOWER2, { sub: [0.0, 0.33, 1.0, 1.0], j: 1, grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.4, fade: [0.22, 0.22, 0.1, 0.45], low: 0.5 }),
  card('cloud-tower4.webp', -0.75, 0.22, 0.26, TOWER4, { simp: 0.4, j: 1, grade: 'soft', pan: DRIFT.high, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.22, 0.22, 0.08, 0.4], low: 0.55 }),
  card('cloud-bank.webp', -0.8, 0.57, 0.22, BANK, { sub: mirror([0.535, 0.0, 1.0, 1.0]), j: 1, grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.85, key: 1.25, fade: [0.25, 0.25, 0.1, 0.4], low: 0.655 }),
  // the far low clouds along the horizon (slowest)
  card('cloud-puffs.webp', 0.1, 0.53, 0.22, PUFFS, { j: 1, sub: mirror([0.62, 0.5, 1.0, 0.78]), grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.9, key: 1.1, fade: [0.22, 0.22, 0.1, 0.6], low: 0.655 }),
  card('cloud-bank.webp', 1.32, 0.46, 0.22, BANK, { j: 1, sub: [0.535, 0.3, 1.0, 1.0], grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.25, 0.25, 0.1, 0.35], low: 0.655 }),
  card('cloud-tower.webp', -1.1, 0.5, 0.2, TOWER, { j: 1, sub: mirror([0.06, 0.2, 1.0, 1.0]), grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.22, 0.22, 0.05, 0.35], low: 0.655 }),
  card('cloud-puffs.webp', 1.88, 0.54, 0.2, PUFFS, { j: 1, sub: [0.62, 0.5, 1.0, 0.78], grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.9, key: 1.1, fade: [0.22, 0.2, 0.1, 0.6], low: 0.655 }),
  card('cloud-puffs.webp', 0.79, 0.555, 0.2, PUFFS, { sub: [0.62, 0.5, 1.0, 0.78], grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 1.0, key: 1.1, fade: [0.25, 0.15, 0.1, 0.65], low: 0.64 }),
  card('cloud-bank.webp', -0.36, 0.5, 0.24, BANK, { sub: mirror([0.535, 0.0, 1.0, 1.0]), grade: 'soft', pan: DRIFT.low, flow: 0.004, key: 1.2, opacity: 0.9, fade: [0.3, 0.3, 0.1, 0.35], low: 0.64 }),
  card('cloud-puffs.webp', -1.45, 0.53, 0.22, PUFFS, { sub: mirror([0.62, 0.5, 1.0, 0.78]), grade: 'soft', pan: DRIFT.low, flow: 0.004, opacity: 0.95, key: 1.1, fade: [0.2, 0.2, 0.1, 0.6], low: 0.64 }),
  card('cloud-tower.webp', -2.6, 0.42, 0.26, TOWER, { sub: mirror([0.06, 0.0, 1.0, 1.0]), grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.3, opacity: 0.95, fade: [0.2, 0.2, 0.05, 0.35], low: 0.66 }),
  card('cloud-tower2.webp', -0.75, 0.44, 0.2, TOWER2, { j: 1, sub: mirror([0.0, 0.33, 1.0, 1.0]), grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.4, opacity: 0.9, fade: [0.2, 0.24, 0.06, 0.34], low: 0.66 }),
  card('cloud-tower.webp', 1.95, 0.38, 0.16, TOWER, { j: 1, sub: [0.06, 0.0, 0.55, 1.0], grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.35, opacity: 0.9, fade: [0.25, 0.25, 0.05, 0.35], low: 0.66 }),
  // (v11j) the mid-level stratocumulus: broken banks a little below the streaks, part see-through
  card('cloud-puffs.webp', 1.12, 0.28, 0.39, PUFFS, { j: 1, sub: [0.0, 0.3, 0.68, 1.0], grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.62 }),
  card('cloud-bank.webp', 2.0, 0.3, 0.39, BANK, { j: 1, sub: mirror([0.0, 0.0, 0.5, 1.0]), grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.25, fade: [0.28, 0.28, 0.1, 0.32], low: 0.62 }),
  card('cloud-tower2.webp', -0.8, 0.26, 0.338, TOWER2, { j: 1, sub: [0.0, 0.55, 0.6, 1.0], grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.35, fade: [0.22, 0.25, 0.08, 0.4], low: 0.62 }),
  card('cloud-puffs.webp', -0.15, 0.36, 0.338, PUFFS, { j: 1, sub: mirror([0.1, 0.45, 0.62, 1.0]), grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.8, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.62 }),
  // (Part S: "some areas of notes sky can still feel very empty, add in more clouds") two more mid clouds in the mid
  // layer's gaps, and a new UPPER layer (its own speed) of eight cumulus spread round the whole panorama high in the
  // sky (v 0.04 .. 0.26, heights alternating), so the upper left and right corners are not left bare
  card('cloud-tower4.webp', 0.5, 0.47, 0.27, TOWER4, { simp: 0.4, sub: [0, 0, 1, 1], j: 1, grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.62 }),
  card('cloud-tower.webp', 1.55, 0.2, 0.286, TOWER, { j: 1, sub: mirror([0.06, 0.25, 0.7, 1.0]), grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.22, 0.22, 0.06, 0.4], low: 0.62 }),
  card('cloud-tower.webp', -2.4, 0.06, 0.25, TOWER, { sub: mirror([0.06, 0.0, 1.0, 1.0]), j: 1, grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.35, fade: [0.2, 0.2, 0.2, 0.35], low: 0.5 }),
  card('cloud-puffs.webp', -1.95, 0.2, 0.364, PUFFS, { j: 1, sub: [0.1, 0.45, 0.62, 1.0], grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.5 }),
  card('cloud-tower2.webp', -1.5, 0.05, 0.286, TOWER2, { j: 1, sub: [0.0, 0.6, 1.0, 1.0], grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.35, fade: [0.2, 0.22, 0.1, 0.45], low: 0.5 }),
  card('cloud-mass2.webp', -1.05, 0.23, 0.208, MASS2, { sub: [0, 0, 1, 1], j: 1, grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.5 }),
  card('cloud-bank.webp', -0.6, 0.08, 0.338, BANK, { j: 1, sub: [0.0, 0.25, 0.5, 1.0], grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.8, key: 1.25, fade: [0.28, 0.28, 0.15, 0.35], low: 0.5 }),
  card('cloud-puffs.webp', -0.15, 0.2, 0.312, PUFFS, { j: 1, sub: mirror([0.0, 0.3, 0.68, 1.0]), grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.5 }),
  card('cloud-bank.webp', 0.3, 0.04, 0.229, BANK, { sub: mirror([0.535, 0.0, 1.0, 1.0]), j: 1, grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.25, fade: [0.2, 0.2, 0.2, 0.35], low: 0.5 }),
  card('cloud-tower.webp', 0.75, 0.17, 0.338, TOWER, { j: 1, sub: [0.06, 0.3, 1.0, 1.0], grade: 'soft', pan: DRIFT.upper, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.06, 0.45], low: 0.5 }),
  // (Part S) the high billow layer's gaps filled, and one more mid cloud (and every added card of the upper, high,
  // mid and fast layers 1.3x larger than in Part R)
  card('cloud-tower2.webp', -0.42, 0.27, 0.312, TOWER2, { j: 1, sub: mirror([0.0, 0.5, 1.0, 1.0]), grade: 'soft', pan: DRIFT.high, flow: 0.004, opacity: 0.85, key: 1.35, fade: [0.2, 0.22, 0.1, 0.45], low: 0.55 }),
  card('cloud-tower.webp', 0.71, 0.3, 0.27, TOWER, { simpLow: 0.35, sub: [0.06, 0.0, 1.0, 1.0], j: 1, grade: 'soft', pan: DRIFT.high, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.55 }),   // (Part W: as in the owner-approved 125)
  card('cloud-bank.webp', 1.72, 0.26, 0.338, BANK, { j: 1, sub: mirror([0.535, 0.2, 1.0, 1.0]), grade: 'soft', pan: DRIFT.high, flow: 0.004, opacity: 0.8, key: 1.25, fade: [0.28, 0.28, 0.15, 0.35], low: 0.55 }),
  card('cloud-puffs.webp', 2.42, 0.41, 0.312, PUFFS, { j: 1, sub: [0.1, 0.45, 0.62, 1.0], grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.62 }),
  card('cloud-puffs.webp', -0.28, 0.5, 0.26, PUFFS, { j: 1, sub: mirror([0.1, 0.45, 0.62, 1.0]), grade: 'soft', pan: DRIFT.far, flow: 0.004, opacity: 0.9, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.66 }),
  card('cloud-tower2.webp', 0.86, 0.37, 0.208, TOWER2, { sub: mirror([0.0, 0.33, 1.0, 1.0]), j: 1, grade: 'high', pan: DRIFT.mid, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.62 }),   // (Part W: as in the owner-approved 125)
  // the fast high layer (drawn first): (Part Q) small fluffy cumulus in place of the thin wind-drawn streaks
  // (Part R: "why are these two clouds together in the same horizon and level ... split them up") the fast layer's
  // neighbours never share a level: heights alternate high / low (v 0.13 .. 0.5), sizes differ, spacing evened out
  card('cloud-tower4.webp', 0.25, 0.15, 0.177, TOWER4, { simp: 0.4, sub: mirror([0, 0, 1, 1]), j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  card('cloud-tower5.webp', 0.72, 0.26, 0.25, TOWER5, { sub: [0, 0, 1, 1], j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),   // (Part W: as in the owner-approved 125)
  card('cloud-mass2.webp', 0.47, 0.42, 0.218, MASS2, { sub: mirror([0, 0, 1, 1]), j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  card('cloud-puffs.webp', 1.0, 0.5, 0.286, PUFFS, { j: 1, sub: mirror([0.62, 0.5, 1.0, 0.78]), grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.15, fade: [0.25, 0.2, 0.1, 0.6], low: 0.62 }),
  card('cloud-bank.webp', -0.66, 0.18, 0.208, BANK, { sub: [0.535, 0.0, 1.0, 1.0], j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.25, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  card('cloud-puffs.webp', -2.1, 0.17, 0.312, PUFFS, { j: 1, sub: [0.1, 0.45, 0.62, 1.0], grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.6 }),
  card('cloud-tower.webp', -1.4, 0.33, 0.281, TOWER, { sub: mirror([0.06, 0.0, 1.0, 1.0]), j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  // (v11j) more of the fast high layer round the panorama
  card('cloud-tower2.webp', 1.22, 0.13, 0.198, TOWER2, { sub: [0.0, 0.33, 1.0, 1.0], j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  card('cloud-puffs.webp', 1.88, 0.24, 0.312, PUFFS, { j: 1, sub: mirror([0.0, 0.3, 0.68, 1.0]), grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.6 }),
  card('cloud-cute.webp', 2.62, 0.47, 0.286,CUTE, { j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.9, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  card('cloud-tower2.webp', -0.3, 0.37, 0.221, TOWER2, { j: 1, sub: [0.0, 0.55, 0.6, 1.0], grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.35, fade: [0.22, 0.25, 0.08, 0.4], low: 0.6 }),
  card('cloud-tower4.webp', 1.55, 0.4, 0.218, TOWER4, { simp: 0.4, sub: [0, 0, 1, 1], j: 1, grade: 'soft', pan: DRIFT.streak, flow: 0.004, opacity: 0.85, key: 1.3, fade: [0.2, 0.2, 0.2, 0.35], low: 0.6 }),
  // billows seen through the leaves, upper left (and more of them upwind)
  card('cloud-puffs.webp', 0.05, 0.12, 0.42, PUFFS, { sub: [0.0, 0.3, 0.68, 1.0], grade: 'soft', pan: DRIFT.high, opacity: 1.0, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.55 }),
  card('cloud-puffs.webp', -1.0, 0.1, 0.38, PUFFS, { sub: mirror([0.0, 0.3, 0.68, 1.0]), grade: 'soft', pan: DRIFT.high, opacity: 0.95, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.55 }),
  card('cloud-puffs.webp', 1.2, 0.07, 0.39, PUFFS, { j: 1, sub: [0.1, 0.45, 0.62, 1.0], grade: 'soft', pan: DRIFT.high, opacity: 0.85, key: 1.2, fade: [0.3, 0.3, 0.2, 0.5], low: 0.5 }),
  card('cloud-puffs.webp', 2.15, 0.12, 0.312, PUFFS, { j: 1, sub: mirror([0.0, 0.3, 0.68, 1.0]), grade: 'soft', pan: DRIFT.high, opacity: 0.8, key: 1.2, fade: [0.3, 0.3, 0.15, 0.5], low: 0.5 }),
  // the second towering cumulus (v11h), upwind of the main mass: it comes in from behind the tree
  // (the main group, cyclic over PAN: the tower2 mass, a billow bank, a far tower, then 38's mass again; gaps of
  // 0.3..0.5 frame between them, so a cumulus is always in view)
  card('cloud-tower.webp', -2.3, 0.33, 0.36, TOWER, { sub: mirror([0.06, 0.0, 1.0, 1.0]), grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.35, fade: [0.18, 0.16, 0.05, 0.32], low: 0.7 }),
  card('cloud-puffs.webp', -1.6, 0.3, 0.45, PUFFS, { sub: mirror([0.0, 0.3, 0.68, 1.0]), grade: 'body', pan: DRIFT.main, flow: 0.004, opacity: 1.0, key: 1.3, fade: [0.25, 0.25, 0.12, 0.45], low: 0.7 }),
  card('cloud-bank.webp', -0.62, 0.47, 0.3, BANK, { sub: mirror([0.0, 0.0, 0.5, 1.0]), grade: 'soft', pan: DRIFT.main, key: 1.25, fade: [0.3, 0.28, 0.1, 0.3], low: 0.7 }),
  card('cloud-tower2.webp', -0.6, 0.24, 0.38, TOWER2, { sub: [0.0, 0.33, 1.0, 1.0], grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.4, fade: [0.2, 0.26, 0.06, 0.34], low: 0.7 }),
  // (Part Q: "the foreground sometimes the clouds are not covering enough") more bodies in the main and far layers
  card('cloud-tower.webp', 1.7, 0.43, 0.336, TOWER, { sub: mirror([0.06, 0.0, 1.0, 1.0]), j: 1, grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.35, fade: [0.18, 0.18, 0.1, 0.4], low: 0.7 }),
  card('cloud-tower2.webp', 3.3, 0.16, 0.28, TOWER2, { j: 1, flat: 0.17, sub: mirror([0.0, 0.33, 1.0, 1.0]), grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.4, fade: [0.2, 0.26, 0.06, 0.34], low: 0.7 }),
  card('cloud-mass2.webp', 0.95, 0.5, 0.24, MASS2, { sub: [0, 0, 1, 1], j: 1, grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.3, opacity: 0.9, fade: [0.2, 0.2, 0.15, 0.45], low: 0.66 }),
  card('cloud-puffs.webp', 2.55, 0.53, 0.3, PUFFS, { j: 1, sub: [0.0, 0.3, 0.68, 1.0], grade: 'soft', pan: DRIFT.far, flow: 0.004, key: 1.25, opacity: 0.9, fade: [0.3, 0.3, 0.15, 0.5], low: 0.66 }),
  // (v11j) more bodies in the main group's gaps: the leaning tower just past 38's mass, the broad dome between
  // the billow bank and tower2, a smaller dome behind the trunk
  card('cloud-tower2.webp', 0.98, 0.36, 0.26, TOWER2, { j: 1, flat: 0.17, sub: mirror([0.0, 0.33, 1.0, 1.0]), grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.4, fade: [0.2, 0.26, 0.06, 0.34], low: 0.7 }),
  card('cloud-tower.webp', -1.08, 0.3, 0.42, TOWER, { j: 1, sub: [0.06, 0.0, 1.0, 1.0], grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.35, fade: [0.16, 0.14, 0.05, 0.32], low: 0.7 }),
  card('cloud-bank.webp', -0.12, 0.38, 0.24, BANK, { j: 1, sub: mirror([0.535, 0.0, 1.0, 1.0]), grade: 'soft', pan: DRIFT.main, key: 1.25, opacity: 0.9, fade: [0.3, 0.2, 0.1, 0.3], low: 0.7 }),
  // the main mass: lit billows, then the darker flat base running right in front of them
  card('cloud-tower.webp', 0.26, 0.28, 0.5, TOWER, { sub: [0.06, 0.0, 1.0, 1.0], grade: 'body', pan: DRIFT.main, flow: 0.004, key: 1.35, fade: [0.16, 0.14, 0.05, 0.32], low: 0.7 }),
  // (fix round 1: the bank photo is split in two overlapping cards, so the cliff its keying left between the
  // big billow and the right ones (photo u 0.50..0.53) is never drawn: each half melts out over the other)
  card('cloud-bank.webp', 0.36, 0.45, 0.31, BANK, { sub: [0.0, 0.0, 0.5, 1.0], grade: 'soft', pan: DRIFT.main, key: 1.25, fade: [0.28, 0.3, 0.1, 0.3], low: 0.7 }),
  card('cloud-bank.webp', 0.6, 0.45, 0.29, BANK, { sub: [0.535, 0.0, 1.0, 1.0], grade: 'soft', pan: DRIFT.main, key: 1.25, fade: [0.3, 0.16, 0.1, 0.3], low: 0.7 }),
];

/** an image's pixels on the CPU (downscaled to `size` px wide), for geometry built from a texture */
async function imageData(url, size) {
  const img = await new Promise((resolve, reject) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = reject; im.src = url; });
  const w = size, h = Math.round((img.height / img.width) * size);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

export function notesWind(t, out = {}) {
  const a = windSample(1.5, 6, t);
  out.canopy = a.strength; out.canopyGust = a.gust;
  const g = windSample(0, 8, t);
  out.grass = g.strength; out.grassGust = g.gust;
  out.swell = a.swell;
  return out;
}

export function createCanopy(THREE, renderer, { clouds: CLOUD_SET = CLOUDS, tier = () => 'medium' } = {}) {
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const camera = new THREE.PerspectiveCamera(DESIGN.fov, DESIGN.aspect, 0.1, 400);
  camera.position.set(0, DESIGN.eye, 0);
  camera.rotation.set(DESIGN.pitch * DEG, 0, 0, 'YXZ');
  camera.updateMatrixWorld();
  const quad = new THREE.PlaneGeometry(1, 1);
  const fovK = { value: new THREE.Vector2(1, 1) };
  const time = { value: 0 }, motion = { value: 1 };
  const moonU = { value: new THREE.Vector3(MOON.u, MOON.v, MOON.r) };
  // (fix round 2) the 2D layers live in the 3D scene (their vertex shaders place them in clip space, so the
  // camera does not matter) and the whole canopy is ONE render call: the opaque 3D first, then the sky (opaque,
  // renderOrder 100, on the far plane: rejected early wherever the tree or the meadow stands), then the
  // blended layers by renderOrder: clouds (10+), the far land (50), the blended plants last (200+, meadow).
  // One call = one resolve of the MSAA target (three resolves after every render call).
  const bg = new THREE.Group();
  // (cloudT: the panorama's own clock: it runs only while the canopy is drawn, from where it stood, so the
  // scene always opens on 38's composition however long the visitor stayed in the cove; dev: settable)
  const state = { ready: false, gust: 0, wind: {}, tree: null, meadow: null, cloudT: 0, lastT: null, v11j: [] };
  const textures = [];

  const skyU = { uShowMoon: { value: SHOW_MOON ? 1 : 0 }, tMW: { value: null }, tMoon: { value: null }, uSunM: { value: new THREE.Vector3(...SUN_M) }, uTime: time, uMotion: motion, uMoon: moonU, uAspectD: { value: new THREE.Vector2(DESIGN.aspect, 1) }, uFovK: fovK };
  const sky = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BACK_VS, fragmentShader: SKY_FS, uniforms: skyU, depthTest: true, depthWrite: false, toneMapped: false }));
  sky.frustumCulled = false; sky.renderOrder = 100; bg.add(sky);
  const cloudCards = [];
  const peaks = Array.from({ length: 16 }, (_, i) => new THREE.Vector4(...(FAR_PEAKS[i] || [0, 0, 1, -1])));
  const ranges = FAR_RANGES.map((r) => new THREE.Vector4(...r));
  const farU = { uTime: time, uMotion: motion, uFovK: fovK, uOne: { value: 1 }, uPeaks: { value: peaks }, uRanges: { value: ranges }, tTree: { value: null } };
  const far = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FAR_VS, fragmentShader: FAR_FS, uniforms: farU, transparent: true, depthTest: true, depthWrite: false, toneMapped: false }));
  far.frustumCulled = false; far.renderOrder = 50; bg.add(far);

  const uniforms = {           // shared by the 3D layers
    uTime: time, uMotion: motion,
    uMoonDir: { value: new THREE.Vector3(...MOON_DIR) },
    uWdir: { value: new THREE.Vector2(1, 0) }, uSwell: { value: 0.5 },
    // (2026-12-02) one strong gust on demand (gust(), after a way in): (start on uTime, strength, m/s, m left of the
    // eye it starts); the tree reads it through wind-field.js windPulse, the meadow and the plants the same formula
    uGustPulse: { value: new THREE.Vector4(0, 0, ARRIVAL_GUST.speed, ARRIVAL_GUST.from) },
    uPtr: { value: new THREE.Vector4(-9, -9, 0, 0) },        // pointer ndc x, y, stir (signed spring displacement), 0
    // (v11j Part Q) three pointer springs: (ndc x, y, displacement, 0); uPtr mirrors the most recent one
    uPtrS: { value: [0, 1, 2].map(() => new THREE.Vector4(-9, -9, 0, 0)) },
    uPxScale: { value: 900 },
  };
  let tree = null, meadow = null;
  const scene = new THREE.Scene();
  scene.add(bg);

  const copyScene = new THREE.Scene();
  const copyU = { tSrc: { value: null }, uTime: time };
  const copy = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_VS, fragmentShader: COPY_FS, uniforms: copyU, depthTest: false, depthWrite: false, toneMapped: false }));
  copy.frustumCulled = false; copyScene.add(copy);

  function tex(name, { repeat = false, mip = true, srgb = false } = {}) {
    return new Promise((resolve, reject) => {
      new THREE.TextureLoader().load(BASE + name, (t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;   // the shaders work in display values
        t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        t.generateMipmaps = mip;
        t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.anisotropy = 8;
        textures.push(t);
        resolve(t);
      }, undefined, reject);
    });
  }

  async function load() {
    const [stars, mw, bark, barkN, barkH, leaf, grassAtlas, rock, rockN, ...cl] = await Promise.all([
      Promise.resolve(null), tex('milkyway.webp'),   // (Part Q: the stars are generated in the sky shader; stars.webp retired)
      tex('bark.webp', { repeat: true }), tex('bark-n.webp', { repeat: true }), tex('bark-h.webp', { repeat: true }),
      tex('leaf-atlas.webp'), Promise.resolve(null),   // (v11h: grass-atlas.webp retired: the plants are geometry)
      tex('rock.webp', { repeat: true }), tex('rock-n.webp', { repeat: true }),
      // (v11j: one texture per file, shared by its cards: the panorama has ~40 cards on 9 photographs)
      ...(() => { const once = new Map(); return CLOUD_SET.map((c) => { if (!once.has(c.file)) once.set(c.file, tex(c.file + '?v=w')); return once.get(c.file); }); })(),
    ]);
    const [moonT, treeT, nearT] = await Promise.all([tex('moon.webp'), tex('treeline.webp?v=11t2'), tex('treeline-near.webp?v=11u4')]);   // (v11j: the atlas grew to 2048 x 2048: a fresh URL, never an old cached copy with the new rects)
    skyU.tMW.value = mw; skyU.tMoon.value = moonT;
    farU.tTree.value = treeT;
    // v11h: the painted tree-line cards, each standing on the meadow's far edge
    TREE_CARDS.forEach(([part, cu, scale, sink, haze, lift, flip], i) => {
      let sub = TREE_PARTS[part].sub;
      const w = TREE_PARTS[part].wm * scale;
      if (flip) sub = [sub[2], sub[1], sub[0], sub[3]];
      const aspect = (Math.abs(sub[2] - sub[0]) * 2048) / (Math.abs(sub[3] - sub[1]) * AH);
      const h = (w * DESIGN.aspect) / aspect;
      const foot = edgeVAt(cu) + sink;
      const u = { tMap: { value: treeT }, uFovK: fovK, uRect: { value: new THREE.Vector4(cu - w / 2, foot - h, w, h) }, uSub: { value: new THREE.Vector4(...sub) }, uHaze: { value: haze }, uLift: { value: lift }, uZ: { value: 1 }, uFoot: { value: 0 }, uRim: { value: 0.9 } };
      const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TREE_VS, fragmentShader: TREE_FS, uniforms: u, transparent: true, depthTest: true, depthWrite: false, toneMapped: false }));
      m.frustumCulled = false; m.renderOrder = 60 + i;
      bg.add(m);
    });
    CLOUD_SET.forEach((c, i) => {
      const g = CLOUD_GRADES[c.grade || 'body'];
      const u = {
        tMap: { value: cl[i] }, uTime: time, uMotion: motion, uFovK: fovK, uMoon: moonU,
        uRect: { value: new THREE.Vector4(...c.rect) }, uShift: { value: new THREE.Vector2() },
        uFlow: { value: c.flow != null ? c.flow : 0.004 }, uOpacity: { value: c.opacity != null ? c.opacity : 1 }, uKey: { value: c.key || 1 },
        cShadow: { value: new THREE.Vector3(...g[0]) }, cMid: { value: new THREE.Vector3(...g[1]) }, cLight: { value: new THREE.Vector3(...g[2]) },
        uFade: { value: new THREE.Vector4(...(c.fade || [0.08, 0.08, 0.08, 0.08])) }, uLow: { value: c.low != null ? c.low : 2 },
        uSub: { value: new THREE.Vector4(...(c.sub || [0, 0, 1, 1])) },
        uSkew: { value: c.skew || 0 }, uFadeT: { value: 1 }, uWisp: { value: c.wisp != null ? c.wisp : 1 }, uFlat: { value: c.flat || 0 },
        uSimp: { value: c.simp || 0 }, uSimpLow: { value: c.simpLow || 0 }, uShowMoon: { value: SHOW_MOON ? 1 : 0 },
        uTopClear: { value: c.pan === DRIFT.upper || c.pan === DRIFT.high || c.pan === DRIFT.streak || c.pan === DRIFT.mid ? 1 : 0 },
      };
      const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, uniforms: u, transparent: true, depthTest: true, depthWrite: false, toneMapped: false }));
      m.frustumCulled = false; m.renderOrder = 10 + i * (39 / CLOUD_SET.length);   // (v11z: "those clouds shouldn't be passing that tree": the list grew past ~53 cards, so the later ones drew over the far land (50) and the trees (60+); now every card stays below 49)
      bg.add(m);
      cloudCards.push({ def: c, u, mesh: m });
      if (c.j) state.v11j.push(m);
    });
    tree = createTree(THREE, { S2W, W2S, uniforms, bark, barkN, barkH, barkHeight: await imageData(BASE + 'bark-h.webp', 256), leaf });
    meadow = createMeadow(THREE, { S2W, W2S, uniforms, grassAtlas, rock, rockN, leaf });
    scene.add(meadow.object, tree.object);
    state.tree = tree; state.meadow = meadow;
    addSoloTrees(treeT, nearT);
    resize();
    // (Part Q: the first visit froze ~2.5 s compiling shaders) compiled here, during load, in parallel where the
    // driver allows (compileAsync), and against the canopy's own render target (the programs depend on the target
    // they draw into: compiled for the screen they would be built again on the first frame)
    {
      const prev = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(rt);
        if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera);
      } catch { /* compiled on first use */ } finally { renderer.setRenderTarget(prev); }
    }
    for (const t of textures) { try { renderer.initTexture(t); } catch { /* uploaded on first use */ } }
    state.ready = true;
  }

  /** v11j: the single trees (TREE_SOLO), each a card at its own distance (its clip depth from that distance: the
   *  meadow in front of it hides its foot), standing on the meadow, or beyond its edge sunk until the edge hides
   *  its foot. Placed once (the camera never moves). → state.solo (dev: their design rects) */
  function addSoloTrees(treeT, nearT) {
    const H = (meadow && meadow.heightAt) || (() => 0);
    const n = camera.near, f = camera.far;
    const zN = (dc) => (f + n) / (f - n) - (2 * f * n) / ((f - n) * dc);
    const base = 60 + TREE_CARDS.length;
    state.solo = [];
    TREE_SOLO.map((t) => t).sort((a, b) => b[2] - a[2]).forEach(([part, cu, dz, size, flip, sink = 0, hazeK = 1], i) => {
      const P = TREE_PARTS[part];
      if (!P) return;
      const wm = P.wm * size, hm = wm * (P.px[1] / P.px[0]);
      // the trunk's x on the ray through design u at this distance (the camera's depth there needs the height)
      let x = 0, y = 0;
      for (let k = 0; k < 3; k++) { y = H(x, dz); x = (2 * cu - 1) * TH * ((y - DESIGN.eye) * SP + dz * CP); }
      // beyond the meadow's edge: down until the edge hides the foot
      const ev = edgeVAt(cu) + 0.004;
      for (let k = 0; k < 400 && W2S(x, y, -dz).v < ev; k++) y -= 0.1;
      y -= sink;
      const ft = W2S(x, y, -dz), tp = W2S(x, y + hm, -dz);
      const w = wm / (2 * TH * ft.d), h = ft.v - tp.v;
      const tr = flip ? 1 - P.trunk : P.trunk;
      let sub = P.sub;
      if (flip) sub = [sub[2], sub[1], sub[0], sub[3]];
      // (Part Q: "some of the ones that are not that far away have too much fog") haze only grows far off
      const haze = (0.03 + 0.34 * (1 - Math.exp(-Math.max(0, dz - 40) / 140))) * hazeK;
      const u = {
        tMap: { value: part.startsWith('n_') ? nearT : treeT }, uFovK: fovK, uRect: { value: new THREE.Vector4(cu - tr * w, tp.v, w, h) }, uSub: { value: new THREE.Vector4(...sub) },
        uHaze: { value: haze }, uLift: { value: dz < 40 ? 0.85 : 1.0 }, uZ: { value: zN(ft.d) }, uFoot: { value: cu < 0.45 || hazeK < 1 ? 0 : Math.min(1, Math.max(0, (dz - 90) / 90)) },   // (Part V: the left trees stand in the grass, no haze at their feet)
        uRim: { value: dz < 40 ? 2.0 : dz < 100 ? 1.4 : 0.9 },   // (Part Q: gentler; U4: a little of it back)
      };
      const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: TREE_VS, fragmentShader: TREE_FS, uniforms: u, transparent: true, depthTest: true, depthWrite: false, toneMapped: false }));
      m.frustumCulled = false; m.renderOrder = base + i;
      bg.add(m);
      state.v11j.push(m);
      state.solo.push({ part, rect: [cu - tr * w, tp.v, w, h].map((v) => +v.toFixed(4)), d: +ft.d.toFixed(1), y: +y.toFixed(2) });
    });
  }

  let rt = null;
  const size = new THREE.Vector2();
  function ensureTarget() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x), h = Math.max(1, size.y);
    // MSAA 2x on both tiers (pass 2b: 4x on high cost ~3.5 ms more at 1600x900 for little visible gain: the
    // grass blades are never thinner than ~1 px and the leaves use alpha to coverage). ?nsamp= overrides (dev)
    const q = new URLSearchParams(location.search).get('nsamp');
    const samples = q != null ? +q : 2;
    if (rt && rt.width === w && rt.height === h && rt.samples === samples) return;
    if (rt) rt.dispose();
    rt = new THREE.WebGLRenderTarget(w, h, { samples, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    copyU.tSrc.value = rt.texture;
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    camera.fov = fovFor(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const tv = Math.tan((camera.fov / 2) * DEG), th = tv * camera.aspect;
    fovK.value.set(TH / th, TV / tv);
    ensureTarget();
  }

  function update(t, still) {
    time.value = t;
    motion.value = still ? 0 : 1;
    const w = windDir(t);
    uniforms.uWdir.value.set(w.x, w.d);
    uniforms.uSwell.value = windSwell(t);
    const s = windSample(1.5, 6, t, state.wind);
    state.gust = s.gust;
    const pr = renderer.getPixelRatio();
    uniforms.uPxScale.value = (innerHeight * pr) / (2 * Math.tan((camera.fov / 2) * DEG));
    // (v11j Part Q, meadow agent) the pointer as springs: a sweep's SPEED kicks a spring where it passes (one of three
    // pockets, so one left behind keeps swaying where it was; a slow hover barely moves anything); each sways back
    // with a gentle overshoot or two and settles in ~2–3 s; the active pocket's place glides after the pointer
    const P = uniforms.uPtr.value, PS = uniforms.uPtrS.value, pnow = performance.now();
    const pdt = Math.min(0.05, (pnow - (ptr.last || pnow)) / 1000); ptr.last = pnow;
    const kick = ptr.kick; ptr.kick = 0;
    if (kick > 0 && !still) {
      let best = ptr.active;
      if (best < 0 || Math.hypot(PS[best].x - ptr.x, (PS[best].y - ptr.y) * 0.6) > 0.26) {
        let m = 1e9;
        for (let i = 0; i < PS.length; i++) { const e = Math.abs(PS[i].z) + 0.3 * Math.abs(ptr.v[i]); if (e < m) { m = e; best = i; } }
        PS[best].x = ptr.x; PS[best].y = ptr.y; ptr.active = best;
      }
      ptr.v[best] = Math.min(2.8, ptr.v[best] + kick);
    }
    if (ptr.active >= 0) { const k = 1 - Math.exp(-pdt / 0.3), A = PS[ptr.active]; A.x += (ptr.x - A.x) * k; A.y += (ptr.y - A.y) * k; }
    const SW = 2 * Math.PI * 0.55, SZ = 0.28;               // ~1.8 s period, damping ratio 0.28
    for (let i = 0; i < PS.length; i++) {
      if (still) { PS[i].z = 0; ptr.v[i] = 0; continue; }
      for (let n = 0; n < 2; n++) { const h = pdt / 2; ptr.v[i] += (-SW * SW * PS[i].z - 2 * SZ * SW * ptr.v[i]) * h; PS[i].z += ptr.v[i] * h; }
      PS[i].z = Math.max(-0.7, Math.min(0.9, PS[i].z));
    }
    if (ptr.active >= 0) P.set(PS[ptr.active].x, PS[ptr.active].y, PS[ptr.active].z, 0);
    // clouds (v11h): the panorama slides right, each layer at its own speed, every card wrapping out of sight
    // (its right edge past the left of the widest screen before it comes round); the clock advances by the
    // frame's time only (a jump in the world clock, a pause or ?freeze does not move it)
    const dtc = state.lastT == null ? 0 : Math.min(0.1, Math.max(0, t - state.lastT));
    state.lastT = t;
    if (!still) state.cloudT += dtc;
    const T = state.cloudT;
    for (const c of cloudCards) {
      const x0 = c.def.rect[0], w = c.def.rect[2];
      const lb = -0.42 - w;
      const x = lb + ((((x0 + (c.def.pan || 0) * T - lb) % PAN) + PAN) % PAN);
      c.u.uShift.value.set(x - x0, 0);
    }
    if (tree) tree.update(t);
    if (meadow) meadow.update(t);
  }

  function render(t, ctx) {
    if (!state.ready) return;
    update(t, ctx && ctx.still);
    ensureTarget();
    const r = renderer;
    const prevRT = r.getRenderTarget(), ac = r.autoClear;
    try {
      r.autoClear = true;
      r.setRenderTarget(rt);
      r.render(scene, camera);           // (one call: see the note at bg above)
    } finally { r.autoClear = ac; r.setRenderTarget(prevRT); }
    ctx.renderToScreen(copyScene, ortho);
  }

  /** the pointer over the scene (CSS px): stirs the leaves and grass near it */
  let lastPtr = null;
  const ptr = { x: -9, y: -9, last: 0, kick: 0, active: -1, v: [0, 0, 0], lt: 0 };   // (Part Q: the springs, in update)
  // (owner 2026-11-22: "no interactions with the grass and stuff for now") -- the cursor no longer pushes the
  // grass, plants or the tree; true brings the Part Q springs back. The fireflies still read the position.
  const PLANT_POINTER = false;
  function pointer(x, y) {
    const nx = (x / innerWidth) * 2 - 1, ny = 1 - (y / innerHeight) * 2, now = performance.now();
    if (PLANT_POINTER && lastPtr) {
      const sp = Math.hypot(nx - lastPtr[0], ny - lastPtr[1]);
      const speed = sp / Math.max(0.008, (now - ptr.lt) / 1000);          // ndc per second
      const u = Math.min(1, Math.max(0, (speed - 0.3) / 3.7));
      ptr.kick += sp * 4.5 * u * u * (3 - 2 * u);                          // a fast sweep kicks, a slow hover hardly
    }
    lastPtr = [nx, ny]; ptr.lt = now;
    ptr.x = nx; ptr.y = ny;
  }

  function dispose() {
    for (const t of textures) t.dispose();
    if (rt) rt.dispose();
    if (tree) tree.dispose();
    if (meadow) meadow.dispose();
    bg.traverse((o) => { if (o.material) o.material.dispose(); });
    state.ready = false;
  }
  /** (2026-12-02, owner: "start off every transition with a strong wind blow") a strong gust crosses the meadow, the
   *  plants and the tree from the left, now (worlds.js arrived() → notes.js gust()) */
  function gust() {
    uniforms.uGustPulse.value.set(time.value, ARRIVAL_GUST.strength, ARRIVAL_GUST.speed, ARRIVAL_GUST.from);
    setGustPulse(time.value, ARRIVAL_GUST.strength, ARRIVAL_GUST.speed, ARRIVAL_GUST.from);   // (the sound hears it too)
  }
  return { load, render, update, resize, pointer, gust, toScreen: plateToScreen, sample: notesWind, state, uniforms, scene, camera, bg, dispose };
}
