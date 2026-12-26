# OpenMTM2 architecture

How the code is organised and why. The open work is in `PLAN.md` and what was built in `CHANGELOG.md`; the game itself is described
in `MONSTER_EXE_ANALYSIS.md` and its simulation in `MTM2_PHYSICS.md`. What the port draws that
the game did not (smoothed ground, its own water and weather) is specified in `VISUALS.md`.

## Pieces

| Piece | Where | Runs on |
|---|---|---|
| File formats | OpenPhotex, vendored into `src/vendor/openphotex/` | anywhere |
| Simulation (trucks, collisions, AI, race rules) | OpenPhotex `src/sim/mtm2/`, vendored | the sim worker, and Node in tests |
| Install, virtual file system, content catalogue, render preparation | `src/worker/` | the asset worker |
| Race session | `src/game/` | the main thread, driving the sim worker |
| Rendering | `src/render/` (the only code importing three.js) | the main thread |
| Extensions (`EXTENSIONS.md`) | manifests, rules and runtime adapters in `src/game/extensions/`; optional drawing in `src/render/extensions/` | the sim worker and the main thread; pure rules also run under Node in tests |
| Imported extensions (`EXTENSIONS.md`) | format and choice in `src/game/extensions/` (`format.js`, `mutators.js`), reading in `src/worker/extension-store.js`, running in `src/worker/script-host.js` and `imported-mutators.js`, the sandbox in `src/vendor/omc-script/` (generated) | the asset worker reads, the sim worker runs; Node in tests |
| Headset mode | rules in `src/game/vr/`, drawing in `src/render/xr/`, the app's side in `src/app/xr.js` | the main thread; the rules also Node in tests |
| The port's own scenery (`VISUALS.md`) | rules in `src/game/` (`terrain-relief.js`, `drawn-ground.js`, `ground-maps.js`, `snow-cover.js`, `atmosphere.js`, `fog-floor.js`, `water.js`, `ice.js`, `lighting.js`, `ground-detail.js`, `particles.js`, `truck-lights.js`, `replay-effects.js`, `visuals.js`), the mesh in `src/worker/relief-mesh.js`, drawing in `src/render/` (`scenery.js` and what it makes) | the asset worker and the main thread; the rules also Node in tests |
| Screens | `src/ui/` (HTML), `src/app/` (boot, router, settings) | the main thread |
| Multiplayer (`MULTIPLAYER.md`) | `src/net/` (transports, sessions, race glue; no DOM); the protocol modules come from the OpenMTM2 Server project, vendored into `src/net/vendor/mtmnet/` | the main thread; also Node in tests |

## Extension boundary

OpenPhotex owns TRI file formats and simulation behavior from the original games. Optional modes
that the original games never shipped are not OpenPhotex features. They remain OpenMTM2 extensions,
even when they use OpenPhotex simulation primitives. Core game, worker and UI modules call the
generic loaders; only the registries and extension modules know which extensions ship with the app.
See `EXTENSIONS.md` for the contract and the two bundled examples.

## Threads

- **Main thread:** the HTML screens, three.js rendering, input sampling and audio.
- **Asset worker:** copies the install into OPFS, mounts the PODs in `POD.INI` order, lists
  tracks and trucks, and turns them into render data (meshes, textures) and simulation input.
- **Sim worker:** owns the race session and steps it at a fixed 1/60 s. Each animation frame
  the main thread posts the time and the player's input; the worker steps until it catches up
  and returns a snapshot of the previous and current state in transferable buffers, which the
  renderer interpolates. It catches up by at most 0.25 s: wall time it falls further behind (a
  stall, a hidden tab) is dropped, so a hitch never fast-forwards the race.

The asset worker hands the simulation input straight to the sim worker through a
`MessageChannel`. GitHub Pages cannot send the COOP/COEP headers that `SharedArrayBuffer` needs,
so nothing relies on it.

## Input

The race samples every source on the main thread each frame (`ui/screens/race.js` `sampleInput`): the keyboard
(`game/input/keyboard.js`), a gamepad (`game/input/gamepad.js`), the headset's controllers (`game/vr/controls.js`) and
the touch overlay (`ui/touch-controls.js`, rules in `game/input/touch.js`). A gamepad, the controllers and the touch
stick all give the simulation the same joystick input; the gamepad's race buttons (`ui/gamepad-nav.js`) and the touch
overlay's buttons press the player's bound keys, so every key's action lives in one place.

## Errors

No failure is left to the browser's console alone. Everything goes through `reportError`
(`shared/error-report.js`), and `ui/error-dialog.js` shows it as a message box that explains in plain words
what happened and holds a report to copy: the error, what the game was doing, the debug rows and the stack.
Each distinct error is shown once; repeats are counted in the open dialog.

- **Where errors come from:** an exception anywhere on the page and a promise nobody waited for
  (`startErrorReporting`); an exception in a frame (`render/xr/xr-host.js`, which keeps drawing, since three.js
  asks for the next frame only after this one returns); the WebGL context lost; a worker's uncaught exception or
  unwaited promise (`shared/worker-faults.js`, `shared/worker-client.js`); a failed simulation step; and a step
  the simulation has not answered for 10 s (the race's watchdog).
- **Debug rows:** a screen adds what it knows with `addDebugInfo`. The app adds the version, MONSTER.EXE build,
  screen, graphics preset, GPU, window and browser. The race adds the track (name and `.SIT`), game, race mode,
  truck (name and `.TRK`), physics, weather, truck position and speed, camera view, look, position and whether it
  is under water, clock, state and draw distance.
- A worker's reply to a failed request carries the error's name and stack; a request cut short by `terminate`
  is not reported. A single-player race pauses while the dialog is open.

## Data on disk

The game's data lives in the Origin Private File System (the app's own files are kept apart,
in Cache storage: "Without a server" below):

- the install: `POD.INI` and the PODs it lists, copied once from the folder the player picks;
- added archives (`addons`, `src/worker/addon-store.js`): another game's folder, read through its
  own `POD.INI`, or single PODs added in the POD manager (a ZIP picked there adds every POD it holds,
  `src/shared/zip.js`). Each is tagged with the game it comes
  from (the first track script it holds says so), and a file is looked up among the archives of
  the track's own game first, in mount order, then among the rest (`src/worker/vfs.js`), so two
  games' same-named files stay apart. MTM1 and MTM2 are one family, so an MTM1 truck named like an MTM2
  one is shadowed by it; with "Keep MTM1 trucks apart" it is listed again as `MTM1:<file>` and built
  through `preferGame("MTM1")`, a view with MTM1's archives first (`src/worker/truck-build.js`);
- Community Patch 3's loose `WeatherArt` folder, copied with the install to `install/WEATHERART`: its
  skies come before the archives' with "CP3 HD weather" (`src/worker/weather-art.js`; the port also
  carries the community's set in `assets/weatherArt`);
- POD directory indexes, so later visits do not re-read whole archives;
- driver profiles and the Hall of Fame (later milestones).

Small per-browser preferences (look, difficulty, laps) are in `localStorage`
(`src/app/settings.js`).

The Options menu has two separate storage actions. Change base install picks the MTM2 folder again
(or another one) and copies only the archives that are new or changed, and Reload POD.INI mounts
again everything the stored POD.INI lists; both preserve profiles, Hall of Fame entries and
preferences. Clear browser game
data removes both OpenMTM2 OPFS directories, `install` and `userdata`, plus its
`openmtm2.settings` local-storage entry, after an explicit confirmation.

## Without a server

The game's data is in the browser from the day it is installed. What still came from a server at
every start was the app itself. The app keeps a copy of itself in the browser too (Cache
storage), and a service worker answers from that copy when the server cannot be reached. So the
same address opens the game with no server and no network: a headset that was on a cable to a
PC once (`VR.md`, "Running it on a headset"), or any browser gone offline.

**The worker** (`sw.js`, at the site's root, so that its reach is the app's folder) does one
thing. Every request goes to the network first, so a server that answers always gives its own
files, exactly as if the worker were not there. Only when the network fails does the answer
come from the copy; for the page itself, a server answering 500 or above counts as failing. The
app is one page, so any address in its folder that is opened gets that page. It leaves alone:

- anything that is not a GET;
- the game folder a development server offers at `game/`, which is copied once into OPFS and
  not kept twice;
- the requests that make the copy (they carry the header `x-openmtm2-offline`), which must come
  from the server or fail;
- other sites' data that scripts fetch for themselves (other sites' scripts, such as three.js
  from its CDN, are answered like the app's own).

It never writes to the copy and keeps nothing in memory, and a new version of it takes over at
once. It is a classic script, since not every browser runs a service worker as a module.

**The copy** is made by the page (`src/app/offline.js`), at each start, once the page is idle.
The app has no build step and so no list of its files; it finds them as a browser does
(`src/shared/app-files.js`): from the page through every stylesheet, script, static and
dynamic import and worker the files name, with the page's import map for bare names. That
reaches every file under `src/` and `styles/` and the files of three.js the app uses. Only
names written as plain strings can be followed, and the tests keep the app to those.

Each file is fetched afresh from the server, past the worker and past the browser's HTTP cache,
and stored in a new cache. Only when all are in is the pointer to the complete copy moved to
that cache and the copy before it dropped. So the copy is always one complete set of files as
one server gave them; a start that cannot finish (the server stopped, the page was closed, the
browser is offline) leaves the last copy in place. Files from another site carry their version
in their address; when that site cannot be reached but the app's server can, the ones already
kept are carried over.

Every tab makes a copy at its start. Where the browser has Web Locks, making a copy and
removing one take turns on the lock `openmtm2-offline|<root>|lock`: one at a time, the last
copy made is the one kept, and a cache left half made by a closed page is dropped. Where the
browser has none, a queue in the page does the same for that page only, so two tabs can write
at once. Each drops a cache only when its building mark is gone and the pointer does not name
it, so neither drops a cache the other is still filling, and the pointer is left naming a
copy that is there.

| Cache | Holds |
|---|---|
| `openmtm2-app\|<root>\|<id>` | one copy: every file under its address, the page under `<root>` |
| `openmtm2-offline\|<root>` | the pointer, at `<root>__offline__`: `{ cache, files, savedAt }` |
| `openmtm2-building\|<root>\|<id>` | the mark that this copy is still being filled; gone once the pointer names it |

`<root>` is the address of the folder holding `index.html`, so two copies of the app on one
site keep apart.

It needs a secure context: `localhost`, or HTTPS with a certificate the browser trusts (a
browser refuses a service worker behind a certificate it was only told to accept). Where it
cannot work the game runs as before. The setting `offline` (Options, "Start without the
server") switches it off: the copy is deleted and the worker unregistered. Like every option it
takes effect when Apply, Save or Close puts it to use, and is undone with the change when Close
discards it. "Clear browser game
data" removes it with the rest.

For someone working on the app: with a server running, the server's files are always the ones
used. With it stopped, the address still opens the last copy, which is the point, but can
surprise; the Options switch is there for that.

## Coordinates

Game code works in the game's own units and axes: feet, seconds, radians; world y up; body
x right, y up, z forward; orientation as `theta` (pitch), `phi` (roll), `psi` (yaw). The SIT
editor space (2 units per foot horizontally, 2 ft height steps) is converted once, when the sim
world is built. `src/render/world-frame.js` is the only place that converts game feet into scene
units.

## The port's own scenery

`VISUALS.md` specifies it; this is how it sits in the code.

- **The simulation is not touched.** The smoothed ground is a second surface that is only
  drawn. It is one pure function of position (`src/game/terrain-relief.js`) that the asset
  worker cuts into a mesh and the main thread asks where the ground is, so the two agree to the
  last bit. A drawn truck is moved onto it; the truck the simulation steps is not. Where the
  simulation itself stands on a finer grid (a 4x4 Evolution track, always, or a Community Patch 4
  Spline or Full Map track, by its `.TXV`), the asset worker builds that grid
  (`worker/level-load.js`, `worker/evo-track-build.js`), draws it as it is and ships it to the
  simulation, and Smooth terrain is not built over it.
- **Each part has a switch** (`src/game/visuals.js`), and a part switched off is not built: the
  track comes from the asset worker as it always did (`trackVisuals` says what to build), and
  the screen draws it with the code it always had. The Display page's Enhanced graphics section sets the switches by a
  preset, Auto, Off, Low, High or Max, or one by one on Custom (`src/game/graphics.js`). Auto
  picks among Low, High and Max from the graphics card (`src/app/graphics-hardware.js`).
- **One assembly.** `src/render/scenery.js` makes the parts that are on for whichever screen
  draws a track. The weather scene (`src/render/weather-scene.js`) still decides the weather's
  fog colour, light and lightning, and hands the drawing of them to the parts it is given.
- **Fog is in every material.** three.js's fog shader chunks are replaced once, before the
  first material is compiled (`src/render/atmosphere.js`), so nothing in the scene needs to
  know about it and nothing is drawn twice.
- **Nothing reads the picture back.** The water takes its depth, and the rain and snow their
  floor, from a map of the ground made when the track loads (with what stands over the ground,
  so nothing falls under a bridge), and the fog its floor from another, not from the depth of
  the frame being drawn. No part needs a second pass over the scene, which is what lets a headset run it.
  The lens (`src/render/lens.js`) glows what is bright in the finished picture, and anti-aliasing,
  when an optional method is chosen (`src/render/aa.js`), reads that picture too. TAA also reads
  the scene's depth, to drop a point that moved. Both are the flat screen's only, and `scenery.draw`
  decides, each frame, whether a frame goes through them. The puffs of dust and smoke are drawn
  after the scene, over it (`src/render/over-scene.js`): through the lens reading its depth,
  without the lens straight over it, reading nothing. Where they fill the picture many times
  over they are drawn into a smaller picture by the scene's depth. On the plain screen that
  depth is the screen's own, copied into a texture by the browser (the one call in the port
  made on the WebGL context past three.js, which has no such copy). Where a browser will not
  copy it the scene is drawn into a picture of its own first, one the materials colour as they
  colour the screen. three.js keeps that for the screen and a headset's pictures, so
  `over-scene.js` marks its pictures as the second (r169's `isXRRenderTarget`): it is the one
  place that leans on how three.js is made inside.
- **Two parts run on the graphics card between frames.** The ripples and wakes of the water and
  the puddles (`src/render/water-ripples.js`) are one field of waves about the eye, stepped in a
  picture of their own by `scenery.draw` before the scene is drawn, and read by the water's
  shader and the ground's. The land the water mirrors (`src/render/water-reflection.js`) is a map
  of directions from the eye mirrored under the water, worked out by a pass over the map of the
  ground, also before the scene is drawn (`water.prepare`), and read by the water's shader; it
  is the same size on any screen and serves both eyes of a headset. Neither draws anything of
  the scene or reads anything back, and both are drawn with the headset's own drawing set
  aside, so a headset runs them as the flat screen does. A third is the flat screen's alone: the
  fog along every way from the eye (`src/render/fog-state.js`), worked out by `scenery.draw` just
  before the scene, which every material's fog reads its whole slices from (the fog chunks in
  `src/render/atmosphere.js`). Each material keeps its own copy of three.js's uniforms, so what
  every material shares is of the kinds three.js copies without copying (arrays and their
  items): the one picture, kept for every race and only resized, and two arrays of numbers.
  Only the eye it was worked out from reads it; a mirror's and a headset's work their fog out as
  before.
- **Some textures are worked out once.** The noise the scenery reads (`src/render/noise-textures.js`)
  and the water's waves, whose numbers are `src/game/water-waves.js`'s, are made the first time
  a race needs them and kept.
- **Several parts dress one material.** The ground's material takes lines of shader from the
  weather, from the ground's detail and from the shadow cascades; a truck's from the paint and
  the cascades. three.js gives a material one hook, so `src/render/shader-hooks.js` keeps a
  list behind it, run in a set order, with a key a hook that tells two materials' shaders
  apart. What the level's water and the puddles draw alike (the sky they mirror, the rain's
  rings on them) is one piece of shader in `src/render/water-common.js` that both take.
- **What the ground's shader keeps across its lighting is kept small.** On a small chip a
  shader that needs more registers than the card has to spare is shaded eight pixels at a time
  instead of sixteen, every pixel of it. The ground's weather works out what wet ground and
  puddles mirror before the ground is lit and hands the lighting only that light, as light the
  ground gives off; a ground three.js does not light lays it over what it draws instead.
- **The fog stays in the world.** Its floor and its banks are places in the world and its
  clock is the wind's: nothing in it is tied to where the eye is but what is seen from there, so
  a camera that moves fast does not move the fog.
- **The replay draws what the race drew.** `src/ui/screens/replay.js` makes the same scenery
  and the same lamps, and since the game's replay records no wheel contacts or hull strikes,
  reads them off the drawn trucks against the drawn ground (`src/game/replay-effects.js`) for
  the tire effects to throw from.
- **The light is the weather scene's to time and the rig's to make.** `weather-scene.js` still
  says when the light changes (a weather beginning, a flash); with "Natural light" it asks
  `src/render/light-rig.js` for the lights, which takes its numbers from `src/game/lighting.js`
  and its colours from the level's own sky and ground art.

## Frame pacing

The browser asks for a frame at the display's rate and takes what a frame draws as fast as it
is drawn, whether or not the graphics card has finished the frames before it. Where the card
needs longer than the display's interval the frames queue in front of it, and the browser in a
window (measured in Chromium on Wayland, Intel HD 630, 1920 x 1080) let the queue grow to 200
to 450 ms before it stopped asking for frames for 80 to 220 ms while the queue ran down. That
was a picture a quarter to half a second behind the controls, and the FPS counter's 1% low at
10 whatever the average: the stops came every half second on Low at 50 frames a second, and
more often on Max. A headless browser paces itself to the card and never shows it.

So the window's frames wait for the card (`src/render/gpu-pacer.js`, used by the renderer's
host, `src/render/xr/xr-host.js`, and by the replay screen's own renderer). A fence is set behind each frame's draws, and a frame that
comes while the card has two frames still to finish is skipped: the loop is not called, and the
next frame is given the time of both. The card stays busy, a frame drawn while the one before
is drawn, and the picture is at most two frames behind; the frame rate is what the card can
draw, its frames evenly spaced. A fence is read without waiting, and one that has not passed in
a second is let go, so a driver that never signals one costs the pacing and not the game. A
headset paces its own frames and is given every one. The FPS counter counts the frames drawn,
so its rate and lows are the ones seen.

A frame is timed by the refresh it is drawn for (the animation frame's timestamp, `frame-limit.js`
`frameTime`), not by the moment its code starts to run: that moves a few milliseconds a frame
with whatever ran just before it (the simulation's reply, input, a collection), while the
pictures are still shown a whole refresh apart. The race is stepped to the frame's time, so
timed by the moment it ran, its trucks moved by uneven amounts between evenly spaced pictures,
a stutter plainest at 60 Hz. The timer's frames with V-sync off have no refresh and take the
moment they run.

A frame asks the simulation worker to step to its time and draws the answer in the next frame,
so the race is drawn as it was a frame before. When the answer comes after the next frame has
started (the worker or the page slow; on a 60 Hz screen about 12 frames a second, measured on a
MacBook Air M5 with the developer tools open), that frame used to draw the answer before it
again: the trucks stood still for a frame and then jumped two, and a turn showed it as the whole
picture jerking while the frame rate read 60. So every frame draws the race at the time of the
frame before (`src/game/draw-time.js`): an answer for that time as it came, an older one carried
on along its last step, by one step at most. With the answers on time nothing changes.

Nothing in a frame waits on the card either: every call that would (reading a picture back,
asking whether a copy worked) is made once, or not waited for, so the main thread is never held
by how far behind the card is.

Every shader a race draws with is built before its first frame is shown (`weather-scene.js`
`warmPools`, `scenery.js` `compile`): one built in the middle of a race stops the picture for as
long as the driver takes to build it, a tenth of a second and more on a small chip. So what a
race shows only later is made with the scene and hidden until it is needed (the recovery
helicopters, one a truck), and what is drawn in a picture of its own (the ripples' step, the
passes that lay the dust on) is drawn once while the race loads.

## The headset

`VR.md` specifies the headset mode; this is how it sits in the code.

- **One renderer for every race.** `src/render/xr/xr-host.js` owns the WebGL renderer, its canvas
  and the frame loop. An immersive session is bound to a WebGL context, so a renderer per race
  would end the session with each race. The race screen borrows the canvas, hands the host its
  scene and frame function, and gives them back when it unmounts. The host is made on first use
  (`src/app/xr.js`), since it brings three.js with it.
- **The rules are pure.** Where the tracking space goes (`pose.js`), where the driver sits
  (`seat.js`), what the controllers mean (`controls.js`), the camera the cockpit pictures were
  drawn through and how the cab's dials read (`cab.js`), the roll cage as read off those
  pictures (`cab-cage.js`), what a menu holds and does (`menu.js`, `lobby.js`) and the
  preferences (`settings.js`) are plain functions on plain data in `src/game/vr/`, tested
  under Node.
  `src/render/xr/` draws what they say: the cab, the HUD boards, the menu board, the stage
  between races.
- **The scene stays in feet.** The tracking space is scaled where it is placed, and the eye
  cameras are kept in feet too, so nothing else in the renderer knows about metres
  (`VR.md`, "The rig"). `FEET_PER_METRE` lives beside the feet-to-scene conversion in
  `src/shared/scene-frame.js`.
- **The flat camera stands in for the head.** In a headset the race's own camera is put where
  the head is, so the sky, the weather, the shadows and the sound follow the head with the code
  they already had.
- **Menus in the headset are data.** A screen puts a menu on the host's board
  (`context.xr.setBoard`); with none set, the lobby shows. The same board is worked by
  controllers, sticks and keys.

`tools/serve.mjs` is a development server with what a headset needs: the player's game folder
served beside the app (the Install screen then installs from it, `src/install/url-source.js`),
and HTTPS on the network. After one visit the headset needs it no more ("Without a server"
above).

## Reused code

Infrastructure and render preparation come from JSTrackViewer, copied and adapted for MTM2 only:
`src/shared/worker-client.js`, `src/shared/opfs.js`, `src/shared/path-utils.js` and
`src/worker/pod-index.js` so far. Stable pieces move into OpenPhotex later.

## Tracks of other games

`src/worker/track-build.js` builds every track into one result, which the race screen and the
simulation worker take without knowing the game:

- **MTM2 and MTM1** (`track-build.js`): MTM1 is told apart by OpenPhotex's `detectSitOrigin`; it
  draws its own flat sky and its ground tiles without MTM2's overlap, and its stadium block names
  only a model (the place, scale and walled area are measured from the stock drags, see
  `MTM1_STADIUM`).
- **CART Precision Racing** (`cpr-road.js`): the road layer from the `.TRK` and `.TTX`, laid out
  by OpenPhotex's `buildCprRoad`, drawn over the terrain (a mask keeps the ground from showing
  through it) and driven on as a ground layer; walls are immovable boxes.
- **4x4 Evolution 1 and 2** (`evo-track-build.js`, `evo-models.js`): the 16-bit terrain, SMF
  models, RAW/ACT/OPA and TIFF art, Evo 2's trees. Objects collide as the SIT says: rocks by
  their own surface, authored boxes as decks or obstacles, the rest as boxes around their models.

The simulation's ground is an interface (OpenPhotex `Mtm2Ground`): terrain from heights in feet
(`createTerrainFt`), with a road or mesh layer over it (`createRoadGround`). A mesh layer is
asked per truck with its height (`below`), so what stands over a truck is not its ground: the layer
counts down to a foot under the truck's origin or to its lowest wheel centre, whichever is higher
(`game/mesh-ground.js` `meshLimitDropFt`, OpenMTM2's rule), so a vehicle whose wheels sit high on its
body (a 4x4 Evolution 1 rally car) does not fall through the deck it stands on. MTM2's
own physics are unchanged. `docs/CHANGELOG.md` (Next features) has what was decided, and `PLAN.md` what is open.
