// ─────────────────────────────────────────────────────────────────────────────
//  The built painted cove — the land (js/world/painted/land.js, v11b, cove builder).
//  Three height fields baked by tools/cove_painted_land.py from 36's composition: the far coastal range
//  (kept for heightAt only, not drawn: ranges.js draws 36's receding ridges now), the stepped headland (grassy terraces, rock fronts,
//  a dark rock skirt at the water) and the near cliff (a 20 m block with a sheer right face and the grassy
//  top where the tree stands, the bushy hill behind rising to the overhang).
//  Rock: weathered facets from an irregular (Voronoi) cell field, each its own tilt and value, cracks along
//  some borders, scrub in the ledges whose tops turn up (36's lilac-grey cliff; never a block grid).
//  Material: real rock photography (Poly Haven cliff_side, CC0) mapped tri-planar on steep faces, softened
//  by distance (mip bias) and graded to the painting; terraces and slopes carry grass / scrub tones broken
//  by noise; everything through the shared light and air (common.js).
//    createLand(THREE, opts) → Promise<{ group, heightAt(piece, x, d), dispose() }>
// ─────────────────────────────────────────────────────────────────────────────
import { COMMON_GLSL } from './common.js';

const DIR = 'assets/cove-painted/';

const VERT = /* glsl */`
attribute float aAO;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAO;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vAO = aAO;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D uRock, uRockN;
uniform float uPiece;          // 0 far, 1 mid, 2 near
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vAO;
${COMMON_GLSL}

vec3 triRock(vec3 p, vec3 n, float scale, float bias) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= dot(w, vec3(1.0));
  vec3 a = texture2D(uRock, p.zy * scale, bias).rgb;
  vec3 b = texture2D(uRock, p.xz * scale, bias).rgb;
  vec3 c = texture2D(uRock, p.xy * scale, bias).rgb;
  return a * w.x + b * w.y + c * w.z;
}

// weathered rock facets: an irregular (Voronoi) cell field, taller than wide like 36's jointed cliff but never a
// grid — each cell is a facet with its own tilt; cracks open only along some of the borders.
// → (facet tilt xy, crack 0..1, cell hash)
vec4 facets(vec2 q) {
  vec2 ip = floor(q), fp = fract(q);
  float f1 = 8.0, f2 = 8.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(hash12(ip + g), hash12(ip + g + 19.7));
    vec2 r = g + o - fp;
    float dd = dot(r, r);
    if (dd < f1) { f2 = f1; f1 = dd; id = ip + g; } else if (dd < f2) { f2 = dd; }
  }
  float border = sqrt(f2) - sqrt(f1);
  float h = hash12(id + 3.3);
  vec2 tilt = vec2(hash12(id + 17.3), hash12(id + 41.9)) - 0.5;
  float open = step(0.3, hash12(id + 7.7));
  float crack = (1.0 - sstep(0.0, 0.09, border)) * open;
  return vec4(tilt * (0.45 + 0.9 * h), crack, h);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 p = vWorld;
  if (uPiece < 0.5) {
    // the far range: soft blue ridges, the spurs facing the afterglow lighter, the gullies cooler; mist lies in
    // the low ground and between the ridges (36's layered range). (Its own short path: no rock / bush work.)
    float spur = sstep(-0.2, 0.5, n.x) * sstep(0.2, 0.7, 1.0 - n.y);
    vec3 fc = shade(vec3(0.12, 0.155, 0.235) * (0.7 + 0.6 * spur), n, vAO, 0.3);
    float mist = max(1.0 - sstep(15.0, 160.0, p.y + 60.0 * (fbm3(p.xz * 0.002) - 0.5)), sstep(0.85, 0.45, vAO) * 0.8) * 0.55;
    fc = mix(fc, hazeColor(normalize(p - cameraPosition)) * 1.08, mist);
    gl_FragColor = vec4(applyAir(fc, p, cameraPosition, 0.25), 1.0);
    return;
  }
  float dist = length(p - cameraPosition);
  float slope = 1.0 - n.y;                                  // 0 flat … 1 vertical
  float nz = fbm3(p.xz * (uPiece < 0.5 ? 0.004 : uPiece < 1.5 ? 0.06 : 0.18));
  float rockness = sstep(0.36, 0.62, slope + (nz - 0.5) * 0.4);
  if (uPiece < 0.5) rockness = sstep(0.35, 0.75, slope + (nz - 0.5) * 0.5);
  // rock: photographic grain under 36's cool blue-greys, stepped into jointed blocks whose facets catch the
  // western sky differently (lit tops and right faces, shadowed undersides), dark cracks between them
  float scale = uPiece < 0.5 ? 0.004 : uPiece < 1.5 ? 0.05 : 0.09;
  vec3 rk = triRock(p, n, scale, uPiece < 0.5 ? 2.0 : 1.2);
  float rl = luma(rk);
  float bs = uPiece < 1.5 ? 0.11 : 0.3;                      // facets: ~9 m on the headland, ~3 m on the near cliff
  vec2 bq = vec2(p.x * 0.7 - p.z * 0.7, p.y * 0.85) * bs;
  bq += vec2(fbm3(p.yz * bs * 0.5), fbm3(p.xy * bs * 0.5 + 4.0)) * 1.3;   // warped: no straight seams
  vec4 bk = facets(bq);
  vec4 bk2 = facets(bq * 2.6 + 5.1);
  float crack = bk.z * 0.8 + bk2.z * 0.35;
  float steep = sstep(0.4, 0.75, slope);
  vec3 nb = normalize(n + (vec3(bk.x, bk.y * 0.9 + 0.12, -bk.x * 0.4) * 0.85 + vec3(bk2.x, bk2.y, 0.0) * 0.35) * rockness * steep);
  // 36's lilac-grey stone, each facet its own value (weathered, stained), darker in the cracks
  float fv = 0.8 + 0.4 * bk.w + 0.2 * (bk2.w - 0.5);
  vec3 rock = mix(vec3(0.11, 0.125, 0.175), vec3(0.27, 0.28, 0.34), sstep(0.15, 0.7, rl)) * fv * (1.0 - 0.55 * crack * steep);
  // ledges: facets whose top turns up hold scrub and moss (36's vegetation in the cliff's ledges)
  float ledge = sstep(0.35, 0.75, nb.y) * steep * sstep(0.45, 0.7, fbm3(p.xy * 0.4 + 2.0) + 0.15 * bk.w);
  // vegetation: scrub and bush masses (mounds with lit crowns, dark pockets between), 36's deep green-teal
  float g = fbm(p.xz * (uPiece < 1.5 ? 0.08 : 0.22));
  float bf = uPiece < 1.5 ? 0.3 : 0.5;
  float bush = fbm3(p.xz * bf + 3.7);
  float bdx = fbm3((p.xz + vec2(0.6, 0.0)) * bf + 3.7) - bush, bdz = fbm3((p.xz + vec2(0.0, 0.6)) * bf + 3.7) - bush;
  vec3 nv = normalize(n + vec3(-bdx, 0.0, bdz) * 9.0 * (1.0 - rockness));
  float bm = sstep(0.4, 0.66, bush);
  vec3 veg = mix(vec3(0.026, 0.044, 0.048), vec3(0.07, 0.095, 0.092), sstep(0.3, 0.75, g));
  veg = mix(veg * 0.5, veg * 1.5, bm * sstep(0.2, 0.9, n.y));
  vec3 alb = mix(veg, rock, rockness);
  alb = mix(alb, mix(vec3(0.035, 0.055, 0.055), vec3(0.075, 0.1, 0.09), sstep(0.4, 0.8, g)), ledge * rockness * 0.85);
  n = normalize(mix(nv, nb, rockness));
  // wet dark rock at the water line
  alb = mix(alb, vec3(0.04, 0.05, 0.066), sstep(2.5, 0.0, p.y) * (uPiece > 0.5 ? 1.0 : 0.0));
  float ao = vAO * mix(0.7 + 0.35 * bm, 0.8 + 0.4 * rl, rockness) * (1.0 - 0.35 * crack * rockness);
  float wrap = mix(0.45, 0.2, rockness);
  vec3 col = shade(alb, n, ao, wrap);
  col = applyAir(col, p, cameraPosition, 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

async function loadBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Uint16Array(await r.arrayBuffer());
}

export async function createLand(THREE, { rock, rockN, step = { far: 2, mid: 1, near: 1 } } = {}) {
  const meta = await (await fetch(DIR + 'land.json')).json();
  const group = new THREE.Group();
  group.name = 'land';
  const fields = {};
  const mats = [];
  const pieces = ['far', 'mid', 'near'];
  await Promise.all(pieces.map(async (name, pi) => {
    const m = meta[name];
    const raw = await loadBin(DIR + m.file);
    const s = step[name] || 1;
    const nx = Math.floor((m.nx - 1) / s) + 1, nd = Math.floor((m.nd - 1) / s) + 1;
    const H = new Float32Array(m.nx * m.nd);
    for (let i = 0; i < H.length; i++) H[i] = m.lo + (raw[i] / 65535) * (m.hi - m.lo);
    fields[name] = { m, H };
    const pos = new Float32Array(nx * nd * 3);
    const ao = new Float32Array(nx * nd);
    const dx = (m.x1 - m.x0) / (m.nx - 1), dd = (m.d1 - m.d0) / (m.nd - 1);
    const hAt = (i, j) => H[Math.min(m.nd - 1, Math.max(0, j)) * m.nx + Math.min(m.nx - 1, Math.max(0, i))];
    for (let j = 0; j < nd; j++) {
      for (let i = 0; i < nx; i++) {
        const si = i * s, sj = j * s, k = j * nx + i;
        pos[k * 3] = m.x0 + si * dx;
        pos[k * 3 + 1] = hAt(si, sj);
        pos[k * 3 + 2] = -(m.d0 + sj * dd);
        // cheap sky visibility: how far the point sits below its neighbourhood (concave → darker)
        let acc = 0, cnt = 0;
        for (const r of [3, 9, 24]) {
          for (let a = 0; a < 8; a++) {
            const ang = a * Math.PI / 4;
            const oi = Math.round(Math.cos(ang) * r), oj = Math.round(Math.sin(ang) * r);
            const dh = hAt(si + oi, sj + oj) - hAt(si, sj);
            const horiz = Math.hypot(oi * dx, oj * dd);
            acc += Math.max(0, Math.atan2(dh, horiz)); cnt++;
          }
        }
        ao[k] = Math.max(0.25, 1 - (acc / cnt) / 0.9);
      }
    }
    const idx = [];
    for (let j = 0; j < nd - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      // skip cells fully under the sea (the water covers them)
      const lo = Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]);
      if (lo < -1.5) continue;
      idx.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
    geo.setIndex(nx * nd > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uRock: { value: rock }, uRockN: { value: rockN }, uPiece: { value: pi }, uTime: { value: 0 } },
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `land ${name}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10 - pi;
    if (name === 'far') mesh.visible = false;   // drawn by ranges.js now (kept for heightAt)
    group.add(mesh);
  }));

  function heightAt(name, x, d) {
    const f = fields[name];
    if (!f) return 0;
    const { m, H } = f;
    const u = ((x - m.x0) / (m.x1 - m.x0)) * (m.nx - 1), v = ((d - m.d0) / (m.d1 - m.d0)) * (m.nd - 1);
    const i = Math.max(0, Math.min(m.nx - 2, Math.floor(u))), j = Math.max(0, Math.min(m.nd - 2, Math.floor(v)));
    const fu = Math.min(1, Math.max(0, u - i)), fv = Math.min(1, Math.max(0, v - j));
    const a = H[j * m.nx + i], b = H[j * m.nx + i + 1], c = H[(j + 1) * m.nx + i], e = H[(j + 1) * m.nx + i + 1];
    return (a + (b - a) * fu) * (1 - fv) + (c + (e - c) * fu) * fv;
  }

  return {
    group, heightAt, meta,
    setTime(t) { for (const m of mats) m.uniforms.uTime.value = t; },
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); mats.forEach((m) => m.dispose()); },
  };
}
