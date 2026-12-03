// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/contact.js — Contact: a message written across the sky (v11,
//  docs/BRIEF_V11.md decision 3; owner reference 34). The world: js/worlds/contact.js; the composition
//  both read: js/worlds/contact-layout.js; styles: css/s-contact.css.
//
//  SCENE FIRST (router.js STATES contact: ['write']):
//    #contact         the hill and its clouds alone, and one quiet prompt in the cloud's body: the kicker's
//                     words ("Get in touch", content.contact.kicker) with a breathing hairline. Clicking it
//                     (or Enter / Space on it) routes to #contact/write.
//    #contact/write   the words are WRITTEN across the calm body of the cumulus, where 34 writes them: the
//                     large italic word, the kicker under it, the handles, a vertical hairline, the
//                     underline form, Send →, and a small × at the top right. Each line is drawn on from
//                     left to right with a soft ink edge, one after another. The ×, Esc, Back or the active
//                     nav link goes one level up (kit.up()): the words fade and the landscape is
//                     uninterrupted again (the prompt returns). A click outside the words does nothing
//                     (owner 2026-11-22; router.js: no outside-click in a world).
//  Cream ink straight on the cloud's lilac-grey body, never on a card or panel. The block's rectangle is
//  still written to contact-layout.js `ink` (and the prompt's to `inkPrompt`), but since v11h the world no
//  longer deepens or calms the cloud under them (the owner: no shadow behind the form); the ink's own close
//  text shadow (css/s-contact.css --ct-ts) keeps it legible.
//
//  Left: the large italic word, the kicker with a hairline, and the handles (a small line icon and the
//  handle each): the address (the one mailto link) with Copy, LinkedIn, GitHub, Instagram
//  (content.contact.handles picks the channels, in order; a channel without an href is not shown).
//  External links open in a new tab, rel=noopener. Right: the form: Name, Email, Message as underline
//  fields (visible labels that rise when the field is used), a hidden honeypot, and a spaced-caps Send →.
//
//  The form (static site, no server): required fields and email validation (reported in place, focus
//  moved to the first wrong field). Honeypot filled → it pretends to send and does nothing. Then:
//    content.contact.form.endpoint set → fetch POST there (JSON, Accept: application/json — Formspree
//      and Web3Forms both take it; form.extra adds fields such as Web3Forms' access_key), a calm 'Sending…'
//      then 'Sent.' (the form clears) or 'didn't send' in place (the text is kept); nothing is sent elsewhere.
//    endpoint empty (the default) → Send opens the visitor's email app (mailto: the form's `to`, the
//      subject and body prefilled from the fields, URL-encoded) and says 'Opening your email app…'.
//  What the visitor typed is kept in memory across visits until sent (never stored on disk).
//
//  Keyboard: Back link → the prompt (closed) | the address → Copy → LinkedIn → GitHub → Instagram → Name →
//  Email → Message → Send → × (open). Opening moves focus to the heading; closing returns it to the prompt.
//  Esc inside a field leaves the field first (a second Esc goes up, as everywhere).
//  Fallbacks: no Contact world (failed, WebGL lost, the moment before it is up): the same scene-first view
//  over the world's still (assets/poster/contact.jpg); narrow windows: one scrolling column.
//  All words come from content.contact (kicker, name, channels, handles, form); nothing else is written
//  here but plain UI labels' defaults.
import { h, s, copyText, reducedMotion, narrowView, contentMoved } from './shared.js';
import { ink, inkPrompt, frameOf, WORDS } from '../../worlds/contact-layout.js';

const COPY_MS = 2200;
// the write-on (see writeOn): line duration, the title's, the hairline's, the stagger, when the × is written,
// the most one frame may advance it (ms), and the stroke's easing, cubic-bezier(.35, .12, .3, 1)
const WRITE = { lineMs: 1150, titleMs: 1500, ruleMs: 1100, gap: 120, closeAt: 1900, maxStep: 34, ease: bezier(0.35, 0.12, 0.3, 1) };
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t = Math.min(1, Math.max(0, t - (X(t) - x) / d)); }
    return Y(t);
  };
}
const CLOSE_MS = 420;
const draft = { name: '', email: '', message: '' };     // kept across visits (memory only)

// Small line icons on a 20-unit grid (stroke = currentColor)
const GH = [['path', { d: 'M7.6 16.6 C7.6 15.4 7.5 14.8 8.1 14.1 C5.6 13.8 4.3 12.6 4.3 10 C4.3 9 4.7 8.1 5.3 7.5 C5.1 6.8 5.1 5.9 5.5 5.1 C6.3 5.1 7.1 5.5 7.8 6.1 C9.2 5.7 10.8 5.7 12.2 6.1 C12.9 5.5 13.7 5.1 14.5 5.1 C14.9 5.9 14.9 6.8 14.7 7.5 C15.3 8.1 15.7 9 15.7 10 C15.7 12.6 14.4 13.8 11.9 14.1 C12.5 14.8 12.4 15.4 12.4 16.6' }], ['path', { d: 'M7.6 15.2 C5.8 15.6 5.4 14.4 4.6 14' }]];
const GLYPHS = {
  email: [['path', { d: 'M3 5.5 H17 V14.5 H3 Z' }], ['path', { d: 'M3.4 6 L10 11 L16.6 6' }]],
  linkedin: [['rect', { x: 3, y: 3, width: 14, height: 14, rx: 2.5 }], ['path', { d: 'M6.6 9 V14' }], ['path', { d: 'M6.6 6.2 V6.3' }], ['path', { d: 'M9.6 14 V9 M9.6 11 C9.6 9.6 10.6 8.8 11.8 8.8 C13 8.8 13.6 9.6 13.6 11 V14' }]],
  // (the cat's outline is drawn a size up so it carries the same weight as the boxed icons beside it)
  github: GH.map(([tag, attrs]) => [tag, { ...attrs, transform: 'translate(10 10.4) scale(1.22) translate(-10 -10.9)' }]),
  instagram: [['rect', { x: 3.2, y: 3.2, width: 13.6, height: 13.6, rx: 4 }], ['circle', { cx: 10, cy: 10, r: 3.1 }], ['path', { d: 'M14 6 V6.1' }]],
  close: [['path', { d: 'M4.5 4.5 L15.5 15.5 M15.5 4.5 L4.5 15.5' }]],
};
function glyph(id, cls = 'ct-glyph', size = 18) {
  const parts = GLYPHS[id] || GLYPHS.email;
  return s('svg', { class: cls, viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', focusable: 'false' },
    parts.map(([tag, attrs]) => s(tag, { ...attrs, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.15, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' })));
}
const external = (href) => /^https?:/i.test(href || '');
const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : ''));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function contact(kit, param) {
  const { el, env } = kit;
  const data = kit.data || {};
  const C = data.contact || {};
  const links = (data.site && data.site.links) || {};
  const F = C.form || {};
  const L = { name: 'Name', email: 'Email', message: 'Message', send: 'Send', copy: 'Copy', copied: 'Copied', selected: 'Selected', form: 'Contact form', close: 'Close', ...(F.labels || {}) };
  const ST = F.states || {};
  const to = F.to || links.email || '';
  const promptWords = C.prompt || C.kicker || 'Get in touch';

  // ------------------------------------------------------------ left: the word, the kicker, the handles
  const channels = (C.channels || []).filter((c) => c && c.href);
  const byId = (id) => channels.find((c) => (c.id || String(c.label || '').toLowerCase()) === id);
  const order = Array.isArray(C.handles) && C.handles.length ? C.handles : ['email', 'linkedin', 'github', 'instagram'];
  const handles = order.map(byId).filter(Boolean);

  const title = h('h2', { class: 'ct-title ct-ink', id: 'ct-title', tabindex: '-1' }, C.name || 'Contact');
  const kicker = C.kicker ? h('p', { class: 'ct-kicker ct-ink' }, h('span', null, C.kicker), h('span', { class: 'ct-hair', 'aria-hidden': 'true' })) : null;

  let copyTimer = 0;
  const rows = handles.map((c) => {
    const id = c.id || String(c.label || '').toLowerCase();
    if (/^mailto:/i.test(c.href)) {
      const status = h('span', { class: 'sx-sr', role: 'status', 'aria-live': 'polite' });
      const address = h('a', { class: 'ct-handle', href: c.href }, h('span', { class: 'sx-sr' }, `${c.label || L.email}: `), c.value);
      const copy = h('button', { type: 'button', class: 'ct-copy', 'aria-label': `${L.copy} ${c.value}` }, L.copy);
      copy.addEventListener('click', async () => {
        const ok = await copyText(c.value);
        if (!ok) { try { getSelection().selectAllChildren(address); } catch { /* ignore */ } }
        copy.textContent = ok ? L.copied : L.selected;
        status.textContent = ok ? `${c.value} copied to the clipboard` : `${c.value} selected`;
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copy.textContent = L.copy; status.textContent = ''; }, COPY_MS);
      });
      return h('li', { class: 'ct-row ct-row--email ct-ink' }, glyph('email'), address, copy, status);
    }
    const ext = external(c.href);
    return h('li', { class: 'ct-row ct-ink' }, glyph(id),
      h('a', { class: 'ct-handle', href: c.href, target: ext ? '_blank' : null, rel: ext ? 'noopener noreferrer' : null },
        h('span', { class: 'sx-sr' }, `${c.label}: `), c.value || c.label, ext ? h('span', { class: 'sx-sr' }, ' (opens in a new tab)') : null));
  });
  kit.cleanup(() => clearTimeout(copyTimer));
  const list = rows.length ? h('ul', { class: 'ct-handles', 'aria-label': C.kicker || 'Handles' }, rows) : null;
  const left = h('div', { class: 'ct-left' }, title, kicker, list);

  // ------------------------------------------------------------ right: the form
  const uid = `ct-${Math.random().toString(36).slice(2, 7)}`;
  const field = (key, input) => {
    input.id = `${uid}-${key}`;
    input.name = key;
    input.required = true;
    input.value = draft[key] || '';
    input.addEventListener('input', () => { draft[key] = input.value; wrap.classList.toggle('has-value', !!input.value); wrap.classList.remove('is-wrong'); input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); });
    const wrap = h('p', { class: `ct-field ct-field--${key} ct-ink${input.value ? ' has-value' : ''}` }, h('label', { for: input.id }, L[key]), input);
    return wrap;
  };
  const inName = h('input', { type: 'text', autocomplete: 'name', maxlength: '120', spellcheck: 'false' });
  const inEmail = h('input', { type: 'email', autocomplete: 'email', maxlength: '200', spellcheck: 'false', inputmode: 'email' });
  const inMsg = h('textarea', { rows: '2', maxlength: '5000' });
  const honey = h('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', id: `${uid}-website` });
  const pot = h('p', { class: 'ct-pot', 'aria-hidden': 'true' }, h('label', { for: honey.id }, 'Website'), honey);
  const sendBtn = h('button', { type: 'submit', class: 'ct-send' }, h('span', null, L.send), h('span', { class: 'ct-arrow', 'aria-hidden': 'true' }, '→'));
  const status = h('p', { class: 'ct-status', role: 'status', 'aria-live': 'polite', id: `${uid}-status` });
  const form = h('form', { class: 'ct-form', novalidate: true, 'aria-label': L.form, autocomplete: 'on' },
    field('name', inName), field('email', inEmail), field('message', inMsg), pot,
    h('div', { class: 'ct-actions ct-ink' }, status, sendBtn));
  const rule = h('span', { class: 'ct-rule', 'aria-hidden': 'true' });

  let statusTimer = 0, busy = false;
  function say(text, tone = '') {
    clearTimeout(statusTimer);
    status.textContent = text || '';
    status.dataset.tone = tone;
  }
  kit.cleanup(() => clearTimeout(statusTimer));
  function check() {
    const wrong = [];
    for (const [input, ok] of [[inName, inName.value.trim().length > 0], [inEmail, EMAIL_RE.test(inEmail.value.trim())], [inMsg, inMsg.value.trim().length > 0]]) {
      input.parentElement.classList.toggle('is-wrong', !ok);
      // a wrong field points at the status line that says what is missing
      if (ok) { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); } else { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', status.id); wrong.push(input); }
    }
    return wrong;
  }
  function clearForm() {
    for (const [k, input] of [['name', inName], ['email', inEmail], ['message', inMsg]]) { input.value = ''; draft[k] = ''; input.parentElement.classList.remove('has-value'); }
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const wrong = check();
    if (wrong.length) { say(ST.invalid || 'Please fill in your name, a valid email and a message.', 'wrong'); wrong[0].focus(); return; }
    const name = inName.value.trim(), email = inEmail.value.trim(), message = inMsg.value.trim();
    if (honey.value) { say(ST.sent || 'Sent.', 'ok'); clearForm(); return; }          // a bot: pretend, send nothing
    const subject = fill(F.subject || 'Message from {name}', { name });
    const endpoint = String(F.endpoint || '').trim();
    if (endpoint && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)/i.test(endpoint)) {
      busy = true; form.classList.add('is-busy'); sendBtn.disabled = true;
      say(ST.sending || 'Sending…');
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ...(F.extra || {}), name, email, message, subject, _subject: subject, _replyto: email }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        // (FormSubmit answers 200 with { success: 'false', message } when it refuses, e.g. before the address is
        // activated: that is a failure too)
        let reply = null;
        try { reply = await res.json(); } catch { /* a service that answers without JSON */ }
        if (reply && (reply.success === false || reply.success === 'false')) throw new Error(reply.message || 'refused');
        say(ST.sent || 'Sent.', 'ok');
        clearForm();
      } catch (err) {
        console.warn('[contact] the form did not send:', err && err.message);
        say(ST.failed || 'That didn’t send. Please try again.', 'wrong');
      } finally { busy = false; form.classList.remove('is-busy'); sendBtn.disabled = false; }
      return;
    }
    if (!to) return;
    const body = `${message}\n\n— ${name} (${email})`;
    const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    say(ST.opening || 'Opening your email app…', 'ok');
    statusTimer = setTimeout(() => say(''), 6000);
    contact.openMail(href);
  });

  const right = h('div', { class: 'ct-right' }, form);
  const closeBtn = h('button', { type: 'button', class: 'ct-close ct-ink', 'aria-label': L.close }, glyph('close', 'ct-x', 22));
  closeBtn.addEventListener('click', () => kit.up());
  const sheet = h('div', { class: 'ct-sheet', role: 'group', 'aria-labelledby': 'ct-title' }, left, rule, right, closeBtn);
  const words = h('div', { class: 'ct-words', hidden: true }, sheet);

  // ------------------------------------------------------------ the prompt in the cloud
  const prompt = h('button', { type: 'button', class: 'ct-prompt', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' },
    h('span', { class: 'ct-prompt-words' }, promptWords), h('span', { class: 'ct-prompt-hair', 'aria-hidden': 'true' }));
  prompt.addEventListener('click', () => { if (!isOpen) { kit.route('write'); open(); } });
  const promptWrap = h('div', { class: 'ct-promptwrap' }, prompt);

  // (the entrance state is set before anything is laid out, so the prompt starts hidden, not fading out)
  if (!kit.instant) el.classList.add('is-entering');
  const backdrop = h('div', { class: 'ct-backdrop', 'aria-hidden': 'true' });
  el.append(backdrop, promptWrap, words);
  kit.content(prompt, { pad: 14 });
  kit.content(sheet, { pad: 18 });

  // ------------------------------------------------------------ the world: present or not
  const worldUp = () => !!(env && env.world && env.world.name === 'contact');
  let fallback = !worldUp();
  function setFallback(on) {
    fallback = on;
    el.classList.toggle('is-fallback', on);
    syncInk();
  }
  kit.on('world:changed', (d) => { if (!d || !d.name) setFallback(true); else if (d.name === 'contact') setFallback(false); });
  kit.on('app:contextlost', () => setFallback(true));

  // ------------------------------------------------------------ placement (34's spots in the design frame) and the ink rectangle
  let column = false;
  function syncInk() {
    // the prompt alone: the world keeps AA contrast under it while the clouds pass (its box, a little padded)
    if (!isOpen && !column && !fallback && el.isConnected) {
      const p = prompt.getBoundingClientRect();
      Object.assign(inkPrompt, { on: p.width > 0, x0: p.left - 8, y0: p.top - 6, x1: p.right + 8, y1: p.bottom + 6 });
    } else inkPrompt.on = false;
    if (!isOpen || column || fallback || !el.isConnected) { ink.on = false; return; }
    const r = sheet.getBoundingClientRect(), x = closeBtn.getBoundingClientRect();
    Object.assign(ink, { on: r.width > 0, x0: Math.min(r.left, x.left), y0: Math.min(r.top, x.top), x1: Math.max(r.right, x.right), y1: Math.max(r.bottom, x.bottom) });
  }
  function place() {
    column = narrowView();
    el.classList.toggle('is-column', column);
    const f = frameOf(innerWidth, innerHeight);
    el.style.setProperty('--H', `${innerHeight}px`);
    el.style.setProperty('--fh', `${f.h}px`);
    el.style.setProperty('--ct-x', `${f.x + WORDS.u * f.w}px`);
    el.style.setProperty('--ct-y', `${f.y + WORDS.v * f.h}px`);
    el.style.setProperty('--ct-w', `${WORDS.w * f.w}px`);
    el.style.setProperty('--ct-py', `${f.y + WORDS.promptV * f.h}px`);
    el.style.setProperty('--ct-xx', `${f.x + WORDS.xU * f.w}px`);
    el.style.setProperty('--ct-xy', `${f.y + WORDS.xV * f.h}px`);
    syncInk();
    contentMoved();
  }
  kit.onLayout(place);
  kit.cleanup(() => { ink.on = false; inkPrompt.on = false; });

  // ------------------------------------------------------------ open (write the message) / close (the scene alone)
  let isOpen = false, closeTimer = 0, inkTimer = 0, writeTimer = 0, writeDone = null;
  const still = () => reducedMotion();
  // v11z (owner: "sometimes the expansion ... doesn't animate properly, make sure it always does"): the write-on
  // runs on its own frame clock (each frame advances it by at most WRITE.maxStep). It used to be CSS animations
  // on the page clock plus a fixed timer: a busy main thread just after the click (a world loading in the
  // background, ~0.3-1.5 s) let the lines finish unseen and the words popped in whole. Now a stall pauses the
  // writing and it carries on from where it was. Lines are laid unwritten before the first paint.
  function writeOn(lines) {
    const items = lines.map((n, i) => ({
      n, rule: n.classList.contains('ct-rule'),
      at: n.classList.contains('ct-close') ? WRITE.closeAt : WRITE.gap * i + WRITE.gap,
      ms: n.classList.contains('ct-title') ? WRITE.titleMs : n.classList.contains('ct-rule') ? WRITE.ruleMs : WRITE.lineMs,
    }));
    const set = (it, p) => {
      const e = WRITE.ease(p);
      if (it.rule) { it.n.style.setProperty('--ct-g', e.toFixed(4)); it.n.style.setProperty('--ct-o', Math.min(1, p / 0.2).toFixed(3)); }
      else it.n.style.setProperty('--ct-p', `${(-4 + 124 * e).toFixed(2)}%`);
    };
    items.forEach((it) => set(it, 0));
    let clock = 0, last = 0, raf = 0, over = false;
    const end = Math.max(...items.map((it) => it.at + it.ms));
    const finish = () => {
      if (over) return;
      over = true;
      cancelAnimationFrame(raf);
      if (isOpen) el.classList.remove('is-writing');
      items.forEach((it) => { it.n.style.removeProperty('--ct-p'); it.n.style.removeProperty('--ct-g'); it.n.style.removeProperty('--ct-o'); });
    };
    const tick = (now) => {
      raf = 0;
      if (over) return;
      if (!el.isConnected) { finish(); return; }
      clock += last ? Math.min(WRITE.maxStep, Math.max(0, now - last)) : 0;
      last = now;
      for (const it of items) set(it, Math.min(1, Math.max(0, (clock - it.at) / it.ms)));
      if (clock >= end) finish(); else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    kit.cleanup(finish);
    return finish;
  }
  function open({ instant = false } = {}) {
    if (isOpen) return;
    isOpen = true;
    clearTimeout(closeTimer);
    words.hidden = false;
    el.classList.remove('is-closing');
    el.classList.toggle('is-instant', instant || still());
    // the lines are written one after another (css: --i = the line's order)
    const lines = [...sheet.querySelectorAll('.ct-ink, .ct-rule')];
    lines.forEach((n, i) => n.style.setProperty('--i', i));
    // restart cleanly even if a previous write-on was cut off (a quick close and reopen)
    el.classList.remove('is-open', 'is-writing');
    void sheet.offsetWidth;
    el.classList.add('is-open', 'is-writing');
    clearTimeout(writeTimer);
    if (instant || still()) writeTimer = setTimeout(() => el.classList.remove('is-writing'), 50);
    else writeDone = writeOn(lines);
    prompt.setAttribute('aria-expanded', 'true');
    kit.setCoverage(0.12);
    syncInk();
    // (the block is measured again once the write-on settles: fonts, layout)
    clearTimeout(inkTimer);
    inkTimer = setTimeout(syncInk, 400);
    contentMoved();
    requestAnimationFrame(() => { if (isOpen && el.isConnected) title.focus({ preventScroll: true }); });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    if (writeDone) { writeDone(); writeDone = null; }
    const hadFocus = sheet.contains(document.activeElement);
    el.classList.add('is-closing');
    el.classList.remove('is-open', 'is-writing');
    prompt.setAttribute('aria-expanded', 'false');
    kit.setCoverage(0.02);
    syncInk();
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => { if (!isOpen) { words.hidden = true; el.classList.remove('is-closing'); contentMoved(); } }, still() ? 0 : CLOSE_MS);
    if (hadFocus) prompt.focus({ preventScroll: true });
  }
  kit.cleanup(() => { clearTimeout(closeTimer); clearTimeout(inkTimer); clearTimeout(writeTimer); });

  setFallback(fallback);
  place();
  requestAnimationFrame(() => { if (el.isConnected) place(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (el.isConnected) place(); });

  // ------------------------------------------------------------ entrance: the prompt surfaces once the clouds have parted
  if (!kit.instant) {
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
    const t = setTimeout(() => el.classList.remove('is-entering'), still() ? 300 : 3800);
    kit.cleanup(() => clearTimeout(t));
  } else el.classList.add('is-in');
  if (param === 'write') open({ instant: !!kit.instant });
  else kit.setCoverage(0.02);

  return {
    coverage: param === 'write' ? 0.12 : 0.02,
    surface: 'scene',
    get focusTarget() { return isOpen ? title : prompt; },
    setParam(p) { if (p === 'write') open(); else close(); },
    /** Esc in a field leaves the field first; the next Esc goes up as everywhere */
    onKey(e) {
      if (e.key !== 'Escape') return false;
      const a = document.activeElement;
      if (a && form.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) { a.blur(); title.focus({ preventScroll: true }); return true; }
      return false;
    },
  };
}

/** Opens the visitor's email app (a hook so tests can watch it without leaving the page). */
contact.openMail = (href) => { window.location.href = href; };
