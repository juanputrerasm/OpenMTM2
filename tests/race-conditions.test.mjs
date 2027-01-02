/*
  Replay race conditions: trailing `OpenMTM2 conditions` block, applying them to settings, and classifying every
  setting as a shared race rule, AI-only host rule or local option.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { appendConditions, applyToGhostSettings, applyToSettings, conditionDifficulty, conditionPhysics, conditionStartSlot, conditionsFromSettings, effectiveStartPlace, parseConditions } from "../src/game/race-conditions.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";
import { AI_RULE_KEYS, EXTRA_RACE_RULE_KEYS, HOST_RULE_KEYS, LOCAL_SETTING_KEYS, SettingClass, isSharedRaceRule, settingClass } from "../src/game/host-rules.js";
import { parseReplayFile, replayBytes } from "../src/game/replay.js";
import { parseMtmReplay, writeMtmReplay } from "../src/vendor/openphotex/mtm/replay.js";

const replay = () => ({ level: "tpark.sit", weather: 0, detailLevel: 2, vehicles: [], objects: [], records: [] });

test("the conditions block round trips and keeps the replay readable", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    physics: "cp4", aiBehaviour: "mtm2", aiSpeed: 115, opponentFps: 60, difficulty: 2, startPlace: 4, sonicTrucks: true,
    shiftInAuto: false, checkpointHeli: true, heliResponse: "classic", cp4Collision: "classic", cp4SubstepsOffline: true,
    cp4DragNoHeli: true, cp4DragStayCrashed: true, cp4DragSidewaysDq: true, cp4HeliSegmentStart: true, cp4CpuSelfRight: true,
    cp4LowSpeedNeutral: true, autoShift: false, steeringResponse: 12, steerModel: "expo", steerRange: 80, steerExpo: 70,
    steerSpeedSens: 25, crashDamage: false, looseWheels: false, looseWheelsRepairS: 12, fullAutopilot: true, autoStage: false,
    cprSkill: "professional",
  };
  const c = conditionsFromSettings(settings, "cp4", 2, 3);
  const text = appendConditions(writeMtmReplay(replay()), c);
  assert.ok(parseMtmReplay(text), "the game's reader ignores the unknown trailing block");
  assert.deepEqual(parseConditions(text), c);
  assert.equal(effectiveStartPlace(c), 4);
  assert.equal(conditionStartSlot(c), 3);
  assert.equal(conditionPhysics(c), "cp4");
  assert.equal(conditionDifficulty(c), 2);
  assert.ok(text.includes("OpenMTM2 conditions\r\n1\r\n{"));
  assert.ok(text.includes('"physics":"cp4"'));
  assert.ok(text.includes('"heliResponse":"classic"'));
  assert.ok(text.includes('"looseWheelsRepairS":12'));
  assert.ok(text.includes('"difficulty":2'));
  // AI-only host rules are not saved for a fair replay race.
  for (const key of ["aiBehaviour", "aiSpeed", "opponentFps", "sonicTrucks"]) assert.ok(!(key in c), key);
  assert.ok(text.includes('"shiftInAuto":false'));

  const back = applyToSettings(c, { ...DEFAULT_SETTINGS, aiBehaviour: "mtm1", aiSpeed: 77, opponentFps: 99, sonicTrucks: true });
  assert.equal(back.physics, "cp4");
  assert.deepEqual([back.aiBehaviour, back.aiSpeed, back.opponentFps, back.sonicTrucks], ["mtm1", 77, 99, true], "AI-only settings stay as they were");
  assert.equal(back.difficulty, 2);
  assert.equal(back.startPlace, 4);
  assert.equal(back.heliResponse, "classic");
  assert.ok(back.checkpointHeli && back.cp4HeliSegmentStart && back.fullAutopilot && !back.autoStage);
  assert.equal(back.looseWheelsRepairS, 12);
  assert.equal(back.cprSkill, "professional");
  assert.ok(back.cp4SubstepsOffline && back.cp4LowSpeedNeutral && back.crashDamage === false);
  assert.equal(settings.aiBehaviour, "mtm2", "the input settings are left alone");
});

test("a ghost race keeps the live driver's own difficulty but uses the recording's shared rules", () => {
  const pro = conditionsFromSettings({ ...DEFAULT_SETTINGS, difficulty: 2 }, "cp4", 2, 1);
  const rookie = applyToGhostSettings(pro, { ...DEFAULT_SETTINGS, difficulty: 0 });
  assert.equal(rookie.difficulty, 0, "a Rookie racing a Professional recording stays Rookie");
  assert.equal(rookie.physics, "cp4", "the recording's shared rules still apply");
  assert.equal(rookie.startPlace, 2, "the recorded grid slot places the player");
  const rookieCond = conditionsFromSettings({ ...DEFAULT_SETTINGS, difficulty: 0 }, "omtm2", 0, null);
  const proDriver = applyToGhostSettings(rookieCond, { ...DEFAULT_SETTINGS, difficulty: 2 });
  assert.equal(proDriver.difficulty, 2, "a Professional racing a Rookie recording keeps Professional handling");
});

test("a heading line in the replay header does not hide the trailing conditions", () => {
  const r = { ...replay(), vehicles: [{ truck: "A.TRK", driver: "OpenMTM2 conditions" }] };
  const c = conditionsFromSettings(DEFAULT_SETTINGS, "omtm2", 1, null);
  const text = appendConditions(writeMtmReplay(r), c);
  assert.deepEqual(parseConditions(text), c);
  assert.equal(parseConditions(writeMtmReplay(replay())), null, "an older replay has no conditions");
  assert.equal(effectiveStartPlace(c), 0);
});

test("replay files are encoded Windows-1252 and round trip accented driver names", () => {
  const r = { ...replay(), vehicles: [{ truck: "BIGFOOT.TRK", driver: "José 😀" }], records: [] };
  const bytes = replayBytes(r);
  assert.ok(bytes.some((b, i) => b === 0x4a && bytes[i + 1] === 0x6f && bytes[i + 2] === 0x73 && bytes[i + 3] === 0xe9), "é is one Windows-1252 byte");
  assert.ok(!bytes.some((b, i) => b === 0xc3 && bytes[i + 1] === 0xa9), "not UTF-8");
  const back = parseReplayFile(bytes);
  assert.equal(back.vehicles[0].driver, "José ?", "characters outside Windows-1252 become ?");
});

test("re-saving a replay keeps its detail level, physics, helicopter response and conditions block", () => {
  const c = conditionsFromSettings({ ...DEFAULT_SETTINGS, physics: "cp4", heliResponse: "classic" }, "cp4", 1, 2);
  const source = { ...replay(), detailLevel: 1 };
  const back = parseReplayFile(replayBytes(source, c));
  assert.equal(back.detailLevel, 1);
  assert.equal(back.conditions.physics, "cp4");
  assert.equal(back.conditions.heliResponse, "classic");
  const again = parseReplayFile(replayBytes(back));
  assert.equal(again.detailLevel, 1);
  assert.deepEqual(again.conditions, c);
});

test("every setting is classified as a shared race rule, AI-only host rule or local option", () => {
  assert.equal(DEFAULT_SETTINGS.saveHallReplays, false);
  const keys = new Set(Object.keys(DEFAULT_SETTINGS));
  for (const key of keys) assert.ok(settingClass(key), `Settings option \`${key}\` is not classified in host-rules.js`);
  for (const key of [...HOST_RULE_KEYS, ...EXTRA_RACE_RULE_KEYS, ...AI_RULE_KEYS, ...LOCAL_SETTING_KEYS]) assert.ok(keys.has(key), `classified unknown setting \`${key}\``);
  for (const key of HOST_RULE_KEYS) assert.equal(settingClass(key), AI_RULE_KEYS.includes(key) ? SettingClass.AiHostRule : SettingClass.SharedRaceRule, key);
  for (const key of EXTRA_RACE_RULE_KEYS) assert.equal(settingClass(key), SettingClass.SharedRaceRule, key);
  for (const key of AI_RULE_KEYS) assert.equal(settingClass(key), SettingClass.AiHostRule, key);
  for (const key of LOCAL_SETTING_KEYS) assert.equal(settingClass(key), SettingClass.Local, key);
  // The lists classify without overlap except that AI room rules are also host rules.
  const local = new Set(LOCAL_SETTING_KEYS);
  for (const list of [HOST_RULE_KEYS, EXTRA_RACE_RULE_KEYS, AI_RULE_KEYS]) for (const key of list) assert.ok(!local.has(key), `${key} is both local and shared`);
  for (const key of EXTRA_RACE_RULE_KEYS) assert.ok(!HOST_RULE_KEYS.includes(key), key);
  // Difficulty stays a shared room/event rule; a ghost race preserves the live driver's own difficulty separately.
  assert.ok(isSharedRaceRule("difficulty"));
  for (const key of ["heliResponse", "looseWheelsRepairS", "crashDamage", "cp4DragNoHeli"]) assert.ok(isSharedRaceRule(key), key);
  for (const key of ["view", "cameraSystem", "saveHallReplays", "startPlace"]) assert.ok(!isSharedRaceRule(key), key);
});
