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

function genPoly(): number[] {
  // product of minimal polys of alpha^1,3,5,7,9,11, coefficients over GF(2), index = degree
  const seen = new Set<number>();
  let g = [1];
  for (const s of [1, 3, 5, 7, 9, 11]) {
    const coset: number[] = [];
    for (let e = s; !seen.has(e); e = (e * 2) % 63) {
      seen.add(e);
      coset.push(e);
    }
    let m: number[] = [1]; // coefficients in GF(64)
    for (const e of coset) {
      const nm = new Array(m.length + 1).fill(0);
      for (let i = 0; i < m.length; i++) {
        nm[i + 1] ^= m[i]!;
        nm[i]! ^= mul(m[i]!, exp[e]!);
      }
      m = nm;
    }
    const r = new Array(g.length + m.length - 1).fill(0);
    for (let i = 0; i < g.length; i++)
      for (let j = 0; j < m.length; j++) r[i + j] ^= g[i]! & m[j]!;
    g = r;
  }
  return g;
}
const G = genPoly(); // degree 33
const R = G.length - 1;
if (R !== N - K) throw new Error('bad BCH generator degree ' + R);

/** Systematic: bits[0..32] parity, bits[33..62] message (LSB-first polynomial). */
export function bchEncode(msg: number): Uint8Array {
  const cw = new Uint8Array(N);
  for (let i = 0; i < K; i++) cw[R + i] = (msg >>> i) & 1;
  const rem = cw.slice();
  for (let i = N - 1; i >= R; i--)
    if (rem[i]) for (let j = 0; j <= R; j++) rem[i - R + j]! ^= G[j]!;
  for (let i = 0; i < R; i++) cw[i] = rem[i]!;
  return cw;
}

/** Returns {msg, errors} or null if uncorrectable. */
export function bchDecode(
  bits: Uint8Array,
): { msg: number; errors: number } | null {
  const s: number[] = [];
  let any = false;
  for (let j = 1; j <= 2 * T; j++) {
    let v = 0;
    for (let i = 0; i < N; i++) if (bits[i]) v ^= exp[(i * j) % 63]!;
    s.push(v);
    if (v) any = true;
  }
  const out = bits.slice();
  let errors = 0;
  if (any) {
    // Berlekamp-Massey
    const C = [1];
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
      while (C.length < B.length + m) C.push(0);
      for (let i = 0; i < B.length; i++) C[i + m]! ^= mul(coef, B[i]!);
      if (2 * L <= n) {
        L = n + 1 - L;
        B = Tm;
        b = d;
        m = 1;
      } else m++;
    }
    if (L > T) return null;
    const roots: number[] = [];
    for (let i = 0; i < N; i++) {
      let v = 0;
      for (let k = 0; k <= L; k++)
        if (C[k]) v ^= mul(C[k]!, exp[((((63 - i) * k) % 63) + 63) % 63]!);
      if (v === 0) roots.push(i);
    }
    if (roots.length !== L) return null;
    for (const r of roots) out[r]! ^= 1;
    errors = roots.length;
  }
  let msg = 0;
  for (let i = 0; i < K; i++) msg |= out[R + i]! << i;
  return { msg: msg >>> 0, errors };
}
export const BCH = { N, K, T };
