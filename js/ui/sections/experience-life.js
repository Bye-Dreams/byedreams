// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/experience-life.js — the constellation's life (owner 2026-12-03: "surprise me with a
//  better Experience section's animation for the constellation, right now it's kinda weird … more natural,
//  varied and interesting").
//
//  What was weird: every star breathed by the same kind of regular sine (scale up, scale down, again), and the
//  spikes pumped in and out the same way: a metronome, not a sky. Real stars never pulse; they twinkle — the
//  air bends their light irregularly, quick little flickers riding on slower swells, more low over the clouds
//  where the air is thick, and every so often a brief sparkle as the spikes catch.
//
//  So, all compositor-only (opacity / transform through the Web Animations API, nothing on the main thread
//  between events):
//    twinkle    each named star's core and spikes follow their own irregular track (a slow swell plus a
//               finer flicker, sampled at uneven moments, ~10–16 s long, each star its own length so they
//               never fall into step), the spikes following the core's light, with one brief sparkle per
//               track; the quiet stars twinkle too, more the lower they sit.
//    dusk       the way in: the named stars kindle one by one at uneven moments (a small swell of light
//               settling to rest), then the quieter stars come out spreading away from them; each line
//               appears only once both its stars are lit, a faint gleam crossing it from the star lit first
//               to the other, as if the figure were joining itself up; the labels follow their stars.
//    events     now and then (every 7–16 s, never while the details are open, a star is hovered or the tab is
//               hidden), one of: a current of starlight drifting along two to four lines of the figure; one
//               star's glint (its spikes lengthen and a little warmth swells under it); a ripple running out
//               from a star through its figure, star after star.
//    answer     on hover, the figure answers: the stars of the hovered star's figure brighten in turn, nearest
//               first (with the section's own shimmer along its lines).
//  Reduced motion: none of this (the section's plain fades).
// ─────────────────────────────────────────────────────────────────────────────

/** a small seeded generator (mulberry32): the same sky on every visit */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n uneven moments in [0, 1], first 0 and last 1 */
function moments(r, n) {
  const g = Array.from({ length: n - 1 }, () => 0.35 + r() * 1.3);
  const sum = g.reduce((a, b) => a + b, 0);
  const out = [0];
  let acc = 0;
  for (const x of g) { acc += x / sum; out.push(Math.min(1, acc)); }
  out[out.length - 1] = 1;
  return out;
}

/** a twinkle signal at the given moments: a slow swell (two sines of random phase) plus a finer flicker
 *  (random), normalised to [0, 1], pinned to 1 at both ends (the resting light: no jump when it loops) */
function signal(r, offs, flicker) {
  const p1 = r() * 6.28, p2 = r() * 6.28, k1 = 1 + Math.floor(r() * 2), k2 = 3 + Math.floor(r() * 3);
  const v = offs.map((t) => 0.5 + 0.28 * Math.sin(6.2832 * k1 * t + p1) + 0.14 * Math.sin(6.2832 * k2 * t + p2) + flicker * (r() - 0.5));
  const lo = Math.min(...v), hi = Math.max(...v);
  const n = v.map((x) => (x - lo) / Math.max(1e-6, hi - lo));
  // ease both ends to the resting light (1) over the first and last few moments
  const m = n.length;
  return n.map((x, i) => { const e = Math.min(1, Math.min(i, m - 1 - i) / 2); return 1 + (x - 1) * e; });
}

const canPseudo = (() => {
  try { return typeof KeyframeEffect !== 'undefined' && 'pseudoElement' in KeyframeEffect.prototype; } catch { return false; }
})();

/**
 * @param {object} o
 *   el          the section element
 *   nodes       Map(key → { node, label, ... }) the named stars
 *   dots        [{ el, key|null }] the quieter stars (minor: with their figure key; loose: null)
 *   segs        () → the current segments [{ a, b, el, near, dust }]
 *   adj         Map(key → [{ seg, to, fwd }]) the figure as a graph
 *   comet       (seg, fwd, delay, dur, strength) the section's shimmer along one segment
 *   lines       [svg groups] faded in as a whole (the hairlines)
 *   quiet       () → true while the figure should rest (details open)
 *   hot         () → the hovered star's key (or null)
 */
export function createLife(o) {
  const { el, nodes, dots, segs, adj, comet, lines, quiet, hot } = o;
  const r = rng(1729);
  const anims = [];
  const timers = new Set();
  let alive = true;
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); return t; };
  const play = (target, kf, opt) => { try { const a = target.animate(kf, opt); anims.push(a); a.onfinish = () => { const i = anims.indexOf(a); if (i >= 0 && opt.iterations !== Infinity) anims.splice(i, 1); }; return a; } catch { return null; } };
  const posOf = (e) => ({ x: parseFloat(e.style.left) || 0, y: parseFloat(e.style.top) || 0 });
  const dotOf = new Map(dots.filter((d) => d.key).map((d) => [d.key, d.el]));

  el.classList.add('xs-live');
  if (canPseudo) el.classList.add('xs-live-pe');

  // ---------------------------------------------------------------- twinkle
  function twinkleStar(n, i) {
    const pt = n.node.querySelector('.xs-point'), sp = n.node.querySelector('.xs-spikes');
    if (!pt || !sp) return;
    const low = Math.min(1, Math.max(0, (posOf(n.node).y / innerHeight - 0.2) / 0.4));   // thicker air lower down
    const N = 26, offs = moments(r, N);
    const s = signal(r, offs, 0.55 + 0.35 * low);
    const dur = 10400 + i * 1370 + r() * 2600;
    const depth = 0.16 + 0.10 * low;
    // the core: its light swells and flickers a little (scale only a hair: a star has no size)
    if (canPseudo) {
      play(pt, offs.map((t, k) => ({ offset: t, opacity: (1 - depth * (1 - s[k])).toFixed(3), transform: `scale(${(1 - 0.05 * (1 - s[k])).toFixed(3)})` })),
        { duration: dur, iterations: Infinity, easing: 'linear', pseudoElement: '::before' });
    }
    // the spikes follow the core's light, more strongly (a twinkle shows most in the spikes), with a finer
    // flicker of their own and one brief sparkle somewhere along the track
    const f = signal(r, offs, 1.0);
    const kf = offs.map((t, k) => {
      const v = 0.62 * s[k] + 0.38 * f[k];
      return { offset: t, opacity: (0.42 + 0.53 * v).toFixed(3), transform: `scale(${(0.8 + 0.22 * v).toFixed(3)})` };
    });
    const at = 0.25 + r() * 0.5;
    let j = kf.findIndex((k) => k.offset > at);
    if (j > 1 && j < kf.length - 1) {
      const w = 260 / dur;
      kf.splice(j, 0,
        { offset: Math.max(kf[j - 1].offset + 1e-4, at - w), opacity: kf[j - 1].opacity, transform: kf[j - 1].transform },
        { offset: at, opacity: '1', transform: 'scale(1.26)' },
        { offset: Math.min(kf[j].offset - 1e-4, at + w * 1.6), opacity: kf[j].opacity, transform: kf[j].transform });
    }
    play(sp, kf, { duration: dur * (0.97 + r() * 0.06), iterations: Infinity, easing: 'linear' });
  }
  function twinkleDot(d, i) {
    const low = Math.min(1, Math.max(0, (posOf(d.el).y / innerHeight - 0.15) / 0.4));
    const N = 16, offs = moments(r, N);
    const s = signal(r, offs, 0.8);
    const base = d.key ? 1 : 0.62;                     // (loose stars rest fainter: css .xs-dot--loose)
    const depth = 0.32 + 0.22 * low;
    play(d.el, offs.map((t, k) => ({ offset: t, opacity: (base * (1 - depth * (1 - s[k]))).toFixed(3) })),
      { duration: 6200 + r() * 7800 + i * 90, iterations: Infinity, easing: 'linear' });
  }
  function twinkleAll() {
    [...nodes.values()].forEach(twinkleStar);
    dots.forEach(twinkleDot);
  }

  // ---------------------------------------------------------------- dusk: the way in
  function entrance(base) {
    const named = [...nodes.entries()];
    // uneven moments, in an order of their own (not left to right)
    const order = named.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const litAt = new Map();
    let t = base;
    order.forEach((idx) => {
      const [key, n] = named[idx];
      litAt.set(key, t);
      const pt = n.node.querySelector('.xs-point');
      play(pt, [
        { opacity: 0, transform: 'scale(.3)' },
        { opacity: 1, transform: 'scale(1.18)', offset: 0.42 },
        { opacity: 1, transform: 'scale(1)' },
      ], { duration: 1000, delay: t, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'backwards' });
      play(n.label, [{ opacity: 0, transform: 'translate3d(0, 5px, 0)' }, { opacity: 1, transform: 'none' }],
        { duration: 900, delay: t + 380 + r() * 200, easing: 'cubic-bezier(.25,0,.2,1)', fill: 'backwards' });
      t += 110 + r() * 210;          // (2026-12-03, owner: "the loading on Experience's nodes are going too slow")
    });
    // the quieter stars: spreading out from the named ones (nearest first), then the loose ones
    const namedPos = named.map(([key, n]) => ({ key, p: posOf(n.node) }));
    let last = t;
    dots.forEach((d) => {
      const p = posOf(d.el);
      let best = Infinity, from = base;
      for (const q of namedPos) {
        const dd = Math.hypot(p.x - q.p.x, p.y - q.p.y);
        if (dd < best) { best = dd; from = litAt.get(q.key); }
      }
      const at_ = d.key ? from + 260 + best * 1.1 + r() * 200 : t + 150 + r() * 800;
      if (d.key) litAt.set(d.key, at_);
      last = Math.max(last, at_ + 700);
      play(d.el, [{ opacity: 0, offset: 0 }], { duration: 700, delay: at_, easing: 'ease-out', fill: 'backwards' });
    });
    // the lines: each once both its stars are lit, a gleam crossing it from the first lit to the other
    for (const sg of segs()) {
      const ta = litAt.get(sg.a) ?? base, tb = litAt.get(sg.b) ?? base;
      const at_ = Math.max(ta, tb) + 80 + r() * 140;
      last = Math.max(last, at_ + 1000);
      for (const e of [...sg.dust, sg.near].filter(Boolean)) play(e, [{ opacity: 0, offset: 0 }], { duration: 1000, delay: at_, easing: 'ease-out', fill: 'backwards' });
      comet(sg, ta <= tb, at_ - 80, 950, 0.55);
    }
    lines.forEach((g) => play(g, [{ opacity: 0, offset: 0 }], { duration: 1600, delay: base + 300, easing: 'ease-out', fill: 'backwards' }));
    // the twinkle starts when each thing has settled (its track begins at its resting light: no jump)
    later(twinkleAll, last + 200);
    schedule(last + 4000);
  }
  /** no way in (a deep link, an instant visit): the sky simply lives */
  function rest() { twinkleAll(); schedule(5000); }

  // ---------------------------------------------------------------- events
  function schedule(ms) { later(event, ms); }
  function event() {
    if (!document.hidden && !quiet() && !hot()) {
      const x = r();
      if (x < 0.5) current(); else if (x < 0.78) glint(); else ripple(pick(), 0.85);
    }
    schedule(7000 + r() * 9000);
  }
  function pick() {
    const keys = [...nodes.keys()];
    return keys[Math.floor(r() * keys.length)];
  }
  /** a current of starlight drifting along two to four lines of the figure, one after another */
  function current() {
    const all = segs();
    if (!all.length) return;
    let sg = all[Math.floor(r() * all.length)];
    let fwd = r() < 0.5, at_ = 0;
    const n = 2 + Math.floor(r() * 3), used = new Set();
    const strength = 0.38 + r() * 0.2, dur = 1500 + r() * 500;
    for (let i = 0; i < n && sg; i++) {
      used.add(sg);
      comet(sg, fwd, at_, dur, strength);
      at_ += dur * 0.62;
      const end = fwd ? sg.b : sg.a;
      const nx = (adj.get(end) || []).filter((e) => !used.has(e.seg));
      if (!nx.length) break;
      const e = nx[Math.floor(r() * nx.length)];
      sg = e.seg; fwd = e.fwd;
    }
  }
  /** one star's glint: its spikes lengthen for a moment and a little warmth swells beneath it */
  function glint() {
    const key = pick(), n = nodes.get(key);
    if (!n || n.node.classList.contains('is-open')) return;
    const sp = n.node.querySelector('.xs-spikes'), pt = n.node.querySelector('.xs-point');
    if (sp) play(sp, [{ scale: '1.55', offset: 0.28 }], { duration: 1500, easing: 'cubic-bezier(.3,0,.3,1)' });
    if (pt && canPseudo) play(pt, [{ opacity: 0, offset: 0 }, { opacity: 0.7, offset: 0.3 }, { opacity: 0, offset: 1 }], { duration: 1700, easing: 'ease-in-out', pseudoElement: '::after' });
  }
  /** a ripple from a star out through its figure: each star after it brightens in turn, nearest first */
  function ripple(key, k = 1, at = null) {
    if (!key) return;
    if (at) {
      // (hover) each star and dot answers when the wave front reaches it, the far ones less
      for (const [to, t] of at) {
        if (to === key) continue;
        const d = dotOf.get(to);
        const far = Math.max(0.35, 1 - t / 2600);
        if (d) play(d, [{ transform: 'scale(1)' }, { transform: `scale(${(1 + 0.95 * k * far).toFixed(2)})`, offset: 0.28 }, { transform: 'scale(1)' }], { duration: 1000, delay: t, easing: 'ease-in-out' });
        const n = nodes.get(to);
        if (n && canPseudo && !n.node.classList.contains('is-hot')) {
          play(n.node.querySelector('.xs-point'), [{ opacity: 0, offset: 0 }, { opacity: (0.6 * k * far).toFixed(2), offset: 0.25 }, { opacity: 0, offset: 1 }], { duration: 1400, delay: t, easing: 'ease-in-out', pseudoElement: '::after' });
        }
      }
      return;
    }
    const seen = new Set([key]);
    let front = [key], depth = 0;
    while (front.length && depth < 6) {
      const next = [];
      depth++;
      for (const a of front) for (const e of adj.get(a) || []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to); next.push(e.to);
        const delay = depth * 210 + r() * 60;
        const d = dotOf.get(e.to);
        if (d) play(d, [{ transform: 'scale(1)' }, { transform: `scale(${(1 + 0.9 * k).toFixed(2)})`, offset: 0.3 }, { transform: 'scale(1)' }], { duration: 1100, delay, easing: 'ease-in-out' });
        const n = nodes.get(e.to);
        if (n && canPseudo && !n.node.classList.contains('is-hot')) {
          play(n.node.querySelector('.xs-point'), [{ opacity: 0, offset: 0 }, { opacity: 0.55 * k, offset: 0.3 }, { opacity: 0, offset: 1 }], { duration: 1300, delay, easing: 'ease-in-out', pseudoElement: '::after' });
        }
      }
      front = next;
    }
  }

  return {
    entrance,
    rest,
    /** hover: the figure answers */
    answer(key, at) { if (key) ripple(key, 0.8, at || null); },
    destroy() {
      alive = false;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const a of anims) { try { a.cancel(); } catch { /* gone */ } }
      anims.length = 0;
      el.classList.remove('xs-live', 'xs-live-pe');
    },
  };
}
