/*
  Meshes for the free pack's models, written as MTM2 .BIN files with OpenPhotex `writeBin`.

  Coordinates are feet in the game frame: x right, y up, z forward. A face is `{ v: [i, ...], uv: [[u, v], ...], tex }`,
  a convex fan; `tex` names its texture (`FOO.RAW`), or null for a face with no texture. Faces are wound so that the
  cross product of their first three corners, as stored, points out of the solid: the way MTM2's own models face
  (measured on the stock blimp: 223 of its 262 faces). Primitives take an `inward` flag for rooms seen from inside.

  Vertex words are feet x 256 (src/worker/models.js: `(word >> 1) / 128`); texture coordinates are fractions of
  0xFF0000.
*/
import { writeBin } from "../../../src/vendor/openphotex/model/bin-write.js";
import { MRGL } from "../../../src/vendor/openphotex/model/bin.js";

const UV_ONE = 0xff0000;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Mesh {
  constructor() { this.verts = []; this.faces = []; }

  vertex(p) { this.verts.push(p.map(Number)); return this.verts.length - 1; }

  /**
   * A face over points `ps`, wound to face `outward` (a direction), or away from it with `inward`. `uv` per corner;
   * `tex` its texture.
   */
  face(ps, uv, tex, outward, { inward = false } = {}) {
    const n = cross(sub(ps[1], ps[0]), sub(ps[2], ps[0]));
    let order = ps.map((_, i) => i);
    if ((dot(n, outward) < 0) !== inward) order = order.reverse();
    this.faces.push({ v: order.map((i) => this.vertex(ps[i])), uv: uv ? order.map((i) => uv[i]) : null, tex });
    return this;
  }

  /** An axis-aligned box from `lo` to `hi`; `tex` one name or `{ top, bottom, side }`; each side maps its whole texture `repeat` times. */
  box(lo, hi, tex, { inward = false, skip = [] } = {}) {
    const t = (k) => (typeof tex === "string" || tex == null ? tex : tex[k] ?? tex.side);
    const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
    const sides = {
      top: [[[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]],
      bottom: [[[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], [0, -1, 0]],
      front: [[[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]], [0, 0, 1]],
      back: [[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]],
      left: [[[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]],
      right: [[[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]],
    };
    for (const [name, [ps, out]] of Object.entries(sides)) {
      if (skip.includes(name)) continue;
      this.face(ps, [[0, 1], [0, 0], [1, 0], [1, 1]], t(name === "top" || name === "bottom" ? name : "side"), out, { inward });
    }
    return this;
  }

  /**
   * A quad grid on a plane: `origin`, edge vectors `a` and `b`, split `na` x `nb`, each cell mapping the whole texture.
   * Faces `normal`.
   */
  grid(origin, a, b, na, nb, tex, normal, { inward = false } = {}) {
    const at = (i, j) => [0, 1, 2].map((k) => origin[k] + (a[k] * i) / na + (b[k] * j) / nb);
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      this.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], [[0, 1], [1, 1], [1, 0], [0, 0]], tex, normal, { inward });
    }
    return this;
  }

  /**
   * A body of revolution about the z axis (centre `c`): `profile` is `[[z, r], ...]` from back to front, radius scaled by
   * `sx`, `sy` across. `sides` around. Texture u runs around, v along.
   */
  lathe(c, profile, sides, tex, { sx = 1, sy = 1 } = {}) {
    const ring = (z, r, k) => {
      const a = (k / sides) * Math.PI * 2;
      return [c[0] + Math.cos(a) * r * sx, c[1] + Math.sin(a) * r * sy, c[2] + z];
    };
    const len = profile[profile.length - 1][0] - profile[0][0];
    for (let p = 0; p < profile.length - 1; p++) {
      const [z0, r0] = profile[p], [z1, r1] = profile[p + 1];
      for (let k = 0; k < sides; k++) {
        const ps = [ring(z0, r0, k), ring(z0, r0, k + 1), ring(z1, r1, k + 1), ring(z1, r1, k)];
        // Out of the body: from the axis through the face's middle, tipped by the profile's slope.
        const m = ring((z0 + z1) / 2, Math.max(r0, r1, 1e-3), k + 0.5);
        const radial = [m[0] - c[0], m[1] - c[1], 0];
        const out = [radial[0], radial[1], ((r0 - r1) / Math.max(1e-6, z1 - z0)) * Math.hypot(radial[0], radial[1])];
        const v0 = (z0 - profile[0][0]) / len, v1 = (z1 - profile[0][0]) / len;
        const pts = r0 < 1e-6 ? [ps[0], ps[2], ps[3]] : r1 < 1e-6 ? [ps[0], ps[1], ps[2]] : ps;
        const uv = r0 < 1e-6 ? [[k / sides, v0], [(k + 1) / sides, v1], [k / sides, v1]]
          : r1 < 1e-6 ? [[k / sides, v0], [(k + 1) / sides, v0], [(k + 1) / sides, v1]]
            : [[k / sides, v0], [(k + 1) / sides, v0], [(k + 1) / sides, v1], [k / sides, v1]];
        this.face(pts, uv, tex, out);
      }
    }
    return this;
  }

  /** A sphere (centre, radius), `rings` x `sides`, u around and v from top to bottom. */
  sphere(c, radius, rings, sides, tex, { sy = 1 } = {}) {
    const at = (i, k) => {
      const t = (i / rings) * Math.PI, a = (k / sides) * Math.PI * 2;
      return [c[0] + Math.sin(t) * Math.cos(a) * radius, c[1] + Math.cos(t) * radius * sy, c[2] + Math.sin(t) * Math.sin(a) * radius];
    };
    for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
      const ps = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
      const uv = [[k / sides, i / rings], [(k + 1) / sides, i / rings], [(k + 1) / sides, (i + 1) / rings], [k / sides, (i + 1) / rings]];
      const mid = at(i + 0.5, k + 0.5);
      const out = sub(mid, c);
      if (i === 0) this.face([ps[0], ps[2], ps[3]], [uv[0], uv[2], uv[3]], tex, out);
      else if (i === rings - 1) this.face([ps[0], ps[1], ps[2]], [uv[0], uv[1], uv[2]], tex, out);
      else this.face(ps, uv, tex, out);
    }
    return this;
  }

  /** A flat polygon (points in order), facing `normal`, texture mapped by `uvOf(point)`. */
  polygon(ps, tex, normal, uvOf = () => [0.5, 0.5], { inward = false } = {}) {
    return this.face(ps, ps.map(uvOf), tex, normal, { inward });
  }

  /**
   * A copy with every vertex through `f([x, y, z]) -> [x, y, z]`. `f` must keep handedness (a rotation, a move, a
   * positive scale) for the faces to keep facing out; a mirror (`mirror: true` for one) reverses them.
   */
  transform(f, { mirror = false } = {}) {
    const out = new Mesh();
    out.verts = this.verts.map((p) => f(p));
    out.faces = this.faces.map((face) => (mirror
      ? { ...face, v: [...face.v].reverse(), uv: face.uv ? [...face.uv].reverse() : null }
      : { ...face, v: [...face.v], uv: face.uv ? [...face.uv] : null }));
    return out;
  }

  /** Texture coordinates squeezed into the rectangle (u0, v0) to (u1, v1) of the texture. */
  remapUV(u0, v0, u1, v1) {
    for (const f of this.faces) if (f.uv) f.uv = f.uv.map(([u, v]) => [u0 + u * (u1 - u0), v0 + v * (v1 - v0)]);
    return this;
  }

  /** Every face's texture set to `tex`. */
  retexture(tex) {
    for (const f of this.faces) f.tex = tex;
    return this;
  }

  /** The other mesh's faces added, moved by `offset`. */
  add(other, offset = [0, 0, 0]) {
    for (const f of other.faces) {
      this.faces.push({ ...f, v: f.v.map((i) => this.vertex(other.verts[i].map((x, k) => x + offset[k]))) });
    }
    return this;
  }

  /** Every face drawn as a cutout (index 0 of its texture is transparent). */
  cutout() {
    for (const f of this.faces) f.op = MRGL.UZFACETTTMAP;
    return this;
  }

  /** The BIN bytes. Faces with a texture are mapped facets (MRGL_ZFACETTMAP) unless they say otherwise; faces without, plain facets. */
  toBin() {
    const vertices = new Int32Array(this.verts.length * 3);
    this.verts.forEach((p, i) => p.forEach((x, k) => { vertices[i * 3 + k] = Math.round(x * 256); }));
    const groups = new Map();
    for (const f of this.faces) {
      // A face may name its own facet opcode (`op`): a cutout face (MRGL_UZFACETTTMAP) for leaves and lettering.
      const opcode = f.op ?? (f.tex ? MRGL.ZFACETTMAP : MRGL.FACET);
      const key = `${f.tex ?? ""}|${opcode}`;
      if (!groups.has(key)) groups.set(key, { texture: f.tex ?? "", opcode, faces: [] });
      groups.get(key).faces.push({
        vertexIndices: f.v,
        u: f.uv?.map(([u]) => Math.round(Math.min(1, Math.max(0, u)) * UV_ONE)),
        v: f.uv?.map(([, v]) => Math.round(Math.min(1, Math.max(0, v)) * UV_ONE)),
      });
    }
    const { bytes, degenerateFaces } = writeBin({ vertices, groups: [...groups.values()] });
    if (degenerateFaces) throw new Error(`${degenerateFaces} faces have no area`);
    return bytes;
  }
}
