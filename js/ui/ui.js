// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · ui.js — entry point of the UI module (created first by main, and alone
//  in the no-WebGL / mobile fallback). It wires the shell together; the section
//  experiences themselves live in js/ui/sections/ (+ css/s-<section>.css).
//  v6 "The horizon is the page": the portfolio is an editorial layer on the one fixed view.
//
//  export async function create(ctx) → { update(dt), dispose(), openList(), router,
//                                         backdrop (the probe, null in the fallback; dev inspection) }
//
//  Pieces (one file each):
//    settings.js  env.settings store (localStorage 'grotto:settings'), env.motion + the settings slip
//    header.js    "Jester Yang" + sections · Résumé · Overview · time / sound / settings
//    popover.js   solid slips in the #ui-popovers portal
//    router.js    History-API routes → #section-root via createSections(ctx).render(…); the ONE
//                 dismissal model (outside click / Esc / Back / active nav item → up one level)
//    loader.js    the sketch-to-reality intro (static markup + inline boot in index.html)
//    labels.js    one italic word on a hairline above a hovered storytelling object
//    listview.js  the conventional portfolio page (mobile, fallback, Overview) — the Overview owner's
//    backdrop.js  how bright the view is under a piece of UI → light or dark ink
//    sections/shared.js  the shared primitives (horizon, anchors, reveal, ink, glitter, content, cue)
//
//  Header ink: about once a second the backdrop probe measures the view under the name, each
//  navigation link and each instrument; each keeps light ink or, over bright sky / sand, switches to
//  dark ink with a pale per-glyph halo (data-ink on the element). The two soft dark pools
//  (--pool-name / --pool-nav on #site-header) are only as strong as the light-inked words need.
//
//  The horizon hairline (#ui-horizon): the one recurring motif — a 1 px line on the sea horizon that
//  sections ask for (kit.horizon({x0, x1, a, ink}) → 'ui:horizon'); it always lies on horizonY()
//  (never moves vertically), its span glides between two sections that both use it, and it fades
//  in place when none does.
//
//  env written: settings (in place), motion (settings.js), overlay (max of the open section's
//               coverage and 1 while the list view covers the scene), ui = { activeSection, surface,
//               zones: [{x0, y0, x1, y1}] (0..1 of the window: the registered content boxes —
//               shared.js registerContent — where the animals must not fly / surface) } — a new object
//               on every open / close / re-place (resize, sub-route, content registered or moved).
//               <html> attributes / custom properties: data-intro, data-stage ('loading' | 'live'),
//               data-phase ('golden' | 'blue' | 'dawn'), data-motion (settings.js), class
//               section-open / list-open, phase tokens (~4×/s, styles.css §1): --day --golden --dark (the
//               lighting's darkness weight) --dawn --blue, the v6 ink set --i-dark --i-light --i-pale --i-shade --i-acc --i-acc-d --i-ember
//               --i-paper (r g b triplets), the older --ink-rgb --ink-light-rgb --accent-rgb --veil-rgb
//               --veil-a, and --frame-l / --frame-r (the pillarbox bars, px), --horizon-px.
//  env read:    day, sunset, night, tod, phase, keyColor, hotspots, hover, camera, view (refRect,
//               frame, horizonY), quality, renderScale, flags (poster, autostart, tod), params.
//  events handled: app:progress, app:ready, app:fallback, quality:changed, resize, view:changed,
//               settings:changed, hotspot:hover, ui:horizon, section:changed, section:param
//               (+ the router's: section:request / section:coverage / section:param)
//  events emitted: settings:changed {settings, changed}, motion:changed {mode},
//               section:changed {id|null} and ui:coverage (router), app:enter {sound} (when the live
//               scene is revealed; main sends it itself with ?autostart).
//  Keyboard: Escape closes, in order, a popover → the list view → one level of the open section.
//  A section's own onKey (sections/index.js, capture) gets keys first.
// ─────────────────────────────────────────────────────────────────────────────
import { h } from './dom.js';
import { createSettingsStore, createSettingsPanel, currentPhase } from './settings.js';
import { createHeader } from './header.js';
import { createRouter } from './router.js';
import { createLoader } from './loader.js';
import { createLabels } from './labels.js';
import { getListView, resumeList } from './listview.js';
import { createBackdropProbe, lumWeights } from './backdrop.js';
import { isAnyPopoverOpen } from './popover.js';
import { bindEnv, contentRects, onContentChange, horizonY } from './sections/shared.js';
import { createWorldBack } from './world-back.js';
import { createCloudCursor } from './cloud-cursor.js';
import { hasWorld } from '../worlds/worlds.js';

const TOKEN_INTERVAL = 0.25;     // seconds between phase-token writes
const DAWN_EASE = 0.22;          // per token tick: the dawn / blue-hour tokens ease in / out over ~1 s

// The v6 ink set per phase (sRGB 0..255; the director's tokens, d.css). dark = ink on pale ground,
// light = ink on dark ground, pale = the halo under dark ink, shade = the halo / veil under light ink,
// acc = accent on dark ground, accD = accent on pale ground (AA on pale sky / sand / paper).
// Rows day / golden / dark follow the lighting's weights (env.day / sunset / night; `dark` is the darkness
// weight, not a phase); the eased dawn and blue-hour rows are laid over them while env.phase is 'dawn' /
// 'blue'. Blue hour (v8, the dark phase): light ink, a deep blue veil, a moon-blue accent (never lavender).
const INK = {
  dark: { day: [28, 34, 38], golden: [44, 33, 27], dark: [22, 27, 36], dawn: [20, 26, 38], blue: [20, 27, 42] },
  light: { day: [244, 241, 234], golden: [248, 237, 224], dark: [222, 228, 238], dawn: [224, 230, 240], blue: [224, 230, 242] },
  pale: { day: [247, 245, 239], golden: [252, 241, 229], dark: [217, 210, 196], dawn: [216, 212, 204], blue: [216, 212, 206] },
  shade: { day: [12, 18, 22], golden: [30, 20, 16], dark: [6, 10, 17], dawn: [6, 11, 20], blue: [6, 11, 22] },
  acc: { day: [158, 211, 200], golden: [240, 168, 112], dark: [169, 190, 221], dawn: [172, 194, 228], blue: [170, 194, 230] },
  accD: { day: [39, 104, 100], golden: [150, 78, 32], dark: [74, 96, 130], dawn: [70, 94, 132], blue: [64, 92, 136] },
  paper: { day: [239, 233, 222], golden: [240, 232, 220], dark: [217, 210, 196], dawn: [216, 211, 200], blue: [217, 210, 200] },
};
const EMBER = [231, 161, 95];
// The older tokens (ART_BIBLE §9), still read by styles.css and older section rules.
// (No dawn rows: at dawn these follow the lighting mix, as before. Blue hour has its own.)
const TOKENS = {
  ink: { day: [242, 238, 230], golden: [247, 235, 221], dark: [220, 227, 238], blue: [222, 229, 242] },
  inkLight: { day: [30, 36, 39], golden: [42, 33, 28], dark: [30, 36, 39], blue: [28, 34, 46] },
  accent: { day: [158, 211, 200], golden: [240, 168, 112], dark: [169, 190, 221], blue: [170, 194, 230] },
  veil: { day: [12, 16, 18, 0.40], golden: [26, 18, 16, 0.38], dark: [5, 9, 16, 0.48], blue: [6, 11, 22, 0.46] },
};
const ACCENT_TOWARD_KEY = 0.3;
// Header ink: dark ink only where the frame under a word is bright almost everywhere — its 30th
// percentile of relative luminance above HDR_DARK_ABOVE (light and dark ink have equal contrast
// at ≈ 0.2) — and back to light ink below HDR_LIGHT_BELOW (hysteresis).
const HDR_DARK_ABOVE = 0.22, HDR_LIGHT_BELOW = 0.16;
const ZONES_MAX = 24;
const HORIZON_GRACE_MS = 300;    // a switch keeps the hairline this long for the incoming section

let instance = null;

function ensure(id, tag = 'div') {
  let el = document.getElementById(id);
  if (!el) {
    el = h(tag, { id });
    (document.getElementById('ui-root') || document.body).append(el);
  }
  return el;
}

/** The lighting weights (day / sunset / night = darkness, sum ≈ 1), else from env.tod; golden hour when
 *  there is neither (the fallback page has no lighting). */
function weights(env) {
  let d = Number(env.day), g = Number(env.sunset), n = Number(env.night);
  if (![d, g, n].every(Number.isFinite) || d + g + n < 0.01) {
    const t = Number(env.tod);
    if (!Number.isFinite(t)) return { day: 0, golden: 1, night: 0 };
    n = Math.min(1, Math.max(0, (t - 0.5) / 0.5));
    g = Math.max(0, 1 - Math.abs(t - 0.45) / 0.45) * (1 - n);
    d = Math.max(0, 1 - g - n);
  }
  const sum = d + g + n || 1;
  return { day: d / sum, golden: g / sum, night: n / sum };
}
/** The lighting's day / golden / dark mix, with the eased dawn and blue-hour rows laid over it
 *  (k = { dawn, blue }, each 0..1; a table without a row for one of them ignores its k). */
function mix(table, w, i, k) {
  const base = table.day[i] * w.day + table.golden[i] * w.golden + table.dark[i] * w.night;
  const kd = table.dawn ? k.dawn : 0, kb = table.blue ? k.blue : 0;
  const rest = Math.max(0, 1 - kd - kb);
  return base * rest + (kd ? table.dawn[i] * kd : 0) + (kb ? table.blue[i] * kb : 0);
}
const mixRGB = (table, w, k) => [0, 1, 2].map((i) => Math.round(mix(table, w, i, k)));
const srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function create(ctx) {
  if (instance) instance.dispose();
  const { env } = ctx;
  const content = ctx.content || {};
  const html = document.documentElement;
  const off = [];
  const on = (name, fn) => off.push(env.on(name, fn));
  const listen = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push(() => t.removeEventListener(type, fn, o)); };

  // ---------------------------------------------------------------- settings (first: main reads
  // env.settings.quality right after this create() to build the world at the saved tier)
  const store = createSettingsStore(env);
  const s = store.settings;
  if (env.flags && env.flags.poster) { if (ctx.progress) ctx.progress(1); return (instance = { update() {}, dispose() { instance = null; } }); }

  const fallback = !!ctx.fallback;
  bindEnv(env, ctx.layout, { warm: !fallback });
  const headerEl = ensure('site-header', 'header');
  const sectionRoot = ensure('section-root');
  const labelsEl = ensure('labels');
  const horizonEl = ensure('ui-horizon');
  horizonEl.setAttribute('aria-hidden', 'true');
  ensure('ui-popovers');
  const liveEl = ensure('sr-live');
  const announce = (msg) => { liveEl.textContent = ''; setTimeout(() => { liveEl.textContent = msg; }, 60); };

  // ---------------------------------------------------------------- pieces
  const panel = createSettingsPanel(store, env);
  const list = getListView();
  const loader = createLoader({ env, layout: ctx.layout });
  // (2026-12-03) the Overview's first open stalled ~0.3 s on its cold paint: pay it now, while the loader still covers
  // the screen (its animations run on the compositor), or on the first idle moment after a quick start
  if (!fallback) {
    const warmList = () => { try { list.warm(); } catch { /* best effort */ } };
    if (document.documentElement.dataset.stage !== 'live') setTimeout(warmList, 1200);
    else if (typeof requestIdleCallback === 'function') requestIdleCallback(warmList, { timeout: 6000 }); else setTimeout(warmList, 4000);
  }
  const probe = fallback ? null : createBackdropProbe(env, { weights: () => lumWeights(env) });
  const labels = createLabels(labelsEl, { env, content, probe });
  const header = createHeader(headerEl, {
    content, store, panel,
    resumes: resumeList(content.site).filter((r) => r.desktop),   // Part O: the Quant résumé only -> a direct link
    // The active section's own link goes up one level; in a world's bare scene it does nothing (owner
    // 2026-11-22: only the name, Esc and 'Back to the cove' leave a world); another one switches straight
    // there. From the list view: rewrite its history entry, then the router pushes.
    onSection: (id) => {
      if (list.isOpen()) list.close({ keepHistory: true });
      const cur = router.current();
      if (cur && cur.id === id) { if (router.again(id)) return; if (cur.param || !hasWorld(id)) router.up(); } else router.open(id);
    },
    onHome: () => { header.closePopovers(); if (list.isOpen()) list.close({ keepHistory: true }); router.close(); },
    onOverview: () => { header.closePopovers(); list.open({ push: true, top: true }); },
  });

  // ---------------------------------------------------------------- header ink (backdrop probe)
  const need = new Map();           // header target key → how much dark pool its light ink needs (0..1)
  if (probe) {
    const targets = new Map(header.inkTargets().map((t) => [t.key, t]));
    const box = (el) => {
      if (!el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left - 4, top: r.top + 2, right: r.right + 4, bottom: r.bottom - 2, width: r.width + 8, height: Math.max(1, r.height - 4) };
    };
    for (const t of targets.values()) probe.watch(`hdr:${t.key}`, () => box(t.el));
    probe.onSample((key, smp) => {
      const t = key.startsWith('hdr:') ? targets.get(key.slice(4)) : null;
      if (!t) return;
      const lum = smp.p30;
      const was = t.el.dataset.ink || 'light';
      const ink = was === 'dark' ? (lum < HDR_LIGHT_BELOW ? 'light' : 'dark') : (lum > HDR_DARK_ABOVE ? 'dark' : 'light');
      header.setInk(t.el, ink);
      // The soft dark pool under light ink, only as strong as this backdrop needs (none over dark
      // rock or the blue-hour sky, none under dark ink). The navigation's pool is one ellipse: as soon as
      // one of its words is dark-inked it is switched off (it would grey the sky under that word),
      // and the light-inked words carry their own, wider halo instead (--need on the element).
      need.set(t.key, ink === 'dark' ? -1 : smoothstep(0.025, 0.15, smp.p85));
      let poolName = 0, poolNav = 0, mixed = false;
      for (const [k, v] of need) {
        if (k === 'name') poolName = Math.max(0, v);
        else if (v < 0) mixed = true;
        else poolNav = Math.max(poolNav, v);
      }
      headerEl.style.setProperty('--pool-name', poolName.toFixed(2));
      headerEl.style.setProperty('--pool-nav', mixed ? '0' : poolNav.toFixed(2));
      for (const [k, v] of need) {
        const el = targets.get(k).el;
        const n = mixed && k !== 'name' && v > 0 ? v.toFixed(2) : '';
        if (el.style.getPropertyValue('--need') !== n) { if (n) el.style.setProperty('--need', n); else el.style.removeProperty('--need'); }
      }
    });
  }

  // ---------------------------------------------------------------- router
  let sectionCoverage = 0, surface = 'scene', activeId = null, routeId = null;
  const router = createRouter({
    env, content, root: sectionRoot,
    ctx: { env, content, layout: ctx.layout, THREE: ctx.THREE, camera: ctx.camera, getModule: ctx.getModule },
    isBlocked: () => isAnyPopoverOpen() || list.isOpen(),
    onState: ({ id, coverage, surface: kind }) => {
      const opened = id && id !== activeId;
      sectionCoverage = coverage;
      surface = kind || 'scene';
      activeId = id || null;
      header.setCurrent(id);
      syncOverlay();
      scheduleZones();
      if (id) {
        labels.show(null);
        if (!loader.revealed()) loader.showPoster();   // light text needs the painted view behind it
        const sec = (content.sections || []).find((x) => x.id === id);
        if (sec && opened) announce(sec.title);
      }
    },
  });

  // ---------------------------------------------------------------- overlay + inert
  function syncOverlay() {
    // (Part T: the Overview's slot shows the scene live, never a held frame: listview.js coverage())
    const v = list.isOpen() ? list.coverage() : (sectionCoverage || 0);
    env.overlay = Math.round(v * 1000) / 1000;
  }
  const underList = () => [headerEl, sectionRoot, labelsEl, horizonEl, document.getElementById('story-keys'), document.getElementById('loader'), document.querySelector('.ld-foot')].filter(Boolean);
  function setInert(on) { for (const el of underList()) { if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); } }

  let autoList = false;            // opened by a narrow window, closed again when it widens
  list.configure({
    canClose: !fallback,
    fallbackReason: null,
    onOpen: () => { setInert(true); header.closePopovers(); syncOverlay(); },
    onCoverage: () => syncOverlay(),
    onClose: () => {
      autoList = false;
      setInert(false);
      syncOverlay();
      if (!loader.revealed()) loader.showPoster();
      if (html.dataset.intro === 'list') html.dataset.intro = 'quick';
    },
  });

  // ---------------------------------------------------------------- env.ui: the UI's zones on screen
  // The animals (env team) keep out of these boxes. Measured from the registered content
  // (shared.js registerContent), else from the open section's visible blocks; rAF-batched.
  let zonesRaf = 0, zonesTimer = 0;
  function zonesNow() {
    zonesRaf = 0;
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
    let rects = [];
    if (activeId) {
      rects = contentRects(sectionRoot, { padded: false });
      if (!rects.length) {
        const layer = sectionRoot.querySelector('.section-layer:not(.is-leaving) .sx');
        if (layer) for (const c of layer.children) {
          if (c.matches('canvas, .ui-backlink, [hidden]')) continue;
          const r = c.getBoundingClientRect();
          if (r.width > 1 && r.height > 1 && r.width * r.height < W * H * 0.9) rects.push(r);
        }
      }
    }
    const zones = rects.slice(0, ZONES_MAX).map((r) => ({
      x0: +Math.max(0, r.left / W).toFixed(3), y0: +Math.max(0, r.top / H).toFixed(3),
      x1: +Math.min(1, r.right / W).toFixed(3), y1: +Math.min(1, r.bottom / H).toFixed(3),
    })).filter((z) => z.x1 > z.x0 && z.y1 > z.y0);
    env.ui = { activeSection: activeId, surface: activeId ? surface : null, zones };
  }
  function scheduleZones() {
    if (!zonesRaf) zonesRaf = requestAnimationFrame(zonesNow);
    // once more after the entrance has settled (reveals move blocks by a few px)
    clearTimeout(zonesTimer);
    zonesTimer = setTimeout(() => { if (!zonesRaf) zonesRaf = requestAnimationFrame(zonesNow); }, 760);
  }
  env.ui = { activeSection: null, surface: null, zones: [] };
  off.push(onContentChange(scheduleZones));
  off.push(() => { cancelAnimationFrame(zonesRaf); clearTimeout(zonesTimer); });

  // ---------------------------------------------------------------- the horizon hairline
  let hz = { id: null, on: false }, hzTimer = 0;
  // The line is always ON the horizon: its y (style.top = horizonY()) never animates; only the span
  // (translateX + scaleX) and the opacity glide. A line that was off appears in place (its span set
  // without a transition, then faded in), and turns off by fading where it is.
  function paintHorizon() {
    if (!hz.on) { horizonEl.classList.remove('is-on'); return; }
    const W = innerWidth;
    const x0 = Math.max(0, Number.isFinite(hz.x0) ? hz.x0 : 0), x1 = Math.min(W, Number.isFinite(hz.x1) ? hz.x1 : W);
    horizonEl.style.setProperty('--hz-a', String(Number.isFinite(hz.a) ? hz.a : 0.5));
    horizonEl.dataset.ink = hz.ink === 'light' || hz.ink === 'dark' ? hz.ink : (Number(env.night) > 0.5 || env.phase === 'blue' ? 'light' : 'dark');
    horizonEl.style.top = `${horizonY().toFixed(1)}px`;
    const span = `translateX(${x0.toFixed(1)}px) scaleX(${(Math.max(1, x1 - x0) / Math.max(1, W)).toFixed(4)})`;
    if (horizonEl.classList.contains('is-on')) { horizonEl.style.transform = span; return; }
    horizonEl.style.transition = 'none';
    horizonEl.style.transform = span;
    void horizonEl.offsetWidth;                          // commit the span before the fade starts
    horizonEl.style.transition = '';
    horizonEl.classList.add('is-on');
  }
  on('ui:horizon', (d) => {
    if (!d || !d.id || d.id !== routeId) return;      // only the section on screen (or arriving)
    clearTimeout(hzTimer);
    hz = { ...d, on: d.on !== false };                // {id, x0, x1, a?, ink?} — on unless on: false
    paintHorizon();
  });
  on('section:changed', (d) => {
    const id = (d && d.id) || null;
    routeId = id;
    clearTimeout(hzTimer);
    if (!id) { hz = { id: null, on: false }; paintHorizon(); return; }
    // the incoming section has a moment to claim the line (it then glides there); else it fades
    if (hz.on && hz.id !== id) hzTimer = setTimeout(() => { if (hz.id !== routeId) { hz = { id: null, on: false }; paintHorizon(); } }, HORIZON_GRACE_MS);
  });
  off.push(() => clearTimeout(hzTimer));

  // ---------------------------------------------------------------- sound before / after the reveal
  const ldSound = document.querySelector('.ld-sound');
  function paintLoaderSound() {
    if (!ldSound) return;
    ldSound.setAttribute('aria-pressed', s.sound ? 'true' : 'false');
    const label = ldSound.querySelector('.ld-sound-label');
    if (label) label.textContent = s.sound ? 'Sound on' : 'Sound off';
    const waves = ldSound.querySelector('.ld-sound-waves');
    if (waves) waves.setAttribute('opacity', s.sound ? '1' : '.25');
  }
  if (ldSound) {
    ldSound.dataset.live = '1';
    listen(ldSound, 'click', () => store.set({ sound: !s.sound }));
  }
  store.onChange((_, changed) => { if (changed.includes('sound')) paintLoaderSound(); });
  paintLoaderSound();

  // ---------------------------------------------------------------- phase tokens
  let tokenClock = TOKEN_INTERVAL, lastTokens = '', lastPhase = '';
  const K = { dawn: env.phase === 'dawn' ? 1 : 0, blue: env.phase === 'blue' ? 1 : 0 };
  // While the Contact world is up it keeps one look whatever the cove's hour (BRIEF_V9 Addendum 2), so the
  // header's ink set does too: it eases to the row the world asks for (env.worldLum, 'blue': a dusk).
  const heldPhase = () => (env.world && env.world.name === 'contact' && (env.worldLum === 'blue' || env.worldLum === 'dawn') ? env.worldLum : env.phase);
  const ease = (key) => {
    K[key] += ((heldPhase() === key ? 1 : 0) - K[key]) * DAWN_EASE;
    if (K[key] < 0.002) K[key] = 0; else if (K[key] > 0.998) K[key] = 1;
  };
  function syncTokens() {
    const w = weights(env);
    ease('dawn'); ease('blue');
    const ink = mixRGB(TOKENS.ink, w, K);
    const inkL = mixRGB(TOKENS.inkLight, w, K);
    let accent = [0, 1, 2].map((i) => mix(TOKENS.accent, w, i, K));
    const k = env.keyColor;
    if (k && Number.isFinite(k.r)) {
      const c = [srgb(Math.max(0, k.r)), srgb(Math.max(0, k.g)), srgb(Math.max(0, k.b))];
      const m = Math.max(c[0], c[1], c[2]);
      if (m > 0.001) accent = accent.map((a, i) => a + ((c[i] / m) * 255 - a) * ACCENT_TOWARD_KEY);
    }
    accent = accent.map((a) => Math.round(Math.min(255, Math.max(0, a))));
    const veil = mixRGB(TOKENS.veil, w, K);
    const veilA = mix(TOKENS.veil, w, 3, K).toFixed(3);
    const v6 = Object.fromEntries(Object.entries(INK).map(([key, table]) => [key, mixRGB(table, w, K)]));
    const ember = EMBER;
    const sig = `${w.day.toFixed(2)}|${w.golden.toFixed(2)}|${K.dawn.toFixed(2)}|${K.blue.toFixed(2)}|${ink}|${inkL}|${accent}|${veil}|${veilA}`;
    if (sig === lastTokens) return;
    lastTokens = sig;
    const st = html.style;
    st.setProperty('--day', w.day.toFixed(3));
    st.setProperty('--golden', w.golden.toFixed(3));
    st.setProperty('--dark', w.night.toFixed(3));
    st.setProperty('--dawn', K.dawn.toFixed(3));
    st.setProperty('--blue', K.blue.toFixed(3));
    st.setProperty('--ink-rgb', ink.join(' '));
    st.setProperty('--ink-light-rgb', inkL.join(' '));
    st.setProperty('--accent-rgb', accent.join(' '));
    st.setProperty('--veil-rgb', veil.join(' '));
    st.setProperty('--veil-a', veilA);
    st.setProperty('--i-dark', v6.dark.join(' '));
    st.setProperty('--i-light', v6.light.join(' '));
    st.setProperty('--i-pale', v6.pale.join(' '));
    st.setProperty('--i-shade', v6.shade.join(' '));
    st.setProperty('--i-acc', v6.acc.join(' '));
    st.setProperty('--i-acc-d', v6.accD.join(' '));
    st.setProperty('--i-paper', v6.paper.join(' '));
    st.setProperty('--i-ember', ember.join(' '));
  }
  function syncPhase() {
    const live = currentPhase(env);
    const shown = s.time === 'auto' ? live : s.time;
    header.setPhase(shown);
    panel.setLivePhase(live);
    if (loader.revealed() && live !== lastPhase) { lastPhase = live; html.dataset.phase = live; }
  }
  function syncHorizonVar() {
    html.style.setProperty('--horizon-px', `${Math.round(horizonY())}px`);
  }

  // ---------------------------------------------------------------- reveal
  let revealed = false;
  async function reveal() {
    if (revealed) return;
    revealed = true;
    await restoreReady();
    loader.reframe();
    await loader.ready();
    endRestore();
    // (2026-12-02) the loader has gone: whatever is on screen (the cove, or a world opened from its address) gets its
    // strong blow now, as after a transition (js/worlds/worlds.js arrived)
    env.emit('app:revealed', {});
    if (!(env.flags && env.flags.autostart)) env.emit('app:enter', { sound: !!s.sound });
  }

  // ---------------------------------------------------------------- v11z: reload / deep-link restore
  // index.html's boot marks a page that opens ON a route (html[data-restore="hold"]: a section's #hash, or a reloaded
  // Overview / Resume): the loader covers every layer and every UI root stays invisible (UI:RESTORE in index.html).
  // The reveal waits until the route is truly on screen beneath the loader: a world (html[data-restore-world], whose
  // still the loader shows) until it is up and drawing steady frames (its first ones compile and upload); then the
  // loader fades to it and the UI fades in after. A world that cannot come (it failed to load or enter, or never came)
  // and a sub-route that names nothing (router.js) send the visitor home instead, the address cleared.
  const RESTORE_MAX_MS = 15000;      // after app:ready: a world that is not up by then is given up (home)
  let restoreWorld = html.dataset.restore === 'hold' ? html.dataset.restoreWorld || null : null;
  function restoreHome(why) {
    if (!restoreWorld) return;
    console.warn(`[ui] #${restoreWorld} could not be restored (${why}): the cove instead`);
    restoreWorld = null;
    loader.useCove();
    if (router.current()) router.home();
  }
  if (restoreWorld) {
    on('world:changed', (d) => { if (restoreWorld && d && !d.name && d.from === restoreWorld) restoreHome('the world failed'); });
    on('section:changed', (d) => { if (restoreWorld && !(d && d.id)) { restoreWorld = null; loader.useCove(); } });   // (router went home)
  }
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
  /** `need` consecutive animation frames under 34 ms apart (≤ maxMs): a world's first frames build programs and
   *  upload textures; the loader leaves only once frames come steadily, so its fade never stutters */
  async function steady(need, maxMs) {
    const t0 = performance.now();
    let last = await nextFrame(), ok = 0;
    while (ok < need && last - t0 < maxMs) {
      const t = await nextFrame();
      ok = t - last < 34 ? ok + 1 : 0;
      last = t;
    }
  }
  async function restoreReady() {
    if (html.dataset.restore !== 'hold') return;
    const t0 = performance.now();
    while (restoreWorld) {
      const w = env.world;
      if (w && w.name === restoreWorld && w.state === 'up') break;
      if (performance.now() - t0 > RESTORE_MAX_MS) { restoreHome('timed out'); break; }
      await nextFrame();
    }
    await steady(restoreWorld ? 6 : 3, 3000);
  }
  function endRestore() {
    restoreWorld = null;
    if (html.dataset.restore !== 'hold') return;
    html.dataset.restore = 'reveal';                 // the UI fades in (.6 s), now that the loader has gone
    setTimeout(() => {
      delete html.dataset.restore; delete html.dataset.restoreWorld; delete html.dataset.stillWorld;
      html.style.removeProperty('--still-bg');
    }, 700);
  }

  function enterFallback(reason) {
    delete html.dataset.restore;                     // (v11z) the page version must be seen
    loader.hide();
    if (ldSound) ldSound.hidden = true;
    headerEl.hidden = true;
    list.configure({ canClose: false, fallbackReason: reason || null });
    list.open({ instant: true });
    syncOverlay();
  }

  // ---------------------------------------------------------------- events
  on('app:progress', (d) => { if (d && typeof d.value === 'number') loader.progress(d.value); });
  on('app:ready', () => {
    const hasAudio = !!(ctx.getModule && ctx.getModule('audio'));
    panel.setAudioAvailable(hasAudio);
    if (!hasAudio && ldSound) ldSound.hidden = true;
    panel.syncQuality();
    reveal();
  });
  on('app:fallback', (d) => { enterFallback(d && d.reason); if (d && d.reason === 'mobile') phoneMusic(); });

  // Phones get the owner's track too (on at every visit, like the cove; 2026-11-20), with a switch in
  // the page's bar. Only js/audio/audio-music.js is loaded (no three, no ambience). It starts where the
  // browser allows autoplay, else on the first tap or key press (scrolling is not a gesture).
  let phoneMusicStarted = false;
  function phoneMusic() {
    if (phoneMusicStarted) return;
    phoneMusicStarted = true;
    import('../audio/audio-music.js').then(({ createMusic }) => {
      const music = createMusic({ volumes: s.volumes, disabled: !!(env.flags && env.flags.nosound) });
      const paint = () => list.setMusic({ on: !!s.music, onToggle: () => store.set({ music: !s.music }) });
      store.onChange((_, changed) => {
        if (changed.includes('volumes')) music.setVolumes(s.volumes);
        if (changed.includes('music')) { music.want(s.music); paint(); }
      });
      music.want(s.music);
      paint();
      env.music = music;                       // dev inspection (env.music.state()); the cove uses __app.modules.audio
    }).catch((err) => console.warn('[ui] music unavailable:', err));
  }
  on('quality:changed', () => panel.syncQuality());
  const refresh = () => { if (probe) probe.refresh(); };
  // Very wide windows show a pillarboxed picture (env.view.frame): the header and the loader's
  // foot line sit over the picture, not over the bars.
  function syncFrame() {
    const f = env.view && env.view.frame;
    const l = f && Number.isFinite(f.x0) ? Math.max(0, f.x0) * innerWidth : 0;
    const r = f && Number.isFinite(f.x1) ? Math.max(0, 1 - f.x1) * innerWidth : 0;
    html.style.setProperty('--frame-l', `${Math.round(l)}px`);
    html.style.setProperty('--frame-r', `${Math.round(r)}px`);
  }
  const relayout = () => { refresh(); syncFrame(); syncHorizonVar(); paintHorizon(); scheduleZones(); };
  syncFrame();
  syncHorizonVar();
  on('resize', relayout);
  on('view:changed', () => { relayout(); if (!loader.revealed()) loader.reframe(); });
  on('settings:changed', (d) => { if (d && d.changed && d.changed.includes('time')) refresh(); });
  // the hover label, and the cloud cursor's hover state over a scene hotspot (styles.css "Cloud cursor":
  // html.cursor-hot swaps the canvas to the hover cloud; interaction.js clears the hover on every change)
  on('hotspot:hover', (d) => {
    const id = d && d.id != null ? d.id : null;
    labels.show(id);
    html.classList.toggle('cursor-hot', id != null);
  });
  on('section:param', () => scheduleZones());

  // ---------------------------------------------------------------- keyboard
  listen(window, 'keydown', (e) => {
    if (e.defaultPrevented || e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (header.closePopovers({ focus: true })) { e.preventDefault(); return; }
    if (list.isOpen()) { if (list.close()) e.preventDefault(); return; }
    if (router.current()) { e.preventDefault(); router.up(); }
  });

  // ---------------------------------------------------------------- narrow windows → the page
  const narrow = matchMedia('(max-width: 759px)');
  listen(narrow, 'change', () => {
    if (fallback) return;
    if (narrow.matches && !list.isOpen()) { list.open(); autoList = true; }
    else if (!narrow.matches && autoList && list.isOpen()) list.close();
  });

  // ---------------------------------------------------------------- start
  // v11 (BRIEF_V11 E.6): "← Back to the cove", the one shared way home from every world (js/ui/world-back.js)
  const worldBack = fallback ? null : createWorldBack({ env, router, content });
  if (worldBack) off.push(() => worldBack.dispose());
  // the drawn cloud cursor (js/ui/cloud-cursor.js; the CSS image cursor stays its fallback)
  const cloudCursor = createCloudCursor();
  off.push(() => cloudCursor.dispose());
  if (fallback) enterFallback(null);              // 'app:fallback' {reason} follows from main
  else {
    if (list.isOpen()) setInert(true);               // the boot script already opened it
    if (html.dataset.intro === 'list' && narrow.matches) autoList = true;
    router.start();
    router.preload();                                 // fetch the sections module while the world loads
  }
  syncTokens();
  syncOverlay();
  if (ctx.progress) ctx.progress(1);

  function update(dt) {
    tokenClock += dt || 0;
    if (tokenClock >= TOKEN_INTERVAL) {
      tokenClock = 0;
      syncTokens();
      syncPhase();
      if (!loader.revealed()) loader.reframe();
    }
    labels.update(!loader.revealed() || !!router.current() || list.isOpen());
    if (probe && html.dataset.stage === 'live' && !list.isOpen()) probe.update(dt);
  }

  function dispose() {
    off.forEach((fn) => fn());
    off.length = 0;
    router.dispose();
    header.dispose();
    if (probe) probe.dispose();
    if (instance === api) instance = null;
  }

  const api = { update, dispose, router, backdrop: probe, openList: () => list.open({ push: true }) };
  instance = api;
  return api;
}
