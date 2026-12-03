// Shared wind field (sky / lighting area). A prevailing sea breeze blowing in through the arch plus
// gust fronts that travel across the scene, so grass, palms, flames, particles and the wind
// sound all move together.
//
// env.wind (read-only for everyone else):
//   dir      THREE.Vector2  unit XZ direction the wind blows TOWARD (from the sea into the cave)
//   speed    number         gust-front travel speed, m/s
//   base     number         calm baseline strength 0..1
//   gust     number         gust amount 0..1 at the camera this frame (for audio / UI)
//   strength number         base + gust at the camera, 0..1
//   gustAt(x, z, t?)        0..1 gust amount at a world point (identical to GLSL windGust)
//   at(x, z, t?)            0..1 local strength (identical to GLSL windStrength)
// env.uniforms.uWind = Vector4(dir.x, dir.z, base, speed)  → use WIND from js/lib/glsl.js
//
//   activity number         (v11n) 0.15 .. ~1.2: how much the plants move now (calm spells, light sways, now and
//                           then a bigger blow), a slow continuous envelope; also env.uniforms.uWindAct
//
// v11n (BRIEF_V11 Part P: "the grass and leaves shouldn't always be moving ... sometimes light sways, sometimes
// slightly bigger, but not the same constant motion"): the vegetation's motion is scaled by `activity`, a smooth
// envelope over minutes (two slow incommensurate waves for the calm / light-sway spells, a rarer third for the bigger
// blows); it never jumps, so nothing snaps. The gust field itself (and the sound reading wind.strength) is unchanged.
//
// Readers include lighting (gust → the swaying-plant shadow refresh rate).
// Events: none. Updates every frame after lighting.
import * as THREE from 'three';

// Keep in sync with WIND in js/lib/glsl.js.
export function gustAt(x, z, t, dirX, dirZ, speed) {
  const tt = t - (x * dirX + z * dirZ) / speed + 0.6 * Math.sin((x * -dirZ + z * dirX) * 0.045 + 1.3);
  const g = 0.55 * Math.sin(0.21 * tt) + 0.30 * Math.sin(0.53 * tt + 1.7) + 0.15 * Math.sin(1.37 * tt + 0.4);
  const u = Math.min(1, Math.max(0, (0.5 + 0.5 * g - 0.05) / 0.8));
  return u * u * (3 - 2 * u);
}

// the plants' motion envelope at time t (s): calm ≈ 0.15, light sways ≈ 0.5-0.7, a bigger blow ≈ 1.1-1.2
export function activityAt(t) {
  const sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const n = 0.5 + 0.5 * (0.6 * Math.sin(t * 0.029 + 1.1) + 0.4 * Math.sin(t * 0.0171 + 4.2));
  const big = sm(0.86, 0.98, 0.5 + 0.5 * Math.sin(t * 0.0113 + 2.3)) * sm(0.4, 0.7, 0.5 + 0.5 * Math.sin(t * 0.047 + 0.4));
  return 0.15 + 0.55 * sm(0.28, 0.82, n) + 0.5 * big;
}

export async function create(ctx) {
  const { env } = ctx;
  const dir = new THREE.Vector2(0.22, 1).normalize();
  const wind = {
    dir,
    speed: 9,
    base: 0.32,
    gust: 0,
    strength: 0.32,
    gustAt: (x, z, t = env.time) => gustAt(x, z, t, dir.x, dir.y, wind.speed),
    at: (x, z, t = env.time) => wind.base + (1 - wind.base) * gustAt(x, z, t, dir.x, dir.y, wind.speed),
  };
  env.wind = wind;
  // Mutate the shared uniform in place (materials may already hold a reference to it).
  if (!env.uniforms.uWind) env.uniforms.uWind = { value: new THREE.Vector4() };
  env.uniforms.uWind.value.set(dir.x, dir.y, wind.base, wind.speed);
  if (!env.uniforms.uWindAct) env.uniforms.uWindAct = { value: 1 };
  wind.activity = env.uniforms.uWindAct.value = activityAt(env.time || 0);

  // (2026-12-02, owner: "start off every transition with a strong wind blow, only after the transition is done") back
  // in the cove (js/worlds/worlds.js 'world:arrived' {name: null}, said once the way back has finished, never under
  // Still) a strong blow: the calm floor and the plants' motion envelope rise quickly to a strong wind, hold a moment
  // and ease back to the field's own over a few seconds (smooth both ways: nothing snaps). The sound follows
  // (wind.strength).
  const BLOW = { rise: 0.45, hold: 0.9, fall: 3.4, base: 0.78, act: 1.7 };
  let blowT0 = -1e9;
  if (typeof env.on === 'function') env.on('world:arrived', (d) => { if (!d || !d.name) blowT0 = env.time || 0; });
  const blowK = (t) => {
    const a = t - blowT0;
    if (a < 0 || a > BLOW.rise + BLOW.hold + BLOW.fall) return 0;
    const sm = (x) => x * x * (3 - 2 * x);
    if (a < BLOW.rise) return sm(a / BLOW.rise);
    if (a < BLOW.rise + BLOW.hold) return 1;
    return 1 - sm((a - BLOW.rise - BLOW.hold) / BLOW.fall);
  };
  const BASE0 = wind.base;

  return {
    wind,
    update() {
      const p = env.camera ? env.camera.position : { x: 0, z: 0 };
      const k = blowK(env.time || 0);
      wind.blow = k;                         // (the sound: js/audio/audio.js gustAt hears the blow as a full gust)
      wind.base = BASE0 + (BLOW.base - BASE0) * k;
      wind.gust = wind.gustAt(p.x, p.z);
      wind.strength = wind.base + (1 - wind.base) * wind.gust;
      env.uniforms.uWind.value.set(dir.x, dir.y, wind.base, wind.speed);
      const act = activityAt(env.time || 0);
      wind.activity = env.uniforms.uWindAct.value = act + (Math.max(act, BLOW.act) - act) * k;
    },
  };
}
