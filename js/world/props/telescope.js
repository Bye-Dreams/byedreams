// The telescope (Projects entry): a 19th-century 3½-inch brass refractor on a mahogany field tripod,
// standing on the natural rock ledge at the tip of the left shelf and looking out to sea.
//
//   buildTelescope(B, { at, aimAt }) → { id, slot, base, pivot, dir, feet, center, anchor, proxy } — geometry
//   goes into B.parts
//
// Read from 18 m away it is a ~75 px silhouette against the sky, so the build spends its detail on
// what survives at that size: the long tube with a wider dew shield and its lip, the finder riding on
// top, the fork mount, the slow-motion rod hanging back toward the eyepiece, three splayed legs with
// brass shoes, and a worn leather lens cap hanging on a short cord just under the dew-shield lip (it
// sways a little in the wind).
// Wear: an even, antique lacquer patina — the brass has browned all over (darker and warmer than new
// metal, so the tube reads as a warm silhouette against a bright sky with one thin highlight along its
// top, not as a mirror of the sky), polished brighter on the raised bands and the handled draw tube; a
// few verdigris specks in the corners. Untextured (vertex colour) on purpose — see materials.js.
// The feet are planted on the real rock surface (place.js probe); the aim is a world point
// (layout.STORY.telescope.aimAt, falling back to props.js TELESCOPE_AIM).
import * as THREE from 'three';
import { SLOT, rgb, mix3, lathe, cyl, dowel, torus, tube, axisFrame } from './kit.js';
import { createNoise } from '../../lib/noise.js';
import { smoothstep } from '../../lib/util.js';

const BRASS = rgb([0.88, 0.58, 0.22]), TARNISH = rgb([0.22, 0.12, 0.045]), VERDIGRIS = rgb([0.17, 0.27, 0.2]);
const BLACKENED = rgb([0.028, 0.026, 0.024]), LENS = rgb([0.012, 0.016, 0.022]);
const MAHOGANY = rgb([0.17, 0.066, 0.03]), MAHOGANY_WORN = rgb([0.3, 0.14, 0.065]);
const LEATHER = rgb([0.07, 0.038, 0.02]), CORD = rgb([0.11, 0.085, 0.06]);

const PIVOT_H = 1.27;   // altitude axis above the rock top
const LEG_R = 0.6;      // foot circle radius

export function buildTelescope(B, { at, aimAt }) {
  const { parts, probe } = B;
  const slot = SLOT.telescope;
  const noise = createNoise(331);
  const base = new THREE.Vector3(at[0], at[1], at[2]);
  // stand on the ledge top found under the tripod (else on at[1] as the layout gives it)
  const yC = probe.top('telescope', base.x, base.z, base.y + 0.6);
  const ground = yC !== null && Math.abs(yC - base.y) < 1.2 ? yC : base.y;
  base.y = ground;

  const pivot = base.clone().add(new THREE.Vector3(0, PIVOT_H, 0));
  const dir = new THREE.Vector3(...aimAt).sub(pivot).normalize();
  const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
  const side = new THREE.Vector3(-flat.z, 0, flat.x);              // horizontal, across the tube
  const upT = new THREE.Vector3().crossVectors(side, dir).normalize(); // perpendicular to the tube, upward
  if (upT.y < 0) upT.negate();
  const at3 = (s, u = 0, w = 0) => pivot.clone().addScaledVector(dir, s).addScaledVector(upT, u).addScaledVector(side, w);

  // ---- brass wear. Old lacquered brass: the lacquer has browned and the metal under it tarnished
  // evenly — continuous, slow variation only (a thresholded noise here read as camouflage blotches
  // from the camera); bands and the handled draw tube are polished brighter. A few verdigris specks.
  const tarnish = (p) => Math.min(1, Math.max(0, 0.66 + 0.16 * noise.fbm3(p.x * 3, p.y * 3, p.z * 3, 2) + 0.05 * noise.perlin3(p.x * 16, p.y * 16, p.z * 16)));
  const verdigris = (p) => smoothstep(0.74, 0.82, 0.5 + 0.5 * noise.perlin3(p.x * 40, p.y * 40, p.z * 40));
  const brass = (shine = 0) => (p) => {
    const t = tarnish(p) * (1 - shine);
    return mix3(mix3(BRASS, TARNISH, t * 0.72), VERDIGRIS, verdigris(p) * (1 - shine) * 0.5);
  };
  const brassRough = (shine = 0) => (p) => (0.3 + 0.22 * tarnish(p)) * (1 - 0.35 * shine);
  const brassMetal = (shine = 0) => (p) => (1 - 0.5 * tarnish(p) * (1 - shine)) * (1 - 0.8 * verdigris(p) * (1 - shine));
  const addBrass = (geo, m, shine = 0) => parts.add('atlas', geo, { m, slot, textured: false, color: brass(shine), rough: brassRough(shine), metal: brassMetal(shine) });

  // ---- the tube: one lathe from the eyecup (s = −0.62) to the dew-shield lip (s = +0.88)
  const tubeM = axisFrame(pivot, dir, upT);
  const prof = [
    [0.0, -0.6], [0.012, -0.6], [0.017, -0.598], [0.018, -0.588], [0.018, -0.56], [0.0165, -0.555], [0.0165, -0.52],   // eyecup + eyepiece
    [0.021, -0.518], [0.021, -0.37],                                                                                // draw tube
    [0.039, -0.368], [0.045, -0.364], [0.046, -0.35], [0.043, -0.346],                                              // rear cell ring
    [0.042, -0.34], [0.042, -0.02], [0.046, -0.018], [0.046, 0.018], [0.042, 0.02],                                 // body + cradle band
    [0.042, 0.29], [0.0445, 0.292], [0.0445, 0.31], [0.042, 0.312],                                                 // mid band
    [0.042, 0.6], [0.049, 0.603], [0.049, 0.625], [0.047, 0.628],                                                   // dew-shield joint
    [0.047, 0.86], [0.0505, 0.862], [0.0505, 0.882], [0.045, 0.884], [0.044, 0.87], [0.04, 0.72], [0.0, 0.718],     // lip, inner wall, objective
  ];
  const _p = new THREE.Vector3();
  const sOf = (p) => _p.copy(p).sub(pivot).dot(dir);
  const rOf = (p) => { const s = sOf(p); return _p.copy(p).sub(pivot).addScaledVector(dir, -s).length(); };
  parts.add('atlas', lathe(prof, { segs: 28, maxStep: 0.035 }), {
    m: tubeM, slot, textured: false,
    color: (p) => {
      const s = sOf(p), r = rOf(p);
      if (s < -0.555) return BLACKENED;                         // eyecup
      if (s > 0.7 && r < 0.0445) return s < 0.722 ? LENS : BLACKENED; // objective + blackened inner wall
      const shine = (s < -0.36 ? 0.8 : 0) + (r > 0.0435 ? 0.6 : 0); // handled draw tube, raised bands
      return brass(Math.min(1, shine))(p);
    },
    rough: (p) => { const s = sOf(p); if (s > 0.7 && rOf(p) < 0.04) return 0.06; return s < -0.555 ? 0.6 : brassRough(s < -0.36 ? 0.8 : 0)(p); },
    metal: (p) => {
      const s = sOf(p), r = rOf(p);
      if (s < -0.555) return 0.3;
      if (s > 0.7 && r < 0.0445) return 0;
      return brassMetal(Math.min(1, (s < -0.36 ? 0.8 : 0) + (r > 0.0435 ? 0.6 : 0)))(p);
    },
  });

  // ---- focuser: a knob shaft across the draw tube, knurled knobs both sides
  {
    const c = at3(-0.42, -0.026);
    const sh = dowel(c.clone().addScaledVector(side, -0.05), c.clone().addScaledVector(side, 0.05), 0.0045, 0.0045, { radial: 6 });
    addBrass(sh.geo, sh.m, 0.5);
    for (const w of [-0.055, 0.055]) {
      const k = dowel(c.clone().addScaledVector(side, w - 0.006), c.clone().addScaledVector(side, w + 0.006), 0.012, 0.012, { radial: 10 });
      addBrass(k.geo, k.m, 0.9);
    }
    const box = dowel(at3(-0.47, -0.022), at3(-0.38, -0.022), 0.012, 0.012, { radial: 6 });   // rack housing
    addBrass(box.geo, box.m, 0.3);
  }

  // ---- finder: a small scope riding on two bracket rings
  const fU = 0.088;
  {
    const f = axisFrame(at3(-0.04, fU), dir, upT);
    parts.add('atlas', lathe([[0, -0.15], [0.009, -0.15], [0.011, -0.145], [0.011, 0.12], [0.0135, 0.122], [0.0135, 0.15], [0.0, 0.149]], { segs: 12 }), {
      m: f, slot, textured: false, color: brass(0.2), rough: brassRough(0.2), metal: brassMetal(0.2),
    });
    for (const s of [-0.12, 0.05]) {
      const post = dowel(at3(s, 0.04), at3(s, fU - 0.012), 0.0045, 0.0045, { radial: 6 });
      addBrass(post.geo, post.m, 0.3);
      const ring = new THREE.Matrix4().makeBasis(side, upT, dir).setPosition(at3(s, fU));
      addBrass(torus(0.0135, 0.003, { radial: 4, tubular: 14 }), ring, 0.4);
    }
  }

  // ---- mount: cradle ring, trunnion pins, fork arms, pillar, tripod head
  const cradle = new THREE.Matrix4().makeBasis(side, upT, dir).setPosition(pivot);
  addBrass(torus(0.049, 0.007, { radial: 6, tubular: 26 }), cradle, 0.3);
  const forkW = 0.074, forkBase = pivot.y - 0.135;
  for (const w of [-1, 1]) {
    const pin = dowel(pivot.clone().addScaledVector(side, w * 0.05), pivot.clone().addScaledVector(side, w * (forkW + 0.012)), 0.009, 0.009, { radial: 8 });
    addBrass(pin.geo, pin.m, 0.6);
    const top = pivot.clone().addScaledVector(side, w * forkW);
    const arm = dowel(new THREE.Vector3(top.x, forkBase, top.z), top, 0.011, 0.009, { radial: 6 });
    addBrass(arm.geo, arm.m, 0.2);
    const knob = dowel(top.clone().addScaledVector(side, w * 0.012), top.clone().addScaledVector(side, w * 0.03), 0.016, 0.016, { radial: 10 });
    addBrass(knob.geo, knob.m, 0.7);                            // altitude clamp knob
  }
  {
    const a = new THREE.Vector3(pivot.x, forkBase, pivot.z).addScaledVector(side, -forkW);
    const b = new THREE.Vector3(pivot.x, forkBase, pivot.z).addScaledVector(side, forkW);
    const bar = dowel(a, b, 0.012, 0.012, { radial: 8 });
    addBrass(bar.geo, bar.m, 0.2);
  }
  const headY = base.y + 1.05;
  const pil = dowel(new THREE.Vector3(base.x, headY + 0.035, base.z), new THREE.Vector3(base.x, forkBase, base.z), 0.02, 0.017, { radial: 10 });
  addBrass(pil.geo, pil.m, 0.1);
  parts.add('atlas', lathe([[0, -0.03], [0.07, -0.03], [0.078, -0.022], [0.078, 0.02], [0.06, 0.035], [0.0, 0.036]], { segs: 18 }), {
    at: [base.x, headY, base.z], slot, textured: false, color: brass(0), rough: brassRough(0), metal: brassMetal(0),
  });

  // ---- slow-motion rod: from a clamp under the tube back to a turned wooden handle by the eyepiece
  {
    const a = at3(0.16, -0.05), b = at3(-0.46, -0.2).add(new THREE.Vector3(0, -0.02, 0)).addScaledVector(side, 0.04);
    const clamp = dowel(at3(0.16, -0.04), at3(0.16, -0.062), 0.008, 0.008, { radial: 6 });
    addBrass(clamp.geo, clamp.m, 0.4);
    const rod = dowel(a, b, 0.0034, 0.0034, { radial: 5 });
    addBrass(rod.geo, rod.m, 0.5);
    const hd = b.clone().sub(a).normalize();
    const handle = dowel(b, b.clone().addScaledVector(hd, 0.075), 0.0085, 0.0065, { radial: 8 });
    parts.add('atlas', handle.geo, { m: handle.m, slot, textured: false, color: MAHOGANY_WORN, rough: 0.5 });
  }

  // ---- tripod: one leg back under the eyepiece, two forward; brass shoes, clamp rings
  const aimAz = Math.atan2(flat.x, flat.z);
  const feet = [];
  for (let i = 0; i < 3; i++) {
    const a = aimAz + Math.PI + (i * 2 * Math.PI) / 3 + (i === 0 ? 0.04 : (i === 1 ? 0.07 : -0.05));
    let fx = 0, fz = 0, fy = base.y;
    for (const r of [LEG_R, LEG_R * 0.9, LEG_R * 0.8, LEG_R * 0.7]) {             // stay on the rock
      fx = base.x + Math.sin(a) * r; fz = base.z + Math.cos(a) * r;
      const y = probe.top('telescope', fx, fz, base.y + 0.45);
      if (y !== null && Math.abs(y - base.y) < 0.35) { fy = y; break; }
      fy = base.y;
    }
    feet.push(new THREE.Vector3(fx, fy, fz));
    const top = new THREE.Vector3(base.x + Math.sin(a) * 0.066, headY - 0.01, base.z + Math.cos(a) * 0.066);
    const foot = new THREE.Vector3(fx, fy + 0.06, fz);
    const leg = dowel(top, foot, 0.023, 0.016, { radial: 7, rows: 4 });
    parts.add('atlas', leg.geo, {
      m: leg.m, slot, textured: false, rough: 0.55,
      color: (p) => mix3(MAHOGANY, MAHOGANY_WORN, 0.25 + 0.5 * smoothstep(0.2, 0.8, 0.5 + 0.5 * noise.perlin3(p.x * 6, p.y * 14, p.z * 6))),
    });
    const shoe = dowel(foot.clone().add(new THREE.Vector3(0, 0.035, 0)), new THREE.Vector3(fx, fy - 0.012, fz), 0.016, 0.004, { radial: 8 });
    addBrass(shoe.geo, shoe.m, 0);
    const lug = dowel(top.clone().add(new THREE.Vector3(0, -0.035, 0)), top.clone().add(new THREE.Vector3(0, 0.02, 0)), 0.022, 0.022, { radial: 8 });
    addBrass(lug.geo, lug.m, 0.2);
    const k = 0.42, ring = top.clone().lerp(foot, k);
    const ringM = axisFrame(ring, foot.clone().sub(top).normalize());
    addBrass(torus(0.019, 0.004, { radial: 4, tubular: 12 }).rotateX(Math.PI / 2), ringM, 0.3);
  }

  // ---- the leather lens cap, hanging on a short cord from under the dew-shield lip (close enough to
  //      read as part of the instrument from the camera, not as a floating dark dot)
  {
    const hook = at3(0.85, -0.05);
    const end = hook.clone().add(new THREE.Vector3(0, -0.022, 0)).addScaledVector(flat, -0.006);
    const cordGeo = tube([hook, hook.clone().lerp(end, 0.5).addScaledVector(flat, 0.006), end], 0.0016, { segs: 6, radial: 4 });
    const hookY = hook.y;
    const sway = (p) => -Math.min(1, Math.max(0, (hookY - p.y) / 0.13));
    parts.add('atlas', cordGeo, { slot, textured: false, color: CORD, rough: 0.9, extra: sway });
    // hanging from its rim, face turned across the tube, a little askew
    const capM = axisFrame(end.clone().add(new THREE.Vector3(0, -0.05, 0)), side.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35));
    parts.add('atlas', cyl(0.052, 0.052, 0.028, { radial: 16 }), {
      m: capM, slot, textured: false, rough: 0.72, extra: sway,
      color: (p) => mix3(LEATHER, rgb([0.15, 0.09, 0.05]), 0.35 * smoothstep(0.3, 0.8, 0.5 + 0.5 * noise.perlin3(p.x * 60, p.y * 60, p.z * 60))),
    });
  }

  const center = base.clone().add(new THREE.Vector3(0, 0.8, 0));
  return {
    id: 'telescope', slot,
    base, pivot, dir, feet,
    center,
    anchor: at3(0.2, 0.2).setY(Math.max(pivot.y, at3(0.88).y) + 0.16),
    proxy: { center: center.clone().add(new THREE.Vector3(0, 0.08, 0)), size: [1.4, 1.75, 1.4] },
  };
}
