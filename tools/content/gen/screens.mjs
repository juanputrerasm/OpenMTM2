/*
  The race loading screens (src/worker/screen-art.js): `ART\DATA480` for Circuit, Rally and Drag, `ART\KOTH480` for
  Summit Rumble, 640 x 480 with their own palettes. Both from one photograph of a monster truck in mid-jump in an
  arena (content/photos/photo-razin-kane.jpg: "Razin Kane Monster Truck" by William Andrus, CC BY 2.0, Wikimedia
  Commons; stored at half size), cropped to 4:3, its trademarks painted out (the truck's name, sponsor stickers,
  website and maker's badge, the arena's advertising signs, the lettering on the truck behind), with a darker band
  where the game draws its loading bar (game/loading-bar.js, 33..605 x 415..445).
*/
import { readImage } from "../lib/image.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";
import { inpaint, maskOf } from "../lib/repaint.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const W = 640, H = 480;
const PHOTO = `${CONTENT_DIR}/photos/photo-razin-kane.jpg`;

/** Areas of the stored photo (1944 x 1296) painted out: rectangles [x0, y0, x1, y1] or polygons [[x, y], ...]. */
const ERASE = [
  [108, 186, 268, 262], // an advertising sign (restaurant)
  [371, 210, 542, 279], // an advertising sign (radio station)
  [806, 334, 962, 360], // the windshield banner (a sponsor)
  [724, 401, 749, 429], // the maker's badge on the grille
  [1261, 778, 1352, 827], // the name on the truck behind
  [1326, 751, 1349, 774], // its badge
];

/** Areas on the white body, filled from the shading of the bright paint around them (not from dark edges). */
const ERASE_PAINT = [
  [656, 466, 809, 502], // the truck's website on the bumper
  [[990, 403], [1071, 403], [1074, 428], [1127, 445], [1127, 506], [1024, 506], [990, 446]], // the truck's name, its driver's signature (below the bed's edge)
  [[1051, 358], [1066, 358], [1073, 420], [1062, 427], [1051, 427]], // sponsor stickers behind the door (inside the pillar)
  [966, 366, 989, 387], // a sticker on the door
  [1083, 533, 1107, 557], // a sticker on the fender
];

/**
 * Masked pixels filled from the bright paint around them: a plane (colour = a + b x + c y per channel) is fitted by
 * least squares to the bright pixels (luminance at least `minLum`) within `ring` pixels outside the mask; the dark
 * ones there (a wheel arch, a cable) take the plane's colour for the moment, and the area is filled smoothly from that
 * edge, so it carries the paint's own shading without pulling the dark edges in.
 */
function fillPaint(img, mask, { ring = 6, minLum = 150 } = {}) {
  const { width: w, height: h, rgba } = img;
  const lum = (i) => 0.3 * rgba[i * 4] + 0.59 * rgba[i * 4 + 1] + 0.11 * rgba[i * 4 + 2];
  const edge = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (mask[i]) continue;
    let near = false;
    for (let dy = -ring; dy <= ring && !near; dy++) for (let dx = -ring; dx <= ring && !near; dx++) {
      const xx = x + dx, yy = y + dy;
      near = xx >= 0 && yy >= 0 && xx < w && yy < h && mask[yy * w + xx] === 1;
    }
    if (near) edge.push(i);
  }
  const A = Array.from({ length: 3 }, () => [0, 0, 0]), B = Array.from({ length: 3 }, () => [0, 0, 0]);
  for (const i of edge) {
    if (lum(i) < minLum) continue;
    const v = [1, (i % w) / w, Math.floor(i / w) / h];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { A[r][k] += v[r] * v[k]; B[k][r] += v[r] * rgba[i * 4 + k]; }
  }
  const solve = (M, rhs) => {
    const m = M.map((row, r) => [...row, rhs[r]]);
    for (let col = 0; col < 3; col++) {
      const p = m.reduce((best, row, r) => (r >= col && Math.abs(row[col]) > Math.abs(m[best][col]) ? r : best), col);
      [m[col], m[p]] = [m[p], m[col]];
      for (let r = 0; r < 3; r++) if (r !== col) { const f = m[r][col] / m[col][col]; for (let k = col; k < 4; k++) m[r][k] -= f * m[col][k]; }
    }
    return m.map((row, r) => row[3] / row[r]);
  };
  const coef = B.map((rhs) => solve(A, rhs));
  const saved = [];
  for (const i of edge) {
    if (lum(i) >= minLum) continue;
    const x = i % w, y = Math.floor(i / w);
    saved.push([i, rgba.slice(i * 4, i * 4 + 3)]);
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(coef[k][0] + (coef[k][1] * x) / w + (coef[k][2] * y) / h)));
  }
  inpaint(img, mask);
  for (const [i, c] of saved) rgba.set(c, i * 4);
}

const SCREENS = Object.freeze({
  // The crop of the stored photo, [x, y, width, height] at 4:3.
  DATA: { crop: [108, 0, 1728, 1296] },
  KOTH: { crop: [200, 150, 1400, 1050] },
});

let cleaned = null;
function photo() {
  if (!cleaned) {
    cleaned = readImage(PHOTO);
    const mask = maskOf(cleaned.width, cleaned.height, ERASE);
    inpaint(cleaned, mask);
    for (const area of ERASE_PAINT) {
      const one = maskOf(cleaned.width, cleaned.height, [area]);
      fillPaint(cleaned, one);
      for (let i = 0; i < one.length; i++) mask[i] |= one[i];
    }
    // The photo's grain over the filled areas, so they do not read as smooth patches.
    let seed = 12345;
    const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216 - 0.5; };
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const g = (noise() + noise() + noise()) * 6;
      for (let k = 0; k < 3; k++) cleaned.rgba[i * 4 + k] = Math.max(0, Math.min(255, Math.round(cleaned.rgba[i * 4 + k] + g)));
    }
  }
  return cleaned;
}

export async function loadingScreen(kind) {
  const [cx, cy, cw, ch] = SCREENS[kind].crop;
  const src = photo();
  // Box-filtered down to 640 x 480.
  const out = new Float32Array(W * H * 3);
  const fx = cw / W, fy = ch / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const acc = [0, 0, 0];
    let n = 0;
    for (let j = Math.floor(cy + y * fy); j < Math.floor(cy + (y + 1) * fy); j++) for (let i = Math.floor(cx + x * fx); i < Math.floor(cx + (x + 1) * fx); i++) {
      const o = (j * src.width + i) * 4;
      acc[0] += src.rgba[o]; acc[1] += src.rgba[o + 1]; acc[2] += src.rgba[o + 2]; n++;
    }
    for (let k = 0; k < 3; k++) out[(y * W + x) * 3 + k] = acc[k] / n;
  }
  // The loading bar's band: darker, with a thin warm frame.
  for (let y = 404; y < 456; y++) for (let x = 24; x < 616; x++) {
    const edge = y < 406 || y >= 454 || x < 26 || x >= 614;
    for (let k = 0; k < 3; k++) {
      const o = (y * W + x) * 3 + k;
      out[o] = edge ? out[o] * 0.4 + [232, 146, 90][k] * 0.6 : out[o] * 0.45;
    }
  }
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set([out[i * 3], out[i * 3 + 1], out[i * 3 + 2], 255].map((v) => Math.max(0, Math.min(255, Math.round(v)))), i * 4);
  return { ...encodeIndexed(rgba, W, H, { keyed: false }), rgba };
}

export async function entries() {
  const out = [];
  for (const kind of Object.keys(SCREENS)) {
    const { raw, act } = await loadingScreen(kind);
    const note = { source: "wikimedia-andrus", license: "CC-BY-2.0", from: ["content/photos/photo-razin-kane.jpg"] };
    out.push({ name: `ART\\${kind}480.RAW`, data: raw, ...note }, { name: `ART\\${kind}480.ACT`, data: act, ...note });
  }
  return out;
}
