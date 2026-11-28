const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'DP-';
const CODE_LENGTH = 6;
const CODE_MASK = 2 ** 30 - 1;

export function newCode(rand: (n: number) => Uint8Array): number {
  const [a, b, c, d] = rand(4);
  return ((a! | (b! << 8) | (c! << 16) | (d! << 24)) & CODE_MASK) >>> 0;
}

export function formatCode(n: number): string {
  let out = '';
  for (let i = CODE_LENGTH - 1; i >= 0; i--) {
    out += ALPHABET[Math.floor(n / 32 ** i) % 32];
  }
  return PREFIX + out;
}

export function parseCode(s: string): number | null {
  if (s.length !== PREFIX.length + CODE_LENGTH) return null;
  if (s.slice(0, PREFIX.length).toUpperCase() !== PREFIX) return null;
  const body = s
    .slice(PREFIX.length)
    .toUpperCase()
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  let n = 0;
  for (const ch of body) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    n = n * 32 + v;
  }
  return n;
}
