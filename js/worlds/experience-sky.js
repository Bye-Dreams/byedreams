// ─────────────────────────────────────────────────────────────────────────────
//  Experience world · js/worlds/experience-sky.js — the composition, shared by the world
//  (js/worlds/experience.js, the night above the clouds it paints) and the section view
//  (js/ui/sections/experience.js: the stars as buttons, the lines, labels and details).
//  Pure data + small functions: no DOM, no three.js.
//
//  v11 (owner reference 35): the roles (content.experience, in time order) are bright stars on one
//  figure that climbs from the lower left over the cloud sea to the upper right, its straight hairlines
//  passing through a few quieter unnamed stars as a star chart draws an asterism; a short branch rises
//  from the third star and a tail trails off the newest (Part O: fewer, quieter in-between stars and more
//  room for each label). Education (content.education) is the star of a small separate figure in the
//  upper left. All positions are in the 16:9
//  reference frame (x, y ∈ 0..1 of the 1600 × 900 frame; env.view.refRect maps them to the window).
//  The Milky Way falls from the top left toward the middle, behind the figure's upper half; the sea of
//  clouds begins at the reference frame's y 0.70 (assets/experience/clouds/layers.json), the lit tower rises
//  beyond it on the right. The world (js/worlds/experience.js) lays its layers in the same frame.
// ─────────────────────────────────────────────────────────────────────────────

/** The role stars, oldest → newest, when there are exactly as many roles as anchors (35's figure).
 *  Part O spacing: a gentle climb across the sky over the cloud sea, each star with open sky below and to
 *  its right for its label; the lines leave each star upward (never through the words beside it). */
const ANCHORS = [[0.150, 0.497], [0.340, 0.460], [0.535, 0.315], [0.745, 0.215]];
/** Education: the star of the small figure in the upper left. */
export const EDU_AT = [0.160, 0.235];
/** Quieter, unnamed stars of the figures (never interactive): one between each pair of roles, a short
 *  tail off the newest, a short branch rising from the third, Education's small figure. */
const MINOR = {
  a1: [0.245, 0.466],                                  // oldest → second
  b1: [0.432, 0.400],                                  // second → third
  c1: [0.640, 0.254],                                  // third → newest
  t1: [0.800, 0.150], t2: [0.868, 0.142],              // the tail off the newest
  d1: [0.500, 0.215], d2: [0.445, 0.168],              // the branch rising from the third
  e1: [0.068, 0.318], e2: [0.112, 0.300], e3: [0.168, 0.150], e4: [0.236, 0.128], e5: [0.092, 0.178],  // Education's figure
};
/** The figures' lines: chains of keys ('r0'… the roles in time order, 'edu', or a MINOR key), drawn as
 *  straight hairlines through their stars. Pieces between named stars light up with their star. */
const CHAINS = [
  ['r0', 'a1', 'r1', 'b1', 'r2', 'c1', 'r3', 't1', 't2'],
  ['r2', 'd1', 'd2'],
  ['e1', 'e2', 'edu', 'e3', 'e4'],
  ['e5', 'edu'],
];
/** Loose stars around the figures that belong to none (35 scatters a few), clear of the labels. */
const LOOSE = [[0.045, 0.420], [0.335, 0.175], [0.600, 0.120], [0.925, 0.300], [0.955, 0.120], [0.700, 0.450], [0.385, 0.290]];

/** Fallback when the role count differs from ANCHORS: an arc, oldest → newest, no minor stars. */
const ARC = { p0: [0.20, 0.55], p1: [0.40, 0.18], p2: [0.72, 0.19] };

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** 'Jan 2026' → months since year 0 (NaN when unreadable). */
export function monthOf(str) {
  const m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/.exec(String(str || ''));
  if (!m || !(m[1].toLowerCase() in MONTHS)) return NaN;
  return Number(m[2]) * 12 + MONTHS[m[1].toLowerCase()];
}

/** The chapters in time order: { kind: 'role' | 'edu', key, data, a (start month), b (end month),
 *  status: 'upcoming' | 'current' | 'past' } — Education first in the list (the figure apart). */
export function chaptersOf(content, today = new Date()) {
  const now = today.getFullYear() * 12 + today.getMonth();
  const roles = (content.experience || []).filter((r) => r && Number.isFinite(monthOf(r.start)))
    .map((r, i) => {
      const a = monthOf(r.start), e = monthOf(r.end), b = Number.isFinite(e) ? e : now;
      return { kind: 'role', key: `role-${i}`, data: r, a, b, status: a > now ? 'upcoming' : b < now ? 'past' : 'current' };
    })
    .sort((x, y) => x.a - y.a);
  const edu = content.education ? [{ kind: 'edu', key: 'education', data: content.education, a: -Infinity, b: monthOf(content.education.end), status: 'current' }] : [];
  return [...edu, ...roles];
}

/** The whole figure for these chapters: { places: Map(chapter key → [x, y]), minor: [{ key, at }],
 *  chains: [[{ key, at, named }]], loose: [[x, y]] } (reference frame). */
export function figureOf(chapters) {
  const roles = chapters.filter((c) => c.kind === 'role');
  const edu = chapters.find((c) => c.kind === 'edu');
  const places = new Map();
  const n = roles.length;
  const fits = n === ANCHORS.length;
  roles.forEach((c, i) => {
    if (fits) { places.set(c.key, ANCHORS[i].slice()); return; }
    const t = n > 1 ? i / (n - 1) : 0.5, u = 1 - t, { p0, p1, p2 } = ARC;
    places.set(c.key, [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  });
  if (edu) places.set(edu.key, EDU_AT.slice());
  const keyOf = (k) => (/^r\d$/.test(k) ? (roles[+k.slice(1)] || {}).key : k === 'edu' ? edu && edu.key : k);
  const atOf = (k) => (places.has(k) ? places.get(k) : MINOR[k]);
  let chains;
  if (fits) {
    chains = CHAINS.map((ch) => ch.map(keyOf).filter((k) => k && atOf(k)).map((k) => ({ key: k, at: atOf(k), named: places.has(k) })));
  } else {
    chains = [roles.map((c) => ({ key: c.key, at: places.get(c.key), named: true }))];
    chains.push(['e1', 'e2', 'edu', 'e3', 'e4'].map(keyOf).filter((k) => k && atOf(k)).map((k) => ({ key: k, at: atOf(k), named: places.has(k) })));
  }
  const used = new Set(chains.flat().map((s) => s.key));
  const minor = Object.keys(MINOR).filter((k) => used.has(k)).map((k) => ({ key: k, at: MINOR[k] }));
  return { places, minor, chains, loose: LOOSE.map((p) => p.slice()) };
}

/** Back-compat: the named stars' places only. */
export function placesOf(chapters) { return figureOf(chapters).places; }
