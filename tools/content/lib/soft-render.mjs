/*
  A small software renderer for the free pack's pictures (loading screens, menu art): decoded models
  (src/worker/models.js, scene frame) drawn in perspective with a z-buffer, textures sampled bilinearly, a sun and sky
  light, supersampled. Not a game renderer: it draws a still.

    renderParts(parts, { width, height, eye, target, fov, sun, ss })  ->  { width, height, rgba }  (alpha 0 where empty)

  A part is `{ model, textures: { NAME: { width, height, rgba } }, offset: [x, y, z] }`.
*/

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function sample(t, u, v) {
  const x = (((u * t.width - 0.5) % t.width) + t.width) % t.width, y = Math.min(t.height - 1, Math.max(0, v * t.height - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = (x0 + 1) % t.width, y1 = Math.min(t.height - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const at = (xx, yy, k) => t.rgba[(yy * t.width + xx) * 4 + k];
  return [0, 1, 2, 3].map((k) => at(x0, y0, k) * (1 - fx) * (1 - fy) + at(x1, y0, k) * fx * (1 - fy) + at(x0, y1, k) * (1 - fx) * fy + at(x1, y1, k) * fx * fy);
}

export function renderParts(parts, { width = 640, height = 480, eye = [20, 10, 30], target = [0, 0, 0], fov = 40, sun = [-0.4, 0.8, 0.5], ss = 2, ambient = 0.45 } = {}) {
  const W = width * ss, H = height * ss;
  const color = new Float32Array(W * H * 4), depth = new Float32Array(W * H).fill(Infinity);
  const f = norm(sub(target, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const focal = (H / 2) / Math.tan((fov * Math.PI) / 360);
  const L = norm(sun);
  const project = (p) => {
    const d = sub(p, eye), z = dot(d, f);
    return [W / 2 + (dot(d, r) * focal) / z, H / 2 - (dot(d, u) * focal) / z, z];
  };
  for (const { model, textures = {}, offset = [0, 0, 0] } of parts) {
    if (!model) continue;
    for (const m of model.meshes) {
      const tex = textures[m.textureName];
      const P = m.positions, UV = m.uvs, N = m.normals;
      for (let t = 0; t < P.length / 9; t++) {
        const w = [0, 1, 2].map((k) => [P[t * 9 + k * 3] + offset[0], P[t * 9 + k * 3 + 1] + offset[1], P[t * 9 + k * 3 + 2] + offset[2]]);
        const s = w.map(project);
        if (s.some((p) => p[2] < 0.1)) continue;
        const area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (s[1][1] - s[0][1]);
        if (!area) continue;
        const n = N ? norm([N[t * 9], N[t * 9 + 1], N[t * 9 + 2]]) : norm(cross(sub(w[1], w[0]), sub(w[2], w[0])));
        // Two-sided: light the side facing the eye.
        const toEye = sub(eye, w[0]), facing = dot(n, toEye) >= 0 ? n : n.map((v) => -v);
        const light = ambient + (1 - ambient) * Math.max(0, dot(facing, L));
        const x0 = Math.max(0, Math.floor(Math.min(s[0][0], s[1][0], s[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0])));
        const y0 = Math.max(0, Math.floor(Math.min(s[0][1], s[1][1], s[2][1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5;
          const b0 = ((s[1][0] - px) * (s[2][1] - py) - (s[2][0] - px) * (s[1][1] - py)) / area;
          const b1 = ((s[2][0] - px) * (s[0][1] - py) - (s[0][0] - px) * (s[2][1] - py)) / area;
          const b2 = 1 - b0 - b1;
          if (b0 < 0 || b1 < 0 || b2 < 0) continue;
          // Perspective-correct weights.
          const q0 = b0 / s[0][2], q1 = b1 / s[1][2], q2 = b2 / s[2][2], qs = q0 + q1 + q2;
          const z = 1 / qs;
          const i = y * W + x;
          if (z >= depth[i]) continue;
          let c = [150, 150, 150, 255];
          if (tex && UV) {
            const uu = (q0 * UV[t * 6] + q1 * UV[t * 6 + 2] + q2 * UV[t * 6 + 4]) / qs;
            const vv = (q0 * UV[t * 6 + 1] + q1 * UV[t * 6 + 3] + q2 * UV[t * 6 + 5]) / qs;
            c = sample(tex, uu, vv);
            // A cutout texel (the colour key) is not drawn.
            if (m.cutout && c[0] + c[1] + c[2] < 6) continue;
          } else if (m.color != null) {
            c = [(m.color >> 16) & 255, (m.color >> 8) & 255, m.color & 255, 255];
          }
          depth[i] = z;
          color[i * 4] = c[0] * light; color[i * 4 + 1] = c[1] * light; color[i * 4 + 2] = c[2] * light; color[i * 4 + 3] = 255;
        }
      }
    }
  }
  // Down to size, box filtered.
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const acc = [0, 0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const o = ((y * ss + j) * W + x * ss + i) * 4;
      const a = color[o + 3] / 255;
      for (let k = 0; k < 3; k++) acc[k] += color[o + k] * a;
      acc[3] += a;
    }
    const o = (y * width + x) * 4;
    if (acc[3] > 0) for (let k = 0; k < 3; k++) rgba[o + k] = Math.min(255, Math.round(acc[k] / acc[3]));
    rgba[o + 3] = Math.round((acc[3] / (ss * ss)) * 255);
  }
  return { width, height, rgba };
}
