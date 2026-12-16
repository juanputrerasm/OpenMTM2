/*
  Stand-ins for the retail MTM2 props the community tracks place (gen/tracks.mjs), under the same names so the tracks
  load unchanged: the checkpoint banners, barriers, signs, rocks, tropical bushes (photographic cut-outs of CC0 plant models), a rusty boxcar, the start lights and a
  few textures. Each keeps the retail model's size and texture layout (its centre at the origin, as the SIT places
  it) and is made from CC0 photos (content/photos, ambientCG) and drawing, never from the retail files.

    propEntries()          the models and textures, in FREEBASE.POD
    paintBackdrop(...)     a community backdrop's texture made again from a CC0 panorama, through its own model's
                           mapping (gen/tracks.mjs)
*/
import { Mesh } from "../lib/mesh.mjs";
import { readImage } from "../lib/image.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";
import { loadFont, textMask } from "../lib/ttf.mjs";
import { random, valueNoise } from "../lib/raster.mjs";
import { surfaceMap } from "../lib/repaint.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const ROOT = new URL("../../..", import.meta.url).pathname;
const SOURCE = "script:trackprops";

// --- Images: { width, height, rgba } with 8-bit RGBA ---------------------------------------------------------------

const blank = (w, h, c = [0, 0, 0, 255]) => {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set(c, i * 4);
  return { width: w, height: h, rgba };
};
const photos = new Map();
/** A CC0 photo at w x h. */
export function photo(id, w, h) {
  const key = `${id}@${w}x${h}`;
  if (!photos.has(key)) photos.set(key, readImage(`${CONTENT_DIR}/photos/${id}.jpg`, { width: w, height: h }));
  const p = photos.get(key);
  return { width: p.width, height: p.height, rgba: new Uint8Array(p.rgba) };
}
/** `src` drawn into `dst` at (x, y), stretched to w x h. */
function put(dst, src, x, y, w = src.width, h = src.height) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    if (X < 0 || Y < 0 || X >= dst.width || Y >= dst.height) continue;
    const s = (Math.floor((j * src.height) / h) * src.width + Math.floor((i * src.width) / w)) * 4;
    dst.rgba.set(src.rgba.subarray(s, s + 4), (Y * dst.width + X) * 4);
  }
  return dst;
}
/** Every texel through `f(r, g, b, x, y) -> [r, g, b]`. */
function map(img, f) {
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const o = (y * img.width + x) * 4;
    const [r, g, b] = f(img.rgba[o], img.rgba[o + 1], img.rgba[o + 2], x, y);
    img.rgba[o] = clamp(r); img.rgba[o + 1] = clamp(g); img.rgba[o + 2] = clamp(b);
  }
  return img;
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
/** A photo's light and shade over a colour: paint on a surface. */
const tintTo = (img, [R, G, B], strength = 1, base = 0.55) => map(img, (r, g, b) => {
  const l = lum(r, g, b) / 255 / base;
  return [r + (R * l - r) * strength, g + (G * l - g) * strength, b + (B * l - b) * strength];
});
/** Fill where `inside(x, y)` (sampled 4x4 for soft edges) with `colour`, the base's shading kept by `shade`. */
function paint(img, inside, colour, shade = 0.6) {
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    let a = 0;
    for (let k = 0; k < 16; k++) if (inside(x + ((k % 4) + 0.5) / 4, y + (Math.floor(k / 4) + 0.5) / 4)) a++;
    if (!a) continue;
    a /= 16;
    const o = (y * img.width + x) * 4;
    const l = 1 - shade + shade * (lum(img.rgba[o], img.rgba[o + 1], img.rgba[o + 2]) / 160);
    for (let d = 0; d < 3; d++) img.rgba[o + d] = clamp(img.rgba[o + d] * (1 - a) + colour[d] * l * a);
  }
  return img;
}
/** Text from a TTF mask, centred at (cx, cy), `size` the em in texels. */
function letter(img, text, cx, cy, size, colour, font = "RussoOne-Regular.ttf") {
  const m = textMask(loadFont(`${CONTENT_DIR}/fonts/${font}`), text, size, { pad: 2 });
  const x0 = Math.round(cx - m.width / 2), y0 = Math.round(cy - m.height / 2);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const a = m.alpha[y * m.width + x], X = x0 + x, Y = y0 + y;
    if (!a || X < 0 || Y < 0 || X >= img.width || Y >= img.height) continue;
    const o = (Y * img.width + X) * 4;
    for (let d = 0; d < 3; d++) img.rgba[o + d] = clamp(img.rgba[o + d] * (1 - a) + colour[d] * a);
  }
  return img;
}
const entry = (name, data) => ({ name, data, source: SOURCE, license: "CC0-1.0" });
/** RAW + ACT entries; `keyed` keeps index 0 (black) as the cutout key for texels with alpha under half. */
function texture(stem, img, keyed = false) {
  const { raw, act } = encodeIndexed(img.rgba, img.width, img.height, { keyed });
  return [entry(`ART\\${stem}.RAW`, raw), entry(`ART\\${stem}.ACT`, act)];
}
const model = (stem, mesh) => entry(`MODELS\\${stem}.BIN`, mesh.toBin());

// --- The props ---------------------------------------------------------------------------------------------------

/** The checkpoint banner: an open tube along x, its four sides mapped whole (the retail model's layout). */
function banner(halfLength) {
  const m = new Mesh(), L = halfLength, H = 16;
  const uv = [[0, 0], [0, 1], [1, 1], [1, 0]];
  m.face([[-L, H, H], [-L, -H, H], [L, -H, H], [L, H, H]], uv, "CKBOX.RAW", [0, 0, 1]);
  m.face([[-L, H, -H], [-L, -H, -H], [L, -H, -H], [L, H, -H]], uv, "CKBOX.RAW", [0, 0, -1]);
  m.face([[-L, H, H], [L, H, H], [L, H, -H], [-L, H, -H]], uv, "CKBOX.RAW", [0, 1, 0]);
  m.face([[-L, -H, H], [L, -H, H], [L, -H, -H], [-L, -H, -H]], uv, "CKBOX.RAW", [0, -1, 0]);
  return m;
}
function bannerArt() {
  // White chevrons on black, soft edged, as a light banner reads.
  const img = blank(64, 64);
  const arm = (x, y, cx) => {
    const dx = Math.abs(x - cx), top = 12, w = 5;
    const edge = (y - top) * 0.42;
    return y >= top && Math.abs(dx - (22 - edge * 0.9) * 0.5) < w / 2 + 0.2 && y < 62;
  };
  for (const cx of [11, 32, 53]) paint(img, (x, y) => arm(x, y, cx) || (Math.abs(x - cx) < 1.6 && y < 64), [255, 255, 255], 0);
  return img;
}

/** A red and white striped concrete barrier block, 12.8 x 17 x 5.8 ft (C8ROCL*): concrete photo, painted stripes. */
function barrierArt(seed) {
  const img = photo("concrete", 64, 64);
  const rnd = random(seed);
  const shift = rnd() * 32;
  return paint(img, (x, y) => y < 40 && ((x + y + shift) % 32) < 16, [196, 38, 28], 0.7);
}
function barrier(stem) {
  return new Mesh().box([-6.4, -8.5, -2.9], [6.4, 8.5, 2.9], `${stem}.RAW`);
}

/** A boulder (ROCK1-4) with the retail one's extents: a lumpy ellipsoid. */
function boulder(seed, [rx, ry, rz]) {
  const rnd = random(seed), m = new Mesh();
  const rings = 6, sides = 9, at = [];
  for (let i = 0; i <= rings; i++) for (let k = 0; k < sides; k++) {
    const t = (i / rings) * Math.PI, a = (k / sides) * Math.PI * 2;
    const j = i === 0 || i === rings ? 1 : 0.8 + rnd() * 0.35;
    at.push([Math.sin(t) * Math.cos(a) * rx * j, Math.cos(t) * ry * (i === rings ? 1 : j), Math.sin(t) * Math.sin(a) * rz * j]);
  }
  const p = (i, k) => at[i * sides + (k % sides)];
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
    const quad = [p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k)];
    const tris = i === 0 ? [[quad[0], quad[2], quad[3]]] : i === rings - 1 ? [[quad[0], quad[1], quad[2]]] : [[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]];
    for (const t of tris) {
      const c = t.reduce((s, q) => s.map((v, d) => v + q[d] / 3), [0, 0, 0]);
      m.face(t, t.map(([x, y, z]) => [0.5 + (x + z * 0.5) / (rx * 3.2), 0.5 - y / (ry * 2.2)]), null, c);
    }
  }
  return m;
}
const rockArt = (id, tone) => tintTo(photo(id, 64, 64), tone, 0.75, 0.5);

/** A bush card (AZ8FN*): a cutout quad w x h, seen from both sides, its picture a plant cut-out (plantArt). */
function bush(stem, halfW, halfH) {
  const m = new Mesh();
  const uv = ([x, y]) => [(x + halfW) / (2 * halfW), (halfH - y) / (2 * halfH)];
  const q = [[-halfW, -halfH, 0], [halfW, -halfH, 0], [halfW, halfH, 0], [-halfW, halfH, 0]];
  m.polygon(q, `${stem}.RAW`, [0, 0, 1], uv).polygon(q, `${stem}.RAW`, [0, 0, -1], uv);
  return m.cutout();
}
/**
 * A plant card's picture: a photographic cut-out rendered from a CC0 Poly Haven model (tools/content/render-plants.mjs,
 * content/photos/plant-<id>.png), stretched to the square texture; see-through where the render is (the key).
 */
function plantArt(id, size = 256) {
  const img = readImage(`${CONTENT_DIR}/photos/plant-${id}.png`, { width: size, height: size });
  for (let i = 0; i < img.rgba.length; i += 4) if (img.rgba[i + 3] < 128) img.rgba.set([0, 0, 0, 0], i);
  return img;
}

/** A road sign on a post (CHEV82): a 2 x 6 ft chevron board over a 0.3 ft post, 15 ft tall overall. */
function chevronSign() {
  const m = new Mesh();
  m.box([-0.15, -7.5, -0.15], [0.15, 1.6, 0.15], "CHEV2.RAW");
  m.remapUV(0.75, 0.05, 0.95, 0.55);
  const panel = new Mesh().box([-1, 1.5, -0.2], [1, 7.5, 0.2], "CHEV2.RAW").remapUV(0.02, 0.02, 0.68, 0.98);
  return m.add(panel);
}
function chevronArt() {
  const img = photo("metal-painted", 128, 128);
  tintTo(img, [236, 204, 40], 0.85, 0.75);
  const inBoard = (x, y) => x < 87 && y > 2 && y < 125 && x > 2;
  paint(img, (x, y) => !inBoard(x, y), [40, 40, 44], 0.3);
  paint(img, (x, y) => inBoard(x, y) && (x < 7 || x > 82 || y < 7 || y > 120), [34, 30, 26], 0.3);
  paint(img, (x, y) => {
    if (!inBoard(x, y)) return false;
    const yy = Math.abs(y - 64), cx = 30 + (64 - yy) * 0.45;
    return x > cx - 16 && x < cx + 4 && yy < 50;
  }, [22, 22, 40], 0.4);
  // The post: galvanised steel.
  const post = tintTo(photo("metal-plates", 26, 128), [170, 172, 176], 0.8, 0.5);
  put(img, post, 96, 0, 26, 128);
  return img;
}

/** The arrow board (SN4ARW2): 47 x 22 ft, arrows one way on the front (SN4ARW21), the other on the back (22). */
function arrowBoard() {
  const m = new Mesh();
  const L = 23.5, H = 11, T = 0.4;
  const uv = [[0, 1], [0, 0], [1, 0], [1, 1]];
  m.face([[-L, -H, T], [-L, H, T], [L, H, T], [L, -H, T]], uv, "SN4ARW21.RAW", [0, 0, 1]);
  m.face([[L, -H, -T], [L, H, -T], [-L, H, -T], [-L, -H, -T]], uv, "SN4ARW22.RAW", [0, 0, -1]);
  m.box([-L, -H, -T], [L, H, T], "SN4ARW22.RAW", { skip: ["front", "back"] });
  return m;
}
function arrowArt(flip) {
  const img = photo("metal-painted", 64, 64);
  tintTo(img, [24, 22, 22], 0.9, 0.6);
  paint(img, (x, y) => {
    const X = flip ? 64 - x : x;
    for (const cx of [10, 44]) {
      const dy = Math.abs(y - 32), tip = cx + dy;
      if (X > tip && X < tip + 14 && dy < 30) return true;
    }
    return false;
  }, [246, 186, 20], 0.5);
  return img;
}

/** A rusty boxcar (TP8BX2 and, its size near enough, BACKHOE): 16.6 x 25 x 84.6 ft. */
function boxcar(stem, [hx, hy, hz]) {
  const m = new Mesh();
  const t = `${stem}.RAW`;
  const side = (ps, n, uv) => m.face(ps, uv, t, n);
  side([[-hx, -hy, -hz], [-hx, hy, -hz], [-hx, hy, hz], [-hx, -hy, hz]], [-1, 0, 0], [[0, 0.5], [0, 0], [1, 0], [1, 0.5]]);
  side([[hx, -hy, hz], [hx, hy, hz], [hx, hy, -hz], [hx, -hy, -hz]], [1, 0, 0], [[0, 0.5], [0, 0], [1, 0], [1, 0.5]]);
  side([[-hx, -hy, hz], [-hx, hy, hz], [hx, hy, hz], [hx, -hy, hz]], [0, 0, 1], [[0, 0.95], [0, 0.55], [0.45, 0.55], [0.45, 0.95]]);
  side([[hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, -hz]], [0, 0, -1], [[0, 0.95], [0, 0.55], [0.45, 0.55], [0.45, 0.95]]);
  side([[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]], [0, 1, 0], [[0.55, 1], [0.55, 0.55], [1, 0.55], [1, 1]]);
  return m;
}
function boxcarArt(tone) {
  const img = blank(256, 256);
  // The long side: corrugated, painted, rusting; three panels across, a door in the middle.
  const panel = photo("steel-painted", 86, 128);
  tintTo(panel, tone, 0.55, 0.6);
  for (let k = 0; k < 3; k++) put(img, panel, k * 85, 0, 86, 128);
  const rust = photo("rust", 256, 128), noise = valueNoise(77, 16);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    if (noise(x / 16, y / 10) + (y / 128) * 0.5 > 0.95) img.rgba.set(rust.rgba.subarray((y * 256 + x) * 4, (y * 256 + x) * 4 + 4), (y * 256 + x) * 4);
  }
  paint(img, (x, y) => (x > 104 && x < 152 && y > 8 && y < 120) && (x < 107 || x > 149 || y < 11 || y > 117), [40, 34, 30], 0.4);
  paint(img, (x, y) => y > 120, [26, 24, 22], 0.5);
  // The ends and the roof.
  put(img, tintTo(photo("steel-rust", 115, 102), tone, 0.35, 0.6), 0, 141, 115, 102);
  put(img, photo("metal-plates", 115, 115), 141, 141, 115, 115);
  return img;
}

/** A checkpoint flag texture (C8CHEK5R): a green banner with a ringed "5" over a concrete band. */
function checkFlagArt() {
  const img = blank(128, 128);
  const cloth = photo("concrete", 124, 56);
  tintTo(cloth, [46, 150, 40], 0.9, 0.7);
  for (let y = 0; y < 56; y++) for (let x = 0; x < 124; x++) {
    const o = (y * 124 + x) * 4, f = 0.85 + 0.15 * Math.sin((x + y * 0.6) / 3.2);
    for (let d = 0; d < 3; d++) cloth.rgba[o + d] = clamp(cloth.rgba[o + d] * f);
  }
  put(img, cloth, 2, 2);
  paint(img, (x, y) => { const r = Math.hypot(x - 42, y - 30); return r > 20 && r < 23.5; }, [235, 235, 230], 0.2);
  letter(img, "5", 42, 30, 40, [240, 240, 236]);
  put(img, photo("concrete", 124, 60), 2, 64);
  return img;
}

/** The start lights (STRTRED, STRTGRN): a lit lens across the top quarter, the housing black. */
function lightArt([r, g, b]) {
  const img = blank(64, 64, [6, 6, 6, 255]);
  paint(img, (x, y) => y < 16, [r, g, b], 0);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) {
    const o = (y * 64 + x) * 4, k = 0.75 + 0.25 * Math.cos(((y - 8) / 8) * 1.2);
    for (let d = 0; d < 3; d++) img.rgba[o + d] = clamp(img.rgba[o + d] * k);
  }
  return img;
}

/** The observation tower's texture (OWTOWER, WakeUp!): its layout of upright planks, boards, stone and shingles. */
function towerArt() {
  const img = blank(256, 256);
  const planks = photo("planks-grey", 256, 256), boards = photo("planks-old", 128, 128);
  // Upright planks on the left: the boards photo turned.
  for (let y = 0; y < 256; y++) for (let x = 0; x < 80; x++) {
    const s = (((x * 3) % 256) * 256 + (y % 256)) * 4;
    img.rgba.set(planks.rgba.subarray(s, s + 4), (y * 256 + x) * 4);
  }
  put(img, tintTo(boards, [120, 118, 112], 0.6, 0.45), 80, 0, 100, 128);
  put(img, photo("rock-grey", 76, 128), 180, 0, 76, 128);
  // Shingles: rows of short weathered boards, offset by half each row.
  const shingle = tintTo(photo("planks-old", 64, 64), [130, 124, 112], 0.5, 0.45);
  for (let row = 0; row < 8; row++) for (let k = -1; k < 8; k++) {
    const x0 = 80 + k * 24 + (row % 2) * 12;
    put(img, shingle, x0, 128 + row * 16, 23, 15);
  }
  return img;
}

export function propEntries() {
  return [
    ...texture("CKBOX", bannerArt()),
    model("CKBOX", banner(96)), model("CKBOXN", banner(43)),
    ...["C8ROCLD1", "C8ROCLD3", "C8ROCLON"].flatMap((s, i) => [model(s, barrier(s)), ...texture(s, barrierArt(301 + i))]),
    ...[[1, [4.4, 5, 4.8]], [2, [9.4, 6, 7]], [3, [9.6, 9, 10.6]], [4, [6.6, 15, 7.2]]].flatMap(([n, r]) => [
      model(`ROCK${n}`, boulder(310 + n, r).retexture(`ROCK${n}.RAW`)), ...texture(`ROCK${n}`, rockArt(n % 2 ? "rock-grey" : "rock-dark", [150, 104, 64])),
    ]),
    ...[["AZ8FN1", 14.5, 8, "fern"], ["AZ8FN2", 11.6, 9, "anthurium"], ["AZ8FN3", 13.4, 10, "pachira"]].flatMap(([s, w, h, plant]) => [model(s, bush(s, w, h)), ...texture(s, plantArt(plant), true).map((e) => ({ ...e, source: "script:trackprops+polyhaven", from: [`content/photos/plant-${plant}.png`] }))]),
    model("CHEV82", chevronSign()), ...texture("CHEV2", chevronArt()),
    model("SN4ARW2", arrowBoard()), ...texture("SN4ARW21", arrowArt(false)), ...texture("SN4ARW22", arrowArt(true)),
    model("TP8BX2", boxcar("TP8BX2", [8.3, 12.5, 42.3])), ...texture("TP8BX2", boxcarArt([120, 170, 196])),
    model("BACKHOE", boxcar("BACKHOE", [8.4, 12.5, 31.9])), ...texture("BACKHOE", boxcarArt([196, 150, 52])),
    ...texture("PLATEA", tintTo(photo("metal-plates", 128, 128), [92, 74, 58], 0.8, 0.5)),
    ...texture("C8CHEK5R", checkFlagArt()),
    ...texture("TP4R1", map(photo("rock-grey", 64, 64), (r, g, b) => { const l = lum(r, g, b); return [l, l, l]; })),
    ...texture("TP4R2", map(photo("rock-grey", 64, 64), (r, g, b) => { const l = lum(r, g, b) * 0.6; return [l, l, l]; })),
    ...texture("STRTRED", lightArt([140, 18, 16])), ...texture("STRTGRN", lightArt([22, 150, 40])),
    ...texture("OWTOWER", towerArt()),
  ];
}

/**
 * A backdrop texture painted again from an equirectangular CC0 panorama, through the backdrop model's own mapping.
 * The models are a ring of upright panels round the eye (y 0 at eye level) whose texture rectangles repeat round the
 * ring (Zo0NeTTe's: 16 panels, 4 rectangles, each used every 90 degrees), plus a floor that samples a corner of one
 * panel's rectangle. So the picture is one sector of the panorama, `period` degrees wide (the repeat, found from how
 * many panels share a texel), made seamless by cross-fading its last `overlap` (fraction of the turn) with the
 * panorama just before it. `sector` is where it starts (fraction of the panorama's width); each texel takes the
 * panorama at its bearing within the sector and at its true elevation seen from the eye, times `squash` (how much
 * more of the panorama's height the panel shows than its own angle), about the panorama's `horizon` (fraction of its
 * height). Sky (by colour, above each column's skyline) stays black, the cutout key. Only the panels are painted;
 * the floor takes whatever the panel it samples has, as with the original pictures.
 */
export function paintBackdrop(model, textureName, size, pano, { sector = 0, horizon = 0.5, squash = "auto", overlap = 0.03, mirror = false, smooth = 5 } = {}) {
  // The upright panels only (the floor would otherwise claim texels it shares with a panel).
  const panels = { ...model, meshes: model.meshes.map((m) => {
    const keep = [];
    for (let t = 0; t < m.positions.length / 9; t++) if (Math.abs(m.normals[t * 9 + 1]) < 0.7) keep.push(t);
    const pick = (arr, per) => Float32Array.from(keep.flatMap((t) => Array.from(arr.subarray(t * per, (t + 1) * per))));
    return { ...m, positions: pick(m.positions, 9), normals: pick(m.normals, 9), uvs: pick(m.uvs, 6) };
  }) };
  const surf = surfaceMap(panels, textureName, size, size, 2);
  const W = pano.width, H = pano.height;
  // The repeat: the most common number of panels over a texel.
  const counts = new Map();
  for (const h of surf.hits) if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
  const repeats = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
  const period = 1 / repeats;

  // Each panorama column's skyline: the sky is flood-filled from the top of the panorama through neighbouring pixels
  // that differ by less than `smooth` (on a lightly blurred copy): sky and cloud are smooth, land is textured and has
  // an edge against them (seeded too from clearly blue sky). A column's skyline is the first stretch of land going down.
  const raw = new Float32Array(W);
  const rows = Math.min(H, Math.floor((horizon + 0.02) * H));
  const soft = new Float32Array(W * rows * 3);
  for (let y = 0; y < rows; y++) for (let x = 0; x < W; x++) for (let d = 0; d < 3; d++) {
    let acc = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const yy = y + j;
      if (yy < 0 || yy >= rows) continue;
      acc += pano.rgba[(yy * W + ((x + i + W) % W)) * 4 + d]; n++;
    }
    soft[(y * W + x) * 3 + d] = acc / n;
  }
  const reached = new Uint8Array(W * rows);
  const queue = new Int32Array(W * rows);
  let qh = 0, qt = 0;
  for (let x = 0; x < W; x++) { reached[x] = 1; queue[qt++] = x; }
  // Also from every clearly blue, bright pixel above the horizon: sky that a contrail or a cloud's edge walls off.
  for (let y = 1; y < Math.floor(horizon * H) && y < rows; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, r = soft[p * 3], g = soft[p * 3 + 1], b = soft[p * 3 + 2];
    if (!reached[p] && b > 180 && b - r > 50 && b >= g && lum(r, g, b) > 140) { reached[p] = 1; queue[qt++] = p; }
  }
  while (qh < qt) {
    const p = queue[qh++], x = p % W, y = (p - x) / W;
    for (const [nx, ny] of [[(x + 1) % W, y], [(x + W - 1) % W, y], [x, y + 1], [x, y - 1]]) {
      if (ny < 0 || ny >= rows) continue;
      const q = ny * W + nx;
      if (reached[q]) continue;
      let diff = 0;
      for (let d = 0; d < 3; d++) diff = Math.max(diff, Math.abs(soft[p * 3 + d] - soft[q * 3 + d]));
      if (diff < smooth) { reached[q] = 1; queue[qt++] = q; }
    }
  }
  // Going down from the top, the first pixel the fill did not reach, unless it is a thin line in the sky (under 3 rows,
  // with sky or haze below it, or the same colour above and below: a hairline of haze, a contrail, a speck); a
  // mountain's outline counts even where the fill leaked into its smooth shaded slopes below it. Never below the
  // horizon.
  const floor = Math.min(rows, Math.floor((horizon + 0.01) * H));
  const colourAt = (x, y) => { const q = (Math.max(0, Math.min(rows - 1, y)) * W + x) * 3; return [soft[q], soft[q + 1], soft[q + 2]]; };
  for (let x = 0; x < W; x++) {
    let y = 0;
    for (; y < floor; y++) {
      if (reached[y * W + x]) continue;
      let run = 0;
      while (run < 3 && y + run < floor && !reached[(y + run) * W + x]) run++;
      if (run >= 3 || y + run >= floor) break;
      const up = colourAt(x, y - 3), down = colourAt(x, y + run + 3);
      // Land below it (not bright sky or haze, blue or grey) and unlike the sky above: an outline.
      const hazy = lum(down[0], down[1], down[2]) > 125 && down[2] >= down[0] - 5;
      if (!hazy && Math.hypot(up[0] - down[0], up[1] - down[1], up[2] - down[2]) > 18) break;
      y += run - 1;
    }
    raw[x] = Math.min(y, floor);
  }
  const sky = new Int32Array(W);
  for (let x = 0; x < W; x++) {
    const win = [];
    for (let k = -16; k <= 16; k++) win.push(raw[(x + k + W) % W]);
    sky[x] = win.sort((p, q) => p - q)[16];
  }
  // The squash, unless given: the sector's highest land (its 3rd percentile skyline) reaches 85% up the panels.
  if (squash === "auto") {
    let top = 0;
    for (const m of panels.meshes) for (let i = 0; i < m.positions.length; i += 3) top = Math.max(top, Math.atan2(m.positions[i + 1], Math.hypot(m.positions[i], m.positions[i + 2])));
    const cols = [];
    for (let u = sector - overlap; u < sector + period; u += 1 / W) cols.push(sky[Math.floor((((u % 1) + 1) % 1) * W)] / H);
    const high = cols.sort((p, q) => p - q)[Math.floor(cols.length * 0.03)];
    squash = Math.max(1, (horizon - high) / ((0.85 * top) / Math.PI));
  }
  /** The panorama's colour at (u, v), fractions, and its skyline (fraction of the height) at u. */
  const at = (u, v) => {
    const px = Math.floor((((u % 1) + 1) % 1) * W), py = Math.max(0, Math.min(H - 1, Math.floor(v * H)));
    const o = (py * W + px) * 4;
    return [pano.rgba[o], pano.rgba[o + 1], pano.rgba[o + 2], sky[px] / H];
  };
  const img = blank(size, size, [0, 0, 0, 0]);
  for (let ty = 0; ty < size; ty++) for (let tx = 0; tx < size; tx++) {
    const acc = [0, 0, 0];
    let opaque = 0, n = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = (ty * 2 + j) * surf.W + tx * 2 + i;
      if (!surf.hits[k]) continue;
      n++;
      const [x, y, z] = [surf.pos[k * 3], surf.pos[k * 3 + 1], surf.pos[k * 3 + 2]];
      let f = ((Math.atan2(x, z) / (2 * Math.PI)) % period + period) % period;
      if (mirror) f = period - f;
      const v = horizon - (squash * Math.atan2(y, Math.hypot(x, z))) / Math.PI;
      // Across the last `overlap` of the sector, fade to the panorama one period earlier, where the sector begins.
      const w = Math.max(0, Math.min(1, (f - (period - overlap)) / overlap));
      const a = at(sector + f, v), b = w > 0 ? at(sector + f - period, v) : a;
      // Land below the blended skyline, its colour blended likewise.
      if (v < a[3] * (1 - w) + b[3] * w) continue;
      for (let d = 0; d < 3; d++) acc[d] += a[d] * (1 - w) + b[d] * w;
      opaque++;
    }
    if (!n || opaque * 2 < n) continue;
    // Never pure black where it is land (black is the key).
    img.rgba.set([Math.max(4, acc[0] / opaque), Math.max(4, acc[1] / opaque), Math.max(4, acc[2] / opaque), 255].map(clamp), (ty * size + tx) * 4);
  }
  // Land bled two texels into texels no panel uses, so filtering at a rectangle's edge does not draw a dark seam.
  const used = (tx, ty) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) if (surf.hits[(ty * 2 + j) * surf.W + tx * 2 + i]) return true; return false; };
  for (let pass = 0; pass < 2; pass++) {
    const src = new Uint8Array(img.rgba);
    for (let ty = 0; ty < size; ty++) for (let tx = 0; tx < size; tx++) {
      if (src[(ty * size + tx) * 4 + 3] || used(tx, ty)) continue;
      const acc = [0, 0, 0];
      let n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = tx + dx, y = ty + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const o = (y * size + x) * 4;
        if (!src[o + 3]) continue;
        for (let d = 0; d < 3; d++) acc[d] += src[o + d];
        n++;
      }
      if (n) img.rgba.set([acc[0] / n, acc[1] / n, acc[2] / n, 255].map(clamp), (ty * size + tx) * 4);
    }
  }
  return img;
}

export { texture as encodeTexture };
export const entries = propEntries;
