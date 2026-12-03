// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/art.js — Art: the wall and one painting (v6 "The horizon is the page").
//
//  THE WALL (#art). The lights go down: the current scene LIVES ON behind the works (owner 2026-11-22: "when
//  it pops up, the background should still be moving/animating with sounds"): it keeps rendering at its
//  full rate (coverage ART_COVERAGE, surface 'gallery': below main.js's 15 fps throttle and its hold, so
//  waves, wind and clouds keep moving; a world keeps calling frame(), worlds.js underOverlay 'live'), its
//  ambience keeps playing, ducked like any overlay (env.overlay), and it is dimmed, slightly
//  desaturated behind the works (v11: BACKDROP below, over any scene), so the place is
//  still there, subdued, and the wall keeps the hour's temperature. In the classic cove the sea horizon
//  survives as a hairline and is the hanging line; over the painted cove and the worlds the line is an
//  undrawn eye line just under the middle (v11, layout()). Every painting
//  hangs with its centre on it (the museum's eye-level hang). Salon rhythm: two neighbouring
//  landscapes share a column as a stacked pair (one above the line, one below, the same width —
//  the narrower one's — on one centre line, 24 px apart across the line), portraits stand ~430 px
//  tall, the featured wide piece ~290, other wide pieces ~300, squares ~320; every column is 56 px
//  from the next (1600 × 900 reference, scaled to the window and to the room the horizon leaves
//  above and below). The wall
//  text stands on the horizon at the left: 'Bye Dreams' (italic, ~66 px) above the line; the
//  Instagram link and the count, computed from the data, under it. A 1 px position rail sits at
//  the foot. No captions, titles, byline, counters or instructions: the paintings are images only
//  (owner's rule): every image's alt text is just 'Painting' (no byline), and the wall is labelled
//  with the section's own blurb from content.js ('Paintings, as Bye Dreams').
//  Walking the wall (v11 Part O, owner: "the scrolling in the art wall should be smooth"): the mouse
//  wheel or a trackpad anywhere over the section or the header band glides it (vertical notches map to x,
//  1.6x and eased; trackpad deltas followed ~1:1, the OS momentum kept); click-and-drag (past 6 px it is a
//  drag, not a click; let go while moving and the wall coasts; a press on a travelling wall only stops it);
//  the two arrows at the frame's left and right edges on the hanging line (thin line chevrons in the light
//  ink with the header's halo, no words; faded and disabled at either end, the wall does not loop) and
//  <- / -> glide it to centre the previous / next column; Home / End. Ctrl + wheel (pinch-zoom) stays the
//  browser's; otherwise no page scroll and no browser swipe-back. Reduced motion: no easing and no
//  coasting. Thumbnails load lazily (IntersectionObserver, about one screen ahead); the full-resolution
//  file is only ever requested by the viewer.
//
//  ONE PAINTING (#art/<id>). The work opens from its place on the wall (FLIP, 480 ms) to the
//  largest size that fits; the wall deepens one more step and the horizon survives only as two
//  stubs at the edges of the frame. The left / right halves of the painting are Previous / Next
//  (real buttons, no cursor note), and the same two arrows as the wall's sit at the frame's edges (the
//  viewer loops, so they never fade); EVERYTHING ELSE goes back to the wall (v11 Part O: a click anywhere
//  that is not the painting or a control). The header steps back to 40 % (html[data-immersive="dim"],
//  css/s-painting.css). <- / ->, the arrows, the wheel / a trackpad (one painting per gesture:
//  wheelStepper) and a horizontal swipe / mouse drag step (the history entry is replaced); Esc / Back / a
//  click outside go up one level (the router), and the painting shrinks back into its place on the wall,
//  which has been brought to it (centred where the wall allows). The thumbnail shows at once and the full
//  image swaps in once decoded; the neighbours' full files are warmed. A cold deep link opens straight
//  into the viewer (a fade, no FLIP). Keyboard: the viewer itself takes focus on open (the wall behind it
//  is inert), so the order is viewer -> Previous -> Next (the halves) -> the two arrows.
//
//  NO GUIDE TEXT (v11 Part O, owner): no cursor notes ('Previous', 'Next', 'Back to the wall': router.js
//  quietCue), no lower-left 'Back to the cove' / 'Back to <section>' (world-back.js), no focus-only
//  'Back to ...' links (the kit's is hidden in Art by s-art.css). The buttons keep their aria-labels.
//
//  LEAVING (v11 Part O: Art is an overlay, not a world): on the wall a click on empty space closes Art and
//  returns to the scene or section beneath (router.js: one level up), as do Esc, the header name and nav;
//  a click on a painting opens it. With one painting open, a click outside it goes back to the wall. Both
//  are the router's DISMISSAL: the wall and the viewer are registered surfaces (shared.registerSurface:
//  they count as outside); the works, the wall text and the wall's arrows are registered content
//  (shared.registerContent) only while the wall shows (their invisible boxes under the viewer used to
//  swallow outside clicks there), the painting itself (no pad) and the viewer's arrows while it is open.
//  A drag (>= 6 px) or a press on a travelling wall is never a click (the router's move limit; the wall
//  drops its surface mark for a press that only stops it). A backstop (viewer 'pointerup') catches what the
//  router declines in the viewer (e.g. env.hover): press and release on the same bare element, < 6 px of
//  travel, >= 300 ms after opening, no popover open.
//  Touch: no outside-click; swipe steps.
//  Styles: css/s-art.css (wall) and css/s-painting.css (viewer), scoped under .sx--art.
// ─────────────────────────────────────────────────────────────────────────────
import contentDefault from '../../content.js';
import { h, s, icon, reveal, reducedMotion, registerContent, registerSurface, contentMoved, EASE, EASE_OUT, EASE_GESTURE, MOTION } from './shared.js';
import { sceneBackdrop } from '../scene-backdrop.js';
import { isAnyPopoverOpen } from '../popover.js';

// ---- v11 (BRIEF_V11 decision 6): the gallery is an OVERLAY over whatever scene is current — the painted or
// the classic cove, Experience, Contact (with or without its words), Notes (with or without the reader). The
// scene is never left or reset (worlds.js overlaySections keeps the world up, router.js keeps the section
// beneath, inert). What happens to the scene behind the paintings is one treatment in two parts:
//   1. js/ui/scene-backdrop.js (z 15, under the labels and sections): a backdrop-filter that DIMS
//      (brightness ×) and slightly DESATURATES the held frame and the world's own
//      layers, plus, while one painting is open, a very faint wash of that painting's average colour;
//   2. the wall's own shade (.art-shade, --art-shade): a flat neutral black on top, which keeps the
//      darkness even where the filter alone leaves a bright sky.
// v11 fix 1 (critic r1): the treatment is a SHARE of each scene's own light, not one absolute darkness, so
// a bright golden sky stays a (subdued) golden sky and a night stays a night: the scene darkened slightly,
// desaturated a little; the paintings separate by their contact shadow and the edge vignette.
//   keep        the share of the scene's light (linear luminance) left in the open parts of the frame
//               (0.35–0.45; measured side by side on 1600 × 900 renders: .snaps/v11/art/r2/, .snaps/v11b/shell/art/)
//   desaturate  0..1
//   night       added to keep in proportion to env.night (the classic cove's blue hour is near black already)
// keep → one sRGB multiplier (Chrome's brightness() scales the encoded values), split between the filter
// (dim) and a light flat neutral shade on top (SHADE, which also stands in where backdrop-filter is missing).
// v11 pass 2 (critic r1, compositor cost): NO blur. A live backdrop-filter blur is recomputed by the GPU on
// every frame the wall scrolls: +3.6 to 6 ms GPU-process time per frame at 2560 × 1440 (Intel Arc, Chrome
// trace, .snaps/v11b/shell/trace-art-2560.json), the same as a CSS filter on the canvas; brightness and
// saturate alone cost +0.2 ms. The scene is subdued by light and colour only; the paintings separate by
// their contact shadow and the edge vignette (s-art.css). (soften stays in the API at 0.)
// A scene owner who changes their scene a lot may retune their row; the share keeps it sensible anyway.
const BACKDROP = {
  painted: { keep: 0.36, desaturate: 0.3 },
  classic: { keep: 0.38, desaturate: 0.25, night: 0.2 },
  contact: { keep: 0.36, desaturate: 0.3 },
  experience: { keep: 0.45, desaturate: 0.2 },
  notes: { keep: 0.4, desaturate: 0.25 },
};
const SHADE = 0.1;                // the flat neutral shade's alpha (s-art.css .art-shade, under the vignette)
// What Art reports to the shell (router → ui.js env.overlay → main.js, audio.js, interaction.js): just under
// main.js THROTTLE.overlay (0.85, where the scene would drop to 15 fps; 0.98 or surface 'wall' hold the frame),
// so the scene behind renders at full rate; ≥ 0.5 still keeps the cove's own picks off (interaction.js) and the
// ambience dips by 0.84 of audio-graph's overlay duck (≈ −2.5 dB, was −3 dB at coverage 1).
const ART_COVERAGE = 0.84;
const ART_SURFACE = 'gallery';
const TINT_ALPHA = 0.07;          // the selected painting's wash over the scene (under the viewer's own shade)
/** which scene the gallery is over: the world that is up, else the cove variant */
function sceneOf(env) {
  const w = env && env.world;
  if (w && w.name && w.state !== 'leaving' && BACKDROP[w.name]) return w.name;
  return env && env.cove === 'classic' ? 'classic' : 'painted';
}
/** the scene's treatment, with the hour's darkness folded in (classic cove) */
function backdropOf(env) {
  const scene = sceneOf(env), b = BACKDROP[scene];
  const n = scene === 'classic' ? Math.min(1, Math.max(0, +(env && env.night) || 0)) : 0;
  const keep = Math.min(0.9, Math.max(0.1, b.keep + (b.night || 0) * n));
  const m = Math.pow(keep, 1 / 2.2);                     // linear share → sRGB multiplier
  return { scene, dim: Math.min(1, m / (1 - SHADE)), desaturate: b.desaturate, soften: 0, shade: SHADE };
}
/** a painting's average colour, muted toward grey, as a faint css wash (null if it cannot be read) */
const tintCache = new Map();
function tintOf(img, key) {
  if (tintCache.has(key)) return tintCache.get(key);
  let out = null;
  try {
    if (img && img.complete && img.naturalWidth) {
      const c = document.createElement('canvas');
      c.width = 12; c.height = 8;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, 12, 8);
      const d = x.getImageData(0, 0, 12, 8).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      r /= n; g /= n; b /= n;
      // keep the hue, lift it to a mid value, half its saturation: a temperature, not a colour cast
      const l = 0.299 * r + 0.587 * g + 0.114 * b || 1, k = 120 / l;
      const mix = (v) => Math.round(Math.min(255, 0.5 * v * k + 0.5 * 120));
      out = `rgb(${mix(r)} ${mix(g)} ${mix(b)} / ${TINT_ALPHA})`;
    }
  } catch { out = null; }
  if (out) tintCache.set(key, out);
  return out;
}

// ---- the hang, in the 1600 × 900 reference frame (scaled by `k` at layout time)
const REF_H = 900;
const HANG = {
  portrait: 430, featured: 290, wide: 300, square: 320,  // single works: height
  pair: 168, pairGap: 24,                                 // a stacked pair: the taller one's height, gap across the line
  gap: 56,                                                // between columns (one value everywhere)
  left: 112, titleW: 378,                                 // the wall text column (x, width before the first work)
  end: 112,                                               // room after the last work
};
const WIDE = 1.25, TALL = 0.85;   // aspect thresholds: wide pieces may pair; below TALL a work is a portrait
const DRAG = 6;                   // px of travel before a press on the wall becomes a drag (= the router's click limit)
// walking the wall (see 'walking the wall'): wheel travel and easing time constants (s)
const WHEEL = {
  notch: 1.6, fine: 1, notchMin: 50, line: 40,  // a notch (≥ 50 px or line mode) travels 1.6×; trackpad deltas 1:1
  // v11z (owner: "directly affected as soon as I start the scroll"): a notch eases over ~0.2 s (was 0.12 s time
  // constant, ~0.35 s to settle: the start felt late); a trackpad stream follows the fingers within a frame
  tauNotch: 0.065, tauFine: 0.012, tauKey: 0.13,  // easing toward the target: a notch, a trackpad stream, ← / → and the arrows
};
const COAST = { tau: 0.36, min: 160, max: 6000, stop: 20, window: 90 };   // a released drag: friction (s), px/s, sample window (ms)
// v11 Part O: in the viewer (only) the wheel / a trackpad steps painting by painting (wheelStepper)
const STEP = {
  min: 50,        // px of travel (accumulated within a gesture) for one step
  gap: 150,       // ms without wheel events that ends a gesture (the next notch, a new swipe after a pause)
  tailGap: 400,   // ... but a pause shorter than this inside a decaying tail of small deltas does not
  cool: 300,      // ms after a step before a NEW swipe over the old one's momentum tail may step again
  grow: 1.8, growMin: 16,   // ... recognised by a delta this much above the recent (smoothed) level
  hold: 440, holdNotch: 240, keep: 0.6,   // a sustained stream (fingers still moving, a spun wheel) steps again
                                          // after this long while it stays ≥ keep × its peak (a tail decays)
  notch: 50,      // a delta this large (or line / page mode) reads as a mouse-wheel notch
};
const SWIPE = 50;                 // px of horizontal travel for a swipe (touch, or a mouse drag) in the viewer

const aspect = (w) => { const [W, H] = w.size || [16, 9]; return W / H || 1.6; };
const singleH = (w) => { const ar = aspect(w); return w.featured ? HANG.featured : ar < TALL ? HANG.portrait : ar > WIDE ? HANG.wide : HANG.square; };
/** Wall layout: works grouped into columns. A column is one work, or two wide works stacked. */
function columnsOf(works) {
  const cols = [];
  for (let i = 0; i < works.length; i++) {
    const w = works[i], n = works[i + 1];
    if (!w.featured && aspect(w) > WIDE && n && !n.featured && aspect(n) > WIDE) { cols.push([w, n]); i++; }
    else cols.push([w]);
  }
  return cols;
}

export default function art(kit, param) {
  const { el } = kit;
  // the content object (kit.content is the registration helper in the v6 kit; content.js otherwise)
  const content = kit.content && typeof kit.content === 'object' ? kit.content : (kit.data || contentDefault);
  const A = content.art || {};
  const asContent = (node, o) => { kit.cleanup(registerContent(node, o)); return node; };
  const asSurface = (node) => { kit.cleanup(registerSurface(node)); return node; };
  // the wall's content counts only while the wall shows: under the viewer its (invisible) boxes would
  // otherwise read as content to the router and swallow outside clicks there (v11 Part O)
  const wallContent = [];
  const asWallContent = (node, o) => { wallContent.push({ node, o, off: registerContent(node, o) }); return node; };
  function wallContentOn(on) {
    for (const r of wallContent) {
      if (on && !r.off) r.off = registerContent(r.node, r.o);
      else if (!on && r.off) { r.off(); r.off = null; }
    }
  }
  kit.cleanup(() => wallContentOn(false));
  /** a previous / next arrow: a thin line chevron (css/s-art.css .art-arrow) */
  const arrow = (dir, cls, label) => h('button', { type: 'button', class: `art-arrow art-arrow--${dir < 0 ? 'prev' : 'next'} ${cls}`, 'aria-label': label },
    s('svg', { viewBox: '0 0 24 48', 'aria-hidden': 'true', focusable: 'false' },
      s('path', { d: dir < 0 ? 'M15.5 8 L7 24 L15.5 40' : 'M8.5 8 L17 24 L8.5 40', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' })));
  const works = (A.pieces || []).filter((p) => p && p.id && (p.thumb || p.image));
  // The works carry no titles and no byline (owner's rule): the image is 'Painting'; the wall's
  // label is the section's blurb ('Paintings, as Bye Dreams').
  const altText = 'Painting';
  const wallLabel = ((content.sections || []).find((x) => x.id === 'art') || {}).blurb || A.alias || 'Paintings';
  const html = document.documentElement;
  const indexOf = new Map(works.map((w, i) => [w.id, i]));

  // ------------------------------------------------------------ DOM: the wall
  const shade = h('div', { class: 'art-shade', 'aria-hidden': 'true' });
  const hairline = h('div', { class: 'art-hz', 'aria-hidden': 'true' });
  const heading = h('h2', { class: 'art-sig' }, A.alias || 'Paintings');
  const title = h('div', { class: 'art-title' },
    h('div', { class: 'art-title-up' }, heading),
    h('div', { class: 'art-title-down' },
      A.url ? h('a', { class: 'art-insta', href: A.url, target: '_blank', rel: 'noopener noreferrer' },
        `${A.handle || 'Instagram'} on Instagram`, icon('out', 12)) : null));   // (owner Part Q: no work count on the wall)
  const track = h('div', { class: 'art-track' }, title);
  const wall = h('div', { class: 'art-wall', role: 'group', 'aria-label': wallLabel }, track);
  // v11 Part O: the rail's thumb is a small cloud (the cursor's own, assets/cursor/frames/m0@2x.png) that
  // slides along the hairline as the wall moves; pressing the rail or dragging the cloud walks the wall
  // (pointer only: the keys walk it too, so the rail stays out of the accessibility tree)
  const railThumb = h('span', { class: 'art-rail-cloud' });
  const rail = h('div', { class: 'art-rail', 'aria-hidden': 'true' }, railThumb);
  // v11 Part O: one quiet × (no words) at the top right, below the header band: on the wall it closes Art
  // (one level up: the scene beneath), with one painting open it goes back to the wall (kit.up either way)
  const close = h('button', { type: 'button', class: 'art-close', 'aria-label': 'Close' },
    s('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true', focusable: 'false' },
      s('path', { d: 'M5 5 L15 15 M15 5 L5 15', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.25, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' })));
  close.addEventListener('click', () => kit.up());
  // v11 Part O: previous / next painting (on the hanging line, at the frame's edges; faded at either end)
  const wPrev = arrow(-1, 'art-w-arrow', 'Previous painting');
  const wNext = arrow(1, 'art-w-arrow', 'Next painting');
  // the wall's own layers fade together under the viewer (the shade stays)
  const wallGroup = h('div', { class: 'art-wallgroup' }, hairline, wall, wPrev, wNext, rail);

  // ------------------------------------------------------------ DOM: the viewer (hidden until used)
  const vShade = h('div', { class: 'art-v-shade', 'aria-hidden': 'true' });
  const vStubs = h('div', { class: 'art-v-stubs', 'aria-hidden': 'true' }, h('span'), h('span'));
  const vPrev = h('button', { type: 'button', class: 'art-v-half art-v-prev', 'aria-label': 'Previous painting' });
  const vNext = h('button', { type: 'button', class: 'art-v-half art-v-next', 'aria-label': 'Next painting' });
  const vFrame = h('div', { class: 'art-v-frame' }, vPrev, vNext);
  // the wall's arrows again, at the frame's edges (the viewer loops: never faded)
  const vPrevA = arrow(-1, 'art-v-arrow', 'Previous painting');
  const vNextA = arrow(1, 'art-v-arrow', 'Next painting');
  const vArrows = [vPrevA, vNextA];
  // v11 Part O: no 'Back to the wall' link any more (the owner wants no guide text in Art; Esc goes back,
  // and the kit's own focus-only 'Back to …' link is hidden in Art by s-art.css)
  const viewer = h('div', { class: 'art-viewer', role: 'group', 'aria-label': 'Painting', tabindex: '-1', hidden: true }, vShade, vStubs, vFrame,
    works.length > 1 ? vArrows : null);
  // the kit's own focus-only link: out of the way while viewing (and hidden in Art altogether, s-art.css)
  const kitBack = el.querySelector(':scope > .ui-backlink');
  const setKitBack = (off) => { if (kitBack) kitBack.inert = off; };
  el.append(shade, wallGroup, viewer, close);

  // What counts as content for the shell's dismissal (and the UI zones): the wall text, every work,
  // the painting on show. The wall and the dark around a painting are surfaces: a click on the dark
  // around a painting goes back to the wall; on the wall it does nothing (router.js, v11 Part H).
  // v11 Part O: the painting is content to its own edge (no pad: a click just beside it goes back too).
  asSurface(wall);
  asSurface(viewer);
  asWallContent(title.firstChild, { pad: 12 });
  asWallContent(title.lastChild, { pad: 12 });
  asWallContent(wPrev, { pad: 4 });
  asWallContent(wNext, { pad: 4 });
  asWallContent(rail, { pad: 14 });
  asContent(close, { pad: 6 });
  asContent(vFrame, { pad: 0 });
  vArrows.forEach((b) => asContent(b, { pad: 4 }));

  // ------------------------------------------------------------ the works
  const cols = columnsOf(works);
  const items = [];                  // { w, i, btn, img, box: {x, y, w, h} in track px }
  for (const w of cols.flat()) {
    const [W, H] = w.size || [16, 9];
    const img = h('img', { alt: altText, width: W, height: H, decoding: 'async', draggable: 'false', dataset: { src: w.thumb || w.image } });
    img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
    const btn = h('button', { type: 'button', class: 'art-work', tabindex: '-1', dataset: { id: w.id } }, img);
    const i = indexOf.get(w.id);
    btn.addEventListener('click', (e) => {
      if (dragged && e.detail !== 0) return;           // the click that ends a drag opens nothing
      openViewer(i, { push: true, from: btn });
    });
    track.append(btn);
    asWallContent(btn, { pad: 12 });
    items.push({ w, i, btn, img, box: null });
  }
  const itemOf = new Map(items.map((it) => [it.i, it]));
  if (items.length) items[0].btn.tabIndex = 0;

  // ------------------------------------------------------------ layout (once per resize)
  let hz = 0;
  function layout() {
    const W = innerWidth, H = innerHeight;
    const f = kit.projector.frame();
    const top = Math.max(60, H * 0.07) + 16;             // under the header band
    // v11 Part H: the rail runs just above the lower-left 'Back to …' control (css/world-back.css: bottom
    // max(22px, 3vh), ~36 px tall), which now shows on the wall too, so the hairline never crosses its words
    const railY = H - Math.max(76, H * 0.03 + 54);
    // v11 (critic r1): the hanging line is the sea horizon (and drawn as a hairline) only in the classic
    // cove, where the wall was designed on it. Over the painted cove and the worlds the works hang on a
    // quiet eye line just under the middle of the free band, with no line drawn: a cove horizon across a
    // hill, a canopy or a night sky means nothing, and the painted cove's works should not sit on its sea.
    const onHorizon = sceneOf(kit.env || null) === 'classic';
    hz = onHorizon ? kit.projector.horizonY() : (top + railY) / 2 + H * 0.03;
    el.dataset.hang = onHorizon ? 'horizon' : 'eye';
    // scale: the reference frame's height, capped so a portrait fits between the header and the rail
    const k = Math.max(0.5, Math.min(H / REF_H, Math.min(hz - top, railY - 24 - hz) / (HANG.portrait / 2)));
    // the wall text's left edge: 112 px of the reference frame, narrower on narrow windows
    const left = f.left + Math.max(28, HANG.left * Math.min(k, (f.right - f.left) / 1600));
    const st = el.style;
    st.setProperty('--art-hz', `${hz.toFixed(1)}px`);
    st.setProperty('--art-k', k.toFixed(4));
    st.setProperty('--art-left', `${left.toFixed(1)}px`);
    st.setProperty('--art-rail-y', `${railY.toFixed(1)}px`);
    st.setProperty('--art-frame-l', `${f.left.toFixed(1)}px`);
    st.setProperty('--art-frame-r', `${(W - f.right).toFixed(1)}px`);
    title.style.left = `${left.toFixed(1)}px`;
    let x = left + HANG.titleW * k;
    for (const col of cols) {
      const [a, b] = col.map((w) => itemOf.get(indexOf.get(w.id)));
      if (b) {
        // one width for both (the narrower one's at the pair height), one centre line, flush edges;
        // each keeps its own aspect, so the wider-ratio piece comes out a little shorter
        const g = (HANG.pairGap * k) / 2;
        const cw = HANG.pair * k * Math.min(aspect(a.w), aspect(b.w));
        const h1 = cw / aspect(a.w), h2 = cw / aspect(b.w);
        place(a, x, hz - g - h1, cw, h1);
        place(b, x, hz + g, cw, h2);
        x += cw + HANG.gap * k;
      } else {
        const hh = singleH(a.w) * k, ww = hh * aspect(a.w);
        place(a, x, hz - hh / 2, ww, hh);
        x += ww + HANG.gap * k;
      }
    }
    track.style.width = `${Math.ceil(x - HANG.gap * k + Math.max(HANG.end * k, W - f.right + left - f.left))}px`;
    measureRail();
    syncRail();
    if (viewerIndex >= 0) fitViewer();
    contentMoved();
  }
  function place(it, x, y, w, hh) {
    it.box = { x, y, w, h: hh };
    const st = it.btn.style;
    st.left = `${x.toFixed(1)}px`; st.top = `${y.toFixed(1)}px`; st.width = `${w.toFixed(1)}px`; st.height = `${hh.toFixed(1)}px`;
  }
  kit.onLayout(layout);

  // lazy thumbnails: about one screen ahead on either side
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      const img = e.target.querySelector('img[data-src]');
      if (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
      io.unobserve(e.target);
    }
  }, { root: wall, rootMargin: '0px 100% 0px 100%' });
  items.forEach((it) => io.observe(it.btn));
  kit.cleanup(() => io.disconnect());

  // ------------------------------------------------------------ the position rail
  // v11 Part O: a small cloud slides along the hairline (its x: the wall's progress × the free run); the rail's
  // and the cloud's widths are read once per layout (railRun), so a scroll frame writes one transform only
  let railRun = { w: 0, t: 0 };
  function measureRail() { railRun = { w: rail.clientWidth, t: railThumb.offsetWidth }; }
  function syncRail() {
    const max = wall.scrollWidth - wall.clientWidth;
    if (!railRun.w) measureRail();
    const p = max > 0 ? Math.min(1, Math.max(0, wall.scrollLeft / max)) : 0;
    railThumb.style.transform = `translate3d(${(p * Math.max(0, railRun.w - railRun.t)).toFixed(1)}px, 0, 0)`;
    syncArrows();
  }
  /** the wall's arrows fade (and are disabled) at either end: from where the wall is heading */
  function syncArrows() {
    const at = headedTo(), max = maxLeft();
    const atStart = at <= 1, atEnd = at >= max - 1;
    for (const [b, off, other] of [[wPrev, atStart, wNext], [wNext, atEnd, wPrev]]) {
      if (b.disabled === off) continue;
      // keyboard focus never falls to the page: it moves to the other arrow
      if (off && document.activeElement === b && !other.disabled) other.focus({ preventScroll: true });
      b.disabled = off;
    }
  }

  // ------------------------------------------------------------ walking the wall
  // One small engine moves the wall (it stays a native scroller: the rail, the lazy thumbnails and
  // the roving focus follow its 'scroll' events). A mouse-wheel notch eases to its target; a
  // trackpad's fine deltas follow the fingers almost 1:1 (the OS supplies the momentum); a released
  // drag coasts and slows; ← / → / Home / End ease there too. Anything else that moves the wall
  // (focus, resize, closing the viewer) simply takes over. Reduced motion: no easing, no coasting.
  const glide = { mode: null, pos: 0, target: 0, tau: 0.12, v: 0, raf: 0, t: 0, wrote: -1 };
  const maxLeft = () => Math.max(0, wall.scrollWidth - wall.clientWidth);
  const clampL = (x) => Math.max(0, Math.min(maxLeft(), x));
  function writeLeft(x) { glide.pos = x; wall.scrollLeft = x; glide.wrote = wall.scrollLeft; }
  function glideStop() { if (glide.raf) cancelAnimationFrame(glide.raf); glide.raf = 0; glide.mode = null; glide.v = 0; }
  kit.cleanup(glideStop);
  /** pick up from where the wall really is when nothing is running or something else moved it */
  function glideSync() {
    if (!glide.mode || Math.abs(wall.scrollLeft - glide.wrote) > 2) { glide.mode = null; glide.pos = glide.target = glide.wrote = wall.scrollLeft; }
  }
  function glideRun() { if (!glide.raf) { glide.t = performance.now(); glide.raf = requestAnimationFrame(glideTick); } }
  function glideTick(now) {
    glide.raf = 0;
    if (!glide.mode || Math.abs(wall.scrollLeft - glide.wrote) > 2) { glideStop(); return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - glide.t) / 1000));
    glide.t = now;
    if (glide.mode === 'ease') {
      const to = glide.target = clampL(glide.target), rem = to - glide.pos;
      // exponential approach, with a 40 px/s floor so the invisible sub-pixel tail ends promptly
      // (the 'scroll' settle — the rail, the roving focus — follows the visible motion)
      const stepX = Math.sign(rem) * Math.max(Math.abs(rem) * (1 - Math.exp(-dt / glide.tau)), Math.min(Math.abs(rem), 40 * dt));
      const x = glide.pos + stepX;
      if (Math.abs(to - x) < 0.5) { writeLeft(to); glideStop(); return; }
      writeLeft(x);
    } else {                                           // 'coast': exponential friction
      glide.v *= Math.exp(-dt / COAST.tau);
      const x = clampL(glide.pos + glide.v * dt);
      writeLeft(x);
      if (Math.abs(glide.v) < COAST.stop || x <= 0 || x >= maxLeft()) { glideStop(); return; }
    }
    glide.raf = requestAnimationFrame(glideTick);
  }
  /** ease the wall to `x` (keys); under reduced motion it is there at once */
  function glideTo(x, tau = WHEEL.tauKey) {
    if (reducedMotion()) { glideStop(); writeLeft(clampL(x)); return; }
    glideSync();
    glide.mode = 'ease'; glide.v = 0; glide.tau = tau; glide.target = clampL(x);
    glideRun();
  }
  /** is the wall visibly travelling? (a press then only stops it: no click, no way back to the cove) */
  const gliding = () => !!glide.mode && Math.abs(wall.scrollLeft - glide.wrote) <= 2 &&
    (glide.mode === 'coast' ? Math.abs(glide.v) > 60 : Math.abs(glide.target - glide.pos) > 6);

  /** where the wall is heading (an eased slide's target), else where it is */
  const headedTo = () => (glide.mode === 'ease' && Math.abs(wall.scrollLeft - glide.wrote) <= 2 ? glide.target : wall.scrollLeft);

  // the wheel and the trackpad: either axis (the dominant one wins); down / right is the next painting
  const wheelDelta = (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    return d * (e.deltaMode === 1 ? WHEEL.line : e.deltaMode === 2 ? wall.clientWidth * 0.9 : 1);
  };
  /** v11 Part O: wheel / trackpad → previous / next painting, with the momentum tamed. Deltas accumulate
   *  within a gesture and STEP.min of travel makes one step; then the stepper locks. It unlocks for
   *    - a pause of STEP.gap (the next mouse notch, a new swipe after the last one died away);
   *    - a NEW swipe laid over the old one's momentum tail: ≥ STEP.cool after the step, a delta well above
   *      the recent smoothed level (an inertial tail only ever decays);
   *    - a sustained stream: STEP.hold (STEP.holdNotch for a spun wheel) after the step while the deltas
   *      stay ≥ STEP.keep × their peak since the step (fingers still moving; a tail falls below at once).
   *  A short hiccup inside a decaying tail (STEP.tailGap) does not count as a pause.
   *  So a long inertial run of small deltas is one step, not five. Ctrl (pinch-zoom) never reaches here. */
  function wheelStepper(onStep) {
    const st = { acc: 0, last: -1e9, at: -1e9, lock: false, ema: 0, mag: 0, peak: 0 };
    const fn = (e) => {
      e.preventDefault();                              // never the page, never the browser's swipe-back
      const d = wheelDelta(e);
      const now = e.timeStamp, quiet = now - st.last, mag = Math.abs(d), prev = st.mag;
      st.last = now; st.mag = mag;
      if (!d) return;
      if (quiet >= STEP.gap) {
        // a pause ends the gesture, unless it is a hiccup inside a momentum tail (a busy main thread): just
        // after a step, a short pause, a small delta still no larger than the last one
        const tail = st.lock && quiet < STEP.tailGap && mag < STEP.notch && mag <= prev * 1.2;
        if (!tail) { st.acc = 0; st.lock = false; st.ema = mag; }
      }
      const ema = st.ema;
      st.ema = ema * 0.5 + mag * 0.5;
      if (st.lock) {
        const since = now - st.at;
        st.peak = Math.max(st.peak, mag);
        const notch = e.deltaMode !== 0 || (mag >= STEP.notch && prev >= STEP.notch);
        const grew = since >= STEP.cool && mag >= STEP.growMin && mag > ema * STEP.grow;
        const held = since >= (notch ? STEP.holdNotch : STEP.hold) && mag >= st.peak * STEP.keep;
        if (!grew && !held) return;
        st.lock = false; st.acc = 0;
      }
      if (Math.sign(d) !== Math.sign(st.acc)) st.acc = 0;   // turned round: start over
      st.acc += d;
      if (Math.abs(st.acc) >= STEP.min) {
        const dir = st.acc > 0 ? 1 : -1;
        st.lock = true; st.at = now; st.acc = 0; st.peak = mag;
        onStep(dir);
      }
    };
    fn.reset = () => { st.acc = 0; st.lock = false; st.last = -1e9; };
    return fn;
  }
  // the wall glides with the wheel (owner, v11 Part O: "the scrolling in the art wall should be smooth"): a
  // notch (a mouse wheel: line mode, or a large whole step) travels further and eases; a trackpad's stream
  // of small deltas tracks the fingers with only a breath of smoothing (the OS supplies the momentum)
  function wallWheel(e) {
    const d = wheelDelta(e);
    if (!d) return;
    e.preventDefault();                                // never the page, never the browser's swipe-back
    const notch = e.deltaMode !== 0 || Math.abs(d) >= WHEEL.notchMin;
    const travel = d * (notch ? WHEEL.notch : WHEEL.fine);
    if (reducedMotion()) { glideStop(); writeLeft(clampL(wall.scrollLeft + travel)); syncArrows(); return; }
    glideSync();
    if (glide.mode !== 'ease') glide.target = glide.pos;   // from a coast: start from where it is
    glide.mode = 'ease'; glide.v = 0;
    glide.tau = notch ? WHEEL.tauNotch : WHEEL.tauFine;
    glide.target = clampL(glide.target + travel);
    if (!glide.raf) { glide.t = performance.now() - 16.7; glideTick(performance.now()); }   // the first step at once
    else glideRun();
    syncArrows();
  }
  // Listened on the window so the wheel also works over the header band and the wall text; only
  // inside this section (and the header outside its popovers), so nothing else loses its scroll.
  kit.listen(window, 'wheel', (e) => {
    if (e.ctrlKey || e.defaultPrevented) return;      // pinch-zoom stays the browser's
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (!el.contains(t) && !(t.closest('#site-header') && !t.closest('[role="dialog"], [role="menu"]'))) return;
    if (viewerIndex >= 0) viewerWheel(e); else wallWheel(e);
  }, { passive: false });
  let scrollEnd = 0;
  kit.listen(wall, 'scroll', () => {
    syncRail();
    clearTimeout(scrollEnd);
    scrollEnd = setTimeout(() => { rove(); contentMoved(); }, 140);
  }, { passive: true });
  kit.cleanup(() => clearTimeout(scrollEnd));
  function rove() {
    let it = items[0];
    if (wall.scrollLeft >= 8) {
      const mid = wall.scrollLeft + wall.clientWidth / 2;
      let d = Infinity;
      for (const x of items) { const c = Math.abs(x.box.x + x.box.w / 2 - mid); if (c < d) { d = c; it = x; } }
    }
    if (!it) return;
    const had = document.activeElement && document.activeElement.classList.contains('art-work');
    for (const x of items) x.btn.tabIndex = x === it ? 0 : -1;
    if (had && document.activeElement !== it.btn) it.btn.focus({ preventScroll: true });
  }
  function wallStep(dir) {
    // from where the wall is heading, so two quick presses walk two works
    const at = headedTo();
    const mid = at + wall.clientWidth / 2;
    const cs = [...new Set(items.map((it) => Math.round(it.box.x + it.box.w / 2)))].sort((a, b) => a - b);
    const to = dir > 0 ? cs.find((c) => c > mid + 2) : [...cs].reverse().find((c) => c < mid - 2);
    glideTo(to == null ? (dir > 0 ? maxLeft() : 0) : to - wall.clientWidth / 2);
    syncArrows();
  }
  wPrev.addEventListener('click', () => wallStep(-1));
  wNext.addEventListener('click', () => wallStep(1));

  // Drag to walk (mouse / pen; touch scrolls natively). Past DRAG px the press is a drag: the
  // router sees the travel too and does not treat it as a click on the wall, and the click that
  // ends it opens nothing. Let go while moving and the wall coasts on (friction, COAST). A press
  // on a wall that is still travelling only stops it: it opens no painting and does not go back.
  let drag = null, dragged = false, caught = false;
  kit.listen(wall, 'pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || viewerIndex >= 0) return;
    caught = gliding();
    glideStop();
    // the router reads the surface mark again at pointerup: without it the press is not 'outside'
    if (caught) wall.removeAttribute('data-dismiss');
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: wall.scrollLeft, on: false, s: [[e.timeStamp, e.clientX]] };
    dragged = caught;
  });
  kit.listen(wall, 'dragstart', (e) => e.preventDefault());   // the Instagram link is not dragged away
  kit.listen(window, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.on && Math.hypot(dx, e.clientY - drag.y) > DRAG) { drag.on = dragged = true; wall.classList.add('is-dragging'); }
    if (!drag.on) return;
    writeLeft(clampL(drag.left - dx));
    drag.s.push([e.timeStamp, e.clientX]);
    while (drag.s.length > 2 && e.timeStamp - drag.s[0][0] > COAST.window) drag.s.shift();
  }, { passive: true });
  const dragEnd = (e, coast) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    wall.classList.remove('is-dragging');
    if (coast && d.on && !reducedMotion()) {
      // the release velocity over the last ~90 ms of travel (a hand that stopped before letting go: none)
      d.s.push([e.timeStamp, e.clientX]);
      const s = d.s.filter((p) => e.timeStamp - p[0] <= COAST.window);
      const dt = s.length > 1 ? (s[s.length - 1][0] - s[0][0]) / 1000 : 0;
      const v = dt > 0.012 ? -(s[s.length - 1][1] - s[0][1]) / dt : 0;
      if (Math.abs(v) >= COAST.min) {
        glide.mode = 'coast';
        glide.v = Math.max(-COAST.max, Math.min(COAST.max, v));
        glide.pos = wall.scrollLeft; glide.wrote = wall.scrollLeft;
        glideRun();
      }
    }
    // after this press's click (if any) has been dispatched
    setTimeout(() => {
      dragged = false;
      if (caught) { caught = false; if (wall.isConnected) wall.setAttribute('data-dismiss', ''); }
    }, 0);
  };
  kit.listen(window, 'pointerup', (e) => dragEnd(e, true));
  kit.listen(window, 'pointercancel', (e) => dragEnd(e, false));

  // The rail (v11 Part O): a press on the hairline glides the cloud (and the wall) there; dragging the cloud,
  // or on from a press anywhere along the rail, walks the wall with the pointer. The rail is content to the
  // router (never an outside click), and the pointer is captured, so a drag that ends on empty space is not one.
  let railDrag = null;
  const railLeft = (d, x) => clampL(((x - d.left - d.grab) / d.run) * maxLeft());
  kit.listen(rail, 'pointerdown', (e) => {
    if (e.button !== 0 || viewerIndex >= 0) return;
    e.preventDefault();
    glideStop();
    if (!railRun.w) measureRail();
    const r = rail.getBoundingClientRect(), tr = railThumb.getBoundingClientRect();
    const onThumb = e.clientX >= tr.left - 6 && e.clientX <= tr.right + 6;
    railDrag = { id: e.pointerId, x: e.clientX, left: r.left, run: Math.max(1, r.width - railRun.t), grab: onThumb ? e.clientX - tr.left : railRun.t / 2, moved: false };
    try { rail.setPointerCapture(e.pointerId); } catch { /* no capture: the drag still follows over the rail */ }
    rail.classList.add('is-dragging');
    if (!onThumb) glideTo(railLeft(railDrag, e.clientX), 0.18);
  });
  kit.listen(rail, 'pointermove', (e) => {
    const d = railDrag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 3) return;
    d.moved = true;
    glideStop();
    writeLeft(railLeft(d, e.clientX));
  });
  const railEnd = (e) => { if (railDrag && e.pointerId === railDrag.id) { railDrag = null; rail.classList.remove('is-dragging'); } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) kit.listen(rail, t, railEnd);

  // ------------------------------------------------------------ the viewer
  let viewerIndex = -1, vImg = null, swipe = null;
  const warmed = new Map();
  function warm(i) {
    const w = works[(i + works.length) % works.length];
    if (!w || !w.image || warmed.has(w.id)) return;
    const im = new Image();
    im.decoding = 'async';
    im.src = w.image;
    warmed.set(w.id, im);
  }
  /** The largest box that fits: margins clear the header band; never beyond the file's pixels. */
  function fitBox(w) {
    const H = innerHeight;
    const f = kit.projector.frame();
    // v11 Part O: the side margins keep the arrows and the × (top right) clear of the painting
    const mx = Math.max(100, (f.right - f.left) * 0.075), my = Math.max(64, H * 0.071);
    const ar = aspect(w);
    const nw = (w.size && w.size[0]) || 1600;
    let bw = Math.min(f.right - f.left - 2 * mx, nw), bh = bw / ar;
    if (bh > H - 2 * my) { bh = H - 2 * my; bw = bh * ar; }
    return { left: (f.left + f.right - bw) / 2, top: (H - bh) / 2, width: bw, height: bh };
  }
  function fitViewer() {
    const b = fitBox(works[viewerIndex]);
    Object.assign(vFrame.style, { left: `${b.left.toFixed(1)}px`, top: `${b.top.toFixed(1)}px`, width: `${b.width.toFixed(1)}px`, height: `${b.height.toFixed(1)}px` });
  }
  function makeImg(w) {
    const [W, H] = w.size || [16, 9];
    const img = h('img', { class: 'art-v-img', alt: altText, width: W, height: H, draggable: 'false', decoding: 'async', src: w.thumb || w.image });
    // sharpen: the full file replaces the thumbnail once decoded (only the viewer ever asks for it)
    if (w.image && w.image !== w.thumb) {
      const full = warmed.get(w.id) || new Image();
      if (!full.src) full.src = w.image;
      warmed.set(w.id, full);
      const swap = () => { if (img.isConnected) { img.src = w.image; img.classList.add('is-full'); } };
      if (full.decode) full.decode().then(swap, () => {}); else full.onload = swap;
    }
    return img;
  }
  // transitions only: every layer's resting state is CSS (.is-viewing), so no animation outlives its run
  const anim = (node, frames, opts) => { try { return node.animate(frames, { easing: EASE, ...opts }); } catch { return null; } };
  const ended = (a) => (a && a.finished ? a.finished.catch(() => {}) : Promise.resolve());

  function openViewer(i, { push = false, from = null, cold = false } = {}) {
    if (i == null || i < 0 || i >= works.length) return;
    if (viewerIndex >= 0) {
      // already open: step there, and keep the address on the painting shown (so going back lands on it)
      if (i !== viewerIndex) { kit.route(works[i].id, { replace: true }); show(i, Math.sign(i - viewerIndex) || 1); }
      return;
    }
    viewerIndex = i;
    openedAt = performance.now();
    if (push) kit.route(works[i].id);
    html.dataset.immersive = 'dim';
    el.classList.add('is-viewing');
    wallGroup.inert = true;                            // the wall behind is out of the tab order
    wallContentOn(false);                              // ... and no longer content: all of the dark is outside
    glideStop();
    viewerWheel.reset();
    setKitBack(true);
    viewer.hidden = false;
    fitViewer();
    vImg = makeImg(works[i]);
    vFrame.prepend(vImg);
    const still = reducedMotion();
    const fromRect = from && !still ? from.getBoundingClientRect() : null;
    if (fromRect && fromRect.width) {
      // FLIP: the painting leaves its place on the wall and grows to the viewer's box
      const to = vFrame.getBoundingClientRect();
      anim(vFrame, [
        { transformOrigin: '0 0', transform: `translate(${fromRect.left - to.left}px, ${fromRect.top - to.top}px) scale(${fromRect.width / to.width}, ${fromRect.height / to.height})` },
        { transformOrigin: '0 0', transform: 'none' }], { duration: MOTION.painting });
      from.style.opacity = '0';                        // the work has left the wall
      anim(vShade, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.painting });
      anim(vStubs, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.painting, delay: 160, fill: 'backwards' });
      vArrows.forEach((b) => anim(b, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.painting, delay: 200, fill: 'backwards' }));
      ended(anim(wallGroup, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: EASE_OUT })).then(() => { from.style.opacity = ''; });
    } else if (!cold) {
      // the keyboard under Still / reduced motion, or Forward onto a painting: a plain fade
      const d = still ? MOTION.still : 420;
      anim(viewer, [{ opacity: 0 }, { opacity: 1 }], { duration: d });
      anim(wallGroup, [{ opacity: 1 }, { opacity: 0 }], { duration: d });
    } else {
      // a cold deep link: the wall was never seen; only the painting fades in
      anim(viewer, [{ opacity: 0 }, { opacity: 1 }], { duration: still ? MOTION.still : 520 });
    }
    warm(i + 1); warm(i - 1);
    setTint(i);
    contentMoved();
    // the viewer itself takes focus: Tab -> Previous -> Next (the halves) -> the arrows
    requestAnimationFrame(() => { if (viewerIndex >= 0) viewer.focus({ preventScroll: true }); });
  }

  function show(i, dir) {
    if (i === viewerIndex) return;
    viewerIndex = i;
    const old = vImg;
    const r = old ? old.getBoundingClientRect() : null;
    fitViewer();
    if (old) {
      // the outgoing work keeps its place on screen while it leaves (the frame has re-fitted)
      const fr = vFrame.getBoundingClientRect();
      // (and takes no clicks: where it overhangs the new frame, that is the dark, i.e. outside)
      Object.assign(old.style, { pointerEvents: 'none', inset: 'auto', left: `${r.left - fr.left}px`, top: `${r.top - fr.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    }
    vImg = makeImg(works[i]);
    vFrame.prepend(vImg);
    if (old) {
      if (reducedMotion()) { old.remove(); anim(vImg, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.still }); }
      else {
        ended(anim(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 24}px)` }], { duration: 260, easing: EASE_OUT, fill: 'forwards' })).then(() => old.remove());
        anim(vImg, [{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 80, fill: 'backwards' });
      }
    }
    warm(i + 1); warm(i - 1);
    setTint(i);
    contentMoved();
  }
  function step(d) {
    if (viewerIndex < 0 || works.length < 2) return;
    const i = (viewerIndex + d + works.length) % works.length;
    kit.route(works[i].id, { replace: true });
    show(i, d);
  }
  /** Back on the wall (the router / Back already moved history: this only changes the view). */
  function closeViewer() {
    if (viewerIndex < 0) return;
    const it = itemOf.get(viewerIndex);
    viewerIndex = -1;
    setTint(-1);
    if (html.dataset.immersive === 'dim') delete html.dataset.immersive;
    wallGroup.inert = false;
    wallContentOn(true);
    vPress = null;
    setKitBack(false);
    // bring the wall to the work we were looking at (centred where the wall allows), so the painting
    // can return to its place
    glideStop();
    if (it && it.box) writeLeft(clampL(it.box.x + it.box.w / 2 - wall.clientWidth / 2));
    syncRail();
    rove();
    const finish = () => {
      if (viewerIndex >= 0) return;                    // reopened meanwhile
      viewer.hidden = true;
      el.classList.remove('is-viewing');
      vFrame.querySelectorAll('img').forEach((n) => n.remove());
      vImg = null;
      if (it) { it.btn.style.opacity = ''; it.btn.focus({ preventScroll: true }); }
      contentMoved();
    };
    if (reducedMotion() || !vImg || !it) {
      anim(viewer, [{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.still, fill: 'forwards' });
      ended(anim(wallGroup, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.still })).then(finish);
      return;
    }
    // reverse FLIP: the painting returns to its place on the wall
    const a = vFrame.getBoundingClientRect();
    const to = it.btn.getBoundingClientRect();
    it.btn.style.opacity = '0';
    anim(vFrame, [{ transformOrigin: '0 0', transform: 'none' },
      { transformOrigin: '0 0', transform: `translate(${to.left - a.left}px, ${to.top - a.top}px) scale(${to.width / a.width}, ${to.height / a.height})` }], { duration: 420, fill: 'forwards' });
    anim(vShade, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
    anim(vStubs, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    vArrows.forEach((b) => anim(b, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }));
    ended(anim(wallGroup, [{ opacity: 0 }, { opacity: 1 }], { duration: 420 })).then(() => {
      finish();
      for (const n of [vFrame, vShade, vStubs, viewer, ...vArrows]) n.getAnimations().forEach((x) => x.cancel());
    });
  }

  vPrev.addEventListener('click', () => step(-1));
  vNext.addEventListener('click', () => step(1));
  // (v11 Part O: no cursor note over the halves any more: the owner wants no guide text in Art)
  // a horizontal swipe steps: touch, or a mouse / pen drag (the click that ends it does nothing)
  let swallow = false;
  kit.listen(viewer, 'pointerdown', (e) => { swipe = e.pointerType === 'touch' || e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' } : null; });
  kit.listen(viewer, 'dragstart', (e) => e.preventDefault());
  kit.listen(window, 'pointerup', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const s = swipe;
    swipe = null;
    if (viewerIndex < 0) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (!s.touch) { swallow = true; setTimeout(() => { swallow = false; }, 0); }
      step(dx < 0 ? 1 : -1);
    }
  });
  kit.listen(window, 'pointercancel', () => { swipe = null; });
  kit.listen(viewer, 'click', (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, { capture: true });

  // the wheel / a trackpad swipe steps too, as on the wall (wheelStepper: once per gesture, never the tail)
  const viewerWheel = wheelStepper((dir) => step(dir));
  vPrevA.addEventListener('click', () => step(-1));
  vNextA.addEventListener('click', () => step(1));

  // v11 Part O: anywhere that is not the painting or a control goes back to the wall. The router does this
  // for the registered surface (window capture: when it dismisses, this never sees the release); this is
  // its backstop for what it declines. The same rules: primary button, not touch, press and release on the
  // same bare element, < DRAG px of travel (a swipe or a drag that ends out here is no click), ≥ 300 ms after
  // the painting opened (a double click on the wall opens, it does not close), no popover open.
  let vPress = null, openedAt = 0;
  const bare = (t) => t === viewer || t === vShade || vStubs.contains(t);
  // on the window, capture: registered before any popover opens, so this runs before a popover's own
  // outside-press closes it (a press that closes a popover never also closes the painting)
  kit.listen(window, 'pointerdown', (e) => {
    vPress = viewerIndex >= 0 && e.button === 0 && e.pointerType !== 'touch' && bare(e.target) && !isAnyPopoverOpen()
      ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.target } : null;
  }, { capture: true });
  kit.listen(window, 'pointermove', (e) => {
    if (vPress && e.pointerId === vPress.id && Math.hypot(e.clientX - vPress.x, e.clientY - vPress.y) >= DRAG) vPress = null;
  }, { passive: true });
  kit.listen(viewer, 'pointerup', (e) => {
    const p = vPress;
    vPress = null;
    if (!p || e.pointerId !== p.id || e.target !== p.t || viewerIndex < 0) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG || performance.now() - openedAt < 300) return;
    if (isAnyPopoverOpen()) return;
    kit.up();
  });
  kit.listen(window, 'pointercancel', () => { vPress = null; });

  // ------------------------------------------------------------ coverage: a live, darkened scene
  // The wall and the viewer cover the whole window, but the scene behind keeps moving and sounding
  // (ART_COVERAGE above: no hold, no throttle; worlds.js keeps a world's frames going under Art).
  kit.setCoverage(ART_COVERAGE, { surface: ART_SURFACE });

  // ------------------------------------------------------------ v11: the scene behind (see BACKDROP)
  // Set on open, retinted while one painting is open, cleared the moment Art closes (the router's
  // section:changed comes before the layer's own exit, so the scene comes back with the words leaving).
  const env = kit.env || null;
  let look = backdropOf(env), tint = null, backdropOn = false;
  function applyBackdrop(ms) {
    el.style.setProperty('--art-shade', look.shade.toFixed(3));
    sceneBackdrop.set({ dim: look.dim, desaturate: look.desaturate, soften: look.soften, tint, ms });
    backdropOn = true;
  }
  function clearBackdrop() {
    if (!backdropOn) return;
    backdropOn = false;
    sceneBackdrop.clear({ ms: 420 });
  }
  function setTint(i) {
    const it = i >= 0 ? itemOf.get(i) : null;
    // the wall's thumbnail if it has loaded, else the viewer's own image (retried once it has loaded)
    const next = it ? tintOf(it.img, works[i].id) || tintOf(vImg, works[i].id) : null;
    if (it && !next && vImg) vImg.addEventListener('load', () => { if (viewerIndex === i) setTint(i); }, { once: true });
    if (next === tint || !backdropOn) { tint = next; return; }
    tint = next;
    applyBackdrop(600);
  }
  applyBackdrop(kit.instant ? 1 : 520);
  kit.on('section:changed', (d) => { if (!d || d.id !== 'art') clearBackdrop(); else if (!backdropOn) { look = backdropOf(env); applyBackdrop(320); } });
  kit.cleanup(clearBackdrop);

  // ------------------------------------------------------------ entrance: the lights go down and
  // the works open from the hanging line (clip-path, outward from the horizon)
  function enter() {
    if (kit.instant) return;
    const delay = kit.enterDelay || 0;
    if (reducedMotion()) {
      for (const n of [shade, wallGroup]) anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.still, delay, fill: 'backwards' });
      return;
    }
    anim(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: 760, delay, fill: 'backwards' });
    anim(hairline, [{ opacity: 0, transform: 'scaleX(.6)' }, { opacity: 1, transform: 'none' }], { duration: 1200, delay: delay + 120, easing: EASE_GESTURE, fill: 'backwards' });
    // One stagger for the whole hang, from the line: the wall text first (shared.reveal 'horizon':
    // the name unclips upward, the Instagram line and the count downward), then the works in view
    // open outward from the horizon, 50 ms apart. (reveal() adds the switch delay on its own.)
    const START = 360;
    reveal([title.firstChild, title.lastChild], { from: 'horizon', delay: START, stagger: 0 });
    items.filter((it) => it.box && it.box.x < wall.scrollLeft + innerWidth).forEach((it, n) => {
      const c = Math.max(0, Math.min(100, ((hz - it.box.y) / it.box.h) * 100));   // the line, in % of the work's height
      anim(it.btn, [{ clipPath: `inset(${c.toFixed(1)}% 0 ${(100 - c).toFixed(1)}% 0)`, opacity: 0.5 }, { clipPath: 'inset(0)', opacity: 1 }],
        { duration: MOTION.reveal, delay: delay + START + (n + 1) * MOTION.stagger, fill: 'backwards' });
    });
    anim(rail, [{ opacity: 0 }, { opacity: 1 }], { duration: 800, delay: delay + 700, fill: 'backwards' });
    for (const b of [wPrev, wNext]) anim(b, [{ opacity: 0 }, { opacity: getComputedStyle(b).opacity }], { duration: 900, delay: delay + 760, fill: 'backwards' });
  }

  // ------------------------------------------------------------ start
  layout();
  if (param && indexOf.has(param)) openViewer(indexOf.get(param), { cold: true });
  else enter();

  return {
    coverage: ART_COVERAGE,
    surface: ART_SURFACE,
    setParam(p) {
      if (p && indexOf.has(p)) openViewer(indexOf.get(p));
      else closeViewer();
    },
    onKey(e) {
      const key = e.key;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return false;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return false;
      if (viewerIndex >= 0) {
        if (key === 'ArrowLeft') step(-1);
        else if (key === 'ArrowRight') step(1);
        else { const i = key === 'Home' ? 0 : works.length - 1; kit.route(works[i].id, { replace: true }); show(i, key === 'Home' ? -1 : 1); }
        return true;
      }
      if (key === 'Home' || key === 'End') { glideTo(key === 'Home' ? 0 : maxLeft(), 0.28); return true; }
      wallStep(key === 'ArrowLeft' ? -1 : 1);
      return true;
    },
    destroy() {
      if (html.dataset.immersive === 'dim') delete html.dataset.immersive;
      wallGroup.inert = false;
      setKitBack(false);
    },
  };
}
