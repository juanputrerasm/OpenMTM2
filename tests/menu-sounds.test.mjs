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

test("ignition plays on press and only dragging outside while held ticks", () => {
  const played = [];
  const doc = new EventTarget();
  doc.dataset = { menuSound: "ROUNDON" };
  doc.closest = () => doc;
  doc.contains = (node) => node === doc;
  const detach = attachMenuSounds(doc, { resume() {}, play(name) { played.push(name); } }, {});
  const send = (type, relatedTarget = null) => doc.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, button: 0, buttons: 1, relatedTarget }));
  send("pointerdown");
  send("pointerout", doc);
  assert.deepEqual(played, ["ROUNDON"]);
  send("pointerout");
  send("pointerout");
  send("pointerup");
  doc.dispatchEvent(new CustomEvent("click", { detail: 1 }));
  assert.deepEqual(played, ["ROUNDON", "MOUSEON"]);
  doc.dataset = {};
  send("pointerdown");
  send("pointercancel");
  send("pointerout");
  assert.equal(played.length, 2);
  detach();
});
