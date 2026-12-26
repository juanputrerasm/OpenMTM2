/*
  A track's own ambience (track format version 6, section "Ambience"; openmtm2.github.io
  proposals/track-format-v6.md): optional .TXV keys for its sky, haze and light, in Clear weather.
  OpenPhotex reads the keys; this builds the sky texture and scales the haze to the view.

    skyTopColor=r,g,b        the sky straight up (0..255)
    skyBottomColor=r,g,b     the sky at the horizon
    skyHorizon=0..1          where between the horizon (0) and the zenith (1) the top colour is reached
    skyImage=ART\X.PNG       a full-colour picture round the horizon, over the gradient (its alpha shows the gradient);
                             any size: a quarter turn, or the full turn when at least 6 times as wide as high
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

/**
 * The ambience as Options, Advanced, OMTM2, "TXV6 Sky and fog settings" leave it: `sky` keeps its sky colours, `image`
 * its picture, `fog` its haze (each on unless false). The light tint has no switch. Null when nothing is left.
 */
export function chosenAmbience(ambience, { sky = true, image = true, fog = true } = {}) {
  if (!ambience) return null;
  const a = { ...ambience };
  if (sky === false) a.skyTop = a.skyBottom = null;
  if (image === false) a.skyImage = null;
  if (fog === false) a.fogColor = a.fogStartFt = a.fogEndFt = null;
  a.sky = !!(a.skyTop || a.skyBottom || a.skyImage);
  return a.sky || a.fogColor || a.lightTint ? a : null;
}

/** The sky texture's side without a picture, as the level's skies are (256: the dome repeats it four times round, rows from the horizon up to 67.5 degrees). */
const SIDE = 256;
/** The share of the texture's height the picture takes, from the horizon up, and how much of its top fades into the gradient. */
const IMAGE_SHARE = 160 / 256, IMAGE_FADE = 0.25;
/** A picture at least this many times as wide as high goes once round the horizon; any other covers a quarter turn, four times round. */
const FULL_TURN_RATIO = 6;
/** The texture of a picture that goes once round: wider than high, which is how everything that draws the sky knows it (`skyTurns`). */
const FULL_TURN = { width: 2048, height: 512 };

/** How many times a sky texture is repeated round the horizon: once for one wider than high (`FULL_TURN`), else four times. */
export const skyTurns = ({ width, height }) => (width > height ? 1 : 4);

/** The size of the sky texture for a picture (`{ width, height }` or null): fine enough for it, a power of two. */
function skySize(image) {
  if (!image) return { width: SIDE, height: SIDE };
  if (image.width >= image.height * FULL_TURN_RATIO) return FULL_TURN;
  const need = Math.max(image.width, image.height / IMAGE_SHARE);
  let side = SIDE;
  while (side < need && side < 1024) side *= 2;
  return { width: side, height: side };
}

/**
 * The sky texture for an ambience: the gradient from the bottom colour at the horizon to the top
 * colour at `skyHorizon` of the way up, and the picture (scaled to the texture's width, its bottom
 * row on the horizon) over it. Without sky colours the picture lies over `base`, the level's own sky.
 * `image`, `base`: `{ width, height, rgba }` or null. Returns `{ name, width, height, rgba }`.
 */
export function ambientSky(ambience, image = null, base = null) {
  const picture = image?.rgba && image.width && image.height ? image : null;
  const { width, height } = skySize(picture);
  const own = ambience.skyTop || ambience.skyBottom || !base?.rgba?.length ? null : base;
  const top = ambience.skyTop ?? ambience.skyBottom ?? [140, 180, 220];
  const bottom = ambience.skyBottom ?? top;
  const rgba = new Uint8Array(width * height * 4);
  // The level's sky is a quarter turn: a picture that goes once round has it four times.
  const across = own ? 4 / skyTurns({ width, height }) : 1;
  for (let row = 0; row < height; row++) {
    // The last row is the horizon, row 0 is 67.5 degrees up (0.75 of the way to the zenith).
    const up = ((height - 1 - row) / (height - 1)) * 0.75;
    const t = Math.min(1, up / ambience.skyHorizon);
    const c = [0, 1, 2].map((k) => Math.round(bottom[k] + (top[k] - bottom[k]) * t));
    const from = own ? Math.floor((row / height) * own.height) * own.width : 0;
    for (let x = 0; x < width; x++) {
      const d = (row * width + x) * 4;
      if (own) {
        const s = (from + (Math.floor((x / width) * across * own.width) % own.width)) * 4;
        rgba[d] = own.rgba[s]; rgba[d + 1] = own.rgba[s + 1]; rgba[d + 2] = own.rgba[s + 2];
      } else { rgba[d] = c[0]; rgba[d + 1] = c[1]; rgba[d + 2] = c[2]; }
      rgba[d + 3] = 255;
    }
  }
  if (picture) {
    const rows = Math.round(height * IMAGE_SHARE), p = picture.rgba, w = picture.width;
    for (let r = 0; r < rows; r++) {
      const row = height - 1 - r; // from the horizon up
      // Blended between the picture's texels, round its sides too: they meet each other on the horizon.
      const y = Math.min(picture.height - 1, Math.max(0, ((rows - r - 0.5) / rows) * picture.height - 0.5));
      const y0 = Math.floor(y), y1 = Math.min(picture.height - 1, y0 + 1), fy = y - y0;
      const fade = r > rows * (1 - IMAGE_FADE) ? (rows - r) / (rows * IMAGE_FADE) : 1;
      for (let x = 0; x < width; x++) {
        const at = ((x + 0.5) / width) * w - 0.5, left = Math.floor(at), fx = at - left;
        const x0 = (left + w) % w, x1 = (left + 1) % w;
        const texels = [(y0 * w + x0) * 4, (y0 * w + x1) * 4, (y1 * w + x0) * 4, (y1 * w + x1) * 4];
        const weights = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
        // Each texel's colour by its own alpha, so what is clear does not tint the edge beside it.
        let a = 0, red = 0, green = 0, blue = 0;
        for (let k = 0; k < 4; k++) {
          const s = texels[k], wa = weights[k] * p[s + 3] / 255;
          a += wa; red += p[s] * wa; green += p[s + 1] * wa; blue += p[s + 2] * wa;
        }
        const d = (row * width + x) * 4, keep = 1 - a * fade;
        rgba[d] = Math.round(rgba[d] * keep + red * fade);
        rgba[d + 1] = Math.round(rgba[d + 1] * keep + green * fade);
        rgba[d + 2] = Math.round(rgba[d + 2] * keep + blue * fade);
      }
    }
  }
  return { name: "AMBIENCE", width, height, rgba };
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
