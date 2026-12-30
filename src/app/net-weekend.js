/*
  The drag weekend of an online room (game/events/net-weekend.js holds its rules): what the room's owner does
  to run it, each player's way to its screen, and the race screen's parameters for a pass. The state is in the
  room's settings, so a new owner goes on where the old one stopped.
*/
import { armRound, createNetWeekend, driverOf, nextRacers, openPairings, roundEntrants, takeRound, weekendRunning } from "../game/events/net-weekend.js";
import { cpuNames } from "../game/race-setup.js";
import { hostRules } from "../game/host-rules.js";
import { resolveWeather } from "../game/weather.js";
import { listedTruck } from "../shared/truck-files.js";
import { trackByTitle, trackKey } from "../shared/track-files.js";
import { currentDriver } from "../game/profile.js";
import { getProfiles } from "./profile-store.js";

const roomTrack = (net, st) => trackByTitle(net.catalog.tracks, st.game.track?.sit, st.game.track?.name);
const present = (st) => new Set(st.players.map((p) => p.dpid));

/** GO with a weekend chosen (the owner's): its field drawn, and everybody goes to its screen. */
export function beginWeekend(context) {
  const { session, catalog } = context.net, st = session.state(), track = roomTrack(context.net, st);
  return session.setWeekend(createNetWeekend({
    strip: { file: trackKey(track), name: track.name }, fill: st.weekend.fill, laps: st.game.laps,
    players: st.players.map((p) => ({ id: p.dpid, name: p.name, truck: p.truck })),
    trucks: catalog.trucks.filter((t) => !t.hidden).map((t) => t.file), names: cpuNames(context.settings.aiNames),
  }));
}

/** The names of those who race next and are not ready; the owner is asked nothing. */
export function waitingFor(st) {
  const racers = new Set(nextRacers(st.weekend).map((i) => st.weekend.members[i]));
  return st.players.filter((p) => racers.has(p.dpid) && !p.ready && !p.isHost).map((p) => p.name);
}

/** Run the next round (the owner's). */
export async function startWeekendRound(context) {
  const net = context.net, st = net.session.state(), track = roomTrack(net, st);
  if (!st.isHost || st.racing || st.round || !weekendRunning(st.weekend) || waitingFor(st).length) return;
  const { weekend, start } = armRound(st.weekend, { present: present(st), lanes: new Map(st.players.map((p) => [p.dpid, p.lane])) });
  if (!start) { await net.session.setWeekend(weekend); return; }
  await net.session.startRound(weekend, {
    ...start, weather: st.game.weather < 0 ? resolveWeather("random", track?.weatherMask) : st.game.weather,
    rules: hostRules(context.settings, null, track ? { key: trackKey(track), raceType: track.raceType } : null),
  });
}

/** Back to the lobby, for everybody (the owner's). */
export const endWeekend = (context) => context.net?.session.setWeekend(null);

/** What a player who does not race looks at: their choice, else the round's first pairing; null for nothing. */
export function watchedPairing(net, weekend) {
  if (net.watch === null) return null;
  const open = openPairings(weekend).map((p) => p.pair);
  return open.includes(net.watch) ? net.watch : open[0] ?? null;
}

/** Follow a room's weekend: `net` as app/net.js made it. */
export function followWeekend(context, net) {
  const { session } = net;
  let over = null;
  /** The round's passes into the bracket, by whoever owns the room now. A round nobody finished is run again. */
  const settle = () => {
    const st = session.state();
    if (!over || !st.isHost || st.weekend?.heat?.id !== over.id) return;
    const { passes } = over;
    over = null;
    session.setWeekend(takeRound(st.weekend, passes, { present: present(st) }));
  };
  session.on("roundOver", (e) => { over = e; settle(); });
  session.on("change", () => {
    settle();
    const st = session.state();
    if (!weekendRunning(st.weekend)) { net.weekendSeen = false; net.watch = undefined; return; }
    if (net.weekendSeen && st.weekend.event.phase === "done") return;
    net.weekendSeen = false;
    if (context.net === net && ["multiplayer", "race-select", "drivers", "options"].includes(context.router?.stack.at(-1)?.name)) context.router.go("net-weekend", {}, { replace: true });
  });
}

/**
 * The race screen's parameters for this machine's part in the round that starts (`e`, the session's start), or null when it
 * has none.
 */
export async function weekendRace(context, net, e, track) {
  const st = net.session.state(), weekend = e.weekend;
  const view = roundEntrants(weekend, { self: st.self, lane: st.players.find((p) => p.local)?.lane === 1 ? 1 : 0, watch: watchedPairing(net, weekend) });
  if (!view) return null;
  const trucks = net.catalog.trucks.filter((t) => !t.hidden);
  const mine = listedTruck(trucks, weekend.event.drivers[driverOf(weekend, st.self)]?.truck)?.file ?? trucks[0]?.file;
  // A truck this install lacks is drawn as the player's own, as in any network race.
  const entrants = view.entrants.map((x) => ({ ...x, file: listedTruck(trucks, x.truck)?.file ?? mine }));
  return {
    track, mode: "drag", laps: view.qualifying ? 1 : weekend.laps, weather: e.weather, difficulty: Number(st.game.rules?.difficulty ?? context.settings.difficulty ?? 1),
    truck: entrants[0].file, trucks, setup: { ...currentDriver(await getProfiles(context)).garage }, opponents: [], spectator: !view.racing,
    drag: { kind: view.qualifying ? "qualify" : "pairing", entrants },
    net: {
      // Each machine has its own tree and judges its own trucks (`pass`): nobody hosts the pass.
      link: net.session.raceLink(), entrants, host: false, pass: true, policy: "smooth", rateHz: 20, penalties: null,
      wheels: { on: !!st.game.wheels, repairS: st.game.wheelsRepairS }, rules: st.game.rules,
    },
  };
}
