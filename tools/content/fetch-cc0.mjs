/*
  CC0 photo materials for the free pack (docs/STANDALONE_ASSETS.md, "Free pack"), fetched once from ambientCG
  (https://ambientcg.com, every asset CC0 1.0) and kept small in content/photos/: the colour map only, scaled to
  `size` (default 512) as JPEG. content/photos/photos.json lists them; this script fills in what is missing.

    node tools/content/fetch-cc0.mjs            fetch what photos.json lists and content/photos lacks

  Needs curl, unzip and ffmpeg. The generators read the JPEGs (lib/image.mjs), never the network.
*/
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CONTENT_DIR } from "./paths.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const DIR = join(CONTENT_DIR, "photos");
const LIST = JSON.parse(readFileSync(join(DIR, "photos.json"), "utf8"));

for (const [id, p] of Object.entries(LIST.photos)) {
  const out = join(DIR, `${id}.jpg`);
  if (existsSync(out)) continue;
  if (p.source !== "ambientcg") throw new Error(`${id}: unknown source ${p.source}`);
  const tmp = mkdtempSync(join(tmpdir(), "cc0-"));
  try {
    const zip = join(tmp, "a.zip");
    execFileSync("curl", ["-sfL", "-o", zip, `https://ambientcg.com/get?file=${p.asset}_1K-JPG.zip`]);
    execFileSync("unzip", ["-q", "-o", zip, "-d", tmp]);
    const color = readdirSync(tmp).find((f) => /_Color\.jpe?g$/i.test(f));
    if (!color) throw new Error(`${id}: no colour map in ${p.asset}`);
    const size = p.size ?? 512;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(tmp, color), "-vf", `scale=${size}:${size}:flags=lanczos`, "-q:v", "3", out]);
    console.log(`${id}: ${p.asset}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
