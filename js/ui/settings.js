// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · settings.js — the visitor's settings (env.settings) and the settings
//  slip's content (ARCHITECTURE §10 "Settings"; v6 director SETTINGS).
//
//  createSettingsStore(env) → {
//    settings                     the live object (=== env.settings, mutated in place)
//    set(patch)                   merge ({time} | {sound} | {music} | {volumes: {…}} | {quality}), persist in
//                                 localStorage 'grotto:settings', emit 'settings:changed'
//                                 {settings, changed:[keys]} (volume drags coalesce to one per frame)
//    motion() → 'live' | 'still'  the scene's motion (env.motion)
//    setMotion(mode)              the visitor's choice: env.motion = mode, saved in localStorage
//                                 'grotto:motion', 'motion:changed' {mode}
//    onChange(fn) → unsubscribe   fn(settings, changedKeys) — the header / slip repaint
//                                 (a motion change reports changedKeys ['motion'])
//  }
//  Motion (lead decision B): 'still' when the OS asks for reduced motion, else 'live'; a value the
//  visitor saved wins. Without a saved value, a change of the OS preference is followed live. In
//  'still' main renders one converged image and stops the loop (the cycle clock holds).
//  Time: 'auto' | 'dawn' | 'golden' | 'blue' (v8: three phases, no daytime; a saved 'day' from an older visit
//  reads as 'golden', a saved v7 'night' as 'blue'). lighting.js presetClock() knows the three phase names.
//  Sound (the cove's ambience: sea, wind, fire) and music (the owner's track, js/audio/audio-music.js)
//  are two separate switches: the ambience is OFF until the visitor turns it on; the music is ON at every
//  visit (a visitor's off lasts for that visit; see DEFAULTS). Volumes:
//  master (both), music, ambience, effects — 0..1 sliders.
//
//  createSettingsPanel(store, env) → { el, sync(), setAudioAvailable(ok), syncQuality(), setLivePhase(p) }
//  A solid slip (no glass; styles.css §4), every choice a WORD with a hairline under the chosen one:
//    Light         the sky-arc picker — the light's own path over a horizon line: Dawn and Golden
//                  hour low on the arc above, Blue hour (a crescent: the moonlit evening) at the foot of
//                  the dashed arc below; the live phase's marker is filled. Under it "Auto" (the cycle) /
//                  "Hold this light" (holds the phase on screen) and a one-line state note.
//    Motion        Live / Still (+ what Still means)
//    Sound         Ambient Off / On, Music Off / On + Master / Music / Ambient / Effects hairline
//                  sliders (each quiet while what it controls is off)
//    Graphics      Auto / High / Medium / Low + what is running now (a percentage only while the
//                  adaptive controller has lowered the resolution)
//  Every group is a radio group with a roving tabindex: Tab enters it, the arrow keys choose.
//  Followers: lighting (time), audio (sound, music, volumes), main (quality: 'settings:changed';
//  motion: 'motion:changed').
// ─────────────────────────────────────────────────────────────────────────────
import { h } from './dom.js';

export const SETTINGS_KEY = 'grotto:settings';
export const MOTION_KEY = 'grotto:motion';
const MOTION_CHOICES = [['live', 'Live'], ['still', 'Still']];
export const TIME_CHOICES = [['auto', 'Auto'], ['dawn', 'Dawn'], ['golden', 'Golden hour'], ['blue', 'Blue hour']];
const QUALITY_CHOICES = [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
const CHANNELS = [['master', 'Master'], ['music', 'Music'], ['ambience', 'Ambient'], ['effects', 'Effects']];
// Arrival levels (v10, the owner: "when we enter keep all the sounds and music at a lower volume and they can
// adjust later"): master 0.5 (−9 dB on the v^1.5 taper; it was 0.8, −2.9 dB), so the music and the ambience
// both start ~6 dB quieter and Master alone has 9 dB of room above them. Measured offline at these defaults
// (js/audio/audio-preview.js, .snaps/v10/audio/levels.txt): the music ≈ −33 LUFS, the cove with Ambient on
// ≈ −34 LUFS, Contact ≈ −36 LUFS. music 0.6 → −6.7 dB, ambience 0.8 → −2.9 dB, effects 0.7 → −4.6 dB.
// Volumes saved before v10 (LEVELS) are not read back, so every visitor arrives at the new levels once;
// what they set from then on is remembered. The phone / list-view page (html.no-webgl) is left as it was:
// master 0.8 and any saved volumes (BRIEF_V10: the phone page changes only by losing About).
// Music is on at every visit (the owner, 2026-11-20): a stored 'off' lasts for the visit only, so it is not
// read back here. The browser still needs a first gesture before any sound (js/audio/audio-music.js).
// v11 Part H (the owner: "music should be louder than the ambient effect sounds by default"): Ambient 0.8 → 0.7
// (−1.7 dB) and Effects 0.7 → 0.6 (−2.0 dB), the music untouched (MUSIC_TRIM 1.2, audio-music.js). Offline at
// these defaults (audio-preview.js, 90 s, 2026-11-22, .snaps/v11h/shell/loudness.md): the music −31.2 LUFS; the
// classic cove −36.9 (5.7 LU under the music; it was −34.5, 3.3 LU), the painted cove −39.7, Contact's recorded
// bed −44.0, Notes' −45.3, Experience −53.2. LEVELS 11: volumes saved at the v10 levels are not read back once.
const DEFAULTS = { time: 'auto', sound: false, music: true, volumes: { master: 0.5, music: 0.6, ambience: 0.7, effects: 0.6 }, quality: 'auto' };
const LEVELS = 11;                                     // the arrival-levels version stored with the volumes
// the phone / list-view page's arrival levels (pre-v10 master; its ambience and effects stay at the v10 values)
const LIST_VOLUMES = { master: 0.8, ambience: 0.8, effects: 0.7 };
export const PHASES = ['golden', 'blue', 'dawn'];      // the cycle's order
export const PHASE_NAME = { dawn: 'Dawn', golden: 'Golden hour', blue: 'Blue hour' };
const LEGACY_TIME = { day: 'golden', night: 'blue' };   // older visits' saved choices (v6 'day', v7 'night')

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const oneOf = (v, list, fallback) => (list.some(([k]) => k === v) ? v : fallback);

function readStored() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null') || {}; } catch { return {}; }
}

/** Clean, complete settings from defaults ← env defaults ← stored values. */
function normalise(base, stored, list = false) {
  const v = { ...DEFAULTS.volumes, ...(base && base.volumes), ...(list ? LIST_VOLUMES : null) };
  if (stored.volumes && (list || stored.levels === LEVELS)) for (const k of Object.keys(v)) if (Number.isFinite(stored.volumes[k])) v[k] = clamp01(stored.volumes[k]);
  return {
    time: oneOf(LEGACY_TIME[stored.time ?? base.time] || (stored.time ?? base.time), TIME_CHOICES, 'auto'),
    sound: typeof stored.sound === 'boolean' ? stored.sound : !!base.sound,
    music: base.music !== false,                       // on at every visit (see DEFAULTS); never read from storage
    volumes: v,
    quality: oneOf(stored.quality ?? base.quality, QUALITY_CHOICES, 'auto'),
  };
}

/** The phase the lighting shows now ('dawn' | 'golden' | 'blue'): env.phase when lighting publishes it,
 *  else from env.tod; golden without either (no lighting: the fallback page). An old 'day' reads as
 *  golden. */
export function currentPhase(env) {
  const p = env && env.phase;
  if (PHASE_NAME[p]) return p;
  if (p === 'day') return 'golden';
  const t = Number(env && env.tod);
  return Number.isFinite(t) && t >= 0.725 ? 'blue' : 'golden';
}

function readMotion() {
  try { const v = localStorage.getItem(MOTION_KEY); return v === 'live' || v === 'still' ? v : null; } catch { return null; }
}

export function createSettingsStore(env) {
  const settings = env.settings || (env.settings = {});
  const list = document.documentElement.classList.contains('no-webgl');   // the phone / list-view page (main.js fallbackMode)
  Object.assign(settings, normalise({ ...DEFAULTS, ...settings }, readStored(), list));
  const listeners = new Set();
  let pending = new Set(), raf = 0;

  // ---- motion (env.motion): saved choice ← OS preference
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const poster = !!(env.flags && env.flags.poster);       // poster captures keep main's default
  function applyMotion(mode, { save = false } = {}) {
    if (save) { try { localStorage.setItem(MOTION_KEY, mode); } catch { /* private mode: not remembered */ } }
    document.documentElement.dataset.motion = mode;     // CSS: Still → 160 ms fades everywhere
    if (env.motion === mode) return;
    const had = env.motion != null;
    env.motion = mode;
    if (had || save) {
      env.emit('motion:changed', { mode });
      listeners.forEach((fn) => { try { fn(settings, ['motion']); } catch (err) { console.error('[ui] settings listener', err); } });
    }
  }
  if (!poster) {
    applyMotion(readMotion() || (reduce.matches ? 'still' : 'live'));
    const follow = () => { if (!readMotion()) applyMotion(reduce.matches ? 'still' : 'live'); };
    if (reduce.addEventListener) reduce.addEventListener('change', follow);
  }

  function persist() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, levels: LEVELS })); } catch { /* private mode: not remembered */ }
  }

  function flush() {
    raf = 0;
    if (!pending.size) return;
    const changed = [...pending];
    pending = new Set();
    persist();
    env.emit('settings:changed', { settings, changed });
    listeners.forEach((fn) => { try { fn(settings, changed); } catch (err) { console.error('[ui] settings listener', err); } });
  }

  function set(patch = {}, { coalesce = false } = {}) {
    if ('time' in patch) {
      const t = oneOf(LEGACY_TIME[patch.time] || patch.time, TIME_CHOICES, settings.time);
      if (t !== settings.time) { settings.time = t; pending.add('time'); }
    }
    if ('sound' in patch && !!patch.sound !== settings.sound) { settings.sound = !!patch.sound; pending.add('sound'); }
    if ('music' in patch && !!patch.music !== settings.music) { settings.music = !!patch.music; pending.add('music'); }
    if (patch.volumes) {
      for (const k of Object.keys(settings.volumes)) {
        if (Number.isFinite(patch.volumes[k]) && clamp01(patch.volumes[k]) !== settings.volumes[k]) { settings.volumes[k] = clamp01(patch.volumes[k]); pending.add('volumes'); }
      }
    }
    if ('quality' in patch) {
      const q = oneOf(patch.quality, QUALITY_CHOICES, settings.quality);
      if (q !== settings.quality) { settings.quality = q; pending.add('quality'); }
    }
    // A slider drag fires many inputs per frame: one event per frame is plenty.
    if (coalesce) { if (!raf) raf = requestAnimationFrame(flush); } else flush();
  }

  return {
    settings, set,
    motion: () => (env.motion === 'still' ? 'still' : 'live'),
    setMotion(mode) { if (mode === 'live' || mode === 'still') applyMotion(mode, { save: true }); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

// ---------------------------------------------------------------- the settings slip
let uid = 0;

/** Arrow keys / Home / End move the choice within a radio group (WAI-ARIA radio pattern). */
function roving(buttons, pick) {
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => pick(b, false));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      let j = null;
      if (d) j = (i + d + buttons.length) % buttons.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = buttons.length - 1;
      if (j == null) return;
      e.preventDefault();
      pick(buttons[j], true);
    });
  });
}

/** Words for a single choice (role=radiogroup): the chosen word in full ink with a hairline under
 *  it, the others quieter. No boxes, no pills. */
function words(labelId, choices, onPick, className = '') {
  const buttons = choices.map(([value, text]) => h('button', { type: 'button', class: 'set-word', role: 'radio', 'aria-checked': 'false', tabindex: '-1', 'data-value': value }, text));
  const group = h('div', { class: `set-words ${className}`.trim(), role: 'radiogroup', 'aria-labelledby': labelId }, buttons);
  roving(buttons, (b, focus) => { if (focus) b.focus(); onPick(b.dataset.value); });
  return {
    group, buttons,
    set(value) {
      buttons.forEach((b) => {
        const on = b.dataset.value === value;
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      if (!buttons.some((b) => b.tabIndex === 0) && buttons[0]) buttons[0].tabIndex = 0;
    },
  };
}

/** The sky-arc time picker (see the header). Each stop is a radio button holding its marker and its
 *  word, so the targets are generous; the drawing itself is decoration (aria-hidden). */
function skyArc(labelId, onPick) {
  // Positions in the 288 × 118 drawing (horizon at y 76), in the cycle's order (the arrow keys follow
  // it): the sun low over the sea on the right (golden hour), the foot of the dark arc under the
  // horizon (blue hour, the moonlit evening), and rising again on the left (dawn). The arc's empty top
  // is the daylight the cove never shows.
  const STOPS = [
    { value: 'golden', x: 244, y: 60, side: 'above' },
    { value: 'blue', x: 144, y: 110, side: 'right' },
    { value: 'dawn', x: 40, y: 60, side: 'above' },
  ];
  const draw = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  draw.setAttribute('class', 'set-arc-draw');
  draw.setAttribute('viewBox', '0 0 288 118');
  draw.setAttribute('aria-hidden', 'true');
  draw.setAttribute('focusable', 'false');
  // constant markup: the horizon, the day arc above it, the dark arc below it
  draw.innerHTML = '<path class="a-hz" d="M8 76 H280"/><path class="a-day" d="M22 76 A122 50 0 0 1 266 76"/><path class="a-dark" d="M40 84 A104 26 0 0 0 248 84"/>';
  const buttons = STOPS.map((st) => h('button', {
    type: 'button', class: `set-stop set-stop--${st.value} is-${st.side}`, role: 'radio', 'aria-checked': 'false', tabindex: '-1', 'data-value': st.value,
    style: { left: `${((st.x / 288) * 100).toFixed(2)}%`, top: `${((st.y / 118) * 100).toFixed(2)}%` },
  }, h('span', { class: 'set-mark', 'aria-hidden': 'true' }), h('span', { class: 'set-stop-word' }, PHASE_NAME[st.value])));
  const group = h('div', { class: 'set-arc', role: 'radiogroup', 'aria-labelledby': labelId }, draw, buttons);
  roving(buttons, (b, focus) => { if (focus) b.focus(); onPick(b.dataset.value); });
  return {
    group,
    /** held: the fixed choice or null (auto: the cycle); live: the phase on screen */
    set(held, live) {
      buttons.forEach((b) => {
        const v = b.dataset.value;
        b.setAttribute('aria-checked', v === held ? 'true' : 'false');
        b.classList.toggle('is-live', v === live);
        b.tabIndex = v === (held || live) ? 0 : -1;
      });
    },
  };
}

export function createSettingsPanel(store, env) {
  const s = store.settings;
  const n = ++uid;
  const ids = { time: `set-time-${n}`, follow: `set-follow-${n}`, motion: `set-motion-${n}`, sound: `set-sound-${n}`, ambient: `set-ambient-${n}`, music: `set-music-${n}`, quality: `set-quality-${n}` };
  const head = (id, text) => h('h3', { class: 'set-h', id }, text);

  // ---- the light: the arc + Auto / Hold this light
  const arc = skyArc(ids.time, (v) => store.set({ time: v }));
  const followLabel = h('span', { class: 'sr-only', id: ids.follow }, 'How the light changes');
  const follow = words(ids.follow, [['auto', 'Auto'], ['hold', 'Hold this light']],
    (v) => store.set({ time: v === 'auto' ? 'auto' : currentPhase(env) }), 'set-follow');
  const timeNote = h('p', { class: 'set-note' });

  // ---- motion
  const motion = words(ids.motion, MOTION_CHOICES, (v) => store.setMotion(v));
  const motionNote = h('p', { class: 'set-note' }, 'A still picture of the cove: nothing moves, and the light holds until you change it.');

  // ---- sound: Ambient Off / On, Music Off / On + four hairline sliders (each quiet while off)
  const sound = words(ids.ambient, [['off', 'Off'], ['on', 'On']], (v) => store.set({ sound: v === 'on' }));
  const music = words(ids.music, [['off', 'Off'], ['on', 'On']], (v) => store.set({ music: v === 'on' }));
  const switchRow = (id, label, w) => h('div', { class: 'set-switch' }, h('span', { class: 'vol-label', id }, label), w.group);
  const sliders = CHANNELS.map(([key, label]) => {
    const id = `vol-${key}-${++uid}`;
    const input = h('input', { id, class: 'range', type: 'range', min: 0, max: 100, step: 1, 'aria-label': `${label} volume` });
    input.addEventListener('input', () => store.set({ volumes: { [key]: input.valueAsNumber / 100 } }, { coalesce: true }));
    return { key, input, row: h('div', { class: 'vol' }, h('label', { class: 'vol-label', for: id }, label), input) };
  });
  const vols = h('div', { class: 'vols' }, sliders.map((x) => x.row));
  const soundNote = h('p', { class: 'set-note', hidden: true }, 'Sound isn’t available in this browser.');

  // ---- graphics
  const quality = words(ids.quality, QUALITY_CHOICES, (v) => store.set({ quality: v }));
  const qualityNote = h('p', { class: 'set-note' });

  const el = h('div', { class: 'set' },
    // v11 (BRIEF_V11 E.2): the painted cove is blue hour only for now: no Light group there (classic keeps it)
    // (v11h: nor in the classic cove — the owner: "only blue hour system as well, i.e. we will not have a time system")
    h('section', { class: 'set-grp', hidden: !!(env && (env.cove === 'painted' || env.cove === 'classic')) }, head(ids.time, 'Light'), arc.group, followLabel, follow.group, timeNote),
    h('section', { class: 'set-grp' }, head(ids.motion, 'Motion'), motion.group, motionNote),
    h('section', { class: 'set-grp', 'aria-labelledby': ids.sound }, head(ids.sound, 'Sound'),
      switchRow(ids.ambient, 'Ambient', sound), switchRow(ids.music, 'Music', music), vols, soundNote),
    // owner 2026-12-03: high quality only (js/main.js ONLY_TIER), so there is nothing to choose: the group is hidden
    h('section', { class: 'set-grp', hidden: true }, head(ids.quality, 'Graphics'), quality.group, qualityNote));

  function syncQuality() {
    const q = env.quality;
    if (!q || !q.tier) { qualityNote.textContent = 'Applies to the 3D view.'; return; }
    // A percentage only when the adaptive controller has gone below the tier's own resolution.
    const lowered = Number.isFinite(env.renderScale) && Number.isFinite(q.renderScale) && env.renderScale < q.renderScale - 0.005;
    const pct = lowered ? `, resolution lowered to ${Math.round(env.renderScale * 100)} % to stay smooth` : '';
    qualityNote.textContent = s.quality === 'auto' ? `Adjusts to this device. Running at ${q.tier}${pct}.` : `Running at ${q.tier}${pct}.`;
  }

  let livePhase = currentPhase(env);
  function syncTime() {
    const held = s.time === 'auto' ? null : s.time;
    arc.set(held, livePhase);
    follow.set(held ? 'hold' : 'auto');
    const text = held ? `Holding ${PHASE_NAME[held].toLowerCase()}.` : `The light changes on its own. Now ${PHASE_NAME[livePhase].toLowerCase()}.`;
    if (timeNote.textContent !== text) timeNote.textContent = text;
  }

  function sync() {
    syncTime();
    const m = store.motion();
    motion.set(m);
    motionNote.hidden = m !== 'still';
    sound.set(s.sound ? 'on' : 'off');
    music.set(s.music ? 'on' : 'off');
    // each slider is quiet while nothing it controls is playing (master: while both are off)
    const quiet = { master: !s.sound && !s.music, music: !s.music, ambience: !s.sound, effects: !s.sound };
    for (const x of sliders) {
      x.row.classList.toggle('is-muted', !!quiet[x.key]);
      const v = s.volumes[x.key];
      if (document.activeElement !== x.input) x.input.value = String(Math.round(v * 100));
      x.input.style.setProperty('--v', String(v));
    }
    quality.set(s.quality);
    syncQuality();
  }
  store.onChange(sync);
  sync();

  return {
    el, sync, syncQuality,
    /** ui.js, a few times a second: the live phase (the filled marker; the note while following). */
    setLivePhase(p) { if (PHASE_NAME[p] && p !== livePhase) { livePhase = p; syncTime(); } },
    setAudioAvailable(ok) {
      sound.buttons.forEach((b) => { b.disabled = !ok; });
      music.buttons.forEach((b) => { b.disabled = !ok; });
      sliders.forEach((x) => { x.input.disabled = !ok; });
      soundNote.hidden = ok;
    },
  };
}
