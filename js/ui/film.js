/* ui-shell · film.js — the intro film, the site's loader (owner 2026-12-03, "This Way Home" brief Part I, and: "all
   those loading scenes can just be blurred of the artworks that are already made for now, with nice transitions";
   "make the transitions smoother … all the scenes as they are, do not do those weird zoom ins and outs, and keep them
   quite blurred … add some more movement feels"; "when I refresh it goes back to old version of loading, fix";
   "if we already loaded everything from first time and user is just refreshing, then we only load through the second
   image"; "the cloud … should be full not transparent and it should follow the loading line closely"; "it feels a
   bit glitchy"; "we need to have everything smooth").

   A plain script (not a module), loaded right after index.html's boot so it runs before the first paint and long
   before three.js. It plays when the boot chose html[data-intro="film"] (every 3D page load; ?intro=quick shows the
   old still). The shots are the owner's own artworks, whole, blurred ONCE offline (tools/make_intro.py: the browser
   never runs a CSS blur, whose re-rasterising made the crossfades hitch), each crossfading in OVER the last (no dip
   to black between them):
     grass    the sky through the grass; the name
     tag      the same; "For My Dreams, Maybe."
     bridge   the offshore bridge; "Loading" and the line, the cursor's cloud riding its head
     waves    the waves; it holds here while the site is still loading
     dark     near-black deep blue; then js/ui/loader.js fades it into the live site
   html[data-film] (index.html's boot): "repeat" (this browser has seen the film: a refresh) plays grass → bridge
   only and holds on the bridge; "short" (a reload / deep link on a route) is the bridge alone.
   Smoothness: everything that moves is a compositor animation of transform / opacity on its own layer (shots,
   mist, motes by the Web Animations API, grain, the breathing light, the line and its cloud: the cloud moves by the
   same transform transition as the line's fill, so it can never lag it, even while the main thread builds the
   scene); no blend modes, no animated filters; each shot's image is decoded before it fades in. Real loading: the
   line shows the true progress; once the site is ready the remaining shots run faster. Skip: button or Escape.
   Reduced motion: crossfades only.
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
  var kind = html.getAttribute('data-film') || 'full';
  var shots = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-shot]'), function (el) { shots[el.getAttribute('data-shot')] = el; });

  // [step, shot, normal ms, ms once the site is ready]
  var ALL = {
    full: [['grass', 'grass', 4200, 2800], ['tag', 'grass', 3600, 2400], ['bridge', 'bridge', 5200, 3400], ['waves', 'waves', 4400, 3000]],
    repeat: [['grass', 'grass', 3000, 2200], ['bridge', 'bridge', 3400, 2600]],
    short: [['bridge', 'bridge', 2400, 1800]],
  };
  var STEPS = ALL[kind] || ALL.full;
  if (rm) STEPS = STEPS.map(function (s) { return [s[0], s[1], Math.round(s[2] * 0.5), Math.round(s[3] * 0.5)]; });
  // only the images this kind of film shows are fetched
  var used = {};
  STEPS.forEach(function (s) { used[s[1]] = 1; });
  var decoded = {};
  Object.keys(shots).forEach(function (n) {
    var img = shots[n].querySelector('img[data-src]');
    if (!img || !used[n]) return;
    img.src = img.getAttribute('data-src');
    decoded[n] = (img.decode ? img.decode() : Promise.resolve()).catch(function () { /* show it anyway */ });
  });

  // motes: soft points of light carried on the wind (Web Animations: compositor-run, explicit numbers)
  var motes = root.querySelector('.fm-motes');
  if (motes && !rm && motes.animate) {
    var W = innerWidth, H = innerHeight;
    for (var k = 0; k < 30; k++) {
      var m = document.createElement('i');
      var size = 3 + Math.pow(Math.random(), 2.4) * 20;
      var a = 0.16 + Math.random() * 0.42;
      m.style.left = (Math.random() * 104 - 2).toFixed(1) + '%';
      m.style.top = (30 + Math.random() * 66).toFixed(1) + '%';
      m.style.width = m.style.height = size.toFixed(1) + 'px';
      motes.appendChild(m);
      var dx = -(0.06 + Math.random() * 0.14) * W, dy = -(0.02 + Math.random() * 0.08) * H;
      var sway = (Math.random() - 0.5) * 0.03 * H;
      var dur = 14000 + Math.random() * 16000;
      m.animate([
        { transform: 'translate3d(0,0,0)', opacity: 0 },
        { transform: 'translate3d(' + (dx * 0.3).toFixed(1) + 'px,' + (dy * 0.3 + sway).toFixed(1) + 'px,0)', opacity: a, offset: 0.3 },
        { transform: 'translate3d(' + (dx * 0.7).toFixed(1) + 'px,' + (dy * 0.7 - sway).toFixed(1) + 'px,0)', opacity: a * 0.75, offset: 0.7 },
        { transform: 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)', opacity: 0 },
      ], { duration: dur, delay: -Math.random() * dur, iterations: Infinity, easing: 'linear' });
    }
  }

  var DARK_MS = rm ? 700 : 1800;
  var i = -1, timer = 0, isReady = false, done = false, holding = false, resolveDark, z = 1, current = null;
  var dark = new Promise(function (r) { resolveDark = r; });

  function show(shotName) {
    var el = shots[shotName];
    if (!el || el === current) return;
    var prev = current;
    current = el;
    el.style.zIndex = String(++z);       // the new shot fades in on top; the last stays whole beneath it …
    (decoded[shotName] || Promise.resolve()).then(function () {
      requestAnimationFrame(function () { el.classList.add('is-in'); });
      if (prev) setTimeout(function () { if (prev !== current) prev.classList.remove('is-in'); }, rm ? 1100 : 3500);   // … until covered
    });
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

  // start once the first shot is decoded (never more than 1.2 s of plain dark)
  var started = false;
  function start() { if (started) return; started = true; root.classList.add('is-on'); next(); }
  (decoded[STEPS[0][1]] || Promise.resolve()).then(start);
  setTimeout(start, 1200);
})();
