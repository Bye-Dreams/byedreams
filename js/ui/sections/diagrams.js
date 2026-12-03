// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/diagrams.js — hairline technical drawings (inline SVG strings).
//  Each figure illustrates ONLY what js/content.js states about a project or a note: no invented
//  numbers, screenshots or components, and every label is a phrase of that project's blurb / metric
//  or that note's body (or plain chart chrome: 'ask', 'bid', 'this compiler'). No captions: the
//  lede / the paragraph beside the figure already says it. Generated locally (trusted markup).
//
//  figure(name) → { svg, alt } | null
//    'compiler'      WLP4 → typed syntax trees → optimizing compiler backend → ARM64 assembly
//    'instructions'  executed instructions vs the canonical compiler (76.9% fewer, as stated)
//    'orderbook'     price levels with per-price FIFO queues, an incoming order, partial fills,
//                    the in-memory matching path, sequence-numbered WebSocket book updates,
//                    PostgreSQL, contracts resolving from official university APIs
//    'book-levels'   the ladder alone (the order-book note)
//    'mosaic'        prompts → React/SSE streaming layer → morphdom DOM patching → dashboards;
//                    backend integrations → Python framework → LiteLLM-compatible tool schemas → agents
//    'site'          signed distance field · Gerstner swell · a twelve-minute day
//    'quote-rule'    bid / midpoint / ask: the quote rule, Lee–Ready's fall-back to the tick test
//  projectFigures(project) → [names]   (by title keywords; [] when nothing fits)
//  noteFigures(slug) → [{ after: 'heading text', name }]
//  fitFigures(root) → stop()   keeps every drawing's type at its intended SCREEN size (see below)
//
//  Scale: each drawing is laid out in user units for the width it is usually shown at (~500 px:
//  the chalk on the sand, the case sheet's right column, a note's measure), labels at 13 / 12 px.
//  fitFigures() watches each drawing's rendered width (ResizeObserver: unaffected by the entrance
//  transforms) and sets --dg-k = viewBox width ÷ rendered width on it; the sections' CSS sizes the
//  text as calc(13px * var(--dg-k)), so labels stay ~13 px however wide the drawing is drawn.
//  --dg-k is clamped (0.8–1.3) so the geometry always has room; the svg's max-width (1.25 × its
//  viewBox) keeps a small drawing from being blown up.
//
//  Styling hooks: .dg-l line · .dg-t thin · .dg-a accent · .dg-hl the ONE highlighted element (the
//  only accent the chalk keeps) · .dg-f soft fill · .dg-fa accent fill · .dg-x label · .dg-s small
//  label · .dg-n italic note · .dg-b a label written inside a box (the chalk sets it in the serif
//  italic, so the boxes read as drawn, not as UI chips) · .dg-d dashed · .dg-mono. Colours come from --dg-ink / --dg-soft /
//  --dg-line / --dg-thin / --dg-accent / --dg-fill, set on the .dg by the section that shows it
//  (chalked on the sand: css/s-projects.css; the case sheet: css/s-case.css; a note: css/s-article.css).
// ─────────────────────────────────────────────────────────────────────────────

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const T = (x, y, str, cls = 'dg-x', anchor = 'start') => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(str)}</text>`;
const L = (x1, y1, x2, y2, cls = 'dg-l') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;
const R = (x, y, w, h, cls = 'dg-l', rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${cls}"/>`;
const P = (d, cls = 'dg-l') => `<path d="${d}" class="${cls}"/>`;
const C = (cx, cy, r, cls = 'dg-l') => `<circle cx="${cx}" cy="${cy}" r="${r}" class="${cls}"/>`;
/** An arrow with an open hairline head. */
function A(x1, y1, x2, y2, cls = 'dg-l') {
  const a = Math.atan2(y2 - y1, x2 - x1), s = 5;
  const h1 = [x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)], h2 = [x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)];
  return `<path d="M${x1} ${y1} L${x2} ${y2} M${h1[0].toFixed(1)} ${h1[1].toFixed(1)} L${x2} ${y2} L${h2[0].toFixed(1)} ${h2[1].toFixed(1)}" class="${cls}"/>`;
}
/** A page of "lines" (no text: just the rhythm of source / assembly). */
function page(x, y, w, h, rows, mono = false) {
  let s = R(x, y, w, h, 'dg-l');
  for (let i = 0; i < rows; i++) {
    const yy = y + 10 + i * ((h - 18) / Math.max(1, rows - 1));
    const indent = mono ? (i % 3 === 0 ? 6 : 12) : ((i * 7) % 3) * 5 + 6;
    const len = mono ? w - indent - 8 - ((i * 13) % 4) * 4 : w - indent - 6 - ((i * 11) % 5) * 5;
    s += L(x + indent, yy, x + indent + Math.max(8, len), yy, 'dg-t');
  }
  return s;
}
const svg = (w, h, body, label) => `<svg class="dg" viewBox="0 0 ${w} ${h}" style="max-width:${Math.round(w * 1.25)}px" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMinYMid meet">${body}</svg>`;

// ---------------------------------------------------------------- compiler (500 × 176)
function compiler() {
  let b = '';
  b += page(4, 40, 52, 72, 6);
  b += T(30, 132, 'WLP4', 'dg-x', 'middle');
  b += T(4, 151, 'statically typed', 'dg-n') + T(4, 168, 'C-like language', 'dg-n');
  b += A(62, 76, 88, 76);
  // typed syntax trees
  const n = [[128, 36], [104, 70], [152, 70], [92, 104], [116, 104], [140, 104], [164, 104]];
  const e = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]];
  for (const [i, j] of e) b += L(n[i][0], n[i][1] + 4, n[j][0], n[j][1] - 4, 'dg-t');
  n.forEach(([x, y], i) => { b += C(x, y, i === 0 ? 4.5 : 4, i === 0 ? 'dg-l dg-f' : 'dg-l'); });
  b += T(128, 132, 'typed syntax trees', 'dg-x', 'middle');
  b += A(178, 76, 202, 76);
  // the optimizing compiler backend
  b += P('M212 26 H209 V134 H212', 'dg-t') + P('M368 26 H371 V134 H368', 'dg-t');
  b += T(290, 15, 'optimizing compiler backend', 'dg-s', 'middle');
  b += R(216, 32, 148, 26, 'dg-l dg-a dg-hl') + T(290, 49.5, 'constant folding', 'dg-x dg-b', 'middle');
  b += R(216, 64, 148, 40, 'dg-l dg-a') + T(290, 81, 'register-to-register', 'dg-x dg-b', 'middle') + T(290, 96, 'code-generation path', 'dg-s dg-b', 'middle');
  b += R(216, 110, 148, 20, 'dg-t dg-d') + T(290, 124, 'and more', 'dg-n', 'middle');
  b += A(378, 76, 404, 76);
  b += page(414, 40, 52, 72, 8, true);
  b += T(440, 132, 'ARM64 assembly', 'dg-x', 'middle');
  return { svg: svg(500, 176, b, 'Pipeline: WLP4 source, typed syntax trees, an optimizing compiler backend with constant folding and a register-to-register code-generation path, ARM64 assembly'), alt: '' };
}

// ---------------------------------------------------------------- instructions (500 × 100)
function instructions() {
  const x0 = 138, W = 354, ours = W * (1 - 0.769);
  let b = '';
  b += T(x0, 13, 'Executed instructions', 'dg-s');
  b += T(x0 - 10, 41, 'canonical compiler', 'dg-x', 'end') + R(x0, 28, W, 17, 'dg-l dg-f');
  b += T(x0 - 10, 72, 'this compiler', 'dg-x', 'end') + R(x0, 59, ours, 17, 'dg-l dg-a dg-fa dg-hl');
  b += T(x0 + ours + 10, 72, '76.9% fewer instructions', 'dg-x');
  b += L(x0, 22, x0, 86, 'dg-t');
  b += P(`M${(x0 + ours).toFixed(1)} 82 V90 H${x0 + W} V82`, 'dg-t dg-d');
  return { svg: svg(500, 100, b, 'Bar chart: this compiler executes 76.9 percent fewer instructions than the canonical compiler'), alt: '' };
}

// ---------------------------------------------------------------- order book
/** The ladder: asks above (best ask lowest), bids below (best bid highest), each level a FIFO queue
 *  (shapes only: relative sizes, no quantities). `fills` names the project's 'partial fills'. */
function ladder(fills = true) {
  let b = '';
  const x0 = 70;
  const asks = [[18, 13, 24, 11], [16, 20, 12], [26, 11, 18], [14, 17]];
  const bids = [[22, 12, 17], [13, 24, 11, 16], [18, 14], [25, 12, 20, 10]];
  const level = (y, orders, side, i) => {
    let s = L(x0 - 4, y, x0 + 190, y, 'dg-t');
    let x = x0;
    orders.forEach((w, k) => {
      const first = k === 0 && i === 0;
      s += R(x, y - 13, w * 1.4, 10, first ? 'dg-l dg-a' : 'dg-l');
      if (first && side === 'ask') s += R(x, y - 13, w * 1.4 * 0.55, 10, 'dg-a dg-fa dg-hl');
      x += w * 1.4 + 4;
    });
    return s;
  };
  asks.forEach((o, i) => { b += level(112 - i * 20, o, 'ask', i); });
  bids.forEach((o, i) => { b += level(166 + i * 20, o, 'bid', i); });
  b += T(x0 - 10, 108, 'best ask', 'dg-x', 'end') + T(x0 - 10, 162, 'best bid', 'dg-x', 'end');
  b += T(x0 - 10, 52, 'asks', 'dg-n', 'end') + T(x0 - 10, 226, 'bids', 'dg-n', 'end');
  b += A(x0, 9, x0 + 50, 9, 'dg-t') + T(x0 + 58, 13, 'price–time priority', 'dg-s');
  b += T(x0 + 190, 34, 'per-price FIFO queues', 'dg-n', 'end');
  b += A(x0 + 190, 126, x0 + 26, 126, 'dg-l dg-a');
  b += T(x0 + 190, 143, fills ? 'incoming order · partial fills' : 'incoming order', 'dg-s', 'end');
  return b;
}
function orderbook() {
  let b = ladder(true);
  const cx = 384;
  b += A(266, 136, 318, 136, 'dg-t');
  b += R(324, 120, 120, 34, 'dg-l') + T(cx, 134, 'in-memory', 'dg-x dg-b', 'middle') + T(cx, 148, 'matching path', 'dg-x dg-b', 'middle');
  // sequence-numbered WebSocket book updates
  b += A(cx, 118, cx, 64, 'dg-l');
  ['n', 'n+1', 'n+2'].forEach((t, i) => { b += R(cx - 55 + i * 38, 42, 34, 17, 'dg-l dg-a') + T(cx - 38 + i * 38, 54.5, t, 'dg-s dg-b', 'middle'); });
  b += T(cx, 16, 'sequence-numbered', 'dg-s', 'middle') + T(cx, 31, 'WebSocket book updates', 'dg-s', 'middle');
  // persistence
  b += L(cx, 154, cx, 178, 'dg-t dg-d');
  b += P(`M${cx - 30} 184 a30 6 0 0 0 60 0 a30 6 0 0 0 -60 0 v22 a30 6 0 0 0 60 0 v-22`, 'dg-l') + T(cx, 228, 'PostgreSQL', 'dg-x', 'middle');
  // resolution
  b += T(516, 250, 'contracts resolve automatically', 'dg-n', 'end') + T(516, 266, 'from official university APIs', 'dg-n', 'end');
  return { svg: svg(520, 272, b, 'A price-time-priority order book: ask and bid price levels, each a FIFO queue; an incoming order partially fills the first order at the best ask; the in-memory matching path streams sequence-numbered WebSocket book updates and is backed by PostgreSQL; contracts resolve automatically from official university APIs'), alt: '' };
}
function bookLevels() {
  return { svg: svg(270, 236, ladder(false), 'Order book price levels, each a FIFO queue of resting orders; an incoming order fills the first resting order at the best ask'), alt: '' };
}

// ---------------------------------------------------------------- Mosaic (520 × 206)
function mosaic() {
  let b = '';
  // lane 1: prompts → streaming layer → DOM patching → dashboards
  b += R(4, 22, 98, 24, 'dg-l') + L(12, 34, 76, 34, 'dg-t') + L(82, 28, 82, 40, 'dg-l dg-a');
  b += T(4, 64, 'natural-language', 'dg-s') + T(4, 78, 'prompts', 'dg-s');
  b += A(108, 34, 128, 34);
  [0, 1, 2, 3, 4].forEach((i) => { b += R(134 + i * 17, 27, 12, 14, i < 3 ? 'dg-l dg-a' + (i === 0 ? ' dg-hl' : '') : 'dg-t dg-d'); });
  b += T(134, 64, 'React/SSE', 'dg-s') + T(134, 78, 'streaming layer', 'dg-s');
  b += A(226, 34, 246, 34);
  b += R(252, 16, 112, 36, 'dg-l') + L(262, 26, 300, 26, 'dg-t') + L(272, 34, 330, 34, 'dg-t') + L(272, 42, 316, 42, 'dg-l dg-a');
  b += T(252, 64, 'morphdom', 'dg-s') + T(252, 78, 'DOM patching', 'dg-s');
  b += A(370, 34, 390, 34);
  b += R(396, 6, 120, 62, 'dg-l') + L(396, 16, 516, 16, 'dg-t');
  b += R(402, 22, 52, 22, 'dg-l dg-a') + R(458, 22, 52, 22, 'dg-l dg-a') + R(402, 48, 108, 14, 'dg-t dg-d');
  b += T(516, 90, 'dashboards, widgets and', 'dg-n', 'end') + T(516, 105, 'interactive data apps', 'dg-n', 'end');
  b += T(4, 100, 'renders generated dashboards incrementally', 'dg-n');
  // lane 2: integrations → introspection → tool schemas → agents
  b += L(4, 120, 516, 120, 'dg-t dg-d');
  [0, 1, 2].forEach((i) => { b += R(4 + i * 34, 140, 28, 22, 'dg-l'); });
  b += T(4, 184, 'backend integrations', 'dg-s');
  b += A(108, 151, 128, 151);
  b += R(134, 131, 132, 40, 'dg-l') + T(200, 148, 'Python framework', 'dg-x dg-b', 'middle') + T(200, 163, 'introspects', 'dg-s dg-b', 'middle');
  b += A(272, 151, 290, 151);
  b += T(296, 156, '{ }', 'dg-x dg-mono') + T(324, 156, '{ }', 'dg-x dg-mono') + T(352, 156, '{ }', 'dg-x dg-mono');
  b += T(296, 184, 'LiteLLM-compatible', 'dg-s') + T(296, 198, 'tool schemas', 'dg-s');
  b += A(404, 151, 424, 151);
  b += C(442, 151, 8, 'dg-l dg-a') + C(464, 144, 6, 'dg-l') + C(466, 160, 5, 'dg-l');
  b += T(434, 184, 'autonomous', 'dg-x') + T(434, 198, 'agents', 'dg-x');
  return { svg: svg(520, 206, b, 'Two flows: natural-language prompts stream through a React/SSE layer that renders dashboards incrementally with morphdom DOM patching; a Python framework introspects backend integrations and emits LiteLLM-compatible tool schemas for autonomous agents'), alt: '' };
}

// ---------------------------------------------------------------- this website (520 × 152)
function site() {
  let b = '';
  // signed distance field isolines around an arch-like zero contour
  const cx = 80, cy = 82;
  [34, 25, 16].forEach((r, i) => { b += P(`M${cx - r - 20} ${cy + 26} C${cx - r - 20} ${cy - r - 18}, ${cx + r + 20} ${cy - r - 18}, ${cx + r + 20} ${cy + 26}`, i === 2 ? 'dg-l dg-a' : 'dg-t'); });
  b += L(cx - 72, cy + 26, cx + 72, cy + 26, 'dg-t');
  b += T(cx, 142, 'signed distance field', 'dg-x', 'middle');
  // Gerstner swell: three components and their sum
  const x0 = 192, w = 140;
  const comps = [[1, 0.9, 0], [2.3, 0.45, 1.1], [3.7, 0.25, 2.3]];
  const wave = (f) => { let d = ''; for (let i = 0; i <= 48; i++) { const t = i / 48; d += `${i ? 'L' : 'M'}${(x0 + t * w).toFixed(1)} ${f(t).toFixed(1)}`; } return d; };
  comps.forEach(([k, a, ph], i) => { b += P(wave((t) => 30 + i * 15 + a * 6 * Math.sin(k * 6.283 * t + ph)), 'dg-t'); });
  b += P(wave((t) => 96 + comps.reduce((s, [k, a, ph]) => s + a * 8 * Math.sin(k * 6.283 * t + ph), 0)), 'dg-l dg-a dg-hl');
  b += T(x0 - 8, 100, 'Σ', 'dg-x', 'end');
  b += T(x0 + w / 2, 142, 'Gerstner swell', 'dg-x', 'middle');
  // a twelve-minute day with no daytime (v8: three phases): golden hour low on the right, the moon
  // (blue hour) at the top, dawn low on the left
  const ax = 438, ay = 104, r = 62;
  b += P(`M${ax - r} ${ay} A${r} ${r} 0 0 1 ${ax + r} ${ay}`, 'dg-t dg-d') + L(ax - r - 12, ay, ax + r + 12, ay, 'dg-t');
  b += C(ax + 52, ay - 32, 6, 'dg-l dg-a dg-fa') + C(ax - 52, ay - 32, 6, 'dg-l dg-a');
  b += C(ax, ay - r, 5, 'dg-l') + P(`M${ax - 3} ${ay - r - 4} a5 5 0 0 0 5 8`, 'dg-t');
  b += T(ax, ay - r - 12, 'blue hour', 'dg-s', 'middle') + T(ax + 52, ay + 18, 'golden hour', 'dg-s', 'middle') + T(ax - 52, ay + 18, 'dawn', 'dg-s', 'middle');
  b += T(ax, 142, 'a twelve-minute day', 'dg-x', 'middle');
  return { svg: svg(520, 152, b, 'Three sketches: isolines of a signed distance field; three Gerstner waves and their sum; the arc of a twelve-minute day through golden hour, blue hour and dawn'), alt: '' };
}

// ---------------------------------------------------------------- quote rule (500 × 146)
function quoteRule() {
  let b = '';
  const x0 = 70, x1 = 492, ask = 22, bid = 122, mid = 72;
  b += L(x0, ask, x1, ask, 'dg-l') + T(x0 - 10, ask + 4, 'ask', 'dg-x', 'end');
  b += L(x0, bid, x1, bid, 'dg-l') + T(x0 - 10, bid + 4, 'bid', 'dg-x', 'end');
  b += L(x0, mid, x1, mid, 'dg-t dg-d') + T(x0 - 10, mid + 4, 'midpoint', 'dg-s', 'end');
  b += C(126, 44, 4.5, 'dg-l dg-a dg-fa dg-hl') + T(136, 48, 'above the mid is a buy', 'dg-s');
  b += C(170, 100, 4.5, 'dg-l') + T(180, 104, 'below it is a sell', 'dg-s');
  b += C(334, mid, 4.5, 'dg-l dg-a') + T(344, mid - 9, 'left unclassified', 'dg-s');
  b += T(344, mid + 19, 'Lee–Ready: falling back', 'dg-n') + T(344, mid + 35, 'to the tick test', 'dg-n');
  b += P(`M${x0 + 4} ${ask + 7} V${mid - 5}`, 'dg-t') + P(`M${x0 + 4} ${mid + 5} V${bid - 7}`, 'dg-t');
  return { svg: svg(500, 132, b, 'The quote rule: a trade above the midpoint between bid and ask is a buy, below it a sell; trades exactly at the midpoint are left unclassified, and Lee–Ready falls back to the tick test for them'), alt: '' };
}

const FIG = { compiler, instructions, orderbook, 'book-levels': bookLevels, mosaic, site, 'quote-rule': quoteRule };

export function figure(name) {
  const f = FIG[name];
  return f ? f() : null;
}

/** Which drawings belong to a project (matched on its title so content.js needs no new fields). */
export function projectFigures(p) {
  const t = String((p && p.title) || '').toLowerCase();
  if (p && Array.isArray(p.figures)) return p.figures.filter((n) => FIG[n]);
  if (/wlp4|compiler/.test(t)) return ['compiler', 'instructions'];
  if (/order|market|clob|campus/.test(t)) return ['orderbook'];
  if (/mosaic/.test(t)) return ['mosaic'];
  if (/website|this site/.test(t)) return ['site'];
  return [];
}

/** Figures placed after a heading of a note (by slug). */
export function noteFigures(slug) {
  return ({
    'trade-classification': [{ after: 'The quote rule', name: 'quote-rule' }],
    'order-book-anatomy': [{ after: 'Levels and queues', name: 'book-levels' }],
  })[slug] || [];
}

// ---------------------------------------------------------------- screen-size type
const K_MIN = 0.8, K_MAX = 1.3;
/** Keep the labels of every drawing inside `root` at their intended screen size: --dg-k on each
 *  svg.dg = viewBox width ÷ rendered width (clamped), refreshed whenever a drawing's width changes.
 *  Drawings added to `root` later are picked up on the next call (call it after filling).
 *  → stop() (disconnects the observer). */
export function fitFigures(root) {
  if (!root) return () => {};
  const set = (svgEl, w) => {
    const vb = svgEl.viewBox && svgEl.viewBox.baseVal;
    if (!vb || !vb.width || !(w > 0)) return;
    const k = Math.min(K_MAX, Math.max(K_MIN, vb.width / w));
    const v = k.toFixed(3);
    if (svgEl.style.getPropertyValue('--dg-k') !== v) svgEl.style.setProperty('--dg-k', v);
  };
  const list = [...root.querySelectorAll('svg.dg')];
  if (typeof ResizeObserver !== 'function') {
    list.forEach((el) => set(el, el.clientWidth || el.getBoundingClientRect().width));
    return () => {};
  }
  const ro = new ResizeObserver((entries) => { for (const e of entries) set(e.target, e.contentRect.width); });
  list.forEach((el) => ro.observe(el));
  return () => ro.disconnect();
}
