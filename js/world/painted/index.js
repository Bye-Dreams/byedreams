// ─────────────────────────────────────────────────────────────────────────────
//  The painted cove — js/world/painted/index.js (v11b, docs/BRIEF_V11.md Part E.2; contract:
//  docs/AUDIT_V11.md §3a/§3b). OWNER: the cove builder (js/world/painted/**, assets/cove-painted/**,
//  tools/cove_painted_*.py). The ENTRY POINT main.js loads when the cove variant is 'painted' (the default:
//  site.cove in js/content.js; ?cove=classic → the v1–v10 cove; ?cove=plate → the first v11 pass, owner plate
//  36 composited, js/world/plate/).
//
//  WHAT IS HERE: owner reference 36's composition BUILT as a real scene, blue hour only (E.2) — none of the
//  reference's pixels are used:
//    sky.js       the dome, a few stars, the thin crescent moon
//    clouds.js    photographic cumulus and wisps as drifting 2.5D layers, graded to peach crowns / violet bodies
//    ranges.js    the far ranges: three receding ridges with lit spurs, shaded gullies and mist at their feet
//    land.js      the stepped headland and the near cliff (baked height fields, rock photography)
//    sea.js       the beach and the 3D sea: swells that shoal, steepen, break and run up (water-waves.js)
//    rocks.js     scanned boulders on the beach and in the surf, softened and graded
//    tree.js      the windswept tree on the cliff (branches + foliage pads that move in the wind) → Notes
//    overhang.js  the dark rock overhang top left with hanging vines
//    plants.js    pampas plumes, fine grass, tiny flowers (instanced, wind per species)
//    telescope.js the brass telescope on the dark rock at the right → Experience
//    surge.js     the white-water sheet that climbs a surf rock when a crest hits it (+ water-spray.js droplets,
//                 + the foam ring the water draws at the rock's foot)
//    final.js     MSAA target → one grade pass to the canvas
//  Story objects: telescope → experience, tree → notes, horizon → contact.
//
//  ── Interface (what main.js uses; unchanged from the first pass) ───────────────────────────────────
//  export const options = { post: false, view: { position, target, fov } }
//  export function preload(ctx)
//  export async function create(ctx) → { object, update(dt, t), render(dt), ready?, hotspots, poster: { ready() },
//                                        debug(), dispose() }
//  Inputs read: env.time (frozen under ?freeze), env.quality.tier, env.view, env.motion / reducedMotion,
//  env.held. NOT read: env.gradeW / env.phase (blue hour only: the clock never regrades this cove).
//  Published: env.uniforms.uWave / uWaveCycle (the surf clock, as the classic water) and 'wave:break'
//  { position, strength, kind: 'shore' | 'rock' } for the sound.
//  Hotspot format: see docs/AUDIT_V11.md §3b ({ id, section, title, object, proxy, screen(), cue, anchor,
//  center, radius, setHover(on), setActive(on) }).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { VIEW, project, toWorld, atDistance, TREE, TELESCOPE, FW, FH } from './layout.js';
import { swellClock, crestStrength, SURF, swashCurve } from '../water-waves.js';
import { createSky } from './sky.js';
import { createLand } from './land.js';
import { createSea } from './sea.js';
import { createFinal } from './final.js';
import { createPlants } from './plants.js';
import { createClouds } from './clouds.js';
import { createRocks } from './rocks.js';
import { createTree, PINE, bushSpecs } from './tree.js';
import { createOverhang } from './overhang.js';
import { createTelescope } from './telescope.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSpray } from '../water-spray.js';
import { createSurge } from './surge.js';
import { createRanges } from './ranges.js';

const DIR = 'assets/cove-painted/';

export const STORY = [
  { id: 'telescope', section: 'experience', title: 'Telescope' },
  { id: 'tree', section: 'notes', title: 'Tree' },
  { id: 'horizon', section: 'contact', title: 'Horizon', cue: 'horizon' },
];

export const options = { post: false, view: VIEW };

const texLoader = new THREE.TextureLoader();
const texCache = new Map();
function tex(url, { srgb = false, repeat = true, mips = true } = {}) {
  const key = url + (srgb ? '|s' : '');
  if (!texCache.has(key)) {
    texCache.set(key, new Promise((resolve, reject) => texLoader.load(url, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = mips;
      t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.anisotropy = 4;
      resolve(t);
    }, undefined, reject)));
  }
  return texCache.get(key);
}

let metaPromise = null;
const landMeta = () => (metaPromise ||= fetch(DIR + 'land.json').then((r) => r.json()));

export function preload() {
  landMeta().catch(() => null);
  tex('assets/tex/cliff_side/diff_1k.jpg', { srgb: true }).catch(() => null);
  tex('assets/tex/coast_sand_01/diff_1k.jpg', { srgb: true }).catch(() => null);
}

export async function create(ctx) {
  const { env, renderer, camera, scene } = ctx;
  const tier = (env.quality && env.quality.tier) || 'medium';
  const object = new THREE.Group();
  object.name = 'painted cove';
  // the far range (to ~9 km), the sea to its horizon and the clouds (9 km) need a deeper view than the classic cove
  camera.far = 40000;
  camera.updateProjectionMatrix();

  const teleFallback = toWorld(TELESCOPE.x, TELESCOPE.y, 0) || [8, 0, -20];
  const final = createFinal(THREE, renderer, { samples: tier === 'low' ? 0 : tier === 'high' ? 4 : 2 });   // medium: 2x MSAA (headroom)
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
  blank.needsUpdate = true;

  const [meta, rock, sand] = await Promise.all([
    landMeta(),
    tex('assets/tex/cliff_side/diff_1k.jpg', { srgb: true }),
    tex('assets/tex/coast_sand_01/diff_1k.jpg', { srgb: true }),
  ]);
  rock.colorSpace = THREE.SRGBColorSpace;

  const sky = createSky(THREE);
  object.add(sky.mesh);

  const parts = { sky };
  const tryPart = async (name, fn) => {
    try { parts[name] = await fn(); return parts[name]; } catch (err) { console.error(`[painted] ${name} failed — the cove runs without it:`, err); return null; }
  };
  await tryPart('ranges', async () => { const r = createRanges(THREE); object.add(r.group); return r; });
  await Promise.all([
    tryPart('land', async () => { const l = await createLand(THREE, { rock, step: { far: 2, mid: tier === 'high' ? 1 : 2, near: tier === 'high' ? 1 : 2 } }); object.add(l.group); return l; }),
    tryPart('sea', async () => { const s = await createSea(THREE, { sand, cloudRefl: blank, meta, tier }); object.add(s.group); return s; }),
    tryPart('clouds', async () => { const c = await createClouds(THREE); object.add(c.group); return c; }),
    tryPart('rocks', async () => {
      const gl = new GLTFLoader();
      const r = await createRocks(THREE, { layout: meta.rocks || [], loadGLTF: (u) => gl.loadAsync(u) });
      object.add(r.group); return r;
    }),
  ]);
  // the clouds seen in the water: rendered alone (layer 1) into a small target the water samples mirrored
  const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  if (parts.sea) parts.sea.setCloudRefl(reflRT.texture);
  await tryPart('trees', async () => {
    const atlas = await tex(DIR + 'foliage.webp', { srgb: true, repeat: false });
    const groundAt = parts.land ? (x, d) => parts.land.heightAt('near', x, d) : null;
    const list = [createTree(THREE, { atlas, spec: PINE, groundAt }), ...bushSpecs().map((spec) => createTree(THREE, { atlas, spec, groundAt: spec.d < 200 ? groundAt : null }))];
    for (const t of list) object.add(t.group);
    return { list, pine: list[0], update(t, h) { list[0].update(t, h); for (let i = 1; i < list.length; i++) list[i].update(t, 0); }, dispose() { list.forEach((x) => x.dispose()); } };
  });
  await tryPart('overhang', async () => {
    const [relief, ometa, atlas] = await Promise.all([
      tex(DIR + 'overhang.webp', { repeat: false }), fetch(DIR + 'overhang.json').then((r) => r.json()), tex(DIR + 'foliage.webp', { srgb: true, repeat: false }),
    ]);
    const o = createOverhang(THREE, { relief, rock, atlas, meta: ometa, quality: tier });
    object.add(o.group); return o;
  });
  await tryPart('telescope', async () => {
    const r = parts.rocks && parts.rocks.rocks.find((x) => x.id === 'tele');
    // well inside the rock's top (toward the viewer): all three feet on stone, none perched on the far rim
    let base = r ? [r.x - 0.3, r.top + 0.2, r.z + 0.55] : [teleFallback[0], 1.0, teleFallback[2]];
    if (r) {
      // stand on the rock's real top surface there (not on its bounding height: no stilts)
      r.mesh.updateMatrixWorld(true);
      // the flattest, highest part of the boulder's crown (legs splay evenly instead of reaching down its flanks)
      const rc = new THREE.Raycaster();
      let best = null;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const x = r.x + i * r.width * 0.06, z = r.z + j * r.width * 0.06;
        rc.set(new THREE.Vector3(x, r.top + 5, z), new THREE.Vector3(0, -1, 0));
        const hit = rc.intersectObject(r.mesh, false)[0];
        if (hit && (!best || hit.point.y > best[1] + 0.02 * (Math.abs(i) + Math.abs(j)))) best = [x, hit.point.y, z];
      }
      if (best) base = best;
    }
    const tl = createTelescope(THREE, { at: base, aimAt: [base[0] + 40, base[1] + 14, base[2] - 26], rock: r ? r.mesh : null });
    object.add(tl.group); return tl;
  });
  // grass in the rock's cracks at the telescope's feet
  const footTufts = parts.telescope ? parts.telescope.feet.map((f) => [f.x, f.y, f.z]) : [];
  if (parts.sea) await tryPart('plants', async () => { const p = createPlants(THREE, { groundAt: parts.sea.heightAt, quality: tier, footTufts }); object.add(p.group); return p; });

  // ---- spray where a breaking crest meets a rock in the surf (water-spray.js: droplet fans and a faint veil)
  let spray = null;
  const surfRocks = [];
  try {
    if (parts.rocks && parts.sea && env.uniforms.uKeyDir) {
      spray = createSpray(env, tier === 'low' ? 600 : 1400);
      spray.points.layers.set(0);
      // at blue hour the classic sky uniforms make the burst a near-invisible ghost: light it like this cove's foam
      // (the sky-lit lavender white of the breakers, never brighter than them)
      const su = spray.points.material.uniforms;
      su.uSkyZenith = { value: new THREE.Color(0.36, 0.38, 0.62) };
      su.uSkyHorizon = { value: new THREE.Color(0.55, 0.5, 0.72) };
      spray.points.renderOrder = 15;
      object.add(spray.points);
      for (const r of parts.rocks.rocks) {
        if (!r.surf || r.width < 4.5) continue;          // only the rocks big enough to throw a visible burst
        const d = -r.z;
        surfRocks.push({ r, tau: parts.sea.tauAt(r.x, d + r.width * 0.3), last: null, at: [r.x, Math.max(0.2, r.top * 0.55), r.z - r.width * 0.25] });
      }
    }
  } catch (err) { console.error('[painted] spray failed — the cove runs without it:', err); spray = null; }
  // the white-water sheet that climbs each surf rock when a crest hits it, and the foam ring at its foot
  let surge = null;
  try {
    if (surfRocks.length) {
      surge = createSurge(THREE, surfRocks.map((s) => s.r));
      object.add(surge.group);
      parts.sea.setRockWash(surge.wash());
    }
  } catch (err) { console.error('[painted] surge failed — the cove runs without it:', err); surge = null; }
  const rockClk = {};
  let lastRockSound = -1e9;
  // bursts wait in a queue: each rock answers its crest after its own small delay, some crests only wash it,
  // and two bursts are never closer than ~0.8 s (no rocks spouting in unison)
  const pending = [];
  let lastBurst = -1e9;
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

  // ---- story objects
  const tmp = new THREE.Vector3();
  const screenOf = (p) => {
    tmp.set(p[0], p[1], p[2]).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * innerWidth, y: (0.5 - tmp.y * 0.5) * innerHeight };
  };
  const pxScale = () => innerHeight / FH * (camera.fov ? Math.tan((VIEW.fov / 2) * Math.PI / 180) / Math.tan((camera.fov / 2) * Math.PI / 180) : 1);
  const treeCrown = atDistance(TREE.crown[0], TREE.crown[1], 104);
  const treeBase = atDistance(TREE.base[0], TREE.base[1], 104);
  const teleAt = toWorld(TELESCOPE.x, TELESCOPE.y, 0) || [8, 0, -20];
  const horizonAt = atDistance(1170, 557, 6000);   // open sea right of the range: the word's leader crosses no land
  // the Notes word rises from the crown's open right side (clear sky between the vines), not among the leaves
  const treeLabelAt = atDistance(522, 292, 104);
  const hover = { tree: 0, treeTarget: 0 };
  const defs = {
    telescope: { at: [teleAt[0], 1.6, teleAt[2]], box: [26, 40], anchor: [teleAt[0], 2.6, teleAt[2]] },
    tree: { at: treeCrown, box: [150, 75], anchor: treeLabelAt },
    horizon: { at: horizonAt, box: [90, 16], anchor: horizonAt },
  };
  const hotspots = STORY.map((s) => {
    const d = defs[s.id];
    const hs = {
      id: s.id, section: s.section, title: s.title, object: null, proxy: null,
      anchor: new THREE.Vector3(...d.anchor), center: new THREE.Vector3(...d.at), radius: 1,
      screen() {
        if (s.id === 'telescope' && parts.telescope) {
          const b = parts.telescope.box(camera);
          return { x: b.x + b.w * 0.5, y: b.y + b.h * 0.52, hw: b.w * 0.4, hh: b.h * 0.45 };
        }
        const p = screenOf(d.at), k = pxScale();
        return { x: p.x, y: p.y, hw: d.box[0] * k, hh: Math.max(9, d.box[1] * k) };
      },
      setHover(on) { if (s.id === 'tree') hover.treeTarget = on ? 1 : 0; if (s.id === 'telescope' && parts.telescope) parts.telescope.setHover(on); },
      setActive() {},
    };
    if (s.cue) hs.cue = s.cue;
    return hs;
  });
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  for (const h of hotspots) if (!env.hotspots.some((x) => x && x.id === h.id)) env.hotspots.push(h);

  // ---- sizes
  const size = new THREE.Vector2();
  let pxScale1 = 965;
  function resize() {
    renderer.getDrawingBufferSize(size);
    final.resize(size.x, size.y);
    pxScale1 = size.y / (2 * Math.tan((camera.fov / 2) * Math.PI / 180));
    if (parts.sea) parts.sea.setView(size.x, size.y, env.view && env.view.horizonY);
    reflRT.setSize(Math.max(4, Math.round(size.x / 3)), Math.max(4, Math.round(size.y / 3)));
  }
  resize();
  const offs = [env.on('resize', resize), env.on('view:changed', resize)];

  // ---- the surf clock (shared with the sound, as the classic water publishes it)
  if (!env.uniforms.uWave) env.uniforms.uWave = { value: new THREE.Vector4(0, SURF.period, 0.7, 0) };
  if (!env.uniforms.uWaveCycle) env.uniforms.uWaveCycle = { value: 0 };
  const clk = {};
  const wave = new THREE.Vector4();
  const wet = new THREE.Vector4(0, 9, 0, 0);
  let lastCycle = null, prevPeak = 0;
  const shorePoint = toWorld(1000, 670, 0) || [0, 0, -35];

  let heldT = null;
  function update(dt, tIn) {
    const still = env.motion === 'still' || (env.motion == null && env.reducedMotion);
    if (!still || heldT === null) heldT = tIn;
    const t = heldT;
    dt = still ? 0 : Math.max(0, dt || 0);
    hover.tree += (hover.treeTarget - hover.tree) * (1 - Math.exp(-dt / (hover.treeTarget ? 0.45 : 0.9)));

    swellClock(t, clk);
    const phase = clk.phi - clk.n, S = crestStrength(clk.n);
    const level = SURF.runup * S * swashCurve(phase);
    wave.set(phase, clk.period, S, level);
    env.uniforms.uWave.value.copy(wave);
    env.uniforms.uWaveCycle.value = clk.n;
    // the wet line: this cycle's peak run-up (reached at phase 0.22) and the previous one, drying after
    const peak = SURF.runup * S;
    if (lastCycle !== null && clk.n !== lastCycle) {
      prevPeak = SURF.runup * crestStrength(lastCycle);
      if (!still && env.emit) env.emit('wave:break', { position: new THREE.Vector3(...shorePoint), strength: S, kind: 'shore' });
    }
    lastCycle = clk.n;
    const sincePeak = Math.max(0, (phase - 0.22) * clk.period);
    wet.set(phase < 0.22 ? Math.max(level, prevPeak * 0.6) : peak, phase < 0.22 ? 3 + phase * clk.period : sincePeak, prevPeak, 0);

    // the rocks: when this cycle's crest reaches a surf rock (its own travel time), a burst sized by the crest's
    // strength and the rock's exposure; small crests only wash around it (no spray, no sound)
    if (spray && !still) {
      surfRocks.forEach((sr, si) => {
        swellClock(t + sr.tau, rockClk);
        const n = Math.floor(rockClk.phi + 0.15);
        if (sr.last !== null && n !== sr.last) {
          const S = crestStrength(n) * (0.75 + 0.5 * Math.abs(Math.sin(n * 12.9898 + sr.r.x)));
          if (S > 0.74 && hash(n, si + 1) > 0.3) {
            const k = Math.min(1, (S - 0.6) / 0.5) * Math.min(1.2, sr.r.width / 5);
            pending.push({ si, sr, k, at: t + 0.15 + 1.1 * hash(si + 3, n) });
          }
        }
        sr.last = n;
      });
      pending.sort((a, b) => a.at - b.at);
      while (pending.length && pending[0].at <= t) {
        const p = pending.shift();
        if (t - lastBurst < 0.8) { p.at = lastBurst + 0.8 + 0.5 * hash(p.si, p.at); pending.push(p); break; }
        if (t - p.at > 4) continue;                                  // stale (the clock jumped)
        lastBurst = t;
        spray.burst(p.sr.at, 0.5 + 0.6 * p.k, Math.round(90 + 320 * p.k), [0.15, 0.95]);
        if (surge) surge.hit(p.si, t, 0.45 + 0.6 * p.k);
        // the sound hears one burst at a time
        if (env.emit && t - lastRockSound > 3.5) { lastRockSound = t; env.emit('wave:break', { position: new THREE.Vector3(...p.sr.at), strength: p.k, kind: 'rock' }); }
      }
      if (surge) parts.sea.setRockWash(surge.wash());
    }
    if (surge) surge.update(t);
    sky.update(t);
    if (parts.sea) parts.sea.update(t, wave, clk.n, wet);
    if (parts.land) parts.land.setTime(t);
    if (parts.plants) parts.plants.update(t, pxScale1);
    if (parts.clouds) parts.clouds.update(t);
    if (parts.trees) parts.trees.update(t, hover.tree);
    if (parts.overhang) parts.overhang.update(t);
    if (parts.telescope) parts.telescope.update(dt);
    if (parts.rocks) parts.rocks.update(level, Math.max(wet.x, 0.25));
  }

  function render() {
    if (parts.clouds && parts.sea) {
      renderer.setRenderTarget(reflRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      camera.layers.set(1);
      renderer.render(scene, camera);
      camera.layers.set(0);
    }
    if (spray) spray.update(renderer, camera);
    renderer.setRenderTarget(final.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    final.render();
  }

  return {
    object, hotspots, update, render,
    poster: { ready: () => true },
    debug: () => ({ wave: wave.toArray(), wet: wet.toArray(), hover: hover.tree, parts: Object.keys(parts) }),
    parts, spray: () => spray, surfRocks: () => surfRocks, surge: () => surge,
    dispose() {
      offs.forEach((off) => off && off());
      for (const h of hotspots) { const i = env.hotspots.indexOf(h); if (i >= 0) env.hotspots.splice(i, 1); }
      for (const p of Object.values(parts)) if (p && p.dispose) p.dispose();
      if (spray) spray.dispose();
      final.dispose();
    },
  };
}
