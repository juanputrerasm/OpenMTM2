/*
  RGBA to PNG bytes, for the track pictures (the game takes UI\<stem>.PNG before the .BMP a SIT names) and for
  looking at generated art.
*/
import { crc32, deflateZlib } from "../../../src/vendor/openphotex/texture/png-write.js";

export function encodePng(rgba, width, height) {
  const stride = width * 4 + 1;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride + 1);
  const chunk = (type, data) => {
    const name = new TextEncoder().encode(type);
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(name, 4);
    out.set(data, 8);
    const body = new Uint8Array(4 + data.length);
    body.set(name);
    body.set(data, 4);
    dv.setUint32(8 + data.length, crc32(body) >>> 0);
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", ihdr), chunk("IDAT", deflateZlib(rows)), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
