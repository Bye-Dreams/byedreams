// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · popover.js — small solid slips hung from a header control
//  (settings, résumé, sections menu): no glass, a hairline-free solid shade, and a
//  small notch (a separate element, .pop-nub) pointing at the control.
//
//  createPopover({ anchor, content, label, kind = 'dialog' | 'menu', className }) →
//    { el, open({ focus }), close({ focus }), toggle(), isOpen(), position() }
//
//  Why a portal: the panel is appended to #ui-popovers (a fixed, full-viewport layer
//  outside the header), so it can never take part in the header's flex layout or be
//  clipped by its stacking context — the root cause of the old settings bug. It is
//  placed from anchor.getBoundingClientRect() (end-aligned, 8 px below), clamped to
//  the viewport, and re-placed on resize.
//  Behaviour: one popover at a time; closes on a press outside (that press does nothing
//  else: the section dismissal in router.js ignores it), on Escape (focus goes back to the
//  anchor), on the control again and when keyboard focus leaves it; keyboard opening moves
//  focus inside. The anchor carries aria-haspopup / aria-expanded / aria-controls.
//  isAnyPopoverOpen() — ui.js asks before a click may dismiss a section.
// ─────────────────────────────────────────────────────────────────────────────
import { h, focusables } from './dom.js';

const GAP = 12, EDGE = 12;        // GAP leaves room for the notch
const openPopovers = new Set();
let uid = 0;

/** True while any popover is open. */
export const isAnyPopoverOpen = () => openPopovers.size > 0;
/** Close every open popover; true if one was open. */
export function closeAllPopovers(opts) {
  let any = false;
  for (const p of [...openPopovers]) any = p.close(opts) || any;
  return any;
}

export function createPopover({ anchor, content, label, kind = 'dialog', className = '' }) {
  const layer = document.getElementById('ui-popovers') || document.body;
  const el = h('div', {
    class: `pop ${className}`.trim(), id: `pop-${++uid}`, hidden: true, tabindex: '-1',
    role: kind === 'menu' ? 'group' : 'dialog', 'aria-label': label,
  }, h('span', { class: 'pop-nub', 'aria-hidden': 'true' }), content);
  layer.append(el);
  anchor.setAttribute('aria-haspopup', kind === 'menu' ? 'true' : 'dialog');
  anchor.setAttribute('aria-expanded', 'false');
  anchor.setAttribute('aria-controls', el.id);

  let isOpen = false;

  function position() {
    if (!isOpen) return;
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, ht = el.offsetHeight;
    const left = Math.min(Math.max(EDGE, r.right - w), innerWidth - w - EDGE);
    let top = r.bottom + GAP;
    if (top + ht > innerHeight - EDGE) top = Math.max(EDGE, innerHeight - ht - EDGE);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    const cx = Math.round(r.left + r.width / 2 - left);
    el.style.setProperty('--origin', `${cx}px 0`);
    el.style.setProperty('--nub-x', `${Math.min(w - 14, Math.max(14, cx))}px`);
  }

  // A press outside closes the slip and does nothing else: on the scene it must not also pick an
  // object or ripple the water (the canvas never sees it; interaction.js listens there).
  const onDown = (e) => {
    if (el.contains(e.target) || anchor.contains(e.target)) return;
    api.close();
    if (e.target && e.target.id === 'scene') e.stopPropagation();
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close({ focus: true }); } };
  const onFocusOut = (e) => {
    const to = e.relatedTarget;
    if (to && !el.contains(to) && !anchor.contains(to)) api.close();
  };

  const api = {
    el, position,
    isOpen: () => isOpen,
    open({ focus = false } = {}) {
      if (isOpen) return;
      closeAllPopovers();
      isOpen = true;
      openPopovers.add(api);
      el.hidden = false;
      position();
      el.dataset.state = 'opening';
      el.addEventListener('animationend', () => { delete el.dataset.state; }, { once: true });
      anchor.setAttribute('aria-expanded', 'true');
      addEventListener('pointerdown', onDown, true);
      addEventListener('resize', position);
      el.addEventListener('keydown', onKey);
      el.addEventListener('focusout', onFocusOut);
      if (focus) {
        const first = el.querySelector('[aria-checked="true"], [tabindex="0"]') || focusables(el)[0] || el;
        first.focus({ preventScroll: true });
      }
    },
    close({ focus = false } = {}) {
      if (!isOpen) return false;
      isOpen = false;
      openPopovers.delete(api);
      const hadFocus = el.contains(document.activeElement);
      el.hidden = true;
      anchor.setAttribute('aria-expanded', 'false');
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('resize', position);
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('focusout', onFocusOut);
      if (focus || hadFocus) anchor.focus({ preventScroll: true });
      return true;
    },
    toggle(opts) { if (isOpen) api.close(); else api.open(opts); },
  };

  // detail === 0 → activated from the keyboard: move focus inside.
  anchor.addEventListener('click', (e) => { e.preventDefault(); api.toggle({ focus: e.detail === 0 }); });
  return api;
}
