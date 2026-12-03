// The far land beyond the cove (v7) — authored, read-only data shared by the runtime (land.js), the
// generator (land-gen.js: the offline bake in tools/land_bake.py and the dev worker path) and siblings.
// No three.js, no DOM: importable from workers.
//
// Coordinates: the fixed camera's POLAR frame, so the composition is authored in screen terms.
//   az  degrees from straight out to sea (−Z), + to the right;   r  metres from the camera (horizontal);
//   heights in metres above the sea (y = 0).
// At 16:9 (layout.VIEW, 50° vertical FOV, yawed 4° right): screen x ≈ 0.5 + tan(az − 4°) / 1.658; a point
// e degrees above the sea horizon lands at y ≈ 0.575 − tan(e) / 0.9326 (the opening's top edge ≈ y 0.40).
//
// v7 (owner brief: "layered coastal ridges, weathered volcanic / tropical island forms, eroded cliffs and
// headlands … no repeated triangular spikes"): the Lofoten horns are gone. The layers, nearest first:
//   A   basalt headland (0.75–1.6 km, right): flood-basalt sea cliff seen obliquely, stepped faces and
//       grassy ledges, clefts, a small waterfall thread, white surf at the foot; its tip (az ≈ 10.5°) sits
//       under the golden-hour sun (az 13°, 6°).                                          haze ≈ 20–25 %
//   B   eroded volcanic massifs (2.7–4.9 km, right, behind A): overlapping rounded massifs of uneven height
//       and spacing, a cliffed headland spur in front, fluted (pali) faces, forest on the lower slopes; the
//       big right waterfall drops from a hanging valley on the main massif's face.        haze ≈ 40 %
//   C2  basalt island (2.9–4.4 km, left): two blocks — a high domed west end behind the telescope and a
//       cliffed headland — joined by a low saddle; the big left waterfall plunges from that headland's
//       lip straight into the sea from a recessed alcove (x ≈ 0.33); its tail ends at az −3°.  haze ≈ 40 %
//   B2  higher volcanic ridges further back (5.6–8.6 km, right), seen between and above B's summits. ≈ 50–55 %
//   C   the far volcanic range (7.6–11 km, far left, behind C2 and the telescope): broad soft ridges. ≈ 70 %
//   N   (v11n) the NEAR headland (1.15–1.45 km, left): a low basalt sea cliff stepping out from behind the telescope
//       rock toward the open centre, in front of C2's tail — the left reads near → mid → far.            ≈ 15–20 %
// The centre of the opening (screen x ≈ 0.43–0.56, az −2.5…+9.5°) is open sea horizon: no layer there.
// There are no sea stacks (the owner asked for them to be removed).
//
// Each layer is a heightfield in its own local frame (land-gen.js makeFrame): centred on the sector,
// U across the view (right), V away from the camera; `cell` metres per texel.

// The camera position the layers were authored and baked for (= layout.VIEW.position; land.js warns if
// they ever differ — the bake stays valid, only the composition would drift).
export const CAM = [-2.5, 2.62, 17];

// Bump when the generator's output format or the defs change in a way that needs a re-bake
// (tools/land_bake.py writes it into assets/land/land.json; land.js refuses a mismatched bake and
// falls back to generating in workers).
export const LAND_FORMAT = 3;

// Volcanic massif: [az, r, h, radius across (m), radius in depth (m), character]
//   character: { cone: 0 rounded bell … 1 cone, flat: 0–0.4 a broad summit plateau (eroded shield), crest:
//                summit / notch undulation along the ridge (0–0.4), cliff: 0–1 steeper seaward face, seed }
const M = (az, r, h, ra, rd, ch = {}) => [az, r, h, ra, rd, ch];

export const LAYER_DEFS = [
  {
    name: 'A', type: 'faroe', seed: 11, az: [9.3, 42], r: [700, 1750], cell: 1.8,
    // the coast recedes obliquely from the near right (az 42°, 0.77 km) to the tip (az 10.5°, 1.5 km)
    coast: [[6, 1560], [9, 1530], [11, 1500], [14, 1400], [18, 1270], [22, 1150], [27, 1020], [32, 910], [37, 830], [42, 770]],
    // cliff-top height along the coast: low at the tip, a saddle, then climbing to the right
    top: [[10.2, 0], [10.8, 22], [12.3, 40], [14.5, 58], [17.5, 80], [20.5, 72], [23, 58], [25.5, 70], [28.5, 92], [32, 108], [37, 120], [42, 130]],
    inland: 0.3, seaCliff: 16, faceSlope: 1.25, coastJag: 9, cleftFreq: 1.3,
    // buttresses wander with height instead of running straight from the sea to the crest (metres)
    faceWander: 12,
    // [az, range, height, radius]: three low skerries off the point (x ≈ 0.56–0.57 at 16:9, at the edge
    // of the open centre, 2–4 px tall at 1080p) so the tip does not end in a knife cut
    skerries: [[9.6, 1500, 2.4, 11], [9.95, 1462, 3.8, 17], [10.35, 1436, 2.1, 10]],
    // [az, metres inland, height, radius]: rounded grassy summits
    summits: [[16.5, 260, 26, 260], [27.5, 330, 34, 300], [33.5, 360, 46, 260]],
    erosion: { density: 0.5, radius: 2, erodeS: 0.25, maxSteps: 50 },
    terrace: { h: 13, strength: 0.85, dip: 0.01 },
    // runtime look: haze multiplier on the physical aerial perspective, its floor by night (moonlit air),
    // the share of the detail textures' contrast kept at this range
    look: { haze: 0.8, hazeNight: 0.5, detail: 1.0 },   // (v11n Part Q: every night haze floor lower — darker, readable silhouettes with inner form)
  },
  {
    // the crest seen from the camera: a cliffed headland spur just over A's tip (≈ 4°), a blunt shoulder
    // (≈ 6.5°), a notch, the broad main massif (≈ 8°, the waterfall on its face), then uneven summits
    // receding to the right behind the palms and the arch
    name: 'B', type: 'volcanic', seed: 23, az: [12.5, 46], r: [2700, 4900], cell: 4.0,
    massifs: [
      M(13.9, 3000, 215, 250, 300, { cone: 0.2, crest: 0.15, cliff: 0.7 }),
      M(17.4, 3650, 400, 400, 420, { cone: 0.05, flat: 0.3, crest: 0.3 }),
      // (fix round) the main massif is one weathered volcano: its summit over the waterfall's hanging valley,
      // then a broad eroded shoulder ~16 % lower to the right instead of a second, matching pyramid
      M(22.3, 3950, 545, 540, 500, { cone: 0.06, flat: 0.25, crest: 0.16, cliff: 0.6 }),
      M(26.0, 4100, 460, 580, 500, { cone: 0.0, flat: 0.55, crest: 0.1, seed: 9 }),
      M(29.2, 3500, 420, 380, 400, { cone: 0.1, flat: 0.2, crest: 0.3, seed: 4 }),
      M(34.6, 4150, 600, 560, 520, { cone: 0.1, flat: 0.25, crest: 0.3, seed: 5 }),
      M(40.6, 3700, 470, 420, 450, { cone: 0.15, crest: 0.3, seed: 6 }),
      M(44.6, 3200, 300, 300, 350, { cone: 0.2, seed: 7 }),
    ],
    // [az, r, radius across, radius in depth, depth m]: saddles / valley heads bitten from the crest
    cuts: [[20.5, 3700, 170, 380, 80], [31.7, 3900, 150, 380, 70]],
    blend: 45, rough: 0.32, serr: 22, base: 18, seaCliff: 30, flute: 26, fluteFreq: 0.016,
    erosion: { density: 3.0, radius: 2, erodeS: 0.55, maxSteps: 100, capacity: 6 },
    look: { haze: 1.05, hazeNight: 0.58, detail: 0.8 },
  },
  {
    name: 'B2', type: 'volcanic', seed: 29, az: [13.5, 46], r: [5600, 8600], cell: 8.0,
    massifs: [
      M(15.4, 7000, 640, 900, 800, { cone: 0.05, flat: 0.25, crest: 0.25 }),
      M(20.8, 7600, 860, 1100, 900, { cone: 0.05, flat: 0.3, crest: 0.3 }),
      M(28.4, 7200, 940, 1350, 900, { cone: 0.05, flat: 0.3, crest: 0.35 }),
      M(34.0, 7800, 920, 1100, 900, { cone: 0.1, flat: 0.25, crest: 0.3 }),
      M(40.2, 7100, 880, 800, 850, { cone: 0.2, crest: 0.25 }),
      M(45.2, 7500, 780, 700, 800, { cone: 0.15 }),
    ],
    cuts: [[24.2, 7400, 300, 700, 120]],
    blend: 90, rough: 0.3, serr: 26, base: 22, seaCliff: 40, flute: 30, fluteFreq: 0.009,
    erosion: { density: 2.5, radius: 2, erodeS: 0.5, maxSteps: 90, capacity: 6 },
    look: { haze: 1.35, hazeNight: 0.68, detail: 0.5 },   // (v11n: a step lighter than B)
  },
  {
    // two blocks joined by a low saddle: the high west end (behind the telescope; its rise from the sea is
    // hidden by the arch's left leg), the cliffed headland
    // with the big waterfall (az −12.2°), then a low tail with a second, small fall
    name: 'C2', type: 'faroe', seed: 37, az: [-31, -2.5], r: [2900, 4400], cell: 4.5,
    coast: [[-31, 3520], [-28, 3450], [-20, 3300], [-14, 3330], [-8, 3420], [-2.5, 3520]],
    depth: [[-31, 600], [-27, 700], [-18, 820], [-10, 640], [-2.5, 280]],
    top: [[-30.6, 0], [-29.8, 150], [-28.6, 270], [-27.0, 320], [-25.2, 338], [-23.4, 345], [-21.4, 330], [-19.6, 260], [-18.1, 170], [-16.8, 130],
          [-15.4, 150], [-14.5, 222], [-13.3, 244], [-11.6, 250], [-10.4, 238], [-9.4, 196], [-8.6, 150], [-7.4, 128], [-5.6, 84], [-4.0, 42], [-3.1, 0]],
    inland: 0.08, seaCliff: 40, faceSlope: 1.6, coastJag: 18, cleftFreq: 1.1, cleft: 0.2, knolls: 0.05, faceWander: 12,
    summits: [[-23.8, 260, 34, 420]],
    erosion: { density: 0.5, radius: 2, erodeS: 0.3 },
    terrace: { h: 22, strength: 0.55, dip: 0.01 },
    look: { haze: 0.92, hazeNight: 0.58, detail: 0.8 },
  },
  {
    name: 'C', type: 'volcanic', seed: 51, az: [-38, -2.5], r: [7600, 11200], cell: 14.0,
    massifs: [
      M(-35.2, 9400, 900, 1150, 1200, { cone: 0.2, crest: 0.25 }),
      M(-27.6, 9900, 1050, 1250, 1200, { cone: 0.1, flat: 0.2, crest: 0.25 }),
      M(-19.8, 9300, 900, 1050, 1100, { cone: 0.06, flat: 0.25, crest: 0.3 }),
      M(-13.4, 9700, 700, 950, 1000, { cone: 0.05, flat: 0.3, crest: 0.22 }),
      M(-8.2, 9400, 560, 900, 900, { cone: 0.15, crest: 0.25 }),
      M(-4.8, 9700, 280, 700, 700, { cone: 0.1 }),
    ],
    blend: 120, rough: 0.3, serr: 30, base: 28, seaCliff: 45, flute: 30, fluteFreq: 0.006,
    erosion: { density: 1.2, radius: 2, erodeS: 0.4 },
    // (v11n, Part P atmospheric perspective: the far range a clearer step lighter and bluer than C2 in front of it)
    look: { haze: 2.0, hazeNight: 0.76, detail: 0.35 },
  },
  {
    // (v11n, BRIEF_V11 Part N: "some coastal rocks are closer and some further, but don't overdo that") the NEAR
    // headland: a low, dark basalt sea cliff at 1.15–1.45 km stepping out from behind the telescope rock toward the
    // open centre (its tip at az −3.3°, x ≈ 0.42 at 16:9), in front of C2's low tail, so the left reads near (N) →
    // mid (C2, 3–4 km) → far (C, 8–11 km), each step hazier and bluer. Low skerries off the tip are part of the headland (no stacks).
    name: 'N', type: 'faroe', seed: 61, az: [-22, -1.9], r: [980, 1760], cell: 2.0,
    // its root runs in from behind the telescope rock (its end hidden there), dips to a low saddle in front of the waterfall's foot (≈ 0.6°
    // high there, the fall spans 0–4°), rises to a rounded knoll and tapers to the point
    coast: [[-22, 1140], [-17.2, 1150], [-14, 1160], [-12, 1190], [-10, 1230], [-8, 1280], [-6, 1330], [-4.5, 1390], [-3, 1440], [-1.9, 1470]],
    depth: [[-22, 420], [-17.2, 400], [-12, 320], [-8, 260], [-5, 160], [-3, 60], [-1.9, 20]],
    top: [[-21.5, 30], [-18, 33], [-16.6, 34], [-15.0, 30], [-13.6, 18], [-12.6, 11], [-11.8, 15], [-10.8, 32], [-9.6, 45], [-8.4, 42], [-7.2, 33], [-6.0, 24], [-5.0, 15], [-4.1, 7], [-3.4, 0]],
    inland: 0.12, seaCliff: 18, faceSlope: 1.1, coastJag: 7, cleftFreq: 1.5, cleft: 0.35, knolls: 0.08, faceWander: 8,
    summits: [[-9.6, 90, 8, 150]],
    skerries: [[-3.05, 1440, 2.2, 9], [-2.75, 1452, 1.4, 7]],
    erosion: { density: 0.5, radius: 2, erodeS: 0.25, maxSteps: 50 },
    terrace: { h: 8, strength: 0.6, dip: 0.012 },
    look: { haze: 0.66, hazeNight: 0.42, detail: 1.0 },
  },
];

// The waterfalls, drawn by land.js's light pass on their layer's steep pixels (the generator also cuts a
// sea-cliff fall's alcove and lip into the heightfield). Fields: layer, az (deg), halfWidth of the upper
// drop (m), top (the lip, m), bottom (where it lands, m), ledge (a cascade step, m; 0 = none) and jog (the
// sideways step of the lower drop there, m), strength (0–1), alcove (m the cliff recedes round a Faroe fall).
//   C2  the big left fall: off the headland's lip straight into the sea (≈ 250 m, ≈ 4° tall)
//   B   the big right fall: a long ribbon from a hanging valley on the main massif's face, in two drops;
//       its foot is hidden behind A's ridge
//   A   a Múlafossur-like thread in two drops (small, 60 m)
//   C2  a thin secondary thread on the low tail
export const FALLS = [
  // (v11n Part Q: "a straight vertical waterfall line": thinner, fainter, broken into strands from higher up)
  { layer: 'C2', az: -12.2, halfWidth: 6, top: 246, bottom: 0, ledge: 0, jog: 0, strength: 0.75, alcove: 70 },
  { layer: 'B', az: 22.1, halfWidth: 12, top: 470, bottom: 200, ledge: 345, jog: 9, strength: 0.9 },
  { layer: 'A', az: 24.6, halfWidth: 0.7, top: 60, bottom: 0, ledge: 33, jog: 3.5, strength: 0.8 },
  { layer: 'C2', az: -6.9, halfWidth: 2.6, top: 108, bottom: 0, ledge: 0, jog: 0, strength: 0.55, alcove: 25 },
];

// Isolated summits for the sky module's orographic cap clouds: [azDeg, elDeg, widthDeg] — the summit's
// azimuth and elevation above the sea horizon as seen from the camera (earth curvature + refraction
// included), and the width of the top ~15 % of the peak. Measured on the baked heightfields by
// tools/land_bake.py (printed at the end of a bake; paste here when the layers change). Also published
// at runtime as env.land.peaks once the land is ready.
export const PEAKS = [
  [-35.0, 5.7, 1.3],    // C's west massif, far left beyond C2
  [35.4, 8.6, 1.7],     // B's massif at az 34.6 (behind the palms; the main massif is now a dome + shoulder)
  [36.7, 8.9, 0.9],     // a second summit just right of it (B / B2 skyline)
];
