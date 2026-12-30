/*
  mtm2.com's catalog of tracks and trucks, as Community Patch 4 beta 0.55's Pod Manager reads it
  (docs/CP4_EXE_ANALYSIS.md 22). Pure: no fetch, no DOM, so it runs under Node in tests.

    https://mtm2.com/api/catalog-version.json   { schema, generated, tracks: { etag, count, bytes }, trucks: {...} }
    https://mtm2.com/api/catalog-tracks.json    { schema, kind: "track", generated, count, items: [...] }
    https://mtm2.com/api/catalog-trucks.json    { schema, kind: "truck", ... }

  An item: id, kind, name, maker, type, date, year, dl (downloads), minbuild, size, description, format ("zip", "m2pod",
  "rar", "exe"), url, page, thumb, pic, sha256, pods (the POD names it installs), files (the .SIT and .TRK files in them),
  podcrc (each POD's checksum, as the game's packet 0x25 has it), m2mode, m2hint.
*/
import { msg } from "./strings.js";

/** Where the catalog lives. */
export const CATALOG_API = "https://mtm2.com/api/";
/** The newest catalog schema this reads; a newer one is refused, as CP4 does. */
export const CATALOG_SCHEMA = 1;
/** The catalog's two kinds. */
export const CATALOG_KINDS = Object.freeze(["track", "truck"]);
/** The formats that can be installed here: a ZIP, or an MTM2 Pack archive. "rar" and "exe" open on mtm2.com instead. */
export const INSTALLABLE_FORMATS = Object.freeze(["zip", "m2pod"]);
/** The largest download unpacked (CP4: "This download is too big to unpack (over 2 GB)"). */
export const MAX_UNPACKED = 2 * 1024 ** 3;
/** The game's own archives, which a download may never replace. */
export const GAME_PODS = Object.freeze(["STARTUP.POD", "UI.POD", "GAME.POD", "TRUCK.POD", "TRUCK2.POD", "SOUND.POD", "COCKPIT.POD", "FIXMORE4.POD"]);
/** The longest POD name pod.ini takes (CP4: no spaces, at most 79 characters). */
export const MAX_POD_NAME = 79;
/**
 * The newest `minbuild` this game installs. The catalog marks what a track or truck needs: 0 any game, 1 MTM2 2.1's
 * packs, 2 Community Patch 3 (and 4x4 Evolution 2 conversions), 3 Community Patch 4 (version 6 worlds). OpenMTM2 reads
 * them all.
 */
export const SUPPORTED_MINBUILD = 3;

export const versionUrl = () => `${CATALOG_API}catalog-version.json`;
export const catalogUrl = (kind) => `${CATALOG_API}catalog-${kind}s.json`;

/** An error a player reads: the English text is the message tag (game/strings.js). */
class CatalogError extends Error {}

/** `catalog-version.json`, checked: `{ schema, generated, track: { etag, count, bytes }, truck: {...} }`. */
export function parseCatalogVersion(json) {
  const v = typeof json === "string" ? JSON.parse(json) : json;
  if (!v || typeof v !== "object") throw new CatalogError("catalog is not a JSON object");
  if (Number(v.schema) > CATALOG_SCHEMA) throw new CatalogError(msg("The mtm2.com catalog is newer than this game - update the game to browse it."));
  const part = (p) => (p && typeof p.etag === "string" ? { etag: p.etag, count: Number(p.count) || 0, bytes: Number(p.bytes) || 0 } : null);
  const track = part(v.tracks), truck = part(v.trucks);
  if (!track || !truck) throw new CatalogError("catalog-version.json has no etags");
  return { schema: Number(v.schema) || 1, generated: String(v.generated ?? ""), track, truck };
}

const text = (v) => (v == null ? "" : String(v));
const count = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** One item, normalised: missing fields made empty, `pods` an array of upper-case names. */
export function normaliseItem(raw, kind) {
  return {
    id: count(raw.id), kind, name: text(raw.name), maker: text(raw.maker), type: text(raw.type), date: text(raw.date),
    year: count(raw.year), downloads: count(raw.dl), minbuild: count(raw.minbuild),
    size: Number.isFinite(Number(raw.size)) && Number(raw.size) > 0 ? Number(raw.size) : null,
    description: text(raw.description), format: text(raw.format).toLowerCase(), url: text(raw.url), page: text(raw.page),
    thumb: text(raw.thumb), pic: text(raw.pic), sha256: text(raw.sha256).toLowerCase(),
    pods: Array.isArray(raw.pods) ? raw.pods.map((p) => text(p).trim()).filter(Boolean) : [],
    // The `.SIT` and `.TRK` files its PODs hold, and each POD's checksum as players exchange it (null when not known).
    files: Array.isArray(raw.files) ? raw.files.map((f) => text(f).replace(/^.*[\\/]/, "").trim().toUpperCase()).filter(Boolean) : [],
    podcrc: Array.isArray(raw.podcrc) ? raw.podcrc.map((c) => (Number.isInteger(c) && c >= 0 ? c : null)) : [],
    m2mode: raw.m2mode ?? null, m2hint: raw.m2hint ?? null,
  };
}

/** `catalog-<kind>s.json`, checked against the kind asked for: `{ kind, generated, items }`. */
export function parseCatalog(json, kind) {
  const c = typeof json === "string" ? JSON.parse(json) : json;
  if (!c || typeof c !== "object" || Array.isArray(c)) throw new CatalogError("catalog is not a JSON object");
  if (Number(c.schema) > CATALOG_SCHEMA) throw new CatalogError(msg("The mtm2.com catalog is newer than this game - update the game to browse it."));
  if (c.kind !== kind) throw new CatalogError("catalog kind mismatch");
  if (!Array.isArray(c.items)) throw new CatalogError("catalog has no items array");
  return { kind, generated: text(c.generated), items: c.items.filter((i) => i && typeof i === "object").map((i) => normaliseItem(i, kind)) };
}

/**
 * Whether `name` is a POD name that can be installed: a bare `.POD` file name, no folders, at most 79 characters. CP4
 * also refuses spaces, which its pod.ini cannot hold; OpenMTM2 keeps archives by name in its own store (and
 * OpenMetalCrush's pod.ini takes one path a line), so a name with spaces installs here.
 */
export function podNameOk(name) {
  const n = text(name);
  return /^[^\\/:*?"<>|\t\r\n]+\.pod$/i.test(n) && n.trim() === n && n.length <= MAX_POD_NAME && !n.startsWith(".");
}

/**
 * Whether an item can be installed by this game, and why not: `{ ok: true }` or `{ ok: false, reason }` (an English
 * message tag). `build` is the newest `minbuild` the game takes (SUPPORTED_MINBUILD).
 */
export function installVerdict(item, { build = SUPPORTED_MINBUILD } = {}) {
  if (!INSTALLABLE_FORMATS.includes(item.format)) return { ok: false, reason: msg("The game can't install this one - open it on mtm2.com.") };
  if (item.minbuild > build) return { ok: false, reason: msg("This one needs a newer version of the game.") };
  if (item.size == null) return { ok: false, reason: msg("This item's size is unknown - open it on mtm2.com.") };
  if (!/^[0-9a-f]{64}$/.test(item.sha256)) return { ok: false, reason: msg("The game can't install this one - open it on mtm2.com.") };
  if (!item.pods.length) return { ok: false, reason: msg("The catalog lists no .POD for this item.") };
  for (const pod of item.pods) {
    if (!podNameOk(pod)) return { ok: false, reason: msg("The catalog's .POD name cannot be installed."), pod };
    if (GAME_PODS.includes(pod.toUpperCase())) return { ok: false, reason: msg("That is a game file - this download cannot replace it."), pod };
  }
  return { ok: true };
}

/**
 * The PODs to install from an unpacked download, matched to the catalog's list: `{ pods: [{ name, bytes }], missing }`.
 * Each listed POD is taken from the download by its name, any folder and any letter case; a POD the catalog does not list
 * is left out. Two different files of one listed name refuse the download, as CP4 does.
 */
export function matchDownload(item, files) {
  const wanted = new Map(item.pods.map((p) => [p.toUpperCase(), p]));
  const found = new Map();
  for (const file of files) {
    const base = text(file.name).replace(/\\/g, "/").split("/").pop().toUpperCase();
    if (!wanted.has(base)) continue;
    const before = found.get(base);
    if (before && !sameBytes(before.bytes, file.bytes)) throw new CatalogError(`This download contains two different copies of ${wanted.get(base)}`);
    found.set(base, { name: base, bytes: file.bytes });
  }
  const missing = [...wanted.keys()].filter((name) => !found.has(name));
  return { pods: [...found.values()], missing };
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The sorts the browser offers. */
export const CATALOG_SORTS = Object.freeze(["newest", "downloads", "name", "maker"]);

/**
 * `items` filtered and sorted for the browser. `query` matches the name, maker or a listed POD name (any case, every
 * word must match); `type` keeps one catalog type ("" for all); `installable` hides what cannot be installed here.
 */
export function browse(items, { query = "", type = "", sort = "newest", installable = false, build = SUPPORTED_MINBUILD } = {}) {
  const words = text(query).toLowerCase().split(/\s+/).filter(Boolean);
  const kept = items.filter((item) => {
    if (type && item.type !== type) return false;
    if (installable && !installVerdict(item, { build }).ok) return false;
    if (!words.length) return true;
    const hay = `${item.name} ${item.maker} ${item.pods.join(" ")}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id;
  const order = {
    newest: (a, b) => b.date.localeCompare(a.date) || b.id - a.id,
    downloads: (a, b) => b.downloads - a.downloads || byName(a, b),
    name: byName,
    maker: (a, b) => a.maker.localeCompare(b.maker, undefined, { sensitivity: "base" }) || byName(a, b),
  }[sort] ?? byName;
  return kept.sort(order);
}

/** The catalog's types for one kind, most common first ("Circuit", "Rally", "Custom"...). */
export function catalogTypes(items) {
  const n = new Map();
  for (const item of items) if (item.type) n.set(item.type, (n.get(item.type) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([type]) => type);
}

/**
 * The download counter mtm2.com keeps, told of an install as CP4 tells it (docs/CP4_EXE_ANALYSIS.md 22.2): a POST of
 * `countBody` (a form), after a fresh download has passed its SHA-256 check.
 */
export const COUNT_URL = `${CATALOG_API}count.php`;

/** An install id: 32 lowercase hex digits (16 random bytes), kept for good, as CP4 keeps it in system\podmgr.ini. */
export const isInstallId = (id) => typeof id === "string" && /^[0-9a-f]{32}$/.test(id);

/** A fresh install id. */
export function newInstallId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The counter's form body for an install of `item`: `kind=&id=&sha256=&install=`. */
export function countBody(item, installId) {
  return new URLSearchParams({ kind: item.kind, id: String(item.id), sha256: String(item.sha256).toLowerCase(), install: installId }).toString();
}

/** The lowercase hex SHA-256 of `bytes` (Web Crypto, in the browser and in Node). */
export async function sha256Hex(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}
