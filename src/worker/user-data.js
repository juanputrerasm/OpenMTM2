/*
  The player's own data in OPFS (`userdata/<key>.json`): driver profiles, the Hall of Fame and the Hall of Fame's
  saved replays (`userdata/hall-replays/<id>.rpl`). Kept apart from the install, so "Change base install" does not
  touch it.
*/
import { getOpfsRoot, readTextFile, removePath } from "../shared/opfs.js";
import { conditionDifficulty, conditionPhysics, parseConditions } from "../game/race-conditions.js";

const DIR = "userdata";
const REPLAYS = "hall-replays";
const validKey = (key) => /^[a-z0-9-]+$/.test(String(key));

/** The parsed JSON for `key` and whether the file was healthy (missing is healthy; unreadable JSON is not). */
export async function readUserDataState(key) {
  if (!validKey(key)) throw new Error(`Bad data key "${key}"`);
  try {
    const text = await readTextFile(`${DIR}/${key}.json`);
    try {
      return { value: JSON.parse(text), healthy: true };
    } catch {
      return { value: null, healthy: false };
    }
  } catch (error) {
    if (error?.name === "NotFoundError") return { value: null, healthy: true };
    return { value: null, healthy: false };
  }
}

export async function readUserData(key) {
  return (await readUserDataState(key)).value;
}

export async function writeUserData(key, value) {
  if (!validKey(key)) throw new Error(`Bad data key "${key}"`);
  await writeBytes(`${DIR}/${key}.json`, new TextEncoder().encode(JSON.stringify(value)));
}

export async function removeUserData() {
  await removePath(DIR);
}

async function directory(parts, create = false) {
  let current = await getOpfsRoot();
  for (const part of parts) current = await current.getDirectoryHandle(part, { create });
  return current;
}

async function replayDirectory(create = false) {
  try {
    return await directory([DIR, REPLAYS], create);
  } catch (error) {
    if (!create && error?.name === "NotFoundError") return null;
    if (!create) return null;
    throw error;
  }
}

async function writeBytes(path, bytes) {
  const parts = path.split("/");
  const name = parts.pop();
  let dir = await getOpfsRoot();
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(bytes);
  await writable.close();
}

function dataBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new TextEncoder().encode(String(value ?? ""));
}

async function replayHandle(id, create = false) {
  if (!validKey(id)) throw new Error(`Bad replay key "${id}"`);
  const dir = await replayDirectory(create);
  if (!dir) return null;
  try {
    return await dir.getFileHandle(`${id}.rpl`, { create });
  } catch (error) {
    if (!create && (error?.name === "NotFoundError" || error?.name === "TypeMismatchError")) return null;
    throw error;
  }
}

/** Every Hall of Fame replay id present in `userdata/hall-replays/`, sorted. */
export async function listHallReplays() {
  const dir = await replayDirectory(false);
  if (!dir) return [];
  const out = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle?.kind && handle.kind !== "file") continue;
    if (!/\.rpl$/i.test(name)) continue;
    const id = name.slice(0, -4);
    if (validKey(id)) out.push(id);
  }
  return out.sort();
}

export async function hallReplayExists(id) {
  return !!(await replayHandle(id, false));
}

/** Write a Hall of Fame replay file; an existing file is never overwritten. */
export async function writeHallReplay(id, bytes) {
  if (!validKey(id)) throw new Error(`Bad replay key "${id}"`);
  const dir = await replayDirectory(true);
  try {
    await dir.getFileHandle(`${id}.rpl`, { create: false });
    throw new Error(`${id}.rpl: replay already exists`);
  } catch (error) {
    if (error?.name !== "NotFoundError") throw error;
  }
  const handle = await dir.getFileHandle(`${id}.rpl`, { create: true });
  const writable = await handle.createWritable();
  await writable.write(dataBytes(bytes));
  await writable.close();
}

export async function readHallReplay(id) {
  const handle = await replayHandle(id, false);
  if (!handle) return null;
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

/** The saved replay's header weather and trailing conditions, read from its ends without parsing every record. */
export async function hallReplayInfo(id) {
  const handle = await replayHandle(id, false);
  if (!handle) return null;
  const file = await handle.getFile();
  const size = file.size;
  const head = new Uint8Array(await file.slice(0, Math.min(1024, size)).arrayBuffer());
  const lines = new TextDecoder("latin1").decode(head).split(/\r?\n|\r/).map((line) => line.trim());
  if (lines[0] !== "demoLevel") return null;
  if (lines[2] !== "weather") return null;
  const weatherValue = Number(lines[3]);
  if (!Number.isFinite(weatherValue)) return null;
  const weather = Math.max(0, Math.trunc(weatherValue));
  const tailSize = Math.min(64 * 1024, size);
  const tail = new Uint8Array(await file.slice(size - tailSize, size).arrayBuffer());
  const conditions = parseConditions(new TextDecoder("latin1").decode(tail));
  return {
    weather,
    physics: conditions ? conditionPhysics(conditions) : null,
    difficulty: conditions ? conditionDifficulty(conditions) : null,
  };
}

/** Every readable Hall of Fame replay's metadata, by id (damaged files are left out). */
export async function hallReplayInfos() {
  const out = {};
  for (const id of await listHallReplays()) {
    const info = await hallReplayInfo(id);
    if (info) out[id] = info;
  }
  return out;
}

/** Delete `.rpl` files in `hall-replays` whose id is not in `keep`; other files are left alone. */
export async function pruneHallReplays(keep = []) {
  const keys = new Set((Array.isArray(keep) ? keep : []).filter(validKey));
  const dir = await replayDirectory(false);
  if (!dir) return [];
  const removed = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle?.kind && handle.kind !== "file") continue;
    if (!/\.rpl$/i.test(name)) continue;
    const id = name.slice(0, -4);
    if (!validKey(id) || keys.has(id)) continue;
    try {
      await dir.removeEntry(name);
      removed.push(id);
    } catch {
      // A file that could not be removed stays as a recoverable orphan.
    }
  }
  return removed.sort();
}
