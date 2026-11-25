/*
  A VFS (src/worker/vfs.js) that writes down every path asked of it, found or not. The closure check runs the game's
  own loaders through it and reads the misses back.

  Loaders probe: a texture is asked for as PNG, then TGA, then RAW; a sound as OGG, MP3, then WAV, with a KLP beside it.
  So a miss counts only when no other spelling of the same directory and stem was found (`realMisses`).
*/
import { normalizePodPath } from "../../../src/vendor/openphotex/pod/paths.js";

export function recordingVfs(vfs) {
  const asked = new Map(); // normalised path -> found (boolean)
  const note = (path, found) => {
    const key = normalizePodPath(path);
    asked.set(key, asked.get(key) || found);
  };
  const wrap = (view) => {
    const out = Object.create(view);
    out.find = (path) => { const hit = view.find(path); note(path, !!hit); return hit; };
    out.read = async (path) => { const bytes = await view.read(path); note(path, bytes != null); return bytes; };
    out.scoped = (family) => wrap(view.scoped(family));
    out.preferGame = (game) => wrap(view.preferGame(game));
    out.preferMount = (name) => wrap(view.preferMount(name));
    return out;
  };
  const root = wrap(vfs);
  return {
    vfs: root,
    asked,
    /** Paths asked and never found, with no other extension of the same stem found either. */
    realMisses() {
      const foundStems = new Set();
      for (const [path, found] of asked) if (found) foundStems.add(stemKey(path));
      return [...asked].filter(([path, found]) => !found && !foundStems.has(stemKey(path))).map(([path]) => path).sort();
    },
  };
}

/** The spellings a loader tries in turn for one file: an image's, a sound's. Any other extension stands alone. */
const ALTERNATIVES = { PNG: "image", TGA: "image", BMP: "image", RAW: "image", OGG: "sound", MP3: "sound", WAV: "sound" };

/** `ART\FOO.RAW` and `ART\FOO.PNG` share a key; `ART\FOO.ACT` and `ART\FOO_N.PNG` have their own. */
const stemKey = (path) => {
  const m = /^(.*)\.([^.\\]*)$/.exec(path);
  if (!m) return path;
  return `${m[1]}|${ALTERNATIVES[m[2]] ?? m[2]}`;
};
