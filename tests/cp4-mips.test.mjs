/*
  Community Patch 4's texture mipmaps (docs/CP4_EXE_ANALYSIS.md 15.13): colour the mean of the texels that are not
  black, alpha the OR of the four, down to 1 x 1; only for a see-through square power of two.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backdropMipChain, cp4MipChain } from "../src/shared/cp4-mips.js";

const image = (side, fill) => ({ width: side, height: side, rgba: Uint8Array.from({ length: side * side * 4 }, (_, i) => fill(Math.floor(i / 4), i % 4)) });

test("a thin blade keeps its cover: alpha by OR, colour from the texels that are not black", () => {
  // 4 x 4, clear and black but for one opaque green texel at (1, 1).
  const img = image(4, (t, ch) => (t === 5 ? [0, 200, 0, 255][ch] : 0));
  const chain = cp4MipChain(img);
  assert.equal(chain.length, 3);
  assert.deepEqual([chain[1].width, chain[2].width], [2, 1]);
  assert.deepEqual([...chain[1].data.slice(0, 4)], [0, 200, 0, 255], "the green texel alone, solid");
  assert.deepEqual([...chain[1].data.slice(4, 8)], [0, 0, 0, 0]);
  assert.deepEqual([...chain[2].data], [0, 200, 0, 255]);
  // Soft alphas OR together: 0x80 | 0x41 = 0xc1.
  const soft = image(2, (t, ch) => (ch === 3 ? [0x80, 0x41, 0, 0][t] : 100));
  assert.equal(cp4MipChain(soft)[1].data[3], 0xc1);
});

test("opaque pictures and odd shapes keep the GPU's mipmaps", () => {
  assert.equal(cp4MipChain(image(4, () => 255)), null);
  assert.equal(cp4MipChain({ width: 6, height: 6, rgba: new Uint8Array(144) }), null);
  assert.equal(cp4MipChain({ width: 8, height: 4, rgba: new Uint8Array(128) }), null);
});

test("model textures take them in the enhanced look, and stay out of texture stacks", () => {
  const ts = readFileSync(new URL("../src/render/track-scene.js", import.meta.url), "utf8");
  assert.match(ts, /const chain = image\.mips \?\? \(look === "classic" \? null : cp4MipChain\(image\)\);/);
  assert.match(ts, /textures\.set\(name, modelTextures\[name\] \? modelTexture\(modelTextures\[name\], look\) : null\);/);
  assert.match(readFileSync(new URL("../src/render/part-merge.js", import.meta.url), "utf8"), /map\.userData\.ownMips/);
});

test("an HD backdrop's mipmaps leave its white see-through texels out of the colour, and keep CP4's alpha by OR", () => {
  // 4 x 4: the left half a solid dark panel (40, 60, 80), the right half see-through white, as backdropsHD.pod's ring.
  const img = image(4, (t, ch) => (t % 4 < 2 ? [40, 60, 80, 255][ch] : [255, 255, 255, 0][ch]));
  const chain = backdropMipChain(img);
  assert.deepEqual(chain.map((l) => [l.width, l.height]), [[4, 4], [2, 2], [1, 1]]);
  // A texel straddling panel and ring: the panel's colour, solid. CP4's own chain counts the white in.
  const straddle = image(2, (t, ch) => (t % 2 === 0 ? [40, 60, 80, 255][ch] : [255, 255, 255, 0][ch]));
  assert.deepEqual([...backdropMipChain(straddle)[1].data], [40, 60, 80, 255]);
  assert.deepEqual([...cp4MipChain(straddle)[1].data], [147, 157, 167, 255]);
  // The ring's own texels, at every level and in the picture, take the colour round them, not white, and stay clear.
  assert.deepEqual([...chain[0].data.slice(8, 12)], [40, 60, 80, 0]);
  assert.deepEqual([...chain[1].data.slice(4, 8)], [40, 60, 80, 0]);
  assert.deepEqual([...chain[1].data.slice(0, 4)], [40, 60, 80, 255]);
  assert.deepEqual([...chain[2].data], [40, 60, 80, 255]);
  // The picture handed in is left as it was.
  assert.deepEqual([...img.rgba.slice(8, 12)], [255, 255, 255, 0]);
});

test("an HD backdrop's mipmaps weigh a soft texel by its alpha, take any size, and leave an opaque picture to the GPU", () => {
  const soft = { width: 2, height: 1, rgba: Uint8Array.of(200, 0, 0, 192, 0, 0, 200, 64) };
  const chain = backdropMipChain(soft);
  assert.deepEqual(chain.map((l) => [l.width, l.height]), [[2, 1], [1, 1]]);
  assert.deepEqual([...chain[1].data], [150, 0, 50, 192 | 64]);
  // 8 x 2 (a panel strip): halves down to 1 x 1, a side of 1 staying 1.
  const strip = { width: 8, height: 2, rgba: Uint8Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 0 : 255)) };
  strip.rgba[3] = 255;
  assert.deepEqual(backdropMipChain(strip).map((l) => [l.width, l.height]), [[8, 2], [4, 1], [2, 1], [1, 1]]);
  assert.equal(backdropMipChain(image(4, () => 255)), null);
});

test("only the sealed HD backdrop takes these mipmaps; every other model keeps CP4's chain", () => {
  const src = readFileSync(new URL("../src/render/track-scene.js", import.meta.url), "utf8");
  assert.match(src, /mips: backdropMipChain\(panels\)/);
  assert.match(src, /image\.mips \?\? \(look === "classic" \? null : cp4MipChain\(image\)\)/);
});
