// The campfire's light as a shader term, not a three.js PointLight (v6).
//
// Why: a PointLight is part of every program's cache key (three keys programs by the light counts), so
// adding it at dusk and removing it at dawn needs a second variant of EVERY program in the scene (v5d:
// 30 extra programs compiled during the first warm-up frame, +2–3.5 s before the first live frame), and
// while it exists every lit fragment on screen loops over it (≈ 0.5 ms at 1600 × 900 native, even at
// intensity 0). The fire only reaches ~9 m, so instead the lit materials of the meshes within that
// range get one extra light evaluated by three's own BRDF (RE_Direct, exactly what the PointLight did:
// colour × intensity × getDistanceAttenuation(d, range, decay 2) × N·L, diffuse + specular), injected
// with onBeforeCompile just before <lights_fragment_end>. Programs never change with the time of day;
// by day the term is skipped by a uniform branch, at night it costs only the fragments of the patched
// materials (the sand, the near rock chunks and plants, the props).
//
//   firelightUniforms(env) → { uFireLightPos (world, m), uFireLightColor (linear, × intensity; 0 = off),
//                              uFireLightRange (m) } — shared objects, created once and published on
//                              env.uniforms so any custom shader may use them too
//   patchFirelight(root, env, { center, radius }) → number of materials newly patched. Patches every
//     lit built-in material (MeshStandard / Physical / Lambert / Phong, incl. ones already patched by
//     their owner's onBeforeCompile — chained, cache key extended) on a visible-or-not mesh whose world
//     bounding sphere comes within `radius` of `center`. Idempotent; a material already compiled is
//     flagged needsUpdate. Call it on each world module's object before its programs are compiled
//     (main.js does, as each module is created, and once more on the whole scene before the final
//     pre-compile); props.js writes the uniforms every frame.
// A material whose owner removed <lights_fragment_end> is left without firelight (a warning in dev).
import * as THREE from 'three';

export const FIRE_RANGE = 9;            // m: the light's cut-off distance (three's PointLight `distance`)
const KEY_SUFFIX = '+firelight1';       // appended to the program cache key of a patched material

const PARS = /* glsl */`
uniform vec3 uFireLightPos;
uniform vec3 uFireLightColor;
uniform float uFireLightRange;`;

// Inside main(), after the scene's own direct lights and before <lights_fragment_end>: geometryPosition /
// geometryNormal / geometryViewDir / geometryClearcoatNormal / material / reflectedLight are in scope
// (declared by <lights_fragment_begin>). viewMatrix is the CURRENT camera's, so the water's reflection
// and refraction cameras light the reflected sand correctly too.
const TERM = /* glsl */`
#if defined( RE_Direct )
  if ( uFireLightColor.r + uFireLightColor.g > 0.0 ) {
    vec3 fireToL = ( viewMatrix * vec4( uFireLightPos, 1.0 ) ).xyz - geometryPosition;
    float fireD = length( fireToL );
    if ( fireD < uFireLightRange ) {
      IncidentLight fireLight;
      fireLight.direction = fireToL / max( fireD, 1e-4 );
      fireLight.color = uFireLightColor * getDistanceAttenuation( fireD, uFireLightRange, 2.0 );
      fireLight.visible = true;
      RE_Direct( fireLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
#endif
#include <lights_fragment_end>`;

export function firelightUniforms(env) {
  const u = env.uniforms;
  if (!u.uFireLightPos) {
    u.uFireLightPos = { value: new THREE.Vector3(0, -1e4, 0) };
    u.uFireLightColor = { value: new THREE.Color(0, 0, 0) };
    u.uFireLightRange = { value: FIRE_RANGE };
  }
  return { uFireLightPos: u.uFireLightPos, uFireLightColor: u.uFireLightColor, uFireLightRange: u.uFireLightRange };
}

const LIT = (m) => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial);
const sphere = new THREE.Sphere();
let warned = false;

function patchMaterial(m, uniforms) {
  const prevHook = m.onBeforeCompile;
  // the key the material had: its own customProgramCacheKey, or three's default (the hook's source text)
  const ownKey = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null;
  const prevSource = prevHook.toString();
  m.onBeforeCompile = function firelightHook(shader, renderer) {
    prevHook.call(this, shader, renderer);
    if (!shader.fragmentShader.includes('#include <lights_fragment_end>')) {
      if (!warned) { warned = true; console.info(`[props] firelight: "${m.name || m.type}" has no <lights_fragment_end>; not lit by the fire`); }
      return;
    }
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${PARS}`)
      .replace('#include <lights_fragment_end>', TERM);
  };
  m.customProgramCacheKey = ownKey ? function firelightKey() { return ownKey.call(this) + KEY_SUFFIX; } : () => prevSource + KEY_SUFFIX;
  m.userData.firelight = true;
  m.needsUpdate = true;   // harmless before the first compile; rebuilds the program after it
}

export function patchFirelight(root, env, { center, radius = FIRE_RANGE } = {}) {
  if (!root || !center) return 0;
  const uniforms = firelightUniforms(env);
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.some((m) => LIT(m) && !m.userData.firelight)) return;
    if (o.isInstancedMesh) {
      if (!o.boundingSphere) o.computeBoundingSphere();
      sphere.copy(o.boundingSphere);
    } else {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sphere.copy(o.geometry.boundingSphere);
    }
    o.updateWorldMatrix(true, false);
    sphere.applyMatrix4(o.matrixWorld);
    if (sphere.center.distanceTo(center) > sphere.radius + radius) return;
    for (const m of mats) if (LIT(m) && !m.userData.firelight) { patchMaterial(m, uniforms); n++; }
  });
  return n;
}
