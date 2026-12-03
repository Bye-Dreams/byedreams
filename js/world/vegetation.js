// Vegetation — the living overgrowth of the cove (docs/ART_BIBLE.md §3–4, §8; BRIEF_V3 §1).
// It grows only where light, foothold and moisture coincide, as grouped masses, never as scatter:
//   1. arch           four hanging masses (Stray 7.webp): the two junctions where the lintel meets the walls
//                     drape 7–10 m down the rock, two free curtains hang against the sky; a dense leafy
//                     skirt under the lip, aerial roots, jungle canopy bulging over the shoulders, a few
//                     tufts and epiphytic ferns; open sky between the masses; the curtains mix ivy with a
//                     broad heart-leaf climber and sword-fern tops, with bare gaps          (veg-vines.js)
//   2. cove wall      ferns on the ledges that have foothold and open air; broad-leaf aroids (anthurium,
//                     calathea) on the low, sheltered ledges at the wall's foot (sky visibility < 0.6)
//   2b. rock flora    mixed species by habitat — salt cushions and wiry grass, shade ferns / bird's-nest
//                     ferns / sedges, lit ledge grass and small sea grape; hero clusters on the silhouette
//                     edges (the lintel lip, the left wall's outer edge, the right shoulder's top), the
//                     telescope ledge's foot, creeping fig on damp walls, the wall-foot fringe (veg-rock.js)
//                     — its hero clusters' hanging heart-leaf clumps go on the arch foliage's mesh (veg-vines)
//   3. right side     the foot of the right leg: young coconut palms leaning seaward, pandanus on stilt
//                     roots, sea-grape shrubs; a few shrubs / ferns on its ledges
//   4. exterior beach five coconut palms of mixed age rooted on the sand above the waterline (s 4–14 m),
//                     leaning seaward over it (one reaching far out over the water), the old one with dead
//                     fronds hanging against its trunk; a low strand of sea grape along the back of the beach
//   5. foreground     beach morning-glory runners creeping in from off-frame right (scale cues close to the
//                     camera: meandering, forking, half buried, leaves lying nearly flat) and a looser mat at
//                     the back of the beach; beach-grass clumps at rock feet; dried palm fronds lying with
//                     the driftwood in the wrack drifts (planned by the terrain); v7: three clumps of tall coastal
//                     reeds with pale golden seed heads at the right shoulder's foot (veg-reeds.js)
// Rock-anchored groups are found by probing the geology (env.rockSDF) from the locked view
// (veg-anchors.js), so they follow the real rock; without geology only groups 4 and 5 are made.
// The storytelling objects (telescope ledge, sketchbook rock, campfire) and UI zone C stay clear.
// Ambient: plants on or near the sand take the terrain's sky visibility (terrain.skyAt / skyVisibility)
// per plant or per runner node, so they sit in the same light as the sand; the arch's leaf masses carry
// their own occlusion (veg-vines.js).
//
// v11 pass 4 (BRIEF_V11 Part G): the exterior palms on the right are the classic cove's way to NOTES. They
// get a story-object hotspot like the telescope's (env.hotspots: id 'palms', section 'notes', an invisible
// proxy on LAYERS.HOTSPOT around each palm's crown and trunk, the label anchor just above the tallest crown).
// Hovered, they answer the way the painted cove's tree does: a little extra sway in their crowns (the shared
// env.uniforms.uHoverSway, veg-materials.js), eased in and out by update(). No light, no glow, no marker.
//
// v11h (BRIEF_V11 Part I and the owner's notes after it: "I don't want those palm trees", grass "by some of those
// rocks", "a lot of different plants", "balance"): there are NO palms in the cove any more. Groups 3 and 4 above
// now grow windswept coastal trees (veg-trees.js: 3D trunks and limbs, crowns of leaf-clump cards cut from
// scanned leaves, per-branch wind) — four on the exterior spit (still the Notes hotspot, id 'palms'; the right leg's palm slots would
// grow young ones, though none of its sites qualifies from the fixed view today); the pandanus became a low salt-bush and the fallen fronds are gone. The palms,
// pandanus and fronds are still DESIGNED into a scrap accumulator that is thrown away, so the shared random
// stream, and with it every other plant, stays exactly as it was. New group 5e: beach drifts (veg-beach.js) —
// dune grass, sea oats, flowering tufts, purslane and salt-bush round the rocks' feet, thinning to the waterline,
// open sand left between them.
//
// v11n (BRIEF_V11 Part N, the home cove's art pass with the Contact / Notes lessons): the trees' crowns are fuller and
// lit at crown scale with a shadow side (veg-trees.js, clumps rendered in Blender), the old low tree no longer a flat
// pad; a moon rim on leaves, blades and bark (veg-materials.js `rim`); three more coastal kinds in the drifts (sea
// thrift, ice plant, slender flowering stems: veg-beach.js); a broken fringe of small grass clumps along the rock-to-
// sand contact lines (calm plain stretches left between its runs) and a few scanned ferns in the rocks' shade, all
// from their own random stream (randN), so every plant built before keeps its shape. Part P/Q: scanned grass clumps on
// cards (the Notes atlas) under the drifts, a few fireflies by the Notes trees (veg-fireflies.js), the pointer's push on
// the plants (veg-push.js: cursor-speed driven, a damped spring back), darker blue-hour fills (only moon-side rims).
//
// Module API (create(ctx) returns):
//   object      Group of merged meshes (≤ 15 draw calls) + the palms' hotspot proxy (never rendered)
//   update(dt)  eases the palms' hover sway; moves the few fireflies by the Notes trees (v11n)
//   hotspots    [the palms' entry] (also pushed into env.hotspots; removed on dispose)
//   dispose()
//   stats       { triangles, drawCalls, palms, vines, roots, canopy, pandanus, seaGrape, glbPlants, aroids,
//                 runners, tufts, fallenFronds, rock (veg-rock.js stats + ms), buildMs }
//
// env read:   heightAt (terrain), rockSDF (geology), uniforms.uTime + uWind (the shared wind field) and the
//             light uniforms of the shared ambient (veg-materials.js), quality.tier (density).
//             Sibling read: getModule('terrain') → shoreAt, drifts (fronds), skyAt / skyVisibility, and
//             addContacts (the sand darkens under the runners) — each optional.
// Events:     none. No per-frame work: wind is evaluated in the vertex shaders (veg-materials.js) from
//             per-vertex response weights — trunks, fronds, broad leaves, vine strands, the arch canopy,
//             grass and runners each answer the same gust field with their own stiffness, frequency and lag.
// Meshes:     one per material (veg-bark · veg-palm-fronds · veg-dry-fronds · veg-strap-leaves cast shadows;
//             veg-aroids · veg-round-leaves · veg-ferns · veg-rock-salt; veg-vines · veg-canopy · veg-ground-leaves ·
//             veg-ground-detail · veg-rock-plants · veg-rock-ferns · veg-rock-creepers on LAYERS.NO_REFLECT —
//             the rock flora's own meshes share the strap-leaf, fern and ground-leaf programs). Materials: palm_tree_bark, palm_frond (living, and
//             greyed for dead / fallen fronds), vertex-colour strap leaves, and the scanned Poly Haven plant
//             materials shared by the GLB plants and our own leaf cards cut from their textures
//             (veg-geometry ATLAS): anthurium (elliptic), calathea (round → sea grape), shrub_03 (heart →
//             vines and morning glory), pachira (palmate rosettes → the arch canopy), fern_02. The arch's
//             foliage (55–70 m away) uses albedo + cut-out only, fully rough. Palm fronds are cut out by a
//             procedural pinnate comb (veg-palms createFrondComb, ≈ 40 leaflets a side) over the scanned
//             frond albedo squeezed into its green leaflet zone; living fronds are translucent only backlit.
import * as THREE from 'three';
import { LAYERS } from '../env.js';
import { mulberry32 } from '../lib/util.js';
import { loadTexture, loadTextureSet, loadGLTF } from '../lib/assets.js';
import { VegAcc, W } from './veg-geometry.js';
import { foliage } from './veg-materials.js';
import { designPalm, addPalm, addFallenFrond, createFrondComb } from './veg-palms.js';
import { addSeaGrape, addPandanus, addMorningGlory, addGrassTuft } from './veg-plants.js';
import { planOvergrowth, addOvergrowth } from './veg-vines.js';
import { createProbe, toScreen } from './veg-anchors.js';
import { addRockFlora } from './veg-rock.js';
import { addReedClump } from './veg-reeds.js';
import { designTree, addTree } from './veg-trees.js';
import { addDuneGrass, addSeaOats, addFlowerTuft, addPurslane, addLowShrub, addThrift, addIcePlant, addFlowerStems, addTuftCards } from './veg-beach.js';
import { createCoveFireflies } from './veg-fireflies.js';
import { createPointerPush } from './veg-push.js';

const DENSITY = { low: 0.6, medium: 1, high: 1.2 };
// Storytelling objects keep their ground clear (ART_BIBLE §5): [x, z, radius].
const KEEP_CLEAR = (layout) => [
  [layout.STORY.telescope.at[0], layout.STORY.telescope.at[2], 2.8],
  [layout.STORY.sketchbook.at[0], layout.STORY.sketchbook.at[2], 1.4],
  [layout.CAMPFIRE.at[0], layout.CAMPFIRE.at[2], 2.2],
];
const ZONE_C = [0.16, 0.86, 0.66, 0.97];

// v11h (BRIEF_V11 Part I, the owner: "add more interesting trees please, I don't want those palm trees"): the exterior
// beach's palms are gone; windswept coastal trees (veg-trees.js) stand on the same spit and keep its story (→ Notes).
// [x, z, height, spread, lean x, lean z, age, flat] — the old one wide and low over the sand, a leaning middle one,
// a young one on the dune; every foot on the sand above the waterline.
// (v11h cove2: the four stand nearly in a line along the view, so their crowns merged into one flat mass; now two
// clearly different trees lead: the old one low, broad and sheared, leaning far out over the beach and the water;
// behind it a tall one on a clear stem whose high crown stands above it against the sky; plus a smaller one reaching
// out over the water and a young one. [.., clumpScale, limbs, rise, bole] after the first eight.)
const EXTERIOR_TREES = [
  // (v11n, Part N: the old one read as a low flat pad: its crown now domes over its limbs in rounded masses)
  [46.3, -58.1, 12.5, 1.8, -1.0, 0.15, 0.95, 0.45, 1.2, 5, 0.18, 0],    // the old one: low, broad, wind-sheared
  [54.3, -72.2, 9.0, 1.3, -1.0, 0.05, 0.6, 0.5, 0.95, 4, 0.1, 0],       // reaching out over the water
  [60.1, -76.4, 26.5, 0.95, -0.5, 0.1, 0.8, 0.5, 1.15, 5, 0.25, 0.22], // behind: tall, a clear stem, its high crown above the old one's
  [52.5, -66.0, 6.0, 0.9, -0.6, 0.3, 0.3, 0.45, 1.0, 3, 0.2, 0],         // a young one
];

// exterior beach palms [x, z, crown height, age, dead fronds, lean x, lean z, lean scale] — ART_BIBLE §4
// zone 4. Every foot is on the sand above the waterline (s = 4.5–14 m; on screen the spit runs x 0.80–0.86
// at y 0.60); they lean seaward (−x) over the beach, the third one far out over the water.
const EXTERIOR_PALMS = [
  [46.3, -58.1, 17.0, 0.95, 4, -0.9, 0.25, 1],     // the old one, leaning far over the sand, dead fronds hanging
  [52.5, -66.0, 12.5, 0.6, 1, -0.8, -0.1, 1],
  [54.3, -72.2, 9.5, 0.45, 0, -0.97, 0.12, 2.4],   // reaching out over the water
  [60.1, -76.4, 14.5, 0.8, 2, -0.85, 0.1, 1.2],
  [61.5, -66.0, 6.5, 0.2, 0, -0.5, 0.3, 1],        // a young one on the dune
];

function glbParts(gltf) {
  const parts = [];
  if (!gltf) return parts;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    g.computeBoundingBox();
    parts.push({ name: o.name, geometry: g, material: o.material, box: g.boundingBox });
  });
  return parts;
}

export async function create(ctx) {
  const { env, layout, quality, getModule, progress } = ctx;
  const keep = KEEP_CLEAR(layout);
  const clearOf = (x, z, r = 0) => keep.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr + r);
  const t0 = performance.now();
  const density = DENSITY[quality && quality.tier] ?? 1;
  const terrain = getModule('terrain');
  const heightAt = (x, z) => env.heightAt(x, z);
  // the sand's ambient (sky visibility past the rock): per runner node on the ground, per plant elsewhere
  const skyAt = terrain && terrain.skyAt ? terrain.skyAt : () => 1;
  const skyVis = terrain && terrain.skyVisibility ? (p) => terrain.skyVisibility(p[0], p[1] + 0.3, p[2]) : () => 1;
  const contacts = [];
  const probe = createProbe(env);
  const rand = mulberry32(90210);
  const stats = { triangles: 0, drawCalls: 0, palms: 0, vines: 0, pandanus: 0, seaGrape: 0, glbPlants: 0, aroids: 0, runners: 0, tufts: 0 };

  // ------------------------------------------------------------ assets
  const [bark, leafTex, tuftTex, fernG, anthG, calaG, shrubG, pachG] = await Promise.all([
    loadTextureSet('island_tree_bark', '1k').catch(() => null),
    loadTexture('assets/cove-classic/leaf-clumps.webp', { srgb: true, repeat: false }).catch(() => null),
    loadTexture('assets/notes/grass-tufts.webp', { srgb: true, repeat: false }).catch(() => null),   // (v11n: the grass cards)
    loadGLTF('assets/models/fern_02.glb').catch(() => null),
    loadGLTF('assets/models/anthurium_botany_01.glb').catch(() => null),
    loadGLTF('assets/models/calathea_orbifolia_01.glb').catch(() => null),
    loadGLTF('assets/models/shrub_03.glb').catch(() => null),
    loadGLTF('assets/models/pachira_aquatica_01.glb').catch(() => null),   // its leaf rosettes only
  ]);
  progress(0.3);
  const fern = glbParts(fernG), anth = glbParts(anthG), cala = glbParts(calaG), shrub = glbParts(shrubG);
  const pachLeaves = glbParts(pachG).filter((p) => p.material.alphaTest > 0 || p.material.transparent);

  const A = {
    bark: new VegAcc(), leaves: new VegAcc(), solid: new VegAcc(),
    anth: new VegAcc(), cala: new VegAcc(), vines: new VegAcc(), canopy: new VegAcc(), fern: new VegAcc(),
    groundHeart: new VegAcc(), groundSolid: new VegAcc(), tufts: new VegAcc(),
    // the rock flora (veg-rock.js): own meshes on the shared materials (A/B-able, and the high plants skip
    // the water's side passes)
    rockSolid: new VegAcc(), rockSalt: new VegAcc(), rockFern: new VegAcc(), rockCreeper: new VegAcc(),
  };

  // place a GLB plant part (base-centred geometry) with wind weights by height
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  function placeGLB(acc, part, pos, { yaw = rand() * 6.283, scale = 1, tilt = null, col = [1, 1, 1], ampS = 0.03, freq = 0.8, lag = 0.1, sky = 1 } = {}) {
    acc.sky = sky;
    q.setFromAxisAngle(UP, yaw);
    if (tilt) q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, tilt));
    m4.compose(pv.set(pos[0], pos[1], pos[2]), q, sc.set(scale, scale, scale));
    const hgt = Math.max(0.05, part.box.max.y - part.box.min.y);
    const phase = rand() * 6.283;
    acc.mesh(part.geometry, m4, col, (wp, lp) => {
      const h = Math.max(0, Math.min(1, (lp.y - part.box.min.y) / hgt));
      return W(0, h * h, phase, 0, 0.7 * h, ampS * scale, freq, lag);
    });
    acc.sky = 1;
    stats.glbPlants++;
  }
  const inZoneC = (x, y, z) => {
    const [sx, sy] = toScreen(x, y, z);
    return sx > ZONE_C[0] && sx < ZONE_C[2] && sy > ZONE_C[1] && sy < ZONE_C[3];
  };

  // ------------------------------------------------------------ 4. exterior beach trees + strand
  const camPos = layout.VIEW.position;
  const notesTrees = [];     // v11 pass 4 / v11h: these open Notes (the hotspot below)
  const randT = mulberry32(31337);   // the trees' own stream (every plant built after them keeps its shape)
  // (the palms are still designed into a scrap accumulator that is thrown away, so the shared random stream —
  // and with it every other plant in the cove — stays exactly as it was)
  const scrap = new VegAcc();
  for (const [x, z, H, age, dead, lx, lz, ls] of EXTERIOR_PALMS) {
    addPalm(scrap, scrap, designPalm(rand, [x, heightAt(x, z) - 0.15, z], { lean: [lx, lz], leanScale: ls, height: H, age, deadFronds: dead }), rand, scrap);
  }
  for (const [x, z, H, spread, lx, lz, age, flat, clumpScale, limbs, rise, bole] of EXTERIOR_TREES) {
    const t = designTree(randT, [x, heightAt(x, z) - 0.1, z], { height: H, spread, lean: [lx, lz], age, flat, clumpScale, limbs, rise, bole });
    addTree(A.bark, A.leaves, t, randT, camPos);
    notesTrees.push(t);
    stats.trees = (stats.trees || 0) + 1;
  }
  // a low strand of sea grape along the back of the exterior beach (never above the H1 sight line)
  const shoreDist = terrain && terrain.shoreAt ? terrain.shoreAt : null;
  let strand = 0;
  for (let i = 0; i < 80 && strand < Math.round(9 * density); i++) {
    const x = 46 + 34 * rand(), z = -58 - 38 * rand();
    const h = heightAt(x, z);
    const s = shoreDist ? shoreDist(x, z) : 20;
    if (h < 0.7 || s < 13 || s > 34) continue;                     // the back of the beach, above the wrack
    addSeaGrape(A.cala, A.bark, [x, h - 0.1, z], 1.6 + 1.4 * rand(), rand);
    stats.seaGrape++; strand++;
  }
  progress(0.45);

  if (probe) {
    // ---------------------------------------------------------- 1. overgrowth of the arch
    // four hanging masses (two of them draping down the walls at the arch's junctions), aerial roots,
    // jungle canopy bulging over the shoulders, a few tufts and epiphytic ferns (veg-vines.js)
    const plan = planOvergrowth(probe, rand, density);
    addOvergrowth({ vines: A.vines, canopy: A.canopy, bark: A.bark, solid: A.solid }, plan, rand);
    stats.vines = plan.strands.length;
    stats.roots = plan.roots.length;
    stats.canopy = plan.blobs.length;
    if (fern.length) {
      for (const f of plan.ferns) {
        const pos = f.p.clone().addScaledVector(f.n, -0.05);
        placeGLB(A.fern, fern[Math.floor(rand() * fern.length)], pos.toArray(), { scale: 2.2 + rand(), tilt: f.n.clone().lerp(UP, 0.3).normalize(), ampS: 0.05, freq: 0.6, lag: 0.6, col: [0.8, 0.85, 0.85] });   // growing out of the rock
      }
    }
    progress(0.6);

    // ---------------------------------------------------------- 2. cove wall: ferns on ledges, aroids at the foot
    const ledges = probe.surfaces({ sx: [0.0, 0.22], sy: [0.05, 0.62], step: 0.01, up: 0.62 })
      .filter((h) => h.p.y > 1.8 && h.p.y < 24 && probe.clearance(h.p, 0.8));
    const usedL = [];
    for (const h of ledges) {
      if (fern.length === 0 || usedL.length >= Math.round(6 * density)) break;   // (the rock flora mixes in the rest)
      if (usedL.some((u) => u.distanceTo(h.p) < 2.2) || rand() < 0.3 || !clearOf(h.p.x, h.p.z, 1)) continue;
      usedL.push(h.p);
      const k = 1 + Math.floor(rand() * 2);
      for (let i = 0; i < k; i++) {
        const o = new THREE.Vector3((rand() - 0.5) * 1.2, 0, (rand() - 0.5) * 1.2);
        placeGLB(A.fern, fern[Math.floor(rand() * fern.length)], h.p.clone().add(o).addScaledVector(UP, -0.08).toArray(), { scale: 2 + 1.5 * rand(), ampS: 0.04, freq: 0.7, sky: skyVis(h.p.toArray()) });
      }
    }
    // broad-leaf aroids (anthurium, calathea) on the low, sheltered ledges at the foot of the cove wall:
    // shaded rock with a little soil, clear of the telescope ledge, visible at the left edge of the frame
    const aroidSites = probe.surfaces({ sx: [0.0, 0.16], sy: [0.42, 0.8], step: 0.008, up: 0.55 })
      .filter((h) => h.p.y > 0.6 && h.p.y < 6 && probe.clearance(h.p, 1.0) && clearOf(h.p.x, h.p.z, 1.2));
    const usedA = [];
    for (const h of aroidSites.sort(() => rand() - 0.5)) {
      if (usedA.length >= Math.round(3 * density)) break;
      if (usedA.some((u) => u.distanceTo(h.p) < 2.4) || usedL.some((u) => u.distanceTo(h.p) < 1.5)) continue;
      const sky = skyVis(h.p.toArray());
      if (sky > 0.6) continue;                                     // they want shade
      usedA.push(h.p);
      const big = rand() < 0.6;
      const parts = big ? anth : cala;
      if (!parts.length) continue;
      const k = 2 + Math.floor(rand() * 2);
      for (let i = 0; i < k; i++) {
        const o = new THREE.Vector3((rand() - 0.5) * 0.8, 0, (rand() - 0.5) * 0.8);
        const p = h.p.clone().add(o);
        if (probe.sdf(p.x, p.y + 0.25, p.z) < 0.12) continue;      // the offset ran into the rock
        placeGLB(big ? A.anth : A.cala, parts[Math.floor(rand() * Math.min(3, parts.length))], p.addScaledVector(UP, -0.05).toArray(), { scale: 1.6 + 1.0 * rand(), ampS: 0.03, freq: 0.75, sky });
        stats.aroids++;
      }
    }
    progress(0.72);

    // ---------------------------------------------------------- 3. right side: the foot of the right leg
    // A thicket where the beach meets the rock: young coconut palms leaning seaward out into the
    // opening, a pandanus on its stilt roots and sea grape against the stone; a few shrubs on ledges
    // that have real foothold and open air above them.
    const sites = [];
    for (let x = 14; x <= 42; x += 0.7) {
      for (let z = -44; z <= 2; z += 0.7) {
        const h = heightAt(x, z);
        if (h < 0.45) continue;
        const d = probe.sdf(x, h + 0.6, z);
        if (d < 0.5 || d > 3.0) continue;
        const [sx, sy, sz] = toScreen(x, h + 1.5, z);
        if (sz > 1 || sx < 0.8 || sx > 1.04 || sy > 0.8) continue;
        const p = new THREE.Vector3(x, h, z);
        if (!probe.clearance(p, 4)) continue;
        sites.push({ p, d, vis: probe.visible(p.clone().setY(h + 1.2)) });
      }
    }
    sites.sort((a, b) => (b.vis - a.vis) || (a.d - b.d) || (rand() - 0.5));
    const usedR = [];
    let palmsR = 0, pandanus = 0;
    for (const s of sites) {
      if (usedR.length >= Math.round(8 * density)) break;
      if (usedR.some((u) => Math.hypot(u.x - s.p.x, u.z - s.p.z) < 3.0)) continue;
      usedR.push(s.p);
      const lean = [-0.85 + 0.25 * rand(), -0.35 - 0.3 * rand()];
      const sky = skyVis(s.p.toArray());
      A.bark.sky = A.leaves.sky = A.solid.sky = A.cala.sky = sky;
      if (palmsR < 2 && s.vis && probe.clearance(s.p, 9)) {
        // v11h: two young windswept trees where the palms stood: one leaning out into the opening, one smaller
        // (the palm is still designed into the scrap, keeping the shared random stream as it was)
        const pp = palmsR
          ? designPalm(rand, [s.p.x, s.p.y - 0.15, s.p.z], { lean: [lean[0] * 0.6, lean[1] + 0.3], leanScale: 0.55, height: 5 + 1.5 * rand(), age: 0.18 + 0.1 * rand(), deadFronds: 0 })
          : designPalm(rand, [s.p.x, s.p.y - 0.15, s.p.z], { lean, height: 9 + 1.5 * rand(), age: 0.5 + 0.15 * rand(), deadFronds: 2 });
        addPalm(scrap, scrap, pp, rand, scrap);
        const t = designTree(randT, [s.p.x, s.p.y - 0.1, s.p.z], palmsR
          ? { height: 4.5 + 1.5 * randT(), spread: 0.9, lean: [lean[0] * 0.5, lean[1] + 0.3], age: 0.3, flat: 0.4 }
          : { height: 7 + 1.5 * randT(), spread: 1.0, lean, age: 0.55, flat: 0.55 });
        addTree(A.bark, A.leaves, t, randT, camPos);
        palmsR++; stats.trees = (stats.trees || 0) + 1;
      } else if (pandanus < 2 && probe.clearance(s.p, 6)) {
        // (v11h: a wind-pruned salt-bush where the pandanus stood; its screw-pine crown read as a palm)
        addPandanus(scrap, scrap, s.p.toArray(), 4.2 + 2 * rand(), lean, rand);
        A.groundSolid.sky = sky;
        addLowShrub(A.groundSolid, [s.p.x, s.p.y, s.p.z], randT, { h: 0.9 + 0.5 * randT(), radius: 0.9, heightAt, thick: 2.5 });
        A.groundSolid.sky = 1;
        pandanus++;
      } else {
        addSeaGrape(A.cala, A.bark, [s.p.x, s.p.y - 0.05, s.p.z], 1.6 + 1.4 * rand(), rand);
        stats.seaGrape++;
      }
    }
    A.bark.sky = A.leaves.sky = A.solid.sky = A.cala.sky = 1;
    const ledgesR = probe.surfaces({ sx: [0.84, 1.0], sy: [0.08, 0.6], step: 0.012, up: 0.8 })
      .filter((h) => h.p.y > 2.5 && probe.clearance(h.p, 2.5));
    let shrubs = 0;
    for (const h of ledgesR) {
      if (shrubs >= Math.round(4 * density)) break;
      if (usedR.some((u) => u.distanceTo(h.p) < 3.0)) continue;
      usedR.push(h.p);
      const sky = skyVis(h.p.toArray());
      if (rand() < 0.5 && fern.length) placeGLB(A.fern, fern[Math.floor(rand() * fern.length)], h.p.toArray(), { scale: 2 + rand(), ampS: 0.04, freq: 0.7, sky });
      else { A.cala.sky = A.bark.sky = sky; addSeaGrape(A.cala, A.bark, h.p.toArray(), 1.1 + 0.8 * rand(), rand); A.cala.sky = A.bark.sky = 1; stats.seaGrape++; }
      shrubs++;
    }
    stats.pandanus = pandanus;
    progress(0.8);

    // ---------------------------------------------------------- 2b. rock flora (veg-rock.js)
    // mixed species by habitat (salt / damp shade / lit ledge), hero clusters on the silhouette edges, the
    // telescope ledge's foot, creeping fig on damp walls and the broken fringe at the wall foot
    const tRock = performance.now();
    stats.rock = addRockFlora(
      { solid: A.rockSolid, salt: A.rockSalt, fern: A.rockFern, creeper: A.rockCreeper, cala: A.cala, bark: A.bark, vines: A.vines },
      {
        probe, rand, density, camera: layout.VIEW.position, telescope: layout.STORY.telescope.at,
        skyVis, clearOf, heightAt, skyAt, fernParts: fern,
      });
    stats.rock.ms = Math.round(performance.now() - tRock);
    progress(0.84);

    // ---------------------------------------------------------- 5b. grass tufts at the feet of beach rocks
    const tuftSites = [];
    for (let x = -14; x <= 22; x += 0.5) {
      for (let z = -10; z <= 15; z += 0.5) {
        const h = heightAt(x, z);
        if (h < 0.62) continue;                                   // dry sand only, above the wrack
        const d = probe.sdf(x, h + 0.15, z);
        if (d < 0.04 || d > 0.35) continue;
        const [sx, sy, sz] = toScreen(x, h, z);
        if (sz > 1 || sx < -0.05 || sx > 1.05 || sy > 1.05) continue;
        if (inZoneC(x, h, z) || inZoneC(x, h + 0.35, z) || !clearOf(x, z, 0.2)) continue;
        tuftSites.push([x, h, z]);
      }
    }
    // tufts grow in small clumps around a few rock feet, not one per rock
    const seeds = [];
    for (const s of tuftSites.sort(() => rand() - 0.5)) {
      if (seeds.length >= Math.round(7 * density)) break;
      if (seeds.some((u) => Math.hypot(u[0] - s[0], u[2] - s[2]) < 2.2)) continue;
      seeds.push(s);
    }
    for (const seed of seeds) {
      const near = tuftSites.filter((s) => Math.hypot(s[0] - seed[0], s[2] - seed[2]) < 0.9);
      const k = Math.min(near.length, 2 + Math.floor(rand() * 4));
      for (let i = 0; i < k; i++) {
        const s = i === 0 ? seed : near[Math.floor(rand() * near.length)];
        const jx = s[0] + (rand() - 0.5) * 0.25, jz = s[2] + (rand() - 0.5) * 0.25;
        A.groundSolid.sky = skyAt(jx, jz);
        addGrassTuft(A.groundSolid, [jx, heightAt(jx, jz) - 0.02, jz], (i === 0 ? 0.32 : 0.2) + 0.14 * rand(), rand, rand() < 0.3 ? 1 : 0);
        A.groundSolid.sky = 1;
        stats.tufts++;
      }
    }
  }

  // ------------------------------------------------------------ 5d. coastal reeds (BRIEF v7)
  // Tall beach grass with pale golden seed heads in a few loose clumps where the sand is stable: at rock
  // feet and the rock-to-sand transitions at the frame's sides — art-directed in screen space like the rest
  // of the layout (REED_SPOTS: the sand at the right shoulder's foot and the last rocks before the right
  // leg), each resolved to the nearest valid sand point
  // (dry, near rock, seen from the camera, ≥ 6.5 m away, clear of the story objects and UI zone C). Never
  // in the open middle of the beach. Restrained: ≤ 3 clumps.
  if (probe) {
    // (v7 fix: plus up to two small clumps on the left beach margin — the dry sand behind the foreground
    // boulder and the cobbles, toward the cove mouth — so the reeds are not all tucked at the right rock base;
    // LEFT_SPOTS take the first slots there, smaller and more uneven in height)
    const REED_SPOTS = [[0.945, 0.672], [0.8, 0.648], [0.88, 0.662]];
    const LEFT_SPOTS = [[0.12, 0.835], [0.22, 0.85], [0.27, 0.84], [0.04, 0.8]];
    const cand = [], candL = [];
    for (let x = -16; x <= 24; x += 0.3) {
      for (let z = -16; z <= 15; z += 0.3) {
        const h = heightAt(x, z);
        if (h < 0.24) continue;                                   // dry sand above the wrack (0.42 on the right)
        const d = probe.sdf(x, h + 0.3, z);
        if (d < 0.2 || d > 3.5) continue;                         // by the rock, not out on the open beach
        const [sx, sy, sz] = toScreen(x, h, z);                    // the clump's foot in frame
        if (sz > 1 || sy > 0.92 || sy < 0.5 || sx < 0.02 || sx > 0.98) continue;
        const nearL = LEFT_SPOTS.some(([tx, ty]) => Math.hypot(sx - tx, sy - ty) < 0.07);
        if (!nearL && (h < 0.42 || d > 3.0)) continue;
        if (!nearL && !REED_SPOTS.some(([tx, ty]) => Math.hypot(sx - tx, sy - ty) < 0.05)) continue;
        const cd = Math.hypot(x - layout.VIEW.position[0], z - layout.VIEW.position[2]);
        if (cd < 6.5) continue;                                   // not looming over the lens
        if (inZoneC(x, h, z) || inZoneC(x, h + 1.2, z) || !clearOf(x, z, 1.4)) continue;
        if (!probe.visible(new THREE.Vector3(x, h + 0.2, z)) || !probe.visible(new THREE.Vector3(x, h + 0.9, z))) continue;
        (nearL ? candL : cand).push({ x, h, z, d, cd, sx, sy, left: nearL });
      }
    }
    const reedSeeds = [];
    for (const [tx, ty] of LEFT_SPOTS) {
      if (reedSeeds.length >= (density < 0.8 ? 1 : 2)) break;
      let best = null, bd = Infinity;
      for (const c of candL) {
        const e = Math.hypot(c.sx - tx, c.sy - ty) + 0.01 * c.d;
        if (e < bd && reedSeeds.every((u) => Math.hypot(u.x - c.x, u.z - c.z) > 1.6)) { bd = e; best = c; }
      }
      if (best) reedSeeds.push(best);
    }
    for (const [tx, ty] of REED_SPOTS.slice(0, Math.max(2, Math.round(3 * density)))) {
      let best = null, bd = Infinity;
      for (const c of cand) {
        const e = Math.hypot(c.sx - tx, c.sy - ty) + 0.01 * c.d;
        if (e < bd && reedSeeds.every((u) => Math.hypot(u.x - c.x, u.z - c.z) > 3)) { bd = e; best = c; }
      }
      if (best) reedSeeds.push(best);
    }
    // (the left clumps draw from their own stream, so every plant built after them keeps its old shape)
    const randL = mulberry32(7307);
    for (const c of reedSeeds) {
      A.groundSolid.sky = skyAt(c.x, c.z);
      addReedClump(A.groundSolid, [c.x, c.h, c.z], c.left ? randL : rand, c.left ? {
        n: Math.round((16 + 8 * randL()) * Math.min(1, density)), h: 0.8 + 0.7 * randL(), radius: 0.35 + 0.25 * randL(), heads: 0.8, heightAt,
        thick: Math.max(1, c.cd / 11),
      } : {
        n: Math.round((14 + 10 * rand()) * Math.min(1, density)), h: 1.3 + 0.5 * rand(), radius: 0.5 + 0.4 * rand(), heads: 0.75, heightAt,
        thick: Math.max(1, c.cd / 11),
      });
      A.groundSolid.sky = 1;
      if (terrain && terrain.addContacts) contacts.push({ x: c.x, z: c.z, r: 0.35 });
    }
    stats.reeds = reedSeeds.map((c) => [+c.x.toFixed(1), +c.z.toFixed(1)]);
    stats.reedSites = cand.length;
    stats.reedSitesLeft = candL.length;
  }

  if (probe) {
    // ---------------------------------------------------------- 5e. beach drifts (v11h, BRIEF_V11 Part I)
    // Strand plants where blown sand settles against the rock: drifts round the rocks' feet that soften their
    // hard contact lines, thinning toward the waterline; open sand left between them (a few rich places, the
    // rest calm). Each drift mixes species by its own seed: dune grass is the body, sea oats rise from the
    // back, flowering tufts and a purslane mat at the seaward edge, a low salt-bush where the rock shelters it.
    {
      const randB = mulberry32(5521);                        // own stream: every plant built after keeps its shape
      const randN = mulberry32(8111);                        // (v11n: the new kinds' own stream)
      // the story objects keep their ground clear, but the drifts may hug the sketchbook rock's foot (its book
      // sits on top) and come close to the telescope ledge's beach side
      const keepB = [[layout.STORY.telescope.at[0], layout.STORY.telescope.at[2], 2.2], [layout.STORY.sketchbook.at[0], layout.STORY.sketchbook.at[2], 0.9], [layout.CAMPFIRE.at[0], layout.CAMPFIRE.at[2], 2.4]];
      const clearOfB = (x, z) => keepB.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr);
      const cands = [];
      for (let x = -16; x <= 26; x += 0.35) {
        for (let z = -14; z <= 15; z += 0.35) {
          const h = heightAt(x, z);
          if (h < 0.3) continue;                             // above the swash
          const d = probe.sdf(x, h + 0.2, z);
          if (d < 0.05 || d > 2.2) continue;                 // against the rock
          if (h < 0.45 && d > 1.0) continue;                 // low sand only right at a rock's foot (sand piles there)
          const [sx, sy, sz] = toScreen(x, h, z);
          if (sz > 1 || sx < -0.02 || sx > 1.02 || sy > 1.02 || sy < 0.5) continue;
          if (inZoneC(x, h, z) || inZoneC(x, h + 0.5, z) || !clearOfB(x, z)) continue;
          const cd = Math.hypot(x - layout.VIEW.position[0], z - layout.VIEW.position[2]);
          if (cd < 4.5) continue;
          if (!probe.visible(new THREE.Vector3(x, h + 0.15, z))) continue;
          cands.push({ x, z, h, d, sx, sy, cd });
        }
      }
      // drift centres: first the art-directed places (screen x, y of a rock foot: the telescope ledge's beach
      // side, the left foreground boulder, the sketchbook rock's flanks, the right wall's foot), then a few more
      // nearest the rock; open sand stays open between them
      const centres = [];
      const maxDrifts = Math.round(9 * density);
      const DRIFT_SPOTS = [[0.3, 0.76], [0.1, 0.86], [0.61, 0.9], [0.87, 0.9], [0.92, 0.67], [0.79, 0.67], [0.2, 0.8]];
      for (const [tx, ty] of DRIFT_SPOTS) {
        let best = null, bd = 0.07;
        for (const c of cands) {
          const e = Math.hypot(c.sx - tx, c.sy - ty) + 0.01 * c.d;
          if (e < bd && centres.every((u) => Math.hypot(u.x - c.x, u.z - c.z) > 2.5)) { bd = e; best = c; }
        }
        if (best) centres.push(best);
      }
      for (const c of cands.sort((a, b) => (a.d - b.d) + (randB() - 0.5) * 0.8)) {
        if (centres.length >= maxDrifts) break;
        if (centres.some((u) => Math.hypot(u.x - c.x, u.z - c.z) < 3.5 || Math.abs(u.sx - c.sx) < 0.05)) continue;
        centres.push(c);
      }
      stats.drifts = centres.map((c) => [+c.sx.toFixed(2), +c.sy.toFixed(2)]);
      stats.driftSites = cands.length;
      for (const [ci, c] of centres.entries()) {
        const R = 1.6 + 1.6 * randB();
        const thick = Math.max(1, c.cd / 11);
        const near = cands.filter((s) => Math.hypot(s.x - c.x, s.z - c.z) < R);
        // the body: dune-grass clumps, denser by the rock and higher on the sand
        // (v11h cove2: more clumps, picked with a density gradient: most hug the rock (small d), a few stray out
        // onto the sand as small single tufts, so a drift thins out instead of ending in an edge; the low sand at a
        // rock's foot (0.35 m and up) now takes them too: the left boulder's drift had almost none)
        const nG = Math.round((18 + 12 * randB()) * density);
        const byRock = near.slice().sort((a, b) => a.d - b.d);
        for (let i = 0; i < nG && near.length; i++) {
          const s = byRock[Math.floor(byRock.length * Math.pow(randB(), 1.8))];
          const jx = s.x + (randB() - 0.5) * 0.45, jz = s.z + (randB() - 0.5) * 0.45;
          const jh = heightAt(jx, jz);
          if (jh < 0.35 || probe.sdf(jx, jh + 0.1, jz) < 0.04) continue;
          const shelter = 1 - Math.min(1, s.d / 2.2);
          A.groundSolid.sky = skyAt(jx, jz);
          const gr = 0.16 + 0.24 * randB();
          addDuneGrass(A.groundSolid, [jx, jh, jz], randB, { h: 0.25 + 0.45 * shelter + 0.2 * randB(), n: Math.round(26 + 30 * randB() * (0.4 + 0.6 * shelter)), radius: gr, dry: 0.15 + 0.3 * randB(), heightAt, thick, seeds: 0.12 + 0.2 * shelter });
          // (a soft contact pool under the clump: it sits in the sand, never floats on it)
          if (terrain && terrain.addContacts) contacts.push({ x: jx, z: jz, r: gr * 0.6, k: 0.16, fall: 0.12 + 0.2 * gr });
          stats.tufts++;
        }
        // (v11n, Part P: the Contact / Notes grass system) scanned clumps on cards fill the drift's ground between and
        // under the stems, densest by the rock, a few out on its edge, so nothing stands on bare sand
        if (tuftTex) {
          const nC = Math.round((10 + 10 * randN()) * density);
          for (let i = 0; i < nC && near.length; i++) {
            const s = byRock[Math.floor(byRock.length * Math.pow(randN(), 1.4))];
            const jx = s.x + (randN() - 0.5) * 0.5, jz = s.z + (randN() - 0.5) * 0.5;
            const jh = heightAt(jx, jz);
            if (jh < 0.32 || probe.sdf(jx, jh + 0.1, jz) < 0.05) continue;
            A.tufts.sky = skyAt(jx, jz) * 0.9;
            addTuftCards(A.tufts, [jx, jh, jz], randN, { size: (0.16 + 0.14 * randN()) * Math.min(1.6, thick), cam: layout.VIEW.position, heightAt, dry: 0.4 * randN() });
            stats.tuftCards = (stats.tuftCards || 0) + 1;
          }
          A.tufts.sky = 1;
        }
        // strays: small sparse tufts out on the open sand round the drift
        for (let i = 0; i < 5 && near.length; i++) {
          const a = randB() * Math.PI * 2, rr = R * (0.8 + 0.6 * randB());
          const jx = c.x + Math.cos(a) * rr, jz = c.z + Math.sin(a) * rr;
          const jh = heightAt(jx, jz);
          if (jh < 0.35 || probe.sdf(jx, jh + 0.1, jz) < 0.1 || !clearOfB(jx, jz) || inZoneC(jx, jh, jz)) continue;
          A.groundSolid.sky = skyAt(jx, jz);
          addDuneGrass(A.groundSolid, [jx, jh, jz], randB, { h: 0.15 + 0.15 * randB(), n: Math.round(8 + 8 * randB()), radius: 0.08 + 0.06 * randB(), dry: 0.3, heightAt, thick, seeds: 0.1 });
          stats.tufts++;
        }
        // sea oats at the back of the drift (by the rock)
        if (randB() < 0.75) {
          const back = near.filter((s) => s.d < 0.8);
          for (let i = 0; i < 1 + Math.floor(randB() * 2) && back.length; i++) {
            const s = back[Math.floor(randB() * back.length)];
            A.groundSolid.sky = skyAt(s.x, s.z);
            addSeaOats(A.groundSolid, [s.x, s.h, s.z], randB, { h: 0.9 + 0.6 * randB(), n: Math.round(4 + 5 * randB()), radius: 0.25, heightAt, thick });
          }
        }
        // flowering tufts and a purslane mat at the seaward edge (v11h cove2: and one or two inside the drift, in
        // the grass's lee, so the pale heads read among the blades)
        const edge = near.filter((s) => s.d > 0.9);
        const mid = near.filter((s) => s.d > 0.35 && s.d <= 0.9);
        for (let i = 0; i < 1 + Math.floor(randB() * 2) && mid.length; i++) {
          const s = mid[Math.floor(randB() * mid.length)];
          A.groundSolid.sky = skyAt(s.x, s.z);
          addFlowerTuft(A.groundSolid, [s.x, s.h, s.z], randB, { h: 0.28 + 0.14 * randB(), heightAt, tint: [0.92, 0.92, 0.88], thick });
        }
        for (let i = 0; i < 3 + Math.floor(randB() * 3) && edge.length; i++) {
          const s = edge[Math.floor(randB() * edge.length)];
          A.groundSolid.sky = skyAt(s.x, s.z);
          const tint = randB() < 0.7 ? [0.9, 0.9, 0.86] : randB() < 0.5 ? [0.82, 0.68, 0.74] : [0.85, 0.78, 0.48];   // (v11h cove2: pale)
          addFlowerTuft(A.groundSolid, [s.x, s.h, s.z], randB, { h: 0.2 + 0.15 * randB(), heightAt, tint, thick });
        }
        if (edge.length && randB() < 0.7) {
          const s = edge[Math.floor(randB() * edge.length)];
          A.groundSolid.sky = skyAt(s.x, s.z);
          addPurslane(A.groundSolid, [s.x, s.h, s.z], randB, { len: 0.6 + 0.6 * randB(), heightAt, thick });
          if (terrain && terrain.addContacts) contacts.push({ x: s.x, z: s.z, r: 0.45 });
        }
        // a low salt-bush in the rock's lee, now and then
        if (randB() < 0.4) {
          const lee = near.filter((s) => s.d < 0.6);
          if (lee.length) {
            const s = lee[Math.floor(randB() * lee.length)];
            A.groundSolid.sky = skyAt(s.x, s.z);
            addLowShrub(A.groundSolid, [s.x, s.h, s.z], randB, { h: 0.45 + 0.35 * randB(), radius: 0.5 + 0.3 * randB(), heightAt, thick });
          }
        }
        // (v11n, Part N: more coastal kinds, each drift its own mix, from their own stream so every plant above keeps
        // its shape) sea thrift cushions at the drift's seaward side, ice plant creeping along the rock's foot, a
        // clump of slender flowering stems in the grass's lee
        if ((ci < 4 || randN() < 0.65) && edge.length) {
          for (let i = 0; i < 1 + Math.floor(randN() * 2); i++) {
            const s = edge[Math.floor(randN() * edge.length)];
            A.groundSolid.sky = skyAt(s.x, s.z);
            addThrift(A.groundSolid, [s.x, s.h, s.z], randN, { r: 0.08 + 0.07 * randN(), n: 5 + Math.floor(randN() * 7), heightAt, thick });
            if (terrain && terrain.addContacts) contacts.push({ x: s.x, z: s.z, r: 0.18, k: 0.14, fall: 0.12 });
          }
        }
        const foot = near.filter((s) => s.d < 0.45);
        if ((ci < 3 || randN() < 0.55) && foot.length) {
          const s = foot[Math.floor(randN() * foot.length)];
          // the runners creep along the rock's foot (across the sdf's gradient), not out onto the open sand
          const gx = probe.sdf(s.x + 0.2, s.h + 0.2, s.z) - probe.sdf(s.x - 0.2, s.h + 0.2, s.z);
          const gz = probe.sdf(s.x, s.h + 0.2, s.z + 0.2) - probe.sdf(s.x, s.h + 0.2, s.z - 0.2);
          A.groundSolid.sky = skyAt(s.x, s.z);
          addIcePlant(A.groundSolid, [s.x, s.h, s.z], randN, { len: 0.7 + 0.6 * randN(), heightAt, thick, dir: Math.atan2(gx, -gz) + (randN() < 0.5 ? 0 : Math.PI) });
          if (terrain && terrain.addContacts) contacts.push({ x: s.x, z: s.z, r: 0.5, k: 0.12, fall: 0.2 });
        }
        if ((ci < 3 || randN() < 0.5) && mid.length) {
          const s = mid[Math.floor(randN() * mid.length)];
          A.groundSolid.sky = skyAt(s.x, s.z);
          const tint = randN() < 0.6 ? [0.66, 0.6, 0.78] : [0.8, 0.78, 0.6];      // sea lavender / evening primrose
          addFlowerStems(A.groundSolid, [s.x, s.h, s.z], randN, { h: 0.4 + 0.25 * randN(), n: 3 + Math.floor(randN() * 4), heightAt, thick, tint });
        }
        A.groundSolid.sky = 1;
        if (terrain && terrain.addContacts) contacts.push({ x: c.x, z: c.z, r: 0.6 });
      }
      // ---- v11n (Part N, the brief's "grass hiding the sharp rock edges where they meet the sand"): a fringe of
      // small grass clumps along the rock-to-sand contact lines in view, broken by a slow noise along the line so
      // there are calm, plain stretches between the grassy ones (the owner's balance), and never inside a drift
      // (its own candidate grid: the drifts' grid keeps the sketchbook rock's whole foot clear, but low grass may
      // hug it, as long as it stays below the book; the other story objects keep their ground)
      const book = layout.STORY.sketchbook.at;
      const keepF = [[layout.STORY.telescope.at[0], layout.STORY.telescope.at[2], 2.2], [book[0], book[2], 0.35], [layout.CAMPFIRE.at[0], layout.CAMPFIRE.at[2], 2.4]];
      const fringe = [];
      for (let x = -16; x <= 26; x += 0.25) {
        for (let z = -14; z <= 15; z += 0.25) {
          const h = heightAt(x, z);
          if (h < 0.32) continue;
          const d = probe.sdf(x, h + 0.15, z);
          if (d < 0.03 || d > 0.45) continue;
          if (!keepF.every(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) > kr)) continue;
          if (centres.some((u) => Math.hypot(u.x - x, u.z - z) < 1.1)) continue;
          const [sx, sy, sz] = toScreen(x, h, z);
          if (sz > 1 || sx < -0.02 || sx > 1.02 || sy > 1.02 || sy < 0.5) continue;
          if (inZoneC(x, h, z) || inZoneC(x, h + 0.3, z)) continue;
          const cd = Math.hypot(x - layout.VIEW.position[0], z - layout.VIEW.position[2]);
          if (cd < 3.5 || cd > 40) continue;
          if (!probe.visible(new THREE.Vector3(x, h + 0.1, z))) continue;
          fringe.push({ x, z, h, d, sx, sy, cd, nearBook: Math.hypot(x - book[0], z - book[2]) < 1.8 });
        }
      }
      const used = [];
      const maxF = Math.round(70 * density);
      let nF = 0;
      for (const s of fringe.sort((a, b) => a.sx - b.sx)) {
        if (nF >= maxF) break;
        // a slow on/off along the screen (about four grassy runs across the frame) plus a little scatter
        const on = 0.5 + 0.35 * Math.sin(s.sx * 26 + 1.3) + 0.25 * Math.sin(s.sx * 61 + 4.1);
        // (the sketchbook rock's foot is softened all round: its runs are not broken by the noise)
        if ((on < 0.45 && !s.nearBook) || used.some((u) => Math.hypot(u[0] - s.x, u[1] - s.z) < (s.nearBook ? 0.45 : 0.55))) continue;
        used.push([s.x, s.z]);
        const jx = s.x + (randN() - 0.5) * 0.2, jz = s.z + (randN() - 0.5) * 0.2;
        const jh = heightAt(jx, jz);
        // (at the sketchbook rock the clumps may overlap its flared foot a little: that is what hides the edge)
        if (probe.sdf(jx, jh + 0.08, jz) < (s.nearBook ? -0.12 : 0.02)) continue;
        A.groundSolid.sky = skyAt(jx, jz) * 0.85;
        const thick = Math.max(1, s.cd / 11);
        addDuneGrass(A.groundSolid, [jx, jh, jz], randN, { h: (s.nearBook ? 0.12 : 0.18) + (s.nearBook ? 0.1 : 0.22) * randN(), n: Math.round(14 + 14 * randN()), radius: 0.1 + 0.1 * randN(), dry: 0.2 + 0.3 * randN(), heightAt, thick, seeds: s.nearBook ? 0 : 0.1 });
        if (randN() < 0.12) addThrift(A.groundSolid, [jx + 0.15, heightAt(jx + 0.15, jz), jz], randN, { r: 0.07, n: 4, heightAt, thick });
        if (tuftTex && randN() < 0.7) {
          A.tufts.sky = skyAt(jx, jz) * 0.85;
          addTuftCards(A.tufts, [jx + (randN() - 0.5) * 0.3, jh, jz + (randN() - 0.5) * 0.3], randN, { size: (s.nearBook ? 0.1 : 0.13 + 0.1 * randN()) * Math.min(1.6, thick), cam: layout.VIEW.position, heightAt, dry: 0.3 * randN() });
          A.tufts.sky = 1;
          stats.tuftCards = (stats.tuftCards || 0) + 1;
        }
        if (terrain && terrain.addContacts) contacts.push({ x: jx, z: jz, r: 0.14, k: 0.14, fall: 0.1 });
        nF++; stats.tufts++;
      }
      stats.fringe = nF;
      stats.fringeSites = fringe.length;
      stats.fringeBook = fringe.filter((s) => s.nearBook).length;
      A.groundSolid.sky = 1;
      // ---- v11n: ferns in the rocks' shade on the beach (the scanned fern, its own stream): where the rock hides
      // most of the sky at its foot, a few, never on open sand
      if (fern.length) {
        const shade = cands.filter((s) => s.d < 0.7 && s.cd > 6 && s.cd < 30 && skyAt(s.x, s.z) < 0.55);
        const usedF = [];
        for (const s of shade.sort(() => randN() - 0.5)) {
          if (usedF.length >= Math.round(5 * density)) break;
          if (usedF.some((u) => Math.hypot(u[0] - s.x, u[1] - s.z) < 2.0)) continue;
          usedF.push([s.x, s.z]);
          const part = fern[Math.floor(randN() * fern.length)];
          q.setFromAxisAngle(UP, randN() * 6.283);
          const scl = 1.1 + 0.6 * randN();
          m4.compose(pv.set(s.x, s.h - 0.04, s.z), q, sc.set(scl, scl, scl));
          const hgt = Math.max(0.05, part.box.max.y - part.box.min.y), phase = randN() * 6.283;
          A.fern.sky = skyAt(s.x, s.z) * 0.8;
          A.fern.mesh(part.geometry, m4, [0.8, 0.85, 0.85], (wp, lp) => {
            const hh = Math.max(0, Math.min(1, (lp.y - part.box.min.y) / hgt));
            return W(0, hh * hh, phase, 0, 0.7 * hh, 0.04 * scl, 0.7, 0.3);
          });
          A.fern.sky = 1;
          stats.glbPlants++;
        }
        stats.shadeFerns = usedF.length;
      }
    }
  }

  // ------------------------------------------------------------ 5c. dried fronds in the wrack drifts
  // terrain-dressing plans them with the driftwood (and beds them in its sand decal); they are built
  // here because they share the palm frond material
  for (const d of (terrain && terrain.drifts) || []) {
    for (const f of d.fronds || []) {
      // (v11h: no palms in the cove, so no fallen palm fronds either — built into the scrap only, which keeps
      // the shared random stream as it was; the driftwood stays)
      addFallenFrond(scrap, f, heightAt, rand);
      stats.fallenFronds = (stats.fallenFronds || 0) + 1;
    }
  }

  // ------------------------------------------------------------ 5a. beach morning glory
  // foreground runners creep in from beyond the right edge across the dry sand (scale cues close to the
  // camera, clear of UI zone C and the sketchbook rock); a looser mat at the back of the beach against
  // the right-hand rocks, where the sand is stable and nobody walks. The sand darkens under them
  // (terrain.addContacts).
  const blocked = (x, y, z) => inZoneC(x, y, z) || !clearOf(x, z, 0.1) || heightAt(x, z) < 0.62
    || (probe ? probe.sdf(x, y + 0.1, z) < 0.12 : false);
  // (the frame's lower-right corner is at x ≈ 1.4, z ≈ 12.8 and the sketchbook rock fills x −0.9…1.3 in
  // front of it, so the runners cross the visible sand between the rock and the camp, z ≈ 9.8–12.2)
  const mats = [
    { start: [5.2, 11.9], angle: Math.PI * 1.0, length: 4.2, branches: 2 },    // across the corner
    { start: [5.0, 10.9], angle: Math.PI * 1.03, length: 3.9, branches: 1 },   // to the rock's flank
    { start: [4.9, 10.0], angle: Math.PI * 0.97, length: 3.2, branches: 1 },   // between the rock and the camp
    { start: [-7.2, 13.2], angle: Math.PI * 1.85, length: 2.6, branches: 1 },
  ];
  for (let i = 0; i < Math.round(6 * density); i++) {
    const cx = 13 + 8 * rand(), cz = -9 + 12 * rand();
    mats.push({ start: [cx, cz], angle: rand() * Math.PI * 2, length: 3 + 3 * rand(), branches: 1 });
  }
  for (const m of mats) {
    addMorningGlory(A.groundHeart, A.groundSolid, m, heightAt, rand, blocked, { skyAt, contacts });
    stats.runners++;
  }
  if (terrain && terrain.addContacts && contacts.length) terrain.addContacts(contacts);
  progress(0.9);

  // ------------------------------------------------------------ materials + meshes
  // One mesh per material AND per screen region, so the water's band-cropped side renders (reflection,
  // refraction) frustum-cull what lies above the band. The arch's overgrowth (vines, canopy) and the
  // ground detail on the dry sand (runners, grass, flowers) are on LAYERS.NO_REFLECT: their reflection and
  // refraction are never in frame. Only trunks, roots, fronds and the pandanus cast shadows.
  const group = new THREE.Group();
  group.name = 'vegetation';
  const disposables = [];
  const addMesh = (acc, f, name, { cast = false, layer = LAYERS.DEFAULT } = {}) => {
    if (!acc.count) return;
    const geo = acc.toGeometry();
    const mesh = new THREE.Mesh(geo, f.material);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    if (cast) mesh.customDepthMaterial = f.depth;
    mesh.layers.set(layer);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    stats.drawCalls++;
    stats.triangles += geo.index.count / 3;
    disposables.push(geo);
  };
  const mat = (material, opts) => {
    const f = foliage(material, { env, ...opts });
    disposables.push(f.material, f.depth);
    return f;
  };
  const LEAF_TRANS = [0.32, 0.42, 0.12];
  const GROUND_TRANS = [0.1, 0.13, 0.04];      // leaves lying on the sand: little light comes through to us
  const glbMat = (parts, fallback) => {
    const m = parts.length ? parts.find((p) => p.material.alphaTest > 0 || p.material.transparent)?.material || parts[0].material : null;
    const mm = m ? m.clone() : new THREE.MeshStandardMaterial({ color: fallback, side: THREE.DoubleSide });
    mm.vertexColors = true;
    mm.side = THREE.DoubleSide;
    if (mm.map && !(mm.alphaTest > 0)) mm.alphaTest = 0.5;
    return mm;
  };
  // foliage seen only far away (the arch, 55–70 m): albedo + cut-out only — normal / AO / roughness maps
  // are sub-pixel there and would only cost texture fetches in the overdraw of the leaf masses. Fully
  // rough: a mass of leaves self-occludes its gloss, and thin cards seen edge-on would otherwise catch a
  // grey Fresnel sheen of sky that reads as pale, silvery leaves.
  const farMat = (parts, fallback) => {
    const mm = glbMat(parts, fallback);
    mm.normalMap = null; mm.aoMap = null; mm.roughnessMap = null; mm.metalnessMap = null;
    mm.roughness = 1; mm.metalness = 0;
    return mm;
  };
  // (v11n: the trunks and limbs take the moon rim too: a translucency program with no transmission)
  const RIM = [0.3, 0.36, 0.5];          // the moon rim (linear, × the shadowed moon key): leaves, bark, blades
  const barkM = mat(new THREE.MeshStandardMaterial({
    map: bark ? bark.map : null, normalMap: bark ? bark.normalMap : null, vertexColors: true, roughness: 0.92,
    color: bark ? 0xffffff : 0x6e6258,
  }), { translucency: [0, 0, 0], sheen: 0, rim: RIM.map((v) => v * 0.5), farHaze: 0.02 });
  // v11h: the trees' foliage — clump cards cut from scanned leaves (assets/cove-classic/leaf-clumps.webp), alpha
  // tested, translucent only against the light, greyed in the moonlight like every leaf (a dark blue-grey crown
  // whose outer leaves catch a little of the sky); the mip-scaled alpha keeps the crowns full at 60–90 m
  const leafM = mat(new THREE.MeshStandardMaterial({
    map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82,
    color: leafTex ? 0xffffff : 0x34482a,
  }), { translucency: [0.36, 0.42, 0.14], backlit: 1, sheen: 0.12, gloss: 0.4, alphaBoost: 0.45, nightFill: 1.4, nightGrey: 0.88, rim: RIM, farHaze: 0.02 });   // (v11h cove2: nightFill 2 → 3, the crowns' lit sides readable; v11n: the moon rim)
  const solidM = mat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }), { translucency: LEAF_TRANS, rim: RIM.map((v) => v * 0.6) });
  addMesh(A.bark, barkM, 'veg-bark', { cast: true });
  addMesh(A.leaves, leafM, 'veg-tree-leaves', { cast: true });
  addMesh(A.solid, solidM, 'veg-strap-leaves', { cast: true });
  // the arch's leaf masses: backlit leaves glow through (#9BB86A), the sky's grazing sheen is mostly
  // self-occluded inside a mass (gloss), so the curtains do not read as pale flat-lit ivy
  // (nightFill: the masses are dark leaves deep in the arch's shade — they take more of the opening's night
  // light, so they keep value inside them instead of reading as black cut-outs)
  addMesh(A.vines, mat(farMat(shrub, 0x45642e), { translucency: [0.62, 0.86, 0.22], sheen: 0.1, gloss: 0.3, nightFill: 1.7 }), 'veg-vines', { layer: LAYERS.NO_REFLECT });
  addMesh(A.canopy, mat(farMat(pachLeaves, 0x2e4a24), { translucency: LEAF_TRANS, sheen: 0.1, gloss: 0.4, nightFill: 1.5 }), 'veg-canopy', { layer: LAYERS.NO_REFLECT });
  addMesh(A.anth, mat(glbMat(anth, 0x2d4a22), { translucency: LEAF_TRANS, sheen: 0.5 }), 'veg-aroids');
  addMesh(A.cala, mat(glbMat(cala, 0x3c5a2a), { translucency: LEAF_TRANS, sheen: 0.45 }), 'veg-round-leaves');
  const fernM = mat(glbMat(fern, 0x3c5a2a), { translucency: LEAF_TRANS, sheen: 0.35 });
  addMesh(A.fern, fernM, 'veg-ferns');
  const groundHeartM = mat(glbMat(shrub, 0x45642e), { translucency: GROUND_TRANS, sheen: 0.25 });
  addMesh(A.groundHeart, groundHeartM, 'veg-ground-leaves', { layer: LAYERS.NO_REFLECT });
  // (v11h cove2: the beach drifts' own instance of the strap-leaf program: more of the opening's night light and
  // less greying, so the grass drifts read with form and light at blue hour instead of as dark flat strips)
  const groundSolidM = mat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }), { translucency: LEAF_TRANS, nightFill: 0.9, nightGrey: 0.55, rim: RIM });
  addMesh(A.groundSolid, groundSolidM, 'veg-ground-detail', { layer: LAYERS.NO_REFLECT });
  // (v11n, Part P) the scanned grass clumps on cards (assets/notes/grass-tufts.webp): alpha-tested, a little light
  // through the blades, the moon rim, greyed at night like the drifts
  if (tuftTex) {
    const tuftM = mat(new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 }),
      { translucency: [0.16, 0.2, 0.06], sheen: 0.15, alphaBoost: 0.35, gloss: 0.3, nightFill: 0.9, nightGrey: 0.6, rim: RIM });
    addMesh(A.tufts, tuftM, 'veg-grass-cards', { layer: LAYERS.NO_REFLECT });
  }
  // the rock flora: the shared programs; only the plants low by the sea (salt) are in the reflection
  addMesh(A.rockSolid, solidM, 'veg-rock-plants', { layer: LAYERS.NO_REFLECT });
  addMesh(A.rockSalt, solidM, 'veg-rock-salt');
  addMesh(A.rockFern, fernM, 'veg-rock-ferns', { layer: LAYERS.NO_REFLECT });
  addMesh(A.rockCreeper, groundHeartM, 'veg-rock-creepers', { layer: LAYERS.NO_REFLECT });

  // ------------------------------------------------------------ the palms → Notes (v11 pass 4)
  const palmsHotspot = notesTrees.length ? buildPalmsHotspot(notesTrees, env, group, disposables) : null;

  // ------------------------------------------------------------ v11n (Part P): a few fireflies by the Notes trees
  // homes round the trees' feet and under their crowns, 0.8–2.8 m up (veg-fireflies.js)
  let fireflies = null;
  if (notesTrees.length && !(env.params && env.params.get('fireflies') === '0')) {
    const homes = [];
    const R = mulberry32(4242);
    for (const t of notesTrees) {
      const n = t.H > 10 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2, r = 1.5 + 3 * R();
        homes.push([t.base.x + Math.cos(a) * r - 1.5, t.base.z + Math.sin(a) * r + 1.5, 0.8 + 2 * R()]);
      }
    }
    fireflies = createCoveFireflies(THREE, { env, heightAt, homes: homes.slice(0, 6), layer: LAYERS.NO_REFLECT });
    group.add(fireflies.object);
    disposables.push(fireflies);
    stats.fireflies = fireflies.count;
  }

  // (v11n, Part Q) the pointer's push on the grass and plants (veg-push.js; the spring uniforms read in veg-materials)
  // (the owner, live: "no interactions with the grass and stuff for now": off unless ?vegpush=1)
  const push = env.params && env.params.get('vegpush') === '1' ? createPointerPush(env, heightAt) : null;
  if (push) disposables.push(push);

  stats.buildMs = Math.round(performance.now() - t0);
  progress(1);
  return {
    object: group,
    stats,
    hotspots: palmsHotspot ? [palmsHotspot.entry] : [],
    update(dt) {
      if (palmsHotspot) palmsHotspot.update(dt);
      if (fireflies) fireflies.update(env.time || 0, dt);
      if (push) push.update(dt);
    },
    dispose() {
      if (palmsHotspot) palmsHotspot.dispose();
      for (const d of disposables) if (d && d.dispose) d.dispose();
    },
  };
}

// The exterior palms as one story object (→ Notes). Proxy: one invisible mesh of boxes, a box over each crown
// (its fronds arch out ≈ 0.8 of a frond length and droop below the crown) and three along each trunk, so the
// pointer finds a palm wherever it is drawn but not the open sky between them. interaction.js raycasts it on
// LAYERS.HOTSPOT and hides it where the right wall's rock stands in front (env.rockSDF). The label's leader
// ends just above the tallest crown (hotspot.anchor).
const PALM_HOVER = { amount: 0.8, rise: 0.7, fall: 0.45 };   // (v11n, Part P: slow both ways, never a snap back)   // sway amount when hovered; ease rates (1/s) in and out
function buildPalmsHotspot(palms, env, group, disposables) {
  const boxes = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  const addBox = (cx, cy, cz, sx, sy, sz, dir = null) => {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
    if (dir) q.setFromUnitVectors(up, d.copy(dir).normalize()); else q.identity();
    m.compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    boxes.push(g.attributes.position.array);
    g.dispose();
  };
  let top = null, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of palms) {
    if (p.crownBox) {
      // (v11n, Part P: the click area and label were far above the trees) the crown's own box (its clumps' extent,
      // 90 % of it so the open sky at its corners stays sky), the trunk up to the fork, the label just over the crown
      const bx = p.crownBox, c = new THREE.Vector3(), sz = new THREE.Vector3();
      bx.getCenter(c); bx.getSize(sz);
      addBox(c.x, c.y, c.z, sz.x * 0.9, sz.y * 0.9, sz.z * 0.9);
      const w = Math.max(1.2, (p.r0 || 0.3) * 4);
      for (let i = 0; i < 3; i++) {
        const a = p.center(i / 3), b = p.center((i + 1) / 3);
        const m = a.clone().add(b).multiplyScalar(0.5);
        addBox(m.x, m.y, m.z, w, a.distanceTo(b) + 0.4, w, b.clone().sub(a));
      }
      if (!top || bx.max.y > top.y) top = new THREE.Vector3(c.x, bx.max.y + 0.6, c.z);
      minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
      continue;
    }
    const fl = p.frondLen || 4.5;
    addBox(p.top.x, p.top.y - 0.25 * fl, p.top.z, 1.6 * fl, 1.15 * fl, 1.6 * fl);
    for (let i = 0; i < 3; i++) {
      const a = p.center(0.04 + 0.3 * i), b = p.center(0.04 + 0.3 * (i + 1));
      const c = a.clone().add(b).multiplyScalar(0.5);
      addBox(c.x, c.y, c.z, 2.8, a.distanceTo(b) + 0.6, 2.8, b.clone().sub(a));
    }
    if (!top || p.top.y > top.y) top = p.top.clone().setY(p.top.y + 0.3 * fl);
    minX = Math.min(minX, p.top.x); maxX = Math.max(maxX, p.top.x); minZ = Math.min(minZ, p.top.z); maxZ = Math.max(maxZ, p.top.z);
  }
  const n = boxes.reduce((k, a) => k + a.length, 0), pos = new Float32Array(n);
  let o = 0;
  for (const a of boxes) { pos.set(a, o); o += a.length; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const proxy = new THREE.Mesh(geo, proxyMat);
  proxy.name = 'hotspot:palms';
  proxy.layers.set(LAYERS.HOTSPOT);
  proxy.updateMatrixWorld(true);
  group.add(proxy);
  disposables.push(geo, proxyMat);

  // the hover sway: centred on the crowns, reaching every exterior palm (and little else above 4 m)
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 9;
  if (!env.uniforms.uHoverSway) env.uniforms.uHoverSway = { value: new THREE.Vector4(0, 0, 1, 0) };
  const sway = env.uniforms.uHoverSway;
  sway.value.set(cx, cz, radius, 0);
  let target = 0, amount = 0, vel = 0;

  const center = new THREE.Vector3();
  geo.boundingBox.getCenter(center);
  const entry = {
    id: 'palms', section: 'notes', title: 'Trees', object: proxy, proxy,
    anchor: top, center: top.clone().setY(top.y - 2), radius: geo.boundingSphere.radius,
    setHover(on) { target = on ? PALM_HOVER.amount : 0; },
    setActive() { /* the camera never moves */ },
  };
  if (!Array.isArray(env.hotspots)) env.hotspots = [];
  env.hotspots.push(entry);
  const offHover = typeof env.on === 'function' ? env.on('hotspot:hover', (e) => { target = e && e.id === 'palms' ? PALM_HOVER.amount : 0; }) : null;
  return {
    entry,
    update(dt) {
      // (v11n, Part P: "smoother and slow ... no snap back") a critically damped spring: it eases in and eases out,
      // its rate never jumps when the pointer arrives or leaves
      const h = Math.min(0.05, Math.max(0, Number(dt) || 0));
      const w = target > amount ? PALM_HOVER.rise * 2 : PALM_HOVER.fall * 2;
      vel += ((target - amount) * w * w - 2 * w * vel) * h;
      amount = Math.max(0, amount + vel * h);
      if (Math.abs(target - amount) < 1e-3 && Math.abs(vel) < 1e-3) { amount = target; vel = 0; }
      // held still under reduced motion / Still: no extra movement then
      sway.value.w = (env.reducedMotion || env.motion === 'still') ? 0 : amount;
    },
    dispose() {
      if (typeof offHover === 'function') offHover();
      const i = env.hotspots.indexOf(entry);
      if (i >= 0) env.hotspots.splice(i, 1);
      sway.value.w = 0;
    },
  };
}

