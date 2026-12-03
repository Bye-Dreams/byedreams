// ─────────────────────────────────────────────────────────────────────────────
//  Contact world — the composition (js/worlds/contact-layout.js). Pure, no imports.
//
//  v11 (docs/BRIEF_V11.md decision 3 and Part E.5; the owner's reference 34 is the GUIDE, never the
//  pixels): a windswept hill above the world at blue hour. Seen from low among the grass, tilted up: the
//  hill rises high on the left and falls away to the right over the lower third, a great band of cumulus
//  (peach-lit crowns, violet-grey body, deep blue-grey underside) across the middle, wisps in a deep indigo
//  sky, a thin crescent moon high on the right.
//
//  The sky MOVES: "a really long version of the clouds, sliding to the right" (the owner). Two very long,
//  seamlessly wrapping panoramas built from cloud photography by tools/contact_sky.py (Wikimedia Commons,
//  CC0 / CC BY-SA, credited in assets/CREDITS.md), each ~4.1 design-frame widths long, slide steadily to
//  the right at their own speeds (parallax; their loops are 7 and 17 minutes and never line up the same
//  way twice). A strip's phase is its offset when the visit opens (contact.js START_T): the band opens on
//  its hero crown placed as 34 places its great cumulus:
//    far      the high wisps and a low hazed bank along the horizon (slow)
//    band     the great cumulus band over its continuous hazy body (nearer: faster, breathes, the light
//             on its crowns comes and goes)
//  Behind both: the open sky's gradient and the crescent moon (js/worlds/contact.js SKY_FS), fixed.
//  The hill and its plants are 3D (contact-hill.js); the words are DOM (js/ui/sections/contact.js), written
//  where 34 writes them, and the calm under them is fixed to the SCREEN while the clouds pass.
//
//  Units: the DESIGN FRAME is 16:9 (34's own frame) and is scaled to COVER the window (like
//  background-size: cover), centred (a window wider than 16:9 loses more of the frame below than above),
//  so the band and the words keep their places whatever the window's shape. u, v are 0..1 across the
//  design frame's width and height.
//
//    PANO     [{ id, src, w, h (texels), vspan (the strip covers v 0..vspan), speed (design frames per
//                second, to the right), phase (frames: the offset the visit opens on; at offset o the
//                window shows strip [-o, 1 - o]), flow: [amp, freq] (the
//                breathing: a slowly evolving displacement), light (how much a crown's light comes and
//                goes) }]
//    MOON     { u, v, r (share of the frame's height), lit (screen direction of the lit limb), phase (degrees) }
//    WORDS    where 34 writes the message (design frame u / v): the block's left, top, width, the prompt
//    ink      the words' block (CSS px), written by the section view, read by the world: the cloud is
//             softly deepened under it so the cream ink keeps AA contrast. { on, x0, y0, x1, y1 }
//
//  composition(W, H) → { W, H, frame: { x, y, w, h }, moon: { x, y, r } (CSS px) }
// ─────────────────────────────────────────────────────────────────────────────

/** The fixed camera: sitting in the grass, eye 0.75 m above the ground, tilted up into the sky. */
export const VIEW = { fov: 50, pitch: 8, eye: 0.75 };
/** Y (share of the window's height) where the eye level falls in this framing. */
export const HORIZON_Y = 0.5 + 0.5 * Math.tan((VIEW.pitch * Math.PI) / 180) / Math.tan((VIEW.fov * Math.PI) / 360);

// (v11q, Part Q "clouds a little slower": every strip ~20 % slower than v11h's 1/250, 1/170, 1/105)
export const PANO = [
  // 9216 / (1152 / 0.92 · 16/9) = 4.14 frames: one loop ≈ 7.2 min at 1/105 frame per second (the far one ≈ 17 min)
  { id: 'far', src: 'assets/contact/pano-far.webp?v=11z2', w: 6144, h: 768, vspan: 0.92, speed: 1 / 310, phase: 0.35, flow: [0.0012, 2.0], light: 0.0 },
  // (v11h) the low far banks between the band's base and the hill: farther, so slower than the band (~14 min a loop)
  // (v11: the low layer at the band's resolution, 9216 x 1152, the same 4.14 frames long: tools/contact_sky_v7.py)
  { id: 'low', src: 'assets/contact/pano-low.webp?v=11z2', w: 9216, h: 1152, vspan: 0.92, speed: 1 / 210, phase: 1.2, flow: [0.001, 2.0], light: 0.0 },
  { id: 'band', src: 'assets/contact/pano-band.webp?v=11z5', w: 9216, h: 1152, vspan: 0.92, speed: 1 / 130, phase: 3.94, flow: [0.0016, 2.2], light: 0.06 },   // (fix round 2: a gentler breath, no wavy double contours)
];
/** a strip's length in design-frame widths */
export const framesOf = (p) => p.w / ((p.h / p.vspan) * (16 / 9));

// where 34 has it. (v11h) lit: the direction its lit limb faces on screen (x right, y up: toward the set sun,
// right and a little down); phase: the sun-moon-viewer angle in degrees (130: a thin crescent, ~18 % lit)
export const MOON = { u: 0.9075, v: 0.1267, r: 0.021, lit: [0.85, -0.5], phase: 130 };

// 34's message block: "Contact" at (455, 205), the form's right edge at 1185 of 1600, the × at (1277, 226);
// the prompt sits where the kicker line will be (the words grow around it)
export const WORDS = { u: 455 / 1600, v: 200 / 900, w: 730 / 1600, xU: 1277 / 1600, xV: 226 / 900, promptV: 304 / 900 };

/** The words' block on the cloud (CSS px), kept up to date by js/ui/sections/contact.js. */
export const ink = { on: false, x0: 0, y0: 0, x1: 0, y1: 0 };
/** The prompt's box (CSS px) while it shows alone: the world keeps AA contrast under it too. */
export const inkPrompt = { on: false, x0: 0, y0: 0, x1: 0, y1: 0 };

export function frameOf(W, H) {
  const fw = Math.max(W, (H * 16) / 9), fh = (fw * 9) / 16;
  // wider than 16:9: the frame is cropped more below than above, so the moon and the crowns stay in view
  return { x: (W - fw) / 2, y: (H - fh) * 0.3, w: fw, h: fh };
}

export function composition(W, H) {
  const f = frameOf(W, H);
  const r = MOON.r * Math.min(f.h, H * 1.15);
  // (a window narrower than 16:9 crops the frame's sides: the moon stays whole inside the window)
  return { W, H, frame: f, moon: { x: Math.min(f.x + MOON.u * f.w, W - 3.5 * r - 32), y: Math.max(f.y + MOON.v * f.h, 0.1 * H), r } };
}
