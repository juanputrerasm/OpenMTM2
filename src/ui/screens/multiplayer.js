/*
  The Multiplayer Screen (MONSTER_EXE_ANALYSIS.md 14.3, dialog 7306): the players with their
  level, truck, latency and status, the messages, and a line to send one to everyone or to one
  player. GO starts the race for the host; for the others it is Ready. The host picks the track,
  laps and weather on the Races screen.

  Classic skin: the game's NETWORK.BMP, its lists and buttons where the art has them.

  An online room adds its code and invite link (a CP4 relay room too, though it runs the classic
  session), and a room session (state().kind "rooms") for its owner the computer opponents; the
  owner (the host in a classic game) can remove a player.
*/
import { el } from "../dom.js";
import { playMenuSound } from "../../audio/menu-sounds.js";
import { buttonArt, setButtonArt, frame, uiImageUrl } from "../frame.js";
import { applyRaceConfig, catalogHasTruck, problemText, inviteLink, leaveNet, netGo, netLocation, netRoom, roomDragStrip, startProblem, LOCATION } from "../../app/net.js";
import { statusText, latencyMs, latencyText, skillText, versionText } from "../../net/legacy-session.js";
import { WEEKEND_FILLS } from "../../game/events/net-weekend.js";
import { weatherName } from "../../game/weather.js";
import { extensionById } from "../../game/extensions/loader.js";
import { msg } from "../../game/strings.js";
import { showConfirm, showPrompt } from "../dialogs.js";
import { chatSettings, isMuted, setMuted } from "../../game/chat.js";
import { saveSettings } from "../../app/settings.js";
import { listedTruck, truckStem } from "../../shared/truck-files.js";

export default async function mount(container, context) {
  const { t } = context;
  const net = context.net;
  if (!net) { context.router.go("net-connect", {}, { replace: true }); return {}; }
  const session = net.session;
  netLocation(context, LOCATION.MULTIPLAYER);
  // The host's track, laps and weather from the Races screen.
  applyRaceConfig(context).catch((err) => console.warn(err));
  const truckName = (file) => listedTruck(net.catalog.trucks, file)?.name ?? truckStem(file);

  const playerList = el("table", { class: "results net-players" });
  const messages = el("table", { class: "results net-messages" });
  const sendTo = el("select", { "aria-label": t("Send to"), class: "net-send-to" });
  const priorityBox = el("input", { type: "checkbox", "aria-label": t("High priority"), title: t("High priority"), class: "net-private" });
  const entry = el("input", { type: "text", maxlength: 81, "aria-label": t("Message"), class: "net-entry", autocomplete: "off" });
  const sendButton = el("button", { class: "net-send", "aria-label": t("Send") }, t("Send"));
  const info = el("div", { class: "net-game-info" });
  const goButton = el("button", { class: "net-go", "data-menu-sound": "GOOFF" });
  const disconnect = el("button", { class: "net-disconnect", "data-menu-sound": "STARTOFF" }, t("Disconnect"));
  const connect = el("button", { class: "net-connect-button", disabled: true }, t("Connect"));
  let goArt, readyArt = null, notReadyArt = null;
  // In a room (any kind, CP4 relay rooms included); `roomSession`: the room session, with its computer opponents.
  const rooms = !!netRoom(net);
  const roomSession = session.state().kind === "rooms";
  // An online room's extras: its code with the invite link, and the owner's computer opponents.
  const inviteButton = el("button", { class: "net-small", title: t("Copy a link that opens this room") }, t("Copy invite"));
  inviteButton.addEventListener("click", async () => {
    const link = inviteLink(context, netRoom(net).code);
    try { await navigator.clipboard.writeText(link); addLine({ name: "", text: t("Invite link copied."), notice: true }); } catch { await showPrompt(t, t("The invite link:"), link); }
  });
  const computers = el("select", { class: "net-small", "aria-label": t("Computer opponents") }, ...Array.from({ length: 8 }, (_, n) => el("option", { value: n }, String(n))));
  computers.addEventListener("change", () => session.setComputers(Number(computers.value)));
  // The owner's drag weekend for the room, on a drag strip (game/events/net-weekend.js).
  const fillText = (fill) => (fill ? t("<<1>> trucks", fill) : t("people only"));
  const weekend = el("select", { class: "net-small", "aria-label": t("Drag weekend") }, el("option", { value: "" }, t("Off")), ...WEEKEND_FILLS.map((n) => el("option", { value: n }, fillText(n))));
  weekend.addEventListener("change", () => session.setWeekend(weekend.value === "" ? null : { fill: Number(weekend.value) }));
  const kickButton = (p) => {
    const b = el("button", { class: "net-kick", title: t("Remove <<1>> from the game", p.name), "aria-label": t("Remove <<1>>", p.name) }, "✕");
    b.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (await showConfirm(t, t("Remove <<1>> from the game?", p.name))) session.kick(p.dpid);
    });
    return b;
  };

  // The track and trucks of this game that are not here, and what mtm2.com has of them (app/lobby-missing.js).
  const missingText = el("span", { class: "net-missing-text" });
  const missingButton = el("button", { onclick: async () => (await import("../missing-dialog.js")).openMissingDialog(context, net.missing) }, t("Get them"));
  const missingLine = el("div", { class: "net-missing", hidden: true }, missingText, missingButton);
  function showMissing() {
    const rows = net.missing?.rows() ?? [];
    missingLine.hidden = !rows.length;
    const names = rows.map((row) => row.item?.name ?? row.name).join(", ");
    missingText.textContent = rows.length ? t("You don't have: <<1>>", names) : "";
    missingText.title = names;
  }

  /** Mute or unmute a player's lines, here and in the race (game/chat.js); kept in the settings. */
  const muteButton = (p) => {
    const muted = isMuted(chatSettings(context.settings.net).muted, p.name);
    const label = t(muted ? msg("Unmute <<1>>") : msg("Mute <<1>>"), p.name);
    const b = el("button", { class: `net-mute${muted ? " on" : ""}`, title: label, "aria-label": label, "aria-pressed": String(muted) }, muted ? "🔇" : "🔈");
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      context.settings.net = { ...context.settings.net, muted: setMuted(chatSettings(context.settings.net).muted, p.name, !muted) };
      saveSettings(context.settings);
      addLine({ name: "", text: t(muted ? msg("<<1>> is no longer muted.") : msg("<<1>> is muted."), p.name), notice: true });
      showPlayers();
    });
    return b;
  };

  function showPlayers() {
    const st = session.state();
    playerList.replaceChildren(
      el("thead", {}, el("tr", {}, ...[msg("Player"), msg("Level"), msg("Truck"), msg("Latency"), msg("Status")].map((h) => el("th", {}, t(h))))),
      el("tbody", {}, ...st.players.map((p) => el("tr", { class: p.local ? "selected" : null },
        el("td", { title: p.classicClient ? t("Playing the original Monster Truck Madness 2") : null },
          st.isHost && !p.local && !p.computer ? kickButton(p) : null,
          !p.local && !p.computer ? muteButton(p) : null,
          `${p.name}${p.isHost ? ` (${rooms ? t("Owner") : t("Host")})` : ""}${p.computer ? ` (${t("Computer")})` : ""}${p.classicClient ? ` (${t("Classic")})` : ""}${versionText(p.version)}`),
        el("td", {}, t(skillText(p.skill))),
        el("td", {}, `${truckName(p.truck)}${p.truck && !p.computer && !catalogHasTruck(net.catalog, p.truck) ? ` (${t("not installed")})` : ""}`),
        el("td", {}, context.settings.net?.latencyDisplay === false ? "" : latencyMs(p) === null ? t(latencyText(p)) : `${t(latencyText(p))} (${latencyMs(p)} ms)`),
        el("td", {}, `${t(statusText(p))}${p.missingTrack ? ` (${t("no track")})` : p.otherVersion ? ` (${t("other version")})` : ""}`),
      ))),
    );
    const chosen = sendTo.value;
    sendTo.replaceChildren(el("option", { value: "" }, t("Everyone")),
      ...st.players.filter((p) => !p.local && !p.computer).map((p) => el("option", { value: p.dpid, selected: String(p.dpid) === chosen }, p.name)));
    const g = st.game;
    if (roomSession) computers.value = String(g.computers ?? 0);
    const strip = !!st.canWeekend && (roomDragStrip(net, st) || !!st.weekend);
    weekend.value = st.weekend ? String(st.weekend.fill) : "";
    const room = netRoom(net);
    info.replaceChildren(
      room ? el("div", {}, el("strong", {}, `${t("Room")} `), room.code, room.locked ? " 🔒" : "", room.classic ? ` (${t("Classic")})` : "", " ", inviteButton) : "",
      el("div", {}, el("strong", {}, `${t("Track")}: `), g.track?.name ?? (st.isHost ? t("choose one on the Races screen") : t("not chosen yet"))),
      el("div", {}, el("strong", {}, `${t(g.mode ? extensionById(g.mode)?.length?.label ?? "Length" : "Laps")}: `), String(g.laps), "  ", el("strong", {}, `${t("Weather")}: `), g.weather < 0 ? t("Random") : weatherName(g.weather, t)),
      g.mode ? el("div", {}, el("strong", {}, `${t("Mode")}: `), t(extensionById(g.mode)?.name ?? g.mode)) : "",
      strip && (st.isHost || st.weekend) ? el("div", {}, el("strong", {}, `${t("Drag weekend")}: `), st.isHost ? weekend : fillText(st.weekend.fill)) : "",
      roomSession && !st.room.classic && !st.weekend ? el("div", {}, el("strong", {}, `${t("Computers")}: `), st.isHost ? computers : String(g.computers ?? 0)) : "",
    );
    const me = st.players.find((p) => p.local);
    goButton.textContent = st.isHost ? t("GO") : me?.ready ? t("Not Ready") : t("Ready");
    // What stops the start, said on the button (app/net.js `startProblem`): a missing track or truck, or a player not Ready.
    const problem = st.isHost ? startProblem(st, { hasTruck: (file) => catalogHasTruck(net.catalog, file), allowMissingTrucks: !!context.settings.net?.allowMissingTrucks, drag: roomDragStrip(net, st) }) : null;
    goButton.title = st.isHost ? (problem ? problemText(t, problem) : t("Start the race")) : "";
    goButton.classList.toggle("blocked", st.isHost && !!problem);
    if (ui?.art) {
      goButton.disabled = st.isHost && !!problem;
      setButtonArt(goButton, st.isHost ? goArt : me?.ready ? notReadyArt : readyArt);
    }
  }
  function addLine(line) {
    const body = messages.tBodies[0] ?? messages.appendChild(el("tbody"));
    body.append(el("tr", { class: line.notice ? "net-notice" : line.priority ? "net-priority" : line.private ? "net-private-line" : null },
      el("td", {}, line.notice ? "" : line.private && !line.own ? `${line.name} (${t("private")})` : line.team ? `${line.name} (${t("team")})` : line.name),
      el("td", {}, line.text)));
    while (body.rows.length > 60) body.deleteRow(0);
    messages.parentElement?.scrollTo?.({ top: 1e6 });
  }
  messages.append(el("thead", {}, el("tr", {}, el("th", {}, t("Received From")), el("th", {}, t("Messages")))), el("tbody"));
  for (const line of net.log) addLine(line);
  net.onLine = addLine;

  const send = () => {
    const text = entry.value.trim();
    if (!text) return;
    const to = sendTo.value ? Number(sendTo.value) : null;
    session.chat(text, to, priorityBox.checked);
    if (ui.art) sendButton.disabled = true;
    entry.value = "";
  };
  sendButton.addEventListener("click", send);
  entry.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });

  goButton.addEventListener("click", () => {
    const error = netGo(context);
    if (error) addLine({ name: "", text: t(error), notice: true });
  });
  disconnect.addEventListener("click", () => {
    leaveNet(context);
    // Out of a room, back to the server's list; out of a classic game, to Connect.
    context.router.go(rooms && context.netRooms?.server.alive ? "rooms" : "net-connect", {}, { replace: true });
  });
  const off = session.on("change", showPlayers);
  const offMissing = net.missing?.subscribe(() => { showMissing(); showPlayers(); });

  const ui = await frame(container, context, {
    title: net.name || msg("Multiplayer"), backdrop: "NETWORK", bar: "net", current: "multi",
    regions: {
      // The game's CB Radio (voice chat) is not offered: `radioCover` hides the button its art paints.
      players: [33, 116, 573, 66], info: [380, 53, 226, 46], radioCover: [30, 189, 96, 26], missing: [30, 189, 396, 26], connect: [432, 192, 87, 20], disconnect: [520, 192, 87, 20],
      messages: [33, 236, 573, 94], sendTo: [33, 372, 150, 20], private: [188, 373, 20, 20], entry: [211, 372, 334, 20], send: [551, 373, 55, 20],
      go: [508, 410, 115, 40],
    },
    modernRegions: {
      players: [24, 64, 592, 120], info: [24, 190, 592, 40], missing: [24, 236, 370, 26], connect: [400, 236, 100, 26], disconnect: [506, 236, 110, 26],
      // The send row ends where Races' last row does (y 376), as every screen's content (OpenMetalCrush's, user 2026-12-14).
      messages: [24, 268, 592, 74], sendTo: [24, 348, 150, 28], private: [178, 348, 28, 28], entry: [210, 348, 330, 28], send: [544, 348, 72, 28],
      go: [520, 408, 96, 44],
    },
  });
  if (ui.art) {
    const [check, badge] = await Promise.all(["STDCHECK", "WARNICON"].map((name) => uiImageUrl(context.assets, name)));
    if (check) {
      priorityBox.classList.add("net-check-art");
      priorityBox.style.backgroundImage = `url(${check})`;
    }
    if (badge) {
      messages.classList.add("net-badges");
      messages.style.setProperty("--priority-badge", `url(${badge})`);
    }
    priorityBox.addEventListener("change", () => playMenuSound(context.menuAudio, context.settings, priorityBox.checked ? "CHECKON" : "CHECKOFF"));
    [readyArt, notReadyArt, goArt] = await Promise.all(["READYBTN", "NREDYBTN", "GOBTN"].map((name) => buttonArt(context.assets, name)));
    await Promise.all([[connect, "CONBTN"], [disconnect, "DSCONBTN"], [sendButton, "SENDBTN"]].map(async ([button, name]) => {
      setButtonArt(button, await buttonArt(context.assets, name, 20));
    }));
    sendButton.disabled = true;
    entry.addEventListener("input", () => { sendButton.disabled = !entry.value.trim(); });
  }
  // The classic art's CB Radio button, painted over with the plain backdrop beside it (100 px to its right).
  const cover = ui.regions.radioCover;
  if (ui.art) {
    const art = await uiImageUrl(context.assets, "NETWORK");
    Object.assign(cover.style, { backgroundImage: `url(${art})`, backgroundSize: "640px 480px", backgroundPosition: "-130px -189px" });
    cover.classList.add("net-radio-cover");
  } else cover.hidden = true;
  for (const [region, node] of [["players", playerList], ["info", info], ["missing", missingLine], ["connect", connect], ["disconnect", disconnect], ["messages", messages], ["sendTo", sendTo], ["private", priorityBox], ["entry", entry], ["send", sendButton], ["go", goButton]]) {
    ui.regions[region].classList.add("net-region");
    ui.regions[region].append(node);
  }
  container.querySelector(".stage")?.classList.add("net-lobby");
  showPlayers();
  showMissing();
  return {
    unmount() {
      off();
      offMissing?.();
      if (net.onLine === addLine) net.onLine = null;
      ui.unmount?.();
    },
  };
}
