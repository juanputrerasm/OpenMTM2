# Community Patch 4 beta 0.56 hotfix 2: what is new in the build

What `monster.exe` 2.0.53.4 really contains compared with beta 0.55 hotfix 3, so each feature can be ported or left out.
The executable is the source. The changelog served only as a checklist.

The Community Patch 4 developer, Fila, **provided no source code**. Everything here comes from our own analysis of the
binaries, and this file holds facts and constants, no decompiled code.

**How sure each claim is**

| Mark | Meaning |
|---|---|
| CONFIRMED | seen in the code of this build |
| INFERRED | follows from code that was only partly read, or from the EXE's own texts |
| POST ONLY | said on the forum; not located in the EXE |
| UNKNOWN | looked for, not settled |

Nothing was run: no claim here comes from playing the game. Addresses are for this exact build. World units are 1/256 ft.
Limits of the EXE are recorded as facts, not as things to port.

## 1. The build

| Item | Beta 0.56 hotfix 2 | Baseline: beta 0.55 hotfix 3 |
|---|---|---|
| `monster.exe` | 21,515,264 bytes, MD5 `947b811b738c4ae84bbf98581102bb4a`, built Dec 29 2026 | 18,811,392 bytes, MD5 `71315a77b05051de74e3d57b8725c489` |
| `trid3d11.dll` | 2,726,400 bytes, MD5 `b448fc9a164b34d01278469678f3f150` | 2,554,880 bytes, MD5 `1428a6903c0d581d05eafce1f171dc92` |
| `trivk.dll` | 8,536,576 bytes, MD5 `71e706ddec597349cbd3cb21dc896292` | 6,685,184 bytes, MD5 `4854a752fc430658d7e81b2504b6dfe2` |
| Version text | 2.0.53.4 | 2.0.52.6 |
| Network version | **0x3504** (CONFIRMED) | 0x3406 |

- Source: `Beta0.56hotfix2.zip`, forum.mtm2.com t=7586. It includes hotfix 1.
- Decompile: `re/cp4b10/` (git-ignored), made with `tools/re/decompile.sh cp4b10`.
- The renderers were compared by their shader text and strings only. They were not decompiled.

## 2. Decision table

- **In EXE**: yes, partly, or not found.
- **Affects**: L look, P physics, A computer trucks, O online, F files, G game and menus.
- **Ports today**: OpenMTM2 and OpenMetalCrush (OMC), both on `develop` at 0.8.3. One entry means both are alike.
- **Size**: S about a small change in one area, M several files, L a project of its own. These are estimates per port.
- **Port?** is yours to fill in.

### Trucks

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| T1 | Own models and positions for bars, shocks and driveshafts per axle ([3.1](#31-new-truck-keys)) | yes | when the `.TRK` has the keys | L F | no; keys not in OpenPhotex | M | OpenPhotex reader and writer | |
| T2 | Third axle, "6 axis" trucks ([3.1](#31-new-truck-keys)) | yes | when the `.TRK` has the keys | L F | no | M | T1 | |
| T3 | Bars and shocks always 3D, no sprites ([3.1](#31-new-truck-keys)) | partly | on | L | no: ribbons that face the viewer | S | | |
| T4 | `.TR2` trucks ([3.2](#32-tr2-trucks)) | yes | on | L F | **yes, this is our format** | none | | |
| T5 | Cloth flags on `.TR2` trucks ([3.2](#32-tr2-trucks)) | yes | on | L | **yes** | none | | |
| T6 | Visual wheelspin ([3.3](#33-visual-wheelspin)) | not found | unknown | L | only in the MTM Drivetrain extension | S | | |
| T7 | Dirty Trucks ([3.4](#34-dirty-trucks)) | yes | **off** | L | yes, our own (`truckGrime`, on) | S to compare | | |

### Weather

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| W1 | Time of day separate from weather ([4.1](#41-time-of-day-and-weather)) | yes | day, clear | L P O F G | no: one list, 0 to 8 | M | room protocol, saved races, replays | |
| W2 | Advanced Snow: ground, relief, sparkle, flakes ([4.2](#42-advanced-snow)) | yes | **off** | L | own snow cover and volumetric snow | M | | |
| W3 | Snow trails and puffs on snow textures in any weather ([4.2](#42-advanced-snow)) | yes | unknown | L | tire tracks, but not this rule | S to M | | |
| W4 | Snow on props ([4.2](#42-advanced-snow)) | yes | with W2 (INFERRED) | L | not checked | S to M | W2 | |

### Objects and physics

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| P1 | Vehicle crush from a `MCRU` record ([5.1](#51-crushable-vehicles-mcru)) | yes | when model and object ask for it | L P F | no; own crush for top-crush cars only | L | OpenPhotex, BinEdit files | |
| P2 | Own center of gravity from a `MPHY` record ([5.2](#52-center-of-gravity-and-accurate-hit-spin-mphy)) | yes | when the model has one | P F | no | M | OpenPhotex | |
| P3 | Accurate Hit Spin ([5.2](#52-center-of-gravity-and-accurate-hit-spin-mphy)) | yes | **off** | P O | no | M | P2, host rule | |
| P4 | Pushed props stay grounded ([5.3](#53-props-ramps-and-loops)) | yes | on | P | no | S to M | | |
| P5 | Loops made of ground boxes ([5.3](#53-props-ramps-and-loops)) | yes | on | P | only loops of surface models | M | | |
| P6 | Fixes for modern ramps ([5.3](#53-props-ramps-and-loops)) | partly | on | P | not checked | unknown | | |
| P7 | Reverse fix ([5.4](#54-engine-and-gearbox)) | yes | on | P | no | S | | |
| P8 | No automatic gearbox penalty ([5.4](#54-engine-and-gearbox)) | yes | on | P | no: retail's x0.9 is still applied | S | | |
| P9 | Faster code for trucks hitting objects (speed only) | not found | on | none | does not apply | none | | |

### Computer trucks and handling

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| A1 | New race AI ([6.2](#62-race-ai)) | yes | **on**, Garage switch | A | own additions to retail's autopilot | L | | |
| A2 | AI personalities ([6.3](#63-personalities)) | yes | on, offline only | A | no | M | A1 | |
| A3 | New drag AI ([6.4](#64-drag-ai)) | yes | on, no switch | A | own drag driver | L | modern drags | |
| A4 | New rumble AI ([6.5](#65-rumble-ai)) | yes | on, no switch | A | own rumble driver | L | | |
| A5 | AI speed 50 to 130 %, with a default per race type ([6.1](#61-the-ai-speed-slider)) | yes | 100 / 100 / 100 | A G | one value, 70 to 130 % | S | | |
| A6 | AI speed remembered per race ([6.1](#61-the-ai-speed-slider)) | yes | on | A G F | no | S | A5 | |
| A7 | Rookie, Intermediate, Professional handling for the human truck only ([6.6](#66-handling-levels)) | yes | Professional | P G O | one `difficulty` for the race, Intermediate | M | | |

### Game

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| G1 | Instant Restart ([7.1](#71-instant-restart)) | yes | on | G | no | M | every sim state must be restorable | |
| G2 | Camera FOV and Cockpit/Hood FOV ([7.2](#72-field-of-view)) | yes | 100 % / 100 % | L G | outside views only (`chaseFov`) | S | | |
| G3 | Own music from a folder, shuffle ([7.3](#73-music)) | yes | off | G | jukebox plays mounted music only | M web, S OMC | folder access in the browser | |
| G4 | MTM1 CD music and changing CD songs ([7.3](#73-music)) | yes | song keys on | G F | jukebox yes, MTM1 track mapping not found | S | the music POD | |
| G5 | Hide the replay bar with Hide and Tab ([7.4](#74-replay)) | yes | shown | G | Tab changes the watched truck in ours | S | another key | |
| G6 | Evo Inertia Cam rework ([7.5](#75-cameras)) | yes | choice | L | own Inertia view | S | | |
| G7 | Camera Follows Slope rework ([7.5](#75-cameras)) | yes | choice | L | not found | S to M | | |
| G8 | New 3D cockpit, with low and high detail PODs ([7.6](#76-cockpits)) | partly | on | L F | own 3D cockpit code | content only | permission for the art | |

### Online

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| O1 | Drag weekends online ([8.1](#81-drag-weekends-online)) | yes | host's choice | O | offline only | L | server, both ports | |
| O2 | AI trucks in an online weekend ([8.1](#81-drag-weekends-online)) | yes | host's choice | O A | no | L | O1 | |
| O3 | Host sets Accurate Hit Spin and AI speed ([8.2](#82-rules-the-host-sets)) | yes | on | O | host rules exist for our own settings | S | P3, A5 | |
| O4 | Pod Manager in the lobby ([8.3](#83-missing-files-in-the-lobby)) | yes | on | O G | downloads exist; lobby only says "no track" or "not installed" | M | | |
| O5 | Network version 0x3504 and its packets ([8.4](#84-packets)) | yes | | O | we announce 0x3406 | M to L | W1, P3, O1 | |

### Graphics

| # | Feature | In EXE | Default | Affects | Ports today | Size | Depends on | Port? |
|---|---|---|---|---|---|---|---|---|
| R1 | Racing line on ground boxes and over short gaps ([9](#9-rendering)) | not traced | on | L | on ground boxes: not checked | S | | |
| R2 | TAB map fixes ([9](#9-rendering)) | not traced | | L | does not apply | none | | |
| R3 | Headlights on world meshes ([9](#9-rendering)) | not traced | | L | not checked | unknown | | |
| R4 | Cockpit 50 % brighter in shadow ([9](#9-rendering)) | not traced | with cockpit shadow | L | own cockpit lighting | S | | |
| R5 | No sun glare on tires in shade ([9](#9-rendering)) | not traced | on | L | not checked | S | | |
| R6 | Guards for low memory and a lost graphics card ([9](#9-rendering)) | yes | on | G | not checked | unknown | | |

## 3. Trucks

### 3.1 New truck keys

CONFIRMED: reader `140467550`, writer `140468240`, loader `14094d590`. Each key is a line in the `.TRK`, followed by a line
with its value, as in retail.

| Keys | Value |
|---|---|
| `rearAxleModelName`, `rearAxle2ModelName` | model name |
| `frontLinkBarModelName`, `rearLinkBarModelName`, `rearAxle2LinkBarModelName` | model name |
| `frontLinkBar2ModelName`, `rearLinkBar2ModelName`, `rearAxle2LinkBar2ModelName` | model name |
| `frontShockModelName`, `rearShockModelName`, `rearAxle2ShockModelName` | model name |
| `rearAxle2Position` | one number: where the third axle sits |
| `<axle>AxlebarOffset`, `<axle>AxlebarMidpoint`, `<axle>AxlebarAxleEnd`, `<axle>Axlebar2AxleEnd` | x,y,z |
| `<axle>ShockTop`, `<axle>ShockBottom` | x,y,z |
| `<axle>ShockSpacing` | one number |
| `<axle>DriveshaftPos` | x,y,z; not for `rearAxle2` |

`<axle>` is `front`, `rear` or `rearAxle2`.

- A named model that is missing is replaced by the standard part (loader) or left out (drawing, `14094c220`), and logged.
- The truck's bounding length grows with `rearAxle2Position` (`140954750`).
- Physics are the same as for four wheels: POST ONLY ("Physics they behave the same for now").
- Bars and shocks are drawn in 3D even without models: POST ONLY. `axlebar.raw` and `shock.raw` are still loaded
  (`14094e1e0`), so they probably remain the textures (INFERRED).

**Name clash.** Our `.TR2` specification calls itself MTM2.2 and its first line is `MTM2.2 truckName`. The post says BinEdit
gives the same name to `.TRK` files with the keys above. They are two different things. The EXE itself holds no text
"MTM2.2"; its writer puts `MTM%d truckName` (`140950350`). What BinEdit writes on that line was not checked.

### 3.2 `.TR2` trucks

CONFIRMED. This is the OpenMTM2 project's open format ([DESTRUCTIBLE_TRUCKS.md](DESTRUCTIBLE_TRUCKS.md)), now read by CP4.

| Part | Where |
|---|---|
| Reading a `.TR2`, truck kind 3 | `14094da90`, `140469fc0`, `140469a30` |
| Parts that break off | `140480090` to `140484fb0` |
| Hinges | `140469300` |
| Cloth flags | `140477120`, `140468890` |
| Own engine sounds, mono, 8 or 16 bit PCM | `14095b6c0`, `14095fb30` |

- When a `.TRK` and a `.TR2` share a name, the truck list shows the `.TR2` and hides the `.TRK` (`14045c5c0`, CONFIRMED). The
  `.TRK` is listed only when the `.TR2` cannot be read or fails a further check that the `.TRK` passes. This is our
  specification's rule too.
- In the lobby, "You race its .TRK - its .TR2 is switched off" means the POD with the `.TR2` is installed but turned off.
- The debug key `tr2Trucks=0` turns `.TR2` support off (`1404406c0`).
- Flags on ordinary trucks are planned, not present: POST ONLY.

### 3.3 Visual wheelspin

POST ONLY. The code that turns the wheels faster was **not located**, and there is no text or ini key for it.

The post says the engine throws away excess drive force, and that this now spins the wheel visibly. Such a cut exists in the
drive force function (`14090d730`): the force is limited to what the tire can hold and the rest is dropped. That makes it the
likely input (INFERRED). A port does not need Fila's code for this, but its look would be our own.

### 3.4 Dirty Trucks

Ini `[Graphics] dirtyTrucks`, default 0. Menu: Graphics, Advanced. CONFIRMED for the key; the rest is from the renderer's
shader text (CONFIRMED there).

- Four layers: dust, mud, snow and wetness.
- Kept for 12 areas of the body and 4 tires per truck.
- Most dirt: tires 0.90, low on the body 0.80, middle 0.55, top 0.35. Glass takes a third.
- Water washes it off.

Our `truckGrime` does the same job and is on by default.

## 4. Weather

### 4.1 Time of day and weather

CONFIRMED: `14031b6c0`, Races screen `1402d90b0`, names `140974270`.

| Value | Weather | Time of day |
|---|---|---|
| 0 | Clear | Day |
| 1 | Cloudy | Dusk |
| 2 | Foggy | Night |
| 3 | Dense fog | Pitch Black |
| 4 | Rain | |
| 5 | Snow | |

- Ini: `[Game] weather` (0) and `timeOfDay` (-1: work it out from the old value). `[Graphics] useRandomTime` starts as the
  random weather setting.
- Old single values still work: 6, 7 and 8 become Dusk, Night and Pitch Black with clear weather.
- Replays (`14035f560`) and saved games (`14045ac50`) hold both, and old files still load.
- Online, packet 0x2c carries the time ([8.4](#84-packets)).
- Known fault: dusk colors are lost under rain and snow (POST ONLY, acknowledged by Fila).

### 4.2 Advanced Snow

Ini `[Graphics] advancedSnow`, default 0 (CONFIRMED). The figures are from the shader text and the EXE's snow map code
(`14049d630`).

| Part | What it does |
|---|---|
| Snow map | worked out once per track for the whole world; without the memory for it, the old snow is drawn |
| Depth of cover | at most 0.55 on roads, 0.90 on open ground |
| Where it does not lie | walls, and under roofs, thinning over 14 ft |
| Relief | three sizes: 8, 32 and 512 ft |
| Sparkle | out to 90 ft |
| Trails | ruts at 64 texels per 32 ft tile; they fill in again over 240 s |
| Flakes | three nested boxes: 64x48x64, 128x96x128 and 256x160x256 ft; fall at 3 to 6 ft/s; stop under roofs; none nearer than about 10.5 ft |
| Props | get snow too |

**Snow textures in dry weather** also take ruts (a separate ruts-only mode in the shader). Whether that mode needs
`advancedSnow` is UNKNOWN. The snow puffs there are POST ONLY.

## 5. Objects and physics

### 5.1 Crushable vehicles (`MCRU`)

The new alternative to top-crush: a car that dents where the tires press it. CONFIRMED unless marked.

**When it applies** (`14091bf30`, `1406cc800`)
- The object is a box of type 5 (vehicle), with the crush side enabled in Traxx. The box field was found; that it is
  Traxx's option is INFERRED.
- Its model has a `MCRU` record.
- The car then stops being a solid ground box.

**How it behaves** (`14091cf40`, `14091e450`)
- Every vertex has its own amount from 0 (intact) to 1 (crushed) and moves between its two positions.
- The amounts grow each tick from the points of the trucks that press on it. Up to 10 trucks are handled.
- Replays show the dents.

**The record** (parser `140311b30`, loader `1403116b0`), at the end of the `.BIN`, before `MPHY` if both exist:

| Part | Content |
|---|---|
| Header, 0x20 bytes of i32 | [0] version, above 0. [2] a parameter, probably how far a tire sinks in (INFERRED). [7] vertex count, equal to the model's and above 2 |
| One entry per vertex, 16 bytes | crushed x, y, z as i32 in model units, then a fourth i32 (UNKNOWN) |
| End | i32 0, the tag `MCRU`, the record's size |

EXE limit, as a fact: crushable cars and top-crush objects share 100 places.
Debug keys: `crushStep` 1, `crushFlat` 1.

Further tweaks to stop trucks hanging on crushed cars: POST ONLY, not told apart from the rest of the crush code.

### 5.2 Center of gravity and Accurate Hit Spin (`MPHY`)

**The record** (CONFIRMED: `14031a920`, `14031ad20`, `14031acc0`), last in the `.BIN` after its ending opcode:

| i32 | Meaning |
|---|---|
| 0 | version, above 0 |
| 1 | flags: 1 = has a center of gravity, 2 = has a spin factor |
| 2 to 4 | center of gravity x, y, z in 1/256 ft, held within 95 % of the box |
| 5 | spin factor, 16.16, held to 0.25 to 4; 1 if absent |

The record's size (at least 0x20, a multiple of 4) is 8 bytes before the end and the tag `MPHY` is the last 4.

**Accurate Hit Spin**: ini `[Game] hitSpin`, default 0; Options, Game (CONFIRMED: `1401b7000`, `1401b7070`, `1402b4020`).
- A hit pushes at the point of contact and turns the object about its center of gravity (`1400e77c0`, `1400e8ea0`,
  `1400dba10`, `1400e0070`). The spin factor scales the object's resistance to turning.
- Always off in classic collision mode (`1403451d0`).
- The host decides online ([8.2](#82-rules-the-host-sets)).
- The code reads as acting on objects with a `MPHY` record. The post says Graveyard's gates spin. Whether those stock gates
  get a default record is UNKNOWN, and it decides whether this does anything on stock tracks.

### 5.3 Props, ramps and loops

**Grounded props** (CONFIRMED, `1400ee020`). Ini `[Collision] sunkProps` 1 and `overlapProps` 1 (`1403483d0`).
- Each of the box's 8 corners is tested. A corner buried deeper than 0.25 ft may stay buried, by its depth less 0.2 ft.
- That allowance shrinks by half of the distance the corner travels, so a hit prop comes out of the ground gradually.
- Ground friction for props: 1.0 dry, 0.8 rain, 0.6 snow (`14007c2e0`).

**Loops** (CONFIRMED, `140918850`, `1406c9350`). Ini `[Collision] boxLoops` 1.
- At load, plain ground boxes (no model, no movement, no mass) are searched for chains that form a loop.
- Each member keeps the loop's axis, which the wheels then use.
- Not in classic collision mode.
- The post names Lupin Express as the track this fixes. Loops on tracks other than Kmaster's are still open: POST ONLY.

**Ramps.** New code pushes trucks out of ramps and has its own debug output (`rampPushDiag`, `rampspush_diag.txt`,
`rampsedge_diag.txt`). The rule itself was not traced.

### 5.4 Engine and gearbox

CONFIRMED by comparing the drive force function, `14090d730`, with 0.55's `140707900`.

- **Reverse fix.** In reverse, while the wheel still rolls forward, engine force is at least what the engine gives at 800 rpm.
  Before, it could be too weak to stop the truck and back it up.
- **Automatic gearbox.** The x0.9 on drive force for players with automatic gears is gone. It is part of retail MTM2, and
  our MTM2 physics apply it, so removing it there would change lap times.

## 6. Computer trucks and handling

### 6.1 The AI speed slider

CONFIRMED.

| Setting | Ini, `[Game]` | Default | Range |
|---|---|---|---|
| Race AI Speed | `aiSpeed` | 100 | 50 to 130 % (was 70 to 130) |
| Drag AI Speed | `aiSpeedDrag` | same as `aiSpeed` | 50 to 130 % |
| Rumble AI Speed | `aiSpeedRumble` | same as `aiSpeed` | 50 to 130 % |

- The three are the starting values for races that have no speed of their own.
- Changing the slider for a race stores it in `system\aispeed.txt`: one line per race, tab separated: track file, race name,
  percent (`140462860`, `140462990`, `1404625d0`, `140462ed0`).
- Tournament events keep their own stored speed. An online weekend uses the host's (`1402ec0d0`).
- Fila suggests 80 to 90, says above 100 does little now, and advises 100 for rumbles: POST ONLY.

### 6.2 Race AI

Ini `[Control] raceAI`: 1 or missing = new, 0 = original (setter `140441340`). CONFIRMED: only circuits and rallies obey the
switch; drags and rumbles always use their new drivers (`14052c050`).

What it does (INFERRED from the EXE's texts, settings and partial reading):
- It still follows the track's course, but on a racing line worked out for each of up to 5 courses.
- The line is tuned by practice rides in background threads. If they are not finished at the green light, trucks drive on
  the rough line. This matches the post: long tracks may need an Instant Restart to get the good one.
- Separate behaviors join the line after the start, keep room at gate posts, avoid others, give up a blocked pass and
  recover when stuck.

Settings, all `[Debug]`, read by `14052f360` (CONFIRMED). Percentages scale built-in figures.

| Key | Default | Range | Key | Default | Range |
|---|---|---|---|---|---|
| `a1Features2` | 8 | 0 to 63 | `a1CornerMargin` | 110 | 50 to 160 |
| `a1TerrainCaution` | 100 | 25 to 200 | `a1Recovery` | 2 | 0 to 2 |
| `a1YawDampPct` | 100 | 0 to 300 | `a1LookaheadPct` | 100 | 50 to 150 |
| `a1SteerAuthorityPct` | 100 | 80 to 130 | `a1HeadingGainPct` | 100 | 25 to 300 |
| `a1XtrackGainPct` | 100 | 25 to 300 | `a1UndersteerPct` | 100 | 0 to 300 |
| `a1SlipSatPct` | 200 | 25 to 200 | `a1AirThrottlePct` | 200 | 0 to 200 |
| `a1WedgePct` | 100 | 0 to 300 | `a1LineMargin` | 118 | 80 to 140 |
| `a1LineW` | 16 | 0 to 60 | `a1Room` | 90 | 0 to 90 |
| `a1Tune` | 1 | 0 to 2 | `a1Bold` | -1 | not read |
| `a1Line`, `a1Way`, `a1Join`, `a1GiveUp`, `a1Out`, `a1Run`, `a1Char`, `a1Ride`, `a1Air` | 1 | on or off | `a1CpRecover`, `a1Log`, `a1LineNudge`, `a1TuneWait`, `a1TuneHands` | 0 | `a1CpRecover` 0 to 1, others not read |
| `a1CharAre` | empty | up to 16 letters | | | |

Results claimed on the forum (POST ONLY):
- AI trucks finish ZS Rally, and complete a lap in Liberty City, slowly. Tracks without unplanned shortcuts work best.
- They hit fewer objects and moving trains, and are less reckless, except near the end of a race when a slower truck blocks them.

The driving constants were not all read. Porting this needs its own study.

### 6.3 Personalities

CONFIRMED: `140532ab0`, table `140e153c0`, start `140531f90`.

- Four characters: overconfident, calm, hesitant, error-prone.
- The choice depends only on the track's name and the trucks' names, so the same field always gets the same characters.
- The four strongest AI trucks get one each; the rest draw at random.
- They start to act 27 to 35 s after the green light.
- Only in circuits and rallies, only offline, and not in tournaments or drag weekends.
- The speed-like factors in the table are within 1 % of each other. Their exact meaning is INFERRED.

### 6.4 Drag AI

- It works out what a run will do with a copy of the prop simulation (`14007c5b0` to `14007df10`, CONFIRMED).
- When it cannot plan a run it falls back to the classic autopilot and logs why (`1400d0130`, CONFIRMED).
- It uses gear changes to control slides: POST ONLY.
- Debug keys: `dragTwPush` 1, `dragTwModern` 1, `dragTwMrProbe` 0, `dragLibGrip` 1, `dragLibGear` 1, `dragTwin` (default not
  read), `dragPassTest` 0.

### 6.5 Rumble AI

- It has named states, among them driving on, returning, standing on its nose, being thrown out and respawning (table
  `14124a768`, CONFIRMED).
- The 2 second respawn is gone, and Arena, Pyramid, HyperCube and ONAN Sunroom are playable; trucks
  return to the deck better and faster: POST ONLY.

### 6.6 Handling levels

CONFIRMED: Garage `1402c8570`, rules `140955560`, `140950d40`, `140955870`, `140954720`. The level belongs to the player and
applies to that player's truck only. Everything else in the game is Professional.

| | Rookie | Intermediate | Professional |
|---|---|---|---|
| Final drive ratio | x1.25 | x1 | x0.75 |
| Drive force costs no side grip | yes | no | no |
| Catch-up when in last place (`1408f49d0`) | yes | yes | no |

- Those are retail's own level rules, now per player. Catch-up is retail's too: 1 + 0.00005 per foot behind, counted to 1000 ft.
- Online, the grip and catch-up helps are off in drags, rumbles and drag weekends. The ratio stays.
- Rookie steering is softer: from the menu's text (INFERRED).
- The first start of this build sets every profile to Professional once (`handlingReset`, `1401b59a0`).
- The level travels in packet 0x10.

Our ports have the same rules behind `difficulty`, but default to Intermediate.

## 7. Game

### 7.1 Instant Restart

CONFIRMED: `14030f040`, pause menu `1402acae0`. Ini `[Debug] hotRestart` 1, not saved.

- When the race is ready to start, the game copies its whole state in memory: 9 state arrays and 28 blocks. A restart puts it
  back without loading anything.
- Hotfix 2 added it to drags (POST ONLY).
- It is refused in multiplayer, replays, demos, edit mode, resumed saved games and Parallel races, when the race clock is
  already running at the time of the copy, and when the level was reloaded or its weather changed.

### 7.2 Field of view

CONFIRMED: `140970000`, menu `1402b4020`.

| Setting | Ini, `[Game]` | Default | Range | Views |
|---|---|---|---|---|
| Camera FOV | `cameraFov` | 100 % | 70 to 130 | all other views |
| Cockpit/Hood FOV | `cockpitFov` | 100 % | 70 to 130 | modes 0 and 10 |

The percent scales the view's own lens. Modes 3 and 4 are never scaled, and two global states turn the scaling off (which
ones is UNKNOWN).

### 7.3 Music

CONFIRMED: menu `1402b64e0`, scanner `14020b5a0`, player `14020e090`, `14020e3b0`, `14020e530`.

| Setting | Ini, `[Sound]` | Default |
|---|---|---|
| Own music | `myMusic` | 0 |
| Shuffle | `myMusicShuffle` | 0 |
| Change CD songs | `cdSongKeys` | 1 |

- Songs come from the `Music` folder beside the game: `.mp3`, `.ogg`, `.wav`, sorted by name, subfolders not read.
- F11 and F12 change songs.
- MTM1 tracks play `MTM1_02.MP3` to `MTM1_13.MP3` (`140436560`), from `musicCDmtm1.pod` (POST ONLY for the POD's name).
- The post tells players to enable Change CD songs, but the build has it on by default.

### 7.4 Replay

- Hide removes the whole bar and Tab brings it back: "Tab hides and shows the bar - Space play/pause - Esc exits"
  (`1402adad0`, CONFIRMED).
- The helicopter fault in instant replay is fixed: POST ONLY.

### 7.5 Cameras

**Evo Inertia Cam** (CONFIRMED, `14096d220`). Only the two chase views.
- The camera moves back by up to 25 ft as speed rises to about 103 ft/s.
- That distance is scaled by the throttle, eased: letting off brings the camera in, braking faster still.
- Below 3 ft/s the throttle does not matter.

**Camera Follows Slope** (CONFIRMED, `14096f300`, `14096edb0`), rewritten.
- It takes 11 ground heights along the truck's heading, up to 150 ft ahead depending on speed, and uses the median slope, so
  one bump no longer tips the view. Ground boxes count as ground.
- Limited to 33.75 degrees either way, and held when the truck is about 14 ft or more off the ground.

### 7.6 Cockpits

POST ONLY: the new default cockpit has 57,000 vertices and is in `cockpit.pod` (about 80 MB, required). Lighter and heavier
versions are separate PODs mounted above it. A truck's own cockpit still wins. This is content, not an engine feature.

## 8. Online

### 8.1 Drag weekends online

CONFIRMED unless marked: start checks `140333fb0`, state `140335d60`.

- 2 to 8 people, on a drag strip. Everybody needs the track and the newest version; each person's game is asked before the start.
- The host fills the field: people only, or up to 4, 8 or 16 trucks. "16 is for up to 7 people."
- Each AI truck is driven by the computer of the person it races, so that person sees it without delay.
- The host's AI speed applies to all.
- Restarting no longer swaps the AI trucks: POST ONLY.

### 8.2 Rules the host sets

- **Accurate Hit Spin**: clients see "(host sets)". It lasts for the session and does not change the player's own setting
  (CONFIRMED, `1401b7050`, packet 0x2a).
- **AI speed**: for online weekends (CONFIRMED, `1402ec0d0`).
- **Original Physics** travels in the same packet 0x2a.

### 8.3 Missing files in the lobby

CONFIRMED: panel `1402a6fa0`, status texts `1402a9cc0`. The lobby shows which track or trucks are missing and downloads them
through the Pod Manager. The Pod Manager also accepts `.m2pod` format version 3 (it was 2).

### 8.4 Packets

CONFIRMED: receiver `140454f50`. A client must announce **0x3504**; the versions are compared when players join.

| Packet | Change | Content |
|---|---|---|
| 0x03, 0x0f | changed | names held to 19 characters, handling level to 0 to 2 |
| 0x0e, 0x14 | changed | extra checks for weekends; the weather in 0x14 is used together with 0x2c |
| 0x10 | used for handling | the player's handling level |
| 0x2a | 0x1c bytes | u16 at 0x18 Original Physics, u16 at 0x1a Accurate Hit Spin |
| 0x2c | **new** | time of day, i16 at 0x18, -1 to 3 |
| 0x2d | **new**, 0x31c bytes | drag weekend state, from the host only |
| 0x2e | **new**, 0x2c bytes | weekend signal (`140335b90`, `140337e20`) |
| 0x2f | **new**, 0x23c bytes | host to clients (`140335b10`); content UNKNOWN, probably more weekend results |

The fields inside 0x2d, 0x2e and 0x2f were not mapped. That is needed before a port can join a CP4 weekend.

## 9. Rendering

**Direct3D 11**, from shader text and strings:
- Advanced Snow ([4.2](#42-advanced-snow)) and Dirty Trucks ([3.4](#34-dirty-trucks)) are the two new systems.
- If the graphics card stops, a panel says so and the game tries to recover. If shadow memory is short, a smaller kind of
  shadow is used and the player is told.
- New switches: `[Graphics] d3dLog` 0 and `shadowInnerTiles` 0. Skid marks also changed.

**Vulkan** received fixes only, as far as strings show. The flicker on collision is POST ONLY.

These changelog lines were **not traced**, so they are POST ONLY: racing line on ground boxes and over gaps, TAB map fixes,
headlights on world meshes, brighter cockpit in shadow, sun glare on tires in shade, ground boxes drawn on large maps, and the
fixes for Kmaster's conversions.

## 10. The changelog against the EXE

### In the EXE, not in the changelog

- Network version 0x3504 and packets 0x2c to 0x2f.
- A **spin factor** per object next to the center of gravity.
- Rookie and Intermediate also bring back retail's **catch-up** for the last truck.
- `[Collision]` switches to turn off box loops, grounded props and overlapping props.
- Personalities do not act in tournaments, in drag weekends or online, and wait about 30 s.
- `.m2pod` format version 3.
- One-time reset of all profiles to Professional.
- Limit of 100 crushable objects per track.
- Developer keys, all `[Debug]`: `hotRestartAudit` 0, `testFreeMemMB` 0, `testFreeCardMB` 0, `snowMapDump` 0, `autoRaceFirst`,
  `autoRaceRestartTick`, `autoRaceRestarts` 1, `autoRaceWeather`, `autoRaceTime`, and a `mpDrag` group: `Auto`, `Copies` 2,
  `Version`, `SameTruck`, `Then`, `Hold`, `SlowLoad`, `Again`, `NoReady`, `Stall`, `Target`, `Dent`, `Fill`, `AiFoul`, `AiTruck`,
  `AiSlow`, `AiLeave`, `SimThread` -1. They serve testing and have no value for a port.

### In the changelog, not found in the EXE

- Visual wheelspin ([3.3](#33-visual-wheelspin)).
- The performance work on trucks hitting objects.
- Everything listed as not traced in [section 9](#9-rendering).

"Not found" means not located. It does not mean absent.

### Said differently

- "The whole game has one skill level" (hotfix 1) is only half true in hotfix 2: the human truck has three handling levels again.
- "Enable Change CD songs": it is on by default.

## 11. Removed

- **Skill levels** as a race setting, and the skill column in the Hall of Fame. Handling levels replace them for the player's truck.
- **Sonic Trucks**: the option and its key `sonicTruckFlag`. The menus and the ini reader no longer have it.
  The x1.1 force rule is still in the code (`14090d730`), and stored tournament events still carry a `SONIC` value
  (`1402ee310`, `1402f0470`) that sets it when the event is run (`1402ef1a0`).
  Both ports still offer Sonic Trucks.
- Debug keys `dragDrv2WarmAll` and `dragPlanRunInSettle`. `aiSlipSatPct` and `aiYawDampPct` became `a1SlipSatPct` and
  `a1YawDampPct`.

## 12. Known problems and unfinished work

All POST ONLY, from the thread up to Dec 29 2026.

**Said by Fila**
- None of the three AIs is final. They work best in clear weather; rain and snow are not tuned.
- The race AI cannot take shortcuts, and still tends to form a line.
- Splitting trucks over several courses (2 fast, 0 backup and map, 1, 3 and 4 alternates) is not ready.
- Personalities need more work. The S drag works only with the classic drag AI.
- AI speed for tournament races is still to be done.

**Said by testers**
- Good AI speeds: circuits and rallies 85, straight and J drags 90 and 85, O, Paper Clip and Crossover 80.
- Baja Run is not fully fixed, and the pit lane shortcut on Terramar confuses the AI.
- Some textures still fail to load for one tester.
- Bigfoot in Cale's `truck2.pod` lacks some `.BIN` files.

## 13. Still to settle before porting

| Question | Matters for |
|---|---|
| Do stock props without a `MPHY` record react to Accurate Hit Spin? | P3 |
| Fourth value per vertex and parameter [2] of `MCRU` | P1 |
| Fields of packets 0x2d, 0x2e and 0x2f | O1, O2, O5 |
| Full driving rules and constants of the three AIs | A1, A3, A4 |
| The ramp rule | P6 |
| What BinEdit writes as the first line of an "MTM2.2" `.TRK` | T1, T2 |
| Do snow ruts on snow textures need Advanced Snow? | W3 |
