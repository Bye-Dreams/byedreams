// ─────────────────────────────────────────────────────────────────────────────
//  Scene blow — js/worlds/scene-blow.js (v11 Part T, the owner, verbatim: "AFTER we've done our usual transition
//  stuff like with the clouds, or the leaves and stuff, there's an ACTUAL IN-SCENE of those leaves or grass and
//  stuff that are blowing away ... they should be more into lighting and they should be flying away into the scene
//  far away and become smaller and smaller, like you know, in perspective ... you can animate inside the scene
//  itself"; "those grass and whatever, it's also supposed to be flown away in 3D ... not necessarily from the grass")
//
//  When a world's way in has opened (worlds.js, the end of the passage's reveal), a gust goes through the world and
//  carries some of it away, INSIDE its 3D scene, in world space:
//    · the gust: one passing gust through the shared wind field (js/lib/wind-field.js uGustPulse, set on every
//      material of the scene that reads the field), so the meadow, the tree's leaves and the hill's grass bend with
//      it as its front crosses, left to right, and recover after it; the pieces are caught by the same front.
//    · where the pieces come from: never a visible spot in mid-air. Either real geometry: Notes' tree (actual
//      leaves of the canopy, sampled from its instanced leaf mesh: open leaves on the outside of the sprays),
//      Contact's hill (the camera's rays marched onto contact-hill.js heightAt(), a blade standing on it); or from
//      out of sight: blown in past the left edge of the frame (just outside it at their depth) or from behind the
//      camera, some crossing close to the eye.
//    · how they go: caught as the front reaches them, they sway and lift off slowly, gather speed and glide away on
//      the wind deep into the scene (Notes: toward the valley; Contact: over the hill's crest toward the clouds),
//      fluttering and tumbling, shrinking in perspective and fading into the haze; ~5 s in all.
//    · light, as the scene's own: Notes' leaves follow notes-tree.js's leaf shading (night tones of slate, teal and
//      dark olive, the face turned to the moon lifted to pale sage, green light through a backlit blade, the cool
//      moon rim on the edge, the far ones hazed toward the sky). Contact's blades take the hill's colours
//      (contact-hill.js HILL_COLORS: blue-grey to the cool sky tip, a sheen toward the moon; seed heads pale
//      lavender warmed peach by the crowns' last light) and its blue-hour haze.
//  One instanced mesh added to the world's scene (def.blowTarget() → { scene, camera, clock }) and removed when done
//  (or when the world is left): the world renders it with its own camera into its own target, depth-tested against
//  the meadow, the tree and the hill (no depth write), below the UI. Each piece is a camera-facing card turned in its
//  own plane, narrowed as it tumbles edge-on; all motion is in the vertex shader. Never under Still / reduced motion
//  (worlds.js does not start it).
//  createSceneBlow(THREE, renderer) → { prepare(name), start(name, target, { hold }), go(), update(name), stop(),
//                                       active, state() }
// ─────────────────────────────────────────────────────────────────────────────
import { loadTexture } from '../lib/assets.js';

export const BLOWS = {
  notes: { type: 'leaves', ms: 5600, url: 'assets/notes/leaf-atlas.webp', moon: [0.884, 0.152], fogFar: 46 },
  contact: { type: 'grass', ms: 5400, url: null, moon: [0.9075, 0.1267], fogFar: 62 },
};
const GUST = 0.18;                 // the share of the blow the gust's front takes to cross the frame (~1 s)
const PULSE = { strength: 1.0, speed: 16, from: 14 };   // the wind field's gust: m/s, starting m left of the eye

const VS = /* glsl */`
in vec4 aP;            // where it starts (world m), its size (m)
in vec4 aQ;            // its screen x there (the gust front; < 0: out of sight on the left), seed, seed 2, kind
in vec4 aW;            // where the wind takes it: direction (world, unit), how far (m)
in vec4 aR;            // rest angle (rad), how upright it rests (1: a blade standing in the grass), delay, unused
uniform float uK, uTime, uGust, uFogFar;
uniform vec3 uMoonV;
out vec2 vUv;
out vec3 vN;           // the card's normal (view space), tumbling
out float vDepth, vAlpha, vKind, vSeed;
void main() {
  vec3 P = aP.xyz;
  float s = aP.w, sx = aQ.x, r = aQ.y, r2 = aQ.z;
  // the front crosses the frame; a piece is caught as it arrives (out of sight on the left: at once) and sways
  float g = mix(-0.15, 1.2, clamp(uK / uGust, 0.0, 1.0));
  float near = exp(-pow((sx - g) / 0.16, 2.0));
  // then it lifts off slowly, gathers speed and glides away deep into the scene
  float st = clamp(uGust * 0.55 + 0.2 * clamp(sx, 0.0, 1.0) + aR.z, 0.0, 0.6);
  float tau = clamp((uK - st) / (1.0 - st), 0.0, 1.0);
  float tr = pow(tau, 1.7);
  vec3 dir = aW.xyz;
  float D = aW.w;
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 side = normalize(cross(dir, up) + vec3(1e-4, 0.0, 0.0));
  P += up * (0.06 * near * (0.5 + r));
  P += dir * D * tr + up * (D * 0.08 * sin(min(tau * 1.6, 1.0) * 1.5708));
  // flutter (a drifting leaf's side-slip and bob), larger as it travels
  P += side * (0.1 + 0.02 * D * tau) * sin(tau * 9.0 + r * 20.0) * tau + up * (0.06 + 0.01 * D * tau) * sin(tau * 13.0 + r2 * 11.0) * tau;
  // tumbling: the card's normal turns over (edge-on it narrows); at rest it faces the eye
  float sway = near * 0.7 * sin(uTime * 8.0 + r * 5.0);
  float spin = min(1.0, tau * 3.0);
  float ph = (r - 0.5) * 0.8 * spin + tau * (7.0 + 9.0 * r) + sway * 0.6;
  float th = (r2 - 0.5) * 0.8 * spin + tau * (5.0 + 7.0 * r2) * (r2 > 0.5 ? 1.0 : -1.0);
  vec3 nl = vec3(sin(ph) * cos(th), sin(th), cos(ph) * cos(th));
  // (a free leaf turns its face up into the sky's light more often than not)
  nl = normalize(nl + uMoonV * 0.45 * spin + vec3(0.0, 0.0, 0.25));
  float ang = mix(aR.x, aR.x * 0.3, aR.y) + tau * (2.5 + 4.0 * r) * (r > 0.5 ? 1.0 : -1.0) + 0.5 * sway * (1.0 - 0.6 * aR.y);
  vec4 mv = modelViewMatrix * vec4(P, 1.0);
  vec2 c = position.xy * vec2(s * KIND_W * max(0.2, abs(nl.z)), s);
  float ca = cos(ang), sa = sin(ang);
  mv.xy += vec2(c.x * ca - c.y * sa, c.x * sa + c.y * ca);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vN = nl;
  vDepth = -mv.z;
  vKind = aQ.w;
  vSeed = r;
  // fading only into the haze, far off (and any still left, at the very end, already small and hazed)
  vAlpha = (1.0 - smoothstep(uFogFar * 0.7, uFogFar, vDepth)) * (1.0 - smoothstep(0.93, 1.0, uK));
}`;

// Notes: notes-tree.js's leaf shading, for a free leaf out in the open
const FS_LEAVES = /* glsl */`
precision highp float;
in vec2 vUv;
in vec3 vN;
in float vDepth, vAlpha, vKind, vSeed;
out vec4 outColor;
uniform sampler2D tAtlas;
uniform vec3 uMoonV;                 // toward the moon, view space
uniform vec3 cHaze;
void main() {
  float k = floor(vKind + 0.5);
  vec2 cell = vec2(mod(k, 8.0), floor(k / 8.0));
  vec2 auv = vec2((cell.x + vUv.x) / 8.0, 1.0 - (cell.y + 1.0 - vUv.y) / 2.0);
  vec4 tx = texture(tAtlas, auv);
  float a = clamp((tx.a - 0.25) / 0.6, 0.0, 1.0);
  if (a < 0.02) discard;
  float l = dot(tx.rgb, vec3(0.3, 0.55, 0.15));
  float lm = dot(textureLod(tAtlas, auv, 3.5).rgb, vec3(0.3, 0.55, 0.15));
  float det = clamp((l - lm) * 4.0, -0.5, 0.5);
  float edgeF = clamp(1.0 - textureLod(tAtlas, auv, 2.5).a * 1.15, 0.0, 1.0);
  vec3 N = normalize(vN);
  float back = step(N.z, 0.0);
  if (back > 0.5) N = -N;                      // the face we see
  float face = dot(N, uMoonV);
  float trans = pow(clamp(-uMoonV.z, 0.0, 1.0), 2.0) * clamp(-face, 0.0, 1.0);
  float r2 = fract(vSeed * 13.7), r3 = fract(vSeed * 7.31), tone = fract(vSeed * 3.91);
  vec3 slate = vec3(0.105, 0.14, 0.215), teal = vec3(0.095, 0.15, 0.185), olive = vec3(0.12, 0.145, 0.14);
  vec3 dark = tone < 0.45 ? mix(slate, teal, tone / 0.45) : mix(teal, olive, (tone - 0.45) / 0.55);
  dark *= (0.82 + 0.22 * r2) * (0.75 + 0.8 * l);         // open leaves: the canopy's outer, lighter ones
  vec3 litC = mix(vec3(0.33, 0.37, 0.32), vec3(0.42, 0.45, 0.28), step(0.72, r3));
  float f = clamp(face, 0.0, 1.0) * (0.8 + 0.4 * step(0.5, fract(vSeed * 5.31)));
  vec3 col = mix(dark, litC * (0.5 + 0.8 * l), clamp(f * 1.6, 0.0, 0.9));
  col = mix(col, vec3(dot(col, vec3(0.33))) * vec3(1.0, 1.06, 1.08) * 1.3, back * 0.45);
  col *= 1.0 + det * 2.2;
  col += vec3(0.02, 0.025, 0.035) * clamp(face, 0.0, 1.0);
  col += vec3(0.07, 0.1, 0.06) * trans * (0.3 + l) * 2.6;
  float backS = 0.35 + 0.65 * pow(clamp(-uMoonV.z * 0.5 + 0.5, 0.0, 1.0), 2.0);
  col += vec3(0.3, 0.36, 0.4) * edgeF * backS * (0.6 + 0.4 * l);
  // near and far: as the canopy's leaves, then on into the night's haze as it goes deep into the scene
  col *= mix(0.85, 1.0, smoothstep(3.0, 6.0, vDepth));
  col = mix(col, cHaze, smoothstep(6.5, 13.0, vDepth) * 0.42 + 0.04 + 0.4 * smoothstep(13.0, 40.0, vDepth));
  float al = a * vAlpha;
  outColor = vec4(col * al, al);
}`;

// Contact: the hill's own grass colours (contact-hill.js HILL_COLORS), its blue-hour haze
const FS_GRASS = /* glsl */`
precision highp float;
in vec2 vUv;
in vec3 vN;
in float vDepth, vAlpha, vKind, vSeed;
out vec4 outColor;
uniform vec3 uMoonV;
uniform vec3 cDark, cMid, cTip, cSheen, cPlume, cPlumeLit, cFog;
float h1(float n) { return fract(sin(n * 91.345) * 47453.17); }
void main() {
  float v = vUv.y, u = vUv.x - 0.5;
  float bend = (vSeed - 0.5) * 0.6;
  float cx = bend * v * v;
  float a, side;
  vec3 N = normalize(vN);
  if (N.z < 0.0) N = -N;
  float face = dot(N, uMoonV);
  float trans = pow(clamp(-uMoonV.z, 0.0, 1.0), 2.0) * clamp(-face, 0.0, 1.0);
  float warm = clamp(0.3 + 0.45 * (0.5 - 0.5 * N.x), 0.0, 1.0);     // the crowns' last light, from the left
  vec3 col;
  if (vKind < 0.5) {
    // a blade: tapered to a point, bent, rounded at its foot; charcoal blue-grey to the cool sky tip
    float w = (0.46 * pow(1.0 - v, 0.8) + 0.03) * (0.35 + 0.65 * smoothstep(0.0, 0.1, v));
    float aa = fwidth(u) * 1.2 + 0.002;
    a = 1.0 - smoothstep(w - aa, w + aa, abs(u - cx));
    side = (u - cx) / max(w, 0.001);
    col = mix(cMid, cTip, 0.25 + 0.6 * smoothstep(0.0, 1.0, v));
    col += cSheen * clamp(face, 0.0, 1.0) * 0.55 * (0.4 + 0.6 * v);
    col += cTip * 0.4 * trans * (0.3 + 0.7 * v);
    col += cPlumeLit * 0.06 * warm * v;
  } else {
    // a seed head: a thin stem, a feathered plume on its upper part, warmed peach by the crowns
    float stem = 1.0 - smoothstep(0.04, 0.07, abs(u - cx));
    float pv = clamp((v - 0.42) / 0.58, 0.0, 1.0);
    float pw = 0.42 * sin(pv * 3.1416) * (0.75 + 0.25 * sin(v * 40.0 + vSeed * 30.0));
    float plume = (1.0 - smoothstep(pw * 0.6, pw, abs(u - cx))) * step(0.42, v);
    plume *= 0.6 + 0.4 * h1(floor(v * 60.0) + floor((u - cx) * 20.0) * 7.0 + vSeed * 100.0);
    a = max(stem * step(v, 0.95), plume * 0.9);
    side = (u - cx) / 0.42;
    vec3 pc = mix(cPlume, cPlumeLit, warm * 0.65 + 0.25 * trans) * (0.8 + 0.25 * pv);
    col = mix(cMid, pc, clamp(plume / max(a, 1e-3), 0.0, 1.0));
    col += cSheen * clamp(face, 0.0, 1.0) * 0.25;
  }
  if (a < 0.01) discard;
  // the cool edge on the side toward the moon
  col += cSheen * 0.4 * smoothstep(0.55, 1.0, clamp(side * sign(uMoonV.x + 1e-4), 0.0, 1.0)) * (0.5 + 0.5 * v);
  // the blue-hour haze with distance (the far slope and beyond, toward the clouds)
  col = mix(col, cFog, 1.0 - exp(-max(vDepth - 1.5, 0.0) * 0.04));
  float al = a * vAlpha;
  outColor = vec4(col * al, al);
}`;

const hexV = (THREE, h) => new THREE.Vector3(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** Where the pieces start and where the wind takes them, from the world's own scene. → instance arrays */
async function emit(THREE, name, scene, camera) {
  const R = rng(name === 'contact' ? 71 : 23);
  const P = [], Q = [], W = [], A = [];
  camera.updateMatrixWorld();
  const cw = camera.matrixWorld;
  const tanV = Math.tan(((camera.fov || 50) * Math.PI) / 360), tanH = tanV * (camera.aspect || 16 / 9);
  const v = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0; fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const wind = (f, r, u) => new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(right, r).add(new THREE.Vector3(0, u, 0)).normalize();
  /** p: world; sx: < 0 for a piece out of sight on the left (caught at once) */
  const push = (p, size, kind, dir, dist, { rest = 0, ang = R() * 6.283, delay = 0, sx = null } = {}) => {
    v.copy(p).project(camera);
    P.push(p.x, p.y, p.z, size); Q.push(sx != null ? sx : v.x * 0.5 + 0.5, R(), R(), kind); W.push(dir.x, dir.y, dir.z, dist); A.push(ang, rest, delay, 0);
  };
  const inView = (n) => n.x > -0.96 && n.x < 0.96 && n.y > -0.96 && n.y < 0.96 && n.z > 0 && n.z < 1;
  /** a point in the camera's frame (x right, y up, -z ahead) → world */
  const camPt = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(cw);
  /** just outside the frame's left edge at depth z (m ahead), height y in the camera's frame */
  const leftOf = (z, y, margin) => camPt(-tanH * z - margin, y, -z);
  if (name === 'notes') {
    // actual leaves of the canopy: the tree's instanced leaf mesh (open, outer leaves the moon reaches)
    let mesh = null;
    scene.traverse((o) => { if (!mesh && o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.iPos && !(o.material && o.material.defines && 'IVY' in o.material.defines)) mesh = o; });
    let n = 0;
    if (mesh) {
      mesh.updateMatrixWorld();
      const ip = mesh.geometry.attributes.iPos, sh = mesh.geometry.attributes.iSh;
      const p = new THREE.Vector3();
      for (let tries = 0; tries < 8000 && n < 46; tries++) {
        const i = Math.floor(R() * ip.count);
        if (sh && (sh.getX(i) < 0.5 || sh.getZ(i) < 0.25)) continue;      // open, outer leaves the moon reaches
        p.set(ip.getX(i), ip.getY(i), ip.getZ(i)).applyMatrix4(mesh.matrixWorld);
        v.copy(p).project(camera);
        if (!inView(v)) continue;
        push(p.clone(), 0.13 + 0.05 * R(), Math.floor(R() * 16), wind(1.0, 0.3 + 0.35 * R(), 0.08 + 0.1 * R()), 34 + 16 * R());
        n++;
      }
    }
    // blown in past the left edge of the frame (out of the canopy beyond it), across and away into the valley
    for (let i = 0; i < 34; i++) {
      const z = 2.5 + 9 * R();
      push(leftOf(z, -0.2 + 0.9 * z * tanV * R(), 0.4 + 0.6 * R()), 0.13 + 0.06 * R(), Math.floor(R() * 16), wind(0.85, 0.75 + 0.3 * R(), 0.06 + 0.1 * R()), 38 + 16 * R(), { sx: -0.2, delay: 0.25 * R() });
    }
    // from behind the camera, over the shoulder, crossing close to the eye
    for (let i = 0; i < 6; i++) {
      push(camPt(-0.6 - 0.8 * R(), 0.1 + 0.5 * R(), 0.6 + 0.6 * R()), 0.1 + 0.03 * R(), Math.floor(R() * 16), wind(1.0, 0.45 + 0.2 * R(), 0.05 + 0.06 * R()), 30 + 10 * R(), { sx: -0.3, delay: 0.05 * R() });
    }
  } else {
    const { heightAt } = await import('./contact-hill.js');
    const ground = (p) => heightAt(p.x, -p.z);
    // blades standing on the hill (the camera's rays marched onto its height function)
    const o = camera.position, d = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0;
    for (let tries = 0; tries < 400 && n < 40; tries++) {
      const u = R(), vv = 0.3 + 0.7 * R();
      d.set(u * 2 - 1, 1 - 2 * vv, 0.5).unproject(camera).sub(o).normalize();
      let hit = -1;
      for (let t = 0.5; t < 20; t += t < 3 ? 0.08 : 0.3) { p.copy(o).addScaledVector(d, t); if (p.y <= ground(p)) { hit = t; break; } }
      if (hit < 1.0) continue;
      const seed = R() < 0.3 ? 1 : 0;
      const size = (seed ? 0.32 : 0.24) + 0.1 * R();
      p.y = ground(p);                        // the card stands from its foot on the ground
      push(p.clone(), size, seed, wind(1.0, 0.25 + 0.3 * R(), 0.3 + 0.2 * R()), 44 + 22 * R(), { rest: 1, ang: (R() - 0.5) * 0.5 });
      n++;
    }
    // blown in past the left edge, low over the hill, up and away over the crest toward the clouds
    for (let i = 0; i < 70; i++) {
      const z = 1.6 + 12 * R();
      const q = leftOf(z, 0, 0.3 + 0.8 * R());
      q.y = ground(q) + 0.2 + (0.4 + 0.25 * z) * R();
      const seed = R() < 0.3 ? 1 : 0;
      push(q, (seed ? 0.32 : 0.24) + 0.1 * R(), seed, wind(0.9, 0.7 + 0.3 * R(), 0.3 + 0.2 * R()), 46 + 22 * R(), { sx: -0.2, delay: 0.3 * R() });
    }
    // from behind the camera, crossing close
    for (let i = 0; i < 8; i++) {
      push(camPt(-0.5 - 0.9 * R(), -0.2 + 0.5 * R(), 0.5 + 0.6 * R()), 0.22 + 0.08 * R(), R() < 0.3 ? 1 : 0, wind(1.0, 0.5 + 0.2 * R(), 0.25 + 0.15 * R()), 36 + 10 * R(), { sx: -0.3, delay: 0.06 * R() });
    }
  }
  return { P: new Float32Array(P), Q: new Float32Array(Q), W: new Float32Array(W), A: new Float32Array(A), n: P.length / 4 };
}

export function createSceneBlow(THREE, renderer) {
  const mats = new Map();            // world name → { mat, U, ready }
  const emitted = new Map();         // world | screen size → where the pieces start (computed once: the camera never moves)
  const pulse = { value: new THREE.Vector4(0, 0, PULSE.speed, PULSE.from) };   // shared by every wind-reading material
  let cur = null;                    // { name, mesh, U, clock, t0, ms, hold, mats }
  const t0 = performance.now();
  function material(name) {
    if (mats.has(name)) return mats.get(name);
    const B = BLOWS[name];
    const U = {
      uK: { value: 0 }, uTime: { value: 0 }, uGust: { value: GUST }, uFogFar: { value: B.fogFar },
      uMoonV: { value: new THREE.Vector3(0.5, 0.6, -0.6) }, tAtlas: { value: null },
      cHaze: { value: new THREE.Vector3(0.15, 0.2, 0.33) },
      cDark: { value: new THREE.Vector3() }, cMid: { value: new THREE.Vector3() }, cTip: { value: new THREE.Vector3() }, cSheen: { value: new THREE.Vector3() },
      cPlume: { value: new THREE.Vector3() }, cPlumeLit: { value: new THREE.Vector3() }, cFog: { value: new THREE.Vector3() },
    };
    const mat = new THREE.ShaderMaterial({
      name: `scene-blow.${name}`, glslVersion: THREE.GLSL3, uniforms: U,
      vertexShader: VS.replace('KIND_W', B.type === 'leaves' ? '0.5' : '(aQ.w > 0.5 ? 0.24 : 0.09)'),
      fragmentShader: B.type === 'leaves' ? FS_LEAVES : FS_GRASS,
      depthTest: true, depthWrite: false, toneMapped: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    const E = { mat, U, ready: null };
    E.ready = (async () => {
      if (B.url) {
        const t = await loadTexture(B.url, { srgb: false, repeat: false });
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; U.tAtlas.value = t;
      }
      if (name === 'contact') {
        // the hill's own colours (its module is in: the world is up), dimmed as the hill dims them
        const { HILL_COLORS: C, HILL_DIM } = await import('./contact-hill.js');
        for (const k of ['cDark', 'cMid', 'cTip', 'cSheen']) U[k].value.copy(hexV(THREE, C[k])).multiplyScalar(0.5 + 0.5 * HILL_DIM);
        for (const k of ['cPlume', 'cPlumeLit', 'cFog']) U[k].value.copy(hexV(THREE, C[k]));
      }
      return true;
    })().catch((err) => { console.warn('[scene-blow]', err); mats.delete(name); return false; });
    mats.set(name, E);
    return E;
  }
  /** the wind field's gust on every material of the scene that reads the field (re-linked once: same program) */
  function linkPulse(scene) {
    const out = [];
    scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (!m || !m.uniforms || m.uniforms.uGustPulse === pulse) continue;
        if (!(String(m.vertexShader).includes('uGustPulse') || String(m.fragmentShader).includes('uGustPulse'))) continue;
        m.uniforms.uGustPulse = pulse;
        m.needsUpdate = true;
        out.push(m);
      }
    });
    return out;
  }
  function stop() {
    if (!cur) return;
    if (cur.mesh.parent) cur.mesh.parent.remove(cur.mesh);
    cur.mesh.geometry.dispose();       // (its instance arrays stay cached in 'emitted': small)
    pulse.value.y = 0;
    cur = null;
  }
  return {
    get active() { return cur ? cur.name : null; },
    state: () => (cur ? { name: cur.name, k: cur.hold ? 0 : (performance.now() - cur.t0) / cur.ms, n: cur.mesh.geometry.instanceCount, hold: cur.hold, linked: cur.linked } : null),
    /** load ahead (the leaf atlas, the hill's colours) so start() is quick */
    prepare(name) { return BLOWS[name] ? material(name).ready : Promise.resolve(false); },
    /** put the pieces in this world's scene (target: { scene, camera, clock }). hold: still (k stays 0) until go():
     *  added under the closed veil, the world's first frames compile its program for the world's own target */
    async start(name, target, { hold = false } = {}) {
      stop();
      if (!BLOWS[name] || !target || !target.scene || !target.camera) return false;
      const E = material(name);
      if (!(await E.ready)) return false;
      const cam = target.camera;
      const key = `${name}|${innerWidth}x${innerHeight}`;
      if (!emitted.has(key)) emitted.set(key, await emit(THREE, name, target.scene, cam));
      const L = emitted.get(key);
      if (!L.n) return false;
      const plane = new THREE.PlaneGeometry(1, 1);
      plane.translate(0, 0.5, 0);    // (the card from its foot: a blade or a stalk turns about its base)
      const g = new THREE.InstancedBufferGeometry();
      g.index = plane.index;
      g.setAttribute('position', plane.attributes.position);
      g.setAttribute('uv', plane.attributes.uv);
      g.setAttribute('aP', new THREE.InstancedBufferAttribute(L.P, 4));
      g.setAttribute('aQ', new THREE.InstancedBufferAttribute(L.Q, 4));
      g.setAttribute('aW', new THREE.InstancedBufferAttribute(L.W, 4));
      g.setAttribute('aR', new THREE.InstancedBufferAttribute(L.A, 4));
      g.instanceCount = L.n;
      const mesh = new THREE.Mesh(g, E.mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 900;          // after the scene's own cards: depth-tested against what wrote depth
      // toward the moon, in the camera's frame (the camera never moves)
      const B = BLOWS[name];
      cam.updateMatrixWorld();
      const md = new THREE.Vector3(B.moon[0] * 2 - 1, 1 - 2 * B.moon[1], 0.5).unproject(cam).sub(cam.position).normalize();
      E.U.uMoonV.value.copy(md.transformDirection(cam.matrixWorldInverse));
      const linked = linkPulse(target.scene).length;
      pulse.value.y = 0;
      target.scene.add(mesh);
      cur = { name, mesh, U: E.U, clock: typeof target.clock === 'function' ? target.clock : null, t0: performance.now(), ms: B.ms, hold, linked };
      return true;
    },
    /** the held pieces start now: the gust comes through the scene */
    go() {
      if (!cur || !cur.hold) return;
      cur.hold = false;
      cur.t0 = performance.now();
      const t = cur.clock ? Number(cur.clock()) : NaN;
      if (Number.isFinite(t)) pulse.value.set(t, PULSE.strength, PULSE.speed, PULSE.from);
    },
    /** every frame, before the world renders: its progress; removed from the scene when done or the world left */
    update(name) {
      if (!cur) return;
      const k = cur.hold ? 0 : (performance.now() - cur.t0) / cur.ms;
      if (name !== cur.name || k >= 1) { stop(); return; }
      cur.U.uK.value = Math.max(0, k);
      cur.U.uTime.value = (performance.now() - t0) / 1000;
    },
    stop,
  };
}
