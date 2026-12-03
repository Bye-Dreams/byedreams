// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — trees and bushes (js/world/painted/tree.js, v11b, cove builder).
//  36's windswept, bonsai-like coastal pine on the cliff top, built as real 3D: a leaning trunk and long
//  wind-trained limbs (tapered tubes with bark tone), carrying flat-topped cloud-pads of needle tufts (cards
//  from foliage.webp, alpha-to-coverage under MSAA). Pads are shaded as soft volumes (normals from each pad's
//  centre, lighter tops catching the sky, darker undersides), so the crown reads like 36's painted masses.
//  The same builder makes the round bushes on the hill behind it and the small tree on the headland.
//  Wind (js/lib/wind-field.js, shared): limbs sway by their distance along the tree (stiff 'branch'),
//  pads ride their limb and add their own slower heave, tufts flutter ('leaves'); a gust is seen to travel
//  through. Hover (the tree is the Notes entry): a small extra sway of the leaves, eased in and out.
//    createTree(THREE, { atlas, spec, groundAt }) → { group, update(t, hover), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { WIND_FIELD_GLSL } from '../../lib/wind-field.js';
import { atDistance } from './layout.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SWAY_GLSL = /* glsl */`
uniform float uTime, uHover;
uniform vec3 uRoot;
${WIND_FIELD_GLSL}
// the tree's sway at a point: w = how far along the tree (0 root … 1 tip), seed = per-limb phase
vec3 sway(vec3 p, float w, float seed, float leafy) {
  vec2 xd = vec2(uRoot.x, -uRoot.z);
  float s1 = windStrength(xd, uTime - 0.4 - seed * 0.3);
  float s0 = windStrength(xd, uTime - 1.6 - seed * 0.3);
  vec2 wd = windDir(uTime);
  vec3 dir = vec3(wd.x, 0.0, -wd.y);
  float b = windBend(s1, 0.82) * 0.55 + (s1 - s0) * 0.25;
  float slow = sin(uTime * (0.55 + seed * 0.21) + seed * 17.0) * 0.2 + sin(uTime * (0.93 + seed * 0.13) + seed * 5.0) * 0.12;
  float amp = w * w * (b + slow * (0.25 + s1));
  vec3 d = dir * amp * 2.8 + vec3(0.0, -abs(amp) * 0.4, 0.0);     // at 104 m: the limbs' sway reads (a few px)
  // leaves: flutter, livelier in a gust, plus the hover response
  float fl = sin(uTime * (3.3 + seed * 1.7) + p.x * 1.3 + p.y * 0.7) * 0.5 + sin(uTime * (5.1 + seed) + p.z * 1.1) * 0.5;
  d += leafy * (vec3(fl, fl * 0.6, -fl * 0.4) * (0.12 + 0.3 * s1) + dir * uHover * 0.6 * (0.6 + 0.4 * sin(uTime * 2.1 + seed * 9.0)));
  return d;
}
`;

const BARK_VERT = /* glsl */`
attribute float aW;
attribute float aSeed;
varying vec3 vWorld;
varying vec3 vNormal;
${SWAY_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.xyz += sway(w.xyz, aW, aSeed, 0.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const BARK_FRAG = /* glsl */`
precision highp float;
uniform vec3 uBark;
varying vec3 vWorld;
varying vec3 vNormal;
${COMMON_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  float g = vnoise(vec2(vWorld.y * 3.0, atan(n.x, n.z) * 2.0)) * 0.5 + 0.75;
  vec3 col = shade(uBark * g, n, 0.85, 0.3);
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const LEAF_VERT = /* glsl */`
attribute vec3 aCenter;     // the card's centre (world)
attribute vec4 aCard;       // size (m), rotation (rad), atlas cell, sway weight
attribute vec4 aPad;        // pad centre xyz (for the volume normal), seed
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying float vCell;
varying float vTop;
${SWAY_GLSL}
void main() {
  vec3 c = aCenter + sway(aCenter, aCard.w, aPad.w, 1.0);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float cr = cos(aCard.y), sr = sin(aCard.y);
  vec2 q = vec2(position.x * cr - position.y * sr, position.x * sr + position.y * cr);
  vec3 p = c + (right * q.x + up * q.y * 0.8) * aCard.x;
  vUv = position.xy + 0.5;
  vWorld = p;
  vec3 n = normalize((aCenter - aPad.xyz) * vec3(1.0, 1.9, 1.0) + vec3(0.0, 0.35, 0.0));
  vN = n;
  vTop = clamp((aCenter.y - aPad.y) * 0.5 + 0.5, 0.0, 1.0);
  vCell = aCard.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const LEAF_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uLeaf;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying float vCell;
varying float vTop;
${COMMON_GLSL}
void main() {
  vec4 t = texture2D(uAtlas, vec2((vUv.x + vCell) * 0.25, vUv.y));
  if (t.a < 0.08) discard;
  float l = luma(t.rgb);
  vec3 alb = uLeaf * (0.85 + 1.5 * l);   // 36's crown is softly lit, not a black cut-out
  vec3 n = normalize(vN);
  float ao = mix(0.45, 1.0, vTop);
  vec3 col = shade(alb, n, ao, 0.55);
  // the crowns' tops catch a little of the rose afterglow
  col += vec3(0.024, 0.018, 0.022) * sstep(0.5, 1.0, vTop) * sstep(0.0, 0.6, n.y) + vec3(0.010, 0.013, 0.02) * vTop;
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, t.a);
}
`;

// a limb: frame px points (at distance d) → world, radius at its start / end
function tube(THREE, pts, r0, r1, w0, w1, seed, sides = 7) {
  const pos = [], nor = [], aw = [], as = [], idx = [];
  const P = pts.map((p) => new THREE.Vector3(...p));
  const n = P.length;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const tan = new THREE.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    const a = Math.abs(tan.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(tan, a).normalize();
    const v = new THREE.Vector3().crossVectors(tan, u).normalize();
    const r = r0 + (r1 - r0) * t;
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const nn = new THREE.Vector3().addScaledVector(u, Math.cos(ang)).addScaledVector(v, Math.sin(ang));
      pos.push(P[i].x + nn.x * r, P[i].y + nn.y * r, P[i].z + nn.z * r);
      nor.push(nn.x, nn.y, nn.z);
      aw.push(w0 + (w1 - w0) * t); as.push(seed);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * (sides + 1) + k, b = a + 1, c = a + sides + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { pos, nor, aw, as, idx };
}

export function createTree(THREE, { atlas, spec, groundAt }) {
  const R = rng(spec.seed || 1);
  const group = new THREE.Group();
  group.name = spec.name || 'tree';
  const D = spec.d;
  const W = (p, dz = 0) => atDistance(p[0], p[1], D + dz);
  const root = W(spec.root);
  if (groundAt) root[1] = Math.min(root[1], groundAt(root[0], -root[2]) + 0.1);
  // limbs (frame px polylines) → world tubes
  const all = { pos: [], nor: [], aw: [], as: [], idx: [] };
  for (const [li, L] of spec.limbs.entries()) {
    const pts = L.pts.map((p, i) => {
      const w = W(p, (L.dz || 0) * (i / Math.max(1, L.pts.length - 1)));
      if (li === 0 && i === 0) { w[1] = root[1] - 0.6; }
      return w;
    });
    const t = tube(THREE, pts, L.r0, L.r1, L.w0, L.w1, li * 0.37 + (spec.seed || 0) * 0.1);
    const base = all.pos.length / 3;
    all.pos.push(...t.pos); all.nor.push(...t.nor); all.aw.push(...t.aw); all.as.push(...t.as);
    all.idx.push(...t.idx.map((x) => x + base));
  }
  const uniforms = {
    uTime: { value: 0 }, uHover: { value: 0 }, uRoot: { value: new THREE.Vector3(...root) },
    uAtlas: { value: atlas }, uBark: { value: new THREE.Color(...(spec.bark || [0.05, 0.042, 0.04])) },
    uLeaf: { value: new THREE.Color(...(spec.leaf || [0.028, 0.045, 0.04])) },
  };
  const mats = [];
  if (all.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(all.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(all.nor, 3));
    g.setAttribute('aW', new THREE.Float32BufferAttribute(all.aw, 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(all.as, 1));
    g.setIndex(all.idx);
    const m = new THREE.ShaderMaterial({ vertexShader: BARK_VERT, fragmentShader: BARK_FRAG, uniforms });
    mats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `${group.name} limbs`; mesh.frustumCulled = false;
    group.add(mesh);
  }
  // pads: flattened ellipsoids of tufts; denser on the top surface
  const C = [], CARD = [], PAD = [];
  for (const [pi, pd] of spec.pads.entries()) {
    const c = W([pd.x, pd.y], pd.dz || 0);
    const rx = (pd.w / 2) * D / 965, ry = (pd.h / 2) * D / 965, rz = rx * (pd.depth || 0.7);
    const n = Math.round((pd.n || 1) * rx * rz * 7 * (spec.density || 1));
    const seed = R() * 10;
    for (let k = 0; k < n; k++) {
      // sample the ellipsoid, biased to its upper shell (the lit, flat-topped pad)
      let x, y, z, r2;
      do { x = R() * 2 - 1; y = R() * 2 - 1; z = R() * 2 - 1; r2 = x * x + y * y + z * z; } while (r2 > 1);
      const shell = Math.pow(R(), 0.35);
      const l = Math.sqrt(r2) || 1;
      x = (x / l) * shell; y = (y / l) * shell; z = (z / l) * shell;
      if (y < -0.2) y = -0.2 + (y + 0.2) * 0.4;                       // flat-ish bottoms
      const px = c[0] + x * rx, py = c[1] + y * ry, pz = c[2] + z * rz;
      C.push(px, py, pz);
      CARD.push((pd.size || 1) * (1.6 + 1.4 * R()) * D / 104, (R() - 0.5) * 1.2, spec.cell != null ? spec.cell : (R() < 0.7 ? 0 : 1), pd.sway != null ? pd.sway : 0.9);
      PAD.push(c[0], c[1], c[2], seed + pi);
    }
  }
  if (C.length) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(C), 3));
    g.setAttribute('aCard', new THREE.InstancedBufferAttribute(new Float32Array(CARD), 4));
    g.setAttribute('aPad', new THREE.InstancedBufferAttribute(new Float32Array(PAD), 4));
    g.instanceCount = C.length / 3;
    const m = new THREE.ShaderMaterial({ vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, uniforms, alphaToCoverage: true, side: THREE.DoubleSide });
    mats.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `${group.name} foliage`; mesh.frustumCulled = false;
    group.add(mesh);
  }
  return {
    group, root, cards: C.length / 3,
    update(t, hover = 0) { uniforms.uTime.value = t; uniforms.uHover.value = hover; },
    dispose() { group.traverse((o) => o.geometry && o.geometry.dispose()); mats.forEach((m) => m.dispose()); },
  };
}

// ---- the specs (frame px at 16:9; 36's tree: trunk foot on the cliff top, leaning right, a long limb out over
// the cove, flat pads; see layout.js TREE)
export const PINE = {
  name: 'tree', seed: 11, d: 104, root: [372, 394], density: 2.4, leaf: [0.034, 0.05, 0.046],
  limbs: [
    { pts: [[364, 398], [372, 380], [386, 364], [404, 352], [426, 342], [444, 333]], r0: 0.95, r1: 0.55, w0: 0, w1: 0.35 },
    { pts: [[426, 342], [462, 333], [500, 324], [532, 318], [560, 313], [592, 309]], r0: 0.45, r1: 0.12, w0: 0.35, w1: 1.0, dz: -2 },
    { pts: [[404, 352], [392, 330], [378, 312], [360, 300], [340, 292]], r0: 0.38, r1: 0.12, w0: 0.3, w1: 0.9, dz: 2 },
    { pts: [[444, 333], [452, 312], [458, 292], [462, 278]], r0: 0.42, r1: 0.14, w0: 0.35, w1: 0.85 },
    { pts: [[392, 360], [366, 354], [338, 352], [314, 350]], r0: 0.28, r1: 0.08, w0: 0.3, w1: 0.8, dz: 3 },
    { pts: [[500, 324], [512, 308], [520, 296]], r0: 0.2, r1: 0.08, w0: 0.7, w1: 0.95 },
    { pts: [[532, 318], [548, 324], [566, 330]], r0: 0.16, r1: 0.06, w0: 0.8, w1: 1.0 },
    { pts: [[470, 331], [478, 345], [486, 352]], r0: 0.14, r1: 0.05, w0: 0.6, w1: 0.8 },
  ],
  pads: [
    { x: 440, y: 262, w: 170, h: 40, n: 1.0 },
    { x: 392, y: 272, w: 110, h: 32, n: 1.0, dz: 2 },
    { x: 496, y: 280, w: 110, h: 30, n: 1.0, dz: -1 },
    { x: 335, y: 292, w: 92, h: 26, n: 1.0, dz: 2 },
    { x: 548, y: 300, w: 100, h: 24, n: 1.0, dz: -2 },
    { x: 596, y: 306, w: 58, h: 16, n: 1.0, dz: -2 },
    { x: 318, y: 343, w: 56, h: 18, n: 1.0, dz: 3 },
    { x: 520, y: 290, w: 52, h: 18, n: 1.0 },
    { x: 486, y: 347, w: 40, h: 13, n: 1.0, sway: 0.7 },
    { x: 452, y: 244, w: 90, h: 22, n: 0.8, dz: 1 },
    { x: 370, y: 316, w: 50, h: 16, n: 1.0, dz: 2 },
    { x: 290, y: 306, w: 40, h: 14, n: 1.0, dz: 3 },
  ],
};

// round bushes on the hill behind the tree (frame x 120–300, tops ~ y 280–330) and along the cliff top
export function bushSpecs() {
  const list = [];
  const pads = (pts) => pts.map(([x, y, w, h]) => ({ x, y, w, h, n: 1.2, depth: 0.9, size: 0.9, sway: 0.5 }));
  list.push({ name: 'bushes hill', seed: 21, d: 72, root: [210, 400], cell: 1, density: 1.6, leaf: [0.036, 0.05, 0.05], limbs: [],
    pads: pads([[150, 296, 96, 56], [212, 286, 110, 60], [268, 312, 90, 46], [116, 330, 76, 48], [306, 340, 70, 36], [176, 344, 90, 44],
      [240, 350, 80, 36], [140, 380, 80, 40], [330, 372, 60, 30], [200, 392, 90, 36], [96, 270, 70, 50]]) });
  list.push({ name: 'bushes cliff', seed: 23, d: 104, root: [470, 404], cell: 1, density: 1.4, leaf: [0.03, 0.044, 0.04], limbs: [],
    pads: pads([[300, 386, 54, 20], [470, 398, 64, 18], [522, 404, 44, 14], [252, 378, 46, 22], [420, 396, 40, 14], [350, 392, 40, 14]]) });
  // the small tree on the headland (36 plate (610, 410))
  list.push({ name: 'tree headland', seed: 31, d: 300, root: [606, 506], cell: 0, density: 2.2, leaf: [0.03, 0.044, 0.042],
    limbs: [{ pts: [[606, 508], [608, 496], [612, 488]], r0: 0.7, r1: 0.3, w0: 0, w1: 0.6 }],
    pads: [{ x: 606, y: 482, w: 40, h: 12, n: 1, size: 0.55 }, { x: 622, y: 488, w: 22, h: 8, n: 1, size: 0.5 }] });
  return list;
}
