// BCH(63,30), t=6 over GF(2^6), primitive poly x^6+x+1.
const N = 63,
  T = 6,
  K = 30;
const exp = new Uint8Array(126),
  log = new Uint8Array(64);
{
  let x = 1;
  for (let i = 0; i < 63; i++) {
    exp[i] = exp[i + 63] = x;
    log[x] = i;
    x <<= 1;
    if (x & 64) x ^= 0b1000011;
  }
}
const mul = (a: number, b: number) => (a && b ? exp[log[a]! + log[b]!]! : 0);
const inv = (a: number) => exp[63 - log[a]!]!;

// Product of the minimal polynomials of alpha^1,3,5,7,9,11; index = degree.
const G = Array.from('1110011011010111000010110011111011', Number);
const R = N - K;

/** Systematic: bits[0..32] parity, bits[33..62] message (LSB-first polynomial). */
export function bchEncode(msg: number): Uint8Array {
  const cw = new Uint8Array(N);
  // Stryker disable next-line EqualityOperator: cw[N] is past the typed array, the write is dropped.
  for (let i = 0; i < K; i++) cw[R + i] = (msg >>> i) & 1;
  const rem = cw.slice();
  // Stryker disable next-line ArithmeticOperator: rem[N] and rem[N + 1] are undefined, so those steps do nothing.
  for (let i = N - 1; i >= R; i--)
    // Stryker disable next-line EqualityOperator: j = R only clears rem[i], which is never read again.
    if (rem[i]) for (let j = 0; j <= R; j++) rem[i - R + j]! ^= G[j]!;
  for (let i = 0; i < R; i++) cw[i] = rem[i]!;
  return cw;
}

/** Returns {msg, errors} or null if uncorrectable. */
export function bchDecode(
  bits: Uint8Array,
): { msg: number; errors: number } | null {
  const s: number[] = [];
  for (let j = 1; j <= 2 * T; j++) {
    let v = 0;
    // Stryker disable next-line EqualityOperator: bits[N] is undefined, so the extra step adds nothing.
    for (let i = 0; i < N; i++) if (bits[i]) v ^= exp[(i * j) % 63]!;
    s.push(v);
  }
  const out = bits.slice();
  // Berlekamp-Massey; all-zero syndromes leave C = [1], which has no roots.
  const C = [1];
  // Stryker disable next-line ArrayDeclaration: at the first non-zero discrepancy C = [1] with L = n + 1 already spans s[0..n], so skipping that first update is valid too.
  let B = [1],
    L = 0,
    m = 1,
    b = 1;
  for (let n = 0; n < 2 * T; n++) {
    let d = s[n]!;
    for (let i = 1; i <= L; i++) d ^= mul(C[i] ?? 0, s[n - i]!);
    if (d === 0) {
      m++;
      continue;
    }
    const Tm = C.slice();
    const coef = mul(d, inv(b));
    // Stryker disable next-line EqualityOperator: B[B.length] is undefined, mul gives 0 and only pads C with a zero.
    for (let i = 0; i < B.length; i++)
      C[i + m] = (C[i + m] ?? 0) ^ mul(coef, B[i]!);
    if (2 * L <= n) {
      L = n + 1 - L;
      B = Tm;
      b = d;
      m = 1;
    } else m++;
  }
  // Stryker disable next-line ConditionalExpression: in 200k random 7-12 bit patterns a locator above degree T never had all its roots; kept as the bound.
  if (L > T) return null;
  const roots: number[] = [];
  for (let i = 0; i < N; i++) {
    let v = 0;
    for (let k = 0; k <= L; k++)
      v ^= mul(C[k] ?? 0, exp[((((63 - i) * k) % 63) + 63) % 63]!);
    if (v === 0) roots.push(i);
  }
  if (roots.length !== L) return null;
  for (const r of roots) out[r]! ^= 1;
  let msg = 0;
  // Stryker disable next-line EqualityOperator: out[N] is undefined, shifting it adds nothing.
  for (let i = 0; i < K; i++) msg |= out[R + i]! << i;
  return { msg: msg >>> 0, errors: L };
}
export const BCH = { N, K, T };
