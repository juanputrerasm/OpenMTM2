import test from "node:test";
import assert from "node:assert/strict";
import { padCamera } from "../src/game/input/gamepad.js";
import { lookOptions, looksWith } from "../src/game/camera-look.js";

const pad = ({ rx = 0, ry = 0, left = false, right = false, mapping = "standard" } = {}) => ({
  mapping, axes: [0, 0, rx, ry], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (i === 14 && left) || (i === 15 && right), value: 0 })),
});

test("a pad's right stick tilts the camera (up raises it) past a dead zone, and its D-pad left and right zoom", () => {
  assert.deepEqual(padCamera(pad()), { tilt: 0, zoom: 0, turn: 0 });
  assert.equal(padCamera(pad({ ry: -0.2 })).tilt, 0, "a resting thumb does not drift the camera");
  assert.equal(padCamera(pad({ ry: -1 })).tilt, 1);
  assert.equal(padCamera(pad({ ry: 1 })).tilt, -1);
  assert.equal(padCamera(pad({ left: true })).zoom, -1);
  assert.equal(padCamera(pad({ right: true })).zoom, 1);
  assert.deepEqual(padCamera(pad({ ry: -1, mapping: "" })), { tilt: 0, zoom: 0, turn: 0 }, "no standard mapping, no camera");
  // Its left and right turn the smooth cockpit look (CP4_EXE_ANALYSIS.md 6), right positive, past the same dead zone.
  assert.equal(padCamera(pad({ rx: 0.2 })).turn, 0);
  assert.equal(padCamera(pad({ rx: 1 })).turn, 1);
  assert.equal(padCamera(pad({ rx: -1 })).turn, -1);
});

test("Click to look: the mouse looks round only with a button held", () => {
  assert.equal(looksWith(lookOptions({}), 0), true);
  assert.equal(looksWith(lookOptions({ freeLookDrag: true }), 0), false);
  assert.equal(looksWith(lookOptions({ freeLookDrag: true }), 1), true);
});

test("a held zoom key goes on from 1x to 0.5x in a second, by the same proportion all the way, within the game's range", async () => {
  const { ZOOM_ONE, ZOOM_MIN, ZOOM_MAX, heldZoom, keptZoom } = await import("../src/game/z-zoom.js");
  let v = ZOOM_ONE;
  for (let i = 0; i < 100; i++) v = heldZoom(v, -1, 0.01);
  assert.ok(Math.abs(v - 2 * ZOOM_ONE) < 1);
  assert.equal(heldZoom(ZOOM_MAX, -1, 1), ZOOM_MAX);
  assert.equal(heldZoom(ZOOM_MIN, 1, 1), ZOOM_MIN);
  assert.equal(keptZoom(0x8000), 0x8000);
  assert.equal(keptZoom(5), null);
  assert.equal(keptZoom(undefined), null);
});

test("CP3's chase mirror: a quarter of the width, 30% of that high, centred, a 32nd down; 16% in a drag race", async () => {
  const { chaseMirrorRect } = await import("../src/game/cameras.js");
  assert.deepEqual(chaseMirrorRect({ x: 1280, y: 720 }), { x: 480, top: 22, w: 320, h: 96 });
  assert.equal(chaseMirrorRect({ x: 1000, y: 720 }, true).w, 160);
});

test("The smaller chase mirror: 16% of the width (12% in a drag race), same shape and place", async () => {
  const { chaseMirrorRect, chaseMirrorFigures, CHASE_MIRROR } = await import("../src/game/cameras.js");
  assert.equal(chaseMirrorFigures("original"), CHASE_MIRROR);
  assert.equal(chaseMirrorFigures(undefined), CHASE_MIRROR);
  assert.deepEqual(chaseMirrorRect({ x: 1000, y: 640 }, false, chaseMirrorFigures("small")), { x: 420, top: 20, w: 160, h: 48 });
  assert.equal(chaseMirrorRect({ x: 1000, y: 640 }, true, chaseMirrorFigures("small")).w, 120);
});

// OMC z_zoom.rs.
test("the FOV zoom's keys: a tap is one of the game's steps, held it goes on, and the other way starts afresh", async () => {
  const { ZOOM_MAX, ZOOM_MIN, ZOOM_ONE, ZOOM_STEP, createFovZoomInput, heldZoom } = await import("../src/game/z-zoom.js");
  const input = createFovZoomInput();
  let v = input.step(ZOOM_ONE, 1, 0.016);
  assert.equal(v, ZOOM_ONE - ZOOM_STEP);
  assert.equal(input.step(v, 1, 0.1), null, "nothing more until the key has been held a while");
  assert.equal(input.step(v, 1, 0.1), null);
  const held = input.step(v, 1, 0.1);
  assert.ok(Math.abs(held - heldZoom(v, 1, 0.05)) < 1e-6);
  assert.equal(input.step(v, -1, 0.016), v + ZOOM_STEP);
  assert.equal(input.step(v, 0, 0.016), null);
  assert.equal(input.step(v, 1, 0), null, "no time, no zoom");
  assert.equal(createFovZoomInput().step(ZOOM_MIN, 1, 0.016), null);
  assert.equal(createFovZoomInput().step(ZOOM_MAX, -1, 0.016), null);
});

test("Shift and the wheel: a notch is one step, in proportion, within the range", async () => {
  const { ZOOM_MAX, ZOOM_MIN, ZOOM_ONE, ZOOM_STEP, wheelZoom, zoomFigure } = await import("../src/game/z-zoom.js");
  assert.equal(wheelZoom(ZOOM_ONE, -100), ZOOM_ONE - ZOOM_STEP);
  assert.equal(wheelZoom(ZOOM_ONE, 100), ZOOM_ONE + ZOOM_STEP);
  assert.equal(wheelZoom(ZOOM_ONE, -250), ZOOM_ONE - 2.5 * ZOOM_STEP);
  assert.ok(Math.abs(wheelZoom(ZOOM_ONE, 10) - (ZOOM_ONE + 0.1 * ZOOM_STEP)) < 1e-6);
  assert.equal(wheelZoom(ZOOM_ONE, -1e8), ZOOM_MIN);
  assert.equal(wheelZoom(ZOOM_ONE, 1e8), ZOOM_MAX);
  assert.equal(wheelZoom(ZOOM_MIN, -100), null);
  assert.equal(wheelZoom(ZOOM_MAX, 100), null);
  for (const bad of [0, Number.NaN, Infinity]) assert.equal(wheelZoom(ZOOM_ONE, bad), null);
  assert.equal(zoomFigure(ZOOM_ONE), 1);
  assert.equal(zoomFigure(ZOOM_ONE - ZOOM_STEP), 1.07);
});

test("the wheel's turn in pixels: Shift scrolls sideways in a browser, and lines count a third of a notch", async () => {
  const { wheelPixels } = await import("../src/game/camera-look.js");
  assert.equal(wheelPixels({ deltaY: 100, deltaX: 0, deltaMode: 0 }), 100);
  assert.equal(wheelPixels({ deltaY: 0, deltaX: -100, deltaMode: 0, shiftKey: true }), -100);
  assert.equal(wheelPixels({ deltaY: 0, deltaX: -100, deltaMode: 0 }), 0, "a sideways scroll alone is no zoom");
  assert.equal(Math.round(wheelPixels({ deltaY: 3, deltaX: 0, deltaMode: 1 })), 100);
});

// OMC camera_look.rs `normal_zoom_text`, `ZoomReadout`.
test("the zoom's readout: distance for a chase view, camera for a fixed one, none for the Hood, three seconds long", async () => {
  const { HOOD_MODE, normalZoomText } = await import("../src/game/cameras.js");
  const { createZoomReadout } = await import("../src/game/camera-look.js");
  assert.deepEqual(normalZoomText(14, 0.95), ["Distance zoom <<1>>x", "1.05"]);
  assert.deepEqual(normalZoomText(14, 0.5), ["Distance zoom <<1>>x", "2.00"]);
  assert.deepEqual(normalZoomText(0, 1.4), ["Camera zoom <<1>>x", "0.71"]);
  for (const [mode, zoom] of [[HOOD_MODE.id, 1], [999, 1], [14, 0], [14, Number.NaN]]) assert.equal(normalZoomText(mode, zoom), null);
  const readout = createZoomReadout();
  assert.equal(readout.visible(0), "");
  readout.show("a", 10);
  assert.equal(readout.visible(12.9), "a");
  readout.show("b", 12);
  assert.equal(readout.visible(14.9), "b", "each zoom renews it");
  assert.equal(readout.visible(15), "");
});
