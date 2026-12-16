/*
  A plain ZIP writer for the free pack's one-file download (build.mjs): each entry deflated (or stored when deflating
  does not help), no folders, no ZIP64 (every entry and the whole archive stay under 4 GiB). The timestamp is fixed, so
  the same files make the same bytes.
*/
import { crc32, deflateRawSync } from "node:zlib";

const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1; // 2026-01-01 00:00

/** The ZIP of `[{ name, data }]`, in that order. */
export function writeZip(entries) {
  const parts = [], central = [];
  let at = 0;
  for (const { name, data } of entries) {
    const nameBytes = new TextEncoder().encode(name);
    const packed = deflateRawSync(data, { level: 9 });
    const deflated = packed.length < data.length;
    const body = deflated ? packed : data;
    const crc = crc32(data) >>> 0;
    const head = (sig, extra) => {
      const b = Buffer.alloc(extra ? 46 : 30);
      let o = 0;
      const u16 = (v) => { b.writeUInt16LE(v, o); o += 2; }, u32 = (v) => { b.writeUInt32LE(v >>> 0, o); o += 4; };
      u32(sig);
      if (extra) u16(20); // made by
      u16(20); u16(0x800); u16(deflated ? 8 : 0); u16(DOS_TIME); u16(DOS_DATE);
      u32(crc); u32(body.length); u32(data.length); u16(nameBytes.length); u16(0);
      if (extra) { u16(0); u16(0); u16(0); u32(0); u32(at); }
      return b;
    };
    parts.push(head(0x04034b50, false), nameBytes, body);
    central.push(head(0x02014b50, true), nameBytes);
    at += 30 + nameBytes.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
