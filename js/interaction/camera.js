// ─────────────────────────────────────────────────────────────────────────────
//  The fixed view — js/interaction/camera.js
//
//  "The world moves; the viewer doesn't." This module places the one camera at
//  layout.VIEW (docs/ART_BIBLE.md §2) and never moves it again: no intro flight,
//  no parallax, no drift, no drag, no zoom, no focus pulls. Only the PROJECTION
//  follows the window's aspect ratio, by the aspect policy below (lead decision A,
//  docs/PERFORMANCE.md §5.2). The reference is layout.VIEW at 16:9, vertical FOV 50°
//  (tanV0 = 0.4663, tanH0 = 0.8290); a = window width / height:
//
//    a < 1.34          tanV = 0.6187 (vertical FOV 63.5°, what the cove's rock mesh covers),
//                      tanH = tanV·a: the sides are cropped. A small horizontal lens shift
//                      (toward the middle of the three story objects, ref x 0.53) keeps the
//                      telescope and the campfire balanced; below a ≈ 0.93 they may leave the frame.
//    1.34 … 16/9       tanH = tanH0 (the art-directed horizontal framing), tanV = tanH0 / a.
//    16/9 … 2.4        tanV = max(tanH0 / a, tan 22.5°): the frame WIDENS instead of losing the
//                      arch's lintel (tanH = tanV·a, up to 0.994 at 2.4 = ref x −0.10 … 1.10), and an
//                      upward lens shift (≤ 0.1 NDC) keeps the lintel's lip near where it is at 16:9
//                      (y ≈ 0.04–0.05): the vertical FOV lost comes out of the foreground sand.
//    a > 2.4           the 2.4 picture, pillarboxed: the projection still spans the whole window
//                      (so camera.project() → window pixels stays true for the UI) but only the
//                      central 2.4 : 1 frame is shown — main.js clears the side bars to the page
//                      colour and post scissors the scene pass to the frame (env.view.frame).
//  Lens shift = camera.setViewOffset (an off-axis projection, like a shift lens: verticals stay
//  vertical, nothing moves in the world). Story objects (telescope, sketchbook, campfire) stay
//  inside x / y ∈ [0.05, 0.95] of the visible frame for 4:3 … 32:9; ?debug=1 checks it on every
//  apply and logs a warning when one leaves that safe frame.
//
//  Dev override: ?cam=x,y,z,tx,ty,tz[,fov] (fov = vertical degrees at VIEW.refAspect,
//  like VIEW.fov) replaces the pose for screenshots / studies. It is still static.
//  The depth range (near 0.5 m, far 6000 m) is set where main creates the camera.
//  Post may jitter camera.projectionMatrix for TAA inside its render (it restores it); apply()
//  only runs on resize, so the two never fight.
//
//  API (returned from create()):
//    apply()        re-applies the pose + the aspect policy (main calls it on resize before
//                   emitting 'resize', so listeners read fresh env.view); emits 'view:changed'
//                   when anything in env.view changed
//    view           the same object as env.view (read-only for others)
//    dispose()
//  env written: view = {
//      position:[x,y,z], target:[x,y,z],
//      vfov, hfov      degrees of the VISIBLE frame (hfov excludes pillarbox bars)
//      aspect          the window's aspect (= camera.aspect)
//      frameAspect     the visible frame's aspect (= aspect, or 2.4 when pillarboxed)
//      tanH, tanV      tangents of the visible frame's half angles
//      shift: [ox, oy] lens shift in NDC units: a direction (tx, ty) (tangents) lands at
//                      NDC (tx / tanHcam − ox, ty / tanV − oy); tanHcam = tanV · aspect
//      frame: {x0, x1, y0, y1}  the visible picture in window fractions (x0 > 0 when pillarboxed)
//      refRect: {x, y, w, h}    where the reference 16:9 frame (layout.VIEW, the posters) lies in
//                      window fractions — the loader can lay its poster / drawing exactly on it
//      horizonY        the sea horizon's height on screen (window fraction, 0 = top)
//    }
//               camRig = { state: 'fixed', fixed: true, focusDistance } (legacy readers only),
//               focus = 0 and uniforms.uFocus.value = 0 (there is no focus pull),
//               introDone = true on 'app:enter' (there is no intro).
//  env read:    camera, flags.cam, flags.debug, hotspots (debug check only)
//  events emitted: 'view:changed' {view} (whenever apply() changed env.view),
//                  'intro:done' {} (once, right after 'app:enter')
//  events handled: 'app:enter'
//  No update(): nothing here runs per frame.
// ─────────────────────────────────────────────────────────────────────────────
import { VIEW } from '../layout.js';

const DEG = Math.PI / 180;
const NARROW = 1.34;                     // below: vertical FOV clamped, sides cropped
const WIDE = 2.4;                        // above: pillarbox
const TAN_V_MIN = Math.tan(22.5 * DEG);  // vertical FOV never below 45° (the lintel stays in frame)
const LIP_NDC = 0.9;                     // the lintel's lip at 16:9 (y ≈ 0.05): wide frames keep it near there
const MAX_SHIFT = 0.1;                   // NDC; keeps every frame inside view-laid-out caches' 10 % margin
                                         // (the sky's cloud cache is laid out symmetric about the axis)
const STORY_MID = 0.53;                  // ref-frame x between the telescope (0.22) and the campfire (0.84)
const SAFE = [0.05, 0.95];               // story objects stay inside this part of the visible frame
const FOCUS_SUBJECT = [-2, 0, 3];        // the waterline at frame centre (ART_BIBLE §2) — a DOF focus hint only

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** The projection for a window of aspect `a` (pure; exported for tests / dev tools). */
export function policy(a, tanV0, refAspect = 16 / 9) {
  const tanH0 = tanV0 * refAspect;
  const tanVMax = tanH0 / NARROW;
  let tanV, frameAspect = a, ox = 0, oy = 0;
  if (a < NARROW) {
    tanV = tanVMax;
    // ref-frame width still visible (1 at a = 1.34); recentre toward the story objects as it shrinks
    const w = (tanV * a) / tanH0;
    const cx = 0.5 + (STORY_MID - 0.5) * clamp((1 - w) / 0.3, 0, 1);
    ox = Math.min(MAX_SHIFT, ((2 * cx - 1) * tanH0) / (tanV * a));
  } else if (a <= refAspect) {
    tanV = tanH0 / a;
  } else {
    frameAspect = Math.min(a, WIDE);
    tanV = Math.max(tanH0 / frameAspect, TAN_V_MIN);
    oy = Math.min(MAX_SHIFT, LIP_NDC * (tanV0 / tanV - 1));   // the lip stays near its 16:9 height (y 0.04–0.05)
  }
  return { tanV, tanH: tanV * frameAspect, tanHCam: tanV * a, frameAspect, ox, oy };
}

export async function create(ctx) {
  const { THREE, env, camera } = ctx;
  const c = env.flags.cam;

  const position = new THREE.Vector3(...(c ? c.slice(0, 3) : VIEW.position));
  const target = new THREE.Vector3(...(c ? c.slice(3, 6) : VIEW.target));
  const refFov = c && Number.isFinite(c[6]) && c[6] > 1 ? c[6] : VIEW.fov;
  const refAspect = VIEW.refAspect || 16 / 9;
  const tanV0 = Math.tan((refFov * DEG) / 2), tanH0 = tanV0 * refAspect;

  const view = {
    position: position.toArray(), target: target.toArray(),
    vfov: refFov, hfov: (2 * Math.atan(tanH0)) / DEG, aspect: refAspect, frameAspect: refAspect,
    tanH: tanH0, tanV: tanV0, shift: [0, 0],
    frame: { x0: 0, x1: 1, y0: 0, y1: 1 }, refRect: { x: 0, y: 0, w: 1, h: 1 },
    horizonY: VIEW.horizonY,
  };
  env.view = view;

  // Sea horizon on screen: a point far out along the camera's heading at the water level.
  const horizonPoint = new THREE.Vector3();
  function horizonScreenY() {
    const dx = target.x - position.x, dz = target.z - position.z;
    const l = Math.hypot(dx, dz) || 1;
    // 20 km out; the geometric horizon from 2.6 m is ~5.8 km, the dip below level is < 0.05°.
    horizonPoint.set(position.x + (dx / l) * 20000, 0, position.z + (dz / l) * 20000).project(camera);
    return Number.isFinite(horizonPoint.y) ? 0.5 - horizonPoint.y * 0.5 : VIEW.horizonY;
  }

  let signature = '';
  function apply() {
    const a = camera.aspect > 0 ? camera.aspect : innerWidth / Math.max(1, innerHeight);
    const p = policy(a, tanV0, refAspect);
    camera.position.copy(position);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.fov = (2 * Math.atan(p.tanV)) / DEG;
    camera.aspect = a;
    if (p.ox || p.oy) {
      // setViewOffset(fullW, fullH, x, y, w, h) sets aspect = fullW / fullH and moves the window by x / y
      // in those units: x = ox · W / 2 shifts the frame right by ox NDC units, y = −oy · H / 2 up by oy.
      const W = 1000 * a, H = 1000;
      camera.setViewOffset(W, H, (p.ox * W) / 2, (-p.oy * H) / 2, W, H);
    } else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    const half = p.frameAspect / a / 2;   // half the visible frame's width, in window fractions
    Object.assign(view, {
      vfov: camera.fov,
      hfov: (2 * Math.atan(p.tanH)) / DEG,
      aspect: a,
      frameAspect: p.frameAspect,
      tanH: p.tanH, tanV: p.tanV,
      shift: [p.ox, p.oy],
      horizonY: horizonScreenY(),
    });
    Object.assign(view.frame, { x0: 0.5 - half, x1: 0.5 + half, y0: 0, y1: 1 });
    // the 16:9 reference frame: NDC x = ±tanH0 / tanHCam − ox, NDC y = ±tanV0 / tanV − oy
    const rx = tanH0 / p.tanHCam, ry = tanV0 / p.tanV;
    Object.assign(view.refRect, { x: 0.5 * (1 - rx - p.ox), y: 0.5 * (1 - ry + p.oy), w: rx, h: ry });

    const sig = [view.vfov, view.hfov, a, p.ox, p.oy].map(r4).join('|');
    if (sig !== signature) {
      signature = sig;
      if (env.flags.debug) checkStory();
      env.emit('view:changed', { view });
    }
  }

  // Dev check (?debug=1): the three story objects inside the safe part of the visible frame.
  const probe = new THREE.Vector3();
  function checkStory() {
    const list = Array.isArray(env.hotspots) ? env.hotspots : [];
    if (!list.length || view.frameAspect < 1.3) return;   // narrower windows may crop them (policy)
    const out = [];
    for (const h of list) {
      const at = h && (h.anchor || (h.proxy && h.proxy.position));
      if (!at) continue;
      probe.copy(at).project(camera);
      const x = (probe.x * 0.5 + 0.5 - view.frame.x0) / (view.frame.x1 - view.frame.x0), y = 0.5 - probe.y * 0.5;
      if (x < SAFE[0] || x > SAFE[1] || y < SAFE[0] || y > SAFE[1]) out.push(`${h.id} (${x.toFixed(3)}, ${y.toFixed(3)})`);
    }
    if (out.length) console.warn(`[camera] story objects outside the safe frame at aspect ${view.aspect.toFixed(3)}:`, out.join(', '));
  }

  apply();

  // Nothing ever pulls focus; keep the legacy fields neutral so older readers stay sane.
  env.focus = 0;
  if (env.uniforms.uFocus) env.uniforms.uFocus.value = 0;
  const rig = { state: 'fixed', fixed: true, focusDistance: position.distanceTo(new THREE.Vector3(...FOCUS_SUBJECT)) };
  env.camRig = rig;

  // There is no intro: entering is immediate.
  function onEnter() {
    if (env.introDone) return;
    env.introDone = true;
    env.emit('intro:done', {});
    if (env.flags.debug) checkStory();   // the hotspots exist by now
  }
  const offs = [env.on('app:enter', onEnter)];
  if (env.entered) onEnter();

  return {
    apply,
    view,
    dispose() {
      offs.forEach((off) => off());
      if (env.camRig === rig) env.camRig = null;
    },
  };
}
