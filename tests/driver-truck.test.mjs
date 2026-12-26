import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { driverTruck } from "../src/game/profile.js";
import { truckTypeText } from "../src/game/menu-data.js";

const trucks = [{ file: "BIGFOOT.TRK" }, { file: "EVO2:HUMMER.TRK" }];

test("a driver races their last truck, or the first shown when it is gone", () => {
  assert.equal(driverTruck(trucks, { lastTruck: "EVO2:HUMMER.TRK" }).file, "EVO2:HUMMER.TRK");
  // An Evo vehicle whose archive was removed: the first truck shown, an MTM2 truck.
  assert.equal(driverTruck([trucks[0]], { lastTruck: "EVO2:HUMMER.TRK" }).file, "BIGFOOT.TRK");
  assert.equal(driverTruck(trucks, {}).file, "BIGFOOT.TRK");
  assert.equal(driverTruck([], { lastTruck: "BIGFOOT.TRK" }), null);
});

test("the Garage takes the same truck as the race, not the stored name", () => {
  const garage = readFileSync(new URL("../src/ui/screens/garage.js", import.meta.url), "utf8");
  assert.match(garage, /vehicleGame\(driverTruck\(/);
  assert.doesNotMatch(garage, /vehicleGame\(driver\.lastTruck\)/);
  for (const file of ["../src/app/flow.js", "../src/app/net.js", "../src/app/tournament.js"]) {
    assert.match(readFileSync(new URL(file, import.meta.url), "utf8"), /driverTruck\(trucks, driver\)/, file);
  }
});

test("Driver Check-in's Type says which format an MTM2 truck is in", () => {
  assert.equal(truckTypeText({ dialect: "MTM2" }), "MTM2 (Classic)");
  assert.equal(truckTypeText({ dialect: "MTM2.1", game: "MTM" }), "MTM2 (2.1)");
  assert.equal(truckTypeText({ dialect: "MTM2.2" }), "MTM2 (2.2)");
  assert.equal(truckTypeText({ dialect: "MTM1" }), "MTM1");
  assert.equal(truckTypeText({ dialect: "EVO2", game: "EVO2" }), "EVO2");
});
