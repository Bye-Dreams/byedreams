// Geology of the cove (v5): the open natural arch, the cove wall and its ledges, the right shoulder, the low
// shelf with tide pools, the telescope ledge, the foreground boulders, cobbles and sketchbook rock.
// docs/ART_BIBLE.md §3–4 and §7 are the brief. Nothing beyond the cove is meshed here (v6): the sea stacks, the
// islet, headland H1 and the matte layers H2–H4 were removed; the far land is js/world/land.js.
//
// create(ctx) → {
//   object              THREE.Group: the fine rock as 12 spatial chunks `cove-rock:<name>` (one shared
//                       material and vertex buffer, own index + bounding sphere / box each, frustum-culled,
//                       renderOrder 1 — see CHUNKS) and the shadow-only hull
//   chunks              those chunk meshes (names: side-l, side-r, foreground, ledge,
//                       wall-low/-mid/-high, right-low/-mid/-high, lintel, mid-low); side-l / side-r are
//                       the frame's extension for windows wider than 16:9, visible only when env.view
//                       shows them
//   rockSDF(x,y,z)      metres, > 0 air / < 0 rock (also env.rockSDF). Inside the cove / arch / back
//                       beach (QGRID box) a trilinear lookup of a 0.75 m grid of the same field the mesh
//                       was extracted from (nanoseconds; within ~0.1 m of the drawn surface); around the
//                       telescope's bench and the sketchbook's pan, and outside the grid, the exact
//                       analytic field (≈ 5 µs).
//   ceilingAt(x,z)      y of the first rock surface above the water at (x, z) (climbing out of rock it
//                       starts in), or Infinity where the sky is open
//   createRockMaterial(env?, opts?)   the limestone material (rocks-material.js) for other modules' rocks
//   stats               meshing timings (incl. per-task `tasks`, `skyBakeMs`, `cache`), triangle counts
//   queries             { calls } — how many env.rockSDF queries siblings made (profiling)
//   geology             the field itself (rocks-sdf.js createGeology(): sdf, strata, places —
//                       places.pools = the tide pools and their still-water level, places.cobbles = the
//                       sea-worn cobbles, places.ledgeCleft = a joint on the telescope ledge's top where a
//                       tuft can grow)
//   update()            hooks env.maps.terrainHeight into the material (sand dusting, where the sea can
//                       wet the rock, the bay under overhangs); shows the side strips the frame reaches
//   dispose()
// }
// env written: env.rockSDF, env.maps.rockDist (HalfFloat RedFormat DataTexture over MAP_BOUNDS, signed
//   horizontal distance to rock at y = 0, ±24 m, negative inside rock — includes every near rock).
// env read: quality (tier → mesh cell size, textures), params ('rockcache'), uniforms (uTime, uWave,
//   key/sky), maps.terrainHeight, view (which side strips the frame shows; else the camera's projection),
//   camera (main vs. side passes in the material).
//   Events: none (geometry is not rebuilt on quality:changed or view:changed: it already covers every
//   window aspect the camera allows — see FRAME COVERAGE; update() follows env.view every frame).
// Storytelling contract (verified by bisection of env.rockSDF): the telescope ledge's bench is level at
//   STORY.telescope.at[1] (± 0.05; it eases 4 cm down toward its front edge) within 1.2 m of the tripod
//   foot, with no rock between the eye and the three feet; the sketchbook rock holds a level pan (slope
//   ≤ 8°) at STORY.sketchbook.at[1] − 3 cm (± 0.03) within ≥ 0.45 m of the book. Both are rock.
//
// FRAME COVERAGE (lead decision A, the camera module's aspect policy): the near rock is meshed over screen
//   x −0.015…1.015, y −0.19…1.19 of the reference 16:9 / 50° frame (the tallest projection: vertical fov
//   clamped at 63.5° → y −0.164…1.164, one mesh cell inside the grid's edge), plus two side strips
//   x −0.12…0 and 1…1.12 over y −0.06…1.0 for the widest (2.4:1: tan h 0.994 → x −0.10…1.10 with the
//   lens shifted up: y 0.006…0.894).
// How it is built (the camera is fixed — layout.VIEW): the visible rock is meshed on a FRUSTUM GRID (cells
// uniform in screen space: 9 px at 1600 px on medium, 7 high, 12 low) by rocks-mesher.js in module
// workers (rocks-worker.js), in depth slabs cut to equal cost; each slab drops faces turned away from both
// the camera and its water mirror, computes SDF normals and bakes AO / sun / drip per vertex. The
// workers also build a coarse world-grid hull (1.6 m, eroded 0.6 m — shadow casters outside the frame), the
// rockDist map and the env.rockSDF query grid. If workers fail, the same code runs on the main thread.
// The slabs are merged near → far and split into chunks (assembleChunks), so each draw runs front to back
// (early-z culls the rock's self-overdraw) and the water's band-limited side cameras and the shadow camera
// cull what they cannot see. Then the main thread bakes every cove vertex's SKY VISIBILITY over the query
// grid with the terrain's own rule (rocks-mesher.js bakeSkyVisibility): the material scales the rock's
// ambient light by it exactly as the sand's, so shaded rock never out-shines the shaded sand beside it.
// THE CACHE: a returning visitor skips all of that. The assembled result is kept in IndexedDB under a key
// hashed from the source of every module it depends on plus the job configuration (cacheKey), so any edit
// to the geology, the mesher or the jobs invalidates it; a missing / blocked IndexedDB, quota errors and
// corrupt, stale or mismatched entries are ignored (the workers mesh as usual). ?rockcache=0 bypasses it.
// Cost (medium, 1600×900 native, interleaved hide / show rounds in one page load, v5d): ≈ 2.1–2.4 ms in the
// main pass (v5c ≈ 2.8–2.9 in the same load / test), ≈ 0.24 ms in the water's side passes; ≈ 169k triangles
// drawn at 16:9 (+30k in the side strips beyond 21:9; v6 dropped the 21.5k of the stacks / islet / H1). The
// per-vertex noise is baked here (aRockM). Meshing (cold, 12 workers): ≈ 1.95M field evaluations in 28 slabs
// (v6: the far jobs' 112k evaluations — ≈ 1.5 s of single-thread work — are gone), ≈ 3 s wall clock incl.
// the sky bake (≈ 0.15 s); a warm load reads the cache in ≈ 0.1–0.3 s.
import * as THREE from 'three';
import { MAP_BOUNDS, VIEW, STORY, shoreSignedDistance } from '../layout.js';
import { LAYERS } from '../env.js';
import { createGeology } from './rocks-sdf.js';
import { frustumSpec, slabRangesK, frustumSlab, hullMesh, rockDistMap, worldGridSpec, queryGridSlab, createGridSampler, bakeSkyVisibility } from './rocks-mesher.js';
import { createRockMaterial, loadRockTextures } from './rocks-material.js';

export { createRockMaterial };

const MAP_WIDTH = 512;
// mesh cell size in pixels at 1600 px width, per tier
const CELL_PX = { high: 7.0, medium: 9.0, low: 12.0 };
// Grid jobs: screen rectangles (16:9 normalized, y down; see FRAME COVERAGE) × depth ranges (m).
// `cost` = measured meshing cost per 1/22 of the near job's log-depth range (ms, medium tier): the cove
// wall, the shoulder and the arch sit at 20–60 m and dominate. Slabs are cut to equal cost so the
// workers finish together (the profile only steers load balance; it cannot change the result).
// The side strips (x beyond the 16:9 frame) are only ever seen on windows wider than 16:9, where the
// camera's projection never reaches above y ≈ 0 or below y ≈ 0.9: they are meshed over y −0.06…1.0 with
// 1.4× coarser cells, overlap the band by about one cell (no crack), and draw only when the frame shows
// them (update(): env.view).
const NEAR_COST = [267, 285, 653, 656, 1064, 1367, 973, 300, 620, 1530, 1679, 1738, 2926, 3713, 3826, 4970, 3497, 1230, 434, 475, 184, 410];
function jobsFor(cellPx) {
  return [
    { name: 'near', sx0: -0.015, sx1: 1.015, sy0: -0.19, sy1: 1.19, d0: 2.2, d1: 160, cellPx, slabs: 22, cost: NEAR_COST },
    { name: 'sideL', sx0: -0.12, sx1: -0.005, sy0: -0.06, sy1: 1.0, d0: 2.2, d1: 160, cellPx: cellPx * 1.4, slabs: 3 },
    { name: 'sideR', sx0: 1.005, sx1: 1.12, sy0: -0.06, sy1: 1.0, d0: 2.2, d1: 160, cellPx: cellPx * 1.4, slabs: 3 },
  ];
}
// the shadow hull: everything that can shade the cove (box in world metres)
const HULL = { box: [-72, -6, -56, 72, 46, 44], voxel: 1.6, erode: 0.6 };
// the env.rockSDF query grid: the cove, the arch and the back beach, where siblings place things (and
// where the vertices' sky visibility is baked)
const QGRID = { box: [-44, -3, -46, 58, 44, 26], voxel: 0.75, slabs: 6 };
// bump when the mesher's output changes in a way its source text does not show (it never should)
const MESH_FORMAT = 5;

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// Split a job's coarse-block layers into `count` slabs of about equal cost (cost profile over log depth).
function costSlabs(spec, count, cost) {
  if (!cost) return slabRangesK(spec, count);
  const w = new Float64Array(spec.bz);
  for (let kb = 0; kb < spec.bz; kb++) w[kb] = cost[Math.min(cost.length - 1, Math.floor((kb / spec.bz) * cost.length))] + 1;
  const total = w.reduce((a, b) => a + b, 0), out = [];
  let kb0 = 0, acc = 0;
  for (let kb = 0; kb < spec.bz; kb++) {
    acc += w[kb];
    if (acc >= (total / count) * (out.length + 1) || kb === spec.bz - 1) { out.push({ kb0, kb1: kb + 1, weight: acc }); kb0 = kb + 1; }
  }
  for (let i = out.length - 1; i > 0; i--) out[i].weight -= out[i - 1].weight;
  return out;
}

// ---------------------------------------------------------------- task list + runners
function buildTasks(cellPx) {
  const tasks = [];
  const opts = { skyBox: QGRID.box };
  for (const job of jobsFor(cellPx)) {
    const spec = frustumSpec(VIEW, job);
    const ranges = costSlabs(spec, job.slabs, job.cost);
    const per = job.cost ? 1 / ranges.reduce((s, r) => s + r.weight, 0) * 40 : 0;
    const side = job.name.startsWith('side');
    for (const r of ranges) tasks.push({ type: 'slab', spec, kb0: r.kb0, kb1: r.kb1, opts, weight: job.cost ? r.weight * per : (r.kb1 - r.kb0) * (side ? 0.9 : 0.3) });
  }
  // heaviest first (longest-processing-time scheduling); the independent hull and map jobs lead
  tasks.sort((a, b) => b.weight - a.weight);
  const qs = worldGridSpec(QGRID.box, QGRID.voxel);
  for (const r of slabRangesK(qs, QGRID.slabs)) tasks.unshift({ type: 'qgrid', box: QGRID.box, voxel: QGRID.voxel, kb0: r.kb0, kb1: r.kb1, weight: 0.5 });
  tasks.unshift({ type: 'map', bounds: MAP_BOUNDS, width: MAP_WIDTH, weight: 1.4 });
  tasks.unshift({ type: 'hull', box: HULL.box, voxel: HULL.voxel, erode: HULL.erode, weight: 1.4 });
  tasks.forEach((t, i) => { t.task = i; });
  return tasks;
}

// A pool of module workers kept alive across two phases: the meshing tasks, then the sky bake (which needs
// the query grid the first phase produced). run(tasks, progress) resolves with the replies in task order;
// any worker error rejects it (the caller falls back to the main thread).
function createWorkerPool(taskCount) {
  const hc = navigator.hardwareConcurrency || 4;
  const n = Math.max(1, Math.min(16, hc - 2, taskCount));
  const url = new URL('./rocks-worker.js', import.meta.url);
  const workers = [];
  for (let i = 0; i < n; i++) workers.push(new Worker(url, { type: 'module' }));
  let cancelRun = null;
  function run(tasks, progress) {
    return new Promise((resolve, reject) => {
      const results = new Array(tasks.length);
      const total = tasks.reduce((s, t) => s + t.weight, 0) || 1;
      const tStart = performance.now();
      let next = 0, doneW = 0, done = 0, over = false;
      const timer = setTimeout(() => finish(new Error('rock workers timed out')), 60000);
      // close() mid-run (the cache won the race): stop the timer and reject with a `cancelled` error the
      // caller ignores, so no main-thread re-mesh starts in the background.
      cancelRun = () => finish(Object.assign(new Error('rock workers cancelled'), { cancelled: true }));
      function finish(err) {
        if (over) return;
        over = true; clearTimeout(timer); cancelRun = null;
        for (const w of workers) { w.onmessage = null; w.onerror = null; w.onmessageerror = null; }
        if (err) reject(err); else resolve(results);
      }
      const assign = (w) => {
        if (next >= tasks.length) return;
        const t = tasks[next++];
        const { weight, transfer, ...msg } = t;
        w.postMessage(msg, transfer || []);
      };
      for (const w of workers) {
        w.onerror = (e) => finish(new Error(`rock worker failed: ${e.message || 'could not load module worker'}`));
        w.onmessageerror = () => finish(new Error('rock worker message could not be decoded'));
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'error') { finish(new Error(m.message)); return; }
          m.at = Math.round(performance.now() - tStart);
          results[m.task] = m; done++;
          doneW += tasks[m.task].weight; progress(doneW / total);
          if (done === tasks.length) { finish(); return; }
          assign(w);
        };
        assign(w);
      }
      if (!tasks.length) finish();
    });
  }
  return {
    size: n, run,
    broadcast(msg) { for (const w of workers) w.postMessage(msg); },
    close() { if (cancelRun) cancelRun(); for (const w of workers) w.terminate(); },
  };
}

async function runOnMainThread(geo, tasks, progress) {
  const total = tasks.reduce((s, t) => s + t.weight, 0);
  let doneW = 0;
  const results = [];
  for (const t of tasks) {
    if (t.type === 'slab') results.push({ type: 'slab', ...frustumSlab(geo, t.spec, t.kb0, t.kb1, t.opts) });
    else if (t.type === 'hull') results.push({ type: 'hull', ...hullMesh(geo, t.box, t.voxel, t.erode) });
    else if (t.type === 'qgrid') results.push({ type: 'qgrid', ...queryGridSlab(geo, t.box, t.voxel, t.kb0, t.kb1) });
    else if (t.type === 'map') results.push({ type: 'map', ...rockDistMap((x, z) => geo.sdf(x, 0, z, 0.25), t.bounds, t.width) });
    doneW += t.weight; progress(0.05 + 0.8 * (doneW / total));
    await nextFrame(); // keep the loader painting
  }
  return results;
}

// ---------------------------------------------------------------- chunks
// The rock is drawn after the other opaque meshes (sand, plants, props: renderOrder 0) and before the sky
// (10000), so early-z rejects every rock pixel they cover (buried rock, rock behind fronds) — the rock's
// shader is the expensive one.
const ROCK_RENDER_ORDER = 1;
// Spatial chunks of the frustum mesh (names → `cove-rock:<name>`). Height bands matter most: the water's
// band-limited reflection / refraction cameras see only rock low in the frame or close to the water, so
// the upper wall, the lintel and the right leg's top are culled from both side renders. First matching
// rule wins (triangle centroid, world metres).
const CHUNKS = [
  { name: 'side-l', job: 'sideL', casts: false },
  { name: 'side-r', job: 'sideR', casts: false },
  { name: 'foreground', test: (x, y, z) => z > 5.5 && x > -13 },                                  // boulders, cobbles, sketchbook rock
  { name: 'ledge', test: (x, y, z) => x > -27 && x < -5 && z > -13 && z < 10 && y < 4.4 },         // shelf, telescope ledge, wall foot
  { name: 'wall-low', test: (x, y) => x < -13 && y < 4.4 },
  { name: 'wall-mid', test: (x, y) => x < -13 && y < 14 },
  { name: 'wall-high', test: (x) => x < -13 },                                                    // upper wall, left shoulder, lintel's left end
  { name: 'right-low', test: (x, y) => x > 17 && y < 4.4 },                                       // shoulder foot, blocks at the right leg
  { name: 'right-mid', test: (x, y) => x > 17 && y < 14 },
  { name: 'right-high', test: (x) => x > 17 },                                                    // right leg top, lintel's right end
  { name: 'lintel', test: (x, y) => y > 12 },
  { name: 'mid-low', test: () => true },
];
const JOB_ORDER = { near: 0, sideL: 1, sideR: 2 };

// Concatenate the slab vertex buffers near → far (one shared vertex buffer) and give each chunk its own
// index buffer in that order, so every draw runs roughly front to back (the frustum grid emits each slab's
// triangles in depth order) and early-z culls most of the rock's self-overdraw. Bounding spheres cover only
// the vertices a chunk references (computeBoundingSphere would take the whole shared buffer). Returns
// plain arrays (cacheable): { pos, nor, att, mac, chunks: [{ name, casts, index, box[6], sphere[4] }], counts }.
function assembleChunks(tasks, results) {
  const order = [];
  for (let i = 0; i < tasks.length; i++) if (tasks[i].type === 'slab' && results[i]) order.push(i);
  order.sort((a, b) => (JOB_ORDER[tasks[a].spec.name] - JOB_ORDER[tasks[b].spec.name]) || tasks[a].kb0 - tasks[b].kb0);
  let nv = 0, ni = 0, evals = 0, evalMs = 0, bakeMs = 0, culled = 0;
  for (const i of order) { const s = results[i]; nv += s.positions.length / 3; ni += s.indices.length; evals += s.stats.evals; evalMs += s.stats.evalMs; bakeMs += s.stats.bakeMs; culled += s.stats.culled; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), att = new Uint8Array(nv * 4), mac = new Uint8Array(nv * 4);
  const lists = CHUNKS.map(() => new Uint32Array(Math.max(16, ni >> 3)));
  const fill = new Int32Array(CHUNKS.length);
  const push = (c, a, b, d) => {
    if (fill[c] + 3 > lists[c].length) { const n2 = new Uint32Array(lists[c].length * 2); n2.set(lists[c]); lists[c] = n2; }
    const L = lists[c]; L[fill[c]++] = a; L[fill[c]++] = b; L[fill[c]++] = d;
  };
  let vo = 0;
  for (const i of order) {
    const s = results[i], job = tasks[i].spec.name;
    pos.set(s.positions, vo * 3); nor.set(s.normals, vo * 3); att.set(s.attrs, vo * 4); mac.set(s.macro, vo * 4);
    const jobChunk = CHUNKS.findIndex((c) => c.job === job);
    const idx = s.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] + vo, b = idx[t + 1] + vo, d = idx[t + 2] + vo;
      let c = jobChunk;
      if (c < 0) {
        const x = (pos[a * 3] + pos[b * 3] + pos[d * 3]) / 3, y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[d * 3 + 1]) / 3, z = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[d * 3 + 2]) / 3;
        c = CHUNKS.length - 1;
        for (let k = 0; k < CHUNKS.length; k++) if (CHUNKS[k].test && CHUNKS[k].test(x, y, z)) { c = k; break; }
      }
      push(c, a, b, d);
    }
    vo += s.positions.length / 3;
  }
  const chunks = [];
  for (let c = 0; c < CHUNKS.length; c++) {
    if (!fill[c]) continue;
    const index = lists[c].slice(0, fill[c]);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < index.length; k++) {
      const v = index[k] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    let r2 = 0;
    for (let k = 0; k < index.length; k++) {
      const v = index[k] * 3, dx = pos[v] - cx, dy = pos[v + 1] - cy, dz = pos[v + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz; if (d2 > r2) r2 = d2;
    }
    chunks.push({ name: CHUNKS[c].name, casts: CHUNKS[c].casts !== false, index, box: [x0, y0, z0, x1, y1, z1], sphere: [cx, cy, cz, Math.sqrt(r2) + 0.01] });
  }
  return { pos, nor, att, mac, chunks, counts: { nv, ni, evals, evalMs, bakeMs, culled } };
}

// The sand's sky-visibility rule on every cove vertex (see rocks-mesher.js bakeSkyVisibility), over the
// query grid (outside it: open sky). In the worker pool: the grid is broadcast once, the vertices go out
// in ranges (≈ 0.1 s wall clock on 12 workers for ≈ 1.3 s of tracing).
async function bakeSkyInPool(pool, asm, qspec, qgrid, progress) {
  const t0 = performance.now();
  pool.broadcast({ type: 'grid', spec: qspec, values: qgrid });
  const nv = asm.pos.length / 3, parts = pool.size * 3, step = Math.ceil(nv / parts);
  const tasks = [];
  for (let v0 = 0, i = 0; v0 < nv; v0 += step, i++) {
    const v1 = Math.min(nv, v0 + step);
    const positions = asm.pos.slice(v0 * 3, v1 * 3), normals = asm.nor.slice(v0 * 3, v1 * 3), attrs = asm.att.slice(v0 * 4, v1 * 4);
    tasks.push({ type: 'sky', task: i, v0, positions, normals, attrs, box: QGRID.box, weight: v1 - v0, transfer: [positions.buffer, normals.buffer, attrs.buffer] });
  }
  const res = await pool.run(tasks, progress);
  let traced = 0;
  res.forEach((r, i) => { asm.att.set(r.attrs, tasks[i].v0 * 4); traced += r.traced; });
  return { ms: Math.round(performance.now() - t0), traced, where: 'workers' };
}
// The same on the main thread (no workers), time-sliced so the loader keeps painting.
async function bakeSky(asm, sampleGrid, ctx) {
  const t0 = performance.now();
  const onSand = (x, z) => shoreSignedDistance(x, z) > 0;
  const nv = asm.pos.length / 3, SLICE = 6000;
  let traced = 0, tSlice = performance.now();
  for (let v0 = 0; v0 < nv; v0 += SLICE) {
    traced += bakeSkyVisibility(sampleGrid, onSand, asm.pos, asm.nor, asm.att, v0, Math.min(nv, v0 + SLICE), QGRID.box);
    if (performance.now() - tSlice > 12) {
      if (typeof ctx.yield === 'function') await ctx.yield(); else await nextFrame();
      tSlice = performance.now();
    }
  }
  return { ms: Math.round(performance.now() - t0), traced, where: 'main' };
}

// ---------------------------------------------------------------- the meshing cache (IndexedDB)
const CACHE = { db: 'grotto-rock', store: 'mesh', id: 'cove' };
// FNV-1a over UTF-16 code units, two lanes (64 bits): fast, dependency-free, good enough for a cache key
function hashText(text) {
  let a = 0x811c9dc5, b = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15;
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
// The key: the source of every module the meshing result depends on + the job configuration.
async function cacheKey(cellPx) {
  const files = ['./rocks-sdf.js', './rocks-mesher.js', './cave.js', '../lib/noise.js', '../lib/util.js', '../layout.js'];
  const texts = await Promise.all(files.map(async (f) => {
    const r = await fetch(new URL(f, import.meta.url), { cache: 'force-cache' });
    if (!r.ok) throw new Error(`cache key: ${f} ${r.status}`);
    return r.text();
  }));
  const config = JSON.stringify({ MESH_FORMAT, cellPx, jobs: jobsFor(cellPx), HULL, QGRID, MAP_WIDTH, MAP_BOUNDS, VIEW });
  return hashText(texts.join('\u0000') + config);
}
function openCacheDB() {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(CACHE.db, 1); } catch (err) { reject(err); return; }
    req.onupgradeneeded = () => { try { req.result.createObjectStore(CACHE.store); } catch (err) { /* exists */ } };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB open failed'));
    req.onblocked = () => reject(new Error('indexedDB blocked'));
  });
}
function idbRequest(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CACHE.store, mode);
    const req = fn(tx.objectStore(CACHE.store));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error || new Error('indexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('indexedDB transaction aborted'));
  });
}
// A cached entry, checked for consistency (any doubt → null, and the entry is dropped).
async function cacheRead(key, qspec) {
  let db;
  try {
    db = await openCacheDB();
    const e = await idbRequest(db, 'readonly', (s) => s.get(CACHE.id));
    if (!e) return null;
    const nv = e.pos && e.pos.length / 3;
    const ok = e.key === key && e.pos instanceof Float32Array && e.nor instanceof Float32Array && e.att instanceof Uint8Array
      && Number.isInteger(nv) && e.nor.length === nv * 3 && e.att.length === nv * 4 && e.mac instanceof Uint8Array && e.mac.length === nv * 4
      && Array.isArray(e.chunks) && e.chunks.length > 0
      && e.chunks.every((c) => c.index instanceof Uint32Array && c.index.length % 3 === 0 && c.index.every((i) => i < nv) && c.box.length === 6 && c.sphere.length === 4)
      && e.hull && e.hull.positions instanceof Float32Array && e.hull.indices instanceof Uint32Array
      && e.qgrid instanceof Int16Array && e.qgrid.length === qspec.nx * qspec.ny * qspec.nz
      && e.map && e.map.halfs instanceof Uint16Array && e.map.halfs.length === e.map.width * e.map.height;
    if (!ok) { idbRequest(db, 'readwrite', (s) => s.delete(CACHE.id)).catch(() => {}); return null; }
    return e;
  } catch (err) {
    return null;
  } finally {
    if (db) setTimeout(() => { try { db.close(); } catch (err) { /* already closed */ } }, 0);
  }
}
// Written once the scene is up (idle), replacing whatever was there; failures (quota, private mode) ignored.
function cacheWrite(entry) {
  const run = async () => {
    let db;
    try {
      db = await openCacheDB();
      await idbRequest(db, 'readwrite', (s) => { s.clear(); return s.put(entry, CACHE.id); });
    } catch (err) {
      /* no cache this time */
    } finally {
      if (db) try { db.close(); } catch (err) { /* already closed */ }
    }
  };
  const idle = typeof requestIdleCallback === 'function' ? (f) => requestIdleCallback(f, { timeout: 8000 }) : (f) => setTimeout(f, 3000);
  setTimeout(() => idle(run), 2500);
}

// ---------------------------------------------------------------- module
export async function create(ctx) {
  const { env, quality, camera } = ctx;
  const t0 = performance.now();
  const progress = (f) => { try { ctx.progress(f); } catch { /* the loader is optional */ } };
  progress(0.02);
  const tier = (quality && quality.tier) || 'medium';
  const cellPx = CELL_PX[tier] || CELL_PX.medium;
  const geo = createGeology();
  const texturesReady = loadRockTextures(quality).catch(() => null);
  const qspec = worldGridSpec(QGRID.box, QGRID.voxel);
  const camP = VIEW.position;
  const cellAngle = (2 * Math.tan((VIEW.fov * Math.PI) / 360) * VIEW.refAspect) / 1600 * cellPx;
  // analytic field with the mesh's distance-based detail (exact; ≈ 5 µs) — used outside the query grid
  const analytic = (x, y, z) => {
    const dx = x - camP[0], dy = y - camP[1], dz = z - camP[2];
    return geo.sdf(x, y, z, Math.max(0.02, Math.sqrt(dx * dx + dy * dy + dz * dz) * cellAngle));
  };

  // ---- the cache and the workers RACE: IndexedDB can take a second or more to open on a busy machine
  // (and is empty on a first visit), so meshing never waits for it. A valid entry that arrives before
  // the workers finish wins (they are stopped); otherwise the fresh result is used and stored.
  const useCache = !(env.params && env.params.get('rockcache') === '0') && typeof indexedDB !== 'undefined';
  const tc = performance.now();
  let cacheMs = 0, key = null;
  const cachePromise = useCache
    ? (async () => {
      try { key = await cacheKey(cellPx); } catch (err) { return null; }
      const e = await cacheRead(key, qspec);
      cacheMs = Math.round(performance.now() - tc);
      return e;
    })()
    : Promise.resolve(null);

  const tasks = buildTasks(cellPx);
  let mode = 'workers', pool = null, results = null;
  let meshPromise;
  try {
    if (typeof Worker === 'undefined') throw new Error('no Worker support');
    pool = createWorkerPool(tasks.length);
    meshPromise = pool.run(tasks, (f) => progress(0.05 + 0.8 * f));
  } catch (err) {
    meshPromise = Promise.reject(err);
  }
  meshPromise = meshPromise.catch(async (err) => {
    if (err && err.cancelled) return null;   // the cache won; nothing to mesh
    console.warn('[cave] worker meshing unavailable, meshing on the main thread:', err && err.message);
    if (pool) { pool.close(); pool = null; }
    mode = 'main';
    return runOnMainThread(geo, tasks, progress);
  });
  const NEVER = new Promise(() => {});
  const first = await Promise.race([
    cachePromise.then((e) => (e ? { cached: e } : NEVER), () => NEVER),
    meshPromise.then((r) => ({ results: r })),
  ]);

  let asm, hullRes, mapRes, qgrid, sky = { ms: 0, traced: 0, where: 'cache' };
  if (first.cached) {
    if (pool) { pool.close(); pool = null; }
    mode = 'cache';
    const c = first.cached;
    asm = { pos: c.pos, nor: c.nor, att: c.att, mac: c.mac, chunks: c.chunks, counts: c.counts };
    hullRes = c.hull; mapRes = c.map; qgrid = c.qgrid;
    progress(0.95);
  } else {
    results = first.results;
    // ---- merge the frustum slabs (near → far) and split the triangles into spatial chunks
    asm = assembleChunks(tasks, results);
    hullRes = results.find((r) => r.type === 'hull');
    mapRes = results.find((r) => r.type === 'map');
    qgrid = new Int16Array(qspec.nx * qspec.ny * qspec.nz);
    for (const r of results) if (r.type === 'qgrid') qgrid.set(r.values, r.k0 * qspec.nx * qspec.ny);
    // ---- the sand's sky-visibility rule on every cove vertex (over the query grid; open sky outside it)
    sky = null;
    if (pool) {
      try { sky = await bakeSkyInPool(pool, asm, qspec, qgrid, (f) => progress(0.86 + 0.09 * f)); } catch (err) { sky = null; }
      pool.close(); pool = null;
    }
    if (!sky || !sky.traced) sky = await bakeSky(asm, createGridSampler(qspec, qgrid, () => 1e4), ctx);
    progress(0.95);
    // ---- store it for the next visit (once the key is known; written when the page is idle)
    const entry = {
      pos: asm.pos, nor: asm.nor, att: asm.att, mac: asm.mac, chunks: asm.chunks, counts: asm.counts,
      hull: { positions: hullRes.positions, indices: hullRes.indices },
      map: { width: mapRes.width, height: mapRes.height, halfs: mapRes.halfs }, qgrid,
    };
    if (useCache) cachePromise.then(() => { if (key) cacheWrite({ key, ...entry }); }, () => {});
  }
  const meshMs = performance.now() - t0;

  // ---- the meshes: one shared vertex buffer, one index per chunk
  const group = new THREE.Group();
  group.name = 'cave';
  const rockMat = createRockMaterial(env, { baked: true, strata: geo.strata, pools: geo.places.pools, cobbles: geo.places.cobbles });
  const aPos = new THREE.BufferAttribute(asm.pos, 3), aNor = new THREE.BufferAttribute(asm.nor, 3), aRock = new THREE.BufferAttribute(asm.att, 4, true);
  const aRockM = new THREE.BufferAttribute(asm.mac, 4, true);
  const rockMeshes = [], geometries = [];
  for (const c of asm.chunks) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', aPos); g.setAttribute('normal', aNor); g.setAttribute('aRock', aRock); g.setAttribute('aRockM', aRockM);
    g.setIndex(new THREE.BufferAttribute(c.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.sphere[0], c.sphere[1], c.sphere[2]), c.sphere[3]);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(c.box[0], c.box[1], c.box[2]), new THREE.Vector3(c.box[3], c.box[4], c.box[5]));
    geometries.push(g);
    const m = new THREE.Mesh(g, rockMat);
    m.name = `cove-rock:${c.name}`;
    m.castShadow = c.casts;
    m.receiveShadow = true;
    m.frustumCulled = true;       // the water's band cameras and the shadow camera skip what they cannot see
    m.renderOrder = ROCK_RENDER_ORDER;
    m.matrixAutoUpdate = false;
    group.add(m);
    rockMeshes.push(m);
  }

  // ---- the shadow hull: casts shadows from rock outside the frame, never drawn (no colour, no depth; its
  // depth test always fails, so the main pass rejects its fragments before shading — the shadow pass uses
  // its own depth material), kept out of the water reflection (NO_REFLECT layer)
  let hull = null;
  if (hullRes && hullRes.indices.length) {
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hullRes.positions, 3));
    hg.setIndex(new THREE.BufferAttribute(hullRes.indices, 1));
    hg.computeBoundingSphere();
    const devView = !!(env.flags && env.flags.cam);
    const hullMat = devView ? createRockMaterial(env, {}) : new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthFunc: THREE.NeverDepth });
    hullMat.side = THREE.FrontSide;
    hull = new THREE.Mesh(hg, hullMat);
    hull.name = 'cove-rock-shadow-hull';
    hull.castShadow = true;
    hull.receiveShadow = devView;
    hull.matrixAutoUpdate = false;
    if (!devView) hull.layers.set(LAYERS.NO_REFLECT);
    group.add(hull);
  }

  // ---- world queries: the query grid (0.75 m, trilinear, cm precision) answers almost every sibling
  // query in nanoseconds; the analytic field elsewhere
  const sampleGrid = createGridSampler(qspec, qgrid, analytic);
  // the story objects' footholds (the telescope's bench, the sketchbook's pan) are finer than the grid:
  // queries there take the exact field, so props bisecting env.rockSDF land on the drawn surface
  const TEL = STORY.telescope.at, SKB = STORY.sketchbook.at;
  const story = (x, y, z) => (Math.abs(x - TEL[0]) < 1.7 && Math.abs(z - TEL[2]) < 1.7 && y > 2.0 && y < 4.2)
    || (Math.abs(x - SKB[0]) < 1.5 && Math.abs(z - SKB[2]) < 1.3 && y > 0.4 && y < 1.7);
  const queries = { calls: 0 };
  const rockSDF = (x, y, z) => { queries.calls++; return story(x, y, z) ? analytic(x, y, z) : sampleGrid(x, y, z); };
  function ceilingAt(x, z) {
    let y = 0.25, d = rockSDF(x, y, z), guard = 0;
    while (d < 0 && y < 60 && guard++ < 400) { y += Math.max(-d, 0.2); d = rockSDF(x, y, z); }
    while (y < 60 && guard++ < 800) {
      const step = Math.max(d * 0.7, 0.12);
      const y2 = y + step, d2 = rockSDF(x, y2, z);
      if (d2 < 0) {
        let a = y, b = y2;
        for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (rockSDF(x, m, z) < 0) b = m; else a = m; }
        return (a + b) / 2;
      }
      y = y2; d = d2;
    }
    return Infinity;
  }
  env.rockSDF = rockSDF;

  const map = new THREE.DataTexture(mapRes.halfs, mapRes.width, mapRes.height, THREE.RedFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  map.name = 'rockDist';
  if (!env.maps) env.maps = { bounds: MAP_BOUNDS };
  env.maps.rockDist = map;

  await Promise.race([texturesReady, new Promise((r) => setTimeout(r, 6000))]);
  progress(1);

  const k = asm.counts;
  const stats = {
    mode, tier, cellPx, meshMs: Math.round(meshMs), totalMs: Math.round(performance.now() - t0),
    cache: useCache ? { hit: mode === 'cache', ms: cacheMs, key } : 'off',
    skyBakeMs: sky.ms, skyTraced: sky.traced, skyBakeIn: sky.where,
    evals: k.evals, evalCpuMs: k.evalMs, bakeCpuMs: k.bakeMs, slabs: tasks.filter((t) => t.type === 'slab').length,
    tasks: results ? results.map((r) => `${r.type}:${Math.round(r.ms || 0)}@${r.at || 0}`).join(' ') : '',
    triangles: k.ni / 3, culledTriangles: k.culled, vertices: k.nv, hullTriangles: hullRes ? hullRes.indices.length / 3 : 0,
    chunks: Object.fromEntries(asm.chunks.map((c) => [c.name, c.index.length / 3])),
  };

  // which side strips the visible frame reaches (env.view from the camera module; else the projection)
  const sideL = rockMeshes.find((m) => m.name === 'cove-rock:side-l'), sideR = rockMeshes.find((m) => m.name === 'cove-rock:side-r');
  const tanH0 = Math.tan((VIEW.fov * Math.PI) / 360) * VIEW.refAspect;
  function updateSides() {
    let l = 0, r = 1;
    const v = env.view;
    if (v && v.frame && v.refRect && v.refRect.w > 0) {
      l = (v.frame.x0 - v.refRect.x) / v.refRect.w; r = (v.frame.x1 - v.refRect.x) / v.refRect.w;
    } else if (camera && camera.projectionMatrix) {
      const e = camera.projectionMatrix.elements;
      l = 0.5 + ((-1 + e[8]) / e[0]) / (2 * tanH0); r = 0.5 + ((1 + e[8]) / e[0]) / (2 * tanH0);
    }
    if (sideL) sideL.visible = l < -0.004;
    if (sideR) sideR.visible = r > 1.004;
  }
  updateSides();

  let terrainTex = null;
  return {
    object: group,
    chunks: rockMeshes,
    rockSDF,
    ceilingAt,
    createRockMaterial: (e = env, opts) => createRockMaterial(e, opts),
    stats,
    queries,      // how many env.rockSDF calls siblings made (cheap counter, for profiling)
    geology: geo,
    update() {
      const t = env.maps && env.maps.terrainHeight;
      if (t !== terrainTex) { terrainTex = t || null; rockMat.userData.setTerrain(terrainTex); }
      updateSides();
    },
    dispose() {
      for (const g of geometries) g.dispose();
      rockMat.dispose();
      if (hull) { hull.geometry.dispose(); hull.material.dispose(); }
      map.dispose();
    },
  };
}
