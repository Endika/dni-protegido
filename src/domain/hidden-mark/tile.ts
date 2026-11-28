// Periodic (tiled) band-limited spread-spectrum pattern: one sync carrier plus
// 63 BCH(63,30) bit carriers, orthogonalised, on a T x T tile. Two 1-D "rulers"
// let the decoder recover scale and period blindly after resize or crop.
// Decode: high-pass and clip, find the lattice, fold to one tile, sync phase
// with the sync carrier, correlate the bit carriers.
import { addLumaDelta, luma, type Raster } from '../image/pixels';
import { mulberry32 } from '../random/mulberry32';
import { bchDecode, bchEncode } from './bch';
import { fft1d, fft2d } from './fft';
import { maskDelta } from './perceptual';

const T = 128;
const NBIT = 63;
const NC = 1 + NBIT;
const SYNC_W = 2;

let carriers: Float64Array[] | null = null;
function getCarriers(f0 = 0.05, f1 = 0.22): Float64Array[] {
  if (carriers) return carriers;
  const rnd = mulberry32(0xd17a);
  const list: Float64Array[] = [];
  for (let k = 0; k < NC; k++) {
    const re = new Float64Array(T * T),
      im = new Float64Array(T * T);
    for (let i = 0; i < T * T; i++) {
      const u = i % T,
        v = (i / T) | 0;
      const fu = (u < T / 2 ? u : u - T) / T,
        fv = (v < T / 2 ? v : v - T) / T;
      const r = Math.hypot(fu, fv);
      const a = rnd() * 2 * Math.PI;
      if (r >= f0 && r <= f1) {
        re[i] = Math.cos(a);
        im[i] = Math.sin(a);
      }
    }
    // hermitian-symmetrise: take real part of inverse transform
    fft2d(re, im, T, true);
    list.push(re);
  }
  for (let k = 0; k < NC; k++) {
    const c = list[k];
    for (let j = 0; j < k; j++) {
      const d = list[j];
      let dot = 0;
      for (let i = 0; i < c!.length; i++) dot += c![i]! * d![i]!;
      const pr = dot / c!.length;
      for (let i = 0; i < c!.length; i++) c![i]! -= pr * d![i]!;
    }
    let e = 0;
    for (let i = 0; i < c!.length; i++) e += c![i]! * c![i]!;
    const s = 1 / Math.sqrt(e / c!.length);
    for (let i = 0; i < c!.length; i++) c![i]! *= s;
  }
  carriers = list;
  return list;
}

const RMS = 2.8;

function embedDelta(w: number, h: number, code: number): Float32Array {
  const cs = getCarriers();
  const cw = bchEncode(code);
  const tile = new Float64Array(T * T);
  const norm =
    Math.sqrt(RMS * RMS - 2 * RULER_RMS * RULER_RMS) /
    Math.sqrt(SYNC_W * SYNC_W + NBIT);
  for (let i = 0; i < T * T; i++)
    tile[i] =
      SYNC_W * cs[0]![i]! * norm + rulerValue(i % T) + rulerValue((i / T) | 0);
  for (let k = 0; k < NBIT; k++) {
    const s = (cw[k] ? 1 : -1) * norm;
    const c = cs[1 + k];
    for (let i = 0; i < T * T; i++) tile[i]! += s * c![i]!;
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) out[y * w + x] = tile[(y % T) * T + (x % T)]!;
  return out;
}

function boxBlurHP(
  src: Float32Array,
  w: number,
  h: number,
  r: number,
  clip: number,
): Float32Array {
  const tmp = new Float32Array(w * h),
    out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++)
      s += src[y * w + Math.min(w - 1, Math.max(0, x))]!;
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s +=
        src[y * w + Math.min(w - 1, x + r + 1)]! -
        src[y * w + Math.max(0, x - r)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++)
      s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]!;
    for (let y = 0; y < h; y++) {
      const v = src[y * w + x]! - s / n;
      out[y * w + x] = v > clip ? clip : v < -clip ? -clip : v;
      s +=
        tmp[Math.min(h - 1, y + r + 1) * w + x]! -
        tmp[Math.max(0, y - r) * w + x]!;
    }
  }
  return out;
}

interface Peak {
  dx: number;
  dy: number;
  v: number;
}

const RK0 = 4,
  RK1 = 16;
const rulerPhase = (() => {
  const r = mulberry32(0x5eed);
  return Array.from({ length: RK1 + 1 }, () => r() * 2 * Math.PI);
})();
const RULER_RMS = 1.2;
function rulerValue(u: number): number {
  const A = (RULER_RMS * Math.SQRT2) / Math.sqrt(RK1 - RK0 + 1);
  let v = 0;
  for (let k = RK0; k <= RK1; k++)
    v += A * Math.cos((2 * Math.PI * k * u) / T + rulerPhase[k]!);
  return v;
}

/** Comb detector: period P (px) of a 1-D profile carrying harmonics RK0..RK1 of 1/P. */
function rulerPeriods(prof: Float64Array, nAlt: number, refine = true): Peak[] {
  const n = prof.length;
  let m = 0;
  for (let i = 0; i < n; i++) m += prof[i]!;
  m /= n;
  const win = new Float64Array(n);
  for (let i = 0; i < n; i++)
    win[i] =
      (prof[i]! - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  const nfft = 16384;
  const re = new Float64Array(nfft),
    im = new Float64Array(nfft);
  re.set(win);
  fft1d(re, im);
  const pw = new Float64Array(nfft / 2);
  for (let i = 0; i < nfft / 2; i++) pw[i] = re[i]! * re[i]! + im[i]! * im[i]!;
  const sorted = Float64Array.from(
    pw.subarray(Math.round(nfft * 0.02), Math.round(nfft * 0.5)),
  ).sort();
  const med = sorted[sorted.length >> 1]! + 1e-12;
  const at = (f: number) => {
    const x = f * nfft;
    const i = Math.floor(x);
    const fr = x - i;
    return i + 1 < pw.length ? pw[i]! * (1 - fr) + pw[i + 1]! * fr : 0;
  };
  const score = (P: number) => {
    let s = 0;
    for (let k = RK0; k <= RK1; k++) s += Math.log(1 + at(k / P) / med);
    return s;
  };
  const pts: { P: number; s: number }[] = [];
  for (let P = 40; P <= 200; P += 0.05) pts.push({ P, s: score(P) });
  const res: Peak[] = [];
  const taken: number[] = [];
  for (let c = 0; c < nAlt; c++) {
    let bi = -1;
    for (let i = 0; i < pts.length; i++)
      if (
        !taken.some((t) => Math.abs(pts[i]!.P - t) < 3) &&
        (bi < 0 || pts[i]!.s > pts[bi]!.s)
      )
        bi = i;
    if (bi < 0) break;
    // refine on a fine grid with exact DFT of the harmonics
    const exact = (P: number) => {
      let s = 0;
      for (let k = RK0; k <= RK1; k++) {
        let cr = 0,
          ci = 0;
        const w = (2 * Math.PI * k) / P;
        for (let i = 0; i < n; i++) {
          cr += win[i]! * Math.cos(w * i);
          ci += win[i]! * Math.sin(w * i);
        }
        s += Math.log(1 + (cr * cr + ci * ci) / med);
      }
      return s;
    };
    if (!refine) {
      taken.push(pts[bi]!.P);
      res.push({ dx: pts[bi]!.P, dy: 0, v: pts[bi]!.s });
      continue;
    }
    let bestP = pts[bi]!.P,
      bestS = exact(bestP);
    for (let step = 0.1; step > 0.004; step /= 2) {
      for (const d of [-step, step]) {
        const sc = exact(bestP + d);
        if (sc > bestS) {
          bestS = sc;
          bestP += d;
        }
      }
      for (const d of [-step, step]) {
        const sc = exact(bestP + d);
        if (sc > bestS) {
          bestS = sc;
          bestP += d;
        }
      }
    }
    taken.push(pts[bi]!.P);
    res.push({ dx: bestP, dy: 0, v: bestS });
  }
  return res;
}

function profiles(hp: Float32Array, w: number, h: number) {
  const px = new Float64Array(w),
    py = new Float64Array(h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = hp[y * w + x];
      px[x]! += v! / h;
      py[y]! += v! / w;
    }
  return { px, py };
}

function fold(
  hp: Float32Array,
  w: number,
  h: number,
  a: Peak,
  b: Peak,
  roi?: number,
): Float64Array {
  const sum = new Float64Array(T * T),
    cnt = new Float64Array(T * T);
  const ax = a.dx / T,
    ay = a.dy / T,
    bx = b.dx / T,
    by = b.dy / T;
  const span =
    Math.ceil(
      Math.hypot(w, h) /
        Math.min(Math.hypot(a.dx, a.dy), Math.hypot(b.dx, b.dy)),
    ) + 2;
  for (let j = -span; j <= span; j++) {
    for (let i = -span; i <= span; i++) {
      const qx = i * a.dx + j * b.dx,
        qy = i * a.dy + j * b.dy;
      const cx = qx + (a.dx + b.dx) / 2,
        cy = qy + (a.dy + b.dy) / 2;
      if (cx < -T * 2 || cy < -T * 2 || cx > w + T * 2 || cy > h + T * 2)
        continue;
      if (
        roi &&
        (Math.abs(cx - w / 2) > roi / 2 + T ||
          Math.abs(cy - h / 2) > roi / 2 + T)
      )
        continue;
      for (let v = 0; v < T; v++) {
        let px = qx + v * bx,
          py = qy + v * by;
        for (let u = 0; u < T; u++, px += ax, py += ay) {
          if (px < 0 || py < 0 || px >= w - 1 || py >= h - 1) continue;
          const xi = px | 0,
            yi = py | 0,
            fx = px - xi,
            fy = py - yi;
          const o = yi * w + xi;
          const s =
            hp[o]! * (1 - fx) * (1 - fy) +
            hp[o + 1]! * fx * (1 - fy) +
            hp[o + w]! * (1 - fx) * fy +
            hp[o + w + 1]! * fx * fy;
          sum[v * T + u]! += s;
          cnt[v * T + u]!++;
        }
      }
    }
  }
  for (let i = 0; i < T * T; i++) if (cnt[i]! > 0) sum[i]! /= cnt[i]!;
  return sum;
}

const HP_RADIUS = 8;
const CLIP = 16;
const Z_MIN = 6;
const Z_OK = 7;
const STRIP = 120;

function decode(
  luma: Float32Array,
  w: number,
  h: number,
): { code: number; z: number } | null {
  const cs = getCarriers();
  const hp = boxBlurHP(luma, w, h, HP_RADIUS, CLIP);
  let best = null as {
    z: number;
    tile: Float64Array;
    a: Peak;
    b: Peak;
    sh: [number, number];
  } | null;
  const c0re = Float64Array.from(cs[0]!),
    c0im = new Float64Array(T * T);
  fft2d(c0re, c0im, T);
  let lastZ = 0;
  const tryLattice = (as: Peak[], bs: Peak[], roi?: number) => {
    for (const pa of as)
      for (const pb of bs) {
        const tile = fold(hp, w, h, pa, pb, roi);
        const re = Float64Array.from(tile),
          im = new Float64Array(T * T);
        fft2d(re, im, T);
        const xr = new Float64Array(T * T),
          xi = new Float64Array(T * T);
        for (let i = 0; i < T * T; i++) {
          xr[i] = re[i]! * c0re[i]! + im[i]! * c0im[i]!;
          xi[i] = im[i]! * c0re[i]! - re[i]! * c0im[i]!;
        }
        fft2d(xr, xi, T, true);
        let mx = -Infinity,
          mi = 0,
          mean = 0,
          sq = 0;
        for (let i = 0; i < T * T; i++) {
          const v = xr[i]!;
          mean += v;
          sq += v * v;
          if (v > mx) {
            mx = v;
            mi = i;
          }
        }
        mean /= T * T;
        const sd = Math.sqrt(sq / (T * T) - mean * mean);
        const z = (mx - mean) / (sd || 1);
        const pu = mi % T,
          pv = (mi / T) | 0;
        const at = (u: number, v: number) =>
          xr[((v + T) % T) * T + ((u + T) % T)]!;
        const sub = (m: number, c: number, p: number) => {
          const d = m - 2 * c + p;
          return d === 0 ? 0 : (0.5 * (m - p)) / d;
        };
        const su = sub(at(pu - 1, pv), mx, at(pu + 1, pv)),
          sv = sub(at(pu, pv - 1), mx, at(pu, pv + 1));
        lastZ = z;
        if (!best || z > best.z)
          best = { z, tile, a: pa, b: pb, sh: [pu + su, pv + sv] };
      }
  };
  {
    const t0 = profiles(hp, w, h);
    const pa = rulerPeriods(t0.px, 4),
      pb = rulerPeriods(t0.py, 4);
    const periodsX = [...pa.map((p) => p.dx), ...pb.map((p) => p.dx)];
    const periodsY = [...pb.map((p) => p.dx), ...pa.map((p) => p.dx)];
    const hyp: [number, number][] = [];
    for (let i = 0; i < periodsX.length; i++)
      for (let j = 0; j < periodsY.length; j++) {
        const r = periodsX[i]! / periodsY[j]!;
        if (r < 0.8 || r > 1.25) continue;
        if (
          hyp.some(
            ([x, y]) =>
              Math.abs(x - periodsX[i]!) < 0.3 &&
              Math.abs(y - periodsY[j]!) < 0.3,
          )
        )
          continue;
        hyp.push([periodsX[i]!, periodsY[j]!]);
      }
    for (const [px, py] of hyp) {
      tryLattice([{ dx: px, dy: 0, v: 0 }], [{ dx: 0, dy: py, v: 0 }]);
      if (best && (best as { z: number }).z >= Z_OK) break;
    }
  }
  if (!best || (best as { z: number }).z < Z_MIN + 1) {
    // small rotation: ruler periods from central strips (shear stays small), then search theta by fold z-score
    const sh = Math.min(h, STRIP),
      sw = Math.min(w, STRIP);
    const sx = new Float64Array(w),
      sy = new Float64Array(h);
    for (let y = (h - sh) >> 1; y < ((h - sh) >> 1) + sh; y++)
      for (let x = 0; x < w; x++) sx[x]! += hp[y * w + x]! / sh;
    for (let y = 0; y < h; y++)
      for (let x = (w - sw) >> 1; x < ((w - sw) >> 1) + sw; x++)
        sy[y]! += hp[y * w + x]! / sw;
    const qa = rulerPeriods(sx, 2),
      qb = rulerPeriods(sy, 2);
    const cand: [number, number][] = [];
    for (const p of [...qa, ...qb])
      for (const q of [...qa, ...qb]) {
        const r = p.dx / q.dx;
        if (
          r >= 0.8 &&
          r <= 1.25 &&
          !cand.some(
            ([x, y]) => Math.abs(x - p.dx) < 0.3 && Math.abs(y - q.dx) < 0.3,
          )
        )
          cand.push([p.dx, q.dx]);
      }
    const lat = (th: number, P: number, Q: number): [Peak, Peak] => [
      { dx: P * Math.cos(th), dy: P * Math.sin(th), v: 0 },
      { dx: -Q * Math.sin(th), dy: Q * Math.cos(th), v: 0 },
    ];
    let bestTh = 0,
      bestZ = -Infinity,
      bestPQ = cand[0];
    for (const [P, Q] of cand.slice(0, 4)) {
      for (let d = -3; d <= 3.001; d += 0.3) {
        const l = lat((d * Math.PI) / 180, P, Q);
        tryLattice([l[0]], [l[1]], 640);
        if (lastZ > bestZ) {
          bestZ = lastZ;
          bestTh = d;
          bestPQ = [P, Q];
        }
      }
    }
    let [bp, bq] = bestPQ!;
    const ev = (th: number, P: number, Q: number) => {
      const l = lat((th * Math.PI) / 180, P, Q);
      tryLattice([l[0]], [l[1]]);
      return lastZ;
    };
    let bz = -Infinity;
    for (let d = bestTh - 0.3; d <= bestTh + 0.3001; d += 0.05) {
      const z = ev(d, bp, bq);
      if (z > bz) {
        bz = z;
        bestTh = d;
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (const dd of [-0.3, -0.2, -0.1, 0.1, 0.2, 0.3]) {
        const z = ev(bestTh, bp + dd / (pass + 1), bq);
        if (z > bz) {
          bz = z;
          bp += dd / (pass + 1);
        }
      }
      for (const dd of [-0.3, -0.2, -0.1, 0.1, 0.2, 0.3]) {
        const z = ev(bestTh, bp, bq + dd / (pass + 1));
        if (z > bz) {
          bz = z;
          bq += dd / (pass + 1);
        }
      }
      for (const dd of [-0.04, -0.02, 0.02, 0.04]) {
        const z = ev(bestTh + dd, bp, bq);
        if (z > bz) {
          bz = z;
          bestTh += dd;
        }
      }
    }
  }
  if (!best) return null;
  const re = Float64Array.from(best.tile),
    im = new Float64Array(T * T);
  fft2d(re, im, T);
  for (let i = 0; i < T * T; i++) {
    const u = i % T,
      v = (i / T) | 0;
    const fu = (u < T / 2 ? u : u - T) / T,
      fv = (v < T / 2 ? v : v - T) / T;
    const ph = 2 * Math.PI * (fu * best.sh[0] + fv * best.sh[1]);
    const c = Math.cos(ph),
      s = Math.sin(ph);
    const r = re[i]! * c - im[i]! * s;
    im[i] = re[i]! * s + im[i]! * c;
    re[i] = r;
  }
  fft2d(re, im, T, true);
  const dot = (c: Float64Array) => {
    let s = 0;
    for (let i = 0; i < T * T; i++) s += re[i]! * c[i]!;
    return s / (T * T);
  };
  const bits = new Uint8Array(NBIT);
  for (let k = 0; k < NBIT; k++) bits[k] = dot(cs[1 + k]!) > 0 ? 1 : 0;
  const dec = bchDecode(bits);
  if (!dec || best.z < Z_MIN) return null;
  return { code: dec.msg, z: best.z };
}

export function embedHiddenCode(r: Raster, code: number): Raster {
  const delta = maskDelta(embedDelta(r.w, r.h, code), luma(r), r.w, r.h);
  return addLumaDelta(r, delta);
}

export function readHiddenCode(
  r: Raster,
): { code: number; confidence: number } | null {
  const found = decode(luma(r), r.w, r.h);
  return found && { code: found.code, confidence: found.z };
}
