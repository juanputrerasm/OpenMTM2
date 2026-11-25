/*
  Repainting a community truck (docs/STANDALONE_ASSETS.md, "Free pack"): its trademarks (names, sponsors, makers'
  logos, mascots) are painted out and a new name is lettered on, keeping the author's body, shading and graphics.

    textureRgba(raw, act)                    the 8-bit pair as RGBA
    surfaceMap(model, texture, w, h)         where each texel of `texture` sits on the body: game-frame position and normal
    inpaint(img, mask)                       fill masked texels smoothly from their surroundings
    recolor(img, rules, mask)                change paint colours (hue turns, tints of greys and blacks)
    applyGraphic(img, surface, g, bounds)    paint flames, lightning or waves along the sides, or camo or steel all over
    applyDecal(img, surface, decal, font)    letter text onto the body's sides, in feet, through the model's mapping

  Images are `{ width, height, rgba }` with 8-bit RGBA. The game frame is the BIN's: x right, y up, z forward, feet
  (src/worker/models.js decodes into the scene frame, z mirrored; surfaceMap undoes that).
*/
import { textMask, dilate } from "./ttf.mjs";

export function textureRgba(raw, act) {
  const n = Math.round(Math.sqrt(raw.length));
  const rgba = new Uint8Array(raw.length * 4);
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i] * 3;
    rgba[i * 4] = act[c]; rgba[i * 4 + 1] = act[c + 1]; rgba[i * 4 + 2] = act[c + 2]; rgba[i * 4 + 3] = 255;
  }
  return { width: n, height: raw.length / n, rgba };
}

/**
 * For every texel of `texture` (at `ss` samples per texel each way), the game-frame position and face normal of the
 * body surface it is drawn on, from the decoded model's triangles. `hits` counts the faces over each sample: 0 where
 * nothing uses it, above 1 where faces share texels (mirrored mapping).
 */
export function surfaceMap(model, texture, width, height, ss = 3) {
  const W = width * ss, H = height * ss;
  const pos = new Float32Array(W * H * 3), nrm = new Float32Array(W * H * 3), hits = new Uint8Array(W * H);
  const name = texture.toUpperCase();
  for (const m of model.meshes) {
    if (m.textureName !== name) continue;
    const P = m.positions, N = m.normals, U = m.uvs;
    for (let t = 0; t < P.length / 9; t++) {
      const uv = [0, 1, 2].map((k) => [U[(t * 3 + k) * 2] * W, U[(t * 3 + k) * 2 + 1] * H]);
      const area = (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * (uv[1][1] - uv[0][1]);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(...uv.map((p) => p[0])))), x1 = Math.min(W - 1, Math.ceil(Math.max(...uv.map((p) => p[0]))));
      const y0 = Math.max(0, Math.floor(Math.min(...uv.map((p) => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...uv.map((p) => p[1]))));
      // The face normal, back in the game frame.
      const fn = [N[t * 9], N[t * 9 + 1], -N[t * 9 + 2]];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((uv[1][0] - px) * (uv[2][1] - py) - (uv[2][0] - px) * (uv[1][1] - py)) / area;
        const w1 = ((uv[2][0] - px) * (uv[0][1] - py) - (uv[0][0] - px) * (uv[2][1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const i = y * W + x;
        if (hits[i] < 255) hits[i]++;
        for (let d = 0; d < 3; d++) {
          const v = w0 * P[t * 9 + d] + w1 * P[t * 9 + 3 + d] + w2 * P[t * 9 + 6 + d];
          pos[i * 3 + d] = d === 2 ? -v : v;
          nrm[i * 3 + d] = fn[d];
        }
      }
    }
  }
  return { ss, W, H, width, height, pos, nrm, hits };
}

/** Where texel (x, y) of a surface map is on the body, or null. */
export function pointOf(surface, x, y) {
  const i = (Math.floor(y * surface.ss + surface.ss / 2)) * surface.W + Math.floor(x * surface.ss + surface.ss / 2);
  if (!surface.hits[i]) return null;
  return { pos: [...surface.pos.subarray(i * 3, i * 3 + 3)], normal: [...surface.nrm.subarray(i * 3, i * 3 + 3)] };
}

/** A mask (1 = repaint) from rectangles `[x0, y0, x1, y1]` (texels, ends exclusive) and polygons `[[x, y], ...]`. */
export function maskOf(width, height, shapes) {
  const mask = new Uint8Array(width * height);
  for (const s of shapes) {
    if (typeof s[0] === "number") {
      const [x0, y0, x1, y1] = s;
      for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) mask[y * width + x] = 1;
    } else {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (inside(s, x + 0.5, y + 0.5)) mask[y * width + x] = 1;
    }
  }
  return mask;
}

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/**
 * Masked texels filled from the unmasked ones around them: a coarse-to-fine membrane (each level starts from the
 * coarser one, then relaxes), so wide holes take the gradient of their border instead of a smear.
 */
export function inpaint(img, mask) {
  const { width: w, height: h, rgba } = img;
  const levels = [];
  let cw = w, ch = h;
  let col = Float32Array.from({ length: w * h * 3 }, (_, i) => rgba[Math.floor(i / 3) * 4 + (i % 3)]);
  let known = Float32Array.from(mask, (m) => (m ? 0 : 1));
  levels.push({ w, h, col, known });
  while (cw > 2 && ch > 2) {
    const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2);
    const ncol = new Float32Array(nw * nh * 3), nk = new Float32Array(nw * nh);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const k = known[y * cw + x];
      if (!k) continue;
      const j = (y >> 1) * nw + (x >> 1);
      nk[j] += k;
      for (let d = 0; d < 3; d++) ncol[j * 3 + d] += col[(y * cw + x) * 3 + d] * k;
    }
    for (let j = 0; j < nw * nh; j++) if (nk[j]) { for (let d = 0; d < 3; d++) ncol[j * 3 + d] /= nk[j]; nk[j] = Math.min(1, nk[j]); }
    levels.push({ w: nw, h: nh, col: ncol, known: nk });
    cw = nw; ch = nh; col = ncol; known = nk;
  }
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    if (l < levels.length - 1) {
      const C = levels[l + 1];
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        if (L.known[i] >= 1) continue;
        const j = (y >> 1) * C.w + (x >> 1);
        for (let d = 0; d < 3; d++) L.col[i * 3 + d] = C.col[j * 3 + d];
      }
    }
    for (let it = 0; it < 24; it++) {
      for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        if (L.known[i] >= 1) continue;
        let n = 0;
        const s = [0, 0, 0];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= L.w || yy >= L.h) continue;
          const j = yy * L.w + xx;
          for (let d = 0; d < 3; d++) s[d] += L.col[j * 3 + d];
          n++;
        }
        for (let d = 0; d < 3; d++) L.col[i * 3 + d] = s[d] / n;
      }
    }
  }
  const out = levels[0];
  for (let i = 0; i < w * h; i++) if (mask[i]) for (let d = 0; d < 3; d++) rgba[i * 4 + d] = Math.round(Math.max(0, Math.min(255, out.col[i * 3 + d])));
  return img;
}

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hh = 0;
  if (d) hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, max ? d / max : 0, max];
}

export function hsvToRgb(hh, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/**
 * Paint colours changed: each rule `{ hue: [from, to], minSat, maxSat, minValue, maxValue, turn, setHue, sat, setSat,
 * value, lift }` takes texels whose hue is in the range (degrees, wrapping), saturation and value within the limits,
 * turns or sets the hue, scales or sets saturation, scales value and adds `lift` (so greys and blacks can be tinted).
 * Only texels in `mask` (when given).
 */
export function recolor(img, rules, mask = null) {
  const { rgba } = img;
  for (let i = 0; i < rgba.length / 4; i++) {
    if (mask && !mask[i]) continue;
    const [hh, s, v] = rgbToHsv(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    for (const r of rules) {
      const [a, b] = r.hue ?? [0, 360];
      const inHue = a <= b ? hh >= a && hh <= b : hh >= a || hh <= b;
      if (!inHue || s < (r.minSat ?? 0.15) || s > (r.maxSat ?? 1) || v < (r.minValue ?? 0) || v > (r.maxValue ?? 1)) continue;
      const nh = r.setHue ?? (hh + (r.turn ?? 0) + 360) % 360;
      const ns = r.setSat ?? s * (r.sat ?? 1);
      const out = hsvToRgb(nh, Math.min(1, ns), Math.min(1, v * (r.value ?? 1) + (r.lift ?? 0)));
      rgba.set(out, i * 4);
      break;
    }
  }
  return img;
}

const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));

/**
 * Text lettered on the body's sides. `decal`: `{ text, height, at: [y, z], sides: [1, -1], fill, fill2, outline,
 * outlineWidth, shadow, shadowOffset: [dx, dy], skew, tracking, squash, minNormal }`: `height` is the em in feet,
 * `at` the centre on the side (feet, game frame), `fill2` a second colour the fill fades to at the bottom, widths and
 * offsets in feet. Texels whose face normal points sideways (|nx| at least `minNormal`) on a listed side take it.
 */
export function applyDecal(img, surface, decal, font) {
  const pxPerFt = 40;
  const em = decal.height * pxPerFt;
  const m = textMask(font, decal.text, em, { skew: decal.skew ?? 0, tracking: (decal.tracking ?? 0) * pxPerFt, squash: decal.squash ?? 1, pad: Math.ceil(((decal.outlineWidth ?? 0.12) + 0.3) * pxPerFt) });
  const outline = dilate(m.alpha, m.width, m.height, (decal.outlineWidth ?? 0.12) * pxPerFt);
  const [sx, sy] = (decal.shadowOffset ?? [0.08, 0.08]).map((v) => v * pxPerFt);
  const fill = hexRgb(decal.fill ?? "#ffffff"), fill2 = hexRgb(decal.fill2 ?? decal.fill ?? "#ffffff");
  const line = hexRgb(decal.outline ?? "#000000"), shadow = decal.shadow ? hexRgb(decal.shadow) : null;
  // The ink box's centre, so `at` centres the lettering (cap height, not the em box).
  let top = m.height, bottom = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.alpha[y * m.width + x] > 0.5) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const cx = m.width / 2, cy = (top + bottom) / 2;
  const sample = (a, x, y) => {
    if (x < 0 || y < 0 || x >= m.width - 1 || y >= m.height - 1) return 0;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * m.width + x0;
    return a[i] * (1 - fx) * (1 - fy) + a[i + 1] * fx * (1 - fy) + a[i + m.width] * (1 - fx) * fy + a[i + m.width + 1] * fx * fy;
  };
  const sides = decal.sides ?? [1, -1], minN = decal.minNormal ?? 0.4;
  const { ss, W, width, height, pos, nrm, hits } = surface;
  const { rgba } = img;
  for (let ty = 0; ty < height; ty++) for (let tx = 0; tx < width; tx++) {
    let fa = 0, oa = 0, sa = 0, n = 0;
    const acc = [0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (ty * ss + j) * W + tx * ss + i;
      if (hits[k] !== 1) continue;
      const nx = nrm[k * 3];
      const side = Math.sign(nx);
      if (Math.abs(nx) < minN || !sides.includes(side)) continue;
      const y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      // Read front to back on the right side's view... the text runs toward the front on both sides, as painted
      // lettering does: seen from the right the front is on the viewer's right.
      const u = cx + (z - decal.at[1]) * pxPerFt * side * (decal.flip ? -1 : 1);
      const v = cy - (y - decal.at[0]) * pxPerFt;
      const a = sample(m.alpha, u, v), o = sample(outline, u, v), s = shadow ? sample(outline, u - sx * side, v - sy) : 0;
      const t = Math.max(0, Math.min(1, (v - top) / Math.max(1, bottom - top)));
      for (let d = 0; d < 3; d++) acc[d] += fill[d] * (1 - t) + fill2[d] * t;
      fa += a; oa += o; sa += s; n++;
    }
    if (!n) continue;
    fa /= ss * ss; oa /= ss * ss; sa /= ss * ss;
    if (fa + oa + sa === 0) continue;
    const p = (ty * width + tx) * 4;
    const blend = (c, a) => { for (let d = 0; d < 3; d++) rgba[p + d] = Math.round(rgba[p + d] * (1 - a) + c[d] * a); };
    if (shadow) blend(shadow, sa * 0.85);
    blend(line, oa);
    blend(acc.map((c) => c / n), fa);
  }
  return img;
}

// A small seeded generator, so a graphic is the same on every build.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mixRgb = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
function ramp(colours, t) {
  const c = colours.map(hexRgb), x = Math.max(0, Math.min(1, t)) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(x));
  return mixRgb(c[i], c[i + 1], x - i);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t];
}

/**
 * The flame tongues of `g` as a shape on the side: for a point `s` feet back from the front and `y` feet up, its
 * signed distance to the flames' edge (feet, negative inside) and where along the flames it is (0 front, 1 tips).
 */
function flameShape(g, b) {
  const rnd = rng(g.seed ?? 1);
  const L = b.z1 - b.z0, Hh = b.y1 - b.y0;
  const [h0, h1] = (g.band ?? [0.2, 0.7]).map((f) => b.y0 + f * Hh);
  const n = g.tongues ?? 6, start = (g.from ?? 0.03) * L, len = (g.length ?? 0.7) * L, gap = (h1 - h0) / n;
  const tongues = Array.from({ length: n }, (_, k) => ({
    y: h0 + (k + 0.5) * gap, len: len * (0.55 + 0.45 * rnd()), phase: rnd() * 6.28, amp: gap * (0.5 + 0.5 * rnd()), rise: (g.rise ?? 0.25) * gap * (k - n / 2),
  }));
  return (s, y) => {
    let best = Infinity, along = 0;
    for (const t of tongues) {
      const p = (s - start) / t.len;
      if (p < 0 || p > 1) continue;
      const yc = t.y + Math.sin(p * Math.PI * 1.7 + t.phase) * t.amp * p + t.rise * p;
      const w = gap * (g.width ?? 1) * (1 - p) ** 0.75 * Math.min(1, Math.sqrt((p + 0.03) / 0.1));
      const d = Math.abs(y - yc) - w;
      if (d < best) { best = d; along = (s - start) / len; }
    }
    return [best, along];
  };
}

/**
 * Breaking waves along the side: `layers` rows of crests (`length` of a wave as a fraction of the side), each crest
 * rising slowly and falling steeply toward the front, as a wave curls; filled below the crest. Returns the signed
 * distance to the nearest crest line (feet, negative inside) and how deep under it the point is (0 at the crest).
 */
function waveShape(g, b) {
  const L = b.z1 - b.z0, Hh = b.y1 - b.y0;
  const [h0, h1] = (g.band ?? [0.05, 0.6]).map((f) => b.y0 + f * Hh);
  const layers = g.layers ?? 2, len = (g.length ?? 0.28) * L;
  return (s, y) => {
    let best = Infinity, depth = 0;
    for (let k = 0; k < layers; k++) {
      // The back row higher and offset, the front row lower.
      const top = h1 - (k * (h1 - h0)) / (layers + 0.5), amp = (h1 - h0) * 0.45;
      const p = (((s / len + k * 0.37) % 1) + 1) % 1;
      // Rises over 80% of the wave, falls over the last 20%.
      const crest = p < 0.8 ? (p / 0.8) ** 1.6 : 1 - ((p - 0.8) / 0.2) ** 0.6;
      const yc = top - amp * (1 - crest);
      const d = y - yc;
      if (d < best) { best = d; depth = Math.max(0, -d) / amp; }
    }
    return [y < h0 - 0.05 ? Math.max(best, h0 - y) : best, depth];
  };
}

/** Lightning bolts of `g`: jagged lines across the side, each with a branch. */
function boltShape(g, b) {
  const rnd = rng(g.seed ?? 1);
  const L = b.z1 - b.z0, Hh = b.y1 - b.y0;
  const [h0, h1] = (g.band ?? [0.2, 0.85]).map((f) => b.y0 + f * Hh);
  const bolts = [];
  for (const [f, lean] of g.bolts ?? [[0.3, 0.12], [0.65, -0.1]]) {
    const pts = [[f * L, h1]], steps = 8;
    for (let k = 1; k <= steps; k++) {
      const q = (k + (k < steps ? 0.3 * (rnd() - 0.5) : 0)) / steps;
      pts.push([f * L + lean * L * q + (k < steps ? (k % 2 ? 1 : -1) * (0.025 + 0.04 * rnd()) * L : 0), h1 + (h0 - h1) * q]);
    }
    bolts.push(pts);
    const at = 2 + Math.floor(rnd() * 2), from = pts[at], dir = lean >= 0 ? -1 : 1;
    bolts.push([from, [from[0] + dir * 0.1 * L, from[1] - 0.18 * Hh], [from[0] + dir * 0.06 * L, from[1] - 0.32 * Hh]]);
  }
  const width = (g.width ?? 0.22);
  return (s, y) => {
    let best = Infinity;
    for (const [bi, pts] of bolts.entries()) {
      const main = bi % 2 === 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const [d, t] = segDist(s, y, ...pts[k], ...pts[k + 1]);
        const q = (k + t) / (pts.length - 1), w = width * (main ? 1 - 0.75 * q : 0.55 * (1 - 0.8 * q));
        best = Math.min(best, d - w);
      }
    }
    return [best, 0];
  };
}

/** Smooth 3D value noise, 0..1, seeded: a lattice of hashed values blended with a smoothstep. */
function noise3(seed) {
  const h = (x, y, z) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = sm(x - xi), fy = sm(y - yi), fz = sm(z - zi);
    const lerp = (a, b, t) => a + (b - a) * t;
    const plane = (k) => lerp(lerp(h(xi, yi, zi + k), h(xi + 1, yi, zi + k), fx), lerp(h(xi, yi + 1, zi + k), h(xi + 1, yi + 1, zi + k), fx), fy);
    return lerp(plane(0), plane(1), fz);
  };
}

/** Whether a colour passes `where` (recolor-style rules: hue, minSat, maxSat, minValue, maxValue; any rule). */
function matches(where, r, g, b) {
  if (!where) return true;
  const [hh, s, v] = rgbToHsv(r, g, b);
  return where.some((w) => {
    const [a, c] = w.hue ?? [0, 360];
    const inHue = a <= c ? hh >= a && hh <= c : hh >= a || hh <= c;
    return inHue && s >= (w.minSat ?? 0) && s <= (w.maxSat ?? 1) && v >= (w.minValue ?? 0) && v <= (w.maxValue ?? 1);
  });
}

/**
 * A paint pattern over the whole body, read from where each texel is on it (feet, game frame), so it runs on across
 * the texture's seams: "camo" (blobs of `colours`, `scale` feet across, from two noises) or "steel" (brushed metal
 * in `colours[0]`, streaks along the body, plate seams every `plate` feet with rivets). Only texels whose colour
 * passes `where` take it (the paint, not the glass, lamps or trim); `shade` keeps that much of the texel's own light
 * and shade (0: none).
 */
function patternColour(g) {
  if (g.type === "camo") {
    const n1 = noise3(g.seed ?? 1), n2 = noise3((g.seed ?? 1) + 7), sc = 1 / (g.scale ?? 2.5);
    const cols = (g.colours ?? ["#4b5320", "#6b6b3a", "#2e331c", "#8a7f5a"]).map(hexRgb);
    return (x, y, z) => {
      const a = n1(x * sc, y * sc, z * sc) * 0.7 + n1(x * sc * 2.3, y * sc * 2.3, z * sc * 2.3) * 0.3;
      const b = n2(x * sc * 1.3, y * sc * 1.3, z * sc * 1.3) * 0.7 + n2(x * sc * 3, y * sc * 3, z * sc * 3) * 0.3;
      const k = a < 0.42 ? 0 : a < 0.58 ? (b < 0.5 ? 1 : 3) : 2;
      return cols[k % cols.length];
    };
  }
  if (g.type === "steel") {
    const base = hexRgb(g.colours?.[0] ?? "#9aa1a8"), plate = g.plate ?? 3, streak = noise3(g.seed ?? 1);
    return (x, y, z) => {
      // Brushed: fine streaks along z, a slow sheen across the panels.
      const s = (streak(x * 6, y * 40, z * 0.6) - 0.5) * 34 + (streak(x * 0.3, y * 0.5, z * 0.3) - 0.5) * 40;
      let c = base.map((v) => v + s);
      // Seams between plates, and a rivet near each corner.
      const u = ((z / plate) % 1 + 1) % 1, w = ((y / (plate * 0.6)) % 1 + 1) % 1;
      const seam = Math.min(u, 1 - u) * plate < 0.035 || Math.min(w, 1 - w) * plate * 0.6 < 0.035;
      const ru = Math.min(u, 1 - u) * plate, rw = Math.min(w, 1 - w) * plate * 0.6;
      const rivet = Math.hypot(ru - 0.14, rw - 0.14) < 0.045;
      if (seam) c = c.map((v) => v * 0.45);
      else if (rivet) c = c.map((v) => v * 1.25 + 10);
      return c;
    };
  }
  if (g.type === "rust") {
    // Weathered primer over riveted plates (Iron Verdict): a beige-grey base, rust patches, dark seams wavering a
    // little, round rivets along every seam with a highlight, and rust streaks running down from each rivet and seam.
    const n = noise3(g.seed ?? 1), m = noise3((g.seed ?? 1) + 3), f = noise3((g.seed ?? 1) + 9);
    const [prime, prime2, rust, rustDark, seamC, rivetC] = (g.colours ?? ["#c2b39b", "#a99a82", "#b0602c", "#6e3518", "#4a2c1a", "#3a2a20"]).map(hexRgb);
    const pz = g.plate ?? 2.6, py = g.plateHeight ?? 1.5, gap = g.rivetGap ?? 0.5, len = g.streak ?? 1.1, amount = g.rust ?? 0.45;
    return (x, y, z) => {
      const wz = z + (n(y * 0.6, x * 0.6, 3) - 0.5) * 0.5, wy = y + (n(z * 0.4, x * 0.4, 7) - 0.5) * 0.35;
      let c = mixRgb(prime, prime2, n(x * 1.4, y * 1.4, z * 1.4));
      // Rust patches, soft-edged, more at the bottom.
      const patch = m(x * 0.7, y * 0.9, z * 0.7) * 0.75 + m(x * 3, y * 3, z * 3) * 0.25 + (1 - Math.min(1, y / 4)) * 0.12;
      const pr = Math.max(0, Math.min(1, (patch - (1 - amount)) / 0.12));
      c = mixRgb(c, mixRgb(rust, rustDark, f(x * 4, y * 4, z * 4)), pr * 0.85);
      // Streaks: below each rivet of the horizontal seam above, and down each vertical seam's rivets.
      const above = Math.ceil(wy / py) * py, dy = above - wy;
      const col = Math.round(wz / gap) * gap, dz = Math.abs(wz - col);
      const vz = Math.round(wz / pz) * pz, dv = Math.abs(wz - vz), dyv = ((-wy % gap) + gap) % gap;
      const drip = (d, w, down) => (d < w && down < len ? (1 - down / len) ** 1.2 * (1 - d / w) * (0.5 + 0.9 * f(z * 9, y * 1.5, x * 9)) : 0);
      const st = Math.min(1, Math.max(drip(dz, 0.11, dy), drip(dv, 0.12, dyv)));
      c = mixRgb(c, rust, st * 0.75);
      // Seams and rivets.
      const sy = Math.abs(wy - Math.round(wy / py) * py), seam = sy < 0.03 || dv < 0.03;
      const rr = g.rivet ?? 0.1;
      const rivet = Math.hypot(sy, dz) < rr || Math.hypot(dv, Math.min(dyv, gap - dyv)) < rr;
      if (rivet) {
        const r = Math.min(Math.hypot(sy, dz), Math.hypot(dv, Math.min(dyv, gap - dyv))) / rr;
        c = mixRgb(rivetC, [240, 226, 205], Math.max(0, 0.55 - r) * 0.9);
      } else if (seam) c = mixRgb(c, seamC, 0.85);
      return c;
    };
  }
  if (g.type === "ice") {
    // Frozen-water airbrush (Cold Sweat): deep navy, lighter blue swells, and bright cyan to white veins where a
    // ridged noise folds, as light through ice.
    const n = noise3(g.seed ?? 1), m = noise3((g.seed ?? 1) + 5);
    const [deep, mid, vein, glint] = (g.colours ?? ["#071c4a", "#1a5fc4", "#5fd2ff", "#f2fbff"]).map(hexRgb);
    const sc = 1 / (g.scale ?? 2.2);
    return (x, y, z) => {
      const warp = m(x * sc, y * sc, z * sc) * 2;
      const r = 1 - Math.abs(2 * n(x * sc * 1.6 + warp, y * sc * 1.6, z * sc * 1.6 + warp) - 1);
      const r2 = 1 - Math.abs(2 * n(x * sc * 4 + warp, y * sc * 4 + 3, z * sc * 4) - 1);
      let c = mixRgb(deep, mid, Math.max(0, Math.min(1, (m(x * sc * 0.6, y * sc * 0.6, z * sc * 0.6) - 0.35) * 2)));
      c = mixRgb(c, vein, Math.max(0, (r - 0.72) / 0.28) ** 1.4 * 0.9);
      c = mixRgb(c, glint, Math.max(0, (r - 0.93) / 0.07) * 0.8 + Math.max(0, (r2 - 0.95) / 0.05) * 0.35);
      return c;
    };
  }
  return null;
}

/**
 * Patterns that need the texel's facing and the body's extent (bounds, feet, game frame): "stripes" (bands wrapping
 * from the hood down the sides, a black nose and rockers: Sundowner) and "splatter" (a solid front breaking into
 * splats and drops toward the back: Night Shift). `s` is feet back from the front, `ny` the face normal's up part.
 */
function placedColour(g, b) {
  const L = b.z1 - b.z0, Hh = b.y1 - b.y0;
  if (g.type === "stripes") {
    const bands = (g.bands ?? ["#ffd21a", "#ffa012", "#f06010", "#d8281a"]).map(hexRgb), base = hexRgb(g.base ?? "#c81e12");
    const dark = hexRgb(g.dark ?? "#141414"), bw = g.bandWidth ?? 0.06, at = g.at ?? 0.62, hoodAt = g.hoodAt ?? 0.1;
    const nose = g.nose ?? 0.07, rocker = g.rocker ?? 0.3;
    return (x, y, z, s, ny) => {
      const sf = s / L, yf = (y - b.y0) / Hh;
      const top = ny > 0.55;
      if (sf < nose) return dark;
      if (!top && yf < rocker) return dark;
      // On the hood the bands run across it, back from `hoodAt`; on the sides along it, down from `at`.
      const t = top ? (sf - hoodAt) / bw : (at - yf) / bw;
      if (top && sf > hoodAt + bands.length * bw + 0.2) return base;
      if (t >= 0 && t < bands.length) return bands[Math.floor(t)];
      if (top && sf < hoodAt) return dark;
      return base;
    };
  }
  if (g.type === "splatter") {
    const n = noise3(g.seed ?? 1), m = noise3((g.seed ?? 1) + 4), d = noise3((g.seed ?? 1) + 8);
    const [red, dark] = (g.colours ?? ["#c4121a", "#7e0a10"]).map(hexRgb), solid = g.solid ?? 0.22, reach = g.reach ?? 0.75;
    return (x, y, z, s) => {
      const sf = s / L;
      const edge = solid + (n(y * 0.9, x * 0.9, z * 0.2) - 0.5) * 0.18;
      const shade = mixRgb(red, dark, d(x * 3, y * 3, z * 3) * 0.6);
      if (sf < edge) return shade;
      // Splats: blobs thinning out with distance, then fine drops, streaked back along the body.
      const fade = Math.max(0, 1 - (sf - edge) / reach);
      const blob = m(x * 1.6, y * 2.2, z * 0.7) * 0.6 + m(x * 5, y * 6, z * 2.4) * 0.4;
      if (blob > 1 - 0.5 * fade ** 1.1) return shade;
      const drop = d(x * 14, y * 14, z * 9);
      if (drop > 1 - 0.12 * fade) return shade;
      return null;
    };
  }
  return null;
}

/**
 * A painted graphic along both sides of the body: `g.type` "flames\" (`band`, `from`, `length`, `tongues`, `width`,
 * `rise`, `colours` front to tips, `outline`) or "bolts" (`band`, `bolts: [[at, lean]]`, `width`, `colours`,
 * `outline`, `glow`). Fractions are of the body's side, `bounds` `{ z0, z1, y0, y1 }` in feet (game frame).
 */
export function applyGraphic(img, surface, g, bounds) {
  if (["camo", "steel", "rust", "ice", "stripes", "splatter"].includes(g.type)) return applyPattern(img, surface, g, bounds);
  const shape = g.type === "bolts" ? boltShape(g, bounds) : g.type === "waves" ? waveShape(g, bounds) : flameShape(g, bounds);
  const ow = g.outlineWidth ?? 0.07, line = hexRgb(g.outline ?? "#000000"), glow = g.glow ? hexRgb(g.glow) : null, glowW = g.glowWidth ?? 0.35;
  const colours = g.colours ?? ["#fff6a0", "#ffb21a", "#e0300c"];
  const minN = g.minNormal ?? 0.4;
  const { ss, W, width, height, pos, nrm, hits } = surface;
  const { rgba } = img;
  for (let ty = 0; ty < height; ty++) for (let tx = 0; tx < width; tx++) {
    let fa = 0, oa = 0, ga = 0, n = 0;
    const acc = [0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (ty * ss + j) * W + tx * ss + i;
      // Texels two faces share (both sides mapped alike, or a face laid over another) take it too: the graphic is the
      // same on both sides, measured from the front.
      if (!hits[k] || Math.abs(nrm[k * 3]) < minN) continue;
      n++;
      const [d, along] = shape(bounds.z1 - pos[k * 3 + 2], pos[k * 3 + 1]);
      if (d < 0) {
        fa++;
        const c = g.type === "bolts" ? ramp(colours, Math.min(1, -d / 0.08)) : g.type === "waves" ? ramp(colours, Math.min(1, along * 1.4)) : ramp(colours, along);
        for (let e = 0; e < 3; e++) acc[e] += c[e];
      } else if (d < ow) oa++;
      else if (glow && d < ow + glowW) ga += (1 - (d - ow) / glowW) ** 2;
    }
    if (!n || fa + oa + ga === 0) continue;
    const p = (ty * width + tx) * 4, all = ss * ss;
    const blend = (c, a) => { for (let e = 0; e < 3; e++) rgba[p + e] = Math.round(rgba[p + e] * (1 - a) + c[e] * a); };
    if (glow) blend(glow, (ga / all) * 0.7);
    blend(line, oa / all);
    if (fa) blend(acc.map((c) => c / fa), fa / all);
  }
  return img;
}

/**
 * A pattern (patternColour, or placedColour with the body's `bounds`) over every texel of the body whose colour passes
 * `g.where`; a placed pattern that gives no colour (null) leaves the texel as it is.
 */
function applyPattern(img, surface, g, bounds) {
  const placed = placedColour(g, bounds), plain = placed ? null : patternColour(g);
  const { ss, W, width, height, pos, nrm, hits } = surface;
  const paint = (k) => (placed ? placed(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], bounds.z1 - pos[k * 3 + 2], nrm[k * 3 + 1]) : plain(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
  const { rgba } = img;
  const shade = g.shade ?? 0;
  for (let ty = 0; ty < height; ty++) for (let tx = 0; tx < width; tx++) {
    const p = (ty * width + tx) * 4;
    if (!matches(g.where, rgba[p], rgba[p + 1], rgba[p + 2])) continue;
    const acc = [0, 0, 0];
    let n = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const k = (ty * ss + j) * W + tx * ss + i;
      if (!hits[k]) continue;
      const c = paint(k);
      if (!c) continue;
      for (let e = 0; e < 3; e++) acc[e] += c[e];
      n++;
    }
    if (!n) continue;
    const light = 1 - shade + shade * (rgbToHsv(rgba[p], rgba[p + 1], rgba[p + 2])[2] / 0.85);
    const a = n / (ss * ss);
    for (let e = 0; e < 3; e++) rgba[p + e] = Math.max(0, Math.min(255, Math.round(rgba[p + e] * (1 - a) + (acc[e] / n) * light * a)));
  }
  return img;
}

/** An image shrunk to `size` square by box filtering (the trucks' 64-texel LOD textures). */
export function shrink(img, size) {
  const { width: w, height: h, rgba } = img;
  const out = new Uint8Array(size * size * 4);
  const fx = w / size, fy = h / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = [0, 0, 0, 0];
    let n = 0;
    for (let j = Math.floor(y * fy); j < Math.floor((y + 1) * fy); j++) for (let i = Math.floor(x * fx); i < Math.floor((x + 1) * fx); i++) {
      for (let d = 0; d < 4; d++) s[d] += rgba[(j * w + i) * 4 + d];
      n++;
    }
    for (let d = 0; d < 4; d++) out[(y * size + x) * 4 + d] = Math.round(s[d] / n);
  }
  return { width: size, height: size, rgba: out };
}

/** A box blur of radius `r` (separable, run twice: near Gaussian), RGB only. */
export function blur(img, r) {
  const { width: w, height: h } = img;
  let src = Float32Array.from(img.rgba);
  const pass = (from, horizontal) => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = [0, 0, 0];
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = horizontal ? (x + k + w) % w : x, yy = horizontal ? y : (y + k + h) % h;
        const o = (yy * w + xx) * 4;
        s[0] += from[o]; s[1] += from[o + 1]; s[2] += from[o + 2]; n++;
      }
      const o = (y * w + x) * 4;
      out[o] = s[0] / n; out[o + 1] = s[1] / n; out[o + 2] = s[2] / n; out[o + 3] = from[o + 3];
    }
    return out;
  };
  for (let i = 0; i < 2; i++) src = pass(pass(src, true), false);
  return src;
}

/**
 * Third-party photographic detail replaced (a "re-skin"): the texture keeps its own broad colours and layout (a blur
 * of radius `radius`) and takes its fine detail from `photo` (a CC0 image the same size) instead, scaled by `gain`.
 * Texels keyed out (palette black in cutout art, `keyed`) stay black, so the cutout's outline is the author's.
 */
export function reskin(img, photo, { radius = 4, gain = 1, keyed = false } = {}) {
  const base = blur(img, radius), pb = blur(photo, radius);
  const { rgba } = img;
  for (let i = 0; i < rgba.length; i += 4) {
    if (keyed && rgba[i] === 0 && rgba[i + 1] === 0 && rgba[i + 2] === 0) continue;
    for (let d = 0; d < 3; d++) {
      const v = base[i + d] + (photo.rgba[i + d] - pb[i + d]) * gain;
      rgba[i + d] = Math.max(keyed ? 1 : 0, Math.min(255, Math.round(v)));
    }
  }
  return img;
}
