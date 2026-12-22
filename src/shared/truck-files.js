/*
  A truck's file: `TRUCK\<name>.TRK`, or `TRUCK\<name>.TR2` for a destructible truck (MTM2.2, OpenPhotex truck/tr2.js).
  A truck is known by its file with the extension, and of a pair with one name only the `.TR2` is listed; the `.TRK` is
  its twin for older games. So a name from elsewhere (a driver's last truck, another player's, a replay's) can be the
  other one's of a pair. Pure, for the page and the workers.
*/

const EXTENSION = /\.(?:TRK|TR2)$/i;

/** Whether a name is a destructible truck's. */
export const isTr2File = (file) => /\.TR2$/i.test(String(file ?? ""));

/** A truck's file without its extension. */
export const truckStem = (file) => String(file ?? "").replace(EXTENSION, "");

/** The file under `TRUCK\` a name means: with its own extension, `.TRK` when it has none. */
export const truckFileName = (file) => (EXTENSION.test(String(file ?? "")) ? String(file) : `${file}.TRK`);

/** The `.TRK` beside a `.TR2` (the same truck for a game that knows no parts); any other file as it is. */
export const trkTwin = (file) => (isTr2File(file) ? `${truckStem(file)}.TRK` : file);

/** The listed truck a file means: that very file, else the other one of its pair; null when neither is listed. */
export function listedTruck(trucks, file) {
  const key = String(file ?? "").trim().toUpperCase();
  if (!key) return null;
  const exact = trucks.find((t) => t.file.toUpperCase() === key);
  if (exact || !EXTENSION.test(key)) return exact ?? null;
  const stem = truckStem(key);
  return trucks.find((t) => EXTENSION.test(t.file) && truckStem(t.file).toUpperCase() === stem) ?? null;
}
