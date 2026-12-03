// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/projects.js — Projects: what the telescope sees.
//  ("The horizon is the page", v6 · styles: css/s-projects.css + css/s-case.css)
//
//  #projects — the index, set into the view. It opens as an iris from the telescope eyepiece's
//    projected point.
//      · The titles LIE ON THE SEA and recede toward one point on the horizon, like boats at
//        increasing distance: 34 / 24 / 21 / 18 px at 100 / 74 / 60 / 50 % ink. The nearest is the
//        open project (its full title, and its tags under it); each far one carries its metric
//        (never under 13 px). All of them are visible at once. They keep off the sun's / moon's
//        glitter path (shared.glitterBand): placed on open, on resize and at phase boundaries
//        (a slow crossfade), never while being read.
//      · The open project's spread is written into the SKY: its metric as a ~96 px numeral with its
//        words in italic (or the metric's words alone at display size when it has no number), the
//        blurb and 'Read the case study' — kept away from the sun / moon disc.
//      · Its diagrams.js figure is chalked on the SAND at lower left (no caption; its labels are
//        sized in screen px by diagrams.fitFigures and carry their own halo; it keeps off the
//        glitter path when it can).
//      · Clicking a far title focuses the telescope on it: the titles re-sort with FLIP (520 ms) and
//        the spread / figure cross-fade. Clicking the nearest one (or 'Read the case study') opens
//        the case study.
//  #projects/<slug> — the case study. The SKY is the cover (crumb back to Projects, ~64 px title,
//    the metric in accent italic); a PAPER sheet starts exactly on the horizon and bleeds off the
//    bottom. Inside it an open spread: the lede, tags and 'Other projects' (with their metrics)
//    on the left; the project's real figures (diagrams.js) on the right. The page scrolls as one:
//    the sheet rises over the sky and the cover fades as it passes. A wheel anywhere reads it.
//    From the index, the sky's blocks fade out first (140 ms) and the cover unclips after them
//    (160 ms), so the outgoing numeral and the incoming title never double-expose. Under reduced
//    motion / Still the two are one 160 ms crossfade (no delay).
//  Focus: a new level focuses the section root (never the title), so the first Tab is always the
//  shell's focus-only 'Back to …' link, then the crumb, then the sheet.
//  Ink is decided per block from the backdrop probe (shared.inkFor → data-ink); large text sits on
//  one static radial grad (.rd-grad). Paper is used only for the case study's long reading.
//
//  No close button anywhere. Dismissal is the shell's (router.js): every block a visitor reads or
//  uses is registered with kit.content(); a click on bare landscape, Escape, browser Back and the
//  crumb all go one level up through the router (kit.up(): case study → Projects → the cove), which
//  hands the new level back here through setParam(). The shell also draws the focus-only 'Back to …'
//  link and the cursor cue. Every word comes from js/content.js; UI chrome only: 'Read the case
//  study', 'Projects', 'Other projects'.
//
//  Coverage: kit.setCoverage(v, { surface }) — 'scene' for the index, 'sheet' while the paper is
//  up (the router forwards it as ui:coverage; the pipeline may lower renderScale under a sheet).
//
//  Also exported for notes.js (the other reading surface): readingKit(kit) (the shared primitives
//  with safe fallbacks + wheel forwarding), contentOf(kit), ensureCss(names, onReady).
// ─────────────────────────────────────────────────────────────────────────────
import * as S from './shared.js';
import contentDefault from '../../content.js';
import { figure, projectFigures, fitFigures } from './diagrams.js';
import { horizonStage } from './horizon.js';

const { h, typeset, titleParts, projectSlug, drawLine, reducedMotion, EASE, EASE_OUT } = S;

// ---------------------------------------------------------------- composition (reference 16:9 frame)
// Measured on the director's composition (.snaps/v6-director/proposal/projects.html, 1600 × 900,
// horizon at y = .575): each title's left edge and baseline, nearest first; its size and ink.
const SLOTS = [
  { x: 0.4375, y: 0.738, fs: 34, ink: 1 },
  { x: 0.470, y: 0.673, fs: 24, ink: 0.74 },
  { x: 0.495, y: 0.636, fs: 21, ink: 0.6 },
  { x: 0.514, y: 0.610, fs: 18, ink: 0.5 },
];
const SEA = { left: 0.315, right: 0.80 };          // the open water the titles may use (between the
                                                    // telescope's rock and the palms' beach)
// minX / maxR: inside the arch's vines and short of the right palms' fronds (the blurb's measure is
// capped there rather than run into them)
const SPREAD = { x: 0.4375, top: 0.111, w: 0.3375, minX: 0.245, maxR: 0.725 };
// The arch's hanging vines at the top left (reference frame, from the frame's top-left corner):
// the crown reaches further right than the strands below it (0.245 = experience.js CARD_WIDE.lo).
// The spread's head (the numeral and its words, set large and thin) never sits on them: it steps
// right inside the spread; where it cannot clear them it wears the firm halo.
const VINES = [{ x1: 0.30, y1: 0.17 }, { x1: 0.245, y1: 0.27 }];
const VINE_GAP = 10;               // px between the vines and the head's first glyph
const NUM_AA = 3 * 1.25;           // large type over the view: AA (3:1) plus a margin for the coarse map
const BODY_AA = 4.5 * 1.25;        // the blurb, its link and the head's words (22 px italic is not large)
const CHALK = { x: 0.119, w: 0.3125, minW: 360 };  // the figure on the sand (bottom-anchored)
const CHALK_BRIGHT = 0.22;         // backdrop luminance (p85) above which the chalk's strokes are raised
const EYEPIECE = { x: 0.35, y: 0.33 };              // within the telescope's projected box
const SHEET = { x0: 0.144, x1: 0.856, maxW: 1180 }; // the case-study paper
const GLITTER_MARGIN = 28;
const AA_TARGET = 4.5 * 1.25;      // small type over the view: AA plus a margin for the coarse map
const INK_FLOOR = 0.86;            // a far title's ink when the view behind it cannot be measured

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fn = (f) => typeof f === 'function';
const MS = (k, d) => (S.MOTION && Number.isFinite(S.MOTION[k]) ? S.MOTION[k] : d);
const headerH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;

/** '−76.9% executed instructions' → { num: '−76.9%', words: 'executed instructions' }; a metric
 *  without a leading number ('Price-time CLOB') → { num: null, words }. */
function splitMetric(m) {
  const r = /^([−\-+]?\d[\d.,]*\s?%?)\s+(.+)$/.exec(String(m || '').trim());
  return r ? { num: r[1].replace(/\s/g, ''), words: r[2] } : { num: null, words: String(m || '') };
}
function unionOf(rects) {
  const rs = rects.filter((r) => r && r.width > 0 && r.height > 0);
  if (!rs.length) return null;
  return { left: Math.min(...rs.map((r) => r.left)), top: Math.min(...rs.map((r) => r.top)), right: Math.max(...rs.map((r) => r.right)), bottom: Math.max(...rs.map((r) => r.bottom)) };
}

// =====================================================================================
//  Shared plumbing for the two reading sections (Projects here, Notes in notes.js)
// =====================================================================================

/** The site's words: kit.content when it is the content object, else js/content.js (index.js v6
 *  also names its registerContent method `content`, which shadows the data on the kit). */
export const contentOf = (kit) => (kit && kit.content && typeof kit.content === 'object' ? kit.content : contentDefault);

/** Make sure the section's own stylesheets are present (index.html links them; this only covers a
 *  page that does not). Calls onReady() once every sheet has loaded — at once when they have. */
export function ensureCss(names, onReady) {
  let waiting = 1;
  const done = () => { if (--waiting === 0) onReady(); };
  for (const n of names) {
    const href = new URL(`../../../css/${n}.css`, import.meta.url).href;
    let link = [...document.querySelectorAll('link[rel="stylesheet"]')].find((l) => l.href === href);
    if (link && link.sheet) continue;
    if (!link) { link = h('link', { rel: 'stylesheet', href }); document.head.append(link); }
    waiting++;
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
  }
  done();
}

/**
 * The reading sections' toolkit on top of the kit and the shared primitives (each guarded: a
 * missing primitive degrades to no motion / the phase's default ink instead of throwing).
 *   reveal(els, opts) / out(els)   entrance / exit gestures (shared reveal / dismissAnim)
 *   ink(node, rect?, size?)        data-ink (+ --grad-a for large text) from shared.inkFor
 *   register(node, opts)           a content box for the dismissal and env.ui.zones
 *   moved()                        our blocks moved: the shell re-measures them
 *   wheelTo(getScroller)           a wheel anywhere on bare landscape reads the scroller
 *   up()                           one level up (the router's, history-aware)
 *   onPhase(cb)                    at each phase boundary
 */
export function readingKit(kit) {
  const { el } = kit;
  const glides = new WeakMap();
  return {
    reveal(els, opts) { return fn(S.reveal) ? S.reveal(els, opts) : Promise.resolve(); },
    out(els) { return fn(S.dismissAnim) ? S.dismissAnim(els) : Promise.resolve(); },
    ink(node, rect = null, size = 'body') {
      if (!node) return null;
      const r = rect || node.getBoundingClientRect();
      let res = null;
      if (fn(S.inkFor)) { try { res = S.inkFor({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, { size }); } catch { res = null; } }
      if (!res) res = { ink: kit.tone && (kit.tone.night > 0.5 || kit.tone.golden > 0.5) ? 'light' : 'dark', grad: size === 'large' ? 0.38 : 0 };
      if (node.dataset.ink !== res.ink) node.dataset.ink = res.ink;
      if (size === 'large') node.style.setProperty('--grad-a', String(res.grad || 0.38));
      return res;
    },
    register(node, opts) {
      if (!node) return;
      if (fn(kit.content)) kit.content(node, opts);
      else if (fn(S.registerContent)) kit.cleanup(S.registerContent(node, opts));
    },
    moved() { if (fn(S.contentMoved)) S.contentMoved(); },
    wheelTo(getScroller) {
      kit.listen(window, 'wheel', (e) => {
        const sc = getScroller();
        if (!sc || e.ctrlKey) return;
        const t = e.target;
        if (t && t.closest && (sc.contains(t) || t.closest('#site-header, #ui-popovers, .pop, .sx-scroll, .list-view'))) return;
        if (t && t.closest && t.closest('.sx') && !el.contains(t)) return;
        const px = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? sc.clientHeight : 1);
        // (v11z) through the column's glide when it has one (smooth()), so it eases the same wherever the wheel is
        const g = glides.get(sc);
        if (g) g.by(px, e.deltaMode !== 0 || Math.abs(px) >= 50);
        else sc.scrollTop += px;
      }, { passive: true });
    },
    /** v11z: the column's wheel glides (shared smoothWheel); forwarded wheels (wheelTo) use the same glide */
    smooth(sc) {
      if (!sc || glides.has(sc) || !fn(S.smoothWheel)) return;
      glides.set(sc, S.smoothWheel(sc, { listen: (t, n, f, o) => kit.listen(t, n, f, o) }));
    },
    up() { if (fn(kit.up)) kit.up(); else if (fn(kit.close)) kit.close(); },
    onPhase(cb) {
      if (fn(kit.onPhase)) { kit.onPhase(cb); return; }
      let ph = kit.env && kit.env.phase;
      kit.onTone(() => { const p = kit.env && kit.env.phase; if (p && p !== ph) { ph = p; cb(p); } });
    },
  };
}

// =====================================================================================
//  Projects
// =====================================================================================
export default function projects(kit, param) {
  const { el, instant } = kit;
  const content = contentOf(kit);
  const R = readingKit(kit);
  const P = kit.projector;
  // v7: the same soft per-paragraph pools the horizon sections used (horizon.js horizonStage().pools),
  // under the spread's blurb + link and under the titles on the sea (golden hour lays the sun's glow
  // and road right where they sit). Only the pools are used from the stage.
  const hz = horizonStage(kit);
  const items = (content.projects || []).map((p, i) => ({ p, i, slug: projectSlug(p), parts: titleParts(p.title), metric: splitMetric(p.metric) }));
  const bySlug = (slug) => items.find((x) => x.slug === slug) || null;
  const featured = items.find((x) => x.p.featured) || items[0] || null;
  let order = featured ? [featured, ...items.filter((x) => x !== featured)] : [];
  let current = null;                 // the slug of the open case study, or null
  let ready = false;

  el.style.visibility = 'hidden';     // until the stylesheets are in (no unstyled flash)

  // ------------------------------------------------------------ DOM: the index
  const stage = h('div', { class: 'pj-stage' });
  const gradSky = h('div', { class: 'rd-grad', 'aria-hidden': 'true' });
  const gradSea = h('div', { class: 'rd-grad', 'aria-hidden': 'true' });
  const spread = h('section', { class: 'pj-spread', 'aria-live': 'polite', 'aria-label': 'Project' });
  const sea = h('nav', { class: 'pj-sea', 'aria-label': 'Projects' });
  const tags = h('p', { class: 'pj-tags' });
  const chalk = h('div', { class: 'pj-chalk' });
  // a tight grad behind each far title and the tags line (small type: it must read on any water)
  const tGrads = h('div', { class: 'pj-tgrads', 'aria-hidden': 'true' });
  stage.append(gradSky, gradSea, tGrads, spread, sea, chalk);
  const seaPools = hz.pools(sea, { soft: 2 });

  // one title per project, in content order (the tab order); the slots move, the DOM does not
  const titleEls = new Map();
  for (const it of items) {
    const a = h('a', { class: 'pj-t', href: `#projects/${encodeURIComponent(it.slug)}`, dataset: { slug: it.slug } },
      h('span', { class: 'pj-t-name' }, typeset(it.parts.title)),
      it.parts.dek ? h('span', { class: 'pj-t-dek' }, ' — ', typeset(it.parts.dek)) : null,
      it.p.metric ? h('span', { class: 'pj-t-metric' }, typeset(it.p.metric)) : null);
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (order[0] === it) openCase(it.slug, { push: true });
      else focusProject(it);
    });
    titleEls.set(it, a);
    sea.append(a);
    R.register(a, { pad: 8 });
  }
  sea.append(tags);
  R.register(tags, { pad: 8 });
  R.register(spread);
  R.register(chalk);
  el.append(stage);

  // ------------------------------------------------------------ DOM: the case study (built lazily)
  let cs = null;
  function caseDom() {
    if (cs) return cs;
    const veil = h('div', { class: 'cs-veil', 'aria-hidden': 'true' });
    const crumb = h('a', { class: 'cs-crumb', href: '#projects' }, 'Projects');
    crumb.addEventListener('click', (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); R.up(); } });
    const title = h('h2', { class: 'cs-title', id: 'cs-title' });
    const metric = h('p', { class: 'cs-metric' });
    const coverIn = h('div', { class: 'cs-cover-in' }, crumb, title, metric);
    const cover = h('header', { class: 'cs-cover' }, coverIn);
    const left = h('div', { class: 'cs-left' });
    const right = h('div', { class: 'cs-right' });
    const sheet = h('article', { class: 'cs-sheet', 'aria-labelledby': 'cs-title' }, left, right);
    const scroll = h('div', { class: 'cs-scroll', tabindex: '-1' }, cover, sheet);
    const root = h('div', { class: 'cs', hidden: true }, veil, scroll);
    el.append(root);
    // the cover's words only (not the column they are centred in): the sky around them stays outside
    for (const n of [crumb, title, metric]) R.register(n);
    R.register(sheet);
    let raf = 0;
    kit.listen(scroll, 'scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; onCaseScroll(); }); }, { passive: true });
    kit.cleanup(() => cancelAnimationFrame(raf));
    cs = { root, veil, scroll, cover, coverIn, crumb, title, metric, sheet, left, right };
    return cs;
  }
  R.wheelTo(() => (current && cs ? cs.scroll : null));

  // ------------------------------------------------------------ the spread (sky) + the figure (sand)
  function fillSpread(it) {
    const { num, words } = it.metric;
    const open = h('a', { class: 'pj-open', href: `#projects/${encodeURIComponent(it.slug)}` }, 'Read the case study');
    open.addEventListener('click', (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openCase(it.slug, { push: true }); } });
    const body = h('div', { class: 'pj-body' }, h('p', { class: 'pj-blurb' }, typeset(it.p.blurb || '')), open);
    const inn = h('div', { class: 'pj-spread-in' },
      h('h2', { class: 'sx-sr' }, S.plainText(it.p.title)),
      num ? h('p', { class: 'pj-num' }, num) : null,
      words ? h('p', { class: num ? 'pj-words' : 'pj-words pj-words--only' }, typeset(words)) : null,
      body);
    inn.__pools = hz.pools(body, { soft: 1.6 });
    return inn;
  }
  /** The pools under the open spread's blurb and under the sea's titles, after the inks are set
   *  (a pool follows its block's data-ink: pale under dark ink, the veil under light ink). */
  function redrawPools() {
    const inn = spread.querySelector('.pj-spread-in:not(.is-leaving)');
    const body = inn && inn.querySelector('.pj-body');
    if (body && inn.__pools) {
      if (spread.dataset.ink) body.dataset.ink = spread.dataset.ink;
      inn.__pools.redraw();
    }
    seaPools.redraw();
  }
  function fillChalk(it) {
    const f = projectFigures(it.p).map(figure).find(Boolean);
    if (!f) return null;
    return h('figure', { class: 'pj-chalk-in' }, h('div', { class: 'pj-chalk-art', html: f.svg }));
  }
  // the drawings keep their labels at screen size (one observer per container, renewed on refill)
  let stopChalkFit = null, stopCaseFit = null;
  kit.cleanup(() => { if (stopChalkFit) stopChalkFit(); if (stopCaseFit) stopCaseFit(); });
  /** One stroke drawn in, then handed back its own dashes: the draw-in normalises the path to
   *  pathLength 1, which the figures' non-scaling strokes measure in SCREEN px — on a drawing shown
   *  larger than its viewBox the dash would stop short (a box missing its last side). */
  function pen(p, delay, dur) {
    const a = drawLine(p, delay, dur);
    if (!a) return;
    const done = () => { p.style.strokeDasharray = ''; p.removeAttribute('pathLength'); };
    a.finished.then(done, done);
  }
  /** The chalk lines draw themselves in (a pen on sand). */
  function drawIn(node, delay = 0) {
    if (!node || instant) return;
    node.querySelectorAll('.dg-l, .dg-t').forEach((p, k) => { if (k < 70) pen(p, delay + k * 10, 760); });
  }
  /** Swap the sky spread + the sand figure to `it` (the old ones leave in 220 ms). */
  function showProject(it, { animate = true } = {}) {
    const olds = [spread.firstElementChild, chalk.firstElementChild].filter(Boolean);
    const nS = fillSpread(it), nC = fillChalk(it);
    tags.textContent = (it.p.tags || []).join(' · ');
    if (animate && olds.length) {
      olds.forEach((o) => o.classList.add('is-leaving'));
      R.out(olds).then(() => olds.forEach((o) => o.remove()));
    } else olds.forEach((o) => o.remove());
    spread.append(nS);
    if (nC) chalk.append(nC);
    chalk.hidden = !nC;
    if (stopChalkFit) stopChalkFit();
    stopChalkFit = fitFigures(nC);
    return { spreadIn: nS, chalkIn: nC };
  }

  // ------------------------------------------------------------ placement (from the projected view)
  const refScale = () => clamp((P.ref(1, 0).x - P.ref(0, 0).x) / 1600, 0.74, 1.35);
  /** A reference-frame y, measured from the TRUE horizon (so the titles always lie on the sea). */
  const hzRef = (sy) => S.horizonY() + (P.ref(0, sy).y - P.ref(0, 0.575).y);
  const titleBox = () => unionOf([...titleEls.values()].map((a) => a.getBoundingClientRect()));

  function placeTitles() {
    const sc = refScale();
    const fr = P.frame();
    const last = SLOTS[SLOTS.length - 1];
    // more than four projects keep receding toward the horizon
    const slots = order.map((_, i) => SLOTS[i] || { x: last.x + (i - 3) * 0.014, y: last.y - (i - 3) * 0.018, fs: 16, ink: 0.46 });
    const seaL = Math.max(P.ref(SEA.left, 0).x, fr.left + 24), seaR = Math.min(P.ref(SEA.right, 0).x, fr.right - 24);
    const x0 = P.ref(SLOTS[0].x, 0).x;
    const nearEl = titleEls.get(order[0]);
    // the titles never wrap: a long near title is set a little smaller instead (never under 26 px)
    let nearFs = SLOTS[0].fs * sc;
    const apply = (dx) => order.forEach((it, i) => {
      const s = slots[i], a = titleEls.get(it), near = i === 0;
      a.classList.toggle('is-near', near);
      if (near) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      a.style.fontSize = `${Math.round(near ? nearFs : s.fs * sc)}px`;
      a.style.setProperty('--ink-a', String(s.ink));
      a.style.left = `${Math.round(P.ref(s.x, 0).x + dx)}px`;
      a.style.bottom = `${Math.round(innerHeight - hzRef(s.y))}px`;
      a.style.zIndex = String(10 - i);
    });
    const fitNear = (room) => {
      const w = nearEl.getBoundingClientRect().width;
      if (w > room) { nearFs = Math.max(26, nearFs * (room / w)); nearEl.style.fontSize = `${Math.round(nearFs)}px`; }
    };
    let dx = 0;
    apply(dx);
    fitNear(seaR - x0);
    // Keep off the glitter path when the open water beside it can hold the titles: take the roomier
    // side. When it cannot (a low sun in mid-view lays its road right where the sea is widest),
    // the titles stay at their art-directed places: dark ink on the bright road still reads, and
    // nothing jumps to the rocks.
    const band = fn(S.glitterBand) ? S.glitterBand() : null;
    let box = titleBox();
    if (band && box && box.bottom > band.top && box.right > band.x0 - GLITTER_MARGIN && box.left < band.x1 + GLITTER_MARGIN) {
      const leftRoom = band.x0 - GLITTER_MARGIN - seaL, rightRoom = seaR - (band.x1 + GLITTER_MARGIN);
      const need = (box.right - box.left) * 0.82;
      if (Math.max(leftRoom, rightRoom) >= need) {
        dx = rightRoom >= leftRoom ? Math.max(0, band.x1 + GLITTER_MARGIN - x0) : seaL - x0;
        apply(dx);
        fitNear(rightRoom >= leftRoom ? rightRoom : leftRoom);
        box = titleBox();
        if (box && rightRoom < leftRoom && box.right > band.x0 - GLITTER_MARGIN) { dx -= box.right - (band.x0 - GLITTER_MARGIN); apply(dx); }
      }
    }
    // never far past the palms' beach
    box = titleBox();
    if (box && box.right > seaR + 40) { dx -= box.right - (seaR + 40); apply(dx); }
    // farther titles always sit above the nearer ones (no overlap at any size)
    for (let i = 1; i < order.length; i++) {
      const prev = titleEls.get(order[i - 1]).getBoundingClientRect();
      const a = titleEls.get(order[i]);
      const r = a.getBoundingClientRect();
      if (r.bottom > prev.top + 0.22 * prev.height) a.style.bottom = `${Math.round(innerHeight - (prev.top + 0.22 * prev.height))}px`;
    }
    // the tags line under the near title
    const nr = nearEl.getBoundingClientRect();
    tags.style.left = `${Math.round(nr.left + 1)}px`;
    tags.style.top = `${Math.round(nr.bottom + 6 * sc)}px`;
    return unionOf([...titleEls.values(), tags].map((a) => a.getBoundingClientRect()));
  }

  function placeSpread() {
    const sc = refScale();
    const fr = P.frame();
    const hz = S.horizonY();
    const top = Math.max(P.ref(0, SPREAD.top).y, headerH() + 24);
    let x = P.ref(SPREAD.x, 0).x;
    const w = clamp(Math.min(P.ref(SPREAD.x + SPREAD.w, 0).x, P.ref(SPREAD.maxR, 0).x, fr.right - 32) - x, 380, 640);
    const num = clamp(96 * sc, 64, 112);
    Object.assign(spread.style, { width: `${Math.round(w)}px`, top: `${Math.round(top)}px`, left: `${Math.round(x)}px` });
    spread.style.setProperty('--num', `${Math.round(num)}px`);
    // the numeral shrinks when the block would reach down to the horizon (short windows)
    let r = spread.getBoundingClientRect();
    const floor = hz - Math.max(36, 0.06 * innerHeight);
    if (r.bottom > floor) {
      spread.style.setProperty('--num', `${Math.round(num * clamp(1 - (r.bottom - floor) / 120, 0.62, 1))}px`);
      r = spread.getBoundingClientRect();
    }
    // away from the sun / moon disc when it would sit among the words: to whichever side of it has
    // room (a disc just below or beside the block is left alone: it frames the numeral)
    const k = P.key();
    const pad = 90;
    if (k && k.x > r.left - 40 && k.x < r.right + 40 && k.y > r.top - 40 && k.y < r.bottom) {
      // the open sky between the arch's vines and the disc: the block keeps its width there if it
      // can, else narrows (never under 380 px); else it goes right of the disc; else it stays put
      const minX = Math.max(P.ref(SPREAD.minX, 0).x, fr.left + 32), maxR = Math.min(P.ref(SPREAD.maxR, 0).x, fr.right - 32);
      const leftX = k.x - pad - w, rightX = k.x + pad, roomL = k.x - pad - minX;
      let w2 = w;
      if (leftX >= minX) x = leftX;
      else if (roomL >= 380) { x = minX; w2 = roomL; }
      else if (rightX + w <= maxR) x = rightX;
      else if (maxR - rightX >= 380) { x = rightX; w2 = maxR - rightX; }
      spread.style.left = `${Math.round(x)}px`;
      spread.style.width = `${Math.round(w2)}px`;
      r = spread.getBoundingClientRect();
    }
    headOnVines = headOffVines(r, k, pad);
    return r;
  }

  /** The spread's head: the numeral and its words (or the words alone, set large). */
  const headEls = () => {
    const inn = spread.querySelector('.pj-spread-in:not(.is-leaving)');
    return { inn, els: inn ? [...inn.querySelectorAll('.pj-num, .pj-words')] : [] };
  };
  /** The words' own extent (a block's box spans the whole spread). */
  const textRect = (n) => { const rg = document.createRange(); rg.selectNodeContents(n); return rg.getBoundingClientRect(); };
  /** Keep the head off the arch's vines (VINES): it steps right inside the spread, as one (the
   *  numeral and its words stay aligned), never past the spread's edge or into the disc's clearance.
   *  Returns true when it still meets them (it then wears the firm halo: headHalo). */
  let headOnVines = false;
  function headOffVines(r, k, pad) {
    const { inn, els } = headEls();
    if (!inn) return false;
    inn.style.removeProperty('--head-dx');
    const qs = els.map(textRect).filter((q) => q.width > 0 && q.height > 0);
    if (!qs.length) return false;
    const bands = VINES.map((b) => ({ right: P.ref(b.x1, 0).x + VINE_GAP, bottom: P.ref(0, b.y1).y }));
    let need = 0;
    for (const q of qs) for (const b of bands) if (q.top < b.bottom && q.left < b.right) need = Math.max(need, b.right - q.left);
    if (need <= 0) return false;
    const head = unionOf(qs);
    let room = Math.min(r.right, P.frame().right - 32) - head.right;
    if (k && k.x > head.right && k.y > head.top - 40 && k.y < head.bottom + 40) room = Math.min(room, k.x - pad - head.right);
    const dx = Math.round(clamp(need, 0, Math.max(0, room)));
    if (dx) inn.style.setProperty('--head-dx', `${dx}px`);
    return need - dx > 0.5;
  }
  /** The firm glyph halo on a head line that meets something dark under dark ink (or bright under
   *  light ink): still on the vines, or short of large-text AA over what the probe sees behind it.
   *  v7: the blurb and its link too, against body-text AA (golden hour's mid-tone sky). */
  function headHalo() {
    const { inn, els: head } = headEls();
    const els = head.concat(inn ? [...inn.querySelectorAll('.pj-blurb, .pj-open')] : []);
    const t = kit.tone, ink = spread.dataset.ink;
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const rel = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    const inkRgb = t && (ink === 'dark' ? t.inkDark : t.ink);
    for (const n of els) {
      const body = !n.matches('.pj-num, .pj-words--only');
      let strong = headOnVines && !body;
      if (!strong && inkRgb && fn(S.backdropLum)) {
        const q = textRect(n);
        const smp = q.width > 0 ? S.backdropLum(kit.env, t, { left: q.left, top: q.top, right: q.right, bottom: q.bottom }) : null;
        if (smp && !smp.rough) {
          const Li = rel(inkRgb), Yb = ink === 'dark' ? smp.p30 : smp.p85;
          strong = (Math.max(Li, Yb) + 0.05) / (Math.min(Li, Yb) + 0.05) < (body ? BODY_AA : NUM_AA);
        } else if (smp && n.matches('.pj-words')) {
          // dawn's map is too rough to grade: the head's thin italic words (4.15:1 measured on dawn's
          // pink cloud) wear the firm halo anyway
          strong = true;
        }
      }
      if (strong) n.dataset.halo = 'strong'; else delete n.dataset.halo;
    }
  }

  function placeChalk(seaBox) {
    if (chalk.hidden) return null;
    const fr = P.frame();
    const x = Math.max(P.ref(CHALK.x, 0).x, fr.left + 24);
    let w = P.ref(CHALK.x + CHALK.w, 0).x - x;
    if (seaBox) w = Math.min(w, seaBox.left - 32 - x);          // clear of the near title and its tags
    // off the sun's / moon's road where the sand beside it has room (a moonglade under hairline
    // labels swallows them); else it stays and its labels' halos carry it
    const band = fn(S.glitterBand) ? S.glitterBand() : null;
    if (band && band.x0 > x + CHALK.minW + GLITTER_MARGIN && x + w > band.x0 - GLITTER_MARGIN) w = band.x0 - GLITTER_MARGIN - x;
    chalk.style.left = `${Math.round(x)}px`;
    chalk.style.width = `${Math.round(clamp(w, CHALK.minW, 620))}px`;
    chalk.style.bottom = `${Math.round(Math.max(14, innerHeight * 0.018))}px`;
    return chalk.getBoundingClientRect();
  }

  /** The chalk's strokes on a bright backdrop (pale sand by day / dawn): data-bright raises their
   *  ink (css/s-projects.css). From the probe's brightest 15 % over the figure's rect; where it
   *  cannot measure (map not in, or dawn's rough estimate) dark ink counts as bright (a floor). */
  function chalkInk(res) {
    const lum = res && res.lum;
    const bright = chalk.dataset.ink === 'dark' && (!lum || lum.rough || !(lum.p85 < CHALK_BRIGHT));
    if (bright) chalk.dataset.bright = ''; else delete chalk.dataset.bright;
  }

  /** A block's static radial grad (veil under light ink / pale under dark ink), sized to its box. */
  function grad(g, r, node, padX, padY) {
    if (!r || !node || !node.dataset.ink) { g.hidden = true; return; }
    g.hidden = false;
    g.dataset.ink = node.dataset.ink;
    Object.assign(g.style, { left: `${Math.round(r.left - padX)}px`, top: `${Math.round(r.top - padY)}px`, width: `${Math.round(r.right - r.left + 2 * padX)}px`, height: `${Math.round(r.bottom - r.top + 2 * padY)}px` });
    g.style.setProperty('--grad-a', node.style.getPropertyValue('--grad-a') || '0.36');
  }

  /** Atmospheric perspective, within reason: each far title keeps its art-directed ink (74 / 60 /
   *  50 %) where the view behind it allows, and is raised only as far as WCAG needs over what lies
   *  behind it (4.5:1; its metric is small text) — e.g. over the sun's road at golden hour. The
   *  blend is computed in sRGB (as the browser composites), against the darkest 30 % (dark ink) or
   *  the brightest 15 % (light ink) of its box, with a margin (the map is coarse: 192 × 108).
   *  Where the probe cannot measure (not loaded, or dawn's rough estimate) a floor ink stands in.
   *  The grads and halos only add to this. */
  function inkTitles() {
    const t = kit.tone;
    if (!fn(S.backdropLum) || !t) return;
    const dark = sea.dataset.ink === 'dark';
    const inkRgb = dark ? t.inkDark : t.ink;
    const v = (rgb) => (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722);           // a gray of the same weight
    const lin2s = (y) => 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * Math.pow(y, 1 / 2.4) - 0.055);
    const s2lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const need = (rect, want) => {
      const smp = S.backdropLum(kit.env, t, rect);
      if (!smp || smp.rough) return INK_FLOOR;
      const Yb = dark ? smp.p30 : smp.p85, vb = lin2s(Yb), vi = v(inkRgb);
      for (let a = 0.3; a <= 1.0001; a += 0.02) if (ratio(s2lin(a * vi + (1 - a) * vb), Yb) >= want) return a;
      return 1;
    };
    order.forEach((it, i) => {
      if (i === 0) return;
      const a = titleEls.get(it);
      const base = (SLOTS[i] || { ink: 0.46 }).ink;
      const r = a.getBoundingClientRect();
      const n = need({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, AA_TARGET);
      a.style.setProperty('--ink-a', String(n == null ? base : Math.min(1, Math.max(base, n)).toFixed(2)));
    });
    const tr = tags.getBoundingClientRect();
    const nt = need({ left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom }, AA_TARGET);
    tags.style.setProperty('--ink-a', String(nt == null ? 0.86 : Math.min(1, Math.max(0.86, nt)).toFixed(2)));
  }

  /** One small static grad per far title and under the tags (small type must read on any water),
   *  matched to the titles' ink. */
  function titleGrads() {
    const targets = [...order.slice(1).map((it) => titleEls.get(it)), tags];
    while (tGrads.children.length < targets.length) tGrads.append(h('div', { class: 'rd-grad pj-tgrad' }));
    targets.forEach((t, i) => {
      const g = tGrads.children[i], r = t.getBoundingClientRect();
      const px = Math.max(26, (r.right - r.left) * 0.32), py = Math.max(10, (r.bottom - r.top) * 0.75);
      g.dataset.ink = sea.dataset.ink || 'light';
      Object.assign(g.style, { left: `${Math.round(r.left - px)}px`, top: `${Math.round(r.top - py)}px`, width: `${Math.round(r.right - r.left + 2 * px)}px`, height: `${Math.round(r.bottom - r.top + 2 * py)}px` });
    });
  }

  function placeIndex() {
    if (narrow()) {
      // one quiet column: the head is set flush again (no step off the vines, no firm halo)
      const { inn, els } = headEls();
      if (inn) inn.style.removeProperty('--head-dx');
      els.forEach((n) => delete n.dataset.halo);
      // the pools are hidden there (s-projects.css); their firm halos go too
      delete sea.dataset.halo;
      spread.querySelectorAll('.pj-body').forEach((b) => delete b.dataset.halo);
      return;
    }
    const sr = placeSpread();
    const seaBox = placeTitles();              // the titles and their tags share one ink
    const cr = placeChalk(seaBox);
    R.ink(spread, sr, 'large');
    headHalo();
    if (seaBox) R.ink(sea, seaBox, 'large');
    inkTitles();
    if (cr) chalkInk(R.ink(chalk, cr, 'large'));
    titleGrads();
    grad(gradSky, sr, spread, 80, 56);
    grad(gradSea, seaBox, sea, 60, 34);
    redrawPools();
    R.moved();
    awaitMap(() => { if (ready && !current) placeIndex(); });
  }
  /** The inks come from the backdrop's luminance map: if it has not loaded yet, place again once it
   *  has (a few short retries, then the phase defaults stand). */
  let mapTries = 0, mapTimer = 0;
  function awaitMap(again) {
    if (!fn(S.backdropReady) || S.backdropReady() || mapTries > 12 || mapTimer) return;
    mapTries++;
    mapTimer = setTimeout(() => { mapTimer = 0; again(); }, 450);
  }
  kit.cleanup(() => clearTimeout(mapTimer));

  function placeCase() {
    if (!cs) return;
    const fr = P.frame();
    const hz = S.horizonY();
    const top = Math.round(Math.max(headerH(), 56));
    cs.scroll.style.top = `${top}px`;
    cs.cover.style.height = `${Math.max(160, Math.round(hz - top))}px`;
    const x0 = Math.max(P.ref(SHEET.x0, 0).x, fr.left + 16), x1 = Math.min(P.ref(SHEET.x1, 0).x, fr.right - 16);
    const w = Math.min(SHEET.maxW, x1 - x0);
    cs.sheet.style.marginLeft = `${Math.round((x0 + x1) / 2 - w / 2)}px`;
    cs.sheet.style.width = `${Math.round(w)}px`;
    cs.sheet.style.minHeight = `${Math.round(innerHeight - hz + 2)}px`;
    // the cover is centred in the sky, but never on the sun / moon disc: it slides beside it
    const cx = P.ref(0.5, 0).x;
    cs.coverIn.style.left = `${Math.round(cx)}px`;
    const k = P.key();
    if (k) {
      const words = unionOf([cs.crumb, cs.title, cs.metric].map((n) => n.getBoundingClientRect()));
      const pad = 70;
      if (words && k.x > words.left - pad && k.x < words.right + pad && k.y > words.top - 50 && k.y < words.bottom + 50) {
        const toR = k.x + pad - words.left, toL = k.x - pad - words.right;
        const dx = words.right + toR <= fr.right - 60 && (Math.abs(toR) <= Math.abs(toL) || words.left + toL < fr.left + 60) ? toR : toL;
        cs.coverIn.style.left = `${Math.round(cx + dx)}px`;
      }
    }
    cs.root.style.setProperty('--hz', `${Math.round(hz)}px`);
    cs.root.classList.toggle('is-single', w < 820);
    R.ink(cs.coverIn, cs.coverIn.getBoundingClientRect(), 'large');
    cs.root.dataset.hz = cs.coverIn.dataset.ink || 'dark';
    onCaseScroll();
    R.moved();
    awaitMap(() => { if (ready && current) placeCase(); });
  }

  /** The cover fades as the sheet rises over it. */
  function onCaseScroll() {
    if (!cs || !current) return;
    cs.coverIn.style.opacity = String(clamp(1 - cs.scroll.scrollTop / Math.max(1, cs.cover.offsetHeight * 0.62), 0, 1));
    report();
  }
  /** How much of the scene is covered: the index ~a quarter (type on the view); the case study by
   *  the paper's visible area (it grows as the sheet rises). */
  let lastCov = -1, lastSurface = null;
  function report() {
    let cov = 0.24, surface = 'scene';
    if (current && cs) {
      const sr = cs.sheet.getBoundingClientRect();
      cov = clamp(Math.max(0, sr.right - sr.left) * Math.max(0, innerHeight - Math.max(0, sr.top)) / (innerWidth * innerHeight) + 0.04, 0.3, 1);
      surface = 'sheet';
    }
    if (Math.abs(cov - lastCov) < 0.03 && surface === lastSurface) return;
    lastCov = cov; lastSurface = surface;
    kit.setCoverage(cov, { surface });
  }

  const narrow = () => S.narrowView();
  function layout() {
    if (!ready) return;
    el.classList.toggle('is-narrow', narrow());
    if (current) placeCase();
    else placeIndex();
  }
  kit.onLayout(layout);
  // At a phase boundary the sun / moon has moved on: re-place the index with a slow crossfade
  // (never while a case study is being read).
  R.onPhase(() => {
    if (!ready || current || narrow()) return;
    if (reducedMotion() || !stage.animate) { placeIndex(); return; }
    const fade = stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: EASE, fill: 'forwards' });
    fade.finished.then(() => {
      placeIndex();
      fade.cancel();
      stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1100, easing: EASE });
    }).catch(() => {});
  });

  // ------------------------------------------------------------ focusing the telescope (FLIP)
  function focusProject(it) {
    if (!it || order[0] === it) return;
    const first = fn(S.flipFirst) ? S.flipFirst([...titleEls.values(), tags]) : null;
    order = [it, ...items.filter((x) => x !== it)];
    const { spreadIn, chalkIn } = showProject(it);
    placeIndex();
    if (first && fn(S.flipPlay)) S.flipPlay(first, { dur: MS('flip', 520) });
    // the titles' grads are already at the new places: they gather in as the titles arrive
    if (!reducedMotion() && tGrads.animate) {
      for (const g of [tGrads, seaPools.el]) g.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: MS('flip', 520), easing: EASE });
    }
    // the near title's dek and the far titles' metrics cross-fade in as they arrive
    if (!reducedMotion()) {
      for (const a of titleEls.values()) {
        const span = a.querySelector(a.classList.contains('is-near') ? '.pj-t-dek' : '.pj-t-metric');
        if (span && span.animate) span.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: MS('flip', 520), easing: EASE });
      }
    }
    R.reveal([spreadIn, chalkIn].filter(Boolean), { delay: MS('switchIn', 120) });
    drawIn(chalkIn, 260);
  }

  // ------------------------------------------------------------ the case study
  function fillCase(it) {
    const c = caseDom();
    c.title.replaceChildren(...typeset(it.p.title));
    c.metric.replaceChildren(...typeset(it.p.metric || ''));
    c.metric.hidden = !it.p.metric;
    const others = items.filter((x) => x !== it);
    const links = (it.p.links || []).filter((l) => l && l.href);
    c.left.replaceChildren(...[
      h('p', { class: 'cs-lede' }, typeset(it.p.blurb || '')),
      (it.p.tags || []).length ? h('p', { class: 'cs-tags' }, it.p.tags.join(' · ')) : null,
      links.length ? h('p', { class: 'cs-links' }, links.map((l) => h('a', { href: l.href, target: '_blank', rel: 'noopener noreferrer' }, l.label || l.href))) : null,
      others.length ? h('nav', { class: 'cs-other', 'aria-label': 'Other projects' },
        h('p', { class: 'cs-other-h' }, 'Other projects'),
        h('ul', null, others.map((x) => {
          const a = h('a', { href: `#projects/${encodeURIComponent(x.slug)}` },
            h('span', { class: 'cs-other-t' }, typeset(x.parts.title)),
            x.p.metric ? h('span', { class: 'cs-other-m' }, typeset(x.p.metric)) : null);
          a.addEventListener('click', (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openCase(x.slug, { push: true }); } });
          return h('li', null, a);
        }))) : null,
    ].filter(Boolean));
    const figs = projectFigures(it.p).map(figure).filter(Boolean);
    c.right.replaceChildren(...figs.map((f) => h('figure', { class: 'cs-fig' }, h('div', { class: 'cs-fig-art', html: f.svg }))));
    c.right.hidden = !figs.length;
    if (stopCaseFit) stopCaseFit();
    stopCaseFit = fitFigures(c.right);
    c.sheet.classList.toggle('has-figs', figs.length > 0);
    return c;
  }

  function openCase(slug, { push = false, cold = false } = {}) {
    const it = bySlug(slug);
    if (!it) { closeCase(); return; }
    if (push) kit.route(it.slug);
    if (current === it.slug) return;
    const switching = !!current;
    current = it.slug;
    const c = fillCase(it);
    c.root.hidden = false;
    c.root.getAnimations().forEach((a) => a.cancel());
    el.classList.add('is-case');
    if (order[0] !== it) { order = [it, ...items.filter((x) => x !== it)]; showProject(it, { animate: false }); }
    // from the index: the sky's numeral and blurb leave first (140 ms), so they never sit under
    // the incoming cover's title
    // (reduced motion / Still: one 160 ms crossfade instead, the index out while the cover comes in)
    const fromIndex = !cold && !stage.hidden;
    const still = reducedMotion();
    if (!fromIndex) stage.hidden = true;
    else {
      const fade = !stage.animate ? null
        : still ? stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MS('still', 160), easing: 'linear', fill: 'forwards' })
        : stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: EASE_OUT || 'ease-in', fill: 'forwards' });
      const done = () => { if (current) { stage.hidden = true; stage.getAnimations().forEach((a) => a.cancel()); } };
      if (fade) fade.finished.then(done).catch(() => {}); else done();
    }
    c.scroll.scrollTop = 0;
    placeCase();
    report();
    // the cover unclips upward from the horizon, the sheet downward from it
    R.reveal([c.coverIn, c.sheet], { delay: switching ? 40 : cold || still ? 0 : 160 });
    if (!instant) c.right.querySelectorAll('.dg-l, .dg-t').forEach((p, k) => { if (k < 80) pen(p, 420 + k * 12, 820); });
    // a new level: focus the section root (cold, the router already has), so the first Tab is the
    // focus-only 'Back to Projects' link and the crumb follows it
    if (!cold) requestAnimationFrame(() => { if (current === it.slug) el.focus({ preventScroll: true }); });
  }

  /** Back to the index (history is the router's / the caller's). */
  function closeCase() {
    if (!current) return false;
    const was = bySlug(current);
    current = null;
    el.classList.remove('is-case');
    const c = cs;
    R.out(c.root).then(() => { if (!current) { c.root.hidden = true; c.root.getAnimations().forEach((a) => a.cancel()); } });
    stage.hidden = false;
    stage.getAnimations().forEach((a) => a.cancel());
    placeIndex();
    report();
    R.reveal([spread, sea, chalk].filter((n) => !n.hidden), { delay: MS('switchIn', 120) });
    const a = was && titleEls.get(was);
    if (a) requestAnimationFrame(() => a.focus({ preventScroll: true }));
    return true;
  }

  // ------------------------------------------------------------ entrance
  const firstShown = featured ? showProject(featured, { animate: false }) : null;
  function start() {
    ready = true;
    el.style.visibility = '';
    layout();
    if (param && bySlug(param)) { openCase(param, { cold: true }); return; }
    report();
    if (instant) return;
    // the iris opens from the telescope's eyepiece
    const scope = fn(S.anchor) ? S.anchor('telescope') : P.object('telescope');
    const origin = scope ? { x: scope.left + (scope.right - scope.left) * EYEPIECE.x, y: scope.top + (scope.bottom - scope.top) * EYEPIECE.y } : null;
    if (origin && !narrow()) R.reveal(stage, { from: 'iris', origin });
    else R.reveal([spread, sea, chalk]);
    if (firstShown) drawIn(firstShown.chalkIn, 300);
  }
  ensureCss(['s-projects', 's-case'], start);

  return {
    coverage: param ? 0.42 : 0.24,
    surface: param ? 'sheet' : 'scene',
    /** The router moved the level (Back / forward / a dismissal): apply it without touching history. */
    setParam(p) { if (p) openCase(p); else closeCase(); },
    /** @deprecated (the router's up() replaces it): one level up from the case study. */
    back() { if (!current) return false; R.up(); return true; },
  };
}
