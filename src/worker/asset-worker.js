/*
  The asset worker: the install in OPFS, the mounted archives and the content catalogue.
  It also prepares tracks for drawing (track-build.js).

  Protocol (src/shared/worker-client.js): requests `{ id, type, payload }`, replies
  `{ id, ok, payload | error }`, unsolicited events `{ event, payload }`, and `{ ready: true }`
  once this module graph has loaded.
*/
import { VIDEOS_DIR, copyInstall, missingInstallArchives, readManifest, removeInstall, replaceVideos, syncInstall } from "./install-store.js";
import { installFreePack, readFreeManifest, removeFreePack } from "./free-pack-store.js";
import { readFile } from "../shared/opfs.js";
import { parseVideoLists } from "../game/videos.js";
import { addGameFolder, addPods, describeMounts, mountAll, reloadPodIni, removeAddons, removePod, setMountOrder } from "./addon-store.js";
import { buildCatalog } from "./catalog.js";
import { exportExtension, extensionCode, extensionSound, inspectExtensionFiles, installedExtensions } from "./extension-store.js";
import { manifestWithDefaults } from "../game/extensions/format.js";
import { buildJukeboxList } from "./jukebox-list.js";
import { gameFeatures, missingRoles } from "../install/game-content.js";
import { buildSky, buildTrackRender, transferablesOf } from "./track-build.js";
import { lenientKlp } from "../game/sound-model.js";
import { SOUND_EXTENSIONS, findSound, namedExtension, songStandIn, soundStem } from "./sound-file.js";
import { buildTruckPreview } from "./preview-build.js";
import { readEvoTrackPicture, readTrackPicture } from "./track-picture.js";
import { decodeTiff } from "../vendor/openphotex/texture/tiff.js";
import { loadingScreen } from "./screen-art.js";
import { truckEnvMap } from "./env-map.js";
import { loadCockpit, cockpitArt, raceColours } from "./cockpit-art.js";
import { buildCockpit3d, cockpitView } from "./cockpit3d.js";
import { createPaletteResolver } from "./palette-resolver.js";
import { loadEffectsArt } from "./effects-art.js";
import { decodeActPalette } from "../vendor/openphotex/texture/act.js";
import { decodeRawTexture } from "../vendor/openphotex/texture/raw.js";
import { parseKlp, parseMtmAmbientSounds } from "../vendor/openphotex/mtm/sound.js";
import { parseLoc } from "../vendor/openphotex/mtm/loc.js";
import { parseMod, renderMod } from "../vendor/openphotex/audio/mod.js";
import { parseMtmSun } from "../vendor/openphotex/mtm/sun.js";
import { parseTrn } from "../vendor/openphotex/mtm/trn.js";
import { decodeModel } from "./models.js";
import { FONT_SHEETS, parseBitmapFont } from "./bitmap-font.js";
import {
  hallReplayInfo, hallReplayInfos, listHallReplays, pruneHallReplays, readHallReplay, readUserData, readUserDataState, removeUserData, writeHallReplay, writeUserData,
} from "./user-data.js";
import { crcStart, crcUpdate } from "../net/vendor/mtmnet/track-crc.js";
import { replyError, sendWorkerFaults } from "../shared/worker-faults.js";
import { setHdTextureLimit } from "./art-texture.js";

/** RGBA pixels as PNG bytes, through an OffscreenCanvas; null where the worker has none. */
async function encodePng({ width, height, rgba }) {
  if (typeof OffscreenCanvas === "undefined") return null;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}

/** A reply whose buffers move to the main thread instead of being copied. */
const TRANSFER = Symbol("transfer");
function withTransfer(payload, transfer) {
  return { [TRANSFER]: transfer, payload };
}

/** `bytes` with a buffer of its own to transfer: a read's own (pod-index.js), else a copy of a view into a larger one. */
const ownBytes = (bytes) => (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice());

// Promises, so requests that arrive together share one mount and one catalogue; a reset sets them to null.
let vfs = null;
let catalog = null;
/** The jukebox's music, with the catalogue it was read from: read again once the catalogue is (the mounts changed). */
let jukebox = { catalog: null, list: null };
/** The extensions the mounts hold, with the file system they were read from (worker/extension-store.js). */
let extensions = { vfs: null, list: null };
/** Track checksums by archive key (trackChecksum); forgotten when the mounts change. */
const trackChecksums = new Map();

/** `pending`, forgotten if it fails while still current, so the next request tries again. */
async function settle(pending, forget) {
  try {
    return await pending;
  } catch (error) {
    forget(pending);
    throw error;
  }
}

function mounted() {
  // The base is an MTM2 install, the free pack (worker/free-pack-store.js), or both: the pack then fills in under it.
  vfs ??= Promise.all([readManifest(), readFreeManifest()]).then(([manifest, free]) => {
    if (!manifest && !free) throw new Error("No game install yet.");
    return mountAll(manifest, free);
  });
  return settle(vfs, (p) => { if (vfs === p) vfs = null; });
}

/** The mounts, and the records of the extensions in them, read once for each set of mounts. */
async function mountedExtensions() {
  const fs = await mounted();
  if (extensions.vfs !== fs) extensions = { vfs: fs, list: installedExtensions(fs.allMounts) };
  return { mounts: fs.allMounts, records: await settle(extensions.list, (p) => { if (extensions.list === p) extensions = { vfs: null, list: null }; }) };
}

/** The file system as a track of `scope` sees it (worker/vfs.js). */
const scoped = (vfs, scope) => (scope ? vfs.scoped(scope) : vfs);

const handlers = {
  /** `manifest` is the MTM2 install's, `freePack` the free pack's; either may be null, and with both null nothing is installed. */
  async installStatus() {
    const [manifest, freePack] = await Promise.all([readManifest(), readFreeManifest()]);
    return { installed: Boolean(manifest || freePack), manifest, freePack };
  },

  /**
   * What the mounted archives can do (install/game-content.js): `missing`, the roles the game cannot run without that no
   * archive fills, and `features`, what it can offer. Asked at start and again after every change of the mounts.
   */
  async gameContent() {
    const { allMounts } = await mounted();
    const names = allMounts.filter((m) => (m.family ?? "MTM") === "MTM").flatMap((m) => m.archive.entries.map((e) => e.normalizedName));
    return { missing: missingRoles(names), features: gameFeatures(names) };
  },

  /**
   * "Play now": the free pack described by `url` (the app's `assets/free/pack.json`) downloaded into OPFS, or brought
   * up to its version. Returns the pack's manifest.
   */
  async installFreePack({ url }) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
    const pack = await response.json();
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return installFreePack(pack, new URL(".", response.url || url).href,
      (progress) => self.postMessage({ event: "install-progress", payload: progress }));
  },

  async removeFreePack() {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    await removeFreePack();
    return true;
  },

  async install(request) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return copyInstall(request, (progress) => self.postMessage({ event: "install-progress", payload: progress }));
  },

  /** Reload POD.INI: the stored POD.INI applied again, every archive it lists mounted in its order (worker/addon-store.js). */
  async reloadPodIni() {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return reloadPodIni();
  },

  /** Change base install, from a folder picked again: mount what its POD.INI lists, copying only what changed. */
  async reloadInstall(request) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    const done = await syncInstall(request, (progress) => self.postMessage({ event: "install-progress", payload: progress }));
    // The new POD.INI's order for the install's archives, ahead of the added ones.
    await reloadPodIni();
    return done;
  },

  /**
   * The game's videos (game/videos.js): `{ lists, files }`, the `[Video]` lists of the install's EXTRAS.INI and the video
   * paths the install has. Empty when the folder had none.
   */
  async videoLists() {
    const manifest = await readManifest();
    const files = (manifest?.videos ?? []).filter((name) => name !== "EXTRAS.INI");
    const ini = await readFile(`${VIDEOS_DIR}/EXTRAS.INI`).then((f) => f.text()).catch(() => "");
    return { lists: parseVideoLists(ini), files };
  },

  /** Copy the game's videos into the install, or remove them with none given (install-store.js `replaceVideos`). */
  async installVideos({ videos = [] } = {}) {
    return replaceVideos(videos, (progress) => self.postMessage({ event: "install-progress", payload: progress }));
  },

  /** A video's bytes (`path` as `videoLists` gives it), or null. */
  async video({ path }) {
    const file = await readFile(`${VIDEOS_DIR}/${String(path).toUpperCase()}`).catch(() => null);
    if (!file) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    return withTransfer(bytes, [bytes.buffer]);
  },

  async uninstall() {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    await removeInstall();
    return true;
  },

  /** Remove every OpenMTM2 OPFS record. Preferences are cleared by the main thread. */
  async clearGameData() {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    await Promise.all([removeInstall(), removeFreePack(), removeAddons(), removeUserData()]);
    return true;
  },

  /** Add a game folder's archives (`{ label, files }`, as its POD.INI lists them) beside the install. */
  async addGameFolder(request) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return addGameFolder(request, (progress) => self.postMessage({ event: "install-progress", payload: progress }));
  },

  /** Add archives picked by hand: `{ files }`. */
  async addPods(request) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return addPods(request, (progress) => self.postMessage({ event: "install-progress", payload: progress }));
  },

  async removePod({ key }) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return removePod(key);
  },

  /** The mount order, as every mount key, first mounted first. */
  async setMountOrder({ keys }) {
    vfs = null;
    catalog = null;
    trackChecksums.clear();
    return setMountOrder(keys);
  },

  /**
   * Every mounted archive, in mount order (the POD manager), then the install's POD.INI entries whose files are not
   * there (`missing`, nothing of them mounted).
   */
  async podList() {
    const [mounts, missing] = await Promise.all([mounted().then(describeMounts), readManifest().then(missingInstallArchives).catch(() => [])]);
    return [...mounts, ...missing.map((name) => ({ key: `missing:${name}`, name, source: "Base MTM2 install", missing: true }))];
  },

  /** The imported extensions (docs/EXTENSIONS.md, "Imported extensions"), in mount order, unusable ones with their `problem`. */
  async extensions() {
    return (await mountedExtensions()).records;
  },

  /** The code of the extension `id`, or null when it has none. */
  async extensionCode({ id }) {
    const { mounts, records } = await mountedExtensions();
    return extensionCode(mounts, records, id);
  },

  /** The extension `id` alone in a POD, `{ name, bytes }`; `settings` given, they become its defaults. */
  async exportExtension({ id, settings = null }) {
    const { mounts, records } = await mountedExtensions();
    const pod = await exportExtension(mounts, records, id, settings && ((source, manifest) => manifestWithDefaults(source, manifest.settings, settings)));
    return withTransfer(pod, [pod.bytes.buffer]);
  },

  /** What the archives picked for an import hold, before any is added. */
  async inspectExtensions({ files }) {
    return inspectExtensionFiles(files);
  },

  /** `mtm1Apart`: also the MTM1 trucks that MTM2's shadow, as `MTM1:<file>` (Options, Advanced, "Keep MTM1 trucks apart"). */
  async catalog({ mtm1Apart = false } = {}) {
    catalog ??= mounted().then(buildCatalog);
    const all = await settle(catalog, (p) => { if (catalog === p) catalog = null; });
    return mtm1Apart ? all : { ...all, trucks: all.trucks.filter((truck) => !truck.apart) };
  },

  /**
   * The jukebox's music (worker/jukebox-list.js): every piece of music in the mounted archives, each once:
   * `[{ id, kind, stem, format, menu, tracks }]`.
   */
  async jukebox() {
    const { tracks } = await handlers.catalog();
    // Set at once, so requests that arrive together share one reading.
    if (jukebox.catalog !== catalog || !jukebox.list) jukebox = { catalog, list: mounted().then((view) => buildJukeboxList(view, tracks)) };
    const pending = jukebox.list;
    return settle(pending, (p) => { if (jukebox.list === p) jukebox = { catalog: null, list: null }; });
  },

  /** Everything needed to draw a track; `{ path }` is its SIT, e.g. "WORLD\\TPARK.SIT". */
  /** `scope` is the track's lookup family (the catalogue's `scope`), for a track of another game than MTM. */
  async trackRender({ path, scope, detailLevel, raceType, truckFiles, weather, lightWeather, mtm1, tileOverlap, visuals, smoothTiles, hdWeather, originalBackdrops, evoForest, sunShadows, waterfalls, waterfallDroplets, cp4Normals, txvAmbience, textureSide }) {
    setHdTextureLimit(textureSide);
    const build = await buildTrackRender(scoped(await mounted(), scope), path, { detailLevel, raceType, truckFiles, weather, lightWeather, mtm1, tileOverlap, visuals, smoothTiles, hdWeather, originalBackdrops, evoForest, sunShadows, waterfalls, waterfallDroplets, cp4Normals, txvAmbience,
      // Each part as it begins, for the loading screen's bar (ui/loading-board.js).
      progress: (text) => self.postMessage({ event: "load-progress", payload: { text } }) });
    return withTransfer(build, transferablesOf(build));
  },

  /** A truck's models and the mini garage for the Driver Check-in preview; `{ file }` is its TRK. */
  async truckPreview({ file, winner = false, textureSide }) {
    setHdTextureLimit(textureSide);
    const build = await buildTruckPreview(await mounted(), file, { winner });
    return withTransfer(build, transferablesOf(build));
  },

  /** A player's data file (profiles, Hall of Fame) as parsed JSON, or null when missing. */
  async userData({ key }) {
    return readUserData(key);
  },

  /** A player's data file along with whether it was readable; a missing file is healthy. */
  async userDataState({ key }) {
    return readUserDataState(key);
  },

  async saveUserData({ key, value }) {
    await writeUserData(key, value);
    return true;
  },

  async hallReplays() {
    return listHallReplays();
  },

  async hallReplayInfo({ id }) {
    return hallReplayInfo(id);
  },

  async hallReplayInfos() {
    return hallReplayInfos();
  },

  async readHallReplay({ id }) {
    const bytes = await readHallReplay(id);
    if (!bytes) return null;
    const own = ownBytes(bytes);
    return withTransfer(own, [own.buffer]);
  },

  async writeHallReplay({ id, bytes }) {
    await writeHallReplay(id, bytes);
    return true;
  },

  async pruneHallReplays({ keep }) {
    return pruneHallReplays(keep);
  },

  /** A `UI\\*.BMP` as raw bytes (browsers show BMP natively), or null. */
  async uiImage({ name }) {
    if (!/^[A-Za-z0-9_-]+$/.test(String(name))) throw new Error(`Bad image name "${name}"`);
    const bytes = await (await mounted()).read(`UI\\${name.toUpperCase()}.BMP`);
    if (!bytes) return null;
    const own = ownBytes(bytes);
    return withTransfer(own, [own.buffer]);
  },

  /**
   * A track's picture for the Races screen (worker/track-picture.js): `{ bytes, type }` from the PNG, TGA or BMP with
   * the stem its SIT names, in that order, or null. A TGA is sent as a PNG, which a browser can show.
   */
  async trackPicture({ name }) {
    const vfs = await mounted();
    const picture = await readTrackPicture((path) => vfs.read(path), name, { encode: encodePng });
    if (!picture) return null;
    const own = ownBytes(picture.bytes);
    return withTransfer({ bytes: own, type: picture.type }, [own.buffer]);
  },

  /** A 4x4 Evolution track's own picture, `ART\\<stem>.TIF` in its game's archives, as a PNG (worker/track-picture.js). */
  async evoTrackPicture({ game, stem }) {
    const picture = await readEvoTrackPicture(await mounted(), game, stem, { encode: encodePng, decode: decodeTiff });
    if (!picture) return null;
    const own = ownBytes(picture.bytes);
    return withTransfer({ bytes: own, type: picture.type }, [own.buffer]);
  },

  /** A `UI\\*.TXT` (the About screen's LEGAL.TXT) as text with CRLF kept, or null. */
  async uiText({ name }) {
    if (!/^[A-Za-z0-9_-]+$/.test(String(name))) throw new Error(`Bad text name "${name}"`);
    const bytes = await (await mounted()).read(`UI\\${name.toUpperCase()}.TXT`);
    return bytes ? new TextDecoder("latin1").decode(bytes) : null;
  },

  /**
   * A track's network checksum (MONSTER_EXE_ANALYSIS.md 14.2, packet 0x25): CRC-32/MPEG-2 over the whole POD that holds
   * `WORLD\\<sit>`, -1 when none does. Kept per archive, as the game keeps it.
   */
  async trackChecksum({ sit }) {
    const hit = (await mounted()).find(`WORLD\\${String(sit).toUpperCase()}`);
    if (!hit?.mount.blob) return -1;
    const key = hit.mount.key ?? hit.mount.name;
    if (!trackChecksums.has(key)) {
      trackChecksums.set(key, (async () => {
        const blob = await hit.mount.blob();
        let crc = crcStart();
        const CHUNK = 4 << 20;
        for (let at = 0; at < blob.size; at += CHUNK) crc = crcUpdate(crc, new Uint8Array(await blob.slice(at, at + CHUNK).arrayBuffer()));
        return crc;
      })().catch((err) => { trackChecksums.delete(key); throw err; }));
    }
    return trackChecksums.get(key);
  },

  /** The mounted tournaments (`TOURNEY\\*.TRN`): `[{ path, trn, description }]`, the description from the text file the TRN names. */
  async tournaments() {
    const vfs = await mounted(), out = [], seen = new Set();
    for (const { path } of vfs.list(".TRN")) {
      const key = path.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const trn = parseTrn(await vfs.read(path));
      if (!trn) continue;
      const text = trn.descriptionFile ? await vfs.read(`TOURNEY\\${trn.descriptionFile.toUpperCase()}`) : null;
      const said = text ? new TextDecoder("latin1").decode(text) : "";
      out.push({ path, trn, description: (said.includes("\x1a") ? said.slice(0, said.indexOf("\x1a")) : said).replace(/\r\n?/g, "\n").trim() });
    }
    return out;
  },

  /** A track's SIT as text (`path` and `scope`, the catalog's: two games may each have a file of that name), for a saved race (game/saved-race.js); null when it is not mounted. */
  async trackSit({ path, scope }) {
    const bytes = await scoped(await mounted(), scope).read(String(path).toUpperCase());
    return bytes ? new TextDecoder("latin1").decode(bytes) : null;
  },

  /** A track's description (`WORLD\\<name>`, the SIT's "Track Description .TXT file") as text, or null. */
  async trackText({ name }) {
    if (!/^[A-Za-z0-9_.-]+$/.test(String(name))) throw new Error(`Bad text name "${name}"`);
    const bytes = await (await mounted()).read(`WORLD\\${name.toUpperCase()}`);
    if (!bytes) return null;
    // A DOS text file: a Ctrl+Z ends it.
    const text = new TextDecoder("latin1").decode(bytes);
    return (text.includes("\x1a") ? text.slice(0, text.indexOf("\x1a")) : text).replace(/\r\n?/g, "\n").trim();
  },

  /** The cockpit art and the finder (worker/cockpit-art.js), darkened for `weather` in the colours of the track at `path`, or null. */
  async cockpit({ weather = 0, path = null, scope } = {}) {
    const vfs = await mounted();
    const race = weather && path ? await raceColours(scoped(vfs, scope), path) : null;
    const art = await loadCockpit(vfs, { weather, race });
    if (!art) return null;
    const buffers = [];
    const collect = (value) => { if (value?.rgba) buffers.push(value.rgba.buffer); else if (value && typeof value === "object") Object.values(value).forEach(collect); };
    collect(art);
    return withTransfer(art, buffers);
  },

  /** The weather and water effect art (worker/effects-art.js). */
  async effectsArt() {
    const art = await loadEffectsArt(await mounted());
    const buffers = [];
    const collect = (value) => { if (value?.rgba) buffers.push(value.rgba.buffer); else if (value && typeof value === "object") Object.values(value).forEach(collect); };
    collect(art);
    return withTransfer(art, buffers);
  },

  /**
   * The dashboard needle (`MODELS\\NEEDLE.BIN`, from UI.POD) as flat 2D shapes: `[{ color, points }]`
   * with `points` the x, y of each triangle's corners, y up, the tip along +y; or null.
   */
  async needle() {
    const bytes = await (await mounted()).read("MODELS\\NEEDLE.BIN");
    const model = bytes && decodeModel(bytes, "NEEDLE.BIN");
    if (!model?.meshes.length) return null;
    return model.meshes.map((m) => ({
      color: (m.color ?? 0xffffff) & 0xffffff,
      points: Array.from({ length: m.positions.length / 3 }, (_, n) => [m.positions[n * 3], m.positions[n * 3 + 1]]),
    }));
  },

  /**
   * The sun's lens flare (`DATA\\SUN.TXT`) with its textures decoded: `{ masterRadius, layers, rays,
   * textures: { SUN06: { width, height, rgba } } }`, or null when the install lacks the file.
   */
  async flare() {
    const vfs = await mounted();
    const text = await vfs.read("DATA\\SUN.TXT");
    if (!text) return null;
    const sun = parseMtmSun(text);
    const names = new Set(sun.layers.map((l) => l.texture.replace(/\.raw$/i, "").toUpperCase()));
    names.add("SUN02");
    names.add("MOON");
    const textures = {};
    for (const name of names) {
      const raw = await vfs.read(`ART\\${name}.RAW`), act = await vfs.read(`ART\\${name}.ACT`);
      const palette = act && decodeActPalette(act);
      if (!raw || !palette) continue;
      try {
        const image = decodeRawTexture(raw, palette, { cutout: name === "MOON" });
        textures[name] = { width: image.width, height: image.height, rgba: image.rgba };
      } catch { /* a texture that does not decode is left out */ }
    }
    return withTransfer({ masterRadius: sun.masterRadius, layers: sun.layers, rays: sun.rays, textures },
      Object.values(textures).map((t) => t.rgba.buffer));
  },

  /**
   * A tracker module (`MUSIC\\<name>.MOD`, or SOUND\\) played through into stereo PCM:
   * `{ sampleRate, left, right, loopStartFrame }`, or null. The page loops it.
   */
  async mod({ name }) {
    if (!/^[A-Za-z0-9_-]+$/.test(String(name).replace(/\.mod$/i, ""))) throw new Error(`Bad module name "${name}"`);
    const stem = name.replace(/\.mod$/i, "").toUpperCase();
    const vfs = await mounted();
    const bytes = (await vfs.read(`MUSIC\\${stem}.MOD`)) ?? (await vfs.read(`SOUND\\${stem}.MOD`));
    const song = bytes && parseMod(bytes);
    if (!song) return null;
    const out = renderMod(song, { sampleRate: 44100 });
    return withTransfer(out, [out.left.buffer, out.right.buffer]);
  },

  /**
   * A sound by name (sound-file.js): `SOUND\\<name>.OGG`, `.MP3` or `.WAV`, with its `.KLP` loop points:
   * `{ name, bytes, format, sourceRate, klp }`, or null. `only: "WAV"` skips the replacements. A classic MTM2 song no
   * archive has plays OpenMTM2's stand-in (sound-file.js `songStandIn`).
   */
  async sound({ name, only = null }) {
    // One of an imported extension's own (`EXT:<id>:<sound>`, worker/imported-mutators.js `effects`).
    const own = /^EXT:([A-Z0-9-]+):([A-Z0-9-]+)$/i.exec(String(name));
    if (own) {
      const { mounts, records } = await mountedExtensions();
      const bytes = await extensionSound(mounts, records, own[1].toLowerCase(), own[2].toLowerCase());
      if (!bytes) return null;
      const copy = ownBytes(bytes).buffer;
      return withTransfer({ name, bytes: copy, format: "wav", sourceRate: null, klp: null }, [copy]);
    }
    if (!/^[A-Za-z0-9_.-]+$/.test(String(name))) throw new Error(`Bad sound name "${name}"`);
    if (only !== null && !SOUND_EXTENSIONS.includes(only)) throw new Error(`Bad sound format "${only}"`);
    const stem = soundStem(name);
    const vfs = await mounted();
    let found = await findSound(vfs, stem, { only, prefer: namedExtension(name) });
    // A classic song no archive has: OpenMTM2's own stand-in (sound-file.js songStandIn).
    let from = stem;
    if (!found && songStandIn(stem) && only !== "WAV") {
      from = songStandIn(stem);
      found = await findSound(vfs, from, { only });
    }
    if (!found) return null;
    const klp = await vfs.read(`SOUND\\${from}.KLP`);
    const copy = ownBytes(found.bytes).buffer;
    return withTransfer({ name: stem, bytes: copy, format: found.format, sourceRate: found.sourceRate, klp: klp ? parseKlp(klp) ?? lenientKlp(klp) : null }, [copy]);
  },

  /** A level's ambient sounds (`DATA\\SOUNDnnn.TXT`), or null. */
  async ambience({ number }) {
    const bytes = await (await mounted()).read(`DATA\\SOUND${String(Number(number)).padStart(3, "0")}.TXT`);
    return bytes ? parseMtmAmbientSounds(bytes) : null;
  },

  /** The `.LOC` message tables in the install: `[{ path }]`. */
  async locFiles() {
    return (await mounted()).list(".LOC").map(({ path }) => ({ path }));
  },

  /** One `.LOC` parsed into `[{ tag, text }]`, or null. */
  async loc({ path }) {
    const bytes = await (await mounted()).read(path);
    return bytes ? parseLoc(bytes) : null;
  },

  /** One of the game's bitmap fonts by stem ("FNT1_480"): its glyph boxes and a 0/255 mask. */
  async font({ stem }) {
    const size = FONT_SHEETS[stem];
    if (!size) throw new Error(`Unknown font "${stem}"`);
    const raw = await (await mounted()).read(`ART\\${stem}.RAW`);
    if (!raw) return null;
    const font = parseBitmapFont(raw, size[0], size[1]);
    const reply = { ...font, glyphs: [...font.glyphs] };
    return withTransfer(reply, [font.mask.buffer]);
  },

  /** A track's sky for another weather, `{ name, width, height, rgba }` or null. */
  async sky({ path, scope, weather, mtm1, hdWeather, txvAmbience }) {
    const sky = await buildSky(scoped(await mounted(), scope), path, weather, mtm1, { hdWeather, txvAmbience });
    return sky ? withTransfer(sky, [sky.rgba.buffer]) : null;
  },

  /** The texture MTM2 mirrors on a truck's body in `weather` (worker/env-map.js), `{ width, height, rgba }` or null. */
  async envMap({ weather = 0 } = {}) {
    const image = await truckEnvMap(await mounted(), weather);
    return image ? withTransfer(image, [image.rgba.buffer]) : null;
  },

  /** The race loading screen, `{ width, height, rgba }` or null. */
  async loadingScreen({ raceType } = {}) {
    const image = await loadingScreen(await mounted(), { raceType });
    return image ? withTransfer(image, [image.rgba.buffer]) : null;
  },

  /** The headset cab's dashboard panel and gauge layout (cockpit-art.js `cockpitArt`), or null. */
  async cockpitPanel() {
    const art = await cockpitArt(await mounted());
    return art ? withTransfer(art, [art.panel.rgba.buffer]) : null;
  },

  /** Community Patch 4's 3D cockpit for a truck (worker/cockpit3d.js), or null where it keeps the 2D cockpit. */
  async cockpit3d({ truck } = {}) {
    const vfs = await mounted();
    const built = await buildCockpit3d(vfs, truck, createPaletteResolver(cockpitView(vfs), "MTM2", null));
    return built ? withTransfer(built, transferablesOf(built)) : null;
  },
};

self.addEventListener("message", async ({ data }) => {
  const { id, type, payload } = data ?? {};
  const handler = handlers[type];
  try {
    if (!handler) throw new Error(`Unknown request "${type}"`);
    const result = await handler(payload);
    if (result && typeof result === "object" && TRANSFER in result) {
      self.postMessage({ id, ok: true, payload: result.payload }, result[TRANSFER]);
    } else {
      self.postMessage({ id, ok: true, payload: result });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message ?? String(err), ...replyError(err) });
  }
});

sendWorkerFaults(self);
self.postMessage({ ready: true });
