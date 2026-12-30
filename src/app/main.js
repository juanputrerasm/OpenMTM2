/*
  Boot: check the browser has what the game needs, then open the first screen.
*/
import { Router } from "./router.js";
import { cp4NormalsOf, loadSettings, txvAmbienceOf } from "./settings.js";
import { applyGraphics } from "../game/graphics.js";
import { graphicsHardware } from "./graphics-hardware.js";
import { createStrings } from "../game/strings.js";
import { loadStrings } from "./strings-store.js";
import { msg } from "../game/strings.js";
import { startMenuAudio } from "./menu-audio.js";
import { createXr } from "./xr.js";
import { lobbyMenu } from "./vr-lobby.js";
import { createOffline } from "./offline.js";
import { offlineNote } from "../ui/offline-note.js";
import { WorkerClient } from "../shared/worker-client.js";
import { mountWatermark } from "../ui/watermark.js";
import { startGamepadNav } from "../ui/gamepad-nav.js";
import { useWheel } from "../game/input/gamepad.js";
import { startInstallTip } from "../ui/display-mode.js";
import { NO_FEATURES } from "../install/game-content.js";
import { startErrorReporting } from "../ui/error-dialog.js";
import { reportError } from "../shared/error-report.js";
import { useSystemFont } from "../render/bitmap-text.js";
import { updateFreePack } from "./free-pack-update.js";

const screens = {
  install: () => import("../ui/screens/install.js"),
  start: () => import("../ui/screens/start.js"),
  "race-select": () => import("../ui/screens/race-select.js"),
  garage: () => import("../ui/screens/garage.js"),
  race: () => import("../ui/screens/race.js"),
  drivers: () => import("../ui/screens/drivers.js"),
  hall: () => import("../ui/screens/hall.js"),
  about: () => import("../ui/screens/about.js"),
  manual: () => import("../ui/screens/manual.js"),
  options: () => import("../ui/screens/options.js"),
  results: () => import("../ui/screens/results.js"),
  "drag-event": () => import("../ui/screens/drag-event.js"),
  "net-weekend": () => import("../ui/screens/net-weekend.js"),
  "fly-by": () => import("../ui/screens/fly-by.js"),
  "tournament": () => import("../ui/screens/tournament.js"),
  replay: () => import("../ui/screens/replay.js"),
  "net-connect": () => import("../ui/screens/net-connect.js"),
  multiplayer: () => import("../ui/screens/multiplayer.js"),
  rooms: () => import("../ui/screens/rooms.js"),
  unsupported: () => import("../ui/screens/unsupported.js"),
  "dev-track": () => import("../ui/screens/dev-track.js"),
  "dev-drive": () => import("../ui/screens/dev-drive.js"),
};

/** What the game cannot run without. An empty list means the browser is fine. */
export function missingFeatures(env = globalThis) {
  const missing = [];
  if (typeof env.Worker !== "function") missing.push(msg("Web Workers"));
  if (typeof env.navigator?.storage?.getDirectory !== "function") {
    missing.push(msg("the Origin Private File System (navigator.storage.getDirectory)"));
  }
  if (typeof env.WebGL2RenderingContext !== "function") missing.push(msg("WebGL 2"));
  return missing;
}

async function boot() {
  const container = document.getElementById("app");
  const context = { settings: loadSettings(), t: createStrings() };
  // The scenery preset writes its switches for this machine before any screen reads them.
  applyGraphics(context.settings, graphicsHardware());
  // The in-game text's font (Options, Advanced, OMTM2: OpenMTM2 font in-game), before any is loaded.
  useSystemFont(!!context.settings.systemFont);
  const router = new Router(container, context, screens);
  context.router = router;
  // From here on no error is left to the console alone: it is shown with what the game knew (ui/error-dialog.js).
  startErrorReporting(context);
  // A gamepad works every screen, the install screen included (ui/gamepad-nav.js).
  startGamepadNav(context);
  // A steering wheel set up in Options is the pad in use everywhere (game/input/wheel.js).
  useWheel(() => context.settings.wheel);
  // On a phone's browser tab, once: how to play fullscreen (ui/display-mode.js). The install prompt is caught from here on.
  const showInstallTip = startInstallTip(context);

  // The player's language comes first, so even this page is in it; the install's own wording is laid over it below.
  await loadStrings(context);
  const missing = missingFeatures();
  if (missing.length) {
    await router.go("unsupported", { missing });
    return;
  }
  context.assets = new WorkerClient(new URL("../worker/asset-worker.js", import.meta.url));
  // Two Advanced options every screen's requests follow: the catalogue "Keep MTM1 trucks apart" (worker/catalog.js
  // `mtm1ApartTrucks`), and the skies "CP3 HD weather" (worker/weather-art.js).
  const callAssets = context.assets.call.bind(context.assets);
  const withOptions = (type, payload) => {
    if (type === "catalog") return { mtm1Apart: context.settings.mtm1TrucksApart !== false, ...(payload ?? {}) };
    // Options, Graphics: Texture size, the largest side HD art keeps (worker/art-texture.js `setHdTextureLimit`).
    const textureSide = Number(context.settings.textureSize) || 1024;
    // Community Patch 4 beta 0.53's waterfalls (Options, Advanced, CP4: "Waterfalls"), read with the track.
    // And its hotfixes' Always On Normal-Terrain / Normal-Water and their strengths, which pick the track's detail masks.
    if (type === "trackRender") return { hdWeather: context.settings.hdWeather !== false, originalBackdrops: !!context.settings.originalBackdrops, waterfalls: context.settings.cp4Waterfalls !== false, waterfallDroplets: context.settings.cp4WaterfallDroplets !== false, cp4Normals: cp4NormalsOf(context.settings), txvAmbience: txvAmbienceOf(context.settings), textureSide, ...(payload ?? {}) };
    if (type === "truckPreview") return { textureSide, ...(payload ?? {}) };
    if (type === "sky") return { hdWeather: context.settings.hdWeather !== false, txvAmbience: txvAmbienceOf(context.settings), ...(payload ?? {}) };
    return payload;
  };
  context.assets.call = (type, payload, ...rest) => callAssets(type, withOptions(type, payload), ...rest);
  // The headset, where the browser has one (docs/VR.md). Between races it shows the race setup.
  context.xr = createXr(context);
  context.xr.setLobby(() => lobbyMenu(context));
  const { installed, manifest, freePack: keptPack = null } = await context.assets.call("installStatus");
  // The free pack (docs/STANDALONE_ASSETS.md, "Free pack"), OpenMTM2's own content, mounted before any install; a newer
  // one the app serves is downloaded first (app/free-pack-update.js).
  if (keptPack) await loadStrings(context);
  const freePack = keptPack ? await updateFreePack(context, keptPack) : null;
  context.freePack = freePack;
  // What the mounted archives can do, told by their files (install/game-content.js): what is missing to run at all, and
  // whether the classic menus and the 3D cockpit can be offered.
  const content = installed ? await context.assets.call("gameContent").catch((error) => { console.warn("The mounted archives could not be read.", error); return null; }) : null;
  context.features = content?.features ?? NO_FEATURES;
  const requiredMissing = content?.missing ?? [];
  mountWatermark(context.assets ?? null, router);
  if (installed) {
    await loadStrings(context);
    // The game's start videos (MSLogo, TRI, Open: EXTRAS.INI [Video] StartScene), when the install has them and Options
    // keeps them on; a key or a click skips one, Escape the rest (game/videos.js, ui/video-player.js).
    if (manifest && context.settings.introVideos !== false && !requiredMissing.length) {
      const { lists, files } = await context.assets.call("videoLists").catch(() => ({ lists: {}, files: [] }));
      const have = new Set(files);
      const intro = (lists.StartScene ?? []).filter((path) => have.has(path));
      if (intro.length) await (await import("../ui/video-player.js")).playVideos(context, intro);
    }
    // Menu and race sounds share one unlocked audio context; the menu music stops during a race.
    startMenuAudio(context);
  }
  // A copy of the app in the browser, so the game starts without its server next time
  // (docs/ARCHITECTURE.md, "Without a server"). It is made in the background.
  context.offline = createOffline(context);
  context.offlineNote = offlineNote(context);
  // Archives without the files OpenMTM2 needs (`requiredMissing`) cannot run it: the folder is picked again.
  // An invite link (`?room=CODE&server=address`, app/net.js `inviteLink`) goes straight to that room.
  const invite = installed && !requiredMissing.length ? takeInvite() : null;
  // Options, Game: Skip start screen opens Driver Check-in instead of the Start screen at launch.
  const first = installed && !requiredMissing.length ? (context.settings.skipStartScreen ? "drivers" : "start") : "install";
  await router.go(invite ? "rooms" : first, invite ? { invite } : requiredMissing.length ? { requiredMissing } : {});
  // A track or truck downloaded from mtm2.com, dropped on any menu, goes to the POD manager (ui/pod-manager.js). Not
  // during a race or a replay, and not on Setup, which takes a dropped file as the game's own.
  const NO_DROP = new Set(["install", "race", "replay", "unsupported", "dev-track", "dev-drive"]);
  import("../ui/pod-manager.js").then(({ installPodDrop }) => installPodDrop(context, {
    active: () => !NO_DROP.has(router.stack.at(-1)?.name) && !document.querySelector("dialog[open]"),
  })).catch(() => {});
  context.offline.start();
  showInstallTip();
}

/** The room invite in the page's address, if any, taken out of it so a reload does not join again. */
function takeInvite() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("room");
  if (!code) return null;
  const server = url.searchParams.get("server") ?? "";
  url.searchParams.delete("room");
  url.searchParams.delete("server");
  window.history.replaceState(null, "", url.href);
  return /^[A-Za-z0-9]{6}$/.test(code) ? { code: code.toUpperCase(), server } : null;
}

if (typeof document !== "undefined") {
  // The page's start watchdog (index.html) stands down once a screen is up, and speaks when the start failed.
  boot().then(() => globalThis.openmtm2Started?.(), (err) => {
    document.getElementById("app").textContent = `OpenMTM2 failed to start: ${err.message}`;
    reportError(err, { where: "starting the game", fatal: true });
    globalThis.openmtm2LoadFailed?.();
  });
}
