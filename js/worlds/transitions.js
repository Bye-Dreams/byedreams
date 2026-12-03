// ─────────────────────────────────────────────────────────────────────────────
//  Transitions — js/worlds/transitions.js (v11 Part P: "transition from one section to another should only
//  contain the transition of the NEXT section ... particularly with how the clouds and stuff come together")
//
//  The pieces js/worlds/worlds.js puts together for a passage between two sections. One rule: only the NEXT
//  section's way in plays, over the frame that was on screen when the visitor asked to go. The section being
//  left never plays its own way out; it stops rendering at once, its last frame is held and it softens away
//  (defocus, a little dimming) underneath the next section's entrance. Two heavy worlds never render together.
//
//    createCompositor(THREE, renderer) → the GL side, on the SHARED renderer (one WebGL context, ever):
//      snapshot(canvas)    right after a frame rendered and was copied into #world-shot (worlds.afterFrame):
//                          that canvas becomes a texture (GPU to GPU); that frame is the passage's backdrop
//      draw(state, clear)  one full-screen pass, premultiplied, display values (toneMapped false):
//                          state.from 0..1  the held frame (opaque), defocused by state.blur (CSS px) and
//                                           dimmed toward state.dim (0..1) of the cloud body's colour
//                          state.clouds     null, or { gather 0..1, part 0..1 } for the cloud veil below
//      ready()             → Promise: the cloud veil's texture is in (worlds.js loads it before a cloud passage)
//      dispose()
//    CLOUDS  the cloud veil (v11 Part V): layered for depth, a soft volumetric body (warped noise, opening through a
//            noise field: no seam, no circle), far masses of the hill's own cumulus (assets/contact/veil.webp) read at a
//            coarse mip (soft, slow), near masses (crisper, faster), fast torn wisps in front; the photograph re-lit into
//            the destination's light (CLOUD_STYLES: Contact peach-lit lavender, gathering in from the sides and below
//            and parting from the middle; Experience cool moonlit blue-white, rising over the frame and sinking below
//            as the night opens from the top); every edge feathered (wide sprite borders, the photograph's own
//            blurred coverage, a density threshold that condenses wisps into bodies and frays them back). ~0.9 s in,
//            ~1.45 s out.
//    coveReturn(shot, ms)  the cove's own way back (every world → the cove): the world's held frame (the
//            #world-shot canvas, opaque, above the live cove) defocuses (a soft copy at 1/8 size, scaled up
//            by the compositor, takes over from the sharp one) and dissolves into the cove. DOM only (opacity /
//            transform: compositor work), so it never depends on the cove's render cadence.
//    blurCover   the held frame's state while a DOM veil (Notes' leaves) closes over it.
//  No glow, no wash, no flash: the only colours added are the cloud's own.
// ─────────────────────────────────────────────────────────────────────────────
import { loadTexture } from '../lib/assets.js';

const VEIL_URL = 'assets/contact/veil.webp';
const MAX_MASSES = 12;               // 4 far (soft, slow) + 8 near (crisper, faster)

// (2026-12-03, owner: "a weird transition when going into contacts, like it has this really quick flash of animation
// and then goes back to normal and then does the wind gust": the body opened in ~0.3 s of the 1.45 s. Now the parting
// spends its whole length uncovering, evenly, and the arrival gust starts WITH the parting: the wind carries the veil off)
export const CLOUDS = { coverMs: 1000, revealMs: 2300 };
export const RETURN_MS = 1150;
/** v11 Part V: the veil's look per destination. Contact: peach-lit lavender (the hill's hour, the band's lit crowns);
 *  Experience: cool moonlit blue-white, rising through the cloud sea. motion 'gather' | 'rise'. Colours are display. */
export const CLOUD_STYLES = {
  contact: { motion: 'gather', sh: [0.19, 0.20, 0.34], md: [0.40, 0.39, 0.55], lt: [0.70, 0.64, 0.74], hi: [1.0, 0.76, 0.64], b0: [0.16, 0.17, 0.31], b1: [0.22, 0.22, 0.37] },
  // (2026-12-03) Music: the balcony's hour, clouds lit gold underneath with lilac shade, gathering as Contact's
  music: { motion: 'gather', sh: [0.24, 0.20, 0.30], md: [0.52, 0.43, 0.50], lt: [0.90, 0.72, 0.62], hi: [1.0, 0.84, 0.64], b0: [0.22, 0.19, 0.29], b1: [0.31, 0.26, 0.35] },
  experience: { motion: 'rise', sh: [0.09, 0.11, 0.21], md: [0.20, 0.24, 0.38], lt: [0.44, 0.50, 0.66], hi: [0.74, 0.80, 0.94], b0: [0.08, 0.10, 0.19], b1: [0.14, 0.17, 0.29] },
};

const VERT = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// v11 Part V: the veil, layered for depth: a soft volumetric body; far masses (the photograph's cumulus at a coarse
// mip: soft, slow); near masses (crisper, faster), all relit into the destination's light from the photograph's own
// values (its shadows to the palette's shadow, its lit crowns to the palette's highlight); fast near wisps in front.
// Every edge is feathered: the sprites' borders, a density threshold that frays them (they condense from wisps and
// fray back into wisps), and the body's opening is a noise field (no seam, no line, no circle).
const FRAG = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D tFrom, tCloud;
uniform vec2 uPx;              // 1 / the held frame's size (texels)
uniform float uFrom, uBlur, uDim, uTime, uAspect, uCloudAr;
uniform float uClouds, uBody, uOpen, uRise, uWispA, uWispX, uWispY, uStyle;
uniform vec3 cSh, cMd, cLt, cHi, cB0, cB1;
uniform vec4 uM[${MAX_MASSES}];   // a mass: centre u, centre v (window shares, v from the top), width (window widths), alpha
uniform vec4 uN[${MAX_MASSES}];   // flip, brightness, density threshold, seed
uniform vec4 uC[${MAX_MASSES}];   // the stretch of the photograph it shows (u0, width), mip bias, softness
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}
// (rotated between octaves, so the value noise's lattice never lines up into squares)
float fbm3(vec2 p) {
  const mat2 R = mat2(0.8, -0.6, 0.6, 0.8);
  vec2 p2 = R * p * 2.07 + 3.7, p3 = R * p2 * 2.03 + 9.1;
  return 0.55 * vnoise(p) + 0.3 * vnoise(p2) + 0.15 * vnoise(p3);
}
// the photograph's own light, re-lit in the destination's palette
vec3 relight(vec3 c, float bright) {
  float L = dot(c, vec3(0.3, 0.55, 0.15)) * bright;
  float warm = clamp((c.r - c.b) * 3.0, 0.0, 1.0);
  vec3 o = mix(cSh, cMd, smoothstep(0.08, 0.45, L));
  o = mix(o, cLt, smoothstep(0.4, 0.82, L));
  return mix(o, cHi, warm * smoothstep(0.25, 0.7, L));
}
void main() {
  float u = vUv.x, v = 1.0 - vUv.y;
  vec3 col = vec3(0.0);
  float a = 0.0;
  vec2 q = vec2(u * uAspect, v);
  // 1 · the held frame: defocused (a 16-tap spiral, radius uBlur CSS px) and dimmed toward the cloud's body
  if (uFrom > 0.0) {
    vec3 s = texture(tFrom, vUv).rgb;
    if (uBlur > 0.3) {
      vec3 acc = s;
      for (int i = 0; i < 16; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / 16.0) * uBlur;
        float th = fi * 2.39996;
        acc += texture(tFrom, vUv + vec2(cos(th), sin(th)) * r * uPx).rgb;
      }
      s = acc / 17.0;
    }
    col = mix(s, mix(cB0, cB1, v), uDim) * uFrom;
    a = uFrom;
  }
  if (uClouds > 0.0) {
    // 2 · the body: a soft volume (a warped noise, lighter where it is thick); it opens through a noise field
    vec2 bq = q * 1.25 + vec2(uTime * 0.03, uRise * 0.9 - uTime * 0.02);
    vec2 wq = vec2(fbm3(bq * 0.7 + 3.1), fbm3(bq * 0.7 + 8.7));
    float dens = fbm3(bq + 1.4 * (wq - 0.5));
    if (uBody > 0.001) {
      // where it opens first: Contact from the middle outward, Experience from the top down (the night above)
      float bias = uStyle < 0.5 ? length(vec2((u - 0.5) * 1.15, (v - 0.48) * 1.3)) : v;
      float D = 0.5 * dens + 0.5 * bias + 0.1 * (fbm3(q * 6.0 + uTime * 0.2) - 0.5);
      float ba = uBody * smoothstep(uOpen - 0.36, uOpen + 0.36, D);
      vec3 bc = mix(cB0, cB1, v) * (0.68 + 0.65 * dens) + cHi * 0.07 * pow(dens, 3.0) * (1.0 - uStyle * 0.5);
      col = bc * ba + col * (1.0 - ba);
      a = ba + a * (1.0 - ba);
    }
    // 3 · the masses, far (soft, slow) to near: one drifting displacement for all, a little more for the near ones
    vec2 dsp = (vec2(vnoise(q * 2.2 + vec2(uTime * 0.13, 0.0)), vnoise(q * 2.2 + vec2(5.2, 1.3 - uTime * 0.11))) - 0.5) * 0.024;
    for (int i = 0; i < ${MAX_MASSES}; i++) {
      vec4 M = uM[i];
      if (M.w <= 0.002) continue;
      vec4 N = uN[i];
      vec4 C = uC[i];
      float hh = M.z * uCloudAr / C.y * uAspect;    // the mass's height (window heights)
      vec2 d2 = dsp * (0.6 + 0.6 * C.w);
      vec2 l = vec2((u + d2.x - M.x) / M.z + 0.5, (v + d2.y - M.y) / hh + 0.5);
      if (l.x <= 0.0 || l.x >= 1.0 || l.y <= 0.0 || l.y >= 1.0) continue;
      if (N.x > 0.5) l.x = 1.0 - l.x;
      vec2 tuv = vec2(C.x + l.x * C.y, 1.0 - l.y);
      vec4 c = texture(tCloud, tuv, C.z);
      if (c.a < 0.004) continue;
      // feathered by its own blurred coverage: where the soft (coarser mip) coverage is thin the mass fades, so its
      // edges and the photograph's flat cuts melt away smoothly (a multiply, never a blocky min)
      float aS = texture(tCloud, tuv, C.z + 0.9).a;
      c.a *= smoothstep(0.1, 0.75, aS);         // (small specks of the photograph, thin there, go too)
      // condensing / fraying: the densest parts first (the photograph's alpha and a noise that travels with it)
      float n = vnoise(l * vec2(7.0, 3.2) + N.w) * 0.65 + vnoise(l * vec2(17.0, 8.0) + N.w * 1.7) * 0.35;
      float dn = 0.5 * c.a + 0.5 * n;
      // feathered at the sprite's own borders (wide: no cut-out line anywhere)
      float edge = smoothstep(0.0, 0.16, l.x) * smoothstep(1.0, 0.84, l.x) * smoothstep(0.0, 0.16, l.y) * smoothstep(1.0, 0.66, l.y);
      float soft = 0.22 + 0.12 * C.w;
      float ea = c.a * edge * smoothstep(N.z - soft, N.z + soft, dn) * M.w;
      vec3 mc = relight(c.rgb, N.y);
      // the far ones a little paler into the air, the near ones a touch deeper in their shade
      mc = mix(mc, mix(cB0, cB1, v) * 1.08, 0.28 * (1.0 - C.w));
      col = mc * ea + col * (1.0 - ea);
      a = ea + a * (1.0 - ea);
    }
    // 4 · near wisps, fast: torn streaks drifting across in front (Contact: left to right; Experience: downward)
    if (uWispA > 0.002) {
      vec2 sq = uStyle < 0.5 ? vec2(q.x * 1.3 - uWispX, q.y * 3.2 + 0.4 * sin(q.x * 1.7 + uTime * 0.4)) : vec2(q.x * 1.1 + 0.25 * sin(q.y * 3.0 + uTime * 0.3), q.y * 3.4 + uWispY);
      vec2 ww = vec2(fbm3(sq * 0.8 + 11.0), fbm3(sq * 0.8 + 2.3));
      float s = fbm3(sq + 1.2 * (ww - 0.5) + vec2(uTime * 0.08, 0.0));
      s *= 0.78 + 0.32 * vnoise(sq * 5.0 + ww * 3.0 + 7.0);      // torn into puffs, not silk
      float wa = smoothstep(0.52, 0.8, s) * uWispA;
      vec3 wc = mix(cMd, cLt, smoothstep(0.6, 0.85, s)) + cHi * 0.08 * smoothstep(0.7, 0.9, s) * (1.0 - uStyle);
      col = wc * wa + col * (1.0 - wa);
      a = wa + a * (1.0 - wa);
    }
  }
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * a;
  outColor = vec4(col, a);
}`;

// ---------------------------------------------------------------- the cloud masses
// each: where it starts (outside the frame or low), where it closes, where it drifts when the veil parts:
// [u, v, width] in window shares (v from the top); flip, brightness; crop = [u0, width] of the photograph it
// shows; d = its delay (0..0.3 of the step); far = the soft, slow layer behind
const MASSES = [
  // far: big, soft (a coarse mip), slow: they move less, so they read behind
  { far: 1, from: [0.10, 0.60, 2.6], at: [0.28, 0.46, 2.8], to: [0.02, 0.36, 2.9], flip: 0, b: 0.95, crop: [0.0, 1.0], d: 0.0 },
  { far: 1, from: [0.95, 0.55, 2.6], at: [0.78, 0.44, 2.8], to: [1.0, 0.34, 2.9], flip: 1, b: 0.98, crop: [0.1, 0.9], d: 0.02 },
  { far: 1, from: [0.50, 1.05, 2.8], at: [0.50, 0.80, 3.0], to: [0.50, 1.10, 3.1], flip: 1, b: 0.9, crop: [0.0, 0.85], d: 0.04 },
  { far: 1, from: [0.50, -0.05, 2.6], at: [0.48, 0.16, 2.8], to: [0.46, -0.12, 2.9], flip: 0, b: 1.02, crop: [0.15, 0.85], d: 0.06 },
  // near: crisper, faster
  { from: [0.50, 1.55, 1.7], at: [0.50, 0.92, 2.1], to: [0.50, 1.75, 2.3], flip: 1, b: 0.88, crop: [0.0, 1.0], d: 0.06 },
  { from: [-0.75, 0.70, 1.6], at: [0.10, 0.58, 1.9], to: [-0.95, 0.40, 2.1], flip: 0, b: 0.96, crop: [0.0, 0.62], d: 0.08 },
  { from: [1.75, 0.66, 1.6], at: [0.90, 0.56, 1.9], to: [1.95, 0.38, 2.1], flip: 1, b: 1.0, crop: [0.36, 0.64], d: 0.1 },
  { from: [0.45, 1.45, 1.8], at: [0.48, 0.50, 2.3], to: [0.52, -0.55, 2.5], flip: 0, b: 0.92, crop: [0.12, 0.72], d: 0.12 },
  { from: [0.10, -0.75, 1.5], at: [0.26, 0.17, 1.8], to: [-0.35, -0.55, 2.0], flip: 1, b: 1.06, crop: [0.30, 0.70], d: 0.15 },
  { from: [0.92, -0.80, 1.5], at: [0.74, 0.20, 1.8], to: [1.40, -0.55, 2.0], flip: 0, b: 1.1, crop: [0.0, 0.68], d: 0.18 },
  { from: [-0.40, 1.30, 1.3], at: [0.30, 0.80, 1.6], to: [-0.30, 1.50, 1.8], flip: 0, b: 1.0, crop: [0.42, 0.58], d: 0.2 },
  { from: [1.40, 1.35, 1.3], at: [0.72, 0.82, 1.6], to: [1.30, 1.55, 1.8], flip: 1, b: 1.04, crop: [0.18, 0.62], d: 0.24 },
];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = {
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  out: (x) => 1 - Math.pow(1 - x, 3),
  in: (x) => x * x * x,
  sine: (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x)),
};
const mix = (a, b, t) => a + (b - a) * t;

/** The veil's uniforms at gather g (0..1, closing) or part p (0..1, opening), for a style ('gather' | 'rise'). */
function cloudState(U, g, p, motion) {
  const M = U.uM.value, N = U.uN.value;
  const rise = motion === 'rise';
  MASSES.forEach((m, i) => {
    let u, v, s, th, al;
    const lag = m.far ? 0.7 : 1.0;                 // the far layer moves less (parallax)
    if (p <= 0) {
      const e = ease.out(clamp01((g - m.d) / (1 - m.d)));
      if (rise) { u = m.at[0]; v = m.at[1] + (1.25 - m.at[1] * 0.4) * (1 - e) * lag; s = m.at[2] * mix(0.92, 1, e); }
      else { u = mix(m.from[0], m.at[0], e); v = mix(m.from[1], m.at[1], e); s = mix(m.from[2], m.at[2], e); }
      th = mix(1.15, -0.25, ease.sine(clamp01((g - m.d) / (0.85 - m.d * 0.5))));
      al = clamp01((g - m.d) * 5);
    } else {
      // Contact: the middle masses part first, the near ones last; Experience: the cloud sinks below (we rise
      // above it), thinning from the top first
      const dp = Math.max(0, 0.22 - m.d * 0.6);
      // (2026-12-03: the masses move, thin and fray from the parting's first frame, evenly, instead of holding opaque
      // for half of it and tearing away all at once)
      const x = clamp01((p - dp * 0.5) / (1 - dp * 0.5));
      const e = 1 - (1 - x) * (1 - x) * (1 - 0.35 * x);
      if (rise) { u = m.at[0]; v = m.at[1] + (1.3 - m.at[1] * 0.3) * e * lag * (1 - 0.3 * m.at[1]); s = m.at[2] * mix(1, 1.06, e); }
      else { u = mix(m.at[0], m.to[0], e * lag); v = mix(m.at[1], m.to[1], e * lag); s = mix(m.at[2], m.to[2], e); }
      const top = rise ? (1 - clamp01(m.at[1])) * 0.25 : 0;
      th = mix(-0.25, 1.2, clamp01(clamp01(p / 0.92) * 0.7 + e * 0.3 + top * p));
      al = 1 - ease.sine(clamp01((p - 0.12) / 0.86));
    }
    M[i].set(u, v, s, al);
    N[i].set(m.flip, m.b, th, 11.3 * i + 2.1);
  });
  U.uBody.value = p <= 0 ? ease.sine(clamp01((g - 0.22) / 0.72)) : 1;
  // (the body's density D lies in ~0.1..0.75: the opening sweeps that range nearly linearly, so the uncovering is even
  // over the whole parting, not a burst in its middle)
  { const q = clamp01(p / 0.95); U.uOpen.value = p <= 0 ? -0.5 : mix(-0.12, 1.1, 0.65 * q + 0.35 * q * q * (3 - 2 * q)); }
  U.uRise.value = rise ? (p <= 0 ? -(1 - ease.out(g)) * 0.9 : ease.inOut(p) * 0.9) : 0;
  // the near wisps: in fast ahead of the masses, out fast as they part
  U.uWispA.value = p <= 0 ? 0.75 * ease.sine(clamp01(g / 0.6)) : 0.75 * (1 - ease.sine(clamp01(p / 0.7)));
  U.uWispX.value = p <= 0 ? mix(-2.4, 0, ease.out(g)) : mix(0, 2.6, ease.in(p));
  U.uWispY.value = p <= 0 ? mix(-2.0, 0, ease.out(g)) : mix(0, -2.6, ease.in(p));
}

export function createCompositor(THREE, renderer) {
  let fromTex = null, cloudTex = null, cloudP = null;
  const U = {
    tFrom: { value: null }, tCloud: { value: null }, uPx: { value: new THREE.Vector2(1, 1) },
    uFrom: { value: 0 }, uBlur: { value: 0 }, uDim: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 16 / 9 },
    uCloudAr: { value: 1242 / 3000 }, uClouds: { value: 0 }, uBody: { value: 0 }, uOpen: { value: -0.5 },
    uRise: { value: 0 }, uWispA: { value: 0 }, uWispX: { value: 0 }, uWispY: { value: 0 }, uStyle: { value: 0 },
    cSh: { value: new THREE.Vector3() }, cMd: { value: new THREE.Vector3() }, cLt: { value: new THREE.Vector3() },
    cHi: { value: new THREE.Vector3() }, cB0: { value: new THREE.Vector3() }, cB1: { value: new THREE.Vector3() },
    uM: { value: Array.from({ length: MAX_MASSES }, () => new THREE.Vector4()) },
    uN: { value: Array.from({ length: MAX_MASSES }, () => new THREE.Vector4()) },
    // the photograph's stretch, the mip it is read at (the far ones soft) and how near it is (0 far .. 1 near)
    uC: { value: MASSES.map((m) => new THREE.Vector4(m.crop[0], m.crop[1], m.far ? 1.3 : 0.2, m.far ? 0 : 1)) },
  };
  let styleKey = null;
  const setStyle = (key) => {
    const st = CLOUD_STYLES[key] || CLOUD_STYLES.contact;
    if (styleKey === key) return st;
    styleKey = key;
    U.uStyle.value = st.motion === 'rise' ? 1 : 0;
    for (const [u, k] of [['cSh', 'sh'], ['cMd', 'md'], ['cLt', 'lt'], ['cHi', 'hi'], ['cB0', 'b0'], ['cB1', 'b1']]) U[u].value.set(...st[k]);
    return st;
  };
  setStyle('contact');
  const mat = new THREE.ShaderMaterial({
    name: 'transition.veil', glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: U,
    depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const t0 = performance.now();

  function ready() {
    if (!cloudP) {
      cloudP = loadTexture(VEIL_URL, { srgb: false, repeat: false }).then((t) => {
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        cloudTex = t;
        U.tCloud.value = t;
        if (t.image && t.image.width) U.uCloudAr.value = t.image.height / t.image.width;
        try {
          renderer.initTexture(t);
          const gl = renderer.getContext();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // (the upload done before the veil's clock starts)
        } catch { /* uploaded on first use */ }
        return true;
      }).catch((err) => { console.warn('[transitions] cloud veil texture', err); cloudP = null; return false; });
    }
    return cloudP;
  }

  return {
    ready,
    /** compile the shader off the main path (KHR_parallel_shader_compile where there is one) */
    warm() { try { const p = renderer.compileAsync(scene, cam); if (p && p.catch) p.catch(() => {}); } catch { /* on first use */ } },
    get hasClouds() { return !!cloudTex; },
    /** right after a frame rendered and was copied to `canvas` (worlds.js #world-shot, a GPU-backed 2D canvas):
     *  that copy → the held frame, uploaded now (canvas → texture stays on the GPU in Chrome). (Not
     *  copyFramebufferToTexture: the context has no alpha, so its RGB drawing buffer cannot be copied into
     *  an RGBA texture.) → true when taken */
    snapshot(canvas) {
      if (!canvas || !canvas.width) return false;
      const w = canvas.width, h = canvas.height;
      if (!fromTex || fromTex.image !== canvas || fromTex.__w !== w || fromTex.__h !== h) {
        if (fromTex) fromTex.dispose();
        fromTex = new THREE.CanvasTexture(canvas);
        fromTex.colorSpace = THREE.NoColorSpace;          // display values, drawn back as they are
        fromTex.minFilter = fromTex.magFilter = THREE.LinearFilter;
        fromTex.generateMipmaps = false;
        fromTex.__w = w; fromTex.__h = h;
        U.tFrom.value = fromTex;
        U.uPx.value.set(1 / w, 1 / h);
      }
      fromTex.needsUpdate = true;
      try { renderer.initTexture(fromTex); } catch { /* uploaded at the first draw */ }
      return true;
    },
    /** one pass to the screen; clear: true draws everything (the held frame is opaque), false over what is there */
    draw(state, clear) {
      const pr = renderer.getPixelRatio();
      U.uTime.value = (performance.now() - t0) / 1000;
      U.uAspect.value = innerWidth / Math.max(1, innerHeight);
      U.uFrom.value = fromTex ? state.from || 0 : 0;
      U.uBlur.value = (state.blur || 0) * pr;
      U.uDim.value = state.dim || 0;
      const cl = state.clouds && cloudTex ? state.clouds : null;
      U.uClouds.value = cl ? 1 : 0;
      if (cl || state.style) { const st = setStyle(state.style || 'contact'); if (cl) cloudState(U, cl.gather || 0, cl.part || 0, st.motion); }
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, innerWidth, innerHeight);
      const ac = renderer.autoClear;
      renderer.autoClear = !!clear;
      try { renderer.render(scene, cam); } finally { renderer.autoClear = ac; }
    },
    /** the held frame is no longer needed */
    release() {
      // (the passage is over: the held frame's texture goes; the next passage makes it again from #world-shot.
      //  The cloud texture and the shader stay, like a world's own load())
      U.uFrom.value = 0;
      U.tFrom.value = null;
      if (fromTex) { fromTex.dispose(); fromTex = null; }
    },
    dispose() {
      if (fromTex) fromTex.dispose();
      fromTex = null;
      mesh.geometry.dispose(); mat.dispose();
    },
  };
}

/** The held frame while a DOM veil (Notes' leaves) closes over it: defocus and dim with the step (k 0..1). */
export function blurCover(k) {
  const e = ease.sine(k);
  return { from: 1, blur: 9 * e, dim: 0.35 * e, clouds: null };
}
/** The held frame under the gathering clouds (k 0..1). */
export function cloudCover(k, style = 'contact') {
  const e = ease.sine(clamp01(k / 0.85));
  return { from: 1, blur: 10 * e, dim: 0.3 * e, style, clouds: { gather: k, part: 0 } };
}

// ---------------------------------------------------------------- the cove's own way back
/** shot: the #world-shot canvas (the world's last frame, opaque, displayed above the live cove). Resolves when
 *  it has dissolved (the caller hides it). */
export function coveReturn(shot, ms = RETURN_MS) {
  if (!shot || !shot.width) return Promise.resolve();
  // a soft copy at 1/8 size (two halving steps first, so it is smooth, not blocky), beneath the sharp one
  let soft = null;
  try {
    const step = (src, w, h) => { const c = document.createElement('canvas'); c.width = Math.max(2, w); c.height = Math.max(2, h); const g = c.getContext('2d'); g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return c; };
    const a = step(shot, Math.round(shot.width / 2), Math.round(shot.height / 2));
    const b = step(a, Math.round(a.width / 2), Math.round(a.height / 2));
    soft = step(b, Math.round(b.width / 2), Math.round(b.height / 2));
    soft.setAttribute('aria-hidden', 'true');
    soft.className = 'world-shot-soft';
    Object.assign(soft.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: shot.style.zIndex || '12' });
    shot.parentNode.insertBefore(soft, shot);
  } catch { soft = null; }
  const run = (node, frames, opts) => {
    let an = null;
    try { an = node.animate(frames, { fill: 'forwards', ...opts }); } catch { /* no WAAPI */ }
    if (!an) return Promise.resolve();
    return Promise.race([an.finished.catch(() => null), new Promise((r) => setTimeout(r, (opts.duration || 0) + (opts.delay || 0) + 150))]);
  };
  // the sharp frame gives way to the soft one in the first half (opacity only: compositor work, no resampling),
  // the soft one dissolves into the cove from a quarter in
  const runs = [run(shot, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.55, easing: 'cubic-bezier(.4, 0, .6, 1)' })];
  if (soft) runs.push(run(soft, [{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.8, delay: ms * 0.2, easing: 'cubic-bezier(.45, 0, .3, 1)' }));
  return Promise.all(runs).then(() => {
    if (soft) soft.remove();
    try { shot.getAnimations().forEach((an) => an.cancel()); } catch { /* gone */ }
    shot.style.opacity = '0';
  });
}

// ---------------------------------------------------------------- v11 Part T: things blown away (leaves, grass)
// Owner (Part T): "the leaves that fly out afterwards ... a bit more slower and blowing away, and more in shadow to
// the lighting, like slower and then quicker and quick build out to being blown away, with that gust passing
// through to start off the transition after. Same for contact instead it's gonna be grass flying away now."
//   FLYERS.leaves  (Notes)    the tree's own scanned leaves (assets/notes/leaf-atlas.webp, 8 x 2 cells), shaded in
//                             the night's deep greens, a cool moonlit edge on the side toward the moon (upper right)
//   FLYERS.grass   (Contact)  blades and seed heads drawn in the shader (tapered, bent, a feathered plume), slate
//                             blue-green in the blue hour, the same cool edge
// One instanced draw (all the pieces) over a dark body of the same colour, on the shared renderer, after the held
// frame (cover) or after the new world's frame (reveal); every piece's motion is computed in the vertex shader from
// the step's progress k, so the CPU does nothing per piece.
//   cover   the pieces are swept in from the left on the wind (the left first), the body following them, until the
//           screen is closed
//   reveal  first a gust passes through, left to right (~0.55 s): the pieces sway and ripple as it goes; then they
//           lift away, slowly at first, then quicker and quicker (ease-in), blown off to the right and up, tumbling,
//           the left ones first; the body clears behind them and the new world shows
export const FLYERS = {
  leaves: { coverMs: 950, revealMs: 2000, url: 'assets/notes/leaf-atlas.webp', body: [0.030, 0.043, 0.045] },
  grass: { coverMs: 900, revealMs: 1900, url: null, body: [0.055, 0.066, 0.098] },
};
const REVEAL_GUST = 0.28;          // the share of the reveal the gust takes to cross the screen

const FLY_VS = /* glsl */`
in vec4 aA;            // rest x, y (screen shares, y up), size (screen heights), seed
in vec4 aB;            // layer 0 back .. 2 front, kind (leaf cell 0..15 | grass 0 blade, 1 seed head), rest angle, seed 2
uniform float uPhase, uK, uTime, uAspect, uGust;
out vec2 vUv;
out float vLayer, vKind, vAlpha, vSeed;
out vec2 vMoon;        // the moon's direction in the piece's own frame
const vec2 MOON = vec2(0.6, 0.8);
void main() {
  vec2 p = aA.xy;
  float s = aA.z, r = aA.w, r2 = aB.w, layer = aB.x;
  float ang = aB.z;
  float alpha = 1.0;
  float narrow = 0.0;
  if (uPhase < 0.5) {
    // swept in from the left on the wind, the left ones first, the near ones a beat behind
    float d = clamp(p.x, 0.0, 1.0) * 0.32 + r * 0.12 + (layer > 1.5 ? 0.08 : 0.0);
    float t = clamp((uK - d) / 0.56, 0.0, 1.0);
    float e = 1.0 - pow(1.0 - t, 3.0);
    vec2 from = vec2(p.x - 1.25 - 0.5 * r, p.y + 0.3 * (r2 - 0.5) - 0.12);
    p = mix(from, p, e);
    ang += (1.0 - e) * (2.5 + 3.5 * r) * (r2 > 0.5 ? 1.0 : -1.0);
    narrow = 0.5 * (1.0 - e) * abs(sin(uTime * 7.0 + r * 20.0));
    alpha = smoothstep(0.0, 0.12, t);
  } else {
    // the gust crosses first: each piece sways and lifts a little as the front passes, and keeps a stir after it
    float g = mix(-0.3, 1.3, clamp(uK / uGust, 0.0, 1.0));
    float near = exp(-pow((p.x - g) / 0.13, 2.0));
    float passed = smoothstep(g + 0.05, g - 0.2, p.x);
    ang += near * (0.45 + 0.25 * r) * sin(uTime * 8.0 + r * 6.3) + near * 0.3 + passed * 0.06 * sin(uTime * 5.0 + r * 9.0);
    p += vec2(0.012, 0.016) * near * (0.5 + layer * 0.4);
    narrow = 0.35 * near * abs(sin(uTime * 9.0 + r * 13.0));
    // then blown away: slow, then quicker and quicker (ease-in), the left ones first
    float st = uGust * 0.85 + 0.36 * clamp(aA.x, 0.0, 1.0) + 0.1 * r - 0.04 * layer;
    float tau = clamp((uK - st) / max(0.05, 1.0 - st), 0.0, 1.0);
    float tr = pow(tau, 2.6);
    vec2 dir = normalize(vec2(1.0, 0.28 + 0.5 * (r2 - 0.5)));
    p += dir * tr * (1.7 + 0.9 * r) * (0.85 + 0.2 * layer) + vec2(0.0, 0.05 * sin(tau * 7.0 + r * 9.0) * tau);
    ang += tr * (4.0 + 6.0 * r) * (r2 > 0.5 ? 1.0 : -1.0);
    narrow = max(narrow, 0.6 * tau * abs(sin(uTime * 6.0 + r * 17.0)));
  }
  // the piece's own quad: leaves 1:2, blades long and thin, seed heads a little wider
  float wq = KIND_W;
  vec2 c = position.xy * vec2(s * wq * (1.0 - narrow), s);
  float ca = cos(ang), sa = sin(ang);
  vec2 rc = vec2(c.x * ca - c.y * sa, c.x * sa + c.y * ca);
  vec2 q = p + vec2(rc.x / uAspect, rc.y);
  gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
  vUv = uv;
  vLayer = layer; vKind = aB.y; vAlpha = alpha; vSeed = r;
  vMoon = vec2(MOON.x * ca + MOON.y * sa, -MOON.x * sa + MOON.y * ca);
}`;

export const FLY_FS_LEAVES = /* glsl */`
precision highp float;
in vec2 vUv;
in float vLayer, vKind, vAlpha, vSeed;
in vec2 vMoon;
out vec4 outColor;
uniform sampler2D tAtlas;
void main() {
  float k = floor(vKind + 0.5);
  vec2 cell = vec2(mod(k, 8.0), floor(k / 8.0));
  vec2 auv = vec2((cell.x + vUv.x) / 8.0, 1.0 - (cell.y + 1.0 - vUv.y) / 2.0);
  vec4 t = texture(tAtlas, auv);
  float a = clamp((t.a - 0.25) / 0.6, 0.0, 1.0);
  if (a < 0.01) discard;
  // the scan's own light gives the veins; the night's greens, darker behind
  float L = dot(t.rgb, vec3(0.3, 0.55, 0.15));
  vec3 deep = vec3(0.024, 0.036, 0.036), mid = vec3(0.072, 0.100, 0.092);
  vec3 col = mix(deep, mid, clamp(0.35 + 1.4 * (L - 0.35), 0.0, 1.0));
  col *= mix(0.72, 1.05, vLayer / 2.0) * (0.85 + 0.3 * vSeed);
  // a cool moonlit edge where the blade faces the moon (its alpha falls off toward it)
  vec2 off = vMoon * vec2(1.0 / 8.0, 1.0 / 2.0) * 0.022;
  float a2 = clamp((texture(tAtlas, auv + off).a - 0.25) / 0.6, 0.0, 1.0);
  float rim = clamp(a - a2, 0.0, 1.0);
  col += vec3(0.20, 0.25, 0.30) * rim * (0.55 + 0.45 * vLayer / 2.0);
  // the stalk end a little darker (the blade curves away)
  col *= 0.85 + 0.25 * vUv.y;
  float al = a * vAlpha;
  outColor = vec4(col * al, al);
}`;

export const FLY_FS_GRASS = /* glsl */`
precision highp float;
in vec2 vUv;
in float vLayer, vKind, vAlpha, vSeed;
in vec2 vMoon;
out vec4 outColor;
float h1(float n) { return fract(sin(n * 91.345) * 47453.17); }
void main() {
  float v = vUv.y, u = vUv.x - 0.5;
  float bend = (vSeed - 0.5) * 0.5;
  float cx = bend * v * v;
  float a, side;
  vec3 base = vec3(0.040, 0.050, 0.066), tip = vec3(0.095, 0.110, 0.140);
  if (vKind < 0.5) {
    // a blade: tapered to a point, bent
    float w = (0.46 * pow(1.0 - v, 0.85) + 0.02) * (0.35 + 0.65 * smoothstep(0.0, 0.1, v));   // (rounded at its foot too)
    float d = abs(u - cx);
    float aa = fwidth(u) * 1.2 + 0.002;
    a = 1.0 - smoothstep(w - aa, w + aa, d);
    side = (u - cx) / max(w, 0.001);
  } else {
    // a seed head: a thin stem, a feathered plume on its upper part
    float stem = 1.0 - smoothstep(0.03, 0.06, abs(u - cx));
    float pv = clamp((v - 0.42) / 0.58, 0.0, 1.0);
    float pw = 0.42 * sin(pv * 3.1416) * (0.75 + 0.25 * sin(v * 40.0 + vSeed * 30.0));
    float plume = (1.0 - smoothstep(pw * 0.6, pw, abs(u - cx))) * step(0.42, v);
    plume *= 0.55 + 0.45 * h1(floor(v * 60.0) + floor((u - cx) * 20.0) * 7.0 + vSeed * 100.0);
    a = max(stem * step(v, 0.95), plume * 0.85);
    side = (u - cx) / 0.42;
    tip = vec3(0.13, 0.13, 0.16);
  }
  if (a < 0.01) discard;
  vec3 col = mix(base, tip, smoothstep(0.1, 1.0, v));
  col *= mix(0.7, 1.05, vLayer / 2.0) * (0.85 + 0.3 * vSeed);
  // the cool edge on the side facing the moon
  float facing = clamp(side * sign(vMoon.x + 1e-4), 0.0, 1.0);
  col += vec3(0.16, 0.18, 0.26) * smoothstep(0.55, 1.0, facing) * (0.5 + 0.5 * v);
  float al = a * vAlpha;
  outColor = vec4(col * al, al);
}`;

const BODY_VS = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BODY_FS = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform float uPhase, uK, uGust, uTime, uAspect;
uniform vec3 cBody;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y); }
void main() {
  vec2 q = vec2(vUv.x * uAspect, vUv.y);
  float n = 0.6 * vnoise(q * 5.0 + vec2(uTime * 0.2, 0.0)) + 0.4 * vnoise(q * 13.0 - vec2(0.0, uTime * 0.3));
  float x = vUv.x + 0.18 * (n - 0.5);
  float a;
  if (uPhase < 0.5) {
    // the dark mass follows the pieces in from the left; closed by the end
    float f = mix(-0.35, 1.35, smoothstep(0.08, 0.92, uK));
    a = smoothstep(f + 0.12, f - 0.12, x);
  } else {
    // it clears behind the pieces as they are blown off, left to right
    // (it goes as the pieces start to move, softly, so the world shows between the pieces blown away)
    float f = mix(-0.45, 1.45, smoothstep(uGust * 0.8, uGust + 0.45, uK));
    a = smoothstep(f - 0.3, f + 0.3, x) * (1.0 - smoothstep(uGust + 0.2, uGust + 0.6, uK));
  }
  vec3 col = cBody * (0.8 + 0.4 * n);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  outColor = vec4(col * a, a);
}`;

/** Lay the pieces out once: jittered grids over a little more than the screen, three depths. → Float32Arrays */
function layoutFlyers(type) {
  let s = type === 'grass' ? 97 : 31;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const A = [], B = [];
  const add = (x, y, size, layer, kind, rot) => { A.push(x, y, size, rnd()); B.push(layer, kind, rot, rnd()); };
  const grid = (cols, rows, fn) => { for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) fn(((i + rnd()) / cols) * 1.2 - 0.1, ((j + rnd()) / rows) * 1.2 - 0.1); };
  if (type === 'leaves') {
    grid(13, 8, (x, y) => add(x, y, 0.20 + 0.08 * rnd(), 0, Math.floor(rnd() * 16), rnd() * 6.283));
    grid(26, 15, (x, y) => add(x, y, 0.085 + 0.05 * rnd(), 1, Math.floor(rnd() * 16), rnd() * 6.283));
    grid(7, 4, (x, y) => add(x, y, 0.24 + 0.1 * rnd(), 2, Math.floor(rnd() * 16), rnd() * 6.283));
  } else {
    // blades lean with the wind (to the right), a few seed heads among them
    grid(22, 9, (x, y) => add(x, y, 0.30 + 0.14 * rnd(), 0, rnd() < 0.12 ? 1 : 0, -0.5 + 0.7 * (rnd() - 0.5)));
    grid(44, 16, (x, y) => add(x, y, 0.16 + 0.10 * rnd(), 1, rnd() < 0.1 ? 1 : 0, -0.55 + 0.9 * (rnd() - 0.5)));
    grid(9, 4, (x, y) => add(x, y, 0.36 + 0.16 * rnd(), 2, rnd() < 0.3 ? 1 : 0, -0.4 + 0.6 * (rnd() - 0.5)));
  }
  return { A: new Float32Array(A), B: new Float32Array(B), n: A.length / 4 };
}

/** The pieces and their body on the shared renderer, made on first use per type. */
export function createFlyers(THREE, renderer) {
  const made = new Map();     // type → { scene, U, ready }
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const t0 = performance.now();
  function make(type) {
    if (made.has(type)) return made.get(type);
    const F = FLYERS[type];
    const U = {
      uPhase: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 16 / 9 }, uGust: { value: REVEAL_GUST },
      tAtlas: { value: null }, cBody: { value: new THREE.Vector3(...F.body) },
    };
    const blend = { depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
    const body = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ name: `transition.${type}.body`, glslVersion: THREE.GLSL3, vertexShader: BODY_VS, fragmentShader: BODY_FS, uniforms: U, ...blend }));
    body.frustumCulled = false; body.renderOrder = 0;
    const L = layoutFlyers(type);
    const plane = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(L.A, 4));
    g.setAttribute('aB', new THREE.InstancedBufferAttribute(L.B, 4));
    g.instanceCount = L.n;
    const vs = FLY_VS.replace('KIND_W', type === 'leaves' ? '0.5' : '(aB.y > 0.5 ? 0.22 : 0.065)');
    const pieces = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: `transition.${type}.pieces`, glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: type === 'leaves' ? FLY_FS_LEAVES : FLY_FS_GRASS, uniforms: U, ...blend }));
    pieces.frustumCulled = false; pieces.renderOrder = 1;
    const scene = new THREE.Scene();
    scene.add(body, pieces);
    const M = { scene, U, ready: null, count: L.n };
    M.ready = (F.url ? loadTexture(F.url, { srgb: false, repeat: false }).then((t) => {
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; U.tAtlas.value = t;
      try { renderer.initTexture(t); } catch { /* on first use */ }
    }) : Promise.resolve()).then(() => {
      // compiled and uploaded before the passage's clock starts (a 1-pixel read waits for the GPU)
      try { renderer.compile(scene, cam); const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } catch { /* on first use */ }
      return true;
    }).catch((err) => { console.warn(`[transitions] ${type}`, err); made.delete(type); return false; });
    made.set(type, M);
    return M;
  }
  return {
    ready: (type) => (FLYERS[type] ? make(type).ready : Promise.resolve(false)),
    /** one frame: phase 'cover' | 'reveal', k 0..1, drawn over what is on the canvas */
    draw(type, phase, k) {
      const M = make(type);
      const U = M.U;
      U.uPhase.value = phase === 'reveal' ? 1 : 0;
      U.uK.value = k;
      U.uTime.value = (performance.now() - t0) / 1000;
      U.uAspect.value = innerWidth / Math.max(1, innerHeight);
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, innerWidth, innerHeight);
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      try { renderer.render(M.scene, cam); } finally { renderer.autoClear = ac; }
    },
  };
}
