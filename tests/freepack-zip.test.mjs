// The free pack's one-file download (tools/content/lib/zip.mjs): read back by the POD manager's own ZIP reader
// (shared/zip.js `podsInZip`), deflated and stored entries alike, and the same files make the same bytes.

import test from "node:test";
import assert from "node:assert/strict";
import { writeZip } from "../tools/content/lib/zip.mjs";
import { podsInZip } from "../src/shared/zip.js";

test("the pack's zip reads back in the POD manager, byte for byte, and is the same each time", async () => {
  const text = new TextEncoder().encode("POD1".repeat(500));
  const noise = Uint8Array.from({ length: 4096 }, (_, i) => (i * 2654435761) >>> 24);
  const entries = [{ name: "POD.INI", data: new TextEncoder().encode("2\r\nA.POD\r\nB.POD\r\n") }, { name: "A.POD", data: text }, { name: "B.POD", data: noise }];
  const zip = writeZip(entries);
  assert.deepEqual(writeZip(entries), zip);
  const pods = await podsInZip(new Uint8Array(zip));
  assert.deepEqual(pods.map((p) => p.name), ["A.POD", "B.POD"]);
  assert.deepEqual(pods[0].bytes, text);
  assert.deepEqual(pods[1].bytes, noise);
});

test("a time is placed by its all-zero shape, other values as they are", async () => {
  const { timeTemplate } = await import("../src/render/bitmap-text.js");
  assert.equal(timeTemplate("00:11.67"), "00:00.00");
  assert.equal(timeTemplate("1:23.45"), "0:00.00");
  assert.equal(timeTemplate("100%"), "100%");
  assert.equal(timeTemplate("8/8"), "8/8");
});
