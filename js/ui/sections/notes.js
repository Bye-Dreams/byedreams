// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/notes.js — Notes over the moonlit canopy (v11, docs/BRIEF_V11.md decision 5).
//  Styles: css/s-notes.css. The scene is the world js/worlds/notes.js (owner reference 38).
//
//  Scene first (router.js §3d of docs/AUDIT_V11.md):
//  #notes — the canopy alone and one quiet prompt laid on the calm meadow ("Read the notes"). The
//    prompt opens the reader on the note read last in this visit, else the first one. Escape, Back,
//    "Back to the cove" and the name go up to the cove; a click on the bare scene does nothing (owner
//    2026-11-22; router.js: no outside-click in a world).
//  #notes/<slug> — THE READER, over the scene: a very dark, slightly translucent reading surface (no
//    blur, no glass, no card: a wash that fades out toward the right so the moon and the sky stay):
//      · left: 'Notes', the search, the tags of the notes themselves as filters, the list (title,
//        subtitle, Draft / date · min read) with the open note marked;
//      · middle, its own scroll: tags, title, subtitle, Draft / date · min read, the summary as a lede,
//        then the note (sections/markdown.js: headings, lists, quotes, code, tables, images, links,
//        KaTeX maths loaded on demand; the order-book figures from diagrams.js), previous / next;
//      · right: 'In this note' — the sections, tracking the scroll (long notes: three headings or more);
//      · a small × (and Escape, Back) closes it to the scene, and so does a click outside its sections (v11z, owner
//        2026-11-23; it used to do nothing); the list and the reading column can be resized by the handles on
//        their right edges (kept in this browser).
//    A deep link opens straight into it. The sidebar and the note scroll independently; a wheel over
//    the surface's empty parts reads the note.
//  Every word of the notes comes from js/content.js (notes); the interface words are content.notesView.
//  Only the notes the visitor may see are listed (content-helpers visibleNotes / isDraft), then the
//  projects as notes (content.projectNotes, derived from content.projects; owner 2026-11-22: "no more
//  project section, that will be just our Notes section"), tagged 'project' (a filter like any tag; their
//  technologies follow the tag in the kicker, are searched, and an existing tag filter (C++) finds them too; they add no filters).
// ─────────────────────────────────────────────────────────────────────────────
import * as S from './shared.js';
import { desktopNotes, isDraft } from '../content-helpers.js';
import { renderNote, typesetMath } from './markdown.js';
import { figure, noteFigures, fitFigures } from './diagrams.js';
import { readingKit, contentOf, ensureCss } from './projects.js';
import { notesView as VIEW_DEFAULT } from '../../content.js';
import { plateToScreen } from '../../worlds/notes-scene.js';

const { h, typeset, fmtDay, reducedMotion, EASE } = S;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// where the prompt lies on the canopy (design px of the 2560×1440 frame, notes-scene.js plateToScreen): the
// calm meadow below the valley, clear of the flowers, the rock and the lupins
const PROMPT_AT = [1420, 1200];
const TOC_MIN = 3;                 // headings a note needs before it gets a table of contents
let lastRead = null;               // the note read last in this visit (the prompt reopens it)

const headerH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
const fold = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[­​⁠﻿]/g, '');

export default function notes(kit, param) {
  const { el, instant } = kit;
  const content = contentOf(kit);
  const R = readingKit(kit);
  const UI = { ...VIEW_DEFAULT, ...(content.notesView || {}) };
  const list = desktopNotes(content).filter((n) => n && n.slug);   // the notes, then the projects as notes
  const bySlug = (slug) => list.find((n) => n.slug === slug) || null;
  const tags = [...new Set(list.flatMap((n) => n.tags || []))];
  const TITLE = ((content.sections || []).find((x) => x.id === 'notes') || {}).title || 'Notes';

  el.style.visibility = 'hidden';    // until the stylesheet is in
  el.classList.add('nt');

  // ------------------------------------------------------------ the prompt (scene)
  const prompt = h('button', { class: 'nt-prompt', type: 'button' },
    h('span', { class: 'nt-prompt-k' }, typeset(TITLE)),
    h('span', { class: 'nt-prompt-t' }, typeset(UI.prompt)),
    h('span', { class: 'nt-prompt-line', 'aria-hidden': 'true' }));
  prompt.addEventListener('click', () => { const n = bySlug(lastRead) || list[0]; if (n) show(n.slug, { push: true }); });
  const promptWrap = h('div', { class: 'nt-prompt-wrap' }, prompt);

  // ------------------------------------------------------------ the reader
  const shade = h('div', { class: 'nt-shade', 'aria-hidden': 'true' });
  const search = h('input', { class: 'nt-search-in', type: 'search', placeholder: UI.search, 'aria-label': UI.search, autocomplete: 'off', spellcheck: 'false' });
  const tagBar = h('div', { class: 'nt-tags', role: 'group', 'aria-label': UI.filter });
  const listEl = h('ol', { class: 'nt-list' });
  const none = h('p', { class: 'nt-none', hidden: '' }, UI.none);
  const count = h('span', { class: 'nt-count' }, String(list.length));
  const side = h('aside', { class: 'nt-side', 'aria-label': TITLE },
    h('h2', { class: 'nt-side-h', tabindex: '-1' }, typeset(TITLE), count),
    h('label', { class: 'nt-search' }, search),
    tags.length > 1 ? tagBar : null,
    h('nav', { class: 'nt-nav sx-scroll', 'aria-label': TITLE }, listEl, none));
  const article = h('article', { class: 'nt-art' });
  const main = h('div', { class: 'nt-main', tabindex: '0' }, article);
  const tocEl = h('nav', { class: 'nt-toc sx-scroll', 'aria-label': UI.toc });
  const close = h('button', { class: 'nt-close', type: 'button', 'aria-label': UI.close, title: UI.close },
    S.s('svg', { viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' },
      S.s('path', { d: 'M5 5 L15 15 M15 5 L5 15', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' })));
  close.addEventListener('click', () => R.up());
  const panel = h('div', { class: 'nt-panel' }, side, main, h('div', { class: 'nt-rail' }, close, tocEl));
  const reader = h('div', { class: 'nt-reader', hidden: '' }, shade, panel);
  el.append(promptWrap, reader);
  R.wheelTo(() => (mode === 'read' ? main : null));
  // (v11z, owner: "smoother") the reading column, the list and the contents glide under the wheel
  R.smooth(main);
  R.smooth(side.querySelector('.nt-nav'));
  R.smooth(tocEl);

  // ------------------------------------------------------------ resizing the reader's sections (v11z)
  // (owner 2026-11-23: "the ability to adjust the sections of the Notes") two handles: on the list's edge (the
  // list's width) and on the note's right edge (the reading column's width). Drag, or focus one and use ← / →
  // (Shift: larger steps); a double click (or Enter) puts that one back. The widths are kept in this browser only
  // (localStorage 'grotto:notes-cols', a convenience: unreadable storage just means the default widths).
  const COLS_KEY = 'grotto:notes-cols';
  const LIM = { side: [200, 460], col: [440, 1200], gap: 40 };
  let cols = {};
  try { cols = JSON.parse(localStorage.getItem(COLS_KEY) || '{}') || {}; } catch { cols = {}; }
  const tocW = () => (panel.lastElementChild ? panel.lastElementChild.getBoundingClientRect().width : 0);
  function applyCols() {
    const sideW = Number.isFinite(cols.side) ? clamp(cols.side, LIM.side[0], LIM.side[1]) : null;
    if (sideW != null) el.style.setProperty('--nt-side', `${Math.round(sideW)}px`); else el.style.removeProperty('--nt-side');
    if (Number.isFinite(cols.col)) {
      const room = innerWidth - side.getBoundingClientRect().width - tocW() - LIM.gap;
      el.style.setProperty('--nt-col', `${Math.round(clamp(cols.col, LIM.col[0], Math.max(LIM.col[0], Math.min(LIM.col[1], room))))}px`);
    } else el.style.removeProperty('--nt-col');
    gripSide.setAttribute('aria-valuenow', String(Math.round(side.getBoundingClientRect().width)));
    gripCol.setAttribute('aria-valuenow', String(Math.round(main.getBoundingClientRect().width)));
  }
  function saveCols() {
    try { if (Object.keys(cols).length) localStorage.setItem(COLS_KEY, JSON.stringify(cols)); else localStorage.removeItem(COLS_KEY); } catch { /* private mode */ }
  }
  function setCol(which, w) {
    cols[which] = Math.round(w);
    applyCols();
    R.moved();
  }
  function resetCol(which) { delete cols[which]; applyCols(); saveCols(); R.moved(); }
  function grip(which, label) {
    const g = h('div', { class: `nt-grip nt-grip--${which}`, role: 'separator', tabindex: '0', 'aria-orientation': 'vertical',
      'aria-label': label, 'aria-valuemin': String(LIM[which][0]), 'aria-valuemax': String(LIM[which][1]) });
    const widthNow = () => (which === 'side' ? side : main).getBoundingClientRect().width;
    g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const x0 = e.clientX, w0 = widthNow(), id = e.pointerId;
      el.classList.add('is-resizing');
      g.classList.add('is-drag');
      // (followed on the window, not by pointer capture: the drag keeps going over the scene and the header)
      let raf = 0, lastX = x0;
      const move = (ev) => {
        if (ev.pointerId !== id) return;
        lastX = ev.clientX;
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; setCol(which, w0 + (lastX - x0)); });
      };
      const up = (ev) => {
        if (ev.pointerId !== id) return;
        removeEventListener('pointermove', move, true);
        removeEventListener('pointerup', up, true);
        removeEventListener('pointercancel', up, true);
        cancelAnimationFrame(raf);
        setCol(which, w0 + (lastX - x0));
        el.classList.remove('is-resizing');
        g.classList.remove('is-drag');
        saveCols();
        resizeAt = performance.now();
      };
      addEventListener('pointermove', move, true);
      addEventListener('pointerup', up, true);
      addEventListener('pointercancel', up, true);
    });
    g.addEventListener('dblclick', () => resetCol(which));
    g.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 64 : 16;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setCol(which, widthNow() + (e.key === 'ArrowRight' ? step : -step)); saveCols(); }
      else if (e.key === 'Enter') { e.preventDefault(); resetCol(which); }
    });
    return g;
  }
  const gripSide = grip('side', UI.resizeList || 'Resize the list');
  const gripCol = grip('col', UI.resizeNote || 'Resize the note');
  side.append(gripSide);
  panel.lastElementChild.prepend(gripCol);
  let resizeAt = -1e9;                // (a drag that ends outside the reader is not a click outside it)
  kit.onLayout(() => { if (mode === 'read') applyCols(); });

  // ------------------------------------------------------------ a click outside the reader's sections closes it (v11z)
  // (owner 2026-11-23: "we should be able to click out of Notes by clicking outside of its sections") a plain
  // click (pressed and released outside the list, the note and the contents, hardly moved, no text being
  // selected) on the scene beside the reader goes up to the scene, as × / Esc do. The header, popovers, "Back to
  // the cove" and the cloud cursor's own layers keep their clicks.
  let downOut = null;
  const outside = (t) => t instanceof Element && !panel.contains(t)
    && !t.closest('#site-header, #ui-popovers, .pop, [role="dialog"], [role="menu"], .world-back, #loader, #listview, .skip-link');
  kit.listen(window, 'pointerdown', (e) => {
    downOut = mode === 'read' && e.button === 0 && outside(e.target) ? { x: e.clientX, y: e.clientY } : null;
  }, { capture: true, passive: true });
  kit.listen(window, 'click', (e) => {
    const d = downOut;
    downOut = null;
    if (!d || mode !== 'read' || e.button !== 0 || !outside(e.target)) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - resizeAt < 300) return;
    const sel = getSelection && getSelection();
    if (sel && !sel.isCollapsed && String(sel).trim()) return;
    R.up();
  }, { capture: true });

  let mode = null;                   // 'scene' | 'read'
  let current = null;
  let ready = false;
  let tag = null;                    // the tag filter (null = all)
  let query = '';
  let offReg = null;
  let stopFit = null, spy = null, raf = 0;
  kit.cleanup(() => { if (stopFit) stopFit(); if (offReg) offReg(); cancelAnimationFrame(raf); });

  // ------------------------------------------------------------ pieces
  const metaLine = (n, cls) => {
    const rest = [n.year || null, n.minutes ? `${n.minutes} ${UI.minRead}` : null].filter(Boolean).join(' · ');   // (a project note: its year)
    return h('p', { class: cls },
      isDraft(n) ? h('i', { class: 'nt-draft' }, UI.draft) : (n.date ? h('time', { datetime: n.date }, fmtDay(n.date)) : null),
      rest ? h('span', null, rest) : null);
  };
  const go = (slug) => (e) => {
    if (e && (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
    if (e) e.preventDefault();
    show(slug, { push: true });
  };

  // ------------------------------------------------------------ the sidebar: filters + list
  function buildTags() {
    if (tags.length < 2) return;
    const mk = (label, value) => {
      const b = h('button', { class: 'nt-tag', type: 'button', 'aria-pressed': String(tag === value) }, typeset(label));
      b.addEventListener('click', () => { tag = tag === value ? null : value; buildTags(); filter(); });
      return b;
    };
    tagBar.replaceChildren(mk(UI.all, null), ...tags.map((t) => mk(t, t)));
  }
  function matches(n) {
    if (tag && !(n.tags || []).includes(tag) && !(n.tech || []).includes(tag)) return false;   // (a tag filter also finds projects built with it)
    if (!query) return true;
    const hay = fold([n.title, n.subtitle, n.summary, (n.tags || []).join(' '), (n.tech || []).join(' '), n.year, n.body].join(' '));
    return fold(query).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
  }
  function buildList() {
    listEl.replaceChildren(...list.map((n) => h('li', { dataset: { slug: n.slug } },
      h('a', { class: 'nt-item', href: `#notes/${encodeURIComponent(n.slug)}`, onclick: go(n.slug) },
        h('span', { class: 'nt-item-t' }, typeset(n.title)),
        n.subtitle ? h('span', { class: 'nt-item-s' }, typeset(n.subtitle)) : null,
        metaLine(n, 'nt-item-m')))));
    filter();
    mark();
  }
  function filter() {
    let shown = 0;
    for (const li of listEl.children) {
      const ok = matches(bySlug(li.dataset.slug));
      li.hidden = !ok;
      if (ok) shown++;
    }
    none.hidden = shown > 0;
    count.textContent = shown === list.length ? String(list.length) : `${shown} / ${list.length}`;   // r1: follows the filters
  }
  function mark() {
    for (const li of listEl.children) {
      const a = li.firstElementChild, on = li.dataset.slug === current;
      a.classList.toggle('is-on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }
  search.addEventListener('input', () => { query = search.value.trim(); filter(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; query = ''; filter(); } });

  // ------------------------------------------------------------ the note
  function buildNote(n) {
    const { html, needsMath } = renderNote(n.body || '');
    const body = h('div', { class: 'nt-body', html });
    for (const f of noteFigures(n.slug)) {
      const hd = [...body.querySelectorAll('h2, h3, h4')].find((x) => x.textContent.trim().toLowerCase() === String(f.after).toLowerCase());
      const fig = figure(f.name);
      if (!hd || !fig) continue;
      const at = hd.nextElementSibling && hd.nextElementSibling.tagName === 'P' ? hd.nextElementSibling : hd;
      at.after(h('figure', { class: 'nt-fig' }, h('div', { class: 'nt-fig-art', html: fig.svg }), fig.caption ? h('figcaption', null, typeset(fig.caption)) : null));
    }
    for (const a of body.querySelectorAll('a[href^="http"]')) a.classList.add('nt-ext');
    if (needsMath) typesetMath(body);
    if (stopFit) stopFit();
    stopFit = fitFigures(body);
    const i = list.indexOf(n);
    const prev = i > 0 ? list[i - 1] : null, next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
    const pn = (x, label, cls) => (x ? h('a', { class: `nt-pn-a ${cls}`, href: `#notes/${encodeURIComponent(x.slug)}`, onclick: go(x.slug) },
      h('span', { class: 'nt-pn-k' }, label), h('span', { class: 'nt-pn-t' }, typeset(x.title))) : h('span'));
    const title = h('h1', { class: 'nt-title', id: `nt-t-${n.slug}`, tabindex: '-1' }, typeset(n.title));
    article.replaceChildren(
      h('header', { class: 'nt-head' },
        [...(n.tags || []), ...(n.tech || [])].length ? h('p', { class: 'nt-kicker' }, [...(n.tags || []), ...(n.tech || [])].join(' · ')) : null,
        title,
        n.subtitle ? h('p', { class: 'nt-sub' }, typeset(n.subtitle)) : null,
        metaLine(n, 'nt-meta'),
        n.summary ? h('p', { class: 'nt-lede' }, typeset(n.summary)) : null),
      body,
      (prev || next) ? h('nav', { class: 'nt-pn', 'aria-label': 'More notes' }, pn(prev, UI.prev, 'nt-pn--prev'), pn(next, UI.next, 'nt-pn--next')) : null);
    main.setAttribute('aria-labelledby', title.id);
    main.scrollTop = 0;
    // the table of contents, tracking the scroll
    const heads = [...body.querySelectorAll('h2, h3')];
    if (heads.length >= TOC_MIN) {
      tocEl.hidden = false;
      const links = heads.map((hd) => {
        const a = h('a', { class: `nt-toc-a${hd.tagName === 'H3' ? ' nt-toc-a--sub' : ''}`, href: `#notes/${encodeURIComponent(n.slug)}`, dataset: { to: hd.id } }, hd.textContent);
        a.addEventListener('click', (e) => {
          e.preventDefault();
          main.scrollTo({ top: Math.max(0, hd.offsetTop - (parseFloat(getComputedStyle(main).paddingTop) || 80) - 4), behavior: reducedMotion() ? 'auto' : 'smooth' });
        });
        return a;
      });
      tocEl.replaceChildren(h('p', { class: 'nt-toc-h' }, UI.toc), h('div', { class: 'nt-toc-list' }, links));
      const sync = () => {
        raf = 0;
        if (!main.isConnected) return;
        const st = main.scrollTop;
        let on = null;
        for (const hd of heads) if (hd.offsetTop - st <= main.clientHeight * 0.4) on = hd.id;
        if (st + main.clientHeight >= main.scrollHeight - 4 && heads.length) on = on || heads[0].id;
        for (const a of links) {
          const cur = a.dataset.to === on;
          a.classList.toggle('is-on', cur);
          if (cur) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
        }
      };
      if (spy) main.removeEventListener('scroll', spy);
      spy = () => { if (!raf) raf = requestAnimationFrame(sync); };
      main.addEventListener('scroll', spy, { passive: true });
      requestAnimationFrame(sync);
    } else { tocEl.hidden = true; tocEl.replaceChildren(); }
  }

  // ------------------------------------------------------------ placing the prompt on the meadow
  function place() {
    const p = plateToScreen(PROMPT_AT[0], PROMPT_AT[1]);
    promptWrap.style.left = `${Math.round(clamp(p.x, 24, innerWidth - 300))}px`;
    promptWrap.style.top = `${Math.round(clamp(p.y, headerH() + 40, innerHeight - 120))}px`;
    R.moved();
  }
  kit.onLayout(() => { if (ready) place(); });

  // ------------------------------------------------------------ levels
  function register(node, pad) {
    if (offReg) offReg();
    offReg = S.registerContent(node, { pad });
  }
  function report() {
    if (mode === 'read') kit.setCoverage(0.84, { surface: 'sheet' });
    else kit.setCoverage(0.06, { surface: 'scene' });
  }
  function setMode(next, n, { animate = true } = {}) {
    const was = mode;
    mode = next;
    el.dataset.mode = next;
    if (next === 'read') {
      current = n.slug;
      lastRead = n.slug;
      buildNote(n);
      mark();
      reader.hidden = false;
      applyCols();
      register(panel, 0);
      if (was !== 'read') {
        promptWrap.hidden = true;
        if (animate && ready) openAnim();
      } else if (animate && ready && article.animate && !reducedMotion()) {
        article.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
      }
    } else {
      current = null;
      const showPrompt = () => {
        reader.hidden = true;
        promptWrap.hidden = false;
        register(prompt, 14);
        place();
        if (animate && ready) fadeIn(promptWrap, 0, 420);
      };
      if (was === 'read' && animate && ready && !reducedMotion() && reader.animate) {
        const a = reader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
        const done = () => { try { a.cancel(); } catch { /* gone */ } if (mode === 'scene') showPrompt(); };
        a.finished.then(done, done);
      } else showPrompt();
    }
    report();
  }
  function fadeIn(node, delay, dur) {
    if (!node.animate) return;
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reducedMotion() ? 160 : dur, delay: reducedMotion() ? 0 : delay, easing: EASE, fill: 'backwards' });
  }
  function openAnim() {
    if (!reader.animate) return;
    if (reducedMotion()) { fadeIn(reader, 0, 160); return; }
    shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 460, easing: EASE, fill: 'backwards' });
    side.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 90, easing: EASE, fill: 'backwards' });
    main.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 160, easing: EASE, fill: 'backwards' });
    panel.lastElementChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, delay: 260, easing: EASE, fill: 'backwards' });
  }
  /** a note's slug, or null for the scene. `push` writes history (a choice made here); the router's own
   *  moves (Back, Esc, a deep link) arrive through setParam() without it. */
  function show(slug, { push = false } = {}) {
    const n = slug ? bySlug(slug) : null;
    if (push) kit.route(n ? n.slug : null, { replace: !!(n && mode === 'read') });
    const next = n ? 'read' : 'scene';
    if (next === mode && (!n || n.slug === current)) return;
    setMode(next, n);
    focusLevel();
  }
  function focusLevel() {
    requestAnimationFrame(() => {
      if (mode === 'read') { const t = article.querySelector('.nt-title'); if (t) t.focus({ preventScroll: true }); }
      else if (!promptWrap.hidden) prompt.focus({ preventScroll: true });
    });
  }

  // ------------------------------------------------------------ start
  buildTags();
  buildList();
  setMode(param && bySlug(param) ? 'read' : 'scene', param ? bySlug(param) : null, { animate: false });
  function start() {
    ready = true;
    el.style.visibility = '';
    place();
    if (instant) return;
    if (mode === 'read') readIn();
    else promptIn();
  }
  /** (2026-12-03, owner: "the interface should only open AFTER our transition is done") a note opened with the
   *  section (Overview's More…, a note's row, a deep link): the reader waits under the leaves until they have
   *  fully parted (js/worlds/notes.js 'notes:leaves' → null), then opens */
  function readIn() {
    if (!document.documentElement.dataset.notesLeaves) { openAnim(); return; }
    reader.style.opacity = '0';
    let done = false;
    const go = () => { if (done) return; done = true; removeEventListener('notes:leaves', on); clearTimeout(guard); reader.style.opacity = ''; if (mode === 'read') openAnim(); };
    const on = (e) => { const d = e.detail || {}; if (!d.state) go(); };
    addEventListener('notes:leaves', on);
    const guard = setTimeout(go, 6000);                        // never left hidden
  }
  /** fix round 2: the prompt comes in as the leaves part, never over them: while they are closed (a first visit
   *  loads beneath them) it waits for the reveal (js/worlds/notes.js 'notes:leaves'), then fades in once the
   *  view is mostly open (~60 % of the reveal) */
  function promptIn() {
    const st = document.documentElement.dataset.notesLeaves;
    if (st !== 'closed') { fadeIn(promptWrap, st === 'parting' ? 1100 : (kit.enterDelay ? 1400 : 1500), 900); return; }
    promptWrap.style.opacity = '0';
    let done = false;
    const go = (delay) => { if (done) return; done = true; removeEventListener('notes:leaves', on); clearTimeout(guard); promptWrap.style.opacity = ''; fadeIn(promptWrap, delay, 900); };
    const on = (e) => { const d = e.detail || {}; if (d.state !== 'closed') go(d.state === 'parting' ? Math.round((d.ms || 1750) * 0.6) : 0); };
    addEventListener('notes:leaves', on);
    const guard = setTimeout(() => go(0), 12000);              // never left hidden
  }
  ensureCss(['s-notes'], start);

  return {
    coverage: param ? 0.84 : 0.06,
    surface: param ? 'sheet' : 'scene',
    setParam(p) { show(p || null); },
    onKey(e) {
      // '/' focuses the search while reading (as many readers do); Escape is the shell's (one level up)
      if (mode === 'read' && e.key === '/' && document.activeElement !== search && !/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) { search.focus(); return true; }
      return false;
    },
    back() { if (mode !== 'read') return false; R.up(); return true; },
  };
}
