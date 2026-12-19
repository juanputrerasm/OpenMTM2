/*
  A tiny element builder for the HTML screens.

    el("button", { class: "primary", onclick: go }, "Race")

  Attributes starting with "on" become event listeners; `null`, `undefined` and `false`
  children are skipped; strings become text nodes.
*/
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  if (tag === "select") node.addEventListener("keydown", stepSelect);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on") && typeof value === "function") {
      node.addEventListener(name.slice(2), value);
    } else if (value === true) {
      node.setAttribute(name, "");
    } else {
      node.setAttribute(name, String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Some browsers open the native popup on the first arrow instead of stepping.
function stepSelect(event) {
  const select = event.currentTarget;
  if (select.multiple || select.size > 1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const step = event.key === "ArrowDown" ? 1 : -1;
  const options = select.options;
  for (let i = select.selectedIndex < 0 ? 0 : select.selectedIndex + step; i >= 0 && i < options.length; i += step) {
    if (options[i].matches(":disabled") || options[i].hidden) continue;
    select.selectedIndex = i;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    break;
  }
}
