/*
  The music (OMUSIC.POD): the menu's `SOUND\SPLASH` and the tracks' song slots `SOUND\OMSONG1` to `OMSONG4`
  (gen/tracks.mjs points every track's music at one of them), from the recordings in content/music/src
  (SOURCES.json: each file's origin and license). content/music/music.json picks a recording per slot:

    { "slots": { "SPLASH": { "src": "<file in src/>", "start": 0, "length": null, "license": "CC0-1.0", "source": "..." } } }

  Each is encoded to MP3 (src/worker/sound-file.js plays SOUND\<stem>.MP3 before a WAV; every browser decodes it),
  stereo, 44.1 kHz, 96 kbps, with a short fade at each end. No music.json, or no slots: no music, and the game plays none.
*/
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { CONTENT_DIR } from "../paths.mjs";

const ROOT = new URL("../../../", import.meta.url).pathname;
const SPEC = `${CONTENT_DIR}/music/music.json`;

/** One slot's song as MP3 bytes. */
function encode({ src, start = 0, length = null, fadeIn = 0.05, fadeOut = 2 }) {
  const args = ["-v", "error", "-ss", String(start)];
  if (length) args.push("-t", String(length));
  args.push("-i", `${CONTENT_DIR}/music/src/${src}`);
  const filters = [`afade=t=in:d=${fadeIn}`];
  if (length) filters.push(`afade=t=out:st=${Math.max(0, length - fadeOut)}:d=${fadeOut}`);
  // No cover art and no ID3 tag: the file starts with its first frame, as the game's format probe reads it.
  args.push("-vn", "-af", filters.join(","), "-map_metadata", "-1", "-id3v2_version", "0", "-write_id3v1", "0", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", "-f", "mp3", "-");
  return new Uint8Array(execFileSync("ffmpeg", args, { maxBuffer: 1 << 28 }));
}

export function entries() {
  if (!existsSync(SPEC)) return [];
  const { slots = {} } = JSON.parse(readFileSync(SPEC, "utf8"));
  return Object.entries(slots).map(([slot, row]) => ({
    name: `SOUND\\${slot}.MP3`, data: encode(row), source: row.source ?? "music", license: row.license ?? "CC0-1.0",
    from: [`content/music/src/${row.src}`],
  }));
}
