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

## Flags

A `.TR2` may fly up to four flags (the specification's 5.5), each a picture with a place on its pole. The cloth is worked
out where the truck is drawn, never in the simulation, through the world and in steps of its own. So it waves alike at any
frame rate, stands still while the race is paused, and falls downwards from an overturned truck. There are two motions, on
one mesh of 13 by 7 vertices:

- **Near the camera, real cloth** (`game/flag-sheet.js`): each vertex is a point held at its distance from its neighbours,
  with gravity, the air it goes through and eddies that ride down it from the pole, in steps of 1/120 s. It passes through
  itself and the truck. When the truck has stood for four seconds it eases to a stop, and two seconds later it is no longer
  worked out. About 0.036 ms a flag a frame (JavaScript, Apple M5).
- **Farther off, a line** (`game/flag-cloth.js`): 8 points trail from the flag's top corner in steps of 1/60 s, and the
  sheet hangs along it with a ripple that quickens with the speed. About 0.003 ms.

Cloth begins nearer than 150 ft and ends past 170 ft (`render/truck-flags.js`). Each motion starts from the other's shape
and speed, so the change does not show.


- A flag on a part hangs with it, goes with it and comes back with it. A dent near its corner moves it.
- Flags are not drawn on a truck more than 600 ft away, nor on the one whose cockpit the view sits in.
- In a replay they wave as the film plays forward. In the truck preview they hang still.
- A PNG's or TGA's texels under half opaque are holes; a `.RAW` is whole.

## Engine sounds

A `.TR2` may name sounds for its engine's idle, run and throttle loops and for the changes into second and third gear
(the specification's 5.4). Each takes the place of MTM2's and is played just as it is, so by everyone who has the truck,
and in replays. `none` silences a gear change. **Trucks' own engine sounds** (Options, Advanced, OMTM2;
`truckEngineSounds`, on by default) switched off gives every truck MTM2's, at once.

## The files

- The catalogue lists `TRUCK\<name>.TR2` beside the `.TRK`s. Of a pair with one name only the `.TR2` is listed, with
  `twin: true`; one that does not read leaves its `.TRK` listed and is reported.
- A truck is known by its file with the extension. A name from elsewhere (a driver's last truck, a saved game, a room)
  finds the other one of its pair (`shared/truck-files.js` `listedTruck`).
- A part whose model is missing is left out and named with the truck's other missing files. It keeps its number, so the
  masks below mean the same to everyone.
- A flag without its picture or its `flagPos` is left out, and an engine sound without its file is MTM2's; both are named
  with the missing files.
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
| `worker/truck-build.js` `flags`, `engineSounds` | the flags with their pictures, the engine sounds by their stems |
| `game/flag-cloth.js` | how a flag moves, and where it is with its part |
| `render/truck-flags.js` | the flags drawn |
| `audio/truck-audio.js` `engineSample` | which engine sound a truck plays |

A mode with hit points of its own calls `env.parts.useHitPoints()` once, then `wear` for each hit that counts and
`restore` for each repair. Core code knows nothing of the mode.
