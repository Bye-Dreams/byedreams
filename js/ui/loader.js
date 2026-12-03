// ─────────────────────────────────────────────────────────────────────────────
//  ui-shell · loader.js — the introduction (#loader): "a painting quietly coming
//  to life" (BRIEF_V3 §8, ART_BIBLE §9 concept A, sketch-to-reality).
//
//  The markup and the first frame are static (index.html + its inline boot script),
//  so the drawing is on screen before any module — or three.js — has loaded. This
//  file only drives it:
//    sketch  first visit: the fixed view as a pencil drawing on paper. The horizon
//            construction line draws itself left → right with the REAL progress of
//            'app:progress'; past 50 / 70 / 88 % a watercolour wash spreads out from
//            the horizon; on 'app:ready' the drawing dissolves into the live canvas
//            (identical framing, 1.1 s). Blue hour uses pale graphite on slate paper.
//    quick   returning visitors (localStorage 'grotto:visited'), deep links and
//            ?autostart: the colour poster at once, a faint progress line, 0.45 s fade.
//    film    (owner 2026-12-03) a first visit to the home: the intro film of the owner's artworks
//            (js/ui/film.js drives it; ready() waits until it has gone dark, then fades into the scene).
//    list    phones / narrow windows / ?list=1: no intro, the list view is the site.
//  Nothing waits on purpose: no minimum durations, no fake percentages.
//
//  createLoader({ env, layout }) → {
//    progress(value0to1), ready() → Promise (resolves once the live canvas shows),
//    showPoster()   switch the backdrop to the colour poster (a section or the list
//                   view opened over the drawing), hide(), revealed(), reframe()
//  }
//    still   v11z: a reload / deep link on a world (or LOADER_STILL 'notes' in index.html's boot): the quick
//            intro with that world's still (assets/poster/<world>.jpg, html[data-still-world]) full-window;
//            js/ui/ui.js holds the reveal until the world has drawn steady frames; useCove() swaps in the
//            cove's poster when the route cannot be restored.
//  Dev: ?loader=<0..1> freezes the intro at that progress (screenshots); it never reveals.
//  Reduced motion: the same fades, shorter; the wash appears without steps.
//  Framing: the drawing / poster (a 16:9 capture of layout.VIEW) is laid exactly on
//  env.view.refRect (where camera.js says the reference frame lies in the window: aspect policy,
//  lens shift and pillarbox included). Until the camera module has published it, the inline boot
//  script's framing stands (the same policy, computed from the window). An env.view without
//  refRect is matched through vfov + horizonY. 'view:changed' re-frames it (ui.js).
//  env read: view (refRect | vfov, horizonY), flags.tod. localStorage written: 'grotto:visited'.
// ─────────────────────────────────────────────────────────────────────────────
import { reducedMotion } from './dom.js';

const DEG = Math.PI / 180;
const WASH_STEPS = [[0.5, '1'], [0.7, '1 2'], [0.88, '1 2 3']];
const SLOW_MS = 20000;           // honest note if the 3D view is unusually slow

export function createLoader({ env, layout }) {
  const html = document.documentElement;
  const el = document.getElementById('loader');
  const art = el && el.querySelector('.ld-art');
  const fill = el && el.querySelector('.ld-horizon-fill');
  const note = document.querySelector('.ld-note');
  const VIEW = (layout && layout.VIEW) || { fov: 50, refAspect: 16 / 9, horizonY: 0.575 };
  const frozen = env.params && env.params.has('loader') ? Math.min(1, Math.max(0, +env.params.get('loader') || 0)) : null;
  let value = 0, washLevel = '', state = el ? 'loading' : 'gone', slowTimer = 0, lastBox = '';
  let resolveShown;
  const shown = new Promise((r) => { resolveShown = r; });

  // 'list' keeps the loader alive but hidden (CSS): closing the page before the scene is
  // ready brings it back as the poster (showPoster), so the canvas is never seen unready.
  if (!el || html.dataset.intro === 'poster') {
    if (el) el.hidden = true;
    state = 'gone';
    resolveShown();
  }
  if (art) art.style.setProperty('--horizon', String(VIEW.horizonY || 0.575));

  /** Map the poster's 16:9 frame onto the live camera (see the header). */
  function frame() {
    const v = env.view;
    if (!art || state === 'gone' || !v) return;      // the boot script's framing stands until then
    art.dataset.framed = '1';                        // … and stops here
    const rr = v.refRect;
    if (rr && [rr.x, rr.y, rr.w, rr.h].every(Number.isFinite) && rr.w > 0 && rr.h > 0) {
      place(rr.x * innerWidth, rr.y * innerHeight, rr.w * innerWidth, rr.h * innerHeight);
      return;
    }
    const canvas = document.getElementById('scene');
    const r = canvas && canvas.getBoundingClientRect();
    const box = r && r.width > 1 && r.height > 1 ? r : { left: 0, top: 0, width: innerWidth, height: Math.max(1, innerHeight) };
    const refTan = Math.tan((VIEW.fov / 2) * DEG);
    if (!Number.isFinite(v.vfov)) return;
    const tanV = Math.tan((v.vfov / 2) * DEG);
    const ph = (box.height * refTan) / tanV, pw = ph * VIEW.refAspect;
    const hy = Number.isFinite(v.horizonY) ? v.horizonY : 0.5 + ((VIEW.horizonY || 0.575) - 0.5) * (refTan / tanV);
    const left = box.left + (box.width - pw) / 2;
    const top = box.top + hy * box.height - (VIEW.horizonY || 0.575) * ph;
    place(left, top, pw, ph);
  }
  function place(left, top, pw, ph) {
    const key = `${pw.toFixed(1)}x${ph.toFixed(1)}@${left.toFixed(1)},${top.toFixed(1)}`;
    if (key === lastBox) return;
    lastBox = key;
    art.style.setProperty('--pw', `${pw.toFixed(1)}px`);
    art.style.setProperty('--ph', `${ph.toFixed(1)}px`);
    art.style.setProperty('--pl', `${left.toFixed(1)}px`);
    art.style.setProperty('--pt', `${top.toFixed(1)}px`);
  }

  function paint(v) {
    if (!el) return;
    // (on the art box: the line's fill and its cloud, styles.css .ld-cloud, both read it)
    (art || fill).style.setProperty('--p0', v.toFixed(4));
    el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    if (window.__introFilm) window.__introFilm.progress(v);
    let level = '';
    for (const [at, lv] of WASH_STEPS) if (v >= at) level = lv;
    if (reducedMotion() && level) level = v >= 0.88 ? '1 2 3' : '';
    if (level !== washLevel) { washLevel = level; el.dataset.wash = level; }
  }

  function progress(v) {
    if (state !== 'loading' || frozen != null || !Number.isFinite(v)) return;
    value = Math.max(value, Math.min(1, v));
    paint(value);
  }

  function showPoster() {
    if (!el || state === 'gone' || html.dataset.intro === 'quick' || html.dataset.intro === 'film') return;   // (the film plays on beneath)
    // the poster of the hour (v8: dawn / golden / blue)
    const p = html.dataset.phase;
    const phase = p === 'dawn' || p === 'golden' || p === 'blue' ? p : 'golden';
    const base = (env && env.posterBase) || 'assets/poster/';   // v11: the cove variant's posters (js/env.js)
    // (v11 final: no blurred placeholder: the loader is black until the sharp poster has loaded and fades in)
    const poster = el.querySelector('.ld-poster');
    if (poster && !poster.getAttribute('src')) poster.src = `${base}${phase}.jpg`;
    html.dataset.intro = 'quick';
  }

  /** v11z: the loader showed a world's still (html[data-still-world]: a reload / deep link on a world) but the
   *  visitor goes home instead (an unknown item, a world that failed): the cove's poster of the hour takes its
   *  place (it fades in over black; no blurred placeholder) and the framing returns to the cove's. */
  function useCove() {
    if (!el || state === 'gone' || !html.dataset.stillWorld) return;
    // (LOADER_STILL 'always': the Notes still stays whatever the visitor ends up on)
    if (html.dataset.stillWorld === 'notes') { delete html.dataset.restoreWorld; return; }
    const p = html.dataset.phase;
    const phase = p === 'dawn' || p === 'golden' || p === 'blue' ? p : 'golden';
    const base = (env && env.posterBase) || 'assets/poster/';
    delete html.dataset.stillWorld;
    delete html.dataset.restoreWorld;
    html.style.removeProperty('--still-bg');
    const poster = el.querySelector('.ld-poster');
    if (poster) { poster.classList.remove('is-loaded'); poster.src = `${base}${phase}.jpg`; }
    html.dataset.intro = 'quick';
    lastBox = '';
    frame();
  }

  function hide() {
    if (!el || state === 'gone') return;
    state = 'gone';
    clearTimeout(slowTimer);
    el.hidden = true;
    resolveShown();
  }

  async function ready() {
    if (!el || state !== 'loading' || frozen != null) return shown;
    state = 'revealing';
    clearTimeout(slowTimer);
    if (note) note.hidden = true;
    value = 1;
    paint(1);
    el.classList.add('is-done');
    const rm = reducedMotion();
    const sketch = html.dataset.intro === 'sketch';
    const film = html.dataset.intro === 'film' && window.__introFilm;
    // Let the line finish and the wash settle for a breath (the scene already renders below).
    if (sketch && !rm) await new Promise((r) => setTimeout(r, 450));
    // the intro film plays its remaining shots (faster now) and goes dark first (js/ui/film.js)
    if (film) {
      await window.__introFilm.finish();
      try { localStorage.setItem('grotto:film', String(Date.now())); } catch { /* private mode */ }
    }
    html.dataset.stage = 'live';
    el.classList.add('is-gone');
    try { localStorage.setItem('grotto:visited', String(Date.now())); } catch { /* private mode */ }
    const ms = rm ? 400 : sketch ? 1100 : film ? 1600 : 450;
    setTimeout(() => { el.hidden = true; state = 'gone'; resolveShown(); }, ms + 60);
    return shown;
  }

  if (state === 'loading') {
    frame();
    addEventListener('resize', frame);
    if (frozen != null) { value = frozen; paint(frozen); }
    else {
      paint(0);
      slowTimer = setTimeout(() => {
        if (state !== 'loading' || !note) return;
        note.textContent = 'The 3D view is still loading.';
        note.hidden = false;
      }, html.dataset.intro === 'film' ? SLOW_MS + 14000 : SLOW_MS);   // (the film's own shots run ~13 s)
    }
  }

  return {
    progress, ready, showPoster, useCove, hide,
    /** Called per frame until the camera module has published env.view. */
    reframe: () => { if (state !== 'gone') frame(); },
    revealed: () => state === 'gone' || state === 'revealing',
    shown,
  };
}
