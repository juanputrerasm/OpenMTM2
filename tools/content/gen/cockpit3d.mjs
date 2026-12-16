/*
  Community Patch 4's 3D cockpit, by Fila (content/community/fila-cockpit3d.POD, taken from CP4's cockpit.pod by
  tools/content/import-community.mjs `files`): the default layout `DATA\_DEFAULT_CP.CPT`, its cab, needles, wheel,
  shifter and lamps `MODELS\_DEFAULT_CP*.BIN`, and their art `ART\CPD_*.PNG`, unchanged. Used with Fila's permission
  (content/permissions/README.md). src/worker/cockpit3d.js draws it for every truck the rules give a 3D cockpit.
*/
import { openPod } from "../lib/pods.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const SOURCE = `${CONTENT_DIR}/community/fila-cockpit3d.POD`;

export function entries() {
  const pod = openPod(SOURCE);
  return pod.archive.entries.map((e) => ({
    name: e.name, data: pod.read(e), source: "fila-cockpit3d", license: "permission", from: ["content/community/fila-cockpit3d.POD"],
  }));
}
