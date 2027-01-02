# OpenMTM2 changelog

What was built, milestone by milestone and stage by stage, as the plan recorded it while the work went on. The
current state and everything still open are in [PLAN.md](PLAN.md); a "Not done", "Left" or "Pending" line below is
as it stood when it was written, and the plan's open items list is the one kept up to date.

## v0.9.0, update of 2027-01-02

- **Hall of Fame replays and ghost racing**, brought up to parity with OpenMetalCrush:
  - **Save Hall of Fame replays** (Options, Game; off by default) keeps a replay of the truck you drove from every
    race that enters the Hall of Fame, with the race conditions it was driven under (`userdata/hall-replays/`).
  - The Hall of Fame shows each row's **Play** icon to watch its replay, and a **Race Ghost** key to race against the
    selected recording as a see-through ghost. Classic keeps its original header art and shows the saved lap time in
    the Time column; modern adds the **Fast Lap** column. The selected entry shows its recorded Laps, Weather and
    Physics.
  - Tracks with a saved Hall of Fame recording get a trophy shortcut in the Races track list that opens their Hall
    of Fame board.
  - Boards rank races by the saved fastest lap (race time for older entries, points for Summit Rumbles and
    tournaments), and every result is kept instead of the best ten.
  - **Ghost races** draw the recorded truck from the recording itself on the race's drawn session clock, with name
    tags, course-map markers and HUD map dots. The player starts on the recording's exact grid slot; the recording's
    shared physics and race rules apply while the live driver keeps their own difficulty and truck. Multiple
    recorded ghosts can race together (`ui/screens/race.js`, `game/ghost-race.js`).
- **Race conditions in replays**: saved `.rpl` files carry a trailing `OpenMTM2 conditions` JSON block with the
  resolved physics, recorded difficulty, grid slot, shared race rules, CP4 and driving options, helicopter response
  and wheel repair time. Classic MTM2 and Community Patch 3 ignore the block; older replays still load. Every
  `Settings` key is classified in `game/host-rules.js` as a shared race rule, AI-only host rule or local option, and
  the tests fail when a new setting is unclassified (`game/race-conditions.js`).
- **Replay storage safety**: replay files are written as Windows-1252 so accented names round trip; existing replay
  files are never overwritten; stale replay pruning runs only after a healthy `hall.json` save and a damaged Hall
  file leaves unreferenced replays as recoverable orphans; conditions are parsed backwards from the end of the file.
- **Fixes and cleanup**: Winner's Circle and Hall of Fame navigation no longer duplicates screens after a ghost race;
  Options help text, the Monster Manual and Spanish translations cover the new options and behavior; the replay
  screen saves and opens conditions and character encoding correctly.

## v0.9.0, update of 2027-01-01

- **Sunrise** (Races, Time & Weather, Custom; from OpenMetalCrush PR #66, by och-dx), on tracks that have both Day and Dusk,
  with any weather. The sun stands low, opposite Dusk's. In single races and fly-bys only: replays and online races keep
  the weather's own time (`game/weather.js` `sceneWeather`, `game/lighting.js` `morningSun`).
- **Hill Following has clearer names and a new choice** (Options, Advanced, Cameras; from OpenMetalCrush PR #71, by och-dx):
  Classic is now Standard, Advanced is now Aggressive, and **Balanced** is halfway between the two. Your setting and the
  default stay as they were.

## v0.9.0, update of 2026-12-31

- **Hood view for every truck**, from Community Patch 4: the camera sits over the back of the hood, at a height worked out from
  the truck's own body. It comes after the cockpit on the Camera key, in every camera system and in replays, and can join
  the short view cycle. 4x4 Evolution vehicles keep the Hood view they had (`game/hood-eye.js`, [CP4_EXE_ANALYSIS.md](CP4_EXE_ANALYSIS.md) 25.5).
- **Deathmatch, Combat, Race & Rumble and every other mode with a board of its own draw again.** The race stopped with
  "extensionHud is not a function" at its first frame, over a picture from inside the truck, on any track and with any
  truck (reported on A Crazier Eight with 32 trucks). What imported extensions draw on the screen had taken the name of
  the function that makes a mode's board (`ui/screens/race.js`). `tests/import-names.test.mjs` finds any such name.

## v0.9.0

- **Extension Manager** (Options, Extensions): every extension in one list by name,
  and beside it the chosen one's category, version, author and the game versions it works in, its settings, and a button
  to disable or enable it. The ten built-in modes can be switched off, which takes
  them out of the Races screen's Mode list (`ui/extension-manager.js`, `settings.disabledExtensions`).
- **A mode's laps, minutes or goals are set on the Races screen alone**, no longer in Options too.
- **"Names over the trucks" is no longer an option of Combat and Deathmatch.** Both start with the drivers' names on, as
  the other modes do, and the Names key (N) changes it in the race.
- **Extensions can be imported from a POD**, exported, switched off and removed. The same file works in OpenMetalCrush;
  the format is on the OpenMTM2 Project site (`proposals/extension-format.md`). This version runs mutators that change
  how wheels drive and brake, in single races only. Imported modes and online rooms are still to come. Races with a
  mutator on give no Hall of Fame entry, Time Attack record or ghost. See
  [EXTENSIONS.md](EXTENSIONS.md#imported-extensions).
- **MTM Drivetrain**, OpenMetalCrush PR #45 by och-dx as an extension, is the first: a handbrake and seven wheelspin
  choices.
- **32 Trucks**, a new extension: races of up to 32 trucks, wherever eight can race. The others line up behind the first
  eight along the road. Not on drag strips, in Parallel races or online. Pick them in Computer Opponents, or press Fill:
  up to 31 against your own truck, or 32 with Spectator mode ticked.
- **Simulation Drivetrain**, a new extension from OpenMetalCrush PR #58 by och-dx: the engine, torque converter, gearbox,
  differentials and brakes of a real monster truck, for the player's truck. Its diesel, supercharger and nitrous have their
  sounds, the exhaust can smoke and burn, and trucks crash by their weights. A 4x4 Evolution truck under its own physics
  is driven by its own engine, gears and differentials. A readout shows the torque and speed of each wheel. It is not part
  of the game itself.
- **Extensions can do more**: replace a truck's whole drivetrain, change its weight, springs and gears, make room for more
  trucks, and read a new key, Extension Action (E; Options, Keys). They can also have sounds of their own, throw smoke and
  fire, draw on the race screen, decide what happens when two trucks crash, and keep settings for each truck ("Settings for" on the extension's
  page). See
  [EXTENSIONS.md](EXTENSIONS.md#imported-extensions).
- **Type filter in Computer Opponents**, as in Driver Check-in.
- **Time & Weather**, as in Community Patch 4 beta 0.56: "Custom..." at the end of the list picks the weather and the time
  of day apart, such as rain at night. It works in online rooms too.
- **The pit stop (X) takes as long as "Wheels back on after"** (Options, Game), or 2 seconds when that is never.
- **Trees of 4x4 Evolution tracks are solid, and lean when a truck pushes them.** They were not solid at all. As in
  4x4 Evolution 2, the trunk stops the truck and the tree leans up to 10 degrees while it is pushed, less the thicker it is.
- **A fly-by has the loading bar.**
- **About** names the project, then OpenMTM2 Web with its version and build, in bold on the menu's own background.
- OpenPhotex 1.7.10 and the server 0.4.6's protocol.
- OpenPhotex: an optional wheel hook in the MTM truck step (`sim/mtm2/truck/wheel-hook.js`). Without a mutator the
  physics are the same to the last bit.
- **Races screen redone on the modern menus.** A tab for each game with tracks (MTM2 with MTM1's, EVO with both
  Evolutions, CPR, TV/F3, HB), no header row, and more room for the names. The track's picture has the games' own shape
  and fills its frame, with "Circuit (MTM2, SI2)", its POD and its location in the corner. Clicking it opens
  everything known of the track, its `.TXV` included. Mode, laps, weather and Computer Opponents are larger, in one row
  under it. "Selected" is gone. (`ui/screens/race-select.js`, `ui/track-details.js`)
  The game tabs are drawn as folder tabs on one box with the filter and the list, and the labels are Arial, as
  Driver Check-in's.
- **Driver Check-in says which truck format a truck is**: MTM2 (Classic), MTM2 (2.1) or MTM2 (2.2).
- **The game no longer looks at MONSTER.EXE.** What is mounted decides: the classic menus are offered when their
  pictures are there (the trial, the full game and its official patches), the 3D cockpit when Community Patch 4's or
  the free pack's default cockpit is. Only the start-up files, sounds and trucks are required, found by their files and
  not by archive names. The installed version is no longer shown. (`install/game-content.js`)
- **PODs can be dragged to a new place in the POD manager.** Up and Down stay. The free pack's rows stay first. (`ui/pod-manager.js`)
- **TXV6 sky and fog settings** (Options, Advanced, OMTM2): Track sky colors, Track sky image and Track fog, each on by
  default, switch a version 6 track's own sky and haze on or off (`txvSky`, `txvSkyImage`, `txvFog`). They apply from
  the next race. The track's light tint has no switch.
- **Options tidied up:**
  - "3D cockpit" and "Cockpit shadows" are gone from Advanced, CP4. The cockpit is the one the mounted archives hold, 2D or
    3D, and a 3D one always has its shadows. A choice stored as off no longer counts.
  - "Skip hidden scenery" is gone from Advanced, OMTM2: hidden scenery is never drawn.
  - Course map, Checkpoints on the map, Map line thickness and Map transparency have their own section, "Minimap", in
    Advanced, OMTM2. "Race rule walls" moved from MTM1 to CP4.
  - Renamed: "MTM2 Classic water reflections", "MTM2 Classic truck reflections", "Default Circuit laps", "Default Rally
    laps", "Default Summit rumble minutes" and "CPR user skill level".
- **OpenPhotex's newest fixes** (1.7.9, after 8fae578): MOD music plays arpeggios, loops and repeated rows right, a "->" or
  "//" inside quotes no longer splits a line of a 4x4 Evolution script, and damaged files with impossible counts no longer
  hang the game.
- **The finder (F) works with Community Patch 4's new cockpit.pod in the place of the game's own.** Its art is only in the
  original COCKPIT.POD, so nothing was drawn. The game now draws the ring, arrow and dot itself where the art is missing.
- **The 3D cockpit is no longer pale and blue-gray in the shade.** Natural light lit the inside of the cab with the whole
  blue sky, as if it had no roof. That light is now half as strong there, and nearly neutral. (`render/cockpit-shadows.js`)
- **A track's sky picture is drawn at any size.** Only square ones were, so most were left out without a word. One at
  least 6 times as wide as high goes once round the horizon; any other covers a quarter, four times round. Without sky
  colours it lies over the level's own sky.
- **Parts with an animated texture glow, as in Community Patch 4.** On ZooN MooN in Pitch Black the track lights'
  lamps, the lightning, the flag and the static now stay bright. Only the animated part glows, not the post or tower
  that carries it. (`render/track-scene.js` `glowingCycles`)
- **4x4 Evolution trucks have their suspension**: the drive shafts, control arms, shocks, leaf springs and driveshaft,
  each as the truck's `.TRK` asks. The game makes them in code, so no model file holds them, and trucks without a solid
  axle (the race trucks, HumEVsRE.POD's Hummer) stood on nothing. AMT's bars and shocks are no longer dark from one side.
  (`game/evo-suspension.js` `evoOwnParts`; both reports from OpenMetalCrush)
- **From Community Patch 4 beta 0.56** (read from its EXE; its author provided no source code), in both games:
  - **CommPatch4 and OMTM2 physics:** the automatic gearbox no longer costs 10 % of the torque, Reverse pulls while the
    truck still rolls forward, and a pushed prop comes out of the ground as it travels instead of popping out. The MTM2
    and MTM1 physics are unchanged. (`worker/sim-worker.js` `OMTM2_EXTRAS`, OpenPhotex `autoShiftTorque`, `reverseTorqueRpm`, `sunkProps`)
  - **Accurate hit spin** (Options, Advanced, CP4; off by default), for the same two physics: a prop hit off its center
    spins, moves less for it, and slows by the ground's friction. A prop whose model has Community Patch 4's `MPHY`
    record turns about its own center of gravity. An online room uses its owner's choice. (OpenPhotex `sim/cp4/hit-spin.js`, `worker/sim-worker.js`)
  - **Loops built of flat boxes hold a truck**, for the same two physics (not with Classic collision), and the chase
    cameras follow it round, in replays too. An edge of a crushable car met at a glancing angle no longer throws a wheel
    further than two tire radii.
  - **Modern ramps:** a truck whose rear wheels still touch a box or ramp level with the lip gets the ramp's launch too;
    one standing on end is neither turned nor launched; and the slope is right where an axle stands on a box or the ramp's
    foot is off the ground. (OpenPhotex `sim/cp4/box-loops.ts`,
    `modern-ramp.ts`, `edgeDepthRadii`; `game/surface-models.js` `cameraSight`)
  - **Vehicles that crush where they are pressed**, for the same two physics: a vehicle box whose model has Community
    Patch 4's `MCRU` record dents under the tires and the truck's body toward the crushed shape its author made, and
    trucks drive over it and over rows of them without hanging between two. With the MTM2 and MTM1 physics it stays a solid
    box. "Realistic car crushing" adds the glass, dust and sparks. Replays show the dents, the fly-by does not. (OpenPhotex
    `sim/cp4/crush-car.ts`, `game/model-crush.js`)
  - **AI Speed** goes from 50 to 130 %, with its own value for drag races and for Summit Rumbles (Options, Game), and
    one remembered for each track, set in Computer Opponents. An online room uses its owner's. (`game/ai-speed.js`)
  - **Hide** in the replay's controls, or H, puts the bar away; H brings it back. (`ui/screens/replay.js`)
  - **The racing line lies on ground boxes and ramps**, and crosses short gaps between them. (`game/line-ground.js`)
    See [CP4_056_FEATURES.md](CP4_056_FEATURES.md).
- **The lobby says what you don't have.** A track or truck in the room that is not installed is named under the list, and
  "Get them" opens a window with each one, where it is on mtm2.com and a place to drop its ZIP. It is mounted without
  leaving the room. mtm2.com does not let other sites read its list or its files yet, so the browser game links to the
  site; the download works by itself if that changes. (`game/lobby-missing.js`, `ui/missing-dialog.js`)
  Where several of mtm2.com's items hold the file, a track with the host's own checksum comes first, then the newest.
- **Snow on props.** With Snow cover, snow settles on the track's objects as it does on the ground: on what faces up, less
  along the course, none under a roof. A prop that is knocked away sheds its snow and has it back after four minutes.
  See [VISUALS.md](VISUALS.md#snow-on-props). (`game/prop-snow.js`, `render/prop-snow.js`)
- **Drag weekends in online rooms**, with computer trucks: on a drag strip the room's owner fills the field to 4, 8 or 16
  trucks or leaves it to the people. Everybody qualifies at once, a round's pairings are run at once, and who is out
  watches. A computer truck is driven by the machine of the person it races. Rooms are shared with OpenMetalCrush. Needs a
  room server with `dragWeekend/1`. (`game/events/net-weekend.js`, [MULTIPLAYER.md](MULTIPLAYER.md#drag-weekends))
- **Community Patch 4 beta 0.56's new 3D cockpits** (cockpit_hipol.pod, cockpit_lopol.pod), mounted above cockpit.pod: the
  shifter shows the gear by its lamp's own letter, in the gear's color, at any resolution; the six small needles are lit
  with the headlights (where they are is from OpenMetalCrush PR #48 by och-dx); rubber and padding are dull and the metal
  shines, as the files' reversed shine masks mean it. (`worker/cockpit-atlas.js`)
- **An added 3D cockpit is used.** It takes the place of the free pack's, which came first whatever the POD manager's order
  said (`worker/cockpit3d.js` `cockpitView`, `worker/vfs.js` `freePackLast`). Without the pack, the order now counts for it: an
  archive holding only a cockpit was not known as MTM2's, so it was looked through last wherever it was
  (`worker/addon-store.js` `detectArchiveGame`). The free pack itself now has Fila's low poly cockpit of beta 0.56.
- **Normal maps are read exactly** (`worker/art-texture.js` `decodeDataTexture`). The browser's own decoder loses a
  picture's color where its alpha is 0, which in a normal map means "shiny": those texels had a wrong normal, on trucks too.
- **Less work on tracks with thick vegetation**, such as Terramar Speedway (OOPSTERR.POD). Driving past plants no longer has
  every shadow map drawn again; a shadow map takes only the vegetation that can throw a shadow into it, and grass only within
  500 ft; and thick grass is in chunks of 256 ft, so less of what is out of view is drawn. (`render/vegetation.js`,
  `game/vegetation.js`, `render/sun-shadows.js`)
- **"Vegetation shadows"** (Options, Advanced, CP4), on by default, from the next race: off, Community Patch 4 vegetation and
  4x4 Evolution's trees cast no shadow. Also in OpenMetalCrush. (`cp4VegetationShadows`)
- **Vegetation no longer comes and goes suddenly in the distance.** Between 900 and 1,000 ft, where a tree's model turns
  into its flat card, nothing shows through it any more, and with TAA it reads as a smooth fade. Far trees fade over 400 ft
  before their square of the world goes to its other side, where they came and went a whole square at a time. A tree's
  shadow fades with it. Also in OpenMetalCrush. (`render/vegetation.js`, `render/aa.js` `ditherFrame`)
- **On a Mac the mouse pointer shows in a race while Command is held**, for the crosshair of the system's screenshot of an
  area (Cmd+Shift+4). Also in OpenMetalCrush. (`ui/screens/race.js`)
- **MTM2 Classic water reflections are not drawn while hills hide all the water.** (`game/water-watch.js`,
  `render/water-mirror.js`)

## v0.8.2, update of 2026-12-25

- **Races no longer stop with "WebGL context lost" as the first dust is thrown** (Rich particles, so Low, High and Max;
  reported on an Intel Arc 140T). The likely cause: 0.8.2's dust read the sun's shadow maps in its vertex shader. It now
  reads them where each point is drawn, one test a point (`render/particles.js` `airSunlit`). Awaiting the players' test.
- **Rich particles' dust shows without sun shadows too:** WebGL refused to draw it where a shadow map was missing.
- **Chase cameras no longer drop inside low cars** (rally cars made for 4x4 Evolution, Tiny trucks): the line from the
  truck to the camera starts at least 5 ft over the ground (`game/cameras.js` `CAMERA_LINE_FT`, the port's own). The
  game's trucks are placed as before.
- **Hill Following** (Options, Advanced, Cameras; from OpenMetalCrush PR #47, by och-dx) replaces the "Follow the slope"
  switch: Off, Classic (what the switch did) or Advanced, which reads the road 42 to 128 ft ahead so the camera eases over
  a crest before the truck does, knows bridge decks, and works out where a jump lands. **Advanced is the default** and the
  OpenMTM2 preset's; the classic presets stay Off. Settings with the switch off stay Off, and the rest move to Advanced
  (`game/cameras.js` `hillPreview`, `game/camera-decks.js`).
- **Load race starts the track it was saved on.** Races on MTM1, CART Precision Racing and 4x4 Evolution tracks all loaded
  as Farm Road 29. Files saved before this load rightly too, and one whose track is not installed says so
  (`game/saved-race.js` `savedTrack`). A save made on a track whose file name two
  games share now holds the right one's data.
- **Tracks of two games with one file name are told apart** (4x4 Evolution 2's Castle Rock and Monster Truck Madness 1's
  Highlands Rally are both `CASTLE.SIT`): GO, fly-by, tournaments, the last track, its laps, the Hall of Fame, ghosts and
  the replay after a race all take the one picked, not the first of that name. The later one is kept as
  `EVO2:CASTLE.SIT`; every other track keeps its plain name, so nothing saved is lost (`shared/track-files.js`). Online,
  the title sent with the file says which. A saved `.RPL` names the file alone, so it still opens the first.
- **Error reports name the race again:** the track, truck and positions were lost to "v.toFixed is not a function".
- **"Error creating WebGL context"** now says what to do: close the browser completely and open it again.
- **Skip start screen** (Options, Game; `skipStartScreen`, off by default): at launch, open Driver Check-in instead of the
  Start screen. An invite link still opens its room.
- **Automatic full screen** (Options, Display; `autoFullscreen`, off by default): entering a race puts a windowed page full
  screen, and leaving it returns to a window. A race started while the menus were already full screen stays full screen.

### GOLD mode

- **Collision boxes follow moving and moved objects** (`render/collision-overlay.js`, `ui/gold-mode.js`, `ui/screens/race.js`): Ctrl+B's boxes now move with type 10 and 13 moving objects (trains, planes, tanks), 4x4 Evolution path objects and attached parts, and objects pushed or knocked from their original place, including ones the simulation has stopped reporting. Drive-through and camera-facing animated models get boxes too, spanning their key frames, and a 4x4 Evolution tree's trunk box follows its lean when a truck touches it. Boxes are drawn at the frame's interpolated pose and at the copy nearest the camera across the world seam; a drawn box under a moved model has its `drawOffset` undone so it matches the simulation's collision box.

### Controls and cameras, from OpenMetalCrush

- **FOV zoom** (Shift with + and -, or Shift and the mouse wheel): a lens over every view, apart from the camera's distance,
  kept between races. Recenter Camera resets both. A Mouse page switch turns the wheel's off (`mouseWheelFovZoom`), and
  Camera Zoom In and Out are now called Camera Distance In and Out.
- **Zoom readout:** the distance, camera or FOV zoom shows on the screen for three seconds as you change it.
- **Several keys or buttons for an action:** Options, Keys adds, changes and removes them one at a time, and says which
  action a key was taken from.
- **The right stick's four directions** can be given to any camera action, or taken off, in place of the "Enable Right Stick
  Camera Control" switch. Setups with it off keep the stick free.
- **Ctrl can be a race key.** Only GOLD's Ctrl+T, B, W and Y and Z mode's Ctrl+L stay shortcuts. The browser keeps some of its own.
- **Look Back** held in an outside view no longer loses the turn the mouse gave the camera.
- **MTM2 Blimp** (Options, Advanced, MTM2; `mtm2Blimp`, on by default): off, no blimp flies over the track and none is heard.
- **Key lists:** System, Replay, Free Camera and GOLD / Z-mode pages in Options, Keys show the keys that cannot be changed.
- **3D cockpit:** the small dials light with the headlights, and the default cab's coincident parts no longer flicker
  (`worker/cockpit-cab.js`). A `.CPT` may name its lit textures with `BACKLIT` (Community Patch 4 beta 0.55 hotfix 3).

### Lamps and picture, from OpenMetalCrush

- **Headlights light more of the road:** their light on the ground is wider, stronger, softer at the edge and reaches twice
  as far. The rays in the air and the lamps' own glare are fainter. Track lights look as before.
- **Roof lamps light the ground too,** beside the headlights, and not the inside of the truck's own 3D cab.
- **Tail and reversing lamps light the road behind the truck,** brighter under the brakes (`rearPools`). Not in replays,
  which keep no brakes.
- **Lamp glows face you in every view,** the mirrors too, and tilt with the truck. The game's stock lamp flares are now a
  soft round glow (`render/lamp-glow.js`).
- **Beacons flash and light the scene together** (`lampPhase`): the light sweeps round with the flash, each lamp in its own
  colour, up to eight at once, and any truck's beacon lamps count, not only Monster Patrol's.
- **The Headlights key has a stop between** on a truck with roof lamps or beacons: all lamps, headlights alone, off.
- **Lighting page** (Options, Display; `lighting`): headlight, roof light and beacon reach, rays and strength, with Reset to
  Default and Apply Modern Preset.
- **Reversing lamps on MTM1 trucks,** seven turning beacons on MTM1's Monster Patrol, and the free pack's Iron Verdict has
  its roof lamps switched as roof lamps.
- **Night is darker,** and yellow paint and signs glow less in the dark: **Night glow** sets how much (`nightGlow`).
- **Dust and smoke in shadow** no longer catch the sun (Rich particles).
- **RCAS sharpness** (Options, Display, Advanced; `sharpness`, 50%): sharpens what TAA softens.
- **Ambient occlusion (GTAO)** (Options, Display, Advanced; `ambientOcclusion`, off by default): soft contact shadows under
  trucks, bridges and rocks.
- **Wet trucks dry in 15 seconds** once out of the rain, evenly, instead of over about a minute.

### 4x4 Evolution trucks

- **Fitted parts, as the games draw them:** a truck shows the bush guard, fog lights, skid plates, roll bar and so on that
  it is sold with, and no others. This needs 4x4 Evolution 2's `PARTS.POD` mounted, which serves Evo 1's trucks too;
  without it trucks show no parts. Before, every truck wore every part its model holds (EVO2_EXE_ANALYSIS.md 6.8).
- **Evo engine counters** (Options, Advanced, EVO; `evoEngineCounters`, on by default): oil pressure, water temperature, fuel
  and boost over the drive mode, for Evo 1 and 2 vehicles. Neither game works these out, so the figures are the port's
  own and never affect driving (`game/evo-engine.js`).

### Community Patch 4 beta 0.55 hotfix 3

- **Modern Ramps:** a ramp with Traxx's Modern Ramp values launches trucks by them (CP4_EXE_ANALYSIS.md 25.2).
- **Rumbles in tournaments:** a season may hold Summit Rumbles, 1 to 20 minutes each, scored by place.
- **Cockpit shadows** (Options, Advanced, CP4; `cockpitShadows`, on by default): the 3D cockpit's roof and pillars throw
  the sun's shadow on the dash (`render/cockpit-shadows.js`).
- **Online with beta 0.55:** the game announces and accepts its network version, 0x3406. Before, each side refused the other.

### Top-crush cars

- **Realistic car crushing** (Options, Effects; `realisticCrush`, on by default): a top-crush car dents where the tires
  press it. One wheel leaves its own track, the next pass flattens more, and the sides bulge and crease (`game/car-crush.js`).
  Glass, bits of metal and paint, dust and a few sparks fly with a crunch, more the faster it is crushed, and a flattened
  car steams for a while (`game/crush-effects.js`). It is a sight only: the trucks drive over the car as before.
- **The flattened cab stops level with the body,** as in Monster Truck Madness 2. Before, it was played on to its last
  frame and vanished inside the car. This holds with the option off, too.

### Fixes

- **The helicopter has its two rotors:** the game's own, one over each end, in place of the port's single one.
- **The race screen loads again:** an import from the wrong file kept every race from starting on `develop`.
- **"This track cannot be loaded"** can be closed again.
- **The chosen gear in its colour:** Reverse red, Neutral green, the rest white, on the gear strip, the 2D shifter and the 3D
  cockpit's plate, from OpenMetalCrush.

### Destructible trucks

- **Flags:** a `.TR2` truck may fly up to four flags that hang, stream out with the speed and swing with turns and jumps.
  A flag hangs with its part and goes with it. It is a sight only: nothing about it is sent or recorded (`game/flag-cloth.js`, `render/truck-flags.js`).
- **Real cloth for flags near the camera** (`game/flag-sheet.js`): within 150 ft a flag folds, curls at its free end, flutters with the
  speed, and drops and settles when the truck stops. Farther off it keeps the lighter motion.
- **Engine sounds:** a `.TR2` may bring its own engine and gear change sounds, heard by everyone in the race and in its
  replay. A sound that is missing leaves the game's.
- **Trucks' own engine sounds** (Options, Advanced, OMTM2; `truckEngineSounds`, on by default): off, every truck keeps
  MTM2's engine. It works at once, in a race too.

### Weather

- **Rain and snow no longer fall under bridges, ground boxes and big models in the game's own sprites**
  (`render/weather-scene.js` `fall`, `game/visuals.js` `trackVisuals`, `render/ground-textures.js`
  `createGroundTexture.floorAt`): the cover map is now built wherever rain or snow may fall, whatever the
  graphics switches draw, and the classic sprites stop at the same floor as Volumetric weather's fields: the
  highest of the ground, the cover over it and the water. Low and Off presets, and custom setups with Volumetric
  weather off, no longer show rain or snow inside tunnels, under bridge decks or under large models.
- **The cover map is coarse** (`game/ground-maps.js` `buildCoverMap`): one sample a 32 ft terrain cell, from the
  ground boxes' own `.RA0`/`.RA1` cells and the bounding boxes of static models at least 32 ft across, with no
  triangle scan. It builds in a few milliseconds instead of about 50 ms and holds 256 KB instead of 4 MB; only
  huge cover (tunnels, bridges, large roofs) shelters, not poles, signs, shrines or truck-sized props.

## v0.8.2

### Classic menus

- **Hall of Fame from the Winner's Circle:** the Hall of Fame button opens the track's board on the place the race just took and highlights it, scrolling it into view, instead of always highlighting the first entry.

### User reports (RuDeE)

- **Clipped cones no longer ride the truck:** light objects (Crazy 98's cones, mass 0.09) were never given a motion of
  their own, so one that a truck clipped stayed on its nose all race. Any object with a mass over 0 moves now, as in
  MONSTER.EXE (its test is the mass's sign, misread as "at least 1"; OpenPhotex, MTM2_PHYSICS.md 14.15).
- **Pushed objects move smoothly:** objects trucks push about were drawn at the simulation's 60 steps a second while the
  trucks beside them were drawn between steps. They are drawn between steps too (`render/object-pose.js`).
- **Trucks falling again and again on 4x4 Evolution tracks:** Evolution 2's Egypt and Yukon end on a straight that runs
  beside their first one, a join the course rule cannot make. The whole course was dropped, and the trucks were lifted and
  dropped at the start for ever. That one join is now a straight (`bridgeBrokenJoins`). The EVO drivers also no longer get
  MTM2's resets and helicopter.
- **Combat and Deathmatch:** a badly hurt truck's smoke and flames come from the bed, over the rear axle.

### Steering wheels

- **Options, Keys, Gamepad, Steering wheel:** set the wheel, the accelerator and the brake one by one by moving each
  when asked, so any make works, pedals on their own USB device too. Turn for full lock and a dead zone are sliders.
  The wheel's buttons and paddles are given to actions as a gamepad's are. No force feedback, clutch or H-shifter yet
  (`game/input/wheel.js`).

### Tiny trucks

- **A new mode in the Races screen:** the track's own race with every truck a quarter of its size, as heavy and as fast
  as ever, under any physics (`game/extensions/tiny.js`, `game/truck-scale.js`).

### Destructible trucks

- **MTM2.2 trucks (`TRUCK\<name>.TR2`, [DESTRUCTIBLE_TRUCKS.md](DESTRUCTIBLE_TRUCKS.md)):** hoods, bumpers, beds and cabs
  hang from their hinges and come off wherever trucks are damaged: with Crash damage, Wheels damage, in Combat and in
  Deathmatch. A loose part is an object trucks push about, its lamps glowing for three seconds. Any repair puts the
  parts back. It is a sight only: driving and hit points are as before.
- The parts are fibreglass: a crash bends and crushes them wider and deeper than the frame, up to 2.5 ft, and a hard hit
  or two already loosens them.
- Of a `.TR2` and a `.TRK` of one name only the `.TR2` is listed. Saved games, the classic network game and replays
  saved for MTM2 name the `.TRK`.
- Rooms carry the parts with the damage code (server update needed; without it the parts stay on for the others), and
  replays keep them.

### Race look

- **Classic dust takes the scene's light** (Natural light, from OpenMetalCrush): the game's dust puffs dim in a shadow
  and take the sun's colour at dusk, by the sky's and the sun's light and the sun's shadow maps
  (`render/tire-effects.js` `dustLight`, the shared `SUN_REACHES_GLSL` of `render/sun-shadows.js`); in the open they
  stay as bright as before. "Rich particles" puffs are drawn apart from the scene's lights and are not shadowed yet.
  The sun's light on both kinds falls off with its height as it does on the ground (`game/lighting.js` `sunOnDust`), so
  dust at Dusk no longer glows several times brighter than its road.
- **Truck lamp lenses are flat decals on the body** (`render/truck-object.js` `placeLens`, `lensPlaneGeometry`;
  `game/truck-lights.js` `lampDecalAxes`): each lamp's bitmap now sits at the lamp's body position, turned by its
  heading and pitch, upright and mirrored for lamps on the body's right (`x > 0`), as the game draws it
  (`MONSTER_EXE_ANALYSIS.md` 11b). It rolls and tips with the truck instead of billboarding to the camera; the base
  look and "Truck lamps" both use it, and the gantry's glows stay sprites.

## v0.8.1

### Classic menus

- **Winner's Circle and Hall of Fame** use larger place icons, black text, a blue selection and shorter
  times. The Hall of Fame button sweeps gold, the record notice sits lower, and the globe fits its frame.
  Open Winner's Circle from Options to revisit your latest results this session without scoring the race again.
- **Races** now shows track icons and keeps the selected track in view. Click either funnel to show a filter
  above its column. You can type immediately after opening the name filter. Hiding a filter pauses it without
  clearing it. Both filters remember their values and visibility when you restart the game.
  The game also remembers edited laps or Summit Rumble minutes separately for each track.
  The location now runs vertically along the right edge, outside the track picture.
- **Multiplayer** shows a single Ready button with transparent corners. Chat uses black for regular messages,
  red with a green exclamation badge for high priority, and blue for private messages. The priority checkbox
  has separate check and uncheck sounds. Room controls have a solid background for readability.
- **Garage** lets you click the tire and suspension labels as well as the buttons. Selections show a wheel nut
  and play an air wrench sound. The transfer gear slider and readout are bright green.
- **Classic menus** use the original button states and animated highlights. Driver Check-in
  and Races controls fit their artwork more closely. Hovering over a field gives it keyboard
  focus and turns its text yellow without a focus outline. Up and Down step through dropdown choices.
- **Menu sounds** stay quiet on hover. Dragging off a pressed button plays a tick, and turning a key on
  the main screen plays the ignition sound.
- **Fullscreen** keeps the Restore button available when you switch screens. The window controls and Options
  button match the classic artwork. The Monster Manual's Back button now sits at the bottom right, clear of POD Manager.

### From OpenMetalCrush and its pull requests

- **Helicopter response** (Options, Advanced, MTM2): Fast (1.5 s to arrive, 5.5 s to carry the truck), the default and
  the OpenMTM2 preset's, or Classic (5 s and 10 s), the MTM2 Classic preset's. A rescue flies straight legs over the
  terrain, ground boxes and solid models (the upper convex hull, its 8 ft clearance eased in over the first 16 ft),
  lets the truck go 8 ft over a drop raised onto solid decks, and keeps the helicopter clear of water. The race
  console's `helipath` (0 off, 1 direct, 2 path, or a cycle) draws the drop or the route through the scenery, with a
  ring where the truck lands (OpenMetalCrush PR #19 by CH-MM5).
- **Camera options** (OpenMetalCrush PR #20 by och-dx): Camera Zoom In and Out keys (Numpad * and /); held, or the
  mouse wheel, they zoom every view but the Hood, the cockpit's lens included, and Recenter Camera resets the zoom.
  Options, Keys groups the actions by purpose, a Mouse page holds the mouse camera, the wheel zoom and its direction,
  and the Gamepad page a switch for the right stick's camera control. With the short camera cycle on, the number keys
  pick its first ten views. A view's name says its camera system where two have it ("Chase Far (MTM2)"). Shift alone
  no longer stops the camera tilt keys. Key bindings saved in Options during a race apply at once.
- **Look Back** held or latched, chosen apart for the cockpit and for the outside views; a held Look Back no longer
  changes the view's own turn, and the Hood looks back as the cockpit does (OpenMetalCrush PR #25 by och-dx).
- **The race console's `camera`**: the camera settings, a view by number or name, the Options' camera page, or the
  camera settings back to their defaults; not in a network race.
- **Spectator mode** starts in the free camera, where a fly-by starts. P holds the race and lets it go without the
  pause menu (Escape's), the cameras still moving. Over the free camera every map checkpoint is blue and the finder is
  off. O cycles nothing, the lap and clock, then those and the keys, starting with all of it.
- **Paint's sun glint follows the weather**: a small point in Clear, smaller at Dusk and Night, none when overcast, where
  Community Patch 3's sun highlight is off too. Night's sky is darker (0.35), and the backdrops at Dusk and Night are
  shaded as the far terrain is.
- **Truck lamps** (OpenMetalCrush PR #25 by och-dx): red and blue headlights (Grave Digger, Hitman, Equalizer) light
  their beams and pools 60% in their colour and 40% white; with "Truck lamps" Monster Patrol's beacons light what is
  round them in their own colours; MTM1 trucks have headlights and tail lamps, placed by hand-measured estimates.
- **Wet and dirty trucks** (Options, Display, Effects; on by default and in the OpenMTM2 preset, off in the MTM1 and
  MTM2 Classic presets; from the next race): the wheels and the body pick up mud, dust and snow from the ground each
  tire runs on, as fast as the truck runs; rain wets and rinses a truck, deep water washes it, and out of the rain it
  dries. Drawn as a soft film over the art, the tread more than the sidewalls and the body below its mud line, darker
  and shiny with Glossy paint when wet. Replays draw clean trucks (OpenMetalCrush).
- **Lamps in Foggy, Dense Fog, Rain and Snow**: a race in those weathers starts with every truck's lamps on, replays
  too; the beams, pools and lit ground stay the game's lamp weathers'. With "Truck lamps" a beam shows by how dark the
  day is: full from Night's light down, about half in Dusk and Rain, a trace in the fogs and Snow (OpenMetalCrush).
- **The smoothed ground's normals** are kept as floats, so a low sun no longer lights a hill in faint terraces.
- **The POD manager** lists the archives POD.INI names whose files were not in the game folder, last and in red, as
  missing.
- **Ground boxes' top texture** is the surface where a ground box's bottom is under the point (MONSTER.EXE `0x502210`),
  as `.CL0` face 4 gives it (OpenPhotex 4ac15ba; OpenMetalCrush PR #26 by CH-MM5, corrected to the game's rule).
- **Fixed with OpenMetalCrush (2026-12-18)**: the cockpit's camera keys turn the head at once, and the mouse's look
  waits while they are held; Foggy, Dense Fog, Snow and Pitch Black draw no sky and no backdrop, the fog as a volume or
  not; what the fog hides wholly in those weathers takes the fog's own colour, so far scenery is no paler than it; an
  MTM1 track's start lights take MTM1's palette entries (0x9c, 0xd6) and light; the helicopter lifts and sets trucks on
  a converted track's ground models, not inside them (mcm1conversion's Sky Lane).
- **The mouse cursor** is hidden in a race and shown again in its menus (PR #9 by CH-MM5).
- **A network race in a hidden tab** keeps its physics and clock running on a timer, with neutral controls and up to
  1.5 s of catch-up (PR #10 by CH-MM5).
- **A zero-frame sound** (Shenandoah's SHENANDO.WAV) or a tracker module that renders nothing is treated as missing,
  and a replacement that decodes to nothing falls back to the WAV (PR #12 by CH-MM5).

### Race look

- **The 2D cockpit in weather** (`render/cockpit-art.js`, from OpenMetalCrush): in every weather but Clear the cockpit's
  dark parts no longer turn see-through. Only the art's own cut-out colour is cut; a colour the weather's light table
  darkens to black stays solid.

## v0.8.0

OpenMTM2 becomes a game of its own: it runs with nothing else installed, on its own content (docs/STANDALONE_ASSETS.md,
"Free pack"), and another game's archives add to it without taking its place.

- **The POD manager's mtm2.com tab** (Community Patch 4 beta 0.55's Pod Manager, docs/CP4_EXE_ANALYSIS.md 22;
  `game/pod-catalog.js`, `app/pod-downloads.js`, `ui/pod-browser.js`): mtm2.com's tracks and trucks from its public
  catalog (`https://mtm2.com/api/`), searched, filtered by type and sorted, with their pictures. Download checks the
  file's SHA-256, takes the PODs the catalog lists out of the ZIP and adds them as a dropped ZIP is added, keeping where
  they came from (`addPods`' `origin`), so an item shows as installed or as having a newer download; mtm2.com's download
  counter is told as CP4 tells it (a form POST with a kept install id). The catalog is kept in OPFS `podmgr/` by etag
  and asked at most every five minutes. mtm2.com does
  not send CORS headers yet, so the tab is built but switched off, its tooltip saying why; the Mounted tab keeps the
  links to mtm2.com's pages.
- **Community Patch 4 beta 0.55's race rules** (docs/CP4_EXE_ANALYSIS.md 24), each its own switch under Options,
  Advanced, CP4, off by default, a host rule online and off in the MTM2 Classic preset (`NO_CP4_RULES`): No helicopter in
  drags, Crashed drag trucks stay crashed (no reset, stuck count or lift in a drag), Helicopter to the segment start
  (`segmentStartSpot`, where the game's own helicopter takes a computer truck), Sideways drag landing disqualifies
  (state 100 once the body's up axis points below the horizon), Computer trucks right themselves (OpenPhotex's recovery:
  righted in place at rest on every difficulty, facing the course 100 ft on; the helicopter only after 5 s within 30 ft),
  and Neutral from 1st only when slow (`game/cp4-shift.js`: 1st to Neutral and Neutral to Reverse at up to 44 ft/s).
- **The free pack lives on openmtm2.github.io**: the built archives, `pack.json` and a `POD.INI` in the site's
  `freepack/` folder (their sources in `freepack/src/` are kept locally, not published), so this repository stays small. Setup's **Play now** and the
  update check fetch `https://openmtm2.github.io/freepack/pack.json` (`FREE_PACK_URL`) wherever the app is served;
  `tools/content` reads and writes the site's checkout beside this one (`tools/content/paths.mjs`,
  `OPENMTM2_FREEPACK`). The build also writes `openmtm2-freepack.zip` (POD.INI and every archive, `tools/content/lib/zip.mjs`),
  the site's one-file download.
- **The free pack's cockpit is Fila's 3D one alone**: OCOCKPIT no longer holds the 2D cockpit (`DATA\POWERBIG.480` and its
  `OCK*` art); `DATA\POWERBIG.480` is optional (`fixed-names.mjs`). The finder draws without a 2D cockpit
  (`worker/cockpit-art.js` `loadCockpit` returns the finder alone, `render/cockpit.js` hides the dashboard).
- **Auto (by vehicle) physics on 4x4 Evolution tracks** (`app/settings.js` `resolvePhysics`): the vehicle's game decides
  there too, so an MTM2 truck races OpenMTM2's physics and no longer revs near the limit in every gear under the Evolution
  model; every other setting still takes the Evolution track's model. The race console's `info` gives the physics model.
- **Small fixes from the tester (2026-12-15, as OpenMetalCrush):** the watermark is 30% smaller (`ui/watermark.js`), so
  it clears the tachometer; the gear strip is 20% smaller with its gears 20% closer (`render/race-gauges.js`); the
  timing board's times are set from the left edge of an all-zero time (`render/bitmap-text.js` `timeTemplate`), so
  they no longer wander as the figures change; Computer Opponents reads in the big buttons' font.
- **Mouse look in the cockpit and the Hood** (`ui/screens/race.js`): the mouse looks round the cab in the cockpit (3D, 2D
  or none) and from 4x4 Evolution's and CPR's Hood view, as it looks round the truck on the chase views, under the same
  free look options.
- **Setup names the standalone pack** (`ui/screens/install.js`): "Just play: the standalone pack" is always shown, with
  a link to its page when it cannot be reached; "Copy the game's videos" now sits under Choose MTM2 folder.
- **Merged** Phomias's chase camera fix (#7: turns the short way after several revolutions, `game/cameras.js`
  `turnBetween`) and GOLD mode fix (#8: the collision overlay sizes SIT boxes and ramps with the simulation's axes,
  `render/collision-overlay.js` `overlaySize`), as he made them in OpenMetalCrush (#16, #17).
- **Manual shifting** (OpenPhotex d5358da, from OpenMetalCrush's PR by och-dx): down to any gear at any speed, Park only
  when stopped, and the throttle falls when the accelerator is released, as in automatic.
- **Evo forest model distance** (Options, Advanced, EVO; `evoForestModelFt`, 128 to 4096 ft, 512 by default, at once):
  how near a forest chunk's trees are 3D models before they turn to flat pictures (`render/track-scene.js`
  `placeForest`), a fixed 512 ft before.
- **Other games' archives listed in the install's POD.INI** (`worker/install-store.js` `listedGame`): each mounts as the
  game its contents tell, as it would added in the POD manager, so a 4x4 Evolution track, an MTM1 truck or a CPR car
  listed there is no longer read as MTM2 and lost. Archives told only by stray levels (FIXMORE4.POD) stay MTM2.
- **The free pack** (built by `tools/content/build.mjs`, audited by `tools/content/audit.mjs`): OSTARTUP, OCOCKPIT, OSOUND, OMUSIC and OTRUCKS2 plus seven community tracks, one POD
  each. Eight of Cale's HD trucks repainted with schemes of their own, the community tracks with their retail and
  third-party files made again, Fila's HD weather art and Community Patch 4 3D cockpit (with his permission), CC0
  recordings for every sound, placeholder music by Kevin MacLeod (CC BY 4.0), loading screens from a CC BY photo.
- **Play now** installs the pack; a newer pack the app serves is downloaded at start, the archives that changed only
  (`app/free-pack-update.js`).
- **The pack answers first** (`worker/free-pack-store.js` `freePackFirst`): a retail install, the trial or an added
  POD fills in what it lacks and never replaces it. The POD manager keeps its archives at the top.
- **MTM2's own songs** (FARM, BREAK, ROCKX, SURF, VOODOO, GRAVEX, SCRAP, AZTEC), which community tracks name, play
  OpenMTM2's stand-ins when no mounted archive has them (`worker/sound-file.js` `SONG_STAND_INS`).
- **Russo One** is OpenMTM2's in-game font, drawn sharp at any size: the default (settings version 17), for every
  text when the archives hold no bitmap font, the menus' bar buttons and the title screen's header. The classic
  presets keep the game's bitmap fonts.
- **About** shows OpenMTM2 alone: its version, its text and its credits, everyone whose work its content is made from.
- **The Driver Check-in garage**: a dark workshop lit by its lamps, with CC0 props and posters of the pack's trucks.
- Camera-facing trees keep the tilt their level gives them and no longer take shadows.

**The menus' rework** (OpenMetalCrush's, approved 2026-12-14; OpenMetalCrush's docs/OPENMTM2_BUGS.md, "UI rework"):

- **The top corner on every screen**: POD Manager where Options was, then a gear for Options and a box like the
  desktop's maximise for full screen (the restore pair while it is), even squares 2 px apart (`frame.js`,
  `display-mode.js fullscreenToggle`). A screen's own corner buttons (Tournament, Drag weekend, Classic TCP/IP) sit in
  front of POD Manager (`cornerButtons`).
- **Driver Check-in**: the drivers' names drop just under the name box, and the truck's list filters as it is typed
  (`ui/combo.js`, a combo box); a Type drop-down at the truck box's end (All, MTM2, MTM1, EVO1, EVO2, CPR...); on the
  modern stage the list and the garage take the whole right of the screen, with "Type: MTM2" and "Pod: TRUCK2.POD" on
  a plate in the garage's corner (a long path cut to its last two folders).
- **Races**: a Type drop-down flush against the filter box (All, then each track type listed); a 4x4 Evolution track
  shows its own picture, `ART\<its SIT>.TIF` in its game's archives (`worker/track-picture.js readEvoTrackPicture`);
  Computer Opponents centred over the picture; "SELECT TRACK" over the track picked.
- **Garage**, modern stage: one box headed "<game> setup" with each setting in its own box (an MTM truck's Tire Cut and
  Suspension, the rings on half circles; an Evolution vehicle's Tire Type and sliders; a CPR car's Wings, Suspension
  and Car), the transfer gear's along the bottom for every game.
- **Multiplayer**: Online rooms shows nothing to create, list or join until the server answers; "Hidden room"
  (unticked) replaces "Show it in the list"; Create a room, Join by code and Rooms each in a box, as Classic TCP/IP's
  Host a game and Join a game. Every screen's content ends at y 376, as the Races screen's.
- **About**: "Version 0.8.0, build b1" on one line (`app/version.js BUILD`), said once.
- **4x4 Evolution's Hood view** (view 20, EVO2_EXE_ANALYSIS.md 10.1) for an Evolution vehicle, after the cockpit in
  every camera system and first in the EVO system's, where 4x42.exe numbers it (10.5: a view slot takes modes 0 to 6,
  Hood first): rigid at the .TRK's `driverHead.initBPos` + (0, 0.667, 2.9) ft (`game/evo-hood.js`). A vehicle without
  one goes without it, and the EVO system still starts in the Inertia view.
- **Options during a race** (`options-panel.js` `RACE_OFF`, `NEXT_RACE`): what can do nothing while a race is on is
  greyed out with "Not while a race is on" (Hall of Fame, Instant Replay, Start screen, About, Load race, POD manager,
  POD.INI, importing settings, drivers and the Hall of Fame); what takes effect only when a race is built says "(from
  the next race)" (physics, detail, texture size, track lighting, waterfalls, Evo grass, the computer trucks'
  settings, the presets) and the Extensions tab says its changes apply from the next race.

- **Credits**: "Open source MTM2 engine"; OpenMetalCrush as the native Win/Mac/Linux Rust version; lead dev JP Utreras
  (Kmaster), enhanced graphics, XR and PBR by Loren Burkholder, the rest of the OMTM2/OMC contributors; Nrrivas for La
  Julia; a Testing section thanking OG_RuDeE, KimikoFan2, Ford-chan and LegendOfWii.
- **FM109's train stays on its bridge**: a 4x4 Evolution train rides the solid scenery under it, the bridge's deck,
  not only the terrain (`sim-worker.js` `boxTopUnder`, `evoWorld`; OpenMetalCrush's docs/OPENMTM2_BUGS.md).

**From OpenMetalCrush** (contributed there by och-dx, PRs #4 and #6, ported so both games behave the same):

- **Camera controls and a rear-view mirror key of its own** (`game/input/bindings.js`, `game/cameras.js`,
  `ui/screens/race.js`): Camera Up, Down, Left and Right turn and tilt the camera while held (the BlimpCam and RaceCam
  turn their gaze); View Forward (Home) and View Backward (Backspace) face an external view straight ahead or back,
  and in the cockpit View Backward looks behind while held; Recenter Camera (Delete, or the pad's right stick pressed)
  resets the view's angle; Camera Right moves to End; Toggle Rearview Mirror is M and the map keeps Tab. In the
  cockpit, 2D and 3D alike, the Camera keys or the right stick set the head's angle, eased there at a bounded rate
  and back ahead when let go (`stepCockpitLook`; the Smooth cockpit look switch is gone, it is always on); the 2D
  cockpit shows the panel of the nearest quarter turn. Saved keys are brought over (the old Delete on View Right, the
  old Tab and M map pair), the new defaults take no key the player gave elsewhere, and a saved empty list now
  unbinds. The pad's camera buttons are read apart from the keys; Z mode's zoom keys are the Camera Up and Down keys.
- **The cockpit's gauges lit with the headlights** (`render/cockpit3d.js`): with the watched truck's lamps on, the 3D
  cockpit's speedometer and tachometer faces (CPD_SPEEDO, CPD_TACH) and both needles are drawn self-lit.
- **Model UVs over 256 texels, wrapped** (`worker/models.js` `UV_SCALE`): a .BIN UV is a 16.16 texel coordinate in a
  256-texel square whatever the picture's size (Traxx shifts it by 2 for a 64-pixel texture), so one texture is 2^24,
  not 0xFF0000. The textures already repeated, but at 255 texels a face whole squares away slid k/255 of a texture:
  kf2416's Masters of Metal trucks (Sudden Impact's cab at square 117, about half a texture off) and Half-Life Black
  Mesa SUV (every face offset) now draw as in Community Patch 4. Stock models move by under half a texel.
- **OpenPhotex 3697de8**: `BIN_UV_SCALE` (2^24) is OpenPhotex's own now and `worker/models.js` imports it; CPR's
  `.CMD` cars take the same 256-texel square (`CMD_UV_SCALE`, was 0xFF0000; the 28 stock cars reach 255.9997 texels).
  The stadium test (opt-in stock data) names the two SUMMIT1 cells a ground box holds, which v0.7.5's
  `terrainCellsInBoxes` leaves undrawn as the game does.

## v0.7.5

Community Patch 4 2.0.52.4 (its developer's notes) and beta 0.54 (its executable read for the network): CP4's new
race rules, Parallel Race, Time Attack, tournament series and caps; CP4 rooms with CP4's own netcode; online modes
kept out of CP4 rooms. OpenPhotex 1.7.6 and server protocol 0.4.3 vendored.

- **Community Patch 4 2.0.52.4** (docs/CP4_ENGINE_UPDATES.md, from its developer's notes of 2026-11-24; he provided
  no source code):
  - Tracks: one list in POD.INI's order with `.SIT`, `.SI2` and `.SI3` as they come and no merging by stem, every
    track listed; the `.TXV` read as the engine reads it (the last repeated key, 255-character lines, 64 KB, the UI keys
    `uiSmall`, `uiLarge`, `logo`); version 6 keys refused on a `.SIT`/`.SI2`, a negative `terrainHeightBase`, a
    version 6 level shared with a classic track and a `!waterHeight` out of range refused; `.RA2` to `.RA5`, `.CL1`,
    `.CL2` no longer read; a `.RA0` without `.RA1` refused; a missing `.CLR` or `.RA1` on a `.SI3` stops the race; a
    missing or wrong-sized `.CL0` only warns at the start, the ground boxes on their default faces (a departure kept
    for existing tracks; tools should still write it); refusals say "Race not started: ...".
  - Sidecars from the level's own archive only (`.WTR`, `.VEG`, `.WFL`, `.CPX`; `.SRF` from its model's); one bad
    lake left out, not the file; a lake with a tile under the track's water left out; a 256-cell `.SI3`'s version 1
    lakes and falls also in the track's own height window.
  - No CP4 capacity limits: a track with more objects, checkpoints, top-crush cars, movers, ramps, trees or
    ground cover than CP4 holds plays whole, with a warning on the race screen (silent update 2026-12-01; the first
    build had kept CP4's first N). HD art up to 2,048 px.
  - Tree trunks as CP4 sizes them, every one near a truck colliding under CP4 physics, unseen by
    the computer trucks; the twin-props rule (a doubled shell's higher-priority copy not drawn at Medium and High).
  - CP4 physics: the tide stepped per tick from the green flag, Summit Rumble counted in ticks, "Classic boxes" as
    CP4's Original Physics (the impulse cap and bottoming share off too), boxes without a model and scenery beside a
    checkpoint solid for every truck on rumbles and drags, a smooth-terrain start under the ground lifted 6 ft above
    it, computer trucks shifting for themselves in drags, coasting 1.5 s after the finish then holding, and a
    disqualified one running on to its would-be finish.
  - Race rules (`WORLD\<level>.CPX`, OpenPhotex `readCpx`; game/cpx-rules.js): new-style drags (per-lane beams, the
    hub-height band, gates every lap, looped drags, the rules' time-out, walls that disqualify), the **Parallel Race**
    (a lane each, 5 s a wall touch with a 1 s re-arm, results by time plus penalties, "loses on penalties"), races with
    split checkpoints (any copy, per lane, a miss held while near a copy) and lead-in courses; the penalties in replays,
    saved games' `*** CPX Race State ***` block and `@si3` line; a Parallel race's lane 2 in palette colour 253
    (magenta) on the course map; the walls drawn see-through with Options, Advanced, "Race rule walls" (off by default).
  - Computer trucks drive the player's whole Garage setup and are named after their truck on the Rumble board; the
    drag bracket's standard draw (1 v 8, 4 v 5, 3 v 6, 2 v 7); a disqualification's run time 3,600 s.
  - **Time Attack**: hot laps against the best lap's ghost (`MTM2GHOST 1`, kept by track), the gap at each checkpoint,
    the best lap banked to the Hall of Fame at End Race; an extension, in the Races screen's Mode list on a circuit or a
    rally.
  - Tournaments: `MTM2 Series 1.0` presets read and written (classic scoring to 16 places, championship 10-8-6-... and
    25-20-15-... for 16-truck drags, drags-only series of up to 16 trucks, each round's weather, the series' AI
    Speed); Parallel tracks as drag weekend tracks; bracket passes run the chosen laps.
  - Network: CP4 2.0.52.4's version 0x3404 (beta 0.52's 0x3402 still read), packets 0x2a Original Physics and 0x2b
    Parallel race penalty, a missing truck no longer blocking the start, relay rooms of at most 8 racers, a Community
    Patch race ended with a message when a racer leaves, every network race waiting for each human's own finish
    (the 10 s guard for computer trucks only), a Rumble's places following its owners' reported scores (OpenMTM2
    Server protocol updated and vendored).
  - **CP4 rooms play as CP4 beta 0.54 does** (CP4_EXE_ANALYSIS.md 18, read from its executable; the room
    server's relay rooms only): remote trucks played back from a buffer by their senders' ticks (the 97th-percentile
    delay, the slewed playback clock, the collision lead, the fading correction) and pinned there before every step,
    one state a 25 Hz tick; hits between our trucks and the others' copies sent and judged as packet 0x27 (the mirror
    rule, the hit check, the caps and the budget, fed in over 0.12 s); each truck's progress from its own machine as
    packet 0x26 (passes counted only by the owner, a remote drag lane judged by its owner); packet 0x2b's truck
    numbered from 0 as CP4 numbers it. Questions for the CP4 developers in docs/CP4_INTEROP_QUESTIONS.md.
  - **CP4 rooms play only what CP4 plays:** the track's own race type (circuit, rally, drag, Summit, Parallel); the
    Races screen's Mode list offers no extension in a CP4 room (race-select.js) and none is sent. OpenMTM2 declares
    the room server's `room-race/1`, so a CP4 client cannot join an ordinary room, where the extension modes are
    played (OpenMTM2 Server 0.4.3, docs/PROTOCOL.md; CP4_INTEROP_QUESTIONS.md 11).
  - **Online modes wait for two trucks:** in a room, a mode with a minimum (Tag, Hockey, Soccer, Cops & Robbers,
    Race & Rumble, Combat, Deathmatch: two) cannot be started by the owner alone; the GO button says so until a
    player joins or a computer truck is added, as the Races screen does offline (app/net.js `startProblem`,
    tests/net-console.test.mjs; Soccer, Cops & Robbers and Race & Rumble online states tested in
    tests/net-extension.test.mjs).
- **OpenPhotex 1.7.5** vendored (`.CPX` race rules, `MTM2 Series 1.0`, `MTM2GHOST 1`, the engine's `.TXV` reading,
  passes counted by a truck's owner) and **server protocol 0.4.3** (version 0x3404, packets 0x2a and 0x2b,
  `room-race/1`).
- **Computer trucks finish converted courses** (MTM2_PHYSICS.md 14.22a; game/course-repair.js,
  tests/course-repair.test.mjs; the OMTM2 drivers only). Where short straights sit close together, the game's arc
  rule builds joins that cannot be driven: a loop the wrong way round at an S-bend, or a straight whose end line lies
  behind where it is entered, so the truck never moves on. These joins are rebuilt with the segment count kept. No
  stock course changes.
- **The mesh fall rule reads the road, not the straight** (worker/sim-worker.js `fellOffCourse`): a computer truck
  counts as fallen when it is 15 ft under the drivable surface at the course line. A converted course's straight over
  a hill runs tens of feet above the road, so every truck had been lifted back 3 s after the start.
- **Computer trucks climb steep mesh roads without swerving** (game/mesh-ground.js `meshObstacles`,
  tests/mesh-ground.test.mjs). The look for drops cast down from 4 ft over the last sample, every 16 ft, so a road
  climbing more than about 14 degrees started the ray under the road and read as a drop. The truck steered away from
  it, left and right, before every climb (the wheels twitching on Carmageddon II's mountain). A sample found nothing:
  it is looked for again from as high as the steepest drivable face (`wallUp`) rises in one sample.
- **CP4 beta 0.54 hotfix 4** (2026-12-02, docs/CP4_EXE_ANALYSIS.md 21, from our decompile of its `monster.exe`; its
  developer provided no source code; tests/cp4-054-hotfix4.test.mjs):
  - **Loops on surface models** (OpenPhotex `meshFullSupport`): under the CP4 physics with CP4 collisions a tire held up
    by a surface model (a static model with a `.SRF`) presses with its whole load along the face, so a truck can drive
    round a loop-the-loop built of them. Terrain, classic boxes and models without a `.SRF` are unchanged. Under the
    OpenMTM2 physics too (OpenMTM2's rule): on a CP4 track as before, and now on any other track its surface models
    collide by their triangles unless CP4 collisions is Classic boxes, so the loop holds the truck; its other props
    keep the game's boxes. A tire on a loop's wall or roof leaves no track: the track, laid on the floor under the
    hub, had hung from the roof down to the deck in dark streaks (game/tire-effects.js `trackContact`).
  - **Chase cameras and surface models**: the line from just over the watched truck to the camera stops 1.5 ft short of
    a surface model on any track (they had sunk into converted tracks' roads and walls), and over a surface model with
    the truck tipped past the vertical the view swings into the truck's own frame, so it follows it round a loop. In
    races and in the race's own replays (a saved `.rpl` does not carry the surface models).
  - **Racing line** (Options, Cameras): as hotfix 4 draws it, a closed line through the course's straights' ends (the
    joins between straights were missing), at most 128 pieces a line, lying on the surface models under the course
    and held near its last height, so it follows a converted track's roads and decks instead of the terrain under them.
  - **CP4 rooms**: the host cancelling the game while the scores synchronize ends the wait and goes back to the lobby
    without results, as hotfix 4 does. Its other network changes (the finish wait, the barrier's resets, the race
    points' fastest lap and laps led) were already OpenMTM2's behaviour.
  - CP4 counts 8,192 surface boxes now (64 before); OpenMTM2 counts them all, as before.
- **Silent update (2026-12-01), CP4 beta 0.54 hotfix 2 physics and no CP4 capacity limits** (OpenPhotex 1.7.6):
  - **No CP4 capacity limits** (game/cp4-limits.js, CP4_ENGINE_UPDATES.md 6): every track is listed (no 2,048 cap),
    and a track with more objects, checkpoints, top-crush cars, movers, ramps, placed trucks, backdrops, AI courses or
    segments, vegetation species, trees or ground cover than CP4's executable holds is played whole, with a warning
    on the race screen. A `.CPX` with more than 100 slots or 8 copies, or a level name over 21 characters, is no
    longer refused. Under the CP4 physics every surface box counts and every tree trunk near a truck collides (no 64,
    24 or 128).
  - **CP4 drag grip** (docs/CP4_EXE_ANALYSIS.md 19, from beta 0.54 and its hotfix 2): under the CP4 physics a computer
    drag truck no longer grips 1.5 times harder offline on a `.SIT`/`.SI2` world, as CP4's new drag AI drives with the
    player's grip. Online and on a `.SI3` world it still does (CP4's classic drag AI). 
  - **CP4 keyframed collision** (docs/CP4_EXE_ANALYSIS.md 20, from beta 0.54 hotfix 2; its developer provided no source
    code): under the CP4 physics with CP4 collisions an animated model (the T-Rex of Crazy 98, the PYR Pack's mech
    feet) collides by its triangles where its frames put them, posed once a tick on the race clock and drawn on that
    same clock, standing at frame 0 until the green flag. A contact on it carries the moving surface's velocity (the
    hull solver's recovery, friction and impulse cap, the bottoming), and a truck that went into one of its closed parts
    is pushed back out of the face it came in by. "Classic boxes", the OpenMTM2 and the classic physics are unchanged
    (OpenPhotex `sim/cp4/kf-shape.ts`).
- **Silent update (2026-11-30), CP4 rooms after the first mixed race:**
  - **CP4 rooms: truck numbers as CP4 numbers them** (docs/MULTIPLAYER.md "Truck numbers in a CP4 room", from the first
    mixed race of 2026-11-29 and CP4's developers' reply_to_kmaster_online_rooms_4.md): on the wire every truck is the
    host's 0x87 slot less one, in 0x02's vehicle byte, 0x0b, 0x1d, 0x1e, 0x1f and 0x20 as already in 0x26, 0x27 and
    0x2b. The first v0.7.5 build sent the slot itself in 0x02 and 0x0b, so a CP4 host never drew OpenMTM2's truck nor counted its
    finish, and OpenMTM2 dropped the host's truck as its own. Retail and CP3 unchanged.
  - **CP4 rooms follow CP4's fixed build** (its developers' answers, reply_to_kmaster_online_rooms_5.md; MULTIPLAYER.md
    "CP4's developers' answers"): a racer leaving mid-race no longer ends the race (the host drives the truck and sends
    its states, its laps stay, the finish wait and results skip it, a new host takes the departed trucks over); a second
    0x26 after a lap closes; drag code 3 only once the lane is green, the re-run (95) the owner's and sent; 0x27's
    rotation divided by the pitch, yaw and roll inertias (yaw no longer 1.5 times, roll no longer two thirds); a 0x2b for
    our own truck ignored; 0x0b's checkpoint and lap bounds; 0x17's start positions by truck index (entry 0 the truck
    in slot 1; reply_to_kmaster_online_rooms_6.md).
- **Silent update (2026-12-02), smooth frames at 60 Hz:** a frame is timed by the display's refresh it is drawn for
  (the animation frame's timestamp, render/frame-limit.js `frameTime`), not by the moment its code ran, which moved a
  few milliseconds with whatever ran before it: the race, stepped to that time, moved the trucks by uneven amounts
  between evenly spaced pictures, a small stutter plainest on a 60 Hz screen. The FPS graph takes a frame within 1 ms
  of 60 or 30 FPS as under it, so a 60 Hz display's frames no longer read yellow.
  A frame whose simulation answer came late (after the next frame had started) drew the answer before it again, so
  the trucks stood still for a frame and then jumped two, seen in a turn as the picture jerking at a steady 60 FPS:
  every frame now draws the race at the frame before's time, a late answer carried on along its last step, by one step
  at most (game/draw-time.js).
- **OpenMetalCrush's bug list (2026-12-07, OpenMetalCrush docs/OPENMTM2_BUGS.md):** the bugs found while porting
  to OMC fixed here first, and OMC's added features ported:
  - Cameras: "Follow the slope" (Options, Cameras; on by default and in the OpenMTM2 preset, off in the classic
    presets; game/cameras.js `truckSlope`); each chase view's turn kept between races (`cameraTurn`); a view the
    short camera cycle picked kept for the next race (`startView`).
  - Race: a missed checkpoint stands only once the truck leaves its reach (game/miss-hold.js, MTM2_PHYSICS.md
    14.24a); meshes count as ground down to the lowest wheel centre (`meshLimitDropFt`), so low 4x4 Evolution cars
    stay on bridges; the hockey rink keeps the race's physics rules.
  - Trucks: 4x4 Evolution 2 tires by the exe's three names and Evo vehicles at 4x42.exe's ride height under MTM2's
    physics (`evoRestHubs`); a truck missing models or art says so once (game/truck-missing.js).
  - Drawing: terrain cells held by a ground box not drawn (MONSTER_EXE_ANALYSIS.md); ground detail's grain blended
    across cells; lens glow from 1.2 to 2.0; name tags hidden behind hills and fixed objects (game/name-sight.js);
    HD backdrop mips without the see-through white (`backdropMipChain`); coplanar model overlays offset
    (shared/coplanar-overlays.js); animated models at their own frame time; TV/Fury3/Hellbender dust by the drawn
    tile; the 2D cockpit at night shaded in the level palette with the rebuilt light table (MONSTER_EXE_ANALYSIS.md
    11), no speckle.
  - Race screen: the wide gate's bar on the course line, no course on the map in Hockey and Soccer, the blimp over
    raised drivable surfaces, Time Attack's ghost kept (`ghost-<file>`), TV/Fury3/Hellbender replays found by file,
    Cops & Robbers' role on its own line, the fly-by console's camera position, the FPS graph counting a limited rate
    the display does not divide as the limit (`countedFrameMs`).
  - Options: default Circuit laps, Rally laps and Summit Rumble minutes; HUD text size 50% to 150%; the Garage takes
    the race's truck; Driver Check-in's preview higher, turned by dragging and zoomed by the wheel.
  - Network: a list as a room message's type refused (server protocol 0.4.4 vendored); the missing-track notice on
    joining a room; a CP4 relay room shows its code and Copy invite, its chat at the classic 81 characters.
- **CP4 rooms after mixed races 2 to 5 (2026-12-07, CP4's reply_to_kmaster_online_rooms_7.md; MULTIPLAYER.md "CP4's
  mixed races 2 to 5"):**
  - **0x0b's checkpoint is the one just crossed** (0 for the first, the lap's count less one for the finish line), as
    MONSTER.EXE (0x485af0 sends `+0xfa8` before it advances) and CP4 send it. OpenMTM2 sent the checkpoint it heads for
    next, so a CP4 machine kept only the finish line's, as checkpoint 0, and never closed a lap for our truck (wrong
    rank, no fast lap, a race that never ended), and read CP4's one checkpoint late. Retail and CP3 games too.
  - **The results barrier** sends our 0x18 `'rslt'` on every tick of the wait, the first at once, even when every
    other result came before the wait; the tick on which the last one is in is the last copy. A machine that finished
    first used to get nothing from us and wait its 30 s.
  - **The CP4 host's End Race** (0x0e 9) during the race: back to the lobby at once, with no results and no waiting;
    a results wait already running sends nothing more.
  - **0x11 9 (Racing)** to everyone at the race release, so a CP4 machine waits at the first finish for our truck to
    finish its lap; the screens send the menu location again after the race.
  - **New rooms are CP4 rooms with cross-play on:** "A CP4 room" starts ticked when it is shown, so CP4 players can
    join a room OpenMTM2 makes (it was unticked, and the room an ordinary one).
- **No race with Community Patch 4's 3D cab (2026-12-07):** every race whose truck took the CP4 default 3D cockpit
  stopped at "This track could not be loaded: Set maximum size exceeded". The coplanar overlay search
  (shared/coplanar-overlays.js) put the whole cab (`_DEFAULT_CP.BIN`, 23,309 triangles in 6 ft) in one 8 ft cell and
  kept every pair of its triangles across parts in a Set, some 271 million against the browser's 16,777,216. Its
  cells are now the size of the model's middling triangle (no less than a 64th of the model), and a pair is compared
  only in the first cell both triangles reach, with no record of the pairs seen. The same layers as before on every
  model of CTARCADE, LIBCITY and FR01, in a third less time; the cab's own overlays now offset too.

## v0.7.4

Community Patch 4 beta 0.53: its waterfalls and its roofed arenas lit as outdoors (the new monster.exe and its
renderer analysed, CP4_EXE_ANALYSIS.md 12 to 14); the course map across the world edge; reports from Beaver City, a
track built of meshes; three options moved; track format version 6; Deathmatch spawns on the drivable
surface; the instant replay in network races; a filter and a start position in the Computer Opponents dialog;
then beta 0.53 hotfixes 2 and 3 (CP4_EXE_ANALYSIS.md 15 and 16: the detail maps, the waterfalls rebuilt, the fog
volumes as the renderer DLL draws them), hotfix 4 (17: the track lights' glow and cone, the limits it keeps; 1.8 and
15.12: the light on a Spline track's fine grid and on foliage) and fixes from playing CP4 tracks:

- **OpenPhotex 1.7.3** vendored: the `.WFL` waterfall reader and writer, the game's waterfall build (`cp4Sim`), and
  track format version 6 (`.SI3`, the `.TXV` v6 keys, v6 heights, 16-bit ground boxes, `.WTR` and `.WFL` version 2).
- **Track format version 6** (docs/EXTENSIONS.md "Track format version 6"; the open specification's draft of
  2026-11-13): `WORLD\<stem>.SI3` tracks are listed beside the `.SIT` and `.SI2` ones (a `.SIT` of the same stem is
  its own track), their `.TXV` keys checked (a bad one refuses the track with the key named, a formatVersion above 6
  loads with a warning), their heights read on the track's own step and base (negative, or thousands of feet high),
  their grid files checked against the world's size, 16-bit ground boxes, `.WTR` and `.WFL` version 2 on a 512-cell
  world, version 1 on a 256-cell one (the world's size picks the version; any other pairing is refused), the
  waterfalls built in the track's world on its own heights, and the world's size in the SIT's
  places and the `.VEG`'s. The world may be 512 cells (16,384 ft) a side: every wrap, grid lookup, nearest
  copy and copy of the world drawn takes the track's size from its build (`worldCells`, `worldFt`), where 8192 ft was
  written in about forty files; the helpers take it as a parameter defaulting to 8192, so every other track behaves
  as before. On a world of other than 256 cells the drawn ground, the snow cover's depth, the ground, cover, puddle
  and fog floor maps are left out. A version 6 track is not offered in the game's saved race (game/saved-race.js),
  whose list the game itself keeps. Tests: tests/track-format-v6.test.mjs.
- **GOLD slew mode's Shift** (ui/gold-mode.js `slewInput`): fast also when the key events say Shift is held
  (`shiftKey`), not only when Shift's own keydown was seen, so a Shift pressed before the page had the focus, or
  remapped by the system, still moves the truck four times faster.
- **A track's own ambience** (the open specification's 9.6, track format version 6, revised 2026-11-19; game/ambience.js,
  worker/level-load.js, worker/track-build.js `loadSky`, render/weather-scene.js): `.TXV` keys any track may carry,
  read by OpenPhotex's `readTxvAmbience`. In Clear weather the sky is the track's own, its gradient from
  `skyBottomColor` at the horizon to `skyTopColor` at `skyHorizon` of the way up with `skyImage` round the horizon
  over it, made as a sky texture for the game's dome (so the Natural light rig takes its tones from it), and the haze
  is `fogColor` with `fogStartFt` to `fogEndFt` laid over the clear-day range (a converted game's short view keeps
  its proportions without fog at the bumper). `lightTint`, scaled to a mean of 1, colours the sun, the sky's light and
  the unlit terrain in every weather. The first tracks to carry them are the Motorhead conversions.
- **Deathmatch spawns on the drivable surface**: the spawn spots, the filled start grid of every party mode and a
  respawn were set over the bare terrain, so a truck started inside or under what it should stand on (a track made for
  CP4's streets and decks, a level's ground boxes, CPR's road, 4x4 Evolution's rocks and decks). They now stand on the
  highest drivable surface there (`game/spawn-ground.js`); a spot along a course keeps to the surface the course runs
  at, so a street under an overpass stays the street. Tests: tests/spawn-ground.test.mjs.
- **Instant replay in a network race** (ui/screens/race.js `showInstantReplay`, ui/screens/replay.js): an OpenMTM2
  addition, the game has none with more than one networked player (MONSTER_EXE_ANALYSIS.md 14.4). The pause menu's
  Instant replay now plays over a network race, which keeps stepping and talking to the others underneath with the
  player's truck in it (its controls let go while the replay is up); the race's end closes the replay for the
  results, and the race's sound effects are not left paused after it.
- **Computer Opponents dialog: a filter and the start position** (ui/screens/race-select.js `chooseOpponents`,
  game/race-setup.js `seatDrivers`, `START_PLACES`, ui/options-panel.js): a filter over the available trucks (name or
  file, any case), and Start position (Random, the game's shuffle, or 1st to 8th; settings `startPlace`, also on the
  Options' Game page) puts the player's truck on that grid place in a single-player race or tournament, past the last
  truck's place the last; not in spectator mode, the demo or a drag weekend's lanes. Tests: tests/race-setup.test.mjs.
- **The course map across the world edge** (render/minimap.js `wrapRuns`, `unwrapPath`, `nearestToPlayer`,
  game/course-shape.js, shared/scene-frame.js `mapWrap`; Community Patch 4 beta 0.53's rule, CP4_EXE_ANALYSIS.md 14):
  on a course laid out across the 8192 ft edge, the map (classic and OpenMTM2 styles) drew a line across the whole
  world at the seam, bent the road's sides there, and lost trucks, gates and marks just across it, as the retail game
  does. The loop's points are now unwrapped in order, each straight is drawn whole at the copy whose midpoint is
  nearest the player, and every truck, gate and mark at its own copy nearest the player. Courses inside the world
  draw as before.

- **The helicopter sets a truck down on the course's own surface on a track of meshes** (game/heli-flight.js
  `courseHeight`, worker/sim-worker.js `courseGround`, `flightGround`): the player's Helicopter key found the spot's
  height, and what to clear in the air, from the terrain alone, so on a bridge or a raised road the truck was let go
  over the ground under the meshes, into the water under a bridge. The ground is now asked with the height the course
  runs at there (along a straight between its ends, round an arc between the straights it joins), and answers with
  the drivable surface at that height; the Advanced option "Helicopter to the last checkpoint" asks with the gate's.
  Measured on City of the Lost Giblets: at 139 of 145 points along the course the terrain lies over a foot under the
  road (up to 42 ft, 9 of them under water); after the change 57 of 58 trial flights rest on the spot's surface and
  the other on a kerb 5 ft over it. Tracks without meshes are asked as before.
- **A rolled truck is set back on its wheels sooner on a mesh** (worker/sim-worker.js `resetLying`, the port's own
  rule for tracks of meshes): the game sets a truck back at once when it lies at rest and counts five seconds only for
  one that does not. On a flat deck a truck on its roof slides about twice as far as on the terrain (nothing but the
  hull's friction stops it) and then goes on rocking without coming to rest. A player's truck with no wheel down, the
  game's count running, under 10 ft/s for half a second now counts as at rest. Measured over 30 rolls (five
  attitudes, level and nose down, dropped still and sliding at 40 and 70 ft/s): 4.8 s on average and 8.0 s at worst
  before, 4.0 s and 6.0 s after; the same rolls on Farm Road 29's terrain take 3.2 s and 5.1 s. What is left is the
  slide itself, which is the game's hull friction on a flat surface and is not changed.
- **GOLD switched off hands the truck back** (ui/gold-mode.js `handBack`; the worker's `autopilot` and `slew`
  commands take a value): the autopilot GOLD set with Ctrl+T (auto throttle or the full autopilot) stayed on after
  GOLD was typed again, with no key left to switch it off, so the truck went on working its own pedals for the rest
  of the race; slew mode likewise left the race standing still. Both now end with GOLD.
- **Options:** Lens flare moved to Display's Effects; Texture size and Picture size to a new Advanced section at the
  foot of Display; Skip hidden scenery to Advanced, OMTM2.
- **Roofed arenas lit as outdoors** (game/shadow-shells.js, worker/cp4-world.js `buildShadowShells`,
  render/sun-shadows.js `setShadowShells`; Community Patch 4 beta 0.53's shadow shells, CP4_EXE_ANALYSIS.md 13): a
  placed object at least 500 ft wide and long whose roof covers 70% of it (measured once a level, 12 x 12 rays over
  its model, the top 40% of its height) is left out of the sun's shadows, every placement of its model with it, while
  the camera is inside its box (the bottom 10 ft lower, at most eight listed), so the trucks and the floor under the
  roof are lit as in the open; it is still drawn, and nothing else about the light changes. An option under Advanced,
  CP4, on by default (settings version 15 turns it on for older saves).
- **Waterfalls** (Community Patch 4 beta 0.53's `WORLD\<stem>.WFL`, CP4_EXE_ANALYSIS.md 12; worker/level-load.js
  `readLevelFalls`, worker/cp4-falls.js, render/waterfalls.js, game/waterfalls.js, game/fog-volumes.js
  `withFallMists`; OpenPhotex re-vendored with `mtm/wfl` and `sim/cp4/falls`, its new `readFallFile` the engine's
  parser): each fall's sheet is built at load as the engine builds it, by walking the water from the crest over the
  terrain into the lake or the track's water, and drawn in the renderer DLL's Original look (the flowing texture, its
  second layer, the ragged edges and foot, the foam strip with SPLASH) or, in Snow on a FREEZE fall, its ice; the
  default texture is the game's ripple, or the fall's own still or .ANI animation. Its mist is a fog volume after the
  SIT's, in the 64 slots they share; its sound loops from the landing, in the room the track's 30 looping sounds
  leave, nearest the player's start first. The engine's load messages show as the race begins. Not ported: the
  droplets, the foam zones and the landing rings. An option under Advanced, CP4, "Waterfalls", on by default
  (settings version 16 turns it on for older saves). Tests: tests/cp4-falls.test.mjs, with Fila's 0.53 sandbox opt-in.

- **OpenPhotex 1.7.3** re-vendored for the hotfixes: the waterfall build as hotfix 3 does it (`sim/cp4/fall-sheet.js`
  flow tubes, split, ribbons, slab back face, speed advect and relaxation; `sim/cp4/fall-droplets.js` the droplet
  emitter; mist per stream), `.WFL` rough from (byte 130, Traxx 1.7.3), the `.WTR` header's minor and edge-rule flag,
  and the truck-box early out by CP4's rule.
- **Normal-Water and Normal-Terrain** (hotfixes 2 and 3, CP4_EXE_ANALYSIS.md 15.1 to 15.3; worker/track-build.js
  `loadWaterDetail`, worker/art-texture.js `loadDetailImage`, shared/detail-normal.js, shared/terrain-mask.js
  `defaultTerrainMask`, render/water-surface.js): a track's `_WMSK` and `_WDTL` put the engine's drifting detail
  ripples on the Reflective water and CP4's lakes (the generated normal map when the track has no `_WDTL`, built with
  the engine's float32 steps); `_DTL`, `_WDTL` and the masks are read from the game folder's MaskArt first (copied
  with the install, install/inspect-source.js `findMaskArt`), up to 2048 a side, odd shapes loaded. Options under Advanced, CP4: Always On Normal-Terrain (a default mask from the ground
  textures), Normal-Terrain Strength, Always On Normal-Water, Normal-Water Strength (0 to 300 %, the default masks
  only); the terrain detail gains hotfix 3's sun term. Tests: tests/cp4-hotfix.test.mjs.
- **The sun below the horizon** (15.8; game/lighting.js `sunBelowHorizon`, render/sun-shadows.js, render/sun-flare.js,
  render/water-surface.js, worker/relief-mesh.js): no direct light, cast shadows, glint or flare from a sun under the
  horizon, as the engine's formulas give.
- **Waterfalls as hotfix 3 builds them** (16; worker/cp4-falls.js, render/waterfalls.js, game/fog-volumes.js
  `withFallMists`): columns that meet merge into flow tubes, torn triangles are dropped, ribbons fill the gaps, the
  sheet has a back face as thick as the engine's slab, the speed is advected down the sheet, a landing per stream with
  its own mist (and mist on dry landings), and a fall's rough from (where the whitewater starts, or none) is read.
- **The enhanced look on the falls** (16.7, 16.10; render/waterfall-water.js, game/waterfalls.js `FALL_WHITEWATER`,
  `FALL_WATER_LOOK`): in the enhanced picture a fall that is not frozen wears CP4's enhanced look: whitewater from the
  drop, the speed and the impact, the froth cells and gaps, the veil, Normal-Water on the sheet; its water body is
  OpenMTM2's own, from the Reflective water (its colour, sky, Fresnel and glint), and without Reflective water the falls
  fill the same values from the scene's light and sky themselves, so they never fall back to the game's ripple texture.
  Tests: tests/cp4-falls-enhanced.test.mjs.
- **Waterfall droplets** (16.5; render/waterfall-spray.js, OpenPhotex's emitter): spray thrown up where a SPLASH fall
  lands, in water or on dry ground, near the player: one instanced draw. Option "Waterfall droplets" under Advanced,
  CP4, on by default.
- **Fog volumes as the renderer DLL draws them** (15.11; game/fog-volumes.js, render/fog-volumes.js): 12 jittered
  samples a ray ending at the scene's depth, the wisps from the DLL's 64 cubed noise volume drifting with the
  volume's wind, the superellipse rounding and the frayed edge, smootherstep fades. OpenMTM2's own: the ground under a
  volume ends its lines of sight (a 32 x 32 height map a volume), so fog no longer fills the hill it sits on, and a
  waterfall's mist is softened at its edges and top (`FALL_MIST_SOFTEN`). Tests: tests/cp4-fog-volumes-dll.test.mjs.
- **No white leaves** (15.12; render/track-scene.js `modelMaterial`): only a shiny (Gouraud) face takes the sun's
  highlight, as in the DLL's object material; lit foliage and other matt faces had a strong white specular.
- **A lake's shore** (worker/cp4-world.js `lakeShore`, render/lakes.js, render/water-surface.js; OpenMTM2's own, CP4
  draws a lake as whole 32 ft tiles): with Reflective water a lake's water goes on up to two tiles past its tiles
  where the ground lies under its surface, cut by the terrain and meshes as the track's water is and faded out with
  noise, so its edge follows the shore instead of the tiles' steps. Drawing only: those tiles stay dry for the trucks.
  Tests: tests/lake-shore.test.mjs.
- **Trucks no longer stick in a model standing above its origin** (OpenPhotex `truckBoxSeparated`; CP4_EXE_ANALYSIS.md
  11.2, CP4's pair early out): the separation test between a truck and a triangle-collision model used the model's
  box alone, so a ramp built above its origin was skipped while the wheels were in it and they caught in its
  surface. It now reaches 2 (R + r) and spans the shape's own bounds, as CP4 does.
- **Track format version 6, more**: a painted mask covers the track's own world (`_MASK` up to 2048 a side on a
  512-cell world, `_WMSK` over its width), and the `.LVL` water height is read with no 510 ft cap, so a version 6
  track's water may stand anywhere in its terrain's range (worker/level-load.js `lvlWaterLevelFt`;
  docs/EXTENSIONS.md). The boxes near the trucks are listed through a grid on the world's wrap (worker/sim-worker.js),
  with the same list and order: on Liberty City's 6,600 boxes the old all-pairs test took 94% of the simulation.
- **tools/re**: decompile targets `cp4b2` and `cp4b2dll` for beta 0.53's monster.exe and trid3d11.dll, `cp4b3` and
  `cp4b3dll` for hotfix 3's, and `cp4b4` and `cp4b4dll` for hotfix 4's; `fdiff.py`, `disasm.py` and `recommon.py` take
  them.
- **Track lights as hotfix 4 and Traxx 1.8.0 have them** (17.3; worker/track-build.js, render/track-lights.js): a
  light's 13th field, allWx, shows its glow and cone in every weather; the glow is a square facing the box's +Z, drawn
  from the front only and faded by how squarely it faces the eye; the cone's base is a diameter; a light beyond
  3,840 ft is drawn at a fifth of its brightness; only the first 128 lights are kept; no pool under 1 ft.
- **Hotfix 4's limits** (17.1; game/cp4-limits.js `withCp4Limits`, audio/world-audio.js): a CP4 track keeps the first
  10 placed trucks, 5 backdrop models, the primary and 4 extended AI courses of up to 249 segments, 100 ramps, and of
  the ambient sounds for the weather 10 loops and 40 one-shots, as the engine does instead of overrunning; what is
  dropped is logged.
- **Options under Advanced, CP4** (17.2, 17.4): "Normal map strength" (0 to 300 %, default 100 %; hotfix 4 itself
  draws CP3 normal maps at 220 %, which OpenMTM2 does not follow by default) and "Detail on ground boxes" (the terrain
  detail on the ground boxes, off by default, as it looks wrong on building textures). Tests:
  tests/cp4-hotfix4.test.mjs.
- **Louder checkpoint and lap sounds** (MONSTER_EXE_ANALYSIS.md, Track ambience; audio/world-audio.js `cueGain`): the
  game plays them at a gain of 1.7, or 8 for a sound whose name starts with "screa"; OpenMTM2 played every one at 0.9,
  so a track's own checkpoint sound (Graveyard's scream, Chicago's waypoint chime) was hard to hear. Tests:
  tests/checkpoint-sounds.test.mjs.
- **The light on a Spline or Full Map track** (CP4_EXE_ANALYSIS.md 1.8; game/cp4-fine-shade.js, worker/terrain-mesh.js
  `buildFineTerrainMesh`): the 8 ft grid was drawn with the .LTE's light taken between the 32 ft corners, so the
  ground looked lit as the classic grid and the spline's curves did not show (reported on RuDeE's Baja Run). Each fine
  point now takes the engine's own light: the level's sun on its 8 ft normal, plus what the .LTE adds to the sun at
  the corners around it, in the engine's integer steps, with Dusk, Night and Pitch Black's sun and ambient. Tests:
  tests/cp4-fine-shade.test.mjs.
- **Grass and leaves as full as CP4 draws them** (15.13; shared/cp4-mips.js, render/track-scene.js `modelTexture`): the
  renderer DLL builds every texture's mipmaps itself, each level's alpha the OR of the four texels under it, so a thin
  blade or leaf stays solid at a distance. OpenMTM2 used the GPU's averaged mipmaps, and the 0.5 cut-out thinned CP4
  grass to a few small tufts and left trees see-through (reported on Baja Run: at 32 x 32 its grass texture kept 4 %
  of its texels solid against CP4's 34 %). A see-through model picture now takes the engine's chain in the enhanced
  look. Tests: tests/cp4-mips.test.mjs.
- **Foliage lit from behind** (15.12; render/track-scene.js `foliage`): a material with a translucency (CP4's foliage
  leaves and grass) lights a face by `mix(I, max(I, I_back), t)` as the renderer DLL does for placed objects and for
  the .VEG's instanced trees and grass, so leaves and blades turned from the sun are no longer dark and the grass no
  longer sinks into the ground's colour.
- **City tracks no longer lag after a minute** (worker/sim-worker.js): on a converted city (mm1conversion's
  CHICAGO.POD) the object list (MTM2_PHYSICS.md 14.15) chains across the blocks and lists nearly every one of its
  4,900 boxes each step, and the simulation went through all of them for every truck: 15 to 27 ms a step in Chrome's
  worker, so its replies fell to a few a second while the frame rate held. The boxes nothing moves (`inert`) skip
  the step's bookkeeping, a truck's tests skip boxes past their first distance test, the computer drivers' obstacles
  come from a grid, and on a level of 1,000 or more inert boxes the list is asked of the boxes that matter only
  (`chainFast`). The same final state as before on every track compared (CHICAGO, Liberty City, BEAVER, TPARK, SNAKE,
  CIRC5, ZO0NKITC, DEMO under the OMTM2, MTM2 and CP4 rules); CHICAGO's step 5 to 8 times faster.
- **K is the Camera key again in every race** (game/input/bindings.js, game/race-end.js `cameraAfterEnd`): Team chat
  had K too and took it in network races (and in single player with the chat box on); it has no key now, Tab in the
  chat box turns a line to the team. The race's end set the camera back on the player's truck every tick, so K's
  choice lasted one tick; it now moves the camera only when the player finishes and when another truck finishes after.
- **Community Patch 4 lakes are water to the effects** (render/tire-effects.js, render/water-effects.js,
  render/water-ripples.js, render/particles.js): splashes, spray, rooster tails, mist, ice, the wheels' and bodies'
  wakes, foam and silt, sounds struck under them, and the rain's and fog's floor take the lake's level where a lake
  is, not the track's alone. The lakes had never been given the ripple field (render/scenery.js), so no wake or foam
  was drawn on them at all.
- **Wheels afloat throw water, and a body through the surface foams** (VISUALS.md, "Rooster tails" and "The body
  through the surface"; game/water.js `hullStir`): OpenMTM2's own, for a truck whose wheels are off the bed in deep
  water or wholly under it.
- **The echo under cover** (MONSTER_EXE_ANALYSIS.md 12, "Echo under cover", `0x41cd50`; game/sound-model.js
  `echoTaps`, audio/audio-engine.js): a truck's sounds, crashes and objects struck under a ground box are heard again
  0.1 s and 0.225 s later, by how many of the nine points about them are covered, as in the game; one tap at 0.4 s
  under water. OpenMTM2 also counts a model or the terrain over a sound that is itself under one (a converted city's
  tunnels and halls). Tests: tests/sound-model.test.mjs, tests/ground-boxes.test.mjs.

## v0.7.3

Frame rate, measured and worked on from end to end (a kept harness, tools/perf-race.mjs): fewer draws, hidden scenery
left out, a leak of the graphics card's memory from race to race closed, less dust, and fixes found on the way:

- **OpenPhotex 1.7.2** vendored: CP4 collision shapes answer ray and cylinder queries without allocating.
- **Box collisions through a grid** (worker/box-pairs.js `forEachBoxPair`): the step no longer tries every moving box
  against every other box; a 64 ft grid on x and z hands over only the pairs whose bounding spheres can overlap, in
  the full loops' order, so the result is the same and a city track's thousands of props cost far less. Tests:
  tests/box-pairs.test.mjs.
- **Frame rate on city tracks, measured** (tools/perf-race.mjs, a kept harness: a real Chrome driven over the DevTools
  protocol, the player's truck under the autopilot, windows of frames with draw calls, triangles, GPU time, renderer
  time and CPU profiles of the page and the workers; `--throttle` slows the main thread as a slower processor would,
  `--add-pod` mounts a track without touching the install). Nice Beaver (BVC1) against Farm Road 29, eight trucks,
  Apple M5, 1920 x 1080 at one device pixel a point. Before: Nice Beaver drew 3,200 to 3,900 calls a frame at Off and
  Low (2,150 of them the shadow cascades, redrawn in full every frame without Natural light) and 1,300 at Max, about
  88 frames a second at every preset, and 34 with the main thread slowed four times; the simulation worker was busy
  36 percent of the time, 30 of it in box against mesh pairs. After the changes below: 720 to 1,400 calls, 107 to 122
  frames a second, 50 to 55 slowed four times, the worker 20 percent busy. Farm Road 29 is unchanged at Max and draws
  750 calls at Off where it drew 1,150.
  - **Placed objects by copy of the world** (render/track-scene.js `placeObjects`, `showObjectCopies`): a model's
    part was one instanced mesh over all nine copies, bounded by all nine, so no view ever skipped it and every part
    of a city was drawn in every pass, nine worlds of vertices each time. Now a mesh a copy sharing one set of
    placements (instance matrices, colours and bounding sphere), each bounded by one copy's placements; the other
    copies' meshes in groups by 1,024 ft cells, hidden beyond the far plane; their world matrices worked out only
    when the copies move (`StillGroup`). Triangles a frame on Nice Beaver: 760,000 to 250,000.
  - **Static shadow copies in every mode** (render/sun-shadows.js `keepStatic`): kept only with Natural light before,
    on the thought that few things cast without it.
  - **Mesh boxes through a grid** (game/mesh-ground.js `boxGrid`): the views, the tire effects, the particles and the
    computer trucks asked for the surface under a point by trying every mesh box, hundreds of times a frame. Same
    answers (tests/mesh-ground.test.mjs).
  - **Triangle ray queries without garbage** (OpenPhotex sim/cp4/coll-shape.ts `rayQuery`, `cylinderQuery`): no set,
    closure or arrays a query; the same hits to the last bit, checked against the old code on 120,000 random rays.
  - **The material walk** (sun-shadows.js `setupMaterials`): the settled and the hidden parts of the scene one frame
    in sixteen.
  - **Picture size** (Options, Display; game/graphics.js `drawnPixelRatio`): a race drawn at 100, 85, 75, 66 or 50
    percent of the screen's points each way, for a chip held up by the points it fills. On the M5's own 2x panel at
    Max: 61 frames a second at 100 percent, 80 at 75.
  - **The FPS counter's draw line and report** (ui/fps-counter.js): draw calls and triangles a frame, and a click
    copies the figures with the build, track, settings, graphics chip and size drawn.
  What the profiles then pointed at: three.js spends its time per draw call and per material, and of the 730 to 1,050
  calls left at Off, 220 to 410 were the placed objects' parts, 290 to 350 the trucks and their shadows and 130 to 185
  the dust, a draw a puff.
- **Fewer draws: parts joined by texture stacks, dust in one draw** (same harness and machine). Nice Beaver at Off:
  320 to 360 calls a frame and 150 frames a second (the graphics card's limit there), 95 to 103 with the main thread
  slowed four times, where the step above left 47 to 53; at Max slowed four times 78 to 85 for 45 to 48. Farm Road 29:
  230 to 290 calls; at Max unchanged, 141 to 147 (the graphics card's limit); at Low slowed four times 100 to 107 for
  86 to 89.
  - **A model's parts joined** (shared/part-layers.js, render/part-merge.js `mergeModelParts`): a model is cut into
    parts by texture, a draw each. Textures of one size and filtering are now the layers of one stack
    (`DataArrayTexture`, 256 layers at most), a vertex names its layer, and the parts that differ in nothing but their
    texture are one part with one material, shared by every model's parts of that kind. A part with anything else of
    its own stays as it was: a normal or occlusion map, texture frames, a shader hook (Community Patch 3's glass), the
    start lights' and the drag tree's textures, keyframes, camera-facing scenery. The stack is not the material's
    `map`, which three.js would hand to the depth material of a shadow; a cut-out's shadow has a depth material that
    reads the stack. Used by the placed objects (`placeObjects`; 220 to 410 calls to 50 to 85) and by the trucks
    (render/truck-object.js; a body with 4x4 Evolution lens groups keeps its parts), whose two dozen parts each are
    about twelve, in the picture and in the shadow. `tintObjects` gives a tinted model a grey stack of its own.
  - **Dust puffs in one draw** (render/tire-effects.js): the classic dust was a three.js sprite a puff, up to 640.
    Now one instanced square over a stack of the puff frames, drawn as the sprite was (colour, opacity, tone curve,
    fog) and sorted the farthest first.
  - tools/perf-race.mjs lists a frame's draw calls by what is drawn ("draws by kind").
- **The world drawn solid in front of the backdrop's fade** (render/atmosphere.js `solidWhenNear`; found at a
  tester's own settings: Max, Track backdrops on, a 3420 pixel wide window on a 2x display, where the figures above,
  taken at 1920 x 1080 and one device pixel a point, did not hold). With a track's backdrop drawn every solid material
  of the world is drawn blended, to dissolve into the backdrop at the far fade, and what is blended hides nothing from
  the graphics card: every wall behind another was shaded in full. Each mesh wholly nearer than the fade's beginning is
  now drawn without blending (the same program and the same picture, its cover there being 1). City of the Lost Giblets
  at those settings, eight trucks leaving the line: 53 frames a second and 29 ms of graphics card time a frame before,
  81 to 87 and 14 ms after.
- **The FPS counter's draw line** counted the last picture three.js drew, which with Lens effects on is one square
  ("draw 1 calls, 0k triangles"); it now counts every pass of the frame.
- **Less dust** (game/tire-effects.js `slidingDust`, `DUST_COUNT`; game/particles.js `gripDemand`): pavement gives
  its dust only to a tire that asks more of the road than it holds (a hard corner, a drift, a standing start), none
  to one that only rolls; and every dust level lays fewer puffs (30 percent, then a fifth again; then 15 percent, below), each
  living as long as before.
- **Dust and ruts on a mesh, and smoke on the straights** (found on the BEAVER tracks):
  - A tire on a drivable mesh (a Community Patch 4 track's streets and ground, laid over a terrain that is not seen)
    took how dusty its ground is, and the dust's colour, from the terrain's texture under the mesh wherever that
    terrain was of the same type: dirt laid over a terrain of dark dirt raised none. And its ruts were laid on that
    terrain, under the mesh. Both now follow the mesh (render/tire-effects.js `meshUnder`). The dust's colour on a
    mesh is its ground type's own (dirt's brown), not half the level's mean ground colour, which is that of the
    terrain under the mesh: blue under a city by the water.
  - A tire was taken to spin by the drawn tire's radius, which is not the radius the simulation rolls it on: the
    faster a truck went the more its wheels seemed to spin, and on pavement it smoked down every straight (some forty
    puffs a second on Nice Beaver; ten now, in the corners). The simulation says the radius (`rolls`).
  - Cement gives 0.225 of the game's puffs for 0.3, and every dust level 15 percent fewer again (`DUST_COUNT` 0.476).
- **Hidden scenery is not drawn** (render/occlusion.js; Options, Display, "Skip hidden scenery", on): the box round
  each placed model and each chunk of ground in view is asked of the graphics card once the solid scene is drawn, and
  what was wholly behind something else two frames running is left out of the race's own picture until its box shows
  again (the shadows, the mirrors and a headset draw everything). Measured first (tools/perf-race.mjs `--occlusion`):
  on a street of Nice Beaver or City of the Lost Giblets 100 to 180 of some 190 to 235 placed meshes in view were
  wholly hidden, and 10 to 37 of 43 chunks of ground, 130,000 to 360,000 triangles a frame. Nice Beaver at Max:
  330 to 370 draws and 240,000 to 300,000 triangles a frame before, 160 to 260 and 80,000 to 120,000 after.
- **A far truck's bars, shocks and driveshafts** (render/truck-object.js `FINE_PARTS_FT`) are not drawn past 300 ft,
  where they are thinner than a point of the picture.
- **Dust, again** (game/particles.js `hardSlide`, game/tire-effects.js `packDust`, `DUST_COUNT`, `CEMENT_DUST_SHARE`):
  - Pavement shows a slide only from 0.4 of a full one (`HARD_SLIDE_FROM`), for its smoke and its dust alike. The
    simulation's driven tires run 7 to 18 ft/s faster than the road under power, which counted as a slight spin: nine
    in ten of the puffs a truck left on a street, down every straight. Nice Beaver, eight trucks, 55 s: 541 puffs of
    smoke before, 38 after, and no dust off the pavement at all.
  - Trucks within 120 ft of one another raise their dust as a pack: each one over the square root of how many, so
    four raise two trucks' worth and eight under three, where a field leaving the line was eight clouds laid one over
    another. Dust and smoke only; the water a truck throws is its own.
  - Every dust level a tenth fewer puffs again (`DUST_COUNT` 0.4284), cement a twentieth less (0.21375).
  - Then: pavement's dust and a sliding tire's smoke on it three tenths of that (`CEMENT_DUST_SHARE` 0.07125,
    `HARD_SMOKE` 0.255), every other dust a tenth less again (`DUST_COUNT` 0.38556), and Few the Dust slider's default
    and the OpenMTM2 preset's (settings version 14: a Normal saved before it was the old default and becomes Few).
- **A race left 130 MB on the graphics card** (render/sun-shadows.js `dispose`; found with tools/perf-race.mjs
  `--races`, which runs race after race in one session and lists the graphics card's textures that outlive the race
  that made them). The sun's shadow cascades are four 2048 square maps, each with a depth texture of its size, and
  three.js lets go of a light's map only when told to: every race, replay and fly-by in the enhanced look left its
  four on the card for as long as the page stayed open, since shadows were first drawn. On a chip that shares the
  machine's memory a session grew slower race by race. They are let go with the race now. (The page's own memory
  does not grow from race to race.)
- **Anti-aliasing: Auto** (game/aa.js `aaFor`; Options, Display; the default, and a saved MSAA from before settings
  version 14 becomes it): MSAA where the scene is drawn straight onto the screen, FXAA where Lens effects has it drawn
  into a picture of its own. A dust-free held picture 3,420 points wide, through the lens: 98 frames a second with
  MSAA, 132 with FXAA, 138 with none; without the lens the three are alike (156, 158, 155).
- **A truck's shadow is cast by its one still piece** (render/truck-object.js `shadowPiece`), near or far: a draw a
  cascade where its parts were a dozen. Farm Road 29 at Max, eight trucks in view: 96 shadow draws a frame to 9 to 15,
  230 to 290 draws in all to 113 to 132.
- **Reflective water leaves the Low preset** (game/graphics.js): measured from one place looking out to sea on City of
  the Lost Giblets (tools/perf-race.mjs `--try`, the camera set where the frame's fog picture is made for it), it is
  2.5 ms of a frame for half a 3,420 point picture, all of it the water's own shading (drawn one flat colour it costs
  nothing): the scene's fog on it 0.8 ms, its waves 0.3, the sun's shadows 0.3, the rest between what it mirrors, its
  depth, glint and foam. High and Max keep it.
- **The fog's last slice from the frame's fog picture** (render/atmosphere.js `mtmFogAlong`; on trial): a point of the
  picture read the whole slices of fog before it from the picture worked out once a frame, and worked the slice it
  lies in out for itself (the banks' noise twice, the floor, the layer's sum). It now takes that slice from the same
  picture too, as much of it as the line is long in it. In a clear day's haze 0.4 to 0.7 ms of a frame at 3,420
  points; in Dense Fog nothing measured; pictures of the two alike.
- **The game's water does not pulse far off** (shared/steady-mips.js, render/water-effects.js; seen once Reflective
  water left Low): its eight ripple frames were each filtered down by themselves, so far away the sea was each frame's
  mean colour in turn, greyer then bluer four times a second. Their smaller pictures are now mixed toward the frames'
  common picture, wholly from the third halving on: far off every frame is the same water, near the eye the ripples
  move as before.
- **Occlusion culling left blending switched off behind three.js's back** (render/occlusion.js): the first
  see-through thing drawn after the boxes were asked could be drawn solid on those frames. It now uses three.js's own
  switch.
- **Less of the scene gone over at every picture** (three.js places every object of a scene again each time it draws
  one, shown or not): GOLD mode's collision boxes are made when first asked for (Ctrl+B) where they were some 1,200
  hidden objects in every race on a city track (ui/gold-mode.js), the ground's chunks are placed only when their copy
  of the world moves (`StillGroup`), and occlusion culling asks once a frame whether a group is shown, not once a mesh.
  Nice Beaver at Low, main thread slowed four times: placing objects 7.8 percent of it to 4.3.
- **A far truck is one still piece** (render/truck-object.js `farTruck`, past 600 ft and until back within 540): its
  body, its tires at their hubs and its axles joined into a draw or two, in the picture and in the sun's shadow,
  where its parts are a dozen each; without the wheels' turning, the suspension's travel or the dents. Not a truck
  with a wheel or an axle off, another body in its place, or keyframed parts.
- **What a frame's points cost, measured in one held picture** (tools/perf-race.mjs `--freeze`: the race paused and
  the same picture drawn with its dust the light way, the heavy way and not at all; a race's own ups and downs, and
  the different race each run of the autopilot in a pack turns out to be, hid differences of a millisecond). On a
  picture 3,420 points wide what moves the frame rate is the dust of "Rich particles" in view, more than any part of
  High: Farm Road 29 at Low drew 168 frames a second with none, 129 with 4.2 pictures' worth of puffs drawn the light
  way and 161 the heavy way.
  - **Puffs are heavy sooner** (game/particles.js `OVER`): from 3 pictures' worth until 2, for 6 and 4.
  - **The lens's glow by the screen's points** (render/lens.js `glowSize`): its blurs were so many texels wide, so on
    a display of two pixels a point the glow was half as wide to the eye and four times the work. Max without dust:
    105 to 110 frames a second.
- tools/perf-race.mjs puts the truck under the autopilot before the lights, so it leaves the line with the others:
  engaged after the first window it left ten seconds late and was measured driving alone, with less to draw than a
  race has.

## v0.7.2

OpenMTM2's own physics (MTM2's with drivable meshes) as the default, tracks made of meshes (Carmageddon II's Beaver
City as the first), the views on them, and Freestyle's trick physics under every model:

- **OpenMTM2 physics, the default** (Options, Game, Physics; app/settings.js `PHYSICS_MODELS` "omtm2",
  `resolvePhysics`): Monster Truck Madness 2's model with drivable meshes, for players who find CommPatch4 too far from
  the game. Auto (by vehicle) picks it for an MTM2 truck on an MTM2 track (stock, CP3 or CP4) and Auto (by track) on
  every MTM2 track; MTM2's own model stays for an MTM2 truck on another game's track. On a track with a DATA\<stem>.TXV
  record (worker/sim-worker.js `trackTriangles`, ui/screens/race.js `cp4TrackTriangles`) its placed models collide by
  their triangles, with CP4's [Collision] defaults and none of CP4's other rules (no 25 Hz tick, suspension or grip
  changes), so a city converted as meshes (Beaver City) is driven on, not on its models' boxes. Everywhere else it is
  MTM2's physics. The MTM2 and MTM1 physics keep the game's boxes; CP4 collisions, Classic boxes, turns the triangles
  off. Tests: tests/cp4-track-triangles.test.mjs, tests/physics-models.test.mjs.
- **Every surface box counts** (OpenPhotex `withSurfaceMeshes` `limit`): CP4 grips by the first 64 static boxes with an
  .SRF and ignores the rest (CP4_EXE_ANALYSIS.md 5); OpenMTM2 by all of them, under the CommPatch4 and OpenMTM2 physics.
- **Computer trucks on meshes** (not the game's; game/mesh-ground.js): on a track whose models collide by their
  triangles, a model's box is no block to steer round (it was: the trucks steered off the very street they drove on).
  The avoidance looks for the mesh's walls (rays at wheel height) and drops (the drivable surface every 16 ft down
  each lane, each sample against the last, so a ramp is followed and a deck's edge or a bridge's side is a drop); the
  check for an obstacle off the course reads the mesh under the truck, not the terrain under the city; a racer more
  than 15 ft under its course line for 3 s has fallen off (a deck, a bridge into the river) and is lifted back, the
  fall teaching that segment's pace; and the helicopter carries a truck over the mesh and sets it down on the deck
  of its course, not on the street under it. Measured headless on Beaver City (Carmageddon II conversion, CP4
  physics, 8 trucks, about 9.6 minutes of race time): Nice Beaver 24 checkpoints, 228 falls to the river and 60
  helicopter lifts before, 112 checkpoints, no fall and no lift after; City of the Lost Giblets 94 checkpoints and
  63 lifts before, 168 and 10 after. Tests: tests/mesh-ground.test.mjs.
- **Views on meshes** (game/mesh-ground.js `meshGroundFromBuild`, `viewGroundOn`, `viewBlocked`,
  `clearStandingView`; game/cameras.js `blocked`): on a track made for CP4 the chase views, the BlimpCam, the RaceCam
  and the dust, tracks and spray stand on the meshes near the truck watched (the street, a freeway's deck, a tunnel's
  floor), not on the terrain under the city, in the race and in replays. The ground is read from 6 ft over the truck's
  middle (it was 20: Beaver City's tunnel roof is 26 ft over its floor, so a bounce made the roof the ground and Chase
  Far rose over the tunnel or was pulled into the truck). The external views do not see through a model: a chase view
  stops 1.5 ft in front of the first face between the truck and it (a roof, a wall, a building, the road under a
  ramp), and the BlimpCam and the RaceCam move in front of it, their lens as the game's for the nearer distance.
  Measured headless along Nice Beaver's course (261 places, Chase Far): 9 views through a model before, none after,
  and none under the road. Tests: tests/mesh-ground.test.mjs.
- **Dust and tracks by the game's surface flags** (game/tire-effects.js `raisesDust`, `keepsTread`, `greyDustOn`;
  game/particles.js `DUST_BY_TYPE`, `dustTone`; render/tire-effects.js): which ground puffs dust and which keeps a
  track is now the game's table (`0x4de180`): dust off Cement, Dirt and Sand, grey off Cement (concrete, asphalt) and a third as much there (`dustShare`),
  tracks on Dirt, Mud, Grass, Gravel and Snow, in the classic and the rich particles alike. Before, cement raised no
  dust and grass, mud and gravel did. The rich particles take the terrain texture's dustiness and colour only where
  that texture is the tire's ground, not under a street's mesh. On a track made for CP4 under the OpenMTM2 physics a
  tire's surface is read where it touches (`surfaceAtPoint`, as CP4): MTM2's reading from 100 ft over the hub missed
  the .SRF faces, so Beaver City's streets read as the dirt under the city (measured headless on Nice Beaver: tires on
  the ground read dirt 90 % and default 10 % before, cement throughout after). Tests: tests/tire-effects.test.mjs,
  tests/particles.test.mjs.
- **Trick physics under every physics model** (game/extensions/freestyle.js `freestyleRules`; OpenPhotex
  sim/mtm2/truck/trick.ts): Freestyle's trick physics now drives under whichever model the run uses, 4x4 Evolution's
  and CART's included (their steps take the same three strengths), and the "Trick physics with MTM1 and Evo physics
  too" setting is gone. Tests: tests/freestyle.test.mjs.
- **OpenPhotex 1.7.1 and OpenMTM2 Server 0.4.2** vendored: CP4 physics and trick handling in the library; the relay
  rate raised to 49152 bytes a second, reliable relay frames at most 1024 bytes, and `knownVersion` for patch builds.

## v0.7.1

Community Patch 4 (beta 0.52) and Traxx 1.7.0 support, OpenPhotex 1.7.0 and OpenMTM2 Server 0.4.1, then testers' requests and bugs (stick steering, rumble, the drag strip, the drag weekend's field, the chase mirror, the names over the trucks):

- **No water on bridges** (not the game's; MTM2_PHYSICS.md 2.4; OpenPhotex `truck/object-support.ts`): the game,
  CP3 and CP4 read a tire's surface from the terrain under it, so a truck on a bridge or any object over water
  gripped as on deep water and played the water sounds and the water commentary. A tire held up by an object now
  reads Default there (its .SRF type where it has one); a truck is in water for its sounds by the game's rule (a hub
  under the water, a CP4 lake's included, or a tire on water), no longer by its body under the level. The dust,
  tracks and spray take what most of the tires stand on, .SRF types included, in the race and in replays. To be
  tested.
- **Boxes in a checkpoint's footprint** (MTM2_PHYSICS.md 14.15): a type 0 box inside a checkpoint gate's footprint
  becomes type 11, which a computer truck does not bring into the object list (nor a box with no model), as in MTM2
  and CP4. To be tested.

- **Frame rate with Natural light** (VISUALS.md, "Shadows"; `render/sun-shadows.js`, `render/track-scene.js`): the
  trucks and other moving casters are drawn into a shadow cascade only where its band of view depth holds them, a
  cascade with nothing moving in its band keeps its still copy as it is, and a lamp's glow never casts. Measured on
  Farm Road 29 with eight trucks near, the shadow pass fell from about 440 draw calls a frame to 180 to 250. Tried and
  dropped, measured worse: putting a knocked object back among the still objects once it rests (its return redraws
  the shadow copies it reaches, and a deathmatch knocks it loose again). To be tested.

- **CommPatch4 physics** (CP4_EXE_ANALYSIS.md 10 and 11, read from CP4's executable; its author published no source
  code; OpenPhotex `sim/cp4`, SIM_MTM2.md "Community Patch 4's rules"): a new entry in Options, Game, Physics. MTM2's
  vehicle model, which CP4 keeps, under CP4's rules: a fixed 40 ms tick (four 10 ms steps online, or offline with
  Options, Advanced, CP4, "CP4 substeps offline"), catching up at most 160 ms a frame; the suspension's rate clamped
  to 20 ft/s and the terrain's push to 6 ft; a truck frozen at rest only with three ground contacts; the surface read
  at the tire's bottom (a lake under a truck on a prop is not water); computer trucks gripping 30 % harder offline
  and 50 % harder in drag races; CP4's Sonic values; the hull solver's push capped at what stops the truck; softer
  bottoming on small props; off-centre models' boxes moved onto them. With "CP4 collisions" on Triangles (the
  default; Classic boxes is CP4's collisionMode 0) a prop meets the trucks by its model's triangles: hull points as
  rays, each wheel held up by nine spokes, a tire cylinder and a short hold, the tire's walls by nine rays with the
  climb blend, boxes on boxes by their corners, and a model's .SRF types for the tires' grip. A host's choice travels
  as the `cp4Collision` rule. Loose Wheels and Freestyle's trick physics work under it as under MTM2. Not yet: CP4's
  tree collisions (trunks are still boxes) and the autopilot run once per tick when the tick is split.

- **4x4 Evolution tracks as in Evo** (a tester's report: hills that look smooth hide sharp edges the truck crashes
  into). Read again in both Evo executables (EVO2_EXE_ANALYSIS.md 5a): what switches Evo's smoothing on is the
  `.SIT` file's version (3 or more, so every Evo track), not a graphics setting, the trucks drive on that ground, and
  Evo 1 smooths exactly as Evo 2 does. So every 4x4 Evolution track, Evo 1's and its Lite tracks included, is now on
  its game's smoothed 8 ft grid, drawn and driven, whatever the graphics switches (before, only Evo 2 tracks were, and
  only with Smooth terrain on, so the physics changed with a graphics switch and two players online could drive on
  different ground), and a race there always runs that game's physics (`resolvePhysics`), whatever the Physics
  setting. Smooth terrain stays a look for the tracks on the 32 ft grid (MTM1, MTM2 classic, CPR); a Community Patch
  4 track is on its spline grid only when its `.TXV` asks for it, as before. Tests: tests/terrain-smoothing.test.mjs,
  tests/physics-models.test.mjs.
- **3D cockpit fixes:** the view is 90 degrees top to bottom, as CP4 draws it (the FOV key is degrees across a 4:3
  frame), and its centre sits at 208/480 of the screen's height as CP4 places it, so the whole cab and the wheel's
  centre show; the sun, the moon and the lens flare are hidden when the cab stands in front
  of them; the mirror's switch (View Forward in the cockpit) is kept across races, as CP4 keeps `mirrorOn`.
- **Options:** Drag beam lines moved to the MTM1 section (it is MTM1's look, not CP3's); Texture size's note is now a
  short tooltip.
- **CP4 cross-play, experimental** (docs/MULTIPLAYER.md, "Relay rooms"): Options, Network, CP4 cross-play declares the
  room server's relay capability; OpenMTM2 then lists, joins and makes CP4 relay rooms and plays the game's own lobby
  and race protocol inside them in Community Patch 4's packet layouts, hosting included (CP4's raceId and its
  0x28 / 0x29 post-load barrier). The race is still smoothed by OpenMTM2's own netcode.
- **Community Patch 4's 3D cockpit** (CP4_EXE_ANALYSIS.md 6; docs/VISUALS.md, "The 3D cockpit"): with CP4's
  `cockpit.pod` mounted, the cockpit view draws the modelled cab of `DATA\_DEFAULT_CP.CPT` or the layout a truck's
  .TRK names (`COCKPIT`, `<name>.CPT`), with the engine's fallbacks (`game/cockpit3d.js` `resolveCockpit`): needles,
  wheel and shifter turned by the layout's formulas, the current gear's lamp, the shift light, the EYE and FOV, and
  the rear-view mirror drawn where its corners fall on the screen. `worker/cockpit3d.js` reads the files,
  `render/cockpit3d.js` draws them. Options, Advanced, CP4: "3D cockpit" (on) and "Smooth cockpit look" (off; a
  gamepad's right stick looks round the cab, `stepCockpitLook`). Not yet: quad lamps, the 3D cab in a headset.
- **Community Patch 4's lakes, vegetation and fog volumes** (CP4_EXE_ANALYSIS.md 2 to 4; docs/VISUALS.md, "Lakes,
  vegetation and fog volumes"): a track's .WTR lakes are drawn as water sheets at their own levels over their tiles
  (no bob; they freeze in Snow; the land in them only within 10 ft of the base plane; under one the eye is under
  water), its .VEG trees and grass as instanced models by species with the engine's model and far-card distances,
  grass distance and density and the scenery detail's tiers, and its trees as walls the trucks run into (trunk or
  model, as upright boxes). Type 14 boxes are fog volumes, drawn in the weathers their mask names (the density an
  approximation of the renderer's, which is not in the CP4 beta), and no longer drawn as models or met. A Spline or
  Full Map track's fine ground takes the .LTE's light. `worker/cp4-world.js`, `game/lakes.js`, `game/vegetation.js`,
  `game/fog-volumes.js`, `render/lakes.js`, `render/vegetation.js`, `render/fog-volumes.js`. Not yet: a lake's own
  reflection pass, the wisps, the classic ice overlay on lakes.
- **Steering models** (CP3_EXE_ANALYSIS.md 11; OpenPhotex controls `joystickSteer`): Options, Keys, Gamepad has
  Community Patch 3's "Steering model" (Original (1998), the default, or Expo, its cubic curve with an ease-off with
  speed), "Steering range", "Steering expo" and "Steering speed ease-off". "Steering response" now goes to 20, as
  CP3's own range does: higher is softer near the centre. Turning it down had made the stick twitchier, the opposite
  of what its wording suggested. "Gamepad dead zone" (0 to 25 %, 12 % as before) and "Gamepad steering: Digital (1998
  gamepad)", the retail game's gamepad mode, in which the stick presses the keys and the keyboard ramps steer.
- **Rumble and stalled controls** (`game/input/gamepad.js` `RUMBLE_TIMING`): rumble is sent at most every 120 ms,
  in longer effects resent less often. On Windows the browser hands a rumble to the pad on the thread that reads it,
  and a steady stream of sends to a Bluetooth pad could leave the stick and triggers unread for seconds. A simulation
  step not answered in 3 s is now noted in the console (the report stays at 10 s).
- **The drag strip's tree, lit** (`game/drag-tree-face.js`, `render/drag-tree-lamps.js`): the tree model beside the
  strip (`TREE.BIN`) shows the lamps as MTM1 paints `TRLFACE.RAW` (MTM1_MONSTER_EXE_ANALYSIS.md 5.6, now with the
  columns and the clear). **Drag beam lines** (`render/drag-beams.js`, Options, Advanced, MTM1, on by default): the
  strip's lines as MTM1 draws them in a drag race (MTM1_MONSTER_EXE_ANALYSIS.md 5.6, `0x438b50`), every checkpoint
  in white: the prestage, stage, start and finish beams across the strip and the lane lines down it. The **Drag beam lines
  key** (bindings.js `dragBeams`: I on the keyboard, Back on a gamepad) shows and hides them mid-race and keeps the
  choice.
- **Drag weekend roster** (ui/screens/race-select.js `chooseField`, app/drag-weekend.js `roster`): the dialog lists
  every place of the field with a driver's name (blank: the Computer drivers' name) and a truck (Random: one nobody
  picked), with Fill and Clear; the roster and the field size are kept for the next weekend (`settings.dragRoster`,
  `dragRosterSize`).
- **Chase mirror size** (game/cameras.js `CHASE_MIRROR_SMALL`, Options, Advanced, CP3): Original (CP3's, 25 % of the
  width) or Smaller (16 %, 12 % in a drag race).
- **Names over the trucks kept** (`settings.names`): the Names key's mode carries over to the next races instead of
  starting off every time. An extension that starts with the drivers' names still does, without changing the saved
  mode.

## v0.7.0 (begun as the v0.6.6 test build)

Deathmatch and the truck crash sound, added to this build:

- **Deathmatch** (`game/extensions/deathmatch.js`, `deathmatch-session.js`, `deathmatch-ai.js`; docs/EXTENSIONS.md,
  "Shipped extension: Deathmatch"): a new party mode with Combat's damage and no race. Any track, 1 to 99 minutes (5 by
  default); a wreck dealt scores one, a wreck of its own (no truck credited with the hit) takes one off; places by
  score, damage dealt, fewest times wrecked. Wrecked trucks come back after 5 s at a spawn spot away from the others,
  whole, held 1 s and protected 3 s (Options can turn it off: a wreck is then out, as in Combat). Credits only for
  attacking (1 a hit point, 250 a wreck, from 0); repairs with X are off by default. Spawn spots are spread along the
  course (circuits, rallies, drag lanes), on the start slots (Summit Rumbles) or at random over the level (any other
  track), and the trucks start on them as far apart as they go. The computer trucks hunt: the weakest prey and the
  leader first, Tag's chase, Combat's ram, a back-off after each hit, running when hurt. Online rooms judge it as
  Combat, each machine its own trucks.
  - Computer trucks never repair with repairs off; Options greys their switch out then (a setting's `enabledBy`, also
    on Combat's, by credits).
  - The Helicopter key is off by default; on, it comes only for a truck stuck with no one attacking it, and sets it
    down on the nearest stretch of the course (or where it is), never at a spawn spot. The HUD tells when it is ready.
- **Combat core** (`game/extensions/combat-core.js`): Combat's damage (hits, wheels, stubs, engine and gearbox,
  credits, the network state of each machine's trucks) moved out of `combat-session.js` so Combat and Deathmatch share
  it; Combat plays as before. `combat.js` gains `revive` and a credit table per mode (`rewards`). A manifest's
  `combatDamage` (loader.js `usesCombatDamage`) picks Combat's scene and labels instead of the mode's name.
- **Party modes' shared runtime** (`game/extensions/party-common.js`): `commonRuntime`, `chaseField` and the small
  helpers moved out of `session-loader.js`. An extension's `prepare` is also given the track's race type and the filled
  start grid.
- Tests: tests/deathmatch.test.mjs.
- **Truck crash sound** (`game/sound-model.js` `truckCrashSound`, `audio/world-audio.js` `crash`, the worker's pair
  test): two trucks meeting were silent, as the hull-impact knock never fires for a truck against a truck. The game
  plays `crash1.wav` for it (`0x429cb0` from the pair test `0x4894a0`; MONSTER_EXE_ANALYSIS.md, sounds, now written up):
  x1.3, a random pitch from 0.9 to 1.1, from the player's truck when it is one of the two, under the world one-shots'
  water mix. The game starts one every step the trucks push on each other; the port one a meeting (apart 0.25 s
  before, closing at 6 ft/s or more). The same pass found that the game's `suspen` knocks come from the bottoming
  damper (`0x46ba80`), not from hull impacts as the doc had it; the port still plays them for hull impacts.
  Tests: tests/truck-crash-sound.test.mjs.

Players' reports on 0.6.5 (RuDeE) and the decisions on them. The research behind the Evo and MTM1 rules is in
`EVO2_PHYSICS.md` (section 2 rewritten, 5.4 Suspension, 6.3, 12 Checkpoints), `EVO2_EXE_ANALYSIS.md` (10 Cameras, 11
Helicopter and recovery, 12 Computer drivers) and `MTM1_MONSTER_EXE_ANALYSIS.md` (10 Cameras, 11 CPU trucks).

Second round, from the first test of this build:
- **Races screen:** Mode and its options button were gone from the classic screen; the button's style had taken the
  Mode panel out of its place (`styles/screens.css`).
- **OMTM2 cameras:** Chase Near and Chase Far keep the standard lens (zoom 0x10000) at MTM2's distances for now
  (`game/cameras.js` `OMTM2_CHASE`, views 19 and 14); the zoom each one should have is still to come.
- **Computer trucks drive as: Same as physics** (`app/settings.js` `resolveAiBehaviour`): the drivers of the race's
  physics model, after Auto is resolved: MTM1 for MTM1, MTM2 for MTM2 and CART, EVO for either 4x4 Evolution. The
  default stays OMTM2. Online the owner's choice travels and each player resolves it with the owner's physics.
- **Start without the server** moved to Data, POD mounting.
- **Commentary truck names** moved to Advanced, MTM2; off by default, on with the MTM2 Classic preset.
- **Presets:** a list (Computer trucks drive as, Camera system and the rest) now shows the value a preset gives it;
  the presets did set them, the lists showed the old choice.
- **Options sub-tabs:** Keys (Keyboard, Gamepad, Touch), Extensions (one per extension, in the page's two columns),
  Advanced (one per section) and Data (POD mounting, POD.INI, Settings, MTM2 HOF) are split into sub-tabs; the last
  one shown is remembered for the session. Advanced's three presets and Data's Clear browser game data sit at the
  bottom of every sub-tab. The Jukebox button is at the bottom of Sound; Display's graphics note reads "Changes take
  effect next race."; the Races screen's extension button reads "Settings".
- **Tests:** the tests that read local game files are opt-in (`OPENMTM2_STOCK=1 node --test tests/`), mount only
  the 19 retail archives in retail order, and name the retail tracks they check instead of counting the install's
  (`tests/helpers/stock.mjs` `skipLocal`, `RETAIL_TRACKS`).

- **Presses no longer lost or doubled** (shift keys and H had to be pressed twice): the frame sampled the keys and
  cleared their latches, and a frame that ran no simulation step (any frame under 1/60 s, so every other frame on a
  120 Hz screen) dropped the press; a frame that ran two steps shifted twice. The worker now keeps the one-shot
  presses (`ONE_SHOT_INPUTS`) until a step takes them, and only one step takes each (`worker/sim-worker.js`
  `advance`, `step`). A gamepad's shift is no longer dropped while a drive key is held (`ui/screens/race.js`
  `sampleInput`). Test: tests/sim-session.test.mjs.
- **Gamepad buttons in Options, Keys** (`game/input/pad-bindings.js`): every race action can be put on any button,
  the default layout as before (RB / LB shift, D-pad down Emergency Brake, Y helicopter, X camera, A dashboard,
  B map, Start pause, D-pad up Drive Mode, D-pad left and right zoom); the sticks and triggers stay fixed. While the
  screen waits for a button the menus ignore the pad (`context.padCapture`).
- **Shift gears in automatic** (Advanced, OMTM2; on, off in the classic presets): the automatic box takes the shift
  keys and LB / RB too, and holds the chosen gear until the engine reaches its limiter or drops under the downshift
  rpm (OpenPhotex `autoOverride`, `shiftHold`, in the MTM2, Evo and CPR gearboxes). The touch shift buttons show in
  automatic with it.
- **Camera systems** (Advanced, Cameras; `game/cameras.js` `CAMERA_SYSTEMS`), chosen apart from the physics:
  OMTM2 (the default: the cockpit and its own Chase Near and Chase Far, both with the standard lens),
  MTM2 (the game's ten), MTM1 (its five from 1.00: the cockpit, Chase near 0x2aaa zoom 0x6000, Chase far 0x4000
  pitch 0x1000, the Goodyear Blimp over a point 32 ft ahead, RaceCam; no heading easing) and EVO (4x4 Evolution 2's
  cockpit, Inertia, Sky Cam, Chase Near and Chase Far). Every new view can join the short camera cycle; the number
  keys pick the system's views in order. **Inertia widens the lens** (Advanced, Cameras; off): the Inertia view keeps
  Chase Near's distance and opens its lens to a quarter of Chase Near's zoom with speed.
- **Computer trucks** (a new Advanced section): "Computer trucks drive as" OMTM2 (the default: the port's drivers as
  before), MTM2 (the game's autopilot alone, the Professional reset on a missed checkpoint, the player's gearbox
  setting copied to every truck as the game does), MTM1 (as MTM2 but a missed checkpoint always calls the
  helicopter: OpenPhotex `missedLift`) or EVO (`game/evo-driver.js`: 4x4 Evolution 2's line follower on the track's
  recorded AI line with its speeds, look-ahead, steering, pedals, rubber band, reversing out and the warp back to the
  line; on a track without an AI line, MTM2's autopilot). Opponent frame rate, Sonic trucks, AI speed, Computer
  drivers and Computer opponents moved there.
- **4x4 Evolution physics** (OpenPhotex `sim/evo`): Evo 2 counts a checkpoint driven through either way (the race's
  `twoWay`, `EVO2_RULES.twoWayCheckpoints`; Evo 1 forwards only); `setSprings` runs for every vehicle at the
  default 0.5 unless the garage sets it, with the slider turned round as the game does (the garage's suspension was
  backwards); the CG sits at the front right wheel's full-droop height plus the sag, `cgModifier.y` and 0.25 ft (it
  was 0.5 ft over the origin, well too high); Evo 2 forces roll and pitch damping to -0.05 (`rollPitchDamping`; the
  .TRK's -0.2 damped four times too hard). The AI lines' speeds are read (`parseEvoAiLine` `speeds`).
- **Evo rear wheels no longer shake in a turn**: the controls set a rear steering angle that the Evo step zeroes on a
  vehicle without rear steering, after the pose drawn from had been taken, so the wheels swung between the two poses
  every frame. The angle is zeroed before that pose now.
- **Evo vehicles drawn from the front of their faces only** (`worker/foreign-truck-build.js` `evoTruckMaterials`), as
  the game culls them and JSTruckViewer draws them. The Chevy TrailBlazer Race SUV (CTTT2.TRK, CHEVTROPHY.SMF) lines
  its rear with UNDBODY, facing in, in the planes of BODY's panels and on black art; its art has an opacity plane, so
  every group had been made two-sided as a track's cards are, and the lining's back showed through: the rear stood
  solid black. Its gears: the original shifts too, but its first gear runs
  to about 70 mph on a rear axle carrying 38% of the weight, so it rarely gets there.
- **Helicopter to the last checkpoint** (Advanced, EVO; off): 4x4 Evolution 2's H key, 32 ft behind the last
  checkpoint passed, facing along it; before the first checkpoint the course's nearest point as before.
- **Checkpoints on the map** (Advanced, OMTM2; on, off in the classic presets): the course map draws a bar across the
  road at every checkpoint, as long as its box is wide and as thick as its lines, not animated; the watched truck's
  next one in yellow, kept at the map's edge when it is off it, the rest in blue (`render/minimap.js`).
- **Map line thickness and Map transparency** (Advanced, OMTM2): the course map's lines 0.25x to 1.75x, 1x (the game's)
  in the middle of the slider, and the whole map 0% (the game's) to 90% see-through: 50% by default and with the
  OpenMTM2 preset, 0% with the MTM1 and MTM2 Classic presets.
- **MTM2's loading bar** (`game/loading-bar.js`, `ui/loading-board.js`; MONSTER_EXE_ANALYSIS.md, "The loading bar",
  traced from 0x568b40): the loading screen draws the game's bar, 570 x 28 at (34, 416) of 640 x 480 in a black box,
  with what is being done centred in it in the game's FNT1 font, at the timing board's size and pixel for pixel (drawn
  in device pixels at `hudFontScale`, the art fitted to the view) ("Loading world database", "Initializing phototexture
  system", "Loading scenery", "Loading terrain database", "Loading courses", "Loading vehicles" from the track build,
  then "Preparing simulator" and "Loading additional graphics"; 9 steps, so it stops one short as the game's does), and
  "Race : <name>" and "Skill : <level>" over it. "Determining times for remaining trucks" runs the same bar in 30
  steps as the times are worked out. The port's own lines at the top left say the track (and its type), the truck,
  the game mode, the physics, the computer drivers and the camera system. The bar's colours are the port's (the game's
  are palette entries 4 and 7, the palette not traced).
- **OpenMTM2 font in-game** (Advanced, OMTM2; off): every bitmap-font text (the timing board, captions, name tags,
  map labels, gauges, loading screen, watermark) drawn in OpenMTM2's own font ("Trebuchet MS", "Segoe UI",
  system-ui, sans-serif) at the bitmap font's line height, so the layouts keep their sizes
  (`render/bitmap-text.js` `useSystemFont`).
- **Chat box in single player** (Advanced, OMTM2; on) and **MTM2 Caption bar** (Advanced, MTM2; off, on with the MTM1
  and MTM2 Classic presets): a single-player race has the online race's chat box (`ui/race-chat.js` `local`) as a log
  of the announcer's text commentary ("Army") and the race's messages, in place of the caption bar; the Chat key types
  lines only the player sees. The camera views' names stay in the caption bar. MTM2 Caption bar keeps the game's
  caption bar and turns the chat box off (`game/chat.js` `soloChatOn`).
- **Combat: Names over the trucks** (Combat's options): off starts the race with the names off, and the Names key now
  hides them in Combat too (a name always came back before).
- **Extension options button** beside Mode on the Races screen, for an extension with options: Options opens on the
  Extensions tab with that extension alone (`openOptionsModal(context, { tab, extension })`).
- **Freestyle options**: Trick physics' three strengths (air pitch control, air spin damping, ground yaw damping, held
  to `TRICK_LIMITS`), Trick physics under MTM1 and Evo physics too, and a 0 to 2x weight for each judged category
  (`judgingWeights`; the total is still out of 10).
- **Touch controls on iPhone**: a long press on a pedal no longer selects the watermark or opens the callout menu
  (no text selection or callout on the watermark or on the page while the touch controls show; the pedals cancel
  `touchstart`).
- **Online: the room owner's rules** (`game/host-rules.js`; OpenMTM2 Server 0.4.0's `rules` room setting): the
  physics model, the computer trucks' behaviour, AI speed, opponent frame rate, Sonic trucks, shifting in
  automatic, the Evo helicopter, the skill and the chosen extension's settings go to every player with the start and
  apply to that race only. Cameras, keys and graphics stay each player's.

- **4x4 Evolution 2 ground in three levels of detail** (Cape Hatteras on Max at 2560 x 1440: 70 to 80 frames a second,
  50 at the worst places): with Smooth terrain an Evo 2 track's ground is cut 4 x 4 a cell, 32 triangles, and every
  chunk was drawn so out to the horizon, about 3.4 million triangles a frame there. MTM2's smoothed ground already
  had a coarse level far off; the Evo 2 ground now has a middle one (2 x 2 a cell) past 600 ft of a chunk's edge and
  the cell's two triangles past 2400 ft, in the fine mesh's own vertices, the cells on a chunk's border keeping every
  point of it so that chunks at any two levels meet without a crack (`worker/terrain-mesh.js` `fineTerrainLevel`,
  `render/track-scene.js` `MID_FINE_RANGE_FT`; tests/fine-terrain-levels.test.mjs). About 1 million triangles a frame
  on that track now. On an Apple M5 at 1280 x 625 the ground went from 4 ms a frame to 0.6 and the race from 89 to
  113 frames a second; at 2560 x 1249 the frame is bound by its pixels and the rate did not change (66 and 67). The
  vegetation is not the cost: in the same race the grass took 0.03 ms a frame and the trees 0.4; the tire tracks (0.4 to
  2.4 ms, with how many ruts are in view), the water (1.4) and the placed objects (1.4) took more. On Max that track
  runs as the stock tracks do there (Voodoo Island 67 to 71, Farm Road 29 79 to 90).
- **OpenMTM2 map** (Options, Advanced, OMTM2: Course map; `render/open-map.js`): a modern course map after the
  one in Wreckfest, beside MTM2's, which is now called the MTM2 classic map. A tall strip on the right of the screen,
  forward up, the player low in it so more road shows ahead. The map eases after the truck's heading (`easeAngle`,
  0.3 s) instead of turning with it, so a quick yaw swings the player's yellow chevron and the map follows; a reset or
  a new truck watched turns it at once. The course is one soft light line that fades toward the strip's ends and
  sides; opponents are white dots with a black edge, extension marks, checkpoints and Summit Rumble areas as on the
  classic map. The Map key cycles no names, driver names and truck names, each with its place
  (`game/course-map-labels.js` `nextOpenMapMode`, `openMapLabel`). The default and the OpenMTM2 preset's; both
  classic presets choose the MTM2 classic map. From the next race.
- **Name transparency** (Options, Advanced, OMTM2; `render/name-tag-style.js` `nameTransparency`): how see-through
  the names over the trucks (N) and on either map are, also in replays. 50% by default and in the OpenMTM2 preset, 0%
  in the classic presets.
- **OpenMTM2 map, second pass:** moved in from the screen's right edge; seen at an angle, as from above and behind
  the truck, so the road ahead draws smaller toward the top and about twice as much of it fits (`tiltProject`); the
  course's corners rounded as JSTrackViewer's Smooth course style draws them (`game/course-shape.js`
  `smoothCoursePath`); and zoom keys, Map zoom in (]) and Map zoom out ([), in Options, Keys, stepping through 0.1x
  (ten times out, the whole track) to 4x and easing to each (`OPEN_MAP_ZOOMS`). The zoom is kept for the next races
  (`openMapZoom`, 2x at first). The view looks 60 degrees down from overhead (`OPEN_MAP_TILT`). The Map key also turns
  this map off after truck names; it keeps its own mode (`openMapMode`), so it starts shown while the classic map
  starts off.
- **Texture size** (Options, Display; `worker/art-texture.js` `setHdTextureLimit`): Full, Half (512) or Quarter (256),
  the largest side HD art keeps as it loads (box-filtered down), for a track's models and ground tiles and for the
  trucks. The ground's tile stacks get the matching budget (512 MB before mipmaps at Full, 128 MB at Half, 32 MB at
  Quarter). From a report of Valparaiso Racing 2026 (VALPO4.POD, HD art throughout) on Intel HD graphics: the WebGL
  context was lost, then the browser stopped answering. The context-lost message now points to it.
- **Error reports**: the race's rows no longer fail as a whole ("v.toFixed is not a function") when a figure is not a
  number; it is written as it is.
- **Online rules for extensions with a hyphen in their id** (Race & Rumble, Cops & Robbers): their rule names
  (`ext.race-rumble.laps`) were refused by OpenMTM2 Server 0.4.0's check and not read back by `withHostRules`. Both
  take hyphens now (server 0.4.0 as released).
- **OpenPhotex 1.6.0.**

## v0.6.5 (test build)

- **HD track pictures** (a Valparaíso Racing 2026 POD made in JSTraxx showed no picture on the Races screen): Traxx
  writes a track's HD picture as a PNG or TGA with the stem of the BMP its SIT names (`UI\VALPO4S.PNG` beside
  `UI\VALPO4S.BMP`), and the port read only the BMP. The Races screen now shows the PNG, then the TGA (turned into a
  PNG in the worker), then the BMP (`worker/track-picture.js`, `ui/frame.js` `trackPictureUrl`). Each must be what
  its name says. This is the rule Traxx's notes give for a later CP3 engine; CP3 2.0.52 reads the BMP only
  (`CP3_EXE_ANALYSIS.md` section 10). A SIT that names the picture as `.PNG` or `.TGA` is looked up by the same stem
  (`worker/catalog.js` `bmpStem`).
- **Combat runs lighter** (Combat races ran at fewer frames a second than standard ones): every dent smoothed the
  whole body's normals again and moved the lamps, and one hull contact dents a zone up to six times a frame; Combat,
  which always has crash damage on and has trucks ramming each other all race, did that dozens of times some frames.
  A frame's dents are now made together and the body is smoothed once for them (`render/truck-object.js` `dents`; the
  race, its network and loaded damage, and the replay use it). Combat's drawing no longer rebuilds a smoke puff's
  material for its blending, reuses its flashes as it does its puffs, and asks the ground's height only for debris
  still flying (`render/extensions/combat-scene.js`). The ground under a lost wheel works its places out again only
  when the truck has moved, not at every one of the many questions a step asks of it, and without making new arrays
  (`game/extensions/combat-ground.js`). Not measured in a race yet.
- **No slowdown while the sound is held** (a player's report on Cape Hatteras, a 4x4 Evolution 2 add-on track: "somewhere
  in the middle of the race... lots of hitching"): while the browser's audio context was not running (before the page
  had a click or key, or when the browser suspends or interrupts it), every frame still wrote each truck's sound place,
  pitch and level and the listener's. None of those writes is used up then; Chrome queues each, so every frame took
  longer than the last: 165 frames a second at the start and 57 after seven minutes, measured on that track with eight
  computer trucks. The audio engine now writes nothing while the context is held; each voice keeps what it was last
  asked for and writes it once the context runs (`audio/audio-engine.js`, `tests/audio-engine.test.mjs`). The same race
  now holds 165 frames a second throughout. The simulation, the drawing and a running context were measured on the
  track too and do not slow down.
- **HD ground and ground-box art at its own size** (Valparaíso Racing HD's 1024 px building fronts and 512 px roads were
  drawn at 256): CP3's HD ground tiles were shrunk to 256 px for the one atlas the ground and the ground boxes share,
  and the stack the renderer reads was cut from that atlas, every tile at one size. The worker now sends stacks built
  from the tiles themselves, one for each tile width (up to four, `worker/terrain-mesh.js` `planTileStacks`,
  `buildTileStacks`), so a 1024 px building front, a 512 px road and a 64 px patch of grass each keep their own size;
  a small table says which stack and layer each slot is in, and the shader reads that stack
  (`render/ground-detail.js`). Up to 1024 px a layer and 512 MB before mipmaps, the widest halved until they fit. The
  atlas stays at 256 px, for the classic picture and a card without texture arrays. A track without HD art builds as
  before.
  A slot that no cell and no ground box face names (a picture a track keeps in its list for later) takes no room in
  the stacks (`worker/terrain-mesh.js` `slotsInUse`).
  Valparaíso Racing HD then drew no ground at all: its tiles come in three widths (256, 512, 1024), and three stacks
  and their table took the ground's shader past the sixteen textures a graphics card may give one, so it did not link.
  The renderer now checks each program built for the ground and, where one did not link, joins two stack widths and
  builds the ground again, down to one stack and then the atlas (`render/ground-detail.js` `createTileSource`,
  `worker/terrain-mesh.js` `mergeTileStacks`); the race does it behind the loading screen. Two widths are joined at
  the widest side that keeps all the stacks within 512 MB. One stack needs no table: its layers are put in slot order
  (`inSlotOrder`), so it costs the shader one texture, as the single stack did before.
  The sun's shadow cascades (`render/sun-shadows.js`) and the CPR road mask (`render/track-scene.js` `addRoadMask`)
  kept the ground material's program key as it was when they were added, so a ground built again was handed its old
  program with the new textures: no ground and no ground boxes ("Two textures of different types use the same
  sampler location"). Both now read the key when three.js asks for it.
- **Ground boxes' walls keep their picture under Ground detail.** The detail gave any steep face 70% of its tile read
  eight times coarser, which suits a cliff, whose tile is laid from above and smeared down it, but turned a building's
  front into a blur. A ground box's wall now keeps its tile. With "Ground box grain" off the boxes read their tiles from
  the stack (filtered for the distance), where before they kept the unfiltered atlas.

- **Touch controls** (the port's own): a race can be driven on a phone or tablet with no keyboard, mouse or gamepad.
  A thumb stick steers (it starts where the thumb comes down on the left), gas and brake pedals sit on the right, with
  Shift Up and Down for manual gears, and a row of buttons gives Helicopter, Camera, Crash Damage, Map, Dashboard, Timing
  display and Pause. The stick and pedals are a joystick, as a gamepad's (`game/input/touch.js`), so the stick curve and
  Steering response apply; each button presses the player's bound key, as the gamepad's race buttons do
  (`ui/touch-controls.js`). Options, Keys, Touch controls: Auto (the default) shows them on a device with only a
  touchscreen, hiding them while a gamepad is connected or a key is pressed; On and Off force them.
- **TD's River Run choppy at a "high" frame rate** (a player's report): the track's 3,759 boxes nothing meets (type 7,
  its trees and props) were drawn over all nine copies of the world, never culled: 9.8 million triangles a frame, against
  Farm Road 29's 70 thousand. A box the simulation never meets never moves, so it is now drawn as 4x4 Evolution's trees
  are, by chunks at the copy nearest the camera, once each and culled, in the picture and the shadows.
- **The FPS counter and GOLD mode's FRAME** read one over the smoothed frame time; they smoothed the rate, which reads
  uneven frames far too high (River Run showed 92 while it ran at 50, frames of 5 and 35 ms in turn).
- **Flat-model lifts** (a player's report: DDR Rumble, Smile's rumble, Time Machine): stacked flat models lift a truck
  to the top, as in MTM2. The game keeps a flat model's box with no thickness (`0x5495e0`), and the wheel test then
  takes the plate's top for a wheel under it too (`MTM2_PHYSICS.md` 14.15). The port had given every flat model half
  a foot of thickness, which showed a wheel the underside, a ceiling; now only a box with a mass is made solid (the
  NaN guard F.S.R.'s pushable camper sides needed).
- **CP3 terrain detail no longer costs the ground two textures** (TD's River Run drew no ground): the painted mask is
  read at the ground's vertices, and without the track's own `_DTL` the pattern is the shared detail noise. With
  water, puddles and the ground's grain the ground's shader had gone past the sixteen textures a card may allow one.
- **4x4 Evolution trucks' glass, bump maps and lamps** (a player's report; EVO2_EXE_ANALYSIS.md 6.6): as 4x42.exe
  draws them, a group the model marks transparent (the glass, the lamp lenses) is blended by its texture's alpha, where
  the port cut it out at half, its opaque texels (a roof modelled with the windows) also drawn solid so that water and
  dust stay behind them; each part's `_BUMP.TIF` is its normal map; and the TRK's lights are the truck's lamps,
  with the game's own glow on the lens groups (head, fog, tail, brake and reversing lamps by the game's rules: tail
  lamps at half, full under the brakes) and the headlights' beams and light on the ground as MTM2's trucks have them.
- **Chase camera on a ground-box bridge** (a player's report, Evolution trucks): the camera keeps a foot clear of ground
  boxes, and a truck whose middle stood within that foot of the deck it drove on (an Evolution truck's does) had the
  camera pulled in to its middle, under the body. A box now counts once the line from the truck has been clear of them.
- **OpenPhotex 1.5.2**: MTM2 ground at exactly 0 ft is Default before the water test (the Water entry below).
- **Terrain overlap** moved to Options, Advanced, OMTM2, beside the other ground options.
- **Field of view slider** shows its value as "90 degrees", so the slider keeps its width.
- **Loading screens** cover the timing board, gauges and the rest of the race's overlays (the loading screen and
  "Determining times for remaining trucks" showed them).
- **No overlap on MTM1 tracks** applies to the ground boxes' faces too, and a TV level's boxes follow the terrain.
- **Frame rate limit** kept by the frame host for every screen, the replay's too: frames are given due times a whole
  interval apart, so they come evenly spaced (60 on a 75 Hz display is 60, not 37.5), and with V-sync off the timer
  sleeps until the next one is due. Options shows one list, Off or a rate.
- **Cameras:** the external views use the game's lens, 90 degrees across a 4:3 screen at zoom 0x10000 like the cockpit
  (MONSTER_EXE_ANALYSIS.md, "The lens"; the port drew them on a guessed 60 degree base, closer in than the game); a
  Field of view slider (60 to 120, 90 the game's). The Camera up and down keys tilt at the game's rate and never under
  the level (as 0x52b110 holds it), each view's tilt kept for the next races; "Reverse camera tilt" swaps the keys.
  With the Z-mode cameras option the zoom is kept for the next races, goes on smoothly while Shift - or + is held, and
  a gamepad's D-pad left and right zoom; the right stick tilts. "Click to look" looks round only while a mouse button
  is held.
- **Evolution:** the grass is lit as the ground under it (the sun and its shadows in the enhanced look, the shade map in
  the classic one). A tree a truck touches leans away from it by the game's rule and springs back (`0x5461e0`), where
  the port felled it.
- **Truck faces as Community Patch 3 draws them** (CP3_EXE_ANALYSIS.md 6): Gouraud faces (0x29) with CP3 art (a
  texture that has its normal map) are shiny in the enhanced look, at CP3's share of the light, the normal map's alpha masking the shine (opaque flat, clear shiny), the Glossy paint too; a material
  that both cuts out and blends (glass) is drawn see-through with CP3's Fresnel, not opaque.
- **Community Patch 3 options:** Commentary from Center (a surround output's centre speaker), the computer trucks' horn
  and yee-haw in the air by the game's rule with CP3's Opponents Horn, Opponents Yee-Haw and Reduce switches, the
  chase-view mirror, the racing line and the drag split screen (the last three off by default).
- **Water:** the depth under the water level is added only on deep water (type 13). **Ground at exactly 0 ft is not
  water** (a player's report, TD's River Run, confirmed in MTM2 with CP3): the game sets it apart and reads its surface
  past the end of its type table, which is 0, Default (`MTM2_PHYSICS.md` 2.3): full grip, no sinking, no water drag,
  with water over it or not. The port read it as deep water. Terminal Velocity, Fury3 and Hellbender levels stay Dirt
  everywhere.

## v0.6.4 (test build)

- **Freestyle tricks fitted to MTM2's physics** (docs/EXTENSIONS.md, "Tricks on MTM2's physics"): a wheelie or nose
  wheelie is timed from 10 degrees, needs 20 at its steepest and 0.75 s (was 20 throughout and 1 s for a wheelie); a
  sky wheelie needs 50 degrees for 0.3 s (was 58 for 0.5 s). A donut is a whole turn one way within 4.5 s (was 1.8
  rad/s at every step, which no truck holds), at most 5 scoring in a set. A flip is named by the way it turned (off a
  ramp lip every front flip was called a back flip). On the same scripted runs wheelies went from 7 to 17, moonwalks
  4 to 17, sky wheelies 29 to 41, nose wheelies 19 to 43.
- **Freestyle Trick physics** (a run setting, on by default; docs/EXTENSIONS.md, "Trick physics"): OpenPhotex's new
  optional handling under MTM2's model, which neither game has. In the air the throttle lifts the nose and the brakes
  drop it, and spins are damped a quarter as hard; on the wheels the yaw is damped half as hard. Back flips off the
  ramps of KF2's Orlando Monster Show land about half the time for a driver who holds the throttle, where none could
  before. Extensions may now change the model's rules (`session-loader.js` `extensionSimRules`).
- **Course map modes** (MONSTER_EXE_ANALYSIS.md 11, "Course map"; `game/course-map-labels.js`): the Map key (Tab)
  cycles off, place numbers, truck names with places (the game's two modes) and driver names with places (the port's);
  the player's own label is dark red (palette colour 1), the others light grey. In a Summit Rumble the numbers mode
  writes nothing and the name modes the name alone. The game's names are the trucks', not the drivers'.
- **Summit Rumble standings:** the player's own row in dark red.
- **Watermark** placed on whole device pixels, its transparency drawn into the canvas, so the game's font stays sharp
  at any pixel ratio (`ui/watermark.js`).
- **Options, Advanced** sorted by game: MTM1, MTM2 (with Community Patch 3's), CPR, EVO, then Cameras and App. "Copy
  the game's videos" moved there, under MTM2, with a new **Commentary truck names**: the text commentary names the
  trucks, as the game does, in place of the drivers.
- **Instant replay:** "Free mouse look" checkbox, off by default (the mouse no longer turns the outside cameras
  unless ticked). The buttons are now "Save" (the whole replay with OpenMTM2's extra detail) and "Save to classic MTM2"
  (the last 2240 records). Sound: the replay now moves the mixer's ear with the camera every frame (the paused race's
  engine droned on under the film, and the replay's own engines stayed silent); every truck is heard from where it is;
  the engine follows the forward speed, free-revs in the air and has no countdown ramp; wheelspin, bridges, splashes,
  wading, hard landings, moving objects, thunder and the checkpoint and lap sounds (found from the film by
  `game/replay-gates.js`) play. Camera clearance applies to replays too.
- **Checkpoint and lap sounds:** a track whose sound script is missing, or names a WAV the install lacks, plays the
  stock `airhorn.wav` and `check2.wav`.
- **Chase cameras in ground-box tunnels** (`game/ground-boxes.js` `createBoxSolid`): the camera is pulled in to stay
  out of ground boxes as out of the ground, so it stays under a tunnel's roof and between its walls.
- **Monster Demo:** a random Circuit or Rally in the default mode, with the player's number of computer opponents,
  another track each time; the camera moves on every 10 s, as the game's.
- **Leave and watch** (was Combat's "Leave the fight and watch"): in every mode with others to watch; outside Combat
  the truck races on under the full autopilot, its result marked and counting for no points or Hall of Fame place.
- **Save race / Load race** (MONSTER_EXE_ANALYSIS.md 16, "Saved games"; `game/saved-race.js`, OpenPhotex
  `mtm/saved-game`): Monster Truck Madness 2's `.mtm` saved game, from the pause menu and Options, Game. To be tested
  against the retail game.
- **Wheels damage online** (EXTENSIONS.md, "Mutator: Wheels damage"): in rooms, by the owner's setting; each machine
  sends its trucks' wheels as the server's new `wheels` race event (OpenMTM2 Server, unreleased).

- **Community Patch 3 survey** ([CP3_EXE_ANALYSIS.md](CP3_EXE_ANALYSIS.md)): our own analysis of CP3's 64-bit
  `monster.exe` 2.0.52, with its hidden and unported features listed (AI driving style keys, the computer trucks'
  horn and yee-haw switches, tournament driver form, mirrors, racing line, demo mode and more), its announcer and its
  AI Speed.
- **AI Speed** (CP3_EXE_ANALYSIS.md 5; `game/ai-speed.js`, OpenPhotex `truck/autopilot` and `truck/drivetrain`):
  70 to 130 %, default 100, on Options, Advanced, Game. It scales the computer trucks' target speed (last, after the
  17 ft/s floor and the speed limit) and their torque, never the player's or a truck another machine drives. A
  tournament takes its own value at its start (the tournament screen's slider) and keeps it for every event and its
  drag weekends; Options then shows it locked. To be tested.
- **CP3 voice commentary** (CP3_EXE_ANALYSIS.md 4; `game/commentary.js` `CP3_PHRASES`, `game/commentary-events.js`),
  Options, Advanced, Game, off by default: CP3's larger shuffle bags (166 lines against retail's 88), its shorter
  pauses (60% of each silence), and its new calls: intros by track and weather, the final lap, road signs, barricades
  and trains, the Summit Rumble's points, and a drag pass talked through from staging to the heat's winner. A phrase
  missing a clip (the drag calls need CP3's own `Sound.POD`) is shown as text and not half said. With it off the
  announcer is retail's. To be tested.
- **Wheels damage** (EXTENSIONS.md, "Mutator: Wheels damage"; `game/extensions/loose-wheels.js`,
  `loose-wheels-session.js`), an addition, Options, Game, off by default: Combat's wheels in every race. The timing
  board's Wheels line shows how much of the weakest wheel is left before one comes off (0% with a wheel off, with the
  seconds to the wait's end or the pit crew's), and the names shown with N carry each truck's. Its hits dent the body
  where they land; the wait puts the wheels back, the pit crew the body too. It needs Crash damage on (Options keeps
  the two together). Fixed in testing: in a race with no mode the lost wheels were not drawn; a repair left the
  physics on the old lost-wheel list, so after the first one the truck drove on stubs with its wheels drawn on and X
  had nothing to fix; the wait ran from the first wheel lost, so a later one came back within a second or two (now
  every wheel lost starts the wait, and the pit crew's hold, again). Hits, bad
  landings and rolls wear the wheels; a worn wheel struck again, or a violent hit, knocks one off, a huge one a whole
  axle. The truck limps on its stub; the wheels come back on after 8 s (5, 12 or never in Options; the computer
  trucks always), or X calls the pit crew: two seconds standing still, then everything back and the dents out. In
  every race type and Race & Rumble; not in Combat, online, or under MTM1 or another game's physics. Combat's hit
  measuring, loose wheels and stubs now live in `loose-wheels-core.js`, shared by both. To be tested.

- **Error dialog** (`shared/error-report.js`, `ui/error-dialog.js`, ARCHITECTURE.md "Errors"): every error the
  game notices is shown in a message box with a plain explanation and a report to copy (track, truck, game, truck
  and camera positions, view, stack). A frame that throws no longer stops the picture; worker errors keep their
  stack; a lost WebGL context and a simulation that stops answering are reported.
- **Fix:** the game froze when the camera went under water while the player's truck was in the water (Voodoo
  Island, Chase Far with the mouse look): the wading loop, not started when heard from under water, was set
  anyway (`audio/truck-audio.js`).

## v0.6.3

- **Cockpit, looking round the cab** (MONSTER_EXE_ANALYSIS.md 11): View Left (Insert), View Right (Delete) and View
  Back (keypad plus, or Backspace) turn the head while held, with the side and rear panels from `COCKPIT.POD` and only
  the panel drawn while the head is turned; View Forward (keypad minus) switches the rear-view mirror, which starts
  off as in the game. The cockpit art is darkened for the weather through `FOG\VGA.LTE`, as the game does it.
- **View keys in the chase views:** View Left and Right swing the camera round the truck at the game's 90 degrees a
  second; View Forward and Back tilt it. Their default keys are now the game's (keypad minus raises the camera, plus
  lowers it). GOLD's Z mode is traced: Z works at any time with GOLD, - and = zoom in the game's 0x1000 steps, and X
  stops and starts the computer trucks.
- **Lamps knocked by damage** (11b): a dent near a lamp turns it up to 20 degrees and moves it up to half a foot.
- **Sound:** rain on the roof (`rainrf8.wav`) in the cockpit under open sky; under water the master level drops to
  0.75, a truck in water is heard at 0.65 of its pitch, and an object's sound by where it starts and is heard (12).
- **Top-crush cars in replays:** the crush is recorded and saved in an OpenMTM2 block the games skip (OpenPhotex
  `writeMtmReplay`, "OpenMTM2 crush"), and played back.
- **The game's saves:** `player.pro` and the Hall of Fame file `MTM2 High Scores` (enciphered; `highscor.mtr` is dead
  code) are traced (16), read and written by OpenPhotex, and imported and exported in Options, Data.
- **Monster Manual:** the Start screen's button opens OpenMTM2's own manual (`app/manual.js`), its topics after the
  game's `MONSTER.HLP`, its key tables from the player's bindings.
- **Facts traced:** the Rumble standings overlay, the demo format (none: `.dmo` is the `.rpl` reader), the replay's
  crush records, the truck's levels of detail.
- **Docs:** this changelog split from the plan.
- **Jukebox** (Options, Sound): the music of the mounted archives as one list, each piece once (the menus' SPLASH,
  each MTM1 and MTM2 track's level music, the rest of a music archive's sounds, every `.MOD`; an OGG or MP3 that
  replaces a WAV is the same piece). The player orders it by dragging or with Up and Down and unticks pieces to leave
  out. Played, it goes on piece after piece through the menus and the races in place of the game's music, and Stop
  gives the music back. Kept in this browser apart from the settings (`game/jukebox.js`, `audio/jukebox.js`,
  `worker/jukebox-list.js`, `ui/jukebox-dialog.js`).
- **CPR helmets:** a CART Precision Racing car's driver wears the helmet its `.CAR` names (`Helmet name`, at
  `Helmet pos`), drawn as part of the body.
- **Setup:** Enhanced graphics (the OpenMTM2 preset) turns the track backdrops on. The "Copy the game's videos"
  switch sits beside its label.
- **Race chat** (`ui/race-chat.js`, `game/chat.js`): the feed over a network race fades line by line, names in their
  team's or truck's colour, team and private lines tagged, repeats counted ("x3") and one sender held to three lines in
  a row. The box (Chat, Enter; Team chat, K) shows the game's 20-line history, scrolled with Page Up and Page Down;
  Tab picks All, Team or Reply; /w, /r, /t, /a, /mute, /unmute and /help. A gamepad's View button, held, opens a wheel
  of quick messages aimed with the right stick. Team lines go to an extension mode's teammates through the room
  server's new team chat (OpenMTM2 Server, `chat` with `team`, offered when `hello` lists `teamChat`). Options,
  Multiplayer: chat in races (everyone, team and private only, off; the game's `networkChatFlag`, which nothing read
  before), the feed's lines and fade time, the lobby's latency column and the muted players; the lobby's player list
  mutes a player. A player leaving is told once, in the chat and in the race's caption, whether the race or the
  session tells of it first.
- **Network races:** the console keeps only the commands that act at once (`ui/net-console.js`): one that restarts
  the race (overlap, backdrop, physics, truck, addbot...) left this machine alone in a new race with its old truck
  driving on for the others, and one that changes the race (laps, finish, weather, map) made it differ. It adds
  `players`, `mute`, `unmute`, `kick` (the host only) and `say`. A Combat player knocked out and watching goes on to
  the results with the others, who were left waiting on "Synchronizing scores". The lobby's Latency column gives the
  round trip in ms, and a network race shows each player's latency in its corner (Options, Multiplayer, Latency
  display). The host cannot start while a player lacks the track (also refused by the room server), nor while a
  player's truck is not installed on the host's machine unless Options, Multiplayer, "Allow missing trucks" is on.
  The lobby's CB Radio is gone (the classic art's button is covered).
- **BlimpCam:** the mouse no longer turns it, as the RaceCam; the wheel still zooms.


## Context

OpenMTM2 is an online, open reimplementation of Monster Truck Madness 2 (retail 2.00.42). It reads the user's own install and is built on OpenPhotex, Three.js, OPFS and Web Workers, like JSTrackViewer.

Two reverse-engineering passes produced `docs/MONSTER_EXE_ANALYSIS.md` (game structure, rules, files) and `docs/MTM2_PHYSICS.md` (a code-derived simulation spec). The physics is implemented **from those docs**. It is not fitted to replays, and JSTrackViewer's `vehicle-sim.js` is not a source of truth.

**Decisions taken**
- **UI:** HTML screens mirroring MTM2's flow, plus an optional classic skin using the UI.POD BMPs. The in-race HUD, finder and cockpit are drawn by the engine, faithfully.
- **Look:** classic by default; an enhanced setting reuses JSTrackViewer's shadows and sun flare.
- **Physics:** a new pure-TypeScript OpenPhotex module, `src/sim/mtm2/`, vendored into OpenMTM2.
- **Render prep** (track and truck loading, terrain mesh, BIN models, palettes): copy the MTM-only pieces from JSTrackViewer into OpenMTM2 now; promote them into OpenPhotex later.
- **Out of scope:** moving JSTrackViewer's Test Drive onto the new sim (a later plan). Community Patch 3 support comes later.
- **First playable:** one Circuit race against CPU trucks, with countdown, laps, checkpoints and a results screen.

**Clean-room rule:** the git-ignored `re/` folder is read only to put facts into `docs/`. Code is written from `docs/`, and no decompiled code is ever copied or published.

**What the design pass found**
1. Stock SIT files store only the odd-numbered *straight* course segments (`ctype,cspeed_type = 1,0`). The engine builds the arcs (even segments, `ctype 2`) and the bank angle at load time. This must be traced in `re/` first; the autopilot depends on it.
2. OpenPhotex's course parser keeps only `start`, `end`, `speedLimit` and `trackWidth`, converted to editor space. The sim needs raw feet and the other fields.
3. JSTrackViewer's physics space is scene-flipped. The sim works in game feet (x right, y up, z forward), and exactly one render module converts.
4. The 19 PODs total about 131 MB. `POD.INI` names are lowercase while the files are uppercase, so every lookup must ignore case.

---

## Architecture

### OpenMTM2 layout

The app is a static site: no bundler, three@0.169.0 from jsDelivr through an import map, served locally with `python3 -m http.server 8080`, published with GitHub Pages and `.nojekyll`, Apache-2.0.

| Folder | Contents |
|---|---|
| `src/app/` | `main.js` (boot: route to Install or Start), `router.js` (screen stack), `settings.js` (localStorage), `profile-store.js` (OPFS JSON) |
| `src/install/` | `picker.js` (`<input webkitdirectory>` in every browser: Chromium's `showDirectoryPicker` hides `POD.INI`), `pod-ini.js`, `install-manifest.js` |
| `src/ui/screens/` | install, start, race-select, garage, loading, results, options, plus dev screens `dev-track` and `dev-drive` |
| `src/ui/` | `components/`, `classic-skin.js` (later) |
| `src/game/` | `race-setup.js`, `race-controller.js`, `sim-host.js` (worker) and `sim-host-inline.js` (same interface in-process, for tests and debugging), `interpolate.js`, `input/{keyboard,gamepad,bindings,input-sampler}.js`, `results.js` |
| `src/render/` | `renderer.js`, `world-frame.js` (**the only feet-to-scene conversion**), `terrain.js` (+ shader), `models.js`, `ground-boxes.js`, `sky.js`, `water.js`, `backdrop.js`, `lighting.js`, `look.js`, `truck-object.js`, `truck-lights.js`, `objects.js`, `cameras.js`, `hud.js`, `finder.js`, `fx/` |
| `src/worker/` | `asset-worker.js`, `sim-worker.js`, `opfs.js`, `pod-index.js`, `vfs.js` (POD.INI mount order, first match, case-insensitive, then loose files), `catalog.js`, `copy-install.js`, `track-render-build.js`, `terrain-builder.js` (**checkerboard split for MTM2**), `bin-decoder.js`, `texture-decoder.js`, `palette-resolver.js`, `image-decoder.js`, `keyframes.js`, `gbox-loader.js`, `checkpoint-list.js`, `truck/*`, `sim-world-build.js` (pure: parsed files to sim world input; runs in Node) |
| `src/shared/` | `worker-client.js`, `protocol.js`, `paths.js` |
| `src/vendor/openphotex/` | output of `npm run vendor` |
| `tests/` | `*.test.mjs` run with `node --test tests/`; `helpers/stock.mjs` skips tests when `~/games/mtm2` is absent |
| `docs/` | add `ARCHITECTURE.md`, `COORDINATES.md`, `PROTOCOL.md`, `INSTALL.md`; `AGENTS.md`/`CLAUDE.md` state the clean-room rules |

**Boundaries:**
- `src/worker/**` and `src/game/**` (except `input/`) never import three.js or the DOM, so Node tests can run them.
- Only `src/render/**` imports three.
- The vendored OpenPhotex is imported by relative path, because workers ignore import maps.

### Reused from JSTrackViewer (copy and adapt; JSTrackViewer stays untouched)

| Source | Becomes |
|---|---|
| `src/worker-client.js`, `src/shared/opfs.js`, `src/worker/pod-format.js` | infrastructure in `src/shared/` and `src/worker/` |
| MTM branch of `track-worker.js` `loadTrackAsync`, with `collectTransfers` | `track-render-build.js` |
| `sit-parser.js`, `terrain-builder.js`, `bin-decoder.js`, `texture-decoder.js`, `palette-resolver.js`, `image-decoder.js`, `keyframes.js`, `gbox-loader.js`, `checkpoint-list.js`, `worker/truck/*` | the matching `src/worker/` files |
| `scene.js` methods `_buildTerrain`, `_installTerrainShader`, `_buildBinModel`, `_createModelMaterial`, `_buildGroundBoxes`, `_buildSky`, `_buildBackdropModel`, `_buildWater`, `_applyLighting`, and the `traxx*Matrix` helpers | lifted into the small `src/render/` modules |
| `sun-flare.js` (+ `resources/flare`), `sun-shadows.js` | `src/render/fx/` |
| `drive/truck-object.js`, `drive/truck-lights.js`, `drive/drive-cameras.js`, `drive/drive-input.js` | `src/render/` and `src/game/input/` |
| `drive/world-frame.js` | the basis for `render/world-frame.js`, rewritten for game-frame feet |

### OpenPhotex additions

**New module `src/sim/mtm2/`.** It follows the AGENTS.md rules: portable (no DOM or worker globals), plain structured-cloneable data, test first, documented in `docs/SIM_MTM2.md`.

| File | Contents |
|---|---|
| `constants.ts` | every number, with its spec section reference, including `REFERENCE_DT` |
| `math.ts` | `M = Ry Rx Rz`, body/world transforms, Euler extraction, angle wraps; `Float64Array` scratch, no allocation in the step |
| `time.ts` | 16.16 fixed point to seconds and back |
| `world/terrain.ts` | checkerboard triangles, per-triangle normals, wrap at 8192 ft, snow freeze |
| `world/surface.ts`, `world/water.ts`, `world/ground-boxes.ts`, `world/ramps.ts` | surfaces, water depth and submerged area, temporary ground boxes, ramp heights and side walls |
| `world/objects.ts` | runtime objects from SIT boxes |
| `world/course.ts` | arc reconstruction (from the trace) and segment queries |
| `world/checkpoints.ts` | sphere pretest, oriented box, direction test |
| `truck/params.ts` | wheelbase clamp, springs from sag, transfer × difficulty, grip and torque gains |
| `truck/state.ts`, `truck/controls.ts`, `truck/drivetrain.ts`, `truck/tires.ts`, `truck/aero.ts` | state, input ramps and steering shaping, engine and gears, tire forces, drag and damping |
| `truck/contacts.ts` | ≤4 contacts, support split for 1/2/3/4 points, recovery, friction |
| `truck/forces.ts`, `truck/integrate.ts`, `truck/poststep.ts` | force/moment sums, integration, push-out and solid axles |
| `truck/recovery.ts`, `truck/damage.ts` | flip reset and helicopter, crash damage zones |
| `collide/{broadphase,sat,truck-box,truck-truck,ramp,topcrush,box-box,rigid-body}.ts` | object collisions |
| `ai/autopilot.ts`, `ai/traffic.ts` | CPU steering, target speed, passing and following |
| `race/rules.ts`, `race/summit.ts` | countdown, splits, laps, missed checkpoint, placings, fast-finish; Summit scoring |
| `session.ts` | `createMtm2Session(world, config)`, `stepMtm2Session(s, inputs, dt) → events`, `fastSimulateRemaining` |
| `snapshot.ts` | layout constants, `writeMtm2Snapshot` |

**New and extended readers**, each with a synthetic fixture test, a `stock.test.ts` check and a docs entry:
- **Course fields** in `src/mtm/sit.ts`: `ctype`, `cspeedType`, `cdecPoint`, `cspeed`, `lastEntry`, raw-feet `startFt`/`endFt`, and course direction. Additive only; the existing `start`/`end` stay for JSTrackViewer.
- **New readers:** `.KLP`, `SOUNDnnn.TXT`, `SUN.TXT`, `.LOC`, `powerbig` cockpit layout.
- **WAV ADPCM fallback**, only if stock WAVs need it.

After every core change: `npm test`, `npm run build`, vendor into OpenMTM2 and JSTrackViewer, and run JSTrackViewer's `node --test tests/`.

### Threads and timing
- **Main thread:** UI, three.js rendering, input, audio.
- **Asset worker:** VFS, catalog, install copy, render prep, sim world build.
- **Sim worker:** owns the session and steps a **fixed 1/60 s**.

How a frame works:
1. Each `requestAnimationFrame` posts `tick {tMs, seq, input}`.
2. The worker steps until it catches up, with at most 0.25 s of catch-up.
3. It returns a snapshot of the previous and current states, in pooled transferable buffers.
4. The main thread interpolates: positions blended, orientations converted to quaternions and slerped.

**Why a worker:** it is immune to render jank, the end-of-race fast simulation never blocks the UI, the worker runs the same code as the Node tests, and multiplayer can attach later.

**Step-length policy.** A few laws are written per step in the original and need care at 1/60 s:

| Law | Handling |
|---|---|
| AI steering `22·dt` term | evaluated at `REFERENCE_DT` = 1/30 (hypothesis, one documented constant) |
| Roof crush, bottoming damper (fractions per step) | converted as `1 − (1 − f)^(dt / REFERENCE_DT)` |
| `v/dt` "stop in one step" laws | left exact |

A debug "classic timing" option (variable step per frame, split above 0.1 s) is kept for comparison.

**Determinism:** fixed step, ordered iteration, seeded random numbers kept in the session, no `Date` or `Math.random` inside the sim. No SharedArrayBuffer, because GitHub Pages cannot send the COOP/COEP headers. The asset worker and the sim worker talk through a `MessageChannel`.

---

## Milestones

### M0: Scaffold (OpenMTM2)
**Status: done.**

- `index.html` with the import map, styles, router, `.nojekyll`, AGENTS.md (clean-room rules), stock-test helper, `docs/ARCHITECTURE.md`.
- Copy the infrastructure files; first OpenPhotex vendor.
- **Accept:** the local server shows a Start placeholder and `node --test tests/` passes.

### M1: Install and content (OpenMTM2)
**Status: done.**

- Folder picker; the folder must hold `POD.INI` (or `SYSTEM\POD.INI`) and the archives it lists. `MONSTER.EXE` is neither checked nor copied, so retail 2.0.41 and 2.00.42 installs both work.
- `POD.INI` parse; copy `POD.INI` and the PODs into OPFS **from the asset worker** (Safari's OPFS writes only work there), with progress, `navigator.storage.persist()` and a quota check.
- `vfs.js` with mount order, first match and case-insensitive names; cached POD indexes.
- `catalog.js` with CHUCK/WAR/GRAVEY behind flags.
- **Accept:**
  - Picking `~/games/mtm2` works in Chrome, Edge and Firefox (webkitdirectory).
  - A reload skips the install step.
  - The catalog shows 13 visible tracks and the stock trucks.
  - Node tests cover `pod-ini`, `inspect-source` and VFS first match (synthetic PODs built with OpenPhotex `writePod1`).

### M2: Sim foundations and readers (OpenPhotex)
**Status: done.** Checkpoint detection itself waits for M5's shared truck-against-box test. New readers: `.KLP`, `SOUNDnnn.TXT`, `SUN.TXT`, `.LOC`, `POWERBIG` (OpenPhotex `docs/MTM2_FILES.md`).

- **First:** trace in `re/` the SIT course loader, the arc and bank construction, and the `cspeed_type` remap. Write the facts into `MTM2_PHYSICS.md` §12 before any code.
- Extend the course reader; add the new readers.
- Implement `constants`, `math`, `time`, `world/terrain`, `world/surface`, `world/water`, `truck/params`, `truck/state`, `truck/controls`, `truck/drivetrain`, `world/course`, `world/checkpoints`.
- **Accept:** hand-computed formula tests pass; the terrain orientation (rows along z or along x) is settled by a stock test using SIT object rest heights; the portability test is green.

### M3: Track and truck rendering (OpenMTM2)
**Status: done** (developer track view; ramps without models wait for M5's ramp geometry).

- Copy and adapt the render-prep pieces and the `scene.js` methods listed above.
- `world-frame.js`: scene position = (2x, 1.5y, 16384 − 2z), rotation `S·M·S` with S = diag(1, 1, −1), models keep the 0.75 vertical stretch.
- `dev-track` screen.
- **Accept:**
  - All 15 SITs render, and the trucks match JSTruckViewer.
  - A Node test shows the terrain mesh triangle height equals the OpenPhotex sampler at 10k random points per track (< 1e-4 ft).

### M4: One truck driving, in the worker (OpenPhotex + OpenMTM2)
**Status: done.** The truck dynamics in OpenPhotex (`stepTruck`, `postStepTruck`, hull contacts, water drag, the stuck timer, reset and helicopter), the simulation worker with interpolation, keyboard and gamepad input (the game's analog joystick mode), the animated truck and the chase cameras (`dev-drive`). The reset and helicopter target the truck's course segment once M6 tracks it; until then they keep the heading and set the truck down in place. The helicopter model is drawn with the other effects (M12).

- OpenPhotex: tires, aero, contacts, forces, integrate, poststep, player reset, `session`, `snapshot`.
- OpenMTM2: sim worker and host, interpolation, keyboard and gamepad, truck object, Chase Near and Chase Far cameras, `dev-drive` screen.
- **Accept:** the invariant tests pass; on TPARK you can drive, jump, flip and reset, and the axles articulate; motion is smooth with interpolation; one truck costs < 2 ms per step.

### M5: Objects and collisions (OpenPhotex)
**Status: done** (every acceptance check passes). Ground boxes and level boxes are collision objects (physics 14.14, 14.15); immovable boxes are ground for hull points, wheels and tire contacts; pushable boxes move as rigid bodies with the inelastic force law and the box-corner-against-wheel test (14.16, 14.17), drawn where they end up; moving objects (type 10, such as TPARK's train) run on their `bvel` (14.18); ramp tops are ground (14.19; the stock game has ramps only on SNAKE and WAR, none with a model, and JUNK's bridges are ordinary boxes); truck against truck, hull points against hull boxes (14.20); box against box (14.21).

**Pending** (traced in part, written up as open in the physics doc):
- Ramp side walls (`0x4b2580`: the wheel test `0x4aa110` is read, its response `0x4b3540` and the edge test `0x4b17c0` are not). The edge test uses the edge-against-hull-box system (`0x494fb0`, `0x49b190` and its helpers) that top-crush cars use too, so both come together.
- Top-crush cars (section 7.6), on that same edge system; after M7 as planned.

- Broadphase, separating-axis tests, truck against box (immovable = ground, pushable = inelastic, wheel sweep), ground boxes, ramps, truck against truck, moving objects (type 10), free boxes.
- Top-crush and box-against-box may first act as immovable ground and get completed after M7.
- Confirm which SIT box types and flags are solid.
- **Accept:**
  - No tunnelling at 150 ft/s.
  - A truck parks on a box top at static sag.
  - Momentum is conserved when pushing a box.
  - A head-on hit between equal trucks ends with equal speeds.
  - Bridges and ground boxes carry the wheels on JUNK and TPARK.

### M6: Autopilot, recovery, race rules (OpenPhotex)
**Status: done.** The autopilot (physics 14.22, 14.23: following, steering, target speed, speed control, segment advance, rubber-banding) with the frame-time hypothesis (`AUTOPILOT_FRAME_DT`), traffic (14.25: pass targets, sides, passing, following speed, pulling alongside) with the time to the segment's end it ranks trucks by (14.24), course-aware recovery for CPU trucks, and the race rules (14.24: countdown, checkpoints with gate and detector, splits, laps, missed-checkpoint recovery, the finish, the race order). The session (`sim-worker.js`) runs any number of trucks with a race; headless 8-truck races finish on every stock Circuit track.

**Moved on:** the per-track default lap count and `fastSimulateRemaining` (0.25 s ticks, sub-steps of at most 0.1 s) are part of M7's race flow; Summit Rumble scoring (MONSTER_EXE_ANALYSIS.md 6.3), Rally specifics, the reversed course and GOLD mode come with those modes; the missed-checkpoint announcer with the sounds (M11).

### M7: First playable (OpenMTM2)
**Status: in progress.** Done: Start, Race select (all track types, the track's default laps or minutes, the chosen CPU trucks and weather), Garage, the game's choice of CPU trucks and its shuffled start grid, the loading screen (`ART\DATA480.RAW`), the race (every truck drawn, the 3 s countdown in Park with the start gantry's lamps, the compact game HUD, chase speedometer, tachometer and gear display, missed-checkpoint and final-lap messages, pause, the camera key), "Determining times for remaining trucks" and the Winner's Circle table, plus the game's Full Autopilot as a setting. The two black Winner's Circle panels are reserved for the future first- and second-place truck previews. A 1-lap Farm Road 29 race runs start to results in headless Chromium with no console errors. Left: the acceptance runs in Chrome, Firefox and Safari and the frame-rate check.

- **Flow:** Start → Race select (Circuit tracks, laps, difficulty) → Garage (truck pick) → Loading screen (`DATA%d.RAW`) → race → "Determining times…" → Results.
- **The race:** 3 s countdown with start lights; HUD with Place n/8, Lap n/n, time and best lap; pause; helicopter key.
- **CPU trucks:** names Mark, Greg, Rich, Brett, Gaither, Chuck, Terry, Joe; `defaultOpponents` random catalogue trucks (MONSTER_EXE_ANALYSIS.md 9).
- **From M6:** the track's default lap count; `fastSimulateRemaining` for the trucks still racing when the player finishes.
- **Accept:**
  - Farm Road 29, 3 laps, Intermediate, against 7 CPU trucks (7 opponents chosen), played start to finish in Chrome, Firefox and Safari.
  - Missing a checkpoint does not count the lap; flipped CPUs recover; the results order agrees with the sim.
  - No console errors and 60 fps on a mid-range laptop.

### M8: Rally and Summit Rumble (OpenMTM2)
**Status: in progress.** Done: Start offers Circuit Race, Rally Race and Summit Rumble; race select lists the mode's tracks (a Rumble's laps are minutes, default 5); Rally runs through the Circuit race code with one lap (every stock Rally track ends with CPU trucks only, headless); Summit scoring and the round timer (exe analysis 6.3, OpenPhotex `race/summit.ts`), the Rumble HUD (time, score, place) and a score table in Results. Left: a manual playthrough in the browser, and Rally specifics found on play. The reversed course and GOLD mode are debug cheats (exe analysis 15), not part of Rally or Rumble; they move to M9 with the options.

### Single-player completeness (before Multiplayer and CP3)

Each item is read from the executable into `docs/MONSTER_EXE_ANALYSIS.md` first, then built, with tests.

| # | Item | Status |
|---|---|---|
| 1 | Truck suspension parts as the game draws them: shocks (`SHOCK.RAW`), axle bars (`AXLEBAR.RAW`), the driveshaft, from the TRK's `shockTextureName`, `barTextureName`, `axlebarOffset`, `driveshaftPos` | done (exe analysis 10b) |
| 2 | The complete cockpit cabin: the cab model, its interior and the brake-light cab texture (`brlttcab.raw`), the side and rear panels and the view keys that turn the head | to do |
| 3 | Truck lights: the game's own lamp drawing never worked in play (the lamp code exists in the exe but nothing visible came of it), so this is **not original behaviour**; see the Additions section | moved to Additions |
| 4 | The recovery helicopter and pterodactyl models (`heli.bin`, `teryl.bin`), drawn for the CPU trucks' flight and for the player's | done (exe analysis 8.2b) |
| 5 | The blimp (`GOODY.BIN`): its flight along the course and its hum (`blimp2.wav`); the blimp commentary lines wait for the announcer | done (exe analysis 11) |
| 6 | A proper **BlimpCam** (0x52c280) | done |
| 7 | A proper **RaceCam** (0x52ba90) | done |
| 8 | The View keys that turn and zoom the chase camera, and the cockpit's side and rear views | in progress: Camera up and down (held, + and -) tilt the chase camera at twice the panel's rate, either way, and down to 45 degrees under the level where the ground lets it (game/cameras.js `CAMERA_TILT_RATE`, `CAMERA_PITCH_MIN`). The port's mouse on every external view, in races and replays (game/camera-look.js): moving it looks round, back to the view's own after 2 s still, and the wheel zooms each view, which stays; Backspace held looks back, the cockpit's too. Options, Advanced, Cameras: Free look (off: the mouse leaves the view alone, the wheel still zooms), Reverse free look and Hold free look (no easing back). A race starts in Chase Far. A replay's B (or Free camera) flies the camera free, as a spectator. The game's heading keys, zoom keys and the cockpit's side views are to do |
| 9 | The dust puffs the game spawns behind wheels on soft ground (`0x4de010`); the splash is done (M12); the sparks and tire tracks are Additions | done (exe analysis, Dust) |

Then the sound system fixes, and one UI for every MTM2 version (retail 2.00.42, Community Patch 1 and 2, then CP3).

### Additions (not in the original game)

Things the port adds on purpose. They are marked here so the original game's specification stays clear.

- **Truck lamps** (done): the TRK's lamps drawn with their lens glow and soft headlight beams, a lamp switch that starts on at Dusk, Night and Pitch Black, and the Headlights key (L). The exe has the lamp code (`docs/MONSTER_EXE_ANALYSIS.md` 11b) but it never showed in play.
- **Scrape sparks and tire tracks** (done): sparks where a hull point scrapes or hits, with dust on a hard hit, and treads on soft ground; Options switches Dust, Tire tracks and Sparks.
- **Names over the trucks** (done): the Names key (N) goes round off, the trucks' names, the drivers' names, on the course map and in labels above each truck in the world (the game has the driver names on the map only).
- **Cockpit G key** (done): in the cockpit view G goes round the cockpit, no cockpit with the gauges, no cockpit and no gauges.
- **Draw distance and track backdrops** (done): Options has a Draw distance slider (counted in terrain cells, see Options and menus below; it sets the camera's far plane, caps the fog and shrinks the sky dome to fit) and a Track backdrops switch, off by default.
- **POD.INI order and reload** (done): the track and truck lists keep the mount order (POD.INI's, then each archive's own), not the names'; lookups already took the first mounted file. Options, Data has Reload POD.INI: the folder is picked again (a browser keeps no handle on it), archives the file no longer lists are removed, new or changed ones copied, the rest kept.
- **Ground boxes as the game has them** (2026-10-16): the port's smoothing (open sides between boxes, a 4 ft climb onto any top, the top taken whenever no side qualified) is gone. It lifted a truck that met a tunnel wall on ISLAND onto the deck above it, and carried trucks up SUMMIT1's 8 ft summit step. Every face is solid and the face a point meets is the one its ray from last step crosses (`0x4a52b0`, `0x4a7fc0`, MTM2_PHYSICS.md 14.14): a wheel lands on a top only when its hub was above it, and a hull point only when the truck's raised reference point was, so a step under the hub is climbed and a taller one is a wall. On a floor of boxes a wheel near an edge can still be resolved against a side, as in the game.
- **Computer trucks and the helicopter** (done, not the game's; `game/racer-recovery.js`): every computer racer on a circuit gets itself out when stuck (a shove, backing out, going round) and drives back through a missed checkpoint by reversing or turning round, whichever is quicker, the helicopter only when that is quicker still, after four tries or 15 s with no headway, or when it lies over 3 s.
- **Computer trucks cut off from their course** (done, not the game's; `game/course-route.js`): a computer racer more than the game's 160 ft from its segment that finds an unmovable obstacle in its way (a ground rise steeper than 45 degrees, a ground box standing up as a wall, a level box that never moves; a moving object is not one) takes the nearest straight of another of the SIT's courses within 160 ft and follows it with the game's autopilot until it is within a straight's track width of its own course; with no course in reach, the helicopter once it is within 25 ft of the obstacle under 15 ft/s. Castle Nugget's grid stands in its castle's yard: its course 2 runs down the castle's ramp and canyon to the track, and the trucks racing course 1 take it there.
- **Computer trucks keeping control** (done, not the game's; `game/cpu-control.js`): after the course autopilot, every computer truck on a circuit damps its weave (steering against its yaw rate, 0.08 per rad/s at 100 ft/s), catches a slide (travel more than 0.18 rad off its nose at 25 ft/s or more, three or more wheels down: the wheel toward the travel, 1.3 per radian, fully at 0.5 rad, the throttle eased by up to half, never braked sideways), and backs round when it has spun to face more than 2.1 rad off the course under 25 ft/s. Measured on the twelve stock circuits, eight computer trucks for 4 minutes: on Professional the field covered 12 to 16 percent more laps with about half the spins and slides, on Intermediate 4 percent more, on Rookie the same (the autopilot's course speeds there rarely slide a truck). A grip limit (the wheel taken back past 30 ft/s² of side acceleration) and braking a truck sideways were tried and measured worse.
- **Computer trucks at the limit** (2026-11-09, not the game's; `game/cpu-control.js`, `game/cpu-pace.js`, `game/racer-recovery.js`): measured headless (8 computer trucks, Professional, a fixed window) the OMTM2 drivers lost most of their time to three things: corners driven at the SIT's speed when the tires give less (on Professional's course 2 every truck settled into a 20 degree slip at the same arcs each lap), the slide catch counter-steering that drift and sending the truck 50 ft wide of the gate (on Valparaíso Racing 2026 every truck missed checkpoint 4 on every lap, where the game's own drivers never miss), and the drive back to a missed gate taking 16 to 30 s against the helicopter's 15 (31 percent of all truck time on that track in recovery). Three rules: in a corner a slide toward the outside is a drift while the yaw rate is under 1.8 times speed over the arc's radius, so only the throttle eases and the autopilot's wheel stands; each truck keeps a pace factor per course segment (a slide, spin or missed gate there lowers it by 8 percent, a spin or miss also the segment before, floor 0.7, a clean pass gives 2 percent back) that scales the autopilot's target speed on the arc and in the braking toward it, never the engine, and learns only while the truck drives the course with its wheels down (not while it backs out of a jam, turns round or is thrown about in the air, which on Torture Pit's jumps taught the trucks to crawl); the helicopter counts 6 s in the way-back plan and a gate once given up to it is not planned for again. Laps in the window: Valparaíso Racing 2026 Professional 18 to 31 (41 spins to 4, 21 missed gates to 3, best lap 68.7 to 59.5 s), Crazy 98 16 to 31, Farm Road 29 15 to 17, Junkyard 14 to 16, Aztec Valley 13 to 16; Snake Island Professional 14 spins to 5 and 179 s in recovery to 86 over 300 s; Intermediate unchanged within a lap; Rock Quarry 24 to 20 lost laps (run to run the field varies by about 2 laps, so judge a change over several tracks with `tools/cpu-laps.mjs`). Tried and measured worse: a flat 10 percent corner margin (slows every corner), braking on an arc for the slower arc after a short straight (the autopilot's assumed deceleration is far too optimistic for it to bite), and the Sonic braking constant lowered (no gain once the pace is learnt). AI Speed at 130 percent collapses the field (3 laps on Farm Road 29): the course speeds are already at the limit.
- **Rumble computer trucks** (done, not the game's; `game/rumble-ai.js`): they recover as the player does, set back on their wheels where they lie and never fetched by the helicopter (which a player cannot call in a Rumble). Their flow field treats a ground box's edge as a face (a step over 3 ft, a wheel's hub, is not climbed onto it), never takes a truck against a wall to be on top of it, keeps 45 ft/s up a ramp, drives the last feet into the zone at 25 ft/s while its floor is still above, and on a big zone (four or more) makes for the nearest flat holding spot at least 20 ft inside its sides, reachable and riding 4 ft over its floor, by the field's own way there. A truck backing into something gives backing up for 3 s. Measured on SUMMIT1 to 3, eight trucks for 3 minutes at each difficulty and three grids: no helicopter at all (174 calls before in one set of nine races), and the time in the zone the same on SUMMIT1 and SUMMIT2 and a third more on SUMMIT3 (the hypercube's steep ramps up to its 152 ft ridge).
- **Drag computer trucks** (done, not the game's; `game/drag-race.js` `dragPedals`): from the launch to the finish beam a computer truck keeps the throttle down on the straight (the autopilot's wheel within 0.08 of centre, sliding no more than 0.12 rad), eased to half with its nose up past 0.35 rad; through a bend the autopilot's speed control stands. Measured on MTM1's five strips: DRAG4 and DRAG5 2 to 2.5 s quicker (about 14 s to 11.5 on Rookie, 12.3 to 10.6 on Professional) with no disqualification (two before), DRAG 0.2 s quicker, DRAG2 and DRAG3 (short and straight) the same.
- **Colour key** (done): a cutout texel is cut when its palette colour is black at five bits a channel (below 8 in red, green and blue), as the game's 16-bit textures hold it: AZTEC.POD's fences key on (7, 7, 7).
- **Weather picture** (done): Foggy, Dense Fog, Snow and Pitch Black draw no sky, only the fog colour; Rain's fog is drawn at 0.6 of the code's colour; Pitch Black has almost no ambient light, so the headlights light the ground; in Snow the ice over water starts half formed and is full in 50 s.
- **Pause menu** (done): Resume, Restart race, Instant replay (up to the last hour, played over the paused race, Back returns to it; the recorder keeps an hour of packed frames instead of the game's 2240-record ring, and the replay screen's "Save for MTM2" cuts a file to that ring), Options (the dialog; the sound sliders apply at once) and End race.
- **MTM1 tracks** (done, to be tested): a track read as MTM1 (OpenPhotex `detectSitOrigin`, JSTrackViewer's rule) says so in the Races list, draws its ground tiles without MTM2's two-pixel overlap, and gets its own flat sky (the level's sky art recoloured by its sky palette, a ceiling over the camera fading into the horizon colour, as JSTrackViewer's Classic sky). Options, Advanced switches both: MTM1 sky, MTM1 terrain overlap.
- **Races screen filter and after the race** (done, to be tested): a filter box above the track list; Winner's Circle's Continue goes to the Races screen; only computer trucks honk or whoop by themselves.
- **Small fixes** (done): an add-on track's preview is `UI\<stem>S.BMP` (then `UI\<stem>.BMP`); the Helicopter key works while the truck lies on its roof; a one-shot sound whose sample was still loading is dropped instead of playing late, and the common ones are loaded at the start; the Garage's transfer gear slider runs the other way.
- **Options and menus** (done): Options, Game has Sonic trucks (moved from Driver Check-in) and, at the bottom, Hall of Fame, Instant Replay (opens a `.rpl`) and Start screen; the draw distance is counted in terrain cells (32 ft each, 32 to 640, 128 the standard and the default); the start screen's title reads "OpenMTM2".
- **Options dialog** (done): the controls edit a draft; Apply uses it at once without storing it, Save uses and stores it, Close (and Escape, or a click outside) asks whether to save or discard when something changed. Game has the default number of computer opponents (0 to 7; choosing one drops the list picked on the Races screen, whose dialog has Remove all). The draw distance runs from 16 to 256 cells, 128 the default.
- **Loading report** (done): a track that cannot be loaded shows what failed, and Close goes back to the Races screen; files a track names that no archive has (models, model textures, ground textures) are listed with Race anyway beside Close. A SIT's level is the one it names (MTM1's HILLCLIM.SIT runs on ARTIC.LVL), not the one sharing its stem.
- **Replay list and impact sounds** (done): the replay's truck list names driver and truck; a hull impact must clear the recent peak (fading over 2 s), so the scraping after a crash does not repeat the SUSPEN knocks.
- **Monster Demo** (done): the start screen's button runs Farm Road 29 with eight computer trucks (the player's truck drives itself), the RaceCam moving to the next truck every 8 s, under the caption "Demo mode. Press any key to begin"; any key or click goes back to the start screen, and the demo starts again when its race ends.
- **Race teardown** (done): every cleanup of the race screen runs even when one fails, and what is set up after the screen was left is released at once (a skipped cleanup left the track's music and the simulation running under the menus). The draw distance follows the Options while racing. No sparks under water.
- **Water drops** (done): drops thrown up and out where a wheel runs through water, more and higher with speed, and a burst on entering it; Options switches Water splashes. Wheel dust is drawn 2.2 times the game's size and a collision's dark grey smoke 3.2 times.
- **Modern menus on the classic layout** (done): the modern skin lays every screen out as the classic one does on a plain 640 x 480 stage: the title, the labels the art would carry, the same panels, and the bottom bar drawn as real buttons (the current screen marked), plus a Back button on every screen but Start.
- **Version-aware menus** (done): the picked folder's `MONSTER.EXE` version is read (its FileVersion resource) and kept in the install manifest; only 2.00.41 and 2.00.42 get the classic menu art, any other build (CP3 among them) the modern menus. An install made before this was recorded is taken as retail.
- **Watermark** (done): "OpenMTM2 v0.6.3" in the game's font in the corner of every screen (`src/app/version.js`).
- **Camera shortcuts** (done): 1 to 9 and 0 pick the ten views (1 cockpit, 2 Chase Near, 3 Chase Far, ...); a key with Ctrl, Alt or Cmd held does no single key's action (Ctrl + Y is no YeeHaw).
- **Helicopter rotors** (done): the model has none; a spinning main and tail rotor are added.
- **Instant helicopter** (done): the Helicopter key works at any time and at once; see the helicopter section of the exe analysis for how the original behaved.
- **Freestyle** (done, to be tested; an extension, not the game's): one truck alone on any track for 1 to 10 minutes, judged out of 10 after Monster Jam's freestyle: time used, speed and momentum, aggression, air, tricks (wheelies, slap and sky wheelies, nose wheelies, moonwalks, donuts, flips, barrel rolls), saves and spectacular moments, less reversing without purpose and crashes (`EXTENSIONS.md`, "Shipped extension: Freestyle"). Live score and calls on the HUD, the breakdown in the Winner's Circle. Solo modes (`maxEntrants: 1`) take no opponents, no spectator mode and no online room. `game/extensions/freestyle.js`, `freestyle-session.js`.
- **About screen** (done, to be tested): Options, About opens OpenMTM2's About on the game's About layout (`UI\ABOUT.BMP`, MONSTER_EXE_ANALYSIS.md 1): OpenMTM2's version and the installed game's build, the game's `LEGAL.TXT` credit lines without its product and version lines, and the credits box rolling OpenMTM2's credits (`app/credits.js`) and then the game's `CREDLIST.BMP` at the game's 24 px a second; the screen leaves when the roll is over. `ui/screens/about.js`, `game/about.js`.
- **Sound replacements** (done, to be tested): `SOUND\<stem>.OGG`, then `.MP3`, then the game's `.WAV`, by stem in any mounted POD, like HD art (`worker/sound-file.js`; format and source rate from OpenPhotex `audio/probe`). KLP loop points are scaled from the file's own rate, which also fixes WAVs not at the browser's rate. An OGG or MP3 the browser cannot decode falls back to the WAV.
- **Extensions** (done, to be tested): optional modes can be added through reusable loaders without changing core race, settings, flow or worker code. OpenMTM2 ships with Hockey, Soccer, Tag, Cops & Robbers, Race & Rumble, Combat and Freestyle. See `EXTENSIONS.md` for the contract and bundled extension specifications.
- **Combat** (done, to be tested; an extension, not the game's): a circuit or rally race where the trucks wreck each other, after Carmageddon's combat racing with no power-ups (`EXTENSIONS.md`, "Shipped extension: Combat"). Pools for the whole truck, the engine, the gearbox and each wheel; head-ons cost power, side hits the wheels; the gearbox is shielded until a wheel is gone; a wheel comes off only worn out, with the truck half gone, and the truck drives on on its stub (sparks) while the wheel flies off as a loose object. A truck is out with no hit points, or with no wheels and no credits to put one back; a dead engine or gearbox only makes it crawl. A player who is out watches on. The names over the trucks show their hit points in colour. Credits for checkpoints, laps, damage dealt and wrecks buy repairs with X. Computer trucks ram trucks ahead on their line when fit, and repair. Debris by the hit's force, engine smoke, wreck smoke, flying shocks and axle bars. The simulation is not changed: a lost wheel's ground is lowered under it. Knocks against objects and walls and ordinary jumps cost little or nothing; fights between trucks and big drops cost most. Repairs buy what the credits can, the wheels first. Measured on the 12 stock circuits (8 computer trucks, 400 s, Intermediate, Normal aggression): 85 to 100 percent of a plain race's checkpoints, 12 wheels off and 12 wrecks over the 12 races. Trucks leaning on each other or tangled cost next to nothing (a hit between trucks counts by their closing speed); a flip at speed costs a little; repairs put a lost wheel back first, then spread evenly. Online rooms: each machine judges the trucks it drives and sends them (`modeTruck`, a new race event in OpenMTM2 Server), the owner decides the end and its rules are everyone's. Still to do: replays of the combat effects and a camera shake on hits.

### Next features (planned)

Six features, in priority order. OpenPhotex already reads every file involved (CPR `.TRK`/`.TTX`, Evo SIT v6/v7, LVL, TEX, VEG, SMF, TIFF, AI lines, POD2), so none needs new format work or the Evo executables. The physics stays MTM2's: MTM2 trucks race on the other games' tracks.

| # | Feature | Status |
|---|---|---|
| F1 | Smooth shading on trucks and BIN models | built, to be tested |
| F2 | Content: Add game folder, POD manager | built, to be tested |
| F3 | CART Precision Racing tracks | built, to be tested |
| F4 | 4x4 Evolution 1 and 2 tracks, Free roam | built, to be tested |
| F5 | Z-mode cameras | built, to be tested (Z mode not traced in the exe) |
| F6 | In-game console | built, to be tested |

#### F1: smooth shading on trucks and BIN models

`worker/models.js` gives every triangle its face normal, so with the sun shadows on the low-poly bodies look faceted. JSTruckViewer's `bin-decoder.js` has the fix (`smoothBucketNormals`); JSTrackViewer has none.

- New pure module `src/shared/smooth-normals.js`, from JSTruckViewer: each corner takes the area-weighted average of the faces meeting at its position, across every texture group of the model (a texture seam is not a shading seam), leaving out faces bent more than 60 degrees from its own (bumpers, wheel wells and the cab keep their edges; a two-sided face's back copy drops out by the same test).
- `decodeModel` calls it last. Animated BIN frames are decoded by the same function, so their morph normals are smoothed too.
- Crash damage: `dent()` and `repair()` in `render/truck-object.js` call `computeVertexNormals()`, which is flat on these unindexed meshes. `dent()` runs the smoother over the body again; `repair()` puts the saved normals back.
- The classic look keeps the faceted shading (`flatShading` on its model materials); the enhanced look uses the smooth normals.
- **Tests:** a cube keeps hard edges; a low-poly cylinder's side normals come out radial; two texture groups sharing an edge shade continuously; a dented body has no flat normals.

#### F2: content from any game (Add game folder, POD manager)

A player may own a whole install or only a few PODs, so both ways in are offered, in Options, Data.

- **Add game folder:** a button with a line of text saying that OpenMTM2 reads MTM2, CART Precision Racing and 4x4 Evolution 1 and 2 tracks, and their vehicles in the future. The folder is picked as the MTM2 install is; its `POD.INI` is read and every archive it lists is copied and mounted. CPR and Evo installs carry a `POD.INI` as MTM2 does, so a folder without one is refused with a pointer to the POD manager.
- **POD manager:** a dialog listing every mounted archive in mount order: name, the game it was detected as, where it came from (the MTM2 install, an added folder, added by hand), format (POD1, POD2, EPD), entry and track counts, size. Add PODs (a file picker, several at once, from any game, no install needed), Remove, and Move up and down, since the order decides the first match. A change applies when the dialog closes, with no page reload.
- **Mount groups without the player seeing them:** every archive is tagged with its game from what it holds (POD2 and the SIT version for Evo, `detectSitOrigin` for CPR and MTM). A track's files are looked up in its own archive first, then in the archives of the same game, then in the rest. This keeps Evo's `STARTUP.POD` and `TRUCK.POD` and CPR's art names from shadowing MTM2's, whatever the order.
- The install manifest records the added folders and archives; Reload POD.INI and Clear browser game data cover them too.
- **Tests:** VFS lookups with same-named files in two games' archives; add, remove and reorder; a POD2 archive mounts and lists its SIT.

#### After the play tests (built, to be tested)

- **The caption bar** breaks a long message into lines, keeps the game's proportions on any window (it was stretched to the window's width) and holds a message long enough to read: 1.5 s, and a second more for every 16 letters past 24.
- **`distance <16-256>`** in the console, in a race and in a fly-by: the draw distance in terrain cells, as Options has it.
- **The clear-weather haze** starts at 15% of the draw distance (1200 ft at most) and ends at 97% of it, where it started at 35% and ended at 90%: the far ground fades in over a longer stretch. The weathers' own fogs are the game's and are unchanged.

#### Shared groundwork for F3 and F4

OpenPhotex:
- The terrain takes float heights in feet (CPR 16-bit at 1/64 step, Evo 16-bit at 1/32); MTM2 stays byte-exact.
- A triangle-mesh ground layer (height, normal and surface at a point, bucketed in a grid) laid over the terrain: the CPR road, and Evo models a truck drives on.
- A course per truck: the session takes several built courses and each truck's index, where it now takes course 1 and course 2.
- Checkpoints from CPR and Evo boxes. A gate's stored heading is authored either way round on these tracks, so each gate is turned to face along the course at load time (the port's rule).
- No checkpoint limit: the 20 per lap is the original executable's split table. The race keeps splits in a list; the HUD, replay, results and Hall of Fame are audited for the assumption, with a synthetic 30-checkpoint test.

OpenMTM2:
- The catalog gains `game` (MTM2, MTM1, CPR, EVO1, EVO2) and a type label: MTM2's read as today, the others `<type> (<game>)`, for example `Oval (CPR)` and `Rally (EVO2)`.
- `track-build.js` hands a CPR or Evo track to its own builder; both return the render and sim shapes of today, so the race screen, HUD, map, replay and results need nothing per game.
- Eight trucks at most: the first eight slots of the SIT's vehicle list (Evo has eight; Laguna has 37).
- Weather: the SIT's mask where it has one (Evo). A CPR track has none: it takes MTM2's sky and every MTM2 weather.

#### F3: CART Precision Racing tracks

Source: JSTrackViewer's `docs/cpr-racetrack-layer-implementation-guide.md` and `CPR_TRACK_LAYER_ANALYSIS.md`, OpenPhotex `docs/LEVELS.md`.

- **Type label:** Road, Oval (Speedway), Short Oval, Street, each followed by `(CPR)`; all run under the Circuit rules.
- **Terrain:** 16-bit heights, the checkerboard split, no LTE shading.
- **Road layer:** one mesh builder in OpenPhotex from the `.TRK` records (the closing segment included, only the slots between the outer walls) feeds the renderer and the sim's ground layer.
- **Walls:** each wall segment is a thin immovable box in the existing truck-against-box collision, as tall as its stack of panels. Catch fence art comes from CPR's own archives.
- **Surfaces:** the `.TTX` types (Road, Curb, Grass, Dirt, Rocks) mapped onto MTM2's surface types, with MTM2's grip (the port's mapping).
- **Courses:** a CPR SIT has five. The three racing lines (AI line 1 to 3) are shared out among the computer trucks; Pit road and Pit row are not used.
- **No pit lanes:** the three pit checkpoints are skipped, a lap is start/finish and the ordinary gates, and nothing of pit stops, fuel or pace laps is carried.
- **Scenery:** all four backdrop models; BIN objects through the existing model path.
- **Trees** (box type 3) are cards that face the camera and are passed through, as in JSTrackViewer. Objects standing on or over the road layer (walkways, gantries) are not solid either.
- **Road over ground:** the terrain is drawn behind everything inside the road's footprint (a mask of the road seen from above), so the ground never shows through a banked or cut road. Road textures are read by their own palettes.
- **Accept:** a headless race of eight trucks finishes on every stock CPR track at hand; Laguna played in the browser.
- **Risk:** the MTM2 autopilot on banked ovals may need a speed cap per segment.

#### F4: 4x4 Evolution 1 and 2 tracks, and Free roam

Source: JSTrackViewer's `docs/4X4_EVO_TRACK_RENDERING_ANALYSIS.md`, OpenPhotex `docs/EVO.md`; `~/dev/4x4e` and `~/dev/4x4e2` when a fact is missing.

- **Type label:** Circuit, Rally or Mission, followed by `(EVO1)` or `(EVO2)`.
- **Terrain:** heights, the `.TEX` tile table, water at half the LVL's value.
- **Models:** an SMF adapter giving the mesh shape `decodeModel` gives, with RAW + ACT + OPA and TIFF art; the VEG trees of Evo 2, instanced.
- **Collision**, as the SIT says: Evo 2's `collisionType` 1 (every stock rock and coral, nothing else) is driven on by the model's own surface; `collisionType` 0 is an upright box around the model; a model-less `CCollisionBox` is a deck when low and an obstacle when tall; other classes are passed through. Evo 1 keeps MTM's box types: trees (type 12) are passed through and their model-less child boxes are trunks. A surface counts as ground only when it is under the truck asking (OpenPhotex `createRoadGround().below`), so MTM2's physics are untouched. A boxed object the course runs through is not solid. **To do:** the steep sides of rocks stop nothing; Evo 1's own box sizes are not read.
- **Moving objects** (Evo 1's type 10, The Hill's semis) run as MTM2's do, and what is attached to one (`parent`, a semi's load) goes with it.
- **Wraps like MTM2:** the world is repeated around itself. Measured on the stock heightfields, the step across the seam is no larger than between ordinary neighbouring corners on Baja Beach (zero), Tri Baja 250, Pikes Peak and Truck Stop 101; Aspen alone does not meet (a median 40 ft step).
- **Race:** type 2 under the Circuit rules, type 3 under the Rally rules, with every `CCheckpoint` in file order, however many. Computer trucks follow the SIT course, cut to the real lap by the recorded AI lines (`lapRuns`).
- **Surfaces:** each texture's surface value from its `.TEX` record, water under the water level (3.3; `EVO2_EXE_ANALYSIS.md` 4).
- **Sky:** MTM2's sky and weathers, as on a CPR track. A one-way rally (Pikes Peak) draws its course map with two ends.
- **Free roam:** a checkbox with its label on the Races screen, in the font of Weather and Laps. A free roam session has no checkpoints, laps, places or results; the clock runs and the pause menu ends it. The player drives alone: no computer trucks, and the Computer Opponents choice is disabled while the box is ticked. It is offered on every track.
- **Mission tracks** (El Norte, Obs Park) are listed like the others. They have no checkpoints, so they always load as free roam (the box ticked and locked). How the game plays a mission is not known; that is left open.
- **Accept:** a headless race of eight trucks finishes on ASPEN, THEHILL, TRIBAJA, BAJBEACH and PEAK; ELNORTE and OBSPARK load in free roam, with the player's truck only.
- **Lite tracks** (built, to be tested with their base worlds): Evo 1's `.LTE` custom tracks (`EVO2_EXE_ANALYSIS.md` 5b, OpenPhotex `parseEvoLte`), added in the POD manager, listed as "Lite" tracks, built on their base world's level, tiles and art with their own terrain.
- **To do later:** `.WAT` water animation. (The `.SDW`, `.RTD`, the grass and Evo trucks are built: 3.1, 3.3.)
- **Risk:** bridges and tunnels that need more of a model than a flat deck.

#### F5: Z-mode cameras

Reported by RuDeE: in the game Z mode stays on after Ctrl+Y is pressed again, so one drives with its cameras and zoom; in the port leaving slew mode turns Z mode off and puts the zoom back to 1 (`ui/gold-mode.js`).

- **Built from the community key list and RuDeE's report, not from a trace:** Z mode outlives slew mode; - and + zoom (0.5x to 16x); Insert and Delete orbit; Ctrl+L (Alt+L in a browser) loads a SIT by name; Ctrl+4 and Ctrl+5 were already BlimpCam and RaceCam. The option adds the same keys to any race, and the Inertia view after the ten (Chase Near under 15 ft/s, Chase Far at 75, half as far again at 140). **Still to do, the facts:** `MONSTER_EXE_ANALYSIS.md` 15 marks Z mode as not yet traced. Read it from `re/` into the doc: what Z mode keeps when slew ends, the zoom steps and limits, the overlay's fields, Ctrl+4 and Ctrl+5, Ctrl+L, the orbit keys, and whatever else it holds.
- **As the game does it:** Z mode outlives slew mode; the zoom (0.5x to 16x), BlimpCam, RaceCam, the orbit and the overlay all work while driving; Ctrl+L loads a SIT by name (shared with F6's track command).
- **Additions:** Options, Game has a **Z-mode cameras** switch. With it on, the zoom keys (- and +) and the Z-mode cameras work in any race without GOLD mode or slew mode. A new **Inertia** view joins the view cycle: the chase camera's distance follows the speed, Chase Near when slow, beyond Chase Far when fast, eased.
- **Tests:** Z mode and the zoom survive leaving slew; the zoom's steps and limits; the Inertia distance as a function of speed.

#### F6: in-game console (lowest priority)

A drop-down console as in Quake III or Unreal Tournament, opened with the backquote key, with a history and name completion. Each command calls what the menus and GOLD mode already call:

| Command | Does |
|---|---|
| `addbot [truck]`, `kickbot [name]` | adds or removes a computer opponent (the race starts again) |
| `laps <n>` | sets the race's laps, from now on |
| `finish` | ends the race now (the fast simulation settles the rest) |
| `map <sit>` | loads a SIT by name or title (Ctrl+L's path) |
| `weather <name>` | changes the weather |
| `skill <level>` | the opponents' difficulty: rookie, intermediate, professional, sonic (the race starts again) |
| `truck <name>` | changes the player's truck (the race starts again) |
| `freeroam <0\|1>`, `restart`, `quit`, `clear`, `help` | free roam; the race again; the Races screen; the console emptied; the command list |

The simulation cannot take a truck in or out of a running race, so what changes who races starts the race again.

### Drag weekends

**Built, to be tested.** A drag event around the pass: qualifying, a bracket for 2 to 16 drivers with byes, a winner, by Community Patch 3's rules (MONSTER_EXE_ANALYSIS.md 6.4, "The drag weekend"). The rules come from the CP3 author's written description (`drag_racing_cp3.md` on mtm2.com); he provided no source code. On a drag strip the Races screen has a Drag weekend button (Resume while one is in progress).

| Piece | Where |
|---|---|
| The pass | `src/game/drag-race.js` |
| The event's rules: qualifying, the bracket and byes, the lanes, settling, simulating, the launch layer and personalities, the final order. Pure; it runs no races and is given its field and strip | `src/game/events/drag-event.js` (`src/game/events/` is also where a tournament's rules would go) |
| The host: picks the field, sets up each pass, hands its results to the event | `src/app/drag-weekend.js` (`context.dragWeekend`) |
| A pass for the event | `src/ui/screens/race.js`, the `drag` race parameter: who is in which lane, each computer driver's launch and stage depth, two computer trucks to watch; the results go back to the weekend |
| The screen: qualifying, the bracket with Race or Watch, Simulate, Run all others and Cancel, the win odds, the order | `src/ui/screens/drag-event.js`, on the plain stage in both skins |

**Not done**

- **Persistence:** the weekend lives for the session. The event's state is plain data, so storing it in OPFS beside the profiles is what is left.
- **Records:** a weekend adds nothing to the Hall of Fame or the driver's race counts.
- **Confidence** across rounds and seasons, the **split screen** for a watched pairing, and the one cut scene at the end of the weekend.
- **Tournaments:** planned as Stage 2 below (2.2). The event keeps its interface (a field in, an order out), so a tournament becomes its host in place of `drag-weekend.js`. MTM1's own drag event rules (points, no byes) are in `MTM1_MONSTER_EXE_ANALYSIS.md` 5.7.

### Stages 1 to 4: Races screen and fly-by, MTM1, more games, the wrapping world

**In progress** (Stage 1 built, to be tested). Three stages, each shippable on its own; Stage 4 (a world that truly wraps) follows them below. Stage 2 rests on the MTM1 decompile
(`docs/MTM1_MONSTER_EXE_ANALYSIS.md`). A fact missing from the docs is read from `re/` and written into the docs
first; nothing is built on a guess, and where a trace finds nothing the docs say so.

Order: 1.1, 1.3, 1.2 (a trace comes before 1.2); 2.1, 2.5, 2.4, 2.2, 2.3 (a trace comes before 2.3); 3.1, 3.2.

### Stage 1: UI, bug, fly-by

#### 1.1 Races screen (`src/ui/screens/race-select.js`, `styles/screens.css`)

**Built, to be tested.**

- **Sticky headings.** The `Track Name` / `Track Type` header row stays visible while the list
  scrolls: `position: sticky; top: 0` on the `thead th` of `.race-track-table`, with an opaque
  background. The `thead` is only added today when the classic art is absent (line 191); where
  the art carries the headings nothing changes. The filter box stays outside the scroll area.
- **Selection label** above the filter: `Selected track: <name> - <type label>`, using the
  existing `typeLabel(item)` (so "Laguna Seca - Road (CPR)"). Updated in `chooseTrack`.
- **Type 0 is free roam.** In `src/worker/catalog.js` an MTM SIT with `trackTypeCode === 0`
  gets `raceType: "freeroam"`, `freeRoamOnly: true` and the type label "Free roam" (today it is
  "unsupported" and Race is disabled). `SUPPORTED` in `race-select.js` gains it. The existing
  `showFreeRoam()` already ticks and locks the box for `freeRoamOnly`; add a disabled *look* for
  the Laps box and its label (a `.disabled` class, greyed), since `laps.disabled` alone is not
  visible on the classic art. `menu-data.js` `RACE_TYPE_NAMES` gains the name.
  OpenPhotex: `sitTrackTypeName` returns "Free roam" for 0 on MTM SITs (check; add if missing).
- Tests: `tests/vfs-catalog.test.mjs` (a type 0 SIT is listed as free roam only), `menu-data`.

#### 1.2 Animated BINs: do what the game does

**Built, to be tested.** Traced and written up (`MONSTER_EXE_ANALYSIS.md`, "Animated models"): the frames loop on the frame clock, each for the time the control file gives, joined by a Catmull-Rom spline through four frames. OpenPhotex reads the frame time (`frameSeconds`). The texture cycle's rate is not traced and stays at 15 a second.

Today (`src/worker/keyframes.js`, `updateTrackWorld` in `src/render/track-scene.js`): the frames
are morph targets blended linearly in a loop at a guessed **0.5 s per frame**.

1. **Trace** `engine/Animate.c` / `Keyframe.c` / `Boss.c` in MTM2 (`0x42d360`-`0x432100`,
   `tools/re/fn.py`, `cg.py`): what advances the frame (frame time, race clock or real time),
   the rate, whether frames are interpolated or stepped, loop or ping-pong, per-object phase,
   what the header's other words mean (OpenPhotex `readAnimated` reads only the count and
   names), and how `MRGL_KEYFRAME` / `KEYFRAME64` records differ from the control-file BIN.
   Cross-check with the pterodactyl (`TERYL.BIN`, analysis section 8.2b) and top-crush cars.
2. **Write it** into `docs/MONSTER_EXE_ANALYSIS.md` (a new "Animated models" subsection) and, for
   the file fields, OpenPhotex `docs/BIN.md` + `src/model/bin.ts`.
3. **Implement** in `keyframes.js` (data: rate, mode) and `updateTrackWorld` (playback).
   `TEXTURECYCLE` (currently 15 fps) is checked in the same pass.
4. Tests: `tests/keyframes.test.mjs` extended with the traced timing.

#### 1.3 Fly-by mode (new)

**Built, to be tested**, as its own screen (`src/ui/screens/fly-by.js`, route `fly-by`) and not as a parameter of the race screen: it shares the track build, the scene, the weather, the world's sound and the console with the race, and nothing of the trucks. The camera is `src/game/fly-camera.js`, the keys `src/game/input/fly-controls.js`. C goes round the control schemes while flying.

**Key tables** (Hellbender's as the user gave it):

| | Traxx (JSTrackViewer) | Terminal Velocity | Hellbender |
|---|---|---|---|
| Arrow Up, Down | forward, back (level) | nose down, nose up | nose down, nose up |
| Arrow Left, Right | turn | turn (banking) | turn (banking) |
| A, Z | climb, sink | throttle up, down | Z: slower |
| X | | | faster |
| F | | | turbo thrust (2.5 times the speed while held; the factor is the port's) |
| Page Up, Page Down | tilt up, down | Page Up: roll right | |
| Home | | roll left | |
| Mouse drag, wheel | look, zoom | | |

After the first play test: the Traxx scheme keeps JSTrackViewer's keys but not its rates, which cross a track in five seconds (300 ft/s along the ground, 150 up and down, 55 and 40 degrees a second); the craft banks 25 degrees into a turn and leans and levels at 25 degrees a second.

After the second: the sky dome rises with the camera once it is 200 ft up, so it is never flown into; the water is animated and rises and falls as in a race, and the level's moving objects run (`src/game/level-movers.js` steps them with the simulation's own routine, there being no simulation worker here); the console has `distance`.

The Terminal Velocity column is the flight engine's own default layout, read from the bindings MTM1's executable still carries (`leftKey`, `rightKey`, `upKey`, `downKey`, `throttleUpKey`, `throttleDownKey`, `rollLeftKey`, `rollRightKey`: the scan codes of the arrows, A, Z, Home and Page Up). The craft's speed (600 ft/s at full throttle) and rates are the port's.

A camera-only visit of the selected track: no truck, no simulation step, no HUD but a small
caption.

- **Races screen:** a `Fly-by` button on the row of Laps / Weather / Free roam, at the right
  edge, in the same type size (`.race-length-label` metrics). It works on every track.
- **Race screen** (`src/ui/screens/race.js`): a `flyBy` race parameter. It reuses the track
  load and scene, skips the sim worker session, trucks, opponents, audio of trucks, results.
  Escape opens the pause menu (Resume, Options, End).
- **Camera:** new `src/game/fly-camera.js` (pure: position, yaw, pitch, roll, speed; `update(dt,
  input)`), driven by one of three control schemes in `src/game/input/fly-controls.js`:
  - **Traxx**: JSTrackViewer's `src/nav.js` (`TrackCamera`): arrows move and turn, A/Z up and
    down, mouse drag to look, wheel to zoom, PageUp/PageDown pitch. Port its numbers.
  - **Terminal Velocity** and **Hellbender**: flight controls (pitch, yaw/roll, throttle up and
    down, afterburner). The key tables are taken from the games' own default bindings (their
    manuals/README; the MTM1 INI still lists TV's action names: `leftKey`, `upKey`,
    `throttleUpKey`, `rollLeftKey`...). The two tables are written into `docs/CHANGELOG.md` for the
    user to confirm before they are coded.
  - The camera stays above the ground (`terrain height + margin`) using the track's height data.
- **Choosing the scheme:** Options, Controls gets "Fly-by controls" (setting `flyControls`:
  `traxx` | `tv` | `hb`, in `src/app/settings.js`); in fly-by a key cycles it and the caption
  names it; console command `flycontrols <traxx|tv|hb>`.
- **Console in fly-by:** only `map`, `weather`, `flycontrols`, `backdrop`, `overlap`, `music`,
  `sound`, `quit`, `help`, `clear` are registered; the rest are absent (not listed by `help`).
  Done where `race.js` builds the command table (line ~915).
- Tests: `fly-camera` (each scheme's motion, the ground clamp), `settings`, command list in fly-by.

### Stage 2: MTM1

#### 2.1 OpenPhotex groundwork

**Built** (the simulation's rules switch waits for 2.3): `logoBmp`, `mapBmp`, `descriptionTxt`, `announcerWav` and `dragParTime` on `parseMtmSit`, track type 0 named, `parseTrn` and `writeTrn` (`src/mtm/trn.ts`, `openphotex read` knows `.TRN`), documented in OpenPhotex `docs/MTM2_FILES.md`.

- `parseMtmSit` (`src/mtm/sit.ts`): expose `logoBmp` ("Track Logo .BMP file"), `mapBmp`
  ("Track Map .BMP file"), `descriptionTxt`, `announcerWav`, and `dragParTime` (the fly-by line
  as a number when it parses as one; `flyBy` and `sonicTrack` exist already).
- **TRN** (`src/mtm/trn.ts`, new): `parseTrn` / `writeTrn` for the labelled-line format
  (analysis 6.1: name, description file, has-drag flag, track count, `file,laps` entries),
  round-trip tested against the three stock files in `STARTUP.POD`. CLI `read` picks it up;
  `docs/MTM2_FILES.md` (or a new `MTM1_FILES.md`) documents it.
- **Sim rules switch** (`src/sim/mtm2/`): a `rules` option on the session, `"mtm2"` (default,
  byte-identical to today) or `"mtm1"`. See 2.3.

#### 2.2 Tournaments

**Built, to be tested:** the rules (`src/game/events/tournament.js`), the host (`src/app/tournament.js`, the run stored with the player's data so a reload keeps it), the screen with its editor, Open .TRN and Save as .TRN (`src/ui/screens/tournament.js`), the Tournament button beside Options on the Races screen (the Drag weekend button moved left of it), the Winner's Circle's Continue going back to the tournament, and the console's `tourney`, `tourney next`, `tourney prev` and `tourney goto <n>`. A drag event is a drag weekend of the tournament's drivers, scored by MTM1's drag points (`dragEventPoints`).

**Also built since:** laps led (the simulation counts the laps each truck closes in first place, the game's `bonusLaps`, and `race-points.js` gives `floor(100 / laps)` for each, or 100 for leading them all), and the Hall of Fame's tournament category (a finished tournament enters the player's total once; the Hall lists each tournament's board after the tracks).

**Not done:**
- **The drag event's own rules** are still CP3's weekend (byes, launch layer) whatever the physics; MTM1's event (2, 4 or 8 entrants, no byes, par-time computer runs from the SIT, its pairing) is not built. Its points are (`dragEventPoints`).
- **The player's own descriptions** are kept with the tournament, not as a separate text file; a saved `.TRN` names no description file.

- **Rules, pure:** `src/game/events/tournament.js` beside `drag-event.js`: a list of events
  (track, laps), the same field for all, per-event points, totals and final order
  (analysis 6.3, 6.4). Circuit/rally points reuse `src/game/race-points.js` (fix it to count
  **laps led**, analysis 8, with its test). A drag event inside a tournament runs
  `drag-event.js` with MTM1's event rules (2.3) and its points.
- **Host:** `src/app/tournament.js` (as `drag-weekend.js`): walks the events, starts each race
  through the normal flow, takes results back. State is plain data; persisted in OPFS
  (`userdata/tournament.json`) so it survives a reload, which also gives the drag weekend the
  persistence it lacks.
- **Screens:** a **Tournament** button on the Races screen next to Options (the same slot
  pattern as the Drag weekend button; "Resume tournament" while one runs).
  `src/ui/screens/tournament.js`: pick a tournament, see its events and description, Race;
  between events the standings; at the end "POINTS TOTALS". An **editor** (name, description,
  add/remove/reorder events, laps per circuit, New/Delete/Save) with **Open** and **Save as
  .TRN** (file pickers) plus the player's own kept in OPFS `userdata/tourney/`. Stock ones come
  from the mounted `TOURNEY\*.TRN` and cannot be deleted. Limits as the game: 16 tournaments,
  16 events, laps 1 to 20.
- **Eligibility:** a track is offered to the editor only if it has a race (`!freeRoamOnly`);
  a `.TRN` naming a missing or free-roam track loads with that event flagged and Race disabled.
  A tournament with a drag event needs 2, 4 or 8 trucks.
- **Console:** `tourney` (status), `tourney next` / `tourney prev` / `tourney goto <n>` move
  between events (the skipped event scores nothing), completing over event names.
- Hall of Fame gains the tournament category (`src/game/hall-of-fame.js`).
- Tests: tournament rules (totals, order, drag flag, limits), TRN round trip, host flow.

#### 2.3 MTM1 physics option

**Built, to be tested.** The trace is done and written into `MTM1_MONSTER_EXE_ANALYSIS.md` 4.3. It found **one** cause for the harder hits, in the wheel-against-wheel response (MTM1 `0x467fd0`, MTM2 `0x491e20`): MTM1 makes the force from the whole relative velocity where MTM2 takes half (so a mover that touches a slow truck's tire is hit twice as hard), and its spinning-tire climb is 0.1 for both tires always where MTM2's is 0.05 for tires on the ground. Hull against hull, truck against box, top crush, the hull on the ground and the scrape points are the same code in both games. Nothing was invented: the option holds those two and the four known before (water drag 1.0, no deep water, no weather grip, no crash damage).

- OpenPhotex: `Mtm2Rules`, `MTM2_RULES`, `MTM1_RULES`, `simRules(id)` (`src/sim/mtm2/constants.ts`); a ground carries its rules, `collideTrucks` takes them; MTM2's are the default everywhere (`test/sim-mtm2-rules.test.ts`).
- OpenMTM2: `PHYSICS_MODELS` in `src/app/settings.js` (a list: a later model is one more entry), the **Physics** list on the Game tab of Options, the console's `physics <id>` (restarts the race), the setting `physics`.
- Drag pass under MTM1 physics (`createDrag(..., "mtm1")`): no backing-up rule, the Disqualify lamp for a red light only, the computer launching on the green.

**Not done, and why:**
- The 1996 pass breaks the beams with the hull points and judges the lane by the truck overlapping its boundary boxes; the port keeps the front tire and the outward crossing in both rule sets.
- The staging gain from the truck's own deceleration (`+0x8bc`): the port's constant stays.
- **MTM1's drag event** (2, 4 or 8 entrants, par-time computer runs from the SIT, its pairing and points): the drag weekend runs CP3's event whatever the physics.
- **Not traced:** multiplayer (how a remote truck's state is applied, where "lag shots" would come from; it matters only with M15), and the two extra constants of MTM2's rubber-banding.

The plan as it was written:

**Not started.** A first pass over the truck-against-truck pairs with `tools/re/fdiff.py` shows the code is **not** only inlined differently there, so the collision trace has real material:

- `0x465f50` (MTM1) against `0x48eb70` (MTM2): two tests are the other way round (`!= 0` against `== 0`) and MTM2 has a call and three conditions MTM1 lacks.
- `0x467fd0` against `0x491e20`: MTM1 has a run of sign tests and comparisons, six groups of three, that MTM2 replaces with a single comparison and two flag tests.
- `0x469250` against `0x493410`: MTM2 starts from a 999999 sentinel MTM1 does not use.
- `0x461150` against `0x4894a0`: the same tests, reordered.

None of this is read yet: what the tests guard (which face or axis a hit is resolved on, a clamp on the impulse or the push-out) is the first thing to establish, in MTM1's code and then in `MTM2_PHYSICS.md` 14.20's terms. The switches in OpenPhotex are module constants today (`WATER_DRAG_DENSITY`, `WATER_TYPES`, `weatherGrip` in `sim/mtm2/constants.ts`), so `rules` has to be carried by the session to the ground, the surface and the water drag.

What is known (analysis section 4): the vehicle model is the same code and constants; the
confirmed differences are water drag density (1.0 vs 0.15), no deep water (type 13), no weather
grip factor, no crash damage. The user's recollection of **more violent collisions and "lag
shots"** is not explained by those, so a second trace comes first.

**Nothing is invented.** The MTM1 option holds only differences read from the 1.00 code. If the
trace finds no cause for the more violent collisions, the option ships with the confirmed
differences alone and the docs say so plainly.

1. **Deep comparison of the collision code** with `tools/re/fdiff.py` on the pairs whose diffs
   were only skimmed: truck against truck (`0x461150`/`0x4894a0`, `0x465510`/`0x48f6f0`,
   `0x465f50`/`0x48eb70`, `0x466930`/`0x490140`, `0x467fd0`/`0x491e20`, `0x469250`/`0x493410`),
   truck against box (`0x46197d`, `0x472a50`/`0x49f920`, `0x473cd0`/`0x4a12b0`), top crush
   (`0x4751b0`/`0x4a2d80`), box against box, the hull contact routine (`0x451550`/`0x475960`,
   the 44.01 ft/s branch), and rubber-banding (`0x45ab3c`/`0x48106c`). Look for restitution,
   impulse clamps, penetration correction and mass terms that MTM2 added or softened.
   Also the network side: how a remote truck's state is applied in MTM1 (`0x41eed0`-`0x41f2f0`),
   since "lag shots" are a multiplayer effect (document it; it only matters for M15).
2. **Scrape points:** compare how each game turns a `.TRK`'s scrape points and tire positions
   into the 12 hull points and 4 wheel points (MTM1 `0x421830` against MTM2 `0x4bddc0`, which
   `match.py` did not pair), and whether the stock MTM1 trucks' values differ in kind.
3. Write the findings into `docs/MTM1_MONSTER_EXE_ANALYSIS.md` section 4, then implement
   `rules: "mtm1"` in OpenPhotex as a set of named switches (`world/surface.ts`
   `WATER_DRAG_DENSITY`, `world/water.ts` deep water, `weatherGrip`, `truck/damage.ts`, plus
   whatever step 1 finds in `collide/*`), each covered by a test that the MTM2 default is
   unchanged.

In OpenMTM2:
- **Options, Game tab** (`src/ui/options-panel.js`): a **Physics** list (a `<select>`, not a
  toggle, and not on the Races screen), filled from a registry `PHYSICS_MODELS` in
  `src/app/settings.js` (`[{ id: "mtm2", label: "Monster Truck Madness 2" }, { id: "mtm1",
  label: "Monster Truck Madness" }]`) so later models are one more entry. Setting `physics`,
  default `mtm2`, passed in the race config to `sim-worker.js` and on to the session's `rules`.
  Console: `physics [id]` lists or sets it, completing over the registry (restarts the race).
- **Drag rules follow it.** With MTM1 physics the pass uses the 1996 rules (analysis 5 and
  7.2): beams by the hull-point checkpoint test, no backing-up rule, the Disqualify lamp for 99
  only, the computer launching on the green with no reaction delay, staging gain from the
  truck's deceleration; and the event uses MTM1's (2, 4 or 8 entrants, no byes, par-time
  computer runs from the SIT's `dragParTime`, MTM1 pairing and points). Implemented as a
  `rules` parameter on `drag-race.js` and `drag-event.js`; CP3 stays the default.

#### 2.4 MTM1 cheats (`src/game/cheats.js`, `src/ui/gold-mode.js`, analysis 3)

**Built, to be tested:** DANCE (the mixer's output as an oscilloscope over the race, from a tap on the audio engine's master) and TREX (the player's body drawn as `REX.BIN`, its four frames looping by the animated-model rule of 1.2, 24 ft over the wheels' hubs; a line says so when no mounted archive has the model). **TREX is drawn only:** the game also moves the tires and sets the hull's radius to 30 ft, which the simulation here does not do. The Z overlay has MTM1's physics line as far as the page knows it: the player's forward speed, gear, throttle and brake, and the physics model (the game's control flag, course and substep count are not shown).

- `CHEAT_CODES` gains **DANCE** (an oscilloscope of the audio output across the screen, from an
  `AnalyserNode` on the mixer in `src/audio/audio-engine.js`) and **TREX** (the player's body
  becomes `REX.BIN` with its four frames, tires at the analysis's positions, radius 30; only
  when the model is mounted, otherwise a console line says so).
- MTM1's Z mode needs no GOLD; keep OpenMTM2's current gating but add the physics line to the Z
  overlay (velocity, controlflag, gear, course, substeps, throttle, brake).
- Tests: `tests/cheats.test.mjs`.

#### 2.5 Track logo and zoom map

**Built, to be tested.** The trace (`MTM1_MONSTER_EXE_ANALYSIS.md` 2.10) found that MTM1's zoom screen plays nothing: what it shows with the map is the track's **description text**, in a fixed rectangle. That is what the Zoom dialog does; no sound was added, there being none to copy.

- **Preview:** for a track whose SIT names a logo, the Races screen preview tries
  `UI\<logoBmp>` first, then the existing `trackPreviewNames` (`src/game/menu-data.js`).
  The catalog carries `logoBmp` and `mapBmp`. Lookup goes through the track's own archive
  first (the VFS scoping already does this), so stock tracks need MTM1's `UI.POD` mounted and
  add-on tracks work from their own POD.
- **Zoom:** a `Zoom` button at the bottom right of the Races screen, shown only when the
  selected track's `mapBmp` resolves; it opens a modal `<dialog>` with the bitmap (decoded by
  the existing `uiImageUrl` in `src/ui/frame.js`), Escape or a click to close.
- **Track commentary, as MTM1 does it.** Trace first: `CMCZoomMapForm` (message map `0x5271f0`,
  class around `0x4c2ed0`-`0x4c3130`) and the "Fly By" handlers (`0x4b2c50`, `0x4b3d30`,
  `0x4b73e0`): which clip plays when the zoom map opens (the SIT's "Track Announcer .WAV file"
  line, a file by the track's stem, or a commentary phrase), from which folder, whether it
  stops on Close, and whether the description text is shown there too. Write it into
  `docs/MTM1_MONSTER_EXE_ANALYSIS.md` (a "Zoom map" subsection), then play it from the dialog
  through the existing menu audio (`src/audio/menu-sounds.js`), stopped when the dialog closes.
  Like the bitmaps: stock tracks need MTM1's archives mounted, add-on tracks use their own POD;
  no clip, no sound. The catalog carries `announcerWav`.
- Tests: preview name order; button hidden without the file; the clip's name resolution.

### Stage 3: game support

#### 3.1 CPR `.CAR` and 4x4 Evolution trucks

**Built, to be tested** (`src/worker/foreign-truck-build.js`, `tests/foreign-trucks.test.mjs`, run against the real archives: 29 CPR cars, 121 and 150 Evolution trucks).

- A vehicle of another game is named `<GAME>:<file>` ("CPR:DAVIS.CAR", "EVO2:CBLS24.TRK"), because the two Evolution games share file names; it is titled with its game, "Davis/Salles (CPR)", and listed after MTM's trucks in the Garage, Drivers and opponent lists.
- A CPR car: its `.CMD` body with the road-course wings, its four wheel models. An Evolution truck: its `.SMF` body and tires. The art is each game's own.
- **The port's rule for the physics:** MTM2's model throughout. The manifest gives the wheel positions and the twelve hull points; the tire model's bounds give the tire's radius and width (OpenPhotex `createTruckParams` takes `tireRadiusFt` and `tireWidthFt`; an MTM truck keeps the game's 3 ft by 4 ft); the weight, springs, engine and gearbox are the monster truck's. So a CART car drives like a small monster truck.
- The computer's default trucks stay MTM's own; another game's vehicle races when it is picked.
- **Not done:** the CPR driver's helmet, lamps, cockpits and crash dents (those are MTM2's own files, which these vehicles do not have), Evolution's paint colours and stock parts, each game's own engine and weight figures.

The plan as it was written:

OpenPhotex already parses them (`src/truck/cpr-car.ts`, `src/evo/trk.ts`, `parseTruckManifest`
returns their kinds) and JSTruckViewer renders them (`src/worker/cpr`, `src/worker/evo`).

- `catalog.js`: list `.CAR` (CPR mounts) and Evo `.TRK` as trucks with `game` and a label
  suffix "(CPR)" / "(EVO1)" / "(EVO2)"; today both are skipped by the `family !== "MTM"` test.
- `src/worker/truck-build.js`: per-kind builders adapted from JSTruckViewer (CMD/BIN bodies and
  wheels for CPR, SMF with RAW/ACT/OPA or TIFF for Evo), returning today's render shape.
- **Physics stays MTM2's** (as the tracks did): a mapping from each manifest to the sim's truck
  parameters (wheel positions and radius, hull points from the body's bounds, the default MTM2
  mass, springs and engine). Written up in `docs/CHANGELOG.md` as the port's rule. Cockpits and
  damage dents fall back to none where the game has no equivalent.
- Garage, Drivers and opponent lists show them; tests on the catalog and the parameter mapping.

#### 3.2 Terminal Velocity, Fury3 and Hellbender levels

**Built, to be tested** (`src/worker/tv-track-build.js`, `tests/tv-levels.test.mjs`, run against Terminal Velocity's `CDROM.POD` and Hellbender's `GAME.POD`; no Fury3 archive was at hand).

- An archive with no track script but with these games' levels is detected as "TV" (Terminal Velocity and Fury3, whose files do not tell them apart) or "HB". Each surface level is listed as "Level (TV/F3)" or "Level (HB)", free roam and fly-by only, and no tournament takes it.
- The ground with its tiles, the objects of the `.DEF` (drawn, not collided with), the level's own sky, the start point of the `.NAV` for the truck and the fly-by camera. MTM2's trucks and physics; Dirt everywhere, no water.
- **Scale:** a cell is 32 ft; a height step 1 ft (Terminal Velocity, Fury3) or 2 ft (Hellbender); a model unit 1/128 or 1/64 of MTM's. A Hellbender level is 128 cells a side: as it wraps, it is laid out twice each way to fill the 256, its objects with it. The steps were first 2 ft and 1.5 ft, the port's reading of JSTrackViewer's display scale; the executables settle them (the engines are isotropic: a step is 1/32 of a cell in Terminal Velocity and Fury3, 1/16 in Hellbender; JSTrackViewer's `docs/TV_GAME_EXE_ANALYSIS.md` 3.5 and `HELLBENDER_EXE_ANALYSIS.md` 2), so hills are no longer drawn twice (TV) or 75% (Hellbender) of their height against the objects on them.
- **Objects stand where each engine puts them** (`settleTvPlacement`): Terminal Velocity and Fury3 set a surface object on the ground (sampled on the same checkerboard triangles as MTM2's ground), add the definition's offsets and lift the flyers by half their model radius; Hellbender keeps the stored height, raised to the ground or onto a ground box the object is inside.
- **The sky is reachable on these levels only:** a ceiling fixed in the world, 640 ft over the level's lowest ground (the port's figure; the games' own ceiling is not known), where every MTM sky stays out of reach.
- **Not built:** tunnel levels, Terminal Velocity's chamber ceilings, Hellbender's cavern and the objects in it and its floating levels' cut-out ground, its moving terrain, powerups, texture animation, star-field skies, collision with objects, and any objective. The executables now give the rules for all of them (JSTrackViewer's `docs/TV_GAME_EXE_ANALYSIS.md`, `HELLBENDER_EXE_ANALYSIS.md`; OpenPhotex reads `.TNL` and Hellbender's `.QKE`): a tunnel is a tube of elliptical rings one cell per segment; a chamber's ceiling is its floor mirrored about 255; Hellbender's surface opens into the cavern where the ground is 0 above a cavern ceiling at 0; and its `.NAV` route, with the game's own sync points and terminator, is the objective order (types 2 checkpoint, 3 jump zone and 9 end are the useful ones for a race).

The plan as it was written:

OpenPhotex reads them (`src/tv/*`: LVL, DEF, NAV, PUP, TDF, ANI, briefing) and JSTrackViewer
builds them (`track-loader.js`, `terrain-builder.js`, `def-loader.js`, `hb-underground.js`).

- `addon-store.js` / `vfs.js`: detect the three games' archives (family `TV`, `F3`, `HB`).
- `catalog.js`: one entry per level, type label "Level (TV)" etc., `freeRoamOnly: true`,
  `noTournament: true` (the editor's eligibility test already excludes free-roam-only).
- `src/worker/tv-track-build.js` (new, from JSTrackViewer): terrain, DEF objects, sky and
  palette, Hellbender's cavern layer; returns the common build result. Ground for the sim from
  `createTerrainFt`; objects are passed through at first (no collision), boxes later.
- Start position from the NAV start point (JSTrackViewer's `NAV_START_POINT`), the truck set on
  the ground there; fly-by starts at JSTrackViewer's eye height above it.
- **The sky is reachable on these levels only** (their ceiling and cavern layers are part of the world). On every other track the sky dome goes with the camera and is never reached, as the fly-by already has it.
- Playable as **free roam and fly-by only**. Objectives as checkpoints need those games'
  executables decompiled: listed under "Later" in `PLAN.md`, not planned here.
- Tests: catalog entries, a level builds headless, a free-roam session steps on it.

#### 3.3 4x4 Evolution: vegetation, surfaces, particles and physics

**Built, to be tested.** From the decompiled executables (`docs/EVO2_EXE_ANALYSIS.md`,
`docs/EVO2_PHYSICS.md`; OpenPhotex `src/evo/vegetation.ts` and `src/sim/evo/`):

- **Surfaces:** each `.TEX` texture's own surface value; MTM2's trucks feel mud, snow, ice and rock.
- **Trees** in their sectors with the game's slot, yaw and height; a forest generated on tracks
  without a `.VEG` ("Evo forest"); a truck knocks a tree over. Far trees are the `.VEG`'s cards, as
  in the game.
- **Grass** around the camera by each texture's vegetation class, pressed under trucks ("Evo grass").
- **Shade** (`.RTD`) and **shadow tiles** (`.SDW`) under a sun.
- **Particles:** debris by surface from spinning and sliding tires, Autumn's leaves ("Evo particles").
- **Physics:** "4x4 Evolution 2" and "4x4 Evolution" in Options, Game, beside "Auto (by vehicle)";
  any model on any track with any vehicle (`EVO2_PHYSICS.md` 11).

Left: the handbrake, gears past third and transfer case keys; Evo garage settings; the `.WAT`
water animation, the detail texture and water wakes (`EVO2_EXE_ANALYSIS.md` 8.2, 8.4).

### Before Stage 4: the third play test

Fixes and additions asked for after Stages 2 and 3, all built and to be tested in the browser.

- **Sparks** (`src/game/tire-effects.js`): few and uneven. While a hull scrapes faster than 12 ft/s each fifth of a second has a 30% chance of one spark; a hit over 1500 lb throws up to six, each with a 60% chance, and a contact that lasts is one hit (a burst no more than every 0.6 s). A tire against a tire throws none: OpenPhotex's `collideTrucks` now says whether hulls or only tires met.
- **Top crush** (`MTM2_PHYSICS.md` 14.27): a crush car's cab is a two-frame model, intact and flat, that the game stands at the frame its crush says; the port played it in time like any animated model, and never ran the crush. Now the SIT's `*** Top Crush ***` cars reach the simulation (`collideTruckTopCrush`), their two parts are no longer ordinary boxes, and the cab is blended by `crushShare` (0 intact, 1 its roof 0.25 ft over the body). **Not done:** the crush is not in replays, and the fly-by shows the cars intact.
- **Fly-by:** O shows the list of keys for the scheme in use; T follows the course (the straights joined into a loop, 28 ft over the ground, Up and Down change the speed; `follow <0|1>` in the console). T and not F, which is Hellbender's turbo. The camera, its keys and the list are now one controller (`src/ui/fly-controller.js`) that the race screen shares.
- **Spectator mode:** a box in the Computer Opponents dialog, ticked by itself when the grid is filled (eight trucks; a drag strip's two). The computer's trucks race alone, the player's own among them if picked. Go asks before starting. The RaceCam is the default; Left and Right change the truck watched, V the view, B switches to the fly camera and back (`fly <0|1>` and `watch <n>` in the console). The race is seen to its end: results come when every truck has finished, or two minutes after the winner. Not in free roam or fly-by. A drag weekend and a tournament are not watched.
- **Summit Rumble overlay:** every driver with their score, the leader first, under the time and the player's score. From play; the game's drawing code for it was not traced.
- **Evo 2 bridges** (a player's report, Deja Voodoo): the wheels measured the terrain under a deck while the hull met the deck, so a truck lay on its belly on a bridge or a rock with its wheels hanging. The simulation's post-step now gets each truck's own ground. The freeze reported after a helicopter drop under a bridge was not reproduced; its likely cause is the same mismatch throwing the truck with a force no step follows, so a truck whose state stops being finite or sane is now put back as it last stood (`stateIsSane`), and the wall lookup no longer walks cells for a position off the world.
- **Add-on archives** (a player's report): an archive with no track script had no game, and its trucks were never listed. `detectArchiveGame` now tells an archive by its vehicles too (MTM trucks, Evolution's `TRUCK.POD`, CPR's `RACECAR.POD`) and by Terminal Velocity and Hellbender levels; archives stored before are looked at again when mounted.
- **Under a bridge of ground boxes** (a player's report): the port's smoothed ground boxes took a box's top for any tire under its footprint, however far below, so a truck under a low deck was thrown up. A box whose bottom is over the truck's centre now carries none of its wheels, and its bottom is a ceiling to that truck. **Tibet Cliffslide itself has no ground boxes** (its `.RA0` and `.RA1` are equal everywhere): its bridges are a flat model and model-less boxes, and no jump was reproduced under them headless. Where on the track it happens is needed.

### Before Stage 4: the fourth play test

Built, to be tested in the browser.

- **Hellbender ground boxes:** a level's `.RA0`, `.RA1` and `.CL0` (the buildings and walls) are drawn and solid, laid out twice each way with the rest of the level, at Hellbender's 1.5 ft step (OpenPhotex `groundBoxesAround` takes the step; `buildGroundBoxMesh` too). Terminal Velocity levels get theirs the same way where they have any.
- **Sparks, again:** the last setting left almost none. Now about four a second while a hull scrapes faster than 6 ft/s, a burst of ten at most for a hit over 800 lb, a burst no more often than every 0.35 s; tires alone throw them at a fifth of those chances.
- **Performance, scenery in blocks** (`src/shared/object-chunks.js`): a model placed in more than 48 places is drawn as one instanced mesh per 512 ft block instead of one for the whole world, so blocks out of view or past the draw distance are skipped, in the picture and in the shadow map. Measured on 4x4 Evolution 2's Pikes Peak: 11,772 objects, of them 11,342 pines of 264 and 324 triangles, 3.4 million triangles that were drawn in full for every copy of the world the view touched. The simulation is not the cost there (0.14 ms a step with eight trucks). **Not measured:** the frame rate itself, which needs the browser. If it is still low, the next steps are fewer triangles for far trees (the models' own reduced groups, which are read and left out today) and no shadows from scenery past a distance.
- **Names (N):** written in the game's font, white with a black edge. The cycle has a fourth state after the drivers: the driver, and under it the truck in red. The course map shows the driver alone in that state.

### Stage 4: a world that truly wraps

**Built, to be tested in the browser.** The trace came first and is in `MONSTER_EXE_ANALYSIS.md`, "The wrapping world". It changed the design below: the game does not take distances the short way round and does not move the world with the camera. It **wraps every truck's position into the one world each frame** (`0x5559c0`), wraps moving objects the same way, and **draws each truck at the copy nearest the view** (`0x41bbd0`). That is what the port now does.

- **Simulation** (OpenPhotex `src/sim/mtm2/world/wrap.ts`, `test/sim-mtm2-wrap.test.ts`): `wrapTruck` after every step, x and z alone, as the game. So a truck is always inside the world, and every box, ramp, checkpoint and course segment is where it finds them however far it drives.
- **Across the seam, beyond the game:** the game subtracts positions as they are, so two things either side of the world's edge do not meet until one is wrapped across. The port's pair tests take the copy nearest (`withNearest`): truck against truck, against a box, a ramp, a top-crush car and a wall; ground boxes are placed beside the truck across the edge; the road and deck surfaces of CPR and Evolution levels are read wrapped. Marked in the code as the port's.
- **Drawing, as the game draws it.** The first build of this stage kept nine copies of the world around the middle one. That is not what the game does: its renderer (`0x5010f0`, `0x4f9ff0`) walks the cells around the view's cell and draws each once, beside the view, reading the map modulo 256. The port now does the same in blocks (`src/shared/object-chunks.js`, `placeBlocks` in `src/render/track-scene.js`): the ground, the ground boxes, a road, the scenery, each object that stands by itself, the water and the track lights are cut into 512 ft blocks, and every frame each block is moved by whole worlds to the copy nearest the camera. There is one world, drawn once; nothing is drawn twice and there are no copies.
- **The picture's space has no seam.** The watched truck is drawn at the copy nearest where it was drawn last (the simulation still wraps it, as the game does), the other trucks, the helicopter and the blimp beside it, and the fly camera's place runs on unwrapped. So the camera, the tire tracks, the dust and the sparks never jump a world, and shadows are cast by whatever is in sight. What is placed in the simulation's world and read by the page (the course for the BlimpCam, the RaceCam and the map, the finder, the level's sounds) is asked with the position wrapped. A replay's frames either side of the seam are blended across it, and following the course in fly-by goes across the edge.
- **Checked headless:** a truck driven off the edge comes in at the other side at speed with no jump in the picture; a wall across the seam stops it where the same wall inside does; two trucks either side push each other; a lap by four computer trucks finishes on twelve stock tracks (none of whose courses reaches the edge).

**Not done:**
- After very many worlds in one direction the picture's coordinates grow large enough to lose precision (some hundreds of worlds): the picture is not brought back toward the origin.
- How the game picks the placed objects (the models) around the view was not traced; the port places each block of them nearest the camera, the rule the game applies to its trucks.
- A checkpoint or a course segment that itself lies across the seam: the game wraps each end by itself, which the port keeps; no stock track has one.
- Box against box across the seam, and a Summit zone or a drag gate on it.
- A level whose edges do not meet (CPR's, Evolution's Aspen) shows a cliff at the seam, as its heightfield has it.

The plan as it was written:

A flaw in the port: the world is not endless. The terrain's height is asked for modulo 8192 ft, and the scene draws the track once with eight fixed copies around it (`createTrackWorld` in `src/render/track-scene.js`), but nothing else wraps. A truck's position is unbounded, so driving off the middle tile reaches copies that are only drawn: their boxes, ramps, checkpoints and course are not there for the simulation, and after a second tile the drawn world ends. MTM2's world is a torus: drive far enough one way and you are back where you began, with every object, wall and checkpoint in its place. This stage makes the port the same. three.js is no obstacle: it is a matter of where things are placed each frame.

#### 4.1 Trace the game first (docs, then code)

Read from `re/` into `MONSTER_EXE_ANALYSIS.md` and `MTM2_PHYSICS.md` (a new "The wrapping world" section); nothing below is to be built on a guess:

- **Positions:** whether a truck's `ipos` (`+0xfe0`) is itself wrapped (and when: on the conversion to 1/256 ft integers in `0x46da30`, or only in lookups), or left to grow.
- **Lookups:** the mask used on every position that reaches the terrain (`0x501820`), the ground boxes (`0x553fa0`), the surface (`0x503060`) and the sector tables the renderer and the collision broadphase (`0x488d90`) walk.
- **Distances:** how object against truck, truck against truck, the checkpoint test (`0x485af0`), the course follower (`0x480410`), the helicopter and the cameras take the difference of two positions across the seam (the shortest way round, or not at all).
- **Drawing:** how the renderer picks what to draw around the camera (cells and objects by sector, modulo 256), and where the far plane and the fog sit against half a world (4096 ft), so that a thing is never seen twice.
- **The exceptions:** a stadium (drawn in place of the world), and what the game does with a moving object or a course that crosses the seam.

#### 4.2 Simulation (OpenPhotex `src/sim/mtm2/`)

- One helper for the torus (`world/wrap.ts`): a position brought into the world, and the shortest difference between two positions. Every distance in the simulation goes through it.
- Trucks, boxes and moving objects keep their positions as the game does (4.1), and each consumer is made seam-aware: ground boxes, the collision broadphase and every pair test, ramps, top-crush cars, checkpoints and their detectors, the course follower and the autopilot's look-ahead, traffic avoidance, the helicopter and recovery, Summit zones, the drag gates.
- **Every level wraps, whatever its game.** `noWrap` goes: a CART Precision Racing or 4x4 Evolution level is a torus like an MTM one, at its own size. Where a level's edges do not meet (CPR's, and Evo's Aspen with its 40 ft step) the seam is a cliff as the heightfield has it; whether to ease the last cells into each other is decided when it is seen, as an addition marked as such. The road layer, the walls and a mesh ground (`createRoadGround`) wrap with the terrain.
- **Tests:** a truck driven across the seam meets the same box, ramp and checkpoint as one that reaches them from inside; a headless lap on a stock track started one world away gives the same times as the lap in place; two trucks either side of the seam collide.

#### 4.3 Drawing (`src/render/`, `src/ui/screens/race.js`, `fly-by.js`)

- **The world follows the camera.** The nine copies stay (they share every geometry and texture) and every level gets them, CPR's and Evo's too; the block is moved each frame so that its middle tile is the one the camera is in. With the far plane at most a world away, what is seen is always complete, however far the camera goes.
- **Everything that moves is placed nearest the camera:** trucks, moved boxes and moving objects, the helicopter, the blimp, effects (dust, sparks, tracks, splashes), name labels and lamps are each drawn at their position shifted by whole worlds to the copy closest to the camera, the test the game makes in its own way (4.1).
- **Around it:** the sun's shadow cascades and their casters, the sun flare's sight line, the water plane, the weather's particles, the sky (already centred on the camera), sound positions against the listener, the course map and the replay (positions recorded as the simulation holds them, drawn the same way).
- The fly-by camera wraps as a truck does.
- **Tests:** the block's placement from a camera position; the nearest copy of a point from a camera across a seam and across a corner; a replay recorded across the seam plays back unbroken.

#### 4.4 Order

4.1, then 4.3's camera-following block and nearest-copy placement (which alone ends the visible edge), then 4.2 by consumer, most used first: ground boxes and collisions, checkpoints, the course follower.

### Pending, low priority
- **Executables not decompiled** (costly; nothing is guessed meanwhile): Terminal Velocity, Fury3 and Hellbender, for objectives as checkpoints (Stage 3.2). (4x4 Evolution 1 and 2 are done: Stage 3.3.)
- **Game file formats for player data:** decode `player.pro` (the driver profile, versioned, ProjNet.cpp 0x4dae90) and `highscor.mtr` (the Hall of Fame, written by 0x4c7540) so profiles and the Hall of Fame can be imported from, and exported to, a real install. Until then both are JSON in OPFS.
- **GOODY.BIN blimp** that follows the course on every track but Rumbles (M10, optional).

### Later (separate plans)

| # | Milestone |
|---|---|
| M8 | Rally and Summit Rumble |
| M9 | **In progress.** Done: Garage tuning (suspension, transfer gear, tire cut), driver profiles (JSON in OPFS, each with its own Garage setup and race tally), Hall of Fame (top ten per track and mode, JSON in OPFS), options with rebindable keys and the game's switches. Also done: the classic skin (the game's own menu art from UI.POD, with a switch back to the modern layout) and the HUD in the game's bitmap fonts. Also done: the game's message tables (UI\\MTM2-FUN.LOC, MTM2-PIG.LOC and any other .LOC in the install) as a Wording option that rewords the HUD, difficulty names and key names, and GOLD mode (reversed course, autopilot levels, collision boxes, slew and Z mode, screenshots, FRAME). Left in M9: the weather cycle key (M10), Ctrl+L, BlimpCam and RaceCam, and routing more of the menu text through the message tables. The GOODY.BIN blimp that follows the course is an optional extra (M10) |
| M10 | **Mostly done.** Weather: a Weather choice on the Races screen (only what the track's mask allows, or Random), the grip in the sim, the weather's sky, fog and light level, rain with lightning, snow, and the trucks' headlights in Dusk, Night and Pitch Black; GOLD mode's Ctrl+W cycles it. Enhanced look: cascaded sun shadows, and the sun, moon and lens flare from the game's own `SUN.TXT` and textures. Track rendering also uses OpenPhotex's JSTrackViewer palette ranking, including METALCR2 for Crazy '98's palette-less REX art; crops two pixels from every edge of a legacy terrain and ground-box tile; draws type 8 and 9 camera-facing objects as billboards; resolves and blends animated BIN keyframes; and draws the SIT backdrop models around the camera. Pending (low priority): the GOODY.BIN blimp; the fog tables for the dark weathers (the port approximates both); rain, thunder and wind sounds (M11); shadows of the placed models in the wrapped copies of the world (the terrain's are done, with Natural light); objects hiding the sun from the flare Also done: the game's own snowflake sheet and raindrops for Snow and Rain, ice that spreads over the water in Snow (100 s), the water bobbing a quarter foot every eight seconds, the camera under water (320 ft fog in the weather's fog colour, no sky, water seen from below), the water surface as the game draws it (eight `RIPPL` frames, a quarter second a step, translucent by weather), and wheel spray with ripples from `STARTUP.POD` (the particle constants are approximated). Per-track `.ANI` texture animations are not implemented: no stock level has its `DWATA` or `IS8WT` frames in use |
| M11 | **Done apart from the items below.** Web Audio with master, effects and music volumes: each truck's three engine loops from the game's own routine, skids and wheelspin by surface, gear changes, hull impacts, landings, splashes, the recovery helicopter, the horn (Space), camera switch (V) and YeeHaw (Y), objects' own hit sounds from the SIT and the sounds they make by themselves (train, crossing bell, crowds), train horns; the level's per-track ambience, serialized so its one-shots do not overlap or form echo-like bursts, rain, thunder, checkpoint and lap sounds, music loop from `MUSIC.POD` (or a `.MOD`); `SOUND\SPLASH.WAV` from `MUSIC.POD` as the start and menu music; the menu's screen, track, Garage slider, GO and ordinary click sounds from `UI.POD`. The port prioritises commentary about the player's own race and does not announce unrelated world events. The announcer as the game has it (MONSTER_EXE_ANALYSIS.md 12, "Commentary (Trucksfx.c)"): its triggers, queue and shuffle bags, each phrase as one joined sound, its lines as message tags (the commentary's part of MTM2.loc), Options' voice and text switches. Pending: `RAINRF8` and underwater and cockpit sounds; blimp and helicopter-in-the-sky sounds; the weather phrases (`fog_`, `snow_`, `night_`) which the EXE does not reference; voice chat, Redbook tracks, force feedback. The game's Smacker videos (OpenPhotex `docs/SMK.md`): the start videos and the race videos, copied when the setup asks for them |
| M12 | **Done apart from the items below.** The course map (Map key, Tab or M; Names key N: the SIT's primary course as a double-line road, centred on the player and turning with its heading, trucks as pulsing plus signs with their place; from `0x4e2410`), the chase gauges laid out as in the game with the red `NEEDLE.BIN` needle, the Dashboard key (G), an MPH or KPH Speed option, the HUD's Lead and Back gap, the HUD text in the game's grey with its shadow and 15 px rows, all ten camera views (the View key V, Shift reverses: the chase cameras with the exe's distances, pitches, heading offsets, zooms and terrain avoidance; BlimpCam and RaceCam are the port's own approximations), the cockpit view (the eye at (0, 4, 1) ft in the body frame, the panel, needles, steering wheel frames, shifter, shift light and a live rear-view mirror from `COCKPIT.POD`) the finder ring (Finder key F, any view), the caption bar for every in-race message (camera changes read `Chase Far of Bear Foot`) and eased camera changes. Left: the cockpit's side and rear panels (looking left, right and back), the View keys that turn and zoom the chase camera, the real BlimpCam (follows the blimp) and RaceCam (trackside) routines, and the pitboard (no drawing code found, probably unused) |
| M13 | **Done apart from the items below.** Crash damage as `core/TruckDmg.c` does it (exe analysis 10): the 12 hull points are the zones, each step a hull point is in contact the sim reports it with the impact force, the zone's level (0 to 3) rises and the body's vertices within 2 ft (1.5 ft for zones 5 to 12) are pushed in along the zone's direction by a little more at every level (OpenPhotex `truck/damage.ts`, `render/truck-object.js` `dent`), for every truck. Damaged trucks play `suspen1`/`suspen3` on impact. The X key toggles it with the game's messages in the caption bar and repairs every truck when it goes off; Options has the switch. The game's own default is off, the port's is on. Left: the knocked lights, the scrape sparks, `GOODY.BIN` parts, and the lower levels of detail (the port draws one body model) |
| M14 | **Done apart from the items below.** The recorder keeps a frame every quarter second (a record per truck, one per object that moved) in a ring of 2240 records through every race (`game/replay.js`); the results screen's Instant Replay button plays it back in the race's own scene with the VCR controls (play, pause, rewind, fast forward, slow, frame step, scrub, camera on any truck in any of the ten views, zoom and rotate, damage replayed from the damage codes), and Save writes the game's own `.rpl` text format (OpenPhotex `parseMtmReplay` / `writeMtmReplay`), which Options > Open replay reads again, so replays from the game and the Community Patch play too. The race now ends as the game's does: the simulation goes on after the player finishes, with the RaceCam, and the results come 5 s after the last truck. Left: sound in the replay, shadows and the lens flare in the replay, the game's own results-screen replay window and the demo (`.dmo`) files |
| M15 | **In progress** (`MULTIPLAYER.md`). Step 1 is built, to be tested against the retail game: the DirectPlay helper in the OpenMTM2 Server project, the game's lobby and race protocol (`src/net/`), remote trucks in the simulation, the Connect and Multiplayer screens, and chat, waiting and results in the race. Step 2's rooms are built and passed their first play test: the room server daemon (`openmtm2d`), the room protocol (draft of version 1), the room session and the Online rooms screen with room codes and invite links. The DirectPlay gateway (classic rooms the original game joins) is built, to be tested with the retail game. Extension modes (Hockey, Soccer, Tag, Cops & Robbers, Race & Rumble) play in online rooms, judged on the room owner's machine. Sub-step 1b is built, to be tested with CP3: CP3's own UDP direct connect, traced into MONSTER_EXE_ANALYSIS.md 14.5 and spoken by the helper. Still to do: the CP3 handover. Plan: Each machine owns its truck, as in the game (MONSTER_EXE_ANALYSIS.md 14). Step 1: classic TCP/IP play with retail 2.00.42, the patched retail and CP3 through DirectPlay, by a local Node helper (the browser cannot open sockets); then CP3's own UDP direct connect (sub-step 1b). Step 2: online rooms through the OpenMTM2 Server, a separate zero-dependency Node project that runs headless as a daemon, over a WebSocket relay, with an optional DirectPlay gateway for retail players. Last: the room protocol written up for the CP3 developer to review, so CP3 can offer rooms beside its existing connections. Both steps bring their screens: Connect, the lobby (classic `NETWORK.BMP` skin and modern), the server browser, and in-race chat, waiting and results |
| M16 | Community Patch 3 support (the CP3 author's docs: ENGINE_LIMITS, AUTHORING_HD_ART, CPOD_LONG_NAMES, MONVERT_HANDOVER, GLTF_EXTRAS_SPEC, TERRAIN_DETAIL_MASK, written descriptions only: he provided no source code; JSTrackViewer and JSTruckViewer as references). **Done:** the build is read from `MONSTER.EXE` (above 2.00.42 a community patch, below 2.00.41 a beta) and the menus start modern on a patch, classic otherwise (Options: Automatic, Classic, Modern); POD.INI mounts as on retail. HD art by stem (`ART\<stem>.PNG` → `.TGA` → `.RAW`, square powers of two 32 to 1024, JSTrackViewer's decoder) for models, trucks, the blimp, helicopter and previews, and the sky; `<stem>_N` normal maps (DirectX green-down) on lit materials; `MRGL_MATERIAL` flags mapped as JSTrackViewer does (unlit, alpha test over blend, two-sided, tint, additive, no depth write, Phong specular and emissive, MATERIAL2 normal strength); `.SI2` tracks in the catalog (preferred over a `.SIT` of the same stem); box type 12 lights from the SIT's `L` block (OpenPhotex `parseSitLight`: pool radius on the ground, lamp height, colour, glow sprite and cone, brightness, aim offset), lit at night with the 8 nearest as real lights; box type 13 movers (travel like a train, no horn or crossing bell); four-tire sets (`16FR/16FL/16RR/16RL`). Also done: HD terrain art (scaled to 256 px tiles in the atlas), `_AO` maps (ambient light only), the glass `TEXSOLID` second pass, the MTM1 tracks CP3's GAME.POD carries (a SIT whose level is missing, such as MTM1's HILLCLIM, is left out of the list), Professional's course 2 for every truck (MONSTER_EXE_ANALYSIS.md 9), drag races (an addition, 6.4: one pass by the rules the CP3 author described in writing, with no source code provided, with prestaging and staging by hand or by Auto Stage, the half-second tree, the beams broken by the front tyre, red lights, the lane, reversing and timeout disqualifications, the re-run flag, the timing slip, lane 1 on the SIT's course 2 or the mirrored course, and one opponent or none) and a Rumble driver for the computer trucks (an addition, `game/rumble-ai.js`: a flow field to the zone over the ground and the ground boxes, tables as a second layer, jumps off rising ground with a run-up, holding and pushing in the zone). The terrain detail mask and detail normals (`<level>_MASK`, `<level>_DTL` or a generated pattern, world space every 64 ft, strength 1x to 5x by the mask with occlusion at 0.6 of it), HD ground tiles' `_N` maps as a second atlas, and the sky reflected by materials with `reflectivity` and by glass; Options switches Terrain detail and Reflections (written from the docs alone: no track with a mask or a reflective material was at hand to check them against). `MRGL_TEXTURECYCLE` animated textures (MTM1's helicopter rotor), 15 frames a second. **Not done:** a view-angle Fresnel term, `.TXV` track version records. |
| VR | **Done in an emulator, not yet on a headset** (`docs/VR.md`): WebXR `immersive-vr` with six degrees of freedom at life size; a cab view from a seat read off the truck's body, inside a roll cage with the game's own dials, and two chase views; horizon lock; the controllers as the game's joystick, or the hands held as on a wheel; pause, options, race setup and results on boards in the headset; `tools/serve.mjs` serving the game folder to a headset's browser, which then keeps the app and the game and needs the PC no more (a service worker and a copy of the app, `docs/ARCHITECTURE.md` "Without a server"). The renderer was made cheaper for it with instanced scenery and one block-based wrapped world, with terrain in chunks. Pending: a run on real hardware and what it shows; hand tracking; the remaining menus in the headset |
| Scenery | **Done, checked on the flat screen only** (`docs/VISUALS.md`): scenery of the port's own, each part with a switch on the Options screen's Scenery page. The page leads with a preset, Auto, Off, Low, High or Max, and Custom is the one that shows the switches. Each part off draws as before. The ground smoothed (a cubic patch on each of the game's triangles with its creases rounded, relief on ground too steep to drive, an adaptive mesh at two levels of detail cut finest where the cameras are, drawn trucks seated on it; the simulation untouched). Water with waves, the level's sky in it, light through its depth from a map of the ground (the bed seen through it, black in the dark), a shore, a view from under it, and ice in Snow. Fog as a layer the eye looks through, in every material, with the sky veiled by it, lying on a floor that follows the land and the course so a truck climbs out of Foggy on a crest; rain and snow as fields in the air placed by the graphics card. In Rain, wet ground and puddles where water would stand. In Snow, snow with depth: deep on level ground, thin on slopes and clear along the course, lifting the ground as it settles. No rain or snow under bridges and in tunnels. Light of the port's own in the enhanced look: a sun in the colour of its hour, the sky's and the ground's light in the colours of the level's own art, the ground casting shadows, a shade under each truck, trees lit as round things with clean edges, and a curve that rolls bright light off. The ground's tiles filtered for the distance, with grain over them and cliffs that do not smear. A deeper haze, and the game's backdrops seen through it, off by default. Trucks that mirror the sky and glint, on matt tires. Lamps of the port's own: lenses that glow, beams as light in the air, tail lamps that run dim and brake bright, headlights on the ground by each truck's switch, lamps that move with a dent. On the flat screen, bright lights that glow. Fog whose banks and wisps stand in the air, a snow line that wanders instead of following the mesh, ice in plates that stars where a truck lands on it, and what the trucks throw up and leave behind (dust that billows and takes the light, powder, chips, mist, drops, clods, sparks that streak from the body where it strikes and only at speed, bubbles under water, smoke and rubber from tires that slide or spin, ruts from every tire pressed into earth and snow), in the instant replay too. Pending: a run in a headset, where none of it has been seen; ruts that lower the snow's own surface (they are drawn on it); a drawn lightning bolt; shadows of the placed models in the wrapped copies of the world; a zoomed camera (BlimpCam, RaceCam) still takes its shadows from cascades fitted round the camera, which are coarse that far from it |
### M9 menu layout refinement

The classic menu controls use the empty regions and labels already present in the `UI.POD`
backdrops:

- Start contains only the Web Page, Monster Demo, Monster Manual and Driver Check-in switches.
  Web Page opens `https://mtm2.com/`; the demo and online manual remain deferred. Menu music is
  requested as soon as the installed game boots, subject to the browser's autoplay policy.
- Driver Check-in has one editable driver-name combo box. Choosing an existing name selects that
  profile; entering a new name creates it. The skill selector has no extra label. Truck selection
  is on this screen only, above the future mini-garage truck preview.
- Races lists every available race type in one two-column Track Name and Track Type table. The
  selected track labels the small value as Laps or Minutes immediately to its left and applies the corresponding amount.
  Its stock BMP fills the preview region, Weather lists only the track's allowed weather, and Computer
  Opponents opens a two-list dialog for choosing the actual CPU trucks.
- Garage contains tuning only. The transfer display combines its value with the tire-cut letter
  (`s`, `m`, `d`) and suspension letter (`s`, `m`, `h`), for example `1500 m/s`.
- Hall Of Fame always lists every available track in the track selector. Its one table follows the
  artwork's columns: Place, Player, Truck display name, Skill Level, Points and Time. Points remain
  blank where the stored result has none.
- Every framed menu screen has an Options button at the top right. It opens a modal containing the
  available settings, with Hall Of Fame, Use a different install and Clear browser game data
  actions at the bottom. Clearing is confirmed first and removes the copied install, profiles,
  Hall Of Fame entries and preferences.
- Winner's Circle leaves the first- and second-place black panels empty for future 3D truck
  previews. The table follows the artwork's Place, Player Name, Truck, Skill Level, Points, Time
  and Fast Lap columns without drawing a second header row.

---

## Verification

**1. Formula tests (OpenPhotex, synthetic, hand-computed)**
- Engine: T(2000) ≈ 1699.4 lb ft, T(6000) ≈ 1056, the ×0.9 and ×1.1 gains.
- Suspension: soft front k ≈ 2068 lb/ft, c = 3.5√k.
- Wheelbase clamp: +7 / −6 ft becomes +6.3 / −5.3.
- Transfer table and difficulty scaling.
- Grip: μ × cut factor × 1.75 × weather for all 13 types.
- C(α) at every table point and midpoint; the 10 ft/s floor; friction circle on Intermediate but not Rookie.
- Contact support split for 2, 3 and 4 contacts.
- Euler: ±13 clamp and the gimbal-guard continuity.
- Terrain: both triangles of even and odd cells, wrap, snow freeze.
- Control ramps and steering exponent.
- Checkpoint direction test, splits, Summit scoring with its cooldown, countdown at exactly 3.0 s.

**2. Invariant tests (synthetic worlds)**
- Rest at static sag (within 1%) on soft, medium and hard.
- Static hold on a slope.
- Free fall at g.
- Energy never increases after landing with the throttle closed.
- Stopping distance at least `v²/(2·0.8·μ·K·g)` and consistent across dt of 1/30, 1/60 and 1/120.
- Top speed per gear no higher than the rev-limit speed.
- No tunnelling.
- Penetration never deeper than 0.25 ft after the post-step.
- Byte-identical snapshots across two runs.
- No NaN across 10k random starting poses.

**3. Headless races (OpenMTM2 `tests/headless-race.test.mjs`, skip without an install)**
- 8 CPU trucks, 3 laps, every Circuit and Rally track, all three difficulties.
- Assert: everyone finishes; checkpoint order is monotonic; helicopter use stays bounded; no NaN; nothing goes below the terrain skin; placings are consistent.
- Lap times are logged for information, never used as targets.

**4. Stock tests (OpenPhotex):** course counts per track, continuous arc headings, terrain orientation, and every stock KLP, SOUND, SUN and powerbig file parses.

**5. In the browser:** dev overlays (16 contact points with normals and force arrows, physics-versus-mesh height heatmap, course arcs and AI aim points, checkpoint boxes, step-time graph) plus a manual checklist per milestone.

**6. Optional:** a qualitative comparison with CP3 `.rpl` replays (lap-time band, finishing order). Never used for tuning.

---

## Risks

| Risk | Mitigation |
|---|---|
| The autopilot needs the arcs and bank that are built at load time | Trace them first in M2; the sim uses only raw-feet course fields, never the editor-space ones |
| Physics doc §13 details are still open | Read them from `re/` into the doc before porting (M6); until then the `+0x5a0` weight is 0 |
| Terrain orientation and diagonal parity, renderer against physics | One shared parity function, the mesh-versus-sampler test, the SIT rest-height test |
| Left-handed game frame against right-handed three.js | All conversion in `render/world-frame.js`, tested with known headings |
| Step-dependent laws | The `REFERENCE_DT` constant; invariant tests at three step sizes |
| Which SIT boxes are solid | Confirmed in M5 (physics 14.15) |
| WAV codecs (ACM/ADPCM) | Check in M11; OpenPhotex decoder as fallback |
| Safari OPFS writes are worker-only; storage quota | Copy from the asset worker; request persistence and show the space used |
| Every sim change re-vendors into two repos | Keep a sub-barrel with stable exports; run JSTrackViewer's tests on every vendor |
| Performance with 8 trucks and up to 600 ground boxes | Sphere culling and 3×3-cell locality; budget < 4 ms per step for 8 trucks |
