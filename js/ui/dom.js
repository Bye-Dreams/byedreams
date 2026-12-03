// ─────────────────────────────────────────────────────────────────────────────
//  ui-shell · dom.js — tiny DOM, motion and accessibility helpers for js/ui/*.
//  No dependencies; nothing here reads env or touches the 3D scene, so the list
//  view can use it before three.js has loaded.
//
//  h(tag, props, ...children)   create an HTML element. props: class, style (object,
//                               camelCase or --custom), dataset, html (TRUSTED markup
//                               only), on<event> listeners, any other attribute.
//                               null / false props and children are skipped.
//  append(el, children)         append a (nested) child list, skipping null / false.
//  play(el, keyframes, opts)    Element.animate that never throws (null if it cannot).
//  reducedMotion()              live check: prefers-reduced-motion, or the visitor's Still.
//  focusables(root)             visible, enabled, focusable descendants.
//  fmtDate('2026-11-08')        → '08 Nov 2026' (no timezone shifts).
//  plainText(s)                 typeset text made safe for document.title / meta tags: word joiners,
//                               zero-width characters and soft hyphens removed, no-break and other
//                               odd spaces turned into a plain space, runs of spaces collapsed.
//  setDocTitle(t)               document.title = plainText(t) (only when it changes); every title the
//                               shell writes goes through it, since content titles carry typesetting
//                               characters (e.g. U+2060 around a dash) meant for the page, not for tabs,
//                               bookmarks, history or screen readers.
//  SVG_NS, EASE                 the SVG namespace; the house easing (= --ease in styles.css).
// ─────────────────────────────────────────────────────────────────────────────

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const EASE = 'cubic-bezier(.22,.7,.12,1)';

const kebab = (k) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false || k === '') continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
  return el;
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const key of Object.keys(props)) {
      const v = props[key];
      if (v == null || v === false) continue;
      if (key === 'class') el.setAttribute('class', v);
      else if (key === 'style') for (const p of Object.keys(v)) el.style.setProperty(p.startsWith('--') ? p : kebab(p), v[p]);
      else if (key === 'dataset') Object.assign(el.dataset, v);
      else if (key === 'html') el.innerHTML = v;
      else if (key.startsWith('on') && typeof v === 'function') el.addEventListener(key.slice(2), v);
      else el.setAttribute(key, v === true ? '' : String(v));
    }
  }
  return append(el, kids);
}

/** The OS asks for reduced motion, or the visitor chose Still (settings.js sets html[data-motion]). */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'still';

export function play(el, keyframes, opts) {
  if (!el || typeof el.animate !== 'function') return null;
  try { return el.animate(keyframes, opts); } catch { return null; }
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
export function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[inert]') && el.getClientRects().length > 0);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : String(iso || '');
}

// U+00AD soft hyphen, U+180E, U+200B-U+200D zero-width (non-)joiners, U+2060-U+2064 word joiner and
// invisible operators, U+FEFF BOM / zero-width no-break space.
const INVISIBLE = /[\u00AD\u180E\u200B-\u200D\u2060-\u2064\uFEFF]/g;
// U+00A0 no-break, U+2000-U+200A typographic spaces, U+202F narrow no-break, U+205F, U+3000.
const ODD_SPACE = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
export const plainText = (s) => String(s == null ? '' : s).replace(INVISIBLE, '').replace(ODD_SPACE, ' ').replace(/\s+/g, ' ').trim();
export function setDocTitle(t) {
  const v = plainText(t);
  if (v && document.title !== v) document.title = v;
}
