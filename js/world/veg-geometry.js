// Merged-geometry builder for the vegetation (one draw call per material).
//
//   const acc = new VegAcc()
//   acc.vertex(p, n, uv, col, wind)  → index      p, n: [x,y,z] · uv: [u,v] · col: [r,g,b] (multiplies the map)
//   acc.tri(a, b, c) / acc.quad(a, b, c, d)
//   acc.leaf(atlasLeaf, base, dir, normal, length, col, wind, { fold })
//        a textured leaf card: the leaf's petiole at `base`, its tip `length` metres along `dir`, its face
//        turned toward `normal` (the card width follows the leaf's aspect in the atlas). `fold` (radians)
//        creases it along the midrib (3 columns instead of 2). `curl` droops the blade toward its tip;
//        `upNormal` (0..1) bends the shading normals toward world up (ground cover shades like the sand).
//   acc.mesh(geometry, matrix, col, windFn)     append a (GLB) geometry; windFn(worldPos, local) → wind
//   acc.sky = v                                 ambient visibility (0..1) given to the vertices added from now on
//                                               (sky visibility on the sand, occlusion inside a leaf mass;
//                                               default 1) → aSky, indirect light only (veg-materials.js)
//   acc.toGeometry()                            BufferGeometry: position, normal, uv, color, aWind, aWind2, aSky
//
// Wind attributes (veg-materials.js windOffset):
//   aWind  = (primary bend weight, secondary bend weight, phase, primary amplitude m)
//   aWind2 = (flutter weight, secondary amplitude m, secondary frequency Hz, lag s)
// W(...) packs them: W(primary, secondary, phase, ampP, flutter, ampS, freq, lag).
import * as THREE from 'three';

export const W = (p = 0, s = 0, phase = 0, ampP = 0, flutter = 0, ampS = 0, freq = 0.8, lag = 0) => [p, s, phase, ampP, flutter, ampS, freq, lag];

const tv = new THREE.Vector3(), tn = new THREE.Vector3(), nm = new THREE.Matrix3();

export class VegAcc {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.w1 = []; this.w2 = []; this.ao = []; this.idx = []; this.sky = 1; }
  get count() { return this.pos.length / 3; }
  vertex(p, n, uv, col, w) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.col.push(col[0], col[1], col[2]);
    this.w1.push(w[0], w[1], w[2], w[3]);
    this.w2.push(w[4], w[5], w[6], w[7]);
    this.ao.push(this.sky);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }

  // Leaf card from an atlas entry { base:[u,v], tip:[u,v], halfW (uv units) } (glTF uv convention).
  leaf(L, base, dir, normal, length, col, wind, { fold = 0, curl = 0, upNormal = 0 } = {}) {
    const d = tv.set(dir[0], dir[1], dir[2]).normalize();
    const n0 = tn.set(normal[0], normal[1], normal[2]);
    const side = new THREE.Vector3().crossVectors(d, n0).normalize();
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    const nrm = new THREE.Vector3().crossVectors(side, d).normalize();
    const du = L.tip[0] - L.base[0], dv = L.tip[1] - L.base[1];
    const luv = Math.hypot(du, dv);
    const pu = -dv / luv * L.halfW, pv = du / luv * L.halfW;      // uv perpendicular, half width
    const halfWm = length * (L.halfW / luv);
    const rows = curl ? 3 : 1;
    const cols = fold ? 3 : 2;
    const first = this.count;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const bend = curl * t * t;                                    // the blade droops toward its tip
      const cx = base[0] + (d.x * Math.cos(bend) - nrm.x * Math.sin(bend)) * length * t;
      const cy = base[1] + (d.y * Math.cos(bend) - nrm.y * Math.sin(bend)) * length * t;
      const cz = base[2] + (d.z * Math.cos(bend) - nrm.z * Math.sin(bend)) * length * t;
      for (let c = 0; c < cols; c++) {
        const k = cols === 3 ? c - 1 : c * 2 - 1;                   // -1 … 1 across
        const drop = cols === 3 && c !== 1 ? Math.sin(fold) * halfWm : 0;
        const wk = cols === 3 && c !== 1 ? Math.cos(fold) : 1;
        const p = [cx + side.x * k * halfWm * wk - nrm.x * drop, cy + side.y * k * halfWm * wk - nrm.y * drop, cz + side.z * k * halfWm * wk - nrm.z * drop];
        const uv = [L.base[0] + du * t + pu * k, L.base[1] + dv * t + pv * k];
        // soft normals: the card normal, bent a little outward across the blade (rounder shading); ground
        // cover bends them toward world up (upNormal 0..1), so it shades like the sand it lies on
        const nn = [nrm.x + side.x * k * 0.25, nrm.y + side.y * k * 0.25 + 0.1, nrm.z + side.z * k * 0.25];
        const l0 = Math.hypot(nn[0], nn[1], nn[2]);
        nn[0] = nn[0] / l0 * (1 - upNormal); nn[1] = nn[1] / l0 * (1 - upNormal) + upNormal; nn[2] = nn[2] / l0 * (1 - upNormal);
        const l = Math.hypot(nn[0], nn[1], nn[2]);
        const ww = wind.slice();
        ww[1] *= 0.6 + 0.4 * t; ww[4] *= t;                         // tips move more than the petiole
        this.vertex(p, [nn[0] / l, nn[1] / l, nn[2] / l], uv, col, ww);
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) {
      const a = first + r * cols + c;
      this.quad(a, a + 1, a + cols + 1, a + cols);
    }
  }

  // Append a geometry (position, normal, uv) transformed by `matrix`.
  mesh(geo, matrix, col, windFn) {
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), u = geo.getAttribute('uv');
    nm.getNormalMatrix(matrix);
    const first = this.count;
    const lp = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      lp.fromBufferAttribute(p, i);
      tv.copy(lp).applyMatrix4(matrix);
      tn.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.vertex([tv.x, tv.y, tv.z], [tn.x, tn.y, tn.z], u ? [u.getX(i), u.getY(i)] : [0, 0], col, windFn(tv, lp));
    }
    const ix = geo.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(first + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(first + i);
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.w1, 4));
    g.setAttribute('aWind2', new THREE.Float32BufferAttribute(this.w2, 4));
    g.setAttribute('aSky', new THREE.Float32BufferAttribute(this.ao, 1));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Leaves inside the scanned plant textures (Poly Haven GLBs), in glTF uv (origin top-left):
// petiole base, tip and half width. Measured from the alpha masks.
const px = (b, t, w) => ({ base: [b[0] / 1024, b[1] / 1024], tip: [t[0] / 1024, t[1] / 1024], halfW: w / 1024 });
export const ATLAS = {
  // anthurium_botany_01: long elliptic glossy leaves (jungle canopy, vine leaves, aroids)
  anthurium: [px([47, 905], [729, 863], 127), px([702, 578], [21, 656], 123), px([495, 161], [1006, 131], 104),
    px([921, 974], [858, 429], 97), px([229, 395], [657, 421], 82), px([33, 124], [461, 149], 82), px([618, 318], [1005, 346], 74)],
  // calathea_orbifolia_01: round leaves (sea grape stand-in: round and leathery)
  calathea: [px([240, 466], [238, 22], 196), px([686, 446], [686, 14], 212), px([684, 950], [684, 530], 212), px([236, 974], [236, 534], 196)],
  // shrub_03: heart-shaped leaves (vines, beach morning glory)
  heart: [px([174, 662], [174, 318], 142), px([628, 954], [628, 618], 138), px([162, 302], [162, 42], 108), px([424, 358], [424, 122], 98),
    px([148, 922], [148, 690], 98), px([518, 602], [518, 390], 84), px([358, 782], [358, 642], 52)],
  // pachira_aquatica_01 leaves: whole palmate rosettes (5–7 leaflets) — the jungle canopy on the arch
  // shoulders. Cards span each rosette's bounding box (the fourth rosette touches a bark strip: unused).
  rosette: [px([256, 550], [256, 45], 215), px([705, 468], [705, 42], 206), px([249, 1008], [249, 470], 229)],
};
