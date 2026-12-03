// Cove soundscape: the painted cove's surf, read for the sound (v11 pass 2, shell fix round 1).
//
// The built painted cove publishes its surf clock (env.uniforms.uWave + uWaveCycle) and one 'shore'
// wave:break per cycle from a fixed point; it never says when a crest hits one of its rocks. The sound
// does not need it to: the cove's water is a pure function of that clock (js/world/water-waves.js) and
// of its baked travel-time field τ (assets/cove-painted/land.json 'tau', the same field the sea shader
// samples), so crest m reaches a point P exactly τ(P) seconds before it reaches the waterline, at scene
// time crestTime(m) − τ(P). This module reads the cove's own layout and τ once and derives, frame by
// frame and in step with the picture:
//   · rock hits — every rock standing in water (≥ 4 of 16 samples on a ring around it are sea) is hit
//     when the crest reaches its seaward face; a hit throws spray (kind 'rock') only when that crest's
//     section is high enough there (h = crestStrength(m) · (1 + crestVariation(x, z, m)), the shader's own
//     terms; ≥ 0.72 for the near rock in the inner surf, ≥ 0.82 for the far reef), and only ONE rock per
//     crest splashes (the one that rises furthest over its threshold, the near rock counted double), so it
//     is never a volley: about 2 near splashes and 1.5 faint far ones a minute (offline count over 400 crests);
//   · the waterline (land.json 'shore', the mean waterline) for the swash voices, when the cove does not
//     publish env.shoreline;
//   · crest.varAt(x, z, m) and a dense waterline, so the near break is heard where this crest breaks
//     highest along the beach (audio-sea.js anchors), not from one fixed spot.
// If the cove later emits its own 'rock' events, audio.js stops these (no doubles).
//
//   loadPaintedSurf(base?) → Promise<{ shoreline: [[x, 0, z], …], rocks: [{ id, pos, tau, face }],
//                                      crest: { points: [[x, 0, z], …], varAt(x, z, m) } } | null>
//   createSurfEvents(surf) → { step(phase, period, cycle, out = []) → [{ pos, strength, kind: 'rock', id }],
//                              reset() }
//       step() is called every frame with uWave.x, uWave.y and uWaveCycle; it returns the hits whose
//       moment passed since the previous call (none after a jump, a stall or a frozen clock).
import { crestTime, crestStrength, crestVariation, swellClock } from '../world/water-waves.js';

const LAND = 'assets/cove-painted/land.json';
const WET = 0.05;            // s: τ above this is water (τ = 0 on land)
const RING = 16;
const SPLASH = { near: 0.72, far: 0.82 };   // crest height factor at the rock needed for spray (S · (1 + variation))
const NEAR = 60;             // m from the camera: a near rock (the inner surf) rather than the far reef
const MAX_JUMP = 1.0;        // s of scene time between two steps; more = a jump: no hits fired

function field(meta, raw) {
  const f = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) f[i] = meta.lo + (raw[i] / 65535) * (meta.hi - meta.lo);
  return (x, z) => {
    let u = ((x - meta.x0) / (meta.x1 - meta.x0)) * (meta.nx - 1), v = ((-z - meta.d0) / (meta.d1 - meta.d0)) * (meta.nd - 1);
    if (!(u >= 0 && v >= 0 && u <= meta.nx - 1 && v <= meta.nd - 1)) return 0;
    const i = Math.min(meta.nx - 2, Math.floor(u)), j = Math.min(meta.nd - 2, Math.floor(v));
    u -= i; v -= j;
    const a = f[j * meta.nx + i], b = f[j * meta.nx + i + 1], c = f[(j + 1) * meta.nx + i], d = f[(j + 1) * meta.nx + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

export async function loadPaintedSurf(base = '') {
  const meta = await (await fetch(base + LAND)).json();
  if (!meta || !meta.tau || !Array.isArray(meta.rocks)) return null;
  const dir = (base + LAND).replace(/[^/]*$/, '');
  const raw = new Uint16Array(await (await fetch(dir + meta.tau.file)).arrayBuffer());
  const tauAt = field(meta.tau, raw);

  const rocks = [];
  const sites = [];          // every rock (for matching the cove's own 'rock' events): { id, x, z, width, wet, near, surf, y, height }
  for (const r of meta.rocks) {
    if (![r.x, r.y, r.z, r.width, r.height].every(Number.isFinite)) continue;
    const site = { id: r.id, x: r.x, z: r.z, y: r.y, width: r.width, height: r.height, surf: !!r.surf, wet: false, near: Math.hypot(r.x, r.z) < NEAR };
    sites.push(site);
    const rad = r.width / 2 + 1;
    let wet = 0, best = -1, face = null;
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * Math.PI * 2, x = r.x + rad * Math.cos(a), z = r.z + rad * Math.sin(a), t = tauAt(x, z);
      if (t > WET) { wet++; if (t > best) { best = t; face = [r.x + (r.width / 2) * Math.cos(a), r.z + (r.width / 2) * Math.sin(a)]; } }
    }
    if (wet < 4 || !face) continue;                       // on the sand: only the swash laps at it
    site.wet = true;
    const near = site.near;
    rocks.push({ id: r.id, tau: best, pos: [face[0], Math.max(0.3, r.y + r.height * 0.45), face[1]], at: [r.x, r.z], near, thr: near ? SPLASH.near : SPLASH.far });
  }

  const shore = Array.isArray(meta.shore) ? meta.shore.filter((p) => Array.isArray(p) && p.length >= 2).map(([x, d]) => [+x, 0, -d]) : [];
  // a dense waterline (every ~2 m) for the break anchors
  const points = [];
  for (let i = 0; i + 1 < shore.length; i++) {
    const a = shore[i], b = shore[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2));
    for (let k = 0; k < n; k++) points.push([a[0] + ((b[0] - a[0]) * k) / n, 0, a[2] + ((b[2] - a[2]) * k) / n]);
  }
  if (shore.length) points.push(shore[shore.length - 1]);
  return { shoreline: shore, rocks, sites, tau: { meta: meta.tau, raw }, crest: { points, varAt: crestVariation } };
}

// ---------------------------------------------------------------- the cove's own rock events (shell fix r2)
// Since 15:53 the painted cove names its rock hits itself (js/world/painted/index.js: one 'wave:break' kind
// 'rock' per surf rock whose crest is high enough, i.e. a volley of 6–8 within ~0.5 s per crest, the far
// reef first, then the near rock, then the two rocks on the sand). Heard as it is, the first-come gap in
// audio-sea.js kept the faint reef at 118 m and dropped the near crash every time (critic r2). This gate
// makes ONE splash per crest out of that volley, where the spray is seen. Its input on the live page is every
// spray burst the cove draws (audio.js tapSpray), else the cove's 'rock' events, whatever rule they follow:
//   · rocks on the sand ('beach', 'edge': fewer than 4 of 16 ring samples are sea) are dropped: only the
//     swash laps at them;
//   · a rock in the near surf (< 60 m) plays at once, the moment its spray bursts, and closes the crest;
//   · a far reef hit is held for HOLD s (the near rock is reached ~0.5 s after the reef) and plays only if
//     no near hit came; the strongest far one wins. Its lateness is about the sound's own travel time from
//     100+ m (0.3 s), so it still sits on its spray.
// Times are the cove's scene time (env.time), so a slow frame rate does not split one crest into two.
//   createRockGate(surf) → { push(ev, now) → ev to play now | null, poll(now) → ev due | null, stats }
const HOLD = 0.7;            // s: the far-reef hold (one crest's volley spans ≤ 0.5 s)
const CREST_GAP = 3;         // s: a new crest's volley (the swell period is ~11 s)
export function createRockGate(surf) {
  const sites = (surf && surf.sites) || [];
  const stats = { in: 0, sand: 0, near: 0, far: 0, dropped: 0, last: [] };   // last: the latest splashes [id, strength, t]
  const note = (e, t) => { stats.last.push([e.id, +(+e.strength).toFixed(2), +t.toFixed(1)]); if (stats.last.length > 12) stats.last.shift(); return e; };
  let start = -1e9, played = true, pending = null;
  function site(p) {
    let best = null, bd = Infinity;
    for (const s of sites) {
      const d = Math.hypot(p[0] - s.x, p[2] - s.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best && bd < best.width + 3 ? best : null;
  }
  return {
    stats,
    push(ev, now) {
      stats.in++;
      const s = site(ev.pos);
      if (s && !s.wet) { stats.sand++; return null; }
      const near = s ? s.near : Math.hypot(ev.pos[0], ev.pos[2]) < NEAR;
      if (!(now - start < CREST_GAP) || now < start) { start = now; played = false; pending = null; }
      if (played) { stats.dropped++; return null; }
      const e = { ...ev, id: s ? s.id : null };
      if (near) { played = true; if (pending) stats.dropped++; pending = null; stats.near++; return note(e, now); }
      if (pending && pending.strength >= e.strength) { stats.dropped++; return null; }
      if (pending) stats.dropped++;
      pending = e;
      return null;
    },
    poll(now) {
      if (!pending) return null;
      if (now < start) { pending = null; return null; }           // the clock jumped back
      if (now - start < HOLD) return null;
      const e = pending; pending = null; played = true; stats.far++;
      return note(e, now);
    },
  };
}

// The cove's spray-burst rule (js/world/painted/index.js update(): surfRocks, as of 2026-11-21 16:25: surf
// rocks ≥ 4.5 m wide, S > 0.74, k = min(1, (S − 0.6) / 0.5) · min(1.2, width / 5)), mirrored for the OFFLINE
// loudness preview only (audio-preview.js): the live page hears the cove's real bursts (audio.js tapSpray).
// τ as the cove's sea.tauAt(x, d + width·0.3) (clamped grid + extrapolation beyond the far edge).
//   createCoveRockMirror(surf) → { step(t, out = []) → [{ pos, strength, kind: 'rock' }] }
export function createCoveRockMirror(surf) {
  const m = surf && surf.tau && surf.tau.meta, raw = surf && surf.tau && surf.tau.raw;
  if (!m || !raw) return { step: (t, out = []) => out };
  const f = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) f[i] = m.lo + (raw[i] / 65535) * (m.hi - m.lo);
  const tauAt = (x, d) => {
    const u = Math.min(1, Math.max(0, (x - m.x0) / (m.x1 - m.x0))) * (m.nx - 1);
    const v = Math.min(1, Math.max(0, (d - m.d0) / (m.d1 - m.d0))) * (m.nd - 1);
    const i = Math.min(m.nx - 2, Math.floor(u)), j = Math.min(m.nd - 2, Math.floor(v));
    const fu = u - i, fv = v - j;
    const a = f[j * m.nx + i], b = f[j * m.nx + i + 1], c = f[(j + 1) * m.nx + i], e = f[(j + 1) * m.nx + i + 1];
    return (a + (b - a) * fu) * (1 - fv) + (c + (e - c) * fu) * fv + Math.max(0, d - m.d1) / 11.7;
  };
  const rs = (surf.sites || []).filter((r) => r.surf && r.width >= 4.5).map((r) => ({ r, tau: tauAt(r.x, -r.z + r.width * 0.3), last: null,
    at: [r.x, Math.max(0.2, (r.y + r.height) * 0.55), r.z - r.width * 0.25] }));
  const clk = {};
  return {
    step(t, out = []) {
      for (const sr of rs) {
        swellClock(t + sr.tau, clk);
        const n = Math.floor(clk.phi + 0.15);
        if (sr.last !== null && n !== sr.last) {
          const S = crestStrength(n) * (0.75 + 0.5 * Math.abs(Math.sin(n * 12.9898 + sr.r.x)));
          if (S > 0.74) out.push({ pos: sr.at, strength: Math.min(1, (S - 0.6) / 0.5) * Math.min(1.2, sr.r.width / 5), kind: 'rock', id: sr.r.id });
        }
        sr.last = n;
      }
      return out;
    },
  };
}

export function createSurfEvents(surf) {
  let prevT = null;
  const rocks = (surf && surf.rocks) || [];
  // crest m → { r: the one rock it splashes on, s: strength } | null
  const chosen = new Map();
  function choose(m) {
    if (chosen.has(m)) return chosen.get(m);
    let best = null;
    for (const r of rocks) {
      const h = crestStrength(m) * (1 + crestVariation(r.at[0], r.at[1], m));
      if (h < r.thr) continue;
      const score = (h - r.thr) * (r.near ? 2 : 1);
      if (!best || score > best.score) best = { r, score, s: Math.min(1, Math.max(0.3, 0.3 + (h - r.thr) / 0.4)) };
    }
    chosen.set(m, best);
    for (const k of chosen.keys()) if (k < m - 4) chosen.delete(k);
    return best;
  }
  return {
    reset() { prevT = null; },
    step(phase, period, cycle, out = []) {
      if (![phase, period, cycle].every(Number.isFinite) || period <= 0) { prevT = null; return out; }
      const t = crestTime(cycle) + phase * period;       // the cove's scene time (water-waves.js swellClock)
      if (prevT === null || t <= prevT || t - prevT > MAX_JUMP) { prevT = t; return out; }
      for (let m = cycle; m <= cycle + 2; m++) {
        const c = choose(m);
        if (!c) continue;
        const hit = crestTime(m) - c.r.tau;
        if (hit > prevT && hit <= t) out.push({ id: c.r.id, pos: c.r.pos, strength: c.s, kind: 'rock', crest: m });
      }
      prevT = t;
      return out;
    },
  };
}
