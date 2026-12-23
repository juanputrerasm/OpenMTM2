/*
  Two maps of the ground for the renderer's shaders (docs/VISUALS.md), each a square of samples
  over the whole world, sample (i, j) at the middle of its square so a texture of it reads right.

  The ground map is the drawn ground's height. The water finds its depth in it (where the shore
  is, how dark the deep is) and the rain and snow find where to stop.

  The puddle map is how deep rain stands, and it is worked out the way water would do it. Every
  sample drains to its lowest neighbour, which sorts the ground into basins, each around one low
  point. A basin holds more the more ground drains into it, and fills from its low point until
  the water reaches the lowest saddle to a neighbouring basin. There it either joins that
  basin's pool, if both have reached the saddle, and the two go on filling as one, or it runs
  over into it and stops rising. So the foot of a slope gathers a pond, a dimple on a flat
  gathers a puddle, and ground that slopes holds nothing.

  The game's ground is flat to the last bit where it is flat, which has no low points at all, so
  a relief of a few inches that is never drawn is added first: it stands for the unevenness real
  ground has, and decides where on a flat the puddles lie. Some stretches of ground hold their
  water better than others, so puddles come in patches.

  The map keeps, per sample, how far the ground lies under its pool's surface or above it, so
  that a shader reading between samples finds the waterline where it really falls.

  Pure, so it runs in the asset worker and under Node.
*/
import { CELL_FT, GRID, WORLD_FT, worldNoise } from "./terrain-relief.js";

export const GROUND_MAP_SIDE = 1024;
/**
 * The puddle map's byte: `PUDDLE_WATERLINE` where the ground meets the water, 255 where it lies
 * `PUDDLE_RANGE_FT` or more under it and 0 where it stands that far or more above.
 */
export const PUDDLE_RANGE_FT = 0.25, PUDDLE_WATERLINE = 128;

/**
 * What a basin holds above its low point, feet: a little anywhere (`hold`, 0 to 1, is how well
 * the ground there keeps it), and more by the ground that drains into it (square feet).
 */
export function basinDepthFt(areaSqFt, hold = 1) {
  return Math.min(0.8, 0.004 + 0.045 * hold * hold + 0.07 * Math.max(0, Math.log2(Math.max(1, areaSqFt) / 60000)));
}

/** Saddles are sorted in steps of this, feet. */
const SADDLE_STEP_FT = 1 / 64;

/**
 * The height of the ground at each sample, feet: `heightAt(x, z)` in game feet, sampled
 * `side` x `side`, row j along z.
 */
export function buildGroundMap(heightAt, side = GROUND_MAP_SIDE) {
  const out = new Float32Array(side * side), step = WORLD_FT / side;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) out[j * side + i] = heightAt((i + 0.5) * step, (j + 0.5) * step);
  return out;
}

/** The unevenness added to the ground before the basins are found, feet: dimples some fifty feet apart, so a puddle is a few strides across. */
export function unevennessFt(x, z) {
  return 0.2 * worldNoise(x, z, 164, 72) + 0.07 * worldNoise(x, z, 330, 73);
}

/** How well the ground at a point keeps its water, 0 to 1: it varies over a few hundred feet. */
export function holdAt(x, z) {
  return Math.min(1, Math.max(0, (worldNoise(x, z, 23, 71) + 0.2) / 0.55));
}

/*
  The course. Trucks churn the ground they race over into ruts and potholes, and pack it so that
  it keeps its water: on a dirt track after rain the deepest puddles lie in the driven line. So
  along a course the ground is given potholes besides the open ground's unevenness, and a hollow
  there keeps more of what runs into it.
*/
/**
 * The driven line reaches `edgeFt` past a course's half width, and fades out over `blendFt` more.
 * A pothole is up to `potholeFt` deep and some twenty feet across; a hollow in the driven line
 * fills `fillFt` higher than one in the open would.
 */
export const COURSE_PUDDLES = Object.freeze({ edgeFt: 4, blendFt: 12, potholeFt: 0.3, fillFt: 0.2 });

/** The potholes along a course, feet: how far a point lies under the driven ground about it, 0 to `potholeFt`. */
export function potholeFt(x, z) {
  const n = worldNoise(x, z, 205, 74) + 0.5 * worldNoise(x, z, 410, 75);
  return COURSE_PUDDLES.potholeFt * smoothstep(0.0, 0.7, n);
}

/**
 * How much each sample of a `side` x `side` map lies in a course's driven line, 0 to 1. `courses`
 * are each a SIT course's straights in order (MTM2_PHYSICS.md 12); the turns between them are
 * taken as the line from one straight's end to the next one's start.
 *
 * @param {{ startFt: number[], endFt: number[], trackWidthFt?: number }[][]} courses
 */
export function drivenMap(courses, side = GROUND_MAP_SIDE) {
  const out = new Float32Array(side * side), step = WORLD_FT / side, mask = side - 1;
  const { edgeFt, blendFt } = COURSE_PUDDLES;
  const along = (from, to, half) => {
    const inner = half + edgeFt, outer = inner + blendFt;
    const dx = to[0] - from[0], dz = to[2] - from[2], length2 = dx * dx + dz * dz;
    const i0 = Math.floor((Math.min(from[0], to[0]) - outer) / step), i1 = Math.ceil((Math.max(from[0], to[0]) + outer) / step);
    const j0 = Math.floor((Math.min(from[2], to[2]) - outer) / step), j1 = Math.ceil((Math.max(from[2], to[2]) + outer) / step);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * step - from[0], z = (j + 0.5) * step - from[2];
        const t = length2 > 0 ? Math.min(1, Math.max(0, (x * dx + z * dz) / length2)) : 0;
        const driven = 1 - smoothstep(inner, outer, Math.hypot(x - t * dx, z - t * dz));
        const at = (j & mask) * side + (i & mask);
        if (driven > out[at]) out[at] = driven;
      }
    }
  };
  for (const course of courses) {
    course.forEach((straight, i) => {
      const half = (straight.trackWidthFt ?? 0) / 2;
      along(straight.startFt, straight.endFt, half);
      const next = course[(i + 1) % course.length];
      if (course.length > 1) along(straight.endFt, next.startFt, Math.max(half, (next.trackWidthFt ?? 0) / 2));
    });
  }
  return out;
}

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Where rain stands: per sample, the ground's depth under its pool's surface as a byte around
 * `PUDDLE_WATERLINE`.
 *
 * @param {Float32Array} ground `buildGroundMap`'s heights
 * @param {{ side?: number, waterLevelFt?: number|null, wraps?: boolean, courses?: object[][] }} [options]
 *   ground under the level's water holds no puddle and takes whatever runs into it; `wraps`
 *   false is a stadium, whose edge drains away; `courses` (`drivenMap`) are where trucks race,
 *   whose driven line is potholed and keeps its water
 */
export function buildPuddleMap(ground, { side = Math.round(Math.sqrt(ground.length)), waterLevelFt = null, wraps = true, courses = [] } = {}) {
  const count = side * side, step = WORLD_FT / side, mask = side - 1;
  if (side & mask) throw new RangeError("the puddle map's side must be a power of two");
  const driven = courses.length ? drivenMap(courses, side) : null;
  const height = new Float32Array(count);
  // Basin 0 is everything that takes water and keeps none: the level's water, and a stadium's edge.
  const drain = new Uint8Array(count);
  let lowest = Infinity, highest = -Infinity;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const at = j * side + i, x = (i + 0.5) * step, z = (j + 0.5) * step;
      const h = ground[at] + unevennessFt(x, z) - (driven && driven[at] > 0 ? driven[at] * potholeFt(x, z) : 0);
      height[at] = h;
      if (h < lowest) lowest = h;
      if (h > highest) highest = h;
      if (waterLevelFt !== null && ground[at] < waterLevelFt + 0.05) drain[at] = 1;
      if (!wraps && (i === 0 || j === 0 || i === mask || j === mask)) drain[at] = 1;
    }
  }

  // Each sample's lowest neighbour of eight, or itself at a low point.
  const down = new Int32Array(count);
  for (let j = 0; j < side; j++) {
    const up = ((j - 1) & mask) * side, here = j * side, below = ((j + 1) & mask) * side;
    for (let i = 0; i < side; i++) {
      const at = here + i;
      if (drain[at]) { down[at] = at; continue; }
      const left = (i - 1) & mask, right = (i + 1) & mask;
      let best = at, least = height[at];
      for (const other of [up + left, up + i, up + right, here + left, here + right, below + left, below + i, below + right]) {
        if (height[other] < least) { least = height[other]; best = other; }
      }
      down[at] = best;
    }
  }

  // Basins: one per low point, found by walking downhill.
  const basin = new Int32Array(count).fill(-1);
  let basins = 1;
  for (let at = 0; at < count; at++) if (down[at] === at) basin[at] = drain[at] ? 0 : basins++;
  for (let at = 0; at < count; at++) {
    if (basin[at] >= 0) continue;
    let walk = at;
    while (basin[walk] < 0) walk = down[walk];
    const found = basin[walk];
    for (walk = at; basin[walk] < 0;) { const next = down[walk]; basin[walk] = found; walk = next; }
  }
  const low = new Float64Array(basins).fill(Infinity), area = new Float64Array(basins), lowAt = new Int32Array(basins);
  for (let at = 0; at < count; at++) {
    const b = basin[at];
    area[b] += step * step;
    if (height[at] < low[b]) { low[b] = height[at]; lowAt[b] = at; }
  }
  low[0] = -Infinity;
  // How high each basin's water would stand with nowhere to run: its low point and what its ground gathers.
  const full = new Float64Array(basins);
  for (let b = 1; b < basins; b++) {
    const i = lowAt[b] % side, j = (lowAt[b] - i) / side, onCourse = driven ? driven[lowAt[b]] : 0;
    full[b] = low[b] + basinDepthFt(area[b], Math.max(onCourse, holdAt((i + 0.5) * step, (j + 0.5) * step))) + onCourse * COURSE_PUDDLES.fillFt;
  }

  // The saddles between basins, lowest first (a counting sort over their heights). The steps are whole steps of height,
  // not steps from the lowest ground: what lies far off is sorted the same whatever is done to the ground elsewhere.
  const base = Math.floor(lowest / SADDLE_STEP_FT), buckets = Math.floor(highest / SADDLE_STEP_FT) - base + 2;
  const starts = new Int32Array(buckets + 1);
  const eachPair = (visit) => {
    for (let j = 0; j < side; j++) {
      const here = j * side, below = ((j + 1) & mask) * side;
      for (let i = 0; i < side; i++) {
        const at = here + i, right = (i + 1) & mask, left = (i - 1) & mask;
        for (const other of [here + right, below + i, below + right, below + left]) {
          if (basin[other] !== basin[at]) visit(at, other, Math.floor(Math.max(height[at], height[other]) / SADDLE_STEP_FT) - base);
        }
      }
    }
  };
  eachPair((_a, _b, bucket) => { starts[bucket + 1]++; });
  for (let b = 0; b < buckets; b++) starts[b + 1] += starts[b];
  const pairA = new Int32Array(starts[buckets]), pairB = new Int32Array(starts[buckets]);
  const next = starts.slice(0, buckets);
  eachPair((a, b, bucket) => { const slot = next[bucket]++; pairA[slot] = a; pairB[slot] = b; });

  // Pools: basins joined where both reach a saddle, closed where one runs over.
  const parent = new Int32Array(basins);
  for (let b = 0; b < basins; b++) parent[b] = b;
  const find = (b) => {
    let root = b;
    while (parent[root] !== root) root = parent[root];
    while (parent[b] !== root) { const up = parent[b]; parent[b] = root; b = up; }
    return root;
  };
  const level = new Float64Array(basins).fill(NaN);
  level[0] = -Infinity;
  for (let n = 0; n < pairA.length; n++) {
    const a = find(basin[pairA[n]]), b = find(basin[pairB[n]]);
    if (a === b) continue;
    const saddle = Math.max(height[pairA[n]], height[pairB[n]]);
    const openA = Number.isNaN(level[a]), openB = Number.isNaN(level[b]);
    if (openA && openB && saddle < full[a] && saddle < full[b]) {
      // Both pools reach the saddle: one pool from here on, filling as far as the better fed of the two would.
      // (Not further: were joined pools to pool their ground too, level ground would join up into one sheet.)
      parent[b] = a;
      if (full[b] > full[a]) full[a] = full[b];
    } else {
      // A pool that reaches the saddle runs over it and rises no further; one that does not is as full as it gets.
      if (openA) level[a] = Math.min(saddle, full[a]);
      if (openB) level[b] = Math.min(saddle, full[b]);
    }
  }

  const out = new Uint8Array(count);
  for (let at = 0; at < count; at++) {
    if (drain[at]) continue;
    const root = find(basin[at]);
    const depth = (Number.isNaN(level[root]) ? full[root] : level[root]) - height[at];
    out[at] = Math.max(0, Math.min(255, Math.round(PUDDLE_WATERLINE + (depth / PUDDLE_RANGE_FT) * 127)));
  }
  return out;
}

/*
  Cover (docs/VISUALS.md, "Under cover"). Some tracks build bridges and tunnels of models, and
  rain and snow fall out of the sky: under a bridge there is neither. The cover map is a coarse
  map, one sample a 32 ft terrain cell, of the highest thing that stands over the cell: the
  ground boxes' own per-cell tops (the level's .RA0/.RA1 layers) and the bounding boxes of large
  static models, with no triangle scan. Only a thing at least a terrain cell wide shelters.
  The shelter map says, from it and the ground, where the ground lies under cover.
*/
/** The cover map's height where nothing stands, feet: lower than any ground. */
export const NO_COVER_FT = -1000;
/** What stands this far or more over the ground shelters it, feet: lower than that it stands on the ground, and is not a roof. */
export const COVER_CLEAR_FT = 5;
/** A thing narrower than this across its own footprint, feet, shelters nothing: only big models, at least a terrain cell wide. */
export const COVER_MIN_WIDTH_FT = CELL_FT;
/** The cover map's samples: one per terrain cell, 256 a side over the world. */
export const COVER_SIDE = GRID;

/**
 * The coarse cover map, feet (`NO_COVER_FT` where nothing stands), `side` x `side` samples, row j
 * along game z: a sample at the middle of its 32 ft cell.
 * `ra0` / `ra1` are the level's ground-box layers (`stepFt` a step from `baseFt`): a cell with a
 * box whose top stands clear of the ground covers that cell. `boxes` are large static models'
 * local bounds `{ min, max }` placed by a column-major scene `matrix` (scene z is the game's
 * mirrored): cells whose middle lies inside the horizontal footprint are covered to the model's
 * highest point. Models narrower than `COVER_MIN_WIDTH_FT` are skipped. `groundAt(x, z)` is the
 * ground height in feet.
 */
export function buildCoverMap({ ra0 = null, ra1 = null, stepFt = 2, baseFt = 0, groundAt, boxes = [], side = COVER_SIDE } = {}) {
  const out = new Float32Array(side * side).fill(NO_COVER_FT), step = WORLD_FT / side;
  const ground = (x, z) => (groundAt ? groundAt(x, z) : 0);
  if (ra0 && ra1) {
    const cells = Math.min(side * side, ra0.length, ra1.length);
    for (let k = 0; k < cells; k++) {
      if (ra0[k] === ra1[k]) continue;
      const top = baseFt + ra1[k] * stepFt, i = k % side, j = Math.floor(k / side);
      if (top - ground((i + 0.5) * step, (j + 0.5) * step) < COVER_CLEAR_FT) continue;
      if (top > out[k]) out[k] = top;
    }
  }
  for (const { min, max, matrix } of boxes) {
    if (Math.min(max[0] - min[0], max[2] - min[2]) < COVER_MIN_WIDTH_FT) continue;
    const a = matrix[0], b = matrix[8], c = matrix[2], d = matrix[10], det = a * d - b * c;
    if (Math.abs(det) < 1e-6) continue;
    let top = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const lx = k & 1 ? max[0] : min[0], ly = k & 2 ? max[1] : min[1], lz = k & 4 ? max[2] : min[2];
      const wx = matrix[0] * lx + matrix[4] * ly + matrix[8] * lz + matrix[12];
      const wy = matrix[1] * lx + matrix[5] * ly + matrix[9] * lz + matrix[13];
      const wz = -(matrix[2] * lx + matrix[6] * ly + matrix[10] * lz + matrix[14]);
      if (wy > top) top = wy;
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
      if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
    }
    if (!(x1 - x0 <= WORLD_FT && z1 - z0 <= WORLD_FT)) continue;
    const i0 = Math.floor(x0 / step), i1 = Math.floor(x1 / step), j0 = Math.floor(z0 / step), j1 = Math.floor(z1 / step);
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * step;
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * step, dx = x - matrix[12], dz = -z - matrix[14];
        const lx = (d * dx - b * dz) / det, lz = (-c * dx + a * dz) / det;
        if (lx < min[0] || lx > max[0] || lz < min[2] || lz > max[2]) continue;
        if (top - ground(x, z) < COVER_CLEAR_FT) continue;
        const at = (((j % side) + side) % side) * side + (((i % side) + side) % side);
        if (top > out[at]) out[at] = top;
      }
    }
  }
  return out;
}

/**
 * Where the ground lies under cover: a byte a sample, 255 under cover and 0 in the open, with
 * the edge between them spread over a sample or so either way (rain and snow blow in a little
 * under an edge). `cover` is `buildCoverMap`'s; `heightAt(x, z)` the ground. Null where nothing
 * on the track gives shelter.
 */
export function buildShelterMap(cover, heightAt, side = COVER_SIDE) {
  const hard = new Uint8Array(side * side), step = WORLD_FT / side;
  let any = false;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const top = cover[j * side + i];
      if (top <= NO_COVER_FT || top - heightAt((i + 0.5) * step, (j + 0.5) * step) < COVER_CLEAR_FT) continue;
      hard[j * side + i] = 1;
      any = true;
    }
  }
  if (!any) return null;
  const out = new Uint8Array(side * side);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      let sum = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) sum += hard[((j + dj + side) % side) * side + ((i + di + side) % side)] * (di === 0 ? 2 : 1) * (dj === 0 ? 2 : 1);
      out[j * side + i] = Math.round((sum / 16) * 255);
    }
  }
  return out;
}

/**
 * Whether something stands over the point (x, y, z), game feet: the cover map's top at its sample is above `y`. Rain on
 * the cab's roof asks it (MONSTER_EXE_ANALYSIS.md 12, "Rain"; the game asks a table of its own per terrain cell).
 */
export function coveredAt(cover, x, y, z) {
  const top = cover?.top, side = cover?.side;
  if (!top || !side) return false;
  const step = WORLD_FT / side, wrap = (v) => ((v % side) + side) % side;
  const at = top[wrap(Math.floor(z / step)) * side + wrap(Math.floor(x / step))];
  return at > NO_COVER_FT && at > y;
}

/** How much of the sky a place is under cover from, 0 to 1, read between the shelter map's samples (which lie at the middle of their squares). */
export function shelterAt(shelter, x, z, side = COVER_SIDE) {
  if (!shelter) return 0;
  const step = WORLD_FT / side, wrap = (v) => ((v % side) + side) % side;
  const u = x / step - 0.5, v = z / step - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a, b) => shelter[wrap(b) * side + wrap(a)];
  return ((at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv) / 255;
}

/**
 * The height a fallen drop or flake stops at, feet, at game (x, z): the highest of the ground,
 * what stands over it (`tops`, `NO_COVER_FT` where nothing) and the water's level (`floorFt`
 * when not null). Read between samples, wrapping with the world, as the ground's texture does.
 */
export function fallFloorAt(ground, tops, x, z, floorFt = null, side = GROUND_MAP_SIDE, coverSide = side) {
  const bilinear = (arr, sampleSide) => {
    const step = WORLD_FT / sampleSide, wrap = (v) => ((v % sampleSide) + sampleSide) % sampleSide;
    const u = x / step - 0.5, v = z / step - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const at = (a, b) => arr[wrap(b) * sampleSide + wrap(a)];
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  };
  let floor = -Infinity;
  if (ground) floor = bilinear(ground, side);
  if (tops) floor = Math.max(floor, bilinear(tops, coverSide));
  if (floorFt !== null) floor = Math.max(floor, floorFt);
  return floor;
}

/**
 * How deep a full puddle is at game (x, z), feet (`puddles` the puddle map, `{ depth, side }`),
 * read between the map's samples as the ground's shader reads them; less than nothing where the
 * ground stands over its pool. The map holds no more than `PUDDLE_RANGE_FT` either way.
 */
export function puddleDepthAt(puddles, x, z) {
  if (!puddles) return -PUDDLE_RANGE_FT;
  const { depth, side } = puddles, step = WORLD_FT / side, wrap = (v) => ((v % side) + side) % side;
  const u = x / step - 0.5, v = z / step - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a, b) => depth[wrap(b) * side + wrap(a)];
  const byte = (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  return ((byte - PUDDLE_WATERLINE) / 127) * PUDDLE_RANGE_FT;
}
