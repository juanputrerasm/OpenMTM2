// 4x4 Evolution 2's own suspension (game/evo-suspension.js `evoOwnParts`; 4x42.exe 0x5fdad0, 0x6006d0, 0x601220): which
// parts a TRK's suspension types give, and where they stand.

import test from "node:test";
import assert from "node:assert/strict";
import { evoOwnParts, evoOwnSuspension, quadSide } from "../src/game/evo-suspension.js";

const ANCHORS = [[3.2, -0.7, 6], [-3.2, -0.7, 6], [3.2, -0.7, -5], [-3.2, -0.7, -5]];
const AXLES = [{ z: 6, travel: -0.5, articulation: 0 }, { z: -5, travel: -0.5, articulation: 0 }];
const types = (f, r, fs = 0, rs = 0) => ({ frontSuspType: f, rearSuspType: r, frontSuspSpringType: fs, rearSuspSpringType: rs });
const partsOf = (specs, axles = AXLES) => evoOwnParts({ axles, own: evoOwnSuspension(specs, ANCHORS, 1, { width: 7, length: 18 }) });
const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`));

test("independent axles have shafts, arms, a shock a wheel and a housing", () => {
  const q = partsOf(types(0, 0));
  assert.equal(q.length, 2 * (2 + 8 + 2 + 6));
  assert.equal(q.filter((p) => p.axle === null).length, 12);
  // The right front shaft: from the housing to the tire's inner face.
  near(q[0].along[0], [1, 0.1, 6]);
  near(q[0].along[1], [2.7, -0.5, 6]);
  near(q[0].corners[0], [1, 0.1, 5.89]);
});

test("solid axles have the driveshaft, and leaf springs where the TRK asks", () => {
  const q = partsOf(types(1, 1, 0, 2));
  assert.equal(q.length, 2 + 2 + 8 + 1);
  near(q.at(-1).along[1], [0, -0.5, -4.8]);
  // The spring's middle hangs 0.12 ft under the axle, its ends on the frame.
  near(q[4].corners[0], [1.58, 0.4, -6.7]);
  near(q[5].corners[2], [1.22, -0.62, -5]);
  // What a TRK leaves out: independent in front, a solid axle on leaf springs behind.
  assert.equal(partsOf({}).length, 18 + 2 + 8 + 1);
});

test("a Race class truck has a floor, and the parts keep their number as the axles move", () => {
  const specs = { ...types(0, 0), truckClass: "Race SUV", truckLength: 19, truckWidth: 7.5 };
  const q = partsOf(specs), moved = partsOf(specs, AXLES.map((a) => ({ ...a, travel: 1, articulation: 0.2 })));
  assert.equal(q.length, 36 + 6);
  assert.deepEqual(moved.map((p) => p.uv), q.map((p) => p.uv));
  assert.ok(moved.every((p) => p.corners.flat().every(Number.isFinite)));
  const x = q.slice(-6).flatMap((p) => p.corners.map((c) => c[0]));
  assert.ok(Math.abs(Math.max(...x) - (7.5 / 2 - 1.4 + 0.4)) < 1e-9);
});

test("a housing's faces are all wound alike, and a strip has a front and a back", () => {
  for (const f of partsOf(types(0, 0)).filter((p) => p.axle === null)) {
    const out = f.corners[0].map((v, i) => v + f.normal[i] * 5);
    // Clockwise from outside, Direct3D's front, which the mirrored scene sees as the back.
    assert.equal(quadSide(f.corners, out), -1);
  }
  const strip = partsOf(types(1, 1))[0].corners;
  assert.equal(quadSide(strip, [20, 0, 6]), -quadSide(strip, [-20, 0, 6]));
});

test("no suspension without the wheels' places or the tires' width", () => {
  assert.equal(evoOwnSuspension({}, [null, null, null, null], 1, null), null);
  assert.equal(evoOwnSuspension({}, ANCHORS, 0, null), null);
});
