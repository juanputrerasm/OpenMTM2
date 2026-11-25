/*
  The models the game loads whatever the track or truck (docs/STANDALONE_ASSETS.md, "Fixed models"), with their
  textures, each texture with its own palette under the same stem:

    NEEDLE.BIN    the gauge needle (worker/asset-worker.js `needle`): flat, in x and y, the tip along +y
    DRVSHAFT.BIN  a truck's driveshaft (worker/truck-build.js), a short shaft along z, stretched by the game
    WINNER.BIN    the Winner's Circle stage: a globe the truck stands on (its top at y = 0) and a crown above
    GOODY.BIN     the blimp: an envelope 96 ft long with fins and a gondola
    HELI.BIN      the recovery helicopter's airframe; render/heli-object.js adds the rotors (main hub at y 4.9 ft over
                  z 0.4, tail rotor at z -9.7)

  and SHOCK.RAW and AXLEBAR.RAW, the suspension art a truck gets when its manifest names none.
  Sizes are feet (lib/mesh.mjs). Every texture name is the pack's own.
*/
import { Mesh } from "../lib/mesh.mjs";
import { Raster, sd, fbm, random, clamp01, hex, mix } from "../lib/raster.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";
import { photo } from "./trackprops.mjs";
import { encodeRawTexture } from "../../../src/vendor/openphotex/texture/encode.js";

// --- Textures -----------------------------------------------------------------------------------------------------

/** A CC0 photo (content/photos) as a Raster, its light and shade over `base` by `contrast`. */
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
/** Paint over a raster where `inside`, keeping its shading (`keep` of it). */
const paintOver = (r, inside, colour, keep = 0.8) => r.map((x, y, c) => {
  if (!inside(x, y)) return c;
  const l = (c[0] + c[1] + c[2]) / 3 / 0.5, k = 1 - keep + keep * l, p = hex(colour);
  return [clamp01(p[0] * k), clamp01(p[1] * k), clamp01(p[2] * k), 1];
});

/** The winner's stage: polished and brushed gold. */
function globe() {
  return fromPhoto("metal-painted", 256, "#c99a2e", 0.5).map((x, y, c) => { const k = 0.8 + 0.35 * Math.sin((y / 256) * Math.PI * 3); return [clamp01(c[0] * k), clamp01(c[1] * k), clamp01(c[2] * k), 1]; });
}
const gold = () => fromPhoto("metal-plates", 64, "#d4a53a", 0.6);

function blimp() {
  // u runs around the envelope (0 at the right side, a quarter turn at the top), v from tail to nose.
  const r = fromPhoto("metal-painted", 256, "#e6e8ea", 0.35).map((x, y, c) => { const k = 0.85 + 0.15 * Math.cos((y / 256) * Math.PI * 2); return [c[0] * k, c[1] * k, c[2] * k, 1]; });
  for (const cx of [32, 160]) {
    paintOver(r, (x, y) => Math.abs(x - cx) < 30 && y >= 60 && y < 196, "#1f2d4a", 0.4);
    paintOver(r, (x, y) => Math.abs(x - cx) < 30 && ((y >= 60 && y < 70) || (y >= 186 && y < 196)), "#b8281e", 0.4);
  }
  return r;
}

function heli() {
  const r = fromPhoto("metal-painted", 128, "#eceeef", 0.4);
  paintOver(r, (x, y) => y >= 50 && y < 76, "#c4361c", 0.5);
  paintOver(r, (x, y) => y < 20 || (y >= 76 && y < 80), "#1d1f24", 0.5);
  return r;
}

const glass = () => new Raster(64, 64).map((x, y) => mix(hex("#1b2a3a"), hex("#6d8aa8"), clamp01(1 - y / 64 + x / 128)));
const metal = () => fromPhoto("metal-plates", 64, "#9aa0a8", 0.7);

function shock() {
  return new Raster(64, 64).map((x, y) => {
    const coil = 0.5 + 0.5 * Math.sin((y / 64) * Math.PI * 2 * 6);
    return x < 32 ? mix(hex("#5a1210"), hex("#c8382a"), coil) : mix(hex("#5c6168"), hex("#e2e6ea"), Math.sin(((x - 32) / 32) * Math.PI) ** 0.6);
  });
}

function axlebar() {
  return new Raster(64, 64).map((x, y) => mix(hex("#24262a"), hex("#9ea3aa"), Math.sin((y / 64) * Math.PI) ** 1.5));
}

/** A texture's two entries. Square, its own palette. */
function texture(stem, r, { keyed = false } = {}) {
  const { raw, act } = keyed ? encodeIndexed(r.rgba8(), r.width, r.height, { keyed: true }) : encodeRawTexture(r.rgba8(), r.width, r.height);
  return [
    { name: `ART\\${stem}.RAW`, data: raw, source: "script:models" },
    { name: `ART\\${stem}.ACT`, data: act, source: "script:models" },
  ];
}

// --- Models -------------------------------------------------------------------------------------------------------

export function needle() {
  const m = new Mesh();
  const up = [0, 0, -1];
  m.polygon([[-1.6, -2.4, 0], [1.6, -2.4, 0], [0.35, 13.6, 0], [-0.35, 13.6, 0]], null, up);
  const hub = Array.from({ length: 8 }, (_, k) => [Math.cos((k / 8) * Math.PI * 2) * 2.2, Math.sin((k / 8) * Math.PI * 2) * 2.2, -0.1]);
  m.polygon(hub, null, up);
  return m;
}

export function driveshaft() {
  return new Mesh().lathe([0, 0, 0], [[-0.5, 0.16], [0.5, 0.16]], 8, "OSHAFT.RAW");
}

export function winner() {
  const m = new Mesh();
  m.sphere([0, -12, 0], 12, 10, 16, "OWINGLOB.RAW");
  // A gold plinth for the truck, flush with the globe's top.
  const rim = Array.from({ length: 16 }, (_, k) => [Math.cos((k / 16) * Math.PI * 2) * 11, 0, Math.sin((k / 16) * Math.PI * 2) * 11]);
  m.polygon(rim, "OWINGOLD.RAW", [0, 1, 0], ([x, , z]) => [0.5 + x / 22, 0.5 + z / 22]);
  rim.forEach((a, k) => {
    const b = rim[(k + 1) % 16];
    m.face([a, b, [b[0], -1.2, b[2]], [a[0], -1.2, a[2]]], [[0, 0], [1, 0], [1, 1], [0, 1]], "OWINGOLD.RAW", [a[0] + b[0], 0, a[2] + b[2]]);
  });
  // The crown: a band of points over the truck.
  const crown = new Mesh();
  const r = 9, y0 = 17, y1 = 20, pts = 8;
  for (let k = 0; k < pts * 2; k++) {
    const a0 = (k / (pts * 2)) * Math.PI * 2, a1 = ((k + 1) / (pts * 2)) * Math.PI * 2;
    const p = (a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    const top = k % 2 === 0 ? y1 + 3 : y1;
    const out = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
    crown.face([p(a0, y0), p(a1, y0), p(a1, k % 2 === 0 ? y1 : top), p(a0, k % 2 === 0 ? top : y1)], [[0, 1], [1, 1], [1, 0], [0, 0]], "OWINGOLD.RAW", out);
  }
  m.add(crown);
  return m;
}

export function blimpModel() {
  const m = new Mesh();
  // The envelope: a lathe along z, 96 ft long, slightly flattened.
  const profile = [[-48, 0], [-46, 5], [-40, 9.5], [-28, 13], [-10, 15], [10, 15], [26, 13.5], [38, 10.5], [45, 6], [48, 0]];
  m.lathe([0, 0, 0], profile, 16, "OBLIMP.RAW", { sx: 1, sy: 0.95 });
  // Four fins at the tail.
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ps = [[dx * 6, dy * 6, -34], [dx * 6, dy * 6, -44], [dx * 16, dy * 16, -48], [dx * 15, dy * 15, -41]];
    const side = dx ? [0, 1, 0] : [1, 0, 0];
    m.polygon(ps, "OHELI.RAW", side, () => [0.5, 0.1]);
    m.polygon(ps, "OHELI.RAW", side.map((v) => -v), () => [0.5, 0.1]);
  }
  // The gondola under the middle.
  m.box([-3, -18.5, -8], [3, -13.5, 8], { side: "OGLASS.RAW", top: "OHELI.RAW", bottom: "OHELI.RAW" });
  return m;
}

export function heliModel() {
  const m = new Mesh();
  // Cabin: a rounded body from z -4 to 6, the nose glass at the front.
  m.lathe([0, 1.6, 0], [[-4.5, 2.6], [-2, 3.1], [2, 3], [4.2, 2.4], [5.6, 1.4], [6.2, 0]], 12, "OHELI.RAW", { sx: 0.95, sy: 1 });
  m.lathe([0, 2.2, 3.6], [[0, 2.2], [1.6, 1.8], [2.3, 0]], 10, "OGLASS.RAW", { sx: 1.05, sy: 0.9 });
  // Tail boom to the tail rotor at z -9.7, and the fin.
  m.lathe([0, 2.9, 0], [[-11, 0.35], [-4, 0.9]], 8, "OHELI.RAW");
  m.polygon([[0, 2.6, -9.4], [0, 2.6, -11.2], [0, 5.4, -11.6], [0, 5, -10.2]], "OHELI.RAW", [1, 0, 0], () => [0.5, 0.05]);
  m.polygon([[0, 2.6, -9.4], [0, 2.6, -11.2], [0, 5.4, -11.6], [0, 5, -10.2]], "OHELI.RAW", [-1, 0, 0], () => [0.5, 0.05]);
  // The mast under the main rotor.
  m.box([-0.3, 4.4, 0.1], [0.3, 4.9, 0.7], "OSHAFT.RAW");
  // Skids.
  for (const x of [-1.9, 1.9]) {
    m.box([x - 0.15, -3.4, -4], [x + 0.15, -3.1, 4.5], "OSHAFT.RAW");
    for (const z of [-2, 2]) m.box([x - 0.1, -3.1, z - 0.1], [x + 0.1, -0.8, z + 0.1], "OSHAFT.RAW");
  }
  return m;
}

const model = (name, mesh) => ({ name: `MODELS\\${name}`, data: mesh.toBin(), source: "script:models" });

export function entries() {
  return [
    model("NEEDLE.BIN", needle()),
    model("WINNER.BIN", winner()),
    model("GOODY.BIN", blimpModel()),
    model("HELI.BIN", heliModel()),
    ...texture("OSHAFT", metal()),
    ...texture("OWINGLOB", globe()), ...texture("OWINGOLD", gold()),
    ...texture("OBLIMP", blimp()), ...texture("OHELI", heli()), ...texture("OGLASS", glass()),
    ...texture("SHOCK", shock()), ...texture("AXLEBAR", axlebar()),
  ];
}
