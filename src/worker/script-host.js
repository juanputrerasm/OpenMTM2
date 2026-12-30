/*
  The box an imported extension's MAIN.JS runs in (docs/EXTENSIONS.md, "Imported extensions"): OpenMetalCrush's
  `crates/omc-script`, QuickJS with its limits, as WebAssembly (vendor/omc-script). One module instance to a script, so
  what goes wrong in one stays there. Loaded only for a race that has a script to run.
*/

/** The places in the block of numbers a script and its caller share (omc-script lib.rs `slot`). */
export const SLOT = Object.freeze({
  WHEEL: 0, ON_GROUND: 1, DT: 2, SPEED: 3, FORWARD_SPEED: 4, ROAD_SPEED: 5, GEAR_RATIO: 6, THROTTLE: 7, RPM: 8, PREVIOUS_SPIN: 9,
  TIRE_RADIUS: 10, TRANSFER_RATIO: 11, MANUAL_GEARS: 12, HANDBRAKE: 13, BRAKE: 14, TORQUE_RPM: 15, TORQUE_SCALE: 16,
  DRIVE: 17, DRAG: 18, LIMIT: 19, FORCE: 20, SPIN: 21, GRIP_SCALE: 22, VEHICLE: 23, TRUCK: 24, ACTION: 25,
  WEIGHT_LB: 26, SPRING_SCALE: 27, DAMPER_SCALE: 28, GEARS: 29,
  BRAKE_FRONT: 30, BRAKE_REAR: 31, SHIFT_REQUEST: 32, AUTO_OVERRIDE: 33, MASS_SLUG: 34, YAW_INERTIA: 35, GEAR: 36, ENGINE_RPM: 37, PITCH_MOMENT: 38, DRIVING: 39,
  // Four wheels of eleven: on the ground, grip, road and side speed, the heading's cosine and sine, the hub's x and z, spin, force, side force.
  WHEELS: 40, WHEEL_SIZE: 11,
  TRANSFER: 84, SPRING_SCALE_REAR: 85, DAMPER_SCALE_REAR: 86,
  PLACE: 90, PLACE_X: 91, PLACE_Z: 92, PLACE_HEADING: 93, GRID_COUNT: 94, TRAIL_COUNT: 95, GRID: 96, GRID_MOST: 8, TRAIL: 120, TRAIL_MOST: 64,
  HIT: 312, CARRIED: 313, HULL_BACK: 314, HULL_FRONT: 315, HULL_SIDE: 316, HULL_TOP: 317, HULL_BOTTOM: 318,
  // Eight sounds of four: the loop's volume and rate, and those of one to play once.
  ENGINE_VOLUME: 319, PUFF_COUNT: 320, SOUNDS: 321, SOUND_SIZE: 4,
  KIND: 353, CLOSING: 354, DEPTH: 355, OTHER: 356, OTHER_VEHICLE: 357, OTHER_SPEED: 358, OTHER_ACTION: 359,
  BOUNCE: 360, STRENGTH: 361, PUSH: 362, WEIGHT_A: 363, WEIGHT_B: 364,
  // Puffs of sixteen: place, speed, colour (three each), size, growth, life, opacity, rise, drag, and one not used.
  PUFFS: 365, PUFFS_MOST: 48, PUFF_SIZE: 16,
  // What `hud` draws: shapes of sixteen (kind, side, level, four of place and size, a width or a text's size, red, green, blue,
  // opacity, a text's side, its first letter and how many, one not used), then the letters, UTF-16.
  SHAPE_COUNT: 1133, LETTER_COUNT: 1134, SHAPES: 1135, SHAPES_MOST: 96, SHAPE_SIZE: 16, LETTERS: 2671, LETTERS_MOST: 512, COUNT: 3183,
});
/** The author's functions by number (omc-script lib.rs `Stage`): bit n of the module's `script_hooks` is the one numbered n. */
export const BEFORE_DRIVE = 0, AFTER_DRIVE = 1, SETUP_TRUCK = 2, DRIVELINE = 3, START_PLACE = 4, EFFECTS = 5, CONTACT = 6, HUD = 7;

let engine = null;
/** The engine, compiled once. `bytes` are given where there is nothing to fetch it from (the tests). */
export function loadEngine(bytes = null) {
  engine ??= (async () => {
    if (bytes) return WebAssembly.compile(bytes);
    const response = await fetch(new URL("../vendor/omc-script/script.wasm", import.meta.url));
    if (!response.ok) throw new Error(`The extension engine answered ${response.status}.`);
    return WebAssembly.compile(await response.arrayBuffer());
  })();
  engine.catch(() => { engine = null; });
  return engine;
}

/**
 * Start `source`, an extension's MAIN.JS, with its settings: `trucks` those of the trucks that have their own, by index, null
 * for the others, `files` every truck's .TRK, and `sounds` its sounds' names in the order of their places in the block. Throws an Error with what is wrong, for the player.
 * `call(stage)` runs a hook on what `block()` holds and gives null, or the reason it failed: the block's results are
 * then as they were given, and the script is not to be called again.
 */
export async function startScript(source, { seed = 1, settings = {}, trucks = [], files = [], sounds = [] } = {}) {
  const wasm = (await WebAssembly.instantiate(await loadEngine(), { env: { __rquickjs_host_now_us: () => 0 } })).exports;
  const said = () => new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, wasm.script_error(), wasm.script_error_len()));
  /** Run an export that answers 0 for done. A trap (the memory's hard limit, mostly) is a failure as any other. */
  const attempt = (run) => {
    try { return run() === 0 ? null : said(); } catch (error) { return error instanceof WebAssembly.RuntimeError ? "it used too much memory" : error.message; }
  };
  const give = (text, take) => attempt(() => {
    const bytes = new TextEncoder().encode(text), at = wasm.script_alloc(bytes.length);
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
    return take(at, bytes.length);
  });
  const failed = give(source, (at, length) => wasm.script_load(at, length, seed >>> 0)) ?? give(JSON.stringify({ game: settings, trucks, files, sounds }), wasm.script_settings);
  if (failed !== null) throw new Error(failed);
  const hooks = wasm.script_hooks(), at = wasm.script_block();
  let view = new Float64Array(wasm.memory.buffer, at, SLOT.COUNT);
  // The puffs and shapes come after everything else and are not read when a call fails, so they are not kept.
  const given = new Float64Array(SLOT.PUFFS);
  /** The shared numbers. Memory that grew has a new buffer; the place in it stays. */
  const block = () => (view.byteLength ? view : (view = new Float64Array(wasm.memory.buffer, at, SLOT.COUNT)));
  return {
    block,
    /** What it is told once of truck `index`: `{ springs, dampers, evo }` (imported-mutators.js `setupTruck`). Null, or what went wrong. */
    vehicle: (index, about) => give(JSON.stringify(about), (at, length) => wasm.script_vehicle(index, at, length)),
    has: (stage) => (hooks & (1 << stage)) !== 0,
    call(stage) {
      given.set(block().subarray(0, SLOT.PUFFS));
      const problem = attempt(() => wasm.script_call(stage));
      if (problem !== null) block().set(given);
      return problem;
    },
  };
}
