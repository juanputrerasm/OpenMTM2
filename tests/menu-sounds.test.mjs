import test from "node:test";
import assert from "node:assert/strict";
import { attachMenuSounds } from "../src/audio/menu-sounds.js";

test("menu hover is silent and each press sounds once before release", () => {
  const played = [];
  const doc = new EventTarget();
  const detach = attachMenuSounds(doc, { resume() {}, play(name) { played.push(name); } }, {});
  for (const menuSound of [undefined, "GOOFF", "RADIOOFF", "none"]) {
    doc.closest = () => doc;
    doc.dataset = { menuSound };
    for (const type of ["pointerover", "mouseover", "pointermove", "mousemove", "focus", "pointerout", "pointerover", "pointerup", "click"]) doc.dispatchEvent(new Event(type));
    assert.equal(played.length, 0);
    doc.dispatchEvent(Object.assign(new Event("pointerdown"), { button: 0 }));
    assert.deepEqual(played, menuSound === "none" ? [] : [menuSound ?? "CONOPTUP"]);
    doc.dispatchEvent(new Event("pointerup"));
    doc.dispatchEvent(new CustomEvent("click", { detail: 1 }));
    assert.deepEqual(played.splice(0), menuSound === "none" ? [] : [menuSound ?? "CONOPTUP"]);
  }
  detach();
});

test("ignition plays on press and dragging outside plays the cancellation sound once", () => {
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
  assert.deepEqual(played, ["ROUNDON", "SILVRON"]);
  doc.dataset = {};
  send("pointerdown");
  send("pointercancel");
  send("pointerout");
  assert.deepEqual(played, ["ROUNDON", "SILVRON", "CONOPTUP"]);
  detach();
});

test("dragging off a menu button cancels even a click back inside until a new press", () => {
  const doc = new EventTarget();
  doc.closest = () => doc;
  doc.contains = (node) => node === doc;
  doc.dataset = {};
  const played = [];
  const detach = attachMenuSounds(doc, { resume() {}, play(name) { played.push(name); } }, {});
  let actions = 0;
  doc.addEventListener("click", () => actions++);
  const send = (type) => doc.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, button: 0, buttons: 1 }));
  const click = () => doc.dispatchEvent(new CustomEvent("click", { detail: 1 }));
  send("pointerdown");
  assert.equal(actions, 0);
  send("pointerout");
  send("pointerover");
  send("pointerup");
  click();
  assert.equal(actions, 0);
  assert.deepEqual(played, ["CONOPTUP", "SILVRON"]);
  send("pointerdown");
  send("pointerup");
  click();
  assert.equal(actions, 1);
  assert.deepEqual(played, ["CONOPTUP", "SILVRON", "CONOPTUP"]);
  detach();
});
