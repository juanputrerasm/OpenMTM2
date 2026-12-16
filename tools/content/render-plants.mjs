/*
  Photographic plant cut-outs for the free pack's tree cards (the retail names it answers, such as the Aztec bushes
  AZ8FN1..3 that community tracks place): CC0 3D plant models from Poly Haven (https://polyhaven.com, every asset
  CC0), rendered from the side by lib/soft-render.mjs into RGBA PNGs in content/photos/ (`plant-<id>.png`). Each model
  file holds several variants side by side; a card names the variants it shows and where, its aspect that of the
  quad it goes on, the plants' feet on its bottom edge. content/photos/plants.json lists the cards.

    node tools/content/render-plants.mjs            render the cards content/photos lacks
    node tools/content/render-plants.mjs --all      render them all again
    node tools/content/render-plants.mjs --sheet    write each model's variants, numbered, to plant-variants.png

  Needs curl and ffmpeg; the models are fetched to a temporary folder and not kept. The generators read the PNGs.
*/
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { readGltf } from "./lib/gltf.mjs";
import { renderParts } from "./lib/soft-render.mjs";
import { encodePng } from "./lib/png.mjs";
import { CONTENT_DIR } from "./paths.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const DIR = join(CONTENT_DIR, "photos");
const LIST = JSON.parse(readFileSync(join(DIR, "plants.json"), "utf8"));
const UA = ["-A", "OpenMTM2-content-tool/1.0"];

/** A Poly Haven model's 1k glTF with its colour maps, downloaded into `dir`; the path of the .gltf. */
function fetchModel(asset, dir) {
  const files = JSON.parse(execFileSync("curl", ["-sfL", ...UA, `https://api.polyhaven.com/files/${asset}`]).toString());
  const g = files.gltf["1k"].gltf;
  const path = join(dir, asset, `${asset}.gltf`);
  mkdirSync(dirname(path), { recursive: true });
  execFileSync("curl", ["-sfL", ...UA, "-o", path, g.url]);
  for (const [name, f] of Object.entries(g.include)) {
    if (/_(nor|arm|rough|disp)/i.test(name)) continue;
    mkdirSync(dirname(join(dir, asset, name)), { recursive: true });
    execFileSync("curl", ["-sfL", ...UA, "-o", join(dir, asset, name), f.url]);
  }
  return path;
}

/** The model's variants: its triangles grouped where they stand apart along x. `[{ meshes, lo, hi }]`, left to right. */
function variants(model) {
  const tris = [];
  for (const [mi, m] of model.meshes.entries()) for (let t = 0; t < m.positions.length / 9; t++) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 3; k++) { lo = Math.min(lo, m.positions[t * 9 + k * 3]); hi = Math.max(hi, m.positions[t * 9 + k * 3]); }
    tris.push({ mi, t, lo, hi });
  }
  tris.sort((a, b) => a.lo - b.lo);
  const groups = [];
  let reach = -Infinity;
  for (const tri of tris) {
    if (!groups.length || tri.lo > reach + 0.05) groups.push([]);
    groups[groups.length - 1].push(tri);
    reach = Math.max(reach, tri.hi);
  }
  return groups.map((g) => {
    const per = new Map();
    for (const { mi, t } of g) (per.get(mi) ?? per.set(mi, []).get(mi)).push(t);
    const meshes = [...per].map(([mi, ts]) => {
      const m = model.meshes[mi];
      const pick = (arr, n) => arr ? Float32Array.from(ts.flatMap((t) => Array.from(arr.subarray(t * n, (t + 1) * n)))) : null;
      return { ...m, positions: pick(m.positions, 9), normals: pick(m.normals, 9), uvs: pick(m.uvs, 6) };
    });
    return { meshes, ...bounds(meshes) };
  });
}
function bounds(meshes) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) for (let i = 0; i < m.positions.length; i += 3) for (let d = 0; d < 3; d++) {
    lo[d] = Math.min(lo[d], m.positions[i + d]); hi[d] = Math.max(hi[d], m.positions[i + d]);
  }
  return { lo, hi };
}
/** `meshes` moved so the variant's foot is at the origin, scaled, then moved by `at` ([x, z]). */
function place(v, scale, [x, z]) {
  const cx = (v.lo[0] + v.hi[0]) / 2, cz = (v.lo[2] + v.hi[2]) / 2;
  return v.meshes.map((m) => {
    const positions = Float32Array.from(m.positions, (p, i) => (i % 3 === 0 ? (p - cx) * scale + x : i % 3 === 1 ? (p - v.lo[1]) * scale : (p - cz) * scale + z));
    return { ...m, positions };
  });
}

/** A card: its items placed, seen level from the front (+z) at a long focal length, framed to `width` x `height`. */
function renderCard(items, textures, width, height) {
  const meshes = items.flat();
  const { lo, hi } = bounds(meshes);
  const w = hi[0] - lo[0], h = hi[1] - lo[1];
  // Fit inside 96% of the card, the feet on its bottom edge.
  const span = Math.max(w / 0.96, (h / 0.97) * (width / height));
  const viewH = span * (height / width), fov = 4, dist = viewH / 2 / Math.tan((fov * Math.PI) / 360);
  const cy = lo[1] + viewH / 2 - 0.005 * viewH;
  return renderParts([{ model: { meshes }, textures }], {
    width, height, eye: [(lo[0] + hi[0]) / 2, cy, dist], target: [(lo[0] + hi[0]) / 2, cy, 0], fov, sun: [-0.45, 0.8, 0.55], ss: 3, ambient: 0.5,
  });
}

const tmp = mkdtempSync(join(tmpdir(), "plants-"));
try {
  const models = new Map();
  const modelOf = (asset) => {
    if (!models.has(asset)) {
      const g = readGltf(fetchModel(asset, tmp));
      models.set(asset, { textures: g.textures, variants: variants(g) });
    }
    return models.get(asset);
  };
  if (process.argv.includes("--sheet")) {
    const assets = [...new Set(Object.values(LIST.cards).flatMap((c) => c.items.map((i) => i.model)))];
    const S = 220, cols = Math.max(...assets.map((a) => modelOf(a).variants.length));
    const sheet = new Uint8Array(S * cols * S * assets.length * 4).fill(170);
    for (const [row, a] of assets.entries()) for (const [c, v] of modelOf(a).variants.entries()) {
      const r = renderCard([place(v, 1, [0, 0])], modelOf(a).textures, S, S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const s = (y * S + x) * 4, al = r.rgba[s + 3] / 255, o = ((row * S + y) * S * cols + c * S + x) * 4;
        for (let k = 0; k < 3; k++) sheet[o + k] = sheet[o + k] * (1 - al) + r.rgba[s + k] * al;
        sheet[o + 3] = 255;
      }
      console.log(`${a} variant ${c}: ${(v.hi[0] - v.lo[0]).toFixed(2)} x ${(v.hi[1] - v.lo[1]).toFixed(2)} m`);
    }
    writeFileSync(join(tmp, "..", "plant-variants.png"), encodePng(sheet, S * cols, S * assets.length));
    console.log(`sheet: ${join(tmp, "..", "plant-variants.png")}`);
  } else {
    for (const [id, card] of Object.entries(LIST.cards)) {
      const out = join(DIR, `plant-${id}.png`);
      if (existsSync(out) && !process.argv.includes("--all")) continue;
      const textures = {};
      const items = card.items.map((item, k) => {
        const m = modelOf(item.model);
        const meshes = place(m.variants[item.variant ?? 0], item.scale ?? 1, [item.x ?? 0, item.z ?? 0]);
        // Each item's textures under names of its own, so two models' materials do not meet.
        return meshes.map((mesh) => {
          const name = `${k}:${mesh.textureName}`;
          if (mesh.textureName) textures[name] = m.textures[mesh.textureName];
          return { ...mesh, textureName: mesh.textureName ? name : null };
        });
      });
      const [aw, ah] = card.aspect;
      const W = card.width ?? 512, H = Math.round((W * ah) / aw);
      const r = renderCard(items, textures, W, H);
      writeFileSync(out, encodePng(r.rgba, W, H));
      console.log(`plant-${id}.png: ${card.items.map((i) => `${i.model}#${i.variant ?? 0}`).join(" + ")}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
