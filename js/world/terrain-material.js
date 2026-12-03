// Sand / seabed material for the terrain mesh (docs/ART_BIBLE.md §6–7).
//
// MeshStandardMaterial + onBeforeCompile, so it gets the scene lights and shadows for free.
// Scanned layers (top-down world mapping, anti-tiled with a second rotated scale and noise blends):
//   dry    seabed_sand_shells (pale coral sand with shell grains) over coast_sand_01 patches, tinted to
//          #D9C8A8; ±6 % value over 3–8 m, a faint warm/cool drift over tens of metres.
//   wet    damp_beach_sand: the swash zone and the damp band above it.
//   wrack  coast_sand_03 grit + dried-seagrass fibres along the line the last high water reached, just
//          above today's swash (s ≈ 4.5–6 m; the bible's 7–9 m runs under the bottom edge of the frame),
//          heaped in the drifts (uDrift: arc, half length, strength, s — shared with terrain-dressing.js so
//          the 3D debris sits on the painted drifts); an older, sparser bleached spring-tide line at s ≈ 8.6.
// Moisture follows the water module's surf cycle (env.uniforms.uWave; the run-up mirrors water-waves.js
// SURF.runup · strength · (1 + runupVariation) · swashCurve): sand below the highest recent run-up is saturated
// (dark, smooth, sky-reflecting); a glossy film is left wherever the backwash has just uncovered the
// sand and drains over ~3–5 s; a damp band fades out above; rock bases stay damp; the swash berm above
// it stays a little darker, drying unevenly up a lobate edge. The film and the saturated sand are not
// mirrors: their surface breaks into facets smaller than a pixel (one per render pixel, hashed like the
// water's glitter, specular only) re-drawn by every backwash, so the sun / moon glint sparkles instead of
// reading as a smooth bright strip.
// Small scale on the dry sand (fades out with distance, AA-limited by the pixel footprint):
//   • texture LOD bias env.uniforms.uLodBias on every fetch (log2(render / output) ≤ 0: the scene renders
//     below the output resolution and TAA reconstructs it); no extra bias on the nearest sand (sharper mips
//     there cost ≈ 1 ms in cache misses): its tooth comes from a stronger micro-relief normal instead;
//   • micro-relief (tBump) whose normal strength and cavity darkening grow with the sun's elevation, so the
//     sand keeps its tooth under the high midday sun and is not over-sharpened at golden hour; a grit
//     mottle (2–15 cm, from the same two relief fetches) and stronger relief on the nearest sand;
//   • faint aeolian ripples across the wind (λ 11–20 cm, ≈ 8 mm), sinuous and broken into short staggered
//     crests, only in patches of the dry upper beach (never as an even stripe field);
//   • shell fragments, coral crumbs and mussel bits, concentrated in the wrack line;
//   • the foreground decal map (tFore, baked by terrain-dressing.js bakeForeground): sand shadows in the
//     lee of driftwood, debris and rocks, windward drifts and scour, contact darkening, where ripples may
//     form, and the footprints of a few walks (discrete slumped prints, a cavity shade under their rims).
// Cost: the wrack line's four fetches run only within its band, the damp-sand scan only below the damp
// band's top (dynamic branches, coherent on screen).
// UI zone C (the calm foreground sand under captions) gets fewer ripples and fragments: uCalm carries the
// main render target's size (set per render by terrain.js).
// Underwater: the true wet-sand albedo, seagrass / rubble patches with depth. The water module owns the
// caustics and the Beer-Lambert absorption of the refracted seabed, so nothing here darkens or lights
// the bed twice. When the water's below-water pass exists, the main camera skips shading the bed under
// more than ~0.8 m of (opaque) water entirely (uUnderCheap, set per render by terrain.js).
// Ambient light: scaled by the baked sky visibility (aSky) so the sheltered cove does not glow, plus a
// warm sand-to-sand bounce (uBounce) from the occluded part of the hemisphere — rock and sand lit by the
// same sky, and by the sun where it reaches — so shaded coral sand keeps its warmth and value (≈ 0.30–0.35
// display at blue hour / dawn) instead of reading as grey asphalt. When the scene has no environment map
// the wet sand reflects an analytic sky (uSkyZenith/Horizon).
//
// Geometry attributes: position, normal, aShore = (signed waterline distance, along-shore arc length,
// distance to rock), aSky (0..1 sky visibility).
import * as THREE from 'three';
import { NOISE } from '../lib/glsl.js';
import { mulberry32 } from '../lib/util.js';

// Average linear albedo of each scan (measured from the 1k diffuse maps) and the target albedo of
// that layer (ART_BIBLE §7) → per-layer tints.
const SCAN_AVG = {
  shell: [0.405, 0.3734, 0.2691],   // seabed_sand_shells
  sand: [0.2271, 0.1737, 0.1095],   // coast_sand_01
  wet: [0.1523, 0.1177, 0.075],     // damp_beach_sand
  grit: [0.2241, 0.1953, 0.1407],   // coast_sand_03
};
const TARGET = {
  shell: [0.64, 0.53, 0.365],       // #D9C8A8-ish warm coral sand (a touch below it: no glare)
  sand: [0.55, 0.465, 0.33],
  wet: [0.27, 0.225, 0.165],        // ≈ dry × 0.45 (saturated sand)
  grit: [0.5, 0.44, 0.335],
};
const tint = (k) => new THREE.Vector3(...TARGET[k].map((v, i) => v / SCAN_AVG[k][i]));
export const SCANS = { shell: 'seabed_sand_shells', sand: 'coast_sand_01', wet: 'damp_beach_sand', grit: 'coast_sand_03' };
// Bounce into the sheltered cove (see AO below): share of the occluded sky returned by sky-lit rock / sand,
// and share of the sun's light on the sand around the cove sent into the occluded part.
export const BOUNCE = { sky: 0.4, sun: 0.1 };

// ------------------------------------------------------------------ procedural tileable noise
// RGBA: R, G = two independent fbm value noises · B = sparse spots (Worley) · A = fine grain.
export function createNoiseTexture(size = 256, seed = 977) {
  const rand = mulberry32(seed);
  const lattice = (period) => {
    const g = new Float32Array(period * period);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const fx = x - xi, fy = y - yi;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
      const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
      const a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
  };
  const fbm = (octs) => (x, y) => {
    let s = 0, w = 0, amp = 0.5;
    for (const [p, n] of octs) { s += amp * n(x * p / size, y * p / size); w += amp; amp *= 0.5; }
    return s / w;
  };
  const nR = fbm([4, 8, 16, 32].map((p) => [p, lattice(p)]));
  const nG = fbm([3, 6, 12, 24, 48].map((p) => [p, lattice(p)]));
  const nA = fbm([64, 128].map((p) => [p, lattice(p)]));
  const cells = 22, pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    pts.push({ x: (i + 0.15 + 0.7 * rand()) / cells * size, y: (j + 0.15 + 0.7 * rand()) / cells * size, on: rand() < 0.45, r: 0.18 + 0.22 * rand() });
  }
  const cellPx = size / cells;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let spot = 0;
    const ci = Math.floor(x / cellPx), cj = Math.floor(y / cellPx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const p = pts[((cj + dj + cells) % cells) * cells + ((ci + di + cells) % cells)];
      if (!p.on) continue;
      let dx = Math.abs(x - p.x), dy = Math.abs(y - p.y);
      dx = Math.min(dx, size - dx); dy = Math.min(dy, size - dy);
      const d = Math.hypot(dx * 1.25, dy) / cellPx;
      spot = Math.max(spot, 1 - Math.min(1, Math.max(0, (d - p.r * 0.55) / (p.r * 0.45))));
    }
    const k = (y * size + x) * 4;
    data[k] = Math.round(255 * nR(x, y));
    data[k + 1] = Math.round(255 * nG(x, y));
    data[k + 2] = Math.round(255 * spot);
    data[k + 3] = Math.round(255 * nA(x, y));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Sand micro-relief (tile ≈ 1.9 m): RG = tangent-space normal xy (0.5 = flat), B = height (pits dark),
// A = speckle mask (≈ 0 dark organic grain, ≈ 1 bleached shell fragment, 0.5 nothing). Isotropic — the
// owner wants no ripples or stripes — with natural 1/f roughness from 3 cm to 60 cm and scattered grains.
export function createSandBumpTexture(size = 512, seed = 1201) {
  const rand = mulberry32(seed);
  const lattice = (period) => {
    const g = new Float32Array(period * period);
    for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
      const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
      const a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
  };
  const octs = [[3, 1.0], [6, 0.7], [13, 0.42], [27, 0.16], [54, 0.07], [108, 0.035]].map(([p, a]) => [p, a, lattice(p)]);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let h = 0;
    for (const [p, a, n] of octs) h += a * n((x * p) / size, (y * p) / size);
    H[y * size + x] = h;
  }
  // scattered grains: tiny bumps (shell bits) and dimples
  const spk = new Float32Array(size * size).fill(0.5);
  for (let i = 0; i < size * size * 0.004; i++) {
    const cx = rand() * size, cy = rand() * size, r = 0.8 + 2.2 * rand(), up = rand() < 0.6 ? 1 : -1;
    const shell = rand() < 0.55;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy) / r;
      if (d > 1.5) continue;
      const xx = (Math.floor(cx) + dx + size) % size, yy = (Math.floor(cy) + dy + size) % size;
      const w = Math.exp(-d * d * 2);
      H[yy * size + xx] += up * 0.35 * w;
      if (d < 1) spk[yy * size + xx] = shell ? 0.5 + 0.5 * w : 0.5 - 0.5 * w;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const k = size / 1.9 * 0.0062;          // height units → slope (≈ 0.12 rms, mostly from 15–60 cm bumps)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = (x - 1 + size) % size, xr = (x + 1) % size, yd = (y - 1 + size) % size, yu = (y + 1) % size;
    const dx = (H[y * size + xr] - H[y * size + xl]) * 0.5 * k, dy = (H[yu * size + x] - H[yd * size + x]) * 0.5 * k;
    const i = (y * size + x) * 4;
    data[i] = Math.max(0, Math.min(255, Math.round(128 - dx * 127)));
    data[i + 1] = Math.max(0, Math.min(255, Math.round(128 - dy * 127)));
    data[i + 2] = Math.max(0, Math.min(255, Math.round(128 + H[y * size + x] * 60)));
    data[i + 3] = Math.round(spk[y * size + x] * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

let sharedNoise = null;
export function getNoiseTexture() {
  if (!sharedNoise) sharedNoise = createNoiseTexture();
  return sharedNoise;
}

// 1×1 stand-ins used when a scanned set is missing (same average colour, flat normal).
function flatTex(r, g, b, srgb) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
export function fallbackSet(kind) {
  const avg = SCAN_AVG[kind].map((c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)));
  return { map: flatTex(avg[0], avg[1], avg[2], true), normalMap: flatTex(128, 128, 255, false), armMap: flatTex(255, 235, 0, false) };
}

// ------------------------------------------------------------------ GLSL
// Sky visibility scales all ambient light (diffuse + specular occlusion), like three's aomap chunk, and the
// occluded part of the hemisphere sends back a warm bounce (ART_BIBLE §6: fill from the sky and warm sand
// bounce only): rock and sand lit by the same sky return uBounce.x of it, tinted by a second bounce off
// coral sand; where the sun is up, the sunlit sand and rock around the cove add uBounce.y of its light.
// Shaded coral sand thereby keeps its warmth and value instead of reading as grey asphalt. Shared with
// everything else lying on the sand (terrain-dressing.js: driftwood, wrack), so it all sits in one light.
//   AMBIENT_PARS        uniform declarations (uKeyDir, uKeyColor, uKeyIntensity, uNight, uBounce)
//   ambientChunk(vis)   GLSL for #include <aomap_fragment>: `vis` = a float expression (sky visibility)
//   ambientUniforms(env) the matching uniform objects (shared env.uniforms + one uBounce)
export const AMBIENT_PARS = /* glsl */ `
uniform vec3 uKeyDir;            // toward the sun / moon
uniform vec3 uKeyColor;
uniform float uKeyIntensity;
uniform float uNight;
uniform vec2 uBounce;            // (share of the occluded sky sent back by sky-lit rock / sand, sun bounce)
`;
export const ambientChunk = (vis) => /* glsl */ `
{
  float ambientOcclusion = clamp(${vis}, 0.0, 1.0);
  float occl = 1.0 - ambientOcclusion;
  const vec3 warm = vec3(1.07, 1.0, 0.86);
  reflectedLight.indirectDiffuse *= ambientOcclusion + occl * uBounce.x * warm;
  float sunUp = smoothstep(0.02, 0.3, uKeyDir.y) * (1.0 - uNight);
  reflectedLight.indirectDiffuse += occl * uBounce.y * sunUp * uKeyDir.y * uKeyIntensity * uKeyColor * warm * BRDF_Lambert(material.diffuseColor);
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float dotNV = saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.indirectSpecular *= computeSpecularOcclusion(dotNV, ambientOcclusion, material.roughness);
  #endif
}
`;
export function ambientUniforms(env) {
  const u = env.uniforms;
  return {
    uKeyDir: u.uKeyDir || { value: new THREE.Vector3(0, 1, 0) },
    uKeyColor: u.uKeyColor || { value: new THREE.Color(1, 0.95, 0.88) },
    uKeyIntensity: u.uKeyIntensity || { value: 3 },
    uNight: u.uNight || { value: 0 },
    uBounce: { value: new THREE.Vector2(BOUNCE.sky, BOUNCE.sun) },
  };
}

const VERT_PARS = /* glsl */ `
attribute vec3 aShore;
attribute float aSky;
varying vec3 vWPos;
varying vec3 vWNrm;
varying vec3 vShore;
varying float vSky;
`;
const VERT_MAIN = /* glsl */ `
#include <begin_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);
vShore = aShore;
vSky = aSky;
`;

const FRAG_PARS = /* glsl */ `
uniform float uTime;
uniform vec4 uWave;
uniform vec4 uWavePrev;          // (water.js) the previous wave's strength, its duration (s), this cycle's index n
uniform sampler2D tNoise;
uniform sampler2D tShellA, tShellN, tSandA, tSandN, tWetA, tWetN, tGritA, tGritN;
uniform vec3 uShellTint, uSandTint, uWetTint, uGritTint;
uniform vec4 uDrift[3];          // wrack drifts: (arc centre, half length, strength, s up the beach)
uniform sampler2D tBump;         // sand micro-relief (createSandBumpTexture)
uniform vec3 uSkyZenith, uSkyHorizon;
uniform float uSwashHeight;
${AMBIENT_PARS}
uniform float uLodBias;          // log2(render / output) ≤ 0 (main.js)
uniform vec4 uWind;              // (dir.x, dir.z, base, speed): ripples lie across it
uniform sampler2D tFore;         // foreground decal map: RG relief normal, B albedo (0.5 = none), A ripple mask
                                 // (sand shadows, drifts, contact lines and the footprints: terrain-dressing.js)
uniform vec4 uForeBox;           // (min x, min z, 1 / size x, 1 / size z)
uniform float uUnderCheap;       // 1 = main camera and the water above is opaque: skip the deep bed
uniform float uBedPass;          // 1 while the water's below-water (refraction) pass renders the bed
uniform float uGlintGain;        // the glints' source in the sky (water.js): 1 sun / full moon, → 0 as the moon fades at dawn
uniform vec3 uCalm;              // (render target width, height, 1 = main camera): UI zone C stays calm
varying vec3 vWPos;
varying vec3 vWNrm;
varying vec3 vShore;
varying float vSky;
${NOISE}
float gDry = 0.0;                   // 1 on dry granular sand (rough, back-scattering diffuse)
float gRough = 1.0;                 // per-pixel roughness
float gWetSpec = 0.0;               // how mirror-like the surface is (analytic sky reflection)
vec3 gNrmW = vec3(0.0, 1.0, 0.0);   // perturbed world normal
vec2 gGlintT = vec2(0.0);           // tangent-space tilt of the wet-film facet here (specular only)
float gSpecK = 1.0;                 // direct specular kept (0: sand under water, seen by the below-water pass)
float gGlint = 0.0;                 // how much the facet replaces the smooth normal in the sun's specular
vec3 gGlintW = vec3(0.0, 1.0, 0.0); // world facet normal
vec3 nmap(sampler2D t, vec2 uv, float b) { return texture2D(t, uv, b).xyz * 2.0 - 1.0; }
vec2 rot2(vec2 v, float c, float s) { return vec2(c * v.x + s * v.y, c * v.y - s * v.x); }
// Mirrors water-waves.js (swashEvent, runupVariation): one swash event over q = cycles since its bore
// (uprush, slow backwash, the drawdown deepest as the next bore arrives); the level is the current event plus
// the previous one (v11n: they overlap, see swashAt), and the ±22 % along-shore variation is per wave n.
// (Part P: the uprush takes 0.45 of the cycle, as water-waves.js SWASH)
float swashEvent(float q) {
  return smoothstep(0.0, 0.45, q) * (1.0 - smoothstep(0.45, 1.1, q)) - 0.2 * smoothstep(0.6, 1.0, q) * (1.0 - smoothstep(1.0, 1.45, q));
}
float runupVariation(vec2 xz, float n) {
  return 0.13 * sin(0.11 * xz.x + 0.07 * xz.y + 2.3 * n) + 0.09 * sin(0.23 * xz.x - 0.05 * xz.y + 5.1 * n + 1.7);
}
float invSmooth(float v) { v = clamp(v, 0.0, 1.0); return 0.5 - sin(asin(1.0 - 2.0 * v) / 3.0); }
// Aeolian ripples: crests across the wind, wavelength 11-20 cm, a gentle stoss slope and a steep lee,
// sinuous (domain-warped phase) and broken into short staggered crests. Returns (crest height 0..1,
// d/dx, d/dz of the height in m per m for amplitude amp) faded by the pixel footprint.
vec3 ripples(vec2 xz, float amp) {
  vec2 wd = normalize(uWind.xy + vec2(1e-4));
  vec4 w = texture2D(tNoise, xz * 0.11 + 0.71);
  vec4 w2 = texture2D(tNoise, xz * 0.5 + 0.17);                  // metre-scale meanders and forks
  float lam = mix(0.11, 0.2, w.g);
  float ph = dot(xz, wd) / lam + 3.0 * (w.r - 0.5) + 1.1 * (w2.g - 0.5);
  float fw = fwidth(ph);
  float aa = 1.0 - smoothstep(0.16, 0.42, fw);
  if (aa <= 0.0) return vec3(0.0);
  float f = fract(ph);
  float t1 = clamp(f / 0.72, 0.0, 1.0), t2 = clamp((f - 0.72) / 0.28, 0.0, 1.0);
  float s1 = t1 * t1 * (3.0 - 2.0 * t1), s2 = 1.0 - t2 * t2 * (3.0 - 2.0 * t2);
  float dh = 6.0 * t1 * (1.0 - t1) / 0.72 * s2 - s1 * 6.0 * t2 * (1.0 - t2) / 0.28;
  // short crests: a finer mask along the crest direction cuts them into 0.2-0.8 m segments
  float seg = texture2D(tNoise, vec2(dot(xz, vec2(-wd.y, wd.x)) * 0.55, ph * 0.045) + 0.27).r;
  float k = amp * aa * smoothstep(0.38, 0.6, seg);
  return vec3(s1 * s2 * k / max(amp, 1e-5), dh * k / lam * wd);
}
// Shell fragments, coral crumbs and dark mussel bits on a 7 cm grid: rgb = colour, a = coverage.
vec4 fragments(vec2 xz, float density) {
  vec2 g = xz / 0.07;
  vec2 gi = floor(g), gf = fract(g);
  float h1 = hash12(gi + 3.7);
  if (h1 > density) return vec4(0.0);
  vec2 c = 0.25 + 0.5 * hash22(gi + 11.3);
  float h2 = hash12(gi + 27.1), h3 = hash12(gi + 41.9);
  float a = h2 * 6.2831;
  vec2 d = gf - c;
  d = vec2(cos(a) * d.x + sin(a) * d.y, -sin(a) * d.x + cos(a) * d.y);
  float coral = step(0.72, h3);
  d *= mix(vec2(1.0, 1.8), vec2(0.55, 2.6), coral);            // shards are flat ovals, coral twigs long
  float r = mix(0.1, 0.3, h2 * h2);
  float px = fwidth(g.y) + 1e-4;
  float m = 1.0 - smoothstep(r - px, r + px, length(d));
  vec3 col = h3 < 0.12 ? vec3(0.07, 0.075, 0.09) : (h3 < 0.32 ? vec3(0.78, 0.6, 0.55) : (coral > 0.5 ? vec3(0.9, 0.88, 0.82) : vec3(0.86, 0.82, 0.73)));
  return vec4(col, m);
}
`;

// Granular dry sand: Oren–Nayar back-scatter on top of three's physical lighting.
const LIGHTS_PARS = /* glsl */ `
#include <lights_physical_pars_fragment>
void RE_Direct_Sand(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal,
    const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
    inout ReflectedLight reflectedLight) {
  // RE_Direct_Physical (this material has no clearcoat / sheen), except that the specular sees the wet
  // film's facets while the diffuse keeps the smooth normal: glints, never a blocky pattern in the shading
  float dotNL = saturate(dot(geometryNormal, directLight.direction));
  reflectedLight.directDiffuse += dotNL * directLight.color * BRDF_Lambert(material.diffuseColor);
  vec3 nSpec = geometryNormal;
  if (gGlint > 0.0) nSpec = normalize(mix(geometryNormal, normalize((viewMatrix * vec4(gGlintW, 0.0)).xyz), gGlint));
  // (the wet film's glints fade with their source: at the dark dawn the moon is nearly gone)
  vec3 specD = gSpecK * mix(1.0, uGlintGain * (1.0 - 0.45 * uNight), smoothstep(0.0, 0.3, gGlint)) * saturate(dot(nSpec, directLight.direction)) * directLight.color * BRDF_GGX(directLight.direction, geometryViewDir, nSpec, material);
  // (v7: the wet film's mirror glint of a low sun clipped to a white pool at the waterline: soft-limited,
  // lower by night, so the sheen stays a highlight with texture)
  float specM = max(specD.r, max(specD.g, specD.b)), specK = mix(2.2, 0.5, uNight);
  reflectedLight.directSpecular += specD * (specK / (specK + specM));
  // granular sand is not Lambertian: Oren–Nayar (sigma ≈ 0.5) flattens it and back-scatters toward the
  // light, so the beach reads darker and more textured looking into the sun, brighter with it behind you
  if (gDry > 0.0) {
    float NoL = saturate(dot(geometryNormal, directLight.direction)), NoV = saturate(dot(geometryNormal, geometryViewDir));
    vec3 lp = normalize(directLight.direction - geometryNormal * NoL), vp = normalize(geometryViewDir - geometryNormal * NoV);
    float cosPhi = max(dot(lp, vp), 0.0);
    float sl = sqrt(max(0.0, 1.0 - NoL * NoL)), sv = sqrt(max(0.0, 1.0 - NoV * NoV));
    float sinA = max(sl, sv), tanB = min(sl / max(NoL, 1e-3), sv / max(NoV, 1e-3));
    float on = 0.71 + 0.45 * cosPhi * sinA * tanB;           // A + B·cosφ·sinα·tanβ, sigma 0.5
    reflectedLight.directDiffuse += (on - 1.0) * gDry * NoL * directLight.color * BRDF_Lambert(material.diffuseColor);
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Sand
`;

const FRAG_ALBEDO = /* glsl */ `
vec3 P = vWPos;
vec2 xz = P.xz;
float h = P.y;
float s = vShore.x, arc = vShore.y, rockD = vShore.z;
vec3 Ng = normalize(vWNrm);
vec2 uvW = vec2(xz.x, -xz.y);                 // top-down mapping: +u = +x, +v = -z
float viewD = distance(cameraPosition, P);
float fine = 1.0 - smoothstep(16.0, 26.0, viewD);   // grain-scale detail only where it can resolve
float near = 1.0 - smoothstep(6.0, 12.0, viewD);    // the bottom band of the frame (4.5–12 m)
// texture detail back under TAA upscaling (every fetch: env.uniforms.uLodBias). No extra bias on the
// nearest sand: sharper mips there cost ≈ 1 ms in texture cache misses; its tooth comes from the
// micro-relief normal instead.
float lodB = uLodBias;
float sunHi = smoothstep(0.25, 0.85, uKeyDir.y);    // a high sun flattens micro-relief: give it more tooth
float relief = 1.0 + 1.3 * sunHi;

vec4 nL = texture2D(tNoise, xz * 0.019);       // tens of metres
vec4 nM = texture2D(tNoise, xz * 0.105 + 0.37); // 3–8 m
vec4 nS = texture2D(tNoise, xz * 0.46 + 0.11);  // ~1–2 m
vec4 nF = texture2D(tNoise, xz * 1.3 + 0.29);   // ~0.4–0.8 m: breaks up the wet edges and the films

// ---------------------------------------------------------------- moisture (follows the surf)
// v11n: the wave index comes from water.js (uWavePrev.z = uWaveCycle; floor(uTime / period) jumped at every
// wrap AND mid-cycle, re-drawing the run-up variation), and the previous wave (strength uWavePrev.x, its
// duration uWavePrev.y) stays in the level, the film and the swash mark until the new one takes over, so
// nothing on the sand switches at the wrap: the last backwash's film keeps drying through the next uprush.
float ph = uWave.x, period = max(uWave.y, 1.0), str = uWave.z;
float cycleN = uWavePrev.z, periodP = max(uWavePrev.y, 1.0);
float Lmax = max(uSwashHeight * str * (1.0 + runupVariation(xz, cycleN)), 1e-3);                 // this wave's reach
float LmaxP = max(uSwashHeight * uWavePrev.x * (1.0 + runupVariation(xz, cycleN - 1.0)), 1e-3);  // the last wave's
float level = Lmax * swashEvent(ph) + LmaxP * swashEvent(ph + 1.0);
// top of the saturated sand = the highest recent run-up, lobate along the shore
// (v8: plus a finer ±2 cm so its edge is ragged at the 0.5 m scale, not a smooth iso-height contour)
float satTop = uSwashHeight * 1.06 + 0.06 * (nM.r - 0.5) * 2.0 + 0.03 * (nS.g - 0.5) * 2.0 + 0.02 * (nF.g - 0.5) * 2.0;
float aaH = max(fwidth(h), 0.002);
float sat = 1.0 - smoothstep(satTop - aaH * 1.5 - 0.01, satTop + aaH * 1.5, h);
// v8: the saturated sand is not one even sheen: wettest at the water, its upper part already drying in
// patches (its gloss, sky mirror and sparkle read as a uniform strip along the whole beach before)
float satDry = smoothstep(satTop - 0.16, satTop, h);
float satGloss = sat * mix(1.0, 0.2 + 0.8 * smoothstep(0.32, 0.68, nF.b), satDry) * mix(0.55, 1.0, smoothstep(0.3, 0.7, nS.b));
float dampTop = satTop + 0.24 + 0.12 * (nL.g - 0.5) * 2.0;
float damp = (1.0 - smoothstep(satTop, dampTop, h)) * smoothstep(0.25, 0.65, nM.g * 0.6 + nS.r * 0.5);
float rockDamp = (1.0 - smoothstep(0.15, 1.6 + 1.6 * nM.g, rockD)) * (1.0 - smoothstep(0.6, 2.4, h));
// the glossy film the backwash leaves behind, draining over a few seconds
float film = 0.0, filmNew = 0.0;
if (h > level && h < max(Lmax, LmaxP)) {
  // (v8: drains unevenly — the drying time varies per half-metre patch and the last of the film breaks
  // into islands, so the sheet left by the backwash never slides as one smooth, hard-edged mirror)
  float tau = 1.6 * mix(0.55, 1.5, nF.r);
  float hp = max(h, 0.0);
  // the last wave's film (it left this height at pLeaveP of its cycle) and, once this wave's backwash has
  // uncovered it again, the fresh one; the fresher wins. (The top 10 % of a reach only just got wet.)
  float pLeaveP = 0.45 + 0.65 * invSmooth(1.0 - hp / LmaxP);
  float fP = h < LmaxP ? exp(-(ph * period + max(1.0 - pLeaveP, 0.0) * periodP) / tau) * (1.0 - smoothstep(0.9 * LmaxP, LmaxP, h)) : 0.0;
  float pLeave = 0.45 + 0.65 * invSmooth(1.0 - hp / Lmax);
  float fN = h < Lmax ? exp(-max(ph - pLeave, 0.0) * period / tau) * smoothstep(0.32, 0.46, ph) * (1.0 - smoothstep(0.9 * Lmax, Lmax, h)) : 0.0;
  filmNew = step(fP, fN);
  film = clamp((max(fP, fN) - 0.35 * nF.a) / 0.65, 0.0, 1.0) * (0.7 + 0.3 * nS.r);
}
float under = 1.0 - smoothstep(level - 0.01, level + 0.01, h);   // under the swash right now

vec3 alb;
float dbgA = 0.0;                  // (dev view ?sanddebug=2)
vec3 nT = vec3(0.0, 0.0, 1.0);
float rough;
if (h > -0.45) {
  // UI zone C (ART_BIBLE §9: screen x 0.16–0.66, y 0.86–0.97) is where captions sit: keep it calm
  float calm = 1.0;
  if (uCalm.z > 0.5) {
    vec2 sc = gl_FragCoord.xy / uCalm.xy;
    sc.y = 1.0 - sc.y;
    calm = 1.0 - (smoothstep(0.12, 0.2, sc.x) - smoothstep(0.62, 0.7, sc.x)) * smoothstep(0.82, 0.88, sc.y);
  }

  // ---------------------------------------------------------------- dry coral sand (anti-tiled)
  vec2 uv1 = uvW * (1.0 / 1.25);
  const float c1 = 0.7986, s1 = 0.6018;      // 37 deg
  vec2 uv2 = rot2(uvW, c1, s1) * (1.0 / 2.9) + 0.31;
  float k12 = smoothstep(0.32, 0.68, nM.r * 0.7 + nS.g * 0.3);
  vec3 shellA = mix(texture2D(tShellA, uv1, lodB).rgb, texture2D(tShellA, uv2, lodB).rgb, k12) * uShellTint;
  const float c2 = 0.3256, s2 = 0.9455;      // 71 deg
  vec2 uv3 = rot2(uvW, c2, s2) * (1.0 / 1.6) + 0.57;
  vec3 sandA = texture2D(tSandA, uv3, lodB).rgb * uSandTint;
  float sandMask = smoothstep(0.42, 0.78, nM.g * 0.65 + nL.r * 0.35) * 0.65;
  alb = mix(shellA, sandA, sandMask);
  alb *= 0.9 + 0.2 * nM.g;                                         // ±6 % over 3–8 m
  alb *= mix(vec3(0.985, 1.0, 1.02), vec3(1.03, 0.995, 0.955), nL.g); // slow warm / cool drift
  vec3 nA = nmap(tShellN, uv1, lodB), nB = nmap(tShellN, uv2, lodB);
  nB.xy = rot2(nB.xy, c1, -s1);
  vec3 nC = nmap(tSandN, uv3, lodB);
  nC.xy = rot2(nC.xy, c2, -s2);
  vec2 dryN = mix(mix(nA.xy, nB.xy, k12), nC.xy * 1.4, sandMask);
  nT = vec3(dryN * (0.45 + 0.4 * near), 1.0);
  float ripMask = 1.0;
  if (fine > 0.0) {
    // isotropic micro-relief (two rotated scales) and scattered grains: this is what catches the light
    vec2 uvM1 = uvW * (1.0 / 1.9) + 0.21, uvM2 = rot2(uvW, c2, s2) * (1.0 / 3.3) + 0.67;
    vec4 m1 = texture2D(tBump, uvM1, lodB), m2 = texture2D(tBump, uvM2, lodB);
    vec2 mN = (m1.xy - 0.5) * 2.0 + rot2((m2.xy - 0.5) * 2.0, c2, -s2) * 0.7;
    nT.xy += mN * (0.8 + 0.75 * near) * relief * fine;           // the nearest sand: more tooth
    float pit = (m1.z - 0.5) + 0.6 * (m2.z - 0.5);
    alb *= 1.0 + (0.18 + 0.2 * sunHi + 0.14 * near) * pit * fine;   // hollows darker (cavity)
    // grit: coarser and finer grains sorted into a 2–15 cm mottle — what reads as grain at a few metres.
    // From the same two relief fetches: their difference is a mottle uncorrelated with the cavities.
    float grit = (m2.z - m1.z) * 1.4;
    alb *= 1.0 + (0.1 + 0.12 * near) * grit * fine;
    float spk = m1.w * 0.6 + m2.w * 0.4;
    alb = mix(alb, vec3(0.86, 0.82, 0.74), smoothstep(0.62, 0.8, spk) * (0.55 + 0.2 * near) * fine);   // bleached shell bits
    alb = mix(alb, vec3(0.16, 0.12, 0.09), (1.0 - smoothstep(0.2, 0.36, spk)) * 0.35 * fine);   // dark organic grains
  }
  alb *= 0.94 + 0.12 * nS.g;                                       // ±6 % over 1–2 m

  // ---------------------------------------------------------------- foreground decal (baked)
  vec2 fuv = (xz - uForeBox.xy) * uForeBox.zw;
  if (all(greaterThan(fuv, vec2(0.0))) && all(lessThan(fuv, vec2(1.0)))) {
    vec4 fd = texture2D(tFore, fuv, lodB);
    nT.xy += (fd.xy - 0.5) * 2.0 * relief;                           // drifts, sand shadows, scour, footprints
    alb *= 0.5 + fd.z;                                               // contact darkening, print cavities
    ripMask = fd.w;                                                  // none against objects or where walked
  }

  // the swash berm: a continuous, slightly darker band of sand still damp from the last high water,
  // drying unevenly up its lobate upper edge
  float bermTop = satTop + 0.16 + 0.12 * nM.b + 0.05 * (nS.g - 0.5);
  float berm = (1.0 - smoothstep(satTop + 0.01, bermTop, h)) * (1.0 - sat);
  alb *= 1.0 - 0.11 * berm;

  // ---------------------------------------------------------------- aeolian ripples (dry upper beach)
  // (v6e review: the coarser foreground ripples read as long curved tyre tracks — back to v6c's band)
  float dryUp = smoothstep(5.0, 7.5, s) * (1.0 - smoothstep(0.0, 0.35, damp + rockDamp + berm));
  float patchy = smoothstep(0.42, 0.56, nM.r * 0.5 + nL.r * 0.3 + nS.g * 0.2);   // irregular patches, metres across
  float ripW = dryUp * patchy * ripMask * fine * mix(0.55, 1.0, calm);
  if (ripW > 0.01 && viewD < 13.0) {
    vec3 rp = ripples(xz, 0.008 * ripW);
    nT.xy += vec2(-rp.y, rp.z) * relief;
    alb *= 1.0 - (0.07 + 0.06 * sunHi) * (1.0 - rp.x) * ripW;        // finer grains settle in the troughs
  }

  // ---------------------------------------------------------------- wrack lines
  // The last high water left a broken ribbon of dried seagrass, grit and shell fragments just above
  // today's swash (≈ 55 % of it empty), heaped in the drifts where the 3D debris lies; higher up, an older
  // spring-tide line has been bleached and half buried by the wind.
  float drift = 0.0, dS = 0.0, dW = 0.0;
  for (int i = 0; i < 3; i++) {
    vec4 d = uDrift[i];
    float k = 1.0 - smoothstep(d.y * 0.45, d.y * 1.1, abs(arc - d.x));
    drift += d.z * k; dS += d.w * k; dW += k;
  }
  float lineS = mix(5.1, dS / max(dW, 1e-3), min(1.0, dW));          // the line runs through the drifts
  float centre = lineS + 0.9 * (nM.r - 0.5) + 0.35 * sin(arc * 0.23 + 1.3);
  float halfW = 0.16 + 0.3 * nL.r + 0.22 * drift;
  float gaps = smoothstep(0.43, 0.5, nS.r * 0.75 + nM.g * 0.25 + drift * 0.15);   // fbm ≈ 0.5 ± 0.1
  float oldC = 8.6 + 0.7 * (nM.g - 0.5) + 0.3 * sin(arc * 0.17 + 4.0);
  float dC = abs(s - centre), dO = abs(s - oldC);
  float wrack = 0.0, fibre = 0.0, oldLine = 0.0;
  // only inside the two lines (band ≤ 0.68 m, core ≤ 0.38 m, old line 0.3 m): four fetches skipped elsewhere
  if (dC < max(halfW, 0.38) || dO < 0.3) {
    float band = 1.0 - smoothstep(halfW * 0.4, halfW, dC);
    wrack = band * gaps * clamp(0.45 + drift, 0.0, 1.0);
    oldLine = (1.0 - smoothstep(0.06, 0.3, dO)) * smoothstep(0.52, 0.66, nS.r * 0.6 + nM.b * 0.4) * mix(0.45, 1.0, calm);
    vec2 uvG = rot2(uvW, c2, -s2) * (1.0 / 3.0) + 0.13;
    vec3 gritA = texture2D(tGritA, uvG, lodB).rgb * uGritTint * 0.85;
    vec3 gritN = nmap(tGritN, uvG, lodB);
    alb = mix(alb, gritA, wrack * 0.8 + oldLine * 0.3);
    nT.xy = mix(nT.xy, rot2(gritN.xy, c2, s2) * 0.7, wrack * 0.8);
    // dried seagrass: discrete fibrous clumps (10–30 cm) stretched along the shore, sand between them,
    // dark brown with a few straw-pale blades; on the old line only bleached grey shreds remain
    vec4 fb = texture2D(tNoise, vec2(arc * 0.5, s * 3.2) + 0.4);
    float clump = smoothstep(0.25, 0.6, texture2D(tNoise, vec2(arc * 0.28, s * 0.5) + 0.21).b);
    float fibreMask = smoothstep(0.42, 0.56, fb.g * 0.6 + fb.a * 0.5);
    fibre = wrack * clump * fibreMask;
    vec3 seagrass = mix(vec3(0.075, 0.056, 0.036), vec3(0.3, 0.24, 0.15), smoothstep(0.6, 0.75, fb.r));
    alb = mix(alb, seagrass * (0.8 + 0.4 * nS.g), fibre * 0.92);
    // the matted core of the line: a narrow ribbon of dried seagrass, there in runs of a few metres (always
    // through the drifts), broken into clumps with sand between them so it never reads as a smear
    float run = smoothstep(0.44, 0.56, 0.6 * nM.g + 0.4 * nL.r + 0.35 * drift);
    float core = (1.0 - smoothstep(0.05, 0.12 + 0.18 * drift + 0.08 * nS.b, dC)) * run * (0.55 + 0.45 * fibreMask) * mix(0.6, 1.0, calm);
    core *= mix(0.2, 1.0, clump);
    alb = mix(alb, vec3(0.13, 0.105, 0.07) * (0.75 + 0.5 * fb.r), core * 0.7);
    nT.xy += (fb.rg - 0.5) * core * 0.5;
    alb = mix(alb, vec3(0.42, 0.39, 0.34), oldLine * clump * fibreMask * 0.45);
    nT.xy += (fb.rg - 0.5) * fibre * 0.8;
  }
  // shell fragments and coral crumbs: concentrated in (and just below) the wrack line, rare elsewhere
  float fragD = (0.03 + 0.02 * near + 0.3 * (1.0 - smoothstep(0.2, 1.4, abs(s - centre + 0.2))) * (0.45 + 0.55 * gaps) * clamp(0.6 + drift, 0.0, 1.3)) * smoothstep(3.5, 4.5, s);
  fragD = (fragD + 0.05 * oldLine) * mix(0.4, 1.0, calm);
  if (fine > 0.0 && fragD > 0.031) {
    vec4 fr = fragments(xz, fragD);
    alb = mix(alb, fr.rgb, fr.a * fine * (1.0 - fibre));
  }

  // ---------------------------------------------------------------- foreground band (v6e, owner 2026-11-19)
  // The calm sand at the bottom of the frame was one uniform tone. All of it low-contrast (captions sit
  // there): dried seaweed scraps strewn along the tide line and the sand a little darker and cooler toward
  // the water, where it holds more moisture.
  float pxM = max(fwidth(s), length(fwidth(xz))) + 1e-4;           // one pixel in metres (outside the branches)
  if (near > 0.0) {
    // dried seaweed: thin strands and curled scraps, 4–14 cm, on a 0.16 m grid in (along shore, up the
    // beach), densest on the tide line and thinning ±0.8 m around it; dark olive-brown to straw
    float wD = (1.0 - smoothstep(0.1, 0.85, dC)) * (0.4 + 0.6 * gaps) * clamp(0.55 + drift, 0.0, 1.2) * mix(0.55, 1.0, calm);
    if (wD > 0.02) {
      vec2 wg = vec2(arc, s) / 0.16;
      vec2 wi = floor(wg), wf = fract(wg);
      if (hash12(wi + 17.3) < 0.32 * wD) {
        vec2 wc = 0.3 + 0.4 * hash22(wi + 8.1);
        float wa = hash12(wi + 23.9) * 6.2831;
        vec2 wdl = (wf - wc) * 0.16;                                     // metres
        wdl = vec2(cos(wa) * wdl.x + sin(wa) * wdl.y, -sin(wa) * wdl.x + cos(wa) * wdl.y);
        float wl = mix(0.03, 0.08, hash12(wi + 4.4));                    // half length
        float curl = (hash12(wi + 6.6) - 0.5) * 18.0;
        wdl.y -= curl * wdl.x * wdl.x;                                   // a gentle bend
        float wpx = pxM;
        float wwid = max(0.009 + 0.012 * hash12(wi + 1.7), 0.5 * wpx);
        float strand = (1.0 - smoothstep(wwid - wpx * 0.5, wwid + wpx * 0.5, abs(wdl.y))) * (1.0 - smoothstep(wl * 0.8, wl, abs(wdl.x)));
        strand *= min(1.0, (0.015 + 0.012 * hash12(wi + 1.7)) / max(wwid, 1e-4));  // sub-pixel strands fade
        vec3 weedC = mix(vec3(0.07, 0.06, 0.035), vec3(0.24, 0.2, 0.12), hash12(wi + 12.5) * hash12(wi + 12.5));
        alb = mix(alb, weedC, strand * 0.85 * fine);
        dbgA = strand + 0.3;
        nT.xy += vec2(0.0, 0.3) * strand * fine;
      }
    }
  }
  // moisture held toward the water: a broad, lobate gradation over the lower ~5 m of beach, slightly cooler
  float moistG = 1.0 - smoothstep(0.5, 5.2, s + 1.1 * (nM.r - 0.5) + 0.5 * (nS.g - 0.5));
  alb *= mix(vec3(1.0), vec3(0.86, 0.87, 0.89), moistG * (1.0 - sat));

  // ---------------------------------------------------------------- moisture layers
  vec3 dampAlb = alb * vec3(0.6, 0.6, 0.62);
  alb = mix(alb, dampAlb, max(damp * 0.85, rockDamp * 0.7) * (1.0 - sat));
  vec2 wetNT = vec2(0.0);
  if (sat + damp > 0.0) {                     // the damp sand scan only below the damp band's top
    vec2 uvD = rot2(uvW, c1, -s1) * (1.0 / 3.1) + 0.53;
    vec3 wetA = texture2D(tWetA, uvD, lodB).rgb * uWetTint;
    wetNT = nmap(tWetN, uvD, lodB).xy;
    vec3 satAlb = mix(wetA, alb * 0.46, 0.3);
    alb = mix(alb, satAlb, sat - 0.3 * (sat - satGloss));   // (v8: the drying patches a shade lighter)
  }
  // swash mark: the hairline of fine grit the last wave left at its highest reach
  // (v11n: the last wave's mark stays until the new uprush has run over it, then this wave's appears)
  float topK = 0.92 + 0.08 * (nM.r - 0.5), topJ = 0.012 * (nF.g - 0.5), markW = aaH * 2.0 + 0.004;
  float mark = max((1.0 - smoothstep(0.0, markW, abs(h - (Lmax * topK + topJ)))) * smoothstep(0.5, 0.65, ph),
                   (1.0 - smoothstep(0.0, markW, abs(h - (LmaxP * topK + topJ)))) * (1.0 - smoothstep(0.1, 0.45, ph)))
             * (1.0 - film) * smoothstep(0.3, 0.55, nF.r);   // (v8: a broken line of grit, not a drawn contour)
  alb *= 1.0 - 0.18 * mark;
  alb *= 1.0 - 0.12 * film;
  nT.xy = mix(nT.xy, wetNT * 0.22, max(sat, damp * 0.4));
  nT.xy *= 1.0 - max(film, under * 0.7);      // the water film smooths the surface…
  // …but not into a mirror: over the grains it breaks into facets smaller than a pixel, so each render
  // pixel shows one facet (hashed per pixel like the water's glitter) and every backwash re-draws them:
  // the sun / moon glint sparkles instead of reading as a smooth bright strip
  // (v7: by night the saturated sand's steady sparkle band under the moon read as a second white strip
  // beside the water's path: there only the draining film sparkles, the saturated sand keeps a soft sheen)
  float wetG = max(film, satGloss * mix(0.5, 0.18, uNight)) * (1.0 - under * 0.8);
  if (wetG > 0.01) {
    vec2 gi = floor(gl_FragCoord.xy);
    // (v11n: re-drawn when a backwash leaves a fresh film here, not at the wrap: the film's own wave)
    float gCyc = film > 0.0 ? cycleN - 1.0 + filmNew : 0.0;
    gGlintT = (hash22(gi + gCyc * 13.7) - 0.5) * 0.36;              // glints gather near the mirror path
    gGlint = wetG;
  }

  gDry = (1.0 - max(sat, film)) * (1.0 - damp * 0.6);
  rough = mix(0.95, 0.97, wrack);
  rough = mix(rough, 0.88, berm * 0.7);
  rough = mix(rough, 0.8, damp * (1.0 - sat));
  rough = mix(rough, 0.72, rockDamp * (1.0 - sat));
  rough = mix(rough, 0.32 + 0.12 * nS.g, sat);
  rough = mix(rough, 0.82, sat - satGloss);    // the drying patches lose their gloss (matte like the damp band: a mid roughness spread the low key into a pale glow)
  rough = mix(rough, mix(0.1, 0.24, nF.g), film);
  rough = mix(rough, 0.3, under);
  gWetSpec = max(satGloss * 0.55, film * 0.85);
} else {
  // ---------------------------------------------------------------- seabed (cheap path): the true albedo
  // of the wet sea floor; the water adds absorption, scattering and caustics on top of it
  vec3 wetA = texture2D(tWetA, uvW * (1.0 / 3.1) + 0.53).rgb * uWetTint;
  alb = wetA * (0.85 + 0.35 * nM.r) * 1.35;
  float deep = 1.0 - smoothstep(-2.4, -1.0, h);
  float seagrass = smoothstep(0.52, 0.66, nM.g * 0.55 + nL.r * 0.55) * deep;
  alb = mix(alb, vec3(0.035, 0.05, 0.022) * (0.8 + 0.4 * nS.g), seagrass * 0.85);
  float rubble = smoothstep(0.55, 0.8, nS.b) * deep * (1.0 - seagrass);
  alb = mix(alb, vec3(0.42, 0.4, 0.34), rubble * 0.5);
  rough = 0.6;
  gWetSpec = 0.0;
}
diffuseColor.rgb *= alb;
#ifdef SAND_DEBUG
diffuseColor.rgb = SAND_DEBUG == 2 ? vec3(dbgA, 0.0, near) : vec3(fract(s) * 0.6, step(4.0, s) * 0.5 + step(6.0, s) * 0.5, step(8.0, s) * 0.5 + step(10.0, s) * 0.5);
#endif

// ---------------------------------------------------------------- world normal
vec3 T = normalize(vec3(1.0, 0.0, 0.0) - Ng * Ng.x);
vec3 B = cross(Ng, T);                         // = -Z on flat ground (matches +v = -z)
gNrmW = normalize(T * nT.x + B * nT.y + Ng * nT.z);
gGlintW = normalize(T * (nT.x + gGlintT.x) + B * (nT.y + gGlintT.y) + Ng * nT.z);
gRough = rough;
// the water's below-water pass looks at the bed through the water, where wet sand has no sheen: its glossy
// swash-film specular of the low sun shone up through the sea as a warm smear whose rims turned green and
// lilac under the water's tint beside the golden glitter (the water adds its own glints on top)
// (v8: and in the main view too, mostly: where the swash sheet thins to nothing at its edge the water lets
// the sand show through, and the sand's own wet sheen of a low key — the dawn moon, the golden sun — under
// the sheet read there as a hard-edged bright sliver sliding with the waterline. The water draws its own.)
gSpecK = 1.0 - mix(0.85, 1.0, uBedPass) * under;
gRough = mix(gRough, 0.95, uBedPass * under);
gWetSpec *= gSpecK;
`;

// The main camera never sees the sea floor under more than ~0.8 m of water when the water module renders
// its below-water pass (the surface is opaque there and shows the bed from that pass): skip all shading.
const UNDER_CHEAP = /* glsl */ `
#include <clipping_planes_fragment>
if (uUnderCheap > 0.5 && vWPos.y < -0.8) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
`;

// The sand's version adds, without an environment map, the wet sand's mirror of an analytic sky.
const AO = ambientChunk('vSky') + /* glsl */ `
// (v11n, BRIEF_V11 Part Q: "everything feels too well lit"; the sand's own fill only — the shared ambient chunk is untouched)
reflectedLight.indirectDiffuse *= 1.0 - 0.3 * uNight;
#if !( defined( USE_ENVMAP ) && defined( STANDARD ) )
if (gWetSpec > 0.001) {
  vec3 Vw = normalize(cameraPosition - vWPos);
  vec3 Rw = reflect(-Vw, gNrmW);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, Rw.y));
  vec3 brdf = EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness);
  float sharp = (1.0 - material.roughness) * (1.0 - material.roughness);
  reflectedLight.indirectSpecular += sky * brdf * sharp * gWetSpec * clamp(vSky, 0.0, 1.0);
}
#endif
`;

// ------------------------------------------------------------------ material factory
// A neutral 1×1 foreground decal (no relief, albedo × 1, ripples allowed) until terrain.js bakes one.
function neutralFore() {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

// createSandMaterial(...) → { material, uniforms, setFore(texture, box) }
//   setFore: the baked foreground decal (RGBA8 over box = { x0, z0, x1, z1 } metres; see terrain.js)
export function createSandMaterial({ env, sets, noiseTex, bumpTex, drifts, swashHeight = 0.24 }) {
  const u = env.uniforms;
  if (!u.uGlintGain) u.uGlintGain = { value: 1 };   // set per frame by water.js
  if (!u.uWavePrev) u.uWavePrev = { value: new THREE.Vector4(0.7, 8.2, 0, 0) };   // set per frame by water.js (v11n)
  const driftVecs = [0, 1, 2].map((i) => new THREE.Vector4(...(drifts[i] || [0, 1, 0, 0])));
  const fore0 = neutralFore();
  const uniforms = {
    uTime: u.uTime,
    uWave: u.uWave,
    uWavePrev: u.uWavePrev,
    uSkyZenith: u.uSkyZenith,
    uSkyHorizon: u.uSkyHorizon,
    ...ambientUniforms(env),
    uLodBias: u.uLodBias || { value: 0 },
    uWind: u.uWind || { value: new THREE.Vector4(0.215, 0.977, 0.32, 9) },
    tNoise: { value: noiseTex },
    tShellA: { value: sets.shell.map }, tShellN: { value: sets.shell.normalMap },
    tSandA: { value: sets.sand.map }, tSandN: { value: sets.sand.normalMap },
    tWetA: { value: sets.wet.map }, tWetN: { value: sets.wet.normalMap },
    tGritA: { value: sets.grit.map }, tGritN: { value: sets.grit.normalMap },
    uShellTint: { value: tint('shell') }, uSandTint: { value: tint('sand') },
    uWetTint: { value: tint('wet') }, uGritTint: { value: tint('grit') },
    uDrift: { value: driftVecs },
    tBump: { value: bumpTex },
    tFore: { value: fore0 },
    uForeBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uUnderCheap: { value: 0 },
    uGlintGain: u.uGlintGain,
    uBedPass: { value: 0 },
    uCalm: { value: new THREE.Vector3(1, 1, 0) },
    uSwashHeight: { value: swashHeight },
  };

  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  if (env.params && env.params.get('sanddebug')) material.defines = { SAND_DEBUG: Number(env.params.get('sanddebug')) };   // dev: s / distance view
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', UNDER_CHEAP)
      .replace('#include <lights_physical_pars_fragment>', LIGHTS_PARS)
      .replace('#include <map_fragment>', FRAG_ALBEDO)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNrmW, 0.0)).xyz);')
      .replace('#include <aomap_fragment>', AO);
  };
  material.customProgramCacheKey = () => 'cove-sand-v15';
  return {
    material, uniforms,
    setFore(tex, box) {
      uniforms.tFore.value = tex || fore0;
      if (tex && box) uniforms.uForeBox.value.set(box.x0, box.z0, 1 / (box.x1 - box.x0), 1 / (box.z1 - box.z0));
    },
    dispose() { material.dispose(); fore0.dispose(); },
  };
}
