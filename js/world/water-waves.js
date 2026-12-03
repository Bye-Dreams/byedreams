/**
 * Water — the wave model. One source of truth for the surface shape, shared by
 *   • the GPU: wavesGLSL() (pasted into the water shaders), and
 *   • the CPU: createWaveField() → env.waterHeightAt and the 'wave:break' timing.
 * Both evaluate the same formulas, so anything floating or clicked sits on the rendered surface.
 *
 * Height = shore swell + wind waves + swash level − mean set-up.
 *
 * Swell clock — the crests are NOT a metronome. Crest n reaches the mean waterline at
 *   s_n = T·(n + J·(hash(n) − ½))          T = SURF.period (8.2 s), J = SURF.jitter (0.2)
 *   so each wave lasts T_n = s_{n+1} − s_n = T·(1 + J·(hash(n+1) − hash(n))): 6.6 … 9.8 s, std ≈ 8 %,
 *   never drifting off the mean rhythm. Between two arrivals the phase runs linearly:
 *   Φ(s) = n + (s − s_n) / T_n (monotone, continuous; the rate changes only AT a crest, where the crest's
 *   slope is zero, so the surface shows no kink). swellClock(s) → (Φ, dΦ/ds, T_n) on the CPU and in GLSL
 *   (same arithmetic; the CPU hash is rounded to float32 like the GPU's, see hash11f).
 * Shore swell — one incoming train. τ(x,z) is the time (s) a crest needs from that point to the beach,
 *   solved on the bathymetry (water-maps.js), so crests slow down, bunch up and bend with the beach and
 *   around rocks. Phase θ = Φ(t + τ): a crest sits where θ is an integer and reaches the waterline exactly
 *   when the surf phase (uWave.x) wraps to 0. Each crest n has a strength S(n): sets of 3–5 bigger waves
 *   about once a minute, with jitter. Height H0·S shoals with Green's law (∝ depth^−¼); the crest narrows
 *   and its front steepens (raised cosine to a growing power, front compressed); where H > 0.78·depth it
 *   breaks into a bore of height ≈ 0.55·depth (steep front, long back). Deep water keeps a broad, low swell.
 * Wind waves — six short-crested components (λ 2.2–11 m) spread around the wind, about half as high
 *   inside the cove (it is sheltered) and absorbed in the surf zone. Finer chop: water-fft.js (normals).
 *   windWaves() is the shared height + slope evaluation (vertex stage, CPU twin); windWavesR() its
 *   fragment twin that also splits each component's slope into what the reflection may follow
 *   coherently and the variance it smears instead (see water-shader.js, reflection).
 * Swash — the run-up sheet over the beach: level = Σ SURF.runup · S_m · (1 ± 22 % along the shore, per
 *   wave m) · swashEvent(Φ − m) over the current wave m = n and the previous one m = n − 1 (swashAt, v11n):
 *   each event runs up to q 0.45 (Part P: as unhurried as the backwash, not a 1.8 s dash), drains back until
 *   ~1.1 and draws down, deepest about as the next bore arrives, so the next uprush starts while the last
 *   backwash is still running off — nothing resets at
 *   the wrap. It is one flat level over the beach and the inner surf zone
 *   (so the run-up edge is a clean contour of the sand) and fades out between 0.5 and 2.5 m depth.
 *
 * Surf phase convention (env.uniforms.uWave + uWaveCycle, written by water.js every frame):
 *   uWave.x     phase 0..1 of the current cycle (the WARPED clock Φ at the waterline) — 0: the bore reaches
 *               the mean waterline, the swash starts. x · y = seconds since that moment.
 *   uWave.y     duration (s) of the CURRENT cycle, T_n (6.6 … 9.8 s; it changes at every wrap)
 *   uWave.z     this cycle's strength S (0.4..1)
 *   uWave.w     swash level now (m above mean sea level; the run-up edge on the beach; < 0 in the drawdown)
 *   uWaveCycle  the current cycle's index n (float), the seed of runupVariation(x, z, n). Since v5c the
 *               cycles are not t / period any more: floor(uTime / uWave.y) is NOT the cycle; use this.
 *   uWavePrev   (v11n) the previous wave's strength, its duration (s), this cycle's index n — terrain-material
 *               mirrors swashAt with it for the wet film (the last backwash's film dries on through the next
 *               uprush), or a consumer can simply compare the sand height with w. 'wave:break' fires on the
 * frame uWave.x wraps (water.js), i.e. exactly when the bore it announces reaches the waterline.
 */
export const SURF = {
  period: 8.2,          // s — mean swell period (ART_BIBLE §8: 7–9 s)
  jitter: 0.2,          // J: crest arrival offsets within ±J/2 periods → each wave lasts T·(1 ± J) at most
  setCycles: 7.3,       // cycles between the peaks of two sets (~60 s)
  H0: 0.2,              // crest height (m) at the reference depth for strength 1
  dRef: 3.0,            // reference depth for H0 (m) — the inner bay
  breakRatio: 0.78,     // H/depth at which a wave breaks
  bore: 0.55,           // bore height / depth in the surf zone
  runup: 0.24,          // vertical swash run-up (m) at strength 1 (≈ 3 m up a 1:13 beach)
  meanStrength: 0.72,   // used for the (strength-independent) mean set-up correction
  outsideFade: 60,      // metres outside the sea grid over which the swell fades out
};

const DEG = Math.PI / 180;
// Wind waves: wavelength (m) and direction relative to the wind (degrees). Amplitude from a
// steepness that falls off for the longer components (a light, fetch-limited sea).
const WIND_SPEC = [
  { L: 11.3, dir: -28, steep: 0.026, ph: 0.3 },
  { L: 8.1, dir: 19, steep: 0.03, ph: 2.1 },
  { L: 5.9, dir: -7, steep: 0.034, ph: 4.4 },
  { L: 4.3, dir: 41, steep: 0.034, ph: 1.2 },
  { L: 3.1, dir: -52, steep: 0.032, ph: 5.6 },
  { L: 2.2, dir: 9, steep: 0.03, ph: 3.3 },
];

/** Wind-wave components for a given wind direction (unit xz the wind blows toward). */
export function windWaves(windDir) {
  const base = Math.atan2(windDir[0], windDir[1]);
  return WIND_SPEC.map((w) => {
    const k = (2 * Math.PI) / w.L, a = base + w.dir * DEG;
    return { dx: Math.sin(a), dz: Math.cos(a), k, A: w.steep / k, omega: Math.sqrt(9.81 * k), phase: w.ph };
  });
}

// ------------------------------------------------------------------------------------------ CPU
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
// float hash of an integer-valued n (same arithmetic as hash11 in GLSL, up to float precision)
function hash11(p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
// hash11 evaluated in float32 like the GPU: the swell clock's crest times must agree with the shader
// ('wave:break' announces what is drawn)
const F = Math.fround;
function hash11f(p) {
  p = F(p * F(0.1031)); p = F(p - Math.floor(p));
  p = F(p * F(p + F(33.33)));
  p = F(p * F(p + p));
  return F(p - Math.floor(p));
}
/** Arrival time (s) of crest n at the mean waterline. */
export function crestTime(n) { return SURF.period * (n + SURF.jitter * (hash11f(n) - 0.5)); }

/**
 * The warped swell clock at s = t + τ (s) → out { n: floor Φ, phi: Φ (crest n arrives where Φ = n),
 * rate: dΦ/ds, period: T_n of the cycle containing s }. Twin of swellClock() in GLSL.
 */
export function swellClock(s, out = {}) {
  let n = Math.floor(s / SURF.period);
  let s0 = crestTime(n);
  if (s < s0) { n -= 1; s0 = crestTime(n); }
  let s1 = crestTime(n + 1);
  if (s >= s1) { n += 1; s0 = s1; s1 = crestTime(n + 1); }
  const T = s1 - s0;
  out.n = n; out.phi = n + (s - s0) / T; out.rate = 1 / T; out.period = T;
  return out;
}

/** Set strength of crest n (0.4..1). */
export function crestStrength(n) {
  let g = 0.5 + 0.5 * Math.sin((6.2831853 * n) / SURF.setCycles + 1.1);
  g *= g;
  return Math.min(1, Math.max(0.4, 0.55 + 0.38 * g + 0.2 * (hash11(n) - 0.5)));
}

/** Swash level (−0.2..1) over one surf cycle: uprush, slow backwash, drawdown before the next bore.
 *  (Single-cycle shape, kept for the painted / plate coves; the classic cove's level is swashAt below.) */
export function swashCurve(p) {
  const lvl = sstep(0, 0.22, p) * (1 - sstep(0.22, 0.85, p));
  return lvl - 0.2 * sstep(0.55, 0.8, p) * (1 - sstep(0.86, 1.0, p));
}

/**
 * v11n: ONE swash event over q = cycles since its bore reached the waterline, 0 … 1.45: uprush to q = SWASH.up,
 * backwash until ~SWASH.back, and the drawdown, deepest about as the NEXT bore arrives (q = 1) and refilled by
 * that bore's uprush (q 1 … SWASH.refill). The level is the sum of the current and the previous event
 * (swashAt), so the next uprush starts while the last backwash is still running off. The single-cycle curve
 * returned to 0 and stood still at every wrap (a stall, a rise with no bore behind it, then the uprush).
 * v11 Part P (owner: "when the water … comes [back up] it goes up way too fast, it should follow same speed
 * ish"): the uprush takes 0.45 of the cycle (≈ 3.7 s) instead of 0.22 (≈ 1.8 s): its fastest rise is now
 * ≈ 1.3× the backwash's fastest fall (it was 2.1×, and 3.1× once the drawdown was folded into it).
 */
export const SWASH = { up: 0.45, back: 1.1, draw: 0.6, refill: 1.45 };
export function swashEvent(q) {
  return sstep(0, SWASH.up, q) * (1 - sstep(SWASH.up, SWASH.back, q)) - 0.2 * sstep(SWASH.draw, 1.0, q) * (1 - sstep(1.0, SWASH.refill, q));
}

/** Swash level (m) at warped waterline clock phi (= uWaveCycle + uWave.x): events n and n − 1 overlap. */
export function swashAt(x, z, phi) {
  const n = Math.floor(phi), p = phi - n;
  return SURF.runup * (crestStrength(n) * (1 + runupVariation(x, z, n)) * swashEvent(p)
    + crestStrength(n - 1) * (1 + runupVariation(x, z, n - 1)) * swashEvent(p + 1));
}

/** Along-shore run-up variation (≈ ±0.22), re-drawn every cycle n. */
export function runupVariation(x, z, n) {
  return 0.13 * Math.sin(0.11 * x + 0.07 * z + 2.3 * n) + 0.09 * Math.sin(0.23 * x - 0.05 * z + 5.1 * n + 1.7);
}

/** Height variation along a crest (≈ ±0.3), different for every crest n. */
export function crestVariation(x, z, n) {
  return 0.18 * Math.sin(0.17 * x - 0.06 * z + 3.1 * n) + 0.12 * Math.sin(0.41 * x + 0.13 * z + 7.3 * n + 0.8);
}

/** Mean of (½ + ½cos 2πw)^p over a period (≈ C(2p,p)/4^p). */
const cosPowMean = (p) => 1 / Math.sqrt(Math.PI * (p + 0.27));

/**
 * Shore swell at seabed depth d (m below mean sea level) and phase θ = (t + τ)/T.
 * alongVar: crestVariation(x, z, n) — sections of a crest run higher or lower (and break earlier).
 * Returns the height (m, ≥ 0) and writes breaking info into out (brk 0..1, H, S, u).
 */
export function shoreSwell(d, theta, out = {}, alongVar = 0) {
  const n = Math.floor(theta + 0.5), u = theta - n;     // u: −0.5..0.5, 0 = crest, < 0 approaching
  const S = crestStrength(n);
  const dd = Math.max(d, 0.02);
  const Hu = SURF.H0 * S * (1 + alongVar) * Math.pow(SURF.dRef / Math.max(dd, 0.3), 0.25);
  const brk = sstep(0.85, 1.25, Hu / (SURF.breakRatio * dd));
  const H = (Hu + (SURF.bore * dd - Hu) * brk) * sstep(0, 0.12, d);
  const shoal = sstep(7, 0.6, d);
  const p = 1 + 5 * shoal, sk = 0.42 * shoal;
  const w = u < 0 ? -0.5 * Math.pow(-2 * u, 1 - sk) : 0.5 * Math.pow(2 * u, 1 + sk);
  const fU = Math.pow(0.5 + 0.5 * Math.cos(6.2831853 * w), p);
  const fB = u < 0 ? (u < -0.03 ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * u) / 0.03)) : (Math.exp(-u / 0.16) - 0.0439) / 0.9561;
  out.brk = brk; out.H = H; out.S = S; out.u = u; out.n = n;
  return H * (fU + (fB - fU) * brk);
}

/** Smooth, strength-independent mean set-up of the shore swell at depth d (subtracted). */
export function shoreMean(d) {
  const dd = Math.max(d, 0.02);
  const Hu = SURF.H0 * SURF.meanStrength * Math.pow(SURF.dRef / Math.max(dd, 0.3), 0.25);
  const brk = sstep(0.85, 1.25, Hu / (SURF.breakRatio * dd));
  const H = (Hu + (SURF.bore * dd - Hu) * brk) * sstep(0, 0.12, d);
  const p = 1 + 5 * sstep(7, 0.6, d);
  return H * (cosPowMean(p) + (0.165 - cosPowMean(p)) * brk);
}

/** Surf cycle at time t (s) → { cycle, phase, period, strength, level } (level = swash level, m). */
const surfClk = {};
export function surfState(t, out = {}) {
  swellClock(t, surfClk);
  out.cycle = surfClk.n;
  out.phase = surfClk.phi - surfClk.n;
  out.period = surfClk.period;
  out.strength = crestStrength(surfClk.n);
  // (v11n: the overlapping events, as swashAt without the along-shore variation)
  out.prevStrength = crestStrength(surfClk.n - 1);
  out.level = SURF.runup * (out.strength * swashEvent(out.phase) + out.prevStrength * swashEvent(out.phase + 1));
  return out;
}

/**
 * CPU surface field. sea: SeaField (bedAt, tauAt); waves: windWaves(...); eye() → camera {x, z}.
 * heightAt(x, z, t) → water surface height (m); matches the vertex shader.
 */
export function createWaveField(sea, waves, outsideAt, eye = () => ({ x: 0, z: 1e9 })) {
  const info = {};
  function windHeight(x, z, t, d) {
    const m = windMask(z, d);
    if (m <= 0) return 0;
    let h = 0;
    for (const w of waves) h += w.A * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    return h * m;
  }
  const clk = {};
  function heightAt(x, z, t) {
    const bed = sea.bedAt(x, z), d = -bed;
    const e = eye(), gf = geometryFade(Math.hypot(x - e.x, z - e.z));
    const fade = 1 - sstep(0, SURF.outsideFade, outsideAt(x, z));
    let h = 0;
    if (fade > 0 && d > 0) {
      const theta = swellClock(t + sea.tauAt(x, z), clk).phi;
      const nc = Math.floor(theta + 0.5);
      h += (shoreSwell(d, theta, info, crestVariation(x, z, nc)) - shoreMean(d)) * fade * gf;
    }
    swellClock(t, clk);
    h += swashAt(x, z, clk.phi) * swashWeight(d);
    return h + windHeight(x, z, t, d) * gf;
  }
  return { heightAt, shoreInfo: info };
}

/**
 * The shore swell and the wind waves displace the mesh only where the view-fitted grid's rows are dense
 * enough to carry them (≈ 1.5 m apart at 30 m): farther out the piecewise-linear surface would zigzag
 * along the triangle diagonals where thin water meets the sand. The shading draws the waves at every
 * distance (per-pixel normals and foam); only the geometry flattens.
 */
export function geometryFade(dist) { return 1 - sstep(25, 45, dist); }

/** Weight of the swash level at seabed depth d: 1 on the beach and in the inner surf zone. */
export function swashWeight(d) { return 1 - sstep(0.5, 2.5, d); }

/** Wind-wave amplitude mask: sheltered inside the cove, absorbed in the surf zone. */
export function windMask(z, d) { return (0.45 + 0.55 * sstep(-22, -48, z)) * sstep(0.15, 1.2, d); }

// ----------------------------------------------------------------------------------------- GLSL
const f = (x) => (Math.abs(x) < 1e-9 ? '0.0' : Number(x).toFixed(6));

/** GLSL twin of the CPU model. Expects hash11() (lib/glsl.js NOISE) and sstep() to be defined before it. */
export function wavesGLSL(waves) {
  return /* glsl */ `
#define SURF_T ${f(SURF.period)}
#define SURF_J ${f(SURF.jitter)}
#define NWIND ${waves.length}
const vec4 WIND_A[NWIND] = vec4[NWIND](${waves.map((w) => `vec4(${f(w.dx)}, ${f(w.dz)}, ${f(w.k)}, ${f(w.A)})`).join(', ')});
const vec2 WIND_B[NWIND] = vec2[NWIND](${waves.map((w) => `vec2(${f(w.omega)}, ${f(w.phase)})`).join(', ')});

float crestStrength(float n) {
  float g = 0.5 + 0.5 * sin(6.2831853 * n / ${f(SURF.setCycles)} + 1.1);
  g *= g;
  return clamp(0.55 + 0.38 * g + 0.2 * (hash11(n) - 0.5), 0.4, 1.0);
}
float swashCurve(float p) {
  float lvl = sstep(0.0, 0.22, p) * (1.0 - sstep(0.22, 0.85, p));
  return lvl - 0.2 * sstep(0.55, 0.8, p) * (1.0 - sstep(0.86, 1.0, p));
}
float runupVariation(vec2 xz, float n) {
  return 0.13 * sin(0.11 * xz.x + 0.07 * xz.y + 2.3 * n) + 0.09 * sin(0.23 * xz.x - 0.05 * xz.y + 5.1 * n + 1.7);
}
// The warped swell clock (see the header): (Phi, dPhi/ds, period of this cycle) at s = t + tau.
float crestTime(float n) { return SURF_T * (n + SURF_J * (hash11(n) - 0.5)); }
vec3 swellClock(float s) {
  float n = floor(s / SURF_T);
  float s0 = crestTime(n);
  if (s < s0) { n -= 1.0; s0 = crestTime(n); }
  float s1 = crestTime(n + 1.0);
  if (s >= s1) { n += 1.0; s0 = s1; s1 = crestTime(n + 1.0); }
  float T = s1 - s0;
  return vec3(n + (s - s0) / T, 1.0 / T, T);
}
// one swash event over q = cycles since its bore (see swashEvent on the CPU)
#define SWASH_UP ${f(SWASH.up)}
float swashEvent(float q) {
  return sstep(0.0, SWASH_UP, q) * (1.0 - sstep(SWASH_UP, ${f(SWASH.back)}, q))
       - 0.2 * sstep(${f(SWASH.draw)}, 1.0, q) * (1.0 - sstep(1.0, ${f(SWASH.refill)}, q));
}
// swash level from the clock at the waterline (phi = swellClock(t).x = uWaveCycle + uWave.x): the current
// event and the previous one's backwash and drawdown overlap, so nothing resets at the wrap
float swashLevel(vec2 xz, float phi) {
  float n = floor(phi), p = phi - n;
  return ${f(SURF.runup)} * (crestStrength(n) * (1.0 + runupVariation(xz, n)) * swashEvent(p)
       + crestStrength(n - 1.0) * (1.0 + runupVariation(xz, n - 1.0)) * swashEvent(p + 1.0));
}
float swashWeight(float d) { return 1.0 - sstep(0.5, 2.5, d); }
float geometryFade(float dist) { return 1.0 - sstep(25.0, 45.0, dist); }
float cosPowMean(float p) { return inversesqrt(3.14159265 * (p + 0.27)); }

// Shore swell at depth d and phase theta. Returns height; dhdu = d(height)/d(phase u);
// info = (u, breaking 0..1, crest strength, crest height H).
float crestVariation(vec2 xz, float n) {
  return 0.18 * sin(0.17 * xz.x - 0.06 * xz.y + 3.1 * n) + 0.12 * sin(0.41 * xz.x + 0.13 * xz.y + 7.3 * n + 0.8);
}
float shoreSwell(float d, float theta, vec2 xz, out float dhdu, out vec4 info) {
  float n = floor(theta + 0.5), u = theta - n;
  float S = crestStrength(n);
  float dd = max(d, 0.02);
  float Hu = ${f(SURF.H0)} * S * (1.0 + crestVariation(xz, n)) * pow(${f(SURF.dRef)} / max(dd, 0.3), 0.25);
  float brk = sstep(0.85, 1.25, Hu / (${f(SURF.breakRatio)} * dd));
  float H = mix(Hu, ${f(SURF.bore)} * dd, brk) * sstep(0.0, 0.12, d);
  float shoal = sstep(7.0, 0.6, d);
  float p = 1.0 + 5.0 * shoal, sk = 0.42 * shoal;
  float e = u < 0.0 ? 1.0 - sk : 1.0 + sk;
  float a2 = max(2.0 * abs(u), 1e-5);
  float w = sign(u) * 0.5 * pow(a2, e);
  float dw = e * pow(a2, e - 1.0);                       // dw/du
  float c = 0.5 + 0.5 * cos(6.2831853 * w);
  float fU = pow(c, p);
  float dfU = p * pow(max(c, 1e-5), p - 1.0) * (-3.14159265 * sin(6.2831853 * w)) * dw;
  float fB, dfB;
  if (u < 0.0) {
    float q = clamp(u / 0.03, -1.0, 0.0);
    fB = 0.5 + 0.5 * cos(3.14159265 * q);
    dfB = u < -0.03 ? 0.0 : -0.5 * 3.14159265 * sin(3.14159265 * q) / 0.03;
  } else {
    float ex = exp(-u / 0.16);
    fB = (ex - 0.0439) / 0.9561;
    dfB = -ex / (0.16 * 0.9561);
  }
  dhdu = H * mix(dfU, dfB, brk);
  info = vec4(u, brk, S, H);
  return H * mix(fU, fB, brk);
}
float shoreMean(float d) {
  float dd = max(d, 0.02);
  float Hu = ${f(SURF.H0 * SURF.meanStrength)} * pow(${f(SURF.dRef)} / max(dd, 0.3), 0.25);
  float brk = sstep(0.85, 1.25, Hu / (${f(SURF.breakRatio)} * dd));
  float H = mix(Hu, ${f(SURF.bore)} * dd, brk) * sstep(0.0, 0.12, d);
  float p = 1.0 + 5.0 * sstep(7.0, 0.6, d);
  return H * mix(cosPowMean(p), 0.165, brk);
}
float windMask(float z, float d) { return (0.45 + 0.55 * sstep(-22.0, -48.0, z)) * sstep(0.15, 1.2, d); }

// Wind waves: height and slope (dh/dx, dh/dz). fp = per-pixel footprint (world units per pixel along
// x and z, from derivatives) — components shorter than a few pixels fade out (their slope variance
// is returned in lostVar so the shader can turn it into roughness). Pass fp = vec2(0) in the vertex stage.
float windWaves(vec2 p, float t, float m, vec2 fpx, vec2 fpy, out vec2 slope, out float lostVar) {
  float h = 0.0; slope = vec2(0.0); lostVar = 0.0;
  for (int i = 0; i < NWIND; i++) {
    vec4 a = WIND_A[i]; vec2 b = WIND_B[i];
    vec2 kv = a.xy * a.z;
    float ph = max(abs(dot(kv, fpx)), abs(dot(kv, fpy)));       // phase change per pixel (rad)
    float keep = 1.0 - sstep(0.7, 2.2, ph);
    float th = dot(kv, p) - b.x * t + b.y;
    float amp = a.w * m;
    h += amp * sin(th) * keep;
    slope += kv * (amp * cos(th) * keep);
    float s = amp * a.z;
    lostVar += 0.5 * s * s * (1.0 - keep * keep);
  }
  return h;
}

// Fragment-stage twin of windWaves for the shading: the same slopes and lost variance, plus how much of
// each component the planar reflection may follow coherently. A component of wavelength L and slope
// amplitude s shifts the mirror image by up to 2s radians; coh = (allowed shift per metre of projected
// wavelength) / (shift per unit slope), so kc = clamp(coh · L / s): long waves keep their coherent
// wobble, short ones (whose shift would scatter the image far beyond their own size on screen) are
// handed over as variance (varD) to the shader's vertical smear. slopeC = the coherent part.
void windWavesR(vec2 p, float t, float m, vec2 fpx, vec2 fpy, float coh,
                out vec2 slope, out float lostVar, out vec2 slopeC, out float varD) {
  slope = vec2(0.0); lostVar = 0.0; slopeC = vec2(0.0); varD = 0.0;
  for (int i = 0; i < NWIND; i++) {
    vec4 a = WIND_A[i]; vec2 b = WIND_B[i];
    vec2 kv = a.xy * a.z;
    float ph = max(abs(dot(kv, fpx)), abs(dot(kv, fpy)));
    float keep = 1.0 - sstep(0.7, 2.2, ph);
    float th = dot(kv, p) - b.x * t + b.y;
    float amp = a.w * m;
    float s = amp * a.z;
    vec2 si = kv * (amp * cos(th) * keep);
    float kc = clamp(coh * 6.2831853 / (a.z * s + 1e-6), 0.0, 1.0);
    slope += si;
    slopeC += si * kc;
    lostVar += 0.5 * s * s * (1.0 - keep * keep);
    varD += 0.5 * s * s * keep * keep * (1.0 - kc * kc);
  }
}
`;
}
