// ─────────────────────────────────────────────────────────────────────────────
//  Contact world — the hill's wind (js/worlds/contact-field.js). v11: the hill now blows in the SHARED
//  wind field (js/lib/wind-field.js: a prevailing breeze from the left that slowly turns, swells and
//  lulls over minutes, gust fronts that rise fast and recover slowly). The grass (its GLSL twin,
//  contact-hill.js) and the hill's sound (js/audio/audio-contact.js) read the SAME field at the SAME
//  clock, so a gust front is heard in the grass where it is seen bending it.
//
//    clock                    { t }: the world's own clock (js/worlds/contact.js writes it every frame;
//                             null while the world is not up). The sound reads it, so both agree even
//                             though the world's clock starts a little into the breeze.
//    hillGust(x, d, t) → 0..1 the gust at a point (x metres right of the viewer, d metres ahead)
//    hillWind(x, d, t, out)   → { gust, strength, swell, x, d } (wind-field.js windSample)
//    HILL_GUST_GLSL           the shared field's GLSL (windDir, windSwell, windGust, windStrength, windBend)
// ─────────────────────────────────────────────────────────────────────────────
import { windGust, windSample, WIND_FIELD_GLSL } from '../lib/wind-field.js';

export const clock = { t: null };

export function hillGust(x, d, t) { return windGust(x, d, t); }
export function hillWind(x, d, t, out = {}) { return windSample(x, d, t, out); }

export const HILL_GUST_GLSL = WIND_FIELD_GLSL;
