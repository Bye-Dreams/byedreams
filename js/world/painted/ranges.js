// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the far ranges (js/world/painted/ranges.js, v11b, cove builder).
//  36's left-centre depth: not one silhouette but several receding ridges — the nearer range with its peak
//  behind the headland, spurs lit from the afterglow on the right and gullies falling in shadow; a paler range
//  behind it running down to the sea in a chain of low points; a faint farthest ridge. Mist lies along the
//  foot of each and in its gullies. Each range is a vertical sheet at its own distance (2.6 / 4.2 / 7 km), so the
//  sea in front occludes its foot by depth; the ridgeline, spurs and gullies are computed per pixel in frame
//  space from an authored profile (36's) broken by noise. Output: linear radiance like every scene shader.
//    createRanges(THREE) → { group, dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { atDistance, EYE, PITCH, FOCAL, FW, FH } from './layout.js';

// frame px profiles (x, ridge y), nearest first; colours linear (shadow, body, lit); haze share; distance
const RANGES = [
  { d: 2600, haze: 0.0, detail: 1.0,
    pts: [[480, 476], [540, 462], [595, 446], [640, 432], [668, 429], [700, 438], [745, 456], [800, 474], [850, 487], [905, 500], [950, 515], [990, 532], [1020, 548], [1050, 562]],
    cols: [[0.032, 0.052, 0.140], [0.048, 0.076, 0.185], [0.074, 0.104, 0.235]] },
  { d: 4200, haze: 0.22, detail: 0.7,
    pts: [[700, 486], [760, 468], [815, 460], [870, 466], [925, 476], [975, 488], [1020, 500], [1060, 516], [1095, 536], [1125, 556], [1150, 566]],
    cols: [[0.046, 0.070, 0.175], [0.060, 0.090, 0.212], [0.084, 0.114, 0.245]] },
  { d: 7000, haze: 0.45, detail: 0.45,
    pts: [[470, 462], [530, 440], [575, 428], [615, 426], [650, 436], [690, 452], [720, 470]],
    cols: [[0.066, 0.092, 0.215], [0.078, 0.106, 0.240], [0.100, 0.128, 0.268]] },
];

const VERT = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const RES = 1024;
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uRidge;      // the ridgeline (frame px y) sampled over [uX.x, uX.y], nearest texels
uniform vec2 uX;
uniform vec3 uShadow, uBody, uLit;
uniform float uHaze, uDetail, uSeed;
varying vec3 vWorld;
${COMMON_GLSL}
const float EYE_H = ${EYE.toFixed(4)};
const float SPc = ${Math.sin(PITCH * Math.PI / 180).toFixed(6)}, CPc = ${Math.cos(PITCH * Math.PI / 180).toFixed(6)};
vec2 frame(vec3 p) {
  float h = p.y - EYE_H, d = -p.z;
  float zc = h * SPc + d * CPc, yc = h * CPc - d * SPc;
  return vec2(${(FW / 2).toFixed(1)} + ${FOCAL.toFixed(3)} * p.x / zc, ${(FH / 2).toFixed(1)} - ${FOCAL.toFixed(3)} * yc / zc);
}
float ridge(float x) {
  float u = clamp((x - uX.x) / (uX.y - uX.x), 0.0, 1.0) * ${RES - 1}.0;
  float i = floor(u), t = u - i;
  float a = texture2D(uRidge, vec2((i + 0.5) / ${RES}.0, 0.5)).r;
  float b = texture2D(uRidge, vec2((min(i + 1.0, ${RES - 1}.0) + 0.5) / ${RES}.0, 0.5)).r;
  return mix(a, b, t);
}
void main() {
  vec2 f = frame(vWorld);
  float r = ridge(f.x);
  float dy = f.y - r;                                  // px below the ridgeline
  float cov = clamp(dy * 0.8 + 0.5, 0.0, 1.0);
  if (dy < 0.0) discard;                              // opaque: the edge is antialiased by MSAA
  // the slope of the ridge (+: falling to the right, facing the afterglow)
  float s = clamp((ridge(f.x + 4.0) - ridge(f.x - 4.0)) / 8.0, -2.0, 2.0);
  // spurs and gullies: a field that runs down the fall line (sheared by the slope)
  vec2 q = vec2(f.x * 0.032 - dy * (0.35 + s * 0.6) * 0.032, dy * 0.009) + vec2(uSeed, 0.0);
  float g = fbm(q);
  float gx = fbm(q + vec2(0.06, 0.0)) - g;
  float lt = 0.3 + 0.28 * clamp(s * 1.2, -1.0, 1.0) + clamp(gx * 5.0, -0.4, 0.4) * uDetail + (g - 0.5) * 0.4 * uDetail;
  lt = min(max(lt, 0.0), 1.0);
  vec3 col = uShadow + (uBody - uShadow) * min(lt * 2.0, 1.0) + (uLit - uBody) * max(lt * 2.0 - 1.0, 0.0);
  // the ridge crest catches a little sky
  col = mix(col, uLit, (1.0 - min(max(dy / 4.0, 0.0), 1.0)) * 0.35);
  // mist: in the gullies and along the foot (toward the sea horizon), uneven
  vec3 d = normalize(vWorld - cameraPosition);
  vec3 hz = hazeColor(d);
  float foot = min(max((f.y - 470.0) / 90.0, 0.0), 1.0);
  float mist = foot * (0.35 + 0.4 * fbm(vec2(f.x * 0.012, f.y * 0.05) + vec2(uSeed, 0.0))) + (1.0 - min(max((g - 0.3) / 0.25, 0.0), 1.0)) * 0.18 * uDetail;
  col = mix(col, hz, min(max(mist, 0.0), 0.8) * 0.5);
  col = mix(col, hz, uHaze);
  gl_FragColor = vec4(col, 1.0);
}
`;

// the ridgeline in JS: the authored profile, smoothly interpolated, broken by noise (shoulders, notches)
function hashf(x) { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hashf(i) + (hashf(i + 1) - hashf(i)) * u; }
function fbm1(x) { let s = 0, a = 0.5; for (let k = 0; k < 5; k++) { s += a * noise1(x); x = x * 2.03 + 1.7; a *= 0.5; } return s; }
function ridgeLine(pts, x, detail, seed) {
  let y = pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    if (x >= ax && x < bx) { const t = (x - ax) / (bx - ax); y = ay + (by - ay) * t * t * (3 - 2 * t); }
  }
  const last = pts[pts.length - 1];
  if (x >= last[0]) y = last[1] + (x - last[0]) * 0.4;
  return y + detail * (11 * (fbm1(x * 0.011 + seed) - 0.5) + 3.5 * (noise1(x * 0.07 + seed) - 0.5));
}

export function createRanges(THREE) {
  const group = new THREE.Group();
  group.name = 'far ranges';
  const mats = [], texs = [];
  RANGES.forEach((R, i) => {
    const xs = R.pts.map((p) => p[0]), ys = R.pts.map((p) => p[1]);
    const x0 = Math.min(...xs) - 10, x1 = Math.max(...xs) + 40, y0 = Math.min(...ys) - 18, y1 = 620;
    // a quad on the plane z = −d covering that frame box
    const c = [atDistance(x0, y0, R.d), atDistance(x1, y0, R.d), atDistance(x0, y1, R.d), atDistance(x1, y1, R.d)];
    const data = new Float32Array(RES * 4);
    for (let k = 0; k < RES; k++) data[k * 4] = ridgeLine(R.pts, x0 + (x1 - x0) * k / (RES - 1), R.detail, i * 17.3);
    const tex = new THREE.DataTexture(data, RES, 1, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    texs.push(tex);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.flat()), 3));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uRidge: { value: tex }, uX: { value: new THREE.Vector2(x0, x1) },
        uShadow: { value: new THREE.Color(...R.cols[0]) }, uBody: { value: new THREE.Color(...R.cols[1]) }, uLit: { value: new THREE.Color(...R.cols[2]) },
        uHaze: { value: R.haze }, uDetail: { value: R.detail }, uSeed: { value: i * 17.3 },
      },
      transparent: false, depthWrite: true,
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `range ${i}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 20 + i;        // nearest first; drawn before the sky (early-z)
    group.add(mesh);
  });
  return {
    group,
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose()); },
  };
}
