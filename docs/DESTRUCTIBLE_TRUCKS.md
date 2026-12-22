# Destructible trucks (MTM2.2, `.TR2`)

A truck whose body is a frame with up to 16 parts that hang from their hinges, come off in a crash and lie about. The
file is an open specification,
[Destructible trucks: the `.TR2` truck manifest](https://github.com/openmtm2/openmtm2.github.io/blob/main/proposals/destructible-trucks-tr2.md);
this page says how OpenMTM2 plays it, and OpenMetalCrush does the same. It is a sight only: nothing here changes how a
truck drives, its hit points or whether it is wrecked.

## When parts come off

Wherever trucks are damaged; there is no switch of its own.

| Race | What takes parts off |
| --- | --- |
| Crash damage on (Options, Game), any mode | The dents: a part hangs once one of its zones is at level 2, and comes off on a hit to one of its zones that was hurt before it, one of the two at level 3 and the other at 2 or more |
| Wheels damage on, Combat, Deathmatch | The hits that count there: each part has 120 points, worn as the wheel at that corner is (Combat's shares, 40% of the pool a hit at most). It hangs once a third is gone, so on the first hard hit, and comes off on the next hit once empty. A landing or a roll only wears it |
| Crash damage off, or MTM1 physics | Nothing |

A contact lasts many steps of the simulation: it is one hit until the hull point has been clear for a quarter second. A
part without a hinge does not hang.

**Bending.** The parts are fibreglass: a dent anywhere near one, on or off its `partZones`, reaches 2.5 times as far as
on the frame and goes twice as deep, less the farther from the blow, and folds the panel unevenly. No place on a part
moves more than 2.5 ft from where it was built, and by light hits a third of that (level 1) or two thirds (level 2). The frame keeps the game's own dents.

**Loose parts.** A part that comes off is a box of its size at its pivot, one slug, with the truck's motion there and 5
to 15 ft/s more away from the blow; trucks push it about. Its lamps glow for three seconds more. Loose parts and loose
wheels are at most 12 in a race between them, the oldest going first.

**Repairs** put every part back: the Crash Damage key switched off, Combat's repair (free when only parts are off),
Deathmatch's respawn, the pit crew of Wheels damage. Its wait puts the wheels back, not the body.

**A loaded race** hangs the parts its damage codes say; which were off is not in MTM2's saved game.

## The files

- The catalogue lists `TRUCK\<name>.TR2` beside the `.TRK`s. Of a pair with one name only the `.TR2` is listed, with
  `twin: true`; one that does not read leaves its `.TRK` listed and is reported.
- A truck is known by its file with the extension. A name from elsewhere (a driver's last truck, a saved game, a room)
  finds the other one of its pair (`shared/truck-files.js` `listedTruck`).
- A part whose model is missing is left out and named with the truck's other missing files. It keeps its number, so the
  masks below mean the same to everyone.
- MTM2's saved games and the classic network game name the `.TRK`.

## Over the network

In a room each machine judges the trucks it drives and sends `parts` and `hanging`, bit masks (bit 0 the first part the
file names), with the `damage` event (the server's docs/PROTOCOL.md). A part newly off is thrown on each machine from
where it has the truck, so loose parts lie differently. An older client or server drops the masks, and the parts stay on
there. MTM2's and Community Patch 4's packets have no place for them.

## In a replay

The recorder keeps each change of the masks, and a file carries them in OpenPhotex's "OpenMTM2 parts" block, which the
games skip. Loose parts are not in a replay. The replay saved for MTM2 itself names each truck's `.TRK`, and is not
saved when a `.TR2` has none.

## The code

| File | |
| --- | --- |
| OpenPhotex `truck/tr2.js` | reads the part blocks, pivots, zones and hinges |
| `worker/truck-build.js` `destructible` | the parts' models at their offsets, for drawing and for the simulation |
| `game/truck-parts.js` | the rules above, one for the session in the simulation worker; the reply's `parts` |
| `game/loose-cap.js` | the loose objects' shared cap |
| `render/truck-object.js` `setParts`, `partModel` | parts gone or hanging, their lamps with them |
| `render/loose-parts.js` | the loose parts |

A mode with hit points of its own calls `env.parts.useHitPoints()` once, then `wear` for each hit that counts and
`restore` for each repair. Core code knows nothing of the mode.
