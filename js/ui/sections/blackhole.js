// ─────────────────────────────────────────────────────────────────────────────
//  ui-content · sections/blackhole.js — Experience (v11 Part O+): the open star becomes a small black hole.
//  (owner 2026-11-23: "transform that node we were gonna click into into some form of black hole that
//  animates"; used by js/ui/sections/experience.js, styled by css/s-experience.css .xs-bh)
//
//  One small WebGL2 canvas (156 css px, its own context; nothing is read from the world's canvas) placed on
//  the open star, inside the figure (so it rides the figure's ease to the left; css counter-scales it to its
//  own size). A procedural shader, our own code, in units of the shadow radius R (13 css px; the whole hole
//  is ~84 px across):
//    · the shadow: dark, with a soft edge (the light falls off into it rather than stopping at a line);
//    · a thin photon ring just outside it, brightening briefly as the hole forms;
//    · the accretion disc: a thin annulus (1.5–3.3 R) tilted ~8° and seen ~78° from face-on, turning slowly
//      (inner faster) with fine gas lanes; warm white at its hot inner edge to pale gold outward, a touch
//      bluer on the approaching side; Doppler-beamed (D³): the approaching (left) side much brighter than the
//      receding one; its near half passes in front of the shadow, its far half is hidden behind it;
//    · the far side, lensed: the disc's own profile wrapped as a broad arc over the top of the shadow and a
//      thin one under it, with the same left/right asymmetry (the Gargantua look);
//    · the sky behind bends around it: two sparse layers of small stars seen through the point-lens map
//      s = p (1 − E²/r²), so stars near the line of sight stretch into short arcs hugging the Einstein
//      radius, plus a whisper of an Einstein ring (the world's own sky is not read: a cheap, local fake).
//  No bloom: a soft tone curve keeps the brightest disc below white. The output is premultiplied light over
//  the page (only the shadow covers what is behind it).
//  Grow (≈ 760 ms, as the details open): the hole grows out of the star, the disc and the bent sky fade in.
//  Collapse (≈ 460 ms) is the reverse. While it shows it renders every frame (≈ 24 k pixels at 1×,
//  ~0.1–0.3 ms) and stops entirely when hidden. Reduced motion: one still frame, faded in and out by css.
//
//  createBlackHole({ still }) → null (no WebGL2) | { canvas, show(hostEl), hide(), destroy(), stats }
//    stats.ms: the shader's GPU time per frame (EMA, when EXT_disjoint_timer_query_webgl2 exists)
// ─────────────────────────────────────────────────────────────────────────────

const SIZE = 156;         // css px (square): the disc ~84 px across, the bent sky around it
const R_PX = 13;          // the shadow's radius, css px
const GROW_MS = 760, COLLAPSE_MS = 460;

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;       // canvas, device px
uniform float uTime;     // s
uniform float uGrow;     // 0..1 (eased)
uniform float uR;        // the shadow radius at full size, device px
out vec4 outColor;

const float EIN = 1.42;  // the Einstein radius (shadow radius = 1): where the sky behind bends most
const float RIN = 1.5, ROUT = 3.3;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }

// the disc's light at disc radius rd and azimuth a (a turns with time, inner faster); side: -1 approaching
// (left), +1 receding (right). Warm white to pale gold, Doppler-beamed: the approaching side much brighter.
vec3 discLight(float rd, float a, float side, float t) {
  float band = smoothstep(RIN - 0.04, RIN + 0.14, rd) * (1.0 - smoothstep(ROUT - 1.0, ROUT, rd));
  if (band <= 0.0) return vec3(0.0);
  float spin = a + t * 1.05 / pow(rd, 1.5);          // (2026-12-03: "make it into a small animation": the gas visibly orbits)
  vec2 w = vec2(cos(spin), sin(spin));
  float gas = fbm(w * 2.2 + vec2(rd * 2.6, -rd * 1.3));
  float lanes = 0.62 + 0.38 * sin(spin * 2.0 + rd * 9.0 + gas * 5.0);
  float hot = pow(RIN / rd, 1.15);
  float v = 0.34 * inversesqrt(rd);                      // orbital speed (fraction of c, loosely)
  float D = 1.0 / (1.0 - v * clamp(-side, -1.0, 1.0));   // Doppler factor
  float beam = pow(D, 2.4);                              // beaming: ~1.9 approaching, ~0.55 receding
  vec3 gold = vec3(1.0, 0.82, 0.58), white = vec3(1.0, 0.95, 0.88), cool = vec3(0.86, 0.9, 1.0);
  vec3 col = mix(gold, white, clamp(hot * 0.9, 0.0, 1.0));
  col = mix(col, cool, clamp(-side, 0.0, 1.0) * 0.22);  // the approaching side a touch bluer, the far side warmer
  return col * band * hot * (0.6 + 1.1 * gas * lanes) * beam * 1.35;
}

void main() {
  float g = uGrow;
  if (g <= 0.001) { outColor = vec4(0.0); return; }
  vec2 px = gl_FragCoord.xy - 0.5 * uRes;
  float R = uR * g;
  vec2 p = px / R;                                // units of the shadow radius, y up
  float r = length(p);
  float t = uTime;
  float lightIn = smoothstep(0.15, 0.85, g);

  // the sky behind bends around it: a small star field seen through the point-lens map s = p (1 − E²/r²);
  // stars near the line of sight stretch into short arcs hugging the Einstein radius
  vec3 sky = vec3(0.0);
  if (r > 0.95 && r < 5.4) {
    vec2 s = p * (1.0 - EIN * EIN / (r * r));
    for (int L = 0; L < 2; L++) {
      float sc = L == 0 ? 1.3 : 2.4;
      vec2 gp = s * sc + float(L) * 11.3;
      vec2 cell = floor(gp);
      float hs = h21(cell + 3.7 * float(L));
      vec2 c = cell + 0.2 + 0.6 * vec2(h21(cell + 1.3), h21(cell + 5.7));
      vec2 cs = (c - float(L) * 11.3) / sc;             // the star, in the source plane
      if (hs > 0.7 && length(cs) > 0.32) {
        float dd = length(gp - c) / sc * R;             // px from the star (source plane)
        float b = (hs - 0.7) * (L == 0 ? 3.2 : 2.0);
        sky += mix(vec3(1.0, 0.94, 0.86), vec3(0.82, 0.88, 1.0), h21(cell + 9.1)) * exp(-dd * dd * 1.4) * b;
      }
    }
    sky += vec3(0.62, 0.7, 1.0) * 0.045 * exp(-pow((r - EIN) / 0.2, 2.0));      // a whisper of the ring
    sky *= smoothstep(5.4, 3.6, r) * smoothstep(0.98, 1.12, r) * lightIn;
  }

  // the disc, tilted (rolled ~8°, seen ~78° from face-on)
  float roll = -0.14, ci = 0.21;
  vec2 q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p;
  vec2 d = vec2(q.x, q.y / ci);
  float rd = length(d);
  vec3 dsc = discLight(rd, atan(d.y, d.x), d.x / max(rd, 1e-3), t);
  float near = step(q.y, 0.0);                    // the near half passes in front of the shadow

  // the far side, lensed: a broad arc over the top of the shadow and a thin one under it (the disc's own
  // radial profile wrapped round the hole, with the same Doppler asymmetry left to right)
  float phi = atan(q.y, q.x), side = q.x / max(r, 1e-3);
  float up = q.y / max(r, 1e-3);
  float rdTop = RIN + (r - 1.05) * 3.3, rdBot = RIN + (r - 1.03) * 8.5;
  vec3 top = discLight(rdTop, phi * 1.0 + 1.7, side, t) * smoothstep(-0.4, 0.55, up) * step(1.03, r) * 1.5;
  vec3 bot = discLight(rdBot, -phi + 0.6, side, t) * smoothstep(-0.25, 0.65, -up) * 0.8 * step(1.02, r);

  // the photon ring: thin, just outside the shadow, brightening briefly as the hole forms
  float form = exp(-pow((g - 0.6) / 0.16, 2.0));
  vec3 ring = vec3(1.0, 0.94, 0.84) * exp(-pow((r - 1.025) / 0.022, 2.0)) * (0.5 + 0.3 * (1.0 - side) + 1.3 * form) * (1.0 + 0.18 * sin(t * 1.3));

  // (2026-12-03) life: clumps of gas spiralling in along the disc, brightening as they fall and gone at its inner edge;
  // now and then a hot spot flares as it rounds the inner edge (the far half of each orbit hidden by the shadow)
  vec3 sparks = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    float fi = float(i), hh = h21(vec2(fi, 3.1));
    float u = fract(t * (0.06 + 0.05 * hh) + hh * 7.3);
    float rr = mix(ROUT + 0.5, RIN, u * u * (3.0 - 2.0 * u));
    float ang = hh * 6.2832 + t * 1.05 / pow(rr, 1.5) + 2.2 * u;
    vec2 qp = vec2(rr * cos(ang), rr * sin(ang) * ci);
    float dd = length(q - qp) * R;
    float hid = step(0.0, qp.y) * (1.0 - smoothstep(0.9, 1.08, length(qp)));
    float bri = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.82, 1.0, u)) * (0.5 + 0.8 * u);
    float sideP = clamp(-qp.x / rr, -1.0, 1.0);
    sparks += mix(vec3(1.0, 0.84, 0.62), vec3(0.92, 0.94, 1.0), max(sideP, 0.0) * 0.4) * exp(-dd * dd * 0.3) * bri * (1.0 - hid) * (0.75 + 0.5 * sideP);
  }
  {
    float fl = pow(max(0.0, sin(t * 0.52 + 1.0)), 18.0);
    float ang = t * 1.9;
    vec2 qp = vec2((RIN + 0.25) * cos(ang), (RIN + 0.25) * sin(ang) * ci);
    float dd = length(q - qp) * R;
    float hid = step(0.0, qp.y) * (1.0 - smoothstep(0.9, 1.08, length(qp)));
    sparks += vec3(1.0, 0.93, 0.82) * exp(-dd * dd * 0.12) * fl * 1.6 * (1.0 - hid);
  }

  // the shadow: dark, its edge soft (the light falls off into it rather than stopping at a line)
  float shadow = 1.0 - smoothstep(0.8, 1.02, r);
  float outside = smoothstep(0.96, 1.03, r);

  vec3 light = (sky + (dsc * (1.0 - near) + top + bot) * lightIn) * outside + ring * lightIn + dsc * near * lightIn + sparks * lightIn;
  light = 1.0 - exp(-light * 1.35);              // a soft shoulder: no clipping to white, no bloom
  float aS = shadow * smoothstep(0.0, 0.35, g) * 0.96;
  outColor = vec4(vec3(0.004, 0.006, 0.014) * aS + light, aS);
}`;

export function createBlackHole({ still = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'xs-bh';
  canvas.setAttribute('aria-hidden', 'true');
  let gl = null;
  try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch { gl = null; }
  if (!gl) return null;

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) { console.warn('[experience] black hole shader failed', err && err.message); return null; }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  const U = Object.fromEntries(['uRes', 'uTime', 'uGrow', 'uR'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const stats = { ms: null, frames: 0 };
  let query = null;

  let dpr = 1;
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(SIZE * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
  }

  let g = 0, from = 0, to = 0, t0 = 0, dur = 1, raf = 0, host = null, onDone = null;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const start = performance.now();

  function draw(now) {
    if (timer && query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        stats.ms = stats.ms == null ? ms : stats.ms * 0.9 + ms * 0.1;
      }
      gl.deleteQuery(query); query = null;
    }
    const q = timer && !query ? gl.createQuery() : null;
    if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, still ? 4.0 : (now - start) / 1000);
    gl.uniform1f(U.uGrow, g);
    gl.uniform1f(U.uR, R_PX * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (q) { gl.endQuery(timer.TIME_ELAPSED_EXT); query = q; }
    stats.frames++;
  }
  function frame(now) {
    raf = 0;
    if (dur > 0 && g !== to) {
      const k = Math.min(1, (now - t0) / dur);
      g = from + (to - from) * ease(k);
      if (k >= 1) g = to;
    }
    draw(now);
    if (g === to && to === 0) { const f = onDone; onDone = null; if (f) f(); return; }
    if (!still) raf = requestAnimationFrame(frame);
  }
  function animate(target, ms) {
    from = g; to = target; t0 = performance.now(); dur = ms;
    if (still) { g = target; dur = 0; }
    if (!raf) raf = requestAnimationFrame(frame);
  }

  return {
    canvas, stats,
    /** Grow out of the star in this host (a .xs-node); moving to another star starts again from nothing. */
    show(hostEl) {
      size();
      if (host !== hostEl) { g = 0; hostEl.prepend(canvas); host = hostEl; }
      onDone = null;
      canvas.classList.add('is-on');
      animate(1, GROW_MS);
    },
    /** Collapse back into the star, then leave the page and stop. */
    hide() {
      if (!host) return;
      canvas.classList.remove('is-on');
      onDone = () => { cancelAnimationFrame(raf); raf = 0; canvas.remove(); host = null; };
      if (still) { g = 0; onDone(); return; }
      animate(0, COLLAPSE_MS);
    },
    destroy() {
      cancelAnimationFrame(raf); raf = 0; canvas.remove(); host = null;
      try { if (query) gl.deleteQuery(query); gl.deleteProgram(prog); gl.deleteBuffer(buf); const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch { /* gone */ }
    },
  };
}
