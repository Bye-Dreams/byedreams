// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · icons.js — the few line icons the shell uses (24px grid, stroke =
//  currentColor; size and stroke width come from `.icon` in styles.css).
//
//  icon(name, extraClass?) → <svg class="icon …" aria-hidden="true">
//  Names: golden, blue, dawn (time of day; day is kept for old callers) · soundOn, soundOff ·
//         musicOn, musicOff · settings ·
//         back · prev · next · external   (no close icon: there are no close buttons)
//  The markup strings are constants (never user content).
// ─────────────────────────────────────────────────────────────────────────────
import { SVG_NS } from './dom.js';

const PATHS = {
  // A sun high in the sky; a sun sitting on the horizon; a crescent moon (the blue hour).
  day: '<circle cx="12" cy="12" r="3.4"/><path d="M12 4.2v1.6M12 18.2v1.6M4.2 12h1.6M18.2 12h1.6M6.5 6.5l1.1 1.1M16.4 16.4l1.1 1.1M6.5 17.5l1.1-1.1M16.4 7.6l1.1-1.1"/>',
  golden: '<path d="M7.2 15.5a4.8 4.8 0 0 1 9.6 0"/><path d="M3.5 15.5h17M7 19h10"/><path d="M12 6.4v1.7M6.2 9.1l1.2 1.2M17.8 9.1l-1.2 1.2"/>',
  // the blue hour (v8, the moonlit evening): a crescent moon
  blue: '<path d="M18.6 14.6A7 7 0 0 1 9.4 5.4a7 7 0 1 0 9.2 9.2z"/>',
  // the sun just under the horizon, rising
  dawn: '<path d="M7.2 15.5a4.8 4.8 0 0 1 9.6 0"/><path d="M3.5 15.5h17"/><path d="M12 5v5M9.6 7.6 12 5l2.4 2.6"/>',
  soundOn: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.8a7.4 7.4 0 0 1 0 10.4"/>',
  soundOff: '<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3z"/><path d="M15.5 10l4 4M19.5 10l-4 4"/>',
  // two quavers on a beam; off: a smaller pair with the sound toggle's ×
  musicOn: '<path d="M9.2 17.2V6.6l9.6-2.1v10.6"/><circle cx="7" cy="17.2" r="2.2"/><circle cx="16.6" cy="15.1" r="2.2"/>',
  musicOff: '<path d="M6.6 16.6V8l6-1.4v8"/><circle cx="4.9" cy="16.6" r="1.7"/><circle cx="10.9" cy="14.6" r="1.7"/><path d="M15.8 9.8l3.6 3.6M19.4 9.8l-3.6 3.6"/>',
  settings: '<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  back: '<path d="M19 12H5.5M11 6.5L5.5 12l5.5 5.5"/>',
  prev: '<path d="M14.5 6l-6 6 6 6"/>',
  next: '<path d="M9.5 6l6 6-6 6"/>',
  external: '<path d="M8 16L16 8M9.5 8H16v6.5"/>',
};

export function icon(name, extraClass = '') {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('class', extraClass ? `icon ${extraClass}` : 'icon');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('focusable', 'false');
  el.innerHTML = PATHS[name] || '';
  return el;
}
