// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the overhang (js/world/painted/overhang.js, v11b, cove builder).
//  36's dark rock lip across the top left, with vines and leaves hanging from it:
//    rock     a 2.5D card ~14 m out; its relief (normal, crevice shade, coverage) is baked by
//             tools/cove_painted_overhang.py from a silhouette authored in the frame; real rock photography
//             (Poly Haven cliff_side, CC0) gives the grain; lit by the shared light (the lip and the pillar's
//             right face catch the western sky, the underside sinks into a deep violet-brown)
//    vines    thin stems hanging from the lip, leaves along them (cards from foliage.webp), swinging in the
//             shared wind like pendulums with a wave running down each strand (soft 'vines' stiffness): a gust
//             is seen to pass; every strand has its own length, weight and lag, so none move alike
//    leaves   leaf masses along the lip and a thin branch reaching in from above at the top (36's top edge)
//  Hover: nothing (the tree is the Notes entry).
//    createOverhang(THREE, { relief, rock, atlas, meta, quality }) → { group, update(t), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { WIND_FIELD_GLSL } from '../../lib/wind-field.js';
import { atDistance, FOCAL } from './layout.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const D_ROCK = 14;         // m

const ROCK_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const ROCK_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uRel, uRock;
uniform vec3 uRight, uUp, uBack;
varying vec2 vUv;
varying vec3 vWorld;
${COMMON_GLSL}
void main() {
  vec4 r = texture2D(uRel, vUv);
  if (r.a < 0.02) discard;
  vec2 ns = r.rg * 2.0 - 1.0;
  float nz = sqrt(max(0.0, 1.0 - dot(ns, ns)));
  vec3 n = normalize(uRight * ns.x + uUp * ns.y + uBack * nz);
  // the underside of an overhang faces down: bias the flat interior downward (the lip keeps its own turn)
  float flatk = sstep(0.25, 0.0, length(ns));
  n = normalize(n + vec3(0.0, -0.9, 0.0) * flatk * 0.8);
  vec2 tuv = vUv * vec2(3.1, 1.6);
  vec3 tx = texture2D(uRock, tuv).rgb * 0.6 + texture2D(uRock, tuv * 0.37 + 0.31).rgb * 0.4;
  float l = luma(tx);
  vec3 alb = mix(vec3(0.08, 0.068, 0.066), vec3(0.11, 0.105, 0.115), sstep(0.25, 0.6, l)) * (0.55 + 0.9 * l);
  float ao = r.b;
  vec3 col = shade(alb, n, ao, 0.2) * 0.5 * mix(0.55, 1.0, sstep(0.15, 0.6, length(ns)));
  // the pillar's right face and the lip catch a cool rim of the open sky behind
  float rim = sstep(0.35, 0.85, dot(n, normalize(vec3(0.8, -0.1, 0.55))));
  col += vec3(0.010, 0.013, 0.024) * rim * ao;
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, r.a);
}
`;

// a strand point: anchor A (world), length L (m), s 0..1 along it, seed; the stem hangs, bows a little, and
// swings in the wind (pendulum + a wave running down it)
const STRAND_GLSL = /* glsl */`
uniform float uTime;
${WIND_FIELD_GLSL}
vec3 strand(vec3 A, float L, float s, float seed, float bow) {
  vec2 xd = vec2(A.x, -A.z);
  float lag = seed * 0.7;
  float st = windStrength(xd, uTime - 0.6 - lag);
  float st0 = windStrength(xd, uTime - 2.2 - lag);
  vec2 wd = windDir(uTime);
  float swing = windBend(st, 0.15) * 0.42 + (st - st0) * 0.35
              + 0.10 * sin(uTime * (0.62 + seed * 0.23) + seed * 11.0) + 0.05 * sin(uTime * (1.37 + seed * 0.4) + seed * 3.0);
  float wave = 0.06 * sin(uTime * (1.9 + seed * 0.5) - s * 5.0 + seed * 7.0) * (0.4 + st);
  float a = (swing * pow(s, 1.35) + wave * s) * (0.6 + 0.4 * L / 6.0);
  vec3 p = A + vec3(0.0, -L * s, 0.0);
  p.x += bow * sin(3.14159 * s * 0.9) * L * 0.12;
  p += vec3(wd.x, 0.0, -wd.y * 0.3) * a * L;
  p.y += abs(a) * L * 0.08 * s;                        // a swinging strand rises a little at the tip
  return p;
}
`;

const STEM_VERT = /* glsl */`
attribute vec4 aA;      // anchor xyz, length
attribute vec4 aS;      // s, side (-1/1), seed, bow
uniform float uWidth;   // metres per px at distance 1
varying vec3 vWorld;
${STRAND_GLSL}
void main() {
  vec3 p = strand(aA.xyz, aA.w, aS.x, aS.z, aS.w);
  vec3 p2 = strand(aA.xyz, aA.w, min(1.0, aS.x + 0.02), aS.z, aS.w);
  vec3 t = normalize(p2 - p + vec3(0.0, -1e-4, 0.0));
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side = normalize(cross(t, toCam));
  float d = length(cameraPosition - p);
  p += side * aS.y * uWidth * d * (1.3 - 0.6 * aS.x);
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const STEM_FRAG = /* glsl */`
precision highp float;
varying vec3 vWorld;
${COMMON_GLSL}
void main() {
  vec3 col = vec3(0.012, 0.014, 0.018);
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const LEAF_VERT = /* glsl */`
attribute vec4 aA;      // strand anchor xyz, strand length (0 = a free leaf at aA)
attribute vec4 aS;      // s, seed, bow, size (m)
attribute vec4 aL;      // angle (rad, 0 = hanging down), flip, shade, cell
varying vec2 vUv;
varying vec3 vWorld;
varying float vShade;
varying float vCell;
varying float vFace;
${STRAND_GLSL}
void main() {
  vec3 c = aA.w > 0.0 ? strand(aA.xyz, aA.w, aS.x, aS.y, aS.z) : aA.xyz;
  vec2 xd = vec2(c.x, -c.z);
  float st = windStrength(xd, uTime - aS.y);
  // the leaf turns on its stalk: a flutter, livelier in a gust
  float fl = sin(uTime * (2.3 + aS.y * 1.9) + aS.y * 20.0) * (0.10 + 0.32 * st) + sin(uTime * (4.1 + aS.y) + aS.y * 9.0) * 0.06;
  float ang = aL.x + fl;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  // card: pivot at its stalk (uv.y = 1 top of the image is the leaf tip; the stalk at the bottom)
  vec2 q = vec2(position.x * aL.y, position.y + 0.5);       // 0..1 from stalk to tip
  float ca = cos(ang), sa = sin(ang);
  // hanging: the tip points down (rotate by pi + angle)
  vec2 r = vec2(q.x * ca - q.y * sa, q.x * sa + q.y * ca) * -1.0;
  vec3 p = c + (right * r.x + up * r.y) * aS.w;
  vUv = vec2(position.x + 0.5, position.y + 0.5);
  vWorld = p;
  vShade = aL.z;
  vCell = aL.w;
  vFace = 0.5 + 0.5 * sin(ang * 1.7 + aS.y * 5.0 + fl * 2.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const LEAF_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec3 vWorld;
varying float vShade;
varying float vCell;
varying float vFace;
${COMMON_GLSL}
void main() {
  vec4 t = texture2D(uAtlas, vec2((vUv.x + vCell) * 0.25, vUv.y));
  if (t.a < 0.3) discard;
  float l = luma(t.rgb);
  vec3 alb = vec3(0.030, 0.050, 0.044) * (0.6 + 1.1 * l) * vShade;
  vec3 col = alb * (SKY_SIDE * 1.2 + KEY_COL * 0.6 * vFace);
  // a waxy leaf face sometimes catches the bright sky (never a glow)
  col += vec3(0.012, 0.013, 0.022) * pow(vFace, 6.0) * vShade;
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

// strands (frame px of the anchor, length px, distance m, bow): read from 36's composition
const VINES = [
  { x: 296, y: 166, len: 290, d: 13, bow: -0.6, leaves: 26 },
  { x: 262, y: 200, len: 120, d: 13.5, bow: 0.3, leaves: 10 },
  { x: 440, y: 112, len: 180, d: 14, bow: 0.15, leaves: 18 },
  { x: 470, y: 100, len: 70, d: 14, bow: 0.0, leaves: 6 },
  { x: 598, y: 66, len: 230, d: 14.5, bow: -0.2, leaves: 20 },
  { x: 578, y: 70, len: 95, d: 14.5, bow: 0.3, leaves: 8 },
  { x: 650, y: 48, len: 60, d: 15, bow: 0.0, leaves: 5 },
  { x: 790, y: 18, len: 150, d: 16, bow: 0.25, leaves: 13 },
  { x: 742, y: 30, len: 44, d: 16, bow: 0.0, leaves: 4 },
  { x: 1108, y: 96, len: 70, d: 22, bow: 0.4, leaves: 7 },
  { x: 1046, y: 82, len: 36, d: 22, bow: 0.0, leaves: 3 },
];
// leaf masses (frame px centre, radius px, count, distance m): along the lip and the branch from above
const MASSES = [
  { x: 520, y: 58, r: 46, n: 34, d: 14 }, { x: 600, y: 38, r: 52, n: 36, d: 14.5 }, { x: 690, y: 18, r: 56, n: 36, d: 15 },
  { x: 780, y: 2, r: 48, n: 30, d: 16 }, { x: 430, y: 92, r: 30, n: 18, d: 14 }, { x: 330, y: 140, r: 26, n: 14, d: 13.5 },
  { x: 255, y: 196, r: 20, n: 10, d: 13.5 }, { x: 860, y: -10, r: 40, n: 20, d: 18 },
  { x: 940, y: 30, r: 26, n: 14, d: 22 }, { x: 1000, y: 58, r: 26, n: 16, d: 22 }, { x: 1064, y: 76, r: 22, n: 12, d: 22 },
  { x: 1120, y: 90, r: 18, n: 10, d: 22 },
];
// the branch from above (frame px polyline, distance m)
const BRANCH = { pts: [[860, -40], [900, 10], [950, 40], [1010, 64], [1070, 80], [1130, 96]], d: 22 };

export function createOverhang(THREE, { relief, rock, atlas, meta, quality = 'medium' }) {
  const group = new THREE.Group();
  group.name = 'overhang';
  const mats = [];
  const R = rng(77);
  // ---- the rock card
  const [rx0, ry0, rx1, ry1] = meta.rect;
  const c00 = atDistance(rx0, ry1, D_ROCK), c10 = atDistance(rx1, ry1, D_ROCK), c11 = atDistance(rx1, ry0, D_ROCK), c01 = atDistance(rx0, ry0, D_ROCK);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...c00, ...c10, ...c11, ...c01], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const P = 6.33 * Math.PI / 180;
  const rockMat = new THREE.ShaderMaterial({
    vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG,
    uniforms: {
      uRel: { value: relief }, uRock: { value: rock },
      uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, Math.cos(P), Math.sin(P)) },
      uBack: { value: new THREE.Vector3(0, -Math.sin(P), Math.cos(P)) },
    },
    alphaToCoverage: true,
  });
  mats.push(rockMat);
  const rockMesh = new THREE.Mesh(g, rockMat);
  rockMesh.name = 'overhang rock';
  rockMesh.frustumCulled = false;
  rockMesh.renderOrder = 20;
  group.add(rockMesh);

  const uniforms = { uTime: { value: 0 }, uAtlas: { value: atlas }, uWidth: { value: 1 / FOCAL } };

  // ---- stems
  const sA = [], sS = [], sIdx = [];
  const SEG = 28;
  VINES.forEach((v, vi) => {
    const A = atDistance(v.x, v.y, v.d);
    const L = (v.len / FOCAL) * v.d;
    const seed = R();
    const base = sA.length / 4;
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      for (const side of [-1, 1]) { sA.push(A[0], A[1], A[2], L); sS.push(s, side, seed, v.bow); }
    }
    for (let i = 0; i < SEG; i++) { const a = base + i * 2; sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    v._A = A; v._L = L; v._seed = seed;
  });
  {
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(sA.length / 4 * 3), 3));
    gg.setAttribute('aA', new THREE.Float32BufferAttribute(sA, 4));
    gg.setAttribute('aS', new THREE.Float32BufferAttribute(sS, 4));
    gg.setIndex(sIdx);
    const m = new THREE.ShaderMaterial({ vertexShader: STEM_VERT, fragmentShader: STEM_FRAG, uniforms, side: THREE.DoubleSide });
    mats.push(m);
    const mesh = new THREE.Mesh(gg, m);
    mesh.name = 'vine stems'; mesh.frustumCulled = false; mesh.renderOrder = 21;
    group.add(mesh);
  }
  // ---- the branch from above: a tapered stem (no wind on the wood, only on its leaves)
  {
    const pts = BRANCH.pts.map(([x, y]) => atDistance(x, y, BRANCH.d));
    const pos = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b[0] - a[0], ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1;
      const w = (3.2 - 2.2 * i / (pts.length - 1)) / FOCAL * BRANCH.d;
      pos.push(pts[i][0] - ty / l * w, pts[i][1] + tx / l * w, pts[i][2], pts[i][0] + ty / l * w, pts[i][1] - tx / l * w, pts[i][2]);
      if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.setIndex(idx);
    const m = new THREE.ShaderMaterial({ vertexShader: `varying vec3 vWorld; void main(){ vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, fragmentShader: STEM_FRAG, side: THREE.DoubleSide });
    mats.push(m);
    const mesh = new THREE.Mesh(gg, m);
    mesh.name = 'overhang branch'; mesh.frustumCulled = false; mesh.renderOrder = 21;
    group.add(mesh);
  }
  // ---- leaves: along the strands and in the masses
  const LA = [], LS = [], LL = [];
  const dens = quality === 'low' ? 0.6 : 1;
  for (const v of VINES) {
    const n = Math.round(v.leaves * dens);
    for (let i = 0; i < n; i++) {
      if (R() < 0.18) continue;                                   // gaps: bare stretches of stem
      const s = Math.min(1, Math.pow((i + 0.2 + R() * 0.8) / n, 0.85));
      const sizePx = (12 + R() * 20) * (R() < 0.2 ? 1.35 : 1) - s * 4;
      LA.push(v._A[0], v._A[1], v._A[2], v._L);
      LS.push(s, v._seed, v.bow, (sizePx / FOCAL) * v.d);
      const side = i % 2 ? 1 : -1;
      LL.push(side * (0.5 + R() * 0.7), R() < 0.5 ? 1 : -1, 0.75 + R() * 0.45, 3);
    }
  }
  for (const m of MASSES) {
    const n = Math.round(m.n * 1.6 * dens);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * m.r;
      const x = m.x + Math.cos(a) * rr * 1.3, y = m.y + Math.sin(a) * rr * 0.7;
      const p = atDistance(x, y, m.d + (R() - 0.5) * 1.5);
      const sizePx = 22 + R() * 18;
      LA.push(p[0], p[1], p[2], 0);
      LS.push(0, R(), 0, (sizePx / FOCAL) * m.d);
      LL.push((R() - 0.5) * 2.4, R() < 0.5 ? 1 : -1, 0.55 + R() * 0.6, 3);
    }
  }
  {
    const gg = new THREE.InstancedBufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    gg.setIndex([0, 1, 2, 0, 2, 3]);
    gg.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(LA), 4));
    gg.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(LS), 4));
    gg.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(LL), 4));
    gg.instanceCount = LA.length / 4;
    const m = new THREE.ShaderMaterial({ vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, uniforms, alphaToCoverage: true, side: THREE.DoubleSide });
    mats.push(m);
    const mesh = new THREE.Mesh(gg, m);
    mesh.name = 'overhang leaves'; mesh.frustumCulled = false; mesh.renderOrder = 22;
    group.add(mesh);
  }
  return {
    group, leaves: LA.length / 4,
    update(t) { uniforms.uTime.value = t; },
    dispose() { group.traverse((o) => o.geometry && o.geometry.dispose()); mats.forEach((m) => m.dispose()); },
  };
}
