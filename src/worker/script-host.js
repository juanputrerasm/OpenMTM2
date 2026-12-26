/*
  The box an imported extension's MAIN.JS runs in (docs/EXTENSIONS.md, "Imported extensions"): OpenMetalCrush's
  `crates/omc-script`, QuickJS with its limits, as WebAssembly (vendor/omc-script). One module instance to a script, so
  what goes wrong in one stays there. Loaded only for a race that has a script to run.
*/

/** The places in the block of numbers a script and its caller share (omc-script lib.rs `slot`). */
export const SLOT = Object.freeze({
  WHEEL: 0, ON_GROUND: 1, DT: 2, SPEED: 3, FORWARD_SPEED: 4, ROAD_SPEED: 5, GEAR_RATIO: 6, THROTTLE: 7, RPM: 8, PREVIOUS_SPIN: 9,
  TIRE_RADIUS: 10, TRANSFER_RATIO: 11, MANUAL_GEARS: 12, HANDBRAKE: 13, BRAKE: 14, TORQUE_RPM: 15, TORQUE_SCALE: 16,
  DRIVE: 17, DRAG: 18, LIMIT: 19, FORCE: 20, SPIN: 21, GRIP_SCALE: 22, COUNT: 24,
});
export const BEFORE_DRIVE = 0, AFTER_DRIVE = 1;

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
 * Start `source`, an extension's MAIN.JS, with its settings. Throws an Error with what is wrong, for the player.
 * `call(stage)` runs a hook on what `block()` holds and gives null, or the reason it failed: the block's results are
 * then as they were given, and the script is not to be called again.
 */
export async function startScript(source, { seed = 1, settings = {} } = {}) {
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
  const failed = give(source, (at, length) => wasm.script_load(at, length, seed >>> 0)) ?? give(JSON.stringify(settings), wasm.script_settings);
  if (failed !== null) throw new Error(failed);
  const hooks = wasm.script_hooks(), at = wasm.script_block();
  let view = new Float64Array(wasm.memory.buffer, at, SLOT.COUNT);
  const given = new Float64Array(SLOT.COUNT);
  /** The shared numbers. Memory that grew has a new buffer; the place in it stays. */
  const block = () => (view.byteLength ? view : (view = new Float64Array(wasm.memory.buffer, at, SLOT.COUNT)));
  return {
    block,
    has: (stage) => (hooks & (stage === BEFORE_DRIVE ? 1 : 2)) !== 0,
    call(stage) {
      given.set(block());
      const problem = attempt(() => wasm.script_call(stage));
      if (problem !== null) block().set(given);
      return problem;
    },
  };
}
