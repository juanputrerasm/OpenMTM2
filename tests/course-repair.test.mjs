/*
  The joins of a course the game's arc rule cannot drive, rebuilt (game/course-repair.js; OpenMTM2's rule, not the
  game's, applied under the OMTM2 computer drivers): a loop the wrong way round at an S-bend, and an end line behind
  where a short straight is entered. A course without them comes back untouched.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bridgeBrokenJoins, courseFaults, repairCourse } from "../src/game/course-repair.js";
import * as S from "../src/vendor/openphotex/sim/mtm2/index.js";
import { parsePod, readPodEntry, parseMtmSit } from "../src/vendor/openphotex/index.js";
import { skipLocal, stockPath } from "./helpers/stock.mjs";

const flat = () => 0;
/** A SIT straight from (x, z) to (x, z), feet. */
const straight = (a, b) => ({ startFt: [a[0], 0, a[1]], endFt: [b[0], 0, b[1]], ctype: 1, cspeedType: 0, cdecPoint: 30, cspeed: 0, speedLimit: 0, trackWidthFt: 32 });
/** A closed loop of straights through the points, each from one point to near the next (a gap of `gap` ft). */
function loop(points, gap = 0.35) {
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return straight([p[0] + (q[0] - p[0]) * gap / 2, p[1] + (q[1] - p[1]) * gap / 2], [q[0] - (q[0] - p[0]) * gap / 2, q[1] - (q[1] - p[1]) * gap / 2]);
  });
}
const finite = (course) => course.every((s) => [...(s.start ?? s.centre), s.speed].every(Number.isFinite));

test("a stock-like rectangle has no faults and comes back as the same array", () => {
  const built = S.buildCourse(loop([[0, 0], [2000, 0], [2000, 1200], [0, 1200]]), flat);
  assert.deepEqual(courseFaults(built), []);
  const { course, repaired } = repairCourse(built, flat);
  assert.equal(course, built);
  assert.deepEqual(repaired, []);
});

test("an S-bend's backwards loop becomes a straight across the gap, the count kept", () => {
  // Two nearly parallel straights offset sideways against the way they turn: the lines cross behind the first's end.
  const straights = [
    straight([0, 0], [600, 0]),
    straight([800, 60], [1400, 20]),
    straight([1600, 600], [1600, 1200]),
    straight([1000, 1500], [0, 1500]),
    straight([-300, 1200], [-300, 300]),
  ];
  const built = S.buildCourse(straights, flat);
  assert.ok(courseFaults(built).includes(1), "the game's arc after straight 1 loops back");
  const { course, repaired } = repairCourse(built, flat);
  assert.equal(course.length, built.length);
  assert.ok(repaired.includes(1));
  assert.equal(course[1].ctype, 1);
  assert.deepEqual(course[1].start, built[0].end);
  assert.deepEqual(course[1].end, built[2].start);
  assert.ok(course[1].speed > 0 && course[0].speed > 0);
  assert.deepEqual(courseFaults(course), []);
  assert.ok(course[course.length - 1].lastEntry);
  assert.ok(finite(course));
});

test("a join of two parallel straights is bridged under every driver", () => {
  // 4x4 Evolution 2's EGYPT: the last straight and the first run the same way, 4 ft apart, so their lines never cross.
  const straights = [
    straight([4877.2, 6164.9], [4877.2, 6460.9]),
    straight([4709.2, 6643.7], [3653.2, 6643.7]),
    straight([3469.2, 6400], [3469.2, 5600]),
    straight([3600, 5400], [4700, 5400]),
    straight([4873.2, 5467.7], [4873.2, 6163.7]),
  ];
  const built = S.buildCourse(straights, flat);
  assert.ok(!finite(built), "the game's arc there has no size");
  const { course, bridged } = bridgeBrokenJoins(built, flat);
  assert.deepEqual([course.length, bridged], [built.length, [9]]);
  assert.ok(finite(course));
  assert.deepEqual([course[9].start, course[9].end], [built[8].end, built[0].start]);
  assert.ok(course[9].lastEntry && course[9].speed > 0);
  for (let k = 0; k < 8; k++) assert.equal(course[k], built[k]);
  // A course the game builds comes back as it is.
  const whole = S.buildCourse(loop([[0, 0], [2000, 0], [2000, 1200], [0, 1200]]), flat);
  assert.equal(bridgeBrokenJoins(whole, flat).course, whole);
});

test("a short straight between wide gaps: its end line comes back ahead of where it is entered", () => {
  // Carmageddon II's Piste Off, course 2: a 54 ft straight on a bend, the gaps round it wider than it is long. The
  // game's fillets (tangent at the longer leg) put its end line 45 ft behind its start. Closed by a wide loop.
  const straights = [
    straight([3750.5, 3438.5], [3960, 3442]),
    straight([4132, 3406.5], [4181, 3384]),
    straight([4301.5, 3278.5], [4427.5, 3152]),
    straight([4536, 3090], [4682, 3052]),
    straight([5200, 3200], [5200, 4200]),
    straight([4800, 4600], [3600, 4600]),
    straight([3300, 4300], [3300, 3700]),
  ];
  const built = S.buildCourse(straights, flat);
  assert.ok(courseFaults(built).length > 0, "the game's fillets leave straight 2 unreachable");
  const { course, repaired } = repairCourse(built, flat);
  assert.ok(repaired.length > 0);
  assert.equal(course.length, built.length);
  assert.deepEqual(courseFaults(course), []);
  assert.ok(finite(course));
  // The straights themselves are the SIT's.
  for (let k = 0; k < course.length; k += 2) assert.deepEqual([course[k].start, course[k].end], [built[k].start, built[k].end]);
});

/** Every course 1 and 2 of the SITs in an archive. */
function podCourses(path) {
  const bytes = new Uint8Array(readFileSync(path));
  const out = [];
  for (const e of parsePod(bytes).entries) {
    const name = e.title ?? e.normalizedName ?? "";
    if (!/\.SI[T23]$/i.test(name)) continue;
    const sit = parseMtmSit(readPodEntry(bytes, e));
    const all = [sit.primaryCourse, ...(sit.extendedCourses ?? [])];
    for (const i of [1, 2]) if (all[i]?.segments?.length) out.push({ name: `${name} course ${i}`, straights: all[i].segments });
  }
  return out;
}

const RETAIL = ["ALASKA", "AZTEC", "BAJA", "CRAZY98", "JUNK", "OUTBACK", "ROCKQRY", "SNAKE", "TPARK"];
test("no stock course 1 or 2 is changed", { skip: skipLocal(stockPath("TPARK.POD")) }, () => {
  for (const pod of RETAIL) {
    for (const { name, straights } of podCourses(stockPath(`${pod}.POD`))) {
      const built = S.buildCourse(straights, flat);
      assert.deepEqual(courseFaults(built), [], name);
      assert.equal(repairCourse(built, flat).course, built, name);
    }
  }
});

const MOUNTAIN = join(process.env.HOME ?? "", "dev/carma2conversion/out/MOUNTAIN.POD");
test("Carmageddon II's mountain courses drive after the repair", { skip: skipLocal(MOUNTAIN) }, () => {
  let repaired = 0;
  for (const { name, straights } of podCourses(MOUNTAIN)) {
    const built = S.buildCourse(straights, flat);
    const fixed = repairCourse(built, flat);
    repaired += fixed.repaired.length;
    assert.equal(fixed.course.length, built.length, name);
    assert.deepEqual(courseFaults(fixed.course), [], name);
    assert.ok(finite(fixed.course), name);
  }
  assert.ok(repaired > 0);
});
