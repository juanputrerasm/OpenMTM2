/* The Start screen follows its four switches: the web page, the demo, the Monster Manual (ui/screens/manual.js) and Driver Check-in. */
import { el } from "../dom.js";
import { buttonArt, frame, setButtonArt } from "../frame.js";
import { goDemo } from "../../app/flow.js";
import { msg } from "../../game/strings.js";

export default async function mount(container, context) {
  const ui = await frame(container, context, {
    title: msg("OpenMTM2"), plainTitle: true, backdrop: "START", bar: "start", scene: "start",
    regions: { main: [24, 120, 592, 260] }, modernRegions: { main: [24, 398, 592, 40] },
  });
  const { t } = context;
  if (ui.classic) {
    const stage = ui.regions.main.parentElement;
    ui.regions.main.remove();
    if (ui.art) {
      const help = el("button", { class: "start-help", title: t("Help"), "aria-label": t("Help"), onclick: () => joke(t, stage) }, "?");
      setButtonArt(help, await buttonArt(context.assets, "HELPBTN", 20));
      const pods = ui.utilities.firstElementChild;
      pods.classList.add("start-pods");
      stage.append(pods);
      ui.utilities.prepend(help);
    }
  } else {
    ui.regions.main.append(el("div", { class: "screen-actions menu start-actions" },
      el("button", { onclick: () => window.open("https://mtm2.com/", "_blank", "noopener") }, t("Web Page")),
      el("button", { "data-menu-sound": "STARTOFF", onclick: () => goDemo(context) }, t("Monster Demo")),
      el("button", { "data-menu-sound": "STARTOFF", onclick: () => context.router.go("manual") }, t("Monster Manual")),
      el("button", { class: "primary", "data-menu-sound": "STARTOFF", onclick: () => context.router.go("drivers") }, t("Driver Check-in"))));
    ui.regions.main.after(photoCredit(t));
  }
  return { unmount: ui.unmount };
}

/** The credit CC BY-SA 2.0 asks for beside the modern skin's background photo (assets/start-background.webp). */
function photoCredit(t) {
  const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text);
  return el("p", { class: "stage-credit" },
    `${t("Photo:")} `, link("https://www.flickr.com/photos/fortes/222692658/", "Untitled"),
    ` ${t("by")} `, link("https://www.flickr.com/photos/fortes/", "Filipe Fortes"),
    `, ${t("modified")}, `, link("https://creativecommons.org/licenses/by-sa/2.0/", "CC BY-SA 2.0"));
}

// The original gag is a local dialog. It never reads or reports a real file.
function joke(t, stage) {
  const check = el("input", { type: "checkbox", checked: true });
  const details = el("fieldset", {}, el("legend", {}, t("Debugging information")),
    el("div", { class: "inset" }, t("Have juan increase box count!")),
    el("div", {}, t("File"), el("span", { class: "inset" }, "D:\\METAL\\CRUSH2\\core\\Simobj.c")),
    el("div", {}, t("Line"), el("span", { class: "inset" }, "5576"), t("ErrorCode"), el("span", { class: "inset" })));
  check.onchange = () => { details.hidden = !check.checked; };
  const dialog = el("dialog", { class: "start-error", "aria-label": t("Error") },
    el("strong", {}, t("Error")),
    el("p", { class: "inset" }, t("Anay Unexpecteday Erroray Ashay Occurreday. Ethay Equestedray actionay annotcay ebay ompletedcay.")),
    el("div", {}, el("label", {}, check, t("Show Details")), el("button", { autofocus: true, onclick: () => dialog.close() }, t("Close"))),
    details);
  dialog.onclose = () => dialog.remove();
  stage.append(dialog);
  dialog.showModal();
}
