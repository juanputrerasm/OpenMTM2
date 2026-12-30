/*
  A network race's glue between the network sessions and the race screen (docs/MULTIPLAYER.md,
  MONSTER_EXE_ANALYSIS.md 14.4). It speaks neutral events, so the classic session (MTM2's packets)
  and the room session (the room protocol) share it:

    { kind: "state", vehicle, pos, bvel, euler, steer, throttle, brakeRear, brakeFront?, gear, autoShift, score, seq? }
    { kind: "split", vehicle, next, crossed, split }  a truck's checkpoint pass: the room protocol's `next` (the
                                                 checkpoint it heads for now), the classic 0x0b's `crossed` (the
                                                 one just crossed); a received one carries either
    { kind: "positions", positions }             start positions by vehicle number
    { kind: "go" }                               the race starts now
    { kind: "gone", vehicle }                    that player left the race
    { kind: "damage", vehicle, code, parts?, hanging? }   its dents, and a destructible truck's lost and hanging parts
                                                 (bit masks, game/truck-parts.js; the classic packet has only the code)
    { kind: "lights", vehicle, lamps }
    { kind: "horn", vehicle }                    { kind: "yeehaw", vehicle }
    { kind: "mode", data }                       an extension's state from the room owner (rooms only)
    { kind: "modeTruck", vehicle, data }         an extension's state for the trucks one machine drives (rooms only)
    { kind: "wheels", vehicle, lost, axles, wear, repairs, pits }   a truck's Wheels damage (rooms only)
    { kind: "progress", vehicle, segments, total }   a truck's progress from its owner (CP4's 0x26)
    { kind: "collision", vehicle, target, linear, angular, rtt? }   a hit `vehicle` dealt `target` (CP4's 0x27)

  In a CP4 room (`policy: "cp4"`, docs/CP4_EXE_ANALYSIS.md 18) a state also carries the sender's `tick`, its older
  `poses` and `sender`, and is stamped here with its arrival time `at` (the race screen's clock, `clock()` ms).

  Vehicle numbers are the network's (the game's 1-based slots); local indexes are the race
  screen's trucks, the local player always 0. `receive` turns events into commands for the sim
  worker (drained by `commands()`, sent with the next tick) and into things the screen shows
  (`effects()`); `collect` turns a tick's reply into the events this machine sends.
*/

import { samePartsState } from "../game/truck-parts.js";

/** How often the room owner sends an extension's state when nothing happened (an event goes at once). */
export const MODE_HZ = 5;
/** How often a truck's wheel wear is sent when only the wear changed (a lost wheel or a repair goes at once). */
export const WHEEL_WEAR_HZ = 1;

/**
 * @param {{ entrants: { vehicle: number, owned: boolean }[], rateHz: number, policy?: string,
 *   mode?: { toWire(state, vehicleOf), fromWire(data, localOf, count), ownToWire?(state, vehicleOf), ownFromWire?(data, localOf, count) } }} options
 *   `entrants` in local order (index 0 the local player); `owned` trucks are simulated here and sent (the player's, and
 *   the computer trucks' on the host). `mode`: an extension race in a room (game/extensions/race-loader.js).
 *   `departed: "host"` (a CP4 room, reply_to_kmaster_online_rooms_5.md Q11): a player who left keeps the slot and the
 *   race goes on; only the host drives the truck (the autopilot) and sends its state, never its passes, progress or
 *   penalties, so its laps stay where they were; every other machine plays the host's states back. A machine that
 *   becomes host mid-race (`becameHost`) takes over every departed truck, the old host's included. `isHost()` says
 *   whether this machine is the host now. `pass`: a drag weekend's pass, one of several run at once in the room: each
 *   machine has its own tree, so no GO is sent or taken. Without `departed` every machine hands a departed truck to its own autopilot.
 */
export function createNetRace({ entrants, rateHz, mode = null, clock = () => performance.now(), departed = null, isHost = () => false, pass = false }) {
  const localOf = new Map(entrants.map((e, i) => [e.vehicle, i]));
  const vehicleOf = entrants.map((e) => e.vehicle);
  const owned = entrants.map((e) => !!e.owned);
  // CP4 sends a state each tick: the sim worker says when (rateHz Infinity sends every reply's).
  const interval = Number.isFinite(rateHz) && rateHz > 0 ? 1000 / rateHz : 0;
  let nextSend = -Infinity;
  let seq = 0;
  let pending = [];
  let shown = [];
  let started = false;
  // What was last sent, so a change is sent once.
  const sentDamage = entrants.map(() => 0), sentParts = entrants.map(() => ({ off: 0, hanging: 0 }));
  const sentNext = entrants.map(() => null);
  // Each owned truck's checkpoint index as last seen: the one a pass has just crossed.
  const heading = entrants.map(() => 0);
  const lastPass = entrants.map(() => 0);
  const gone = new Set();
  // The departed trucks this machine drives and sends (CP4 rooms: the host's).
  const hostDrives = departed === "host";
  const driven = new Set();
  const takeOver = (i) => { if (driven.has(i)) return; driven.add(i); command("handOver", i); };
  let nextMode = -Infinity, modeMark = null, nextOwn = -Infinity, ownMark = null;
  // Wheels damage: what was last sent per truck, and when the wear may go next.
  const sentWheels = entrants.map(() => null), nextWear = entrants.map(() => -Infinity);

  const command = (name, value) => pending.push({ name, value });

  /** One event from another machine. Returns whether it was used. */
  function receive(e) {
    const local = e.vehicle === undefined ? null : localOf.get(e.vehicle);
    if (e.vehicle !== undefined && (local === undefined || owned[local])) return false;
    switch (e.kind) {
      case "state":
        // CP4 rooms: a departed truck's states now come from the host, until this machine drives it.
        if (gone.has(local) && (!hostDrives || driven.has(local))) return false;
        command("remote", [{ ...e, truck: local, at: e.at ?? clock() }]);
        return true;
      case "progress":
        if (hostDrives && gone.has(local)) return false;
        command("progress", { truck: local, segments: e.segments, total: e.total });
        return true;
      case "collision": {
        const target = localOf.get(e.target);
        if (target === undefined || !owned[target]) return false;
        command("collision", { target, source: local, linear: e.linear, angular: e.angular, rtt: e.rtt ?? 0 });
        return true;
      }
      case "split":
        if (hostDrives && gone.has(local)) return false;
        command("split", { truck: local, next: e.next, crossed: e.crossed, split: e.split });
        return true;
      case "positions": {
        const byLocal = entrants.map((x) => e.positions[x.vehicle] ?? null);
        command("startPositions", byLocal);
        return true;
      }
      case "go":
        if (started || pass) return false;
        started = true;
        command("raceStart", true);
        return true;
      case "gone":
        if (gone.has(local)) return false;
        gone.add(local);
        if (!hostDrives) command("handOver", local);
        else if (isHost()) takeOver(local);
        shown.push({ kind: "gone", truck: local });
        return true;
      case "mode": {
        const state = mode?.fromWire(e.data, (v) => localOf.get(v), entrants.length);
        if (!state) return false;
        command("mode", state);
        return true;
      }
      case "wheels": {
        const { vehicle, kind, ...wheels } = e;
        command("wheelsOwn", [{ ...wheels, truck: local }]);
        return true;
      }
      case "modeTruck": {
        const state = mode?.ownFromWire?.(e.data, (v) => localOf.get(v), entrants.length);
        if (!state) return false;
        command("modeOwn", { ...state, from: local });
        return true;
      }
      case "damage":
        // A sender that knows no parts says nothing of them: they stay as they are here.
        if (e.parts !== undefined || e.hanging !== undefined) command("partsOwn", { truck: local, off: e.parts ?? 0, hanging: e.hanging ?? 0 });
        shown.push({ kind: "damage", truck: local, code: e.code });
        return true;
      case "lights":
      case "horn":
      case "yeehaw": {
        const { vehicle, kind, ...rest } = e;
        shown.push({ kind, truck: local, ...rest });
        return true;
      }
      default:
        return false;
    }
  }

  /**
   * What this machine sends after a tick: the state of every owned truck at the send rate, and each checkpoint pass and
   * damage change at once. `reply` is the sim worker's tick reply; `damageCode(i)` a truck's current code; `now` in ms.
   */
  function collect(reply, now, damageCode = () => 0) {
    const out = [];
    const race = reply?.race;
    // The first machine whose countdown ends starts everyone's race (0x19); one that was told first stays quiet.
    if (race && !started && race.started) {
      started = true;
      if (!pass) out.push({ kind: "go" });
    }
    if (reply?.net && now >= nextSend) {
      nextSend = Math.max(now, nextSend + interval);
      seq++;
      for (const s of reply.net) {
        if (!driven.has(s.truck) && (!owned[s.truck] || gone.has(s.truck))) continue;
        out.push({ ...s, kind: "state", vehicle: vehicleOf[s.truck], seq, truck: undefined });
      }
    }
    // The room owner's extension state: at MODE_HZ, and at once when something happened.
    if (reply?.modeNet && mode) {
      const s = reply.modeNet;
      const mark = `${s.events}:${s.resets ?? 0}:${s.phase ?? ""}:${s.it ?? ""}:${s.over}`;
      if (now >= nextMode || mark !== modeMark) {
        nextMode = now + 1000 / MODE_HZ;
        modeMark = mark;
        out.push({ kind: "mode", data: mode.toWire(s, (i) => vehicleOf[i] ?? 0) });
      }
    }
    // The state of the trucks this machine judges (a mode that judges each where it is driven): at MODE_HZ, at once on
    // a change that must be heard (`mark`), as this player's vehicle.
    if (reply?.modeOwn && mode?.ownToWire) {
      const s = reply.modeOwn;
      if (now >= nextOwn || s.mark !== ownMark) {
        nextOwn = now + 1000 / MODE_HZ;
        ownMark = s.mark;
        out.push({ kind: "modeTruck", vehicle: vehicleOf[0], data: mode.ownToWire(s, (i) => vehicleOf[i] ?? 0) });
      }
    }
    // Wheels damage: each owned truck's wheels, at once on a lost wheel or a repair, the wear alone at WHEEL_WEAR_HZ.
    for (const w of reply?.wheelsOwn ?? []) {
      const i = w.truck;
      if (!owned[i] || gone.has(i)) continue;
      const mark = `${w.lost}:${w.axles}:${w.repairs}:${w.pits}`, wear = (w.wear ?? []).join(",");
      const last = sentWheels[i];
      if (last && last.mark === mark && (last.wear === wear || now < nextWear[i])) continue;
      if (!last && !w.lost && !w.axles && !w.repairs && (w.wear ?? []).every((v) => v >= 1)) { sentWheels[i] = { mark, wear }; continue; }
      sentWheels[i] = { mark, wear };
      nextWear[i] = now + 1000 / WHEEL_WEAR_HZ;
      out.push({ kind: "wheels", vehicle: vehicleOf[i], lost: w.lost, axles: w.axles, wear: w.wear, repairs: w.repairs, pits: w.pits });
    }
    entrants.forEach((_, i) => {
      if (!owned[i]) return;
      const rt = race?.trucks?.[i];
      if (rt && race.started) {
        // The pass the truck has just made: its next checkpoint changed, or it finished a lap (0x0b).
        const mark = `${rt.laps}:${rt.checkpoint}`;
        if (sentNext[i] === null) sentNext[i] = mark;
        else if (sentNext[i] !== mark) {
          sentNext[i] = mark;
          // The split: race time since the truck's last pass (to the frame).
          const split = Math.max(0, (race.clock ?? 0) - lastPass[i]);
          lastPass[i] = race.clock ?? 0;
          out.push({ kind: "split", vehicle: vehicleOf[i], next: rt.checkpoint, crossed: heading[i], split });
        }
        heading[i] = rt.checkpoint;
      }
      const code = damageCode(i) >>> 0, parts = reply?.parts?.trucks[i] ?? null, moved = !!parts && !samePartsState(parts, sentParts[i]);
      if (code !== sentDamage[i] || moved) {
        sentDamage[i] = code;
        if (parts) sentParts[i] = parts;
        out.push({ kind: "damage", vehicle: vehicleOf[i], code, ...(parts ? { parts: parts.off, hanging: parts.hanging } : {}) });
      }
    });
    // A CP4 room, or a drag weekend's pass: each owned truck's progress, after its split (0x0b then 0x26, as CP4 sends them), and the hits this
    // machine's trucks dealt the others' copies.
    for (const p of reply?.netProgress ?? []) {
      if (owned[p.truck] && !gone.has(p.truck)) out.push({ kind: "progress", vehicle: vehicleOf[p.truck], segments: p.segments, total: p.total });
    }
    for (const h of reply?.netHits ?? []) {
      // A departed truck is nobody's: no hit is sent on it (CP4 drops one naming it).
      if (owned[h.source] && !owned[h.target] && !gone.has(h.target)) out.push({ kind: "collision", vehicle: vehicleOf[h.source], target: vehicleOf[h.target], linear: h.linear, angular: h.angular });
    }
    return out;
  }

  /** The commands for the sim worker since the last call (send them with the next tick). */
  function commands() {
    const out = pending;
    pending = [];
    return out;
  }
  /** What the screen must show since the last call: remote horn, YeeHaw, damage, lights and leavers, by local index. */
  function effects() {
    const out = shown;
    shown = [];
    return out;
  }

  return {
    receive, collect, commands, effects,
    localOf: (vehicle) => localOf.get(vehicle) ?? null,
    vehicleOf: (local) => vehicleOf[local] ?? null,
    owned: (local) => !!owned[local],
    isGone: (local) => gone.has(local),
    /** CP4 rooms: this machine became the host mid-race and drives every departed truck from now on. */
    becameHost() { if (hostDrives) for (const i of gone) takeOver(i); },
    /** This machine now decides the extension's state (the room's owner left), or no longer does. */
    authority: (on) => command("modeAuthority", !!on),
    /** Our own truck's horn, YeeHaw or headlights, to send at once. */
    local: (kind, extra = {}) => ({ kind, vehicle: vehicleOf[0], ...extra }),
  };
}
