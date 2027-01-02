import { canFullscreen, enterFullscreen, exitFullscreen, fullscreenNow } from "../ui/display-mode.js";

/*
  The screen stack.

  A screen is a module whose default export is `mount(container, context, params)`. It builds
  its DOM inside `container` and may return `{ unmount() }` to release what it holds (workers,
  render loops, listeners). Going to a screen replaces the current one; `back()` returns to the
  previous screen with the parameters it was opened with.
*/

export class Router {
  constructor(container, context, screens) {
    this.container = container;
    this.context = context;
    this.screens = screens;
    this.stack = [];
    this.current = null;
    this.currentName = null;
    // The automatic full screen session of the race on screen, while it started from windows.
    this.autoFullscreen = null;
  }

  async go(name, params = {}, { replace = false } = {}) {
    const load = this.screens[name];
    if (!load) throw new Error(`Unknown screen "${name}"`);
    if (replace) this.stack.pop();
    this.stack.push({ name, params });
    await this._show(load, params, name);
  }

  async back() {
    if (this.stack.length < 2) return;
    this.stack.pop();
    const { name, params } = this.stack[this.stack.length - 1];
    await this._show(this.screens[name], params, name);
  }

  /**
   * Replace the whole screen stack with `name` (or `name` over one `under` screen): used when a race starts outside
   * the normal Races flow, so the Winner's Circle does not walk back into a duplicate Hall of Fame or Races screen.
   */
  async reset(name, params = {}, { under = null } = {}) {
    const load = this.screens[name];
    if (!load) throw new Error(`Unknown screen "${name}"`);
    this.stack = under ? [{ name: under.name, params: under.params ?? {} }, { name, params }] : [{ name, params }];
    await this._show(load, params, name);
  }

  /**
   * Options, Display: Automatic full screen (off by default). Entering a race puts a windowed page full screen; leaving it returns to a
   * window. A race started full screen in the menus just stays full screen. A user leaving full screen during the race
   * ends that automatic session too.
   */
  _autoFullscreen(previous, next) {
    const doc = globalThis.document;
    if (!doc) return;
    if (previous === "race" && next !== "race") {
      const session = this.autoFullscreen;
      this.autoFullscreen = null;
      if (!session) return;
      session.active = false;
      session.off();
      if (fullscreenNow(doc)) exitFullscreen(doc);
      return;
    }
    if (next !== "race" || previous === "race" || this.autoFullscreen) return;
    if (!this.context?.settings?.autoFullscreen || fullscreenNow(doc) || !canFullscreen(doc)) return;
    const session = { active: true, off: () => {} };
    this.autoFullscreen = session;
    const onExit = () => {
      if (fullscreenNow(doc)) return;
      if (this.autoFullscreen === session) this.autoFullscreen = null;
      session.active = false;
      session.off();
    };
    doc.addEventListener("fullscreenchange", onExit);
    doc.addEventListener("webkitfullscreenchange", onExit);
    session.off = () => {
      doc.removeEventListener("fullscreenchange", onExit);
      doc.removeEventListener("webkitfullscreenchange", onExit);
    };
    enterFullscreen(doc).then((entered) => {
      if (entered) {
        // The race was left before the browser's promise settled.
        if (!session.active && fullscreenNow(doc)) exitFullscreen(doc);
        return;
      }
      if (this.autoFullscreen === session) this.autoFullscreen = null;
      session.active = false;
      session.off();
    });
  }

  async _show(load, params, name = null) {
    const previous = this.currentName;
    this.currentName = name;
    if (name && previous !== name) this._autoFullscreen(previous, name);
    this.current?.unmount?.();
    this.current = null;
    this.container.replaceChildren();
    const module = await load();
    this.current = (await module.default(this.container, this.context, params)) ?? null;
  }
}
