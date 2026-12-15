/*
  A missed checkpoint held while the truck is still near it (OpenMTM2's own rule, docs/MTM2_PHYSICS.md 14.24a). Pure,
  so it runs under Node.

  The race rules (MTM2_PHYSICS.md 14.24, `0x485af0`; the vendored OpenPhotex race, unchanged) call a checkpoint missed
  on the first tick a hull point crosses the detector without the gate. A truck whose leading point is under a raised
  gate (a low car) or just past its side edge is then "missed" one tick and through the gate the next. Community Patch
  4 2.0.52.4 holds a split checkpoint's miss while the truck is still near any copy (CP4_ENGINE_UPDATES.md 8.2); the
  session applies that hold to every checkpoint: the miss is acted on (a computer truck's helicopter, the drive back,
  the pace learning, the player's warning) only once the truck has left the checkpoint's reach without passing it. A
  pass meanwhile clears it. "Near" is the race rules' own sphere pretest.
*/

/** The race rules' checkpoint pretest factor (MTM2_PHYSICS.md 14.24, step 1). */
export const SPHERE_PRETEST_FACTOR = 2;

/** One truck's miss as the session holds it: no miss. */
export const MISS_CLEAR = null;
/** The miss stands: the truck left the checkpoint's reach without passing it. */
export const MISS_REPORTED = "reported";

/** Whether a hold is a standing miss (what the warning, the helicopter, the drive back and the pace read). */
export const missReported = (hold) => hold === MISS_REPORTED;

/**
 * The hold after a race tick. `hold`: the truck's hold before it (`MISS_CLEAR`, `{ checkpoint, segment }` while held,
 * or `MISS_REPORTED`); `missed`: the race state is a miss (3); `checkpoint`: the truck's next checkpoint; `near`: the
 * truck is within that checkpoint's reach; `segment`: its course segment before the tick. Returns the new hold and,
 * when the miss has just come to stand, `report`: the segment it was missed from (the one a lift takes it toward),
 * else null.
 */
export function updateMissHold(hold, missed, checkpoint, near, segment) {
  if (!missed) return { hold: MISS_CLEAR, report: null };
  if (hold === MISS_REPORTED) return { hold, report: null };
  const held = hold && hold.checkpoint === checkpoint ? hold : { checkpoint, segment };
  return near ? { hold: held, report: null } : { hold: MISS_REPORTED, report: held.segment };
}

/** The race rules' sphere pretest: a truck at `pos` of radius `truckRadius` is near a detector at `centre` of bounding radius `radius`. */
export function nearCheckpoint(pos, centre, radius, truckRadius) {
  const d = Math.hypot(pos[0] - centre[0], pos[1] - centre[1], pos[2] - centre[2]);
  return d < (radius + truckRadius) * SPHERE_PRETEST_FACTOR;
}

/** Whether race truck `rt` (`rt.s.pos`) of radius `truckRadius` is near its next checkpoint: a split slot's any copy. */
export function nearNextCheckpoint(race, rt, truckRadius) {
  const cp = race.checkpoints[rt.checkpoint];
  if (!cp) return false;
  const pos = rt.s.pos;
  if (cp.copies && cp.split) return cp.copies.some((c) => nearCheckpoint(pos, c.detector.pos, c.detector.radius, truckRadius));
  return nearCheckpoint(pos, cp.detector.pos, cp.detector.radius, truckRadius);
}
