// ─────────────────────────────────────────────────────────────────────────────
//  Lighting + time of day (docs/ART_BIBLE.md §6, BRIEF_V2 §8–9, BRIEF_V3 §6–7).
//
//  Owns the clock (env.clock 0..1; model + palette in sky-palette.js) and the whole light rig. v8 (no daytime,
//  three phases): the auto cycle runs golden → blue hour → dawn on [LOOP_START, LOOP_END] (the sun sets and
//  rises) at each phase's own pace (sky-palette.js loopRateAt: golden ≈ 4.5 + a ~25 s dusk pass, blue ≈ 4.4, dawn ≈ 2.6 min),
//  then CUTS back to LOOP_START: the clock waits one frame at LOOP_END while post captures the last dawn frame
//  (env.cycleCut { state 'pending' → 'captured' }), jumps ('jumped', cutCount + 1: the sky rebuilds its clouds
//  and environment at once), and post dips the held frame and brings the golden scene up over ~1.35 s
//  (post.js CUT_HOLD / CUT_FADE). One lap ≈ CYCLE_SECONDS (≈ 12 min) including the cut. A preset whose
//  forward path would cross the old day range cuts the same way instead of easing through it.
//    • key  — ONE shadow-casting DirectionalLight: the sun, handed over to the moon in the blue hour
//             and back at dawn while both are faint. Shadow map re-rendered when the light moved
//             ≥ 0.05° (≈ 1 px of shadow-edge travel on the cove floor, ≤ 10×/s), when shadow casters
//             appear / disappear (async loads), on 'shadows:dirty', and at 5–9 Hz (medium; 6–12 high,
//             with the wind's gust) while the sun is up so the plants' swaying shadows move with them
//             (off on low and in env.motion 'still'). Shadow softness per phase comes
//             from the shadow texel size (PCFSoft's filter is a fixed 3 texels): day medium, golden
//             long and soft, moonlight very soft.
//    • hemi — HemisphereLight: soft sky / ground fill. Directional sky light, ground bounce and all
//             reflections come from the sky module's PMREM environment (scene.environment).
//    • a shadow-only proxy for the land behind the camera (never visible: colorWrite off, behind the
//      view so frustum-culled from every camera) so the rising sun, low behind the cove, leaves the cove
//      floor in shadow and lights only the arch's upper face and the exterior.
//  Dawn: the sun is ≈ 4.5° below the horizon at the dawn anchor and
//  rises (≈ clock 0.978) only as the palette turns to day, so at dawn the rig is a faint, fading moon key and
//  a cool sky fill (sky-palette.js dawn); nothing here is phase-specific.
//  No fills, bounce point lights or spotlights: the opening and the sky are the light sources.
//
//  Time-of-day control
//    env.settings.time ('settings:changed'): 'auto' → the clock runs; 'dawn' | 'golden' | 'blue' →
//      ease there over ~4 s forward through the cycle (or cut, see above) and hold ('day' = 'golden';
//      a stored v7 'night' = 'blue').
//    ?tod=0..1 pins the clock at that tod (0 day, 0.45 golden, 1 the blue-hour anchor) and ignores settings;
//    ?clock=0..1 (dev) pins the raw clock (e.g. 0.95 = dawn); ?cycle=<seconds> (dev) changes the lap
//    length (default ≈ 12 min) for time-lapse checks.  'tod:set' {value, instant?} eases to /
//    jumps to a tod and holds; 'tod:toggle' {} → blue hour, or golden hour when it is the blue hour.
//
//  API (getModule('lighting'))
//    setClock(c, instant?)       ease (≈4 s) or jump to a clock value and hold
//    setTod(tod, instant?)       the same with env.tod semantics
//    setMode('auto' | 'hold')    run or stop the clock where it is
//    toggle()                    as 'tod:toggle'
//    clockAt(secondsAhead)       the clock that far in the future (the sky's cloud cache renders ahead)
//    sample(clock?)              a fresh palette snapshot (sky-palette.js fields)
//    requestShadowUpdate()       re-render the shadow map next frame
//    key, hemi, update(dt), dispose()
//
//  env written every frame
//    clock, phase ('dawn'|'golden'|'blue'), tod, todTarget, day/sunset/night (lighting weights, sum 1; `night`
//    is the darkness term — 0.7 over the blue hour, 0.65 at dawn — not a phase), gradeW {golden, blue, dawn}
//    (post's look weights),
//    cycleCut (null | { state, target }: the dawn → golden cut handshake with post),
//    keyDir (toward the key light, in place), sunDir, moonDir (new Vector3s, toward sun / moon),
//    keyColor, keyIntensity, skyZenith, skyHorizon (= atmosphere colour at the horizon), fogColor
//    (= atmosphere.color), hazeColor (= atmosphere.sunColor), fogDensity = 0, exposure, keyLight (once).
//    atmosphere = { color, sunColor, density, heightFalloff, start, maxOpacity, sunDir, lobePower,
//                   mistColor, cove: { density, height, max, mist } }
//      (lobePower per phase: 8 by day, 10 in the blue hour, up to 14 at golden hour so the sun's warm scatter stays a
//      narrow lobe around the sun and the haze elsewhere is a cool blue-grey)
//      Aerial perspective for post (ARCHITECTURE §11): haze colour along a view ray v is
//        mix(color, sunColor, pow(max(dot(v, sunDir), 0), lobePower))
//      and the sky dome's horizon (elevation 0) is exactly that colour. Opacity at distance d (m) and
//      height y (m): min(maxOpacity, 1 − exp(−density·max(0, d − start)·exp(−heightFalloff·y))).
//      mistColor (linear radiance, before exposure): THE per-phase colour of low haze / fog / mist (sea mist,
//      the far land's valley mist, the cove air, spray mist; sky-palette `mist`). One colour for every mist
//      so they agree with each other and melt into the dome's horizon band (it sits a little lighter and
//      greyer than `color`). cove: the cove-air table (density 1/m, scale height m, max opacity, spray-mist
//      strength) for post-atmosphere, interpolated with the palette.
//    scene.fog stays null (nothing is hazed twice); uFogDensity is held at 0 for legacy shaders.
//  env.uniforms written: uTod uDay uSunset uNight uKeyIntensity uFogDensity(0) (.value); uKeyDir uKeyColor
//    uFogColor uSkyZenith uSkyHorizon uHazeColor share env's objects. Added: uSunDir, uMoonDir (vec3),
//    uAtmoColor, uAtmoSunColor (vec3), uAtmoDir (vec3), uAtmoParams (vec4: density, heightFalloff,
//    start, maxOpacity), uExposure, uAtmoMist (vec3, = atmosphere.mistColor), uCove (vec4: cove density,
//    height, max, mist).
//  Also owns renderer.toneMappingExposure and renderer.shadowMap.needsUpdate (autoUpdate stays false).
//    env.motion 'still' (main; lead decision B; falls back to env.reducedMotion while unset): the auto clock
//      holds, preset eases last ≤ 1.5 s (main runs them without rendering, then renders the new still).
//  env read: flags.tod, params ('clock', 'cycle'), settings.time, quality, motion, reducedMotion, frame, scene,
//    wind.gust (sway-shadow refresh rate; optional);
//    content.site.defaultTimeOfDay picks where the auto cycle starts ('day' → golden).
//  Events handled: 'settings:changed' {settings}, 'tod:set' {value, instant?}, 'tod:toggle' {},
//    'quality:changed' {quality}, 'shadows:dirty' {} (any module: "my shadow casters changed").
//  Events emitted: 'tod:changed' {tod, night, target, changing, clock, phase} — on the first frame,
//    ≤ 4×/s while easing, ≤ 1×/s while the auto cycle runs (not in 'still'), once when an ease settles;
//    'phase:changed' {phase, previous}.
// ─────────────────────────────────────────────────────────────────────────────
import { clamp, easeInOutSine } from '../lib/util.js';
import {
  CYCLE_SECONDS, ANCHORS, LOOP_START, LOOP_END, loopRateAt, wrap01, clockOfTod, todOfClock, elevationOf, azimuthOf,
  createPaletteSample, samplePalette, setToneMapping,
} from './sky-palette.js';

const DEG = Math.PI / 180;

// ---- clock
const PRESET_SECONDS = 4;          // settings presets ease this long (a full half-lap)…
const MIN_EASE_SECONDS = 1.2;      // …short hops faster
const REDUCED_MOTION_SECONDS = 1.5;
// Ease forward through the cycle unless that is more than ~0.6 lap. Day → 0.8 (0.2 → 0.8) is exactly
// 0.6 and must run forward through dusk (0.8 − 0.2 = 0.6000000000000001 in floats), hence the margin.
const FORWARD_LIMIT = 0.61;
const EMIT_EASING_MS = 250, EMIT_AUTO_MS = 1000;
// The dawn → golden cut: seconds of the lap it takes (post's hold + crossfade), and how many frames the clock
// waits for post to capture the last frame before it jumps anyway (nothing rendering: no fade needed).
const CUT_SECONDS = 2.0;
const CUT_WAIT_FRAMES = 12;
const inLoop = (c) => c >= LOOP_START - 1e-6 && c <= LOOP_END + 1e-6;

// ---- key light + shadows (layout metres; the view: camera (-2.5, 2.6, 17) looking out along −Z)
const SHADOW_CENTER = [6, 6, -28];
const SHADOW_RECEIVERS = { min: [-46, -4, -92], max: [62, 46, 26] }; // what the camera sees up close
const SHADOW_CASTERS = { min: [-95, -24, -140], max: [105, 64, 76] }; // anything that can shade it
const LIGHT_DISTANCE = 400;
const MIN_LIGHT_ELEVATION = 1.2 * DEG; // the light never comes from below the sea
const SHADOW_BIAS_METRES = 0.03;
const SHADOW_NORMAL_BIAS_TEXELS = 0.8;
const SHADOW_STEP = 0.05 * DEG;    // re-render when the light moved this much
const SHADOW_MIN_INTERVAL = 0.1;   // s
const SHADOW_SCAN_FRAMES = 30;     // look for added / removed shadow casters this often
const SHADOW_DARK = 0.004;         // key intensity below which the shadow map is left alone
// Swaying plants: their depth material sways with the wind, so the shadow map is refreshed at a low
// rate while the key light is strong enough for plant shadows to read (sun up), faster in gusts.
// At 8 Hz a palm crown's 5–8 cm sway steps < 1 cm per refresh (sub-pixel on the sand); one refresh
// costs ≈ 0.3–0.5 ms on the Arc iGPU, ≈ 0.05 ms / frame averaged. Off on low and with reduced motion.
const SWAY_HZ = { high: [6, 12], medium: [5, 9], low: [0, 0] }; // [calm, full gust]
const SWAY_MIN_KEY = 0.5;
// Softness: the shadow frustum is padded so the texel (and PCFSoft's ~3-texel penumbra) grows.
const SOFTNESS = { day: 1.35, sunset: 1.8, night: 2.6 }; // by lighting weight (night = the darkness term: moonlight)
// The land behind the camera (shadow-only): the dawn sun rises behind the cove.
const BACK_PROXY = { min: [-75, -2, 27], max: [75, 15, 74] };

export async function create(ctx) {
  const { THREE, scene, renderer, env, content } = ctx;
  const quality = ctx.quality || env.quality || { tier: 'medium', shadowMapSize: 1536 };
  setToneMapping(renderer);

  const group = new THREE.Group();
  group.name = 'lighting';

  // ------------------------------------------------------------ lights
  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.name = 'key (sun / moon)';
  key.castShadow = true;
  key.shadow.mapSize.set(quality.shadowMapSize || 1536, quality.shadowMapSize || 1536);
  key.shadow.camera.up.set(0, 1, 0);
  group.add(key, key.target);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.5);
  hemi.name = 'hemi (sky / ground fill)';
  group.add(hemi);

  const proxy = new THREE.Mesh(
    new THREE.BoxGeometry(BACK_PROXY.max[0] - BACK_PROXY.min[0], BACK_PROXY.max[1] - BACK_PROXY.min[1], BACK_PROXY.max[2] - BACK_PROXY.min[2]),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  proxy.name = 'lighting: land behind the camera (shadow-only proxy)';
  proxy.position.set(...[0, 1, 2].map((i) => 0.5 * (BACK_PROXY.min[i] + BACK_PROXY.max[i])));
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  group.add(proxy);

  scene.add(group);
  if (scene.fog) scene.fog = null; // ARCHITECTURE §11: post applies aerial perspective
  env.keyLight = key;

  // ------------------------------------------------------------ env fields + shared uniforms
  const V3 = () => new THREE.Vector3(), C3 = () => new THREE.Color();
  env.sunDir = env.sunDir || V3();
  env.moonDir = env.moonDir || V3();
  const atmosphere = {
    color: C3(), sunColor: C3(), density: 2.4e-4, heightFalloff: 1 / 180, start: 60, maxOpacity: 0.8,
    sunDir: V3(), lobePower: 8,
    mistColor: C3(), cove: { density: 0.003, height: 9, max: 0.16, mist: 0.08 },
  };
  env.atmosphere = atmosphere;
  const U = env.uniforms;
  const share = (name, value) => { if (!U[name]) U[name] = { value }; return U[name]; };
  share('uSunDir', env.sunDir).value = env.sunDir;
  share('uMoonDir', env.moonDir).value = env.moonDir;
  share('uAtmoColor', atmosphere.color).value = atmosphere.color;
  share('uAtmoSunColor', atmosphere.sunColor).value = atmosphere.sunColor;
  share('uAtmoDir', atmosphere.sunDir).value = atmosphere.sunDir;
  const uAtmoParams = share('uAtmoParams', new THREE.Vector4());
  const uExposure = share('uExposure', 1);
  share('uAtmoMist', atmosphere.mistColor).value = atmosphere.mistColor;
  const uCove = share('uCove', new THREE.Vector4());

  // ------------------------------------------------------------ the clock
  const pal = createPaletteSample();
  const clockParam = env.params && env.params.get('clock');
  const pinnedClock = clockParam != null && clockParam !== '' && Number.isFinite(+clockParam) ? wrap01(+clockParam) : null;
  const pinned = pinnedClock != null || (env.flags && env.flags.tod != null);
  const cycleParam = Number(env.params && env.params.get('cycle'));
  const cycleSeconds = cycleParam >= 20 && cycleParam <= 7200 ? cycleParam : CYCLE_SECONDS;
  const T = { clock: ANCHORS.golden, mode: 'auto', tween: null };
  // the auto clock's speed: the visible loop takes the lap minus the cut, each phase its share (sky-palette.js)
  const loopSeconds = Math.max(10, cycleSeconds - CUT_SECONDS);
  const rateAt = (c) => loopRateAt(c, loopSeconds);
  let cut = null, cutCount = 0;
  env.cycleCut = null;
  env.gradeW = env.gradeW || { golden: 1, blue: 0, dawn: 0 };
  // env.motion (main, lead decision B): 'still' holds the cycle clock, shortens preset eases (main runs them
  // without rendering, then renders a new still) and stops the swaying-plant shadow refresh.
  const still = () => env.motion === 'still' || (env.motion == null && !!env.reducedMotion);

  // (v7) a numeric tod that would ask for the old daytime (a clock before the loop's start) reads as golden hour,
  // as phaseOf() does; clockOfTod never returns the 'dawn just after 0' sliver (its range is day … blue anchor)
  function clockOfTodNoDay(tod) {
    const c = clockOfTod(tod);
    return c < LOOP_START ? ANCHORS.golden : c;
  }
  function presetClock(name) {
    const n = String(name || '').toLowerCase().replace(/[-_ ]?hour$/, '');
    if (n === 'night') return ANCHORS.blue; // legacy alias (v7's fourth phase); 'day' → golden below
    return n === 'dawn' ? ANCHORS.dawn : n === 'blue' ? ANCHORS.blue : ANCHORS.golden;
  }
  function startClock() {
    if (pinnedClock != null) { T.mode = 'hold'; return pinnedClock; }
    if (env.flags && env.flags.tod != null) { T.mode = 'hold'; return clockOfTodNoDay(env.flags.tod); }
    const time = env.settings && env.settings.time;
    if (time && time !== 'auto') { T.mode = 'hold'; return presetClock(time); }
    T.mode = 'auto';
    const pref = content && content.site && content.site.defaultTimeOfDay;
    if (pref === 'auto') { // follow the visitor's local hour (no daytime: the day hours open on golden hour)
      const h = new Date().getHours() + new Date().getMinutes() / 60;
      return h >= 5 && h < 7 ? ANCHORS.dawn : h >= 7 && h < 19 ? ANCHORS.golden : ANCHORS.blue;
    }
    return presetClock(pref);
  }
  T.clock = startClock();

  // Ease to a clock value, then hold. Forward through the cycle (time passing) unless that is the
  // long way round, in which case the clock runs backwards (golden → day reads as the sun re-rising).
  function setClock(target, instant = false) {
    target = wrap01(Number(target) || 0);
    T.mode = 'hold';
    // (v7) never ease through the old day range: a forward path that would cross it is a cut instead
    if (!instant && inLoop(target) && (!inLoop(T.clock) || target < T.clock - 1e-5)) {
      T.tween = null;
      requestCut(target);
      return;
    }
    const fwd = wrap01(target - T.clock);
    const delta = fwd <= FORWARD_LIMIT ? fwd : fwd - 1;
    if (instant || Math.abs(delta) < 1e-5) { T.tween = null; T.clock = target; settled = true; return; }
    let duration = clamp(PRESET_SECONDS * Math.sqrt(Math.abs(delta) / 0.5), MIN_EASE_SECONDS, PRESET_SECONDS + 0.5);
    if (still()) duration = Math.min(duration, REDUCED_MOTION_SECONDS);
    T.tween = { from: T.clock, delta, p: 0, duration, target };
  }
  const setTod = (tod, instant = false) => { if (Number.isFinite(Number(tod))) setClock(clockOfTodNoDay(tod), instant); };
  function setMode(mode) {
    if (mode === 'auto') { T.tween = null; T.mode = 'auto'; } else T.mode = 'hold';
  }
  function toggle() {
    const ref = T.tween ? T.tween.target : T.clock;
    const isBlue = ref >= 0.658 && ref < 0.905; // phaseOf's blue range
    setClock(isBlue ? ANCHORS.golden : ANCHORS.blue);
  }
  // The cut (see the header): post captures the frame on screen, then the clock jumps to `target`. In a still
  // (nothing is animated) or before the first frame it jumps at once.
  function requestCut(target) {
    if (still() || firstFrame) { jumpTo(target); return; }
    cut = { state: 'pending', target, frames: 0 };
    env.cycleCut = cut;
  }
  function jumpTo(target) {
    T.clock = target;
    cutCount++;
    shadow.dirty = true;
    settled = true;
  }
  function stepCut() {
    if (!cut) return;
    if (cut.state === 'captured') {
      jumpTo(cut.target);
      cut.state = 'jumped';                          // post fades and then clears env.cycleCut
      cut = null;
    } else if (cut.state === 'pending' && ++cut.frames > CUT_WAIT_FRAMES) {
      jumpTo(cut.target);                            // nothing captured (not rendering): no fade
      if (env.cycleCut === cut) env.cycleCut = null;
      cut = null;
    }
  }
  let timeSetting = env.settings && env.settings.time;
  function applyTimeSetting(time) {
    // 'settings:changed' also fires for sound / quality: act only when the time choice itself changed
    if (pinned || !time || time === timeSetting) return;
    timeSetting = time;
    if (time === 'auto') setMode('auto');
    else setClock(presetClock(time));
  }
  function clockAt(ahead = 0) {
    const tw = T.tween;
    if (tw) {
      const p = clamp(tw.p + ahead / tw.duration);
      return wrap01(tw.from + tw.delta * easeInOutSine(p));
    }
    if (T.mode !== 'auto' || cut) return T.clock;
    return inLoop(T.clock) ? Math.min(LOOP_END, T.clock + ahead * rateAt(T.clock)) : T.clock;
  }
  const sample = (c) => samplePalette(c == null ? T.clock : c, createPaletteSample());

  // ------------------------------------------------------------ shadow camera fit
  const boxCorners = (b) => {
    const out = [];
    for (let i = 0; i < 8; i++) out.push(new THREE.Vector3(i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]));
    return out;
  };
  const receivers = boxCorners(SHADOW_RECEIVERS), casters = boxCorners(SHADOW_CASTERS);
  const center = new THREE.Vector3(...SHADOW_CENTER), up = new THREE.Vector3(0, 1, 0);
  const bx = V3(), by = V3(), rel = V3();

  // Orthographic frustum along `dir` (toward the light) bounding the receivers sideways (× pad, which
  // sets the penumbra) and every possible caster in depth. Same basis as Object3D.lookAt.
  function fitShadow(dir, pad) {
    key.position.copy(center).addScaledVector(dir, LIGHT_DISTANCE);
    key.target.position.copy(center);
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
    bx.crossVectors(up, dir).normalize();
    by.crossVectors(dir, bx);
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity, n = Infinity, f = -Infinity;
    for (const c of receivers) {
      rel.subVectors(c, key.position);
      const x = rel.dot(bx), y = rel.dot(by);
      l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y);
    }
    for (const c of casters) {
      const d = -rel.subVectors(c, key.position).dot(dir);
      n = Math.min(n, d); f = Math.max(f, d);
    }
    const cx = 0.5 * (l + r), cy = 0.5 * (b + t), hx = 0.5 * (r - l) * pad, hy = 0.5 * (t - b) * pad;
    const cam = key.shadow.camera;
    Object.assign(cam, { left: cx - hx, right: cx + hx, bottom: cy - hy, top: cy + hy, near: Math.max(1, n - 2), far: f + 2 });
    cam.updateProjectionMatrix();
    const texel = (2 * Math.max(hx, hy)) / key.shadow.mapSize.x;
    key.shadow.normalBias = SHADOW_NORMAL_BIAS_TEXELS * texel;
    key.shadow.bias = -SHADOW_BIAS_METRES / (cam.far - cam.near);
  }

  const shadow = { dir: new THREE.Vector3(0, -1, 0), pad: 0, last: -Infinity, dirty: true, scanAt: 0, signature: '' };
  let swayHz = SWAY_HZ[quality.tier] || SWAY_HZ.medium;
  function setShadowMapSize(size) {
    if (!size || key.shadow.mapSize.x === size) return;
    key.shadow.mapSize.set(size, size);
    if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } // three re-allocates
    shadow.dirty = true;
  }
  // Cheap signature of the shadow casters, so async-loaded geometry gets into the shadow map.
  function casterSignature() {
    let count = 0, ids = 0;
    scene.traverseVisible((o) => {
      if (o.castShadow && (o.isMesh || o.isPoints || o.isLine)) { count++; ids = (ids + o.id * 31 + (o.geometry ? o.geometry.id : 0) + (o.count | 0)) % 1e9; }
    });
    return `${count}:${ids}`;
  }

  // ------------------------------------------------------------ events
  let settled = false, firstFrame = true;
  const offs = [
    env.on('settings:changed', (d) => applyTimeSetting(d && d.settings ? d.settings.time : env.settings && env.settings.time)),
    env.on('tod:toggle', () => toggle()),
    env.on('tod:set', (d) => { if (d && d.value != null) setTod(d.value, !!d.instant); }),
    env.on('quality:changed', (d) => {
      const q = (d && d.quality) || env.quality;
      if (!q) return;
      setShadowMapSize(q.shadowMapSize);
      swayHz = SWAY_HZ[q.tier] || SWAY_HZ.medium;
    }),
    env.on('shadows:dirty', () => { shadow.dirty = true; }),
  ];

  let lastEmit = -Infinity, lastPhase = null;
  function emitChanged(force, interval) {
    const now = performance.now();
    if (!force && now - lastEmit < interval) return false;
    lastEmit = now;
    const target = T.tween ? todOfClock(T.tween.target) : env.tod;
    const changing = !!T.tween || (T.mode === 'auto' && !still());
    env.emit('tod:changed', { tod: env.tod, night: env.night, target, changing, clock: env.clock, phase: env.phase });
    return true;
  }

  // ------------------------------------------------------------ per frame
  const lightDir = V3();
  let time = 0;

  // Palette at the current clock → env fields, shared uniforms, exposure and the two lights.
  function publish() {
    samplePalette(T.clock, pal);
    env.clock = T.clock;
    env.phase = pal.phase;
    env.tod = pal.tod;
    env.todTarget = T.tween ? todOfClock(T.tween.target) : pal.tod;
    env.day = pal.day; env.sunset = pal.sunset; env.night = pal.night;
    const gw = env.gradeW;
    gw.golden = pal.gGolden; gw.blue = pal.gBlue; gw.dawn = pal.gDawn;
    env.keyDir.copy(pal.keyDir);
    env.sunDir.copy(pal.sunDir);
    env.moonDir.copy(pal.moonDir);
    env.keyColor.copy(pal.keyColor);
    env.keyIntensity = pal.keyIntensity;
    env.skyZenith.copy(pal.zenith);
    atmosphere.color.copy(pal.atmoColor);
    atmosphere.sunColor.copy(pal.atmoColor).lerp(pal.atmoSun, clamp(pal.atmoLobe));
    atmosphere.sunDir.copy(pal.hazeDir);
    atmosphere.lobePower = pal.hazePower;
    atmosphere.density = pal.atmoDensity;
    atmosphere.heightFalloff = pal.atmoFalloff;
    atmosphere.start = pal.atmoStart;
    atmosphere.maxOpacity = pal.atmoMax;
    atmosphere.mistColor.copy(pal.mist);
    const cove = atmosphere.cove;
    cove.density = pal.coveDensity; cove.height = pal.coveHeight; cove.max = pal.coveMax; cove.mist = pal.coveMist;
    uCove.value.set(cove.density, cove.height, cove.max, cove.mist);
    env.skyHorizon.copy(atmosphere.color);
    env.fogColor.copy(atmosphere.color);
    env.hazeColor.copy(atmosphere.sunColor);
    env.fogDensity = 0;
    env.exposure = pal.exposure;
    U.uTod.value = pal.tod;
    U.uDay.value = pal.day; U.uSunset.value = pal.sunset; U.uNight.value = pal.night;
    U.uKeyIntensity.value = pal.keyIntensity;
    U.uFogDensity.value = 0;
    uAtmoParams.value.set(atmosphere.density, atmosphere.heightFalloff, atmosphere.start, atmosphere.maxOpacity);
    uExposure.value = pal.exposure;
    renderer.toneMappingExposure = pal.exposure;
    if (scene.fog) scene.fog = null;

    // 3. lights
    lightDir.copy(pal.keyDir);
    if (elevationOf(lightDir) < MIN_LIGHT_ELEVATION) {
      const az = azimuthOf(lightDir);
      lightDir.set(Math.sin(az) * Math.cos(MIN_LIGHT_ELEVATION), Math.sin(MIN_LIGHT_ELEVATION), -Math.cos(az) * Math.cos(MIN_LIGHT_ELEVATION));
    }
    key.color.copy(pal.keyColor);
    key.intensity = pal.keyIntensity;
    hemi.color.copy(pal.hemiSky);
    hemi.groundColor.copy(pal.hemiGround);
    hemi.intensity = pal.hemiIntensity;
  }

  function update(dt) {
    time += dt;
    // 1. advance the clock
    if (T.tween) {
      const tw = T.tween;
      tw.p = Math.min(1, tw.p + dt / tw.duration);
      T.clock = wrap01(tw.from + tw.delta * easeInOutSine(tw.p));
      if (tw.p >= 1) { T.clock = tw.target; T.tween = null; settled = true; }
    } else if (T.mode === 'auto' && !still() && !cut) {
      // the visible loop golden → blue → dawn; at its end (or from anywhere outside it) the cut
      if (!inLoop(T.clock)) requestCut(LOOP_START);
      else {
        T.clock = Math.min(LOOP_END, T.clock + dt * rateAt(T.clock));
        if (T.clock >= LOOP_END) requestCut(LOOP_START);
      }
    }
    stepCut();

    // 2. palette → env, uniforms, lights
    publish();

    // 3. shadows: only when the light moved noticeably, the casters changed, or on request
    if (env.frame % SHADOW_SCAN_FRAMES === 0 || shadow.signature === '') {
      const sig = casterSignature();
      if (sig !== shadow.signature) { shadow.signature = sig; shadow.dirty = true; }
    }
    const pad = SOFTNESS.day * pal.day + SOFTNESS.sunset * pal.sunset + SOFTNESS.night * pal.night;
    const visible = pal.keyIntensity > SHADOW_DARK;
    const moved = shadow.dir.angleTo(lightDir) > SHADOW_STEP && time - shadow.last >= SHADOW_MIN_INTERVAL;
    const gust = env.wind ? env.wind.gust || 0 : 0;
    const hz = still() || pal.keyIntensity < SWAY_MIN_KEY ? 0 : swayHz[0] + (swayHz[1] - swayHz[0]) * gust;
    const sway = hz > 0 && time - shadow.last >= 1 / hz;
    if ((visible && (moved || sway)) || shadow.dirty || Math.abs(pad - shadow.pad) > 0.08) {
      fitShadow(lightDir, pad);
      shadow.dir.copy(lightDir);
      shadow.pad = pad;
      shadow.last = time;
      shadow.dirty = false;
      renderer.shadowMap.needsUpdate = true;
    }

    // 4. notify
    if (lastPhase !== env.phase) {
      if (lastPhase !== null) env.emit('phase:changed', { phase: env.phase, previous: lastPhase });
      lastPhase = env.phase;
    }
    if (firstFrame) { emitChanged(true); firstFrame = false; settled = false; }
    else if (T.tween) emitChanged(false, EMIT_EASING_MS);
    else if (settled) { if (emitChanged(false, EMIT_EASING_MS)) settled = false; }
    else if (T.mode === 'auto' && !still()) emitChanged(false, EMIT_AUTO_MS);
  }

  publish(); // modules created after lighting (sky first) start from the right state

  function dispose() {
    offs.forEach((off) => off());
    group.removeFromParent();
    proxy.geometry.dispose();
    proxy.material.dispose();
    if (key.shadow.map) key.shadow.map.dispose();
    if (env.keyLight === key) env.keyLight = null;
  }

  return {
    object: group, update, dispose,
    setClock, setTod, setMode, toggle, clockAt, sample,
    requestShadowUpdate: () => { shadow.dirty = true; },
    key, hemi,
    get cutCount() { return cutCount; },     // + 1 at every jump of the dawn → golden cut (sky.js rebuilds)
    get clock() { return T.clock; },
    get mode() { return T.mode; },
  };
}
