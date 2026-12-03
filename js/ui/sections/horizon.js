// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/horizon.js — horizonStage(kit): the small placement and legibility layer
//  for words written straight onto the cove (v6 "The horizon is the page"; moved here from the
//  About section, removed in v10). Used by sections/projects.js. On top of the ui-system kit and the
//  shared.js primitives:
//    tones()                  --hz-* custom properties on kit.el (dark / light ink, pale halo, veil, accents)
//    ink(node, {rect, size, recheck})   data-ink from shared.js inkFor(); large text also gets --grad
//                             (0 when it already reads at ~7:1). recheck: only switch when the other
//                             ink is clearly better (×1.5) and the current one is under AA
//    register(node, pad)      kit.content(): the dismissal's and env.ui.zones' boxes
//    moved()                  after (re)placing: shared.js contentMoved() + section:coverage
//    avoid(fn)                an exclusion box (window px, or null) every placement keeps off
//    light()                  the sun / moon disc, its glitter path on the water, the exclusions
//    hitsLight(rect) / solveShift(rects, lo, hi)   collision test / smallest clearing shift
//    followLight(watch, resolve)  re-solve at phase boundaries, and when the light has moved more
//                             than DRIFT_PX since the last placement AND reached the words
//    crossfade(nodes, fn)     fade out, fn(), fade in
//    pools(block, {skip})     the firm glyph halo (data-halo="strong") wherever a line is short of AA,
//                             and under it one soft, edgeless pool per paragraph drawn on a canvas
//                             INSIDE the block (so it reveals and leaves with its text): only what
//                             the halo leaves short, up to a low cap
//  Its glitter model is narrower than shared.js glitterBand() (measured on the live renders: the
//  road is ±50 px at the horizon at golden, ±110 px at the beach).
// ─────────────────────────────────────────────────────────────────────────────
import * as S from './shared.js';

const { h, reducedMotion, EASE } = S;

// ---------------------------------------------------------------------------------------------
//  horizonStage
// ---------------------------------------------------------------------------------------------
const GLITTER_MIN_HW = 34;       // glitter path half width at the horizon (px at 1600 wide) ...
const GLITTER_SPREAD = 0.17;     // ... widening by this many px per px below it ...
const GLITTER_HIGH = 90;         // ... and by up to this much more as the light climbs (a high moon
                                 // scatters a broad sparkle field)
const LOW_LIGHT = 0.45;          // key light elevation (keyDir.y) under which it lays a path
const DISC_R = 44;               // px around the disc kept free (at 1600 wide)
const DRIFT_CHECK_MS = 4000;     // how often placed blocks check the moving light
const DRIFT_PX = 24;             // ... and how far (px at 1600 wide) it must have moved since the last
                                 // placement before anything is re-solved: a still sun never moves text
const INK_GAIN = 1.5;            // a re-check switches ink only for this much more contrast
const POOL_SCALE = 0.5;          // pool canvas resolution (soft shapes: half is plenty)
const POOL_PAD = { x: 24, y: 18 };   // each paragraph's pool: its lines' span inflated by this much ...
const POOL_BLUR = 48;            // ... and softened by up to this much (canvas shadowBlur in px = 2σ; a one-off
                                 // shadow, not a live filter): no edge of a box is ever seen. A small shape (a
                                 // one-line label) gets less (0.6 × its height), or the blur would thin it out
const POOL_M = POOL_PAD.x + POOL_BLUR + 6;   // pool canvas margin around the lines (holds the whole blur)
const POOL_CAP = { dark: 0.35, light: 0.5 };   // the most a pool may cover: pale under dark ink,
                                 // veil under light ink
const EMBER_LUM_DAWN = 0.6;      // the greeting's ember at dawn: never darker than this (relative luminance)
const SPOT_MAX = 0.2;            // a run of words over something dark (a trunk, a stone) may get this much
                                 // more than the cap, in a small soft spot of its own
const HALO_COVER = 0.1;          // how much of the backdrop across a line's box the firm glyph halo replaces
                                 // with its own colour, between and above the glyphs (measured on renders: the
                                 // halo hugs the strokes): a pool only tops up the rest

const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css3 = (c) => c.map((v) => Math.round(v)).join(', ');
const paleOf = (t) => [238 + 10 * (t.golden || 0), 242 - 12 * (t.golden || 0), 246 - 30 * (t.golden || 0)];


/** The nearest block-level box holding `node` inside `stop` (a paragraph, list item, label line…). */
function paraOf(node, stop) {
  for (let e = node.parentElement; e && e !== stop; e = e.parentElement) {
    const d = getComputedStyle(e).display;
    if (d !== 'contents' && !d.startsWith('inline')) return e;
  }
  return stop;
}
/** Raw client line boxes (window px, transforms included) of `block`'s visible text, merged per
 *  line; text inside .sx-sr, svg, [hidden] or `skip` is left out. Each line carries `para`: the
 *  block-level box it belongs to (lines of different paragraphs are never merged). */
function rawLines(block, skip) {
  const out = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const sel = `.sx-sr, svg, [hidden]${skip ? `, ${skip}` : ''}`;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const p = n.parentElement;
    if (!p || p.closest(sel)) continue;
    if (typeof p.checkVisibility === 'function' && !p.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(n);
    const para = paraOf(n, block);
    for (const q of range.getClientRects()) if (q.width >= 2 && q.height >= 4) out.push({ left: q.left, top: q.top, right: q.right, bottom: q.bottom, para });
  }
  out.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const r of out) {
    const c = (r.top + r.bottom) / 2;
    const l = lines.find((x) => x.para === r.para && Math.abs((x.top + x.bottom) / 2 - c) < (x.bottom - x.top) * 0.5 && r.left - x.right < 48 && x.left - r.right < 48);
    if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.top = Math.min(l.top, r.top); l.bottom = Math.max(l.bottom, r.bottom); }
    else lines.push({ ...r });
  }
  return lines;
}

export function horizonStage(kit) {
  const { el } = kit;
  const P = kit.projector;
  const registered = new Set();
  const avoids = [];

  // ------------------------------------------------------------ tone → --hz-* tokens
  function tones() {
    const t = kit.tone;
    const pale = paleOf(t);
    const st = el.style;
    st.setProperty('--hz-ink-d', css3(lerp3(t.inkDark, [10, 9, 9], 0.45)));      // a floor: a shade deeper than the tone's
    st.setProperty('--hz-ink-dd', css3(lerp3(t.inkDark, [10, 9, 9], 0.5)));    // deeper, for large dark type
    st.setProperty('--hz-ink-l', css3(t.ink));
    st.setProperty('--hz-pale', css3(pale));
    st.setProperty('--hz-veil', css3(t.veil));
    st.setProperty('--hz-acc-d', css3(lerp3(t.accentDark, t.inkDark, 0.55)));   // AA on pale sky / sand
    // v8: dawn is darker and cooler, and its accent (apricot leaning to the cool key) greys out to
    // ~[183,182,188] as rendered: the open Experience role's name read 4.35:1 on the dawn sea. Lift it
    // toward the light ink to the same floor as the ember below (dawn only; other hours keep theirs).
    let accL = t.accent;
    const accFloor = kit.env && kit.env.phase === 'dawn' ? EMBER_LUM_DAWN : 0;
    for (let i = 0; i < 8 && S.relLum(accL) < accFloor; i++) accL = lerp3(accL, t.ink, 0.2);
    st.setProperty('--hz-acc-l', css3(accL));
    // v7 fix: at dawn the greeting sits on a pale pink haze, and its thin italic in the ember accent
    // ([218,171,131], rendered ~[194,154,120]) read 3.8:1: there the ember is lifted toward the light ink
    // (a paler peach) until its relative luminance reaches EMBER_LUM_DAWN; other hours keep it as is
    let ember = t.ember;
    const floor = kit.env && kit.env.phase === 'dawn' ? EMBER_LUM_DAWN : 0;
    for (let i = 0; i < 8 && S.relLum(ember) < floor; i++) ember = lerp3(ember, t.ink, 0.2);
    st.setProperty('--hz-ember', css3(ember));
    return pale;
  }

  // ------------------------------------------------------------ ink per block (shared.js inkFor)
  /** The contrast each ink would have over a luminance sample. */
  const inkContrast = (k, lum) => (k === 'dark'
    ? S.contrast(S.relLum(kit.tone.inkDark), lum.p30)
    : S.contrast(S.relLum(kit.tone.ink), lum.p85));
  /** Sets data-ink ('dark' | 'light') on `node` from what lies behind `rect` (default: its box);
   *  large text also gets --grad (its radial pool: 0 when the ink already reads at ~7:1).
   *  Decided afresh on placement (open, layout, phase boundary); with `recheck` (the periodic
   *  check) it only ever strengthens: the other ink must be ×INK_GAIN better and the current one
   *  under AA — so a block never flips back and forth while it is read. → the ink */
  function ink(node, { rect = null, size = 'body', recheck = false } = {}) {
    const r = rect || node.getBoundingClientRect();
    const res = S.inkFor({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, { size });
    const lum = res.lum;
    let pick = res.ink;
    const cur = node.dataset.ink;
    if (recheck && cur && pick !== cur) {
      if (!lum || !(inkContrast(cur, lum) < 4.5 && inkContrast(pick, lum) >= inkContrast(cur, lum) * INK_GAIN)) pick = cur;
    }
    const changed = cur !== pick;
    if (changed) node.dataset.ink = pick;
    if (size === 'large' && (!recheck || changed)) {
      const c = lum ? inkContrast(pick, lum) : null;
      const grad = c == null ? 0.26 : Math.min(1, Math.max(0, (7 - c) / 5)) * 0.42;
      node.style.setProperty('--grad', grad.toFixed(2));
    }
    return pick;
  }

  // ------------------------------------------------------------ content: dismissal boxes, zones, coverage
  function register(node, pad = 12) {
    if (!node) return node;
    registered.add(node);
    kit.content(node, { pad });
    return node;
  }
  /** Blocks were (re)placed: the shell re-measures its dismissal boxes and env.ui.zones; the
   *  coverage (the share of the window the blocks cover) follows. */
  function moved() {
    let area = 0;
    for (const n of registered) {
      if (!n.isConnected || n.closest('[hidden]')) continue;
      const r = n.getBoundingClientRect();
      area += r.width * r.height;
    }
    kit.setCoverage(Math.min(1, area / (innerWidth * innerHeight)), { surface: 'scene' });
    S.contentMoved();
  }

  // ------------------------------------------------------------ the key light (+ exclusions) on screen
  /** An exclusion every placement keeps off: fn() → {left, top, right, bottom} (window px) | null. */
  function avoid(fn) { avoids.push(fn); }
  const unit = () => { const fr = P.frame(); return (fr.right - fr.left) / 1600; };
  /** A storytelling object's box on screen (shared.js anchor: its projected click proxy, which is
   *  roomier than the object), narrowed to the object itself: its lower `low` share, `inset` of its
   *  width off each side, then padded by `pad` px (at 1600 wide; a number or {x, y}). null until the object is in the scene. */
  function objectBox(id, { low = 1, inset = 0, pad = 14 } = {}) {
    const a = S.anchor(id);
    if (!a) return null;
    const px = (pad.x ?? pad) * unit(), py = (pad.y ?? pad) * unit(), w = a.right - a.left, hh = a.bottom - a.top;
    return { left: a.left + w * inset - px, top: a.top + hh * (1 - low) - py, right: a.right - w * inset + px, bottom: a.bottom + py };
  }
  /** { key: {x, y} | null, disc: {x, y, r} | null, band(y0, y1) → [L, R] | null, avoid: [rects] } —
   *  the sun / moon disc (when it is in the sky of the picture), its glitter path over the water
   *  between y0 and y1 (window px) and the exclusion boxes. */
  function light() {
    const av = avoids.map((f) => { try { return f(); } catch { return null; } }).filter(Boolean);
    const k = P.key();
    // dawn before sunrise (a dark blue hour): the moon has all but faded and the sun is still below
    // the sea, so there is no disc and no road to keep off
    const env = kit.env;
    const preDawn = env && env.phase === 'dawn' && !(env.sunDir && env.sunDir.y > -0.01);
    if (!k || preDawn) return { key: null, disc: null, band: () => null, avoid: av };
    const fr = P.frame();
    const u = unit();
    const hy = P.horizonY();
    const disc = k.y > fr.top - 40 && k.y < hy + 10 && k.x > fr.left - 60 && k.x < fr.right + 60 ? { x: k.x, y: k.y, r: DISC_R * u } : null;
    const lays = k.elev < LOW_LIGHT && k.elev > -0.02 && k.x > fr.left - 200 && k.x < fr.right + 200;
    const band = (y0, y1) => {
      if (!lays || y1 < hy) return null;
      const hw = (GLITTER_MIN_HW + GLITTER_HIGH * Math.min(1, Math.max(0, k.elev) / LOW_LIGHT) + GLITTER_SPREAD * Math.max(0, Math.max(y0, y1) - hy)) * u;
      return [k.x - hw, k.x + hw];
    };
    return { key: { x: k.x, y: k.y }, disc, band, avoid: av };
  }
  /** Does a (window px) rect collide with the light (the disc as a circle, or the glitter path) or
   *  with an exclusion box? */
  function hitsLight(r, L = light(), pad = 10) {
    for (const a of L.avoid) if (r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom) return true;
    if (L.disc) {
      const cx = Math.max(r.left, Math.min(L.disc.x, r.right)), cy = Math.max(r.top, Math.min(L.disc.y, r.bottom));
      if (Math.hypot(cx - L.disc.x, cy - L.disc.y) < L.disc.r + pad) return true;
    }
    const b = L.band(r.top, r.bottom);
    return !!(b && r.right > b[0] - pad && r.left < b[1] + pad);
  }
  /** The smallest |dx| (4 px steps) that moves every rect clear while the block (the span of the
   *  rects) stays inside [lo, hi]; null when there is none. */
  function solveShift(rects, lo, hi, L = light(), pad = 10) {
    if (!rects.length) return 0;
    const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
    const ok = (dx) => left + dx >= lo && right + dx <= hi && !rects.some((r) => hitsLight({ left: r.left + dx, right: r.right + dx, top: r.top, bottom: r.bottom }, L, pad));
    for (let d = 0; d <= Math.max(innerWidth, 400); d += 4) {
      if (ok(-d)) return -d;
      if (d && ok(d)) return d;
    }
    return null;
  }
  /** Re-solve the placement at each phase boundary; within a phase only when the light has moved
   *  more than DRIFT_PX since the last placement AND now reaches one of watch()'s line boxes (a still
   *  or frozen sun never moves anything). resolve() cross-fades; it is never a jump under the reader.
   *  → { mark() } — call after every placement (it remembers where the light was). */
  function followLight(watch, resolve) {
    const keyAt = () => { const k = P.key(); return k ? { x: k.x, y: k.y } : null; };
    let at = keyAt();
    kit.onPhase(() => { at = keyAt(); resolve(); });
    const timer = setInterval(() => {
      if (!el.isConnected || document.hidden) return;
      const k = keyAt();
      if (!k) return;
      if (at && Math.hypot(k.x - at.x, k.y - at.y) < DRIFT_PX * unit()) return;
      at = k;
      const L = light();
      if (watch().some((r) => hitsLight(r, L, 0))) resolve();
    }, DRIFT_CHECK_MS);
    kit.cleanup(() => clearInterval(timer));
    return { mark() { at = keyAt(); } };
  }
  /** Fade `nodes` out, run fn() (re-place), fade them back in: slow; 160 ms fades under reduced motion. */
  function crossfade(nodes, fn) {
    const list = nodes.filter((n) => n && typeof n.animate === 'function');
    if (!list.length) { fn(); return; }
    const still = reducedMotion();
    const outs = list.map((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 160 : 420, easing: S.EASE_OUT, fill: 'forwards' }));
    outs[0].onfinish = () => {
      if (!el.isConnected) return;
      fn();
      outs.forEach((a) => a.cancel());
      list.forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 160 : 900, easing: EASE }));
    };
  }

  // ------------------------------------------------------------ the pools (inside each block)
  /**
   * The glyph halo carries the text; a pool only tops up what the halo cannot. One soft shape per
   * PARAGRAPH (a block-level box: a paragraph, a list item, a label line, the row of links), drawn
   * once per placement on a canvas that is the block's own first child (z-index −1 inside the
   * block's isolated stacking context), so it reveals, cross-fades and leaves WITH its text — never
   * a blank patch on its own. The shape is a vertical gradient (each line's strength at its centre)
   * across the paragraph's span, blurred far past its box so no edge is ever seen. Pale under dark
   * ink, the veil under light ink. Any line whose ink is short of AA over the view (shared.js
   * backdropLum + poolAlpha) gives the block data-halo="strong" (a firmer glyph halo, s-*.css); the
   * pool is then only what that halo still leaves short (HALO_COVER), capped at POOL_CAP — none
   * where the halo alone reaches AA; a run of words over something dark (a trunk, a stone) gets a
   * small soft spot on top (≤ SPOT_MAX). At dawn the map is too rough to grade a pool: the 0.2 dawn
   * cap where a line is short (it reads the pale sand too dark, so 'none' is safe), else none.
   * `skip`: a selector for large type in the block (it has its own radial pool). `soft` (default 1)
   * widens the blur and the padding by that factor (Projects: its titles and blurb stack close, and
   * a tight blur there would read as one slab); the canvas margin grows to hold the whole blur.
   * → { el (the canvas), redraw() } — redraw after a placement or an ink change.
   */
  function pools(block, { skip = null, soft = 1 } = {}) {
    const PAD = { x: POOL_PAD.x * soft, y: POOL_PAD.y * soft }, BLUR = POOL_BLUR * soft;
    const M = soft === 1 ? POOL_M : PAD.x + 1.5 * BLUR + 6;   // 1.5 × blur = 3σ (shadowBlur = 2σ)
    const cv = h('canvas', { class: 'hz-pools', 'aria-hidden': 'true' });
    cv.style.cssText = 'position:absolute;z-index:-1;pointer-events:none;left:0;top:0;width:0;height:0';
    const ctx = cv.getContext('2d');
    let tries = 0, retry = 0;
    const attach = () => { if (cv.parentNode !== block) block.prepend(cv); };
    function draw() {
      attach();
      if (!ctx || !block.isConnected) return;
      const lines = el.classList.contains('is-column') ? [] : rawLines(block, skip);
      if (!lines.length) { cv.width = cv.height = 0; delete block.dataset.halo; return; }
      const t = kit.tone;
      const dark = block.dataset.ink !== 'light';
      const poolRgb = dark ? paleOf(t) : t.veil;
      const inkRgb = dark ? t.inkDark : t.ink;
      const Lp = S.relLum(poolRgb);
      // a block wearing the other phase's ink (light ink over rock by day, dark ink on the moon's
      // road) gets no pool at all — never a dark smudge in a pale phase or a pale patch in the blue hour —
      // only the firm halo. v7: golden hour is a mid-tone (no pale phase any more): either ink may
      // take its pool there (a veil on the sun's road, a pale glow beside the sun)
      const phaseDark = !(t.night > 0.5);
      const cap = dark !== phaseDark && !(t.golden > 0.5) ? 0 : dark ? POOL_CAP.dark : POOL_CAP.light;
      let missing = false, short = false;
      const k = dark ? 'p30' : 'p85';
      const spots = [];           // runs needing more than the cap: { left, right, top, bottom, a }
      const need = lines.map((l) => {
        // sampled in short runs along the line, the worst run decides: a palm trunk or a dark stone
        // under a few words is lost in the whole line's percentiles
        const n = Math.max(1, Math.round((l.right - l.left) / 80));
        let worst = 0;
        for (let j = 0; j < n; j++) {
          const a = l.left + ((l.right - l.left) * j) / n, b = l.left + ((l.right - l.left) * (j + 1)) / n;
          const smp = S.backdropLum(kit.env, t, { left: a, top: l.top, right: b, bottom: l.bottom });
          if (!smp) { missing = true; short = true; return cap; }
          if (S.poolAlpha(smp, inkRgb, poolRgb) > 0) short = true;
          // what is left once the firm halo has replaced HALO_COVER of the view around the glyphs
          const a2 = S.poolAlpha({ ...smp, [k]: smp[k] + (Lp - smp[k]) * HALO_COVER }, inkRgb, poolRgb);
          if (a2 > cap + 0.02 && cap > 0) spots.push({ left: a, right: b, top: l.top, bottom: l.bottom, a: Math.min(SPOT_MAX, a2 - cap) });
          worst = Math.max(worst, a2);
        }
        return Math.min(cap, worst);
      });
      if (short) block.dataset.halo = 'strong'; else delete block.dataset.halo;
      const retryLater = () => { if (missing && tries < 10 && !retry) { tries++; retry = setTimeout(() => { retry = 0; draw(); }, 500); } };
      const groups = new Map();
      lines.forEach((l, i) => { if (!groups.has(l.para)) groups.set(l.para, []); groups.get(l.para).push(i); });
      const shapes = [...groups.values()].filter((g) => g.some((i) => need[i] > 0.01));
      if (cap <= 0 || !shapes.length) { cv.width = cv.height = 0; retryLater(); return; }
      const B = block.getBoundingClientRect();
      const used = shapes.flat().map((i) => lines[i]);
      const x0 = Math.min(...used.map((l) => l.left)) - M, y0 = Math.min(...used.map((l) => l.top)) - M;
      const x1 = Math.max(...used.map((l) => l.right)) + M, y1 = Math.max(...used.map((l) => l.bottom)) + M;
      const W = x1 - x0, H = y1 - y0;
      Object.assign(cv.style, { left: `${(x0 - B.left).toFixed(1)}px`, top: `${(y0 - B.top).toFixed(1)}px`, width: `${W.toFixed(1)}px`, height: `${H.toFixed(1)}px` });
      const cw = Math.max(1, Math.round(W * POOL_SCALE)), chh = Math.max(1, Math.round(H * POOL_SCALE));
      if (cv.width !== cw || cv.height !== chh) { cv.width = cw; cv.height = chh; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, chh);
      // each paragraph: its span filled with a vertical alpha gradient, drawn off-canvas so only its
      // blurred shadow (in the pool colour) lands — the shape's alpha becomes the shadow's alpha
      const OFF = W + 40;
      ctx.setTransform(POOL_SCALE, 0, 0, POOL_SCALE, 0, 0);
      const blurOf = (w, hh) => Math.min(BLUR, Math.max(16 * soft, 0.6 * soft * Math.min(w, hh))) * POOL_SCALE;
      ctx.shadowOffsetX = OFF * POOL_SCALE;
      ctx.shadowOffsetY = 0;
      ctx.shadowColor = `rgb(${css3(poolRgb)})`;
      for (const g of shapes) {
        const ls = g.map((i) => lines[i]);
        const top = Math.min(...ls.map((l) => l.top)) - PAD.y, bottom = Math.max(...ls.map((l) => l.bottom)) + PAD.y;
        const left = Math.min(...ls.map((l) => l.left)) - PAD.x, right = Math.max(...ls.map((l) => l.right)) + PAD.x;
        const grad = ctx.createLinearGradient(0, top - y0, 0, bottom - y0);
        const span = Math.max(1, bottom - top);
        g.forEach((i) => {
          const l = lines[i];
          grad.addColorStop(Math.min(1, Math.max(0, ((l.top + l.bottom) / 2 - top) / span)), `rgba(0, 0, 0, ${need[i].toFixed(3)})`);
        });
        ctx.fillStyle = grad;
        ctx.shadowBlur = blurOf(right - left, bottom - top);
        ctx.fillRect(left - x0 - OFF, top - y0, right - left, bottom - top);
      }
      // the spots: a rounded run, softened by the same blur (adds to the paragraph's pool)
      for (const sp of spots) {
        ctx.fillStyle = `rgba(0, 0, 0, ${sp.a.toFixed(3)})`;
        ctx.shadowBlur = blurOf(sp.right - sp.left + 2 * PAD.x, sp.bottom - sp.top + PAD.y);
        ctx.beginPath();
        const sw = sp.right - sp.left + 2 * PAD.x, sh = sp.bottom - sp.top + PAD.y;
        if (ctx.roundRect) ctx.roundRect(sp.left - PAD.x - x0 - OFF, sp.top - PAD.y / 2 - y0, sw, sh, sh / 2); else ctx.rect(sp.left - PAD.x - x0 - OFF, sp.top - PAD.y / 2 - y0, sw, sh);
        ctx.fill();
      }
      // the luminance map loads once per page: redraw when it arrives
      retryLater();
    }
    kit.cleanup(() => clearTimeout(retry));
    attach();
    return { el: cv, redraw: draw };
  }

  const stage = { tones, ink, register, moved, avoid, objectBox, light, hitsLight, solveShift, followLight, crossfade, pools };
  el.__horizon = stage;         // read by the dev probes (.snaps/*): the placement model of this section
  return stage;
}
