// Terrain — the shore of the cove (docs/ART_BIBLE.md §4, §7; BRIEF_V3 §3): the broad crescent of coral
// sand, the exterior beach beyond the arch, the seabed of the bay that reads turquoise through the water,
// and the natural set dressing on the sand (terrain-dressing.js).
//
// Module API (create(ctx) returns):
//   object            Group: the ground mesh + the set dressing
//   dispose()
//   heightAt(x, z)    same function as env.heightAt (analytic ground height, metres)
//   shoreAt(x, z)     signed distance to the mean waterline (m, + on the sand)
//   skyAt(x, z)       baked sky visibility of the ground there (0..1; 1 outside the sheltered cove)
//   skyVisibility(x, y, z)  the same cone trace at any point (≈ 0.3 ms a call: per object, not per vertex)
//   addContacts(items) darkens the sand under things lying on it that were built later (vegetation's
//                     runners): items = [{ x, z, r } | { ax, az, bx, bz, r }] (metres); a dark contact line,
//                     no ripples under them. Cheap (touches only the items' texels).
//   rocks             [{ x, y, z, r, top }] stand-alone stones (only when there is no geology)
//   drifts            [{ x, z, arc, s, len, strength, items, fronds: [{ x, z, yaw, len }] }] the wrack
//                     drifts (debris + painted seagrass); vegetation.js lays the dried palm fronds
//   stats             { triangles, vertices, drawCalls, dressing, buildMs, foreMs, skyBaked, skyMs }
//
// env written: env.heightAt(x, z); env.skyVisibility(x, y, z) (with geology only: cosine-weighted sky
//              visibility past env.rockSDF, the estimator the sand's ambient uses — for any module that
//              wants its loose objects lit consistently with the sand); env.maps.terrainHeight — HalfFloat
//              RedFormat DataTexture over MAP_BOUNDS, metres, LinearFilter, ClampToEdge
//              (u = (x-minX)/(maxX-minX), v = (z-minZ)/(maxZ-minZ)).
// env read:    env.rockSDF (optional: sky visibility of the sheltered cove, sand drifted against rock feet,
//              damp sand at rock bases, ground buried in rock culled), env.uniforms (uTime, uWave — the
//              water's surf cycle drives the wet sand —, uSkyZenith, uSkyHorizon, uKeyDir, uKeyColor,
//              uKeyIntensity, uNight, uWind, uLodBias), env.wind.dir (sand shadows), env.quality, env.camera.
// Sibling read (optional): getModule('water').passes.{enabled, ready}.refraction — while the water renders
//              its below-water pass, the main camera skips shading the deep sea floor (terrain-material.js).
// Events:      none. No per-frame work (the shaders read the shared uniforms).
//
// Mesh: the camera never moves (layout.VIEW), so the ground is one camera-centred polar grid over the
// visible wedge (±50° around the view yaw: the widest frame the camera allows, 2.4:1, needs ±45°; 2.4 m …
// 320 m): 0.85° columns and rings whose spacing grows with distance, i.e. roughly constant vertex density
// on screen (≈ 15 px) — fine sand at the bottom edge, coarse metres at the far exterior beach. Cells
// deeper than anyone can see through the water, or buried inside rock, are dropped (≈ 24k triangles).
// Normals are analytic (8 cm differences of the height function); grain-scale relief lives in the
// material. One draw call, receives shadows, casts none (the beach is too gentle to self-shadow; rocks,
// wood and plants cast onto it).
// Rock queries are cached: the sand drifts read a 0.5 m grid of the SDF and the sky visibility is baked
// on a 2.5 m lattice (the geology SDF costs a few µs per call), so the module builds in ≈ 0.8–1.2 s.
// The driftwood is planned before the ground (the shape heaps sand against it); once the dressing is
// built, the foreground decal (sand shadows, drifts, contact lines; terrain-dressing.js bakeForeground)
// is baked from everything lying on the sand and handed to the sand material.
import * as THREE from 'three';
import { MAP_BOUNDS, VIEW } from '../layout.js';
import { toHalf, mulberry32 } from '../lib/util.js';
import { loadTextureSet, texRes } from '../lib/assets.js';
import { createShape } from './terrain-height.js';
import { createSandMaterial, getNoiseTexture, createSandBumpTexture, fallbackSet, SCANS } from './terrain-material.js';
import { planRocks, planDrifts, planWood, buildDressing, bakeForeground } from './terrain-dressing.js';

const DEG = Math.PI / 180;
const YAW_HALF = 50 * DEG;        // wedge half-width around the view yaw (hfov/2 ≤ 44.8° at 2.4:1, + margin)
const YAW_STEP = 0.85 * DEG;
const R_MIN = 2.4, R_MAX = 320;   // metres from the camera
const FLOOR_Y = -3.6;             // cells entirely below this are invisible under the water
const SWASH_HEIGHT = 0.24;        // water-waves.js SURF.runup (vertical run-up at strength 1)

// Footprint walks (storytelling, ART_BIBLE §5: someone who watches, draws and stays the night): discrete,
// alternating, slumped prints in the dry sand, ≈ 0.65–0.7 m apart, baked into the foreground decal
// (terrain-dressing bakeForeground), erased by the swash:
// sketchbook rock → the water (down the middle of the beach, softened under the captions of UI zone C),
// camp → past the rock's right side toward the back of the cove, camp → the water's edge, and along the
// wrack line toward the telescope ledge (someone looking for driftwood).
const TRAILS = [
  { pts: [[-1.0, 11.9], [-1.2, 10.6], [-1.35, 9.3], [-1.6, 8.0], [-1.85, 6.7], [-2.2, 5.3]], stride: 0.68, depth: 0.022 },
  { pts: [[3.4, 8.6], [2.8, 9.5], [2.3, 10.4], [1.95, 11.4], [1.75, 12.5], [1.6, 13.8]], stride: 0.64, depth: 0.025 },
  { pts: [[3.1, 6.5], [2.6, 5.2], [2.0, 3.9], [1.5, 2.8], [1.1, 1.9], [0.9, 1.3]], stride: 0.66, depth: 0.03 },
  { pts: [[2.4, 6.0], [0.6, 6.5], [-1.3, 7.0], [-3.3, 7.6], [-5.2, 8.3], [-7.0, 9.1]], stride: 0.7, depth: 0.022 },
];

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

function hasRealRock(env) {
  if (typeof env.rockSDF !== 'function') return false;
  for (const p of [[-30, 10, -10], [0, 26, -30], [35, 10, -30], [-25, 5, 5], [30, 8, 0]]) {
    const v = env.rockSDF(p[0], p[1], p[2]);
    if (Number.isFinite(v) && v < 200) return true;
  }
  return false;
}

// ------------------------------------------------------------------ sky visibility (soft cone tracing)
// Fraction of the cosine-weighted sky a point sees past the rock (env.rockSDF): 16 directions, each a
// soft cone of ≈ 7° half-angle traced to 120 m. (A wider cone over-darkens the open cove: the arch, 45 m
// away, would shade every direction passing within 10 m of it.) Baked on a 2.5 m lattice over the
// visible sand and interpolated (shelter is low-frequency); 1 elsewhere.
const SKY_DIRS = (() => {
  const out = [];
  const rand = mulberry32(51);
  const N = 16;
  for (let i = 0; i < N; i++) {
    const u = (i + rand()) / N, phi = i * 2.39996;
    const ct = Math.sqrt(1 - u * 0.96), st = Math.sqrt(1 - ct * ct); // cosine-weighted, skips the horizon
    out.push([Math.cos(phi) * st, ct, Math.sin(phi) * st]);
  }
  return out;
})();
const SKY_CONE = 0.12;

function skyVisibility(sdf, x, y, z) {
  let vis = 0;
  for (const d of SKY_DIRS) {
    let t = 0.5, k = 1;
    for (let i = 0; i < 24 && t < 120; i++) {
      const v = sdf(x + d[0] * t, y + d[1] * t, z + d[2] * t);
      if (!(v < 1e3)) break;
      k = Math.min(k, v / (SKY_CONE * t));
      if (k < 0.02) break;
      t += Math.max(0.5, v * 0.9);
    }
    vis += Math.max(0, Math.min(1, k));
  }
  return vis / SKY_DIRS.length;
}

async function bakeSky(env, shape) {
  const x0 = -35, x1 = 62, z0 = -60, z1 = 22, step = 2.5;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const vis = new Float32Array(nx * nz);
  let t0 = performance.now();
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const y = Math.max(shape.height(x, z), 0) + 0.35;
      const inside = env.rockSDF(x, y, z);
      vis[j * nx + i] = inside < 0.05 ? 0.15 : skyVisibility(env.rockSDF, x, y, z);
    }
    if (performance.now() - t0 > 30) { await nextFrame(); t0 = performance.now(); }
  }
  return (x, z) => {
    let fx = (x - x0) / step, fz = (z - z0) / step;
    if (fx < 0 || fz < 0 || fx > nx - 1 || fz > nz - 1) return 1;
    fx = Math.min(fx, nx - 1.0001); fz = Math.min(fz, nz - 1.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * nx + i;
    const a = vis[k] + (vis[k + 1] - vis[k]) * u, b = vis[k + nx] + (vis[k + nx + 1] - vis[k + nx]) * u;
    return a + (b - a) * v;
  };
}

// ------------------------------------------------------------------ rock distance near the sand
// The geology SDF costs a few µs per call, so the sand drifts read a 0.5 m grid of it sampled just above
// the bare beach (x −30…50, z −50…20), bilinear; outside it there is no rock to drift against.
function rockGrid(env, base) {
  const x0 = -30, z0 = -50, step = 0.5, nx = 161, nz = 141;
  const g = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    const v = env.rockSDF(x, Math.max(base.height(x, z), 0) + 0.2, z);
    g[j * nx + i] = Number.isFinite(v) ? Math.min(v, 24) : 24;
  }
  return (x, z) => {
    let fx = (x - x0) / step, fz = (z - z0) / step;
    if (fx < 0 || fz < 0 || fx > nx - 1 || fz > nz - 1) return 24;
    fx = Math.min(fx, nx - 1.0001); fz = Math.min(fz, nz - 1.0001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * nx + i;
    const a = g[k] + (g[k + 1] - g[k]) * u, b = g[k + nx] + (g[k + nx + 1] - g[k + nx]) * u;
    return a + (b - a) * v;
  };
}

// ------------------------------------------------------------------ the polar ground mesh
function buildGround(shape, { rockAt, skyAt }) {
  const cx = VIEW.position[0], cz = VIEW.position[2];
  const yaw0 = Math.atan2(VIEW.target[0] - cx, -(VIEW.target[2] - cz));
  const cols = Math.round((2 * YAW_HALF) / YAW_STEP);
  const rings = [];
  for (let r = R_MIN; r < R_MAX; r += Math.max(0.11, r * 0.034)) rings.push(r);
  rings.push(R_MAX);
  const nc = cols + 1, nr = rings.length;
  const n = nc * nr;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), shr = new Float32Array(n * 3), sky = new Float32Array(n);
  const H = new Float32Array(n), R = new Float32Array(n);
  const q = { s: 0, a: 0 }, nv = [0, 1, 0];
  for (let j = 0; j < nr; j++) {
    const r = rings[j];
    for (let i = 0; i < nc; i++) {
      const yaw = yaw0 - YAW_HALF + i * YAW_STEP;
      const x = cx + Math.sin(yaw) * r, z = cz - Math.cos(yaw) * r;
      const k = j * nc + i;
      const h = shape.height(x, z);
      shape.normal(x, z, nv);
      shape.shore(x, z, q);
      const rd = rockAt(x, h, z);
      H[k] = h; R[k] = rd;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      nrm[k * 3] = nv[0]; nrm[k * 3 + 1] = nv[1]; nrm[k * 3 + 2] = nv[2];
      shr[k * 3] = q.s; shr[k * 3 + 1] = q.a; shr[k * 3 + 2] = Math.min(rd, 24);
      sky[k] = skyAt(x, z);
    }
  }
  const idx = [];
  for (let j = 0; j < nr - 1; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * nc + i, b = a + 1, c = a + nc, d = c + 1;
      if (Math.max(H[a], H[b], H[c], H[d]) < FLOOR_Y) continue;                 // hidden by deep water
      if (Math.max(R[a], R[b], R[c], R[d]) < -0.35) continue;                  // buried in rock
      idx.push(a, b, c, b, d, c);                                              // counter-clockwise from above
    }
  }
  // drop unused vertices (deep water / rock) so the buffers stay small
  const remap = new Int32Array(n).fill(-1);
  let m = 0;
  for (const v of idx) if (remap[v] < 0) remap[v] = m++;
  const P = new Float32Array(m * 3), Nn = new Float32Array(m * 3), S = new Float32Array(m * 3), K = new Float32Array(m);
  for (let v = 0; v < n; v++) {
    const w = remap[v];
    if (w < 0) continue;
    P.set(pos.subarray(v * 3, v * 3 + 3), w * 3);
    Nn.set(nrm.subarray(v * 3, v * 3 + 3), w * 3);
    S.set(shr.subarray(v * 3, v * 3 + 3), w * 3);
    K[w] = sky[v];
  }
  const index = m > 65535 ? new Uint32Array(idx.length) : new Uint16Array(idx.length);
  for (let i = 0; i < idx.length; i++) index[i] = remap[idx[i]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  geo.setAttribute('aShore', new THREE.BufferAttribute(S, 3));
  geo.setAttribute('aSky', new THREE.BufferAttribute(K, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return { geo, triangles: idx.length / 3, vertices: m };
}

// ------------------------------------------------------------------ exported height texture
async function makeHeightTexture(shape) {
  const B = MAP_BOUNDS;
  const W = 384, Hh = Math.round(W * (B.maxZ - B.minZ) / (B.maxX - B.minX));
  const data = new Uint16Array(W * Hh);
  let t0 = performance.now();
  for (let j = 0; j < Hh; j++) {
    const z = B.minZ + ((j + 0.5) / Hh) * (B.maxZ - B.minZ);
    for (let i = 0; i < W; i++) {
      const x = B.minX + ((i + 0.5) / W) * (B.maxX - B.minX);
      data[j * W + i] = toHalf(shape.height(x, z));
    }
    if (performance.now() - t0 > 30) { await nextFrame(); t0 = performance.now(); }
  }
  const tex = new THREE.DataTexture(data, W, Hh, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.name = 'terrainHeight';
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ module
export async function create(ctx) {
  const { env, quality, progress, getModule } = ctx;
  const t0 = performance.now();
  const rocky = hasRealRock(env);

  // Scanned sand sets load while the shape is evaluated.
  const res = texRes(quality);
  const setsP = Promise.allSettled(Object.values(SCANS).map((n) => loadTextureSet(n, res)));

  // Rocks are the geology module's (env.rockSDF): sand drifts against them as part of the ground
  // shape. Without geology a few stand-alone stones keep the beach from looking bare. The driftwood is
  // planned first so the sand can be heaped against it (bedded, not dropped on top).
  const rocks = planRocks(env, rocky);
  const base = createShape();
  const sandRock = rocky ? rockGrid(env, base) : null;
  const drifts = planDrifts(base);
  const wood = planWood(drifts);
  const shape = createShape({
    rockDist: sandRock,
    mounds: rocks.map((r) => ({ x: r.x, z: r.z, r: r.r })),
    logs: wood.map((w) => ({ ax: w.ax, az: w.az, bx: w.bx, bz: w.bz, r: w.r })),
  });
  const heightAt = (x, z) => shape.height(x, z);
  env.heightAt = heightAt;
  const shoreAt = (x, z) => shape.shore(x, z, { s: 0, a: 0 }).s;
  progress(0.1);

  // distance to rock near the ground: the geology's SDF and the dressing rocks
  const rockAt = (x, h, z) => {
    let d = 24;
    if (rocky) {
      const near = x > -30 && x < 50 && z > -50 && z < 20;
      const v = near ? sandRock(x, z) : env.rockSDF(x, h + 0.3, z);
      if (Number.isFinite(v)) d = Math.min(d, v);
    }
    for (const r of rocks) d = Math.min(d, Math.hypot(x - r.x, z - r.z) - r.r);
    return d;
  };
  const tSky = performance.now();
  const skyAt = rocky ? await bakeSky(env, shape) : () => 1;
  const skyMs = Math.round(performance.now() - tSky);
  const skyVisAt = rocky ? (x, y, z) => skyVisibility(env.rockSDF, x, y, z) : () => 1;
  if (rocky) env.skyVisibility = skyVisAt;
  progress(0.45);

  const ground = buildGround(shape, { rockAt, skyAt });
  progress(0.6);

  const settled = await setsP;
  const sets = {};
  Object.keys(SCANS).forEach((k, i) => {
    if (settled[i].status === 'fulfilled') sets[k] = settled[i].value;
    else {
      console.warn(`[terrain] texture set "${SCANS[k]}" unavailable — using a flat fallback`, settled[i].reason);
      sets[k] = fallbackSet(k);
    }
  });
  const noiseTex = getNoiseTexture();
  const bumpTex = createSandBumpTexture();
  const sand = createSandMaterial({
    env, sets, noiseTex, bumpTex, swashHeight: SWASH_HEIGHT,
    drifts: drifts.map((d) => [d.arc, d.len * 0.5, d.strength, d.s]),
  });

  const group = new THREE.Group();
  group.name = 'terrain';
  const mesh = new THREE.Mesh(ground.geo, sand.material);
  mesh.name = 'terrain-ground';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  // The sea floor under more than ~0.8 m of water is invisible to the main camera whenever the water
  // module renders its below-water pass (its surface is opaque there and shows the bed from that pass):
  // the sand shader then skips it. Any other camera (that pass itself, reflections) shades it fully, and
  // without the water module (or on the low tier) nothing is skipped.
  // The main camera also tells the sand where UI zone C is on screen (render target size).
  const buf = new THREE.Vector2();
  mesh.onBeforeRender = (renderer, _s, camera) => {
    const main = camera === env.camera;
    const passes = getModule && getModule('water') && getModule('water').passes;
    const refr = !!(passes && passes.enabled && passes.enabled.refraction && passes.ready && passes.ready.refraction);
    sand.uniforms.uUnderCheap.value = refr && main ? 1 : 0;
    sand.uniforms.uBedPass.value = camera.name === 'water-refraction' ? 1 : 0;   // no wet sheen under the water
    const rt = renderer.getRenderTarget();
    if (rt) buf.set(rt.width, rt.height); else renderer.getDrawingBufferSize(buf);
    sand.uniforms.uCalm.value.set(buf.x, buf.y, main ? 1 : 0);
  };
  group.add(mesh);
  progress(0.7);

  const heightTex = await makeHeightTexture(shape);
  if (!env.maps) env.maps = {};
  env.maps.terrainHeight = heightTex;
  progress(0.8);

  let dressing = null, fore = null;
  try {
    dressing = await buildDressing({ env, shape, rocks, drifts, wood, quality, rockAt, skyAt });
    group.add(dressing.group);
  } catch (err) {
    console.error('[terrain] set dressing failed — bare sand only:', err);
  }
  progress(0.9);
  // the foreground decal: sand shadows, drifts and contact lines of everything lying on the sand
  const t1 = performance.now();
  const wd = env.wind && env.wind.dir ? [env.wind.dir.x, env.wind.dir.y] : undefined;
  fore = await bakeForeground({ items: dressing ? dressing.items : [], rockAt, wind: wd, rocky, trails: TRAILS, heightAt });
  sand.setFore(fore.texture, fore.box);
  const foreMs = Math.round(performance.now() - t1);
  group.traverse((o) => { if (o.isMesh) { o.matrixAutoUpdate = false; o.updateMatrix(); } });

  const stats = {
    triangles: ground.triangles + (dressing ? dressing.stats.triangles : 0),
    vertices: ground.vertices,
    drawCalls: 1 + (dressing ? dressing.stats.drawCalls : 0),
    dressing: dressing ? dressing.stats : null,
    skyBaked: rocky,
    skyMs,
    foreMs,
    buildMs: Math.round(performance.now() - t0),
  };
  progress(1);

  return {
    object: group,
    heightAt, shoreAt, stats,
    skyAt, skyVisibility: skyVisAt,
    addContacts(list) { if (fore && fore.addContacts && list && list.length) fore.addContacts(list); },
    rocks: rocks.map((r) => ({ x: r.x, y: heightAt(r.x, r.z), z: r.z, r: r.r, top: r.top })),
    drifts,
    dispose() {
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      sand.dispose();
      if (fore) fore.texture.dispose();
      bumpTex.dispose();
      if (dressing) dressing.dispose();
      heightTex.dispose();
      if (env.maps.terrainHeight === heightTex) env.maps.terrainHeight = null;
      if (env.skyVisibility === skyVisAt) delete env.skyVisibility;
    },
  };
}
