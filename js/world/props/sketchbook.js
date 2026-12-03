// The sketchbook (Notes entry): a well-used A4-landscape hardback left open on a flat rock in the
// lower-right foreground. Faded olive-grey linen boards (3 mm, their corners lifted by the humidity), a
// thick sewn page block whose pages rise steeply out of a shadowed gutter, bow and curl at the
// fore-edges, the top few sheets of each side fanned and curling up at a corner; aged warm paper with a
// graphite study of this very view (the arch and the two stacks) on the left page and a watercolour of
// the evening over the bay on the right, a ribbon marker trailing over the tail, a pencil across the
// right page and a pale coral pebble holding the left one down. In gusts the right top sheet's free
// corner lifts a further 1–2 cm (atlas material flutter, driven by the shared wind field).
//
//   buildSketchbook(B, { at, yaw }) → { id, slot, center, anchor, proxy, rock }
//
// Seen from the camera (6.4 m away, 12° above its plane, ~37° off the spread's long axis with props.js
// BOOK_TURN: the book is read obliquely from the end of its left page) a flat book is a pale card. What survives that view is the
// SECTION of the open spread — the near page rising to its bow, the dark crease of the gutter, the far
// page rising again — the light caught by the curling sheets (and the shade under them), the tone of
// the drawings (painted upright for this view, atlas.js) and one patch of colour. The gutter, the
// pages under the loose sheets and the inside of the curls carry baked occlusion (aAo), so the crease
// reads in every light; the mid-tone linen never draws a dark outline round the paper.
//
// The book rests on whatever rock is really there: the probe samples the surface under a 5 × 3 grid
// over the cover, the book takes the (gentle, ≤ 8°) slope of that surface and sits on its highest
// point, so a reshaped rock never leaves it floating or buried. When no rock is found under it, a
// flat-topped, half-buried coral limestone rock (≈ 2.1 × 1.7 m, ART_BIBLE §4) is built here instead.
import * as THREE from 'three';
import { SLOT, rgb, mix3, grid, cyl, stone, toRegion } from './kit.js';
import { createProbe } from './place.js';
import { createNoise } from '../../lib/noise.js';
import { smoothstep } from '../../lib/util.js';

const PAGE_W = 0.29, PAGE_D = 0.205, GUTTER = 0.005;            // one page (x across, z depth)
const SQUARE = 0.004;                                            // board overhang around the pages
const BOARD_W = PAGE_W + GUTTER + SQUARE, BOARD_D = PAGE_D + 2 * SQUARE, BOARD_T = 0.003;
const T_LEFT = 0.01, T_RIGHT = 0.008;                            // page-block thickness each side
const MAX_TILT = 8 * Math.PI / 180;
const PAPER = [0.9, 0.86, 0.76];                                 // × the atlas paper: warm off-white, not yellow
const RIBBON = rgb([0.2, 0.035, 0.03]);
// the loose top sheets: fore-edge lift (m) of each, lowest first; the last one carries the drawing
const SHEETS = { [-1]: [0.01, 0.021], [1]: [0.007, 0.014, 0.024] };
const COLS = 26, ROWS = 8;

/** Humidity warp of a board: its free corners lift a few millimetres. ax = distance from the hinge. */
const warp = (ax, z) => 0.0045 * Math.pow(Math.min(1, ax / BOARD_W), 2) * (0.45 + 0.55 * Math.pow(Math.min(1, Math.abs(z) / (BOARD_D / 2)), 2));

/** Height of the open page-block surface above the board at |x| (from the gutter) and z. */
function pageHeight(ax, z, t, noise) {
  const u = Math.min(1, Math.max(0, (ax - GUTTER) / PAGE_W));
  const zz = Math.min(1, Math.abs(z) / (PAGE_D / 2));
  let h = t * (0.2 + 0.8 * smoothstep(0, 0.12, u));                          // block rising out of the gutter
  h += 0.042 * Math.pow(smoothstep(0, 0.22, u), 0.65) * Math.pow(1 - u, 2.0);  // pages bowing up from the spine
  h += 0.011 * Math.pow(smoothstep(0.62, 1, u), 2) * (0.35 + 0.65 * zz * zz);  // cockled, curling fore-edge
  h += 0.0016 * noise.perlin2(ax * 16, z * 19) + 0.0008 * noise.perlin2(ax * 47 + 3, z * 41);   // cockling
  return h + warp(ax, z);
}

/** Extra lift of a loose sheet over the block: it springs up toward its fore-edge, most at one corner. */
const sheetLift = (u, z, lift) => lift * Math.pow(smoothstep(0.3, 1, u), 1.7) * (0.45 + 0.55 * smoothstep(0.08, -0.1, z));

export function buildSketchbook(B, { at, yaw }) {
  const { parts, probe, atlasR: R } = B;
  const slot = SLOT.sketchbook;
  const noise = createNoise(919);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const toW = (lx, lz) => [at[0] + lx * c + lz * s, at[2] - lx * s + lz * c];
  const samples = [];
  for (const lx of [-0.3, -0.15, 0, 0.15, 0.3]) for (const lz of [-0.1, 0, 0.1]) samples.push([lx, lz]);

  // ---- what is under the book? a rock top (≥ 12 cm above the sand), or nothing → build one
  const sand = probe.sand(at[0], at[2]);
  let tops = samples.map(([lx, lz]) => { const [x, z] = toW(lx, lz); return probe.top('sketchbook', x, z, at[1] + 0.35); });
  let rock = null;
  if (tops.filter((y) => y !== null && y >= sand + 0.12).length < samples.length * 0.6) {
    rock = buildRock(B, at, yaw, sand);
    tops = samples.map(([lx, lz]) => { const [x, z] = toW(lx, lz); return rock.probe.top('rock', x, z, at[1] + 0.35); });
  }
  const valid = samples.map((p, i) => [p, tops[i]]).filter(([, y]) => y !== null);
  // least-squares plane y = a + b·lx + d·lz through the samples, slope clamped, lifted onto the highest
  let a = at[1], b = 0, d = 0;
  if (valid.length >= 3) {
    let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxy = 0, szy = 0;
    for (const [[lx, lz], y] of valid) { sx += lx; sz += lz; sy += y; sxx += lx * lx; szz += lz * lz; sxy += lx * y; szy += lz * y; }
    const n = valid.length;
    b = (sxy - sx * sy / n) / Math.max(1e-6, sxx - sx * sx / n);
    d = (szy - sz * sy / n) / Math.max(1e-6, szz - sz * sz / n);
    const lim = Math.tan(MAX_TILT);
    b = Math.max(-lim, Math.min(lim, b)); d = Math.max(-lim, Math.min(lim, d));
    a = Math.max(...valid.map(([[lx, lz], y]) => y - b * lx - d * lz)) + 0.001;
  }
  const nrm = new THREE.Vector3(-b, 1, -d).normalize();              // in the book's yawed frame
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
  q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  const origin = new THREE.Vector3(at[0], a, at[2]);
  const M = new THREE.Matrix4().compose(origin, q, new THREE.Vector3(1, 1, 1));
  const L = (m) => new THREE.Matrix4().multiplyMatrices(M, m);

  // ---- hard covers: open flat, a little warped, their cloth rubbed pale at the corners (atlas)
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(BOARD_W, BOARD_T, BOARD_D, 8, 1, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const ax = p.getX(i) + BOARD_W / 2 + 0.002;                    // distance from the hinge
      p.setXYZ(i, side * ax, p.getY(i) + BOARD_T / 2 + warp(ax, p.getZ(i)), p.getZ(i));
    }
    if (side < 0) { const idx = g.index.array; for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } }
    g.computeVertexNormals();
    toRegion(g, R.cover);
    parts.add('atlas', g, { m: M, slot, color: [1, 1, 1], rough: 0.95, metal: 0, ao: 0.8 });
  }
  {
    const g = cyl(0.0085, 0.0085, BOARD_D, { radial: 10 });          // the rounded spine under the gutter
    toRegion(g, R.cover);
    parts.add('atlas', g, { m: L(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, -0.004, 0)), slot, color: [0.85, 0.85, 0.85], rough: 0.95, metal: 0, ao: 0.6 });
  }

  // ---- page blocks (plain paper under the loose sheets): bowed, cockled top surfaces + their edges.
  //      Occlusion: the gutter crease, and the strip under the sheets that spring up at the fore-edge.
  const gutterAo = (u) => 0.42 + 0.58 * smoothstep(0.0, 0.07, u);
  for (const side of [-1, 1]) {
    const t = side < 0 ? T_LEFT : T_RIGHT;
    const X = (i) => side * (GUTTER + (i / COLS) * PAGE_W);
    const Z = (j) => (j / ROWS - 0.5) * PAGE_D;
    const top = (i, j) => [X(i), BOARD_T + pageHeight(Math.abs(X(i)), Z(j), t, noise), Z(j)];
    // left page: u runs from its outer edge (0) to the gutter (1); right page: gutter (0) to outer edge (1)
    const uv = (i, j) => [side < 0 ? 1 - i / COLS : i / COLS, 1 - j / ROWS];
    const page = grid(COLS, ROWS, (i, j) => top(i, j), { uvFn: uv, flip: side > 0 });   // face up
    toRegion(page, R.blank);
    parts.add('atlas', page, {
      m: M, slot, color: PAPER, rough: 0.94, metal: 0,
      ao: (p, n, k) => { const u = (k % (COLS + 1)) / COLS; return gutterAo(u) * (1 - 0.35 * smoothstep(0.45, 0.95, u)); },
    });
    // fore-edge, head and tail: strips from the board up to the page surface, wound outward
    const strips = [[COLS, (k) => [k, 0]], [COLS, (k) => [k, ROWS]], [ROWS, (k) => [COLS, k]]];
    const cx = side * (GUTTER + PAGE_W / 2);
    for (const [n, idxAt] of strips) {
      const g = grid(n, 1, (k, j) => {
        const [i, jj] = idxAt(k); const p = top(i, jj);
        return j ? p : [p[0], BOARD_T + warp(Math.abs(p[0]), p[2]), p[2]];
      }, { uvFn: (k, j) => [k / n, j] });
      const pa = g.attributes.position, na = g.attributes.normal;
      const out = (pa.getX(0) + pa.getX(n) - 2 * cx) * na.getX(0) + (pa.getZ(0) + pa.getZ(n)) * na.getZ(0);
      if (out < 0) { const idx = g.index.array; for (let k = 0; k < idx.length; k += 3) { const tmp = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = tmp; } g.computeVertexNormals(); }
      toRegion(g, R.edge);
      parts.add('atlas', g, { m: M, slot, color: [0.9, 0.84, 0.72], rough: 0.95, metal: 0, ao: 0.9 });
    }
  }

  // ---- the loose top sheets, fanned: each springs up a little more toward its fore-edge (most at the
  //      head corner, away from the pebble); the top one carries the drawing. Both faces are built, so
  //      a curl turned toward the viewer shows its plain underside.
  const sheetY = (side, k, ax, z) => {
    const t = side < 0 ? T_LEFT : T_RIGHT;
    const u = Math.min(1, Math.max(0, (ax - GUTTER) / PAGE_W));
    return BOARD_T + pageHeight(ax, z, t, noise) + 0.0006 * (k + 1) + sheetLift(u, z, SHEETS[side][k]);
  };
  const inv = new THREE.Matrix4().copy(M).invert();
  const _l = new THREE.Vector3();
  for (const side of [-1, 1]) {
    const lifts = SHEETS[side];
    lifts.forEach((lift, k) => {
      const topSheet = k === lifts.length - 1;
      const X = (i) => side * (GUTTER + 0.002 + (i / COLS) * (PAGE_W - 0.003));
      const Z = (j) => (j / ROWS - 0.5) * (PAGE_D - 0.002);
      const pos = (i, j, under) => [X(i), sheetY(side, k, Math.abs(X(i)), Z(j)) - (under ? 0.0003 : 0), Z(j)];
      const uv = (i, j) => [side < 0 ? 1 - i / COLS : i / COLS, 1 - j / ROWS];
      // flutter: only the right top sheet, its free outer corner (aFx.w > 0)
      const flutter = (p) => {
        if (!(topSheet && side > 0)) return 0;
        _l.copy(p).applyMatrix4(inv);
        const u = (_l.x - GUTTER) / PAGE_W;
        return smoothstep(0.35, 1, u) * (0.3 + 0.7 * smoothstep(0.1, -0.1, _l.z));
      };
      const aoTop = (p, n, i) => {
        const u = (i % (COLS + 1)) / COLS;
        return gutterAo(u) * (topSheet ? 1 : 0.85);
      };
      const upper = grid(COLS, ROWS, (i, j) => pos(i, j, false), { uvFn: uv, flip: side > 0 });
      toRegion(upper, topSheet ? (side < 0 ? R.pageL : R.pageR) : R.blank);
      parts.add('atlas', upper, { m: M, slot, color: PAPER, rough: 0.94, metal: 0, extra: flutter, ao: aoTop });
      // the underside, only where the sheet has left the block (the rest is never seen)
      const C0 = Math.floor(COLS * 0.45);
      const lower = grid(COLS - C0, ROWS, (i, j) => pos(i + C0, j, true), { uvFn: (i, j) => uv(i + C0, j), flip: side < 0 });
      toRegion(lower, R.blank);
      parts.add('atlas', lower, { m: M, slot, color: rgb(PAPER, 0.92), rough: 0.94, metal: 0, extra: flutter, ao: 0.62 });
    });
  }

  // ---- the ribbon marker: out of the head of the spine, across the right page, over the tail edge
  const rightTop = (x, z) => sheetY(1, SHEETS[1].length - 1, x, z);
  {
    const N = 16, w = 0.0035;
    const g = grid(N, 1, (k, j) => {
      const v = k / N;
      const z = -PAGE_D / 2 + v * (PAGE_D + 0.05);
      const x = GUTTER + 0.035 + 0.05 * v + 0.012 * Math.sin(v * 5) + (j ? w : -w);
      if (z <= PAGE_D / 2) return [x, rightTop(x, z) + 0.0012, z];
      const over = (z - PAGE_D / 2) / 0.05;                          // draped over the tail edge
      return [x, (rightTop(x, PAGE_D / 2) + 0.0012) * (1 - over) + 0.001 * over, PAGE_D / 2 + 0.004 + 0.012 * over];
    });
    parts.add('atlas', g, { m: M, slot, textured: false, color: RIBBON, rough: 0.7, metal: 0 });
  }

  // ---- pencil across the right page, resting on the bowed paper; a pale coral pebble on the left page
  {
    const ang = 0.42, len = 0.17, r = 0.0038;
    const px = 0.15, pz = 0.012;
    // lie on the highest point of the top sheet under the pencil's length
    let py = 0;
    for (let k = -4; k <= 4; k++) {
      const t = (k / 4) * len * 0.5, x = px + Math.cos(ang) * t, z = pz - Math.sin(ang) * t;
      py = Math.max(py, rightTop(x, z));
    }
    py += r + 0.0006;
    const P = (m) => L(new THREE.Matrix4().makeTranslation(px, py, pz).multiply(new THREE.Matrix4().makeRotationY(ang)).multiply(m));
    const body = cyl(r, r, len, { radial: 6 });
    parts.add('atlas', body, { m: P(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), slot, textured: false, color: rgb([0.03, 0.06, 0.04]), rough: 0.62, metal: 0 });
    const cone = cyl(r, 0.0012, 0.02, { radial: 6 });
    toRegion(cone, R.cedar);
    parts.add('atlas', cone, { m: P(new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(len / 2 + 0.01, 0, 0)), slot, color: [1, 1, 1], rough: 0.7, metal: 0 });
    const tip = cyl(0.0012, 0.0002, 0.005, { radial: 6 });
    parts.add('atlas', tip, { m: P(new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(len / 2 + 0.0225, 0, 0)), slot, textured: false, color: rgb([0.05, 0.05, 0.055]), rough: 0.35, metal: 0.3 });
    const end = cyl(r * 1.02, r * 1.02, 0.008, { radial: 6 });
    parts.add('atlas', end, { m: P(new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-len / 2 - 0.004, 0, 0)), slot, textured: false, color: rgb([0.5, 0.42, 0.24]), rough: 0.4, metal: 0.8 });
  }
  {
    const px = -0.235, pz = 0.06, py = sheetY(-1, SHEETS[-1].length - 1, 0.235, pz);
    parts.add('atlas', stone(0.018, 77, { squash: [1.2, 0.6, 0.95], detail: 2 }), {
      m: L(new THREE.Matrix4().makeRotationY(0.7).setPosition(px, py + 0.0068, pz)), slot, textured: false,
      color: (p) => rgb([0.62, 0.58, 0.5], 0.92 + 0.16 * noise.perlin3(p.x * 300, p.y * 300, p.z * 300)), rough: 0.9, metal: 0,
      ao: (p, n) => 0.7 + 0.3 * Math.max(0, n.y),
    });
  }

  const center = origin.clone().add(new THREE.Vector3(0, 0.02, 0));
  return {
    id: 'sketchbook', slot, center, rock: !!rock,
    anchor: origin.clone().add(new THREE.Vector3(0, 0.2, 0)),
    proxy: { center: center.clone().add(new THREE.Vector3(0, 0.08, 0)), size: [0.95, 0.32, 0.7], yaw },
  };
}

/** Fallback: a flat-topped, half-buried coral limestone rock with its top at `at[1]`. */
function buildRock(B, at, yaw, sand) {
  const geo = stone(1, 4127, { detail: 3, squash: [1.08, 0.62, 0.86], rough: 0.14, flat: 1 });
  geo.computeBoundingBox();
  const topY = geo.boundingBox.max.y;
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(at[0] + 0.12, at[1] - topY - 0.002, at[2] + 0.05),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + 0.3),
    new THREE.Vector3(1, 1, 1),
  );
  const tmp = new THREE.Mesh(geo.clone().applyMatrix4(m), new THREE.MeshBasicMaterial());
  const holder = new THREE.Group();
  holder.add(tmp);
  const probe = createProbe(holder, B.env, [{ id: 'rock', x: at[0], z: at[2], r: 1.5, yLo: at[1] - 1, yHi: at[1] + 0.5 }]);
  tmp.geometry.dispose();
  tmp.material.dispose();
  // weathering: paler, sun-bleached top; damp, darker and greener toward the sand line
  const noise = createNoise(52);
  B.parts.add('stone', geo, {
    m, slot: SLOT.none, rough: 1,
    ao: (p) => 0.55 + 0.45 * smoothstep(0.0, 0.3, p.y - sand),
    color: (p, n) => {
      const h = p.y - sand;
      const damp = 1 - smoothstep(0.02, 0.28, h);
      const up = smoothstep(0.3, 0.9, n.y);
      let col = mix3(rgb([0.92, 0.88, 0.8]), rgb([1.08, 1.04, 0.96]), up * 0.6);
      col = mix3(col, rgb([0.5, 0.52, 0.44]), damp * 0.55);
      return rgb(col, 0.92 + 0.12 * noise.perlin3(p.x * 2.5, p.y * 2.5, p.z * 2.5));
    },
  });
  return { probe };
}
