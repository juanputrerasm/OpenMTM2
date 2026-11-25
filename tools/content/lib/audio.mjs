/*
  Sound synthesis for the free pack (gen/audio.mjs). Buffers are Float32Array at RATE, mono unless said.

  Loops are made seamless by construction: tones complete whole cycles in the buffer, and noise is filtered circularly
  (`loopFilter` runs a filter round the buffer twice, so its state at the start is the state at the end).
*/
import { spawnSync } from "node:child_process";
import { random } from "./raster.mjs";

export const RATE = 22050;
export const seconds = (s, rate = RATE) => Math.round(s * rate);

export const silence = (n) => new Float32Array(n);

/** White noise, seeded. */
export function noise(n, seed) {
  const rnd = random(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rnd() * 2 - 1;
  return out;
}

/** A one-pole low-pass at `hz` (a number or `f(i)`), in place. `circular` primes the state from the buffer's end. */
export function lowpass(buf, hz, { circular = false, rate = RATE } = {}) {
  const f = typeof hz === "function" ? hz : () => hz;
  let y = 0;
  const pass = () => {
    for (let i = 0; i < buf.length; i++) {
      const a = 1 - Math.exp((-2 * Math.PI * f(i)) / rate);
      y += a * (buf[i] - y);
      buf[i] = y;
    }
  };
  if (circular) {
    // Warm up on a copy so the state at i = 0 is the state after the end.
    const copy = buf.slice();
    for (let i = 0; i < copy.length; i++) { const a = 1 - Math.exp((-2 * Math.PI * f(i)) / rate); y += a * (copy[i] - y); }
  }
  pass();
  return buf;
}

export function highpass(buf, hz, opts) {
  const low = lowpass(buf.slice(), hz, opts);
  for (let i = 0; i < buf.length; i++) buf[i] -= low[i];
  return buf;
}

/** A resonant band-pass (biquad, constant peak gain) at `hz` with quality `q`, in place. */
export function bandpass(buf, hz, q = 1, { circular = false, rate = RATE } = {}) {
  const f = typeof hz === "function" ? hz : () => hz;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const step = (i, x) => {
    const w = (2 * Math.PI * f(i)) / rate, alpha = Math.sin(w) / (2 * q), cos = Math.cos(w), a0 = 1 + alpha;
    const y = ((alpha) * x - alpha * x2 - (-2 * cos) * y1 - (1 - alpha) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
  if (circular) for (let i = 0; i < buf.length; i++) step(i, buf[i]);
  for (let i = 0; i < buf.length; i++) buf[i] = step(i, buf[i]);
  return buf;
}

/** `a + b * gain`, `b` starting at `at`, into a (grown when needed). */
export function mixInto(a, b, gain = 1, at = 0) {
  const out = a.length >= at + b.length ? a : (() => { const o = new Float32Array(at + b.length); o.set(a); return o; })();
  for (let i = 0; i < b.length; i++) out[at + i] += b[i] * gain;
  return out;
}

/** An envelope: attack seconds, then exponential decay with time constant `decay` seconds. */
export function envelope(buf, attack, decay, { rate = RATE, hold = 0 } = {}) {
  for (let i = 0; i < buf.length; i++) {
    const t = i / rate;
    const g = t < attack ? t / attack : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / decay);
    buf[i] *= g;
  }
  return buf;
}

/** A tone: `f(t)` the frequency in Hz (number or function), `shape` "sine", "saw", "square", "tri". */
export function tone(n, f, shape = "sine", { rate = RATE, phase = 0 } = {}) {
  const freq = typeof f === "function" ? f : () => f;
  const out = new Float32Array(n);
  let p = phase;
  for (let i = 0; i < n; i++) {
    const x = p - Math.floor(p);
    out[i] = shape === "sine" ? Math.sin(x * 2 * Math.PI) : shape === "saw" ? 2 * x - 1 : shape === "square" ? (x < 0.5 ? 1 : -1) : 1 - 4 * Math.abs(x - 0.5);
    p += freq(i / rate) / rate;
  }
  return out;
}

/** Soft clipping. */
export function drive(buf, amount = 2) {
  const k = Math.tanh(amount);
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * amount) / k;
  return buf;
}

/** Scaled so the peak is `peak` (0 to 1). */
export function normalize(buf, peak = 0.7) {
  let m = 0;
  for (const v of buf) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m;
  return buf;
}

/** Short fades at both ends, against clicks in one-shots. */
export function fadeEnds(buf, ms = 4, rate = RATE) {
  const n = Math.min(buf.length >> 1, Math.round((ms / 1000) * rate));
  for (let i = 0; i < n; i++) { buf[i] *= i / n; buf[buf.length - 1 - i] *= i / n; }
  return buf;
}

/** A 16-bit PCM WAV, mono or `channels` interleaved. */
export function wav(samples, { rate = RATE, channels = 1 } = {}) {
  const data = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) data[i] = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
  const out = new Uint8Array(44 + data.byteLength);
  const dv = new DataView(out.buffer);
  const text = (at, s) => [...s].forEach((c, i) => { out[at + i] = c.charCodeAt(0); });
  text(0, "RIFF"); dv.setUint32(4, 36 + data.byteLength, true); text(8, "WAVE");
  text(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, channels, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * channels * 2, true); dv.setUint16(32, channels * 2, true); dv.setUint16(34, 16, true);
  text(36, "data"); dv.setUint32(40, data.byteLength, true);
  out.set(new Uint8Array(data.buffer), 44);
  return out;
}

/** WAV bytes to Ogg Opus through ffmpeg (needed to build the music). */
export function toOggOpus(wavBytes, { bitrate = "96k" } = {}) {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "wav", "-i", "pipe:0", "-c:a", "libopus", "-b:a", bitrate,
    "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-f", "ogg", "pipe:1"], { input: wavBytes, maxBuffer: 1 << 28 });
  if (run.status !== 0) throw new Error(`ffmpeg could not make Ogg Opus: ${run.stderr?.toString() || run.error?.message}`);
  return new Uint8Array(run.stdout);
}
