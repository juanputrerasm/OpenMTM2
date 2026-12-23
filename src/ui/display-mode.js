/*
  Fullscreen, and the game as an installed app (manifest.webmanifest).

  - A Fullscreen button where the browser can put the page fullscreen (desktop browsers, Android). Only a click or a
    tap can do it: a browser does not count a gamepad's press. On a phone it also turns the screen to landscape.
  - Installed desktop windows can still enter and leave page fullscreen. Installed phones omit the button.
  - A tip, once, in a phone's browser tab. An iPhone puts only videos fullscreen, so there it is the way: Share, then
    Add to Home Screen. On Android it offers the browser's own Install prompt.
*/
import { el } from "./dom.js";
import { saveSettings } from "../app/settings.js";

/** Opened from the Home Screen or as an installed app. */
export const isInstalled = (win = window) =>
  !!win.matchMedia?.("(display-mode: fullscreen), (display-mode: standalone)").matches || win.navigator.standalone === true;

/** The browser can put the page fullscreen (never on an iPhone). */
export const canFullscreen = (doc = document) => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);

export const fullscreenNow = (doc = document) => doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;

/** Puts the page full screen; true when it is. A refusal (no user gesture, or the browser will not) leaves the page as it is. */
export async function enterFullscreen(doc = document) {
  try {
    if (!fullscreenNow(doc)) await (doc.documentElement.requestFullscreen ?? doc.documentElement.webkitRequestFullscreen).call(doc.documentElement, { navigationUI: "hide" });
    // Landscape where the browser allows it (Android, in fullscreen); refused elsewhere, which is fine.
    try { await doc.defaultView?.screen?.orientation?.lock?.("landscape"); } catch { /* refused */ }
    return !!fullscreenNow(doc);
  } catch {
    return false;
  }
}

/** Leaves full screen; true when the browser accepted the request (or the page was not full screen). */
export async function exitFullscreen(doc = document) {
  try {
    if (fullscreenNow(doc)) await (doc.exitFullscreen ?? doc.webkitExitFullscreen).call(doc);
    return true;
  } catch {
    return false;
  }
}

export async function toggleFullscreen(doc = document) {
  if (fullscreenNow(doc)) await exitFullscreen(doc);
  else await enterFullscreen(doc);
}

/** The Fullscreen button, or null where it cannot work or is not needed. */
export function fullscreenButton(t, className) {
  if (!fullscreenNow(document) && (isInstalled() || !canFullscreen())) return null;
  const button = el("button", { class: className, onclick: () => toggleFullscreen() });
  const label = () => { button.textContent = fullscreenNow(document) ? t("Exit fullscreen") : t("Fullscreen"); };
  const onChange = () => {
    if (!button.isConnected) { document.removeEventListener("fullscreenchange", onChange); document.removeEventListener("webkitfullscreenchange", onChange); return; }
    label();
  };
  document.addEventListener("fullscreenchange", onChange);
  document.addEventListener("webkitfullscreenchange", onChange);
  label();
  return button;
}

/** The maximise box and the restore pair (OpenMetalCrush's window button, user 2026-12-14). */
const MAXIMISE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4.5" y="5.5" width="15" height="13" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="5.5" width="15" height="3" fill="currentColor"/></svg>';
const RESTORE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8.5 5.5h11v10" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="9.5" width="11" height="10" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4.5" y="9.5" width="11" height="2.5" fill="currentColor"/></svg>';

/** The window button: a box that puts the page full screen, the restore pair while it is; null where it cannot work. */
export function fullscreenToggle(t, className) {
  // Standalone desktop windows still support the Fullscreen API. Always allow
  // restoring an existing fullscreen session, including after changing screens.
  if (!fullscreenNow(document) && (!canFullscreen() || (isInstalled() && isPhone()))) return null;
  const button = el("button", { class: className, onclick: () => toggleFullscreen() });
  const show = () => {
    const full = !!fullscreenNow(document);
    button.classList.toggle("window-restore", full);
    button.innerHTML = full ? RESTORE_ICON : MAXIMISE_ICON;
    const label = full ? t("Windowed") : t("Fullscreen");
    button.title = label;
    button.setAttribute("aria-label", label);
  };
  const onChange = () => {
    if (!button.isConnected) { document.removeEventListener("fullscreenchange", onChange); document.removeEventListener("webkitfullscreenchange", onChange); return; }
    show();
  };
  document.addEventListener("fullscreenchange", onChange);
  document.addEventListener("webkitfullscreenchange", onChange);
  show();
  return button;
}

const isIphone = (nav = navigator) => /iPhone|iPod/.test(nav.userAgent);
const isPhone = (win = window) => !!win.matchMedia?.("(pointer: coarse)").matches && Math.min(win.screen.width, win.screen.height) < 600;

/**
 * The phone tip, once (`settings.installTipSeen`). The browser's install prompt is caught from the start, since it comes
 * only once and may come before the tip is shown.
 */
export function startInstallTip(context, win = window) {
  let prompt = null, banner = null, installButton = null;
  win.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event;
    if (installButton) installButton.hidden = false;
  });
  const t = (text) => context.t?.(text) ?? text;
  const close = () => {
    banner?.remove();
    banner = null;
    context.settings.installTipSeen = true;
    saveSettings(context.settings);
  };
  return function show() {
    if (banner || context.settings.installTipSeen || isInstalled(win) || !isPhone(win)) return;
    const iphone = isIphone(win.navigator);
    installButton = el("button", {
      class: "primary", hidden: !prompt,
      onclick: async () => { const asked = prompt; prompt = null; await asked?.prompt(); close(); },
    }, t("Install"));
    banner = el("div", { class: "install-tip", role: "note" },
      el("p", {}, iphone
        ? t("For fullscreen, add OpenMTM2 to your Home Screen: tap Share, then Add to Home Screen. The Home Screen copy keeps its own files, so install the game once more there.")
        : t("For fullscreen, install OpenMTM2 as an app, or tap Fullscreen in the menus.")),
      el("div", { class: "install-tip-actions" }, iphone ? null : installButton, el("button", { onclick: close }, t("Close"))));
    win.document.body.append(banner);
  };
}
