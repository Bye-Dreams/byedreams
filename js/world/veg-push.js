// The pointer's push on the cove's grass and plants (v11n, BRIEF_V11 Part Q: "when I push the leaves or whatever, they
// should sway a bit more ... depending on the speed of my cursor ... sway back naturally, not sharp returns").
//
// The cursor is followed onto the ground (a ray from the camera marched to the terrain). Its speed over the ground
// drives a 2D damped spring (a displacement D and velocity V in world x, z): a fast sweep gives a bigger impulse along
// the sweep, a still or absent cursor gives none; the spring then sways back with a gentle overshoot and settles over
// ~2 s (period ≈ 1.8 s, damping ratio 0.35). veg-materials.js windOffset adds D to the plants within the push radius
// round the cursor's ground point (tips most, roots pinned), so a sweep runs through the grass and swings back.
// No light, no marker. Held at rest under reduced motion / Still.
//
//   createPointerPush(env, heightAt) → { update(dt), dispose() }
//   writes env.uniforms.uVegPush (centre x, z, radius m, centre y) and uVegPushD (D.x, D.y, 0, 0)
import * as THREE from 'three';

const OMEGA = (2 * Math.PI) / 1.8;   // spring's natural frequency (rad / s)
const ZETA = 0.35;                   // damping ratio: a gentle overshoot
const RADIUS = 1.6;                  // m round the cursor's ground point
const IMPULSE = 0.35;                // m/s of spring velocity per m/s of cursor speed over the ground, per second
const DMAX = 0.2;                    // m: the largest sway

export function createPointerPush(env, heightAt) {
  if (!env.uniforms.uVegPush) env.uniforms.uVegPush = { value: new THREE.Vector4(0, 0, RADIUS, -99) };
  if (!env.uniforms.uVegPushD) env.uniforms.uVegPushD = { value: new THREE.Vector4(0, 0, 0, 0) };
  const P = env.uniforms.uVegPush.value, PD = env.uniforms.uVegPushD.value;
  P.z = RADIUS;
  const ndc = new THREE.Vector2();
  let moved = false, inside = false;
  const onMove = (e) => {
    const c = env.renderer && env.renderer.domElement;
    const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    ndc.set(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1);
    inside = Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
    moved = true;
  };
  const onLeave = () => { inside = false; };
  addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  const ray = new THREE.Raycaster();
  const g = new THREE.Vector3(), gPrev = new THREE.Vector3();
  let have = false;
  const D = new THREE.Vector2(), V = new THREE.Vector2();
  // the cursor's ground point: march the camera ray until it passes under the terrain, then refine
  function ground(out) {
    if (!env.camera) return false;
    ray.setFromCamera(ndc, env.camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let t0 = 0.5, t = 0.5;
    for (let i = 0; i < 120; i++) {
      t = t0 + 0.35 * i * (1 + i * 0.02);
      if (t > 60) return false;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y <= heightAt(x, z)) break;
      if (i === 119) return false;
    }
    let lo = Math.max(0.5, t - 0.8), hi = t;
    for (let k = 0; k < 8; k++) {
      const m = (lo + hi) / 2, x = o.x + d.x * m, z = o.z + d.z * m;
      if (o.y + d.y * m <= heightAt(x, z)) hi = m; else lo = m;
    }
    out.set(o.x + d.x * hi, o.y + d.y * hi, o.z + d.z * hi);
    return true;
  }
  return {
    update(dtIn) {
      const dt = Math.min(0.05, Math.max(0, Number(dtIn) || 0));
      const still = env.reducedMotion || env.motion === 'still';
      if (moved && inside && !still) {
        moved = false;
        if (ground(g)) {
          if (have && dt > 0) {
            // the cursor's ground velocity (capped), as an impulse along the sweep
            const vx = (g.x - gPrev.x) / Math.max(dt, 1 / 120), vz = (g.z - gPrev.z) / Math.max(dt, 1 / 120);
            const sp = Math.hypot(vx, vz), k = sp > 8 ? 8 / sp : 1;
            if (Math.hypot(g.x - gPrev.x, g.z - gPrev.z) < 3) V.x += vx * k * IMPULSE * dt * 3, V.y += vz * k * IMPULSE * dt * 3;
          }
          // the push follows the cursor smoothly (no jump of its centre when the cursor jumps)
          const f = have ? Math.min(1, dt * 10) : 1;
          P.x += (g.x - P.x) * f; P.y += (g.z - P.y) * f; P.w += (g.y - P.w) * (have ? f : 1);
          gPrev.copy(g); have = true;
        }
      } else if (!inside) {
        have = false;
      }
      // the damped spring
      const ax = -OMEGA * OMEGA * D.x - 2 * ZETA * OMEGA * V.x, ay = -OMEGA * OMEGA * D.y - 2 * ZETA * OMEGA * V.y;
      V.x += ax * dt; V.y += ay * dt;
      D.x += V.x * dt; D.y += V.y * dt;
      const m = Math.hypot(D.x, D.y);
      if (m > DMAX) { D.multiplyScalar(DMAX / m); V.multiplyScalar(0.8); }
      if (still) { D.set(0, 0); V.set(0, 0); }
      PD.set(D.x, D.y, 0, 0);
    },
    dispose() {
      removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      PD.set(0, 0, 0, 0);
    },
  };
}
