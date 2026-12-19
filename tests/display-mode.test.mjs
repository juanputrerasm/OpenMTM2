import test from "node:test";
import assert from "node:assert/strict";
import { fullscreenToggle } from "../src/ui/display-mode.js";

test("installed desktop menus keep Restore after changing screens", (t) => {
  const doc = new EventTarget();
  const win = { matchMedia: (query) => ({ matches: query.includes("display-mode") }), navigator: {}, screen: {} };
  doc.defaultView = win;
  doc.fullscreenEnabled = true;
  doc.documentElement = { requestFullscreen: () => change(doc.documentElement) };
  doc.exitFullscreen = () => change(null);
  function change(element) {
    doc.fullscreenElement = element;
    doc.dispatchEvent(new Event("fullscreenchange"));
  }
  doc.createElement = () => {
    const node = new EventTarget();
    node.setAttribute = () => {};
    node.classList = { toggle(name, value) { if (name === "window-restore") node.restore = value; } };
    node.isConnected = true;
    return node;
  };
  globalThis.window = win;
  globalThis.document = doc;
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const button = () => fullscreenToggle((s) => s, "stage-square");
  const first = button();
  assert.equal(first.restore, false);
  first.dispatchEvent(new Event("click"));
  assert.equal(first.restore, true);
  first.isConnected = false;
  const second = button();
  assert.equal(second.restore, true);
  second.dispatchEvent(new Event("click"));
  assert.equal(second.restore, false);
  doc.fullscreenEnabled = false;
  assert.equal(button(), null);
});
