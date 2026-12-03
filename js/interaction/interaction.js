// ─────────────────────────────────────────────────────────────────────────────
//  Pointer interaction — js/interaction/interaction.js
//
//  Turns the pointer into intents. It never moves the camera and never routes:
//  the UI owns sections, history and labels (ARCHITECTURE §10–11).
//    • hover   on pointer move (at most one pick per animation frame) the optional
//              storytelling hotspots are raycast through their invisible proxies on
//              LAYERS.HOTSPOT → env.hover, 'hotspot:hover' {id|null} on change,
//              hotspot.setHover(on) if present, and a pointer cursor on the canvas.
//    • click   a press + release on the canvas (≤ 6 px, ≤ 500 ms; a touch tap counts)
//              on a hotspot → 'section:request' {id: hotspot.section};
//              otherwise on visible water → 'water:click' {point:[x,y,z]}.
//    • horizon (v9) the middle of the open sea horizon opens Contact: a SCREEN-SPACE hotspot
//              ({id: 'horizon', section: 'contact', screen() → {x, y, hw, hh} px, cue: 'horizon'}),
//              pushed into env.hotspots here. Its point is fixed in the world (HORIZON.az, 20 km out
//              at sea level, like camera.js's horizon), so projected through the fixed camera it
//              tracks the real horizon at any window size; its box scales with the 16:9 reference
//              frame (env.view.refRect) and stays inside the open water between the far headlands,
//              clear of the golden sun's glitter path (right) and the blue-hour moon (left). The
//              proxies (the telescope, the sketchbook → Notes; v11 pass 4: also the exterior palms → Notes,
//              from vegetation.js) are tried first. (The campfire has no hotspot since v10: it opens
//              nothing.) Hover: the pointer cursor,
//              'Contact' on a hairline and a faint brightening of the horizon line (labels.js).
//    • keys    every story object (and the horizon) is a focusable, invisible button in #story-keys
//              (inside #ui-root, after the header in tab order): focus = hover (the object's catch-
//              light / the horizon cue + the label: the visible focus), Enter / Space opens its
//              section. Hidden until the scene is entered and while a section is open.
//  Picking pauses while the content overlay covers most of the scene
//  (env.overlay ≥ 0.5), while a section world pauses the cove or is a full world (env.world,
//  js/worlds/worlds.js), or the pointer is over UI (the event target is not the canvas).
//  A hotspot whose section has nothing to show (content-helpers sectionAvailable(): today Notes
//  with no visible note) is scenery only: no hover, no cursor, no click.
//  Occlusion: hotspots and water hidden behind rock (env.rockSDF, when a sibling
//  provides one) or behind the sand (env.heightAt) do not respond.
//
//  API: { dispose() } (no per-frame update: picking runs in its own rAF callback, so
//       it still works while main holds or throttles rendering).
//  env written: pointer {ndc, x, y, down, overUI, inside} (mutated in place),
//               hover (hotspot id | null)
//               hotspots (+ the horizon entry, removed on dispose)
//  env read:    camera, view (refRect), hotspots [{id, section, object, proxy, setHover?}], overlay,
//               world, activeSection, entered, rockSDF, heightAt, waterHeightAt, isTouch; ctx.content
//               (section availability and titles)
//  events emitted: hotspot:hover {id|null}, section:request {id}, water:click {point}
//  events handled: section:changed {id|null} (clears hover; env.activeSection itself is kept by env.js),
//                  app:enter (shows the story keys), resize / view:changed (re-places them)
// ─────────────────────────────────────────────────────────────────────────────
import { LAYERS } from '../env.js';
import { approxBeachHeight } from '../layout.js';
import { clamp } from '../lib/util.js';
import { sectionAvailable } from '../ui/content-helpers.js';

const CLICK = { maxMove: 6, maxTime: 500 };
const PICK_OVERLAY_MAX = 0.5;   // no hover / clicks while content covers at least this much of the scene
const WATER_MAX_DIST = 400;     // metres; farther water is a few pixels — no ripple worth sending
// The sea-horizon prompt (→ Contact). az: world azimuth (atan2(x, −z), degrees) of the middle of the open
// water between the far headlands as the fixed camera sees it (screen x ≈ 0.497 of the 16:9 frame; the
// camera's heading is 4.0°). halfW / halfH: the hit box, as fractions of the 16:9 reference frame's width /
// height (≈ ±67 × ±14 px at 1600×900: well inside the ≈ 230 px of open horizon, off the sun's glitter
// path at x ≈ 0.59 and the moon at x ≈ 0.25), never under minHH px tall.
const HORIZON = { az: 3.75, dist: 20000, halfW: 0.042, halfH: 0.016, minHH: 9 };

export async function create(ctx) {
  const { THREE, env, camera, renderer, content } = ctx;
  const canvas = renderer.domElement;
  const available = (section) => { try { return sectionAvailable(content, section); } catch { return true; } };
  const pointer = env.pointer;

  // ---- world queries (siblings may be absent or mid-change: never let them throw into us)
  const world = {
    height(x, z) {
      try { const h = env.heightAt(x, z); return Number.isFinite(h) ? h : approxBeachHeight(x, z); } catch { return approxBeachHeight(x, z); }
    },
    water(x, z) {
      try { const h = env.waterHeightAt(x, z); return Number.isFinite(h) ? h : 0; } catch { return 0; }
    },
    rock(x, y, z) {
      try { const d = env.rockSDF(x, y, z); return Number.isFinite(d) ? d : 1e3; } catch { return 1e3; }
    },
  };

  // True when rock or sand lies on the segment o → o + d·maxDist. Sphere-traces the rock SDF
  // (bounded step count) and samples the ground every ≤ 1 m near the eye, ≤ 4 m further out.
  function occluded(o, d, maxDist) {
    let t = 0.3;
    for (let i = 0; i < 96 && t < maxDist; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < world.height(x, z) - 0.02) return true;
      const s = world.rock(x, y, z);
      if (s < 0.05) return true;
      t += clamp(s * 0.9, 0.25, t < 20 ? 1 : 4);
    }
    return false;
  }

  // ---- picking --------------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(LAYERS.HOTSPOT);
  const hits = [];
  const proxies = [];
  const owners = new Map();

  function isShown(obj) {
    for (let o = obj; o; o = o.parent) if (o.visible === false) return false;
    return true;
  }
  function collectProxies() {
    proxies.length = 0;
    owners.clear();
    const list = Array.isArray(env.hotspots) ? env.hotspots : [];
    for (const h of list) {
      if (!h || !h.section || !h.proxy || !h.proxy.isObject3D) continue;
      if (!available(h.section)) continue;                   // e.g. Notes without a visible note
      if (h.object && !isShown(h.object)) continue;          // hidden storytelling object: not pickable
      proxies.push(h.proxy);
      owners.set(h.proxy, h);
    }
  }
  // ---- the sea horizon (→ Contact): a screen-space hotspot ------------------------------------------
  const hzAt = new THREE.Vector3();
  {
    const az = HORIZON.az * Math.PI / 180;
    hzAt.set(camera.position.x + Math.sin(az) * HORIZON.dist, 0, camera.position.z - Math.cos(az) * HORIZON.dist);
  }
  const hzV = new THREE.Vector3();
  /** The prompt's box in window px { x, y, hw, hh } (x, y = the point on the horizon), or null. */
  function horizonBox() {
    camera.updateMatrixWorld();
    hzV.copy(hzAt).project(camera);
    if (!Number.isFinite(hzV.x) || !Number.isFinite(hzV.y) || Math.abs(hzV.x) > 1 || Math.abs(hzV.y) > 1) return null;
    const W = innerWidth, H = innerHeight, ref = (env.view && env.view.refRect) || { w: 1, h: 1 };
    return {
      x: (hzV.x * 0.5 + 0.5) * W, y: (0.5 - hzV.y * 0.5) * H,
      hw: HORIZON.halfW * (ref.w || 1) * W, hh: Math.max(HORIZON.minHH, HORIZON.halfH * (ref.h || 1) * H),
    };
  }
  const horizon = {
    id: 'horizon', section: 'contact', title: 'Horizon', object: null, proxy: null,
    anchor: hzAt.clone(), center: hzAt.clone(), radius: 0,
    screen: horizonBox, cue: 'horizon',
    setHover() { /* the cue is drawn with the UI label (labels.js) */ }, setActive() {},
  };
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  if (!env.hotspots.some((x) => x && x.id === 'horizon')) env.hotspots.push(horizon);
  function pickScreen() {
    if (!pointer.inside) return null;
    for (const h of env.hotspots) {
      if (!h || typeof h.screen !== 'function' || !h.section || !available(h.section)) continue;
      const b = h.screen();
      if (b && Math.abs(pointer.x - b.x) <= b.hw && Math.abs(pointer.y - b.y) <= b.hh) return h;
    }
    return null;
  }

  function ownerOf(obj) {
    for (let o = obj; o; o = o.parent) { const h = owners.get(o); if (h) return h; }
    return null;
  }
  function aim(ndc) {
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  }
  // The hotspot under the ray (nearest proxy hit that rock / sand does not hide).
  function pickHotspot() {
    collectProxies();
    if (proxies.length) {
      for (const p of proxies) p.updateWorldMatrix(true, false);
      hits.length = 0;
      raycaster.intersectObjects(proxies, true, hits);
      for (const hit of hits) {
        const h = ownerOf(hit.object);
        if (!h) continue;
        if (!occluded(raycaster.ray.origin, raycaster.ray.direction, hit.distance - 0.4)) return h;
        break;
      }
    }
    return pickScreen();
  }
  // Open water under the ray: below the swell surface, over a seabed (not sand), not hidden.
  const waterHit = new THREE.Vector3();
  function pickWater() {
    const { origin: o, direction: d } = raycaster.ray;
    if (d.y > -1e-4) return null;
    let t = -o.y / d.y;
    if (!(t > 0) || t > WATER_MAX_DIST) return null;
    t = (world.water(o.x + d.x * t, o.z + d.z * t) - o.y) / d.y;   // refine against the swell
    if (!(t > 0)) return null;
    waterHit.copy(o).addScaledVector(d, t);
    if (world.height(waterHit.x, waterHit.z) >= waterHit.y - 0.05) return null;   // dry sand / rock top
    return occluded(o, d, t - 0.3) ? null : waterHit;
  }

  const callHotspot = (h, on) => {
    if (!h || typeof h.setHover !== 'function') return;
    try { h.setHover(on); } catch (err) { console.warn(`[interaction] hotspot ${h.id}.setHover threw:`, err); }
  };

  // ---- hover state ------------------------------------------------------------------------------
  let hovered = null;           // hotspot object
  let cursorSet = false;        // whether this module put the pointer cursor on the canvas
  function setHover(h) {
    if (h === hovered) return;
    callHotspot(hovered, false);
    hovered = h;
    env.hover = h ? h.id : null;
    callHotspot(h, true);
    env.emit('hotspot:hover', { id: env.hover });
    if (h && !cursorSet) { canvas.style.cursor = 'pointer'; cursorSet = true; }
    if (!h && cursorSet) { canvas.style.cursor = ''; cursorSet = false; }
  }

  // A world that pauses or replaces the cove (js/worlds/worlds.js) owns the pointer.
  const worldUp = () => !!(env.world && (env.world.kind === 'full' || env.world.cove === 'paused'));
  const canPick = () => !((Number(env.overlay) || 0) >= PICK_OVERLAY_MAX) && !worldUp();

  // At most one hover pick per animation frame, only after the pointer moved.
  let pickQueued = false, mouseLike = !env.isTouch;
  function pickHover() {
    pickQueued = false;
    const ok = mouseLike && pointer.inside && !pointer.overUI && !pointer.down && canPick();
    setHover(ok ? (aim(pointer.ndc), pickHotspot()) : null);
  }
  function queuePick() {
    if (pickQueued) return;
    pickQueued = true;
    requestAnimationFrame(pickHover);
  }

  // ---- pointer events -----------------------------------------------------------------------------
  const press = { id: null, x: 0, y: 0, t: 0, moved: 0 };
  function track(e) {
    const r = canvas.getBoundingClientRect();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.ndc.set(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1);
    pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    pointer.overUI = e.target !== canvas;
  }
  function onMove(e) {
    track(e);
    mouseLike = e.pointerType !== 'touch';
    if (press.id === e.pointerId) press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y));
    queuePick();
  }
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    track(e);
    mouseLike = e.pointerType !== 'touch';
    if (press.id !== null) { press.id = null; return; }      // a second finger: never a click
    Object.assign(press, { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
    pointer.down = true;
  }
  function onUp(e) {
    if (press.id !== e.pointerId) return;
    track(e);
    const click = e.type === 'pointerup' && press.moved <= CLICK.maxMove && performance.now() - press.t <= CLICK.maxTime;
    press.id = null;
    pointer.down = false;
    if (click && !pointer.overUI && canPick()) handleClick();
    queuePick();
  }
  function onLeave(e) {
    if (e.relatedTarget) return;            // moved onto another element of the page
    pointer.inside = false;
    queuePick();
  }
  function onBlur() {
    press.id = null;
    pointer.down = false;
    pointer.inside = false;
    setHover(null);
  }

  function handleClick() {
    aim(pointer.ndc);
    const h = pickHotspot();
    if (h) { env.emit('section:request', { id: h.section }); return; }
    const w = pickWater();
    if (w) env.emit('water:click', { point: [w.x, w.y, w.z] });
  }

  // ---- keyboard: one invisible button per story object (see the header) ----------------------------------
  const titleOf = (id) => (((content && content.sections) || []).find((x) => x.id === id) || {}).title || id;
  const keysEl = document.createElement('div');
  keysEl.id = 'story-keys';
  Object.assign(keysEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '16' });
  const keys = [];
  const keyV = new THREE.Vector3();
  function placeKey(k) {
    const h = k.h;
    let x, y, r = 24;
    if (typeof h.screen === 'function') {
      const b = h.screen();
      if (!b) return;
      x = b.x; y = b.y; r = Math.max(b.hh, 12);
      k.el.style.width = `${Math.round(2 * b.hw)}px`;
    } else {
      if (!h.center) return;
      camera.updateMatrixWorld();
      keyV.copy(h.center).project(camera);
      x = (keyV.x * 0.5 + 0.5) * innerWidth; y = (0.5 - keyV.y * 0.5) * innerHeight;
      k.el.style.width = `${2 * r}px`;
    }
    k.el.style.height = `${Math.round(2 * r)}px`;
    k.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
  }
  function buildKeys() {
    for (const k of keys.splice(0)) k.el.remove();
    for (const h of env.hotspots) {
      if (!h || !h.section || !available(h.section)) continue;
      if (h.object && !isShown(h.object)) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'story-key';
      el.dataset.hotspot = h.id;
      el.setAttribute('aria-label', `${titleOf(h.section)} (${String(h.title || h.id).toLowerCase()})`);
      // invisible: the object's own hover (catch-light / horizon cue + its label) is the focus indicator
      Object.assign(el.style, {
        position: 'absolute', left: '0', top: '0', margin: '0', padding: '0', border: '0', background: 'none',
        opacity: '0', outline: 'none', pointerEvents: 'none', cursor: 'default',
      });
      el.addEventListener('focus', () => setHover(h));
      el.addEventListener('blur', () => { if (hovered === h) setHover(null); });
      el.addEventListener('click', () => env.emit('section:request', { id: h.section }));
      keysEl.append(el);
      const k = { h, el };
      keys.push(k);
      placeKey(k);
    }
  }
  const placeKeys = () => { for (const k of keys) placeKey(k); };
  let entered = !!env.entered;
  const syncKeys = () => { keysEl.hidden = !entered || !!env.activeSection; };
  {
    const labelsEl = document.getElementById('labels');
    if (labelsEl && labelsEl.parentNode) labelsEl.after(keysEl);
    else (document.getElementById('ui-root') || document.body).append(keysEl);
  }
  buildKeys();
  syncKeys();

  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('pointerout', onLeave);
  addEventListener('blur', onBlur);

  const offs = [
    env.on('section:changed', () => {
      setHover(null);
      queuePick();
      syncKeys();
    }),
    env.on('app:enter', () => { entered = true; syncKeys(); placeKeys(); }),
    env.on('resize', placeKeys),
    env.on('view:changed', placeKeys),
  ];

  return {
    dispose() {
      offs.forEach((off) => off());
      canvas.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      removeEventListener('pointerout', onLeave);
      removeEventListener('blur', onBlur);
      setHover(null);
      keysEl.remove();
      const i = env.hotspots.indexOf(horizon);
      if (i >= 0) env.hotspots.splice(i, 1);
    },
  };
}
