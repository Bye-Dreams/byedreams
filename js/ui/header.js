// ─────────────────────────────────────────────────────────────────────────────
//  ui-system · header.js — the header band (#site-header, ART_BIBLE zone H). Restrained:
//  only "Jester Yang", the navigation, Résumé, Overview and four instruments.
//
//  Left: "Jester Yang" (static in index.html so it paints with the loader; it is
//  also the way home). Right, in one quiet line of text: the sections, then
//  Résumé and Overview (the whole portfolio on one page), then four small
//  instruments — the light (phase), sound, music, settings. No pills, no badges, no numbering;
//  sentence case; the active section is underlined (a hairline in its own ink). Clicking the
//  active section closes its open layer (ui.js → router.up()); in a world's bare scene it does
//  nothing (owner 2026-11-22: only the name, Esc and 'Back to the cove' go home from a world).
//  Below ~1180 px the section links fold into a "Sections" menu. A section with
//  nothing to show (content-helpers onDesktop(), e.g. Notes without a visible note) or one the
//  desktop folds into another (Projects, read in Notes since 2026-11-22) is left out.
//
//  createHeader(el, { content, store, panel, resumes, onSection(id), onHome(), onOverview() }) →
//    { setCurrent(id|null), setPhase(phase), inkTargets() → [{ key, kind, el }] (the name, every
//      navigation link, every instrument: what the backdrop probe measures), setInk(el, 'light'|'dark'),
//      closePopovers() → bool, settingsPopover, dispose() }
//  Instruments: the time button shows the phase on screen and steps Golden hour → Blue hour →
//  Dawn (a fixed choice, store.set({time})); "Auto" (the cycle: "The light changes on its own.")
//  lives in the settings slip.
//  Sound (the cove's ambience): store.set({sound}). Music (the owner's track, on at every visit; this
//  click or the settings slip turns it off for the visit): store.set({music}). Both are toggle buttons
//  (aria-pressed) with the same look; their volumes live in the settings slip.
//  Each icon names itself in a small caption under it on hover / keyboard focus (after 350 ms)
//  and confirms a click with the new state.
//  Ink: each word / icon has its own (data-ink on the element): light ink (+ the soft dark pool of
//  #site-header::before) or dark ink with a light per-glyph halo — chosen by ui.js from what the frame
//  shows right under that element (js/ui/backdrop.js), so a link over sky and its neighbour over
//  dark vines can each stay legible.
//  Immersive (html[data-immersive="1"], set by the painting viewer): the header dims to 40 % and
//  comes back while the pointer is near the top of the window or focus is inside the header.
// ─────────────────────────────────────────────────────────────────────────────
import { h } from './dom.js';
import { icon } from './icons.js';
import { createPopover, closeAllPopovers } from './popover.js';
import { onDesktop } from './content-helpers.js';
import { PHASES, PHASE_NAME } from './settings.js';
const TIP_DELAY = 350;           // ms before an icon names itself on hover / focus
const TIP_FLASH = 1600;          // ms a click confirmation stays
const PEEK_MS = 2600;            // immersive: how long the navigation stays after the pointer leaves the top

export function createHeader(el, { content, store, panel, resumes, onSection, onHome, onOverview }) {
  const sections = (content.sections || []).filter((sec) => onDesktop(content, sec.id));   // (Projects is read in Notes on the desktop since 2026-11-22)
  const s = store.settings;
  const html = document.documentElement;
  const cleanup = [];
  const listen = (t, type, fn, o) => { t.addEventListener(type, fn, o); cleanup.push(() => t.removeEventListener(type, fn, o)); };

  // ---- name (static markup) → home
  const name = el.querySelector('.site-name') || el.appendChild(h('a', { class: 'site-name', href: './' }, (content.site && content.site.name) || ''));
  listen(name, 'click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    onHome();
  });

  // ---- sections
  const links = sections.map((sec) => {
    const a = h('a', { class: 'nav-link', href: `#${sec.id}`, 'data-id': sec.id }, sec.title);
    a.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;   // new tab = a deep link
      e.preventDefault();
      onSection(sec.id);
    });
    return a;
  });
  const sectionList = h('ul', { class: 'nav-sections', role: 'list' }, links.map((a) => h('li', null, a)));

  // Narrow desktops: the same links in a menu.
  const moreBtn = h('button', { type: 'button', class: 'nav-link nav-more' }, 'Sections');
  const menuLinks = sections.map((sec) => {
    const a = h('a', { class: 'menu-item', href: `#${sec.id}`, 'data-id': sec.id }, sec.title);
    a.addEventListener('click', (e) => { e.preventDefault(); morePop.close(); onSection(sec.id); });
    return a;
  });
  const morePop = createPopover({ anchor: moreBtn, label: 'Sections', kind: 'menu', className: 'pop--menu', content: h('ul', { class: 'menu-list', role: 'list' }, menuLinks.map((a) => h('li', null, a))) });

  // ---- documents: Résumé (one PDF = a link; several = a small menu) and Overview
  let resumeCtl = null;
  if (resumes.length === 1) {
    resumeCtl = h('a', { class: 'nav-link', href: resumes[0].href, target: '_blank', rel: 'noopener', 'aria-label': 'Resume' }, 'Resume');   // owner Part Q: "no accents on the e"
  } else if (resumes.length > 1) {
    resumeCtl = h('button', { type: 'button', class: 'nav-link' }, 'Résumé');
    createPopover({
      anchor: resumeCtl, label: 'Résumé', kind: 'menu', className: 'pop--menu',
      content: h('ul', { class: 'menu-list', role: 'list' }, resumes.map((r) => h('li', null,
        h('a', { class: 'menu-item', href: r.href, target: '_blank', rel: 'noopener', 'aria-label': `${r.label} (PDF, opens in a new tab)` },
          r.short, h('span', { class: 'menu-meta' }, 'PDF'))))),
    });
  }
  // A real link (?list=1 is the page version's address) so a new tab / a copied link works too.
  const indexBtn = h('a', { class: 'nav-link', href: '?list=1', 'aria-label': 'Overview: the whole portfolio on one page' }, 'Overview');
  indexBtn.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOverview();
  });
  const docs = h('ul', { class: 'nav-docs', role: 'list' }, resumeCtl ? h('li', null, resumeCtl) : null, h('li', null, indexBtn));

  // ---- instruments
  const timeBtn = h('button', { type: 'button', class: 'nav-icon nav-time' }, icon('golden'));
  const soundBtn = h('button', { type: 'button', class: 'nav-icon nav-sound', 'aria-pressed': 'false', 'aria-label': 'Ambient sound' }, icon('soundOff'));
  const musicBtn = h('button', { type: 'button', class: 'nav-icon nav-music', 'aria-pressed': 'false', 'aria-label': 'Music' }, icon('musicOff'));
  const settingsBtn = h('button', { type: 'button', class: 'nav-icon nav-settings', 'aria-label': 'Settings', 'data-ui': 'settings' }, icon('settings'));
  const settingsPopover = createPopover({ anchor: settingsBtn, label: 'Settings', content: panel.el, className: 'pop--settings' });
  // (2026-12-03, owner: "remove the golden hour, blue hour icon thing, why is it there right now?": the home is one
  // light now, the blue hour; the button is kept off the bar, the settings still hold the time)
  const tools = h('div', { class: 'nav-tools' }, soundBtn, musicBtn, settingsBtn);

  // ---- captions under the instruments (aria-hidden: the buttons carry their own labels)
  const tip = h('span', { class: 'nav-tip', 'aria-hidden': 'true' });
  (document.getElementById('ui-root') || document.body).append(tip);
  let tipTimer = 0, tipFor = null;
  const caption = (btn) => (btn === timeBtn ? `Light: ${PHASE_NAME[shownPhase].toLowerCase()}`
    : btn === soundBtn ? (s.sound ? 'Sound on' : 'Sound off')
    : btn === musicBtn ? (s.music ? 'Music on' : 'Music off') : 'Settings');
  function placeTip(anchor, text) {
    return;   // (owner 2026-11-22: no 'Sound on' / 'Music on' / 'Settings' text by the icons; their aria-labels stay)
    const r = anchor.getBoundingClientRect();
    tip.textContent = text;
    tip.dataset.ink = anchor.dataset.ink || 'light';
    tip.style.top = `${Math.round(r.bottom + 4)}px`;
    tip.style.left = `${Math.round(r.left + r.width / 2)}px`;
    // keep the caption inside the viewport
    const w = tip.offsetWidth;
    const cx = Math.min(innerWidth - 12 - w / 2, Math.max(12 + w / 2, r.left + r.width / 2));
    tip.style.left = `${Math.round(cx)}px`;
    tip.classList.add('is-on');
    tipFor = anchor;
  }
  function hideTip(anchor) {
    if (anchor && tipFor !== anchor) return;
    clearTimeout(tipTimer);
    tip.classList.remove('is-on');
    tipFor = null;
  }
  /** After a click: the new state, briefly. */
  function flashTip(anchor, text) {
    clearTimeout(tipTimer);
    placeTip(anchor, text);
    tipTimer = setTimeout(() => hideTip(anchor), TIP_FLASH);
  }
  for (const btn of [timeBtn, soundBtn, musicBtn, settingsBtn]) {
    const later = () => { clearTimeout(tipTimer); tipTimer = setTimeout(() => { if (btn.getAttribute('aria-expanded') !== 'true') placeTip(btn, caption(btn)); }, TIP_DELAY); };
    btn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') later(); });
    btn.addEventListener('pointerleave', () => hideTip(btn));
    btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) later(); });
    btn.addEventListener('blur', () => hideTip(btn));
  }
  settingsBtn.addEventListener('click', () => hideTip(settingsBtn));

  let shownPhase = 'golden';
  timeBtn.addEventListener('click', () => {
    const next = PHASES[(PHASES.indexOf(shownPhase) + 1) % PHASES.length];
    store.set({ time: next });
    setPhase(next);
    flashTip(timeBtn, PHASE_NAME[next]);
  });
  soundBtn.addEventListener('click', () => {
    store.set({ sound: !s.sound });
    flashTip(soundBtn, s.sound ? 'Sound on' : 'Sound off');
  });
  musicBtn.addEventListener('click', () => {
    store.set({ music: !s.music });
    flashTip(musicBtn, s.music ? 'Music on' : 'Music off');
  });

  function setPhase(phase) {
    if (phase === 'day') phase = 'golden';
    if (!PHASE_NAME[phase] || (phase === shownPhase && timeBtn.dataset.phase)) return;
    shownPhase = phase;
    timeBtn.dataset.phase = phase;
    timeBtn.replaceChildren(icon(phase));
    const next = PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length];
    timeBtn.setAttribute('aria-label', `Light: ${PHASE_NAME[phase].toLowerCase()}${s.time === 'auto' ? ', changing on its own' : ''}. Change to ${PHASE_NAME[next].toLowerCase()}`);
  }

  function syncSound() {
    soundBtn.setAttribute('aria-pressed', s.sound ? 'true' : 'false');
    soundBtn.replaceChildren(icon(s.sound ? 'soundOn' : 'soundOff'));
  }
  function syncMusic() {
    musicBtn.setAttribute('aria-pressed', s.music ? 'true' : 'false');
    musicBtn.replaceChildren(icon(s.music ? 'musicOn' : 'musicOff'));
  }
  const offStore = store.onChange((_, changed) => {
    if (changed.includes('sound')) syncSound();
    if (changed.includes('music')) syncMusic();
    if (changed.includes('time')) { timeBtn.dataset.phase = ''; setPhase(shownPhase); }
  });
  cleanup.push(() => { if (typeof offStore === 'function') offStore(); });
  syncSound();
  syncMusic();
  setPhase('golden');

  const nav = h('nav', { class: 'site-nav', 'aria-label': 'Site' }, sectionList, moreBtn, docs, tools);
  el.append(nav);

  // ---- immersive (the painting viewer): dimmed; full again near the top or with focus
  let peekTimer = 0;
  function peek() {
    el.classList.add('is-peek');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => el.classList.remove('is-peek'), PEEK_MS);
  }
  listen(window, 'pointermove', (e) => {
    if (html.dataset.immersive !== '1') return;
    if (e.clientY <= Math.max(96, el.offsetHeight + 36)) peek();
  }, { passive: true });

  // ---- what the backdrop probe measures (the element's own box; hidden ones report nothing)
  const targets = [
    { key: 'name', kind: 'name', el: name },
    ...links.map((a) => ({ key: `nav:${a.dataset.id}`, kind: 'nav', el: a })),
    { key: 'nav:more', kind: 'nav', el: moreBtn },
    resumeCtl ? { key: 'nav:resume', kind: 'nav', el: resumeCtl } : null,
    { key: 'nav:overview', kind: 'nav', el: indexBtn },
    { key: 'tool:sound', kind: 'tool', el: soundBtn },
    { key: 'tool:music', kind: 'tool', el: musicBtn },
    { key: 'tool:settings', kind: 'tool', el: settingsBtn },
  ].filter(Boolean);

  return {
    settingsPopover,
    setPhase,
    setCurrent(id) {
      for (const a of [...links, ...menuLinks]) {
        if (a.dataset.id === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      }
    },
    inkTargets: () => targets,
    setInk(target, ink) {
      if (target.dataset.ink === ink) return;
      target.dataset.ink = ink;
      if (tipFor === target) tip.dataset.ink = ink;
    },
    closePopovers: (opts) => closeAllPopovers(opts),
    dispose() {
      clearTimeout(tipTimer); clearTimeout(peekTimer);
      cleanup.forEach((fn) => fn());
      tip.remove(); nav.remove();
    },
  };
}
