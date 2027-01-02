/*
  Community Patch 4 beta 0.56's 3D cockpit in its low poly version, by Fila (content/community/fila-cockpit-lopol.POD,
  taken from cockpit_lopol.pod by tools/content/import-community.mjs `files`): the default layout
  `DATA\_DEFAULT_CP.CPT`, its cab, needles, wheel, shifter and lamps `MODELS\_DEFAULT_CP*.BIN`, and their art
  `ART\_DEFAULT*.PNG`, unchanged. Until 2026-12-30 the pack had CP4's earlier one (fila-cockpit3d.POD, still in the
  sources). An added cockpit takes its place in OpenMTM2 (src/worker/cockpit3d.js). Used with Fila's permission
  (content/permissions/README.md). src/worker/cockpit3d.js draws it for every truck the rules give a 3D cockpit.
*/
import { openPod } from "../lib/pods.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const SOURCE = `${CONTENT_DIR}/community/fila-cockpit-lopol.POD`;

export function entries() {
  const pod = openPod(SOURCE);
  return pod.archive.entries.map((e) => ({
    name: e.name, data: pod.read(e), source: "fila-cockpit-lopol", license: "permission", from: ["content/community/fila-cockpit-lopol.POD"],
  }));
}
