import test from "node:test";
import assert from "node:assert/strict";
import { attachMenuSounds } from "../src/audio/menu-sounds.js";

test("moving between menu buttons is silent and activating one plays its own sound once", () => {
  const played = [];
  const doc = new EventTarget();
  const detach = attachMenuSounds(doc, { resume() {}, play(name) { played.push(name); } }, {});
  for (const menuSound of [undefined, "GOOFF", "none"]) {
    doc.closest = () => doc;
    doc.dataset = { menuSound };
    for (const type of ["pointerover", "mouseover", "pointermove", "mousemove", "focus", "pointerout", "pointerover", "pointerup", "click"]) doc.dispatchEvent(new Event(type));
    assert.equal(played.length, 0);
    doc.dispatchEvent(new Event("pointerdown"));
    doc.dispatchEvent(new Event("pointerup"));
    assert.equal(played.length, 0);
    doc.dispatchEvent(new CustomEvent("click", { detail: 1 }));
    assert.deepEqual(played.splice(0), menuSound === "none" ? [] : [menuSound ?? "CONOPTUP"]);
  }
  detach();
});
