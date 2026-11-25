/*
  A glTF 2.0 model (`.gltf` with its `.bin` and textures beside it) as lib/soft-render.mjs draws one: meshes of loose
  triangles, `{ textureName, positions, normals, uvs, cutout }`, in the model's own units (metres for Poly Haven),
  every node's transform applied. Only what the free pack's CC0 models use: float positions, normals and first UVs,
  8, 16 or 32-bit indices, a base colour texture per material. Textures come back as `{ NAME: image }` read by
  lib/image.mjs, keyed by the material's index.
*/
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readImage } from "./image.mjs";

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

function mat4Multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
/** A node's local matrix (column-major), from `matrix` or translation, rotation (quaternion) and scale. */
function localMatrix(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = node.scale ?? [1, 1, 1], [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function readGltf(path) {
  const gltf = JSON.parse(readFileSync(path, "utf8"));
  const dir = dirname(path);
  const buffers = gltf.buffers.map((b) => readFileSync(join(dir, b.uri)));
  const accessor = (i) => {
    const a = gltf.accessors[i], view = gltf.bufferViews[a.bufferView], buf = buffers[view.buffer];
    const n = COMPONENTS[a.type], Type = ARRAYS[a.componentType];
    const offset = buf.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = view.byteStride ?? 0;
    const out = new Float64Array(a.count * n);
    const bytes = Type.BYTES_PER_ELEMENT;
    const dv = new DataView(buf.buffer);
    const read = { 5121: (o) => dv.getUint8(o), 5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true) }[a.componentType];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = read(offset + k * (stride || n * bytes) + c * bytes);
    return out;
  };
  const textures = {};
  const textureOf = (materialIndex) => {
    const m = gltf.materials?.[materialIndex];
    const t = m?.pbrMetallicRoughness?.baseColorTexture;
    if (!t) return null;
    const name = `M${materialIndex}`;
    if (!textures[name]) textures[name] = readImage(join(dir, gltf.images[gltf.textures[t.index].source].uri));
    return name;
  };
  const meshes = [];
  const visit = (index, parent) => {
    const node = gltf.nodes[index];
    const world = mat4Multiply(parent, localMatrix(node));
    if (node.mesh !== undefined) for (const prim of gltf.meshes[node.mesh].primitives) {
      const P = accessor(prim.attributes.POSITION), N = prim.attributes.NORMAL !== undefined ? accessor(prim.attributes.NORMAL) : null;
      const T = prim.attributes.TEXCOORD_0 !== undefined ? accessor(prim.attributes.TEXCOORD_0) : null;
      const I = prim.indices !== undefined ? accessor(prim.indices) : Float64Array.from({ length: P.length / 3 }, (_, k) => k);
      const tri = I.length / 3;
      const positions = new Float32Array(tri * 9), normals = new Float32Array(tri * 9), uvs = new Float32Array(tri * 6);
      for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++) {
        const v = I[t * 3 + k];
        for (let d = 0; d < 3; d++) {
          positions[t * 9 + k * 3 + d] = world[d] * P[v * 3] + world[4 + d] * P[v * 3 + 1] + world[8 + d] * P[v * 3 + 2] + world[12 + d];
          if (N) normals[t * 9 + k * 3 + d] = world[d] * N[v * 3] + world[4 + d] * N[v * 3 + 1] + world[8 + d] * N[v * 3 + 2];
        }
        if (T) { uvs[t * 6 + k * 2] = T[v * 2]; uvs[t * 6 + k * 2 + 1] = T[v * 2 + 1]; }
      }
      const mat = gltf.materials?.[prim.material];
      meshes.push({ textureName: textureOf(prim.material), positions, normals: N ? normals : null, uvs, cutout: mat?.alphaMode === "MASK" });
    }
    for (const child of node.children ?? []) visit(child, world);
  };
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes) visit(root, identity);
  return { meshes, textures };
}
