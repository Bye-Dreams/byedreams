// Storytelling objects — the 5 % human trace in the cove
// (docs/ART_BIBLE.md §5): someone who watches, draws and stays the night.
//   telescope   a 19th-century brass refractor (antique lacquer patina) on a mahogany tripod, standing
//               on the rock ledge at the tip of the left shelf (layout.STORY.telescope: at + aimAt;
//               feet planted on the real rock surface)
//   sketchbook  an open, weathered hardback sketchbook (graphite study of the cove + watercolour,
//               fanned and curling pages, ribbon, pencil, pebble) on the flat rock in the lower-right
//               foreground (layout.STORY.sketchbook.at and .yaw; it rests on whatever rock is there, a
//               fallback rock is built only if none is)
//   campfire    a small beach fire: a ring of sunk coralline cobbles around a grey ash bed, a scorched
//               sand disc, six half-burnt sticks pointing into the middle, a driftwood seat log; cold by
//               day, smouldering with a faint, broken wisp of smoke at golden hour, small flames + glowing char
//               seams + embers + a warm flickering firelight from the blue hour, dying back at dawn
//               (layout.CAMPFIRE; the light is a shader term, props/firelight.js — not a PointLight)
//   (no wildlife: the owner removed every animal in v6e — the crab, the boobies / gannets and the dolphins
//   that js/fx/creatures.js used to add here are deleted)
// Only entries with `enabled !== false` are built. No platforms, markers, beacons or glows.
// Indirect light: each object's spot gets the same cone-traced sky visibility the terrain bakes into
// the sand (place.js skyVisibility over env.rockSDF), × per-vertex contact occlusion (materials.js), so
// nothing in the shaded cove reads brighter than the sand or rock it lies on.
//
// Module API (ARCHITECTURE §3): preload(ctx) (main, as soon as the script loads: the stone set download and the
//   paper atlas, off the critical path) · create(ctx) → { object, update(dt, t), dispose(), hotspots, firelight,
//   stats }
//   firelight = { uniforms (props/firelight.js firelightUniforms), at: Vector3 (world) } | null
//   stats = { triangles (objects), calls (most draw calls in one frame), skyVisibility { id: 0..1 }, feet (tripod),
//             loadMs: { assets, atlas, atlasPreloaded, materials, probe, build },
//             firelitMaterials (patched here; main patches the rest of the world) }
//
// env read:    heightAt, rockSDF + the rendered rock / sand meshes (place.js), night / sunset / day,
//              keyDir, keyColor, keyIntensity, skyZenith, skyHorizon, uniforms (uTime, uWind, uKey*,
//              uNight), camera, quality, pointer, activeSection
// env written: uniforms.uFireLightPos / uFireLightColor / uFireLightRange (props/firelight.js; every frame),
//              hotspots — one entry per enabled object that opens a section (ARCHITECTURE §11):
//              { id, section, title, object, proxy (LAYERS.HOTSPOT, never rendered), anchor: Vector3
//                (just above the object, for the UI label), center: Vector3, radius, setHover(on),
//                setActive(on) (no-op: the camera never moves) }
//              telescope → experience, sketchbook → notes (+ the horizon → contact, added to env.hotspots by
//              js/interaction/interaction.js, and the palms → notes, by vegetation.js: v11 pass 4, the
//              main way into Notes). v10: the campfire opens nothing (there is
//              no About section): it is scenery and light only — no hotspot, so no hover label, cursor,
//              click or keyboard stop.
// events handled: hotspot:hover {id|null} → a faint warm catch-light on that object's edges
//                 · quality:changed {quality} → ember count
// events emitted: none
//
// Budget (measured v5d, medium, 1600×900 native, one page load, interleaved show / hide, medians of 8–12
// on the shared iGPU, whose timer noise is ±0.3 ms; A/A null tests 0.02–0.08 ms): 22.4k triangles
// All props meshes ≈ 0.13–0.14 ms of the main pass by day and at golden
// hour (scorch decal ≈ 0.04, smoke wisp within noise); update ≈ 0.03 ms. v6: the firelight is no longer a
// three.js PointLight (which cost every lit fragment on screen ≈ 0.5–0.65 ms even at intensity 0 and, being
// part of every program's key, forced a second variant of all ~30 programs: +2–3.5 s before the first live
// frame in v5d) but a shader term on the materials within its 9 m reach (props/firelight.js): no program
// ever changes with the time of day, by day it is a skipped uniform branch.
// Draw calls: 'atlas' material (telescope + sketchbook, merged) · 'stone' material (ring cobbles
// [+ fallback rock]) · 'char' material (firewood, seat log, charcoal, ash) · the scorch decal = 4
// always; flames · embers · smoke only while the fire burns or smokes → 7 at most. No scene lights of its own.
import * as THREE from 'three';
import { LAYERS } from '../env.js';
import { clamp, smoothstep, damp } from '../lib/util.js';
import { createNoise } from '../lib/noise.js';
import { loadTextureSet, texRes } from '../lib/assets.js';
import { Parts, SLOT_COUNT } from './props/kit.js';
import { createAtlas } from './props/atlas.js';
import { createMaterials } from './props/materials.js';
import { createProbe, skyVisibility } from './props/place.js';
import { buildTelescope } from './props/telescope.js';
import { buildSketchbook } from './props/sketchbook.js';
import { buildCampfire } from './props/campfire.js';
import { createFire } from './props/fire.js';
import { firelightUniforms, patchFirelight, FIRE_RANGE } from './props/firelight.js';

// Which section each object opens (v9: the telescope reveals Experience; Projects stays in the header and the
// overview; the sea horizon → Contact is a screen-space hotspot in js/interaction/interaction.js). An object
// not listed (v10: the campfire) gets no hotspot at all.
// v11 pass 4 (BRIEF_V11 Part G): the exterior palms on the right are the main way into Notes (a hotspot made
// by vegetation.js); the sketchbook keeps opening Notes too (BRIEF_V11 Part A: "its sketchbook also opens
// Notes"; Part G keeps everything else as it was and silences only hotspots of removed sections).
// (owner 2026-11-22, Part P: "the book shouldn't have a Notes interaction" -- the sketchbook is scenery now; the trees open Notes)
const SECTION = { telescope: 'experience' };
const TITLE = { telescope: 'Telescope', sketchbook: 'Sketchbook' };

// Firelight: a ~1800 K flame. Candela (decay 2, cut off at FIRE_RANGE 9 m), hung 0.6 m up in the flames
// (not at the coals) so the sand falls off gently instead of showing a hot disc around the ring (it has
// no shadows: the cobbles would hide the nearest sand). At full night the sand by the fire reaches
// ART_BIBLE's "4 by the fire".
const FIRE_COLOR = new THREE.Color(1.0, 0.5, 0.2);
const FIRE_CD = 1.8, COAL_CD = 0.25;
// The light is switched on above LIGHT_ON cd and off below LIGHT_OFF (hysteresis): ~3 % of the full fire,
// so the switch is invisible; the golden-hour smoulder (≤ 0.04 cd) stays a material glow only. Off, the
// shader term is skipped by a uniform branch (no program change either way).
const LIGHT_ON = 0.08, LIGHT_OFF = 0.05;
const EMBER_GLOW = new THREE.Color(1.5, 0.38, 0.06);          // char seams + coals in the ash at full glow (linear)
const SMOULDER = 0.16;                                          // coal glow at golden hour (a faint glint, no flame)
const SMOKE_DAY = new THREE.Color(0.55, 0.56, 0.58);
// Night fill gain per object (materials.js setFill): the sketchbook lies on cove limestone, whose
// material lifts its moonlit fill ×2.4 at night (rocks-material.js) — the paper takes a little more
// (×3.0) so the pages read as the palest thing on the boulder under the moon (still a matte grey-blue,
// never a glow; with SKY_LIFT below). The camp lies on sand (no gain); the telescope stays a
// silhouette against the night sky.
const NIGHT_FILL = { telescope: 0, sketchbook: 2.0, campfire: 0 };
// Art-directed lift of the sky fill per object: the open pages are the one pale, matte, upward-facing
// surface on the boulder and must read as paper in its shade at golden hour (the traced 0.40 left them
// the same grey-blue as the stone around them). ×1.4 → 0.56.
const SKY_LIFT = { sketchbook: 1.4 };
// v6: at low sun the pages still read as a grey-blue card beside the sun-warmed rock top (v5d golden:
// luma 0.326 vs 0.287), and more sky fill only greys them further. So the pale upward faces get a share
// of the KEY's light at low sun instead (materials.js PAPER_LIFT: matte, × local occlusion, never above a
// lit page): PAPER_KEY × key colour × intensity × lowSun, where lowSun = sunset weight × (1 − night).
// The key colour is taken half desaturated (PAPER_TINT): with the full orange key the pages took the same
// hue as the sunlit rock patches around them and merged again; half of it reads as warm cream paper.
const PAPER_KEY = 0.36, PAPER_TINT = 0.5;

// Where the telescope looks when layout.STORY.telescope has no aimAt (layout.js holds the same point): the
// open sea horizon in the middle of the arch (v6d: azimuth ≈ 3° right of straight out from the tripod, 2.5°
// up from the pivot), between the Faroe island C2 (left, behind the telescope as the camera sees it) and
// headland A (right). Seen from the camera its tube is ~24° out of the line of sight, so it still reads as a
// telescope in silhouette; aimed at C2 (az ≈ −15°) it points almost straight away from the viewer (an
// end-on stub). Compared at 9.8° (v6c) / 3° / −15° in .snaps/v6d-pipeline/tele-compare.png (v6b: 3° / 5° /
// 7.7° / 9.8° in .snaps/v6b-pipeline/c-aim2.png).
const TELESCOPE_AIM = [12, 22, -399];

// How the open sketchbook lies: layout.STORY.sketchbook.yaw (0.75 rad). Compared from the camera at
// 0.4 / 0.75 / 0.95 / −0.43 / 1.14: at 0.75 the book lies diagonally (its open-book shape reads), the
// far page's bow tilts its watercolour toward the viewer and the dark board shows along the near edge.
const SKETCHBOOK_YAW = 0.75; // fallback only
// v5d: on the enlarged boulder the spread read as a 40 × 15 px sliver end-on, so the book is turned a
// further 15° toward the camera (yaw 0.75 → 0.49: ~37° off its long axis instead of ~22°); compared at
// −0.26 / +0.3 / −0.26 + 0.2 m forward, −0.26 reads as an open book at ~90 px. (If the lead folds this
// into layout.STORY.sketchbook.yaw, set BOOK_TURN to 0.)
const BOOK_TURN = -0.26;

// preload(ctx): main calls it as soon as this script has loaded — during the cave's meshing, long before
// create() — so the coral limestone set downloads and decodes, and the paper atlas (~45 ms of canvas
// painting) is painted in an idle slice, off the load's critical path. create() takes both from here (it
// paints the atlas itself if the idle slice has not come yet).
let preloaded = null;
const STONE_SET = 'coral_fort_wall_01';
export function preload(ctx = {}) {
  if (preloaded) return;
  const quality = (ctx.env && ctx.env.quality) || ctx.quality;
  const p = { atlas: null, idle: 0 };
  p.stoneSet = loadTextureSet(STONE_SET, texRes(quality))
    .catch((err) => { console.warn(`[props] ${STONE_SET} unavailable:`, err && err.message); return null; });
  const paint = () => { p.idle = 0; if (!p.atlas && preloaded === p) p.atlas = createAtlas(); };
  p.idle = typeof requestIdleCallback === 'function' ? requestIdleCallback(paint, { timeout: 2000 }) : setTimeout(paint, 500);
  p.cancel = () => { if (!p.idle) return; if (typeof cancelIdleCallback === 'function') cancelIdleCallback(p.idle); else clearTimeout(p.idle); p.idle = 0; };
  preloaded = p;
}

export async function create(ctx) {
  const { renderer, scene, env, layout, progress = () => {} } = ctx;
  const quality = env.quality || ctx.quality || { tier: 'medium', particleScale: 0.7 };
  const STORY = layout.STORY || {};
  const CAMPFIRE = layout.CAMPFIRE || { enabled: false };
  const want = {
    telescope: STORY.telescope && STORY.telescope.enabled !== false,
    sketchbook: STORY.sketchbook && STORY.sketchbook.enabled !== false,
    campfire: CAMPFIRE && CAMPFIRE.enabled !== false && Array.isArray(CAMPFIRE.at),
  };
  const root = new THREE.Group();
  root.name = 'props';

  // ---- assets: the coral limestone set for the stones, the paper atlas
  const loadMs = {};
  let tMark = performance.now();
  const mark = (k) => { const n = performance.now(); loadMs[k] = Math.round(n - tMark); tMark = n; };
  progress(0.05);
  preload(ctx);   // a no-op when main already called it (the usual case)
  const pre = preloaded;
  const stoneSet = await pre.stoneSet;
  progress(0.5);
  mark('assets');
  pre.cancel();
  const { texture: atlasTex, R: atlasR } = pre.atlas || createAtlas();
  loadMs.atlasPreloaded = !!pre.atlas;
  mark('atlas');
  const M = createMaterials({ scene, env, atlas: atlasTex, stoneSet });
  mark('materials');

  // ---- what is under each object (rock / sand built by the cave and terrain modules)
  const regions = [];
  if (want.telescope) { const a = STORY.telescope.at; regions.push({ id: 'telescope', x: a[0], z: a[2], r: 1.0, yLo: a[1] - 1.5, yHi: a[1] + 1.2 }); }
  if (want.sketchbook) { const a = STORY.sketchbook.at; regions.push({ id: 'sketchbook', x: a[0], z: a[2], r: 0.7, yLo: a[1] - 1.5, yHi: a[1] + 0.6 }); }
  if (want.campfire) { const a = CAMPFIRE.at; regions.push({ id: 'campfire', x: a[0], z: a[2], r: 2.2, yLo: -2, yHi: 4 }); }
  const probe = createProbe(scene, env, regions);
  mark('probe');
  progress(0.65);

  const parts = new Parts();
  const B = { env, layout, parts, probe, atlasR, M };
  const recs = [];
  const build = (name, fn) => { try { const r = fn(); if (r) recs.push(r); } catch (err) { console.error(`[props] building ${name} failed:`, err); } };
  if (want.telescope) build('telescope', () => buildTelescope(B, { at: STORY.telescope.at, aimAt: STORY.telescope.aimAt || TELESCOPE_AIM }));
  if (want.sketchbook) build('sketchbook', () => buildSketchbook(B, { ...STORY.sketchbook, yaw: (STORY.sketchbook.yaw ?? SKETCHBOOK_YAW) + BOOK_TURN }));
  let fireRec = null;
  if (want.campfire) build('campfire', () => (fireRec = buildCampfire(B, { at: CAMPFIRE.at })));
  let triangles = parts.triangles;
  root.add(parts.build(M.mats, { name: 'props' }));
  if (fireRec && fireRec.decal) {
    // the scorched sand: drawn after the opaque sand it darkens, casts / receives nothing, not reflected
    const d = fireRec.decal;
    d.castShadow = d.receiveShadow = false;
    d.layers.set(LAYERS.NO_REFLECT);
    root.add(d);
    triangles += d.geometry.index.count / 3;
  }

  // ---- indirect light: the sky visibility of each object's spot (as the terrain bakes it for the sand)
  const skyVis = {};
  for (const rec of recs) {
    const c = rec.center;
    const lift = rec.id === 'telescope' ? 0.2 : rec.id === 'sketchbook' ? 0.25 : 0.15;
    skyVis[rec.id] = +skyVisibility(env, c.x, c.y + lift, c.z).toFixed(3);
    M.setFill(rec.slot, skyVis[rec.id] * (SKY_LIFT[rec.id] || 1), NIGHT_FILL[rec.id] || 0);
  }
  mark('build');
  progress(0.85);

  // ---- the fire: flames / embers / smoke + its light (a shader term on the lit materials in reach)
  let fire = null, fireU = null, firelitMaterials = 0, lightOn = false;
  if (fireRec) {
    fire = createFire(env, { root, fireAt: fireRec.fireAt, emberCount: Math.round(12 * clamp(quality.particleScale ?? 0.7, 0.4, 1)) });
    fireU = firelightUniforms(env);
    fireU.uFireLightPos.value.copy(fireRec.lightAt);
    fireU.uFireLightRange.value = FIRE_RANGE;
    fireU.uFireLightColor.value.setRGB(0, 0, 0);
    // the props' own materials (main patches the other modules' as they are created)
    firelitMaterials = patchFirelight(root, env, { center: fireRec.lightAt });
  }

  let drawables = 0;
  root.traverse((o) => { if ((o.isMesh || o.isPoints) && !o.name.startsWith('hotspot:')) drawables++; });

  // ---- hotspots (env.hotspots): invisible proxies on LAYERS.HOTSPOT, a hover that fades in/out
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const hover = new Array(SLOT_COUNT).fill(0), hoverT = new Array(SLOT_COUNT).fill(0);
  const hotspots = [];
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  for (const rec of recs) {
    if (!SECTION[rec.id]) continue;     // scenery only (the campfire)
    const geo = new THREE.BoxGeometry(...rec.proxy.size);
    const proxy = new THREE.Mesh(geo, proxyMat);
    proxy.name = `hotspot:${rec.id}`;
    proxy.position.copy(rec.proxy.center);
    if (rec.proxy.yaw) proxy.rotation.y = rec.proxy.yaw;
    proxy.layers.set(LAYERS.HOTSPOT);
    proxy.updateMatrixWorld(true);
    root.add(proxy);
    const h = {
      id: rec.id,
      section: SECTION[rec.id],
      title: TITLE[rec.id],
      object: root,
      proxy,
      anchor: rec.anchor.clone(),
      center: rec.center.clone(),
      radius: Math.max(...rec.proxy.size) * 0.5,
      setHover(on) { hoverT[rec.slot] = on ? 1 : 0; },
      setActive() { /* the camera never moves; nothing to show */ },
    };
    hotspots.push(h);
    env.hotspots.push(h);
  }

  // ---- per frame
  const noise = createNoise(19);
  const smokeLit = new THREE.Color(), fireLit = new THREE.Color(), tmp = new THREE.Color();
  const sizeV = new THREE.Vector2();
  const offs = [
    env.on('hotspot:hover', (d) => { const id = d && d.id; for (const rec of recs) hoverT[rec.slot] = rec.id === id ? 1 : 0; }),
    env.on('quality:changed', (d) => {
      const q = (d && d.quality) || env.quality;
      if (q && fire) fire.setEmberCount(Math.round(12 * clamp(q.particleScale ?? 0.7, 0.4, 1)));
    }),
  ];

  function update(dt, t) {
    for (let i = 0; i < hover.length; i++) {
      hover[i] = damp(hover[i], hoverT[i], hoverT[i] > hover[i] ? 8 : 4, dt);
      M.uniforms.uHover.value[i] = hover[i];
    }
    M.uniforms.uRimFloor.value = 0.012 + 0.045 * clamp(1 - (env.night ?? 0));
    const lowSun = clamp(env.sunset ?? 0) * clamp(1 - (env.night ?? 0));
    const kc = env.keyColor, kl = 0.2126 * kc.r + 0.7152 * kc.g + 0.0722 * kc.b;
    M.uniforms.uPaperLift.value.setRGB(kl, kl, kl).lerp(kc, PAPER_TINT).multiplyScalar(PAPER_KEY * lowSun * (env.keyIntensity ?? 1));
    M.update();
    if (!fire) return;

    // fire schedule, continuous in the time-of-day weights (no pops): cold by day, smouldering (a faint
    // glint of coals in the ash, a faint wisp of smoke) through golden hour, flames from the blue
    // hour, dying back at dawn
    const night = clamp(env.night ?? 0), sunset = clamp(env.sunset ?? 0);
    const flame = smoothstep(0.3, 0.85, night);
    const coal = Math.max(smoothstep(0.2, 0.75, night + 0.12 * sunset), SMOULDER * smoothstep(0.15, 0.7, sunset));
    const smoke = clamp(0.5 * smoothstep(0.15, 0.7, sunset) + 0.55 * smoothstep(0.25, 0.9, night));
    const flick = 1 + 0.075 * noise.perlin2(t * 5.3, 0.5) + 0.04 * noise.perlin2(t * 11.7, 3.1) + 0.02 * Math.sin(t * 23.0);

    // smoke colour: lit by the sky (zenith + horizon) and the key light, then dimmed at night
    smokeLit.copy(env.skyZenith).add(env.skyHorizon).multiplyScalar(0.25);
    tmp.copy(env.keyColor).multiplyScalar(0.06 * (env.keyIntensity ?? 1) * Math.max(0, env.keyDir.y + 0.2));
    smokeLit.add(tmp).lerp(SMOKE_DAY, 0.25 * (env.day ?? 1));
    fireLit.copy(FIRE_COLOR).multiplyScalar(0.12 * flame * flick);   // added near the base, falling off with height
    fire.setLevels({ flame, smoke: smoke * 0.85, flicker: flick, smokeLit, fireLit });
    renderer.getDrawingBufferSize(sizeV);
    const cam = env.camera;
    if (cam) fire.uniforms.uPx.value = (sizeV.y * 0.5) / Math.tan(THREE.MathUtils.degToRad((cam.fov || 50) * 0.5));

    M.uniforms.uEmber.value.copy(EMBER_GLOW).multiplyScalar(coal * (0.7 + 0.6 * flame) * (0.85 + 0.3 * (flick - 1) * 4));
    // firelight (props/firelight.js): candela → the shader's light colour; 0 while off (blue hour → dawn on)
    const cd = (FIRE_CD * flame + COAL_CD * coal * (1 - flame)) * flick;
    lightOn = lightOn ? cd > LIGHT_OFF : cd > LIGHT_ON;
    fireU.uFireLightColor.value.copy(FIRE_COLOR).multiplyScalar(lightOn ? cd : 0);
  }

  progress(1);
  return {
    object: root,
    update,
    hotspots,
    firelight: fireU ? { uniforms: fireU, at: fireRec.lightAt.clone() } : null,
    stats: {
      triangles, calls: drawables, skyVisibility: skyVis, loadMs, firelitMaterials,
      // where the tripod's feet were planted (world, m) — for checking them against a reshaped ledge
      feet: (recs.find((r) => r.id === 'telescope') || {}).feet?.map((f) => f.toArray().map((v) => +v.toFixed(3))) || null,
    },
    dispose() {
      offs.forEach((off) => off());
      for (const h of hotspots) { const i = env.hotspots.indexOf(h); if (i >= 0) env.hotspots.splice(i, 1); h.proxy.geometry.dispose(); }
      proxyMat.dispose();
      if (fire) fire.dispose();
      if (fireU) fireU.uFireLightColor.value.setRGB(0, 0, 0);
      root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      M.dispose();
      preloaded = null;   // the atlas texture went with the materials: a new create() paints a new one
      atlasTex.dispose();
      root.removeFromParent();
    },
  };
}
