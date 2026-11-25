/*
  The free pack in the browser's storage (src/worker/free-pack-store.js) and as the base of the game
  (install/required-pods.js `baseMissing`): docs/STANDALONE_ASSETS.md, "Free pack".
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { installFakeOpfs } from "./helpers/fake-opfs.mjs";
import { writeBytesToFile } from "../src/shared/opfs.js";
import { checkPackDescription, freePackFirst, installFreePack, readFreeManifest, removeFreePack } from "../src/worker/free-pack-store.js";
import { baseMissing, REQUIRED_PODS } from "../src/install/required-pods.js";

const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");
const bytes = (text) => new TextEncoder().encode(text);

/** A download that serves `files` by name, written as the worker's copyFile would, and counts what it was asked for. */
function fakeServer(files) {
  const asked = [];
  const download = async ({ url, size }, path, onChunk) => {
    const name = new URL(url).pathname.split("/").pop();
    asked.push(name);
    const data = files[name];
    if (!data) throw new Error(`${url} answered 404.`);
    await writeBytesToFile(path, data);
    onChunk(data.length);
    assert.equal(size > 0, true);
  };
  return { download, asked };
}
const describe = (version, files) => ({ format: 1, version, files: Object.entries(files).map(([name, data]) => ({ name, size: data.length, sha1: sha1(data) })) });
const BASE = "https://example.test/app/assets/free/";

test("a pack description must give each archive a plain name, a size and a SHA-1", () => {
  assert.ok(checkPackDescription({ format: 2, version: "1", files: [] }) instanceof Error);
  assert.ok(checkPackDescription({ format: 1, version: "1", files: [{ name: "../X.POD", size: 1, sha1: "0".repeat(40) }] }) instanceof Error);
  assert.ok(checkPackDescription({ format: 1, version: "1", files: [{ name: "A.POD", size: 0, sha1: "0".repeat(40) }] }) instanceof Error);
  assert.deepEqual(checkPackDescription({ format: 1, version: "1", files: [{ name: "freebase.pod", size: 3, sha1: "a".repeat(40) }] }),
    { version: "1", files: [{ name: "FREEBASE.POD", size: 3, sha1: "a".repeat(40) }] });
});

test("Play now copies every archive, checks it and writes the manifest last; a new version fetches only what changed", async () => {
  const root = installFakeOpfs();
  const v1 = { "FREEBASE.POD": bytes("base v1"), "FREETRK.POD": bytes("trucks v1") };
  const one = fakeServer(v1);
  const progress = [];
  const manifest = await installFreePack(describe("1", v1), BASE, (p) => progress.push(p), { download: one.download });
  assert.equal(manifest.version, "1");
  assert.deepEqual(one.asked, ["FREEBASE.POD", "FREETRK.POD"]);
  assert.deepEqual(root.paths(), ["free/FREEBASE.POD", "free/FREETRK.POD", "free/manifest.json"]);
  assert.equal(progress.at(-1).copied, progress.at(-1).total);
  assert.equal((await readFreeManifest()).files.length, 2);

  const v2 = { "FREEBASE.POD": bytes("base v2"), "FREETRK.POD": v1["FREETRK.POD"] };
  const two = fakeServer(v2);
  await installFreePack(describe("2", v2), BASE, () => {}, { download: two.download });
  assert.deepEqual(two.asked, ["FREEBASE.POD"], "the unchanged archive is kept");
  assert.equal((await readFreeManifest()).version, "2");

  // An archive dropped from the pack is deleted.
  const v3 = { "FREEBASE.POD": v2["FREEBASE.POD"] };
  await installFreePack(describe("3", v3), BASE, () => {}, { download: fakeServer(v3).download });
  assert.deepEqual(root.paths(), ["free/FREEBASE.POD", "free/manifest.json"]);
  await removeFreePack();
  assert.equal(await readFreeManifest(), null);
});

test("an archive that arrives with other bytes than described is removed, and there is no pack", async () => {
  const root = installFakeOpfs();
  const pack = describe("1", { "FREEBASE.POD": bytes("the real bytes") });
  await assert.rejects(installFreePack(pack, BASE, () => {}, { download: fakeServer({ "FREEBASE.POD": bytes("something else") }).download }), /did not arrive whole/);
  assert.equal(await readFreeManifest(), null);
  assert.deepEqual(root.paths(), []);
});

test("the free pack's archives are mounted before every other, in their own order", () => {
  const m = (key, free = false) => ({ key, free });
  assert.deepEqual(freePackFirst([m("free:A.POD", true), m("install:UI.POD"), m("free:B.POD", true), m("addons/m1")]).map((x) => x.key),
    ["free:A.POD", "free:B.POD", "install:UI.POD", "addons/m1"]);
});

test("with the free pack there is always a base; without it the six retail archives are needed", () => {
  assert.deepEqual(baseMissing({ manifest: null, freePack: { version: "1" } }), []);
  assert.deepEqual(baseMissing({ manifest: { archives: [{ name: "UI.POD" }] }, freePack: { version: "1" } }), []);
  assert.deepEqual(baseMissing({ manifest: null, freePack: null }), [...REQUIRED_PODS]);
  assert.deepEqual(baseMissing({ manifest: { archives: REQUIRED_PODS.map((name) => ({ name })) }, freePack: null }), []);
});
