// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · scene-backdrop.js (v11) — the hook for the treatment of the CURRENT SCENE behind an
//  overlay section (Art over the cove, painted or classic, or over Experience / Contact / Notes:
//  docs/BRIEF_V11.md decision 6). OWNER of the look: the Art + audio builder (call it from
//  js/ui/sections/art.js); this file is the plumbing and should not need changes.
//
//  One full-viewport element, #scene-backdrop (z 15: above the canvas, the world layers, the transition
//  shot and veil; below the labels, the story keys and #section-root), whose CSS backdrop-filter dims,
//  desaturates and softens whatever is drawn beneath it, with an optional faint tint on top
//  (styles.css #scene-backdrop). The scene itself is never re-rendered for it. Since 2026-11-22 (owner: the
//  background keeps moving with its sound while Art is up) the scene behind is LIVE: the cove renders at its
//  full rate under the gallery (sections/art.js ART_COVERAGE) and a world keeps drawing (worlds.js
//  underOverlay 'live'), so the filter is recomputed by the compositor every frame: brightness + saturate
//  only (≈ 0.2 ms); a blur would cost several ms per frame and stays off (soften 0).
//
//  API
//    sceneBackdrop.set({ dim = 0.42, desaturate = 0.35, soften = 0, tint = null, ms = 520 })
//        dim        brightness multiplier (1 = untouched)
//        desaturate 0..1 (0 = full colour)
//        soften     blur radius in CSS px (0 = sharp; keep it small: 2–6)
//        tint       null or a css colour with its own alpha, e.g. 'rgb(40 30 60 / .06)' (a faint wash
//                   picked from the selected painting; never on the painting itself)
//        ms         fade in (and the time a changed tint crossfades)
//    sceneBackdrop.clear({ ms = 420 })   fade out and remove the filter
//    sceneBackdrop.active() → bool
//  Reduced motion / Still: the fades are 120 ms.
// ─────────────────────────────────────────────────────────────────────────────

let node = null, anim = null, on = false;
const still = () => {
  const html = document.documentElement;
  return matchMedia('(prefers-reduced-motion: reduce)').matches || html.dataset.motion === 'still';
};

function ensure() {
  if (node && node.isConnected) return node;
  node = document.getElementById('scene-backdrop');
  if (!node) {
    node = document.createElement('div');
    node.id = 'scene-backdrop';
    node.setAttribute('aria-hidden', 'true');
    node.hidden = true;
    const ui = document.getElementById('ui-root');
    document.body.insertBefore(node, ui || null);
  }
  return node;
}

function fadeTo(to, ms) {
  const n = ensure();
  const from = Number(getComputedStyle(n).opacity) || 0;
  try { if (anim) anim.cancel(); } catch { /* gone */ }
  n.style.opacity = String(from);
  let a = null;
  try { a = n.animate([{ opacity: from }, { opacity: to }], { duration: Math.max(1, ms), easing: 'cubic-bezier(.45, 0, .25, 1)', fill: 'forwards' }); } catch { a = null; }
  anim = a;
  const done = () => { n.style.opacity = String(to); if (to === 0 && !on) n.hidden = true; };
  if (!a) { done(); return Promise.resolve(); }
  return a.finished.then(done, done);
}

export const sceneBackdrop = {
  set({ dim = 0.42, desaturate = 0.35, soften = 0, tint = null, ms = 520 } = {}) {
    const n = ensure();
    n.style.setProperty('--sb-dim', String(Math.max(0, dim)));
    n.style.setProperty('--sb-sat', String(Math.max(0, 1 - desaturate)));
    n.style.setProperty('--sb-blur', `${Math.max(0, soften)}px`);
    n.style.setProperty('--sb-tint', tint || 'transparent');
    // v11 pass 2: no blur() term at all unless asked (a backdrop blur costs the GPU 3.6–6 ms on every frame
    // the wall scrolls at 2560 × 1440; brightness + saturate ≈ 0.2 ms: .snaps/v11b/shell/trace-art-2560.json)
    const f = `brightness(${Math.max(0, dim)}) saturate(${Math.max(0, 1 - desaturate)})${soften > 0 ? ` blur(${soften}px)` : ''}`;
    n.style.backdropFilter = f;
    n.style.webkitBackdropFilter = f;
    n.style.transition = `background-color ${still() ? 120 : ms}ms ease`;
    n.hidden = false;
    const was = on;
    on = true;
    return was ? Promise.resolve() : fadeTo(1, still() ? 120 : ms);
  },
  clear({ ms = 420 } = {}) {
    if (!on) return Promise.resolve();
    on = false;
    return fadeTo(0, still() ? 120 : ms);
  },
  active: () => on,
};

export default sceneBackdrop;
