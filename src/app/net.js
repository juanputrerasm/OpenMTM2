/*
  The network game the app is in, kept on `context.net` while the player moves between screens
  (docs/MULTIPLAYER.md): the session, its chat log and notices, and what happens when the host
  starts a race or the game ends.

    context.net = { kind: "classic" | "rooms", session, transport, log: [{ name, text, private, own, notice }], name, catalog }

  Classic games go through the desktop helper (context.netHelper), online rooms through a room
  server (context.netRooms); either connection outlives the game, so the player can pick another.
*/
import { createLobbyMissing } from "./lobby-missing.js";
import { catalogHasTruck } from "../game/net-catalog.js";
import { connectBridge } from "../net/bridge-transport.js";
import { createLegacySession, LOCATION } from "../net/legacy-session.js";
import { connectRooms } from "../net/room-transport.js";
import { createRoomSession } from "../net/room-session.js";
import { createRelayTransport } from "../net/relay-transport.js";
import { PROFILES } from "../net/vendor/mtmnet/mtm2-packets.js";
import { CAPS } from "../net/vendor/mtmnet/room-messages.js";
import { beginWeekend, followWeekend, weekendRace } from "./net-weekend.js";
import { weekendField } from "../game/events/net-weekend.js";
import { cpuNames } from "../game/race-setup.js";
import { resolveGameMode } from "./flow.js";
import { extensionById, soloExtension } from "../game/extensions/loader.js";
import { hostRules } from "../game/host-rules.js";
import { getProfiles } from "./profile-store.js";
import { currentDriver, driverTruck } from "../game/profile.js";
import { resolveWeather } from "../game/weather.js";
import { createStrings, msg } from "../game/strings.js";
import { showAlert } from "../ui/dialogs.js";
import { chatSettings, isMuted } from "../game/chat.js";
import { listedTruck } from "../shared/truck-files.js";
import { trackByKey, trackByTitle, trackKey } from "../shared/track-files.js";

/** The chat pane keeps this many lines (the game's in-race buffer holds 20). */
export const LOG_LINES = 60;

/** The game's default session name, `<<1>>'s Truckin' Game`. */
export const sessionName = (driver) => `${driver}'s Truckin' Game`;

/** The room servers every player is offered first, before the ones they have used. */
export const DEFAULT_ROOM_SERVERS = Object.freeze(["multiplayer.openmtm2.workers.dev", "localhost"]);
/** How many servers a player has used are remembered. */
export const RECENT_ROOM_SERVERS = 8;

const sameServer = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** The servers the Connect screen lists: the defaults, then the ones used before (newest first), each once. */
export function roomServerList(net = {}) {
  const list = [];
  for (const address of [...DEFAULT_ROOM_SERVERS, ...(Array.isArray(net?.recentServers) ? net.recentServers : [])]) {
    if (typeof address === "string" && address.trim() && !list.some((known) => sameServer(known, address))) list.push(address.trim());
  }
  return list;
}

/** `recentServers` with `address` put first (a default server is not repeated there). */
export function rememberServer(recent, address) {
  const value = String(address ?? "").trim();
  const kept = (Array.isArray(recent) ? recent : []).filter((known) => typeof known === "string" && !sameServer(known, value));
  if (!value || DEFAULT_ROOM_SERVERS.some((known) => sameServer(known, value))) return kept.slice(0, RECENT_ROOM_SERVERS);
  return [value, ...kept].slice(0, RECENT_ROOM_SERVERS);
}

/** The classic helper (openmtm2-bridge), connected and paired once per page. */
export async function classicHelper(context) {
  if (context.netHelper?.alive) return context.netHelper.helper;
  const settings = context.settings.net ?? {};
  const helper = await connectBridge({ url: `ws://127.0.0.1:${settings.helperPort ?? 47650}/bridge`, token: settings.helperToken ?? "" });
  const holder = { helper, alive: true };
  helper.on("closed", () => { holder.alive = false; if (context.netHelper === holder) context.netHelper = null; });
  context.netHelper = holder;
  return helper;
}

/** Who this player is on the network: name, truck and skill, from the current driver and the race settings. */
async function whoAmI(context) {
  const driver = currentDriver(await getProfiles(context));
  const catalog = await context.assets.call("catalog");
  const trucks = catalog.trucks.filter((t) => !t.hidden);
  const truck = driverTruck(trucks, driver);
  return { name: driver.name, truck: truck?.file ?? "", skill: Number(context.settings.difficulty ?? 1), catalog };
}

/** Host a classic game through the helper: `{ name, maxPlayers, migrateHost }`. */
export async function hostClassic(context, { name, maxPlayers = 8, migrateHost = true }) {
  const helper = await classicHelper(context);
  const me = await whoAmI(context);
  const transport = await helper.host({ name: name || sessionName(me.name), playerName: me.name, maxPlayers, migrateHost });
  return attachClassic(context, transport, me);
}

/** Host a game of Community Patch 3's direct connect (UDP, 14.5) through the helper, on `port`. */
export async function hostCp3(context, { port = 2350 } = {}) {
  const helper = await classicHelper(context);
  const me = await whoAmI(context);
  const transport = await helper.hostCp3({ playerName: me.name, port });
  return attachClassic(context, transport, me);
}

/** Join a Community Patch 3 direct connect host at `ip`:`port`. */
export async function joinCp3(context, { ip, port = 2350 }) {
  const helper = await classicHelper(context);
  const me = await whoAmI(context);
  const transport = await helper.joinCp3({ ip, port, playerName: me.name });
  return attachClassic(context, transport, me);
}

/** Join a session the helper found. */
export async function joinClassic(context, instance) {
  const helper = await classicHelper(context);
  const me = await whoAmI(context);
  const transport = await helper.join(instance, me.name);
  return attachClassic(context, transport, me);
}

// ---- Online rooms ----

/** The room server at `url`, connected once per page (again when the address changes or the connection dropped). */
export async function roomServer(context, url) {
  const held = context.netRooms;
  // OpenMTM2 races by the room protocol in ordinary rooms (`room-race/1`, which keeps relay-only CP4 clients out of
  // them, OpenMTM2-Server docs/PROTOCOL.md). "CP4 cross-play" (Options, experimental) also declares the relay
  // capability, so CP4's relay rooms can be joined and made.
  const caps = crossPlay(context) ? [CAPS.CP3_RELAY, CAPS.ROOM_RACE] : [CAPS.ROOM_RACE];
  if (held?.server.alive && (!url || held.typed === url) && held.server.caps?.length === caps.length) return held.server;
  held?.server.close();
  const me = await whoAmI(context);
  const server = await connectRooms({ url: url ?? held?.typed, name: me.name, client: "OpenMTM2", caps });
  const holder = { server, typed: url ?? held?.typed };
  server.on("closed", () => { if (context.netRooms === holder) context.netRooms = null; });
  context.netRooms = holder;
  return server;
}

/** Whether this player turned on CP4 cross-play (relay rooms, docs/MULTIPLAYER.md "Relay rooms"). */
export const crossPlay = (context) => !!context.settings.net?.cp4CrossPlay;

/** The public rooms on the connected server. */
export async function listRooms(context) {
  return (await roomServer(context)).request("list").then((r) => r.rooms);
}

/** Make a room and enter it: `{ name, password, maxPlayers, public, classic }` (classic: open to MTM2 itself through the server's gateway). */
export async function createRoom(context, { name, password = "", maxPlayers = 8, public: listed = true, classic = false, relay = false }) {
  const server = await roomServer(context);
  const me = await whoAmI(context);
  // With the relay capability declared the server makes a relay room unless told otherwise.
  const kind = server.caps?.includes(CAPS.CP3_RELAY) ? { relay: !!relay && !classic } : {};
  const { room } = await server.request("create", { name, maxPlayers, public: listed, ...(password ? { password } : {}), ...(classic ? { classic: true } : {}), ...kind });
  return attachRoom(context, server, room, me);
}

/** Enter a room by its code. */
export async function joinRoom(context, code, password = "") {
  const server = await roomServer(context);
  const me = await whoAmI(context);
  const { room } = await server.request("join", { room: String(code).trim().toUpperCase(), ...(password ? { password } : {}) });
  return attachRoom(context, server, room, me);
}

function attachRoom(context, server, room, me) {
  leaveNet(context);
  if (room.relay) {
    // A CP4 relay room: the game's own lobby and race protocol inside the relay, in CP4's layouts (docs/MULTIPLAYER.md
    // "Relay rooms"), as with a CP3/CP4 host over direct connect. Leaving tells the server too.
    const transport = createRelayTransport(server, room);
    const close = transport.close;
    transport.close = () => { close(); server.request("leave").catch(() => {}); };
    const session = createLegacySession({
      transport, me, profile: PROFILES.cp4,
      hasTrack: hasTrackIn(me),
      trackCrc: (sit) => context.assets.call("trackChecksum", { sit }),
    });
    const net = attach(context, "rooms", session, transport, me);
    // Its races play the trucks back as CP4 does (docs/CP4_EXE_ANALYSIS.md 18).
    net.cp4 = true;
    // The classic session knows no room: the Multiplayer screen shows the code and invite from here (`netRoom`).
    net.room = { code: room.code, name: room.name, relay: true };
    return net;
  }
  const session = createRoomSession({
    server, room, me,
    hasTrack: hasTrackIn(me),
    trackCrc: (sit) => context.assets.call("trackChecksum", { sit }),
  });
  return attach(context, "rooms", session, { name: room.name, close: () => {} }, me);
}

/**
 * The room a network game is in, or null for a classic game: the room session's own `state().room`, or, in a CP4 relay
 * room (which runs the classic session), the room as it was entered.
 */
export const netRoom = (net) => net?.session.state().room ?? net?.room ?? null;

/** An invite link to a room: this page with `?room=CODE&server=address`. */
export function inviteLink(context, code) {
  const url = new URL(globalThis.location?.href ?? "https://juanputrerasm.github.io/OpenMTM2/");
  url.search = "";
  url.hash = "";
  url.searchParams.set("room", code);
  if (context.netRooms?.typed) url.searchParams.set("server", context.netRooms.typed);
  return url.href;
}

/** The computer drivers the room's owner brings: `n` of them, each with a truck from this install. */
export function pickComputers(context, n) {
  const catalog = context.net?.catalog;
  const trucks = (catalog?.trucks ?? []).filter((t) => !t.hidden);
  if (!trucks.length || n <= 0) return [];
  const names = cpuNames(context.settings.aiNames);
  return Array.from({ length: n }, (_, i) => ({ name: names[i % names.length], truck: trucks[Math.floor(Math.random() * trucks.length)].file }));
}

// ---- Either kind ----

/** Whether this install has a track, by the catalogue as it is now (`net.refreshCatalog`). */
const hasTrackIn = (me) => (sit) => me.catalog.tracks.some((t) => t.file.toUpperCase() === String(sit).toUpperCase());

function attachClassic(context, transport, me) {
  leaveNet(context);
  const session = createLegacySession({
    transport, me,
    hasTrack: hasTrackIn(me),
    trackCrc: (sit) => context.assets.call("trackChecksum", { sit }),
  });
  return attach(context, "classic", session, transport, me);
}

function attach(context, kind, session, transport, me) {
  // `lastPrivate`: who sent the last private line, for a reply (/r, the race chat's Reply channel).
  const net = { kind, session, transport, log: [], name: transport.name, catalog: me.catalog, lastPrivate: null };
  const say = (line) => {
    net.log.push(line);
    if (net.log.length > LOG_LINES) net.log.splice(0, net.log.length - LOG_LINES);
    net.onLine?.(line);
  };
  session.on("chat", (c) => {
    // A muted player's lines are left out, in the lobby and in the race (game/chat.js).
    if (!c.own && isMuted(chatSettings(context.settings.net).muted, c.name)) return;
    if (c.private && !c.own) net.lastPrivate = { from: c.from, name: c.name };
    say({ from: c.from, name: c.name, text: c.text, priority: !!c.priority, private: !!c.private, team: !!c.team, quick: !!c.quick, own: !!c.own });
  });
  // `code` and `who` let the race announce a player leaving once (ui/race-chat.js).
  session.on("notice", (n) => say({ name: "", text: n.text, notice: true, code: n.code ?? null, who: n.name ?? null }));
  session.on("start", (e) => startNetRace(context, net, e));
  session.on("left", async ({ reason }) => {
    if (context.net !== net) return;
    context.net = null;
    net.stop();
    const text = reason === "removed" ? msg("You have been removed from the game.") : reason === "closed" ? msg("The room was closed.")
      : reason === "version" ? msg("The host runs a version of the game this one cannot play with.")
      : reason === "left" ? null : msg("The connection to the game was lost.");
    if (text) { const t = context.t ?? createStrings(); await showAlert(t, t(text)); }
    if (reason !== "left") context.router.go(kind === "rooms" && context.netRooms ? "rooms" : "net-connect", {}, { replace: true });
  });
  const pinger = setInterval(() => session.update(), 1000);
  // Archives were added or removed during the game: the list read again, and the others told whether we have the track now.
  net.refreshCatalog = async () => {
    me.catalog = net.catalog = await context.assets.call("catalog");
    session.recheckTrack();
    net.missing?.update();
  };
  // A download of the lobby's: the page's pictures and sounds are read again too, but not under a race.
  const racing = () => ["race", "replay"].includes(context.router?.stack.at(-1)?.name);
  let refreshDue = false;
  const refreshPage = async () => {
    refreshDue = racing();
    if (!refreshDue) await (await import("../ui/pod-refresh.js")).refreshAfterPodChange(context, { stay: "multiplayer" });
  };
  session.on("change", () => { if (refreshDue && !racing()) refreshPage().catch((err) => console.warn(err)); });
  net.missing = createLobbyMissing(context, net, { afterInstall: async () => { await net.refreshCatalog(); await refreshPage(); } });
  net.stop = () => { clearInterval(pinger); net.missing.dispose(); };
  context.net = net;
  if (session.setWeekend) followWeekend(context, net);
  return net;
}

/** Leave the network game, if any. */
export function leaveNet(context) {
  const net = context.net;
  if (!net) return;
  context.net = null;
  net.stop?.();
  net.session.leave();
}

/**
 * The host's choice on the Races screen (`context.raceConfig`: track, laps, weather) as the game's settings, sent to the
 * others when they changed (0x12 track, 0x16 laps, 0x1b weather; Random is -1).
 */
export async function applyRaceConfig(context) {
  const net = context.net, config = context.raceConfig;
  if (!net || !config || !net.session.isHost()) return;
  const game = net.session.state().game;
  const track = trackByKey(net.catalog.tracks, config.track);
  // The others are sent the file and the title: of two tracks of one file, the title says which.
  if (track && trackByTitle(net.catalog.tracks, game.track?.sit, game.track?.name) !== track) await net.session.setTrack({ sit: track.file, name: track.name });
  const laps = Math.max(1, Math.trunc(Number(config.laps) || track?.defaultLaps || 3));
  if (laps !== game.laps) net.session.setLaps(laps);
  const weather = config.weather === "random" ? -1 : Number(config.weather ?? 0);
  if (weather !== game.weather) net.session.setWeather(weather);
  // An extension mode (Hockey, Tag) in an online room; classic games, classic rooms and CP4 rooms (CP4's own protocol
  // has no mode to send) have none, and race the track.
  if (net.kind === "rooms" && !net.cp4 && !net.session.state().room?.classic) {
    const mode = track ? roomMode(config.gameMode, track) ?? "" : "";
    if (mode !== (game.mode ?? "")) net.session.setMode(mode);
  }
}

/** The mode a room plays: an extension the track takes, never one driven alone (Freestyle), which has no room. */
function roomMode(gameMode, track) {
  const mode = resolveGameMode(gameMode, track);
  return mode && !soloExtension(extensionById(mode)) ? mode : null;
}

/** Tell the others where this player is (the Status column), when in a network game. */
export function netLocation(context, location) {
  context.net?.session.setLocation(location);
}
export { LOCATION };

/**
 * The host's GO: start when every player is ready. Random weather is drawn from what the track allows. Returns an error
 * message, or null.
 */
/**
 * Why the host cannot start yet, or null: `{ text, args }`, `text` a tag. In order: no track; a player without the
 * track (they could not race on it); a player whose truck is not installed on the host's machine, unless Options,
 * Multiplayer allows that (`allowMissingTrucks`: the truck is then drawn as another); a player not Ready.
 * @param {ReturnType<ReturnType<typeof createRoomSession>["state"]>} st the session's state
 * @param {{ hasTruck?: (file: string) => boolean, allowMissingTrucks?: boolean }} [options]
 */
export function startProblem(st, { hasTruck = () => true, allowMissingTrucks = false, drag = true } = {}) {
  if (!st.game.track) return { text: msg("Choose a track on the Races screen first."), args: [] };
  const guests = st.players.filter((p) => !p.local && !p.computer);
  const lacking = guests.filter((p) => p.missingTrack);
  if (lacking.length) return { text: msg("Without the track: <<1>>. Choose a track everyone has."), args: [lacking.map((p) => p.name).join(", ")] };
  if (!allowMissingTrucks) {
    const odd = guests.filter((p) => p.truck && !hasTruck(p.truck));
    if (odd.length) return { text: msg("Trucks not installed here: <<1>>. They must choose another, or Options, Multiplayer can allow it."), args: [odd.map((p) => `${p.name} (${p.truck})`).join(", ")] };
  }
  // A drag weekend chosen for the room (game/events/net-weekend.js).
  if (st.weekend) {
    if (!drag) return { text: msg("A drag weekend needs a drag strip."), args: [] };
    if (weekendField(st.players.length, st.weekend.fill) < 2) return { text: msg("A drag weekend needs two trucks at least: wait for players or add computer trucks."), args: [] };
    return st.canStart ? null : { text: msg("Every player must be Ready."), args: [] };
  }
  // A mode that needs more trucks (Tag, Hockey: two at least) waits for players or computer trucks, as offline.
  const extension = extensionById(st.game.mode);
  const field = st.players.length + (Number(st.game.computers) || 0);
  if (extension?.minEntrants && field < extension.minEntrants) {
    return { text: msg("<<1>> needs <<2>> trucks at least: wait for players or add computer trucks."), args: [{ tag: extension.name }, extension.minEntrants] };
  }
  if (!st.canStart) return { text: msg("Every player must be Ready."), args: [] };
  return null;
}

/** A `startProblem` said in the player's language: an argument `{ tag }` is a string to translate (a mode's name). */
export const problemText = (t, problem) => t(problem.text, ...problem.args.map((a) => (a && typeof a === "object" ? t(a.tag) : a)));

export { catalogHasTruck };

/** Whether the room's track is a drag strip, where a drag weekend can be held. */
export const roomDragStrip = (net, st) => trackByTitle(net.catalog.tracks, st.game.track?.sit, st.game.track?.name)?.raceType === "drag";

export function netGo(context) {
  const net = context.net;
  if (!net) return msg("Not in a network game.");
  const s = net.session;
  if (!s.isHost()) { s.setReady(!s.state().players.find((p) => p.local).ready); return null; }
  const st = s.state();
  const problem = startProblem(st, { hasTruck: (file) => catalogHasTruck(net.catalog, file), allowMissingTrucks: !!context.settings.net?.allowMissingTrucks, drag: roomDragStrip(net, st) });
  if (problem) return problemText(context.t ?? createStrings(), problem);
  if (st.weekend) { beginWeekend(context); return null; }
  // Community Patch 4 2.0.52.4's Original Physics (packet 0x2a): the host's "CP4 collisions: Classic boxes", sent just
  // before the start (and to late joiners) by a session that speaks its layouts.
  s.setOriginalPhysics?.(context.settings.cp4Collision === "classic");
  const track = trackByTitle(net.catalog.tracks, st.game.track.sit, st.game.track.name);
  s.start({
    resolveWeather: () => resolveWeather("random", track?.weatherMask), computers: net.kind === "rooms" ? pickComputers(context, st.game.computers ?? 0) : [],
    // The owner's Wheels damage for the whole room (game/extensions/loader.js `looseWheelsFor`); a classic session has no such rule.
    wheels: net.kind === "rooms" ? { on: !!context.settings.looseWheels && context.settings.crashDamage !== false, repairS: Number(context.settings.looseWheelsRepairS ?? 8) } : null,
    // The owner's game rules for everyone (game/host-rules.js): physics, computer trucks, the mode's settings.
    rules: net.kind === "rooms" && !st.room?.classic ? hostRules(context.settings, st.game.mode || null, track ? { key: trackKey(track), raceType: track.raceType } : null) : null,
  });
  return null;
}

/** The race the host started: the race screen with the network's entrants and seating. */
async function startNetRace(context, net, e) {
  const catalog = net.catalog;
  const track = trackByTitle(catalog.tracks, e.sit, e.track?.name);
  if (!track) {
    const t = context.t ?? createStrings();
    await showAlert(t, t("You do not have this track: <<1>>.", e.track?.name ?? e.sit));
    net.session.raceLink()?.leave();
    return;
  }
  // A drag weekend's round: this machine's own pass of it, the one it watches, or nothing.
  if (e.weekend) {
    const params = await weekendRace(context, net, e, track);
    if (params) context.router.go("race", params, { replace: true });
    return;
  }
  const trucks = catalog.trucks.filter((t) => !t.hidden);
  const driver = currentDriver(await getProfiles(context));
  const mine = listedTruck(trucks, net.session.state().players.find((p) => p.local)?.truck)?.file ?? trucks[0]?.file;
  const entrants = e.entrants.map((x) => ({
    ...x,
    // A truck this install lacks is drawn as the player's own (the game shows its first truck).
    file: listedTruck(trucks, x.truck)?.file ?? mine,
    owned: x.local || (x.computer && e.host),
  }));
  context.router.go("race", {
    track, mode: track.raceType, laps: e.laps, difficulty: Number(net.session.state().game?.rules?.difficulty ?? context.settings.difficulty ?? 1), weather: e.weather,
    gameMode: net.kind === "rooms" && !net.cp4 ? roomMode(e.mode, track) : null,
    truck: mine, trucks, setup: { ...driver.garage }, opponents: [],
    net: {
      link: net.session.raceLink(), entrants, host: e.host, policy: net.cp4 ? "cp4" : net.kind === "rooms" ? "smooth" : "legacy",
      // A CP4 room sends a state each physics tick (the worker says when); OpenMTM2's rooms 20 a second; classic 4.
      rateHz: net.cp4 ? Infinity : net.kind === "rooms" ? 20 : 4,
      // A Parallel race's wall penalties (CP4 2.0.52.4's packet 0x2b): this machine's trucks' totals out, the others' in.
      penalties: net.session.sendPenalty ? {
        send: (vehicle, totalMs) => net.session.sendPenalty(vehicle, totalMs),
        on: (fn) => net.session.on("penalty", fn),
        known: () => net.session.penalties?.() ?? new Map(),
      } : null,
      // The room's Wheels damage rule, the owner's (rooms only).
      wheels: net.kind === "rooms" ? { on: !!net.session.state().game?.wheels, repairS: net.session.state().game?.wheelsRepairS ?? 8 } : null,
      // The owner's game rules (game/host-rules.js), applied over this player's settings for the race; a CP4 host's
      // Original Physics (packet 0x2a) is its "Classic boxes", for this race only and never kept.
      rules: (() => {
        const g = net.session.state().game, base = net.kind === "rooms" ? g?.rules ?? null : null;
        return g?.originalPhysics && !net.session.isHost?.() ? { ...(base ?? {}), cp4Collision: "classic" } : base;
      })(),
    },
  }, { replace: true });
}
