// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/music.js — the Music room (2026-12-03, owner's Music brief; the listening interface
//  redrawn the same day from the owner's notes: "more fitting into the environment rather than a block on its
//  own", "more in front with emphasis on vinyl", the swirly wisps, and the art direction's §4–§9). The world:
//  js/worlds/music.js (a rooftop at the turn of golden hour to blue; driven through env.musicRoom); the playback:
//  js/audio/music-adapters.js; the wisps: ./music-wisps.js; styles: css/s-music.css; words: content.music.
//
//  SCENE FIRST (router.js STATES music: ['listen', 'stairs']):
//    #music          the rooftop alone, two quiet prompts in it: "Put on a record" by the record player and "Up the
//                    stairs" by the stair (each a real button over its object, its words part of it; hover or focus
//                    brings its hairline in)
//    #music/listen   the room steps back (the world leans in a little, goes soft and dimmer) and the record is lifted
//                    off the turntable into the front: a large vinyl, its label one of the owner's paintings, painted
//                    wisps streaming off it as it turns. Beside it, on a wash of paint rather than a panel: the source
//                    (Records · Spotify), what is playing, the progress (a painted stroke; seekable: click, drag,
//                    ← →), shuffle · previous · play / pause · next · repeat, the volume, and the records, folded
//                    away until asked for. The first open puts a record on (the click is the gesture browsers ask
//                    for). The record keeps turning on the turntable when the player is closed; leaving the room
//                    fades it out.
//    #music/stairs   the view from the top of the stair, out over the town (a cross-dissolve); "Back down" (or Esc /
//                    Back) returns.
//  The ×, Esc, Back, a press on the room outside the record and its words, or the active nav link goes one level
//  up (kit.up()). Space plays / pauses while listening.
//  Spotify: the official embed (its own player); our play / pause and progress drive it; skipping and volume are its
//  own.
//  Playback and the record: on play the record spins up and the wisps gather; on pause it runs down and the wisps
//  thin out and drift off; a new record turns a new label and shifts the paint's colours toward its painting.
//  ?wisps=a|b|c|m picks the wisps' treatment (music-wisps.js; the art direction's studies; m, the default, layers them).
//  Fallbacks: no world (failed, WebGL lost): the same over the rooftop's still (assets/poster/music/main.jpg);
//  no WebGL for the wisps: the record turns without them; reduced motion: the record stands still, no wisps.
// ─────────────────────────────────────────────────────────────────────────────
import { h, s, reducedMotion } from './shared.js';
import { createLocalAdapter, createSpotifyAdapter } from '../../audio/music-adapters.js';
import { createWisps, paletteFrom } from './music-wisps.js';

const STORE = 'music.room';
const IN_DELAY = 260;              // the record leaves the turntable as the room begins to step back
const LIFT_MS = 1250;
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify({ ...load(), ...o })); } catch { /* private mode */ } };
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
// the labels: the owner's landscapes, one per record (image only, as everywhere on the site)
const LABELS = ['bd-a2', 'bd-11', 'bd-04', 'bd-a3', 'bd-13', 'bd-a4', 'bd-06', 'bd-a1', 'bd-09', 'bd-a5'];
const labelOf = (i) => `assets/art/${LABELS[((i % LABELS.length) + LABELS.length) % LABELS.length]}-thumb.jpg`;
const SPOTIFY_LABEL = 'assets/art/bd-a1-thumb.jpg';
const OMEGA = (33.333 / 60) * Math.PI * 2;

// small line icons (24-unit boxes, stroke = currentColor)
const P = {
  play: 'M8.5 5.5v13l10-6.5z',
  pause: 'M7.5 5.5h3v13h-3zM13.5 5.5h3v13h-3z',
  next: 'M6 6l9 6-9 6zM17 6v12',
  prev: 'M18 6l-9 6 9 6zM7 6v12',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  repeat: 'M4 11V9a3 3 0 013-3h12l-3-3M20 13v2a3 3 0 01-3 3H5l3 3',
  vol: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11',
  mute: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5',
  close: 'M6 6l12 12M18 6L6 18',
  ext: 'M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V8a1 1 0 011-1h4',
  more: 'M7 10l5 5 5-5',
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
  let local = null, spotify = null, offState = null, raf = 0, stageTimer = 0, dragging = false, started = false;
  const still = () => reducedMotion();
  const treatment = (() => { try { const w = new URLSearchParams(location.search).get('wisps'); return /^[abcm]$/.test(w || '') ? w : 'm'; } catch { return 'm'; } })();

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
      const q = r && r.view === 'main' ? r.screenOf(id) : null;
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
      if (focusAfter && !mode && (!ae || ae === document.body || !ae.isConnected || stage.contains(ae))) focusAfter.focus({ preventScroll: true });
    }, still() ? 0 : ms);
  };
  hold(room() ? 4500 : 0);
  kit.on('world:arrived', (d) => { if (d && d.name === 'music' && !mode) hold(250); });

  // ---------------------------------------------------------------- the record in front
  const labelImg = h('img', { class: 'mu-label-img', alt: '', decoding: 'async', draggable: 'false' });
  const spin = h('div', { class: 'mu-disc-spin' }, h('span', { class: 'mu-disc-grooves' }), h('span', { class: 'mu-disc-label' }, labelImg), h('span', { class: 'mu-disc-hole' }));
  const disc = h('div', { class: 'mu-disc', 'aria-hidden': 'true' }, spin, h('span', { class: 'mu-disc-sheen' }));
  const wispCv = h('canvas', { class: 'mu-wisps', 'aria-hidden': 'true' });
  const record = h('div', { class: 'mu-record' }, disc, wispCv);
  record.addEventListener('click', () => { const a = adapter(); if (a) a.toggle(); });

  // ---------------------------------------------------------------- the words and the controls beside it
  const tabs = h('div', { class: 'mu-tabs', role: 'tablist', 'aria-label': 'Source' });
  const tabLocal = h('button', { type: 'button', role: 'tab', class: 'mu-tab', id: 'mu-tab-local', 'aria-controls': 'mu-pane-local' }, 'Records');
  const tabSpot = h('button', { type: 'button', role: 'tab', class: 'mu-tab', id: 'mu-tab-spotify', 'aria-controls': 'mu-pane-spotify' }, 'Spotify');
  tabs.append(tabLocal, h('span', { class: 'mu-tabs-dot', 'aria-hidden': 'true' }), tabSpot);
  const closeBtn = h('button', { type: 'button', class: 'mu-close', 'aria-label': 'Close the record player', title: 'Close' }, ico('close'));
  closeBtn.addEventListener('click', () => kit.up());

  const kicker = h('p', { class: 'mu-kicker' }, 'On the turntable');
  const title = h('h2', { class: 'mu-title' }, '');
  const sub = h('p', { class: 'mu-sub' }, '');
  const noteEl = h('p', { class: 'mu-note' });
  const tNow = h('span', { class: 'mu-time' }, '0:00');
  const tDur = h('span', { class: 'mu-time mu-time--dur' }, '0:00');
  const fill = h('span', { class: 'mu-bar-fill' });
  const knob = h('span', { class: 'mu-bar-knob' });
  const bar = h('div', { class: 'mu-bar', role: 'slider', tabindex: '0', 'aria-label': 'Seek', 'aria-valuemin': '0', 'aria-valuemax': '0', 'aria-valuenow': '0' },
    h('span', { class: 'mu-bar-track' }, fill), knob);
  const progress = h('div', { class: 'mu-progress' }, bar, h('div', { class: 'mu-times' }, tNow, tDur));

  const btn = (name, label, cls = '') => h('button', { type: 'button', class: `mu-btn ${cls}`, 'aria-label': label, title: label }, ico(name, name === 'play' || name === 'pause' || name === 'next' || name === 'prev'));
  const bShuffle = btn('shuffle', 'Shuffle', 'mu-btn--toggle');
  const bPrev = btn('prev', 'Previous');
  const bPlay = h('button', { type: 'button', class: 'mu-btn mu-btn--play', 'aria-label': 'Play' }, ico('play', true));
  const bNext = btn('next', 'Next');
  const bRepeat = btn('repeat', 'Repeat', 'mu-btn--toggle');
  const repeatTag = h('span', { class: 'mu-repeat-one', 'aria-hidden': 'true' }, '1');
  bRepeat.append(repeatTag);
  const bMute = h('button', { type: 'button', class: 'mu-btn mu-btn--vol', 'aria-label': 'Mute' }, ico('vol'));
  const vol = h('input', { type: 'range', class: 'mu-vol', min: '0', max: '1', step: '0.01', value: String(pref.volume ?? 0.7), 'aria-label': 'Volume' });
  const controls = h('div', { class: 'mu-controls' }, bShuffle, bPrev, bPlay, bNext, bRepeat, h('span', { class: 'mu-volrow' }, bMute, vol));

  const list = h('ol', { class: 'mu-list', 'aria-label': 'Records' });
  const moreBtn = h('button', { type: 'button', class: 'mu-more', 'aria-expanded': 'false', 'aria-controls': 'mu-list' }, h('span', { class: 'mu-more-t' }, 'All records'), h('span', { class: 'mu-more-n' }, ''), ico('more'));
  list.id = 'mu-list';
  const listWrap = h('div', { class: 'mu-listwrap' }, list);
  const paneLocal = h('div', { class: 'mu-pane', id: 'mu-pane-local', role: 'tabpanel', 'aria-labelledby': 'mu-tab-local' }, moreBtn, listWrap);
  const embed = h('div', { class: 'mu-embed' });
  const spotStatus = h('p', { class: 'mu-fine', hidden: '' });
  const openSpot = h('a', { class: 'mu-link', href: (words.spotify && words.spotify.url) || 'https://open.spotify.com', target: '_blank', rel: 'noopener' }, 'Open in Spotify', ico('ext'));
  const paneSpot = h('div', { class: 'mu-pane mu-pane--spotify', id: 'mu-pane-spotify', role: 'tabpanel', 'aria-labelledby': 'mu-tab-spotify' }, embed, h('div', { class: 'mu-spotfoot' }, openSpot), spotStatus);
  moreBtn.addEventListener('click', () => {
    const on = moreBtn.getAttribute('aria-expanded') !== 'true';
    moreBtn.setAttribute('aria-expanded', String(on));
    info.classList.toggle('is-open', on);
    layout();
  });

  const wash = h('div', { class: 'mu-wash', 'aria-hidden': 'true' });
  const info = h('div', { class: 'mu-info' },
    h('div', { class: 'mu-head' }, tabs, closeBtn), kicker, title, sub, noteEl, progress, controls, paneLocal, paneSpot);
  const stage = h('section', { class: 'mu-stage', 'aria-label': 'Record player', hidden: '' }, wash, record, info);
  el.append(stage);
  kit.content(record, { pad: 0 });
  kit.content(info, { pad: 12 });

  // ---------------------------------------------------------------- where everything sits
  const geo = { cx: 0, cy: 0, d: 0 };
  let wisps = null, wispsTried = false;
  function layout() {
    const W = innerWidth, H = innerHeight;
    let d = Math.max(240, Math.min(H * 0.6, W * 0.37, 660));
    const iw = Math.min(400, Math.max(290, W * 0.27));
    // the record left of centre, its words to its right; narrow windows shrink the record first
    let cx = Math.max(d / 2 + 40, W * 0.35);
    const gap = Math.max(36, W * 0.035);
    const over = cx + d / 2 + gap + iw + 40 - W;
    if (over > 0) { const k = Math.min(over, d * 0.3); d -= k; cx = Math.max(d / 2 + 32, cx - (over - k)); }
    const cy = Math.min(H - d / 2 - 28, Math.max(84 + d / 2, H * 0.54));
    geo.cx = cx; geo.cy = cy; geo.d = d;
    stage.style.setProperty('--cx', `${Math.round(cx)}px`);
    stage.style.setProperty('--cy', `${Math.round(cy)}px`);
    stage.style.setProperty('--d', `${Math.round(d)}px`);
    stage.style.setProperty('--ix', `${Math.round(cx + d / 2 + gap)}px`);
    stage.style.setProperty('--iw', `${Math.round(iw)}px`);
    stage.style.setProperty('--iy', `${Math.round(Math.max(92, cy - d * 0.36))}px`);
    if (wisps) wisps.resize(d * wisps.K);
  }
  kit.onLayout(() => { layout(); });
  addEventListener('resize', layout);

  // ---------------------------------------------------------------- the record turning, the wisps
  const turn = { a: 0, w: 0, e: 0, playing: false, last: 0 };
  function ensureWisps() {
    if (wispsTried || still()) return;
    wispsTried = true;
    try { wisps = createWisps(wispCv, { treatment }); } catch (e) { console.warn('[music] wisps', e); wisps = null; }
    if (!wisps) wispCv.remove();
    layout();
  }
  // the label and the paint's colours follow the record
  let labelSrc = '';
  function setLabel(src) {
    if (src === labelSrc) return;
    labelSrc = src;
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      if (labelSrc !== src) return;
      labelImg.classList.add('is-swap');
      setTimeout(() => { labelImg.src = src; labelImg.classList.remove('is-swap'); }, still() ? 0 : 260);
      const pal = paletteFrom(im);
      if (wisps) wisps.setPalette(pal);
      const css = (c) => c.map((v) => Math.round(v * 255)).join(', ');
      stage.style.setProperty('--mu-p0', css(pal[0])); stage.style.setProperty('--mu-p1', css(pal[1])); stage.style.setProperty('--mu-p3', css(pal[3]));
    };
    im.src = src;
  }

  // ---------------------------------------------------------------- the players
  const adapter = () => (source === 'spotify' ? spotify : local);
  function ensure(kind) {
    if (kind === 'local' && !local) {
      local = createLocalAdapter({ volume: +vol.value });
      buildList();
    }
    if (kind === 'spotify' && !spotify) {
      spotify = createSpotifyAdapter({ uri: (words.spotify && words.spotify.uri) || '' });
      spotify.mount(embed).catch(() => { spotStatus.hidden = false; spotStatus.textContent = 'The Spotify player could not load here. '; spotStatus.append(openSpot.cloneNode(true)); });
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
    stage.dataset.source = source;
    if (source === 'spotify') setLabel(SPOTIFY_LABEL);
    else if (local) setLabel(labelOf(local.state().index));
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
        h('span', { class: 'mu-item-dot', 'aria-hidden': 'true', style: `background-image:url('${labelOf(i)}')` }),
        h('span', { class: 'mu-item-t' }, t.title),
        h('span', { class: 'mu-item-n', 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')));
      b.addEventListener('click', () => { setSource('local', { user: true }); local.play(i); });
      list.append(h('li', null, b));
    });
    moreBtn.querySelector('.mu-more-n').textContent = String(local.tracks.length);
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
      stage.classList.toggle('is-playing', !!st.playing);
      turn.playing = !!st.playing;
      const r = room(); if (r) r.setPlaying(!!st.playing);
      kick();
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
        setLabel(labelOf(st.index));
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
  // seeking: click or drag along the stroke, or ← → / Home / End on it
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

  // ---------------------------------------------------------------- the lift: off the turntable, into the front
  /** the transform that puts the front record where the turntable's record is (lying flat, small) */
  function fromTurntable() {
    const r = room();
    const q = r && r.view === 'main' ? r.screenOf('turntable') : null;
    if (!q || !geo.d) return 'translate(0, 40px) scale(.9)';
    const k = Math.max(0.05, (q.hw * 2.1) / geo.d);
    return `translate(${Math.round(q.x - geo.cx)}px, ${Math.round(q.y - geo.cy)}px) scale(${k.toFixed(3)}) rotateX(62deg) rotateZ(-8deg)`;
  }
  function showStage(on) {
    clearTimeout(stageTimer);
    if (on) {
      layout();
      stage.hidden = false;
      stage.classList.remove('is-in');
      record.style.transition = 'none';
      record.style.transform = still() ? 'none' : fromTurntable();
      void stage.offsetWidth;
      ensureWisps();
      stageTimer = setTimeout(() => {
        record.style.transition = '';
        record.style.transform = 'none';
        stage.classList.add('is-in');
      }, still() || !room() ? 0 : IN_DELAY);
      kick();
    } else {
      stage.classList.remove('is-in');
      record.style.transition = '';
      record.style.transform = still() ? 'none' : fromTurntable();
      stageTimer = setTimeout(() => { stage.hidden = true; }, still() ? 0 : LIFT_MS - 300);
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
    showStage(mode === 'listen');
    kit.setCoverage(mode === 'listen' ? 0.32 : 0.04, { surface: 'scene' });
    if (mode === 'listen') {
      setSource(source);
      if (!started && source === 'local') {
        started = true;
        // the first open puts a record on (the click that opened the player is the gesture browsers ask for)
        const a = ensure('local');
        if (Number.isInteger(pref.index) && pref.index < a.tracks.length) a.play(pref.index); else a.play(0);
      }
      setTimeout(() => { if (mode === 'listen' && stage.classList.contains('is-in')) bPlay.focus({ preventScroll: true }); }, (still() ? 0 : IN_DELAY + 700));
    }
    if (!mode && was && r) hold(1500, was === 'listen' ? deckSpot : stairSpot);
    else if (!mode && was) (was === 'listen' ? deckSpot : stairSpot).focus({ preventScroll: true });
    placeSpots();
  }

  // ---------------------------------------------------------------- the loop: the record, the wisps, the progress
  const loop = (now) => {
    raf = 0;
    const dt = turn.last ? Math.min(0.1, (now - turn.last) / 1000) : 0;
    turn.last = now;
    const shown = !stage.hidden;
    // spin up in ~1 s, run down over ~2.5 s; the paint gathers more slowly than the record turns
    const target = turn.playing ? OMEGA : 0;
    turn.w += (target - turn.w) * (1 - Math.exp(-dt / (turn.playing ? 0.42 : 0.85)));
    if (Math.abs(turn.w) < 1e-3 && !turn.playing) turn.w = 0;
    turn.a += turn.w * dt;
    const eT = turn.playing && shown ? 1 : 0;
    turn.e += (eT - turn.e) * (1 - Math.exp(-dt / (eT ? 1.6 : 1.1)));
    if (turn.e < 1e-3 && !eT) turn.e = 0;
    if (shown) {
      if (!still()) spin.style.transform = `rotate(${(turn.a * 180 / Math.PI) % 360}deg)`;
      if (wisps && !still()) wisps.frame(dt, turn.a, turn.e);
      const a = adapter();
      if (a && !dragging) {
        const st = a.state();
        if (st.playing && st.duration) {
          const k = st.position / st.duration;
          fill.style.transform = `scaleX(${k})`; knob.style.left = `${k * 100}%`;
        }
      }
    }
    if (shown || turn.w > 0 || turn.e > 0) raf = requestAnimationFrame(loop);
    else turn.last = 0;
  };
  function kick() { if (!raf) { turn.last = 0; raf = requestAnimationFrame(loop); } }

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
      cancelAnimationFrame(raf); raf = 0; clearTimeout(stageTimer); clearTimeout(holdTimer);
      removeEventListener('resize', layout);
      if (offState) offState();
      if (wisps) { wisps.dispose(); wisps = null; }
      const r = room(); if (r) { r.setPlaying(false); r.setListening(false); }
      // leaving the room: the record fades out
      for (const a of [local, spotify]) if (a) { Promise.resolve(a.stop && a.stop()).finally(() => a.dispose()); }
    },
  };
}
