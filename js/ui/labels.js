// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · labels.js — HOME: a storytelling object names what it opens.
//  (v6 director HOME, from concept C.) While the pointer is over the telescope or the
//  sketchbook, one italic word ('Experience', 'Notes' — the section's title from
//  content.sections) stands above it on a short hairline leader. (v10: the campfire opens
//  nothing and has no hotspot, so it never gets a word.)
//  No glow, no marker, no card. Hidden while a section is open or the intro plays.
//  v9: the telescope's word is 'Experience'. The sea horizon (a screen-space hotspot from
//  js/interaction/interaction.js, hs.cue === 'horizon') names 'Contact' the same way, its leader rising
//  from the horizon itself, and the horizon line under the pointer brightens faintly: a 1 px pale
//  hairline over the hotspot's width, feathered at both ends, breathing very slowly (held still under
//  reduced motion / Still). No glow, no halo.
//
//  createLabels(el, { env, content, probe? }) → { show(hotspotId|null), update(suppressed), isVisible() }
//    show()     from 'hotspot:hover' {id|null} (interaction.js raycasts env.hotspots). A hotspot whose
//               section has nothing to show (content-helpers onDesktop()) gets no label.
//    update()   per frame while visible: projects the object's visible top (see TOP_LIFT) with
//               env.camera to CSS px: the leader ends there, touching the object. Writes only a
//               transform per frame.
//  Placement and ink are chosen once per hover, before the label shows (it never flips while
//  visible): the word goes above the anchor (below it when the header band would cover it); the
//  backdrop probe (js/ui/backdrop.js) reads the view behind the word and picks dark ink with a tight
//  pale halo over bright sky / sand, light ink with a tight dark halo over rock or the blue hour — the
//  halo is an edge for legibility, not a glow. Without the luminance map: the phase's ink.
// ─────────────────────────────────────────────────────────────────────────────
import { h } from './dom.js';
import { onDesktop } from './content-helpers.js';

const LEADER = 30;               // px of hairline between the object and the word
const GAP = 6;                   // px between the leader's end and the word
const HEADER_CLEAR = 84;         // px: a word higher than this would sit under the header band
// Relative luminance: dark ink (Y ≈ 0.02) reads at ≥ 4.5:1 from Y ≈ 0.19; light ink (Y ≈ 0.85) up to
// Y ≈ 0.15. The share of the backdrop on which each ink reads decides.
const DARK_MIN = 0.19, LIGHT_MAX = 0.15;
const INK_Y = { dark: 0.017, light: 0.84 };   // --i-dark / --i-light (golden defaults; others are close)
const HORIZON_LIFTS = [0, 30, 60, 90, 120, 150, 180];  // px the horizon word may rise for a legible sky behind it
const HORIZON_AIM = 5.2;          // v9: the 19 px italic's thin strokes read lighter than the nominal ink: aim above 4.5
// Where the leader ends: the object's visible top, in metres above hotspot.center (measured on the
// golden-hour and blue-hour renders at 1600x900): the open pages of the sketchbook. hotspot.anchor is a
// point well above the low objects (0.2 m over the book), so its leader stopped 40-60 px short; the
// hotspot proxies (shared.anchor boxes) are generous hit boxes, taller still, so they cannot give the
// top either. Objects not listed (the telescope, whose anchor sits on its tube) keep hotspot.anchor.
const TOP_LIFT = {
  sketchbook: () => 0.04,
};

export function createLabels(el, { env, content, probe = null }) {
  const word = h('span', { class: 'ctx-word' });
  const leader = h('span', { class: 'ctx-leader', 'aria-hidden': 'true' });
  const label = h('div', { class: 'ctx-label' }, word, leader);
  // the horizon's cue (inline styles: the shell's stylesheet has no rule for it)
  const cue = h('span', { class: 'ctx-horizon', 'aria-hidden': 'true' });
  Object.assign(cue.style, {
    position: 'absolute', left: '0', top: '0', height: '1px', width: '0', opacity: '0', pointerEvents: 'none',
    transition: 'opacity .5s cubic-bezier(.2, .7, .2, 1)', willChange: 'transform, opacity',
  });
  el.replaceChildren(cue, label);
  let breath = null;
  function setCue(on) {
    if (on === (cue.style.opacity === '1')) return;
    cue.style.opacity = on ? '1' : '0';
    if (on && !breath && !(env.reducedMotion || env.motion === 'still')) {
      try { breath = cue.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.35)' }, { filter: 'brightness(1)' }], { duration: 4200, iterations: Infinity, easing: 'ease-in-out' }); } catch { breath = null; }
    } else if (!on && breath) { breath.cancel(); breath = null; }
  }

  let hs = null, visible = false, width = 0, height = 0, v = null, at = null, placed = false, below = false;

  const find = (id) => (Array.isArray(env.hotspots) ? env.hotspots : []).find((x) => x && x.id === id) || null;
  const sectionTitle = (id) => ((content.sections || []).find((s) => s.id === id) || {}).title || '';

  function setVisible(on) {
    if (!on || !hs || hs.cue !== 'horizon') setCue(false);
    if (on === visible) return;
    visible = on;
    label.classList.toggle('is-on', on);
  }

  function show(id) {
    const next = id ? find(id) : null;
    if (!next || !next.anchor || !next.section || !onDesktop(content, next.section)) { hs = null; setVisible(false); return; }
    if (next !== hs) {
      hs = next;
      at = null;
      word.textContent = sectionTitle(next.section) || next.title || '';
      width = 0;
      placed = false;
    }
  }

  const share = (vals, test) => { let n = 0; for (const y of vals) if (test(y)) n++; return vals.length ? n / vals.length : 0; };
  const darkInk = () => (Number(env.night) > 0.5 || env.phase === 'blue' ? 'light' : 'dark');

  /** Above or below, and the ink, for this hover. */
  function place(x, y) {
    below = y - LEADER - GAP - height < HEADER_CLEAR;
    label.classList.toggle('is-below', below);
    const sampleAt = (lift) => {
      const top = below ? y + LEADER + GAP + lift : y - LEADER - GAP - height - lift;
      return probe ? probe.sample({ left: x - width / 2 - 4, top: top - 3, right: x + width / 2 + 4, bottom: top + height + 3, width: width + 8, height: height + 6 }) : null;
    };
    let lift = 0;
    let smp = sampleAt(0);
    let ink = darkInk();
    if (smp && hs && hs.cue === 'horizon' && !below) {
      // the horizon's word: the sky right over the sea line can be a mid tone (the dawn's rose band)
      // on which neither ink reaches 4.5:1; the leader then grows until one ink does (the sky darkens
      // upward), and that ink is used
      // (v9 contrast: judged on the sky's worst part, not its median: dark ink against the darkest 12 %,
      // light ink against the brightest 12 %, to HORIZON_AIM; the best lift wins when none reaches it)
      let best = -1;
      for (const l of HORIZON_LIFTS) {
        if (l && y - LEADER - GAP - height - l < HEADER_CLEAR) break;
        const sm = l ? sampleAt(l) : smp;
        if (!sm || !sm.vals.length) break;
        const ys = [...sm.vals].sort((p, q) => p - q), n = ys.length;
        const lo = ys[Math.floor(n * 0.12)], hi = ys[Math.min(n - 1, Math.floor(n * 0.88))];
        const cd = (lo + 0.05) / (INK_Y.dark + 0.05), cl = (INK_Y.light + 0.05) / (hi + 0.05);
        const sc = Math.max(cd, cl);
        if (sc > best) { best = sc; lift = l; smp = sm; ink = cd >= cl ? 'dark' : 'light'; }
        if (sc >= HORIZON_AIM) break;
      }
    } else if (smp) {
      const dark = share(smp.vals, (l) => l >= DARK_MIN), light = share(smp.vals, (l) => l <= LIGHT_MAX);
      ink = dark === light ? ink : dark > light ? 'dark' : 'light';
    }
    label.style.setProperty('--lift', `${lift}px`);
    label.dataset.ink = ink;
  }

  function update(suppressed) {
    const cam = env.camera;
    if (suppressed || !hs || !cam || !hs.anchor) { setVisible(false); return; }
    if (!at) {                                   // the world point the leader ends on (once per hover)
      const lift = TOP_LIFT[hs.id] ? TOP_LIFT[hs.id](env) : NaN;
      at = hs.anchor.clone();
      if (Number.isFinite(lift) && hs.center) at.copy(hs.center).setY(hs.center.y + lift);
    }
    if (!v) v = at.clone();
    v.copy(at).applyMatrix4(cam.matrixWorldInverse);
    if (v.z > -cam.near) { setVisible(false); return; }               // behind the camera
    v.applyMatrix4(cam.projectionMatrix);
    if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) { setVisible(false); return; }
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    if (!width) { width = word.offsetWidth || 70; height = word.offsetHeight || 20; }
    if (!placed) { placed = true; place(x, y); }
    // the label box's origin is the object's anchor point; CSS lays the word and leader out from it
    label.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (hs.cue === 'horizon' && typeof hs.screen === 'function') {
      const b = hs.screen();
      if (b) {
        const c = Number(env.night) > 0.5 || env.phase === 'blue' ? 'var(--i-light)' : 'var(--i-pale)';
        cue.style.background = `linear-gradient(90deg, transparent, rgb(${c} / .45) 30%, rgb(${c} / .75) 50%, rgb(${c} / .45) 70%, transparent)`;
        cue.style.width = `${(2 * b.hw).toFixed(1)}px`;
        cue.style.transform = `translate3d(${(b.x - b.hw).toFixed(1)}px, ${(b.y - 0.5).toFixed(1)}px, 0)`;
        setCue(true);
      }
    }
    setVisible(true);
  }

  return { show, update, isVisible: () => visible };
}
