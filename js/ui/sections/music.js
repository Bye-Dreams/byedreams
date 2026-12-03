// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/music.js — the Music room (2026-12-03, owner's Music brief). The world: js/worlds/music.js
//  (a rooftop balcony at the turn of golden hour to blue; driven through env.musicRoom); the playback: js/audio/
//  music-adapters.js; styles: css/s-music.css; words: content.music.
//
//  SCENE FIRST (router.js STATES music: ['listen', 'stairs']):
//    #music          the balcony alone, two quiet prompts in it: "Put on a record" by the record player and "Up the
//                    stairs" by the stair (each a real button over its object; hover or focus brings its hairline in)
//    #music/listen   the view leans in to the record player (the world's push, ~1.7 s) and the listening panel comes
//                    in at the right as it settles: the source (the site's own records | Spotify), what is playing,
//                    the progress (seekable: click, drag, ← →), shuffle · previous · play / pause · next · repeat, the
//                    volume, the list, and a few words about the song when content.music.notes has them. The first
//                    open puts a record on (the click is the gesture browsers ask for). The record turns while
//                    music plays, and keeps turning when the panel is closed; leaving the room fades it out.
//    #music/stairs   the view from the top of the stair, out over the town to the mountains (a cross-dissolve);
//                    "Back down" (or Esc / Back) returns.
//  The ×, Esc, Back or the active nav link goes one level up (kit.up()). Space plays / pauses while listening.
//  Spotify: the official embed (its own player: whole tracks when the visitor is signed in to Spotify in this browser,
//  30-second previews otherwise); our play / pause and progress drive it; skipping and volume are its own.
//  Fallbacks: no world (failed, WebGL lost): the same view over the balcony's still (assets/poster/music/main.jpg).
// ─────────────────────────────────────────────────────────────────────────────
import { h, s, reducedMotion } from './shared.js';
import { createLocalAdapter, createSpotifyAdapter } from '../../audio/music-adapters.js';

const STORE = 'music.room';
const IN_DELAY = 900;              // the panel comes in as the push in settles (the world's push is ~1.7 s)
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify({ ...load(), ...o })); } catch { /* private mode */ } };
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

// small line icons (24-unit boxes, stroke = currentColor)
const P = {
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M7.5 5.5h3v13h-3zM13.5 5.5h3v13h-3z',
  next: 'M6 6l9 6-9 6zM17 6v12',
  prev: 'M18 6l-9 6 9 6zM7 6v12',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  repeat: 'M4 11V9a3 3 0 013-3h12l-3-3M20 13v2a3 3 0 01-3 3H5l3 3',
  vol: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
  ext: 'M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V8a1 1 0 011-1h4',
};
const ico = (name, fill) => s('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true', class: 'mu-ico' },
  s('path', { d: P[name], fill: fill ? 'currentColor' : 'none', stroke: fill ? 'none' : 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

export default function music(kit, param) {
  const { el, env } = kit;
  const words = (kit.data && kit.data.music) || {};
  const notes = words.notes || {};
  const room = () => (env && env.musicRoom) || null;
  const pref = load();
  let source = pref.source === 'spotify' ? 'spotify' : 'local';
  let mode = null;                 // null | 'listen' | 'stairs'
  let local = null, spotify = null, offState = null, raf = 0, panelTimer = 0, dragging = false, started = false;
  const still = () => reducedMotion();

  if (!room()) el.classList.add('mu-noworld');
  const poster = h('div', { class: 'mu-poster', 'aria-hidden': 'true' });
  el.append(poster);

  // ---------------------------------------------------------------- the prompts in the scene
  const spot = (cls, label, onClick) => {
    const hit = h('button', { type: 'button', class: `mu-spot ${cls}`, 'aria-label': label },
      h('span', { class: 'mu-spot-label' }, h('span', { class: 'mu-spot-hair', 'aria-hidden': 'true' }), h('span', { class: 'mu-spot-text' }, label)));
    hit.addEventListener('click', onClick);
    return hit;
  };
  const deckSpot = spot('mu-spot--deck', words.prompt || 'Put on a record', () => { kit.route('listen'); apply('listen'); });
  const stairSpot = spot('mu-spot--stairs', words.stairs || 'Up the stairs', () => { kit.route('stairs'); apply('stairs'); });
  const downBtn = h('button', { type: 'button', class: 'mu-down' }, words.down || 'Back down');
  downBtn.addEventListener('click', () => kit.up());
  el.append(deckSpot, stairSpot, downBtn);

  function placeSpots() {
    const r = room();
    for (const [btn, id] of [[deckSpot, 'turntable'], [stairSpot, 'stairs']]) {
      const q = r && r.screenOf(id);
      if (!q) { btn.hidden = !!r; if (!r) btn.style.cssText = ''; continue; }
      btn.hidden = false;
      btn.style.setProperty('--x', `${Math.round(q.x - q.hw)}px`);
      btn.style.setProperty('--y', `${Math.round(q.y - q.hh)}px`);
      btn.style.setProperty('--w', `${Math.round(q.hw * 2)}px`);
      btn.style.setProperty('--h', `${Math.round(q.hh * 2)}px`);
    }
  }
  kit.onLayout(placeSpots);
  kit.on('music:layout', placeSpots);
  // The prompts wait for the camera: hidden through the entrance's clouds (until the world says it has arrived) and
  // while the view eases back from the record or the stair, then they fade in where they will stay.
  let holdTimer = 0;
  const hold = (ms, focusAfter) => {
    clearTimeout(holdTimer);
    el.classList.add('mu-hold');
    holdTimer = setTimeout(() => {
      el.classList.remove('mu-hold'); placeSpots();
      // (back from the record: the focus returns to the prompt that opened it, once it can be seen)
      const ae = document.activeElement;
      if (focusAfter && !mode && (!ae || ae === document.body || !ae.isConnected || panel.contains(ae))) focusAfter.focus({ preventScroll: true });
    }, still() ? 0 : ms);
  };
  hold(room() ? 4500 : 0);
  kit.on('world:arrived', (d) => { if (d && d.name === 'music' && !mode) hold(250); });

  // ---------------------------------------------------------------- the listening panel
  const tabs = h('div', { class: 'mu-tabs', role: 'tablist', 'aria-label': 'Source' });
  const tabLocal = h('button', { type: 'button', role: 'tab', class: 'mu-tab', id: 'mu-tab-local', 'aria-controls': 'mu-pane-local' }, 'Records');
  const tabSpot = h('button', { type: 'button', role: 'tab', class: 'mu-tab', id: 'mu-tab-spotify', 'aria-controls': 'mu-pane-spotify' }, 'Spotify');
  tabs.append(tabLocal, tabSpot);
  const closeBtn = h('button', { type: 'button', class: 'mu-close', 'aria-label': 'Close the record player', title: 'Close' }, ico('close'));
  closeBtn.addEventListener('click', () => kit.up());

  const title = h('h2', { class: 'mu-title' }, '');
  const sub = h('p', { class: 'mu-sub' }, '');
  const noteEl = h('p', { class: 'mu-note' });
  const tNow = h('span', { class: 'mu-time' }, '0:00');
  const tDur = h('span', { class: 'mu-time mu-time--dur' }, '0:00');
  const fill = h('span', { class: 'mu-bar-fill' });
  const knob = h('span', { class: 'mu-bar-knob' });
  const bar = h('div', { class: 'mu-bar', role: 'slider', tabindex: '0', 'aria-label': 'Seek', 'aria-valuemin': '0', 'aria-valuemax': '0', 'aria-valuenow': '0' },
    h('span', { class: 'mu-bar-track' }, fill, knob));
  const progress = h('div', { class: 'mu-progress' }, tNow, bar, tDur);

  const btn = (name, label, cls = '') => h('button', { type: 'button', class: `mu-btn ${cls}`, 'aria-label': label, title: label }, ico(name, name === 'play' || name === 'pause' || name === 'next' || name === 'prev'));
  const bShuffle = btn('shuffle', 'Shuffle', 'mu-btn--toggle');
  const bPrev = btn('prev', 'Previous');
  const bPlay = h('button', { type: 'button', class: 'mu-btn mu-btn--play', 'aria-label': 'Play' }, ico('play', true));
  const bNext = btn('next', 'Next');
  const bRepeat = btn('repeat', 'Repeat', 'mu-btn--toggle');
  const repeatTag = h('span', { class: 'mu-repeat-one', 'aria-hidden': 'true' }, '1');
  bRepeat.append(repeatTag);
  const controls = h('div', { class: 'mu-controls' }, bShuffle, bPrev, bPlay, bNext, bRepeat);

  const bMute = h('button', { type: 'button', class: 'mu-btn mu-btn--vol', 'aria-label': 'Mute' }, ico('vol'));
  const vol = h('input', { type: 'range', class: 'mu-vol', min: '0', max: '1', step: '0.01', value: String(pref.volume ?? 0.7), 'aria-label': 'Volume' });
  const volRow = h('div', { class: 'mu-volrow' }, bMute, vol);

  const list = h('ol', { class: 'mu-list', 'aria-label': 'Records' });
  const paneLocal = h('div', { class: 'mu-pane', id: 'mu-pane-local', role: 'tabpanel', 'aria-labelledby': 'mu-tab-local' }, list);
  const embed = h('div', { class: 'mu-embed' });
  const spotStatus = h('p', { class: 'mu-fine' }, 'Spotify plays 30-second previews unless you are signed in to Spotify in this browser.');
  const openSpot = h('a', { class: 'mu-link', href: (words.spotify && words.spotify.url) || 'https://open.spotify.com', target: '_blank', rel: 'noopener' }, 'Open in Spotify', ico('ext'));
  const paneSpot = h('div', { class: 'mu-pane mu-pane--spotify', id: 'mu-pane-spotify', role: 'tabpanel', 'aria-labelledby': 'mu-tab-spotify' }, embed, h('div', { class: 'mu-spotfoot' }, openSpot), spotStatus);

  const now = h('div', { class: 'mu-now' }, h('p', { class: 'mu-kicker' }, 'Now playing'), title, sub, noteEl);
  const panel = h('section', { class: 'mu-panel', 'aria-label': 'Record player', hidden: '' },
    h('header', { class: 'mu-head' }, tabs, closeBtn), now, progress, controls, volRow, paneLocal, paneSpot);
  el.append(panel);
  kit.content(panel, { pad: 8 });

  // ---------------------------------------------------------------- the players
  const adapter = () => (source === 'spotify' ? spotify : local);
  function ensure(kind) {
    if (kind === 'local' && !local) {
      local = createLocalAdapter({ volume: +vol.value });
      buildList();
    }
    if (kind === 'spotify' && !spotify) {
      spotify = createSpotifyAdapter({ uri: (words.spotify && words.spotify.uri) || '' });
      spotify.mount(embed).catch(() => { spotStatus.textContent = 'The Spotify player could not load here. '; spotStatus.append(openSpot.cloneNode(true)); });
    }
    return kind === 'local' ? local : spotify;
  }
  function bind() {
    if (offState) offState();
    const a = adapter();
    if (!a) return;
    offState = a.on(paint);
    paint(a.state());
  }
  function setSource(kind, { user = false } = {}) {
    if (kind === source && adapter()) { paintTabs(); return; }
    const prev = adapter();
    if (prev && user) prev.pause();
    source = kind;
    save({ source });
    ensure(kind);
    bind();
    paintTabs();
  }
  function paintTabs() {
    for (const [t, k] of [[tabLocal, 'local'], [tabSpot, 'spotify']]) {
      const on = source === k;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    }
    paneLocal.hidden = source !== 'local';
    paneSpot.hidden = source !== 'spotify';
    panel.dataset.source = source;
  }
  tabLocal.addEventListener('click', () => setSource('local', { user: true }));
  tabSpot.addEventListener('click', () => setSource('spotify', { user: true }));
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.stopPropagation();
    const k = source === 'local' ? 'spotify' : 'local';
    setSource(k, { user: true });
    (k === 'local' ? tabLocal : tabSpot).focus();
  });

  function buildList() {
    list.textContent = '';
    local.tracks.forEach((t, i) => {
      const b = h('button', { type: 'button', class: 'mu-item' },
        h('span', { class: 'mu-item-n', 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')),
        h('span', { class: 'mu-item-t' }, t.title),
        h('span', { class: 'mu-eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));
      b.addEventListener('click', () => { setSource('local', { user: true }); local.play(i); });
      list.append(h('li', null, b));
    });
  }

  let lastIndex = -1, lastPlaying = null;
  function paint(st) {
    const a = adapter();
    if (!a) return;
    const caps = a.caps;
    const dur = st.duration || 0, pos = Math.min(dur || Infinity, st.position || 0);
    if (!dragging) {
      const k = dur ? pos / dur : 0;
      fill.style.transform = `scaleX(${k})`;
      knob.style.left = `${k * 100}%`;
      tNow.textContent = fmt(pos);
    }
    tDur.textContent = dur ? fmt(dur) : '0:00';
    bar.setAttribute('aria-valuemax', String(Math.round(dur)));
    bar.setAttribute('aria-valuenow', String(Math.round(pos)));
    bar.setAttribute('aria-valuetext', `${fmt(pos)} of ${fmt(dur)}`);
    if (st.playing !== lastPlaying) {
      lastPlaying = st.playing;
      bPlay.replaceChildren(ico(st.playing ? 'pause' : 'play', true));
      bPlay.setAttribute('aria-label', st.playing ? 'Pause' : 'Play');
      panel.classList.toggle('is-playing', !!st.playing);
      const r = room(); if (r) r.setPlaying(!!st.playing);
    }
    for (const [b, cap] of [[bShuffle, caps.shuffle], [bRepeat, caps.repeat], [bPrev, caps.skip], [bNext, caps.skip], [bMute, caps.volume]]) {
      b.disabled = !cap;
      if (!cap) b.title = 'Use the Spotify player’s own controls'; else b.removeAttribute('title');
    }
    vol.disabled = !caps.volume;
    bShuffle.setAttribute('aria-pressed', String(!!st.shuffle));
    bRepeat.setAttribute('aria-pressed', String(st.repeat !== 'off'));
    bRepeat.dataset.mode = st.repeat;
    bRepeat.setAttribute('aria-label', `Repeat: ${st.repeat === 'one' ? 'this record' : st.repeat === 'all' ? 'all' : 'off'}`);
    bMute.replaceChildren(ico(st.volume > 0.001 ? 'vol' : 'mute'));
    if (a.kind === 'local') {
      const t = a.tracks[st.index] || {};
      if (st.index !== lastIndex) {
        lastIndex = st.index;
        title.textContent = t.title || '';
        sub.textContent = `Record ${st.index + 1} of ${a.tracks.length}`;
        const n = notes[t.id];
        noteEl.textContent = n || ''; noteEl.hidden = !n;
        [...list.querySelectorAll('.mu-item')].forEach((b, i) => { b.classList.toggle('is-current', i === st.index); if (i === st.index) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
        save({ index: st.index });
      }
      if (st.error === 'unavailable') sub.textContent = 'This record could not be played.';
      else if (st.error === 'blocked') sub.textContent = 'Press play to start.';
      else if (sub.textContent !== `Record ${st.index + 1} of ${a.tracks.length}`) sub.textContent = `Record ${st.index + 1} of ${a.tracks.length}`;
    } else {
      lastIndex = -1;
      title.textContent = 'My playlist on Spotify';
      sub.textContent = st.ready ? (st.playing ? 'Playing in the Spotify player below' : 'Choose a song in the player below') : 'Loading the Spotify player…';
      noteEl.hidden = true;
    }
  }

  // ---------------------------------------------------------------- controls
  bPlay.addEventListener('click', () => { const a = adapter(); if (a) a.toggle(); });
  bNext.addEventListener('click', () => { const a = adapter(); if (a && a.caps.skip) a.next(); });
  bPrev.addEventListener('click', () => { const a = adapter(); if (a && a.caps.skip) a.prev(); });
  bShuffle.addEventListener('click', () => { const a = adapter(); if (a && a.caps.shuffle) a.setShuffle(!a.state().shuffle); });
  bRepeat.addEventListener('click', () => {
    const a = adapter(); if (!a || !a.caps.repeat) return;
    const m = a.state().repeat; a.setRepeat(m === 'all' ? 'one' : m === 'one' ? 'off' : 'all');
  });
  let lastVol = +vol.value || 0.7;
  vol.addEventListener('input', () => { const a = adapter(); const v = +vol.value; if (a) a.setVolume(v); if (v > 0) lastVol = v; save({ volume: v }); vol.style.setProperty('--v', `${v * 100}%`); });
  vol.style.setProperty('--v', `${(+vol.value) * 100}%`);
  bMute.addEventListener('click', () => {
    const a = adapter(); if (!a || !a.caps.volume) return;
    const v = a.state().volume > 0.001 ? 0 : lastVol || 0.7;
    a.setVolume(v); vol.value = String(v); vol.style.setProperty('--v', `${v * 100}%`); save({ volume: v });
  });
  // seeking: click or drag along the bar, or ← → / Home / End on it
  const seekTo = (clientX) => {
    const a = adapter(); if (!a) return;
    const r = bar.getBoundingClientRect(), st = a.state();
    const k = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
    fill.style.transform = `scaleX(${k})`; knob.style.left = `${k * 100}%`; tNow.textContent = fmt(k * (st.duration || 0));
    return k * (st.duration || 0);
  };
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true; try { bar.setPointerCapture(e.pointerId); } catch { /* no live pointer */ } bar.classList.add('is-drag');
    seekTo(e.clientX);
  });
  bar.addEventListener('pointermove', (e) => { if (dragging) seekTo(e.clientX); });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false; bar.classList.remove('is-drag');
    const t = seekTo(e.clientX); const a = adapter(); if (a && Number.isFinite(t)) a.seek(t);
  };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', () => { dragging = false; bar.classList.remove('is-drag'); });
  bar.addEventListener('keydown', (e) => {
    const a = adapter(); if (!a) return;
    const st = a.state();
    const step = e.shiftKey ? 15 : 5;
    let t = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = st.position + step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = st.position - step;
    else if (e.key === 'Home') t = 0;
    else if (e.key === 'End') t = Math.max(0, (st.duration || 0) - 1);
    if (t == null) return;
    e.preventDefault(); e.stopPropagation();
    a.seek(Math.max(0, t));
  });

  // ---------------------------------------------------------------- the states
  function showPanel(on) {
    clearTimeout(panelTimer);
    if (on) {
      panel.hidden = false;
      panel.classList.remove('is-in');
      void panel.offsetWidth;
      panelTimer = setTimeout(() => { panel.classList.add('is-in'); }, still() || !room() ? 0 : IN_DELAY);
    } else {
      panel.classList.remove('is-in');
      panelTimer = setTimeout(() => { panel.hidden = true; }, still() ? 0 : 420);
    }
  }
  function apply(p) {
    const next = p === 'listen' || p === 'stairs' ? p : null;
    const r = room();
    if (next === mode && (next !== null || el.dataset.mode)) return;
    const was = mode;
    mode = next;
    el.dataset.mode = mode || 'scene';
    if (r) {
      if (mode === 'stairs') r.setView('stairs');
      else if (was === 'stairs' || (r.view && r.view !== 'main')) r.setView('main');
      r.setListening(mode === 'listen');
    }
    showPanel(mode === 'listen');
    kit.setCoverage(mode === 'listen' ? 0.32 : 0.04, { surface: 'scene' });
    if (mode === 'listen') {
      setSource(source);
      if (!started && source === 'local') {
        started = true;
        // the first open puts a record on (the click that opened the player is the gesture browsers ask for)
        const a = ensure('local');
        if (Number.isInteger(pref.index) && pref.index < a.tracks.length) a.play(pref.index); else a.play(0);
      }
      setTimeout(() => { if (mode === 'listen' && panel.classList.contains('is-in')) bPlay.focus({ preventScroll: true }); }, (still() ? 0 : IN_DELAY) + 80);
    }
    if (!mode && was && r) hold(1500, was === 'listen' ? deckSpot : stairSpot);
    else if (!mode && was) (was === 'listen' ? deckSpot : stairSpot).focus({ preventScroll: true });
    placeSpots();
  }

  // keep the progress moving smoothly between the adapter's ticks
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const a = adapter();
    if (!a || dragging || panel.hidden) return;
    const st = a.state();
    if (st.playing && st.duration) {
      const k = st.position / st.duration;
      fill.style.transform = `scaleX(${k})`; knob.style.left = `${k * 100}%`;
    }
  };
  raf = requestAnimationFrame(loop);

  paintTabs();
  apply(param);
  placeSpots();

  return {
    coverage: mode === 'listen' ? 0.32 : 0.04,
    surface: 'scene',
    focusTarget: el,
    setParam(p) { apply(p); },
    onKey(e) {
      if (mode !== 'listen') return false;
      const tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return false;
      if (e.key === ' ' || e.key === 'k') {
        if (tag === 'BUTTON' && e.key === ' ') return false;    // a focused button's own Space
        const a = adapter(); if (a) a.toggle();
        return true;
      }
      return false;
    },
    destroy() {
      cancelAnimationFrame(raf); clearTimeout(panelTimer); clearTimeout(holdTimer);
      if (offState) offState();
      const r = room(); if (r) { r.setPlaying(false); r.setListening(false); }
      // leaving the room: the record fades out
      for (const a of [local, spotify]) if (a) { Promise.resolve(a.stop && a.stop()).finally(() => a.dispose()); }
    },
  };
}
