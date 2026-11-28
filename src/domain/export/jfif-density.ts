const SOI = [0xff, 0xd8] as const;
const JFIF_ID = [0x4a, 0x46, 0x49, 0x46, 0x00] as const;
const APP0_LEN = 18;
const UNITS_OFFSET = 13;
const MAX_DENSITY = 0xffff;

const hasJfif = (b: Uint8Array): boolean =>
  b[2] === 0xff &&
  b[3] === 0xe0 &&
  JFIF_ID.every((v, i) => b[6 + i] === v) &&
  b.length >= UNITS_OFFSET + 5;

const header = (dpi: number): number[] => [
  0xff,
  0xe0,
  0x00,
  0x10,
  ...JFIF_ID,
  0x01,
  0x01,
  1,
  dpi >> 8,
  dpi & 0xff,
  dpi >> 8,
  dpi & 0xff,
  0x00,
  0x00,
];

/** Sets a dots-per-inch density in the JFIF header so the image prints at its real size. */
export function setJfifDensity(jpeg: Uint8Array, dpi: number): Uint8Array {
  if (!Number.isInteger(dpi) || dpi < 1 || dpi > MAX_DENSITY) {
    throw new RangeError('density out of range');
  }
  if (jpeg[0] !== SOI[0] || jpeg[1] !== SOI[1]) throw new Error('not a JPEG');
  if (hasJfif(jpeg)) {
    const out = jpeg.slice();
    out.set([1, dpi >> 8, dpi & 0xff, dpi >> 8, dpi & 0xff], UNITS_OFFSET);
    return out;
  }
  const out = new Uint8Array(jpeg.length + APP0_LEN);
  out.set(SOI);
  out.set(header(dpi), 2);
  out.set(jpeg.subarray(2), 2 + APP0_LEN);
  return out;
}
