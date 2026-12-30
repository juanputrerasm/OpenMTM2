/*
  Realistic car crushing's cars of a track and what flies off them (Options, "Realistic car crushing"; the shapes are
  game/car-crush.js's). Each frame the tires as drawn press the cars they are over; from how much metal goes down, and
  how fast, come bits of glass, metal and paint, dust from the sides, a few sparks and a crunch, and a flattened car
  steams from its hood for a while. A sight only: nothing hits the bits, and the simulation knows nothing of it. The
  figures are the port's own. Pure: the screens draw `shards` and `puffs` and play and spark what `frame` returns.
*/
import { createCarCrush } from "./car-crush.js";
import { createModelCrush } from "./model-crush.js";
import { seeded, stepShard } from "./extensions/combat-debris.js";

/** The figures: feet, seconds, cubic feet of car lost. */
export const CRUSH_EFFECTS = Object.freeze({
  mostShards: 500, mostPuffs: 120,
  /** Metal going down this fast (cubic feet a second) is a crush at its hardest: bits fly farthest, the crunch is loudest. */
  hardRate: 150,
  /** Bits and dust puffs a cubic foot, and the most of each in one frame. */
  shardsPerFt3: 3, puffsPerFt3: 0.5, mostAtOnce: 40, puffsAtOnce: 6,
  /** The windows burst once this much of the cab's height is gone, into this many bits, and as many more when hard. */
  glassAt: 0.06, glass: 45,
  /** How fast bits fly: the slowest, how much more by chance, how much more at the hardest. */
  shardSpeed: [4, 7, 22],
  sparkSpeed: 12, sparkEvery: 0.1, crunchEvery: 0.35, crunchFrom: 0.08,
  /** A car with this much of its cab gone steams this long. */
  steamAt: 0.45, steamS: 22, steamEvery: 0.22,
  /** A truck farther than this from a car does not touch it. */
  reach: 40,
});

/** The sound a crush makes, one of the game's. */
export const CRUNCH_SOUND = "CRUNCHX";

/** The middle colour of a picture (`rgba`, `width`, `height`), a little dulled, 0 to 255; grey without one. */
export function paintColour(image) {
  const rgba = image?.rgba;
  if (!rgba?.length) return [110, 110, 110];
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    for (let k = 0; k < 3; k++) sum[k] += rgba[i + k];
    n++;
  }
  return n ? sum.map((v) => Math.round((v / n) * 0.9)) : [110, 110, 110];
}

/**
 * `cars`: `{ crushCar, body, cab, cabOffset, matrix, colour }`: the car's number in the simulation's crush, its parts
 * as `createCarCrush` takes them, the body's matrix in the scene (column-major 4x4) and its paint. A car with `record`
 * is one mesh list that crushes as its model says (game/model-crush.js), and with `bare` only dents and crunches: the
 * bits, dust and steam are the option's.
 */
export function createCrushedCars(cars, { worldFt = 8192, seed = 1 } = {}, T = CRUSH_EFFECTS) {
  const rand = seeded(seed), shards = [], puffs = [];
  const all = cars.map((car) => ({ ...car, shape: car.record ? createModelCrush(car.body) : createCarCrush(car), glassOut: false, shardsDue: 0, puffsDue: 0, sinceCrunch: Infinity, sinceSparks: Infinity, steam: 0, sinceSteam: 0 }));
  const wrap = (d) => d - Math.round(d / worldFt) * worldFt;
  let lastHubs = [], lastPoints = [];

  /** A game-frame difference (world feet) in the car's frame: the scene mirrors z, and the matrix is a rotation. */
  const intoCar = (m, d) => [0, 4, 8].map((c) => m[c] * d[0] + m[c + 1] * d[1] - m[c + 2] * d[2]);
  /** A place in the car's frame in the world, game feet. */
  const intoWorld = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    -(m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]),
  ];
  const turned = (m, v) => { const o = intoWorld(m, [0, 0, 0]), p = intoWorld(m, v); return p.map((x, k) => x - o[k]); };

  const puff = (p) => { if (puffs.length >= T.mostPuffs) puffs.shift(); puffs.push({ age: 0, ...p }); };
  const shard = (car, near, from, kind, hard) => {
    if (shards.length >= T.mostShards) shards.shift();
    // Out from the car's middle any way round, and up.
    const turn = rand() * Math.PI * 2, up = 0.35 + rand() * 0.75, speed = T.shardSpeed[0] + rand() * T.shardSpeed[1] + rand() * T.shardSpeed[2] * hard;
    const size = kind === "glass" ? 0.06 + rand() * 0.12 : 0.08 + rand() * 0.24 * (rand() < 0.15 ? 2 : 1);
    shards.push({
      pos: near(intoWorld(car.matrix, from)), vel: [Math.cos(turn) * speed, up * speed, Math.sin(turn) * speed],
      spin: [(rand() - 0.5) * 24, (rand() - 0.5) * 24, (rand() - 0.5) * 24], angle: [0, 0, 0], size: [size, size * (0.3 + rand() * 0.7)],
      kind, shade: 0.18 + rand() * 0.42, colour: car.colour, life: 5 + rand() * 4,
    });
  };

  return {
    cars: all, shards, puffs,
    /** The cars whole again, but for the crush the next frame gives, and nothing in the air. */
    reset() {
      for (const car of all) { car.shape.reset(); car.glassOut = false; car.steam = 0; }
      shards.length = puffs.length = 0;
      lastHubs = [];
      lastPoints = [];
    },
    /**
     * One frame of `dt` seconds (0 while nothing moves). `shares` is the simulation's crush by car (or null before the
     * first; a car it does not name is a solid box there and is not dented); `trucks` the trucks as drawn:
     * `{ hubs, radius, width }` or null, game feet, with `points` their hull points where a car has a record (`speed`, feet a second, when it
     * is known: else by how far they went); `near(pos)` the drawn
     * copy of a world place; `floorAt(x, z, y)` the ground. Returns the cars whose shapes changed, the sparks to throw
     * (`{ truck, pos, steps, force, speed }`) and the sounds to play (`{ name, gain, rate, pos }`).
     */
    frame({ dt, shares, trucks, near, floorAt }) {
      const out = { changed: [], sparks: [], sounds: [] };
      for (const car of all) {
        const m = car.matrix, shape = car.shape;
        if (car.record && shares?.[car.crushCar] === undefined) continue;
        let on = -1, onSpeed = 0;
        trucks.forEach((truck, i) => {
          const hubs = truck?.hubs;
          if (!hubs || Math.hypot(wrap(hubs[0][0] - m[12]), hubs[0][1] - m[13], wrap(hubs[0][2] + m[14])) > T.reach) return;
          hubs.forEach((hub, w) => {
            const d = [wrap(hub[0] - m[12]), hub[1] - m[13], wrap(hub[2] + m[14])], last = lastHubs[i]?.[w];
            // Along the axle: from the pair's left wheel to its right.
            const l = hubs[w & 2], r = hubs[(w & 2) + 1], a = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], length = Math.hypot(...a);
            if (!(length > 0)) return;
            shape.press({
              hub: intoCar(m, d), axle: intoCar(m, a.map((v) => v / length)), radius: truck.radius, width: truck.width,
              from: last ? intoCar(m, [d[0] - wrap(hub[0] - last[0]), d[1] - (hub[1] - last[1]), d[2] - wrap(hub[2] - last[2])]) : null,
            });
          });
          if (car.record) truck.points?.forEach((p, k) => {
            const d = [wrap(p[0] - m[12]), p[1] - m[13], wrap(p[2] + m[14])], last = lastPoints[i]?.[k];
            shape.pressPoint(intoCar(m, d), last ? intoCar(m, [d[0] - wrap(p[0] - last[0]), d[1] - (p[1] - last[1]), d[2] - wrap(p[2] - last[2])]) : null);
          });
          const was = lastHubs[i]?.[0], went = was && dt > 0 ? Math.hypot(wrap(hubs[0][0] - was[0]), hubs[0][1] - was[1], wrap(hubs[0][2] - was[2])) / dt : 0;
          const speed = Math.abs(truck.speed ?? went);
          if (on < 0 || speed > onSpeed) { on = i; onSpeed = speed; }
        });
        const lost = shape.update(shares?.[car.crushCar] ?? 0);
        if (lost) out.changed.push(car);
        if (shape.cabLost < T.glassAt) { car.glassOut = false; car.steam = 0; }
        if (!(dt > 0)) continue;
        car.sinceCrunch += dt;
        car.sinceSparks += dt;
        const { min, max } = shape;
        if (lost?.volume > 1e-3) {
          const hard = Math.min(1, lost.volume / dt / T.hardRate), place = near(intoWorld(m, lost.pos)), glassy = lost.cabVolume / lost.volume;
          const around = () => [Math.min(max[0], Math.max(min[0], lost.pos[0] + (rand() - 0.5) * 3)), lost.pos[1] + 0.2 + rand() * 0.3, Math.min(max[2], Math.max(min[2], lost.pos[2] + (rand() - 0.5) * 3))];
          if (!car.bare) car.shardsDue += lost.volume * T.shardsPerFt3 * (0.4 + 0.6 * hard);
          for (let n = Math.min(T.mostAtOnce, Math.floor(car.shardsDue)); n > 0; n--) {
            const pick = rand();
            shard(car, near, around(), pick < 0.35 * glassy ? "glass" : pick < 0.65 ? "body" : "metal", hard);
          }
          car.shardsDue %= 1;
          if (!car.bare && !car.glassOut && shape.cabLost >= T.glassAt) {
            car.glassOut = true;
            const middle = car.cabOffset ?? [0, 0, 0];
            for (let n = Math.round(T.glass * (1 + hard)); n > 0; n--) shard(car, near, [middle[0] + (rand() - 0.5) * 5, max[1] - 0.6, middle[2] + (rand() - 0.5) * 6], "glass", 0.3 + 0.7 * hard);
          }
          // Dust, out from under both sides.
          if (!car.bare) car.puffsDue += lost.volume * T.puffsPerFt3;
          for (let n = Math.min(T.puffsAtOnce, Math.floor(car.puffsDue)); n > 0; n--) {
            const side = rand() < 0.5 ? -1 : 1, away = turned(m, [side * (2 + rand() * 4 + 4 * hard), 0, (rand() - 0.5) * 3]);
            puff({
              pos: near(intoWorld(m, [side > 0 ? max[0] + 0.3 : min[0] - 0.3, min[1] + 0.4, Math.min(max[2], Math.max(min[2], lost.pos[2] + (rand() - 0.5) * 5))])),
              colour: 0xa79a86, size: 1.4, grow: 4 + 3 * hard, rise: 1.5, life: 1.3 + rand() * 0.6, opacity: 0.22 + 0.2 * hard, drift: [away[0], away[2]],
            });
          }
          car.puffsDue %= 1;
          if (!car.bare && on >= 0 && onSpeed > T.sparkSpeed && car.sinceSparks >= T.sparkEvery) {
            car.sinceSparks = 0;
            out.sparks.push({ truck: on, pos: place, steps: 1 + Math.round(4 * hard), force: 400 + 2000 * hard, speed: onSpeed });
          }
          if (hard > T.crunchFrom && car.sinceCrunch >= T.crunchEvery) {
            car.sinceCrunch = 0;
            out.sounds.push({ name: CRUNCH_SOUND, gain: 0.35 + 0.65 * hard, rate: 0.85 + rand() * 0.3, pos: intoWorld(m, lost.pos) });
          }
          if (!car.bare && car.steam === 0 && shape.cabLost >= T.steamAt) car.steam = T.steamS;
        }
        // Steam from under the hood (the scene's -z is the front), thinner as it runs out; then never again.
        if (car.steam > 0) {
          car.steam = Math.max(-1, car.steam - dt) || -1;
          car.sinceSteam += dt;
          if (car.sinceSteam >= T.steamEvery) {
            car.sinceSteam = 0;
            const left = Math.max(0, car.steam / T.steamS);
            puff({ pos: near(intoWorld(m, [(rand() - 0.5) * 2.5, (min[1] + max[1]) / 2, min[2] + 1 + rand() * 1.5])), colour: 0xdfe4e8, size: 0.8, grow: 3.5, rise: 4.5, life: 2.2, opacity: 0.1 + 0.25 * left, drift: [(rand() - 0.5) * 2, (rand() - 0.5) * 2] });
          }
        }
      }
      lastHubs = trucks.map((truck) => truck?.hubs ?? null);
      lastPoints = trucks.map((truck) => truck?.points ?? null);
      for (let k = shards.length - 1; k >= 0; k--) {
        const s = shards[k];
        stepShard(s, dt, s.still ? 0 : floorAt(s.pos[0], s.pos[2], s.pos[1]));
        if (s.life <= 0) { shards.splice(k, 1); continue; }
        for (let a = 0; a < 3; a++) s.angle[a] += s.spin[a] * dt;
      }
      for (let k = puffs.length - 1; k >= 0; k--) {
        const p = puffs[k];
        p.age += dt;
        if (p.age >= p.life) { puffs.splice(k, 1); continue; }
        // Its drift dies down as it spreads.
        const slow = Math.exp(-1.5 * p.age);
        p.pos[0] += p.drift[0] * slow * dt; p.pos[1] += p.rise * (1 - (p.age / p.life) * 0.5) * dt; p.pos[2] += p.drift[1] * slow * dt;
      }
      return out;
    },
  };
}

/** A puff's width and how much of it shows now: in quickly, out slowly. */
export function puffLook(p) {
  const t = p.age / p.life;
  return { size: p.size + p.grow * t, opacity: p.opacity * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) };
}
