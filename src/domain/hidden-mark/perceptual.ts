const BLOCK = 16;
const REFERENCE_STD = 12;
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.4;

export const blockScale = (std: number): number =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, std / REFERENCE_STD));

/** Scales each 16x16 block of `delta` by the local contrast of `luma`: texture hides more mark than flat areas. */
export function maskDelta(
  delta: Float32Array,
  luma: Float32Array,
  w: number,
  h: number,
): Float32Array {
  const out = new Float32Array(delta.length);
  for (let by = 0; by < h; by += BLOCK) {
    for (let bx = 0; bx < w; bx += BLOCK) {
      const y1 = Math.min(h, by + BLOCK);
      const x1 = Math.min(w, bx + BLOCK);
      let sum = 0;
      let sq = 0;
      for (let y = by; y < y1; y++) {
        for (let x = bx; x < x1; x++) {
          const v = luma[y * w + x]!;
          sum += v;
          sq += v * v;
        }
      }
      const n = (y1 - by) * (x1 - bx);
      const variance = Math.max(0, sq / n - (sum / n) ** 2);
      const scale = blockScale(Math.sqrt(variance));
      for (let y = by; y < y1; y++) {
        for (let x = bx; x < x1; x++)
          out[y * w + x] = delta[y * w + x]! * scale;
      }
    }
  }
  return out;
}
