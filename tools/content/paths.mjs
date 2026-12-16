/*
  Where the free pack lives: the openmtm2.github.io repository, checked out beside this one (OPENMTM2_FREEPACK names
  another folder). The built archives, pack.json and POD.INI are in its freepack/ folder, served at
  https://openmtm2.github.io/freepack/; what they are built from is in freepack/src/ (its README.md), kept locally and
  left out of the site's commits by its .gitignore.
*/
import { resolve } from "node:path";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);

/** The built pack: the PODs, pack.json and POD.INI. */
export const FREE_PACK_DIR = resolve(process.env.OPENMTM2_FREEPACK ?? `${ROOT}/../openmtm2.github.io/freepack`);
/** The pack's sources and its provenance ledger. */
export const CONTENT_DIR = `${FREE_PACK_DIR}/src`;
