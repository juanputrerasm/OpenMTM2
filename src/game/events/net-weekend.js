/*
  A drag weekend in an online room (docs/MULTIPLAYER.md "Drag weekends"): the event of drag-event.js with
  the room's members among its drivers. A round's pairings are run at once, as one race of the room: every
  machine drives its own truck and shows its own pass, and a computer truck is driven by the machine of the
  person it races, as Community Patch 4 beta 0.56 does (docs/CP4_056_FEATURES.md 8.1; its author provided no
  source code). A pairing of two computer trucks is simulated.

  The state is plain data the room's owner keeps in the room's settings, so every member shows it and the
  next owner goes on with it:

    { fill, laps, n, event, members, heat }
      fill      how many trucks the computer fills the field to (0: people only). Alone, a weekend chosen, not begun
      members   the member id of each of the event's drivers, null for a computer driver
      heat      the round being run: { id, kind: "qualify" | "pairing", seats, pairs }. `seats[v - 1]` is the
                driver in vehicle v, `pairs` the round's pairings that are run

  Pure, so it runs under Node.
*/
import {
  MAX_FIELD, MIN_FIELD, PERSONALITIES, chooseLane, chooserOf, closeQualifying, createDragEvent, forfeitPairing, recordPass, simulateOthers, stageDepth,
} from "./drag-event.js";

/** The fields the owner may choose: people only, or computer trucks up to that many. */
export const WEEKEND_FILLS = Object.freeze([0, 4, 8, 16]);

/** Numbers to four places: the state is small on the wire (a text frame holds 8192 characters). */
const tidy = (state) => JSON.parse(JSON.stringify(state, (_, v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v)));

/** Whether a room's `settings.weekend` is one chosen (not begun yet), and one under way. */
export const weekendChosen = (w) => Number.isInteger(w?.fill);
export const weekendRunning = (w) => weekendChosen(w) && !!w.event;

/** How many drivers a weekend of `people` has. */
export const weekendField = (people, fill) => Math.min(MAX_FIELD, Math.max(people, fill || 0));

/**
 * A weekend of the room's `players` (`[{ id, name, truck }]`), filled to `fill` with computer drivers in trucks drawn from
 * `trucks` (files). `names`: the Computer drivers' names.
 */
export function createNetWeekend({ strip, players, fill = 0, laps = 1, trucks = [], names = [], random = Math.random }) {
  const people = players.slice(0, MAX_FIELD);
  const size = weekendField(people.length, trucks.length ? fill : 0);
  if (size < MIN_FIELD) throw new Error("A drag weekend needs at least two trucks.");
  const taken = new Set(people.map((p) => p.truck));
  const others = trucks.filter((t) => !taken.has(t));
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const kinds = Object.keys(PERSONALITIES);
  const field = people.map((p) => ({ name: p.name, truck: p.truck, player: true }));
  for (let i = 0; field.length < size; i++) {
    field.push({
      name: names.length ? `${names[i % names.length]}${i >= names.length ? " II" : ""}` : `Computer ${i + 1}`,
      truck: others.length ? others[i % others.length] : trucks[i % trucks.length], player: false, personality: kinds[Math.floor(random() * kinds.length)],
    });
  }
  return tidy({ fill, laps, n: 0, event: createDragEvent({ strip, field }), members: field.map((_, i) => people[i]?.id ?? null), heat: null });
}

/** The driver a member is, or -1. */
export const driverOf = (weekend, member) => weekend?.members?.indexOf(member) ?? -1;

/** The round's pairings not settled yet: `[{ pair, drivers, lanes, chooser }]` (`chooser`: the driver who picks the lane, null once picked). */
export function openPairings(weekend) {
  const { event } = weekend;
  if (event.phase !== "bracket") return [];
  return event.bracket[event.round].flatMap((entry, pair) => (entry.over ? [] : [{ pair, drivers: entry.drivers, lanes: entry.lanes, chooser: entry.lanes ? null : entry.drivers[chooserOf(event, entry)] }]));
}

/** The drivers who race next: everybody in qualifying, then those of the round's open pairings. People only. */
export function nextRacers(weekend) {
  const { event, members } = weekend;
  const drivers = event.phase === "qualifying" ? members.map((_, i) => i) : openPairings(weekend).flatMap((p) => p.drivers);
  return drivers.filter((i) => members[i] !== null);
}

/** Whether a member picks the lane of their next pass: anybody in qualifying, the better seed in a pairing. */
export function picksLane(weekend, member) {
  const me = driverOf(weekend, member);
  return me >= 0 && (weekend.event.phase === "qualifying" || openPairings(weekend).some((p) => p.chooser === me));
}

/** Settle what needs no pass: those whose people have left (`present`: the room's member ids) and those of two computer drivers. */
function settleRest(weekend, present, random) {
  const { event, members } = weekend;
  const gone = (i) => members[i] !== null && !present.has(members[i]);
  while (event.phase === "bracket") {
    const round = event.round;
    for (const { pair, drivers } of openPairings(weekend)) {
      if (event.round !== round) break;
      const left = drivers.map(gone);
      // Both have left: the better seed goes on, to be passed by in the next round.
      if (left[0] || left[1]) forfeitPairing(event, pair, left[0] && left[1] ? chooserOf(event, event.bracket[round][pair]) : left[0] ? 1 : 0, random);
    }
    if (event.round === round && event.phase === "bracket") simulateOthers(event, random);
    if (event.round === round) return;
  }
}

/**
 * The next round (the owner's): the weekend with its `heat`, and the room's start: `racers` (member ids, vehicles 1 up) and
 * `computers` (`{ name, truck, owner }`, the vehicles after them). `lanes`: each member's lane, for those who pick.
 * `start` is null when nothing is left to run.
 */
export function armRound(before, { present, lanes = new Map(), random = Math.random }) {
  const weekend = structuredClone(before);
  const { event, members } = weekend;
  settleRest(weekend, present, random);
  weekend.heat = null;
  if (event.phase === "done") return { weekend: tidy(weekend), start: null };
  const racers = [], computers = [], pairs = [];
  if (event.phase === "qualifying") racers.push(...members.map((_, i) => i).filter((i) => members[i] !== null && present.has(members[i])));
  else {
    for (const { pair, drivers, chooser } of openPairings(weekend)) {
      if (chooser !== null) chooseLane(event, lanes.get(members[chooser]) === 1 ? 1 : 0, pair);
      pairs.push(pair);
      for (const i of drivers) (members[i] === null ? computers : racers).push(i);
    }
  }
  const rivalOf = (i) => members[openPairings(weekend).find((p) => p.drivers.includes(i)).drivers.find((x) => x !== i)];
  weekend.n += 1;
  weekend.heat = { id: weekend.n, kind: event.phase === "qualifying" ? "qualify" : "pairing", seats: [...racers, ...computers], pairs };
  return {
    weekend: tidy(weekend),
    start: { racers: racers.map((i) => members[i]), computers: computers.map((i) => ({ name: event.drivers[i].name, truck: event.drivers[i].truck, owner: rivalOf(i) })) },
  };
}

/**
 * The round is over (the owner's): what each vehicle made of its pass, `passes`: vehicle -> `{ et, code, lane, pace }`. One
 * without an entry left the race: out. Returns the weekend with the round taken in and nothing running.
 */
export function takeRound(before, passes, { present, random = Math.random }) {
  const weekend = structuredClone(before);
  const { event, members, heat } = weekend;
  weekend.heat = null;
  if (!heat) return weekend;
  const of = (driver) => {
    const vehicle = heat.seats.indexOf(driver) + 1;
    return vehicle ? passes.get(vehicle) ?? null : null;
  };
  if (heat.kind === "qualify" && event.phase === "qualifying") {
    const pace = heat.seats.map((i) => of(i)?.pace).find((et) => et > 0) ?? null;
    closeQualifying(event, members.map((_, i) => { const p = of(i); return { et: p?.et ?? null, out: !p || !!p.code, lane: p?.lane }; }), pace, random);
  } else if (heat.kind === "pairing" && event.phase === "bracket") {
    const round = event.round;
    for (const pair of heat.pairs) {
      const entry = event.bracket[round][pair];
      if (event.round !== round || entry.over) continue;
      const results = entry.drivers.map(of);
      // A computer truck goes when the person it raced left: it is not out, the person is.
      recordPass(event, results.map((r, slot) => (r ? { et: r.et ?? null, code: r.code ?? null } : members[entry.drivers[slot]] === null && !results[1 - slot] ? { et: null, code: null } : null)), random, "driven", pair);
    }
  }
  settleRest(weekend, present, random);
  return tidy(weekend);
}

/**
 * Who a machine shows in the round being run, as the race screen's entrants with the vehicle numbers of the room's race:
 * a racer sees their own pass and drives the computer truck beside them; `watch` (a pairing) is what one who does not race
 * looks at. In qualifying the pace truck runs beside a racer, on their own machine only, when the field has computer
 * drivers: its time is the baseline. Null when there is nothing to show.
 */
export function roundEntrants(weekend, { self, lane = 0, watch = null }) {
  const { event, members, heat } = weekend;
  if (!heat) return null;
  const me = driverOf(weekend, self);
  const entrant = (driver, slot, launch) => {
    const d = event.drivers[driver], computer = members[driver] === null;
    return {
      name: d.name, truck: d.truck, vehicle: heat.seats.indexOf(driver) + 1, slot, driver, computer, player: driver === me, member: members[driver],
      ...(computer ? { launch: launch ?? 0, stageDepth: stageDepth(d) } : {}),
    };
  };
  if (heat.kind === "qualify") {
    const driver = heat.seats.includes(me) ? me : null;
    if (driver === null) return null;
    const pace = members.indexOf(null);
    return {
      racing: true, qualifying: true,
      entrants: [{ ...entrant(driver, lane), remote: false },
        ...(pace < 0 ? [] : [{ name: "Pace", truck: event.drivers[pace].truck, vehicle: 0, slot: 1 - lane, driver: null, computer: true, player: false, member: null, launch: 0, remote: false }])],
    };
  }
  const mine = heat.pairs.find((p) => event.bracket[event.round][p].drivers.includes(me)) ?? null;
  const pair = mine ?? (heat.pairs.includes(watch) ? watch : null);
  if (pair === null) return null;
  const entry = event.bracket[event.round][pair], racing = mine !== null;
  const entrants = entry.drivers.map((driver, slot) => entrant(driver, entry.lanes[slot], entry.launch?.[slot]))
    .map((e) => ({ ...e, remote: !(racing && (e.player || e.computer)) }))
    .sort((a, b) => Number(b.player) - Number(a.player));
  return { racing, qualifying: false, entrants };
}
