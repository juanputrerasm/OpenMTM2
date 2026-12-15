/*
  The POD manager's mtm2.com downloads (docs/CP4_EXE_ANALYSIS.md 22): the catalog fetched and kept, a track or truck
  downloaded, checked against the catalog's SHA-256, unpacked and its PODs matched to the catalog's list. The pure
  rules are game/pod-catalog.js; this is the fetching and the keeping, in the page.

    podmgr/catalog-<kind>s.json   the last catalog read, in OPFS
    podmgr/catalog-<kind>s.etag   its etag from catalog-version.json

  As Community Patch 4 does, the version file is asked at most once in five minutes, and a catalog is downloaded only
  when its etag changed. mtm2.com does not yet let other sites read its files (no CORS headers), so in the browser a
  request can fail even with a working connection: the kept catalog is shown when there is one, and the player is sent
  to the item's page on mtm2.com, whose download can be dropped on the manager as before.
*/
import { readTextFile, writeBytesToFile } from "../shared/opfs.js";
import { msg } from "../game/strings.js";
import { isZipName, podsInZip } from "../shared/zip.js";
import { COUNT_URL, catalogUrl, countBody, isInstallId, matchDownload, newInstallId, parseCatalog, parseCatalogVersion, sha256Hex, versionUrl } from "../game/pod-catalog.js";

const DIR = "podmgr";
const CHECKED_KEY = "openmtm2.podmgr.checked";
/** How long a catalog is trusted before mtm2.com is asked again (CP4: "asked recently - try again in a few minutes"). */
export const RECHECK_MS = 5 * 60 * 1000;

/** A request that failed before mtm2.com answered: no connection, or the browser refused to let the page read it. */
export class Unreachable extends Error {}

const enc = new TextEncoder();

async function keep(name, text) {
  await writeBytesToFile(`${DIR}/${name}`, enc.encode(text));
}

async function kept(name) {
  try { return await readTextFile(`${DIR}/${name}`); } catch { return null; }
}

async function request(url, init) {
  let response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new Unreachable(error?.message ?? "fetch failed");
  }
  if (!response.ok) throw new Error(`mtm2.com answered ${response.status}`);
  return response;
}

const checkedAt = (kind) => Number(globalThis.localStorage?.getItem(`${CHECKED_KEY}.${kind}`) ?? 0);
const markChecked = (kind) => globalThis.localStorage?.setItem(`${CHECKED_KEY}.${kind}`, String(Date.now()));

/**
 * The catalog of `kind` ("track" or "truck"): `{ kind, generated, items, stale, unreachable }`. The kept copy is used
 * while it is fresh (`force` asks anyway); `stale` says the kept copy is shown because mtm2.com could not be asked.
 */
export async function loadCatalog(kind, { force = false } = {}) {
  const file = `catalog-${kind}s.json`, etagFile = `catalog-${kind}s.etag`;
  const [keptText, keptEtag] = await Promise.all([kept(file), kept(etagFile)]);
  const fromKept = (extra = {}) => ({ ...parseCatalog(keptText, kind), stale: false, unreachable: false, ...extra });
  if (keptText && !force && Date.now() - checkedAt(kind) < RECHECK_MS) return fromKept();
  try {
    const version = parseCatalogVersion(await (await request(versionUrl(), { cache: "no-store" })).json());
    const etag = version[kind].etag;
    if (keptText && keptEtag === etag) { markChecked(kind); return fromKept(); }
    const text = await (await request(catalogUrl(kind), { cache: "no-store" })).text();
    const catalog = parseCatalog(text, kind);
    await keep(file, text);
    await keep(etagFile, etag);
    markChecked(kind);
    return { ...catalog, stale: false, unreachable: false };
  } catch (error) {
    if (keptText) return fromKept({ stale: true, unreachable: error instanceof Unreachable, error: error.message });
    throw error;
  }
}

/**
 * Download `item`'s file with progress (`onProgress({ done, total })`) and check it against the catalog: its size when
 * the server gives one, then its SHA-256. Returns the bytes.
 */
export async function downloadItem(item, { onProgress = () => {}, signal } = {}) {
  const response = await request(item.url, { signal, cache: "no-store" });
  const total = Number(response.headers.get("content-length")) || item.size || 0;
  const reader = response.body.getReader();
  const parts = [];
  let done = 0;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    parts.push(value);
    done += value.length;
    onProgress({ done, total });
  }
  const bytes = new Uint8Array(done);
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  if ((await sha256Hex(bytes)) !== item.sha256) throw new Error(msg("The download was damaged - try again."));
  return bytes;
}

/**
 * The PODs to install from a downloaded item, as `File`s named as the catalog lists them. A ZIP is opened
 * (shared/zip.js); an MTM2 Pack archive goes through `unpackM2pod` when one is given (`{ name, bytes }[]` back).
 */
export async function podsOfDownload(item, bytes, { unpackM2pod = null } = {}) {
  let files;
  if (item.format === "zip" || isZipName(item.url)) files = await podsInZip(bytes);
  else if (item.format === "m2pod") {
    if (!unpackM2pod) throw new Error(msg("This download is an MTM2 Pack archive, which this version cannot unpack yet - open it on mtm2.com."));
    files = await unpackM2pod(bytes);
  } else throw new Error(msg("The game can't install this one - open it on mtm2.com."));
  const { pods, missing } = matchDownload(item, files);
  if (missing.length) throw new Error(`This download does not contain ${missing.join(", ")}.`);
  return pods.map((pod) => new File([pod.bytes], pod.name));
}

const INSTALL_ID_KEY = "openmtm2.podmgr.install";

/** This browser's install id for the counter, made once and kept (CP4: a new one when the kept one is not valid). */
function installId() {
  try {
    let id = localStorage.getItem(INSTALL_ID_KEY);
    if (!isInstallId(id)) {
      id = newInstallId();
      localStorage.setItem(INSTALL_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/**
 * Tell mtm2.com's download counter about an install, as CP4 does: only after a fresh download passed its SHA-256
 * check, once more on a network failure, nothing without an install id. Its answer cannot be read here and is not
 * needed (a form POST needs no CORS to be sent).
 */
export function countInstall(item) {
  const id = installId();
  if (!id) return;
  const send = () => fetch(COUNT_URL, {
    method: "POST", mode: "no-cors", keepalive: true, cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: countBody(item, id),
  });
  send().catch(() => send().catch(() => {}));
}
