/*
  The free pack, as kept in OPFS (asset worker only): OpenMTM2's own content, which lets the game run with no MTM2
  installed (docs/STANDALONE_ASSETS.md, "Free pack").

    free/<NAME>            each archive of the pack, as the app serves it (assets/free/<NAME>)
    free/manifest.json     written last: the pack's version and its archives

  The app describes its pack in `assets/free/pack.json`: `{ format: 1, version, files: [{ name, size, sha1 }] }`. "Play
  now" downloads each archive into OPFS, checks its size and SHA-1, then writes the manifest; a newer version is
  downloaded again in the same way, archives whose hash has not changed kept as they are.

  The pack is mounted before every other archive and stays there (worker/addon-store.js `mountAll`): OpenMTM2's own
  content answers first, file by file, and a retail install, the trial or an added POD fills in what the pack lacks
  (their own tracks and trucks, the classic skin's art). Its 3D cockpit is the exception: another archive's takes its
  place (worker/cockpit3d.js `cockpitView`).
*/
import { readFile, readTextFile, removePath, writeBytesToFile } from "../shared/opfs.js";
import { indexPodFile, readPodEntryBytes } from "./pod-index.js";
import { copyFile } from "./install-store.js";

export const FREE_DIR = "free";
const MANIFEST = `${FREE_DIR}/manifest.json`;
export const PACK_FORMAT = 1;

/** An archive name the pack may use: a plain file name, so nothing is written outside `free/`. */
const SAFE_NAME = /^[A-Z0-9_-]{1,32}\.POD$/;

/** A `pack.json` checked: its archives with upper-case names, or an Error explaining what is wrong. */
export function checkPackDescription(pack) {
  if (pack?.format !== PACK_FORMAT) return new Error("The free pack's description is not one this version reads.");
  if (typeof pack.version !== "string" || !pack.version) return new Error("The free pack's description has no version.");
  if (!Array.isArray(pack.files) || !pack.files.length) return new Error("The free pack's description lists no archives.");
  const files = [];
  for (const f of pack.files) {
    const name = String(f?.name ?? "").toUpperCase();
    if (!SAFE_NAME.test(name)) return new Error(`The free pack names an archive "${f?.name}" it may not.`);
    if (!Number.isInteger(f.size) || f.size <= 0) return new Error(`The free pack gives ${name} no size.`);
    if (!/^[0-9a-f]{40}$/.test(String(f.sha1 ?? ""))) return new Error(`The free pack gives ${name} no SHA-1.`);
    files.push({ name, size: f.size, sha1: f.sha1 });
  }
  return { version: pack.version, files };
}

export async function readFreeManifest() {
  try {
    const manifest = JSON.parse(await readTextFile(MANIFEST));
    return manifest?.format === PACK_FORMAT ? manifest : null;
  } catch {
    return null;
  }
}

/** SHA-1 of a Blob, hex. */
async function sha1Of(blob) {
  const digest = await crypto.subtle.digest("SHA-1", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Download the pack `pack` (a `pack.json`, parsed) from `baseUrl` (the folder that holds it) into OPFS. Archives already
 * there with the same SHA-1 stay; others are fetched and checked. Returns the new manifest.
 * @param {(progress: { copied: number, total: number, name: string }) => void} onProgress
 */
export async function installFreePack(pack, baseUrl, onProgress = () => {}, { download = copyFile } = {}) {
  const checked = checkPackDescription(pack);
  if (checked instanceof Error) throw checked;
  const old = await readFreeManifest();
  const had = new Map((old?.files ?? []).map((f) => [f.name, f]));
  // No manifest while the copy runs: an interrupted download reads as no pack, not a broken one.
  await removePath(MANIFEST);
  const fetchList = checked.files.filter((f) => had.get(f.name)?.sha1 !== f.sha1);
  const total = fetchList.reduce((sum, f) => sum + f.size, 0);
  let copied = 0;
  for (const f of fetchList) {
    const path = `${FREE_DIR}/${f.name}`;
    await download({ url: new URL(f.name, baseUrl).href, size: f.size }, path, (bytes) => {
      copied += bytes;
      onProgress({ copied, total, name: f.name });
    });
    const got = await sha1Of(await readFile(path));
    if (got !== f.sha1) {
      await removePath(path);
      throw new Error(`${f.name} of the free pack did not arrive whole (its SHA-1 is ${got}).`);
    }
  }
  const wanted = new Set(checked.files.map((f) => f.name));
  for (const name of had.keys()) if (!wanted.has(name)) await removePath(`${FREE_DIR}/${name}`);
  const manifest = { format: PACK_FORMAT, version: checked.version, files: checked.files, installedAt: new Date().toISOString() };
  await writeBytesToFile(MANIFEST, new TextEncoder().encode(JSON.stringify(manifest, null, 2)));
  return manifest;
}

export async function removeFreePack() {
  await removePath(FREE_DIR);
}

/** The pack's archives as mounts, in the pack's order. An archive that does not open is left out. */
export async function freeMounts(manifest) {
  if (!manifest) return [];
  const mounts = await Promise.all(manifest.files.map(async ({ name, size }) => {
    try {
      const file = await readFile(`${FREE_DIR}/${name}`);
      const archive = await indexPodFile(file);
      return {
        key: `free:${name}`, name, archive, readEntry: (entry) => readPodEntryBytes(file, entry), blob: () => file,
        family: "MTM", game: "MTM2", source: "OpenMTM2 free pack", size, removable: false, free: true,
      };
    } catch { return null; }
  }));
  return mounts.filter(Boolean);
}

/** `mounts` with the free pack's moved before all the others, each group in its own order. */
export const freePackFirst = (mounts) => [...mounts.filter((m) => m.free), ...mounts.filter((m) => !m.free)];
