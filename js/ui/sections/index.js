// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · sections/index.js — the section experiences (Experience, Projects, Art,
//  Notes, Contact) mounted into the shell's router, each composed with the one fixed
//  view of the cove ("The horizon is the page", v6). Contract: ARCHITECTURE.md §11.
//
//  export createSections(ctx) → {
//    ids,                                   // ['experience', 'projects', …] (content.sections order)
//    render(id, root, opts) → handle | null
//    projectSlug(project)                   // URL slug for #projects/<slug> (list view can reuse it)
//  }
//  ctx (all optional): { env, content, layout } — defaults to the shared modules.
//  opts (from router.js): { param, env, up() (one level up, history-aware), upLabel() ('Back to the
//    cove' | 'Back to Projects' | …), switching (another section is fading out: start 120 ms late),
//    close() (to the cove; kept for old callers) }
//
//  handle = {
//    destroy(),                 // remove everything, stop timers / listeners
//    coverage, surface,         // getters: 0..1 of the scene covered; 'scene' | 'sheet' | 'wall'
//    focusTarget,               // the section root (role=region, named by its title): the first Tab
//                               // reaches the focus-only "Back to …" link, then the content
//    update(param),             // the router calls it when only the sub-route changed (Back /
//                               // forward, a dismissal one level up): → view.setParam(param)
//    back() → bool,             // @deprecated (the router's up() replaces it)
//  }
//
//  Rendering: `root` is the router's full-viewport layer. Each section mounts one `.sx.sx--<id>`
//  element (pointer-events only on its content, so the scene stays visible and clickable).
//  Esc, browser Back and the active nav item go up one level; a click on bare landscape does too in
//  Art (router.js dismissal) but never in a world (Contact, Experience, Notes: owner 2026-11-22, only
//  "Jester Yang", Esc and the lower-left "Back to the cove" leave one; their inner layers have their own
//  ×). The first child of every section is the focus-only "Back to the cove" link (its words follow the
//  level: "Back to Notes" …). Projects (projects.js) is no longer routed on the desktop (content.sections
//  desktop: 'notes'); its module stays for the reading kit sections/notes.js builds on.
//
//  Each view module is `export default (kit, param) → { coverage?, surface?, focusTarget?,
//  setParam?(p) (apply p WITHOUT touching history), back?(), onKey?(e) → bool, destroy?() }`,
//  built with the kit:
//    el, id, env, layout, data (the site's words: ctx.content, else js/content.js), instant (skip
//    entrance motion on a quick re-open),
//    enterDelay (ms: 120 while another section fades out — shared.reveal() adds it on its own),
//    listen / on / cleanup (auto-released), onLayout(fn) (resize, view:changed, fonts),
//    onTone(fn) (time of day, called at once), onPhase(fn) (at each phase boundary: re-place
//    light-avoiding blocks then, never while being read), tone, projector (world / reference frame
//    → screen, see shared.js), setCoverage(v, {surface}), route(param, {replace}) (a sub-route
//    chosen inside the section: pushState + 'section:param'), up() (one level up, as a dismissal),
//    content(el, {pad}) (registerContent, released with the section — the data is kit.data),
//    surface(el) (a full-screen element of the section that counts as outside), ink(el, {size,
//    rect}) (per-block ink kept up to date on layout and phase changes), horizon(opts | null) (the
//    shell's horizon hairline: { x0, x1 } px span, a = opacity, ink 'dark' | 'light' — it always lies
//    ON the horizon (horizonY()): only its span and opacity glide; persists across switches),
//    close() (@deprecated: straight to the cove; up() is the dismissal).
//
//  env read: day, sunset, night, keyColor (tone), phase, camera + THREE + view (projection: refRect,
//  frame, horizonY), hotspots (object boxes), motion ('still' → plain fades), on/emit.
//  env written: none.  <html data-immersive="1"> while the Art viewer is open (art.js).
//  Events emitted: section:param {id, param}, section:coverage {id, coverage, surface},
//  ui:horizon {id, on, x0, x1, a, ink}.
//  Events handled: tod:changed, phase:changed, resize, view:changed; window popstate / resize.
// ─────────────────────────────────────────────────────────────────────────────
import contentDefault from '../../content.js';
import * as layoutDefault from '../../layout.js';
import { h, toneOf, applyTone, makeProjector, projectSlug, bindEnv, setEntranceDelay, registerContent, registerSurface, applyInk, MOTION } from './shared.js';
import experience from './experience.js';
import projects from './projects.js';
import art from './art.js';
import notes from './notes.js';
import contact from './contact.js';
import music from './music.js';

const VIEWS = { experience, projects, art, notes, contact, music };
const TONE_POLL_MS = 450;          // fallback re-tone cadence when lighting emits no events
const REOPEN_WINDOW_MS = 900;      // a quick re-render of the same section skips the entrance motion

let lastClosed = { id: null, at: 0 };

/** Parse '#art/bd-03' → { id: 'art', param: 'bd-03' }. */
function parseHash(hash = location.hash) {
  const m = /^#([a-z]+)(?:\/(.+))?$/.exec(hash || '');
  let param = null;
  try { param = m && m[2] ? decodeURIComponent(m[2]) : null; } catch { param = m ? m[2] : null; }
  return m ? { id: m[1], param } : { id: null, param: null };
}

export function createSections(ctx = {}) {
  const content = ctx.content || contentDefault;
  const layout = ctx.layout || layoutDefault;
  const ids = (content.sections || []).map((s) => s.id).filter((id) => VIEWS[id]);
  const titleOf = (id) => ((content.sections || []).find((s) => s.id === id) || {}).title || id;

  function render(id, root, opts = {}) {
    const view = VIEWS[id];
    if (!view || !root) return null;
    const env = opts.env || ctx.env || window.__env || null;
    bindEnv(env, layout);
    const close = typeof opts.close === 'function' ? opts.close : () => {};
    const up = typeof opts.up === 'function' ? opts.up : close;
    const upLabel = typeof opts.upLabel === 'function' ? opts.upLabel : () => 'Back to the cove';
    const instant = lastClosed.id === id && performance.now() - lastClosed.at < REOPEN_WINDOW_MS;
    const enterDelay = opts.switching && !instant ? MOTION.switchIn : 0;

    // ------------------------------------------------------------ the kit each view builds with
    const cleanups = [];
    const layoutFns = [];
    const toneFns = [];
    const el = h('div', { class: `sx sx--${id}`, 'data-section': id, role: 'region', 'aria-label': titleOf(id), tabindex: '-1' });
    // Keyboard: the first stop is a focus-only way back (no close button is ever drawn).
    const backLink = h('a', { class: 'ui-backlink', href: location.pathname + location.search }, upLabel());
    backLink.addEventListener('click', (e) => { e.preventDefault(); up(); });
    el.append(backLink);
    root.append(el);
    let coverage = 0.3, surface = 'scene';
    let destroyed = false;

    const kit = {
      id, el, env, layout, data: content, instant, close, enterDelay,
      listen(target, type, fn, o) { if (!target) return; target.addEventListener(type, fn, o); cleanups.push(() => target.removeEventListener(type, fn, o)); },
      on(name, fn) { if (env && typeof env.on === 'function') cleanups.push(env.on(name, fn)); },
      cleanup(fn) { cleanups.push(fn); },
      onLayout(fn) { layoutFns.push(fn); },
      onTone(fn) { toneFns.push(fn); try { fn(kit.tone); } catch (err) { console.error('[sections] tone', err); } },
      onPhase(fn) {
        let phase = env && env.phase;
        kit.on('phase:changed', () => { if (env.phase !== phase) { phase = env.phase; try { fn(phase); } catch (err) { console.error('[sections] phase', err); } } });
      },
      tone: toneOf(env),
      projector: makeProjector(env, layout),
      setCoverage(v, { surface: kind } = {}) {
        const c = Math.min(1, Math.max(0, +v || 0));
        const k = kind || surface;
        if (Math.abs(c - coverage) < 1e-3 && k === surface) return;
        coverage = c; surface = k;
        if (env && env.emit) env.emit('section:coverage', { id, coverage: c, surface: k });
      },
      /** Write a sub-route (#id/param) without triggering the shell's router. An entry opened from
       *  the section's index is marked `stacked` (its parent lies right below it in history), so a
       *  dismissal one level up can simply go Back. */
      route(param, { replace = false } = {}) {
        const hash = `#${id}${param ? '/' + String(param).split('/').map(encodeURIComponent).join('/') : ''}`;   // a sub-route's '/' stays a slash
        if (location.hash !== hash) {
          const st = history.state || {};
          const stacked = replace ? !!st.stacked : !!(param && !currentParam);
          try { history[replace ? 'replaceState' : 'pushState']({ section: id, param: param || null, stacked }, '', hash); } catch { /* sandboxed */ }
        }
        currentParam = param || null;
        if (env && env.emit) env.emit('section:param', { id, param: param || null });
      },
      up() { up(); },
      content(node, o) { const off = registerContent(node, o); cleanups.push(off); return node; },
      surface(node) { const off = registerSurface(node); cleanups.push(off); return node; },
      /** Per-block ink (shared.applyInk) now, after every layout and at each phase boundary (the
       *  colour change crossfades slowly in CSS). opts: { size: 'large' | 'body', rect() }. */
      ink(node, o = {}) {
        if (!node) return node;
        const run = () => { if (node.isConnected) applyInk(node, { size: o.size, rect: typeof o.rect === 'function' ? o.rect() : null }); };
        run();
        layoutFns.push(run);
        kit.onPhase(run);
        return node;
      },
      /** The shell's hairline on the horizon: only the span (x0, x1 px), opacity (a) and ink are the
       *  section's; its y is always horizonY() (any y given is ignored). null hands it back. */
      horizon(o) {
        if (!env || !env.emit) return;
        env.emit('ui:horizon', o ? { id, on: true, x0: o.x0, x1: o.x1, a: o.a, ink: o.ink } : { id, on: false });
      },
    };

    // ------------------------------------------------------------ tone
    let toneSig = '';
    function retone(force) {
      const t = toneOf(env);
      const sig = `${t.day.toFixed(3)}|${t.golden.toFixed(3)}|${t.night.toFixed(3)}|${t.skyDark.toFixed(3)}|${t.accent.map(Math.round).join(',')}`;
      if (!force && sig === toneSig) return;
      toneSig = sig;
      kit.tone = t;
      applyTone(el, t);
      for (const fn of toneFns) { try { fn(t); } catch (err) { console.error('[sections] tone', err); } }
    }
    retone(true);
    kit.on('tod:changed', () => retone());
    const poll = setInterval(() => retone(), TONE_POLL_MS);
    cleanups.push(() => clearInterval(poll));

    // ------------------------------------------------------------ layout (resize → re-project)
    let layoutRaf = 0;
    const relayout = () => {
      cancelAnimationFrame(layoutRaf);
      // two frames: let main + the camera module apply the new aspect first
      layoutRaf = requestAnimationFrame(() => { layoutRaf = requestAnimationFrame(() => { for (const fn of layoutFns) { try { fn(); } catch (err) { console.error('[sections] layout', err); } } }); });
    };
    kit.listen(window, 'resize', relayout);
    kit.on('resize', relayout);
    kit.on('view:changed', relayout);      // the camera module's aspect policy re-framed the view
    cleanups.push(() => cancelAnimationFrame(layoutRaf));

    // ------------------------------------------------------------ build the view
    let currentParam = opts.param || null;
    let api = {};
    setEntranceDelay(enterDelay);
    try {
      api = view(kit, opts.param || null) || {};
    } catch (err) {
      console.error(`[sections] ${id} failed to render:`, err);
      el.append(h('p', { class: 'sx-error' }, 'This section could not be displayed. ', h('a', { href: '?list=1' }, 'Open the page version')));
    }
    if (Number.isFinite(api.coverage)) coverage = api.coverage;
    if (api.surface) surface = api.surface;
    for (const fn of layoutFns) { try { fn(); } catch (err) { console.error('[sections] layout', err); } }
    setEntranceDelay(0);
    // A second pass once web fonts have arrived (metrics change the composition).
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed) relayout(); });

    // ------------------------------------------------------------ sub-routes: back / forward
    function update(param) {
      param = param || null;
      if (param === currentParam) return;
      currentParam = param;
      if (api.setParam) { try { api.setParam(param); } catch (err) { console.error('[sections] setParam', err); } }
    }
    kit.listen(window, 'popstate', () => {
      const r = parseHash();
      if (r.id === id) update(r.param);
    });
    // Views report their sub-route changes so `update` stays idempotent; the back link names the level.
    kit.on('section:param', (d) => {
      if (!d || d.id !== id) return;
      currentParam = d.param || null;
      backLink.textContent = upLabel();
    });

    // Keys the view wants (←/→ in the painting viewer…) come first; Escape itself is the shell's
    // (ui.js → router.up()), unless the view consumes it (onKey → true).
    kit.listen(window, 'keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el.closest('[inert]')) return;   // v11: kept beneath an overlay section (router.js): keys are the overlay's
      if (api.onKey && api.onKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, { capture: true });

    // ------------------------------------------------------------ handle
    return {
      get coverage() { return coverage; },
      get surface() { return surface; },
      get focusTarget() { return el; },
      update(param) { update(param); backLink.textContent = upLabel(); },
      back() { return !!(api.back && api.back()); },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        lastClosed = { id, at: performance.now() };
        try { if (api.destroy) api.destroy(); } catch (err) { console.error('[sections] destroy', err); }
        for (const fn of cleanups.splice(0)) { try { fn(); } catch { /* ignore */ } }
        el.remove();
      },
    };
  }

  return { ids, render, projectSlug };
}

export { projectSlug };
export default createSections;
