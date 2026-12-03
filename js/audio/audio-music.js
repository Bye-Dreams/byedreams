// Background music, separate from the synthesized ambience. Created by audio.js (the desktop cove, per scene)
// and by js/ui/ui.js (the phone page: the owner's own track alone, as before); follows env.settings.music /
// env.settings.volumes.
//
//   createMusic({ src, tracks, scene, volumes, disabled, onState }) -> {
//     want(on)              on/off (the visitor's choice). Off fades out, then pauses where it is; on
//                           resumes from there with a fade-in — it never restarts on its own (unless the
//                           scene changed while it was off: then on starts the new scene's music)
//     setScene(name)        v11 pass 3: the scene whose playlist plays (a key of `tracks`; unknown names and
//                           null are ignored, so an overlay such as Art keeps whatever is playing). While
//                           the music plays, the new scene's first track cross-fades in over XFADE seconds
//                           (equal power) as the old one fades out (a late-loading track fades in from
//                           its first sound)
//     setVolumes({ master, music })   0..1 sliders → gain v^1.5 (the ambience's taper), smooth ramps
//     state() -> { wanted, playing, armed, failed, src, scene, track, gain, currentTime, duration, loops,
//                  context, fade, level, decks, events }
//     dispose()
//   }
//   onState({ on, playing }) after every change of either.
//   Without `tracks` (the phone page) the playlist is `src` alone (assets/audio/Cove.mp3): one track that
//   plays out, rests GAP seconds and comes back with a LOOP_IN fade-in, exactly as in v10.
//
// Per-scene playlists (v11 pass 3, SCENE_TRACKS below; the owner dropped the files into assets/audio/ named by
// scene, "<Scene> - <title>.mp3"; the not-openly-licensed ones live in assets/private/audio/ with rows in
// assets/private/SOURCES.md). Within a scene the first track is random (never the one last heard in that
// scene), then the list plays through in a shuffled order without an immediate repeat, looping; between two
// tracks (Part Q) the next one rises under the last one's fading tail in one equal-power cross-fade of the
// track's `fadeOut` s that is complete at its `end` (HANDOVER below; no silence, no cut). A scene change cross-fades
// to a fresh random track of the new scene; returning to a scene starts a fresh track there. Only the track
// about to play is loaded (one <audio> element per playing or fading track; nothing is fetched while the
// music is off). A track that cannot load is skipped (said once); a scene with none left stays silent.
//
// Why its own small graph: each track is an HTMLAudioElement (streamed, never decoded whole into memory) →
// a MediaElementSource → its trim (the per-track loudness match) → its cross-fade gain → one level gain
// (sliders) → one fade gain (on / off, a hidden tab) → destination, in its own AudioContext at the device
// rate. The ambience's context runs at 32 kHz (16 kHz of bandwidth is plenty for surf, not for music) and is
// suspended whenever the ambience is off, while the music has to play on its own. Without Web Audio the
// element's own volume is used (stepped fades).
//
// Autoplay: music is on at every visit (js/ui/settings.js). Before the visitor's first gesture the track
// tries to start on its own (element only, no AudioContext: a context made before a gesture stays
// suspended and would silence the element); browsers that allow it (Chrome after earlier listening on
// the site, a desktop browser set to allow sound) play it with a fade-in. Where the browser blocks it,
// that element is dropped and the music waits for the first real gesture on the page — a click / tap
// (pointerup, touchend, click) or a key press (keydown) — and starts then with the full Web Audio route.
// Keys the browser does not count as activation (Esc, a bare modifier) leave it waiting. Scrolling and
// hovering are not gestures in any browser, so they cannot start it.
// Section / hash navigation inside a scene never touches the element: it keeps playing at the same position.
// While the tab is hidden the music pauses and fades back in where it was.
//
// Cove.mp3 (decoded in headless Chrome, 2026-11-20: 58.87 s, 48 kHz stereo, peak −3.5 dBFS, RMS −19.9 dBFS):
// the track opens from 0.33 s of silence with a quick swell (−28 → −18 dB over its first 2 s) and ends
// on its own long fade (the last 10 s at −26 dB RMS, silent below −60 dB from 57.6 s). A seamless loop
// would join that faded tail straight onto the swell; instead it plays out its own ending, rests GAP
// seconds (the ambience carries the scene) and comes back with a gentle LOOP_IN fade-in.
// Level: the master × music sliders at their v10 arrival defaults (0.5 × 0.6 → −15.7 dB; it was 0.8 × 0.6,
// −9.6 dB) put the track at ≈ −33 LUFS (offline, .snaps/v10/audio/levels.txt; −27 before v10); with both
// sliders at 1 it is ≈ −17.7 LUFS. MUSIC_TRIM is there to balance a louder master.
// Every other track's `gain` brings its integrated loudness (BS.1770-4, gated, decoded in headless Chrome
// at 48 kHz, 2026-11-21; .snaps/v11-music/main/gains.txt) to Cove.mp3's −17.1 LUFS, so every scene's music sits
// at the v10 music level: gain = 10^((−17.08 − L) / 20), capped so no track's peak exceeds −0.3 dBFS after its gain
// even with both sliders at 1 (only Pure Sky is held back, 1 LU under).

const SRC = 'assets/audio/Cove.mp3';
// scene → [{ src, gain }]. 'cove' = the painted and plate coves; 'classic' = the classic cove (?cove=classic),
// which keeps the owner's track alone; Art is an overlay, not a scene (whatever plays keeps playing).
// Left out: "Experience - 1034643047.mp3" (25.7 s, a fragment; it stays in assets/private/audio/).
// Part Q: `end` = where the music has died away (s; the handover's cross-fade is complete there) and `fadeOut` = the
// cross-fade's length (s), from each file's 0.5 s RMS envelope (decoded in headless Chrome, 2026-11-22): `end` is
// about where the tail falls 15-25 dB under the track's RMS. Legend of the Wind and The Waters Above have no tail
// at all (full level to the last sample: a loop cut), so they get the longest fade, 8 s, ending just before the cut.
export const SCENE_TRACKS = {
  // (2026-12-03) the Music room plays its own records (js/audio/music-adapters.js): no background music there
  music: [],
  cove: [
    { src: SRC, gain: 1, end: 55.5, fadeOut: 6 },                                          // −17.08 LUFS (the reference); own fade, silent from 56 s
    { src: 'assets/private/audio/Cove - 風の伝説 (風の谷のナウシカ).mp3', gain: 0.979, end: 224, fadeOut: 8 },   // −16.90 LUFS, 224.7 s; a soft −15 dB coda from 215 s
  ],
  classic: [{ src: SRC, gain: 1 }],
  contact: [
    { src: 'assets/private/audio/Contact - Geysers and Gullies.mp3', gain: 0.78, end: 180, fadeOut: 7 },     // −14.92 LUFS, 190.7 s; tail −25 dB at 180 s
    { src: 'assets/private/audio/Contact - Legend of the Wind.mp3', gain: 2.56, end: 43, fadeOut: 8 },       // −25.25 LUFS, 43.3 s; no tail (cut)
    { src: 'assets/private/audio/Contact - Pure Sky.mp3', gain: 1.62, end: 60.5, fadeOut: 7 },               // −22.32 LUFS, 65.7 s (capped: peak −0.3 dBFS, 1 LU under); tail −25 dB at 60.5 s
  ],
  experience: [
    { src: 'assets/private/audio/Experience - The Waters Above.mp3', gain: 1.75, end: 78.4, fadeOut: 8 },    // −21.94 LUFS, 78.7 s; no tail (cut)
    { src: 'assets/private/audio/Experience - 苍穹海.mp3', gain: 2.2, end: 88, fadeOut: 8 },                // −23.93 LUFS, 92.9 s; long taper 75-88 s
  ],
  notes: [
    { src: 'assets/private/audio/Notes - Genshin Impact Main Theme.mp3', gain: 0.519, end: 99, fadeOut: 7 },  // −11.39 LUFS, 106.6 s; tail −25 dB at 99 s
    { src: 'assets/private/audio/Notes - The House At Swamp Bottom.mp3', gain: 4.1, end: 86, fadeOut: 7 },    // −29.33 LUFS, 89.8 s; tail −25 dB at 86 s
    { src: 'assets/private/audio/Notes - While Cutting Tomatoes.mp3', gain: 1.68, end: 66.5, fadeOut: 7 },    // −21.57 LUFS, 74.0 s; tail −25 dB at 66.5 s
  ],
};

const TAPER = 1.5;            // the same slider taper as the ambience (audio-graph.js)
const MUSIC_TRIM = 0.95;  // owner 2026-11-23: ambience and trees slightly louder against the music (was 1.2, about -2 dB)
const FADE_ON = 1.6;          // s: a switch-on (or a resume after a hidden tab)
const FADE_OFF = 0.9;         // s: a switch-off, then pause
const LOOP_IN = 2.5;          // s: the fade-in when a track (re)starts within a scene
const GAP = 8;                // s of rest between a lone track's own ending and its next start
const GAP_NEXT = 0.5;         // s of rest between two tracks of a playlist, only when the handover could not run
                              // (an unknown duration): normally the next track rises under the last one's tail
const XFADE = 2.5;            // s: the cross-fade between two scenes' music (equal power)
// Part Q (owner 2026-11-22: "The Legend of the Wind song ends too abrupt for contact, can you make it end
// smoother, and connect to the next song better?"): within a playlist a track no longer plays to its last
// sample and rests; HANDOVER s before its `end` (SCENE_TRACKS, where its music has really died away; default
// the file's end) it starts to fade out and the next track fades in under it, one equal-power cross-fade of
// the track's `fadeOut` s (default HANDOVER) that is complete at `end`: no silence, no cut. The next track is
// loaded PRELOAD s before that, so it is ready to sound on time.
const HANDOVER = 7;           // s: the default overlapping cross-fade between two tracks of a playlist
const PRELOAD = 15;           // s before a handover: the next track's element is created and starts loading
const VOLUME_TAU = 0.08;      // s: slider ramps
const EVENTS_KEPT = 40;       // state().events: the last music events (inspection / tests)
// Where autoplay is blocked the music waits for one of these (and an element-only autoplay moves onto
// Web Audio at the first one); the start is deferred (GESTURE_DEFER) past the event's own
// handlers and the click that follows a pointerup, so a first click that is the music switch itself
// (turning it off) never plays a blip first. (A pointerdown is always followed by a pointerup, and
// touchstart does not count as activation in browsers, so the ends of the gesture are what we listen to.)
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'];
const GESTURE_DEFER = 40;     // ms
// Enter / Space on a control activates it with a click of its own (on keyup for Space); that click is
// the gesture that starts the music, so a keyboard press of the music switch itself turns it off cleanly.
const CONTROL = 'button, a[href], input, select, textarea, summary, label, [role="button"], [role="radio"], [role="switch"], [role="menuitem"], [role="tab"]';

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
/** The music's gain at these sliders ({ master, music } 0..1), before a track's own trim: also used by the offline level check (audio-preview.js). */
export const musicLevel = (v) => MUSIC_TRIM * Math.pow(clamp01(v.master), TAPER) * Math.pow(clamp01(v.music), TAPER);
// the equal-power curve: a rise follows sin, a fall cos (k = 0..1 of the way)
const ease = (from, to, k) => from + (to - from) * (to > from ? Math.sin((k * Math.PI) / 2) : 1 - Math.cos((k * Math.PI) / 2));

export function createMusic({ src = SRC, tracks = null, scene: scene0 = null, volumes = {}, disabled = false, onState = () => {} } = {}) {
  const lists = tracks && typeof tracks === 'object' ? tracks : {};
  const solo = [{ src, gain: 1 }];          // the phone page / no playlists: the one track
  let scene = scene0 && lists[scene0] ? scene0 : null;
  let wanted = false, cur = null, ac = null, level = null, fade = null, armed = false;
  const fading = new Set();                 // decks fading out after a scene change or a handover (dropped when silent)
  let queued = null;                        // the playlist's next track, loading (not playing) ahead of a handover
  let elFade = 0, elTimer = 0;              // element-only route (an autoplay before any gesture): its fade 0..1
  let pauseTimer = 0, gapTimer = 0, loops = 0, lastSig = '', disposed = false;
  let stale = false;                        // the scene changed while the music was off / hidden: start fresh
  let vols = { master: 0.5, music: 0.6, ...volumes };   // js/ui/settings.js DEFAULTS
  const bad = new Set();                    // tracks that could not load (said once, never asked for again)
  let order = [], lastOf = {};              // the scene's shuffled order still to play; the last track per scene
  const events = [];
  const t0 = performance.now();

  const list = () => (scene ? lists[scene] : solo);
  const playable = () => list().filter((t) => !bad.has(t.src));
  const target = () => musicLevel(vols);
  const failed = () => !playable().length;
  const playing = () => !!(cur && !cur.failed && !cur.el.error && !cur.el.paused && !cur.el.ended);
  const log = (what, extra = {}) => {
    events.push({ t: +((performance.now() - t0) / 1000).toFixed(2), what, scene: scene || 'solo', ...extra });
    if (events.length > EVENTS_KEPT) events.shift();
  };

  function report() {
    const st = { on: wanted, playing: playing() };
    const sig = `${st.on}|${st.playing}`;
    if (sig === lastSig) return;
    lastSig = sig;
    try { onState(st); } catch (err) { console.error('[music] state listener', err); }
  }

  // ---------------------------------------------------------------- the playlist
  // The next track of this scene: a shuffled pass through its playable tracks, never the same twice running
  // (also across a re-shuffle and on a return to the scene).
  function nextTrack() {
    const ts = playable();
    if (!ts.length) return null;
    if (ts.length === 1) { order = []; return ts[0]; }
    order = order.filter((t) => ts.includes(t));
    if (!order.length) {
      order = ts.slice();
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      const last = lastOf[scene || ''];
      if (order[0] === last) order.push(order.shift());
    }
    const t = order.shift();
    lastOf[scene || ''] = t;
    return t;
  }

  // ---------------------------------------------------------------- decks (one element per track)
  function makeDeck(track, xf) {
    const el = new Audio();
    el.preload = 'auto';
    el.loop = false;
    // inSec / inAt: a fade-in started at once (on the audio clock, so a busy main thread cannot delay it);
    // if the track only begins to sound later (a slow load) the fade restarts from 0 at its first sound, so
    // it never jumps in part-way up its ramp
    const d = { el, track, xfVal: xf, node: null, trim: null, xf: null, xfTimer: 0, dropTimer: 0, failed: false, inSec: 0, inAt: 0, handed: false };
    d.onEnded = () => onEnded(d);
    d.onError = () => onError(d);
    d.onTime = () => onTime(d);
    d.onPlaying = () => {
      if (d.inSec) {
        const late = (performance.now() - d.inAt) / 1000, sec = d.inSec;
        d.inSec = 0;
        if (late > 0.35 && !(el.currentTime > 0.15)) { xfRamp(d, 1, sec, 0); log('in', { src: track.src, late: +late.toFixed(2) }); }
      }
      report();
    };
    el.addEventListener('ended', d.onEnded);
    el.addEventListener('timeupdate', d.onTime);
    el.addEventListener('playing', d.onPlaying);
    el.addEventListener('pause', report);
    el.addEventListener('error', d.onError);
    el.src = encodeURI(track.src);
    el.volume = 0;
    if (ac) connect(d);
    else elVolume(d);
    log('load', { src: track.src, gain: track.gain });
    return d;
  }

  function connect(d) {
    if (d.node || !ac) return;
    try {
      d.trim = ac.createGain();
      d.xf = ac.createGain();
      d.trim.gain.value = d.track.gain;
      d.xf.gain.value = d.xfVal;
      d.node = ac.createMediaElementSource(d.el);
      d.node.connect(d.trim).connect(d.xf).connect(level);
      d.el.volume = 1;
    } catch (err) {
      console.warn('[music] could not route', d.track.src, err);
      d.trim = d.xf = d.node = null;
      elVolume(d);
    }
  }

  // the element's own volume (the element-only route, before any gesture, or without Web Audio)
  function elVolume(d) {
    if (d.node) return;
    d.el.volume = Math.min(1, Math.max(0, target() * elFade * d.track.gain * d.xfVal));
  }
  const allDecks = () => [...(cur ? [cur] : []), ...fading, ...(queued ? [queued] : [])];
  const elVolumes = () => { for (const d of allDecks()) elVolume(d); };

  function dropDeck(d) {
    if (!d) return;
    clearInterval(d.xfTimer); clearTimeout(d.dropTimer);
    const { el } = d;
    el.removeEventListener('ended', d.onEnded); el.removeEventListener('playing', d.onPlaying);
    el.removeEventListener('pause', report); el.removeEventListener('error', d.onError);
    el.removeEventListener('timeupdate', d.onTime);
    try { el.pause(); } catch { /* already stopped */ }
    el.removeAttribute('src'); el.load();
    if (d.node) { try { d.node.disconnect(); d.xf.disconnect(); } catch { /* gone */ } }
    fading.delete(d);
    if (cur === d) cur = null;
    if (queued === d) queued = null;
  }

  // a deck's cross-fade gain → `to` over `sec` (equal power; stepped every 50 ms on the element route),
  // from where it is (or from `start`)
  function xfRamp(d, to, sec, start = null) {
    clearInterval(d.xfTimer);
    if (start != null) d.xfVal = start;
    if (d.xf) {
      const g = d.xf.gain, t = ac.currentTime, from = start ?? g.value, N = 12;
      g.cancelScheduledValues(t);
      g.setValueAtTime(from, t);
      for (let i = 1; i <= N; i++) g.linearRampToValueAtTime(ease(from, to, i / N), t + (sec * i) / N);
      d.xfVal = to;
      return;
    }
    const from = d.xfVal, steps = Math.max(1, Math.round((sec * 1000) / 50));
    let i = 0;
    d.xfTimer = setInterval(() => {
      i++;
      d.xfVal = ease(from, to, Math.min(1, i / steps));
      elVolume(d);
      if (i >= steps) clearInterval(d.xfTimer);
    }, 50);
  }

  // ---------------------------------------------------------------- routing and the on / off fade
  // The Web Audio route (once; it keeps playing through the switch, at the same level).
  let routeTried = false;
  function route() {
    if (ac || routeTried || !cur) return;
    routeTried = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC({ latencyHint: 'playback' });
      level = ac.createGain();
      fade = ac.createGain();
      level.gain.value = target();
      fade.gain.value = elFade;                  // the element route's fade carries over
      clearInterval(elTimer);
      level.connect(fade).connect(ac.destination);
      // a cross-fade that was stepping on the element route finishes on Web Audio
      for (const d of allDecks()) {
        clearInterval(d.xfTimer);
        connect(d);
        if (d !== cur) xfRamp(d, 0, 0.6);
        else if (d.xfVal < 1) xfRamp(d, 1, 1);
      }
    } catch (err) {
      console.warn('[music] Web Audio routing unavailable, using the element volume:', err);
      if (ac) ac.close().catch(() => {});
      ac = null; level = null; fade = null;
    }
  }

  // direct = the element alone (an autoplay before any gesture: a context made then stays suspended and
  // would silence it). Without `direct`, an existing element-only route is moved onto Web Audio here.
  function ensure(direct = false) {
    if (stale) { stale = false; for (const d of allDecks()) dropDeck(d); }
    if (!cur) {
      const t = nextTrack();
      if (!t) return false;
      elFade = ac ? elFade : 0;
      cur = makeDeck(t, 1);
    }
    if (!direct) route();
    elVolumes();
    return true;
  }

  // Element-only fades (no Web Audio): the volume is stepped every 50 ms.
  function elementRamp(to, sec) {
    clearInterval(elTimer);
    const from = elFade, steps = Math.max(1, Math.round((sec * 1000) / 50));
    let i = 0;
    if (!(sec > 0)) { elFade = to; elVolumes(); return; }
    elTimer = setInterval(() => {
      i++;
      const k = i / steps, e = k * k * (3 - 2 * k);
      elFade = from + (to - from) * e;
      elVolumes();
      if (i >= steps) clearInterval(elTimer);
    }, 50);
  }

  /** Fade the on / off gain to `to` over about `sec` seconds. */
  function ramp(to, sec, from = null) {
    if (!fade) { if (cur || fading.size) { if (from != null) elFade = from; elementRamp(to, sec); } return; }
    const g = fade.gain, t = ac.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(from ?? g.value, t);
    g.setTargetAtTime(to, t, Math.max(0.01, sec / 3));     // ~95 % of the way after `sec`
  }

  function playEl(d) {
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    const p = d.el.play();
    if (p && p.catch) p.catch((err) => { if (err && err.name === 'NotAllowedError') arm(); });
  }

  function play(fadeSec, from = null) {
    clearTimeout(pauseTimer);
    playEl(cur);
    ramp(1, fadeSec, from);
    log('play', { src: cur.track.src, gain: cur.track.gain, at: +cur.el.currentTime.toFixed(2), fade: fadeSec });
  }

  // ---------------------------------------------------------------- track ends, errors, scene changes
  // The next track of the scene, fading in over `sec` (the on / off fade is left as it is).
  function nextDeck(sec) {
    if (cur) dropDeck(cur);
    const q = takeQueued(), t = q ? q.track : nextTrack();
    if (!t) { report(); return; }
    cur = q || makeDeck(t, 0);
    clearTimeout(pauseTimer);
    playEl(cur);
    fadeIn(cur, sec);
    log('next', { src: t.src, gain: t.gain, fade: sec });
  }

  // ---------------------------------------------------------------- handovers within a playlist (Part Q)
  // the queued next track, if it is still good (else dropped)
  function takeQueued() {
    const q = queued;
    queued = null;
    if (q && (q.failed || q.el.error)) { dropDeck(q); return null; }
    return q;
  }
  // where a track's music has died away (its `end`, never past the file's end) and how long its fade-out is
  function endOf(d) {
    const dur = d.el.duration;
    if (!Number.isFinite(dur) || !(dur > 0)) return null;
    const end = Math.min(dur, Number.isFinite(d.track.end) ? d.track.end : dur);
    return { end, len: Math.min(Number.isFinite(d.track.fadeOut) ? d.track.fadeOut : HANDOVER, end * 0.5) };
  }
  // timeupdate (~4× a second while it plays): load the next track ahead, then hand over to it
  function onTime(d) {
    if (d !== cur || d.handed || !wanted || disposed || document.hidden || d.el.paused || d.el.ended) return;
    if (playable().length <= 1) return;                     // a lone track plays out its own ending (v10)
    const e = endOf(d);
    if (!e) return;
    const left = e.end - d.el.currentTime;
    if (left <= e.len + PRELOAD && !queued) {
      const t = nextTrack();
      if (t) { queued = makeDeck(t, 0); log('queue', { src: t.src }); }
    }
    if (left <= e.len) handover(d, Math.max(1.5, left));
  }
  // the next track fades in under this one as it fades out: one equal-power cross-fade of `sec`
  function handover(d, sec) {
    d.handed = true;
    clearTimeout(gapTimer);
    const q = takeQueued(), t = q ? q.track : nextTrack();
    if (!t) return;                                         // nothing else to play: it plays out (onEnded)
    fadeOut(d, sec);
    cur = q || makeDeck(t, 0);
    clearTimeout(pauseTimer);
    playEl(cur);
    fadeIn(cur, sec);
    log('handover', { from: d.track.src, src: t.src, gain: t.gain, at: +d.el.currentTime.toFixed(2), fade: +sec.toFixed(2) });
    report();
  }

  // A track that cannot load: say so once, never ask for it again; the scene's next track plays instead,
  // and a scene with none left stays silent (reported not playing).
  function onError(d) {
    if (d.failed) return;
    d.failed = true;
    bad.add(d.track.src);
    log('error', { src: d.track.src });
    if (d !== cur) { dropDeck(d); return; }
    clearTimeout(gapTimer);
    if (failed()) {
      console.warn('[music] could not load', d.track.src, '- music stays silent');
      disarm(); clearTimeout(pauseTimer);
      try { d.el.pause(); } catch { /* already stopped */ }
      report();
      return;
    }
    console.warn('[music] could not load', d.track.src, '- skipped');
    if (wanted && !document.hidden && (ac || elFade > 0)) nextDeck(LOOP_IN);
    else { dropDeck(d); report(); }
  }

  function onEnded(d) {
    if (d !== cur) { dropDeck(d); return; }
    loops++;
    log('ended', { src: d.track.src });
    report();
    clearTimeout(gapTimer);
    if (!wanted) return;
    const lone = playable().length <= 1;
    gapTimer = setTimeout(() => {
      if (!wanted || disposed || document.hidden || cur !== d) return;
      if (lone && !bad.has(d.track.src)) { d.el.currentTime = 0; play(LOOP_IN, 0); }   // v10: the one track again
      else nextDeck(LOOP_IN);
    }, (lone ? GAP : GAP_NEXT) * 1000);
  }

  // The scene changed while the music plays: the old track fades out as the new scene's first fades in.
  function crossfade() {
    clearTimeout(gapTimer);
    if (queued) dropDeck(queued);                           // the old scene's next track
    const t = nextTrack();
    if (!t) { if (cur) { fadeOut(cur); cur = null; } report(); return; }
    if (cur) fadeOut(cur);
    cur = makeDeck(t, 0);
    clearTimeout(pauseTimer);
    playEl(cur);
    fadeIn(cur, XFADE);                                     // as the old one fades out
    log('crossfade', { src: t.src, gain: t.gain, fade: XFADE });
    report();
  }
  function fadeIn(d, sec) { d.inSec = sec; d.inAt = performance.now(); xfRamp(d, 1, sec); }
  function fadeOut(d, sec = XFADE) {
    if (d.el.paused || d.el.ended || d.failed || !(d.el.currentTime > 0)) { dropDeck(d); return; }   // nothing heard yet: no fade
    d.handed = true;
    fading.add(d);
    xfRamp(d, 0, sec);
    clearTimeout(d.dropTimer);
    d.dropTimer = setTimeout(() => dropDeck(d), sec * 1000 + 250);
  }

  // ---------------------------------------------------------------- the first gesture
  // A saved "music on" before any gesture: start on the first click / tap / key press.
  let gestureTimer = 0;
  function onGesture(e) {
    if (e && e.isTrusted === false) return;                       // a script's synthetic event is no gesture
    if (e && e.type === 'keydown') {
      if (e.repeat) return;
      const tgt = e.target && e.target.closest ? e.target.closest(CONTROL) : null;
      if (tgt && (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')) return;   // its click follows
    }
    clearTimeout(gestureTimer);
    gestureTimer = setTimeout(() => { if (!armed || disposed) return; disarm(); if (wanted) start(); else route(); }, GESTURE_DEFER);
  }
  function arm() {
    if (armed) return;
    armed = true;
    for (const t of GESTURES) addEventListener(t, onGesture, { capture: true, passive: true });
  }
  function disarm() {
    if (!armed) return;
    armed = false;
    clearTimeout(gestureTimer);
    for (const t of GESTURES) removeEventListener(t, onGesture, { capture: true });
  }

  // Before any gesture: try the element on its own; blocked → drop it and wait for a gesture.
  // iOS / iPadOS WebKit ignores element volume: no element-only playback there (it would be full level
  // with dead sliders); it waits for a gesture and the Web Audio route instead.
  const volumeWritable = (() => { try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01; } catch { return false; } })();

  function tryAutoplay() {
    arm();                                                  // the first gesture moves it onto Web Audio
    if (!volumeWritable || document.hidden || (cur && ac)) return;   // (a Web Audio route exists only after a gesture)
    const fresh = !cur || stale;
    if (fresh && !ensure(true)) return;
    const mine = cur;
    clearTimeout(pauseTimer);
    let p;
    try { p = mine.el.play(); } catch { p = Promise.reject(new Error('play failed')); }
    Promise.resolve(p).then(() => {
      if (cur !== mine) return;
      if (!wanted || disposed) { mine.el.pause(); return; }
      elementRamp(1, FADE_ON);                               // stays armed: a gesture upgrades the route
      log('autoplay', { src: mine.track.src, gain: mine.track.gain });
      report();
    }, (err) => {
      // blocked (NotAllowedError): a never-played element is dropped and the first gesture builds a fresh
      // one on Web Audio; an AbortError (the tab hid while it loaded) keeps it for the return
      if (err && err.name === 'NotAllowedError' && cur === mine && mine.el.paused && fresh && !(mine.el.currentTime > 0)) {
        dropDeck(mine);
        if (list().includes(mine.track) && !bad.has(mine.track.src)) order.unshift(mine.track);   // the gesture plays this same track
      }
      report();
    });
  }

  function start() {
    const ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive) { tryAutoplay(); return; } // no gesture yet
    if (stale && ac && cur && !cur.el.paused && !cur.el.ended && !document.hidden) {
      stale = false;                                        // on again within the off fade, in another scene:
      crossfade();                                          // the old track fades out under the new one
      ramp(1, FADE_ON);
      return;
    }
    if (!ensure()) { report(); return; }                    // an element-only route (an autoplay) moves onto Web Audio
    if (document.hidden) return;                            // resumes on visibilitychange
    if (cur.el.ended) { clearTimeout(gapTimer); nextOrAgain(); return; }
    play(FADE_ON);
  }
  // an ended track when the music comes back: the lone track again (v10), else the scene's next
  function nextOrAgain() {
    if (playable().length <= 1) { cur.el.currentTime = 0; play(LOOP_IN, 0); return; }
    ramp(1, 0.05, 1);
    nextDeck(LOOP_IN);
  }

  function stop() {
    disarm();
    clearTimeout(gapTimer);
    if (!cur && !fading.size) return;
    ramp(0, FADE_OFF);
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      if (wanted) return;
      for (const d of [...fading]) dropDeck(d);
      if (cur) cur.el.pause();                              // keeps currentTime: on again resumes here
      if (ac) ac.suspend().catch(() => {});
    }, FADE_OFF * 1000 + 150);
    log('off');
  }

  function onVisibility() {
    if (!wanted) return;
    if (!cur || stale) {                                    // a tab that loaded hidden, or a scene change while hidden
      const ua = navigator.userActivation;
      if (document.hidden) return;
      if (ua && !ua.hasBeenActive) tryAutoplay();
      else start();
      return;
    }
    clearTimeout(gapTimer);                                 // this handler restarts an ended track itself
    if (document.hidden) {
      clearTimeout(pauseTimer);
      for (const d of [...fading]) dropDeck(d);
      if (fade) { const t = ac.currentTime; fade.gain.cancelScheduledValues(t); fade.gain.setValueAtTime(0, t); }
      else { clearInterval(elTimer); elFade = 0; elVolumes(); }
      cur.el.pause();
    } else if (!cur.el.ended) play(FADE_ON, 0);
    else nextOrAgain();
  }
  document.addEventListener('visibilitychange', onVisibility);

  return {
    want(on) {
      on = !!on && !disabled;
      if (on === wanted) return;
      wanted = on;
      if (failed()) { report(); return; }                   // nothing to play (onError)
      if (wanted) start(); else stop();
      report();
    },
    setScene(name) {
      if (!name || !lists[name] || name === scene) return;
      const from = scene;
      scene = name;
      order = [];
      log('scene', { from: from || 'solo' });
      if (disposed) return;
      // off or hidden: the new scene starts fresh when the music next starts; nothing is loaded now
      if (!wanted || document.hidden) { if (cur || fading.size) stale = true; return; }
      if (failed() && !cur) { report(); return; }
      // on, but nothing heard yet (waiting for the first gesture, or an autoplay still loading): begin again
      // with the new scene's music
      if (!ac && elFade === 0 && !playing()) {
        stale = false;
        for (const d of allDecks()) dropDeck(d);
        start();
        return;
      }
      stale = false;
      crossfade();
    },
    setVolumes(v = {}) {
      vols = { ...vols, ...v };
      if (level) level.gain.setTargetAtTime(target(), ac.currentTime, VOLUME_TAU);
      else elVolumes();
    },
    state() {
      const el = cur && cur.el;
      return {
        wanted, playing: playing(), armed, failed: failed(), src: cur ? cur.track.src : list()[0] && list()[0].src,
        scene: scene || 'solo', track: cur ? cur.track.src.split('/').pop() : null, gain: cur ? cur.track.gain : null,
        currentTime: el ? +el.currentTime.toFixed(2) : 0,
        duration: el && Number.isFinite(el.duration) ? +el.duration.toFixed(2) : null,
        loops, context: ac ? ac.state : (cur ? 'element' : 'none'),
        fade: fade ? +fade.gain.value.toFixed(3) : (cur ? +elFade.toFixed(3) : null),
        level: level ? +level.gain.value.toFixed(3) : null,
        decks: allDecks().map((d) => ({
          track: d.track.src.split('/').pop(), role: d === cur ? 'current' : d === queued ? 'queued' : 'fading', trim: d.track.gain,
          xf: d.xf ? +d.xf.gain.value.toFixed(3) : +d.xfVal.toFixed(3), t: +d.el.currentTime.toFixed(2), paused: d.el.paused,
        })),
        events: events.slice(),
      };
    },
    dispose() {
      disposed = true;
      disarm();
      clearTimeout(pauseTimer); clearTimeout(gapTimer); clearInterval(elTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const d of allDecks()) dropDeck(d);
      if (ac) ac.close().catch(() => {});
      cur = null; ac = null; wanted = false;
    },
  };
}
