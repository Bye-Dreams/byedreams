// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · router.js — sections are UI only (ARCHITECTURE §10–11). The URL is
//  the source of truth: #experience, #art, #art/<id>, #notes, #notes/<slug>, #contact (no hash = the cove
//  alone). FOLDED sections (content.sections[].desktop, content-helpers foldedInto(): since 2026-11-22
//  Projects -> Notes, owner: "no more project section, that will be just our Notes section") are not routes on
//  the desktop: #projects and #projects/<slug> are rewritten (replaceState) to #notes/<slug>, the project's
//  own note (content.projectNotes; an unknown or missing slug: the first project note). A retired route
//  (RETIRED: #about, v10) is rewritten to the cove's address and opens nothing.
//  A sub-route that names nothing (such as the retired #contact/essay, v10) lands on its section.
//
//  v11 (docs/AUDIT_V11.md §Contracts):
//    • Scene-first worlds: #contact = the hill alone, #contact/write = the words + form over it (STATES
//      below: a sub-route naming a state, not an item); #notes = the canopy alone, #notes/<slug> = the
//      reader on that note. One level up from the UI state is the scene (kit.route(param) from the view
//      pushes a 'stacked' entry, so up() is history.back()); from the scene, the cove.
//    • Overlay sections (worlds.js overlaySections: Art): opened over a section, that section is KEPT
//      beneath (class is-under, inert, its handle alive, its world still up) and restored exactly when the
//      overlay closes (up(), Back, Esc, the section's own nav link). Opened from the cove they behave as
//      before. upLabel() then reads 'Back to <section title>'.
//
//  createRouter({ env, content, root, ctx, onState, isBlocked }) → {
//    start()                       open the section named by the URL (or ?section=) in place
//    open(id, param?)              pushState + render (switching cross-fades)
//    up() → bool                   ONE LEVEL UP — the single dismissal model (v6 "DISMISSAL"):
//                                  note → the canopy, painting → the wall,
//                                  any section → the cove. When the parent level is the history
//                                  entry right below (we pushed this one from it) it is history.back(),
//                                  so browser Back keeps meaning "one level up"; otherwise the parent
//                                  is pushed (deep links).
//    upLabel() → 'Back to the cove' | 'Back to Notes' | 'Back to the wall' | …
//    close()                       straight to the cove (pushState home)
//    current() → {id, param} | null,  coverage() → 0..1,  preload(),  dispose()
//  }
//    root       #section-root — full-viewport, click-through
//    ctx        passed to createSections(ctx) (js/ui/sections/index.js)
//    onState({ id, param, coverage, surface })   the orchestrator (ui.js): env.overlay, header, labels
//    isBlocked() → bool            ui.js: true while a popover or the list view owns the pointer
//
//  Each render gets its own full-size `.section-layer` inside root. Switching sections is a direct
//  crossfade: the old layer fades out in 220 ms (ease-in), the new one starts 120 ms in (the
//  sections' reveal() is offset by index.js). The shell's horizon hairline (ui.js) persists between
//  them. Going back to the cove is a gesture, not a blink: #section-root stays opaque while the
//  section's content blocks fade and sink 6 px toward the horizon (shared.dismissAnim, EASE_OUT,
//  260 ms, the block furthest from the horizon first, 20 ms apart); the rest of the layer (pools,
//  the Art wall's shade) fades with them; then the layer is removed. Reduced motion / Still: 160 ms.
//  History: one entry per level; entries we push carry `stacked: true` when their parent level
//  is the entry right below them (a section opened from the cove, a note opened from Notes).
//
//  NO DISMISSAL IN WORLDS (owner 2026-11-22: "instead of clicking anywhere will bring us back to the cove, only
//  either Jester Yang, Esc and the bottom left Back to the Cove will bring us back"): while the open section
//  shows a world (worlds.js hasWorld: Contact, Experience, Notes, at any of their levels) a click or tap on
//  empty space does nothing and no cursor cue offers a way back. Inner layers close by their own controls (the
//  Contact ×, the Experience ×, the Notes reader's ×), Esc and browser Back. Art's wall follows the same rule
//  (v11 Part H): the name, Esc, the header nav and the lower-left 'Back to …' (world-back.js, shown under Art
//  too) leave it; a click on the empty wall does nothing. SUPERSEDED for Art by v11 Part O: Art is an overlay,
//  so it keeps the outside click at both levels (on the wall it closes Art, back to the scene beneath; with one
//  painting open it goes back to the wall), shows no cursor cue (quietCue: the owner wants no guide text in Art)
//  and no lower-left 'Back to …' (world-back.js). The rest of this paragraph applies to Art and plain sections.
//  DISMISSAL (outside click; no close buttons anywhere): a primary-button press counts only when
//  pointerdown AND pointerup both land outside the registered content (shared.js registerContent:
//  bbox + 12 px; a section that registered nothing falls back to the boxes of its interactive
//  elements), the pointer moved < 6 px, no text was selected, ≥ 300 ms have passed since the level
//  opened, it is not on a storytelling object (env.hover: that click switches section instead) and
//  no popover / list view is open. A section-owned full-screen element marked [data-dismiss]
//  (shared.registerSurface: the Art wall's empty dark) counts as outside. The dismissing pointerup
//  never reaches the scene (no ripple, no pick; interaction.js gets a pointercancel to reset).
//  After 350 ms of rest outside content, the cursor cue names the destination (shared.js cueShow);
//  a section's own cue (shared.cue('Next')) takes priority. Once per browser session (the first
//  section opened), the cue appears at once on the first move over bare landscape and stays 1.6 s,
//  so a visitor who never pauses still learns that a click there goes back. Touch: no outside-click,
//  no cue.
//
//  Canonical URLs: a sub-route that names nothing (#art/99999, #notes/nope) is rewritten with
//  history.replaceState to its section (#art …); a section with
//  nothing to show (content-helpers onDesktop()) is rewritten to the plain view and never
//  opens — nor do 'section:request's for it (the sketchbook hotspot).
//  document.title follows the route: 'Jester Yang', 'Notes — Jester Yang', '<note (or project note)
//  title> — Jester Yang', 'Painting — Jester Yang', always as plain text (dom.js setDocTitle()).
//
//  Worlds (v9): a section with a world (#experience, #contact; js/worlds/worlds.js) is still opened,
//  switched and closed here; worlds.js follows 'section:changed' and runs its own transition, and the
//  section's DOM is rendered once worlds.gate(id) resolves (the world's reveal point; immediate for a
//  section without a world, never later than 2.5 s).
//
//  events handled: section:request {id, param?} (storytelling hotspots; while a section is open
//                  this switches directly), section:coverage {id, coverage, surface}, section:param {id, param}
//  events emitted: section:changed {id|null} (every open, switch and close — env.js keeps
//                  env.activeSection from it), ui:coverage {id, param, coverage, surface}
//                  (surface 'scene' | 'sheet' | 'wall': the pipeline lowers renderScale under sheets)
//  window: popstate, hashchange, pointerdown / pointermove / pointerup (capture), pointerout
// ─────────────────────────────────────────────────────────────────────────────
import { h, setDocTitle } from './dom.js';
import { onDesktop, foldedInto, desktopNotes } from './content-helpers.js';
import { contentRects, cueShow, cueHide, cueOverride, cueVisible, reducedMotion, dismissAnim, horizonY, MOTION, EASE_OUT, slugify } from './sections/shared.js';
import { worlds, overlaySections, hasWorld } from '../worlds/worlds.js';

const LEAVE_MS = 320;            // the outgoing layer's fade on a switch (styles.css .section-layer.is-leaving)
const STILL_MS = 160;            // reduced motion / Still: plain fades
const DISMISS = { pad: 12, move: 6, guard: 300, rest: 350 };
const HINT_MS = 1600;            // the once-per-session cue: shown at once, for this long
const HINT_KEY = 'grotto:cue-hinted';
const STAGGER_MAX = 8;           // the dismissal's stagger stops growing after this many blocks
const UP_LABEL = { notes: 'Back to Notes', art: 'Back to the wall', contact: 'Back to Contact', experience: 'Back to the sky', music: 'Back to the balcony' };
// v11 scene-first worlds: sub-routes that name a STATE of the section rather than an item. #contact is the
// hill alone, #contact/write opens the words and the form over it (#notes/<slug> is an item: the reader).
const STATES = { contact: ['write'],
  // (2026-12-03) #music = the balcony alone; #music/listen = at the record player; #music/stairs = the view from the stair
  music: ['listen', 'stairs'],
  // #experience/<role>: that star's preview; #experience/<role>/details: its reading column (the view checks the slug)
  experience: { includes: (p) => /^[a-z0-9-]{2,64}(\/details)?$/.test(p) } };
const RETIRED = new Set(['about']);   // sections the site no longer has (v10: About): old links land on the cove

export function parseRoute(hash, ids) {
  const m = /^#([a-z]+)(?:\/(.+))?$/.exec(hash || '');
  if (!m || !ids.includes(m[1])) return null;
  let param = null;
  try { param = m[2] ? decodeURIComponent(m[2]) : null; } catch { param = m[2] || null; }
  return { id: m[1], param };
}
const homeUrl = () => location.pathname + location.search;
// (each segment encoded: a sub-route's own '/' stays a slash, #experience/<role>/details)
const urlOf = (r) => (r ? `#${r.id}${r.param ? '/' + String(r.param).split('/').map(encodeURIComponent).join('/') : ''}` : homeUrl());

export function createRouter({ env, content, root, ctx, onState, isBlocked = () => false }) {
  const all = (content.sections || []).map((s) => s.id);
  // Read live (cheap): a section that has nothing to show, or that the desktop folds into another
  // (Projects -> Notes), is never a route, even if content changed.
  const ids = () => all.filter((id) => onDesktop(content, id));
  /** A folded section's address -> where it lives now ({ id: 'notes', param: <the project's note> }), or null. */
  function foldRoute(id, param) {
    const into = foldedInto(content, id);
    if (!into || !ids().includes(into)) return null;
    if (into !== 'notes') return { id: into, param: null };
    const pn = (content.projectNotes || []).filter((n) => n && n.slug);
    const hit = param ? pn.find((n) => n.slug === param) : null;
    const n = hit || pn[0] || null;
    return { id: 'notes', param: n && desktopNotes(content).some((x) => x.slug === n.slug) ? n.slug : null };
  }
  const siteName = (content.site && content.site.name) || document.title || '';
  const titleOf = (id) => ((content.sections || []).find((s) => s.id === id) || {}).title || id;
  const off = [];
  let cur = null;          // { id, param, layer, handle }
  let under = null;        // v11: the section kept beneath an overlay section (Art), hidden and inert
  let seq = 0;
  let opener = null;       // element focused before a section opened (focus returns there)
  let overOpener = null;   // v11: element focused when an overlay (Art) opened over a section (focus returns there too)
  let sectionsApi;         // undefined = not loaded yet, null = unavailable
  let loading = null;
  let levelAt = 0;         // when the current level opened (the dismissal's 300 ms guard)
  let backAt = 0;          // an up() that went history.back() and awaits its popstate (no double step)
  let restoring = null;    // v11z: the route start() restores under the loader (html[data-restore]), until apply() checked it

  function loadSections() {
    if (sectionsApi !== undefined) return Promise.resolve(sectionsApi);
    if (!loading) {
      loading = import('./sections/index.js')
        .then((m) => {
          const make = m.createSections || m.default;
          sectionsApi = typeof make === 'function' ? make(ctx) : null;
          return sectionsApi;
        })
        .catch((err) => {
          console.warn('[ui] sections module unavailable, showing placeholders:', err);
          sectionsApi = null;
          return null;
        });
    }
    return loading;
  }

  // ---------------------------------------------------------------- what a sub-route names
  /** The title of the item a sub-route names, or null when it names nothing. */
  function itemTitle(id, param) {
    if (!param) return null;
    if (id === 'art') {
      const p = ((content.art && content.art.pieces) || []).find((x) => x && x.id === param);
      return p ? 'Painting' : null; // the works carry no titles (owner's choice)
    }
    if (id === 'notes') { const n = desktopNotes(content).find((x) => x.slug === param); return n ? n.title : null; }
    if (STATES[id] && STATES[id].includes(param)) return titleOf(id);
    return null;
  }
  /** v11z: does a restored sub-route name something real? itemTitle() takes any role-shaped #experience/<slug> (the view
   *  checks it); a reload must not land on a section that quietly drops it, so roles are checked here against the content
   *  (the view's slugs: slugify(org) for a role, slugify(school) for Education, '-2' on a repeat). */
  function restorable(id, param) {
    if (!param) return true;
    if (!itemTitle(id, param)) return false;
    if (id !== 'experience') return true;
    const m = /^([a-z0-9-]+)(\/details)?$/.exec(param);
    if (!m) return false;
    const ed = content.education;
    const known = new Set([...(content.experience || []).map((r) => slugify(r && r.org)),
      ...(Array.isArray(ed) ? ed : ed ? [ed] : []).map((e) => slugify(e && e.school))].filter(Boolean));
    let k = m[1];
    while (!known.has(k) && /-2$/.test(k)) k = k.slice(0, -2);
    return known.has(k);
  }
  function setTitle(id, param) {
    if (document.documentElement.classList.contains('list-open')) return;   // the page version titles itself
    const parts = [];
    if (id) parts.push(itemTitle(id, param) || titleOf(id));
    parts.push(siteName);
    setDocTitle(parts.filter(Boolean).join(' — '));       // typesetting joiners / no-break spaces dropped
  }
  const stateOf = (route, stacked = false) => ({ section: route ? route.id : null, param: route ? route.param : null, stacked: !!stacked });
  /** Rewrite the current history entry to the canonical address of `route` (null = the view). */
  function canonicalise(route) {
    try { history.replaceState(stateOf(route, history.state && history.state.stacked), '', urlOf(route)); } catch { /* sandboxed */ }
  }
  /** A route from the URL, made canonical: unknown sub-routes drop to their section, unavailable
   *  sections to the plain view. Unknown hashes (#lv-top, someone's anchor) are left alone. */
  function routeFromLocation() {
    const fm = /^#([a-z]+)(?:\/(.+))?$/.exec(location.hash || '');
    if (fm && foldedInto(content, fm[1])) {               // #projects… -> the project's note in Notes
      let p = null;
      try { p = fm[2] ? decodeURIComponent(fm[2]) : null; } catch { p = fm[2] || null; }
      const to = foldRoute(fm[1], p);
      canonicalise(to);
      return to;
    }
    const r = parseRoute(location.hash, ids());
    if (r) {
      if (r.param && !itemTitle(r.id, r.param) && sectionsApi !== undefined) {
        // (an item is only certain to be named once the sections module has loaded)
        const fixed = { id: r.id, param: null };
        canonicalise(fixed);
        return fixed;
      }
      return r;
    }
    const m = /^#([a-z]+)(?:\/.*)?$/.exec(location.hash || '');
    if (m && (all.includes(m[1]) || RETIRED.has(m[1]))) canonicalise(null);   // a section with nothing to show, or retired
    return null;
  }

  function placeholder(id, layer) {
    const box = h('div', { class: 'section-placeholder', tabindex: '-1' },
      h('h2', null, titleOf(id)),
      h('p', null, 'This part of the cove isn’t ready yet. Everything is in the page version meanwhile.'),
      h('a', { class: 'text-link', href: '?list=1', 'data-ui': 'open-list' }, 'Open the page version'));
    layer.append(box);
    return { destroy: () => box.remove(), coverage: 0.3, focusTarget: box };
  }

  const coverageOf = (c) => {
    const v = c && c.handle ? Number(c.handle.coverage) : 0;
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.3;
  };
  const surfaceOf = (c) => (c && c.handle && typeof c.handle.surface === 'string' ? c.handle.surface : 'scene');
  let lastReport = '';
  function report() {
    const s = { id: cur ? cur.id : null, param: cur ? cur.param : null, coverage: cur ? coverageOf(cur) : 0, surface: cur ? surfaceOf(cur) : 'scene' };
    onState(s);
    const sig = `${s.id}|${s.param}|${s.coverage}|${s.surface}`;
    if (sig !== lastReport) { lastReport = sig; env.emit('ui:coverage', s); }
  }

  /** Remove a section's layer: at once (`instant`), as a crossfade (a switch: the layer fades in
   *  220 ms while the next one enters) or, `dismiss`, as the gesture back to the cove. → Promise */
  function leave(c, { instant = false, dismiss = false } = {}) {
    if (!c) return Promise.resolve();
    const done = () => {
      try { if (c.handle && c.handle.destroy) c.handle.destroy(); } catch (err) { console.error('[ui] section destroy threw:', err); }
      c.layer.remove();
    };
    if (instant) { done(); return Promise.resolve(); }
    c.layer.setAttribute('inert', '');
    if (dismiss) {
      c.layer.classList.add('is-dismissing');
      return dismissGesture(c.layer).then(done, done);
    }
    c.layer.classList.add('is-leaving');
    return new Promise((r) => setTimeout(() => { done(); r(); }, reducedMotion() ? STILL_MS : LEAVE_MS));
  }

  /** The way back to the cove (see the header): the content blocks (the registered ones, the
   *  outermost of nested registrations; else the section's top-level blocks) fade and sink 6 px
   *  toward the horizon, the furthest from it first; everything else in the layer (pools, shades,
   *  surfaces) fades with them; a container that holds content fades in the last 40 % only, so the
   *  blocks' own move stays visible. Resolves when all is gone. */
  function dismissGesture(layer) {
    const sx = layer.querySelector('.sx') || layer;
    let blocks = contentRects(layer, { padded: false }).map((r) => r.el);
    blocks = blocks.filter((el) => !blocks.some((o) => o !== el && o.contains(el)));
    if (!blocks.length) blocks = [...sx.children].filter((el) => !el.matches('canvas, .ui-backlink, [hidden]'));
    const set = new Set(blocks);
    const decor = [], holders = [];
    (function walk(node) {
      for (const el of node.children) {
        if (set.has(el) || el.matches('.ui-backlink')) continue;
        if (blocks.some((b) => el.contains(b))) { holders.push(el); walk(el); } else decor.push(el);
      }
    })(sx);
    const still = reducedMotion();
    const hz = horizonY();
    const dist = (el) => { const r = el.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - hz); };
    const order = blocks.map((el) => [el, dist(el)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const n = Math.min(order.length, STAGGER_MAX);
    const total = still ? STILL_MS : MOTION.dismiss + Math.max(0, n - 1) * MOTION.dismissStagger;
    // the stagger saturates: blocks past STAGGER_MAX leave together with the last staggered one
    const groups = still || n < 1 ? [order] : [...order.slice(0, n - 1).map((el) => [el]), order.slice(n - 1)];
    const runs = groups.map((g, i) => new Promise((r) => setTimeout(() => dismissAnim(g, { dur: MOTION.dismiss }).then(r), still ? 0 : i * MOTION.dismissStagger)));
    const fade = (el, frames) => { try { return el.animate(frames, { duration: total, easing: still ? 'linear' : EASE_OUT, fill: 'forwards' }).finished.catch(() => null); } catch { return null; } };
    for (const el of decor) runs.push(fade(el, [{ opacity: 1 }, { opacity: 0 }]));
    for (const el of holders) runs.push(fade(el, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }]));
    // never wait past the planned end (+ a few frames): a dropped animation must not keep the layer
    return Promise.race([Promise.all(runs), new Promise((r) => setTimeout(r, total + 80))]);
  }

  async function apply(route) {
    // The token marks a navigation that replaces the section being built; a same-section apply (a
    // sub-route, or the hashchange that follows a popstate for the same entry) must not cancel its
    // render, which may still be waiting for its world (worlds.gate).
    if (!route || !cur || cur.id !== route.id) ++seq;
    const token = seq;
    cueHide();
    if (!route) {
      setTitle(null);
      if (!cur) return;
      const was = cur;
      cur = null;
      document.documentElement.classList.remove('section-open');
      report();
      env.emit('section:changed', { id: null });
      const hadFocus = root.contains(document.activeElement);
      // #section-root stays opaque: the gesture is the content's own (a fade of the root would
      // blank everything before the blocks could move)
      leave(was, { dismiss: true }).then(() => { if (!cur) { root.classList.remove('is-open'); root.hidden = true; } });
      if (under) { const u = under; under = null; leave(u, { instant: true }); }
      if (hadFocus && opener && opener.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
      opener = null;
      return;
    }
    if (under && cur && route.id === under.id && overlaySections.has(cur.id)) {
      // v11: the overlay (Art) closes onto the section kept beneath it, exactly as it was (its world never left)
      const top = cur;
      cur = under;
      under = null;
      levelAt = performance.now();
      cur.layer.classList.remove('is-under');
      cur.layer.removeAttribute('inert');
      leave(top);
      let param = route.param;
      if (param && !itemTitle(route.id, param)) { param = null; canonicalise({ id: route.id, param: null }); }
      setTitle(route.id, param);
      if (cur.param !== param) {
        cur.param = param;
        try { if (cur.handle && cur.handle.update) cur.handle.update(param); } catch (err) { console.error('[ui] section update threw:', err); }
      }
      report();
      env.emit('section:changed', { id: cur.id });
      // focus returns to what opened the overlay (the header's Art link), as over the cove; else the section
      const o = overOpener;
      overOpener = null;
      const back = o && o.isConnected && o.getClientRects().length ? o : cur.handle && cur.handle.focusTarget;
      if (back && back.focus) back.focus({ preventScroll: true });
      return;
    }
    if (cur && cur.id === route.id) {                // same section: only the sub-route moved
      let param = route.param;
      if (param && !itemTitle(route.id, param)) { param = null; canonicalise({ id: route.id, param: null }); }
      setTitle(route.id, param);
      if (cur.param !== param) {
        cur.param = param;
        levelAt = performance.now();
        try { if (cur.handle && cur.handle.update) cur.handle.update(param); } catch (err) { console.error('[ui] section update threw:', err); }
        report();
      }
      return;
    }

    if (!cur) {
      const a = document.activeElement;
      opener = a && a !== document.body && !root.contains(a) ? a : null;
    }
    let prev = cur;
    if (overlaySections.has(route.id) && prev && !overlaySections.has(prev.id) && prev.handle) {
      // v11: an overlay section (Art) opens OVER the current section: it is kept beneath, hidden and inert
      // (styles.css .section-layer.is-under), and its world stays up (worlds.js overlaySections)
      if (under) leave(under, { instant: true });
      under = prev;
      prev = null;
      under.layer.classList.add('is-under');
      under.layer.setAttribute('inert', '');
      const a = document.activeElement;
      overOpener = a && a !== document.body && !root.contains(a) ? a : null;
    } else if (under) { const u = under; under = null; leave(u, { instant: true }); }
    const layer = h('div', { class: 'section-layer', 'data-section': route.id });
    cur = { id: route.id, param: route.param, layer, handle: null };
    levelAt = performance.now();
    leave(prev);
    root.hidden = false;
    root.append(layer);
    document.documentElement.classList.add('section-open');
    requestAnimationFrame(() => { if (cur) root.classList.add('is-open'); });
    env.emit('section:changed', { id: route.id });

    // v11z: the route a reload / deep link restores (start(), under the loader): a sub-route that names nothing
    // sends the visitor home (the address cleared) before any world is entered for it, instead of a section that
    // quietly drops it (js/ui/ui.js hears section:changed {id: null} and lets the cove come in)
    if (route === restoring) {
      restoring = null;
      if (route.param) {
        await loadSections();
        if (token !== seq || !cur || cur.layer !== layer) return;
        if (!restorable(route.id, route.param)) {
          console.info(`[ui] #${route.id}/${route.param} names nothing: back to the cove`);
          api.home();
          return;
        }
      }
    }
    // The section's world (js/worlds/worlds.js) gets to its reveal point first: a full world dissolves
    // in under the held cove frame before the section's words appear (immediate for sections without one).
    const [sec] = await Promise.all([loadSections(), worlds.gate(route.id)]);
    if (token !== seq || !cur || cur.layer !== layer) return;   // navigated away meanwhile
    // Now that the sections module is in: a sub-route that names nothing opens the section's index.
    if (route.param && !itemTitle(route.id, route.param)) {
      route = { id: route.id, param: null };
      cur.param = null;
      if (parseRoute(location.hash, ids())?.id === route.id) canonicalise(route);
    }
    setTitle(route.id, route.param);
    let handle = null;
    if (sec && typeof sec.render === 'function') {
      try {
        handle = await sec.render(route.id, layer, {
          param: route.param, env, switching: !!prev,
          up: () => api.up(), upLabel: () => api.upLabel(), close: () => api.close(),
        });
      } catch (err) {
        console.error(`[ui] section "${route.id}" failed to render:`, err);
        handle = null;
      }
    }
    if (token !== seq || !cur || cur.layer !== layer) { try { handle && handle.destroy && handle.destroy(); } catch { /* ignore */ } return; }
    cur.handle = handle || placeholder(route.id, layer);
    report();
    const target = cur.handle.focusTarget || layer;
    if (target && target.focus) {
      if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  }

  function navigate(route, { replace = false, stacked = false } = {}) {
    const url = urlOf(route);
    const same = route ? location.hash === url : !location.hash;
    if (!same) {
      try { history[replace ? 'replaceState' : 'pushState'](stateOf(route, stacked), '', url); } catch { /* sandboxed */ }
    }
    apply(route);
  }

  const fromLocation = () => { backAt = 0; apply(routeFromLocation()); };

  const api = {
    start() {
      const r = routeFromLocation();
      if (r && document.documentElement.dataset.restore === 'hold') restoring = r;   // (v11z) checked in apply()
      if (r) { apply(r); return; }
      const flag = env.flags && env.flags.section;
      const folded = flag ? foldRoute(flag, null) : null;
      if (folded) navigate(folded, { replace: true });
      else if (flag && ids().includes(flag)) navigate({ id: flag, param: null }, { replace: true });
      else setTitle(null);
    },
    open(id, param = null) {
      const folded = foldRoute(id, param);                 // (a request for Projects opens its notes)
      if (folded) { id = folded.id; param = folded.param; }
      if (!ids().includes(id)) return;
      if (cur && cur.id === id && !param && !cur.param) return;      // already there
      // A section opened from the cove, or an item from its own index, sits right above its parent.
      const stacked = (!cur && !param) || (!!cur && cur.id === id && !cur.param && !!param)
        || (!!cur && !param && overlaySections.has(id) && !overlaySections.has(cur.id));   // v11: Art over a section
      navigate({ id, param: param || null }, { stacked });
    },
    up() {
      if (!cur) return false;
      if (backAt && performance.now() - backAt < 800) return true;   // a second Esc before the first landed
      cueHide();
      const st = history.state;
      const here = { id: cur.id, param: cur.param || null };
      if (st && st.stacked && st.section === here.id && (st.param || null) === here.param) {
        backAt = performance.now();
        history.back();                                    // popstate applies the parent level
        return true;
      }
      if (!here.param && under) {                          // v11: an overlay closes onto the section beneath
        navigate({ id: under.id, param: under.param || null });
        return true;
      }
      if (here.param) {                                    // deep link: push the section's index
        const parent = { id: here.id, param: null };
        try { history.pushState(stateOf(parent, false), '', urlOf(parent)); } catch { /* sandboxed */ }
        apply(parent);
        env.emit('section:param', { id: here.id, param: null });
        return true;
      }
      navigate(null);
      return true;
    },
    upLabel() {
      if (cur && !cur.param && under) return `Back to ${titleOf(under.id)}`;   // v11: Art over a section
      return cur && cur.param && UP_LABEL[cur.id] ? UP_LABEL[cur.id] : 'Back to the cove';
    },
    close() { if (cur) navigate(null); },
    /** v11z: home, rewriting this history entry (the address loses its hash): a route that cannot be restored */
    home() { navigate(null, { replace: true }); },
    current: () => (cur ? { id: cur.id, param: cur.param } : null),
    /** the header's link to the section already open: the section may take it itself (handle.navAgain() → true) */
    again(id) {
      if (!cur || cur.id !== id || !cur.handle || typeof cur.handle.navAgain !== 'function') return false;
      try { return !!cur.handle.navAgain(); } catch (err) { console.error('[ui] section navAgain threw:', err); return false; }
    },
    coverage: () => coverageOf(cur),
    preload: () => loadSections(),
    dispose() {
      off.forEach((fn) => fn());
      if (cur) leave(cur, { instant: true });
      if (under) leave(under, { instant: true });
      cur = null;
      under = null;
      cueHide();
    },
  };

  // ---------------------------------------------------------------- dismissal (outside click)
  const canvas = () => document.getElementById('scene');
  const hasSelection = () => { const s = getSelection && getSelection(); return !!(s && !s.isCollapsed && String(s).trim()); };
  /** Content boxes of the open section: the registered ones, else (a section that registers nothing)
   *  its interactive elements' boxes. Cached per press / rest (cheap: a few rects). */
  function boxes() {
    if (!cur) return [];
    const reg = contentRects(cur.layer);
    if (reg.length) return reg;
    const out = [];
    for (const el of cur.layer.querySelectorAll('a, button, input, [tabindex]:not([tabindex="-1"]), .sx-scroll, img, figure, p, h1, h2, h3, li')) {
      if (el.closest('[data-dismiss]') && !el.closest('[data-dismiss] [data-content]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      out.push({ left: r.left - DISMISS.pad, top: r.top - DISMISS.pad, right: r.right + DISMISS.pad, bottom: r.bottom + DISMISS.pad });
    }
    return out;
  }
  let boxCache = null, boxAt = 0;
  const cachedBoxes = (fresh) => {
    if (fresh || !boxCache || performance.now() - boxAt > 400) { boxCache = boxes(); boxAt = performance.now(); }
    return boxCache;
  };
  /** No outside-click in a world (owner 2026-11-22: only the name, Esc and 'Back to the cove' leave one).
   *  Art is an overlay, not a world (v11 Part O, owner: "when I click outside of art wall, it should exit back to
   *  the scene I was in"): on the wall an outside click closes Art (one level up: the scene or section beneath);
   *  with one painting open it goes back to the wall. */
  const noDismiss = () => !!(cur && hasWorld(cur.id));
  /** v11 Part O (owner: no guide text in Art): no cursor cue while Art is open, at either level. */
  // (owner 2026-11-23: "I don't want the back to the cove text when we click at our scene") -- no cursor cue anywhere
  const quietCue = () => true;
  /** Is (x, y) with this event target OUTSIDE the open section's content? */
  function outsideAt(x, y, target, fresh) {
    if (!cur || !cur.handle || noDismiss()) return false;
    const cv = canvas();
    if (target && target !== cv && target !== document.documentElement && target !== document.body) {
      if (!root.contains(target)) return false;                 // header, popovers, labels: not ours
      const surf = target.closest('[data-dismiss]');
      if (!surf) return false;                                   // anything else inside a section is content
      const c = target.closest('[data-content]');
      if (c && surf.contains(c)) return false;                   // content on the surface
    }
    for (const r of cachedBoxes(fresh)) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return false;
    return true;
  }
  const blocked = () => {
    try { return !!isBlocked(); } catch { return false; }
  };

  let press = null;
  function onDown(e) {
    press = null;
    if (!cur || !cur.handle || e.button !== 0 || e.pointerType === 'touch' || blocked() || noDismiss()) return;
    press = {
      id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0,
      outside: outsideAt(e.clientX, e.clientY, e.target, true),
      selected: hasSelection(), hover: env.hover || null,
    };
    if (press.outside) cueHide();
  }
  let restTimer = 0, last = { x: 0, y: 0, target: null };
  // The once-per-session hint (see the header): pending until shown once in this tab session.
  let hintDone = false;
  try { hintDone = sessionStorage.getItem(HINT_KEY) === '1'; } catch { /* storage blocked: once per page */ }
  let hintTimer = 0;
  function showHint(x, y) {
    hintDone = true;
    try { sessionStorage.setItem(HINT_KEY, '1'); } catch { /* not remembered */ }
    cueShow(x, y, api.upLabel());
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { hintTimer = 0; if (!cueOverride()) cueHide(); }, HINT_MS);
  }
  function onMove(e) {
    if (press && press.id === e.pointerId) press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y));
    last = { x: e.clientX, y: e.clientY, target: e.target };
    if (!cur || !cur.handle || e.pointerType === 'touch' || blocked() || e.buttons) { clearTimeout(restTimer); if (!cueOverride()) cueHide(); return; }
    if ((noDismiss() && !cueOverride()) || quietCue()) { clearTimeout(restTimer); clearTimeout(hintTimer); hintTimer = 0; cueHide(); return; }
    const own = cueOverride();
    if (own) { clearTimeout(restTimer); cueShow(e.clientX, e.clientY, own); return; }
    const out = outsideAt(e.clientX, e.clientY, e.target, false) && !env.hover && performance.now() - levelAt >= DISMISS.guard;
    if (!out) { clearTimeout(restTimer); clearTimeout(hintTimer); hintTimer = 0; cueHide(); return; }
    if (!hintDone) { showHint(e.clientX, e.clientY); return; }
    if (cueVisible()) return;                          // already shown: it follows (shared.js)
    clearTimeout(restTimer);
    restTimer = setTimeout(() => {
      if (!cur || cueOverride() || blocked() || quietCue()) return;
      if (outsideAt(last.x, last.y, last.target, true) && !env.hover) cueShow(last.x, last.y, api.upLabel());
    }, DISMISS.rest);
  }
  function onUp(e) {
    const p = press;
    press = null;
    if (!p || p.id !== e.pointerId || !cur || !cur.handle || noDismiss()) return;
    if (!p.outside || p.selected || p.hover || p.moved >= DISMISS.move) return;
    if (performance.now() - levelAt < DISMISS.guard || blocked()) return;
    if (env.hover || hasSelection() || !outsideAt(e.clientX, e.clientY, e.target, true)) return;
    // A dismissal: the scene never sees this click (no water ripple, no object pick).
    e.stopPropagation();
    const cv = canvas();
    if (cv && (e.target === cv || !root.contains(e.target))) {
      try { window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY })); } catch { /* old browsers */ }
    }
    clearTimeout(restTimer);
    cueHide();
    api.up();
  }
  function onOut(e) { if (!e.relatedTarget) { clearTimeout(restTimer); if (!cueOverride()) cueHide(); } }

  const listen = (t, type, fn, o) => { t.addEventListener(type, fn, o); off.push(() => t.removeEventListener(type, fn, o)); };
  listen(window, 'pointerdown', onDown, { capture: true });
  listen(window, 'pointermove', onMove, { capture: true, passive: true });
  listen(window, 'pointerup', onUp, { capture: true });
  listen(window, 'pointerout', onOut, { passive: true });
  listen(window, 'blur', () => { press = null; clearTimeout(restTimer); cueHide(); });
  off.push(() => { clearTimeout(restTimer); clearTimeout(hintTimer); });

  // ---------------------------------------------------------------- history + events
  listen(window, 'popstate', fromLocation);
  listen(window, 'hashchange', fromLocation);
  off.push(env.on('section:request', (d) => { if (d && d.id) api.open(d.id, d.param || null); }));
  // (while the section is still being built its handle is not there yet: the first report follows the render)
  off.push(env.on('section:coverage', (d) => { if (cur && cur.handle && d && d.id === cur.id) report(); }));
  off.push(env.on('section:param', (d) => {
    if (!cur || !d || d.id !== cur.id) return;
    const p = d.param || null;
    if (p !== cur.param) { cur.param = p; levelAt = performance.now(); }
    setTitle(cur.id, cur.param);
    cueHide();
    report();
  }));
  return api;
}
