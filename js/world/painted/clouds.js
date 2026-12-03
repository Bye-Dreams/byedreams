// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the clouds (js/world/painted/clouds.js, v11b, cove builder).
//  Real cloud photographs (Wikimedia Commons, CC BY-SA 4.0, credited in assets/CREDITS.md), keyed off their
//  blue sky by tools/cove_painted_clouds.py, as 2.5D cards far out in the sky (each a quad on the camera ray of
//  its place in the composition). The photo gives the SHAPE and the billow structure only; the light is 36's,
//  computed here: a crown is lit where the sky is open above it and toward the sunken sun on the right
//  (peach-rose), the body below it is lavender-blue, the base sinks into a deeper blue and the horizon haze.
//  Holes in a keyed body are closed from a blurred coverage; the rim takes its brightness from inside (no dark
//  scalloped outline).
//  Composition (36): a long connected band from behind the tree to the right edge — a low lit band leading in
//  from the left, the big cumulus right of centre, lit billows and a puff stepping down to its right, a brushed
//  high cloud at the upper right; two more groups of the same make wait off frame along the strip.
//  Motion: the WHOLE deck drifts right at one slow speed (plus a small bounded sway per card), so the spacing
//  never changes and the frame always holds a group (no empty sky after half an hour); a card wraps only far
//  off frame; inside each card a very slow warp lets the billows breathe. Never below the sea horizon.
//  Layer 1 too: index.js renders them alone into a small target the water mirrors.
//    createClouds(THREE) → Promise<{ group, items, update(t), dispose() }>
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { atDistance, FOCAL } from './layout.js';

const DIR = 'assets/cove-painted/clouds/';
const DIST = 9000;              // metres: every card sits this far out (the camera never moves: depth only sorts)
const STRIP = { left: -1000, length: 3500 };   // frame px: the deck's loop (wraps happen beyond x < -300 / > 1900)
const SPEED = 0.30;             // frame px / s, the whole deck (one loop ≈ 3.2 h)
const GROUP = 1167;             // frame px between the deck's three groups (STRIP.length / 3)

// frame px at t = 0 (x left, y top, w width; the height follows the image), flip, draw order, opacity, roll
// (36: a stepped cumulus — a tall tower on the left, billows stepping down to the right, a pink lead-in band
// from the tree, a brushed high cloud upper right and brushed wisps across the upper left and centre)
const G1 = [
  { name: 'anvil', x: 250, y: 96, w: 560, flip: 1, order: 0, fade: 0.34, high: 1, roll: -0.12, crop: [0.42, 1.0] },   // wisps, upper left
  { name: 'anvil', x: 700, y: 128, w: 520, order: 0, fade: 0.28, high: 1, roll: -0.2, crop: [0.36, 1.0] },             // wisps, centre
  { name: 'anvil', x: 1130, y: 128, w: 600, order: 1, fade: 0.78, high: 1 },                        // brushed cloud, upper right
  { name: 'band', x: 548, y: 300, w: 390, order: 2, fade: 0.9 },                                   // the lead-in band
  { name: 'tower2', x: 905, y: 286, w: 500, flip: 1, order: 3, fade: 0.95 },                       // the body stepping right
  { name: 'small', x: 790, y: 214, w: 380, flip: 1, order: 5, fade: 1.0 },                         // the tower
  { name: 'band', x: 1140, y: 358, w: 320, flip: 1, order: 4, fade: 0.95 },                        // billows stepping down
  { name: 'small', x: 1290, y: 372, w: 150, order: 6, fade: 0.9 },                                 // the last puff
];
const G2 = [
  { name: 'tower2', x: 1990, y: 250, w: 560, order: 4, fade: 1.0 },
  { name: 'band', x: 1740, y: 330, w: 330, order: 2, fade: 0.85 },
  { name: 'small', x: 2380, y: 300, w: 260, order: 5, fade: 0.9 },
  { name: 'anvil', x: 2250, y: 140, w: 560, flip: 1, order: 0, fade: 0.6, high: 1 },
];
const G3 = [
  { name: 'small', x: 800 - GROUP, y: 240, w: 330, order: 5, fade: 0.95 },
  { name: 'tower', x: 960 - GROUP, y: 300, w: 430, order: 4, fade: 0.95 },
  { name: 'band', x: 1190 - GROUP, y: 360, w: 360, flip: 1, order: 3, fade: 0.9 },
  { name: 'anvil', x: 600 - GROUP, y: 120, w: 560, order: 0, fade: 0.45, high: 1, roll: -0.1 },
];
// the photos' own luminance range (linear, 5th / 99th percentile inside the cloud): the light is read from it
const LRANGE = { tower: [0.083, 0.71], tower2: [0.05, 0.6], band: [0.056, 0.8], small: [0.054, 0.8], anvil: [0.056, 0.25] };
export const LAYERS = [...G1, ...G2, ...G3].map((L, i) => ({ ...L, seed: i * 13.7 }));

const VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap;
uniform float uTime, uSeed, uFade, uFlip, uHigh, uAspect;
uniform vec2 uLR, uCrop;
varying vec2 vUv;
varying vec3 vWorld;
${COMMON_GLSL}
vec3 srgbToLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec2 cuv = vec2(mix(uCrop.x, uCrop.y, mix(vUv.x, 1.0 - vUv.x, uFlip)), vUv.y);
  // evolution: a slow warp (billows swell and settle), stronger in the soft lower body than at the crowns
  float t = uTime * 0.012 + uSeed;
  vec2 w = vec2(vnoise(cuv * 3.0 + vec2(t, 0.0)) - 0.5, vnoise(cuv * 3.0 + vec2(0.0, t) + 7.3) - 0.5);
  vec2 w2 = vec2(vnoise(cuv * 9.0 - vec2(t * 1.7, 0.0)) - 0.5, vnoise(cuv * 9.0 + vec2(3.1, t * 1.7)) - 0.5);
  vec2 uv = cuv + (w * 0.006 + w2 * 0.0018) * (0.6 + 0.6 * (1.0 - cuv.y));
  vec4 c = texture2D(uMap, uv);
  vec4 cb = texture2D(uMap, uv, 2.5);                 // blurred: coverage and brightness without the rim fringe
  if (c.a < 0.15 && cb.a < 0.3) discard;              // the card's empty margins cost two taps, no more
  // coverage: the keyed alpha, holes closed from the blurred coverage, a soft but definite silhouette
  float a = max(sstep(0.34, 0.88, c.a), sstep(0.6, 0.9, cb.a) * sstep(0.18, 0.4, c.a));
  if (uHigh > 0.5) a = sstep(0.2, 0.95, c.a) * (0.6 + 0.4 * sstep(0.4, 0.9, cb.a));
  // the photo's hazy margins never show a straight border: an oval falloff from the card's centre
  vec2 oq = (vUv - vec2(0.5, 0.48)) * vec2(2.0, 2.2);
  float edge = sstep(1.15, 0.86, length(oq)) * sstep(0.0, 0.05, vUv.x) * sstep(1.0, 0.95, vUv.x) * sstep(1.0, 0.94, vUv.y) * sstep(0.0, 0.05, vUv.y);
  // brushed high cloud: its photo runs to the card's sides, so they feather out wide (no straight seam)
  if (uHigh > 0.5) edge *= sstep(0.0, 0.22, vUv.x) * sstep(1.0, 0.78, vUv.x) * sstep(0.0, 0.15, vUv.y) * sstep(1.0, 0.85, vUv.y);
  a *= uFade * edge;
  a *= sstep(0.0005, 0.02, d.y);                      // never below the horizon
  if (a < 0.003) discard;
  // THE LIGHT IS THE PHOTO'S: a real cumulus is lit by a real sun, so its own luminance (sunlit bulges, shadowed
  // folds, the dark underside) drives a gradient map into 36's blue-hour colours. On top of it, two broad terms:
  // the upper part of the mass is warmer (the last sun reaches only the crowns), the lower part sinks to blue.
  vec3 cl = srgbToLin(c.rgb), cbl = srgbToLin(cb.rgb);
  float L = mix(luma(cbl), luma(cl), sstep(0.35, 0.8, c.a));
  float Ln = clamp((L - uLR.x) / (uLR.y - uLR.x), 0.0, 1.0);
  Ln = pow(Ln, 0.85);
  // broad openness above (lod 5: a whole-lobe scale, never a rim band)
  float above = texture2D(uMap, uv + vec2((uFlip > 0.5 ? -1.0 : 1.0) * 0.04, 0.16 * uAspect), 5.0).a;
  float hb = sstep(0.18, 0.92, cuv.y + 0.25 * (1.0 - above));
  float lv = Ln * (0.42 + 0.62 * hb) + 0.06 * hb - 0.08;
  vec3 cShadow = vec3(0.070, 0.082, 0.190);
  vec3 cBody = vec3(0.150, 0.155, 0.300);
  vec3 cLit = vec3(0.380, 0.265, 0.360);    // rose-lavender sides
  vec3 cCrown = vec3(0.720, 0.440, 0.430);  // peach-rose crowns
  vec3 cHi = vec3(0.820, 0.620, 0.580);     // the brightest sunlit tops
  vec3 col = mix(cShadow, cBody, sstep(0.0, 0.32, lv));
  col = mix(col, cLit, sstep(0.26, 0.55, lv));
  col = mix(col, cCrown, sstep(0.5, 0.78, lv) * (0.45 + 0.55 * hb));
  col = mix(col, cHi, sstep(0.82, 1.05, lv) * hb);
  // a high, thin cloud is fainter and greyer, its brushed lower edge only warmed
  if (uHigh > 0.5) {
    col = mix(vec3(0.115, 0.13, 0.27), vec3(0.25, 0.225, 0.34), sstep(0.1, 0.9, Ln)) + vec3(0.05, 0.02, 0.02) * sstep(0.5, 1.0, Ln);
  }
  // shaded bodies stay a little above the sky behind them (36: lavender-blue bases)
  vec3 sky = skyBase(d);
  col = max(col, sky * 1.06);
  // the hazy underside of a photo melts away irregularly (no straight faded base)
  float bn = vnoise(vec2(cuv.x * 7.0 + uSeed, 1.3)) - 0.5;
  a *= mix(1.0, sstep(0.0, 0.3, cuv.y + 0.18 * bn), 1.0 - uHigh);
  // the lower body melts into the horizon haze
  float low = 1.0 - sstep(0.02, 0.16, d.y);
  col = mix(col, hazeColor(d), low * 0.4);
  gl_FragColor = vec4(col, a);
}
`;

export async function createClouds(THREE) {
  const meta = await (await fetch(DIR + 'clouds.json')).json();
  const loader = new THREE.TextureLoader();
  const group = new THREE.Group();
  group.name = 'clouds';
  const items = [];
  const texs = {};
  const getTex = (name) => (texs[name] ||= new Promise((resolve) => loader.load(DIR + name + '.webp', (tex) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    resolve(tex);
  }, undefined, () => resolve(null))));
  await Promise.all(LAYERS.map(async (L) => {
    const m = meta[L.name];
    if (!m) return;
    const tex = await getTex(L.name);
    if (!tex) return;
    const cw = L.crop ? L.crop[1] - L.crop[0] : 1;   // a cropped card shows only that part of the photo
    const h = (L.w * m.h) / (m.w * cw);
    // the quad: frame px → world at DIST; width/height in metres at that distance
    const wm = (L.w / FOCAL) * DIST, hm = (h / FOCAL) * DIST;
    const geo = new THREE.PlaneGeometry(wm, hm);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uMap: { value: tex }, uTime: { value: 0 }, uSeed: { value: L.seed }, uFade: { value: L.fade },
        uFlip: { value: L.flip ? 1 : 0 }, uHigh: { value: L.high ? 1 : 0 }, uAspect: { value: m.w / m.h / 2 },
        uLR: { value: new THREE.Vector2(...(LRANGE[L.name] || [0.05, 0.7])) }, uCrop: { value: new THREE.Vector2(...(L.crop || [0, 1])) },
      },
      transparent: true, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `cloud ${L.name}`;
    mesh.renderOrder = -90 + L.order;
    mesh.frustumCulled = false;
    mesh.layers.enable(1);
    group.add(mesh);
    items.push({ L, mesh, mat, h });
  }));

  const place = (it, t) => {
    const { L, h } = it;
    // one speed for the whole deck + a small bounded sway of each card (never a drift apart)
    let x = L.x + SPEED * t + 26 * Math.sin(t * 0.0019 + L.seed) - 26 * Math.sin(L.seed) - STRIP.left;
    x = ((x % STRIP.length) + STRIP.length) % STRIP.length + STRIP.left;
    const cx = x + L.w / 2, cy = L.y + h / 2;
    const p = atDistance(cx, cy, DIST);
    it.mesh.position.set(p[0], p[1], p[2]);
    it.mesh.lookAt(0, p[1], 0);           // face the viewer (upright)
    if (L.roll) it.mesh.rotateZ(L.roll);   // brushed wisps lean with the wind
    // visible only while some of it can be on a screen up to 32:9 (frame px −700 … 2300)
    it.mesh.visible = x < 2300 && x + L.w > -700;
  };
  items.forEach((it) => place(it, 0));
  return {
    group, items,
    update(t) { for (const it of items) { place(it, t); it.mat.uniforms.uTime.value = t; } },
    dispose() {
      items.forEach((it) => { it.mesh.geometry.dispose(); it.mat.dispose(); });
      Promise.all(Object.values(texs)).then((ts) => ts.forEach((tx) => tx && tx.dispose()));
    },
  };
}
