// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/music-wisps.js — the painted wisps around the playing record (2026-12-03, owner: "swirly
//  wispy lines rotating across the rounded vinyl as it rotates ... these kind of vibes" + the art direction's §4–§9:
//  soft ribbons of pigment, textured, broken / feathered edges, varied width and density, layered, dissolving
//  colour; emerging from the record's surface and rim, following its turn, stretching along it, curving away,
//  dispersing; never rings, orbits, waveform bars, neon or generic particles).
//
//  How: one small WebGL1 canvas centred on the record. Each wisp is a STREAK of paint: the line traced by what the
//  record shed from one spot on it over the last few seconds, carried part way round by the air the record drags,
//  out by its own drift and a slow breeze, and worried by noise, so it trails behind its source, stretched along the
//  turn, and loosens as it ages. Its body is a ribbon (a strip of quads) textured with brush strips cut from the
//  owner's own painting (assets/music/brush/brushes.webp, tools/music_brushes.py), the strip's u flowing with the
//  paint, its v feathered by noise. The record's angle and the music's "energy" are kept as a short history, so a
//  wisp's older paint was laid down by the record as it was then: on play the paint gathers as the record spins up;
//  on pause no new paint is laid and the last of it drifts off and thins out.
//
//  Three treatments (the art direction's §10 studies; ?wisps=a|b|c picks one, js/ui/sections/music.js):
//    a  soft pigment: broad soft strokes, few, slow, translucent (the dress's strokes)
//    b  dry brush: narrow, many, bristled, hugging the record's turn (the comb-like streaks)
//    c  layered wash: very broad, faint, slow layers drifting off like smoke
//    m  the three layered together (the default): soft pigment carrying the form, dry-brush accents, a wash or two
//
//  createWisps(canvas, { treatment, atlas }) → { frame(dt, angle, energy), setPalette([[r,g,b] x5]), resize(px),
//  clear(), dispose() }  — the record's angle in radians (clockwise on screen, continuous), energy 0..1.
// ─────────────────────────────────────────────────────────────────────────────

const K = 2.3;              // the canvas spans ±K record radii
const HZ = 30;              // the history's rate
const HIST_S = 12;          // seconds kept

export const TREATMENTS = {
  a: { n: 12, pts: 34, w: [0.08, 0.2], alpha: 0.66, rows: [0, 1, 2, 6], span: [1.4, 2.6], life: [5, 9], out: [0.18, 0.4],
    swirl: [0.55, 0.8], wobble: 0.12, breeze: 0.2, r0: [0.72, 1.0], bias: 1.0, uRate: 0.14, grain: 0.16 },
  b: { n: 20, pts: 40, w: [0.03, 0.07], alpha: 0.9, rows: [3, 4, 5, 3], span: [1.0, 2.0], life: [3.5, 7], out: [0.1, 0.25],
    swirl: [0.7, 0.9], wobble: 0.05, breeze: 0.12, r0: [0.6, 1.0], bias: 0.0, uRate: 0.22, grain: 0.28 },
  c: { n: 8, pts: 30, w: [0.22, 0.42], alpha: 0.34, rows: [6, 7, 0, 7], span: [2.0, 3.6], life: [7, 12], out: [0.22, 0.45],
    swirl: [0.4, 0.65], wobble: 0.2, breeze: 0.32, r0: [0.85, 1.05], bias: 2.2, uRate: 0.08, grain: 0.1 },
  // m: the three layered (chosen after the studies): mostly soft pigment, a few dry-brush accents, one or two washes
  m: { n: 22, pts: 36, mix: [['a', 11], ['b', 8], ['c', 3]], bias: 0.9, grain: 0.09 },
};

const VS = `
attribute vec2 aPos; attribute vec2 aUv; attribute float aA; attribute float aRow; attribute vec3 aCol;
varying vec2 vUv; varying float vA; varying float vRow; varying vec3 vCol;
uniform float uK;
void main() { vUv = aUv; vA = aA; vRow = aRow; vCol = aCol; gl_Position = vec4(aPos.x / uK, -aPos.y / uK, 0.0, 1.0); }
`;
const FS = `
precision mediump float;
varying vec2 vUv; varying float vA; varying float vRow; varying vec3 vCol;
uniform sampler2D uAtlas; uniform float uTime, uBias, uGrain;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y); }
void main() {
  float v = vUv.y;
  // the strip's edge and body worried by noise (organic, never a clean outline)
  float d = vn(vec2(vUv.x * 5.0, v * 1.7 + uTime * 0.07)) - 0.5;
  float d2 = vn(vec2(vUv.x * 19.0 + 3.0, v * 4.0)) - 0.5;
  float vv = clamp(v * 0.5 + 0.5 + d * 0.32 + d2 * 0.08, 0.0, 1.0);
  vec2 tc = vec2(vUv.x + d * 0.06, (vRow + 0.03 + vv * 0.94) / 8.0);
  float m = texture2D(uAtlas, tc, uBias).r;
  float edge = 1.0 - smoothstep(0.45, 1.0, abs(v + d * 0.45));
  float a = m * edge * vA;
  // the grain of the pigment (clumped, not per-pixel noise)
  a *= 1.0 + uGrain * (vn(gl_FragCoord.xy * 0.42) + vn(gl_FragCoord.xy * 0.13 + 7.0) - 1.0) * 2.0;
  a = clamp(a, 0.0, 1.0);
  // paint that holds a little light: a touch more colour than cover (never additive glow)
  gl_FragColor = vec4(vCol * a, a * 0.82);
}
`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rand = (r, a, b) => a + (b - a) * r();
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function createWisps(canvas, { treatment = 'm', atlas = 'assets/music/brush/brushes.webp' } = {}) {
  const T = TREATMENTS[treatment] || TREATMENTS.m;
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true, depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const loc = (n) => gl.getAttribLocation(prog, n);
  const uni = (n) => gl.getUniformLocation(prog, n);
  const A = { pos: loc('aPos'), uv: loc('aUv'), a: loc('aA'), row: loc('aRow'), col: loc('aCol') };
  const U = { K: uni('uK'), time: uni('uTime'), bias: uni('uBias'), grain: uni('uGrain'), atlas: uni('uAtlas') };
  const STRIDE = 9;

  // the atlas (1024 x 512: power of two, so it repeats along u and has mips for the softer treatments)
  const tex = gl.createTexture();
  let texReady = false;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (!gl || gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    texReady = true;
  };
  img.src = atlas;

  // geometry: every wisp a strip of (pts) pairs; one index buffer for all
  const NV = T.n * T.pts * 2;
  const data = new Float32Array(NV * STRIDE);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const idx = new Uint16Array(T.n * (T.pts - 1) * 6);
  { let k = 0; for (let w = 0; w < T.n; w++) for (let i = 0; i < T.pts - 1; i++) { const b = (w * T.pts + i) * 2; idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], k); k += 6; } }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const F = 4;
  const attr = (l, n, off) => { if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, STRIDE * F, off * F); };
  attr(A.pos, 2, 0); attr(A.uv, 2, 2); attr(A.a, 1, 4); attr(A.row, 1, 5); attr(A.col, 3, 6);
  gl.uniform1f(U.K, K); gl.uniform1f(U.bias, T.bias); gl.uniform1f(U.grain, T.grain); gl.uniform1i(U.atlas, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);

  // the palette (five pigments; the record's label shifts it): teal, sage, cream, peach, blue by default
  let pal = [[0.3, 0.7, 0.66], [0.56, 0.76, 0.5], [0.98, 0.94, 0.85], [1.0, 0.7, 0.52], [0.46, 0.63, 1.0]];
  let palTo = pal.map((c) => c.slice());

  // the history: the record's angle and the energy, HZ samples a second
  const N = HZ * HIST_S;
  const hA = new Float64Array(N), hE = new Float32Array(N);
  let head = 0, filled = 0, acc = 0, lastA = 0, lastE = 0;
  const push = (a, e) => { hA[head] = a; hE[head] = e; head = (head + 1) % N; filled = Math.min(N, filled + 1); };
  /** the record's state g seconds ago (linear between samples; between the newest sample and now, toward now;
   *  older than the history, its oldest) */
  const past = (g, out) => {
    if (!filled) { out[0] = lastA; out[1] = lastE; return out; }
    const f = (g - acc) * HZ;
    if (f <= 0) {
      const j = (head - 1 + N) % N, k = acc > 0 ? Math.min(1, g / acc) : 0;
      out[0] = lastA + (hA[j] - lastA) * k; out[1] = lastE + (hE[j] - lastE) * k;
      return out;
    }
    const ff = Math.min(filled - 1, f), i0 = Math.floor(ff), k = ff - i0;
    const j0 = (head - 1 - i0 + N) % N;
    if (i0 + 1 >= filled) { out[0] = hA[j0]; out[1] = hE[j0]; return out; }
    const j1 = (head - 2 - i0 + 2 * N) % N;
    out[0] = hA[j0] + (hA[j1] - hA[j0]) * k; out[1] = hE[j0] + (hE[j1] - hE[j0]) * k;
    return out;
  };

  // the wisps
  const R = rng(0x6d75 + treatment.charCodeAt(0));
  const wisps = [];
  const kinds = T.mix ? T.mix.flatMap(([k, n]) => Array(n).fill(TREATMENTS[k])) : Array(T.n).fill(T);
  const spawn = (w, fresh) => {
    const T = w.T;
    w.phi = rand(R, 0, Math.PI * 2);
    w.r0 = rand(R, T.r0[0], T.r0[1]);
    w.span = rand(R, T.span[0], T.span[1]);
    w.life = rand(R, T.life[0], T.life[1]);
    w.age = fresh ? rand(R, 0, w.life) : 0;
    w.out = rand(R, T.out[0], T.out[1]);
    w.swirl = rand(R, T.swirl[0], T.swirl[1]);
    w.w = rand(R, T.w[0], T.w[1]);
    w.row = T.rows[Math.floor(R() * T.rows.length)];
    w.c0 = Math.floor(R() * 5); w.c1 = (w.c0 + 1 + Math.floor(R() * 4)) % 5;
    w.seed = R() * 100;
    w.u0 = R();
    w.amp = rand(R, 0.6, 1.4);
  };
  for (let i = 0; i < T.n; i++) { const w = { T: kinds[i % kinds.length] }; spawn(w, true); wisps.push(w); }

  let W = 0, Hh = 0, live = false, time = 0;
  const st = [0, 0];
  const pts = new Float32Array(T.pts * 2);

  function build() {
    let o = 0;
    const tw = time;
    for (const w of wisps) {
      const WT = w.T;
      const lifeEnv = smooth(0, 0.18, w.age / w.life) * (1 - smooth(0.7, 1, w.age / w.life));
      // the streak's points: what was shed g seconds ago, where it is now
      for (let i = 0; i < T.pts; i++) {
        const s = i / (T.pts - 1), g = s * w.span;
        past(g, st);
        const aThen = st[0];
        const turned = lastA - aThen;
        const th = aThen + w.phi + w.swirl * turned + 0.05 * g;
        const r = w.r0 + w.out * g * (1 + 0.6 * s);
        const nz = WT.wobble * s * w.amp;
        let x = Math.cos(th) * r, y = Math.sin(th) * r;
        x += nz * (Math.sin(g * 1.7 + w.seed + tw * 0.31) + 0.5 * Math.sin(g * 3.9 + w.seed * 1.7 - tw * 0.23));
        y += nz * (Math.cos(g * 1.3 + w.seed * 0.7 + tw * 0.27) + 0.5 * Math.sin(g * 4.3 + w.seed * 2.3 + tw * 0.19));
        // a slow breeze carries the older paint up and away to the left, off the words (the art direction's asymmetry)
        x -= WT.breeze * g * g * 0.22; y -= WT.breeze * g * g * 0.34;
        pts[i * 2] = x; pts[i * 2 + 1] = y;
      }
      const c0 = pal[w.c0], c1 = pal[w.c1];
      for (let i = 0; i < T.pts; i++) {
        const s = i / (T.pts - 1), g = s * w.span;
        past(g, st);
        const e = st[1];
        const ia = Math.max(0, i - 1), ib = Math.min(T.pts - 1, i + 1);
        let tx = pts[ib * 2] - pts[ia * 2], ty = pts[ib * 2 + 1] - pts[ia * 2 + 1];
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = -ty, ny = tx;
        const x = pts[i * 2], y = pts[i * 2 + 1];
        const rr = Math.hypot(x, y);
        // thin where it leaves the record, widening as it loosens; fading at both ends; quiet over the label
        const wd = w.w * (0.35 + 0.95 * Math.pow(s, 0.7)) * (0.85 + 0.15 * Math.sin(g * 2.1 + w.seed));
        // (over the record itself only a veil, so the record stays a record; thinning out toward the canvas's edge)
        const a = 1.5 * WT.alpha * e * lifeEnv * smooth(0, 0.12, s) * Math.pow(1 - s, 1.15) * (0.18 + 0.82 * smooth(0.82, 1.04, rr)) * (1 - smooth(1.75, 2.2, rr))
          * (1 - 0.8 * smooth(1.05, 1.6, x));          // and quiet on the words' side (they stand to the record's right)
        const u = w.u0 + (time - g) * WT.uRate * -1 + s * 0.9;
        const k = Math.min(1, Math.max(0, s * 1.2 + 0.15 * Math.sin(w.seed + s * 4)));
        const cr = c0[0] + (c1[0] - c0[0]) * k, cg = c0[1] + (c1[1] - c0[1]) * k, cb = c0[2] + (c1[2] - c0[2]) * k;
        for (let side = -1; side <= 1; side += 2) {
          data[o++] = x + nx * wd * side; data[o++] = y + ny * wd * side;
          data[o++] = u; data[o++] = side;
          data[o++] = a; data[o++] = w.row;
          data[o++] = cr; data[o++] = cg; data[o++] = cb;
        }
      }
    }
  }

  function resize(px) {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const n = Math.max(2, Math.round(px * dpr));
    if (n !== W) { W = Hh = n; canvas.width = n; canvas.height = n; }
  }

  function clear() {
    if (!gl || gl.isContextLost()) return;
    gl.viewport(0, 0, W, Hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }

  return {
    K,
    resize,
    clear,
    setPalette(list) { if (Array.isArray(list) && list.length >= 5) palTo = list.slice(0, 5).map((c) => c.slice(0, 3)); },
    /** one step: dt (s), the record's angle (rad, continuous), the music's energy (0..1) */
    frame(dt, angle, energy) {
      if (!gl || gl.isContextLost() || !W) return;
      dt = Math.max(0, Math.min(0.1, dt || 0));
      time += dt;
      lastA = angle; lastE = energy;
      acc += dt;
      while (acc >= 1 / HZ) { acc -= 1 / HZ; push(angle, energy); }
      // the palette drifts to the record's in ~2 s
      const kp = 1 - Math.exp(-dt / 0.7);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) pal[i][j] += (palTo[i][j] - pal[i][j]) * kp;
      for (const w of wisps) { w.age += dt; if (w.age >= w.life) spawn(w, false); }
      // nothing laid down in the window any wisp can show: draw once more (cleared), then rest
      let any = energy > 0.002;
      if (!any) { const maxSpan = 6; for (let g = 0; g <= maxSpan && !any; g += 0.25) { past(g, st); if (st[1] > 0.002) any = true; } }
      if (!any) { if (live) { clear(); live = false; } return; }
      live = true;
      build();
      gl.viewport(0, 0, W, Hh);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!texReady) return;
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.uniform1f(U.time, time);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      try { gl.deleteBuffer(vbo); gl.deleteBuffer(ibo); gl.deleteTexture(tex); gl.deleteProgram(prog); } catch { /* lost */ }
      const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    },
  };
}

/** five pigments for a record from its label's painting: its own colours, lifted and softened toward the room's
 *  pigments (so a dark painting still gives paint that reads on the dimmed scene) */
export function paletteFrom(img) {
  const base = [[0.3, 0.7, 0.66], [0.56, 0.76, 0.5], [0.98, 0.94, 0.85], [1.0, 0.7, 0.52], [0.46, 0.63, 1.0]];
  try {
    const c = document.createElement('canvas'); c.width = 24; c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 24, 16);
    const d = x.getImageData(0, 0, 24, 16).data;
    const px = [];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      px.push({ c: [r, g, b], l: 0.3 * r + 0.59 * g + 0.11 * b, s: mx - mn });
    }
    // the most colourful few, then the lightest few
    const bySat = px.slice().sort((p, q) => q.s - p.s).slice(0, 60);
    const byL = px.slice().sort((p, q) => q.l - p.l).slice(0, 40);
    const avg = (arr) => arr.reduce((m, p) => [m[0] + p.c[0] / arr.length, m[1] + p.c[1] / arr.length, m[2] + p.c[2] / arr.length], [0, 0, 0]);
    const lift = (c, k) => c.map((v) => v + (1 - v) * k);
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const sat1 = avg(bySat.slice(0, 20)), sat2 = avg(bySat.slice(20, 60)), light = avg(byL);
    return [mix(base[0], lift(sat1, 0.3), 0.42), mix(base[1], lift(sat2, 0.35), 0.38), mix(base[2], lift(light, 0.5), 0.35), mix(base[3], lift(sat1, 0.5), 0.2), mix(base[4], lift(sat2, 0.4), 0.25)];
  } catch { return base; }
}
