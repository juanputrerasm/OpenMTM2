/*
  The race console's `camera` command (ui/console.js, ui/screens/race.js), as OpenMetalCrush has it (race_console.rs,
  docs/OPENMTM2_BUGS.md "A console command for the camera"; the user's request, 2026-12-10). Alone it reports the view,
  the camera system, the cycle, the free look switches and every view by number and name; `camera <view>` picks a view
  by its number or its name (whole, its start or a part of it; of two of the same name the one the Camera key reaches,
  another game's by its own label, "MTM1 Chase Far"); `camera cycle <normal|short>` the cycle; `camera freelook`,
  `clicklook` and `reverse <0|1>` Free look, Click to look and Reverse free look; `camera reset` the camera options, each
  view's tilt, zoom and turn and the view back to their defaults (the Z-mode cameras option is kept). The settings are
  the race's own: the race stores them and its camera follows at once (OMC app.rs `camera_request`).
  Pure apart from the settings it is handed, so it runs under Node.
*/
import { SHORT_VIEW_CHOICES, cameraMode, shortViews, systemViews } from "../game/cameras.js";
import { createStrings, msg } from "../game/strings.js";

/** The command's syntax, for `help` and for its usage line. */
export const CAMERA_COMMAND_USAGE = "camera <view|cycle|freelook|clicklook|reverse|reset>";
export const CAMERA_COMMAND_HELP = msg("the camera: a view by number or name, the normal or short cycle, free look, click to look, reverse free look, or reset to the defaults");
const FULL_USAGE = "camera <view|cycle normal|cycle short|freelook 0|1|clicklook 0|1|reverse 0|1|reset>";

/** A view's name as the command shows it: another game's view by its own label ("MTM1 Chase Near"). */
export const viewLabel = (mode) => mode.choice ?? mode.name;
const squeeze = (text) => String(text ?? "").replace(/[^A-Za-z0-9]/g, "").toLowerCase();

/**
 * The view `word` names (OMC race_console.rs `find_view`): its number, or its name (whole, then its start, then any part
 * of its label); of views alike, the one in `system` (the Camera key's views) first, then the lower number. Any view of
 * the short cycle's choices; null for none.
 */
export function findView(word, system) {
  const text = String(word ?? "");
  if (/^\d+$/.test(text)) {
    const id = Number(text);
    return SHORT_VIEW_CHOICES.some((m) => m.id === id) ? id : null;
  }
  const w = squeeze(text);
  if (!w) return null;
  const ranked = [];
  for (const m of SHORT_VIEW_CHOICES) {
    const label = squeeze(viewLabel(m)), name = squeeze(m.name);
    const rank = label === w || name === w ? 0 : label.startsWith(w) || name.startsWith(w) ? 1 : label.includes(w) ? 2 : -1;
    if (rank >= 0) ranked.push([rank, system.includes(m.id) ? 0 : 1, m.id]);
  }
  ranked.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return ranked[0]?.[2] ?? null;
}

/** An on or off word: 1 or on, 0 or off; null for anything else. */
const onOff = (word) => (/^(1|on)$/i.test(word ?? "") ? true : /^(0|off)$/i.test(word ?? "") ? false : null);

/**
 * Runs `camera` with its words `args` on `settings` (changed in place), with `defaults` the settings' defaults for
 * `reset` and `t` the strings. Returns `{ text, request }`: what the console says, and what the race's camera is to do,
 * null for nothing (the status, a usage line), `{ view }` for a view picked, "options" for a switch changed, or "reset".
 * Every request but null wants the settings stored.
 */
export function cameraCommand(settings, args, { defaults, t = createStrings() } = {}) {
  const said = (on) => (on ? t("on") : t("off"));
  const usage = (syntax, now) => t("Usage: <<1>>. Now <<2>>.", syntax, now);
  const s = settings;
  const word = String(args[0] ?? "").toLowerCase();
  const answer = (text, request = "options") => ({ text, request });
  const flag = (name, key, set) => {
    const on = onOff(args[1]);
    // Free look is on unless switched off; the other two are off unless switched on.
    const now = key === "freeLook" ? s[key] !== false : s[key] === true;
    if (on === null) return { text: usage(`camera ${name} <0|1>`, said(now)), request: null };
    s[key] = on;
    return answer(set(on));
  };
  switch (word) {
    case "": case "status": case "views": return { text: cameraStatus(s, t), request: null };
    case "cycle": {
      const next = String(args[1] ?? "").toLowerCase();
      const short = ["short", "s", "1", "on"].includes(next) ? true : ["normal", "n", "0", "off", "full"].includes(next) ? false : null;
      if (short === null) return { text: usage("camera cycle <normal|short>", s.shortViewCycle ? "short" : "normal"), request: null };
      s.shortViewCycle = short;
      return answer(t("Camera cycle: <<1>>.", short ? "short" : "normal"));
    }
    case "freelook": case "free": case "look":
      return flag("freelook", "freeLook", (on) => t("Free look <<1>>.", said(on)));
    case "clicklook": case "click":
      return flag("clicklook", "freeLookDrag", (on) => (on && s.freeLook === false ? t("Click to look <<1>> (free look is off).", said(on)) : t("Click to look <<1>>.", said(on))));
    case "reverse": case "invert":
      return flag("reverse", "freeLookInvert", (on) => t("Reverse free look <<1>>.", said(on)));
    case "reset": case "default": case "defaults": {
      const d = defaults ?? {};
      for (const key of ["cameraSystem", "shortViewCycle", "cameraClearance", "cameraFollowSlope", "advancedFollowHill", "balancedFollowHill", "chaseFov", "cameraTiltSwap", "inertiaLens", "freeLook", "freeLookInvert", "freeLookHold", "freeLookDrag"]) s[key] = d[key];
      s.shortViews = [...(d.shortViews ?? [])];
      s.cameraTilt = {};
      s.cameraZoom = {};
      s.cameraTurn = {};
      return answer(t("Camera reset to the default settings."), "reset");
    }
    default: {
      const rest = args.join(" ");
      const id = findView(rest, systemViews(s.cameraSystem, !!s.zModeCameras));
      if (id === null) return { text: t("No view \"<<1>>\". Type camera for the views.", rest), request: null };
      s.view = id;
      return { text: t("Camera: <<1>>.", t(viewLabel(cameraMode(id)))), request: { view: id } };
    }
  }
}

/** The camera's options and views as the command reports them (OMC race_console.rs `camera_status`). */
export function cameraStatus(s, t = createStrings()) {
  const said = (on) => (on ? t("on") : t("off"));
  const name = (id) => (cameraMode(id) ? t(viewLabel(cameraMode(id))) : "?");
  const list = (ids) => ids.map((id) => `${id} ${name(id)}`).join(", ");
  const system = systemViews(s.cameraSystem, !!s.zModeCameras);
  const view = Number(s.view);
  return [
    t("View: <<1>> <<2>>. Camera system: <<3>>.", view, name(view), String(s.cameraSystem ?? "").toUpperCase()),
    t("Cycle: <<1>> (<<2>>).", s.shortViewCycle ? "short" : "normal", list(s.shortViewCycle ? shortViews(s.shortViews) : system)),
    t("Free look: <<1>>, Click to look: <<2>>, Reverse free look: <<3>>.", said(s.freeLook !== false), said(s.freeLookDrag === true), said(s.freeLookInvert === true)),
    t("Views: <<1>>.", list(SHORT_VIEW_CHOICES.map((m) => m.id))),
    t("Usage: <<1>>", FULL_USAGE),
  ].join("\n");
}

/** The words `camera` completes: its own and every view's label, squeezed. */
export const cameraCompletions = () => ["cycle", "freelook", "clicklook", "reverse", "reset", ...SHORT_VIEW_CHOICES.map((m) => squeeze(viewLabel(m)))];
