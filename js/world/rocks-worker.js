// Module worker for the rock meshing (no three.js — workers do not see the import map).
//
// Messages in → out:
//   {type:'slab', spec, kb0, kb1, opts}  → {type:'slab', task, positions, normals, attrs, macro, indices, stats}
//   {type:'hull', box, voxel, erode}     → {type:'hull', task, positions, indices, stats}
//   {type:'qgrid', box, voxel, kb0, kb1} → {type:'qgrid', task, k0, values}   (env.rockSDF query grid)
//   {type:'map', bounds, width}          → {type:'map', task, width, height, halfs, min, max}
//   {type:'grid', spec, values}          → (no reply) keeps the assembled query grid for 'sky' tasks
//   {type:'sky', positions, normals, attrs, box}
//                                        → {type:'sky', task, attrs, traced}: the sand's sky-visibility
//                                          rule baked into attrs (.y) over the query grid (open sky
//                                          outside it), for the vertices inside `box`
//   any failure                          → {type:'error', task, message}
// Every reply echoes `task` (the caller's id). Buffers are transferred.
import { createGeology } from './rocks-sdf.js';
import { frustumSlab, hullMesh, queryGridSlab, rockDistMap, createGridSampler, bakeSkyVisibility } from './rocks-mesher.js';
import { shoreSignedDistance } from '../layout.js';

let geo = null;
const getGeo = () => (geo || (geo = createGeology()));
let gridSample = null;
const open = () => 1e4;
const onSand = (x, z) => shoreSignedDistance(x, z) > 0;

self.onmessage = (e) => {
  const m = e.data;
  const t0 = performance.now();
  try {
    if (m.type === 'grid') { gridSample = createGridSampler(m.spec, m.values, open); return; }
    if (m.type === 'sky') {
      if (!gridSample) throw new Error('sky task before the query grid');
      const traced = bakeSkyVisibility(gridSample, onSand, m.positions, m.normals, m.attrs, 0, m.positions.length / 3, m.box);
      self.postMessage({ type: 'sky', task: m.task, ms: performance.now() - t0, attrs: m.attrs, traced }, [m.attrs.buffer]);
      return;
    }
    const g = getGeo();
    if (m.type === 'slab') {
      const r = frustumSlab(g, m.spec, m.kb0, m.kb1, m.opts || {});
      self.postMessage({ type: 'slab', task: m.task, ms: performance.now() - t0, ...r }, [r.positions.buffer, r.normals.buffer, r.attrs.buffer, r.macro.buffer, r.indices.buffer]);
    } else if (m.type === 'hull') {
      const r = hullMesh(g, m.box, m.voxel, m.erode);
      self.postMessage({ type: 'hull', task: m.task, ms: performance.now() - t0, ...r }, [r.positions.buffer, r.indices.buffer]);
    } else if (m.type === 'qgrid') {
      const r = queryGridSlab(g, m.box, m.voxel, m.kb0, m.kb1);
      self.postMessage({ type: 'qgrid', task: m.task, ms: performance.now() - t0, ...r }, [r.values.buffer]);
    } else if (m.type === 'map') {
      const r = rockDistMap((x, z) => g.sdf(x, 0, z, 0.25), m.bounds, m.width);
      self.postMessage({ type: 'map', task: m.task, ms: performance.now() - t0, ...r }, [r.halfs.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', task: m.task, message: String((err && err.stack) || err) });
  }
};
