// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the rocks (js/world/painted/rocks.js, v11b, cove builder).
//  Scanned boulders (Poly Haven rock_moss_set_02 and namaqualand_boulder_05, CC0; packed by
//  tools/cove_painted_rocks.py) placed where 36 has its soft dark rounded rocks (layout from
//  tools/cove_painted_land.py → land.json 'rocks'). Painted, not plastic: the scan's albedo only as a
//  low-contrast break-up under 36's charcoal-indigo, the detail normal softened with distance, a pale moss /
//  lichen bloom on the tops catching the sky, wet and glossy where the swash reaches, an occlusion skirt where
//  they sink into the sand (no floating), the shared light and air.
//    createRocks(THREE, { layout, loadGLTF }) → Promise<{ group, rocks, update(t, level), dispose() }>
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';

const DIR = 'assets/cove-painted/rocks/';

const VERT = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLocalY;
uniform float uHeight;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vUv = uv;
  vLocalY = position.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap, uNor;
uniform float uHeight;          // model-space height (for the skirt)
uniform float uLevel;           // swash level now (m)
uniform float uWetTop;          // highest wet level recently (m)
uniform float uSeed;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec2 vUv;
varying float vLocalY;
${COMMON_GLSL}
vec3 perturb(vec3 n, vec3 p, vec2 uv, vec3 tn, float k) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p);
  vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n), dp1perp = cross(n, dp1);
  vec3 T = dp2perp * du1.x + dp1perp * du2.x;
  vec3 B = dp2perp * du1.y + dp1perp * du2.y;
  float inv = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  return normalize(mix(n, mat3(T * inv, B * inv, n) * tn, k));
}
void main() {
  vec3 n = normalize(vNormal);
  float dist = length(vWorld - cameraPosition);
  vec3 tn = texture2D(uNor, vUv).xyz * 2.0 - 1.0;
  n = perturb(n, vWorld, vUv, tn, 1.0 * (1.0 - sstep(25.0, 140.0, dist)));
  vec3 tex = texture2D(uMap, vUv).rgb;
  float l = luma(tex);
  // 36's rocks: charcoal-indigo, the scan only a soft break-up
  // the scan's own pits, cracks and grain carry through (a weathered boulder, not a smooth lump)
  float cav = sstep(0.35, 1.0, tn.z);
  vec3 alb = vec3(0.10, 0.11, 0.145) * (0.4 + 1.35 * l) * mix(0.55, 1.0, cav);
  // moss / lichen bloom on the tops (cool sage), patchy
  float top = sstep(0.45, 0.95, n.y) * sstep(0.35, 0.65, fbm3(vWorld.xz * 1.7 + uSeed));
  alb = mix(alb, vec3(0.17, 0.18, 0.175) * (0.7 + 0.6 * l), top * 0.75);
  // wet near the water: darker, with a sky sheen
  float wet = sstep(uWetTop + 0.15, uWetTop - 0.05, vWorld.y);
  alb *= mix(1.0, 0.6, wet);
  float skirt = sstep(0.0, 0.32 * uHeight, vLocalY);
  float ao = mix(0.35, 1.0, skirt);
  vec3 col = shade(alb, n, ao, 0.25);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 R = reflect(-V, n);
  float F = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  col += skyBase(normalize(vec3(R.x, abs(R.y), R.z))) * F * (0.12 + 0.6 * wet) * ao;
  // soft silhouettes: the last pixel of the rim lifts toward the air behind (no cut-out edge)
  col = applyAir(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

export async function createRocks(THREE, { layout, loadGLTF }) {
  const loader = new THREE.TextureLoader();
  const load = (f, srgb) => new Promise((res, rej) => loader.load(DIR + f, (t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    res(t);
  }, undefined, rej));
  const [gltf, mossD, mossN, namaD, namaN] = await Promise.all([
    loadGLTF(DIR + 'rocks.glb'), load('moss-diff.jpg', true), load('moss-nor.jpg'), load('nama-diff.jpg', true), load('nama-nor.jpg'),
  ]);
  const geos = {};
  gltf.scene.traverse((o) => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); geos[o.name] = o.geometry; } });
  const group = new THREE.Group();
  group.name = 'rocks';
  const mats = [];
  const shared = { uLevel: { value: 0 }, uWetTop: { value: 0.3 } };
  const rocks = [];
  for (const r of layout) {
    const geo = geos[r.model];
    if (!geo) continue;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const ex = bb.max.x - bb.min.x, ey = bb.max.y - bb.min.y, ez = bb.max.z - bb.min.z;
    const nama = r.model === 'nama05';
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...shared, uMap: { value: nama ? namaD : mossD }, uNor: { value: nama ? namaN : mossN }, uHeight: { value: ey }, uSeed: { value: rocks.length * 3.7 } },
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `rock ${r.id}`;
    // width across the view (the footprint's larger side after the turn), height as composed; sunk a little
    const sxz = r.width / Math.max(ex, ez);
    const sy = (r.height * 1.12) / ey;
    mesh.scale.set(sxz, sy, sxz);
    mesh.rotation.y = r.yaw;
    mesh.position.set(r.x, r.y - r.height * 0.1, r.z);
    group.add(mesh);
    rocks.push({ ...r, mesh, top: r.y + r.height });
  }
  return {
    group, rocks,
    update(level, wetTop) { shared.uLevel.value = level; shared.uWetTop.value = wetTop; },
    dispose() { Object.values(geos).forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); [mossD, mossN, namaD, namaN].forEach((t) => t.dispose()); },
  };
}
