// ─────────────────────────────────────────────────────────────────────────────
//  Notes canopy — the old tree (js/worlds/notes-tree.js), v11 pass 2 + v11b fix round 1 (docs/BRIEF_V11.md Part E.4; guide 38)
//
//  A real 3D tree authored on 38's composition: the massive trunk at the frame's left edge, limbs that
//  sweep up and across overhead, branches hanging from them, twigs, and ~10 k leaves. The trunk and limbs
//  are given as points in the design frame (u, v, depth, radius) so the tree sits where 38 draws its tree;
//  branches, twigs and leaves are grown from them with a seeded random (the same tree every visit).
//
//  Bark: Poly Haven bark_brown_02 (CC0), diffuse + normal, furrowed and mossy; the trunk's surface carries
//  low ridges and buttress roots flaring into the ground. Leaves: scanned hornbeam / beech leaves
//  (ambientCG LeafSet014 / 024, CC0) on folded cards, alpha to coverage under the 2x MSAA target.
//  Light: the moon (upper right, ahead): the trunk's right flank and the leaves turned to it catch a cool
//  light, leaves between the eye and the moon glow a little green through their blades, the rest is
//  silhouette against the sky. No glow, no rim halos.
//
//  Wind (js/lib/wind-field.js, the same field the meadow and the sound read): every vertex carries three
//  bend weights (limb, branch, twig: how far it is out along each, so a child moves with its parent) and
//  three phases; limbs sway a few cm, branches bob and swing with the gusts, twigs and leaves flutter.
//  The gust front is read at each vertex's place, so a gust crosses the crown from left to right.
//  The pointer stirs the leaves it passes over (uPtr: a small local rustle).
//
//  v11j (Part J, 45: "the left side with the tree, this area feels too plain? ... add some leaves around as
//  well, and add more realistic textures to the tree"):
//    · bark: a photo scan of an old, deeply furrowed bark (ambientCG Bark001, CC0: colour, GL normal,
//      displacement, roughness; tools/notes_tree_bark_build.py), one tile = 1 m around x 2 m along, sampled
//      twice at an offset and blended by height under a slow mask (no visible repeat); the normal map now
//      turns with the surface (u around, v along). Large-scale variation per vertex (aSurf): cushion moss
//      (ambientCG Moss002 photo, CC0) on the moon-facing and upper faces and the root flare, pale lichen
//      crusts on the ridges, a darker damp foot; the limbs' undersides take a faint bounce from the meadow
//      so they read as bark, not a flat slab. A faint moon sheen on the smooth ridges (roughness map).
//    · leaves around the gap under the great limb (45's circle): slender leafy sprays hanging from the limb
//      into the gap (shorter toward the cumulus, so the sky still shows through), leaf clusters along the
//      limb, epicormic leafy sprigs on the trunk, all the canopy's own hornbeam / beech leaves and shader;
//      and ivy (ambientCG LeafSet017 scans, CC0) climbing the lower trunk on thin stems. All in the same
//      wind (the sprays hang from the limb's sway; the ivy barely stirs). Grown with their own seeded random
//      after the original canopy, so the original tree's skeleton and leaf places are unchanged.
//  v11j, Part L ("the tree looks too light when the back of it should be in shadow"; "too constant shaped
//  ... I don't want to see that much of the bark ... the bark still feels too fake"):
//    · light: a coarse light volume (0.35 m cells: the leaves, the trunk and the great limbs as solid wood);
//      from every leaf and bark vertex the moon is marched toward the moon through it and the sky straight
//      up: the trunk's face and back (turned from the moon), the limb's underside, the joins, the foot and the
//      inner and lower leaves fall to blue-black; only the faces and the outer leaves turned to the moon (upper
//      right, ahead) keep its light, with a cool rim where the trunk turns to it. The bark's detail shows on
//      the lit side; in the shade only its broad value.
//    · the bark darker, its relief deeper (displacement in the silhouette, deeper crevices), grime streaks
//      running down it; more leafy epicormic shoots and veiling sprays over the trunk, ivy runners higher up,
//      so the bark shows only in part; leaves of each spray their own size, each leaf its own size, aspect,
//      fold and curl, some edge-on, pale undersides, small-leaved shoots on the rounder beech scans.
//  v11j, Part M ("the bark here is way too dark and black ... I need some rim light ... from moon"): the
//    shade lifted to a readable deep blue (the sky's fill shows the plates at low contrast; the darkest only
//    at the foot, in the crevices, under the limb); the tubes' normals turned outward (they pointed in, so
//    the moon never reached the faces turned to it); a backlit moon rim on the silhouette edges turned to the
//    moon, broken by the bark's relief; the leaves' outer edges catch a thin cool rim (back-scatter, only
//    where the moon reaches them), the ivy's too.
//  v11j, Part P ("the rim light ... too strong and revealing too much of the texture that is too rough";
//    "this parallel line of leaves"; "shouldn't always be moving"): the moon on the bark and its rim at about
//    45 %, the normal map half as strong and the crevices half as deep in the light; the hanging sprays leave
//    the limb in loose groups with irregular gaps, each its own length (some short tufts), hang (level to
//    steep), direction (along the limb either way, toward or away from the eye) and sideways curl; the sways
//    and the leaves' flutter scale with the wind (calm spells all but still), the pointer turns the blades
//    with a slow sway instead of a fast shiver.
//  v11j, Part Q ("isn't this still parallel leaves?"; the leaves near the bark "too thick and yellowish";
//    cursor-speed pushes that sway back): the sprays under the limb placed by hand, each leaning 20-50 deg
//    off the vertical as seen, left or right, bending as they go, two short tufts, a crossing pair; their
//    twigs reach out more than they hang. The inner leaves (deep in the canopy, near the bark) keep the cool
//    night light: no yellow-olive, a quarter of the green translucency, pulled toward the sky's blue, a little
//    thinner at the edges. The pointer: its own damped spring (uPush, period ~1.4 s, damping 0.32) pulled by
//    the cursor's recent motion; the leaves near the sweep are carried along it and sway back with a soft
//    overshoot, settled in 2-3 s.
//  v11j, Part R ("the leaves and the branch itself should also move a little with the wind ... the gusts"):
//    the lulls calm the tree to 45 % (not 25 %); the twigs sway 1.8x, the branches 1.6x, with livelier idle
//    floors; the leaves' flutter floor three times higher; a passing gust front (windGust, read 0.35 s late,
//    so the gust that bends the grass reaches the tree too) bends the twigs and branches more and ruffles and
//    turns the blades, settling as the front decays. The trunk never moves, the great limbs barely.
//    (The pointer push is off: TREE_POINTER = false, at the owner's request.)
//
//    createTree(THREE, { S2W, W2S, uniforms, bark, barkN, barkH, barkHeight, leaf })
//      → { object, update(t), leaves, tris, dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { WIND_FIELD_GLSL } from '../lib/wind-field.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// The skeleton (design frame u, v at 16:9; d = metres ahead along the camera's axis; r = radius in metres).
// fix round 1, re-authored on 38: a massive trunk at the left edge, leaning right, flaring into roots at its
// foot; the great limb leaves its shoulder almost as thick as the trunk and sweeps up across the sky in a
// long S toward the moon; a second, thinner limb leaves higher and climbs out of the top edge above it (the
// two never cross); sprays hang beneath both; a root runs from the foot into the meadow toward the rock.
// Each limb is grown out of the trunk's axis with a swollen collar (no tube poking out of another).
const TRUNK = [[0.012, 1.22, 6.2, 1.55], [0.03, 0.98, 6.3, 1.12], [0.045, 0.8, 6.4, 0.96], [0.055, 0.64, 6.5, 0.88], [0.064, 0.49, 6.6, 0.84], [0.078, 0.35, 6.7, 0.82], [0.098, 0.22, 6.85, 0.74], [0.118, 0.1, 7.0, 0.62], [0.138, -0.04, 7.25, 0.52], [0.152, -0.3, 7.6, 0.44]];
// limbs: [points], how many branches they carry, how much those droop; parent: a fork off an earlier limb;
// rigid: no sway (the root). Old limbs bend at elbows (the points carry seeded kinks); each tapers hard.
// v11h (Part H: "the tree's branch and leaves to be higher ... it's blocking the view"): the canopy is LIFTED.
// The great limb leaves the trunk higher and climbs more steeply out of the top edge (38's diagonal kept), its
// forks ride higher, the two low sprays that hung across the cumulus and the valley (G, H) are gone, and the
// branches hang less (droop, length: see the planting below), so the valley, the sky and the clouds read.
const LIFT = (pts, a, b) => pts.map((q, i) => [q[0], q[1] - (a + (b - a) * (i / Math.max(1, pts.length - 1))), q[2], q[3]]);
const LIMBS = [
  // A: the great sweep: out of the trunk's shoulder, one decisive diagonal rise across the sky toward the top edge
  { pts: LIFT([[0.12, 0.335, 6.75, 0.43], [0.18, 0.302, 6.65, 0.36], [0.25, 0.258, 6.56, 0.3], [0.32, 0.21, 6.5, 0.248], [0.39, 0.165, 6.52, 0.202], [0.46, 0.125, 6.62, 0.162], [0.53, 0.094, 6.8, 0.126], [0.6, 0.068, 7.0, 0.096], [0.665, 0.05, 7.25, 0.07], [0.725, 0.04, 7.5, 0.044]], 0.085, 0.13), branches: 20, from: 0.22, droop: 0.5, twig: 0.8, fine: true, reach: 0.78 },
  // B: the upper limb (much thinner than A, climbing steeply out of the top edge)
  { pts: LIFT([[0.135, 0.15, 6.95, 0.2], [0.175, 0.105, 7.0, 0.16], [0.22, 0.058, 7.1, 0.13], [0.265, 0.012, 7.2, 0.104], [0.31, -0.035, 7.35, 0.082], [0.355, -0.085, 7.5, 0.062], [0.4, -0.14, 7.7, 0.045]], 0.06, 0.06), branches: 9, droop: 0.6, twig: 0.9, up: true, fine: true },
  // I: out of the frame above, a high limb whose sprays hang into the top edge across the sky (38's dense top)
  { pts: LIFT([[0.17, -0.28, 7.6, 0.18], [0.28, -0.22, 7.8, 0.13], [0.4, -0.18, 8.0, 0.1], [0.52, -0.165, 8.3, 0.07], [0.63, -0.155, 8.6, 0.045]], 0.05, 0.05), branches: 20, droop: 1.1, twig: 1.1, reach: 0.8 },
  // D: high on the trunk, back and up along the top edge (leaves along the top of the frame)
  { pts: LIFT([[0.15, -0.07, 7.3, 0.2], [0.23, -0.1, 7.9, 0.15], [0.32, -0.12, 8.7, 0.11], [0.43, -0.14, 9.5, 0.08], [0.55, -0.16, 10.3, 0.05]], 0.04, 0.05), branches: 12, droop: 1.1, twig: 1.05, reach: 0.85 },
  // E: toward the viewer over the top-left corner (the near, large leaves at the top)
  { pts: LIFT([[0.13, 0.03, 7.0, 0.17], [0.1, -0.035, 6.1, 0.13], [0.08, -0.095, 5.2, 0.09], [0.09, -0.15, 4.5, 0.06]], 0.05, 0.05), branches: 7, droop: 1.2, twig: 1.0 },
  // F: a fork off the sweep, reaching out right above the cumulus (the clump left of the Milky Way)
  { parent: 0, pts: LIFT([[0.56, 0.086, 7.0, 0.05], [0.59, 0.128, 6.92, 0.036], [0.62, 0.17, 6.84, 0.025], [0.655, 0.205, 6.75, 0.015]], 0.115, 0.17), branches: 4, droop: 0.4, twig: 1.0 },
  // J: a fork off the sweep, rising above it (sprays in the sky between the two limbs, as 38 has them)
  { parent: 0, pts: LIFT([[0.37, 0.19, 6.5, 0.09], [0.405, 0.148, 6.68, 0.07], [0.44, 0.108, 6.88, 0.052], [0.478, 0.07, 7.08, 0.036], [0.515, 0.04, 7.28, 0.022]], 0.105, 0.12), branches: 7, droop: 0.6, twig: 1.0 },
  // R: a root from the foot, over the ground toward the rock (rigid, no leaves)
  { rigid: true, pts: [[0.075, 0.73, 6.35, 0.42], [0.12, 0.77, 5.95, 0.29], [0.155, 0.805, 5.5, 0.18], [0.185, 0.845, 5.05, 0.1], [0.21, 0.885, 4.7, 0.05]], branches: 0, droop: 0, twig: 0 },
];

const BARK_VS = /* glsl */`
in vec3 aTan;
in vec3 aW;      // bend weights: limb, branch, twig (metres of sway at full bend)
in vec3 aPh;     // their phases
in vec4 aSurf;   // v11j: moss, lichen, damp + grime, the slow mask between the two bark samples
in vec2 aOcc;    // v11j (Part L): how much open sky it sees, how much of the moon reaches it (0..1)
uniform float uTime, uMotion, uSwell;
uniform vec2 uWdir;
out vec2 vUv;
out vec3 vN;
out vec3 vT;
out vec3 vWp;
out vec4 vSurf;
out vec2 vOcc;
out float vDepth;
${WIND_FIELD_GLSL}
#include <tree_sway>
void main() {
  vec3 p = position + swayOf(position, aW, aPh) * uMotion;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec4 vp = viewMatrix * wp;
  vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vT = normalize(mat3(modelMatrix) * aTan); vWp = wp.xyz; vSurf = aSurf; vOcc = aOcc; vDepth = -vp.z;
  gl_Position = projectionMatrix * vp;
}`;
// the shared sway (bark and leaves): limb, branch, twig, each read at the vertex's own place in the field
const SWAY_GLSL = /* glsl */`
vec3 swayOf(vec3 p, vec3 w, vec3 ph) {
  vec2 xd = vec2(p.x, -p.z);
  // (Part R: "the leaves and the branch itself should also move a little with the wind ... and the gusts")
  // the wind read a moment late (the gust that bends the grass reaches the tree too); the trunk never moves
  // (no weight), the great limbs barely, the branches and twigs gently all the time and more in a gust
  float s = windStrength(xd, uTime - 0.35);
  float s0 = windStrength(xd, uTime - 1.25);
  float gu = windGust(xd, uTime - 0.35);
  vec3 W = vec3(uWdir.x, 0.0, -uWdir.y);
  float t = uTime;
  float limb = w.x * (0.55 * s + 0.25 * sin(t * 0.43 + ph.x) * (0.3 + s) + 0.3 * (s - s0));
  float br = w.y * 1.6 * (0.6 * s + 0.4 * sin(t * (0.9 + 0.2 * fract(ph.y)) + ph.y) * (0.25 + s) + 0.5 * (s - s0) + 0.35 * gu * sin(t * 1.3 + ph.y * 1.3));
  float tw = w.z * 1.8 * (0.4 * s + 0.6 * sin(t * (1.9 + 0.5 * fract(ph.z)) + ph.z) * (0.22 + s) + 0.4 * gu * sin(t * 2.6 + ph.z));
  float bob = w.y * 0.8 * sin(t * 0.77 + ph.y * 1.7) * (0.22 + s) + w.z * 0.8 * sin(t * 1.6 + ph.z * 2.1) * (0.22 + s);
  // (the lulls of the shared breeze calm the tree, never to stillness)
  return (W * (limb + br + tw) + vec3(0.0, bob - 0.3 * (w.y + w.z) * (s + 0.5 * gu), 0.0)) * (0.45 + 0.55 * uSwell);
}`;
const BARK_FS = /* glsl */`
precision highp float;
in vec2 vUv;
in vec3 vN;
in vec3 vT;
in vec3 vWp;
in vec4 vSurf;
in vec2 vOcc;
in float vDepth;
uniform sampler2D tBark, tBarkN, tBarkH, tMoss;
uniform vec3 uMoonDir;
out vec4 fragColor;
void main() {
  // v11j: the scan sampled twice (the second at an offset), blended by height under a slow mask: where the
  // mask turns, the higher plates of either sample win, so the seam is a furrow, not a smear; no repeat reads
  // (where the mask is decided only one sample is read; gradients taken outside the branch)
  vec2 uvA = vUv, uvB = vUv + vec2(0.5, 0.37), gx = dFdx(vUv), gy = dFdy(vUv);
  float bm = (vSurf.w - 0.5) * 4.0;
  vec3 hao, alb, nm;                             // furrow depth (0 deep .. 1 ridge), ambient occlusion, roughness
  if (abs(bm) > 0.75) {
    vec2 u1 = bm > 0.0 ? uvB : uvA;
    hao = textureGrad(tBarkH, u1, gx, gy).rgb; alb = textureGrad(tBark, u1, gx, gy).rgb; nm = textureGrad(tBarkN, u1, gx, gy).xyz;
  } else {
    vec3 hA = textureGrad(tBarkH, uvA, gx, gy).rgb, hB = textureGrad(tBarkH, uvB, gx, gy).rgb;
    float wb = smoothstep(-0.12, 0.12, bm + (hB.r - hA.r) * 0.6);
    hao = mix(hA, hB, wb);
    alb = mix(textureGrad(tBark, uvA, gx, gy).rgb, textureGrad(tBark, uvB, gx, gy).rgb, wb);
    nm = mix(textureGrad(tBarkN, uvA, gx, gy).xyz, textureGrad(tBarkN, uvB, gx, gy).xyz, wb);
  }
  nm = nm * 2.0 - 1.0;
  // the frame: u runs around the branch (cross(T, N)), v along it (T)
  vec3 N = normalize(vN), T = normalize(vT - N * dot(vT, N)), A = cross(T, N);
  vec3 V = normalize(cameraPosition - vWp);
  float l = dot(alb, vec3(0.3, 0.55, 0.15));
  // moss: cushions that fill the furrows first and spread over the plates where the mask is strong
  vec3 mt = texture(tMoss, vUv * vec2(2.2, 4.4)).rgb;
  float mh = (dot(mt, vec3(0.3, 0.6, 0.1)) - 0.33) * 5.0 + 0.5;   // the photo's clumps, 0..1
  float mossC = smoothstep(0.0, 0.18, vSurf.x * 1.3 - 0.64 + (mh - 0.5) * 0.5 + (1.0 - hao.x) * 0.3);
  // lichen: pale crusts on the ridges, in blotches (the moss photo's slow light, far coarser, is the mask)
  float lf = dot(texture(tMoss, vUv * vec2(0.33, 0.61) + vec2(0.21, 0.07)).rgb, vec3(0.3, 0.6, 0.1)) * 10.0 - 2.85;
  float lich = smoothstep(0.0, 0.08, vSurf.y * 1.1 - 0.84 + (lf - 0.5) * 1.3 + hao.x * 0.35) * (1.0 - mossC);
  // (Part P: "revealing too much of the texture that is too rough") a gentler relief in the light
  vec3 n = normalize(A * nm.x * 0.9 + T * nm.y * 0.9 + N * nm.z);
  n = normalize(mix(n, N, mossC * 0.65));        // moss softens the furrows
  if (dot(n, V) < -0.2) n = -n;
  // the bark's own colour (grey, a little green in its lichen), pulled into the night
  vec3 base = mix(vec3(l) * vec3(0.8, 0.82, 0.93), alb, 0.42) * 0.5;
  // the damp foot: darker, a little brown-green, the furrows almost black
  base *= mix(1.0, 0.45, vSurf.z);
  base = mix(base, base * vec3(0.95, 1.02, 0.86), vSurf.z * 0.5);
  vec3 lichC = vec3(0.6, 0.64, 0.56) * (0.85 + 0.3 * l);
  base = mix(base, lichC * 0.75, lich * 0.55);
  vec3 mossCol = mix(vec3(dot(mt, vec3(0.33))), mt, 0.42) * vec3(0.64, 0.75, 0.62) * 1.05;
  base = mix(base, mossCol, mossC * 0.9);
  float cav = mix(0.1, 1.0, smoothstep(0.06, 0.75, hao.x)) * mix(0.3, 1.0, hao.y);   // deep furrows stay dark
  cav = mix(cav, mix(0.6, 1.0, hao.y), mossC * 0.7);
  // v11j (Part L: "the tree looks too light when the back of it should be in shadow"): lit by the moon
  // (upper right, ahead) and the sky, with occlusion. The faces turned from the moon and its back are in deep
  // blue-black shade; only the moon side and the upper faces catch it (a cool rim where the form turns to
  // it). vOcc.y: the moon reaching the bark past the limbs and the leaves (marched on the CPU); vOcc.x: the
  // sky it sees (under the limb, in the joins, at the foot, under the leaves it is small).
  vec3 L = normalize(uMoonDir);
  float ndlG = dot(N, L);                                   // the form
  float direct = clamp(dot(n, L), 0.0, 1.0) * smoothstep(-0.05, 0.4, ndlG) * vOcc.y;
  // in the shade the bark keeps only its broad value (its detail shows on the lit side)
  // (Part M: "way too dark and black") a readable deep shade: the sky's cool fill shows the form and the
  // plates at low contrast; the darkest stays at the foot, in the crevices and under the limb (vOcc.x)
  vec3 baseSh = mix(vec3(dot(base, vec3(0.33))), base, 0.6) * mix(1.0, cav, 0.8);
  float skyF = (0.35 + 0.65 * (0.5 + 0.5 * n.y)) * (0.2 + 0.8 * vOcc.x);
  // (Part P) the moon on the bark much softer, its crevices only half as deep in the light (an old trunk,
  // not a gritty texture)
  vec3 col = base * mix(cav, 1.0, 0.45) * vec3(0.66, 0.72, 0.9) * direct * 0.62
           + baseSh * vec3(0.3, 0.35, 0.55) * skyF;
  // (Part M) the moon rim: the moon is behind and to the upper right, so the edges of the form turned toward
  // it (the trunk's right silhouette, the limb's upper edge) catch a thin cool-silver line, broken by the
  // bark's relief (the ridges catch it, the furrows don't)
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
  float backL = 0.45 + 0.55 * clamp(dot(-V, L) * 0.5 + 0.5, 0.0, 1.0);
  float rim = fres * smoothstep(-0.15, 0.45, ndlG) * clamp(dot(n, L) * 1.5 + 0.25, 0.0, 1.0) * mix(0.7, 1.0, smoothstep(0.25, 0.75, hao.x)) * (0.55 + 0.45 * vOcc.y) * backL;
  col += (base * 1.6 + vec3(0.07, 0.075, 0.1)) * vec3(0.78, 0.85, 1.0) * rim * (1.0 - 0.5 * mossC) * 0.45;
  // the meadow's faint bounce on the faces turned down
  col += baseSh * vec3(0.02, 0.025, 0.03) * clamp(-n.y, 0.0, 1.0) * vOcc.x;
  // a faint moon sheen on the smoother lit ridges (none on the moss)
  float sp = pow(clamp(dot(reflect(-V, n), L), 0.0, 1.0), 14.0) * (1.0 - hao.z) * hao.x * (1.0 - mossC) * direct;
  col += vec3(0.08, 0.09, 0.12) * sp * 0.3;
  // air between the eye and the bark (a little)
  col = mix(col, vec3(0.14, 0.18, 0.3), 1.0 - exp(-vDepth * 0.012));
  fragColor = vec4(col, 1.0);
}`;

const LEAF_VS = /* glsl */`
in vec3 iPos;    // where the petiole meets the twig (world)
in vec3 iDir;    // the blade's direction (unit)
in vec3 iNrm;    // its face (unit, roughly perpendicular to iDir)
in vec4 iMisc;   // length (m), width (m), atlas tile, random
in vec3 iW;
in vec3 iPh;
in vec3 iSh;     // shade (0 deep .. 1 open: its spray and the canopy around it), the spray's tone, the moon reaching it
uniform float uTime, uMotion, uSwell;
uniform vec2 uWdir;
uniform vec4 uPtr;
uniform vec4 uPush;   // (Part Q) the push's anchor (ndc x, y) and its spring displacement (screen x, y)
out vec2 vUv;
out vec3 vN;
out vec3 vWp;
out float vRnd;
out float vDepth;
out vec3 vSh;
out float vX;
${WIND_FIELD_GLSL}
#include <tree_sway>
void main() {
  float len = iMisc.x, wid = iMisc.y, tile = iMisc.z, rnd = iMisc.w;
  vec3 base = iPos + swayOf(iPos, iW, iPh) * uMotion;
  // (Part Q) the pointer's push: leaves near where the cursor swept are carried along its motion by a spring
  // (driven by the cursor's speed) and sway back with a soft overshoot; the farther out on its twig the more
  vec4 cb = projectionMatrix * viewMatrix * vec4(base, 1.0);
  float near = 1.0 - smoothstep(0.0, 0.3, length(cb.xy / cb.w - uPush.xy));
  vec2 pd = uPush.zw * near * uMotion;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  base += (camR * pd.x + camU * pd.y * 0.6) * (0.07 + 2.2 * min(iW.z, 0.05));
  float stir = min(1.0, length(pd));
  vec2 xd = vec2(iPos.x, -iPos.z);
  float g = windStrength(xd, uTime - 0.35);
  float gu = windGust(xd, uTime - 0.35);       // (Part R) a passing gust front
  // flutter: a twist about the petiole and a small lift, livelier in a gust
  float f = sin(uTime * (3.3 + 2.1 * rnd) + rnd * 37.0) * 0.6 + sin(uTime * (5.7 + 1.3 * rnd) + rnd * 11.0) * 0.4;
  // (Part P) the flutter follows the wind (a calm: nearly still); the pointer's stir turns the blades slowly
  float sw = sin(uTime * (1.1 + 0.4 * rnd) + rnd * 19.0);
  float calm = 0.45 + 0.55 * uSwell;          // the breeze's lulls (shared): calmer, never still
  // (Part R) always alive but gentle; a gust ruffles the blades harder and turns them over, then they settle
  float tw = ((0.06 + 0.5 * g + 0.55 * gu) * f * calm + 0.45 * gu * sin(uTime * 0.9 + rnd * 6.0) + 0.35 * stir * sw) * uMotion + (pd.x * 0.5 - pd.y * 0.2) * (0.6 + 0.8 * rnd);
  float lift = ((0.04 + 0.25 * g + 0.3 * gu) * sin(uTime * (2.4 + rnd) + rnd * 23.0) * calm + 0.15 * stir * sw) * uMotion + pd.y * 0.25;
#ifdef IVY
  tw *= 0.35; lift *= 0.3;                   // ivy, held against the bark: it barely stirs
#endif
  vec3 d = normalize(iDir);
  vec3 n = normalize(iNrm - d * dot(iNrm, d));
  vec3 s = cross(d, n);
  vec3 n2 = n * cos(tw) + s * sin(tw);
  vec3 s2 = cross(d, n2);
  vec3 d2 = normalize(d + n2 * lift);
  // a folded, gently drooping card: the midrib along d, the halves raised a little
  float x = position.x, y = position.y;
  // (v11j, Part L: variety) each blade folds and curls its own amount
  float fold = 0.12 + 0.5 * fract(rnd * 3.71), curl = 0.03 + 0.22 * fract(rnd * 9.13);
  vec3 p = base + d2 * (y * len) + s2 * (x * wid) + n2 * (abs(x) * wid * fold - y * y * len * curl);
  vec4 wp = vec4(p, 1.0);
  vec4 vp = viewMatrix * wp;
  float col = mod(tile, GRID_C), row = floor(tile / GRID_C);
  vUv = vec2((col + x + 0.5) / GRID_C, (row + y) / GRID_R);
  vUv.y = 1.0 - vUv.y;
  // (fix round 2) the two halves of the folded blade face clearly different ways: one catches the moon, the
  // other is in its shade, the midrib between them (38's painted leaves: a light half and a dark half)
  vN = normalize(n2 + s2 * sign(x) * 0.75 + s2 * x * 0.4);
  vX = x;
  vWp = p; vRnd = rnd; vDepth = -vp.z; vSh = iSh;
  gl_Position = projectionMatrix * vp;
}`;
const LEAF_FS = /* glsl */`
precision highp float;
in vec2 vUv;
in vec3 vN;
in vec3 vWp;
in float vRnd;
in float vDepth;
in vec3 vSh;
in float vX;
uniform sampler2D tLeaf;
uniform vec3 uMoonDir;
out vec4 fragColor;
void main() {
  vec4 tx = texture(tLeaf, vUv);
  if (tx.a < 0.04) discard;
  // (Part M) how near the blade's outline this point lies (a coarse mip's coverage falls off at the edge)
  float edgeF = clamp(1.0 - textureLod(tLeaf, vUv, 2.5).a * 1.15, 0.0, 1.0);
  float l = dot(tx.rgb, vec3(0.3, 0.55, 0.15));
  // (fix round 2) the scan's own detail, drawn out: its light against the blade's mean (a coarse mip), so the
  // veins, the midrib and the serrated edge read inside every leaf instead of a flat cut-out
  float lm = dot(textureLod(tLeaf, vUv, 3.5).rgb, vec3(0.3, 0.55, 0.15));
  float det = clamp((l - lm) * 4.0, -0.5, 0.5);
  vec3 V = normalize(cameraPosition - vWp);
  vec3 N = normalize(vN);
  float back = step(dot(N, V), 0.0);
  if (back > 0.5) N = -N;                    // the face we see (its underside: paler, below)
  float face = dot(N, uMoonDir);             // > 0: the face we see is turned to the moon
  float trans = pow(clamp(dot(-V, uMoonDir), 0.0, 1.0), 3.0) * clamp(-face, 0.0, 1.0) * vSh.z;
  float r2 = fract(vRnd * 13.7), r3 = fract(vRnd * 7.31);
  // fix round 1, night leaves as 38 paints them: each spray its own tone (slate blue, blue-green, a dark
  // olive), deep in the spray darker, the outer leaves lighter; the scan's veins faintly in every leaf
  float ao = vSh.x, tone = vSh.y;
  vec3 slate = vec3(0.105, 0.14, 0.215), teal = vec3(0.095, 0.15, 0.185), olive = vec3(0.12, 0.145, 0.14);
  vec3 dark = tone < 0.45 ? mix(slate, teal, tone / 0.45) : mix(teal, olive, (tone - 0.45) / 0.55);
  // (v11j, Part L) deep in the canopy and low in it the leaves fall to blue-black
  dark *= (0.72 + 0.22 * r2) * (0.2 + 0.95 * ao) * (0.68 + 0.8 * l);
  // turned to the moon and out on its side of the spray: pale sage, now and then a yellow-olive (38's lit leaves)
  // (Part Q) the inner leaves (deep in the canopy, near the bark) keep the cool night light: no yellow-olive
  float inner = 1.0 - smoothstep(0.28, 0.6, ao) * smoothstep(0.15, 0.5, vSh.z);
  vec3 litC = mix(vec3(0.33, 0.37, 0.32), vec3(0.42, 0.45, 0.28), step(0.68, r3) * (1.0 - inner));
  // (fix round 2) moonlit leaves scattered through the whole canopy, not only on a spray's moon-side rim: any
  // leaf whose face turns to the moon catches some of it; the outer ones on the moon's side the most
  float f = clamp(face, 0.0, 1.0) * vSh.z * (0.55 + 0.45 * smoothstep(0.25, 0.6, ao));
  f *= 0.65 + 0.7 * step(0.55, fract(vRnd * 5.31));
#ifdef IVY
  // ivy: evergreen, darker and bluer than the hornbeam, its pale veins faint; a glossy blade catches a
  // cool glint where it faces the moon
  dark = mix(dark, vec3(0.07, 0.11, 0.12) * (0.7 + 0.9 * l) * (0.2 + 0.9 * ao * ao), 0.5);
  litC = vec3(0.26, 0.32, 0.31);
  f *= 0.8;
#endif
  vec3 col = mix(dark, litC * (0.5 + 0.8 * l), clamp(f * 1.6, 0.0, 0.9));
  // (v11j) the underside of a blade is paler and greyer; each leaf a little off in hue and value
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.0, 1.06, 1.08) * 1.3, back * 0.45);
  col *= vec3(1.0 + 0.1 * (r3 - 0.5), 1.0 + 0.12 * (r2 - 0.5), 1.0 - 0.08 * (r3 - 0.5)) * (0.85 + 0.3 * fract(vRnd * 3.3));
  // the veins and the edge (above), and the midrib a fine pale line
  col *= 1.0 + det * 2.2;
  col *= 1.0 + 0.2 * (1.0 - smoothstep(0.0, 0.05, abs(vX)));
  // the rest of the moon side a touch lifted (a cool sheen on the blades)
  col += vec3(0.02, 0.025, 0.035) * clamp(face, 0.0, 1.0) * ao * vSh.z;
  // a little green light through the blade, toward the moon
  col += vec3(0.07, 0.1, 0.06) * trans * (0.3 + l) * 2.2 * (1.0 - 0.75 * inner);
  // the inner leaves pulled to the night sky's cool blue (the scan's warm green out of them)
  col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * vec3(0.8, 0.95, 1.3), inner * 0.55);
  // (Part M) the moon rim on the leaves: seen against the light, the outer leaves' edges catch a thin cool
  // line (the blade thin there, back-scattering); the inner, shaded ones do not
  float backS = 0.35 + 0.65 * pow(clamp(dot(-V, uMoonDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  col += vec3(0.3, 0.36, 0.4) * edgeF * backS * vSh.z * smoothstep(0.25, 0.6, ao) * (0.6 + 0.4 * l);
  // near and far: leaves close to the eye a shade deeper, the far ones hazed toward the sky
  col *= mix(0.82, 1.0, smoothstep(4.0, 7.0, vDepth));
  col = mix(col, vec3(0.15, 0.2, 0.33), smoothstep(6.5, 13.0, vDepth) * 0.42 + 0.04);
  // (fix round 2) a crisp edge one pixel wide for the alpha to coverage (no stair steps from a soft ramp)
  float aa = clamp((tx.a - 0.45 - 0.12 * inner) / max(fwidth(tx.a), 1e-3) + 0.5, 0.0, 1.0);
  fragColor = vec4(col, aa);
}`;

export function createTree(THREE, { S2W, W2S, uniforms, bark, barkN, barkH, barkHeight, leaf }) {
  // the canopy's seeded random; v11j's additions draw from their own (rngNow switched while they grow), so
  // the original tree, its leaves and their tones come out exactly as before
  const R0 = rng(3838);
  let rngNow = R0;
  const R = () => rngNow();
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const P = (q) => V3(S2W(q[0], q[1], q[2]));

  // ---------------------------------------------------------------- the skeleton → branch records
  // a branch: { curve, radius(s) , length, level, w0 (vec3 weights at its base), ph (vec3), moss }
  const branches = [];
  function makeBranch(points, radii, level, w0, ph, opts = {}) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const length = curve.getLength();
    const b = { curve, radii, length, level, w0, ph, ...opts };
    branches.push(b);
    return b;
  }
  const radiusAt = (b, t) => {
    const n = b.radii.length - 1, x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x));
    return lerp(b.radii[i], b.radii[i + 1], x - i);
  };
  // bend weight of a branch at t: how far out along it (squared-ish), scaled by its level's give
  const GIVE = [0, 0.0045, 0.05, 0.11];
  const weightAt = (b, t) => {
    const w = b.w0.slice();
    if (b.rigid) return w;
    if (b.level >= 1) w[b.level - 1] += Math.pow(clamp(t, 0, 1), 1.6) * Math.pow(b.length, 1.5) * GIVE[b.level];
    return w;
  };

  const trunk = makeBranch(TRUNK.map(P), TRUNK.map((q) => q[3]), 0, [0, 0, 0], [0, 0, 0], { trunk: true });
  // the parameter on a branch closest to a point (for growing a limb out of its parent's axis)
  const closestT = (b, p) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 120; i++) { const d = b.curve.getPointAt(i / 120).distanceToSquared(p); if (d < bd) { bd = d; best = i / 120; } }
    return best;
  };
  const limbs = [];
  for (const L of LIMBS) {
    // old limbs bend at elbows: seeded kinks at the interior points (the same tree every visit)
    const pts = L.pts.map((q, i) => (i === 0 || i === L.pts.length - 1 ? P(q) : P([q[0] + (R() - 0.5) * 0.022, q[1] + (R() - 0.5) * 0.026, q[2] + (R() - 0.5) * 0.45])));
    const radii = L.pts.map((q) => q[3]);
    const parent = L.parent != null ? limbs[L.parent] : trunk;
    // fix round 1: the limb grows OUT of its parent: its first point is on the parent's axis, a little up
    // the parent from where it shows, with a swollen collar that the tube tapers from (no hard seam)
    const at = closestT(parent, pts[0]);
    const pr = radiusAt(parent, at);
    // (the axis point is pushed back from the eye so the collar's start stays inside the parent)
    const axis = parent.curve.getPointAt(Math.max(0, at - 0.012));
    axis.z -= pr * 0.25;
    pts.unshift(axis);
    // (fix round 2: a gentler collar: the great limb no longer bulges into a slab where it leaves the trunk)
    radii.unshift(Math.min(pr * 0.55, radii[0] * 1.18));
    radii[1] = Math.min(pr * 0.8, radii[1] * 1.1);
    const w0 = L.parent != null ? weightAt(parent, at) : [0, 0, 0];
    const b = makeBranch(pts, radii, 1, w0, [R() * 6.28, 0, 0], { def: L, rigid: !!L.rigid, root: !!L.rigid, collar: 1 / (L.pts.length) });
    if (L.parent != null) b.level = 2;
    limbs.push(b);
  }
  // the big limbs as seen (design u·aspect, v; projected radius): branches are never grown across them
  const ASP = 16 / 9;
  const seen = (p) => { const s = W2S(p.x, p.y, p.z); return [s.u * ASP, s.v, s.d]; };
  const bigs = [trunk, ...limbs.filter((l) => !l.root && l.radii[1] > 0.1)].map((b) => {
    const poly = [];
    for (let i = 0; i <= 48; i++) { const t = i / 48, q = seen(b.curve.getPointAt(t)); poly.push([q[0], q[1], (radiusAt(b, t) / q[2]) / (2 * 0.4663), q[2]]); }
    return { b, poly };
  });
  const segX = (a, b, c, d) => {
    const d1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    const d3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
    const d4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
    return d1 * d2 < 0 && d3 * d4 < 0;
  };
  /** does a branch through these points (3D) pass THROUGH a big limb other than its own: crossing it, as
   *  seen, at about the same depth (a branch well in front of or behind a limb just overlaps it, as in any
   *  tree; one at its depth would pierce it) */
  const MOON_S = [0.884 * ASP, 0.152];
  function crossesBig(points, own) {
    const q = points.map(seen);
    // nothing hangs over the moon
    for (const p of q) if ((p[0] - MOON_S[0]) ** 2 + (p[1] - MOON_S[1]) ** 2 < 0.085 ** 2) return true;
    for (const { b, poly } of bigs) {
      if (b === own) continue;
      for (let i = 1; i < q.length; i++) for (let j = 1; j < poly.length; j++) {
        if (segX(q[i - 1], q[i], poly[j - 1], poly[j]) && Math.abs((q[i][2] + q[i - 1][2]) - (poly[j][3] + poly[j - 1][3])) * 0.5 < 1.1) return true;
      }
      // or hangs inside its silhouette at its depth (beyond its own first quarter)
      for (let i = Math.ceil(q.length * 0.25); i < q.length; i++) for (const s of poly) {
        if ((q[i][0] - s[0]) ** 2 + (q[i][1] - s[1]) ** 2 < (s[2] * 1.1) ** 2 && Math.abs(q[i][2] - s[3]) < 1.1) return true;
      }
    }
    return false;
  }
  // branches (level 2) along the limbs, twigs (level 3) along the branches
  const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function perp(tan) {
    const a = new THREE.Vector3().crossVectors(tan, up);
    if (a.lengthSq() < 1e-4) a.set(1, 0, 0);
    a.normalize();
    const b = new THREE.Vector3().crossVectors(tan, a).normalize();
    return [a, b];
  }
  const leafSpots = [];           // { twig, spray }
  // (fix round 2) nothing within this distance of the moon (design u * aspect, v): no twig or leaf crowds it
  const nearMoon = (p, r) => { const q = seen(p); return (q[0] - MOON_S[0]) ** 2 + (q[1] - MOON_S[1]) ** 2 < r * r; };
  function tipTwig(br, spray) {
    const p = br.curve.getPointAt(1), tan = br.curve.getTangentAt(1);
    const L = 0.3;
    const p2 = p.clone().addScaledVector(tan, L).addScaledVector(up, -0.03);
    if (nearMoon(p2, 0.095)) return;
    const tw = makeBranch([p.clone().addScaledVector(tan, -0.05), p.clone().addScaledVector(tan, L * 0.5), p2], [0.0022, 0.0016, 0.0011], 3, weightAt(br, 1), [br.ph[0], br.ph[1], R() * 6.28]);
    leafSpots.push({ twig: tw, spray });
  }
  function growTwigs(br, count, lenR, droop, spray) {
    for (let k = 0; k < count; k++) {
      const t = lerp(0.16, 0.99, (k + R() * 0.8) / count);
      const p = br.curve.getPointAt(t), tan = br.curve.getTangentAt(t);
      const [a, b] = perp(tan);
      const ang = R() * Math.PI * 2;
      const out = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
      const dir = out.multiplyScalar(0.8).addScaledVector(tan, 0.75).addScaledVector(up, -0.35 * droop).normalize();
      const L = lerp(lenR[0], lenR[1], R());
      // a twig bends as it goes (alternate growth): a small sideways kink at its middle
      const p1 = p.clone().addScaledVector(dir, L * 0.5).addScaledVector(a, (R() - 0.5) * 0.12 * L);
      const p2 = p.clone().addScaledVector(dir, L).addScaledVector(up, -0.06 * droop * L + 0.04 * L);
      const r0 = Math.min(radiusAt(br, t) * 0.55, 0.0085);
      if (nearMoon(p2, 0.095)) continue;
      const tw = makeBranch([p, p1, p2], [r0, r0 * 0.55, 0.0012], 3, weightAt(br, t), [br.ph[0], br.ph[1], R() * 6.28]);
      leafSpots.push({ twig: tw, spray });
    }
  }
  let sprayN = 0;
  for (const limb of limbs) {
    const L = limb.def;
    const n = L.branches;
    for (let k = 0; k < n; k++) {
      const t = lerp(L.from || 0.16, 0.97, (k + 0.2 + R() * 0.6) / n);
      const p = limb.curve.getPointAt(t), tan = limb.curve.getTangentAt(t);
      const [a, b] = perp(tan);
      let pts = null, len = 0;
      // fix round 1: try a few directions; a branch that would cross a big limb (as seen) is not grown
      for (let tries = 0; tries < 9 && !pts; tries++) {
        // hang down and out, either side of the limb, a little toward or away from the eye (the upper limb's
        // branches rise and reach out instead, so they never hang across the great limb below)
        const side = R() < 0.5 ? -1 : 1;
        const out = a.clone().multiplyScalar(side * (0.6 + 0.4 * R())).addScaledVector(b, (R() - 0.5) * 1.2);
        // (fix round 2: the downward lean capped: branches reach out and arc over, none hangs straight down)
        const dir = out.addScaledVector(tan, 0.7 + 0.6 * R()).addScaledVector(up, L.up ? 0.35 + 0.4 * R() : -0.38 * Math.min(1, L.droop) + (R() - 0.3) * 0.4).normalize();
        len = lerp(1.0, 2.3, R()) * (1.15 - 0.35 * t) * (L.reach || 1);
        const lat = a.clone().multiplyScalar(side);
        // a branch arcs: out along dir, sagging under its leaves, the tip lifting; elbows sideways
        const p1 = p.clone().addScaledVector(dir, len * 0.33).addScaledVector(lat, (R() - 0.5) * 0.18 * len);
        const p2 = p1.clone().addScaledVector(dir, len * 0.35).addScaledVector(up, -0.22 * L.droop * len).addScaledVector(lat, (R() - 0.5) * 0.22 * len);
        const p3 = p2.clone().addScaledVector(dir, len * 0.32).addScaledVector(up, 0.1 * len);
        const cand = [p, p1, p2, p3];
        if (!crossesBig(cand, limb)) pts = cand;
      }
      if (!pts) continue;
      const lr = radiusAt(limb, t);
      const r0 = Math.min(lr * 0.5, L.fine ? 0.045 : 0.07);
      // the branch starts inside its limb with a small collar
      const br = makeBranch(pts, [Math.min(lr * 0.85, r0 * 1.5), r0 * 0.62, r0 * 0.34, 0.0016], 2, weightAt(limb, t), [limb.ph[0], R() * 6.28, 0]);
      growTwigs(br, Math.max(3, Math.round(lerp(7, 12, R()) * (len / 1.6) * (L.twig || 1))), [0.2, 0.46], L.droop, sprayN++);
      // (fix round 2) the branch's own end goes on as a leafy twig along it: no bare needle past the leaves
      tipTwig(br, sprayN - 1);
    }
    // the limb's own tip is clothed in twigs (no bare end)
    if (!limb.root) growTwigs({ curve: { getPointAt: (t) => limb.curve.getPointAt(0.86 + 0.14 * t), getTangentAt: (t) => limb.curve.getTangentAt(0.86 + 0.14 * t) }, radii: [0.02, 0.01], ph: limb.ph, w0: weightAt(limb, 0.93), level: 2, length: 1, rigid: false }, 5, [0.2, 0.4], L.droop, sprayN++);
  }

  // ---------------------------------------------------------------- tubes
  const pos = [], nrm = [], tanA = [], uvs = [], wA = [], phA = [], surf = [], occ = [], idx = [];
  const nrmv = new THREE.Vector3();
  function noise1(x) { return Math.sin(x * 1.7 + 1.3) * 0.5 + Math.sin(x * 3.1 + 0.4) * 0.3 + Math.sin(x * 7.3 + 2.2) * 0.2; }
  // the bark's height map on the CPU (bark-h.webp R): the trunk and the great limbs are pushed out by it, so
  // their silhouettes carry the furrows and ridges, not only their shading
  const HB = barkHeight;
  const heightTex = (u, v) => {
    if (!HB) return 0.5;
    // (v11j: v counted from the image's bottom, as the GPU samples it: the ridges in the silhouette are the
    // ridges in the shading)
    const x = ((u % 1) + 1) % 1 * HB.w, y = (1 - (((v % 1) + 1) % 1)) * HB.h;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (xx, yy) => HB.data[((((yy + HB.h) % HB.h) * HB.w) + (xx % HB.w)) * 4] / 255;
    return lerp(lerp(at(x0, y0), at(x0 + 1, y0), fx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
  };
  function noise2(x, y) { return Math.sin(x * 1.3 + y * 0.7 + 1.1) * 0.45 + Math.sin(x * 2.9 - y * 1.6 + 0.3) * 0.3 + Math.sin(x * 6.1 + y * 3.3 + 2.2) * 0.25; }
  // v11j: a slow field in world space (seamless around a branch): the moss, the lichen, the two bark samples
  function noise3(x, y, z, f) {
    return Math.sin((x * 1.3 + y * 0.7 + z * 0.4) * f + 1.1) * 0.45 + Math.sin((-x * 0.8 + y * 1.9 + z * 1.1) * f + 0.3) * 0.3 + Math.sin((x * 2.3 - y * 1.1 + z * 2.7) * f + 2.2) * 0.25;
  }
  const smooth = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  // one bark tile is 1.7 m around x 3.4 m along (the scan's plates a hand wide, 38's ridges, not pinstripes);
  // the shader blends it with a second sample at this offset under the slow mask (aSurf.w), by height
  const TU = 1.7, TV = 3.4, OFS = [0.5, 0.37];
  const heightAt = (uu, vv, wm) => {
    const hA = heightTex(uu, vv), hB = heightTex(uu + OFS[0], vv + OFS[1]);
    return lerp(hA, hB, smooth(-0.12, 0.12, (wm - 0.5) * 4.0 + (hB - hA) * 0.6));
  };
  const wmAt = (x, y, z) => clamp(0.5 + 0.6 * noise3(x, y, z, 0.9), 0, 1);
  const K_MOON = new THREE.Vector3(0.72, 0.55, 0.42).normalize();     // the bark shader's moon light
  const EYE = new THREE.Vector3(0, 1, 0);
  /** a ring vertex of a tube: the radius there (with the trunk's bulges, buttresses and the bark's relief) */
  function ringR(b, t, th, s, c, r, uu, vv, wm) {
    let rr = r;
    if (b.trunk) {
      // an old trunk: broad bulges and burls, ridges that twist slowly up it, buttress roots at the foot
      rr *= 1 + 0.1 * noise2(th * 1.6 + s * 0.12, s * 0.45) + 0.05 * Math.sin(th * 5 + s * 0.42) + 0.035 * noise1(th * 3 + s * 0.6);
      // fix round 1: the foot flares into buttress roots where the trunk meets the ground (by height, so
      // the flare is in view above the meadow, not buried below the frame)
      const foot = clamp(1 - (c.y - 0.05) / 1.9, 0, 1);
      rr *= 1 + 0.75 * foot * foot * Math.pow(Math.max(0, Math.cos(th * 2.5 + 0.6)), 2.5) + 0.32 * foot * foot;
    } else if (b.level === 1) {
      rr *= 1 + 0.07 * noise2(th * 1.3 + s * 0.4, s * 0.9) + 0.04 * Math.sin(th * 4 + s * 0.9);
    }
    if (b.trunk || b.level === 1) rr += (heightAt(uu, vv, wm) - 0.5) * Math.min(0.13, 0.2 * r);
    return rr;
  }
  const TRUNK_SEGS = 150, TRUNK_RADIAL = 84;
  const trunkFrames = trunk.curve.computeFrenetFrames(TRUNK_SEGS, false);
  const trunkAround = Math.max(1, Math.round((2 * Math.PI * radiusAt(trunk, 0)) / TU));
  /** a point on the trunk's surface (ring i of its 150, angle th): { p, n, t } */
  function trunkSurf(i, th) {
    const t = i / TRUNK_SEGS, c = trunk.curve.getPointAt(t), s = trunk.length * t;
    const N0 = trunkFrames.normals[i], B0 = trunkFrames.binormals[i];
    const cs = Math.cos(th), sn = Math.sin(th);
    const n = new THREE.Vector3(N0.x * cs + B0.x * sn, N0.y * cs + B0.y * sn, N0.z * cs + B0.z * sn).normalize();
    const r = radiusAt(trunk, t);
    const q = c.clone().addScaledVector(n, r);
    const rr = ringR(trunk, t, th, s, c, r, (th / (Math.PI * 2)) * trunkAround, s / TV, wmAt(q.x, q.y, q.z));
    return { p: c.clone().addScaledVector(n, rr), n, t, c };
  }

  // ---------------------------------------------------------------- v11j: leaves around the gap (Part J)
  rngNow = rng(4711);
  const down = new THREE.Vector3(0, -1, 0);
  const limbA = limbs[0];
  // (a) slender sprays drooping from the great limb into the gap. (Part P/Q: "isn't this still parallel
  // leaves?") Each is placed by hand on the limb (a pair close together, then a gap) and leans its own way
  // off the vertical as seen (25 to 50 degrees, left or right, a little toward or away from the eye), bends
  // as it goes (its tip turning further or back), some are short tufts, and one pair leans into each other so
  // they cross: drooping twigs, not a curtain. Shorter toward the cumulus so the sky shows through.
  // [place on the limb, lean (deg, + to the right as seen), length factor, bend (+ tip turns right)]
  const HANG = [[0.07, -30, 1.0, 0.35], [0.1, 42, 0.42, 0.0], [0.18, 20, 0.95, -0.55], [0.265, 44, 0.9, 0.15],
    [0.3, -36, 0.85, 0.3], [0.36, 30, 0.38, 0.0], [0.415, -24, 0.75, -0.4], [0.45, 48, 0.55, 0.3]];
  const XR = new THREE.Vector3(1, 0, 0);                   // the screen's right, in the world (the view looks down -z)
  for (const [t0, leanDeg, lf, bend] of HANG) {
    const t = t0 + (R() - 0.5) * 0.012;
    const p0 = limbA.curve.getPointAt(t), tan = limbA.curve.getTangentAt(t);
    const lr = radiusAt(limbA, t);
    const toEye = EYE.clone().sub(p0).setY(0).normalize();
    const along = tan.clone().setY(0).normalize();
    const a = (leanDeg + (R() - 0.5) * 8) * Math.PI / 180;
    const dz = (R() - 0.5) * 0.5;
    const hd = down.clone().multiplyScalar(Math.cos(a)).addScaledVector(XR, Math.sin(a)).addScaledVector(toEye, dz).normalize();
    const hd2 = hd.clone().addScaledVector(XR, bend).addScaledVector(up, Math.abs(bend) * 0.15).normalize();
    const hdm = hd.clone().add(hd2).normalize();
    const base = p0.clone().addScaledVector(down, lr * 0.45).addScaledVector(toEye, (R() < 0.6 ? 1 : -1) * lr * 0.3);
    let len = lerp(1.7, 1.0, (t - 0.06) / 0.4) * lf * lerp(0.9, 1.1, R());
    let pts = null;
    for (let tries = 0; tries < 8; tries++) {
      const p1 = base.clone().addScaledVector(hd, len * 0.3).addScaledVector(along, len * 0.06);
      const p2 = p1.clone().addScaledVector(hdm, len * 0.35);
      const p3 = p2.clone().addScaledVector(hd2, len * 0.35);
      pts = [p0.clone().addScaledVector(down, lr * 0.15), base, p1, p2, p3];
      const q = seen(p3), u = q[0] / ASP, v = q[1];
      const vMax = lerp(0.52, 0.3, clamp((u - 0.17) / 0.28, 0, 1));
      if (v <= vMax && !nearMoon(p3, 0.12)) break;
      len *= 0.86;
    }
    const r0 = Math.min(lr * 0.25, 0.028) * lerp(0.7, 1.1, R());
    const br = makeBranch(pts, [r0 * 1.6, r0, r0 * 0.6, r0 * 0.32, 0.0016], 2, weightAt(limbA, t), [limbA.ph[0], R() * 6.28, 0]);
    // its twigs reach out from it more than they hang (no vertical lines of leaves)
    growTwigs(br, Math.max(3, Math.round(lerp(5, 8, R()) * (len / 1.5))), [0.16, 0.4], lerp(0.45, 0.85, R()), sprayN++);
    tipTwig(br, sprayN - 1);
  }
  // (b) leaf clusters along the limb: short leafy shoots straight out of its bark, mostly on its underside and
  // its near face (seen against the sky), two shoots to a cluster
  const CLUS = 9;
  for (let k = 0; k < CLUS; k++) {
    const t0 = lerp(0.05, 0.72, (k + 0.2 + R() * 0.6) / CLUS);
    const spray = sprayN++;
    for (let m = 0; m < 2; m++) {
      const t = t0 + (R() - 0.5) * 0.03;
      const p = limbA.curve.getPointAt(t), tan = limbA.curve.getTangentAt(t), lr = radiusAt(limbA, t);
      const toEye = EYE.clone().sub(p).normalize();
      const radial = down.clone().multiplyScalar(0.4 + 0.6 * R()).addScaledVector(toEye, 0.3 + 0.7 * R()).addScaledVector(up, (R() - 0.6) * 0.8);
      radial.addScaledVector(tan, -radial.dot(tan)).normalize();
      const q0 = p.clone().addScaledVector(radial, lr * 0.85);
      const L = lerp(0.24, 0.48, R());
      const dir = radial.clone().multiplyScalar(0.8).addScaledVector(tan, 0.5 + 0.4 * R()).addScaledVector(down, 0.2).normalize();
      const [a] = perp(dir);
      const q1 = q0.clone().addScaledVector(dir, L * 0.5).addScaledVector(a, (R() - 0.5) * 0.1 * L);
      const q2 = q0.clone().addScaledVector(dir, L).addScaledVector(down, 0.08 * L);
      if (nearMoon(q2, 0.12)) continue;
      const w = weightAt(limbA, t); w[2] += 0.015;
      const tw = makeBranch([p.clone().addScaledVector(radial, lr * 0.6), q1, q2], [0.007, 0.004, 0.0012], 3, w, [limbA.ph[0], R() * 6.28, R() * 6.28]);
      leafSpots.push({ twig: tw, spray });
    }
  }
  // (c) epicormic growth on the trunk: an old oak puts out leafy shoots all over its face; clusters of one to
  // four twigs (some of them small-leaved), more of them low and on the flank toward the gap, so the bark is
  // half hidden behind leaves (Part L: "I don't want to see that much of the bark")
  const trunkRing = (y) => { let best = 0, bd = Infinity; for (let i = 0; i <= TRUNK_SEGS; i++) { const d = Math.abs(trunk.curve.getPointAt(i / TRUNK_SEGS).y - y); if (d < bd) { bd = d; best = i; } } return best; };
  /** the angle on the trunk whose face looks most at the eye at ring i, offset by off (rad) */
  const facing = (i, off) => {
    let best = 0, bd = -Infinity;
    for (let j = 0; j < 48; j++) { const th = (j / 48) * Math.PI * 2, sp = trunkSurf(i, th); const d = sp.n.dot(EYE.clone().sub(sp.p).normalize()); if (d > bd) { bd = d; best = th; } }
    return best + off;
  };
  // [height (m), angle off the face (rad, + toward the gap), twigs, small-leaved]
  const SPRIGS = [[0.55, 0.5, 3, 0], [1.05, 0.95, 3, 0], [1.7, 1.1, 2, 1], [2.3, 0.75, 2, 0], [2.9, 1.15, 3, 0], [3.6, 0.9, 2, 1], [1.35, -0.35, 3, 0], [0.75, -0.9, 2, 1],
    [0.35, -0.2, 4, 1], [0.9, 0.2, 3, 0], [1.6, -0.75, 3, 0], [2.0, 0.25, 3, 1], [2.6, -0.4, 2, 0], [3.2, 0.3, 3, 0], [3.9, -0.2, 2, 0], [4.4, 0.6, 3, 0], [4.9, 0.1, 2, 1], [2.25, -1.1, 2, 0], [1.2, 1.3, 2, 0]];
  for (const [y, off, n, small] of SPRIGS) {
    const i = trunkRing(y), sp = trunkSurf(i, facing(i, off + (R() - 0.5) * 0.2));
    const spray = sprayN++;
    for (let m = 0; m < n; m++) {
      const L = lerp(0.22, 0.55, R()) * (small ? 0.75 : 1);
      const dir = sp.n.clone().multiplyScalar(0.75).addScaledVector(up, 0.1 + 0.45 * R()).addScaledVector(perp(sp.n)[0], (R() - 0.5) * 1.2).normalize();
      const [a] = perp(dir);
      const q0 = sp.p.clone().addScaledVector(sp.n, -0.02).addScaledVector(up, (R() - 0.5) * 0.12);
      const q1 = q0.clone().addScaledVector(dir, L * 0.5).addScaledVector(a, (R() - 0.5) * 0.12 * L);
      const q2 = q0.clone().addScaledVector(dir, L).addScaledVector(down, (0.08 + 0.2 * R()) * L);
      const tw = makeBranch([q0, q1, q2], [0.006, 0.0035, 0.0012], 3, [0, 0, 0.012], [0, R() * 6.28, R() * 6.28]);
      leafSpots.push({ twig: tw, spray, small: !!small });
    }
  }
  // (c2) longer leafy shoots hanging in front of the trunk's upper face from its shoulder (they veil it)
  const VEIL = [[4.6, -0.15, 1.5], [4.2, 0.35, 1.2], [5.2, 0.05, 1.7], [3.7, -0.55, 1.0], [5.0, 0.7, 1.3]];
  for (const [y, off, len] of VEIL) {
    const i = trunkRing(y), sp = trunkSurf(i, facing(i, off));
    const toEye = EYE.clone().sub(sp.p).normalize();
    const o = sp.n.clone().multiplyScalar(0.6).addScaledVector(toEye, 0.5).normalize();
    const q0 = sp.p.clone().addScaledVector(sp.n, -0.03);
    const q1 = q0.clone().addScaledVector(o, len * 0.3).addScaledVector(up, len * 0.05);
    const q2 = q1.clone().addScaledVector(o, len * 0.15).addScaledVector(down, len * 0.35);
    const q3 = q2.clone().addScaledVector(o, len * 0.05).addScaledVector(down, len * 0.4).addScaledVector(perp(o)[0], (R() - 0.5) * 0.3 * len);
    const br = makeBranch([q0, q1, q2, q3], [0.016, 0.01, 0.006, 0.0016], 2, [0, 0.003, 0], [0, R() * 6.28, 0]);
    growTwigs(br, Math.round(lerp(6, 9, R()) * len), [0.16, 0.38], 1.2, sprayN++);
    tipTwig(br, sprayN - 1);
  }
  // (d) ivy climbing the trunk: thin stems wandering up its face, leaves held out on short petioles, their
  // blades turned outward (their own instanced mesh below: the ivy scans); thick at the foot, a few runners
  // high up the face
  const ivy = [];                                       // { p, dir, nrm, size, tile, ao, rnd }
  const IVY_STEMS = [[-0.75, 2.4], [-0.6, 1.9], [-0.35, 1.5], [-0.15, 2.2], [0.05, 2.9], [0.2, 1.4], [0.4, 1.8], [-1.0, 1.6], [-1.25, 1.2], [0.7, 1.1],
    [-0.45, 3.6], [0.15, 4.1], [-0.9, 3.1], [0.55, 3.0], [-0.25, 4.6]];
  const i0 = trunkRing(-0.25);
  for (const [off, top] of IVY_STEMS) {
    let th = facing(i0, off);
    const stem = [];
    const iTop = trunkRing(top * lerp(0.85, 1.1, R()));
    for (let i = i0; i <= iTop; i++) {
      th += (R() - 0.5) * 0.05 + Math.sin(i * 0.21 + off * 5) * 0.012;
      const sp = trunkSurf(i, th);
      stem.push(sp.p.clone().addScaledVector(sp.n, 0.01));
      // one to four leaves per ring step (~7 cm), alternate sides; fewer up the runners
      const hi = sp.p.y > 2.6;
      const nLeaves = hi ? (R() < 0.35 ? 2 : 1) : R() < 0.15 ? 4 : R() < 0.5 ? 3 : 2;
      const A = new THREE.Vector3().crossVectors(trunk.curve.getTangentAt(sp.t), sp.n).normalize();
      for (let m = 0; m < nLeaves; m++) {
        const sideS = (m % 2 ? 1 : -1) * (0.4 + 0.6 * R());
        const q = sp.p.clone().addScaledVector(sp.n, 0.015 + 0.03 * R()).addScaledVector(A, sideS * 0.05);
        const dir = A.clone().multiplyScalar(sideS * 0.7).addScaledVector(down, 0.15 + 0.5 * R()).addScaledVector(sp.n, 0.25 + 0.3 * R()).addScaledVector(up, 0.25 * R()).normalize();
        const nr = sp.n.clone().multiplyScalar(0.85).addScaledVector(up, 0.25 + 0.3 * R()).addScaledVector(A, (R() - 0.5) * 0.9).normalize();
        ivy.push({ p: q, dir, nrm: nr, size: lerp(0.07, 0.16, R() * R() * 0.6 + R() * 0.4) * (i > iTop - 3 ? 0.65 : 1), tile: Math.floor(R() * 5.999), ao: clamp(0.5 + 0.3 * R() + 0.2 * sp.n.dot(EYE.clone().sub(sp.p).normalize()), 0.3, 1), rnd: R() });
      }
    }
    if (stem.length >= 3) makeBranch(stem, [0.009, 0.007, 0.005, 0.003], 3, [0, 0, 0], [0, 0, 0], { rigid: true, ivy: true });
  }
  rngNow = R0;

  // ---------------------------------------------------------------- leaves
  const iPos = [], iDir = [], iNrm = [], iMisc = [], iW = [], iPh = [], iSh = [], sprayOf = [];
  // fix round 1: mostly the pointed hornbeam scans (row 0 and the last tile), now and then a rounder beech
  // one, each drawn at its own proportions (the tiles are 1:2; the beech leaves fill less of their height)
  // v11j (Part L: "too constant shaped"): each spray its own leaf size, each leaf its own size and aspect,
  // some turned edge-on to the eye, the small-leaved shoots on the rounder beech scans (a separate random,
  // so the canopy's leaves stay where they were)
  const POINTED = [0, 1, 2, 3, 4, 5, 15];
  const RV = rng(5150);
  const sprayScale = [];
  function addLeaf(p, dir, nrm, size, w, ph, spray, small) {
    const tile = small ? 6 + Math.floor(R() * 8.999) : R() < 0.8 ? POINTED[Math.floor(R() * POINTED.length)] : Math.floor(R() * 15.999);
    if (sprayScale[spray] == null) sprayScale[spray] = lerp(0.72, 1.3, RV());
    const sz = size * sprayScale[spray] * lerp(0.82, 1.18, RV()) * (small ? 0.5 : 1);
    if (RV() < 0.14) {                                     // edge-on: the blade's plane holds the line of sight
      tmp.set(-p.x, 1.0 - p.y, -p.z).normalize();
      const e = new THREE.Vector3().crossVectors(dir, tmp);
      if (e.lengthSq() > 1e-4) nrm = e.normalize();
    }
    iPos.push(p.x, p.y, p.z); iDir.push(dir.x, dir.y, dir.z); iNrm.push(nrm.x, nrm.y, nrm.z);
    iMisc.push(sz, sz * (tile < 8 || tile === 15 ? 0.5 : 0.44) * lerp(0.82, 1.2, RV()), tile, R());
    iW.push(w[0], w[1], w[2]); iPh.push(ph[0], ph[1], ph[2]);
    sprayOf.push(spray);
  }
  for (const { twig, spray, small } of leafSpots) {
    const n = Math.round(lerp(8, 13, R()) * (small ? 1.5 : 1));          // (fix round 2: a little fewer, a little larger)
    for (let k = 0; k < n; k++) {
      const t = k === n - 1 ? 1 : lerp(0.06, 0.97, (k + R() * 0.5) / n);
      const p = twig.curve.getPointAt(t), tan = twig.curve.getTangentAt(t);
      if (nearMoon(p, 0.085)) continue;
      const [a, b] = perp(tan);
      const side = k % 2 ? 1 : -1;
      const dir = (k === n - 1 ? tan.clone() : a.clone().multiplyScalar(side).addScaledVector(tan, 0.75))
        .addScaledVector(up, -0.25 - 0.3 * R()).addScaledVector(b, (R() - 0.5) * 0.6).normalize();
      // the face: mostly up (seen from below), tilted at random
      tmp.set(-p.x, 1.0 - p.y, -p.z).normalize();            // toward the eye: sprays read as silhouettes
      const nr = up.clone().multiplyScalar(0.8).addScaledVector(tmp, 0.7).addScaledVector(b, (R() - 0.5) * 1.2).addScaledVector(a, (R() - 0.5) * 1.2).normalize();
      const w = weightAt(twig, t);
      w[2] += 0.02 + 0.03 * R();
      // the tip leaf covers the twig's end (no bare pin)
      // (fix round 2: a little larger, so each leaf reads as a leaf, as 38 paints them)
      addLeaf(p, dir, nr, lerp(0.155, 0.245, R()) * (k === n - 1 ? 1.15 : 1), w, [twig.ph[0], twig.ph[1], twig.ph[2] + t * 2.0], spray, small);
    }
  }

  // ---------------------------------------------------------------- v11j (Part L): the light in the tree
  // A coarse light volume: the leaves and the big wood binned into 0.35 m cells. From every leaf and every
  // bark vertex the moon's light is marched toward the moon through it (how much reaches it past the leaves
  // and the limbs), and the sky's straight up (how much open sky it sees): inner and lower leaves, the limb's
  // underside, the joins and the foot fall into deep shade; the outer leaves and the faces turned to the moon
  // keep its light.
  const MOON_L = uniforms.uMoonDir.value.clone().normalize();
  const CELL = 0.35;
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < iPos.length; i += 3) { lo.min(tmp.set(iPos[i], iPos[i + 1], iPos[i + 2])); hi.max(tmp); }
  for (const b of branches) if (b.trunk || b.level === 1) for (let k = 0; k <= 20; k++) { const c = b.curve.getPointAt(k / 20); lo.min(c); hi.max(c); }
  lo.subScalar(1.5); hi.addScalar(1.5);
  const NX = Math.ceil((hi.x - lo.x) / CELL) + 1, NY = Math.ceil((hi.y - lo.y) / CELL) + 1, NZ = Math.ceil((hi.z - lo.z) / CELL) + 1;
  const dens = new Float32Array(NX * NY * NZ), wood = new Uint8Array(NX * NY * NZ);
  const cellOf = (x, y, z) => {
    const i = Math.floor((x - lo.x) / CELL), j = Math.floor((y - lo.y) / CELL), k = Math.floor((z - lo.z) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ ? -1 : (k * NY + j) * NX + i;
  };
  for (let i = 0; i < iPos.length; i += 3) { const c = cellOf(iPos[i], iPos[i + 1], iPos[i + 2]); if (c >= 0) dens[c] += 1; }
  for (const v of ivy) { const c = cellOf(v.p.x, v.p.y, v.p.z); if (c >= 0) dens[c] += 0.4; }
  // the trunk and the great limbs are solid
  for (const b of branches) {
    if (!(b.trunk || (b.level === 1 && !b.root))) continue;
    const n = Math.ceil(b.length / 0.12);
    for (let k = 0; k <= n; k++) {
      // (cells whose centre lies well inside the wood: the interpolation must not darken its own lit face)
      const t = k / n, c = b.curve.getPointAt(t), r = radiusAt(b, t) * (b.trunk ? 0.95 : 1) - CELL * 0.5;
      if (r <= 0.02) continue;
      const m = Math.ceil(r / CELL);
      for (let dz = -m; dz <= m; dz++) for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) {
        const x = c.x + dx * CELL, y = c.y + dy * CELL, z = c.z + dz * CELL;
        if ((x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2 > r * r) continue;
        const ci = cellOf(x, y, z); if (ci >= 0) wood[ci] = 1;
      }
    }
  }
  const woodAt = (x, y, z) => { const c = cellOf(x, y, z); return c >= 0 ? wood[c] : 0; };
  const densAt = (x, y, z) => {
    const fx = (x - lo.x) / CELL - 0.5, fy = (y - lo.y) / CELL - 0.5, fz = (z - lo.z) / CELL - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= NX - 1 || j >= NY - 1 || k >= NZ - 1) return 0;
    const ax = fx - i, ay = fy - j, az = fz - k, o = (k * NY + j) * NX + i, sy = NX, sz = NX * NY;
    const l00 = lerp(dens[o], dens[o + 1], ax), l10 = lerp(dens[o + sy], dens[o + sy + 1], ax);
    const l01 = lerp(dens[o + sz], dens[o + sz + 1], ax), l11 = lerp(dens[o + sz + sy], dens[o + sz + sy + 1], ax);
    return lerp(lerp(l00, l10, ay), lerp(l01, l11, ay), az);
  };
  /** light reaching p from direction d (exp of the leaves and wood on the way), from `start` metres out */
  const STEP = 0.3;
  // (the leaves let some light through: kLeaf per leaf in a cell per step; the wood none)
  const reach = (x, y, z, d, start, steps, kLeaf = 0.035) => {
    let tau = 0;
    for (let k = 0; k < steps; k++) { const s = start + k * STEP, X = x + d.x * s, Y = y + d.y * s, Z = z + d.z * s; tau += densAt(X, Y, Z) * kLeaf + woodAt(X, Y, Z) * 2.4; }
    return Math.exp(-tau);
  };
  // the foot of everything is darker (the meadow's grass and the trunk's own bulk around it)
  const footShade = (y) => lerp(0.3, 1, smooth(-0.35, 1.6, y));
  // the leaves' shading: their spray (as before), the canopy around them (the sky they see), the moon on them
  {
    const nS = sprayN, cx = new Float32Array(nS * 4);
    const N = iPos.length / 3;
    for (let i = 0; i < N; i++) { const sp = sprayOf[i] * 4; cx[sp] += iPos[i * 3]; cx[sp + 1] += iPos[i * 3 + 1]; cx[sp + 2] += iPos[i * 3 + 2]; cx[sp + 3] += 1; }
    const rad = new Float32Array(nS), tone = new Float32Array(nS);
    for (let k = 0; k < nS; k++) { const c = cx[k * 4 + 3] || 1; cx[k * 4] /= c; cx[k * 4 + 1] /= c; cx[k * 4 + 2] /= c; tone[k] = R(); }
    for (let i = 0; i < N; i++) { const sp = sprayOf[i]; rad[sp] = Math.max(rad[sp], Math.hypot(iPos[i * 3] - cx[sp * 4], iPos[i * 3 + 1] - cx[sp * 4 + 1], iPos[i * 3 + 2] - cx[sp * 4 + 2])); }
    const o = new THREE.Vector3(), eye = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const sp = sprayOf[i];
      const x = iPos[i * 3], y = iPos[i * 3 + 1], z = iPos[i * 3 + 2];
      o.set(x - cx[sp * 4], y - cx[sp * 4 + 1], z - cx[sp * 4 + 2]);
      const r = o.length() / Math.max(0.05, rad[sp]);
      eye.set(-x, 1.0 - y, -z).normalize();
      const toEye = o.lengthSq() > 1e-6 ? o.clone().normalize().dot(eye) : 0;
      const aoS = clamp(0.38 + 0.5 * r + 0.2 * toEye + 0.15 * (o.y / Math.max(0.05, rad[sp])), 0.3, 1);
      const sky = reach(x, y, z, up, 0.25, 10);
      const moon = reach(x, y, z, MOON_L, 0.25, 14);
      iSh.push(aoS * (0.5 + 0.5 * sky) * footShade(y), tone[sp], moon);
    }
  }


  function tube(b) {
    const radial = b.trunk ? TRUNK_RADIAL : b.level === 1 ? 26 : b.level === 2 ? 7 : 4;
    const segs = b.trunk ? TRUNK_SEGS : Math.max(3, Math.round(b.length * (b.level === 1 ? 14 : b.level === 2 ? 5 : b.ivy ? 14 : 6)));
    const frames = b.trunk ? trunkFrames : b.curve.computeFrenetFrames(segs, false);
    const base = pos.length / 3;
    const around = b.trunk ? trunkAround : Math.max(1, Math.round((2 * Math.PI * radiusAt(b, 0)) / TU));
    let s = 0;
    const q = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = b.curve.getPointAt(t);
      const T = b.curve.getTangentAt(t);
      if (i > 0) s += b.length / segs;
      const N0 = frames.normals[i], B0 = frames.binormals[i];
      const r = radiusAt(b, t);
      const w = weightAt(b, t);
      // (Part L) the small wood takes one light value per ring, from its axis
      const big = b.trunk || (b.level === 1 && !b.root);
      const ringSky = big ? 0 : reach(c.x, c.y, c.z, up, 0.2, 8) * footShade(c.y);
      const ringMoon = big ? 0 : reach(c.x, c.y, c.z, MOON_L, 0.2, 12);
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * Math.PI * 2;
        const uu = (j / radial) * around, vv = s / TV;
        const cs = Math.cos(th), sn = Math.sin(th);
        nrmv.set(N0.x * cs + B0.x * sn, N0.y * cs + B0.y * sn, N0.z * cs + B0.z * sn).normalize();
        q.copy(c).addScaledVector(nrmv, r);
        const wm = wmAt(q.x, q.y, q.z);
        const rr = ringR(b, t, th, s, c, r, uu, vv, wm);
        pos.push(c.x + nrmv.x * rr, c.y + nrmv.y * rr, c.z + nrmv.z * rr);
        nrm.push(nrmv.x, nrmv.y, nrmv.z);
        tanA.push(T.x, T.y, T.z);
        uvs.push(uu, vv);
        wA.push(w[0], w[1], w[2]);
        phA.push(b.ph[0], b.ph[1], b.ph[2]);
        // v11j: moss on the moon-facing and upper faces, in patches, thick on the root flare; lichen crusts
        // scattered (more up the trunk and on the limbs); the damp foot; the small branches lichen only
        const moonF = clamp(nrmv.dot(K_MOON), 0, 1), upF = clamp(nrmv.y, 0, 1);
        const nz = noise3(q.x, q.y, q.z, 1.4), nz2 = noise3(q.x + 3.1, q.y, q.z - 1.7, 3.3);
        const lc = 0.5 + 0.32 * noise3(q.x + 7.0, q.y - 2.0, q.z, 2.3) + 0.15 * moonF;
        let mo = 0, li = 0.35, dm = 0;
        if (b.trunk) {
          const low = clamp(1 - (q.y + 0.1) / 1.5, 0, 1);
          mo = 0.08 + 0.42 * moonF + 0.3 * upF + 0.45 * nz + 0.16 * nz2 + 0.45 * low;
          li = lc + 0.12 * clamp((q.y - 1.0) / 3, 0, 1) - 0.25 * low;
          dm = Math.pow(clamp(1 - (q.y + 0.15) / 1.7, 0, 1), 1.3) * 0.9;
        } else if (b.root) {
          mo = 0.62 + 0.25 * nz + 0.2 * upF; li = lc - 0.2; dm = 0.55;
        } else if (b.ivy) {
          mo = 0; li = 0; dm = 0.4;
        } else if (b.level === 1) {
          mo = 0.08 + 0.55 * upF + 0.22 * moonF + 0.3 * nz + 0.12 * nz2 + 0.3 * clamp(1 - t / (2.5 * (b.collar || 0)), 0, 1);
          li = lc + 0.1;
        } else {
          li = 0.45 + 0.3 * nz2;
        }
        // (Part L) grime: dark streaks run down the bark from the limbs (rain water), varying along the trunk
        if (b.trunk || b.level === 1) dm = Math.max(dm, 0.55 * smooth(0.25, 0.85, noise3(q.x * 2.6, q.y * 0.22, q.z * 2.6, 1.0) * 0.5 + 0.5 * noise3(q.x * 5.1 + 2, q.y * 0.4, q.z * 5.1, 1.0)));
        surf.push(clamp(mo, 0, 1), clamp(li, 0, 1), dm, wm);
        if (big) {
          // the sky it sees (up and out along its face) and the moon reaching it, from just off the surface
          const ox = q.x + nrmv.x * 0.2, oy = q.y + nrmv.y * 0.2, oz = q.z + nrmv.z * 0.2;
          tmp.set(nrmv.x * 0.6, nrmv.y * 0.6 + 1, nrmv.z * 0.6).normalize();
          occ.push(reach(ox, oy, oz, tmp, 0.15, 10, 0.02) * footShade(q.y), reach(ox, oy, oz, MOON_L, 0.15, 14, 0.02));
        } else occ.push(ringSky, ringMoon);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
      const a = base + i * (radial + 1) + j, c = a + radial + 1;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
    seams.push([base, segs, radial]);
  }
  const seams = [];
  for (const b of branches) tube(b);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aTan', new THREE.Float32BufferAttribute(tanA, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(wA, 3));
  g.setAttribute('aPh', new THREE.Float32BufferAttribute(phA, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 4));
  g.setAttribute('aOcc', new THREE.Float32BufferAttribute(occ, 2));
  g.setIndex(idx);
  g.computeVertexNormals();          // the displaced surface's own normals (the furrows turn with it)
  {
    // the tubes' seams (first and last ring vertex share a place): one normal for both
    const N = g.attributes.normal;
    for (const [base, segs, radial] of seams) for (let i = 0; i <= segs; i++) {
      const a = base + i * (radial + 1), b = a + radial;
      const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
      N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
    }
    // (Part M) the rings wind so that computeVertexNormals points inward: turn them out (the moon's light,
    // the rim and the sky's fill read the form's real facing)
    for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  }
  const inc = (src) => src.replace('#include <tree_sway>', SWAY_GLSL);
  // v11j: the tree's own two extra textures (the moss photo, the ivy scans), loaded here; until the moss
  // arrives a flat moss colour stands in, the ivy shows once its atlas is in
  const own = [];
  const flatMoss = new THREE.DataTexture(new Uint8Array([74, 102, 26, 255]), 1, 1);
  flatMoss.needsUpdate = true; own.push(flatMoss);
  const loadOwn = (name, repeat, done) => new THREE.TextureLoader().load(new URL('../../assets/notes/' + name, import.meta.url).href, (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    own.push(t); done(t);
  }, undefined, () => { /* left out: the stand-in stays */ });
  const barkMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: inc(BARK_VS), fragmentShader: BARK_FS,
    uniforms: { ...uniforms, tBark: { value: bark }, tBarkN: { value: barkN }, tBarkH: { value: barkH }, tMoss: { value: flatMoss } }, side: THREE.DoubleSide, toneMapped: false,
  });
  loadOwn('bark-moss.webp', true, (t) => { barkMat.uniforms.tMoss.value = t; });
  const barkMesh = new THREE.Mesh(g, barkMat);
  barkMesh.frustumCulled = false;

  const lg = new THREE.InstancedBufferGeometry();
  {
    // a 3 x 3 grid card (x −0.5..0.5 across, y 0..1 along)
    const lp = [], li = [];
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) lp.push(i / 2 - 0.5, j / 2, 0);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; li.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setIndex(li);
  }
  lg.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(iPos), 3));
  lg.setAttribute('iDir', new THREE.InstancedBufferAttribute(new Float32Array(iDir), 3));
  lg.setAttribute('iNrm', new THREE.InstancedBufferAttribute(new Float32Array(iNrm), 3));
  lg.setAttribute('iMisc', new THREE.InstancedBufferAttribute(new Float32Array(iMisc), 4));
  lg.setAttribute('iW', new THREE.InstancedBufferAttribute(new Float32Array(iW), 3));
  lg.setAttribute('iPh', new THREE.InstancedBufferAttribute(new Float32Array(iPh), 3));
  lg.setAttribute('iSh', new THREE.InstancedBufferAttribute(new Float32Array(iSh), 3));
  lg.instanceCount = iPos.length / 3;
  // (Part Q) the pointer's push on the leaves: a damped spring in screen space, driven by how fast the cursor
  // moves (its glided place in the shared uPtr); it carries the leaves along the motion and lets them sway back
  // with a soft overshoot, settling over about two seconds. The anchor follows the cursor slowly (no snap).
  const TREE_POINTER = false;
  const uPush = { value: new THREE.Vector4(-9, -9, 0, 0) };
  const push = { lx: null, ly: null, dx: 0, dy: 0, vx: 0, vy: 0, last: 0 };
  function updatePush() {
    const P = uniforms.uPtr.value, now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - (push.last || now)) / 1000)); push.last = now;
    if (!(dt > 0)) return;
    const U = uPush.value;
    // (owner 2026-11-22: no cursor interaction with the plants and trees for now; flip to bring it back)
    if (!TREE_POINTER || P.x < -5) { U.set(-9, -9, 0, 0); push.lx = null; return; }
    // the pull: the cursor's recent motion, leaking away in ~0.35 s (a fast sweep builds more of it than a slow
    // drag, which leaks as it goes); the spring is drawn toward it
    const leak = Math.exp(-dt / 0.35);
    push.tx = (push.tx || 0) * leak; push.ty = (push.ty || 0) * leak;
    if (push.lx != null) { push.tx += (P.x - push.lx) * 1.5; push.ty += (P.y - push.ly) * 1.5; }
    const tl = Math.hypot(push.tx, push.ty);
    if (tl > 1.1) { push.tx *= 1.1 / tl; push.ty *= 1.1 / tl; }
    const tx = push.tx, ty = push.ty;
    push.lx = P.x; push.ly = P.y;
    if (U.x < -5) { U.x = P.x; U.y = P.y; }
    const fa = 1 - Math.exp(-dt / 0.5); U.x += (P.x - U.x) * fa; U.y += (P.y - U.y) * fa;
    // the spring: a period of about 1.4 s, lightly damped (a gentle overshoot, settled in 2 to 3 s)
    const w = (2 * Math.PI) / 1.4, z = 0.32;
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      push.vx += (-w * w * (push.dx - tx) - 2 * z * w * push.vx) * h; push.dx += push.vx * h;
      push.vy += (-w * w * (push.dy - ty) - 2 * z * w * push.vy) * h; push.dy += push.vy * h;
    }
    U.z = push.dx; U.w = push.dy;
  }
  const leafMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: inc(LEAF_VS), fragmentShader: LEAF_FS, defines: { GRID_C: '8.0', GRID_R: '2.0' },
    uniforms: { ...uniforms, tLeaf: { value: leaf }, uPush }, side: THREE.DoubleSide, toneMapped: false, alphaToCoverage: true,
  });
  const leafMesh = new THREE.Mesh(lg, leafMat);
  leafMesh.frustumCulled = false;

  // ---------------------------------------------------------------- v11j: the ivy's leaves (same card, same
  // shader, its own atlas: 4 x 2 square tiles, the petiole at the bottom; barely any wind)
  const ig = new THREE.InstancedBufferGeometry();
  ig.setAttribute('position', lg.attributes.position);
  ig.setIndex(lg.index);
  {
    const N = ivy.length, A = (k) => new Float32Array(N * k);
    const p = A(3), d = A(3), n = A(3), m = A(4), w = A(3), ph = A(3), sh = A(3);
    ivy.forEach((v, i) => {
      p.set([v.p.x, v.p.y, v.p.z], i * 3); d.set([v.dir.x, v.dir.y, v.dir.z], i * 3); n.set([v.nrm.x, v.nrm.y, v.nrm.z], i * 3);
      m.set([v.size, v.size, v.tile, v.rnd], i * 4);
      w.set([0, 0, 0.004 + 0.006 * v.rnd], i * 3); ph.set([0, 0, v.rnd * 6.28], i * 3);
      const ox = v.p.x + v.nrm.x * 0.08, oy = v.p.y + v.nrm.y * 0.08, oz = v.p.z + v.nrm.z * 0.08;
      sh.set([v.ao * (0.3 + 0.7 * reach(ox, oy, oz, up, 0.2, 10)) * footShade(v.p.y), 0.35 + 0.4 * v.rnd, reach(ox, oy, oz, MOON_L, 0.15, 14)], i * 3);
    });
    for (const [k, a, s] of [['iPos', p, 3], ['iDir', d, 3], ['iNrm', n, 3], ['iMisc', m, 4], ['iW', w, 3], ['iPh', ph, 3], ['iSh', sh, 3]]) ig.setAttribute(k, new THREE.InstancedBufferAttribute(a, s));
    ig.instanceCount = N;
  }
  const ivyMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: inc(LEAF_VS), fragmentShader: LEAF_FS, defines: { GRID_C: '4.0', GRID_R: '2.0', IVY: '' },
    uniforms: { ...uniforms, tLeaf: { value: flatMoss }, uPush }, side: THREE.DoubleSide, toneMapped: false, alphaToCoverage: true,
  });
  const ivyMesh = new THREE.Mesh(ig, ivyMat);
  ivyMesh.frustumCulled = false;
  ivyMesh.visible = false;
  loadOwn('leaf-ivy.webp', false, (t) => { ivyMat.uniforms.tLeaf.value = t; ivyMesh.visible = ivy.length > 0; });

  // (Part L budget) the leaves are drawn before the bark: the bark they cover is rejected by depth
  leafMesh.renderOrder = -2; ivyMesh.renderOrder = -1;
  const object = new THREE.Group();
  object.add(barkMesh, leafMesh, ivyMesh);
  return {
    object,
    leaves: lg.instanceCount + ig.instanceCount,
    tris: idx.length / 3 + (lg.instanceCount + ig.instanceCount) * 8,
    update() { updatePush(); /* everything else is in the shared uniforms */ },
    dispose() { g.dispose(); lg.dispose(); ig.dispose(); barkMat.dispose(); leafMat.dispose(); ivyMat.dispose(); for (const t of own) t.dispose(); },
  };
}
