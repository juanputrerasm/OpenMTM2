import test from "node:test";
import assert from "node:assert/strict";
import {
  CATALOG_SCHEMA, browse, catalogTypes, catalogUrl, COUNT_URL, countBody, installVerdict, isInstallId, newInstallId, matchDownload, parseCatalog, parseCatalogVersion,
  podNameOk, sha256Hex, versionUrl,
} from "../src/game/pod-catalog.js";

const SHA = "a".repeat(64);
const raw = (over = {}) => ({
  id: 1, kind: "track", name: "Test Bowl", maker: "Someone", type: "Circuit", date: "2001-02-03", year: 2001, dl: 10, minbuild: 0,
  size: 1000, description: null, format: "zip", url: "https://mtm2.com/~tracks/T2001/bowl.zip", page: "", thumb: "", pic: "",
  sha256: SHA, pods: ["BOWL.POD"], m2mode: null, m2hint: null, ...over,
});
const catalog = (items, over = {}) => ({ schema: 1, kind: "track", generated: "2026-12-15T04:20:02Z", count: items.length, items, ...over });

test("the catalog files live under mtm2.com/api/, one per kind", () => {
  assert.equal(versionUrl(), "https://mtm2.com/api/catalog-version.json");
  assert.equal(catalogUrl("track"), "https://mtm2.com/api/catalog-tracks.json");
  assert.equal(catalogUrl("truck"), "https://mtm2.com/api/catalog-trucks.json");
});

test("catalog-version.json gives each kind's etag; a newer schema or no etags is refused", () => {
  const v = parseCatalogVersion({ schema: 1, generated: "g", tracks: { etag: "t1", count: 2, bytes: 3 }, trucks: { etag: "k1", count: 4, bytes: 5 } });
  assert.deepEqual(v.track, { etag: "t1", count: 2, bytes: 3 });
  assert.equal(v.truck.etag, "k1");
  assert.throws(() => parseCatalogVersion({ schema: CATALOG_SCHEMA + 1, tracks: {}, trucks: {} }), /newer than this game/);
  assert.throws(() => parseCatalogVersion({ schema: 1, tracks: {}, trucks: {} }), /no etags/);
});

test("a catalog must be of the kind asked for and hold an items array", () => {
  assert.equal(parseCatalog(catalog([raw()]), "track").items[0].name, "Test Bowl");
  assert.throws(() => parseCatalog(catalog([raw()]), "truck"), /kind mismatch/);
  assert.throws(() => parseCatalog({ schema: 1, kind: "track" }, "track"), /no items array/);
  assert.throws(() => parseCatalog(catalog([], { schema: 2 }), "track"), /newer than this game/);
});

test("ZIP and MTM2 Pack items install; RAR and EXE ones open on mtm2.com", () => {
  const item = (over) => parseCatalog(catalog([raw(over)]), "track").items[0];
  assert.deepEqual(installVerdict(item({})), { ok: true });
  assert.deepEqual(installVerdict(item({ format: "m2pod" })), { ok: true });
  assert.match(installVerdict(item({ format: "rar" })).reason, /open it on mtm2.com/);
  assert.match(installVerdict(item({ format: "exe" })).reason, /open it on mtm2.com/);
  assert.match(installVerdict(item({ minbuild: 5 }), { build: 4 }).reason, /newer version/);
  assert.match(installVerdict(item({ size: null })).reason, /size is unknown/);
  assert.match(installVerdict(item({ pods: [] })).reason, /no \.POD/);
  assert.match(installVerdict(item({ pods: ["TRUCK.POD"] })).reason, /game file/);
  assert.match(installVerdict(item({ pods: ["a/b.POD"] })).reason, /cannot be installed/);
  assert.deepEqual(installVerdict(item({ minbuild: 3 })), { ok: true });
});

test("a POD name fit for pod.ini: a bare .POD name, no folders, at most 79 characters", () => {
  assert.ok(podNameOk("BOWL.POD"));
  assert.ok(podNameOk("bowl.pod"));
  assert.ok(podNameOk("Desert Rumble.pod"));
  assert.ok(!podNameOk(" A.POD"));
  assert.ok(!podNameOk("dir/BOWL.POD"));
  assert.ok(!podNameOk("BOWL.ZIP"));
  assert.ok(podNameOk(`${"A".repeat(75)}.POD`));
  assert.ok(!podNameOk(`${"A".repeat(76)}.POD`));
});

test("a download's PODs are matched to the catalog's list, by base name in any case", () => {
  const item = parseCatalog(catalog([raw({ pods: ["Bowl.pod", "EXTRA.POD"] })]), "track").items[0];
  const one = new Uint8Array([1, 2]);
  const got = matchDownload(item, [{ name: "folder/bowl.POD", bytes: one }, { name: "readme.txt", bytes: one }, { name: "OTHER.POD", bytes: one }]);
  assert.deepEqual(got.pods.map((p) => p.name), ["BOWL.POD"]);
  assert.deepEqual(got.missing, ["EXTRA.POD"]);
  assert.throws(() => matchDownload(item, [{ name: "a/BOWL.POD", bytes: one }, { name: "b/BOWL.POD", bytes: new Uint8Array([3]) }]), /two different copies/);
});

test("browse filters by words over name, maker and POD names, and sorts", () => {
  const items = parseCatalog(catalog([
    raw({ id: 1, name: "Alpha Bowl", maker: "Zed", date: "2001-01-01", dl: 5 }),
    raw({ id: 2, name: "Beta Rally", type: "Rally", maker: "Amy", date: "2005-01-01", dl: 50, pods: ["BETA.POD"] }),
    raw({ id: 3, name: "Gamma", maker: "Bob", date: "2003-01-01", dl: 20, format: "rar" }),
  ]), "track").items;
  assert.deepEqual(browse(items, { sort: "newest" }).map((i) => i.id), [2, 3, 1]);
  assert.deepEqual(browse(items, { sort: "downloads" }).map((i) => i.id), [2, 3, 1]);
  assert.deepEqual(browse(items, { sort: "name" }).map((i) => i.id), [1, 2, 3]);
  assert.deepEqual(browse(items, { sort: "maker" }).map((i) => i.id), [2, 3, 1]);
  assert.deepEqual(browse(items, { query: "beta.pod" }).map((i) => i.id), [2]);
  assert.deepEqual(browse(items, { query: "bowl zed" }).map((i) => i.id), [1]);
  assert.deepEqual(browse(items, { type: "Rally" }).map((i) => i.id), [2]);
  assert.deepEqual(browse(items, { installable: true, sort: "name" }).map((i) => i.id), [1, 2]);
  assert.deepEqual(catalogTypes(items), ["Circuit", "Rally"]);
});

test("an install is counted on mtm2.com by kind, id and SHA-256", () => {
  const item = parseCatalog(catalog([raw({ id: 42 })]), "track").items[0];
  assert.equal(COUNT_URL, "https://mtm2.com/api/count.php");
  const id = newInstallId();
  assert.ok(isInstallId(id), id);
  assert.ok(!isInstallId("1") && !isInstallId(id.toUpperCase()) && !isInstallId(null));
  assert.equal(countBody({ ...item, sha256: SHA.toUpperCase() }, id), `kind=track&id=42&sha256=${SHA}&install=${id}`);
});

test("sha256Hex is the lowercase hex digest", async () => {
  assert.equal(await sha256Hex(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
