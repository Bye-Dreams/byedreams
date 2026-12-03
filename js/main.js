// ─────────────────────────────────────────────────────────────────────────────
//  Boot, module loading, the render loop and whole-scene performance — js/main.js
//  (ARCHITECTURE §3, §10, §11; measurements, budgets and the adaptive policy in docs/PERFORMANCE.md)
//
//  Boot
//    • Mobile (coarse pointer AND max(screen.width, screen.height) < 1100) or no WebGL2 (probed with
//      canvas.getContext('webgl2') before three is asked for a renderer, so the fallback logs nothing):
//      WebGL never starts; only the UI module loads and 'app:fallback' {reason} tells it to
//      show the list view. ?mobile=1 / ?mobile=0 force either path (dev). main.js statically imports only
//      env.js, layout.js and content.js (none imports three): three.js and every 3D module are dynamic
//      imports made after these gates, so the phone list view downloads no 3D code (v6d).
//    • The inline boot chose the list view (html[data-intro="list"]: a window < 760 px wide or
//      ?list=1): the 3D world is not downloaded or built (html[data-world="deferred"]) until the list
//      closes or — without ?list=1 — the window grows to ≥ 760 px; then the normal boot runs.
//    • Otherwise: every module script requested in parallel while the WebGL context and the renderer
//      are created (the context can block the main thread for most of a second) → create() calls scheduled by
//      dependency (MODULES[i].after), so independent work overlaps: while the cave's meshing
//      workers run, the sky and post are created on the main thread. Each world module's
//      programs — scene and shadow-depth variants — start compiling (KHR_parallel_shader_compile, in
//      driver threads) as soon as it exists, against the live scene (its light rig is fixed once the
//      lighting module exists, so this works on a first visit too); its textures upload in 10 ms
//      slices at the same time. The rig never changes after load: the campfire's light is a shader
//      term (js/world/props/firelight.js), patched into the lit materials within its reach as each
//      world module is created — before that module's programs are compiled.
//      Then the remaining pre-compile (exact render-target and shadow-depth variants, post's mask
//      variants) and any texture not yet uploaded; modules that returned `ready` (a Promise: content
//      still arriving, e.g. the land's bake) are waited for (≤ READY_WAIT_MS) and whatever they added is
//      compiled too → three warm-up frames → render loop → 'app:ready' (the loader's poster dissolves
//      into a complete scene, nothing pops in after it).
//      Progress is real: each module's share of the bar is its measured critical-path time, refined
//      by its own ctx.progress(f); the compile step advances with the programs the driver reports
//      ready. __app.loadMs records every step.
//    • A module marked optional in MODULES whose script is missing (404) is skipped with an info line
//      instead of counting as failed (a sibling's module that has not landed yet).
//    • v11 cove variant (env.cove, js/env.js: site.cove / ?cove=): 'classic' loads MODULES exactly as
//      before; 'painted' loads PAINTED_MODULES — one 'cove' module (js/world/painted/index.js) instead of
//      the classic world modules. Its static `options` = { post, view } decide whether post is loaded
//      and the fixed camera pose (as ?cam=); a `render(dt)` it returns replaces post / renderer.render.
//    • ctx.yield() (for modules): await it between heavy steps of a create(); it resolves at once
//      unless ~12 ms passed since the page last painted, else on the next frame.
//    • ctx.precompile(standIn) (for modules): hand over a stand-in mesh carrying a material whose real
//      meshes are still being built (e.g. while the cave's workers mesh), so its programs start building
//      in the driver now instead of after the create() — see the contract where it is defined.
//    • export function preload(ctx) (optional, per module): called as soon as the module's script has
//      loaded, before its dependencies have finished — start the downloads / decodes create() will ask
//      the shared loader (js/lib/assets.js, cached by URL) for. No scene work, no env writes.
//  Resolution (the contract with post and every module; PERFORMANCE.md §6)
//    • env.outputSize: the canvas drawing buffer = CSS size × min(devicePixelRatio, tier cap).
//    • env.renderSize: what the scene is rendered at. While post upscales (TAA), the canvas stays
//      at the output size and env.renderSize = output × env.renderScale; TAA reconstructs the
//      output from the jittered frames. Without post the canvas itself is scaled (browser upscale).
//    • renderer.getDrawingBufferSize() returns env.renderSize (every module uses it to size
//      passes and point sprites to the scene's pixel grid); the canvas is renderer.domElement.
//    • env.uniforms.uLodBias = log2(render / output) (≤ 0): optional texture LOD bias for
//      materials that want texture detail back under upscaling.
//    • 'resize' {width, height, renderScale, renderWidth, renderHeight} whenever either changes.
//  Quality (env.quality, 'quality:changed' {tier, quality, reason})
//    • ?q=high|medium|low forces a tier (dev; no adaptation). Otherwise env.settings.quality
//      ('auto' | 'high' | 'medium' | 'low'; UI-owned, 'settings:changed') decides, also live.
//      'auto' = GPU detection + adaptive performance. Geometry is never rebuilt on a change.
//    • Each tier has a default render scale (env.quality.renderScale; medium 0.75: the owner's iGPU
//      budget) and a range the controller may use (minScale..maxScale).
//    • Adaptive (auto only; policy in PERFORMANCE.md §5): one judgement per ~1 s window of
//      full-rate frames, primarily from the GPU timer (EXT_disjoint_timer_query_webgl2, sampled):
//      GPU over budget → render scale down, at the tier's minimum → one tier down; GPU comfortably
//      under budget → never lower quality (slowness that is not our GPU work — compositing, CPU,
//      a refresh cap — is not fixed by fewer pixels); in between, or without a timer, a trial step
//      down that is kept only if it measurably helps. Headroom → probe one step up (doubling
//      cool-down when a probe fails). A regular cadence with light work is a refresh cap: no action.
//    • A tier the controller dropped is probed again after a long quiet spell (≥ 30 s of windows whose
//      GPU time predicts the higher tier within budget); a probe that goes over budget is reverted and
//      the next one waits twice as long. Coming back to the tab or resizing re-arms it.
//    • Static fallback: if low at its minimum scale still runs under ~24 fps for ~6 s, rendering
//      stops on a final still and 'perf:static' {fps, tier, renderScale} is emitted (html.perf-static).
//      It retries live rendering once, ~60 s later (on low); picking a quality in the settings resumes too.
//  Motion (env.motion 'live' | 'still'; lead decision B)
//    • Default 'still' under prefers-reduced-motion, else 'live'; localStorage 'grotto:motion' (written by
//      the settings UI) wins. 'motion:changed' {mode} switches live.
//    • 'still': a converged still is rendered (STILL_FRAMES with time stopped, so TAA settles) and the
//      loop stops rendering; the cycle clock holds. The still is re-rendered on resize, 'view:changed',
//      a quality change and a manual time-of-day change ('settings:changed' time, 'tod:set',
//      'tod:toggle': the lighting ease is run without rendering, then the new still). Sound keeps
//      playing (audio + ui keep updating; env.time runs for them).
//  Render loop
//    • Updates: lighting + wind first, then every other module in creation order, audio + ui
//      last; then post.render() (or renderer.render). A module whose update throws 3 times is
//      disabled; a throwing post falls back to direct rendering.
//    • env.overlay ≥ 0.85 → about 15 rendered fps; ≥ 0.98, or the art wall open ('ui:coverage' surface
//      'wall') → the last frame is held (env.held = true). A reading sheet ('ui:coverage' surface 'sheet':
//      a project case, an open note) → 30 rendered fps, 20 once it covers ≥ 60 % of the window (SHEET); the
//      render scale is left alone (no re-allocation, no TAA restart: nothing pops when the sheet closes).
//      Time keeps running either way: between rendered frames wind, water and audio (and ui while
//      held) update every animation frame, so the soundscape and the water clock it follows never
//      freeze; while held every other module updates at 4 Hz with the time it is owed. Nothing renders.
//    • Section worlds (js/worlds/worlds.js, v9; attached just before the loop starts): while a world pauses
//      the cove (worlds.covePaused()) the cove renders nothing — time runs on as when held — and the world
//      draws (worlds.frame). Every animation frame ends with worlds.frame(dt, env.time, coveRendered) and
//      worlds.afterFrame() (the held-frame capture for the worlds' dissolve); a pending capture
//      (worlds.needsFrame()) renders one cove frame even when held, throttled or still.
//    • document.hidden → paused (nothing updates or renders).
//    • WebGL context lost → paused, the colour poster laid over the canvas (html.gl-lost); restored →
//      the page reloads keeping its URL and hash (module GPU data — noise volumes, caches, PMREM —
//      cannot be rebuilt in place); a second loss within 60 s → the list view instead.
//    • Window aspect > 2.4: camera.js pillarboxes (env.view.frame); main clears the side bars to the
//      page colour after each frame and post renders the scene only inside the frame.
//  Flags (ARCHITECTURE §5 plus): ?debug=1 HUD (fps, CPU / GPU ms, calls, triangles, textures,
//    geometries, programs, render → output size, tier, slowest module updates) · ?poster=1 scene
//    only: no ui / audio / interaction modules, no entry gate, time pinned by ?tod (lighting),
//    html[data-scene-ready] once a finished frame is on screen · ?scale=0.3..1 fixed render scale ·
//    ?adapt=1|0 force the adaptive controller on / off · ?gputimer=0 disables the GPU timer query ·
//    ?earlycompile=0 compiles every program in the final pass only (load A/B).
//  window.__app = { THREE, env, scene, camera, renderer, modules, layout, content, failed, TIERS, perf, loadMs }
//    perf.ready (Promise) · perf.snapshot() · perf.measure(seconds) → averaged live stats ·
//    perf.profile(frames) → GPU ms per renderer.render call (timer-query segments; while a world pauses
//      the cove, the world's frames: result.world names it) ·
//    perf.ablate(frames) → GPU ms of each top-level scene part (hide / profile / show) ·
//    perf.setScale(s) · perf.setTier(t) · perf.adaptLog (the controller's recent decisions) ·
//    perf.adaptState() · perf.dropTier() (a simulated over-budget drop, to watch the tier-up probe).
//    All dev tools; see PERFORMANCE.md.
//  env written: time, dt, frame, uniforms.uTime, uniforms.uLodBias, quality, renderScale, renderSize,
//               outputSize, renderer, scene, camera, entered, introDone (only when no camera module
//               does it), renderPhase, motion (on 'motion:changed'), held,
//               uniforms.uFireLight* (created by firelight.js when the first material is patched)
//  <html> written: data-tier, data-scene-ready, data-world="deferred", class perf-static / motion-still /
//               gl-lost / no-webgl / poster
//  events emitted: app:progress {label, value, phase}, app:ready {failed}, app:fallback {reason},
//                  app:enter {sound:false} (?autostart / ?poster), quality:changed {tier, quality, reason},
//                  resize {width, height, renderScale, renderWidth, renderHeight}, perf:static {fps, tier, renderScale},
//                  app:contextlost {}
//  events handled: app:enter, settings:changed, motion:changed {mode}, view:changed, tod:set, tod:toggle
// ─────────────────────────────────────────────────────────────────────────────
import { env, emit, on, LAYERS, initEnv } from './env.js';
import * as layout from './layout.js';
import content from './content.js';
// three.js and the firelight patch are imported in boot(), after the phone / list-view gates (v6d): the
// list view on a phone downloads none of the 3D code (env.js no longer imports three; see initEnv).
let THREE = null;
let patchFirelight = null, FIRE_RANGE = 0;

// [name, path, weight, after, options]. create() starts once every module in `after` has finished (modules
// that are not loaded count as finished); ready modules start in list order, so the cave's workers are
// running before the sky's synchronous create() takes the main thread. From the terrain on, modules read what
// earlier ones published (rockSDF, heightAt, maps, meshes): terrain → vegetation ∥ water → props.
// weight ≈ the module's share of the critical path in ms (cold cache, Intel Arc iGPU; PERFORMANCE.md §4):
// the sky and post run inside the cave's wait, so their wall-clock share is small. The far land (v6:
// Faroe / Lofoten layers beyond the arch, replacing the cave's stacks / H1 / islet and rocks-distant)
// decodes its heightfields and bakes its per-pixel G-buffer once; nothing waits for it but the
// pre-compile, so it overlaps the cave → props chain. options.optional: a missing script is skipped.
const MODULES = [
  ['ui', './ui/ui.js', 150, []],
  ['camera', './interaction/camera.js', 1, ['ui']],       // the aspect-correct view before the sky lays out its clouds
  ['lighting', './world/lighting.js', 90, ['ui']],
  ['wind', './world/wind.js', 2, ['ui']],
  ['cave', './world/cave.js', 2400, ['lighting', 'wind', 'camera']],
  ['sky', './world/sky.js', 300, ['lighting', 'wind', 'camera']],
  // after the sky: started before it, the land's decode + shader compile held the sky's create (GPU
  // process) for ~3 s (v6b A/B); after it they overlap the cave's meshing workers instead
  ['land', './world/land.js', 700, ['sky'], { optional: true }],
  ['post', './fx/post.js', 60, ['ui', 'camera']],
  ['terrain', './world/terrain.js', 450, ['cave', 'sky']],
  // the water reads the terrain and the cave, never the plants: it is created while the vegetation waits
  // for its models and textures, so its large surface program starts compiling ~0.5 s sooner (v6c)
  ['vegetation', './world/vegetation.js', 250, ['terrain']],
  ['water', './world/water.js', 250, ['terrain']],
  ['props', './world/props.js', 200, ['vegetation', 'water']],
  // (no animals: the owner removed all wildlife — v6e deleted js/fx/life.js, creatures.js, creatures/**)
  ['interaction', './interaction/interaction.js', 1, ['props']],
  ['audio', './audio/audio.js', 5, ['props', 'post']],
];
// v11: the painted cove (env.cove === 'painted': site.cove in content.js, ?cove=). One module, 'cove'
// (js/world/painted/index.js, contract in its header and docs/AUDIT_V11.md), replaces cave, sky, land,
// terrain, vegetation, water and props; post is loaded only when the painted module's `options.post` is
// true. The classic list above is used unchanged for env.cove === 'classic'.
const PAINTED_MODULES = [
  ['ui', './ui/ui.js', 150, []],
  ['camera', './interaction/camera.js', 1, ['ui']],
  ['lighting', './world/lighting.js', 90, ['ui']],
  ['wind', './world/wind.js', 2, ['ui']],
  ['post', './fx/post.js', 60, ['ui', 'camera']],
  // v11b: ?cove=plate = the first pass; 2026-12-03: 'shore' = "This Way Home" (the home: site.cove)
  ['cove', env.coveVariant === 'plate' ? './world/plate/index.js' : env.coveVariant === 'shore' ? './world/shore/index.js' : './world/painted/index.js', 600, ['lighting', 'wind', 'camera']],
  ['interaction', './interaction/interaction.js', 1, ['cove']],
  ['audio', './audio/audio.js', 5, ['cove', 'post']],
];
const COMPILE_WEIGHT = 1200;              // shader pre-compile + texture uploads + warm-up frames
const UPDATE_FIRST = ['lighting', 'wind']; // everyone reads time of day and wind
const UPDATE_LAST = ['audio', 'ui'];       // they react to what the world did this frame
const POSTER_SKIP = new Set(['ui', 'audio', 'interaction']);
const READY_WAIT_MS = 15000;               // the longest the first frame waits for a module's `ready`
const READY_SHARE = 0.4;                   // a module with a pending `ready`: its bar share at create()

// Quality tiers. maxPixelRatio caps devicePixelRatio for the OUTPUT (canvas); renderScale is the default
// fraction of the output the scene is rendered at (TAA reconstructs the rest), minScale..maxScale the range
// the adaptive controller may use. volumetricSteps stays 0: the art bible forbids light shafts. See
// PERFORMANCE.md for the measured cost of each switch.
const TIERS = {
  high: { tier: 'high', maxPixelRatio: 1.5, renderScale: 1, minScale: 0.75, maxScale: 1, shadowMapSize: 2048, reflectionScale: 0.5, volumetricSteps: 0, volumetricScale: 0.5, bloom: true, dof: true, caveVoxel: 0.7, waterSegments: 384, particleScale: 1.0, maxPointLights: 4, msaa: 4 },
  medium: { tier: 'medium', maxPixelRatio: 1.0, renderScale: 0.75, minScale: 0.7, maxScale: 1, shadowMapSize: 1536, reflectionScale: 0.35, volumetricSteps: 0, volumetricScale: 0.5, bloom: true, dof: false, caveVoxel: 0.85, waterSegments: 256, particleScale: 0.7, maxPointLights: 3, msaa: 0 },
  low: { tier: 'low', maxPixelRatio: 1.0, renderScale: 0.7, minScale: 0.5, maxScale: 0.85, shadowMapSize: 1024, reflectionScale: 0, volumetricSteps: 0, volumetricScale: 0.5, bloom: false, dof: false, caveVoxel: 1.1, waterSegments: 160, particleScale: 0.4, maxPointLights: 2, msaa: 0 },
};
// owner 2026-12-03: "default the quality to only high, no medium or low": every visit renders at the high tier; the adaptive
// controller may still lower the render scale within high (TIERS.high minScale), never the tier. ?q= / ?tier= (dev) still force one.
const ONLY_TIER = 'high';
const TIER_ORDER = ONLY_TIER ? [ONLY_TIER] : ['high', 'medium', 'low'];
const CAMERA_NEAR = 0.5, CAMERA_FAR = 6000;   // metres (see the camera set-up in boot)
const SCALE_STEPS = [1, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5];
const THROTTLE = { overlay: 0.85, hold: 0.98, fps: 15 };
// Under a reading sheet (ui:coverage surface 'sheet': a project case, an open note — opaque paper over part of
// the view) the scene beside the paper runs at a lower frame rate: `fps`, or `denseFps` once the paper covers
// `dense` of the window or more. Frame rate, not render scale: a scale change re-allocates every target and
// restarts TAA's history (a visible soften / sharpen on close), a frame-rate cap has nothing to restore —
// the next frame after close is a full-rate frame of the converged image. The art wall (surface 'wall')
// holds the last frame (0 fps) whatever its coverage says.
const SHEET = { fps: 30, dense: 0.6, denseFps: 20 };
// v11z (owner: "make the scrolling of everything smoother ... directly affected as soon as I start the scroll"):
// section worlds obey the same caps as the cove (they used to render at the display's full rate even under the
// Notes reader). While the visitor scrolls a reading sheet (a wheel, a touch drag or any element's 'scroll' within
// the last `ms`) the scene behind holds its frame altogether and resumes when the scroll settles: the scroll's
// frames never share the GPU with it. (A first try capped the scene at 30 fps while scrolling; the owner found the
// scroll rough — a scene whose frame rate changes mid-scroll judders — so beside a sheet it now holds, elsewhere it
// keeps its rate.)
const SCROLL_YIELD = { ms: 260 };
const STILL_FRAMES = 24;                      // a still: 1.5 TAA jitter cycles with time stopped (history ≥ 92 % converged)
// Frames that do not render still keep time running for these modules (the audio follows the water clock
// and the wind field); while the frame is HELD every other module updates at HELD_RATE with the time it is
// owed. In a motion / performance still only the sound (and the UI) keep going: the scene's clock holds.
const KEEP_ALIVE = {
  held: new Set(['wind', 'water', 'audio', 'ui']),
  throttled: new Set(['wind', 'water', 'audio']),
  still: new Set(['audio', 'ui']),
};
const HELD_RATE = 0.25;                       // s between updates of the other modules while held
const KEEP_ALIVE_MS = 15;                     // at most ~66 such updates a second (rAF is uncapped on 144+ Hz screens)
const MAX_DT_OWED = 0.5;                      // s: the most time a skipped module is handed at once
const SETTLE = { dt: 0.05, perFrame: 20, maxTicks: 240 };   // a time-of-day ease run without rendering (still)
const LOST_KEY = 'grotto:gl-reload';          // sessionStorage: when the page last reloaded after a context loss
const BAR_COLOR = '#11161a';                  // pillarbox bars (> 2.4 : 1) = the page background (styles.css)
const ADAPT = {
  windowMs: 1000, minFrames: 12,  // one judgement per window of consecutive full-rate frames
  startDelayMs: 2500,             // after entering: texture uploads and caches settle first
  settleMs: 1500,                 // after any change (targets are re-allocated)
  slowFps: 52,                    // a window slower than this misses 60 Hz frames ("slow")
  fastFps: 57,                    // this fast for upWindows windows → probe one step up
  upWindows: 3,
  gpuBudgetMs: 12.5,              // our GPU work above this per frame cannot hold 60 fps (CPU + compositing need the rest)
  gpuComfortMs: 9,                // below this our GPU work is not what makes a slow window slow: quality stays
  gpuUpMs: 10.5,                  // a step up is probed only if the predicted GPU time stays under this
  capRegularity: 0.12,            // a window this regular (interval CV) with GPU / CPU work under half the
                                  // interval is a refresh / power-saver cap, not a slow frame (no action)
  trialGain: 0.08,                // a step down taken without GPU evidence must speed frames up this much
  tierDropFps: 40,                // without a GPU timer: at the tier's minimum scale, below this → one tier down
  staticFps: 24, staticMs: 6000,  // the static-still fallback
  staticRetryMs: 60000,           // the static still tries live rendering once more after this long
  cooldownMs: 8000, cooldownMaxMs: 120000,
  // Tier up (only back toward the tier the visit started at): every window for tierUpQuietMs must predict
  // the higher tier at its default scale within gpuUpMs (GPU ms × TIER_UP_COST × scale ratio²; without a
  // timer: full rate). A probe that goes over budget within tierUpProbeMs is reverted; cool-down doubles.
  tierUpQuietMs: 30000, tierUpProbeMs: 10000, tierUpCooldownMs: 45000, tierUpCooldownMaxMs: 600000,
};
// GPU cost of the next tier up relative to this one at the SAME render scale (features only; the scale
// ratio is applied separately). PERFORMANCE.md §3: low @0.7 5.7–6.1 ms → medium @0.75 8.6–8.9 ms is 1.47 ×,
// of which 1.15 × is the scale; medium @1 11.6 → high @1 14.0 ms (1600×900).
const TIER_UP_COST = { low: 1.3, medium: 1.25 };

const modules = {};
const failed = [];
const loadMs = {};
const progress = {};
let weightsTotal = 1;
let loadList = [];

function setProgress(name, f, phase = 'module') {
  progress[name] = Math.max(progress[name] || 0, Math.min(1, f));
  let sum = 0;
  for (const [n, , w] of loadList) sum += w * (progress[n] || 0);
  emit('app:progress', { label: name, value: Math.min(1, sum / weightsTotal), phase });
}

// The next painted frame (a timeout while the tab is hidden: rAF stops there and loading must not).
let lastPaint = performance.now();
const nextFrame = () => new Promise((r) => {
  const done = () => { lastPaint = performance.now(); r(); };
  if (document.hidden) setTimeout(done, 0); else requestAnimationFrame(done);
});
const yieldToPaint = () => (performance.now() - lastPaint > 12 ? nextFrame() : Promise.resolve());
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function wanted(name) {
  if (env.flags.poster && POSTER_SKIP.has(name)) return false;
  if (env.flags.only && !env.flags.only.has(name)) return false;
  if (env.flags.skip && env.flags.skip.has(name)) return false;
  return true;
}

// The conventional portfolio instead of WebGL: phones / small touch tablets (or ?mobile=1).
function isMobile() {
  const f = env.params.get('mobile');
  if (f === '1') return true;
  if (f === '0') return false;
  const coarse = matchMedia('(pointer: coarse)').matches;
  return coarse && Math.max(screen.width || 0, screen.height || 0) < 1100;
}

// The inline boot opened the list view instead of the intro (a narrow window or ?list=1): the 3D world is
// only worth downloading once the visitor can see it — when the list closes, or (without ?list=1) when the
// window grows past the list breakpoint. Resolves at once otherwise.
function worldWanted() {
  const html = document.documentElement;
  if (html.dataset.intro !== 'list') return Promise.resolve();
  const wide = matchMedia('(min-width: 760px)');
  // the inline boot opens the list asynchronously (it imports listview.js): "closed" means opened, then closed
  let seenOpen = false;
  const ready = () => {
    const open = html.classList.contains('list-open');
    if (open) seenOpen = true;
    return (seenOpen && !open) || (!env.flags.list && wide.matches);
  };
  if (ready()) return Promise.resolve();
  html.dataset.world = 'deferred';
  console.info('[main] list view first: the 3D world loads when the list closes or the window widens');
  return new Promise((resolve) => {
    const check = () => {
      if (!ready()) return;
      observer.disconnect();
      wide.removeEventListener('change', check);
      delete html.dataset.world;
      resolve();
    };
    const observer = new MutationObserver(check);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    wide.addEventListener('change', check);
  });
}

// The WebGL2 context, created here with exactly the attributes three would ask for (the renderer adopts it).
// Probing first means a browser without WebGL2 goes to the list view without three logging context errors.
const GL_ATTRIBUTES = { alpha: false, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false };
function createContext(canvas) {
  if (typeof WebGL2RenderingContext === 'undefined') return null;
  try { return canvas.getContext('webgl2', GL_ATTRIBUTES); } catch { return null; }
}

// ---- the pre-baked cove mesh (v6d; tools/cave_bake.py) -------------------------------------------------
// A first visit has no rock mesh in IndexedDB, and meshing it is the longest step of a cold load. The bake is
// cave.js's own cache entry, quantized; seeded into cave.js's IndexedDB store (the same db / store / id as
// CACHE in js/world/cave.js) before its create() starts, it is found there like a returning visitor's entry.
// cave.js still validates it (key = hash of its sources + job configuration): a stale bake is dropped and the
// workers mesh as before. Never written over an existing entry (a returning visitor's own cache rules).
// ?caveseed=0 (or ?rockcache=0) skips it.
// The cave waits for the seed at most waitMs for the bake's response to arrive (a slow network must not cost
// more than the meshing), and once its bytes are in, up to decodeMs more for the decode + IndexedDB write: on a
// busy machine that step alone can pass 4 s, and giving up on it then costs a 3-60 s mesh instead (v6e).
const CAVE_SEED = { db: 'grotto-rock', store: 'mesh', id: 'cove', waitMs: 4000, decodeMs: 15000 };
const caveBakeUrl = (tier) => `assets/cave/cove-${tier}.bin`;

function idbOpen(name, store) {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(name, 1); } catch (err) { reject(err); return; }
    req.onupgradeneeded = () => { try { req.result.createObjectStore(store); } catch { /* exists */ } };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
    req.onblocked = () => reject(new Error('indexedDB blocked'));
  });
}
function idbDo(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error || new Error('indexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexedDB transaction aborted'));
  });
}

// "COVEBAK1" | u32 json length | json | pad to 4 | sections (the format: tools/cave_bake.py) → the cache entry.
function decodeCaveBake(buf) {
  if (String.fromCharCode(...buf.subarray(0, 8)) !== 'COVEBAK1') throw new Error('not a cove bake');
  const n = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + n)));
  if (head.version !== 1) throw new Error(`cove bake version ${head.version}`);
  let off = 12 + n;
  off += (4 - (off % 4)) % 4;
  const TYPES = { Float32Array, Uint8Array, Uint16Array, Int16Array, Uint32Array, Int32Array };
  const arrays = head.sections.map((s) => {
    let bytes = buf.subarray(off, off + s.bytes);
    off += s.bytes;
    if (bytes.length !== s.bytes) throw new Error('cove bake truncated');
    if (s.shuf > 1) {   // byte planes → elements
      const k = s.shuf, m = bytes.length / k, out = new Uint8Array(bytes.length);
      for (let b = 0; b < k; b++) { const p = b * m; for (let i = 0; i < m; i++) out[i * k + b] = bytes[p + i]; }
      bytes = out;
    } else bytes = bytes.slice();
    const Out = TYPES[s.type];
    if (!Out) throw new Error(`cove bake type ${s.type}`);
    if (s.enc === 'raw') return new Out(bytes.buffer, 0, s.len);
    if (s.enc === 'q16d') {
      const q = new Uint16Array(bytes.buffer, 0, s.len), out = new Float32Array(s.len), acc = [0, 0, 0];
      for (let i = 0; i < s.len; i++) { const c = i % 3; acc[c] = (acc[c] + q[i]) & 0xffff; out[i] = s.min[c] + acc[c] * s.scale[c]; }
      return out;
    }
    if (s.enc === 'oct16') {
      const nv = s.len / 3, q = new Int16Array(bytes.buffer, 0, nv * 2), out = new Float32Array(s.len);
      for (let i = 0; i < nv; i++) {
        let x = q[i * 2] / 32767, y = q[i * 2 + 1] / 32767;
        const z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) { const ox = x; x = (1 - Math.abs(y)) * (ox >= 0 ? 1 : -1); y = (1 - Math.abs(ox)) * (y >= 0 ? 1 : -1); }
        const l = Math.hypot(x, y, z) || 1;
        out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
      }
      return out;
    }
    if (s.enc === 'd32') {
      const d = new Int32Array(bytes.buffer, 0, s.len), out = new Out(s.len);
      for (let i = 0, p = 0; i < s.len; i++) { p = (p + d[i]) | 0; out[i] = p; }
      return out;
    }
    if (s.enc === 'd16') {
      const d = new Int16Array(bytes.buffer, 0, s.len), out = new Out(s.len);
      for (let i = 0, p = 0; i < s.len; i++) { p = ((p + d[i]) << 16) >> 16; out[i] = p; }
      return out;
    }
    throw new Error(`cove bake encoding ${s.enc}`);
  });
  const revive = (v) => {
    if (Array.isArray(v)) return v.map(revive);
    if (v && typeof v === 'object') {
      if (typeof v.$s === 'number') return arrays[v.$s];
      const o = {};
      for (const k of Object.keys(v)) o[k] = revive(v[k]);
      return o;
    }
    return v;
  };
  return { ...revive(head.entry), key: head.key };
}

// Resolves (never rejects) with what happened: 'off' | 'cached' (an entry exists) | 'missing' | 'seeded' | 'error'.
// onBytes() is called once the bake's bytes are in hand (the decode + store step follows).
async function seedCaveCache(tier, onBytes = () => {}) {
  if (env.params.get('rockcache') === '0' || env.params.get('caveseed') === '0') return 'off';
  if (typeof indexedDB === 'undefined' || typeof DecompressionStream === 'undefined') return 'off';
  const abort = typeof AbortController === 'function' ? new AbortController() : null;
  const response = fetch(caveBakeUrl(tier), abort ? { signal: abort.signal } : {});
  response.catch(() => {});
  let db = null;
  try {
    db = await idbOpen(CAVE_SEED.db, CAVE_SEED.store);
    if (await idbDo(db, CAVE_SEED.store, 'readonly', (st) => st.count())) { if (abort) abort.abort(); return 'cached'; }
    const r = await response;
    if (!r.ok) return 'missing';
    let buf = new Uint8Array(await r.arrayBuffer());
    onBytes();
    if (buf[0] === 0x1f && buf[1] === 0x8b) {   // gzip (a host that already decoded it hands over the bake itself)
      buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    }
    const entry = decodeCaveBake(buf);
    await idbDo(db, CAVE_SEED.store, 'readwrite', (st) => st.put(entry, CAVE_SEED.id));
    return 'seeded';
  } catch (err) {
    console.info('[main] cove bake not used:', (err && err.message) || err);
    return 'error';
  } finally {
    if (db) try { db.close(); } catch { /* closed */ }
  }
}

function detectTier(renderer) {
  let gpu = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { /* unknown GPU */ }
  let tier = 'medium';
  if (/SwiftShader|llvmpipe|softpipe|Basic Render|Microsoft Basic/i.test(gpu)) tier = 'low';
  else if (env.isTouch) tier = 'low';                        // large touch tablets that still get the 3D view
  else if (/RTX|GTX 1[6-9]|GTX [2-9]\d|Radeon RX|Radeon Pro|Quadro|Arc\(TM\) A\d|Apple M\d (Pro|Max|Ultra)/i.test(gpu)) tier = 'high';
  if (navigator.deviceMemory && navigator.deviceMemory < 4) tier = 'low';
  return { tier: ONLY_TIER || tier, gpu };
}

// import() that is retried once after a network failure (a refused / dropped connection fails the
// whole module otherwise; seen with the dev server under load) unless retry is false. Never rejects:
// errors come back as { __error }. Syntax errors and missing exports are not retried.
function importModule(path, retry = true) {
  return import(path).catch((err) => {
    if (!retry || !/fetch|network|load/i.test(String(err && err.message))) return { __error: err };
    return new Promise((r) => setTimeout(r, 500)).then(() => import(path)).catch((e) => ({ __error: e }));
  });
}

const isMissingScript = (err) => /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(String(err && err.message));

async function loadModule(name, imported, ctx, options = {}) {
  const t0 = performance.now();
  setProgress(name, 0.02);
  try {
    const mod = await imported;
    if (mod && mod.__error) {
      if (options.optional && isMissingScript(mod.__error)) {
        console.info(`[main] optional module "${name}" is not present — skipped`);
        loadMs[name] = 0;
        setProgress(name, 1);
        return;
      }
      throw mod.__error;
    }
    if (typeof mod.create !== 'function') throw new Error(`${name} has no create(ctx) export`);
    const api = (await mod.create({ ...ctx, progress: (f) => setProgress(name, f) })) || {};
    if (api.object && !api.object.parent) ctx.scene.add(api.object);
    modules[name] = api;
    if (api.ready && typeof api.ready.then === 'function') {
      // content still arriving (e.g. the land's decode + bake): the rest of its share fills when it is ready
      setProgress(name, READY_SHARE);
      const tr = performance.now();
      Promise.resolve(api.ready).then(() => { loadMs[`${name}Ready`] = Math.round(performance.now() - tr); }, () => {})
        .finally(() => setProgress(name, 1));
      loadMs[name] = Math.round(performance.now() - t0);
      return;
    }
  } catch (err) {
    failed.push(name);
    console.error(`[main] module "${name}" failed to load:`, err);
  }
  loadMs[name] = Math.round(performance.now() - t0);
  setProgress(name, 1);
}

// Runs every create() as soon as its dependencies have finished (see MODULES). onCreated(name) runs right
// after each one; dependants start after a paint when the page has not painted for a while, so the loader
// keeps moving between heavy steps without costing a frame after every cheap one.
function loadScheduled(list, imports, ctx, onCreated) {
  const names = new Set(list.map(([n]) => n));
  const done = new Set();
  const pending = list.slice();
  return new Promise((resolve) => {
    const ready = (after) => after.every((d) => done.has(d) || !names.has(d));
    function pump() {
      for (let i = 0; i < pending.length;) {
        const [name, , , after, options] = pending[i];
        if (!ready(after || [])) { i++; continue; }
        pending.splice(i, 1);
        loadModule(name, imports.get(name), ctx, options)
          .then(() => { try { onCreated(name); } catch (err) { console.warn(`[main] after ${name}:`, err); } })
          .then(yieldToPaint)
          .then(() => { done.add(name); if (done.size === names.size) resolve(); else pump(); });
      }
    }
    if (!names.size) resolve(); else pump();
  });
}

async function fallbackMode(reason) {
  console.info('[main] no WebGL scene — list view only:', reason);
  document.documentElement.classList.add('no-webgl');
  env.quality = null;
  const ctx = { THREE, renderer: null, scene: null, camera: null, env, layout, quality: null, content, fallback: true, getModule: (n) => modules[n], yield: yieldToPaint };
  loadList = [['ui', './ui/ui.js', 1]];
  weightsTotal = 1;
  if (!modules.ui) await loadModule('ui', importModule('./ui/ui.js'), ctx);
  emit('app:fallback', { reason });
}

// GPU frame time with EXT_disjoint_timer_query_webgl2. Measured, not assumed: a query on EVERY
// frame plus a per-frame GPU_DISJOINT read halved throughput on ANGLE/D3D11 (41.6 → 23 fps,
// PERFORMANCE.md), so a frame is timed only every `intervalMs` (and at most every 3rd frame: ~4
// samples a second, whatever the frame rate, for the adaptive controller), one query is in flight at a
// time, and the disjoint flag is read only when a result has arrived. null when the extension is missing.
function createGpuTimer(gl, intervalMs = 250) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const query = gl.createQuery();
  let state = 'idle', last = 0, skip = 0; // idle → active (this frame) → pending (until the result)
  return {
    ms: NaN,
    samples: 0,          // results received so far (a new result increments it)
    begin() {
      if (state !== 'idle' || --skip > 0) return;
      const now = performance.now();
      if (now - last < intervalMs) return;
      last = now; skip = 3;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      state = 'active';
    },
    end() {
      if (state !== 'active') return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      state = 'pending';
    },
    // Latest GPU frame time in ms (NaN until the first result); never blocks.
    poll() {
      if (state !== 'pending' || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return this.ms;
      const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { this.ms = ns / 1e6; this.samples++; }
      state = 'idle';
      return this.ms;
    },
  };
}

// The light counts three keys programs by (WebGLPrograms: numDirLights … numLightProbes + shadow counts).
function lightRig(root, camera) {
  const r = { dir: 0, dirShadow: 0, point: 0, pointShadow: 0, spot: 0, hemi: 0, rect: 0, probe: 0 };
  root.traverseVisible((o) => {
    if (!o.isLight || !o.layers.test(camera.layers)) return;
    if (o.isDirectionalLight) { r.dir++; if (o.castShadow) r.dirShadow++; }
    else if (o.isPointLight) { r.point++; if (o.castShadow) r.pointShadow++; }
    else if (o.isSpotLight) r.spot++;
    else if (o.isHemisphereLight) r.hemi++;
    else if (o.isRectAreaLight) r.rect++;
    else if (o.isLightProbe) r.probe++;
  });
  return r;
}
const RIG_KEYS = ['dir', 'dirShadow', 'point', 'pointShadow', 'spot', 'hemi', 'rect', 'probe'];
const sameRig = (a, b) => !!a && !!b && RIG_KEYS.every((k) => a[k] === b[k]);

async function boot() {
  loadMs.bootAt = Math.round(performance.now());       // ms since navigation start (main.js evaluated)
  if (isMobile()) return fallbackMode('mobile');
  await worldWanted();
  if (typeof WebGL2RenderingContext === 'undefined') return fallbackMode('no-webgl2');

  // three.js (preloaded by the inline boot on the 3D paths) and the firelight patch; env's vectors and
  // colours become THREE types before any world module — which all read env at evaluation — is imported.
  try {
    const [three, fire] = await Promise.all([import('three'), import('./world/props/firelight.js')]);
    THREE = three; patchFirelight = fire.patchFirelight; FIRE_RANGE = fire.FIRE_RANGE;
    initEnv(THREE);
  } catch (err) {
    console.error('[main] three.js failed to load:', err);
    return fallbackMode(`no-three: ${String((err && err.message) || err)}`);
  }
  loadMs.threeAt = Math.round(performance.now());

  // Every module script (and its static imports) is requested now, in parallel, before the WebGL context:
  // creating it blocks the main thread while the GPU process starts its device (~0.9 s cold in headless
  // Chrome, v6c), and the downloads and parses overlap that. create() order follows the dependencies
  // (loadScheduled). No module script has top-level side effects, so evaluating them on the rare path that
  // then finds no WebGL2 costs only the download. An optional module is not retried: its 404 means "not
  // there", one console line is enough.
  loadList = (env.cove === 'painted' ? PAINTED_MODULES : MODULES).filter(([n]) => wanted(n));
  const imports = new Map(loadList.map(([n, p, , , o]) => [n, importModule(p, !(o && o.optional))]));
  // v11 painted cove: its static `options` decide whether post is used and the fixed camera pose (applied
  // as if ?cam= were given, before the camera exists; an explicit ?cam= wins). See js/world/painted/index.js.
  if (imports.has('cove')) {
    let opts = null;
    try { const m = await imports.get('cove'); opts = (m && !m.__error && m.options) || null; } catch { opts = null; }
    if (!(opts && opts.post)) loadList = loadList.filter(([n]) => n !== 'post');
    const v = opts && opts.view;
    if (v && !env.flags.cam && Array.isArray(v.position) && Array.isArray(v.target)) {
      env.flags.cam = [...v.position, ...v.target, ...(Number.isFinite(v.fov) ? [v.fov] : [])];
    }
  }
  const listed = (n) => loadList.some(([m]) => m === n);   // in this visit's module list (classic: = wanted(n))
  const assets = importModule('./lib/assets.js');   // the GLTF loader stays off the phone / list path
  const canvas = document.getElementById('scene');
  const gl0 = createContext(canvas);
  loadMs.contextAt = Math.round(performance.now());
  if (!gl0) return fallbackMode('no-webgl2');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl0, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch (err) {
    return fallbackMode(`no-webgl: ${String((err && err.message) || err)}`);
  }
  loadMs.rendererAt = Math.round(performance.now());   // ms since navigation start

  if (env.flags.poster) {
    // Scene only: the static loader markup must not cover it (the ui module never loads).
    document.documentElement.classList.add('poster');
    const uiRoot = document.getElementById('ui-root');
    if (uiRoot) uiRoot.style.display = 'none';
    env.flags.autostart = true;
  }

  // ---- quality ----------------------------------------------------------------------------------
  const det = detectTier(renderer);
  const forced = TIERS[env.flags.tier] ? env.flags.tier : null;
  const scaleFlag = Number(env.params.get('scale'));
  const fixedScale = scaleFlag >= 0.3 && scaleFlag <= 1 ? scaleFlag : null;
  const adaptFlag = env.params.get('adapt');
  const qs = { detected: det.tier, mode: forced || 'auto' };
  env.quality = { ...TIERS[forced || det.tier], gpu: det.gpu, forced: !!forced, mode: qs.mode, adaptive: false };

  // The pre-baked cove mesh for the tier the cave will be built at (a saved quality setting wins over the
  // detected tier, as the ui's create() will decide): the cave's create() waits for the seed — at most
  // CAVE_SEED.waitMs, then it meshes as usual (a slow network must not cost more than the meshing).
  const rawCave = imports.get('cave');
  if (rawCave) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('grotto:settings') || '{}').quality; } catch { /* storage blocked */ }
    const seedTier = forced || ONLY_TIER || (TIERS[saved] ? saved : det.tier);
    const t0 = performance.now();
    let bytesIn = false;
    const seeded = seedCaveCache(seedTier, () => { bytesIn = true; })
      .then((r) => { loadMs.caveSeed = r; loadMs.caveSeedMs = Math.round(performance.now() - t0); return r; });
    const gate = Promise.race([seeded, new Promise((r) => setTimeout(() => {
      if (!bytesIn) r('timeout');                                   // the network is slow: mesh instead
      else setTimeout(() => r('timeout'), CAVE_SEED.decodeMs);      // bytes in: let the decode + store finish
    }, CAVE_SEED.waitMs))]).then((r) => { loadMs.caveGate = r; return r; });
    imports.set('cave', Promise.all([rawCave, gate]).then(([mod]) => mod));
  }

  function adaptiveWanted() {
    if (adaptFlag === '1') return true;
    if (adaptFlag === '0' || env.flags.poster || env.flags.freeze != null || fixedScale) return false;
    return qs.mode === 'auto';
  }

  // ---- resolution: output (canvas) and render (scene) sizes — see the header ---------------------
  const outputSize = new THREE.Vector2(1, 1), renderSize = new THREE.Vector2(1, 1);
  const canvasBufferSize = renderer.getDrawingBufferSize.bind(renderer);
  renderer.getDrawingBufferSize = (target) => target.copy(renderSize);
  env.outputSize = outputSize;
  env.renderSize = renderSize;
  if (!env.uniforms.uLodBias) env.uniforms.uLodBias = { value: 0 };
  const postWanted = listed('post');
  // Post upscales with TAA; until it exists assume it will (so modules size for the right grid at load).
  const upscaling = () => (modules.post ? !!(modules.post.render && modules.post.upscales) : postWanted);
  const defaultScale = () => fixedScale || (upscaling() ? env.quality.renderScale : 1);
  env.renderScale = defaultScale();

  function basePixelRatio() { return Math.min(window.devicePixelRatio || 1, env.quality.maxPixelRatio); }
  // Applies DPR × tier cap and the render scale; true when the output or render size changed.
  function applyResolution(force = false) {
    env.quality.pixelRatio = basePixelRatio();
    const up = upscaling();
    const pr = env.quality.pixelRatio * (up ? 1 : env.renderScale);
    const ow = outputSize.x, oh = outputSize.y, rw = renderSize.x, rh = renderSize.y;
    if (force || Math.abs(renderer.getPixelRatio() - pr) > 1e-4) {
      renderer.setPixelRatio(pr);
      renderer.setSize(innerWidth, innerHeight, false);
    }
    canvasBufferSize(outputSize);
    const s = up ? env.renderScale : 1;
    renderSize.set(Math.max(1, Math.round(outputSize.x * s)), Math.max(1, Math.round(outputSize.y * s)));
    env.uniforms.uLodBias.value = Math.min(0, Math.log2(renderSize.x / Math.max(1, outputSize.x)));
    return ow !== outputSize.x || oh !== outputSize.y || rw !== renderSize.x || rh !== renderSize.y;
  }
  const emitResize = () => emit('resize', { width: innerWidth, height: innerHeight, renderScale: env.renderScale, renderWidth: renderSize.x, renderHeight: renderSize.y });
  function syncResolution(force = false) {
    if (applyResolution(force)) { emitResize(); return true; }
    return false;
  }
  function setTier(tier, reason, scale = null) {
    Object.assign(env.quality, TIERS[tier], { mode: qs.mode, adaptive: adaptiveWanted() });
    document.documentElement.dataset.tier = tier;
    env.renderScale = scale != null ? scale : defaultScale();
    syncResolution();
    emit('quality:changed', { tier, quality: env.quality, reason });
  }
  env.quality.adaptive = adaptiveWanted();
  document.documentElement.dataset.tier = env.quality.tier;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // lighting requests updates (needsUpdate = true)
  renderer.info.autoReset = false;       // main resets once per frame so stats include every pass
  renderer.setClearColor(0x000000, 1);
  applyResolution(true);
  const assetsModule = await assets;
  if (assetsModule && typeof assetsModule.setMaxAnisotropy === 'function') assetsModule.setMaxAnisotropy(renderer);

  // The fixed view (the camera module refines the FOV per aspect; this is the no-module fallback).
  // Depth range: nothing is within 1 m of the eye (sand is 1.7 m below it, 4.5 m away at the bottom
  // edge) and the farthest landform (H4) is ~4.7 km out, so near 0.5 / far 6000. A 24-bit depth step
  // at 500 m is ~3 cm (it was ~15 cm with 0.1 / 2500): no shoreline z-fighting under TAA jitter.
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(layout.VIEW.fov, innerWidth / innerHeight, CAMERA_NEAR, CAMERA_FAR);
  camera.layers.enable(LAYERS.NO_REFLECT);
  const c = env.flags.cam;
  camera.position.fromArray(c ? c.slice(0, 3) : layout.VIEW.position);
  if (c && c[6]) camera.fov = c[6];
  camera.updateProjectionMatrix();
  camera.lookAt(...(c ? c.slice(3, 6) : layout.VIEW.target));
  scene.add(camera);

  Object.assign(env, { renderer, scene, camera });
  const ctx = { THREE, renderer, scene, camera, env, layout, quality: env.quality, content, getModule: (n) => modules[n], yield: yieldToPaint };
  // perf exists from the start; its calls wait until the scene is running (perf.ready).
  let markReady = null;
  const perf = { ready: new Promise((r) => { markReady = r; }), adaptLog: [] };
  perf.measure = (seconds) => perf.ready.then(() => perf.measure(seconds));
  perf.profile = (frames) => perf.ready.then(() => perf.profile(frames));
  perf.ablate = (frames) => perf.ready.then(() => perf.ablate(frames));
  window.__app = { THREE, env, scene, camera, renderer, modules, layout, content, failed, TIERS, perf, loadMs };

  // ---- shader compilation helpers ----------------------------------------------------------------
  // Program variants depend on the bound render target: post and the water's reflection / refraction draw
  // the scene into linear targets (no tone mapping, linear output); only the no-post path draws to the
  // canvas. So the target variant is always compiled, the canvas one only without post.
  const compileTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const compileAsync = (root, target = scene) => (renderer.compileAsync ? renderer.compileAsync(root, camera, target) : Promise.resolve(renderer.compile(root, camera, target)));
  const compileJobs = [];
  const shadowTwins = [];             // depth-material twins (compileShadowPrograms), disposed after the warm-up
  const shadowDone = new WeakMap();   // shadow caster → the material its depth program was compiled for
  let earlyUploads = Promise.resolve(0);
  // Pipelined compile: a module's programs (its lit / unlit variants AND the shadow pass's depth programs)
  // start building in the driver's threads the moment it exists, overlapping the next module's create().
  // three keys every program by the scene's light counts, scene.environment and fog. The light rig is fixed
  // once the lighting module exists (v6: the campfire is a shader term, not a light), so the programs are
  // compiled against the live scene itself — on a first visit too (v6b guessed the rig from the previous
  // visit's localStorage, so a first visit compiled everything at the end: ~2.9 s on the critical path).
  // Whatever the final pass below finds already built costs it nothing; anything that changed is rebuilt there.
  let earlyRig = null;          // the rig the early programs were compiled against (checked after the final pass)
  const earlyCompile = env.params.get('earlycompile') !== '0';   // dev A/B: 0 = everything compiles at the end
  function compileEarly(object) {
    if (!object || !postWanted || !earlyCompile) return;   // without post the canvas variant is the one that matters
    if (!modules.lighting) return;                // ?skip=lighting: main's fallback lights arrive after the modules
    if (RIG_KEYS.some((k) => lightRig(object, camera)[k])) return;   // its own lights would be counted twice
    earlyRig = earlyRig || lightRig(scene, camera);
    renderer.setRenderTarget(compileTarget);   // compile() picks the variant synchronously from the bound target
    try {
      compileJobs.push(compileAsync(object).catch(() => null));
      compileJobs.push(...compileShadowPrograms(shadowTwins, object).map((j) => j.catch(() => null)));
    } finally { renderer.setRenderTarget(null); }
  }
  // Lit programs wait for the sky: scene.environment (its PMREM) is part of their key.
  const waitingForSky = [];
  const skyPending = () => !modules.sky && listed('sky') && !failed.includes('sky');
  const compileSoon = (object) => { if (skyPending()) waitingForSky.push(object); else compileEarly(object); };
  const flushSkyWaiters = () => waitingForSky.splice(0).forEach(compileEarly);
  // ctx.precompile(standIn) — for a module whose meshes come long after its material exists (the cave: its
  // rock program is the biggest the driver builds, 2–4 s on ANGLE / D3D11, and it used to start only after
  // ~4 s of meshing — the last program to finish, v6c). The module hands over a stand-in mesh: its final
  // material(s), the real castShadow / receiveShadow, the same geometry attribute names (a few vertices are
  // enough) and a geometry bounding sphere covering what it stands for (the firelight patch is decided by
  // it). It is never added to the scene. Its textures upload and its programs (scene + shadow depth) start
  // building as soon as the lighting rig and the sky's environment exist; the real meshes later find them.
  ctx.precompile = (object) => {
    if (!object || !object.isObject3D) return;
    object.updateMatrixWorld(true);
    patchFire(object);
    uploadEarly(object);
    compileSoon(object);
    loadMs.standIns = (loadMs.standIns || 0) + 1;
  };
  // The cave's stand-in, built here (v6d) so js/world/cave.js needs no hook: its rock program is keyed only by
  // customProgramCacheKey ('cove-limestone-v9-b'), the ROCK_BAKED define, the standard-material parameters and
  // the firelight patch — strata, pools and cobbles are uniforms — so createRockMaterial(env, { baked: true })
  // (re-exported by cave.js) builds exactly the program the real chunks will use. Started when the lighting
  // rig exists (cave's create() starts then too); its programs wait for the sky's environment (compileSoon)
  // and are ready long before the cave's meshes. A three-vertex mesh with the chunks' attribute names, their
  // castShadow / receiveShadow, and a bounding sphere over the cove's query box (QGRID in cave.js), so the
  // firelight patch decides as it does for the real foreground chunk. Disposed after the warm-up. ?standin=0: off.
  const standIns = [];
  function precompileCaveStandIn() {
    if (!wanted('cave') || env.params.get('standin') === '0' || !rawCave) return;
    rawCave.then((mod) => {
      if (!mod || mod.__error || typeof mod.createRockMaterial !== 'function' || modules.cave) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      g.setAttribute('aRock', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
      g.setAttribute('aRockM', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(7, 20.5, -10), 67);   // QGRID box [-44, -3, -46, 58, 44, 26]
      const mesh = new THREE.Mesh(g, mod.createRockMaterial(env, { baked: true }));
      mesh.name = 'cave stand-in';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      standIns.push(mesh);
      ctx.precompile(mesh);
    }).catch((err) => console.warn('[main] cave stand-in failed:', err));
  }

  // ---- modules ----------------------------------------------------------------------------------
  weightsTotal = loadList.reduce((s, [, , w]) => s + w, 0) + COMPILE_WEIGHT;
  loadList.push(['shaders', null, COMPILE_WEIGHT]);
  const tLoad0 = performance.now();
  loadMs.modulesStartAt = Math.round(tLoad0);   // ms since navigation; every `<name>At` is relative to it
  // modules whose objects get the firelight patch, early texture uploads and early program compiles
  const world = new Set(['sky', 'land', 'cave', 'terrain', 'vegetation', 'water', 'props', 'cove']);
  // The campfire's light (js/world/props/firelight.js): the lit materials within its reach get the shader
  // term before their programs are first compiled, so no program is ever built twice. Props re-centres it
  // on the real fire (sand height) and drives its intensity; without props the term stays off.
  const camp = layout.CAMPFIRE;
  const fireCenter = listed('props') && camp && camp.enabled !== false && Array.isArray(camp.at)
    ? new THREE.Vector3(camp.at[0], camp.at[1] + 0.6, camp.at[2]) : null;
  const FIRE_MARGIN = 1.5;   // m: the sand under the fire is not known before the terrain exists
  loadMs.firelitMaterials = 0;
  const patchFire = (root) => {
    if (!fireCenter || !root) return;
    try { loadMs.firelitMaterials += patchFirelight(root, env, { center: fireCenter, radius: FIRE_RANGE + FIRE_MARGIN }); } catch (err) { console.warn('[main] firelight patch failed:', err); }
  };
  // Asset preloads (a module's optional `preload(ctx)` export, see the header): the downloads and decodes of a
  // module late in the chain (vegetation, water, props) run during the cave's meshing instead of in its create().
  loadMs.preloaded = [];
  for (const [name, path] of loadList) {
    if (!path) continue;
    imports.get(name).then((mod) => {
      if (!mod || typeof mod.preload !== 'function') return;
      try { mod.preload(ctx); loadMs.preloaded.push(name); } catch (err) { console.warn(`[main] ${name}.preload failed:`, err); }
    });
  }
  await loadScheduled(loadList.filter(([, p]) => p), imports, ctx, (name) => {
    loadMs[`${name}At`] = Math.round(performance.now() - tLoad0);
    if (name === 'ui' && !forced) {
      // The UI restores the visitor's saved settings in create(): honour a saved tier before the
      // world is built at the detected one.
      const s = env.settings && env.settings.quality;
      qs.mode = TIERS[s] ? s : 'auto';
      if (TIERS[s] && s !== env.quality.tier) setTier(s, 'settings');
      env.quality.mode = qs.mode;
      env.quality.adaptive = adaptiveWanted();
    }
    if (name === 'lighting') precompileCaveStandIn();
    if (name === 'cave') {
      const st = modules.cave && modules.cave.stats;
      if (loadMs.caveGate === 'timeout') console.info(`[main] cove bake not ready in time (${loadMs.caveSeed || 'pending'}): cave.js meshed`);
      else if (loadMs.caveSeed === 'seeded' && st && st.mode !== 'cache') {
        console.info(`[main] assets/cave bake is stale (live key ${st.cache && st.cache.key}; cave.js meshed anyway): re-run tools/cave_bake.py`);
      }
    }
    if (name === 'post') {   // post may have declined to upscale (aa flag): then the canvas runs at full size
      if (!upscaling() && !fixedScale) env.renderScale = 1;
      syncResolution();
    }
    if (!world.has(name)) return;
    const object = modules[name] && modules[name].object;
    patchFire(object);
    uploadEarly(object);
    if (name === 'sky') { compileEarly(object); flushSkyWaiters(); } else compileSoon(object);
  });
  flushSkyWaiters();
  syncResolution();
  loadMs.modules = Math.round(performance.now() - tLoad0);

  // Fallbacks so modules can be developed / viewed in isolation (?only=…).
  if (!modules.lighting) {
    const hemi = new THREE.HemisphereLight(0xbfd6ff, 0x6b5a48, 1.1);
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.0);
    sun.position.set(...layout.LIGHT.sunDay).multiplyScalar(120).add(new THREE.Vector3(5, 0, -10));
    sun.target.position.set(5, 0, -10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(env.quality.shadowMapSize, env.quality.shadowMapSize);
    Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 400 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    scene.add(hemi, sun, sun.target);
    env.keyLight = sun;
    renderer.shadowMap.autoUpdate = true;
  }
  if (!modules.sky && !modules.cove) scene.background = new THREE.Color().setRGB(0.42, 0.58, 0.72);   // (v11: the painted cove draws its own)

  // ---- per-frame state + statistics -------------------------------------------------------------
  const gl = renderer.getContext();
  const gpuTimer = env.params.get('gputimer') === '0' ? null : createGpuTimer(gl);
  const html = document.documentElement;
  const loop = {
    mode: 'live',       // 'live' | 'static' (performance still) | 'still' (env.motion) | 'lost' (context)
    lastTick: 0,        // rAF time of the last clock advance (rendered or not)
    lastRender: 0,      // rAF time of the last rendered frame (the 15 fps throttle, the sheet caps)
    rafAt: 0, rafMs: 16.7,   // the last animation frame's time and the smoothed interval between them
    held: false,        // overlay ≥ THROTTLE.hold: the last frame stays on screen
    fullRate: false,    // the previous rAF callback rendered unthrottled (its interval is a valid sample)
    stillFrames: 0,     // static / still: frames still to render for the still (TAA converges over them)
    settling: 0,        // static / still: update-only ticks left for a time-of-day ease (SETTLE)
    retryAt: 0,         // static: when to try live rendering once more (0 = never)
    enteredAt: 0,
    worldAt: 0,         // rAF time of the last section-world frame (js/worlds/worlds.js)
    worldDrawAt: 0,     // rAF time of the last section-world frame that drew (the caps below)
    scrollUntil: 0,     // the visitor is scrolling until this time (SCROLL_YIELD)
  };
  let worlds = null;    // js/worlds/worlds.js once attached (below, before the loop starts)
  const stopped = () => loop.mode === 'static' || loop.mode === 'still';
  const stats = { cpu: 0, gpu: NaN, cpuEma: 0, gpuEma: NaN, gpuSamples: 0, modules: {}, frames: 0, t0: 0, fps: 0, frameMs: 0, intervals: [] };
  const collectors = new Set();   // perf.measure() hooks
  let profiler = null;            // perf.profile() hook
  const errorCounts = {};
  const owed = {};                // seconds a module skipped while frames were not rendered (held / throttled)

  const ordered = loadList.map(([n]) => n).filter((n) => modules[n]);
  const updateOrder = [
    ...UPDATE_FIRST.filter((n) => modules[n]),
    ...ordered.filter((n) => !UPDATE_FIRST.includes(n) && !UPDATE_LAST.includes(n)),
    ...UPDATE_LAST.filter((n) => modules[n]),
  ];

  function advanceClock(dt) {
    env.time = env.flags.freeze != null ? env.flags.freeze : env.time + dt;
    env.dt = dt;
    env.uniforms.uTime.value = env.time;
  }
  // Module updates. keep = the modules to update now (null = all); a skipped module is owed the time
  // (owe) and, with slowRate, still updated once it is owed that much. Each gets update(dt + owed, time).
  function runUpdates(dt, keep = null, { owe = false, slowRate = 0 } = {}) {
    for (const name of updateOrder) {
      const m = modules[name];
      if (!m || typeof m.update !== 'function') continue;
      const due = Math.min(MAX_DT_OWED, (owed[name] || 0) + dt);
      if (keep && !keep.has(name) && !(slowRate && due >= slowRate)) {
        owed[name] = owe ? due : 0;
        continue;
      }
      owed[name] = 0;
      const tm = performance.now();
      try { m.update(due, env.time); } catch (err) {
        errorCounts[name] = (errorCounts[name] || 0) + 1;
        if (errorCounts[name] <= 3) console.error(`[main] ${name}.update threw:`, err);
        if (errorCounts[name] === 3) { console.error(`[main] disabling ${name}.update after repeated errors`); m.update = null; }
      }
      stats.modules[name] = (stats.modules[name] || 0) + (performance.now() - tm);
    }
  }

  // Pillarbox (window aspect > 2.4, camera.js): the bars beside the frame are cleared to the page colour.
  const barColor = new THREE.Color(BAR_COLOR), savedClear = new THREE.Color();
  function drawBars() {
    const f = env.view && env.view.frame;
    if (!f || (f.x0 <= 0.0005 && f.x1 >= 0.9995)) return;
    const w = innerWidth, h = innerHeight, left = Math.ceil(f.x0 * w), right = Math.floor(f.x1 * w);
    renderer.setRenderTarget(null);
    renderer.getClearColor(savedClear);
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(barColor, 1);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, left, h); renderer.clear(true, false, false);
    renderer.setScissor(right, 0, w - right, h); renderer.clear(true, false, false);
    renderer.setScissorTest(false);
    renderer.setClearColor(savedClear, alpha);
  }

  function tick(now, dtRaw, throttled) {
    const t0 = performance.now();
    const prof = profiler;          // a running perf.profile() owns the timer queries this frame
    const timer = prof ? null : gpuTimer;
    if (prof) prof.frameStart();
    const dt = clamp(dtRaw, 0, throttled ? 0.1 : 0.05);
    loop.lastTick = loop.lastRender = now;
    advanceClock(dt);
    env.frame++;
    renderer.info.reset();
    syncResolution();               // cheap; follows post toggling its upscaling (dev) without a resize
    if (timer) {
      const n = timer.samples;
      stats.gpu = timer.poll();
      if (timer.samples !== n) { stats.gpuSamples++; onGpuSample(stats.gpu); }
      timer.begin();
    }

    runUpdates(dt);
    env.renderPhase = 'main';
    const tr = performance.now();
    if (modules.cove && typeof modules.cove.render === 'function') {
      // v11: the painted cove draws its own frame (js/world/painted/index.js); a throwing render is dropped
      try { modules.cove.render(dt); } catch (err) { console.error('[main] cove.render threw — plain rendering from now on:', err); modules.cove.render = null; }
    } else if (modules.post && modules.post.render) {
      try { modules.post.render(dt); } catch (err) {
        console.error('[main] post.render threw — falling back to direct rendering:', err);
        modules.post.render = null;
        renderer.setRenderTarget(null);
        env.renderScale = fixedScale || 1;
        syncResolution();
      }
    } else {
      renderer.render(scene, camera);
    }
    drawBars();
    stats.modules['(render)'] = (stats.modules['(render)'] || 0) + (performance.now() - tr);
    if (timer) timer.end();
    stats.cpu = performance.now() - t0;
    stats.cpuEma += (stats.cpu - stats.cpuEma) * 0.1;
    if (stats.gpu >= 0) stats.gpuEma = Number.isFinite(stats.gpuEma) ? stats.gpuEma + (stats.gpu - stats.gpuEma) * 0.1 : stats.gpu;
    stats.frames++;
    if (prof) prof.frameEnd();
    for (const fn of collectors) fn(dtRaw * 1000);
  }

  // A frame that renders nothing: time runs on for the modules in `keep` (see KEEP_ALIVE).
  function keepAlive(now, keep, options) {
    if (now - loop.lastTick < KEEP_ALIVE_MS) return;
    const dt = clamp((now - loop.lastTick) / 1000, 0, 0.1);
    loop.lastTick = now;
    loop.fullRate = false;
    advanceClock(dt);
    runUpdates(dt, keep, options);
  }

  // Still modes: a manual time-of-day change runs the lighting's ease without rendering (≤ SETTLE.perFrame
  // update-only ticks per animation frame), then the new still is rendered. The ease is over when the tod
  // has reached its target and the clock stopped moving (with the time setting on 'auto' the clock keeps
  // running by design, so there the tod alone decides).
  function settleStep() {
    for (let i = 0; i < SETTLE.perFrame && loop.settling > 0; i++) {
      const clock0 = env.clock;
      loop.settling--;
      advanceClock(SETTLE.dt);
      runUpdates(SETTLE.dt);
      const atTarget = Math.abs((Number(env.tod) || 0) - (Number(env.todTarget) || 0)) < 1e-4;
      const still = env.clock === clock0 || (env.settings && env.settings.time === 'auto');
      if (atTarget && still && SETTLE.maxTicks - loop.settling >= 2) loop.settling = 0;
    }
    if (!loop.settling) loop.stillFrames = STILL_FRAMES;
  }
  const settleTimeOfDay = () => { if (stopped()) { loop.settling = SETTLE.maxTicks; loop.stillFrames = 0; } };
  const refreshStill = () => { if (stopped() && !loop.settling) loop.stillFrames = STILL_FRAMES; };

  // What the open section lays over the scene (router → 'ui:coverage' {id, coverage, surface}).
  const uiSurface = { kind: 'scene', coverage: 0 };
  on('ui:coverage', (d) => {
    uiSurface.kind = (d && d.id && d.surface) || 'scene';
    uiSurface.coverage = Number(d && d.coverage) || 0;
  });
  const sheetFps = () => (uiSurface.kind !== 'sheet' ? 0 : uiSurface.coverage >= SHEET.dense ? SHEET.denseFps : SHEET.fps);
  // the lowest of the frame-rate caps that apply now (0 = none): an overlay, a reading sheet, a scroll in flight
  const lowCap = (...caps) => caps.reduce((m, c) => (c > 0 && (!m || c < m) ? c : m), 0);
  const frameCap = () => lowCap((Number(env.overlay) || 0) >= THROTTLE.overlay ? THROTTLE.fps : 0, sheetFps());
  const scrollHold = (now) => uiSurface.kind === 'sheet' && now < loop.scrollUntil;
  {
    const markScroll = () => { loop.scrollUntil = performance.now() + SCROLL_YIELD.ms; };
    for (const type of ['wheel', 'scroll', 'touchmove']) addEventListener(type, markScroll, { capture: true, passive: true });
  }

  // ---- the loop -----------------------------------------------------------------------------------
  // Section worlds (js/worlds/worlds.js, v9): while a world pauses the cove nothing of the cove renders
  // (time runs on as when held) and the world draws instead; a capture for the worlds' held-frame
  // dissolve forces one render in an animation frame that would otherwise render nothing.
  const worldFrame = (now, rendered, hold = false) => {
    if (!worlds) return;
    const dt = clamp((now - (loop.worldAt || now)) / 1000, 0, 0.1);
    loop.worldAt = now;
    // perf.profile(): while a world is up and the cove did not render this frame (paused for the world),
    // the world's frame is the frame that gets profiled (its renders are the passes)
    const prof = !rendered && profiler && worlds.covePaused() ? profiler : null;
    if (prof) prof.frameStart();
    try { worlds.frame(dt, env.time, rendered, hold); } finally { if (prof) prof.frameEnd(); }
    worlds.afterFrame();
  };
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || loop.mode === 'lost') { loop.fullRate = false; loop.rafAt = 0; loop.worldAt = 0; return; }
    // the display's frame interval (smoothed): a frame-rate cap renders on the animation frame nearest its
    // period, so a cap close to what the machine manages anyway never halves the rate (v6e)
    if (loop.rafAt) loop.rafMs += (Math.min(100, now - loop.rafAt) - loop.rafMs) * 0.1;
    loop.rafAt = now;
    if (worlds && worlds.covePaused()) {
      keepAlive(now, KEEP_ALIVE.held, { owe: true, slowRate: HELD_RATE });
      loop.fullRate = false;
      env.held = true;
      renderer.info.reset();
      // the world draws at the same caps as the cove (a passage's veil draws every frame)
      const pass = !!worlds.passState();
      const wcap = pass ? 0 : frameCap();
      const hold = (!pass && scrollHold(now)) || (wcap > 0 && now - loop.worldDrawAt < 1000 / wcap - 0.5 * loop.rafMs);
      if (!hold) loop.worldDrawAt = now;
      worldFrame(now, false, hold);
      if (hud) hud.update(now);
      return;
    }
    const capture = !!(worlds && worlds.needsFrame());
    if (stopped()) {
      if (loop.retryAt && now >= loop.retryAt) retryLive();
      else {
        let rendered = false;
        if (loop.settling > 0) settleStep();
        else if (loop.stillFrames > 0 || capture) { if (loop.stillFrames > 0) loop.stillFrames--; loop.fullRate = false; loop.held = env.held = false; tick(now, 0, false); rendered = true; }   // dt 0: time stands still (a frame that renders is never held)
        else keepAlive(now, KEEP_ALIVE.still);
        worldFrame(now, rendered);
        if (hud) hud.update(now);
        return;
      }
    }
    const overlay = Number(env.overlay) || 0;
    if (overlay >= THROTTLE.hold || uiSurface.kind === 'wall') {
      if (loop.held && !capture) {   // hold the frame rendered when the overlay closed in; time runs on
        keepAlive(now, KEEP_ALIVE.held, { owe: true, slowRate: HELD_RATE });
        worldFrame(now, false);
        if (hud) hud.update(now);
        return;
      }
      loop.held = env.held = true;
    } else loop.held = env.held = false;
    const cap = frameCap();
    const throttled = cap > 0;
    if (!capture && scrollHold(now)) { keepAlive(now, KEEP_ALIVE.throttled, { owe: true }); worldFrame(now, false); return; }
    if (!capture && throttled && now - loop.lastRender < 1000 / cap - 0.5 * loop.rafMs) { keepAlive(now, KEEP_ALIVE.throttled, { owe: true }); worldFrame(now, false); return; }
    const interval = now - loop.lastTick;
    const sample = loop.fullRate && !throttled && !capture;
    loop.fullRate = !throttled;
    tick(now, interval / 1000, throttled);
    worldFrame(now, true);
    if (sample) {
      stats.intervals.push(interval);
      if (stats.intervals.length > 240) stats.intervals.splice(0, 120);
      adapt(now, interval);
    }
    if (hud) hud.update(now);
  }

  // ---- adaptive performance (policy: PERFORMANCE.md §5) ----------------------------------------------
  const ad = {
    n: 0, sum: 0, sq: 0, t0: 0, gpu: [], gpuLast: NaN, settleUntil: 0, good: 0, over: 0,
    probe: null, trial: null, trialFailed: false, slowSince: 0,
    upCooldown: ADAPT.cooldownMs, upBlockedUntil: 0, trialCooldown: ADAPT.cooldownMs, trialBlockedUntil: 0,
    startTier: env.quality.tier,   // a dropped tier may be probed again, never above this
    quietSince: 0, tierUp: null, tierUpCooldown: ADAPT.tierUpCooldownMs, tierUpBlockedUntil: 0,
    staticRetried: false,
  };
  function log(entry) {
    perf.adaptLog.push({ t: Math.round(performance.now()), ...entry });
    if (perf.adaptLog.length > 40) perf.adaptLog.shift();
    if (env.flags.debug) console.info('[main] adapt', JSON.stringify(entry));
  }
  function onGpuSample(ms) {
    if (performance.now() < ad.settleUntil || !Number.isFinite(ms)) return;
    ad.gpu.push(ms); ad.gpuLast = ms;
  }
  // The scale steps this tier may use, largest first.
  const tierSteps = () => SCALE_STEPS.filter((s) => s <= env.quality.maxScale + 1e-6 && s >= env.quality.minScale - 1e-6);
  const stepIndex = (steps) => {
    let best = 0;
    steps.forEach((s, i) => { if (Math.abs(s - env.renderScale) < Math.abs(steps[best] - env.renderScale)) best = i; });
    return best;
  };
  function settle(ms = ADAPT.settleMs) {
    ad.settleUntil = performance.now() + ms;
    ad.n = 0; ad.sum = 0; ad.sq = 0; ad.gpu.length = 0; ad.gpuLast = NaN; ad.good = 0; ad.over = 0;
  }
  function setScale(s, reason) {
    env.renderScale = clamp(s, 0.3, 1);
    syncResolution();
    refreshStill();
    settle();
    log({ scale: env.renderScale, tier: env.quality.tier, reason });
  }
  function dropTier(reason) {
    const next = TIER_ORDER[TIER_ORDER.indexOf(env.quality.tier) + 1];
    if (!next) return;
    console.info(`[main] ${reason} — dropping quality to ${next}`);
    setTier(next, 'adaptive');
    ad.trialFailed = false;
    ad.tierUp = null; ad.quietSince = 0;
    ad.tierUpBlockedUntil = Math.max(ad.tierUpBlockedUntil, performance.now() + ad.tierUpCooldown);
    settle(2500);
    log({ scale: env.renderScale, tier: next, reason });
  }
  // A long quiet spell after a drop: try the tier above again (only back toward where the visit started).
  function raiseTier(up, reason) {
    ad.tierUp = { from: env.quality.tier, scale: env.renderScale, at: performance.now() };
    ad.quietSince = 0;
    ad.trialFailed = false; ad.probe = null; ad.trial = null;
    console.info(`[main] ${reason} — trying quality ${up} again`);
    setTier(up, 'adaptive');
    settle(2500);
    log({ scale: env.renderScale, tier: up, reason });
  }
  // Re-arms the tier-up probe (the machine's situation may have changed: a new window size, a return to the tab).
  function rearmTierUp() {
    ad.tierUpCooldown = ADAPT.tierUpCooldownMs;
    ad.tierUpBlockedUntil = 0;
    ad.quietSince = 0;
  }
  // false only when the window looks like a frame-rate CAP (vsync / battery saver): very regular
  // intervals and our CPU + GPU work well under the interval.
  function loadBound(meanMs, cv, gpu) {
    const work = Math.max(stats.cpuEma, Number.isFinite(gpu) ? gpu : Infinity);
    return !(cv < ADAPT.capRegularity && work < 0.5 * meanMs);
  }
  function adapt(now, interval) {
    if (!env.quality.adaptive || !env.introDone || now - loop.enteredAt < ADAPT.startDelayMs) return;
    if (performance.now() < ad.settleUntil) { ad.n = 0; ad.sum = 0; ad.sq = 0; return; }
    if (!ad.n) ad.t0 = now - interval;
    ad.n++; ad.sum += interval; ad.sq += interval * interval;
    if (now - ad.t0 < ADAPT.windowMs || ad.n < ADAPT.minFrames) return;
    const mean = ad.sum / ad.n;
    const cv = Math.sqrt(Math.max(0, ad.sq / ad.n - mean * mean)) / mean;
    // GPU ms in this window: the median of its samples (one hitch — an upload, another tab — must not
    // decide), else the latest sample since the last change
    const g = ad.gpu.sort((a, b) => a - b);
    const gpu = g.length ? (g.length % 2 ? g[g.length >> 1] : (g[g.length / 2 - 1] + g[g.length / 2]) / 2) : ad.gpuLast;
    ad.n = 0; ad.sum = 0; ad.sq = 0; ad.gpu.length = 0;
    judge(now, 1000 / mean, gpu, loadBound(mean, cv, gpu));
  }
  function judge(now, fps, gpu, busy) {
    const steps = tierSteps();
    const i = stepIndex(steps);
    const atMin = i === steps.length - 1, atMax = i === 0;
    const hasGpu = Number.isFinite(gpu);
    const slow = busy && fps < ADAPT.slowFps;
    const fmt = `${fps.toFixed(0)} fps, gpu ${hasGpu ? gpu.toFixed(1) : 'n/a'} ms`;

    // A tier-up probe that goes over budget is reverted at once; the next one waits twice as long.
    if (ad.tierUp) {
      const t = ad.tierUp;
      if (slow && (hasGpu ? gpu > ADAPT.gpuBudgetMs : fps < ADAPT.tierDropFps)) {
        ad.tierUp = null;
        ad.tierUpCooldown = Math.min(ADAPT.tierUpCooldownMaxMs, ad.tierUpCooldown * 2);
        ad.tierUpBlockedUntil = now + ad.tierUpCooldown;
        setTier(t.from, 'adaptive', t.scale);
        settle(2500);
        log({ scale: env.renderScale, tier: t.from, reason: `tier up failed (${fmt})` });
        return;
      }
      if (now - t.at > ADAPT.tierUpProbeMs) { ad.tierUp = null; log({ scale: env.renderScale, tier: env.quality.tier, reason: `tier up kept (${fmt})` }); }
    }
    // Quiet spell below the starting tier → probe the tier above (GPU evidence: the higher tier at its
    // default scale predicted within gpuUpMs; without a timer: full-rate windows).
    const ti = TIER_ORDER.indexOf(env.quality.tier);
    const up = ti > TIER_ORDER.indexOf(ad.startTier) ? TIER_ORDER[ti - 1] : null;
    if (up && !ad.tierUp) {
      const upScale = fixedScale || (upscaling() ? TIERS[up].renderScale : 1);
      const predicted = hasGpu ? gpu * (TIER_UP_COST[env.quality.tier] || 1.3) * (upScale / env.renderScale) ** 2 : NaN;
      const quiet = hasGpu ? predicted <= ADAPT.gpuUpMs : fps >= ADAPT.fastFps;
      if (!quiet) ad.quietSince = 0;
      else if (!ad.quietSince) ad.quietSince = now;
      if (quiet && now - ad.quietSince >= ADAPT.tierUpQuietMs && now >= ad.tierUpBlockedUntil) {
        raiseTier(up, `quiet for ${Math.round((now - ad.quietSince) / 1000)} s (${fmt}${hasGpu ? `, ${up} predicted ${predicted.toFixed(1)} ms` : ''})`);
        return;
      }
    } else ad.quietSince = 0;

    // Static still: even the cheapest configuration cannot keep ~24 fps (resolution is exhausted or made no
    // difference, and it is our GPU or we cannot tell).
    if (env.quality.tier === 'low' && (atMin || ad.trialFailed) && busy && fps < ADAPT.staticFps && !(hasGpu && gpu < ADAPT.gpuComfortMs)) {
      if (!ad.slowSince) ad.slowSince = now;
      if (now - ad.slowSince >= ADAPT.staticMs) { enterStatic(fps); return; }
    } else ad.slowSince = 0;

    // A trial step down (taken without GPU evidence) stays only if it measurably helped (or reached full rate).
    if (ad.trial) {
      const t = ad.trial;
      ad.trial = null;
      if (fps < Math.min(ADAPT.fastFps, t.fps * (1 + ADAPT.trialGain))) {
        ad.trialCooldown = Math.min(ADAPT.cooldownMaxMs, ad.trialCooldown * 2);
        ad.trialBlockedUntil = now + ad.trialCooldown;
        ad.trialFailed = true;
        setScale(t.from, `trial did not help (${t.fps.toFixed(0)} → ${fmt})`);
        return;
      }
    }
    // A probe up that made frames slow goes straight back, and probing waits longer next time.
    if (ad.probe) {
      if (slow) {
        const from = ad.probe.from;
        ad.probe = null;
        ad.upCooldown = Math.min(ADAPT.cooldownMaxMs, ad.upCooldown * 2);
        ad.upBlockedUntil = now + ad.upCooldown;
        setScale(from, `probe failed (${fmt})`);
        return;
      }
      if (now - ad.probe.at > 4000) ad.probe = null;
    }

    if (slow) {
      ad.good = 0;
      ad.upBlockedUntil = Math.max(ad.upBlockedUntil, now + ad.upCooldown);
      if (hasGpu && gpu > ADAPT.gpuBudgetMs) {
        // GPU-bound (confirmed by a second window unless far over): fewer pixels first, the tier only at the
        // bottom of its range and only after two windows there
        ad.over++;
        const far = gpu > 1.5 * ADAPT.gpuBudgetMs;
        if (!atMin && (far || ad.over >= 2)) setScale(steps[Math.min(steps.length - 1, i + (far && ad.over >= 2 ? 2 : 1))], `gpu over budget (${fmt})`);
        else if (atMin && ad.over >= 2 && env.quality.tier !== 'low') dropTier(`gpu over budget at scale ${env.renderScale} (${fmt})`);
        return;
      }
      ad.over = 0;
      if (hasGpu && gpu <= ADAPT.gpuComfortMs) return;   // not our GPU work: fewer pixels would not help
      // Ambiguous (GPU between comfort and budget) or no timer: try one step, keep it only if it helps.
      // Without a timer, once resolution is exhausted or made no difference, a very slow machine drops a tier.
      if (!atMin && now >= ad.trialBlockedUntil) {
        ad.trial = { from: env.renderScale, fps };
        setScale(steps[i + 1], `trial (${fmt})`);
      } else if (!hasGpu && (atMin || ad.trialFailed) && fps < ADAPT.tierDropFps && env.quality.tier !== 'low') {
        dropTier(`${fmt} at scale ${env.renderScale}, no GPU timer`);
      }
      return;
    }
    ad.over = 0;
    if (fps >= ADAPT.fastFps || !busy) {
      ad.good++;
      if (ad.good >= ADAPT.upWindows && !atMax && now >= ad.upBlockedUntil) {
        const next = steps[i - 1];
        const predicted = hasGpu ? gpu * (next / env.renderScale) ** 2 : NaN;
        if (!(predicted > ADAPT.gpuUpMs)) {
          ad.probe = { at: now, from: env.renderScale };
          setScale(next, `headroom (${fmt})`);
        }
      }
    } else ad.good = 0;
  }
  // The still is rendered once more at the visitor's starting tier and full resolution (a full jitter
  // cycle, time frozen, so temporal AA converges) — one slow frame costs nothing now. Live rendering is
  // tried once more after ADAPT.staticRetryMs (a transient load may have caused it).
  function enterStatic(fps) {
    loop.mode = 'static';
    html.classList.add('perf-static');
    console.warn(`[main] ${fps.toFixed(0)} fps at the lowest settings — showing a still frame`);
    emit('perf:static', { fps, tier: env.quality.tier, renderScale: env.renderScale });
    setTier(qs.mode === 'auto' ? qs.detected : qs.mode, 'static', 1);
    loop.stillFrames = STILL_FRAMES;
    loop.retryAt = ad.staticRetried || qs.mode !== 'auto' ? 0 : performance.now() + ADAPT.staticRetryMs;
    log({ scale: 1, tier: env.quality.tier, reason: `static still (${fps.toFixed(0)} fps)` });
  }
  function resumeLive() {
    if (loop.mode !== 'static') return;
    loop.mode = 'live';
    loop.retryAt = 0;
    loop.lastTick = performance.now();
    html.classList.remove('perf-static');
    ad.slowSince = 0;
    settle(2500);
  }
  function retryLive() {
    ad.staticRetried = true;
    resumeLive();
    setTier(ONLY_TIER || 'low', 'adaptive');   // where it gave up; a quiet spell can climb from here (tier up)
    ad.trialFailed = false; ad.quietSince = 0;
    settle(2500);
    log({ scale: env.renderScale, tier: env.quality.tier, reason: 'static still: trying live rendering again' });
  }

  // ---- motion (lead decision B): 'still' renders a converged still and stops; 'live' resumes ------------
  function setMotion(mode) {
    env.motion = mode === 'still' ? 'still' : 'live';
    html.classList.toggle('motion-still', env.motion === 'still');
    if (env.motion === 'still') {
      if (loop.mode === 'lost') return;
      for (const k of Object.keys(owed)) owed[k] = 0;   // the clock holds: nothing is owed time
      if (loop.mode === 'static') html.classList.remove('perf-static');
      loop.mode = 'still';
      loop.retryAt = 0;
      loop.settling = 0;
      loop.stillFrames = STILL_FRAMES;
    } else if (loop.mode === 'still') {
      loop.mode = 'live';
      loop.stillFrames = 0;
      loop.settling = 0;
      loop.lastTick = performance.now();
      settle(2500);
    }
  }
  on('motion:changed', (d) => setMotion((d && d.mode) || env.motion));

  // ---- settings, resize, visibility, context loss ---------------------------------------------------
  on('settings:changed', (d) => {
    const changed = d && Array.isArray(d.changed) ? d.changed : null;
    if (!changed || changed.includes('time')) settleTimeOfDay();   // stills: run the ease, then a new still
    if (forced) return;
    const s = (d && d.settings) || env.settings || {};
    const mode = !ONLY_TIER && TIERS[s.quality] ? s.quality : 'auto';   // (ONLY_TIER: a saved tier is ignored)
    if (mode === qs.mode && loop.mode !== 'static') return;   // re-choosing anything leaves the still
    qs.mode = mode;
    const tier = mode === 'auto' ? qs.detected : mode;
    ad.probe = null; ad.trial = null; ad.trialFailed = false; ad.tierUp = null; ad.staticRetried = false;
    ad.upCooldown = ADAPT.cooldownMs; ad.upBlockedUntil = 0; ad.trialCooldown = ADAPT.cooldownMs; ad.trialBlockedUntil = 0;
    rearmTierUp();
    resumeLive();
    setTier(tier, 'settings');
    ad.startTier = tier;
    refreshStill();
    settle(2500);
  });
  on('tod:set', settleTimeOfDay);
  on('tod:toggle', settleTimeOfDay);
  on('view:changed', refreshStill);

  let resizeQueued = false;
  function onResize() {
    resizeQueued = false;
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    if (modules.camera && typeof modules.camera.apply === 'function') modules.camera.apply();
    else camera.updateProjectionMatrix();
    applyResolution(true);
    emitResize();
    refreshStill();
    loop.held = false;
    rearmTierUp();
    settle();
  }
  addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(onResize);   // one re-allocation per frame however many events arrive
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    loop.lastTick = performance.now();
    loop.held = false;
    rearmTierUp();
    settle();
  });

  // Context loss: module GPU data (the sky's noise volumes and cloud cache, PMREM, the water's maps, render
  // targets' contents) cannot be rebuilt in place, so the poster covers the canvas while it is lost and a
  // restore reloads the page (URL and hash kept). A second loss within a minute of that reload → list view.
  let lostCover = null;
  function showLostPoster() {
    if (lostCover) return;
    // (v8 phases: dawn / golden / blue, each with its own poster)
    const dp = html.dataset.phase;
    const phase = ['dawn', 'golden', 'blue'].includes(dp) ? dp : 'golden';
    const r = env.view && env.view.refRect;   // where the 16:9 poster frame lies on this window
    const box = r ? `left:${(r.x * 100).toFixed(3)}%;top:${(r.y * 100).toFixed(3)}%;width:${(r.w * 100).toFixed(3)}%;height:${(r.h * 100).toFixed(3)}%` : 'inset:0';
    lostCover = document.createElement('div');
    lostCover.setAttribute('aria-hidden', 'true');
    lostCover.style.cssText = `position:fixed;inset:0;background:${BAR_COLOR};pointer-events:none;overflow:hidden`;
    const img = document.createElement('div');
    img.style.cssText = `position:absolute;${box};background:url(${env.posterBase || 'assets/poster/'}${phase}.jpg) center / cover no-repeat`;
    lostCover.append(img);
    canvas.after(lostCover);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    loop.mode = 'lost';
    html.classList.add('gl-lost');
    showLostPoster();
    emit('app:contextlost', {});
    console.warn('[main] WebGL context lost — paused');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    let last = 0;
    try { last = Number(sessionStorage.getItem(LOST_KEY)) || 0; } catch { /* storage blocked */ }
    if (Date.now() - last > 60000) {
      try { sessionStorage.setItem(LOST_KEY, String(Date.now())); } catch { /* storage blocked */ }
      location.reload();
      return;
    }
    console.warn('[main] WebGL context lost twice within a minute — showing the list view');
    fallbackMode('context-lost');
  });

  on('app:enter', () => {
    env.entered = true;
    loop.enteredAt = performance.now();
    // Without a camera module nothing else finishes the (non-existent) intro.
    queueMicrotask(() => {
      if (env.introDone) return;
      env.introDone = true;
      emit('intro:done', {});
    });
  });

  // Mirror of WebGLShadowMap.getDepthMaterial (three r160) for directional / spot shadows: a caster is
  // drawn with its customDepthMaterial or a MeshDepthMaterial(RGBADepthPacking) carrying the caster
  // material's side / alpha / map / displacement / clipping state. Twins with that state compiled on
  // the same objects (same instancing, same lights, a render target bound) produce the same program
  // cache keys, so the shadow pass finds its programs ready. Twins live until the warm-up frames ran.
  // root: the subtree to scan (a module's object right after its create(), the whole scene at the end); a
  // caster already compiled with the same material is skipped (shadowDone).
  function compileShadowPrograms(twins, root = scene) {
    if (!renderer.shadowMap.enabled) return [];
    let shadowLight = false;
    scene.traverseVisible((o) => { if (o.isLight && o.castShadow && !o.isPointLight) shadowLight = true; });
    if (!shadowLight) return [];
    const SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
    const COPY = ['alphaMap', 'alphaTest', 'map', 'clipShadows', 'clippingPlanes', 'clipIntersection', 'displacementMap', 'displacementScale', 'displacementBias', 'wireframe'];
    const casters = [];
    root.traverseVisible((o) => {
      if (o.castShadow && (o.isMesh || o.isLine || o.isPoints) && o.layers.test(camera.layers) && shadowDone.get(o) !== o.material) casters.push(o);
    });
    const jobs = [];
    for (const o of casters) {
      shadowDone.set(o, o.material);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || m.visible === false) continue;
        let d = o.customDepthMaterial;
        if (!d) { d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); twins.push(d); }
        d.side = m.shadowSide != null ? m.shadowSide : SIDE[m.side];
        for (const k of COPY) d[k] = m[k];
        const own = o.material;
        o.material = d;
        try { jobs.push(compileAsync(o)); } finally { o.material = own; }   // compile() reads it synchronously
      }
    }
    return jobs;
  }

  // Every texture a subtree's materials reference (own properties and ShaderMaterial uniforms).
  function texturesOf(root) {
    const textures = new Set();
    const add = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && v.image) textures.add(v); };
    root.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        for (const k in m) add(m[k]);
        if (m.uniforms) for (const k in m.uniforms) { const u = m.uniforms[k] && m.uniforms[k].value; if (Array.isArray(u)) u.forEach(add); else add(u); }
      }
    });
    return textures;
  }
  // Uploads with renderer.initTexture a few at a time, yielding a frame every ~10 ms (an uploaded texture
  // costs nothing the second time).
  async function uploadTextures(textures, onProgress = () => {}) {
    let slice = performance.now(), n = 0;
    for (const t of textures) {
      try { renderer.initTexture(t); n++; } catch { /* not uploadable yet (e.g. still loading) */ }
      if (performance.now() - slice > 10) {
        onProgress(n / textures.size);
        await nextFrame();
        slice = performance.now();
      }
    }
    onProgress(1);
    return n;
  }

  // Each world module's textures (and a stand-in's) upload as soon as it exists (overlapping the next create).
  function uploadEarly(object) {
    if (object) earlyUploads = earlyUploads.then(() => uploadTextures(texturesOf(object))).catch(() => 0);
  }

  // ---- shader pre-compile + warm-up, then the loop ---------------------------------------------------
  // The exact variants (render target bound; canvas too only without post), the shadow map's depth programs
  // (compileShadowPrograms: the first shadow render used to freeze for ~1 s) and post's dynamic-mask
  // variants. Most programs are already building since their module was created (compileEarly). While the
  // driver works, textures upload in slices; the bar follows the programs the driver reports ready.
  const tc = performance.now();
  loadMs.earlyPrograms = renderer.info.programs.length;   // already building when the final pass starts
  loadMs.earlyReady = renderer.info.programs.filter((p) => !p.isReady || p.isReady()).length;   // … and finished
  loadMs.earlyPending = renderer.info.programs.filter((p) => p.isReady && !p.isReady()).map((p) => p.name || '?');
  let compileShare = 0, uploadShare = 0;
  const compileProgress = (phase) => setProgress('shaders', 0.05 + 0.45 * compileShare + 0.2 * uploadShare, phase);
  setProgress('shaders', 0.05, 'compile');
  patchFire(scene);   // anything a module added to the scene outside its object, or after its create()
  try {
    const jobs = [...compileJobs];
    for (const target of modules.post && modules.post.render ? [compileTarget] : [compileTarget, null]) {
      renderer.setRenderTarget(target); // compile() picks the variant synchronously from the bound target
      jobs.push(compileAsync(scene));
    }
    renderer.setRenderTarget(compileTarget);   // the shadow map is a render target too
    jobs.push(...compileShadowPrograms(shadowTwins));
    renderer.setRenderTarget(null);
    if (modules.post && typeof modules.post.precompile === 'function') {
      try { jobs.push(...modules.post.precompile((o) => compileAsync(o, o))); } catch (err) { console.warn('[main] post.precompile failed:', err); }
    }
    let finished = false;
    const all = Promise.all(jobs).then(() => { finished = true; });
    // real progress: the share of programs the driver has finished (KHR_parallel_shader_compile)
    const poll = setInterval(() => {
      const programs = renderer.info.programs || [];
      const ready = programs.filter((p) => !p.isReady || p.isReady()).length;
      compileShare = finished ? 1 : programs.length ? ready / programs.length : 0;
      compileProgress('compile');
    }, 50);
    const tu = performance.now();
    await earlyUploads;
    loadMs.texturesUploaded = await uploadTextures(texturesOf(scene), (f) => { uploadShare = f; compileProgress('upload'); });
    loadMs.textureUploadMs = Math.round(performance.now() - tu);
    await Promise.race([all, new Promise((r) => setTimeout(r, 20000))]);
    // Modules whose content is still arriving (api.ready: a Promise) are waited for, so the first frame —
    // where the loader's poster dissolves into the canvas — is complete; then what they added is compiled.
    const pendingReady = Object.entries(modules).filter(([, m]) => m && m.ready && typeof m.ready.then === 'function');
    if (pendingReady.length) {
      const tr = performance.now();
      const timeout = new Promise((r) => setTimeout(() => r('timeout'), READY_WAIT_MS));
      const results = await Promise.all(pendingReady.map(([n, m]) => Promise.race([Promise.resolve(m.ready).then(() => 'ok', (err) => { console.warn(`[main] ${n}.ready failed:`, err); return 'failed'; }), timeout]).then((r) => [n, r])));
      loadMs.readyWait = Math.round(performance.now() - tr);
      loadMs.ready = Object.fromEntries(results);
      patchFire(scene);
      let job = Promise.resolve();
      renderer.setRenderTarget(modules.post && modules.post.render ? compileTarget : null);   // read synchronously
      try { job = compileAsync(scene); } finally { renderer.setRenderTarget(null); }
      await Promise.race([job, new Promise((r) => setTimeout(r, 10000))]);
      await uploadTextures(texturesOf(scene));
    }
    clearInterval(poll);
    compileShare = 1;
    compileProgress('compile');
  } catch (err) { console.warn('[main] shader pre-compile failed:', err); }
  renderer.setRenderTarget(null);
  compileTarget.dispose();
  loadMs.compile = Math.round(performance.now() - tc);
  loadMs.programsCompiled = renderer.info.programs.length;
  // false: a module added a light after the early compiles (they were wasted; the final pass rebuilt them)
  loadMs.rigStable = earlyRig ? sameRig(earlyRig, lightRig(scene, camera)) : null;
  const compiled = new Set(renderer.info.programs);
  for (let i = 0; i < 3; i++) {
    const tw = performance.now();
    const before = { ...stats.modules };
    tick(performance.now(), 1 / 60, false);
    if (i === 0) {   // where the first frame's CPU time goes (uploads happen inside '(render)')
      loadMs.firstFrame = Object.fromEntries(Object.entries(stats.modules).map(([k, v]) => [k, Math.round(v - (before[k] || 0))]).filter(([, v]) => v >= 5));
    }
    await nextFrame();
    loadMs[`warmup${i + 1}`] = Math.round(performance.now() - tw);
    setProgress('shaders', 0.7 + 0.1 * (i + 1), 'warmup');
  }
  shadowTwins.forEach((m) => m.dispose());
  standIns.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });   // the shadow pass now holds its own references to the programs
  loadMs.programs = renderer.info.programs.length;
  // programs the first frames still had to build synchronously (ideally none; see PERFORMANCE.md)
  loadMs.lateProgramKeys = renderer.info.programs.filter((p) => !compiled.has(p)).map((p) => `${p.name || '?'}:${p.cacheKey.split(',').slice(0, 3).join(',')}`);
  loadMs.shaders = Math.round(performance.now() - tc);
  loadMs.total = Math.round(performance.now() - tLoad0);
  const hud = env.flags.debug ? createHud() : null;
  stats.t0 = performance.now();
  loop.lastTick = performance.now();
  ad.startTier = env.quality.tier;   // after the saved settings were honoured
  if (env.motion === 'still') setMotion('still');
  // Section worlds (v9): attached before the first frame so a deep link (#contact …) opens in its world.
  try {
    const wm = await import('./worlds/worlds.js');
    wm.worlds.attach({ THREE, renderer, camera, env, layout, content, getModule: (n) => modules[n] });
    worlds = wm.worlds;
  } catch (err) { console.error('[main] section worlds unavailable (sections stay on the cove):', err); }
  requestAnimationFrame(frame);
  await nextFrame();
  loadMs.firstLiveFrameAt = Math.round(performance.now());   // ms since navigation start
  document.documentElement.dataset.sceneReady = '1';
  if (failed.length) console.warn('[main] modules that failed:', failed.join(', '));
  if (env.flags.debug) console.info('[main] load ms', JSON.stringify(loadMs), 'programs', renderer.info.programs.length);
  emit('app:ready', { failed: [...failed] });
  if (env.flags.autostart) emit('app:enter', { sound: false }); // audio needs a real user gesture

  // ---- dev: debug HUD and the perf API ---------------------------------------------------------------
  function snapshot() {
    const i = renderer.info;
    const iv = [...stats.intervals].sort((a, b) => a - b);
    const mean = iv.length ? iv.reduce((s, v) => s + v, 0) / iv.length : NaN;
    return {
      fps: +(1000 / mean).toFixed(1), frameMs: +mean.toFixed(2), p95Ms: +(iv[Math.floor(iv.length * 0.95)] || NaN).toFixed(2),
      cpuMs: +stats.cpuEma.toFixed(2), gpuMs: Number.isFinite(stats.gpuEma) ? +stats.gpuEma.toFixed(2) : null,
      calls: i.render.calls, triangles: i.render.triangles, points: i.render.points, lines: i.render.lines,
      geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : null,
      renderScale: env.renderScale, pixelRatio: +renderer.getPixelRatio().toFixed(3), tier: env.quality.tier, mode: qs.mode,
      adaptive: env.quality.adaptive, loop: loop.mode, upscaling: upscaling(),
      renderSize: renderSize.toArray(), outputSize: outputSize.toArray(),
    };
  }

  function createHud() {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;font:11px/1.4 ui-monospace,Consolas,monospace;color:#d6e6e2;background:rgba(6,10,12,.72);padding:6px 9px;border-radius:4px;pointer-events:none;white-space:pre';
    document.body.appendChild(el);
    let t = 0, frames0 = 0, mod0 = {};
    return {
      update(now) {
        if (now - t < 500) return;
        const span = now - t, frames = stats.frames - frames0;
        const s = snapshot();
        const per = Object.entries(stats.modules).map(([k, v]) => [k, (v - (mod0[k] || 0)) / Math.max(1, frames)])
          .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  ');
        t = now; frames0 = stats.frames; mod0 = { ...stats.modules };
        const state = loop.mode !== 'live' ? loop.mode : loop.held ? 'held' : (Number(env.overlay) || 0) >= THROTTLE.overlay ? 'throttled' : sheetFps() ? `sheet ${sheetFps()} fps` : 'live';
        el.textContent =
          `${((frames * 1000) / span).toFixed(0)} fps  ${s.frameMs} ms  p95 ${s.p95Ms}\n` +
          `cpu ${s.cpuMs} ms  gpu ${s.gpuMs ?? 'n/a'} ms\n` +
          `calls ${s.calls}  tris ${(s.triangles / 1000).toFixed(0)}k  pts ${s.points}\n` +
          `geo ${s.geometries}  tex ${s.textures}  prog ${s.programs}\n` +
          `scale ${env.renderScale.toFixed(2)}  ${s.renderSize.join('×')} → ${s.outputSize.join('×')}${s.upscaling ? ' taa' : ''}  ${s.tier} (${qs.mode}${s.adaptive ? ', adaptive' : ''})\n` +
          `${state}  tod ${(env.tod ?? 0).toFixed(2)}  overlay ${(Number(env.overlay) || 0).toFixed(2)}\n` +
          `cpu/frame: ${per}` + (failed.length ? `\nfailed: ${failed.join(',')}` : '');
      },
    };
  }

  // Average the live loop for `seconds` (fps from real frame intervals; GPU from timer queries).
  function measure(seconds = 3) {
    return new Promise((resolve) => {
      const iv = [];
      let cpu = 0, cpuN = 0, gpu = 0, gpuN = 0, lastSample = stats.gpuSamples;
      const fn = (ms) => {
        iv.push(ms); cpu += stats.cpu; cpuN++;
        if (stats.gpuSamples !== lastSample && Number.isFinite(stats.gpu)) { gpu += stats.gpu; gpuN++; lastSample = stats.gpuSamples; }
      };
      const mod0 = { ...stats.modules }, frames0 = stats.frames;
      collectors.add(fn);
      setTimeout(() => {
        collectors.delete(fn);
        iv.shift(); // the first interval straddles the start
        iv.sort((a, b) => a - b);
        const mean = iv.reduce((s, v) => s + v, 0) / Math.max(1, iv.length);
        const frames = Math.max(1, stats.frames - frames0);
        const perModule = {};
        for (const [k, v] of Object.entries(stats.modules)) perModule[k] = +((v - (mod0[k] || 0)) / frames).toFixed(3);
        resolve({
          ...snapshot(), frames: iv.length, fps: +(1000 / mean).toFixed(1), frameMs: +mean.toFixed(2),
          p95Ms: +(iv[Math.floor(iv.length * 0.95)] || NaN).toFixed(2),
          cpuMs: +(cpu / Math.max(1, cpuN)).toFixed(2), gpuMs: gpuN ? +(gpu / gpuN).toFixed(2) : null, gpuSamples: gpuN, perModuleCpuMs: perModule,
        });
      }, seconds * 1000);
    });
  }

  // Per-pass GPU time: every renderer.render call gets its own TIME_ELAPSED query (a nested call
  // ends the parent's segment and resumes it afterwards, so times are exclusive). GPU work outside
  // render calls (texture uploads, PMREM, clears) lands in '(outside render)'. Needs
  // EXT_disjoint_timer_query_webgl2 (gl.finish() does not wait for the GPU on ANGLE, so there is
  // no CPU-side fallback). The frame-level timer pauses while a profile runs.
  function passLabel(s, cam, target) {
    const size = target ? `${target.width}x${target.height}` : 'canvas';
    if (s === scene) {
      const shadow = renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate ? '+shadow' : '';
      return cam === camera ? `scene${shadow}@${size}` : `scene/${cam.name || cam.type}${shadow}@${size}`;
    }
    let mat = s.isMesh ? s.material : null;
    if (!mat && s.children) { const m = s.children.find((o) => o.isMesh); mat = m && m.material; }
    const name = mat ? (mat.name || `${mat.type}#${((mat.fragmentShader || '').length)}`) : (s.name || s.type);
    return `pass:${name}@${size}`;
  }
  function profile(frames = 30) {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return Promise.reject(new Error('EXT_disjoint_timer_query_webgl2 unavailable'));
    if (profiler) return Promise.reject(new Error('profile already running'));
    return new Promise((resolve) => {
      const orig = renderer.render;
      const pool = [], segments = [], stack = [], calls = {};
      let seg = null, done = 0;
      const begin = (label) => {
        const q = pool.pop() || gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        seg = { label, q };
      };
      const end = () => {
        if (!seg) return;
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        segments.push(seg);
        seg = null;
      };
      renderer.render = function profiledRender(s, cam) {
        const label = passLabel(s, cam, renderer.getRenderTarget());
        calls[label] = (calls[label] || 0) + 1;
        stack.push(seg ? seg.label : null);
        end();
        begin(label);
        try { return orig.call(renderer, s, cam); } finally {
          end();
          const parent = stack.pop();
          if (parent) begin(parent);
        }
      };
      const mod0 = { ...stats.modules };
      const collect = () => {
        if (segments.some((sg) => !gl.getQueryParameter(sg.q, gl.QUERY_RESULT_AVAILABLE))) { setTimeout(collect, 50); return; }
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        const acc = {};
        let sum = 0;
        for (const sg of segments) {
          const ms = gl.getQueryParameter(sg.q, gl.QUERY_RESULT) / 1e6;
          acc[sg.label] = (acc[sg.label] || 0) + ms;
          sum += ms;
          gl.deleteQuery(sg.q);
        }
        pool.forEach((q) => gl.deleteQuery(q));
        const passes = {};
        for (const [k, v] of Object.entries(acc).sort((a, b) => b[1] - a[1])) passes[k] = { ms: +(v / frames).toFixed(3), calls: +((calls[k] || 0) / frames).toFixed(2) };
        const updates = {};
        for (const [k, v] of Object.entries(stats.modules)) if (k !== '(render)') updates[k] = +((v - (mod0[k] || 0)) / frames).toFixed(3);
        // gpuMs: in the cove, the frame timer's average (snapshot(), what the budget has always been read
        // from; the frame timer pauses during a profile, so it is the average just before it); inside a
        // world the frame timer does not run, so gpuMs is the profiled sum. profiledGpuMs: always the sum.
        const own = +(sum / frames).toFixed(3), world = env.world ? env.world.name : null;
        const snap = snapshot();
        resolve({ frames, disjoint, passes, updateCpuMs: updates, ...snap, gpuMs: world || snap.gpuMs == null ? own : snap.gpuMs, profiledGpuMs: own, world });
      };
      profiler = {
        frameStart() { begin('(outside render)'); },
        frameEnd() {
          end();
          if (++done < frames) return;
          renderer.render = orig;
          profiler = null;
          collect();
        },
      };
    });
  }

  // GPU cost of each top-level part of the scene within ONE page load (same build, same machine load):
  // hide it, profile, show it again; baseline re-measured between parts. Hidden parts also stop
  // casting shadows and vanish from the water reflection, so the delta is their full cost.
  async function ablate(frames = 20) {
    const owners = new Map();
    for (const [name, m] of Object.entries(modules)) if (m && m.object) owners.set(m.object, name);
    const parts = scene.children.filter((o) => o !== camera && !o.isLight && o.visible);
    const settleFrames = () => new Promise((r) => { let n = 3; const f = () => (--n > 0 ? requestAnimationFrame(f) : r()); requestAnimationFrame(f); });
    const pick = (p) => ({ gpu: p.gpuMs, scene: Object.entries(p.passes).filter(([k]) => k.startsWith('scene@') || k.startsWith('scene+')).reduce((s, [, v]) => s + v.ms, 0), other: Object.entries(p.passes).filter(([k]) => k.startsWith('scene/')).reduce((s, [, v]) => s + v.ms, 0) });
    const base = [];
    const out = {};
    base.push(pick(await profile(frames)));
    for (const part of parts) {
      const label = owners.get(part) || part.name || part.type;
      part.visible = false;
      await settleFrames();
      const r = pick(await profile(frames));
      part.visible = true;
      await settleFrames();
      const b = pick(await profile(frames));
      base.push(b);
      const prev = base[base.length - 2];
      const ref = { gpu: (prev.gpu + b.gpu) / 2, scene: (prev.scene + b.scene) / 2, other: (prev.other + b.other) / 2 };
      const key = out[label] ? `${label}#${Object.keys(out).length}` : label;
      out[key] = { gpuMs: +(ref.gpu - r.gpu).toFixed(2), scenePassMs: +(ref.scene - r.scene).toFixed(2), auxScenePassMs: +(ref.other - r.other).toFixed(2) };
    }
    const g = base.map((b) => b.gpu);
    return { baselineGpuMs: +(g.reduce((s, v) => s + v, 0) / g.length).toFixed(2), baselineSpreadMs: +(Math.max(...g) - Math.min(...g)).toFixed(2), parts: out };
  }

  Object.assign(perf, {
    snapshot, measure, profile, ablate, loadMs,
    setScale(s) { env.quality.adaptive = false; setScale(s, 'manual'); },
    setTier(t) { if (TIERS[t]) { env.quality.adaptive = false; setTier(t, 'manual'); settle(); } },
    // dev: the adaptive controller's state, and a simulated over-budget tier drop (tier-up tests)
    adaptState: () => ({ tier: env.quality.tier, startTier: ad.startTier, scale: env.renderScale, quietSince: ad.quietSince, tierUp: ad.tierUp, tierUpCooldown: ad.tierUpCooldown, tierUpBlockedUntil: ad.tierUpBlockedUntil, staticRetried: ad.staticRetried, retryAt: loop.retryAt, loop: loop.mode }),
    dropTier: () => dropTier('simulated (dev)'),
    get gpuTimer() { return !!gpuTimer; },
  });
  markReady();
}

boot().catch((err) => {
  console.error('[main] boot failed:', err);
  fallbackMode(String((err && err.message) || err));
});
