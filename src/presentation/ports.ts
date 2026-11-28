import type { Detection } from '../domain/geometry/detect-card';
import type { DocKind } from '../domain/geometry/document';
import type { Raster } from '../domain/image/pixels';
import type { Box, Rect } from '../domain/masking/boxes';
import type { GlyphRun } from '../domain/watermark/layout';

export interface ImageLoader {
  load(file: File): Promise<Raster | { error: 'unreadable' }>;
}

export interface CardDetector {
  detect(raster: Raster, kind: DocKind): Promise<readonly Detection[]>;
}

export interface PreviewOptions {
  mode: 'bw' | 'color';
  boxes: readonly Box[];
  /** Outline the boxes that are switched off, so they can still be found. */
  showOff?: boolean;
  selected?: string | undefined;
  watermark?: { runs: readonly GlyphRun[]; opacity: number };
  /** The seal's QR as it will be exported, over everything else. */
  qr?: { image: Raster; rect: Rect };
}

export interface PreviewRenderer {
  draw(canvas: HTMLCanvasElement, card: Raster, o: PreviewOptions): void;
  /** The card in colour, scaled to fill the canvas. */
  thumb(canvas: HTMLCanvasElement, card: Raster): void;
}

export interface ExportDeps {
  encode(r: Raster): Promise<Uint8Array>;
  toFile(bytes: Uint8Array, name: string): File;
  canShare(files: readonly File[]): boolean;
  release(): void;
  share(files: readonly File[]): Promise<'shared' | 'saved' | 'cancelled'>;
}
