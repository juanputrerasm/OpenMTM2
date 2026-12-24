/*
  .BIN models in scene feet (src/worker/models.js).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { parseBin, parsePod, readPodEntry } from "../src/vendor/openphotex/index.js";
import { binScale, decodeModel, fanTriangles } from "../src/worker/models.js";
import { readStock, skipWithoutStock } from "./helpers/stock.mjs";

test("scale: 1/128 ft per unit at magnify 65536", () => {
  assert.equal(binScale(65536), 1 / 128);
  assert.equal(binScale(32768), 1 / 64);
});

test("every stock truck model face points where the game's stored normal does", { skip: skipWithoutStock("TRUCK2.POD") }, () => {
  const bytes = readStock("TRUCK2.POD");
  let agree = 0, disagree = 0;
  for (const entry of parsePod(bytes).entries.filter((e) => e.title.endsWith(".BIN"))) {
    const bin = parseBin(readPodEntry(bytes, entry));
    if (bin.kind !== "mrgl") continue;
    // Scene-frame vertex, as decodeModel places it (scale does not change directions).
    const at = (i) => [bin.vertices[i * 3] >> 1, bin.vertices[i * 3 + 1] >> 1, -(bin.vertices[i * 3 + 2] >> 1)];
    for (const face of bin.faces) {
      if (face.vertexIndices.length < 3) continue;
      const [a, b, c] = fanTriangles(face.vertexIndices.length)[0].map((k) => at(face.vertexIndices[k]));
      const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      // Back to the game frame, against the normal the file stores.
      const d = n[0] * face.storedNormal[0] + n[1] * face.storedNormal[1] - n[2] * face.storedNormal[2];
      if (d > 0) agree++; else if (d < 0) disagree++;
    }
  }
  assert.ok(agree > 10000);
  assert.equal(disagree, 0);
});

test("stock checkpoint and truck models in feet", { skip: skipWithoutStock("TPARK.POD") }, () => {
  const pod = readStock("TPARK.POD");
  const ck = parsePod(pod).entries.find((e) => e.title === "CKBOXN.BIN");
  const gate = decodeModel(readPodEntry(pod, ck), "CKBOXN.BIN");
  assert.deepEqual(gate.bounds.min.map((v) => +v.toFixed(2)), [-43, -16, -16]);
  assert.deepEqual(gate.bounds.max.map((v) => +v.toFixed(2)), [43, 16, 16]);
  const trucks = readStock("TRUCK2.POD");
  const bf = parsePod(trucks).entries.find((e) => e.title === "BIGFOOT.BIN");
  const body = decodeModel(readPodEntry(trucks, bf), "BIGFOOT.BIN");
  // Length along z (forward), height along y.
  assert.ok(body.bounds.max[2] - body.bounds.min[2] > 18);
  assert.ok(body.bounds.max[1] - body.bounds.min[1] < 9);
  assert.ok(body.meshes.length > 0 && body.textureNames.length > 0);
});

test("an Evo model's faces back to back in one plane (a board, a banner) are found, a crossed card is not", async () => {
  const { hasBackToBackFaces } = await import("../src/worker/evo-models.js");
  // A quad's front (+z) and the same quad's back (-z), both in z = 0.
  const front = [0, 0, 0, 1, 0, 0, 0, 1, 0], back = [0, 0, 0, 0, 1, 0, 1, 0, 0];
  assert.equal(hasBackToBackFaces(new Float32Array([...front, ...back])), true);
  // Two cards crossed at right angles, each one-faced.
  const across = [0, 0, 0, 0, 1, 0, 0, 0, 1];
  assert.equal(hasBackToBackFaces(new Float32Array([...front, ...across])), false);
  // The same face twice, or its back an inch away, is not a back to back pair.
  assert.equal(hasBackToBackFaces(new Float32Array([...front, ...front])), false);
  assert.equal(hasBackToBackFaces(new Float32Array([...front, 0, 0, 1, 0, 1, 1, 1, 0, 1])), false);
});

/** A model of one rotor as MTM2's HELI.BIN has it, each of `words` an int32 or a 32-byte name. */
function binOf(words) {
  const out = [];
  for (const w of words.flat()) {
    if (typeof w === "number") { out.push(w); continue; }
    const name = new DataView(new ArrayBuffer(32));
    [...w].forEach((c, i) => name.setUint8(i, c.charCodeAt(0)));
    for (let i = 0; i < 32; i += 4) out.push(name.getInt32(i, true));
  }
  return new Uint8Array(new Int32Array(out).buffer);
}

test("a rotor's square: its texture cycle's own time, its opacity, seen from both sides", () => {
  const rotor = (ny) => [0x38, 4, 0, ny, 0, 0, 0, 0, 0, 1, 0xff0000, 0, 2, 0xff0000, 0xff0000, 3, 0, 0xff0000];
  const bytes = binOf([
    0x14, 65536, 2, 0, 4, 0, 0, 0, 2560, 0, 0, 2560, 0, 2560, 0, 0, 2560,
    0x1d, 0, 2, 0, 0x400, 0, 0, "rotor1.raw", "rotor2.raw", 0x3d, 0x4000, rotor(0), rotor(65536), 0,
  ]);
  const { meshes, textureNames } = decodeModel(bytes, "HELI.BIN");
  assert.deepEqual(textureNames, ["ROTOR1.RAW", "ROTOR2.RAW"]);
  // One with a stored normal is culled by it, as the engine does.
  assert.deepEqual(meshes.map((m) => !!m.doubleSided), [true, false]);
  const [m] = meshes;
  assert.deepEqual([m.textureFrameSeconds, m.opacity, m.cutout, m.blended], [1 / 64, 64 / 255, true, false]);
});

test("MTM2's own helicopter has its two rotors", { skip: skipWithoutStock("STARTUP.POD") }, () => {
  const pod = readStock("STARTUP.POD");
  const entry = parsePod(pod).entries.find((e) => e.title === "HELI.BIN");
  const heli = decodeModel(readPodEntry(pod, entry), "HELI.BIN");
  const rotors = heli.meshes.filter((m) => m.textureFrames?.length === 8);
  assert.equal(rotors.reduce((n, m) => n + m.positions.length / 9, 0), 4);
  assert.ok(rotors.every((m) => m.doubleSided && m.opacity < 1 && m.textureFrameSeconds === 1 / 64));
});
