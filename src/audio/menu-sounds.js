/*
  Menu interface sounds from UI.POD. An ordinary button uses CONOPTUP. A button can select a
  specific sound with data-menu-sound, including "none". One listener covers modern controls
  and the classic skin's invisible hotspots.
*/
export function playMenuSound(audio, settings, name, gain = 0.6) {
  if (!audio || settings.sound?.muted || !name || name === "none") return;
  audio.resume();
  audio.play(name, { gain });
}

const buttonFor = (node) => node?.closest?.("button:not(:disabled), .stage-hotspot:not(:disabled)");

/** The sound a press of `node` makes, as a click of it does: null for a control that is not a button. */
export function menuSoundFor(node) {
  const button = buttonFor(node);
  return button ? button.dataset.menuSound ?? "CONOPTUP" : null;
}

export function attachMenuSounds(doc, audio, settings) {
  let held = null;
  let cancelled = null;
  const onDown = (e) => {
    audio.resume();
    if (e.button !== 0) return;
    cancelled = null;
    const button = buttonFor(e.target);
    held = button ? { button, id: e.pointerId } : null;
    if (button) playMenuSound(audio, settings, menuSoundFor(button));
  };
  const onOut = (e) => {
    if (!held || held.id !== e.pointerId || !held.button.contains(e.target) || held.button.contains(e.relatedTarget)) return;
    if (e.buttons & 1) {
      cancelled = held.button;
      playMenuSound(audio, settings, "SILVRON");
    }
    held = null;
  };
  const release = (e) => { if (held?.id === e.pointerId) held = null; };
  const onClick = (e) => {
    // A cancelled pointer gesture must not suppress keyboard or gamepad actions.
    if (!e.detail) return;
    // Browsers still synthesize a click if the pointer returns before release.
    if (cancelled && buttonFor(e.target) === cancelled) {
      cancelled = null;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
  };
  const listeners = { pointerdown: onDown, pointerout: onOut, pointerup: release, pointercancel: release, click: onClick };
  for (const [type, fn] of Object.entries(listeners)) doc.addEventListener(type, fn, true);
  return () => {
    for (const [type, fn] of Object.entries(listeners)) doc.removeEventListener(type, fn, true);
  };
}
