// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · sections/shared.js — the small toolkit behind the six section
//  experiences (one design language, no section-specific logic here).
//
//  DOM            h(tag, props, ...kids) / s(tag, props, ...kids) (SVG), icon(name) (prev, next,
//                 back, out, copy, down)
//  Formatting     fmtRange(start, end), fmtDay(iso), slugify(text), projectSlug(p), seeded(n) PRNG
//  Typography     typeset(text) → nodes: a no-break space before em dashes and hyphenated /
//                 en-dashed compounds kept on one line ('prediction-market', 'price–time');
//                 titleParts(title) → { title, dek } split at the em dash ('Campus Markets' /
//                 'prediction-market engine'); word joiners / soft hyphens are dropped from the DOM
//                 text (the nowrap span does their job); plainText(text) for labels and titles
//  Motion         EASE, reducedMotion() (OS setting or env.motion 'still'), drawLine(path, delay, dur)
//  Tone           toneOf(env) → the palette blended from the lighting weights env.day / sunset / night
//                 (night = the darkness weight: the blue hour; tone.night carries it),
//                 applyTone(el, tone) → CSS custom properties (see css/sections.css §tokens)
//  Scene          makeProjector(env, layout) → {
//                   point([x,y,z]) → {x, y, ok}   world → window px through the one fixed camera
//                   ref(sx, sy) → {x, y}          a point of the REFERENCE 16:9 frame (ART_BIBLE §3
//                                                 frame map, layout.VIEW) → window px, via
//                                                 env.view.refRect (the aspect policy, lead decision A)
//                   frame() → {left, top, right, bottom}  the visible picture (pillarbox-aware)
//                   object(id) → {left, top, right, bottom} | null  a storytelling object's screen
//                                                 box (env.hotspots proxy, else layout.STORY)
//                   horizonY(), key() }           sea horizon y; the sun / moon disc + elevation
//                 Every section places itself from these (never from hard-coded pixels), so the
//                 compositions follow the frame at 4:3 … 21:9 and re-place on 'view:changed'.
//  Shade          createVeil(kit, shapes, opts) → <canvas>: ALL of a section's localized dimming
//                 in one quarter-resolution canvas: soft pools that hug each LINE of text (dark
//                 under light ink, or light under dark ink). Redrawn on layout / tone / scroll /
//                 content changes only — one static layer, no slabs.
//                 Pools given the text's ink are adaptive: per line, only as strong as the view
//                 behind it needs for 4.5:1 (none where the ink already reads).
//                 lineRects(el) → the merged line boxes of el's visible text (layout positions).
//  Backdrop       backdropLum(env, tone, rect) → { mean, p30, p85 } relative luminance of the view
//                 behind a rect (the shell's luminance map, js/ui/backdrop.js) | null until loaded;
//                 backdropReady(); relLum(rgb), contrast(a, b) (WCAG), poolAlpha(sample, ink, poolRgb)
//                 (the pool strength that brings `ink` to AA over a sample).
//  Misc           copyText(text) → Promise<bool>
//
//  ── v6 system primitives ("The horizon is the page"; the shared API every section builds on) ──
//  Binding        bindEnv(env, layout) — sections/index.js and ui.js call it
//  View           horizonY() → px · project([x,y,z]) → {x, y, ok} · anchor(id) → the object's
//                 projected box {left, top, right, bottom, x, y} (cached per resize) · frameRect()
//  Motion         MOTION (timings), EASE (text entrances) / EASE_GESTURE (spatial gestures: iris,
//                 radial, lift, FLIP, the book morph) / EASE_OUT (exits), reveal(els, {from:
//                 'horizon'|'iris'|'lift'|'radial', origin, delay, stagger, dur, tilt}) → Promise,
//                 dismissAnim(els, {dur, stagger}) → Promise, flipFirst(els) → Map + flipPlay(map,
//                 {dur, easing}) → Promise, setEntranceDelay(ms) (index.js: the 120 ms crossfade
//                 offset on a section switch). Reduced motion / Still → 160 ms fades.
//  Ink            inkFor(rect, {size}) → {ink: 'dark'|'light', halo, grad, contrast, lum} ·
//                 applyInk(el, {rect, size}) → data-ink + .u-ink (+ .u-grad / --grad-a for large text)
//  Light          glitterBand() → {x, x0, x1, top, kind} | null · placeAvoidingGlitter(rect, {margin,
//                 bounds}) → dx (px) that keeps a block off the sun's / moon's glitter path
//  Content        registerContent(el, {pad = 12}) → unregister · registerSurface(el) → unmark (a
//                 section-owned full-screen backdrop that counts as OUTSIDE) · contentRects(within) ·
//                 onContentChange(fn) · contentMoved() — the dismissal's and env.ui.zones' source
//  Cue            cue(text | null) (a section names a click's destination at the pointer: 'Next') ·
//                 cueShow / cueHide / cueOverride / cueVisible (the shell's own cue, router.js)
//
//  Nothing here throws when a sibling module (lighting, camera…) is missing: every env
//  read has a default.
// ─────────────────────────────────────────────────────────────────────────────

import { createBackdropProbe, lumWeights } from '../backdrop.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';
/** House easing: a long, soft settle (also --sx-ease in css/sections.css). */
export const EASE = 'cubic-bezier(.22,.7,.12,1)';

// ---------------------------------------------------------------- DOM
const kebab = (k) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
function build(el, props, kids) {
  if (props) {
    for (const key of Object.keys(props)) {
      const v = props[key];
      if (v == null || v === false) continue;
      if (key === 'class') el.setAttribute('class', v);
      else if (key === 'style') for (const p of Object.keys(v)) el.style.setProperty(p.startsWith('--') ? p : kebab(p), v[p]);
      else if (key === 'dataset') Object.assign(el.dataset, v);
      else if (key === 'html') el.innerHTML = v; // trusted, locally generated markup only
      else if (key.startsWith('on') && typeof v === 'function') el.addEventListener(key.slice(2), v);
      else el.setAttribute(key, v === true ? '' : String(v));
    }
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false || k === '') continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}
export const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => build(document.createElementNS(SVG_NS, tag), props, kids);

// Hairline icons drawn on a 20-unit grid; stroke follows currentColor.
const ICONS = {
  prev: 'M12.5 4 L6.5 10 L12.5 16',
  next: 'M7.5 4 L13.5 10 L7.5 16',
  back: 'M16 10 H4 M9 5 L4 10 L9 15',
  out: 'M7 5 H15 V13 M15 5 L5 15',
  copy: 'M7 7 H15 V15 H7 Z M5 12 V5 H12',
  down: 'M10 4 V16 M5 11 L10 16 L15 11',
};
export function icon(name, size = 16) {
  return s('svg', { class: `sx-icon sx-icon--${name}`, viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: ICONS[name] || '', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
}

// ---------------------------------------------------------------- formatting
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'Jan 2026','Apr 2026' → 'Jan – Apr 2026'; different years keep both. Uses an en dash with thin spaces. */
export function fmtRange(start, end) {
  const a = /^(\w{3})\w*\s+(\d{4})$/.exec(start || ''), b = /^(\w{3})\w*\s+(\d{4})$/.exec(end || '');
  if (a && b && a[2] === b[2]) return `${a[1]} – ${b[1]} ${b[2]}`;
  return [start, end].filter(Boolean).join(' – ');
}
/** '2026-11-08' → '8 November 2026' (no timezone shifts). */
export function fmtDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${+m[3]} ${MONTHS_LONG[+m[2] - 1]} ${m[1]}` : String(iso || '');
}
export const monthIndex = (str) => {
  const m = /^(\w{3})\w*\s+(\d{4})$/.exec(str || '');
  return m ? +m[2] * 12 + MONTHS.indexOf(m[1]) : NaN;
};
export const slugify = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** Project URL slug: content may supply `slug`; otherwise derived from the title. */
export const projectSlug = (p) => (p && (p.slug || slugify(p.title))) || '';

// ---------------------------------------------------------------- typography
// A compound joined by a hyphen or an en dash between letters ('prediction-market', 'price–time',
// 'register-to-register') never breaks across lines; an em dash never starts a line. Compounds are
// wrapped in a nowrap span instead of being rewritten with U+2011, so no glyph can fall back to
// another font.
const COMPOUND = /([\p{L}\p{N}]+(?:[-–⁠]+[\p{L}\p{N}]+)+)/u;
/** text → [string | <span class="sx-nw">] ready for h(); safe for any plain string. */
export function typeset(text) {
  const t = String(text ?? '').replace(/ — /g, ' — ').replace(/ – /g, ' – ');
  // Word joiners / soft hyphens in the content are typesetting hints only: the nowrap span already
  // holds a compound together, so the DOM text (copy, find, screen readers) stays plain.
  return t.split(COMPOUND).map((part, i) => { const v = part.replace(INVISIBLE, ''); return i % 2 ? h('span', { class: 'sx-nw' }, v) : v; }).filter((p) => p !== '');
}
const INVISIBLE = /[\u00AD\u200B\u2060\uFEFF]/g;
/** Plain text of a content string: no joiners / soft hyphens, no-break spaces as spaces (titles,
 *  labels and anything that leaves the page — the shell's dom.js plainText does the same). */
export const plainText = (text) => String(text ?? '').replace(INVISIBLE, '').replace(/[\u00A0\u202F]/g, ' ');
/** 'Campus Markets — prediction-market engine' → { title: 'Campus Markets', dek: 'prediction-market engine' }. */
export function titleParts(title) {
  const m = /^(.+?)\s+—\s+(.+)$/.exec(String(title || ''));
  return m ? { title: m[1], dek: m[2] } : { title: String(title || ''), dek: '' };
}

/** Small deterministic PRNG (mulberry32) for hand-drawn strokes that look the same every visit. */
export function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- motion
// Reduced motion: the OS setting, or the visitor's 'Still' choice (env.motion, lead decision B;
// bindEnv() binds the env).
let motionEnv = null;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!(motionEnv && motionEnv.motion === 'still');

/**
 * v11z (owner: "make the scrolling smoother"): a reading column's wheel glides. Each wheel event moves a target;
 * the column eases toward it on animation frames, starting in the same frame as the event (no late start). A mouse
 * notch (line mode, or a delta ≥ GLIDE.notch px) eases over ~0.25 s; a trackpad's stream of small deltas follows
 * the fingers within a couple of frames (the OS already supplies the momentum). Anything else that moves the
 * column (the scrollbar, keys, find, a link to a heading) simply takes over. Under reduced motion / Still it jumps;
 * never with Ctrl (pinch-zoom) or for a mostly sideways swipe (code and tables scroll sideways natively); at either
 * end the wheel is left to the page.
 *   smoothWheel(sc, { listen }) → { by(deltaPx, notch) → moved? (forwarded wheels: the bare landscape), stop() }
 */
const GLIDE = { notchTau: 0.085, fineTau: 0.028, notch: 50, line: 40 };
export function smoothWheel(sc, { listen = (t, n, f, o) => { t.addEventListener(n, f, o); } } = {}) {
  const st = { pos: 0, target: 0, wrote: NaN, raf: 0, t: 0, tau: GLIDE.fineTau };
  const max = () => Math.max(0, sc.scrollHeight - sc.clientHeight);
  const moved = () => !(Math.abs(sc.scrollTop - st.wrote) <= 1.5);
  function stop() { if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; }
  function tick(now) {
    st.raf = 0;
    if (moved()) { st.pos = st.target = sc.scrollTop; return; }       // someone else moved it: theirs
    const dt = Math.min(0.05, Math.max(0.001, (now - st.t) / 1000));
    st.t = now;
    st.target = Math.min(max(), Math.max(0, st.target));
    const rem = st.target - st.pos;
    st.pos = Math.abs(rem) < 0.4 ? st.target : st.pos + rem * (1 - Math.exp(-dt / st.tau));
    sc.scrollTop = st.pos;
    st.wrote = sc.scrollTop;
    if (st.pos !== st.target) st.raf = requestAnimationFrame(tick);
  }
  function by(d, notch) {
    if (!d) return false;
    if (!st.raf || moved()) { stop(); st.pos = st.target = sc.scrollTop; st.wrote = sc.scrollTop; }
    const to = Math.min(max(), Math.max(0, st.target + d));
    if (to === st.target) return false;                              // at an end: nothing to do
    st.target = to;
    st.tau = notch ? GLIDE.notchTau : GLIDE.fineTau;
    if (reducedMotion()) { stop(); sc.scrollTop = to; st.pos = to; st.wrote = sc.scrollTop; return true; }
    if (!st.raf) { const now = performance.now(); st.t = now - 16.7; tick(now); }   // the first step at once
    return true;
  }
  listen(sc, 'wheel', (e) => {
    if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    // an inner box that scrolls on its own and still can (a textarea, a nested list) keeps its wheel
    for (let n = e.target; n && n !== sc && n.nodeType === 1; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) {
        if (e.deltaY > 0 ? n.scrollTop < n.scrollHeight - n.clientHeight - 1 : n.scrollTop > 0) return;
      }
    }
    const px = e.deltaY * (e.deltaMode === 1 ? GLIDE.line : e.deltaMode === 2 ? sc.clientHeight * 0.9 : 1);
    if (by(px, e.deltaMode !== 0 || Math.abs(px) >= GLIDE.notch)) e.preventDefault();
  }, { passive: false });
  return { by, stop };
}

/** Draw an SVG stroke from its start (pathLength-normalised). */
export function drawLine(path, delay = 0, dur = 1400, instant = false) {
  if (!path || instant || reducedMotion() || typeof path.animate !== 'function') return null;
  path.setAttribute('pathLength', '1');
  path.style.strokeDasharray = '1';
  try {
    return path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay, easing: EASE, fill: 'backwards' });
  } catch { return null; }
}

// ---------------------------------------------------------------- tone (time of day → palette)
// ART_BIBLE §9 colour tokens. `ink` = light ink for dark surroundings, `inkDark` = ink on light
// (pale sky by day), `accent` (on dark) / `accentDark` (on light / paper), `veil` = localized
// dimming colour + its maximum alpha, `halo` = soft text-shadow colour, `paper` / `paperInk` = Notes.
const PALETTE = {
  day: { ink: [242, 238, 230], inkDark: [30, 36, 39], accent: [158, 211, 200], accentDark: [47, 127, 122], veil: [12, 16, 18], veilA: 0.40, halo: [8, 13, 15], paper: [238, 232, 220], paperInk: [34, 38, 42] },
  golden: { ink: [247, 235, 221], inkDark: [42, 33, 28], accent: [240, 168, 112], accentDark: [150, 86, 40], veil: [26, 18, 16], veilA: 0.38, halo: [22, 12, 8], paper: [236, 228, 214], paperInk: [40, 34, 30] },
  dark: { ink: [220, 227, 238], inkDark: [27, 34, 48], accent: [169, 190, 221], accentDark: [62, 86, 117], veil: [5, 9, 16], veilA: 0.48, halo: [2, 5, 11], paper: [217, 210, 196], paperInk: [31, 35, 40] },
};
const EMBER = [231, 161, 95];

const mix3 = (a, b, c, w) => a.map((_, i) => a[i] * w[0] + b[i] * w[1] + c[i] * w[2]);
const lerp3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (c) => `${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}`;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** linear 0..1 → sRGB 0..255 */
const toSrgb = (l) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

/** Blend the palette from the lighting weights. Works with lighting absent (golden hour, v7). */
export function toneOf(env) {
  let d = Number.isFinite(env && env.day) ? env.day : 0;
  let g = Number.isFinite(env && env.sunset) ? env.sunset : 1;
  let n = Number.isFinite(env && env.night) ? env.night : 0;
  const sum = d + g + n || 1;
  d /= sum; g /= sum; n /= sum;
  const w = [d, g, n];
  const P = PALETTE;
  const t = {};
  for (const k of ['ink', 'inkDark', 'accent', 'accentDark', 'veil', 'halo', 'paper', 'paperInk']) t[k] = mix3(P.day[k], P.golden[k], P.dark[k], w);
  t.veilA = P.day.veilA * d + P.golden.veilA * g + P.dark.veilA * n;
  // The accent leans ~20 % toward the key light (sun / moon), so it always belongs to the hour.
  const kc = env && env.keyColor;
  if (kc && Number.isFinite(kc.r)) {
    const key = [toSrgb(kc.r), toSrgb(kc.g), toSrgb(kc.b)].map((v) => Math.min(255, Math.max(0, v)));
    const peak = Math.max(...key) || 1;
    const norm = key.map((v) => (v / peak) * 240);
    t.accent = lerp3(t.accent, norm, 0.2);
  }
  t.ember = lerp3(t.accent, EMBER, n);
  t.day = d; t.golden = g; t.night = n;
  // Text set on the sky / the shore: dark ink on the pale day sky (raw clocks only), light ink at golden
  // hour, blue hour and dawn. A narrow smoothstep keeps the mid-grey crossover brief during transitions.
  t.skyDark = smooth(0.42, 0.62, d);
  t.skyInk = lerp3(t.ink, t.inkDark, t.skyDark);
  t.skyHalo = lerp3(t.halo, [236, 242, 246], t.skyDark);
  t.skyAccent = lerp3(t.accent, t.accentDark, t.skyDark);
  // The horizon band (lowest sky + far sea) stays bright through golden hour: dark ink until it darkens.
  // Blue hour (v8) has no warm glow there, only a slightly lighter cool blue: light ink.
  t.hzDark = env && env.phase === 'blue' ? 0 : 1 - smooth(0.3, 0.6, n);
  t.hzInk = lerp3(t.ink, lerp3(t.inkDark, [34, 30, 34], g), t.hzDark);
  t.hzHalo = lerp3(t.halo, lerp3([238, 242, 244], [246, 228, 214], g), t.hzDark);
  // The open sky above the horizon (Projects' showcase) is pale by day, at golden hour and at dawn
  // (sky ≥ 130 / 255 there): dark ink until it darkens, like the horizon band.
  t.hzAccent = lerp3(t.accent, lerp3(t.accentDark, t.inkDark, 0.4), t.hzDark);   // deepened: AA on the sky
  return t;
}

export function applyTone(el, t) {
  if (!el || !t) return;
  const st = el.style;
  st.setProperty('--ink-rgb', rgb(t.ink));
  st.setProperty('--ink-dark-rgb', rgb(t.inkDark));
  st.setProperty('--accent-rgb', rgb(t.accent));
  st.setProperty('--accent-dark-rgb', rgb(t.accentDark));
  st.setProperty('--ember-rgb', rgb(t.ember));
  st.setProperty('--veil-rgb', rgb(t.veil));
  st.setProperty('--veil-a', t.veilA.toFixed(3));
  st.setProperty('--halo-rgb', rgb(t.halo));
  st.setProperty('--paper-rgb', rgb(t.paper));
  st.setProperty('--paper-ink-rgb', rgb(t.paperInk));
  st.setProperty('--sky-ink-rgb', rgb(t.skyInk));
  st.setProperty('--sky-halo-rgb', rgb(t.skyHalo));
  st.setProperty('--sky-dark', t.skyDark.toFixed(3));
  st.setProperty('--sky-accent-rgb', rgb(t.skyAccent));
  st.setProperty('--hz-ink-rgb', rgb(t.hzInk));
  st.setProperty('--hz-halo-rgb', rgb(t.hzHalo));
  st.setProperty('--hz-dark', t.hzDark.toFixed(3));
  st.setProperty('--hz-accent-rgb', rgb(t.hzAccent));
  st.setProperty('--dark', t.night.toFixed(3));
  st.setProperty('--golden', t.golden.toFixed(3));
}

// ---------------------------------------------------------------- scene projection
/**
 * Place things on the one fixed view, in CSS pixels of the window.
 *   point(p)   world → window through env.camera (its projection already carries the aspect
 *              policy's lens shift, and spans the whole window even when pillarboxed).
 *   ref(sx,sy) the reference 16:9 frame (where the art direction and these sections' zones are
 *              measured) → window, through env.view.refRect: the pose never changes, only the
 *              projection, so the mapping is a plain scale + offset. Without a camera module the
 *              reference frame is the window.
 *   frame()    the visible picture (env.view.frame; the pillarbox bars excluded).
 *   object(id) the screen box of a storytelling object ('telescope' | 'sketchbook' | 'campfire'),
 *              from its hotspot proxy (env.hotspots) or, before props exists, layout.STORY.
 * Without a camera (fallback / tests) `point` returns ok:false and horizonY() uses the
 * art-directed value from layout.VIEW.
 */
export function makeProjector(env, layout) {
  const THREE = env && env.THREE;
  const cam = () => env && env.camera;
  const vw = () => (env && env.view) || null;
  const VIEW = (layout && layout.VIEW) || { horizonY: 0.575 };
  const v = THREE ? new THREE.Vector3() : null;
  const ready = () => { const c = cam(); return !!(c && v && c.matrixWorld && c.projectionMatrix); };
  function point(p) {
    if (!ready()) return { x: 0, y: 0, ok: false };
    const c = cam();
    c.updateMatrixWorld();
    v.set(p[0], p[1], p[2]).project(c);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, ok: v.z < 1 && v.z > -1 };
  }
  function ref(sx, sy) {
    const r = vw() && vw().refRect;
    if (r && Number.isFinite(r.w) && r.w > 0) return { x: (r.x + sx * r.w) * innerWidth, y: (r.y + sy * r.h) * innerHeight };
    return { x: sx * innerWidth, y: sy * innerHeight };
  }
  function frame() {
    const f = vw() && vw().frame;
    const W = innerWidth, H = innerHeight;
    if (f && Number.isFinite(f.x0)) return { left: f.x0 * W, top: f.y0 * H, right: f.x1 * W, bottom: f.y1 * H };
    return { left: 0, top: 0, right: W, bottom: H };
  }
  // Fallback object boxes (tripod foot / book / fire on the ground + a rough size, metres).
  const FALLBACK = { telescope: [0, 0.9, 0, 0.7, 0.95], sketchbook: [0, 0.1, 0, 0.6, 0.2], campfire: [0, 0.4, 0, 0.6, 0.45] };
  function object(id) {
    if (!ready()) return null;
    const corners = [];
    const hs = (env && Array.isArray(env.hotspots) ? env.hotspots : []).find((x) => x && x.id === id);
    if (hs && hs.proxy && hs.proxy.geometry) {
      const g = hs.proxy.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      hs.proxy.updateMatrixWorld();
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const w = new THREE.Vector3(x, y, z).applyMatrix4(hs.proxy.matrixWorld);
        corners.push([w.x, w.y, w.z]);
      }
    } else {
      const s = layout && layout.STORY && layout.STORY[id];
      const at = s ? s.at : id === 'campfire' && layout && layout.CAMPFIRE ? layout.CAMPFIRE.at : null;
      const f = FALLBACK[id];
      if (!at || !f || !(at[1] > 0)) return null;      // on-the-ground objects need env.heightAt: skip
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) corners.push([at[0] + sx * f[3], at[1] + f[1] + sy * f[4], at[2] + sz * f[3]]);
    }
    const pts = corners.map(point).filter((p) => p.ok);
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }
  function horizonY() {
    const hv = vw() && vw().horizonY;
    if (Number.isFinite(hv)) return hv * innerHeight;
    if (!ready()) return (VIEW.horizonY || 0.575) * innerHeight;
    const c = cam();
    c.updateMatrixWorld();
    const f = new THREE.Vector3();
    c.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() < 1e-6) return (VIEW.horizonY || 0.575) * innerHeight;
    f.normalize().multiplyScalar(20000).add(c.position);
    const r = point([f.x, 0, f.z]);
    return r.ok ? r.y : (VIEW.horizonY || 0.575) * innerHeight;
  }
  /** Screen position of the sun / moon disc (env.keyDir points toward the light) and its elevation
   *  (keyDir.y): a low key light lays a bright glitter path on the water straight below it. */
  function key() {
    const k = env && env.keyDir;
    if (!ready() || !k || !Number.isFinite(k.x)) return null;
    const c = cam();
    const p = point([c.position.x + k.x * 5000, c.position.y + k.y * 5000, c.position.z + k.z * 5000]);
    return p.ok ? { x: p.x, y: p.y, elev: k.y } : null;
  }
  return { point, ref, frame, object, horizonY, key, ready };
}

// ---------------------------------------------------------------- what lies behind a rectangle
// The shell's luminance map of the fixed view (js/ui/backdrop.js reads assets/poster/lum.webp: the
// view's relative luminance at golden hour / blue hour / dawn, one channel each). One probe
// for every section, read on the CPU only when a section places itself or the hour moves — never in
// the render loop.
let probe = null, probeEnv = null, probeW = null, probeOut = null;
/** Relative luminance (0..1) of the view behind a window-px rect, read from the plane of the hour
 *  (backdrop.js lumWeights: env.gradeW's mix, else env.phase): { mean, p30, p85 } — or null
 *  until the map has loaded (callers keep their defaults). */
export function backdropLum(env, tone, r) {
  if (!env || !r || !(r.right > r.left) || !(r.bottom > r.top)) return null;
  if (!probe || probeEnv !== env) {
    try { probe = createBackdropProbe(env, { weights: () => probeW }); } catch { probe = null; return null; }
    probeEnv = env;
    probe.onSample((k, smp) => { if (k === 'sx') probeOut = smp; });
  }
  const rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.right - r.left, height: r.bottom - r.top };
  probeW = lumWeights(env);
  probeOut = null;
  probe.once('sx', rect);
  return probeOut;
}
export const backdropReady = () => !!(probe && probe.available());
/** WCAG relative luminance of an sRGB 0..255 triple. */
export function relLum(c) {
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
export const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The pool alpha (0 = none, may exceed 1 = unreachable) that gives `ink` AA (with a margin) over a
 *  backdrop sample, with a pool of colour poolRgb; a little extra because the blur softens it.
 *  Light ink on a dark pool: the brightest parts (p85) decide; dark ink on a light pool: the darkest (p30). */
export function poolAlpha(smp, ink, poolRgb) {
  let Li = relLum(ink);
  const Lp = relLum(poolRgb);
  // dark ink on a pale pool: thin serif strokes take on some of the pale halo around them (measured
  // on 1600×900 renders, v7: ink [42, 33, 28] reads as ~[80, 72, 66], ≈ 6 % of the way to the pale),
  // so aim the pool at the ink as it renders, not as specified
  if (Li < Lp) Li += (Lp - Li) * DARK_BLEED;
  let a;
  if (Li > Lp) {
    const Y = smp.p85, Yt = (Li + 0.05) / AA - 0.05;
    a = Y <= Yt ? 0 : (Y - Yt) / Math.max(1e-3, Y - Lp);
  } else {
    const Y = smp.p30, Yt = AA * (Li + 0.05) - 0.05;
    a = Y >= Yt ? 0 : (Yt - Y) / Math.max(1e-3, Lp - Y);
  }
  return Math.max(0, a * 1.2);
}

// ---------------------------------------------------------------- localized dimming (one canvas)
const VEIL_SCALE = 0.25;     // the veil is all soft gradients: a quarter-resolution canvas is plenty
const DARK_BLEED = 0.06;     // poolAlpha: how far thin dark strokes read toward their pale halo
const AA = 4.5 * 1.3;        // the contrast a pool tops a line up to: WCAG AA for body text, plus a
                             // margin for the coarse map (192 × 108; it under-read golden sand by ~15 %)
const POOL_STEPS = 4;        // adaptive pools are drawn in this many nested strength levels
const TONE_REDRAW_MS = 1500; // tone-driven repaints at most this often while the cycle runs
export const narrowView = () => innerWidth <= 900 || innerWidth <= innerHeight;

/** Translation an element's running entrance animations add (rise() moves text 4–14 px), so line
 *  boxes are measured where the text will settle, not where it is mid-animation. */
function animOffset(node, stop) {
  let dx = 0, dy = 0;
  for (let n = node; n && n !== stop; n = n.parentElement) {
    // entrance animations only: a CSS transition (a caption gliding to its new place) is where the
    // element IS, and its whole transform would otherwise be subtracted
    if (typeof n.getAnimations !== 'function' || !n.getAnimations().some((a) => !(typeof CSSTransition === 'function' && a instanceof CSSTransition))) continue;
    const m = getComputedStyle(n).transform;
    if (m && m !== 'none') { try { const M = new DOMMatrixReadOnly(m); dx += M.e; dy += M.f; } catch { /* ignore */ } }
  }
  return { dx, dy };
}

/**
 * The line boxes of el's visible text (window px, at their settled position), one per line: the
 * client rects of every text node merged when they share a line. Text inside [hidden], invisible
 * elements, SVG or a `.sx-nopool` subtree is skipped.
 */
export function lineRects(el) {
  if (!el || !el.isConnected) return [];
  const out = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const p = n.parentElement;
    if (!p || p.closest('[hidden], svg, .sx-nopool')) continue;
    if (typeof p.checkVisibility === 'function' && !p.checkVisibility({ visibilityProperty: true })) continue;
    const { dx, dy } = animOffset(p, el.parentElement);
    range.selectNodeContents(n);
    for (const q of range.getClientRects()) {
      if (q.width < 1 || q.height < 1) continue;
      out.push({ left: q.left - dx, top: q.top - dy, right: q.right - dx, bottom: q.bottom - dy });
    }
  }
  // merge fragments that share a line (vertical centres within half a line)
  out.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const r of out) {
    const c = (r.top + r.bottom) / 2;
    const l = lines.find((x) => Math.abs((x.top + x.bottom) / 2 - c) < (x.bottom - x.top) * 0.5 && r.left - x.right < 48 && x.left - r.right < 48);
    if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.top = Math.min(l.top, r.top); l.bottom = Math.max(l.bottom, r.bottom); }
    else lines.push({ ...r });
  }
  return lines;
}

let poolCanvas = null, maskCanvas = null;   // scratch canvases: one level's union / a shape's levels (shared: drawing is synchronous)

/**
 * One <canvas class="sx-veil"> holding every patch of shade a section needs, drawn at a quarter of
 * the viewport resolution and stretched (bilinear = soft for free): no stacked full-viewport
 * gradients, no masks, no slabs. Repainted only when the layout, the time of day, a scroll column
 * or a watched element changes (rAF-batched).
 *
 * shapes(W, H, tone) → list of shapes (CSS px; alpha relative to tone.veilA unless stated):
 *   { kind: 'lines', el, padX = 12, padY = 5, blur = 9, a, rgb?, alpha? }
 *        a soft pool hugging each line of el's text: the union of rounded line boxes, blurred
 *        once, so overlapping lines never double up. The difference map shows text-shaped shade.
 *        rgb + alpha (absolute) give a light pool under dark ink instead (the shore captions).
 *        ink: [r,g,b] — the text's colour: makes the pool ADAPTIVE (per line, only as strong as
 *        the backdrop needs for 4.5:1 against that ink, from backdropLum; none where it already
 *        reads). clip: {left, top, right, bottom} — pools never reach outside this box.
 * opts.watch: elements whose size changes (rows opening, fonts) trigger a repaint.
 * opts.narrow: 'even' — in a narrow / portrait window (the single-column reading layout) the
 * canvas is one even dim (veilA + 0.2) instead of per-line pools; default keeps the shapes.
 */
export function createVeil(kit, shapes, opts = {}) {
  const canvas = h('canvas', { class: 'sx-veil', 'aria-hidden': 'true' });
  const ctx = canvas.getContext('2d');
  let raf = 0;
  function draw() {
    raf = 0;
    if (!ctx || (kit.el && !kit.el.isConnected)) return;    // the section has closed
    const W = innerWidth, H = innerHeight, t = kit.tone;
    const cw = Math.max(1, Math.round(W * VEIL_SCALE)), ch = Math.max(1, Math.round(H * VEIL_SCALE));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    const veil = (a) => `rgba(${rgb(t.veil)}, ${Math.min(1, Math.max(0, a)).toFixed(3)})`;
    if (opts.narrow === 'even' && narrowView()) { ctx.fillStyle = veil(t.veilA + 0.2); ctx.fillRect(0, 0, W, H); return; }
    let list = [];
    try { list = shapes(W, H, t) || []; } catch (err) { console.error('[sections] veil', err); }
    for (const s of list) {
      if (!s || s.kind !== 'lines' || !s.el) continue;
      const A = Math.min(1, Number.isFinite(s.alpha) ? s.alpha : t.veilA * (s.a ?? 1));
      const rects = lineRects(s.el);
      if (!rects.length || A <= 0.005) continue;
      const poolRgb = s.rgb || t.veil;
      // Adaptive: each line gets only the shade its backdrop needs for AA (none where the ink
      // already reads), capped at A. Lines are binned into nested levels — level k is the union of
      // every line needing more than level k−1, composited so a line ends at exactly its level and
      // overlapping neighbours never darken beyond the stronger of the two.
      const need = s.ink ? rects.map((r) => poolNeed(r, s.ink, poolRgb, A, t)) : null;
      const levels = need ? Array.from({ length: POOL_STEPS }, (_, k) => (A * (k + 1)) / POOL_STEPS) : [A];
      const px = s.padX ?? 12, py = s.padY ?? 5;
      const clip = s.clip || null;
      // The levels are composited UNBLURRED into one mask (each level's union at its increment),
      // then the mask is blurred onto the veil once: one filter pass per shape, whatever the levels.
      if (!poolCanvas) { poolCanvas = document.createElement('canvas'); maskCanvas = document.createElement('canvas'); }
      for (const c of [poolCanvas, maskCanvas]) if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      const pc = poolCanvas.getContext('2d'), mc = maskCanvas.getContext('2d');
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.globalAlpha = 1;
      mc.clearRect(0, 0, cw, ch);
      let prev = 0;
      for (const L of levels) {
        const group = rects.filter((_, i) => !need || need[i] > prev + 1e-3);
        if (!group.length) break;
        pc.setTransform(1, 0, 0, 1, 0, 0);
        pc.clearRect(0, 0, cw, ch);
        pc.setTransform(cw / W, 0, 0, ch / H, 0, 0);
        pc.save();
        if (clip) { pc.beginPath(); pc.rect(clip.left, clip.top, clip.right - clip.left, clip.bottom - clip.top); pc.clip(); }
        pc.fillStyle = `rgb(${rgb(poolRgb)})`;
        for (const r of group) {
          const x = r.left - px, y = r.top - py, w = r.right - r.left + 2 * px, hh = r.bottom - r.top + 2 * py;
          const rad = Math.min(hh / 2, w / 2);
          pc.beginPath();
          if (pc.roundRect) pc.roundRect(x, y, w, hh, rad); else pc.rect(x, y, w, hh);
          pc.fill();
        }
        pc.restore();
        mc.globalAlpha = (L - prev) / (1 - prev);       // prev + a·(1 − prev) = L
        mc.drawImage(poolCanvas, 0, 0);
        prev = L;
      }
      if (prev > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const blur = (s.blur ?? 9) * VEIL_SCALE;
        if ('filter' in ctx) { ctx.filter = `blur(${blur.toFixed(2)}px)`; ctx.drawImage(maskCanvas, 0, 0); }
        else {                       // no canvas filters: a few offset copies approximate the blur
          ctx.globalAlpha = 1 / 3;
          for (const [ox, oy] of [[0, 0], [blur, 0], [-blur, 0], [0, blur], [0, -blur]]) ctx.drawImage(maskCanvas, ox, oy);
        }
        ctx.restore();
      }
      if (need && !backdropReady()) waitForMap();
    }
  }
  /** The pool strength one line needs: 0 where `ink` already has AA against the view behind it,
   *  else the alpha that brings the backdrop to AA (a little extra: the blur softens the pool),
   *  at most A. Without the luminance map: A (the pool as designed). */
  function poolNeed(r, ink, poolRgb, A, t) {
    const smp = backdropLum(kit.env, t, r);
    return smp && !smp.rough ? Math.min(A, poolAlpha(smp, ink, poolRgb)) : A;
  }
  // The map loads once per page: repaint when it arrives (a few short retries, then give up).
  let mapTries = 0, mapTimer = 0;
  function waitForMap() {
    if (mapTimer || mapTries > 12) return;
    mapTries++;
    mapTimer = setTimeout(() => { mapTimer = 0; schedule(); }, 400);
  }
  kit.cleanup(() => clearTimeout(mapTimer));
  const schedule = () => { if (!raf) raf = requestAnimationFrame(draw); };
  kit.onLayout(draw);
  // The hour moves the pools' colour and strength only slowly: while the cycle runs, repaint for
  // the tone at most every TONE_REDRAW_MS (trailing), not on every re-tone tick.
  let toneAt = -Infinity, toneTimer = 0;
  kit.onTone(() => {
    const wait = TONE_REDRAW_MS - (performance.now() - toneAt);
    if (wait <= 0) { toneAt = performance.now(); schedule(); }
    else if (!toneTimer) toneTimer = setTimeout(() => { toneTimer = 0; toneAt = performance.now(); schedule(); }, wait);
  });
  // a scroll column moved its lines; content or fonts changed a watched block's size
  kit.listen(kit.el, 'scroll', schedule, { capture: true, passive: true });
  if (typeof ResizeObserver === 'function' && opts.watch && opts.watch.length) {
    const ro = new ResizeObserver(schedule);
    opts.watch.filter(Boolean).forEach((n) => ro.observe(n));
    kit.cleanup(() => ro.disconnect());
  }
  // once the entrance has settled (rise() offsets are compensated, but late layout is not)
  const settle = setTimeout(schedule, 1300);
  kit.cleanup(() => { clearTimeout(settle); clearTimeout(toneTimer); cancelAnimationFrame(raf); });
  return Object.assign(canvas, { redraw: schedule });
}

// =====================================================================================
//  v6 SYSTEM PRIMITIVES — "The horizon is the page". One model for every section:
//  where the horizon / an object is, how a block enters and leaves, which ink it wears,
//  how it keeps off the sun's / moon's glitter path, and what counts as content for the
//  outside-click dismissal (router.js) and the animals' UI zones (env.ui, ui.js).
// =====================================================================================

// ---------------------------------------------------------------- binding (index.js / ui.js)
let sys = { env: null, layout: null, projector: null };
const anchorCache = new Map();
let hzCache = null, sysOff = [], winListening = false;
const invalidate = () => { anchorCache.clear(); hzCache = null; };
/** Bind the primitives below to the app's env + layout (called by sections/index.js on every render
 *  and by ui.js at start; cheap when nothing changed). Projections are cached until the next resize /
 *  'view:changed' — the camera never moves, so anchors are projected once per resize. */
export function bindEnv(env, layout, { warm = true } = {}) {
  if (!env) return;
  if (sys.env === env && (!layout || sys.layout === layout)) return;
  sysOff.forEach((off) => { try { off(); } catch { /* ignore */ } });
  sysOff = [];
  const lay = layout || sys.layout;
  sys = { env, layout: lay, projector: makeProjector(env, lay) };
  motionEnv = env;
  invalidate();
  if (typeof env.on === 'function') for (const ev of ['resize', 'view:changed']) { const off = env.on(ev, invalidate); if (typeof off === 'function') sysOff.push(off); }
  if (!winListening) { winListening = true; addEventListener('resize', invalidate, { passive: true }); }
  // start loading the backdrop's luminance map now, so the first inkFor() of a section has it
  // (not on the page version: phones and fallbacks draw no scene, so nothing reads the map)
  if (warm) { try { backdropLum(env, null, { left: 0, top: 0, right: 1, bottom: 1 }); } catch { /* no map: phase defaults */ } }
}

// ---------------------------------------------------------------- the view: horizon + anchors
/** The sea horizon's y in window px (the line every section composes against). */
export function horizonY() {
  if (hzCache == null || !Number.isFinite(hzCache)) {
    const v = sys.env && sys.env.view;
    hzCache = sys.projector ? sys.projector.horizonY()
      : (v && Number.isFinite(v.horizonY) ? v.horizonY : (sys.layout && sys.layout.VIEW && sys.layout.VIEW.horizonY) || 0.575) * innerHeight;
  }
  return hzCache;
}
/** World point [x, y, z] → window px { x, y, ok } through the one fixed camera. */
export const project = (p) => (sys.projector ? sys.projector.point(p) : { x: 0, y: 0, ok: false });
/** A storytelling object's screen box ('telescope' | 'sketchbook' | 'campfire') with its centre
 *  { left, top, right, bottom, x, y } — projected once per resize — or null (not in the scene yet). */
export function anchor(id) {
  if (anchorCache.has(id)) return anchorCache.get(id);
  const b = sys.projector ? sys.projector.object(id) : null;
  if (!b) return null;                                   // not cached: props may still be loading
  const a = { ...b, x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
  anchorCache.set(id, a);
  return a;
}
/** The visible picture (pillarbox-aware) in window px. */
export const frameRect = () => (sys.projector ? sys.projector.frame() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight });

// ---------------------------------------------------------------- motion
/** Exit easing (entrances use EASE). Same as --ease-in in styles.css. */
export const EASE_OUT = 'cubic-bezier(.5,0,.75,.2)';
/** The spatial gestures' easing (iris, radial, lift, FLIP, the book morph): a gentle start and a long
 *  settle, so the move itself is seen. EASE front-loads too much for these (≈ 75 % of the travel in the
 *  first quarter: a 700 ms reveal read as a snap). Same as --ease-gesture in styles.css. */
export const EASE_GESTURE = 'cubic-bezier(.33,0,.12,1)';
/** The house timings (ms). Reduced motion / 'Still' turns every gesture into a STILL fade.
 *  dismiss / dismissStagger: the way out of a section to the cove (router.js; content blocks fade and
 *  sink 6 px toward the horizon, the furthest first). */
export const MOTION = {
  // (owner 2026-12-03: "the transition into arts and overview can feel a bit too fast … more comfortable for the
  // eyes": every house timing about 1.35x, the crossfade and the way out a little more)
  reveal: 760, stagger: 64, fade: 480, lift: 10,          // the horizon reveal (EASE)
  out: 320, switchIn: 180,                                // section → section crossfade
  dismiss: 380, dismissStagger: 28,                       // section → cove (EASE_OUT)
  iris: 640, radial: 760, liftObj: 640, flip: 520, painting: 520,   // gestures (EASE_GESTURE)
  still: 160,
  ease: { text: EASE, gesture: EASE_GESTURE, out: EASE_OUT },
};
let entranceDelay = 0;
/** sections/index.js: while a section is being built after another one was open, its entrance starts
 *  MOTION.switchIn ms late (the outgoing one is still fading); reveal() adds this delay. */
export const setEntranceDelay = (ms) => { entranceDelay = Math.max(0, +ms || 0); };
const listOf = (x) => (!x ? [] : x instanceof Element ? [x] : [...x].filter((e) => e instanceof Element));
const finished = (anims) => Promise.all(anims.filter(Boolean).map((a) => a.finished.catch(() => null))).then(() => undefined);
function anim(el, frames, opts) {
  if (!el || typeof el.animate !== 'function') return null;
  try { return el.animate(frames, opts); } catch { return null; }
}
/** A transform-only animation ADDED to the element's own transform (blocks placed with a transform
 *  keep their place). Kept apart from opacity, which must replace (opacity 'add' would stay at 1). */
const move = (el, [a, b], opts) => anim(el, [{ transform: a }, { transform: b }], { ...opts, composite: 'add' });

/**
 * The entrance gestures. `els`: an element or a list (staggered in the given = reading order).
 *   from 'horizon' (default)  the signature: a block above the horizon unclips upward from its
 *                             bottom edge, a block below unclips downward from its top edge, moving
 *                             10 px toward its place (560 ms, opacity over the first 360 ms, 50 ms stagger)
 *   from 'iris'               a crisp circle opening from `origin` {x, y} (window px; e.g. the telescope
 *                             eyepiece's projected point), 640 ms
 *   from 'lift'               from the projected rect `origin` {left, top, right, bottom} (the
 *                             sketchbook) to the element's place: translate + scale + rotateX
 *                             (`tilt`, default 60°) → its own transform, 640 ms
 *   from 'radial'             a soft circle from `origin` {x, y} (the campfire): clip + fade, 760 ms
 * The horizon reveal uses EASE; the three object gestures use EASE_GESTURE (the travel is seen).
 * Options: delay (ms, + the switch delay), stagger, dur. Transforms are ADDED to the element's own
 * (composite: 'add'), so blocks placed with a transform keep their place. Only opacity / transform /
 * clip-path animate. Reduced motion or Still: a 160 ms fade, no stagger travel.
 * Returns a Promise that resolves when every block has arrived.
 */
export function reveal(els, { from = 'horizon', origin = null, delay = 0, stagger = MOTION.stagger, dur = 0, tilt = 60 } = {}) {
  const list = listOf(els);
  const base = Math.max(0, delay) + entranceDelay;
  if (!list.length) return Promise.resolve();
  if (reducedMotion()) {
    return finished(list.map((el, i) => anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.still, delay: base + Math.min(i, 4) * 20, easing: 'linear', fill: 'backwards' })));
  }
  const hz = horizonY();
  const out = list.map((el, i) => {
    const at = base + i * stagger;
    const r = el.getBoundingClientRect();
    if (from === 'iris' || from === 'radial') {
      const o = origin || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const ox = o.x - r.left, oy = o.y - r.top;
      const R = Math.ceil(Math.max(Math.hypot(ox, oy), Math.hypot(r.width - ox, oy), Math.hypot(ox, r.height - oy), Math.hypot(r.width - ox, r.height - oy))) + 24;
      const d = dur || (from === 'iris' ? MOTION.iris : MOTION.radial);
      const frames = from === 'iris'
        ? [{ clipPath: `circle(0px at ${ox}px ${oy}px)` }, { clipPath: `circle(${R}px at ${ox}px ${oy}px)` }]
        : [{ clipPath: `circle(0px at ${ox}px ${oy}px)`, opacity: 0 }, { opacity: 1, offset: 0.55 }, { clipPath: `circle(${R}px at ${ox}px ${oy}px)`, opacity: 1 }];
      return anim(el, frames, { duration: d, delay: at, easing: EASE_GESTURE, fill: 'backwards' });
    }
    if (from === 'lift' && origin) {
      const fw = Math.max(1, origin.right - origin.left), fh = Math.max(1, origin.bottom - origin.top);
      const sx = fw / Math.max(1, r.width), sy = fh / Math.max(1, r.height);
      const s = Math.max(0.04, Math.min(1, (sx + sy) / 2));
      const dx = (origin.left + fw / 2) - (r.left + r.width / 2), dy = (origin.top + fh / 2) - (r.top + r.height / 2);
      const o = { duration: dur || MOTION.liftObj, delay: at, easing: EASE_GESTURE, fill: 'backwards' };
      return [
        move(el, [`perspective(1400px) translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(3)}) rotateX(${tilt}deg)`, 'perspective(1400px) translate(0px, 0px) scale(1) rotateX(0deg)'], o),
        anim(el, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1 }], o),
      ];
    }
    // 'horizon': grow away from the line, from the edge nearest to it
    const above = (r.top + r.bottom) / 2 < hz;
    const P = 24;   // halos and descenders stay visible during the unclip
    const clip0 = above ? `inset(calc(100% + ${P}px) -${P}px -${P}px -${P}px)` : `inset(-${P}px -${P}px calc(100% + ${P}px) -${P}px)`;
    const d = dur || MOTION.reveal;
    const o = { duration: d, delay: at, easing: EASE, fill: 'backwards' };
    return [
      anim(el, [{ clipPath: clip0, opacity: 0 }, { opacity: 1, offset: MOTION.fade / d }, { clipPath: `inset(-${P}px)`, opacity: 1 }], o),
      move(el, [`translateY(${above ? MOTION.lift : -MOTION.lift}px)`, 'translateY(0px)'], o),
    ];
  });
  return finished(out.flat());
}

/** The exit: fading and moving 6 px toward the horizon (EASE_OUT: the block holds, then goes), `dur`
 *  each (default 220 ms), the i-th block `stagger` ms after the first (in the given order). Leaves the
 *  blocks hidden (fill forwards) — callers remove them after the Promise resolves. Reduced motion /
 *  Still: a 160 ms fade, no stagger. */
export function dismissAnim(els, { dur = MOTION.out, stagger = 0 } = {}) {
  const list = listOf(els);
  if (!list.length) return Promise.resolve();
  if (reducedMotion()) return finished(list.map((el) => anim(el, [{ opacity: 1 }, { opacity: 0 }], { duration: MOTION.still, easing: 'linear', fill: 'forwards' })));
  const hz = horizonY();
  return finished(list.map((el, i) => {
    const r = el.getBoundingClientRect();
    const toward = (r.top + r.bottom) / 2 < hz ? 6 : -6;
    const o = { duration: dur, delay: i * Math.max(0, stagger), easing: EASE_OUT, fill: 'both' };
    return [anim(el, [{ opacity: 1 }, { opacity: 0 }], o), move(el, ['translateY(0px)', `translateY(${toward}px)`], o)];
  }).flat());
}

/** FLIP, step 1: remember where elements are now. → Map(el → DOMRect) */
export const flipFirst = (els) => new Map(listOf(els).map((el) => [el, el.getBoundingClientRect()]));
/** FLIP, step 2 (after the DOM / layout changed): play each element from its old box to its new one
 *  (translate + scale, ADDED to its own transform; EASE_GESTURE, 520 ms). Elements that did not move
 *  are skipped. Reduced motion: no travel at all (the change is instant). → Promise */
export function flipPlay(first, { dur = MOTION.flip, easing = EASE_GESTURE, scale = true } = {}) {
  if (!first || reducedMotion()) return Promise.resolve();
  const anims = [];
  for (const [el, a] of first) {
    if (!el.isConnected) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const dx = a.left - b.left, dy = a.top - b.top;
    const sx = scale ? a.width / b.width : 1, sy = scale ? a.height / b.height : 1;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) continue;
    // the scale is about the box's top-left corner: translate(-origin) … translate(origin) keeps the
    // element's own transform-origin untouched
    const ox = b.width / 2, oy = b.height / 2;
    anims.push(move(el, [
      `translate(${(dx - ox * (1 - sx)).toFixed(1)}px, ${(dy - oy * (1 - sy)).toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
      'translate(0px, 0px) scale(1, 1)',
    ], { duration: dur, easing }));
  }
  return finished(anims);
}

// ---------------------------------------------------------------- ink (per block, from the backdrop)
// The light / dark ink candidates (sRGB) for the contrast test — the phase tables of styles.css §1.
const INK_LIGHT = [240, 236, 230], INK_DARK = [30, 32, 36];
/**
 * Which ink a block should wear over the live view behind `rect` (window px):
 *   → { ink: 'dark' | 'light', halo: CSS text-shadow (var(--halo-d) | var(--halo-l)), grad, contrast, lum }
 * Dark ink with a pale halo over bright ground, light ink with a veil halo in the blue hour — decided
 * per block from the backdrop probe (the darkest 30 % of the area for dark ink, the brightest 15 % for
 * light ink), so a block over dark rock by day still gets light ink. `size: 'large'` (display text)
 * also returns `grad`: the strength (0.30–0.46) of the static radial grad behind it; body text gets 0
 * (its halo carries it). Without the luminance map: the phase's default ink.
 */
export function inkFor(rect, { size = 'body' } = {}) {
  const env = sys.env || motionEnv;
  const tone = toneOf(env);
  // dawn and the blue hour (darkness weight ≥ 0.65) wear light ink; so does golden hour since v7 (its
  // sky is a deep mid-tone: amber, coral, violet). Dark ink is then only for what is clearly bright
  // (the sun's glow, its road). Light ink is also the robust one on a mid-tone: thin dark serif
  // strokes render well above their nominal colour (halo bleed), a ratio that suffers most near black.
  const dim = tone.night > 0.5 || tone.golden > 0.5;
  const prefer = dim ? 'light' : 'dark';
  const smp = rect ? backdropLum(env, tone, rect) : null;
  let ink = prefer, c = null;
  if (smp) {
    const cd = contrast(relLum(INK_DARK), smp.p30), cl = contrast(relLum(INK_LIGHT), smp.p85);
    // hysteresis toward the phase's ink: switch only when the other one reads clearly better (at
    // golden hour much better: on its mixed violet / coral sky light ink with its veil halo and pools
    // holds up where thin dark strokes do not, measured v7)
    const gain = tone.golden > 0.5 ? 1.6 : 1.25;
    ink = prefer === 'dark' ? (cl > cd * gain ? 'light' : 'dark') : (cd > cl * gain ? 'dark' : 'light');
    c = ink === 'dark' ? cd : cl;
  }
  let grad = 0;
  if (size === 'large') {
    const short = c == null ? 0.5 : Math.min(1, Math.max(0, (7 - c) / 5));      // how far from ~7:1
    grad = +(0.3 + 0.16 * short).toFixed(2);
  }
  return { ink, halo: ink === 'dark' ? 'var(--halo-d)' : 'var(--halo-l)', grad, contrast: c, lum: smp };
}
/** Apply inkFor() to an element: data-ink="dark|light" (+ class u-ink: colour and halo from styles.css,
 *  which crossfade slowly), and --grad-a for a `.u-grad` radial grad behind large text. `rect` defaults
 *  to the element's own box. Returns the inkFor() result. */
export function applyInk(el, { rect = null, size = 'body' } = {}) {
  if (!el) return null;
  const r = rect || el.getBoundingClientRect();
  const res = inkFor({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, { size });
  el.classList.add('u-ink');
  if (el.dataset.ink !== res.ink) el.dataset.ink = res.ink;
  if (size === 'large') { el.classList.add('u-grad'); el.style.setProperty('--grad-a', String(res.grad)); }
  return res;
}

// ---------------------------------------------------------------- the light on the water
/** The sun's / moon's glitter path as a vertical band of the window: { x, x0, x1, top, kind } — from
 *  the light's projected disc (env.keyDir through the camera) down to the foreground — or null when
 *  the light is below the horizon or off screen (no path to avoid). Read-only: nothing of the sky is
 *  changed. Its half-width grows as the light gets lower (a low sun lays a broad, bright road). */
export function glitterBand() {
  const env = sys.env;
  const k = sys.projector ? sys.projector.key() : null;
  if (!env || !k || !(k.elev > -0.02)) return null;
  // dawn before sunrise (a dark blue hour): the moon is nearly gone and the sun still below the sea,
  // so the water carries no road to keep off
  if (env.phase === 'dawn' && !(env.sunDir && env.sunDir.y > -0.01)) return null;
  const W = innerWidth;
  if (k.x < -0.08 * W || k.x > 1.08 * W) return null;
  const low = 1 - Math.min(1, Math.max(0, k.elev / 0.45));
  const half = W * (0.045 + 0.05 * low) + 24;
  const kind = env.phase === 'blue' ? 'moon' : 'sun';
  return { x: k.x, x0: k.x - half, x1: k.x + half, top: Math.max(0, Math.min(k.y, horizonY()) - 0.06 * innerHeight), kind };
}
/**
 * How far (dx, window px) to move a block so it keeps off the glitter path: 0 when it is clear
 * (or there is no path). The block moves to the nearer side that keeps it inside `bounds`
 * (default: the visible picture minus the gutter); when neither side fits, toward the roomier one.
 * Sections call it on open and at phase boundaries only (never while the block is being read), and
 * crossfade to the new place (see horizon.js horizonStage().crossfade).
 */
export function placeAvoidingGlitter(rect, { margin = 28, bounds = null, band = glitterBand() } = {}) {
  if (!rect || !band) return 0;
  if (rect.bottom < band.top) return 0;                 // high in the sky above the disc: clear
  if (rect.right <= band.x0 - margin || rect.left >= band.x1 + margin) return 0;
  const f = bounds || (() => { const fr = frameRect(), g = Math.max(28, Math.min(68, innerWidth * 0.036)); return { left: fr.left + g, right: fr.right - g }; })();
  const toRight = band.x1 + margin - rect.left, toLeft = band.x0 - margin - rect.right;
  const okR = rect.right + toRight <= f.right, okL = rect.left + toLeft >= f.left;
  if (okR && okL) return Math.abs(toRight) <= Math.abs(toLeft) ? toRight : toLeft;
  if (okR) return toRight;
  if (okL) return toLeft;
  const roomR = f.right - band.x1, roomL = band.x0 - f.left;
  return roomR >= roomL ? Math.max(0, f.right - rect.right) : Math.min(0, f.left - rect.left);
}

// ---------------------------------------------------------------- content (dismissal + UI zones)
// Every block a visitor reads or uses registers here. The shell's outside-click dismissal
// (router.js) treats a press within any registered box + 12 px as content; ui.js publishes the
// boxes as env.ui.zones (the animals keep out of them). Elements marked with registerSurface() are
// full-screen backdrops that belong to a section but count as OUTSIDE (the Art wall's empty dark,
// the dark around a painting): a press on them, not on content inside them, goes up one level.
const contentSet = new Set();
const contentFns = new Set();
let contentRaf = 0;
function contentChanged() {
  if (contentRaf) return;
  contentRaf = requestAnimationFrame(() => { contentRaf = 0; contentFns.forEach((fn) => { try { fn(); } catch (err) { console.error('[ui] content listener', err); } }); });
}
/** Register a content block (pad: the dismissal margin, default 12 px). → unregister() */
export function registerContent(el, { pad = 12 } = {}) {
  if (!el) return () => {};
  const rec = { el, pad };
  contentSet.add(rec);
  el.setAttribute('data-content', '');
  contentChanged();
  return () => { if (contentSet.delete(rec)) { if (![...contentSet].some((r) => r.el === el)) el.removeAttribute('data-content'); contentChanged(); } };
}
/** Mark a section-owned full-screen element as outside (see above). → unmark() */
export function registerSurface(el) {
  if (!el) return () => {};
  el.setAttribute('data-dismiss', '');
  return () => el.removeAttribute('data-dismiss');
}
/** The registered content boxes inside `within` (default: anywhere), padded: [{left, top, right, bottom, el}] */
export function contentRects(within = null, { padded = true } = {}) {
  const out = [];
  for (const rec of contentSet) {
    const el = rec.el;
    if (!el.isConnected) { contentSet.delete(rec); continue; }
    if (within && !within.contains(el)) continue;
    if (el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const p = padded ? rec.pad : 0;
    out.push({ left: r.left - p, top: r.top - p, right: r.right + p, bottom: r.bottom + p, el });
  }
  return out;
}
/** fn() after content was registered / unregistered (rAF-batched). → unsubscribe */
export function onContentChange(fn) { contentFns.add(fn); return () => contentFns.delete(fn); }
/** A section's own blocks moved (re-placed after a phase change, a sub-view opened…): the shell
 *  re-measures the UI zones and its dismissal boxes. */
export const contentMoved = () => contentChanged();

// ---------------------------------------------------------------- the cursor cue
// After the pointer rests on bare landscape for 350 ms the shell writes where a click goes, in
// italic beside the arrow ("Back to the cove"). Sections may name their own destination while the
// pointer is over one of their surfaces — cue('Next') over a painting's right half — and hand it
// back with cue(null). Never on touch.
let cueEl = null, cueTextEl = null, cueOwn = null, cueShown = false, cueInkAt = 0;
const cuePtr = { x: -1e4, y: -1e4, touch: false };
let cuePtrListening = false;
function ensureCue() {
  if (cueEl) return cueEl;
  cueTextEl = h('span', { class: 'ui-cue-text' });
  cueEl = h('div', { class: 'ui-cue', 'aria-hidden': 'true' }, h('span', { class: 'ui-cue-dash' }), cueTextEl);
  (document.getElementById('ui-root') || document.body).append(cueEl);
  return cueEl;
}
function trackCuePointer() {
  if (cuePtrListening) return;
  cuePtrListening = true;
  addEventListener('pointermove', (e) => { cuePtr.x = e.clientX; cuePtr.y = e.clientY; cuePtr.touch = e.pointerType === 'touch'; if (cueShown) cueMove(e.clientX, e.clientY); }, { passive: true, capture: true });
}
/** Section API: name the destination of a click at the pointer ('Next', 'Back to the wall'…), or
 *  null to hand the cue back to the shell. Shows at once (the pointer is already on the surface). */
export function cue(text) {
  trackCuePointer();
  cueOwn = text ? String(text) : null;
  if (cueOwn && !cuePtr.touch) cueShow(cuePtr.x, cuePtr.y, cueOwn);
  else if (!cueOwn) cueHide();
}
/** The section's own cue text while it has one (router.js gives it priority). */
export const cueOverride = () => cueOwn;
/** Shell: show `text` beside the pointer at (x, y). */
export function cueShow(x, y, text) {
  trackCuePointer();
  const el = ensureCue();
  if (cueTextEl.textContent !== text) cueTextEl.textContent = text;
  cueMove(x, y);
  // ink from what lies under the words (re-checked at most twice a second while it follows)
  const now = performance.now();
  if (!cueShown || now - cueInkAt > 500) {
    cueInkAt = now;
    const w = el.offsetWidth || 140;
    const res = inkFor({ left: x + 14, top: y + 6, right: x + 14 + w, bottom: y + 30 });
    el.dataset.ink = res.ink;
  }
  if (!cueShown) { cueShown = true; el.classList.add('is-on'); }
}
/** Follow the pointer. */
function cueMove(x, y) {
  if (!cueEl) return;
  const w = cueEl.offsetWidth || 140;
  const left = x + 16 + w > innerWidth - 8 ? x - 16 - w : x + 16;     // flip left near the right edge
  cueEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(y + 10)}px, 0)`;
}
/** Shell: hide the cue. */
export function cueHide() {
  if (!cueShown || !cueEl) return;
  cueShown = false;
  cueEl.classList.remove('is-on');
}
export const cueVisible = () => cueShown;

// ---------------------------------------------------------------- misc
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const prev = document.activeElement;
  const ta = h('textarea', { readonly: true, 'aria-hidden': 'true', style: { position: 'fixed', top: '-200px', left: '0', opacity: '0' } });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  if (prev && prev.focus) prev.focus({ preventScroll: true });
  return ok;
}
