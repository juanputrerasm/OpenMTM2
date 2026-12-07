/*
  A CPR car's wheel anchors for a vehicle model's springs (worker/foreign-truck-build.js `cprWheelPlaces` gives where
  its hubs rest), and where a 4x4 Evolution vehicle's hubs rest under MTM2's physics (`evoRestHubs`). Pure, for the
  asset and simulation workers both.
*/
import { evoSprings } from "../vendor/openphotex/sim/evo/spec.js";

/**
 * A CPR car's anchors for a model whose springs sag `sagFt` (feet, one for both axles or `[front, rear]`) under its
 * weight, from where its hubs rest (`restHubs`, `cprWheelPlaces`): MTM2's model sags a car far more than CPR's does,
 * and the car is to rest at its ride height under either.
 */
export function cprAnchorsForSag(restHubs, sagFt) {
  const sag = (i) => (Array.isArray(sagFt) ? sagFt[i < 2 ? 0 : 1] : sagFt) ?? 0;
  return restHubs.map((h, i) => [h[0], h[1] - sag(i), h[2]]);
}

/**
 * Where a 4x4 Evolution vehicle's hubs rest in 4x42.exe: `anchors` (its `static_bpos`, lift kit fitted), which the game
 * treats as full droop (EVO2_PHYSICS.md 5.4), raised by the sag its default springs give (`setSprings`, 0x5ecba0: half
 * the shorter travel, OpenPhotex `evoSprings` at 0.5). Under MTM2's physics the vehicle rests there, its anchors set for
 * MTM2's sag by `cprAnchorsForSag` as a CPR car's are: hung 1 ft down from full droop on MTM2's springs, a low car such
 * as fordWRC.pod's Ford sat on its sills with its origin at the ground's height. Null without four anchors or a travel.
 */
export function evoRestHubs(spec, anchors) {
  const sag = evoSprings(spec, 0.5, 0).sagFt;
  if (!(sag > 0) || anchors?.length !== 4 || !anchors.every(Boolean)) return null;
  return anchors.map((a) => [a[0], a[1] + sag, a[2]]);
}
