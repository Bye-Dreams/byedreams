// Recorded ambience beds: a reusable engine that turns short recorded clips into endless, contained,
// gust-following layers. Used by the Notes and Contact scene beds (audio-notes-bed.js, audio-contact-bed.js);
// the classic and painted coves keep their own sound.
//
//   createRecBed(target, { layer, layers, calm, ebb, seed, only, destination, log }) ->
//     { enable(on, now), gusts(g, now), bigBlow(b, now), tick(now), stop(), ready(), state(), active }
//   target   a SoundGraph (audio-graph.js: the bed is placed on its layer `layer`, so the scene cross-fade,
//            the Ambient switch and the ambience slider govern it) or a bare (Offline)AudioContext (then the
//            bed connects to `destination`, default ctx.destination).
//   gusts(g, now)   g = 0..1 (a number, or { layerId: 0..1 } per layer), about 10 times a second
//   bigBlow(b, now) b = 0..1, an occasional big wind blow (Contact); lifts the layers a little more, never
//                   past their caps, and ends a calm early
//   peaks(p, now)   p = 0..1 (a number, or { layerId: 0..1 }): how much of a big gust / swell is passing now
//                   (Contact, Part Q: the visual wind's swell × gust); lifts layers with lift.peakDb past
//                   their caps by up to peakDb. Applied on the next gusts() call (call it just before).
//   tick(now)       grain scheduling (call every frame; SoundGraph.tick calls its systems' tick) + the
//                   delayed stop STOP_AFTER s after enable(false), as the other scene beds
//   ready()         Promise: every clip of the built layers is decoded (offline previews await it)
//   state()         { calm: 0..1, phase, ebb: 0..1, ebbPhase, gust, blow, layers: { id: gain } } (previews and debugging)
//   opts.only = [layer ids] builds just those (stems); opts.log = [] collects [layer, when, file, start, dur] per grain
//
// One layer = one sound (leaves, grass, breeze) from one or more recordings:
//   files    [{ url, segments: [[a, b], ...] (s, clean material inside the clip), gainDb, hpfHz, weight }]
//            each grain plays one file; a grain picks another file with probability `switchP` (default
//            0.5), so a layer rotates between its recordings as well as wandering inside each.
//   grain    [min, max] s per grain; xfade s (equal-power sin / cos cross-fade between grains, ~2-3 s)
//   rate     decode sample rate (memory: a clip is kept as 16-bit PCM at this rate, ~128 kB/s stereo at 32 kHz)
//   comp     DynamicsCompressorNode settings (gentle: knee, low ratio); a make-up trim undoes Web Audio's
//            automatic make-up gain so material under the threshold passes at unity
//   lift     { rangeDb, curve, capDb, blowDb, rise, fall, tauUp, tauDown }: gain = level · dB(min(capDb,
//            rangeDb · g^curve + blowDb · blow) − rangeDb). So `level` is the gain at g = 1 with no blow,
//            the calm floor sits rangeDb under it, and no gust or blow lifts it more than capDb over the
//            floor. The gust itself is rate-limited (rise / fall s for 0 → 1) before the curve, then glides
//            (tauUp / tauDown): there is no step and no sudden burst.
//            peakDb (optional, Part Q): extra dB on top, ABOVE the cap, scaled by the bed's peak signal
//            (peaks(p, now) below, 0..1, rate-limited by peakRise / peakFall s): the bigger gusts and swells come
//            through louder while the floor (g = 0, p = 0) and the lulls stay where they are
//   lp       { closed, open } Hz: a gentle low-pass (Q 0.6) that opens with the gust (log-spaced)
//   calm     'out' = this layer fades to silence in a calm (the breeze); a number = dB it drops by in a
//            calm (leaves and grass: quiet, not gone)
//   ebb      dB this layer sinks by during an ebb (opts.ebb below; omitted = it does not ebb)
//   level    linear output level (calibrated offline, dev/sound-lab/recbed-lab.js)
// Calm stretches (opts.calm = { every: [a, b], last: [a, b], fadeOut, fadeIn, breakGust, minHold, first }):
// now and then (every a..b s, irregular) the breeze fades out over fadeOut s, stays out last a..b s, then
// fades back over fadeIn s; the leaves and grass go quiet with it. A gust over breakGust (after minHold s
// of calm) or a big blow brings everything back early. The calm curve is a smoothstep of a linear ramp
// applied through short glides: no audible step.
// Ebbs (opts.ebb = { first: [a, b], every: [a, b], last: [a, b], fadeOut, fadeIn }; owner 2026-11-22, Part H: "the
// background wind sound can be a bit too 'much' sometimes, like it doesn't need to always be so constant"): on
// top of the short calm breaths, now and then (every a..b s) a LONGER quieter spell: over fadeOut s each layer
// sinks by its own `ebb` dB (layer spec; the breeze about −10 dB, never out), holds last a..b s, then rises back
// over fadeIn s. A big blow ends an ebb early; no short calm starts while an ebb is under way (they would stack).
//
// Nothing is fetched until the first enable(true). The compressed clip bytes stay cached after stop()
// (a few MB); the decoded PCM is dropped with the layers.
import { mulberry32 } from '../lib/util.js';

const STOP_AFTER = 4;     // s after disable: the layers stop (no CPU while the scene is down), as audio-scenes.js
const LOOKAHEAD = 3;      // s: grains are scheduled this far ahead
const FADE_TAU = 0.5;     // enable / disable fade of the bed's own output (on top of the graph's layer fade)
const CURVE_N = 33;
const SIN = new Float32Array(CURVE_N), COS = new Float32Array(CURVE_N);
for (let i = 0; i < CURVE_N; i++) { SIN[i] = Math.sin((Math.PI / 2) * i / (CURVE_N - 1)); COS[i] = Math.cos((Math.PI / 2) * i / (CURVE_N - 1)); }

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
const dB = (d) => Math.pow(10, d / 20);
const smooth = (k) => k * k * (3 - 2 * k);
// Web Audio's compressor adds (1 / fullRangeGain)^0.6 of make-up gain; this trim undoes it (as audio-graph.js)
const makeupTrim = (threshold, ratio) => Math.pow(10, (0.6 * threshold * (1 - 1 / ratio)) / 20);

const BYTES = new Map();  // absolute url -> Promise<ArrayBuffer> (compressed, kept for re-entry)
function fetchBytes(url) {
  if (!BYTES.has(url)) {
    const p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.arrayBuffer(); });
    p.catch(() => BYTES.delete(url));
    BYTES.set(url, p);
  }
  return BYTES.get(url);
}

// decode at `rate` (an OfflineAudioContext resamples while decoding) and keep 16-bit PCM per channel
async function decodeClip(ctx, url, rate) {
  const bytes = await fetchBytes(url);
  let buf;
  try { buf = await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes.slice(0)); }
  catch { buf = await ctx.decodeAudioData(bytes.slice(0)); }
  const n = buf.length, chs = [];
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)), q = new Int16Array(n);
    for (let i = 0; i < n; i++) { const v = d[i] * 32767; q[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v; }
    chs.push(q);
  }
  return { rate: buf.sampleRate, n, chs };
}

export function createRecBed(target, opts = {}) {
  const graph = target && typeof target.place === 'function' && target.ctx ? target : null;
  const ctx = graph ? graph.ctx : target;
  // independent random streams per layer and for the calm clock (a stem render matches its layer in the mix)
  const rng = (salt) => (opts.seed != null ? mulberry32((opts.seed * 7919 + salt) >>> 0) : Math.random);
  const salt = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 17);
  const calmRand = rng(1);
  const between = ([a, b], r = calmRand) => a + (b - a) * r();
  const specs = (opts.layers || []).filter((l) => !opts.only || opts.only.includes(l.id));
  const calmCfg = opts.calm || null;
  const base = typeof document !== 'undefined' ? document.baseURI : (typeof location !== 'undefined' ? location.href : undefined);

  let built = null, on = false, offAt = 0, gen = 0, blow = 0, peak = 0, lastNow = 0, lastMean = 0;
  // calm: k 0 (wind) .. 1 (calm); phase 'wind' | 'out' (fading out / holding) | 'back' (fading back)
  const calm = { k: 0, phase: 'wind', next: Infinity, holdUntil: 0, since: 0 };
  // ebb: the longer quieter spells, the same shape on their own slower clock
  const ebbCfg = opts.ebb || null, ebbRand = rng(2);
  const ebb = { k: 0, phase: 'wind', next: Infinity, holdUntil: 0 };

  function gain(v = 1) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function biquad(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

  function build() {
    const out = gain(0), nodes = [out];
    if (graph) nodes.push(...graph.place(opts.layer, out, { pan: 0 }).nodes);
    else out.connect(opts.destination || ctx.destination);
    const myGen = ++gen;
    const layers = specs.map((s) => {
      const c = { threshold: -30, knee: 12, ratio: 2.5, attack: 0.08, release: 0.6, ...(s.comp || {}) };
      const input = gain(1), comp = ctx.createDynamicsCompressor();
      for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) comp[k].value = c[k];
      const trim = gain(makeupTrim(c.threshold, c.ratio));
      const lp = s.lp ? biquad('lowpass', s.lp.closed, 0.6) : null;
      const amp = gain(0);
      let n = input.connect(comp).connect(trim);
      if (lp) n = n.connect(lp);
      n.connect(amp).connect(out);
      nodes.push(input, comp, trim, amp, ...(lp ? [lp] : []));
      const L = { s, rand: rng(salt(s.id)), input, lp, amp, clips: s.files.map(() => null), file: -1, nextAt: 0, recent: [], live: new Set(), g: 0, p: 0, target: 0 };
      L.loads = s.files.map((f, i) => decodeClip(ctx, new URL(f.url, base).href, s.rate || 32000).then((clip) => {
        if (built && gen === myGen) L.clips[i] = clip;
      }, (e) => { console.warn('[recbed] could not load', f.url, e && e.message); }));
      return L;
    });
    built = { out, nodes, layers };
    calm.k = 0; calm.phase = 'wind'; calm.next = calmCfg ? lastNow + between(calmCfg.first || calmCfg.every) : Infinity;
    ebb.k = 0; ebb.phase = 'wind'; ebb.next = ebbCfg ? lastNow + between(ebbCfg.first || ebbCfg.every, ebbRand) : Infinity;
  }

  // one grain of layer L from `when`: a random clean stretch of one of its clips, faded in and out
  function grain(L, when) {
    const rand = L.rand;
    const s = L.s, xf = s.xfade || 2.5, ready = L.clips.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    if (!ready.length) return false;
    let fi = L.file;
    if (fi < 0 || !L.clips[fi] || (ready.length > 1 && rand() < (s.switchP ?? 0.5))) {
      const pool = ready.filter((i) => i !== L.file || ready.length === 1);
      const w = pool.map((i) => s.files[i].weight ?? 1), sum = w.reduce((a, b) => a + b, 0);
      let r = rand() * sum; fi = pool[pool.length - 1];
      for (let j = 0; j < pool.length; j++) { r -= w[j]; if (r <= 0) { fi = pool[j]; break; } }
    }
    const f = s.files[fi], clip = L.clips[fi];
    const segs = f.segments.map(([a, b]) => [a, Math.min(b, clip.n / clip.rate)]).filter(([a, b]) => b - a > 2 * xf + 1);
    if (!segs.length) return false;
    const total = segs.reduce((p, [a, b]) => p + (b - a), 0);
    let dur = between(s.grain || [14, 26], rand), start = 0, seg = segs[0];
    for (let tries = 0; tries < 10; tries++) {
      let r = rand() * total; seg = segs[segs.length - 1];
      for (const sg of segs) { if (r <= sg[1] - sg[0]) { seg = sg; break; } r -= sg[1] - sg[0]; }
      const d = Math.min(dur, seg[1] - seg[0]);
      start = seg[0] + rand() * (seg[1] - seg[0] - d);
      if (!L.recent.some(([rf, rs]) => rf === fi && Math.abs(rs - start) < d * 0.8) || tries === 9) { dur = d; break; }
    }
    L.recent.push([fi, start]); if (L.recent.length > 4) L.recent.shift();
    if (opts.log) opts.log.push([s.id, +when.toFixed(3), fi, +start.toFixed(2), +dur.toFixed(2)]);
    L.file = fi;
    const i0 = Math.floor(start * clip.rate), len = Math.floor(dur * clip.rate);
    const buf = ctx.createBuffer(2, len, clip.rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c), q = clip.chs[c];
      for (let i = 0; i < len; i++) d[i] = q[i0 + i] * 3.0518509e-5;
    }
    const src = ctx.createBufferSource(); src.buffer = buf;
    const chain = [src];
    if (f.hpfHz) chain.push(biquad('highpass', f.hpfHz, 0.5412), biquad('highpass', f.hpfHz, 1.3066));   // 4th-order Butterworth
    const env = gain(0), fg = gain(dB(f.gainDb || 0));
    chain.push(fg, env);
    for (let j = 0; j < chain.length - 1; j++) chain[j].connect(chain[j + 1]);
    env.connect(L.input);
    env.gain.setValueCurveAtTime(SIN, when, xf);
    env.gain.setValueCurveAtTime(COS, when + dur - xf, xf);
    src.start(when);
    L.live.add(src);
    src.onended = () => { L.live.delete(src); for (const n of chain) { try { n.disconnect(); } catch { /* gone */ } } };
    L.nextAt = when + dur - xf;
    return true;
  }

  function schedule(now) {
    if (!built) return;
    for (const L of built.layers) {
      if (L.nextAt < now) L.nextAt = now + 0.05;            // first grain, or resumed after a stall
      let guard = 0;
      while (L.nextAt < now + LOOKAHEAD && guard++ < 4) if (!grain(L, L.nextAt)) break;
    }
  }

  function stepCalm(now, g) {
    if (!calmCfg) return;
    const dt = Math.min(0.5, Math.max(0, now - lastNow));
    if (calm.phase === 'wind' && now >= calm.next && ebb.phase !== 'wind') calm.next = now + 1;   // no breath inside an ebb
    if (calm.phase === 'wind' && now >= calm.next) {
      calm.phase = 'out'; calm.since = now;
      calm.holdUntil = now + calmCfg.fadeOut + between(calmCfg.last);
    }
    if (calm.phase === 'out') {
      const broke = (now - calm.since > (calmCfg.minHold ?? 4) && g > calmCfg.breakGust) || blow > 0.3;
      calm.k = Math.min(1, calm.k + dt / calmCfg.fadeOut);
      if (now >= calm.holdUntil || broke) calm.phase = 'back';
    } else if (calm.phase === 'back') {
      calm.k = Math.max(0, calm.k - dt / calmCfg.fadeIn);
      if (calm.k === 0) { calm.phase = 'wind'; calm.next = now + between(calmCfg.every); }
    }
  }

  function stepEbb(now) {
    if (!ebbCfg) return;
    const dt = Math.min(0.5, Math.max(0, now - lastNow));
    if (ebb.phase === 'wind' && now >= ebb.next && calm.phase === 'wind') {
      ebb.phase = 'out';
      ebb.holdUntil = now + ebbCfg.fadeOut + between(ebbCfg.last, ebbRand);
    }
    if (ebb.phase === 'out') {
      ebb.k = Math.min(1, ebb.k + dt / ebbCfg.fadeOut);
      if (now >= ebb.holdUntil || blow > 0.3) ebb.phase = 'back';
    } else if (ebb.phase === 'back') {
      ebb.k = Math.max(0, ebb.k - dt / ebbCfg.fadeIn);
      if (ebb.k === 0) { ebb.phase = 'wind'; ebb.next = now + between(ebbCfg.every, ebbRand); }
    }
  }

  function apply(gIn, now) {
    if (!built) return;
    const dt = Math.min(0.5, Math.max(0, now - lastNow));
    const vals = typeof gIn === 'number' ? null : (gIn || {});
    const mean = vals ? (Object.values(vals).reduce((a, b) => a + clamp01(b), 0) / Math.max(1, Object.keys(vals).length)) : clamp01(gIn);
    stepCalm(now, mean);
    stepEbb(now);
    lastMean = mean;
    const ks = smooth(calm.k), ke = smooth(ebb.k);
    for (const L of built.layers) {
      const s = L.s, lf = { rangeDb: 6, curve: 1.5, capDb: 6, blowDb: 0, rise: 1.5, fall: 3, tauUp: 0.6, tauDown: 0.9, peakDb: 0, peakRise: 2, peakFall: 4, ...(s.lift || {}) };
      const g = vals ? clamp01(vals[s.id] ?? mean) : mean;
      // rate-limited gust: 0 → 1 takes at least `rise` s, 1 → 0 `fall` s
      L.g += Math.max(-dt / lf.fall, Math.min(dt / lf.rise, g - L.g));
      let liftDb = Math.min(lf.capDb, lf.rangeDb * Math.pow(clamp01(L.g), lf.curve) + lf.blowDb * blow);
      if (lf.peakDb) {
        const p = typeof peak === 'number' ? peak : clamp01((peak || {})[s.id] ?? 0);
        L.p += Math.max(-dt / lf.peakFall, Math.min(dt / lf.peakRise, p - L.p));
        liftDb += lf.peakDb * smooth(clamp01(L.p));
      }
      let v = (s.level ?? 1) * dB(liftDb - lf.rangeDb);
      v *= s.calm === 'out' ? 1 - ks : dB((s.calm || 0) * ks);
      if (s.ebb) v *= dB(s.ebb * ke);
      // during a calm breath the gain follows the (short) fade closely; otherwise the usual glides
      L.amp.gain.setTargetAtTime(v, now, calm.phase !== 'wind' ? 0.15 : v > L.target ? lf.tauUp : lf.tauDown);
      L.target = v;
      if (L.lp) {
        const open = clamp01(Math.max(L.g, blow, L.p) * (1 - 0.5 * ks));
        L.lp.frequency.setTargetAtTime(s.lp.closed * Math.pow(s.lp.open / s.lp.closed, open), now, 0.5);
      }
    }
  }

  let lastG = 0;
  const api = {
    enable(next, now = ctx.currentTime) {
      on = !!next;
      if (on && !built) { lastNow = now; build(); }
      if (!built) return;
      built.out.gain.cancelScheduledValues(now);
      built.out.gain.setTargetAtTime(on ? 1 : 0, now, FADE_TAU);
      if (on) schedule(now); else offAt = now;
    },
    gusts(g, now = ctx.currentTime) {
      if (!built) return;
      lastG = g;
      apply(g, now);
      lastNow = now;
      schedule(now);
    },
    bigBlow(b, now = ctx.currentTime) {
      blow = clamp01(+b || 0);
      if (built) { apply(lastG, now); lastNow = now; }
    },
    peaks(p) {
      peak = typeof p === 'number' ? clamp01(p) : (p && typeof p === 'object' ? p : 0);
    },
    tick(now = ctx.currentTime) {
      if (!built) return;
      if (!on && now - offAt > STOP_AFTER) { api.stop(); return; }
      schedule(now);
    },
    stop() {
      if (!built) return;
      gen++;
      for (const L of built.layers) for (const src of L.live) { try { src.stop(); } catch { /* not started */ } }
      for (const n of built.nodes) { try { n.disconnect(); } catch { /* gone */ } }
      built = null;
    },
    ready() { return built ? Promise.all(built.layers.flatMap((L) => L.loads)) : Promise.resolve(); },
    state() {
      return { calm: +calm.k.toFixed(3), phase: calm.phase, ebb: +ebb.k.toFixed(3), ebbPhase: ebb.phase, gust: lastMean, blow, peak: built ? +(built.layers.reduce((m, L) => Math.max(m, L.p), 0)).toFixed(3) : 0, layers: built ? Object.fromEntries(built.layers.map((L) => [L.s.id, +L.target.toExponential(3)])) : {} };
    },
    get active() { return !!built; },
  };
  return api;
}
