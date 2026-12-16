/*
  The Driver Check-in garage (`MODELS\GARAGE.BIN`, render/truck-preview.js): a workshop the camera circles the truck
  in. The truck stands at (2, 0, 3) and the camera goes round it 20 ft away and 11.5 ft up, looking at the truck, so
  the room's far walls and what stands along them are its background: the room is 56 ft across, its walls 8 ft past
  the camera's circle and its props along them, out of the camera's way.

  The room is built here (concrete floor with oil stains, block walls under corrugated steel, a roll-up door, roof
  beams, a workbench by the tool board, posters of the pack's trucks); the props are CC0 Poly Haven models taken in
  by tools/content/import-models.mjs (content/models: barrels, tyres and rims, a tool chest and cart, a drill press,
  a vice, racks, a compressor, a welding cart, jerrycans, oil tins, a ladder, lamps). Every texture is the pack's own:
  `OG<code><part>` for a model's, `OGx...` for the room's.
*/
import { readFileSync } from "node:fs";
import { Mesh } from "../lib/mesh.mjs";
import { Raster, sd, fbm, random, clamp01, hex, mix } from "../lib/raster.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";
import { readImage } from "../lib/image.mjs";
import { photo } from "./trackprops.mjs";
import { loadFont, textMask } from "../lib/ttf.mjs";
import { encodeRawTexture } from "../../../src/vendor/openphotex/texture/encode.js";
import { CONTENT_DIR } from "../paths.mjs";

const ROOT = new URL("../../../", import.meta.url).pathname;
const MODELS = `${CONTENT_DIR}/models`;
const STAND = [2, 0, 3];
const [X0, X1, Z0, Z1, H] = [-26, 30, -25, 31, 20];

/**
 * The light baked into the room's textures (the model has no lights of its own; the preview's lights are even, so the
 * room is drawn dark and the lamps' pools of light are painted in): warm bulbs hanging at LAMPS (x, y, z feet), each
 * falling off with distance and with the angle it meets a surface at, over a dim cool fill. `light(p, n)` is the
 * colour a white surface at `p` facing `n` takes.
 */
const LAMPS = [[STAND[0], 15.4, STAND[2]], [STAND[0] - 13, 15.4, STAND[2] - 12], [STAND[0] + 13, 15.4, STAND[2] - 12],
  [STAND[0] - 13, 15.4, STAND[2] + 13], [STAND[0] + 13, 15.4, STAND[2] + 13]];
const WARM = [1, 0.84, 0.62], FILL = [0.08, 0.085, 0.1];
function light(p, n) {
  const out = [...FILL];
  for (const l of LAMPS) {
    const d = [l[0] - p[0], l[1] - p[1], l[2] - p[2]], r = Math.hypot(...d);
    const cos = Math.max(0, (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / r);
    const k = (1.25 * cos) / (1 + (r / 8) ** 2);
    for (let c = 0; c < 3; c++) out[c] += WARM[c] * k;
  }
  return out.map((v) => Math.min(1.15, v));
}
/** A raster lit by `l` (a colour), a little desaturated: the props' and fittings' maps. */
const lit = (r, l, desat = 0.2) => r.map((x, y, c) => {
  const g = (c[0] + c[1] + c[2]) / 3;
  return [0, 1, 2].map((k) => clamp01((c[k] + (g - c[k]) * desat) * l[k])).concat(c[3]);
});

// --- Textures -----------------------------------------------------------------------------------------------------

/** A CC0 photo (content/photos) as a Raster, its light and shade over `base` by `contrast` (or its own colours). */
function fromPhoto(id, size, base = null, contrast = 0.7) {
  const img = photo(id, size, size);
  let mean = 0;
  for (let i = 0; i < img.rgba.length; i += 4) mean += (img.rgba[i] + img.rgba[i + 1] + img.rgba[i + 2]) / 3;
  mean /= img.rgba.length / 4;
  const c = base ? hex(base) : null;
  return new Raster(size, size).map((x, y) => {
    const o = (Math.floor(y) * size + Math.floor(x)) * 4;
    if (!c) return [img.rgba[o] / 255, img.rgba[o + 1] / 255, img.rgba[o + 2] / 255, 1];
    const l = 1 + ((img.rgba[o] + img.rgba[o + 1] + img.rgba[o + 2]) / 3 / mean - 1) * contrast;
    return [clamp01(c[0] * l), clamp01(c[1] * l), clamp01(c[2] * l), 1];
  });
}

/** Worn shop concrete: the photo, darker grime in patches, tyre marks. */
function floor() {
  const grime = fbm(41, 4, 5), marks = fbm(43, 8, 3);
  return fromPhoto("concrete", 256, "#7c7a75", 0.3).map((x, y, c) => {
    const g = clamp01((grime(x / 64, y / 64) - 0.45) * 2.2) * 0.35 + clamp01((marks(x / 32, y / 128) - 0.6) * 3) * 0.15;
    return [c[0] * (1 - g), c[1] * (1 - g), c[2] * (1 - g * 0.9), 1];
  });
}

/** An oil stain, for decals on the floor: a dark blot with a sheen ring, the rest the colour key (cut out). */
function stain(seed) {
  const n = fbm(seed, 4, 4), rnd = random(seed);
  const blobs = Array.from({ length: 5 }, () => [32 + (rnd() - 0.5) * 40, 32 + (rnd() - 0.5) * 40, 6 + rnd() * 14]);
  return new Raster(64, 64).map((x, y) => {
    const d = Math.min(...blobs.map(([bx, by, r]) => Math.hypot(x - bx, y - by) / r)) + (n(x / 16, y / 16) - 0.5) * 0.7;
    if (d > 1) return [0, 0, 0, 0];
    const k = 0.18 + 0.1 * n(x / 6, y / 6) + (d > 0.8 ? 0.12 : 0);
    return [k * 0.9, k * 0.85, k * 0.8, 1];
  });
}

/** Concrete block with mortar joints. */
function blocks() {
  const r = fromPhoto("concrete", 128, "#9a968c", 0.6);
  return r.map((x, y, c) => {
    const row = Math.floor(y / 32), off = row % 2 ? 32 : 0;
    const joint = y % 32 < 2 || (x + off) % 64 < 2;
    return joint ? [c[0] * 0.62, c[1] * 0.62, c[2] * 0.6, 1] : c;
  });
}

/** Corrugated steel cladding, a little rusty. */
function corrugated() {
  const rust = fbm(51, 4, 4);
  const r = fromPhoto("steel-painted", 128, "#7f8890", 0.6);
  return r.map((x, y, c) => {
    const ridge = 0.78 + 0.22 * Math.cos((x / 128) * Math.PI * 2 * 8);
    const t = clamp01((rust(x / 32, y / 32) - 0.62) * 3) * (0.4 + 0.6 * (y / 128));
    const p = mix([c[0], c[1], c[2]], [0.45, 0.25, 0.12], t);
    return [p[0] * ridge, p[1] * ridge, p[2] * ridge, 1];
  });
}

/** A roll-up door: horizontal slats, a bottom rail. */
function door() {
  const r = fromPhoto("steel-painted", 128, "#b8b2a2", 0.5);
  return r.map((x, y, c) => {
    const s = 0.82 + 0.18 * Math.sin(((y % 16) / 16) * Math.PI);
    const k = y % 16 < 1 ? 0.55 : s;
    const rail = y > 120 ? 0.45 : 1;
    return [c[0] * k * rail, c[1] * k * rail, c[2] * k * rail, 1];
  });
}

/** The roof: dark sheeting with a skylight strip. */
function roof() {
  const r = fromPhoto("metal-plates", 128, "#3d4045", 0.6);
  r.shape(sd.box(0, 56, 128, 72), hex("#d9dde0"));
  return r;
}

/** The tool board: pegboard on planks with hand tools hung on it. */
function toolBoard() {
  const r = fromPhoto("planks-old", 256, null);
  r.shape(sd.box(16, 40, 240, 200, 3), (x, y) => { const c = hex("#7a5d3a"); const peg = (x % 10 < 2 && y % 10 < 2) ? 0.45 : 1; return [c[0] * peg, c[1] * peg, c[2] * peg, 1]; });
  const rnd = random(503);
  const steel = (px, py) => { const v = 0.5 + 0.4 * Math.sin((px + py) / 4); return [v * 0.85, v * 0.87, v * 0.9, 1]; };
  // Wrenches in a row, screwdrivers, a saw and a hammer.
  for (let k = 0; k < 10; k++) r.shape(sd.box(30 + k * 10, 52, 34 + k * 10, 82 + k * 3, 1.5), steel);
  for (let k = 0; k < 7; k++) {
    const x = 140 + k * 13, c = hex(["#c0281c", "#e0b020", "#2a62c8", "#c0281c", "#2c9a40", "#e0b020", "#202020"][k]);
    r.shape(sd.box(x, 52, x + 6, 70, 2), c);
    r.shape(sd.box(x + 2, 70, x + 4, 92), steel);
  }
  r.shape(sd.box(30, 110, 120, 138, 4), steel);
  r.shape(sd.box(110, 114, 128, 134, 3), hex("#6a4022"));
  r.shape(sd.box(150, 110, 156, 170, 2), hex("#6a4022"));
  r.shape(sd.box(140, 104, 166, 116, 2), hex("#3a3c40"));
  for (let k = 0; k < 6; k++) {
    const x = 40 + k * 32 + rnd() * 6, y = 150 + rnd() * 20;
    r.shape(sd.box(x, y, x + 18 + rnd() * 10, y + 8 + rnd() * 10, 2), steel);
  }
  return r;
}

/** The workbench top: thick worn planks. */
const benchTop = () => fromPhoto("planks-grey", 128, "#8a6a48", 0.8);
/** Steel for beams, bench legs and the door's frame. */
const beam = () => fromPhoto("steel-painted", 64, "#4a5058", 0.6);

const RUSSO = loadFont(`${CONTENT_DIR}/fonts/RussoOne-Regular.ttf`);

/**
 * A poster: a pack truck (rendered by `art`, an RGBA image) on a coloured burst, its name in Russo One across the
 * bottom with an outline, a strip at the top.
 */
function poster(art, title, [c1, c2], strip) {
  const S = 256, r = new Raster(S, S).map((x, y) => {
    const a = Math.atan2(y - 110, x - 128), rays = Math.sin(a * 12) > 0 ? 1 : 0.82;
    const t = clamp01(Math.hypot(x - 128, y - 110) / 190);
    const c = mix(hex(c1), hex(c2), t);
    return [c[0] * rays, c[1] * rays, c[2] * rays, 1];
  });
  if (art) {
    for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) {
      const o = (y * art.width + x) * 4, a = art.rgba[o + 3] / 255;
      if (a > 0) r.blend(x + Math.round((S - art.width) / 2), y + 24, [art.rgba[o] / 255, art.rgba[o + 1] / 255, art.rgba[o + 2] / 255, 1], a);
    }
  }
  const lettering = (text, size, top, fill) => {
    const m = textMask(RUSSO, text, size, { pad: 6 });
    const scale = Math.min(1, (S - 16) / m.width), w = m.width * scale, h = m.height * scale, x0 = (S - w) / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.floor(x / scale), sy = Math.floor(y / scale);
      let ring = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) ring = Math.max(ring, m.alpha[(sy + dy) * m.width + sx + dx] ?? 0);
      const a = m.alpha[sy * m.width + sx] ?? 0;
      if (ring > 0.3) r.blend(Math.round(x0 + x), Math.round(top + y), [0.05, 0.05, 0.06, 1], ring);
      if (a > 0) r.blend(Math.round(x0 + x), Math.round(top + y), hex(fill), a);
    }
  };
  r.shape(sd.box(0, 0, S, 20), hex("#111214"));
  lettering(strip, 16, 0, "#f2c14e");
  lettering(title, 44, 196, "#ffffff");
  // The game draws models mirrored in z (worker/models.js, the scene frame), so a picture on a wall is stored mirrored.
  return new Raster(S, S).map((x, y) => r.get(S - 1 - Math.floor(x), Math.floor(y)));
}

/** A texture's two entries, square, its own palette (`keyed`: index 0 is the cut-out colour). */
function texture(stem, r, { keyed = false } = {}) {
  const rgba = r.rgba8 ? r.rgba8() : r.rgba, w = r.width, h = r.height;
  const { raw, act } = keyed ? encodeIndexed(rgba, w, h, { keyed: true }) : encodeRawTexture(rgba, w, h);
  return [
    { name: `ART\\${stem}.RAW`, data: raw, source: "script:garage" },
    { name: `ART\\${stem}.ACT`, data: act, source: "script:garage" },
  ];
}

// --- Props --------------------------------------------------------------------------------------------------------

const models = new Map();
function model(code) {
  if (!models.has(code)) models.set(code, JSON.parse(readFileSync(`${MODELS}/${code}.json`, "utf8")));
  return models.get(code);
}

/**
 * Model `code` placed in the room: turned `turn` radians about y, scaled, its foot at `at`; optionally tipped `lean`
 * radians about its own x axis (a ladder against the wall, a rim against a stack).
 */
function prop(m, used, code, at, { turn = 0, scale = 1, lean = 0 } = {}) {
  const md = model(code);
  const c = Math.cos(turn), s = Math.sin(turn), cl = Math.cos(lean), sl = Math.sin(lean);
  const place = (x, y, z) => {
    const y1 = y * cl - z * sl, z1 = y * sl + z * cl;
    return [at[0] + (x * c + z1 * s) * scale, at[1] + y1 * scale, at[2] + (-x * s + z1 * c) * scale];
  };
  const dir = (x, y, z) => { const y1 = y * cl - z * sl, z1 = y * sl + z * cl; return [x * c + z1 * s, y1, -x * s + z1 * c]; };
  for (const [k, part] of md.parts.entries()) {
    const tex = part.texture ? `OG${code}${k}.RAW` : null;
    if (tex) used.add(`${code}|${k}|${part.texture}`);
    for (let t = 0; t < part.pos.length / 9; t++) {
      // On the BIN's grid (1/256 ft) already, so a face that collapses there is dropped here.
      const ps = [0, 1, 2].map((v) => place(part.pos[t * 9 + v * 3] / 256, part.pos[t * 9 + v * 3 + 1] / 256, part.pos[t * 9 + v * 3 + 2] / 256).map((q) => Math.round(q * 256) / 256));
      const uv = [0, 1, 2].map((v) => [part.uv[t * 6 + v * 2] / 4096, part.uv[t * 6 + v * 2 + 1] / 4096]);
      const n = dir(part.n[t * 3] / 127, part.n[t * 3 + 1] / 127, part.n[t * 3 + 2] / 127);
      const e1 = ps[1].map((v, i) => v - ps[0][i]), e2 = ps[2].map((v, i) => v - ps[0][i]);
      if (Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) < 1e-9) continue;
      m.face(ps, uv, tex, n);
    }
  }
}
/** The turn that faces a prop at `at` toward the truck. */
const facing = (at) => Math.atan2(STAND[0] - at[0], STAND[2] - at[2]);

// --- The room -----------------------------------------------------------------------------------------------------

export function garage(posters = []) {
  const m = new Mesh(), used = new Set();
  const W = X1 - X0, D = Z1 - Z0;
  const baked = new Map();
  // The floor: one texture over all of it, the concrete repeated inside it and the light painted over.
  const conc = floor();
  baked.set("OGXFLOOR", new Raster(512, 512).map((px, py) => {
    const c = conc.get(Math.floor((px * 8) % 256), Math.floor((py * 8) % 256));
    const l = light([X0 + (px / 512) * W, 0, Z0 + (1 - py / 512) * D], [0, 1, 0]);
    return [c[0] * l[0], c[1] * l[1], c[2] * l[2], 1];
  }));
  // In cells, each mapping its own part of the one texture (a single quad that large clips badly near the camera).
  const N = 8;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = X0 + (W * i) / N, x1 = X0 + (W * (i + 1)) / N, z0 = Z0 + (D * j) / N, z1 = Z0 + (D * (j + 1)) / N;
    m.face([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]],
      [[i / N, 1 - j / N], [(i + 1) / N, 1 - j / N], [(i + 1) / N, 1 - (j + 1) / N], [i / N, 1 - (j + 1) / N]], "OGXFLOOR.RAW", [0, 1, 0]);
  }
  m.grid([X0, H, Z0], [W, 0, 0], [0, 0, D], 4, 4, "OGXROOF.RAW", [0, -1, 0]);
  // Walls face into the room, block to 8 ft and corrugated steel above, in panels that each carry the light they get.
  const blk = blocks(), steel = corrugated();
  let panel = 0;
  const wall = (o, a, n) => {
    const len = Math.hypot(...a), P = Math.round(len / 14), ah = a.map((v) => v / len);
    for (let k = 0; k < P; k++) {
      const stem = `OGXW${String(panel++).padStart(2, "0")}`;
      baked.set(stem, new Raster(256, 256).map((px, py) => {
        const along = ((k + px / 256) * len) / P, y = (1 - py / 256) * H;
        const c = y < 8 ? blk.get(Math.floor(((along / 8) * 128) % 128), Math.floor((((8 - y) / 8) * 128) % 128))
          : steel.get(Math.floor(((along / 10) * 128) % 128), Math.floor((((H - y) / 6) * 128) % 128));
        const l = light([o[0] + ah[0] * along, y, o[2] + ah[2] * along], n);
        return [c[0] * l[0], c[1] * l[1], c[2] * l[2], 1];
      }));
      m.grid(o.map((v, i) => v + (a[i] * k) / P), a.map((v) => v / P), [0, H, 0], 1, 1, `${stem}.RAW`, n);
    }
  };
  wall([X0, 0, Z1], [W, 0, 0], [0, 0, -1]);
  wall([X0, 0, Z0], [W, 0, 0], [0, 0, 1]);
  wall([X0, 0, Z0], [0, 0, D], [1, 0, 0]);
  wall([X1, 0, Z0], [0, 0, D], [-1, 0, 0]);
  // The roll-up door in the near wall, with its frame.
  const dx = STAND[0] - 9;
  m.grid([dx, 0.05, Z0 + 0.15], [18, 0, 0], [0, 15, 0], 1, 1, "OGXDOOR.RAW", [0, 0, 1]);
  m.box([dx - 0.8, 0, Z0], [dx, 16, Z0 + 0.6], "OGXBEAM.RAW");
  m.box([dx + 18, 0, Z0], [dx + 18.8, 16, Z0 + 0.6], "OGXBEAM.RAW");
  m.box([dx - 0.8, 15, Z0], [dx + 18.8, 16, Z0 + 0.6], "OGXBEAM.RAW");
  // Roof beams.
  for (let x = X0 + 8; x < X1; x += 12) m.box([x - 0.5, H - 1.6, Z0], [x + 0.5, H, Z1], "OGXBEAM.RAW", { skip: ["top"] });
  // Oil stains on the floor, around where trucks stand and by the bench.
  const stains = new Mesh();
  for (const [k, [x, z, s]] of [[-12, 14, 7], [14, -10, 5], [18, 18, 7], [-14, -12, 6], [6, 20, 5], [20, -4, 4], [-16, 20, 6]].entries()) {
    stains.grid([x - s / 2, 0.03 + k * 0.004, z - s / 2], [s, 0, 0], [0, 0, s], 1, 1, `OGXOIL${k % 3}.RAW`, [0, 1, 0]);
  }
  m.add(stains.cutout());
  // The workbench along the right wall with the tool board over it.
  const bx = X1 - 3.2, bz0 = Z0 + 22, bz1 = Z1 - 4;
  m.box([bx - 0.8, 3.1, bz0], [X1 - 0.1, 3.5, bz1], { top: "OGXBENCH.RAW", side: "OGXBEAM.RAW" });
  for (const z of [bz0 + 0.5, bz1 - 0.8]) for (const x of [bx - 0.6, X1 - 0.5]) m.box([x, 0, z], [x + 0.3, 3.1, z + 0.3], "OGXBEAM.RAW");
  m.box([bx - 0.6, 0.6, bz0 + 0.5], [X1 - 0.3, 0.8, bz1 - 0.5], "OGXBENCH.RAW");
  m.grid([X1 - 0.12, 4, bz0], [0, 0, bz1 - bz0], [0, 9, 0], 1, 1, "OGXTOOLS.RAW", [-1, 0, 0]);
  prop(m, used, "BV", [bx - 0.1, 3.5, bz0 + 3], { turn: -Math.PI / 2 });
  prop(m, used, "PW", [bx + 0.6, 3.5, bz0 + 8], { turn: 0.4 });
  prop(m, used, "LS", [bx + 1.4, 3.5, bz0 + 11]);
  prop(m, used, "OT", [bx + 1.2, 3.5, bz0 + 12.2]);
  prop(m, used, "TP", [bx + 1.5, 3.5, bz0 + 16]);
  prop(m, used, "DP", [X1 - 1.4, 0, bz0 - 3], { turn: -Math.PI / 2 });
  prop(m, used, "TC", [X1 - 1.6, 0, bz1 + 2.5], { turn: -Math.PI / 2 });
  prop(m, used, "TK", [X1 - 6, 0, bz0 + 2], { turn: -Math.PI / 2 - 0.3 });
  // The far corner: tyre stacks and rims.
  for (const [i, [x, z, n]] of [[X0 + 2.5, Z1 - 2.5, 5], [X0 + 5.2, Z1 - 2.6, 4], [X0 + 2.6, Z1 - 5.4, 3], [X0 + 8, Z1 - 2.4, 2]].entries()) {
    for (let k = 0; k < n; k++) prop(m, used, "TY", [x, k * 0.54, z], { lean: Math.PI / 2, turn: i * 0.7 + k * 0.4 });
  }
  prop(m, used, "RM", [X0 + 11, 0, Z1 - 1.2], { turn: Math.PI, lean: -0.15 });
  prop(m, used, "RM", [X0 + 12.6, 0, Z1 - 1.3], { turn: Math.PI + 0.1, lean: -0.2 });
  // Racks along the back wall, with boxes, cans and jerrycans, and barrels beside them.
  for (const x of [X0 + 18, X0 + 22]) prop(m, used, "RK", [x, 0, Z1 - 1.2], { turn: Math.PI });
  prop(m, used, "CB", [X0 + 18, 6.25, Z1 - 1.3]);
  prop(m, used, "CB", [X0 + 22.3, 6.25, Z1 - 1.2], { turn: 0.3 });
  prop(m, used, "CR", [X0 + 18.6, 0, Z1 - 4], { turn: 0.2 });
  prop(m, used, "CR", [X0 + 18.4, 1.12, Z1 - 4], { turn: -0.1 });
  for (const [k, code] of ["B1", "B2", "B3", "B1", "B2"].entries()) {
    const at = [X0 + 28 + (k % 3) * 2.3, 0, Z1 - 1.7 - Math.floor(k / 3) * 2.2];
    prop(m, used, code, at, { turn: k * 1.3 });
  }
  prop(m, used, "JC", [X0 + 34, 0, Z1 - 1], { turn: Math.PI });
  prop(m, used, "JG", [X0 + 35.3, 0, Z1 - 1], { turn: Math.PI + 0.2 });
  prop(m, used, "JG", [X0 + 36.6, 0, Z1 - 1.1], { turn: Math.PI - 0.15 });
  prop(m, used, "TR", [X0 + 41, 0, Z1 - 1.3], { turn: Math.PI });
  // The left wall: compressor, welding cart, ladder, the power box.
  prop(m, used, "CP", [X0 + 2.5, 0, Z0 + 30], { turn: Math.PI / 2 });
  prop(m, used, "WC", [X0 + 2.2, 0, Z0 + 23], { turn: Math.PI / 2 });
  prop(m, used, "LD", [X0 + 0.9, 0, Z0 + 14], { turn: Math.PI / 2, lean: 0.22 });
  prop(m, used, "PB", [X0 + 0.7, 6, Z0 + 38], { turn: Math.PI / 2 });
  prop(m, used, "SH", [X0 + 0.6, 0, Z0 + 18], { turn: Math.PI / 2, lean: 0.25 });
  // The near wall, beside the door: barrels and boxes.
  prop(m, used, "B3", [dx + 22, 0, Z0 + 2], { turn: 0.5 });
  prop(m, used, "B2", [dx + 24.2, 0, Z0 + 1.8], { turn: 2 });
  prop(m, used, "CB", [dx - 4, 0, Z0 + 1.5], { turn: 0.2 });
  prop(m, used, "CB", [dx - 4.2, 1.11, Z0 + 1.6], { turn: -0.3 });
  // Lamps hanging over the floor.
  for (const [x, , z] of LAMPS) prop(m, used, "LH", [x, H - 4.44, z]);
  // Posters on the walls above the block.
  // Each runs left to right as seen from the room (`a`), so the lettering reads the right way round.
  const spots = [[[X0 + 34, 9.5, Z1 - 0.1], [-6, 0, 0], [0, 0, -1]], [[X0 + 42, 9.5, Z1 - 0.1], [-6, 0, 0], [0, 0, -1]],
    [[X0 + 0.1, 9.5, Z0 + 30], [0, 0, -6], [1, 0, 0]], [[X1 - 0.1, 13.5, Z0 + 12], [0, 0, 6], [-1, 0, 0]]];
  posters.slice(0, spots.length).forEach((_, k) => {
    const [o, a, n] = spots[k];
    m.grid(o, a, [0, 6, 0], 1, 1, `OGXPOST${k}.RAW`, n);
  });
  return { mesh: m, used, baked };
}

/** The posters: which pack truck, its title, the burst's two colours, the strip along the top. */
const POSTERS = [
  { truck: "OMSCORCH", title: "SCORCHER", colours: ["#ffcc33", "#a8120a"], strip: "SUMMIT RUMBLE TOUR" },
  { truck: "OMTHRASH", title: "THRASH HAMMER", colours: ["#d8e070", "#2c3a14"], strip: "MONSTER JAMBOREE" },
  { truck: "OMNSHIFT", title: "NIGHT SHIFT", colours: ["#ff4a4a", "#140406"], strip: "MIDNIGHT MAYHEM" },
  { truck: "OMRIPTID", title: "RIPTIDE", colours: ["#9ff0f7", "#06305f"], strip: "OPENMTM2 CHAMPIONSHIP" },
];

/** A pack truck rendered three-quarters on, `size` square, transparent around it. */
async function truckArt(vfs, id, size) {
  const { buildTruckRender } = await import("../../../src/worker/truck-build.js");
  const { createPaletteResolver } = await import("../../../src/worker/palette-resolver.js");
  const { renderParts } = await import("../lib/soft-render.mjs");
  const t = await buildTruckRender(vfs, id, createPaletteResolver(vfs, "MTM2", null));
  const ps = [{ model: t.parts.body, textures: t.textures }];
  t.anchors.forEach((a, k) => { const tire = k % 2 === 0 ? t.parts.tireRight : t.parts.tireLeft; if (tire) ps.push({ model: tire, textures: t.textures, offset: a }); });
  const r = renderParts(ps, { width: size, height: size, eye: [-22, 7, 16], target: [0, 4, 0], fov: 38, ss: 2 });
  return { width: size, height: size, rgba: r.rgba };
}

export async function entries() {
  // The posters' trucks, from the pack's own (gen/trucks.mjs, gen/truckparts.mjs).
  const { writePod1 } = await import("../../../src/vendor/openphotex/pod/write.js");
  const { podFromBytes, vfsOf } = await import("../lib/pods.mjs");
  const { entries: trucks } = await import("./trucks.mjs");
  const { entries: parts } = await import("./truckparts.mjs");
  const files = [...(await trucks()), ...parts()];
  const vfs = vfsOf([podFromBytes("T.POD", writePod1("t", files.map((e) => ({ name: e.name, data: e.data }))))]);
  const posters = [];
  for (const p of POSTERS) posters.push({ ...p, art: await truckArt(vfs, p.truck, 200) });
  const { mesh, used, baked } = garage(posters);
  // The light where a fitting stands, for the textures not baked one by one (props, door, posters, the bench).
  const at = (p, n) => light(p, n);
  const propLight = at([STAND[0], 3, STAND[2] + 22], [0, 0.6, -0.8]).map((v) => v * 1.15);
  const out = [{ name: "MODELS\\GARAGE.BIN", data: mesh.toBin(), source: "script:garage+polyhaven", from: [...new Set([...used].map((u) => `content/models/${u.split("|")[0]}.json`))] }];
  for (const u of used) {
    const [code, k, file] = u.split("|");
    const img = readImage(`${MODELS}/${file}`);
    // Lamps keep their own colour, every other prop takes the light along the walls.
    const r = new Raster(img.width, img.height).map((x, y) => { const o = (Math.floor(y) * img.width + Math.floor(x)) * 4; return [img.rgba[o] / 255, img.rgba[o + 1] / 255, img.rgba[o + 2] / 255, 1]; });
    const shown = code === "LH" ? lit(r, [0.9, 0.85, 0.75], 0.1) : lit(r, propLight);
    const { raw, act } = encodeRawTexture(shown.rgba8(), img.width, img.height);
    const from = [`content/models/${file}`];
    out.push({ name: `ART\\OG${code}${k}.RAW`, data: raw, source: "polyhaven", license: "CC0-1.0", from },
      { name: `ART\\OG${code}${k}.ACT`, data: act, source: "polyhaven", license: "CC0-1.0", from });
  }
  for (const [stem, r] of baked) out.push(...texture(stem, r));
  const wallLight = (p, n) => at(p, n).map((v) => v * 1.1);
  out.push(...texture("OGXROOF", lit(roof(), [0.35, 0.34, 0.33], 0.3)),
    ...texture("OGXDOOR", lit(door(), wallLight([STAND[0], 7, Z0], [0, 0, 1]))),
    ...texture("OGXBEAM", lit(beam(), [0.45, 0.42, 0.38])),
    ...texture("OGXBENCH", lit(benchTop(), wallLight([X1 - 2, 3.5, STAND[2] + 10], [0, 1, 0]))),
    ...texture("OGXTOOLS", lit(toolBoard(), wallLight([X1, 8, STAND[2] + 10], [-1, 0, 0]))));
  for (let k = 0; k < 3; k++) out.push(...texture(`OGXOIL${k}`, lit(stain(61 + k), [0.7, 0.65, 0.6], 0), { keyed: true }));
  posters.forEach((p, k) => out.push(...texture(`OGXPOST${k}`, lit(poster(p.art, p.title, p.colours, p.strip), wallLight([STAND[0], 12, Z1], [0, 0, -1]), 0.1))
    .map((e) => ({ ...e, source: "script:garage+cale-hd-trucks", license: "permission" }))));
  return out;
}
