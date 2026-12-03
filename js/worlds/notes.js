// ─────────────────────────────────────────────────────────────────────────────
//  Notes world — js/worlds/notes.js (v11, docs/BRIEF_V11.md decision 5; contract: js/worlds/worlds.js
//  header and docs/AUDIT_V11.md §3). OWNER: the Notes build (js/worlds/notes*.js,
//  js/ui/sections/notes.js, css/s-notes.css, js/ui/sections/markdown.js, assets/notes/**).
//
//  A full world (the cove is paused while it is up): the moonlit canopy, BUILT (v11 pass 2, Part E.4):
//  reference 38 is the guide, none of its pixels are used. js/worlds/notes-scene.js renders a real scene: a
//  procedural old tree with scanned leaves (notes-tree.js), a meadow of instanced grass, silver-grass plumes,
//  flowers, lupins and mossy boulders (notes-meadow.js), keyed cumulus photographs, the Milky Way and a
//  star field, a misty valley; all moving in the shared wind. It is the background itself, scene first:
//  #notes shows the canopy and one quiet prompt; #notes/<slug> opens the reader over it
//  (js/ui/sections/notes.js). ONE look whatever the cove's hour (a night; the header reads it as dusk).
//  The pointer stirs the leaves and grass it passes over (a small local rustle; no glow).
//
//  The way in / out (def.cover, see coverTransition() in worlds.js; never under Still / reduced motion,
//  never for a deep link): LEAVES, real ones, each drawn and moving on its own (the scanned hornbeam / beech
//  leaves of the tree itself: ambientCG LeafSet014 / 024, CC0, assets/notes/leaf-atlas.webp): sprays on
//  thin twigs at three depths swing across from the tree (the left) and close over the view; beneath them
//  the scene changes; then they part along a ragged seam from lower left to upper right, the gap opening at
//  the right first, a few loose leaves tumbling off. On the way out they close from above and below and are
//  drawn back to the tree. No wash, no gradient, no round opening, no glow, no light streaks (37's streaks
//  are not wanted). See the leaves section below.
//  Sound (the audio build, js/audio/*): the world's clock IS env.time (frozen under ?freeze), the same t the
//  canopy bed (js/audio/audio-scenes.js createCanopy) samples js/lib/wind-field.js with, so a gust heard is
//  the gust seen in the leaves. The module also exposes `clock` and `wind` (notesWind(clock): { canopy,
//  canopyGust, grass, grassGust, swell, stir }, 0..1; stir = the pointer's rustle) for anything else that
//  wants to follow it.
//  Header ink: env.worldLum = 'blue' (js/ui/backdrop.js reads the world as a dusk: light ink).
//  dev: `debug` → the built state (S.t is the world's clock, settable to test the motion).
// ─────────────────────────────────────────────────────────────────────────────
import { createCanopy, notesWind } from './notes-scene.js';


let S = null;                   // { canopy, t, hold }   (dev: S.hold = seconds pins the clock to test motion)
const windOut = {};

// ------------------------------------------------------------------ the leaves (cover / reveal)
// pass 2b: every leaf is a real scanned leaf (ambientCG LeafSet014 hornbeam / LeafSet024 beech, CC0; the
// tree's own atlas assets/notes/leaf-atlas.webp), drawn one by one on a 2D canvas and moving on its own: they
// are graded once into four night tones that keep each scan's veins and serrations (deep shade, shade,
// leaf-green in the dark, a few turned to the moon: pale sage) and one soft, out-of-focus copy.
// Three depths: behind, large soft dark leaves close together (what is seen between leaves is more leaves,
// never a flat wash); in the middle, sprays of crisp leaves on thin twigs, alternate along each twig; in
// front, a few big blurred sprays passing very close. Each spray moves as a whole (its twig swinging in from
// the tree, or away), each leaf flutters about its stalk on top of that, livelier while it travels.
// The way in: the sprays swing across from the tree (the left), the left ones first, and close over the
// view; beneath them the scene changes; then they part along a ragged seam that runs from lower left to upper
// right, the gap opening at the right first, the upper sprays lifted away, the lower ones pushed down, a few
// loose leaves tumbling off as they go. The way out: they close from above and below and are drawn back to
// the tree. No wash, no gradient, no round opening, no glow, no light streaks.
const LEAF_URL = new URL('../../assets/notes/leaf-atlas.webp', import.meta.url).href;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = {
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  out: (x) => 1 - Math.pow(1 - x, 3),
  in: (x) => x * x * x,
};
const seeded = (seed) => { let s = seed % 2147483647 || 1; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };
// the night tones: [r, g, b] at full scan luminance, and how much of the scan's own light remains (veins)
const TONES = [
  { rgb: [16, 21, 30], k: 0.7 },           // 0 deep shade (behind)
  { rgb: [25, 32, 42], k: 0.85 },          // 1 shade
  { rgb: [36, 47, 52], k: 1.0 },           // 2 leaf-green in the dark
  { rgb: [52, 64, 66], k: 1.0 },           // 3 catching the sky
  { rgb: [86, 96, 78], k: 1.0 },           // 4 turned to the moon: pale sage
];

let leafSrc = null;            // { ready, leaves: [{ tones: [canvas x4], soft: canvas, w, h, pad }] }
let leafBuild = null;          // { key, W, H, sprays, loose }

function loadLeaves() {
  if (leafSrc) return leafSrc.ready;
  const ready = new Promise((resolve, reject) => {
    const im = new Image(); im.decoding = 'async'; im.onload = () => resolve(im); im.onerror = reject; im.src = LEAF_URL;
  }).then((img) => {
    const cols = 8, rows = 2, tw = img.width / cols, th = img.height / rows;
    const w = Math.round(tw * 0.5), h = Math.round(th * 0.5);       // 128 x 256 per leaf
    const src = document.createElement('canvas'); src.width = w; src.height = h;
    const sg = src.getContext('2d', { willReadFrequently: true });
    const leaves = [];
    for (let k = 0; k < cols * rows; k++) {
      sg.clearRect(0, 0, w, h);
      sg.drawImage(img, (k % cols) * tw, Math.floor(k / cols) * th, tw, th, 0, 0, w, h);
      const px = sg.getImageData(0, 0, w, h);
      // the scan's mean light (its veins and edges are read against it, so every leaf keeps its detail)
      let sum = 0, cnt = 0;
      for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3] > 128) { sum += 0.3 * px.data[i] + 0.55 * px.data[i + 1] + 0.15 * px.data[i + 2]; cnt++; }
      const mean = sum / Math.max(1, cnt) / 255;
      const tones = TONES.map((T) => {
        const out = new ImageData(w, h), d = px.data, o = out.data;
        for (let i = 0; i < d.length; i += 4) {
          const L = (0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]) / 255;
          const y = (i / 4 / w) / h;                       // 0 at the tip .. 1 at the stalk: the blade curves away
          const gain = ((1 - T.k) + T.k * (1 + 2.2 * (L - mean))) * (1.12 - 0.3 * y);
          o[i] = T.rgb[0] * gain; o[i + 1] = T.rgb[1] * gain; o[i + 2] = T.rgb[2] * gain;
          // a hair inside the scan's own edge (no pale fringe from the keying)
          // (fix round 2: a softer ramp, so a scaled leaf's outline is smooth, not pixel-jagged)
          o[i + 3] = 255 * clamp01((d[i + 3] / 255 - 0.25) / 0.6);
        }
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').putImageData(out, 0, 0);
        return c;
      });
      // the soft copy (near, out of focus): the shade tone, blurred, on a padded canvas
      const pad = 12, soft = document.createElement('canvas'); soft.width = w + 2 * pad; soft.height = h + 2 * pad;
      const g2 = soft.getContext('2d');
      if ('filter' in g2) g2.filter = 'blur(5px)';
      g2.drawImage(tones[1], pad, pad);
      // fix round 1: the near copy (in front, just out of focus): the leaf-green tone, lightly blurred, so the
      // big near leaves keep their veins and edges instead of reading as dark stains
      const near = document.createElement('canvas'); near.width = w + 2 * pad; near.height = h + 2 * pad;
      const g3 = near.getContext('2d');
      if ('filter' in g3) g3.filter = 'blur(2px)';
      g3.drawImage(tones[2], pad, pad);
      leaves.push({ tones, soft, near, w, h, pad });
    }
    // (v11 Part P: kept as ImageBitmaps. The ~110 small source canvases stayed on the CPU, so every frame of the
    //  cover uploaded each one again: ~55 ms frames. Bitmaps live on the GPU: the same drawing, a few ms.)
    const bm = (c) => (typeof createImageBitmap === 'function' ? createImageBitmap(c).catch(() => c) : Promise.resolve(c));
    return Promise.all(leaves.map(async (lf) => {
      // (and each tone at 1/2 and 1/4 size, made once with a high-quality resize: the cover draws with plain
      //  bilinear filtering, which costs a fraction of 'high' (that resampled every leaf every frame: ~60 ms
      //  frames), and a small leaf takes the copy nearest its size, so it stays clean)
      const rs = (c, k) => (typeof createImageBitmap === 'function'
        ? createImageBitmap(c, { resizeWidth: Math.max(1, Math.round(c.width * k)), resizeHeight: Math.max(1, Math.round(c.height * k)), resizeQuality: 'high' }).catch(() => c)
        : Promise.resolve(c));
      lf.half = await Promise.all(lf.tones.map((c) => rs(c, 0.5)));
      lf.quarter = await Promise.all(lf.tones.map((c) => rs(c, 0.25)));
      lf.tones = await Promise.all(lf.tones.map(bm));
      lf.soft = await bm(lf.soft);
      lf.near = await bm(lf.near);
    })).then(() => { leafSrc.leaves = leaves; });
  });
  leafSrc = { ready, leaves: null };
  ready.catch((err) => { console.warn('[notes] leaves', err); leafSrc = null; });
  return ready;
}

/** the seam the sprays part along: y (css px) at x, for a W x H screen (lower left to upper right, waving) */
function seamY(x, W, H) {
  const u = x / W;
  return H * (0.62 - 0.26 * u) + H * 0.035 * Math.sin(u * 5.1 + 0.7) + H * 0.018 * Math.sin(u * 11.3 + 2.1);
}

/** Lay the leaves out once per screen size: sprays at three depths that, at rest, cover the whole screen. */
function ensureLeaves(W, H) {
  if (!leafSrc || !leafSrc.leaves) return null;
  const key = `${W}x${H}`;
  if (leafBuild && leafBuild.key === key) return leafBuild;
  const rnd = seeded(20251121);
  const n = leafSrc.leaves.length;
  const sprays = [];
  // a spray: { x, y (its twig's base, css px), rot, depth 0..2, side (-1 above the seam, +1 below), leaves:
  //   [{ k, tone, dx, dy (from the base, before rot), rot, s, ph, soft }], twig: [[x, y] ...] | null }
  const addSpray = (x, y, depth, rotHint) => {
    const side = y < seamY(x, W, H) ? -1 : 1;
    const S = { x, y, depth, side, rot: rotHint != null ? rotHint + (rnd() - 0.5) * 0.6 : (rnd() - 0.5) * 1.4 + (side < 0 ? 0.35 : -0.35), leaves: [], twig: null, r: rnd() };
    if (depth === 0) {
      // behind: one big soft dark leaf (they lie close together: the shade between the leaves)
      S.leaves.push({ k: Math.floor(rnd() * n), tone: rnd() < 0.65 ? 0 : 1, dx: 0, dy: 0, rot: rnd() * Math.PI * 2, s: H * (0.38 + 0.14 * rnd()), ph: rnd() * 6.28, soft: rnd() < 0.18, mid: true });
    } else if (depth === 1) {
      // the middle: a twig with alternate leaves. (fix round 2) Each spray its own size (small to large) and its
      // own light: most in shade, some catching the sky, a few (toward the moon's side, upper right) lit: the
      // lit leaves come in sprays, never sprinkled one by one
      const sc = 0.65 + 0.85 * Math.pow(rnd(), 1.6);
      const lr = rnd() * (0.6 + 0.8 * (x / W) * (1 - y / H));
      const tonePick = lr > 0.78 ? [4, 4, 3] : lr > 0.45 ? [3, 3, 2] : [2, 2, 1];
      const len = H * (0.26 + 0.14 * rnd()) * sc, cnt = 6 + Math.floor(rnd() * 5), bendK = (rnd() - 0.5) * 1.1, wob = (rnd() - 0.5) * 0.5;
      const pts = [];
      for (let i = 0; i <= cnt; i++) { const t = i / cnt; pts.push([t * len, (Math.sin(t * Math.PI) * bendK + Math.sin(t * Math.PI * 2.0) * wob) * len * 0.25]); }
      S.twig = pts;
      for (let i = 1; i <= cnt; i++) {
        const alt = i % 2 ? 1 : -1;
        const r = rnd();
        S.leaves.push({ k: Math.floor(rnd() * n), tone: tonePick[Math.floor(r * 2.999)], dx: pts[i][0], dy: pts[i][1], rot: alt * (0.75 + 0.5 * rnd()) + 0.15 * (rnd() - 0.5), s: H * (0.075 + 0.04 * rnd()) * (1.1 - 0.25 * (i / cnt)) * sc, ph: rnd() * 6.28 });
      }
    } else {
      // in front: a few big leaves, out of focus
      const cnt = 3 + Math.floor(rnd() * 3), len = H * (0.5 + 0.2 * rnd());
      for (let i = 1; i <= cnt; i++) {
        const alt = i % 2 ? 1 : -1;
        S.leaves.push({ k: Math.floor(rnd() * n), tone: 2, dx: (i / cnt) * len, dy: 0, rot: alt * (0.7 + 0.5 * rnd()), s: H * (0.2 + 0.08 * rnd()), ph: rnd() * 6.28, near: true });
      }
    }
    sprays.push(S);
  };
  // behind: a jittered grid, close enough that the soft leaves always overlap
  const g0 = H * 0.1;
  for (let y = -g0; y < H + g0; y += g0) for (let x = -g0; x < W + g0; x += g0) addSpray(x + (rnd() - 0.5) * g0, y + (rnd() - 0.5) * g0, 0);
  // the middle: (fix round 2) sprays in masses: around each centre of a loose grid, one to four sprays from
  // about one place, turned about the same way (a branch's spray), some cells left to the shade behind
  const g1 = H * 0.24;
  for (let y = -g1 * 0.4; y < H + g1 * 0.5; y += g1 * 0.8) for (let x = -g1; x < W + g1 * 0.3; x += g1) {
    if (rnd() < 0.18) continue;
    const cx = x + (rnd() - 0.5) * g1 * 0.9, cy = y + (rnd() - 0.5) * g1 * 0.7, rot0 = (rnd() - 0.5) * 2.4;
    const m = 1 + Math.floor(rnd() * 3.6);
    for (let j = 0; j < m; j++) addSpray(cx + (rnd() - 0.5) * g1 * 0.35, cy + (rnd() - 0.5) * g1 * 0.3, 1, rot0 + (j - m / 2) * 0.5);
  }
  // in front: five sprays across
  for (let i = 0; i < 5; i++) { const x = ((i + 0.2 + rnd() * 0.5) / 5) * W - H * 0.3; addSpray(x, seamY(x, W, H) + (rnd() - 0.5) * H * 0.5, 2); }
  for (const S of sprays) S.dl = (S.x / W) * 0.22 + 0.06 * S.r;     // the left ones first (from the tree)
  // a few loose leaves that tumble away as the sprays part
  const loose = [];
  for (let i = 0; i < 14; i++) {
    const x = rnd() * W, y = seamY(x, W, H) + (rnd() - 0.5) * H * 0.25;
    loose.push({ k: Math.floor(rnd() * n), tone: rnd() < 0.3 ? 4 : 3, x, y, s: H * (0.06 + 0.04 * rnd()), rot: rnd() * 6.28, spin: (rnd() - 0.5) * 6, vx: W * (0.25 + 0.35 * rnd()), vy: H * (rnd() - 0.65) * 0.5, ph: rnd() * 6.28, dl: (1 - x / W) * 0.25 + 0.1 * rnd() });
  }
  leafBuild = { key, W, H, sprays, loose };
  return leafBuild;
}

/** a spray's pose at amount k (0 = at rest, covering; 1 = gone) on the way named by `way` */
function sprayPose(S, k, way, W, H) {
  if (k <= 0) return { tx: 0, ty: 0, a: 0 };
  if (way === 'tree') {
    // swung away toward the tree at the left, up or down by its side, turning as a branch does
    return { tx: -W * (0.75 + 0.35 * S.r) * k, ty: S.side * H * (0.25 + 0.2 * S.r) * k, a: S.side * 0.9 * k };
  }
  // parted: lifted up (above the seam) or pushed down (below), drifting a little right
  return { tx: W * (0.08 + 0.1 * S.r) * k, ty: S.side * H * (0.95 + 0.25 * S.r) * k, a: S.side * 0.55 * k };
}

/** v11 Part P: the copy of a leaf's tone nearest the size it is drawn at (scale sc of the full 128 x 256) */
const toneAt = (sp, tone, sc) => (sc < 0.3 && sp.quarter ? sp.quarter[tone] : sc < 0.6 && sp.half ? sp.half[tone] : sp.tones[tone]);

/** Draw one moment: kOf(S) = each spray's amount gone (0..1), way = where they go, now (s) drives the flutter,
 *  looseK(f) = how far each loose leaf has tumbled (or null). */
function paint(g, px, LB, kOf, way, now, looseK) {
  const { W, H, sprays } = LB;
  const L = leafSrc.leaves;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'low';   // (v11 Part P: the sized copies below keep it clean)
  for (let depth = 0; depth <= 2; depth++) {
    for (const S of sprays) {
      if (S.depth !== depth) continue;
      const k = kOf(S);
      if (k >= 1) continue;
      const P = sprayPose(S, k, way, W, H);
      const live = 0.12 + 1.6 * k * (1 - k);                 // a leaf flutters most while its spray travels
      const ca = Math.cos(S.rot + P.a), sa = Math.sin(S.rot + P.a);
      const bx = S.x + P.tx, by = S.y + P.ty;
      if (S.twig) {
        g.setTransform(px, 0, 0, px, 0, 0);
        // the twig bends and tapers from its base to its tip
        g.strokeStyle = 'rgb(16,18,24)'; g.lineCap = 'round';
        const tw = S.twig, w0 = Math.max(1.4, H * 0.0042);
        for (let i = 1; i < tw.length; i++) {
          const [x0, y0] = tw[i - 1], [x1, y1] = tw[i];
          g.beginPath();
          g.moveTo(bx + x0 * ca - y0 * sa, by + x0 * sa + y0 * ca);
          g.lineTo(bx + x1 * ca - y1 * sa, by + x1 * sa + y1 * ca);
          g.lineWidth = Math.max(0.8, w0 * (1 - 0.75 * (i / tw.length)));
          g.stroke();
        }
      }
      for (const f of S.leaves) {
        const sp = L[f.k];
        const X = bx + f.dx * ca - f.dy * sa, Y = by + f.dx * sa + f.dy * ca;
        const fl = Math.sin(now * (2.6 + (f.ph % 1.7)) + f.ph) * 0.12 * live + Math.sin(now * 5.3 + f.ph * 3.1) * 0.05 * live;
        const sc = f.s / sp.h;
        g.setTransform(px, 0, 0, px, 0, 0);
        g.translate(X, Y);
        g.rotate(S.rot + P.a + f.rot + fl);
        // the stalk at the twig, the blade out from it; a flutter also narrows it (turning edge-on)
        g.scale(sc * (1 - 0.18 * Math.abs(Math.sin(now * 3.1 + f.ph)) * live), sc);
        const oy = f.mid ? -sp.h / 2 : -sp.h;               // the back leaves are laid by their middle
        if (f.near) g.drawImage(sp.near, -sp.w / 2 - sp.pad, oy - sp.pad);
        else if (f.soft) g.drawImage(sp.soft, -sp.w / 2 - sp.pad, oy - sp.pad);
        else g.drawImage(toneAt(sp, f.tone, sc), -sp.w / 2, oy, sp.w, sp.h);
      }
    }
  }
  if (looseK) {
    for (const f of LB.loose) {
      const k = looseK(f);
      if (k <= 0 || k >= 1) continue;
      const sp = L[f.k], sc = f.s / sp.h;
      g.setTransform(px, 0, 0, px, 0, 0);
      g.translate(f.x + f.vx * k, f.y + f.vy * k + H * 0.35 * k * k);
      g.rotate(f.rot + f.spin * k);
      g.scale(sc * Math.cos(now * 4 + f.ph), sc);            // tumbling: edge-on and back
      g.globalAlpha = 1 - ease.in(k);
      g.drawImage(toneAt(sp, f.tone, sc), -sp.w / 2, -sp.h / 2, sp.w, sp.h);
      g.globalAlpha = 1;
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function animate(ms, step) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let done = false;
    const end = () => { if (!done) { done = true; resolve(); } };
    const tick = () => {
      if (done) return;
      const u = clamp01((performance.now() - t0) / ms);
      try { step(u, performance.now() / 1000); } catch (err) { console.error('[notes] leaves', err); end(); return; }
      if (u >= 1) end(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(end, ms + 400);          // a hidden tab: never hold the transition
  });
}

const COVER_MS = 1100, REVEAL_MS = 1500;      // (v11 Part P: 1350 / 1750 → a little quicker; only the way in plays now)
/** (fix round 2) where the leaves are, for the view's prompt (js/ui/sections/notes.js waits for them to part
 *  before it fades in): <html data-notes-leaves="closed | parting">, absent when none are up, and a
 *  'notes:leaves' event on window at each change (detail: the state, and the reveal's length in ms) */
function leavesState(state, ms = REVEAL_MS) {
  const r = document.documentElement;
  if (state) r.dataset.notesLeaves = state; else delete r.dataset.notesLeaves;
  try { dispatchEvent(new CustomEvent('notes:leaves', { detail: { state, ms } })); } catch { /* old browser */ }
}

/** One moment of a step ('cover' | 'reveal') in a direction ('in' | 'out' | 'switch'), u 0..1, now (s). */
function leafMoment(g, px, LB, step, dir, u, now) {
  const W = LB.W, out = dir === 'out';
  if (step === 'cover') {
    if (!out) {
      // in: swinging across from the tree, the left sprays first, the near ones a beat behind
      paint(g, px, LB, (S) => 1 - ease.out(clamp01((u - S.dl * 0.9 - (S.depth === 2 ? 0.12 : 0)) / 0.62)), 'tree', now, null);
    } else {
      // out: closing over the canopy from above and below, the right first (the reverse of the parting)
      paint(g, px, LB, (S) => 1 - ease.out(clamp01((u - (1 - S.x / W) * 0.22 - 0.06 * S.r) / 0.62)), 'parted', now, null);
    }
  } else if (!out) {
    // in: parting along the seam, the gap opening at the right first; loose leaves tumble off
    paint(g, px, LB, (S) => ease.inOut(clamp01((u - (1 - S.x / W) * 0.28 - 0.06 * S.r - (S.depth === 0 ? 0.06 : 0)) / 0.6)), 'parted', now,
      (f) => clamp01((u - f.dl) / 0.7));
  } else {
    // out: drawn back to the tree, the right ones last
    paint(g, px, LB, (S) => ease.inOut(clamp01((u - (1 - S.x / W) * 0.25 - 0.06 * S.r) / 0.62)), 'tree', now, null);
  }
}

const cover = {
  async cover(T) {
    const W = T.size.width, H = T.size.height;
    // (v11 Part P: on a first visit the leaves close while the canopy still loads beneath them: load them here)
    if (!leafSrc || !leafSrc.leaves) { try { await loadLeaves(); } catch { /* a plain swap */ } }
    const LB = ensureLeaves(W, H);
    if (!LB) return null;                                  // the leaves did not load: a plain swap
    const px = Math.min(1.5, Math.max(1, window.devicePixelRatio || 1));
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * px); cv.height = Math.round(H * px);
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    T.layer.append(cv);
    const g = cv.getContext('2d');
    T.leaves = { cv, g, LB, px, idle: 0 };
    leavesState('closed');
    return animate(COVER_MS, (u, now) => leafMoment(g, px, LB, 'cover', T.direction, u, now)).then(() => {
      // while the scene changes beneath (a second or two on a first visit), the closed leaves keep stirring
      const L = T.leaves;
      const idle = () => { if (!L.idle || !cv.isConnected) { L.idle = 0; return; } leafMoment(g, px, LB, 'cover', T.direction, 1, performance.now() / 1000); L.idle = requestAnimationFrame(idle); };
      L.idle = requestAnimationFrame(idle);
    });
  },
  reveal(T) {
    const L = T.leaves;
    if (!L) return null;
    if (L.idle) { cancelAnimationFrame(L.idle); L.idle = 0; }
    leavesState('parting');
    return animate(REVEAL_MS, (u, now) => leafMoment(L.g, L.px, L.LB, 'reveal', T.direction, u, now)).then(() => { L.cv.remove(); leavesState(null); });
  },
};

// ------------------------------------------------------------------ the world
export default {
  section: 'notes',
  kind: 'full',
  cove: 'paused',
  cover,
  // v11 Part T: once the leaves have parted, a few of the canopy's leaves blow away inside the scene itself
  // (js/worlds/scene-blow.js adds its pieces to this scene, depth-tested, and removes them when done)
  blowTarget: () => (S && S.canopy && S.canopy.scene ? { scene: S.canopy.scene, camera: S.canopy.camera, clock: () => S.t } : null),
  underOverlay: 'live',     // the canopy keeps moving behind Art (owner 2026-11-22)
  async load(ctx) {
    if (!ctx.renderer || !ctx.THREE) throw new Error('no renderer');
    if (!S) {
      const canopy = createCanopy(ctx.THREE, ctx.renderer, { tier: () => (ctx.env.quality && ctx.env.quality.tier) || 'medium' });
      await canopy.load();
      S = { canopy, t: 0, hold: null };
    }
    // the leaves for the way in / out: loaded and built ahead (never under Still: no cover then)
    if (!ctx.still) {
      try { await loadLeaves(); ensureLeaves(innerWidth, innerHeight); } catch (err) { console.warn('[notes] leaves', err); }
    }
  },
  enter(ctx) {
    S.canopy.resize();
    S.t = S.hold != null ? S.hold : Number(ctx.env.time) || 0;
    ctx.env.worldLum = 'blue';
    if (ctx.layer) ctx.layer.classList.add('world-layer--notes');
    // the pointer stirs the leaves and the grass it passes over (no glow: a small local rustle)
    if (!S.onPtr) S.onPtr = (e) => { if (S && S.canopy) S.canopy.pointer(e.clientX, e.clientY); };
    addEventListener('pointermove', S.onPtr, { passive: true });
    // the first frame right away (the cover's reveal or the dissolve starts from it)
    S.canopy.render(S.t, ctx);
  },
  frame(dt, t, ctx) {
    // the shared clock (frozen under ?freeze); under reduced motion the shader holds every displacement
    S.t = S.hold != null ? S.hold : t;
    if (ctx.canDraw) S.canopy.render(S.t, ctx);
  },
  resize() { if (S) S.canopy.resize(); },
  /** (2026-12-02) the way in is done: a strong gust through the meadow, the plants and the tree (worlds.js arrived) */
  gust() { if (S && S.canopy && S.canopy.gust && S.hold == null) S.canopy.gust(); },
  exit(ctx) {
    if (S && S.onPtr) removeEventListener('pointermove', S.onPtr);
    if (ctx.env.worldLum === 'blue') ctx.env.worldLum = null;
  },
  /** sound: the world's clock (s) and the wind it shows (js/worlds/notes-scene.js notesWind) */
  get clock() { return S ? S.t : 0; },
  get wind() {
    notesWind(S ? S.t : 0, windOut);
    // the pointer's stir of the leaves and grass (0..1, decays in ~1 s): a rustle the sound may follow
    windOut.stir = S && S.canopy ? S.canopy.uniforms.uPtr.value.z : 0;
    return windOut;
  },
  /** plate px → CSS px (the view places its prompt on the scene with it) */
  toScreen(x, y) { return S ? S.canopy.toScreen(x, y) : { x: (x / 2560) * innerWidth, y: (y / 1440) * innerHeight }; },
  /** dev: the built world (inspection; S.hold = seconds pins the world's clock to test the motion) */
  get debug() { return S; },
  /** dev: one moment of the leaves, drawn over the page: step 'cover' | 'reveal', u 0..1, dir 'in' | 'out';
   *  step null removes it. → true when drawn */
  devLeaves(step, u = 0, dir = 'in') {
    let cv = document.getElementById('dev-notes-leaves');
    if (!step) { if (cv) cv.remove(); return false; }
    const W = innerWidth, H = innerHeight, LB = ensureLeaves(W, H);
    if (!LB) return false;
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'dev-notes-leaves'; cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99;pointer-events:none'; document.body.append(cv); }
    cv.width = W; cv.height = H;
    leafMoment(cv.getContext('2d'), 1, LB, step, dir, u, performance.now() / 1000);
    return true;
  },
};
