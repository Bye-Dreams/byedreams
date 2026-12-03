// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — grass, pampas plumes, tiny flowers (js/world/painted/plants.js, v11b, cove builder).
//  The technique of Contact's hill (js/worlds/contact-hill.js: GPU-instanced bending ribbons, feathery plume
//  heads made of fine barbs, six-petalled flower discs), re-planted here in 36's language and driven by the
//  SHARED wind field (js/lib/wind-field.js), so the cove's grass, plumes, tree and vines answer the same gusts:
//    fine blades   the dark grass of the bank at the lower left (dense patches and bare gaps, not a carpet)
//    plumes        tall pampas / silvergrass stems in two loose groups arcing to the right over the beach,
//                  soft pale heads catching the afterglow (36's most luminous foreground note)
//    tufts         a few small dark dune-grass tufts on the sand and at the rocks' feet
//    flowers       a handful of tiny white flowers low in the bank
//  Wind per species: stiffness (STIFFNESS), a permanent windswept lean, gusts with a spring-like overshoot and
//  recovery, flutter livelier near the eye; each plant lags the gust by its own amount, so no two move alike.
//    createPlants(THREE, { groundAt, quality }) → { group, update(t), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { WIND_FIELD_GLSL, windDir, windSwell } from '../../lib/wind-field.js';
import { toWorld, FOCAL } from './layout.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fractOf = (v) => v - Math.floor(v);
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(hash2(xi, yi), hash2(xi + 1, yi), u), l(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}

const VS = /* glsl */`
in vec4 iA;      // world x, y, z, height
in vec4 iB;      // width, yaw, rnd, kind
#ifdef BARB
in vec4 iC;      // barb: t on the stem, angle off the stem (signed), length, droop
#endif
uniform float uTime, uPxScale, uSwell, uHover;
uniform vec2 uWdir;
out float vT;
out float vGust;
out float vRnd;
out float vKind;
out float vSide;
out vec3 vWorld;
#ifdef FLOWER
out vec2 vQ;
#endif
${WIND_FIELD_GLSL}
float stiffOf(float k) { return k < 0.5 ? 0.25 : k < 1.5 ? 0.38 : k < 2.5 ? 0.3 : k < 3.5 ? 0.5 : 0.34; }
float gNod = 0.0;      // a plume's head nods over to leeward (extra bend in the stem's top half)
vec3 stemAt(float t, float h, float bend, vec3 wdir, vec3 base) {
  float tn = max(t - 0.5, 0.0) / 0.5;
  float phi = bend * t * 1.15 + gNod * tn * tn;
  return base + wdir * (h * t * sin(phi) * 0.9) + vec3(0.0, h * t * cos(phi * 0.85), 0.0);
}
void bendOf(vec3 base, float rnd, float kind, out float amt, out vec3 dir, out float g) {
  vec2 xd = vec2(base.x, -base.z);
  float k = stiffOf(kind);
  float lag = 0.12 + 0.45 * rnd * (0.5 + k);
  float s1 = windStrength(xd, uTime - lag);
  float s0 = windStrength(xd, uTime - lag - 0.6 - 0.7 * k);
  g = s1;
  float nearK = 1.0 - smoothstep(3.0, 14.0, length(xd));
  float limp = 1.0 - k;
  float fl = sin(uTime * (3.1 + rnd * 3.2) + rnd * 40.0 + base.x * 0.7) * (0.025 + 0.1 * s1) * (0.45 + 0.55 * nearK) * limp
           + sin(uTime * (6.9 + rnd * 2.4) + rnd * 13.0) * 0.022 * s1 * nearK * limp;
  float lean = (0.28 + 0.3 * rnd) * (1.0 - 0.55 * k);
  if (kind > 0.5 && kind < 1.5) lean = -0.06 + 0.34 * fract(rnd * 5.13);   // a plume stands up; only its head nods over
  amt = lean + 1.1 * windBend(s1, k) + 0.55 * (s1 - s0) * limp + fl;
  if (kind > 0.5 && kind < 1.5) amt = lean + 0.16 * windBend(s1, k) + 0.12 * (s1 - s0) + fl * 0.35;  // a plume's stiff stem
  amt = 1.35 * tanh(amt / 1.35);
  vec2 w = uWdir;
  float yaw = atan(w.y, w.x) + (fract(rnd * 7.31) - 0.5) * (kind > 0.5 && kind < 1.5 ? 1.1 : 0.5);
  dir = vec3(cos(yaw), 0.0, -sin(yaw));
}
void main() {
  float h = iA.w, rnd = iB.z, kind = iB.w;
  float bend; vec3 wdir; float g;
  bendOf(iA.xyz, rnd, kind, bend, wdir, g);
  if (kind > 0.5 && kind < 1.5) gNod = 0.02 + 0.55 * fract(rnd * 3.7) + 0.18 * g;   // each head its own droop (some stand)
#ifdef FLOWER
  {
  vec3 c = stemAt(1.0, h, bend, wdir, iA.xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 p = c + (right * position.x + up * position.y * 0.8) * iB.x;
  vQ = position.xy * 2.0; vT = 1.0; vGust = g; vRnd = rnd; vKind = 8.0; vSide = 0.0; vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  return;
  }
#endif
#ifdef BARB
  {
  float s = position.y;
  vec3 b0 = stemAt(iC.x, h, bend, wdir, iA.xyz);
  vec3 tang = normalize(stemAt(min(1.0, iC.x + 0.03), h, bend, wdir, iA.xyz) - stemAt(iC.x - 0.03, h, bend, wdir, iA.xyz));
  vec3 toC = normalize(cameraPosition - b0);
  vec3 sideC = normalize(cross(tang, toC));
  float fl = sin(uTime * (4.0 + rnd * 3.0) + iC.x * 23.0 + rnd * 17.0) * (0.06 + 0.16 * g);
  float ang = iC.y * (1.0 + 0.3 * fl + 0.2 * g);
  vec3 dir = normalize(tang * cos(ang) + sideC * sin(ang));
  vec3 hang = normalize(vec3(0.0, -1.0, 0.0) + wdir * (0.8 + 0.8 * clamp(bend, 0.0, 1.5)));
  vec3 p = b0 + dir * (iC.z * s) + hang * (iC.w * iC.z * s * s);
  vec3 bside = normalize(cross(dir, toC));
  vec4 vpB = viewMatrix * vec4(p, 1.0);
  float wB = max(iB.x * 0.6, 1.7 * -vpB.z / uPxScale);   // never sub-pixel (no dashed strokes)
  p += bside * position.x * wB * (1.0 - 0.5 * s);
  vT = mix(iC.x, 1.0, 0.5 * s); vGust = g; vRnd = rnd; vKind = 3.0; vSide = position.x * 2.0; vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  return;
  }
#endif
  float t = position.y;
  vec3 p = stemAt(t, h, bend, wdir, iA.xyz);
  vec3 toCam = normalize(cameraPosition - p);
  vec3 side0 = vec3(cos(iB.y), 0.0, sin(iB.y));
  vec3 camSide = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 side = normalize(mix(side0, camSide, 0.6));
  float taper = kind > 0.5 && kind < 1.5 ? mix(1.0, 0.75, t) : pow(max(0.0, 1.0 - t), kind > 2.5 && kind < 3.5 ? 0.9 : 0.7);
  vec4 vp = viewMatrix * vec4(p, 1.0);
  float w = max(iB.x, 1.05 * -vp.z / uPxScale);
  p += side * position.x * w * taper;
  vT = t; vGust = g; vRnd = rnd; vKind = kind; vSide = position.x * 2.0; vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FS = /* glsl */`
precision highp float;
in float vT;
in float vGust;
in float vRnd;
in float vKind;
in float vSide;
in vec3 vWorld;
#ifdef FLOWER
in vec2 vQ;
#endif
out vec4 fragColor;
${COMMON_GLSL}
void main() {
  float tT = clamp(vT, 0.0, 1.0);    // MSAA samples may extrapolate past the ribbon's ends (pow(<0) = NaN)
  float r2 = fract(vRnd * 13.17), r3 = fract(vRnd * 29.71);
  float dist = length(vWorld - cameraPosition);
  float nearK = 1.0 - smoothstep(2.0, 10.0, dist);
  vec3 col; float a = 1.0;
#ifdef FLOWER
  float r = length(vQ), th = atan(vQ.y, vQ.x) + vRnd * 6.283;
  float k5 = abs(cos(2.5 * th));
  float petal = 0.3 + 0.7 * sqrt(k5);                         // five round petals
  float m = 1.0 - smoothstep(petal - 0.1, petal + 0.03, r);
  float eye = 1.0 - smoothstep(0.1, 0.17, r);
  if (m < 0.02 && eye < 0.02) discard;
  // pale lavender-white, a vein of shade between the petals, a soft warm eye
  col = vec3(0.40, 0.40, 0.52) * mix(0.7, 1.0, smoothstep(0.12, 0.6, r)) * mix(0.8, 1.0, k5);
  col = mix(col, vec3(0.32, 0.27, 0.17), eye);
  a = max(m, eye);
#else
  vec3 dark = vec3(0.008, 0.012, 0.015), mid = vec3(0.020, 0.030, 0.033), olive = vec3(0.028, 0.034, 0.026);
  vec3 tip = vec3(0.048, 0.058, 0.085), sheen = vec3(0.07, 0.078, 0.11);
  if (vKind < 0.5 || (vKind > 2.5 && vKind < 3.5 && vSide == vSide && false)) {
    col = mix(dark, mix(mid, olive, r3), pow(tT, 1.3) * (0.35 + 0.65 * r2));
    col = mix(col, tip, smoothstep(0.5, 1.0, tT) * (0.2 + 0.45 * step(0.86, r3)));
    // some strands catch the sky along their length (36's pale lavender-grey blades over the dark mass)
    float pale = step(0.8, fract(vRnd * 51.3)) * smoothstep(0.25, 0.9, tT);
    col = mix(col, vec3(0.085, 0.088, 0.125), pale * (0.55 + 0.45 * r2));
    col = mix(col, sheen, vGust * vGust * pow(tT, 1.4) * (0.25 + 0.3 * r2));
  } else if (vKind < 1.5) {
    // a plume's stem: dark below, pale near the head
    col = mix(dark, vec3(0.09, 0.085, 0.11), smoothstep(0.2, 0.95, tT));
  } else if (vKind < 2.5) {
    col = mix(vec3(0.016, 0.026, 0.024), vec3(0.055, 0.075, 0.065), tT);   // flower stems and leaves, a little lit
  } else if (vKind < 3.5) {
    // the plume's barbs: soft pale heads lit by the afterglow (cream-rose), cooler underneath
    col = mix(vec3(0.28, 0.25, 0.32), vec3(0.74, 0.6, 0.56), smoothstep(0.4, 1.0, tT) * (0.55 + 0.45 * r2));
    col *= 0.8 + 0.4 * nearK;
    a = (0.1 + 0.08 * r2) * (1.0 - 0.6 * smoothstep(0.6, 1.0, abs(vSide)));
  } else {
    col = mix(dark, mid * 1.2, pow(tT, 1.2));                         // sand tufts
    col = mix(col, tip * 0.8, smoothstep(0.6, 1.0, tT) * 0.4);
  }
#endif
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  fragColor = vec4(col, a);
}`;

export function createPlants(THREE, { groundAt, quality = 'medium', footTufts = [] }) {
  const group = new THREE.Group();
  group.name = 'plants';
  const R = rng(9137);
  const scale = quality === 'high' ? 1 : 0.62;
  // place a plant base at frame px (sx, sy) on the ground (iterate the camera ray against the height field)
  const at = (sx, sy) => {
    let h = 1.5, p = null;
    for (let k = 0; k < 6; k++) {
      p = toWorld(sx, sy, h);
      if (!p) return null;
      h = groundAt(p[0], -p[2]);
    }
    return [p[0], h, p[2]];
  };
  const blades = [], plumes = [], flowers = [], tufts = [];
  // the bank (frame lower left): dense patches, bare gaps, thinning toward its sandy edge
  const edgeX = (sy) => (sy < 600 ? 300 : sy < 660 ? 300 + (sy - 600) * 3.4 : sy < 760 ? 504 + (sy - 660) * 0.9 : 594 + (sy - 760) * 0.45);
  const NB = Math.round(29000 * scale);
  for (let i = 0; i < NB; i++) {
    // (frame y beyond 900 is only seen by taller windows, 4:3 / 1:1: a thinner share of the blades)
    const sy = R() < 0.9 ? 560 + Math.pow(R(), 0.8) * 360 : 900 + R() * 260;
    const ex = edgeX(sy) + 40;
    const sx = -440 + R() * (ex + 440);              // from far left of the frame (ultrawide windows)
    const p = at(sx, sy);
    if (!p || p[1] < 0.3) continue;
    const c = clamp(0.62 * vnoise(p[0] * 0.35 + 3.1, p[2] * 0.35 + 7.7) + 0.38 * vnoise(p[0] * 1.2 + 11, p[2] * 1.2 + 3), 0, 1);
    const edgeFade = clamp((ex - sx) / 90, 0, 1);
    if (R() > c * 1.25 * (0.35 + 0.65 * edgeFade)) continue;
    const d = -p[2];
    const tall = R() < 0.18 ? 1.9 + R() : 1.0;             // a few long arching blades over the carpet
    blades.push([p[0], p[1] - 0.02, p[2], (0.4 + 0.6 * R()) * (0.6 + 0.7 * c) * tall * (d > 12 ? 1.3 : 1), 0.012 + 0.012 * R(), R() * 6.28, R(), 0]);
  }
  // plumes: two loose groups (36: one at the lower left, its heads arcing over the beach; a smaller one nearer
  // the cliff foot), stems 1.4–2.6 m
  // [base frame px x, y, the head's top frame px y, lean seed]: six slender plumes set low, so the cliff and the
  // headland stay readable above them, plus two short ones
  const PLUMES = [[168, 760, 404, 0.12], [236, 792, 470, 0.58], [330, 826, 448, 0.83], [420, 850, 560, 0.34],
    [92, 800, 556, 0.71], [520, 868, 652, 0.47], [286, 840, 520, 0.93], [470, 880, 600, 0.21]];
  for (const [sx, sy, hy, rs] of PLUMES) {
    const p = at(sx, sy);
    if (!p) continue;
    const d = -p[2];
    plumes.push([p[0], p[1], p[2], ((sy - hy) / FOCAL) * d * 1.08, 0.009, rs * 6.28, rs, 1]);
  }
  // tiny flowers low in the bank
  // (36: a few small white flowers held just above the grass, in twos and threes)
  // (36: a few five-petalled white flowers in twos and threes, held just above the grass) [frame px x, y, size px]
  const leaves = [];
  for (const [sx, sy, px] of [[74, 706, 22], [44, 758, 19], [104, 736, 16], [496, 736, 20], [524, 762, 17], [40, 668, 14],
    [300, 800, 24], [562, 792, 16], [120, 800, 21]]) {
    const p = at(sx, sy);
    if (!p) continue;
    const d = -p[2];
    flowers.push([p[0], p[1], p[2], (0.3 + 0.2 * R()) * clamp(d / 6, 0.8, 1.6), (px * 1.5 / FOCAL) * d, 0, R(), 2]);
    // a few small leaves at the stem's foot (a flower on its plant, not a speck in the air)
    for (let k = 0; k < 4; k++) leaves.push([p[0] + (R() - 0.5) * 0.08, p[1], p[2] + (R() - 0.5) * 0.08, (0.1 + 0.1 * R()) * clamp(d / 6, 0.8, 1.6), 0.035 + 0.02 * R(), R() * 6.28, R(), 2]);
  }
  // dune tufts on the sand (small, dark, at rock feet and scattered along the dry beach)
  // clumps: each a dense windswept fountain of blades (36's beach grass at the rocks' feet), a few loners
  for (const [sx, sy, n, w] of [[905, 722, 5, 70], [1010, 744, 3, 50], [1570, 738, 6, 70], [1185, 772, 3, 50], [700, 812, 6, 110],
    [1300, 868, 3, 60], [860, 860, 2, 40], [1460, 800, 3, 50], [620, 880, 7, 120], [1040, 820, 2, 30], [780, 890, 4, 90],
    [1110, 880, 2, 40], [1530, 860, 3, 60], [960, 790, 2, 40]]) {
    for (let c = 0; c < n; c++) {
      const cx = sx + (R() - 0.5) * w, cy = sy + (R() - 0.5) * w * 0.22;
      const big = 0.45 + 1.0 * Math.pow(R(), 1.5);
      const nb = 3 + Math.floor(R() * R() * 26);               // most clumps sparse, a few dense
      const spread = (6 + 18 * R()) * big;
      for (let i = 0; i < nb; i++) {
        const p = at(cx + (R() - 0.5) * spread, cy + (R() - 0.5) * 4);
        if (!p || p[1] < 0.3) continue;
        tufts.push([p[0], p[1], p[2], (0.18 + 0.7 * Math.pow(R(), 0.8)) * big, 0.009 + 0.008 * R(), R() * 6.28, R(), 4]);
      }
    }
  }
  // grass in the cracks of the telescope's rock, around each foot
  footTufts.forEach(([fx, fy, fz]) => {
    for (let c = 0; c < 2; c++) {
      const a = R() * 6.28, rr = 0.08 + 0.2 * R();
      const cx = fx + Math.cos(a) * rr, cz = fz + Math.sin(a) * rr;
      const nb = 5 + Math.floor(R() * 7);
      for (let i = 0; i < nb; i++) tufts.push([cx + (R() - 0.5) * 0.12, fy - 0.02, cz + (R() - 0.5) * 0.12, 0.12 + 0.22 * R(), 0.006 + 0.004 * R(), R() * 6.28, R(), 4]);
    }
  });
  // loose single blades and wisps across the dry sand (wind-sown)
  for (let i = 0; i < 70; i++) {
    const p = at(640 + R() * 980, 700 + Math.pow(R(), 0.7) * 200);
    if (!p || p[1] < 0.35) continue;
    tufts.push([p[0], p[1], p[2], 0.08 + 0.18 * R(), 0.007 + 0.004 * R(), R() * 6.28, R(), 4]);
  }

  const all = [...blades, ...plumes, ...flowers, ...tufts];
  const uniforms = {
    uTime: { value: 0 }, uPxScale: { value: 965 }, uSwell: { value: 0.5 }, uHover: { value: 0 },
    uWdir: { value: new THREE.Vector2(1, 0) },
  };
  function ribbon(segs) {
    const g = new THREE.InstancedBufferGeometry();
    const pos = [], idx = [];
    for (let s = 0; s <= segs; s++) { const t = s / segs; pos.push(-0.5, t, 0, 0.5, t, 0); }
    for (let s = 0; s < segs; s++) { const a = s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }
  function instanced(geo, list, extra) {
    const A = new Float32Array(list.length * 4), B = new Float32Array(list.length * 4);
    list.forEach((q, i) => { A.set([q[0], q[1], q[2], q[3]], i * 4); B.set([q[4], q[5], q[6], q[7]], i * 4); });
    geo.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4));
    geo.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
    if (extra) geo.setAttribute('iC', new THREE.InstancedBufferAttribute(extra, 4));
    geo.instanceCount = list.length;
    return geo;
  }
  const mats = [];
  const mk = (defines, opts = {}) => {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms, defines, side: THREE.DoubleSide, ...opts });
    mats.push(m);
    return m;
  };
  const stems = instanced(ribbon(6), [...blades, ...plumes, ...tufts, ...flowers, ...leaves]);
  const stemMesh = new THREE.Mesh(stems, mk({}));
  stemMesh.name = 'grass'; stemMesh.frustumCulled = false;
  group.add(stemMesh);
  // plume heads: ~110 barbs each on the top third
  const barbList = [], C = [];
  for (const q of plumes) {
    const n = quality === 'high' ? 300 : 220;
    const t0 = 0.6 + 0.14 * fractOf(q[6] * 7.7);          // the head: the top 26–40 % of the stem
    const fat = 0.75 + 0.5 * fractOf(q[6] * 3.3);
    for (let k = 0; k < n; k++) {
      const u = R();
      const t = t0 + (1 - t0) * Math.pow(u, 0.85);
      barbList.push(q);
      // short hairs close along the rachis, longest mid-head (a spindle), drooping a little to leeward
      const spindle = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.9)), 0.7);
      C.push(t, (R() < 0.5 ? -1 : 1) * (0.1 + 0.32 * R()), (0.035 + 0.06 * R()) * q[3] * spindle * fat, 0.25 + 0.6 * R());
    }
  }
  const barbs = instanced(ribbon(3), barbList, new Float32Array(C));
  const barbMesh = new THREE.Mesh(barbs, mk({ BARB: 1 }, { transparent: true, depthWrite: false }));
  barbMesh.name = 'plumes'; barbMesh.frustumCulled = false; barbMesh.renderOrder = 20;
  group.add(barbMesh);
  const fg = new THREE.InstancedBufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  fg.setIndex([0, 1, 2, 0, 2, 3]);
  const flowerMesh = new THREE.Mesh(instanced(fg, flowers), mk({ FLOWER: 1 }, { alphaToCoverage: true }));
  flowerMesh.name = 'flowers'; flowerMesh.frustumCulled = false;
  group.add(flowerMesh);

  return {
    group, counts: { blades: blades.length, plumes: plumes.length, flowers: flowers.length, tufts: tufts.length, barbs: barbList.length },
    update(t, pxScale) {
      uniforms.uTime.value = t;
      const w = windDir(t);
      uniforms.uWdir.value.set(w.x, w.d);
      uniforms.uSwell.value = windSwell(t);
      if (pxScale) uniforms.uPxScale.value = pxScale;
    },
    dispose() { group.traverse((o) => o.geometry && o.geometry.dispose()); mats.forEach((m) => m.dispose()); },
  };
}
