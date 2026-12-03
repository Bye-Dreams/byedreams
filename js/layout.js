// World layout — the shared numbers every module agrees on.
// Units: metres. Y up. Water surface at y = 0. The camera looks toward −Z (out to sea), +X is right.
// Plain arrays everywhere so this file has no dependencies (usable from workers too).
// The cove's rock design lives in js/world/rocks-sdf.js and the beach profile in
// js/world/terrain-height.js; this file only holds what several modules must share.

export const WATER_LEVEL = 0;

const norm = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };

// ---------------------------------------------------------------- THE view (v4 — locked by art direction)
// The one fixed camera (docs/ART_BIBLE.md §2–4). A person standing on the dry sand of the cove
// (sand ≈ y 0.92 under the camera, eye 1.7 m above it), 45 m behind the great arch, looking out to sea:
// yaw +4° (a touch right of −Z, toward the beach curve), pitch +4°, vertical fov 50° at 16:9
// (≈ 79° horizontal, a natural 22 mm-equivalent wide angle). Nothing moves the camera at runtime.
// fov = vertical degrees at refAspect; the camera module keeps the HORIZONTAL framing constant on other
// desktop aspects (build geometry for aspects 4:3 … 21:9). ?cam=… overrides for dev screenshots only.
//   horizonY  — the sea horizon's height on screen at refAspect (0 = top, 1 = bottom); UI / loader motif.
export const VIEW = {
  position: [-2.5, 2.62, 17],
  target: [4.459, 9.596, -82.51],
  fov: 50,
  refAspect: 16 / 9,
  eyeHeight: 1.7,
  horizonY: 0.575,
};
// Small campfire: a stone ring + charred driftwood + one log seat on the dry sand, lower-right
// foreground (≈ 10 m from the camera, ~8 m above the waterline). Burns at dusk/night, cold embers by day.
// at[1] = 0 → place on the ground (env.heightAt).
export const CAMPFIRE = { at: [3.8, 0, 7.4], enabled: true };
// Storytelling objects (≈ 1–2 % of the frame together; scenery, never destinations; ART_BIBLE §5).
//   telescope  — vintage brass telescope on a wooden tripod standing on the flat top of a 3 m stepped rock
//                outcrop at the tip of the left rock shelf; `at` = tripod foot (on rock, used as is);
//                aimed at the open sea horizon in the middle of the arch (azimuth ≈ 3° right of straight out from
//                the tripod, 2.5° up), the gap between the Faroe island C2 and headland A (land-defs.js). Its
//                tube stays ~24° out of the camera's line of sight, so it reads in silhouette; aimed at C2
//                (az ≈ −15°) it pointed almost straight away from the viewer (an end-on stub; compared in
//                .snaps/v6d-pipeline/tele-compare.png). Silhouetted against C2 / the sky at x≈0.22 on screen.
//   sketchbook — a weathered, open sketchbook (+ pencil) on the flat top of a low rock in the lower-right
//                foreground, 6 m from the camera; `at` = book centre on the rock top; yaw in radians.
export const STORY = {
  telescope: { at: [-8.9, 3.1, 0.5], aimAt: [12, 22, -399], enabled: true },
  sketchbook: { at: [0.15, 1.22, 11.2], yaw: 0.75, enabled: true },
};

// ---------------------------------------------------------------- shoreline
// Mean waterline (y = 0) of the crescent beach as an [x, z] polyline, walking out to sea (z decreasing);
// sand lies to the LEFT of the walking direction, i.e. on the camera side (ART_BIBLE §4).
export const WATERLINE = [
  [-70, 15], [-30, 11], [-14, 7], [-6, 4.5], [-2, 3], [2, 1], [6, -2.5], [10, -7], [14, -12], [18, -18],
  [23, -27], [28, -38], [36, -53], [48, -72], [66, -92], [90, -108], [130, -124], [200, -150],
];

// ---------------------------------------------------------------- light directions (unit, TOWARD the light)
// Only used before the lighting module loads (env defaults, main's fallback light). The real time-of-day
// path is KEY_DIRS / sunDirAt in js/world/sky-palette.js.
export const LIGHT = {
  sunDay: norm(-0.326, 0.848, -0.418),  // ahead-left, 58° up
  sunSet: norm(0.224, 0.105, -0.969),   // low, az +13°: over headland A's tip, right of the open horizon
  moon: norm(-0.2, 0.276, -0.94),       // high over the Faroe island C2, left of the open horizon
};

// Extent of the shared ground / rock-distance maps (env.maps.*).
export const MAP_BOUNDS = { minX: -90, maxX: 90, minZ: -140, maxZ: 60 };

// ---------------------------------------------------------------- helpers
// Signed horizontal distance to WATERLINE (+ on the sand).
export function shoreSignedDistance(x, z) {
  let best = Infinity, sign = 1;
  for (let i = 0; i < WATERLINE.length - 1; i++) {
    const [ax, az] = WATERLINE[i], [bx, bz] = WATERLINE[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const ex = x - (ax + dx * t), ez = z - (az + dz * t), d2 = ex * ex + ez * ez;
    if (d2 < best) { best = d2; sign = dx * ez - dz * ex >= 0 ? 1 : -1; }
  }
  return sign * Math.sqrt(best);
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Cheap, smooth stand-in for the terrain (env.heightAt until the terrain module replaces it): the
// ART_BIBLE §4 beach profile (1:13 foreshore, berm, back-beach) and a seabed shelving to the open sea.
export function approxBeachHeight(x, z) {
  const s = shoreSignedDistance(x, z);
  if (s >= 0) return Math.min(s, 11) / 13 + Math.max(0, Math.min(s, 25) - 11) * 0.028 + Math.max(0, s - 25) * 0.012;
  const u = -s;
  let h = -0.075 * Math.min(u, 25) - 0.5 * smooth(25, 45, u);
  h += (-25 - h) * smooth(-90, -160, z);
  return h;
}
