// ─────────────────────────────────────────────────────────────────────────────
//  The shore — js/world/shore/index.js ("This Way Home", owner 2026-12-03; docs/BRIEF_SHORE.md). The home:
//  a blue-hour coast seen from under a concrete road bridge (owner reference 9). A painted-family cove
//  (env.cove 'painted', env.coveVariant 'shore': main.js PAINTED_MODULES, the same contract as
//  js/world/plate/index.js — read its header for the interface).
//
//  2.5D: the frame is an offline Cycles render (tools/shore_blender.py: Megascans, Poly Haven and ambientCG
//  assets, credited in assets/CREDITS.md) split into layers (assets/shore/, tools/shore_layers.py) and composited
//  live by ONE full-screen pass (./shore-shader.js): the sky turning slowly behind the bridge, the sea's swell,
//  shimmer and foam, the near grass in the shared wind. Light by design (owner: "everything smooth"): no scene
//  graph to build, no shadows, no meshes; four textures decoded off the main thread (createImageBitmap) and
//  uploaded before the first frame, one cheap pass a frame.
//
//  Story objects (meta.json, projected by the builder): telescope → experience (beside the next pier), the tree's
//  branches → notes (above the near pier), the horizon → contact.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { VERT, FRAG } from './shore-shader.js';
import { swellClock, crestStrength } from '../water-waves.js';
import { setGustPulse } from '../../lib/wind-field.js';

const DIR = 'assets/shore/';
const FILES = { bg: 'bg.webp', fg: 'fg.webp', mask: 'mask.webp', sky: 'sky.webp' };
const DRIFT = 0.06 / 360;              // the sky's turn: 0.06° a second (2 px/s on a 1440p screen)

let metaP = null, texP = null;
function loadMeta() { return (metaP ||= fetch(DIR + 'meta.json').then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); })); }
function loadTex(name, file) {
  return fetch(DIR + file).then((r) => { if (!r.ok) throw new Error(file + ' ' + r.status); return r.blob(); })
    // decoded off the main thread; no flip (rows top-down, like the plates' frame); straight alpha kept
    .then((b) => createImageBitmap(b, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((bmp) => {
      const t = new THREE.Texture(bmp);
      t.flipY = false;
      t.premultiplyAlpha = false;
      t.colorSpace = THREE.NoColorSpace;
      // the plates are minified on most screens (3072 px wide): mipmaps keep the moving grass from sparkling. The
      // sky is magnified and wraps round (a mip chain would seam at its wrap): none there
      t.generateMipmaps = name !== 'sky';
      t.minFilter = t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 1;
      t.wrapS = name === 'sky' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return [name, t];
    });
}
function loadAll() {
  return (texP ||= Promise.all(Object.entries(FILES).map(([k, f]) => loadTex(k, f))).then((l) => Object.fromEntries(l)));
}

export function preload() { loadMeta().catch(() => null); loadAll().catch(() => null); }

// the fixed camera pose: the builder's home camera (lens 22 mm on 36 mm film, pitched up 5.8°, 1.35 m up),
// fov = the 16:9 frame's vertical field (camera.js keeps it and fits the window around the frame)
const TAN_H = 18 / 22, TAN_V = TAN_H * 9 / 16, PITCH = 5.8 * Math.PI / 180, EYE = 1.35;
export const options = {
  post: false,
  view: { position: [0, EYE, 0], target: [0, EYE + 100 * Math.tan(PITCH), -100], fov: (2 * Math.atan(TAN_V) * 180) / Math.PI },
};

/** meta.shore {n, y[]} → the shader's 128 samples (frame y, −1 where no sea is seen) */
function shoreLine(sh) {
  const out = new Float32Array(128).fill(-1);
  if (!sh || !Array.isArray(sh.y) || !sh.y.length) return out;
  for (let k = 0; k < 128; k++) {
    const u = (k / 127) * (sh.y.length - 1), i = Math.floor(u), j = Math.min(i + 1, sh.y.length - 1);
    const a = sh.y[i], b = sh.y[j];
    out[k] = a < 0 || b < 0 ? Math.max(a, b) : a + (b - a) * (u - i);
  }
  return out;
}

// (v2, owner: "I need the wind stuff as well with like the small wind, stronger wind etc, esp with loading in we do a
// stronger") one gust front through the near grass: the strongest as the site first opens on the shore, a lighter one
// each time the way back from a world has finished (the field's own small and bigger winds run on between)
const GUST = { first: { k: 1.2, speed: 5.2, from: 10 }, back: { k: 0.8, speed: 4.6, from: 6 } };

export async function create(ctx) {
  const { env, renderer, camera, scene } = ctx;
  const [meta, tex] = await Promise.all([loadMeta(), loadAll()]);
  const cam = meta.camera || {};
  const sky = meta.sky || {};
  const D2R = Math.PI / 180;
  const uniforms = {
    uBg: { value: tex.bg }, uFg: { value: tex.fg }, uMask: { value: tex.mask }, uSky: { value: tex.sky },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uOver: { value: meta.over || 1.2 },
    uCam: { value: new THREE.Vector4(TAN_H, TAN_V, (cam.pitch ?? 5.8) * D2R, cam.eye ?? EYE) },
    uSkyMap: { value: new THREE.Vector4(sky.u0 ?? 0.5, sky.dir ?? 1, (sky.lat ? sky.lat[0] : -8) * D2R, (sky.lat ? sky.lat[1] : 56) * D2R) },
    uHorizon: { value: meta.horizon ? meta.horizon[1] : 0.612 },
    uTime: { value: 0 }, uDrift: { value: 0 }, uHover: { value: 0 }, uMotion: { value: 1 },
    uWave: { value: new THREE.Vector4(0, 8.2, 0.7, 0) },
    uTele: { value: new THREE.Vector4(0.72, 0.59, 0.05, 0) },
    uPx: { value: new THREE.Vector2(1 / tex.bg.image.width, 1 / tex.bg.image.height) },
    uGustPulse: { value: new THREE.Vector4(0, 0, 0, 0) },
    // the waterline across the frame (tools/shore_layers.py meta.shore): where the breaking waves run up to
    uShoreY: { value: shoreLine(meta.shore) },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.name = 'shore plate';
  quad.frustumCulled = false;
  quad.renderOrder = -1000;
  const object = new THREE.Group();
  object.name = 'shore';
  object.add(quad);
  // upload now, while the intro still plays (no texture upload stalls the first frames)
  if (renderer.initTexture) for (const t of Object.values(tex)) renderer.initTexture(t);

  // ---- where the frame lies (window fractions): camera.js's 16:9 reference frame
  const rect = { x: 0, y: 0, w: 1, h: 1 };
  function layout() {
    const r = (env.view && env.view.refRect) || { x: 0, y: 0, w: 1, h: 1 };
    Object.assign(rect, { x: r.x, y: r.y, w: r.w, h: r.h });
    uniforms.uRect.value.set(r.x, r.y, r.w, r.h);
  }
  const toScreen = (fx, fy) => ({ x: (rect.x + fx * rect.w) * innerWidth, y: (rect.y + fy * rect.h) * innerHeight });
  const ndc = new THREE.Vector3();
  function worldAnchor(fx, fy, out) {
    const p = toScreen(fx, fy);
    ndc.set((p.x / innerWidth) * 2 - 1, 1 - (p.y / innerHeight) * 2, 0.9);
    return out.copy(ndc.unproject(camera));
  }

  // ---- the story objects (frame fractions from meta.json; boxes as frame heights)
  const st = meta.story || {};
  const tel = st.telescope || { at: [0.72, 0.585], top: [0.718, 0.54], foot: [0.72, 0.635] };
  const telH = Math.max(0.03, tel.foot[1] - tel.top[1]);
  uniforms.uTele.value.set(tel.at[0], tel.at[1], telH * 1.6, 0);
  const tree = st.branches || { at: [0.3, 0.2], box: [0.07, 0.07] };
  const hz = meta.horizon ? meta.horizon[1] : 0.612;
  const STORY = [
    { id: 'telescope', section: 'experience', title: 'Telescope', at: tel.at, box: [telH * 0.55, telH * 0.62], anchor: tel.top },
    { id: 'tree', section: 'notes', title: 'Tree', at: tree.at, box: tree.box || [0.07, 0.07], anchor: [tree.at[0], tree.at[1] - 0.04] },
    { id: 'horizon', section: 'contact', title: 'Horizon', at: [0.42, hz], box: [0.09, 0.012], anchor: [0.42, hz], cue: 'horizon' },
  ];
  const hover = { tele: 0, target: 0 };
  const hotspots = STORY.map((s) => {
    const hs = {
      id: s.id, section: s.section, title: s.title, object: null, proxy: null,
      anchor: new THREE.Vector3(), center: new THREE.Vector3(), radius: 0,
      screen() {
        const p = toScreen(s.at[0], s.at[1]);
        const k = rect.h * innerHeight;
        return { x: p.x, y: p.y, hw: Math.max(14, s.box[0] * k), hh: Math.max(9, s.box[1] * k) };
      },
      setHover(on) { if (s.id === 'telescope') hover.target = on ? 1 : 0; },
      setActive() {},
    };
    if (s.cue) hs.cue = s.cue;
    hs.refresh = () => { worldAnchor(s.anchor[0], s.anchor[1], hs.anchor); worldAnchor(s.at[0], s.at[1], hs.center); };
    return hs;
  });
  const refreshAll = () => { layout(); camera.updateMatrixWorld(); for (const h of hotspots) h.refresh(); };
  refreshAll();
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  for (const h of hotspots) if (!env.hotspots.some((x) => x && x.id === h.id)) env.hotspots.push(h);
  // the waterline for the surf's voices (audio-space.js: viewer metres, camera at the origin looking −z)
  env.shoreline = [[-38, 0, -57], [-18, 0, -55], [0, 0, -53.5], [16, 0, -52], [32, 0, -50]];
  const offs = [env.on('resize', refreshAll), env.on('view:changed', refreshAll)];

  // ---- the wave clock (shared with the surf sound: env.uniforms.uWave, 'wave:break')
  if (!env.uniforms.uWave) env.uniforms.uWave = { value: new THREE.Vector4(0, 8.2, 0.7, 0) };
  if (!env.uniforms.uWaveCycle) env.uniforms.uWaveCycle = { value: 0 };
  const clk = {};
  let lastCycle = null, heldT = null;
  let firstGust = false;
  const gust = (g) => {
    const t = uniforms.uTime.value;
    uniforms.uGustPulse.value.set(t, g.k, g.speed, g.from);
    try { setGustPulse(t, g.k, g.speed, g.from); } catch { /* the sound's twin is optional */ }
  };
  offs.push(env.on('world:arrived', (d) => { if (!d || !d.name) gust(GUST.back); }));

  function update(dt, tIn) {
    const still = env.motion === 'still' || (env.motion == null && env.reducedMotion);
    dt = Math.max(0, dt || 0);
    if (!still || heldT === null) heldT = tIn;
    const t = heldT;
    uniforms.uTime.value = t;
    uniforms.uMotion.value = still ? 0 : 1;
    if (!firstGust && !still && document.documentElement.dataset.stage === 'live') { firstGust = true; gust(GUST.first); }
    uniforms.uDrift.value = (t * DRIFT) % 1;
    hover.tele += (hover.target - hover.tele) * (1 - Math.exp(-dt / (hover.target ? 0.35 : 0.8)));
    uniforms.uHover.value = hover.tele;
    swellClock(t, clk);
    const phase = clk.phi - clk.n, S = crestStrength(clk.n);
    uniforms.uWave.value.set(phase, clk.period, S, clk.n);
    const swash = phase < 0.22 ? phase / 0.22 : Math.max(0, 1 - (phase - 0.22) / 0.63);
    env.uniforms.uWave.value.set(phase, clk.period, S, 0.24 * S * swash);
    env.uniforms.uWaveCycle.value = clk.n;
    // (v2b: two sets per swell cycle reach the waterline, at phase 0 and 0.5: the surf's sound breaks with each)
    const half = clk.n * 2 + (phase >= 0.5 ? 1 : 0);
    if (lastCycle !== null && half !== lastCycle && !still && env.emit) {
      env.emit('wave:break', { position: new THREE.Vector3(4, 0, -53), strength: S * (half % 2 ? 0.8 : 1), kind: 'shore' });
    }
    lastCycle = half;
    if (!env.view || env.view.refRect !== rect.__ref) { rect.__ref = env.view && env.view.refRect; refreshAll(); }
  }
  function render() {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  return {
    object,
    hotspots,
    update,
    render,
    poster: { ready: () => true },
    debug: () => ({ rect: { ...rect }, hover: hover.tele, wave: uniforms.uWave.value.toArray(), drift: uniforms.uDrift.value }),
    uniforms,
    dispose() {
      offs.forEach((off) => off());
      for (const h of hotspots) { const i = env.hotspots.indexOf(h); if (i >= 0) env.hotspots.splice(i, 1); }
      quad.geometry.dispose(); mat.dispose();
      for (const t of Object.values(tex)) { t.dispose(); if (t.image && t.image.close) t.image.close(); }
    },
  };
}
