// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — layout (js/world/painted/layout.js, v11b, owner: cove builder).
//  One fixed camera; every part of the scene is placed from the composition of the owner's reference 36
//  (a GUIDE only: none of its pixels are used). Positions are authored in the 16:9 reference frame
//  (1600 x 900 px, "frame px") and turned into world points through the fixed camera, so the land, the
//  tree, the rocks and the shore sit where 36 draws them while being real 3D.
//
//  World: metres, y up, the camera at (0, EYE, 0) looking toward −z, pitched up PITCH. Sea level y = 0.
//  frame px ↔ world: toWorld(sx, sy, h) intersects the camera ray with the plane y = h;
//  atDistance(sx, sy, d) is the point at distance d (along −z) on that ray; project(p) → frame px.
// ─────────────────────────────────────────────────────────────────────────────
export const EYE = 4.0;                 // camera height above the sea (m)
export const PITCH = 6.33;              // degrees up: the sea horizon at 0.619 of the 16:9 frame
export const FOV = 50;                  // vertical degrees at 16:9
export const FW = 1600, FH = 900;       // the reference frame (px)
export const FOCAL = (FH / 2) / Math.tan((FOV / 2) * Math.PI / 180);   // ≈ 965 px per unit tangent
export const HORIZON_Y = 557;           // frame px

const P = PITCH * Math.PI / 180, CP = Math.cos(P), SP = Math.sin(P);

/** world point → frame px {x, y, d} (d = depth along the view axis) */
export function project(x, y, z) {
  const h = y - EYE, d = -z;
  const zc = h * SP + d * CP, yc = h * CP - d * SP;
  return { x: FW / 2 + (FOCAL * x) / zc, y: FH / 2 - (FOCAL * yc) / zc, d: zc };
}

/** the camera ray through frame px (sx, sy) → unit direction [x, y, z] */
export function rayDir(sx, sy) {
  const xc = (sx - FW / 2) / FOCAL, yc = (FH / 2 - sy) / FOCAL;
  // camera basis: right (1,0,0), up (0, CP, SP), forward (0, SP, −CP)
  const x = xc, y = yc * CP + SP, z = yc * SP - CP;
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

/** frame px → world point on the plane y = h (null above the horizon of that plane) */
export function toWorld(sx, sy, h = 0) {
  const r = rayDir(sx, sy);
  if (r[1] >= -1e-6 && h <= EYE) return null;
  const t = (h - EYE) / r[1];
  return [r[0] * t, EYE + r[1] * t, r[2] * t];
}

/** frame px → world point whose distance along −z is d */
export function atDistance(sx, sy, d) {
  const r = rayDir(sx, sy);
  const t = d / -r[2];
  return [r[0] * t, EYE + r[1] * t, r[2] * t];
}

/** the camera pose (painted index.js options.view) */
export const VIEW = {
  position: [0, EYE, 0],
  target: [0, EYE + 100 * Math.tan(P), -100],
  fov: FOV,
};

// ---- the composition (frame px at 16:9, read from reference 36 + 69.6 px of extra sky above it) ----
export const MOON = { x: 1350, y: 170 };          // a thin crescent, top right
export const TREE = { base: [372, 392], crown: [425, 300] };   // trunk foot on the cliff top, crown centre
export const TELESCOPE = { x: 1372, y: 742 };     // on the dark rock at the lower right
