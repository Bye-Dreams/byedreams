// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/experience.js — Experience: the constellation above the clouds (v11, Part O).
//  (BRIEF_V11 decision 4 + Part E.3 + Part O, owner reference 35 · its world js/worlds/experience.js ·
//  composition js/worlds/experience-sky.js · css/s-experience.css)
//
//  The world paints the night above a sea of clouds; this view draws the figure in it: one named STAR
//  per role (content.experience) on an organic asterism climbing from the lower left to the upper
//  right through quieter unnamed stars, a branch and a tail; Education (content.education) is the
//  star of a small figure apart in the upper left; a few loose stars. Labels: the role, the
//  organisation and the dates (Education: the school and its date), placed by a small solver beside
//  their star, off the other stars, labels and lines, above the clouds' bright crowns.
//
//  Hierarchy (Part O) and the sky (Part Q): the named stars are the heroes, real bright stars of this sky (a
//  crisp core, a short soft falloff, fine four-point diffraction spikes that scintillate slowly, each star its
//  own faint colour and rates); the unnamed and loose stars are small quiet points; the lines are trails of
//  star dust (fine grains on a faint hairline, cool high up and warmer toward the cloud tops), a little
//  brighter where they leave a named star; on hover a shimmer runs along the grains; each label is a
//  celestial annotation with a tiny hairline leader to its star.
//
//  The open star becomes a small animated black hole (owner 2026-11-23; js/ui/sections/blackhole.js): it grows
//  out of the star as the details open, stays while they are open, and collapses back into it on close.
//
//  Two states (Part O: "click in and go directly into the detailed section"), each a route so browser
//  Back / forward work:
//    Overview   #experience — the figure, untouched.
//    Hover      (pointer or keyboard focus) the star brightens, its own lines light, the rest of the
//               figure steps back a little.
//    Details    #experience/<role> (one click / Enter on a star or its label) — the chosen star
//               brightens while the figure eases left and the others recede; its figure's lines draw in
//               toward it; an editorial reading column rises in on the right with its text staggered
//               (Overview, Selected contributions, the role's selected work, Technologies only when the
//               résumé names them; the ← / → footer through the roles newest first and then Education;
//               a small ×). ~650 ms in all.
//  Out: a click anywhere outside the column (the sky, a star, a label), Esc, the × or browser Back —
//  the reverse: the column sinks out, the figure eases home and every star, label and line returns to
//  its resting state. The header name and "Back to the cove" still leave the world. In the overview an
//  empty-sky click does nothing (owner 2026-11-22). Keyboard: the named stars are buttons (Tab, ← / → /
//  ↑ / ↓ / Home / End move between them, Enter opens); in the column ← / → switch roles, Esc closes and
//  focus returns to the star. The old #experience/<role>/details links open the details too.
//  Effects stay tiny: hairlines, small warm points, opacity and transform. No halos, rings or flares.
//  Reduced motion: the states without travel (short fades). Narrow / portrait windows: a plain readable
//  column (role, organisation, dates, bullets).
// ─────────────────────────────────────────────────────────────────────────────
import { h, s, typeset, fmtRange, narrowView, reveal, reducedMotion, slugify, smoothWheel } from './shared.js';
import { chaptersOf, figureOf } from '../../worlds/experience-sky.js';
import { createBlackHole } from './blackhole.js';
import { createLife } from './experience-life.js';

const LABEL_GAP = 20;          // star centre → label edge (px at 900 tall): room for the leader
const LABEL_CLEAR = 14;        // px kept between labels, stars and lines
const LINE_GAP = 11;           // a line stops this far from a named star (px at 900 tall)
const DOT_GAP = 3.5;           // … and from an unnamed one
// where labels may stand (reference frame): under the header, above the clouds' bright crowns
const SKY = { x0: 0.035, x1: 0.965, y0: 0.10, y1: 0.615 };
const STARS_IN = 1300;         // ms: the stars come out once the world has risen into the night
const HIT = 16;                // the star button's half size (css .xs-star)
// Details: the figure eases left and a little smaller: x' = DX + K·x, y' = DY + K·y (ref frame)
const DETAIL_FIG = { k: 0.7, dx: 0.02, dy: 0.1 };
const COLUMN = { x0: 0.64, right: 0.035 };   // the reading column (reference-frame left edge, right margin as a share of the width)
// the entrance (ms): lines drawing in toward the star (a step per line from the far end, each draw),
// the column's text (start, stagger, each block); a role-to-role passage per line
const OPEN = { step: 38, draw: 300, textAt: 90, stagger: 32, text: 420, out: 240 };
const RUN = { pass: 260 };
const EASE_IN = 'cubic-bezier(.2, .7, .2, 1)';
// each named star's faint colour, as real bright stars differ: warm, cool, pale gold, blue-white, amber
const TINTS = ['255, 226, 196', '214, 226, 255', '255, 240, 214', '226, 234, 255', '255, 218, 186'];

export default function experience(kit, param) {
  const { el } = kit;
  const content = kit.data || {};
  const still = reducedMotion();
  if (still) el.classList.add('is-still');
  const chapters = chaptersOf(content);
  if (!chapters.length) return { coverage: 0 };
  const fig = figureOf(chapters);
  const places = fig.places;
  // Education's details list the Quant résumé's own skills (content.education.skills), never content.skills
  const skills = (content.education && content.education.skills) || [];
  const roles = chapters.filter((c) => c.kind === 'role');
  const order = [...roles].reverse();          // details numbering: newest first (35: "02 / 04")
  // prev / next in details: the roles newest first, then Education (so every details view has its footer)
  const cycle = [...order, ...chapters.filter((c) => c.kind === 'edu')];

  // ------------------------------------------------------------ text helpers (résumé fields only)
  const summaryOf = (ch) => (ch.kind === 'edu' ? ch.data.degree : ch.data.summary || (ch.data.bullets || [])[0] || '');
  const contributionsOf = (ch) => {
    const r = ch.data;
    if (ch.kind === 'edu') return r.details || [];
    if (r.contributions) return r.contributions;
    return r.summary ? r.bullets || [] : (r.bullets || []).slice(1);
  };
  const datesOf = (ch) => (ch.kind === 'edu' ? ch.data.end : fmtRange(ch.data.start, ch.data.end)) || '';
  const metaOf = (ch) => [datesOf(ch), ch.data.location].filter(Boolean).join(' · ');
  const titleOf = (ch) => (ch.kind === 'edu' ? ch.data.school : ch.data.role);
  // (the degree as the Quant résumé writes it: "Computer Science and Finance"; content's "+" is the phone page's)
  const orgOf = (ch) => (ch.kind === 'edu' ? String(ch.data.degree || '').replace(' + ', ' and ') : ch.data.org);
  const kickerOf = (ch) => (ch.kind === 'edu' ? 'Education' : ch.status === 'upcoming' ? 'Experience · Incoming' : 'Experience');

  // ------------------------------------------------------------ routes: #experience/<slug>
  const slugOf = new Map(), keyOfSlug = new Map();
  for (const ch of chapters) {
    let sl = slugify(ch.kind === 'edu' ? ch.data.school : ch.data.org) || ch.key;
    while (keyOfSlug.has(sl)) sl += '-2';
    slugOf.set(ch.key, sl); keyOfSlug.set(sl, ch.key);
  }
  // (#experience/<slug>/details, the earlier two-step address, opens the same details)
  const parseParam = (p) => {
    const m = /^([a-z0-9-]+)(\/details)?$/.exec(p || '');
    const key = m && keyOfSlug.get(m[1]);
    return key ? { key, legacy: !!m[2] } : null;
  };
  const paramOf = (key) => (key ? slugOf.get(key) : null);
  let routed = null;             // what the address bar says now (the view's own record)
  // keyboard or pointer: after closing, focus returns to the star only for the keyboard
  let lastKey = false;
  kit.listen(window, 'keydown', () => { lastKey = true; }, true);
  kit.listen(window, 'pointerdown', () => { lastKey = false; }, true);
  function go(key) {
    const p = paramOf(key);
    if (p === routed) return;
    if (!routed && key) kit.route(p);                       // overview → details: pushed (stacked)
    else if (key) kit.route(p, { replace: true });          // role → role (prev / next)
    else {
      // closing: our own entry is simply Back (browser Back keeps its meaning); a deep link is rewritten
      const st = history.state;
      if (st && st.stacked && st.section === 'experience' && st.param === routed) history.back();   // (its popstate finds the view already closed)
      else kit.route(null, { replace: true });
    }
    routed = p;
  }

  // ------------------------------------------------------------ the figure
  const catcher = h('div', { class: 'xs-catch', 'aria-hidden': 'true' });
  const svg = s('svg', { class: 'xs-lines', 'aria-hidden': 'true' });
  const defs = s('defs');                       // the per-segment gradients (rebuilt with the segments)
  // the star dust: one vertical gradient (cool high in the sky, warmer and a touch brighter toward the cloud
  // tops, as if catching their light) and a mask of the dust grains, so lit lines and the shimmer light grains
  const dustGrad = s('linearGradient', { id: 'xs-dust', gradientUnits: 'userSpaceOnUse', x1: '0', x2: '0' },
    s('stop', { offset: '0', 'stop-color': 'rgb(208, 220, 255)', 'stop-opacity': '0.62' }),
    s('stop', { offset: '0.62', 'stop-color': 'rgb(236, 226, 222)', 'stop-opacity': '0.72' }),
    s('stop', { offset: '1', 'stop-color': 'rgb(255, 210, 176)', 'stop-opacity': '0.95' }));
  const maskG = s('g');
  const dustMask = s('mask', { id: 'xs-dm', maskUnits: 'userSpaceOnUse', x: '0', y: '0' }, maskG);
  const defs2 = s('defs', null, dustGrad, dustMask);
  const baseG = s('g', { class: 'xs-base' }), dustG = s('g', { class: 'xs-dustg' }), nearG = s('g', { class: 'xs-near' });
  const litG = s('g', { class: 'xs-lit' }), runG = s('g', { class: 'xs-runs' });
  const grainG = s('g', { class: 'xs-grains', mask: 'url(#xs-dm)' }, litG, runG);
  svg.append(defs2, defs, baseG, dustG, nearG, grainG);
  const dots = h('div', { class: 'xs-dots', 'aria-hidden': 'true' });
  const minorDots = fig.minor.map((m, i) => h('span', { class: `xs-dot xs-dot--${['a', 'b', 'c'][i % 3]}`, dataset: { key: m.key } }));
  const looseDots = fig.loose.map((p, i) => h('span', { class: `xs-dot xs-dot--loose xs-dot--${['b', 'c', 'a'][i % 3]}` }));
  dots.append(...minorDots, ...looseDots);
  const nodes = new Map();       // key → { ch, node, btn, label, i, box }
  chapters.forEach((ch, i) => {
    const r = ch.data;
    const edu = ch.kind === 'edu';
    const label = h('span', { class: 'xs-label' },
      h('span', { class: 'xs-role' }, typeset(edu ? r.school : r.role)),
      edu ? null : h('span', { class: 'xs-org' }, typeset(r.org)),
      datesOf(ch) ? h('span', { class: 'xs-when' }, typeset(datesOf(ch))) : null);
    const btn = h('button', {
      type: 'button', class: 'xs-star', 'aria-expanded': 'false', 'aria-controls': 'xs-column',
      'aria-label': [edu ? null : r.role, edu ? r.school : r.org, datesOf(ch)].filter(Boolean).join(', '),
    }, h('span', { class: 'xs-point', 'aria-hidden': 'true' }, h('span', { class: 'xs-spikes' })), label);
    // a slow living pulse and a slower scintillation of the spikes, each star its own rates and phases, and its
    // own faint colour (css --tw / --tw-at / --sc / --sc-at / --tint)
    const node = h('div', { class: `xs-node xs-node--${ch.kind}`, dataset: { key: ch.key }, style: {
      '--tw': `${(4.8 + ((i * 1.37) % 2.6)).toFixed(2)}s`, '--tw-at': `${(-i * 1.9 - 0.7).toFixed(2)}s`,
      '--sc': `${(2.9 + ((i * 0.83) % 1.7)).toFixed(2)}s`, '--sc-at': `${(-i * 1.1 - 0.4).toFixed(2)}s`,
      '--tint': TINTS[i % TINTS.length] } }, btn);
    btn.addEventListener('click', (e) => onStar(ch.key, e.detail === 0));
    btn.addEventListener('pointerenter', () => setHot(ch.key));
    btn.addEventListener('pointerleave', () => setHot(null));
    btn.addEventListener('focus', () => setHot(ch.key));
    btn.addEventListener('blur', () => setHot(null));
    nodes.set(ch.key, { ch, node, btn, label, i, box: null });
  });
  // the open star becomes a small black hole (owner 2026-11-23; js/ui/sections/blackhole.js: its own small
  // WebGL2 canvas on the star, rendered only while it shows; null without WebGL2, and the star simply stays)
  const hole = narrowView() ? null : createBlackHole({ still });
  if (hole) window.__xsBlackHole = hole.stats;
  const group = h('div', { class: 'xs-stars', role: 'group', 'aria-label': 'Roles and education', tabindex: '-1' }, [...nodes.values()].map((n) => n.node));
  const figure = h('div', { class: 'xs-figure' }, svg, dots, group);

  // the details: an editorial column on the right (a scrolling body; the ← / → footer always in view)
  const column = h('aside', { class: 'xs-column', id: 'xs-column', 'aria-label': 'Role details', hidden: true });
  const shade = h('div', { class: 'xs-shade', 'aria-hidden': 'true' });
  const list = h('div', { class: 'xs-list' });                // narrow windows: the plain column
  el.append(shade, figure, catcher, column, list);
  for (const n of nodes.values()) { kit.content(n.btn, { pad: 6 }); kit.content(n.label, { pad: 6 }); }
  kit.content(column, { pad: 12 });

  kit.listen(group, 'keydown', (e) => {
    const btns = [...nodes.values()].map((n) => n.btn);
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') j = (i + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') j = (i - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = btns.length - 1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation();
    btns[j].focus();
  });
  // the catcher keeps sky clicks from the scene and the shell (the router never sees them). In the overview
  // an empty-sky click does nothing (owner 2026-11-22); with the details open it lies over the whole figure,
  // so any click outside the column closes them (Part O).
  kit.listen(catcher, 'pointerup', (e) => { e.stopPropagation(); });
  kit.listen(catcher, 'click', (e) => { e.stopPropagation(); if (mode === 'details') close(); });

  // ------------------------------------------------------------ state
  let mode = 'overview';        // 'overview' | 'details'
  let current = null;           // chapter key (details)
  let hot = null;
  function setHot(key) {
    if (mode === 'details') key = null;      // (the figure is quiet behind an open column)
    if (key === hot) return;
    hot = key;
    for (const [k, n] of nodes) n.node.classList.toggle('is-hot', k === key);
    el.classList.toggle('has-hot', !!key);
    markLines();
    if (key) { const at = shimmerFrom(key); if (life && at) life.answer(key, at); }
  }
  function onStar(key, fromKeys) {
    if (mode === 'details') { if (key !== current) { passTo(current, key); go(key); open(key, { focus: fromKeys ? 'title' : null }); } else close(); return; }
    go(key);
    open(key, { focus: fromKeys ? 'title' : null });
  }
  let shiftT = 0;
  function setMode(m) {
    if (m !== mode) { el.classList.add('is-shifting'); clearTimeout(shiftT); shiftT = setTimeout(() => el.classList.remove('is-shifting'), 760); }
    mode = m;
    if (m === 'details') setHot(null);
    el.classList.toggle('is-details', m === 'details');
    catcher.classList.toggle('is-over', m === 'details');
    kit.setCoverage(m === 'details' ? 0.42 : 0.3);
    for (const [k, n] of nodes) {
      const on = k === current && m === 'details';
      n.node.classList.toggle('is-open', on);
      n.btn.setAttribute('aria-expanded', String(on));
    }
    markLines();
    placeLabels();
    placeFigure();
  }

  // ------------------------------------------------------------ the lines as a graph
  let segs = [];                 // { a, b, d, el (lit path), near (gradient overlay | null) }
  const adj = new Map();         // key → [{ seg, to, fwd }]
  function buildGraph() {
    adj.clear();
    for (const sg of segs) {
      if (!adj.has(sg.a)) adj.set(sg.a, []);
      if (!adj.has(sg.b)) adj.set(sg.b, []);
      adj.get(sg.a).push({ seg: sg, to: sg.b, fwd: true });
      adj.get(sg.b).push({ seg: sg, to: sg.a, fwd: false });
    }
  }
  /** Breadth-first from a star: every segment of its figure with its depth and direction (outward). */
  function outward(key) {
    const seen = new Set([key]), done = new Set(), out = [];
    let front = [key], depth = 0;
    while (front.length) {
      const next = [];
      for (const k of front) for (const e of adj.get(k) || []) {
        if (done.has(e.seg)) continue;
        done.add(e.seg);
        out.push({ seg: e.seg, depth, fwd: e.fwd, to: e.to });
        if (!seen.has(e.to)) { seen.add(e.to); next.push(e.to); }
      }
      front = next; depth++;
    }
    return out;
  }
  /** The shortest run of segments from one star to another (null when they share no figure). */
  function route(a, b) {
    const prev = new Map([[a, null]]);
    const q = [a];
    while (q.length) {
      const k = q.shift();
      if (k === b) break;
      for (const e of adj.get(k) || []) if (!prev.has(e.to)) { prev.set(e.to, { k, e }); q.push(e.to); }
    }
    if (!prev.has(b)) return null;
    const path = [];
    for (let k = b; prev.get(k); k = prev.get(k).k) path.unshift(prev.get(k).e);
    return path;
  }
  // a gentle shimmer running along one segment, once: a soft head and a fainter tail, seen only through the
  // dust grains (the mask), so the grains light up one after another
  function comet(sg, fwd, delay, dur, strong = 1) {
    if (still || !sg.d) return;
    const mk = (cls, len) => {
      const p = s('path', { class: cls, d: sg.d, pathLength: '1' });
      p.style.strokeDasharray = `${len} 3`; p.style.setProperty('--a', String(strong));
      runG.append(p);
      return p;
    };
    const Lh = 0.16, Lt = 0.34;
    const tail = mk('xs-run xs-run--tail', Lt), head = mk('xs-run', Lh);
    const hs = fwd ? [Lh, -1] : [-1, Lh], ts = fwd ? [Lh + Lt, -1 + Lt] : [-1 - Lh, 0];
    const fade = (a, b) => [{ strokeDashoffset: a, opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.75 }, { strokeDashoffset: b, opacity: 0 }];
    const o = { duration: dur, delay, easing: 'cubic-bezier(.35,0,.25,1)', fill: 'both' };
    const a = head.animate(fade(hs[0], hs[1]), o), t = tail.animate(fade(ts[0], ts[1]), o);
    a.onfinish = a.oncancel = () => head.remove();
    t.onfinish = t.oncancel = () => tail.remove();
  }
  /** Hover: a shimmer travels out along the star's own lines, and on past an unnamed star. */
  // (2026-12-03, owner: "when I hover over one of them, the lighting shine is too uniform, I need a better like sending
  // of those waves of the lighting shines") the light leaves the star as WAVES: a front that travels the figure at one
  // speed (a long line takes longer than a short one), on past the stars it reaches, weakening with each; a second and
  // a third, fainter, follow it out. Returns when the front reaches each star (ms), for the life's answer.
  const WAVE = { speed: 0.36, depth: 4, echoes: [1, 0.5, 0.24], gap: 560, minMs: 420, maxMs: 1700 };
  const segLen = (sg) => { if (!sg.len) { try { sg.len = sg.el.getTotalLength(); } catch { sg.len = 120; } } return sg.len || 120; };
  let lastWave = { key: null, at: 0 };
  function shimmerFrom(key) {
    if (still) return null;
    const now = performance.now();
    if (lastWave.key === key && now - lastWave.at < 1400) return null;     // (a jittery hover does not stack waves)
    lastWave = { key, at: now };
    const arrive = new Map([[key, 0]]);
    const fired = new Set();
    const q = [{ node: key, t: 0, depth: 0, str: 1 }];
    while (q.length) {
      q.sort((x, y) => x.t - y.t);
      const c = q.shift();
      if (c.depth >= WAVE.depth) continue;
      for (const e of adj.get(c.node) || []) {
        if (fired.has(e.seg)) continue;
        fired.add(e.seg);
        const dur = Math.max(WAVE.minMs, Math.min(WAVE.maxMs, segLen(e.seg) / WAVE.speed));
        const t = c.t + Math.random() * 70;
        const str = c.str * (c.depth === 0 ? 1 : nodes.has(c.node) ? 0.6 : 0.78);
        WAVE.echoes.forEach((k, w) => {
          if (w && c.depth > 1) return;                 // the echoes stay near the star
          comet(e.seg, e.fwd, 30 + t + w * WAVE.gap, dur * (1 + w * 0.18), Math.min(1, str * k));
        });
        const tArr = t + dur * 0.78;
        if (!arrive.has(e.to) || arrive.get(e.to) > tArr) {
          arrive.set(e.to, tArr);
          q.push({ node: e.to, t: tArr, depth: c.depth + 1, str });
        }
      }
    }
    return arrive;
  }
  /** Details: the chosen star's figure lights, its lines drawing in from the far ends toward it. */
  function lightFigure(key, { draw = true } = {}) {
    for (const sg of segs) { sg.el.getAnimations().forEach((a) => a.cancel()); sg.el.classList.remove('is-on', 'is-by'); }
    if (!key) return;
    const all = outward(key);
    const maxD = all.reduce((m, o) => Math.max(m, o.depth), 0);
    for (const { seg, depth, fwd } of all) {
      seg.el.classList.add('is-on');
      if (depth === 0) seg.el.classList.add('is-by');
      if (still || !draw) continue;
      // toward the star: a segment leaving it outward (fwd) is drawn from its far end back to its start
      seg.el.animate([{ strokeDashoffset: fwd ? -1 : 1 }, { strokeDashoffset: 0 }],
        { duration: OPEN.draw, delay: 40 + (maxD - depth) * OPEN.step, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' });
    }
  }
  /** Role to role (details): the light travels along the figure from the old star to the new one. */
  function passTo(a, b) {
    if (still || !a || !b) return;
    const path = route(a, b);
    if (!path) return;
    path.forEach((e, i) => comet(e.seg, e.fwd, i * RUN.pass * 0.7, RUN.pass * 1.4));
  }
  function markLines() {
    const near = (k, a, b) => k && (k === a || k === b);
    for (const p of baseG.children) p.classList.toggle('is-hot', near(hot, p.dataset.a, p.dataset.b));
    for (const sg of segs) {
      const on = near(hot, sg.a, sg.b);
      sg.el.classList.toggle('is-hot', on);
      if (sg.near) sg.near.classList.toggle('is-hot', on);
      for (const d of sg.dust) d.classList.toggle('is-hot', on);
    }
  }

  // ------------------------------------------------------------ the details column
  function section(title, ...body) { return h('section', { class: 'xs-sec' }, h('h3', { class: 'xs-sec-title' }, title), ...body); }
  function fillColumn(ch) {
    const r = ch.data;
    const idx = ch.kind === 'role' ? order.indexOf(ch) : -1;
    const x = h('button', { type: 'button', class: 'xs-close', 'aria-label': 'Close details' }, h('span', { 'aria-hidden': 'true' }, '×'));
    x.addEventListener('click', () => close());
    const head = h('header', { class: 'xs-col-head' },
      h('p', { class: 'xs-kicker' }, idx >= 0 ? `Experience / ${String(idx + 1).padStart(2, '0')}` : kickerOf(ch)), x);
    const parts = [
      h('h2', { class: 'xs-col-title', tabindex: '-1' }, typeset(titleOf(ch))),
      h('p', { class: 'xs-col-org' }, typeset(orgOf(ch))),
      h('p', { class: 'xs-meta' }, typeset(metaOf(ch))),
      h('hr', { class: 'xs-rule' })];
    if (ch.kind === 'edu') {
      parts.push(section('Overview', ...(r.details || []).map((t) => h('p', null, typeset(t)))));
      if (skills.length) parts.push(section('Technical skills', h('dl', { class: 'xs-skills' }, skills.map((g) => h('div', null, h('dt', null, g.group), h('dd', null, g.items.join(' · ')))))));
    } else {
      parts.push(section('Overview', h('p', null, typeset(summaryOf(ch)))));
      const cons = contributionsOf(ch);
      if (cons.length) parts.push(section('Selected contributions', h('ul', { class: 'xs-points' }, cons.map((t) => h('li', null, typeset(t))))));
      const hls = r.highlights || [];
      if (hls.length) parts.push(section('Selected work', ...hls.map((hl) => h('div', { class: 'xs-work' }, h('h4', { class: 'xs-work-title' }, typeset(hl.title)), h('ul', { class: 'xs-points' }, (hl.bullets || []).map((t) => h('li', null, typeset(t))))))));
      if ((r.tech || []).length) parts.push(section('Technologies', h('p', { class: 'xs-tech' }, r.tech.map((t, i) => [i ? h('span', { class: 'xs-sep', 'aria-hidden': 'true' }, ' · ') : null, h('span', null, typeset(t))]).flat().filter(Boolean))));
    }
    let foot = null;
    const ci = cycle.indexOf(ch);
    if (ci >= 0 && cycle.length > 1) {
      const prev = cycle[(ci - 1 + cycle.length) % cycle.length], next = cycle[(ci + 1) % cycle.length];
      const nameOf = (c) => (c.kind === 'edu' ? `Education, ${c.data.school}` : `${c.data.role}, ${c.data.org}`);
      const bPrev = h('button', { type: 'button', class: 'xs-step', 'aria-label': `Previous: ${nameOf(prev)}` }, h('span', { 'aria-hidden': 'true' }, '←'));
      const bNext = h('button', { type: 'button', class: 'xs-step', 'aria-label': `Next: ${nameOf(next)}` }, h('span', { 'aria-hidden': 'true' }, '→'));
      bPrev.addEventListener('click', () => { passTo(ch.key, prev.key); go(prev.key); open(prev.key, { focus: 'prev' }); });
      bNext.addEventListener('click', () => { passTo(ch.key, next.key); go(next.key); open(next.key, { focus: 'next' }); });
      const count = idx >= 0 ? `${String(idx + 1).padStart(2, '0')} / ${String(order.length).padStart(2, '0')}` : 'Education';
      foot = h('footer', { class: 'xs-col-foot' }, h('span', { class: 'xs-count' }, count), h('span', { class: 'xs-steps' }, bPrev, bNext));
    }
    const body = h('div', { class: 'xs-col-body' }, parts);
    const scroll = h('div', { class: 'xs-col-scroll' }, body);
    smoothWheel(scroll);                       // (v11z, owner: "smoother") the column's wheel glides
    column.replaceChildren(...[head, scroll, foot].filter(Boolean));
    return { body, scroll, head, foot };
  }
  /** The column's text rises in, block by block (after the first eight, together). */
  function riseIn(blocks, at) {
    if (still) return reveal(blocks);
    const anims = blocks.map((b, i) => b.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0px)' }],
      { duration: OPEN.text, delay: at + Math.min(i, 8) * OPEN.stagger, easing: EASE_IN, fill: 'backwards' }));
    return Promise.all(anims.map((a) => a.finished.catch(() => {})));
  }
  function sinkOut(blocks) {
    const list_ = blocks.filter(Boolean);
    if (!list_.length) return Promise.resolve();
    const anims = list_.map((b) => b.animate([{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: `translateY(${still ? 0 : 8}px)` }],
      { duration: still ? 140 : OPEN.out * 0.7, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }));
    return Promise.all(anims.map((a) => a.finished.catch(() => {})));
  }
  let token = 0;                 // the latest open / close: an older one's late steps do nothing
  let colAnim = null;
  /** Open (or move to) the details: one sequence, about 650 ms. */
  function open(key, { focus = null } = {}) {
    if (!el.isConnected || !nodes.has(key)) return;
    const my = ++token;
    const wasOpen = mode === 'details' && !column.hidden;
    const was = current;
    current = key;
    setMode('details');
    if (hole && (was !== key || !wasOpen)) hole.show(nodes.get(key).node);
    if (was !== key || !wasOpen) lightFigure(key, { draw: !wasOpen });
    const show = () => {
      if (my !== token || !el.isConnected) return;
      if (colAnim) { colAnim.cancel(); colAnim = null; }
      column.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      const { body, scroll, head, foot } = fillColumn(nodes.get(key).ch);
      column.hidden = false;
      scroll.scrollTop = 0;
      placeColumn();
      if (!wasOpen && !still) {
        colAnim = column.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'translateY(0px)' }], { duration: 560, easing: EASE_IN, fill: 'backwards' });
      }
      const target = focus === 'prev' ? column.querySelector('.xs-step') : focus === 'next' ? column.querySelectorAll('.xs-step')[1] : focus === 'title' ? column.querySelector('.xs-col-title') : null;
      if (target) target.focus({ preventScroll: true });
      riseIn([head, ...body.children, foot].filter(Boolean), wasOpen ? 0 : OPEN.textAt);
    };
    if (wasOpen) {
      const old = column.querySelector('.xs-col-body');
      sinkOut(old ? [...old.children].slice(0, 8) : []).then(show, show);
    } else show();
  }
  /** Close the details: the reverse, back to the untouched figure. */
  function close({ route: write = true } = {}) {
    if (mode !== 'details') return;
    const my = ++token;
    const key = current;
    const focusStar = lastKey;
    if (write) go(null);
    current = null;
    lightFigure(null);
    setMode('overview');
    if (hole) hole.hide();
    if (focusStar && key && nodes.get(key)) nodes.get(key).btn.focus({ preventScroll: true });
    const hide = () => {
      if (my !== token) return;
      if (colAnim) { colAnim.cancel(); colAnim = null; }
      column.hidden = true; column.replaceChildren();
    };
    if (column.hidden || still) { hide(); return; }
    column.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    colAnim = column.animate([{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: 'translateY(16px)' }], { duration: OPEN.out, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    colAnim.finished.then(hide, () => {});
  }
  kit.listen(column, 'keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) return;
    const steps = column.querySelectorAll('.xs-step');
    if (steps.length < 2) return;
    e.preventDefault(); e.stopPropagation();
    steps[e.key === 'ArrowLeft' ? 0 : 1].click();
  });
  // (a click inside the column stays there)
  kit.listen(column, 'pointerup', (e) => { e.stopPropagation(); });

  /** Apply a route (deep link, Back / forward) without touching history. */
  function applyParam(p) {
    const r = parseParam(p);
    if (!r) {
      routed = null;
      if (mode === 'details') close({ route: false });     // (after our own Back, already closed: nothing)
      return;
    }
    routed = paramOf(r.key);
    if (r.legacy) kit.route(routed, { replace: true });     // the old /details address, canonicalised
    if (mode !== 'details') open(r.key);
    else if (current !== r.key) { passTo(current, r.key); open(r.key); }
  }

  // ------------------------------------------------------------ geometry
  let G = null;
  const P = () => kit.projector;
  const at = (p) => P().ref(p[0], p[1]);
  const pt = (key) => at(places.has(key) ? places.get(key) : (fig.minor.find((m) => m.key === key) || {}).at || [0, 0]);
  function geometry() {
    const sc = Math.min(1.2, Math.max(0.8, innerHeight / 900));
    const tl = at([SKY.x0, SKY.y0]), br = at([SKY.x1, SKY.y1]);
    const header = document.getElementById('site-header');
    const top = Math.max(tl.y, header ? header.getBoundingClientRect().bottom + 14 : 0);
    // safe margins: 4 % of the width (at least 24 px) on the sides, whatever the aspect
    const side = Math.max(24, innerWidth * 0.035);
    return { sc, sky: { left: Math.max(side, tl.x), right: Math.min(innerWidth - side, br.x), top, bottom: br.y } };
  }
  /** The chain pieces between named stars: { a, b (named keys or null), pts (window px), cls }. */
  function pieces() {
    const out = [];
    fig.chains.forEach((chain, ci) => {
      const W = chain.map((st) => ({ ...st, p: pt(st.key) }));
      const isEdu = chain.some((st) => nodes.has(st.key) && nodes.get(st.key).ch.kind === 'edu');
      let start = 0;
      for (let i = 1; i < W.length; i++) {
        if (W[i].named || i === W.length - 1) {
          const a = W[start].named ? W[start].key : null;
          const b = W[i].named ? W[i].key : null;
          // a tail or branch (one named end) belongs to that star
          out.push({ ci, from: start, to: i, W, a: a || b, b: b || a, cls: isEdu ? 'is-edu' : '' });
          start = i;
        }
      }
    });
    return out;
  }
  /** Segment i of a piece as a cubic (straight, as a star chart draws its figures: controls on the line). */
  function ctrl(W, from, to, i) {
    const p1 = W[i].p, p2 = W[i + 1].p;
    return { p1, p2, c1: { x: p1.x + (p2.x - p1.x) / 3, y: p1.y + (p2.y - p1.y) / 3 }, c2: { x: p1.x + (p2.x - p1.x) * 2 / 3, y: p1.y + (p2.y - p1.y) * 2 / 3 } };
  }
  const gapOf = (st) => (st.named ? LINE_GAP : DOT_GAP) * G.sc;
  const trim = (from_, toward, g) => { const L = Math.hypot(toward.x - from_.x, toward.y - from_.y) || 1; return { x: from_.x + (toward.x - from_.x) * Math.min(0.45, g / L), y: from_.y + (toward.y - from_.y) * Math.min(0.45, g / L) }; };
  function segEnds(W, from, to, i) {
    const { p1, p2, c1, c2 } = ctrl(W, from, to, i);
    return { s1: trim(p1, c1, gapOf(W[i])), e2: trim(p2, c2, gapOf(W[i + 1])), c1, c2 };
  }
  function segD(W, from, to, i) {
    const { s1, e2, c1, c2 } = segEnds(W, from, to, i);
    return `M${s1.x.toFixed(1)} ${s1.y.toFixed(1)}C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${e2.x.toFixed(1)} ${e2.y.toFixed(1)}`;
  }
  /** A smooth path through W[from..to], trimmed short of its stars. */
  function pathOf(piece) {
    let d = '';
    for (let i = piece.from; i < piece.to; i++) d += segD(piece.W, piece.from, piece.to, i);
    return d;
  }
  /** Points along every drawn line (the same Béziers, untrimmed), window px: what the labels avoid. */
  function lineSamples() {
    const out = [];
    for (const { W, from, to } of pieceList) {
      for (let i = from; i < to; i++) {
        const { p1, p2, c1, c2 } = ctrl(W, from, to, i);
        const n = Math.max(4, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 10));
        for (let k = 0; k <= n; k++) {
          const u = k / n, v = 1 - u;
          out.push({ x: v * v * v * p1.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * p2.x, y: v * v * v * p1.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * p2.y });
        }
      }
    }
    return out;
  }
  let pieceList = [];
  function drawLines() {
    if (!G) return;
    svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`);
    svg.setAttribute('width', innerWidth); svg.setAttribute('height', innerHeight);
    pieceList = pieces();
    if (baseG.childElementCount !== pieceList.length) baseG.replaceChildren(...pieceList.map(() => s('path')));
    pieceList.forEach((pc, i) => {
      const path = baseG.children[i];
      path.setAttribute('class', ['xs-line', pc.cls].filter(Boolean).join(' '));
      path.dataset.a = pc.a || ''; path.dataset.b = pc.b || '';
      path.setAttribute('d', pathOf(pc));
    });
    // the segments (star to star, unnamed ones included): what lights, and what draws in
    const next = [];
    for (const pc of pieceList) {
      for (let i = pc.from; i < pc.to; i++) {
        const { s1, e2 } = segEnds(pc.W, pc.from, pc.to, i);
        next.push({ a: pc.W[i].key, b: pc.W[i + 1].key, an: !!pc.W[i].named, bn: !!pc.W[i + 1].named, s1, e2, d: segD(pc.W, pc.from, pc.to, i), cls: pc.cls });
      }
    }
    if (segs.length !== next.length) {
      litG.replaceChildren(...next.map(() => s('path', { pathLength: '1', class: 'xs-seg' })));
      // a little brighter where a line leaves a named star: a short overlay fading along the segment
      defs.replaceChildren(); nearG.replaceChildren(); dustG.replaceChildren(); maskG.replaceChildren();
      segs = next.map((sg, i) => {
        // the dust: two layers of grain per segment (fine and close, larger and sparse), and their mask twins
        const dust = ['a', 'b'].map((k) => { const d = s('path', { class: `xs-dust xs-dust--${k}`, stroke: 'url(#xs-dust)' }); dustG.append(d); return d; });
        const masks = ['a', 'b'].map((k) => { const d = s('path', { class: `xs-mgrain xs-mgrain--${k}` }); maskG.append(d); return d; });
        let near = null;
        if (sg.an || sg.bn) {
          const id = `xs-g${i}`;
          const g = s('linearGradient', { id, gradientUnits: 'userSpaceOnUse' },
            s('stop', { offset: '0', 'stop-color': 'rgb(244, 214, 182)', 'stop-opacity': sg.an ? '1' : '0' }),
            s('stop', { offset: '0.5', 'stop-color': 'rgb(244, 214, 182)', 'stop-opacity': sg.an && sg.bn ? '0.35' : '0' }),
            s('stop', { offset: '1', 'stop-color': 'rgb(244, 214, 182)', 'stop-opacity': sg.bn ? '1' : '0' }));
          defs.append(g);
          near = s('path', { class: 'xs-nearline', stroke: `url(#${id})` });
          nearG.append(near);
        }
        return { ...sg, el: litG.children[i], near, dust, masks };
      });
      buildGraph();
    } else segs.forEach((sg, i) => Object.assign(sg, { d: next[i].d, s1: next[i].s1, e2: next[i].e2 }));
    // the dust's light: cool high up, warmer toward the cloud tops (reference y 0.66)
    dustGrad.setAttribute('y1', at([0, 0.1]).y.toFixed(1)); dustGrad.setAttribute('y2', at([0, 0.66]).y.toFixed(1));
    dustMask.setAttribute('width', innerWidth); dustMask.setAttribute('height', innerHeight);
    segs.forEach((sg, i) => {
      for (const d of [...sg.dust, ...sg.masks]) { d.setAttribute('d', sg.d); d.classList.toggle('is-edu', sg.cls === 'is-edu'); }
      sg.el.setAttribute('d', sg.d); sg.el.classList.toggle('is-edu', sg.cls === 'is-edu');
      if (sg.near) {
        sg.near.setAttribute('d', sg.d);
        sg.near.classList.toggle('is-edu', sg.cls === 'is-edu');
        const g = defs.querySelector(`#xs-g${i}`);
        if (g) { g.setAttribute('x1', sg.s1.x.toFixed(1)); g.setAttribute('y1', sg.s1.y.toFixed(1)); g.setAttribute('x2', sg.e2.x.toFixed(1)); g.setAttribute('y2', sg.e2.y.toFixed(1)); }
      }
    });
    markLines();
  }
  function placeDots() {
    fig.minor.forEach((m, i) => { const p = at(m.at); Object.assign(minorDots[i].style, { left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px` }); });
    fig.loose.forEach((q, i) => { const p = at(q); Object.assign(looseDots[i].style, { left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px` }); });
  }
  /** The figure's transform in details: x' = tx + k·x, y' = ty + k·y (window px). */
  function figureXf() {
    const o = at([0, 0]), e = at([1, 1]);
    const k = DETAIL_FIG.k;
    return { k, tx: o.x + DETAIL_FIG.dx * (e.x - o.x) - k * o.x, ty: o.y + DETAIL_FIG.dy * (e.y - o.y) - k * o.y };
  }
  /** Each label beside its star: the first candidate side that stays in the open sky (under the header,
   *  above the clouds' crowns, inside the side margins) and clear of the other labels, the stars and the
   *  lines. The overview placement is the resting one; in details only the open star's label is shown,
   *  placed again for the smaller figure (drawn at its own size: css counter-scales it by 1 / k). */
  function placeLabels() {
    if (!G) return;
    const { sc, sky } = G;
    const gap = LABEL_GAP * sc, clr = LABEL_CLEAR;
    const named = [...nodes.keys()].map((k) => pt(k));
    const others = [...fig.minor.map((m) => at(m.at)), ...fig.loose.map((q) => at(q))];
    const curve = lineSamples();          // points along the drawn Béziers (drawLines ran first)
    const over = (r, o) => r.left < o.right + clr && r.right > o.left - clr && r.top < o.bottom + clr && r.bottom > o.top - clr;
    const inR = (q, r, m) => q.x > r.left - m && q.x < r.right + m && q.y > r.top - m && q.y < r.bottom + m;
    // a line through the words costs more than a far side: count the curve's samples inside the label
    // (beyond the few by its own star, where every line leaves from)
    const lineHits = (r, p) => {
      let n = 0;
      for (const q of curve) if (inR(q, r, 4) && Math.hypot(q.x - p.x, q.y - p.y) > LINE_GAP * sc + 8) n++;
      return Math.min(8, n);
    };
    const win = { left: 12, right: innerWidth - 12, top: sky.top - 6, bottom: innerHeight - 64 };
    function solve(n, p, LK, area, bounds, placed, gapK = 1) {
      const ew = n.label.offsetWidth, eh = n.label.offsetHeight;
      const lw = ew * LK, lh = eh * LK, g = gap * LK * gapK;
      // below and to the right first: the figure's lines leave each star upward (experience-sky.js)
      const sides = ['br', 'r', 'bl', 'tr', 'b', 'l', 'tl', 't'];
      const box = (side) => {
        const left = side === 'br' || side === 'bl' ? (side === 'br' ? p.x + g * 0.7 : p.x - g * 0.7 - lw)
          : side.includes('r') ? p.x + g : side.includes('l') ? p.x - g - lw : p.x - lw / 2;
        const top = side === 'r' || side === 'l' ? p.y - lh * 0.3 : side.includes('b') ? p.y + g * 0.32 : p.y - g * 0.5 - lh;
        return { left, top, right: left + lw, bottom: top + lh, side };
      };
      let best = null;
      sides.forEach((side, si) => {
        if (best && best.bad === 0) return;
        const r = box(side);
        let bad = si * 0.2;              // (the earlier side wins a tie)
        if (r.left < area.left || r.right > area.right || r.top < area.top || r.bottom > area.bottom) bad += 6;
        if (r.left < bounds.left || r.right > bounds.right || r.top < bounds.top || r.bottom > bounds.bottom) bad += 60;
        if (placed.some((o) => over(r, o))) bad += 20;
        if (named.some((q, j) => j !== n.i && inR(q, r, clr + 4))) bad += 12;
        bad += 2 * others.filter((q) => inR(q, r, 4)).length;
        bad += 4 * lineHits(r, p);
        if (!best || bad < best.bad) best = { ...r, bad };
      });
      return { best, ew, eh };
    }
    function apply(n, p, best, ew, eh, LK = 1) {
      const s_ = best.side;
      leader(n, p, best, LK);
      n.node.dataset.side = s_;
      // the element at its own size, anchored on the edge its scale grows from (css transform-origin per side)
      const eLeft = s_.includes('r') ? best.left : s_.includes('l') ? best.right - ew : p.x - ew / 2;
      const eTop = s_ === 'r' || s_ === 'l' ? p.y - eh * 0.3 : s_.includes('b') ? best.top : best.bottom - eh;
      Object.assign(n.label.style, { left: `${(eLeft - p.x + HIT).toFixed(1)}px`, top: `${(eTop - p.y + HIT).toFixed(1)}px` });
    }
    // the resting (overview) placement: every label, in the figure's own frame
    const placed = [];
    for (const [key, n] of nodes) {
      const p = pt(key);
      Object.assign(n.node.style, { left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px` });
      if (mode === 'details' && key === current) continue;
      const { best, ew, eh } = solve(n, p, 1, sky, win, placed);
      placed.push(best);
      n.box = best;
      apply(n, p, best, ew, eh);
    }
    // details: the open star's label, for the smaller figure, left of the column
    if (mode === 'details' && current && nodes.has(current)) {
      const n = nodes.get(current), p = pt(current);
      const { k, tx, ty } = figureXf();
      const LK = 1 / k;
      const colLeft = Math.max(at([COLUMN.x0, 0]).x, innerWidth * 0.55);
      const fx = (x) => (x - tx) / k, fy = (y) => (y - ty) / k;
      const area = { left: fx(sky.left), right: fx(colLeft - 24), top: fy(sky.top), bottom: fy(sky.bottom) };
      const bounds = { left: fx(win.left), right: fx(colLeft - 12), top: fy(win.top), bottom: fy(win.bottom) };
      const { best, ew, eh } = solve(n, p, LK, area, bounds, [], hole ? 3.1 : 1);   // (clear of the black hole's disc and arcs)
      apply(n, p, best, ew, eh, LK);
    }
  }
  /** A celestial annotation's leader: a tiny hairline from just outside the star toward its label's first
   *  line (css .xs-label::before, in the label's own frame; none when the label sits right beside it). */
  function leader(n, p, best, LK) {
    const sc = G.sc, sd = best.side;
    const yr = sd === 'r' || sd === 'l' ? p.y : sd.includes('b') ? best.top + 11 * sc * LK : best.bottom - 8 * sc * LK;
    const tgt = sd.includes('r') ? { x: best.left - 3 * LK, y: yr } : sd.includes('l') ? { x: best.right + 3 * LK, y: yr }
      : sd === 'b' ? { x: p.x, y: best.top - 3 * LK } : { x: p.x, y: best.bottom + 3 * LK };
    const dx = tgt.x - p.x, dy = tgt.y - p.y, L = Math.hypot(dx, dy) || 1;
    const r0 = (hole && mode === 'details' && n.ch.key === current ? 60 : 10) * LK, len = L - r0;   // (outside the black hole)
    const st = n.label.style;
    if (len < 5 * LK) { st.setProperty('--ll', '0px'); return; }
    const sx = p.x + dx / L * r0, sy = p.y + dy / L * r0;
    st.setProperty('--lx', `${((sx - best.left) / LK).toFixed(1)}px`);
    st.setProperty('--ly', `${((sy - best.top) / LK).toFixed(1)}px`);
    st.setProperty('--ll', `${(len / LK).toFixed(1)}px`);
    st.setProperty('--la', `${Math.atan2(dy, dx).toFixed(4)}rad`);
  }
  function placeColumn() {
    if (!G) return;
    const x0 = Math.max(at([COLUMN.x0, 0]).x, innerWidth * 0.55);
    const header = document.getElementById('site-header');
    const top = (header ? header.getBoundingClientRect().bottom : 60) + 6;
    const right = Math.max(innerWidth * COLUMN.right, 24);
    Object.assign(column.style, { left: `${x0.toFixed(1)}px`, right: `${right.toFixed(1)}px`, top: `${top.toFixed(1)}px`, bottom: '24px' });
    shade.style.setProperty('--x0', `${(x0 - 300).toFixed(1)}px`);
  }
  /** Details: the figure eases left and a little smaller (one transform on its layer). */
  function placeFigure() {
    if (mode !== 'details') { figure.style.transform = ''; el.style.removeProperty('--fk'); return; }
    const { k, tx, ty } = figureXf();
    el.style.setProperty('--fk', k.toFixed(3));
    figure.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k})`;
  }
  function layout() {
    const col = narrowView();
    el.classList.toggle('is-column', col);
    if (col) { buildList(); return; }
    G = geometry();
    el.style.setProperty('--s', G.sc.toFixed(3));
    placeDots();
    drawLines();
    placeLabels();
    placeColumn();
    placeFigure();
  }

  // ------------------------------------------------------------ narrow windows: the plain column
  function buildList() {
    if (list.childElementCount) return;
    const seq = [...chapters.filter((c) => c.kind === 'role').reverse(), ...chapters.filter((c) => c.kind === 'edu')];
    list.append(...seq.map((ch) => {
      const r = ch.data;
      return h('section', { class: 'xs-entry' },
        h('p', { class: 'xs-meta' }, typeset(metaOf(ch))),
        h('h3', { class: 'xs-entry-title' }, typeset(ch.kind === 'edu' ? r.school : r.org)),
        h('p', { class: 'xs-sub' }, typeset(ch.kind === 'edu' ? r.degree : r.role)),
        h('ul', { class: 'xs-entry-list' }, (ch.kind === 'edu' ? r.details || [] : r.bullets || []).map((t) => h('li', null, typeset(t)))));
    }));
  }

  kit.onLayout(layout);
  layout();
  // the constellation's life (js/ui/sections/experience-life.js): twinkle, the way in at dusk, rare events
  const life = still || narrowView() ? null : createLife({
    el, nodes,
    dots: [...minorDots.map((d) => ({ el: d, key: d.dataset.key })), ...looseDots.map((d) => ({ el: d, key: null }))],
    segs: () => segs, adj, comet, lines: [baseG],
    quiet: () => mode === 'details', hot: () => hot,
  });

  // ------------------------------------------------------------ entrance: the stars come out
  const deep = parseParam(param);
  if (!kit.instant && !narrowView() && !deep) {
    const base = still ? 0 : STARS_IN;
    if (life) life.entrance(base);
    const fadeIn = (node, delay, dur) => node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 160 : dur, delay: still ? 0 : delay, easing: 'ease-out', fill: 'backwards' });
    if (!life) [...nodes.values()].forEach((n, i) => {
      fadeIn(n.node.querySelector('.xs-point'), base + i * 140, 900);
      fadeIn(n.label, base + 800 + i * 90, 700);
    });
    if (!life) fadeIn(dots, base + 200, 1400);
    if (life) { /* (the lines join up star by star: experience-life.js) */ } else if (!still) {
      // the lines come in as a slow fade, not drawn (a drawing head reads as a meteor)
      [baseG, dustG, nearG].forEach((g, i) => g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1500, delay: base + 300 + i * 120, easing: 'ease-out', fill: 'backwards' }));
    } else fadeIn(svg, 0, 160);
  } else if (!kit.instant && narrowView()) reveal(list, { from: 'horizon' });
  else if (life) life.rest();
  // a deep link (#experience/<role>) opens its details at once (canonicalised if it names nothing)
  if (param && !deep) kit.route(null, { replace: true });
  else if (deep && !narrowView()) applyParam(param);

  return {
    coverage: 0.3,
    surface: 'scene',
    focusTarget: group,
    destroy() { if (life) life.destroy(); if (hole) { hole.destroy(); if (window.__xsBlackHole === hole.stats) delete window.__xsBlackHole; } },
    setParam(p) { applyParam(p); },
    /** (2026-12-03, owner: "when I click right on experience, it's supposed to bring me to the next most recent
     *  experience, unless I am already at the end then it just goes back to the first") the header's Experience link
     *  while Experience is open: the next chapter in the details' order (newest role first, then Education), wrapping */
    navAgain() {
      if (narrowView() || !cycle.length) return false;
      const i = mode === 'details' && current ? cycle.findIndex((c) => c.key === current) : -1;
      const nx = cycle[(i + 1) % cycle.length];
      if (!nx) return false;
      if (mode === 'details' && current && current !== nx.key) passTo(current, nx.key);
      go(nx.key);
      open(nx.key);
      return true;
    },
    /** Esc: closes the details first, then the shell's (back to the cove) */
    onKey(e) {
      if (e.key !== 'Escape' || mode !== 'details') return false;
      close();
      return true;
    },
  };
}
