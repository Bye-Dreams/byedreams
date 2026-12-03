// Shared runtime state + event bus. See ARCHITECTURE.md §3 for field ownership.
// events emitted: section:active {id|null} (env.activeSection changed; see the end of this file)
// v6d: no three.js import. Phones and the list view (js/main.js fallbackMode) load this file, layout.js,
// content.js and the UI only — none of the 3D code. Until main calls initEnv(THREE) (right after its
// dynamic import('three'), before any world module is imported) the vector / colour fields below are plain
// {x, y, z} / {r, g, b} objects with the same numbers (read-only use is safe, e.g. the UI's ink tokens);
// initEnv swaps in the THREE.Vector* / Color instances every module expects, keeping env.uniforms pointing
// at the same objects as the env fields.
import { LIGHT, MAP_BOUNDS, approxBeachHeight } from './layout.js';
import { site } from './content.js';

export const LAYERS = { DEFAULT: 0, NO_REFLECT: 1, HOTSPOT: 2 };

const bus = new EventTarget();
export function emit(name, detail = {}) { bus.dispatchEvent(new CustomEvent(name, { detail })); }
export function on(name, fn) {
  const h = (e) => fn(e.detail, e);
  bus.addEventListener(name, h);
  return () => bus.removeEventListener(name, h);
}

const params = new URLSearchParams(location.search);
const list = (k) => (params.get(k) ? new Set(params.get(k).split(',').map((s) => s.trim()).filter(Boolean)) : null);
const num = (k) => (params.has(k) && params.get(k) !== '' && !Number.isNaN(+params.get(k)) ? +params.get(k) : null);
const cam = params.get('cam') ? params.get('cam').split(',').map(Number) : null;
// ?tod= takes a number (0 … 0.45 golden … 1 the blue-hour anchor; lighting maps it to the clock) or a phase
// name, which pins the cycle clock at that phase's anchor exactly as ?clock= does (an explicit ?clock= wins):
// golden 0.54, blue (blue hour) 0.68, dawn 0.95 (sky-palette.js ANCHORS). v8 has three phases and no daytime:
// the legacy names 'day' → golden and 'night' → blue. flags.tod stays null for a name.
export const TOD_CLOCK = { golden: 0.54, blue: 0.68, dawn: 0.95, day: 0.54, night: 0.68 };
{
  const name = (params.get('tod') || '').trim().toLowerCase().replace(/[-_ ]?hour$/, '');
  if (Object.hasOwn(TOD_CLOCK, name) && !(params.get('clock') || '').trim()) params.set('clock', String(TOD_CLOCK[name]));
}

// v11: the main cove variant — 'painted' (js/world/painted/, owner reference 36) or 'classic' (the v1–v10
// cove). ?cove= wins over site.cove (js/content.js); anything else reads as 'painted'. main.js picks the
// module list from it; posterBase is where that cove's loading posters live (assets/poster/ = classic).
// v11b: 'plate' = the first v11 pass (owner plate 36 composited, js/world/plate/) kept as a third variant: it
// runs as a painted-family cove (env.cove 'painted', env.coveVariant 'plate'; same module list and sound).
// 2026-12-03: 'shore' = "This Way Home" (js/world/shore/, docs/BRIEF_SHORE.md), the home: painted-family too.
const COVES = ['painted', 'classic', 'plate', 'shore'];
const coveVariant = COVES.includes(params.get('cove')) ? params.get('cove') : COVES.includes(site && site.cove) ? site.cove : 'painted';
const cove = coveVariant === 'plate' || coveVariant === 'shore' ? 'painted' : coveVariant;
const v3 = ([x, y, z]) => ({ x, y, z }), rgb = (r, g, b) => ({ r, g, b });
const keyDir = v3(LIGHT.sunDay);
const keyColor = rgb(1.0, 0.93, 0.82);
const fogColor = rgb(0.55, 0.62, 0.66);
const skyZenith = rgb(0.18, 0.36, 0.62);
const skyHorizon = rgb(0.75, 0.8, 0.82);
const hazeColor = rgb(0.9, 0.85, 0.75);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// 'live' | 'still' (lead decision B): a choice saved by the settings UI wins, else the OS preference.
function initialMotion() {
  try {
    const saved = localStorage.getItem('grotto:motion');
    if (saved === 'live' || saved === 'still') return saved;
  } catch { /* storage blocked */ }
  return reducedMotion ? 'still' : 'live';
}

export const env = {
  THREE: null,   // [main] set by initEnv once three.js is loaded (never on the phone / list-view path)
  // ---- clock [main]
  time: 0, dt: 0, frame: 0,
  // ---- config [main]
  params,
  cove,                                                          // v11: 'painted' | 'classic' (above)
  coveVariant,                                                   // v11b: 'painted' | 'classic' | 'plate' | 'shore'
  posterBase: cove === 'classic' ? 'assets/poster/' : coveVariant === 'plate' ? 'assets/poster/plate/' : coveVariant === 'shore' ? 'assets/poster/shore/' : 'assets/poster/painted/',
  flags: {
    debug: params.has('debug'),
    autostart: params.get('autostart') === '1',
    nosound: params.get('nosound') === '1',
    freeze: num('freeze'),
    only: list('only'),
    skip: list('skip'),
    tier: params.get('q'),
    // v11b: the built painted cove is blue hour only (BRIEF_V11 E.2): its clock is pinned at the blue anchor
    // unless ?tod= / ?clock= ask otherwise (?cove=plate keeps the cycle). v11h (the owner, Part I: "for cove, only
    // blue hour system as well, i.e. we will not have a time system"): the classic cove is pinned the same way
    tod: num('tod') ?? ((coveVariant === 'painted' || coveVariant === 'classic') && !(params.get('clock') || '').trim() ? 1 : null),
    cam: cam && cam.length >= 6 && cam.every((n) => Number.isFinite(n)) ? cam : null,
    section: params.get('section'),
    list: params.get('list') === '1',
    poster: params.get('poster') === '1', // render the scene only (no UI) for poster/loading-image capture
    nointro: params.get('nointro') === '1' || !!(cam && cam.length >= 6),
  },
  quality: null,
  renderer: null, scene: null, camera: null,
  reducedMotion,
  // 'live' | 'still' [ui writes it with 'motion:changed' {mode}; main renders a still and stops in 'still']
  motion: initialMotion(),
  isTouch: matchMedia('(pointer: coarse)').matches,
  // ---- time of day [lighting]
  tod: 0, todTarget: 0, day: 1, sunset: 0, night: 0,
  keyDir, keyColor, keyIntensity: 3.0,
  skyZenith, skyHorizon, fogColor, hazeColor, fogDensity: 0.0065, exposure: 1.0,
  keyLight: null,
  // ---- shared uniforms (spread into materials; owners update .value)
  uniforms: {
    uTime: { value: 0 },
    uTod: { value: 0 }, uDay: { value: 1 }, uSunset: { value: 0 }, uNight: { value: 0 },
    uKeyDir: { value: keyDir }, uKeyColor: { value: keyColor }, uKeyIntensity: { value: 3.0 },
    uFogColor: { value: fogColor }, uFogDensity: { value: 0.0065 },
    uSkyZenith: { value: skyZenith }, uSkyHorizon: { value: skyHorizon }, uHazeColor: { value: hazeColor },
    uWave: { value: { x: 0, y: 9, z: 1, w: 0 } },
    uFocus: { value: 0 },
    uWind: { value: { x: 0.215, y: 0.977, z: 0.32, w: 9 } }, // [wind]
  },
  // ---- world queries (replaced by terrain / cave / water)
  heightAt: approxBeachHeight,
  rockSDF: () => 1e3,
  waterHeightAt: () => 0,
  wind: { dir: { x: 0.215, y: 0.977 }, speed: 9, base: 0.32, gust: 0, strength: 0.32, gustAt: () => 0, at: () => 0.32 }, // [wind]
  maps: { bounds: MAP_BOUNDS, terrainHeight: null, rockDist: null },
  // ---- interaction
  pointer: { ndc: { x: 0, y: 0 }, x: 0, y: 0, down: false, overUI: false, inside: false },
  hover: null,
  // the open portfolio section ('experience' | 'projects' | 'notes' | … | null = the cove alone) — written here
  // from the UI router's 'section:changed' {id|null} (below), so it is right whichever modules load
  // (?poster / ?skip=interaction included). Read it (never write it) to keep the scene quiet while a
  // section is open.
  activeSection: null,
  focus: 0,
  hotspots: [],
  camRig: null,
  entered: false,
  introDone: false,
  renderPhase: 'main',
  // ---- v3: user settings [ui] (persisted; 'settings:changed' {settings} on change) and overlay coverage [ui]
  settings: { time: 'auto', sound: false, volumes: { master: 0.5, ambience: 0.7, effects: 0.6 }, quality: 'auto' },   // v11 Part H arrival levels (js/ui/settings.js DEFAULTS)
  atmosphere: null, // [lighting] { color, sunColor, density, heightFalloff, start, maxOpacity } — post applies aerial perspective
  overlay: 0, // 0..1 — how much of the scene the content overlay covers (main throttles rendering)
  held: false, // [main] true while the overlay holds the last frame: nothing renders, updates keep running
               // (wind / water / audio / ui every frame, the rest at 4 Hz) — modules may skip GPU side work
  view: null,  // [camera] the projection per window aspect (js/interaction/camera.js header); 'view:changed'
  // ---- bus
  emit, on,
};

// [main] Called once, with the three.js module namespace, before any module that reads env is imported:
// every vector / colour placeholder above becomes its THREE type (same values), shared by the env field and
// its uniform exactly as before.
export function initEnv(THREE) {
  if (env.THREE) return env;
  env.THREE = THREE;
  const V3 = (o) => new THREE.Vector3(o.x, o.y, o.z), V4 = (o) => new THREE.Vector4(o.x, o.y, o.z, o.w);
  const C = (o) => new THREE.Color(o.r, o.g, o.b);
  env.keyDir = V3(env.keyDir);
  for (const k of ['keyColor', 'fogColor', 'skyZenith', 'skyHorizon', 'hazeColor']) env[k] = C(env[k]);
  const u = env.uniforms;
  u.uKeyDir.value = env.keyDir; u.uKeyColor.value = env.keyColor; u.uFogColor.value = env.fogColor;
  u.uSkyZenith.value = env.skyZenith; u.uSkyHorizon.value = env.skyHorizon; u.uHazeColor.value = env.hazeColor;
  u.uWave.value = V4(u.uWave.value);
  u.uWind.value = V4(u.uWind.value);
  env.wind.dir = new THREE.Vector2(env.wind.dir.x, env.wind.dir.y);
  env.pointer.ndc = new THREE.Vector2(env.pointer.ndc.x, env.pointer.ndc.y);
  return env;
}

// env.activeSection follows the router (js/ui/router.js emits 'section:changed' {id|null} on every open,
// switch and close, deep links included); 'section:active' {id|null} announces each actual change.
on('section:changed', (d) => {
  const id = (d && d.id) || null;
  if (id === env.activeSection) return;
  env.activeSection = id;
  emit('section:active', { id });
});

if (typeof window !== 'undefined') window.__env = env;
