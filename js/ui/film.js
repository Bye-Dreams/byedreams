/* ui-shell · film.js — the first-visit intro film (owner 2026-12-03, "This Way Home" brief Part I, and: "all those
   loading scenes can just be blurred of the artworks that are already made for now, with nice transitions").

   A plain script (not a module), loaded right after index.html's boot so it runs before the first paint and long
   before three.js. It plays only when the boot chose html[data-intro="film"] (a first visit to the home, or
   ?intro=film); anything else leaves it idle. The shots are the owner's own artworks (assets/intro/), shown
   defocused and crossfaded with CSS opacity / transform / filter only:
     1 grass   the sky through the grass, the name
     2 clouds  the storm clouds of the bridge picture, close; "For My Dreams, Maybe."
     3 bridge  the same picture pulling back to the whole offshore view; "Loading" and the cloud line
     4 waves   the waves close up; it holds here (slow drift) while the site is still loading
     5 dark    near-black deep blue; then js/ui/loader.js fades it into the live home
   Real loading: the line shows the true progress; once the site is ready the remaining shots run faster; a slow
   load holds on the waves. Skip: the button or Escape. Reduced motion: plain crossfades, shorter, no zoom / blur
   changes. Seen once: localStorage 'grotto:film' (set by loader.js when the film hands over).
   window.__introFilm = { progress(0..1), ready(), finish() → Promise (resolves when the screen is dark), skip() }.
*/
(function () {
  var html = document.documentElement;
  var root = document.querySelector('.ld-film');
  var title = document.querySelector('.ld-title');
  var skipBtn = document.querySelector('.ld-skip');
  var api = { progress: function () {}, ready: function () {}, finish: function () { return Promise.resolve(); }, skip: function () {} };
  window.__introFilm = api;
  if (!root || html.getAttribute('data-intro') !== 'film') return;

  var rm = false;
  try { rm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }
  if (rm) html.classList.add('film-rm');
  var shots = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-shot]'), function (el) { shots[el.getAttribute('data-shot')] = el; });
  // images: only this path downloads them
  Array.prototype.forEach.call(root.querySelectorAll('img[data-src]'), function (img) { img.src = img.getAttribute('data-src'); });

  // [step name, normal ms, ms once the site is ready]
  var STEPS = rm
    ? [['grass', 1800, 1200], ['clouds', 1600, 1000], ['bridge', 1800, 1200], ['waves', 1800, 1000]]
    : [['grass', 3400, 2200], ['clouds', 3000, 1900], ['bridge', 3600, 2400], ['waves', 3200, 1800]];
  var DARK_MS = rm ? 600 : 1400;
  var i = -1, timer = 0, isReady = false, done = false, holding = false, finishing = null, resolveDark;
  var dark = new Promise(function (r) { resolveDark = r; });

  function setStep(name) {
    root.setAttribute('data-step', name);
    title && title.setAttribute('data-step', name);
  }
  function next() {
    clearTimeout(timer);
    if (html.getAttribute('data-intro') !== 'film') { goDark(true); return; }     // a section / the poster took over
    if (i >= STEPS.length - 1) {
      // the last shot: hold (gentle drift) until the site is ready
      if (isReady) goDark(false); else holding = true;
      return;
    }
    i++;
    setStep(STEPS[i][0]);
    timer = setTimeout(next, isReady ? STEPS[i][2] : STEPS[i][1]);
  }
  function goDark(now) {
    if (done) return;
    done = true; holding = false;
    clearTimeout(timer);
    setStep('dark');
    root.classList.add('is-dark');
    setTimeout(resolveDark, now ? 0 : DARK_MS);
  }

  api.progress = function (v) {
    if (!title || !isFinite(v)) return;
    title.style.setProperty('--fp', Math.max(0, Math.min(1, v)).toFixed(4));
  };
  api.ready = function () {
    isReady = true;
    api.progress(1);
    if (holding) goDark(false);
  };
  api.finish = function () {
    api.ready();
    return dark;
  };
  api.skip = function () {
    if (done) return;
    root.classList.add('is-skipped');
    if (skipBtn) skipBtn.hidden = true;
    if (isReady) { DARK_MS = 500; goDark(false); return; }
    // not loaded yet: straight to the last shot, which holds with the loading line
    i = STEPS.length - 2;
    next();
  };
  if (skipBtn) {
    skipBtn.hidden = false;
    skipBtn.addEventListener('click', function () { api.skip(); });
  }
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && !done) api.skip(); });

  // start once the first shot has its image (or after 1.5 s whatever happens: a black screen is never held longer)
  var first = shots.grass && shots.grass.querySelector('img');
  var started = false;
  function start() { if (started) return; started = true; next(); }
  if (first && !first.complete) { first.addEventListener('load', start); first.addEventListener('error', start); setTimeout(start, 1500); }
  else start();
})();
