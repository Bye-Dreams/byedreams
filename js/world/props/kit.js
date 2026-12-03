// Geometry toolkit for the storytelling objects.
//
// * Primitive generators return indexed BufferGeometries (smooth normals, UVs in 0..1 unless noted).
// * `Parts` bakes a transform, a per-vertex colour and the `aFx` attribute into each part and merges
//   every part that shares a material key into ONE mesh, so all three objects together cost one draw
//   call per material:
//     aFx (vec4) = (object slot, y, z, w)
//       slot   → uHover[slot] in the shared material patch (materials.js): the faint hover rim
//       y      → 'atlas' / 'stone': roughness multiplier · 'char': bark amount (0 driftwood … 1 bark)
//       z      → 'atlas' / 'stone': metalness · 'char': char amount (0 bare wood … 1 charred)
//       w      → 'atlas': flutter weight (page corner / hanging cap moves in gusts)
//                'char': heat (where the wood / ash glows once the fire is lit)
//     aAo (float) = baked local ambient occlusion 0..1 (contact with the sand / rock, the gutter of
//       the open book, the inside of the fire ring); the shared material patch multiplies the
//       indirect light by it and by the object's sky visibility (materials.js)
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createNoise } from '../../lib/noise.js';
import { mulberry32 } from '../../lib/util.js';

/** Object slots: index into the shared uHover uniform array. */
export const SLOT = { telescope: 0, sketchbook: 1, campfire: 2, none: 3 };
export const SLOT_COUNT = 4;

const _c = new THREE.Color();
/** Colour → linear [r, g, b] × k. Accepts an sRGB hex / CSS string, a THREE.Color or a linear array. */
export function rgb(c, k = 1) {
  if (Array.isArray(c)) return [c[0] * k, c[1] * k, c[2] * k];
  if (c && c.isColor) return [c.r * k, c.g * k, c.b * k];
  _c.set(c);
  return [_c.r * k, _c.g * k, _c.b * k];
}
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** Matrix4 from position, Euler rotation and scale (number or [x, y, z]). */
export function xf(at = [0, 0, 0], rot = [0, 0, 0], scale = 1, order = 'XYZ') {
  _e.set(rot[0], rot[1], rot[2], order);
  _q.setFromEuler(_e);
  if (typeof scale === 'number') _s.set(scale, scale, scale); else _s.set(scale[0], scale[1], scale[2]);
  return new THREE.Matrix4().compose(_p.set(at[0], at[1], at[2]), _q, _s);
}

const _Y = new THREE.Vector3(0, 1, 0);
export const v3 = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(a[0], a[1], a[2]));

/** Matrix mapping a Y-aligned, origin-centred part of height `len` onto the segment a → b. */
export function span(a, b, roll = 0) {
  const A = v3(a), B = v3(b);
  const d = new THREE.Vector3().subVectors(B, A);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(_Y, d.multiplyScalar(1 / len));
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(_Y, roll));
  return { m: new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), len };
}

/** Matrix whose local +Y runs along unit `dir`, with local +Z as close as possible to `up`, at `pos`. */
export function axisFrame(pos, dir, up = [0, 1, 0]) {
  const y = v3(dir).normalize();
  const z = v3(up);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(v3(pos));
}

// ------------------------------------------------------------------------------------------ primitives
/** Cylinder along Y centred on the origin (UVs: u around, v along). */
export function cyl(r0, r1, len, { radial = 10, rows = 1, open = false } = {}) {
  return new THREE.CylinderGeometry(r1, r0, len, radial, rows, open);
}

/** Round member from a (radius ra) to b (radius rb): { geo, m } for Parts.add. */
export function dowel(a, b, ra, rb, opts = {}) {
  const s = span(a, b);
  return { geo: cyl(ra, rb, s.len, opts), m: s.m };
}

/**
 * Lathe of an [r, y] profile around Y. UVs: u around, v = arc length along the profile / total.
 * maxStep: subdivide long profile segments (more rings → room for per-vertex wear colour).
 */
export function lathe(profile, { segs = 16, maxStep = Infinity } = {}) {
  const pts = [];
  profile.forEach(([r, y], i) => {
    const p = new THREE.Vector2(Math.max(r, 1e-4), y);
    if (i > 0) {
      const q = pts[pts.length - 1], n = Math.ceil(p.distanceTo(q) / maxStep);
      for (let k = 1; k < n; k++) pts.push(q.clone().lerp(p, k / n));
    }
    pts.push(p);
  });
  const g = new THREE.LatheGeometry(pts, segs);
  let acc = 0;
  const lenAt = [0];
  for (let i = 1; i < pts.length; i++) { acc += pts[i].distanceTo(pts[i - 1]); lenAt.push(acc); }
  const a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i), lenAt[i % pts.length] / Math.max(acc, 1e-6));
  return g;
}

/** Tube along a Catmull-Rom path through `points` (UVs: u along, v around). */
export function tube(points, radius, { segs = 16, radial = 5, tension = 0.5 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(v3), false, 'catmullrom', tension);
  return new THREE.TubeGeometry(curve, segs, radius, radial, false);
}

/** Torus in the XY plane (axis along Z). */
export function torus(R, r, { radial = 6, tubular = 18, arc = Math.PI * 2 } = {}) {
  return new THREE.TorusGeometry(R, r, radial, tubular, arc);
}

/**
 * Rounded stone: a noise-displaced, squashed icosphere (welded, smooth normals). `flat` > 0 flattens
 * the top toward a plane (a worn, flat-topped rock); `sink` is how far the caller will bury it.
 */
export function stone(radius, seed, { detail = 2, squash = [1, 0.7, 1], rough = 0.18, flat = 0 } = {}) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const n = createNoise(seed);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = 1 + rough * n.fbm3(x * 1.3 + seed * 0.37, y * 1.3, z * 1.3, 3) + 0.05 * n.perlin3(x * 4, y * 4, z * 4);
    x *= d; y *= d; z *= d;
    if (flat > 0 && y > 0) y = y * (1 - flat) + flat * Math.min(y, 0.55 + 0.04 * n.perlin3(x * 3, 5, z * 3));
    p.setXYZ(i, x * radius * squash[0], y * radius * squash[1], z * radius * squash[2]);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * A broken stone: a weathered cobble (noise-displaced sphere) split along `cuts` random planes, so it
 * has flat, sharp-edged fracture faces where a plane cuts and a rounded, pitted cortex elsewhere — the
 * look of fire-ring rocks gathered from a limestone shore (heat spalls them too). `userData.cut` holds
 * a per-vertex flag (1 = on a fresh fracture face: paler, less weathered) for the caller's colouring.
 *   cuts: number of fracture planes · depth: [min, max] plane distance from the centre (fraction of the
 *   radius; smaller = a bigger flat face) · round: cortex noise amplitude · squash: [x, y, z] scale
 */
export function brokenStone(radius, seed, { detail = 2, squash = [1, 0.75, 1], cuts = 3, depth = [0.5, 0.82], round = 0.16 } = {}) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const rand = mulberry32(seed * 7919 + 13);
  const n = createNoise(seed);
  const planes = [];
  for (let k = 0; k < cuts; k++) {
    // fracture normals spread over the upper / side hemisphere (the buried underside never shows)
    const az = rand() * Math.PI * 2, el = (rand() * 1.1 - 0.25);
    planes.push({ nx: Math.cos(el) * Math.cos(az), ny: Math.sin(el), nz: Math.cos(el) * Math.sin(az), d: depth[0] + rand() * (depth[1] - depth[0]) });
  }
  const p = g.attributes.position;
  const onCut = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let r = 1 + round * n.fbm3(x * 1.4 + seed * 0.37, y * 1.4, z * 1.4, 3) + 0.035 * n.perlin3(x * 5, y * 5, z * 5);
    let cut = 0;
    for (const pl of planes) {
      const c = x * pl.nx + y * pl.ny + z * pl.nz;
      if (c <= 0.05) continue;
      const rp = pl.d / c;
      if (rp < r) { r = rp; cut = 1; }
    }
    // a fresh fracture face is not a mirror: shallow conchoidal ripples
    if (cut) r *= 1 + 0.018 * n.perlin3(x * 7 + 3, y * 7, z * 7);
    onCut[i] = cut;
    p.setXYZ(i, x * r * radius * squash[0], y * r * radius * squash[1], z * r * radius * squash[2]);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  // hard edges where a fracture face meets the cortex (normals creased above ~35°), smooth elsewhere
  const index = g.index.array;
  const out = toCreasedNormals(g, 0.62);
  const cut = new Float32Array(index.length);
  for (let k = 0; k < index.length; k++) cut[k] = onCut[index[k]];
  out.userData.cut = cut;     // per vertex: 1 on a fracture face (Parts colour fns get the vertex index)
  g.dispose();
  return out;
}

/**
 * A piece of wood along a Catmull-Rom path: an irregular, tapering cross-section (never a clean
 * cylinder), optional bark furrows, capped ends. UVs are in METRES for the 'char' material's
 * procedural bark / grain / char-crack pattern: u along the grain, v around the circumference.
 * The caps are untextured (UV −1: vertex colour only — end grain or a charred stump); their vertices
 * start at `userData.capStart`.
 *   radiusAt(t, p) → radius at path parameter t (0..1) and world point p (e.g. thinner where it burnt)
 *   furrows: bark ridge count around (0 = smooth driftwood) · flat: cross-section ovality
 */
export function logGeo(points, radiusAt, { radial = 10, rows = 16, seed = 1, furrows = 0, furrowDepth = 0.12, flat = 0.12 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(v3), false, 'catmullrom', 0.5);
  const frames = curve.computeFrenetFrames(rows, false);
  const len = curve.getLength();
  const n = createNoise(seed);
  const P = [], U = [], I = [];
  const c = new THREE.Vector3(), d = new THREE.Vector3();
  const ring = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    curve.getPointAt(t, c);
    const N = frames.normals[i], B = frames.binormals[i];
    const r0 = radiusAt(t, c);
    ring.push(c.clone());
    for (let j = 0; j <= radial; j++) {
      const a = (j % radial) / radial * Math.PI * 2;
      let r = r0 * (1 + flat * Math.cos(2 * a + seed) + 0.09 * n.perlin2(Math.cos(a) * 1.3 + t * 5, Math.sin(a) * 1.3 + seed));
      if (furrows > 0) r *= 1 - furrowDepth * Math.pow(Math.abs(Math.sin(a * furrows * 0.5 + 0.6 * n.perlin2(t * 9, seed + 3))), 3);
      d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      P.push(c.x + d.x * r, c.y + d.y * r, c.z + d.z * r);
      U.push(t * len, (j / radial) * Math.PI * 2 * r0);
    }
  }
  const W = radial + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * W + j, b = a + 1, cc = a + W, dd = cc + 1;
      I.push(a, b, cc, b, dd, cc);      // (around) × (along) = outward
    }
  }
  // end caps: a fan around the ring centre, untextured
  for (const [i, flip] of [[0, true], [rows, false]]) {
    const centre = P.length / 3;
    const tan = curve.getTangentAt(i / rows).multiplyScalar(flip ? -1 : 1);
    P.push(ring[i].x + tan.x * 0.004, ring[i].y + tan.y * 0.004, ring[i].z + tan.z * 0.004);
    U.push(-1, -1);
    const start = P.length / 3;
    for (let j = 0; j < radial; j++) { const k = (i * W + j) * 3; P.push(P[k], P[k + 1], P[k + 2]); U.push(-1, -1); }
    for (let j = 0; j < radial; j++) {
      const a = start + j, b = start + ((j + 1) % radial);
      if (flip) I.push(centre, b, a); else I.push(centre, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  g.userData.capStart = (rows + 1) * W;     // vertex index where the two end caps begin
  // the UV seam duplicates a column of vertices: average their normals so no seam shows
  const nr = g.attributes.normal;
  for (let i = 0; i <= rows; i++) {
    const a = i * W, b = i * W + radial;
    const x = nr.getX(a) + nr.getX(b), y = nr.getY(a) + nr.getY(b), z = nr.getZ(a) + nr.getZ(b), l = Math.hypot(x, y, z) || 1;
    nr.setXYZ(a, x / l, y / l, z / l); nr.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/**
 * Lofted surface over a (cols × rows) grid of points from fn(i, j) → [x, y, z]; UVs from uvFn(i, j)
 * (defaults to grid fractions). `flip` reverses the winding.
 */
export function grid(cols, rows, fn, { uvFn = null, flip = false } = {}) {
  const P = [], U = [], I = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const p = fn(i, j);
      P.push(p[0], p[1], p[2]);
      const t = uvFn ? uvFn(i, j) : [i / cols, j / rows];
      U.push(t[0], t[1]);
    }
  }
  const W = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** Remap a geometry's 0..1 UVs into the atlas rectangle r = [u0, v0, u1, v1] (optionally rotated 90°). */
export function toRegion(geo, r, { rotate = false, inset = 0.004 } = {}) {
  const a = geo.attributes.uv;
  const u0 = r[0] + inset, v0 = r[1] + inset, du = r[2] - r[0] - 2 * inset, dv = r[3] - r[1] - 2 * inset;
  for (let i = 0; i < a.count; i++) {
    let u = Math.min(1, Math.max(0, a.getX(i))), v = Math.min(1, Math.max(0, a.getY(i)));
    if (rotate) { const t = u; u = v; v = t; }
    a.setXY(i, u0 + u * du, v0 + v * dv);
  }
  return geo;
}

// ------------------------------------------------------------------------------------------ Parts
const IDENTITY = new THREE.Matrix4();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();

/**
 * Accumulates parts per material key and merges them.
 *   add(key, geometry, { m | at/rot/scale/order, slot, color, rough, metal, extra, textured })
 *     color: sRGB hex | THREE.Color | linear [r,g,b] | fn(p, n, i) → linear [r,g,b]
 *            (p, n after `m`; i = the source geometry's vertex index)
 *     rough: aFx.y (roughness multiplier, or bark amount for 'char') · metal: aFx.z (metalness, or
 *            char amount for 'char') · extra: aFx.w · ao: aAo (local ambient occlusion, default 1)
 *            — each a number or fn(p, n, i)
 *     textured: false → UVs set to −1 (the atlas material then skips its texture for this part)
 *   build(materials, opts) → THREE.Group with one Mesh per material key.
 */
export class Parts {
  constructor() { this.lists = new Map(); this.triangles = 0; }

  add(key, geo, o = {}) {
    const m = o.m || (o.at || o.rot || o.scale ? xf(o.at, o.rot, o.scale ?? 1, o.order) : IDENTITY);
    _m3.getNormalMatrix(m);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    const n = pos.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
    const C = new Float32Array(n * 3), F = new Float32Array(n * 4), A = new Float32Array(n);
    const colFn = typeof o.color === 'function' ? o.color : null;
    const col = colFn ? null : rgb(o.color ?? 0xffffff);
    const fn = (val, dflt) => (typeof val === 'function' ? val : () => val ?? dflt);
    const slot = o.slot ?? SLOT.none, roughF = fn(o.rough, 1), metalF = fn(o.metal, 0), extraF = fn(o.extra, 0), aoF = fn(o.ao, 1);
    const untextured = o.textured === false;     // atlas material: UV.x < 0 → vertex colour only
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(m);
      _n.fromBufferAttribute(nor, i).applyMatrix3(_m3).normalize();
      P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      N[i * 3] = _n.x; N[i * 3 + 1] = _n.y; N[i * 3 + 2] = _n.z;
      if (untextured) { U[i * 2] = -1; U[i * 2 + 1] = -1; } else if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
      const c = colFn ? colFn(_v, _n, i) : col;
      C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2];
      F[i * 4] = slot; F[i * 4 + 1] = roughF(_v, _n, i); F[i * 4 + 2] = metalF(_v, _n, i); F[i * 4 + 3] = extraF(_v, _n, i);
      A[i] = Math.min(1, Math.max(0, aoF(_v, _n, i)));
    }
    let I;
    if (geo.index) I = Uint32Array.from(geo.index.array);
    else { I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; }
    if (m.determinant() < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    if (!this.lists.has(key)) this.lists.set(key, []);
    this.lists.get(key).push({ P, N, U, C, F, A, I });
    this.triangles += I.length / 3;
    geo.dispose();
    return this;
  }

  /** Merge into one Mesh per material key (the parts are emptied). */
  build(materials, { cast = true, receive = true, name = 'parts' } = {}) {
    const group = new THREE.Group();
    group.name = name;
    for (const [key, list] of this.lists) {
      const mat = materials[key];
      if (!mat) throw new Error(`props: unknown material "${key}"`);
      const mesh = new THREE.Mesh(mergeParts(list), mat);
      mesh.name = `${name}:${key}`;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      group.add(mesh);
    }
    this.lists.clear();
    return group;
  }
}

function mergeParts(list) {
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.P.length / 3; ni += p.I.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2);
  const C = new Float32Array(nv * 3), F = new Float32Array(nv * 4), A = new Float32Array(nv);
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let ov = 0, oi = 0;
  for (const p of list) {
    const n = p.P.length / 3;
    P.set(p.P, ov * 3); N.set(p.N, ov * 3); U.set(p.U, ov * 2); C.set(p.C, ov * 3); F.set(p.F, ov * 4); A.set(p.A, ov);
    for (let i = 0; i < p.I.length; i++) I[oi + i] = p.I[i] + ov;
    ov += n; oi += p.I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aFx', new THREE.BufferAttribute(F, 4));
  g.setAttribute('aAo', new THREE.BufferAttribute(A, 1));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
