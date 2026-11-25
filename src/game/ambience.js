/*
  A track's own ambience (track format version 6, section "Ambience"; openmtm2.github.io
  proposals/track-format-v6.md): optional .TXV keys for its sky, haze and light, in Clear weather.
  OpenPhotex reads the keys; this builds the sky texture and scales the haze to the view.

    skyTopColor=r,g,b        the sky straight up (0..255)
    skyBottomColor=r,g,b     the sky at the horizon
    skyHorizon=0..1          where between the horizon (0) and the zenith (1) the top colour is reached
    skyImage=ART\X.PNG       a full-colour picture round the horizon, over the gradient (its alpha shows the gradient)
    fogColor=r,g,b           the haze's colour
    fogStartFt, fogEndFt     where the haze starts and where it is complete
    lightTint=r,g,b          the light's hue as multipliers (scaled to a mean of 1: the scene's level is kept)

  The haze's distances are scaled to the view: what the track asks between start and end is laid
  over the port's own clear-day range, so a game made with a short view (Motorhead's 180 m) keeps
  its colour and its proportions without a wall of fog at the bumper.
*/
import { readTxvAmbience } from "../vendor/openphotex/mtm/txv.js";

/** The ambience keys of a .TXV (OpenPhotex `readTxvAmbience`: colours 0..255, the tint scaled to a mean of 1), or null. */
export const readAmbience = (txv) => readTxvAmbience(txv ?? null);

/** The sky texture's side, as the level's skies are (256: the dome repeats it four times round, rows from the horizon up to 67.5 degrees). */
const SIDE = 256;
/** How high the picture reaches up the texture (its rows from the horizon), and how much of its top fades into the gradient. */
const IMAGE_ROWS = 160, IMAGE_FADE = 0.25;

/**
 * The sky texture for an ambience: the gradient from the bottom colour at the horizon to the top
 * colour at `skyHorizon` of the way up, and the picture (scaled to the texture's width, its bottom
 * row on the horizon) over it. `image`: `{ width, height, rgba }` or null. Returns `{ name, width, height, rgba }`.
 */
export function ambientSky(ambience, image = null) {
  const top = ambience.skyTop ?? ambience.skyBottom ?? [140, 180, 220];
  const bottom = ambience.skyBottom ?? top;
  const rgba = new Uint8Array(SIDE * SIDE * 4);
  for (let row = 0; row < SIDE; row++) {
    // Row SIDE - 1 is the horizon, row 0 is 67.5 degrees up (0.75 of the way to the zenith).
    const up = ((SIDE - 1 - row) / (SIDE - 1)) * 0.75;
    const t = Math.min(1, up / ambience.skyHorizon);
    const c = [0, 1, 2].map((k) => Math.round(bottom[k] + (top[k] - bottom[k]) * t));
    for (let x = 0; x < SIDE; x++) rgba.set([c[0], c[1], c[2], 255], (row * SIDE + x) * 4);
  }
  if (image?.rgba && image.width && image.height) {
    const rows = Math.min(SIDE, IMAGE_ROWS);
    for (let r = 0; r < rows; r++) {
      const row = SIDE - 1 - r; // from the horizon up
      const sy = Math.min(image.height - 1, Math.floor(((rows - 1 - r) / rows) * image.height));
      const fade = r > rows * (1 - IMAGE_FADE) ? (rows - r) / (rows * IMAGE_FADE) : 1;
      for (let x = 0; x < SIDE; x++) {
        const sx = Math.min(image.width - 1, Math.floor((x / SIDE) * image.width));
        const s = (sy * image.width + sx) * 4, d = (row * SIDE + x) * 4;
        const a = (image.rgba[s + 3] / 255) * fade;
        for (let k = 0; k < 3; k++) rgba[d + k] = Math.round(rgba[d + k] * (1 - a) + image.rgba[s + k] * a);
      }
    }
  }
  return { name: "AMBIENCE", width: SIDE, height: SIDE, rgba };
}

/**
 * The haze for Clear weather: the track's colour, its start and end scaled so its end is the port's
 * clear-day range `rangeFt`. Null when the track gives no haze.
 */
export function ambientFog(ambience, rangeFt) {
  if (!ambience?.fogColor) return null;
  const end = ambience.fogEndFt ?? rangeFt;
  const start = Math.min(end, ambience.fogStartFt ?? 0);
  return { color: ambience.fogColor, startFt: (start / end) * rangeFt, endFt: rangeFt };
}
