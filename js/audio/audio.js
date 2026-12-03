// Cove soundscape: module entry. The ambience is fully synthesized with the Web Audio API (no audio
// files); the background music (on at every visit; v11 pass 3: a playlist per scene) is audio-music.js, a separate switch.
//
// What you hear standing on the sand of the cove (layout.VIEW): the near cove leads — the bore breaking
// on the visible break line and rolling in, each wave washing up the beach 13-35 m in front of you and
// draining back, all phase-locked to the water (uWave) — over a dark, distant ocean beyond the arch that
// breathes with the swell sets; white water only when a set wave throws spray at the arch's right leg;
// the wind moving the palms, shrubs, vines and grass where each of them stands (env.wind.gustAt);
// crickets and a katydid at night (off: LIFE = false in audio-graph.js, no animals for now); the odd drip under
// the left wall; the left wall's slap and a short cove reverb on the near sounds. Files: audio-graph.js
// (buses, spatialisation, reverb), audio-sea.js, audio-wind.js, audio-life.js, audio-cove.js,
// audio-cue.js, audio-space.js (listener geometry), audio-gen.js (streaming texture generators) run by
// audio-worklet.js (endless, non-repeating textures), audio-dsp.js + audio-worker.js (one-shot buffers,
// IR), audio-preview.js (offline verification).
//
// v11 (BRIEF_V11 decision 7). No campfire sound in either cove any more. The graph is built for the cove
// variant (env.cove): the classic cove as above; the PAINTED cove keeps the same sea (the waves on its own
// shore, audio-space.js paintedWaterline, the v10 trickle balance, less of the cave reverb) with a little
// wind in its grass, pampas, tree and vines from the shared wind field (audio-scenes.js createLeaves,
// js/lib/wind-field.js, env.time). The scene heard follows the world that is up ('world:changed' →
// graph.setScene): Contact = its hill (Part H: the recorded bed, audio-contact-bed.js, swelling with the hill's big blows), Notes = recorded leaves,
// grass and a low breeze (audio-notes-bed.js), Experience = a soft, low recorded high-altitude wind with slow swells and lulls
// (Part Q, audio-experience-bed.js, ~14 dB under its music); every other layer fades out, so the switch
// between scenes is one cross-fade. Art is an overlay: the scene beneath keeps sounding (ducked like any
// overlay, env.overlay). Ambient off = the graph's fade to 0 and a suspended context: no ambience anywhere.
//
// v11 pass 2, the built blue-hour painted cove: what its water tells the sound (the same contract as before,
// so any water that keeps it is heard as seen):
//   env.uniforms.uWave.value  (x = surf phase 0..1, 0 = the breaker's bore reaches the waterline and the
//                             run-up starts, ~0.22 = maximum run-up, then the backwash; y = this cycle's period
//                             in scene seconds; z = its strength 0.4..1): the near break swells and crashes, the
//                             swash runs up and drains back, phase-locked (audio-sea.js)
//   'wave:break' { position: [x, y, z] (the cove's world metres), strength 0..1, kind: 'rock' | 'shore' }:
//                             'rock' = a wave hitting a rock and throwing spray → a slap, the spray falling as a
//                             hiss, a short wash, heard where it is seen (rockSplash; ≥ 2.2 s apart); 'shore' = a
//                             breaker reaching the beach (re-anchors the surf clock when uWave stalls)
//   env.uniforms.uWaveCycle   the crest index n of the current cycle (the near break's anchors, the rock hits)
//   env.shoreline (optional)  [[x, y, z], …] the mean waterline left → right: the swash voices stand on it
//                             (else the cove's own land.json 'shore', else reference 36's curve)
// The painted cove sends no 'rock' events (only one 'shore' per cycle), so the sound derives them
// (audio-surf.js, shell fix r1): from the cove's own layout and travel-time field it knows when each crest
// reaches each rock standing in water and splashes when that crest is high enough there; the near break
// stands where the crest runs highest along the beach. If the cove ever emits its own 'rock' events, the
// derived ones stop (no doubles).
// The listener is the painted camera (env.flags.cam = the cove's options.view, placeListener below).
//
// Module API (ARCHITECTURE.md §3)
//   create(ctx) -> { update(dt), dispose(), state() }
//     state() -> { wanted, context, sampleRate, textures, voices, peakVoices, waterline, surf, limiterDb, contact, hill, beds, recbeds, music }
//                (__app.modules.audio.state(), for inspection)
//   renderPreview(seconds, opts) -> Promise<report>   offline render + levels (lazy-loads audio-preview.js)
//
// Music: env.settings.music (on at every visit; a visitor's off lasts for that visit) and volumes.master / .music
// → audio-music.js, its own elements + small graph; independent of the ambience switch. v11 pass 3: each scene
// has its own playlist (audio-music.js SCENE_TRACKS), following the same 'world:changed' as the beds: the
// painted / plate cove 'cove' and, since pass 4, the classic cove too (the same 'cove' playlist), Contact, Experience and
// Notes their own; Art is an overlay and changes nothing. A scene change cross-fades the music (~2.5 s); section
// routes inside a scene never touch it. state().music reports it; 'audio:music' {on, playing} on every change.
//
// Opt-in only. Sound follows env.settings.sound ('settings:changed' {settings}); 'audio:toggle' {} flips it
// when no settings change accompanies it (legacy UI), 'app:enter' {sound:true} turns it on (legacy UI).
// The AudioContext is created inside the visitor's gesture (or, when a saved preference asks for sound
// before any gesture, on the first pointerdown / keydown / touchend). The texture worklet is loaded and
// the one-shot buffers rendered in a module worker (~40 ms), then the master fades in over 2.5 s.
// Without AudioWorklet (non-secure origin, old browser) the persistent voices fall back to looped
// buffers (rendered by the same worker). Off = 0.6 s fade, then the context is suspended (no CPU).
// Suspended while the tab is hidden. update() must keep being called whenever sound is on, also while a
// content overlay holds the frame (main.js does) and in motion 'still'; if it stops, the near surf fades to
// a quiet residue after 1 s (SoundGraph's stall guard) instead of freezing mid-wave.
//
// Buses: env.settings.volumes { master, ambience, effects } 0..1 → gain v^1.5 (smooth ramps; the reverb of
// each sound follows its bus).
//   ambience = the place itself: the open sea, wind + vegetation, insects; v11: the scene beds (Contact's
//              hill, the painted cove's leaves, the Notes canopy, the Experience sky)
//   effects  = things happening at a point: the near break and the waves on the beach, rock spray, drips,
//              the soft section cue
// While a content overlay covers the scene (env.overlay) the ambience dips by up to 3 dB.
//
// env read : settings (sound, volumes), overlay, day / sunset / night, clock (dawn vs dusk), uniforms.uWave
//            (x phase, y period, z strength), wind.gustAt (if the wind module loaded), heightAt (waterline +
//            ground heights, once at start; classic), time (the shared wind field's clock), cove, world, flags.nosound
// env write: nothing
// events handled: settings:changed, audio:toggle, audio:volume (legacy), app:enter (legacy), wave:break,
//                 section:changed, tod:changed, world:changed
// events emitted: audio:state {on}, audio:music {on, playing}
import { SoundGraph, SCENES } from './audio-graph.js';
import { noiseData, coveIRData } from './audio-dsp.js';
import { findWaterline, paintedWaterline, setListener } from './audio-space.js';
import { fallbackGust } from './audio-wind.js';
import { createMusic, SCENE_TRACKS } from './audio-music.js';
import { loadPaintedSurf, createSurfEvents, createRockGate } from './audio-surf.js';
import * as hillField from '../worlds/contact-field.js';

const FADE_IN = 2.5, UNMUTE = 1.2, MUTE = 0.6;     // seconds
const RATE = 32000;    // 16 kHz of bandwidth is ample for surf, wind and insects, and it ~halves the cost
                       // of every filter, generator and the convolver; the browser resamples to the device rate
const WIND_EVERY = 0.1, WORLD_EVERY = 0.25;   // seconds between syncs
const DEFAULT_VOLUMES = { master: 0.5, ambience: 0.7, effects: 0.6 };   // as js/ui/settings.js DEFAULTS (v11 Part H arrival levels)
const GESTURES = ['pointerdown', 'keydown', 'touchend'];

// v11 Part H: the Contact hill's occasional big wind blow, heard through the recorded bed (graph.setBigBlow).
// The blow's field lives with the hill (js/worlds/contact-hill.js hillBlow, the same front that bends the plants);
// it is imported lazily the first time Contact is heard (the world has loaded it by then), so the cove loads
// nothing more. Sampled where the bed's sounds stand (audio-contact-bed.js AT): half the strongest, half the
// mean, so the swell follows the front across the hill. 0 until the module is in (or if it is missing).
const BLOW_AT = [[-6, 4], [6, 4], [-1.6, 2], [0, 22]];
let blowAt = null, blowAsked = false;
function hillBlowNow(tIn) {
  if (!blowAsked) {
    blowAsked = true;
    import('../worlds/contact-hill.js').then((m) => { if (typeof m.hillBlow === 'function') blowAt = m.hillBlow; }).catch(() => { /* no blows */ });
  }
  if (!blowAt) return 0;
  const t = hillField.clock && Number.isFinite(hillField.clock.t) ? hillField.clock.t : tIn;
  let max = 0, sum = 0;
  for (const [x, d] of BLOW_AT) {
    const v = +blowAt(x, d, t);
    const c = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
    max = Math.max(max, c); sum += c;
  }
  return 0.5 * max + 0.5 * (sum / BLOW_AT.length);
}

// v11: the scene a world asks for (audio-graph.js SCENES), or null = this page's cove
const sceneOfWorld = (d) => (d && d.name && d.state !== 'leaving' && SCENES[d.name] && d.name !== 'classic' && d.name !== 'painted' ? d.name : null);
// the scene a section leads to, for the level of its breath: Art keeps the scene beneath (an overlay), a
// world section is its world, anything else (or closing) is the cove
const sceneOfSection = (id, now) => (id === 'art' ? now : id && SCENES[id] && id !== 'classic' && id !== 'painted' ? id : null);

// How much of the twilight is dawn (1) rather than dusk (0), from the lighting clock (sky-palette.js
// anchors, v8: golden 0.54 and the blue hour (0.68, its plateau to 0.875) are dusk; the blue hour → dawn
// transition (0.875 → 0.93) turns to morning; the old day range before 0.43 is never shown by the cycle,
// dawn just after 0).
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function morningOf(clock, phase) {
  if (!Number.isFinite(clock)) return phase === 'dawn' ? 1 : 0;
  const c = clock - Math.floor(clock);
  return c >= 0.5 ? sstep(0.875, 0.925, c) : 1 - sstep(0.1, 0.18, c);
}

// One-shot buffers (+ looped fallback textures) and the impulse response, in a module worker
// (main-thread fallback).
function synthesize(sampleRate, seed, fallback) {
  const local = () => ({ data: noiseData(sampleRate, seed, { fallback }), ir: coveIRData(sampleRate, seed + 11) });
  return new Promise((resolve) => {
    let worker = null, done = false;
    const finish = (v) => { if (done) return; done = true; clearTimeout(timer); if (worker) worker.terminate(); resolve(v || local()); };
    const timer = setTimeout(() => finish(null), 8000);
    try {
      worker = new Worker(new URL('./audio-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => finish(e.data && e.data.data && e.data.ir ? e.data : null);
      worker.onerror = (e) => { e.preventDefault?.(); finish(null); };
      worker.postMessage({ sampleRate, seed, fallback });
    } catch { finish(null); }
  });
}

export async function create(ctx) {
  const { env } = ctx;
  const seed = (Date.now() % 100000) + 1;
  let wanted = false, started = false, audible = false, ac = null, graph = null, building = null, armed = false;
  let suspendTimer = 0, windT = 0, worldT = 0, lastSettingsAt = -1, waterline = null, leaveGuard = 0, pendingScene = false;
  let volumes = { ...DEFAULT_VOLUMES, ...(env.settings && env.settings.volumes) };
  const cove = env.cove === 'painted' ? 'painted' : 'classic';   // v11: which cove this page is
  let scene = sceneOfWorld(env.world);   // v11: the world heard instead of the cove ('contact' | 'notes' | 'experience'), or null
  // v11 shell fix r1: the painted cove's surf read for the sound (audio-surf.js): rocks hit, the waterline, the crests
  let surfP = null, surf = null, surfEvents = null, coveRocks = false, rockHits = 0;
  let rockGate = null;   // shell fix r2: the cove's own rock volley → one splash per crest (audio-surf.js createRockGate)
  // Shell fix r2: the painted cove's spray bursts, heard as they are seen. The cove's own 'rock' events have
  // changed rule three times today (none → one per rock → one per 3.5 s, first come: the far reef, reached
  // first, always won and the near rock's burst was never heard). The cove module's public spray() is what
  // draws every burst, so the sound listens to that: burst(position, strength = 0.5 + 0.6 k, count) is passed
  // straight through (the picture is untouched) and each burst goes to the same one-per-crest gate. While it
  // listens, the cove's 'rock' events and the derived hits are ignored (no doubles).
  let sprayTap = null;   // { sp, orig } while the cove's spray is observed
  function tapSpray() {
    if (cove !== 'painted' || !rockGate || !ctx.getModule) return;
    const cm = ctx.getModule('cove');
    const sp = cm && typeof cm.spray === 'function' ? cm.spray() : null;
    if (!sp || typeof sp.burst !== 'function' || (sprayTap && sprayTap.sp === sp)) return;
    untapSpray();
    const orig = sp.burst;
    sp.burst = function (position, strength, ...rest) {
      const r = orig.call(this, position, strength, ...rest);
      try { onBurst(position, strength); } catch (err) { console.warn('[audio] spray burst:', err); }
      return r;
    };
    sprayTap = { sp, orig };
  }
  function untapSpray() { if (sprayTap) { if (sprayTap.sp.burst !== sprayTap.orig) sprayTap.sp.burst = sprayTap.orig; sprayTap = null; } }
  function onBurst(position, strength) {
    const p = Array.isArray(position) ? position : position && [position.x, position.y, position.z];
    if (!live() || scene || !p || !p.every((v) => Number.isFinite(+v))) return;
    const k = Math.min(1.2, Math.max(0, ((+strength || 0.8) - 0.5) / 0.6));   // the cove's k back from 0.5 + 0.6 k
    const e = rockGate.push({ pos: [+p[0], +p[1], +p[2]], strength: k }, sceneNow());
    if (e) { rockHits++; graph.waveBreak(e.pos, e.strength, ac.currentTime + 0.02, 'rock'); }
  }
  const sceneNow = () => (Number.isFinite(env.time) ? env.time : performance.now() / 1000);
  const hits = [];
  const loadSurf = () => (surfP ||= cove === 'painted'
    ? loadPaintedSurf().catch((err) => { console.warn('[audio] the painted surf layout is unavailable (no derived rock hits):', err); return null; })
    : Promise.resolve(null));
  const last = { day: -1, sunset: -1, night: -1, morning: -1, overlay: -1 };

  // v11 pass 3: the music's scene (audio-music.js SCENE_TRACKS): a world's own, else this page's cove
  // v11 pass 4 (BRIEF_V11 Part G): the classic cove is home again and plays the same 'cove' playlist as the
  // painted / plate coves ('classic' in SCENE_TRACKS stays, unused)
  const coveMusic = 'cove';
  const musicScene = () => (scene && SCENE_TRACKS[scene] ? scene : coveMusic);
  // (2026-12-03, owner: "when loaded into a page, like from directly refresh into #notes, the music should just play the
  // #notes or #contact etc") a page that opens on a world's address (index.html's boot: html[data-restore-world])
  // starts with that world's music, not the cove's for the seconds the world takes to come up; if the world cannot
  // come, its 'world:changed' (null) brings the cove's back (below)
  const restoring = document.documentElement.dataset.restoreWorld || '';
  const music = createMusic({
    tracks: SCENE_TRACKS,
    scene: !scene && SCENE_TRACKS[restoring] ? restoring : musicScene(),
    volumes: env.settings && env.settings.volumes,
    disabled: !!(env.flags && env.flags.nosound),
    onState: (st) => env.emit('audio:music', st),
  });

  const running = () => !!(ac && ac.state === 'running');
  const live = () => !!(graph && wanted && running());

  // ---------------------------------------------------------------- lifecycle
  function ensureContext() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { console.warn('[audio] Web Audio is not available'); return false; }
    try { ac = new AC({ latencyHint: 'playback', sampleRate: RATE }); } catch {
      try { ac = new AC(); } catch (err) { console.warn('[audio] could not create an AudioContext:', err); return false; }
    }
    ac.onstatechange = () => { if (running() && wanted && graph) fadeIn(); };
    return true;
  }

  function ensureGraph() {
    if (graph || building) return;
    const context = ac;
    building = SoundGraph.prepare(context)
      .then((worklet) => Promise.all([synthesize(context.sampleRate, seed, !worklet), loadSurf()]).then(([s, sv]) => ({ ...s, worklet, sv })))
      .then(({ data, ir, worklet, sv }) => {
        if (!ac || ac !== context) return;
        if (cove === 'painted') placeListener();
        surf = sv; surfEvents = sv ? createSurfEvents(sv) : null; rockGate = sv ? createRockGate(sv) : null;
        waterline = cove === 'painted' ? paintedWaterline(env.shoreline || (sv && sv.shoreline)) : findWaterline(env.heightAt);
        const heightAt = (x, z) => (typeof env.heightAt === 'function' ? env.heightAt(x, z) : 0);
        graph = new SoundGraph(ac, { seed, data, ir, worklet, cove, world: { heightAt, waterline, crest: sv ? sv.crest : null } });
        graph.setVolumes(volumes);
        syncWorld(true);
        if (scene) graph.setScene(scene, 0.05);
        if (wanted && running()) fadeIn();
      }).catch((err) => {
        console.warn('[audio] could not build the soundscape:', err);
        building = null;
      });
  }

  // v11: the painted cove's own camera is the listener (its 'wave:break' positions are its world metres):
  // env.flags.cam (the cove's options.view, or ?cam=) else the live camera; the classic cove keeps layout.VIEW
  function placeListener() {
    const c = env.flags && env.flags.cam;
    if (Array.isArray(c) && c.length >= 6 && setListener(c.slice(0, 3), c.slice(3, 6))) return;
    const cam = ctx.camera;
    if (!cam || !cam.position || typeof cam.getWorldDirection !== 'function' || !ctx.THREE) return;
    const p = cam.position, d = cam.getWorldDirection(new ctx.THREE.Vector3());
    setListener([p.x, p.y, p.z], [p.x + d.x * 100, p.y + d.y * 100, p.z + d.z * 100]);
  }

  function fadeIn() {
    // a scene change made while the ambience was off (or the context suspended) is applied now, so no bed
    // is built on a silent context
    if (graph && pendingScene && running()) { pendingScene = false; graph.setScene(scene || cove, 0.05); }
    if (!graph || audible) return;
    graph.fadeTo(1, started ? UNMUTE : FADE_IN);
    started = true; audible = true;
  }

  // The first user gesture (pointer / key / touch) creates or resumes the context.
  function onGesture() { disarm(); if (wanted) start(); }
  function arm() {
    if (armed) return;
    armed = true;
    for (const t of GESTURES) addEventListener(t, onGesture, { capture: true, passive: true });
  }
  function disarm() {
    armed = false;
    for (const t of GESTURES) removeEventListener(t, onGesture, { capture: true });
  }

  function start() {
    clearTimeout(suspendTimer);
    const ua = navigator.userActivation;
    if (!ac && ua && !ua.hasBeenActive) { arm(); return; }   // no gesture yet: wait for one (no console warning)
    if (!ensureContext()) return;
    if (!document.hidden) ac.resume().then(() => { if (wanted) fadeIn(); }).catch(() => {});
    if (!running()) arm();                                     // still blocked: retry on the next gesture
    ensureGraph();
  }

  function stop() {
    disarm();
    if (!graph || !ac) return;
    graph.fadeTo(0, MUTE);
    audible = false;
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { if (!wanted && ac) ac.suspend().catch(() => {}); }, (MUTE + 0.15) * 1000);
  }

  function want(next) {
    next = !!next && !env.flags.nosound;
    if (next === wanted) return;
    wanted = next;
    if (wanted) start(); else stop();
    env.emit('audio:state', { on: wanted });
  }

  // ---------------------------------------------------------------- world → graph
  function syncWorld(force) {
    const d = env.day ?? 1, s = env.sunset ?? 0, n = env.night ?? 0, m = morningOf(env.clock, env.phase);
    if (force || Math.abs(d - last.day) + Math.abs(s - last.sunset) + Math.abs(n - last.night) + Math.abs(m - last.morning) > 0.01) {
      last.day = d; last.sunset = s; last.night = n; last.morning = m;
      graph.setTod(d, s, n, m);
    }
    const o = Math.min(1, Math.max(0, +env.overlay || 0));
    if (force || Math.abs(o - last.overlay) > 0.02) { last.overlay = o; graph.setOverlay(o); }
  }

  const hasWind = () => !!(ctx.getModule && ctx.getModule('wind') && env.wind && typeof env.wind.gustAt === 'function');
  // (2026-12-03, owner: "sync sound effects to wind effects") the cove's plants move by the gust × the wind's activity
  // envelope (js/world/wind.js: nearly still in a calm spell, more in a bigger blow) and swing hard in the strong blow
  // after a way back (wind.blow): the sound now follows the same, not the gust alone
  const gustAt = (x, z) => {
    if (!hasWind()) return fallbackGust(x, z, env.time);
    const w = env.wind, act = Number.isFinite(w.activity) ? w.activity : 1;
    return Math.min(1, Math.max(w.gustAt(x, z) * Math.min(1.15, 0.2 + 0.8 * act), w.blow || 0));
  };

  // ---------------------------------------------------------------- events
  function applySettings(s) {
    if (!s) return;
    lastSettingsAt = performance.now();
    if (s.volumes) { volumes = { ...volumes, ...s.volumes }; if (graph) graph.setVolumes(volumes); music.setVolumes(s.volumes); }
    if (typeof s.sound === 'boolean') want(s.sound);
    if (typeof s.music === 'boolean') music.want(s.music);
  }

  const onVisibility = () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else if (wanted) ac.resume().catch(() => {});
  };
  document.addEventListener('visibilitychange', onVisibility);

  const offs = [
    env.on('settings:changed', (d) => applySettings((d && d.settings) || env.settings)),
    // A toggle that comes with a settings change in the same task is the same click: settings win.
    env.on('audio:toggle', () => {
      const at = performance.now();
      queueMicrotask(() => { if (lastSettingsAt < at - 50) want(!wanted); });
    }),
    env.on('audio:volume', (v) => { if (v) { volumes = { ...volumes, ...v }; if (graph) graph.setVolumes(volumes); } }),
    env.on('app:enter', (d) => { if (d && d.sound) want(true); }),
    env.on('wave:break', (d) => {
      // [x, y, z] or a Vector3-like {x, y, z} (the painted cove sends plateToGround()'s Vector3: ignored before v11 pass 2)
      const q = d && d.position;
      const p = Array.isArray(q) ? q : q && typeof q === 'object' ? [q.x, q.y, q.z] : null;
      if (d && d.kind === 'rock') coveRocks = true;   // the cove names its own rock hits: the derived ones stop
      if (!live() || !p || p.length < 3 || !p.every((v) => Number.isFinite(+v))) return;
      const kind = d.kind === 'rock' || d.kind === 'shore' ? d.kind : undefined;
      if (kind === 'rock' && sprayTap) return;     // its bursts are heard directly (tapSpray)
      if (kind === 'rock' && rockGate) {           // the painted cove's volley: one splash per crest, where it is seen
        const e = rockGate.push({ pos: [+p[0], +p[1], +p[2]], strength: d.strength ?? 0.6 }, sceneNow());
        if (e) { rockHits++; graph.waveBreak(e.pos, e.strength, ac.currentTime + 0.02, 'rock'); }
        return;
      }
      graph.waveBreak([+p[0], +p[1], +p[2]], d.strength ?? 0.6, ac.currentTime + 0.02, kind);
    }),
    env.on('section:changed', (d) => { if (live()) graph.cue(!!(d && d.id), ac.currentTime + 0.01, sceneOfSection(d && d.id, scene) || cove); }),
    env.on('tod:changed', () => { if (graph) syncWorld(false); }),
    // v9 / v11 section worlds: while Contact, Notes or Experience is up the cove's layers fade out and that
    // world's bed fades in; back to the cove when no world is up. The music follows (its own playlist per scene). A world's 'leaving' is
    // always followed by the next world's 'entering' or by null (worlds.js), so it changes nothing here:
    // world → world is one cross-fade, never a pass through the cove (critic r1). A guard falls back to the
    // cove if neither follows within 1.5 s.
    env.on('world:changed', (d) => {
      clearTimeout(leaveGuard);
      if (d && d.state === 'leaving') {
        leaveGuard = setTimeout(() => { if (!env.world && scene) { scene = null; music.setScene(musicScene()); if (live()) graph.setScene(cove, 1.4); else if (graph) pendingScene = true; } }, 1500);
        return;
      }
      const next = sceneOfWorld(d);
      // (the music may be ahead of the ambience: a restored world's music started before the world was up)
      if (next === scene) { music.setScene(musicScene()); return; }
      scene = next;
      music.setScene(musicScene());   // v11 pass 3: the scene's own music, cross-faded (whether or not the ambience is on)
      if (live()) graph.setScene(scene || cove, scene ? 2.2 : 1.4); else if (graph) pendingScene = true;
    }),
  ];

  // A visitor who saved "sound on" gets it back (after their first gesture, as browsers require).
  if (env.settings && env.settings.sound === true) want(true);
  if (env.settings && env.settings.music === true) music.want(true);

  return {
    update(dt) {
      if (!live()) return;
      const w = env.uniforms && env.uniforms.uWave && env.uniforms.uWave.value;
      const cyc = env.uniforms && env.uniforms.uWaveCycle ? +env.uniforms.uWaveCycle.value : NaN;
      graph.setSurf(w ? w.x : null, w ? w.y : 0, w ? w.z : 0.8, cyc);
      // the painted cove's rock hits, in step with its water (none while a world is heard, or held / frozen)
      tapSpray();
      if (surfEvents && !coveRocks && !sprayTap && w) {
        hits.length = 0;
        surfEvents.step(scene ? NaN : w.x, w.y, cyc, hits);
        for (const e of hits) { rockHits++; graph.waveBreak(e.pos, e.strength, ac.currentTime + 0.02, 'rock'); }
      }
      if (rockGate && (coveRocks || sprayTap)) {   // a held far-reef hit whose crest brought no near one
        const e = rockGate.poll(sceneNow());
        if (e && !scene) { rockHits++; graph.waveBreak(e.pos, e.strength, ac.currentTime + 0.02, 'rock'); }
      }
      dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      windT += dt; worldT += dt;
      if (windT >= WIND_EVERY) {
        windT = 0;
        const t = Number.isFinite(env.time) ? env.time : performance.now() / 1000;
        if (cove === 'classic' && !scene) graph.setWind(gustAt);
        if (scene === 'contact') { graph.setHillWind(t); graph.setBigBlow(hillBlowNow(t)); }
        graph.setSceneWind(t);
      }
      if (worldT >= WORLD_EVERY) { worldT = 0; syncWorld(false); }
      graph.tick(ac.currentTime);
    },
    state() {
      return {
        wanted, context: ac ? ac.state : 'none', sampleRate: ac ? ac.sampleRate : 0,
        textures: graph ? (graph.worklet ? 'worklet' : 'buffers') : null,
        voices: graph ? graph.voices : 0, peakVoices: graph ? graph.peakVoices : 0,
        waterline: waterline ? waterline.map((p) => ({ pos: p.pos.map((v) => +v.toFixed(1)), source: p.source })) : null,
        surf: graph ? graph.sea.info() : null,   // { clock, period (= uWave.y), audioPeriod, speed, phase }
        rocks: surf ? { sites: surf.rocks.map((r) => r.id), hits: rockHits, derived: !!surfEvents && !coveRocks && !sprayTap, heard: sprayTap ? 'spray' : coveRocks ? 'events' : 'derived', gate: rockGate ? { ...rockGate.stats } : null } : null,
        limiterDb: graph ? +graph.limiter.reduction.toFixed(2) : 0,   // gain reduction now (0 = untouched)
        contact: graph ? graph.contact : 0, hill: !!(graph && graph.hill.active),   // the Contact world's sound: target 0 | 1, streams built
        cove, scene: graph ? graph.scene : (scene || cove),                           // v11: the cove variant, the scene heard
        beds: graph ? Object.fromEntries(Object.entries(graph.beds).map(([k, b]) => [k, !!(b && b.active)])) : null,
        // v11 Part H: the recorded beds' own state (calm breath, ebb, big blow, per-layer gain) while built
        recbeds: graph ? { contact: graph.hill.active ? graph.hill.state?.() : null, notes: graph.canopy.active ? graph.canopy.state?.() : null, experience: graph.sky.active ? graph.sky.state?.() : null } : null,
        music: music.state(),
      };
    },
    dispose() {
      offs.forEach((off) => off());
      untapSpray();
      disarm();
      music.dispose();
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(suspendTimer);
      clearTimeout(leaveGuard);
      if (graph) graph.dispose();
      if (ac) ac.close().catch(() => {});
      ac = null; graph = null; wanted = false;
    },
  };
}

// Offline render of the same graph with a scripted world; returns per-layer + master levels.
export async function renderPreview(seconds, opts = {}) {
  const { renderPreview: render } = await import('./audio-preview.js');
  return render(seconds, opts);
}
