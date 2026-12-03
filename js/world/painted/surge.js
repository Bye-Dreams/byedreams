// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — white water on the rocks (js/world/painted/surge.js, v11b, cove builder).
//  When a breaking crest reaches a rock in the surf, a SHEET of white water climbs the rock's seaward face and
//  rises over it (a frothy curtain with a ragged, billowing top), hangs for a moment, then collapses into
//  falling streaks and drains away as a foam ring on the water around the rock's foot (the water shader reads
//  the same hit times: setRockWash). The droplets thrown off it come from water-spray.js (index.js).
//  One camera-facing card per surf rock behind the rock (the rock hides the curtain's foot, so the water is
//  seen breaking ON it); lit like the cove's foam (the sky, the afterglow), never glowing.
//    createSurge(THREE, rocks) → { group, hit(i, t, strength), update(t), wash() → Vector4[], dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';

const VERT = /* glsl */`
attribute vec2 aQ;              // x −1..1 across, y 0..1 up
varying vec2 vQ;
varying vec3 vWorld;
uniform vec3 uBase;
uniform vec2 uSize;             // width (m), max height (m)
void main() {
  vQ = aQ;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  right = normalize(vec3(right.x, 0.0, right.z));
  vec3 p = uBase + right * aQ.x * uSize.x * 0.5 + vec3(0.0, aQ.y * uSize.y, 0.0);
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;
const FRAG = /* glsl */`
precision highp float;
uniform float uTime, uHit, uStrength, uSeed;
varying vec2 vQ;
varying vec3 vWorld;
${COMMON_GLSL}
void main() {
  float age = uTime - uHit;
  if (age < 0.0 || age > 3.2) discard;
  float k = clamp(uStrength, 0.25, 1.2);
  // the sheet climbs fast, hangs, then slumps (its top falls back faster than it rose)
  float rise = 1.0 - exp(-age / 0.16);
  float slump = sstep(0.55, 2.1, age);
  float topH = min(k, 1.0) * 0.9 * (rise * (1.0 - 0.85 * slump));     // ≤ 0.9 of the card: never cut by its top
  float x = vQ.x;
  float prof = pow(max(1.0 - x * x, 0.0), 0.55);
  // a ragged, billowing top: lobes that grow with the sheet, different every hit
  float lob = vnoise(vec2(x * 3.2 + uSeed, age * 0.9)) * 0.55 + vnoise(vec2(x * 9.0 - uSeed, age * 1.7)) * 0.3;
  float top = topH * prof * (0.62 + 0.5 * lob);
  float y = vQ.y;
  // froth: bubbles and holes, coarser and more open as it collapses into falling streaks
  float froth = vnoise(vQ * vec2(7.0, 11.0) + vec2(uSeed, -age * 2.4)) * 0.6 + vnoise(vQ * vec2(17.0, 25.0) + vec2(-uSeed, -age * 4.0)) * 0.4;
  float streak = vnoise(vec2(x * 22.0 + uSeed, y * 2.0 - age * 6.0));
  float body = sstep(top, top - 0.12 - 0.1 * lob, y);
  float a = body * sstep(0.3 + 0.3 * slump, 0.4 + 0.3 * slump, froth + 0.25 * (1.0 - y / max(top, 0.05)));   // crisp froth, not smoke
  // collapse: the upper sheet breaks into falling runnels
  a *= mix(1.0, sstep(0.55, 0.65, streak), slump * sstep(0.2, 0.8, y / max(topH, 0.05)));
  a *= (1.0 - sstep(1.6, 3.2, age)) * sstep(0.0, 0.05, age);
  a *= sstep(1.0, 0.82, abs(x));
  if (a < 0.01) discard;
  // lit like the breakers: sky-lit lavender white, the afterglow warming the right-facing billows, the inner
  // froth a cooler grey-violet
  vec3 c = vec3(0.30, 0.31, 0.43) * mix(0.62, 1.08, sstep(0.3, 0.85, froth)) + vec3(0.12, 0.06, 0.07) * sstep(0.0, 0.8, x) * 0.6;
  c = applyAir(c, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(c * (1.0 + 0.15 * sstep(0.6, 0.9, froth)), a);
}
`;

export function createSurge(THREE, rocks) {
  const group = new THREE.Group();
  group.name = 'surge';
  const items = [];
  const geo = new THREE.BufferGeometry();
  const q = [], idx = [];
  const NX = 8, NY = 6;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) q.push(-1 + (2 * i) / NX, j / NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; idx.push(a, a + 1, a + NX + 1, a + 1, a + NX + 2, a + NX + 1); }
  geo.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(q.length / 2 * 3), 3));
  geo.setIndex(idx);
  rocks.forEach((r, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uBase: { value: new THREE.Vector3(r.x, Math.max(-0.1, r.y - 0.1), r.z - r.width * 0.28) },
        uSize: { value: new THREE.Vector2(r.width * 0.95, r.height * 1.15 + 0.7) },   // the rock's own scale: a burst on it, not a cloud over it
        uTime: { value: 0 }, uHit: { value: -1e4 }, uStrength: { value: 0 }, uSeed: { value: i * 7.31 },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `surge ${r.id}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 14;
    group.add(mesh);
    items.push({ r, mat, hit: -1e4, k: 0 });
  });
  const wash = items.map(() => new THREE.Vector4(0, 0, 0, -1e4));
  items.forEach((it, i) => wash[i].set(it.r.x, -it.r.z, it.r.width * 0.62, -1e4));
  return {
    group, items,
    hit(i, t, strength) {
      const it = items[i];
      if (!it) return;
      it.hit = t; it.k = strength;
      it.mat.uniforms.uHit.value = t;
      it.mat.uniforms.uStrength.value = strength;
      it.mat.uniforms.uSeed.value = (it.mat.uniforms.uSeed.value + 3.7) % 100;
      wash[i].w = t;
    },
    update(t) { for (const it of items) it.mat.uniforms.uTime.value = t; },
    wash: () => wash,
    dispose() { geo.dispose(); items.forEach((it) => it.mat.dispose()); },
  };
}
