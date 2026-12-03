// ─────────────────────────────────────────────────────────────────────────────
//  The painted cove's telescope — js/world/painted/telescope.js (v11, owner: cove builder).
//  The existing 3D brass refractor (js/world/props/telescope.js buildTelescope, read-only reuse) standing on
//  the dark rock at the lower right of plate 36, made to sit IN the painting:
//    • its own small scene, rendered into a 2x supersampled render target that covers only its screen
//      box (camera.setViewOffset: the real perspective of the fixed camera, a few hundred thousand pixels),
//      then composited by a screen quad with a slight softening — no aliasing on the thin tripod legs, no
//      crisp CG edge against a soft painting
//    • a painterly light model per phase (key = moon / low sun / dawn glow, sky + ground fill, a rim on the
//      light side, haze toward the plate's air) blended with the same grade weights as the plate
//    • grass blades in front of its feet (procedural, in the composite pass, swaying with the shared
//      wind); contact shadow and AO under the feet are drawn by the plate pass (uShadow / uShadow2)
//  API: createTelescope(ctx, { basePlate, distance, aimOffset }) → { scene, mesh, box(), render(renderer,
//  camera), sprite (Mesh for the main scene), update(dt, t, grade), shadow (plate-space contact info),
//  dispose() }
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { Parts } from '../props/kit.js';
import { buildTelescope } from '../props/telescope.js';
import { WIND_FIELD_GLSL } from '../../lib/wind-field.js';
import { FRAME, HORIZON, FOCAL, EYE } from './plate-shader.js';

const TELE_VERT = /* glsl */`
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
const TELE_FRAG = /* glsl */`
uniform vec3 uKeyDir, uKeyCol, uSkyCol, uGndCol, uRimCol, uHaze;
uniform float uHazeAmt, uSat;
varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec4 vFx; varying float vAo;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(uKeyDir);
  float ndl = dot(N, L);
  float wrap = max(0.0, (ndl + 0.25) / 1.25);
  float rough = clamp(vFx.y, 0.05, 1.0), metal = clamp(vFx.z, 0.0, 1.0);
  vec3 amb = uSkyCol * (0.55 + 0.45 * N.y) + uGndCol * (0.5 - 0.5 * N.y);
  vec3 diff = vC * (amb + uKeyCol * wrap) * mix(1.0, 0.35, metal);
  vec3 H = normalize(L + V);
  float sp = pow(max(dot(N, H), 0.0), mix(10.0, 120.0, 1.0 - rough)) * (1.0 - rough) * 0.8;
  vec3 f0 = mix(vec3(0.04), vC, metal);
  vec3 col = diff + f0 * uKeyCol * sp + f0 * amb * 0.25 * metal;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  col += uRimCol * fres * smoothstep(0.0, 0.7, ndl) * 0.35;
  col *= mix(0.55, 1.0, vAo);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSat);
  col = mix(col, uHaze, uHazeAmt);
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}
`;

// the composite: the supersampled target (premultiplied), slightly softened, plus grass at the feet
const SPRITE_VERT = /* glsl */`
uniform vec4 uBox;      // the box in window fractions (x, y top, w, h)
varying vec2 vUv;
void main() {
  vUv = uv;
  vec2 p = vec2(uBox.x + uv.x * uBox.z, uBox.y + (1.0 - uv.y) * uBox.w);
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
`;
const SPRITE_FRAG = /* glsl */`
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform vec4 uBox;
uniform vec4 uFeet;       // feet line: window-fraction y of the feet, x0, x1 (window fractions), px per window
uniform vec2 uWin;        // window size px
uniform float uTime;
uniform vec3 uGrass;      // grass colour (sRGB, per phase)
varying vec2 vUv;
${WIND_FIELD_GLSL}
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  // 2x supersampled → output: a small tent filter (softens the CG edge a touch)
  vec2 t = uTexel;
  vec4 c = texture2D(uTex, vUv) * 0.4
         + (texture2D(uTex, vUv + vec2(t.x, 0.0)) + texture2D(uTex, vUv - vec2(t.x, 0.0))
          + texture2D(uTex, vUv + vec2(0.0, t.y)) + texture2D(uTex, vUv - vec2(0.0, t.y))) * 0.15;
  vec3 col = c.rgb; float a = c.a;
  // grass blades in front of the feet (window px space)
  vec2 px = vec2(uBox.x + vUv.x * uBox.z, uBox.y + (1.0 - vUv.y) * uBox.w) * uWin;
  float footY = uFeet.x * uWin.y;
  float k = uFeet.w;                                   // window px per plate px
  float grass = 0.0;
  for (int i = 0; i < 26; i++) {
    float fi = float(i);
    float bx = mix(uFeet.y, uFeet.z, h1(fi + 1.3)) * uWin.x;
    float by = footY + (h1(fi + 7.1) * 7.0 - 0.5) * k;
    float hgt = (6.0 + 16.0 * h1(fi + 3.7) * h1(fi + 5.3)) * k;
    float s = windStrength(vec2((bx / uWin.x - 0.5) * 8.0, 4.0), uTime);
    float lean = (0.25 + 0.5 * h1(fi + 9.9)) + 0.8 * windBend(s, 0.25) + 0.15 * sin(uTime * (1.1 + h1(fi)) + fi);
    float ty = (by - px.y) / hgt;                      // 0 at the root … 1 at the tip
    if (ty < 0.0 || ty > 1.0) continue;
    float cx = bx + lean * hgt * 0.45 * ty * ty;
    float w = (1.6 * (1.0 - ty) + 0.3) * k * 0.55;
    grass = max(grass, smoothstep(w, w * 0.3, abs(px.x - cx)));
  }
  col = mix(col, uGrass * grass, grass);
  a = max(a, grass * 0.95);
  gl_FragColor = vec4(col, a);
}
`;

export function createTelescope(ctx, { basePlate = [1418, 651], distance = 16.5, aimOffset = [-46, 30, -62] } = {}) {
  const { env, camera } = ctx;
  // where the base stands: the camera ray through the plate point, at `distance` metres ahead
  const tanV = (HORIZON - basePlate[1]) / FOCAL;
  const at = [((basePlate[0] - 800) / FOCAL) * distance, EYE + tanV * distance, -distance];
  const aimAt = [at[0] + aimOffset[0], at[1] + aimOffset[1], at[2] + aimOffset[2]];
  const parts = new Parts();
  const info = buildTelescope({ parts, probe: { top: () => null } }, { at, aimAt });
  const uniforms = {
    uKeyDir: { value: new THREE.Vector3(1, 0.4, -1) }, uKeyCol: { value: new THREE.Color() },
    uSkyCol: { value: new THREE.Color() }, uGndCol: { value: new THREE.Color() }, uRimCol: { value: new THREE.Color() },
    uHaze: { value: new THREE.Color() }, uHazeAmt: { value: 0.12 }, uSat: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: TELE_VERT, fragmentShader: TELE_FRAG, uniforms, vertexColors: true });
  const group = parts.build({ atlas: mat }, { cast: false, receive: false, name: 'painted telescope' });
  const scene = new THREE.Scene();
  scene.add(group);

  // ---- per-phase light (directions from plate px; colours linear)
  const dirOf = (x, y, out) => out.set((x - 800) / FOCAL, (HORIZON - y) / FOCAL, -1).normalize();
  const LOOK = {
    blue: { key: dirOf(1348, 98, new THREE.Vector3()).add(new THREE.Vector3(0, 0, 0.6)).normalize(), keyCol: [0.12, 0.14, 0.24], sky: [0.032, 0.042, 0.085], gnd: [0.016, 0.018, 0.03], rim: [0.12, 0.14, 0.26], haze: [0.07, 0.09, 0.17], hazeAmt: 0.14, grass: [0.011, 0.014, 0.024] },
    golden: { key: dirOf(1235, 466, new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0.25)).normalize(), keyCol: [1.25, 0.66, 0.3], sky: [0.2, 0.15, 0.17], gnd: [0.12, 0.07, 0.05], rim: [1.0, 0.55, 0.24], haze: [0.5, 0.33, 0.28], hazeAmt: 0.1, grass: [0.03, 0.022, 0.024] },
    dawn: { key: dirOf(980, 470, new THREE.Vector3()).add(new THREE.Vector3(0, 0.1, 0.4)).normalize(), keyCol: [0.12, 0.08, 0.13], sky: [0.035, 0.04, 0.09], gnd: [0.02, 0.02, 0.035], rim: [0.2, 0.1, 0.15], haze: [0.06, 0.06, 0.12], hazeAmt: 0.16, grass: [0.008, 0.01, 0.02] },
  };
  const tmp = new THREE.Vector3(), c3 = new THREE.Color();
  const grass = new THREE.Vector3();
  function applyLook(g) {
    const w = { golden: g.x, blue: g.y, dawn: g.z };
    const k = uniforms.uKeyDir.value.set(0, 0, 0);
    const mixC = (field, target) => {
      target.setRGB(0, 0, 0);
      for (const [name, wt] of Object.entries(w)) { const v = LOOK[name][field]; target.r += v[0] * wt; target.g += v[1] * wt; target.b += v[2] * wt; }
    };
    for (const [name, wt] of Object.entries(w)) k.addScaledVector(LOOK[name].key, wt);
    k.normalize();
    mixC('keyCol', uniforms.uKeyCol.value); mixC('sky', uniforms.uSkyCol.value); mixC('gnd', uniforms.uGndCol.value);
    mixC('rim', uniforms.uRimCol.value); mixC('haze', uniforms.uHaze.value);
    uniforms.uHazeAmt.value = LOOK.golden.hazeAmt * w.golden + LOOK.blue.hazeAmt * w.blue + LOOK.dawn.hazeAmt * w.dawn;
    uniforms.uSat.value = 1.0 * w.golden + 0.45 * w.blue + 0.5 * w.dawn;
    mixC('grass', c3);
    grass.set(Math.pow(c3.r, 1 / 2.2), Math.pow(c3.g, 1 / 2.2), Math.pow(c3.b, 1 / 2.2));
  }

  // ---- screen box (window px) from the projected bounds
  group.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(group);
  bbox.expandByScalar(0.06);
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push(new THREE.Vector3(i & 1 ? bbox.max.x : bbox.min.x, i & 2 ? bbox.max.y : bbox.min.y, i & 4 ? bbox.max.z : bbox.min.z));
  const box = { x: 0, y: 0, w: 1, h: 1 };          // window px
  const feet = { y: 0, x0: 0, x1: 0 };              // window px
  function layout() {
    camera.updateMatrixWorld();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of corners) {
      tmp.copy(c).project(camera);
      const sx = (tmp.x * 0.5 + 0.5) * innerWidth, sy = (0.5 - tmp.y * 0.5) * innerHeight;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const pad = 14;
    box.x = Math.floor(x0 - pad); box.y = Math.floor(y0 - pad); box.w = Math.ceil(x1 - x0 + 2 * pad); box.h = Math.ceil(y1 - y0 + 2 * pad + 6);
    let fy = 0, fx0 = Infinity, fx1 = -Infinity;
    for (const f of info.feet) {
      tmp.copy(f).project(camera);
      const sx = (tmp.x * 0.5 + 0.5) * innerWidth, sy = (0.5 - tmp.y * 0.5) * innerHeight;
      fy = Math.max(fy, sy); fx0 = Math.min(fx0, sx); fx1 = Math.max(fx1, sx);
    }
    feet.y = fy; feet.x0 = fx0 - 6; feet.x1 = fx1 + 6;
  }

  // ---- the supersampled target and its composite quad
  const SS = 2;
  const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, type: THREE.UnsignedByteType });
  rt.texture.colorSpace = THREE.NoColorSpace;
  const sUniforms = {
    uTex: { value: rt.texture }, uTexel: { value: new THREE.Vector2(1, 1) }, uBox: { value: new THREE.Vector4() },
    uFeet: { value: new THREE.Vector4() }, uWin: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
    uGrass: { value: grass },
  };
  const sMat = new THREE.ShaderMaterial({ vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG, uniforms: sUniforms, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const sprite = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), sMat);
  sprite.frustumCulled = false;
  sprite.renderOrder = 10;
  sprite.name = 'painted telescope (composite)';

  let pr = 1;
  function resize(renderer) {
    layout();
    pr = renderer.getPixelRatio();
    const w = Math.max(4, Math.min(1024, Math.round(box.w * pr * SS))), h = Math.max(4, Math.min(1024, Math.round(box.h * pr * SS)));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    sUniforms.uTexel.value.set(1 / w, 1 / h);
    sUniforms.uBox.value.set(box.x / innerWidth, box.y / innerHeight, box.w / innerWidth, box.h / innerHeight);
    sUniforms.uWin.value.set(innerWidth, innerHeight);
    const kpx = (env.view && env.view.refRect ? env.view.refRect.w * innerWidth : innerWidth) / FRAME.w;
    sUniforms.uFeet.value.set(feet.y / innerHeight, feet.x0 / innerWidth, feet.x1 / innerWidth, kpx);
  }

  const clearCol = new THREE.Color();
  function render(renderer) {
    // the fixed camera's projection restricted to the box (a shift lens, nothing moves)
    const W = innerWidth, H = innerHeight;
    const hadView = camera.view && camera.view.enabled ? { ...camera.view } : null;
    if (hadView) {
      const fx = hadView.fullWidth / W, fy = hadView.fullHeight / H;
      camera.setViewOffset(hadView.fullWidth, hadView.fullHeight, hadView.offsetX + box.x * fx, hadView.offsetY + box.y * fy, box.w * fx, box.h * fy);
    } else camera.setViewOffset(W, H, box.x, box.y, box.w, box.h);
    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearCol);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(clearCol, prevAlpha);
    if (hadView) camera.setViewOffset(hadView.fullWidth, hadView.fullHeight, hadView.offsetX, hadView.offsetY, hadView.width, hadView.height);
    else camera.clearViewOffset();
  }

  // plate-space contact info for the plate pass (feet and the base)
  const toPlate = (v) => {
    tmp.copy(v).project(camera);
    const sx = (tmp.x * 0.5 + 0.5), sy = (0.5 - tmp.y * 0.5);
    const r = (env.view && env.view.refRect) || { x: 0, y: 0, w: 1, h: 1 };
    return [((sx - r.x) / r.w) * FRAME.w, ((sy - r.y) / r.h) * FRAME.h - FRAME.top];
  };
  function shadow() {
    const b = toPlate(info.base);
    const f = info.feet.map(toPlate);
    return { base: b, feet: f };
  }

  return {
    scene, group, sprite, info, box, feet,
    resize, render, shadow,
    update(dt, t, g) { applyLook(g); sUniforms.uTime.value = t; },
    dispose() {
      rt.dispose(); mat.dispose(); sMat.dispose(); sprite.geometry.dispose();
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    },
  };
}
