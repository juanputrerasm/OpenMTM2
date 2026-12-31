/*
  No module gives a variable the name of something it imports. JavaScript allows it inside a function, where the import
  is then out of reach: the race screen's `extensionHud`, the canvas imported mutators draw on, hid the function that
  makes a mode's HUD, and every mode with one stopped drawing at its first frame.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

const modules = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  if (entry.isDirectory()) return entry.name === "vendor" ? [] : modules(join(folder, entry.name));
  return entry.name.endsWith(".js") ? [join(folder, entry.name)] : [];
});

/** The names `text` imports that it also declares, each with its line: `["name:12"]`. */
function redeclared(text) {
  // Comments blanked, their lines kept.
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/(^|\s)\/\/.*$/gm, "$1");
  const imported = new Set();
  for (const [, clause] of code.matchAll(/^import\s+([^;"']+?)\s+from\s/gm)) {
    for (const part of clause.split(/[{},]/)) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) imported.add(name);
    }
  }
  const found = [];
  for (const { 1: names, index } of code.matchAll(/\b(?:const|let|var|function|class)\s+(\{[^{}]*\}|\[[^[\]]*\]|[\w$]+)/g)) {
    for (const part of names.replace(/[{}[\]]/g, "").split(",")) {
      const name = part.split("=")[0].split(":").pop().replace("...", "").trim();
      if (imported.has(name)) found.push(`${name}:${code.slice(0, index).split("\n").length}`);
    }
  }
  return found;
}

test("a name declared over an import is found, in each way there is to declare one", () => {
  const head = 'import { a, b as c } from "./x.js";\nimport d from "./y.js";\nimport * as e from "./z.js";\n';
  assert.deepEqual(redeclared(`${head}function f() { const a = 1; let { x: c } = {}; var [d] = []; }\nfunction e() {}`), ["a:4", "c:4", "d:4", "e:5"]);
  assert.deepEqual(redeclared(`${head}// const a = 1\n/* let c */\nconst b = a, other = c(d, e);`), []);
});

test("no module declares a name it imports", () => {
  const found = modules(SRC).flatMap((file) => redeclared(readFileSync(file, "utf8")).map((at) => `${file.slice(SRC.length + 1)} ${at}`));
  assert.deepEqual(found, []);
});
