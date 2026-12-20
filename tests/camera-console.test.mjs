// The race console's `camera` command (ui/camera-console.js), as OpenMetalCrush has it (race_console.rs tests
// `camera_finds_a_view_by_number_or_name_the_camera_keys_first`, `camera_changes_the_settings_and_asks_the_race_to_follow`).
import test from "node:test";
import assert from "node:assert/strict";
import { cameraCommand, findView } from "../src/ui/camera-console.js";
import { systemViews } from "../src/game/cameras.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";

test("camera finds a view by number or name, the Camera key's first", () => {
  const omtm2 = systemViews("omtm2", false), mtm1 = systemViews("mtm1", false);
  assert.equal(findView("2", omtm2), 2);
  assert.equal(findView("99", omtm2), null);
  assert.equal(findView("cockpit", omtm2), 0);
  assert.equal(findView("goodyear", omtm2), 13);
  // Chase Far is MTM2's and MTM1's (and OMTM2's and EVO's): the one the Camera key reaches wins.
  const farMtm1 = findView("chase far", mtm1);
  assert.ok(mtm1.includes(farMtm1), `${farMtm1}`);
  assert.equal(findView("mtm1 chase far", omtm2), 12);
  assert.equal(findView("zzz", omtm2), null);
});

test("camera changes the settings and asks the race to follow", () => {
  const settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  const requests = [];
  const run = (line) => {
    const { request } = cameraCommand(settings, line.split(/\s+/).slice(1), { defaults: DEFAULT_SETTINGS });
    if (request) requests.push(request);
  };
  run("camera");
  assert.deepEqual(requests, [], "the status changes nothing");
  run("camera blimpcam");
  run("camera cycle short");
  run("camera freelook 0");
  run("camera clicklook on");
  run("camera reverse 1");
  run("camera reverse");
  assert.equal(settings.view, 3);
  assert.ok(settings.shortViewCycle && !settings.freeLook && settings.freeLookDrag && settings.freeLookInvert);
  settings.cameraTurn = { 2: 1 };
  run("camera reset");
  const d = DEFAULT_SETTINGS;
  assert.ok(settings.shortViewCycle === d.shortViewCycle && settings.freeLook === d.freeLook && settings.freeLookDrag === d.freeLookDrag && settings.freeLookInvert === d.freeLookInvert);
  assert.deepEqual(settings.cameraTurn, {});
  assert.deepEqual(requests, [{ view: 3 }, "options", "options", "options", "options", "reset"]);
});
