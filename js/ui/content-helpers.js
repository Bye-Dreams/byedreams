// ─────────────────────────────────────────────────────────────────────────────
//  ui · content-helpers.js — small, pure helpers that derive presentation facts from js/content.js,
//  shared by the sections (js/ui/sections/*) and the shell (header, list view, labels) so both say
//  the same thing. Nothing here is typed into content.js by hand: it is computed.
//
//    roleStatus(role, today?)      'upcoming' | 'current' | 'past' from role.start / role.end
//                                  ('Jan 2027', 'Apr 2027', 'May 2025' …; the end month is inclusive)
//    visibleNotes(content)         notes the visitor may see: drafts are dropped when
//                                  content.site.showDraftNotes === false; dated notes newest first,
//                                  undated drafts after them in their written order
//    isDraft(note)                 true for notes marked draft: true (render a quiet 'Draft' mark and
//                                  no date)
//    sectionAvailable(content, id) false for a section with nothing to show (today only 'notes' when
//                                  no note is visible). The header, the list view and the scene's
//                                  hotspot labels hide unavailable sections.
//    onDesktop(content, id)        false for a section the desktop site folds into another one
//                                  (content.sections[].desktop, today Projects → Notes, owner 2026-11-22);
//                                  the header and the router skip it; the phone page keeps it. Notes counts
//                                  as available on the desktop when it has notes or projects
//    foldedInto(content, id)       the section a folded section lives in on the desktop ('notes'), or null
//    desktopNotes(content)         the notes desktop Notes lists: the visible notes, then the projects as
//                                  notes (content.projectNotes, derived from content.projects)
//    isProjectNote(note)           true for a project read as a note (its technologies: note.tech)
// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 'Jan 2027' / 'January 2027' / '2027-01' → { y, m } (m 0-11), or null. */
function parseMonth(s) {
  if (!s) return null;
  const t = String(s).trim().toLowerCase();
  let m = t.match(/^(\d{4})-(\d{1,2})/);
  if (m) return { y: +m[1], m: Math.min(11, Math.max(0, +m[2] - 1)) };
  m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{4})$/);
  if (m && MONTHS.includes(m[1])) return { y: +m[2], m: MONTHS.indexOf(m[1]) };
  m = t.match(/^(\d{4})$/);
  if (m) return { y: +m[1], m: 0 };
  return null;
}

const idx = (p) => p.y * 12 + p.m;

export function roleStatus(role, today = new Date()) {
  const now = today.getFullYear() * 12 + today.getMonth();
  const a = parseMonth(role && role.start);
  const b = parseMonth(role && role.end);
  if (a && now < idx(a)) return 'upcoming';
  if (b && now > idx(b)) return 'past';
  if (a) return 'current';
  return 'past';
}

export const isDraft = (note) => !!(note && note.draft);

export function visibleNotes(content) {
  const all = (content && content.notes) || [];
  const showDrafts = !(content && content.site && content.site.showDraftNotes === false);
  const list = all.filter((n) => showDrafts || !isDraft(n));
  const dated = list.filter((n) => n.date).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const undated = list.filter((n) => !n.date);
  return dated.concat(undated);
}

export function sectionAvailable(content, id) {
  if (id === 'notes') return visibleNotes(content).length > 0;
  return true;
}

const sectionOf = (content, id) => ((content && content.sections) || []).find((s) => s && s.id === id) || null;
export function foldedInto(content, id) {
  const s = sectionOf(content, id);
  return s && typeof s.desktop === 'string' && s.desktop !== id ? s.desktop : null;
}
export function onDesktop(content, id) {
  if (foldedInto(content, id)) return false;
  return id === 'notes' ? desktopNotes(content).length > 0 : sectionAvailable(content, id);
}
export const isProjectNote = (note) => !!(note && note.project);
export function desktopNotes(content) {
  const extra = ((content && content.projectNotes) || []).filter((n) => n && n.slug);
  return visibleNotes(content).concat(extra);
}
