// ─────────────────────────────────────────────────────────────────────────────
//  ui-gallery · listview.js — the whole portfolio as one plain page (#listview): "Overview" on
//  desktop, the phone site, and the no-WebGL fallback (v6 "The horizon is the page").
//
//  OVERVIEW (a window ≥ 760 px wide): the printed edition. A slot is left open onto the cove at the
//  top, framed on the horizon (the live canvas is shifted up under it with a compositor transform —
//  html.lv-shift, css/s-overview.css — so the slot shows the sea and the horizon, not the sky). Before
//  the scene is live (a cold ?list=1 never loads it), or with no scene at all, the slot shows a flat
//  sky-to-sea gradient in the hour's colours, never a still that could contradict the scene. The
//  slot is the way back: a click on it (pointer: moved < 6 px, ≥ 300 ms after opening) lowers the
//  page away; a cursor note 'Back to the cove' appears after 350 ms of rest; keyboards reach it as a
//  link, and the foot of the page repeats it as a plain link. The site header is not drawn over the
//  page while ui.js keeps it inert (css/s-overview.css), so every way in looks the same; the tab
//  title is 'Overview — <name>' on every wide way in (header button, View portfolio, cold ?list=1).
//  Below it the broadsheet front page: a 76 px masthead 'Jester Yang', the intro, the role, both
//  résumés, the email and Instagram (all in the first screen); Experience with tabular dates;
//  Projects with their metrics; Notes; then a 'Bye Dreams' strip of images hung on a hairline with
//  'All N works'. Then the inside pages: every section in full, each title standing on a full-width
//  horizon hairline. FOLDED (#listview.lv--folded: the desktop Overview, i.e. a wide window that is not
//  the phone site; owner 2026-11-22 "no more project section, that will be just our Notes section"):
//  sections the desktop folds into another (content.sections[].desktop: Projects -> Notes) have no column
//  and no inside page; their projects are rows / notes in Notes (content.projectNotes, derived from
//  content.projects), and a #projects… address scrolls to them. Both versions are built and CSS shows one
//  (.lv-unfold: the phone's own blocks; .lv-fold: the Overview's), so the PHONE page (narrow, ?mobile=1,
//  a coarse-pointer small screen) is exactly as before. Paintings are images only (no titles, captions or byline); a click opens a
//  quiet viewer (the halves of the painting are Previous / Next, the dark around it closes it; Esc,
//  ← / →; touch: swipe and a plain 'Back to the page' link).
//  SIMPLE (#listview.lv--simple: the folded Overview with a cove to go to, i.e. not the no-WebGL / slow /
//  error fallback; owner 2026-11-22, Part P: "keep it simplified and retain only main information"): the
//  desktop Overview is one calm screen, the brief (.lv-brief, brief()): the name and role, the
//  résumé and the contact links (email, LinkedIn, GitHub, Instagram); Experience as company / role /
//  dates and Notes as titles (the visible notes, then the project notes), each item opening its live
//  section (the page closes and the cove routes to #experience/<role> or #notes/<slug>; with no scene
//  behind the page yet the plain link boots the cove there); a few paintings with 'All N works' (the Art
//  wall). The front page above, the inside pages and the foot are not shown there (CSS); the fallback keeps
//  everything as a page, and the PHONE page never shows the brief (it is exactly as before).
//  Part R: no intro line. Part U: no paper and no fade; the live scene is the whole page's background, as its
//  world shows it (Part V: no zoom or shift), in light ink. Part V: a second view, the resume (applyView).
//  PHONE (narrower windows; phones never load the scene, no WebGL — owner 2026-11-19): a still of
//  the cove for the hour of the day is the page's fixed background (.lv-backdrop: the portrait
//  still <phase>-phone.jpg where one exists, else the landscape poster cropped on the arch opening);
//  the top of the page is a window onto it, then the same front page as the Overview on paper,
//  stacked in one column (name, intro, role, résumés and links; Experience; Projects; Notes; the
//  Bye Dreams strip), then the inside pages. Only a 'Menu' (section anchors) floats over the still;
//  the name joins it on the paper bar once the window has scrolled away. A music switch sits beside
//  'Menu' once ui.js hands one over (setMusic; the owner's track plays on phones too, 2026-11-20). Art is one full-width
//  image after another; links are plain; nothing dismisses on an outside tap. The hour: a pinned
//  ?clock= / ?tod=, else the visitor's held time setting, else their local clock (stillPhase()).
//
//  Standalone on purpose: the inline boot script in index.html imports this file directly, so
//  "View portfolio", ?list=1 and phones get the page without waiting for three.js. It needs only
//  content.js + dom / icons / markdown / content-helpers (no env, no three).
//
//  getListView() → the singleton {
//    open({ section?, instant?, push?, top? })   show it (scrolls to `section`, else — unless top — to the
//                                          section named by location.hash, else the top). push: add a history entry
//                                          (?list=1, the hash kept) so Back closes it again — used when
//                                          the visitor asked for it (Overview, View portfolio).
//    close({ keepHistory? })               only when a scene exists to go back to (see configure).
//    toggle(), isOpen(), scrollToSection(id), coverage() → 0 while the slot's view slides into its
//                                          framing (Part T: full rate, never a held frame), 0.85 once it
//                                          rests (live, throttled), else 1 (the scene may hold its frame)
//    setMusic({ on, onToggle() } | null)  the phone bar's music switch (ui.js; null = none, the default)
//    configure({ canClose, fallbackReason, worldDeferred, onOpen(), onClose(), onCoverage(v) })
//        canClose        true once the 3D scene is available behind the page (desktop)
//        worldDeferred   the inline boot opened the page first on a desktop (?list=1): no scene exists;
//                        the slot is a plain link to the same address without list=1 (it boots the cove)
//        fallbackReason  'mobile' | 'no-webgl…' | 'slow' | 'error' | null — explains a missing scene;
//                        the slot then shows the sky gradient only, not a way anywhere
//        onOpen/onClose  the orchestrator (js/ui/ui.js) updates inert / overlay
//        onCoverage(v)   called when coverage() changes (the slot scrolled in / out of view, the view
//                        settled, the page closing): ui.js folds coverage() into env.overlay
//  }
//  History: ?list=1 in the address = the page is open (popstate opens / closes it; the section
//  router ignores the query). The page never writes location.hash, but follows it while open
//  (hashchange / popstate → scroll to that section or note; followHash). document.title reads
//  'Overview — <name>' while it is open on a wide window. Content facts come from content-helpers.js:
//  sections with nothing to show are left out, notes are the visible ones (a draft says 'Draft' and
//  shows no date), a current role says 'now' (an upcoming one says nothing, v10). Every word of content comes from
//  js/content.js; the rest is UI chrome ('Back to the cove', 'Read the note', 'Menu', 'All N works').
//  Paintings carry no byline: every image's alt text is 'Painting'; the art section is labelled by
//  its own heading (content.js sections[].title).
//  Styles: css/s-overview.css (the page, the slot, the broadsheet, the viewer) and css/s-phone.css
//  (narrow windows), scoped under #listview.
// ─────────────────────────────────────────────────────────────────────────────
import content from '../content.js';
import { h, play, reducedMotion, fmtDate, setDocTitle, EASE } from './dom.js';
import { icon } from './icons.js';
import { renderMarkdown } from './markdown.js';
import { roleStatus, visibleNotes, isDraft, sectionAvailable, foldedInto } from './content-helpers.js';

const LIST_BREAK = 760;          // px: below this the page is the phone site (index.html boot, main.js worldWanted())
const STRIP = 18;                // at most this many images in the front page's Bye Dreams strip (as many as fit whole)
const BRIEF_WORKS = 6;           // the simple Overview's few paintings (as many of these as fit whole)
const SLOT = { move: 6, guard: 300, rest: 350 };     // the slot as a way back (same rules as the cove's dismissal)
const EASE_OUT = 'cubic-bezier(.5,0,.75,.2)';
const EASE_GESTURE = 'cubic-bezier(.33,0,.12,1)';   // shared.js EASE_GESTURE: a gentle start, a long settle
const STATUS_WORD = { current: 'now' };   // no 'upcoming' (v10, owner: Link Logistics is a full role everywhere)
// The phone's still, per hour (assets/poster/, written by tools/make_posters.py): a portrait still of
// the arch, sea and beach (<phase>-phone.jpg) on phones, the landscape poster (its -blur placeholder
// while it loads) otherwise. Only files that exist are named (a missing one would log a 404).
// v8 phases: dawn / golden / blue, each with its own stills (index.html's boot and loader.js name the
// same three).
const STILL_PHASES = ['dawn', 'golden', 'blue'];
const stillFile = (phase) => (STILL_PHASES.includes(phase) ? phase : 'golden');
const POSTER = Object.fromEntries(STILL_PHASES.map((p) => [p, stillFile(p)]));
const PHONE_POSTER = Object.fromEntries(STILL_PHASES.map((p) => [p, `${stillFile(p)}-phone`]));
const FALLBACK_NOTE = {
  webgl: 'The 3D cove needs WebGL 2, which this browser doesn’t offer, so here is everything as a page.',
  slow: 'The 3D cove is taking a long time to load, so here is everything as a page.',
  error: 'The 3D cove couldn’t load, so here is everything as a page.',
};
let instance = null;

/** The phone site (index.html's boot test, mirrored): ?mobile=1, or a coarse pointer on a small screen. */
function phoneSite() {
  try {
    const mf = new URLSearchParams(location.search).get('mobile');
    return mf === '1' || (mf !== '0' && matchMedia('(pointer: coarse)').matches && Math.max(screen.width || 0, screen.height || 0) < 1100);
  } catch { return false; }
}
/** Is the page version named by the address (?list=1)? */
const urlHasList = () => { try { return new URLSearchParams(location.search).get('list') === '1'; } catch { return false; } };
function listUrl(on) {
  const u = new URL(location.href);
  if (on) u.searchParams.set('list', '1'); else u.searchParams.delete('list');
  return u.pathname + u.search + u.hash;
}

export function getListView() {
  if (!instance) instance = createListView(document.getElementById('listview') || document.body.appendChild(h('div', { id: 'listview', hidden: true })));
  return instance;
}

// ---------------------------------------------------------------- helpers
const has = (v) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);
const isExternal = (href) => /^https?:/i.test(href || '') || /\.pdf([?#]|$)/i.test(href || '');
const linkAttrs = (href) => (isExternal(href) ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href });
const extLink = (href, label, cls = 'lv-link') => h('a', { class: cls, ...linkAttrs(href) }, label, /^https?:/i.test(href || '') ? icon('external') : null);
const dashList = (items) => (has(items) ? h('ul', { class: 'lv-dash', role: 'list' }, items.map((t) => h('li', null, t))) : null);
const tagLine = (tags) => (has(tags) ? h('p', { class: 'lv-tags' }, tags.join(' · ')) : null);
// = sections/shared.js slugify (the Experience view's #experience/<slug> is slugify(org); an unknown slug
// just opens the section there)
const slugText = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** only whole works on a hanging line: the ones that do not fit are hidden, never cut */
function wholeWorksOnly(list) {
  if (typeof ResizeObserver !== 'function') return;
  new ResizeObserver(() => {
    const right = list.getBoundingClientRect().right;
    for (const li of list.children) li.style.visibility = '';
    for (const li of list.children) if (li.getBoundingClientRect().right > right + 0.5) li.style.visibility = 'hidden';
  }).observe(list);
}

export function resumeList(site) {
  const links = (site && site.links) || {};
  const list = Array.isArray(links.resumes) && links.resumes.length ? links.resumes : (links.resume ? [{ label: 'Résumé', href: links.resume }] : []);
  return list.filter((r) => r && r.href).map((r) => ({
    label: r.label || 'Résumé',
    short: String(r.label || '').replace(/^r[ée]sum[ée]\s*[—–:-]\s*/i, '') || 'Résumé',
    href: r.href,
    desktop: r.desktop !== false,    // false: the phone page only (Part O); hidden in the desktop Overview
  }));
}

function createListView(el) {
  const site = content.site || {};
  const sections = (content.sections || []).filter((sec) => sec.page !== false && sectionAvailable(content, sec.id));
  const links = site.links || {};
  const resumes = resumeList(site);
  const A = content.art || {};
  const pieces = (A.pieces || []).filter((p) => p && (p.thumb || p.image));
  const titleOf = (id) => ((content.sections || []).find((s) => s.id === id) || {}).title || id;
  const altText = 'Painting';      // the works carry no titles and no byline (owner's rule)
  const cfg = { canClose: false, fallbackReason: null, worldDeferred: false, onOpen: null, onClose: null, onCoverage: null };
  const html = document.documentElement;
  const wide = matchMedia(`(min-width: ${LIST_BREAK}px)`);
  let built = false, openFlag = false, returnFocus = null, titleBefore = null, openedAt = 0;
  let slot = null, slotSky = null, cueEl = null, fallbackNote = null, viewer = null, bar = null, menu = null, menuBtn = null, musicBtn = null, musicCtl = null;
  let backdrop = null, backdropImg = null;
  let slotSeen = true, cov = 1;
  // (owner Part V: "clicking resume should also do similar to overview now? and then you can also do a downloaded
  //  version of the resume on the side") the desktop Overview's second view: the Quant resume over the live scene
  let view = 'overview', resumeEl = null, resumeLoaded = false, resumeBox = null;
  const RESUME = resumes.find((r) => r.desktop) || null;
  // (Part W: "it should be just the texts of the resume", "always ... one column ... just put it as is", "the exact
  // same format and how it's structured in the resume") the PDF's page as a text layer: every span at its place,
  // size and weight, and the rules it draws (assets/resume/*.json, extracted from the PDF), set in light ink
  const RESUME_TEXT = RESUME ? RESUME.href.replace(/\.pdf$/i, '.json') : null;
  // (owner 2026-12-02: "for resume, can you just put it as a new window again, remove all the other stuffs, like it
  //  will just pop up as a resume pdf, and it will be called Jester_Yang_Resume") the resume view is retired: every
  //  Resume link opens the PDF itself (assets/resume/Jester_Yang_Resume.pdf, its title set to that name) in a new
  //  tab. RESUME_VIEW = true brings the text-layer view back.
  const RESUME_VIEW = false;
  const resumeView = () => RESUME_VIEW && !!RESUME && isSimple();

  // ---------------------------------------------------------------- the links every edition opens with
  const leadLinks = () => h('ul', { class: 'lv-links', role: 'list' },
    resumes.map((r) => h('li', { class: r.desktop ? null : 'lv-unfold' }, h('a', { class: 'lv-link lv-link--accent', ...linkAttrs(r.href) }, r.label))),
    links.email ? h('li', null, h('a', { class: 'lv-link', href: `mailto:${links.email}` }, links.email)) : null,
    links.instagram ? h('li', null, h('a', { class: 'lv-link', ...linkAttrs(links.instagram) }, 'Instagram')) : null,
    links.github ? h('li', null, h('a', { class: 'lv-link', ...linkAttrs(links.github) }, 'GitHub')) : null,
    links.linkedin ? h('li', null, h('a', { class: 'lv-link', ...linkAttrs(links.linkedin) }, 'LinkedIn')) : null);

  /** 'Jan 2027', 'Apr 2027' → two lines of tabular figures ('Jan 2027 –' / 'Apr 2027'). */
  const dates = (r) => h('span', { class: 'lv-dates' }, r.start ? h('span', null, r.end ? `${r.start} –` : r.start) : null, r.end ? h('span', null, r.end) : null);
  const jump = (id) => (e) => { e.preventDefault(); scrollToSection(id); };
  const jumpTo = (target) => (e) => {
    e.preventDefault();
    const n = el.querySelector(target);
    if (n) n.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  // ---------------------------------------------------------------- the front page (wide windows)
  function frontPage() {
    const roles = content.experience || [];
    const ed = content.education;
    const notes = visibleNotes(content);
    const mast = h('div', { class: 'lv-mast' },
      h('h1', { class: 'lv-name', tabindex: '-1' }, site.name || ''),
      site.intro ? h('p', { class: 'lv-intro' }, site.intro) : null,
      site.role ? h('p', { class: 'lv-role' }, site.role) : null,
      leadLinks(),
      fallbackNote = h('p', { class: 'lv-fallback', hidden: true }));
    const exp = sectionAvailable(content, 'experience') && roles.length ? h('div', { class: 'lv-col' },
      h('h2', { class: 'lv-colhead' }, h('a', { href: '#lv-experience', onclick: jump('experience') }, titleOf('experience'))),
      roles.map((r, i) => h('a', { class: 'lv-row', href: `#lv-role-${i}`, onclick: jumpTo(`#lv-role-${i}`) },
        dates(r),
        h('span', { class: 'lv-row-main' },
          h('span', { class: 'lv-row-title' }, r.org),
          h('span', { class: 'lv-row-sub' }, r.role, STATUS_WORD[roleStatus(r)] ? ` · ${STATUS_WORD[roleStatus(r)]}` : '')))),
      ed ? h('a', { class: 'lv-row', href: '#lv-education', onclick: jumpTo('#lv-education') },
        h('span', { class: 'lv-dates' }, h('span', null, ed.end || '')),
        h('span', { class: 'lv-row-main' }, h('span', { class: 'lv-row-title' }, ed.school), h('span', { class: 'lv-row-sub' }, ed.degree))) : null) : null;
    const hasProjects = sectionAvailable(content, 'projects') && has(content.projects);
    const pnotes = foldedProjectNotes();
    const right = h('div', { class: 'lv-col' },
      hasProjects ? [
        h('h2', { class: 'lv-colhead lv-unfold' }, h('a', { href: '#lv-projects', onclick: jump('projects') }, titleOf('projects'))),
        content.projects.map((p, i) => h('a', { class: 'lv-row lv-row--plain lv-unfold', href: `#lv-project-${i}`, onclick: jumpTo(`#lv-project-${i}`) },
          h('span', { class: 'lv-row-main' }, h('span', { class: 'lv-row-title' }, p.title), p.metric ? h('span', { class: 'lv-row-metric' }, p.metric) : null))),
      ] : null,
      notes.length || pnotes.length ? [
        h('h2', { class: `lv-colhead lv-colhead--next${notes.length ? '' : ' lv-fold'}` }, h('a', { href: '#lv-notes', onclick: jump('notes') }, titleOf('notes'))),
        notes.map((n) => h('a', { class: 'lv-row lv-row--plain lv-row--note', href: `#lv-note-${n.slug}`, onclick: (e) => { e.preventDefault(); scrollToSection('notes', n.slug); } },
          h('span', { class: 'lv-row-title' }, n.title),
          h('span', { class: 'lv-row-meta lv-tab' }, [isDraft(n) ? 'Draft' : (n.date ? fmtDate(n.date) : null), n.minutes ? `${n.minutes} min` : null].filter(Boolean).join(' · ')))),
        // the Overview only: the projects as notes, each with its metric (the phone keeps its Projects column)
        pnotes.map((n) => h('a', { class: 'lv-row lv-row--plain lv-fold', href: `#lv-note-${n.slug}`, onclick: (e) => { e.preventDefault(); scrollToSection('notes', n.slug); } },
          h('span', { class: 'lv-row-main' }, h('span', { class: 'lv-row-title' }, n.title), n.subtitle ? h('span', { class: 'lv-row-metric' }, n.subtitle) : null))),
      ] : null);
    const strip = sectionAvailable(content, 'art') && pieces.length ? h('div', { class: 'lv-strip' },
      h('span', { class: 'lv-strip-line', 'aria-hidden': 'true' }),
      h('a', { class: 'lv-strip-name', href: '#lv-art', onclick: jump('art') }, A.alias || titleOf('art')),
      h('ul', { class: 'lv-strip-works', role: 'list' }, pieces.slice(0, STRIP).map((p) => {
        const [W, H] = p.size || [16, 9];
        return h('li', { style: { '--ar': (W / H).toFixed(4) } }, h('button', { type: 'button', class: 'lv-work', 'aria-label': 'View painting', onclick: () => openViewer(pieces.indexOf(p)) },
          h('img', { src: p.thumb || p.image, alt: altText, width: W, height: H, loading: 'lazy', decoding: 'async' })));
      })),
      h('a', { class: 'lv-link lv-strip-all', href: '#lv-art', onclick: jump('art') }, `All ${pieces.length} works`)) : null;
    if (strip && typeof ResizeObserver === 'function') {
      // only whole works on the hanging line: the ones that do not fit are left out, never cut
      const list = strip.querySelector('.lv-strip-works');
      new ResizeObserver(() => {
        const right = list.getBoundingClientRect().right;
        for (const li of list.children) li.style.visibility = '';
        for (const li of list.children) if (li.getBoundingClientRect().right > right + 0.5) li.style.visibility = 'hidden';
      }).observe(list);
    }
    return h('header', { class: 'lv-front', id: 'lv-top' }, h('div', { class: 'lv-front-grid' }, mast, exp, right), strip);
  }

  // ---------------------------------------------------------------- the brief (the simple desktop Overview)
  /** Where a brief item goes in the cove: the same address without ?list=1, with the section's hash. */
  const coveHref = (hash) => { const u = new URL(location.href); u.searchParams.delete('list'); u.hash = hash; return u.pathname + u.search + u.hash; };
  /** Close the page and let the cove's router open `hash` (a hashchange, as the header's own links do).
   *  With no scene behind the page (a cold ?list=1) the plain link boots the cove at that address. */
  const toCove = (hash) => (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !cfg.canClose) return;
    e.preventDefault();
    returnFocus = null;                                   // focus goes to the section, not back to the header
    if (!close({ keepHistory: true })) return;
    if (location.hash !== hash) location.hash = hash;
  };
  const coveLink = (hash, attrs, ...kids) => h('a', { ...attrs, href: coveHref(hash), onclick: toCove(hash) }, ...kids);
  /** 'Jan 2027' + 'Apr 2027' → 'Jan – Apr 2027' (one line, as the Experience view writes it); different years keep both */
  const spanOf = (r) => {
    const m = /^(\S+)\s+(\d{4})$/, a = m.exec(r.start || ''), b = m.exec(r.end || '');
    if (a && b && a[2] === b[2]) return `${a[1]} \u2013 ${b[1]} ${b[2]}`;
    return [r.start, r.end].filter(Boolean).join(' \u2013 ');
  };
  function brief() {
    const roles = sectionAvailable(content, 'experience') ? (content.experience || []) : [];
    const noteRows = [...visibleNotes(content), ...foldedProjectNotes()];
    const channels = (content.contact && content.contact.channels) || [];
    const linkOf = (id) => links[id] || ((channels.find((ch) => ch && ch.id === id && ch.href) || {}).href) || null;
    const contactLinks = [['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['instagram', 'Instagram']]
      .map(([id, label]) => [linkOf(id), label]).filter(([href]) => href);
    const mast = h('div', { class: 'lv-b-mast' },
      h('h1', { class: 'lv-b-name', tabindex: '-1' }, site.name || ''),
      // (owner Part R: "don't put the 'I build and I paint ...'": the desktop Overview has no intro line)
      site.role ? h('p', { class: 'lv-role' }, site.role) : null,
      h('ul', { class: 'lv-links lv-b-links', role: 'list' },
        // (owner Part Q: "call it resume, not resume - quant research, and no accents on the e")
        // (Part V) on the desktop Overview the Resume opens the resume view (a modified click: the PDF itself)
        resumes.filter((r) => r.desktop).map((r) => h('li', null, h('a', { class: 'lv-link lv-link--accent', ...linkAttrs(r.href), onclick: (e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !resumeView()) return;
          e.preventDefault(); openResume();
        } }, 'Resume'))),
        links.email ? h('li', null, h('a', { class: 'lv-link', href: `mailto:${links.email}` }, links.email)) : null,
        contactLinks.map(([href, label]) => h('li', null, h('a', { class: 'lv-link', ...linkAttrs(href) }, label)))));
    const head = (id) => h('h2', { class: 'lv-b-head', id: `lv-bh-${id}` }, coveLink(`#${id}`, null, titleOf(id)));
    const exp = roles.length ? h('section', { class: 'lv-b-col', id: 'lv-b-experience', 'aria-labelledby': 'lv-bh-experience' },
      head('experience'),
      h('ul', { class: 'lv-b-list', role: 'list' }, roles.map((r) => h('li', null,
        coveLink(`#experience/${slugText(r.org)}`, { class: 'lv-b-row' },
          h('span', { class: 'lv-dates lv-b-dates lv-tab' }, spanOf(r)),
          h('span', { class: 'lv-row-main' },
            h('span', { class: 'lv-b-title' }, r.org),
            h('span', { class: 'lv-b-sub' }, r.role, STATUS_WORD[roleStatus(r)] ? ` · ${STATUS_WORD[roleStatus(r)]}` : ''))))))) : null;
    const notesCol = noteRows.length ? h('section', { class: 'lv-b-col', id: 'lv-b-notes', 'aria-labelledby': 'lv-bh-notes' },
      head('notes'),
      // (owner Part V: "something to distinguish between notes, experience") Notes read as a numbered index in
      // the sans, where Experience keeps the serif with its dates
      h('ol', { class: 'lv-b-list lv-b-list--notes', role: 'list' }, noteRows.map((n, i) => h('li', null,
        coveLink(`#notes/${encodeURIComponent(n.slug)}`, { class: 'lv-b-row lv-b-row--note' },
          h('span', { class: 'lv-b-idx lv-tab', 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')),
          h('span', { class: 'lv-b-title' }, n.title)))),
        // (owner Part W: "remove this and put more... at the end") the kinds are gone; the last row is the way
        // into Notes itself
        // (2026-12-03, owner: "when I click More.. in the notes for overview, it should bring me directly into the notes
        // page with the interface of notes open into the first notes")
        h('li', null, coveLink(noteRows[0] && noteRows[0].slug ? `#notes/${encodeURIComponent(noteRows[0].slug)}` : '#notes', { class: 'lv-b-row lv-b-row--note lv-b-row--more' },
          h('span', { class: 'lv-b-idx', 'aria-hidden': 'true' }), h('span', { class: 'lv-b-title' }, 'More\u2026'))))) : null;
    let art = null;
    if (sectionAvailable(content, 'art') && pieces.length) {
      const works = h('ul', { class: 'lv-b-works', role: 'list' }, pieces.slice(0, BRIEF_WORKS).map((p, i) => {
        const [W, H] = p.size || [16, 9];
        return h('li', { style: { '--ar': (W / H).toFixed(4) } }, h('button', { type: 'button', class: 'lv-work', 'aria-label': 'View painting', onclick: () => openViewer(i) },
          h('img', { src: p.thumb || p.image, alt: altText, width: W, height: H, loading: 'lazy', decoding: 'async' })));
      }));
      wholeWorksOnly(works);
      art = h('section', { class: 'lv-b-art', id: 'lv-b-art', 'aria-labelledby': 'lv-bh-art' },
        h('h2', { class: 'lv-b-alias', id: 'lv-bh-art' }, A.alias || titleOf('art')),
        works,
        // (owner Part Q: no count -- "just Bye Dreams and also the bye_dreams on instagram is enough")
        A.url ? h('a', { class: 'lv-link lv-b-all', ...linkAttrs(A.url) }, `${A.handle || 'Instagram'} on Instagram`) : null);
    }
    return h('div', { class: 'lv-brief', id: 'lv-b-top' }, h('div', { class: 'lv-b-grid' }, mast, exp, notesCol), art);
  }

  // ---------------------------------------------------------------- the still behind the page (phones)
  /** [the fixed still, the window onto it at the top of the page]. The image gets its source only
   *  on a phone-width page (syncBackdrop), so the desktop Overview downloads nothing for it. */
  function poster() {
    backdropImg = h('img', { class: 'lv-backdrop-img', alt: '', decoding: 'async', hidden: true, onerror: (e) => { e.currentTarget.hidden = true; } });
    backdrop = h('div', { class: 'lv-backdrop', 'aria-hidden': 'true' }, backdropImg);
    return [backdrop, h('div', { class: 'lv-poster', id: 'lv-top-phone', 'aria-hidden': 'true' })];
  }
  function syncBackdrop(phase) {
    if (!backdropImg || wide.matches || backdrop.dataset.phase === phase) return;
    backdrop.dataset.phase = phase;
    const portrait = PHONE_POSTER[phase];
    const f = POSTER[phase] || 'golden';
    backdrop.style.backgroundImage = `url(assets/poster/${f}-blur.jpg)`;     // 32×18 placeholder while it loads
    backdropImg.classList.toggle('is-landscape', !portrait);
    if (portrait) { backdropImg.removeAttribute('srcset'); backdropImg.removeAttribute('sizes'); backdropImg.src = `assets/poster/${portrait}.jpg`; }
    else {
      // shown 110 % of the screen's height (css/s-phone.css), so about 1.96 screen-heights wide
      backdropImg.sizes = '196vh';
      backdropImg.srcset = `assets/poster/${f}-small.jpg 960w, assets/poster/${f}.jpg 1920w`;
      backdropImg.src = `assets/poster/${f}-small.jpg`;
    }
    backdropImg.hidden = false;
  }
  // the same ranges as the scene (js/world/sky-palette.js phaseOf; index.html's boot): golden
  // [0.43, 0.658), blue [0.658, 0.905), dawn [0.905, 1); the old [0, 0.43) range reads as dawn below 0.1
  // (just after 0), else golden. Legacy names: 'day' → golden, a v7 'night' → blue.
  const clockPhase = (c) => { const x = ((c % 1) + 1) % 1; return x < 0.1 ? 'dawn' : x < 0.658 ? 'golden' : x < 0.905 ? 'blue' : 'dawn'; };
  const NAMED = { day: 'golden', golden: 'golden', blue: 'blue', night: 'blue', dawn: 'dawn' };
  /** The hour of the phone's still (no scene runs there): a pinned ?clock= / ?tod= (captures), else
   *  the time the visitor held in the settings, else their own local clock. */
  function stillPhase() {
    let q = null;
    try { q = new URLSearchParams(location.search); } catch { /* sandboxed */ }
    const c = q ? parseFloat(q.get('clock')) : NaN;
    if (Number.isFinite(c)) return clockPhase(c);
    const name = q ? String(q.get('tod') || '').trim().toLowerCase().replace(/[-_ ]?hour$/, '') : '';
    if (NAMED[name]) return NAMED[name];
    const t = q ? parseFloat(q.get('tod')) : NaN;
    if (Number.isFinite(t)) return t < 0.725 ? 'golden' : 'blue';
    let s = null;
    try { s = JSON.parse(localStorage.getItem('grotto:settings') || 'null'); } catch { /* private mode */ }
    if (s && NAMED[s.time]) return NAMED[s.time];
    // the visitor's own hour (no daytime: the day reads as golden hour)
    const hr = new Date().getHours();
    return hr < 5 ? 'blue' : hr < 8 ? 'dawn' : hr < 18 ? 'golden' : 'blue';
  }
  /** The hour the cove is in: the live scene's phase once it is on screen; before that the phase
   *  the scene will open in (a pinned ?clock= / ?tod= for captures, else the boot's choice from the
   *  settings, html[data-phase]). Clock anchors (sky-palette.js): golden .54, blue .68, dawn .95. */
  function phaseNow() {
    const live = html.dataset.stage === 'live';
    if (!live) {
      let q = null;
      try { q = new URLSearchParams(location.search); } catch { /* sandboxed */ }
      const c = q ? parseFloat(q.get('clock')) : NaN;
      if (Number.isFinite(c)) return clockPhase(c);
    }
    const p = html.dataset.phase;
    return p === 'blue' || p === 'dawn' ? p : 'golden';
  }
  /** The tab title: 'Overview — <name>' whenever the page is the Overview (open on a wide window
   *  with a cove to go back to, however it was opened); phones and fallbacks keep the site's name. */
  function syncTitle() {
    const want = openFlag && wide.matches && !cfg.fallbackReason;
    const shown = /^(Overview|Resume) — /.test(document.title);
    const text = `${view === 'resume' && resumeView() ? 'Resume' : 'Overview'} — ${site.name || ''}`;   // (Part V)
    if (want) { if (!shown) titleBefore = document.title; if (document.title !== text) setDocTitle(text); }
    else if (shown) { setDocTitle(titleBefore || site.name || ''); titleBefore = null; }
  }

  // ---------------------------------------------------------------- the inside pages
  function experience() {
    const roles = (content.experience || []).map((r, i) => h('li', { class: 'lv-job', id: `lv-role-${i}` },
      h('p', { class: 'lv-when lv-tab' }, [r.start, r.end].filter(Boolean).join(' – '), STATUS_WORD[roleStatus(r)] ? h('em', null, STATUS_WORD[roleStatus(r)]) : null),
      h('h3', null, r.org),
      h('p', { class: 'lv-org' }, [r.role, r.location].filter(Boolean).join(' · ')),
      dashList(r.bullets),
      has(r.highlights) ? r.highlights.map((hl) => h('details', { class: 'lv-details' },
        h('summary', null, hl.title),
        dashList(hl.bullets))) : null,
      tagLine(r.tags)));
    const ed = content.education;
    const skills = content.skills || [];
    return [
      h('ol', { class: 'lv-timeline', role: 'list' }, roles),
      ed ? h('div', { class: 'lv-edu', id: 'lv-education' },
        h('p', { class: 'lv-when lv-tab' }, ed.end || ''),
        h('h3', null, ed.school),
        h('p', { class: 'lv-org' }, [ed.degree, ed.location].filter(Boolean).join(' · ')),
        dashList(ed.details)) : null,
      skills.length ? h('dl', { class: 'lv-skills' }, skills.map((g) => h('div', null, h('dt', null, g.group), h('dd', null, (g.items || []).join(' · '))))) : null,
    ];
  }

  function projects() {
    return (content.projects || []).map((p, i) => h('article', { class: 'lv-project', id: `lv-project-${i}` },
      p.metric ? h('p', { class: 'lv-metric' }, p.metric) : null,
      h('h3', null, p.title),
      p.year ? h('p', { class: 'lv-when lv-tab' }, p.year) : null,
      p.blurb ? h('p', { class: 'lv-serif' }, p.blurb) : null,
      tagLine(p.tags),
      has(p.links) ? h('p', { class: 'lv-links-inline' }, p.links.filter((l) => l && l.href).map((l) => extLink(l.href, l.label || l.href))) : null));
  }

  function art() {
    // images only: no titles, captions or byline; the name, the way to Instagram and the count
    const grid = h('ul', { class: 'lv-art', role: 'list' }, pieces.map((p, i) => {
      const [W, H] = p.size || [16, 9];
      return h('li', { style: { '--ar': (W / H).toFixed(4) } }, h('button', { type: 'button', class: 'lv-work', 'aria-label': 'View painting', onclick: () => openViewer(i) },
        h('img', { src: p.thumb || p.image, alt: altText, width: W, height: H, loading: 'lazy', decoding: 'async' })));
    }));
    return [
      h('p', { class: 'lv-art-sig' }, A.alias || ''),
      h('p', { class: 'lv-art-meta' },
        A.url ? extLink(A.url, `${A.handle || 'Instagram'} on Instagram`) : null,
        h('span', { class: 'lv-tab' }, `${pieces.length} ${pieces.length === 1 ? 'work' : 'works'}`)),
      grid,
    ];
  }

  /** content.projectNotes, when the desktop folds Projects into Notes (else none) */
  function foldedProjectNotes() {
    return foldedInto(content, 'projects') === 'notes' ? (content.projectNotes || []).filter((n) => n && n.slug) : [];
  }
  /** a project read as a note (the Overview only, .lv-fold): its facts shown whole, as the phone's project */
  function projectNote(n) {
    return h('article', { class: 'lv-note lv-note--project lv-fold', id: `lv-note-${n.slug}` },
      h('p', { class: 'lv-when lv-tab' }, [...(n.tags || []), n.year].filter(Boolean).join(' · ')),
      h('h3', null, n.title),
      n.subtitle ? h('p', { class: 'lv-note-sub' }, n.subtitle) : null,
      h('div', { class: 'lv-note-body lv-serif', html: renderMarkdown(n.body || '', { headingBase: 4 }) }),
      tagLine(n.tech));
  }
  function notes() {
    return [...notesOnly(), ...foldedProjectNotes().map(projectNote)];
  }
  function notesOnly() {
    return visibleNotes(content).map((n) => {
      const body = h('div', { class: 'lv-note-body', hidden: true });
      const btn = h('button', { type: 'button', class: 'lv-read', 'aria-expanded': 'false' }, 'Read the note');
      btn.addEventListener('click', () => toggleNote(article, body, btn, n));
      const article = h('article', { class: 'lv-note', id: `lv-note-${n.slug}` },
        h('p', { class: 'lv-when lv-tab' }, [isDraft(n) ? 'Draft' : (n.date ? fmtDate(n.date) : null), n.minutes ? `${n.minutes} min read` : null].filter(Boolean).join(' · ')),
        h('h3', null, n.title),
        n.subtitle ? h('p', { class: 'lv-note-sub' }, n.subtitle) : null,
        n.summary ? h('p', { class: 'lv-serif lv-muted' }, n.summary) : null,
        tagLine(n.tags),
        body, btn);
      return article;
    });
  }

  function toggleNote(article, body, btn, note, forceOpen = false) {
    const opening = forceOpen || body.hidden;
    if (opening && !body.childElementCount) body.innerHTML = renderMarkdown(note.body || '', { headingBase: 4 });
    body.hidden = !opening;
    btn.textContent = opening ? 'Fold the note' : 'Read the note';
    btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
    if (!opening) article.scrollIntoView({ block: 'nearest' });
  }

  function contact() {
    const c = content.contact || {};
    const email = links.email;
    const channels = (c.channels || []).filter((ch) => ch && ch.href && ch.phone !== false && !/^mailto:/i.test(ch.href) && !/r[ée]sum[ée]/i.test(ch.label || ''));
    return [
      c.heading ? h('p', { class: 'lv-contact-head' }, c.heading) : null,
      c.blurb ? h('p', { class: 'lv-serif' }, c.blurb) : null,
      email ? h('a', { class: 'lv-email', href: `mailto:${email}` }, email) : null,
      h('ul', { class: 'lv-links', role: 'list' },
        channels.map((ch) => h('li', null, extLink(ch.href, ch.label))),
        resumes.map((r) => h('li', { class: r.desktop ? null : 'lv-unfold' }, h('a', { class: 'lv-link', ...linkAttrs(r.href) }, r.label)))),
    ];
  }

  const RENDER = { experience, projects, art, notes, contact };

  // ---------------------------------------------------------------- build
  function build() {
    built = true;
    // The slot onto the cove (wide windows): the way back. A link, so keyboards and the deferred
    // desktop (?list=1, no scene yet: a plain navigation boots the cove) can use it too.
    slotSky = h('span', { class: 'lv-slot-sky', 'aria-hidden': 'true' }, h('span', { class: 'lv-slot-hz' }));
    cueEl = h('span', { class: 'lv-cue', 'aria-hidden': 'true' }, h('span', { class: 'lv-cue-dash' }), h('span', null, 'Back to the cove'));
    slot = h('a', { class: 'lv-slot', href: listUrl(false) }, slotSky, h('span', { class: 'lv-slot-label' }, 'Back to the cove'));
    wireSlot();

    // the phone bar: the name and a menu of the sections (anchors)
    menuBtn = h('button', { type: 'button', class: 'lv-menu-btn', 'aria-expanded': 'false', 'aria-controls': 'lv-menu' }, 'Menu');
    menu = h('nav', { class: 'lv-menu', id: 'lv-menu', 'aria-label': 'Sections', hidden: true },
      h('ul', { role: 'list' }, sections.filter((sec) => RENDER[sec.id]).map((sec) => h('li', null,
        h('a', { href: `#lv-${sec.id}`, onclick: (e) => { e.preventDefault(); setMenu(false); scrollToSection(sec.id); } }, sec.title)))));
    menuBtn.addEventListener('click', () => setMenu(menu.hidden));
    musicBtn = h('button', { type: 'button', class: 'lv-music-btn', 'aria-pressed': 'false', 'aria-label': 'Music', hidden: true });
    musicBtn.addEventListener('click', () => { if (musicCtl && musicCtl.onToggle) musicCtl.onToggle(); });
    bar = h('div', { class: 'lv-bar' },
      h('a', { class: 'lv-bar-name', href: '#lv-top-phone', onclick: (e) => { e.preventDefault(); setMenu(false); el.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); } }, site.name || ''),
      musicBtn, menuBtn);
    paintMusic();

    const lead = h('div', { class: 'lv-lead' }, leadLinks());
    const main = h('main', { class: 'lv-inside' }, sections.filter((sec) => RENDER[sec.id]).map((sec) => h('section', { class: `lv-sec lv-sec--${sec.id}${foldedInto(content, sec.id) ? ' lv-unfold' : ''}`, id: `lv-${sec.id}`, 'aria-labelledby': `lv-h-${sec.id}` },
      h('h2', { class: 'lv-h', id: `lv-h-${sec.id}`, tabindex: '-1' }, sec.title),
      h('div', { class: 'lv-sec-body' }, RENDER[sec.id]()))));
    // the foot: the way back again for a reader at the end of the page (wide windows with a cove)
    const footCove = h('a', { class: 'lv-foot-cove', href: listUrl(false), onclick: (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (cfg.canClose) { e.preventDefault(); close(); }              // else the plain link boots the cove
    } }, 'Back to the cove');
    const foot = h('footer', { class: 'lv-foot' },
      h('span', null, site.name || ''),
      h('span', { class: 'lv-foot-links' },
        h('a', { href: '#lv-top', onclick: (e) => { e.preventDefault(); el.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); } }, 'Back to top'),
        footCove));

    // (owner 2026-11-22) a way back that is always there on the desktop Overview: lower left, fixed, as the
    // worlds' 'Back to the cove' (css/s-overview.css .lv-home; never on the phone page)
    const home = h('a', { class: 'lv-home', href: listUrl(false), onclick: (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (cfg.canClose) { e.preventDefault(); closeAll(); }           // else the plain link boots the cove
    } }, icon('back'), h('span', null, 'Back to the cove'));

    // (Part V/W) the resume view: the resume's text laid out over the scene in the Overview's ink (loaded on
    // first view) and, fixed lower right, the way to download the PDF itself
    resumeEl = RESUME ? h('div', { class: 'lv-resume', role: 'region', 'aria-label': 'Resume', tabindex: '-1' }) : null;
    const dl = RESUME ? h('a', { class: 'lv-dl', href: RESUME.href, download: RESUME.href.split('/').pop() }, 'Download') : null;

    // (the brief last: shown alone on the simple Overview, never on the phone page; css/s-overview.css)
    const page = h('div', { class: 'lv-page' }, frontPage(), lead, main, foot, brief(), resumeEl);
    const [still, windowEl] = poster();
    el.replaceChildren(still, bar, menu, slot, windowEl, page, cueEl, home, dl);
    el.setAttribute('role', 'document');
    el.setAttribute('aria-label', `${site.name || ''}, portfolio`);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('keydown', onKey);
    // (owner 2026-11-23) the simple Overview over the live scene: a click anywhere that is not content (a link,
    // a button, a row, a painting, the words) goes back to the scene; a drag, a text selection or a click
    // in the first 300 ms does not
    let bgPress = null;
    const isContent = (t) => !!(t && t.closest && t.closest('a, button, input, textarea, select, summary, label, [role="button"], img, h1, h2, h3, p, li, .lv-b-mast, .lv-b-row, .lv-b-works'));
    el.addEventListener('pointerdown', (e) => { bgPress = (e.button === 0 && el.classList.contains('lv--simple') && !isContent(e.target)) ? { x: e.clientX, y: e.clientY, target: e.target } : null; });
    el.addEventListener('pointerup', (e) => {
      const p = bgPress; bgPress = null;
      if (!p || e.button !== 0 || !cfg.canClose || !el.classList.contains('lv--simple')) return;
      if (isContent(e.target) || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 6 || performance.now() - openedAt < 300) return;
      if ((viewer && viewer.isOpen()) || String(getSelection && getSelection()).trim()) return;
      close();
    });
    wide.addEventListener('change', applyConfig);
    addEventListener('resize', () => { if (built) { syncShift(); fitResume(); } }, { passive: true });   // (Part U) the framing follows the window
    // the slot's view: live while it is on screen (the scene may render at a low rate), else held
    if (typeof IntersectionObserver === 'function') {
      new IntersectionObserver((ents) => { slotSeen = ents.some((e) => e.isIntersecting); syncCoverage(); }, { root: el, threshold: 0 }).observe(slot);
    }
    // the slot shows the live canvas only once the scene is on screen (html[data-stage="live"])
    new MutationObserver(() => applyConfig()).observe(html, { attributes: true, attributeFilter: ['data-stage', 'data-phase'] });
    applyConfig();
  }

  function onScroll() {
    const y = el.scrollTop;
    el.classList.toggle('is-scrolled', y > 120);
    // phones: the bar turns to paper once the poster has scrolled under it
    const p = el.querySelector('.lv-poster');
    el.classList.toggle('is-past-poster', !!p && y > p.offsetHeight - 56);
  }
  function paintMusic() {
    if (!musicBtn) return;
    musicBtn.hidden = !musicCtl;
    if (!musicCtl) return;
    const on = !!musicCtl.on;
    musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', on ? 'Music on' : 'Music off');
    musicBtn.replaceChildren(icon(on ? 'musicOn' : 'musicOff'));
  }
  function setMenu(on) {
    if (!menu) return;
    menu.hidden = !on;
    menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
    el.classList.toggle('is-menu', on);
  }
  function onKey(e) {
    if (e.key === 'Escape' && menu && !menu.hidden) { e.stopPropagation(); e.preventDefault(); setMenu(false); menuBtn.focus(); }
  }

  /** How the slot behaves: 'live' (the cove is on screen behind the page: a click closes the page),
   *  'link' (no live scene yet: the hour's sky gradient stands in; a click closes the page or, with no scene at all,
   *  navigates to the cove), 'still' (the fallback: the sky gradient only, not a way anywhere). */
  function slotMode() {
    if (cfg.fallbackReason) return 'still';
    if (cfg.canClose && html.dataset.stage === 'live') return 'live';
    return 'link';
  }
  function applyConfig() {
    if (!built) return;
    const mode = slotMode();
    const isWide = wide.matches;
    el.dataset.slot = mode;
    el.classList.toggle('lv--wide', isWide);
    el.classList.toggle('lv--phone', !isWide);
    el.classList.toggle('lv--folded', isFolded());
    el.classList.toggle('lv--simple', isSimple());
    applyView();
    if (slot) {
      slot.href = listUrl(false);
      if (mode === 'still') { slot.removeAttribute('href'); slot.setAttribute('aria-hidden', 'true'); slot.tabIndex = -1; }
      else { slot.removeAttribute('aria-hidden'); slot.removeAttribute('tabindex'); }
      // until the live view is there: the hour's sky and sea as a flat gradient (css/s-overview.css);
      // a phone-width page has the still of its hour behind it instead (and the paper to match)
      el.dataset.sky = isWide ? phaseNow() : stillPhase();
      if (!isWide) syncBackdrop(el.dataset.sky);
      const fc = el.querySelector('.lv-foot-cove');
      if (fc) { fc.hidden = mode === 'still'; fc.href = listUrl(false); }
    }
    syncTitle();
    const r = String(cfg.fallbackReason || '');
    const text = /webgl/i.test(r) ? FALLBACK_NOTE.webgl : FALLBACK_NOTE[r] || '';
    if (fallbackNote) { fallbackNote.hidden = !text; fallbackNote.textContent = text; }
    syncShift();
    syncCoverage();
  }
  /** The live canvas slides up under the slot so the slot frames the best of the scene behind it (a
   *  compositor transform on #scene; css/s-overview.css): the cove's sea horizon, or the framing of the
   *  world that is up (Part R: html[data-lv-frame] = 'cove' | 'contact' | 'notes' | 'experience').
   *  Only while the Overview is open over the live scene. */
  function syncShift() {
    const on = openFlag && built && wide.matches && slotMode() === 'live';
    // (Part V, owner: "no zoom in with that overview, keep the background the same") the scene is not moved
    // or scaled any more (css/s-overview.css: no transform under [data-lv-frame])
    if (on) html.dataset.lvFrame = sceneShown();
    else delete html.dataset.lvFrame;
    html.classList.toggle('lv-shift', on);
  }
  // (owner Part U: "just use most of the page as background like fully transparent?") the live scene is the
  // whole Overview's background, exactly as its world shows it (Part V: no zoom, no shift)
  /** The world that is up (js/worlds/worlds.js keeps one .world-layer[data-world] per world on screen;
   *  the newest is last), else the cove. Read from the DOM: this file does not load env or the worlds. */
  function sceneShown() {
    const layers = document.querySelectorAll('.world-layer[data-world]');
    const name = layers.length ? layers[layers.length - 1].dataset.world : '';
    return /^[a-z]+$/.test(name || '') ? name : 'cove';
  }
  // (owner Part T: "make the live scene stay [live], not a predetermined still picture, so the adjustment
  //  feels smooth") while the slot shows the live scene it is never a held frame: full rate while the view
  //  slides into its framing (MOVE_MS after opening), then the throttled live rate (0.85, main.js THROTTLE)
  let moveUntil = 0, moveTimer = 0;
  const MOVE_MS = 1200;
  function coverage() {
    // (Part U: on the simple Overview the scene is the whole page's background: seen wherever it scrolls)
    if (!(openFlag && wide.matches && slotMode() === 'live' && (slotSeen || isSimple()))) return 1;
    return performance.now() < moveUntil ? 0 : 0.85;
  }
  /** the view is moving (opening): render at full rate until it settles */
  function moving() {
    moveUntil = performance.now() + MOVE_MS;
    clearTimeout(moveTimer);
    moveTimer = setTimeout(syncCoverage, MOVE_MS + 20);
    syncCoverage();
  }
  function syncCoverage() {
    const v = coverage();
    if (v === cov) return;
    cov = v;
    if (typeof cfg.onCoverage === 'function') { try { cfg.onCoverage(v); } catch (err) { console.error('[listview] onCoverage', err); } }
  }

  // ---------------------------------------------------------------- the slot: the way back
  function wireSlot() {
    let press = null, restTimer = 0, cueOn = false;
    const hideCue = () => { clearTimeout(restTimer); if (cueOn) { cueOn = false; cueEl.classList.remove('is-on'); } };
    const place = (x, y) => {
      const w = cueEl.offsetWidth || 140;
      const left = x + 16 + w > innerWidth - 8 ? x - 16 - w : x + 16;
      cueEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(y + 10)}px, 0)`;
    };
    slot.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || slotMode() === 'still') return;
      if (cueOn) { place(e.clientX, e.clientY); return; }
      clearTimeout(restTimer);
      const x = e.clientX, y = e.clientY;
      restTimer = setTimeout(() => { place(x, y); cueOn = true; cueEl.classList.add('is-on'); }, SLOT.rest);
    }, { passive: true });
    slot.addEventListener('pointerleave', hideCue);
    el.addEventListener('scroll', hideCue, { passive: true });
    slot.addEventListener('pointerdown', (e) => { press = e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.pointerType } : null; });
    slot.addEventListener('click', (e) => {
      const mode = slotMode();
      if (mode === 'still') { e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;                 // a new tab: the cove
      const p = press;
      press = null;
      const viaPointer = e.detail > 0 && p;
      if (viaPointer && (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= SLOT.move || performance.now() - openedAt < SLOT.guard)) { e.preventDefault(); return; }
      if (cfg.canClose) { e.preventDefault(); hideCue(); closeAll(); }
      // else: no scene behind the page — the link loads the cove
    });
  }

  // ---------------------------------------------------------------- painting viewer
  function openViewer(index) {
    if (!pieces.length) return;
    if (!viewer) viewer = createViewer();
    viewer.open(index);
  }
  function createViewer() {
    const shade = h('div', { class: 'lv-v-shade' });
    const frame = h('div', { class: 'lv-v-frame' });
    const prev = h('button', { type: 'button', class: 'lv-v-half lv-v-prev', 'aria-label': 'Previous painting' });
    const next = h('button', { type: 'button', class: 'lv-v-half lv-v-next', 'aria-label': 'Next painting' });
    const back = h('button', { type: 'button', class: 'lv-v-back' }, 'Back to the page');
    const cue = h('span', { class: 'lv-cue', 'aria-hidden': 'true' }, h('span', { class: 'lv-cue-dash' }), h('span', { class: 'lv-cue-text' }));
    frame.append(prev, next);
    const box = h('div', { class: 'lv-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Painting', hidden: true }, back, shade, frame, cue);
    el.append(box);
    let at = 0, img = null, openTime = 0, press = null, swipe = null, before = null;
    const fit = (p) => {
      const W = innerWidth, H = innerHeight;
      const [nw, nh] = p.size || [1600, 900];
      const ar = nw / nh || 1.6;
      const mx = Math.max(16, W * 0.056), my = Math.max(48, H * 0.071);
      let bw = Math.min(W - 2 * mx, nw), bh = bw / ar;
      if (bh > H - 2 * my) { bh = H - 2 * my; bw = bh * ar; }
      Object.assign(frame.style, { left: `${(W - bw) / 2}px`, top: `${(H - bh) / 2}px`, width: `${bw}px`, height: `${bh}px` });
    };
    const show = (i, dir = 0) => {
      at = (i + pieces.length) % pieces.length;
      const p = pieces[at];
      fit(p);
      const n = h('img', { class: 'lv-v-img', alt: altText, src: p.thumb || p.image, decoding: 'async', draggable: 'false' });
      if (p.image && p.image !== p.thumb) {
        const full = new Image();
        full.src = p.image;
        const swap = () => { if (n.isConnected) n.src = p.image; };
        if (full.decode) full.decode().then(swap, () => {}); else full.onload = swap;
      }
      const old = img;
      img = n;
      frame.prepend(n);
      if (old) old.remove();
      if (dir && !reducedMotion()) play(n, [{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
    };
    const step = (d) => show(at + d, d);
    const close = () => {
      if (box.hidden) return;
      setCue(null);
      const done = () => { box.hidden = true; if (img) { img.remove(); img = null; } if (before && before.isConnected) before.focus({ preventScroll: true }); };
      const a = reducedMotion() ? play(box, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 }) : play(box, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: EASE_OUT });
      if (a) a.finished.then(done, done); else done();
    };
    const setCue = (text, x, y) => {
      if (!text) { cue.classList.remove('is-on'); return; }
      cue.lastChild.textContent = text;
      const w = cue.offsetWidth || 120;
      const left = x + 16 + w > innerWidth - 8 ? x - 16 - w : x + 16;
      cue.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(y + 10)}px, 0)`;
      cue.classList.add('is-on');
    };
    const zone = (x, y) => {
      const r = frame.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return x < (r.left + r.right) / 2 ? 'Previous' : 'Next';
      if (x > r.left - 12 && x < r.right + 12 && y > r.top - 12 && y < r.bottom + 12) return null;
      return 'Back to the page';
    };
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    back.addEventListener('click', close);
    box.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') setCue(zone(e.clientX, e.clientY), e.clientX, e.clientY); }, { passive: true });
    box.addEventListener('pointerleave', () => setCue(null));
    box.addEventListener('pointerdown', (e) => {
      press = e.button === 0 ? { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' } : null;
      swipe = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
    });
    box.addEventListener('pointerup', (e) => {
      if (swipe) {
        const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
        return;
      }
      const p = press;
      press = null;
      // the dark around the painting: back to the page (pointer only; touch uses the plain link)
      if (!p || p.touch || e.target.closest('button')) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= SLOT.move || performance.now() - openTime < SLOT.guard) return;
      if (zone(e.clientX, e.clientY) === 'Back to the page' && zone(p.x, p.y) === 'Back to the page') close();
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') {                          // keep focus inside while it is open
        const f = [back, prev, next].filter((b) => b.getClientRects().length);
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    });
    addEventListener('resize', () => { if (!box.hidden) fit(pieces[at]); }, { passive: true });
    return {
      open(i) {
        before = document.activeElement;
        openTime = performance.now();
        box.hidden = false;
        show(i);
        play(box, [{ opacity: 0 }, { opacity: 1 }], { duration: reducedMotion() ? 160 : 320, easing: EASE });
        next.focus({ preventScroll: true });
      },
      close,
      isOpen: () => !box.hidden,
    };
  }

  // ---------------------------------------------------------------- open / close
  function hashTarget() {
    let id = '', param = null;
    try {
      const m = /^#([a-z]+)(?:\/(.+))?$/.exec(location.hash || '');
      if (m) { id = m[1]; param = m[2] ? decodeURIComponent(m[2]) : null; }
    } catch { /* malformed hash */ }
    return sections.some((s) => s.id === id) ? { id, param } : null;
  }

  /** Keep a deep-link target in view while the images above it load and push it down, until the
   *  visitor scrolls on their own (or 2.5 s pass). */
  function holdInView(target) {
    let stop = false;
    const quit = () => { stop = true; };
    const opts = { once: true, passive: true };
    el.addEventListener('wheel', quit, opts);
    el.addEventListener('touchstart', quit, opts);
    el.addEventListener('keydown', quit, { once: true });
    const onLoad = (e) => { if (!stop && e.target.tagName === 'IMG') target.scrollIntoView({ block: 'start' }); };
    el.addEventListener('load', onLoad, true);
    setTimeout(() => { stop = true; el.removeEventListener('load', onLoad, true); }, 2500);
  }

  /** the desktop Overview folds Projects into Notes; the phone site never does (it is unchanged) */
  const isFolded = () => wide.matches && !phoneSite() && cfg.fallbackReason !== 'mobile';
  /** the simple Overview (Part P): folded, with a cove to go to (a fallback keeps everything as a page) */
  const isSimple = () => isFolded() && !cfg.fallbackReason;
  /** the page's h1: the brief's on the simple Overview, else the front page's */
  const nameEl = () => el.querySelector(isSimple() ? '.lv-b-name' : '.lv-name');
  function scrollToSection(id, param = null, { hold = false } = {}) {
    if (!built) return;
    if (isSimple()) {             // the brief has no inside pages: its short list for that section, else the top
      const block = el.querySelector(`#lv-b-${foldedInto(content, id) === 'notes' ? 'notes' : id}`);
      if (block) block.scrollIntoView({ behavior: reducedMotion() || hold ? 'auto' : 'smooth', block: 'nearest' });
      else el.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      const hd = block ? block.querySelector('h2') : nameEl();
      if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); }
      if (id === 'art' && param) {
        const i = pieces.findIndex((p) => p.id === param);
        if (i >= 0) openViewer(i);
      }
      return;
    }
    if (isFolded() && foldedInto(content, id) === 'notes') {     // #projects… -> its notes in Notes
      const pn = foldedProjectNotes();
      const hit = param ? pn.find((n) => n.slug === param) : null;
      id = 'notes';
      param = null;
      const art = el.querySelector(`#lv-note-${CSS.escape((hit || pn[0] || {}).slug || '-')}`);
      if (art) {
        art.scrollIntoView({ behavior: reducedMotion() || hold ? 'auto' : 'smooth', block: 'start' });
        if (hold) holdInView(art);
        const hd = art.querySelector('h3');
        if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); }
        return;
      }
    }
    let target = el.querySelector(`#lv-${id}`);
    if (id === 'notes' && param) {
      const article = el.querySelector(`#lv-note-${CSS.escape(param)}`);
      const note = visibleNotes(content).find((n) => n.slug === param);
      if (article && note) {
        toggleNote(article, article.querySelector('.lv-note-body'), article.querySelector('.lv-read'), note, true);
        target = article;
      } else if (article && isFolded()) target = article;        // a project note (shown whole)
    }
    if (id === 'projects' && param) {
      const i = (content.projects || []).findIndex((p) => projectSlug(p) === param);
      if (i >= 0) target = el.querySelector(`#lv-project-${i}`) || target;
    }
    if (!target) return;
    target.scrollIntoView({ behavior: reducedMotion() || hold ? 'auto' : 'smooth', block: 'start' });
    if (hold) holdInView(target);
    const heading = target.querySelector('h2, h3');
    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
    // #art/<id>: that painting opens in the viewer over its section
    if (id === 'art' && param) {
      const i = pieces.findIndex((p) => p.id === param);
      if (i >= 0) openViewer(i);
    }
  }
  // = sections/shared.js projectSlug (kept local: this file must not pull in the sections module)
  const projectSlug = (p) => (p && (p.slug || String(p.title || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))) || '';

  let warmed = false;
  function open({ section = null, instant = false, push = false, top = false, view: want = 'overview' } = {}) {
    if (!built) build();
    if (openFlag) { if (section) scrollToSection(section); return; }
    view = want === 'resume' ? 'resume' : 'overview';
    openFlag = true;
    openedAt = performance.now();
    moveUntil = openedAt + MOVE_MS;                        // (Part T) the slot's view slides live, never held
    if (push && !urlHasList()) {
      try { history.pushState({ ...(history.state || {}), list: true, lvView: view }, '', listUrl(true)); } catch { /* sandboxed */ }
    }
    const a = document.activeElement;
    returnFocus = a && a !== document.body && !el.contains(a) ? a : null;
    el.hidden = false;
    html.classList.add('list-open');
    applyConfig();
    if (cfg.onOpen) cfg.onOpen();
    moving();
    if (!instant) enter();
    // (owner 2026-11-22: the header's Overview always opens at the start of the page, never at the
    //  section the world's address names, e.g. #contact, which sits at the end)
    //  (Part P: the simple Overview is one screen; it opens at its top whatever the address names)
    const target = section ? { id: section } : top || isSimple() ? null : hashTarget();
    if (target) requestAnimationFrame(() => scrollToSection(target.id, target.param, { hold: true }));
    else if (view === 'resume' && resumeView()) { el.scrollTop = 0; resumeEl.focus({ preventScroll: true }); }
    else {
      el.scrollTop = 0;
      const h1 = nameEl();
      if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
    }
  }
  // ---------------------------------------------------------------- (Part V) the resume view
  /** #listview.lv--resume while the resume view is shown (the desktop Overview only) */
  function applyView() {
    const on = view === 'resume' && resumeView();
    el.classList.toggle('lv--resume', on);
    if (on && !resumeLoaded) loadResume();
    if (on) requestAnimationFrame(fitResume);
  }
  function loadResume() {
    resumeLoaded = true;
    fetch(RESUME_TEXT).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((d) => {
      resumeEl.replaceChildren(...resumeText(d));
    }).catch((err) => {
      resumeLoaded = false;
      console.warn('[listview] resume text', err);
      resumeEl.replaceChildren(h('p', { class: 'lv-r-line' }, h('a', { class: 'lv-link', ...linkAttrs(RESUME.href) }, 'Resume')));
    });
  }
  /** The resume exactly as the PDF sets it, one column: each span at the PDF's own position (left, or right for
   *  the right-aligned places and dates), size, weight and slant, in Times (the PDF's face), and its rules;
   *  scaled (--u, px per PDF point; fitResume) so the page fits the window's height */
  function resumeText(d) {
    const [bx0, by0, bx1, by1] = d.box;
    const u = (v) => `calc(var(--u) * ${(+v).toFixed(2)})`;
    const uy = (v) => `calc(var(--u) * var(--c, 1) * ${(+v).toFixed(2)})`;     // vertical: the line spacing may be trimmed (--c)
    const page = h('div', { class: 'lv-r-page', style: { '--pw': (bx1 - bx0).toFixed(2), '--ph': (by1 - by0).toFixed(2) } });
    resumeBox = [bx1 - bx0, by1 - by0];
    for (const r of d.rules || []) {
      page.append(h('span', { class: 'lv-r-rule', 'aria-hidden': 'true', style: { left: u(r.x - bx0), width: u(r.x1 - r.x), top: uy(r.y - by0), height: `max(1px, ${u(r.h)})` } }));
    }
    for (const sp of d.spans || []) {
      const right = !sp.g && sp.x > (bx0 + bx1) / 2 && sp.x1 > bx1 - 3;
      const st = { top: uy(sp.b - by0), 'font-size': u(sp.s) };
      if (right) st.right = u(bx1 - sp.x1); else st.left = u(sp.x - bx0);
      page.append(h('span', { class: `lv-r-s${sp.w ? ' is-b' : ''}${sp.i ? ' is-i' : ''}${sp.g ? ' is-g' : ''}`, style: st, 'aria-hidden': sp.g ? 'true' : null }, sp.t));
    }
    fitResume();
    return [page];
  }
  /** --u: as large as the window allows, the whole page in view (height first; never wider than the window) */
  function fitResume() {
    if (!resumeEl || !resumeBox) return;
    // (the space above is the slot's height: measured without transforms, so the page rising into place on
    //  opening does not shrink the fit)
    const top = slot ? slot.offsetHeight : 0;
    const availH = innerHeight - top - 16;
    const availW = innerWidth - 2 * 96;
    // (final pass) the body at about 13 px: where the height is short, the PDF's line spacing is trimmed (to 90 %
    // at most) before the type is made smaller; the words and their order stay exactly as the PDF has them
    const want = 13 / 11.05;                                 // px per point for a 13 px body (the PDF's body is 11.05 pt)
    const k0 = availH / resumeBox[1];
    const c = k0 >= want ? 1 : Math.max(0.9, k0 / want);
    const k = Math.max(0.5, Math.min(availH / (resumeBox[1] * c), availW / resumeBox[0]));
    resumeEl.style.setProperty('--u', `${k.toFixed(4)}px`);
    resumeEl.style.setProperty('--c', c.toFixed(4));
  }

  function setView(v) {
    view = v === 'resume' ? 'resume' : 'overview';
    applyView();
    syncTitle();
    el.scrollTop = 0;
    const name = nameEl();
    const target = view === 'resume' && resumeView() ? resumeEl : name;
    if (target === name && name) name.setAttribute('tabindex', '-1');
    if (target) target.focus({ preventScroll: true });
  }
  /** The header's Resume or the Overview's: the resume view, as its own history entry (Back leaves it) */
  function openResume() {
    if (!openFlag) { open({ push: true, top: true, view: 'resume' }); return; }
    if (view === 'resume') return;
    try { history.pushState({ ...(history.state || {}), list: true, lvView: 'resume', lvOver: true }, '', listUrl(true)); } catch { /* sandboxed */ }
    setView('resume');
  }
  /** 'Back to the cove' (the chip, the slot): all the way back, past an Overview the resume was opened from */
  function closeAll() {
    const st = history.state;
    if (openFlag && cfg.canClose && urlHasList() && st && st.list && st.lvOver) { try { history.go(-2); return true; } catch { /* sandboxed */ } }
    return close();
  }
  // the header's Resume opens the resume view on the desktop Overview's terms (a scene to go back to); a
  // modified click, a phone or a fallback keep the plain link to the PDF
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('#site-header a[href]') : null;
    if (!a || !RESUME || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    let same = false;
    try { same = new URL(a.href, location.href).pathname === new URL(RESUME.href, location.href).pathname; } catch { /* odd href */ }
    if (!same || !resumeView() || !wide.matches || phoneSite() || !cfg.canClose || cfg.fallbackReason) return;
    e.preventDefault();
    e.stopPropagation();
    openResume();
  }, true);
  /** The page rises from below the slot (the slot's view is already in place). */
  function enter() {
    if (reducedMotion()) { play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); return; }
    const page = el.querySelector('.lv-page');
    if (wide.matches && page) {
      // a shorter rise on a longer, gentler curve (was 48vh in 560 ms on EASE, which read as a snap).
      // The page's first layout and raster (~0.4 s on a cold open) used to swallow most of the rise, so it
      // read as a jump: hold it barely visible where it starts, let that first frame be paid, then rise.
      const from = { transform: 'translateY(22vh)', opacity: 0.01 };
      const held = [play(page, [from, from], { duration: 1e6, fill: 'forwards' }),
        play(slot, [{ opacity: 0 }, { opacity: 0 }], { duration: 1e6, fill: 'forwards' })];
      void page.offsetHeight;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        held.forEach((x) => { try { x && x.cancel(); } catch { /* gone */ } });
        if (!openFlag) return;
        play(page, [{ transform: 'translateY(22vh)', opacity: 0.01 }, { transform: 'translateY(4vh)', opacity: 0.85, offset: 0.55 }, { transform: 'none', opacity: 1 }], { duration: 940, easing: EASE_GESTURE });
        play(slot, [{ opacity: 0 }, { opacity: 1 }], { duration: 720, delay: 120, easing: EASE_GESTURE, fill: 'backwards' });
      }));
    } else play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 560, easing: EASE });
  }

  function close({ keepHistory = false, fromHistory = false } = {}) {
    if (!openFlag || !cfg.canClose) return false;
    if (!fromHistory && urlHasList()) {
      // An entry this page pushed (history.state.list): step back off it; the popstate below
      // finishes the close. Otherwise (?list=1 was loaded, or the caller navigates next) the
      // entry is rewritten without the flag.
      if (!keepHistory && history.state && history.state.list) {
        history.back();
        return true;
      }
      const st = { ...(history.state || {}) };
      delete st.list;
      try { history.replaceState(st, '', listUrl(false)); } catch { /* sandboxed */ }
    }
    openFlag = false;
    syncTitle();
    syncCoverage();                                        // (Part T) the view settles back live, at full rate
    if (viewer && viewer.isOpen()) viewer.close();
    setMenu(false);
    const finish = () => {
      if (openFlag) return;
      el.hidden = true;
      view = 'overview';                                   // (Part V) the next opening starts on the Overview
      applyView();
      html.classList.remove('list-open');
      syncShift();
      syncCoverage();
      if (cfg.onClose) cfg.onClose();
      if (returnFocus && returnFocus.isConnected && returnFocus.getClientRects().length) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    };
    // the page is lowered away; the view settles back into its place with it
    const page = el.querySelector('.lv-page');
    let anim = null;
    if (reducedMotion()) anim = play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    else if (wide.matches && page && html.classList.contains('lv-shift')) {
      html.classList.add('lv-settling');
      html.classList.remove('lv-shift');                   // #scene eases back (css transition)
      const top = page.getBoundingClientRect().top;
      play(page, [{ transform: 'none' }, { transform: `translateY(${Math.round(Math.max(0, innerHeight - top) * 0.45)}px)` }], { duration: 720, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
      anim = play(el, [{ opacity: 1 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0 }], { duration: 720, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    } else anim = play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: EASE_OUT, fill: 'forwards' });
    const done = () => {
      finish();
      html.classList.remove('lv-settling');
      el.getAnimations({ subtree: true }).forEach((a) => { try { a.cancel(); } catch { /* gone */ } });
    };
    if (anim) anim.finished.then(done, done); else done();
    return true;
  }

  // Back / Forward across the entry this page pushed (or a ?list=1 the visitor navigated to).
  addEventListener('popstate', () => {
    const was = openFlag;
    const want = (history.state && history.state.lvView) === 'resume' ? 'resume' : 'overview';   // (Part V)
    if (urlHasList()) { if (!openFlag) open({ view: want }); else if (want !== view) setView(want); }
    else if (openFlag) close({ fromHistory: true });
    if (was && openFlag) followHash();                     // (open() itself reads the hash)
  });
  // A hash that changes while the page is open (a link, Back / Forward, location.hash = …) moves
  // the page to that section or note (smooth; instant under reduced motion); no hash = the top.
  // popstate and hashchange can both fire for one step: the second is ignored.
  let followed = { hash: null, at: 0 };
  function followHash() {
    if (!built || !openFlag) return;
    const hash = location.hash || '';
    const now = performance.now();
    if (hash === followed.hash && now - followed.at < 150) return;
    followed = { hash, at: now };
    setMenu(false);
    if (viewer && viewer.isOpen()) viewer.close();
    const target = hashTarget();
    if (target) {
      scrollToSection(target.id, target.param);
      // the shell's router hears the same hash and may focus a section it builds behind the page
      // (async): focus stays on the heading the page just moved to
      const keep = document.activeElement;
      if (keep && el.contains(keep)) {
        const until = performance.now() + 1500;
        const hold = () => { if (openFlag && performance.now() < until && !el.contains(document.activeElement)) keep.focus({ preventScroll: true }); };
        document.addEventListener('focusin', hold, true);
        setTimeout(hold, 400);
        setTimeout(() => { hold(); document.removeEventListener('focusin', hold, true); }, 1490);
      }
    } else if (hash === '' || hash === '#') {
      el.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      const first = nameEl();                          // as open() does
      if (first) first.focus({ preventScroll: true });
    }
  }
  addEventListener('hashchange', followHash);

  return {
    open, close, scrollToSection,
    toggle: () => (openFlag ? close() : open()),
    isOpen: () => openFlag,
    coverage,
    configure(next) { Object.assign(cfg, next || {}); applyConfig(); },
    setMusic(ctl) { musicCtl = ctl || null; paintMusic(); },
    warm,
  };

  /** (2026-12-03) Pays the page's one-time cost before anyone asks for it: the first open used to spend
   *  ~0.3 s on its first layout, raster, fonts and thumbnails, a stall that swallowed most of the rise. Built and shown
   *  for a few frames at 1 % opacity, inert, untouchable (ui.js calls this under the loader, or once the site idles). */
  async function warm() {
    if (openFlag || warmed) return;
    warmed = true;
    try {
      if (!built) build();
      if (openFlag) return;
      el.style.opacity = '0.01'; el.style.pointerEvents = 'none'; el.inert = true;
      el.hidden = false;
      void el.offsetHeight;
      const imgs = [...el.querySelectorAll('img')].filter((i) => i.getClientRects().length);
      imgs.forEach((i) => { i.loading = 'eager'; });
      const frames = new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      await Promise.race([Promise.all([frames, ...imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : null))]), new Promise((r) => setTimeout(r, 2500))]);
    } catch { /* best effort */ } finally {
      el.style.opacity = ''; el.style.pointerEvents = ''; el.inert = false;
      if (!openFlag) el.hidden = true;
    }
  }
}
