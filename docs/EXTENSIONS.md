# OpenMTM2 extensions

Extensions add optional game modes without making them part of the original game simulation. OpenMTM2
currently ships with Hockey, Soccer, Tag, Cops & Robbers, Race & Rumble, Combat, Deathmatch, Freestyle, Time Attack and Tiny trucks. They appear in the Races screen and in Options, but their rules,
settings, rendering and worker state stay behind extension loader contracts.

## Ownership boundary

None of these were modes in Monster Truck Madness or Monster Truck Madness 2 (Cops & Robbers and Race & Rumble
were played by the community under hand-kept rules; Combat is after Carmageddon's combat racing, and Deathmatch is
Combat's damage with no race). They must never be
implemented in OpenPhotex. OpenPhotex owns TRI file formats and behavior found in the original games.
An OpenMTM2 extension may call public OpenPhotex simulation primitives, but its rules and adapters belong
in this repository:

- `src/game/extensions/` contains pure rules, manifests, race preparation and worker runtimes.
- `src/render/extensions/` contains optional three.js presentation.
- `src/game/extensions/loader.js` is the mode, settings and selection registry.
- `src/game/extensions/race-loader.js` adapts a mode to race setup, HUD and results.
- `src/game/extensions/session-loader.js` adapts a mode to the simulation worker lifecycle.
- `src/render/extensions/loader.js` creates optional scene objects.

Core modules may import those loaders. They must not import Hockey, Tag or another concrete extension.
`race-loader.js` keeps one adapter per mode in its `ADAPTERS` table; a new mode adds an entry there, not a branch.
A new extension should require a registry entry and its own modules, not a new mode branch in `flow.js`,
`settings.js`, `race-select.js`, `race.js`, `results.js` or `sim-worker.js`.

## User-facing behavior

The Races screen combines the core modes with every extension available for the installed tracks. An
extension declares its label, accepted tracks, length control, fixed weather if any, detail level and
settings. The length, weather and mode selectors share one row, with Mode at the far right.

Options has an Extensions tab, the Extension Manager (`src/ui/extension-manager.js`): every extension in
one list by name, and beside it the chosen one's Disable or Enable button, category, version, author, source and game
versions, with the rows of its settings schema under them.
A mode's length (laps, minutes or goals) is not among them: the Races screen sets it, and no value is set in two places
(`optionsOf` in `loader.js`). Values are stored below `settings.extensions.<id>`, and the ids switched off in
`settings.disabledExtensions`; everything else is on. A built-in mode can be switched off, which takes it out of the
Races screen's Mode list, but not removed; a room that plays it can still be joined. Extension races use the normal
countdown, selected computer opponents, Garage setup and difficulty. Their results use place, score in
the Points column (or the adapter's `result` score text, with lines of its own under the table) and the extension's
result time. They do not enter the Hall of Fame.

## Imported extensions

A player can import an extension from a POD, with no new version of the game. The files, the manifest, the code's API
and what a host must do are specified once for OpenMTM2 and OpenMetalCrush, in the OpenMTM2 Project site's
`proposals/extension-format.md`. What this game runs of it so far:

| Part of the format | State |
|---|---|
| Mutators with `beforeDrive` and `afterDrive`, and `rules` | run, in single races |
| `setupTruck` and `driveline`, under the MTM and 4x4 Evolution physics models | run, in single races |
| `truck.evo`: a 4x4 Evolution truck's own figures | run |
| `hud`: drawing on the race screen | run, in single races; not in replays or a headset |
| `maxTrucks` and `startPlace`: races of up to 32 trucks | run, in single races from a grid |
| `sounds` and `effects`: sounds, puffs and the engine's volume | run, in single races; not in replays |
| `contact`: two trucks meeting, as bodies with weights | run, in single races |
| `perTruck` settings and `truck.settings` | run |
| `truck.data`, `truck.index` and `truck.action` (the Extension Action key, E) | run |
| Modes (`kind: "mode"`) | listed, but cannot be switched on |
| The rest of the API (`tick`, `start`, `view`...) | a `MAIN.JS` that exports any of it is refused, by name |
| Online rooms, the fingerprint | not yet: mutators are off online |

**Where mutators apply.** Single races only: not online, in tournaments, the drag weekend or demos. A race with one on
gives no Hall of Fame entry, Time Attack record or ghost, and the results say so. The MTM1, MTM2 and OpenMTM2 presets
switch every imported mutator off. An import is on at once. Switching one on switches off those it conflicts with; if
two that conflict are both on, the one mounted later is left out. Changes apply from the next race.

**The archive.** An import is an ordinary add-on of the POD manager, and an extension in any mounted POD is listed. If
its POD also holds other files, Remove says so first. Its settings are kept while the POD is missing. Export writes the
extension alone in a POD1, with the player's settings as its defaults if they want.

**Modules:**

- `src/game/extensions/format.js`: the manifest's rules, versions, settings and translations. Pure.
- `src/game/extensions/mutators.js`: what is on, conflicts, and the mutators a race runs. Pure.
- `src/game/extensions/start-places.js`: the course behind the grid, and the ground under a place of `startPlace`. Pure.
- `src/worker/extension-store.js`: finds, reads and exports extensions, in the asset worker.
- `src/app/extensions.js`: a race's mutators with their code, how many trucks it may have, and the places past the
  track's own.
- `src/worker/script-host.js`: one script in its box. `src/worker/imported-mutators.js`: a race's list of them, as
  OpenPhotex's wheel, driveline and contact hooks (its `docs/SIM_MTM2.md`), and what they show and sound. Both in the sim worker, loaded only when a race has a mutator.
- `src/audio/extension-audio.js`: their sounds, asked of the asset worker as `EXT:<id>:<name>`. Their puffs go through
  `src/render/tire-effects.js` `puff`.
- `src/render/extension-hud.js`: what their `hud` draws, on a canvas over the race. The worker sends the marks with its
  reply, the texts already in the player's language. The Timing display key hides it with the times.
- `src/vendor/omc-script/`: the box itself, QuickJS as WebAssembly. It is OpenMetalCrush's `crates/omc-script`, so a
  script gives the same numbers in both games. Generated: never edit it.

**The box.** The bare language, with no clock, `import`, network or page; 32 MB of memory; a budget of work for each
call, counted by the engine. A script that throws, runs on or gives a number that cannot be used is off for the rest of
the race, with a message, and the failed call changes nothing.

**Settings for each truck** are kept in `extensionTrucks`, by extension id, .TRK file in capitals and key, apart from the
general ones in `extensions`.

**More than eight trucks.** A computer truck on an added place starts on the course segment found by going back from the
grid's own (`trailSpot`, `segmentBehind`), and that many segments behind in the race order. The nearest segment can be
another part of the course. When the extension is switched off, the Races screen cuts the opponents picked back to seven. The Computer Opponents dialog, Default computer opponents there and Start position go up to
the extension's number. Fill picks a truck again when there are fewer trucks than places, and the drivers' names come
round again with a number. The Summit Rumble board shows 12 rows, the player's always among them. A saved race still
holds seven opponents: that is Monster Truck Madness 2's own file.

`tests/imported-extensions.test.mjs` runs the three samples of `tests/fixtures/`: MTM Drivetrain, Simulation Drivetrain
and 32 Trucks. OpenMetalCrush checks the same races and places
against traces made from this repository, a crash with its sounds and puffs, and a 4x4 Evolution truck with the wheel readout among them (its `tools/extension-trace.mjs`).

## Built-in extension pseudo-format

This is the shape of a built-in mode's module, not the file format above. Functions remain ordinary ES module exports.

```js
export const MY_EXTENSION = Object.freeze({
  id: "my-mode",                 // stable lowercase id
  name: "My Mode",               // menu and Options title
  description: "What it does.",
  length: {
    key: "rounds",               // key below settings.extensions["my-mode"]
    label: "Rounds",             // Races screen length label
    default: 3,
    min: 1,
    max: 99,
  },
  settings: [
    { key: "rounds", label: "Rounds", type: "number", min: 1, max: 99, default: 3 },
  ],
  acceptsTrack(track) { return true; },  // also the Races screen's filter: only these tracks are listed in the mode
  trackLocked: false,             // true when the mode owns the track choice
  keepsRace: false,               // true to play on the track's own race: checkpoints, laps and its ending
  minEntrants: 2,                 // trucks the mode needs (the player counts unless spectating); omit for none
  maxEntrants: null,              // 1: driven alone (no opponents, no spectator mode, no online rooms); omit for any
  fixedLaps: null,                // with keepsRace and no length: the laps the race is given (Time Attack's 99)
  truckScale: 1,                  // the trucks' size against their own (Tiny trucks' 0.25; game/truck-scale.js); omit for 1
  names: true,                    // false: the race starts with the Names key's last choice, not the drivers' names
  teamPicker: null,               // a team mode: (settings) => { teams, teamNames, teamColours, roles, roleColours }
  weather: null,                  // null uses the player's weather; a number locks it
  detailLevel: null,              // null uses the normal setting
  damageKey: null,                // "repair": the Crash Damage key is the mode's (adapter `keyAction`), damage always on
  watchWhenOut: false,            // true: a player out of the race (adapter `out`) watches it on, as in spectator mode
  combatDamage: false,            // true: fights with Combat's damage, scene and labels (loader.js `usesCombatDamage`)
});
```

Settings may be `type: "number"`, `type: "boolean"` (a checkbox) or `type: "select"` (with `options`, each
`{ value, label }`). A checkbox with `enabledBy: "<key>"` can only be switched on while that other checkbox is on:
Options shows it greyed out and off otherwise, and keeps its own choice for when it is on again (Combat's and
Deathmatch's "Computer trucks repair themselves", by credits and by repairs). Register the manifest in
`game/extensions/loader.js`. Add an entry to `ADAPTERS` in `race-loader.js`. Its `prepare` returns only the pieces
the mode needs (`ctx` is `{ build, entrants, length, groundHeightAt, settings, picks, raceType, grid }`, `grid` the start
slots as `fillGrid` leaves them); the other members (labels and their colours, map marks and points, the arrow's truck, the finder's
target, the result time, the HUD, the network state) are listed at the top of that file:

```js
{
  id: "my-mode",
  dress: { mode: "my-mode", ...replaySafeData },
  course: optionalCourse,
  walls: optionalWalls,
  start(index, normalGridStart) { return normalGridStart; },
  simulation: { mode: "my-mode", ...plainWorkerData },
}
```

Register a factory in `session-loader.js`. Its runtime can implement these generic hooks:

```js
{
  id: "my-mode",
  held(index) { return false; },
  heliAllowed(index) { return true; },   // false refuses the Helicopter key
  heliSpot(index) { return null; },      // where the helicopter sets the truck down, or null for the course
  keepsRace: false,                      // finishing runs the trucks on for their times, then finish()
  tick() {},
  drive(truck, index) {},                // return false to leave the truck to the course's autopilot
  touch(a, b) {},
  afterTruckStep(truck) {},
  specialBox: null,
  collideSpecial(index, box, collide) { collide(); },
  addSpecialWalls(allBoxes, nearbyBoxes) {},
  view(secondsSinceStart) { return { mode: "my-mode" }; },
  score(index) { return 0; },
  finish() {},
  groundFor(index, ground) { return null; }, // a truck's own ground, set up once (Combat's hides a lost wheel's)
  movableBoxes() { return []; },          // the mode's own loose objects, met by every truck (Combat's lost wheels)
  selfRecovery(index) { return false; },  // a computer truck gets itself out of a jam (game/racer-recovery.js)
  action(name, index) {},                 // the input's `modeAction` (the mode's key, its menu's choices), for truck 0
}
```

The environment a runtime is given also has `liftTo(truck, segment)`: the helicopter for that truck, set down on
that course segment as for a missed checkpoint. A box from `movableBoxes` with `extensionOwned` set is not sent as
a level object's pose: the mode draws it from its own view.

Hooks are optional except for those the mode uses. The runtime owns mode state. The worker owns fixed-step
timing, trucks, collisions and race transport. Data returned by `view` must be structured-clone safe.

If the extension draws anything, register one scene adapter in `render/extensions/loader.js`. It returns
`updateMarker`, `update` and `dispose`; a replay receives the same plain `dress` data. `update(frame)` runs each frame of
a race (never in a replay) with `{ state, poses, drawn, dt, camera, effects, flags, near, floorAt }`: the mode's view,
the trucks as drawn and their objects (`setTire(i, { hidden, wobble })`, `tireModel(i)`), the race's tire effects (its
sparks), `near(pos)` the drawn copy of a world point and `floorAt(x, z, y)` the ground under it. A `marker` colour in the dress asks
for the arrow over one truck (the adapter's `markerTarget`).

## Teams, start grid and names

- **Team picks.** A mode with a `teamPicker` (Hockey, Soccer, Race & Rumble) lists the player and each picked
  truck in the Computer Opponents dialog, each with a team colour and, where the mode has roles, a role, "Auto"
  leaving it to the mode. The picks are kept below `settings.teamPicks.<id>` by the player (`@player`) and by truck
  file, and reach `prepare` as `ctx.picks`. Trucks left on Auto join the smallest team. An online room keeps its own
  teams.
- **Start grid.** A track with fewer start slots than trucks (a free roam level has one, or none) gets more for a
  party mode (`game/race-setup.js` `fillGrid`): behind and beside its first slot, or its start, in pairs 30 ft
  apart, a row every 40 ft, facing its way, riding as high over the ground as the first slot, none within 20 ft of
  another. A room fills all eight, the same on every machine. Spectator mode works on these tracks too.
- **Names** are on (drivers' names) when a party mode starts; the Names key cycles them as usual.

## Shared presentation

- **Names (N key):** shown over every truck at any distance, past the camera's far plane too; only a truck behind
  the camera or off the screen has none. Labels are not hidden by terrain.
- **The arrow** (Tag's It, the robber): drawn over everything, so it is found from anywhere on the track. Far
  away it keeps at least 3.5 percent of the picture's height, and past 90 percent of the far plane it is drawn on
  the same line of sight just inside it. It is hidden from inside that truck's cab.
- **The overlay map:** a mode may colour each truck's dot (its team) and mark one truck with a larger blinking
  diamond (`marker: "arrow"`), which stays at the map's edge, on the line to it, when the truck is off the map.
  It may add points of its own (the ball, in white).
- **The checkpoint finder:** a mode may point it somewhere else (It, the robber, the ball, a rival racer), without a
  number, or hide it; Race & Rumble's racers keep the checkpoints. Rendering modules are the only
extension modules that may import three.js.

Keep rules pure where practical and test them under Node. Add an integration test that starts a worker
session through the generic `extension` payload, checks the public `race.extension` state, and verifies
the finish condition. Also test selection availability, settings defaults and migration when changing a
stored setting shape.

## Over the network

Extension modes run in online rooms (`docs/MULTIPLAYER.md`), not in classic games or CP4 rooms (CP4's own
protocol has no mode to send: there the track is raced). The room's owner picks the mode on the Races screen,
like the track; every machine then runs the same extension. A mode driven alone (Freestyle, Time Attack) is
never a room's mode. As offline, a mode with a minimum (two trucks for every shipped multi-truck mode) does not
start until the room's players and computer trucks reach it.

Each machine still simulates its own truck, but a mode's decisions need one judge, since every
machine sees slightly different copies of the other trucks. **The room owner's machine decides**:

- Its runtime runs as usual (`env.net.authority` is "owner") and offers `netState()`: the mode's
  state in plain data. The worker returns it with each tick (`modeNet`).
- `src/net/net-race.js` sends that state to the room 5 times a second, and at once when something
  happened (the event count, a face-off, a new It, the end).
- Every other machine's runtime is a **follower** (`env.net.authority` is "follower"). It skips
  the rules' decisions (Tag's touches and scoring, Hockey's goals and face-offs) and takes the
  owner's state with `applyNet(state)`. It still drives its own truck and its own escape and
  recovery.
- **Truck order.** Each machine numbers its trucks itself, its own player being truck 0. So
  per-truck values travel keyed by vehicle number, through `extensionNetToWire` and
  `extensionNetFromWire` in `race-loader.js` (helpers in `net-wire.js`).
- **The owner leaving.** If the owner leaves during the race, the new owner's machine becomes the
  judge and carries on from the last state it was given.

What each shipped mode sends:

- **Tag:** It, the points, the time as It, the opening hold, who may not be tagged back and until
  when, the last tag, the end, and the owner's scoring rules (MTM64's rules add the pass cooldown).
- **Soccer:** as Hockey, the ball for the puck.
- **Cops & Robbers:** the robber, the points and captures, the time safe, the last capture, the count of
  captures and where the robber was set down (a follower that drives the robber sets its own truck down there),
  the end.
- **Race & Rumble:** the mode, the teams and roles, the blockers' cheers or the chase's busts (the event and its
  count), each cop's busts and the bust cooldown, and the end; the times come from the results exchange as in a race.
- **Combat:** judged differently, as only the machine that drives a truck sees its own crashes (the others see a copy
  smoothed from 20 states a second). Each machine judges the trucks it drives: its player's, and on the owner's the
  computer trucks and any a player left. Its runtime's `netOwn()` (the worker returns it with each tick as
  `modeOwn`) is their state: each pool as a share, the wheels lost, the credits, the damage dealt and wrecks, the
  repairs, wrecked or left and by whom, and the credits owed to trucks judged elsewhere (running totals of hit points
  dealt and wrecks). `net-race.js` sends it as a `modeTruck` event (OpenMTM2 Server's `docs/PROTOCOL.md`) under the
  player's vehicle, 5 times a second and at once when a wheel comes off or goes back, a truck is wrecked or leaves, a
  repair is made or a wreck is owed. Another machine takes it with `applyNetOwn` (the adapter's `ownToWire` and
  `ownFromWire`): it shows a hit as debris, throws a lost wheel, tells wheels, wrecks and repairs, and adds the
  credits owed to its own trucks once. The owner's `mode` state is the end, the winner, the order the trucks went
  out in, and its rules (toughness, credits on or off, credits at the start), which every machine takes on the
  first state.
- **Deathmatch:** judged as Combat (each machine its own trucks, `netOwn`), with three more counts in each truck's
  state: the times it wrecked itself (`sw`), the times it was wrecked (`dt`) and the times it came back (`rs`). A truck
  comes back on its own machine; another machine that sees `rs` move on makes its copy whole, puts its wheels back and
  protects it as there. The owner's `mode` state is the end, the winner and its rules (toughness, respawn, repairs, helicopter).
- **Hockey:**
  - the teams, the score, each truck's goals, the phase and its timer, the last touch, the last
    event, the number of face-offs, the time played, sudden death and the end;
  - the puck's position, velocity, rates and angles. A follower snaps its own puck to them, and
    its local physics moves the puck in between.
  - On the first state and at every face-off, a follower puts its own trucks on their spots for
    the owner's teams.

A new mode that should play online implements `netState` and `applyNet`, makes its runtime's
decisions depend on `env.net.authority`, and adds its wire mapping to `race-loader.js`. The places and
scores of an extension race come from the owner's state on every machine, so they are not taken from
the results exchange.

## Shipped extension: Hockey

Hockey runs only on the MTM2 Breakneck Ridge track (`ROCKQRY.SIT`) in Snow. Both track and weather are
locked while it is selected. Goals to win range from 1 to 99, with 3 as the default.

The rink is derived from the level. Its frozen lake contains `HPUCK.BIN`, a type 0 puck with mass 93.24
slugs and a 24 x 8 x 24 ft box, plus two non-colliding type 7 `HPOST3.BIN` goal frames. Each frame has two
invisible type 0 posts, 4 x 4 x 20 ft, at its mouth. The goals are the two frames; the posts are modelless
boxes within 45 ft. The long axis joins the goals. A mouth spans the inner faces of its posts, and the top
is the frame top. The water level is the ice. The shore is where the unfrozen ground rises to that level.

The extension adds boards 8 ft high and 2 ft thick, 8 ft inside the shore. Corners are cut at 45 degrees,
from 20 to 120 ft as needed to keep their midpoint on the ice. Boards collide with trucks and the puck.
A truck more than 4 ft outside for 2 seconds returns to its face-off spot. The Helicopter key (H) carries
the player's truck to the rink center, the puck's start, on the ice and facing the other goal; with the puck
still within 30 ft of the center, the truck is set down 30 ft short of it on its own side.

The level places the puck at 22 ft, below the 28.5 ft ice. Hockey starts it at rink center with its bottom
0.3 ft above the ice and publishes that pose before the first frame. The puck retains the original ice
surface. Trucks use gravel grip on the frozen water because the original ice grip and at-rest clamp leave
a stopped truck unable to drive away. Sounds and wheel effects still identify the surface as ice.

Options sets a time limit (0 to 99 minutes, 0 none, 10 by default) and sudden death (on by default), for Hockey
and Soccer alike. When the time runs out the side ahead wins; level, play goes on and the next goal wins
(the HUD reads "Sudden death"); with sudden death off a level game ends a draw. The clock counts from the
countdown's end, face-offs and celebrations included; time up during a celebration is judged after it.

The player's team is red or blue at random, unless picked in the Computer Opponents dialog. Computer trucks alternate starting with the other team, so
team sizes differ by at most one. Red defends the low-x goal. Driver labels use team colors. Goal frames
are tinted red and blue after their texture is made grey enough to accept the tint. Replays redraw the
boards and goal tints.

At a face-off, each team stands on its own half facing the other goal. Its first four slots in rink-local
feet are `(40, 28)`, `(40, -28)`, `(95, 55)` and `(95, -55)`. The normal 3 second countdown holds the first
face-off. Later face-offs hold trucks for 3 seconds.

A goal requires the whole puck to cross the line going out of the rink, between the posts and below the
frame top. The attacking team scores. Its last touching truck receives individual credit; an own goal
scores for the team only. Play continues for 2.5 seconds, then trucks and puck reset. A puck 20 ft beyond
the boards, 6 ft below the ice or 200 ft above it resets without a goal. The target goal ends the game
after the celebration. Places sort by team score, individual goals and entry order.

Rink-only unsticking gives a truck 0.6 ft/s in its gear direction after it has held throttle above half
while moving under 0.05 ft/s for 0.5 seconds. This handles the simulation clamp when a truck is pressed
against boards or another truck.

Computer teams assign the nearest truck as attacker and keep that role until a teammate is 25 ft nearer.
With at least three trucks, the last computer truck defends 60 ft in front of its goal while the puck is
in the other half. Other trucks are wings, alternating sides, 70 ft behind and 55 ft across from the puck.
The attacker lines up behind the puck and carries it toward a point 10 ft beyond the mouth at 40 ft/s.
It never reverses toward the target and keeps at least 0.12 of speed in a sharp turn. Extension-driven
trucks recover upright like the player and are not lifted merely for moving slowly.

## Shipped extension: Tag

Tag runs on any track and any weather that track permits. Round length is 1 to 99 minutes, with 5 as the
default. Time begins after the normal countdown. Options sets the proximity points: on or off, the zone's size
(50 to 2000 ft, 400 by default), the points a second beside It and at the zone's edge (0 to 20, 1 and 5 by
default) and the points It loses a second (0 to 20, 1 by default).

One truck is selected as It. It remains in Park for 5 seconds after the countdown while the field gets
away, although another truck can still shove it. A hull contact passes It to the touched truck. There is
no hold after a tag. The new It cannot tag the previous It back for 10 seconds.

Every truck starts with 100 points. After the opening hold, each whole second gives a free truck inside the
zone round It (on the ground, `d` under the zone's size `Z`) `round(near + (far - near) x d / Z)` points, by
default 1 alongside to 5 at the edge, so keeping a distance pays; nothing farther off, or with the points off.
It loses its drain. A tag transfers at least 8 and at most 28 points from the victim to the
tagger, capped by the victim's points and scaled by the victim's shared place. Places sort by points and
then entry order. The HUD lists scores like a Rumble, the player's rate now ("+3 a second" or "too far from
It") and each truck's time as It.

An orange arrow hangs above It and faces the camera (see "Shared presentation"). It is marked on the overlay
map. A free truck's finder points at It; It's finder at the nearest truck it may tag. Normal truck names still
follow the Names key.

Computer It pursues a legal target, favoring distance with a 55 ft divided by place bias, and leads the
target by travel time over 80 ft/s up to 1.5 seconds. It can route around a tall solid object, approach a
target 14 ft higher by a slope step, and use a ramp facing the target when still at least 140 ft away.
With no legal target it wanders.

Free computer trucks do not drive laps. They shadow It where the zone pays best: a point 60 to 92 percent of
the zone out from It when the edge pays more (240 to 368 ft by default), 40 to 87 percent when beside It pays more,
150 to 300 ft with the points off, on the truck's own side, turned up to 0.8 radians round it, which follows It as it moves, at up to 80 ft/s slowing as they reach
it. When It comes within 45 ft, about 55 percent hide (high ground, a ridge, cover or a ramp away) and the
rest flee, until It is 130 ft behind. Aims last 4 to 8 seconds. Their roaming rectangle is the course extent
plus 700 ft, or a 1400 ft area around the grid when no course covers ground.

### Tag, Monster Truck Madness 64's rules

Options' Rules select picks OpenMTM2's rules (above, the default) or Monster Truck Madness 64's, as read from the
N64 game's code (`mtm64conversion/docs/MINIGAME_RULES.md`; no N64 code or data is used). With MTM64's rules the
round length and the proximity settings are ignored:

- The round is 300 s after the countdown (MTM64's 306 s clock includes its countdown). It is not held at the start.
- Every truck starts with 0 points. Each free truck gains points all the time, by its ground distance `d` from It:
  1 a second at 100 ft or more, `10 x (1 - d^2 / 10000)` a second closer (10 beside It). The formula is the game's,
  so the rate dips under 1 between about 95 and 100 ft. It gains nothing. The HUD shows whole points.
- Hull touches do not tag. When any truck is within 25 ft of It, the nearest such truck becomes It and the truck
  that was It gains 50 points.
- After a pass, It cannot be passed on for 3 s (no tag-back rule; this cooldown replaces it).
- A free truck more than the level's edge less 32 ft out (its x or z under 32 ft or over 8160 ft; the terrain is
  256 cells of 32 ft) becomes It, with no bonus to anyone; the 3 s cooldown starts.
- Places by points, then entry order. It keeps the orange arrow (MTM64 hangs a chicken on it).
- Computer free trucks shadow It 35 to 70 ft away, where the rate pays most outside the catch radius, and break
  away when It comes within 32 ft. Computer It chases as with OpenMTM2's rules.

Routes (Tag and Cops & Robbers, `routePoint` in tag.js): a computer truck drives round a cover or a movable object
(any box with mass, its reach grown by 5 ft for the truck) on its line. It looks 140 ft ahead, every 14 ft: ground
rising faster than 0.6 ft a foot (about 31 degrees) is too steep, and ground under the water level (plus 1.5 ft) is
wet. Either way it takes the nearest heading that is clear, turned 0.35, 0.7, 1.05 or 1.4 radians either side,
and drives for a point 112 ft along it. It goes into the water when its target is in it, or when the only way
round a slope too steep is wet; a slope too steep everywhere is driven at all the same. A truck pinned against
something backs out (after 1.5 s at full throttle under 3 ft/s, for 1.4 s, the wheel turned), then drives for
2.4 s for a point 60 ft off, turned 1.1 radians to one side of its target: the target's side first, the other
side when pinned again within 8 s. It calls the helicopter only after failing to move 12 ft in 15 seconds,
except while It is deliberately held.

## Shipped extension: Soccer

Soccer runs only on Monster Truck Madness's Highlands Rally (`CASTLE.SIT` in MTM1's `GAME.POD`), in any weather.
Goals to win range from 1 to 99, with 3 as the default. It plays Hockey's rules (goals, face-offs, teams, places,
computer trucks, unsticking, the Helicopter key) on a pitch read from the level:

- The ball is the level's `SOCCER.BIN`, a pushable type 4 box of 3.108 slugs at about (4420, 263, 4992) ft. The
  goals are its four `GOALTEST.BIN` posts, each paired with the post nearest it: one goal at z 4868, one at z
  5114, about 40 ft between post centres. Goal 0 (red) is the one at the lower z. A mouth spans the posts' inner
  faces; the top is the posts' top.
- The pitch runs from goal line to goal line and 80 ft either side of the line joining the goals (the level
  marks no touchlines). The ground keeps its own grip.
- The trucks may leave the pitch; the ball may not. Walls 60 ft high that only the ball meets stand on the
  touchlines and on the goal lines either side of each goal, and a net 14 ft deep closes each goal. They are
  drawn as faint glass. A ball over the goal line outside a goal (over the bar) or over a touchline is out at once,
  and so is a ball hanging still more than 3 ft up for 2 s (caught on a wall); play then faces off again.
- The posts are tinted in the teams' colours. The ball is a white dot on the map, and every truck's finder points
  at it.
- The Helicopter key (H) sets the truck down at the centre spot facing the other goal, 30 ft short of the ball
  when it is still there.
- The computer trucks play the grass, not the ice (`SOCCER_TUNE`, `SOCCER_DRIVE` in soccer.js): they stand 10 ft
  behind the ball rather than 14, drive straight through it from within 35 ft when it lies toward the goal they
  attack, and a wing or defender within 45 ft of it plays it too. They slow to no less than 0.35 of their speed in
  a turn (Hockey's 0.12 suits sliding trucks), may back up to a target close behind, and a truck that keeps
  circling the ball inside its turning circle (within 40 ft, more than 1 radian off its nose, under 15 ft/s, for
  1.5 s) backs up, turning the other way, and comes at it again.

## Shipped extension: Cops & Robbers

After the community's rules (mtm2.com/~mtmg/cnr.php), judged by the game instead of the host. Any track, any
weather, 1 to 99 minutes with 20 as the default, at least two trucks.

- One truck, picked at random, is the robber; the others are cops. The cops are held 5 s after the countdown.
- A capture is a cop's hull touching the robber while the robber cannot drive: off its wheels (its up axis less
  than half upward) or stuck (under 3 ft/s for 3 s). A robber that turned over by itself is still captured by
  the first cop to reach it.
- After a capture the robber is set down at least 400 ft from every cop, on dry ground in the roaming
  rectangle, held 1 s, and cannot be captured for 5 s.
- The robber may call the helicopter only from deep water (3 ft or more under the water level); a cop may call
  it as usual.
- A capture is 60 points to its cop; the robber gains 1 point each whole second it is free. Places by points,
  then entry order. The HUD shows the time left, the points, the robber, and the captures or the time safe.
- The robber carries a red arrow and is marked on the map; labels name each truck Cop (blue) or Robber (red).
  The cops' finder points at the robber, the robber's at the nearest cop.
- Computer robbers hide while the nearest cop is beyond 220 ft and run or hide when it is closer (Tag's
  `shy` driving); computer cops chase as Tag's It does.

## Shipped extension: Race & Rumble

Tracks with checkpoints only (circuits and rallies, CART Precision Racing and 4x4 Evolution tracks among them; `track-kinds.js`), the laps as the length (3 by default), at least two trucks. The race is the track's own
(`keepsRace`): checkpoints, laps, the countdown, the final lap and the ending. Options picks one of three modes:

- **Classic**, after the community's rules (mtm2.com/~mtmg/rnr.php): teams of two, a Racer and a Blocker in each,
  one team for every two trucks (at least two, four at most: red, blue, green, yellow). The first racer home wins
  it for its team. Teams and roles come from the Computer Opponents dialog; a truck left on Auto joins the
  smallest team in the role it lacks, a racer first (the player's role is Racer, or Blocker with "Play as blocker or cop").
  Places: the teams in order (the winner, then by each team's racer: one home by its time, the others by race
  place), its racer ahead of its blocker.
- **Timed block**: two sides, the Racers and the Blockers (a truck's side is its role, picked in the dialog). The
  Racers win as soon as any racer finishes within the time limit (1 to 99 minutes, 5 by default); when it runs out
  first, the Blockers win. The HUD warns of the last minute. Places: the winning side first; racers by their finish
  (those still racing by their place among the racers), blockers in entry order.
- **Chase**, Monster Truck Madness 64's (`mtm64conversion/docs/MINIGAME_RULES.md`, read from the N64 game's code;
  no N64 code or data is used): the timed block with one racer, the Suspect, and every other truck a Cop. Roles come
  from the Computer Opponents dialog (Suspect or Cop). There is exactly one suspect: the first truck picked Suspect;
  later Suspect picks become cops. With none picked the player is the suspect, or with "Play as blocker or cop" the
  first computer truck left on Auto (the first computer truck when none is). The suspect races the laps against the
  time limit (5 minutes by default, as in MTM64). A cop scores a bust whenever it is within 30 ft of the suspect
  (ground distance, the nearest cop when several are), once the countdown is over and while the suspect has not
  finished; after a bust none can be scored for 3 s. A bust does nothing else to the suspect. The suspect home in
  time wins for the Suspect side, else the Cops win (MTM64 names no overall winner; this is the timed block's rule).
  Places: the winning side first; the cops by busts, most first, then entry order. The Points column shows each
  cop's busts (the suspect's 0). The suspect carries the red arrow and is marked on the map; labels say Suspect
  (red) or Cop (blue). The HUD warns at 10 s left (MTM64 blinks its clock). A bust sounds the cop's horn. Blocks
  are not cheered in a chase.

Blockers are not in the race: they take no checkpoints (no checkpoint sounds, no missed checkpoint warning),
close no laps and have no place while the race runs. Only the racers are placed, among themselves (eight trucks in
four teams: places 1 to 4 of 4), on the timing board and on the map; a blocker's map dot has no number. The places
of every truck come once the race is decided, for the results.

The board: a racer sees its own times (place among the racers); a classic blocker sees its team's racer's lap, best,
clock, gap and place, with a Racer row naming it; a timed blocker sees the time left, the lap the leading racer is
on, and the leading racer's name. The timed block's racers see the time left above their times.

Computer racers drive the course's autopilot and get out of trouble themselves (game/racer-recovery.js). Stuck
(wanting to go, under 4 ft/s for 1.2 s, or within 12 ft for 4 s) a racer first shoves a truck within 28 ft in front
of it for 1.2 s, at its side toward the course, then backs out for 1.5 s turning, then drives round for 2.6 s for a
point 55 ft off, 0.9 radians to one side, and back to the course; the next try takes the other side. 70 ft from
where it stuck it is free. The helicopter comes only after four tries or 15 s stuck, or once it has lain over for
3 s; the course's own stuck timer is off for them. A racer minds the blockers against it: one within 150 ft,
closing at over 10 ft/s, that would pass within 24 ft in the next 2.2 s makes it steer up to 0.22 off the
autopilot's line, away from the side it comes from, at 0.9 throttle or more and no brake. Timed racers never
block: they only race.

Computer blockers drive at 95 ft/s for a point ahead of their target (its velocity times the distance over 90 ft/s,
at most 2 s), and back out and go round what pins them (as Tag's trucks do), the helicopter after 15 s within
12 ft. Their target (`blockerTarget`):

- **Classic**: its own racer blocked first: a truck of another team within 22 ft of it, or within 45 ft while it is
  under 25 ft/s, is attacked to free it. Otherwise the leading racer of the other teams (the best place). When
  that one is more than 700 ft away and another racer is nearer than half its distance, that nearer racer. A
  blocker never fights a blocker except one blocking its racer.
- **Timed block**: the leading racer, or the nearer racer by the same rule; never another blocker.

A block is cheered: when a blocker touches a racer it races against, and within 2.5 s that racer is rolled over
(its up axis under 0.3) or, having been at 30 ft/s or more, is held under 8 ft/s, the blocker's truck sounds a
YeeHaw (a roll-over) or its horn (a block), and the HUD says so. A blocker cheers at most once in 6 s. Online, the
room owner's machine decides it and sends it with the mode's state.

Points: 10 a truck on the winning team, 4 on the others. Labels say Racer or Blocker under each name, in the team's
colour, as are the map dots. A blocker's finder points at the nearest racer of another team.

## Shipped extension: Combat

After Carmageddon's combat racing, with no power-ups. Any track raced through checkpoints: a circuit, with the laps as
the length (3 by default), or a rally, always one run (not free roam, a Summit Rumble or a drag strip). At least two
trucks. The race is the track's own (`keepsRace`). Crash damage is always on; the Crash Damage key (X)
repairs instead. Rules in `game/extensions/combat.js`, the runtime in `combat-session.js` (the damage itself in
`combat-core.js`, which Deathmatch shares), the computer drivers in
`combat-ai.js`, the ground under a lost wheel in `combat-ground.js`, the debris in `combat-debris.js`, the drawing in
`render/extensions/combat-scene.js`. Options: the laps, the trucks' toughness (Soft 0.7, Normal 1, Tough 1.5 times
every pool), credits on or off, the credits at the start (500), whether the computer trucks repair themselves (on), and the computer trucks' aggression (Low, Normal, High).

**Hit points.** Every truck has a pool for the whole truck (1000 at Normal), the engine (300), the gearbox (300) and
each wheel (250). A hit is measured by how much the truck's velocity changes in a step past 4 ft/s, summed over the
steps of the hit (at most 8). Trucks are built for knocks, and fights between trucks matter most:

- **A hit between trucks** counts 4.5 hit points per ft/s of that change, times a share by how fast the two closed on
  each other: nothing under 15 ft/s (about 10 mph: trucks leaning on each other or tangled), all of it from 40 ft/s
  (about 27 mph), in proportion between. The closing speed is each truck's speed toward the other along the line
  between them, one going away counting against: two trucks the same way at the same speed close at nothing, however
  fast, and a fast truck into a slower one hits only as hard as the difference. A meeting keeps the closing speeds of
  its first contact for 0.25 s only; trucks still touching after that go by their closing speeds of the moment.
- **A fight pushed on fades out.** Two trucks touching, or apart for less than 0.75 s, are in one fight: its hits count
  in full for 0.5 s after the first contact, then less, down to nothing at 1.5 s. Pushing on cannot grind a truck
  down; the attacker must back off and come again. A new contact after at least 0.2 s apart, closing at 40 ft/s or
  more, is a new blow and starts a new fight.
- **A hit with no other truck in it** (a fence, an object, a wall, a roll) counts only past 30 ft/s of change, 0.35
  of the rate from there: crashing through a fence costs nothing, a wall at speed some.
- **A landing** (a change mostly upward) counts only past 45 ft/s (a drop of about 30 ft), at 1.5 times the rate
  from there: an ordinary jump costs nothing, a big one a lot.

- **A flip** (the truck going past its side) costs 0.8 hit points per ft/s of its fastest in the last second past
  30 ft/s, at most 50, off the whole truck only: a roll at full speed costs a few percent.

One hit takes at most a fifth of the whole truck's pool. Every hit comes off the whole truck; from 12 hit points up
some of it is shared out by where it came from:

- **A head-on** (pushed back, or the other truck ahead): the engine 0.6 of it, the nearer front wheel 0.6, the other 0.2.
- **From behind**: the gearbox 0.2, the nearer rear wheel 0.6, the other 0.2.
- **From the side**: the wheel at that corner 0.8, the other wheel on that side 0.4.
- **A landing**: the gearbox 0.15, each wheel 0.1.

The gearbox is under the truck, out of the way, so it takes little. Once a wheel is gone it is bared: every hit of
12 hit points or more also takes 0.35 of its amount from the gearbox.

**Debris and sparks.** Every hit throws debris, the harder the more (up to 120 pieces): mostly small grey bits of
metal in several shades, one in eight a bigger piece, some flecks of muted paint and glass, and a burst of sparks.

**Wheels come off last.** A wheel loses at most 30 percent of its pool in a hit. It comes off only when its pool was
already empty, the truck is at half its hit points or under, and that corner is hit again (a landing never takes
one off). The truck drives on with a bare axle end, its stub: the ground under the lost wheel is lowered by the
tire's radius less 0.6 ft, so the corner sags onto the stub (the simulation is not changed; `groundFor`), the stub has
no grip and drags (5 ft/s per second each), and it throws plenty of sparks. The wheel flies off as a loose object
(a box of the tire's size, 12 slugs, every truck hits it; 12 at most, the oldest goes), and a shock and a piece of
axle bar fly off with a flash (drawn only).

**Engine and gearbox.** The engine's throttle is held to 0.4 plus 0.6 of its share of hit points. A gearbox under
half its hit points can miss an upshift (up to 60 percent of them at none left): out of gear for 0.5 s. Neither ends
the race: with the engine or the gearbox dead the truck crawls, in first gear, the throttle at most 0.2 and held under
12 ft/s (about 8 mph), enough to reach the checkpoints whose credits repair it. The player is told once. A hurt engine smokes, grey under half, black under a fifth, with flames near none;
a wheel under 40 percent wobbles.

**Wrecked.** A truck is wrecked when its hit points run out, or when its last wheel comes off and it has not the
credits to put one back (200, or credits off). With them, it sits on its stubs until it repairs: the player is told
that X puts a wheel back, a computer truck does it at once. A lost engine, gearbox or any wheel short of the last
never wrecks a truck. The wreck tears off the struck end's axle (`wreckShed`): whichever of its wheels are still on
fly off as loose wheels, one or two, or the other axle's when that one is already bare; the axle, its bars, shocks
and driveshaft go from the truck and are thrown with a flash (`axlesLost`, `render/extensions/combat-scene.js`). The
wheels lost travel over the network as any lost wheel, so every machine shows the same. A wreck stops where it lies (no
helicopter, no turning it back over), smokes, and leaves the race. The player may also leave the fight from the pause
menu ("Leave and watch", which every mode with others to watch now has: outside Combat the truck races on under the full autopilot, its result counting for no points and no Hall of Fame place). A player who is out watches the race on as in spectator mode (Left and Right: the
truck watched, B: the free camera), to the results.

**Rammer and victim.** When two trucks meet, the faster into the other (by 1.3 times, over 5 ft/s) is the rammer: it
takes a quarter of its damage, and is credited with the other's. Meeting evenly, both take it all and each is credited.

**Credits** (on by default): 50 a checkpoint, 200 a lap, 1 a hit point dealt, 1000 a wreck. X repairs as far as the
credits go, however few. A lost wheel is put back first (200 each, with 30 percent of its pool); the rest is spread
evenly over the damage, every pool (the whole truck, the engine, the gearbox, each wheel on) mended by the same share
of what it lacks, at 2 credits a hit point. Not within 3 s of the last repair. A repair takes that truck's dents out.

**The winner** is the first truck home, or the last truck running when every other is out. Places: those home, then
those running by race place, then the wrecked, the last wrecked first. Points: the hit points dealt by tens, and 50 a
wreck.

**Computer trucks** race the course. Fit (at least 40 percent of their hit points, the engine at least
30), after the first 15 s, they may ram a truck within 220 ft and 0.9 radians of their nose that is on their stretch
of course or the next: the odds are 0.04, 0.12 or 0.35 a second by aggression. The weakest target first (fewest
wheels, fewest hit points), then the leader. A ram aims where the target will be, 5 ft behind its middle, at
110 ft/s, for at most 4 s, broken off when the target falls behind or leaves their line, then 10 s before the next.
They get themselves out of a jam (`selfRecovery`). They repair with a wheel gone (with 200 credits), or under 35
percent of their hit points or 30 of their engine, unless the setting "Computer trucks repair themselves" is off. A truck shoved past its next checkpoint without going through it
(two stretches past, or one and 250 ft from the gate) is lifted back to that checkpoint's stretch (`liftTo`); only a
truck that has driven through that stretch since its last checkpoint or the start, so a grid behind the first
checkpoint's stretch (Castle Nugget's, on its castle) is never lifted at the start.

Measured on the 12 stock circuits, 8 computer trucks for 400 s on Intermediate, Normal aggression (docs/CHANGELOG.md): the
field covers 85 to 100 percent of a plain race's checkpoints; 12 wheels off and 12 wrecks over the 12 races, 0 to 3
of each a race.

**HUD:** the lap, best and place, then the truck's hit points, engine, gearbox and wheels in percent (a lost wheel
`--`), each coloured green (60 percent and up), yellow (35), orange (15) or red, and after a space the credits and what a
full repair costs. Wheels lost, wrecks (with the wrecker's YeeHaw) and the player's
repairs are told. The names over the trucks carry each truck's hit points in percent, in the same colours; Wrecked or
Out under a truck that is out. The race starts with the names on; the Names key shows and hides them in
Combat as in any race.

Not in replays: a replay shows the trucks without the loose wheels, the debris and the smoke. Online rooms: see "Over the
network" (each machine judges the trucks it drives; the owner decides the end).

## Shipped extension: Deathmatch

Combat's damage with no race: wreck as many trucks as you can before the time runs out, and the truck with the most
wrecks wins. Any track, any weather, at least two trucks, online rooms too. The round is 1 to 99 minutes (5 by
default), from the countdown's end; the HUD warns of the last minute. No checkpoints and no laps (`keepsRace: false`).
Rules in `game/extensions/deathmatch.js`, the runtime in `deathmatch-session.js`, the computer drivers in
`deathmatch-ai.js`; the damage is Combat's, through the combat core (`combat-core.js`, shared with Combat's
`combat-session.js`), and so is the drawing (`render/extensions/combat-scene.js`). Options: the minutes, the trucks'
toughness (as Combat's), "Wrecked trucks come back" (on), "Repair with X, with the credits earned by attacking" (off),
whether the computer trucks repair themselves (on, but only with repairs on: greyed out and off without them, and no
computer truck repairs then), "Helicopter (H) when stuck and no one is attacking" (off), and
the computer trucks' aggression (Low, Normal, High).

- **Damage:** all of Combat's: the pools, where hits go, fights that fade, the rammer and its victim, wheels coming off
  last, the stubs, the hurt engine and gearbox, the crawl, the debris and the smoke. Crash damage is always on.
- **Score:** a truck credited with the hit that wrecks another (Combat's rammer rule) scores a wreck. A truck wrecked
  with no truck credited (a landing, a wall, a roll) wrecked itself and loses one, so a score can go under 0. Places:
  the score, then the damage dealt, then the fewest times wrecked, then entry order. The Points column is the score;
  the Winner's Circle lists the wrecks, the wrecks of its own, the times wrecked and the damage dealt.
- **Respawn** (on by default): a wreck lies where it is, smoking, for 5 s. Then the truck is set down at a spawn spot
  (below), whole: every pool full, every wheel and axle back, the dents out; its credits, damage dealt and wrecks are
  kept. It is held for 1 s, then protected for 3 s more: it neither takes nor deals damage. Off, a wreck is out for
  good, as in Combat: the player watches on, and the round also ends when one truck is left, still won by the score.
- **Credits:** only for attacking, from 0: 1 a hit point dealt and 250 a wreck (`DM_REWARDS`); none for a wreck of its
  own. With repairs on, X repairs as Combat's does (200 a wheel, 2 credits a hit point, not within 3 s); off, X says
  so. The HUD always shows the credits; what a full repair costs only with repairs on.
- **Spawn spots** (`spawnSpots`), worked out once on the race screen, the same on every machine, and sent to the
  simulation:
  - circuits and rallies: every 120 ft along the course's straights, facing along them; drag strips: both lanes;
  - Summit Rumbles: the track's start slots;
  - any other track, or one whose course gives fewer than two: 48 points at random (seeded by the first start slot)
    over the level's objects and start slots with 300 ft round them (at least 1200 ft each way; the whole terrain with
    none), on ground no steeper than 0.6 across 16 ft, dry (1.5 ft over the water) and 15 ft clear of any object.
  At most 64 are kept, as far apart as they go. A course's spots that are all steep, wet or crowded are used as they are.
- **The start** (`startSpots`): each start slot (a room's vehicle numbers) gets its own spot, as far apart as they go
  from the one nearest the first slot, facing the middle of the field.
- **Coming back** (`pickSpawn`): from a random spot on, the first at least 400 ft from every truck running, else the one
  farthest from its nearest; turned toward the nearest truck.
- **The Helicopter key** (H) is off by default, since it could take a truck out of a fight. On (`HELI`,
  `heliRefusal`), it comes only for a truck that is stuck (under 3 ft/s for 3 s, or on its side or roof, its up axis
  under 0.5, for 2 s) and that no one is attacking (no other truck has touched it for 5 s, and none still in the fight
  is within 80 ft). It sets the truck down on the nearest stretch of the course, or upright where it is on a track
  without one. The HUD's "Helicopter (H)" row (only with it on) reads Ready, When stuck or Under attack. The computer
  trucks' own rescue when they make no headway for 15 s is not the key and stays.
- **Computer trucks** (`deathmatch-ai.js`) hunt instead of racing. Their prey is a running truck not protected, the
  weakest first (fewest wheels, fewest hit points) and the leader, nearer better, within 500, 900 or 1600 ft by
  aggression (the nearest when none is within reach). They keep it 6 to 10 s unless another scores better by 1. They
  chase it as Tag's It does (round objects, up slopes, off ramps) at 90 ft/s and ram it from 150 ft in at 110 ft/s
  (Combat's `ramPoint`); after meeting it they back up 60 ft away from it for 3, 2 or 1.2 s, as a fight pushed on
  counts less and less. Under 45 or 30 percent of their hit points (Low, Normal; never at High) they run from the
  nearest truck (Tag's shy driving) until they are back to 60 percent, unless it is within 40 ft. With repairs on they
  repair as Combat's do. Stuck, the helicopter after 15 s.
- **HUD:** the time left, the score, the wrecks and the wrecks of its own, the place, then the truck's hit points (or
  "Back in" with the seconds while it lies wrecked, "Protected" after), engine, gearbox and wheels in Combat's colours,
  the credits and, with repairs on, the repair's cost. Every wreck is told (the wrecker's YeeHaw), a wreck of its own as
  -1, and the end names the winner and its score. The names over the trucks carry the hit points as in Combat. The
  finder points at the nearest truck still in the fight.

Not in replays, as Combat's.

## Mutator: Wheels damage

A mutator rides on a race beside its mode instead of being one. Wheels damage (an addition; Options, Game,
"Wheels damage", off by default, and only with Crash damage on; `loose-wheels` in the code) gives every race Combat's wheels and nothing else of Combat: no hit points for the truck, no
engine or gearbox wear, no wrecks, no credits.

- **Where:** circuit, rally, summit, drag and free roam races, quick races, tournament events and drag weekends, and a
  mode whose manifest says `looseWheels: true` (Race & Rumble), and online rooms. Not in Combat, which has its own
  wheels; not in a classic session (MTM2's packets cannot carry wheels); not under MTM1 physics (no crash damage) or
  another game's model (no stubs). `game/extensions/loader.js` `looseWheelsFor` decides.
- **Online** (rooms only): the room owner's setting is the room's rule. As the race starts the owner's client puts its
  Wheels damage switch and wait into the room's settings (`wheels`, `wheelsRepairS`; the server's docs/PROTOCOL.md),
  and every player races by them, whatever their own Options say. Each machine judges the trucks it drives (its
  player's, and the owner's computer trucks), as Combat does, and sends their wheels as the `wheels` race event
  (`net/net-race.js`): the lost wheels and torn-away axles as bit masks, each wheel's wear, and the repair and pit
  counts, at once when a wheel comes off or goes back on, the wear alone at most once a second. The other machines
  throw a lost wheel where the truck is, and put the wheels back on a repair (`loose-wheels-session.js` `netOwn`,
  `applyNetOwn`).
- **Hits** are measured as Combat's (`loose-wheels-core.js`: the change of velocity step by step, the other truck's
  closing speed, the fight's first blow). A hit of `IMPACT.least` or more wears the struck corner's wheels by Combat's
  `SHARES`, each by at most `WHEEL_CAP` of its 250-point pool; a landing wears all four by its `each` share; a roll at
  speed wears all four by Combat's roll cost and takes none off.
- **Off:** a wheel struck again once its pool is empty; the struck wheel at once on a hit of `popAt` (150) or more; the
  struck end's axle with both its wheels on a hit of `axleAt` (260) or more (Combat's `wreckShed`). The wheel is thrown
  as a loose object every truck meets; the truck drives on the bare axle end, which has no grip and drags (Combat's
  stub). Combat's scene draws it all: the wheel, the flying shock and bar, the axle beam, the sparks.
- **Body:** a hit that counts dents the struck corner's two outermost hull zones (`dentsOf`) through the race's crash
  damage, at the game's levels (its amount times 200 as the force). A landing or a roll dents nothing of its own.
- **Back on:** `repairS` seconds after the last wheel came off (each wheel lost starts the wait again, and the pit
  crew's hold when it is at work) (Options, "Wheels back on after": 5, 8, 12 s or never)
  every wheel and axle is restored with full pools. The computer trucks always get theirs back, after 8 s when the
  player's is set to never. The pit crew, the Crash Damage key (X): with a wheel off or worn, the truck is held still
  (no throttle, full brakes) for the same `repairS` (`pitS`, 2 s, when that is never), then everything is restored and the body's dents taken out; the wait
  leaves the dents. With Wheels damage on, X is the pit crew; Crash damage is switched in Options. A repair refills the
  truck's arrays in place: the lost-wheel ground holds them.
- **Hooks** (`session-loader.js` `createMutatorSession`): `groundFor`, `movableBoxes`, `touch`, `tick` (once the race has
  started, or at once in free roam), `afterTruckStep`, `action("pit")` and `view()` (the reply's `wheels`, in Combat's
  shape). The worker calls them beside the mode's own; the mode is not told.

- **Damage shown:** the timing board's last line, `Wheels:`, is the weakest wheel's pool left, in percent: 0% only
  with a wheel off, then followed by the seconds until the wheels come back on, or the pit crew's. A wheel worn to
  nothing but still on shows 1%. With the names over the trucks shown (N), each carries its truck's figure.

Not in replays, as Combat's.

Combat, Deathmatch and Wheels damage also take the parts off destructible trucks:
[DESTRUCTIBLE_TRUCKS.md](DESTRUCTIBLE_TRUCKS.md).

## Shipped extension: Freestyle

After the freestyle runs of monster truck shows such as Monster Jam: one truck alone on any track, any weather,
1 to 10 minutes with 2 as the default (`maxEntrants: 1`: no computer opponents, no spectator mode, not offered in
online rooms). The clock starts at the end of the countdown; the run is over when it runs out, or when the player
leaves it from the pause menu. Every threshold below is OpenMTM2's own; the game has no stunt scoring.

The judge (`game/extensions/freestyle.js`) watches the truck every step in the worker (`freestyle-session.js`):
wheels down, the world y of its right, up and forward axes, its turn rates, speed, gear, the objects it meets and
the helicopter. Seven categories share the 10 points; each fills up to a ceiling that grows with the run's length,
so a longer run must show more. The score is the sum less the deductions, 0.0 to 10.0 to one decimal.

| Category | Points | Measured |
|---|---|---|
| Time used | 1 | The share of the run's time used (leaving early costs). |
| Speed and momentum | 1.5 | The share of the time at 25 ft/s or more, or in the air; each stall (under 5 ft/s for 3 s) takes 0.1 of the share. |
| Aggression | 1.5 | Each object met at 10 ft/s or more scores its closing speed (to 60 ft/s) over 10; the same object again only after 1.5 s. Full at 12 a minute. |
| Air | 2 | Each jump (all four wheels off for 0.5 s or more): 4 a second aloft, 0.15 a foot of height over the take-off, 0.05 a foot of length, and 12 times how far past 0.5 the nose's steepest pointed up or down (its forward axis' world y). Full at 40 a minute. |
| Tricks | 2 | Wheelie (front wheels up, a rear one down, timed from the nose 0.17 up, about 10 degrees, reaching 0.35, about 20 degrees, held 0.75 s): 3 and 3 a second, at most 15; slap wheelie (begun within 0.6 s of a landing) 3 more; sky wheelie (nose 0.77 up, about 50 degrees, for 0.3 s) 6 more; moonwalk (a wheelie backwards at 5 ft/s) half again. Nose wheelie (the other way, the same angles, 0.75 s): 4 and 4 a second. Donut: a whole turn of yaw one way within 4.5 s, two wheels down, 8 ft/s: 4, at most 5 turns in a set (a set ends after 0.5 s stopped or off the wheels, or on turning back the other way). Back or front flip (0.85 of a turn about the pitch axis, named by the way it turned: nose up and over is a back flip) 25, barrel roll 20, landed on three wheels upright within 1.5 s; else an attempt, 5. Full at 40 a minute. |
| Saves | 1 | Past 0.35 up on two wheels or fewer and back on four upright within 4 s without going over: 1, or 1.5 from under 0.15 ("What a save!"). Full at 1.5 a minute. |
| Spectacular moments | 1 | Huge air (40 ft high, 150 ft long or 3 s aloft), a landed flip or roll, a big save, a combo of three tricks each within 2 s of the last. Full at 1 a minute. |
| Reversing | minus | Backwards at 4 ft/s or more in reverse gear: 0.05 a second, at most 1, forgiven when a jump or a hit comes within 3 s (backing up for a run at a jump, or over an obstacle backwards) and in a moonwalk. |
| Crashes | minus | Upside down (up under -0.2) for 1 s, or the helicopter called: 0.4 each, at most 1.6; the combo breaks. |

**Tricks on MTM2's physics** (measured headless on KF2's Orlando Monster Show, about 12,000 scripted runs over
every ramp, speed, approach and Garage setting). Tire forces act at hub height, about level with the centre of
gravity, so the engine cannot lift the nose (at most 5 degrees on flat ground under full power): wheelies and nose
wheelies come only from ramps and landings, and **holding the brake** after landing nose up stretches a wheelie from
about 0.75 s to 1.4 to 2.5 s, where the throttle shortens it. The wheelie thresholds are set to what that allows.
Donuts: at full lock a truck circles at 0.5 to 1.0 rad/s with the stick; **holding the throttle and a turn key** spins
it harder, a turn in about 4 s, which the 4.5 s window counts. The game's rotation damping (MTM2_PHYSICS.md 14.7,
`q_bar` at least 26.74) stops a spin in the air within about half a second: without Trick physics no run turned more
than 224 degrees of pitch or 263 of roll, and only in crashes.

**Trick physics** (the run's setting, on by default; `freestyle.js` `TRICK_PHYSICS`, `freestyleRules`): under every
physics model (since 0.7.2; MTM2's, MTM1's, CommPatch4's and OpenMTM2's, which share MTM2's step, and 4x4 Evolution's
and CART's, OpenPhotex sim/mtm2/truck/trick.ts), the run drives on OpenPhotex's optional handling (its docs/SIM_MTM2.md, "Optional handling"),
which neither game has. In the air the throttle pitches the nose up and the brakes pitch it down (5 rad/s² a full
pedal) and spins are damped a quarter as hard; with the wheels down the yaw is damped half as hard. The worker asks
the extension for its rules before it builds the ground (`session-loader.js` `extensionSimRules`). Measured on the
same track, the new rules judging: a back flip held on the throttle off a ramp landed in 90 of 190 tries (0 without),
sky wheelies 49 runs against 17, slap wheelies 15 against 5, keyboard donuts 20 runs in 30 against 17; levelling the
truck in the air kept ordinary jumps at a 4% crash rate (3% without), and flip attempts crash 37% of the time.

**Freestyle options** (0.6.6; the run's settings): Trick physics' three strengths, held to `TRICK_LIMITS` (air pitch
control 0 to 10, air spin damping 0.05 to 1, ground yaw damping 0.1 to 1; the defaults are the tuned ones above);
and a weight of 0 to 2x
for each judged category (`weight_<category>`, `judgingWeights`), which scales that category's share of the 10 points.
The total is still held to 0 to 10.

The HUD shows the time left, the score, each category's points and the deductions, and announces each move as it is
judged ("Back flip!", "Donuts x2!", "What a save!"), the crowd's YeeHaw for a spectacular one. The checkpoint finder
is hidden. The Winner's Circle shows the score with its decimal, the time the run used, and the categories under the
table (the adapter's `result`).


## Shipped extension: Time Attack

From Community Patch 4 2.0.52.4 (CP4_ENGINE_UPDATES.md 9.5; the CP4 developer published notes, no source code): hot
laps alone on a circuit or a rally against the ghost of the player's best lap. `game/extensions/time-attack.js` holds
the manifest and the session; it has no adapter in `race-loader.js` and no runtime in `session-loader.js`, since it
plays on the track's own race (`keepsRace`) and the race screen drives it.

- The manifest: `acceptsTrack` is `hasCheckpoints` (circuits and rallies), `maxEntrants: 1` (no opponents, no
  spectator mode, not offered in online rooms), `length: null` with `fixedLaps: 99`: the Races screen greys the
  length box, and the session runs until the player ends it from the pause menu. `names: false`.
- The truck is the player's, with the driver's Garage setup. The HUD shows the lap number with no total.
- Each lap is sampled at 25 Hz from the simulation; a lap faster than the ghost becomes the ghost (the `MTM2GHOST 1`
  text, OpenPhotex `mtm/ghost.ts`) and is kept with the player's data under `ghost:<track file>`. The ghost is drawn
  as a see-through copy of the player's truck that meets nothing.
- At each checkpoint the HUD flashes the gap to the ghost's split there ("Ghost +0.42"), and at each lap its time
  ("New best lap" when it beat the ghost).
- End Race banks the best lap to the Hall of Fame (mode `timeattack`); the Winner's Circle adds no entry of its own,
  as for every extension.

## Shipped extension: Tiny trucks

The track's own race (`keepsRace`: checkpoints, laps, countdown and ending) with every truck a quarter of its size, on
circuits and rallies. `game/extensions/tiny.js` is only a manifest with `truckScale: 0.25`; it has no adapter and no
runtime. The race screen hands the scale to the simulation and to what draws the trucks.

- **Driving (`game/truck-scale.js`, any physics):** lengths go by the scale `s` (hubs, hull, tires, centre of gravity,
  suspension travel), inertia by `s` squared. Weight, grip and the speed in each gear stay as they are. Springs are `1/s`
  as stiff and dampers `1/sqrt(s)`, so the truck sags the same share of its travel and settles as before.
- **Checkpoints** judge a small truck by its full-size hull standing in the same place (`fullHull`): some gates start 6 ft
  up, over a tiny truck's roof.
- **Drawing:** the truck's root matrix is scaled; its model, hubs and lamps stay full size in the body's own frame. The
  chase cameras come in to a quarter of the distance, and the cockpit and hood eyes move with the body.
- **Limits:** a VR cab is still full size. A replay watched after the race shows the small trucks, but a replay file has
  no field for the scale, so one loaded from disk shows full-size trucks on the same paths. In a room, every player needs
  a version with this mode.

## Track format version 6

Not a game mode: an OpenMTM2 extension of the track format, from the open specification "MTM2 track format version 6:
taller tracks and larger worlds" (https://openmtm2.github.io/proposals/track-format-v6, draft of 2026-11-13). The
files are read by OpenPhotex 1.7.3 (`readTxvV6`, `decodeMtm2V6Heights`, `checkMtm2GridSize`, `parseWtr` version 2,
`checkMtm2VegBounds`, the `mtm2Sim` world-size parameters); what the game does with them is here.

What OpenMTM2 supports:

- **Ambience** (the specification's 9.6; any track, not only a `.SI3`): the `.TXV`'s `skyTopColor`,
  `skyBottomColor`, `skyHorizon`, `skyImage`, `fogColor`, `fogStartFt`, `fogEndFt` and `lightTint`. Clear weather
  draws the track's sky (game/ambience.js `ambientSky`: a 256 x 256 sky texture, the gradient by elevation with the
  picture scaled to its width on the horizon, its top quarter fading into the gradient) and its haze
  (`ambientFog`: the colour, the start's share of the end laid over `min(7000, 0.97 x draw distance)`); the tint
  (scaled to a mean of 1 by OpenPhotex) multiplies the sun, the ambient or Natural light's sky and ground light, and
  the unlit terrain in every weather (render/weather-scene.js `applyLight`).

- **Listing.** Every `WORLD\<stem>.SI3` in the mounted archives is a track (worker/catalog.js), with
  `formatVersion: 6` in its catalog entry. A `.SIT` or `.SI2` of the same stem is a different track, listed beside it
  (the specification's 5.1); the two are told apart by their file (`CRAZY4X.SI3`, `CRAZY4X.SIT`). A name typed at the
  console (`map`, Ctrl+L) matches a whole file name first, then a stem. A saved game's race index counts no `.SI3`
  track, since no build of the game lists one.
- **The .TXV.** A `.SI3` track's `DATA\<stem>.TXV` is read by `readTxvV6` (worker/level-load.js `readV6World`): a
  missing record, a formatVersion below 6 or a key of section 6 out of range refuses the track with the message
  naming the key. A formatVersion above 6 loads, and its warning is said as the race begins ("Track format: ...").
  A `.SIT` or `.SI2` track whose level's .TXV carries a version 6 key is refused ("this level is a version 6
  level"), and a negative `terrainHeightBase` is refused, as Community Patch 4 2.0.52.4 does
  (CP4_ENGINE_UPDATES.md 3).
- **Heights.** With `terrainHeightMap`, heights are `terrainHeightBase + sample / terrainHeightStep` feet, held exactly
  in 32-bit floats (`mtm2V6HeightsFt`, the 1/128 ft store of 7.3), on an N or 4N grid, spline expanded at N. They may
  be thousands of feet high, never below 0 ft (CP4 2.0.52.4 refuses a negative base). Without it (256 cells only) the heights follow Community Patch 4's rules
  exactly as for any other track; the `.RAW` the level names is not needed when the map is given.
- **The world.** N (256 or 512) cells a side, W = 32 N feet. The build carries `worldCells` and `worldFt`
  (worker/track-build.js), and everything that wraps or reads a grid takes them from it: the simulation's terrain,
  surface map, ground boxes, per-frame truck wrap, truck pairs, top-crush cars and moving objects (`mtm2Sim`'s
  parameters, worker/sim-worker.js), the SIT's negative places (+W at load), the copies of the world drawn around the
  camera and every nearest copy (shared/scene-frame.js `nearestCopy`, `mapWrap`, `wrapFt`, shared/object-chunks.js
  `blockShift`, all with the world's size as a parameter defaulting to 8192), the course maps, the sounds, the
  replays, the fly-by camera, the lakes, the vegetation, the fog volumes' distance (9.3) and the extensions' play
  areas. A larger world is not drawn further: the draw distance, the chunks and the cells drawn are unchanged.
- **Grid files.** `.CLR`, `.LTE`, `.RA0`, `.RA1` and `.CL0` are checked against N (`checkMtm2GridSize`) and a file of
  the wrong size refuses the track; a missing `.CLR`, `.CL0`, or `.RA1` beside a `.RA0`, refuses the race. `.RA2` to
  `.RA5`, `.CL1` and `.CL2` are never read (CP4 2.0.52.4). `.RA0`/`.RA1` (and `.RA4`/`.RA5`) may be 16-bit, both of a pair alike:
  a box's heights are base + 2 ft a byte, or base + value / step (8.3); without `terrainHeightMap` step 128 and base 0.
- **Lakes and vegetation.** The world's size picks the `.WTR` version (9.1; worker/level-load.js `readLevelLakes`):
  version 1 (256 x 256) on a 256-cell track, version 2 (512 x 512) on a 512-cell one; any other pairing is left out
  with a warning, as a damaged file. A track that is not `.SI3` reads version 1 only, as Community Patch 4 does. A
  version 2 lake is kept anywhere in the terrain's range (`wtrHeightRange`), at or below 0 ft too. A `.VEG` with a tree or a grass tile
  outside the world is left out with a warning, as a damaged one always was (`checkMtm2VegBounds`).
- **Waterfalls.** The world's size picks the `.WFL` version (9.3; worker/level-load.js `readLevelFalls` with the
  world's cells): version 1 (256 x 256) on a 256-cell track, version 2 (512 x 512) on a 512-cell one; any other
  pairing, a version 2 file on a 256-cell `.SI3` among them, is "damaged (authored for a different terrain size)". The falls are built in the track's world (worker/cp4-falls.js): crest segments measured
  the short way at W, the direction check and the walk's water on the N x N `TMAP`, a version 2 crest height checked
  against the terrain's range (`fallHeightRange`, from the track's step and base, or 128 and 0 without
  `terrainHeightMap`), and the walk run on the track's heights as the 32-bit h128 store of 7.3 (`fallGround` with
  `h128`) on its N x N or 4N x 4N grid; without `terrainHeightMap` on Community Patch 4's 16-bit store as before. The
  mist and sound lie in [0, W), the drawn sheets at their nearest copy. A track that is not `.SI3` reads a `.WFL` as
  beta 0.53 does: any major version but 1 "needs a newer build".
- **Masks and detail normals.** A painted mask covers the track's own world once (9.5): the terrain's `_MASK` is read
  at the ground's vertices over W (shared/terrain-mask.js `terrainMaskShares` with the world's size), the water's
  `_WMSK` over W too (worker/track-build.js `loadWaterDetail` hands the world's size to render/water-surface.js), and
  Always On Normal-Terrain's default mask is one texel a tile of the N x N grid. A `_MASK` keeps up to 1024 a side on a
  256-cell world and twice that, 2048, on a 512-cell one (`terrainMaskSide`); a `_WMSK` keeps up to 4096 on either.
  The detail normals (`_DTL`, `_WDTL`) are tiles of 64 ft and 118.7 ft whatever the world's size. On a 256-cell world
  nothing changes.
- **The track's own water.** The `.LVL` `!waterHeight` is read as it is, half feet, with no 510 ft cap
  (worker/level-load.js `lvlWaterLevelFt`; the specification's 10, item 7): a version 6 track's water may stand
  anywhere in its terrain's range, below 0 ft too. 0 is still no water.

What OpenMTM2 leaves out on a world of other than 256 cells, as additions of its own made for a 256-cell world: the
drawn ground (Smooth terrain), the snow cover's depth, the ground, cover and puddle maps the water, rain and snow
read, and the fog's floor map (game/terrain-relief.js, game/snow-cover.js, game/ground-maps.js, game/fog-floor.js).
A Spline or Full Map track already went without the first two.

The specification's section 10 item 9, what the Community Patch 4 analysis has not traced, as OpenMTM2 has it:

- **Camera far plane and fog distance.** Unchanged: the Draw distance and the weathers' fog are the same on any world
  (8.1: a larger world is not drawn further). The fog volumes' distance wraps at W.
- **Sky and sun placement.** The sky dome, the flat MTM1 sky and the backdrops stand round the camera, whatever the
  world's size or height. The sun flare's test of the ground between the eye and the sun wraps at W; its reach
  stays 12,000 ft.
- **Placed objects' visibility around the view.** The world's eight neighbouring copies are placed W apart, and kept
  round the camera at W; the trees, grass, lamps, fog volumes and waterfalls are each placed at the copy nearest
  the camera, at W / 2.
- **Overhead map.** Both course maps fold at W / 2 (`mapWrap`, `wrapRuns`, `courseSegments`).
- **The AI's search for its course segment.** Unchanged: the computer trucks look for their straight by plain
  distance, as the game does, which takes nothing the short way across the edge.
- **Replays and saved games.** A replay's and a saved game's positions are text feet, and a replay is played back
  with its nearest copy at W / 2. A saved game of a `.SI3` track is found again by its track name and level.
- **Values assumed to fit fewer bits.** None found in OpenMTM2's own code: positions are 64-bit numbers, the
  network's truck state 32-bit floats (1/500 ft at 16,384 ft), heights 32-bit floats. The ground boxes' 16-bit
  layers stay `Uint16Array` from the worker to the simulation and the screens (game/ground-boxes.js `groundBoxGrids`).
  The ground map's half floats (the water's and the weather's) are left out on a larger world as above; on a tall
  256-cell track they hold heights to about 65,000 ft from the water, coarser far from it.
