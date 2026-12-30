/* What this install's catalogue (worker/catalog.js) has of what a network game names. Pure. */
import { listedTruck } from "../shared/truck-files.js";

/** Whether `file` is one of this install's trucks (the catalogue's, hidden ones left out; the other one of a `.TRK` and `.TR2` pair counts). */
export const catalogHasTruck = (catalog, file) => !!listedTruck((catalog?.trucks ?? []).filter((t) => !t.hidden), file);
