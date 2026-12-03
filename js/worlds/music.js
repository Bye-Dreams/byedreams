// ─────────────────────────────────────────────────────────────────────────────
//  The Music world — js/worlds/music.js (2026-12-03, owner's Music brief; contract: js/worlds/worlds.js header).
//  A rooftop balcony in an East Asian town as golden hour turns to blue: laundry on the lines, a metal drying
//  rack, tiles underfoot, potted plants along the breeze-block parapet, an open concrete stair climbing the left wall
//  to the roof, the town of old tiled houses and newer concrete blocks falling away to an open horizon. A low table with a record player on it is the room's one
//  instrument: js/ui/sections/music.js draws the listening interface over this world and drives it through
//  env.musicRoom (below).
//
//  2.5D, like the shore (js/world/shore/): the frame is an offline Cycles render (tools/music_blender.py: Poly Haven
//  models, textures and sky, CC0, credited in assets/CREDITS.md) in layers (assets/music/<view>/, tools/
//  music_layers.py), composited live by ONE full-screen pass: the sky's clouds drifting, a few birds crossing,
//  the laundry stirring in the shared wind (its flex: 0 on the line, 1 at the hem), dust catching the low sun,
//  and the record turning while music plays. Listening, the room steps back behind the record: a slight lean
//  toward the turntable, the place going soft (a defocus) and a little dimmer, so the record the interface lifts
//  off the turntable (js/ui/sections/music.js) stands in front of it. Two viewpoints: 'main' (along the balcony) and 'stairs' (from the top of
//  the stair, out over the town): cross-dissolved, the second loaded on first use.
//
//  env.musicRoom = {
//    setListening(on)          the lean in and the room going soft behind the record (eased ~1.7 s), and back
//    setPlaying(on)            the record spins up / runs down
//    setView('main'|'stairs') → Promise (resolves when the new view has come in)
//    view, listening (0..1), screenOf(id) → { x, y, hw, hh } CSS px ('turntable' | 'stairs'), null if not seen
//  }
//  Events emitted: music:layout (the hotspots moved: resize, the push in, a view change).
// ─────────────────────────────────────────────────────────────────────────────
import { WIND_FIELD_GLSL, setGustPulse } from '../lib/wind-field.js';

const DIR = 'assets/music/';
const FILES = { bg: 'bg.webp', fg: 'fg.webp', mask: 'mask.webp', sky: 'sky.webp' };
const FRAME_AR = 16 / 9;
// listening: a slight lean toward the record (zoom, and the record drawn this share of the way to the centre), the
// place defocused (mip bias) and dimmed behind the interface's record
const LISTEN = { zoom: 1.07, toward: 0.3, blur: 2.6, dim: 0.3, ms: 1700 };
const VIEW_MS = 1500;
const RPM = 33.333;
const GUST = { k: 1.0, speed: 4.6, from: 6 };

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uBg, uFg, uMask, uSky;
uniform float uAsp;        // (window aspect) / (16:9)
uniform float uOver;       // the plates' overscan
uniform vec4 uPush;        // the push: centre (frame), target (fitted frame coords)
uniform float uZoom, uTime, uMotion, uAlpha, uSpin, uHasRec, uListen, uDefocus, uDim;
uniform vec2 uPtr;         // the pointer's slow parallax (frame units)
uniform vec4 uRec;         // the record: centre (frame), label radius (share of the record), 0
uniform vec4 uRecA;        // the record's disc axes in the frame: ex (x, y), ey (x, y) (frame units, radius 1)
uniform vec2 uSun;         // the sun's frame position (where its light comes from: the dust lights toward it)
uniform vec2 uPx;
varying vec2 vUv;

${WIND_FIELD_GLSL}

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), w.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), w.x), w.y);
}
float fbm(vec2 p) {
  const mat2 R = mat2(0.8, -0.6, 0.6, 0.8);
  float a = 0.0, k = 0.5;
  for (int i = 0; i < 4; i++) { a += k * vnoise(p); p = R * p * 2.03 + 3.1; k *= 0.5; }
  return a;
}
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec2 plate(vec2 f) { return 0.5 + (f - 0.5) / uOver; }
// the plate, out of focus by b (a mip bias and four taps around it; sharp at 0)
vec4 soft(sampler2D t, vec2 uv, float b) {
  vec4 c = texture2D(t, uv, b);
  if (b > 0.02) {
    vec2 o = uPx * exp2(b) * 0.7;
    c = (c * 2.0 + texture2D(t, uv + vec2(o.x, o.y * 0.6), b) + texture2D(t, uv + vec2(-o.x, o.y), b)
        + texture2D(t, uv + vec2(o.x * 0.6, -o.y), b) + texture2D(t, uv - vec2(o.x, o.y * 0.6), b)) / 6.0;
  }
  return c;
}

// a bird far off: two wing strokes, a slow beat (p: frame point; c: the bird; s: its size; ph: the beat)
float bird(vec2 p, vec2 c, float s, float ph) {
  vec2 d = (p - c) / s;
  float up = 0.55 * sin(ph);
  d.x = abs(d.x);
  // a wing: from the body out and a little back, its tip lifted or lowered with the beat
  vec2 a = vec2(0.0, 0.0), b = vec2(1.0, -up);
  vec2 pa = d - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  float dist = length(pa - ba * h);
  float th = 0.16 * (1.0 - 0.6 * h);
  return 1.0 - smoothstep(th, th + 0.12, dist);
}

void main() {
  float T = uTime, mv = uMotion;
  vec2 s = vec2(vUv.x, 1.0 - vUv.y);            // the window, top-down
  vec2 fs = uAsp > 1.0 ? vec2(s.x, 0.5 + (s.y - 0.5) / uAsp) : vec2(0.5 + (s.x - 0.5) * uAsp, s.y);
  vec2 f = uPush.xy + (fs - uPush.zw) / uZoom + uPtr;
  vec2 uv = plate(f);

  // ---- the sky: the render's own, its clouds drifting a little (a slow sway, never a seam), then thin high cloud
  vec2 su = uv + vec2(0.012 * sin(T * 0.0105) + 0.004 * sin(T * 0.031 + 1.0), 0.0) * mv;
  vec3 col = toLin(texture2D(uSky, su).rgb);
  float lumSky = dot(col, vec3(0.3, 0.55, 0.15));
  {
    vec2 q = vec2(f.x * 2.6 + T * 0.0035 * mv, f.y * 13.0);
    float c = fbm(q + vec2(0.0, 0.3 * fbm(q * 0.5 + 9.0)));
    float band = smoothstep(0.05, 0.22, f.y) * smoothstep(0.62, 0.36, f.y);
    float cl = smoothstep(0.52, 0.78, c) * band * 0.42;
    // lit from below by the low sun (gold toward it, lilac away), its shaded top a cool grey
    float toward = smoothstep(0.9, 0.0, distance(f.x, uSun.x));
    vec3 lit = mix(vec3(0.62, 0.42, 0.46), vec3(1.0, 0.66, 0.4), toward) * (0.55 + 0.6 * lumSky);
    vec3 shade = col * vec3(0.92, 0.9, 1.0) * 0.86;
    col = mix(col, mix(shade, lit, smoothstep(0.55, 0.85, c)), cl);
  }
  // ---- birds: three, crossing far off, now and then (each on its own long loop)
  if (mv > 0.0) {
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float period = 46.0 + 17.0 * fk;
      float ph = fract((T + 13.0 * fk) / period);
      float on = step(ph, 0.55);                                  // in view for about half its loop
      float x = mix(-0.1, 1.1, ph / 0.55);
      float y = 0.16 + 0.07 * fk + 0.012 * sin(T * 0.37 + fk * 2.0) + 0.05 * (ph / 0.55) * (fk - 1.0);
      float b = bird(f, vec2(x, y), 0.0042 + 0.0012 * fk, T * (7.5 + fk * 1.3) + fk) * on;
      // a second, a little behind and below
      b = max(b, bird(f, vec2(x - 0.018, y + 0.009), 0.0036, T * 8.1 + 1.7 + fk) * on * step(0.5, fk));
      col = mix(col, vec3(0.05, 0.045, 0.06), b * 0.75);
    }
  }

  // ---- the place (sky cut out), the record turning on it
  vec4 bg = soft(uBg, uv, uDefocus);
  if (uHasRec > 0.5) {
    vec2 dd = f - uRec.xy;
    float det = uRecA.x * uRecA.w - uRecA.z * uRecA.y;
    vec2 d = vec2(uRecA.w * dd.x - uRecA.z * dd.y, -uRecA.y * dd.x + uRecA.x * dd.y) / det;    // → the disc (radius 1)
    float r = length(d);
    if (r < uRec.z + 0.03) {
      float a = -uSpin;
      vec2 dr = mat2(cos(a), sin(a), -sin(a), cos(a)) * d;
      vec2 fr = uRec.xy + uRecA.xy * dr.x + uRecA.zw * dr.y;
      vec4 lab = soft(uBg, plate(fr), uDefocus);
      bg = mix(bg, lab, 1.0 - smoothstep(uRec.z - 0.02, uRec.z + 0.03, r));
    }
  }
  col = mix(col, toLin(bg.rgb), bg.a);

  // ---- the laundry in the wind (its flex: 0 at the line .. 1 at the hem)
  vec2 fuv = uv;
  if (mv > 0.0) {
    vec2 xd = vec2((f.x - 0.5) * 7.0, 4.0);
    float w = windStrength(xd, T);
    vec2 wd = windDir(T);
    float flut = vnoise(vec2(uv.x * 60.0, uv.y * 12.0) + T * 1.3) - 0.5;
    float sway = (0.3 + 0.7 * w) * (0.7 + 0.5 * sin(T * 0.9 + uv.x * 14.0 + flut * 1.6)) + 0.4 * flut;
    vec2 back = vec2(wd.x * 0.0042, 0.0007 * sin(T * 1.7 + uv.x * 30.0)) * sway;
    float fx = texture2D(uMask, uv - back).r;
    fuv = uv - back * pow(fx, 1.25);
  }
  vec4 fg = soft(uFg, fuv, uDefocus);
  col = mix(col, toLin(fg.rgb), fg.a);

  // ---- dust in the low light: a few motes drifting where the light is warm
  if (mv > 0.0) {
    vec2 g = s * vec2(uAsp > 1.0 ? 1.0 : 1.0 / max(uAsp, 0.1), 1.0) * 22.0;
    vec2 drift = vec2(T * 0.11, -T * 0.05) + vec2(0.4 * sin(T * 0.13), 0.3 * cos(T * 0.17));
    vec2 gp = g + drift;
    vec2 id = floor(gp), fr2 = fract(gp) - 0.5;
    float h = hash12(id);
    vec2 o = vec2(hash12(id + 3.1), hash12(id + 7.7)) - 0.5;
    float m = smoothstep(0.06, 0.0, length(fr2 - o * 0.7)) * step(0.82, h);
    float tw = 0.5 + 0.5 * sin(T * (0.6 + h * 1.4) + h * 40.0);
    float warm = smoothstep(0.08, 0.3, dot(toLin(bg.rgb) * bg.a, vec3(0.5, 0.35, 0.15)));
    col += vec3(1.0, 0.78, 0.52) * m * tw * (0.018 + 0.02 * uListen) * (0.25 + warm);
  }

  // a soft falloff toward the frame's corners; warmer as the eye leans in to listen
  vec2 vq = (s - 0.5) * vec2(1.0, 1.1);
  col *= 1.0 - (0.22 + 0.1 * uListen) * smoothstep(0.32, 0.9, length(vq));
  // listening: the room steps back (dimmer, a little toward the blue hour) behind the record in front
  col = mix(col, col * vec3(0.8, 0.84, 0.98), uDim * 1.4) * (1.0 - uDim);
  vec3 o2 = toSrgb(col);
  o2 += (hash12(gl_FragCoord.xy + fract(T) * 61.0) - 0.5) / 255.0;
  gl_FragColor = vec4(o2, uAlpha);
}
`;

// ---------------------------------------------------------------- loading
const sets = new Map();          // view → Promise<{ meta, tex }>
function loadTex(THREE, url, name) {
  return fetch(url).then((r) => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.blob(); })
    .then((b) => createImageBitmap(b, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((bmp) => {
      const t = new THREE.Texture(bmp);
      t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace;
      t.generateMipmaps = name !== 'sky';
      t.minFilter = t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return [name, t];
    });
}
function loadSet(THREE, view) {
  if (!sets.has(view)) {
    const base = `${DIR}${view}/`;
    const p = Promise.all([
      fetch(base + 'meta.json').then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); }),
      Promise.all(Object.entries(FILES).map(([k, f]) => loadTex(THREE, base + f, k))).then((l) => Object.fromEntries(l)),
    ]).then(([meta, tex]) => ({ meta, tex }));
    p.catch(() => sets.delete(view));
    sets.set(view, p);
  }
  return sets.get(view);
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// ---------------------------------------------------------------- the world
let S = null;

function makePlate(THREE, set) {
  const { meta, tex } = set;
  const rec = meta.record;
  const U = {
    uBg: { value: tex.bg }, uFg: { value: tex.fg }, uMask: { value: tex.mask }, uSky: { value: tex.sky },
    uAsp: { value: 1 }, uOver: { value: meta.over || 1.12 },
    uPush: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) }, uZoom: { value: 1 },
    uTime: { value: 0 }, uMotion: { value: 1 }, uAlpha: { value: 1 }, uSpin: { value: 0 }, uListen: { value: 0 }, uDefocus: { value: 0 }, uDim: { value: 0 },
    uHasRec: { value: rec ? 1 : 0 },
    uPtr: { value: new THREE.Vector2() },
    uRec: { value: new THREE.Vector4(0.5, 0.5, 0.36, 0) },
    uRecA: { value: new THREE.Vector4(0.01, 0, 0, 0.01) },
    uSun: { value: new THREE.Vector2(...(meta.sun || [1.2, 0.4])) },
    uPx: { value: new THREE.Vector2(1 / tex.bg.image.width, 1 / tex.bg.image.height) },
    uGustPulse: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  if (rec) {
    // the disc's axes in the frame (meta: the centre and the images of its +x / +y rim points), and the label's radius
    const [c, rx, , ry] = [rec.c, rec.ring[0], rec.ring[2], rec.ring[1]];
    U.uRec.value.set(c[0], c[1], 0.36, 0);
    U.uRecA.value.set(rx[0] - c[0], rx[1] - c[1], ry[0] - c[0], ry[1] - c[1]);
  }
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  return { U, mat, mesh, meta, tex };
}

async function build(ctx) {
  const { THREE, renderer } = ctx;
  const main = makePlate(THREE, await loadSet(THREE, 'main'));
  const scene = new THREE.Scene();
  scene.add(main.mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  for (const t of Object.values(main.tex)) renderer.initTexture && renderer.initTexture(t);
  return {
    THREE, renderer, scene, cam, plates: { main }, view: 'main', fade: null,
    t: 0, lastT: null, listen: { k: 0, from: 0, to: 0, t0: 0 }, spin: { a: 0, w: 0, on: false },
    ptr: { x: 0, y: 0, tx: 0, ty: 0 }, push: null,
  };
}

/** the push in: where the record must sit on screen when listening, clamped so the plate always covers the window */
function pushFor(P, asp) {
  const rec = P.meta.record;
  if (!rec) return null;
  const c = rec.c, Z = LISTEN.zoom, over = P.meta.over || 1.12;
  const fit = (sx, sy) => (asp > 1 ? [sx, 0.5 + (sy - 0.5) / asp] : [0.5 + (sx - 0.5) * asp, sy]);
  let [tx, ty] = fit(c[0] + (0.5 - c[0]) * LISTEN.toward, c[1] + (0.5 - c[1]) * LISTEN.toward);
  const [x0, y0] = fit(0, 0), [x1, y1] = fit(1, 1);
  const lo = -(over - 1) / 2 + 0.004, hi = 1 + (over - 1) / 2 - 0.004;
  // visible frame x: c.x + (x0 - tx) / Z .. c.x + (x1 - tx) / Z must lie in [lo, hi]
  tx = Math.min(tx, x0 + (c[0] - lo) * Z); tx = Math.max(tx, x1 - (hi - c[0]) * Z);
  ty = Math.min(ty, y0 + (c[1] - lo) * Z); ty = Math.max(ty, y1 - (hi - c[1]) * Z);
  return { c, t: [tx, ty], Z };
}

function screenOf(id) {
  if (!S) return null;
  const P = S.plates[S.view];
  if (!P || !P.meta.story || !P.meta.story[id]) return null;
  const st = P.meta.story[id];
  const U = P.U, asp = U.uAsp.value, Z = U.uZoom.value, pu = U.uPush.value;
  const W = innerWidth, H = innerHeight;
  const toScreen = (fx, fy) => {
    const gx = pu.z + (fx - U.uPtr.value.x - pu.x) * Z, gy = pu.w + (fy - U.uPtr.value.y - pu.y) * Z;
    const sx = asp > 1 ? gx : 0.5 + (gx - 0.5) / asp, sy = asp > 1 ? 0.5 + (gy - 0.5) * asp : gy;
    return [sx * W, sy * H];
  };
  const [x, y] = toScreen(st.at[0], st.at[1]);
  const fh = (asp > 1 ? W / FRAME_AR : H) * Z;          // a frame height in px
  return { x, y, hw: Math.max(18, st.box[0] * fh), hh: Math.max(14, st.box[1] * fh) };
}

function layout(ctx) {
  const asp = innerWidth / Math.max(1, innerHeight) / FRAME_AR;
  for (const P of Object.values(S.plates)) {
    P.U.uAsp.value = asp;
    P.push = pushFor(P, asp);
  }
}

function setUniforms(P, k, alpha, still) {
  const U = P.U;
  U.uTime.value = S.t; U.uMotion.value = still ? 0 : 1; U.uAlpha.value = alpha;
  U.uListen.value = k;
  const e = ease(k);
  U.uDefocus.value = LISTEN.blur * e;
  U.uDim.value = LISTEN.dim * e;
  if (P.push) {
    const c = P.push.c, t = P.push.t;
    U.uPush.value.set(c[0], c[1], c[0] + (t[0] - c[0]) * e, c[1] + (t[1] - c[1]) * e);
    U.uZoom.value = 1 + (P.push.Z - 1) * e;
  } else {
    U.uPush.value.set(0.5, 0.5, 0.5, 0.5); U.uZoom.value = 1;
  }
  U.uPtr.value.set(S.ptr.x * (1 - 0.6 * e), S.ptr.y * (1 - 0.6 * e));
  U.uSpin.value = S.spin.a;
}

function render(ctx) {
  const still = ctx.still;
  const L = S.listen;
  const now = performance.now();
  if (L.k !== L.to) {
    const u = still ? 1 : Math.min(1, (now - L.t0) / LISTEN.ms);
    L.k = L.from + (L.to - L.from) * u;
    if (ctx.env && ctx.env.emit) ctx.env.emit('music:layout', {});
  }
  const cur = S.plates[S.view];
  const fd = S.fade;
  if (fd) {
    const u = still ? 1 : Math.min(1, (now - fd.t0) / VIEW_MS);
    const from = S.plates[fd.from];
    setUniforms(from, fd.from === 'main' ? L.k : 0, 1, still);
    setUniforms(cur, S.view === 'main' ? L.k : 0, ease(u), still);
    // the incoming view settles from a slight push (1.035 → 1)
    cur.U.uZoom.value *= 1 + 0.035 * (1 - ease(u));
    for (const P of Object.values(S.plates)) P.mesh.visible = P === cur || P === from;
    from.mesh.renderOrder = 0; cur.mesh.renderOrder = 1;
    if (ctx.env && ctx.env.emit) ctx.env.emit('music:layout', {});
    if (u >= 1) { S.fade = null; from.mesh.visible = false; fd.done(); }
  } else {
    for (const P of Object.values(S.plates)) P.mesh.visible = P === cur;
    setUniforms(cur, S.view === 'main' ? L.k : 0, 1, still);
  }
  ctx.renderToScreen(S.scene, S.cam);
}

const room = {
  get view() { return S ? S.view : 'main'; },
  get listening() { return S ? S.listen.k : 0; },
  setListening(on) {
    if (!S) return;
    const L = S.listen, to = on ? 1 : 0;
    if (L.to === to) return;
    L.from = L.k; L.to = to; L.t0 = performance.now();
  },
  setPlaying(on) { if (S) S.spin.on = !!on; },
  async setView(v) {
    if (!S || (v !== 'main' && v !== 'stairs') || v === S.view) return;
    if (!S.plates[v]) {
      const P = makePlate(S.THREE, await loadSet(S.THREE, v));
      S.plates[v] = P;
      S.scene.add(P.mesh);
      layout();
    }
    if (S.fade) S.fade.done();
    await new Promise((done) => { S.fade = { from: S.view, t0: performance.now(), done }; S.view = v; });
  },
  screenOf,
};

export default {
  section: 'music',
  kind: 'full',
  cove: 'paused',
  // the way in: the shared GL cloud veil, lit in the balcony's hour (js/worlds/transitions.js CLOUD_STYLES.music)
  entrance: 'clouds',
  async load(ctx) {
    if (!ctx.renderer || !ctx.THREE) throw new Error('no renderer');
    if (!S) {
      S = await build(ctx);
      try {
        if (ctx.renderer.compileAsync) await ctx.renderer.compileAsync(S.scene, S.cam);
        else ctx.renderer.compile(S.scene, S.cam);
      } catch { /* compiled on first use */ }
      // the second view, fetched quietly once the first is up (it is small; a click on the stair is then instant)
      setTimeout(() => { loadSet(S.THREE, 'stairs').catch(() => null); }, 4000);
    }
  },
  enter(ctx) {
    layout(ctx);
    S.lastT = null;
    ctx.env.musicRoom = room;
    ctx.env.worldLum = null;
    // the header's words sit over a pale evening sky here (the shell's ink map is the home shore's): css/s-music.css
    // gives them a close dark halo while this room is up
    document.documentElement.dataset.room = 'music';
    if (!S.onPtr) {
      S.onPtr = (e) => {
        if (e.pointerType === 'touch') return;
        S.ptr.tx = (e.clientX / innerWidth - 0.5) * -0.006;
        S.ptr.ty = (e.clientY / innerHeight - 0.5) * -0.004;
      };
    }
    addEventListener('pointermove', S.onPtr, { passive: true });
    render(ctx);
  },
  frame(dt, t, ctx) {
    const adv = S.lastT == null || t === S.lastT ? 0 : Math.max(0, Math.min(0.1, dt));
    S.lastT = t;
    S.t += ctx.still ? 0 : adv;
    // the record: up to speed in ~0.9 s, a slower run-down
    const sp = S.spin, target = sp.on ? (RPM / 60) * 2 * Math.PI : 0;
    sp.w += (target - sp.w) * (1 - Math.exp(-adv / (sp.on ? 0.3 : 0.6)));
    sp.a = (sp.a + sp.w * adv) % (Math.PI * 2);
    // the pointer's parallax, eased
    const k = 1 - Math.exp(-adv / 0.6);
    S.ptr.x += (S.ptr.tx - S.ptr.x) * k; S.ptr.y += (S.ptr.ty - S.ptr.y) * k;
    if (ctx.canDraw) render(ctx);
  },
  resize(ctx) { if (S) { layout(ctx); if (ctx.env && ctx.env.emit) ctx.env.emit('music:layout', {}); } },
  /** the way in is done: a breeze through the laundry */
  gust() {
    if (!S) return;
    for (const P of Object.values(S.plates)) P.U.uGustPulse.value.set(S.t, GUST.k, GUST.speed, GUST.from);
    try { setGustPulse(S.t, GUST.k, GUST.speed, GUST.from); } catch { /* the sound's twin is optional */ }
  },
  exit(ctx) {
    if (S && S.onPtr) removeEventListener('pointermove', S.onPtr);
    if (ctx.env.musicRoom === room) delete ctx.env.musicRoom;
    if (document.documentElement.dataset.room === 'music') delete document.documentElement.dataset.room;
    if (S) { S.listen = { k: 0, from: 0, to: 0, t0: 0 }; S.spin.on = false; S.spin.w = 0; }
  },
  get debug() { return S; },
};
