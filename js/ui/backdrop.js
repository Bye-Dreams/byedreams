// ─────────────────────────────────────────────────────────────────────────────
//  ui-shell · backdrop.js — what lies under a piece of UI. Answers "how bright is the
//  view behind this screen rectangle?" for the header's words and the hover labels, so
//  the shell can choose its ink: light ink over rock and the blue-hour sky, dark ink with a light
//  halo over bright sky or sand — never a dark smear on a pale sky (critics ui-7,
//  tech-10, ui-19).
//
//  createBackdropProbe(env, { weights }) → {
//    watch(key, getRect)   measure this region on every probe; getRect() → DOMRect-like | null
//    once(key, rect)       measure a region now and report it to the listeners (sections' pools)
//    sample(rect)          measure a region now and return it: { mean, p30, p85, vals } | null
//                          (vals = the sorted grid samples; the hover labels compare placements)
//    onSample(fn)          fn(key, { mean, p30, p85 }) — relative luminance (0..1) of the view
//                          behind the region: mean, 30th and 85th percentiles
//    update(dt)            from ui.update: re-measures the watched regions every PERIOD seconds
//    refresh()             measure again on the next update (resize, 'view:changed', a time change)
//    available()           true once the luminance map has loaded
//    dispose()
//  }
//    weights() → { golden, blue, dawn }   the phase mix to read the map with (ui.js /
//                          sections/shared.js, through lumWeights below)
//
//  How: tools/make_posters.py writes assets/poster/lum.webp next to the posters — the fixed view's
//  relative luminance at golden hour / blue hour / dawn in its R / G / B channels (192×108,
//  lossless, stored as √Y). Regions are mapped into that 16:9 reference frame with env.view.refRect (aspect
//  policy, lens shift, pillarbox), sampled on a small grid and blended by the phase weights. All
//  on the CPU, a few hundred lookups: no GPU readback, nothing in the render loop. (A readback of
//  the live canvas was tried first: even asynchronous, Chrome's getBufferSubData stalled the main
//  thread for about one frame per probe on a busy GPU.) Until the map exists — or if it cannot
//  load — nothing is reported and the shell keeps its default light ink and pools.
//  Dev: ?lum=<same-origin path> reads another map (e.g. a test run of make_posters.py --out).
// ─────────────────────────────────────────────────────────────────────────────

const MAP_URL = 'assets/poster/lum.webp';
const PERIOD = 1.0;               // seconds between probes of the watched regions
const GRID_ROWS = 4, GRID_COLS = 24;

const PLANES = ['golden', 'blue', 'dawn'];
/** The weights to read the map with, one per plane { golden, blue, dawn } (sum 1). Each
 *  phase reads its own plane. While the scene runs, lighting's env.gradeW (post's look weights, the
 *  same smooth mix the picture is graded with) blends them through the transitions; without it (the
 *  list view, no lighting) env.phase picks one plane, golden hour when there is none. The second
 *  argument (the old { day, golden, night } mix) is no longer needed and is ignored. */
export function lumWeights(env) {
  // a section world that repaints the view (v9: Experience's night) names the plane it reads like
  if (env && PLANES.includes(env.worldLum)) return { golden: 0, blue: 0, dawn: 0, [env.worldLum]: 1 };
  const gw = env && env.gradeW;
  if (gw) {
    const w = {};
    let sum = 0;
    for (const k of PLANES) { w[k] = Math.max(0, Number(gw[k]) || 0); sum += w[k]; }
    if (sum > 0.01) { for (const k of PLANES) w[k] /= sum; return w; }
  }
  const p = env && PLANES.includes(env.phase) ? env.phase : 'golden';
  return { golden: 0, blue: 0, dawn: 0, [p]: 1 };
}

export function createBackdropProbe(env, { weights } = {}) {
  const watched = new Map();      // key → getRect
  const listeners = new Set();
  let map = null, loading = false, failed = false, clock = PERIOD, disposed = false;

  function load() {
    if (map || loading || failed || disposed) return;
    loading = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      loading = false;
      if (disposed) return;
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        // √Y stored per channel → Y (linear relative luminance), one plane per phase
        const n = c.width * c.height, golden = new Float32Array(n), blue = new Float32Array(n), dawn = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
          golden[i] = r * r; blue[i] = g * g; dawn[i] = b * b;
        }
        map = { w: c.width, h: c.height, golden, blue, dawn };
        clock = PERIOD;
      } catch { failed = true; }
    };
    img.onerror = () => { loading = false; failed = true; };
    const dev = env.params && env.params.get('lum');
    // v11: the painted cove has its own map next to its posters (env.posterBase, js/env.js)
    img.src = dev && /^[\w./-]+$/.test(dev) ? dev : env.posterBase && env.posterBase !== 'assets/poster/' ? `${env.posterBase}lum.webp` : MAP_URL;
  }

  /** Window-pixel rect → reference-frame fractions via env.view.refRect (else the whole window). */
  function toRef(rect) {
    const W = innerWidth, H = Math.max(1, innerHeight);
    const rr = env.view && env.view.refRect;
    const ok = rr && [rr.x, rr.y, rr.w, rr.h].every(Number.isFinite) && rr.w > 0 && rr.h > 0;
    const x = ok ? rr.x * W : 0, y = ok ? rr.y * H : 0, w = ok ? rr.w * W : W, h = ok ? rr.h * H : H;
    return { l: (rect.left - x) / w, r: (rect.right - x) / w, t: (rect.top - y) / h, b: (rect.bottom - y) / h };
  }

  function measure(rect) {
    if (!map || !rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    const f = toRef(rect);
    const w0 = (typeof weights === 'function' && weights()) || { golden: 1 };
    const num = (v) => Math.max(0, Number(v) || 0);
    const wt = { golden: num(w0.golden), blue: num(w0.blue), dawn: num(w0.dawn) };
    const vals = [];
    let sum = 0;
    for (let j = 0; j < GRID_ROWS; j++) {
      const v = f.t + ((j + 0.5) / GRID_ROWS) * (f.b - f.t);
      const py = Math.min(map.h - 1, Math.max(0, Math.floor(v * map.h)));
      for (let i = 0; i < GRID_COLS; i++) {
        const u = f.l + ((i + 0.5) / GRID_COLS) * (f.r - f.l);
        const k = py * map.w + Math.min(map.w - 1, Math.max(0, Math.floor(u * map.w)));
        const y = map.golden[k] * wt.golden + map.blue[k] * wt.blue + map.dawn[k] * wt.dawn;
        vals.push(y); sum += y;
      }
    }
    vals.sort((a, b) => a - b);
    const at = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
    return { mean: sum / vals.length, p30: at(0.3), p85: at(0.85), vals };
  }

  function report(key, rect) {
    const s = measure(rect);
    if (!s) return;
    listeners.forEach((fn) => { try { fn(key, s); } catch (err) { console.error('[ui] backdrop listener', err); } });
  }

  return {
    watch(key, getRect) { watched.set(key, getRect); load(); },
    unwatch(key) { watched.delete(key); },
    once(key, rect) { load(); report(key, rect); },
    sample(rect) { load(); return measure(rect); },
    onSample(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    refresh() { clock = PERIOD; },
    available: () => !!map,
    update(dt = 0) {
      if (!map || disposed) return;
      clock += Number.isFinite(dt) ? dt : 0;
      if (clock < PERIOD) return;
      clock = 0;
      for (const [key, getRect] of watched) { let r = null; try { r = getRect(); } catch { r = null; } report(key, r); }
    },
    dispose() { disposed = true; watched.clear(); listeners.clear(); },
  };
}
