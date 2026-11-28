import { detectCards, type Detection } from '../../domain/geometry/detect-card';
import type { DocKind } from '../../domain/geometry/document';
import type { Raster } from '../../domain/image/pixels';

export interface DetectRequest {
  readonly id: number;
  readonly raster: Raster;
  readonly kind: DocKind;
}

export interface DetectReply {
  readonly id: number;
  readonly found: readonly Detection[];
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DetectRequest>) => void) | null;
  postMessage(reply: DetectReply): void;
};

scope.onmessage = ({ data }) => {
  scope.postMessage({
    id: data.id,
    found: detectCards(data.raster, data.kind),
  });
};
