export interface Raster {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;
}

const lumaOf = (r: number, g: number, b: number): number =>
  0.299 * r + 0.587 * g + 0.114 * b;

export function luma(r: Raster): Float32Array {
  const out = new Float32Array(r.w * r.h);
  // Stryker disable next-line EqualityOperator: writing one past the end of a typed array is a no-op
  for (let i = 0; i < out.length; i++) {
    out[i] = lumaOf(r.data[i * 4]!, r.data[i * 4 + 1]!, r.data[i * 4 + 2]!);
  }
  return out;
}

export function toGray(r: Raster): Raster {
  const l = luma(r);
  const data = new Uint8ClampedArray(r.data.length);
  // Stryker disable next-line EqualityOperator: writing one past the end of a typed array is a no-op
  for (let i = 0; i < l.length; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = l[i]!;
    data[i * 4 + 3] = r.data[i * 4 + 3]!;
  }
  return { w: r.w, h: r.h, data };
}

export function addLumaDelta(r: Raster, d: Float32Array): Raster {
  const data = new Uint8ClampedArray(r.data);
  for (let i = 0; i < d.length; i++) {
    for (let k = 0; k < 3; k++) data[i * 4 + k] = data[i * 4 + k]! + d[i]!;
  }
  return { w: r.w, h: r.h, data };
}
