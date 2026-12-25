/*
  Which track a file name means when two games have one of it: 4x4 Evolution 2's `CASTLE.SIT` (Castle Rock) beside
  Monster Truck Madness 1's (Highlands Rally). The menus, settings, records and races know a track by `trackKey`.
*/

const same = (a, b) => String(a ?? "").toUpperCase() === String(b ?? "").toUpperCase();

/** A track's key: its file name, or `<GAME>:<file>` where an earlier track of the catalogue has that name (`ownKey`). */
export const trackKey = (track) => track.ownKey ?? track.file;

/**
 * Give each track whose file name an earlier one has a key of its own. The first keeps the plain name, so settings,
 * records and tournaments made before stay with it.
 */
export function keyTracks(tracks) {
  const taken = new Set();
  for (const track of tracks) {
    const file = track.file.toUpperCase();
    if (taken.has(file)) track.ownKey = `${track.game}:${track.file}`;
    taken.add(file);
  }
  return tracks;
}

/**
 * The track of a key, or undefined. One kept as `<GAME>:<file>` is still found when the track it shared its name with is
 * no longer mounted.
 */
export function trackByKey(tracks, key) {
  if (!key) return undefined;
  const at = String(key).indexOf(":");
  return tracks.find((t) => same(trackKey(t), key))
    ?? (at < 0 ? undefined : tracks.find((t) => same(t.game, key.slice(0, at)) && same(t.file, key.slice(at + 1))));
}

/** The track a network game names, which sends its file and title: of several of one file, the one of that title, else the first. */
export function trackByTitle(tracks, file, title) {
  const alike = tracks.filter((t) => same(t.file, file));
  return alike.find((t) => t.name === title) ?? alike[0];
}
