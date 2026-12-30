/*
  An online room's Drag Weekend (game/events/net-weekend.js, run by app/net-weekend.js): the drivers, the
  bracket, and what this player can do now: get ready for the next pass, choose what to watch, or, for the
  room's owner, start the round and end the weekend. Drawn on the plain stage, as the offline one.
*/
import { el } from "../dom.js";
import { frame } from "../frame.js";
import { bracketTable, driversTable, seconds } from "../drag-tables.js";
import { roundName } from "../../game/events/drag-event.js";
import { driverOf, nextRacers, openPairings, picksLane, weekendRunning } from "../../game/events/net-weekend.js";
import { endWeekend, startWeekendRound, waitingFor, watchedPairing } from "../../app/net-weekend.js";
import { leaveNet, LOCATION, netLocation } from "../../app/net.js";
import { msg } from "../../game/strings.js";
import { showConfirm } from "../dialogs.js";

const LANES = [msg("left"), msg("right")];

export default async function mount(container, context) {
  const { t } = context, net = context.net;
  if (!net || !weekendRunning(net.session.state().weekend)) { context.router.go(net ? "multiplayer" : "net-connect", {}, { replace: true }); return {}; }
  const session = net.session;
  netLocation(context, LOCATION.MULTIPLAYER);
  session.setReady(false);
  const ui = await frame(container, context, { title: msg("Drag Weekend"), bar: "none", regions: { main: [20, 62, 600, 404] } });
  const panel = ui.regions.main;
  panel.classList.add("drag-event");
  const head = el("p", { class: "drag-event-head" }), note = el("p", { class: "drag-event-note" });
  const body = el("div", { class: "drag-event-body" }), actions = el("div", { class: "screen-actions drag-event-actions" });
  panel.append(head, note, body, actions);
  const button = (label, onclick, cls = null, disabled = false) => el("button", { class: cls, "data-menu-sound": "STARTOFF", onclick, disabled }, label);

  function show() {
    const st = session.state(), weekend = st.weekend;
    if (!weekendRunning(weekend)) { context.router.go("multiplayer", {}, { replace: true }); return; }
    const { event } = weekend, me = driverOf(weekend, st.self), mine = (i) => i === me;
    const name = (i) => event.drivers[i].name;
    const strip = event.strip.name;
    const leave = button(t("Disconnect"), async () => {
      if (event.phase !== "done" && me >= 0 && !await showConfirm(t, t("Leave the room? You are then out of the drag weekend."))) return;
      leaveNet(context);
      context.router.go(context.netRooms?.server.alive ? "rooms" : "net-connect", {}, { replace: true });
    });
    const end = st.isHost ? button(t("End weekend"), async () => { if (await showConfirm(t, t("End the drag weekend for everyone?"))) endWeekend(context); }, null, st.racing || !!st.round) : null;
    if (event.phase === "qualifying") {
      body.replaceChildren(
        el("p", {}, t("Everybody runs one pass at the same time, alone, in the lane they like. The elapsed times are the seeding for the bracket.")),
        event.drivers.some((_, i) => weekend.members[i] === null) ? el("p", { class: "muted" }, t("A computer truck runs beside you: its time is the weekend's baseline, which the computer drivers' own times come from.")) : "",
        el("ul", {}, ...event.drivers.map((d) => el("li", {}, d.player ? d.name : `${d.name} (${t("Computer")})`))));
    } else body.replaceChildren(driversTable(event, net.catalog.trucks, t, mine), bracketTable(event, t, { mine }));
    if (event.phase === "done") {
      head.textContent = t("<<1>>: <<2>> wins the drag weekend", strip, name(event.winner));
      note.textContent = "";
      actions.replaceChildren(st.isHost ? button(t("Continue"), () => endWeekend(context), "primary")
        : button(t("Continue"), () => { net.weekendSeen = true; context.router.go("multiplayer", {}, { replace: true }); }, "primary"));
      return;
    }
    head.textContent = event.phase === "qualifying" ? t("<<1>>: qualifying, <<2>> drivers", strip, event.drivers.length) : `${strip}: ${roundName(event, event.round, t)}`;
    if (st.round || st.racing) {
      const done = new Set(st.round?.done ?? []);
      const running = (weekend.heat?.seats ?? []).filter((_, k) => !done.has(k + 1)).map(name);
      note.textContent = running.length ? t("On the strip: <<1>>", running.join(", ")) : "";
      actions.replaceChildren(leave);
      return;
    }
    const open = openPairings(weekend), racers = nextRacers(weekend), racing = racers.includes(me);
    const pairing = open.find((p) => p.drivers.includes(me)) ?? null;
    const local = st.players.find((p) => p.local);
    const waiting = waitingFor(st);
    note.textContent = [
      pairing ? t("You race <<1>>.", name(pairing.drivers.find((i) => i !== me))) : "",
      pairing?.lanes ? t("Your lane: <<1>>.", t(LANES[pairing.lanes[pairing.drivers.indexOf(me)]])) : pairing && pairing.chooser !== me ? t("Your rival picks the lane.") : "",
      me >= 0 && event.drivers[me].best !== null ? t("Your best pass: <<1>> s.", seconds(event.drivers[me].best)) : "",
      waiting.length ? t("Not ready: <<1>>.", waiting.join(", ")) : "",
    ].filter(Boolean).join(" ");
    // The owner's button starts the round; the others' says they are ready. Who picks a lane has one for each.
    const go = (lane) => (st.isHost ? () => { session.setReady(true, lane); startWeekendRound(context); } : () => session.setReady(true, lane));
    const blocked = st.isHost && waiting.length > 0;
    const label = st.isHost ? [msg("Start: left lane"), msg("Start: right lane"), msg("Start the round")] : [msg("Ready: left lane"), msg("Ready: right lane"), msg("Ready")];
    const act = !st.isHost && !racing ? [] : !st.isHost && local?.ready ? [button(t("Not Ready"), () => session.setReady(false))]
      : racing && picksLane(weekend, st.self) ? [button(t(label[0]), go(0), "primary", blocked), button(t(label[1]), go(1), "primary", blocked)]
        : [button(t(label[2]), go(-1), "primary", blocked)];
    // Who does not race picks what they watch.
    const watch = racing || !open.length ? null : el("select", { "aria-label": t("Watch"), onchange: (e) => { net.watch = e.target.value === "" ? null : Number(e.target.value); } },
      el("option", { value: "", selected: watchedPairing(net, weekend) === null }, t("Watch nothing")),
      ...open.map((p) => el("option", { value: p.pair, selected: watchedPairing(net, weekend) === p.pair }, t("Watch <<1>> against <<2>>", name(p.drivers[0]), name(p.drivers[1])))));
    actions.replaceChildren(...[...act, watch, end, leave].filter(Boolean));
  }
  const off = session.on("change", show);
  show();
  return { unmount() { off(); ui.unmount?.(); } };
}
