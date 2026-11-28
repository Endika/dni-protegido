import { createWebCryptoKeyStore } from './infrastructure/crypto/webcrypto-keystore';
import { rasterizeText } from './infrastructure/canvas/text-rasterizer';
import {
  canShareFiles,
  encodeJpeg,
  releaseDownloads,
  shareFiles,
  toFile,
} from './infrastructure/canvas/share';
import { createImageLoader } from './infrastructure/canvas/load-image';
import { createPreviewRenderer } from './infrastructure/canvas/preview';
import { createCardDetector } from './infrastructure/workers/detect-off-thread';
import { TesseractEngine } from './infrastructure/ocr/tesseract-engine';
import { createQrCodec } from './infrastructure/qr/qr-codec';
import { createIdbRegistry } from './infrastructure/storage/idb-registry';
import type { AppDeps } from './presentation/deps';
import { mountShell } from './presentation/shell';

const deps: AppDeps = {
  protect: {
    keys: createWebCryptoKeyStore(),
    registry: createIdbRegistry(),
    qr: createQrCodec(),
    rand: (n) => crypto.getRandomValues(new Uint8Array(n)),
    drawText: rasterizeText,
  },
  ocr: new TesseractEngine(),
  images: createImageLoader(),
  detector: createCardDetector(),
  preview: createPreviewRenderer(),
  export: {
    encode: encodeJpeg,
    toFile,
    canShare: canShareFiles,
    share: shareFiles,
    release: releaseDownloads,
  },
};

const app = document.getElementById('app');
if (app) mountShell(app, deps);
