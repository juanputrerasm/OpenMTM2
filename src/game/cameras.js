/*
  The ten camera views (MONSTER_EXE_ANALYSIS.md 11): the chase cameras of 0x52b780 (their
  distance, pitch, heading offset and zoom) positioned as 0x52b110 does, with its terrain
  avoidance. Angles are the game's, 65536 to the turn; distances are in 1/256 ft there and in
  feet here. The cockpit (0), BlimpCam (3) and RaceCam (4) are not chase views; the port draws
  the latter two its own way (see `blimpCamera`, `raceCamera`).
*/
import { terrainHeightAt } from "../vendor/openphotex/sim/mtm2/world/terrain.js";
import { msg } from "./strings.js";
import { VIEW_MARGIN_FT } from "./mesh-ground.js";
import { clearSight, createLoopView } from "./surface-models.js";
import { LOOK_PITCH_MAX } from "./camera-look.js";
import { cockpitLookTarget, stepCockpitLook } from "./cockpit3d.js";

const TURN = 65536;
const ANGLE = (units) => (units / TURN) * Math.PI * 2;

/** Modes in the order the View key steps through them. `dist`, `pitch`, `offset`, `zoom` are the exe's raw values. */
export const CAMERA_MODES = Object.freeze([
  { id: 0, name: msg("Cockpit") },
  { id: 1, name: msg("Chase Near"), dist: 0x1555, pitch: 0x800, offset: 0, zoom: 0xc000 },
  { id: 2, name: msg("Chase Far"), dist: 0x2aaa, pitch: 0x800, offset: 0, zoom: 0x10000 },
  { id: 3, name: msg("BlimpCam") },
  { id: 4, name: msg("RaceCam") },
  { id: 5, name: msg("Chase Front"), dist: 0x1555, pitch: 0x800, offset: 0x8000, zoom: 0xc000 },
  { id: 6, name: msg("Chase Left"), dist: 0x1555, pitch: 0x800, offset: 0x4000, zoom: 0xc000 },
  { id: 7, name: msg("Chase Right"), dist: 0x1555, pitch: 0x800, offset: 0xc000, zoom: 0xc000 },
  { id: 8, name: msg("Chase Big Rear"), dist: 0x1555, pitch: 0xa00, offset: 0, zoom: 0x6000 },
  { id: 9, name: msg("Chase Big Front"), dist: 0x1555, pitch: 0x800, offset: 0x8000, zoom: 0x6000 },
]);

/**
 * The Inertia view (not the game's; the Z-mode cameras option adds it after the ten): a chase camera from behind whose
 * distance follows the speed, Chase Near's when slow, Chase Far's at speed and half as far again flat out.
 */
export const INERTIA_MODE = Object.freeze({ id: 10, name: msg("Inertia"), dist: 0x1555, pitch: 0x800, offset: 0, zoom: 0xc000, inertia: true });
/**
 * Feet per second at which the Inertia view sits at Chase Near, at Chase Far, and at its farthest (1.5 x Chase Far):
 * out by about 31 mph, and all the way out by about 55 mph.
 */
export const INERTIA_SPEEDS_FT = Object.freeze([10, 45, 80]);
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
/**
 * "Inertia widens the lens" (Advanced, Cameras; the port's own): the Inertia view stays at Chase Near's distance and
 * opens its lens instead, from Chase Near's to Z mode's 0.25x of it flat out; the wider angle makes the ground rush at
 * the screen. Off, the camera pulls back as above, keeping MTM2's lens.
 */
export const INERTIA_LENS_MOST = 4;
/** The Inertia view's distance in feet and its zoom factor at a speed (feet per second), before easing. */
export function inertiaView(speedFt, { lens = false } = {}) {
  const [slow, fast, top] = INERTIA_SPEEDS_FT;
  const near = 0x1555 / 256, far = 0x2aaa / 256;
  if (lens) {
    const a = smooth((speedFt - slow) / (top - slow));
    return { dist: near, zoom: (0xc000 / 0x10000) * (1 + (INERTIA_LENS_MOST - 1) * a) };
  }
  const a = smooth((speedFt - slow) / (fast - slow)), b = smooth((speedFt - fast) / (top - fast));
  return { dist: near + (far - near) * a + far * 0.5 * b, zoom: (0xc000 + (0x10000 - 0xc000) * a) / 0x10000 };
}

/**
 * The other games' chase views and the port's own, each a view of its own number so the replay, the short cycle and the
 * saved view keep them apart. `follow: "instant"` takes the truck's heading each frame (MTM1 has no easing); `aheadFt`
 * looks at a point that far ahead of the truck instead of the truck. `system` says which camera system lists the view.
 *
 * MTM1 1.00 (MTM1_MONSTER_EXE_ANALYSIS.md 10): Chase near 0x2aaa, pitch 0x800, zoom 0x6000; Chase far 0x4000, pitch
 * 0x1000, zoom 0x10000; the Goodyear Blimp 64 ft straight over a point 32 ft ahead of the truck, looking down. Its
 * cockpit and Racecam are drawn as MTM2's (0 and 4).
 *
 * OMTM2 (the port's own): Chase Near and Chase Far at MTM2's distances with the standard lens (zoom 0x10000, 90 degrees
 * across). Each view's distance is `OMTM2_CHASE`, the one place to tune them.
 */
/** OMTM2's chase distances, 1/256 ft (MTM2's Chase Near and Chase Far for now). */
export const OMTM2_CHASE = Object.freeze({ near: 0x1555, far: 0x2aaa });
export const EXTRA_MODES = Object.freeze([
  { id: 11, name: msg("Chase Near"), choice: msg("MTM1 Chase Near"), system: "mtm1", dist: 0x2aaa, pitch: 0x800, offset: 0, zoom: 0x6000, follow: "instant" },
  { id: 12, name: msg("Chase Far"), choice: msg("MTM1 Chase Far"), system: "mtm1", dist: 0x4000, pitch: 0x1000, offset: 0, zoom: 0x10000, follow: "instant" },
  { id: 13, name: msg("Goodyear Blimp"), choice: msg("MTM1 Goodyear Blimp"), system: "mtm1", dist: 0x4000, pitch: 0x3fff, offset: 0, zoom: 0x10000, follow: "instant", aheadFt: 32 },
  { id: 19, name: msg("Chase Near"), choice: msg("OMTM2 Chase Near"), system: "omtm2", dist: OMTM2_CHASE.near, pitch: 0x800, offset: 0, zoom: 0x10000 },
  { id: 14, name: msg("Chase Far"), choice: msg("OMTM2 Chase Far"), system: "omtm2", dist: OMTM2_CHASE.far, pitch: 0x800, offset: 0, zoom: 0x10000 },
  // 4x4 Evolution 2 (EVO2_EXE_ANALYSIS.md 10): its Inertia, Sky Cam, Chase Near and Chase Far. Evo's zoom 1.3333 is
  // MTM2's 0xc000 (73.7 degrees across). `aimFt` raises the point the camera looks at and swings round; `followRate` is
  // the heading's lag per second. The Inertia view's distance is worked out from the speed (`EVO_INERTIA`).
  { id: 15, name: msg("Inertia"), choice: msg("EVO Inertia"), system: "evo", dist: 0x100, pitch: 0, offset: 0, zoom: 0x10000, evoInertia: true, aimFt: 5, followRate: 3.5 },
  { id: 16, name: msg("Sky Cam"), choice: msg("EVO Sky Cam"), system: "evo", dist: Math.round(100 * Math.SQRT2 * 256), pitch: 0x2000, offset: 0, zoom: 0x10000, followRate: 0.5 },
  { id: 17, name: msg("Chase Near"), choice: msg("EVO Chase Near"), system: "evo", dist: 0x1964, pitch: 0, offset: 0, zoom: 0xc000, aimFt: 7 },
  { id: 18, name: msg("Chase Far"), choice: msg("EVO Chase Far"), system: "evo", dist: 0x1fff, pitch: 0x800, offset: 0, zoom: 0x10000, aimFt: 10 },
]);

/**
 * 4x4 Evolution 2's Inertia view (0x5f4840): a speed share `s` eased at 5 a second toward forward ft/s x 0.01, the eye
 * 40 s + 1 ft behind the driver's head and 5 ft over it, looking at a point 5 ft over the vehicle. The driver's head is
 * the .TRK's; the port takes 3 ft over the origin for every vehicle.
 */
export const EVO_INERTIA = Object.freeze({ perFtS: 0.01, ease: 5, reach: 40, base: 1, headFt: 3 });

/**
 * The Hood: Community Patch 4's for every truck (game/hood-eye.js), and 4x4 Evolution 2's for an Evolution vehicle
 * (game/evo-hood.js; OpenMetalCrush's, user 2026-12-14). In every camera system, right after the cockpit, where CP4 has
 * it, and first in the EVO system's own list, where 4x42.exe numbers it (mode 0, before the Cockpit). Like the cockpit it stays on its truck, takes no mouse look or wheel zoom,
 * and has the game's lens; the body is drawn.
 */
export const HOOD_MODE = Object.freeze({ id: 20, name: msg("Hood"), hood: true });

/**
 * The view list with the Hood after the cockpit (or first) while the watched truck has an eye for it; without one, a
 * list that names the Hood (EVO's) goes without it.
 */
export function withHood(views, hood) {
  if (!hood) return views.filter((v) => v !== HOOD_MODE.id);
  if (views.includes(HOOD_MODE.id)) return views;
  const at = views.indexOf(0);
  return at < 0 ? [HOOD_MODE.id, ...views] : [...views.slice(0, at + 1), HOOD_MODE.id, ...views.slice(at + 1)];
}

/** A view by its number: the game's ten, the Inertia view, the Hood, or one of `EXTRA_MODES`. */
export const cameraMode = (id) => CAMERA_MODES[id] ?? (id === INERTIA_MODE.id ? INERTIA_MODE : id === HOOD_MODE.id ? HOOD_MODE : EXTRA_MODES.find((m) => m.id === id));

/**
 * The camera systems (Options, Advanced, Cameras; the port's own choice, apart from the physics): the views the Camera
 * key steps through, in order. MTM2's are the game's ten; MTM1's its five; OMTM2's the cockpit and its own Chase Near and
 * Chase Far. The Inertia view joins any of them with the Z-mode cameras option.
 */
export const CAMERA_SYSTEMS = Object.freeze({
  omtm2: Object.freeze({ name: msg("OMTM2"), views: Object.freeze([0, 19, 14]) }),
  mtm2: Object.freeze({ name: msg("MTM2"), views: Object.freeze(CAMERA_MODES.map((m) => m.id)) }),
  mtm1: Object.freeze({ name: msg("MTM1"), views: Object.freeze([0, 11, 12, 13, 4]) }),
  // 4x4 Evolution 2's views a slot can take, in 4x42.exe's order (EVO2_EXE_ANALYSIS.md 10.5: the pause menu steps a slot
  // through modes 0 to 6), the Window view (2) not ported: Hood, Cockpit, Inertia, Sky Cam, Chase Near, Chase Far.
  evo: Object.freeze({ name: msg("EVO"), views: Object.freeze([HOOD_MODE.id, 0, 15, 16, 17, 18]) }),
});
export const DEFAULT_CAMERA_SYSTEM = "omtm2";
/** A camera system by its id, the default for an unknown one. */
export const cameraSystem = (id) => CAMERA_SYSTEMS[id] ?? CAMERA_SYSTEMS[DEFAULT_CAMERA_SYSTEM];
/** The views the Camera key steps through: the system's, and the Inertia view with `inertia`. */
export const systemViews = (id, inertia = false) => [...cameraSystem(id).views, ...(inertia ? [INERTIA_MODE.id] : [])];
/** The view a number key picks in a system (`modeForShortcut`'s index): the system's views in order, else null. */
export const systemShortcut = (id, index) => (index === null ? null : cameraSystem(id).views[index] ?? null);
/**
 * The ten number keys' views (OMC cameras.rs `shortcut_views`, OpenMetalCrush PR #20 by och-dx): with the short cycle on
 * (`short`, its list), the first ten views it holds in its order; else the camera system's views. A slot past the end
 * picks nothing.
 */
export function shortcutViews(system, short = null) {
  const views = short ? shortViews(short) : [...cameraSystem(system).views];
  return views.slice(0, 10);
}
/** The view a number key picks (`modeForShortcut`'s index) among `shortcutViews`, or null. */
export const shortcutView = (system, short, index) => (index === null ? null : shortcutViews(system, short)[index] ?? null);

/** The camera systems a caption may name after a view, the port's own and OMC's included (`cameraDisplayName`). */
const SYSTEM_SUFFIXES = ["OMTM2", "MTM2", "MTM1", "EVO", "OMC", "OpenMTM2", "Z-mode"];
/**
 * A view's name with the camera systems that list it (OMC cameras.rs `camera_display_name`, OpenMetalCrush PR #20 by
 * och-dx), so the views of the same name are told apart: "Chase Far (MTM2)", "Chase Far (OMTM2)", "Cockpit (OMTM2 /
 * MTM2 / MTM1 / EVO)". The Inertia view of the Z-mode cameras option is the port's own: "Inertia (OpenMTM2 / Z-mode)".
 * The Hood is in every system, so it goes by its name alone.
 * `tr` translates the name; a translation that already ends in systems in brackets has them replaced, since a
 * language's wording may name the wrong ones.
 */
export function cameraDisplayName(mode, tr = (text) => text) {
  if (!mode) return "";
  let name = String(tr(mode.name) ?? "").trim();
  for (let m; (m = /^(.*)\(([^()]*)\)$/.exec(name));) {
    const parts = m[2].split("/").map((part) => part.trim().toLowerCase());
    if (!parts.every((part) => SYSTEM_SUFFIXES.some((system) => system.toLowerCase() === part))) break;
    name = m[1].trimEnd();
  }
  if (!name) name = mode.name;
  if (mode.hood) return name;
  const systems = mode.id === INERTIA_MODE.id ? "OpenMTM2 / Z-mode"
    : Object.values(CAMERA_SYSTEMS).filter((system) => system.views.includes(mode.id)).map((system) => system.name).join(" / ");
  return `${name} (${systems})`;
}

/** The mode after `mode` going forward (View) or back (Shift + View), wrapping 0 to 9 (`count` 11 takes the Inertia view in). */
export const nextMode = (mode, back = false, count = CAMERA_MODES.length) => (Math.min(mode, count - 1) + (back ? count - 1 : 1)) % count;

/** The short camera cycle as the port first had it: the cockpit, Chase Near and Chase Far. */
export const DEFAULT_SHORT_VIEWS = Object.freeze([0, 1, 2]);
/** Every view the short cycle may hold, in order: the game's ten, the Inertia view, every system's own and the Hood. */
export const SHORT_VIEW_CHOICES = Object.freeze([...CAMERA_MODES, INERTIA_MODE, ...EXTRA_MODES, HOOD_MODE]);
/** The views in the short cycle (Options, Advanced): those of `list` that are views, once each, in order; the default when none are. */
export function shortViews(list) {
  const ids = Array.isArray(list) ? SHORT_VIEW_CHOICES.map((m) => m.id).filter((id) => list.includes(id)) : [];
  return ids.length ? ids : [...DEFAULT_SHORT_VIEWS];
}
/** The view after `mode` in `views`, or before it going back; from a view not in the list, its first (or last going back). */
export function nextInList(mode, views, back = false) {
  const i = views.indexOf(mode);
  if (i < 0) return back ? views[views.length - 1] : views[0];
  return views[(i + (back ? views.length - 1 : 1)) % views.length];
}

/**
 * The view a race starts in: the saved one when the Camera key reaches it (one of the camera system's views, or with the
 * short cycle on one of its views, which may be another system's), else the system's third (or last).
 */
export function startView(system, inertia, saved, shortCycle = false, shortList = null) {
  const views = systemViews(system, inertia);
  const reachable = shortCycle ? [...views, ...shortViews(shortList)] : views;
  // The default skips the Hood, which EVO's list names first.
  const plain = views.filter((v) => v !== HOOD_MODE.id);
  return reachable.includes(saved) ? saved : plain[Math.min(2, plain.length - 1)];
}

/** Whether the Camera keys turn a view: every external view but the Hood (the BlimpCam and RaceCam turn their gaze). */
export const turnsWithKeys = (mode) => mode !== 0 && mode !== HOOD_MODE.id && !!cameraMode(mode);
/**
 * The turn kept for an external view from the last races (`settings.cameraTurn`, radians): round the truck for a chase
 * view, the gaze for the BlimpCam and RaceCam; 0 for the others.
 */
export const keptTurn = (turns, mode) => {
  const kept = Number(turns?.[mode]);
  return turnsWithKeys(mode) && Number.isFinite(kept) ? kept : 0;
};
/** `turns` with a view's turn round the truck set, to keep for the next races. */
export const keepTurn = (turns, mode, turn) => ({ ...(turns ?? {}), [mode]: turn });
/** `kept` (a view's kept tilts or turns) without `mode`'s: Recenter Camera forgets them. */
export const forgetKept = (kept, mode) => { const out = { ...(kept ?? {}) }; delete out[mode]; return out; };

/** The BlimpCam (3) and the RaceCam (4) stand still: the Camera keys turn their gaze rather than move them round the truck. */
export const fixedGaze = (mode) => mode === 3 || mode === 4;
/**
 * How far the Camera Up and Down keys may tilt a view from its own pitch (game angle units), or null for a view they do
 * not tilt (OMC camera_rig.rs `tilt`): a chase view keeps to the game's pitches; the BlimpCam and RaceCam tilt their
 * gaze as far as the mouse look may (game/camera-look.js LOOK_PITCH_MAX, 1.2 radians).
 */
export function tiltRange(mode) {
  if (mode === 0 || mode === HOOD_MODE.id) return null;
  if (fixedGaze(mode)) { const limit = (LOOK_PITCH_MAX / (Math.PI * 2)) * 65536; return [-limit, limit]; }
  const base = cameraMode(mode)?.pitch;
  return base === undefined ? null : [CAMERA_PITCH_MIN - base, CAMERA_PITCH_MAX - base];
}
/**
 * The turn View Forward (`back` false) or View Backward (`back` true) gives an external view, radians (OMC camera_rig.rs
 * `select_direction`): straight ahead or straight back whatever the view's own heading, so even a side view faces forward.
 */
export const directionTurn = (mode, back) => (back ? Math.PI : 0) - ((cameraMode(mode)?.offset ?? 0) / 65536) * Math.PI * 2;
/**
 * Whether Look Back is held only (momentary) or latched by its press, in the cockpit and in the other views (Options,
 * Keys, Camera Behavior: `momentaryCockpitLookBack`, `momentaryExternalLookBack`, both on by default; OMC settings.rs,
 * OpenMetalCrush PR #25 by och-dx).
 */
export const lookBackModes = (settings) => ({ cockpit: settings?.momentaryCockpitLookBack !== false, external: settings?.momentaryExternalLookBack !== false });
/**
 * Look Forward and Look Back in a race for a frame (OMC camera_rig.rs `step_race_direction`, OpenMetalCrush PR #25 by
 * och-dx, and 762a4e8). `press` is the last press not yet acted on, `{ view, back }` or null, taken up only on the view
 * it was made on; `keys` the actions held (`viewForward`, `viewBackward`); `heldBack` whether the view was held back last
 * frame; `modes` `lookBackModes`. Returns `select`, the direction a press sets for good (`selectDirection`; null for
 * none): Look Forward always, Look Back where it is latched. And `back`, a view other than the cockpit held back this
 * frame only (momentary): it looks straight back past the truck while held and, let go, faces as it did, its own turn
 * untouched and nothing kept. `edge` is true when `back` changed: the chase's lag is dropped, so it turns at once.
 */
export function raceDirection(view, press, keys, heldBack, modes) {
  const momentary = view === 0 ? modes.cockpit : modes.external;
  const select = press && press.view === view && (!press.back || !momentary) ? !!press.back : null;
  const back = view !== 0 && momentary && !!keys.viewBackward && !keys.viewForward;
  return { select, back, edge: back !== !!heldBack };
}
/**
 * The way the Camera Left and Right keys (or the right stick, `padTurn`, right positive) turn an external view: +1 left,
 * -1 right, a key over the stick (OMC camera_rig.rs `turn`). The BlimpCam and RaceCam turn their gaze, the other way.
 */
export function viewTurnWay(mode, left, right, padTurn = 0) {
  const keys = (left ? 1 : 0) - (right ? 1 : 0);
  const way = keys !== 0 ? keys : -(Number(padTurn) || 0);
  return fixedGaze(mode) ? -way : way;
}

/** The head in the cockpit view: Look Back's look behind and the head's angle, radians (yaw right, pitch up). */
export const COCKPIT_HEAD = Object.freeze({ back: false, yaw: 0, pitch: 0, keys: false });
/**
 * The head in the cockpit for a frame (OMC camera_rig.rs `step_cockpit`, OpenMetalCrush PR #4 and #25 by och-dx). `keys`
 * are the camera actions held (`viewLeft`, `viewRight`, `cameraUp`, `cameraDown`, `viewForward`, `viewBackward`); `pad` the right stick (`turn` right, `tilt` up, -1..1). Look Forward or
 * Look Back held centre the head; with `momentary` (Options, Keys, "Momentary Look Back (Cockpit)", on by default) the
 * head looks behind only while Look Back is held, and without it the look behind stays as the last press left it
 * (`selectDirection`) until Look Forward is pressed. Otherwise the Camera keys or the stick set the head's angle
 * (game/cockpit3d.js `stepCockpitLook`), and letting go brings it back ahead: the keys at once, the stick eased.
 */
export function stepCockpitHead(head, keys, pad, dt, tiltSwap = false, momentary = true) {
  const back = momentary ? !!keys.viewBackward && !keys.viewForward : !!head?.back;
  if (keys.viewForward || keys.viewBackward) return { back, yaw: 0, pitch: 0, keys: true };
  const held = !!(keys.viewLeft || keys.viewRight || keys.cameraUp || keys.cameraDown);
  const x = (keys.viewRight ? 1 : 0) - (keys.viewLeft ? 1 : 0);
  let y = (keys.cameraUp ? 1 : 0) - (keys.cameraDown ? 1 : 0);
  if (tiltSwap) y = -y;
  const stick = {
    x: keys.viewLeft || keys.viewRight ? x : Number(pad?.turn) || 0,
    y: keys.cameraUp || keys.cameraDown ? y : Number(pad?.tilt) || 0,
  };
  // The keys turn the head at once, and let go it faces ahead at once, as View Backward does: no swing between (user
  // 2026-12-18; OMC camera_rig.rs `step_cockpit`). The pad's stick still eases it.
  const look = held || head?.keys ? cockpitLookTarget(stick) : stepCockpitLook(head, stick, dt);
  return { back, yaw: look.yaw, pitch: look.pitch, keys: held };
}
/** The head's whole turn, radians right: behind with Look Back, plus the head's yaw. */
export const cockpitHeadTurn = (head) => (head.back ? Math.PI : 0) + head.yaw;
/**
 * The 2D cockpit's panel for the head (game angle units, render/cockpit.js `panelForLook`): the game has only four
 * pictures, so the nearest quarter turn (OMC camera_rig.rs `cockpit_panel_turn`).
 */
export function cockpitPanelTurn(head) {
  const quarter = Math.round(cockpitHeadTurn(head) / (Math.PI / 2));
  return (((quarter % 4) + 4) % 4) * 0x4000;
}

/**
 * The view a number key picks: 1 to 9 and 0 pick the ten views in order, 1 the cockpit, 2 Chase Near, 3 Chase Far,
 * 4 BlimpCam, 5 RaceCam, 6 Chase Front, 7 Chase Left, 8 Chase Right, 9 Chase Big Rear, 0 Chase Big Front. Returns null
 * for any other key, and for a number with Ctrl, Alt or Cmd held (a combination is never a single key's action).
 * `e` is a keyboard event.
 */
export function modeForShortcut(e) {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code ?? "");
  if (!m) return null;
  const n = Number(m[1]);
  return n === 0 ? 9 : n - 1;
}

/**
 * The game's lens. Every view has the same projection (MONSTER_EXE_ANALYSIS.md, "Chase camera geometry", the lens): at a
 * zoom of 0x10000 its frustum is |x| < z and |y| < z (0x526820's clip test), drawn over half the window's width
 * (`0x55dad0`), so 90 degrees across a 4:3 screen and 73.7 up its 480 lines. The cockpit and Chase Far both have zoom
 * 0x10000; the zoom scales the view plane, so Chase Near (0xc000) sees 73.7 degrees across.
 */
export const GAME_FOV_DEG = (2 * Math.atan(0.75) * 180) / Math.PI;
/** The horizontal field of view at zoom 0x10000 on a 4:3 screen, degrees: the game's, and the Field of view option's range. */
export const GAME_FOV_ACROSS_DEG = 90, FOV_ACROSS_MIN = 60, FOV_ACROSS_MAX = 120;

/**
 * The vertical base field of view of the external views (degrees, at zoom 0x10000) for the Field of view option
 * (`settings.chaseFov`, degrees across a 4:3 screen; the port's own, 90 the game's). The cockpit keeps the game's.
 */
export function fovBase(settings) {
  const across = Number(settings?.chaseFov);
  if (!Number.isFinite(across) || across === GAME_FOV_ACROSS_DEG) return GAME_FOV_DEG;
  const a = Math.max(FOV_ACROSS_MIN, Math.min(FOV_ACROSS_MAX, across));
  return (2 * Math.atan(Math.tan((a * Math.PI) / 360) * 0.75) * 180) / Math.PI;
}

/** The vertical field of view of a mode, degrees; the game's zoom factor scales the view plane. */
export const fovFor = (mode, baseDegrees = GAME_FOV_DEG) => {
  // The cockpit's 3D window is 90 degrees across 640 pixels: 73.7 degrees over the 480 of the screen.
  if (mode === 0 || mode === HOOD_MODE.id) return GAME_FOV_DEG;
  const zoom = (cameraMode(mode)?.zoom ?? 0x10000) / 0x10000;
  return (2 * Math.atan(Math.tan((baseDegrees * Math.PI) / 360) * zoom) * 180) / Math.PI;
};

/**
 * The chase camera's pitch as the player turns it (the camera panel's up and down, `0x50d970`): a quarter of the frame
 * time a frame, which is 0x4000 a second (90 degrees), and the pitch held to 0..0x3fff (`0x52b110` lifts one below 0).
 * Choosing a view sets the mode's own pitch again (`0x52b780`).
 */
export const CAMERA_PITCH_RATE = 0x4000, CAMERA_PITCH_MAX = 0x3fff;
/**
 * The Camera up and down keys tilt at the game's rate and are held to the game's pitches: never below the level, where
 * the placement lifts the pitch back to 0 (`0x52b110`), so a camera following a truck in the air never looks up at it
 * from beneath. (The port once tilted twice as fast and 45 degrees under the level; players found both hard to aim.)
 */
export const CAMERA_TILT_RATE = CAMERA_PITCH_RATE, CAMERA_PITCH_MIN = 0;
/** The pitch a mode is turned to by `pitchBy` (game angle units), held to CAMERA_PITCH_MIN..CAMERA_PITCH_MAX. */
export const turnedPitch = (mode, pitchBy) => Math.max(CAMERA_PITCH_MIN, Math.min(CAMERA_PITCH_MAX, (cameraMode(mode)?.pitch ?? 0) + pitchBy));
/**
 * "Camera clearance" (the port's own): how far over the ground the chase camera keeps, feet, where the game lets it
 * touch the ground; and how fast it settles back once it has been lifted, per second.
 */
export const CAMERA_CLEAR_FT = 6, CAMERA_SETTLE_PER_S = 2;
/**
 * The steepest the clearance tilts the camera, game angle units (67.5 degrees): where the ground cannot be cleared by
 * then, the game's own rule places the camera. Tilted on past the vertical it would look straight down from over the
 * truck, where a camera has no heading left to keep.
 */
export const CAMERA_CLEAR_MAX_PITCH = 0x3000;
/**
 * How high over the ground the line from the truck to a chase camera starts, feet, at the least (the port's own). The
 * game walks that line out from the truck's origin and stops where it meets the ground, which suits its own trucks,
 * whose origins ride 6 to 7 ft up. A low car's rides inches up (the hubs of a rally car made for 4x4 Evolution are over
 * its origin), so any rise met the line at once and left the camera inside the car. Those start from here instead.
 */
export const CAMERA_LINE_FT = 5;

/**
 * "Follow the slope" (the port's own, a Wreckfest-like chase camera; OpenMetalCrush's rule): how fast the camera takes
 * up the truck's slope (a share a second), the slope below which it stays level (radians, 2 degrees: bumps), the most it
 * follows (35 degrees), and how upright the truck must be for its slope to count (its up axis' height, 0.5: 60 degrees
 * of roll or pitch; past that it eases back to level).
 */
export const SLOPE_FOLLOW_PER_S = 3, SLOPE_DEAD = (2 * Math.PI) / 180, SLOPE_MOST = (35 * Math.PI) / 180, SLOPE_UPRIGHT = 0.5;

/**
 * The slope of the truck along the way the camera looks (`facing`, radians), from its body (`matrix` row-major, body to
 * world, z forward and x right), uphill positive; 0 while it is on its side or upside down, and below `SLOPE_DEAD`. The
 * body's slope, not the terrain's: on a bridge or a deck the terrain under the truck is the gorge's.
 */
export function truckSlope(matrix, yaw, facing) {
  if (matrix[4] < SLOPE_UPRIGHT) return 0;
  const rel = facing - yaw, c = Math.cos(rel), s = Math.sin(rel);
  const d = [c * matrix[2] + s * matrix[0], c * matrix[5] + s * matrix[3], c * matrix[8] + s * matrix[6]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len <= 1e-9) return 0;
  const slope = Math.asin(Math.max(-1, Math.min(1, d[1] / len)));
  return Math.abs(slope) < SLOPE_DEAD ? 0 : Math.max(-SLOPE_MOST, Math.min(SLOPE_MOST, slope));
}

/** The views Hill Following's Advanced looks ahead in: those from behind the truck. The front, side and sky views keep theirs. */
const PREVIEW_VIEWS = new Set([1, 2, 8, 10, 11, 12, 14, 15, 17, 18, 19]);

/**
 * Hill Following's Advanced (OpenMetalCrush PR #47, och-dx; the port's own): what the road ahead of the truck asks of the
 * camera, `[grade, framing]`, radians: the slope it follows, and how far the point it looks at is raised or lowered. The
 * road is read 42 to 128 ft ahead by speed, across a few feet so a rut does not count, and its change of grade
 * apart, so the camera rises as a crest comes. Well over the ground it is where the truck will land, from how it moves.
 * `height(x, z)` is the drawn ground and `deck(x, z, ceiling)` the highest bridge deck under `ceiling`, or null
 * (game/camera-decks.js); `prev` the truck's place a frame ago.
 */
export function hillPreview(pos, prev, facing, speedFt, dt, height, deck = null) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dx = Math.sin(facing), dz = Math.cos(facing);
  const road = (x, z, ceiling) => {
    const ground = height(x, z), y = deck?.(x, z, ceiling) ?? null;
    return y !== null && y > ground ? { y, over: true } : { y: ground, over: false };
  };
  const sample = (d, ceiling) => {
    const x = pos[0] + dx * d, z = pos[2] + dz * d, centre = road(x, z, ceiling);
    const side = (offset) => {
      const s = road(x + dz * offset, z - dx * offset, ceiling);
      // A side probe can hang off a deck while the centre is still on it.
      return (centre.over || s.over) && Math.abs(centre.y - s.y) > 4 ? centre.y : s.y;
    };
    return (2 * centre.y + side(3) + side(-3)) * 0.25;
  };
  const reach = Math.min(128, 42 + Math.abs(speedFt) * 0.75), half = reach / 2;
  const here = sample(0, pos[1]);
  // The road's own level is walked forward: a crossing overhead cannot pull a low road up, and a rising approach can
  // reach a deck higher than the truck.
  const advance = (start, level) => {
    const steps = Math.ceil(half / 8);
    for (let i = 1; i < steps; i++) {
      const d = start + (half * i) / steps;
      level = road(pos[0] + dx * d, pos[2] + dz * d, level + 5).y;
    }
    return sample(start + half, level + 5);
  };
  const mid = advance(0, here), end = advance(half, mid);
  if (![here, mid, end].every(Number.isFinite)) return [0, 0];
  const near = Math.atan2(mid - here, half), far = Math.atan2(end - mid, half);
  let grade = 0.56 * near + 0.44 * far - 0.38 * clamp(near - far - 0.07, 0, 0.85);
  const air = smooth((pos[1] - here - 9) / 10);
  if (prev && air > 0 && dt > 0.0001 && dt < 0.2) {
    const [vx, vy, vz] = pos.map((v, k) => (v - prev[k]) / dt), v = Math.hypot(vx, vz);
    if (v > 5 && v < 300 && Math.abs(vy) < 180 && vx * dx + vz * dz > v * 0.5) {
      for (let i = 1; i <= 20; i++) {
        const s = i * 0.1, before = s - 0.1;
        const y = road(pos[0] + vx * s, pos[2] + vz * s, pos[1] + vy * before - 16.1 * before * before).y;
        if (pos[1] + vy * s - 16.1 * s * s > y + 5 && i < 20) continue;
        if (Number.isFinite(y)) grade += air * (Math.atan2(y + 5 - pos[1], v * s) - grade);
        break;
      }
    }
  }
  grade = clamp(grade, -0.85, SLOPE_MOST);
  grade *= smooth((Math.abs(grade) - 0.025) / 0.065);
  return [grade, clamp(grade * 0.32, -0.055, 0.14)];
}

/** The shortest signed turn from `from` to `to`, radians. */
const turnBetween = (from, to) => {
  // Heading accumulates across laps. Reduce the signed difference before shifting it into [-π, π).
  const turn = 2 * Math.PI;
  const gap = (to - from) % turn;
  return gap >= Math.PI ? gap - turn : gap < -Math.PI ? gap + turn : gap;
};

/**
 * A chase camera's state: the smoothed heading. `update` places the camera for a truck at `pos`
 * (game feet) heading `yaw`, and returns the camera's `position` and the point it `target`s.
 * `height(x, z)` is the ground's height; the camera stays above it, first by tilting up and then
 * by moving in, as the game does.
 */
export function createChaseCamera() {
  // `slope`: "Follow the slope", the truck's slope as the camera has taken it up so far, radians.
  let heading = null, lastMode = -1, settle = 0, inertia = null, lifted = null, lastPitch = null, evoShare = null, slope = null;
  // Hill Following's Advanced: the eased `[grade, framing]` and where the truck was a frame ago (`hillPreview`).
  let preview = null, previousPos = null;
  const loopView = createLoopView();
  return {
    reset() { heading = null; lastMode = -1; inertia = null; lifted = null; lastPitch = null; evoShare = null; slope = null; preview = null; previousPos = null; loopView.reset(); },
    /**
     * `turn` (radians) swings the camera round the truck and `scale` stretches its distance: the replay's rotate and zoom,
     * and Z mode's orbit. `speedFt` is the truck's speed, which the Inertia view's distance follows; that view's result
     * carries its `zoom` factor too. `pitchBy` (game angle units) turns the camera up or down from the mode's pitch
     * (`turnedPitch`). `clearFt` keeps the camera that far over the ground ("Camera clearance"), easing it back down
     * once the ground falls away; 0 is the game's rule, which lets it touch the ground. `look` (`{ yaw, pitch }`, radians;
     * game/camera-look.js) turns the camera round the truck at once, past the heading's easing: the mouse's look.
     * `solid(x, y, z)`, when given, says a point is inside a ground box (game/ground-boxes.js `createBoxSolid`): the
     * camera is pulled in to stay out of them as out of the ground, so in a tunnel built of ground boxes it stays under
     * the roof and between the walls (an OpenMTM2 addition; the game's camera knows only the terrain).
     * `blocked(from, to)`, when given, is the share of the line from the truck to the camera at which something solid
     * stands, or null (game/mesh-ground.js `viewBlocked`): the camera stops `VIEW_MARGIN_FT` short of it, so on a track
     * of meshes it stays under a tunnel's roof, over the road and out of the buildings (an OpenMTM2 addition).
     * `surfaces(from, to)`, when given, is the race's surface models' `segmentHit` (game/surface-models.js) and `matrix`
     * the truck's (row-major, body to world): Community Patch 4 beta 0.54 hotfix 4's chase camera on a loop and its line
     * of sight (CP4_EXE_ANALYSIS.md 21.3, 21.4).
     * `followSlope` ("Follow the slope", the port's own; needs `matrix`): the camera keeps its angle to the truck up and
     * down hills (`truckSlope`), eased in; off, it pitches from the horizon as the game does.
     * `advancedHill` (Hill Following's Aggressive) reads the road ahead instead (`hillPreview`), over `roadHeight(x, z)`
     * (else `height`) and the bridges of `deck(x, z, ceiling)`, fading out as the view turns from the way it drives.
     * With `balancedHill` besides (Balanced) the camera goes halfway between `followSlope` and `advancedHill`, each eased by
     * itself, and is aimed by half the preview's framing.
     */
    update(mode, pos, yaw, height, dt, { turn = 0, scale = 1, speedFt = 0, pitchBy = 0, clearFt = 0, look = null, solid = null, blocked = null, inertiaLens = false, surfaces = null, matrix = null, followSlope = false, advancedHill = false, balancedHill = false, roadHeight = height, deck = null, truckScale = 1 } = {}) {
      // A truck at another size (Tiny trucks) is seen from that share of the distance, aimed at that share of the height.
      scale *= truckScale;
      const m = cameraMode(mode);
      if (!m?.dist) throw new RangeError(`camera mode ${mode} is not a chase view`);
      // Choosing a view arms a two second timer (0x52b780); nothing else is blended: the distance, pitch
      // and zoom change at once and only the heading, which follows the truck's, takes time.
      if (mode !== lastMode) { lastMode = mode; settle = 2; lifted = null; slope = null; preview = null; previousPos = null; }
      const wanted = yaw + ANGLE(m.offset) + turn;
      if (heading === null) heading = wanted;
      else if (m.id === 5 || m.id === 9) {
        // The front views ease the heading only until the timer runs out or it has nearly caught up;
        // after that they hold it rigidly (0x52b110).
        settle -= dt;
        const gap = turnBetween(heading, wanted);
        if (settle > 0 && Math.abs(gap) >= (0x100 / 65536) * Math.PI * 2) heading += gap * Math.min(1, 4 * dt);
        else { settle = 0; heading = wanted; }
      } else if (m.follow === "instant") {
        // MTM1's views take the truck's heading as it is, every frame.
        heading = wanted;
      } else {
        // The others follow the truck's heading by 4 per second of the remaining difference, always (Evo's own rates).
        heading += turnBetween(heading, wanted) * Math.min(1, (m.followRate ?? 4) * dt);
      }
      const origin = pos;
      if (m.aimFt) pos = [pos[0], pos[1] + m.aimFt * truckScale, pos[2]];
      // A view that looks ahead of the truck (MTM1's Goodyear Blimp) stands over that point instead.
      if (m.aheadFt) pos = [pos[0] + Math.sin(yaw) * m.aheadFt * truckScale, pos[1], pos[2] + Math.cos(yaw) * m.aheadFt * truckScale];
      let dist = (m.dist / 256) * scale, zoom = null;
      if (m.inertia) {
        // Eased, about a second to settle: the camera drifts out as the truck gathers speed and back in as it slows.
        const want = inertiaView(speedFt, { lens: inertiaLens });
        if (!inertia) inertia = { ...want };
        const k = Math.min(1, 1.5 * dt);
        inertia.dist += (want.dist - inertia.dist) * k;
        inertia.zoom += (want.zoom - inertia.zoom) * k;
        dist = inertia.dist * scale;
        zoom = inertia.zoom;
      }
      let evoPitch = 0;
      if (m.evoInertia) {
        const E = EVO_INERTIA;
        const want = Math.max(0, speedFt * E.perFtS);
        evoShare = evoShare === null ? want : evoShare + (want - evoShare) * Math.min(1, E.ease * dt);
        // The eye is the head's height over the aim point and (40 s + 1) behind it.
        const back = E.reach * evoShare + E.base;
        dist = Math.hypot(back, E.headFt) * scale;
        evoPitch = Math.atan2(E.headFt, back);
      }
      const lookPitch = look?.pitch ?? 0;
      const playerPitch = Math.max(ANGLE(CAMERA_PITCH_MIN), Math.min(ANGLE(CAMERA_PITCH_MAX), ANGLE(pitchBy ? turnedPitch(mode, pitchBy) : m.pitch) + evoPitch + lookPitch));
      const facing = heading + (look?.yaw ?? 0);
      // "Follow the slope": the camera keeps its angle to the truck, not to the horizon. Uphill it drops (below the
      // horizon as far as the slope), downhill it rises; eased, so bumps and landings do not shake it.
      const looksAhead = advancedHill && PREVIEW_VIEWS.has(mode), balanced = advancedHill && balancedHill;
      let taken = 0, framing = 0;
      if (looksAhead) {
        const blend = smooth((Math.cos(facing - yaw) - 0.25) / 0.65);
        const want = hillPreview(origin, previousPos, facing, speedFt, dt, roadHeight, deck);
        previousPos = [...origin];
        const old = preview ?? want;
        const k = 1 - Math.exp((-Math.max(0, dt) * (want[0] < old[0] ? 7 : 4.5)) / 0.75);
        preview = old.map((v, i) => v + (want[i] - v) * k);
        taken = preview[0] * blend;
        framing = preview[1] * blend;
      } else { preview = null; previousPos = null; }
      if (matrix && (balanced || (!looksAhead && followSlope))) {
        const want = truckSlope(matrix, yaw, facing);
        slope = slope === null ? want : slope + (want - slope) * Math.min(1, SLOPE_FOLLOW_PER_S * dt);
      } else slope = null;
      if (balanced) {
        taken = ((slope ?? 0) + taken) * 0.5;
        framing *= 0.5;
      } else if (!looksAhead) taken = slope ?? 0;
      const pitch = Math.max(ANGLE(CAMERA_PITCH_MIN) - Math.max(0, taken), Math.min(ANGLE(CAMERA_PITCH_MAX), playerPitch - taken));
      const at = (t, p) => [pos[0] - Math.sin(facing) * Math.cos(p) * t, pos[1] + Math.sin(p) * t, pos[2] - Math.cos(facing) * Math.cos(p) * t];
      // Tilt up in 0x200 steps (at most 0x3fff) until the camera at full distance is over the ground, or `clear` feet
      // over it; `most` caps the pitch. Returns the tilt and whether it got there.
      const raise = (clear, most = Infinity) => {
        let tilt = pitch;
        for (let i = 0, extra = 0; i < 32; i++, extra += 0x200) {
          if (pitch + ANGLE(extra) > most) return { tilt, clear: false };
          tilt = pitch + ANGLE(extra);
          const c = at(dist, tilt);
          if (height(c[0], c[2]) + clear <= c[1]) return { tilt, clear: true };
          if (extra + 0x200 > 0x3fff) break;
        }
        return { tilt, clear: false };
      };
      let { tilt } = raise(0);
      // With a clearance the camera tilts on to clear the ground by that much, no steeper than the cap, and rises at
      // once and settles back slowly, so a crest does not jerk it about. Where it cannot, the game's tilt stands.
      if (clearFt > 0) {
        const lift = raise(clearFt, ANGLE(CAMERA_CLEAR_MAX_PITCH));
        if (lift.clear && lift.tilt > tilt) tilt = lift.tilt;
        // A pitch the player changed (a tilt, a look) is followed at once, down as fast as up.
        if (lastPitch !== null && Math.abs(playerPitch - lastPitch) > 1e-6) lifted = null;
        lifted = lifted === null || tilt > lifted ? tilt : lifted + (tilt - lifted) * Math.min(1, CAMERA_SETTLE_PER_S * dt);
        tilt = lifted;
      }
      lastPitch = playerPitch;
      // Then the largest of 32 steps along the ray that is still over it (the game's rule: the clearance only tilts the
      // camera, since near the truck nothing is that far over the ground).
      // A ground box counts once the line has been out of every box: a truck standing on a bridge's deck is within the
      // camera's margin of it (an Evolution truck's middle is about a foot over its deck), and the line leaving the deck
      // is not one running into a wall.
      // A low truck's line starts `CAMERA_LINE_FT` over the ground, and comes down to the camera's own place at its far end.
      const lift = Math.max(0, height(pos[0], pos[2]) + CAMERA_LINE_FT - pos[1]);
      const along = (s) => { const c = at(s, tilt); if (lift > 0 && dist > 0) c[1] += lift * (1 - s / dist); return c; };
      const from = along(0);
      let t = dist, clearOfBoxes = !(solid && solid(from[0], from[1], from[2]));
      for (let i = 1; i <= 32; i++) {
        const c = along((dist * i) / 32);
        if (c[1] < height(c[0], c[2])) { t = (dist * (i - 1)) / 32; break; }
        if (!solid) continue;
        if (!solid(c[0], c[1], c[2])) clearOfBoxes = true;
        else if (clearOfBoxes) { t = (dist * (i - 1)) / 32; break; }
      }
      if (blocked && t > 0) {
        const f = blocked(from, along(t));
        if (f !== null) t = Math.max(0, f * t - VIEW_MARGIN_FT);
      }
      let position = along(t);
      // CP4 beta 0.54 hotfix 4 (21.4): over a surface model and tipped past the vertical, the view swings into the
      // truck's own frame, so it follows round a loop; then (21.3) the line from just over the truck is kept clear.
      if (surfaces && matrix) {
        const offset = ANGLE(m.offset ?? 0) + turn + (look?.yaw ?? 0);
        const swing = loopView.update({ pos, matrix, dist, pitch: tilt, offset, dt, blocked: surfaces });
        if (swing.share > 0) position = position.map((v, k) => v + (swing.position[k] - v) * swing.share);
        position = clearSight(surfaces, pos, position);
      } else if (!surfaces) loopView.reset();
      const target = [...pos];
      // By the camera's own distance, so the truck stays near the middle when something has pulled the camera in.
      if (framing) target[1] += Math.hypot(position[0] - pos[0], position[2] - pos[2]) * Math.tan(framing);
      return zoom === null ? { position, target } : { position, target, zoom };
    },
  };
}

/** The cockpit's eye in the truck's own frame, feet: 4 up and 1 forward of the truck's origin (0x553cf0). */
export const COCKPIT_EYE = Object.freeze([0, 4, 1]);

/** Ground height for a camera, from the simulation's terrain. */
export const groundHeightFn = (terrain) => (x, z) => terrainHeightAt(terrain, x, z);

/** The field of view that goes with the game's zoom factor (16.16, 0x1000 to 0x8000) in the two special views. */
export const zoomToFov = (zoom, baseDegrees = GAME_FOV_DEG) => (2 * Math.atan(Math.tan((baseDegrees * Math.PI) / 360) * zoom) * 180) / Math.PI;
/** The special views' zoom from their horizontal distance to the truck: 65536 / (distance x 0.0625), held to 0x1000..0x8000, as a factor. */
export const distanceZoom = (horizontalFt) => Math.max(0x1000, Math.min(0x8000, 65536 / Math.max(horizontalFt * 0.0625, 1e-9))) / 65536;

/** The camera's view of `target` from `position`: yaw and pitch clamped as the game does, as a point to look at, plus the zoom. */
function lookFrom(position, target, maxPitch, extraZoom = null) {
  const dx = target[0] - position[0], dy = target[1] - position[1], dz = target[2] - position[2];
  const horizontal = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.max(-maxPitch, Math.min(maxPitch, Math.atan2(-dy, horizontal)));
  const reach = 100;
  return {
    position, zoom: extraZoom ?? distanceZoom(horizontal),
    target: [position[0] + Math.sin(yaw) * Math.cos(pitch) * reach, position[1] - Math.sin(pitch) * reach, position[2] + Math.cos(yaw) * Math.cos(pitch) * reach],
  };
}

/** The average of the course's straights' midpoints, feet (the game's `0x730728`, read as the course loads). */
export function courseCentroid(course) {
  const segments = course.filter((g) => g.startFt && g.endFt);
  if (!segments.length) return null;
  const sum = [0, 0, 0];
  for (const g of segments) for (let k = 0; k < 3; k++) sum[k] += (g.startFt[k] + g.endFt[k]) / 2;
  return sum.map((v) => v / segments.length);
}

/**
 * BlimpCam (0x52c280): the camera hangs 100 ft from the truck on the line to a point 1000 ft above the
 * course's centre, looking back at it (pitch within 67.5 degrees), zoomed by its horizontal distance.
 */
export const BLIMP_CAM_HEIGHT_FT = 1000, BLIMP_CAM_REACH_FT = 100;
export function blimpCamera(truckPos, centroid) {
  const high = [centroid[0], centroid[1] + BLIMP_CAM_HEIGHT_FT, centroid[2]];
  const d = [high[0] - truckPos[0], high[1] - truckPos[1], high[2] - truckPos[2]];
  const length = Math.hypot(...d);
  const k = length > BLIMP_CAM_REACH_FT ? BLIMP_CAM_REACH_FT / length : 1;
  const position = [truckPos[0] + d[0] * k, truckPos[1] + d[1] * k, truckPos[2] + d[2] * k];
  return lookFrom(position, truckPos, (0x3000 / 65536) * Math.PI * 2);
}

/** Without a course the BlimpCam has no centre to hang over: it looks down from above and behind. */
export function blimpCameraNoCourse(pos, yaw, height) {
  const position = [pos[0] - Math.sin(yaw) * 160, Math.max(pos[1] + 250, height(pos[0], pos[2]) + 40), pos[2] - Math.cos(yaw) * 160];
  return { position, target: [...pos], zoom: 1 };
}

/**
 * RaceCam (0x52ba90): the camera stands on the straight the truck is heading for, a quarter of the way along
 * it (the middle of a straight longer than 320 ft when the truck is nearer the middle than the start), held at
 * least 14 ft over the highest ground between it and the truck, and no farther than the view allows.
 * `straights` are the course's straights (`startFt`, `endFt`); the truck's `segment` is its index in the course
 * with the arcs in (straights at the even places); `height(x, z)` the ground; `viewCells` the view range in cells.
 */
export function raceCamera(straights, truckPos, segment, height, viewCells = 32) {
  if (!straights.length) return null;
  const k = (segment % 2 === 0 ? segment / 2 : (segment + 1) / 2) % straights.length;
  const { startFt: a, endFt: b } = straights[k];
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  let spot = [a[0] + d[0] * 0.25, a[1] + d[1] * 0.25, a[2] + d[2] * 0.25];
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  if (Math.hypot(...d) > 320) {
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    if (dist(truckPos, mid) < dist(truckPos, a)) spot = mid;
  }
  // Over the highest ground along the line of sight, plus 14 ft.
  let top = -Infinity;
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    top = Math.max(top, height(spot[0] + (truckPos[0] - spot[0]) * t, spot[2] + (truckPos[2] - spot[2]) * t));
  }
  if (spot[1] < top + 14) spot = [spot[0], top + 14, spot[2]];
  const v = [spot[0] - truckPos[0], spot[1] - truckPos[1], spot[2] - truckPos[2]];
  const horizontal = Math.hypot(v[0], v[2]), limit = (viewCells - 2) * 32;
  if (horizontal > limit) { const s = limit / horizontal; spot = [truckPos[0] + v[0] * s, truckPos[1] + v[1] * s, truckPos[2] + v[2] * s]; }
  return lookFrom(spot, truckPos, (0x37ff / 65536) * Math.PI * 2);
}

/**
 * Community Patch 3's chase-view mirror (`[Game] chaseMirrorPct`, `chaseMirrorAspect`, `chaseMirrorDragPct`; defaults 25,
 * 30 and 16, held to 5..60, 0..100 and 0..60): its width a percentage of the screen's (the drag one in a drag race, when
 * set), its height that percentage of its width, centred, its top a 32nd of the screen down. In screen pixels.
 */
export const CHASE_MIRROR = Object.freeze({ pct: 25, aspect: 30, dragPct: 16 });
/** The port's smaller mirror (Options, Chase mirror size): about two thirds of CP3's, so less of a climb is hidden. */
export const CHASE_MIRROR_SMALL = Object.freeze({ pct: 16, aspect: 30, dragPct: 12 });
/** The figures for the `chaseMirrorSize` setting: "small" or anything else (CP3's). */
export const chaseMirrorFigures = (size) => (size === "small" ? CHASE_MIRROR_SMALL : CHASE_MIRROR);
export function chaseMirrorRect(size, drag = false, figures = CHASE_MIRROR) {
  const pct = drag && figures.dragPct > 0 ? figures.dragPct : figures.pct;
  const w = Math.round((pct * size.x) / 100);
  const h = figures.aspect >= 1 ? Math.round((w * figures.aspect) / 100) : Math.round((pct * size.x) / 400);
  return { x: Math.round((size.x - w) / 2), top: Math.floor(size.y / 32), w, h };
}

/**
 * The readout of view `mode`'s own zoom (OMC camera_look.rs `normal_zoom_text`): the words to translate and the figure, or
 * null for the Hood, which has none. Above 1x is nearer. A chase view changes its distance, any other its lens.
 */
export function normalZoomText(mode, zoom) {
  const view = cameraMode(mode);
  if (!view || view.id === HOOD_MODE.id || !Number.isFinite(zoom) || zoom <= 0) return null;
  return [view.dist > 0 ? msg("Distance zoom <<1>>x") : msg("Camera zoom <<1>>x"), (1 / zoom).toFixed(2)];
}
