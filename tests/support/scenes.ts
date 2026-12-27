import {
  CARD_H,
  CARD_W,
  solveHomography,
} from '../../src/domain/geometry/homography';
import type { Point, Quad } from '../../src/domain/geometry/quad';
import type { Raster } from '../../src/domain/image/pixels';
import { mulberry32 } from '../../src/domain/random/mulberry32';
import { makeCard } from './synth';

type RGB = readonly [number, number, number];
type Paint = (x: number, y: number) => RGB;

export type BackgroundKind =
  'black' | 'wood' | 'darkwood' | 'fabric' | 'paper' | 'table' | 'cloth';
export type Tint = 'none' | 'pink' | 'blue';

export interface Placement {
  seed: number;
  tint: Tint;
  /** Share of the image the card covers, 0..1. */
  share: number;
  rotation: number;
  /** Camera yaw and pitch relative to the card plane, in degrees. */
  perspective: readonly [number, number];
  /** Card centre as a fraction of the image. */
  at: readonly [number, number];
  rim?: boolean;
  /** A card image to use instead of the generated one (CARD_W wide; any height). */
  face?: Raster;
  shadow?: number;
  /** Corner radius in texture pixels; the ID-1 one when left out. */
  radius?: number;
}

export interface SceneSpec {
  w: number;
  h: number;
  background: BackgroundKind;
  seed: number;
  cards: readonly Placement[];
  /** Focal length in image long sides (0.9 when left out; a phone's main camera is about 0.8). */
  focal?: number;
}

export interface Scene {
  raster: Raster;
  /** Where each card is, clockwise from its own top-left. */
  truth: readonly Quad[];
}

const TINTS: Record<Tint, RGB> = {
  none: [255, 255, 255],
  pink: [246, 222, 226],
  blue: [220, 232, 247],
};

const cache = new Map<string, Raster>();

function hash(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function painter(kind: BackgroundKind, seed: number): Paint {
  const jitter = (x: number, y: number, amp: number) =>
    (hash(x, y, seed) - 0.5) * amp;
  switch (kind) {
    case 'black':
      return (x, y) => {
        const v = 12 + jitter(x, y, 6);
        return [v, v, v + 2];
      };
    case 'wood':
      return (x, y) => {
        const warp = Math.sin(x * 0.004 + seed) * 30 + Math.sin(x * 0.019) * 6;
        const ring = 0.5 + 0.5 * Math.sin((y + warp) * 0.05);
        const k = 0.7 + 0.3 * ring + jitter(x, y, 0.16);
        return [150 * k, 98 * k, 60 * k];
      };
    case 'darkwood':
      return (x, y) => {
        const grain =
          0.5 + 0.5 * Math.sin((y + 25 * Math.sin(x / 90 + seed)) / 7);
        const n = jitter(x, y, 12);
        return [55 + 25 * grain + n, 32 + 15 * grain + n / 2, 18 + 8 * grain];
      };
    case 'fabric':
      return (x, y) => {
        const weave = Math.sin(x * 0.5) * Math.sin(y * 0.5) * 22;
        const plaid = (Math.floor(x / 90) + Math.floor(y / 90)) % 2 ? 18 : -18;
        const v = 120 + weave + plaid + jitter(x, y, 10);
        return [v + 20, v - 10, v - 20];
      };
    case 'paper':
      return (x, y) => {
        const v =
          249 + jitter(x, y, 3) - 4 * Math.hypot(x - 1200, y - 1600) * 0.0001;
        return [v, v, v - 1];
      };
    case 'table':
      return (x, y) => {
        const v = 150 + 25 * Math.sin(y * 0.002) + jitter(x, y, 10);
        return [v, v + 3, v + 8];
      };
    case 'cloth':
      return (x, y) => {
        const stripe = Math.sin((x + y) * 0.09) * 14;
        const v = 60 + stripe + jitter(x, y, 12);
        return [v * 0.6, v * 0.8, v + 40];
      };
  }
}

function paintBackground(
  w: number,
  h: number,
  kind: BackgroundKind,
  seed: number,
): Uint8ClampedArray {
  const paint = painter(kind, seed);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      const o = (y * w + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }
  return data;
}

function texture(p: Placement): Raster {
  if (p.face) return p.face;
  const key = `${p.seed}|${p.tint}|${p.rim}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = makeCard(p.seed);
  const tint = TINTS[p.tint];
  const keep = p.tint === 'none' ? 1 : 0.3;
  const data = new Uint8ClampedArray(base.data);
  const rim = p.rim ? 0.03 * CARD_W : 0;
  for (let y = 0; y < CARD_H; y++) {
    for (let x = 0; x < CARD_W; x++) {
      const o = (y * CARD_W + x) * 4;
      const onRim =
        x < rim || y < rim || x >= CARD_W - rim || y >= CARD_H - rim;
      for (let k = 0; k < 3; k++) {
        data[o + k] = onRim
          ? 252
          : base.data[o + k]! * keep + tint[k]! * (1 - keep);
      }
    }
  }
  const out = { w: CARD_W, h: CARD_H, data };
  cache.set(key, out);
  return out;
}

const rectOf = (w: number, h: number): Quad => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];

/** Pinhole camera: focal length in image long sides, principal point at the centre. */
const FOCAL = 0.9;

function placeQuad(spec: SceneSpec, p: Placement): Quad {
  const [yaw, pitch] = p.perspective.map((d) => (d * Math.PI) / 180) as [
    number,
    number,
  ];
  const roll = (p.rotation * Math.PI) / 180;
  const f = (spec.focal ?? FOCAL) * Math.max(spec.w, spec.h);
  const { w: tw, h: th } = texture(p);
  const turn = (c: readonly [number, number, number]) => {
    const [x1, y1] = [
      c[0] * Math.cos(roll) - c[1] * Math.sin(roll),
      c[0] * Math.sin(roll) + c[1] * Math.cos(roll),
    ];
    const [y2, z2] = [
      y1 * Math.cos(pitch) - c[2] * Math.sin(pitch),
      y1 * Math.sin(pitch) + c[2] * Math.cos(pitch),
    ];
    return [
      x1 * Math.cos(yaw) + z2 * Math.sin(yaw),
      y2,
      -x1 * Math.sin(yaw) + z2 * Math.cos(yaw),
    ] as const;
  };
  const shape = rectOf(tw, th).map((c) =>
    turn([c.x - tw / 2, c.y - th / 2, 0]),
  );
  const centre = [
    (p.at[0] * spec.w - spec.w / 2) / f,
    (p.at[1] * spec.h - spec.h / 2) / f,
  ] as const;
  const at = (depth: number) =>
    shape.map(([x, y, z]) => {
      const zz = depth + z;
      return {
        x: spec.w / 2 + (f * (x + centre[0] * depth)) / zz,
        y: spec.h / 2 + (f * (y + centre[1] * depth)) / zz,
      };
    }) as unknown as Quad;
  const wanted = p.share * spec.w * spec.h;
  let depth = f * Math.sqrt((tw * th) / wanted);
  const fits = (q: Quad) =>
    q.every(
      (c) =>
        c.x > 0.01 * spec.w &&
        c.x < 0.99 * spec.w &&
        c.y > 0.01 * spec.h &&
        c.y < 0.99 * spec.h,
    );
  while (!fits(at(depth))) depth *= 1.03;
  return at(depth);
}

function polygonArea(q: readonly Point[]): number {
  let s = 0;
  q.forEach((a, i) => {
    const b = q[(i + 1) % q.length]!;
    s += a.x * b.y - b.x * a.y;
  });
  return Math.abs(s) / 2;
}

function roundedDistance(
  u: number,
  v: number,
  radius: number,
  w: number,
  h: number,
): number {
  const qx = Math.abs(u - w / 2) - (w / 2 - radius);
  const qy = Math.abs(v - h / 2) - (h / 2 - radius);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - radius;
}

function sample(tex: Raster, u: number, v: number, out: number[]): void {
  const x = Math.min(tex.w - 1.001, Math.max(0, u));
  const y = Math.min(tex.h - 1.001, Math.max(0, v));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const { data, w } = tex;
  const top = (y0 * w + x0) * 4;
  const bottom = top + w * 4;
  for (let k = 0; k < 3; k++) {
    out[k] =
      (data[top + k]! * (1 - fx) + data[top + 4 + k]! * fx) * (1 - fy) +
      (data[bottom + k]! * (1 - fx) + data[bottom + 4 + k]! * fx) * fy;
  }
}

function drawCard(r: Raster, quad: Quad, p: Placement): void {
  const tex = texture(p);
  const toCard = solveHomography(quad, rectOf(tex.w, tex.h));
  const scale = Math.sqrt(polygonArea(quad) / (tex.w * tex.h));
  const radius = p.radius ?? 0.037 * CARD_W;
  const reach = 14 / scale;
  const xs = quad.map((q) => q.x);
  const ys = quad.map((q) => q.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - reach * scale));
  const x1 = Math.min(r.w - 1, Math.ceil(Math.max(...xs) + reach * scale));
  const y0 = Math.max(0, Math.floor(Math.min(...ys) - reach * scale));
  const y1 = Math.min(r.h - 1, Math.ceil(Math.max(...ys) + reach * scale));
  const shadow = p.shadow ?? 0.1;
  const rgb = [0, 0, 0];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = toCard[6]! * x + toCard[7]! * y + 1;
      const u = (toCard[0]! * x + toCard[1]! * y + toCard[2]!) / d;
      const v = (toCard[3]! * x + toCard[4]! * y + toCard[5]!) / d;
      const o = (y * r.w + x) * 4;
      const away =
        roundedDistance(u - 10 / scale, v - 16 / scale, radius, tex.w, tex.h) *
        scale;
      if (away > 0) {
        const dim = 1 - shadow * Math.exp(-away / 4);
        for (let k = 0; k < 3; k++) r.data[o + k] = r.data[o + k]! * dim;
      }
      const alpha = Math.min(
        1,
        Math.max(0, 0.5 - roundedDistance(u, v, radius, tex.w, tex.h) * scale),
      );
      if (alpha <= 0) continue;
      sample(tex, u, v, rgb);
      for (let k = 0; k < 3; k++)
        r.data[o + k] = r.data[o + k]! * (1 - alpha) + rgb[k]! * alpha;
    }
  }
}

export function renderScene(spec: SceneSpec): Scene {
  const data = paintBackground(spec.w, spec.h, spec.background, spec.seed);
  const raster: Raster = { w: spec.w, h: spec.h, data };
  const truth = spec.cards.map((p) => placeQuad(spec, p));
  spec.cards.forEach((p, i) => drawCard(raster, truth[i]!, p));
  return { raster, truth };
}

/** A flat rectangle (a book, a sheet, a screen) that is not an ID card. */
export function addRectangle(
  r: Raster,
  box: readonly [number, number, number, number],
  colour: RGB,
  edge = 0,
): void {
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const border =
        x - x0 < edge || y - y0 < edge || x1 - x <= edge || y1 - y <= edge;
      const o = (y * r.w + x) * 4;
      for (let k = 0; k < 3; k++)
        r.data[o + k] = border ? colour[k]! * 0.8 : colour[k]!;
    }
  }
}

/** Rows of dark dashes standing in for printed text. */
export function addTextBlock(
  r: Raster,
  box: readonly [number, number, number, number],
  seed: number,
): void {
  const rnd = mulberry32(seed);
  const [x0, y0, x1, y1] = box;
  for (let y = y0; y < y1; y += 46) {
    for (let x = x0; x < x1 - 30; ) {
      const len = 20 + Math.floor(rnd() * 90);
      for (let yy = y; yy < y + 14; yy++)
        for (let xx = x; xx < Math.min(x1, x + len); xx++) {
          const o = (yy * r.w + xx) * 4;
          r.data[o] = r.data[o + 1] = r.data[o + 2] = 40;
        }
      x += len + 22;
    }
  }
}

export function plainBackground(
  w: number,
  h: number,
  kind: BackgroundKind,
  seed: number,
): Raster {
  return { w, h, data: paintBackground(w, h, kind, seed) };
}

/** A card photo cropped to the card (plus an optional margin of paper): its corners are the image corners when the margin is zero. */
export function croppedCard(
  seed: number,
  w: number,
  margin: number,
  tint: Tint,
): Scene {
  const h = Math.round(w / 1.585);
  const mw = Math.round(w * margin);
  const mh = Math.round(h * margin);
  const raster = plainBackground(w + 2 * mw, h + 2 * mh, 'paper', seed);
  const quad: Quad = [
    { x: mw, y: mh },
    { x: mw + w, y: mh },
    { x: mw + w, y: mh + h },
    { x: mw, y: mh + h },
  ];
  drawCard(raster, quad, {
    seed,
    tint,
    share: 1,
    rotation: 0,
    perspective: [0, 0],
    at: [0.5, 0.5],
    shadow: 0,
  });
  return { raster, truth: [quad] };
}

/** A card whose header is a saturated band: the line under it is a strong edge inside the card. */
export function headeredFace(seed: number): Raster {
  const base = makeCard(seed);
  const data = new Uint8ClampedArray(base.data);
  const band = Math.round(0.17 * CARD_H);
  for (let y = 0; y < band; y++) {
    for (let x = 0; x < CARD_W; x++) {
      const o = (y * CARD_W + x) * 4;
      data[o] = 70;
      data[o + 1] = 110;
      data[o + 2] = 190;
    }
  }
  return { w: CARD_W, h: CARD_H, data };
}
