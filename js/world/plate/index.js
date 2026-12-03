// ─────────────────────────────────────────────────────────────────────────────
//  The painted cove — js/world/painted/index.js (v11, docs/BRIEF_V11.md decision 2; contract:
//  docs/AUDIT_V11.md §Contracts "Cove variant"). OWNER: the cove builder (js/world/painted/**,
//  assets/cove-painted/**, tools/cove_painted_*.py). This file is the ENTRY POINT main.js loads when
//  the cove variant is 'painted' (env.cove: site.cove in js/content.js, default 'painted';
//  ?cove=classic|painted overrides). The classic cove (js/world/* minus this folder) is never loaded
//  then, and this folder is never loaded for ?cove=classic.
//
//  WHAT IS HERE: owner plate 36 (owner-supplied concept art) prepared by tools/cove_painted_prep.py into
//  layers (assets/cove-painted/: colour 2x, the sky alone, a background without the swaying things, three
//  matte textures) and composited live by ONE full-screen pass (./plate-shader.js: drifting sky, wind in
//  leaves / vines / plumes / grass, the living sea and swash, the three phase grades), plus the real 3D
//  telescope (./telescope.js) on the dark rock at the lower right. Story objects below.
//
//  ── Interface (what main.js uses) ─────────────────────────────────────────────────────────────────
//  Module list in painted mode (main.js PAINTED_MODULES): ui, camera, lighting, wind, [post], cove
//  (this file), interaction, audio. NOT loaded: cave, sky, land, terrain, vegetation, water, props.
//  You may import any classic module file read-only (water-*.js, veg-*.js, props/telescope.js, kit.js,
//  rocks-material.js …) and build your own instances; never change their behaviour for the classic
//  cove (backward-compatible additions only; the classic frames must stay pixel-identical).
//
//  export const options = {
//    post: false,   true → main also loads js/fx/post.js and renders through it (TAA upscale, grade,
//                   aerial perspective from depth, AgX). false → no post at all: render() below (or
//                   main's plain renderer.render(scene, camera)) draws straight to the canvas.
//    view: { position, target, fov } | null   the fixed camera pose for this cove (fov = vertical
//                   degrees at 16:9, like layout.VIEW). main applies it before the camera exists
//                   (as if ?cam= were given; an explicit ?cam= still wins). camera.js then keeps it
//                   fixed and applies its aspect policy (env.view: horizonY, refRect, frame …).
//  }
//  export function preload(ctx)            optional: start downloads (called as soon as the script loads)
//  export async function create(ctx) → {   ctx = main's module ctx (THREE, renderer, scene, camera, env,
//                                          layout, quality, content, getModule, progress, yield, precompile)
//    object,          THREE.Object3D: main adds it to ctx.scene. Name top-level parts (perf.ablate hides
//                     each top-level scene child in turn and profiles it)
//    update(dt, t),   per rendered frame (t = env.time, frozen under ?freeze). While the cove is held
//                     (Art wall, a world up) main calls it at 4 Hz with the time owed (KEEP_ALIVE).
//    render?(dt),     optional: main calls it INSTEAD of post.render / renderer.render(scene, camera)
//                     (draw to the canvas: renderer.setRenderTarget(null)). perf.profile() times every
//                     renderer.render call inside it, so passes show up per pass.
//    ready?,          optional Promise: the first frame waits for it (≤ 15 s)
//    hotspots,        the story objects, also pushed into env.hotspots (format below)
//    poster?: { ready() → bool }   optional: tools/make_posters.py (painted variant) waits until true
//    dispose?()
//  }
//  Inputs to read (never write): env.phase ('dawn' | 'golden' | 'blue'), env.gradeW {golden, blue, dawn}
//  (smooth weights during the automatic cycle and its cut, js/world/lighting.js), env.clock, env.night,
//  env.palette-ish colours (skyZenith, skyHorizon, hazeColor, keyColor, keyDir, moonDir), env.quality.tier
//  ('high' | 'medium' | 'low': every layer must render on high AND medium), env.view (camera.js),
//  env.time, env.held, env.reducedMotion / env.motion ('still' → hold ambient motion).
//  Wind: js/lib/wind-field.js (shared with Contact and Notes; viewer-space x / d in metres).
//  Sound: js/audio/* reads env.hotspots / layout for positions; tell the audio owner what you publish.
//
//  Hotspot format (interaction.js, labels.js and the story keys read it):
//    { id, section, title, object (Object3D | null: hidden object → not pickable), proxy (Object3D on
//      LAYERS.HOTSPOT, raycast | null), screen?() → { x, y, hw, hh } px (a screen-space box, tried
//      after the proxies), cue?: 'horizon' (labels draw the horizon hairline cue), anchor (THREE.Vector3:
//      where the label's leader ends, projected with env.camera), center (Vector3), radius,
//      setHover(on) (the object's own quiet response: e.g. the tree's extra leaf sway), setActive(on) }
//  Story objects of the painted cove (BRIEF_V11 decision 2): telescope → experience (real 3D on the
//  dark rock at the lower right), tree → notes, horizon → contact. No campfire, no sketchbook.
//  Interaction adds its own classic 'horizon' entry only when none with id 'horizon' exists: this
//  module publishes its own before interaction is created.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { VERT, FRAG, FRAME, HORIZON, FOCAL, EYE } from './plate-shader.js';
import { swellClock, crestStrength } from '../water-waves.js';
import { createTelescope } from './telescope.js';

const DIR = 'assets/cove-plate/';
const FILES = { color: 'color.webp', sky: 'sky.webp', bg: 'bg.webp', m1: 'm1.png', m2: 'm2.png', m3: 'm3.png' };
// The plate is 1600x726 (2.2:1), the reference frame 16:9: it is fitted to the frame's width and the
// missing height is split 40 % above / 60 % below (FRAME.top = (900 − 726) · 0.4 plate px of sky above);
// tools/cove_painted_prep.py painted the extensions (sky and canopy above, foreground below, sides for
// frames wider than 2:1), so the tree and the ocean are never cropped.

// The story objects as data (plate pixels). box = half sizes of the hit box; anchor = where the label's
// leader ends (plate px). The telescope's box follows the real 3D model (./telescope.js) when it exists.
export const STORY = [
  { id: 'telescope', section: 'experience', title: 'Telescope', at: [1402, 612], box: [48, 52], anchor: [1402, 560] },
  { id: 'tree', section: 'notes', title: 'Tree', at: [425, 238], box: [150, 70], anchor: [430, 182] },
  { id: 'horizon', section: 'contact', title: 'Horizon', at: [1010, 487], box: [90, 16], anchor: [1010, 487], cue: 'horizon' },
];

// The camera pose that puts the 3D sea horizon on the plate's horizon (plate y 487.5 → 0.619 of the 16:9
// frame with the fit above): pitched up 6.33°, EYE m above the sea.
export const options = {
  post: false,
  view: { position: [0, EYE, 0], target: [0, EYE + 100 * Math.tan(6.33 * Math.PI / 180), -100], fov: 50 },
};

// Splash sites (plate px): the seaward faces of rocks in the surf; v = their shore distance (px, − = out)
const SPLASH_SITES = [
  { x: 742, y: 566, v: -32 }, { x: 930, y: 527, v: -70 }, { x: 1442, y: 620, v: -38 }, { x: 612, y: 556, v: -22 },
];

const loader = new THREE.TextureLoader();
let texPromise = null;
function loadAll() {
  if (texPromise) return texPromise;
  texPromise = Promise.all(Object.entries(FILES).map(([k, f]) => new Promise((resolve, reject) => {
    loader.load(DIR + f, (t) => {
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = k === 'color' || k === 'sky';
      t.minFilter = t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      resolve([k, t]);
    }, undefined, reject);
  }))).then((list) => Object.fromEntries(list));
  return texPromise;
}

export function preload() { loadAll().catch(() => null); }

/** plate px → world point on the sea / beach plane (y = 0); the camera is at (0, EYE, 0) looking along −z. */
export function plateToGround(x, y, out = new THREE.Vector3()) {
  const dy = Math.max(0.5, y - HORIZON);
  const d = (EYE * FOCAL) / dy;
  return out.set(((x - 800) / FOCAL) * d, 0, -d);
}

export async function create(ctx) {
  const { env, renderer, camera, scene } = ctx;
  const tex = await loadAll();
  const uniforms = {
    uColor: { value: tex.color }, uSky: { value: tex.sky }, uBg: { value: tex.bg },
    uM1: { value: tex.m1 }, uM2: { value: tex.m2 }, uM3: { value: tex.m3 },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uGrade: { value: new THREE.Vector3(0, 1, 0) },
    uTime: { value: 0 },
    uWave: { value: new THREE.Vector4(0, 8.2, 0.7, 0) },
    uHover: { value: 0 },
    uSplash: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 9, 0)) },
    uShadow: { value: new THREE.Vector4(0, 0, 0, 0) },
    uShadow2: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFrame: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.name = 'painted plate';
  quad.frustumCulled = false;
  quad.renderOrder = -1000;
  const object = new THREE.Group();
  object.name = 'painted cove';
  object.add(quad);
  if (renderer.initTexture) for (const t of Object.values(tex)) renderer.initTexture(t);

  // ---- the telescope (real 3D, its own supersampled pass; composited by a quad in the main scene)
  let tele = null;
  try {
    tele = createTelescope(ctx, {});
    object.add(tele.sprite);
  } catch (err) { console.error('[painted] telescope failed — the cove runs without it:', err); tele = null; }

  // ---- where the plate lies (window fractions): camera.js's 16:9 reference frame
  const rect = { x: 0, y: 0, w: 1, h: 1 };
  function layoutPlate() {
    const r = (env.view && env.view.refRect) || { x: 0, y: 0, w: 1, h: 1 };
    rect.x = r.x; rect.y = r.y; rect.w = r.w; rect.h = r.h;
    uniforms.uRect.value.set(r.x, r.y, r.w, r.h);
  }
  // plate px → window px
  const toScreen = (u, v) => ({
    x: (rect.x + (u / FRAME.w) * rect.w) * innerWidth,
    y: (rect.y + ((v + FRAME.top) / FRAME.h) * rect.h) * innerHeight,
  });
  const ndc = new THREE.Vector3();
  function worldAnchor(u, v, out) {
    const p = toScreen(u, v);
    ndc.set((p.x / innerWidth) * 2 - 1, 1 - (p.y / innerHeight) * 2, 0.9);
    return out.copy(ndc.unproject(camera));
  }

  // ---- the story objects
  const hover = { tree: 0, treeTarget: 0 };
  const hotspots = STORY.map((s) => {
    const hs = {
      id: s.id, section: s.section, title: s.title, object: null, proxy: null,
      anchor: new THREE.Vector3(), center: new THREE.Vector3(), radius: 0,
      screen() {
        if (s.id === 'telescope' && tele) {
          const b = tele.box;
          return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.52, hw: b.w * 0.36, hh: b.h * 0.42 };
        }
        const p = toScreen(s.at[0], s.at[1]);
        const k = rect.w * innerWidth / FRAME.w;
        return { x: p.x, y: p.y, hw: s.box[0] * k, hh: Math.max(9, s.box[1] * k) };
      },
      setHover(on) { if (s.id === 'tree') hover.treeTarget = on ? 1 : 0; },
      setActive() {},
    };
    if (s.cue) hs.cue = s.cue;
    hs.refresh = () => {
      if (s.id === 'telescope' && tele) {
        hs.anchor.copy(tele.info.anchor); hs.center.copy(tele.info.center); hs.radius = 1.0; hs.object = tele.group;
        return;
      }
      worldAnchor(s.anchor[0], s.anchor[1], hs.anchor); worldAnchor(s.at[0], s.at[1], hs.center);
    };
    return hs;
  });
  const refreshAll = () => {
    layoutPlate(); camera.updateMatrixWorld();
    if (tele) {
      tele.resize(renderer);
      const sh = tele.shadow();
      const fy = Math.max(...sh.feet.map((f) => f[1]));
      const fx = sh.feet.map((f) => f[0]).sort((a, b) => a - b);
      uniforms.uShadow.value.set((fx[0] + fx[2]) / 2, fy, Math.max(8, (fx[2] - fx[0]) * 0.75), 4.5);
      uniforms.uShadow2.value.set(fx[0], fx[1], fx[2], 1);
    }
    for (const h of hotspots) h.refresh();
  };
  refreshAll();
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  for (const h of hotspots) if (!env.hotspots.some((x) => x && x.id === h.id)) env.hotspots.push(h);
  const offs = [env.on('resize', refreshAll), env.on('view:changed', refreshAll)];

  // ---- the wave clock (shared with the surf sound: env.uniforms.uWave, 'wave:break'; no water module here)
  if (!env.uniforms.uWave) env.uniforms.uWave = { value: new THREE.Vector4(0, 8.2, 0.7, 0) };
  if (!env.uniforms.uWaveCycle) env.uniforms.uWaveCycle = { value: 0 };
  const clk = {};
  let lastCycle = null;
  const splashes = SPLASH_SITES.map(() => ({ age: 99, strength: 0, prev: null }));
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  // ---- phase weights (smoothed, so the automatic cycle's dawn → golden cut is a soft change here)
  const grade = { g: 0, b: 1, d: 0, init: false };
  const isPoster = !!(env.params && env.params.has && env.params.has('poster'));

  let heldT = null;
  function update(dt, tIn) {
    const still = env.motion === 'still' || (env.motion == null && env.reducedMotion);
    dt = Math.max(0, dt || 0);
    // motion 'still' (reduced motion): the sky, the plants and the sea hold where they are
    if (!still || heldT === null) heldT = tIn;
    const t = heldT;
    if (still) dt = 0;
    uniforms.uTime.value = t;
    uniforms.uFrame.value = (uniforms.uFrame.value + 1) % 1000;

    const gw = env.gradeW || { golden: 0, blue: 1, dawn: 0 };
    const sum = (gw.golden || 0) + (gw.blue || 0) + (gw.dawn || 0) || 1;
    const tg = (gw.golden || 0) / sum, tb = (gw.blue || 0) / sum, td = (gw.dawn || 0) / sum;
    if (!grade.init || still || isPoster) { grade.g = tg; grade.b = tb; grade.d = td; grade.init = true; }
    else {
      const far = Math.abs(tg - grade.g) + Math.abs(td - grade.d);
      const k = far > 0.25 ? 1 - Math.exp(-dt / 0.8) : 1;           // a jump (the cycle's cut) fades over ~2 s
      grade.g += (tg - grade.g) * k; grade.b += (tb - grade.b) * k; grade.d += (td - grade.d) * k;
    }
    uniforms.uGrade.value.set(grade.g, grade.b, grade.d);

    // the tree's answer to hover: a small extra sway of its leaves, eased in / out (no glow)
    hover.tree += (hover.treeTarget - hover.tree) * (1 - Math.exp(-dt / (hover.treeTarget ? 0.45 : 0.9)));
    uniforms.uHover.value = hover.tree;

    // the wave clock (water-waves.js): phase 0 = the bore reaches the mean waterline
    swellClock(t, clk);
    const phase = clk.phi - clk.n, S = crestStrength(clk.n);
    uniforms.uWave.value.set(phase, clk.period, S, clk.n);
    const swash = phase < 0.22 ? phase / 0.22 : Math.max(0, 1 - (phase - 0.22) / 0.63);
    env.uniforms.uWave.value.set(phase, clk.period, S, 0.24 * S * swash);
    env.uniforms.uWaveCycle.value = clk.n;
    if (lastCycle !== null && clk.n !== lastCycle && !still && env.emit) {
      env.emit('wave:break', { position: plateToGround(1000, 622), strength: S, kind: 'shore' });
    }
    // as the crest passes each rock: now and then a small splash (strong crests only, not every time)
    for (let i = 0; i < SPLASH_SITES.length; i++) {
      const site = SPLASH_SITES[i], sp = splashes[i];
      const hit = 0.42 + 0.58 * Math.pow(Math.max(0, 1 + site.v / 80), 1 / 1.2);
      if (sp.prev !== null && !still && sp.prev < hit && phase >= hit && S > 0.55 && hash(clk.n * 7.31 + i * 3.7) < 0.55) {
        sp.age = 0;
        sp.strength = Math.min(1, 0.45 + 0.6 * (S - 0.55) / 0.45) * (0.7 + 0.3 * hash(clk.n + i));
        if (env.emit) env.emit('wave:break', { position: plateToGround(site.x, site.y + 12), strength: sp.strength, kind: 'rock' });
      }
      sp.prev = phase;
      sp.age += dt;
      const u = uniforms.uSplash.value[i];
      if (sp.age < 1.8) u.set(site.x, site.y, sp.age, sp.strength); else u.set(0, 0, 9, 0);
    }
    lastCycle = clk.n;

    if (tele) tele.update(dt, t, uniforms.uGrade.value);
    if (!env.view || env.view.refRect !== rect.__ref) { rect.__ref = env.view && env.view.refRect; refreshAll(); }
  }

  // main calls this instead of renderer.render: the telescope's small pass, then the frame
  function render() {
    if (tele) tele.render(renderer);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  return {
    object,
    hotspots,
    update,
    render,
    poster: { ready: () => true },
    // dev / tests: window.__app.getModule?.('cove').debug()
    debug: () => ({ grade: { ...grade }, wave: uniforms.uWave.value.toArray(), hover: hover.tree, rect: { ...rect }, splashes: splashes.map((s) => s.age) }),
    uniforms,
    dispose() {
      offs.forEach((off) => off());
      for (const h of hotspots) { const i = env.hotspots.indexOf(h); if (i >= 0) env.hotspots.splice(i, 1); }
      quad.geometry.dispose(); mat.dispose();
      for (const t of Object.values(tex)) t.dispose();
      if (tele) tele.dispose();
    },
  };
}
