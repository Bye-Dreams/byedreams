/**
 * Water — the two side renders: a planar reflection and a below-water (refraction) pass.
 *
 * Both only cover the screen BAND where water can appear (the horizon down to the nearest water),
 * because the view is fixed: the band projection crops the main projection matrix in y, so three's
 * frustum culling skips the sky's upper half, the arch lintel, vines and clouds entirely and the render
 * targets stay small. Each pass also replaces its near plane by a plane at the water (Lengyel's oblique
 * frustum, as three's Reflector), so culling and clipping drop everything on the wrong side of the sea:
 *   reflection  mirror of the main camera through y = WATER_LEVEL; near plane = the water plane (nothing
 *               below the surface leaks in). LAYERS.DEFAULT only (no particles). Rendered into a raw
 *               target (colour + depth texture), then RESOLVED into the sampled texture (HalfFloat,
 *               mipmaps, anisotropic filtering — the shader smears rough reflections into vertical
 *               streaks with anisotropic taps): rgb clamped at a cap from the sky palette (the sun /
 *               moon discs: the shader's glint draws them, a blurred disc would read as a smooth glow),
 *               alpha = coverage of DISTANT geometry (> ~150 m: the stacks, headlands, far coast), which
 *               tells the shader where the waves' exact shift would scatter an image into islands.
 *   refraction  the main camera, same band, water hidden, near plane = y = WATER_LEVEL + REFR_CLIP: only
 *               what lies below the highest swash is drawn (the cliffs, stacks, palms and the dry beach
 *               are culled or clipped; the sky dome is hidden). Colour (HalfFloat, mipmaps for depth
 *               blur) + DepthTexture.
 *               The water shader reads the real seabed, rocks and their depth through it (Beer-Lambert
 *               path, caustics, rock-contact foam); `inverse` is the oblique matrix's inverse, so depth
 *               reconstruction stays exact. Cleared to alpha 0, so its (mip-mapped) alpha is coverage:
 *               where the terrain mesh ends the shader hands over softly to an analytic seabed.
 * Scheduled over a short frame cycle (TIERS: cycle, reflAt, refrAt) so a frame never runs both: on
 * medium each renders every 8th frame (7.5 Hz at 60 fps — nothing in them moves fast: the seabed and
 * rocks are static, palms sway at 0.2–0.3 Hz (a frond tip moves under a pixel of the half-resolution band
 * between two renders), clouds drift slowly, and the waves' distortion, caustics and foam animate every
 * frame in the water shader; v11 pass 4: every 4th → every 8th, ≈ −0.35 ms per frame on average, so the
 * classic cove keeps a margin under its 10 ms budget); on high every 2nd; off on low (the shader falls back
 * to an analytic seabed + alpha). A pass is also re-rendered early (but not twice in a row) when the light changes
 * fast (a time-of-day jump), so the sea never lags a transition visibly.
 * Measured on the owner's Intel Arc iGPU (medium, v5 scene, perf.profile): at a 1600×900 render
 * (800×193 targets) reflection ≈ 0.9 ms and refraction ≈ 1.3 ms per render, + resolve 0.1 → ≈ 0.6 ms
 * per frame for both (v4: 1.6 ms per frame); ≈ 0.5 ms at the default 0.8 render scale.
 * Shadow-map updates are suspended during the side renders (the shadow pass filters casters by the
 * viewing camera's layers), and env.renderPhase is 'reflection' while they run.
 * The resolve's program is compiled when the passes are created (compileAsync with the reflection target
 * bound, so it is the exact variant), never on the first live frame.
 *
 * createPasses({ renderer, scene, camera, env, hide: Object3D[], hideBelow: () => Object3D[] }) → {
 *   (hide: never in either pass; hideBelow: also left out of the refraction — water.js passes the sky
 *    dome, which only ever shades the open sea's empty depth there)
 *   reflection: { texture, matrix }   refraction: { texture, depth, matrix, inverse }
 *   (matrix: world → texture uv of the band; inverse: band NDC → world)
 *   setBand(y0, y1)   screen band (0 = top, 1 = bottom) the passes cover
 *   configure(tier)   'high' | 'medium' | 'low' — resolution and update cadence
 *   setDiscCap(rgb)   linear radiance above which the reflection is clamped (water.js: from the palette)
 *   update(frame)     run the passes due this frame → { reflected, refracted }
 *   enabled           { reflection: bool, refraction: bool }
 *   cameras           { reflection, refraction } (dev: culling checks)
 *   dispose()
 * }
 */
import * as THREE from 'three';
import { LAYERS } from '../env.js';
import { WATER_LEVEL } from '../layout.js';

// per tier: resolution scale of each pass, and which frames of the cycle render it
const TIERS = {
  high: { refl: 0.6, refr: 0.6, cycle: 2, reflAt: [0], refrAt: [1] },
  medium: { refl: 0.5, refr: 0.5, cycle: 8, reflAt: [0], refrAt: [4] },
  low: { refl: 0, refr: 0, cycle: 4, reflAt: [], refrAt: [] },
};
// the refraction pass keeps what lies below this height (m above the mean sea level): above the highest
// swash (SURF.runup · 1.22 ≈ 0.3 m) and the surf crests, with a margin for the shader's 2×2 depth taps
const REFR_CLIP = 0.6;
// … and nothing beyond this distance (m): the terrain ends well inside it, so the distant coast's
// waterline (H1–H4) is not drawn for nothing; the shader continues the seabed analytically out there
const REFR_FAR = 800;
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Crop a projection matrix to the screen band [y0, y1] (0 = top): rows y' = (y − c·w) / h. */
function bandProjection(dst, src, y0, y1) {
  dst.copy(src);
  const n0 = 1 - 2 * y0, n1 = 1 - 2 * y1;          // NDC y of the band's top and bottom
  const c = (n0 + n1) / 2, h = (n0 - n1) / 2;
  const e = dst.elements;                          // column-major: row 1 = e[1], e[5], e[9], e[13]
  for (let col = 0; col < 4; col++) e[col * 4 + 1] = (e[col * 4 + 1] - c * e[col * 4 + 3]) / h;
  return dst;
}

const _plane = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4();
/** Replace cam's near plane by the world plane (normal, point): the kept side is the one the normal points to. */
function obliqueNearPlane(cam, normal, point) {
  _plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(cam.matrixWorldInverse);
  _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
  const e = cam.projectionMatrix.elements;
  _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  _clip.multiplyScalar(2 / _clip.dot(_q));
  e[2] = _clip.x; e[6] = _clip.y; e[10] = _clip.z + 1; e[14] = _clip.w;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}

// Resolve of the reflection (see the header): the raw render (colour + depth) → the sampled texture,
// rgb = min(colour, cap) per channel, a = coverage of DISTANT geometry (the stacks, the headlands, the
// far coast: > ~150 m from the mirrored eye), 0 for the sky and for the near cove. Only distant
// objects scatter into islands under the waves' exact angular shift — near ones (arch legs, palms)
// shift far less in truth (parallax) and stay large in the image — so the shader's anchored lookup
// is reserved for them.
function createResolve() {
  const material = new THREE.ShaderMaterial({
    name: 'water-reflection-resolve',
    uniforms: {
      tColor: { value: null }, tDepth: { value: null }, uCap: { value: new THREE.Vector3(1e4, 1e4, 1e4) },
      uInvProj: { value: new THREE.Matrix4() }, uSize: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform vec3 uCap;
      uniform mat4 uInvProj;
      uniform vec2 uSize;
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        vec3 c = texelFetch(tColor, p, 0).rgb;
        float z = texelFetch(tDepth, p, 0).r;
        vec4 v = uInvProj * vec4(gl_FragCoord.xy / uSize * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
        float far = smoothstep(100.0, 200.0, length(v.xyz / v.w)) * step(z, 0.99999);
        gl_FragColor = vec4(min(c, uCap), far);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  return { quad, material, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}

export function createPasses({ renderer, scene, camera, env, hide = [], hideBelow = () => [] }) {
  const reflCam = new THREE.PerspectiveCamera();
  reflCam.name = 'water-reflection';                 // perf.profile labels
  reflCam.layers.set(LAYERS.DEFAULT);
  const refrCam = new THREE.PerspectiveCamera();
  refrCam.name = 'water-refraction';
  refrCam.layers.set(LAYERS.DEFAULT);
  const resolve = createResolve();

  const reflection = { texture: null, matrix: new THREE.Matrix4() };
  const refraction = { texture: null, depth: null, matrix: new THREE.Matrix4(), inverse: new THREE.Matrix4() };
  const enabled = { reflection: false, refraction: false };
  let reflRaw = null, reflRT = null, refrRT = null, cfg = TIERS.medium;
  let band = [0.55, 1.0];
  let broken = false;
  let reflDone = false, refrDone = false;   // the target holds a valid image
  let reflLast = -1e9, refrLast = -1e9;     // frame of the last render
  const reflSig = new Float32Array(13), refrSig = new Float32Array(13), sigNow = new Float32Array(13);
  let reflSigOk = false, refrSigOk = false;  // light signature at each pass's last render

  const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  const ORIGIN = new THREE.Vector3(0, WATER_LEVEL, 0), CLIP_POINT = new THREE.Vector3(0, WATER_LEVEL + REFR_CLIP, 0);
  const camPos = new THREE.Vector3(), lookAt = new THREE.Vector3(), target = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const buf = new THREE.Vector2();

  function size(scale) {
    renderer.getDrawingBufferSize(buf);
    const h = Math.max(1e-3, band[1] - band[0]);
    return [Math.max(64, Math.round(buf.x * scale)), Math.max(32, Math.round(buf.y * h * scale))];
  }

  function ensureTargets() {
    const reflOn = !broken && cfg.refl > 0 && (env.quality ? env.quality.reflectionScale !== 0 : true);
    const refrOn = !broken && cfg.refr > 0;
    if (reflOn) {
      const [w, h] = size(cfg.refl);
      if (!reflRT) {
        reflRaw = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
          minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
          depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType),
        });
        reflRaw.texture.name = 'water-reflection-raw';
        reflRT = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
          generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        });
        reflRT.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        reflRT.texture.name = 'water-reflection';
        resolve.material.uniforms.tColor.value = reflRaw.texture;
        resolve.material.uniforms.tDepth.value = reflRaw.depthTexture;
      } else if (reflRT.width !== w || reflRT.height !== h) { reflRaw.setSize(w, h); reflRT.setSize(w, h); reflDone = false; }
    } else if (reflRT) { reflRaw.dispose(); reflRT.dispose(); reflRaw = reflRT = null; reflDone = false; }
    if (refrOn) {
      const [w, h] = size(cfg.refr);
      if (!refrRT) {
        const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
        refrRT = new THREE.WebGLRenderTarget(w, h, {
          type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, depthTexture: depth,
          generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        });
        refrRT.texture.name = 'water-refraction';
      } else if (refrRT.width !== w || refrRT.height !== h) { refrRT.setSize(w, h); refrDone = false; }
    } else if (refrRT) { refrRT.dispose(); refrRT = null; refrDone = false; }
    enabled.reflection = !!reflRT; enabled.refraction = !!refrRT;
    reflection.texture = reflRT ? reflRT.texture : null;
    refraction.texture = refrRT ? refrRT.texture : null;
    refraction.depth = refrRT ? refrRT.depthTexture : null;
  }

  function configure(tier) {
    cfg = TIERS[tier] || TIERS.medium;
    ensureTargets();
    precompileResolve();
  }

  // Build the resolve's program now (driver threads where KHR_parallel_shader_compile exists), with the
  // reflection target bound so it is the variant the side render will use.
  let resolveCompiled = false;
  function precompileResolve() {
    if (resolveCompiled || !reflRT) return;
    resolveCompiled = true;
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(reflRT);
      if (typeof renderer.compileAsync === 'function') renderer.compileAsync(resolve.quad, resolve.camera).catch(() => {});
      else renderer.compile(resolve.quad, resolve.camera);
    } catch (err) {
      resolveCompiled = false;     // it compiles on first use instead
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  function setBand(y0, y1) {
    const b0 = Math.max(0, Math.min(0.98, y0)), b1 = Math.max(b0 + 0.02, Math.min(1, y1));
    if (Math.abs(b0 - band[0]) < 1e-4 && Math.abs(b1 - band[1]) < 1e-4) return;
    band = [b0, b1];
    ensureTargets();
  }

  /** Render `cam` into `rt` with the water (and anything in `hide` + `extra`) hidden and shadows frozen. */
  function sideRender(rt, cam, after = null, extra = [], clearAlpha = 1) {
    const sm = renderer.shadowMap, autoUpdate = sm.autoUpdate, needsUpdate = sm.needsUpdate;
    const prevTarget = renderer.getRenderTarget(), prevAlpha = renderer.getClearAlpha();
    const hidden = extra.length ? hide.concat(extra) : hide;
    const vis = hidden.map((o) => o.visible);
    sm.autoUpdate = false; sm.needsUpdate = false;
    hidden.forEach((o) => { o.visible = false; });
    env.renderPhase = 'reflection';
    try {
      renderer.setRenderTarget(rt);
      renderer.setClearAlpha(clearAlpha);
      renderer.clear();
      renderer.render(scene, cam);
      if (after) after();
    } finally {
      env.renderPhase = 'main';
      hidden.forEach((o, i) => { o.visible = vis[i]; });
      sm.autoUpdate = autoUpdate; sm.needsUpdate = needsUpdate;
      renderer.setClearAlpha(prevAlpha);
      renderer.setRenderTarget(prevTarget);
    }
  }

  // raw render → clamped colour + object mask (three builds the target's mipmaps after this render)
  const resolveReflection = () => {
    resolve.material.uniforms.uInvProj.value.copy(reflCam.projectionMatrixInverse);
    resolve.material.uniforms.uSize.value.set(reflRT.width, reflRT.height);
    renderer.setRenderTarget(reflRT);
    renderer.render(resolve.quad, resolve.camera);
  };

  function renderReflection() {
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= WATER_LEVEL + 0.05) return false;
    rot.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    reflCam.position.set(camPos.x, 2 * WATER_LEVEL - camPos.y, camPos.z);
    target.set(lookAt.x, 2 * WATER_LEVEL - lookAt.y, lookAt.z);
    reflCam.up.set(0, 1, 0).applyMatrix4(rot).reflect(UP);
    reflCam.lookAt(target);
    reflCam.near = camera.near; reflCam.far = camera.far;
    reflCam.updateMatrixWorld();
    // the mirrored camera sees the band where the water is: crop to it, near plane = the water plane
    bandProjection(reflCam.projectionMatrix, camera.projectionMatrix, band[0], band[1]);
    obliqueNearPlane(reflCam, UP, ORIGIN);
    reflection.matrix.copy(BIAS).multiply(reflCam.projectionMatrix).multiply(reflCam.matrixWorldInverse);
    sideRender(reflRaw, reflCam, resolveReflection);
    return true;
  }

  function renderRefraction() {
    camera.updateMatrixWorld();
    refrCam.position.setFromMatrixPosition(camera.matrixWorld);
    refrCam.quaternion.setFromRotationMatrix(rot.extractRotation(camera.matrixWorld));
    refrCam.near = camera.near; refrCam.far = Math.min(camera.far, REFR_FAR);
    refrCam.updateMatrixWorld();
    bandProjection(refrCam.projectionMatrix, camera.projectionMatrix, band[0], band[1]);
    // the main projection (offsets, jitter and all) with the nearer far plane: z row = −(f+n)/(f−n), −2fn/(f−n)
    const e = refrCam.projectionMatrix.elements, n = refrCam.near, f = refrCam.far;
    e[10] = -(f + n) / (f - n); e[14] = (-2 * f * n) / (f - n);
    obliqueNearPlane(refrCam, DOWN, CLIP_POINT);   // keep only what lies below the highest swash
    refraction.matrix.copy(BIAS).multiply(refrCam.projectionMatrix).multiply(refrCam.matrixWorldInverse);
    refraction.inverse.copy(refrCam.matrixWorld).multiply(refrCam.projectionMatrixInverse);
    let extra = [];
    try { extra = (hideBelow() || []).filter((o) => o && o.isObject3D); } catch (err) { extra = []; }
    sideRender(refrRT, refrCam, null, extra, 0);   // alpha = coverage (opaque geometry writes 1)
    return true;
  }

  // Light signature: a pass re-renders early when the light moved noticeably since its last render
  // (key direction, key colour × intensity — compared relatively — sky colours, night).
  const U = env.uniforms;
  function lightSignature(out) {
    const k = U.uKeyDir.value, c = U.uKeyColor.value, i = U.uKeyIntensity.value, h = U.uSkyHorizon.value, z = U.uSkyZenith.value;
    out[0] = k.x; out[1] = k.y; out[2] = k.z; out[3] = c.r * i; out[4] = c.g * i; out[5] = c.b * i;
    out[6] = h.r; out[7] = h.g; out[8] = h.b; out[9] = z.r; out[10] = z.g; out[11] = z.b; out[12] = U.uNight.value;
    return out;
  }
  function lightMoved(ok, sig, now) {
    if (!ok) return true;
    let d = 0;
    for (let i = 0; i < sig.length; i++) d = Math.max(d, Math.abs(sig[i] - now[i]) / (i >= 3 && i < 6 ? Math.max(0.2, Math.abs(sig[i])) : 1));
    return d > 0.01;
  }

  function update(frame) {
    const out = { reflected: false, refracted: false };
    if (broken) return out;
    try {
      const k = frame % cfg.cycle;
      const sig = lightSignature(sigNow);
      // scheduled slot, or a fast light change (at most every other frame, never both passes at once)
      const reflDue = reflRT && (!reflDone || cfg.reflAt.includes(k) || (frame - reflLast >= 2 && lightMoved(reflSigOk, reflSig, sig)));
      const refrDue = refrRT && (!refrDone || cfg.refrAt.includes(k) || (!reflDue && frame - refrLast >= 2 && lightMoved(refrSigOk, refrSig, sig)));
      if (reflDue) {
        out.reflected = renderReflection();
        if (out.reflected) { reflDone = true; reflLast = frame; reflSig.set(sig); reflSigOk = true; }
      }
      if (refrDue && (!out.reflected || !refrDone)) {
        out.refracted = renderRefraction();
        refrDone = true; refrLast = frame; refrSig.set(sig); refrSigOk = true;
      }
    } catch (err) {
      console.error('[water] side render failed — falling back to the analytic surface:', err);
      broken = true;
      ensureTargets();
    }
    return out;
  }

  configure(env.quality && env.quality.tier);

  return {
    reflection, refraction, enabled,
    cameras: { reflection: reflCam, refraction: refrCam },   // dev introspection (culling checks)
    get band() { return band; },
    get ready() { return { reflection: reflDone && !!reflRT, refraction: refrDone && !!refrRT }; },
    setBand, configure, update,
    setDiscCap(c) { resolve.material.uniforms.uCap.value.set(Math.max(c.r, 1e-3), Math.max(c.g, 1e-3), Math.max(c.b, 1e-3)); },
    dispose() {
      if (reflRT) { reflRaw.dispose(); reflRT.dispose(); }
      if (refrRT) refrRT.dispose();
      resolve.quad.geometry.dispose(); resolve.material.dispose();
    },
  };
}
