/*
  What imported mutators draw on the race screen (docs/EXTENSIONS.md, "Imported extensions"): the marks of
  worker/imported-mutators.js `hud`, on a canvas of their own over the race. The screen is 480 high for them; each is
  measured from a side and a level of it.
*/

/** `{ element, draw(marks), show(on) }`. Nothing is drawn, and no canvas made ready, until there is something to. */
export function createExtensionHud() {
  const element = document.createElement("canvas"), context = element.getContext("2d");
  element.className = "race-extension-hud";
  element.hidden = true;
  let drawn = [], on = true;

  function paint() {
    element.hidden = !on || !drawn.length;
    if (element.hidden) return;
    const ratio = window.devicePixelRatio || 1, width = Math.round(element.clientWidth * ratio), height = Math.round(element.clientHeight * ratio);
    if (element.width !== width || element.height !== height) Object.assign(element, { width, height });
    else context.clearRect(0, 0, width, height);
    const k = height / 480;
    for (const { from: [side, level], color, opacity, shape: s } of drawn) {
      const at = ([x, y]) => [width * side / 2 + x * k, height * level / 2 + y * k];
      context.globalAlpha = opacity;
      context.fillStyle = context.strokeStyle = `rgb(${color.map((v) => Math.round(v * 255)).join(",")})`;
      if (s.rect) context.fillRect(...at(s.rect), s.size[0] * k, s.size[1] * k);
      else if (s.line || s.circle) {
        context.beginPath();
        if (s.line) { context.moveTo(...at(s.line)); context.lineTo(...at(s.to)); } else context.arc(...at(s.circle), s.radius * k, 0, 2 * Math.PI);
        context.lineWidth = s.width * k;
        if (s.circle && !s.width) context.fill(); else context.stroke();
      } else {
        context.font = `${s.size * k}px ui-monospace, Menlo, Consolas, monospace`;
        context.textBaseline = "middle";
        context.textAlign = ["left", "center", "right"][s.align];
        context.fillText(s.text, ...at(s.at));
      }
    }
  }

  return {
    element,
    draw(marks) { drawn = marks; paint(); },
    /** Put it away, or back as it was. */
    show(shown) { if (shown !== on) { on = shown; paint(); } },
  };
}
