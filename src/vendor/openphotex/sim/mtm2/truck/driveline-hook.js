/*
  A host's own driveline. NOT the game's: an opt-in host choice (StepContext `driveline`, OpenMTM2's extensions). Where
  one is given it takes the place of the game's gearbox, engine, brakes and tire forces for that truck; the springs, the
  ground, the hull, the drag and the integration stay the game's. Without one `stepTruck` is the game's, to the bit. No
  handling rule lives here: the host brings its own. `stepEvoTruck` (sim/evo/step.ts) takes one in the same way.

  A driveline that works from forces and momentum needs the step to agree with itself, so with one:
  - a tire's grip comes from the same load that holds the truck up, the damper's share included;
  - the speeds a wheel is given are those it would have at the end of the step without tire forces;
  - the forces along a sloping ground are turned into the body by the transpose of the way the speeds were turned out;
  - turning is damped by the truck's real speed, without the game's least of 150 ft/s.
  Under 4x4 Evolution's model, besides, a tire has its own CF alone: what the game takes off it for the wheel, the brakes
  and the handbrake stands in for forces a driveline works out, and the handbrake does not press the rear pedal.
*/
export {};
