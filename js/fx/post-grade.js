// Composite, filmic grade and display output for post.js.
//
// LOOKS                                   per-phase grade (v8: golden, blue, dawn, + day for raw clocks;
//                                         blended by env.gradeW — lighting / sky-palette.js — in post.js)
// createGrade(renderer, view, atmosphere) → {
//   composite(frame, target)    scene + aerial perspective + bloom + exposure + grade + tone curve → target
//                               (display-referred linear 0..1; the target is 8-bit sRGB, so the hardware
//                               encodes on write and decodes on read — half the bandwidth of half-float —
//                               and a ±½ LSB animated dither before the write lets TAA recover the precision).
//                               Alpha carries the dynamic-object mask for the TAA resolve (0 without one).
//                               Runs at the render resolution.
//   output(frame)               the resolved image → canvas (output resolution): vignette, sRGB transfer,
//                               triangular dither. frame.capture: also keep this frame (the cut's held frame);
//                               frame.hold (0..1 | -1): crossfade from the held frame to this one, the sky and
//                               the horizon first, the cave foreground last (the dawn → golden cut, post.js)
//   debugView                   'haze' | 'distance' | 'bloom' | 'nohaze' | null (dev aid; post.js exposes it)
//   materials                   { composite, output } (post.js pre-compiles them)
//   dispose()
// }
// composite frame = { scene, bloom, mask (R8 texture | null), sceneTexel, look, exposure, curve: 'agx' | 'aces', frame }
// output frame    = { input, vignette, aspect, frame, capture?, hold?, holdBlur? (0..1: the held frame's dissolve) }
//
// Grade philosophy (ART_BIBLE §6, BRIEF_V2 §8–9): light and atmosphere carry the mood; the grade only
// finishes it the way a film stock would.
//   * Tone curve: AgX (three r160's implementation, after Filament / Blender, MIT) — it keeps hues stable
//     into the highlights (a golden sun stays golden instead of skewing yellow, a lit sky never turns
//     cyan) and rolls bright colours off to white like film. Pure AgX is flat and lifts the darks, so a
//     look is applied inside it: a log-space contrast pivoting on mid grey (before the sigmoid; separate
//     slopes below and above mid grey) and a saturation (after it, where Blender applies its looks).
//     AGX_GAIN + an upper contrast of 1.25 were fitted so mid grey and everything brighter track ACES
//     within ~0.01 (the ART_BIBLE display values were authored with ACES); the gentler lower slope keeps
//     shaded rock readable instead of crushed (radiance 0.008 → 0.04 display, ACES 0.02). ACES
//     (?tonemap=aces) is kept only as an A/B reference.
//   * Blue hour (the dark phase): rods take over in the darks (Purkinje) — scene-referred desaturation of low
//     luminances toward a restrained blue-grey, never a saturated blue.
//   * A very small luminance-preserving split tone after the curve: cool shadows / warm lights by day and
//     golden hour (the owner's teal-shadow / warm-light signature), cool shade and neutral moonlit lights in
//     the blue hour.
//   * Golden hour: no extra saturation and a gentler toe (the low key and the weak cool fill leave deep frame
//     shadow that must not crush); its warmth comes from the light and the sky (sky-palette.js), never from
//     the grade. Its split tone leans the shade toward a cyan-grey (more green, less red, a little blue) so the
//     warm sand's shade reads cool grey-blue, never mauve, and does not push the sunlit sand toward pink.
//   * Blue-hour bloom is faint and high-thresholded so the moon keeps a small aureole, never a glow disc.
//   * Blue hour: a firmer toe than day keeps the frame dark, but not so firm that moon-shaded fronts (the
//     ledge, the sketchbook rock) crush to pure black: they hold a dark, readable value (ART_BIBLE §6).
//   v8: three art-directed looks. Golden hour is darker and richer through the palette (exposure, key, fill);
//   its grade adds a firmer contrast and a split tone with cool violet-blue shade and amber light — colour
//   relationships, not saturation. Blue hour (the dark, moonlit scene): a firmer toe, rod desaturation of the
//   darks that keeps a blue cast (never purple: the shadow tint never lifts red over green). Dawn: soft, cool
//   shade, a faint peach in the highlights, a touch more contrast and colour than v7's pale dawn.
//   Never a colour filter, never an orange or purple wash, no grain, no chromatic aberration.
import * as THREE from 'three';
import { passMaterial, drawPass, VIEW_GLSL, FINITE_GLSL, LUMA_GLSL } from './post-common.js';
import { ATMOSPHERE_GLSL } from './post-atmosphere.js';

//   toe / contrast   AgX look: log-space slope below / above mid grey     saturation   AgX look saturation
//   scotopic    rod desaturation of the darks 0..1    shadowTint / highlightTint   display-space split tone
//   bloom       strength (energy-normalised pyramid)     threshold / knee   in exposed linear radiance
//   vignette    corner darkening (ART_BIBLE: ≤ 0.15)     soften   distant detail / edge softening × haze
export const LOOKS = {
  day: {
    toe: 1.12, contrast: 1.25, saturation: 1.1, scotopic: 0,
    shadowTint: [0.985, 1.0, 1.02], highlightTint: [1.015, 1.0, 0.98],
    bloom: 0.05, threshold: 2.4, knee: 1.2, vignette: 0.12, soften: 0.6,
  },
  golden: {
    toe: 1.0, contrast: 1.32, saturation: 1.0, scotopic: 0,
    shadowTint: [0.962, 0.98, 1.05], highlightTint: [1.02, 1.0, 0.97],
    bloom: 0.06, threshold: 2.2, knee: 1.0, vignette: 0.14, soften: 0.6,
  },
  blue: {
    // (v8: v7's blue-hour look, the owner's choice — a touch of rod desaturation, faint bloom so the moon keeps
    // a small aureole, never a glow disc — made truly blue: a shadow tint whose red stays under green (never
    // violet) and neutral moonlit highlights instead of v7's warm ones (no sunset left in the grade))
    toe: 1.03, contrast: 1.3, saturation: 0.96, scotopic: 0.25,   // (v11h cove2: toe 1.1 → 1.03, the darks a step lifted)
    shadowTint: [0.962, 0.992, 1.055], highlightTint: [0.995, 1.0, 1.01],
    bloom: 0.05, threshold: 1.9, knee: 0.7, vignette: 0.12, soften: 0.6,
  },
  dawn: {
    // (v8: a touch firmer and richer than v7's pale dawn; v7 fix kept: no magenta in the shade and mids — the
    // sand and the sea go blue-grey; the peach lives on the horizon)
    toe: 1.04, contrast: 1.26, saturation: 1.05, scotopic: 0.08,
    shadowTint: [0.962, 1.006, 1.04], highlightTint: [1.02, 1.0, 0.982],
    bloom: 0.05, threshold: 2.0, knee: 0.9, vignette: 0.12, soften: 0.6,
  },
};

const DEBUG_VIEWS = { haze: 1, distance: 2, bloom: 3, nohaze: 4 };

// AgX from three r160 (src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js, MIT) with a
// look: log-space contrast around mid grey before the sigmoid, saturation after it (uLook).
const AGX_GLSL = /* glsl */ `
uniform vec3 uLook; // slope below mid grey, slope above, saturation
const float AGX_GAIN = 1.25;
vec3 agxSigmoid(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 color) {
  const mat3 SRGB_TO_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 REC2020_TO_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 INSET = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
                          vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
                          vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 OUTSET = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
                           vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
                           vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float MIN_EV = -12.47393, MAX_EV = 4.026069;
  const float MID = (-2.4739311883324122 - MIN_EV) / (MAX_EV - MIN_EV); // log2(0.18), normalised
  color = INSET * (SRGB_TO_REC2020 * (color * AGX_GAIN));
  color = clamp((log2(max(color, 1e-10)) - MIN_EV) / (MAX_EV - MIN_EV), 0.0, 1.0);
  color = agxSigmoid(clamp(MID + (color - MID) * mix(vec3(uLook.x), vec3(uLook.y), step(MID, color)), 0.0, 1.0));
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = l + uLook.z * (color - l);
  color = pow(max(OUTSET * color, 0.0), vec3(2.2));
  return REC2020_TO_SRGB * color;
}
`;

const HASH_GLSL = /* glsl */ `
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

const COMPOSITE = /* glsl */ `
#include <tonemapping_pars_fragment>
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tMask;    // dynamic objects (post.js), same resolution as tScene
uniform float uMask;        // 1 = tMask is valid this frame
uniform vec2 uSceneTexel;
uniform float uBloom;
uniform float uExposure;
uniform vec2 uGrade;        // scotopic, distant-edge softening
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uFrame;
varying vec2 vUv;
${VIEW_GLSL}
${FINITE_GLSL}
${LUMA_GLSL}
${ATMOSPHERE_GLSL}
${AGX_GLSL}
${HASH_GLSL}

vec3 toneCurve(vec3 c) {
#ifdef CURVE_ACES
  return ACESFilmicToneMapping(c);
#else
  return agx(c);
#endif
}

void main() {
  vec3 color = finiteColor(texture2D(tScene, vUv).rgb);
  float depth = texture2D(tDepth, vUv).r;
  float haze = 0.0;
  float dist = 1e5;

  // ---- aerial perspective (the sky keeps its own colour: depth on the far plane)
  if (!isSky(depth)) {
    vec3 viewPos = viewPosition(vUv, depth);
    dist = length(viewPos);
    vec3 inscatter;
    haze = atmosphere(viewPos, inscatter);
#if DEBUG_VIEW != 4
    if (haze > 0.02 && uGrade.y > 0.0) {
      // distant surfaces lose fine detail and edge definition with the air in front of them: blend toward
      // a 4-tap (2×2 px) average in proportion to the haze (coherent branch: distant pixels cluster)
      vec3 soft = finiteColor(texture2D(tScene, vUv + vec2(-0.75, -0.75) * uSceneTexel).rgb)
                + finiteColor(texture2D(tScene, vUv + vec2(0.75, -0.75) * uSceneTexel).rgb)
                + finiteColor(texture2D(tScene, vUv + vec2(-0.75, 0.75) * uSceneTexel).rgb)
                + finiteColor(texture2D(tScene, vUv + vec2(0.75, 0.75) * uSceneTexel).rgb);
      color = mix(color, soft * 0.25, min(1.0, uGrade.y * haze));
    }
    color = applyAtmosphere(color, haze, inscatter);
#endif
  }

  // ---- bloom (scene radiance units) and exposure
  if (uBloom > 0.0) color += texture2D(tBloom, vUv).rgb * uBloom;
  color *= uExposure;

  // ---- scotopic desaturation of the darks toward a restrained cool grey (the blue hour's look)
  float l = luma(color);
  color = mix(color, l * vec3(0.94, 0.99, 1.07), uGrade.x * (1.0 - smoothstep(0.004, 0.12, l)));

  color = toneCurve(color);

  // ---- display-referred split tone (luminance-preserving multiplicative tint: black stays black)
  float tone = smoothstep(0.04, 0.75, luma(color));
  vec3 tint = mix(uShadowTint, uHighlightTint, tone);
  color = clamp(color * tint / luma(tint), 0.0, 1.0);

#if DEBUG_VIEW == 1
  color = isSky(depth) ? vec3(0.05, 0.0, 0.08) : vec3(haze);
#elif DEBUG_VIEW == 2
  color = vec3(clamp(log2(dist) / 13.0, 0.0, 1.0));
#elif DEBUG_VIEW == 3
  color = toneCurve(texture2D(tBloom, vUv).rgb * uBloom * uExposure);
#endif
  // ±½ LSB of the 8-bit sRGB target, different every frame: TAA's average restores the lost precision
  vec3 encoded = sRGBTransferOETF(vec4(color, 1.0)).rgb;
  encoded += (hash(gl_FragCoord.xy + fract(uFrame * vec2(0.6180339, 0.4142135)) * 211.0) - 0.5) / 255.0;
  encoded = clamp(encoded, 0.0, 1.0);
  float dynamic = uMask > 0.5 ? texelFetch(tMask, ivec2(gl_FragCoord.xy), 0).r : 0.0;
  gl_FragColor = vec4(mix(pow((encoded + 0.055) / 1.055, vec3(2.4)), encoded / 12.92, vec3(lessThanEqual(encoded, vec3(0.04045)))), dynamic);
}`;

const OUTPUT = /* glsl */ `
uniform sampler2D tInput;
uniform sampler2D tHold;    // the held last frame of the cut (display-encoded)
uniform float uHold;        // crossfade progress 0..1, < 0 = none
uniform float uHoldBlur;    // 0..1: how far the held frame has dissolved into a soft wash
uniform float uVignette;
uniform float uAspect;
uniform float uFrame;
varying vec2 vUv;
${HASH_GLSL}
void main() {
  vec3 color = texelFetch(tInput, ivec2(gl_FragCoord.xy), 0).rgb;
  // natural lens falloff: 0 at the centre, uVignette in the corners
  vec2 v = (vUv - 0.5) * vec2(uAspect, 1.0) / length(vec2(uAspect, 1.0) * 0.5);
  float r2 = dot(v, v);
  color *= 1.0 - uVignette * r2 * (0.6 + 0.4 * r2);
  color = sRGBTransferOETF(vec4(max(color, 0.0), 1.0)).rgb;
  // ±1 LSB triangular dither: no banding in the sky gradients, invisible as noise
  vec2 px = gl_FragCoord.xy + fract(uFrame * vec2(0.7548777, 0.5698403)) * 97.0;
  color += (hash(px) + hash(px + 41.3) - 1.0) / 255.0;
  if (uHold >= 0.0) {
    // the dawn → golden cut (clouds round 3): a short DIP, not a defocus. The held dawn frame softens only a
    // little (3 mip levels; its small bright shapes are clamped to their surroundings at once) while it dims
    // (to 60 %, CUT_BLUR ≈ 0.3 s), then the golden scene rises out of that dim frame, the sky a beat before the
    // foreground — both pictures are dim where they overlap, so nothing reads as a double exposure
    vec2 hs = vec2(textureSize(tHold, 0));
    vec2 huv = gl_FragCoord.xy / hs;
    float lod = uHoldBlur * 3.0;
    vec2 o = exp2(lod) * 0.5 / hs;
    vec3 held = 0.25 * (textureLod(tHold, huv + vec2(-o.x, -o.y), lod).rgb + textureLod(tHold, huv + vec2(o.x, -o.y), lod).rgb
                      + textureLod(tHold, huv + vec2(-o.x, o.y), lod).rgb + textureLod(tHold, huv + vec2(o.x, o.y), lod).rgb);
    // small bright things of the dawn frame (the campfire flame, the moon, glints) are held to their
    // surroundings' level at once, so none of them lingers into the golden scene
    vec3 around = textureLod(tHold, huv, 4.5).rgb;
    held = min(held, around * 1.12 + 0.015);
    held *= 1.0 - 0.4 * uHoldBlur;
    float s = 1.0 - vUv.y;
    float w = clamp((uHold * 1.1 - 0.1 * s), 0.0, 1.0);
    w = w * w * (3.0 - 2.0 * w);
    // the incoming scene rises from dim too (its first instants never flash a pale sun over the wash)
    color *= mix(0.6, 1.0, w);
    color = mix(held, color, w);
  }
  gl_FragColor = vec4(color, 1.0);
}`;

export function createGrade(renderer, view, atmosphere) {
  const composite = passMaterial('post.composite', COMPOSITE, {
    ...view, ...atmosphere.uniforms,
    tScene: { value: null }, tBloom: { value: null }, tMask: { value: null }, uMask: { value: 0 },
    uSceneTexel: { value: new THREE.Vector2() },
    uBloom: { value: 0 }, uExposure: { value: 1 },
    uGrade: { value: new THREE.Vector2(0, 0) }, uLook: { value: new THREE.Vector3(1.25, 1.25, 1) },
    uShadowTint: { value: new THREE.Vector3(1, 1, 1) }, uHighlightTint: { value: new THREE.Vector3(1, 1, 1) },
    uFrame: { value: 0 },
    toneMappingExposure: { value: 1 }, // exposure is applied explicitly (uExposure); used by the ACES reference
  }, { DEBUG_VIEW: 0 });
  const output = passMaterial('post.output', OUTPUT, {
    tInput: { value: null }, uVignette: { value: 0 }, uAspect: { value: 1 }, uFrame: { value: 0 },
    tHold: { value: null }, uHold: { value: -1 }, uHoldBlur: { value: 0 },
  });
  let holdRT = null;   // the cut's held frame (output size, 8-bit display-encoded), allocated on first use

  let curve = 'agx';
  function syncCurve(name) {
    if (name === curve) return;
    curve = name;
    if (name === 'aces') composite.defines.CURVE_ACES = '';
    else delete composite.defines.CURVE_ACES;
    composite.needsUpdate = true;
  }

  return {
    materials: { composite, output },
    composite(frame, target) {
      const u = composite.uniforms, look = frame.look;
      syncCurve(frame.curve);
      u.tScene.value = frame.scene;
      u.uSceneTexel.value.copy(frame.sceneTexel);
      u.tBloom.value = frame.bloom;
      u.uBloom.value = frame.bloom ? look.bloom : 0;
      u.tMask.value = frame.mask || null;
      u.uMask.value = frame.mask ? 1 : 0;
      u.uExposure.value = frame.exposure;
      u.uGrade.value.set(look.scotopic, look.soften);
      u.uLook.value.set(look.toe, look.contrast, look.saturation);
      u.uShadowTint.value.fromArray(look.shadowTint);
      u.uHighlightTint.value.fromArray(look.highlightTint);
      u.uFrame.value = frame.frame % 4096;
      drawPass(renderer, composite, target);
    },
    output(frame) {
      const u = output.uniforms;
      u.tInput.value = frame.input;
      u.uVignette.value = frame.vignette;
      u.uAspect.value = frame.aspect;
      u.uFrame.value = frame.frame % 4096;
      u.uHold.value = -1;
      if (frame.capture) {
        const canvas = renderer.domElement;
        if (!holdRT) {
          holdRT = new THREE.WebGLRenderTarget(canvas.width, canvas.height, {
            type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
            generateMipmaps: true, depthBuffer: false, stencilBuffer: false, // (mips: the soft wash, built once)
          });
        } else if (holdRT.width !== canvas.width || holdRT.height !== canvas.height) holdRT.setSize(canvas.width, canvas.height);
        drawPass(renderer, output, holdRT);
      }
      if (holdRT && frame.hold != null && frame.hold >= 0 && frame.hold < 1) {
        u.tHold.value = holdRT.texture;
        u.uHold.value = frame.hold;
        u.uHoldBlur.value = frame.holdBlur || 0;
      }
      drawPass(renderer, output, null);
      u.tHold.value = null;
    },
    releaseHold() { if (holdRT) { holdRT.dispose(); holdRT = null; } },
    get debugView() { return Object.keys(DEBUG_VIEWS).find((k) => DEBUG_VIEWS[k] === composite.defines.DEBUG_VIEW) || null; },
    set debugView(name) {
      composite.defines.DEBUG_VIEW = DEBUG_VIEWS[name] || 0;
      composite.needsUpdate = true;
    },
    dispose() {
      composite.dispose();
      output.dispose();
      if (holdRT) holdRT.dispose();
    },
  };
}
