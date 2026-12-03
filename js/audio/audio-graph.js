// Cove soundscape: the Web Audio graph, shared by the live site (audio.js) and the offline preview.
//
//   await SoundGraph.prepare(ctx) -> boolean   loads the texture worklet (audio-worklet.js) into this
//                                              context once; false where AudioWorklet is unavailable
//                                              (non-secure origin, very old browser)
//   const g = new SoundGraph(ctx, { seed, data, ir, world, solo, lookahead, worklet })
//     data    : noiseData() buffers (audio-dsp.js; computed in audio-worker.js). With worklet: false it
//               must hold the looped fallback textures too (noiseData(..., { fallback: true })).
//     ir      : coveIRData()
//     world   : { heightAt(x, z), waterline: findWaterline() result, crest? }  (audio.js measures it on env.heightAt;
//               crest: the painted cove's { points, varAt(x, z, m) } from audio-surf.js, for the moving near break)
//     solo    : optional Set of layer names to hear (the others are built but muted; preview only)
//     worklet : the result of prepare(ctx): persistent textures come from the worklet (endless,
//               independent streams) instead of looped buffers
//   g.setTod(day, sunset, night, morning)    time-of-day weights (env.day / sunset / night) + how much of
//                                            the twilight is dawn rather than dusk (0..1, from env.clock)
//   g.setSurf(phase, period, strength, cycle?)  env.uniforms.uWave (x, y, z) every frame; phase null = no water clock;
//                                            cycle = uWaveCycle (v11: the painted cove's crest index, audio-sea.js anchors)
//   g.setWind(gustAt)                        gustAt(x, z) -> 0..1 (env.wind.gustAt), called ~10x per second
//   g.setScene(name, seconds)                v11: which scene is heard (SCENES: 'classic' | 'painted' cove,
//                                            'contact', 'notes', 'experience'); a cross-fade of layer levels,
//                                            the scene beds build / stop themselves (audio-scenes.js)
//   g.setSceneWind(t)                        the scene beds' gusts from the shared wind field (env.time), ~10x/s
//   g.waveBreak(pos, strength, t, kind)      a 'wave:break' event (kind 'rock' | 'shore')
//   g.cue(open, t, scene?)                   the 'section:changed' breath, at the level of the scene it leads to
//                                            (CUE_LEVEL: quieter in the near-silent Notes and Experience)
//   g.setVolumes({ master, ambience, effects })   0..1 sliders, mapped to gain = v^1.5 with smooth ramps
//   g.setOverlay(f)                          0..1 scene coverage by the content overlay (ducks the ambience ≤ 3 dB)
//   g.fadeTo(level, seconds)                 on/off fade (independent of the volumes)
//   g.tick(now)                              envelopes + stochastic events up to now + lookahead
//   g.dispose()
//
// Signal flow
//   texture bank (worklet: one channel per voice) ─► voice filters ─► [air low-pass] ─► pan ─► layer ─► bus
//     └─(pre-pan reverb send)─► layer wet ─► bus wet ─► cove reverb (Convolver, mono in, stereo out) ──┐
//   bus (ambience | effects) dry ──────────────────────────────────────────────────────────────────────┴─► mix
//   mix ─► DC / sub-rumble high-pass ─► safety limiter (−1.5 dBFS) ─► master volume ─► on/off fade ─► out
// A layer's LEVEL scales its dry and wet paths together; a bus volume (env.settings.volumes) scales
// both of its paths, so the reverb always follows the slider of the sound that feeds it.
//
// Spatialisation is static and cheap: the listener never moves (layout.VIEW), so each source's
// azimuth, distance gain and air absorption are computed once (equal-power StereoPanner + gain +
// a low-pass only when it matters) instead of running HRTF panners. place() returns the nodes for a
// source that moves (the breaking bore). Diffuse beds come from independent left / right streams.
//
// One-shot voices are budgeted (MAX_VOICES overall + a per-layer cap) and every node of a voice is
// stopped and disconnected when its sources end. Slow movement (gusts, swells, fire flicker, the surf
// envelopes) is AudioParam automation scheduled from tick() / the world setters, never LFO
// oscillators, and no filter frequency is automated on persistent voices (spectral motion = cross-
// fading fixed filters).
import { mulberry32 } from '../lib/util.js';
import { makeBuffers, makeIRBuffer } from './audio-dsp.js';
import { spatial, distanceGain } from './audio-space.js';
import { createSea } from './audio-sea.js';
import { createWind } from './audio-wind.js';
import { createLife } from './audio-life.js';
import { createCove } from './audio-cove.js';
import { createCue } from './audio-cue.js';
import { createContactBed } from './audio-contact-bed.js';
import { createNotesBed } from './audio-notes-bed.js';
import { createExperienceBed } from './audio-experience-bed.js';
import { createLeaves } from './audio-scenes.js';

const LIFE = false;   // the night insects (audio-life.js); off while the scene has no animals

// layer: [bus, level] — the mix balance (tuned with the offline stems, .snaps/v5c-audio). 2026-11-20, the
// owner: the running water and the fire crackle were too loud. swash −5.2 dB, rocks −6 dB, fire −7 dB;
// the open-sea bed and the wind (ambience) keep their level, so the far sea now carries the scene.
// v10 (BRIEF_V10 §4): the "water trickling" was the swash's backwash fizz and foam crackle, now 16 dB down
// inside audio-sea.js (TRICKLE) with the wave body 3 dB up; the seep drips go 8 dB down (1.4 → 0.55) so
// no water sound but the waves stands out (.snaps/v10/audio/levels.txt).
export const LAYERS = {
  sea: ['ambience', 1.0],      // the open ocean beyond the arch (+ a faint reef murmur on set waves)
  wind: ['ambience', 1.0],     // air, palms, shrubs, vines (follows env.wind gusts)
  insects: ['ambience', 1.4],  // crickets / katydid at night
  swash: ['effects', 0.55],    // the near break and the waves on the beach (phase-locked to uWave)
  rocks: ['effects', 0.5],     // white water where a set wave throws spray at a rock (water.js rock bursts)
  drips: ['effects', 0.55],    // seeps under the left wall into the tide pools (v10: −8 dB, well under the waves)
  cue: ['effects', 1.0],       // section:changed
  hill: ['ambience', 1.0],     // Contact world: recorded leaves, grass and breeze on the hill (audio-contact-bed.js; 0 until it opens)
  // v11 (audio-scenes.js; each 0 until its scene opens). The campfire layer is gone (BRIEF_V11 decision 7).
  leaves: ['ambience', 1.0],   // painted cove: wind in the grass, pampas, the tree and the vines (shared wind field)
  canopy: ['ambience', 1.0],   // Notes: recorded leaves overhead, grass and a low breeze (audio-notes-bed.js)
  sky: ['ambience', 1.0],      // Experience: a soft, low high-altitude wind, recorded (Part Q, audio-experience-bed.js)
};
export const LAYER_NAMES = Object.keys(LAYERS);

// v11: the scenes and the layers each one is heard with ('cue', the section breath, is in all of them).
// The two coves share the sea; the classic cove keeps its palms-and-vines wind and the drips, the painted
// cove has wind in grass and leaves instead (no cave, no drips). Contact is its hill alone (Part H: the
// recorded bed, audio-contact-bed.js), Notes its canopy (the recorded bed, audio-notes-bed.js), Experience a soft recorded
// high wind (Part Q, audio-experience-bed.js).
export const SCENES = {
  classic: ['sea', 'wind', 'insects', 'swash', 'rocks', 'drips'],
  painted: ['sea', 'swash', 'rocks', 'leaves'],
  contact: ['hill'],
  notes: ['canopy'],
  experience: ['sky'],
  music: ['leaves'],      // 2026-12-03: the balcony: only a breeze in the leaves of the potted plants; the record is the music
};
// v11 (critic r1): the section breath sits a few LU under the bed it plays over; Notes and Experience are
// far quieter than the coves (−42.5 / −49.5 LUFS vs −34 … −36), so the breath goes down with them
// (gain; 0.45 ≈ −7 dB, 0.1 = −20 dB: in Experience its peak no higher than the faint air's own, live meter
// .snaps/v11/audio/r2/). Contact's hill is about as loud as a cove: full level.
// Part Q: Experience now has its soft recorded wind (~−46 LUFS, about Notes' level): its breath goes up with it.
export const CUE_LEVEL = { notes: 0.45, experience: 0.35 };
// the open coast of the painted cove has only a little slap from the overhang: its share of the cove reverb
const REVERB = { classic: 1, painted: 0.45 };

const MAX_VOICES = 24;
const VOICE_CAP = { swash: 3, rocks: 2, drips: 3, cue: 2 };
const DUCK = 0.3;               // ambience attenuation at overlay = 1 (≈ −3 dB)
const VOLUME_TAU = 0.08;        // seconds: slider ramps
// Slider taper: gain = v^1.5 (0.8 → −2.9 dB, 0.5 → −9 dB, 0.1 → −30 dB). With MIX_GAIN, the UI's v10 arrival
// defaults (master 0.5, ambience 0.8, effects 0.7; js/ui/settings.js) land at about −34 LUFS (offline, 24 s,
// .snaps/v10/audio/levels.txt: golden −33.8, blue −34.0, dawn −33.6, loudest moment −28.8, sample peak
// ≤ −15.8 dBFS; the Contact hill −36.2), about 7 dB under v9's −26.9. With every slider at 1: golden −21.0,
// blue −21.1, dawn −20.9 LUFS, sample peaks −2.3 … −5.1 dBFS, so the limiter does not act in these renders.
const TAPER = 1.5, MIX_GAIN = 2.55;

// Safety limiter only (it never acts at the default sliders). Web Audio applies an automatic
// make-up gain of (1 / fullRangeGain)^0.6; the trim undoes it so signals under threshold pass at unity.
const makeupTrim = (threshold, ratio) => Math.pow(10, (0.6 * threshold * (1 - 1 / ratio)) / 20);
const LIMIT = { threshold: -1.5, knee: 0, ratio: 20, attack: 0.002, release: 0.15 };

const WORKLET = 'cove-textures';
// Stall guard: the near surf is shaped by control points that tick() places ~0.15 s ahead. If tick()
// stops (the page stops calling update while sound is on), those params would hold a mid-wave value
// (a frozen uprush hiss); instead the swash layer fades to a quiet residue after STALL seconds, and
// comes straight back with the next tick. Re-armed every tick (one param, cancelScheduledValues).
const STALL = 1.0, STALL_FLOOR = 0.2;
const prepared = new WeakMap();   // context → Promise<boolean>

export class SoundGraph {
  // Load the texture worklet into `ctx` (once). Resolves false instead of throwing.
  static prepare(ctx) {
    if (!prepared.has(ctx)) {
      const ok = !!(ctx && ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined');
      prepared.set(ctx, !ok ? Promise.resolve(false)
        : ctx.audioWorklet.addModule(new URL('./audio-worklet.js', import.meta.url)).then(() => true, () => false));
    }
    return prepared.get(ctx);
  }

  constructor(ctx, { seed = 1, data, ir, world = {}, solo = null, parts = null, lookahead = 0.2, worklet = false, cove = 'classic' } = {}) {
    this.ctx = ctx;
    this.cove = cove === 'painted' ? 'painted' : 'classic';   // v11: which cove this graph is the soundscape of
    this.scene = this.cove;
    this.parts = parts ? new Set(parts) : null;   // preview only: hear only these sub-parts of a layer (audio-sea.js PARTS)
    this.rand = mulberry32(seed);
    this.seed = seed;
    this.lookahead = lookahead;
    this.world = { heightAt: () => 0.9, waterline: null, ...world };
    this.noise = makeBuffers(ctx, data);
    this.worklet = !!worklet;
    this.banks = [];
    this.weights = { day: 1, sunset: 0, night: 0, morning: 0 };
    this.voices = 0;
    this.peakVoices = 0;
    this.layerVoices = {};
    this.mods = [];
    this.volumes = { master: 1, ambience: 1, effects: 1 };
    this.overlay = 0;
    this.disposed = false;

    // ---- master chain
    this.mix = this.gain(MIX_GAIN);
    const dc = this.filter('highpass', 40, 0.6);   // DC + sub-rumble no laptop speaker plays
    const limit = ctx.createDynamicsCompressor();
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) limit[k].value = LIMIT[k];
    this.masterVol = this.gain(1);
    this.fade = this.gain(0);
    this.mix.connect(dc).connect(limit).connect(this.gain(makeupTrim(LIMIT.threshold, LIMIT.ratio)))
      .connect(this.masterVol).connect(this.fade).connect(ctx.destination);
    this.limiter = limit;

    // ---- cove reverb (mono in, stereo out)
    this.wet = ctx.createGain();
    this.wet.channelCount = 1;
    this.wet.channelCountMode = 'explicit';
    const conv = ctx.createConvolver();
    conv.normalize = false;
    conv.buffer = makeIRBuffer(ctx, ir, data.sampleRate);
    this.wet.connect(this.gain(REVERB[this.cove])).connect(this.filter('highpass', 160, 0.6)).connect(this.filter('lowpass', 6000, 0.6)).connect(conv).connect(this.mix);

    // ---- buses (dry + wet per bus) and layers
    this.busDry = {}; this.busWet = {};
    for (const b of ['ambience', 'effects']) {
      this.busDry[b] = this.gain(1); this.busDry[b].connect(this.mix);
      this.busWet[b] = this.gain(1); this.busWet[b].connect(this.wet);
    }
    this.layerDry = {}; this.layerWet = {};
    this.guard = this.gain(1);
    for (const name of LAYER_NAMES) {
      const [bus, level] = LAYERS[name];
      let lv = solo && !solo.has(name) ? 0 : level;
      this.levels = this.levels || {};
      this.levels[name] = lv;
      if (name !== 'cue' && !SCENES[this.scene].includes(name)) lv = 0;     // silent until its scene opens (setScene)
      this.layerDry[name] = this.gain(lv); this.layerWet[name] = this.gain(lv);
      if (name === 'swash') {              // through the stall guard
        const gw = this.gain(1);
        this.layerDry[name].connect(this.guard).connect(this.busDry[bus]);
        this.layerWet[name].connect(gw).connect(this.busWet[bus]);
        this.guardWet = gw;
      } else {
        this.layerDry[name].connect(this.busDry[bus]);
        this.layerWet[name].connect(this.busWet[bus]);
      }
    }
    this.sea = createSea(this);
    const classic = this.cove === 'classic';
    // the classic cove's palms / vines wind and its drips; the painted cove's grass and leaves (built lazily)
    this.wind = classic ? createWind(this) : null;
    // No living things for now (owner, 2026-11-19: "no animals for now"): the night insects stay
    // silent. LIFE = true brings the crickets and the katydid back (audio-life.js).
    this.life = LIFE && classic ? createLife(this) : null;
    this.rock = classic ? createCove(this) : null;
    this.cues = createCue(this);
    // v11 Part H: Contact and Notes play the recorded beds (audio-recbed.js; clips fetched on the scene's first enable)
    this.hill = createContactBed(this);
    this.leaves = classic ? null : createLeaves(this);
    this.canopy = createNotesBed(this);
    this.sky = createExperienceBed(this);   // Part Q: recorded high wind (was audio-scenes.js createSky, synthesized)
    this.beds = { contact: this.hill, painted: this.leaves, notes: this.canopy, experience: this.sky };
    this.contact = 0;
    this.systems = [this.sea, this.wind, this.life, this.rock, this.cues, this.hill, this.leaves, this.canopy, this.sky].filter(Boolean);
    if (this.leaves) this.leaves.enable(true, ctx.currentTime);
  }

  // ------------------------------------------------------------------ node helpers
  gain(v = 1) { const g = this.ctx.createGain(); g.gain.value = v; return g; }

  filter(type, frequency, Q = 0.707, gainDb = 0) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = frequency; f.Q.value = Q; f.gain.value = gainDb;
    return f;
  }

  osc(type, frequency) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = frequency;
    return o;
  }

  // A one-shot noise source (white / pink / brown / fizz) started at `t` from a random offset of its
  // buffer; looped, so any duration works (one-shots are stopped by release()).
  noiseSrc(name, t = this.ctx.currentTime) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise[name] || this.noise.pink;
    s.loop = true;
    s.start(t, this.rand() * s.buffer.duration);
    return s;
  }

  // Persistent texture streams, one per entry of `kinds` (audio-gen.js names):
  //   -> { out: [AudioNode, ...], set(i, key, value), stop() }
  // With the worklet: one AudioWorkletNode, one output channel per stream, split into mono nodes;
  // set() is batched and posted once per tick(). Without: looped fallback buffers from random offsets
  // (set() is a no-op: density then stays nominal).
  streams(kinds) {
    const ctx = this.ctx;
    if (this.worklet) {
      const n = kinds.length;
      const node = new AudioWorkletNode(ctx, WORKLET, {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [n],
        processorOptions: { streams: kinds, seed: Math.floor(this.rand() * 1e9) },
      });
      const split = ctx.createChannelSplitter(n);
      node.connect(split);
      const out = kinds.map((_, i) => { const g = this.gain(1); split.connect(g, i); return g; });
      const bank = {
        out, pending: [], last: new Float32Array(n).fill(NaN),
        set(i, key, v) { if (!(Math.abs(v - bank.last[i]) < 0.01)) { bank.last[i] = v; bank.pending.push([i, key, v]); } },
        flush() { if (bank.pending.length) { node.port.postMessage({ set: bank.pending }); bank.pending = []; } },
        stop: () => {
          node.port.postMessage({ stop: true });
          node.disconnect(); split.disconnect(); out.forEach((g) => g.disconnect());
          const k = this.banks.indexOf(bank); if (k >= 0) this.banks.splice(k, 1);
        },
      };
      this.banks.push(bank);
      return bank;
    }
    const srcs = kinds.map((k) => {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise[k] || this.noise.pink;
      s.loop = true;
      s.start(ctx.currentTime, this.rand() * s.buffer.duration);
      return s;
    });
    return { out: srcs, set() {}, flush() {}, stop: () => this.free(srcs) };
  }

  // A delayed copy of `src` (`seconds` ≥ 0). Delayed copies of a DENSE stream (pink, fizz, leaves) are
  // uncorrelated at zero lag and indistinguishable from independent streams, at a fraction of the cost
  // of another generator; sparse textures (foam, crackle, rustle) get their own streams instead.
  tap(src, seconds) {
    if (!(seconds > 0)) return src;
    const d = this.ctx.createDelay(Math.max(1, seconds + 0.1));
    d.delayTime.value = seconds;
    src.connect(d);
    return d;
  }

  // [x, ground + lift, z] using the terrain query (never below the water surface).
  ground(x, z, lift = 0) {
    let h = 0;
    try { h = +this.world.heightAt(x, z); } catch { h = 0; }
    return [x, Math.max(0, Number.isFinite(h) ? h : 0) + lift, z];
  }

  // Slow random modulation with no oscillator on the audio thread: tick() draws a new value v in
  // [0, 1) every minDur..maxDur seconds and each target param glides to map(v) (time constant =
  // segment / 3). One v drives all targets of a call, so they move together.
  //   targets: [[AudioParam, (v) => value], ...]
  wander(targets, minDur, maxDur) {
    for (const [param, map] of targets) param.value = map(0.5);
    const m = { targets, minDur, maxDur, next: this.ctx.currentTime };
    this.mods.push(m);
    return m;
  }
  unwander(m) { const i = this.mods.indexOf(m); if (i >= 0) this.mods.splice(i, 1); }

  // Route `node` into a layer at `dry` level: positional (pos → pan, distance gain, air absorption)
  // or straight (optional fixed `pan`), plus a pre-pan reverb send of `wet` (independent of distance:
  // the diffuse field does not fall off like the direct sound). Created routing nodes are appended to
  // `nodes` (one-shot cleanup). Returns { pan, att, air } so moving sources can automate them.
  place(layer, node, { pos = null, ref = 10, rolloff = 1, dry = 1, wet = 0, pan = null, air = true, nodes = null } = {}) {
    const out = this.layerDry[layer];
    const att = this.gain(dry);
    node.connect(att);
    let tail = att, airF = null;
    const sp = pos ? spatial(pos) : null;
    if (sp) {
      att.gain.value = dry * distanceGain(sp.d, ref, rolloff);
      if (air && sp.cutoff < 8000) { airF = this.filter('lowpass', sp.cutoff, 0.5); tail = tail.connect(airF); }
    }
    const p = this.ctx.createStereoPanner();
    p.pan.value = sp ? sp.pan : (pan ?? 0);
    tail.connect(p).connect(out);
    const made = [att, p];
    if (airF) made.push(airF);
    if (wet > 0) {
      const send = this.gain(wet);
      node.connect(send).connect(this.layerWet[layer]);
      made.push(send);
    }
    if (nodes) nodes.push(...made);
    return { pan: p, att, air: airF, nodes: made };
  }

  // Blend a [day, sunset, night] triple by the current time-of-day weights.
  todMix(day, sunset, night) {
    const w = this.weights;
    return w.day * day + w.sunset * sunset + w.night * night;
  }

  // Short linear fade at the end of a one-shot so a still-audible tail never stops with a click.
  tail(param, end, len = 0.4) {
    param.setValueAtTime(1, end - len);
    param.linearRampToValueAtTime(0, end);
  }

  // ------------------------------------------------------------------ one-shot voice budget
  claim(layer) {
    const n = this.layerVoices[layer] || 0;
    if (this.disposed || this.voices >= MAX_VOICES || n >= (VOICE_CAP[layer] || 3)) return false;
    this.voices++;
    this.layerVoices[layer] = n + 1;
    this.peakVoices = Math.max(this.peakVoices, this.voices);
    return true;
  }

  // Stop every source in `nodes` at `end`; when they have ended, disconnect the whole voice.
  release(layer, nodes, end) {
    let pending = 0;
    const done = () => {
      if (--pending > 0) return;
      for (const n of nodes) n.disconnect();
      this.voices--;
      this.layerVoices[layer]--;
    };
    for (const n of nodes) {
      if (typeof n.stop !== 'function') continue;
      pending++;
      n.onended = done;
      n.stop(end);
    }
    if (pending === 0) { pending = 1; done(); }
  }

  // Stop + disconnect persistent nodes (a layer that tears itself down, e.g. insects by day).
  free(nodes) { for (const n of nodes) { try { if (n.stop) n.stop(); } catch { /* not started */ } n.disconnect(); } }

  // ------------------------------------------------------------------ state from the world
  setTod(day, sunset, night, morning = 0) {
    const s = day + sunset + night || 1;
    const w = this.weights;
    w.day = day / s; w.sunset = sunset / s; w.night = night / s;
    w.morning = Math.min(1, Math.max(0, +morning || 0));
    const now = this.ctx.currentTime;
    for (const s2 of this.systems) s2.setTod?.(now);
  }

  setSurf(phase, period, strength, cycle) { this.sea.surf(phase, period, strength, this.ctx.currentTime, cycle); }

  setWind(gustAt) { if (this.wind) this.wind.gusts(gustAt, this.ctx.currentTime); }

  setVolumes({ master = 1, ambience = 1, effects = 1 } = {}) {
    const c = (v) => Math.pow(Math.min(1, Math.max(0, +v || 0)), TAPER);
    this.volumes = { master: c(master), ambience: c(ambience), effects: c(effects) };
    this.applyVolumes();
  }

  setOverlay(f) { this.overlay = Math.min(1, Math.max(0, +f || 0)); this.applyVolumes(); }

  // v11: the scene heard. The layers of `name` (SCENES) fade in and every other layer fades out over
  // `seconds` (the section cue keeps its level); the beds of the scenes involved build on enable and stop
  // themselves a few seconds after they are left (no CPU for a scene that is not up). Unknown names and
  // the other cove's name fall back to this graph's cove. Ambient off is the graph's on/off fade
  // (audio.js), so no scene is heard then; the music is a separate element (audio-music.js).
  setScene(name, seconds = 1.5) {
    if (!SCENES[name] || name === 'classic' || name === 'painted') name = this.cove;
    const now = this.ctx.currentTime, tau = Math.max(0.01, seconds) / 3;
    this.scene = name;
    this.contact = name === 'contact' ? 1 : 0;
    const on = SCENES[name];
    for (const layer of LAYER_NAMES) {
      if (layer === 'cue') continue;
      const v = on.includes(layer) ? this.levels[layer] : 0;
      for (const p of [this.layerDry[layer].gain, this.layerWet[layer].gain]) { p.cancelScheduledValues(now); p.setTargetAtTime(v, now, tau); }
    }
    for (const [scene, bed] of Object.entries(this.beds)) if (bed) bed.enable(scene === name, now);
  }
  /** v9 compatibility: f > 0 = the Contact world is up, 0 = back to this graph's cove */
  setContact(f, seconds = 1.5) { this.setScene(+f > 0 ? 'contact' : this.cove, seconds); }
  setHillWind(t) { this.hill.gusts(t, this.ctx.currentTime); }
  /** the Contact hill's big wind blow (contact-hill.js hillBlow, 0..1), ~10x per second while Contact is heard */
  setBigBlow(b) { this.hill.bigBlow?.(b, this.ctx.currentTime); }
  /** the beds that follow the shared wind field (painted cove, Notes) and the sky's slow drift; t = env.time */
  setSceneWind(t) {
    const now = this.ctx.currentTime;
    for (const bed of [this.leaves, this.canopy, this.sky]) if (bed && bed.active) bed.gusts(t, now);
  }

  applyVolumes() {
    const t = this.ctx.currentTime, v = this.volumes, amb = v.ambience * (1 - DUCK * this.overlay);
    this.masterVol.gain.setTargetAtTime(v.master, t, VOLUME_TAU);
    for (const [b, x] of [['ambience', amb], ['effects', v.effects]]) {
      this.busDry[b].gain.setTargetAtTime(x, t, VOLUME_TAU);
      this.busWet[b].gain.setTargetAtTime(x, t, VOLUME_TAU);
    }
  }

  fadeTo(level, seconds) {
    const g = this.fade.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(level, t + Math.max(0.01, seconds));
  }

  tick(now) {
    const until = now + this.lookahead;
    for (const m of this.mods) {
      if (m.next < now - 1) m.next = now;                       // resumed after a stall: skip ahead
      while (m.next < until) {
        const v = this.rand(), dur = m.minDur + (m.maxDur - m.minDur) * this.rand();
        for (const [param, map] of m.targets) param.setTargetAtTime(map(v), m.next, dur / 3);
        m.next += dur;
      }
    }
    for (const s of this.systems) s.tick?.(now, until);
    for (const b of this.banks) b.flush();
    for (const p of [this.guard.gain, this.guardWet.gain]) {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(1, now, 0.08);
      p.setTargetAtTime(STALL_FLOOR, now + STALL, 0.6);
    }
  }

  // ------------------------------------------------------------------ events
  waveBreak(pos, strength, t, kind) { this.sea.wave(pos, strength, t, kind); }
  cue(open, t, scene = this.scene) { this.cues.cue(open, t, CUE_LEVEL[scene] ?? 1); }

  dispose() {
    this.disposed = true;
    for (const b of this.banks.slice()) b.stop();
    this.hill.stop?.(); this.canopy.stop?.(); this.sky.stop?.();
    this.fade.disconnect();
  }
}
