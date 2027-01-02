/*
  The Hall of Fame: the best results per track and mode. The game's `highscor.mtr` (one line
  `%d,%s,%d,%s,%d,%f,%f`, MONSTER_EXE_ANALYSIS.md 6.6) is not fully traced, so this keeps JSON
  in OPFS (`userdata/hall.json`). Circuit and Rally entries rank by fastest lap when one was
  saved, falling back to race time; Summit Rumbles and tournaments by points when they have no
  saved lap. Every result is kept, so a board grows with every race. Pure, so it runs under Node.
*/
export const TOURNAMENT_MODE = "tournament";

/**
 * @typedef {{ name: string, truck: string, track: string, trackName: string, mode: string,
 *   difficulty: number, laps: number, points: number, time: number, fastestLap: number,
 *   date: string, replay?: string }} HallEntry
 */

export function emptyHall() {
  return { version: 1, entries: [] };
}

export function normalizeHall(raw) {
  const entries = (Array.isArray(raw?.entries) ? raw.entries : [])
    .filter((e) =>
      typeof e?.track === "string" && typeof e?.name === "string" && Number.isFinite(e.time) && Number.isFinite(e.points))
    .map((e) => {
      const copy = { ...e };
      if (typeof copy.replay !== "string" || !copy.replay) delete copy.replay;
      return copy;
    });
  return { version: 1, entries };
}

/** A tournament's board: its mode, and the key it is kept under in place of a track's file (MTM1's fourth category). */
export const tournamentKey = (name) => `TOURNAMENT:${String(name).trim().toUpperCase()}`;

/** A saved fast lap, when the entry has one (old imported entries and tournaments have none). */
const fastLap = (e) => (Number.isFinite(e?.fastestLap) && e.fastestLap > 0 ? e.fastestLap : null);

/**
 * Whether `a` beats `b`: lower fastest lap wins; entries without a saved lap keep the old order (more points in a
 * Summit Rumble or a tournament, lower race time otherwise).
 */
export function beats(a, b) {
  const la = fastLap(a), lb = fastLap(b);
  if (la !== null && lb !== null) return la < lb;
  if (la !== null) return true;
  if (lb !== null) return false;
  return a.mode === "summit" || a.mode === TOURNAMENT_MODE ? a.points > b.points : a.time < b.time;
}

/** The tournaments that have a board, `[{ key, name }]`, by name. */
export function tournamentBoards(hall) {
  const seen = new Map();
  for (const e of hall.entries) if (e.mode === TOURNAMENT_MODE && !seen.has(e.track)) seen.set(e.track, e.trackName ?? e.track);
  return [...seen].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The entries of one track and mode, best first. */
export function topFor(hall, track, mode) {
  return hall.entries
    .filter((e) => e.track === track && e.mode === mode)
    .sort((a, b) => (beats(a, b) ? -1 : beats(b, a) ? 1 : 0));
}

/**
 * Add a result and return its rank (1 is best) among the track's entries. Every result is kept.
 */
export function addEntry(hall, entry) {
  const board = [...topFor(hall, entry.track, entry.mode)];
  // A new result goes after any it only ties, so the earlier one keeps its place.
  let rank = board.findIndex((e) => beats(entry, e)) + 1;
  if (rank === 0) rank = board.length + 1;
  board.splice(rank - 1, 0, entry);
  hall.entries = [...hall.entries.filter((e) => !(e.track === entry.track && e.mode === entry.mode)), ...board];
  return rank;
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x00000100000001b3n;
const U64 = 0xffffffffffffffffn;
const encoder = new TextEncoder();
const numberBytes = new DataView(new ArrayBuffer(8));

function eat(h, byte) {
  return ((h ^ BigInt(byte)) * FNV_PRIME) & U64;
}

function eatString(h, text) {
  for (const byte of encoder.encode(String(text ?? ""))) h = eat(h, byte);
  return eat(h, 0);
}

function eatNumber(h, value) {
  numberBytes.setFloat64(0, Number(value), true);
  for (let i = 0; i < 8; i++) h = eat(h, numberBytes.getUint8(i));
  return h;
}

/**
 * A key for an entry's saved replay: a stable hash of the result, numbered when an entry already uses it, so two
 * identical results keep their own replays. Pure; the app writes the file under the player's data.
 */
export function replayId(entry, hall) {
  let h = FNV_OFFSET;
  for (const text of [entry.name, entry.truck, entry.track, entry.trackName, entry.mode, entry.date]) h = eatString(h, text);
  for (const number of [entry.difficulty ?? 0, entry.laps ?? 0, entry.points ?? 0, entry.time ?? 0, entry.fastestLap ?? 0]) h = eatNumber(h, number);
  const base = h.toString(16).padStart(16, "0");
  const taken = (id) => (hall?.entries ?? []).some((e) => e.replay === id);
  if (!taken(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken(id)) return id;
  }
}

/** The replay keys the Hall currently references: stale files are pruned to these. */
export function replayKeys(hall) {
  return (hall?.entries ?? []).map((e) => e.replay).filter((id) => typeof id === "string" && id);
}

/**
 * A replay key that does not overwrite an existing file (`existingIds`) and is not used by another Hall entry
 * (`referenced`). A collision gets the next free numbered suffix.
 */
export function freeHallReplayId(want, existingIds = [], referenced = []) {
  const present = existingIds instanceof Set ? existingIds : new Set(existingIds);
  const used = referenced instanceof Set ? referenced : new Set(referenced);
  const taken = (id) => present.has(id) || used.has(id);
  if (!taken(want)) return want;
  const base = String(want).split("-")[0] || want;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken(id)) return id;
  }
}

/** Whether a Hall entry is a Time Attack best-lap entry rather than a race result. */
export const isTimeAttackEntry = (entry) => entry?.mode === "timeattack" || entry?.mode === "time-attack";

/** The laps a live ghost race against an entry runs: Time Attack runs until End Race, any other entry its recorded laps. */
export function ghostRaceLaps(entry, timeAttackLaps = 99) {
  return isTimeAttackEntry(entry) ? timeAttackLaps : Math.max(1, Math.trunc(Number(entry?.laps)) || 1);
}

/** Whether a track has a Hall entry whose replay file is present (`replayIds`). */
export function trackHasHallReplay(hall, track, replayIds) {
  const ids = replayIds instanceof Set ? replayIds : new Set(replayIds ?? []);
  const key = String(track ?? "").toUpperCase();
  return (hall?.entries ?? []).some((e) => typeof e.replay === "string" && ids.has(e.replay) && String(e.track ?? "").toUpperCase() === key);
}
