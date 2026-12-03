/* ui-shell · film.js — the intro film, the site's loader (owner 2026-12-03, "This Way Home" brief Part I, and: "all
   those loading scenes can just be blurred of the artworks that are already made for now, with nice transitions";
   then: "make the transitions smoother … all the scenes as they are, do not do those weird zoom ins and outs, and
   keep them quite blurred … add some more movement feels … when I refresh it goes back to the old version").

   A plain script (not a module), loaded right after index.html's boot so it runs before the first paint and long
   before three.js. It plays when the boot chose html[data-intro="film"] (every 3D page load; ?intro=quick for the
   old still). The shots are the owner's own artworks (assets/intro/), whole (never cropped or zoomed), held at one
   steady blur, each crossfading in OVER the last (no dip to black between them):
     grass    the sky through the grass; the name
     tag      the same; "For My Dreams, Maybe."
     bridge   the offshore bridge; "Loading" and the cloud line
     waves    the waves; it holds here while the site is still loading
     dark     near-black deep blue; then js/ui/loader.js fades it into the live site
   Movement comes from layers the compositor animates (transform / opacity only, so it stays smooth while the main
   thread is busy building the scene): two banks of mist drifting at different speeds, soft motes of light carried
   on the wind, film grain, a slow breathing of the light. A reload or a deep link (html[data-film="short"]) starts
   at the bridge. Real loading: the line shows the true progress; once the site is ready the remaining shots run
   faster; a slow load holds on the waves. Skip: the button or Escape. Reduced motion: crossfades only.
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
  var short = html.getAttribute('data-film') === 'short';
  var shots = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-shot]'), function (el) { shots[el.getAttribute('data-shot')] = el; });
  Array.prototype.forEach.call(root.querySelectorAll('img[data-src]'), function (img) { img.src = img.getAttribute('data-src'); });

  // motes: soft points of light drifting on the wind (each its own CSS animation, randomised once)
  var motes = root.querySelector('.fm-motes');
  if (motes && !rm) {
    for (var k = 0; k < 34; k++) {
      var m = document.createElement('i');
      var size = 3 + Math.pow(Math.random(), 2.2) * 22;
      m.style.cssText = '--x:' + (Math.random() * 100).toFixed(1) + '%;--y:' + (35 + Math.random() * 62).toFixed(1) + '%;--s:' + size.toFixed(1)
        + 'px;--a:' + (0.18 + Math.random() * 0.42).toFixed(2) + ';--dx:' + (-6 - Math.random() * 14).toFixed(1) + 'vw;--dy:' + (-2 - Math.random() * 8).toFixed(1)
        + 'vh;--t:' + (14 + Math.random() * 16).toFixed(1) + 's;--d:-' + (Math.random() * 30).toFixed(1) + 's';
      motes.appendChild(m);
    }
  }

  // [step, shot, normal ms, ms once the site is ready]
  var STEPS = rm
    ? [['grass', 'grass', 2200, 1400], ['tag', 'grass', 1800, 1000], ['bridge', 'bridge', 2200, 1400], ['waves', 'waves', 2000, 1200]]
    : [['grass', 'grass', 4200, 2800], ['tag', 'grass', 3600, 2400], ['bridge', 'bridge', 5200, 3400], ['waves', 'waves', 4400, 3000]];
  var DARK_MS = rm ? 700 : 1800;
  var i = short ? 1 : -1, timer = 0, isReady = false, done = false, holding = false, resolveDark, z = 1, current = null;
  var dark = new Promise(function (r) { resolveDark = r; });

  function show(shotName) {
    var el = shots[shotName];
    if (!el || el === current) return;
    var prev = current;
    current = el;
    el.style.zIndex = String(++z);       // the new shot fades in on top; the last stays whole beneath it …
    el.classList.add('is-in');
    if (prev) setTimeout(function () { if (prev !== current) prev.classList.remove('is-in'); }, rm ? 1100 : 3400);   // … until it is covered
  }
  function setStep(step) {
    root.setAttribute('data-step', step);
    if (title) title.setAttribute('data-step', step);
  }
  function next() {
    clearTimeout(timer);
    if (html.getAttribute('data-intro') !== 'film') { goDark(true); return; }
    if (i >= STEPS.length - 1) {
      if (isReady) goDark(false); else holding = true;
      return;
    }
    i++;
    setStep(STEPS[i][0]);
    show(STEPS[i][1]);
    timer = setTimeout(next, isReady ? STEPS[i][3] : STEPS[i][2]);
  }
  function goDark(now) {
    if (done) return;
    done = true; holding = false;
    clearTimeout(timer);
    if (skipBtn) skipBtn.hidden = true;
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
  api.finish = function () { api.ready(); return dark; };
  api.skip = function () {
    if (done) return;
    if (skipBtn) skipBtn.hidden = true;
    if (isReady) { DARK_MS = 900; goDark(false); return; }
    i = STEPS.length - 2;        // not loaded yet: on to the last shot, which holds with the loading line
    next();
  };
  if (skipBtn) {
    skipBtn.hidden = false;
    skipBtn.addEventListener('click', function () { api.skip(); });
  }
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && !done) api.skip(); });

  // start once the first shot's image is in (never more than 1.2 s of plain dark)
  var first = shots[STEPS[i + 1][1]] && shots[STEPS[i + 1][1]].querySelector('img');
  var started = false;
  function start() { if (started) return; started = true; root.classList.add('is-on'); next(); }
  if (first && !first.complete) { first.addEventListener('load', start); first.addEventListener('error', start); setTimeout(start, 1200); }
  else start();
})();
