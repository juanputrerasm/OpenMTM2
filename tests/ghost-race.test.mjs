/*
  Live ghosts from recorded runs: aligned with the race session clock, drawn through the Time Attack ghost path,
  and named on the course map.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createLiveGhost, ghostDriver, ghostFrame, ghostMapEntry } from "../src/game/ghost-race.js";
import { createReplayRecorder, humanTruckReplay } from "../src/game/replay.js";

const snap = (x) => ({
  pos: [x, 10, 100], euler: [0, 0, 0], bvel: [0, 0, 20], rates: [0, 0, 0], steer: 0.1, rearSteer: 0,
  tires: [{ angle: 0 }, { angle: 0 }, { angle: 0 }, { angle: 0 }], throttle: 1, brakeFront: 0, brakeRear: 0, gear: 3, course: 2,
});

function recorded() {
  const rec = createReplayRecorder({ level: "tpark.sit", vehicles: [{ truck: "BIGFOOT.TRK", driver: "You" }, { truck: "GRAVE.TRK", driver: "Ann" }], originals: [] });
  rec.update(0.25, [snap(1), snap(10)], [], () => 0);
  rec.update(0.5, [snap(2), snap(20)], [], () => 0);
  return rec.build();
}

test("a Hall of Fame replay keeps only the human-driven truck as vehicle 0", () => {
  const whole = recorded();
  const single = humanTruckReplay(whole, 1);
  assert.equal(single.vehicles.length, 1);
  assert.equal(single.vehicles[0].truck, "GRAVE.TRK");
  assert.ok(single.records.every((r) => r.type !== 0 || r.number === 0));
  assert.equal(single.records.filter((r) => r.type === 0).length, 2);
  assert.equal(humanTruckReplay(whole, 5), null);
});

test("a live ghost follows the recording on the race session clock and holds its ends", () => {
  const ghost = createLiveGhost(humanTruckReplay(recorded(), 1), { truck: "GRAVE.TRK", truckName: "Grave Digger", model: 2 });
  assert.equal(ghost.model, 2);
  assert.equal(ghost.driver, "Ann");
  assert.equal(ghost.playback.startTime, 0.25);
  const x = (t) => ghostFrame(ghost, t).pos[0];
  assert.equal(x(0), 10, "before the first frame, holds the first pose");
  assert.equal(x(0.25), 10);
  assert.ok(Math.abs(x(0.375) - 15) < 1e-6, "interpolates between recorded frames");
  assert.equal(x(0.5), 20);
  assert.equal(x(5), 20, "after the recording, holds the last pose");
});

test("a ghost across the wrapped world is placed at the copy nearest the watched truck", () => {
  const ghost = createLiveGhost(humanTruckReplay(recorded(), 1), {});
  // The recorded truck is at x=10; a watched truck just below the seam draws it across the seam.
  const frame = ghostFrame(ghost, 0.25, { reference: [8190, 10, 100], worldFt: 8192 });
  assert.ok(Math.abs(frame.pos[0] - 8202) < 1e-6, `copy beside the watched truck: ${frame.pos[0]}`);
});

test("the map ghost is named after its driver and prefixed when it matches the human", () => {
  const ghost = createLiveGhost(humanTruckReplay(recorded(), 1), { truckName: "Grave Digger" });
  const frame = ghostFrame(ghost, 0.25);
  const same = ghostMapEntry(ghost, frame, "Ann");
  assert.deepEqual([same.driver, same.truck], ["Ghost Ann", "Grave Digger"]);
  assert.equal(same.heading, frame.euler[2]);
  const other = ghostMapEntry(ghost, frame, "Bob");
  assert.equal(other.driver, "Ann");
  assert.equal(ghostDriver(ghost, "Bob"), "Ann");
});
