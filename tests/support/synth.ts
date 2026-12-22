import { CARD_H, CARD_W } from '../../src/domain/geometry/homography';
import type { Raster } from '../../src/domain/image/pixels';
import { mulberry32 } from '../../src/domain/random/mulberry32';

type RGB = [number, number, number];

function drawSegment(
  cov: Float32Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  hw: number,
  w = CARD_W,
  h = CARD_H,
): void {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - hw - 1));
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + hw + 1));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - hw - 1));
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + hw + 1));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.min(
        1,
        Math.max(0, ((x - x0) * dx + (y - y0) * dy) / len2),
      );
      const ax = x - (x0 + t * dx);
      const ay = y - (y0 + t * dy);
      const d = Math.sqrt(ax * ax + ay * ay);
      const c = Math.min(1, Math.max(0, hw + 0.5 - d));
      const i = y * w + x;
      if (c > cov[i]!) cov[i] = c;
    }
  }
}

function glyph(
  rnd: () => number,
  cov: Float32Array,
  ox: number,
  oy: number,
  gw: number,
  gh: number,
  hw: number,
): void {
  const strokes = 2 + Math.floor(rnd() * 3);
  let px = rnd() * gw;
  let py = rnd() * gh;
  for (let s = 0; s < strokes; s++) {
    const nx = rnd() * gw;
    const ny = rnd() * gh;
    drawSegment(cov, ox + px, oy + py, ox + nx, oy + ny, hw);
    px = nx;
    py = ny;
  }
}

const cards = new Map<number, Raster>();

/** Deterministic fake ID-1 card: gradients, fine guilloche lines, a portrait and text-like strokes. Drawn once per seed; each call gets its own copy. */
export function makeCard(seed: number): Raster {
  const card = cards.get(seed) ?? drawCard(seed);
  cards.set(seed, card);
  return { ...card, data: new Uint8ClampedArray(card.data) };
}

function drawCard(seed: number): Raster {
  const rnd = mulberry32(seed * 7919 + 13);
  const w = CARD_W;
  const h = CARD_H;
  const px = new Float32Array(w * h * 3);
  const tint: RGB = [200 + rnd() * 50, 200 + rnd() * 50, 200 + rnd() * 50];
  const tint2: RGB = [150 + rnd() * 100, 170 + rnd() * 80, 190 + rnd() * 60];
  const ink: RGB = [40 + rnd() * 60, 60 + rnd() * 80, 100 + rnd() * 100];
  const lines = Array.from({ length: 3 }, () => ({
    fy: 0.09 + rnd() * 0.14,
    f1: 0.004 + rnd() * 0.01,
    f2: 0.011 + rnd() * 0.02,
    a1: 3 + rnd() * 12,
    a2: 1 + rnd() * 5,
    p1: rnd() * 6.28,
    p2: rnd() * 6.28,
    str: 0.1 + rnd() * 0.25,
    x0: rnd() * 0.3 * w,
    x1: (0.6 + rnd() * 0.4) * w,
  }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const g = (x / w + y / h) / 2;
      const lo = 10 * (0.5 + 0.5 * Math.sin(x * 0.006 + y * 0.004 + seed));
      let line = 0;
      for (const f of lines) {
        if (x < f.x0 || x > f.x1) continue;
        const v = Math.sin(
          ((y * f.fy +
            f.a1 * Math.sin(x * f.f1 + f.p1) +
            f.a2 * Math.sin(x * f.f2 + f.p2)) *
            6.2832) /
            3,
        );
        line = Math.max(line, Math.max(0, 1 - Math.abs(v) * 4) * f.str);
      }
      const i = (y * w + x) * 3;
      for (let k = 0; k < 3; k++) {
        const base = tint[k]! * (1 - g) + tint2[k]! * g + lo;
        px[i + k] = base * (1 - line) + ink[k]! * line;
      }
    }
  }
  const blend = (cov: Float32Array, col: RGB, op: number): void => {
    for (let i = 0; i < w * h; i++) {
      const c = cov[i]! * op;
      if (c > 0)
        for (let k = 0; k < 3; k++)
          px[i * 3 + k] = px[i * 3 + k]! * (1 - c) + col[k]! * c;
    }
  };

  const cx = 0.17 * w;
  const cy = 0.5 * h;
  const skin: RGB = [190 + rnd() * 40, 150 + rnd() * 40, 120 + rnd() * 40];
  for (let y = Math.floor(0.27 * h); y < Math.floor(0.82 * h); y++) {
    for (let x = Math.floor(0.05 * w); x < Math.floor(0.29 * w); x++) {
      const i = (y * w + x) * 3;
      const bg = 140 + 60 * ((x - 0.05 * w) / (0.24 * w));
      let rgb: RGB = [bg, bg + 10, bg + 25];
      const hx = (x - cx) / 90;
      const hy = (y - (cy - 70)) / 120;
      const head = hx * hx + hy * hy;
      if (head < 1) {
        const s = 1 - head * 0.45;
        rgb = [skin[0] * s, skin[1] * s, skin[2] * s];
      }
      const sx = (x - cx) / 170;
      const sy = (y - (cy + 190)) / 130;
      if (sx * sx + sy * sy < 1)
        rgb = [60 + sy * 20, 70 + sy * 20, 90 + sy * 20];
      const n = (rnd() - 0.5) * 6;
      for (let k = 0; k < 3; k++) px[i + k] = rgb[k]! + n;
    }
  }

  const text = new Float32Array(w * h);
  for (let y = 0.1 * h, row = 0; y < 0.68 * h; y += 62, row++) {
    const size = row === 0 ? 30 : 20;
    const hw = (row === 0 ? 4 : 2) / 2 + 0.7;
    let x = 0.34 * w;
    const end = x + (0.3 + rnd() * 0.3) * w;
    while (x < end) {
      const letters = 2 + Math.floor(rnd() * 7);
      for (let g = 0; g < letters; g++) {
        glyph(rnd, text, x, y, size * 0.7, size, hw);
        x += size * 0.9;
      }
      x += size * 0.7;
    }
  }
  const mrz = new Float32Array(w * h);
  for (let r = 0; r < 3; r++) {
    for (let g = 0; g < 30; g++)
      glyph(rnd, mrz, 0.05 * w + g * 26, 0.84 * h + r * 40, 17, 26, 1.3);
  }
  blend(text, [25, 25, 35], 0.9);
  blend(mrz, [25, 25, 35], 0.85);

  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = px[i * 3]!;
    data[i * 4 + 1] = px[i * 3 + 1]!;
    data[i * 4 + 2] = px[i * 3 + 2]!;
    data[i * 4 + 3] = 255;
  }
  return { w, h, data };
}

/** Dense diagonal pseudo-text, alpha-blended over every pixel like a visible watermark. */
export function addWatermark(r: Raster, seed: number, opacity = 0.3): Raster {
  const rnd = mulberry32(seed * 104729 + 7);
  const { w, h } = r;
  const cov = new Float32Array(w * h);
  const ang = (-28 * Math.PI) / 180;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const diag = Math.hypot(w, h);
  const put = (x: number, y: number): [number, number] => [
    w / 2 + x * ca - y * sa,
    h / 2 + x * sa + y * ca,
  ];
  for (let v = -diag / 2; v < diag / 2; v += 64) {
    let u = -diag / 2 + rnd() * 40;
    while (u < diag / 2) {
      const sc = 0.85 + rnd() * 0.3;
      const gw = 18 * sc;
      const gh = 26 * sc;
      const top = v + rnd() * 5;
      const strokes = 2 + Math.floor(rnd() * 3);
      let px = rnd() * gw;
      let py = rnd() * gh;
      for (let s = 0; s < strokes; s++) {
        const nx = rnd() * gw;
        const ny = rnd() * gh;
        const [ax, ay] = put(u + px, top + py);
        const [bx, by] = put(u + nx, top + ny);
        drawSegment(cov, ax, ay, bx, by, 1.6, w, h);
        px = nx;
        py = ny;
      }
      u += gw + 4;
      if (rnd() < 0.15) u += 14;
    }
  }
  const data = new Uint8ClampedArray(r.data);
  for (let i = 0; i < w * h; i++) {
    const a = cov[i]! * opacity;
    for (let k = 0; k < 3; k++)
      data[i * 4 + k] = r.data[i * 4 + k]! * (1 - a) + 30 * a;
  }
  return { w, h, data };
}

/** Front and back stacked with a white gap, as in the combined export. */
export function stackSides(front: Raster, back: Raster, gap = 24): Raster {
  const w = front.w;
  const h = front.h + gap + back.h;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  data.set(front.data, 0);
  data.set(back.data, (front.h + gap) * w * 4);
  return { w, h, data };
}
