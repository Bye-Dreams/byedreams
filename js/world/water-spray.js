/**
 * Water — spray and mist where swell bursts against rock (occasional: one small burst every 14–32 s,
 * water.js). v7: mostly a fan of droplets drawn as short vertical streaks (their motion blur), with a
 * faint low mist veil — never a fog ball or a field of floating dots.
 *
 * One THREE.Points cloud on LAYERS.NO_REFLECT (never in the side renders). Particles live in a ring
 * buffer; a burst writes origin / velocity / birth time once and the vertex shader integrates the
 * motion analytically (linear drag + gravity), so there is no per-frame CPU work.
 * Two kinds: soft mist puffs that billow, drift downwind and hang, and droplets that arc and fall.
 * Alpha-blended white water lit by the key light (with a forward-scatter boost when backlit, capped at
 * 1.2x the foam beside it) and the sky; each particle lives <= 0.6 s — never emissive, so it is a faint grey ghost at night.
 *
 * createSpray(env, capacity) → { points, burst(position, strength, count, dir?), update(renderer, camera), dispose() }
 */
import * as THREE from 'three';
import { LAYERS } from '../env.js';
import { mulberry32 } from '../lib/util.js';

const vertexShader = /* glsl */ `
uniform float uTime;
uniform float uPxScale;
uniform vec4 uWind;
attribute vec4 aVel;   // velocity xyz (m/s), lifetime (s)
attribute vec3 aMeta;  // birth time, random seed, kind (0 mist, 1 droplet)
varying float vAlpha;
varying float vKind;
varying vec3 vDir;
varying float vStretch;
void main() {
  float age = uTime - aMeta.x;
  float life = aVel.w;
  if (age < 0.0 || age > life) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float x = age / life;
  float kind = aMeta.z;
  float drag = mix(1.6, 0.5, kind);
  float grav = mix(0.35, 9.0, kind);
  float e = (1.0 - exp(-drag * age)) / drag;
  vec3 p = position + aVel.xyz * e - vec3(0.0, grav, 0.0) * (age - e) / drag;
  p.xz += uWind.xy * (age * mix(0.9, 0.2, kind));       // mist drifts downwind
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float size = kind > 0.5 ? mix(0.05, 0.12, aMeta.y) * mix(1.0, 0.6, x) : mix(0.3, 1.1, sqrt(x)) * mix(0.75, 1.25, aMeta.y);
  // droplets are seen as short vertical streaks (their motion over ~1/30 s), not round dots: the sprite is
  // enlarged by the streak and the fragment shader squeezes it sideways
  float vy = aVel.y * exp(-drag * age) - grav * (1.0 - exp(-drag * age)) / drag;
  vStretch = kind > 0.5 ? clamp(1.0 + abs(vy) * 0.033 / size, 1.0, 3.5) : 1.0;
  gl_PointSize = clamp(size * vStretch * uPxScale / max(-mv.z, 0.1), 1.0, 180.0);
  float fadeIn = smoothstep(0.0, kind > 0.5 ? 0.03 : 0.1, x);
  vAlpha = fadeIn * (kind > 0.5 ? (1.0 - x * x) * 0.9 : (1.0 - x) * (1.0 - x) * 0.14);
  vKind = kind;
  vDir = normalize(cameraPosition - p);
  gl_Position = projectionMatrix * mv;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
varying float vAlpha;
varying float vKind;
varying vec3 vDir;
varying float vStretch;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  c.x *= vStretch;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a = (vKind > 0.5 ? exp(-r2 * 2.5) : exp(-r2 * 3.0)) * vAlpha;
  float sunUp = smoothstep(-0.04, 0.06, uKeyDir.y);
  float forward = pow(max(dot(-vDir, uKeyDir), 0.0), 6.0);   // backlit mist glows a little
  vec3 sky = mix(uSkyHorizon, uSkyZenith, 0.5) * 2.4;
  vec3 lit = (uKeyColor * uKeyIntensity * sunUp * (0.35 + 1.4 * forward) + sky) * (0.8 / 3.14159265);
  // v7 fix: never brighter than ~1.2x the white water on the sea beside it (foam albedo 0.8 under the same
  // key at its elevation and the same sky): a backlit burst no longer flares, and by night it stays a faint
  // grey ghost scaled by the moon's light
  vec3 foamRef = (uKeyColor * uKeyIntensity * sunUp * max(uKeyDir.y, 0.12) + sky) * (0.8 / 3.14159265);
  lit = min(lit, 1.2 * foamRef);
  gl_FragColor = vec4(lit, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSpray(env, capacity) {
  const origin = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 4);
  const meta = new Float32Array(capacity * 3);
  for (let i = 0; i < capacity; i++) meta[i * 3] = -1e6; // all dead

  const geometry = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(origin, 3).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.BufferAttribute(vel, 4).setUsage(THREE.DynamicDrawUsage);
  const aMeta = new THREE.BufferAttribute(meta, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', aPos);
  geometry.setAttribute('aVel', aVel);
  geometry.setAttribute('aMeta', aMeta);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

  const u = env.uniforms;
  const material = new THREE.ShaderMaterial({
    name: 'WaterSpray',
    uniforms: {
      uTime: u.uTime, uWind: u.uWind, uKeyDir: u.uKeyDir, uKeyColor: u.uKeyColor, uKeyIntensity: u.uKeyIntensity,
      uSkyZenith: u.uSkyZenith, uSkyHorizon: u.uSkyHorizon, uPxScale: { value: 600 },
    },
    vertexShader, fragmentShader,
    transparent: true, depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'water-spray';
  points.frustumCulled = false;
  points.layers.set(LAYERS.NO_REFLECT);
  points.renderOrder = 2;

  const rand = mulberry32(4242);
  let head = 0;
  const size = new THREE.Vector2();

  /**
   * Emit `count` particles at position [x,y,z]. dir (optional, unit xz) biases the throw — spray is
   * flung up the rock face and back toward the incoming swell.
   */
  function burst(position, strength, count, dir = null) {
    const [x, y, z] = position;
    const n = Math.min(capacity, Math.max(0, Math.round(count)));
    for (let k = 0; k < n; k++) {
      const i = head; head = (head + 1) % capacity;
      const droplet = rand() < 0.68;
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (droplet ? 0.25 + 0.45 * strength : 0.5 + 0.8 * strength);
      origin[i * 3] = x + Math.cos(a) * r;
      origin[i * 3 + 1] = y + rand() * 0.25;
      origin[i * 3 + 2] = z + Math.sin(a) * r;
      // (v7: a burst is mostly a fan of droplets thrown up the rock face; the mist is a faint low veil)
      const spread = droplet ? 0.75 + 0.5 * rand() : 0.7, up = droplet ? 2.0 + 5.5 * strength * Math.pow(rand(), 0.6) : 0.6 + 1.4 * strength * rand();
      let vx = (rand() * 2 - 1) * spread, vz = (rand() * 2 - 1) * spread;
      if (dir) { vx += dir[0] * spread * 0.8; vz += dir[1] * spread * 0.8; }
      vel[i * 4] = vx; vel[i * 4 + 1] = up; vel[i * 4 + 2] = vz;
      vel[i * 4 + 3] = droplet ? 0.4 + 0.2 * rand() : 0.45 + 0.15 * rand();   // (v7 fix: a splash lives <= 0.6 s)
      meta[i * 3] = env.time + rand() * (droplet ? 0.08 : 0.12);
      meta[i * 3 + 1] = rand();
      meta[i * 3 + 2] = droplet ? 1 : 0;
    }
    aPos.needsUpdate = aVel.needsUpdate = aMeta.needsUpdate = true;
  }

  /** Keep sprite sizes in metres: pixels per (metre at 1 m distance) for the current view. */
  function update(renderer, camera) {
    renderer.getDrawingBufferSize(size);
    material.uniforms.uPxScale.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }

  function dispose() { geometry.dispose(); material.dispose(); }

  return { points, burst, update, dispose };
}
