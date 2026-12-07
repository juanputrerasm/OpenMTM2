/*
  CP4's note 7 (reply_to_kmaster_online_rooms_7.md, mixed races 2-5): the checkpoint in 0x0b is the one just crossed,
  the results barrier always sends ours and a last copy, the host's 0x0e 9 cancels the race, and 0x11 9 goes at the
  race release.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createLoopbackNetwork } from "./helpers/loopback-transport.mjs";
import { createLegacySession, LOCATION } from "../src/net/legacy-session.js";
import { decodePacket, PROFILES, EXIT_CANCELLED, BARRIER } from "../src/net/vendor/mtmnet/mtm2-packets.js";
import { createNetRace } from "../src/net/net-race.js";

function room(names, profile = PROFILES.cp4) {
  const network = createLoopbackNetwork();
  const transports = names.map((name) => network.join(name));
  const sessions = transports.map((transport, i) => createLegacySession({
    transport, me: { name: names[i], truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, profile,
  }));
  network.flush();
  return { network, transports, sessions, flush: () => network.flush() };
}
/** Every packet a transport sends, decoded in `profile`. */
function tap(transport, profile = PROFILES.cp4) {
  const sent = [];
  const send = transport.send.bind(transport);
  transport.send = (to, bytes, opts) => { sent.push(decodePacket(bytes, profile)); return send(to, bytes, opts); };
  return sent;
}
function started(names, profile) {
  const r = room(names, profile);
  const [host, ...rest] = r.sessions;
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  for (const s of rest) s.setReady(true);
  r.flush();
  host.start();
  r.flush();
  return r;
}

test("1a: 0x0b carries the checkpoint just crossed, and a received one is read so", () => {
  const { transports, sessions, flush } = started(["Host", "Ann"]);
  const [host, ann] = sessions;
  const sent = tap(transports[0]);
  const heard = [];
  ann.raceLink().on("event", (e) => { if (e.kind === "split") heard.push(e); });
  const vehicle = host.raceLink().entrants.find((e) => e.dpid === host.state().self).vehicle;
  // The finish line of a six-checkpoint lap: crossed 5, the truck now heads for 0.
  host.raceLink().outgoing({ kind: "split", vehicle, next: 0, crossed: 5, split: 32.9 });
  flush();
  const split = sent.find((p) => p.kind === "split");
  assert.equal(split.next, 5, "the packet's checkpoint field is the one crossed");
  assert.equal(split.truck, vehicle - 1);
  assert.deepEqual(heard.map((e) => [e.vehicle, e.crossed, e.next]), [[vehicle, 5, undefined]]);
});

test("1a: net-race sends the index it had before the pass and hands a received crossed index on", () => {
  const nr = createNetRace({ entrants: [{ vehicle: 1, owned: true }, { vehicle: 2, owned: false }], rateHz: 4 });
  const reply = (checkpoint, laps, clock) => ({ race: { started: true, clock, trucks: [{ checkpoint, laps }, { checkpoint: 0, laps: 0 }] } });
  nr.collect(reply(5, 0, 10), 0, () => 0);
  const out = nr.collect(reply(0, 1, 42), 1000, () => 0).filter((e) => e.kind === "split");
  assert.deepEqual(out.map((e) => [e.next, e.crossed, e.split]), [[0, 5, 42]]);
  nr.receive({ kind: "split", vehicle: 2, crossed: 3, split: 7 });
  assert.deepEqual(nr.commands(), [{ name: "split", value: { truck: 1, next: undefined, crossed: 3, split: 7 } }]);
});

test("1b: ours goes even when every result came first, and a last copy closes the wait", async () => {
  const { transports, sessions, flush } = started(["Host", "Ann"]);
  const [host, ann] = sessions;
  const sentByHost = tap(transports[0]);
  // Ann finished first: her 0x18 is at the host before the host's wait begins.
  const annWait = ann.raceLink().exchangeResults({ laps: 3, total: 190, best: 61 });
  flush();
  const atHost = await host.raceLink().exchangeResults({ laps: 3, total: 181.5, best: 58.25 });
  flush();
  assert.equal(sentByHost.filter((p) => p.kind === "result" && p.code === BARRIER.RESULTS).length, 1, "one copy, the last");
  const annVehicle = host.raceLink().entrants.find((e) => e.dpid === ann.state().self).vehicle;
  assert.equal(atHost.get(annVehicle).total, 190);
  const atAnn = await annWait;
  const hostVehicle = ann.raceLink().entrants.find((e) => e.dpid === host.state().self).vehicle;
  assert.equal(atAnn.get(hostVehicle).total, 181.5);
});

test("1c: the CP4 host's 0x0e 9 during the race: the results wait ends at once and sends nothing", async () => {
  const { transports, sessions, flush } = started(["Host", "Ann"]);
  const [host, ann] = sessions;
  const ended = [];
  ann.raceLink().on("hostEnded", (e) => ended.push(e.code));
  host.raceLink().finish(EXIT_CANCELLED);
  flush();
  assert.deepEqual(ended, [EXIT_CANCELLED]);
  const sentByAnn = tap(transports[1]);
  const got = await ann.raceLink().exchangeResults({ laps: 1, total: 60, best: 60 });
  assert.equal(got.cancelled, true);
  assert.equal(sentByAnn.filter((p) => p.kind === "result").length, 0);
});

test("1d: everyone hears 0x11 9 at the race release", async () => {
  const { transports, sessions, flush } = started(["Host", "Ann"], PROFILES.retail);
  const [host, ann] = sessions;
  const sent = tap(transports[1], PROFILES.retail);
  const a = ann.raceLink().sync();
  const b = host.raceLink().sync();
  flush();
  await Promise.all([a, b]);
  flush();
  assert.ok(sent.some((p) => p.kind === "location" && p.location === LOCATION.RACING));
  const annAtHost = host.state().players.find((p) => p.dpid === ann.state().self);
  assert.equal(annAtHost.location, LOCATION.RACING);
});
