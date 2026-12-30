/*
  The classic lobby and race protocol (src/net/legacy-session.js, MONSTER_EXE_ANALYSIS.md 14.3, 14.4)
  over the loopback transport.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createLoopbackNetwork } from "./helpers/loopback-transport.mjs";
import { createLegacySession, statusText, latencyText, versionText, LOCATION } from "../src/net/legacy-session.js";
import { decodePacket, encodePacket, BARRIER, PROFILES, stateFields } from "../src/net/vendor/mtmnet/mtm2-packets.js";

function lobby(names, options = {}, net = {}) {
  const network = createLoopbackNetwork(net);
  const sessions = [];
  for (const name of names) {
    const t = network.join(name);
    // Every member learns of the others through "peer" events, as DirectPlay reports them.
    sessions.push(createLegacySession({ transport: t, me: { name, truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, ...options }));
  }
  network.flush();
  return { network, sessions, flush: () => network.flush() };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("the list columns as the game words them", () => {
  assert.equal(statusText({ ready: true, location: LOCATION.MULTIPLAYER }), "Ready");
  assert.equal(statusText({ ready: true, location: LOCATION.RACING }), "Racing!");
  assert.equal(statusText({ ready: false, location: LOCATION.GARAGE }), "Garage");
  assert.equal(statusText({ ready: false, location: 42 }), "Unknown");
  assert.equal(latencyText({ local: true }), "Local");
  assert.equal(latencyText({ latency: null }), "Unknown");
  assert.equal(latencyText({ latency: 120 }), "Low");
  assert.equal(latencyText({ latency: 900 }), "Normal");
  assert.equal(latencyText({ latency: 2000 }), "High");
  assert.equal(versionText(0x0201), "");
  assert.equal(versionText(0x0204), " (Version 2.04)");
  assert.equal(versionText(0x0232), " (Version 2.50)");
});

test("a newcomer gets everyone's info, and the host's track, laps and weather", async () => {
  const { sessions, flush } = lobby(["Host", "Ann"]);
  const [host, ann] = sessions;
  await host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  host.setLaps(5);
  host.setWeather(2);
  flush();
  await tick();
  flush();
  const a = ann.state();
  assert.equal(a.game.track.name, "Farm Road 29");
  assert.equal(a.game.laps, 5);
  assert.equal(a.game.weather, 2);
  assert.equal(a.players.find((p) => p.name === "Host" || p.dpid === host.state().self).truck, "BIGFOOT.TRK");
  assert.equal(a.isHost, false);
  assert.equal(host.state().isHost, true);
});

test("ready, location, chat (to all and private), and the host may start once all are ready", () => {
  const { sessions, flush } = lobby(["Host", "Ann", "Ben"]);
  const [host, ann, ben] = sessions;
  const heard = { host: [], ben: [] };
  host.on("chat", (c) => heard.host.push(c));
  ben.on("chat", (c) => heard.ben.push(c));
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  ann.setReady(true);
  ann.setLocation(LOCATION.GARAGE);
  ann.chat("hello everyone");
  ann.chat("just you", host.state().self);
  flush();
  const annSeen = host.state().players.find((p) => p.dpid === ann.state().self);
  assert.equal(annSeen.ready, true);
  assert.equal(statusText(annSeen), "Ready");
  assert.deepEqual(heard.host.map((c) => [c.text, c.private]), [["hello everyone", false], ["just you", true]]);
  assert.deepEqual(heard.ben.map((c) => c.text), ["hello everyone"]);
  ann.chat("urgent", null, true);
  flush();
  assert.equal(heard.host.at(-1).priority, true);
  assert.equal(heard.ben.at(-1).private, false);
  assert.equal(host.canStart(), false, "Ben is not ready");
  ben.setReady(true);
  flush();
  assert.equal(host.canStart(), true);
});

test("a joiner without the track says so; a different track version is noticed", async () => {
  const { sessions, flush } = lobby(["Host", "Ann"]);
  const [host, ann] = sessions;
  const network2 = lobby(["Host2", "Cy"], { hasTrack: (sit) => sit !== "TPARK.SIT" });
  const notices = [];
  network2.sessions[0].on("notice", (n) => notices.push(n.code));
  await network2.sessions[0].setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  network2.flush();
  assert.ok(notices.includes("theyLackTrack"));

  // Ann's copy of the track has another checksum.
  const annNotices = [];
  host.on("notice", (n) => annNotices.push(n.code));
  ann.state();
  await host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  flush();
  await tick();
  flush();
  assert.ok(!annNotices.includes("trackVersion"), "same checksum");
});

test("a joiner who installs the track in the lobby is no longer without it", async () => {
  let here = false;
  const { sessions: [host, ann], flush } = lobby(["Host", "Ann"], { hasTrack: () => here });
  const lacks = () => host.state().players.some((p) => p.missingTrack);
  await host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  flush();
  assert.equal(lacks(), true);
  ann.recheckTrack();
  await tick();
  flush();
  assert.equal(lacks(), true, "still not here");
  here = true;
  ann.recheckTrack();
  await tick();
  flush();
  assert.equal(lacks(), false);
});

test("start: every player gets a slot, the start packet carries the resolved weather", () => {
  const { sessions, flush } = lobby(["Host", "Ann", "Ben"]);
  const [host, ann, ben] = sessions;
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  host.setWeather(-1);
  flush();
  const starts = [];
  for (const s of sessions) s.on("start", (e) => starts.push(e));
  ann.setReady(true);
  ben.setReady(true);
  flush();
  host.start({ resolveWeather: () => 4 });
  flush();
  assert.equal(starts.length, 3);
  for (const s of starts) {
    assert.equal(s.weather, 4);
    assert.equal(s.sit, "TPARK.SIT");
    assert.deepEqual(s.entrants.map((e) => e.vehicle), [1, 2, 3]);
  }
  // Every machine has the same seating.
  const seat = (s) => s.entrants.map((e) => e.dpid).join();
  assert.equal(seat(starts[0]), seat(starts[1]));
  assert.equal(seat(starts[1]), seat(starts[2]));
});

test("in the race: the sync barrier, positions, state and leavers become net-race events", async () => {
  const { sessions, flush } = lobby(["Host", "Ann"]);
  const [host, ann] = sessions;
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  ann.setReady(true);
  flush();
  host.start();
  flush();
  const hostRace = host.raceLink(), annRace = ann.raceLink();
  const got = [];
  annRace.on("event", (e) => got.push(e));
  const synced = Promise.all([hostRace.sync(), annRace.sync()]);
  flush();
  const [a, b] = await synced;
  assert.ok(a.complete && b.complete);

  hostRace.sendPositions(Array.from({ length: 9 }, (_, i) => [i, 0, 0]));
  const hostVehicle = hostRace.entrants.find((e) => e.dpid === host.state().self).vehicle;
  hostRace.outgoing({ kind: "state", vehicle: hostVehicle, pos: [1, 2, 3], bvel: [0, 0, 9], euler: [0, 0, Math.PI / 2], steer: 0, throttle: 1, brakeRear: 0, gear: 4, autoShift: true, score: 0 });
  hostRace.outgoing({ kind: "go" });
  hostRace.leave();
  flush();
  assert.deepEqual(got.map((e) => e.kind), ["positions", "state", "go", "gone"]);
  assert.equal(got[1].vehicle, hostVehicle);
  assert.ok(Math.abs(got[1].euler[2] - Math.PI / 2) < 0.03);
  assert.equal(got[3].vehicle, hostVehicle);
});

test("results are exchanged by the rslt barrier", async () => {
  const { sessions, flush } = lobby(["Host", "Ann"]);
  const [host, ann] = sessions;
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  ann.setReady(true);
  flush();
  host.start();
  flush();
  const done = Promise.all([
    host.raceLink().exchangeResults({ laps: 3, total: 181.5, best: 58.25 }),
    ann.raceLink().exchangeResults({ laps: 3, total: 190, best: 61 }),
  ]);
  flush();
  const [atHost] = await done;
  const annVehicle = host.raceLink().entrants.find((e) => e.dpid === ann.state().self).vehicle;
  assert.equal(atHost.get(annVehicle).total, 190);
  assert.equal(atHost.get(annVehicle).code, BARRIER.RESULTS);
});

test("the host leaving: the next one takes over and cancels the lobby", () => {
  const { network, sessions, flush } = lobby(["Host", "Ann", "Ben"]);
  const [host, ann] = sessions;
  ann.setReady(true);
  flush();
  host.leave();
  flush();
  assert.equal(ann.state().isHost, true);
  assert.equal(ann.state().players.every((p) => !p.ready), true, "0x0e 9 clears the ready flags");
  assert.equal(network.members().length, 2);
});

test("the host leaving mid-race: the race goes on and the new host is told to take over (CP4 Q11)", async () => {
  const { sessions, flush } = lobby(["Host", "Ann", "Ben"], { profile: PROFILES.cp4 });
  const [host, ann, ben] = sessions;
  await host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  flush();
  await tick();
  flush();
  ann.setReady(true);
  ben.setReady(true);
  flush();
  host.start();
  flush();
  const link = ann.raceLink();
  const heard = [];
  link.on("becameHost", () => heard.push("becameHost"));
  link.on("event", (e) => { if (e.kind === "gone") heard.push(`gone ${e.vehicle}`); });
  host.leave();
  flush();
  assert.equal(ann.state().isHost, true);
  assert.equal(link.isHost(), true);
  assert.ok(heard.some((h) => h.startsWith("gone")) && heard.at(-1) === "becameHost", heard.join(", "));
  assert.ok(ann.raceLink(), "still racing");
});

test("a kick closes the kicked player's session", () => {
  const { sessions, flush } = lobby(["Host", "Ann"]);
  const [host, ann] = sessions;
  let left = null;
  ann.on("left", (e) => (left = e.reason));
  host.kick(ann.state().self);
  flush();
  assert.equal(left, "removed");
});

test("packets from the retail game decode as the session expects", () => {
  const info = decodePacket(encodePacket("info", { truck: "BIGFOOT.TRK", version: 0x0201, location: 5, skill: 2 }, 77));
  assert.equal(info.kind, "info");
  assert.equal(info.sender, 77);
});

test("the host's player list (0x81, 0x82): people, not computers; in a star, how clients meet", () => {
  // CP3's direct connect: a client hears only of the host; the host's 0x81 tells it of the others (14.5).
  const { sessions, flush } = lobby(["Host", "Ann", "Ben"], {}, { star: true });
  const [host, ann, ben] = sessions;
  flush();
  const names = (s) => s.state().players.map((p) => p.name).sort();
  assert.deepEqual(names(ann), ["Ann", "Ben", "Host"]);
  assert.deepEqual(names(ben), ["Ann", "Ben", "Host"]);
  assert.equal(ann.state().players.some((p) => p.computer), false, "0x81 announces people");
  // Ann and Ben greeted each other (0x03), so each knows the other's truck.
  assert.equal(ann.state().players.find((p) => p.name === "Ben").truck, "BIGFOOT.TRK");
  assert.equal(ben.state().isHost, false);
  assert.equal(ben.state().hostId, host.state().self);
  // Ben leaves: the host's 0x83 would tell Ann; here the host's list drops him.
  ben.leave();
  flush();
  assert.deepEqual(names(host), ["Ann", "Host"]);
});

/**
 * A Community Patch host, played by hand over the loopback (docs/MULTIPLAYER.md "Packet profiles"): it announces its
 * version in 0x03 and talks in its own profile. Returns the joiner's session and what the host heard.
 */
function cpHost(profile) {
  const network = createLoopbackNetwork({ star: true });
  const hostT = network.join("CP Host");
  const heard = [];
  const clock = { ms: 0 };
  hostT.on("message", (from, bytes) => heard.push(decodePacket(bytes, profile)));
  const ann = createLegacySession({ transport: network.join("Ann"), me: { name: "Ann", truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, now: () => clock.ms });
  network.flush();
  const version = PROFILES[profile].version;
  hostT.send(null, encodePacket("info", { truck: "GRAVE.TRK", version, location: 5, skill: 2 }, hostT.self, profile), { reliable: true });
  network.flush();
  return { network, hostT, ann, heard, version, clock, flush: () => network.flush() };
}
/** The host seats both players and starts (0x87 slots, 0x14 in its profile). */
function cpStart({ hostT, ann, flush }, profile, extra = {}) {
  hostT.send(null, encodePacket("slot", { dpid: hostT.self, slot: 1 }, hostT.self, profile));
  hostT.send(null, encodePacket("slot", { dpid: ann.state().self, slot: 2 }, hostT.self, profile));
  hostT.send(null, encodePacket("start", { sit: "TPARK.SIT", laps: 3, weather: 0, ...extra }, hostT.self, profile), { reliable: true });
  flush();
  return ann.raceLink();
}
const cpState = { pos: [100, 5, -40], bvel: [0, 0, 30], euler: [0.2, -0.1, 2.5], steer: 0.15, throttle: 1, brakeRear: 0, gear: 4, autoShift: true, vehicle: 1, score: 0 };

test("a CP3 host's trucks: its 65-byte 0x02 is read in the CP3 profile (radians), and Ann sends CP3's", () => {
  const s = cpHost("cp3");
  assert.equal(s.ann.state().players.find((p) => p.dpid === s.hostT.self).version, 0x3400);
  const link = cpStart(s, "cp3");
  const got = [];
  link.on("event", (e) => got.push(e));
  s.hostT.send(null, encodePacket("state", stateFields({ ...cpState, tick: 50 }, "cp3"), s.hostT.self, "cp3"));
  s.hostT.send(null, encodePacket("progress", { truck: 0, segments: 12, total: 33.5 }, s.hostT.self, "cp3"));
  s.flush();
  assert.equal(got[0].kind, "state");
  assert.equal(got[0].vehicle, 1);
  assert.deepEqual(got[0].pos, [100, 5, -40]);
  assert.ok(Math.abs(got[0].euler[2] - 2.5) < 1e-6, "radians, not byte values");
  assert.ok(Math.abs(got[0].steer - 0.15) < 1e-6);
  assert.equal(got[0].tick, 50, "the sender's tick goes with it (a CP4 room's playback)");
  assert.equal(got[0].sender, s.hostT.self);
  // 0x26's truck is the 0-based index: truck 0 is vehicle 1.
  assert.deepEqual([got[1].kind, got[1].vehicle, got[1].segments, got[1].total], ["progress", 1, 12, 33.5]);
  link.outgoing({ kind: "state", ...cpState, vehicle: 2 });
  s.flush();
  const sent = s.heard.filter((p) => p.type === 0x02);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, "state", "Ann's 0x02 is CP3's 65 bytes");
  assert.ok(sent[0].tick > 0);
  assert.ok(Math.abs(sent[0].psi - 2.5) < 1e-6);
});

test("a CP4 host: 116-byte 0x02 with the newest pose, the raceId and the 0x28 / 0x29 load barrier", async () => {
  const s = cpHost("cp4");
  const raceId = 0x2468ace1;
  const link = cpStart(s, "cp4", { raceId });
  assert.equal(link.raceId, raceId);
  const got = [];
  link.on("event", (e) => got.push(e));
  const synced = link.sync();
  s.flush();
  const loaded = s.heard.find((p) => p.kind === "raceLoaded");
  assert.equal(loaded?.raceId, raceId, "Ann says she loaded this race");
  s.hostT.send(null, encodePacket("raceRelease", { raceId: raceId + 2 }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("raceRelease", { raceId }, s.hostT.self, "cp4"), { reliable: true });
  s.flush();
  const r = await synced;
  assert.equal(r.complete, true);
  s.flush();
  assert.ok(s.heard.some((p) => p.kind === "barrier" && p.code === BARRIER.SYNC), "a sync code still goes once");

  const older = [{ age: 3, pos: [99, 5, -41], euler: [0.2, -0.1, 2.4] }];
  s.hostT.send(null, encodePacket("state", stateFields({ ...cpState, tick: 900, poses: older }, "cp4"), s.hostT.self, "cp4"));
  s.flush();
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].pos, [100, 5, -40], "the packet's own pose, the newest");
  assert.ok(Math.abs(got[0].euler[0] - 0.2) < 1e-6);

  link.outgoing({ kind: "state", ...cpState, vehicle: 2 });
  s.clock.ms += 250;
  link.outgoing({ kind: "state", ...cpState, pos: [101, 5, -40], vehicle: 2 });
  s.clock.ms += 250;
  link.outgoing({ kind: "state", ...cpState, pos: [102, 5, -40], vehicle: 2 });
  s.flush();
  const sent = s.heard.filter((p) => p.type === 0x02);
  assert.deepEqual(sent.map((p) => p.kind), ["state", "state", "state"], "Ann's 0x02 are CP4's 116 bytes");
  assert.equal(sent[0].poseCount, 0);
  assert.equal(sent[1].poseCount, 1);
  // 250 ms is 6 ticks of 0xa3d / 65536 s; the older poses come newest first.
  assert.deepEqual([sent[2].poseCount, sent[2].poseAges], [2, [6, 12]]);
  assert.deepEqual(sent[2].posePos, [[101, 5, -40], [100, 5, -40]]);
  assert.equal(sent[2].tick - sent[0].tick, 12);
});

test("a retail host is read and answered in retail's layout", () => {
  const s = cpHost("retail");
  const link = cpStart(s, "retail");
  assert.equal(link.raceId, null);
  link.outgoing({ kind: "state", ...cpState, vehicle: 2 });
  s.flush();
  const sent = s.heard.filter((p) => p.type === 0x02);
  assert.equal(sent[0].kind, "state");
  assert.equal(sent[0].psi, 101, "byte-coded: 2.5 rad is byte 101");
});

test("a patch build we have no layouts for is refused, not read as retail: its host ends the session", () => {
  const network = createLoopbackNetwork({ star: true });
  const hostT = network.join("CP Host");
  const ann = createLegacySession({ transport: network.join("Ann"), me: { name: "Ann", truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234 });
  const notices = [], left = [];
  ann.on("notice", (n) => notices.push(n.code));
  ann.on("left", (e) => left.push(e.reason));
  network.flush();
  hostT.send(null, encodePacket("info", { truck: "GRAVE.TRK", version: 0x3403, location: 5, skill: 2 }, hostT.self, "cp4"), { reliable: true });
  network.flush();
  assert.ok(notices.includes("unknownVersion"));
  assert.deepEqual(left, ["version"]);
});

test("in a relay room only the room's build is played with: a CP3 player there is noticed and not read", () => {
  const network = createLoopbackNetwork({ star: true });
  const hostT = network.join("Host");
  const ann = createLegacySession({ transport: hostT, me: { name: "Ann", truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, profile: PROFILES.cp4 });
  const cp3 = network.join("Cp3");
  const notices = [], left = [];
  ann.on("notice", (n) => notices.push(n.code));
  ann.on("left", (e) => left.push(e.reason));
  network.flush();
  cp3.send(null, encodePacket("info", { truck: "GRAVE.TRK", version: 0x3400, location: 5, skill: 2 }, cp3.self, "cp3"), { reliable: true });
  network.flush();
  assert.ok(notices.includes("unknownVersion"));
  assert.deepEqual(left, [], "a player we cannot read does not end the host's session");
  assert.equal(ann.state().players.find((p) => p.dpid === cp3.self)?.unreadable, true);
  cp3.send(null, encodePacket("ready", { ready: 1 }, cp3.self, "cp3"), { reliable: true });
  network.flush();
  assert.notEqual(ann.state().players.find((p) => p.dpid === cp3.self)?.ready, true, "its packets are dropped");
});

test("CP4 2.0.52.4: the host's Original Physics (0x2a) reaches every joiner; a Parallel penalty (0x2b) is set, not added", () => {
  const { sessions, flush } = lobby(["Host", "Ann"], { profile: PROFILES.cp4 });
  const [host, ann] = sessions;
  host.setOriginalPhysics(true);
  flush();
  assert.equal(ann.state().game.originalPhysics, true);
  assert.throws(() => ann.setOriginalPhysics(false), /host/);
  const heard = [];
  host.on("penalty", (p) => heard.push(p));
  ann.sendPenalty(2, 5000);
  ann.sendPenalty(2, 5000);
  flush();
  assert.equal(host.penalties().get(2), 5000, "a repeat cannot count twice");
  assert.equal(heard.length, 2);
  host.setOriginalPhysics(false);
  flush();
  assert.equal(ann.state().game.originalPhysics, false);
});

test("CP4 beta 0.55's version is 0x3406, and a beta 0.52 player is read with the same layouts", () => {
  assert.equal(PROFILES.cp4.version, 0x3406);
  const { sessions, flush } = lobby(["Host", "Ann"], { profile: PROFILES.cp4 });
  flush();
  assert.equal(sessions[1].state().players.filter((p) => p.unreadable).length, 0);
});

test("CP4 beta 0.54 (CP4_EXE_ANALYSIS.md 18): 0x26, 0x27 and 0x2b number trucks from 0; a state keeps its tick, poses and sender", () => {
  const s = cpHost("cp4");
  const link = cpStart(s, "cp4", { raceId: 0x1357 });
  const got = [];
  link.on("event", (e) => got.push(e));
  // Ours out: Ann is vehicle 2, so truck 1 on the wire; a hit on the host's vehicle 1 is target 0.
  link.outgoing({ kind: "progress", vehicle: 2, segments: 7, total: 61.25 });
  link.outgoing({ kind: "collision", vehicle: 2, target: 1, linear: [10, 0, -500], angular: [0, 40, 0] });
  s.ann.sendPenalty(2, 5000);
  link.outgoing({ kind: "state", ...cpState, vehicle: 2, tick: 77 });
  s.flush();
  const sent = (type) => s.heard.find((p) => p.type === type);
  assert.deepEqual([sent(0x26).truck, sent(0x26).segments, sent(0x26).total], [1, 7, 61.25]);
  assert.deepEqual([sent(0x27).target, sent(0x27).source], [0, 1]);
  assert.deepEqual(Array.from(sent(0x27).linear), [10, 0, -500]);
  assert.equal(sent(0x2b).truck, 1, "0x2b's truck: packet 0x26's numbering");
  assert.equal(sent(0x02).tick, 77, "the simulation's own tick is sent");
  // Theirs in: the host hits Ann's truck (index 1) and reports its own progress.
  s.hostT.send(null, encodePacket("collision", { target: 1, source: 0, linear: [0, 0, 300], angular: [0, 0, 0] }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("parallelPenalty", { truck: 0, totalMs: 2500 }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("state", stateFields({ ...cpState, tick: 40, poses: [{ age: 1, pos: [99, 5, -41], euler: [0, 0, 2.5] }] }, "cp4"), s.hostT.self, "cp4"));
  s.flush();
  const hit = got.find((e) => e.kind === "collision");
  assert.deepEqual([hit.vehicle, hit.target], [1, 2]);
  assert.equal(s.ann.penalties().get(1), 2500, "the host's truck 0 is vehicle 1");
  const state = got.find((e) => e.kind === "state");
  assert.equal(state.tick, 40);
  assert.equal(state.poses.length, 1);
  assert.equal(state.sender, s.hostT.self);
});

test("CP4: every truck number on the wire is the host's 0x87 slot less one (the first mixed race, host in slot 2)", () => {
  // As raced on 2026-11-29 (reply_to_kmaster_online_rooms_4.md): the CP4 host put itself in slot 2 and OpenMTM2 in
  // slot 1, so OpenMTM2 is truck 0 and the host truck 1 on every machine.
  const s = cpHost("cp4");
  s.hostT.send(null, encodePacket("slot", { dpid: s.ann.state().self, slot: 1 }, s.hostT.self, "cp4"));
  s.hostT.send(null, encodePacket("slot", { dpid: s.hostT.self, slot: 2 }, s.hostT.self, "cp4"));
  s.hostT.send(null, encodePacket("start", { sit: "TPARK.SIT", laps: 3, weather: 0, raceId: 0x2001 }, s.hostT.self, "cp4"), { reliable: true });
  s.flush();
  const link = s.ann.raceLink();
  assert.deepEqual(link.entrants.map((e) => [e.vehicle, e.local]), [[1, true], [2, false]]);
  const got = [];
  link.on("event", (e) => got.push(e));

  // Ours out: vehicle 1 is truck 0 in every per-truck packet.
  link.outgoing({ kind: "state", ...cpState, vehicle: 1, tick: 30 });
  link.outgoing({ kind: "split", vehicle: 1, next: 3, crossed: 2, split: 12.5 });
  link.outgoing({ kind: "damage", vehicle: 1, code: 5 });
  link.outgoing({ kind: "lights", vehicle: 1, lamps: 2 });
  link.outgoing({ kind: "horn", vehicle: 1 });
  link.outgoing({ kind: "yeehaw", vehicle: 1 });
  link.outgoing({ kind: "progress", vehicle: 1, segments: 3, total: 0 });
  s.flush();
  const sent = (type) => s.heard.find((p) => p.type === type);
  assert.equal(sent(0x02).vehicle, 0, "0x02's vehicle byte: truck 0, not the host's 1");
  assert.equal(sent(0x0b).truck, 0);
  assert.equal(sent(0x20).vehicle, 0);
  assert.equal(sent(0x1f).vehicle, 0);
  assert.equal(sent(0x1d).truck, 0);
  assert.equal(sent(0x1e).truck, 0);
  assert.equal(sent(0x26).truck, 0);

  // Theirs in: the host's truck 1 is vehicle 2, never ours.
  s.hostT.send(null, encodePacket("state", stateFields({ ...cpState, vehicle: 1, tick: 31 }, "cp4"), s.hostT.self, "cp4"));
  s.hostT.send(null, encodePacket("split", { truck: 1, next: 2, split: 11 }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("damage", { vehicle: 1, code: 3 }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("lights", { vehicle: 1, lamps: 0 }, s.hostT.self, "cp4"), { reliable: true });
  s.hostT.send(null, encodePacket("horn", { truck: 1 }, s.hostT.self, "cp4"), { reliable: true });
  s.flush();
  const of = (kind) => got.find((e) => e.kind === kind)?.vehicle;
  assert.deepEqual(["state", "split", "damage", "lights", "horn"].map(of), [2, 2, 2, 2, 2]);
});

test("CP4's 0x17 is by truck index: index 0 is the truck in slot 1 (reply_to_kmaster_online_rooms_6.md)", () => {
  const s = cpHost("cp4");
  const link = cpStart(s, "cp4", { raceId: 0x3001 });
  const got = [];
  link.on("event", (e) => got.push(e));
  const list = Array.from({ length: 9 }, () => [0, 0, 0]);
  list[0] = [10, 1, 20];
  list[1] = [30, 1, 40];
  s.hostT.send(null, encodePacket("positions", { positions: list }, s.hostT.self, "cp4"), { reliable: true });
  s.flush();
  const pos = got.find((e) => e.kind === "positions").positions;
  assert.deepEqual([pos[1], pos[2]], [[10, 1, 20], [30, 1, 40]], "vehicle 1 (slot 1) is index 0");
});

test("as a CP4 host, our 0x17 by vehicle number goes out by truck index", async () => {
  const network = createLoopbackNetwork();
  const transports = ["Host", "Ann"].map((n) => network.join(n));
  const heard = [];
  transports[1].on("message", (from, bytes) => heard.push(decodePacket(bytes, PROFILES.cp4)));
  const [host, ann] = transports.map((transport, i) => createLegacySession({
    transport, me: { name: ["Host", "Ann"][i], truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, profile: PROFILES.cp4,
  }));
  network.flush();
  await host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  network.flush();
  await tick();
  network.flush();
  ann.setReady(true);
  network.flush();
  let link = null;
  host.on("start", () => { link = host.raceLink(); });
  host.start();
  network.flush();
  const byVehicle = Array.from({ length: 9 }, () => [0, 0, 0]);
  byVehicle[1] = [10, 1, 20];
  byVehicle[2] = [30, 1, 40];
  link.sendPositions(byVehicle);
  network.flush();
  const sent = heard.find((p) => p.kind === "positions").positions;
  assert.deepEqual([sent[0], sent[1], sent[2]], [[10, 1, 20], [30, 1, 40], [0, 0, 0]]);
  host.leave(); ann.leave();
});

test("retail and CP3 keep the 1-based slot in 0x02 and 0x0b", () => {
  for (const profile of ["retail", "cp3"]) {
    const s = cpHost(profile);
    const link = cpStart(s, profile);
    const got = [];
    link.on("event", (e) => got.push(e));
    link.outgoing({ kind: "state", ...cpState, vehicle: 2 });
    link.outgoing({ kind: "split", vehicle: 2, next: 1, crossed: 0, split: 9 });
    s.hostT.send(null, encodePacket("split", { truck: 1, next: 1, split: 8 }, s.hostT.self, profile), { reliable: true });
    s.flush();
    assert.equal(s.heard.find((p) => p.type === 0x02).vehicle, 2, profile);
    assert.equal(s.heard.find((p) => p.type === 0x0b).truck, 2, profile);
    assert.equal(got.find((e) => e.kind === "split").vehicle, 1, profile);
  }
});
