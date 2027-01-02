/*
  Hall of Fame persistence safety: a failed or unhealthy hall.json save never prunes saved replays.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { getHall, saveHall } from "../src/app/profile-store.js";

function contextWith({ state = { value: { version: 1, entries: [] }, healthy: true }, fail = false } = {}) {
  const calls = [];
  const context = {
    assets: {
      call: async (name, payload) => {
        calls.push([name, payload]);
        if (name === "userDataState") return state;
        if (name === "saveUserData") { if (fail) throw new Error("disk full"); return true; }
        if (name === "pruneHallReplays") return [];
        return null;
      },
    },
  };
  return { context, calls };
}

test("a healthy Hall save prunes only after hall.json was written, keeping referenced replay keys", async () => {
  const { context, calls } = contextWith({ state: { value: { version: 1, entries: [{ name: "A", track: "T", time: 1, points: 0, replay: "abc-1" }] }, healthy: true } });
  await getHall(context);
  assert.equal(await saveHall(context), true);
  assert.deepEqual(calls.map(([name]) => name), ["userDataState", "saveUserData", "pruneHallReplays"]);
  assert.deepEqual(calls.at(-1)[1], { keep: ["abc-1"] });
});

test("a failed Hall write does not prune replays", async () => {
  const { context, calls } = contextWith({ fail: true });
  await getHall(context);
  assert.equal(await saveHall(context), false);
  assert.deepEqual(calls.map(([name]) => name), ["userDataState", "saveUserData"]);
});

test("a damaged Hall load still saves but never prunes its orphaned replays", async () => {
  const { context, calls } = contextWith({ state: { value: null, healthy: false } });
  await getHall(context);
  assert.equal(context.hallHealthy, false);
  assert.equal(await saveHall(context), true);
  assert.deepEqual(calls.map(([name]) => name), ["userDataState", "saveUserData"]);
});
