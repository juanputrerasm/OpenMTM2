import test from "node:test";
import assert from "node:assert/strict";
import { fullscreenToggle } from "../src/ui/display-mode.js";
import { Router } from "../src/app/router.js";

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

function fakeDocument(initialFullscreen = false) {
  const doc = new EventTarget();
  const counts = { entered: 0, exited: 0 };
  doc.defaultView = { screen: {} };
  doc.fullscreenEnabled = true;
  doc.fullscreenElement = initialFullscreen ? {} : null;
  doc.documentElement = {
    requestFullscreen: () => {
      counts.entered++;
      doc.fullscreenElement = doc.documentElement;
      doc.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    },
  };
  doc.exitFullscreen = () => {
    counts.exited++;
    doc.fullscreenElement = null;
    doc.dispatchEvent(new Event("fullscreenchange"));
    return Promise.resolve();
  };
  return { doc, counts };
}

test("Automatic full screen enters for a race and leaves after it", async (t) => {
  const { doc, counts } = fakeDocument();
  globalThis.document = doc;
  t.after(() => { delete globalThis.document; });
  const screen = () => async () => ({ default: () => ({}) });
  const router = new Router({ replaceChildren() {} }, { settings: { autoFullscreen: true } }, { menu: screen(), race: screen(), results: screen() });
  await router.go("menu");
  assert.deepEqual(counts, { entered: 0, exited: 0 });
  await router.go("race");
  await Promise.resolve();
  assert.equal(counts.entered, 1);
  assert.ok(doc.fullscreenElement);
  await router.go("results");
  assert.equal(counts.exited, 1);
  assert.equal(doc.fullscreenElement, null);
});

test("Automatic full screen is off by default", async (t) => {
  const { doc, counts } = fakeDocument();
  globalThis.document = doc;
  t.after(() => { delete globalThis.document; });
  const screen = () => async () => ({ default: () => ({}) });
  const router = new Router({ replaceChildren() {} }, { settings: {} }, { menu: screen(), race: screen(), results: screen() });
  await router.go("menu");
  await router.go("race");
  await Promise.resolve();
  assert.equal(counts.entered, 0);
  await router.back();
  assert.equal(counts.exited, 0);
});

test("Automatic full screen stays full screen when the menus were already full screen", async (t) => {
  const { doc, counts } = fakeDocument(true);
  globalThis.document = doc;
  t.after(() => { delete globalThis.document; });
  const screen = () => async () => ({ default: () => ({}) });
  const router = new Router({ replaceChildren() {} }, { settings: { autoFullscreen: true } }, { menu: screen(), race: screen(), results: screen() });
  await router.go("menu");
  await router.go("race");
  await Promise.resolve();
  assert.equal(counts.entered, 0);
  await router.go("results");
  assert.equal(counts.exited, 0);
  assert.ok(doc.fullscreenElement);
});

test("Automatic full screen off leaves full screen to the button", async (t) => {
  const { doc, counts } = fakeDocument();
  globalThis.document = doc;
  t.after(() => { delete globalThis.document; });
  const screen = () => async () => ({ default: () => ({}) });
  const router = new Router({ replaceChildren() {} }, { settings: { autoFullscreen: false } }, { menu: screen(), race: screen(), results: screen() });
  await router.go("menu");
  await router.go("race");
  await Promise.resolve();
  assert.equal(counts.entered, 0);
  // The race's own Fullscreen button still works, and leaving the race leaves that manual choice alone.
  await doc.documentElement.requestFullscreen();
  await router.go("results");
  assert.equal(counts.exited, 0);
  assert.ok(doc.fullscreenElement);
});
