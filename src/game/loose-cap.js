/*
  The loose objects a race's trucks have thrown (lost wheels, game/extensions/loose-wheels-core.js; destructible parts,
  game/truck-parts.js): each kind keeps a list of its own, and all of them count in one cap, the oldest going first.
*/

/** The most loose wheels and parts kept. */
export const MOST_LOOSE = 12;

export function createLooseCap(most = MOST_LOOSE) {
  const order = [];
  return {
    /** Put `entry` in `list`; past the cap the oldest of every list goes. */
    add(list, entry) {
      list.push(entry);
      order.push([list, entry]);
      if (order.length <= most) return;
      const [from, oldest] = order.shift();
      const at = from.indexOf(oldest);
      if (at >= 0) from.splice(at, 1);
    },
  };
}
