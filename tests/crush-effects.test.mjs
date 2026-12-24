/* What flies off a crushed car (src/game/crush-effects.js): by how much goes down and how fast, and only then. */
import test from "node:test";
import assert from "node:assert/strict";
import { CRUSH_EFFECTS, createCrushedCars, paintColour, puffLook } from "../src/game/crush-effects.js";
import { toSceneMatrix } from "../src/shared/scene-frame.js";

/** A flat plate split into squares, as a part's mesh. */
function plate(w, y, l) {
  const positions = [], normals = [], uvs = [], indices = [], n = 12;
  for (let k = 0; k <= n; k++) for (let i = 0; i <= n; i++) { positions.push(-w / 2 + (w * i) / n, y, -l / 2 + (l * k) / n); normals.push(0, 1, 0); uvs.push(i / n, k / n); }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const a = k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; indices.push(a, c, b, b, c, d); }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices) };
}
// A car lying along the world's x, as Arizona's do (psi 90 degrees), with its floor on the ground at 0.
const quarter = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const fleet = (pos = [500, 1, 500]) => createCrushedCars([{ crushCar: 0, body: [plate(6, -1, 15), plate(6, 1, 15)], cab: [plate(5, 1.6, 6)], cabOffset: [0, 1, 0], matrix: toSceneMatrix(quarter, pos), colour: [90, 20, 20] }]);
const still = { near: (p) => p, floorAt: () => 0 };
const truck = (x, y, z, speed) => ({ hubs: [[x, y + 3, z + 4], [x, y + 3, z - 4], [x + 12, y + 3, z + 4], [x + 12, y + 3, z - 4]], radius: 3, width: 4, speed });
const kinds = (cars, kind) => cars.shards.filter((s) => s.kind === kind).length;

test("nothing flies off a car that loses nothing", () => {
  const cars = fleet(), out = cars.frame({ dt: 1 / 60, shares: [0], trucks: [truck(400, 0, 500, 30)], ...still });
  assert.deepEqual([out.changed.length, out.sparks.length, out.sounds.length, cars.shards.length, cars.puffs.length], [0, 0, 0, 0, 0]);
});

test("a hard crush throws more, and is louder, than a slow one", () => {
  const run = (seconds) => {
    const cars = fleet(), sounds = [];
    let most = 0;
    for (let t = 0; t < seconds; t += 1 / 60) {
      const out = cars.frame({ dt: 1 / 60, shares: [Math.min(1, t / seconds)], trucks: [], ...still });
      sounds.push(...out.sounds);
      most = Math.max(most, cars.shards.length);
    }
    return { most, gain: Math.max(...sounds.map((s) => s.gain)), glass: kinds(cars, "glass") };
  };
  const hard = run(0.2), slow = run(4);
  assert.ok(hard.most > slow.most, `${hard.most} against ${slow.most}`);
  assert.ok(hard.gain > slow.gain);
  assert.ok(hard.glass >= CRUSH_EFFECTS.glass);
  assert.ok(hard.most <= CRUSH_EFFECTS.mostShards);
});

test("the tires are where they are drawn, whichever way the car lies and whichever copy of the world", () => {
  for (const x of [500, 500 + 8192]) {
    const cars = fleet();
    // Over the hood end only: along the world's x, the car's own length.
    const out = cars.frame({ dt: 1 / 60, shares: [0], trucks: [truck(x + 5.5, 1.6, 500 - 4, 20)], ...still });
    assert.equal(out.changed.length, 1);
    const { positions } = cars.cars[0].body[1];
    let low = 0;
    for (let i = 0; i < positions.length; i += 3) if (positions[i + 1] < positions[low + 1]) low = i;
    // psi 90 degrees: the model's front (the scene's -z) lies toward the world's +x.
    assert.ok(positions[low + 2] < -3, `dented at ${positions[low + 2]}`);
    assert.ok(out.sparks.length === 1 && out.sparks[0].truck === 0);
  }
});

test("a flattened car steams from its hood, then stops for good", () => {
  const cars = fleet();
  cars.frame({ dt: 1 / 60, shares: [1], trucks: [], ...still });
  const step = (s) => { let n = 0; for (let t = 0; t < s; t += 0.1) { cars.frame({ dt: 0.1, shares: [1], trucks: [], ...still }); n = Math.max(n, cars.puffs.length); } return n; };
  step(4);
  const steam = cars.puffs.at(-1);
  assert.ok(steam.pos[0] > 503, "from the hood end");
  assert.ok(puffLook(steam).opacity > 0);
  step(CRUSH_EFFECTS.steamS);
  step(5);
  assert.equal(cars.puffs.length, 0);
  assert.equal(cars.shards.length, 0, "and the bits are gone");
});

test("paused, nothing is thrown; put back in time, the car is whole", () => {
  const cars = fleet(), was = cars.cars[0].cab[0].positions.slice();
  cars.frame({ dt: 0, shares: [1], trucks: [], ...still });
  assert.equal(cars.shards.length, 0);
  assert.notDeepEqual(cars.cars[0].cab[0].positions, was);
  cars.frame({ dt: 1 / 60, shares: [0], trucks: [], ...still });
  assert.deepEqual(cars.cars[0].cab[0].positions, was);
});

test("the paint is the picture's middle colour, a little dulled", () => {
  assert.deepEqual(paintColour({ rgba: Uint8Array.from([200, 100, 0, 255, 0, 100, 200, 255, 9, 9, 9, 0]) }), [90, 90, 90]);
  assert.deepEqual(paintColour(null), [110, 110, 110]);
});
