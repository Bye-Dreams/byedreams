// Post-processing for the cove: aerial perspective, restrained bloom, filmic grade, temporal anti-aliasing and
// upscaling.
//
// API — create(ctx) returns {
//   render(dt)       main.js calls this every frame instead of renderer.render(scene, camera)
//   upscales         true while TAA reconstructs the output from a scene rendered at env.renderScale (main then
//                    keeps the canvas at full resolution and publishes env.renderSize; see "Resolution" below)
//   precompile(compileAsync) → Promise[]   main's shader pre-compile: the dynamic-mask variants for every object
//                    that may move (skinned / instanced / animated meshes), so the first small mover costs no stall
//   params           live multipliers (1 = default): { atmosphere, bloom, vignette, soften, grade, dynamic }
//                    (dynamic 0 switches the dynamic-object mask off — dev A/B)
//   aa               'taa' (default) | 'msaa' | 'off' — read / write (dev A/B; only 'taa' upscales)
//   debugView        'haze' | 'distance' | 'bloom' | 'nohaze' | null — replaces the image (dev aid)
//   info()           { aa, output: [w, h], render: [w, h], dynamic: [names of the objects masked last frame],
//                      atmosphere: 'env' | 'fallback' }
//   resetHistory()   drop the TAA history (e.g. after a hard cut)
//   taaUniforms      the resolve's uniforms (dev: live tuning, PERFORMANCE.md §6)
//   dispose()
// }
// Dev flags: ?aa=taa|msaa|off · ?postdebug=haze|distance|bloom|nohaze · ?haze=0 · ?tonemap=aces (A/B only).
//
// Resolution. The OUTPUT is the canvas's drawing buffer (renderer.domElement.width × height). The scene, bloom
// and composite run at the RENDER size: env.renderSize (main: output × env.renderScale) while upscaling, else
// the output size. The TAA resolve and the output pass run at the output size, so a lower render scale costs
// detail only where the history cannot recover it (motion), never the UI-facing output (dither, vignette).
//
// Pipeline (linear HDR until the composite's tone curve; see each file's header):
//   1. scene → sceneRT (HalfFloat + DepthTexture, render size). With TAA the projection carries a Halton
//      sub-pixel jitter for this one render (restored right after; nothing else ever sees it).
//   1b. dynamic mask → maskRT (R8, render size, same jitter): small opaque meshes that moved recently (their
//      transform, their instances or their skeleton; no animals since v6e, so normally none) drawn flat white. Skipped
//      when nothing small moves (no extra pass). Objects can opt in / out with object.userData.taa = 'dynamic' | 'static'.
//   2. bloom pyramid from sceneRT (post-bloom.js) — only genuinely bright sources pass the threshold.
//   3. composite (post-grade.js): aerial perspective from depth (post-atmosphere.js; the sky is excluded,
//      the foreground stays crisp), bloom, exposure, per-phase scene-referred grade, tone curve,
//      display-space split tone → compRT (8-bit sRGB storage of display-linear values, dithered; alpha = mask).
//   4. TAA resolve (post-taa.js) — temporal super-sampling + upscaling of the static view to the output size,
//      history clipping for everything that moves, a fast response on the dynamic mask.
//   5. output → canvas: vignette (≤ 0.15), sRGB transfer, ±1 LSB dither.
//   5b. v7 dawn → golden cut (lighting.js env.cycleCut): the frame on screen is kept at the output pass
//      ('pending' → 'captured'); after the clock jumps ('jumped') the held frame stays for CUT_HOLD s while the
//      sky, shadows and reflections settle (TAA history dropped), then fades to the live scene over CUT_FADE s,
//      sky and horizon first, foreground last (post-grade.js output). Meanwhile the held frame softens a little
//      and dims to ~60 % (over CUT_BLUR s) and the golden scene rises from dim: a short dip (clouds round
//      3; round 2's heavy defocus read as an out-of-focus moment and its pale wash let the new sun ghost in). Cheap: one extra output-pass draw + a mip build per cut and
//      four 8-bit texture fetches per pixel during the ~2.2 s fade.
//   No chromatic aberration, no grain, no depth of field, no light shafts (owner's direction).
//   GPU cost per pass: __app.perf.profile(60) (main.js) labels each pass by its material name (post.*).
//
// env read:    quality (bloom; msaa only for aa = 'msaa'), renderSize (main), atmosphere (lighting; ART_BIBLE
//              fallback while absent), keyDir, day / sunset / night, phase, exposure (else
//              renderer.toneMappingExposure), frame, params, view.frame (camera: pillarboxed windows rasterise
//              the scene only inside the visible frame). Every field is optional.
// env written: renderPhase = 'main' (before the scene render) and 'taa-mask' during the mask draw.
// events:      handles 'resize' and 'quality:changed'; emits none.
// renderer:    post owns the tone curve (AgX + per-phase look, post-grade.js); renderer.toneMapping only
//              affects the no-post path. renderer.toneMappingExposure is used only when env.exposure is
//              missing (exposure is applied once, in the composite).
import * as THREE from 'three';
import { clamp } from '../lib/util.js';
import { createTarget, createViewUniforms, updateViewUniforms, compilePass } from './post-common.js';
import { createAtmosphere } from './post-atmosphere.js';
import { createBloom } from './post-bloom.js';
import { createGrade, LOOKS } from './post-grade.js';
import { createTaa } from './post-taa.js';

const AA_MODES = ['taa', 'msaa', 'off'];
// seconds (lighting.js CUT_SECONDS ≈ hold + fade plus a margin). v7 fix: the held dawn frame dissolves into a
// soft wash over CUT_BLUR (post-grade.js), so the golden scene comes in over colour, not over a second picture
const CUT_HOLD = 0.15, CUT_FADE = 1.2, CUT_BLUR = 0.3; // (clouds round 3: a short dip, ≈ 1.35 s in all)
const DYNAMIC = {
  maxRadiusPx: 48,    // only SMALL movers need the mask (large ones are handled by history clipping)
  maxInstances: 16,   // an InstancedMesh with more instances is scenery (vegetation), never a small mover
  holdFrames: 30,     // an object stays in the mask this long after it last moved
  rescanFrames: 90,   // how often the scene is searched for candidates
};

// ---------------------------------------------------------------- dynamic-object mask
// Small opaque meshes whose transform, instance matrices or skeleton changed recently — the only things in this
// fixed view that move as whole objects (wind and waves move vertices in shaders and stay out of it).
function createDynamicMask(renderer, scene, camera) {
  const target = createTarget(1, 1, { type: THREE.UnsignedByteType, format: THREE.RedFormat, filter: THREE.NearestFilter });
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
  material.name = 'post.dynamic-mask';
  const records = new Map();   // object → { m: Float64Array(16) last world matrix, v: instance version, moved: frame }
  const list = [];
  const clearColor = new THREE.Color();
  const sphere = new THREE.Sphere(), camPos = new THREE.Vector3(), tmp = new THREE.Matrix4();
  let rescanAt = 0, pxPerRadian = 1000;

  const shown = (o) => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };
  const tag = (o) => (o.userData ? o.userData.taa : undefined);

  function eligible(o) {
    if (!o.isMesh || tag(o) === 'static') return false;
    if (tag(o) === 'dynamic') return true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.colorWrite === false || m.visible === false) return false;
    return !o.isInstancedMesh || o.count <= DYNAMIC.maxInstances;
  }
  function scan(frame) {
    rescanAt = frame + DYNAMIC.rescanFrames;
    const seen = new Set();
    scene.traverse((o) => {
      if (!eligible(o)) return;
      seen.add(o);
      if (!records.has(o)) records.set(o, { m: Float64Array.from(o.matrixWorld.elements), v: o.isInstancedMesh ? o.instanceMatrix.version : 0, moved: -Infinity });
    });
    for (const o of records.keys()) if (!seen.has(o)) records.delete(o);
  }
  // largest on-screen radius (pixels) of the object (each instance for an InstancedMesh)
  function radiusPx(o) {
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    let r = 0;
    const one = (matrix) => {
      sphere.copy(g.boundingSphere).applyMatrix4(matrix);
      r = Math.max(r, (sphere.radius / Math.max(0.5, sphere.center.distanceTo(camPos) - sphere.radius)) * pxPerRadian);
    };
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, tmp); one(tmp.premultiply(o.matrixWorld)); }
    else one(o.matrixWorld);
    return r;
  }

  // The objects to mask this frame (call after the scene render: world matrices are current).
  function collect(frame, outputHeight) {
    list.length = 0;
    if (frame >= rescanAt) scan(frame);
    if (!records.size) return list;
    camPos.setFromMatrixPosition(camera.matrixWorld);
    pxPerRadian = outputHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 50) / 2));
    for (const [o, rec] of records) {
      if (!shown(o)) continue;
      let moved = o.isSkinnedMesh || tag(o) === 'dynamic';
      const e = o.matrixWorld.elements;
      for (let i = 0; i < 16; i++) if (e[i] !== rec.m[i]) { moved = true; rec.m[i] = e[i]; }
      if (o.isInstancedMesh && o.instanceMatrix.version !== rec.v) { moved = true; rec.v = o.instanceMatrix.version; }
      if (moved) rec.moved = frame;
      if (frame - rec.moved >= DYNAMIC.holdFrames) continue;
      if (tag(o) !== 'dynamic' && radiusPx(o) > DYNAMIC.maxRadiusPx) continue;
      list.push(o);
    }
    return list;
  }

  // Draw `objects` flat into the mask (the caller has the jittered projection applied).
  function render(objects) {
    renderer.getClearColor(clearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    for (const o of objects) {
      const own = o.material;
      o.material = material;
      try { renderer.render(o, camera); } finally { o.material = own; }
    }
    renderer.setClearColor(clearColor, clearAlpha);
    return target.texture;
  }

  // Compile the mask program for every candidate's variant (skinning, instancing) without blocking.
  function precompile(compileAsync) {
    scan(0);
    const jobs = [];
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    try {
      for (const o of records.keys()) {
        const own = o.material;
        o.material = material;
        try { jobs.push(compileAsync(o)); } finally { o.material = own; }   // compile() reads it synchronously
      }
    } finally { renderer.setRenderTarget(previous); }
    return jobs;
  }

  return {
    target, collect, render, precompile,
    names: () => list.map((o) => o.name || o.type),
    setSize: (w, h) => target.setSize(w, h),
    dispose() { target.dispose(); material.dispose(); records.clear(); },
  };
}

export async function create(ctx) {
  const { renderer, scene, camera, env } = ctx;
  const flags = env.params instanceof URLSearchParams ? env.params : new URLSearchParams();
  const params = { atmosphere: 1, bloom: 1, vignette: 1, soften: 1, grade: 1, dynamic: 1 };
  if (flags.get('haze') === '0') params.atmosphere = 0;
  let aa = AA_MODES.includes(flags.get('aa')) ? flags.get('aa') : 'taa';
  const curve = flags.get('tonemap') === 'aces' ? 'aces' : 'agx'; // ACES only as a dev A/B reference

  const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const sceneRT = createTarget(1, 1, { depthTexture });
  const compRT = createTarget(1, 1, { type: THREE.UnsignedByteType, filter: THREE.NearestFilter });
  compRT.texture.colorSpace = THREE.SRGBColorSpace; // SRGB8_ALPHA8: hardware sRGB encode / decode
  const view = createViewUniforms(depthTexture);
  const atmosphere = createAtmosphere();
  const bloom = createBloom(renderer);
  const grade = createGrade(renderer, view, atmosphere);
  const taa = createTaa(renderer);
  const dynamic = createDynamicMask(renderer, scene, camera);
  if (flags.get('postdebug')) grade.debugView = flags.get('postdebug');

  const output = new THREE.Vector2(), size = new THREE.Vector2(), texel = new THREE.Vector2(1, 1);
  const upscaling = () => aa === 'taa';

  // ---------------------------------------------------------------- sizes (checked every frame: cheap)
  function syncSize() {
    const canvas = renderer.domElement;
    const ow = Math.max(1, canvas.width), oh = Math.max(1, canvas.height);
    const r = env.renderSize;
    let rw = ow, rh = oh;
    if (upscaling() && r && r.x >= 1 && r.y >= 1 && r.x <= ow && r.y <= oh) { rw = Math.round(r.x); rh = Math.round(r.y); }
    if (output.x !== ow || output.y !== oh) {
      output.set(ow, oh);
      taa.setSize(ow, oh);     // a new output size invalidates the history; a new render size does not
    }
    if (size.x === rw && size.y === rh) return;
    size.set(rw, rh);
    texel.set(1 / rw, 1 / rh);
    sceneRT.setSize(rw, rh);
    compRT.setSize(rw, rh);
    dynamic.setSize(rw, rh);
    bloom.setSize(rw, rh);
  }

  // MSAA on the scene target only in the 'msaa' A/B mode (quality.msaa samples, 4 if the tier says 0):
  // TAA replaces it — cheaper on the iGPU, and alpha-tested leaves need TAA anyway.
  function syncSamples() {
    const wanted = (env.quality && env.quality.msaa | 0) || 4;
    const samples = aa === 'msaa' ? Math.min(wanted, renderer.capabilities.maxSamples || 0) : 0;
    if (samples === sceneRT.samples) return;
    sceneRT.samples = samples;
    sceneRT.dispose();
  }

  // ---------------------------------------------------------------- per-phase look
  const look = structuredClone(LOOKS.day);
  const NEUTRAL = { toe: 1.25, contrast: 1.25, saturation: 1, scotopic: 0, shadowTint: [1, 1, 1], highlightTint: [1, 1, 1] };
  // v8: three looks weighted by env.gradeW (lighting; the rest of 1 is 'day', raw clocks only); without it
  // the lighting weights day / sunset / night (darkness) pick day / golden / blue.
  const W = [['day', 0], ['golden', 0], ['blue', 0], ['dawn', 0]];
  function blendLook() {
    const gw = env.gradeW;
    if (gw && Number.isFinite(gw.golden)) {
      W[1][1] = Math.max(0, gw.golden); W[2][1] = Math.max(0, gw.blue); W[3][1] = Math.max(0, gw.dawn);
      W[0][1] = Math.max(0, 1 - W[1][1] - W[2][1] - W[3][1]);
    } else {
      W[0][1] = Number.isFinite(env.day) ? env.day : 1; W[1][1] = Number.isFinite(env.sunset) ? env.sunset : 0;
      W[2][1] = Number.isFinite(env.night) ? env.night : 0; W[3][1] = 0;
    }
    const total = W.reduce((a, w) => a + w[1], 0) || 1;
    for (const key of Object.keys(look)) {
      const d = LOOKS.day[key];
      if (Array.isArray(d)) {
        for (let i = 0; i < d.length; i++) { let v = 0; for (const [n, w] of W) v += LOOKS[n][key][i] * w; look[key][i] = v / total; }
      } else { let v = 0; for (const [n, w] of W) v += LOOKS[n][key] * w; look[key] = v / total; }
    }
    const k = clamp(params.grade, 0, 2);
    for (const key of Object.keys(NEUTRAL)) {
      if (Array.isArray(look[key])) for (let i = 0; i < 3; i++) look[key][i] = NEUTRAL[key][i] + (look[key][i] - NEUTRAL[key][i]) * k;
      else look[key] = NEUTRAL[key] + (look[key] - NEUTRAL[key]) * k;
    }
    look.bloom *= params.bloom;
    look.vignette = clamp(look.vignette * params.vignette, 0, 0.6);
    look.soften *= params.soften;
  }

  // Exposure is applied exactly once, in the composite (lighting mirrors env.exposure into
  // renderer.toneMappingExposure for the no-post path; the composite's tone curve runs at exposure 1).
  const exposure = () => (Number(env.exposure) > 0 ? Number(env.exposure) : renderer.toneMappingExposure || 1);

  // ---------------------------------------------------------------- TAA jitter on the projection
  const savedProjection = new THREE.Matrix4(), savedProjectionInverse = new THREE.Matrix4();
  function applyJitter(jitter) {
    savedProjection.copy(camera.projectionMatrix);
    savedProjectionInverse.copy(camera.projectionMatrixInverse);
    const e = camera.projectionMatrix.elements;
    // NDC.x = P00·x/w − e[8] for a perspective camera: lowering e[8] by 2j/W moves the image by +j pixels
    // (render-resolution pixels: the jitter lives on the grid the scene is rasterised on)
    e[8] -= (2 * jitter.x) / size.x;
    e[9] -= (2 * jitter.y) / size.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  function restoreJitter() {
    camera.projectionMatrix.copy(savedProjection);
    camera.projectionMatrixInverse.copy(savedProjectionInverse);
  }

  // ---------------------------------------------------------------- frame
  const compositeFrame = { scene: sceneRT.texture, bloom: null, mask: null, sceneTexel: texel, look, exposure: 1, curve, frame: 0 };
  const outputFrame = { input: null, vignette: 0, aspect: 1, frame: 0, capture: false, hold: -1, holdBlur: 0 };
  const cutFade = { start: 0, held: false };

  // Pillarbox (window aspect > 2.4, camera.js): only the visible frame of the scene is rasterised; main clears
  // the bars on the canvas. A 2-pixel margin keeps the TAA neighbourhood at the frame's edge real.
  function syncScissor() {
    const f = env.view && env.view.frame;
    const on = !!f && (f.x0 > 0.0005 || f.x1 < 0.9995);
    if (on) {
      const x0 = Math.max(0, Math.floor(f.x0 * size.x) - 2), x1 = Math.min(size.x, Math.ceil(f.x1 * size.x) + 2);
      sceneRT.scissor.set(x0, 0, x1 - x0, size.y);
    }
    sceneRT.scissorTest = on;
  }

  function render() {
    syncSize();
    syncSamples();
    syncScissor();
    blendLook();
    const jitter = aa === 'taa' && camera.isPerspectiveCamera ? taa.nextJitter() : null;
    const frame = env.frame | 0;

    env.renderPhase = 'main';
    const autoClear = renderer.autoClear;
    renderer.autoClear = true;
    if (jitter) applyJitter(jitter);
    compositeFrame.mask = null;
    try {
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      updateViewUniforms(view, camera, renderer);
      renderer.autoClear = false;
      if (jitter && params.dynamic > 0) {
        const movers = dynamic.collect(frame, output.y);
        if (movers.length) {
          env.renderPhase = 'taa-mask';
          compositeFrame.mask = dynamic.render(movers);
        }
      }
    } finally {
      env.renderPhase = 'main';
      if (jitter) restoreJitter();
    }
    renderer.autoClear = false; // every pass below overwrites all of its pixels

    atmosphere.update(env, camera, params.atmosphere);
    compositeFrame.exposure = exposure();
    compositeFrame.frame = frame;
    compositeFrame.bloom = null;
    if ((env.quality ? env.quality.bloom !== false : true) && look.bloom > 0) {
      compositeFrame.bloom = bloom.render(sceneRT.texture, { threshold: look.threshold, knee: look.knee, exposure: compositeFrame.exposure });
    }
    grade.composite(compositeFrame, compRT);

    // the dawn → golden cut (see the header)
    const cut = env.cycleCut;
    outputFrame.capture = false;
    outputFrame.hold = -1;
    if (cut && cut.state === 'pending') { outputFrame.capture = true; cut.state = 'captured'; cutFade.held = true; }
    else if (cut && cut.state === 'jumped') {
      if (!cutFade.start) { cutFade.start = performance.now(); taa.reset(); }
      const t = (performance.now() - cutFade.start) / 1000;
      outputFrame.hold = cutFade.held ? Math.max(0, t - CUT_HOLD) / CUT_FADE : 1;
      // the held frame dissolves into a soft wash first (from the jump on: the frozen water never reads)
      const b = clamp(t / CUT_BLUR);
      outputFrame.holdBlur = b * b * (3 - 2 * b);
      if (outputFrame.hold >= 1) { env.cycleCut = null; cutFade.start = 0; cutFade.held = false; grade.releaseHold(); }
    }
    outputFrame.input = jitter ? taa.resolve(compRT.texture, size) : compRT.texture;
    outputFrame.vignette = look.vignette;
    outputFrame.aspect = output.x / output.y;
    outputFrame.frame = frame;
    grade.output(outputFrame);

    renderer.autoClear = autoClear;
    renderer.setRenderTarget(null);
  }

  // Compile every pass without blocking (KHR_parallel_shader_compile: main's other modules keep loading
  // meanwhile), each against the target it draws into — the output pass against the canvas, because three
  // keys programs by the target's colour space — then run one warm-up frame of the passes and forget it.
  syncSize();
  syncSamples();
  blendLook();
  await Promise.all([
    ...bloom.materials.map((m) => compilePass(renderer, m, sceneRT)),
    compilePass(renderer, grade.materials.composite, compRT),
    compilePass(renderer, taa.material, compRT),
    compilePass(renderer, grade.materials.output, null),
  ]).catch((err) => console.warn('[post] pass pre-compile failed:', err));
  compositeFrame.bloom = bloom.render(sceneRT.texture, { threshold: 1, knee: 0.5, exposure: 1 });
  grade.composite(compositeFrame, compRT);
  grade.output({ ...outputFrame, input: taa.resolve(compRT.texture, size), aspect: 1 });
  renderer.setRenderTarget(null);
  taa.reset();

  const unsubscribe = [
    env.on('resize', syncSize),
    env.on('quality:changed', () => { syncSize(); syncSamples(); }),
  ];

  return {
    render,
    params,
    get upscales() { return upscaling(); },
    precompile: (compileAsync) => dynamic.precompile(compileAsync),
    get aa() { return aa; },
    set aa(mode) { if (AA_MODES.includes(mode) && mode !== aa) { aa = mode; taa.reset(); } },
    get debugView() { return grade.debugView; },
    set debugView(name) { grade.debugView = name; },
    info: () => ({ aa, output: output.toArray(), render: size.toArray(), dynamic: dynamic.names(), atmosphere: atmosphere.state.source }),
    resetHistory: () => taa.reset(),
    taaUniforms: taa.material.uniforms,   // dev: live tuning of the resolve (see post-taa.js)
    dispose() {
      unsubscribe.forEach((off) => off());
      for (const part of [bloom, grade, taa, dynamic]) part.dispose();
      sceneRT.dispose();
      compRT.dispose();
      depthTexture.dispose();
    },
  };
}
