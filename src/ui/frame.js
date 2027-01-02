/*
  The frame around a menu screen, in one of two skins.

  Modern: the page's own dark layout, a title and one panel.

  Classic: the original game's 640 x 480 screen. `UI\<backdrop>.BMP` fills the stage, the
  baked-in buttons along its bottom (Driver Check-in, Races, Garage, Multiplayer, GO, or
  Continue) are laid over with stateful button art, and the screen's content goes in panels
  placed on the art's own empty areas. The stage scales to the window. If the backdrop cannot
  be read the screen falls back to the modern skin.
*/
import { el } from "./dom.js";
import { msg } from "../game/strings.js";
import { goRace, goDemo } from "../app/flow.js";
import { resolveSkin } from "../install/game-content.js";
import { vrButton } from "./vr-button.js";
import { fullscreenToggle } from "./display-mode.js";

/** Baked button rectangles [x, y, w, h] on the 640 x 480 art. */
const BUTTONS = {
  driver: [16, 410, 116, 40], races: [136, 410, 116, 40], garage: [256, 410, 114, 40], multi: [374, 410, 116, 40],
  go: [508, 408, 118, 44], continue: [508, 408, 118, 44], hall: [16, 408, 116, 44], replay: [136, 408, 116, 44],
  again: [256, 408, 116, 44], aboutContinue: [447, 402, 118, 42],
  startDriver: [506, 408, 122, 44],
  startWeb: [54, 406, 70, 50], startDemo: [208, 406, 64, 50], startManual: [376, 406, 64, 50],
};

/**
 * The hotspots per bar: [button, label, action name, modern only]; `null` actions are drawn nowhere in the game either. A
 * button the art does not paint (modern only) is left out on the classic stage.
 */
const BARS = {
  main: [["driver", msg("Driver Check-in"), "drivers"], ["races", msg("Races"), "races"], ["garage", msg("Garage"), "garage"], ["multi", msg("Multiplayer"), "multi"], ["go", msg("GO"), "go"]],
  // The Multiplayer Screen: its GO (or Ready) is the screen's own button.
  net: [["driver", msg("Driver Check-in"), "drivers"], ["races", msg("Races"), "races"], ["garage", msg("Garage"), "garage"], ["multi", msg("Multiplayer"), "multi"]],
  hall: [["continue", msg("Continue"), "back"]],
  about: [["aboutContinue", msg("Continue"), "back"]],
  // The Winner's Circle after a tournament's race: Continue goes back to the tournament.
  tournament: [["hall", msg("Hall of Fame"), "hall"], ["replay", msg("Instant Replay"), "replay"], ["continue", msg("Continue"), "tournament"]],
  results: [["hall", msg("Hall of Fame"), "hall"], ["replay", msg("Instant Replay"), "replay"], ["again", msg("Race Again"), "again", true], ["continue", msg("Continue"), "continue"]],
  start: [["startWeb", msg("Web Page"), "web"], ["startDemo", msg("Monster Demo"), "demo"], ["startManual", msg("Monster Manual"), "manual"], ["startDriver", msg("Driver Check-in"), "drivers"]],
  none: [],
};

/** On the modern stage the Start screen's Driver Check-in is yellow, the way in among the other buttons. */
const PRIMARY_BUTTONS = new Set(["startDriver"]);

/** The Status column's location for each menu screen, by its backdrop (legacy-session.js LOCATION). */
const NET_LOCATIONS = { START: 1, DRIVER: 2, RACES: 3, GARAGE: 4, NETWORK: 5, HALLFAME: 6, RESULTS: 7 };

const images = new Map();

// UI.POD stores normal, pressed, hover and disabled vertically. Some 40px buttons
// have another eight animation frames below these four.

const buttonSheets = new Map();
export function buttonArt(assets, name, height = 40) {
  if (!buttonSheets.has(name)) buttonSheets.set(name, (async () => {
    const url = await uiImageUrl(assets, name);
    if (!url) return null;
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.height < height * 4) return null;
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    const animated = (name === "GOBTN" || name === "ODRIVBTN" || name === "HALLGBTN") && image.height >= height * 12;
    canvas.height = height * (animated ? 12 : 4);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const p = pixels.data;
    for (let i = 0; i < p.length; i += 4) {
      if (p[i] === 255 && p[i + 1] === 0 && p[i + 2] === 255) p[i + 3] = 0;
    }
    ctx.putImageData(pixels, 0, 0);
    return { url: canvas.toDataURL(), animated };
  })().catch(() => null));
  return buttonSheets.get(name);
}

// Literal URLs let the offline file walker include all three fallback strips.
const controlArt = {
  OPTNBTN: new URL("../../assets/ui/OPTNBTN.png", import.meta.url),
  MAXBTN: new URL("../../assets/ui/MAXBTN.png", import.meta.url),
  RESTBTN: new URL("../../assets/ui/RESTBTN.png", import.meta.url),
};

const decodedControls = new Map();

async function skinControl(button, assets, normal, restore) {
  // Keep the SVG visible until both states are ready, including after a fullscreen switch.
  const load = async (name) => {
    const sheet = await buttonArt(assets, name, name === "OPTNBTN" ? 19 : 20);
    if (sheet) return sheet.url;
    if (!decodedControls.has(name)) {
      const image = new Image();
      image.src = controlArt[name].href;
      decodedControls.set(name, image.decode().then(() => image.src).catch((error) => {
        decodedControls.delete(name);
        throw error;
      }));
    }
    return decodedControls.get(name);
  };
  try {
    const [up, down] = await Promise.all([load(normal), restore && load(restore)]);
    button.style.setProperty("--button-art", `url(${up})`);
    if (down) button.style.setProperty("--restore-art", `url(${down})`);
    button.classList.add("pod-button");
  } catch {
    // Missing or invalid artwork leaves the built-in control intact.
  }
}

export function setButtonArt(button, art) {
  const url = art?.url;
  button.classList.toggle("pod-go", !!art?.animated);
  button.classList.toggle("pod-button", !!url);
  button.style.setProperty("--button-art", url ? `url(${url})` : "none");
}


/** The blob URL of a `UI\*.BMP`, cached; null when the install lacks it. */
export function uiImageUrl(assets, name) {
  if (!images.has(name)) {
    images.set(name, assets.call("uiImage", { name }).then((bytes) => (bytes ? URL.createObjectURL(new Blob([bytes], { type: "image/bmp" })) : null)).catch(() => null));
  }
  return images.get(name);
}

/**
 * The blob URL of a track's picture (worker/track-picture.js: the PNG, TGA or BMP with stem `name`), cached with the
 * `UI\*.BMP` pictures; null when the archives have none of them.
 */
export function trackPictureUrl(assets, name) {
  const key = `track:${name}`;
  if (!images.has(key)) {
    images.set(key, assets.call("trackPicture", { name }).then((picture) => (picture ? URL.createObjectURL(new Blob([picture.bytes], { type: picture.type })) : null)).catch(() => null));
  }
  return images.get(key);
}

/** A 4x4 Evolution track's own picture (worker `evoTrackPicture`, `ART\<stem>.TIF`), cached; null when it has none. */
export function evoTrackPictureUrl(assets, game, stem) {
  const key = `evo:${game}:${stem}`;
  if (!images.has(key)) {
    images.set(key, assets.call("evoTrackPicture", { game, stem }).then((picture) => (picture ? URL.createObjectURL(new Blob([picture.bytes], { type: picture.type })) : null)).catch(() => null));
  }
  return images.get(key);
}

/**
 * Forget every cached `UI\*.BMP` (the POD manager, after the mounted archives change: another
 * archive may now hold the file). Pictures already on screen stay put; the next screen reads again.
 */
export function clearUiImageCache() {
  for (const pending of images.values()) pending.then((url) => { if (url) URL.revokeObjectURL(url); }).catch(() => {});
  images.clear();
  buttonSheets.clear();
}

/**
 * @param {HTMLElement} container
 * @param {object} context
 * @param {{ title: string, backdrop?: string, bar?: keyof typeof BARS, regions?: Record<string, number[]>, options?: boolean,
 *   labels?: [string, number[]][], modernRegions?: Record<string, number[]>, current?: string, scene?: string }} spec
 *   `regions`: panel rectangles on the 640 x 480 stage. Both skins lay a screen out the same way: the classic one on the game's
 *   art, the modern one on a plain stage that draws what the art would (the title, `labels` such as "Player Name" baked into the
 *   art, and the bottom bar's buttons with their names) and may move panels with `modernRegions` (and its labels with
 *   `modernLabels`). `current` is the bar button of
 *   this screen, shown pressed in the modern skin. `scene` names the modern stage (`stage-scene-<scene>`) so a screen can dress it.
 * @returns {Promise<{ classic: true, art: boolean, regions: Record<string, HTMLElement>, goButtons: HTMLButtonElement[], utilities: HTMLElement | null, unmount?: () => void }>}
 *   `goButtons`: the bottom bar's GO, for a screen that greys it (the Races screen, when the mode cannot run on the track).
 *   `utilities`: the top corner's row, for a screen's own corner buttons (`cornerButtons`).
 */
export async function frame(container, context, { title, backdrop, bar = "main", regions = { main: [24, 120, 592, 280] }, options = true, labels = [], modernLabels = null, modernRegions = {}, current = null, plainTitle = false, scene = null }) {
  // In a network game the others see where this player is (the Status column, MONSTER_EXE_ANALYSIS.md 14.3).
  if (context.net && NET_LOCATIONS[backdrop]) context.net.session.setLocation(NET_LOCATIONS[backdrop]);
  const classic = resolveSkin(context.settings.skin, context.features) === "classic";
  const url = classic && backdrop ? await uiImageUrl(context.assets, backdrop) : null;
  const art = !!url;
  // Every menu screen can put the game in a headset, where the browser has one (docs/VR.md).
  const enterVr = context.xr ? vrButton(context, url ? "stage-vr" : "screen-vr") : null;
  const t = (text) => context.t?.(text) ?? text;
  const stage = el("div", { class: `stage${art ? "" : ` stage-modern${scene ? ` stage-scene-${scene}` : ""}`}`, role: "group", "aria-label": t(title) });
  const followMouse = (event) => {
    if (event.pointerType !== "mouse" || event.buttons || !stage.isConnected) return;
    const target = event.target;
    if (!stage.contains(target) && !target.closest("dialog")) return;
    const field = target.closest(".combo")?.querySelector("input")
      ?? target.closest("input, select, textarea, .captioned-menu");
    if (!field || field.disabled || field === document.activeElement) return;
    // Never steal focus while the pointer is travelling to an open list.
    if (document.querySelector(".combo-list") || (CSS.supports("selector(select:open)") && document.activeElement?.matches("select:open"))) return;
    field.focus({ preventScroll: true });
  };
  if (classic) {
    stage.classList.add("classic-controls");
    document.addEventListener("pointermove", followMouse);
  }
  if (art) stage.append(el("img", { class: "stage-backdrop", src: url, alt: "", draggable: "false" }));
  else {
    stage.append(el("h1", { class: plainTitle ? "stage-title stage-title-plain" : "stage-title" }, t(title)));
    for (const [text, rect] of modernLabels ?? labels) {
      const label = el("div", { class: "stage-label" }, t(text));
      place(label, rect);
      stage.append(label);
    }
    if (enterVr) stage.append(enterVr.element);
  }
  const panels = Object.fromEntries(Object.entries(regions).map(([name, rect]) => {
    const panel = el("div", { class: `stage-panel stage-panel-${name}` });
    place(panel, (!art && modernRegions[name]) || rect);
    stage.append(panel);
    return [name, panel];
  }));
  const sheets = {
    driver: "DRVRGBTN", races: "RACESBTN", garage: "GARAGBTN", multi: "MULTIBTN", go: "GOBTN",
    continue: "CONTBTN", aboutContinue: "CONTBTN", hall: "HALLGBTN", replay: "REPLYBTN", startDriver: "ODRIVBTN",
  };
  const goButtons = [];
  for (const [button, label, action, modernOnly] of BARS[bar] ?? []) {
    if (art && modernOnly) continue;
    const hotspot = el("button", {
      class: art ? "stage-hotspot" : `stage-button${action === current ? " current" : ""}${button === "go" ? " go" : ""}${PRIMARY_BUTTONS.has(button) ? " primary" : ""}`,
      "aria-label": t(label), title: t(label), disabled: action === null || (art && action === current),
      "aria-current": art && action === current ? "page" : null,
      "data-menu-sound": action === "go" || action === "again" ? "GOOFF" : action && action !== "web" ? "STARTOFF" : null,
      onclick: () => navigate(context, action),
    }, art ? "" : t(label));
    const rect = BUTTONS[button];
    const x = { driver: 17, garage: 255, hall: 17, aboutContinue: 449 }[button] ?? rect[0];
    const ignition = { startWeb: 62, startDemo: 214, startManual: 382 }[button];
    if (art && ignition) {
      hotspot.dataset.menuSound = "ROUNDON";
      place(hotspot, [ignition, 405, 50, 50]);
      buttonArt(context.assets, "SMREDBTN", 50).then((sheet) => setButtonArt(hotspot, sheet));
    } else {
      place(hotspot, art && sheets[button] ? [x, button === "aboutContinue" ? 404 : 410, 115, 40] : rect);
      if (art && sheets[button]) {
        buttonArt(context.assets, sheets[button])
          .then((sheet) => !sheet && button === "hall" ? buttonArt(context.assets, "HALLBTN") : sheet)
          .then((sheet) => setButtonArt(hotspot, sheet));
      }
    }
    stage.append(hotspot);
    if (action === "go") goButtons.push(hotspot);
  }
  // The top corner (OpenMetalCrush's, user 2026-12-14): POD Manager, then three even squares, a gear for Options and a
  // box like the desktop's maximise for full screen where the browser can do it (ui/display-mode.js), on every screen.
  // A screen's own corner buttons (Tournament, Classic TCP/IP) go in front of them (`utilities`).
  const fullscreen = fullscreenToggle(t, "stage-utility stage-square");
  const gear = options ? optionsButton(context, "stage-utility stage-square stage-options") : null;
  if (classic) {
    if (gear) skinControl(gear, context.assets, "OPTNBTN");
    if (fullscreen) skinControl(fullscreen, context.assets, "MAXBTN", "RESTBTN");
  }
  const showPods = options && (current === "drivers" || current === "races");
  const utilities = options || fullscreen
    ? el("div", { class: "stage-utilities" }, showPods ? podManagerButton(context, "stage-utility") : null, gear, fullscreen)
    : null;
  if (utilities) stage.append(utilities);
  // The modern skin also has a way back from a screen with no bottom bar to leave by.
  if (!art && bar === "none") {
    stage.append(el("button", { class: "stage-back", "data-menu-sound": "STARTOFF", onclick: () => context.router.back() }, t("Back")));
  }
  if (enterVr) stage.append(enterVr.element);
  const view = el("section", { class: `stage-view${art ? "" : " stage-view-modern"}` }, stage);
  container.append(view);
  const fit = () => stage.style.setProperty("--stage-scale", String(Math.min(view.clientWidth / 640, view.clientHeight / 480)));
  const observer = new ResizeObserver(fit);
  observer.observe(view);
  fit();
  return { classic: true, art, regions: panels, goButtons, utilities, unmount: () => {
    document.removeEventListener("pointermove", followMouse);
    observer.disconnect();
    enterVr?.dispose();
  } };
}

/** The gear: Options. */
function optionsButton(context, className) {
  const label = context.t?.("Options") ?? "Options";
  const button = el("button", {
    class: className, "aria-label": label, title: label,
    onclick: async () => (await import("./screens/options.js")).openOptionsModal(context),
  });
  button.innerHTML = GEAR_ICON;
  return button;
}

/** POD Manager, where Options was (OpenMetalCrush's, user 2026-12-14). */
function podManagerButton(context, className) {
  const label = context.t?.("POD Manager") ?? "POD Manager";
  return el("button", {
    class: className, "data-menu-sound": "STARTOFF", title: context.t?.("Add, order or remove tracks and trucks") ?? label,
    onclick: async () => (await import("./pod-manager.js")).openPodManager(context),
  }, label);
}

/** A gear of eight teeth round a hole. */
const GEAR_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10.3 1.5h3.4l.5 2.8 1.6.7 2.3-1.6 2.4 2.4-1.6 2.3.7 1.6 2.8.5v3.4l-2.8.5-.7 1.6 1.6 2.3-2.4 2.4-2.3-1.6-1.6.7-.5 2.8h-3.4l-.5-2.8-1.6-.7-2.3 1.6-2.4-2.4 1.6-2.3-.7-1.6-2.8-.5v-3.4l2.8-.5.7-1.6-1.6-2.3 2.4-2.4 2.3 1.6 1.6-.7zM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z"/></svg>';

/** A screen's own buttons in the top corner, in front of POD Manager (or where the corner would be on a screen without it). */
export function cornerButtons(ui, ...buttons) {
  if (ui.utilities) ui.utilities.prepend(...buttons);
  return ui.utilities;
}

function place(node, [x, y, w, h]) {
  Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}

async function navigate(context, action) {
  const { router } = context;
  if (action === "back") return router.back();
  // In a network game the race is the host's to start, from the Multiplayer Screen.
  if ((action === "go" || action === "again") && context.net) return router.go("multiplayer", {}, { replace: true });
  if (action === "go" || action === "again") return goRace(context);
  if (action === "multi") return router.go(context.net ? "multiplayer" : "net-connect", {}, { replace: true });
  // The results' Continue: back to the Races screen as the stack's base, or to the Multiplayer Screen after a network race.
  if (action === "continue") return context.net ? router.go("multiplayer", {}, { replace: true }) : router.reset("race-select", { mode: context.raceConfig?.mode ?? "circuit" });
  if (action === "demo") return goDemo(context);
  if (action === "web") return window.open("https://mtm2.com/", "_blank", "noopener");
  if (action === "manual") return router.go("manual");
  if (action === "replay") return context.lastReplay ? router.go("replay", { replay: context.lastReplay }) : undefined;
  // The results' Hall of Fame: open the board and select the place the race just took.
  if (action === "hall") return router.go("hall", context.lastResults?.hall ?? {}, { replace: true });
  const screens = { tournament: ["tournament"], drivers: ["drivers"], garage: ["garage"], start: ["start"], races: ["race-select", { mode: context.raceConfig?.mode ?? "circuit" }] };
  const [name, params = {}] = screens[action];
  return router.go(name, params, { replace: true });
}

/** Only trim a padded minute. Leave DQ, lap counts and other results alone. */
export const classicTime = (value) => value.replace(/^0(?=\d:)/, "");

export function placeCell(assets, place, label) {
  const cell = el("td", {}, label);
  uiImageUrl(assets, `RESULT${place}`).then((url) => {
    if (url) cell.replaceChildren(el("img", { class: "place-icon", src: url, alt: label }));
  });
  return cell;
}
