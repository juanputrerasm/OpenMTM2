/*
  Drag weekends in an online room (src/game/events/net-weekend.js): the field, the rounds run at once, who
  drives the computer trucks, players who leave, and the room session that carries it.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createEmitter } from "../src/net/transport.js";
import { createRoomSession } from "../src/net/room-session.js";
import { createNetRace } from "../src/net/net-race.js";
import { startProblem } from "../src/app/net.js";
import { armRound, createNetWeekend, driverOf, nextRacers, openPairings, picksLane, roundEntrants, takeRound, weekendRunning } from "../src/game/events/net-weekend.js";

/** A repeatable random. */
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const strip = { file: "DRAG.SIT", name: "The Strip" };
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 11 + i, name: `Player ${i + 1}`, truck: `P${i}.TRK` }));
const trucks = Array.from({ length: 20 }, (_, i) => `CPU${i}.TRK`);
const weekendOf = (n, fill, random = seeded(7)) => createNetWeekend({ strip, players: people(n), fill, trucks, names: ["Bob", "Sue"], random });
const all = (n) => new Set(people(n).map((p) => p.id));

/** Run a round: `et(driver)` is what each driver's truck makes of it. */
function run(weekend, present, et, random) {
  const { weekend: armed, start } = armRound(weekend, { present, random });
  if (!start) return { weekend: armed, start };
  const passes = new Map(armed.heat.seats.map((driver, k) => [k + 1, { et: et(driver), code: null, lane: 0, pace: 9 }]));
  return { armed, start, weekend: takeRound(armed, passes, { present, random }) };
}

test("eight people: seven passes in three rounds, all of a round at once", () => {
  const random = seeded(3), present = all(8);
  let { weekend, start } = run(weekendOf(8, 0), present, (i) => 8 + i / 10, random);
  assert.deepEqual(start.racers, people(8).map((p) => p.id), "everybody qualifies at once");
  assert.deepEqual(start.computers, []);
  assert.deepEqual(weekend.event.drivers.map((d) => d.seed), [1, 2, 3, 4, 5, 6, 7, 8]);
  const sizes = [];
  while (weekend.event.phase !== "done") {
    const r = run(weekend, present, (i) => 8 + i / 10, random);
    sizes.push(r.armed.heat.pairs.length);
    weekend = r.weekend;
  }
  assert.deepEqual(sizes, [4, 2, 1]);
  assert.equal(weekend.event.winner, 0);
});

test("computer trucks fill the field, each driven by its rival's machine, and two of them are simulated", () => {
  const random = seeded(5), present = all(3);
  const first = weekendOf(3, 16);
  assert.equal(first.event.drivers.length, 16);
  assert.deepEqual(first.members.slice(0, 4), [11, 12, 13, null]);
  let { weekend } = run(first, present, () => 9.5, random);
  let rounds = 0;
  for (; weekend.event.phase !== "done"; rounds++) {
    assert.ok(rounds < 20);
    const { armed, start, weekend: next } = run(weekend, present, (i) => 8 + i / 10, random);
    for (const c of start.computers) assert.ok(start.racers.includes(c.owner), "driven by a racer");
    for (const p of armed.heat.pairs) {
      const { drivers, lanes } = armed.event.bracket[armed.event.round][p];
      assert.ok(drivers.some((i) => armed.members[i] !== null), "a pass has a person in it");
      assert.deepEqual([...lanes].sort(), [0, 1]);
    }
    assert.ok(JSON.stringify({ type: "settings", id: 99999, weekend: armed }).length < 8192, "a settings frame the server takes");
    weekend = next;
  }
  assert.ok(weekend.event.winner !== null);
});

test("each machine shows its own pass; one who is out watches; the pace truck is nobody else's", () => {
  const random = seeded(5), present = all(2);
  const { armed, weekend } = run(weekendOf(2, 4), present, (i) => 9 + i / 10, random);
  const view = roundEntrants(armed, { self: 12, lane: 1 });
  assert.deepEqual(view.entrants.map((e) => [e.name, e.slot, e.vehicle, e.remote]), [["Player 2", 1, 2, false], ["Pace", 0, 0, false]]);
  assert.equal(roundEntrants(armed, { self: 99 }), null);

  assert.equal(weekend.event.phase, "bracket");
  const next = armRound(weekend, { present, lanes: new Map([[11, 1], [12, 1]]), random }).weekend;
  const pair = next.heat.pairs.find((p) => next.event.bracket[0][p].drivers.includes(0));
  const mine = roundEntrants(next, { self: 11 });
  assert.equal(mine.racing, true);
  assert.equal(mine.entrants[0].player, true);
  const watched = roundEntrants(next, { self: 99, watch: pair });
  assert.equal(watched.racing, false);
  assert.ok(watched.entrants.every((e) => e.remote && !e.player));
  assert.deepEqual(watched.entrants.map((e) => e.vehicle).sort(), mine.entrants.map((e) => e.vehicle).sort());
});

test("the better seed picks the lane; qualifying lets everybody", () => {
  const present = all(2), first = weekendOf(2, 0);
  assert.ok(picksLane(first, 11) && picksLane(first, 12));
  const { weekend } = run(first, present, (i) => 9 - i, seeded(2));
  assert.deepEqual([picksLane(weekend, 11), picksLane(weekend, 12)], [false, true], "Player 2 was quicker");
  const { weekend: armed } = armRound(weekend, { present, lanes: new Map([[12, 1]]), random: seeded(2) });
  const entry = armed.event.bracket[0][0];
  assert.equal(entry.lanes[entry.drivers.indexOf(driverOf(armed, 12))], 1);
});

test("who leaves is out: before a round, during one, and a computer rival goes on", () => {
  const random = seeded(4);
  let { weekend } = run(weekendOf(4, 0), all(4), (i) => 9 + i / 10, random);
  // 1 v 4 and 2 v 3. Player 4 leaves in the lobby: Player 1 goes on without a pass.
  const three = new Set([11, 12, 13]);
  const { weekend: armed, start } = armRound(weekend, { present: three, random });
  assert.deepEqual([...start.racers].sort(), [12, 13]);
  assert.equal(armed.event.bracket[0].find((e) => e.drivers.includes(0)).how, "forfeit");
  // Player 3 leaves in the race: only Player 2's pass comes in.
  weekend = takeRound(armed, new Map([[armed.heat.seats.indexOf(1) + 1, { et: 9.1, code: null, lane: 0 }]]), { present: new Set([11, 12]), random });
  assert.deepEqual([...weekend.event.bracket[1][0].drivers].sort(), [0, 1]);
  // Both finalists leave: it still ends.
  assert.equal(armRound(weekend, { present: new Set(), random }).weekend.event.phase, "done");

  const solo = run(weekendOf(1, 2), all(1), () => 9, random).weekend;
  const last = armRound(solo, { present: all(1), random }).weekend;
  const over = takeRound(last, new Map(), { present: all(1), random });
  assert.equal(over.event.phase, "done");
  assert.equal(over.members[over.event.winner], null, "the computer truck wins, though its machine left the race");
});

test("a dead heat runs that pairing again, not the round's others", () => {
  const random = seeded(4), present = all(4);
  const { weekend } = run(weekendOf(4, 0), present, (i) => 9 + i / 10, random);
  const next = run(weekend, present, (i) => (i === 1 || i === 2 ? 9 : 8 + i), random).weekend;
  assert.equal(next.event.round, 0);
  assert.deepEqual(nextRacers(next).sort(), [1, 2]);
  assert.equal(openPairings(next).length, 1);
});

function fakeServer(you, features = ["dragWeekend/1"]) {
  const events = createEmitter(), sent = [], requests = [];
  return {
    info: { you: { id: you }, features }, on: events.on, emit: (type, m = {}) => events.emit(type, { type, ...m }),
    send: (type, fields = {}) => sent.push({ type, ...fields }), request: async (type, fields = {}) => { requests.push({ type, ...fields }); return {}; },
    sendState() {}, clock: () => 0, ping: async () => 1, sent, requests,
  };
}
const member = (p) => ({ id: p.id, name: p.name, truck: p.truck, skill: 1, location: 5, ready: false, team: 0, lane: -1, latency: null, content: null });

test("the session: a round's passes gathered, the race over when all are in, and the owner told", async () => {
  const random = seeded(9), present = all(3);
  const base = run(weekendOf(3, 4), present, (i) => 9 + i / 10, random).weekend;
  const { weekend, start } = armRound(base, { present, random });
  const server = fakeServer(11);
  const room = { code: "ABC234", name: "R", owner: 11, maxPlayers: 8, state: "lobby", members: people(3).map(member), settings: { track: { sit: "DRAG.SIT", name: "The Strip", crc: 1 }, laps: 1, weather: 0, mode: "", computers: 0, weekend }, race: null };
  const s = createRoomSession({ server, room, me: { name: "Player 1", truck: "P0.TRK" }, trackCrc: async () => 1 });
  assert.equal(s.state().canWeekend, true);
  assert.ok(weekendRunning(s.state().weekend));
  const seen = [];
  s.on("start", (e) => seen.push(["start", !!e.weekend]));
  s.on("roundOver", (e) => seen.push(["over", e.id, e.passes.size]));
  const seats = [...start.racers.map((id) => ({ member: id, computer: false })), ...start.computers.map((c) => ({ member: null, computer: true, ...c }))];
  server.emit("starting", { race: { id: 1, sit: "DRAG.SIT", track: room.settings.track, laps: 1, weather: 0, mode: "", entrants: seats.map((e, i) => ({ vehicle: i + 1, name: "x", truck: "x", ...e })) } });
  const link = s.raceLink();
  const mine = start.racers.indexOf(11) + 1;
  link.passes([{ vehicle: mine, et: 8.5, code: null, lane: 0, pace: null }]);
  assert.deepEqual(server.sent.at(-1), { type: "race", e: { kind: "pass", vehicle: mine, et: 8.5, lane: 0 } });
  link.finish();
  assert.ok(!server.sent.some((m) => m.type === "result"), "the others are still on the strip");
  for (let v = 1; v <= seats.length; v++) if (v !== mine) server.emit("race", { from: 12, e: v === seats.length ? { kind: "gone", vehicle: v } : { kind: "pass", vehicle: v, et: 9, code: undefined } });
  assert.equal(server.sent.filter((m) => m.type === "result").length, 1);
  server.emit("results", { results: {} });
  assert.deepEqual(seen, [["start", true], ["over", weekend.heat.id, seats.length - 1]]);
  assert.equal(s.state().racing, false);
});

test("a pass keeps its own tree: no GO goes out or in, the lane's progress does, the pace truck stays here", () => {
  const net = createNetRace({ entrants: [{ vehicle: 2, owned: true }, { vehicle: 0, owned: false }], rateHz: 20, pass: true });
  assert.equal(net.receive({ kind: "go" }), false);
  const out = net.collect({ race: { started: true, clock: 0, trucks: [] }, net: [{ truck: 0 }, { truck: 1 }], netProgress: [{ truck: 0, segments: 2, total: 0 }, { truck: 1, segments: 2, total: 0 }] }, 1000);
  assert.deepEqual(out.map((e) => [e.kind, e.vehicle]), [["state", 2], ["progress", 2]]);
});

test("why a weekend cannot begin", () => {
  const st = { game: { track: { sit: "X" } }, players: [{ local: true }], weekend: { fill: 0 }, canStart: true };
  assert.match(startProblem(st, { drag: false }).text, /drag strip/);
  assert.match(startProblem(st, { drag: true }).text, /two trucks/);
  assert.equal(startProblem({ ...st, weekend: { fill: 8 } }, { drag: true }), null);
});
