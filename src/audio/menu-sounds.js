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

/** The sound a press of `node` makes, as a click of it does: null for a control that is not a button. */
export function menuSoundFor(node) {
  const button = node?.closest?.("button:not(:disabled), .stage-hotspot:not(:disabled)");
  return button ? button.dataset.menuSound ?? "CONOPTUP" : null;
}

export function attachMenuSounds(doc, audio, settings) {
  const onDown = () => audio.resume();
  // Only a completed pointer click makes a sound. Gamepad navigation plays
  // its own sound before invoking click() with a zero click count.
  const onClick = (e) => {
    if (!e.detail) return;
    const name = menuSoundFor(e.target);
    if (name) playMenuSound(audio, settings, name);
  };
  doc.addEventListener("pointerdown", onDown);
  doc.addEventListener("click", onClick, true);
  return () => {
    doc.removeEventListener("pointerdown", onDown);
    doc.removeEventListener("click", onClick, true);
  };
}
