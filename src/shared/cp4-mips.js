/*
  Community Patch 4's texture mipmaps (docs/CP4_EXE_ANALYSIS.md 15.13). Pure, so it runs under Node.
*/

/**
 * Community Patch 4's mipmaps for a picture with see-through texels (CP4_EXE_ANALYSIS.md 15.13; beta 0.53 hotfix 4
 * `trid3d11.dll`, every texture it uploads, the HD art among it): each level halves the last, a texel's colour the mean
 * of those of its four that are not black, its alpha the bitwise OR of their four alphas, down to 1 x 1. So a texel with
 * anything solid under it stays solid: a grass blade or a leaf a few texels thin keeps its cover at every distance, where
 * the GPU's own mipmaps (the alpha averaged) thin it away under the cut-out's 0.5. Null for a picture that is not a
 * square power of two, or that is opaque throughout (its mipmaps are the GPU's).
 */
export function cp4MipChain({ rgba, width, height }) {
  if (width !== height || width < 2 || (width & (width - 1)) !== 0 || rgba.length !== width * height * 4) return null;
  let seeThrough = false;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { seeThrough = true; break; }
  if (!seeThrough) return null;
  const levels = [{ data: rgba, width, height }];
  let src = rgba, side = width;
  while (side > 1) {
    const half = side >> 1, out = new Uint8Array(half * half * 4);
    for (let y = 0; y < half; y++) {
      for (let x = 0; x < half; x++) {
        const a = ((2 * y) * side + 2 * x) * 4, b = a + 4, c = a + side * 4, d = c + 4;
        let r = 0, g = 0, bl = 0, n = 0, alpha = 0;
        for (const t of [a, b, c, d]) {
          alpha |= src[t + 3];
          if (src[t] | src[t + 1] | src[t + 2]) { r += src[t]; g += src[t + 1]; bl += src[t + 2]; n++; }
        }
        const o = (y * half + x) * 4;
        if (n) { out[o] = Math.trunc(r / n); out[o + 1] = Math.trunc(g / n); out[o + 2] = Math.trunc(bl / n); }
        out[o + 3] = alpha;
      }
    }
    levels.push({ data: out, width: half, height: half });
    src = out; side = half;
  }
  return levels;
}

/**
 * Mipmaps for an HD backdrop's sealed picture (render/track-scene.js `createBackdrops`). Its see-through texels are white
 * (Community Patch 3's backdropsHD.pod, TPARK's EE4DROP.PNG), and `cp4MipChain` counts white as a colour: where the
 * picture is drawn small a light line shows at panel joins and the skyline takes a light fringe. Here a texel's colour is
 * the mean of its four weighted by their alpha, so see-through texels are left out of it; its alpha is still the OR of
 * the four, as Community Patch 4's, so the sealed panels stay solid at every level. A texel with nothing solid under it,
 * at any level and in the picture itself, takes the colour of the coarser level's texel over it, so filtering into it
 * reads the colour round it and never the white. Any size (each level halves the last, rounded down, to 1 x 1); null for
 * a picture without see-through texels (the GPU's mipmaps are right for it).
 */
export function backdropMipChain({ rgba, width, height }) {
  if (!(width >= 1 && height >= 1) || rgba.length !== width * height * 4) return null;
  let seeThrough = false;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { seeThrough = true; break; }
  if (!seeThrough) return null;
  // Whether each texel of a level has anything solid under it: those without take their colour from the next level.
  const levels = [{ data: new Uint8Array(rgba), width, height }];
  const filled = [Uint8Array.from({ length: width * height }, (_, i) => (rgba[i * 4 + 3] ? 1 : 0))];
  let src = levels[0].data, w = width, h = height;
  while (w > 1 || h > 1) {
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1), out = new Uint8Array(hw * hh * 4), has = new Uint8Array(hw * hh);
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < hw; x++) {
        let r = 0, g = 0, b = 0, weight = 0, alpha = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const t = (Math.min(h - 1, 2 * y + dy) * w + Math.min(w - 1, 2 * x + dx)) * 4, a = src[t + 3];
            // A row or column folded in twice (a side of 1) is counted once.
            if ((dx && Math.min(w - 1, 2 * x + 1) === 2 * x) || (dy && Math.min(h - 1, 2 * y + 1) === 2 * y)) continue;
            alpha |= a;
            r += src[t] * a; g += src[t + 1] * a; b += src[t + 2] * a; weight += a;
          }
        }
        const o = (y * hw + x) * 4;
        if (weight) { out[o] = Math.round(r / weight); out[o + 1] = Math.round(g / weight); out[o + 2] = Math.round(b / weight); has[y * hw + x] = 1; }
        out[o + 3] = alpha;
      }
    }
    levels.push({ data: out, width: hw, height: hh });
    filled.push(has);
    src = out; w = hw; h = hh;
  }
  // Coarse to fine: an empty texel takes the colour of the one over it (the 1 x 1 has colour, as something is not clear).
  for (let k = levels.length - 2; k >= 0; k--) {
    const { data, width: lw, height: lh } = levels[k], up = levels[k + 1], has = filled[k];
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        if (has[y * lw + x]) continue;
        const o = (y * lw + x) * 4, p = (Math.min(up.height - 1, y >> 1) * up.width + Math.min(up.width - 1, x >> 1)) * 4;
        data[o] = up.data[p]; data[o + 1] = up.data[p + 1]; data[o + 2] = up.data[p + 2];
      }
    }
  }
  return levels;
}
