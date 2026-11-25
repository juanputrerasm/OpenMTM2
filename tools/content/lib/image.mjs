/*
  Image files (JPEG, PNG) to `{ width, height, rgba }` through ffmpeg, for the generators that start from photos
  (content/photos) or from community art kept as images. Optionally scaled on the way in.
*/
import { execFileSync } from "node:child_process";

export function readImage(path, { width = null, height = null } = {}) {
  const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path]).toString().trim();
  let [w, h] = probe.split(",").map(Number);
  const args = ["-v", "error", "-i", path];
  if (width || height) {
    w = width ?? Math.round((w * height) / h);
    h = height ?? Math.round((h * width) / w);
    args.push("-vf", `scale=${w}:${h}:flags=lanczos`);
  }
  args.push("-f", "rawvideo", "-pix_fmt", "rgba", "-");
  const rgba = new Uint8Array(execFileSync("ffmpeg", args, { maxBuffer: 1 << 28 }));
  return { width: w, height: h, rgba };
}
