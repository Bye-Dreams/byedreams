// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · world-back.js (v11, BRIEF_V11 Part E.6) — the one shared way home from every world.
//
//  "Give a way to return back to the cove without clicking on Jester Yang" (owner). One quiet but clearly
//  visible control, "← Back to the cove", in the SAME place in every world (Contact, Experience, Notes, and
//  any later world): the lower left, on the site's grid (left = the frame's left edge + --gutter, the same x
//  as "Jester Yang" and every section's text; bottom = max(24px, 3.2vh), the loader's foot line). The world
//  owners keep that corner free: a box of about 210 × 56 px from the lower-left corner of the frame
//  (css/world-back.css; the Notes reader's sidebar keeps ~64 px of bottom padding under its list).
//
//  When it shows: a world is UP (env.world.state 'up', after its way in) and the route is that world's
//  section (#contact, #contact/write, #experience…, #notes, #notes/<slug>) — or that world FAILED (load or
//  enter threw: worlds.js publishes world:changed null while the route is still a world section and its UI
//  shows over the cove; fix r1; a failed LOAD from the cove publishes it too since fix r2), so there is always
//  a visible way home. Belt and braces (fix r2): a world section rendered (.sx--<id>) with no world up at all
//  counts as failed too, whatever worlds.js said. Not while the way in / out
//  plays, not in the cove
//  or the page version (list view), never on the phone page (nothing is built until a world opens). Since
//  2026-11-22 it is one of only three ways out of a world (with the name and Esc): empty space does nothing.
//  ART (v11 Part O, superseding Part H): the control is hidden while Art is open, at either level. The owner
//  counts it as one of the guides he does not want in Art; Art is left by a click on the empty wall (router.js),
//  Esc, the header name and nav. (go() keeps its Art branch in case the control is ever shown there again.)
//
//  What it does: straight to the cove, whatever inner UI is open (the form, a preview, the reader). From the
//  scene itself it is the router's one-level-up (history.back() when the scene was opened from the cove, so
//  browser Back keeps its meaning); from an inner state it is router.close() (pushState home).
//  Esc is the shell's (ui.js → router.up()): it closes an inner UI first (each view's onKey), then, from
//  the bare scene, goes back to the cove: the same destination as this control.
//
//  Keyboard: a real link (href = the cove's address), after the header in the tab order; focus shows a
//  dotted underline (no tight box). Home again, focus goes to the header link of the world just left (fix r2:
//  it fell to BODY), unless something else already holds it. Copy: content.site.back ('Back to the cove'). While it is on, the section
//  kit's focus-only twin (.sx > .ui-backlink saying the same words, sections/index.js) leaves the tab order
//  and the accessibility tree (tabindex -1, aria-hidden), so keyboard and screen-reader users meet ONE
//  'Back to the cove'; a kit link with other words ('Back to Notes') is left alone. Restored when it hides.
//
//  createWorldBack({ env, router, content }) → { sync(), dispose(), el }
//    env read: world ({name, state}); events handled: section:changed, section:param, world:changed
// ─────────────────────────────────────────────────────────────────────────────
import { h } from './dom.js';
import { icon } from './icons.js';
import { overlaySections, hasWorld } from '../worlds/worlds.js';

const SHOW_DELAY = 420;      // ms after the world is up (its own reveal comes first)
const CSS_HREF = new URL('../../css/world-back.css', import.meta.url).href;

function ensureCss() {
  if (document.querySelector('link[data-world-back]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = CSS_HREF; l.dataset.worldBack = '';
  document.head.append(l);
}

export function createWorldBack({ env, router, content }) {
  const html = document.documentElement;
  const label = (content && content.site && content.site.back) || 'Back to the cove';
  let el = null, on = false, timer = 0;
  let failed = null;            // the world section whose world failed (the cove shows under its UI), or null
  let lastWorld = null;         // the world section the control last served (focus returns to its header link)
  const off = [];
  const twins = new Set();      // the kit's focus-only 'Back to the cove' links taken out while this is on

  function build() {
    if (el) return el;
    ensureCss();
    el = h('a', { class: 'world-back', href: location.pathname + location.search, 'aria-hidden': 'true', tabindex: '-1' },
      icon('back'), h('span', { class: 'wb-word' }, wordsNow()));
    el.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // a new tab: let the link be a link
      e.preventDefault();
      go();
    });
    const header = document.getElementById('site-header');
    const root = document.getElementById('ui-root') || document.body;
    if (header && header.parentNode === root) header.after(el); else root.append(el);
    return el;
  }

  function go() {
    const cur = router.current();
    if (!cur) return;
    if (cur.id === 'art') { router.up(); return; }   // Art's wall: one level up (the section beneath, or the cove)
    if (!cur.param) router.up();          // the scene: one level up is the cove (history.back() when it was opened from there)
    else router.close();                  // an inner UI is open: straight home
  }

  /** should the control be visible now? */
  function wanted() {
    const cur = router.current();
    const w = env.world;
    if (!cur || html.classList.contains('list-open')) return false;
    if (cur.id === 'art') return false;        // v11 Part O: never in Art (no guides there; outside click, Esc and the name leave)
    if (overlaySections.has(cur.id)) return false;
    if (!w) return failed === cur.id || shownBare(cur.id);   // the world failed: its UI over the cove still needs the way home
    return w.state === 'up' && w.name === cur.id;
  }

  // a world section's UI on screen with no world up (a load failure worlds.js did not announce)
  function shownBare(id) {
    if (!hasWorld(id) || env.world) return false;
    const sx = document.querySelector(`#section-root .sx--${CSS.escape(id)}`);
    return !!(sx && sx.isConnected && sx.getClientRects().length);
  }

  // home again: focus to the header link of the world just left, when it fell to nothing (the control hid,
  // or Esc removed the focused world UI). After the router's own focus return (a microtask is too early).
  function refocus(id) {
    setTimeout(() => {
      const a = document.activeElement;
      if (router.current() || (a && a !== document.body && a !== el && a.isConnected)) return;
      const link = document.querySelector(`#site-header .nav-link[data-id="${CSS.escape(id)}"]`) || document.querySelector('#site-header .site-name');
      if (link && link.getClientRects().length) link.focus({ preventScroll: true });
    }, 0);
  }

  // the kit's twin link(s): out of the tab order and the a11y tree while this control is on
  function hideTwins(v) {
    if (v) {
      for (const a of document.querySelectorAll('.sx > .ui-backlink')) {
        if (twins.has(a) || a.textContent.trim() !== wordsNow()) continue;
        twins.add(a);
        a.dataset.wbTabindex = a.getAttribute('tabindex') ?? '';
        a.setAttribute('tabindex', '-1');
        a.setAttribute('aria-hidden', 'true');
      }
    }
    for (const a of [...twins]) {
      if (v && a.isConnected) continue;
      twins.delete(a);
      if (!a.isConnected) continue;
      if (a.dataset.wbTabindex) a.setAttribute('tabindex', a.dataset.wbTabindex); else a.removeAttribute('tabindex');
      a.removeAttribute('aria-hidden');
      delete a.dataset.wbTabindex;
    }
  }

  // the words: the router's up label on Art (it may lead back to a section), else the site's 'Back to the cove'
  function wordsNow() {
    const cur = router.current();
    if (cur && cur.id === 'art' && typeof router.upLabel === 'function') { try { return router.upLabel() || label; } catch { return label; } }
    return label;
  }
  function setWords() {
    const w = el && el.querySelector('.wb-word');
    const next = wordsNow();
    if (w && w.textContent !== next) w.textContent = next;
  }

  function show(v) {
    if (v === on) return;
    on = v;
    if (v) build();
    if (!el) return;
    el.classList.toggle('is-on', v);
    el.setAttribute('aria-hidden', v ? 'false' : 'true');
    el.tabIndex = v ? 0 : -1;
    if (!v && document.activeElement === el) el.blur();
    hideTwins(v);
  }

  function sync() {
    const v = wanted();
    if (!v) { clearTimeout(timer); timer = 0; show(false); return; }
    const cur = router.current();
    if (cur) lastWorld = cur.id;
    setWords();
    if (on) { hideTwins(true); return; }   // (a section built while on: its twin too)
    if (timer) return;                     // already on its way (DOM changes do not push it back)
    timer = setTimeout(() => { timer = 0; show(wanted()); }, SHOW_DELAY);
  }

  off.push(env.on('section:changed', (d) => {
    if (!d || (d.id !== failed && !overlaySections.has(d.id))) failed = null;   // (Art over it keeps it)
    const left = on && (!d || !d.id) ? lastWorld : null;
    sync();
    if (left) refocus(left);
  }));
  off.push(env.on('section:param', sync));
  off.push(env.on('world:changed', (d) => {
    // no world after a change while the route is a world section = that world failed (worlds.js: load or
    // enter threw, the cove shows instead); a world arriving clears it
    const cur = router.current();
    failed = (!d || !d.name) && cur && hasWorld(cur.id) && !overlaySections.has(cur.id) ? cur.id : null;
    sync();
  }));
  const mo = new MutationObserver(sync);
  mo.observe(html, { attributes: true, attributeFilter: ['class'] });
  off.push(() => mo.disconnect());
  // a section's DOM (and its kit twin) can land after the control came on (its render waits for the world)
  const sroot = document.getElementById('section-root');
  if (sroot) {
    const mo2 = new MutationObserver(() => { if (on) hideTwins(true); else if (!env.world) sync(); });
    mo2.observe(sroot, { childList: true, subtree: true });
    off.push(() => mo2.disconnect());
  }
  off.push(() => clearTimeout(timer));
  sync();

  return {
    sync,
    get el() { return el; },
    get failed() { return failed; },
    dispose() { off.forEach((fn) => fn()); off.length = 0; hideTwins(false); if (el) el.remove(); el = null; on = false; },
  };
}

export default createWorldBack;
