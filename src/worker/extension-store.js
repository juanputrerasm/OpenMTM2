/*
  The extensions the mounted archives hold (docs/EXTENSIONS.md, "Imported extensions"): `EXT\<folder>\EXT.JSON` and
  the files beside it, always from the archive that holds the manifest. The format's rules are
  game/extensions/format.js.
*/
import { readManifest } from "../game/extensions/format.js";
import { msg } from "../game/strings.js";
import { writePod1 } from "../vendor/openphotex/pod/write.js";
import { indexPodFile, readPodEntryBytes } from "./pod-index.js";

const MANIFEST = /^ext\/([a-z0-9]{1,8})\/ext\.json$/i;
/** More than any manifest, code or table of words needs: a file past it is not read. */
const MOST_BYTES = 2 * 1024 * 1024;
const pathOf = (entry) => entry.normalizedName.replace(/\\/g, "/");
const inFolder = (archive, folder) => archive.entries.filter((e) => pathOf(e).toLowerCase().startsWith(`ext/${folder}/`));
const fileIn = (archive, folder, name) => archive.entries.find((e) => pathOf(e).toLowerCase() === `ext/${folder}/${name}`) ?? null;

async function readText(mount, entry) {
  if (!entry || entry.length > MOST_BYTES) return null;
  // `TextDecoder` drops a byte order mark, which the format does not allow but editors add.
  return new TextDecoder().decode(await mount.readEntry(entry));
}

/** The extensions of one archive, `{ name, archive, readEntry }`, in its directory's order. */
export async function extensionsInArchive(mount) {
  const found = [];
  for (const entry of mount.archive.entries) {
    const folder = MANIFEST.exec(pathOf(entry))?.[1].toLowerCase();
    if (!folder) continue;
    const read = readManifest(await readText(mount, entry) ?? ""), code = fileIn(mount.archive, folder, "main.js");
    if (!read.problem && code?.length > MOST_BYTES) read.problem = [msg("Its MAIN.JS is too large.")];
    found.push({
      id: read.manifest?.id ?? null, folder, manifest: read.manifest, problem: read.problem, hiddenBy: null,
      hasCode: !!code, words: await readText(mount, fileIn(mount.archive, folder, "lang.json")),
    });
  }
  return found;
}

/**
 * Every extension of the mounts, in mount order, each with the archive it came from (`pod`) and how many of the
 * archive's files are not its own (`otherFiles`). A second copy of an id names the archive of the one that is used.
 */
export async function installedExtensions(mounts) {
  const out = [], first = new Map();
  for (const mount of mounts) {
    for (const found of await extensionsInArchive(mount)) {
      if (found.id && !found.problem) {
        if (first.has(found.id)) found.hiddenBy = first.get(found.id);
        else first.set(found.id, mount.name);
      }
      out.push({
        ...found, pod: { key: mount.key, name: mount.name, removable: !!mount.removable && !mount.install },
        otherFiles: mount.archive.entries.length - inFolder(mount.archive, found.folder).length,
      });
    }
  }
  return out;
}

/** The mount and record of the copy of `id` that is used. */
async function used(mounts, records, id) {
  const record = records.find((r) => r.id === id && !r.problem && !r.hiddenBy);
  const mount = record && mounts.find((m) => m.key === record.pod.key);
  if (!mount) throw new Error(`No extension "${id}".`);
  return { record, mount };
}

/** An extension's `MAIN.JS`, or null when it has none. */
export async function extensionCode(mounts, records, id) {
  const { record, mount } = await used(mounts, records, id);
  return readText(mount, fileIn(mount.archive, record.folder, "main.js"));
}

/** One of an extension's sounds by the name its manifest gives it: the WAV's bytes, or null. */
export async function extensionSound(mounts, records, id, name) {
  const { record, mount } = await used(mounts, records, id);
  const file = Object.hasOwn(record.manifest.sounds, name) ? fileIn(mount.archive, record.folder, record.manifest.sounds[name].toLowerCase()) : null;
  return file && file.length <= MOST_BYTES ? mount.readEntry(file) : null;
}

/** An extension alone in a POD1, with `manifestText` in place of its EXT.JSON when given: `{ name, bytes }`. */
export async function exportExtension(mounts, records, id, withManifest = null) {
  const { record, mount } = await used(mounts, records, id);
  const entries = [];
  for (const entry of inFolder(mount.archive, record.folder)) {
    let data = await mount.readEntry(entry);
    if (withManifest && pathOf(entry).toLowerCase().endsWith("/ext.json")) data = new TextEncoder().encode(withManifest(new TextDecoder().decode(data), record.manifest));
    entries.push({ name: pathOf(entry).toUpperCase().replace(/\//g, "\\"), data });
  }
  // The archive's comment holds the game's own characters only.
  const comment = record.manifest.name.replace(/[^\x20-\x7e]/g, "").slice(0, 60).trim() || record.id;
  return { name: `${record.folder.toUpperCase()}.POD`, bytes: writePod1(comment, entries) };
}

/** What picked files hold, before any is added: `[{ file, extensions, otherFiles }]`, or `error` for one that does not open. */
export async function inspectExtensionFiles(files) {
  return Promise.all(files.map(async (file) => {
    try {
      const archive = await indexPodFile(file);
      const extensions = await extensionsInArchive({ archive, readEntry: (entry) => readPodEntryBytes(file, entry) });
      const own = extensions.reduce((n, e) => n + inFolder(archive, e.folder).length, 0);
      return { file: file.name, extensions, otherFiles: archive.entries.length - own };
    } catch (error) {
      return { file: file.name, extensions: [], otherFiles: 0, error: error.message };
    }
  }));
}
