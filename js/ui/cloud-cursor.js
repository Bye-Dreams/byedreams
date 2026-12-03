// ─────────────────────────────────────────────────────────────────────────────
//  cloud-cursor.js — the cloud cursor's transformation (owner 2026-11-22, BRIEF_V11 Parts K and L: "a bigger
//  change in the cloud to show transformation", then "my cursor feels slow?")
//
//  The cursor stays the browser's own (hardware) cursor, so it moves with no lag at all; only its IMAGE
//  changes. Over anything interactive the cloud transforms: a low, flat little cumulus towers up into a
//  billowing cloud (frames m0..m7, eased with a little overshoot, ~0.36 s), and while it stays there its crown
//  boils softly (b0..b5, a loop). Leaving, it settles back (m7..m0). The frames are pre-rendered by
//  tools/cursor_frames.py into assets/cursor/frames/ (1x 40 px, 2x 80 px; hotspot = the soft nose at 2 22).
//
//  How: two custom properties on <html> hold the current cursor for resting (--cc-rest) and interactive
//  (--cc-hot) places; the rules below use them, so the browser picks rest or hot by what is under the pointer
//  (as before) and this module only steps the images. The CSS image cursor in styles.css ("Cloud cursor")
//  is the fallback until this runs (html.cc-on turns it off); the I-beam in text fields, grabbing the Art
//  wall and a busy send keep their own cursors (those rules win). Not on touch (pointer: coarse) nor over
//  the phone page (#listview.lv--phone).
//
//    createCloudCursor() → { dispose() }
// ─────────────────────────────────────────────────────────────────────────────

const HOT = 'a[href], button:not(:disabled), [role="button"], summary, label[for], select, '
  + 'input[type="checkbox"], input[type="radio"], input[type="range"], input[type="submit"], input[type="button"], '
  + '[style*="cursor: pointer"], [style*="cursor:pointer"]';
const DIR = 'assets/cursor/frames/';
const MORPH = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
const BOIL = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5'];
const STEP = 45;          // ms per morph frame
const BOIL_STEP = 170;    // ms per boil frame

const cur = (name, fallback) => `image-set(url("${DIR}${name}.png") 1x, url("${DIR}${name}@2x.png") 2x) 2 22, ${fallback}`;

const RULES = `
html.cc-on, html.cc-on * { cursor: var(--cc-rest) !important; }
html.cc-on :is(${HOT}),
html.cc-on :is(a[href], button:not(:disabled), [role="button"], summary, label[for], select) *,
html.cc-on.cursor-hot #scene { cursor: var(--cc-hot) !important; }`;

export function createCloudCursor() {
  const fine = window.matchMedia ? window.matchMedia('(pointer: fine)') : null;
  if (!fine || !fine.matches || !window.CSS || !window.CSS.supports('cursor', cur('m0', 'auto'))) return { dispose() {} };
  const html = document.documentElement;
  const still = () => html.dataset.motion === 'still' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // load every frame first, so a step never shows a half-loaded image (the fallback cursor)
  const all = [...MORPH, ...BOIL];
  let loaded = 0, started = false;
  const imgs = all.flatMap((n) => [`${DIR}${n}.png`, `${DIR}${n}@2x.png`]).map((src) => {
    const im = new Image();
    im.onload = im.onerror = () => { if (++loaded === imgs.length) start(); };
    im.src = src;
    return im;
  });

  const style = document.createElement('style');
  style.textContent = RULES;
  const setRest = (n) => html.style.setProperty('--cc-rest', cur(n, 'auto'));
  const setHot = (n) => html.style.setProperty('--cc-hot', cur(n, 'pointer'));

  let hot = false, timer = 0, frame = 0;   // frame: the morph position 0..7 (shared by both directions)
  const stop = () => { if (timer) { clearTimeout(timer); timer = 0; } };
  function run() {
    stop();
    if (hot) {
      if (frame < MORPH.length - 1 && !still()) {
        frame++; setHot(MORPH[frame]); timer = setTimeout(run, STEP);
      } else {
        frame = MORPH.length - 1;
        let k = 0;
        const boil = () => { setHot(BOIL[k]); k = (k + 1) % BOIL.length; timer = setTimeout(boil, BOIL_STEP); };
        if (still()) setHot(MORPH[frame]); else boil();
      }
    } else if (frame > 0 && !still()) {
      frame--; setRest(MORPH[frame]); timer = setTimeout(run, STEP);
    } else {
      frame = 0; setRest('m0'); setHot('m0');
    }
  }
  function setState(next) {
    if (next === hot) return;
    hot = next;
    if (hot) { setHot(MORPH[frame]); setRest('m0'); } else { setRest(MORPH[frame]); setHot('m0'); }
    run();
  }

  const phone = () => !!document.querySelector('#listview.lv--phone:not([hidden])');
  let target = null;
  const check = () => {
    if (!started) return;
    html.classList.toggle('cc-on', !phone());
    const t = target && target.closest ? target : null;
    setState(!!(t && (t.closest(HOT) || (t.closest('#scene') && html.classList.contains('cursor-hot')))));
  };
  // (checked at once on each pointerover: a closest() or two, cheap; no frame of delay before the morph)
  const over = (e) => { target = e.target; check(); };
  const leave = (e) => { if (!e.relatedTarget) { target = null; check(); } };
  // the scene's hotspot hover (html.cursor-hot) changes without the target changing
  const mo = new MutationObserver(check);

  function start() {
    if (started) return;
    started = true;
    setRest('m0'); setHot('m0');
    document.head.appendChild(style);
    html.classList.add('cc-on');
    window.addEventListener('pointerover', over, { passive: true });
    document.addEventListener('pointerout', leave, { passive: true });
    mo.observe(html, { attributes: true, attributeFilter: ['class'] });
    check();
  }

  return {
    dispose() {
      stop();
      mo.disconnect();
      window.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', leave);
      html.classList.remove('cc-on');
      html.style.removeProperty('--cc-rest'); html.style.removeProperty('--cc-hot');
      style.remove();
      imgs.forEach((im) => { im.onload = im.onerror = null; });
    },
  };
}
