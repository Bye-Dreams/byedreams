// ─────────────────────────────────────────────────────────────────────────────
//  The Music room's playback — js/audio/music-adapters.js (2026-12-03, owner's Music brief: "modular playback
//  adapters: local HTML Audio, plus the official Spotify Embed / iFrame API"). The listening interface
//  (js/ui/sections/music.js) talks to one adapter at a time through the same small interface, and reads what the
//  adapter can do from `caps` (the Spotify embed cannot skip tracks or set a volume from outside: its own player
//  does that, so those controls hand over to it).
//
//    adapter = {
//      kind: 'local' | 'spotify',
//      caps: { seek, skip, volume, shuffle, repeat, list },
//      tracks: [{ id, title, src? }],        (local: the site's own soundtrack; spotify: none (its embed lists them))
//      state() → { ready, playing, index, position (s), duration (s), volume (0..1), shuffle, repeat ('off'|'all'|'one'), error }
//      play(index?) · pause() · toggle() · next() · prev() · seek(seconds) · setVolume(v) · setShuffle(on) · setRepeat(mode)
//      on(fn) → off()                       fn(state) after every change (and ~4x a second while playing)
//      mount(el)?                            spotify: where its player is drawn
//      dispose()
//    }
//
//  Local: one HTMLAudioElement (streamed, never decoded whole), its volume eased (no clicks); the list is the
//  soundtrack the site already plays per scene (js/audio/audio-music.js SCENE_TRACKS), titled from its file names
//  ("<Scene> - <title>.mp3" → the title). Nothing is invented: no artist or album is shown that the files do not carry.
//  Spotify: the official iFrame API (https://developer.spotify.com/documentation/embeds/references/iframe-api), no
//  account, no token, no client secret anywhere in the page. Signed out, Spotify plays 30-second previews; signed in
//  (in the same browser) it plays whole tracks. Nothing is downloaded or recorded from it.
// ─────────────────────────────────────────────────────────────────────────────
import { SCENE_TRACKS } from './audio-music.js';

const FADE = 0.35;          // s: the volume eases over this on play / pause / skip (no click)
const TICK_MS = 250;

const titleOf = (src) => {
  const f = decodeURIComponent(String(src).split('/').pop() || '').replace(/\.[a-z0-9]+$/i, '');
  const m = /^[^-]+ - (.+)$/.exec(f);
  return (m ? m[1] : f).trim();
};

/** the site's own soundtrack, once each (Cove.mp3 is listed for two scenes) */
export function localTracks() {
  const seen = new Set(), out = [];
  for (const [scene, list] of Object.entries(SCENE_TRACKS)) {
    for (const t of list || []) {
      if (!t || !t.src || seen.has(t.src)) continue;
      seen.add(t.src);
      const title = titleOf(t.src);
      out.push({ id: title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9぀-鿿]+/g, '-').replace(/^-+|-+$/g, '') || String(out.length), title: /^\d+$/.test(title) ? 'Untitled' : title, src: t.src, gain: Math.min(1, t.gain || 1), scene });
    }
  }
  return out;
}

function emitter() {
  const fns = new Set();
  return { on(fn) { fns.add(fn); return () => fns.delete(fn); }, emit(s) { for (const f of fns) { try { f(s); } catch (e) { console.error('[music]', e); } } } };
}

// ---------------------------------------------------------------- local
export function createLocalAdapter({ tracks = localTracks(), volume = 0.7 } = {}) {
  const ev = emitter();
  const el = new Audio();
  el.preload = 'metadata';
  el.crossOrigin = 'anonymous';
  const st = { ready: false, playing: false, index: 0, position: 0, duration: 0, volume, shuffle: false, repeat: 'all', error: null };
  let order = tracks.map((_, i) => i), ramp = 0, tick = 0, loaded = -1, wantPlay = false;

  const level = () => Math.max(0, Math.min(1, st.volume)) ** 1.6 * ((tracks[st.index] && tracks[st.index].gain) || 1);
  function ease(to, s = FADE) {
    cancelAnimationFrame(ramp);
    const from = el.volume, t0 = performance.now();
    return new Promise((res) => {
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / (s * 1000));
        el.volume = Math.max(0, Math.min(1, from + (to - from) * k * k * (3 - 2 * k)));
        if (k < 1) ramp = requestAnimationFrame(step); else res();
      };
      step();
    });
  }
  const push = () => { st.position = el.currentTime || 0; st.duration = Number.isFinite(el.duration) ? el.duration : 0; ev.emit({ ...st }); };
  function load(i) {
    st.index = (i + tracks.length) % tracks.length;
    if (loaded === st.index) return;
    loaded = st.index;
    st.error = null; st.ready = false;
    el.src = tracks[st.index].src;
    el.load();
    push();
  }
  async function start() {
    wantPlay = true;
    if (loaded !== st.index) load(st.index);
    el.volume = 0;
    try { await el.play(); } catch (err) { if (err && err.name === 'NotAllowedError') { st.error = 'blocked'; wantPlay = false; push(); return; } }
    ease(level());
  }
  el.addEventListener('loadedmetadata', () => { st.ready = true; push(); });
  el.addEventListener('play', () => { st.playing = true; push(); clearInterval(tick); tick = setInterval(push, TICK_MS); });
  el.addEventListener('pause', () => { st.playing = false; clearInterval(tick); push(); });
  el.addEventListener('error', () => {
    st.error = 'unavailable'; st.playing = false; push();
    // a track that cannot load is passed over (once round the list at most)
    if (wantPlay && tracks.length > 1) setTimeout(() => api.next(true), 400);
  });
  el.addEventListener('ended', () => {
    if (st.repeat === 'one') { el.currentTime = 0; start(); return; }
    const k = order.indexOf(st.index);
    if (st.repeat === 'off' && k === order.length - 1) { wantPlay = false; st.playing = false; push(); return; }
    api.next(true);
  });
  const reshuffle = () => {
    order = tracks.map((_, i) => i);
    if (st.shuffle) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  };

  const api = {
    kind: 'local',
    caps: { seek: true, skip: true, volume: true, shuffle: true, repeat: true, list: true },
    tracks,
    state: () => ({ ...st, position: el.currentTime || 0 }),
    on: ev.on,
    async play(i) {
      if (Number.isInteger(i) && i !== st.index) {
        if (!el.paused) await ease(0, 0.18);
        load(i);
      }
      return start();
    },
    async pause() { wantPlay = false; if (el.paused) return; await ease(0); el.pause(); },
    toggle() { return el.paused ? api.play() : api.pause(); },
    async next(auto) {
      const k = order.indexOf(st.index);
      const playing = wantPlay || !el.paused;
      if (!el.paused && !auto) await ease(0, 0.18);
      load(order[(k + 1) % order.length]);
      if (playing) start(); else push();
    },
    async prev() {
      // (as every player: back to the start first, the track before only near its start)
      if ((el.currentTime || 0) > 3) { el.currentTime = 0; push(); return; }
      const k = order.indexOf(st.index);
      const playing = wantPlay || !el.paused;
      if (!el.paused) await ease(0, 0.18);
      load(order[(k - 1 + order.length) % order.length]);
      if (playing) start(); else push();
    },
    seek(s) { if (!Number.isFinite(s)) return; if (loaded !== st.index) load(st.index); el.currentTime = Math.max(0, Math.min(st.duration || s, s)); push(); },
    setVolume(v) { st.volume = Math.max(0, Math.min(1, +v || 0)); if (!el.paused) { cancelAnimationFrame(ramp); el.volume = level(); } push(); },
    setShuffle(on) { st.shuffle = !!on; reshuffle(); push(); },
    setRepeat(m) { st.repeat = m === 'one' || m === 'off' ? m : 'all'; push(); },
    /** fade out and stop (leaving the room) */
    async stop() { wantPlay = false; if (!el.paused) { await ease(0, 0.6); el.pause(); } },
    dispose() { clearInterval(tick); cancelAnimationFrame(ramp); try { el.pause(); } catch { /* gone */ } el.removeAttribute('src'); el.load(); },
  };
  return api;
}

// ---------------------------------------------------------------- spotify (official iFrame API)
const IFRAME_API = 'https://open.spotify.com/embed/iframe-api/v1';
let apiP = null;
function spotifyApi() {
  if (apiP) return apiP;
  apiP = new Promise((resolve, reject) => {
    const prev = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI) => { if (typeof prev === 'function') try { prev(IFrameAPI); } catch { /* theirs */ } resolve(IFrameAPI); };
    const s = document.createElement('script');
    s.src = IFRAME_API; s.async = true;
    s.onerror = () => { apiP = null; reject(new Error('spotify: the embed could not load')); };
    document.head.append(s);
    setTimeout(() => reject(new Error('spotify: no answer')), 15000);
  });
  return apiP;
}

export function createSpotifyAdapter({ uri }) {
  const ev = emitter();
  const st = { ready: false, playing: false, index: 0, position: 0, duration: 0, volume: 1, shuffle: false, repeat: 'all', error: null };
  let ctl = null, host = null, disposed = false;
  const push = () => ev.emit({ ...st });
  const api = {
    kind: 'spotify',
    caps: { seek: true, skip: false, volume: false, shuffle: false, repeat: false, list: false },
    tracks: [],
    uri,
    state: () => ({ ...st }),
    on: ev.on,
    /** draws the official player in `el` (once); resolves when it is ready */
    async mount(el) {
      if (ctl || disposed) return;
      host = document.createElement('div');
      el.append(host);
      try {
        const IFrameAPI = await spotifyApi();
        if (disposed) return;
        await new Promise((res) => {
          IFrameAPI.createController(host, { uri, width: '100%', height: 352, theme: 'dark' }, (c) => {
            ctl = c;
            c.addListener('ready', () => { st.ready = true; push(); res(); });
            c.addListener('playback_update', (e) => {
              const d = (e && e.data) || {};
              st.playing = !d.isPaused && !d.isBuffering;
              st.position = (d.position || 0) / 1000;
              st.duration = (d.duration || 0) / 1000;
              push();
            });
            setTimeout(res, 8000);
          });
        });
      } catch (err) { st.error = 'unavailable'; push(); throw err; }
    },
    play() { if (ctl) (st.position > 0 ? ctl.resume() : ctl.play()); },
    pause() { if (ctl) ctl.pause(); },
    toggle() { if (ctl) ctl.togglePlay(); },
    next() {}, prev() {},
    seek(s) { if (ctl && Number.isFinite(s)) ctl.seek(Math.max(0, s)); },
    setVolume() {}, setShuffle() {}, setRepeat() {},
    async stop() { if (ctl && st.playing) ctl.pause(); },
    dispose() { disposed = true; try { if (ctl) { ctl.pause(); ctl.destroy && ctl.destroy(); } } catch { /* gone */ } ctl = null; if (host) host.remove(); },
  };
  return api;
}
