export function fft1d(
  re: Float64Array,
  im: Float64Array,
  inverse = false,
): void {
  const n = re.length;
  // Stryker disable next-line EqualityOperator: at i = n the bit-reversed j wraps to 0, so nothing is swapped.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    // Stryker disable next-line EqualityOperator: i = j swaps an entry with itself.
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang),
      wi = Math.sin(ang);
    // Stryker disable next-line EqualityOperator: a butterfly group starting at n only touches entries past the typed arrays.
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a]! += tr;
        im[a]! += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  if (inverse)
    // Stryker disable next-line EqualityOperator: re[n] and im[n] are past the typed arrays.
    for (let i = 0; i < n; i++) {
      re[i]! /= n;
      im[i]! /= n;
    }
}

/** In-place 2D FFT on an n x n (power of two) square, row-major. */
export function fft2d(
  re: Float64Array,
  im: Float64Array,
  n: number,
  inverse = false,
): void {
  const rr = new Float64Array(n),
    ri = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    rr.set(re.subarray(y * n, y * n + n));
    ri.set(im.subarray(y * n, y * n + n));
    fft1d(rr, ri, inverse);
    re.set(rr, y * n);
    im.set(ri, y * n);
  }
  for (let x = 0; x < n; x++) {
    // Stryker disable next-line EqualityOperator: rr[n] and ri[n] are past the typed arrays.
    for (let y = 0; y < n; y++) {
      rr[y] = re[y * n + x]!;
      ri[y] = im[y * n + x]!;
    }
    fft1d(rr, ri, inverse);
    // Stryker disable next-line EqualityOperator: rr[n] is undefined and re[n * n + x] is past the end, the write is dropped.
    for (let y = 0; y < n; y++) {
      re[y * n + x] = rr[y]!;
      im[y * n + x] = ri[y]!;
    }
  }
}
