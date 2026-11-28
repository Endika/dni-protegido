import { describe, expect, it } from 'vitest';
import { fft1d, fft2d } from './fft';

const SIGNAL = [3, -1, 4, 1, -5, 9, 2, -6];

function dft(re: number[], im: number[], inverse: boolean) {
  const n = re.length;
  const sign = inverse ? 1 : -1;
  const out = { re: [] as number[], im: [] as number[] };
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let t = 0; t < n; t++) {
      const a = (sign * 2 * Math.PI * k * t) / n;
      sr += re[t]! * Math.cos(a) - im[t]! * Math.sin(a);
      si += re[t]! * Math.sin(a) + im[t]! * Math.cos(a);
    }
    out.re.push(inverse ? sr / n : sr);
    out.im.push(inverse ? si / n : si);
  }
  return out;
}

const close = (got: Float64Array, want: number[]) =>
  Array.from(got).forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 9));

describe('fft1d', () => {
  it.each([false, true])(
    'matches the direct transform (inverse %s)',
    (inverse) => {
      const im = SIGNAL.map((v) => v / 2 - 1);
      const re = Float64Array.from(SIGNAL);
      const imArr = Float64Array.from(im);
      if (inverse) fft1d(re, imArr, true);
      else fft1d(re, imArr);
      const want = dft(SIGNAL, im, inverse);
      close(re, want.re);
      close(imArr, want.im);
    },
  );
});

describe('fft2d', () => {
  it('transforms rows then columns, and the inverse brings the square back', () => {
    const n = 4;
    const src = Array.from({ length: n * n }, (_, i) => ((i * 7) % 11) - 5);
    const re = Float64Array.from(src);
    const im = new Float64Array(n * n);
    fft2d(re, im, n);
    const rows = Array.from({ length: n }, (_, y) =>
      dft(src.slice(y * n, y * n + n), Array(n).fill(0), false),
    );
    for (let x = 0; x < n; x++) {
      const col = dft(
        rows.map((r) => r.re[x]!),
        rows.map((r) => r.im[x]!),
        false,
      );
      for (let y = 0; y < n; y++) {
        expect(re[y * n + x]).toBeCloseTo(col.re[y]!, 9);
        expect(im[y * n + x]).toBeCloseTo(col.im[y]!, 9);
      }
    }
    fft2d(re, im, n, true);
    close(re, src);
    close(im, Array(n * n).fill(0));
  });
});
