import type { ProtectDeps } from '../application/protect-copy';
import type { OcrEngine } from '../domain/ocr/match';
import type {
  CardDetector,
  ExportDeps,
  ImageLoader,
  PreviewRenderer,
} from './ports';

export interface AppDeps {
  protect: ProtectDeps;
  ocr: OcrEngine;
  export: ExportDeps;
  images: ImageLoader;
  detector: CardDetector;
  preview: PreviewRenderer;
}
