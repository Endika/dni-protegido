import { formatCode } from '../copy-code/code';
import { mulberry32 } from '../random/mulberry32';
import type { Raster } from '../image/pixels';

export interface WatermarkFields {
  readonly purpose: string;
  readonly recipient: string;
  readonly date: Date;
}

export interface GlyphRun {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly angleDeg: number;
  readonly scale: number;
  readonly opacityJitter: number;
}

export type TextRasterizer = (
  r: Raster,
  runs: readonly GlyphRun[],
  opacity: number,
) => Raster;

export const MIN_OPACITY = 0.22;
export const DEFAULT_OPACITY = 0.35;
export const CHAR_WIDTH = 11;
export const LINE_HEIGHT = 22;
export const FIELD_MAX = 40;

const BASE_ANGLE_DEG = -24;
const ANGLE_JITTER_DEG = 3;
const SCALE_JITTER = 0.08;
const OFFSET_JITTER = 0.3;
const OPACITY_JITTER = 0.15;
const ROW_PITCH = 2.2 * LINE_HEIGHT;
const ANGLE_STEP_DEG = 0.25;
const GAP_JITTER = 0.5;

type FieldName = 'purpose' | 'recipient';
export type FieldsValidation =
  { ok: true } | { ok: false; field: FieldName; reason: 'empty' | 'too-long' };

export function validateFields(f: WatermarkFields): FieldsValidation {
  for (const field of ['purpose', 'recipient'] as const) {
    const len = f[field].trim().length;
    if (len === 0) return { ok: false, field, reason: 'empty' };
    if (len > FIELD_MAX) return { ok: false, field, reason: 'too-long' };
  }
  return { ok: true };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatDate(d: Date): string {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function watermarkLine(f: WatermarkFields, code: number): string {
  return `Solo para ${f.purpose.trim()} · ${f.recipient.trim()} · ${formatDate(f.date)} · ${formatCode(code)}`;
}

export function runIntersects(
  run: GlyphRun,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  const a = (run.angleDeg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const width = run.text.length * CHAR_WIDTH * run.scale;
  const half = (LINE_HEIGHT * run.scale) / 2;
  const corners = [
    [0, -half],
    [width, -half],
    [width, half],
    [0, half],
  ].map(
    ([u, v]) => [run.x + u! * ux - v! * uy, run.y + u! * uy + v! * ux] as const,
  );
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  if (Math.max(...xs) < x0 || Math.min(...xs) > x1) return false;
  if (Math.max(...ys) < y0 || Math.min(...ys) > y1) return false;
  const project = (px: number, py: number, ax: number, ay: number) =>
    px * ax + py * ay;
  for (const [ax, ay] of [
    [ux, uy],
    [-uy, ux],
  ] as const) {
    const box = corners.map((c) => project(c[0], c[1], ax, ay));
    const rect = [
      project(x0, y0, ax, ay),
      project(x1, y0, ax, ay),
      project(x1, y1, ax, ay),
      project(x0, y1, ax, ay),
    ];
    if (
      Math.max(...box) < Math.min(...rect) ||
      Math.min(...box) > Math.max(...rect)
    ) {
      return false;
    }
  }
  return true;
}

export function layoutWatermark(
  w: number,
  h: number,
  line: string,
  seed: number,
): readonly GlyphRun[] {
  const rand = mulberry32(seed);
  const signed = () => rand() * 2 - 1;
  const base = (BASE_ANGLE_DEG * Math.PI) / 180;
  const nx = -Math.sin(base);
  const ny = Math.cos(base);
  const cx = w / 2;
  const cy = h / 2;
  const nominalWidth = line.length * CHAR_WIDTH;
  const reach = Math.hypot(w, h) / 2 + nominalWidth;
  const runs: GlyphRun[] = [];
  let angleDeg = BASE_ANGLE_DEG;
  // Stryker disable next-line EqualityOperator: a row at v = reach lies wholly outside the raster, so it yields no run
  for (let v = -reach; v <= reach; v += ROW_PITCH) {
    const vj = v + signed() * OFFSET_JITTER * LINE_HEIGHT;
    angleDeg = Math.min(
      BASE_ANGLE_DEG + ANGLE_JITTER_DEG,
      Math.max(
        BASE_ANGLE_DEG - ANGLE_JITTER_DEG,
        angleDeg + signed() * ANGLE_STEP_DEG,
      ),
    );
    const theta = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    const ox = cx + vj * nx;
    const oy = cy + vj * ny;
    let u = -reach - rand() * nominalWidth;
    // Stryker disable next-line EqualityOperator: a run starting at u = reach lies wholly outside the raster and is culled
    while (u < reach) {
      const scale = 1 + signed() * SCALE_JITTER;
      const run: GlyphRun = {
        text: line,
        x: ox + u * dx,
        y: oy + u * dy,
        angleDeg,
        scale,
        opacityJitter: signed() * OPACITY_JITTER,
      };
      if (runIntersects(run, 0, 0, w, h)) runs.push(run);
      u += nominalWidth * scale + LINE_HEIGHT * (1 + rand() * GAP_JITTER);
    }
  }
  return runs;
}
