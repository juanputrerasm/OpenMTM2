/*
  The truck parts that community trucks take from retail MTM2 by name (Cale's HD pack among them), made again under
  those names (FREEBASE.POD), so a truck finds them with no install: the axle and its textures, the shock and the
  axle bar, the driveshaft, the headlight and brake-light sprites, the light cones' noise. Same sizes and layouts as
  the parts they stand for; drawn, or from CC0 photos (content/photos).

    AXLE3.BIN     a solid axle along x, 6 ft, with the differential in the middle (NEWAXLE.RAW)
    DRVSHAFT.BIN  the driveshaft, a short tube along z the game stretches (BARDRV.RAW)
*/
import { Mesh } from "../lib/mesh.mjs";
import { fbm } from "../lib/raster.mjs";
import { photo, encodeTexture } from "./trackprops.mjs";

const SOURCE = "script:truckparts";
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const img = (w, h, f) => {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set([...f(x, y).map(clamp), 255], (y * w + x) * 4);
  return { width: w, height: h, rgba };
};
const tex = (stem, image) => encodeTexture(stem, image).map((e) => ({ ...e, source: SOURCE }));
const model = (stem, mesh) => ({ name: `MODELS\\${stem}.BIN`, data: mesh.toBin(), source: SOURCE, license: "Apache-2.0" });

/** A glow: a bright core of `shape` (a function giving 0..1 inside), a soft halo and faint rays, in `colour`. */
function glow(colour, core, { ring = null, rays = 12 } = {}) {
  return img(64, 64, (x, y) => {
    const dx = (x + 0.5 - 32) / 32, dy = (y + 0.5 - 32) / 32, r = Math.hypot(dx, dy);
    const ray = 0.12 * Math.max(0, Math.cos(Math.atan2(dy, dx) * rays)) ** 8 * Math.max(0, 1 - r);
    const halo = Math.max(0, 1 - r) ** 2.2 * 0.75 + ray;
    const c = core(dx, dy);
    const rg = ring ? Math.max(0, 1 - Math.abs(r - ring) * 20) * 0.6 : 0;
    return colour.map((v) => v * Math.min(1, halo + rg) + 255 * c * 0.85);
  });
}

function axleArt() {
  const steel = photo("metal-plates", 64, 64);
  return img(64, 64, (x, y) => {
    const o = (y * 64 + x) * 4, l = (steel.rgba[o] + steel.rgba[o + 1] + steel.rgba[o + 2]) / 3;
    const dark = [l * 0.18 + 6, l * 0.18 + 6, l * 0.17 + 6];
    const diff = ((x - 32) / 7) ** 2 + ((y - 30) / 23) ** 2;
    const arm = (Math.abs(y - 21) < 3 || Math.abs(y - 36) < 3.5) && x > 7 && x < 57;
    if (diff < 1) return dark.map((v) => v + 40 * (1 - diff) + 10);
    if (arm) return dark.map((v) => v + 45);
    return dark;
  });
}

const axleBar = () => img(64, 64, (x) => { const k = Math.max(0, 1 - Math.abs(x - 32) / 18); return [20 + 70 * k ** 1.5, 20 + 70 * k ** 1.5, 18 + 64 * k ** 1.5]; });
const shock = () => img(64, 64, (x, y) => {
  if (y > 60) return [18, 18, 20];
  const k = Math.max(0, 1 - Math.abs(x - 30) / 24), chrome = 70 + 120 * k ** 0.7 + (Math.abs(x - 22) < 3 ? 25 : 0);
  return [chrome + 6, chrome, chrome];
});
function shaftArt() {
  const rust = photo("rust", 64, 64), n = fbm(2201, 8, 4);
  return img(64, 64, (x, y) => {
    const o = (y * 64 + x) * 4, k = Math.max(0, n(x / 8, y / 8) - 0.45) * 2;
    return [18 + (rust.rgba[o] - 18) * k, 18 + (rust.rgba[o + 1] - 18) * k * 0.8, 16 + (rust.rgba[o + 2] - 16) * k * 0.3];
  });
}
/** A cone's texture: tileable cloudy noise in a colour. */
const fuzz = (seed, [r, g, b]) => {
  const n = fbm(seed, 16, 4);
  return img(256, 256, (x, y) => { const v = 0.45 + 0.75 * (n(x / 16, y / 16) - 0.5); return [r * v, g * v, b * v]; });
};

function axle() {
  // A tube along x with a bulge (the differential) in the middle; the lathe turns about z, then x and z swap places.
  const tube = new Mesh().lathe([0, 0, 0], [[-3, 0.36], [-0.95, 0.42], [-0.7, 0.8], [0, 0.85], [0.7, 0.8], [0.95, 0.42], [3, 0.36]], 10, "NEWAXLE.RAW");
  return tube.transform(([x, y, z]) => [z, y, -x]);
}
const driveshaft = () => new Mesh().lathe([0, 0, 0], [[-0.5, 0.17], [0.5, 0.17]], 8, "BARDRV.RAW");

export function entries() {
  const oval = (sx, sy) => (dx, dy) => Math.max(0, 1 - Math.hypot(dx / sx, dy / sy)) ** 0.6;
  const rect = (sx, sy) => (dx, dy) => (Math.abs(dx) < sx && Math.abs(dy) < sy ? 1 - 0.3 * Math.hypot(dx / sx, dy / sy) : 0);
  return [
    model("AXLE3", axle()), ...tex("NEWAXLE", axleArt()),
    model("DRVSHAFT", driveshaft()), ...tex("BARDRV", shaftArt()),
    ...tex("AXLEBAR2", axleBar()), ...tex("SHOCK2", shock()),
    ...tex("HEADLITE", glow([120, 130, 255], oval(0.38, 0.38), { ring: 0.45 })),
    ...tex("BRLTFORD", glow([170, 0, 20], oval(0.2, 0.42))),
    ...tex("BRLTDODG", glow([170, 0, 20], rect(0.16, 0.42))),
    ...tex("BRLTCHEV", glow([170, 0, 20], rect(0.42, 0.18))),
    ...tex("BRLTRV", glow([170, 0, 20], oval(0.3, 0.3))),
    ...tex("LITEFUZZ", fuzz(2301, [235, 235, 235])), ...tex("REDFUZZ", fuzz(2302, [230, 10, 10])), ...tex("BLUEFUZZ", fuzz(2303, [20, 40, 235])),
  ];
}
