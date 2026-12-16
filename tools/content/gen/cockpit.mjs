/*
  The finder (`ART\FI480*`, fixed names) and the shade table (`FOG\VGA.LTE`) the pack ships (src/worker/cockpit-art.js,
  render/cockpit.js). The flat-screen dashboard below (`DATA\POWERBIG.480` and the art it names) is kept as a generator
  but left out of the pack: the pack's cockpit is fila's 3D one (gen/cockpit3d.mjs).

  The layout (OpenPhotex `parseCockpitLayout`) names its own art, so the free cockpit's files have names of their own
  (OCKPANEL, OCKWHL<key>, OCKSHF<key>, OCKLIGHT, OCKMIRR): a retail COCKPIT.POD mounted above brings its own layout and
  art together. Coordinates are pixels of the 640 x 480 screen; gauge angles are degrees clockwise from twelve o'clock.

  Every piece shares one palette, index 0 the cutout, so that the shade table can darken them all: row r of VGA.LTE takes
  each colour to the palette's nearest at brightness (r + 1) / 16 (the pack's own table: row 15 leaves the art as it is).
*/
import { Raster, sd, fbm, clamp01, hex, mix } from "../lib/raster.mjs";
import { onPalette } from "../lib/indexed.mjs";
import { readImage } from "../lib/image.mjs";
import { loadFont, textMask } from "../lib/ttf.mjs";
import { medianCutPalette, sampleForPalette } from "../../../src/vendor/openphotex/texture/encode.js";
import { CONTENT_DIR } from "../paths.mjs";

const W = 640, H = 480;
const WINDOW = [0, 78, 640, 252]; // x, y, width, height of the 3D view
const SPEEDO = { cx: 100, cy: 402, r: 50, zero: 225, perUnit: 270 / 110 };
const TACHO = { cx: 520, cy: 402, r: 46, zero: 230, perUnit: 260 / 9000 };
const WHEEL = { x: 180, y: 332, w: 280, h: 148 };
const SHIFTER = { x: 580, y: 344, w: 56, h: 128 };
const LIGHT = { x: 482, y: 338, w: 16, h: 16 };
const MIRROR = { location: [524, 90, 100, 40], bitmap: [518, 84, 112, 52] };

// Materials: CC0 photos (content/photos, ambientCG) tiled at screen scale, toned for a truck's cab.
const PHOTOS = new Map();
const photoAt = (id, size = 256) => {
  if (!PHOTOS.has(id)) PHOTOS.set(id, readImage(`${CONTENT_DIR}/photos/${id}.jpg`, { width: size, height: size }));
  return PHOTOS.get(id);
};
/** A material: the photo's light and shade over `base` (a hex colour), `contrast` how much of the photo shows. */
const material = (id, base, { contrast = 0.6, scale = 1, size = 256 } = {}) => {
  const img = photoAt(id, size), c = hex(base);
  let mean = 0;
  for (let i = 0; i < img.rgba.length; i += 4) mean += img.rgba[i] + img.rgba[i + 1] + img.rgba[i + 2];
  mean /= (img.rgba.length / 4) * 3;
  return (x, y) => {
    const X = ((Math.floor(x / scale) % size) + size) % size, Y = ((Math.floor(y / scale) % size) + size) % size;
    const o = (Y * size + X) * 4, l = (img.rgba[o] + img.rgba[o + 1] + img.rgba[o + 2]) / 3 / mean;
    const k = 1 + (l - 1) * contrast;
    return [c[0] * k, c[1] * k, c[2] * k, 1].map((v, i) => (i < 3 ? clamp01(v) : 1));
  };
};
/** A material lit from above: brighter toward `y0`, darker toward `y1`. */
const lit = (m, y0, y1, top = 1.25, bottom = 0.7) => (x, y) => {
  const t = clamp01((y - y0) / Math.max(1, y1 - y0)), k = top + (bottom - top) * t;
  return m(x, y).map((v, i) => (i < 3 ? clamp01(v * k) : 1));
};
const PLASTIC = material("asphalt", "#26282c", { contrast: 0.35, scale: 0.6 });
const CLOTH = material("concrete", "#3a3a3c", { contrast: 0.5, scale: 0.5 });
const RUBBER = material("asphalt", "#1b1b1d", { contrast: 0.55, scale: 0.35 });
const BRUSHED = material("metal-plates", "#8d9299", { contrast: 0.45 });
const TREAD = material("diamond-plate", "#9a9ea4", { contrast: 0.9, scale: 0.5 });
const FACE = hex("#0b0c0e"), INK = hex("#f0f0ea"), RED = hex("#d22a1e");
const plastic = (x, y) => PLASTIC(x, y);

/** Chrome: a ring of light and dark bands, as polished metal reflects sky and ground. */
const chrome = (cx, cy) => (x, y) => {
  const a = Math.atan2(y - cy, x - cx), v = 0.55 + 0.35 * Math.sin(a * 2 + 0.6) + 0.12 * Math.sin(a * 7);
  return [clamp01(v * 0.95), clamp01(v * 0.97), clamp01(v), 1];
};

/** Lettering in Russo One (SIL OFL, content/fonts) centred at (cx, cy). */
const FONT = loadFont(`${CONTENT_DIR}/fonts/RussoOne-Regular.ttf`);
function letters(r, text, cx, cy, size, colour) {
  const m = textMask(FONT, text, size, { pad: 1 });
  let top = m.height, bottom = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.alpha[y * m.width + x] > 0.5) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const x0 = Math.round(cx - m.width / 2), y0 = Math.round(cy - (top + bottom) / 2);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) {
    const a = m.alpha[y * m.width + x];
    if (a <= 0) continue;
    const X = x0 + x, Y = y0 + y;
    if (X < 0 || Y < 0 || X >= r.width || Y >= r.height) continue;
    const c = r.get(X, Y);
    r.set(X, Y, [c[0] + (colour[0] - c[0]) * a, c[1] + (colour[1] - c[1]) * a, c[2] + (colour[2] - c[2]) * a, Math.max(c[3], a)]);
  }
}

function gaugeFace(r, g, maxValue, step, labelEvery, labelOf, red = null) {
  // Chrome bezel, a black face shading to grey at the rim, a glass glint.
  r.shape(sd.circle(g.cx, g.cy, g.r + 7), chrome(g.cx, g.cy));
  r.shape(sd.circle(g.cx, g.cy, g.r + 3), (x, y) => {
    const d = Math.hypot(x - g.cx, y - g.cy) / (g.r + 3);
    return [...FACE.slice(0, 3).map((v) => clamp01(v + d * d * 0.09)), 1];
  });
  const rad = (deg) => ((deg - 90) * Math.PI) / 180;
  if (red) {
    for (let v = red; v <= maxValue; v += step / 8) {
      const a = rad(g.zero + v * g.perUnit);
      r.shape(sd.segment(g.cx + Math.cos(a) * (g.r - 5), g.cy + Math.sin(a) * (g.r - 5), g.cx + Math.cos(a) * g.r, g.cy + Math.sin(a) * g.r, 1.8), RED);
    }
  }
  for (let v = 0; v <= maxValue + 1e-6; v += step) {
    const a = rad(g.zero + v * g.perUnit), major = Math.round(v / step) % labelEvery === 0;
    const inner = g.r - (major ? 9 : 5);
    r.shape(sd.segment(g.cx + Math.cos(a) * inner, g.cy + Math.sin(a) * inner, g.cx + Math.cos(a) * (g.r - 1), g.cy + Math.sin(a) * (g.r - 1), major ? 1.3 : 0.6), INK);
    if (major) {
      const lr = g.r - 18;
      letters(r, labelOf(v), g.cx + Math.cos(a) * lr, g.cy + Math.sin(a) * lr, 10, INK);
    }
  }
  r.shape(sd.circle(g.cx, g.cy, 5.5), chrome(g.cx, g.cy));
  // The glass: a faint glint across the upper left.
  const glint = sd.subtract(sd.circle(g.cx, g.cy, g.r + 2), sd.circle(g.cx + 9, g.cy + 9, g.r + 2));
  for (let y = g.cy - g.r - 3; y <= g.cy + g.r + 3; y++) for (let x = g.cx - g.r - 3; x <= g.cx + g.r + 3; x++) {
    if (glint(x + 0.5, y + 0.5) > 0) continue;
    const c = r.get(x, y);
    r.set(x, y, [c[0] + (1 - c[0]) * 0.1, c[1] + (1 - c[1]) * 0.1, c[2] + (1 - c[2]) * 0.1, c[3]]);
  }
}

/** The front panel: roof, pillars, dashboard with both gauges; the window cut out. */
function frontPanel() {
  const r = new Raster(W, H, [0, 0, 0, 0]);
  const [, wy, , wh] = WINDOW, wb = wy + wh;
  // Headliner cloth, a sun visor edge, the roof's seam.
  r.shape(sd.box(-10, -10, W + 10, wy + 4, 0), lit(CLOTH, 0, wy, 0.75, 1.1));
  r.shape(sd.box(-10, wy - 7, W + 10, wy + 4, 3), lit(PLASTIC, wy - 7, wy + 4, 0.9, 0.5));
  // A pillars, leaning in, trimmed.
  for (const side of [0, 1]) {
    const poly = side ? [[W, wy], [W - 46, wy], [W - 9, wb + 10], [W, wb + 10]] : [[0, wy], [46, wy], [9, wb + 10], [0, wb + 10]];
    r.shape(sd.polygon(poly), lit(PLASTIC, wy, wb, 1.1, 0.75));
  }
  // Dashboard: the top pad catching the light, then the face of the dash.
  const dash = [[0, wb + 14], [140, wb - 4], [500, wb - 4], [W, wb + 14], [W, H], [0, H]];
  r.shape(sd.polygon(dash), lit(PLASTIC, wb, H, 1.35, 0.6));
  r.shape(sd.polygon([[0, wb + 14], [140, wb - 4], [500, wb - 4], [W, wb + 14], [W, wb + 20], [500, wb + 2], [140, wb + 2], [0, wb + 20]]), lit(PLASTIC, wb - 4, wb + 20, 1.7, 1.1));
  // Gauge pods: deep, darker cups.
  for (const g of [SPEEDO, TACHO]) r.shape(sd.circle(g.cx, g.cy, g.r + 15), (x, y) => lit(PLASTIC, g.cy - g.r, g.cy + g.r, 0.4, 0.85)(x, y));
  gaugeFace(r, SPEEDO, 110, 10, 2, (v) => String(v));
  gaugeFace(r, TACHO, 9000, 500, 2, (v) => String(v / 1000), 7000);
  letters(r, "MPH", SPEEDO.cx, SPEEDO.cy + 21, 8, hex("#b8bcc2"));
  letters(r, "RPM x1000", TACHO.cx, TACHO.cy + 23, 6.5, hex("#b8bcc2"));
  // The shift light's chrome cup and the shifter's diamond-plate console.
  r.shape(sd.circle(LIGHT.x + LIGHT.w / 2, LIGHT.y + LIGHT.h / 2, 11), chrome(LIGHT.x + LIGHT.w / 2, LIGHT.y + LIGHT.h / 2));
  r.shape(sd.box(SHIFTER.x - 6, SHIFTER.y + 40, SHIFTER.x + SHIFTER.w + 4, H + 4, 6), lit(TREAD, SHIFTER.y + 40, H, 1.1, 0.7));
  // Bolt heads along the dash top.
  for (let x = 170; x <= 470; x += 60) r.shape(sd.circle(x, wb + 10, 2.2), chrome(x, wb + 10));
  return r;
}

/** A side or back panel: a door or rear wall around a window. */
function sidePanel(kind) {
  const r = new Raster(W, H, [0, 0, 0, 0]);
  const win = kind === "back" ? sd.box(90, 110, 550, 300, 26) : kind === "left" ? sd.polygon([[60, 100], [600, 92], [620, 300], [40, 310]]) : sd.polygon([[40, 92], [580, 100], [600, 310], [20, 300]]);
  r.shape(sd.subtract(sd.box(-10, -10, W + 10, H + 10), win), lit(PLASTIC, 0, H, 1.15, 0.65));
  r.shape(sd.subtract(sd.union(win, (x, y) => win(x, y) - 6), win), hex("#0a0b0d"));
  if (kind !== "back") {
    // The door's grab handle, armrest and a diamond-plate kick panel.
    r.shape(sd.box(220, 360, 420, 384, 10), lit(BRUSHED, 360, 384, 1.3, 0.7));
    r.shape(sd.box(150, 410, 520, 470, 14), lit(PLASTIC, 410, 470, 1.3, 0.5));
    r.shape(sd.box(-10, 440, W + 10, H + 10, 0), lit(TREAD, 440, H, 1, 0.6));
  } else {
    // The chrome rollbar across the rear window.
    r.shape(sd.box(60, 190, 580, 216, 12), (x, y) => { const v = 0.35 + 0.6 * Math.abs(Math.sin(((y - 190) / 26) * Math.PI)) ** 0.6; return [v, v, v * 1.02, 1].map(clamp01); });
  }
  return r;
}

/** The steering wheel turned `deg` degrees (positive to the right), only its top half showing in the rectangle. */
function wheel(deg) {
  const r = new Raster(WHEEL.w, WHEEL.h, [0, 0, 0, 0]);
  const cx = WHEEL.w / 2, cy = 170, R = 128;
  const a = (deg * Math.PI) / 180;
  // Brushed-metal spokes, a rubber-gripped rim with a highlight on its top, the horn pad.
  const spokes = sd.union(
    sd.rotate(sd.box(cx - R, cy - 9, cx + R, cy + 9, 6), cx, cy, a),
    sd.rotate(sd.box(cx - 10, cy, cx + 10, cy + R, 6), cx, cy, a),
  );
  r.shape(spokes, lit(BRUSHED, cy - 20, cy + 20, 1.3, 0.7));
  r.shape(sd.ring(cx, cy, R, 12), (x, y) => {
    const d = (Math.hypot(x - cx, y - cy) - R) / 12;
    const hi = Math.max(0, 1 - Math.abs(d + 0.35) * 2.2) * 0.5 * clamp01((cy - y) / R + 0.2);
    return RUBBER(x, y).map((v, i) => (i < 3 ? clamp01(v + hi) : 1));
  });
  r.shape(sd.circle(cx, cy, 36), (x, y) => lit(PLASTIC, cy - 36, cy + 36, 1.4, 0.6)(x, y));
  r.shape(sd.circle(cx, cy, 14), chrome(cx, cy));
  return r;
}

const GEARS = ["P", "R", "N", "1", "2", "3"];
/** The shifter in gear `gear` (one of GEARS): a lever leaning by gear in its gate. */
function shifter(gear) {
  const r = new Raster(SHIFTER.w, SHIFTER.h, [0, 0, 0, 0]);
  const cx = SHIFTER.w / 2, base = SHIFTER.h - 10;
  const lean = (GEARS.indexOf(gear) - 2.5) * 5; // pixels at the knob, P furthest back
  r.shape(sd.box(6, base - 64, SHIFTER.w - 6, base + 6, 6), lit(BRUSHED, base - 64, base + 6, 1.1, 0.6));
  r.shape(sd.box(cx - 2, base - 60, cx + 2, base - 4, 2), hex("#000000"));
  GEARS.forEach((g, i) => letters(r, g, 14, base - 55 + i * 10, 8, g === gear ? hex("#ffb020") : hex("#1a1a1c")));
  const knobX = cx + 6, knobY = base - 96 + lean * 1.5;
  r.shape(sd.segment(cx + 4, base - 30, knobX, knobY, 3.5), chrome(knobX, knobY - 40));
  r.shape(sd.circle(knobX, knobY, 11), (x, y) => {
    const d = Math.hypot(x - knobX + 4, y - knobY + 4) / 11;
    const v = 0.05 + 0.6 * Math.max(0, 1 - d * 2.2) ** 2;
    return [v, v, v * 1.05, 1].map(clamp01);
  });
  return r;
}

function shiftLight() {
  const r = new Raster(LIGHT.w, LIGHT.h, [0, 0, 0, 0]);
  r.shape(sd.circle(8, 8, 7.5), (x, y) => mix(hex("#fff1c8"), hex("#e0280f"), clamp01(Math.hypot(x - 6, y - 6) / 7)));
  return r;
}

function mirrorFrame() {
  const [, , w, h] = MIRROR.bitmap;
  const r = new Raster(w, h, [0, 0, 0, 0]);
  const outer = sd.box(0, 0, w, h, 10), inner = sd.box(6, 6, w - 6, h - 6, 6);
  r.shape(sd.subtract(outer, inner), lit(PLASTIC, 0, h, 1.4, 0.7));
  r.shape(sd.box(w / 2 - 8, -4, w / 2 + 8, 7, 2), lit(BRUSHED, -4, 7));
  return r;
}

/** The finder: a chrome compass ring, and the arrows and dots that ride it. */
function finderRing() {
  const r = new Raster(60, 60, [0, 0, 0, 0]);
  r.shape(sd.ring(30, 30, 25, 3), chrome(30, 30));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    r.shape(sd.segment(30 + Math.cos(a) * 19, 30 + Math.sin(a) * 19, 30 + Math.cos(a) * 23, 30 + Math.sin(a) * 23, k % 2 ? 0.7 : 1.3), hex("#d8dce0"));
  }
  r.shape(sd.circle(30, 30, 3), chrome(30, 30));
  return r;
}
const arrow = (colour) => new Raster(12, 6, [0, 0, 0, 0]).shape(sd.polygon([[0, 6], [6, 0], [12, 6]]), colour);
const dot = (colour) => new Raster(6, 6, [0, 0, 0, 0]).shape(sd.circle(3, 3, 2.8), colour);

/** The layout file. */
export function layoutText() {
  const g = (o, redraw) => [`${o.cx},${o.cy}`, String(o.r), "needle.bin", String(o.zero), o.perUnit.toFixed(5), redraw.join(",")];
  const lines = [
    "; Background image file", "ockpanel.raw", "ockpanl.raw", "ockpanr.raw", "ockpanb.raw",
    "; 3D Window coordinate and size", WINDOW.join(","),
  ];
  const [sc, sr, sn, sz, sd2, sf] = g(SPEEDO, [SPEEDO.cx - SPEEDO.r, SPEEDO.cy - SPEEDO.r, SPEEDO.r * 2, SPEEDO.r * 2]);
  const [tc, tr, tn, tz, td, tf] = g(TACHO, [TACHO.cx - TACHO.r, TACHO.cy - TACHO.r, TACHO.r * 2, TACHO.r * 2]);
  lines.push(
    "; Speedometer center", sc, "; Speedometer radius", sr, "; Speedometer needle model", sn,
    "; Speedometer zero angle", sz, "; Speedometer degrees per mph", sd2, "; Speedometer face redraw coordinate and size", sf,
    "; Tachometer center", tc, "; Tachometer radius", tr, "; Tachometer needle model", tn,
    "; Tachometer zero angle", tz, "; Tachometer degrees per rpm", td, "; Tachometer face redraw coordinate and size", tf,
    "; Steering wheel coordinate and size", [WHEEL.x, WHEEL.y, WHEEL.w, WHEEL.h].join(","),
    "; Erase window", [WHEEL.x, WHEEL.y, WHEEL.x + WHEEL.w, WHEEL.y + WHEEL.h].join(","),
    "; Steering wheel base filename", "OCKWHL",
    "; Number of mirrors", "1",
    "; Mirror Location, size", MIRROR.location.join(","),
    "; Angles", "0,0,32768", "; Translation", "0,0,0", "; Zoom", "49152",
    "; Bitmap position and size", MIRROR.bitmap.join(","),
    "; Bitmap name", "ockmirr.raw",
    "; Shifter name", "ockshf",
    "; Shifter position and size", [SHIFTER.x, SHIFTER.y, SHIFTER.w, SHIFTER.h].join(","),
    "; Shift light bitmap", "ocklight.raw",
    "; Shift light position and size", [LIGHT.x, LIGHT.y, LIGHT.w, LIGHT.h].join(","),
    "",
  );
  return lines.join("\r\n");
}

/** Every picture by stem. */
export function cockpitRasters() {
  const keys = ["C00", ...[5, 10, 15, 20, 25, 30, 35].flatMap((d) => [`L${String(d).padStart(2, "0")}`, `R${String(d).padStart(2, "0")}`])];
  return [
    ["OCKPANEL", frontPanel()], ["OCKPANL", sidePanel("left")], ["OCKPANR", sidePanel("right")], ["OCKPANB", sidePanel("back")],
    ...keys.map((k) => [`OCKWHL${k}`, wheel((k[0] === "L" ? -1 : 1) * Number(k.slice(1)))]),
    ...GEARS.map((g) => [`OCKSHF${g}`, shifter(g)]),
    ["OCKLIGHT", shiftLight()], ["OCKMIRR", mirrorFrame()],
    ["FI480", finderRing()], ["FI480GA", arrow(hex("#3fd16a"))], ["FI480RA", arrow(hex("#e53b2f"))],
    ["FI480GD", dot(hex("#3fd16a"))], ["FI480RD", dot(hex("#e53b2f"))],
  ];
}

/** The shared palette (index 0 the cutout) and the shade table over it. */
export function sharedPalette(rasters) {
  const histogram = new Map();
  for (const [, r] of rasters) sampleForPalette(histogram, r.rgba8(), 1 << 15);
  const colours = medianCutPalette(histogram, 255);
  const act = new Uint8Array(768);
  colours.forEach((c, i) => act.set(c, (i + 1) * 3));
  return act;
}

export function shadeTable(act) {
  const lte = new Uint8Array(32 * 256);
  for (let row = 0; row < 32; row++) {
    const k = (row + 1) / 16;
    for (let i = 0; i < 256; i++) {
      if (i === 0) { lte[row * 256] = 0; continue; }
      const c = [0, 1, 2].map((n) => Math.min(255, act[i * 3 + n] * k + (k > 1 ? (k - 1) * 255 * 0.5 : 0)));
      let best = 1, bestD = Infinity;
      for (let j = 1; j < 256; j++) {
        const d = (act[j * 3] - c[0]) ** 2 + (act[j * 3 + 1] - c[1]) ** 2 + (act[j * 3 + 2] - c[2]) ** 2;
        if (d < bestD) { bestD = d; best = j; }
      }
      lte[row * 256 + i] = best;
    }
  }
  return lte;
}

/** What the pack ships: the finder and the shade table only. The pack's cockpit is fila's 3D one, so it has no flat
    dashboard (no POWERBIG.480, no OCK* art); a retail COCKPIT.POD mounted above still brings its own. */
export function entries() {
  const rasters = cockpitRasters().filter(([stem]) => stem.startsWith("FI480"));
  const act = sharedPalette(rasters);
  const out = [];
  for (const [stem, r] of rasters) {
    // Every piece is a cutout: transparent texels are index 0.
    const rgba = r.rgba8();
    out.push({ name: `ART\\${stem}.RAW`, data: onPalette(rgba, r.width, r.height, act), source: "script:cockpit" });
    out.push({ name: `ART\\${stem}.ACT`, data: act, source: "script:cockpit" });
  }
  out.push({ name: "FOG\\VGA.LTE", data: shadeTable(act), source: "script:cockpit" });
  return out;
}
