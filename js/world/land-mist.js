// ─────────────────────────────────────────────────────────────────────────────
//  Distant mist (v7) — js/world/land-mist.js, owned by the far land (created and driven by land.js)
//
//  The owner's brief: at DAWN a low sea mist lies in a thin band above the water near the horizon and
//  wraps the feet of the headlands, with subtle fog round the distant land — depth without hiding the
//  landscape, the cove foreground clear; lighter in the other phases, never a uniform grey fog.
//
//    mistPhase(clock, out)   per-phase strengths (smooth over the clock, so the cycle never pops):
//                            band (the horizon band's opacity), sea (the mist on the land's feet), valley
//                            (land.js's valley-mist multiplier), height (its scale height multiplier), air (v9:
//                            land.js's low air on the layers' feet), fill (v9: extra air on the far shadow sides)
//    createSeaMist(THREE, { LAYERS }) → { mesh, update({ color, sun, sunDir, amount, time }), dispose() }
//        an open cylinder strip round the camera (radius 1.4 km, 0–150 m) on LAYERS.NO_REFLECT, drawn
//        after the land's composite (renderOrder −98), premultiplied, depth-tested (the cove, the palms
//        and the telescope stay in front of it) and writing no depth (post's atmosphere sees the sky /
//        sea behind it, as it does for the land). Its opacity is authored in ANGLE above the true sea
//        horizon (camera 2.62 m above the sea): a dense sheet hugging the horizon (≈ 0.3–0.5° e-fold)
//        with slow drifting wisps above it, broken along the azimuth by two octaves of noise so it never
//        reads as a flat band; coloured with the palette's per-phase mist colour, a little warmer toward
//        a low sun. Cost: one thin strip of the screen, ≈ 0.02 ms.
// ─────────────────────────────────────────────────────────────────────────────

const R = 1400;                         // m: the strip's radius (in front of B / C2, behind the cove)
const TOP = 150;                        // m: its top (≈ 6° at R: well above any mist it draws)
const DIP = 0.0485;                     // deg: the sea horizon's dip from 2.62 m (curvature + refraction)

// [clock, band, sea, valley, height, air, fill, sep, warm, lift, comp, front, airK]: golden 0.54, the blue hour 0.68 (held over its plateau to 0.875),
// dawn 0.95 (sky-palette ANCHORS). The day range (≈ 0.0–0.43) is never shown: the cycle cuts from dawn to golden
// over it. air / fill (v9): land.js's low air over the sea (the layers' feet sink into the air colour) and the
// extra air on the shadow sides of the far ridges. v9 dawn: more valley mist, lying higher between the ridges
// (the world waking, still suspended in a dream).
// v9 r2, the depth planes (land.js's structure pass): sep — luminous air in the gap above each nearer silhouette
// on the plane behind it; warm — how far that low air takes the low sun's colour (golden hour only: it is
// also gated by the sun being low in front); lift — that low air's extra luminosity; comp — value compression
// with distance (the far planes move toward the air colour: 7–11 km most); front — a little less air on the
// front plane of a far range (C2, B), so it is the darkest plane of its group (none in the blue hour); airK —
// the low air's strength × this (golden: denser, so the left range's foot over the sea is lighter and warmer).
// land.js ?landr2=0 (dev) drops all six for an A/B against round 1.
const KEYS = [
  [0.00, 0.85, 0.80, 1.30, 1.25, 0.55, 0.22, 0.58, 0.10, 0.04, 0.22, 0.14, 1.00],
  [0.30, 0.20, 0.15, 0.55, 1.00, 0.50, 0.30, 0.75, 0.50, 0.08, 0.30, 0.24, 1.20],
  [0.54, 0.14, 0.12, 0.50, 1.00, 0.60, 0.36, 0.80, 0.62, 0.10, 0.35, 0.40, 1.30],
  // (v11h cove2, the blue hour the cove now always shows: a touch more depth: a softer sea-mist band on the horizon
  // (band 0.32 → 0.48, sea 0.28 → 0.36) and more value compression / low air on the far ranges (comp 0.16 → 0.24,
  // air 0.36 → 0.42))
  // (v11n Part Q, "a strange pale flat band at the horizon between the ranges": the horizon band nearly gone (0.48 →
  // 0.1), the far ranges less flattened toward the air (comp 0.24 → 0.15) and their feet sinking into the low air instead
  // (air 0.42 → 0.55): darker silhouettes with haze toward their bases)
  [0.68, 0.10, 0.30, 0.75, 1.05, 0.55, 0.16, 0.38, 0.00, 0.08, 0.15, 0.0, 1.00],
  [0.875, 0.10, 0.30, 0.75, 1.05, 0.55, 0.16, 0.38, 0.00, 0.08, 0.15, 0.0, 1.00],
  [0.95, 1.00, 0.85, 1.35, 1.35, 0.52, 0.2, 0.45, 0.10, 0.03, 0.16, 0.14, 1.00],
  [1.00, 0.85, 0.80, 1.30, 1.25, 0.55, 0.22, 0.58, 0.10, 0.04, 0.22, 0.14, 1.00],
];
export function mistPhase(clock, out = {}) {
  const c = clock - Math.floor(clock);
  let i = 0;
  while (i < KEYS.length - 2 && c > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  let t = Math.min(1, Math.max(0, (c - a[0]) / (b[0] - a[0])));
  t = t * t * (3 - 2 * t);
  out.band = a[1] + (b[1] - a[1]) * t;
  out.sea = a[2] + (b[2] - a[2]) * t;
  out.valley = a[3] + (b[3] - a[3]) * t;
  out.height = a[4] + (b[4] - a[4]) * t;
  out.air = a[5] + (b[5] - a[5]) * t;
  out.fill = a[6] + (b[6] - a[6]) * t;
  out.sep = a[7] + (b[7] - a[7]) * t;
  out.warm = a[8] + (b[8] - a[8]) * t;
  out.lift = a[9] + (b[9] - a[9]) * t;
  out.comp = a[10] + (b[10] - a[10]) * t;
  out.front = a[11] + (b[11] - a[11]) * t;
  out.airK = a[12] + (b[12] - a[12]) * t;
  return out;
}

export function createSeaMist(THREE, { LAYERS }) {
  // azimuth −85°…+90° (any aspect's view; az 0 = −Z, + right): three's cylinder puts θ at (sin θ, cos θ)
  const D = Math.PI / 180;
  const geo = new THREE.CylinderGeometry(R, R, TOP, 120, 1, true, Math.PI - 90 * D, 175 * D);
  geo.translate(0, TOP / 2 - 4, 0);
  const uniforms = {
    uCol: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uAmt: { value: 0 }, uTime: { value: 0 }, uShape: { value: new THREE.Vector2(0.4, 1.2) },
  };
  const mat = new THREE.ShaderMaterial({
    name: 'land-sea-mist', uniforms, transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    fog: false, toneMapped: false,
    vertexShader: /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uCol, uSun, uSunDir;
uniform float uAmt, uTime;
uniform vec2 uShape;         // e-fold of the dense sheet (deg), height of the wisps (deg)
varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.07 + 5.3) + 0.2 * vnoise(p * 4.3 - 2.1); }
void main() {
  if (uAmt < 0.002) discard;
  vec3 d = normalize(vW - cameraPosition);
  float e = degrees(asin(clamp(d.y, -1.0, 1.0))) + ${DIP.toFixed(4)};   // degrees above the sea horizon
  float az = degrees(atan(d.x, -d.z));
  if (e > uShape.y * 2.2 || e < -0.3) discard;
  // the dense sheet on the water: thickest just above the horizon, fading up (and a few px below it,
  // over the far sea), broken into long banks along the horizon that drift slowly
  // (v9 fix 1: separate banks with clear gaps between them, thinnest right on the sea line, densest a
  //  little above it, and almost nothing over the water: it read as a flat pale stripe under the horizon)
  float bank = fbm(vec2(az * 0.22 + uTime * 0.0025, 0.5 + e * 0.6));
  float above = max(e - 0.12, 0.0);
  float sheet = exp(-above / (uShape.x * (0.7 + 0.6 * bank))) * smoothstep(-0.06, 0.1, e) * mix(0.55, 1.0, smoothstep(0.0, 0.12, e));
  sheet *= 0.04 + 1.0 * smoothstep(0.4, 0.72, bank);
  // wisps above it: thin, long, uneven streaks (two scales), only where the sheet is thick enough
  float w1 = fbm(vec2(az * 0.9 - uTime * 0.004, e * 5.0 + 3.0));
  float lift = exp(-abs(e - 0.45 * uShape.y) / (0.35 * uShape.y));
  float wisp = smoothstep(0.52, 0.8, w1) * lift * (0.4 + 0.6 * bank);
  float a = uAmt * clamp(0.6 * sheet + 0.32 * wisp, 0.0, 0.85);
  // lit like the low air: the palette's mist colour, warmer toward a low sun in front
  float lobe = pow(max(dot(d, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 6.0) * smoothstep(-0.12, 0.05, uSunDir.y);
  vec3 col = uCol + uSun * (0.35 * lobe);
  col *= vec3(1.05, 0.96, 1.06);              // a breath of the hour's rose / blue, never neutral grey
  gl_FragColor = vec4(col * a, a);
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'land-sea-mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = -98;
  mesh.layers.set(LAYERS.NO_REFLECT);
  return {
    mesh,
    /** camPos: the camera (the strip is centred on it); color / sun: radiance (THREE.Color); amount 0..1 */
    update({ camPos, color, sun, sunDir, amount, time, sheet = 0.4, wisp = 1.2 }) {
      if (camPos) mesh.position.set(camPos.x, 0, camPos.z);
      uniforms.uCol.value.copy(color);
      uniforms.uSun.value.copy(sun);
      if (sunDir) uniforms.uSunDir.value.copy(sunDir);
      uniforms.uAmt.value = amount;
      uniforms.uTime.value = time;
      uniforms.uShape.value.set(sheet, wisp);
      mesh.visible = amount > 0.002;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
