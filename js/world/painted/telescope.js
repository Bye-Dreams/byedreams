// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove's telescope — js/world/painted/telescope.js (v11b, owner: cove builder).
//  The existing brass refractor (js/world/props/telescope.js buildTelescope, read-only reuse) standing on the
//  dark rock at the lower right (36's rock), its feet planted on the scanned rock's real surface (a ray cast
//  down onto the rock mesh), drawn in the main MSAA pass with the cove's ONE light model (common.js: the
//  western afterglow as key, the indigo dome and the sand as fill, a cool rim, the shared air), so it sits in
//  the scene rather than on it. Hover → a faint lift of the brass (no glow). The first pass's plate telescope
//  lives on in js/world/plate/telescope.js.
//    createTelescope(THREE, { at, aimAt, rock }) → { group, info, box(camera), setHover(on), update(dt), dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { Parts } from '../props/kit.js';
import { buildTelescope } from '../props/telescope.js';
import { COMMON_GLSL } from './common.js';

const VERT = /* glsl */`
attribute vec4 aFx;
attribute float aAo;
varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec4 vFx; varying float vAo;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vC = color; vFx = aFx; vAo = aAo;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const FRAG = /* glsl */`
precision highp float;
uniform float uHover;
varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec4 vFx; varying float vAo;
${COMMON_GLSL}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  float rough = clamp(vFx.y, 0.05, 1.0), metal = clamp(vFx.z, 0.0, 1.0);
  // the kit's colours are sRGB-ish albedo: to linear, a little desaturated into the blue hour
  vec3 alb = pow(max(vC, 0.0), vec3(2.2));
  alb = mix(vec3(luma(alb)), alb, 0.6);
  vec3 col = shade(alb, N, mix(0.55, 1.0, vAo), 0.25) * mix(1.0, 0.45, metal);
  // metal: the sky mirrored (the bright western band low, the indigo dome up), tinted by the brass
  vec3 R = reflect(-V, N);
  vec3 env = skyBase(normalize(vec3(R.x, abs(R.y) * 0.8 + 0.03, R.z)));
  float F = mix(0.04, 1.0, metal) + (1.0 - mix(0.04, 1.0, metal)) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += env * mix(vec3(1.0), alb * 2.4, metal) * F * (1.0 - rough * 0.6) * mix(0.6, 1.0, vAo);
  // a soft highlight from the afterglow on the brass
  vec3 H = normalize(KEY_DIR + V);
  col += KEY_COL * alb * 3.0 * metal * pow(max(dot(N, H), 0.0), mix(12.0, 90.0, 1.0 - rough)) * (1.0 - rough);
  col *= 1.0 + 0.35 * uHover;
  col = applyAir(col, vW, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

const SCALE = 0.9;       // a little under the kit's size: the big boulder now sits nearer the viewer

export function createTelescope(THREE, { at, aimAt, rock }) {
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  if (rock) rock.updateMatrixWorld(true);
  // the kit builds at its own size in a frame shrunk by 1/SCALE about `at`; the group is then scaled back up,
  // so the probe answers in that frame and every foot still lands on the rock's real surface
  const [bx, by, bz] = at;
  const probeWorld = (x, z, fallback) => {
    if (!rock) return fallback;
    ray.set(new THREE.Vector3(x, (fallback || 0) + 6, z), down);
    const hit = ray.intersectObject(rock, false)[0];
    return hit ? hit.point.y : fallback;
  };
  const probe = {
    top(id, x, z, fallback) {
      const fw = fallback == null ? fallback : by + (fallback - by) * SCALE;
      const y = probeWorld(bx + (x - bx) * SCALE, bz + (z - bz) * SCALE, fw);
      return y == null ? y : by + (y - by) / SCALE;
    },
  };
  const parts = new Parts();
  const info = buildTelescope({ parts, probe }, { at, aimAt });
  const uniforms = { uHover: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, vertexColors: true });
  const group = parts.build({ atlas: mat }, { cast: false, receive: false, name: 'telescope' });
  group.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.renderOrder = 12; } });
  group.scale.setScalar(SCALE);
  group.position.set(bx * (1 - SCALE), by * (1 - SCALE), bz * (1 - SCALE));
  group.updateMatrixWorld(true);
  const toWorld = (v) => new THREE.Vector3(bx + (v.x - bx) * SCALE, by + (v.y - by) * SCALE, bz + (v.z - bz) * SCALE);
  const feet = (info.feet || []).map(toWorld);
  // a soft contact shade on the rock under the tripod and at each foot (the instrument stands, it does not float)
  {
    const pts = [];
    const c = feet.length ? feet.reduce((a, f) => a.add(f), new THREE.Vector3()).multiplyScalar(1 / feet.length) : toWorld(new THREE.Vector3(bx, by, bz));
    pts.push([c.x, c.y, c.z, 0.62 * SCALE, 0.32]);
    for (const f of feet) pts.push([f.x, f.y, f.z, 0.11, 0.55]);
    const pos = [], uv = [], idx = [];
    pts.forEach(([x, y, z, r, k], i) => {
      const y0 = (rock ? probeWorld(x, z, y) : y) + 0.025;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + u * r, y0, z + v * r); uv.push(u, v, k); }
      const b = i * 4; idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(uv, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec3 aQ; varying vec3 vQ; void main(){ vQ = aQ; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vQ; void main(){ float r = length(vQ.xy); float a = (1.0 - smoothstep(0.15, 1.0, r)) * vQ.z; if (a < 0.003) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const shade = new THREE.Mesh(g, m);
    shade.name = 'telescope contact shade'; shade.frustumCulled = false; shade.renderOrder = 11;
    group.userData.shade = shade;
  }
  const bbox = new THREE.Box3().setFromObject(group);
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push(new THREE.Vector3(i & 1 ? bbox.max.x : bbox.min.x, i & 2 ? bbox.max.y : bbox.min.y, i & 4 ? bbox.max.z : bbox.min.z));
  const tmp = new THREE.Vector3();
  let hover = 0, target = 0;
  const root = new THREE.Group();
  root.name = 'telescope';
  root.add(group, group.userData.shade);
  return {
    group: root, info, bbox, feet,
    /** the screen box (window px) of the model through the fixed camera */
    box(camera) {
      camera.updateMatrixWorld();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of corners) {
        tmp.copy(c).project(camera);
        const sx = (tmp.x * 0.5 + 0.5) * innerWidth, sy = (0.5 - tmp.y * 0.5) * innerHeight;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    },
    setHover(on) { target = on ? 1 : 0; },
    update(dt) { hover += (target - hover) * (1 - Math.exp(-(dt || 0) / 0.25)); uniforms.uHover.value = hover; },
    dispose() { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== mat) o.material.dispose(); }); mat.dispose(); },
  };
}
