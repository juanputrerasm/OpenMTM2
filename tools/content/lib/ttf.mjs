/*
  TrueType outlines to anti-aliased masks, for lettering on the free pack's art (truck names, cockpit and HUD text).
  Reads the `glyf` flavour only (the OFL fonts in content/fonts): cmap formats 4 and 12, simple and composite glyphs,
  quadratic curves flattened. No hinting, no kerning.

    const font = loadFont("content/fonts/RussoOne-Regular.ttf");
    const m = textMask(font, "MUDSLINGER", 60, { tracking: 2, skew: 0.2 });   // { width, height, alpha, baseline }
*/
import { readFileSync } from "node:fs";

export function loadFont(path) {
  const buf = readFileSync(path);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tables = {};
  const count = dv.getUint16(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    tables[String.fromCharCode(...buf.subarray(at, at + 4))] = dv.getUint32(at + 8);
  }
  for (const t of ["head", "maxp", "cmap", "hhea", "hmtx", "loca", "glyf"]) {
    if (tables[t] == null) throw new Error(`${path}: no ${t} table (only TrueType outlines are read)`);
  }
  const unitsPerEm = dv.getUint16(tables.head + 18);
  const longLoca = dv.getInt16(tables.head + 50) === 1;
  const numGlyphs = dv.getUint16(tables.maxp + 4);
  const ascender = dv.getInt16(tables.hhea + 4), descender = dv.getInt16(tables.hhea + 6);
  const numMetrics = dv.getUint16(tables.hhea + 34);
  const advance = (g) => dv.getUint16(tables.hmtx + 4 * Math.min(g, numMetrics - 1));
  const loca = (g) => longLoca ? dv.getUint32(tables.loca + g * 4) : dv.getUint16(tables.loca + g * 2) * 2;

  const cmap = new Map();
  const subtables = dv.getUint16(tables.cmap + 2);
  let best = null;
  for (let i = 0; i < subtables; i++) {
    const at = tables.cmap + 4 + i * 8;
    const platform = dv.getUint16(at), encoding = dv.getUint16(at + 2), offset = tables.cmap + dv.getUint32(at + 4);
    const format = dv.getUint16(offset);
    if ((platform === 3 || platform === 0) && (format === 4 || format === 12)) {
      if (!best || format === 12) best = { offset, format, encoding };
    }
  }
  if (!best) throw new Error(`${path}: no Unicode cmap`);
  if (best.format === 4) {
    const o = best.offset, segX2 = dv.getUint16(o + 6);
    const ends = o + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = dv.getUint16(ends + s * 2), start = dv.getUint16(starts + s * 2);
      const delta = dv.getInt16(deltas + s * 2), range = dv.getUint16(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g;
        if (range === 0) g = (c + delta) & 0xffff;
        else {
          const at = ranges + s * 2 + range + (c - start) * 2;
          g = dv.getUint16(at);
          if (g !== 0) g = (g + delta) & 0xffff;
        }
        if (g) cmap.set(c, g);
      }
    }
  } else {
    const o = best.offset, groups = dv.getUint32(o + 12);
    for (let i = 0; i < groups; i++) {
      const at = o + 16 + i * 12;
      const start = dv.getUint32(at), end = dv.getUint32(at + 4), first = dv.getUint32(at + 8);
      for (let c = start; c <= end; c++) cmap.set(c, first + c - start);
    }
  }

  /** Contours of glyph `g` as arrays of on/off-curve points `{x, y, on}`, in font units, y up. */
  function rawContours(g, depth = 0) {
    if (g >= numGlyphs || depth > 8) return [];
    const start = loca(g), end = loca(g + 1);
    if (end <= start) return [];
    const at = tables.glyf + start;
    const n = dv.getInt16(at);
    if (n >= 0) {
      const endPts = [];
      for (let i = 0; i < n; i++) endPts.push(dv.getUint16(at + 10 + i * 2));
      const points = n ? endPts[n - 1] + 1 : 0;
      let p = at + 10 + n * 2;
      p += 2 + dv.getUint16(p);
      const flags = [];
      while (flags.length < points) {
        const f = buf[p++];
        flags.push(f);
        if (f & 8) { const r = buf[p++]; for (let k = 0; k < r; k++) flags.push(f); }
      }
      const xs = [], ys = [];
      let v = 0;
      for (const f of flags) {
        if (f & 2) { const d = buf[p++]; v += f & 16 ? d : -d; } else if (!(f & 16)) { v += dv.getInt16(p); p += 2; }
        xs.push(v);
      }
      v = 0;
      for (const f of flags) {
        if (f & 4) { const d = buf[p++]; v += f & 32 ? d : -d; } else if (!(f & 32)) { v += dv.getInt16(p); p += 2; }
        ys.push(v);
      }
      const out = [];
      let s = 0;
      for (const e of endPts) {
        const c = [];
        for (let i = s; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) });
        out.push(c);
        s = e + 1;
      }
      return out;
    }
    // Composite.
    const out = [];
    let p = at + 10, more = true;
    while (more) {
      const flags = dv.getUint16(p), glyph = dv.getUint16(p + 2);
      p += 4;
      let dx, dy;
      if (flags & 1) { dx = dv.getInt16(p); dy = dv.getInt16(p + 2); p += 4; } else { dx = dv.getInt8(p); dy = dv.getInt8(p + 1); p += 2; }
      let a = 1, b = 0, c = 0, d = 1;
      const f2 = (q) => dv.getInt16(q) / 16384;
      if (flags & 8) { a = d = f2(p); p += 2; } else if (flags & 0x40) { a = f2(p); d = f2(p + 2); p += 4; } else if (flags & 0x80) { a = f2(p); b = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8; }
      for (const contour of rawContours(glyph, depth + 1)) {
        out.push(contour.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
      }
      more = !!(flags & 0x20);
    }
    return out;
  }

  /** A contour's polyline, quadratic segments flattened. */
  function flatten(contour) {
    if (!contour.length) return [];
    const pts = [];
    // Start on an on-curve point (or the midpoint of the first two off-curve points).
    let startIdx = contour.findIndex((q) => q.on);
    let start;
    if (startIdx < 0) { const a = contour[0], b = contour[1 % contour.length]; start = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true }; startIdx = 0; }
    else start = contour[startIdx];
    pts.push([start.x, start.y]);
    let prev = start, ctrl = null;
    const n = contour.length;
    for (let k = 1; k <= n; k++) {
      const q = contour[(startIdx + k) % n];
      if (q.on) {
        if (ctrl) quad(prev, ctrl, q); else pts.push([q.x, q.y]);
        prev = q; ctrl = null;
      } else if (ctrl) {
        const mid = { x: (ctrl.x + q.x) / 2, y: (ctrl.y + q.y) / 2 };
        quad(prev, ctrl, mid);
        prev = mid; ctrl = q;
      } else ctrl = q;
    }
    if (ctrl) quad(prev, ctrl, start);
    return pts;
    function quad(a, c, b) {
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        pts.push([u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y]);
      }
    }
  }

  const cache = new Map();
  return {
    unitsPerEm, ascender, descender,
    /** `{ contours: [[x, y], ...][], advance }` in font units, y up; null for a character the font lacks. */
    glyph(ch) {
      const code = ch.codePointAt(0);
      if (cache.has(code)) return cache.get(code);
      const g = cmap.get(code);
      const out = g == null ? null : { contours: rawContours(g).map(flatten), advance: advance(g) };
      cache.set(code, out);
      return out;
    },
  };
}

/**
 * Fill polygons (pixel coordinates, any winding, non-zero rule) into an alpha mask with exact horizontal coverage and
 * 5 sub-scanlines.
 */
export function fillPolygons(polys, width, height) {
  const alpha = new Float32Array(width * height);
  const SUB = 5;
  const edges = [];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
      if (y0 === y1) continue;
      edges.push(y0 < y1 ? { x0, y0, x1, y1, dir: 1 } : { x0: x1, y0: y1, x1: x0, y1: y0, dir: -1 });
    }
  }
  const row = new Float32Array(width + 2);
  for (let y = 0; y < height; y++) {
    row.fill(0);
    let any = false;
    for (let s = 0; s < SUB; s++) {
      const sy = y + (s + 0.5) / SUB;
      const xs = [];
      for (const e of edges) {
        if (sy < e.y0 || sy >= e.y1) continue;
        xs.push([e.x0 + ((sy - e.y0) / (e.y1 - e.y0)) * (e.x1 - e.x0), e.dir]);
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a[0] - b[0]);
      let wind = 0;
      for (let i = 0; i < xs.length - 1; i++) {
        wind += xs[i][1];
        if (wind === 0) continue;
        span(Math.max(0, xs[i][0]), Math.min(width, xs[i + 1][0]));
        any = true;
      }
    }
    if (!any) continue;
    for (let x = 0; x < width; x++) alpha[y * width + x] = Math.min(1, row[x] / SUB);
  }
  return alpha;

  function span(a, b) {
    if (b <= a) return;
    const ia = Math.floor(a), ib = Math.floor(b);
    if (ia === ib) { row[ia] += b - a; return; }
    row[ia] += ia + 1 - a;
    for (let x = ia + 1; x < ib; x++) row[x] += 1;
    if (ib < width) row[ib] += b - ib;
  }
}

/**
 * `text` set in `font` at `size` px (the em), as `{ width, height, alpha, baseline }`. `tracking` adds px between
 * letters, `skew` slants it (x += skew * height above the baseline), `pad` leaves room for outlines.
 */
export function textMask(font, text, size, { tracking = 0, skew = 0, pad = 4, squash = 1 } = {}) {
  const scale = size / font.unitsPerEm;
  const asc = font.ascender * scale, desc = -font.descender * scale;
  const glyphs = [];
  let pen = 0;
  for (const ch of text) {
    const g = font.glyph(ch) ?? font.glyph("?");
    if (!g) continue;
    glyphs.push({ g, at: pen });
    pen += g.advance * scale * squash + tracking;
  }
  pen -= tracking;
  const slant = Math.abs(skew) * asc;
  const width = Math.ceil(pen + slant + pad * 2), height = Math.ceil(asc + desc + pad * 2);
  const baseline = pad + asc;
  const polys = [];
  for (const { g, at } of glyphs) {
    for (const c of g.contours) {
      polys.push(c.map(([x, y]) => {
        const py = y * scale;
        return [pad + (skew < 0 ? slant : 0) + at + x * scale * squash + skew * py, baseline - py];
      }));
    }
  }
  return { width, height, alpha: fillPolygons(polys, width, height), baseline };
}

/** A mask grown by `r` px (a round dilation), for outlines and shadows. */
export function dilate(mask, width, height, r) {
  const out = new Float32Array(mask.length);
  const ri = Math.ceil(r);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let m = 0;
    for (let dy = -ri; dy <= ri && m < 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= height) continue;
      for (let dx = -ri; dx <= ri; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= width) continue;
        const d = Math.hypot(dx, dy);
        if (d > r + 0.5) continue;
        const v = mask[yy * width + xx] * Math.min(1, r + 0.5 - d);
        if (v > m) m = v;
      }
    }
    out[y * width + x] = m;
  }
  return out;
}
