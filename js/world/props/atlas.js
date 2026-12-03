// The paper atlas: one 1024×512 canvas texture painted once at load (~15 ms) for the sketchbook.
//
//   createAtlas(renderer) → { texture, R }   R = regions [u0, v0, u1, v1] in UV space (v up)
//     R.pageL   left page: a pencil study of this very view (the arch, the two stacks on the horizon,
//               the headland, the beach curve), the rock frame toned with smudged graphite under its
//               hatching, a few illegible notes — the sketch-to-reality motif
//     R.pageR   right page: a loose watercolour of the evening over the bay (apricot sky, teal water,
//               the dark stacks and headland) + illegible pencil notes
//     R.blank   plain paper (the pages under the loose top sheets, their undersides)
//     R.edge    page-block edges (fine stacked sheets)
//     R.cover   the hardcover's faded, sun-bleached olive-grey bookcloth, rubbed pale at corners and edges
//     R.cedar   the pencil's varnished cedar
// Both drawings are painted in PORTRAIT, turned a quarter (top toward the page's u = 1 end): the
// camera sees the open book from the end of its left page (layout yaw), so the spread's long axis runs
// away from the viewer, and only a drawing turned this way stands upright on screen. Paper is a warm
// off-white with fibres, foxing and humidity-yellowed edges; marks are graphite grey, never black. The
// drawings are bold enough that, minified to ~30 × 10 px from the camera, each page keeps its tone —
// dark stacks and a toned frame around a light opening on the left, warm colour over teal on the right.
import * as THREE from 'three';
import { mulberry32 } from '../../lib/util.js';

const W = 1024, H = 512;
// canvas rects [x, y, w, h] → UV regions (CanvasTexture flipY: canvas row 0 is v = 1)
const RECTS = {
  pageL: [0, 0, 512, 362], pageR: [512, 0, 512, 362], edge: [0, 362, 512, 40],
  cover: [512, 362, 512, 150], cedar: [0, 402, 256, 110], blank: [256, 402, 256, 110],
};

/**
 * Paint in a portrait frame (pw × ph = h × w) turned a quarter inside the landscape rect: the
 * drawing's top lands at the rect's right edge (the page's u = 1 end), its right at the rect's bottom.
 */
function portrait(g, [x0, y0, w, h], paint) {
  g.save();
  g.translate(x0 + w, y0);
  g.rotate(Math.PI / 2);
  paint(h, w);
  g.restore();
}
const toUV = ([x, y, w, h]) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];

function paperNoise(g, [x0, y0, w, h], rand, base = [232, 222, 202]) {
  const img = g.createImageData(w, h), d = img.data;
  // cheap value noise for slow blotches (humidity, foxing)
  const N = 24, grid = Array.from({ length: (N + 1) * (N + 1) }, () => rand());
  const vn = (u, v) => {
    const x = u * N, y = v * N, i = Math.min(N - 1, Math.floor(x)), j = Math.min(N - 1, Math.floor(y));
    const fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = grid[j * (N + 1) + i], b = grid[j * (N + 1) + i + 1], c = grid[(j + 1) * (N + 1) + i], e = grid[(j + 1) * (N + 1) + i + 1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const edge = Math.min(u, 1 - u, v * 1.4, (1 - v) * 1.4);
      const age = Math.exp(-edge * 18) * 0.09 + (vn(u, v) - 0.5) * 0.05;          // yellowed edges, blotches
      const fibre = (rand() - 0.5) * 0.035;
      const k = (y * w + x) * 4;
      d[k] = base[0] * (1 + fibre - age * 0.2);
      d[k + 1] = base[1] * (1 + fibre - age * 0.55);
      d[k + 2] = base[2] * (1 + fibre - age * 1.1);
      d[k + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
  // foxing: a few small rust specks
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(150, 105, 60, ${0.05 + rand() * 0.12})`;
    g.beginPath();
    g.arc(x0 + rand() * w, y0 + rand() * h, 0.6 + rand() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
}

/** A wobbly pencil stroke through points (canvas px), pressure varying along it. */
function pencil(g, rand, pts, { width = 1.1, alpha = 0.55, wobble = 0.8 } = {}) {
  for (let pass = 0; pass < 2; pass++) {
    g.beginPath();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = `rgba(62, 60, 58, ${alpha * (pass ? 0.45 : 1)})`;
    g.lineWidth = width * (pass ? 0.6 : 1);
    pts.forEach(([x, y], i) => {
      const jx = (rand() - 0.5) * wobble, jy = (rand() - 0.5) * wobble;
      if (i === 0) g.moveTo(x + jx, y + jy); else g.lineTo(x + jx, y + jy);
    });
    g.stroke();
  }
}

function hatch(g, rand, x0, y0, x1, y1, step, { angle = -0.9, alpha = 0.3, clip = null } = {}) {
  g.save();
  if (clip) { g.beginPath(); clip(g); g.clip(); }
  g.strokeStyle = `rgba(70, 68, 66, ${alpha})`;
  g.lineWidth = 0.8;
  const dx = Math.cos(angle), dy = Math.sin(angle), L = Math.hypot(x1 - x0, y1 - y0) * 1.5;
  for (let t = -L; t < L; t += step * (0.8 + rand() * 0.4)) {
    const cx = (x0 + x1) / 2 + -dy * t, cy = (y0 + y1) / 2 + dx * t;
    g.beginPath();
    g.moveTo(cx - dx * L, cy - dy * L);
    g.lineTo(cx + dx * L, cy + dy * L);
    g.stroke();
  }
  g.restore();
}

/** A line of "handwriting": short connected loops, illegible on purpose (no invented content). */
function scribble(g, rand, x, y, len, { alpha = 0.45, size = 4 } = {}) {
  g.beginPath();
  g.strokeStyle = `rgba(60, 58, 56, ${alpha})`;
  g.lineWidth = 0.9;
  let cx = x;
  g.moveTo(cx, y);
  while (cx < x + len) {
    const wlen = 10 + rand() * 26;
    for (let k = 0; k < wlen; k += 3) {
      cx += 3;
      g.lineTo(cx, y - Math.abs(Math.sin(k * 0.9 + rand())) * size * (0.5 + rand() * 0.6));
    }
    cx += 6 + rand() * 4;
    g.moveTo(cx, y);
  }
  g.stroke();
}

function paintLeftPage(g, rand, rect) {
  paperNoise(g, rect, rand);
  portrait(g, rect, (w, h) => {
    const X = (u) => u * w, Y = (v) => v * h;
    const hy = 0.6;                                               // horizon
    // the arch: left leg up, the lintel across the top, right leg down (the frame of the view)
    pencil(g, rand, [[X(0.08), Y(0.95)], [X(0.1), Y(0.62)], [X(0.12), Y(0.36)], [X(0.18), Y(0.2)], [X(0.32), Y(0.12)], [X(0.52), Y(0.1)], [X(0.7), Y(0.13)], [X(0.84), Y(0.22)], [X(0.9), Y(0.4)], [X(0.92), Y(hy)]], { width: 3.2, alpha: 0.75 });
    pencil(g, rand, [[X(0.15), Y(0.95)], [X(0.16), Y(0.64)], [X(0.19), Y(0.4)], [X(0.27), Y(0.26)], [X(0.42), Y(0.19)], [X(0.6), Y(0.2)], [X(0.75), Y(0.27)], [X(0.83), Y(0.42)], [X(0.85), Y(hy)]], { width: 1.4, alpha: 0.5 });
    // shade the rock frame: a smudged graphite tone, then hatching over it
    const frame = (c) => {
      c.moveTo(X(0.02), Y(0.98)); c.lineTo(X(0.08), Y(0.95)); c.lineTo(X(0.12), Y(0.36)); c.lineTo(X(0.32), Y(0.12)); c.lineTo(X(0.7), Y(0.13)); c.lineTo(X(0.9), Y(0.4));
      c.lineTo(X(0.92), Y(hy)); c.lineTo(X(0.99), Y(hy)); c.lineTo(X(0.99), Y(0.02)); c.lineTo(X(0.02), Y(0.02)); c.closePath();
    };
    g.save();
    g.beginPath(); frame(g); g.clip();
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(74, 72, 70, ${0.1 + rand() * 0.1})`;
      g.beginPath();
      g.ellipse(X(rand()), Y(rand() * 0.98), w * (0.06 + rand() * 0.14), h * (0.04 + rand() * 0.08), rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    hatch(g, rand, X(0.02), Y(0.02), X(0.99), Y(0.98), 3.6, { alpha: 0.55, clip: frame });
    hatch(g, rand, X(0.02), Y(0.02), X(0.5), Y(0.98), 4.6, { angle: 0.5, alpha: 0.25, clip: frame });
    // horizon, the two stacks (bold, filled — the darkest marks on the page), the headland
    pencil(g, rand, [[X(0.13), Y(hy)], [X(0.5), Y(hy + 0.003)], [X(0.86), Y(hy)]], { width: 1.6, alpha: 0.6 });
    const stackA = (c) => { c.moveTo(X(0.27), Y(hy)); c.lineTo(X(0.285), Y(0.47)); c.lineTo(X(0.305), Y(0.37)); c.lineTo(X(0.35), Y(0.34)); c.lineTo(X(0.395), Y(0.37)); c.lineTo(X(0.39), Y(0.47)); c.lineTo(X(0.41), Y(hy)); c.closePath(); };
    const stackB = (c) => { c.moveTo(X(0.43), Y(hy)); c.lineTo(X(0.435), Y(0.51)); c.lineTo(X(0.46), Y(0.48)); c.lineTo(X(0.49), Y(0.51)); c.lineTo(X(0.5), Y(hy)); c.closePath(); };
    for (const s of [stackA, stackB]) {
      g.fillStyle = 'rgba(66, 64, 62, 0.72)'; g.beginPath(); s(g); g.fill();
      hatch(g, rand, X(0.26), Y(0.32), X(0.52), Y(hy), 1.5, { angle: 1.15, alpha: 0.65, clip: s });
      g.strokeStyle = 'rgba(54, 52, 50, 0.85)'; g.lineWidth = 2.2; g.beginPath(); s(g); g.stroke();
    }
    const head = (c) => { c.moveTo(X(0.58), Y(hy)); c.lineTo(X(0.61), Y(0.55)); c.lineTo(X(0.68), Y(0.52)); c.lineTo(X(0.77), Y(0.505)); c.lineTo(X(0.86), Y(0.51)); c.lineTo(X(0.86), Y(hy)); c.closePath(); };
    g.fillStyle = 'rgba(80, 78, 76, 0.3)'; g.beginPath(); head(g); g.fill();
    hatch(g, rand, X(0.58), Y(0.5), X(0.86), Y(hy), 2.6, { angle: 1.0, alpha: 0.35, clip: head });
    pencil(g, rand, [[X(0.58), Y(hy)], [X(0.61), Y(0.55)], [X(0.68), Y(0.52)], [X(0.77), Y(0.505)], [X(0.86), Y(0.51)]], { width: 1.3, alpha: 0.55 });
    // the bay: soft strokes under the horizon; a cloud contour; the beach curve sweeping right
    for (let i = 0; i < 8; i++) pencil(g, rand, [[X(0.17 + rand() * 0.1), Y(hy + 0.025 + i * 0.02)], [X(0.5 + rand() * 0.3), Y(hy + 0.025 + i * 0.02 + (rand() - 0.5) * 0.01)]], { width: 1.0, alpha: 0.22 + rand() * 0.12, wobble: 0.6 });
    pencil(g, rand, [[X(0.42), Y(0.32)], [X(0.47), Y(0.29)], [X(0.53), Y(0.3)], [X(0.58), Y(0.27)], [X(0.65), Y(0.3)]], { width: 1.0, alpha: 0.32 });
    pencil(g, rand, [[X(0.2), Y(0.86)], [X(0.4), Y(0.8)], [X(0.6), Y(0.74)], [X(0.78), Y(0.67)], [X(0.88), Y(0.63)]], { width: 1.4, alpha: 0.45 });
  });
}

function paintRightPage(g, rand, rect) {
  paperNoise(g, rect, rand);
  portrait(g, rect, (w, h) => {
    const X = (u) => u * w, Y = (v) => v * h;
    // loose watercolour: grey-blue sky warming to apricot at the horizon, a teal bay, the dark
    // stacks and headland; a pencil border; illegible notes underneath
    const wash = (cx, cy, rx, ry, col, a, n = 26) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${a * (0.3 + rand() * 0.5)})`;
        g.beginPath();
        g.ellipse(X(cx + (rand() - 0.5) * rx), Y(cy + (rand() - 0.5) * ry), w * rx * (0.25 + rand() * 0.3), h * ry * (0.2 + rand() * 0.3), (rand() - 0.5) * 0.3, 0, Math.PI * 2);
        g.fill();
      }
    };
    wash(0.5, 0.2, 0.8, 0.2, [118, 138, 168], 0.3);
    wash(0.5, 0.42, 0.8, 0.14, [232, 150, 90], 0.4);
    wash(0.5, 0.6, 0.82, 0.08, [48, 120, 128], 0.45);
    wash(0.72, 0.5, 0.3, 0.05, [48, 58, 54], 0.45, 18);
    wash(0.36, 0.47, 0.1, 0.09, [44, 50, 48], 0.5, 18);
    pencil(g, rand, [[X(0.08), Y(0.08)], [X(0.92), Y(0.08)], [X(0.92), Y(0.68)], [X(0.08), Y(0.68)], [X(0.08), Y(0.08)]], { width: 1.0, alpha: 0.3, wobble: 0.5 });
    for (let i = 0; i < 5; i++) scribble(g, rand, X(0.1), Y(0.76 + i * 0.045), w * (0.45 + rand() * 0.35), { alpha: 0.4, size: 4 });
  });
}

function paintEdge(g, rand, [x0, y0, w, h]) {
  g.fillStyle = 'rgb(226, 216, 196)';
  g.fillRect(x0, y0, w, h);
  for (let y = 0; y < h; y += 1.5) {
    g.fillStyle = `rgba(120, 104, 84, ${0.1 + rand() * 0.18})`;
    g.fillRect(x0, y0 + y, w, 0.6);
  }
}

function paintCover(g, rand, [x0, y0, w, h]) {
  // faded, sun-bleached olive-grey linen: a mid tone, so the boards never draw a dark outline round
  // the pages (by day or under the moon)
  const img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const weave = ((x & 1) ^ (y & 1)) ? 1.04 : 0.96;
      const n = 1 + (rand() - 0.5) * 0.12;
      const u = x / w, v = y / h, edge = Math.min(u, 1 - u, v, 1 - v);
      const scuff = Math.exp(-edge * 22) * 0.4;                     // corners and edges rubbed pale
      const k = (y * w + x) * 4;
      d[k] = (118 + 50 * scuff) * weave * n;
      d[k + 1] = (112 + 46 * scuff) * weave * n;
      d[k + 2] = (92 + 40 * scuff) * weave * n;
      d[k + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
}

function paintCedar(g, rand, [x0, y0, w, h]) {
  for (let y = 0; y < h; y++) {
    const t = 0.85 + 0.15 * Math.sin(y * 0.7 + rand() * 0.6) + (rand() - 0.5) * 0.08;
    g.fillStyle = `rgb(${186 * t | 0}, ${136 * t | 0}, ${92 * t | 0})`;
    g.fillRect(x0, y0 + y, w, 1);
  }
}

export function createAtlas() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rand = mulberry32(11042);
  paintLeftPage(g, rand, RECTS.pageL);
  paintRightPage(g, rand, RECTS.pageR);
  paperNoise(g, RECTS.blank, rand);
  paintEdge(g, rand, RECTS.edge);
  paintCover(g, rand, RECTS.cover);
  paintCedar(g, rand, RECTS.cedar);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const R = Object.fromEntries(Object.entries(RECTS).map(([k, r]) => [k, toUV(r)]));
  return { texture, R };
}
