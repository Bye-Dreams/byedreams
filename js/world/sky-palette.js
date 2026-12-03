// ─────────────────────────────────────────────────────────────────────────────
//  Time-of-day model shared by lighting.js and sky.js (both owned by the sky/lighting engineer).
//  Pure data + math (no scene access), so both modules sample the SAME state from env.clock.
//
//  v8 (owner brief v8: THREE PHASES, no daytime). The visible cycle is three art-directed phases — golden hour
//  → blue hour → dawn — on the clock range LOOP_START (0.49) … LOOP_END (0.985): the sun sets and rises;
//  lighting.js then CUTS from the last dawn frame back to LOOP_START through post's short screen-space dip, so
//  the old day range is never shown (it still exists for a raw ?clock=). Blue hour is the final, dark,
//  moonlit scene: the owner's chosen v7 blue-hour composition (the moon low over the left headland with its
//  halo, soft dark clouds, a few stars, the campfire), made bluer, a little darker and without the sunset band.
//  Its look is ONE plateau over its whole clock span (palette keys 0.665 → 0.875; the moon only creeps a
//  couple of degrees), so the cycle never passes through a darker "night". Anchors (?tod= names, the settings
//  presets, the posters): golden 0.54 · blue 0.68 · dawn 0.95 (day 0.20: raw clocks only). phaseOf(): golden
//  [0.43, 0.658) · blue [0.658, 0.905) · dawn [0.905, 1); a clock in the old day range reads as golden (dawn
//  just after 0). The auto clock runs at a per-phase pace (PHASE_SECONDS / loopRateAt, used by lighting.js);
//  the sunset → blue fade (0.600 → 0.660, the end of golden) is a short ~25 s 'dusk' pass, so no blue-hour
//  frame shows the sunset plate or a violet sky (v8 final check).
//
//  Exports
//    CYCLE_SECONDS, ANCHORS                     the lap length and the anchor clocks
//    LOOP_START, LOOP_END                       the auto cycle's clock range (lighting.js cuts from END to START)
//    PHASE_SECONDS, loopRateAt(c, loopSeconds)  each phase's share of the lap; the auto clock's rate there
//    wrap01(c), phaseOf(c)                      'dawn' | 'golden' | 'blue' (never 'day')
//    todOfClock(c), clockOfTod(tod)             env.tod (0 day … 0.45 golden … 1 the blue-hour anchor) ↔ clock
//    sunDirAt(c, out), moonDirAt(c, out)        unit Vector3s toward the sun / moon (great-circle arcs
//                                               through the keyed directions, monotone-cubic timing)
//    azimuthOf(v), elevationOf(v)               radians; azimuth 0 = −Z (out to sea), +X positive
//    setToneMapping(renderer)                   display→radiance through post's AgX + look (linear without tone mapping)
//    createPaletteSample(), samplePalette(c, out)   every field below, for any clock
//
//  A palette sample (THREE.Colors are linear; "radiance" = HDR scene units before exposure/tone mapping)
//    clock, phase, tod, day/sunset/night (lighting weights, sum 1; `night` is the DARKNESS term that drives
//      moonlight, stars, the campfire and the rock's dark response — 0.7 over the blue hour, 0.65 at dawn —
//      not a phase)
//    sunDir, moonDir, keyDir (Vector3, toward the light) · sunVis, moonVis (0..1 above-horizon factors)
//    keyColor (unit) + keyIntensity              the single shadow-casting DirectionalLight (sun → moon)
//    sunColor/sunIntensity, moonColor/moonIntensity   the two sources before the hand-over
//    hemiSky, hemiGround (unit) + hemiIntensity  HemisphereLight fill
//    zenith, horizon, horizonSun                 sky radiance: overhead / at the horizon away from and
//                                                toward the sun (or the moon once it is dark)
//    skyMid (radiance) + midAmount               the pale band between a warm horizon and the blue above
//                                                (strongest toward the sun; 0 by day; a cool blue band in the blue hour)
//    sunwardPow                                  how narrowly the horizon warmth follows the sun's azimuth
//    aureole (radiance)                          colour of the tight glow round the sun
//    atmoColor, atmoSun (radiance) + atmoLobe    aerial-perspective colour away from / toward hazeDir
//    hazePower                                   that lobe's exponent (published as env.atmosphere.lobePower)
//    reflDesat                                   0..1: how far the low sky is desaturated toward a cool tint in
//                                                what the water mirrors and the IBL sees (dawn only: the Belt of
//                                                Venus stays in the sky instead of washing the bay and the shade)
//    belt, earthShadow (radiance) + beltAmount, shadowAmount   anti-twilight arch (sunset, blue hour, dawn)
//    dawnLine (radiance) + lineAmount, lineHeight (rad: its e-folding height)  the warm line on the horizon:
//                                                none in the blue hour (v8: no sunset band), a ~3° peach → rose band at dawn
//    atmoDensity, atmoFalloff, atmoStart, atmoMax   env.atmosphere numbers for post
//    hazeHeight (rad)                            thickness of the sky's horizon haze band
//    sunDisc, moonDisc (radiance), sunGlow, moonGlow (scalars), stars (0..1)
//    cloudLight (radiance of sun/moonlight at cloud level), cloudAmbTop, cloudAmbBottom (radiance): the
//      photographic cloud plates' key and shade-side light (sky-clouds.js)
//    cloudCover (0.3 = the plate's full matte; lower erodes its thin parts: blue-hour gaps), cloudHigh (upper
//      altocumulus layer strength), cloudAniso (forward-scatter strength: 1 sun, lower = softer moonlit
//      rims), cloudCaps (opacity of the banner clouds in the lee of env.land.peaks; ≤ 0.35, 0 once dark so
//      they never read as a glow)
//    mist (radiance; authored as a display colour): THE per-phase colour of low haze / fog / mist — sea mist on
//      the horizon, valley mist on the far land, the cove air and spray mist. lighting.js publishes it as
//      env.atmosphere.mistColor / env.uniforms.uAtmoMist; it sits a little lighter and greyer than atmoColor
//      (the dome's horizon band, post's aerial perspective), so mist melts into the horizon haze
//    coveDensity (1/m), coveHeight (m), coveMax, coveMist: the cove-air table of the rock-dressing study
//      (published as env.atmosphere.cove; post-atmosphere applies it)
//    envGround (radiance below the horizon in the IBL), envLand (the land and cove walls behind the camera
//    in the IBL, before the sun-in-front factor), envScale (IBL radiance multiplier)
//    exposure
//    cloudWarm (0..1): how much of the cloud photo's own gold the clouds keep (golden hour)
//    cloudPhoto (0..1, clouds round 3): the golden-hour photo sky (sky-clouds.js gold plate): 1 from the early
//      golden key through golden, 0.85 at sunset, 0 from the blue hour (a ~40 s dissolve into the deck)
//    gGolden, gBlue, gDawn: the post grade's look weights (post-grade.js LOOKS; the rest is 'day')
//
//  Sky colours are authored as DISPLAY colours (what the pixel should look like after tone mapping at
//  that key's exposure) and converted to radiance once, by inverting post's AgX + the key's grade look
//  (v7; v6 inverted ACES, which shifted warm hues toward rose-beige). Light colours are authored as colour × intensity (physical light units).
//  Keys are interpolated with a smoothstep per segment (identical neighbouring keys = a plateau):
//  colours in Oklab, intensities in log space, the rest linearly.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { clamp, smoothstep } from '../lib/util.js';
import { LOOKS as GRADE_LOOKS } from '../fx/post-grade.js';

const DEG = Math.PI / 180;

export const CYCLE_SECONDS = 720; // ≈ 12 min per lap
export const ANCHORS = Object.freeze({ day: 0.2, golden: 0.54, blue: 0.68, dawn: 0.95 });
// The auto cycle runs on [LOOP_START, LOOP_END] (golden → blue → dawn), then lighting.js cuts back.
export const LOOP_START = 0.49, LOOP_END = 0.985;

export const wrap01 = (c) => c - Math.floor(c);

// env.phase ranges (v8: three phases, no day). The old day range reads as golden, just after 0 as dawn.
const PHASES = [['dawn', 0.1], ['golden', 0.658], ['blue', 0.905], ['dawn', 1.0001]];
export function phaseOf(c) {
  c = wrap01(c);
  for (const [name, end] of PHASES) if (c < end) return name;
  return 'dawn';
}

// The auto clock's pace (v8). At one uniform rate the long blue range (0.277 of the clock against golden's
// 0.138 and dawn's 0.08: its plateau spans the clock where v7's fourth phase was) would take over half the lap, so each phase of the loop gets its own share of the
// lap's seconds; the rate eases across ±RATE_EASE round each boundary (no visible change of pace). With the
// default 720 s lap (2 s of it the cut): golden ≈ 4.5 min, the dusk pass ≈ 25 s (the sunset plate and the
// violet afterglow fade into the blue plateau; it is still labelled golden), blue hour ≈ 4.4 min, dawn ≈ 2.6 min.
export const PHASE_SECONDS = Object.freeze({ golden: 0.375, dusk: 0.035, blue: 0.37, dawn: 0.22 }); // shares of the loop's time
const LOOP_SEGS = [['golden', LOOP_START, 0.6], ['dusk', 0.6, 0.66], ['blue', 0.66, 0.905], ['dawn', 0.905, LOOP_END]];
const RATE_EASE = 0.012;
export function loopRateAt(c, loopSeconds) {
  const x = wrap01(c);
  let prev = 0, rate = 0;
  LOOP_SEGS.forEach(([name, a, b], i) => {
    const r = (b - a) / Math.max(1e-3, PHASE_SECONDS[name] * loopSeconds);
    rate += i === 0 ? r : (r - prev) * smoothstep(a - RATE_EASE, a + RATE_EASE, x);
    prev = r;
  });
  return rate;
}

// ---------------------------------------------------------------- env.tod ↔ clock
// Strictly increasing on [day anchor, blue anchor] so ?tod= / 'tod:set' can be inverted there; 1 over the
// blue hour's plateau; the blue → dawn → day half returns through 0.6 (dawn reads as twilight to modules that
// only know tod).
const TOD_KEYS = [
  [0.04, 0], [0.2, 0], [0.36, 0.03], [0.48, 0.38], [0.54, 0.45], [0.605, 0.6], [0.68, 1],
  [0.875, 1], [0.95, 0.62], [1.04, 0],
];
export function todOfClock(c) {
  c = wrap01(c);
  if (c < TOD_KEYS[0][0]) c += 1;
  for (let i = 0; i < TOD_KEYS.length - 1; i++) {
    const [c0, t0] = TOD_KEYS[i], [c1, t1] = TOD_KEYS[i + 1];
    if (c <= c1) return t0 + (t1 - t0) * clamp((c - c0) / (c1 - c0));
  }
  return 0;
}
export function clockOfTod(tod) {
  tod = clamp(Number(tod) || 0);
  if (tod <= 0) return ANCHORS.day;
  if (tod >= 1) return ANCHORS.blue;
  let lo = ANCHORS.day, hi = ANCHORS.blue;
  for (let i = 0; i < 40; i++) { const mid = 0.5 * (lo + hi); if (todOfClock(mid) < tod) lo = mid; else hi = mid; }
  return 0.5 * (lo + hi);
}

// ---------------------------------------------------------------- directions
export const azimuthOf = (v) => Math.atan2(v.x, -v.z);
export const elevationOf = (v) => Math.asin(clamp(v.y, -1, 1));
const fromAzEl = (azDeg, elDeg) => {
  const a = azDeg * DEG, e = elDeg * DEG;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};
const unit = (x, y, z) => new THREE.Vector3(x, y, z).normalize();

// Spherical interpolation between unit vectors (writes `out`; safe when out aliases a or b).
export function slerpDir(a, b, t, out) {
  const d = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1);
  const w = Math.acos(d);
  if (w < 1e-5) return out.copy(a).lerp(b, t).normalize();
  const s = Math.sin(w), ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
  return out.set(a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb).normalize();
}

// A closed celestial path: directions keyed on increasing clock values within one lap starting at the
// first key (later keys may exceed 1). The body moves along the great circles
// between keys; its timing is a periodic monotone cubic of the accumulated arc angle, so it creeps
// slowly through the plateaus, travels during the transitions and never stops or jumps.
function makePath(keys) {
  const n = keys.length;
  const T = keys.map((k) => k[0]);
  const D = keys.map((k) => k[1]);
  const A = [0];
  for (let i = 1; i <= n; i++) A.push(A[i - 1] + D[i - 1].angleTo(D[i % n]));
  // periodic extension for the tangents: (t, A) at i = -1 and n + 1
  const tt = (i) => (i < 0 ? T[n + i] - 1 : i >= n ? T[i - n] + 1 : T[i]);
  const aa = (i) => (i < 0 ? A[n + i] - A[n] : i > n ? A[i - n] + A[n] : A[i]);
  const m = [];
  for (let i = 0; i <= n; i++) {
    const d0 = (aa(i) - aa(i - 1)) / (tt(i) - tt(i - 1)), d1 = (aa(i + 1) - aa(i)) / (tt(i + 1) - tt(i));
    if (d0 * d1 <= 0) { m.push(0); continue; }
    const h0 = tt(i) - tt(i - 1), h1 = tt(i + 1) - tt(i);
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    m.push((w1 + w2) / (w1 / d0 + w2 / d1)); // Fritsch–Butland: monotone, C1
  }
  return function at(c, out) {
    let x = wrap01(c);
    if (x < T[0]) x += 1;
    let i = 0;
    while (i < n - 1 && x > tt(i + 1)) i++;
    const t0 = tt(i), t1 = tt(i + 1), h = t1 - t0;
    const u = clamp((x - t0) / h), u2 = u * u, u3 = u2 * u;
    const arc = (2 * u3 - 3 * u2 + 1) * A[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * A[i + 1] + (u3 - u2) * h * m[i + 1];
    const seg = A[i + 1] - A[i];
    return slerpDir(D[i], D[(i + 1) % n], seg > 1e-6 ? clamp((arc - A[i]) / seg) : 0, out);
  };
}

// The ART_BIBLE §6 vectors (toward the light).
export const KEY_DIRS = Object.freeze({
  day: unit(-0.326, 0.848, -0.418),    // ahead-left, 58°
  golden: unit(0.224, 0.105, -0.969),  // az +13°, 6°: the disc at screen (0.595, 0.461)
  moon: fromAzEl(-18.6, 6.3),          // the blue-hour moon (the owner's reference, v7 clock 0.68): low over the left headland, screen ≈ (0.25, 0.45)
  dawn: fromAzEl(-112, -4.5),         // behind-left, below the horizon (v7: further left — peach on the left horizon)
});

// The sun rises behind-left, culminates ahead-left and sets into the open horizon right of the stacks.
export const sunDirAt = makePath([
  [0.04, fromAzEl(-50, 54.5)],   // morning (end of the sunrise sweep)
  [0.2, KEY_DIRS.day],           // day anchor
  [0.36, fromAzEl(-24, 53)],     // afternoon: the day plateau creeps ~25°
  [0.48, fromAzEl(10, 12.5)],    // the day → golden descent (v7: the loop starts at 0.49, sun ≈ 11.5°)
  [0.54, KEY_DIRS.golden],       // golden anchor
  [0.603, fromAzEl(15.8, -0.4)], // the disc meets the sea
  [0.68, fromAzEl(22, -10)],     // blue hour, below the horizon
  [0.8, fromAzEl(60, -42)],      // late in the blue hour, deep below
  [0.9, fromAzEl(-128, -10)],    // the dawn blue hour: still well below the horizon
  [0.95, KEY_DIRS.dawn],         // dawn anchor: the sun ≈ 4.5° below the horizon behind-left of the cove
  [0.985, fromAzEl(-104, 1.2)],  // sunrise at the loop's end, unseen behind the left wall (then the cut)
  [1.0, fromAzEl(-98, 5)],       // (raw clocks only) the morning climb
]);

// The moon rises out of the sea over the left headland at the start of the blue hour, then only creeps
// (≈ 2° over the blue hour's plateau, so the owner's composition holds) and fades into the dawn sky.
export const moonDirAt = makePath([
  [0.58, fromAzEl(-24, -4)],     // under the sea (it clears the horizon ≈ 0.62)
  [0.68, KEY_DIRS.moon],         // blue-hour anchor
  [0.875, fromAzEl(-17, 8.5)],   // the end of the blue hour's plateau
  [0.95, fromAzEl(-13, 12.5)],   // dawn: a faint disc (palette moonDisc 0.05)
  [1.2, fromAzEl(48, 20)],       // daytime (keys run on past 1.0): the disc is switched off by the palette
  [1.4, fromAzEl(20, -40)],
]);

// ---------------------------------------------------------------- display → radiance
// v7: the picture is tone mapped by post's AgX with a per-phase look (post-grade.js), not by three's ACES. The
// v6 palette was inverted through ACES, whose hue twist differs from AgX's: an authored orange horizon came out
// rose-beige and a cream band mauve (the "pale, washed-out golden hour"). Display colours are now inverted
// through the SAME AgX + look (toe / contrast / saturation of the key's grade blend; the small split tone and
// the rod desaturation of the darks are left out), by a damped Newton solve per colour, once per palette build.
const M3 = (a, b, c) => new THREE.Matrix3().set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]); // GLSL mat3(cols)
const SRGB_TO_REC2020 = M3([0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]);
const REC2020_TO_SRGB = M3([1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]);
const AGX_INSET = M3([0.856627153315983, 0.137318972929847, 0.11189821299995],
  [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]);
const AGX_OUTSET = M3([1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
  [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]);
const AGX_IN = new THREE.Matrix3().multiplyMatrices(AGX_INSET, SRGB_TO_REC2020);
const MIN_EV = -12.47393, MAX_EV = 4.026069, AGX_MID = (-2.4739311883324122 - MIN_EV) / (MAX_EV - MIN_EV), AGX_GAIN = 1.25;
const sig = (x) => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; };
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
// post-grade.js agx(): scene-linear sRGB (exposed) → display-linear sRGB
function agxForward(x, look, out) {
  _a.copy(x).multiplyScalar(AGX_GAIN).applyMatrix3(AGX_IN);
  const f = (v) => {
    let c = clamp((Math.log2(Math.max(v, 1e-10)) - MIN_EV) / (MAX_EV - MIN_EV), 0, 1);
    c = clamp(AGX_MID + (c - AGX_MID) * (c < AGX_MID ? look.toe : look.contrast), 0, 1);
    return sig(c);
  };
  _a.set(f(_a.x), f(_a.y), f(_a.z));
  const l = 0.2126 * _a.x + 0.7152 * _a.y + 0.0722 * _a.z;
  _a.set(l + look.saturation * (_a.x - l), l + look.saturation * (_a.y - l), l + look.saturation * (_a.z - l));
  _a.applyMatrix3(AGX_OUTSET);
  _a.set(Math.max(_a.x, 0) ** 2.2, Math.max(_a.y, 0) ** 2.2, Math.max(_a.z, 0) ** 2.2);
  return out.copy(_a).applyMatrix3(REC2020_TO_SRGB);
}
// the radiance (before exposure) that AgX + look displays as `target` (display-linear); least squares in log space
const _t = new THREE.Vector3(), _y = new THREE.Vector3(), _f = new THREE.Vector3(), _g = new THREE.Vector3(), _x = new THREE.Vector3();
function agxInverse(target, look, out) {
  _t.set(Math.max(target.r, 1e-5), Math.max(target.g, 1e-5), Math.max(target.b, 1e-5));
  const L = (v) => [Math.log(Math.max(v.x, 1e-6)), Math.log(Math.max(v.y, 1e-6)), Math.log(Math.max(v.z, 1e-6))];
  const tl = L(_t);
  // start: grey-matched guess
  _y.set(Math.log(_t.x * 0.35 + 1e-6), Math.log(_t.y * 0.35 + 1e-6), Math.log(_t.z * 0.35 + 1e-6));
  const res = (y, o) => { _x.set(Math.exp(y.x), Math.exp(y.y), Math.exp(y.z)); agxForward(_x, look, o); const fl = L(o); return [fl[0] - tl[0], fl[1] - tl[1], fl[2] - tl[2]]; };
  for (let it = 0; it < 30; it++) {
    const r0 = res(_y, _f);
    if (Math.abs(r0[0]) + Math.abs(r0[1]) + Math.abs(r0[2]) < 1e-5) break;
    const J = [];
    const h = 1e-3;
    for (let k = 0; k < 3; k++) {
      _g.copy(_y); _g.setComponent(k, _g.getComponent(k) + h);
      const r1 = res(_g, _b);
      J.push([(r1[0] - r0[0]) / h, (r1[1] - r0[1]) / h, (r1[2] - r0[2]) / h]); // column k
    }
    const m = new THREE.Matrix3().set(J[0][0], J[1][0], J[2][0], J[0][1], J[1][1], J[2][1], J[0][2], J[1][2], J[2][2]);
    if (Math.abs(m.determinant()) < 1e-12) break;
    const d = new THREE.Vector3(r0[0], r0[1], r0[2]).applyMatrix3(m.invert());
    const len = d.length();
    if (len > 1.5) d.multiplyScalar(1.5 / len); // damped
    _y.sub(d);
    _y.set(clamp(_y.x, -16, 6), clamp(_y.y, -16, 6), clamp(_y.z, -16, 6));
  }
  return out.set(Math.exp(_y.x), Math.exp(_y.y), Math.exp(_y.z));
}
let toneCurve = 'agx';
export function setToneMapping(renderer) {
  // post owns the picture's tone curve (AgX + look); without a renderer tone mapping the palette is linear
  toneCurve = renderer && renderer.toneMapping === THREE.NoToneMapping ? 'linear' : 'agx';
}
// '#hex' as seen on screen (sRGB) → scene radiance that displays as that colour at `exposure` under `look`.
function displayToRadiance(hex, exposure, look, out) {
  out.set(hex); // THREE.Color.set(hex) converts sRGB → linear (ColorManagement)
  if (toneCurve !== 'agx') return out.multiplyScalar(1 / exposure);
  agxInverse(out, look, _x);
  return out.setRGB(_x.x / exposure, _x.y / exposure, _x.z / exposure);
}
// the grade look a palette key is shown with (post.js blends LOOKS by the same weights)
function lookOf(L) {
  const g = L.grade || [0, 0, 0];
  const names = ['golden', 'blue', 'dawn'];
  const wd = Math.max(0, 1 - g[0] - g[1] - g[2]);
  const o = { toe: GRADE_LOOKS.day.toe * wd, contrast: GRADE_LOOKS.day.contrast * wd, saturation: GRADE_LOOKS.day.saturation * wd };
  names.forEach((n, i) => { for (const k of ['toe', 'contrast', 'saturation']) o[k] += GRADE_LOOKS[n][k] * g[i]; });
  const tot = wd + g[0] + g[1] + g[2] || 1;
  for (const k of ['toe', 'contrast', 'saturation']) o[k] /= tot;
  return o;
}

// ---------------------------------------------------------------- keyframes (art direction)
// display: { field: '#hex' }               — sky colours as they should appear on screen at `exposure`
// light colours: '#hex' or ['#hex', ×]     — linear radiance / light colour × multiplier
//
// Golden hour is lit the way a cinematographer would light it (BRIEF_V3 §7, ART_BIBLE §6): a clear, warm,
// low-sun evening. The warmth lives in the low key light (the ART_BIBLE's ~2800 K gold) on sun-facing surfaces
// and in the sky around the sun and along its path; the fill is a weak, cool blue sky (hemiSky / the dome in
// the environment, both kept low so the frame darkens and sunlit and shaded planes separate instead of
// lifting into a milky grey); the warm sand / land bounce is small; the upper sky stays a clear blue (the
// pale band and the warm horizon hug the sun); the air is clear near the cove (lower density) and the haze
// is a cool blue-grey away from the sun and a muted gold only in a narrow lobe toward it (hazePower), so
// backlit stacks and headlands read as cool silhouettes that pale with distance instead of salmon cut-outs. Blue hour keeps its haze, reflections and fill
// blue (hue ≈ 215–222, never violet) and has no afterglow: the warm line belongs to the sunset key only.
// `grade`: the [golden, blue, dawn] post looks a key is shown with (post-grade.js LOOKS; the remainder is 'day').
const KEYS = [
  { c: 0.04, name: 'day' },
  { c: 0.36, name: 'day' },
  { c: 0.44, name: 'early' },    // (v7) the loop starts at 0.49 already in golden hour (sun ≈ 11°)
  { c: 0.5, name: 'early' },
  { c: 0.53, name: 'golden' },   // sun ≈ 7°
  { c: 0.558, name: 'golden' },  // sun ≈ 4°
  { c: 0.607, name: 'sunset' },  // the disc has just gone under
  { c: 0.665, name: 'blue' },    // the blue hour (anchor 0.68): the moon up over the left headland, the first stars
  { c: 0.875, name: 'blue' },    // … one plateau to here (the cycle never shows a darker night), then dawn
  { c: 0.93, name: 'dawn' },
  { c: 0.985, name: 'dawn' },    // the loop's end (then the cut); raw clocks run on into day
];
const LOOKS = {
  // Day: a deep tropical blue overhead, luminous haze on the horizon, crisp sun from ahead-left.
  day: {
    weights: [1, 0, 0], exposure: 1.0,
    display: { zenith: '#3f7cc0', horizon: '#d2e0ea', horizonSun: '#e3e9ea', skyMid: '#c4d6e6', atmoColor: '#c9dae6', atmoSun: '#f4efe4', aureole: '#f4efe4', belt: '#d2e0ea', earthShadow: '#c9dae6', mist: '#d4e0e8' },
    sunColor: '#fff3e2', sunIntensity: 3.0, moonColor: '#c3cfe6', moonIntensity: 0,
    hemiSky: '#a9cbea', hemiGround: '#c9b48f', hemiIntensity: 0.4,
    atmoLobe: 0.35, beltAmount: 0, shadowAmount: 0, hazeHeight: 0.03, midAmount: 0, sunwardPow: 3, hazePower: 8, reflDesat: 0,
    atmoDensity: 2.4e-4, atmoFalloff: 1 / 180, atmoStart: 60, atmoMax: 0.8,
    sunDisc: ['#fffaf0', 60], sunGlow: 0.55, moonDisc: ['#e9edf5', 0], moonGlow: 0, stars: 0,
    cloudLight: ['#fff6ea', 3.4], cloudAmbTop: ['#9cbbe0', 0.55], cloudAmbBottom: ['#9aa4ae', 0.3],
    cloudCover: 0.3, cloudHigh: 0.42, cloudAniso: 1, cloudCaps: 0.3,
    coveDensity: 0.003, coveHeight: 9, coveMax: 0.16, coveMist: 0.08,
    envGround: ['#aa9f88', 0.4], envLand: ['#aa9f88', 0.4], envScale: 0.7, // shaded cove sand, sunlit beach and sea average ≈ 0.2
  },
  // Late afternoon: still a blue sky; the light turns warm-white and lower, a soft glow round the sun.
  late: {
    weights: [0.35, 0.65, 0], exposure: 0.97,
    display: { zenith: '#3b6ca8', horizon: '#c6d2dc', horizonSun: '#efdcc0', skyMid: '#d4dbe0', atmoColor: '#b7c4d2', atmoSun: '#efdcbe', aureole: '#fff5e2', belt: '#c6d2dc', earthShadow: '#b7c4d2', mist: '#c4ced8' },
    sunColor: '#ffe2bc', sunIntensity: 2.8, moonColor: '#c3cfe6', moonIntensity: 0,
    hemiSky: '#98b2d6', hemiGround: '#8e826e', hemiIntensity: 0.45,
    atmoLobe: 0.6, beltAmount: 0, shadowAmount: 0, hazeHeight: 0.028, midAmount: 0.2, sunwardPow: 4, hazePower: 10, reflDesat: 0,
    atmoDensity: 2.9e-4, atmoFalloff: 1 / 160, atmoStart: 60, atmoMax: 0.83,
    sunDisc: ['#fff4e2', 42], sunGlow: 0.42, moonDisc: ['#e9edf5', 0], moonGlow: 0, stars: 0,
    cloudLight: ['#ffe8cc', 3.2], cloudAmbTop: ['#8aa6cc', 0.5], cloudAmbBottom: ['#8e949c', 0.26],
    cloudCover: 0.3, cloudHigh: 0.42, cloudAniso: 0.92, cloudCaps: 0.3,
    coveDensity: 0.003, coveHeight: 9, coveMax: 0.17, coveMist: 0.09,
    envGround: ['#9a907e', 0.3], envLand: ['#9a907e', 0.3], envScale: 0.78,
  },
  // (v7) Early golden hour, the start of the loop: the sun ≈ 11°, warm amber light, the sky already turning.
  early: {
    weights: [0.1, 0.9, 0], grade: [1, 0, 0], exposure: 0.9,
    display: { zenith: '#22468a', horizon: '#7c84a2', horizonSun: '#f0a660', skyMid: '#e0ac86',
                atmoColor: '#8e8298', atmoSun: '#dcaa80', aureole: '#ffdcaa', belt: '#a8a2b4', earthShadow: '#8088a2', mist: '#9696ac' },
    sunColor: '#ffa65c', sunIntensity: 2.7, moonColor: '#c3cfe6', moonIntensity: 0,
    hemiSky: '#7078a8', hemiGround: '#5e4c40', hemiIntensity: 0.24,
    atmoLobe: 0.75, beltAmount: 0, shadowAmount: 0, hazeHeight: 0.026, midAmount: 0.4, sunwardPow: 6, hazePower: 8, reflDesat: 0,
    atmoDensity: 2.8e-4, atmoFalloff: 1 / 140, atmoStart: 60, atmoMax: 0.86,
    sunDisc: ['#ffdcae', 22], sunGlow: 0.6, moonDisc: ['#e9edf5', 0], moonGlow: 0, stars: 0,
    cloudLight: ['#ffb070', 2.6], cloudAmbTop: ['#717ca8', 0.44], cloudAmbBottom: ['#443f5c', 0.22], cloudWarm: 1, cloudPhoto: 1,
    cloudCover: 0.29, cloudHigh: 0.4, cloudAniso: 0.9, cloudCaps: 0,
    coveDensity: 0.0035, coveHeight: 9, coveMax: 0.18, coveMist: 0.1,
    envGround: ['#72645a', 0.36], envLand: ['#726860', 0.36], envScale: 0.38,
  },
  // Golden hour (v7: darker, richer, cinematic). Deep amber / gold round the sun, coral and rose in the band
  // above it, a deep blue overhead; cool violet-blue-grey haze and shade away from the sun; a strong low amber
  // key on sun-facing faces and a weak cool fill, so the cave frames the view dark with selective warm
  // highlights. Warm / cool separation comes from these colour relationships, not from saturation.
  golden: {
    weights: [0, 1, 0], grade: [1, 0, 0], exposure: 0.84,
    display: { zenith: '#1a3e80', horizon: '#82789e', horizonSun: '#f29c52', skyMid: '#ecb48e',
                atmoColor: '#806e86', atmoSun: '#e09c66', aureole: '#ffcf94', belt: '#a49cb0', earthShadow: '#747c9a', mist: '#8e8494' },
    sunColor: '#ffa052', sunIntensity: 2.8, moonColor: '#c3cfe6', moonIntensity: 0,
    hemiSky: '#6a6a9e', hemiGround: '#5c4638', hemiIntensity: 0.27,
    atmoLobe: 0.8, beltAmount: 0, shadowAmount: 0, hazeHeight: 0.024, midAmount: 0.4, sunwardPow: 6, hazePower: 7, reflDesat: 0,
    atmoDensity: 3.0e-4, atmoFalloff: 1 / 140, atmoStart: 60, atmoMax: 0.86,
    sunDisc: ['#ffcf98', 18], sunGlow: 0.75, moonDisc: ['#e9edf5', 0], moonGlow: 0, stars: 0,
    cloudLight: ['#ffa058', 2.5], cloudAmbTop: ['#646e9e', 0.4], cloudAmbBottom: ['#3a3854', 0.2], cloudWarm: 1, cloudPhoto: 1,
    cloudCover: 0.29, cloudHigh: 0.4, cloudAniso: 1, cloudCaps: 0,
    coveDensity: 0.0035, coveHeight: 9, coveMax: 0.18, coveMist: 0.1,
    envGround: ['#6a5a50', 0.34], envLand: ['#6e6058', 0.34], envScale: 0.36,
  },
  // Sunset: the disc has just met the sea; a copper-coral afterglow over it, rose above, blue-violet elsewhere.
  sunset: {
    weights: [0, 0.8, 0.2], grade: [0.75, 0.25, 0], exposure: 0.95,
    display: { zenith: '#1a3670', horizon: '#666a88', horizonSun: '#e4844a', skyMid: '#c88878',
                atmoColor: '#68688a', atmoSun: '#c88262', aureole: '#ffae74', belt: '#a08aa4', earthShadow: '#5a5e80', mist: '#7a7894' },
    sunColor: '#ff7c3c', sunIntensity: 1.4, moonColor: '#c3cfe6', moonIntensity: 0,
    hemiSky: '#4c5c92', hemiGround: '#3a363c', hemiIntensity: 0.4,
    atmoLobe: 1.0, beltAmount: 0.2, shadowAmount: 0.12, hazeHeight: 0.02, midAmount: 0.55, sunwardPow: 5, hazePower: 12, reflDesat: 0.2,
    atmoDensity: 3.4e-4, atmoFalloff: 1 / 140, atmoStart: 60, atmoMax: 0.86,
    sunDisc: ['#ffb27a', 12], sunGlow: 1.0, moonDisc: ['#e9edf5', 0.3], moonGlow: 0, stars: 0,
    cloudLight: ['#ff8450', 2.2], cloudAmbTop: ['#6c628c', 0.3], cloudAmbBottom: ['#403852', 0.15], cloudWarm: 0.8, cloudPhoto: 0.85,
    cloudCover: 0.28, cloudHigh: 0.38, cloudAniso: 0.9, cloudCaps: 0,
    coveDensity: 0.0035, coveHeight: 9, coveMax: 0.18, coveMist: 0.1,
    envGround: ['#4a4648', 0.16], envLand: ['#4c5068', 0.12], envScale: 0.8,
  },
  // Blue hour (v8: the final, dark scene; the owner's chosen v7 blue hour, 2026-11-20). Kept: the composition
  // and mood — the moon low over the left headland with its soft halo, a moonlit sky, soft dark clouds, a few
  // stars, a faint moon sheen on the water, the campfire as the one small warm accent, readable rocks and
  // beach. Changed: (a) truly blue — every lavender / violet value of v7 (the band #555580, the mauve toward
  // the moon, the lilac clouds, fill and haze) moved to a deep blue / indigo, hue ≈ 215–222, never violet;
  // (b) slightly darker (exposure 1.3 → 1.27, the sky's band and haze a step deeper); (c) no sunset: no warm line, no warm
  // aureole or glow toward the set sun, the horizon only a slightly lighter cool blue. Clouds: softer, darker
  // and moodier than golden hour's (a cool moonlit key, no warmth). The darkness weight (weights[2] = 0.7,
  // as v7's blue hour) drives the moon key, stars, campfire and the rock's dark response.
  blue: {
    weights: [0, 0.3, 0.7], grade: [0, 1, 0], exposure: 1.42,   // (v11h cove2: 1.27 → 1.42, the midtones lifted for a laptop screen; the sky's display colours are unchanged)
    display: { zenith: '#131e46', horizon: '#3c4e76', horizonSun: '#4a5e88', skyMid: '#3a4a78',
                atmoColor: '#33426a', atmoSun: '#40527c', aureole: '#5a6d96', belt: '#3a4a74', earthShadow: '#243050', mist: '#3a4a68',
                dawnLine: '#3a4c72' },
    sunColor: '#ff8a5a', sunIntensity: 0.5, moonColor: '#c3d0e8', moonIntensity: 0.07,
    hemiSky: '#36497c', hemiGround: '#232834', hemiIntensity: 0.9,
    atmoLobe: 0.8, beltAmount: 0.08, shadowAmount: 0.1, hazeHeight: 0.018, midAmount: 0.3, sunwardPow: 5, hazePower: 10, reflDesat: 0,
    atmoDensity: 3.2e-4, atmoFalloff: 1 / 150, atmoStart: 70, atmoMax: 0.82, lineAmount: 0, lineHeight: 0.016,
    sunDisc: ['#ff9060', 0], sunGlow: 0, moonDisc: ['#eef1f8', 2.2], moonGlow: 0.5, stars: 0.34,
    cloudLight: ['#9aaacc', 0.38], cloudAmbTop: ['#34466e', 0.38], cloudAmbBottom: ['#1a223c', 0.3], cloudWarm: 0,
    cloudCover: 0.26, cloudHigh: 0.38, cloudAniso: 0.75, cloudCaps: 0,
    coveDensity: 0.0035, coveHeight: 9, coveMax: 0.18, coveMist: 0.1,
    envGround: ['#2a303c', 0.16], envLand: ['#2a344c', 0.16], envScale: 1.0,
  },
  // Dawn (v8: darker and richer than v7's pale lilac-grey, still calm and soft). Deep cool blues above; low on
  // the horizon a warm peach band toward the left, where the sun will rise behind the cove, rose in the Belt of
  // Venus over a blue earth shadow on the right; restrained clouds lit peach-rose from below (softer and less
  // saturated than golden hour's); the last stars; sea mist kept low and blue-grey, never milky.
  // Sea mist: env.atmosphere.mistColor (the land owner's mist layer uses it).
  dawn: {
    weights: [0.05, 0.3, 0.65], grade: [0, 0, 1], exposure: 1.2,
    display: { zenith: '#16295a', horizon: '#7486a6', horizonSun: '#e69a72', skyMid: '#5a6fa0',
                atmoColor: '#6a7896', atmoSun: '#a88c80', aureole: '#d89e7e', belt: '#c8968a', earthShadow: '#465476', mist: '#7e8aa4',
                dawnLine: '#f0a070' },
    sunColor: '#ffa878', sunIntensity: 0.9, moonColor: '#c3cfe6', moonIntensity: 0.05,
    hemiSky: '#56709c', hemiGround: '#3a3e48', hemiIntensity: 0.62,
    atmoLobe: 0.45, beltAmount: 0.12, shadowAmount: 0.3, hazeHeight: 0.02, midAmount: 0.28, sunwardPow: 3, hazePower: 6, reflDesat: 0.28,
    atmoDensity: 3.3e-4, atmoFalloff: 1 / 130, atmoStart: 70, atmoMax: 0.84, lineAmount: 1.1, lineHeight: 0.036,
    sunDisc: ['#ffd6b6', 0], sunGlow: 0.2, moonDisc: ['#e8eef8', 0.05], moonGlow: 0, stars: 0.08,
    cloudLight: ['#ff9c80', 0.62], cloudAmbTop: ['#66749a', 0.38], cloudAmbBottom: ['#3a4260', 0.26], cloudWarm: 0.22,
    cloudCover: 0.265, cloudHigh: 0.45, cloudAniso: 0.8, cloudCaps: 0,
    coveDensity: 0.0036, coveHeight: 9, coveMax: 0.18, coveMist: 0.1,
    envGround: ['#40444e', 0.2], envLand: ['#404a62', 0.28], envScale: 0.82,
  },
};

const DISPLAY_FIELDS = ['zenith', 'horizon', 'horizonSun', 'skyMid', 'atmoColor', 'atmoSun', 'aureole', 'belt', 'earthShadow', 'mist', 'dawnLine'];
const COLOR_FIELDS = ['sunColor', 'moonColor', 'hemiSky', 'hemiGround', 'sunDisc', 'moonDisc',
  'cloudLight', 'cloudAmbTop', 'cloudAmbBottom', 'envGround', 'envLand'];
const LOG_FIELDS = ['exposure', 'sunIntensity', 'moonIntensity', 'hemiIntensity', 'sunGlow', 'moonGlow', 'atmoDensity', 'envScale',
  'coveDensity'];
const LINEAR_FIELDS = ['atmoLobe', 'beltAmount', 'shadowAmount', 'hazeHeight', 'atmoFalloff', 'atmoStart', 'atmoMax',
  'midAmount', 'sunwardPow', 'hazePower', 'reflDesat', 'lineAmount', 'lineHeight',
  'stars', 'cloudCover', 'cloudHigh', 'cloudAniso', 'cloudCaps', 'coveHeight', 'coveMax', 'coveMist', 'cloudWarm', 'cloudPhoto',
  'gGolden', 'gBlue', 'gDawn'];
const LOG_EPS = 1e-4;

// ---------------------------------------------------------------- Oklab
function toOklab(r, g, b, out, o) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}
function fromOklab(L, a, b, color) {
  const l = L + 0.3963377774 * a + 0.2158037573 * b;
  const m = L - 0.1055613458 * a - 0.0638541728 * b;
  const s = L - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l * l * l, m3 = m * m * m, s3 = s * s * s;
  return color.setRGB(
    Math.max(0, 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3),
    Math.max(0, -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3),
    Math.max(0, -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3));
}

// ---------------------------------------------------------------- channel tables (built lazily, after
// setToneMapping, because the display colours depend on the tone curve)
let TABLE = null;
function buildTable() {
  const tmp = new THREE.Color();
  TABLE = KEYS.map(({ c, name }) => {
    const L = LOOKS[name];
    const ch = [];
    const look = lookOf(L);
    for (const f of DISPLAY_FIELDS) { displayToRadiance(L.display[f] || L.display.horizon, L.exposure, look, tmp); const o = ch.length; ch.push(0, 0, 0); toOklab(tmp.r, tmp.g, tmp.b, ch, o); }
    for (const f of COLOR_FIELDS) {
      const [hex, mult] = Array.isArray(L[f]) ? L[f] : [L[f], 1];
      tmp.set(hex).multiplyScalar(mult);
      const o = ch.length; ch.push(0, 0, 0); toOklab(tmp.r, tmp.g, tmp.b, ch, o);
    }
    for (const f of LOG_FIELDS) ch.push(Math.log(L[f] + LOG_EPS));
    const g = L.grade || [0, 0, 0];
    const lin = { ...L, gGolden: g[0], gBlue: g[1], gDawn: g[2] };
    for (const f of LINEAR_FIELDS) ch.push(lin[f] ?? 0); // (lineAmount: dawn / blue hour only)
    ch.push(...L.weights);
    return { c, ch };
  });
}

const chOut = [];
function evalChannels(c) {
  if (!TABLE) buildTable();
  const n = TABLE.length;
  let x = wrap01(c);
  if (x < TABLE[0].c) x += 1;
  let i = n - 1; // segment i → i + 1 (the last one wraps)
  for (let k = 0; k < n - 1; k++) if (x >= TABLE[k].c && x < TABLE[k + 1].c) { i = k; break; }
  const a = TABLE[i], b = TABLE[(i + 1) % n];
  const c1 = i === n - 1 ? b.c + 1 : b.c;
  const t = smoothstep(a.c, c1, x);
  for (let k = 0; k < a.ch.length; k++) chOut[k] = a.ch[k] + (b.ch[k] - a.ch[k]) * t;
  return chOut;
}

// ---------------------------------------------------------------- sampling
export function createPaletteSample() {
  const s = {
    clock: 0, phase: 'golden', tod: 0, day: 1, sunset: 0, night: 0,
    sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), keyDir: new THREE.Vector3(),
    hazeDir: new THREE.Vector3(), sunVis: 1, moonVis: 0,
    keyColor: new THREE.Color(), keyIntensity: 0,
  };
  for (const f of DISPLAY_FIELDS) s[f] = new THREE.Color();
  for (const f of COLOR_FIELDS) s[f] = new THREE.Color();
  for (const f of LOG_FIELDS) s[f] = 0;
  for (const f of LINEAR_FIELDS) s[f] = 0;
  return s;
}

// How much of a body's light reaches the ground as its disc crosses the sea horizon.
const visibility = (dir) => smoothstep(-0.9 * DEG, 1.2 * DEG, elevationOf(dir));
const _col = new THREE.Color();

export function samplePalette(clock, out = createPaletteSample()) {
  const c = wrap01(Number(clock) || 0);
  out.clock = c;
  out.phase = phaseOf(c);
  out.tod = todOfClock(c);
  sunDirAt(c, out.sunDir);
  moonDirAt(c, out.moonDir);

  const v = evalChannels(c);
  let k = 0;
  for (const f of DISPLAY_FIELDS) { fromOklab(v[k], v[k + 1], v[k + 2], out[f]); k += 3; }
  for (const f of COLOR_FIELDS) { fromOklab(v[k], v[k + 1], v[k + 2], out[f]); k += 3; }
  for (const f of LOG_FIELDS) out[f] = Math.max(0, Math.exp(v[k++]) - LOG_EPS);
  for (const f of LINEAR_FIELDS) out[f] = Math.max(0, v[k++]);
  const wd = Math.max(0, v[k++]), ws = Math.max(0, v[k++]), wn = Math.max(0, v[k++]);
  const wsum = wd + ws + wn || 1;
  out.day = wd / wsum; out.sunset = ws / wsum; out.night = wn / wsum;

  // The key light: the sun while it is up, handed to the moon while both are faint. Its direction
  // swings across only when the light is weakest, so the shadow hand-over is never seen.
  out.sunVis = visibility(out.sunDir);
  out.moonVis = visibility(out.moonDir);
  const sunI = out.sunIntensity * out.sunVis, moonI = out.moonIntensity * out.moonVis;
  const w = smoothstep(0.15, 0.85, sunI / (sunI + moonI + 1e-6));
  slerpDir(out.moonDir, out.sunDir, w, out.keyDir);
  out.keyIntensity = sunI + moonI;
  out.keyColor.copy(out.moonColor).lerp(_col.copy(out.sunColor), w);
  // Haze / horizon-glow direction: the sun until it is well below the horizon, then the moon.
  const hz = smoothstep(-9 * DEG, -3 * DEG, elevationOf(out.sunDir));
  slerpDir(out.moonDir, out.sunDir, Math.max(hz, 1 - out.night), out.hazeDir);
  return out;
}
