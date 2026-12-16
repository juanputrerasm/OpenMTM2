/*
  The game's fixed sounds (docs/STANDALONE_ASSETS.md, "Fixed audio assets"), synthesized: `SOUND\<stem>.WAV`, 22050 Hz
  16-bit mono.

  Loops (engines, skids, water, bridge, rain, the helicopter and the blimp) repeat seamlessly over their whole length:
  the game loops a sample without a .KLP from end to start. The engine's three loops are voiced as an engine at
  3700 rpm, the rate the game plays them at 1 (game/sound-model.js `engineVoices`: rate = rpm / 3700): a V8 fires four
  times a revolution, so the firing order repeats every two revolutions, 715 samples, and every loop is a whole number
  of those cycles.
*/
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  RATE, seconds, noise, lowpass, highpass, bandpass, mixInto, envelope, tone, drive, normalize, fadeEnds, wav, silence,
} from "../lib/audio.mjs";
import { random } from "../lib/raster.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const CYCLE = 715; // samples per two revolutions at 3700 rpm (22050 * 120 / 3700)

/** An engine loop: `cycles` firing cycles, `roar` the share of exhaust noise, `bright` the harmonics. */
function engine({ cycles = 30, roar = 0.3, bright = 0.5, rough = 0.15, seed = 1 }) {
  const n = CYCLE * cycles, rnd = random(seed);
  const out = new Float32Array(n);
  // Eight firings per cycle, each a decaying pulse with its cylinder's own strength.
  const strength = Array.from({ length: 8 }, () => 0.75 + rnd() * 0.5);
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 8; k++) {
      const at = c * CYCLE + Math.round((k * CYCLE) / 8 + (rnd() - 0.5) * rough * 20);
      const s = strength[k] * (1 + (rnd() - 0.5) * rough);
      for (let i = 0; i < 300; i++) {
        const t = i / RATE;
        const pulse = Math.exp(-t * (180 + bright * 220)) * Math.sin(2 * Math.PI * (90 + bright * 140) * t);
        out[(at + i + n) % n] += s * pulse;
      }
    }
  }
  const body = lowpass(out, 900 + bright * 2200, { circular: true });
  const exhaust = lowpass(noise(n, seed + 9), 700 + bright * 1500, { circular: true });
  // The noise breathes with the firings.
  for (let i = 0; i < n; i++) exhaust[i] *= 0.6 + 0.4 * Math.abs(Math.sin((Math.PI * 8 * (i % CYCLE)) / CYCLE));
  const mix = mixInto(body, exhaust, roar * 0.8);
  return normalize(drive(normalize(mix, 1), 1.6 + bright), 0.5);
}

/** A sound that loops: noise through filters, circular. */
function texture(n, seed, shape) {
  const buf = noise(n, seed);
  shape(buf);
  return buf;
}

/** Grains: short clicks at random times, each a filtered burst, wrapped round the buffer. */
function grains(n, seed, { rate = 40, hz = 3000, q = 4, length = 0.012, jitter = 0.5 }) {
  const rnd = random(seed), out = new Float32Array(n);
  const count = Math.round((n / RATE) * rate);
  for (let g = 0; g < count; g++) {
    const at = Math.floor(rnd() * n), len = seconds(length * (1 + (rnd() - 0.5) * jitter));
    const burst = envelope(noise(len, seed * 100 + g), 0.0005, length / 4);
    bandpass(burst, hz * (0.7 + rnd() * 0.6), q);
    const amp = 0.4 + rnd() * 0.6;
    for (let i = 0; i < len; i++) out[(at + i) % n] += burst[i] * amp;
  }
  return out;
}

/** A thud: a pitch-falling sine with a noise knock. */
function thud(len, { from = 120, to = 40, knock = 0.4, decay = 0.12, seed = 3, rattle = 0 }) {
  const n = seconds(len);
  const body = envelope(tone(n, (t) => to + (from - to) * Math.exp(-t * 25)), 0.002, decay);
  const hit = envelope(lowpass(noise(n, seed), 1800), 0.001, 0.03);
  let out = mixInto(body, hit, knock);
  if (rattle) out = mixInto(out, envelope(bandpass(noise(n, seed + 1), 2600, 6), 0.002, decay * 1.5), rattle);
  return normalize(drive(out, 1.4), 0.85);
}

/** A metallic hit: inharmonic partials ringing down. */
function clang(len, { base = 300, ring = 0.4, seed = 5, noiseAmt = 0.5 }) {
  const n = seconds(len), rnd = random(seed);
  let out = silence(n);
  for (const ratio of [1, 2.32, 3.17, 4.53, 5.91, 7.2]) {
    out = mixInto(out, envelope(tone(n, base * ratio * (0.98 + rnd() * 0.04)), 0.001, ring / ratio ** 0.5), 1 / ratio);
  }
  out = mixInto(out, envelope(highpass(noise(n, seed), 800), 0.001, 0.05), noiseAmt);
  return normalize(drive(out, 1.2), 0.85);
}

/** A short user-interface sound: a blip at `hz` sliding to `to`. */
function blip(len, hz, to = hz, { shape = "sine", decay = 0.03, gain = 0.6 } = {}) {
  const n = seconds(len);
  const out = envelope(tone(n, (t) => hz + (to - hz) * Math.min(1, t / len), shape), 0.002, decay);
  return normalize(lowpass(out, 6000), gain);
}

/** Two or three horn tones together: detuned saws through a body filter. */
function horn(len, notes, { buzz = 0.6, seed = 7, attack = 0.03, release = 0.08 } = {}) {
  const n = seconds(len);
  let out = silence(n);
  for (const f of notes) {
    out = mixInto(out, tone(n, f, "saw"), 0.5);
    out = mixInto(out, tone(n, f * 1.006, "saw"), 0.35);
  }
  bandpass(out, notes[0] * 3, 0.9);
  out = mixInto(out, lowpass(noise(n, seed), 2000), 0.02);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    out[i] *= Math.min(1, t / attack) * Math.min(1, (len - t) / release);
  }
  return normalize(drive(out, 1 + buzz), 0.8);
}

/** Looping water churn. */
const water = (n, seed) => texture(n, seed, (b) => {
  bandpass(b, 600, 0.7, { circular: true });
  const wobble = lowpass(noise(n, seed + 1), 6, { circular: true });
  normalize(wobble, 1);
  for (let i = 0; i < n; i++) b[i] *= 0.5 + 0.5 * wobble[i];
});

/** Thunder: a crack, then a long rolling rumble. */
function thunder(len, seed, crack) {
  const n = seconds(len);
  const rumble = lowpass(lowpass(noise(n, seed), 160), 120);
  const roll = lowpass(noise(n, seed + 1), 2.5);
  normalize(roll, 1);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    rumble[i] *= (0.4 + 0.6 * Math.abs(roll[i])) * Math.min(1, t / 0.15) * Math.exp(-t / (len * 0.35));
  }
  const crackBuf = envelope(highpass(noise(n, seed + 2), 1200), 0.002, 0.08);
  return normalize(drive(mixInto(normalize(rumble, 1), crackBuf, crack), 1.3), 0.95);
}

/** The helicopter: blade slaps at 11 a second over a turbine whine; 2 s, 22 slaps, seamless. */
function huey() {
  const n = seconds(2);
  const out = silence(n);
  const slaps = 22;
  for (let k = 0; k < slaps; k++) {
    const at = Math.round((k * n) / slaps);
    const slap = envelope(lowpass(noise(seconds(0.06), 400 + k), 500), 0.002, 0.018);
    for (let i = 0; i < slap.length; i++) out[(at + i) % n] += slap[i];
  }
  const whine = mixInto(tone(n, 1800 * (2 / 2), "sine"), tone(n, 2700, "sine"), 0.5);
  return normalize(drive(mixInto(normalize(out, 1), whine, 0.05), 1.5), 0.8);
}

/** The blimp's engines: a slow propeller hum, 2 s seamless. */
function blimpHum() {
  const n = seconds(2);
  const prop = tone(n, 23, "saw");
  lowpass(prop, 180, { circular: true });
  const engineNoise = lowpass(noise(n, 801), 300, { circular: true });
  return normalize(mixInto(prop, engineNoise, 0.8), 0.6);
}

/** A crowd cheering: many voices as formant-filtered noise with swells. */
function crowd() {
  const n = seconds(4);
  let out = silence(n);
  for (const [hz, gain] of [[500, 1], [1100, 0.7], [2400, 0.35]]) out = mixInto(out, bandpass(noise(n, hz), hz, 1.2), gain);
  const swell = lowpass(noise(n, 902), 1.5);
  normalize(swell, 1);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    out[i] *= (0.55 + 0.45 * Math.abs(swell[i])) * Math.min(1, t / 0.4) * Math.min(1, (4 - t) / 0.8);
  }
  out = mixInto(out, grains(n, 903, { rate: 30, hz: 1800, q: 2, length: 0.03 }), 0.3); // claps
  return normalize(out, 0.8);
}

/** Rain: soft hiss and droplets, 3 s seamless. */
function rain() {
  const n = seconds(3);
  const hiss = lowpass(highpass(noise(n, 1001), 500, { circular: true }), 5000, { circular: true });
  const drops = grains(n, 1002, { rate: 140, hz: 4200, q: 3, length: 0.006 });
  return normalize(mixInto(hiss, drops, 1.2), 0.6);
}

/** A slide-whistle whoop, the player's cheer. */
function whoop() {
  const n = seconds(0.9);
  const out = envelope(tone(n, (t) => (t < 0.35 ? 500 + t * 1800 : 1130 - (t - 0.35) * 500) * (1 + 0.02 * Math.sin(t * 40))), 0.02, 0.4, { hold: 0.3 });
  return normalize(lowpass(mixInto(out, tone(n, (t) => 2 * (t < 0.35 ? 500 + t * 1800 : 1130 - (t - 0.35) * 500)), 0.15), 5000), 0.7);
}

/** A buzzer: a square wave through a box. */
const buzzer = (len, hz) => normalize(lowpass(envelope(tone(seconds(len), hz, "square"), 0.005, 10, { hold: len }), 3000), 0.7);

/** Skid and spin loops, by surface. All 1 s and seamless. */
function skid(kind, seed) {
  const n = seconds(1);
  if (kind === "cement") {
    // A rubber squeal: a wavering tone over hiss.
    const wobble = lowpass(noise(n, seed + 1), 8, { circular: true });
    normalize(wobble, 1);
    const squeal = tone(n, (t) => 1150 + 60 * wobble[Math.min(n - 1, Math.round(t * RATE))], "tri");
    // Whole cycles: retune the phase drift away by crossfading the last 50 ms into the start.
    crossfadeLoop(squeal, seconds(0.05));
    return normalize(mixInto(squeal, highpass(noise(n, seed), 2000, { circular: true }), 0.25), 0.6);
  }
  if (kind === "dirt") return normalize(mixInto(lowpass(noise(n, seed), 700, { circular: true }), grains(n, seed + 1, { rate: 60, hz: 900, q: 2, length: 0.02 }), 0.6), 0.6);
  if (kind === "gravel") return normalize(mixInto(lowpass(noise(n, seed), 1600, { circular: true }), grains(n, seed + 1, { rate: 180, hz: 3200, q: 5, length: 0.008 }), 1.1), 0.6);
  if (kind === "snow") return normalize(mixInto(bandpass(noise(n, seed), 1400, 0.8, { circular: true }), grains(n, seed + 1, { rate: 90, hz: 2200, q: 1.5, length: 0.025 }), 0.5), 0.5);
  if (kind === "ice") return normalize(highpass(noise(n, seed), 3500, { circular: true }), 0.4);
  if (kind === "rock") return normalize(mixInto(lowpass(noise(n, seed), 900, { circular: true }), grains(n, seed + 1, { rate: 70, hz: 1600, q: 8, length: 0.015 }), 1.4), 0.6);
  throw new Error(kind);
}

/** The loop's end faded into its start, for a loop whose tone does not end on a whole cycle. */
function crossfadeLoop(buf, over) {
  const head = buf.slice(0, over);
  for (let i = 0; i < over; i++) {
    const k = i / over, at = buf.length - over + i;
    buf[i] = buf[at] * (1 - k) + head[i] * k;
  }
  return buf;
}

/** A wooden bridge under the wheels: a rumble with plank knocks, 1 s seamless (24 planks). */
function bridge() {
  const n = seconds(1);
  const out = lowpass(noise(n, 1101), 250, { circular: true });
  for (let k = 0; k < 24; k++) {
    const at = Math.round((k * n) / 24);
    const knock = envelope(tone(seconds(0.05), 160), 0.001, 0.012);
    for (let i = 0; i < knock.length; i++) out[(at + i) % n] += knock[i] * 2.5;
  }
  return normalize(out, 0.6);
}

/** A splash: a burst of filtered noise with bubbles. */
function splash() {
  const n = seconds(0.9);
  const body = envelope(bandpass(noise(n, 1201), 900, 0.6), 0.005, 0.18);
  const bubbles = envelope(grains(n, 1202, { rate: 50, hz: 1300, q: 10, length: 0.02 }), 0.05, 0.3);
  return normalize(mixInto(body, bubbles, 0.6), 0.85);
}

/** A camera shutter: two clicks. */
function shutter() {
  const n = seconds(0.18);
  let out = envelope(bandpass(noise(seconds(0.03), 1301), 3000, 3), 0.0005, 0.006);
  out = mixInto(silence(n), out, 1);
  out = mixInto(out, envelope(bandpass(noise(seconds(0.03), 1302), 2200, 3), 0.0005, 0.008), 0.8, seconds(0.09));
  return normalize(out, 0.8);
}

/** Every sound: `[stem, samples]`. */
export function sounds() {
  const list = [
    // Menus.
    ["MOUSEON", blip(0.04, 1800, 2200, { decay: 0.012, gain: 0.35 })],
    ["CONOPTUP", blip(0.08, 900, 1400, { shape: "tri", decay: 0.03 })],
    ["STARTOFF", fadeEnds(normalize(mixInto(blip(0.25, 220, 110, { shape: "square", decay: 0.08 }), thud(0.25, { from: 180, to: 60 }), 0.5), 0.7))],
    ["GOOFF", fadeEnds(normalize(mixInto(mixInto(blip(0.6, 300, 900, { shape: "saw", decay: 0.3 }), blip(0.6, 450, 1350, { shape: "saw", decay: 0.3 }), 0.6), engine({ cycles: 15, roar: 0.5, bright: 0.9, seed: 4 }), 0.4), 0.75))],
    ["TRACK", blip(0.15, 1320, 1320, { shape: "tri", decay: 0.06 })],
    ["SLIDERUP", blip(0.05, 1200, 1500, { decay: 0.02, gain: 0.4 })],
    ["SLIDERDN", blip(0.05, 1500, 1200, { decay: 0.02, gain: 0.4 })],
    ["CROWD", crowd()],
    // Engines and drivetrain.
    ["STARTIDL", engine({ cycles: 30, roar: 0.15, bright: 0.15, rough: 0.35, seed: 11 })],
    ["M1-2-M2", engine({ cycles: 30, roar: 0.3, bright: 0.5, rough: 0.15, seed: 12 })],
    ["ACCEL3B", engine({ cycles: 30, roar: 0.55, bright: 0.95, rough: 0.1, seed: 13 })],
    ["2NDGEAR", fadeEnds(normalize(mixInto(clang(0.35, { base: 220, ring: 0.08, seed: 21, noiseAmt: 0.8 }), thud(0.35, { from: 90, to: 50, seed: 22 }), 0.7), 0.7))],
    ["3RDGEAR", fadeEnds(normalize(mixInto(clang(0.35, { base: 260, ring: 0.07, seed: 23, noiseAmt: 0.8 }), thud(0.35, { from: 100, to: 55, seed: 24 }), 0.7), 0.7))],
    ["SUSPEN1", fadeEnds(thud(0.5, { from: 110, to: 45, decay: 0.14, seed: 31, rattle: 0.3 }))],
    ["SUSPEN3", fadeEnds(thud(0.6, { from: 95, to: 38, decay: 0.18, seed: 32, rattle: 0.5 }))],
    ["SUSPEN5", fadeEnds(thud(0.7, { from: 80, to: 32, decay: 0.22, seed: 33, rattle: 0.7, knock: 0.6 }))],
    ["SUSPEN6", fadeEnds(normalize(mixInto(thud(0.9, { from: 70, to: 28, decay: 0.28, seed: 34, rattle: 0.9, knock: 0.8 }), clang(0.9, { base: 140, ring: 0.3, seed: 35 }), 0.4), 0.9))],
    ["SPLASH1", fadeEnds(splash())],
    ["WTR-ABV1", normalize(water(seconds(2), 1210), 0.6)],
    ["BRIDGE1", bridge()],
    // Skids and spins.
    ["SKID-C2", skid("cement", 1401)],
    ["SKID-D1", skid("dirt", 1402)], ["SKID-D2", skid("dirt", 1403)],
    ["SKID-G1", skid("gravel", 1404)], ["SKID-G2", skid("gravel", 1405)], ["SKID-G3", skid("gravel", 1406)],
    ["SNWSKID5", skid("snow", 1407)], ["SNWSKID6", skid("snow", 1408)], ["SNWSKID7", skid("snow", 1409)],
    ["SPINICE", skid("ice", 1410)],
    ["SPINROC1", skid("rock", 1411)], ["SPINROC2", skid("rock", 1412)], ["SPINROC3", skid("rock", 1413)],
    // Horns and vehicles.
    ["HORN1", horn(0.9, [233, 294])],
    ["HORN-A", horn(0.7, [349, 440, 523])],
    ["HORN-F", fadeEnds(normalize([0, 0.12, 0.24, 0.42, 0.54].reduce((acc, at, k) => mixInto(acc, horn(0.11, [[392, 330, 392, 523, 392][k]], { buzz: 0.3 }), 1, seconds(at)), silence(seconds(0.7))), 0.8))],
    ["YEEHAW", fadeEnds(whoop())],
    ["HUEY", huey()],
    ["BLIMP2", blimpHum()],
    ["TR-HORN", horn(2.2, [311, 370, 466], { buzz: 0.4, attack: 0.08, release: 0.3 })],
    ["TR-HORN2", horn(1.1, [311, 370, 466], { buzz: 0.4, attack: 0.06, release: 0.2 })],
    // Weather and events.
    ["RAIN4", rain()],
    ["THUNDR3B", fadeEnds(thunder(4, 1501, 0.6))], ["THUNDR5", fadeEnds(thunder(5, 1502, 0.3))],
    ["THUNDR6B", fadeEnds(thunder(3.5, 1503, 0.8))], ["THUNDR9B", fadeEnds(thunder(6, 1504, 0.2))],
    ["BUZZER3", buzzer(0.8, 110)], ["BUZZ3", buzzer(0.4, 147)], ["SHUTTER", shutter()],
    // Default object hits.
    ["HITPOST1", fadeEnds(normalize(mixInto(thud(0.35, { from: 260, to: 140, decay: 0.06, seed: 1601 }), clang(0.35, { base: 420, ring: 0.05, seed: 1602, noiseAmt: 0.2 }), 0.3), 0.8))],
    ["BARRICAD", fadeEnds(thud(0.4, { from: 200, to: 90, decay: 0.08, seed: 1603, knock: 0.8 }))],
    ["PYLON", fadeEnds(normalize(mixInto(thud(0.3, { from: 380, to: 220, decay: 0.05, seed: 1604, knock: 0.3 }), blip(0.3, 620, 520, { decay: 0.05 }), 0.4), 0.75))],
    ["CRASH1", fadeEnds(normalize(mixInto(clang(1.2, { base: 180, ring: 0.5, seed: 1605 }), grains(seconds(1.2), 1606, { rate: 60, hz: 3500, q: 4, length: 0.02 }), 0.6), 0.9))],
    ["STRIKE1", fadeEnds(clang(0.6, { base: 340, ring: 0.18, seed: 1607 }))],
  ];
  return list;
}

// --- Recordings ------------------------------------------------------------------------------------------------------

const ROOT = new URL("../../../", import.meta.url).pathname;
const SPEC_PATH = `${CONTENT_DIR}/sounds/sounds.json`;

/** `content/sounds/sounds.json`: each stem cut from a recording in content/sounds/src (or null when there is none). */
const spec = () => (existsSync(SPEC_PATH) ? JSON.parse(readFileSync(SPEC_PATH, "utf8")) : { sounds: {}, tables: {} });

/**
 * A recording decoded to mono at RATE, from `start` for `length` seconds (ffmpeg), through `filter` when given (an
 * ffmpeg audio filter chain applied after the cut, such as an echo tail: `apad=pad_dur=2,aecho=...`).
 */
export function decodeClip(file, { start = 0, length = null, filter = null } = {}) {
  const args = ["-v", "error", "-ss", String(start)];
  if (length) args.push("-t", String(length));
  args.push("-i", file);
  if (filter) args.push("-af", filter);
  args.push("-ac", "1", "-ar", String(RATE), "-f", "f32le", "-");
  const out = execFileSync("ffmpeg", args, { maxBuffer: 1 << 28 });
  return new Float32Array(out.buffer, out.byteOffset, out.byteLength / 4).slice();
}

/** A clip made to loop: its last `ms` cross-faded into its start, so the seam does not click. */
export function seamless(buf, ms = 120) {
  const n = Math.min(Math.floor(buf.length / 3), seconds(ms / 1000));
  const out = buf.slice(0, buf.length - n);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out[i] = buf[i] * Math.sqrt(t) + buf[buf.length - n + i] * Math.sqrt(1 - t);
  }
  return out;
}

/** One stem from its spec row: `{ src, start, length, filter, loop, gain, peak, mix: [{ src, start, length, gain, at }] }`. */
function cut(row) {
  const take = (r) => {
    if (!r.pick) return decodeClip(`${CONTENT_DIR}/sounds/src/${r.src}`, r);
    // Found in the recording: a one-shot from just before its loudest instant ("peak"), a loop from its loudest
    // stretch ("loud"), searched from `start` on.
    const all = decodeClip(`${CONTENT_DIR}/sounds/src/${r.src}`, { start: r.start ?? 0, length: r.within ?? null });
    const n = Math.min(all.length, seconds(r.length));
    let at = 0;
    if (r.pick === "peak") {
      let best = 0;
      for (let i = 0; i < all.length; i++) if (Math.abs(all[i]) > best) { best = Math.abs(all[i]); at = i; }
      at = Math.max(0, at - seconds(r.pre ?? 0.04));
    } else {
      const step = seconds(0.05);
      let best = -1;
      for (let i = 0; i + n <= all.length; i += step) {
        let e = 0;
        for (let k = i; k < i + n; k += 8) e += all[k] * all[k];
        if (e > best) { best = e; at = i; }
      }
    }
    return all.slice(at, Math.min(all.length, at + n));
  };
  let buf = take(row);
  for (const extra of row.mix ?? []) buf = mixInto(buf, take(extra), extra.gain ?? 1, seconds(extra.at ?? 0));
  if (row.highpass) buf = highpass(buf, row.highpass);
  if (row.lowpass) buf = lowpass(buf, row.lowpass);
  buf = normalize(buf, row.peak ?? 0.8);
  if (row.gain) buf = buf.map((v) => v * row.gain);
  return row.loop ? seamless(buf, row.crossfade ?? 120) : fadeEnds(buf, row.fade ?? 6);
}

/** An ambient table (DATA\SOUNDnnn.TXT) in the game's text layout (OpenPhotex parseMtmAmbientSounds). */
export function ambientTable({ checkpoint, lap, oneShots = [], loops = [] }) {
  const f = (v) => Number(v).toFixed(1);
  return [
    "checkpoint wav file", checkpoint, "finish lap wav file", lap,
    "number of one-shots", String(oneShots.length), "wavName, vol, timerMin, timerMax, weatherMask",
    ...oneShots.map((o) => `${o.wav}, ${f(o.volume)}, ${f(o.min)}, ${f(o.max)}, ${o.weather}`),
    "number of looping sounds", String(loops.length), "wavName, vol, weatherMask",
    ...loops.map((o) => `${o.wav}, ${f(o.volume)}, ${o.weather}`),
    "",
  ].join("\r\n");
}

export function entries() {
  const { sounds: rows = {}, tables = {} } = spec();
  const out = [];
  const made = new Set();
  for (const [stem, row] of Object.entries(rows)) {
    if (!row) continue;
    const srcs = [row.src, ...(row.mix ?? []).map((m) => m.src)];
    out.push({ name: `SOUND\\${stem}.WAV`, data: wav(cut(row)), source: row.source ?? "recordings", license: row.license ?? "CC0-1.0", from: srcs.map((x) => `content/sounds/src/${x}`) });
    made.add(stem);
  }
  // A fixed sound with no recording yet keeps the synthesized stand-in.
  for (const [stem, samples] of sounds()) if (!made.has(stem)) out.push({ name: `SOUND\\${stem}.WAV`, data: wav(samples), source: "script:audio" });
  for (const [n, table] of Object.entries(tables)) {
    out.push({ name: `DATA\\SOUND${n}.TXT`, data: new TextEncoder().encode(ambientTable(table)), source: "script:audio" });
  }
  return out;
}
