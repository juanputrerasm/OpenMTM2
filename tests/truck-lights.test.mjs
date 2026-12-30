import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BEAM_AIR, TAIL_RUNNING, beamAir, beamShows, blinkOn, headlightReach, lampHeading, lampLevel, lampTone, lampsAtStart, lensFacesViewer, lensGlow,
  START_LAMPS, headlightPool, lightIntensity, placeHeadlightPools, startLampCount, startLampGlow, startLampsLit, throwsBeam, toggleLamps,
  BEACON, POOL_COLOUR, BEAM_DAY_SHARE, beamContrast, weatherLamps, beaconColour, beaconLamps, beaconPools, filteredHeadlightPixels, nearestBeaconPools, placeBeaconPools,
  CAB_BLOCKED, POOL_STRENGTH, REAR_POOL, ROOF_POOL_SHARE, hasRoofLamps, mainLampsOn, placeRoofPools, poolLit, rearPools, roofPool, showPools,
  BEACON_EMISSION, BEACON_HALF_ANGLE, beaconMark, dedicatedLampArt, freshKnock, lampPhase, lensStrength,
} from "../src/game/truck-lights.js";
import { freepackRoofLamps, generatedMtm1LampArt, lampSurfaceZ, mtm1Lamps, mtm1PatrolBeacons } from "../src/worker/truck-build.js";
import { WEATHER_LOOK } from "../src/game/weather.js";

const off = { lamps: 0, braking: false, reverse: false, cockpit: false, night: false };
const lit = { ...off, lamps: 2, night: true };

test("the lamp switch starts on at dusk and night and the key toggles it", () => {
  assert.equal(lampsAtStart(true), 2);
  assert.equal(lampsAtStart(false), 0);
  assert.equal(toggleLamps(0), 2);
  assert.equal(toggleLamps(2), 0);
  // A truck with roof lamps or beacons has a stop between: all, the headlights alone, off.
  assert.deepEqual([0, 2, 1].map((lamps) => toggleLamps(lamps, true)), [2, 1, 0]);
  assert.equal(toggleLamps(1), 0);
  assert.deepEqual([0, 1, 2].map(mainLampsOn), [false, true, true]);
  assert.equal(hasRoofLamps([{ type: 0 }, { type: 3 }]), true);
  assert.equal(hasRoofLamps([{ type: 0 }, { type: 4 }]), false);
  // At the middle stop the headlights and the tail lamps stay lit, a roof lamp and a beacon do not.
  const main = { ...lit, lamps: 1 };
  assert.deepEqual([0, 1, 3, 4].map((type) => lampLevel({ type, pos: [2, 1, 0] }, main) > 0), [true, true, false, false]);
  assert.deepEqual([0, 1, 3, 4].map((type) => lampLevel({ type, pos: [2, 1, 0] }, lit) > 0), [true, true, true, true]);
  // The weathers a race starts lit in: the game's (Dusk, Night, Pitch Black) and OpenMetalCrush's Foggy, Dense Fog, Rain
  // and Snow (truck_lights.rs `the_switch`).
  const lit9 = WEATHER_LOOK.map((w, i) => weatherLamps(i, w.headlights));
  assert.deepEqual(lit9.slice(0, 9), [false, false, true, true, true, true, true, true, true]);
  // Any weather at dusk, at night or in the pitch black.
  assert.ok(lit9.slice(9).every(Boolean));
});

test("a beam shows by how dark the day is: full from Night's light down, a trace in daylight", () => {
  // OpenMetalCrush truck_lights.rs `a_beam_is_seen_by_what_is_in_the_air_and_the_pools_as_the_day_lets_them`.
  assert.equal(beamContrast(0.25), 1);
  assert.equal(beamContrast(0.015), 1);
  assert.ok(beamContrast(0.5) >= 0.4 && beamContrast(0.5) < 0.65);
  assert.ok(beamContrast(0.9) < 0.15 && beamContrast(1) === BEAM_DAY_SHARE);
});

test("headlights follow the switch, also from the cockpit", () => {
  const head = { type: 0, pos: [1, 2, 3] };
  assert.equal(lightIntensity(head, off), 0);
  assert.equal(lightIntensity(head, lit), 1);
  assert.equal(lightIntensity(head, { ...lit, cockpit: true }), 1);
});

test("side brake lamps glow dim with the lamps, 0.6 braking, full both", () => {
  const side = { type: 1, pos: [-3, 2, -9] };
  assert.equal(lightIntensity(side, off), 0);
  assert.equal(lightIntensity(side, { ...off, braking: true }), 0.6);
  assert.equal(lightIntensity(side, { ...off, lamps: 2 }), 0.4);
  assert.equal(lightIntensity(side, { ...lit, braking: true }), 1);
  assert.equal(lightIntensity(side, { ...off, braking: true, cockpit: true }), 0);
});

test("the centre brake lamp lights only when braking", () => {
  const centre = { type: 1, pos: [0, 4.5, 0] };
  assert.equal(lightIntensity(centre, lit), 0);
  assert.equal(lightIntensity(centre, { ...off, braking: true }), 0.6);
  assert.equal(lightIntensity(centre, { ...lit, braking: true }), 1);
});

test("reverse lamps need reverse gear; other types follow the switch", () => {
  assert.equal(lightIntensity({ type: 5, pos: [0, 0, 0] }, { ...off, reverse: true }), 1);
  assert.equal(lightIntensity({ type: 5, pos: [0, 0, 0] }, off), 0);
  assert.equal(lightIntensity({ type: 4, pos: [0, 0, 0] }, lit), 1);
  assert.equal(lightIntensity({ type: 4, pos: [0, 0, 0] }, off), 0);
  assert.equal(lightIntensity({ type: 2, pos: [0, 0, 0] }, lit), 1);
  assert.equal(lightIntensity({ type: -1, pos: [0, 0, 0] }, { ...off, night: true }), 1);
});

test("blinking, beacon spin, beams and which side a lens faces", () => {
  const blink = { msOn: 300, msOff: 700 };
  assert.equal(blinkOn(blink, 100), true);
  assert.equal(blinkOn(blink, 300), false);
  assert.equal(blinkOn(blink, 1100), true);
  assert.equal(blinkOn({ msOn: 0, msOff: 0 }, 5000), true);
  assert.equal(lampHeading({ heading: 1, spin: -Math.PI * 2 }, 0.25), 1 - Math.PI / 2);
  assert.equal(beamShows({ coneLength: 75 }, 1, true), true);
  assert.equal(beamShows({ coneLength: 75 }, 1, false), false);
  assert.equal(beamShows({ coneLength: 0 }, 1, true), false);
  // A rear lamp (heading pi) is seen from behind the truck, not from the front.
  const rear = { pos: [0, 0, -9], heading: Math.PI };
  assert.equal(lensFacesViewer(rear, [0, 3, -30]), true);
  assert.equal(lensFacesViewer(rear, [0, 3, 30]), false);
});

test("a truck's lens is one glow a lamp, turned to each view in its shader, its own art rolled with the truck and mirrored", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const glow = read("../src/render/lamp-glow.js"), truck = read("../src/render/truck-object.js");
  assert.match(truck, /mirror: light\.pos\[0\] > 0/);
  assert.match(truck, /if \(lens\) group\.add\(lens\);/);
  // From the picture's own camera, so the main view, the mirrors and a headset's eyes each have theirs.
  assert.match(glow, /toEye = cameraPosition - world/);
  assert.match(glow, /vec3 right = vec3\( viewMatrix/);
  assert.match(glow, /uv\.setY\(i, 1 - uv\.getY\(i\)\)/, "bitmap first row at the top");
  // Nearer the eye, and smaller by as much.
  assert.match(glow, /pull = min\( radius \* clearance, distance_ \* 0\.25 \)/);
  assert.match(glow, /radius \* \( 1\.0 - pull \/ distance_ \)/);
  // The game's stock flares, or no art at all, are the soft round glow.
  for (const name of [undefined, "", "HEADLITE.RAW", "braklite.raw", "BrLite.RAW"]) assert.equal(dedicatedLampArt(name), false, name);
  assert.equal(dedicatedLampArt("CUSTOM.RAW"), true);
});

test("a lamp's lens and its light share one phase: switch, blink, turn, knock and the part it hangs from", () => {
  // OpenMetalCrush truck_lights.rs `rotating_beacon_shares_blink_gate_and_azimuth`.
  const lamp = { type: 4, pos: [1, 8, 2], heading: 0, pitch: 0, spin: Math.PI * 2, msOn: 300, msOff: 700, coneLength: 0 };
  const state = { ...off, lamps: 2 }, knock = { pos: [0.2, 0, 0], heading: 0.1, pitch: 0 };
  const near = (a, b) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 1e-9, `${a} ${b}`));
  const phase = lampPhase(lamp, state, knock, 250, true);
  assert.equal(phase.level, 1);
  near(phase.at, [1.2, 8, 2]);
  near(phase.aim, [Math.sin(Math.PI / 2 + 0.1), 0, Math.cos(Math.PI / 2 + 0.1)]);
  assert.deepEqual(lampPhase(lamp, state, knock, 250, false), phase);
  assert.equal(lampPhase(lamp, state, knock, 300, true), null, "blinked off");
  assert.equal(lampPhase(lamp, off, knock, 0, true), null, "switched off");
  assert.equal(lampPhase(lamp, state, { ...knock, pose: { gone: true } }, 0, true), null);
  // On a panel hung a quarter turn about the vertical through the lamp.
  const hung = lampPhase(lamp, state, { ...freshKnock(), pos: [0, 0, 1], pose: { pivot: [1, 8, 2], turn: [0, 0, 1, 0, 1, 0, -1, 0, 0] } }, 0, true);
  near(hung.at, [2, 8, 2]);
  near(hung.aim, [1, 0, 0]);
  // A beacon's lens has a brightness of its own, less by day; another lamp's is `lensGlow`'s, or its level in the base look.
  assert.equal(lensStrength(lamp, 1, { ...state, daylight: 0 }, { rich: true, beacon: true }), BEACON_EMISSION);
  near([lensStrength(lamp, 1, { ...state, night: false }, { beacon: true })], [BEACON_EMISSION * 0.45]);
  assert.equal(lensStrength({ type: 0 }, 1, { ...state, daylight: 0 }, { rich: true }), lensGlow({ type: 0 }, 1, 0));
  assert.equal(lensStrength({ type: 1 }, 0.4, state), 0.4);
});

test("a tail lamp runs dim with the lamps on and burns full under the brakes, lamps on or off", () => {
  const side = { type: 1, pos: [-3, 2, -9] }, centre = { type: 1, pos: [0, 5, -6] };
  assert.equal(TAIL_RUNNING, 0.22);
  assert.equal(lampLevel(side, off), 0);
  assert.equal(lampLevel(side, lit), TAIL_RUNNING);
  assert.equal(lampLevel(side, { ...off, braking: true }), 1);
  assert.equal(lampLevel(side, { ...lit, braking: true }), 1);
  // The cab's third lamp is a brake lamp only; from the cockpit no tail lamp is seen.
  assert.equal(lampLevel(centre, lit), 0);
  assert.equal(lampLevel(centre, { ...off, braking: true }), 1);
  assert.equal(lampLevel(side, { ...lit, braking: true, cockpit: true }), 0);
  // Every other lamp is lit as the game lights it.
  for (const type of [0, 2, 3, 5, -1, 7]) {
    const lamp = { type, pos: [1, 2, 3] };
    for (const state of [off, lit, { ...lit, reverse: true }]) assert.equal(lampLevel(lamp, state), lightIntensity(lamp, state), `type ${type}`);
  }
});

test("a lamp glows in its own colour: headlights warm white, tail lamps red, reversing lamps white", () => {
  const [r, g, b] = lampTone({ type: 1 });
  assert.ok(r === 1 && g < 0.1 && b < g, "a deep red, not the art's pink");
  for (const type of [0, 3]) assert.ok(lampTone({ type })[2] < lampTone({ type })[0], "warm");
  assert.ok(Math.min(...lampTone({ type: 5 })) > 0.9);
  assert.equal(lampTone({ type: 2 }), null, "another kind keeps its art's colour");
});

test("a lit lens glows past white so the lens flares it, a headlight most, and less by day", () => {
  const head = { type: 0 }, tail = { type: 1 };
  assert.ok(lensGlow(head, 1, 0) > lensGlow(tail, 1, 0) && lensGlow(tail, 1, 0) > 1);
  assert.ok(lensGlow(head, 1, 1) < lensGlow(head, 1, 0.1));
  assert.ok(lensGlow(tail, TAIL_RUNNING, 0) < lensGlow(tail, 1, 0) / 3);
  assert.equal(lensGlow(head, 0, 0), 0);
});

test("a beam is seen by what is in the air: plainly in fog and at night, faintly in rain and snow, hardly on a clear day", () => {
  assert.ok(BEAM_AIR[3] > BEAM_AIR[2] && BEAM_AIR[2] > BEAM_AIR[5] && BEAM_AIR[5] > BEAM_AIR[4]);
  for (const dark of [6, 7, 8]) assert.ok(BEAM_AIR[dark] > BEAM_AIR[0] * 5 && BEAM_AIR[dark] < BEAM_AIR[2], `weather ${dark}`);
  assert.ok(BEAM_AIR[0] <= 0.05 && BEAM_AIR[1] < 0.1);
  assert.equal(beamAir(99), BEAM_AIR[0]);
  // Rain at night (9 + 3 * 3 + 1): the thicker of the two.
  assert.equal(beamAir(19), BEAM_AIR[4]);
  // A headlight lights the ground before it whenever it is on: fully in the dark, hardly in the sun.
  assert.equal(headlightReach(WEATHER_LOOK[8].light), 1);
  assert.ok(headlightReach(WEATHER_LOOK[7].light) > 0.85);
  assert.ok(headlightReach(1) > 0 && headlightReach(1) < 0.1);
  // Headlights and roof lamps with a cone throw a beam; nothing else does.
  assert.equal(throwsBeam({ type: 0, coneLength: 40 }), true);
  assert.equal(throwsBeam({ type: 3, coneLength: 40 }), true);
  assert.equal(throwsBeam({ type: 0, coneLength: 0 }), false);
  assert.equal(throwsBeam({ type: 1, coneLength: 40 }), false);
});

/** A stand-in for one of the scene's spot lights: it records where it was aimed, and has no way to be hidden. */
function poolSlot() {
  const point = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
  const position = point();
  const color = { r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } };
  return { intensity: -1, visible: true, position, target: { position: point() }, color };
}

test("switching the headlights on puts a pool on the ground; the pools are shown together while any is lit and hidden together while none is", () => {
  const slots = [poolSlot(), poolSlot(), poolSlot(), poolSlot()];
  const truck = { x: 10, y: 4, z: 20, heading: 0, lit: false };
  const env = { rich: true, headlights: false, daylight: 1, strength: 2.4, cameraX: 0, cameraZ: 0 };
  // By day, with the switch off, every pool is out, and none is in the scene for the shaders to sum.
  placeHeadlightPools(slots, [truck], env);
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0, 0, 0]);
  assert.deepEqual(slots.map((s) => s.visible), [false, false, false, false]);
  // The switch on: the truck's own pool lights the ground, as strongly as the day leaves it, and the spare pools stay out.
  // All four are shown, the spare ones too: the shaders are of two kinds only, with the pools and without.
  truck.lit = true;
  placeHeadlightPools(slots, [truck], env);
  assert.equal(slots[0].intensity, 2.4 * headlightReach(1));
  assert.deepEqual(slots.slice(1).map((s) => s.intensity), [0, 0, 0]);
  assert.deepEqual(slots.map((s) => s.visible), [true, true, true, true]);
  // Thrown forward from just ahead of the truck. The scene's z is the game's z mirrored.
  assert.deepEqual([slots[0].position.x, slots[0].position.y, slots[0].position.z], [10, 7, -26]);
  assert.deepEqual([slots[0].target.position.x, slots[0].target.position.y, slots[0].target.position.z], [10, 2, -110]);
  // Off again: the same four pools, all put out and all hidden.
  truck.lit = false;
  placeHeadlightPools(slots, [truck], env);
  assert.equal(slots.length, 4);
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0, 0, 0]);
  assert.deepEqual(slots.map((s) => s.visible), [false, false, false, false]);
});

test("the pools light the nearest trucks, and without Truck lamps only a weather that lights the lamps", () => {
  const slots = [poolSlot(), poolSlot()];
  const trucks = [
    { x: 0, y: 0, z: 300, heading: 0, lit: true },
    { x: 0, y: 0, z: 40, heading: Math.PI / 2, lit: true },
    { x: 0, y: 0, z: 80, heading: 0, lit: false },
  ];
  // The camera looks from the scene's origin. The truck at z 40 is nearer than the one at 300, and the unlit one is skipped.
  placeHeadlightPools(slots, trucks, { rich: true, headlights: false, daylight: 0, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.equal(slots[0].intensity, 2.4);
  assert.equal(slots[0].position.x, 6);
  assert.equal(slots[1].position.z, -306);
  // As the game has it, a night weather lights every truck, switch or not. A clear day lights none.
  placeHeadlightPools(slots, trucks, { rich: false, headlights: true, daylight: 0.25, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.equal(slots[0].intensity, 2.4);
  assert.equal(slots[1].intensity, 2.4);
  assert.equal(slots[0].position.x, 6);
  assert.equal(slots[1].position.z, -86);
  assert.deepEqual(slots.map((s) => s.visible), [true, true]);
  placeHeadlightPools(slots, trucks, { rich: false, headlights: false, daylight: 1, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0]);
  assert.deepEqual(slots.map((s) => s.visible), [false, false]);
});

test("the race builds the shaders for the pools shown and for the pools hidden before either is needed", () => {
  // docs/VISUALS.md, "Lamps": two shaders of each lit material, both built as the race starts, so the Headlights key
  // does not stop the picture. The scene's own state is the last built, and is put back.
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const weather = read("../src/render/weather-scene.js");
  assert.match(weather, /warmPools\(build\)/);
  // Without "Truck lamps" the pools' state is the weather's: the scene is still built once, for what is not drawn yet.
  assert.match(weather, /for \(const on of env\.richLamps \? \[!shown, shown\] : \[shown\]\)/);
  // On the first frame, with the trucks in the scene and what waits unseen (the helicopters), and before the race's clock
  // starts: the loading screen stays until the warm-up is done and the frames come steadily.
  const race = read("../src/ui/screens/race.js");
  assert.match(race, /if \(!poolsWarmed\) \{ poolsWarmed = true; weatherScene\.warmPools\(\(\) => scenery\.compile\(camera\)\); \}/);
  assert.match(race, /if \(\(poolsWarmed && steadyFrames >= WARM_FRAMES\) \|\| now - warmStart > WARM_LIMIT_MS\) \{/);
  assert.match(race, /if \(ready && !busy && !paused && !raceHeld && !finishing\) \{/);
  // A shader is built for the picture the scene is drawn into as well as for its lights.
  assert.match(read("../src/render/scenery.js"), /const into = lens \? lens\.target : aa \? aa\.flat : null;/);
});

test("the start gantry's red bar is lit through the countdown and the green from the start, as the game has it", () => {
  // MONSTER_EXE_ANALYSIS.md 6.1: red filled with index 1 while the countdown runs and 0 after; green 0, then 2.
  assert.deepEqual(startLampsLit(true), { red: 1, green: 0 });
  assert.deepEqual(startLampsLit(false), { red: 0, green: 1 });
});

test("a start lamp bar is a row of round lamps, lit past white, glowing less by day", () => {
  // The stock bar is some 13 ft long: six lamps 2.2 ft apart, each 1.44 ft across in a bar 2 ft tall.
  assert.equal(startLampCount(13.06), 6);
  assert.equal(startLampCount(0.5), 1);
  assert.ok(START_LAMPS.radiusFt * 2 < 2 && START_LAMPS.radiusFt * 2 < START_LAMPS.pitchFt);
  // Red and green, each wholly its own colour.
  assert.ok(START_LAMPS.red[0] === 1 && START_LAMPS.red[1] < 0.1 && START_LAMPS.red[2] < 0.1);
  assert.ok(START_LAMPS.green[1] === 1 && START_LAMPS.green[0] < 0.2 && START_LAMPS.green[2] < 0.5);
  // Past white so the lens flares them, brighter than a tail lamp's glow, and less so by day.
  assert.ok(START_LAMPS.face > 1);
  assert.ok(startLampGlow(1, 0) > lensGlow({ type: 1 }, 1, 0));
  assert.ok(startLampGlow(1, 1) < startLampGlow(1, 0) && startLampGlow(1, 1) > 1);
  assert.equal(startLampGlow(0, 0), 0);
  // In the dark, their light reaches the trucks on the grid under the gantry.
  assert.ok(START_LAMPS.light > 0 && START_LAMPS.reachFt >= 50);
});

test("a truck's pool is its own lamps': from its headlights' middle, along their aim, as wide and far as their cones", () => {
  const lamp = (type, x, extra = {}) => ({ type, pos: [x, 2, 8.7], heading: 0, pitch: -0.1745, coneLength: 75, coneBase: 0.7, coneRim: 11, ...extra });
  const lights = [lamp(0, -2.4), lamp(0, 2.4), lamp(3, 0, { pos: [0, 5, -0.5], coneLength: 40, coneRim: 3 }), lamp(1, 3, { coneLength: 0 })];
  const pool = headlightPool(lights);
  // The headlights alone: the roof lamp counts only on a truck without headlights, a tail lamp never.
  assert.deepEqual(pool.pos.map((v) => +v.toFixed(3)), [0, 2, 8.7]);
  assert.ok(Math.abs(pool.dir[1] - Math.sin(-0.1745)) < 1e-9 && pool.dir[2] > 0.98);
  assert.equal(pool.angle, 0.85, "two and a half times the cones' own, a wide pool at least");
  const wide = headlightPool([lamp(0, 0, { coneRim: 30 })]);
  assert.ok(Math.abs(wide.angle - 2.5 * Math.atan2(30, 75)) < 1e-9);
  assert.equal(headlightPool([lamp(0, 0, { coneRim: 75 })]).angle, Math.PI / 3);
  assert.equal(pool.reach, 300);
  assert.equal(pool.roofOnly, false);
  assert.equal(headlightPool([lights[2]]).reach, 160);
  assert.equal(headlightPool([lights[2]]).roofOnly, true);
  assert.equal(headlightPool([lights[3]]), null);
  assert.equal(headlightPool([]), null);
  // Placed by the truck's rotation: a truck turned to face +x throws it along +x, from its own lamps.
  const slots = [poolSlot()];
  const turned = [0, 0, 1, 0, 1, 0, -1, 0, 0];
  placeHeadlightPools(slots, [{ x: 100, y: 10, z: 50, heading: Math.PI / 2, lit: true, pool, matrix: turned }],
    { rich: true, headlights: false, daylight: 0, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.ok(Math.abs(slots[0].position.x - 108.7) < 1e-9 && Math.abs(slots[0].position.y - 12) < 1e-9 && Math.abs(slots[0].position.z + 50) < 1e-9);
  assert.ok(slots[0].target.position.x > 200);
  assert.equal(slots[0].angle, pool.angle);
  assert.equal(slots[0].distance, 300);
  // A lit truck whose lamps throw no beam lights no ground.
  placeHeadlightPools(slots, [{ x: 0, y: 0, z: 0, heading: 0, lit: true, pool: null, matrix: turned }],
    { rich: true, headlights: false, daylight: 0, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.equal(slots[0].intensity, 0);
});

test("4x4 Evolution's lamp groups: paired with the TRK's lights, lit and facing by 0x44cc50 (EVO2_EXE_ANALYSIS.md 6.6)", async () => {
  const { evoLampGroup, evoLampLights, evoLampLevel, evoLampFacing } = await import("../src/game/truck-lights.js");
  assert.equal(evoLampGroup("LightHL"), "HL");
  assert.equal(evoLampGroup("LIGHTBC"), "BC");
  assert.equal(evoLampGroup("Lights"), null);
  const head = (x) => ({ type: 0, pos: [x, 1.7, 6.9], heading: 0 });
  const brake = (x) => ({ type: 1, pos: [x, 2, -6.7], heading: Math.PI });
  const rev = (x) => ({ type: 5, pos: [x, 2, -6.7], heading: Math.PI });
  const lights = [head(-1.8), head(1.8), brake(-2.1), brake(2.1), brake(0), rev(-2.1), rev(2.1)];
  const p = evoLampLights(lights);
  assert.equal(p.HL, lights[0]); assert.equal(p.FL, lights[0]); assert.equal(p.HR, lights[1]); assert.equal(p.FR, lights[1]);
  assert.equal(p.BL, lights[2]); assert.equal(p.BR, lights[3]); assert.equal(p.BC, lights[4]);
  assert.equal(p.RL, lights[5]); assert.equal(p.RR, lights[6]);
  // A brake lamp within 0.1 ft of the middle is the centre one.
  assert.equal(evoLampLights([brake(0.05)]).BC.pos[0], 0.05);
  const state = { lamps: 0, braking: false, reverse: false, cockpit: false, night: false };
  assert.equal(evoLampLevel(head(1), state), 0);
  assert.equal(evoLampLevel(head(1), { ...state, lamps: 2 }), 1);
  assert.equal(evoLampLevel(brake(2), state), 0.5, "a tail lamp runs at half");
  assert.equal(evoLampLevel(brake(2), { ...state, braking: true }), 1);
  assert.equal(evoLampLevel(brake(0), state), 0, "the centre lamp is a brake lamp only");
  assert.equal(evoLampLevel(rev(2), { ...state, reverse: true }), 1);
  assert.equal(evoLampLevel(head(1), { ...state, lamps: 2, cockpit: true }), 0);
  // Facing: full straight ahead of a headlight, nothing behind it; a rear lamp never under 0.7.
  assert.ok(Math.abs(evoLampFacing(head(0), [0, 1.7, 100]) - 1) < 1e-9);
  assert.equal(evoLampFacing(head(0), [0, 1.7, -100]), 0);
  assert.equal(evoLampFacing(brake(0), [100, 2, -6.7]), 0.7);
  assert.ok(evoLampFacing(brake(0), [0, 2, -100]) > 0.99);
});

/*
  OpenMetalCrush PR #25's truck lighting ("Custom Patch"): coloured headlights, Monster Patrol's beacons and MTM1 trucks'
  lamps (race_looks.rs, track_scene.rs, truck.rs and their tests).
*/
const beamLamp = (type, coneTexture, extra = {}) => ({ type, pos: [0, 0, 0], heading: 0, pitch: 0, coneLength: 75, coneBase: 0, coneRim: 0, coneTexture, ...extra });

test("a headlight's red or blue cone art colours its light, 60% colour and 40% white; a roof lamp keeps the pure colour", () => {
  const lamps = [beamLamp(0, "REDFUZZ.RAW"), beamLamp(0, "BLUEFUZZ.RAW"), beamLamp(0, "LITEFUZZ.RAW"), beamLamp(1, "REDFUZZ.RAW"), beamLamp(3, "LITEFUZZ.RAW"), beamLamp(3, "REDFUZZ.RAW")];
  assert.deepEqual(lampTone(lamps[0]), [1, 0.4, 0.4]);
  assert.deepEqual(lampTone(lamps[1]), [0.4, 0.4, 1]);
  assert.deepEqual(lampTone(lamps[5]), [1, 0, 0], "roof lamps keep their original tone");
  assert.deepEqual(lampTone(lamps[2]), [1, 0.92, 0.8]);
  assert.deepEqual(lampTone(lamps[3]), [1, 0.045, 0.02]);
  assert.deepEqual(lampTone(beamLamp(0, "REDFUZZ.RAW", { coneLength: 0 })), [1, 0.92, 0.8], "no cone, no coloured beam");
  // The pool on the ground: the lamps' mean, the usual warm white for a lamp without a colour.
  assert.deepEqual(headlightPool(lamps.slice(2)).colour, [...POOL_COLOUR]);
  assert.deepEqual(headlightPool(lamps.slice(0, 1)).colour, [1, 0.4, 0.4]);
  assert.deepEqual(headlightPool(lamps.slice(1, 2)).colour, [0.4, 0.4, 1]);
  const mixed = headlightPool([lamps[0], lamps[2]]).colour;
  [0, 1, 2].forEach((k) => assert.ok(Math.abs(mixed[k] - ([1, 0.4, 0.4][k] + POOL_COLOUR[k]) / 2) < 1e-12));
});

test("the pools on the ground take each truck's lamps' colour, its own pool placed or the game's", () => {
  const red = headlightPool([beamLamp(0, "REDFUZZ.RAW", { coneBase: 0.7, coneRim: 11 })]);
  const blue = headlightPool([beamLamp(0, "BLUEFUZZ.RAW", { coneBase: 0.7, coneRim: 11 })]);
  const white = headlightPool([beamLamp(0, "LITEFUZZ.RAW", { coneBase: 0.7, coneRim: 11 })]);
  const matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const trucks = [40, 80, 120].map((z, i) => ({ x: 0, y: 0, z, heading: 0, lit: true, pool: [red, blue, white][i], matrix }));
  for (const rich of [false, true]) {
    const slots = [poolSlot(), poolSlot(), poolSlot(), poolSlot()];
    placeHeadlightPools(slots, trucks, { rich, headlights: true, daylight: 0, strength: 2.4, cameraX: 0, cameraZ: 0 });
    assert.deepEqual([slots[0].color.r, slots[0].color.g, slots[0].color.b], [1, 0.4, 0.4]);
    assert.deepEqual([slots[1].color.r, slots[1].color.g, slots[1].color.b], [0.4, 0.4, 1]);
    assert.deepEqual([slots[2].color.r, slots[2].color.g, slots[2].color.b], [...POOL_COLOUR]);
    assert.equal(slots[0].intensity, slots[1].intensity);
    assert.equal(slots[1].intensity, slots[2].intensity);
    assert.equal(slots[3].intensity, 0);
  }
  // A replay's: no matrix, so the game's pool, in the truck's colour.
  const slots = [poolSlot()];
  placeHeadlightPools(slots, [{ x: 0, y: 0, z: 40, heading: 0, lit: true, pool: red }], { rich: true, headlights: true, daylight: 0, strength: 2.4, cameraX: 0, cameraZ: 0 });
  assert.deepEqual([slots[0].color.r, slots[0].color.g, slots[0].color.b], [1, 0.4, 0.4]);
  assert.equal(slots[0].distance, undefined, "the game's pool, where the game puts it");
});

test("a coloured headlight's classic cone keeps its pattern, black stays black, the art itself untouched", () => {
  const raw = Uint8Array.from([255, 0, 0, 255, 0, 0, 0, 123, 128, 0, 0, 255]);
  assert.deepEqual([...filteredHeadlightPixels(raw, 0)], [255, 170, 170, 255, 0, 0, 0, 123, 128, 83, 83, 255]);
  assert.deepEqual([...filteredHeadlightPixels(raw, 2).slice(0, 4)], [170, 170, 255, 255]);
  assert.deepEqual([...raw], [255, 0, 0, 255, 0, 0, 0, 123, 128, 0, 0, 255]);
});

test("any truck's turning or blinking type 4 lamps are beacons, and Monster Patrol's others, in their art's colours", () => {
  const red = { width: 2, height: 1, rgba: Uint8Array.from([255, 0, 0, 255, 255, 255, 255, 0]) };
  const truck = {
    name: "Monster Patrol",
    lightTextures: { "RED.RAW": red },
    lights: [
      { type: -1, spin: 3, source: "RED.RAW", pos: [0, 0, 0] },
      { type: 4, msOn: 100, msOff: 200, source: "BLUE.RAW", pos: [0, 0, 0] },
      { type: 0, source: "RED.RAW", pos: [0, 0, 0] },
      { type: 1, spin: 1, source: "RED.RAW", pos: [0, 0, 0] },
    ],
  };
  assert.deepEqual(beaconLamps(truck), [{ lamp: 0, colour: [1, 0, 0] }, { lamp: 1, colour: [0, 0, 1] }]);
  assert.deepEqual(beaconColour(Uint8Array.from([255, 255, 255, 255])), [1, 1, 1]);
  assert.equal(beaconColour(Uint8Array.from([255, 255, 255, 0])), null);
  assert.deepEqual(beaconLamps({ ...truck, name: "Another Truck" }), [{ lamp: 1, colour: [0, 0, 1] }]);
  const roof = { type: 3, msOn: 100, msOff: 200, source: "RED.RAW", pos: [0, 0, 0] };
  assert.deepEqual(beaconLamps({ ...truck, lights: [roof] }), [], "a flashing roof lamp stays a roof lamp");
});

test("a beacon's light follows its lamp's phases and colour, and is put out with it", () => {
  const lamp = { type: -1, pos: [1, 8, 2], heading: 0, pitch: 0, spin: Math.PI * 2, msOn: 300, msOff: 700 };
  const lights = [lamp, { ...lamp, spin: 0 }];
  const beacons = [{ lamp: 0, colour: [1, 0, 0] }, { lamp: 1, colour: [0, 0, 1] }];
  const state = { lamps: 0, night: true, cockpit: true };
  const pose = { pos: [0, 0, 10], matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  const on = beaconPools(pose, lights, beacons, state, [], 0, 0, 2.4);
  assert.equal(on.length, 2);
  assert.deepEqual(on[0].colour, [1, 0, 0]);
  assert.deepEqual(on[1].colour, [0, 0, 1]);
  assert.ok(on.every((l) => l.position[1] === 8 && l.position[2] === -12), "at the lens, the scene's z mirrored");
  assert.ok(Math.abs(on.reduce((sum, l) => sum + l.intensity, 0) - 2.4 * BEACON.share) < 1e-9, "shared among those lit");
  assert.deepEqual([on[0].angle, on[0].penumbra, on[1].angle, on[1].penumbra], [BEACON_HALF_ANGLE, 1, Math.PI, 0.01]);
  assert.deepEqual(beaconPools(pose, lights, beacons, state, [], 0, 300, 2.4), [], "blinked off");
  assert.deepEqual(beaconPools(pose, lights, beacons, { lamps: 0, night: false }, [], 0, 0, 2.4), [], "a beacon that is off throws nothing");
  const turned = beaconPools(pose, lights, beacons, state, [], 0, 250, 2.4);
  assert.ok(turned[0].target[0] > on[0].target[0], "a turning one turns");
  assert.deepEqual(turned[1].target, on[1].target, "a still one points down");
  assert.deepEqual([on[0].up, on[1].up], [[0, 1, -0], null], "only a turning one has a level to sweep");
  // Each lamp keeps its own light and its share, whatever the others do.
  const twins = [lamp, { ...lamp, msOn: 100, msOff: 900 }], both = [{ lamp: 0, colour: [1, 0, 0] }, { lamp: 1, colour: [1, 0, 0] }];
  assert.equal(beaconPools(pose, twins, both, state, [], 0, 0, 2.4).length, 2);
  const left = beaconPools(pose, twins, both, state, [], 0, 250, 2.4);
  assert.equal(left.length, 1);
  assert.ok(Math.abs(left[0].intensity - 2.4 * BEACON.share / 2) < 1e-9);
  // A truck on its side with the lamp's panel hung sweeps round the truck's own level.
  const tipped = { pos: [0, 0, 10], matrix: [0, -1, 0, 1, 0, 0, 0, 0, 1] };
  const knock = { pos: [0, 0, 1], heading: 0, pitch: 0, pose: { pivot: [1, 8, 2], turn: [0, 0, 1, 0, 1, 0, -1, 0, 0] } };
  const [side] = beaconPools(tipped, [{ ...lamp, msOff: 0 }], [{ lamp: 0, colour: [0, 0, 1] }], state, [knock], 0, 0, 2.4);
  assert.deepEqual([side.position, side.target, side.up.map((v) => v || 0)].map((v) => v.map((x) => +x.toFixed(9))), [[-8, 2, -12], [-8, 12, -12], [-1, 0, 0]]);
  // The nearest to the camera, eight at most.
  const many = Array.from({ length: 10 }, (_, i) => ({ ...on[0], position: [0, 0, -(100 - i * 10)] }));
  assert.deepEqual(nearestBeaconPools(many, [0, 0, 0]).map((l) => l.position[2]), [-10, -20, -30, -40, -50, -60, -70, -80]);
  assert.equal(nearestBeaconPools(many, [0, 0, 0], REAR_POOL.slots).length, 4);
});

test("the beacons' spot lights are shown and hidden with the pools', the spare ones put out", () => {
  const pools = [poolSlot(), poolSlot()], slots = [poolSlot(), poolSlot()];
  const light = { position: [1, 2, 3], target: [1, 0, 3], angle: 1.35, penumbra: 1, distance: 95, intensity: 0.5, colour: [0, 0, 1] };
  placeBeaconPools(slots, [light]);
  showPools([pools, slots], true);
  assert.deepEqual([...pools, ...slots].map((s) => s.visible), [true, true, true, true]);
  assert.deepEqual([slots[0].intensity, slots[1].intensity], [0.5, 0]);
  assert.deepEqual([slots[0].color.r, slots[0].color.g, slots[0].color.b], [0, 0, 1]);
  assert.deepEqual([slots[0].target.position.x, slots[0].target.position.y, slots[0].target.position.z], [1, 0, 3]);
  // A turning beacon's level is kept by its slot, its light marked for the shader (render/lamp-light.js).
  const ups = slots.map(() => ({ set(...v) { this.v = v; } }));
  placeBeaconPools(slots, [light, { ...light, up: [0, 0.6, 0.8] }], ups);
  assert.deepEqual(slots.map((s) => s.decay), [0, beaconMark(1)]);
  assert.deepEqual(ups[1].v, [0, 0.6, 0.8]);
  assert.match(readFileSync(new URL("../src/render/lamp-light.js", import.meta.url), "utf8"), /mtmSpotCos\( light\.direction, spotLight\.direction, spotLight\.decay \)/);
  placeBeaconPools(slots, []);
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0]);
  showPools([pools, slots], false);
  assert.deepEqual([...pools, ...slots].map((s) => s.visible), [false, false, false, false]);
});

test("an MTM1 truck's lamps sit on its body along the body's own axis, headlights forward (Grave Digger's red)", () => {
  // Two square panels across the body, at game z -6 and 8 (the model holds the scene's z, mirrored).
  const positions = [];
  for (const z of [-8, 6]) positions.push(-3, 0, z, 3, 0, z, 3, 3, z, -3, 0, z, 3, 3, z, -3, 3, z);
  const body = { name: "MTM1GRAVE.BIN", bounds: { min: [-3, 0, -6], max: [3, 3, 8] }, meshes: [{ positions: Float32Array.from(positions) }] };
  assert.ok(Math.abs(lampSurfaceZ(body, 0, 1, true) - 8.2) < 1e-6);
  const lamps = mtm1Lamps(body, "Grave Digger");
  assert.equal(lamps.length, 6);
  for (const l of lamps.slice(0, 2)) {
    assert.equal(l.type, 0);
    assert.ok(Math.abs(l.pos[2] - 8.2) < 1e-6);
    assert.equal(l.coneTexture, "REDFUZZ.RAW");
    assert.equal(l.source, "BRAKLITE.RAW");
    assert.equal(l.coneLength, 75);
  }
  for (const l of lamps.slice(2, 4)) {
    assert.equal(l.type, 1);
    assert.ok(Math.abs(l.pos[2] + 6.2) < 1e-6);
    assert.equal(l.heading, Math.PI);
    assert.equal(l.coneLength, 0);
  }
  assert.ok(lamps[0].pos[0] < 0 && lamps[1].pos[0] > 0);
  // The reversing lamps: a smaller white pair inside the tail lamps.
  lamps.slice(4).forEach((l, i) => {
    assert.deepEqual([l.type, l.source, l.coneLength, l.heading], [5, "HEADLITE.RAW", 0, Math.PI]);
    const tail = lamps[2 + i];
    assert.ok(Math.abs(l.pos[0]) < Math.abs(tail.pos[0]) && Math.sign(l.pos[0]) === Math.sign(tail.pos[0]));
    assert.ok(l.radius < tail.radius);
  });
  assert.deepEqual(mtm1Lamps({ name: "EMPTY.BIN", meshes: [], bounds: null }, "Empty"), []);
  // Another MTM1 truck's headlights are white, in MTM2's art.
  const other = mtm1Lamps({ ...body, name: "BIGFOOT.BIN" }, "Bigfoot");
  assert.deepEqual(other.filter((l) => l.type === 0).map((l) => [l.source, l.coneTexture]), [["HEADLITE.RAW", "LITEFUZZ.RAW"], ["HEADLITE.RAW", "LITEFUZZ.RAW"]]);
  // Without MTM2's lamp art, a glow of the port's own: a lens round and fading, a cone even, red or white.
  const lens = generatedMtm1LampArt("HEADLITE.RAW"), tail = generatedMtm1LampArt("BRAKLITE.RAW"), cone = generatedMtm1LampArt("LITEFUZZ.RAW");
  assert.deepEqual([lens.width, lens.height, lens.rgba.length], [32, 32, 32 * 32 * 4]);
  const at = (image, x, y) => [...image.rgba.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
  assert.ok(at(lens, 16, 16)[0] > 200 && at(lens, 0, 0)[0] === 0);
  assert.deepEqual(at(tail, 16, 16).slice(1, 3), [0, 0]);
  assert.deepEqual(at(cone, 0, 0), [127, 127, 127, 255]);
});

/*
  OpenMetalCrush's roof lamp pools, rear lamps' light and lamps found on trucks that lack them (truck_lights.rs, truck.rs
  and their tests).
*/
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

test("a truck with headlights and roof lamps throws a second, weaker pool from its roof, only with all its lamps on", () => {
  const lamp = (type, y, coneLength) => ({ type, pos: [0, y, 1], heading: 0, pitch: 0, coneLength, coneBase: 1, coneRim: 5 });
  const both = [lamp(0, 2, 75), lamp(3, 7, 40)];
  const roof = roofPool(both);
  assert.deepEqual([roof.pos[1], roof.reach, roof.roofOnly], [7, 160, true]);
  assert.equal(roofPool([both[0]]), null);
  assert.equal(roofPool([both[1]]), null, "roof lamps alone are the first pool");
  assert.deepEqual([0, 1, 2].map((l) => poolLit(l, headlightPool(both))), [false, true, true]);
  assert.deepEqual([0, 1, 2].map((l) => poolLit(l, headlightPool([both[1]]))), [false, false, true]);
  const slot = () => ({ ...poolSlot(), angle: 0, distance: 0, decay: 0 });
  const truck = { x: 0, y: 0, z: 0, heading: 0, lit: true, roofLit: true, pool: headlightPool(both), roof, matrix: IDENTITY };
  const env = { rich: true, headlights: true, daylight: 0, strength: POOL_STRENGTH, cameraX: 0, cameraZ: 0 };
  const slots = [slot(), slot()];
  placeRoofPools(slots, [truck], env);
  assert.deepEqual(slots.map((s) => s.intensity), [POOL_STRENGTH * ROOF_POOL_SHARE, 0]);
  assert.equal(slots[0].distance, 160);
  assert.equal(slots[0].decay, 0);
  // The Lighting options reach further and burn brighter; the cab under them is marked to stay out of their light.
  placeRoofPools(slots, [{ ...truck, cabin: true }], { ...env, scales: { range: 2, roofRange: 30, roofSurface: 3 } });
  assert.equal(slots[0].distance, 4800);
  assert.ok(Math.abs(slots[0].intensity - POOL_STRENGTH * ROOF_POOL_SHARE * 3) < 1e-9);
  assert.equal(slots[0].decay, CAB_BLOCKED);
  // The headlights' own pool takes neither.
  placeHeadlightPools(slots, [{ ...truck, cabin: true }], { ...env, scales: { range: 2, roofRange: 30, roofSurface: 3 } });
  assert.deepEqual([slots[0].distance, slots[0].intensity, slots[0].decay], [600, POOL_STRENGTH, 0]);
  placeRoofPools(slots, [{ ...truck, roofLit: false }], env);
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0]);
  placeRoofPools(slots, [truck], { ...env, rich: false });
  assert.deepEqual(slots.map((s) => s.intensity), [0, 0], "Truck lamps only");
});

test("the tail and reversing lamps light the road behind: dim running, bright braking, white in reverse", () => {
  const lights = [{ type: 1, pos: [2, 3, -7], heading: Math.PI, pitch: 0 }, { type: 5, pos: [1, 3, -7], heading: Math.PI, pitch: 0 }, { type: 0, pos: [2, 3, 8], heading: 0, pitch: 0 }];
  const pose = { pos: [0, 0, 0], matrix: IDENTITY };
  const pools = (state, gone) => rearPools(pose, lights, { ...off, night: true, ...state }, [], 0, 0, gone);
  assert.deepEqual(pools({}), []);
  const running = pools({ lamps: 2 });
  assert.equal(running.length, 1);
  assert.ok(Math.abs(running[0].intensity - 1.2 * TAIL_RUNNING * 0.7) < 1e-9);
  assert.ok(Math.abs(pools({ lamps: 1, braking: true })[0].intensity - 1.2 * 0.7) < 1e-9);
  assert.ok(running[0].colour[0] === 1 && running[0].colour[1] < 0.1);
  // Back and down from the lamp (the scene's z is the game's mirrored: behind the truck is +z).
  assert.deepEqual(running[0].position, [2, 3, 7]);
  assert.ok(running[0].target[2] > 7 && running[0].target[1] < 3);
  assert.equal(running[0].distance, REAR_POOL.tail[0]);
  const reverse = pools({ reverse: true });
  assert.equal(reverse.length, 1);
  assert.ok(Math.abs(reverse[0].intensity - 1.5 * 0.7) < 1e-9);
  assert.equal(reverse[0].distance, 45);
  // The eye in the truck's own cockpit still sees its light on the road; a lamp that went with its part gives none.
  assert.equal(pools({ lamps: 2, braking: true, cockpit: true }).length, 1);
  assert.deepEqual(pools({ lamps: 2 }, [0]), []);
});

test("MTM1's Monster Patrol gets a turning lamp in each dome on its roof, a blue one in the port's own art", () => {
  const dome = (x) => [x - 0.3, 4, -0.5, x + 0.3, 4, -0.5, x, 4.5, 0.1];
  const lights = mtm1PatrolBeacons({ meshes: [
    { textureName: "MONRED.RAW", positions: Float32Array.from([...dome(-1.2), ...dome(1.2)]) },
    { textureName: "MONBLUE.RAW", positions: Float32Array.from(dome(0)) },
    { textureName: "MONWHT.RAW", positions: Float32Array.from([-3, 0, -5, 3, 0, -5, 3, 2, -5]) },
  ] });
  assert.equal(lights.length, 3, "a panel painted white is no lamp");
  assert.ok(lights.every((l) => l.type === 4 && l.pos[2] > 0));
  assert.equal(lights.filter((l) => l.spin < 0).length, 2);
  assert.equal(lights.filter((l) => l.source === "MTM1-BEACON-BLUE.RAW").length, 1);
  assert.deepEqual(beaconLamps({ name: "Monster Patrol", lights }).map((b) => b.colour), [[1, 0, 0], [1, 0, 0], [0, 0, 1]]);
  const { rgba } = generatedMtm1LampArt("MTM1-BEACON-BLUE.RAW");
  let brightest = 0;
  for (let i = 0; i < rgba.length; i += 4) { assert.ok(rgba[i] === 0 && rgba[i + 1] === 0); brightest = Math.max(brightest, rgba[i + 2]); }
  assert.ok(brightest > 0);
});

test("the free pack's Iron Verdict has its roof lamps taken as roof lamps, no other truck's", () => {
  const bank = () => [
    { type: 0, pos: [2, 1.7, 9], heading: 0, coneLength: 75 }, { type: 0, pos: [1, 5.25, -0.75], heading: 0, coneLength: 75 },
    { type: 1, pos: [2, 1.7, -9], heading: 0, coneLength: 0 },
  ];
  const types = (file, name) => { const lights = bank(); freepackRoofLamps(file, name, lights); return lights.map((l) => l.type); };
  assert.deepEqual(types("CUSTOM.TRK", "Iron Verdict"), [0, 0, 1]);
  assert.deepEqual(types("OMIRONVD.TRK", "Another"), [0, 0, 1]);
  assert.deepEqual(types("OMIRONVD.TRK", "Iron Verdict"), [0, 3, 1]);
});
