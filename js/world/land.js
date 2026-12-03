// ─────────────────────────────────────────────────────────────────────────────
//  The far land beyond the cove (v7) — js/world/land.js
//
//  Basalt headlands and eroded volcanic ranges out past the arch (land-defs.js: A basalt headland right,
//  B + B2 volcanic massifs behind it, C2 a two-block basalt island left, C the far volcanic range), with
//  two big waterfalls and two small ones (land-defs.js FALLS; v11h: only the big left one is drawn, FALLS_SHOWN;
//  the forest / scrub canopy now from an aerial photograph, see the albedo pass) and the dawn sea mist (land-mist.js),
//  drawn as a DEFERRED MATTE for the fixed camera:
//  the land's visible surface never moves, so it is resolved once per projection and only lit per frame.
//
//    load      (create → ready)   decode the baked heightfields (assets/land/<layer>-h.png / -aux.png, 2.7 MB
//                                 for all five; tools/land_bake.py) into RGBA8 textures; the dev fallback
//                                 generates the same bytes in module workers (land-worker.js, ?landgen=1)
//    bake      (per projection)   a ray march of every layer's heightfield, 4 rays per pixel, at the LAND
//                                 RESOLUTION (output size × the tier's default render scale, ≤ 1100 px tall;
//                                 independent of the adaptive render scale) inside the land's screen rect, in
//                                 6 horizontal stripes → G-buffer (distance, layer, coverage, height | normal,
//                                 heightfield normal y); on the Faroe layers the normal gets per-pixel basalt
//                                 detail there (thin lava-flow ledges, joints, bulges; the texel-column
//                                 aliasing of near-vertical faces smoothed), then a material pass → albedo +
//                                 openness per pixel (grass on the ledges in broken runs; static per camera),
//                                 then (v9 r2) a depth-structure pass from the distances (halo above each
//                                 nearer silhouette, own-crest band, depth behind the land below; RGBA8).
//                                 ≈ 50–80 ms GPU, during the loader (main waits for `ready`) and on resize /
//                                 view / tier changes (debounced 150 ms while the clock runs live).
//    shadows   (light moved)      soft heightfield shadows per layer in its own texel space at half
//                                 resolution, marched across ALL layers (B's peaks shade A at golden hour);
//                                 when env.keyDir has moved > 0.4° a new set is rendered a few stripes per
//                                 frame (≤ ~0.15 ms) and cross-faded in over 30 frames — never a hitch.
//    light     (every frame)      one pass over the land's pixels into a render target: key light × shadow,
//                                 sky / hemisphere light shaped by openness (ribs pale, couloirs dark: form
//                                 in backlight), a wet band + broken surf at the cliff feet (≥ 1–2 px), the
//                                 waterfalls (FALLS: ribbons with flowing ropes, frayed edges, a cascade
//                                 step, spray at the foot; glowing when backlit), then this module's own
//                                 aerial perspective (post's model: height-averaged density + sea-level
//                                 mist, per-layer haze steps, softer far crests, a moonlit-air floor at
//                                 night, a forward-scatter lobe and a thin crest rim toward a low sun), low
//                                 patchy valley mist and the sea mist on the land's feet (both scaled per
//                                 phase by land-mist.js mistPhase: strongest at dawn).
//    sea mist  (scene, every frame) land-mist.js: a thin band of mist on the horizon (a cylinder strip
//                                 1.4 km out, depth-tested so the cove stays clear), dawn-strong.
//    composite (scene, every frame) two quads over the land's rects (left / right of the open centre) at
//                                 renderOrder −99 (after the water, before every other transparent), at a
//                                 constant depth of 650 m (nearer than any land, farther than anything that
//                                 can stand in front of it: early-z behind the arch), premultiplied; samples the light target at the
//                                 TAA-jittered position, so the land is reconstructed like the rest of the
//                                 scene. It writes no depth: post's atmosphere treats it as sky and never
//                                 hazes it twice. Layer NO_REFLECT.
//    reflection (water's side pass) a second quad on LAYERS.DEFAULT that draws only for the mirrored water
//                                 camera (below the sea): per pixel it finds the land the mirrored ray sees
//                                 (the main camera's G-buffer, corrected for the 2·eye-height parallax) and
//                                 writes its colour with its real depth, so the water's resolve counts it as
//                                 distant geometry (alpha) and its anchored lookup draws streaks from the
//                                 land's waterline. No change to the water module was needed.
//  Cost (this machine's Intel Arc iGPU, medium, in-app per-pass timers, interleaved A/B in one load, v6c):
//    light pass 0.24 ms at 1920×1080 (land 1440×810; 0.19 ms at 1600×900); composite ≈ 0 (−0.02…+0.1 ms
//    on the scene pass: early-z works, it draws after every opaque mesh); shadows ≤ 2 stripes per frame
//    only while the light moves; nothing in the shadow-map pass; a re-bake ≈ 0.1–0.4 s GPU (once per
//    projection, in stripes). The reflection quad itself is ≈ free, but the coverage it writes makes the
//    WATER's shader run its anchored 3-tap lookup under the land: +0.4–0.7 ms on the scene pass's timer
//    at 1080p (whole-frame delta inside the ±0.5 ms noise) — see reflection.onBeforeRender.
//
//  create(ctx) → { object, ready (Promise: the first bake is done), update(dt), dispose(), stats(),
//                  bake() (dev: force a re-bake), uniforms (dev: the light pass's uniforms) }
//  env written: env.land = { ready, peaks: [[az°, el°, width°] …] (land-defs.js PEAKS: the isolated summits
//               for the sky's orographic caps), rect: {x0, x1, y0, y1} (NDC of the land's screen rect),
//               gbuf (G-buffer textures [g0, g1]), colorTex (the lit land, premultiplied, land resolution),
//               size: [w, h] } — published with ready: false at create, completed when the bake is done.
//  env read: camera (projection incl. lens shift; jitter inside post's render), outputSize, quality
//            (renderScale, tier), params ('scale', 'landgen', 'landdebug'), clock, time, keyDir, keyColor,
//            keyIntensity, atmosphere (lighting: color, sunColor, sunDir, lobePower, density, heightFalloff,
//            start, maxOpacity, mistColor), night, motion; getModule('lighting').hemi (optional).
//  events handled: 'resize', 'view:changed', 'quality:changed' → re-bake.  Emits none.
//  Dev: ?landdebug=1 normals · 2 albedo · 3 shadow · 4 haze (r) / mist (g) · 5 layer id (A red, B green,
//       B2 blue, C2 yellow, C magenta: masks for measuring) · 6 foot: wet band (r) / surf (g) / height (b) ·
//       7 depth structure (r halo above a nearer silhouette, g own-crest band, b behind the land below);
//       ?landgen=1 generate in workers instead of loading assets/land (slow: 4–13 s per layer);
//       ?landr2=0 the round-1 look without the v9 r2 depth planes (A/B).
// ─────────────────────────────────────────────────────────────────────────────
import { LAYERS } from '../env.js';
import { VIEW, WATER_LEVEL } from '../layout.js';
import { loadTexture } from '../lib/assets.js';
import { LAYER_DEFS, LAND_FORMAT, FALLS, PEAKS, CAM } from './land-defs.js';
import { createSeaMist, mistPhase } from './land-mist.js';
import { createPaletteSample, samplePalette, ANCHORS } from './sky-palette.js';

const MANIFEST = 'assets/land/land.json';
const MAX_LAND_HEIGHT = 1100;     // px: the bake / light resolution is capped here (hazy distant land)
const BAKE_STRIPES = 6;           // the bake runs in horizontal stripes (TDR safety on integrated GPUs)
const BAKE_DEBOUNCE_MS = 150;     // re-bake this long after the last resize / view change (live motion)
const SHADOW_SCALE = 0.5;         // shadow maps at half the heightfield resolution
const SHADOW_MOVE = 0.4;          // degrees the key light moves before the shadows are re-rendered
const SHADOW_STRIPES = 4;         // stripes per layer; SHADOW_PER_FRAME of them are rendered each frame
const SHADOW_PER_FRAME = 2;
const SHADOW_FADE_FRAMES = 30;    // the new shadow set cross-fades in over this many frames
const RENDER_ORDER = -99;         // after the water (−100), before every other transparent object
const DENSITY = 0.75;             // the land's share of post's haze density (its own aerial perspective; v7: 0.85 → 0.75, richer near layers)
const NO_DEPTH_FAR = 0.97;        // the reflection quad's depth is clamped to this fraction of camera.far
const COMPOSITE_DEPTH = 650;      // m: the composite quad's constant depth (see the composite below)
const MIE_GAIN = 0.6;             // forward-scatter lobe toward a low sun (× the haze's sun colour)
const RIM_GAIN = 0.45;            // crest rim near a low sun
// v11h (the owner: "the waterfall, I only want one"): only the big left fall is drawn — it drops from the
// headland's lip straight into the sea, in the open frame left of the opening (C2, az -12.2°; the big right
// fall now stands behind the trees' crowns); the others stay cut into the heightfields only (their alcoves are
// part of the baked form) and are not drawn
const FALLS_SHOWN = FALLS.filter((f) => f.layer === 'C2' && f.az < -10);
const NF = FALLS_SHOWN.length;    // waterfalls drawn in the light pass
// the land seen from the camera never changes, so neither does the screen rect: computed per projection
const FS_VERT = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export async function create(ctx) {
  const { THREE, renderer, camera, env } = ctx;
  const params = env.params || new URLSearchParams();
  const debug = Number(params.get('landdebug')) || 0;
  const r2 = params.get('landr2') !== '0';   // dev: ?landr2=0 drops the v9 round-2 depth planes (A/B evidence)
  const NL = LAYER_DEFS.length;
  if (Math.hypot(CAM[0] - VIEW.position[0], CAM[1] - VIEW.position[1], CAM[2] - VIEW.position[2]) > 0.5) {
    console.info('[land] layout.VIEW moved since the land was authored (land-defs.js CAM): the composition may drift');
  }

  const object = new THREE.Group();
  object.name = 'land';
  env.land = { ready: false, peaks: PEAKS.map((p) => p.slice()), rect: null, gbuf: null, colorTex: null, size: [0, 0] };

  // ---------------------------------------------------------------- shared GLSL (heightfield access)
  const hDecl = LAYER_DEFS.map((_, i) => `uniform highp sampler2D uH${i};`).join('\n');
  const hDispatch = LAYER_DEFS.map((_, i) => `  ${i ? 'else ' : ''}if (i == ${i}) h = sampleH(uH${i}, uFa[${i}], uFb[${i}], uHq[${i}], xz);`).join('\n');
  const COMMON = /* glsl */ `
precision highp float;
precision highp int;
#define NL ${NL}
uniform vec4 uFa[NL];    // frame: origin x, z; U (across) x, z
uniform vec4 uFb[NL];    // frame: width u, v (m); texels u, v
uniform vec2 uHq[NL];    // height decode: hmin, metres per 16-bit step
uniform float uHmax[NL];
uniform int uNL, uSteps, uSub;
// layer type: 0 Faroe basalt (A, C2), 1 volcanic massifs (B, B2, C)
const int LTYPE[NL] = int[NL](${LAYER_DEFS.map((d) => (d.type === 'faroe' ? 0 : 1)).join(', ')});
${hDecl}
vec2 localUV(int i, vec2 xz) {
  vec2 d = xz - uFa[i].xy;
  vec2 U = uFa[i].zw, V = vec2(U.y, -U.x);
  return vec2(dot(d, U), dot(d, V)) / uFb[i].xy + 0.5;
}
float decodeH(vec4 t, vec2 q) { return q.x + dot(floor(t.rg * 255.0 + 0.5), vec2(256.0, 1.0)) * q.y; }
// bilinear height (m) at world xz; −1e4 outside the layer's footprint
float sampleH(highp sampler2D t, vec4 fa, vec4 fb, vec2 q, vec2 xz) {
  vec2 d = xz - fa.xy;
  vec2 U = fa.zw, V = vec2(U.y, -U.x);
  vec2 uv = vec2(dot(d, U), dot(d, V)) / fb.xy + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return -1e4;
  vec2 p = uv * fb.zw - 0.5;
  vec2 f = fract(p);
  ivec2 i0 = ivec2(floor(p)), mx = ivec2(fb.zw) - 1;
  ivec2 a = clamp(i0, ivec2(0), mx), b = clamp(i0 + 1, ivec2(0), mx);
  float h00 = decodeH(texelFetch(t, a, 0), q), h10 = decodeH(texelFetch(t, ivec2(b.x, a.y), 0), q);
  float h01 = decodeH(texelFetch(t, ivec2(a.x, b.y), 0), q), h11 = decodeH(texelFetch(t, b, 0), q);
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}
float H(int i, vec2 xz) {
  float h = -1e4;   // (one return: D3D's compiler warns about the early-return form)
${hDispatch}
  return h;
}
const float RE = 6.371e6 / 0.87;   // effective earth radius with standard refraction
`;

  // ---------------------------------------------------------------- per-layer uniforms (filled on load)
  const Fa = LAYER_DEFS.map(() => new THREE.Vector4()), Fb = LAYER_DEFS.map(() => new THREE.Vector4());
  const Hq = LAYER_DEFS.map(() => new THREE.Vector2()), Hmax = LAYER_DEFS.map(() => 0);
  const Look = LAYER_DEFS.map((d) => new THREE.Vector4(d.look.haze, d.look.hazeNight, d.look.detail, d.type === 'faroe' ? 0 : 1));
  const TexScale = LAYER_DEFS.map((d) => d.cell * 60);
  const hTex = new Array(NL).fill(null), auxTex = new Array(NL).fill(null);
  const heightUniforms = () => {
    const u = { uFa: { value: Fa }, uFb: { value: Fb }, uHq: { value: Hq }, uHmax: { value: Hmax }, uNL: { value: NL }, uSteps: { value: 0 }, uSub: { value: 0 } };
    for (let i = 0; i < NL; i++) u[`uH${i}`] = { value: null };
    return u;
  };
  const fsQuad = (material) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material); m.frustumCulled = false; return m; };
  const fsCam = new THREE.Camera();
  const rawMat = (name, uniforms, frag, extra = {}) => new THREE.RawShaderMaterial({
    name, glslVersion: THREE.GLSL3, uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, ...extra,
  });

  // ---------------------------------------------------------------- bake: G-buffer
  const bakeU = { ...heightUniforms(), uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2() }, uPixAngle: { value: 0.001 } };
  bakeU.uSteps.value = 1400; bakeU.uSub.value = 4;
  const bakeMat = rawMat('land-bake', bakeU, COMMON + /* glsl */ `
uniform mat4 uProjInv, uCamWorld;
uniform vec3 uCamPos;
uniform vec2 uRes;
uniform float uPixAngle;   // radians per land pixel
layout(location = 0) out vec4 g0;
layout(location = 1) out vec4 g1;
vec3 rayDir(vec2 frag) {
  vec4 v = uProjInv * vec4(frag / uRes * 2.0 - 1.0, 1.0, 1.0);
  return normalize(mat3(uCamWorld) * (v.xyz / v.w));
}
// distance to the first hit of layer i along the ray (curvature + refraction included), or −1
float march(int i, vec3 ro, vec3 rd, float tLimit) {
  vec2 U = uFa[i].zw, V = vec2(U.y, -U.x);
  vec2 d0 = ro.xz - uFa[i].xy;
  vec2 o = vec2(dot(d0, U), dot(d0, V)), r = vec2(dot(rd.xz, U), dot(rd.xz, V));
  vec2 hw = uFb[i].xy * 0.5;
  vec2 inv = 1.0 / vec2(abs(r.x) < 1e-8 ? 1e-8 : r.x, abs(r.y) < 1e-8 ? 1e-8 : r.y);
  vec2 ta = (-hw - o) * inv, tb = (hw - o) * inv;
  vec2 tmin = min(ta, tb), tmax = max(ta, tb);
  float t0 = max(max(tmin.x, tmin.y), 1.0), t1 = min(min(tmax.x, tmax.y), tLimit);
  if (rd.y > 0.0) t1 = min(t1, (uHmax[i] - ro.y) / rd.y + 400.0);   // climbed past the layer's top
  if (t1 <= t0) return -1.0;
  float t = t0, tp = t0;
  float cell = uFb[i].x / uFb[i].z;
  for (int k = 0; k < uSteps; k++) {
    vec3 p = ro + rd * t;
    float gap = p.y + t * t / (2.0 * RE) - H(i, p.xz);
    if (gap < 0.0) {
      float a = tp, b = t;
      for (int j = 0; j < 10; j++) {
        float m = 0.5 * (a + b);
        vec3 q = ro + rd * m;
        if (q.y + m * m / (2.0 * RE) - H(i, q.xz) < 0.0) b = m; else a = m;
      }
      return b;
    }
    tp = t;
    t += clamp(gap * 0.3, max(t * 0.0003, cell * 0.3), cell * 1.5);
    if (t > t1) break;
  }
  return -1.0;
}
vec3 normalAt(int i, vec2 xz, float e) {
  vec2 U = uFa[i].zw, V = vec2(U.y, -U.x);
  float hu = H(i, xz + U * e) - H(i, xz - U * e);
  float hv = H(i, xz + V * e) - H(i, xz - V * e);
  vec2 g = (U * hu + V * hv) / (2.0 * e);
  return normalize(vec3(-g.x, 1.0, -g.y));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// Faroe basalt at the scale the heightfield cannot carry (A: 1.8 m cells seen from 0.8–1.6 km, ≈ 1 m per
// land pixel): the coarse normal first loses the texel-column aliasing of near-vertical faces (blended
// toward a 6-cell footprint), then gets per-pixel detail — thin lava-flow ledges (a riser, a dark lip,
// a grassy tread) every ~2 cells at irregular spacing, joints that do not continue across a ledge, and
// broad irregular bulges. Static for the fixed camera, so it lives in the bake (no per-frame cost).
// Returns the detailed normal (g1.w keeps the heightfield normal's y: the material pass needs both).
vec3 basaltNormal(int i, vec3 p, vec3 n, vec3 nw, vec3 nww, float pix) {
  float cell = uFb[i].x / uFb[i].z;
  float steep = smoothstep(0.35, 0.75, 1.0 - n.y);
  // where a land pixel is as wide as a cell (C2 at 3–4 km) the gullies of a near-vertical face are only a
  // few pixels apart and their alternating facings read as faint vertical drape streaks: lean much harder
  // on the 6- and 16-cell normals there and let the per-pixel ledges and masses below carry the face's
  // detail instead (horizontal strata, broken joints: layered basalt rather than curtains)
  float far = smoothstep(0.45, 0.95, pix / cell);
  vec3 nc = normalize(mix(n, mix(nw, nww, 0.6 * far), steep * (0.4 + 0.45 * far)));
  // the face's frame: T along the face (horizontal), B up the face
  vec3 T = normalize(vec3(nc.z, 0.0, -nc.x) + vec3(1e-4, 0.0, 0.0));
  vec3 B = normalize(cross(nc, T));
  // a horizontal coordinate that does not depend on the (per-pixel) normal: noise sampled along T itself
  // jumped between neighbouring pixels of different facing and speckled the face
  float along = dot(p.xz, uFa[i].zw) + 0.6 * dot(p.xz, vec2(uFa[i].w, -uFa[i].z));
  float L = 2.8 * cell;                                         // mean ledge spacing (A ≈ 5 m, ~4 px)
  // the ledges, averaged over the pixel's height on the face (4 taps): a 1–2 px tread would alias into
  // dots with a single sample
  float qo = 1.6 * vnoise(vec2(along / (11.0 * cell), 1.3)) + 0.5 * vnoise(vec2(along / (2.5 * cell), 5.1));
  float tread = 0.0, lip = 0.0, joint = 0.0;
  for (int s = 0; s < 4; s++) {
    float q = (p.y + (float(s) - 1.5) * 0.25 * pix) / L + qo;
    float f = fract(q), k = floor(q);
    // not every flow leaves a ledge: about half of them, in runs along the face
    float keep = smoothstep(0.3, 0.55, vnoise(vec2(along / (16.0 * cell), k * 3.7)));
    tread += smoothstep(0.6, 0.75, f) * (1.0 - smoothstep(0.92, 1.0, f)) * keep;
    lip += smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.06, 0.2, f)) * keep;
    joint += vnoise(vec2(along / (1.3 * cell), k * 7.31)) - 0.5;          // breaks at every ledge
  }
  tread *= 0.25; lip *= 0.25; joint *= 0.25;
  float bulge = vnoise(vec2(along / (7.0 * cell), p.y / (5.0 * cell))) - 0.5;
  // fade the detail out where a land pixel is wider than the ledges (C2 at 3–4 km keeps the bulges)
  float res = smoothstep(1.1, 0.45, pix / L);
  // (far faces: flow-thick masses, wide and low — horizontal light/dark bands that cross the gullies)
  float mass = vnoise(vec2(along / (5.0 * cell), p.y / (1.6 * cell) + 2.7)) - 0.5;
  vec3 d = nc + steep * (B * (0.3 * bulge) + T * (0.75 * bulge)) + (steep * far) * (B * (0.7 * mass) + T * (0.25 * mass))
              + steep * res * (vec3(0.0, 1.0, 0.0) * (0.85 * tread) - B * (0.4 * lip) + T * (0.15 * joint));
  return normalize(d);
}
void main() {
  const vec2 offs[4] = vec2[4](vec2(-0.125, -0.375), vec2(0.375, -0.125), vec2(0.125, 0.375), vec2(-0.375, 0.125));
  float bestT = 1e9; int bestL = -1, hits = 0;
  for (int s = 0; s < uSub; s++) {
    vec3 rd = rayDir(gl_FragCoord.xy + offs[s]);
    float lim = min(rd.y < 0.0 ? uCamPos.y / -rd.y : 1e9, 30000.0);   // the sea plane
    float st = 1e9; int sl = -1;
    for (int i = 0; i < uNL; i++) {
      float t = march(i, uCamPos, rd, min(lim, st));
      if (t > 0.0 && t < st) { st = t; sl = i; }
    }
    if (sl >= 0) { hits++; if (st < bestT) { bestT = st; bestL = sl; } }
  }
  if (bestL < 0) { g0 = vec4(0.0); g1 = vec4(0.0); return; }
  vec3 p = uCamPos + rayDir(gl_FragCoord.xy) * bestT;
  // .w: the terrain's height at the hit (the ray's height + the curvature drop)
  g0 = vec4(bestT, float(bestL), float(hits) / float(uSub), p.y + bestT * bestT / (2.0 * RE));
  float cell = uFb[bestL].x / uFb[bestL].z;
  vec3 n = normalAt(bestL, p.xz, cell);
  float rawY = n.y;
  if (LTYPE[bestL] == 0) n = basaltNormal(bestL, vec3(p.x, g0.w, p.z), n, normalAt(bestL, p.xz, 6.0 * cell), normalAt(bestL, p.xz, 16.0 * cell), bestT * uPixAngle);
  g1 = vec4(n, rawY);
}`);

  // ---------------------------------------------------------------- shadows (heightfield texel space)
  const shU = { ...heightUniforms(), uL: { value: new THREE.Vector3(0, 1, 0) }, uLayer: { value: 0 }, uSoft: { value: 20 } };
  shU.uSteps.value = 120;
  const shadowMat = rawMat('land-shadow', shU, COMMON + /* glsl */ `
uniform vec3 uL;
uniform int uLayer;
uniform float uSoft;
uniform vec2 uShSize;
out vec4 o;
void main() {
  int i = uLayer;
  vec2 uv = gl_FragCoord.xy / uShSize;
  vec2 U = uFa[i].zw, V = vec2(U.y, -U.x);
  vec2 xz = uFa[i].xy + U * (uv.x - 0.5) * uFb[i].x + V * (uv.y - 0.5) * uFb[i].y;
  if (uL.y < -0.05) { o = vec4(0.0); return; }
  float cell = uFb[i].x / uFb[i].z / ${SHADOW_SCALE.toFixed(2)};
  vec3 p = vec3(xz.x, H(i, xz) + cell * 1.2, xz.y);
  vec3 L = normalize(uL);
  float s = 1.0, t = cell * 3.0;
  for (int k = 0; k < uSteps; k++) {
    vec3 q = p + L * t;
    if (q.y > 1300.0) break;
    float hq = -1e4;
    for (int j = 0; j < uNL; j++) hq = max(hq, H(j, q.xz));
    s = min(s, uSoft * (q.y - hq) / t);
    if (s < 0.0) break;
    t = t * 1.08 + cell * 0.5;
  }
  o = vec4(clamp(s, 0.0, 1.0), 0.0, 0.0, 1.0);
}`);
  shU.uShSize = { value: new THREE.Vector2(1, 1) };
  const shRT = [[], []];   // [current, next][layer]

  // ---------------------------------------------------------------- material + light passes
  // CC0 detail photos already in the project (Poly Haven; assets/CREDITS.md), luminance only
  // (v7: the gneiss slab photo is no longer used — the volcanic layers take the basalt one; its slot stays blank)
  // (v11h, the owner: "fix those mountains too, the textures look ugly": slot 1 holds an aerial photograph of forest,
  // scrub and bare rock (Poly Haven aerial_rocks_04, 80 m, CC0): the far slopes take their canopy texture from it)
  const detailReady = Promise.all(['cliff_side', 'aerial_rocks_04', 'mossy_rock'].map((n) => (n ? loadTexture(`assets/tex/${n}/diff_1k.jpg`).catch(() => null) : null)));
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true;
  const lightU = {
    ...heightUniforms(),
    uLook: { value: Look }, uTexScale: { value: TexScale },
    uG0: { value: null }, uG1: { value: null }, uMat: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
    uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
    uTexRock: { value: blank }, uTexSlab: { value: blank }, uTexMoss: { value: blank },
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Color() },
    uHemiSky: { value: new THREE.Color() }, uHemiGround: { value: new THREE.Color() }, uSkyAmb: { value: new THREE.Color() },
    uAtmColor: { value: new THREE.Color() }, uAtmSun: { value: new THREE.Color() }, uMistCol: { value: new THREE.Color() },
    uAtm: { value: new THREE.Vector4(2.4e-4, 1 / 180, 60, 0.8) }, uHazeDir: { value: new THREE.Vector4(0, 1, 0, 8) },
    uMist: { value: new THREE.Vector4(0.8, 150, 0, 0) },
    uTime: { value: 0 }, uNight: { value: 0 }, uSnow: { value: 1 }, uPixAngle: { value: 0.001 }, uShMix: { value: 1 },
    uFallA: { value: FALLS_SHOWN.map((f) => new THREE.Vector4(f.az, f.halfWidth, f.top, LAYER_DEFS.findIndex((d) => d.name === f.layer))) },
    uFallB: { value: FALLS_SHOWN.map((f) => new THREE.Vector4(f.ledge || 0, f.jog || 0, f.bottom || 0, f.strength ?? 1)) },
    uSea: { value: new THREE.Vector4(0, 40, 0, 0) },
    uStruct: { value: blank }, uSep: { value: new THREE.Vector4(0, 0, 0, 0) }, uR2: { value: r2 ? 1 : 0 },
  };
  for (let i = 0; i < NL; i++) { lightU[`uAux${i}`] = { value: null }; lightU[`uShA${i}`] = { value: null }; lightU[`uShB${i}`] = { value: null }; }
  const auxDecl = LAYER_DEFS.map((_, i) => `uniform sampler2D uAux${i};`).join('\n');
  const shDecl = LAYER_DEFS.map((_, i) => `uniform sampler2D uShA${i}, uShB${i};`).join('\n');
  // (v11n: with the sixth layer (N) the material pass's samplers (aux + height per layer, the G-buffer, the three
  // detail photos) reached 17 of WebGL's 16: the snow mask (the height texture's B) is fetched only for layers whose
  // defs have snow (none since v7), so the pass needs one sampler per layer plus five)
  const auxDispatch = LAYER_DEFS.map((d, i) => `  if (L == ${i}) { aux = textureLod(uAux${i}, uv, 0.0);${d.snow ? ` snowM = texelFetch(uH${i}, clamp(ivec2(uv * uFb[${i}].zw), ivec2(0), ivec2(uFb[${i}].zw) - 1), 0).b;` : ''} }`).join('\n');
  const shDispatch = LAYER_DEFS.map((_, i) => `  if (L == ${i}) sh = mix(textureLod(uShA${i}, uv, 0.0).r, textureLod(uShB${i}, uv, 0.0).r, uShMix);`).join('\n');
  const LIGHT_FRAG = COMMON + /* glsl */ `
uniform vec4 uLook[NL];      // haze multiplier, haze floor at night, detail contrast, type (0 Faroe basalt, 1 volcanic)
uniform float uTexScale[NL];
uniform sampler2D uG0, uG1, uMat;
uniform vec2 uRes;
uniform mat4 uProjInv, uCamWorld;
uniform vec3 uCamPos;
uniform sampler2D uTexRock, uTexSlab, uTexMoss;
uniform vec3 uKeyDir, uKeyCol, uHemiSky, uHemiGround, uSkyAmb, uAtmColor, uAtmSun, uMistCol;
uniform vec4 uAtm, uHazeDir, uMist;
uniform vec4 uFallA[${NF}];   // waterfalls: az (deg), half-width (m), lip height (m), layer
uniform vec4 uFallB[${NF}];   //             cascade ledge (m, 0 none), its sideways jog (m), foot (m), strength
uniform vec4 uSea;            // sea mist on the land's feet: strength, scale height (m), dawn weight; w (v9 r2) front-plane depth
uniform sampler2D uStruct;    // (v9 r2) depth structure: r halo above a nearer silhouette, g own-crest band
uniform vec4 uSep;            // (v9 r2) per phase: plane separation, low-air warmth, low-air lift, distance compression
uniform float uR2;            // (v9 r2) 1, or 0 with ?landr2=0 (dev: the round-1 look, for A/B)
uniform float uTime, uNight, uSnow, uPixAngle, uShMix;
#ifdef MATPASS
${auxDecl}
#else
${shDecl}
#endif
out vec4 o;
float gLod;
const float PI = 3.14159265;
const float MIE_GAIN = ${MIE_GAIN.toFixed(3)}, RIM_GAIN = ${RIM_GAIN.toFixed(3)};
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
float fbm2(vec2 p) { return 0.6667 * vnoise(p) + 0.3333 * vnoise(p * 2.03 + 7.1); }
// value noise whose lattice wraps every 64 cells in y: the falls scroll it by mod(time · speed, 64) so the
// flow never jumps and the hash never sees huge arguments after a long session
float vnoiseW(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, 64.0), y1 = mod(i.y + 1.0, 64.0);
  return mix(mix(hash(vec2(i.x, y0)), hash(vec2(i.x + 1.0, y0)), f.x), mix(hash(vec2(i.x, y1)), hash(vec2(i.x + 1.0, y1)), f.x), f.y); }
float flowN(vec2 p, float scroll) { return vnoiseW(vec2(p.x, p.y + mod(scroll, 64.0))); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 rayDir(vec2 frag) {
  vec4 v = uProjInv * vec4(frag / uRes * 2.0 - 1.0, 1.0, 1.0);
  return normalize(mat3(uCamWorld) * (v.xyz / v.w));
}
// triplanar detail from a CC0 photo texture, mip level from the pixel's footprint at this distance
vec3 tri(sampler2D t, vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  float l = gLod + log2(1024.0 / s);
  return textureLod(t, p.zy / s, l).rgb * w.x + textureLod(t, p.xz / s, l).rgb * w.y + textureLod(t, p.xy / s, l).rgb * w.z;
}
// exact average of exp(−k·y) along a segment from height a to b (post-atmosphere.js's profile)
float heightAverage(float a, float b, float k) {
  float d = (b - a) * k; float ea = exp(-k * a);
  return abs(d) < 1e-3 ? ea * (1.0 - 0.5 * d) : (ea - exp(-k * b)) / d;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(uG0, px, 0);
  if (g.z <= 0.0) { o = vec4(0.0); return; }
  int L = int(g.y + 0.5);
  vec4 g1 = texelFetch(uG1, px, 0);
  vec3 N = normalize(g1.xyz);
  float Ncy = g1.w;                 // the heightfield normal's y (before the bake's basalt detail)
  vec3 rd = rayDir(gl_FragCoord.xy);
  float d = g.x;
  vec3 P = uCamPos + rd * d;
  P.y = g.w;
  gLod = log2(max(d * uPixAngle, 1e-3)) + 0.3;
  vec2 uv = localUV(L, P.xz);
  float slope = 1.0 - Ncy;          // the coarse slope (the detail normal only shades)
  vec4 look = uLook[L];
#ifdef MATPASS
  // ---------------------------------------------------------------- albedo (static per pixel: baked once)
  vec4 aux = vec4(0.0); float snowM = 0.0;
${auxDispatch}
  float flow = aux.r, depo = aux.g, open = aux.b;
  // a Faroe sea cliff seen with a land pixel about a cell wide (C2 at 3–4 km): its gullies are only a few
  // pixels apart and their openness (which shades the sky light, the albedo and the wet streaks) drew
  // regular vertical drape streaks down the face. There the gully contrast is compressed and broken by
  // horizontal strata so the face reads as layered basalt (the silhouette and crests keep full contrast)
  if (look.w < 0.5) {
    float farF = smoothstep(0.45, 0.95, d * uPixAngle / (uFb[L].x / uFb[L].z)) * smoothstep(0.3, 0.6, slope);
    float strata = vnoise(vec2(dot(P.xz, uFa[L].zw) / 260.0, P.y / 9.0 + 1.7));
    open = mix(open, 0.62 + 0.3 * (open - 0.62) + 0.22 * (strata - 0.5), farF);
    flow *= 1.0 - 0.6 * farF;
  }
  snowM *= uSnow;
  float ts = uTexScale[L];
  // (v9) less material readability far away: the photo detail's contrast fades with distance (≈ 55 % less
  // at 9 km), so the far ridges read as form and air rather than texture
  float farDet = 1.0 - 0.55 * smoothstep(2500.0, 9000.0, d);
  float m1 = fbm(P.xz / (ts * 1.7)), m2 = fbm(P.xz / (ts * 0.45) + 3.0);   // macro variation (17–60 px)
  vec3 alb;
  if (look.w < 0.5) {
    // Faroe: flood-basalt faces (hamar), red tuff seams between the flows, grassy ledges (rók), moss in the
    // wet gullies, bare soil and scree fans below the clefts. The heightfield's slope (g1.w) decides face
    // vs. ledge / top, with ragged, horizontally stretched edges; on the faces grass also holds on the
    // bake's thin detail treads (N tilted up from the heightfield normal), in broken runs — interrupted
    // green lines on dark risers instead of the round "paint daubs" a plain slope threshold drew
    float cSlope = 1.0 - Ncy;
    float tread = smoothstep(0.12, 0.4, N.y - Ncy);
    float along = dot(P.xz, uFa[L].zw) + 0.6 * dot(P.xz, vec2(uFa[L].w, -uFa[L].z));   // stable, horizontal
    vec3 tex = tri(uTexRock, P, N, ts * 2.2);
    float det = mix(1.0, clamp(luma(tex) * 2.8, 0.35, 1.7), look.z * farDet);
    vec3 basalt = vec3(0.046, 0.043, 0.040) * det * (0.8 + 0.4 * m2);
    basalt *= 0.75 + 0.5 * vnoise(vec2(along / 18.0, P.y / 4.5));                  // weathering, in strata
    float seam = fract(P.y / 17.0 + 0.03 * sin(P.x * 0.004 + P.z * 0.003));
    basalt = mix(basalt, vec3(0.105, 0.058, 0.040), smoothstep(0.06, 0.0, abs(seam - 0.05)) * 0.7);
    basalt *= mix(1.0, 0.55, smoothstep(0.25, 0.8, flow));                        // wet streaks
    vec3 moss = tri(uTexMoss, P, N, ts * 1.4);
    float mg = mix(1.0, clamp(luma(moss) * 2.5, 0.5, 1.5), look.z);
    vec3 grass = mix(vec3(0.150, 0.190, 0.040), vec3(0.200, 0.205, 0.060), 0.5 + 0.3 * (smoothstep(0.35, 0.75, m1) - 0.5)) * mg;
    grass *= mix(1.0, clamp(luma(tri(uTexSlab, P, N, ts * 0.9)) * 3.2, 0.45, 1.6), 0.7 * farDet);   // (v11h) scrub, from the aerial photo
    grass = mix(grass, vec3(0.080, 0.125, 0.030), smoothstep(0.2, 0.7, flow) * 0.7);   // lusher in the gullies
    grass = mix(grass, vec3(0.13, 0.12, 0.10), smoothstep(0.3, 0.8, depo) * 0.6);     // scree / bare soil
    grass *= 0.8 + 0.4 * vnoise(vec2(along / 9.0, P.y / 4.0));
    // ledge grass: on treads, in runs 10–40 m long with gaps; patchy moss on the risers of wet faces
    // sub-cell breakup of every grass edge (the heightfield's slope is constant over a cell, so plain
    // thresholds cut blocky rectangles): fbm finer than a cell, slope-aware — on steep faces stretched
    // along the face (ragged ends to the runs on the treads), on gentle ground isotropic (organic patches)
    float cellL = uFb[L].x / uFb[L].z;
    float steepG = smoothstep(0.25, 0.6, cSlope);
    vec2 subA = vec2(along / (2.6 * cellL), P.y / (0.8 * cellL));
    vec2 subB = P.xz / (1.1 * cellL);
    float sub = fbm2(mix(subB, subA, steepG) + 13.7) - 0.5;      // (two octaves: no sub-pixel speckle)
    float run = smoothstep(0.4, 0.62, fbm2(vec2(along / 60.0, P.y / 6.0 + 4.0)) + sub * 0.45);
    float ledgeGrass = tread * run * smoothstep(-0.25, 0.15, sub + 0.1)
                     + smoothstep(0.55, 0.9, flow) * 0.35 * smoothstep(0.5, 0.75, vnoise(vec2(along / 4.0, P.y / 6.0)));
    float topGrass = 1.0 - smoothstep(0.22, 0.46, cSlope + (fbm2(vec2(along / 40.0, P.y / 5.0)) - 0.5) * 0.4 + sub * 0.5);
    // the wave-washed foot of the sea cliff stays bare
    float grassW = clamp(max(topGrass * smoothstep(4.0, 16.0, P.y), ledgeGrass * smoothstep(8.0, 28.0, P.y)), 0.0, 1.0);
    alb = mix(basalt, grass, grassW);
    alb *= 0.7 + 0.3 * smoothstep(0.3, 0.85, open);
  } else {
    // volcanic (tropical): forest and scrub on everything but the sheerest faces — darker and lusher in the
    // gullies, crowns catching the light on the ribs, paler grass and fern on the high slopes — with dark
    // weathered basalt and red-brown soil scars only on the steepest pali walls and fresh slips
    vec3 tex = tri(uTexRock, P, N, ts * 2.6);
    float det = mix(1.0, clamp(luma(tex) * 2.4, 0.45, 1.6), look.z * farDet);
    vec3 rock = vec3(0.085, 0.078, 0.070) * det * (0.8 + 0.4 * m2);
    rock = mix(rock, vec3(0.120, 0.068, 0.046), smoothstep(0.25, 0.75, depo) * 0.65);
    rock *= mix(1.0, 0.6, smoothstep(0.3, 0.8, flow));                              // wet streaks
    // (v11h) the canopy: an aerial photograph of forest and scrub at its real scale (crowns, clearings, rock
    // outcrops), its contrast fading with distance; the procedural macro blotches (m1) held back to a quarter,
    // so the slopes read as forest in the folds and air, not as mottled noise
    vec3 aer = tri(uTexSlab, P, N, ts * 1.1);
    float aerL = clamp(luma(aer) * 3.4, 0.4, 1.7);
    vec3 forest = mix(vec3(0.046, 0.07, 0.03), vec3(0.06, 0.082, 0.034), 0.5 + 0.25 * (smoothstep(0.35, 0.75, m1) - 0.5));
    forest *= mix(1.0, aerL, 0.85 * farDet);
    forest = mix(forest, vec3(0.030, 0.056, 0.024), smoothstep(0.2, 0.6, flow) * 0.7);   // lush gullies
    forest *= (0.7 + 0.6 * smoothstep(0.35, 0.9, open)) * mix(1.0, clamp(luma(tex) * 2.0, 0.6, 1.4), look.z * 0.3);
    vec3 grassH = vec3(0.115, 0.122, 0.055) * (0.8 + 0.4 * m2);
    vec3 veg = mix(forest, grassH, smoothstep(280.0, 760.0, P.y + m1 * 160.0) * 0.55);
    float rockW = smoothstep(0.5, 0.78, slope + (m2 - 0.5) * 0.25 + 0.15 * depo);
    alb = mix(veg, rock, rockW);
  }
  o = vec4(sqrt(max(alb, 0.0)), open);
#else
  // ---------------------------------------------------------------- light (every frame)
  vec4 mt = texelFetch(uMat, px, 0);
  vec3 alb = mt.rgb * mt.rgb;
  float open = mt.a;
  float sh = 1.0;
${shDispatch}
  float pix = d * uPixAngle;          // metres per land pixel here
  // the waterfalls (land-defs.js FALLS; v7 fix round). Each leaves its lip as a narrow ribbon, bends round
  // an optional cascade ledge along an eased curve (no sideways step), widens and frays as it drops and
  // breaks into separate strands and spray in its lower part, and ends in a soft mist plume at its foot.
  // Coverage (how much of the pixel is water) and brightness are separate: the sheet is only partly
  // opaque, so the rock shows through and the fall is one modest step above its face, not a white bar;
  // the contrast lives in the streaks — clumps of white water elongated down the fall that slide down it
  // at ~0.35 fall heights per second, so the motion reads even at 3–4 km. Never finer than ~1 px across
  // (no shimmer). Drawn into the albedo on the layer's steep pixels, then lit, hazed and misted with the
  // land (dim and grey at night, reflected in the sea with it); the foot plume is added after the haze.
  float fallMask = 0.0, fallTone = 1.0, footMist = 0.0;
  for (int f = 0; f < ${NF}; f++) {
    vec4 fa = uFallA[f], fb = uFallB[f];
    if (float(L) != fa.w) continue;
    vec2 rel = P.xz - uCamPos.xz;
    float across = radians(degrees(atan(rel.x, -rel.y)) - fa.x) * length(rel);
    float hw = fa.y, top = fa.z, ledge = fb.x, bot = fb.z, fh = max(top - bot, 1.0);
    if (abs(across) > hw * 16.0 + 4.0 * pix || P.y > top + 4.0 || P.y < bot - 0.25 * fh) continue;
    float hasLedge = step(0.5, ledge);
    float fi = float(f) * 7.31;
    float v = 4.0 + 0.35 * fh;                                         // m/s apparent, down the fall
    // the ledge deflects the lower drop sideways along an eased S-curve over ~20 % of the height
    float bend = smoothstep(ledge + 0.04 * fh, ledge - 0.16 * fh, P.y);
    float axis = fb.y * hasLedge * bend + 0.06 * hw * sin(P.y * 6.0 / fh + 1.3)
               + 0.25 * hw * (vnoise(vec2(fi, P.y / (0.25 * fh))) - 0.5);   // a slow, uneven wander
    float a = across - axis;
    float drop = clamp((top - P.y) / fh, 0.0, 1.0);                   // 0 at the lip, 1 at the foot
    float casc = hasLedge * exp(-pow((P.y - ledge) / (2.0 + 0.045 * fh), 2.0));
    // taper: narrow at the lip, wider lower down (and spreading where it strikes the ledge)
    float w = hw * mix(0.5, 1.9, pow(drop, 0.8)) * (1.0 + 0.45 * casc);
    // edges broken by noise scrolling with the flow, each side on its own
    float ey = max(0.07 * fh, 3.0 * pix);
    float eN = flowN(vec2(fi + step(0.0, a) * 3.7, P.y / ey), uTime * v / ey);
    w *= 0.55 + 0.9 * eN * mix(0.6, 1.0, drop);
    float wd = max(w, 0.7 * pix);
    float cov = (1.0 - smoothstep(wd * 0.3, wd, abs(a))) * min(1.0, w / wd);
    // flow streaks: clumps elongated down the fall (two scales, slightly different speeds)
    float sx = max(0.55 * hw, 1.2 * pix), sy = max(0.11 * fh, 4.0 * pix);
    float s1 = flowN(vec2(a / sx + fi, P.y / sy), uTime * v / sy);
    float s2 = flowN(vec2(a / (0.55 * sx) + fi + 5.3, P.y / (0.45 * sy)), uTime * v * 1.12 / (0.45 * sy));
    float streak = smoothstep(0.3, 0.8, 0.62 * s1 + 0.38 * s2);
    // the lower part breaks into separate strands and gaps
    float strands = smoothstep(0.25, 0.65, 0.55 * s1 + 0.45 * flowN(vec2(a / (0.9 * sx) + fi + 9.1, P.y / (0.3 * fh)), uTime * v * 0.9 / (0.3 * fh)));
    cov *= mix(1.0, 0.15 + 0.85 * strands, smoothstep(0.08, 0.7, drop));   // (v11n Part Q: broken from higher up, more gaps)
    cov *= smoothstep(top + 1.0, top - 2.0 - 0.02 * fh, P.y) * smoothstep(0.2, 0.45, slope + casc);
    float alpha = cov * mix(0.2, 0.8, streak) * fb.w;
    if (alpha > fallMask) { fallMask = alpha; fallTone = mix(0.72, 1.05, streak); }
    // the foot's mist plume: soft, ~3× the fall's width, rising a little and drifting (big falls only)
    float fw = hw * 1.9;
    float up = max(P.y - bot, 0.0);
    float plume = exp(-pow(a / (3.0 * fw + 3.0 * pix), 2.0) - up / (0.22 * fh + 6.0 * pix));
    plume *= 0.65 + 0.35 * vnoise(vec2(a / (1.5 * fw) - uTime * 0.05, up / (0.08 * fh) - uTime * 0.12));
    footMist = max(footMist, plume * smoothstep(3.0, 8.0, hw) * fb.w);
  }
  alb = mix(alb, vec3(0.56, 0.58, 0.59) * fallTone, fallMask * (1.0 - 0.35 * uNight));
  // white water stands out of its alcove: it hangs in the open air in front of the wall, so the alcove's
  // low openness (which darkens the sky light on the rock behind it) does not apply to it (partly)
  open = mix(open, max(open, 0.7), fallMask);
  // the wet, dark foot of the land (~3 m, at least ~2 px: the foot is often a sloping apron, foreshortened
  // at this grazing angle) and a broken line of surf breaking white against it (at least ~1 px), pulsing with the swell; it washes over the skerries' tops too
  float wetH = max(3.0, 3.5 * pix);
  float wet = 1.0 - smoothstep(wetH * 0.6, wetH, P.y);       // applied to the lit colour below
  float along = dot(P.xz, uFa[L].zw);
  float swell = 0.5 + 0.5 * sin(along * 0.045 - uTime * 0.9 + 6.0 * vnoise(vec2(along * 0.01, uTime * 0.05)));
  float surfH = max(1.2 + 2.6 * swell * vnoise(vec2(along * 0.02, uTime * 0.2)), 1.6 * pix);
  float broken = smoothstep(0.25, 0.6, vnoise(vec2(along * 0.06, uTime * 0.25 + along * 0.003)));
  float surf = (1.0 - smoothstep(surfH * 0.5, surfH, P.y)) * smoothstep(0.03, 0.25, slope) * mix(0.3, 1.0, broken);
  alb = mix(alb, vec3(0.85, 0.87, 0.88), surf);
  // key light (wrapped a little: soft terrain at this range) and sky light. The sky light comes more from
  // above and from the bright sky on the light's side; openness shapes it so ribs and crests catch more
  // than couloirs — the painter's way of describing form in backlight
  float wrap = max(0.0, (dot(N, uKeyDir) + 0.1) / 1.1);
  vec3 direct = uKeyCol * wrap * sh * mix(0.7, 1.0, open);
  // dawn (owner 2026-11-19): a dark blue hour, no pink alpenglow. With the sun low BEHIND the camera the
  // lower slopes lie in the shadow of the land behind the cove; the upper faces get only the plain (cool,
  // dim) key, never a tinted boost — the land stays cool dark layered silhouettes until the sun is up
  float behind = smoothstep(0.0, 0.35, uKeyDir.z) * (1.0 - smoothstep(0.03, 0.14, uKeyDir.y));
  direct *= mix(1.0, smoothstep(60.0, 380.0, P.y + 150.0 * (open - 0.7)), behind);
  vec3 hemi = mix(uHemiGround, uHemiSky, N.y * 0.5 + 0.5);
  vec3 sunSide = normalize(vec3(uHazeDir.x, 0.55, uHazeDir.z));
  vec3 amb = (hemi * (0.75 + 0.25 * N.y) + uSkyAmb * (0.45 + 0.35 * N.y + 0.6 * max(dot(N, sunSide), 0.0)))
           * mix(0.3, 1.3, smoothstep(0.3, 0.95, open));
  // (v11n Part Q: with the thinner night air the surface must carry the form — the sky light shaped by openness
  // (ribs and crests lighter, gullies dark) is lifted at night, so a range shows its inner relief, not a flat cut-out)
  amb *= 1.0 + 1.6 * uNight * smoothstep(0.25, 0.9, open);
  vec3 col = alb * (direct + amb) / PI;
  // the falls' spray and thin sheets scatter light forward: backlit by a low sun (or the moon) in front of
  // the camera they glow; and white water picks up the bright sky round it more than the rock does
  float fwd = pow(max(dot(rd, uKeyDir), 0.0), 4.0);
  col += fallMask * (uKeyCol * (0.22 * fwd * mix(0.4, 1.0, sh)) + uSkyAmb * 0.1);
  // the wet, dark band above the surf (a little darker on the Faroe sea cliffs: at A's 1–1.7 km the haze
  // otherwise lifts it into the face above and the cliff loses its waterline)
  col *= mix(1.0, look.w < 0.5 ? 0.26 : 0.4, wet * (1.0 - surf));
  // aerial perspective: post's model (height-averaged density + a thin sea-level mist layer) × the layer's
  // haze step; at night a floor of moonlit air so far layers stay lighter than near ones, never black
  float len = max(0.0, d - uAtm.z);
  float y0 = max(uCamPos.y + rd.y * min(uAtm.z, d), 0.0), y1 = max(P.y, 0.0);
  float prof = heightAverage(y0, y1, uAtm.y) + 0.35 * heightAverage(y0, y1, 1.0 / 15.0);
  float haze = min(uAtm.w, 1.0 - exp(-uAtm.x * look.x * len * prof));
  // (v11n, BRIEF_V11 Part Q "those mountains like what is this??": at night the moonlit air is thinner than the
  // day model's — less of it over every layer, so the ranges read as darker silhouettes with their inner form)
  haze *= 1.0 - 0.45 * uNight;
  haze = max(haze, look.y * uNight * 0.78);
  // (v9, BRIEF_V9 §4 mountains) LOW AIR: the lowest couple of hundred metres over the sea hold denser, moister
  // air, so each layer's feet and valleys sink into the air colour while its crests stay clearer — the ridges
  // separate as layered planes, not cut-outs. Thicker with distance, in slow banks (uMist.z per phase:
  // land-mist.js mistPhase().air, strongest at dawn). And LIGHT FALLOFF: faces the key does not reach take
  // more of the air (the sky-lit haze fills the shadow sides; the sun-facing faces keep their glow) —
  // uMist.w, the far layers most
  float farA = smoothstep(500.0, 4500.0, d);
  float bankA = fbm2(P.xz / 1900.0 + vec2(3.1 - uTime * 0.003, 1.7));
  float lowAir = uMist.z * farA * exp(-max(P.y, 0.0) / (150.0 + 170.0 * bankA)) * (0.65 + 0.35 * bankA);
  float shadeA = 1.0 - smoothstep(0.08, 0.6, wrap * sh);
  haze = 1.0 - (1.0 - haze) * (1.0 - uMist.w * shadeA * smoothstep(1200.0, 8000.0, d)) * (1.0 - (1.0 - uR2) * clamp(lowAir, 0.0, 0.7));
  // (v9 r2) the FRONT plane of a far range (nothing nearer below it: st.b ≈ 0; C2, the whole left range, and
  // B's front) holds its value: a little less air over its body above the low air, so it is the darkest,
  // most legible plane of its group and the rear planes and the luminous feet step away from it
  vec4 st = texelFetch(uStruct, px, 0);
  haze *= 1.0 - uSea.w * (1.0 - st.b) * smoothstep(1800.0, 3200.0, d) * (1.0 - smoothstep(4800.0, 7500.0, d)) * (1.0 - 0.6 * smoothstep(0.1, 0.5, lowAir));
  haze = min(haze, 0.94);
  vec3 inscat = mix(uAtmColor, uAtmSun, pow(max(dot(rd, uHazeDir.xyz), 0.0), uHazeDir.w));
  // forward scattering toward a LOW sun in front (golden hour): a Henyey–Greenstein lobe (g = 0.8,
  // normalised to 1 at the sun: 0.49 at 10°, 0.28 at 15°, 0.05 at 30°) lights the air between the layers, so the
  // haze — the farther layers most — brightens and veils near the sun. Off by night and for a high or
  // a behind-the-camera sun (dawn: the lobe points away from the view)
  float cs = dot(rd, uHazeDir.xyz);
  float mie = pow(0.04 / (1.64 - 1.6 * cs), 1.5);
  float sunLow = (1.0 - uNight) * smoothstep(-0.03, 0.03, uHazeDir.y) * (1.0 - smoothstep(0.2, 0.45, uHazeDir.y));
  inscat += uAtmSun * (MIE_GAIN * mie * sunLow);
  haze = 1.0 - (1.0 - haze) * (1.0 - 0.12 * mie * sunLow);
  // crest rim: the top one or two pixels of a silhouette (sky or a farther layer above) catch the light
  // scattered through the grass and loose rock on the ridgeline when the sun is just beyond it (≲ 10°)
  vec4 up1 = texelFetch(uG0, px + ivec2(0, 1), 0), up2 = texelFetch(uG0, px + ivec2(0, 2), 0);
  float edge = max(up1.z <= 0.0 || up1.x > d * 1.25 ? 1.0 : 0.0, up2.z <= 0.0 || up2.x > d * 1.25 ? 0.45 : 0.0);
  float rim = edge * mie * mie * sunLow;
  // low valley mist: patchy banks lying in the hollows and along the feet, thicker with distance, the
  // crests left crisp (it separates each silhouette from the foot of the layer behind it)
  float bank = smoothstep(0.42, 0.72, fbm2(P.xz / 1400.0 + vec2(uTime * 0.004, 0.0)));
  float mist = uMist.x * smoothstep(1500.0, 6000.0, d) * exp(-max(P.y, 0.0) / (uMist.y * (0.6 + 0.8 * bank))) * (0.15 + 0.85 * bank);
  // (it pools in the hollows on gentle ground; on a steep face the gullies run straight down, and following
  // them drew pale vertical stripes down C2's wall at dawn: there it lies evenly)
  mist *= mix(0.4 + 0.6 * smoothstep(0.85, 0.4, open), 0.7, smoothstep(0.3, 0.6, slope));
  // sea mist on the feet of the headlands (v7; strongest at dawn, land-mist.js mistPhase): a low sheet
  // lying on the water and wrapping the cliff feet, broken into banks along the coast that drift slowly,
  // thicker with distance (A's near foot keeps its surf line); it meets the horizon band of land-mist.js
  float sb = fbm2(vec2(along / 700.0 + uTime * 0.003, d / 2200.0 + 0.3 * uSea.z));
  float seaM = uSea.x * exp(-max(P.y, 0.0) / (uSea.y * (0.55 + 0.9 * sb))) * smoothstep(0.2, 0.65, sb + 0.1) * smoothstep(900.0, 3200.0, d);
  // atmospheric perspective on the far silhouettes: the top pixel or two of a distant crest takes a little
  // more of the air in front of it (softer, lower-contrast skylines on the far layers; crisp near ones)
  // (v9 r2: over a slightly wider band, from the structure pass's own-crest distance)
  haze = mix(haze, min(1.0, haze + 0.22), mix(edge, max(edge * 0.7, st.g), uR2) * smoothstep(2500.0, 9500.0, d));
  // (v9) the SURFACE loses its saturation with distance, then the air is laid over it in its own colour (rose-
  // amber toward the sun, cool mauve away, deep blue in the blue hour): desaturating after the mix greyed the
  // air too and drew a uniform grey veil. A trace of loss after the mix still tempers the sun's lobe
  col = mix(vec3(luma(col)), col, 1.0 - 0.6 * haze);
  col = mix(col, inscat, haze);
  col = mix(vec3(luma(col)), col, 1.0 - 0.15 * haze);
  // (v9 r2) the LUMINOUS LOW AIR, in its own colour: lighter than the haze above it and, toward a low sun in
  // front (golden hour), warmer — sunlit moist air over the sea. It fills (1) the lowest couple of hundred
  // metres over the sea (the layers' feet: lowAir above) and (2) the gap just above every nearer silhouette
  // on the plane behind it (the structure pass's halo), so a range breaks into stacked planes separated by
  // light air instead of one even cut-out; the farther the plane, the more of it
  vec3 lowCol = mix(inscat, uMistCol, 0.4);
  lowCol = mix(lowCol, uAtmSun * 1.08, uSep.y * sunLow);
  lowCol *= 1.0 + uSep.z;
  float sepA = st.r * uSep.x * smoothstep(900.0, 3200.0, d) * (0.8 + 0.2 * bankA);
  // depth within a range (st.b: how far behind the land below it): the rear summits of a range take more of
  // the air than its front spurs, so one heightfield reads as front and rear planes (C2, the left range)
  col = mix(col, mix(inscat, lowCol, 0.35), clamp(st.b * uSep.x * 0.28 * smoothstep(1500.0, 3200.0, d) * (1.0 - haze), 0.0, 0.4));
  col = mix(col, lowCol, clamp(lowAir, 0.0, 0.7) * uR2);
  // VALUE COMPRESSION with distance: the far planes (7–11 km) move toward the colour of the air low over the
  // horizon behind them (lighter than the haze in front of the near ones), so each receding plane is a clear
  // step lighter and lower in contrast than the one in front (uSep.w per phase; B2 at 7 km above B at 4 km,
  // C at 8–11 km above C2). High far summits get the least of the height-thinned haze, which had left B2 no
  // lighter than B
  col = mix(col, mix(inscat, lowCol, 0.65), uSep.w * smoothstep(3000.0, 9000.0, d));
  col = mix(col, lowCol, clamp(sepA, 0.0, 0.75));
  // the golden hour's sunward crest glow: a soft band (not the 1–2 px rim below) along each skyline, the
  // light scattered through the air just over the ridge from a low sun in front — wider than the rim, weaker
  col = mix(col, uAtmSun * 1.1, clamp(st.g * pow(max(cs, 0.0), 8.0) * sunLow * uSep.y * 0.35, 0.0, 0.3));
  // LIGHT FALLOFF on a backlit range (golden hour): with the sun low beyond the land its faces are all in
  // shade and the air over them is even, so one layer read as a single flat plane. The side of each form
  // turned toward the sun as SEEN (the normal against the sun's direction across the view ray) takes the
  // warm, diffused light of the bright sky round the sun; the side turned away keeps the cool air. Spurs and
  // ribs inside one heightfield separate by warm/cool instead of by outline (strongest in the air of the
  // far layers, none on the near headland's foot)
  vec3 sAcross = uHazeDir.xyz - rd * cs;
  float sunward = max(dot(N, sAcross / max(length(sAcross), 1e-3)), 0.0);
  float glowS = sunward * sqrt(sunward) * sunLow * uSep.y * (0.45 + 0.55 * pow(max(cs, 0.0), 4.0)) * smoothstep(700.0, 3000.0, d);
  col = mix(col, mix(lowCol, uAtmSun * 1.1, 0.5), clamp(glowS * 0.5, 0.0, 0.32));
  col = mix(col, uMistCol, clamp(mist, 0.0, 0.85));
  col = mix(col, uMistCol, clamp(seaM, 0.0, 0.8));
  // the falls' foot plumes: the colour of the air in front of them (a touch lighter), scaled with the
  // phase's mist (thickest at dawn)
  col = mix(col, mix(uMistCol, inscat * 1.2, 0.7), clamp(footMist * (0.3 + 0.35 * uMist.x / 0.8), 0.0, 0.6));
  col = mix(col, uAtmSun * 1.15, clamp(rim * RIM_GAIN, 0.0, 0.6));
  if (${debug} == 1) col = (N * 0.5 + 0.5) * 0.3;
  if (${debug} == 2) col = alb * 0.6;
  if (${debug} == 3) col = vec3(sh) * 0.3;
  if (${debug} == 4) col = vec3(haze, mist, seaM) * 0.3;
  if (${debug} == 6) col = vec3(wet, surf, clamp(P.y / 40.0, 0.0, 1.0)) * 0.3;
  if (${debug} == 7) col = st.rgb * 0.3;
  if (${debug} == 5) col = 0.3 * (L == 0 ? vec3(1, 0, 0) : L == 1 ? vec3(0, 1, 0) : L == 2 ? vec3(0, 0, 1) : L == 3 ? vec3(1, 1, 0) : vec3(1, 0, 1));
  o = vec4(col * g.z, g.z);
#endif
}`;
  const lightMat = rawMat('land-light', lightU, LIGHT_FRAG, { blending: THREE.NoBlending });
  const matMat = rawMat('land-material', lightU, LIGHT_FRAG, { blending: THREE.NoBlending, defines: { MATPASS: 1 } });
  // ---------------------------------------------------------------- depth structure (v9 r2, static per projection)
  // The ranges read as flat cut-outs because each one is lit and hazed as a single plane: C2 (the whole left
  // range) is ONE heightfield layer whose front spurs and rear summits differ by only ~20 % in distance, so the
  // physical haze is nearly even over it. A painter separates such planes with air: where a nearer ridge
  // stands in front of a farther surface, the farther surface just above that silhouette is the feet and
  // valley floors of the plane behind — filled with luminous low air — while each crest stays clearer.
  // From the G-buffer (distance per pixel), once per bake: for every land pixel, the angular distance to the
  // nearest NEARER silhouette below or beside it (11 directions from straight down to horizontal, 1 px steps,
  // out to ≈ 1.6°), weighted by how much nearer that ridge is (r) → a soft halo that hugs each nearer
  // silhouette on the plane behind it; and the angular distance to the pixel's own crest above (g: crest
  // softening and the golden-hour sunward glow). One texelFetch per pixel in the light pass.
  const structU = { uG0: lightU.uG0, uPixAngle: lightU.uPixAngle };
  const structMat = rawMat('land-struct', structU, /* glsl */ `
precision highp float;
precision highp int;
uniform highp sampler2D uG0;
uniform float uPixAngle;
out vec4 o;
const float K_SEP = 0.012;      // rad: the halo's e-fold above a nearer silhouette (≈ 0.7°)
const float K_CREST = 0.0042;   // rad: the crest band's e-fold below the pixel's own skyline (≈ 0.24°)
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 g = texelFetch(uG0, px, 0);
  if (g.z <= 0.0) { o = vec4(0.0); return; }
  ivec2 sz = textureSize(uG0, 0);
  float d = g.x;
  int nMax = int(min(64.0, ceil(2.9 * K_SEP / uPixAngle)));
  float sep = 0.0;
  for (int k = 0; k < 11; k++) {
    float a = radians(-180.0 + float(k) * 18.0);
    vec2 dir = vec2(cos(a), sin(a));
    float w = mix(0.6, 1.0, -dir.y);
    for (int s = 1; s <= 64; s++) {
      if (s > nMax) break;
      ivec2 q = px + ivec2(floor(dir * float(s) + 0.5));
      if (q.x < 0 || q.y < 0 || q.x >= sz.x || q.y >= sz.y) break;
      vec4 gq = texelFetch(uG0, q, 0);
      if (gq.z <= 0.0) break;                       // the sea below / the sky beside: no nearer plane
      if (gq.x < d * 0.92) {
        float ang = float(s) * uPixAngle;
        sep = max(sep, w * exp(-ang / K_SEP) * smoothstep(0.92, 0.7, gq.x / d));
        break;
      }
    }
  }
  // the pixel's own skyline above it (the sky, or a clearly farther plane)
  int up = 64;
  for (int s = 1; s <= 64; s++) {
    ivec2 q = px + ivec2(0, s);
    if (q.y >= sz.y) { up = s; break; }
    vec4 gq = texelFetch(uG0, q, 0);
    if (gq.z <= 0.0 || gq.x > d * 1.12) { up = s; break; }
  }
  float crest = exp(-(float(up) - 0.5) * uPixAngle / K_CREST);
  // how far BEHIND the front of its own range this pixel lies: the nearest land straight below it (down to
  // the sea, ≤ ≈ 11°, over five columns ±1 % of the frame so a spur's side does not cut a vertical step), as a
  // fraction of the distance. A single layer's front spurs (≈ 0) and rear summits (C2: 0.15–0.3) then take
  // different amounts of air even where no silhouette separates them (C2 is one continuous heightfield)
  float dFront = d;
  int nCol = int(min(192.0, ceil(0.2 / uPixAngle)));
  int dx = max(1, int(0.004 * float(sz.x) + 0.5));
  for (int c = -2; c <= 2; c++) {
    for (int s = 1; s <= 192; s++) {
      if (s > nCol) break;
      ivec2 q = px + ivec2(c * dx, -s);
      if (q.y < 0 || q.x < 0 || q.x >= sz.x) break;
      vec4 gq = texelFetch(uG0, q, 0);
      if (gq.z <= 0.0) break;
      dFront = min(dFront, gq.x);
    }
  }
  // (from 8 %: a single heightfield's own relief — C2, A's oblique coast — stays out of it, so its columns
  // never streak; it is the step from a range to the one behind)
  float behind = smoothstep(0.08, 0.45, d / dFront - 1.0);
  o = vec4(sep, crest, behind, 1.0);
}`, { blending: THREE.NoBlending });

  // ---------------------------------------------------------------- composite (main pass) + reflection
  const compU = {
    uCol: { value: null }, uG0: { value: null }, uJitter: { value: new THREE.Vector2() }, uTarget: { value: new THREE.Vector2(1, 1) },
    uZ: { value: 0.999 },
  };
  // The quad is drawn at one constant depth, COMPOSITE_DEPTH m: every land pixel is farther (A's nearest
  // coast is 0.77 km) and everything that may stand in front of it is nearer (the cove ≤ ~200 m, the birds
  // along A's face 300–500 m), so the depth test gives the same picture as the true distance while the
  // pass keeps early-z (the arch, the palms and the right leg reject their land pixels before shading).
  const compMat = new THREE.RawShaderMaterial({
    name: 'land-composite', glslVersion: THREE.GLSL3, uniforms: compU,
    vertexShader: /* glsl */ `
in vec3 position;
uniform float uZ;
void main() { gl_Position = vec4(position.xy, uZ, 1.0); }`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uCol;
uniform vec2 uJitter, uTarget;
out vec4 o;
void main() {
  // the light target is unjittered: read it where this TAA-jittered frame's pixel centre falls
  vec4 c = texture(uCol, (gl_FragCoord.xy - uJitter) / uTarget);
  if (c.a < 0.003) discard;
  o = c;
}`,
    transparent: true, depthTest: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const rectGeo = new THREE.BufferGeometry();
  // two quads: the left group (C2, C) and the right group (A, B, B2) — the open centre costs nothing
  rectGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3));
  rectGeo.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
  const composite = new THREE.Mesh(rectGeo, compMat);
  composite.name = 'land-composite';
  composite.frustumCulled = false;
  composite.renderOrder = RENDER_ORDER;
  composite.layers.set(LAYERS.NO_REFLECT);   // the main camera only (it enables NO_REFLECT)
  composite.visible = false;
  const _jit = new THREE.Vector2(), _tsize = new THREE.Vector2();
  const baseProj = { e8: 0, e9: 0 };
  composite.onBeforeRender = (r) => {
    const rt = r.getRenderTarget();
    if (rt) _tsize.set(rt.width, rt.height); else r.getDrawingBufferSize(_tsize);
    const e = camera.projectionMatrix.elements;
    // post's applyJitter: e[8] −= 2·jx / width (content at x appears at x + jx); recovered here
    _jit.set((baseProj.e8 - e[8]) * _tsize.x * 0.5, (baseProj.e9 - e[9]) * _tsize.y * 0.5);
    if (Math.abs(_jit.x) > 2 || Math.abs(_jit.y) > 2) _jit.set(0, 0);   // not a jitter (a stale bake)
    compU.uJitter.value.copy(_jit);
    compU.uTarget.value.copy(_tsize);
    compMat.uniformsNeedUpdate = true;
  };

  // The water's mirrored camera (water-passes.js: at y = 2·WATER_LEVEL − eye, oblique near plane on the sea)
  // cannot see the screen-space composite, so this quad draws the land into the reflection itself.
  const reflU = {
    uCol: { value: null }, uG0: { value: null }, uOn: { value: 0 }, uTarget: { value: new THREE.Vector2(1, 1) },
    uMainVP: { value: new THREE.Matrix4() }, uMainPos: { value: new THREE.Vector3() }, uFarD: { value: 5800 },
  };
  const reflMat = new THREE.RawShaderMaterial({
    name: 'land-reflection', glslVersion: THREE.GLSL3, uniforms: reflU,
    vertexShader: /* glsl */ `
in vec3 position;
uniform float uOn;
void main() { gl_Position = uOn > 0.5 ? vec4(position.xy, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uCol, uG0;
uniform vec2 uTarget;
uniform mat4 uMainVP, projectionMatrix, viewMatrix;
uniform vec3 uMainPos, cameraPosition;
uniform float uFarD;
out vec4 o;
vec2 mainUV(vec3 dir) { vec4 c = uMainVP * vec4(uMainPos + dir * 1000.0, 1.0); return c.xy / c.w * 0.5 + 0.5; }
void main() {
  // this pixel's ray from the mirrored camera (any perspective projection whose x / y rows are untouched by
  // the band crop / oblique near plane: x_ndc = (P00·x + P20·z) / −z, y likewise)
  vec2 ndc = gl_FragCoord.xy / uTarget * 2.0 - 1.0;
  vec3 dv = vec3((ndc.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (ndc.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vec3 d = normalize(transpose(mat3(viewMatrix)) * dv);
  if (d.y <= 0.0) discard;
  // the land point it meets, seen from the main camera: the mirrored eye is 2·h lower, so for a hit at
  // distance t the main camera looks along (d·t + (0, −2h, 0)); two fixed-point steps on the G-buffer's t
  vec3 off = cameraPosition - uMainPos;
  float t = 4000.0;
  vec2 uv = mainUV(normalize(d * t + off));
  for (int k = 0; k < 2; k++) {
    float tg = textureLod(uG0, uv, 0.0).x;
    if (tg <= 0.0) break;
    t = tg;
    uv = mainUV(normalize(d * t + off));
  }
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) || textureLod(uG0, uv, 0.0).z <= 0.0) discard;
  vec4 c = texture(uCol, uv);
  if (c.a < 0.003) discard;
  vec4 clip = projectionMatrix * viewMatrix * vec4(cameraPosition + d * min(t, uFarD), 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.99998);
  o = c;
}`,
    transparent: true, depthTest: true, depthWrite: true, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), reflMat);
  reflection.name = 'land-reflection';
  reflection.frustumCulled = false;
  reflection.renderOrder = RENDER_ORDER;
  reflection.layers.set(LAYERS.DEFAULT);
  reflection.visible = false;
  reflection.onBeforeRender = (r, s, cam) => {
    // only the mirrored water camera (below the sea); every other pass gets an empty draw range, so three
    // returns before issuing the draw (no clipped-quad draw with a gl_FragDepth shader in the main pass).
    // Cost note (v6c, interleaved A/B, Intel Arc iGPU, 1080p): with this quad on, the MAIN scene pass's
    // timer grows by ≈ 0.4–0.6 ms — not the quad itself but the water: under any reflected distant
    // coverage its shader runs the 3-tap "anchored" lookup (water-shader.js B) that draws the streaks
    // from the land's waterline (the stacks / H1 triggered it the same way before v6). Kept: it is what
    // grounds A in the bay at golden hour.
    const on = cam.isPerspectiveCamera && cam !== camera && cam.position.y < WATER_LEVEL ? 1 : 0;
    reflection.geometry.setDrawRange(0, on ? Infinity : -1);
    reflU.uOn.value = on;
    if (on) { const rt = r.getRenderTarget(); if (rt) reflU.uTarget.value.set(rt.width, rt.height); else r.getDrawingBufferSize(reflU.uTarget.value); }
    reflMat.uniformsNeedUpdate = true;
  };
  // the low sea-mist band on the horizon (land-mist.js), drawn just after the land
  const seaMist = createSeaMist(THREE, { LAYERS });
  seaMist.mesh.visible = false;
  object.add(composite, reflection, seaMist.mesh);

  // ---------------------------------------------------------------- loading the heightfields
  const decode = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
    const t = new THREE.Texture(bmp);
    t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
    return t;
  };
  async function loadBaked() {
    const res = await fetch(MANIFEST);
    if (!res.ok) throw new Error(`${MANIFEST}: ${res.status}`);
    const man = await res.json();
    if (man.format !== LAND_FORMAT || man.layers.length !== NL || man.layers.some((m, i) => m.name !== LAYER_DEFS[i].name)) {
      throw new Error(`stale bake (format ${man.format}, want ${LAND_FORMAT}): run tools/land_bake.py`);
    }
    const base = MANIFEST.slice(0, MANIFEST.lastIndexOf('/') + 1);
    const out = await Promise.all(man.layers.map(async (m) => ({ meta: m, h: await decode(base + m.h), a: await decode(base + m.aux) })));
    if (Array.isArray(man.peaks) && man.peaks.length) env.land.peaks = man.peaks.map((p) => p.slice(0, 3));
    return out;
  }
  function generateInWorkers() {
    return Promise.all(LAYER_DEFS.map((_, index) => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./land-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        w.terminate();
        if (e.data.error) { reject(new Error(e.data.error)); return; }
        const { meta, h8, a8 } = e.data;
        const tex = (bytes) => { const t = new THREE.DataTexture(bytes, meta.nu, meta.nv, THREE.RGBAFormat, THREE.UnsignedByteType); t.needsUpdate = true; return t; };
        resolve({ meta, h: tex(h8), a: tex(a8) });
      };
      w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'land worker failed')); };
      w.postMessage({ index });
    })));
  }

  // ---------------------------------------------------------------- state
  let gbuf = null, matRT = null, colRT = null, structRT = null, LW = 0, LH = 0;
  let loaded = false, disposed = false;
  const rect = { x0: -1, x1: 1, y0: -1, y1: 1 };
  // the off-screen passes cover the union rect, so every texel the composite / reflection can read is
  // written by them (the gap between the two composite quads holds explicit zeros)
  const unionGeo = new THREE.BufferGeometry();
  unionGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  unionGeo.setIndex([0, 2, 1, 2, 3, 1]);
  const rectScene = new THREE.Scene(), rectQuad = new THREE.Mesh(unionGeo, bakeMat);
  rectQuad.frustumCulled = false; rectScene.add(rectQuad);
  const fsScene = new THREE.Scene(), fsShadow = fsQuad(shadowMat); fsScene.add(fsShadow);
  const stats = { source: '', loadMs: 0, bakeMs: 0, bakes: 0, size: [0, 0], shadowSets: 0 };
  const clearColor = new THREE.Color(), _v4 = new THREE.Vector4(), _vp = new THREE.Matrix4();

  function setLayers(layers) {
    layers.forEach(({ meta, h, a }, i) => {
      const f = meta.frame;
      Fa[i].set(f.ox, f.oz, f.ux, f.uz);
      Fb[i].set(f.wu, f.wv, meta.nu, meta.nv);
      Hq[i].set(meta.hmin, (meta.hmax - meta.hmin) / 65535);
      Hmax[i] = meta.hmax + 2;
      views[i] = meta.view && meta.view.el ? meta.view : null;
      h.minFilter = h.magFilter = THREE.NearestFilter; h.wrapS = h.wrapT = THREE.ClampToEdgeWrapping; h.needsUpdate = true;
      a.minFilter = a.magFilter = THREE.LinearFilter; a.wrapS = a.wrapT = THREE.ClampToEdgeWrapping; a.needsUpdate = true;
      hTex[i] = h; auxTex[i] = a;
      for (const u of [bakeU, shU, lightU]) u[`uH${i}`].value = h;
      lightU[`uAux${i}`].value = a;
      for (let s = 0; s < 2; s++) {
        const rt = new THREE.WebGLRenderTarget(Math.ceil(meta.nu * SHADOW_SCALE), Math.ceil(meta.nv * SHADOW_SCALE), { type: THREE.UnsignedByteType, depthBuffer: false });
        rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
        rt.texture.generateMipmaps = false;
        shRT[s][i] = rt;
      }
      lightU[`uShA${i}`].value = shRT[0][i].texture;
      lightU[`uShB${i}`].value = shRT[1][i].texture;
    });
  }

  // The land's screen rects (NDC), one per side of the open centre: from each layer's angular extent
  // (meta.view, measured at bake time: together ≈ 20 % of a 16:9 frame), else its footprint box (loose).
  const views = new Array(NL).fill(null);
  function computeRect() {
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const cp = camera.position, D = Math.PI / 180;
    const boxes = [[1, -1, 1, -1], [1, -1, 1, -1]];   // [x0, x1, y0, y1] per side
    let x0, x1, y0, y1, side = 0;
    const flush = () => { const b = boxes[side]; b[0] = Math.min(b[0], x0); b[1] = Math.max(b[1], x1); b[2] = Math.min(b[2], y0); b[3] = Math.max(b[3], y1); };
    for (let i = 0; i < NL; i++) {
      x0 = 1; x1 = -1; y0 = 1; y1 = -1;
      const v = views[i];
      side = v ? ((v.az[0] + v.az[1]) / 2 < 4 ? 0 : 1) : (LAYER_DEFS[i].az[0] + LAYER_DEFS[i].az[1] < 8 ? 0 : 1);
      if (v) {
        for (let k = 0; k <= 8; k++) for (const el of [v.el[0] - 0.25, v.el[1] + 0.3]) {
          const az = (v.az[0] - 0.3 + ((v.az[1] - v.az[0] + 0.6) * k) / 8) * D, e = el * D;
          _v4.set(cp.x + Math.sin(az) * Math.cos(e) * 1000, cp.y + Math.sin(e) * 1000, cp.z - Math.cos(az) * Math.cos(e) * 1000, 1).applyMatrix4(_vp);
          if (_v4.w <= 0) { x0 = -1; x1 = 1; continue; }
          x0 = Math.min(x0, _v4.x / _v4.w); x1 = Math.max(x1, _v4.x / _v4.w); y0 = Math.min(y0, _v4.y / _v4.w); y1 = Math.max(y1, _v4.y / _v4.w);
        }
        flush();
        continue;
      }
      const fa = Fa[i], fb = Fb[i], vx = fa.w, vz = -fa.z;   // V (away) = (U.z, −U.x) in xz
      for (const su of [-0.5, 0.5]) for (const sv of [-0.5, 0.5]) for (const y of [-2, Hmax[i] + 4]) {
        const x = fa.x + fa.z * su * fb.x + vx * sv * fb.y, z = fa.y + fa.w * su * fb.x + vz * sv * fb.y;
        _v4.set(x, y, z, 1).applyMatrix4(_vp);
        if (_v4.w <= 0) { x0 = -1; x1 = 1; continue; }
        x0 = Math.min(x0, _v4.x / _v4.w); x1 = Math.max(x1, _v4.x / _v4.w); y0 = Math.min(y0, _v4.y / _v4.w); y1 = Math.max(y1, _v4.y / _v4.w);
      }
      flush();
    }
    const p = rectGeo.attributes.position;
    boxes.forEach((b, k) => {
      const q = b[1] < b[0] ? [0, 0, 0, 0] : [Math.max(-1, b[0] - 0.005), Math.min(1, b[1] + 0.005), Math.max(-1, b[2] - 0.01), Math.min(1, b[3] + 0.01)];
      p.setXYZ(k * 4, q[0], q[3], 0); p.setXYZ(k * 4 + 1, q[1], q[3], 0); p.setXYZ(k * 4 + 2, q[0], q[2], 0); p.setXYZ(k * 4 + 3, q[1], q[2], 0);
    });
    p.needsUpdate = true;
    // the union (scissor for the off-screen passes; env.land.rect)
    const u = boxes.filter((b) => b[1] >= b[0]);
    Object.assign(rect, {
      x0: Math.max(-1, Math.min(...u.map((b) => b[0])) - 0.005), x1: Math.min(1, Math.max(...u.map((b) => b[1])) + 0.005),
      y0: Math.max(-1, Math.min(...u.map((b) => b[2])) - 0.01), y1: Math.min(1, Math.max(...u.map((b) => b[3])) + 0.01),
    });
    const q = unionGeo.attributes.position;
    q.setXYZ(0, rect.x0, rect.y1, 0); q.setXYZ(1, rect.x1, rect.y1, 0); q.setXYZ(2, rect.x0, rect.y0, 0); q.setXYZ(3, rect.x1, rect.y0, 0);
    q.needsUpdate = true;
  }

  // the land resolution: output size × the tier's default render scale (or a fixed ?scale), ≤ 1100 px tall
  function landSize() {
    const out = env.outputSize && env.outputSize.x > 1 ? env.outputSize : renderer.getDrawingBufferSize(new THREE.Vector2());
    const fixed = Number(params.get('scale'));
    let s = fixed >= 0.3 && fixed <= 1 ? fixed : (env.quality && env.quality.renderScale) || 0.75;
    s = Math.min(s, MAX_LAND_HEIGHT / Math.max(1, out.y));
    return [Math.max(64, Math.round(out.x * s)), Math.max(36, Math.round(out.y * s))];
  }

  const target = (old, w, h, opts) => {
    if (old && old.width === w && old.height === h) return old;
    if (old) old.dispose();
    const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, ...opts });
    rt.texture.minFilter = rt.texture.magFilter = opts.filter || THREE.NearestFilter;
    rt.texture.generateMipmaps = false;
    return rt;
  };
  function withTarget(rt, fn) {
    const prev = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    try { renderer.setRenderTarget(rt); fn(); } finally {
      renderer.setRenderTarget(prev); renderer.setClearColor(clearColor, alpha); renderer.setScissorTest(false);
    }
  }
  const clearTarget = () => { renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false); };
  // A scissor in the bound render target's own pixels. three.js multiplies setScissor() by the renderer's
  // pixel ratio even when a render target is bound (r160: scissor × pixelRatio, floored); main sets that
  // ratio above 1 on High with a scaled display (devicePixelRatio 1.25–1.5), which moved every bake and
  // light stripe off the land and left the far mountains blank. Divide it back out (+¼ px so the floor
  // lands on the intended integer).
  const scissorPx = (x, y, w, h) => {
    const pr = renderer.getPixelRatio() || 1;
    renderer.setScissor((x + 0.25) / pr, (y + 0.25) / pr, (w + 0.25) / pr, (h + 0.25) / pr);
  };

  // ---- bake: G-buffer + material, then the first light pass (so the composite has something to show)
  function bake() {
    if (!loaded) return;
    const t0 = performance.now();
    [LW, LH] = landSize();
    camera.updateMatrixWorld(true);
    // the unjittered projection (bake() never runs inside post's render)
    baseProj.e8 = camera.projectionMatrix.elements[8]; baseProj.e9 = camera.projectionMatrix.elements[9];
    if (!gbuf || gbuf.width !== LW || gbuf.height !== LH) {
      if (gbuf) gbuf.dispose();
      gbuf = new THREE.WebGLMultipleRenderTargets(LW, LH, 2, { type: THREE.FloatType, depthBuffer: false });
      for (const t of gbuf.texture) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    }
    matRT = target(matRT, LW, LH, { type: THREE.HalfFloatType });
    structRT = target(structRT, LW, LH, { type: THREE.UnsignedByteType });
    colRT = target(colRT, LW, LH, { type: THREE.HalfFloatType, filter: THREE.LinearFilter });
    for (const u of [bakeU, lightU]) {
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uCamWorld.value.copy(camera.matrixWorld);
      u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      u.uRes.value.set(LW, LH);
    }
    { // NDC depth of a point COMPOSITE_DEPTH m in front of the camera (perspective: z_ndc = (P22·z + P32) / −z)
      const e = camera.projectionMatrix.elements, z = -COMPOSITE_DEPTH;
      compU.uZ.value = Math.min(0.9999, (e[10] * z + e[14]) / -z);
    }
    reflU.uFarD.value = camera.far * NO_DEPTH_FAR;
    reflU.uMainVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    reflU.uMainPos.value.setFromMatrixPosition(camera.matrixWorld);
    lightU.uPixAngle.value = bakeU.uPixAngle.value = 2 / (LH * camera.projectionMatrix.elements[5]);
    computeRect();
    const sx = Math.floor((rect.x0 * 0.5 + 0.5) * LW), sx1 = Math.ceil((rect.x1 * 0.5 + 0.5) * LW);
    const sy = Math.floor((rect.y0 * 0.5 + 0.5) * LH), sy1 = Math.ceil((rect.y1 * 0.5 + 0.5) * LH);
    rectQuad.material = bakeMat;
    withTarget(gbuf, () => {
      clearTarget();
      renderer.setScissorTest(true);
      for (let s = 0; s < BAKE_STRIPES; s++) {
        const y0 = sy + Math.floor(((sy1 - sy) * s) / BAKE_STRIPES), y1 = sy + Math.floor(((sy1 - sy) * (s + 1)) / BAKE_STRIPES);
        scissorPx(sx, y0, sx1 - sx, y1 - y0);
        renderer.render(rectScene, fsCam);
      }
    });
    lightU.uG0.value = reflU.uG0.value = gbuf.texture[0];
    lightU.uG1.value = gbuf.texture[1];
    rectQuad.material = matMat;
    withTarget(matRT, () => { clearTarget(); renderer.render(rectScene, fsCam); });
    lightU.uMat.value = matRT.texture;
    rectQuad.material = structMat;
    withTarget(structRT, () => { clearTarget(); renderer.render(rectScene, fsCam); });
    lightU.uStruct.value = structRT.texture;
    withTarget(colRT, () => clearTarget());
    compU.uCol.value = reflU.uCol.value = colRT.texture;
    stats.bakeMs = Math.round(performance.now() - t0); stats.bakes++; stats.size = [LW, LH];
    Object.assign(env.land, { rect: { ...rect }, gbuf: gbuf.texture, colorTex: colRT.texture, size: [LW, LH] });
  }

  // ---- shadows: a set is rendered a few stripes per frame into the spare targets, then cross-faded in
  const shadow = { dir: new THREE.Vector3(0, -1, 0), job: null, fade: 1, cur: 0 };
  function shadowStep(keyDir, soft, all = false) {
    if (!shadow.job) {
      const moved = shadow.dir.y < -0.5 || shadow.dir.angleTo(keyDir) > (SHADOW_MOVE * Math.PI) / 180;
      if (!moved || (!all && shadow.fade < 1)) return;   // never overwrite the set still fading out
      shadow.job = { dir: keyDir.clone(), soft, k: 0 };
    }
    const job = shadow.job, next = 1 - shadow.cur;
    shU.uL.value.copy(job.dir); shU.uSoft.value = job.soft;
    let n = all ? NL * SHADOW_STRIPES : SHADOW_PER_FRAME;
    while (n-- > 0 && job.k < NL * SHADOW_STRIPES) {
      const i = Math.floor(job.k / SHADOW_STRIPES), s = job.k % SHADOW_STRIPES, rt = shRT[next][i];
      shU.uLayer.value = i; shU.uShSize.value.set(rt.width, rt.height);
      withTarget(rt, () => {
        const y0 = Math.floor((rt.height * s) / SHADOW_STRIPES), y1 = Math.floor((rt.height * (s + 1)) / SHADOW_STRIPES);
        renderer.setScissorTest(true); scissorPx(0, y0, rt.width, y1 - y0);
        renderer.render(fsScene, fsCam);
      });
      job.k++;
    }
    if (job.k >= NL * SHADOW_STRIPES) {
      // the new set is complete: it becomes "B" and fades in over the old "A"
      shadow.cur = next; shadow.dir.copy(job.dir); shadow.job = null; stats.shadowSets++;
      for (let i = 0; i < NL; i++) { lightU[`uShA${i}`].value = shRT[1 - next][i].texture; lightU[`uShB${i}`].value = shRT[next][i].texture; }
      shadow.fade = all ? 1 : 0;
      lightU.uShMix.value = shadow.fade;
    }
  }

  // ---- per-frame lighting inputs: env (lighting) first, the palette for what env does not carry
  const pal = createPaletteSample();
  const mist = new THREE.Color(), mph = {};
  function setLight() {
    samplePalette(env.clock ?? ANCHORS.golden, pal);
    const u = lightU;
    u.uKeyDir.value.copy(env.keyDir || pal.keyDir);
    u.uKeyCol.value.copy(env.keyColor || pal.keyColor).multiplyScalar(env.keyIntensity ?? pal.keyIntensity);
    const hemi = ctx.getModule && ctx.getModule('lighting') && ctx.getModule('lighting').hemi;
    if (hemi) {
      u.uHemiSky.value.copy(hemi.color).multiplyScalar(hemi.intensity);
      u.uHemiGround.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
    } else {
      u.uHemiSky.value.copy(pal.hemiSky).multiplyScalar(pal.hemiIntensity);
      u.uHemiGround.value.copy(pal.hemiGround).multiplyScalar(pal.hemiIntensity);
    }
    u.uSkyAmb.value.copy(pal.horizon).lerp(pal.zenith, 0.4).multiplyScalar(pal.envScale || 1);
    const a = env.atmosphere;
    if (a && a.color) {
      u.uAtmColor.value.copy(a.color); u.uAtmSun.value.copy(a.sunColor);
      u.uAtm.value.set(a.density * DENSITY, a.heightFalloff, a.start, a.maxOpacity);
      const sd = a.sunDir || env.keyDir;
      u.uHazeDir.value.set(sd.x, sd.y, sd.z, a.lobePower || 8);
    } else {
      u.uAtmColor.value.copy(pal.atmoColor); u.uAtmSun.value.copy(pal.atmoColor).lerp(pal.atmoSun, Math.min(1, pal.atmoLobe));
      u.uAtm.value.set(pal.atmoDensity * DENSITY, pal.atmoFalloff, pal.atmoStart, pal.atmoMax);
      u.uHazeDir.value.set(pal.hazeDir.x, pal.hazeDir.y, pal.hazeDir.z, pal.hazePower || 8);
    }
    const night = env.night ?? pal.night;
    if (a && a.mistColor) mist.copy(a.mistColor);
    else mist.copy(u.uAtmColor.value).lerp(u.uAtmSun.value, 0.35).multiplyScalar(night > 0.5 ? 1.25 : 1.12);
    u.uMistCol.value.copy(mist);
    mistPhase(env.clock ?? ANCHORS.golden, mph);
    u.uMist.value.set(0.8 * mph.valley, 150 * mph.height, mph.air * (r2 ? mph.airK : 1), mph.fill);
    u.uSea.value.set(0.6 * mph.sea, 32 * mph.height, mph.sea, r2 ? mph.front : 0);
    if (r2) u.uSep.value.set(mph.sep, mph.warm, mph.lift, mph.comp); else u.uSep.value.set(0, 0, 0, 0);
    seaMist.update({ camPos: u.uCamPos.value, color: mist, sun: u.uAtmSun.value, sunDir: u.uHazeDir.value, amount: mph.band, time: env.time || 0,
      sheet: 0.32 + 0.18 * mph.height, wisp: 0.9 + 0.5 * mph.height });
    u.uNight.value = night;
    u.uTime.value = env.time || 0;
    return night;
  }
  function lightPass() {
    rectQuad.material = lightMat;
    withTarget(colRT, () => {
      // only the land's rect is ever written (the rest stays clear from the bake)
      const sx = Math.floor((rect.x0 * 0.5 + 0.5) * LW), sx1 = Math.ceil((rect.x1 * 0.5 + 0.5) * LW);
      const sy = Math.floor((rect.y0 * 0.5 + 0.5) * LH), sy1 = Math.ceil((rect.y1 * 0.5 + 0.5) * LH);
      // v8 fix (the owner's "line on the screen"): render() auto-clears the scissor box with the renderer's
      // CURRENT clear colour, the main scene's opaque black (alpha 1). The box is whole texels but the union quad
      // ends at a fractional row, so its top row (and bottom row) was never drawn over and stayed opaque black;
      // the composite's bilinear, TAA-jittered read pulled it in as a thin dark line across the sky along the
      // land rect's top (≈ 1–3 luma, e.g. row 310 at 1600×900 golden). Clear to transparent, as the bake does.
      renderer.setClearColor(0x000000, 0);
      renderer.setScissorTest(true); scissorPx(sx, sy, sx1 - sx, sy1 - sy);
      renderer.render(rectScene, fsCam);
    });
  }

  // ---------------------------------------------------------------- load → compile → bake (main waits)
  const ready = (async () => {
    const t0 = performance.now();
    let layers;
    if (params.get('landgen') === '1') { layers = await generateInWorkers(); stats.source = 'workers'; } else {
      try { layers = await loadBaked(); stats.source = 'baked'; } catch (err) {
        console.info('[land] baked heightfields unavailable, generating in workers:', err.message);
        layers = await generateInWorkers(); stats.source = 'workers';
      }
    }
    const detail = await detailReady;
    if (disposed) return;
    lightU.uTexRock.value = detail[0] || blank; lightU.uTexSlab.value = detail[1] || blank; lightU.uTexMoss.value = detail[2] || blank;
    setLayers(layers);
    stats.loadMs = Math.round(performance.now() - t0);
    // compile the off-screen programs in the driver's threads (KHR_parallel_shader_compile) before use
    // (three keys programs by the bound target too: compile with a render target bound, as they run)
    if (renderer.compileAsync) {
      const s = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
      for (const m of [bakeMat, matMat, structMat, lightMat, shadowMat]) s.add(fsQuad(m));
      const prev = renderer.getRenderTarget();
      let job = Promise.resolve();
      try { renderer.setRenderTarget(rt); job = renderer.compileAsync(s, fsCam); } finally { renderer.setRenderTarget(prev); }
      await job.catch(() => {});
      rt.dispose();
      s.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
    if (typeof ctx.yield === 'function') await ctx.yield();
    loaded = true;
    // (bake() blocks the main thread ≈ 2–3 s here on the first bake: the material pass's first synchronous
    // GL call waits for the driver to compile + run the ray march. Waiting on a fence instead was tried in
    // v6c: the main thread was free, but the first live frame did not improve — 8.9 vs 8.1 s median of 3
    // interleaved loads — since the GPU, not the main thread, is the bottleneck there.)
    bake();
    const night = setLight();
    shadowStep(lightU.uKeyDir.value, night > 0.5 ? 10 : 22, true);
    lightPass();
    composite.visible = reflection.visible = true;
    env.land.ready = true;
    stats.readyMs = Math.round(performance.now() - t0);
  })();
  ready.catch((err) => console.error('[land] failed to build the far land:', err));

  // ---------------------------------------------------------------- re-bake on projection changes
  let bakeDue = 0;
  const schedule = () => { bakeDue = performance.now() + (env.motion === 'still' ? 0 : BAKE_DEBOUNCE_MS); };
  const offs = ['resize', 'view:changed', 'quality:changed'].map((ev) => (env.on ? env.on(ev, schedule) : () => {}));

  // v11 pass 4 (perf): the light target is unjittered and the land is 1.4 km out, so the light pass runs every
  // other frame (its waterfalls and coastal surf, the only things in it that move, animate at 30 Hz), and on
  // every frame on which the light really changed since its last run (a time-of-day crossfade, the shadow
  // set's fade-in, a re-bake), so a transition never lags. ≈ −0.1 ms per frame on average.
  const lightSig = new Float32Array(16), lightNow = new Float32Array(16);
  let lightSigOk = false, lightSkipped = 0;
  function lightDue() {
    const u = lightU, k = u.uKeyDir.value, c = u.uKeyCol.value, h = u.uHemiSky.value, a = u.uAtmColor.value;
    lightNow.set([k.x, k.y, k.z, c.r, c.g, c.b, h.r, h.g, h.b, a.r, a.g, a.b, u.uNight.value, u.uShMix.value, u.uMist.value.x, u.uSea.value.x]);
    let moved = !lightSigOk || lightSkipped >= 1;
    for (let i = 0; !moved && i < 16; i++) moved = Math.abs(lightNow[i] - lightSig[i]) > 0.003 * Math.max(0.05, Math.abs(lightSig[i]));
    if (moved) { lightSig.set(lightNow); lightSigOk = true; lightSkipped = 0; } else lightSkipped++;
    return moved;
  }

  function update() {
    if (!loaded || disposed) return;
    if (bakeDue && performance.now() >= bakeDue) { bakeDue = 0; bake(); lightSigOk = false; }
    if (env.held || !object.visible) return;   // nothing will be drawn (held frame / hidden, e.g. perf.ablate)
    const night = setLight();
    shadowStep(lightU.uKeyDir.value, night > 0.5 ? 10 : 22);
    if (shadow.fade < 1) { shadow.fade = Math.min(1, shadow.fade + 1 / SHADOW_FADE_FRAMES); lightU.uShMix.value = shadow.fade; }
    if (lightDue()) lightPass();
  }

  return {
    object,
    ready,
    update,
    bake: () => { bake(); lightPass(); },
    uniforms: lightU,
    stats: () => ({ ...stats, rect: { ...rect }, shadowJob: shadow.job ? shadow.job.k : null }),
    dispose() {
      disposed = true;
      offs.forEach((off) => off && off());
      for (const t of [...hTex, ...auxTex]) if (t) t.dispose();
      for (const set of shRT) for (const rt of set) if (rt) rt.dispose();
      for (const rt of [gbuf, matRT, colRT, structRT]) if (rt) rt.dispose();
      for (const m of [bakeMat, shadowMat, lightMat, matMat, structMat, compMat, reflMat]) m.dispose();
      seaMist.dispose();
      rectGeo.dispose(); unionGeo.dispose(); reflection.geometry.dispose(); fsShadow.geometry.dispose(); blank.dispose();
      if (env.land) env.land.ready = false;
    },
  };
}
