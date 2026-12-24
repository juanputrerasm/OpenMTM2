/*
  The read-only key lists of Options, Keys: System, Replay, Free Camera and GOLD / Z-mode (OMC ui/panels/options.rs
  `shortcut_reference`), with the browser game's own keys where they differ. Pure: a page is a list of `{ head }`,
  `{ note }` and `{ label, keys }`, the player's own keys and views read as they are now. `t` is the message table.

  Where the keys are read: ui/console.js, ui/race-chat.js, ui/gamepad-nav.js, ui/screens/race.js, ui/screens/replay.js,
  ui/fly-controller.js and ui/gold-mode.js. A key changed there is changed here.
*/
import { cameraDisplayName, cameraMode, shortcutViews } from "../cameras.js";
import { createStrings, msg } from "../strings.js";
import { codeLabel, mergeBindings } from "./bindings.js";
import { flyKeyLines } from "./fly-controls.js";

/** The pages, in the order of their sub-tabs, after Keyboard, Gamepad and Mouse. */
export const KEY_REFERENCE_PAGES = Object.freeze([
  { id: "system", name: msg("System") },
  { id: "replay", name: msg("Replay"), about: msg("Replay: review recorded race action. Pause, rewind, step through frames, change playback speed and switch views or trucks. To open it, select Instant replay in the race pause menu.") },
  { id: "fly", name: msg("Free Camera"), about: msg("Free Camera: fly around the track independently of any truck to explore the scenery, watch the action or take screenshots. Press B in a watched race or replay to toggle it. Choose a flight control scheme below.") },
  { id: "gold", name: msg("GOLD / Z-mode"), about: msg("GOLD mode: offline cheat and debug tools for testing the game. Type GOLD during a race to switch the mode on or off. Change the weather, inspect collision boxes, use autopilot or access Z-mode and slew controls.") },
]);

/** The rows of page `id` for `settings`. The Free Camera page's Fly-by controls list goes at its `{ flyControls }`. */
export function keyReference(id, settings = {}, t = createStrings()) {
  const bindings = mergeBindings(settings.bindings);
  const key = (action, modifier = "") => (bindings[action].length ? bindings[action].map((code) => modifier + codeLabel(code)).join(" / ") : t("Unassigned"));
  const head = (text) => ({ head: t(text) }), note = (text) => ({ note: t(text) });
  const rows = (list) => list.map(([label, keys]) => ({ label: t(label), keys }));
  const cameraKeys = [[msg("Camera Next"), key("camera")], [msg("Camera Previous"), key("camera", "Shift + ")]];
  const intro = [
    ...(KEY_REFERENCE_PAGES.find((page) => page.id === id)?.about ? [note(KEY_REFERENCE_PAGES.find((page) => page.id === id).about)] : []),
    note(msg("Fixed shortcuts are shown for reference. Commands using your assigned keys follow the Keyboard or Gamepad bindings.")),
  ];
  if (id === "system") {
    const short = settings.shortViewCycle ? settings.shortViews : null;
    return [...intro,
      head(msg("System Controls")),
      ...rows([
        // The page asks for no key of its own: F11 is the browser's, and the menus have a button.
        [msg("Toggle fullscreen (the browser's)"), "F11 / Ctrl + Cmd + F (Mac)"],
        [msg("Toggle console"), "Backquote / ISO backslash"],
        [msg("Close console"), "Esc"],
        [msg("Run console command"), "Enter"],
        [msg("Console command history"), "Up / Down"],
        [msg("Console autocomplete"), "Tab"],
      ]),
      head(msg("Camera Shortcuts")),
      ...rows([...cameraKeys, [msg("Previous truck"), key("nextTruck")], [msg("Next truck"), key("nextTruck", "Shift + ")]]),
      note(msg("Truck switching requires an external view.")),
      head(msg("Direct Camera Selection")),
      ...shortcutViews(settings.cameraSystem, short).map((view, slot) => ({ label: cameraDisplayName(cameraMode(view), t), keys: `${(slot + 1) % 10} / Numpad ${(slot + 1) % 10}` })),
      note(short
        ? msg("Number keys select the first ten checked views in Short Camera Cycle order. V cycles through all selected views; unused slots do nothing.")
        : msg("Number keys select views from your Camera System. Enable Short Camera Cycle to choose your own slots. Unused slots do nothing.")),
      head(msg("Pause Menu")),
      ...rows([
        [msg("Pause / Resume"), key("pause")],
        [msg("Move selection"), "Tab / Shift + Tab"],
        [msg("Confirm selection"), "Enter / Space"],
        [msg("Gamepad navigation"), "Stick / D-pad, A"],
        [msg("Gamepad resume"), "B / Start"],
      ]),
      head(msg("Chat Controls")),
      ...rows([
        [msg("Open chat"), key("chat")],
        [msg("Send message"), "Enter"],
        [msg("Close chat"), "Esc"],
        [msg("Change chat channel"), "Tab"],
        [msg("Scroll chat history"), "Page Up / Page Down"],
        [msg("Quick chat (gamepad)"), "Hold Back / View"],
        [msg("Choose quick message"), "Right stick"],
      ]),
      note(msg("Release Back / View to send the selected quick message when chat is available.")),
    ];
  }
  if (id === "replay") {
    return [...intro,
      head(msg("Playback Controls")),
      ...rows([
        [msg("Play / Pause"), "Space"],
        [msg("Previous frame"), ", (Comma)"],
        [msg("Next frame"), ". (Period)"],
        [msg("Slower playback"), "["],
        [msg("Faster playback"), "]"],
        [msg("Play backward"), "R"],
        [msg("Play forward"), "F"],
        [msg("Go to beginning"), "Home"],
        [msg("Go to end"), "End"],
        [msg("Close replay"), "Esc / Gamepad B"],
      ]),
      head(msg("Replay Camera Controls")),
      ...rows([
        [msg("Camera Left"), "Left Arrow"],
        [msg("Camera Right"), "Right Arrow"],
        [msg("Camera Zoom In"), "Up Arrow"],
        [msg("Camera Zoom Out"), "Down Arrow"],
        [msg("Look Back (hold)"), "Backspace"],
        [msg("Toggle free camera"), "B"],
        [msg("Next truck"), "Tab"],
        [msg("Previous truck"), "Shift + Tab"],
        [msg("Select MTM2 camera"), "1-0 / Numpad 1-0"],
        ...cameraKeys,
        [msg("Names"), key("names")],
        [msg("FPS counter"), key("fps")],
      ]),
      note(msg("Replay uses the ten MTM2 camera slots and its own arrow and playback shortcuts. When flying, the selected Free Camera control scheme takes priority.")),
    ];
  }
  if (id === "fly") {
    // The same lines as the list on the screen (O), less its last, Escape, which goes by where the camera is flown.
    const lines = flyKeyLines(settings.flyControls, { t }).slice(0, -1).map((line) => {
      const at = line.indexOf(": ");
      return at < 0 ? { note: line } : { label: line.slice(at + 2), keys: line.slice(0, at) };
    });
    return [...intro,
      head(msg("Spectator / Free Camera")),
      ...rows([
        [msg("Toggle free camera"), "B"],
        [msg("Previous watched truck"), "Left Arrow"],
        [msg("Next watched truck"), "Right Arrow"],
        [msg("Pause the race"), "P"],
        [msg("Pause menu"), "Esc"],
      ]),
      note(msg("Spectator mode starts in the free camera. In watched races, the arrows switch trucks while the free camera is off, and P pauses the race while the cameras still move.")),
      head(msg("Flight Controls")),
      { flyControls: true },
      ...lines,
      ...rows([
        [msg("Course follow speed"), "Up / Down"],
        [msg("Close replay"), "Esc"],
      ]),
      note(msg("Course following needs a track with a course.")),
    ];
  }
  return [...intro,
    head(msg("GOLD Controls")),
    ...rows([
      [msg("Toggle GOLD mode"), "Type GOLD"],
      [msg("Toggle FRAME overlay"), "Type FRAME"],
      [msg("Toggle the sound's waveform"), "Type DANCE"],
      [msg("Drive a dinosaur (needs MTM1's files)"), "Type TREX"],
      [msg("Reverse course"), "R"],
      [msg("Cycle autopilot"), "Ctrl / Alt + T"],
      [msg("Toggle collision boxes"), "Ctrl / Alt + B"],
      [msg("Cycle weather"), "Ctrl / Alt + W"],
      [msg("Toggle slew mode"), "Ctrl / Alt + Y"],
      [msg("Save screenshot"), "0 (4 in slew too)"],
      [msg("Toggle Z-mode"), "Z"],
    ]),
    note(msg("Browsers keep some keys with Ctrl for themselves (Ctrl + T and Ctrl + W on Windows and Linux): use Alt there.")),
    head(msg("Legacy Z-mode Controls")),
    note(msg("While GOLD is active, press Z for scene statistics, including polygon and model counts.")),
    ...rows([
      [msg("Camera FOV Zoom In"), key("fovZoomIn")],
      [msg("Camera FOV Zoom Out"), key("fovZoomOut")],
      [msg("Load situation"), "Ctrl / Alt + L"],
      [msg("Stop / start CPU trucks"), "X"],
    ]),
    note(msg("FOV zoom now has its own bindings under Keys. It works with or without GOLD or Z-mode and does not move the chase camera. X requires active Z-mode.")),
    head(msg("Slew Controls")),
    note(msg("Slew mode lets you reposition and rotate the truck without normal driving physics.")),
    ...rows([
      [msg("Move forward / back"), "Up / Down"],
      [msg("Move left / right"), "Left / Right"],
      [msg("Move up / down"), "Q / A"],
      [msg("Yaw right / left"), "Page Down / End"],
      [msg("Roll right / left"), "Page Up / Home"],
      [msg("Pitch up / down"), "F8 / F5"],
      [msg("Move faster (hold)"), "Shift"],
    ]),
  ];
}
