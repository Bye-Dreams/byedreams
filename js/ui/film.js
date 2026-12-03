/* ui-shell · film.js — the intro, the site's loader (owner 2026-12-03, "This Way Home" brief Part I; then 2026-12-03
   later: "can you just keep the loading to only the first one like with the grass and sky"; "use this font instead for
   Jester Yang and at the bottom keep it as For my dreams, maybe..."; "make sure the loading just goes smoothly almost
   like an animation rather than clunky loading"; "don't have that skip intro option").

   A plain script (not a module), loaded right after index.html's boot so it runs before the first paint and long
   before three.js. It plays when the boot chose html[data-intro="film"] (every 3D page load; ?intro=quick shows the
   old still). ONE shot: the owner's artwork of the sky through the grass, blurred once offline (tools/make_intro.py).
   Over it, in order: the name (Newsreader, as the Contact title), the tagline beneath it, then the loading line with
   the cursor's cloud riding its head.
   The line is an ANIMATION, not a meter: it glides on the compositor (Web Animations, transform only) along an
   ease-out that never quite arrives, whatever the main thread is doing while the scene builds; when the site is
   ready it eases on from wherever it is to the end, rests a moment, and the screen goes dark. So it never jumps,
   never stalls on a busy frame. html[data-film] "repeat" (a refresh) and "short" (a deep link) play the same shot,
   only quicker. Reduced motion: fades only, the line fills plainly.
   window.__introFilm = { progress(0..1) (ignored: kept for js/ui/loader.js), ready(), finish() → Promise (resolves
   when the screen is dark), skip() (no-op: there is no skipping) }.
*/
(function () {
  var html = document.documentElement;
  var root = document.querySelector('.ld-film');
  var title = document.querySelector('.ld-title');
  var api = { progress: function () {}, ready: function () {}, finish: function () { return Promise.resolve(); }, skip: function () {} };
  window.__introFilm = api;
  if (!root || html.getAttribute('data-intro') !== 'film') return;

  var rm = false;
  try { rm = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }
  if (rm) html.classList.add('film-rm');
  var kind = html.getAttribute('data-film') || 'full';
  // when each line comes in (ms from the start), how long the line takes to (almost) fill, and the least time it runs
  var T = {
    full: { name: 500, tag: 1900, bar: 3300, run: 5200, least: 2200 },
    repeat: { name: 300, tag: 1100, bar: 1900, run: 3600, least: 1500 },
    short: { name: 200, tag: 700, bar: 1200, run: 3000, least: 1200 },
  }[kind] || null;
  if (!T) T = { name: 500, tag: 1900, bar: 3300, run: 5200, least: 2200 };

  var shot = root.querySelector('[data-shot="grass"]');
  var img = shot && shot.querySelector('img[data-src]');
  var decoded = Promise.resolve();
  if (img) {
    img.src = img.getAttribute('data-src');
    decoded = (img.decode ? img.decode() : Promise.resolve()).catch(function () { /* show it anyway */ });
  }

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
  var isReady = false, done = false, barAt = 0, resolveDark, started = false, t0 = 0;
  var dark = new Promise(function (r) { resolveDark = r; });
  var fill = title && title.querySelector('.ld-bar-fill');
  var head = title && title.querySelector('.ld-bar-head');
  var run = null;          // { fill, head } the gliding animations

  function setStep(step) {
    root.setAttribute('data-step', step);
    if (title) title.setAttribute('data-step', step);
  }
  var NEAR = 0.9;          // how far the glide goes on its own (it eases toward this and never quite stops)
  var GLIDE = 'cubic-bezier(.22, .61, .36, 1)';
  function glide() {
    if (!fill || !head || !fill.animate) return;
    run = {
      fill: fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(' + NEAR + ')' }], { duration: rm ? 1 : T.run, easing: GLIDE, fill: 'forwards' }),
      head: head.animate([{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(' + NEAR * 100 + '%,0,0)' }], { duration: rm ? 1 : T.run, easing: GLIDE, fill: 'forwards' }),
    };
  }
  /** from wherever the glide is, on to the end; resolves when it is there */
  function arrive() {
    return new Promise(function (resolve) {
      if (!run) { resolve(); return; }
      var p = 0;
      try { p = run.fill.effect.getComputedTiming().progress || 0; } catch (e) { p = 0.5; }
      if (run.fill.playState === 'finished') p = 1;
      var at = p * NEAR;
      run.fill.cancel(); run.head.cancel();
      var ms = rm ? 300 : Math.round(500 + (1 - at) * 900);
      var opt = { duration: ms, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' };
      var f = fill.animate([{ transform: 'scaleX(' + at + ')' }, { transform: 'scaleX(1)' }], opt);
      head.animate([{ transform: 'translate3d(' + at * 100 + '%,0,0)' }, { transform: 'translate3d(100%,0,0)' }], opt);
      f.onfinish = function () { resolve(); };
      setTimeout(resolve, ms + 200);
    });
  }
  function maybeFinish() {
    if (done || !isReady || !barAt) return;
    var wait = Math.max(0, barAt + T.least - performance.now());
    done = true;
    setTimeout(function () {
      arrive().then(function () {
        setTimeout(function () {
          setStep('dark');
          root.classList.add('is-dark');
          setTimeout(resolveDark, DARK_MS);
        }, rm ? 100 : 450);
      });
    }, wait);
  }

  api.ready = function () { isReady = true; maybeFinish(); };
  api.finish = function () { api.ready(); return dark; };

  function start() {
    if (started) return;
    started = true;
    t0 = performance.now();
    root.classList.add('is-on');
    if (shot) requestAnimationFrame(function () { shot.classList.add('is-in'); });
    setTimeout(function () { setStep('name'); }, T.name);
    setTimeout(function () { setStep('tag'); }, T.tag);
    setTimeout(function () { setStep('bar'); barAt = performance.now(); glide(); maybeFinish(); }, T.bar);
  }
  // start once the shot is decoded (never more than 1.2 s of plain dark)
  decoded.then(start);
  setTimeout(start, 1200);
})();
