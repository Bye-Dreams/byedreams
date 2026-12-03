// ─────────────────────────────────────────────────────────────────────────────
//  Home cove — a few fireflies by the Notes trees (v11n, docs/BRIEF_V11.md Part P: "put some fireflies closer
//  towards that tree that would lead us to Notes"; this owner request overrides the banned list's "fantasy particles"
//  for these few points only). The approach is js/worlds/notes-fireflies.js's, cut down for the cove:
//
//  Six tiny warm yellow-green points: a 1–2 px core and a 2–4 px soft falloff, no halo, dimmer than the brightest
//  stars. They wander slowly round homes by the right-hand trees (the Notes hotspot) and along the dry sand that leads
//  toward them, 0.4–3 m up; each blinks slowly and irregularly (a 0.4–0.9 s glow every 3–8 s, then down to a faint
//  ember), the far ones dimmed into the night air. Depth-tested (the rock and the leaves hide them), additive, never
//  in the water's side passes (LAYERS.NO_REFLECT). Motion "still" / reduced motion: a few steady dim points.
//  One instanced draw of 6 quads; the simulation is a few lines on the CPU per frame.
//
//    createCoveFireflies(THREE, { env, heightAt, homes, layer }) → { object, update(t, dt), dispose() }
//      homes: [[x, z, height above the ground], …] world positions (vegetation.js picks them by the trees)
// ─────────────────────────────────────────────────────────────────────────────

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const VS = /* glsl */`
in vec4 iP;            // world x, y, z, brightness 0..1
uniform float uPxScale;
out vec2 vQ;
out float vB;
out float vDepth;
void main() {
  vec4 vc = viewMatrix * vec4(iP.xyz, 1.0);
  float depth = -vc.z;
  float px = depth / uPxScale;             // one device px at this depth
  vc.xy += position.xy * 10.0 * px;        // ±5 px: core and falloff
  vQ = position.xy * 10.0; vB = iP.w; vDepth = depth;
  gl_Position = projectionMatrix * vc;
}`;
const FS = /* glsl */`
precision highp float;
in vec2 vQ;
in float vB;
in float vDepth;
out vec4 fragColor;
void main() {
  float r = length(vQ);
  float core = 1.0 - smoothstep(0.6, 1.7, r);
  float fall = exp(-r * r / 7.0) * 0.25;
  float a = (core + fall) * vB;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.62, 0.8, 0.2), vec3(0.95, 0.98, 0.6), core * core);
  float air = exp(-vDepth * 0.006);        // the far ones sink into the night air
  fragColor = vec4(col * a * (0.25 + 0.45 * air), 1.0);   // (additive)
}`;

export function createCoveFireflies(THREE, { env, heightAt, homes, layer = 0 }) {
  const R = rng(7781);
  const F = homes.map(([x, z, hh]) => ({
    hx: x, hz: z, hh, x, z, y: heightAt(x, z) + hh, vx: 0, vy: 0, vz: 0,
    ph: [R() * 6.28, R() * 6.28, R() * 6.28], fr: [lerp(0.012, 0.03, R()), lerp(0.01, 0.026, R()), lerp(0.025, 0.05, R())],
    rad: lerp(0.8, 2.0, R()), next: lerp(0.5, 6, R()), dur: 0.6, t0: -99, peak: 1,
    steady: R() < 0.5 ? lerp(0.3, 0.45, R()) : 0,
  }));
  const N = F.length;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const buf = new Float32Array(N * 4);
  const attr = new THREE.InstancedBufferAttribute(buf, 4);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iP', attr);
  geo.instanceCount = N;
  const uPxScale = { value: 900 };
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: { uPxScale },
    transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  mat.name = 'cove-fireflies';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'veg-fireflies';
  mesh.frustumCulled = false;
  mesh.renderOrder = 120;
  mesh.layers.set(layer);
  const sz = new THREE.Vector2();
  mesh.onBeforeRender = (r, s, c) => {
    // device px per metre at 1 m depth (the points stay a fixed few pixels at any distance)
    r.getDrawingBufferSize(sz);
    if (c && c.isPerspectiveCamera) uPxScale.value = sz.y / (2 * Math.tan((c.fov * Math.PI) / 360) / (c.zoom || 1));
  };
  F.forEach((f, i) => buf.set([f.x, f.y, f.z, 0], i * 4));
  attr.needsUpdate = true;

  function update(t, dtIn) {
    const still = env.reducedMotion || env.motion === 'still';
    const dt = clamp(Number(dtIn) || 0, 0, 0.1);
    for (let i = 0; i < N; i++) {
      const f = F[i];
      let b;
      if (still) {
        f.x = f.hx; f.z = f.hz; f.y = heightAt(f.hx, f.hz) + f.hh;
        b = f.steady;
      } else {
        // a slow loop round its home, bobbing a little; a spring with damping (no snapping), speed capped low
        const tx = f.hx + f.rad * Math.sin(t * f.fr[0] * 6.283 + f.ph[0]) + 0.4 * Math.sin(t * f.fr[2] * 6.283 * 1.7 + f.ph[2]);
        const tz = f.hz + f.rad * 0.8 * Math.sin(t * f.fr[1] * 6.283 + f.ph[1]);
        const ty = heightAt(tx, tz) + f.hh * (0.85 + 0.25 * Math.sin(t * f.fr[2] * 6.283 + f.ph[0]));
        const damp = Math.exp(-1.2 * dt);
        f.vx = (f.vx + (tx - f.x) * 0.25 * dt) * damp; f.vy = (f.vy + (ty - f.y) * 0.35 * dt) * damp; f.vz = (f.vz + (tz - f.z) * 0.25 * dt) * damp;
        const sp = Math.hypot(f.vx, f.vy, f.vz), vmax = 0.3;
        if (sp > vmax) { f.vx *= vmax / sp; f.vy *= vmax / sp; f.vz *= vmax / sp; }
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        f.y = Math.max(f.y, heightAt(f.x, f.z) + 0.2);
        // blink: a slow glow every 3–8 s, then a faint ember
        if (t < f.t0 - 1 || t > f.next + 40) f.next = t + lerp(0.5, 5, R());
        if (t >= f.next && f.t0 < f.next) { f.t0 = f.next; f.dur = lerp(0.4, 0.9, R()); f.peak = lerp(0.8, 1.0, R()); f.next = f.t0 + f.dur + lerp(3, 8, R()); }
        const k = (t - f.t0) / f.dur;
        b = 0.22 + (k >= 0 && k <= 1 ? (f.peak - 0.22) * Math.sin(Math.PI * k) ** 2 : 0);
      }
      buf[i * 4] = f.x; buf[i * 4 + 1] = f.y; buf[i * 4 + 2] = f.z; buf[i * 4 + 3] = b;
    }
    attr.needsUpdate = true;
  }
  return { object: mesh, update, count: N, dispose() { geo.dispose(); mat.dispose(); } };
}
