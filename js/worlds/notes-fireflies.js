// ─────────────────────────────────────────────────────────────────────────────
//  Notes canopy — fireflies (js/worlds/notes-fireflies.js), v11j (docs/BRIEF_V11.md Part N: "a few beautiful
//  fireflies ... not too many ... not way too bright, definitely balance"; this owner request overrides the banned
//  list's "fantasy particles" for Notes only)
//
//  A few (16, about 8–12 on screen, spread over the meadow; some low in the grass or behind the tree) tiny warm yellow-green points:
//  a 1–2 px core and a 2–4 px soft falloff, no halo, dimmer than the brightest stars. Each blinks slowly and
//  irregularly (a 0.3–0.8 s glow every 2–6 s, then down to a faint ember) and wanders low over the meadow (0.3–1.5 m above
//  the grass), spread across the meadow and its depth (v11j Part P: half as fast as before, not in one cluster). They are depth-
//  tested against the meadow (some sit partly behind blades) and never drawn over the prompt or the header.
//  The pointer nudges them: the near ones ease away from it and circle a little (a spring and damping, no
//  snapping); with no pointer they just wander. Motion "still" (uMotion 0): a few steady dim points, no drift,
//  no blink.
//  The simulation is tiny (14 points, on the CPU each frame); one instanced draw of 14 quads.
//
//    createFireflies(THREE, { heightAt, S2W, uniforms, promptW }) → { object, update(t), dispose() }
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
  // the quad spans ±5 device px (core and falloff); held in pixels at any distance
  float px = depth / uPxScale;
  vc.xy += position.xy * 10.0 * px;
  vQ = position.xy * 10.0; vB = iP.w; vDepth = depth;
  gl_Position = projectionMatrix * vc;
}`;
const FS = /* glsl */`
precision highp float;
in vec2 vQ;
in float vB;
in float vDepth;
uniform vec3 cFog;
uniform float uFogK;
out vec4 fragColor;
void main() {
  float r = length(vQ);                                   // device px from the centre
  float core = 1.0 - smoothstep(0.7, 1.9, r);
  float fall = exp(-r * r / 8.0) * 0.3;                   // ~2–4 px soft falloff, no halo
  float a = (core + fall) * vB;
  if (a < 0.004) discard;
  // warm yellow-green, a little whiter in the core; the far ones dimmed into the night air
  vec3 col = mix(vec3(0.7, 0.88, 0.22), vec3(0.98, 1.0, 0.62), core * core);
  float fogA = exp(-vDepth * uFogK * 0.8);
  fragColor = vec4(col * a * (0.35 + 0.65 * fogA), 1.0);  // (additive)
}`;

export function createFireflies(THREE, { heightAt, S2W, uniforms, fog }) {
  const R = rng(5150);
  const N = 16;
  // homes: [design u, d (m), height above the grass (m)]: the middle distance, by the tree and on the left, a few in
  // its shade, two low in the grass (half hidden), one or two on the right
  // (Part P: "should move slower and they should be around, not only there") spread over the whole meadow and its
  // depth: by the tree, the left, the centre's sides (the prompt itself stays clear), the right, near and far
  const HOMES = [
    [0.12, 5.2, 0.9], [0.17, 7.4, 1.3], [0.24, 4.4, 0.5], [0.1, 3.8, 0.35],              // by the tree, the left
    [0.33, 9.5, 0.9], [0.4, 6.2, 0.6], [0.36, 14.0, 0.8],                                  // the centre's left side
    [0.5, 12.0, 0.7], [0.62, 16.0, 0.9],                                                    // far out in the middle (above the prompt's line)
    [0.7, 5.6, 0.55], [0.76, 9.0, 1.0], [0.88, 6.4, 0.6], [0.95, 11.0, 0.8], [0.84, 3.6, 0.3], // the right, near and far
    [0.28, 2.8, 0.25], [0.58, 20.0, 1.1],
  ];
  const F = HOMES.map(([u, d0, hh]) => {
    const p = S2W(u, 0.82, d0);
    const x = p[0], d = -p[2];
    const y = heightAt(x, d) + hh;
    return {
      hx: x, hd: d, hh, x, y, d, vx: 0, vy: 0, vd: 0,
      ph: [R() * 6.28, R() * 6.28, R() * 6.28], fr: [lerp(0.02, 0.045, R()), lerp(0.016, 0.04, R()), lerp(0.035, 0.07, R())],
      rad: lerp(0.5, 1.2, R()), next: lerp(0.3, 5, R()), dur: lerp(0.3, 0.8, R()), t0: -9, peak: lerp(0.85, 1.1, R()),
      steady: R() < 0.45 ? lerp(0.3, 0.45, R()) : 0,     // (still mode: a few steady dim points)
    };
  });

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const buf = new Float32Array(N * 4);
  const attr = new THREE.InstancedBufferAttribute(buf, 4);
  attr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iP', attr);
  geo.instanceCount = N;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS,
    uniforms: { uPxScale: uniforms.uPxScale, cFog: fog.color, uFogK: fog.k },
    transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 260;                // after the meadow's blended kinds; depth-tested against the grass
  let cam = null;
  mesh.onBeforeRender = (r, s, c) => { cam = c; };

  const v3 = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  let lastT = null;
  const place = () => { F.forEach((f, i) => { buf.set([f.x, f.y, -f.d, 0], i * 4); }); attr.needsUpdate = true; };
  place();

  function update(t) {
    const still = uniforms.uMotion.value < 0.5;
    const dt = lastT == null ? 0 : clamp(t - lastT, 0, 0.1);
    lastT = t;
    const P = uniforms.uPtr.value;
    if (cam) { right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1); }
    for (let i = 0; i < N; i++) {
      const f = F[i];
      let b;
      if (still) {
        f.x = f.hx; f.d = f.hd; f.y = heightAt(f.hx, f.hd) + f.hh;
        b = f.steady;
      } else {
        // wander: a slow loop round its home, bobbing a little
        const tx = f.hx + f.rad * Math.sin(t * f.fr[0] * 6.283 + f.ph[0]) + 0.3 * Math.sin(t * f.fr[2] * 6.283 * 1.7 + f.ph[2]);
        const td = f.hd + f.rad * 0.8 * Math.sin(t * f.fr[1] * 6.283 + f.ph[1]);
        const ty = heightAt(tx, td) + f.hh * (0.85 + 0.25 * Math.sin(t * f.fr[2] * 6.283 + f.ph[0]));
        let ax = (tx - f.x) * 0.3, ay = (ty - f.y) * 0.4, ad = (td - f.d) * 0.3;
        // a push in screen space (ndc x, y) turned into the world along the camera's right and up
        const push = (ox, oy) => { ax += right.x * ox + up.x * oy; ay += right.y * ox + up.y * oy; ad -= right.z * ox + up.z * oy; };
        if (cam) {
          v3.set(f.x, f.y, -f.d).project(cam);
          // the pointer: the near ones ease away and circle a little (stronger while it moves)
          const px = v3.x - P.x, py = (v3.y - P.y) * 0.6, dist = Math.hypot(px, py);
          if (dist < 0.28 && P.x > -2) {
            const k = (1 - dist / 0.28) ** 2 * (0.6 + 1.4 * Math.min(1, Math.abs(P.z))) * 0.8;
            const nx = px / (dist + 1e-4), ny = py / (dist + 1e-4);
            push(nx * k - ny * k * 0.6, ny * k + nx * k * 0.6);              // away, with a sideways turn
          }
          // the prompt and the header stay clear
          const qx = v3.x - 0.17, qy = (v3.y + 0.68) * 1.6, qd = Math.hypot(qx, qy);
          if (qd < 0.26) { const k = (1 - qd / 0.26) * 2.5; push((qx / (qd + 1e-4)) * k, (qy / (qd + 1e-4)) * k); }
          if (v3.y > 0.7) push(0, -(v3.y - 0.7) * 6);
        }
        const damp = Math.exp(-1.1 * dt);
        f.vx = (f.vx + ax * dt) * damp; f.vy = (f.vy + ay * dt) * damp; f.vd = (f.vd + ad * dt) * damp;
        const sp = Math.hypot(f.vx, f.vy, f.vd), vmax = 0.35;
        if (sp > vmax) { f.vx *= vmax / sp; f.vy *= vmax / sp; f.vd *= vmax / sp; }
        f.x += f.vx * dt; f.y += f.vy * dt; f.d += f.vd * dt;
        f.y = Math.max(f.y, heightAt(f.x, f.d) + 0.12);
        // blink: a slow glow every 2–6 s, then nearly off
        if (t < f.t0 - 1 || t > f.next + 30) { f.next = t + lerp(0.5, 4, Math.random()); }   // (clock jumped)
        if (t >= f.next && f.t0 < f.next) { f.t0 = f.next; f.dur = lerp(0.3, 0.8, Math.random()); f.peak = lerp(0.85, 1.1, Math.random()); f.next = f.t0 + f.dur + lerp(2, 6, Math.random()); }
        const k = (t - f.t0) / f.dur;
        // (between glows a faint ember stays, so a few are always seen as tiny dim points)
        b = 0.3 + (k >= 0 && k <= 1 ? (f.peak - 0.3) * Math.sin(Math.PI * k) ** 2 : 0);
      }
      buf[i * 4] = f.x; buf[i * 4 + 1] = f.y; buf[i * 4 + 2] = -f.d; buf[i * 4 + 3] = b;
    }
    attr.needsUpdate = true;
  }

  return { object: mesh, update, count: N, dispose() { geo.dispose(); mat.dispose(); } };
}
