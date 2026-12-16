/*
  CC0 3D models from Poly Haven (https://polyhaven.com, every asset CC0) taken in for the free pack's own models (the
  Driver Check-in garage, gen/models.mjs): each model listed in content/models/models.json is fetched (its 1k glTF and
  colour maps), simplified to its triangle budget by vertex clustering (vertices within one cell of the grid, and
  close in the texture, merged; faces that collapse dropped; the cell grown until the budget is met), turned to feet,
  stood on y = 0 and centred on x and z, and written as

    content/models/<code>.json        { asset, size: [x, y, z] feet, parts: [{ texture, pos, uv, n }] }
    content/models/<code>-<k>.png     part k's colour map, `texture` texels square

  `pos` in 1/256 ft, `uv` in 1/4096, `n` (one per triangle, the way it faces) in 1/127. The build reads only these.

    node tools/content/import-models.mjs           take in the models content/models lacks
    node tools/content/import-models.mjs --all     take them all in again

  Needs curl and ffmpeg; the downloads go to a temporary folder and are not kept.
*/
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { readGltf } from "./lib/gltf.mjs";
import { shrink } from "./lib/repaint.mjs";
import { encodePng } from "./lib/png.mjs";
import { CONTENT_DIR } from "./paths.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const DIR = join(CONTENT_DIR, "models");
const UA = ["-A", "OpenMTM2-content-tool/1.0"];
const FT = 3.28084;

/** A Poly Haven model's 1k glTF with its colour maps, downloaded into `dir`; the path of the .gltf. */
function fetchModel(asset, dir) {
  const files = JSON.parse(execFileSync("curl", ["-sfL", ...UA, `https://api.polyhaven.com/files/${asset}`]).toString());
  const g = files.gltf["1k"].gltf;
  const path = join(dir, asset, `${asset}.gltf`);
  mkdirSync(dirname(path), { recursive: true });
  execFileSync("curl", ["-sfL", ...UA, "-o", path, g.url]);
  for (const [name, f] of Object.entries(g.include)) {
    // Colour maps only: the normal, roughness, metal and occlusion maps are not used.
    if (/_(nor_gl|nor_dx|nor|arm|rough|roughness|disp|metal|metallic|ao|spec)_\d+k\.(jpg|jpeg|png|exr)$/i.test(name)) continue;
    mkdirSync(dirname(join(dir, asset, name)), { recursive: true });
    execFileSync("curl", ["-sfL", ...UA, "-o", join(dir, asset, name), f.url]);
  }
  return path;
}

/**
 * The mesh's triangles merged on a grid of `cell` (in the model's units) and of 1/`uvCells` in the texture: the
 * surviving triangles as `{ p: [9], uv: [6], n: [3] }`.
 */
function cluster(mesh, cell, uvCells) {
  const P = mesh.positions, U = mesh.uvs, N = mesh.normals;
  const keys = new Map(), sums = [];
  const keyOf = (i) => {
    const k = `${Math.floor(P[i * 3] / cell)},${Math.floor(P[i * 3 + 1] / cell)},${Math.floor(P[i * 3 + 2] / cell)},${Math.floor(U[i * 2] * uvCells)},${Math.floor(U[i * 2 + 1] * uvCells)}`;
    if (!keys.has(k)) { keys.set(k, sums.length); sums.push([0, 0, 0, 0, 0, 0]); }
    const id = keys.get(k), s = sums[id];
    s[0] += P[i * 3]; s[1] += P[i * 3 + 1]; s[2] += P[i * 3 + 2]; s[3] += U[i * 2]; s[4] += U[i * 2 + 1]; s[5]++;
    return id;
  };
  const tris = [];
  for (let t = 0; t < P.length / 9; t++) {
    const ids = [0, 1, 2].map((k) => keyOf(t * 3 + k));
    const n = N ? [0, 1, 2].reduce((a, k) => a.map((v, d) => v + N[(t * 3 + k) * 3 + d]), [0, 0, 0]) : null;
    tris.push({ ids, n });
  }
  const seen = new Set(), out = [];
  for (const { ids, n } of tris) {
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
    const key = [...ids].sort((a, b) => a - b).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    const v = ids.map((id) => sums[id].map((x, k) => (k < 5 ? x / sums[id][5] : x)));
    const p = v.flatMap((s) => s.slice(0, 3));
    // A face that is a sliver after merging is dropped.
    const e1 = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], e2 = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(...c) < 1e-8) continue;
    out.push({ p, uv: v.flatMap((s) => s.slice(3, 5)), n: n ?? c });
  }
  return out;
}

/** Every part simplified together to at most `budget` triangles. */
function simplify(meshes, budget, uvCells = 24) {
  const total = meshes.reduce((s, m) => s + m.positions.length / 9, 0);
  const full = meshes.map((m) => cluster(m, 1e-6, 1 << 16));
  if (total <= budget) return full;
  let lo = 0, hi = 0;
  for (const m of meshes) for (let i = 0; i < m.positions.length; i++) hi = Math.max(hi, Math.abs(m.positions[i]));
  hi *= 0.5;
  let best = null;
  for (let k = 0; k < 22; k++) {
    const cell = (lo + hi) / 2;
    const parts = meshes.map((m) => cluster(m, cell, uvCells));
    const n = parts.reduce((s, p) => s + p.length, 0);
    if (n <= budget) { best = parts; hi = cell; } else lo = cell;
  }
  return best ?? meshes.map((m) => cluster(m, hi, uvCells));
}

async function take(code, spec, tmp) {
  const g = readGltf(fetchModel(spec.asset, tmp));
  const meshes = g.meshes.filter((m) => m.uvs && m.positions.length);
  const parts = simplify(meshes, spec.tris ?? 1500, spec.uvCells ?? 24);
  // Feet, standing on y = 0, centred on x and z; z turned so the game frame (z forward) sees it as glTF's front does.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) for (const t of part) for (let i = 0; i < 9; i++) { lo[i % 3] = Math.min(lo[i % 3], t.p[i]); hi[i % 3] = Math.max(hi[i % 3], t.p[i]); }
  const scale = FT * (spec.scale ?? 1);
  const centre = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  const out = { asset: spec.asset, size: [0, 1, 2].map((d) => +((hi[d] - lo[d]) * scale).toFixed(2)), parts: [] };
  for (const [k, part] of parts.entries()) {
    if (!part.length) continue;
    const mesh = meshes[k];
    const image = mesh.textureName ? g.textures[mesh.textureName] : null;
    let texture = null;
    if (image) {
      const size = spec.texture ?? 128;
      const small = shrink(image, size);
      texture = `${code}-${k}.png`;
      writeFileSync(join(DIR, texture), encodePng(small.rgba, small.width, small.height));
    }
    const q = (v, s) => Math.round(v * s);
    out.parts.push({
      texture,
      pos: part.flatMap((t) => t.p.map((v, i) => q((v - centre[i % 3]) * scale * (i % 3 === 2 ? -1 : 1), 256))),
      uv: part.flatMap((t) => t.uv.map((v) => q(Math.min(1, Math.max(0, v)), 4096))),
      n: part.flatMap((t) => { const l = Math.hypot(...t.n) || 1; return [q(t.n[0] / l, 127), q(t.n[1] / l, 127), q((-t.n[2]) / l, 127)]; }),
    });
  }
  writeFileSync(join(DIR, `${code}.json`), JSON.stringify(out));
  const n = out.parts.reduce((s, p) => s + p.pos.length / 9, 0);
  console.log(`${code} ${spec.asset}: ${n} triangles, ${out.size.join(" x ")} ft`);
}

const LIST = JSON.parse(readFileSync(join(DIR, "models.json"), "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "models-"));
try {
  for (const [code, spec] of Object.entries(LIST.models)) {
    if (existsSync(join(DIR, `${code}.json`)) && !process.argv.includes("--all")) continue;
    await take(code, spec, tmp);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
