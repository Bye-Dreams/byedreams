// ─────────────────────────────────────────────────────────────────────────────
//  The sky: dome, clouds and the environment light (docs/ART_BIBLE.md §6, BRIEF_V2 §9–10).
//
//  • Dome (sky-shader.js): an authored, phase-keyed gradient with sunward warmth, the earth's shadow +
//    Belt of Venus at dawn, forward-scatter glow, stars, a NASA-albedo moon, the sun, the clouds and a
//    horizon haze band equal to env.atmosphere's colour. Drawn at infinity, LAST among opaques
//    (renderOrder SKY_RENDER_ORDER, depth-tested on the far plane) so early-z shades only visible sky;
//    depthWrite false, LAYERS.DEFAULT so the water's reflection camera sees it; recentred on whichever
//    camera renders it.
//  • v11h: the classic cove's clouds are three photographed strips in depth (far banks, mid masses, high wisps;
//    sky-clouds.js, assets/sky/strips/), each drifting at its own rate (PLATE_DRIFT); the sets / framings
//    described below are history.
//  • Clouds (sky-clouds.js, v7): photographic cloud layers (a CC0 Poly Haven sky, assets/sky/plates/) GRADED
//    per phase (the photo's own matte, luminance and warmth; no relighting march, no noise on the edges) and
//    drawn into a cache laid out in the fixed camera's projection, a strip per frame (a pass = 16 frames on
//    medium), cross-faded pass to pass. Each pass is lit for the moment it peaks on screen (lighting.clockAt).
//    Two depth layers drift to the right at different rates (PLATE_DRIFT); the deck has two framings of the
//    plate: set A (golden → blue hour) and set B (dawn), swapped at the darkest point of the blue hour
//    (SET_SWAP) and back at the dawn → golden cut (lighting.cutCount: the deck's drift restarts from its
//    framing and the cache and the environment are rebuilt at once, behind post's dim dip). The load seed
//    offsets the framings (±10°), the slow coverage breathing and a small coverage bias, so each visit opens
//    on its own sky; posters / ?freeze= use seed 0, ?wxseed=<n> picks one. (v6's weather spells, formations
//    and banner clouds are gone: they read as synthetic.) ?clouddebug=1 shows the plate's channels.
//  • Environment (scene.environment): the dome (clouds included, discs and stars left out, the land
//    behind the cove masking the sky behind the camera so indirect light comes from the opening, the
//    lower hemisphere = sunlit sand / sea bounce) rendered into a 64² cube and prefiltered with PMREM,
//    refreshed every 30 frames while the cycle runs and every 3 frames while easing, so reflections
//    and IBL fill change continuously with the sky (no pops). Same render target every time, so
//    materials never recompile. GPU (Intel Arc iGPU): ≈ 0.4 ms per refresh.
//
//  Start-up: create() is split into short steps with await ctx.yield() (the dome and cloud programs link
//    in the driver's threads via compileAsync; the six plate WebPs (≈ 1.0 MB) download in parallel and decode
//    off the main thread, upload one per yield; the first cloud pass is built a few rows per yield), so it
//    never blocks the main thread for long and the cave worker's progress messages and the loader keep moving.
//    If the plates cannot load, the sky runs without clouds (one console warning).
//  env.motion 'still' (main, lead decision B): nothing drifts and only a few frames are rendered, so on the
//    first frame after the clock or the view changed (main has finished easing the clock) the cloud cache
//    is refilled at once and the environment re-rendered, so the new still is lit consistently.
//  Reflections: the dome knows when the water's reflection pass draws it (env.renderPhase 'reflection'; any
//    camera other than env.camera when that is unset) and, like the environment cube, desaturates its low
//    sky by the palette's reflDesat there (dawn).
//  API (getModule('sky')): { object, mesh, material, update(dt, t), dispose(), updateEnvironment(),
//    clouds (the cache: textures, frame, passFrames …), envTexture, weather(t?) (the weather at env.time t) }
//  Cost (Intel Arc iGPU, medium, 1600×900): dome ≤ 0.6 ms at full-screen sky (≈ 0.2–0.3 ms at the real
//  ~40 % coverage, early-z: full screen 0.50 ms settled / 0.61 ms while cross-fading), cloud strip
//  ≈ 0.03 ms / frame (a full plate pass ≈ 0.5 ms over 16 frames), env ≈ 0.013 ms / frame; ≈ 0.06 ms / frame
//  of clouds during a preset ease.
//  env read: clock (lighting; ANCHORS.day if absent), time, camera (any projection, lens shift included), renderPhase,
//    quality, motion, params ('clouds=0' turns the cloud cache off for A/B perf checks), land.peaks (optional,
//    the land module: [[az°, el°, width°], …] of its 1–3 most isolated summits → banner clouds in their lee).
//    env.uniforms read: uTime.
//  env written: none, except scene.environment (owned here). Events: 'resize', 'quality:changed'.
//  getModule('lighting').clockAt(seconds) is used when present (cloud passes rendered ahead).
// ─────────────────────────────────────────────────────────────────────────────
import { LAYERS } from '../env.js';
import { loadTexture } from '../lib/assets.js';
import { ANCHORS, createPaletteSample, samplePalette, setToneMapping, elevationOf, slerpDir } from './sky-palette.js';
import { SKY_VERT, SKY_FRAG } from './sky-shader.js';
import { createCloudCache, loadCloudPlates } from './sky-clouds.js';

const DEG = Math.PI / 180;
const DOME_RADIUS = 1500;          // only matters for override-material passes (depth, normals)
const SKY_RENDER_ORDER = 10000;    // after every opaque mesh (see the header)
const SUN_RADIUS = 0.49 * DEG;     // angular radii: the sun a little larger than life, the moon ×2
const MOON_RADIUS = 0.52 * DEG;
const MOON_TEXTURE = 'assets/tex/moon/moon_disc.jpg';
// Cloud plates (sky-clouds.js, v7): the turn (deg) that frames each plate's chosen sector in the view (the plate
// azimuth seen straight out to sea), and the drift to the right (deg / s; the low deck ≈ 0.8° / min, the upper
// layer slower, so the two layers slide past each other). Set A (golden → blue hour) frames the photo's
// fair-weather cumulus field with its sun far to the right (the same side as ours); set B (dawn) another sector
// of the same plate: low decks and scattered cumulus. The photo's own sun sector (≈ 190–260°) is never framed.
// v11h (BRIEF_V11 Part I): the classic cove's clouds are three photographed strips in depth (sky-clouds.js STRIPS):
// low = the mid masses, low2 = the far banks on the horizon, high = the wisps. Each drifts right at its own rate
// (the mid masses fastest, the far banks slowest: parallax), so the layers slide past each other and the sky never
// repeats a state. The turns frame the strips' chosen sectors in the view on a reproducible still (seed 0).
const PLATE_TURN = { low: 0, low2: 0, high: 0 };   // (v11h cove2: the strips are laid out in the view's azimuth at turn 0)
// (v11n, BRIEF_V11 Part N "clouds and movements", as the owner liked in Contact and Notes: a slow scroll you can see,
// each layer at its own pace: the mid masses 2.4 deg / min (about a view width in half an hour), the high fields
// 1.5, the far banks 0.9; tools/cove_classic_clouds.py coverage() checks the view never runs empty at these rates)
const PLATE_DRIFT = { low: 2.4 / 60, low2: 0.9 / 60, high: 1.5 / 60 };
// The deck's set: B (dawn) fades in late in the blue hour (clock 0.835 → 0.875, dim clouds, a slow
// dissolve) and A comes back only at the dawn → golden cut (lighting's cutCount; post's crossfade hides it).
const SET_SWAP = [0.835, 0.875];
// The golden-hour photo sky (sky-clouds.js gold plate, clouds round 3): photo azimuth = view azimuth + GOLD_TURN,
// which puts the photo's glow (≈ 275°) round our golden sun (az ≈ 13°); it drifts right slowly from the cut.
// GOLD_GRADE: how far its level follows the dome's gradient (darker overhead), its level, the palette hue mixed in.
const GOLD_TURN = 262, GOLD_DRIFT = 0.5 / 60;
const GOLD_GRADE = [0.68, 1.44, 0.12];  // (v8: level 1.5 → 1.44, so the photo is no hotter than the light the land and sea get)
// The light that shades the clouds hands over from the sun to the moon once the sun is low enough
// that even cirrus is in the earth's shadow.
const CLOUD_SUN_HANDOVER = [-5.5 * DEG, -3.2 * DEG];
const ENV_SIZE = 64;
const ENV_FRAMES_SLOW = 30, ENV_FRAMES_FAST = 3;
const FAST_CLOCK_RATE = 4 / 720;   // clock units / s above which the sky is "easing"
const HELD_CLOCK_RATE = 1e-6;      // … below which it is held (?tod, a settings preset)
const EASE_PASS_FRAMES = 6;        // cloud passes this short while easing (≈ 0.1 ms / frame for ~4 s)
const CAMERA_SETTLE_FRAMES = 12;   // re-lay the cloud cache once the view stopped changing

export async function create(ctx) {
  const { THREE, env, renderer, scene } = ctx;
  setToneMapping(renderer);
  const quality = ctx.quality || env.quality || { tier: 'medium' };
  const cloudsOn = !(env.params && env.params.get('clouds') === '0');
  // ctx.yield (main): resolves at once unless the page is due a paint — create() is split into steps so
  // the loader keeps moving and the cave's worker messages get through.
  const pause = typeof ctx.yield === 'function' ? () => ctx.yield() : () => Promise.resolve();
  const V3 = () => new THREE.Vector3(), C3 = () => new THREE.Color();
  // the cloud plates download and decode while the dome's program compiles
  const plates = cloudsOn ? loadCloudPlates(THREE, quality) : null;
  if (plates) plates.catch(() => {}); // (reported where it is awaited)

  // ------------------------------------------------------------ dome material
  const moonPlaceholder = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
  moonPlaceholder.needsUpdate = true;
  const uniforms = {
    uTime: env.uniforms.uTime,
    uZenith: { value: C3() }, uHorizon: { value: C3() }, uHorizonSun: { value: C3() }, uSkyMid: { value: C3() },
    uMidAmount: { value: 0 }, uSunwardPow: { value: 3 },
    uAtmoColor: { value: C3() }, uAtmoSunColor: { value: C3() }, uHazePow: { value: 8 },
    uBelt: { value: C3() }, uEarthShadow: { value: C3() },
    uBeltAmount: { value: 0 }, uShadowAmount: { value: 0 }, uHazeHeight: { value: 0.03 },
    uSunDir: { value: V3() }, uMoonDir: { value: V3() }, uHazeDir: { value: V3() },
    uSunDisc: { value: C3() }, uMoonDisc: { value: C3() }, uGlowColor: { value: C3() }, uAureoleColor: { value: C3() }, uMoonGlowColor: { value: C3() },
    uSunGlow: { value: 0 }, uMoonGlow: { value: 0 }, uSunSize: { value: SUN_RADIUS }, uMoonSize: { value: MOON_RADIUS },
    uStars: { value: 0 }, uMoonTex: { value: moonPlaceholder },
    uCloudA: { value: null }, uCloudB: { value: null }, uCloudMix: { value: 1 }, uCloudOn: { value: 0 },
    uCRight: { value: V3() }, uCUp: { value: V3() }, uCFwd: { value: V3() }, uCTan: { value: new THREE.Vector2(1, 1) },
    uCTexel: { value: new THREE.Vector2(1 / 1024, 1 / 512) },
    uEnvMode: { value: 0 }, uEnvScale: { value: 1 }, uEnvGround: { value: C3() }, uEnvLand: { value: C3() },
    uSide: { value: 0 }, uReflTint: { value: new THREE.Vector4(1, 1, 1, 0) },
    uDawnLine: { value: C3() }, uLineAmount: { value: 0 }, uLineHeight: { value: 0.016 },
  };
  const material = new THREE.ShaderMaterial({
    name: 'sky', uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.DoubleSide, // robust to mirrored reflection cameras
    depthWrite: false, fog: false,
  });
  loadTexture(MOON_TEXTURE, { srgb: true, repeat: false })
    .then((t) => { uniforms.uMoonTex.value = t; })
    .catch((err) => console.warn('[sky] moon texture missing — plain disc:', err && err.message));

  const geometry = new THREE.SphereGeometry(DOME_RADIUS, 48, 24);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sky';
  mesh.renderOrder = SKY_RENDER_ORDER;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.layers.set(LAYERS.DEFAULT);
  const camPos = V3();
  mesh.onBeforeRender = (r, s, camera) => {
    camPos.setFromMatrixPosition(camera.matrixWorld);
    mesh.matrixWorld.makeTranslation(camPos.x, camPos.y, camPos.z);
    // the water's reflection pass (water-passes.js sets env.renderPhase; any other camera when it is unset)
    uniforms.uSide.value = env.renderPhase === 'reflection' || (env.renderPhase == null && env.camera && camera !== env.camera) ? 1 : 0;
  };

  // ------------------------------------------------------------ palette → dome uniforms
  const pal = createPaletteSample();
  const lighting = () => (ctx.getModule ? ctx.getModule('lighting') : null);
  const clockNow = () => (Number.isFinite(env.clock) ? env.clock : ANCHORS.day);
  function applyPalette(p) {
    const U = uniforms;
    U.uZenith.value.copy(p.zenith);
    U.uHorizon.value.copy(p.horizon);
    U.uHorizonSun.value.copy(p.horizonSun);
    U.uSkyMid.value.copy(p.skyMid);
    U.uMidAmount.value = Math.min(1, p.midAmount);
    U.uSunwardPow.value = Math.max(1, p.sunwardPow);
    U.uAtmoColor.value.copy(p.atmoColor);
    U.uAtmoSunColor.value.copy(p.atmoColor).lerp(p.atmoSun, Math.min(1, p.atmoLobe)); // = env.atmosphere.sunColor
    U.uHazePow.value = Math.max(1, p.hazePower);                                      // = env.atmosphere.lobePower
    U.uBelt.value.copy(p.belt);
    U.uEarthShadow.value.copy(p.earthShadow);
    U.uBeltAmount.value = p.beltAmount;
    U.uShadowAmount.value = p.shadowAmount;
    U.uHazeHeight.value = Math.max(p.hazeHeight, 1e-3);
    U.uSunDir.value.copy(p.sunDir);
    U.uMoonDir.value.copy(p.moonDir);
    U.uHazeDir.value.copy(p.hazeDir);
    U.uSunDisc.value.copy(p.sunDisc);
    U.uMoonDisc.value.copy(p.moonDisc);
    U.uGlowColor.value.copy(p.atmoSun);
    U.uAureoleColor.value.copy(p.aureole);
    U.uMoonGlowColor.value.copy(p.moonColor).multiplyScalar(0.25);
    U.uSunGlow.value = p.sunGlow;
    U.uMoonGlow.value = p.moonGlow * p.moonVis;
    U.uStars.value = p.stars;
    U.uEnvGround.value.copy(p.envGround);
    U.uDawnLine.value.copy(p.dawnLine);
    U.uLineAmount.value = Math.min(1, p.lineAmount);
    U.uLineHeight.value = Math.max(0.004, p.lineHeight);
    // reflections / IBL: the low sky desaturated toward the zenith's hue (unit luminance)
    const zl = 0.2126 * p.zenith.r + 0.7152 * p.zenith.g + 0.0722 * p.zenith.b;
    U.uReflTint.value.set(0.5 + 0.5 * p.zenith.r / zl, 0.5 + 0.5 * p.zenith.g / zl, 0.5 + 0.5 * p.zenith.b / zl, Math.min(1, p.reflDesat));
    // the land behind the cove: its face is lit when the sun is in front of the camera, dark at dawn (its
    // colour per phase: under the low golden-hour sun the cove's back is mostly in the arch's shade, lit by
    // the blue sky, so the warm bounce stays small and the sky sets the colour of the shade)
    U.uEnvLand.value.copy(p.envLand).multiplyScalar(0.35 + 0.75 * Math.max(0, -p.sunDir.z) * p.sunVis);
    U.uEnvScale.value = p.envScale;
  }
  samplePalette(clockNow(), pal);
  applyPalette(pal);

  // ------------------------------------------------------------ environment target (PMREM of the sky)
  const envScene = new THREE.Scene();
  const envMesh = new THREE.Mesh(geometry, material);
  envMesh.frustumCulled = false;
  envScene.add(envMesh);
  const cubeRT = new THREE.WebGLCubeRenderTarget(ENV_SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.1, 10, cubeRT);
  const pmrem = new THREE.PMREMGenerator(renderer);
  // The dome's program (one for every target it is drawn into: post's HDR target, the cube, the water's
  // passes) links in the driver's threads while the page keeps painting.
  if (renderer.compileAsync) {
    const prev = renderer.getRenderTarget();
    let job;
    try { renderer.setRenderTarget(cubeRT); job = renderer.compileAsync(envScene, cubeCam.children[0]); } finally { renderer.setRenderTarget(prev); }
    await job.catch(() => null);
  }
  await pause();

  // ------------------------------------------------------------ clouds
  let cache = null;
  if (cloudsOn) {
    try { cache = await createCloudCache(THREE, renderer, quality, pause, plates); } catch (err) { console.warn('[sky] cloud cache unavailable:', err); cache = null; }
  }
  const palF = createPaletteSample();
  const passParams = {
    time: 0, lightDir: V3(), lightColor: C3(), sunEl: 0, sunWeight: 1, ambTop: C3(), ambBottom: C3(),
    cover: 0.3, high: 0, aniso: 1, night: 0, turn: 0, turn2: 0, moonDir: V3(), moonClear: 0,
    hazeColor: C3(), hazeSunColor: C3(), hazeDir: V3(), hazePow: 8,
    skyZenith: C3(), skyHorizon: C3(), skyHorizonSun: C3(), sunwardPow: 3, turn3: 0, setW: 0, warm: 0, bias: 0,
    gold: 0, goldTurn: GOLD_TURN, goldGrade: new THREE.Vector3(...GOLD_GRADE),
  };
  const wrap360 = (a) => a - 360 * Math.floor(a / 360);

  // ------------------------------------------------------------ per-visit variation
  // Every visit opens on its own sky: the load seed offsets the cloud clock (the slow coverage breathing)
  // and the plates' framings (the deck within ±10° of its framed sector, the upper layer anywhere) and biases
  // the coverage a little. Posters / ?freeze= without ?wxseed keep seed 0 (reproducible stills).
  const seedRaw = env.params ? env.params.get('wxseed') : null;
  const hasSeed = seedRaw != null && seedRaw !== '' && Number.isFinite(Number(seedRaw));
  const fixedStill = !!(env.flags && (env.flags.poster || env.flags.freeze != null));
  const loadSeed = hasSeed ? Number(seedRaw) : fixedStill ? 0 : Math.floor(Math.random() * 1e6);
  const hash = (a, b) => { // → [0, 1)
    let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const seeded = !(fixedStill && !hasSeed);
  const cloudTimeOffset = seeded ? 1800 + 18000 * hash(loadSeed, 4111) : 0;
  const turnOffset = seeded
    ? { low: 360 * hash(loadSeed, 4127), low2: 360 * hash(loadSeed, 4133), high: 360 * hash(loadSeed, 4139) }
    : { low: 0, low2: 0, high: 0 };
  // ?cloudt=<s> (dev, v11n): the clouds as they will be <s> seconds into the visit (a cloud-over-time contact sheet)
  const cloudDevT = Math.max(0, Number(env.params && env.params.get('cloudt')) || 0);
  const coverBias = seeded ? 0.08 * (hash(loadSeed, 4153) - 0.5) : 0;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // the deck's set weight (0 = A, 1 = B) at a clock: B from late in the blue hour to the cut
  const setAt = (c) => { const x = c - Math.floor(c); return x >= 0.6 ? sm(SET_SWAP[0], SET_SWAP[1], x) : 0; };
  let cutTime = 0;      // env.time of the last dawn → golden cut: the deck's drift restarts from its framing
  let lastCut = 0;
  let dtAvg = 1 / 60;
  // Parameters for a pass that will be on screen `lead` seconds from now.
  function cloudParams(lead) {
    const L = lighting();
    const c = L && L.clockAt ? L.clockAt(lead) : clockNow();
    samplePalette(c, palF);
    const sunEl = elevationOf(palF.sunDir);
    const t = (sunEl - CLOUD_SUN_HANDOVER[0]) / (CLOUD_SUN_HANDOVER[1] - CLOUD_SUN_HANDOVER[0]);
    const w = Math.min(1, Math.max(0, t)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, t)));
    const p = passParams;
    const time = (env.time || 0) + lead + cloudDevT;
    p.time = time + cloudTimeOffset;
    slerpDir(palF.moonDir, palF.sunDir, w, p.lightDir);
    if (p.lightDir.y < -0.12) p.lightDir.y = -0.12; // never light the clouds from deep below
    p.lightDir.normalize();
    p.lightColor.copy(palF.cloudLight);
    p.sunEl = sunEl;
    p.sunWeight = w;
    p.ambTop.copy(palF.cloudAmbTop);
    p.ambBottom.copy(palF.cloudAmbBottom);
    p.cover = palF.cloudCover;
    p.high = palF.cloudHigh;
    p.aniso = palF.cloudAniso;
    p.night = palF.night;
    p.warm = palF.cloudWarm;
    p.bias = coverBias;
    const lap = Math.max(0, time - cutTime);
    p.turn = wrap360(PLATE_TURN.low + turnOffset.low - PLATE_DRIFT.low * lap);
    p.turn2 = wrap360(PLATE_TURN.high + turnOffset.high - PLATE_DRIFT.high * time);
    p.turn3 = wrap360(PLATE_TURN.low2 + turnOffset.low2 - PLATE_DRIFT.low2 * lap);
    p.setW = setAt(c);
    p.gold = palF.cloudPhoto || 0;
    p.goldTurn = wrap360(GOLD_TURN - GOLD_DRIFT * lap);
    p.moonDir.copy(palF.moonDir);
    p.moonClear = palF.night * palF.moonVis;
    // the horizon haze colour of the dome / post (env.atmosphere's formula): low clouds pale toward it
    p.hazeColor.copy(palF.atmoColor);
    p.hazeSunColor.copy(palF.atmoColor).lerp(palF.atmoSun, Math.min(1, palF.atmoLobe));
    p.hazeDir.copy(palF.hazeDir);
    p.hazePow = Math.max(1, palF.hazePower);
    // the dome's gradient (the sky a cloud stands against)
    p.skyZenith.copy(palF.zenith);
    p.skyHorizon.copy(palF.horizon);
    p.skyHorizonSun.copy(palF.horizonSun);
    p.sunwardPow = Math.max(1, palF.sunwardPow);
    return p;
  }
  const bufferSize = new THREE.Vector2();
  const camSig = { proj: new Float32Array(16), world: new Float32Array(16) };
  function cameraSignatureChanged(camera) {
    const p = camera.projectionMatrix.elements, w = camera.matrixWorld.elements;
    let changed = false;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(p[i] - camSig.proj[i]) > 1e-5 || Math.abs(w[i] - camSig.world[i]) > 1e-4) changed = true;
      camSig.proj[i] = p[i]; camSig.world[i] = w[i];
    }
    return changed;
  }
  // Lay the cache out for the current view and fill it at once (start-up: a few rows per yield).
  function layoutClouds(startup = false) {
    if (!cache || !env.camera) return null;
    renderer.getDrawingBufferSize(bufferSize);
    cache.configure(env.camera, bufferSize);
    const f = cache.frame;
    uniforms.uCRight.value.copy(f.right);
    uniforms.uCUp.value.copy(f.up);
    uniforms.uCFwd.value.copy(f.fwd);
    uniforms.uCTan.value.copy(f.tan);
    stillClock = clockNow();
    if (startup) return cache.rebuildAsync(cloudParams(0), pause).then(syncCloudUniforms);
    cache.rebuildNow(cloudParams(0));
    syncCloudUniforms();
    return null;
  }
  function syncCloudUniforms() {
    uniforms.uCloudA.value = cache.textures[0];
    uniforms.uCloudB.value = cache.textures[1];
    const img = cache.textures[1] && cache.textures[1].image;
    if (img && img.width) uniforms.uCTexel.value.set(1 / img.width, 1 / img.height);
    uniforms.uCloudMix.value = cache.mix;
    uniforms.uCloudOn.value = cache.ready ? 1 : 0;
  }
  let stillClock = clockNow(); // the clock the cache was last filled for at once (env.motion 'still')
  if (cache && env.camera) {
    env.camera.updateMatrixWorld();
    cameraSignatureChanged(env.camera);
    await layoutClouds(true);
  }

  // ------------------------------------------------------------ environment (PMREM of the sky)
  let envRT = null;
  function renderEnvironment() {
    uniforms.uEnvMode.value = 1;
    cubeCam.update(renderer, envScene);
    uniforms.uEnvMode.value = 0;
    envRT = pmrem.fromCubemap(cubeRT.texture, envRT); // first call allocates; then the same target
    if (scene.environment !== envRT.texture) scene.environment = envRT.texture;
  }
  renderEnvironment();
  await pause();

  // ------------------------------------------------------------ events
  let cameraDirty = false;
  const offs = [
    env.on('resize', () => { cameraDirty = true; }),
    env.on('quality:changed', (d) => { if (cache && cache.setQuality((d && d.quality) || env.quality)) cameraDirty = true; }),
  ];

  // ------------------------------------------------------------ per frame
  let lastClock = clockNow(), envFrame = 0, settle = 0, easing = false;
  const still = () => env.motion === 'still';
  let stillDirty = false;
  function update(dt) {
    dtAvg += (Math.min(Math.max(dt, 1 / 240), 0.1) - dtAvg) * 0.05;
    const clock = clockNow();
    samplePalette(clock, pal);
    applyPalette(pal);
    let rate = Math.abs(clock - lastClock);
    if (rate > 0.5) rate = 1 - rate; // wrapped
    rate /= Math.max(dt, 1e-3);
    lastClock = clock;

    // A still (env.motion 'still', main): nothing drifts and the frame is rendered only a few times, so a
    // new time of day (main eases the clock without rendering, then renders the still) or a new view gets
    // its clouds and environment at once, on the first frame the clock and the camera stand still.
    if (still()) {
      if (cache && env.camera && cameraSignatureChanged(env.camera)) stillDirty = true;
      if (Math.abs(clock - stillClock) > 1e-5) stillDirty = true;
      if (stillDirty && rate === 0) {
        stillDirty = false;
        cameraDirty = false;
        if (cache && env.camera) layoutClouds(); else stillClock = clock;
        renderEnvironment();
        envFrame = 0;
        return;
      }
    }
    // The dawn → golden cut (lighting jumps the clock while post holds the last dawn frame): the deck goes
    // back to set A at its framing, and the clouds and the environment are rebuilt at once for the new light.
    const L = lighting();
    if (L && Number.isFinite(L.cutCount) && L.cutCount !== lastCut) {
      lastCut = L.cutCount;
      cutTime = env.time || 0;
      if (cache && env.camera) layoutClouds();
      renderEnvironment();
      envFrame = 0;
      lastClock = clock;
      return;
    }
    if (cache && env.camera) {
      if (cameraSignatureChanged(env.camera)) { cameraDirty = true; settle = 0; }
      if (cameraDirty && ++settle >= CAMERA_SETTLE_FRAMES) { cameraDirty = false; settle = 0; layoutClouds(); }
      // A preset ease (≈ 4 s through hours of light): drop the stale pass, keep passes short until it settles.
      const fast = rate > FAST_CLOCK_RATE;
      if (fast !== easing) {
        easing = fast;
        cache.setPassFrames(fast ? EASE_PASS_FRAMES : 0);
        if (fast) cache.restart();
      }
      cache.setHeld(rate < HELD_CLOCK_RATE);
      if (cache.atPassStart) {
        // a pass peaks on screen two passes after it starts (it fades in over the next pass, out over
        // the one after): light it for that moment
        cache.snapshot(cloudParams(cache.passFrames * dtAvg * 2));
      }
      cache.step();
      syncCloudUniforms();
    }

    // Environment: often while easing, every half-second otherwise.
    envFrame++;
    if (envFrame >= (rate > FAST_CLOCK_RATE ? ENV_FRAMES_FAST : ENV_FRAMES_SLOW)) { envFrame = 0; renderEnvironment(); }
  }

  function dispose() {
    offs.forEach((off) => off());
    mesh.removeFromParent();
    geometry.dispose();
    material.dispose();
    moonPlaceholder.dispose();
    if (cache) cache.dispose();
    cubeRT.dispose();
    if (envRT) envRT.dispose();
    pmrem.dispose();
    if (scene.environment && envRT && scene.environment === envRT.texture) scene.environment = null;
  }

  return {
    object: mesh, mesh, material, update, dispose,
    updateEnvironment: renderEnvironment, // re-render scene.environment now (it also refreshes on its own)
    get clouds() { return cache; },
    get envTexture() { return envRT ? envRT.texture : null; },
    weather: () => ({ seed: loadSeed, cloudTimeOffset, turnOffset, coverBias, cutTime, setW: setAt(clockNow()) }), // inspection
  };
}
