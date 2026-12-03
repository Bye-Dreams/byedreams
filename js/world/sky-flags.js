// The classic cove's sky look switches (v11n final review). One line each, so a change can be reverted in one line.
//
//   COVE_SKY_V2   true: the photographic, moonlit cumulus of assets/sky/strips-v2/ (tools/cove_classic_clouds.py
//                 --set v2: the Notes world's cumulus cards in three depth layers), lit from the low moon on the left
//                 (sky-clouds.js gradeMoon), more crisp stars and a faint Milky Way across the upper sky, and a
//                 slightly smaller wide moon halo (sky-shader.js). false: the Part S sky (assets/sky/strips/).
//                 Dev: ?skyv2=0 / ?skyv2=1 overrides it for one load (A/B).
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('skyv2') : null;
const DEFAULT_V2 = true;                     // <- the one line: false reverts to the Part S sky
export const COVE_SKY_V2 = q === '0' ? false : q === '1' ? true : DEFAULT_V2;
