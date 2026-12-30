/*
  The lobby's missing tracks and trucks (game/lobby-missing.js, app/lobby-missing.js; Community Patch 4 beta 0.56,
  docs/CP4_056_FEATURES.md 8.3): what is missing, which mtm2.com item brings it, and the download.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { findItem, hostTrackCrc, listsFiles, mayDiffer, missingContent, nameTaken } from "../src/game/lobby-missing.js";
import { parseCatalog } from "../src/game/pod-catalog.js";
import { createLobbyMissing } from "../src/app/lobby-missing.js";
import { createEmitter } from "../src/net/transport.js";

const item = (id, over = {}) => ({
  id, name: `Item ${id}`, maker: "", type: "", date: "2001-01-01", minbuild: 0, size: 1000, format: "zip", url: "https://mtm2.com/x.zip", sha256: "a".repeat(64),
  pods: [`P${id}.POD`], files: ["WORLD\\Bowl.sit"], podcrc: [id], ...over,
});
const catalogOf = (kind, ...items) => parseCatalog({ schema: 1, kind, items }, kind);
const BOWL = { kind: "track", file: "BOWL.SIT", crc: null };
const player = (dpid, over = {}) => ({ dpid, name: `P${dpid}`, truck: "BIGFOOT.TRK", local: false, computer: false, isHost: false, ...over });

test("a catalog item's files are read as bare upper-case names; one from before they were listed has none", () => {
  const c = catalogOf("track", item(1, { podcrc: [5, null, -1] }));
  assert.deepEqual(c.items[0].files, ["BOWL.SIT"]);
  assert.deepEqual(c.items[0].podcrc, [5, null, null]);
  assert.equal(listsFiles(c), true);
  assert.equal(listsFiles(catalogOf("track", item(1, { files: undefined }))), false);
});

test("missing: the track, then each other person's truck once; not ours, nor a computer's", () => {
  const st = {
    kind: "rooms", game: { track: { sit: "bowl.sit", name: "The Bowl" }, crc: 77 },
    players: [player(1, { local: true, truck: "MINE.TRK" }), player(2, { truck: "SNAKE.TRK" }), player(3, { truck: "snake.trk" }), player(4, { computer: true, truck: "CPU.TRK" }), player(5)],
  };
  const has = { hasTrack: () => false, hasTruck: (f) => f === "BIGFOOT.TRK" };
  assert.deepEqual(missingContent(st, has), [
    { key: "track:BOWL.SIT", kind: "track", file: "BOWL.SIT", name: "The Bowl", crc: 77, who: [] },
    { key: "truck:SNAKE.TRK", kind: "truck", file: "SNAKE.TRK", name: "SNAKE", crc: null, who: ["P2", "P3"] },
  ]);
  assert.deepEqual(missingContent(st, { hasTrack: () => true, hasTruck: () => true }), []);
});

test("the host's checksum: a room's own, a classic host's 0x25, null when not said", () => {
  assert.equal(hostTrackCrc({ kind: "rooms", game: { crc: -1 }, players: [] }), null);
  assert.equal(hostTrackCrc({ game: { crc: null }, players: [player(1, { isHost: true, trackCrc: 9 })] }), 9);
  assert.equal(hostTrackCrc({ game: { crc: null }, players: [player(1, { isHost: true })] }), null);
});

test("among items with the file: one that installs, then the host's very archive, then the newest, then the higher id", () => {
  const pick = (missing, ...items) => findItem(missing, { track: catalogOf("track", ...items) })?.item.id ?? null;
  assert.equal(pick(BOWL, item(1), item(2, { files: ["OTHER.SIT"] })), 1);
  assert.equal(pick(BOWL, item(2, { files: [] })), null);
  assert.equal(pick(BOWL, item(1, { date: "2003-01-01" }), item(2)), 1, "the newest");
  assert.equal(pick(BOWL, item(1), item(2)), 2, "the higher id on one date");
  assert.equal(pick({ ...BOWL, crc: 1 }, item(1), item(2, { date: "2009-01-01" })), 1, "the host's own archive");
  assert.equal(pick({ ...BOWL, crc: 1 }, item(1, { format: "rar" }), item(2)), 2, "but one that installs comes first");
});

test("the other kind's catalog is used only when it alone can install the file; a .TR2 falls back to its .TRK", () => {
  const rar = item(1, { format: "rar" });
  assert.equal(findItem(BOWL, { track: catalogOf("track", rar), truck: catalogOf("truck", item(9)) }).item.id, 9);
  assert.equal(findItem(BOWL, { track: catalogOf("track", item(1)), truck: catalogOf("truck", item(9)) }).item.id, 1);
  assert.equal(findItem(BOWL, { track: catalogOf("track", rar), truck: catalogOf("truck") }).installable, false);
  const truck = catalogOf("truck", item(3, { files: ["TANK.TRK"] }));
  assert.equal(findItem({ kind: "truck", file: "TANK.TR2", crc: null }, { truck }).item.id, 3);
  assert.equal(findItem({ kind: "truck", file: "TANK.TRK", crc: null }, { truck: catalogOf("truck", item(3, { files: ["TANK.TR2"] })) }), null);
});

test("a different version is said only when every checksum is known and none is the host's", () => {
  const of = (podcrc, crc, pods = ["A.POD"]) => mayDiffer({ ...BOWL, crc }, catalogOf("track", item(1, { podcrc, pods })).items[0]);
  assert.equal(of([5], 6), true);
  assert.equal(of([6], 6), false);
  assert.equal(of([5], null), false);
  assert.equal(of([5, null], 6, ["A.POD", "B.POD"]), false);
  assert.equal(of([5], 6, ["A.POD", "B.POD"]), false);
});

test("a POD name already mounted is not replaced from the lobby", () => {
  assert.equal(nameTaken({ pods: ["Bowl.pod"] }, ["GAME.POD", "BOWL.POD"]), "Bowl.pod");
  assert.equal(nameTaken({ pods: ["Bowl.pod"] }, ["GAME.POD"]), null);
});

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

/** A guest in a room whose track is not here, over a stand-in mtm2.com and archive store. */
function lobby({ items = [item(1)], mounted = ["GAME.POD"], load = null, download = async () => new Uint8Array(1) } = {}) {
  class Unreachable extends Error {}
  const events = createEmitter(), added = [], counted = [], loads = [];
  const st = { kind: "rooms", game: { track: { sit: "BOWL.SIT", name: "The Bowl" }, crc: -1 }, players: [player(1, { local: true })] };
  const net = { catalog: { tracks: [], trucks: [{ file: "BIGFOOT.TRK" }] }, session: { state: () => st, on: events.on } };
  const context = { assets: { call: async (name, args) => {
    if (name === "podList") return mounted.map((n) => ({ name: n }));
    added.push(...args.files.map((f) => f.name));
    return { added: [], failed: [] };
  } } };
  const missing = createLobbyMissing(context, net, {
    afterInstall: async () => { net.catalog = { ...net.catalog, tracks: [{ file: "BOWL.SIT" }] }; },
    service: {
      Unreachable, downloadItem: download, countInstall: (i) => counted.push(i.id), podsOfDownload: async (i) => i.pods.map((name) => ({ name })),
      loadCatalog: async (kind, options) => { loads.push([kind, !!options?.force]); if (load) return load(kind, options, Unreachable); return catalogOf(kind, ...(kind === "track" ? items : [])); },
    },
  });
  return { missing, st, net, added, counted, loads, change: () => events.emit("change") };
}

test("the track is looked for, downloaded, installed, and then no longer missing", async () => {
  const l = lobby();
  await settle();
  const [row] = l.missing.rows();
  assert.equal(row.state, "found");
  assert.deepEqual(l.loads, [["track", false]], "the trucks' catalog is not asked when the tracks' has it");
  l.missing.download(row);
  await settle();
  assert.deepEqual(l.added, ["P1.POD"]);
  assert.deepEqual(l.counted, [1]);
  assert.deepEqual(l.missing.rows(), []);
});

test("nothing is downloaded over an archive with the same name", async () => {
  const l = lobby({ mounted: ["p1.pod"] });
  await settle();
  l.missing.download(l.missing.rows()[0]);
  await settle();
  assert.equal(l.missing.rows()[0].state, "taken");
  assert.deepEqual(l.added, []);
});

test("mtm2.com not to be read, not listing it, or a kept catalog without files (asked again once)", async () => {
  const states = async (load) => { const l = lobby({ load }); await settle(); return [l.missing.rows()[0].state, l.loads]; };
  assert.equal((await states((k, o, Unreachable) => { throw new Unreachable("x"); }))[0], "unreachable");
  assert.equal((await states((k) => catalogOf(k, item(1, { files: ["OTHER.SIT"] }))))[0], "none");
  const [state, loads] = await states((k, o) => catalogOf(k, item(1, o?.force ? {} : { files: undefined })));
  assert.equal(state, "found");
  assert.deepEqual(loads, [["track", false], ["track", true]]);
});

test("a cancelled download can be asked again; a damaged one says so", async () => {
  const l = lobby({ download: (i, { signal }) => new Promise((resolve, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))) });
  await settle();
  const [row] = l.missing.rows();
  l.missing.download(row);
  await settle();
  assert.equal(row.state, "downloading");
  l.missing.cancel(row);
  await settle();
  assert.equal(l.missing.rows()[0].state, "found");
  const bad = lobby({ download: async () => { throw new Error("The download was damaged - try again."); } });
  await settle();
  bad.missing.download(bad.missing.rows()[0]);
  await settle();
  assert.equal(bad.missing.rows()[0].state, "failed");
  assert.match(bad.missing.rows()[0].message, /damaged/);
});

test("the host's checksum coming later looks again; another track takes the row's place", async () => {
  const l = lobby({ items: [item(1), item(2)] });
  await settle();
  assert.equal(l.missing.rows()[0].item.id, 2);
  l.st.game.crc = 1;
  l.change();
  await settle();
  assert.equal(l.missing.rows()[0].item.id, 1);
  l.st.game.track = { sit: "OTHER.SIT", name: "Other" };
  l.change();
  await settle();
  assert.deepEqual(l.missing.rows().map((r) => [r.file, r.state]), [["OTHER.SIT", "none"]]);
});
