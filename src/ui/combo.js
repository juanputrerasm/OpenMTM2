/*
  A combo box (OpenMetalCrush's `Ui::combo`, user 2026-12-14): a text box whose list drops just under it, as every
  other list does. With `filter` the typed text narrows the list to the entries holding every word, and the entry kept
  shows faded until something is typed. Up and Down move the highlight, Enter or a click picks, Escape or a click
  elsewhere closes it.

  The list is laid on the menu's stage (not in the control's own panel, which clips), so it scales with the stage.
*/
import { el } from "./dom.js";

/** The rows shown for `typed`: every entry, or with `filter` those holding each of its words (case ignored). */
export function comboRows(options, typed, filter) {
  const words = filter ? String(typed ?? "").toLowerCase().split(/\s+/).filter(Boolean) : [];
  const rows = [];
  options.forEach((option, index) => {
    const text = String(option).toLowerCase();
    if (words.every((word) => text.includes(word))) rows.push(index);
  });
  return rows;
}

/** `node`'s place inside `stage`, in the stage's own (unscaled) pixels. */
function placeIn(stage, node) {
  let x = 0, y = 0;
  for (let n = node; n && n !== stage; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y };
}

/**
 * @param {{ label: string, options?: string[], filter?: boolean, maxlength?: number, className?: string,
 *   onPick?: (index: number) => void, onEnter?: (text: string) => void }} spec
 *   `onPick`: an entry chosen from the list (its index in `options`). `onEnter`: Enter on typed text no entry matches,
 *   or the box left with new text (without `filter`).
 */
export function comboBox({ label, options = [], filter = false, maxlength = 80, className = "", onPick = () => {}, onEnter = () => {} }) {
  let entries = options.slice();
  let kept = "";
  let rows = [], highlight = -1, typing = false;
  const input = el("input", { type: "text", autocomplete: "off", spellcheck: "false", maxlength, "aria-label": label, "aria-autocomplete": "list", "aria-expanded": "false", class: "combo-input" });
  const arrow = el("button", { type: "button", class: "combo-arrow", tabindex: "-1", "aria-label": label });
  const list = el("ul", { class: "combo-list", role: "listbox" });
  const element = el("div", { class: `combo ${className}`.trim() }, input, arrow);

  const isOpen = () => list.isConnected;
  const close = () => {
    list.remove();
    input.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
  };
  const outside = (event) => { if (!element.contains(event.target) && !list.contains(event.target)) { close(); restore(); } };
  const draw = () => {
    list.replaceChildren(...rows.map((index, row) => {
      const item = el("li", { role: "option", class: row === highlight ? "combo-row on" : "combo-row", "aria-selected": String(row === highlight) }, entries[index]);
      item.addEventListener("pointerdown", (event) => { event.preventDefault(); pick(index); });
      item.addEventListener("pointermove", () => { if (highlight !== row) { highlight = row; draw(); } });
      return item;
    }));
    list.querySelector(".on")?.scrollIntoView?.({ block: "nearest" });
  };
  const open = () => {
    rows = comboRows(entries, typing ? input.value : "", filter);
    if (!typing) highlight = rows.indexOf(entries.indexOf(kept));
    else if (highlight >= rows.length) highlight = rows.length - 1;
    const stage = element.closest(".stage") ?? document.body;
    const at = placeIn(stage, element);
    Object.assign(list.style, { left: `${at.x}px`, top: `${at.y + element.offsetHeight}px`, minWidth: `${element.offsetWidth}px` });
    if (!isOpen()) {
      stage.append(list);
      input.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", outside, true);
    }
    draw();
  };
  // The kept entry back in the box (the filter's typing dropped).
  const restore = () => {
    typing = false;
    input.value = kept;
    input.placeholder = "";
    input.classList.remove("combo-faded");
  };
  const pick = (index) => {
    close();
    kept = entries[index] ?? kept;
    restore();
    onPick(index);
  };

  input.addEventListener("focus", () => {
    if (!filter) return;
    // The entry kept shows faded until something is typed.
    typing = false;
    input.placeholder = kept;
    input.value = "";
    input.classList.add("combo-faded");
  });
  input.addEventListener("blur", () => { if (!isOpen()) restore(); });
  input.addEventListener("input", () => {
    typing = true;
    highlight = filter ? 0 : -1;
    if (filter || isOpen()) open();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (!isOpen()) {
        const current = entries.indexOf(kept);
        const next = current < 0 ? 0 : current + step;
        if (entries[next] !== undefined) pick(next);
        return;
      }
      highlight = Math.max(0, Math.min(rows.length - 1, highlight + step));
      draw();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (isOpen() && highlight >= 0 && rows[highlight] !== undefined) pick(rows[highlight]);
      else if (!filter) { close(); kept = input.value; onEnter(input.value); input.blur(); }
      else { close(); restore(); }
    } else if (event.key === "Escape") {
      if (isOpen()) { event.preventDefault(); event.stopPropagation(); close(); restore(); }
    }
  });
  // Without the filter, a name typed and left is entered as Enter would.
  input.addEventListener("change", () => { if (!filter && !isOpen() && input.value !== kept) { kept = input.value; onEnter(input.value); } });
  arrow.addEventListener("pointerdown", (event) => event.preventDefault());
  arrow.addEventListener("click", () => {
    if (isOpen()) { close(); restore(); return; }
    typing = false;
    input.focus();
    if (filter) { input.value = ""; }
    open();
  });

  return {
    element, input,
    /** The entries, and the one shown in the box. */
    set(next, value) {
      entries = next.slice();
      kept = value ?? "";
      if (!typing) restore();
      if (isOpen()) open();
    },
    close,
  };
}

/**
 * A drop-down that keeps its own caption (OpenMetalCrush's `select_captioned`, user 2026-12-14): the Races screen's and
 * Driver Check-in's Type. The list is All then `choices`; the caption shows gold while one is chosen.
 * @param {{ caption: string, all: string, choices: () => string[], value?: string | null, onChange: (value: string | null) => void }} spec
 */
export function captionedMenu({ caption, all, choices, value = null, onChange }) {
  let current = value;
  const button = el("button", { type: "button", class: "captioned-menu", "aria-haspopup": "listbox", title: caption }, caption);
  const list = el("ul", { class: "combo-list", role: "listbox" });
  const lit = () => button.classList.toggle("lit", current !== null);
  const outside = (event) => { if (event.target !== button && !list.contains(event.target)) close(); };
  const close = () => { list.remove(); document.removeEventListener("pointerdown", outside, true); };
  button.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key === "Tab") { close(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const names = [null, ...choices()];
    const next = names.indexOf(current) + (event.key === "ArrowDown" ? 1 : -1);
    if (next < 0 || next >= names.length) return;
    close();
    current = names[next];
    lit();
    onChange(current);
  });
  button.addEventListener("click", () => {
    if (list.isConnected) { close(); return; }
    const names = [null, ...choices()];
    list.replaceChildren(...names.map((name) => {
      const item = el("li", { role: "option", class: name === current ? "combo-row on" : "combo-row" }, name ?? all);
      item.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        close();
        if (name !== current) { current = name; lit(); onChange(name); }
      });
      return item;
    }));
    // Inside an open dialog the list belongs to it: anything outside is under it.
    const stage = button.closest("dialog") ?? button.closest(".stage") ?? document.body;
    const at = placeIn(stage, button);
    Object.assign(list.style, { left: `${at.x}px`, top: `${at.y + button.offsetHeight}px`, minWidth: `${Math.max(120, button.offsetWidth)}px` });
    if (button.classList.contains("track-type-box")) {
      list.classList.add("track-type-options");
    }
    stage.append(list);
    document.addEventListener("pointerdown", outside, true);
  });
  lit();
  return { element: button, get value() { return current; }, set value(v) { current = v; lit(); }, close };
}
