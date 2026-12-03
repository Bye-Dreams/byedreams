/**
 * Water — the cove's sea: the inner bay, the reef edge, the open sea to the horizon, the shoreline.
 *
 * Parts:
 *   water-maps.js    seabed + swell travel time (eikonal on the bathymetry) + rock distance, foam texture,
 *                    the distant rock at the sea surface (stacks, H1; built over the first ~second)
 *   water-waves.js   the wave model (shore swell on a warped, non-metronomic clock, that refracts and
 *                    breaks; wind waves; swash), CPU + GLSL
 *   water-fft.js     wind chop: two 64² Tessendorf FFT cascades evolved in a Web Worker (normals only)
 *   water-mesh.js    surface mesh fitted to the fixed view (polar sector, uniform on screen)
 *   water-passes.js  band-limited planar reflection + below-water (refraction) pass, 7.5 Hz each on medium
 *   water-shader.js  the surface shader (wave-smeared reflection with broken column edges, Beer-Lambert,
 *                    Fresnel, stochastic world-anchored glints, caustics, foam, the thin broken surf line at
 *                    the distant rock's feet)
 *   water-spray.js   occasional small splashes (14–32 s apart) where set waves wash into rock in the frame
 *
 * API (returned from create):
 *   object                      THREE.Group (surface + spray); main adds it to the scene
 *   update(dt, t)               per frame: surf cycle → uWave, chop FFT, side renders, events
 *   heightAt(x, z) → y          same function as env.waterHeightAt (matches the vertex shader)
 *   ripple(x, z, strength = 1)  start a click ripple (what 'water:click' does)
 *   mesh                        the surface mesh
 *   passes                      the side renders (reflection / refraction textures, band)
 *   spray                       the spray system: spray.burst([x, y, z], strength 0..1, count, dir?)
 *   stats() → object            triangles, render-target sizes, band, last frame's pass work
 *   dispose()
 *
 * env read:    time, frame, quality (tier, reflectionScale; 'quality:changed'), camera, view.shift (lens
 *              shift, optional), outputSize, keyLight (shadow map + matrix), wind.dir, maps.terrainHeight
 *              (terrain) / heightAt, maps.rockDist (cave), rockSDF (cave: the distant rock) — all
 *              optional: the ART_BIBLE seabed profile and "no rock" stand in, and the fields are
 *              rebuilt when a sibling's map appears or changes (.version);
 *              uniforms uTime, uKeyDir, uKeyColor, uKeyIntensity, uSkyZenith, uSkyHorizon, uNight, uWind;
 *              getModule('sky').mesh (optional: the dome is left out of the refraction pass).
 * env written: waterHeightAt; uniforms.uWave = (surf phase 0..1, this cycle's duration s, cycle strength
 *              0.4..1, swash level m) and uniforms.uWaveCycle (the cycle index n) — the swell clock is
 *              warped (each wave lasts 6.6–9.8 s, see water-waves.js): uWave.y changes at every wrap and
 *              floor(uTime / uWave.y) is not the cycle; uniforms.uWavePrev (v11n) = (the previous wave's
 *              strength, its duration s, this cycle's index n, 0) for the sand's swash film, whose level sums
 *              the current and the previous swash event (water-waves.js swashAt);
 *              renderPhase = 'reflection' during the side renders.
 * events handled: 'water:click' {point} (a packet of ripple rings), 'resize', 'view:changed',
 *              'quality:changed'.
 * events emitted: 'wave:break' {position:[x,y,z], strength} — the shore break once per surf cycle, on the
 *              frame uWave.x wraps (0.2–0.45, on the beach in front of the camera, kind 'shore') and,
 *              occasionally, a set wave washing into rock at one of up to SPRAY_SITES visible waterline sites
 *              (the telescope rock, the arch's legs; ≈ 0.2–1, with a splash; one every 14–32 s, drawn anew
 *              after each; kind 'rock'; none if the cave's rock map shows no rock at the water) — both on the
 *              same warped clock as the drawn crests.
 *              v7 also writes uniforms.uRockWet (x: wet line above the sea, m, rising with each crest's surge;
 *              y: last splash wetness 0..1, decaying ~8 s; zw: its x, z) for the rock material (optional).
 * Dev: ?waterdebug=n shows one shader term (list in water-shader.js); passes.cameras for culling checks.
 * Cost (medium, day, poster): surface ≈ 1.4 ms in the scene pass at a native 1600×900 render (v5d, dev desktop
 *      GPU: show / hide and v5c-shader / current interleaved in one load, lower quartile of 14 rounds, two loads:
 *      1.36–1.45 ms vs the v5c shader's 1.40–1.45 — the v5c verify's 1.8 ms was a shared GPU), side passes
 *      ≈ 0.5–0.6 ms
 *      per frame; main-thread CPU ≈ 0.4–0.5 ms (side-render submission; the FFT runs in a worker; the
 *      distant-rock field ≤ 1.5 ms per frame during its first ~second).
 * No fog (post applies aerial perspective), no emission, no bioluminescence.
 */
import * as THREE from 'three';
import { WATER_LEVEL } from '../layout.js';
import { clamp } from '../lib/util.js';
import { SeaField, GRID, gridOutside, buildFoamTexture, buildGlintTexture, FarRockField } from './water-maps.js';
import { SURF, windWaves, createWaveField, surfState, crestStrength, swellClock, crestTime } from './water-waves.js';
import { createChop } from './water-fft.js';
import { createPaletteSample, samplePalette } from './sky-palette.js';
import { buildSectorGrid } from './water-mesh.js';
import { createPasses } from './water-passes.js';
import { waterVertexShader, waterFragmentShader, RIPPLE_SLOTS } from './water-shader.js';
import { createSpray } from './water-spray.js';

const SPRAY_CAPACITY = 500;     // particles at particleScale 1
const SPRAY_GAP = [14, 32];     // s between two rock bursts: drawn anew after each one (v7: occasional, varied)
const SPRAY_SITES = 5;          // rock waterline sites in the frame where a set wave may burst
const MESH = {
  high: { rowStep: 0.0032, colStep: 0.006 },
  medium: { rowStep: 0.0042, colStep: 0.0078 },
  low: { rowStep: 0.0065, colStep: 0.012 },
};

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector2();
const discCap = new THREE.Color();
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

/** Screen y (0 top … 1 bottom) of a world point, or null when behind the camera / off to the side. */
function screenY(camera, x, y, z, xMargin = 1.15) {
  tmp.set(x, y, z).project(camera);
  if (tmp.z > 1 || tmp.z < -1 || Math.abs(tmp.x) > xMargin) return null;
  return 0.5 - 0.5 * tmp.y;
}

export async function create(ctx) {
  const { renderer, scene, camera, env } = ctx;
  const quality = env.quality || { tier: 'medium', particleScale: 1 };
  const tierOf = () => (env.quality && env.quality.tier) || 'medium';

  // ---- sea field (seabed, swell travel time, rock) — rebuilt when a sibling's map changes
  const sea = new SeaField();
  sea.sync(env);
  ctx.progress(0.35);

  const windDir = env.wind && env.wind.dir ? [env.wind.dir.x, env.wind.dir.y] : [0.215, 0.977];
  const waves = windWaves(windDir);
  const field = createWaveField(sea, waves, gridOutside, () => camera.position);
  const heightAt = (x, z) => WATER_LEVEL + field.heightAt(x, z, env.time);
  env.waterHeightAt = heightAt;
  const surf = surfState(env.time);
  env.uniforms.uWave.value.set(surf.phase, surf.period, surf.strength, surf.level);
  if (!env.uniforms.uWaveCycle) env.uniforms.uWaveCycle = { value: 0 };
  env.uniforms.uWaveCycle.value = surf.cycle;
  // v11n: the previous wave (strength, duration s) and this cycle's index, for the sand's swash film
  // (terrain-material.js: the last backwash keeps drying through the next uprush; the swash events overlap)
  if (!env.uniforms.uWavePrev) env.uniforms.uWavePrev = { value: new THREE.Vector4(0.7, SURF.period, 0, 0) };
  const setPrev = () => env.uniforms.uWavePrev.value.set(surf.prevStrength, crestTime(surf.cycle) - crestTime(surf.cycle - 1), surf.cycle, 0);
  setPrev();

  const chop = createChop({ windDir });
  const foamTex = buildFoamTexture(renderer);
  const glintTex = buildGlintTexture();
  ctx.progress(0.6);

  // ---- surface mesh (fitted to the view at load; rebuilt if a wider aspect needs more azimuth)
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const blankDepth = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blankDepth.needsUpdate = true;
  const ripples = Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, -1e4, 0));
  const U = env.uniforms;
  const far = new FarRockField();
  if (!U.uExposure) U.uExposure = { value: 1 };   // (lighting.js shares the same object and writes it per frame)
  const uniforms = {
    uTime: U.uTime, uWave: U.uWave, uWaveCycle: U.uWaveCycle, uKeyDir: U.uKeyDir, uKeyColor: U.uKeyColor, uKeyIntensity: U.uKeyIntensity,
    uSkyZenith: U.uSkyZenith, uSkyHorizon: U.uSkyHorizon, uNight: U.uNight, uWind: U.uWind, uExposure: U.uExposure,
    uBed: { value: sea.bedTexture }, uRock: { value: sea.rockTexture },
    uChop: { value: chop.texture },
    uChopRot: { value: new THREE.Vector4(Math.cos(chop.angles[0]), Math.sin(chop.angles[0]), Math.cos(chop.angles[1]), Math.sin(chop.angles[1])) },
    uChopInvTile: { value: new THREE.Vector2(1 / chop.tiles[0], 1 / chop.tiles[1]) },
    uChopRange: { value: new THREE.Vector2(chop.ranges[0], chop.ranges[1]) },
    uChopRms: { value: new THREE.Vector2(chop.rms[0], chop.rms[1]) },
    uFoam: { value: foamTex }, uCausticGain: { value: foamTex.userData.causticGain || 4 },
    uReflTex: { value: blank }, uReflMatrix: { value: new THREE.Matrix4() }, uReflInfo: { value: new THREE.Vector4(1, 1, 1, 1) }, uPxAngle: { value: 0.001 },
    uRefrTex: { value: blank }, uRefrDepth: { value: blankDepth }, uRefrMatrix: { value: new THREE.Matrix4() },
    uRefrInv: { value: new THREE.Matrix4() },
    uShadowMap: { value: blank }, uShadowMatrix: { value: new THREE.Matrix4() },
    uShadowTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }, uShadowOn: { value: 0 },
    uRipples: { value: ripples },
    uGlintTex: { value: glintTex }, uGlint: { value: new THREE.Vector4(1, 1, 0, 0) },   // x: set in fitView; y: glint gain (update)
    uFarRock: { value: blank }, uFarOn: { value: 0 },
    uSplash: { value: new THREE.Vector4(0, 0, -1e4, 0) },   // the last rock splash (x, z, start, strength): its foam
    uFarBox: { value: new THREE.Vector4(far.box.minX, far.box.minZ, 1 / (far.box.maxX - far.box.minX), 1 / (far.box.maxZ - far.box.minZ)) },
    uDebug: { value: Number(env.params && env.params.get('waterdebug')) || 0 },   // dev views, see the shader
  };
  const material = new THREE.ShaderMaterial({
    name: 'WaterSurface',
    uniforms,
    vertexShader: waterVertexShader(waves),
    fragmentShader: waterFragmentShader(waves, { refraction: false, reflection: false }),
    transparent: true,        // premultiplied: the sheet's edge (and, on low, the shallows) show the real sand
    premultipliedAlpha: true,
    depthWrite: true,
  });
  let shaderKey = 'none';

  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'water';
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;    // first among the transparent objects
  mesh.matrixAutoUpdate = false;
  let meshKey = '';

  const spray = createSpray(env, Math.round(SPRAY_CAPACITY * Math.max(0.2, quality.particleScale || 1)));
  const group = new THREE.Group();
  group.name = 'water-root';
  group.add(mesh, spray.points);

  // the sky dome adds nothing below the water (the refraction only reads seabed and rock): left out there
  const skyDome = () => { const sky = ctx.getModule ? ctx.getModule('sky') : null; return sky && sky.mesh ? [sky.mesh] : []; };
  const passes = createPasses({ renderer, scene, camera, env, hide: [group], hideBelow: skyDome });

  // ---- view fitting: the screen band where water can appear, and the nearest water
  let nearest = { dist: 12, point: [-2, 0, 3] };
  function findNearestWater() {
    camera.updateMatrixWorld();
    const cx = camera.position.x, cz = camera.position.z;
    let best = Infinity, bp = null, bottom = 0;
    sea.forEachCell((k, x, z) => {
      const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
      if (d2 > 60 * 60 || sea.bed[k] > SURF.runup * 1.25 + 0.05) return;
      const y = screenY(camera, x, 0, z);
      if (y === null) return;
      bottom = Math.max(bottom, y);
      if (d2 < best && sea.bed[k] > -0.15) { best = d2; bp = [x, 0, z]; }
    });
    if (bp) nearest = { dist: Math.sqrt(best), point: bp };
    return bottom;
  }

  function fitView() {
    camera.updateMatrixWorld();
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const fx = fwd.x, fz = fwd.z, fl = Math.hypot(fx, fz) || 1;
    const far = camera.far * 0.9;   // a point on the sea right at the far plane ≈ the horizon
    const yH = screenY(camera, camera.position.x + (fx / fl) * far, WATER_LEVEL, camera.position.z + (fz / fl) * far, 10);
    // the band starts a hair above the horizon (the farthest water row is ~1 px below it)
    const top = yH === null ? 0.4 : yH - 0.004;
    const bottom = Math.min(1, Math.max(top + 0.08, findNearestWater() + 0.03));
    passes.setBand(top, bottom);
    const [b0, b1] = passes.band, bandH = b1 - b0;
    // reflection uv per radian (vertical, horizontal) for the wave smear, and the horizon's row
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const horizonUV = yH === null ? 1 : clamp(1 - (yH - b0) / bandH, 0, 1);
    uniforms.uReflInfo.value.set(1 / bandH, 1 / (bandH * 2 * tanV), 1 / (2 * tanV * camera.aspect), horizonUV);
    uniforms.uPxAngle.value = (2 * tanV) / Math.max(1, renderer.getDrawingBufferSize(tmp2).y);
    // glint noise: one texel per OUTPUT pixel on the view plane, whatever the render scale (so the glints
    // do not change when the adaptive controller rescales the scene)
    const outH = (env.outputSize && env.outputSize.y) || renderer.domElement.height || 900;
    uniforms.uGlint.value.x = outH / (2 * tanV) / glintTex.image.width;

    // the mesh: azimuth span of the frame (+ margin, + any horizontal lens shift of the camera module),
    // rows from the nearest water to the far plane
    const tier = tierOf();
    const shiftX = env.view && Array.isArray(env.view.shift) ? Math.abs(env.view.shift[0]) || 0 : 0;
    const half = Math.max(0.8, Math.atan(tanV * camera.aspect * (1 + shiftX))) + 0.14;
    const yaw = Math.atan2(fx, -fz);
    const eye = camera.position;
    const rMin = Math.max(3, nearest.dist - 4);
    const rMax = Math.min(2400, camera.far * 0.97);
    const key = [tier, half.toFixed(2), yaw.toFixed(3), eye.x.toFixed(1), eye.y.toFixed(1), eye.z.toFixed(1), rMin.toFixed(1), rMax].join('|');
    if (key === meshKey) return;
    meshKey = key;
    const s = MESH[tier] || MESH.medium;
    const old = mesh.geometry;
    mesh.geometry = buildSectorGrid({ eye: new THREE.Vector3(eye.x, eye.y - WATER_LEVEL, eye.z), yaw, halfAngle: half, rMin, rMax, ...s });
    old.dispose();
  }

  function syncShader() {
    const key = `${passes.enabled.refraction ? 'r' : '-'}${passes.enabled.reflection ? 'R' : '-'}`;
    if (key === shaderKey) return;
    shaderKey = key;
    material.fragmentShader = waterFragmentShader(waves, { refraction: passes.enabled.refraction, reflection: passes.enabled.reflection });
    material.needsUpdate = true;
  }

  fitView();
  syncShader();
  ctx.progress(0.85);

  // ---- events
  let rippleHead = 0;
  function ripple(x, z, strength = 1) {
    ripples[rippleHead].set(x, z, env.time, clamp(strength, 0, 2));
    rippleHead = (rippleHead + 1) % RIPPLE_SLOTS;
  }
  let lastAspect = camera.aspect;
  const offs = [
    env.on('water:click', (d) => { if (d && Array.isArray(d.point)) ripple(d.point[0], d.point[2], 1.4); }),
    env.on('resize', () => { passes.configure(tierOf()); fitView(); syncShader(); }),
    env.on('view:changed', () => { passes.configure(tierOf()); fitView(); syncShader(); }),
    env.on('quality:changed', () => { passes.configure(tierOf()); fitView(); syncShader(); }),
  ];

  // ---- rock bursts (v7: occasional splashes wherever the swell washes into rock in the frame, not only
  // the arch's right leg). Sites: rock waterline cells (cave rock map) on screen and within ~90 m, the best
  // per screen-x slice so they spread across the frame; each carries the outward direction of the rock
  // face (the spray is flung up and back toward the sea).
  function findSpraySites() {
    const out = [];
    if (!sea.rockSource) return out;
    const cx = camera.position.x, cz = camera.position.z;
    const eye = camera.position;
    const sdf = typeof env.rockSDF === 'function' ? env.rockSDF : null;
    // hidden behind rock (the telescope rock, the arch's legs)? sphere-trace the rock SDF from the eye to
    // a point just above the site's waterline (only for the candidates that would win a slice)
    const hidden = (x, z) => {
      if (!sdf) return false;
      const dx = x - eye.x, dy = 0.7 - eye.y, dz = z - eye.z, L = Math.hypot(dx, dy, dz);
      for (let t = 0.5, i = 0; t < L - 2.0 && i < 160; i++) {
        const d = sdf(eye.x + dx * t / L, eye.y + dy * t / L, eye.z + dz * t / L);
        if (!(d > 0.05)) return true;
        t += Math.max(d * 0.9, 0.15);
      }
      return false;
    };
    const bins = new Map();
    sea.forEachCell((k, x, z) => {
      const r = sea.rock[k];
      if (r < 0.2 || r > 1.6 || sea.bed[k] > 0.1) return;
      const dist = Math.hypot(x - cx, z - cz);
      if (dist < 8 || dist > 90) return;
      tmp.set(x, 0.6, z).project(camera);
      if (tmp.z > 1 || Math.abs(tmp.x) > 0.92 || tmp.y < -0.95 || tmp.y > 0.6) return;
      const depth = -sea.bed[k];
      const score = Math.min(depth, 1.5) * 2 - r - dist * 0.015;
      const bin = Math.floor((tmp.x + 1) * 3);                  // six slices across the frame
      const prev = bins.get(bin);
      if ((!prev || score > prev.score) && !hidden(x, z)) {
        const gx = sea.rockAt(x + 1, z) - sea.rockAt(x - 1, z), gz = sea.rockAt(x, z + 1) - sea.rockAt(x, z - 1);
        const gl = Math.hypot(gx, gz) || 1;
        bins.set(bin, { x, z, tau: sea.tau[k], depth, score, dir: [gx / gl, gz / gl], dist });
      }
    });
    return [...bins.values()].sort((a, b) => b.score - a.score).slice(0, SPRAY_SITES);
  }
  let siteMs = performance.now();
  let spraySites = findSpraySites();
  siteMs = performance.now() - siteMs;
  let lastBurst = -Infinity, lastCycle = surf.cycle, lastTime = env.time;
  let burstRand = 0.5;
  const nextGap = () => SPRAY_GAP[0] + (SPRAY_GAP[1] - SPRAY_GAP[0]) * burstRand;
  const siteCrest = new Map();
  // wetness of the rock faces at the waterline (for rocks-material, optional): x the wet line's height above
  // the sea (m), rising with each crest's surge and drying back; y the last splash's wetness 0..1 (decays over
  // ~8 s); zw the splash's x, z
  if (!U.uRockWet) U.uRockWet = { value: new THREE.Vector4(0.3, 0, 0, 0) };
  let surge = 0;

  const burstClk = {};
  function rockBursts(t) {
    for (const s of spraySites) {
      const n = swellClock(t + s.tau, burstClk).n;     // the crest washing in there now (warped clock)
      const prev = siteCrest.get(s);
      siteCrest.set(s, n);
      if (prev === undefined || n === prev) continue;
      const S = crestStrength(n);
      surge = Math.max(surge, S);
      // only a set wave, at most one burst per gap, and (a coin toss per site) not always at the same rock
      const h = Math.abs(Math.sin(n * 12.9898 + s.x * 78.233 + s.z * 37.719) * 43758.5453) % 1;
      if (S < 0.72 || t - lastBurst < nextGap() || h < 0.35) continue;
      lastBurst = t;
      burstRand = (h * 7.31) % 1;
      // a set wave washing into rock at the waterline throws a small splash; deeper rock a larger one
      const strength = clamp(0.45 + (S - 0.72) * 2.2, 0.45, 1) * clamp(0.55 + s.depth * 0.4, 0.55, 1) * (0.75 + 0.5 * ((h * 3.7) % 1));
      const y = Math.max(0.12, heightAt(s.x, s.z));
      env.emit('wave:break', { position: [s.x, y, s.z], strength: Math.min(1, strength), kind: 'rock' });
      // (farther sites throw a few more particles so the splash still reads; never more than the capacity)
      const count = (70 + 130 * strength) * (1 + clamp((s.dist - 25) / 60, 0, 0.6)) * Math.max(0.4, quality.particleScale || 1);
      spray.burst([s.x, y, s.z], Math.min(1, strength), count, s.dir);
      uniforms.uSplash.value.set(s.x + s.dir[0] * 1.2, s.z + s.dir[1] * 1.2, t + 0.25, Math.min(1, 0.6 + 0.5 * strength));
      U.uRockWet.value.set(U.uRockWet.value.x, 1, s.x, s.z);
    }
  }

  function shoreBreak() {
    const [x, , z] = nearest.point;
    const strength = 0.2 + 0.25 * clamp((surf.strength - 0.4) / 0.6);
    env.emit('wave:break', { position: [x, WATER_LEVEL + 0.05, z], strength, kind: 'shore' });
  }

  // ---- per frame
  const lastPass = { reflected: false, refracted: false };
  const pal = createPaletteSample();
  if (!U.uGlintGain) U.uGlintGain = { value: 1 };
  let palClock = NaN;
  const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  function update(dt, t) {
    surfState(t, surf);
    U.uWave.value.set(surf.phase, surf.period, surf.strength, surf.level);
    U.uWaveCycle.value = surf.cycle;
    setPrev();
    if (surf.cycle !== lastCycle) { if (surf.cycle > lastCycle) shoreBreak(); lastCycle = surf.cycle; }

    if (sea.sync(env)) {
      uniforms.uBed.value = sea.bedTexture;
      uniforms.uRock.value = sea.rockTexture;
      meshKey = '';
      fitView();
      siteMs = performance.now();
      spraySites = findSpraySites();
      siteMs = performance.now() - siteMs;
    }
    if (Math.abs(camera.aspect - lastAspect) > 1e-3) { lastAspect = camera.aspect; fitView(); }

    // the distant rock at the sea surface (for the white water at its feet): a slice per frame until built
    if (!far.done && typeof env.rockSDF === 'function') {
      if (far.step(env.rockSDF, 1.5)) { uniforms.uFarRock.value = far.texture; uniforms.uFarOn.value = 1; }
    }

    // glitter source: the sun's glints at full strength; once the key is handed to the moon they follow how
    // much of the moon's disc is in the sky (palette moonDisc · moonVis), not env.night: at the dark dawn the
    // night weight is still 0.72 but the moon is nearly gone, and its glints were sparkles with no source
    if (env.clock !== palClock) {
      palClock = env.clock;
      samplePalette(env.clock || 0, pal);
      const sunI = pal.sunIntensity * pal.sunVis, moonI = pal.moonIntensity * pal.moonVis;
      const w = smooth01((sunI / (sunI + moonI + 1e-6) - 0.15) / 0.7);
      const disc = Math.max(pal.moonDisc.r, pal.moonDisc.g, pal.moonDisc.b) * pal.moonVis;
      uniforms.uGlint.value.y = w + (1 - w) * smooth01((disc - 0.1) / 1.4);
      U.uGlintGain.value = uniforms.uGlint.value.y;                  // the wet sand's glints (terrain-material.js)
    }

    // wind chop: the FFT runs in a worker (or, without one, at half rate here)
    chop.update(t);

    const kl = env.keyLight;
    const map = kl && kl.castShadow && kl.shadow && kl.shadow.map;
    if (map && map.texture) {
      uniforms.uShadowMap.value = map.texture;
      uniforms.uShadowMatrix.value = kl.shadow.matrix;
      uniforms.uShadowTexel.value.set(1 / map.width, 1 / map.height);
      uniforms.uShadowOn.value = 1;
    } else {
      uniforms.uShadowMap.value = blank;
      uniforms.uShadowOn.value = 0;
    }

    // reflected radiance above this is the sun / moon disc (the glitter draws those): clamped in the pass
    const h = U.uSkyHorizon.value, z = U.uSkyZenith.value;
    const lh = lum(h), cap = 8 * Math.max(lh, lum(z)) + 0.05;
    discCap.setRGB(cap * (0.5 + 0.5 * h.r / Math.max(lh, 1e-4)), cap * (0.5 + 0.5 * h.g / Math.max(lh, 1e-4)), cap * (0.5 + 0.5 * h.b / Math.max(lh, 1e-4)));
    passes.setDiscCap(discCap);
    // nothing of the cove will be drawn (a held frame, or a section world pausing the cove): the side
    // renders (reflection / refraction, each a render of the cove scene) wait for the next real frame
    const done = env.held ? { reflected: false, refracted: false } : passes.update(env.frame);
    lastPass.reflected = done.reflected; lastPass.refracted = done.refracted;
    syncShader();
    const ready = passes.ready;
    if (ready.reflection) {
      uniforms.uReflTex.value = passes.reflection.texture;
      uniforms.uReflMatrix.value.copy(passes.reflection.matrix);
    }
    if (ready.refraction) {
      uniforms.uRefrTex.value = passes.refraction.texture;
      uniforms.uRefrDepth.value = passes.refraction.depth;
      uniforms.uRefrMatrix.value.copy(passes.refraction.matrix);
      uniforms.uRefrInv.value.copy(passes.refraction.inverse);
    }

    if (t !== lastTime) {
      rockBursts(t);
      const gap = Math.max(0, Math.min(0.5, t - lastTime));
      surge *= Math.exp(-gap / 2.5);
      const rw = U.uRockWet.value;
      rw.x = 0.25 + 0.45 * surge * surf.strength;
      rw.y *= Math.exp(-gap / 8);
      lastTime = t;
    }
    spray.update(renderer, camera);
  }

  function stats() {
    const g = mesh.geometry;
    const tri = g.index ? g.index.count / 3 : 0;
    const r = passes.reflection.texture, f = passes.refraction.texture;
    return {
      triangles: tri, band: passes.band.map((v) => +v.toFixed(3)),
      reflection: r ? [r.image.width, r.image.height] : null, refraction: f ? [f.image.width, f.image.height] : null,
      lastFrame: { ...lastPass }, nearest: nearest.dist, spraySites: spraySites.map((q) => [Math.round(q.x), Math.round(q.z)]), siteMs: +siteMs.toFixed(1),
      grid: [sea.nx, sea.nz, GRID.cell], bedFromSibling: !!sea.bedSource, rockFromSibling: !!sea.rockSource,
      chopThreaded: chop.threaded,
      farRock: { ready: far.ready, done: far.done, samples: far.samples, size: [far.nx, far.nz] },
    };
  }

  function dispose() {
    offs.forEach((off) => off());
    if (env.waterHeightAt === heightAt) env.waterHeightAt = () => WATER_LEVEL;
    group.removeFromParent();
    mesh.geometry.dispose(); material.dispose(); foamTex.dispose(); glintTex.dispose(); blank.dispose(); blankDepth.dispose();
    chop.dispose(); sea.dispose(); far.dispose(); spray.dispose(); passes.dispose();
  }

  ctx.progress(1);
  return { object: group, update, dispose, heightAt, ripple, mesh, passes, spray, stats };
}
