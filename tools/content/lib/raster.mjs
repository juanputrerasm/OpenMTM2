/*
  A small RGBA canvas for the free pack's generators (tools/content/gen). No dependencies.

  Shapes are drawn from signed distance functions: `d(x, y)` is negative inside, in pixels, and coverage is
  `0.5 - d` clamped, which antialiases every edge by one pixel. Pixel (x, y) is sampled at its centre (x + 0.5,
  y + 0.5). Colours are [r, g, b, a] with every channel 0 to 1, straight (not premultiplied) alpha.
*/

export class Raster {
  constructor(width, height, fill = [0, 0, 0, 0]) {
    this.width = width;
    this.height = height;
    this.data = new Float32Array(width * height * 4);
    if (fill) this.fill(fill);
  }

  fill(c) {
    for (let i = 0; i < this.width * this.height; i++) this.data.set(c, i * 4);
    return this;
  }

  get(x, y) {
    const i = (y * this.width + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  set(x, y, c) {
    this.data.set(c, (y * this.width + x) * 4);
  }

  /** `c` over the pixel with extra coverage `k` (0 to 1). */
  blend(x, y, c, k = 1) {
    const i = (y * this.width + x) * 4, d = this.data;
    const a = Math.min(1, Math.max(0, c[3] * k));
    if (a <= 0) return;
    const da = d[i + 3], oa = a + da * (1 - a);
    for (let n = 0; n < 3; n++) d[i + n] = oa > 0 ? (c[n] * a + d[i + n] * da * (1 - a)) / oa : 0;
    d[i + 3] = oa;
  }

  /** `c` added (light), scaled by coverage: for additive effect art drawn on black. */
  add(x, y, c, k = 1) {
    const i = (y * this.width + x) * 4, d = this.data;
    for (let n = 0; n < 3; n++) d[i + n] = Math.min(1, d[i + n] + c[n] * k);
    d[i + 3] = Math.max(d[i + 3], Math.min(1, (c[3] ?? 1) * k));
  }

  /** Every pixel through `f(x, y, current) -> colour` (x and y at the pixel centre). */
  map(f) {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) this.set(x, y, f(x + 0.5, y + 0.5, this.get(x, y)));
    }
    return this;
  }

  /**
   * Fill a shape: `sd(x, y)` its signed distance in pixels; `color` a colour or `f(x, y) -> colour`. `bounds`
   * ([x0, y0, x1, y1]) limits the work. `mode` "over" or "add".
   */
  shape(sd, color, { bounds = null, mode = "over", soft = 1 } = {}) {
    const [x0, y0, x1, y1] = bounds ? bounds.map(Math.floor) : [0, 0, this.width, this.height];
    const pick = typeof color === "function" ? color : () => color;
    for (let y = Math.max(0, y0); y < Math.min(this.height, y1 + 1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(this.width, x1 + 1); x++) {
        const px = x + 0.5, py = y + 0.5;
        const k = Math.min(1, Math.max(0, 0.5 - sd(px, py) / soft));
        if (k <= 0) continue;
        if (mode === "add") this.add(x, y, pick(px, py), k);
        else this.blend(x, y, pick(px, py), k);
      }
    }
    return this;
  }

  /** Another raster drawn over this one at (dx, dy). */
  draw(other, dx = 0, dy = 0) {
    for (let y = 0; y < other.height; y++) {
      for (let x = 0; x < other.width; x++) {
        const tx = x + dx, ty = y + dy;
        if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) continue;
        this.blend(tx, ty, other.get(x, y));
      }
    }
    return this;
  }

  /** A box blur of `r` pixels, `passes` times (three is close to a gaussian). Wraps when `wrap`. */
  blur(r, { passes = 3, wrap = false } = {}) {
    const { width: w, height: h } = this;
    const tmp = new Float32Array(this.data.length);
    const run = (src, dst, horizontal) => {
      const n = horizontal ? w : h, lines = horizontal ? h : w;
      for (let line = 0; line < lines; line++) {
        for (let i = 0; i < n; i++) {
          const acc = [0, 0, 0, 0];
          let count = 0;
          for (let k = -r; k <= r; k++) {
            let j = i + k;
            if (wrap) j = (j + n) % n;
            else if (j < 0 || j >= n) continue;
            const at = (horizontal ? line * w + j : j * w + line) * 4;
            for (let c = 0; c < 4; c++) acc[c] += src[at + c];
            count++;
          }
          const to = (horizontal ? line * w + i : i * w + line) * 4;
          for (let c = 0; c < 4; c++) dst[to + c] = acc[c] / count;
        }
      }
    };
    for (let p = 0; p < passes; p++) {
      run(this.data, tmp, true);
      run(tmp, this.data, false);
    }
    return this;
  }

  /** 8-bit RGBA. */
  rgba8() {
    const out = new Uint8Array(this.data.length);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, this.data[i])) * 255);
    return out;
  }
}

// Signed distance functions, in pixels.
export const sd = {
  circle: (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r,
  ring: (cx, cy, r, half) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - half,
  ellipse: (cx, cy, rx, ry) => (x, y) => {
    // An approximation good to a pixel for the sizes used here.
    const k = Math.hypot((x - cx) / rx, (y - cy) / ry);
    return (k - 1) * Math.min(rx, ry);
  },
  box: (x0, y0, x1, y1, radius = 0) => (x, y) => {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 - radius, hy = (y1 - y0) / 2 - radius;
    const qx = Math.abs(x - cx) - hx, qy = Math.abs(y - cy) - hy;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  },
  segment: (ax, ay, bx, by, half) => (x, y) => {
    const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.min(1, Math.max(0, (px * dx + py * dy) / len2)) : 0;
    return Math.hypot(px - dx * t, py - dy * t) - half;
  },
  /** A convex or concave polygon, `[[x, y], ...]`. */
  polygon: (points) => (x, y) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[j], [bx, by] = points[i];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t));
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) * dx) / dy) inside = !inside;
    }
    return inside ? -d : d;
  },
  union: (...fs) => (x, y) => Math.min(...fs.map((f) => f(x, y))),
  subtract: (a, b) => (x, y) => Math.max(a(x, y), -b(x, y)),
  intersect: (...fs) => (x, y) => Math.max(...fs.map((f) => f(x, y))),
  /** `f` rotated by `angle` radians about (cx, cy). */
  rotate: (f, cx, cy, angle) => {
    const c = Math.cos(-angle), s = Math.sin(-angle);
    return (x, y) => f(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c);
  },
};

/** A seeded random generator (mulberry32), 0 to 1. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tileable value noise: `noise(x, y)` 0 to 1 with a period of `period` lattice cells, so a texture `period * scale`
 * pixels wide wraps. `fbm` adds octaves, each twice as fine and `gain` as strong.
 */
export function valueNoise(seed, period = 8) {
  const rnd = random(seed);
  const lattice = new Float32Array(period * period).map(() => rnd());
  const at = (i, j) => lattice[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = smooth(x - i), fy = smooth(y - j);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

export function fbm(seed, period = 8, octaves = 4, gain = 0.5) {
  const layers = Array.from({ length: octaves }, (_, k) => valueNoise(seed + k * 101, period << k));
  return (x, y) => {
    let sum = 0, amp = 1, norm = 0;
    for (let k = 0; k < octaves; k++) {
      sum += layers[k](x * (1 << k), y * (1 << k)) * amp;
      norm += amp;
      amp *= gain;
    }
    return sum / norm;
  };
}

export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** `#rrggbb` (and optional alpha) to a colour. */
export const hex = (s, a = 1) => [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255, a];
