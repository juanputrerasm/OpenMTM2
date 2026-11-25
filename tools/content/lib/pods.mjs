/*
  POD files on disk for the content tools (docs/STANDALONE_ASSETS.md, "Free pack"): opened with the vendored
  OpenPhotex, hashed entry by entry, and mounted in the game's own VFS (src/worker/vfs.js) exactly as the asset
  worker mounts OPFS.
*/
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parsePod } from "../../../src/vendor/openphotex/pod/parse.js";
import { readPodEntry } from "../../../src/vendor/openphotex/pod/lookup.js";
import { createVfs } from "../../../src/worker/vfs.js";

/** SHA-1 of bytes, hex. */
export const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");

/** One POD from disk: `{ path, name, bytes, archive, read(entry) }`. `name` is the file name upper-cased. */
export function openPod(path) {
  return podFromBytes(basename(path), new Uint8Array(readFileSync(path)), path);
}

/** The same for bytes in memory; `path` defaults to the name. */
export function podFromBytes(name, bytes, path = name) {
  const archive = parsePod(bytes);
  return { path, name: String(name).toUpperCase(), bytes, archive, read: (entry) => readPodEntry(bytes, entry) };
}

/** Every `.POD` (and `.EPD`) directly in `dir`, sorted by name. Unreadable files are skipped with a warning. */
export function podsInDir(dir, { warn = () => {} } = {}) {
  const out = [];
  for (const file of readdirSync(dir).sort()) {
    if (!/\.(pod|epd)$/i.test(file)) continue;
    const path = join(dir, file);
    if (!statSync(path).isFile()) continue;
    try { out.push(openPod(path)); } catch (err) { warn(`${path}: ${err.message}`); }
  }
  return out;
}

/** A map from entry SHA-1 to every `{ pod, entry }` holding those bytes, over `pods`. */
export function hashIndex(pods) {
  const index = new Map();
  for (const pod of pods) {
    for (const entry of pod.archive.entries) {
      const key = sha1(pod.read(entry));
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ pod: pod.name, entry: entry.name });
    }
  }
  return index;
}

/** The game's VFS over `pods`, first mount winning, as the asset worker builds it. */
export function vfsOf(pods) {
  return createVfs(pods.map((pod) => ({ name: pod.name, archive: pod.archive, readEntry: async (entry) => pod.read(entry) })));
}
