// The far land's heightfields (v7) — deterministic generation, pure JS (no three.js, no DOM).
//
// Used OFFLINE: tools/land_bake.py drives tools/land-bake.html, which runs generateLayer() + encodeLayer()
// for every layer of land-defs.js and saves the result as assets/land/<name>-h.png / <name>-aux.png, so the
// site only decodes two small PNGs per layer at load. Also the dev fallback: land.js runs it in module
// workers (land-worker.js) when the baked files are missing or stale, or with ?landgen=1. Everything is
// seeded: the same defs give the same bytes on every machine.
//
// Each layer is a heightfield in its own local frame, centred on its polar sector as seen from the fixed
// camera: U across the view (right), V along it (away). Shapes are authored in the camera's POLAR
// coordinates (azimuth ≈ screen x, range = distance) so the composition is designed in screen terms, then
// detailed with ridged multifractal noise, droplet hydraulic erosion, basalt terracing (Faroe: the near
// headlands, with the sea-cliff waterfalls' alcoves) or eroded volcanic massifs (the ranges behind).
//
//   generateLayer(def) → { name, type, nu, nv, cell, frame: {ox, oz, ux, uz, vx, vz, wu, wv}, hmin, hmax,
//                          heights: Float32Array(nu·nv) metres, aux: Uint8Array(nu·nv·4), ms }
//       aux: R flow (wet streaks, gullies)  G deposit (scree, fans)  B openness (1 − cavity)  A snow
//   encodeLayer(layer) → { meta, h8, a8 }   the runtime format (both RGBA8, row j = heightfield row j):
//       h8: R, G = height as 16 bits (hi, lo) over [hmin, hmax]; B = snow; A = 255
//       a8: R = flow, G = deposit, B = openness; A = 255
//   meta: { name, type, nu, nv, cell, frame, hmin, hmax, view } (what land.json stores per layer);
//       view = { az: [min, max], el: [min, max] } degrees: where the layer's land (h > 0.5 m) lies as seen
//       from CAM (elevation above the horizontal, curvature + refraction included) — land.js bounds its
//       screen rect with it
import { CAM, FALLS } from './land-defs.js';

const DEG = Math.PI / 180;

// ------------------------------------------------------------------ noise
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNoise(seed) {
  const rnd = mulberry32(seed * 9973 + 17);
  const perm = new Uint16Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = rnd() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (h, dx, dy) => gx[h] * dx + gy[h] * dy;
  function perlin(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
    const u = fade(xf), v = fade(yf);
    const x1 = g(aa, xf, yf) + u * (g(ba, xf - 1, yf) - g(aa, xf, yf));
    const x2 = g(ab, xf, yf - 1) + u * (g(bb, xf - 1, yf - 1) - g(ab, xf, yf - 1));
    return (x1 + v * (x2 - x1)) * 1.42;
  }
  function fbm(x, y, oct = 5, lac = 2.03, gain = 0.5) {
    let s = 0, a = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * perlin(x, y); n += a; a *= gain; x = x * lac + 13.7; y = y * lac - 7.1; }
    return s / n;
  }
  // Musgrave's ridged multifractal, 0..~1
  function ridged(x, y, oct = 6, lac = 2.1, gain = 2.0, offset = 1.0) {
    let sum = 0, freq = 1, w = 1, amp = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      let s = offset - Math.abs(perlin(x * freq, y * freq));
      s *= s; s *= w;
      w = Math.min(1, Math.max(0, s * gain));
      sum += s * amp; norm += amp;
      freq *= lac; amp *= 0.5;
      x += 5.3; y -= 2.9;
    }
    return sum / norm;
  }
  return { perlin, fbm, ridged };
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// piecewise-smooth interpolation through [x, y] control points (x ascending)
function curve(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x <= b[0]) { const t = (x - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t)); }
  }
  return pts[pts.length - 1][1];
}

// ------------------------------------------------------------------ frames
/** Camera-polar coordinates of a world point: [azimuth°, horizontal range m]. */
export function polar(x, z) {
  const dx = x - CAM[0], dz = z - CAM[2];
  return [Math.atan2(dx, -dz) / DEG, Math.hypot(dx, dz)];
}
/** The layer's local frame: the bounding box of its polar sector in (U across, V away), padded 4 cells. */
export function makeFrame(def) {
  const az0 = (def.az[0] + def.az[1]) / 2 * DEG;
  const vx = Math.sin(az0), vz = -Math.cos(az0);   // away from the camera
  const ux = Math.cos(az0), uz = Math.sin(az0);    // to the right
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i <= 16; i++) {
    const a = lerp(def.az[0], def.az[1], i / 16) * DEG;
    for (const r of [def.r[0], def.r[1]]) {
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const u = x * ux + z * uz, v = x * vx + z * vz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
  }
  const pad = def.cell * 4;
  u0 -= pad; u1 += pad; v0 -= pad; v1 += pad;
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const ox = CAM[0] + cu * ux + cv * vx, oz = CAM[2] + cu * uz + cv * vz;
  const nu = Math.ceil((u1 - u0) / def.cell), nv = Math.ceil((v1 - v0) / def.cell);
  return { ox, oz, ux, uz, vx, vz, wu: nu * def.cell, wv: nv * def.cell, nu, nv };
}

// ------------------------------------------------------------------ Faroe
// A flood-basalt island / headland: a sea cliff along `coast` (az → range), a tilted green top (`top`:
// az → cliff-top height) that keeps rising inland, stepped basalt (hamar faces + rók grass ledges — see
// terrace()), gjógv clefts notched into the cliff, a boulder apron and skerries at the foot; `faceWander`
// (m) lets the buttresses wander with height, `skerries` (generateLayer) adds authored rocks off a point.
// A sea-cliff waterfall (land-defs.js FALLS with an `alcove`) sits in a recess: around it the coast steps
// back by `alcove` m and the face turns sheer, and the plateau is notched down to the fall's lip (`top`)
// in a channel a few widths wide, so the water leaves a real lip and drops down a real wall.
const fallCache = new Map();
function fallsOf(def) {
  if (!fallCache.has(def.name)) fallCache.set(def.name, FALLS.filter((f) => f.layer === def.name && f.alcove));
  return fallCache.get(def.name);
}
function alcoveAt(def, az, r) {
  const fx = { rec: 0, m: 0, ch: 0, top: 0 };
  for (const f of fallsOf(def)) {
    const a = Math.abs((az - f.az) * DEG * r);
    const k = 1 - sstep(0.5, 1, a / (f.halfWidth * 5 + 30));
    fx.rec = Math.max(fx.rec, f.alcove * k);
    fx.m = Math.max(fx.m, k);
    const c = 1 - sstep(1.5, 3, a / f.halfWidth);
    if (c > fx.ch) { fx.ch = c; fx.top = f.top; }
  }
  return fx;
}
function faroeHeight(def, N, az, r) {
  const jag = (a) => 18 * N.fbm(a * 0.35, 3.1, 3) + (def.coastJag || 10) * N.fbm(a * 2.2, 8.7, 3);
  const fx = alcoveAt(def, az, r);
  const rc = curve(def.coast, az) + jag(az) + fx.rec;
  const h0 = faroeAt(def, N, az, r, rc, fx);
  if (!def.faceWander || h0 <= 2) return h0;
  // the buttresses and recesses of the face wander, split and die out with height (one more evaluation
  // with the coastline shifted by noise in (azimuth, height)): a coastline extruded straight up drew
  // every buttress as a ruler-straight column from the sea to the crest ("stretched drapes", v6b review)
  const w = def.faceWander * (N.perlin(az * 2.9 + 3.3, h0 / 26 + 1.7) + 0.5 * N.perlin(az * 7.3 - 1.1, h0 / 11 + 4.2)) * (1 - 0.8 * fx.m);
  return faroeAt(def, N, az, r, rc + w, fx);
}
function faroeAt(def, N, az, r, rc, fx) {
  // perpendicular distance to the coast (the coast is drawn obliquely in polar coordinates)
  const g = (curve(def.coast, az + 0.25) - curve(def.coast, az - 0.25)) / 0.5 / (r * DEG);
  let dIn = (r - rc) / Math.sqrt(1 + g * g);
  if (def.depth) {                        // an island: the back coast
    const rb = rc + curve(def.depth, az);
    dIn = Math.min(dIn, (rb - r) * 0.7);
  }
  const top = curve(def.top, az);
  const inl = Math.max(0, dIn);
  // the plateau: keeps rising inland, broad swells and low knolls
  let plat = top * (1 + (def.inland || 0.3) * sstep(0, 600, inl)) * (1 + 0.1 * N.fbm(az * 0.4 + 2, inl * 0.002, 4));
  plat += (def.knolls ?? 0.12) * top * N.ridged(az * 0.9 + 4.1, inl * 0.006, 4) * sstep(60, 300, inl);
  for (const [saz, sdIn, sh, srad] of def.summits || []) {   // rounded grassy summits
    const dd = Math.hypot((az - saz) * DEG * r, inl - sdIn) / srad;
    plat += sh * Math.pow(Math.max(0, 1 - dd), 1.6);
  }
  if (fx.ch > 0) plat = lerp(plat, Math.min(plat, fx.top + 0.06 * inl), fx.ch);   // a waterfall's lip and stream
  // gjógv: narrow clefts cutting the face (and the gullies above them)
  const cleft = Math.pow(Math.abs(N.perlin(az * (def.cleftFreq || 1.6) + 0.5, 1.7)), 0.6);
  const cut = (1 - sstep(0.0, 0.16, cleft)) * (1 - sstep(80, 300, inl));
  // the face: a sheer wave-cut cliff at the sea, then the stepped slope at ~`faceSlope` (1.3 ≈ 52°),
  // buttresses and recesses along the coast
  const base = (def.seaCliff || 18) * (0.6 + 0.8 * Math.abs(N.perlin(az * 2.3, 5.5))) * (1 + 1.5 * fx.m);
  const k = (def.faceSlope || 1.3) * (0.55 + 1.1 * sstep(-0.5, 0.6, N.fbm(az * 1.1, 1.1, 3))) * (1 + 2.0 * fx.m);
  let hh = Math.min(plat, base * sstep(-1.5, 2.5, dIn) + Math.max(0, dIn - 2) * k);
  hh *= 1 - (def.cleft ?? 0.5) * cut * sstep(0, 40, dIn);
  const apron = Math.max(0, 1 - Math.abs(dIn + 5) / 12) * 6 * Math.max(0, N.perlin(az * 5, 2.2));
  hh = Math.max(hh, apron);
  if (dIn < 0) hh = Math.max(hh, -1.5 + dIn * 0.25 + 2 * N.fbm(az * 4, r * 0.01, 3));   // the shelf under water
  const sk = N.ridged(az * 3.3, r * 0.012, 3);                                          // skerries off the cliff
  if (dIn < 0 && dIn > -70) hh = Math.max(hh, (sk - 0.84) * 50 * sstep(-70, -10, dIn));
  return hh;
}

// Stacked lava flows: each flow 8–26 m thick (one shared sequence, scaled per layer), so the ledges never
// read as a regular grid — the Faroes' staircase of hamar (sheer face) and rók (grassy ledge).
const FLOWS = (() => { const r = mulberry32(4242), out = [0]; let h = 0; while (h < 1400) { h += 8 + 18 * r() * r() + 4 * r(); out.push(h); } return out; })();
function terrace(h, T, strength) {
  if (h <= 2 || strength <= 0) return h;
  const sc = T / 14;
  const hh = h / sc;
  let k = 0; while (FLOWS[k + 1] < hh) k++;
  const a = FLOWS[k], b = FLOWS[k + 1];
  const fr = (hh - a) / (b - a);
  const g = sstep(0.45, 0.95, fr) * 0.9 + fr * 0.1;
  return lerp(h, (a + g * (b - a)) * sc, strength);
}

// ------------------------------------------------------------------ volcanic (v7)
// Weathered tropical volcanic islands (Kaua'i, Mo'orea, Madeira): overlapping MASSIFS rather than horns.
// Each massif is a bell (rounded summit, steep middle, concave foothill toes) blended toward a cone by
// `cone`, on a lobed footprint (spurs and bays), with its crest raised and notched along the ridge by
// `crest` so neighbouring summits never repeat; `cliff` steepens its seaward face. Massifs merge with a
// smooth max (one massif, no row of cones); `cuts` bite saddles and valley heads from the crest. Ridged
// noise then roughens the flanks into knife-edged spurs (gentle at the crest: no spikes on the skyline),
// `flute` cuts the vertical grooves of a pali face, `seaCliff` raises a wave-cut cliff where the land meets
// the sea, and the droplet erosion (generateLayer) deepens the gullies.
function smax(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; }
function volcanicHeight(def, N, az, r, x, z) {
  let env = 0, rel = 1;
  const MS = def.massifs;
  for (let i = 0; i < MS.length; i++) {
    const [maz, mr, mh, ra, rd, ch = {}] = MS[i];
    const dx = (az - maz) * DEG * mr, dz = r - mr;
    const sd = (ch.seed || i + 1) * 7.31;
    const front = dz < 0 ? 1 - 0.45 * (ch.cliff || 0) : 1.15;
    const q0 = Math.hypot(dx / ra, dz / (rd * front));
    if (q0 > 1.6) continue;
    const q = q0 * (1 + 0.22 * N.fbm(dx / ra * 0.9 + sd, dz / rd * 0.9 - sd, 3));   // lobed: spurs and bays
    if (q >= 1) continue;
    const bell = 1 - sstep(ch.flat || 0, 1, q);                      // flat: a broad summit plateau
    const cone = Math.pow(1 - q, 1.6);
    let f = lerp(bell, cone, ch.cone ?? 0.25);
    f *= 1 + (ch.crest ?? 0.25) * N.fbm(dx / (ra * 0.55) + sd, dz / (rd * 0.8) + 1.7, 3) * sstep(0.15, 0.7, f);
    const h = mh * f;
    if (h > env) rel = mh;
    env = smax(env, h, def.blend || 50);
  }
  for (const [caz, cr, cra, crd, cdep] of def.cuts || []) {
    const dx = (az - caz) * DEG * cr, dz = r - cr;
    const q = Math.hypot(dx / cra, dz / crd);
    if (q < 1) env = Math.max(0, env - cdep * Math.pow(1 - q * q, 2) * sstep(0, cdep * 2, env));
  }
  const kx = 1 / (def.cell * 60);
  const wx = x + 220 * N.fbm(x * 0.0008, z * 0.0008, 3), wz = z + 220 * N.fbm(x * 0.0008 + 9, z * 0.0008, 3);
  const rid = N.ridged(wx * kx * 0.5, wz * kx * 0.5, 5, 2.1, 2.2);
  const hi = sstep(0.55, 0.95, env / (rel + 1));
  const rough = (def.rough ?? 0.32) * (1 - 0.55 * hi);              // calmer near the summits
  let hn = env * (1 - rough * 0.5 + rough * rid);
  // knife-edged spurs on the flanks (fine ridged noise), faded out on the crest
  hn += (def.serr || 25) * (N.ridged(wx * 0.008, wz * 0.008, 4, 2.2, 2.4) - 0.45) * sstep(0, 120, env) * (1 - 0.6 * hi);
  hn += 18 * N.fbm(x * 0.004, z * 0.004, 4) * sstep(0, 80, env);
  // pali fluting: vertical grooves down the steep faces, stretched along the height so they run down the
  // fall line of the camera-facing flanks; not on the crest itself
  if (def.flute) {
    const across = az * DEG * r;
    const q = N.perlin(across * (def.fluteFreq || 0.012) + 0.6 * N.perlin(x * 0.003, z * 0.003), hn * 0.0035 + 7.7);
    hn -= def.flute * Math.pow(1 - Math.abs(q), 3) * sstep(60, 260, hn) * (1 - 0.7 * hi);
  }
  let h = hn - (def.base || 20);
  // a wave-cut sea cliff where the land meets the sea (its height varies along the coast)
  if (def.seaCliff && h > 0) {
    const c = def.seaCliff * (0.4 + 1.1 * Math.abs(N.perlin(az * 1.7 + 2.0, 4.4)));
    h += c * sstep(0, 5, h);
  }
  if (h < 0) h = Math.max(h * 1.5, -40);
  return h;
}

// ------------------------------------------------------------------ erosion (droplets; S. Lague's formulation)
function erode(H, nu, nv, cell, opts, rnd, flow, depo) {
  const P = Object.assign({ inertia: 0.06, capacity: 4, minSlope: 0.01, erodeS: 0.35, depositS: 0.25,
    evaporate: 0.025, gravity: 4, maxSteps: 52, radius: 2, density: 0.5 }, opts);
  const scale = 1 / cell;                 // texel units: resolution-independent parameters
  for (let i = 0; i < H.length; i++) H[i] *= scale;
  const R = P.radius, bi = [], bw = [];
  let wsum = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x, y); if (d > R) continue;
    bi.push([x, y]); const w = 1 - d / R; bw.push(w); wsum += w;
  }
  for (let i = 0; i < bw.length; i++) bw[i] /= wsum;
  const out = [0, 0, 0];
  function grad(px, py) {
    const x = Math.floor(px), y = Math.floor(py), u = px - x, v = py - y;
    const i = y * nu + x;
    const a = H[i], b = H[i + 1], c = H[i + nu], d = H[i + nu + 1];
    out[0] = (b - a) * (1 - v) + (d - c) * v; out[1] = (c - a) * (1 - u) + (d - b) * u;
    out[2] = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
    return out;
  }
  const drops = Math.floor(nu * nv * P.density);
  for (let n = 0; n < drops; n++) {
    let px = 1 + rnd() * (nu - 3), py = 1 + rnd() * (nv - 3);
    if (H[Math.floor(py) * nu + Math.floor(px)] <= 0) continue;   // rain on land only
    let dx = 0, dy = 0, speed = 1, water = 1, sed = 0;
    for (let s = 0; s < P.maxSteps; s++) {
      const nx = Math.floor(px), ny = Math.floor(py);
      const off = ny * nu + nx, cu = px - nx, cv = py - ny;
      const g = grad(px, py);
      const g0 = g[0], g1 = g[1], h0 = g[2];
      dx = dx * P.inertia - g0 * (1 - P.inertia);
      dy = dy * P.inertia - g1 * (1 - P.inertia);
      const len = Math.hypot(dx, dy);
      if (len < 1e-9) break;
      dx /= len; dy /= len;
      px += dx; py += dy;
      if (px < 1 || py < 1 || px >= nu - 2 || py >= nv - 2) break;
      flow[off] += water;
      const nh = grad(px, py)[2];
      const dh = nh - h0;
      if (nh < -0.2) {                    // reached the sea: drop the load at the shore
        const amt = sed * 0.5; H[off] += amt * (1 - cu) * (1 - cv); depo[off] += amt; break;
      }
      const cap = Math.max(-dh, P.minSlope) * speed * water * P.capacity;
      if (sed > cap || dh > 0) {
        const amt = dh > 0 ? Math.min(dh, sed) : (sed - cap) * P.depositS;
        sed -= amt;
        H[off] += amt * (1 - cu) * (1 - cv); H[off + 1] += amt * cu * (1 - cv);
        H[off + nu] += amt * (1 - cu) * cv; H[off + nu + 1] += amt * cu * cv;
        depo[off] += amt;
      } else {
        const amt = Math.min((cap - sed) * P.erodeS, -dh);
        for (let k = 0; k < bi.length; k++) {
          const xx = nx + bi[k][0], yy = ny + bi[k][1];
          if (xx < 0 || yy < 0 || xx >= nu || yy >= nv) continue;
          const j = yy * nu + xx, w = amt * bw[k];
          H[j] -= H[j] < w ? H[j] : w;
        }
        sed += amt;
      }
      speed = Math.sqrt(Math.max(0, speed * speed + dh * P.gravity));
      water *= 1 - P.evaporate;
    }
  }
  for (let i = 0; i < H.length; i++) H[i] /= scale;
}

function boxBlur(src, nu, nv, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < nv; y++) {
    let acc = 0; const row = y * nu;
    for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, nu - 1)];
    for (let x = 0; x < nu; x++) {
      tmp[row + x] = acc / (2 * r + 1);
      acc += src[row + Math.min(nu - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < nu; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, nv - 1) * nu + x];
    for (let y = 0; y < nv; y++) {
      out[y * nu + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(nv - 1, y + r + 1) * nu + x] - tmp[Math.max(0, y - r) * nu + x];
    }
  }
  return out;
}

// ------------------------------------------------------------------ main
export function generateLayer(def) {
  const t0 = Date.now();
  const F = makeFrame(def);
  const { nu, nv } = F, cell = def.cell;
  const N = makeNoise(def.seed);
  const H = new Float32Array(nu * nv), fade = new Float32Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u = (i + 0.5) * cell - F.wu / 2, v = (j + 0.5) * cell - F.wv / 2;
    const x = F.ox + u * F.ux + v * F.vx, z = F.oz + u * F.uz + v * F.vz;
    const [az, r] = polar(x, z);
    let h = def.type === 'faroe' ? faroeHeight(def, N, az, r) : volcanicHeight(def, N, az, r, x, z);
    // outside the authored azimuth / range the land sinks into the sea (no hard box edges)
    const fadeA = sstep(def.az[0], def.az[0] + 1.2, az) * (1 - sstep(def.az[1] - 1.2, def.az[1], az));
    const fadeR = sstep(def.r[0], def.r[0] + 60, r) * (1 - sstep(def.r[1] - 120, def.r[1], r));
    h = h > 0 ? h * fadeA * fadeR - 30 * (1 - fadeA * fadeR) : h;
    H[j * nu + i] = h;
    fade[j * nu + i] = fadeA * fadeR;
  }
  const flow = new Float32Array(nu * nv), depo = new Float32Array(nu * nv);
  if (def.erosion) erode(H, nu, nv, cell, def.erosion, mulberry32(def.seed * 31 + 7), flow, depo);
  if (def.terrace) {
    const T = def.terrace;
    for (let k = 0; k < H.length; k++) {
      const i = k % nu, j = (k / nu) | 0;
      const dip = (i * cell) * (T.dip || 0);      // the flows dip gently across the view
      const wob = 3 * N.perlin(i * cell * 0.004, j * cell * 0.004);
      const st = T.strength * sstep(-0.35, 0.25, N.fbm(i * cell * 0.0035 + 3, j * cell * 0.0035, 3));   // sheer in places
      H[k] = terrace(H[k] + dip + wob, T.h, st) - dip - wob;
    }
  }
  // outside the authored sector nothing may stand above the sea (erosion's shore deposits left 0.5 m
  // slivers at the box corners — one would draw a line on the open horizon)
  for (let k = 0; k < H.length; k++) if (fade[k] < 1) H[k] = Math.min(H[k], lerp(-2, Math.max(H[k], -2), fade[k]));
  // authored skerries (def.skerries: [az°, range m, height m, radius m]): low, rounded, wave-washed rocks
  // off a point — placed after the sector clamp, so they may sit just past the faded tip
  if (def.skerries) {
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u = (i + 0.5) * cell - F.wu / 2, v = (j + 0.5) * cell - F.wv / 2;
      const x = F.ox + u * F.ux + v * F.vx, z = F.oz + u * F.uz + v * F.vz;
      const [az, r] = polar(x, z);
      for (const [saz, sr, sh, srad] of def.skerries) {
        const d = Math.hypot((az - saz) * DEG * sr, (r - sr) * 1.3) / srad;
        if (d >= 1) continue;
        const k = j * nu + i;
        const rock = sh * Math.pow(1 - d * d, 0.7) * (0.75 + 0.5 * N.fbm(x * 0.12, z * 0.12, 3));
        H[k] = Math.max(H[k], rock);
      }
    }
  }
  // ---- aux maps
  let hmin = Infinity, hmax = -Infinity;
  for (let k = 0; k < H.length; k++) { hmin = Math.min(hmin, H[k]); hmax = Math.max(hmax, H[k]); }
  const lf = new Float32Array(nu * nv);
  for (let k = 0; k < lf.length; k++) lf[k] = Math.log(1 + flow[k]);
  const lfs = boxBlur(lf, nu, nv, 1);
  let fmax = 0; for (let k = 0; k < lfs.length; k++) fmax = Math.max(fmax, lfs[k]);
  const dps = boxBlur(depo, nu, nv, 2);
  const pos = Array.from(dps).filter((x) => x > 0).sort((a, b) => a - b);
  const dmax = pos.length ? pos[Math.floor(pos.length * 0.97)] : 1;
  const b1 = boxBlur(H, nu, nv, Math.max(2, Math.round(24 / cell))), b2 = boxBlur(H, nu, nv, Math.max(4, Math.round(90 / cell)));
  const aux = new Uint8Array(nu * nv * 4);
  for (let k = 0; k < H.length; k++) {
    const h = H[k];
    const fl = clamp((lfs[k] / (fmax || 1) - 0.35) / 0.65);
    const dp = clamp(dps[k] / (dmax || 1));
    const cav = (b1[k] - h) / 30 + (b2[k] - h) / 120;          // + in hollows, − on ridges
    const open = clamp(0.78 - cav * 0.9, 0.15, 1);
    let snow = 0;
    if (def.snow) {
      const i = k % nu, j = (k / nu) | 0;
      const cavS = (b1[k] - h) / 30;
      // late-lying snow: high couloirs (flow lines) and cirque hollows, patchy
      const where = Math.max(sstep(0.15, 0.5, fl), sstep(0.01, 0.08, cavS));
      snow = clamp(1.6 * sstep(def.snow.h0, 1, h / def.snow.hFull) * where * sstep(0.3, 0.6, N.fbm(i * 0.03, j * 0.03, 3) * 0.5 + 0.5));
    }
    aux[k * 4] = Math.round(fl * 255);
    aux[k * 4 + 1] = Math.round(dp * 255);
    aux[k * 4 + 2] = Math.round(open * 255);
    aux[k * 4 + 3] = Math.round(snow * 255);
  }
  return {
    name: def.name, type: def.type, nu, nv, cell,
    frame: { ox: F.ox, oz: F.oz, ux: F.ux, uz: F.uz, vx: F.vx, vz: F.vz, wu: F.wu, wv: F.wv },
    hmin, hmax, heights: H, aux, ms: Date.now() - t0,
  };
}

/** The runtime format (see the header): heights as 16 bits over [hmin, hmax] (≤ 2 cm steps), aux 8 bits. */
export function encodeLayer(L) {
  const n = L.nu * L.nv;
  const hmin = Math.floor(L.hmin), hmax = Math.ceil(L.hmax) + 1;
  const k = 65535 / (hmax - hmin);
  const h8 = new Uint8Array(n * 4), a8 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const q = Math.max(0, Math.min(65535, Math.round((L.heights[i] - hmin) * k)));
    h8[i * 4] = q >> 8; h8[i * 4 + 1] = q & 255; h8[i * 4 + 2] = L.aux[i * 4 + 3]; h8[i * 4 + 3] = 255;
    a8[i * 4] = L.aux[i * 4]; a8[i * 4 + 1] = L.aux[i * 4 + 1]; a8[i * 4 + 2] = L.aux[i * 4 + 2]; a8[i * 4 + 3] = 255;
  }
  // the layer's angular extent from the camera
  const F = L.frame, RE = 6.371e6 / 0.87;
  let az0 = Infinity, az1 = -Infinity, el0 = Infinity, el1 = -Infinity;
  for (let j = 0; j < L.nv; j++) for (let i = 0; i < L.nu; i++) {
    const h = L.heights[j * L.nu + i];
    if (h <= 0.5) continue;
    const u = (i + 0.5) * L.cell - F.wu / 2, v = (j + 0.5) * L.cell - F.wv / 2;
    const [az, r] = polar(F.ox + u * F.ux + v * F.vx, F.oz + u * F.uz + v * F.vz);
    const el = Math.atan2(h - CAM[1] - (r * r) / (2 * RE), r) / DEG;
    az0 = Math.min(az0, az); az1 = Math.max(az1, az); el0 = Math.min(el0, el); el1 = Math.max(el1, el);
  }
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const view = { az: [r3(az0), r3(az1)], el: [r3(el0), r3(el1)] };
  const meta = { name: L.name, type: L.type, nu: L.nu, nv: L.nv, cell: L.cell, frame: L.frame, hmin, hmax, view };
  return { meta, h8, a8 };
}
