// Cove soundscape: where things are, as heard from the one fixed listener (layout.VIEW).
//
//   LISTENER                     [x, y, z] = layout.VIEW.position (the camera never moves)
//   spatial(pos)  -> { d, az, pan, cutoff }   distance (m), azimuth (rad, + = right), equal-power pan,
//                                             air-absorption low-pass cutoff (Hz)
//   distanceGain(d, ref, rolloff)             inverse-distance gain beyond ref (Infinity = designed level)
//   findWaterline(heightAt, azimuths)         near waterline points for the swash voices (see below)
//   paintedWaterline(points?)                 v11: the painted cove's shore (reference 36, or the cove's own
//                                             env.shoreline points) in the same form
//   setListener(position, target)             v11: the painted cove's camera pose (default: layout.VIEW)
//
// No dependencies besides layout.js, so the graph, the layers and the preview share it.
import { VIEW } from '../layout.js';

export const LISTENER = [...VIEW.position];
const FWD = [0, -1], RIGHT = [1, 0];              // horizontal (x, z) view direction and its right
/** v11: where the listener stands and looks (the camera of the cove this page shows; it never moves).
 *  Mutates LISTENER / FWD / RIGHT in place, so every importer sees it; call before a SoundGraph is built.
 *  The classic cove keeps layout.VIEW (the default); the painted cove passes its own camera pose, so the
 *  positions in its 'wave:break' events (its world metres) are heard where they are seen. */
export function setListener(position, target) {
  if (!Array.isArray(position) || !Array.isArray(target) || position.length < 3 || target.length < 3) return false;
  if (![...position, ...target].every((v) => Number.isFinite(+v))) return false;
  for (let i = 0; i < 3; i++) LISTENER[i] = +position[i];
  const fx = target[0] - position[0], fz = target[2] - position[2], l = Math.hypot(fx, fz);
  if (!(l > 1e-6)) return false;
  FWD[0] = fx / l; FWD[1] = fz / l;
  RIGHT[0] = -FWD[1]; RIGHT[1] = FWD[0];
  return true;
}
setListener(VIEW.position, VIEW.target);
/** the current pose as [position, target] (setListener's arguments; the offline preview restores it) */
export const listenerPose = () => [[...LISTENER], [LISTENER[0] + FWD[0] * 100, LISTENER[1], LISTENER[2] + FWD[1] * 100]];

export function spatial(pos) {
  const rx = pos[0] - LISTENER[0], ry = pos[1] - LISTENER[1], rz = pos[2] - LISTENER[2];
  const d = Math.max(0.5, Math.hypot(rx, ry, rz));
  const az = Math.atan2(rx * RIGHT[0] + rz * RIGHT[1], rx * FWD[0] + rz * FWD[1]);
  return {
    d, az,
    pan: Math.max(-1, Math.min(1, Math.sin(az) * 0.9)),
    // ~ISO 9613 air absorption (70 % RH) folded into one gentle low-pass: ≈12 kHz at 15 m, 6 kHz at
    // 100 m, 2.5 kHz at 300 m.
    cutoff: 15000 / (1 + d / 60),
  };
}

export const distanceGain = (d, ref, rolloff = 1) => (ref === Infinity ? 1 : Math.pow(ref / Math.max(ref, d), rolloff));

// Horizontal unit direction at `deg` degrees from the view direction (+ = right).
function ray(deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [FWD[0] * c + RIGHT[0] * s, FWD[1] * c + RIGHT[1] * s];
}

// The mean waterline (y = 0) of the cove, docs/ART_BIBLE.md §4 — the fallback when env.heightAt is not
// (yet) the new beach.
const WATERLINE = [[-30, 11], [-14, 7], [-6, 4.5], [-2, 3], [2, 1], [6, -2.5], [10, -7], [14, -12], [18, -18], [23, -27], [28, -38], [36, -53]];

function hitPolyline(dir) {
  let best = Infinity;
  for (let i = 0; i < WATERLINE.length - 1; i++) {
    const [ax, az] = WATERLINE[i], [bx, bz] = WATERLINE[i + 1];
    const ex = bx - ax, ez = bz - az, den = dir[0] * ez - dir[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = ax - LISTENER[0], wz = az - LISTENER[2];
    const s = (wx * ez - wz * ex) / den, u = (wx * dir[1] - wz * dir[0]) / den;
    if (s > 0 && u >= 0 && u <= 1) best = Math.min(best, s);
  }
  return best;
}

// Where the swash happens for each azimuth (degrees from the view direction): march along the ray
// over env.heightAt until the ground drops below the water; trust it only if the listener stands on
// sand and the hit is plausibly near, else intersect the ART_BIBLE polyline.
//   -> [{ pos: [x, 0.05, z], az, d, source: 'terrain' | 'layout' }]
export function findWaterline(heightAt, azimuths = [-44, -20, 2, 17, 23.5]) {
  let usable = false;
  try { usable = typeof heightAt === 'function' && heightAt(LISTENER[0], LISTENER[2]) > 0.2; } catch { usable = false; }
  return azimuths.map((deg) => {
    const dir = ray(deg);
    let s = Infinity, source = 'layout';
    if (usable) {
      for (let r = 3; r <= 110; r += 0.5) {
        let h = 1;
        try { h = heightAt(LISTENER[0] + dir[0] * r, LISTENER[2] + dir[1] * r); } catch { break; }
        if (h < 0) { if (r >= 6) { s = r; source = 'terrain'; } break; }
      }
    }
    if (!Number.isFinite(s)) s = hitPolyline(dir);
    if (!Number.isFinite(s)) s = 16;
    return { pos: [LISTENER[0] + dir[0] * s, 0.05, LISTENER[2] + dir[1] * s], az: deg, d: s, source };
  });
}

// v11: the painted cove (owner plate 36, js/world/painted/) has no height field the sound can march over.
// Its beach curves in from the left of centre (further) to the lower right (nearer), where the waves break
// on screen: [azimuth (deg, + = right), distance (m)] along it, the same listener and form as findWaterline.
/** v11: the point `s` m away at `deg` degrees from the view direction (+ = right), `y` m up */
export function around(deg, s, y = 0.05) {
  const dir = ray(deg);
  return [LISTENER[0] + dir[0] * s, y, LISTENER[2] + dir[1] * s];
}
// v11 pass 2 (the built blue-hour cove): reference 36's breakers run from just left of centre (far) to the
// right edge (near); the listener is the painted camera (setListener) when audio.js builds the graph.
const PAINTED_SHORE = [[-10, 30], [0, 23], [10, 18], [21, 15], [34, 14]];
export function paintedWaterline(points) {
  const fromCove = shorelineOf(points);
  if (fromCove) return fromCove;
  return PAINTED_SHORE.map(([deg, s]) => {
    const dir = ray(deg);
    return { pos: [LISTENER[0] + dir[0] * s, 0.05, LISTENER[2] + dir[1] * s], az: deg, d: s, source: 'painted' };
  });
}
// The cove's own waterline, when it publishes one (env.shoreline: [[x, y, z], …] in its world metres, the
// mean waterline left → right as seen): five voices spread over its visible part (|azimuth| ≤ 45°, ≤ 120 m).
function shorelineOf(points) {
  if (!Array.isArray(points)) return null;
  const pts = points.filter((p) => Array.isArray(p) && p.length >= 3 && p.every((v) => Number.isFinite(+v)))
    .map((p) => { const s = spatial(p); return { pos: [+p[0], 0.05, +p[2]], az: (s.az * 180) / Math.PI, d: s.d, source: 'cove' }; })
    .filter((p) => Math.abs(p.az) <= 45 && p.d <= 120)
    .sort((a, b) => a.az - b.az);
  if (pts.length < 3) return null;
  return [0, 0.25, 0.5, 0.75, 1].map((u) => pts[Math.round(u * (pts.length - 1))]);
}
