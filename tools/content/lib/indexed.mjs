/*
  True-colour art to the game's 8-bit pair, `.RAW` indices and a 768-byte `.ACT`, at any size. OpenPhotex's
  `encodeRawTexture` does the square case; full-screen art (640 x 480), cockpit parts and font sheets are not square,
  so the same median cut and nearest-colour mapping are used directly here.

  With `keyed`, a texel under half alpha takes index 0 (the colour key the game's cutout art uses) and the palette's
  other 255 entries hold the colours.
*/
import { medianCutPalette, quantizeToPalette, sampleForPalette } from "../../../src/vendor/openphotex/texture/encode.js";

/** `{ raw, act }` for `rgba` (8-bit, width x height). */
export function encodeIndexed(rgba, width, height, { keyed = null } = {}) {
  const hasAlpha = keyed ?? rgba.some((v, i) => i % 4 === 3 && v < 128);
  // Transparent texels never reach the histogram (sampleForPalette skips alpha under 128).
  const colours = medianCutPalette(sampleForPalette(new Map(), rgba, Math.min(width * height, 1 << 18)), hasAlpha ? 255 : 256);
  const act = new Uint8Array(768);
  const first = hasAlpha ? 1 : 0;
  colours.forEach((c, i) => act.set(c, (first + i) * 3));
  // A palette shorter than its room (flat art) leaves the rest black; nearest-colour never picks an unused slot
  // over a used one of the same colour, as quantizeToPalette searches in order.
  for (let i = first + colours.length; i < 256; i++) act.set(colours[colours.length - 1] ?? [0, 0, 0], i * 3);
  const flat = hasAlpha ? rgba : forceOpaque(rgba);
  return { raw: quantizeToPalette(flat, width, height, act), act };
}

/** Indices on a palette given (art that shares one). */
export const onPalette = (rgba, width, height, act) => quantizeToPalette(rgba, width, height, act);

function forceOpaque(rgba) {
  const out = new Uint8Array(rgba);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

/**
 * Indices on an MTM2 level palette (OpenPhotex `mtm2LevelPalette`): only its authored band and white, 10 to 229, are
 * used, the system colours either side never. With `keyed`, texels under half alpha take index 0.
 */
export function onLevelPalette(rgba, width, height, act, { keyed = false, first = 10, last = 229 } = {}) {
  const out = new Uint8Array(width * height);
  const memo = new Map();
  for (let i = 0; i < out.length; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    if (keyed && rgba[i * 4 + 3] < 128) { out[i] = 0; continue; }
    const key = (r << 16) | (g << 8) | b;
    let best = memo.get(key);
    if (best === undefined) {
      let d = Infinity;
      for (let k = first; k <= last; k++) {
        const e = (act[k * 3] - r) ** 2 + (act[k * 3 + 1] - g) ** 2 + (act[k * 3 + 2] - b) ** 2;
        if (e < d) { d = e; best = k; }
      }
      memo.set(key, best);
    }
    out[i] = best;
  }
  return out;
}
