// ─────────────────────────────────────────────────────────────────────────────
//  Worlds — js/worlds/worlds.js (v9: one artistic world with discoverable spaces)
//
//  A section may show its own WORLD instead of, or over, the cove. The cove stays the home world;
//  a world is entered and left only through this file, which owns the one transition primitive
//  and tells main whether the cove renders. No camera ever moves: a world has its own fixed framing.
//
//  Two kinds (def.kind):
//    'full'     its own scene (Three.js on the SHARED renderer, or 2D canvas / DOM in its layer).
//               The cove render is paused while it is up (def.cove 'paused', the default for 'full'):
//               only one heavy scene renders at a time. Contact ("Contact me through the clouds").
//    'overlay'  composited over the cove. def.cove 'live' (default for 'overlay'): the cove keeps
//               rendering and the world draws after post (ctx.renderToScreen(scene, cam, {clear:
//               false}) only when ctx.canDraw) and / or in its DOM layer; def.cove 'paused': the cove
//               is frozen and the world draws everything, using ctx.coveTexture() (the cove's last
//               frame) as its backdrop, darkened / cooled in its own shader. Experience (the sky
//               becomes the constellation, the cove's silhouette stays as continuity).
//
//  A world module (js/worlds/<name>.js) default-exports its def; worlds.register(name, def) does the
//  same from code. Section → world: def.section (default: the world's name). LOADERS below lists the
//  modules imported on first use (the phone / page version never imports them).
//
//    def = {
//      section?: 'contact',             the section id that shows this world
//      kind: 'full' | 'overlay',
//      cove?: 'paused' | 'live',        default: full → 'paused', overlay → 'live'
//      duration?: ms,                   the transition (default full 1200, overlay 700; Still /
//                                       reduced motion: 180 ms plain fades whatever this says)
//      veil?: 0..1,                     peak of the soft colour dip mid-transition (default: full 0.16,
//                                       overlay 0); the colour is the hour's own haze, darkened
//      revealAt?: 0..1,                 when the section's DOM may appear (default: full 0.45, overlay 0):
//                                       the router awaits worlds.gate(id) before rendering the section
//      load?(ctx) → Promise,            once, before the first enter, while the cove still runs
//                                       (fetch / decode / build / compile here, not in enter)
//      enter(ctx) → void | Promise,     show yourself (the layer is still at opacity 0; the shared
//                                       transition fades it in; keep this quick)
//      frame(dt, t, ctx),               once per animation frame while up (t = env.time, frozen
//                                       under ?freeze). Draw to the canvas only when ctx.canDraw.
//      resize(ctx),                     window / quality resize (ctx.size is current)
//      leave?(ctx) → Promise,           RETIRED by v11 Part P: no world plays its own way out any more
//                                       (only the NEXT side's way in plays); never called
//      exit(ctx),                       leave: stop timers, release per-visit state. Called the moment
//                                       the visitor leaves (the world's last frame is held by the passage);
//                                       the layer is faded and removed for you; what load() built may stay
//      veil?, veilColor?                RETIRED by v11 Part P (the colour dip is gone); ignored
//      entrance?: 'clouds' | 'leaves' | 'grass'  v11 Part P / T: a shared GL veil is this world's way in
//                                       (transitions.js: clouds; FLYERS leaves (Notes), grass (Contact)); onEntrance?(state, ms) hears 'closed' | 'parting' | null
//      cover?: { cover(T), reveal(T) }  v11: the world's OWN way in (a DOM veil: Notes' leaves). Since Part P
//                                       it is used only on the way IN (cove → world, world → world); the way
//                                       back to the cove is always the cove's own. See passage() for T.
//                                       Skipped under Still. A world with neither stages its own way in from
//                                       the held frame (ctx.fromCove / coveTexture(): Experience).
//      underOverlay?: 'hold' | 'live'   v11: while an overlay section (Art, overlaySections) is up over
//                                       this world: 'live' (default since 2026-11-22, owner: the scene
//                                       behind Art keeps moving with its sound) keeps calling frame();
//                                       'hold' keeps its last frame on the canvas (frame() is not called)
//    }
//  Ways to make your own way in, without editing this file: (a) world-owned staging, as Experience
//  does — enter() starts from ctx.coveTexture() / ctx.fromCove (the held frame, whatever was on screen) and
//  stages the way in inside frame(); (b) def.cover, a DOM veil drawn in its own layer (leaves sweeping
//  across); (c) def.entrance 'clouds', the shared GL cloud veil (transitions.js).
//
//    ctx (one per world, kept across visits) = {
//      name, def, THREE, renderer (the shared WebGLRenderer: never create a second context), env,
//      layout, content, getModule(name) (cove modules: 'audio', 'wind', …), coveCamera,
//      layer        a full-viewport <div class="world-layer"> above the canvas and below the header,
//                   labels and #section-root; pointer-events: none (set auto on your own elements).
//                   Clicks that reach the bare canvas go one level up (router.js dismissal)
//      size         { width, height (CSS px), pixelRatio, bufferWidth, bufferHeight (canvas px) }
//      canDraw      true when drawing to the canvas this frame is safe (paused cove: always; live
//                   cove: only right after the cove rendered)
//      still        true under prefers-reduced-motion / Still motion (env.motion): hold ambient motion
//      phase        env.phase ('dawn' | 'golden' | 'blue');  palette() → the hour's colours, each
//                   { r, g, b (linear, pre-grade), css (approximate sRGB hex) }: zenith, horizon,
//                   fog, haze, key (+ keyIntensity, night, sunset, phase)
//      wind         env.wind (js/world/wind.js: dir, speed, gust, at(x, z, t), gustAt(x, z, t));
//                   env.uniforms.uWind + uTime with WIND from js/lib/glsl.js for shaders
//      audio        hook points: getModule('audio') (cove ambience) and the 'world:changed' event
//                   below (duck the cove's surf / wind while a full world is up; start your own bed)
//      renderToScreen(scene, camera, { clear = true }) the canvas, full window, tone mapping as the
//                   renderer is set (ACES + sRGB: set material.toneMapped = false to opt out)
//      coveTexture() → THREE.CanvasTexture of the cove's last frame (captured when a paused-cove world
//                   was entered from the cove; null before that)
//      horizonY()   px of the cove's sea horizon (env.view), for continuity
//      fromCove     (set before enter) true when the held frame (coveTexture()) was captured just now:
//                   since v11 Part P, for a world that stages its own way in, whatever was on screen
//                   (the cove or the world being left)
//      instant      (set before enter) true for a deep link at load (no transition at all)
//      overlaid     v11: the overlay section up over this world ('art') or null
//    }
//  v11 overlay sections (export overlaySections, today {'art'}): a 'section:changed' to one of them keeps
//  the current world and its state; router.js keeps the section beneath (hidden, inert) and restores it
//  when the overlay closes, so closing Art returns to exactly the scene and UI state that was there.
//
//  Transition (v11 Part P, owner: "transition from one section to another should only contain the
//  transition of the NEXT section"): a PASSAGE plays only the next side's way in, over the frame that
//  was on screen. That frame is captured (main calls afterFrame() right after a render) into #world-shot
//  and, for a veil, into a GPU texture (transitions.js compositor); the side being left stops at once
//  (exit()) and softens away underneath; only one world ever renders. → Contact: the GL cloud veil gathers
//  and parts; → Notes: its leaves; then (Part T) a gust and a few of the world's own leaves / grass blades
//  blow away INSIDE its scene (scene-blow.js, def.blowTarget()); → Experience: the same GL veil in its moonlit
//  'rise' style (Part V: the cloud rises over the frame, then sinks away as the night opens from the top); → the cove: the cove's own gentle return (the held frame defocuses and dissolves). World
//  → world never passes through the cove. See passage() below. Still / reduced motion and a deep link:
//  the plain held-frame dissolve (180 ms / none).
//
//  API (singleton `worlds`):
//    register(name, def) · attach(host) (main, once the renderer and the loop exist) · gate(sectionId)
//    → Promise (the router: resolves at the transition's reveal point, ≤ 9 s) · active() → {name,
//    kind, cove, state} | null · passState() (dev / tests: the passage being drawn) · covePaused() (main: skip the cove render) · needsFrame() (main: a
//    capture is waiting: render something this animation frame) · frame(dt, t, coveRendered) (main,
//    every animation frame) · afterFrame() (main, right after anything rendered) · enter(name) / exit()
//    (dev / tests: what a section change does)
//  env written: world ({ name, kind, cove, state: 'entering' | 'up' | 'leaving' } | null), held (true
//               while the cove is paused for a world; main owns it otherwise)
//  events emitted: world:changed { name | null, kind, cove, state, from }
//  events handled: section:changed {id} (the section's world, or the cove), resize
//  DOM: .world-layer (z 11, z 14 while leaving), canvas#world-shot (z 12), #world-veil (z 13), all
//       before #ui-root, all pointer-events: none.
// ─────────────────────────────────────────────────────────────────────────────
import { env as sharedEnv } from '../env.js';
import { createCompositor, createFlyers, cloudCover, blurCover, coveReturn, CLOUDS, FLYERS, RETURN_MS } from './transitions.js';
import { createSceneBlow, BLOWS } from './scene-blow.js';

// Section worlds imported on first use. Builders: replace the stubs, keep these entry points.
const LOADERS = {
  contact: () => import('./contact.js'),
  experience: () => import('./experience.js'),
  notes: () => import('./notes.js'),            // v11: the moonlit canopy (owner reference 38)
  music: () => import('./music.js'),            // 2026-12-03: the rooftop balcony and its record player
};
// v11: sections drawn OVER whatever is on screen (the cove or a world) instead of replacing it. Opening one
// keeps the current world (its state, its DOM beneath: router.js keeps the section under it) and closing
// it returns to exactly that. While one is up the world keeps rendering (owner 2026-11-22: the scene behind
// Art stays alive), unless its def says underOverlay: 'hold'. router.js reads this set too.
export const overlaySections = new Set(['art']);
const COVER_MAX_MS = 4000;                      // a world's own cover / reveal never holds a transition longer
const DUR = { full: 1200, overlay: 700, still: 180 };
const VEIL = { full: 0.16, overlay: 0 };
const REVEAL = { full: 0.45, overlay: 0 };
const GATE_TIMEOUT_MS = 9000;             // (v11 Part P: 2.5 → 9 s: a first visit loads under the closed veil; the
                                          //  section's DOM must not appear, with its fallback backdrop, before the world)
const EARLY_GATE_TIMEOUT_MS = 30000;      // v11z: a gate asked for before attach (the whole cove loads first)
const GRAB_TIMEOUT_MS = 600;
const Z = { below: 11, shot: 12, veil: 13, above: 14 };
const EASE = 'cubic-bezier(.45, 0, .25, 1)';

const defs = new Map();               // world name → def (registered or loaded)
const sectionOf = new Map(Object.keys(LOADERS).map((k) => [k, k]));   // section id → world name
/** v11 (ui/world-back.js): does this section show a world? (true even while that world failed and the cove shows) */
export const hasWorld = (sectionId) => sectionOf.has(sectionId);
const loading = new Map();            // world name → Promise<def | null>
const contexts = new Map();           // world name → ctx (kept across visits)
const gates = new Map();              // section id → { promise, resolve }

let host = null;                      // attach({ THREE, renderer, camera, env, layout, content, getModule })
let env = sharedEnv;
let cur = null;                       // { name, def, ctx }
let paused = false;                   // the cove render is paused for the current world
let wanted = null;                    // the section the latest request heads to
let running = false;
let grabbing = null;                  // { resolve } while a capture waits for the next rendered frame
let shot = null, shotG = null, veil = null;
let coveCanvas = null, coveTex = null, coveFresh = false;
let overlaid = null;                  // v11: the overlay section up over the current world / cove (Art), or null
let heldDirty = false;                // v11: a resize while held under an overlay: draw one frame
let comp = null;                      // v11 Part P: the transition compositor (transitions.js), made once
let flyers = null;                    // v11 Part T: the blown-away leaves / grass (transitions.js), made once
let blow = null;                      // v11 Part T: the in-scene blow after a way in (scene-blow.js), made once
let pass = null;                      // v11 Part P: the passage being drawn: { phase 'cover' | 'reveal', gl, t0, ms }
let lastGrab = null;                  // the last capture's outcome ({ glOk })

const warn = (msg, err) => console.error(`[worlds] ${msg}`, err || '');
const isStill = () => !!(env.reducedMotion || env.motion === 'still');
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export function register(name, def) {
  if (!name || !def || typeof def.enter !== 'function') { warn(`register(${name}): a def needs enter()`); return; }
  defs.set(name, normalise(def));
  sectionOf.set(def.section || name, name);
}

function normalise(def) {
  const kind = def.kind === 'full' ? 'full' : 'overlay';
  return {
    ...def, kind,
    cove: def.cove === 'paused' || def.cove === 'live' ? def.cove : kind === 'full' ? 'paused' : 'live',
    duration: Number.isFinite(def.duration) ? def.duration : DUR[kind],
    veil: Number.isFinite(def.veil) ? def.veil : VEIL[kind],
    revealAt: Number.isFinite(def.revealAt) ? def.revealAt : REVEAL[kind],
  };
}

/** v11 Part P: the world's def without loading it (its module imported if need be), or null. Lets a passage
 *  start its veil at once while load() runs beneath it. */
async function importDef(name) {
  if (defs.has(name)) return defs.get(name);
  if (!LOADERS[name]) return null;
  try {
    const m = await LOADERS[name]();
    if (defs.has(name)) return defs.get(name);
    const def = normalise(m.default || m.world || {});
    if (typeof def.enter !== 'function') return null;
    defs.set(name, def);
    sectionOf.set(def.section || name, name);
    return def;
  } catch { return null; }                  // (loadDef() reports it)
}

async function loadDef(name) {
  if (defs.has(name) && defs.get(name).__loaded) return defs.get(name);
  if (!loading.has(name)) {
    loading.set(name, (async () => {
      let def = defs.get(name);
      if (!def && LOADERS[name]) {
        const m = await LOADERS[name]();
        def = normalise(m.default || m.world || {});
        if (typeof def.enter !== 'function') throw new Error(`js/worlds/${name}.js exports no enter()`);
        defs.set(name, def);
        sectionOf.set(def.section || name, name);
      }
      if (!def) return null;
      const ctx = contextFor(name, def);
      if (typeof def.load === 'function') await def.load(ctx);
      def.__loaded = true;
      return def;
    })().catch((err) => { warn(`world "${name}" failed to load — showing the cove instead:`, err); loading.delete(name); return null; }));
  }
  return loading.get(name);
}

// ---------------------------------------------------------------- the per-world context
function sizeNow() {
  const r = host && host.renderer;
  const pr = r ? r.getPixelRatio() : 1;
  const o = env.outputSize;
  return {
    width: innerWidth, height: innerHeight, pixelRatio: pr,
    bufferWidth: o && o.x ? o.x : Math.round(innerWidth * pr), bufferHeight: o && o.y ? o.y : Math.round(innerHeight * pr),
  };
}
const toCss = (c) => '#' + [c.r, c.g, c.b].map((v) => {
  const x = Math.min(1, Math.max(0, v));
  const s = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return Math.round(s * 255).toString(16).padStart(2, '0');
}).join('');
const pick = (c) => (c && Number.isFinite(c.r) ? { r: c.r, g: c.g, b: c.b, css: toCss(c) } : null);
function palette() {
  return {
    phase: env.phase, night: Number(env.night) || 0, sunset: Number(env.sunset) || 0,
    zenith: pick(env.skyZenith), horizon: pick(env.skyHorizon), fog: pick(env.fogColor), haze: pick(env.hazeColor),
    key: pick(env.keyColor), keyIntensity: Number(env.keyIntensity) || 0,
  };
}

function contextFor(name, def) {
  if (contexts.has(name)) return contexts.get(name);
  const h = host || {};
  const ctx = {
    name, def, THREE: h.THREE || env.THREE, renderer: h.renderer || null, env, layout: h.layout, content: h.content,
    getModule: (n) => (h.getModule ? h.getModule(n) : undefined),
    coveCamera: h.camera || env.camera || null,
    layer: null, size: sizeNow(), canDraw: false,
    get still() { return isStill(); },
    get phase() { return env.phase; },
    get wind() { return env.wind || null; },
    get audio() { return h.getModule ? h.getModule('audio') || null : null; },
    get overlaid() { return overlaid; },   // v11: 'art' while an overlay section is up over this world
    palette,
    horizonY: () => (env.view && Number.isFinite(env.view.horizonY) ? env.view.horizonY : 0.575) * innerHeight,
    renderToScreen(scene, camera, { clear = true } = {}) {
      const r = ctx.renderer;
      if (!r) return;
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.setViewport(0, 0, innerWidth, innerHeight);
      const ac = r.autoClear;
      r.autoClear = clear;
      try { r.render(scene, camera); } finally { r.autoClear = ac; }
    },
    coveTexture() {
      if (!coveCanvas || !ctx.THREE) return null;
      if (!coveTex) {
        coveTex = new ctx.THREE.CanvasTexture(coveCanvas);
        coveTex.colorSpace = ctx.THREE.SRGBColorSpace;
        coveFresh = true;
      }
      if (coveFresh) { coveTex.needsUpdate = true; coveFresh = false; }
      return coveTex;
    },
  };
  contexts.set(name, ctx);
  return ctx;
}

// ---------------------------------------------------------------- DOM: layers, the shot, the veil
function el(tag, attrs, z) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  Object.assign(n.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: String(z) });
  const ui = document.getElementById('ui-root');
  document.body.insertBefore(n, ui || null);
  return n;
}
function ensureDom() {
  if (shot) return;
  shot = el('canvas', { id: 'world-shot', 'aria-hidden': 'true' }, Z.shot);
  shot.style.display = 'none';
  shotG = shot.getContext('2d', { alpha: false });
  veil = el('div', { id: 'world-veil', 'aria-hidden': 'true' }, Z.veil);
  veil.style.opacity = '0';
}
function makeLayer(name) {
  const layer = el('div', { class: 'world-layer', 'data-world': name }, Z.below);
  layer.style.opacity = '0';
  layer.style.overflow = 'hidden';
  return layer;
}
function fade(node, from, to, ms, easing = EASE, delay = 0) {
  if (!node) return Promise.resolve();
  node.style.opacity = String(from);
  let a = null;
  try { a = node.animate([{ opacity: from }, { opacity: to }], { duration: Math.max(1, ms), delay, easing, fill: 'forwards' }); } catch { /* no WAAPI */ }
  const done = () => { node.style.opacity = String(to); try { a && a.cancel(); } catch { /* gone */ } };
  if (!a) { done(); return Promise.resolve(); }
  return Promise.race([a.finished.catch(() => null), new Promise((r) => setTimeout(r, ms + delay + 120))]).then(done);
}
/** Capture whatever the next rendered frame shows into #world-shot (and, from the cove or for a world that
 *  stages its own way in, `held`, into the held frame: coveTexture(); with `gl`, into the compositor's held
 *  frame too, a GPU copy). → true, or false when no frame came (hidden tab, no renderer). */
function grab(fromCove, { held = false, gl = false } = {}) {
  if (!host || !host.renderer) return Promise.resolve(false);
  return new Promise((resolve) => {
    const t = setTimeout(() => { if (grabbing && grabbing.resolve === done) grabbing = null; resolve(false); }, GRAB_TIMEOUT_MS);
    function done(ok) { clearTimeout(t); resolve(ok); }
    grabbing = { resolve: done, fromCove: fromCove || held, gl };
  });
}
export function afterFrame() {
  if (!grabbing || !host) return;
  const g = grabbing;
  grabbing = null;
  try {
    const src = host.renderer.domElement;
    ensureDom();
    g.glOk = false;
    if (shot.width !== src.width || shot.height !== src.height) { shot.width = src.width; shot.height = src.height; }
    shotG.drawImage(src, 0, 0);
    if (g.gl) {
      try { const c = compositor(); g.glOk = !!(c && c.snapshot(shot)); } catch (err) { warn('held frame (texture) failed:', err); }
    }
    lastGrab = g;
    if (g.fromCove) {
      if (!coveCanvas) coveCanvas = document.createElement('canvas');
      if (coveCanvas.width !== src.width || coveCanvas.height !== src.height) {
        coveCanvas.width = src.width; coveCanvas.height = src.height;
        if (coveTex) { coveTex.dispose(); coveTex = null; }
      }
      coveCanvas.getContext('2d', { alpha: false }).drawImage(src, 0, 0);
      coveFresh = true;
    }
    g.resolve(true);
  } catch (err) { warn('frame capture failed:', err); g.resolve(false); }
}

// ---------------------------------------------------------------- state
function publish(state, from = null) {
  const a = cur ? { name: cur.name, kind: cur.def.kind, cove: cur.def.cove, state } : null;
  env.world = a;
  if (paused) env.held = true;
  try { env.emit('world:changed', { name: a ? a.name : null, kind: a ? a.kind : null, cove: a ? a.cove : null, state: a ? state : null, from }); } catch { /* env without a bus */ }
}
function releaseGate(id) {
  const g = gates.get(id);
  if (g) { gates.delete(id); g.resolve(); }
}
function releaseAll() { for (const id of [...gates.keys()]) releaseGate(id); }

/** One step: from the current world (or the cove) to `name` (or the cove, null). */
async function transition(name, sectionId, { instant = false } = {}) {
  // v11 Part P: a first visit to a world with a veil: the veil starts at once and the world loads beneath it
  if (name && !instant && !isStill() && (cur ? cur.name : null) !== name) {
    const pre = await importDef(name);
    const k = pre && !pre.__loaded ? entranceOf(pre) : null;
    if (k === 'clouds' || k === 'flyer' || k === 'veil') { await passage(name, pre, cur, sectionId, loadDef(name)); return; }
  }
  const def = name ? await loadDef(name) : null;
  const asked = name;
  if (name && !def) name = null;
  const from = cur;
  if ((from ? from.name : null) === name) {
    if (asked && !def && !from) publish(null, asked);   // v11: a world that failed to LOAD from the cove: say so (ui/world-back.js shows the way home)
    releaseGate(sectionId); return;
  }
  const still = instant || isStill();
  // v11 Part P: every passage plays only the NEXT side's way in (passage() below); Still / reduced motion and
  // a deep link keep the plain held-frame dissolve
  if (!still) { await passage(name, def, from, sectionId); return; }
  const dur = instant ? 0 : DUR.still;
  let useShot = !instant && !!((from && from.def.cove === 'paused') || (def && def.cove === 'paused'));
  ensureDom();
  if (useShot) {
    useShot = await grab(!from);              // the frame on screen now: the cove, or the old world
    if (useShot) { shot.style.display = 'block'; shot.style.opacity = '1'; }
  }

  // the old world leaves (its last frame is in the shot; its DOM fades above it)
  let oldLayer = null;
  if (from) {
    publish('leaving', from.name);
    oldLayer = from.ctx.layer;
    if (oldLayer) oldLayer.style.zIndex = String(Z.above);
    try { if (from.def.exit) from.def.exit(from.ctx); } catch (err) { warn(`${from.name}.exit threw:`, err); }
    from.ctx.layer = null;
  }
  cur = null;
  paused = false;

  // the new world comes in beneath
  const next = await enterNext(name, def, from, { fromCove: !from && useShot, instant, layerOpacity: 0 });

  // the dissolve
  const runs = [];
  if (useShot) runs.push(fade(shot, 1, 0, dur));
  if (oldLayer) runs.push(fade(oldLayer, Number(oldLayer.style.opacity) || 1, 0, useShot ? dur * 0.5 : dur));
  if (next) runs.push(fade(next.ctx.layer, 0, 1, dur));
  const reveal = setTimeout(() => releaseGate(sectionId), dur * (next ? next.def.revealAt : 0.45));
  await Promise.all(runs);
  clearTimeout(reveal);
  releaseGate(sectionId);
  if (shot) { shot.style.display = 'none'; }
  if (oldLayer) oldLayer.remove();
  if (cur === next && next) publish('up');
}

/** The new side comes in (beneath whatever covers the screen): its layer, its enter(). → { name, def, ctx },
 *  or null for the cove or an enter() that threw (the cove shows instead). */
async function enterNext(name, def, from, { fromCove = false, instant = false, layerOpacity = 0 } = {}) {
  if (!def) { publish(null, from ? from.name : null); return null; }
  const ctx = contextFor(name, def);
  ctx.size = sizeNow();
  ctx.layer = makeLayer(name);
  ctx.layer.style.opacity = String(layerOpacity);
  ctx.fromCove = !!fromCove;                // the held frame (ctx.coveTexture()) is what was on screen just now
  ctx.instant = !!instant;
  const next = { name, def, ctx };
  cur = next;
  paused = def.cove === 'paused';
  publish('entering', from ? from.name : null);
  try { await def.enter(ctx); } catch (err) {
    warn(`${name}.enter threw — showing the cove instead:`, err);
    if (ctx.layer) ctx.layer.remove();
    ctx.layer = null; cur = null; paused = false;
    publish(null, name);
    return null;
  }
  return next;
}

// ---------------------------------------------------------------- v11 Part P: passages
/** The compositor (transitions.js) on the shared renderer, made on first use. */
function compositor() {
  if (!comp && host && host.renderer && (host.THREE || env.THREE)) comp = createCompositor(host.THREE || env.THREE, host.renderer);
  return comp;
}
/** v11 Part T: the in-scene blow (scene-blow.js), made on first use. */
// (owner 2026-11-23: "keep our original transitions ... the blowing away is off") -- true brings it back
const SCENE_BLOW = false;
function sceneBlow() {
  if (!SCENE_BLOW) return null;
  if (!blow && host && host.renderer && (host.THREE || env.THREE)) blow = createSceneBlow(host.THREE || env.THREE, host.renderer);
  return blow;
}
/** v11 Part T: the blown-away leaves / grass (transitions.js) on the shared renderer, made on first use. */
function flyersFor() {
  if (!flyers && host && host.renderer && (host.THREE || env.THREE)) flyers = createFlyers(host.THREE || env.THREE, host.renderer);
  return flyers;
}
/** How the side we go to comes in: 'return' (the cove's own way back), 'clouds' (def.entrance 'clouds': the
 *  GL cloud veil, transitions.js), 'veil' (def.cover: the world's own DOM veil, e.g. Notes' leaves) or
 *  'staged' (anything else: the world stages its way in itself from the held frame, e.g. Experience). */
function entranceOf(def) {
  if (!def) return 'return';
  if (def.entrance === 'clouds') return 'clouds';
  if (def.entrance && FLYERS[def.entrance]) return 'flyer';          // v11 Part T: 'leaves' (Notes), 'grass' (Contact)
  if (def.cover && typeof def.cover.cover === 'function' && typeof def.cover.reveal === 'function') return 'veil';
  return 'staged';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** (2026-12-02, owner: "start off every transition with a strong wind blow, only after the transition is done") a
 *  passage has finished: the side now on screen is fully revealed. The world gets its strong gust (def.gust(ctx):
 *  Contact's hill blow, Notes' gust through the grass, the plants and the tree), and 'world:arrived' {name} is said
 *  for the cove's own wind (js/world/wind.js: name null). Never under Still / reduced motion. */
function gustNow(name, next) {
  if (isStill() || !next || cur !== next || typeof next.def.gust !== 'function') return false;
  try { next.def.gust(next.ctx); return true; } catch (err) { warn(`${name}.gust threw:`, err); return false; }
}
function arrived(name, gusted = false) {
  if (isStill()) return;
  if (!gusted && name && cur && cur.name === name && typeof cur.def.gust === 'function') {
    try { cur.def.gust(cur.ctx); } catch (err) { warn(`${name}.gust threw:`, err); }
  }
  try { env.emit('world:arrived', { name: name || null }); } catch { /* env without a bus */ }
}
const COVER_MS_DOM = 1100;      // how long the held frame takes to soften under a DOM veil (Notes' leaves run their own length)
/** The old side stops at once (its last frame is held by the caller): exit(), its DOM layer fades quickly. */
function stopOld(from) {
  if (blow) blow.stop();                      // (v11 Part T: an in-scene blow still going leaves with its world)
  if (!from) return;
  publish('leaving', from.name);
  const layer = from.ctx.layer;
  try { if (from.def.exit) from.def.exit(from.ctx); } catch (err) { warn(`${from.name}.exit threw:`, err); }
  from.ctx.layer = null;
  if (layer) fade(layer, Number(layer.style.opacity) || 1, 0, 220).then(() => layer.remove());
}

/** v11 Part P — a passage plays ONLY the next side's way in, over the frame that was on screen:
 *    'return'  (→ the cove)  the world stops; its held frame (#world-shot, opaque) defocuses and dissolves into
 *              the live cove (transitions.js coveReturn, ~1.15 s). No world plays its own way out any more.
 *    'clouds' / 'veil'  (→ Contact, Notes)  the old side stops; the compositor draws its held frame (a GPU
 *              copy), softening (defocus, a little dimming) while the entrance's veil closes over it: the GL
 *              cloud veil (transitions.js) or the world's own DOM veil (def.cover.cover(T)). Fully covered, the
 *              new world enters beneath (the section's DOM may appear: gate); then the veil parts on it.
 *    'staged'  (→ Experience)  the new world enters at once with the held frame as its backdrop (ctx.fromCove,
 *              ctx.coveTexture(): the cove or the world that was up) and stages its own way in; #world-shot
 *              covers its first frames and dissolves away underneath (≤ 600 ms, the same picture).
 *  Only one side renders at any moment (the held frame is a texture), so a passage costs one world plus one
 *  full-screen pass at most. */
async function passage(name, def, from, sectionId, loading = null) {
  let kind = entranceOf(def);
  ensureDom();
  if (def && BLOWS[name] && !isStill() && sceneBlow()) blow.prepare(name);   // (v11 Part T: its leaf atlas, ahead)
  if (kind === 'flyer') {
    // (the leaves' atlas did not load: the world's own DOM veil if it has one, else a plain dissolve)
    const c = compositor(), f = flyersFor();
    if (!c || !f || !(await f.ready(def.entrance))) {
      if (def.cover && typeof def.cover.cover === 'function') kind = 'veil';
      else { await plainDissolve(name, def, from, sectionId, await grab(!from)); return; }
    }
  }
  if (kind === 'clouds') {
    // (the cloud veil's texture did not load: the world's own DOM veil if it has one, else a plain dissolve)
    const c = compositor();
    if (!c || !(await c.ready())) {
      if (def.cover && typeof def.cover.cover === 'function') kind = 'veil';
      else { await plainDissolve(name, def, from, sectionId, await grab(!from)); return; }
    }
  }
  const gl = kind === 'clouds' || kind === 'flyer' || kind === 'veil';
  const ok = await grab(!from, { held: kind === 'staged', gl });
  if (!ok || (gl && !(lastGrab && lastGrab.glOk))) { await plainDissolve(name, def, from, sectionId, ok); return; }

  if (kind === 'return') {
    shot.style.display = 'block'; shot.style.opacity = '1';
    stopOld(from);
    cur = null; paused = false;
    publish(null, from ? from.name : null);
    releaseGate(sectionId);
    await coveReturn(shot, RETURN_MS);
    shot.style.display = 'none';
    if (!cur) arrived(null);
    return;
  }

  if (kind === 'staged') {
    shot.style.display = 'block'; shot.style.opacity = '1';
    stopOld(from);
    cur = null; paused = false;
    const next = await enterNext(name, def, from, { fromCove: true, layerOpacity: 0 });
    const dur = def.duration > 0 ? Math.min(def.duration, 600) : 300;
    const reveal = setTimeout(() => releaseGate(sectionId), dur * (next ? next.def.revealAt : 0));
    await Promise.all([fade(shot, 1, 0, dur), next ? fade(next.ctx.layer, 0, 1, dur) : null]);
    clearTimeout(reveal);
    releaseGate(sectionId);
    shot.style.display = 'none';
    if (cur === next && next) { publish('up'); arrived(name); }
    return;
  }

  // 'clouds' / 'veil': the compositor holds the old frame; the veil closes over it
  stopOld(from);
  cur = null; paused = true;
  if (!loading) warmUp(name, def);
  const layer = el('div', { class: 'world-cover', 'aria-hidden': 'true' }, Z.veil);
  layer.style.overflow = 'hidden';
  const owner = contextFor(name, def);
  const T = {
    layer, direction: from ? 'switch' : 'in', from: from ? from.name : null, to: name,
    ctx: owner, size: sizeNow(), phase: env.phase, palette, coveTexture: () => owner.coveTexture(),
  };
  const limit = (fn) => Promise.race([Promise.resolve().then(fn), sleep(COVER_MAX_MS)]);
  // a GL veil times itself (clouds, or Part T's blown-away leaves / grass); a DOM veil runs its own cover()
  const style = kind === 'clouds' || kind === 'flyer' ? kind : null;
  const type = kind === 'flyer' ? def.entrance : null;
  const timing = kind === 'flyer' ? FLYERS[type] : CLOUDS;
  const clouds = !!style;
  pass = { phase: 'cover', gl: style, type, look: name, t0: performance.now(), ms: clouds ? timing.coverMs : COVER_MS_DOM };
  if (clouds && def.onEntrance) { try { def.onEntrance('closed', timing.revealMs); } catch { /* the view's own */ } }
  drawPass();                                  // at once: no frame of the bare canvas
  const closing = clouds ? sleep(timing.coverMs) : limit(() => def.cover.cover(T)).catch((err) => warn('cover() threw:', err));
  const [loaded] = await Promise.all([loading || def, closing]);
  if (!loaded) {
    // (the world failed to load beneath the closed veil: the cove comes back, the veil fades)
    pass = null; paused = false; cur = null;
    publish(null, name);
    releaseGate(sectionId);
    await fade(layer, 1, 0, 400);
    layer.remove();
    return;
  }
  if (loading) { warmUp(name, def); drawPass(); }    // (first visit: the world's first frame, under the closed veil)
  // swap beneath the closed veil: the new world draws its first frame; the closed veil goes over it at once
  pass = clouds ? { phase: 'reveal', gl: style, type, look: name, t0: Infinity, ms: timing.revealMs } : null;
  // (v11 Part V: entered beneath a closed veil, a world that stages its own way in starts at rest: instant)
  const next = await enterNext(name, def, from, { fromCove: !from, layerOpacity: 1, instant: kind === 'clouds' });
  // v11 Part T: the in-scene blow goes into the new world's scene now, held (invisible) under the closed veil so the
  // world's first frames compile it; it starts when the veil has opened (below). Never under Still / reduced motion.
  let gusted = false;
  const blowing = !!(next && BLOWS[name] && typeof def.blowTarget === 'function' && !isStill() && sceneBlow());
  if (blowing) { try { await blow.start(name, def.blowTarget(), { hold: true }); } catch (err) { warn('scene blow failed:', err); } }
  if (clouds && next) drawPass();
  if (!next) pass = null;                      // (enter threw: the cove shows; the veil goes)
  await nextFrame(); await nextFrame();
  releaseGate(sectionId);
  if (clouds) {
    if (pass) pass.t0 = performance.now();
    if (def.onEntrance) { try { def.onEntrance('parting', timing.revealMs); } catch { /* the view's own */ } }
    // (2026-12-03) the arrival gust blows WITH the parting (the wind carries the clouds off), not a beat after it
    gusted = gustNow(name, next);
    await sleep(timing.revealMs);
    if (def.onEntrance) { try { def.onEntrance(null, 0); } catch { /* the view's own */ } }
  }
  else {
    try { await limit(() => def.cover.reveal(T)); } catch (err) { warn('reveal() threw:', err); }
  }
  pass = null;
  if (comp) comp.release();
  if (blowing && cur === next) blow.go();      // the overlay has opened: the gust comes through the scene
  layer.remove();
  if (cur === next && next) { publish('up'); arrived(name, gusted); }
}

// ---------------------------------------------------------------- v11 Part V: everything ready before the first click
// Owner: "can everything be loaded when we first load the website, like the transitions can feel fluttered and awkward
// and slow when we do it the first time". Once the visitor is in (app:enter) and the page is idle, each world is
// loaded in the background, one after the other, in idle slices: its module and load() (fetch, decode, build; any
// renderer.compile() it calls is made asynchronous meanwhile), then its first frame is rehearsed without drawing to
// learn every scene / camera / target it renders, those programs are compiled asynchronously against the right
// target (KHR_parallel_shader_compile: off the main thread where the browser can), its textures are uploaded one per
// idle slice, and one real frame is drawn into its own targets, never the screen (the geometry's buffers go up). The transitions'
// own assets (the cloud veil, its shader) come first. A first visit is then like any later one. Never on the phone page
// (worlds.js is not attached there); Still / reduced motion too (the worlds still load, nothing else changes).
const PRELOAD_ORDER = ['contact', 'experience', 'notes'];
const preloadLog = [];                          // dev: [{ world, step, at, ms }] (worlds.preloadLog())
const plog = (world, step, t0) => { const t = performance.now(); preloadLog.push({ world, step, at: Math.round(t0), ms: +(t - t0).toFixed(1) }); };
let preloadStarted = false;
// v11z: the preload's steps (some take 100 ms to 1.5 s of main thread) never start under the visitor's hands: a
// step waits until INPUT_QUIET ms have passed since the last wheel, scroll, touch, key or press, then for idle time
// (a press or a key usually starts something to watch — a passage, Contact's write-on — so it holds the preload
// for PRESS_QUIET instead: 'inputAt' is pushed forward so that the quiet ends then)
const INPUT_QUIET = 900, PRESS_QUIET = 3200;
let inputAt = -1e9;
if (typeof addEventListener === 'function') {
  const mark = () => { inputAt = Math.max(inputAt, performance.now()); };
  const press = () => { inputAt = Math.max(inputAt, performance.now() + PRESS_QUIET - INPUT_QUIET); };
  for (const type of ['wheel', 'scroll', 'touchmove']) addEventListener(type, mark, { capture: true, passive: true });
  for (const type of ['pointerdown', 'touchstart', 'keydown']) addEventListener(type, press, { capture: true, passive: true });
}
const quiet = () => new Promise((r) => {
  const check = () => { const left = INPUT_QUIET - (performance.now() - inputAt); if (left <= 0) r(); else setTimeout(check, left + 20); };
  check();
});
const idleSlice = async (timeout = 1200) => {
  await quiet();
  await new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout }) : setTimeout(r, 50)));
  if (performance.now() - inputAt < INPUT_QUIET) await idleSlice(timeout);   // input arrived while waiting
};
/** run fn with the renderer's synchronous compile() turned into a non-blocking compileAsync(), and its
 *  initTexture() deferred (a world's load() uploading its textures at once was the longest freeze: ~1 s of
 *  texSubImage2D for Notes, decoding the images on the main thread); the deferred ones go up afterwards, each image
 *  decoded off the main thread first (img.decode()), one per idle slice */
const deferredTextures = new Set();
async function uploadOne(r, t, init) {
  const im = t && t.image;
  if (im && typeof im.decode === 'function' && !im.complete) { try { await im.decode(); } catch { /* drawn as it is */ } }
  else if (im && typeof im.decode === 'function') { try { await im.decode(); } catch { /* already decoded */ } }
  await idleSlice();
  try { init.call(r, t); } catch { /* uploaded on first use */ }
}
async function withAsyncCompile(r, fn) {
  if (!r.compileAsync) return fn();
  const orig = r.compile, origInit = r.initTexture;
  r.initTexture = function (t) { if (t) deferredTextures.add(t); };
  let inner = false;
  r.compile = function (...a) {
    if (inner) return orig.apply(this, a);
    inner = true;
    const t0 = performance.now();
    try { const p = r.compileAsync(...a); if (p && p.catch) p.catch(() => {}); } finally { inner = false; plog('-', 'compile in load()', t0); }
    return new Set();
  };
  try { return await fn(); } finally {
    r.compile = orig; r.initTexture = origInit;
    for (const t of [...deferredTextures]) { deferredTextures.delete(t); const t0 = performance.now(); await uploadOne(r, t, origInit); plog('-', 'deferred texture', t0); }
  }
}
/** one world: rehearse its frame, compile what it renders, upload its textures, draw one frame out of sight */
async function preloadWorld(name, def, scratch) {
  const r = host.renderer;
  if ((cur && cur.name === name) || def.__warmed) return;
  const ctx = contextFor(name, def);
  const keep = { layer: ctx.layer, canDraw: ctx.canDraw, fromCove: ctx.fromCove, instant: ctx.instant, size: ctx.size, rts: ctx.renderToScreen };
  const lum = env.worldLum;
  const begin = () => { ctx.size = sizeNow(); ctx.layer = null; ctx.canDraw = true; ctx.fromCove = false; ctx.instant = true; };
  const end = () => { try { if (def.exit) def.exit(ctx); } catch { /* the real visit exits for real */ } Object.assign(ctx, keep); ctx.renderToScreen = keep.rts; env.worldLum = lum; };
  // 1 · rehearse one frame without drawing: every render call it would make (scene, camera, its target)
  const calls = [];
  const render = r.render, prevRT = r.getRenderTarget();
  r.render = function (scene, camera) { if (!calls.some((c) => c.scene === scene && c.camera === camera && c.rt === r.getRenderTarget())) calls.push({ scene, camera, rt: r.getRenderTarget() }); };
  begin();
  let t0 = performance.now();
  try { def.enter(ctx); if (def.frame) def.frame(0, env.time, ctx); } catch (err) { warn(`preload ${name}: rehearsal threw (ignored):`, err); } finally { r.render = render; end(); r.setRenderTarget(prevRT); }
  plog(name, 'rehearse', t0);
  // 2 · its programs, compiled asynchronously for the target each is drawn into
  // (a pass drawn to the screen is compiled for the scratch target too: step 4 draws it there, out of sight)
  for (const c of [...calls]) if (c.rt === null) calls.push({ scene: c.scene, camera: c.camera, rt: scratch, scratchOnly: true });
  for (const c of calls) {
    await idleSlice();
    if (cur && cur.name === name) return;
    const was = r.getRenderTarget();
    t0 = performance.now();
    try { r.setRenderTarget(c.rt); const p = r.compileAsync ? r.compileAsync(c.scene, c.camera) : r.compile(c.scene, c.camera); r.setRenderTarget(was); plog(name, 'compile', t0); if (p && p.then) await p; } catch { r.setRenderTarget(was); }
  }
  // 3 · its textures, a few per idle slice
  const texes = new Set();
  const take = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && !v.isFramebufferTexture) texes.add(v); else if (Array.isArray(v)) v.forEach(take); };
  for (const c of calls) if (!c.scratchOnly) c.scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { if (!m) continue; for (const k of ['map', 'normalMap', 'alphaMap', 'roughnessMap', 'aoMap']) take(m[k]); if (m.uniforms) for (const u of Object.values(m.uniforms)) take(u && u.value); }
  });
  for (const t of texes) {
    const t0 = performance.now();
    await uploadOne(r, t, r.initTexture);
    plog(name, 'texture', t0);
  }
  // 4 · one real frame into the world's own targets (its buffers go up; nothing reaches the screen)
  await idleSlice();
  if (cur && cur.name === name) return;
  begin();
  // (what it draws to the screen goes into the scratch target instead: that variant was compiled in 2)
  ctx.renderToScreen = (scene, camera) => { r.setRenderTarget(scratch); r.render(scene, camera); };
  t0 = performance.now();
  try { def.enter(ctx); if (def.frame) def.frame(0, env.time, ctx); } catch (err) { warn(`preload ${name}: frame threw (ignored):`, err); } finally { end(); r.setRenderTarget(prevRT); }
  plog(name, 'frame', t0);
  def.__warmed = true;
}
async function preloadAll() {
  if (preloadStarted || !host || !host.renderer || !host.THREE) return;
  preloadStarted = true;
  const THREE = host.THREE;
  const scratch = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: true });
  try {
    await idleSlice();
    const c = compositor();
    if (c) await c.ready();                       // the cloud veil's texture and shader
    for (const name of PRELOAD_ORDER) {
      await idleSlice(2000);
      const t0 = performance.now();
      const def = await withAsyncCompile(host.renderer, () => loadDef(name));
      plog(name, 'load (async, wall)', t0);
      if (def) await preloadWorld(name, def, scratch);
    }
  } catch (err) { warn('preload failed (the worlds load on first use):', err); } finally { scratch.dispose(); }
}

/** First visit only: draw the new world once through its real path (enter → one frame → exit) before the veil
 *  starts, in the same task as the compositor's first pass, which paints over it (never seen). A world's
 *  load() compiles its shaders for the screen, but its real frame renders into its own target (another program
 *  variant) and uploads its textures on first use: up to ~2 s the first time (Notes). Paid here, the click
 *  waits that once, and the veil itself and the swap beneath it run without a hitch. */
function warmUp(name, def) {
  if (!def || def.__warmed) return;
  def.__warmed = true;
  const ctx = contextFor(name, def);
  const keep = { layer: ctx.layer, canDraw: ctx.canDraw, fromCove: ctx.fromCove, instant: ctx.instant };
  ctx.size = sizeNow();
  ctx.layer = null; ctx.canDraw = true; ctx.fromCove = false; ctx.instant = true;
  try {
    def.enter(ctx);
    if (def.frame) def.frame(0, env.time, ctx);
  } catch (err) { warn(`${name}: warm-up frame threw (ignored):`, err); }
  try { if (def.exit) def.exit(ctx); } catch { /* exit again below for real */ }
  Object.assign(ctx, keep);
  gpuSync();
}
/** Wait here until the GPU has done everything queued (a 1-pixel read): the warm-up's compiles and uploads run
 *  in the GPU process after the calls return, so without this the veil's clock would run on through the stall. */
function gpuSync() {
  try { const gl = host.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } catch { /* lost context */ }
}

/** One frame of the passage on the shared renderer: the held frame softening under the closing veil (cover:
 *  everything, opaque), or the cloud veil parting over the new world (reveal: after its frame, blended). */
function drawPass() {
  if (!pass || !comp) return;
  const k = clamp01((performance.now() - pass.t0) / pass.ms);
  try {
    if (pass.phase === 'cover') {
      comp.draw(pass.gl === 'clouds' ? cloudCover(k, pass.look) : blurCover(k), true);
      if (pass.gl === 'flyer' && flyers) flyers.draw(pass.type, 'cover', k);
    } else if (pass.phase === 'reveal' && pass.gl === 'clouds') comp.draw({ from: 0, style: pass.look, clouds: { gather: 1, part: k } }, false);
    else if (pass.phase === 'reveal' && pass.gl === 'flyer' && flyers) flyers.draw(pass.type, 'reveal', k);
  } catch (err) { warn('transition pass failed:', err); pass = null; }
}

/** No held frame came (hidden tab) or the GPU copy failed: a plain dissolve, at an easy pace. */
async function plainDissolve(name, def, from, sectionId, haveShot = false) {
  if (haveShot) { shot.style.display = 'block'; shot.style.opacity = '1'; }
  stopOld(from);
  cur = null; paused = false;
  const next = await enterNext(name, def, from, { fromCove: false, layerOpacity: 0 });
  const dur = 700;
  const reveal = setTimeout(() => releaseGate(sectionId), dur * 0.45);
  await Promise.all([haveShot ? fade(shot, 1, 0, dur) : null, next ? fade(next.ctx.layer, 0, 1, dur) : null]);
  clearTimeout(reveal);
  releaseGate(sectionId);
  shot.style.display = 'none';
  if (cur === next && next) { publish('up'); arrived(name); }
  else if (!name && !cur) arrived(null);
}

async function run(opts) {
  if (running) return;
  running = true;
  try {
    for (let guard = 0; guard < 8; guard++) {
      const sectionId = wanted;
      const name = sectionId ? sectionOf.get(sectionId) || null : null;
      if ((cur ? cur.name : null) === name) { releaseGate(sectionId); break; }
      await transition(name, sectionId, opts);
      if (wanted === sectionId) break;
    }
  } catch (err) { warn('transition failed:', err); } finally {
    running = false;
    releaseAll();
  }
}
function request(sectionId, opts) {
  // v11: an overlay section (Art) keeps whatever world is up; closing it brings its section back, which
  // finds the same world here and changes nothing
  if (sectionId && overlaySections.has(sectionId)) { overlaid = sectionId; releaseGate(sectionId); return; }
  overlaid = null;
  wanted = sectionId || null;
  if (!host) return;                        // not attached yet: attach() picks up env.activeSection
  run(opts);
}

// ---------------------------------------------------------------- the API main / router use
export const worlds = {
  register,
  /** main: once the renderer exists and the loop runs. A deep link to a world section enters it. */
  attach(h) {
    if (host) return;
    host = h;
    env = h.env || sharedEnv;
    env.world = null;
    env.on('section:changed', (d) => request(d && d.id ? d.id : null));
    // (2026-12-02, owner: "it should happen when it is loaded from any page as well, like sometimes it might load from
    // /#notes already") the loader's reveal counts as an arrival: the side on screen gets its blow (not mid-passage)
    env.on('app:revealed', () => { if (!running && !pass) arrived(cur ? cur.name : null); });
    env.on('resize', () => {
      if (!cur) return;
      heldDirty = true;
      cur.ctx.size = sizeNow();
      try { if (cur.def.resize) cur.def.resize(cur.ctx); } catch (err) { warn(`${cur.name}.resize threw:`, err); }
    });
    const id = env.activeSection || null;
    if (id && sectionOf.has(id)) request(id, { instant: true });
    else releaseAll();                            // (v11z: gates asked for before attach whose world is no longer wanted)
    // v11 Part P: the transition compositor's shader, compiled once while the page is idle (not at the first click)
    const warm = () => { try { const c = compositor(); if (c && host.renderer.compileAsync) c.warm(); } catch { /* compiled on first use */ } };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 6000 }); else setTimeout(warm, 4000);
    // v11 Part V: the worlds, loaded and rehearsed in the background once the visitor is in and the cove has settled
    let pre = 0;
    const startPreload = () => { if (pre) return; pre = setTimeout(() => preloadAll(), 1800); };
    try { env.on('app:enter', startPreload); } catch { /* env without a bus */ }
    setTimeout(startPreload, 9000);               // (no app:enter heard: a deep link, a test)
  },
  /** router: resolves when the section's DOM may appear (the transition's reveal point). */
  gate(sectionId) {
    if (sectionId && overlaySections.has(sectionId)) return Promise.resolve();
    // v11z: before attach (a reload / deep link: the cove is still loading) a world section's DOM waits for its
    // world too, as on any later visit (attach() enters it and releases the gate); other sections go at once
    if (!host && !(sectionId && sectionOf.has(sectionId))) return Promise.resolve();
    const name = sectionId ? sectionOf.get(sectionId) || null : null;
    if (host && !running && (cur ? cur.name : null) === name) return Promise.resolve();
    let g = gates.get(sectionId);
    if (!g) { let resolve; const promise = new Promise((r) => { resolve = r; }); g = { promise, resolve }; gates.set(sectionId, g); }
    return Promise.race([g.promise, new Promise((r) => setTimeout(r, host ? GATE_TIMEOUT_MS : EARLY_GATE_TIMEOUT_MS))]);
  },
  active: () => (env.world ? { ...env.world } : null),
  /** dev / tests: the passage being drawn ({ phase, gl, k } | null) */
  passState: () => (pass ? { phase: pass.phase, gl: pass.gl, k: Math.max(0, Math.min(1, (performance.now() - pass.t0) / pass.ms)) } : null),
  /** dev / tests: the background preload's steps ({ world, step, at, ms }; main-thread ms of each synchronous step) */
  preloadLog: () => preloadLog.slice(),
  /** dev / tests: the in-scene blow ({ name, k, n } | null) */
  blowState: () => (blow && blow.active ? blow.state() : null),
  covePaused: () => paused,
  needsFrame: () => !!grabbing,
  /** main, every animation frame: the world's own frame. coveRendered: the cove drew this frame. */
  frame(dt, t, coveRendered, hold = false) {
    // v11 Part P: a passage's cover step draws the held frame and the closing veil (no world is up then)
    if (pass && pass.phase === 'cover') { drawPass(); return; }
    if (!cur || !cur.def.frame) return;
    if (blow && blow.active) blow.update(cur.name);   // v11 Part T: before the world renders it
    // v11: under an overlay section (Art) the world keeps drawing; a def with underOverlay 'hold' holds its
    // last frame instead (one more after a resize)
    if (overlaid && !running && cur.def.underOverlay === 'hold') {
      if (!heldDirty) return;
      heldDirty = false;
    }
    const ctx = cur.ctx;
    ctx.canDraw = !hold && (paused || !!coveRendered);   // hold: main's frame-rate cap (the last frame stays)
    try { cur.def.frame(dt, t, ctx); } catch (err) {
      warn(`${cur.name}.frame threw (disabled):`, err);
      cur.def.frame = null;
    }
    // v11 Part P: the cloud veil parting over the world that just came in (drawn over its frame)
    if (pass && pass.phase === 'reveal' && ctx.canDraw) drawPass();
  },
  afterFrame,
  /** dev / tests: what a section change does, without the section. */
  enter(name) { const def = defs.get(name); request(def ? def.section || name : name); return worlds.gate(def ? def.section || name : name); },
  exit() { request(null); return new Promise((r) => { const w = () => (running ? setTimeout(w, 50) : r()); w(); }); },
};

export default worlds;
