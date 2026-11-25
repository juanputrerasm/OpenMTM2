/*
  The weather, water and tire effect art (src/worker/effects-art.js), each 64 x 64 with its own palette, black the
  background: the game adds them to the picture. What each holds is as the loader reads it:
    SNOFLAKS        a 4 x 4 sheet of snowflakes
    NDROP1-3        two raindrops each, one per half
    SNOW0-3         grey cloud noise (the ice over water in Snow), tileable
    WAKEBLOB        the soft blob of a wheel's spray
    SPLATRIP        a ripple's rings
    SPLAT1-2        splashes
    PUFF2_, PUFF3_  twelve frames each of a dust puff growing and fading (PUFF2 dust, PUFF3 grey smoke)
    TREAD           a tire's tread, tileable along its length
    RIPPL100-800    eight frames of the water surface, tileable in space and looping in time
*/
import { Raster, sd, fbm, random, clamp01, hex, mix } from "../lib/raster.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";

const S = 64;
const black = () => new Raster(S, S, [0, 0, 0, 1]);

function snowflakes() {
  const r = black(), rnd = random(3);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    // Soft, slightly ragged flakes, as falling snow looks at speed.
    const cx = i * 16 + 8 + (rnd() - 0.5) * 3, cy = j * 16 + 8 + (rnd() - 0.5) * 3, size = 1.6 + rnd() * 2.6;
    for (let k = 0; k < 3; k++) {
      const ox = (rnd() - 0.5) * size * 0.8, oy = (rnd() - 0.5) * size * 0.8, v = 0.55 + rnd() * 0.4;
      r.shape(sd.circle(cx + ox, cy + oy, size * (0.45 + rnd() * 0.25)), [v, v, v * 1.02, 1], { mode: "add", soft: 2.2 });
    }
  }
  return r;
}

function raindrops(seed) {
  const r = black(), rnd = random(seed);
  for (const half of [0, 1]) {
    const cx = half * 32 + 16 + (rnd() - 0.5) * 6, len = 34 + rnd() * 18, top = 32 - len / 2;
    for (let y = 0; y < len; y++) {
      const k = Math.sin((y / len) * Math.PI) * (0.55 + 0.45 * (y / len));
      r.shape(sd.segment(cx, top + y, cx, top + y + 1, 0.9), [0.75 * k, 0.82 * k, 0.95 * k, 1], { mode: "add", bounds: [cx - 3, top + y - 2, cx + 3, top + y + 3] });
    }
  }
  return r;
}

function iceNoise(seed) {
  const n = fbm(seed, 4, 5, 0.55);
  return black().map((x, y) => {
    const v = clamp01((n((x / S) * 4, (y / S) * 4) - 0.25) * 1.6);
    return [v * 0.86, v * 0.9, v * 0.95, 1];
  });
}

function blob() {
  return black().map((x, y) => {
    const d = Math.hypot(x - 32, y - 32) / 30;
    const v = clamp01(1 - d) ** 2;
    return [v, v, v, 1];
  });
}

function rings() {
  return black().map((x, y) => {
    const d = Math.hypot(x - 32, y - 32);
    // Two or three soft wavefronts fading outward, as a splash's ripples are.
    const v = clamp01(1 - d / 31) ** 1.5 * Math.max(0, Math.cos((d - 6) * 0.42)) ** 6 * 0.8 * clamp01(d / 6);
    return [v * 0.9, v * 0.95, v, 1];
  });
}

function splash(seed) {
  const r = black(), rnd = random(seed);
  r.shape(sd.circle(32, 32, 9), [0.5, 0.55, 0.6, 1], { mode: "add", soft: 6 });
  for (let k = 0; k < 26; k++) {
    const a = rnd() * Math.PI * 2, d = 8 + rnd() * 20, size = 1 + rnd() * 2.4 * (1 - d / 30);
    const x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d;
    r.shape(sd.segment(32 + Math.cos(a) * d * 0.6, 32 + Math.sin(a) * d * 0.6, x, y, size * 0.5), [0.8, 0.86, 0.92, 1], { mode: "add" });
    r.shape(sd.circle(x, y, size), [1, 1, 1, 1], { mode: "add" });
  }
  return r;
}

/** A puff at `t` (0 new to 1 gone): it grows, thins and fades. */
function puff(t, colour, seed) {
  const n = fbm(seed, 4, 4);
  const radius = 12 + 18 * Math.sqrt(t), strength = Math.min(1, 1.9 * (1 - t) ** 1.2);
  return black().map((x, y) => {
    const d = Math.hypot(x - 32, y - 32) / radius;
    const lumpy = n((x / S) * 4 + t * 1.3, (y / S) * 4 - t * 0.7);
    const v = Math.min(1, clamp01(1.15 - d + (lumpy - 0.5) * 0.8) ** 1.2 * strength);
    return [colour[0] * v, colour[1] * v, colour[2] * v, 1];
  });
}

function tread() {
  // Chevron lugs, tileable along y (the tread's length), two rows across.
  return black().map((x, y) => {
    const yy = ((y % 16) + 16) % 16;
    const chevron = Math.abs(x - 32) * 0.45;
    const phase = ((yy - chevron) % 16 + 16) % 16;
    const lug = phase < 7 && Math.abs(x - 32) > 2 && Math.abs(x - 32) < 29 ? 1 : 0;
    const v = lug * 0.55 + 0.08;
    return [v, v * 0.97, v * 0.94, 1];
  });
}

/** Water frame `f` of 8: periodic waves, so it tiles and loops. */
function water(f) {
  const t = (f / 8) * Math.PI * 2;
  const tau = Math.PI * 2;
  return black().map((x, y) => {
    const u = (x / S) * tau, v = (y / S) * tau;
    const h = Math.sin(u * 2 + t) + Math.sin(v * 3 - t) + 0.6 * Math.sin((u + v) * 2 + 2 * t) + 0.5 * Math.sin((u * 3 - v * 2) - t);
    const caustic = clamp01(1 - Math.abs(h) * 0.55) ** 3;
    const base = mix(hex("#0f2f45"), hex("#2d6f8a"), clamp01(0.5 + h * 0.18));
    return mix(base, hex("#cfeef5"), caustic * 0.6);
  });
}

/** Every sheet: `[stem, raster]`. */
export function effectRasters() {
  const pad = (n) => String(n).padStart(2, "0");
  return [
    ["SNOFLAKS", snowflakes()],
    ...[1, 2, 3].map((n) => [`NDROP${n}`, raindrops(20 + n)]),
    ...[0, 1, 2, 3].map((n) => [`SNOW${n}`, iceNoise(30 + n)]),
    ["WAKEBLOB", blob()], ["SPLATRIP", rings()], ["SPLAT1", splash(51)], ["SPLAT2", splash(52)],
    ...Array.from({ length: 12 }, (_, i) => [`PUFF2_${pad(i + 1)}`, puff(i / 12, hex("#b49674"), 60)]),
    ...Array.from({ length: 12 }, (_, i) => [`PUFF3_${pad(i + 1)}`, puff(i / 12, hex("#a4a4a8"), 61)]),
    ["TREAD", tread()],
    ...Array.from({ length: 8 }, (_, i) => [`RIPPL${i + 1}00`, water(i)]),
  ];
}

export function entries() {
  return effectRasters().flatMap(([stem, r]) => {
    const { raw, act } = encodeIndexed(r.rgba8(), S, S, { keyed: false });
    return [
      { name: `ART\\${stem}.RAW`, data: raw, source: "script:effects" },
      { name: `ART\\${stem}.ACT`, data: act, source: "script:effects" },
    ];
  });
}
