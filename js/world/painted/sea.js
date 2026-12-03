// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the beach and the sea (js/world/painted/sea.js, v11b, cove builder).
//  The owner's emphasis (BRIEF_V11 E.2): waves as in 36 and in life. Real 3D water over a real seabed:
//    • the ground (tools/cove_painted_land.py: the curving beach, a sand bar ~16 m out, the grassy bank at the
//      lower left) is one height field; the water reads its depth from the same texture
//    • the swell: the classic cove's wave model (js/world/water-waves.js wavesGLSL: the warped swell clock that
//      the surf sound follows, set strengths, Green's-law shoaling, the steepening front, breaking into a
//      bore where H > 0.78·depth) driven by a travel-time field τ baked on this bed (crests slow down, bunch
//      up and bend parallel to the curved beach). So a swell rises a little, steepens, its lip turns white
//      and it crashes / spills over the bar, runs on as a bore, rushes up the sand as a thin sheet with a
//      lace of foam, slides back and leaves the sand dark and glossy for a while. Irregular: every crest has
//      its own strength, its own along-shore variation and its own arrival jitter (no short loop).
//    • light: blue-hour sky in the reflection (common.js skyBase, the cloud layer's reflection, the soft rose
//      afterglow), a restrained moon path (narrow, broken by the waves), translucent green-violet faces on
//      steep waves, foam lit by the sky (never glowing)
//    createSea(THREE, opts) → Promise<{ group, ground, water, update(t, wave), heightAt(x, d), dispose() }>
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';
import { wavesGLSL, windWaves, SURF } from '../water-waves.js';
import { FW, FOCAL, rayDir, MOON } from './layout.js';

const DIR = 'assets/cove-painted/';
const WAVES = windWaves([0.35, -0.94]);       // the breeze blows onshore-ish (toward the viewer, a little right)

const PAINTED_SWELL_GLSL = /* glsl */`
// ---- the painted surf (36: an open beach, so bigger than the classic cove's sheltered bay; same clock)
// Green's-law shoaling from H0 at dRef, a front that steepens and a crest that peaks over the bar, breaking
// where H > 0.78 depth into a spilling bore (0.6 depth) with a long foamy back.
float paintedSwell(float d, float theta, vec2 xz, out float dhdu, out vec4 info) {
  float n = floor(theta + 0.5), u = theta - n;
  float S = crestStrength(n);
  float dd = max(d, 0.02);
  float Hu = 0.95 * S * (1.0 + crestVariation(xz, n)) * pow(3.0 / max(dd, 0.3), 0.25);
  float brk = sstep(0.85, 1.25, Hu / (0.78 * dd));
  float H = mix(Hu, 0.6 * dd, brk) * sstep(0.0, 0.12, d);
  float shoal = sstep(9.0, 0.9, d);
  float p = 1.0 + 6.0 * shoal, sk = 0.5 * shoal;
  float e = u < 0.0 ? 1.0 - sk : 1.0 + sk;
  float a2 = max(2.0 * abs(u), 1e-5);
  float w = sign(u) * 0.5 * pow(a2, e);
  float dw = e * pow(a2, e - 1.0);
  float c = 0.5 + 0.5 * cos(6.2831853 * w);
  float fU = pow(c, p);
  float dfU = p * pow(max(c, 1e-5), p - 1.0) * (-3.14159265 * sin(6.2831853 * w)) * dw;
  float fB, dfB;
  if (u < 0.0) {
    float q = clamp(u / 0.035, -1.0, 0.0);
    fB = 0.5 + 0.5 * cos(3.14159265 * q);
    dfB = u < -0.035 ? 0.0 : -0.5 * 3.14159265 * sin(3.14159265 * q) / 0.035;
  } else {
    float ex = exp(-u / 0.2);
    fB = (ex - 0.0821) / 0.9179;
    dfB = -ex / (0.2 * 0.9179);
  }
  dhdu = H * mix(dfU, dfB, brk);
  info = vec4(u, brk, S, H);
  return H * mix(fU, fB, brk);
}
float paintedMean(float d) {
  float dd = max(d, 0.02);
  float Hu = 0.68 * pow(3.0 / max(dd, 0.3), 0.25);
  float brk = sstep(0.85, 1.25, Hu / (0.78 * dd));
  float H = mix(Hu, 0.6 * dd, brk) * sstep(0.0, 0.12, d);
  float p = 1.0 + 6.0 * sstep(9.0, 0.9, d);
  return H * mix(cosPowMean(p), 0.2, brk);
}
`;

// the cove's crests travel slower than the baked shallow-water speed (×1/TAU_SCALE): shorter, heavier-looking
// swells, so two crests are often in the surf zone at once (one breaking outside while the last one runs up)
const TAU_SCALE = 1.45;
const GROUND_GLSL = /* glsl */`
#define TAU_SCALE ${TAU_SCALE.toFixed(3)}
uniform sampler2D uGround;     // R: bed / ground height (m)
uniform sampler2D uTau;        // R: crest travel time to the waterline (s)
uniform vec4 uGroundRect;      // x0, x1, d0, d1
float groundH(vec2 xz) {
  vec2 uv = vec2((xz.x - uGroundRect.x) / (uGroundRect.y - uGroundRect.x), (-xz.y - uGroundRect.z) / (uGroundRect.w - uGroundRect.z));
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    float far = max(0.0, -xz.y - uGroundRect.w);
    return -14.0 - far * 0.04;
  }
  return texture2D(uGround, uv).r;
}
float tauAt(vec2 xz) {
  vec2 uv = vec2((xz.x - uGroundRect.x) / (uGroundRect.y - uGroundRect.x), (-xz.y - uGroundRect.z) / (uGroundRect.w - uGroundRect.z));
  float edge = 0.0;
  if (uv.y > 1.0) edge = (-xz.y - uGroundRect.w) / 11.7;
  uv = clamp(uv, 0.0, 1.0);
  return (texture2D(uTau, uv).r + edge) * TAU_SCALE;
}
`;

// ---------------------------------------------------------------------------------------------- the water
const WATER_VERT = /* glsl */`
precision highp float;
uniform float uTime;
uniform vec4 uWave;            // phase, period, strength, swash level (m)
uniform float uCycle;
varying vec3 vWorld;
varying vec4 vInfo;            // u, breaking, strength, crest height
varying float vDepth;
varying float vTheta;
varying vec2 vSlope;
${COMMON_GLSL}
${GROUND_GLSL}
${wavesGLSL(WAVES)}
${PAINTED_SWELL_GLSL}
void main() {
  vec3 p = position;
  vec2 xz = p.xz;
  float bed = groundH(xz);
  float d = -bed;
  float dist = length(xz);
  float h = 0.0;
  vec4 info = vec4(0.5, 0.0, 0.0, 0.0);
  vec2 slope = vec2(0.0);
  float theta = 0.0;
  if (d > 0.0) {
    float tau = tauAt(xz);
    vec3 clk = swellClock(uTime + tau);
    theta = clk.x;
    float dhdu;
    h = paintedSwell(d, theta, xz, dhdu, info) - paintedMean(d);
    // slope of the swell: dh/du · dθ/dx, dθ/dx = rate · ∇τ (finite differences of the τ field)
    float e = 0.6;
    vec2 gt = vec2(tauAt(xz + vec2(e, 0.0)) - tauAt(xz - vec2(e, 0.0)), tauAt(xz + vec2(0.0, e)) - tauAt(xz - vec2(0.0, e))) / (2.0 * e);
    slope = dhdu * clk.y * gt;
    // a breaking crest leans forward: shift the lip toward the shore (along −∇τ)
    float lean = info.y * sstep(-0.06, 0.0, info.x) * sstep(0.08, 0.0, info.x) * info.w * 0.6;
    vec2 dir = -gt / max(length(gt), 1e-4);
    p.xz += dir * lean;
  }
  // the swash sheet over the beach and the inner surf
  float lvl = swashLevel(xz, uWave.x + uCycle);
  h += lvl * swashWeight(d);
  float lost;
  vec2 ws;
  float wm = windMask(-dist, d) * (1.0 - sstep(200.0, 2500.0, dist));
  h += windWaves(xz, uTime, wm, vec2(0.0), vec2(0.0), ws, lost) * geometryFade(dist * 0.4);
  slope += ws;
  p.y = h;
  vWorld = p;
  vInfo = info;
  vDepth = h - bed;
  vTheta = theta;
  vSlope = slope;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const WATER_FRAG = /* glsl */`
precision highp float;
uniform float uTime;
uniform vec4 uWave;
uniform float uCycle;
uniform vec3 uMoonDir;
uniform sampler2D uFoam;       // tileable foam texture (R)
uniform sampler2D uCloudRefl;  // the cloud layer seen in the water (screen-space, mirrored)
uniform vec2 uView;            // drawing-buffer size
uniform float uHorizonUV;      // the sea horizon's height in gl_FragCoord uv (0 = bottom)
uniform vec4 uWash[4];         // surf rocks: x, d (m), foot radius (m), time of the last white-water hit (s)
varying vec3 vWorld;
varying vec4 vInfo;
varying float vDepth;
varying float vTheta;
varying vec2 vSlope;
${COMMON_GLSL}
${GROUND_GLSL}
${wavesGLSL(WAVES)}
${PAINTED_SWELL_GLSL}
float foamTex(vec2 p) { return texture2D(uFoam, p).r; }

void main() {
  vec3 p = vWorld;
  vec3 V = cameraPosition - p;
  float dist = length(V); V /= dist;
  float bed = groundH(p.xz);
  float depth = p.y - bed;
  if (depth < 0.0) discard;
  // normal: the swell and wind slopes + fine ripples (noise), the ripples fading with distance
  vec2 sl = vSlope;
  float rip = 1.0 - sstep(60.0, 900.0, dist);
  vec2 q = p.xz * vec2(0.9, 1.6);
  float t = uTime;
  vec2 r1 = vec2(vnoise(q + vec2(t * 0.35, t * 0.22)) - vnoise(q + vec2(0.5, 0.0) + vec2(t * 0.35, t * 0.22)),
                 vnoise(q + vec2(t * 0.35, t * 0.22)) - vnoise(q + vec2(0.0, 0.5) + vec2(t * 0.35, t * 0.22)));
  vec2 q2 = p.xz * vec2(3.1, 5.2);
  vec2 r2 = vec2(vnoise(q2 - vec2(t * 0.8, t * 0.5)) - vnoise(q2 + vec2(0.5, 0.0) - vec2(t * 0.8, t * 0.5)),
                 vnoise(q2 - vec2(t * 0.8, t * 0.5)) - vnoise(q2 + vec2(0.0, 0.5) - vec2(t * 0.8, t * 0.5)));
  sl += (r1 * 0.22 + r2 * 0.12) * rip;
  // far away, the ripples average into a smooth glossy sheet with a few long streaks
  vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
  float far = sstep(400.0, 4000.0, dist);
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), far * 0.6));
  vec3 R = reflect(-V, n);
  R.y = abs(R.y);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  // the wave facets of a real sea mirror sky well above the horizon (36: the sea darker than the sky at the horizon)
  vec3 refl = skyBase(normalize(vec3(R.x, max(R.y, 0.04) + 0.035 * (1.0 - far * 0.3), R.z))) * vec3(0.92, 1.0, 1.02);
  // clouds in the water: the cloud layer sampled at the mirrored screen position, broken by the slopes
  vec2 suv = gl_FragCoord.xy / uView;
  vec2 ruv = vec2(suv.x + sl.x * 0.05, 2.0 * uHorizonUV - suv.y - abs(sl.y) * 0.04 - 0.004);
  vec4 cr = texture2D(uCloudRefl, ruv);
  refl = mix(refl, cr.rgb / max(cr.a, 1e-3), cr.a * 0.8);
  // the moon path: narrow and broken (a glitter of facets facing the moon)
  vec3 Hm = normalize(uMoonDir + V);
  float spec = pow(max(dot(n, Hm), 0.0), 600.0) * 0.45 + pow(max(dot(n, Hm), 0.0), 70.0) * 0.08;
  vec3 moonC = vec3(1.0, 0.86, 0.80) * spec * (1.0 - sstep(30.0, 6.0, dist));
  {
    // the glow of the bright cloud and the low sky over there, drawn down the water as a broken column
    float sx = gl_FragCoord.x / uView.x;
    float colm = exp(-pow((sx - 0.772 + 0.006 * sin(p.z * 0.05)) / 0.03, 2.0));
    float glint = sstep(0.45, 0.85, vnoise(vec2(p.x * 0.22 / max(1.0, dist * 0.004), p.z * 2.6) + uTime * vec2(0.2, 0.9)) + sl.y * 2.5);
    moonC += vec3(0.42, 0.27, 0.27) * colm * glint * sstep(12.0, 70.0, dist) * 1.1;
  }
  // body colour: deep indigo-teal, shallows showing the sand (lit by the sky), steep faces translucent
  vec3 deep = vec3(0.016, 0.022, 0.05);
  vec3 sand = vec3(0.16, 0.15, 0.2) * 0.55;
  float absorb = exp(-max(depth, 0.0) * 0.9);
  vec3 body = mix(deep, sand, absorb * 0.85);
  float steep = clamp(length(vSlope) * 2.2, 0.0, 1.0);
  float face = sstep(-0.22, -0.02, vInfo.x) * (1.0 - sstep(-0.01, 0.02, vInfo.x)) * sstep(0.35, 1.0, vInfo.y + steep);
  body += vec3(0.030, 0.06, 0.07) * face * (0.5 + 0.5 * vInfo.z);
  vec3 col = mix(body, refl, F);
  col += moonC;
  // ---- foam: the breaking lip, the bore's whitewater, the residual patches, the swash lace (the surf state
  // per pixel, so the lines stay crisp between the mesh rows)
  vec4 fi = vInfo;
  float theta = vTheta, tauP = 0.0;
  if (depth > 0.0 && dist < 400.0) {
    float dh; float dd = max(-bed, 0.0);
    tauP = tauAt(p.xz);
    theta = swellClock(uTime + tauP).x;
    paintedSwell(dd, theta, p.xz, dh, fi);
  }
  float u = fi.x, brk = fi.y, S = fi.z;
  // white water texture: the bubble lace at two rotated scales, broken by noise (no visible repeat)
  vec2 fp = p.xz * vec2(0.18, 0.6) + vec2(0.0, uTime * 0.015);      // denser across: perspective squashes depth
  vec2 fr = mat2(0.8, -0.6, 0.6, 0.8) * (p.xz * vec2(0.34, 1.0)) - vec2(uTime * 0.01, 0.0);
  float ft = foamTex(fp) * 0.45 + foamTex(fr + 0.37) * 0.3 + vnoise(p.xz * vec2(0.8, 2.4) + uTime * 0.05) * 0.25;
  ft = mix(ft, vnoise(p.xz * vec2(2.6, 7.0) - uTime * 0.12), 0.25);
  // along the crest the break comes and goes (sections peel, others only crumble)
  float sect = sstep(0.2, 0.75, vnoise(p.xz * vec2(0.045, 0.09) + floor(theta + 0.5) * 3.7));
  // lip and curl: the crest and the upper front face of a breaking or nearly breaking wave tumble white,
  // combed into vertical runnels as the face pitches
  float near = sstep(0.5, 1.0, brk + 0.35 * steep) * (0.55 + 0.45 * sect);
  float runnel = vnoise(vec2(p.x * 1.6, p.y * 3.0) + floor(theta + 0.5) * 5.1);
  float lip = near * sstep(-0.12, -0.03, u) * (1.0 - sstep(0.01, 0.07, u)) * (0.65 + 0.35 * ft + 0.3 * runnel);
  // the bore: a broad band of whitewater riding the front, breaking up behind it into patches
  float sectB = sstep(0.28, 0.62, vnoise(vec2(p.x * 0.075 + floor(theta + 0.5) * 7.3, floor(theta + 0.5) * 1.9)) * 0.75 + vnoise(vec2(p.x * 0.3, theta * 0.2)) * 0.25);
  float bore = brk * sstep(-0.03, 0.008, u) * exp(-max(u, 0.0) / 0.3) * (0.18 + 0.82 * sectB);
  float trail = brk * sstep(0.0, 0.08, u) * exp(-max(u, 0.0) / 0.6) * 0.85 * (0.35 + 0.65 * sectB);
  float foam = clamp(lip * 1.4 + bore + trail * sstep(0.32, 0.68, ft), 0.0, 1.0);
  foam = sstep(0.3, 0.46, foam * (0.62 + 0.75 * ft));                  // crisp white, not a satin sheet
  // residual foam: what the last breaker left on the surf zone (inshore of the bars), streaks and patches
  // lying along the crests, drifting shoreward and thinning until the next one breaks (the surf zone is never
  // a clean sheet, 36)
  float since = fract(theta);
  float surfZone = sstep(2.4, 1.2, -bed) * sstep(0.0, 0.4, depth) * (1.0 - far);
  float streak = vnoise(vec2(p.x * 0.09 + tauP * 0.3, (tauP + since * 0.9) * 2.6)) * 0.6 + vnoise(vec2(p.x * 0.31, (tauP + since * 0.9) * 7.0) + 4.0) * 0.4;
  float resid = surfZone * sstep(0.55, 1.0, brk + 0.3) * (0.45 + 0.55 * S);
  float rthr = 0.42 + 0.42 * since;
  foam = max(foam, resid * sstep(rthr, rthr + 0.18, streak * 0.7 + ft * 0.45) * (0.9 - 0.5 * since));
  // the swash: a thin sheet with its foam edge, and lace left behind as it slides back
  float swash = 1.0 - sstep(0.02, 0.35, depth);
  float lace = swash * sstep(0.45, 0.7, ft + 0.25 * sin(p.x * 0.7 + uTime * 0.3));
  foam = max(foam, lace * 0.8 * sstep(0.0, 0.03, depth));
  // around the surf rocks: a ring of foam always worked by the wash, flaring white after each hit and draining
  for (int i = 0; i < 4; i++) {
    vec4 w = uWash[i];
    if (w.z <= 0.0) continue;
    vec2 dr = p.xz - vec2(w.x, -w.y);
    float rr = length(dr * vec2(1.0, 1.25)) / w.z;
    float age = uTime - w.w;
    float fresh = age >= 0.0 ? exp(-age / 2.6) : 0.0;
    float ring = sstep(1.5 + 0.9 * fresh, 0.95, rr + 0.25 * (ft - 0.5));
    foam = max(foam, ring * sstep(0.5 - 0.3 * fresh, 0.75 - 0.2 * fresh, ft + 0.15 * runnel) * (0.55 + 0.45 * fresh));
  }
  // the face of a rising wave, just before the crest: deep, a little translucent, darker than the sea
  float faceD = sstep(-0.2, -0.06, u) * (1.0 - sstep(-0.05, 0.0, u)) * sstep(0.3, 0.9, steep + brk * 0.5) * (1.0 - far);
  col = mix(col, vec3(0.016, 0.03, 0.055) + vec3(0.01, 0.025, 0.03) * vInfo.z, faceD * 0.55);
  // foam is lit by the sky and the afterglow (it is white water, not a light)
  vec3 foamC = vec3(0.30, 0.31, 0.43) + vec3(0.16, 0.08, 0.09) * sstep(-0.1, 0.6, -V.x);
  // tumbling white water: bright lit heads, grey-violet shadowed hollows between them, darker as it thins
  float heads = sstep(0.35, 0.8, ft + 0.25 * runnel);
  foamC *= mix(0.62, 1.1, heads) * mix(0.8, 1.0, sstep(0.3, 0.9, foam)) * (1.0 + 0.3 * sstep(0.2, 0.8, lip));
  foam *= mix(0.55, 1.0, sstep(0.2, 0.6, ft + 0.4 * lip));
  col = mix(col, foamC, foam * (1.0 - far));
  // the thin sheet's edge fades into the sand (alpha)
  float a = sstep(0.0, 0.06, depth);
  col = applyAir(col, p, cameraPosition, -0.55);
  gl_FragColor = vec4(col, a);
}
`;

// ---------------------------------------------------------------------------------------------- the ground
const GROUND_VERT = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const GROUND_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uSand, uSandN;
uniform float uTime;
uniform vec4 uWave;
uniform float uCycle;
uniform vec4 uWet;             // peak swash level of this cycle, time since that peak (s), previous peak, unused
uniform sampler2D uCloudRefl;  // the clouds alone, mirrored (index.js), shared with the water
uniform vec2 uView;
uniform float uHorizonUV;
varying vec3 vWorld;
varying vec3 vNormal;
${COMMON_GLSL}
${GROUND_GLSL}
void main() {
  vec3 p = vWorld;
  // the bed under more than half a metre of water is never seen (the water is opaque there): flat and cheap
  if (p.y < -0.6) { gl_FragColor = vec4(0.012, 0.016, 0.03, 1.0); return; }
  vec3 n = normalize(vNormal);
  float dist = length(p - cameraPosition);
  vec3 sd = texture2D(uSand, p.xz * 0.35).rgb;
  float sl = luma(sd);
  // lavender-grey sand (36), a little texture showing near the viewer
  // cool grey-lavender sand (36), broad damp / dry patches, wind ripples catching the sky near the viewer
  float patchS = fbm(p.xz * 0.11 + 2.3);
  // a pale, warm-grey sand: under the blue-hour sky it reads lilac-grey and lighter than the sea (36)
  vec3 alb = vec3(0.43, 0.39, 0.36) * (0.8 + 0.4 * mix(0.5, sl, 1.0 - sstep(8.0, 40.0, dist))) * (0.84 + 0.32 * patchS);
  float rip = sin(dot(p.xz, vec2(2.3, 0.9)) * 3.0 + fbm3(p.xz * 0.6) * 9.0);
  n = normalize(n + vec3(0.9, 0.0, 0.35) * rip * 0.07 * (1.0 - sstep(6.0, 30.0, dist)) * sstep(0.3, 0.6, p.y));
  alb *= mix(0.52, 1.0, sstep(6.0, 32.0, dist));          // the near sand sinks into shade (36's darker foreground)
  // the dry beach's own marks: old wrack lines along the shore (dark, broken, wavering with the contours), a
  // scatter of darker grit and shell, soft drifts where the wind combed the sand
  float wy = p.y + 0.05 * (fbm3(p.xz * 0.35) - 0.5);
  float wrack = exp(-pow((wy - 0.95) / 0.018, 2.0)) * 0.8 + exp(-pow((wy - 1.32) / 0.024, 2.0)) * 0.55 + exp(-pow((wy - 1.7) / 0.03, 2.0)) * 0.35;
  wrack *= sstep(0.4, 0.7, fbm3(p.xz * vec2(0.5, 0.9) + 7.0)) * (1.0 - sstep(1.9, 2.3, p.y));
  float grit = sstep(0.82, 0.95, vnoise(p.xz * 6.0)) * (1.0 - sstep(6.0, 22.0, dist));
  float drift = sstep(0.45, 0.8, fbm3(vec2(dot(p.xz, vec2(0.9, 0.42)) * 0.9, dot(p.xz, vec2(-0.42, 0.9)) * 0.12) + 3.0));
  alb *= (1.0 - 0.45 * wrack) * (1.0 - 0.3 * grit) * (1.0 + 0.1 * drift);
  // the bank: dark grass soil
  float bank = sstep(1.9, 2.6, p.y) * sstep(0.85, 0.95, 1.0 - abs(n.x) * 0.2);
  alb = mix(alb, vec3(0.06, 0.07, 0.065), sstep(2.0, 3.0, p.y));
  // wet sand: below the last run-up, darkening and glossy, drying slowly behind the retreating water
  float wetLine = max(uWet.x, uWet.z * 0.7);
  float dry = sstep(1.5, 9.0, uWet.y);
  float wet = sstep(wetLine + 0.02, wetLine - 0.04, p.y) * (1.0 - dry * sstep(wetLine - 0.25, wetLine, p.y) * 0.8);
  wet = max(wet, sstep(0.05, -0.05, p.y));
  alb *= mix(1.0, 0.55, wet);
  vec3 col = shade(alb, n, 1.0, 0.4);
  // the wet sand mirrors the sky: the rose afterglow and the lavender band (36's luminous strip)
  vec3 V = normalize(cameraPosition - p);
  vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
  float F = 0.02 + 0.98 * pow(1.0 - max(V.y, 0.0), 5.0);
  float damp = pow(sstep(wetLine + 1.25, wetLine + 0.02, p.y + 0.18 * (fbm3(p.xz * vec2(0.25, 0.8)) - 0.5)), 1.6) * (1.0 - wet);
  vec2 suv = gl_FragCoord.xy / uView;
  // a rough wet surface stretches the reflection vertically: it gathers the lit cloud crowns above too
  float ry = 2.0 * uHorizonUV - suv.y - 0.004;
  vec4 cr = vec4(0.0);
  vec4 c0 = texture2D(uCloudRefl, vec2(suv.x, ry), 1.5), c1 = texture2D(uCloudRefl, vec2(suv.x, ry + 0.055), 1.5);
  vec4 c2 = texture2D(uCloudRefl, vec2(suv.x, ry + 0.11), 1.5), c3 = texture2D(uCloudRefl, vec2(suv.x, ry + 0.165), 1.5);
  cr = vec4(c0.rgb + c1.rgb * 1.25 + c2.rgb * 1.5 + c3.rgb * 1.75, c0.a + c1.a + c2.a + c3.a);
  cr *= 0.25;
  vec3 sref = mix(skyBase(R) * 0.9, cr.rgb / max(cr.a, 1e-3), cr.a * 0.8);
  sref *= 0.85 + 0.3 * vnoise(p.xz * vec2(0.6, 2.0));
  col = mix(col, sref, (wet * 0.92 + damp * 0.62) * mix(0.5, 1.0, F));
  // dry sand still takes a faint sheen of the bright low sky at grazing angles (the far beach lifts)
  col += skyBase(normalize(vec3(R.x, max(R.y, 0.04), R.z))) * F * 0.18 * (1.0 - wet);
  // underwater bed: darker, absorbed (the water draws over it)
  col *= mix(1.0, 0.45, sstep(0.0, -1.0, p.y));
  col = applyAir(col, p, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

function foamTexture(THREE, size = 256) {
  // a tileable cellular foam pattern (bubbles and threads), made here so nothing is downloaded
  const data = new Uint8Array(size * size * 4);
  const pts = [];
  let s = 1234567;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) pts.push([rnd() * size, rnd() * size, 6 + rnd() * 18]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let d1 = 1e9, d2 = 1e9;
    for (const [px, py] of pts) {
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const dx = x - (px + ox * size), dy = y - (py + oy * size);
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
    }
    const edge = Math.max(0, 1 - (d2 - d1) / 6);           // threads along cell borders
    const v = Math.min(1, edge * 0.85 + 0.15 * rnd());
    const k = (y * size + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = Math.round(v * 255); data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

async function loadField(THREE, meta, name) {
  const m = meta[name];
  const r = await fetch(DIR + m.file);
  const raw = new Uint16Array(await r.arrayBuffer());
  const f = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) f[i] = m.lo + (raw[i] / 65535) * (m.hi - m.lo);
  const half = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) half[i] = THREE.DataUtils.toHalfFloat(f[i]);
  const tex = new THREE.DataTexture(half, m.nx, m.nd, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { m, f, tex };
}

export async function createSea(THREE, { sand, sandN, cloudRefl, meta, tier = 'medium' }) {
  const ground = await loadField(THREE, meta, 'ground');
  const tau = await loadField(THREE, meta, 'tau');
  const gm = ground.m;
  const shared = {
    uGround: { value: ground.tex }, uTau: { value: tau.tex },
    uGroundRect: { value: new THREE.Vector4(gm.x0, gm.x1, gm.d0, gm.d1) },
    uTime: { value: 0 }, uWave: { value: new THREE.Vector4(0, SURF.period, 0.7, 0) }, uCycle: { value: 0 },
    uCloudRefl: { value: cloudRefl }, uView: { value: new THREE.Vector2(1600, 900) }, uHorizonUV: { value: 0.381 },
  };
  const group = new THREE.Group();
  group.name = 'sea';

  // ---- ground mesh (every 2nd sample; the bank and beach)
  const s = 2;
  const nx = Math.floor((gm.nx - 1) / s) + 1, nd = Math.floor((gm.nd - 1) / s) + 1;
  const pos = new Float32Array(nx * nd * 3);
  for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    pos[k * 3] = gm.x0 + (i * s / (gm.nx - 1)) * (gm.x1 - gm.x0);
    pos[k * 3 + 1] = ground.f[(j * s) * gm.nx + i * s];
    pos[k * 3 + 2] = -(gm.d0 + (j * s / (gm.nd - 1)) * (gm.d1 - gm.d0));
  }
  const idx = [];
  for (let j = 0; j < nd - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    const hi = Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]);
    if (hi < -1.5) continue;                     // deep bed: never seen through the (opaque) water
    idx.push(a, b, c, b, d, c);
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  gg.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  gg.computeVertexNormals();
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG,
    uniforms: { ...shared, uSand: { value: sand }, uSandN: { value: sandN }, uWet: { value: new THREE.Vector4(0, 9, 0, 0) } },
  });
  const groundMesh = new THREE.Mesh(gg, groundMat);
  groundMesh.name = 'beach';
  groundMesh.frustumCulled = false;
  group.add(groundMesh);

  // ---- water mesh: rows spaced in perspective from 3 m to the horizon, columns fanned across the view
  const rows = 420, cols = tier === 'high' ? 240 : 190;
  const wpos = new Float32Array(rows * cols * 3);
  const rowD = (j) => {             // 3-20 m: 50 rows, 20-170 m: 230 rows (0.65 m), then geometric to the horizon
    if (j < 50) return 3 + (17 * j) / 50;
    if (j < 280) return 20 + (150 * (j - 50)) / 230;
    return 170 * Math.pow(16000 / 170, (j - 280) / (rows - 1 - 280));
  };
  for (let j = 0; j < rows; j++) {
    const d = rowD(j);
    for (let i = 0; i < cols; i++) {
      const sx = -500 + (i / (cols - 1)) * (FW + 1000);
      const k = j * cols + i;
      wpos[k * 3] = ((sx - FW / 2) / FOCAL) * d;
      wpos[k * 3 + 1] = 0;
      wpos[k * 3 + 2] = -d;
    }
  }
  const widx = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    widx.push(a, b, c, b, d, c);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(wpos, 3));
  wg.setIndex(new THREE.Uint32BufferAttribute(widx, 1));
  const mr = rayDir(MOON.x, MOON.y);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    uniforms: {
      ...shared,
      uMoonDir: { value: new THREE.Vector3(mr[0], mr[1], mr[2]) },
      uFoam: { value: foamTexture(THREE) },
      uWash: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -1e4)) },
    },
    transparent: true, depthWrite: true,
  });
  const water = new THREE.Mesh(wg, waterMat);
  water.name = 'water';
  water.frustumCulled = false;
  water.renderOrder = 5;
  group.add(water);

  function heightAt(x, d) {
    const u = ((x - gm.x0) / (gm.x1 - gm.x0)) * (gm.nx - 1), v = ((d - gm.d0) / (gm.d1 - gm.d0)) * (gm.nd - 1);
    if (u < 0 || v < 0 || u > gm.nx - 1 || v > gm.nd - 1) return -14;
    const i = Math.min(gm.nx - 2, Math.floor(u)), j = Math.min(gm.nd - 2, Math.floor(v));
    const fu = u - i, fv = v - j, f = ground.f;
    const a = f[j * gm.nx + i], b = f[j * gm.nx + i + 1], c = f[(j + 1) * gm.nx + i], e = f[(j + 1) * gm.nx + i + 1];
    return (a + (b - a) * fu) * (1 - fv) + (c + (e - c) * fu) * fv;
  }

  // the crest travel time to the waterline at (x, d) (CPU twin of the shader's tauAt: the rocks' spray timing)
  function tauAt(x, d) {
    const m = tau.m, f = tau.f;
    const u = Math.min(1, Math.max(0, (x - m.x0) / (m.x1 - m.x0))) * (m.nx - 1);
    const v = Math.min(1, Math.max(0, (d - m.d0) / (m.d1 - m.d0))) * (m.nd - 1);
    const i = Math.min(m.nx - 2, Math.floor(u)), j = Math.min(m.nd - 2, Math.floor(v));
    const fu = u - i, fv = v - j;
    const a = f[j * m.nx + i], b = f[j * m.nx + i + 1], c = f[(j + 1) * m.nx + i], e = f[(j + 1) * m.nx + i + 1];
    return ((a + (b - a) * fu) * (1 - fv) + (c + (e - c) * fu) * fv + Math.max(0, d - m.d1) / 11.7) * TAU_SCALE;
  }

  return {
    group, groundMesh, water, heightAt, tauAt, shared,
    setView(w, h, horizonY) { shared.uView.value.set(w, h); if (horizonY != null) shared.uHorizonUV.value = 1 - horizonY; },
    setCloudRefl(t) { shared.uCloudRefl.value = t; },
    setRockWash(list) { list.slice(0, 4).forEach((v, i) => waterMat.uniforms.uWash.value[i].copy(v)); },
    update(t, wave, cycle, wet) {
      shared.uTime.value = t;
      shared.uWave.value.copy(wave);
      shared.uCycle.value = cycle;
      if (wet) groundMat.uniforms.uWet.value.copy(wet);
    },
    dispose() { gg.dispose(); wg.dispose(); groundMat.dispose(); waterMat.dispose(); ground.tex.dispose(); tau.tex.dispose(); },
  };
}
