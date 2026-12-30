/*
  An online room (docs/MULTIPLAYER.md; the protocol is OpenMTM2 Server's docs/PROTOCOL.md): the
  lobby and race over a room server. It offers what legacy-session.js offers, so the Multiplayer
  screen, the Races screen and the race share one code path; ids are the server's member ids.
  No DOM: runs in the page and under Node in tests.

  `createRoomSession({ server, room, me, hasTrack, trackCrc, now })`:
    server      room-transport.js, connected
    room        the room as `create` or `join` answered it
    me          { name, truck, skill }
    hasTrack    (sit) -> boolean
    trackCrc    (sit) -> Promise<number>, the track's checksum (the classic game's CRC-32 over its POD)

  Events: "change", "chat", "notice", "start", "left" ({ reason }). Extra over the classic session:
  `state().room` (code, name, locked, maxPlayers), `setComputers(n)`, `start({ computers })`, and team lines
  (`teamChat(text, memberIds)`, where the server says it routes them: `canTeamChat()`).
*/
import { FIRST_PAIR, SKY_COUNT, TIME_NAMES, plainWeather, timeOf, weatherCode } from "../game/weather.js";
import { createEmitter } from "./transport.js";
import { LOCATION } from "./legacy-session.js";
import { WEEKEND_FEATURE } from "./vendor/mtmnet/room-messages.js";
import { MTM2_NET_VERSION } from "./vendor/mtmnet/mtm2-packets.js";

/** The lobby measures its round trip every 5 s; the Latency column changes when it moves by more than this. */
export const ROOM_PING_MS = 5000, LATENCY_STEP_MS = 40;
/** How long the race waits for the server's results before going on without them. */
export const RESULTS_WAIT_MS = 35000;

/** Computer drivers' ids in a race: they are not members, so they get ids no member has. */
const computerId = (vehicle) => 0x7f000000 + vehicle;

export function createRoomSession({ server, room, me, hasTrack = () => true, trackCrc = async () => -1, now = () => Date.now() }) {
  const events = createEmitter();
  const self = server.info.you.id;
  let snapshot = room;
  const members = new Map();
  const local = { truck: me.truck ?? "", skill: me.skill ?? 1, location: LOCATION.MULTIPLAYER, ready: false, team: 0, lane: -1 };
  // A drag weekend's round being run (game/events/net-weekend.js): its vehicles, each one's pass and those that left.
  let round = null;
  // `ownLatency`: this player's last measured round trip to the server, ms.
  let closed = false, race = null, lastPing = 0, sentLatency = null, ownLatency = null;
  /** The track we last reported having (`sit:crc`), so a change is answered once. */
  let checkedTrack = null;

  const changed = () => events.emit("change", state());
  // Notices raised while the session is being made (the room's track checked as we join) have no listener yet: they
  // are held and go out on the next microtask, once the caller has subscribed.
  let early = [];
  const notice = (code, text, extra = {}) => {
    const n = { code, text, ...extra };
    if (early) early.push(n);
    else events.emit("notice", n);
  };
  const isHost = () => snapshot.owner === self;
  const settings = () => snapshot.settings;
  const nameOf = (id) => members.get(id)?.name ?? "A player";
  const profile = (fields) => server.send("profile", fields);

  function adopt(next) {
    snapshot = next;
    members.clear();
    for (const m of next.members) members.set(m.id, m);
    checkTrack();
  }
  /** When the room's track changes: tell the room whether we have it, and which version (its checksum). */
  function checkTrack() {
    const t = settings().track;
    const key = t ? `${t.sit}:${t.crc}` : null;
    if (key === checkedTrack) return;
    checkedTrack = key;
    if (!t) return;
    if (!hasTrack(t.sit)) {
      profile({ content: { sit: t.sit, crc: -1 } });
      notice("noTrack", `You do not have this track: ${t.name || t.sit}.`);
      return;
    }
    trackCrc(t.sit).then((crc) => {
      if (checkedTrack !== key || closed) return;
      profile({ content: { sit: t.sit, crc: crc >>> 0 === crc ? crc : -1 } });
      if (t.crc !== -1 && crc !== -1 && crc !== t.crc) notice("trackVersion", `Your copy of ${t.name || t.sit} is a different version from the owner's.`);
    }).catch(() => {});
  }
  /** Archives changed: say so when we have the room's track now. */
  function recheckTrack() {
    if (closed || !settings().track || !hasTrack(settings().track.sit)) return;
    checkedTrack = null;
    checkTrack();
  }
  /** What another member's track report says, once. */
  function contentNotice(before, m) {
    const t = settings().track;
    if (!t || m.id === self || !m.content || m.content.sit !== t.sit) return;
    if (before?.content && before.content.sit === m.content.sit && before.content.crc === m.content.crc) return;
    if (m.content.crc === -1) notice("theyLackTrack", `${m.name} does not have the track ${t.name || t.sit}.`);
    else if (t.crc !== -1 && m.content.crc !== t.crc) notice("trackVersion", `${m.name} has a different version of ${t.name || t.sit}.`);
  }

  // ---- The server's messages ----
  const off = [
    server.on("member", ({ member }) => {
      const before = members.get(member.id);
      const fresh = !before;
      members.set(member.id, member);
      snapshot = { ...snapshot, members: [...members.values()] };
      if (fresh) notice("joined", `${member.name} has joined the room.`);
      contentNotice(before, member);
      changed();
    }),
    server.on("left", ({ member, reason }) => {
      const name = nameOf(member);
      members.delete(member);
      snapshot = { ...snapshot, members: [...members.values()] };
      notice("left", reason === "removed" ? `${name} was removed from the room.` : `${name} has left the room.`, { name });
      changed();
    }),
    server.on("owner", ({ member }) => {
      snapshot = { ...snapshot, owner: member };
      notice("host", member === self ? "You now own the room." : `${nameOf(member)} now owns the room.`);
      changed();
    }),
    server.on("room", ({ room: next }) => { adopt(next); changed(); }),
    server.on("chat", (m) => events.emit("chat", { from: m.from, name: m.name, text: m.text, private: !!m.private, team: !!m.team })),
    server.on("kicked", ({ reason }) => end(reason === "removed" ? "removed" : "closed")),
    server.on("shutdown", ({ text }) => notice("shutdown", text || "The server is shutting down.")),
    server.on("closed", () => end("lost")),
    server.on("starting", ({ race: r }) => startRace(r)),
    server.on("waiting", (m) => race?.waiting(m)),
    server.on("synced", (m) => race?.synced(m)),
    server.on("race", ({ from, e }) => { roundEvent(e); race?.event(from, e); }),
    server.on("results", (m) => {
      race?.results(m);
      if (!round) return;
      // The race is over for those who only watched it, or did not, too.
      const over = round;
      round = race = null;
      events.emit("roundOver", { id: over.id, passes: over.passes });
      changed();
    }),
    server.on("state", (s) => race?.state(s)),
  ];

  // ---- What this player does ----

  function setLocation(location) { local.location = location; profile({ location }); changed(); }
  /** `lane`: the lane this player picks for their next pass of a drag weekend (0 left, 1 right), -1 none. */
  function setReady(ready, lane = -1) {
    local.ready = !!ready;
    local.lane = lane;
    profile(canWeekend() ? { ready: local.ready, lane } : { ready: local.ready });
    changed();
  }
  function setTruck(truck) { local.truck = truck; profile({ truck }); changed(); }
  function setSkill(skill) { local.skill = skill; profile({ skill }); changed(); }
  // Room protocol v1 carries plain text and recipients only.
  function chat(text, to = null) {
    const t = String(text).slice(0, 160);
    server.request("chat", to ? { text: t, to } : { text: t }).catch((err) => notice("error", err.message));
    events.emit("chat", { from: self, name: members.get(self)?.name ?? me.name, text: t, private: !!to, own: true });
  }
  /** A team line to `teammates` (member ids), where the server routes them (`canTeamChat`). */
  function teamChat(text, teammates) {
    const t = String(text).slice(0, 160);
    const ids = [...new Set(teammates)].filter((id) => Number.isInteger(id) && id > 0 && id !== self && members.has(id));
    if (ids.length) server.request("chat", { text: t, team: ids }).catch((err) => notice("error", err.message));
    events.emit("chat", { from: self, name: members.get(self)?.name ?? me.name, text: t, team: true, own: true });
  }
  const canTeamChat = () => !!server.info?.features?.includes?.("teamChat");
  const quick = (text) => chat(text);
  const joinTeam = (team) => { local.team = team; profile({ team }); changed(); };

  // ---- The owner's settings ----

  function requireHost() { if (!isHost()) throw new Error("Only the room's owner can do that."); }
  const putSettings = (fields) => server.request("settings", fields).catch((err) => notice("error", err.message));
  async function setTrack(track) {
    requireHost();
    const crc = hasTrack(track.sit) ? await trackCrc(track.sit).catch(() => -1) : -1;
    await putSettings({ track: { sit: track.sit, name: track.name ?? "", crc: crc >= 0 ? crc >>> 0 : -1 } });
  }
  const setLaps = (laps) => { requireHost(); putSettings({ laps }); };
  /**
   * The room's weather. A server knows the game's own numbers: a weather at a time of day (game/weather.js) goes as the
   * weather, and its time among the owner's rules, which the server keeps as they are.
   */
  const setWeather = (weather) => { requireHost(); putSettings({ weather: weather < 0 ? weather : sentWeather(weather), ...timeRule(weather) }); };
  const roomWeather = (weather = settings().weather) => {
    const time = settings().rules?.weatherTime;
    return weather > 0 && weather < SKY_COUNT && Number.isInteger(time) && time > 0 && time < TIME_NAMES.length ? weatherCode(weather, time) : weather;
  };
  const sentWeather = (weather) => (weather >= FIRST_PAIR ? plainWeather(weather) : weather);
  /** The rules with this weather's time in them, or none where nothing changes. */
  const timeRule = (weather, rules = null) => {
    const time = weather >= FIRST_PAIR && !snapshot.classic ? timeOf(weather) : 0, held = rules ?? settings().rules ?? {};
    return rules || (held.weatherTime ?? 0) !== time ? { rules: { ...held, weatherTime: time } } : {};
  };
  const setComputers = (computers) => { requireHost(); putSettings({ computers }); };
  /** An extension mode by its id (game/extensions/loader.js), or "" for a plain race. */
  const setMode = (mode) => { requireHost(); putSettings({ mode }); };
  /** Whether the server runs drag weekends (OpenMTM2 Server's `dragWeekend/1`), in a room of OpenMTM2's own races. */
  const canWeekend = () => !!server.info?.features?.includes?.(WEEKEND_FEATURE) && !snapshot.classic;
  /** The room's drag weekend (game/events/net-weekend.js), or null for none. */
  const setWeekend = (weekend) => { requireHost(); return putSettings({ weekend: weekend ?? {} }); };
  /** Run a weekend's round: its state with the round in it, then the room's start with those who race. */
  async function startRound(weekend, { racers, computers, weather = 0, rules = null }) {
    requireHost();
    try {
      await server.request("settings", { weekend, ...timeRule(weather, rules) });
      await server.request("start", { weather: sentWeather(weather), racers, computers });
    } catch (err) { notice("error", err.message); }
  }
  /** What the round's vehicles made of it. Once all are in (or gone), a racer tells the server the race is over for them. */
  function roundEvent(e) {
    if (!round) return;
    if (e.kind === "pass") round.passes.set(e.vehicle, { et: e.et ?? null, code: e.code ?? null, lane: e.lane, pace: e.pace ?? null });
    else if (e.kind === "gone") round.gone.add(e.vehicle);
    else return;
    if (!round.told && round.mine && (round.passes.has(round.mine) || round.gone.has(round.mine)) && round.vehicles.every((v) => round.passes.has(v) || round.gone.has(v))) {
      round.told = true;
      server.send("result", { laps: 0, total: 0, best: 0, lapsLed: 0 });
    }
    changed();
  }
  const kick = (id) => { requireHost(); server.request("kick", { member: id }).catch((err) => notice("error", err.message)); };
  /** Whether the owner may start: a track every member has (none reported lacking it), and everyone else ready. */
  const canStart = () => {
    const t = settings().track;
    return isHost() && !!t && [...members.values()].every((m) => m.id === self || (m.ready && !(m.content?.sit === t.sit && m.content.crc === -1)));
  };
  /** Start (owner): the server seats everyone. Random weather is drawn here, from what the track allows. */
  /** `wheels`: the owner's Wheels damage rule (`{ on, repairS }`), put into the room's settings first so every player races by it. */
  /** `rules`: the owner's game rules (game/host-rules.js), put into the room's settings with the wheels before the start. */
  async function start({ resolveWeather = () => 0, computers = [], wheels = null, rules = null } = {}) {
    requireHost();
    const w = roomWeather();
    const weather = w < 0 ? resolveWeather() : w;
    const fields = {};
    if (wheels) Object.assign(fields, { wheels: !!wheels.on, wheelsRepairS: Math.max(0, Math.min(600, Math.trunc(wheels.repairS ?? 8))) });
    Object.assign(fields, timeRule(weather, rules));
    if (Object.keys(fields).length) await putSettings(fields);
    server.request("start", { weather: sentWeather(weather), computers: computers.slice(0, settings().computers) }).catch((err) => notice("error", err.message));
  }

  // ---- The race ----

  function startRace(r) {
    const weekend = settings().weekend?.heat ? settings().weekend : null;
    const seat = r.entrants.find((e) => e.member === self)?.vehicle ?? null;
    round = weekend ? { id: weekend.heat.id, vehicles: r.entrants.map((e) => e.vehicle), mine: seat, passes: new Map(), gone: new Set(), told: false } : null;
    // Who does not race in a weekend's round stays where they are, or watches.
    if (!weekend || seat) local.location = LOCATION.RACING;
    local.ready = false;
    const entrants = r.entrants.map((e) => ({
      dpid: e.computer ? computerId(e.vehicle) : e.member, vehicle: e.vehicle, name: e.name, truck: e.truck,
      computer: e.computer, local: e.member === self,
    }));
    race = createRaceLink(entrants, r);
    events.emit("start", { sit: r.sit, track: r.track, laps: r.laps, weather: roomWeather(r.weather), mode: r.mode, entrants, host: isHost(), weekend });
    changed();
  }

  function createRaceLink(entrants, r) {
    const link = createEmitter();
    const mine = entrants.find((e) => e.local);
    let syncWait = null, resultWait = null, seq = 0, startAt = null;
    const release = () => {
      const wait = Math.max(0, Math.min(5000, startAt - server.clock()));
      setTimeout(() => { syncWait?.({ complete: true, missing: [] }); syncWait = null; }, wait);
    };
    const out = {
      entrants,
      on: link.on,
      /** Tell the server we have loaded; resolves at the start time it gives once everyone has. */
      sync() {
        server.send("loaded");
        return new Promise((resolve) => {
          syncWait = resolve;
          // The server gave up waiting for us (a very slow load) and started already.
          if (startAt !== null) release();
        });
      },
      sendPositions(positions) { if (isHost()) server.send("race", { e: { kind: "positions", positions } }); },
      outgoing(e) {
        if (e.kind === "state") {
          seq = (seq + 1) & 0xffff;
          server.sendState({ ...e, seq: e.seq ?? seq, time: now() });
          return;
        }
        const { segments, total } = e;
        const { kind, vehicle, next, split, code, lamps, data, lost, axles, wear, repairs, pits, parts, hanging } = e;
        const fields = { segments, total, kind, vehicle, next, split, code, lamps, data, lost, axles, wear, repairs, pits, parts, hanging };
        for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k];
        server.send("race", { e: fields });
      },
      /** Send our result and wait for everyone's (or the server's timeout). Resolves to the results by vehicle number. */
      async exchangeResults(result) {
        link.emit("waiting", { left: [] });
        const answer = new Promise((resolve) => {
          resultWait = resolve;
          setTimeout(() => resolve(null), RESULTS_WAIT_MS);
        });
        server.send("result", { laps: result.laps ?? 0, total: Math.max(0, result.total ?? 0), best: result.best ?? 0, lapsLed: result.lapsLed ?? 0 });
        const got = await answer;
        resultWait = null;
        return new Map(Object.entries(got?.results ?? {}).map(([v, x]) => [Number(v), x]));
      },
      /** A drag weekend's pass is over here: `{ vehicle, et, code, lane, pace }` for each truck this machine drove. */
      passes(list) {
        for (const p of list) {
          const e = { kind: "pass", vehicle: p.vehicle };
          for (const k of ["et", "code", "lane", "pace"]) if (p[k] !== null && p[k] !== undefined) e[k] = p[k];
          server.send("race", { e });
          roundEvent(e);
        }
      },
      leave() { if (mine) server.send("race", { e: { kind: "gone", vehicle: mine.vehicle } }); },
      finish() {
        race = null;
        local.location = LOCATION.RESULTS;
        local.ready = false;
        profile({ location: local.location, ready: false });
        changed();
      },
      // From the server:
      waiting({ left }) { link.emit("waiting", { left }); },
      synced(m) {
        startAt = m.startAt;
        if (syncWait) release();
      },
      event(from, e) { link.emit("event", e); },
      state(s) { link.emit("event", { kind: "state", ...s }); },
      results(m) { resultWait?.(m); },
    };
    return out;
  }

  // ---- Upkeep ----

  /** Call every second or so: measures the round trip for the Latency column. */
  function update() {
    if (closed || now() - lastPing < ROOM_PING_MS) return;
    lastPing = now();
    server.ping().then((ms) => {
      const v = Math.round(ms);
      ownLatency = v;
      if (sentLatency === null || Math.abs(v - sentLatency) > LATENCY_STEP_MS) { sentLatency = v; profile({ latency: v }); }
    }).catch(() => {});
  }

  function end(reason) {
    if (closed) return;
    closed = true;
    for (const f of off) f();
    race = null;
    events.emit("left", { reason });
  }
  function leave() {
    if (closed) return;
    race?.leave();
    server.request("leave").catch(() => {});
    end("left");
  }

  function state() {
    const s = settings();
    const t = s.track;
    const players = [...members.values()].map((m) => {
      const mineNow = m.id === self;
      return {
        dpid: m.id, name: m.name, truck: mineNow ? local.truck : m.truck, skill: mineNow ? local.skill : m.skill,
        location: mineNow ? local.location : m.location, ready: mineNow ? local.ready : m.ready, team: m.team, lane: mineNow ? local.lane : m.lane ?? -1,
        version: MTM2_NET_VERSION, latency: mineNow ? ownLatency ?? 0 : m.latency, local: mineNow, computer: false, isHost: m.id === snapshot.owner,
        missingTrack: !!t && m.content?.sit === t.sit && m.content.crc === -1,
        otherVersion: !!t && t.crc !== -1 && m.content?.sit === t.sit && m.content.crc !== -1 && m.content.crc !== t.crc,
        client: m.client ?? "", classicClient: !!m.classic,
      };
    });
    return {
      kind: "rooms", self, hostId: snapshot.owner, isHost: isHost(),
      game: {
        track: t ? { sit: t.sit, name: t.name || t.sit } : null, laps: s.laps, weather: roomWeather(s.weather), teamPlay: false, crc: t?.crc ?? null, computers: s.computers, mode: s.mode,
        // Wheels damage, the owner's rule for the room (set as the race starts).
        wheels: !!s.wheels, wheelsRepairS: Number.isInteger(s.wheelsRepairS) ? s.wheelsRepairS : 8,
        // The owner's game rules (game/host-rules.js); a server before 0.4.0 keeps none.
        rules: s.rules && typeof s.rules === "object" ? s.rules : null,
      },
      room: { code: snapshot.code, name: snapshot.name, locked: snapshot.locked, maxPlayers: snapshot.maxPlayers, public: snapshot.public, classic: !!snapshot.classic },
      // The room's drag weekend, whether the server knows them, and the round being run: who is done with it.
      weekend: Number.isInteger(s.weekend?.fill) ? s.weekend : null, canWeekend: canWeekend(),
      round: round ? { id: round.id, done: [...round.passes.keys(), ...round.gone] } : null,
      players, racing: !!race, canStart: canStart(),
    };
  }

  adopt(room);
  // Our own profile, as the room should show it.
  profile({ truck: local.truck, skill: local.skill, location: local.location, ready: false });
  const held = early;
  early = null;
  if (held.length) queueMicrotask(() => { if (!closed) for (const n of held) events.emit("notice", n); });

  return {
    on: events.on, state, update, leave,
    setLocation, setReady, setTruck, setSkill, chat, teamChat, canTeamChat, quick, ridicule: () => {}, horn: () => {}, yeehaw: () => {}, joinTeam,
    setTrack, recheckTrack, setLaps, setWeather, setTeamPlay: () => {}, setComputers, setMode, setWeekend, startRound, kick, addComputer: () => null, removeComputer: () => {},
    canStart, start,
    raceLink: () => race,
    isHost,
  };
}
