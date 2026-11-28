import { newCode } from '../domain/copy-code/code';
import { embedHiddenCode } from '../domain/hidden-mark/tile';
import { toGray, type Raster } from '../domain/image/pixels';
import { applyBoxes, type Box } from '../domain/masking/boxes';
import { fingerprint, gridFor } from '../domain/seal/fingerprint';
import {
  encodeSeal,
  sealFits,
  sealTextAllowed,
  sealTextBytesLeft,
  type SealPayload,
} from '../domain/seal/format';
import {
  layoutWatermark,
  validateFields,
  watermarkLine,
  type TextRasterizer,
  type WatermarkFields,
} from '../domain/watermark/layout';
import {
  BOX_FILL,
  qrOrigin,
  qrRect,
  QR_SIDE,
  sealFingerprintBytes,
  type QrOptions,
  pasteAt,
  regionsOf,
  partOf,
  cropRows,
  stackCards,
} from './export-layout';
import {
  CodeTakenError,
  type KeyStore,
  type QrCodec,
  type Registry,
} from './ports';

export interface ShareChoice {
  sides: 'front' | 'back' | 'both';
  combined: boolean;
}

export type ImagePart = 'front' | 'back' | 'both';

/** The sides that go out. */
export const sharedSides = (
  share: ShareChoice,
): readonly ('front' | 'back')[] =>
  share.sides === 'both' ? ['front', 'back'] : [share.sides];

/** What each returned image holds, in order. */
export const imageParts = (share: ShareChoice): readonly ImagePart[] =>
  share.sides !== 'both'
    ? [share.sides]
    : share.combined
      ? ['both']
      : ['front', 'back'];

export interface ProtectInput {
  /** A face the person did not give is absent: a passport has only its data page, a DNI may have one face. */
  front?: Raster;
  back?: Raster;
  boxes: { front: readonly Box[]; back: readonly Box[] };
  fields: WatermarkFields;
  mode: 'bw' | 'color';
  opacity: number;
  share: ShareChoice;
  qr: QrOptions;
  /** What is being protected; a passport is recorded as such. */
  kind?: 'dni' | 'passport';
  /** A code reserved earlier, so the screens can show it before protecting. */
  code?: number;
}

export interface ProtectDeps {
  keys: KeyStore;
  registry: Registry;
  qr: QrCodec;
  rand: (n: number) => Uint8Array;
  drawText: TextRasterizer;
}

export class ProtectError extends Error {
  constructor(readonly reason: 'fields' | 'seal-too-big' | 'code-taken') {
    super(reason);
    this.name = 'ProtectError';
  }
}

export interface ProtectResult {
  code: number;
  images: readonly Raster[];
  /** What each image holds, in the order of `images`. */
  parts: readonly ImagePart[];
  sealed: boolean;
}

/** False when the registry cannot store the copy; a taken code is still an error. */
async function register(
  code: number,
  purpose: string,
  recipient: string,
  date: Date,
  i: ProtectInput,
  deps: ProtectDeps,
): Promise<boolean> {
  try {
    await deps.registry.add({
      code,
      purpose,
      recipient,
      date: date.toISOString().slice(0, 10),
      sides: i.share.sides,
      ...(i.kind === 'passport' && { document: 'passport' as const }),
    });
    return true;
  } catch (e) {
    if (e instanceof CodeTakenError) throw new ProtectError('code-taken');
    return false;
  }
}

const keyAlg = (keys: KeyStore) => keys.alg().catch(() => undefined);

interface SealFields {
  alg: SealPayload['alg'];
  code: number;
  purpose: string;
  recipient: string;
  date: Date;
}

/** The images with their seals, or undefined when the keys cannot sign. */
async function stampSeals(
  marked: readonly Raster[],
  f: SealFields,
  i: ProtectInput,
  deps: ProtectDeps,
): Promise<Raster[] | undefined> {
  const images: Raster[] = [];
  for (const image of marked) {
    let out = image;
    const regions = regionsOf(image.w, image.h);
    for (const [index, region] of regions.entries()) {
      const crop = cropRows(image, region.y, region.h);
      const { gx, gy } = gridFor(crop.w, crop.h);
      const payload: SealPayload = {
        ...f,
        gx,
        gy,
        fp: fingerprint(crop, qrRect(crop.w, crop.h, i.qr.corner)),
        placement: {
          corner: i.qr.corner,
          part: partOf(index, regions.length),
        },
      };
      if (!sealFits(payload)) throw new ProtectError('seal-too-big');
      const signed = encodeSeal(payload);
      const sig = await deps.keys.sign(signed).catch(() => undefined);
      if (!sig) return undefined;
      const bytes = new Uint8Array(signed.length + sig.length);
      bytes.set(signed);
      bytes.set(sig, signed.length);
      const at = qrOrigin(region.h, i.qr.corner);
      out = pasteAt(out, deps.qr.draw(bytes, QR_SIDE), at.x, region.y + at.y);
    }
    images.push(out);
  }
  return images;
}

export async function protectCopy(
  i: ProtectInput,
  deps: ProtectDeps,
): Promise<ProtectResult> {
  if (!validateFields(i.fields).ok) throw new ProtectError('fields');
  const alg = (await deps.keys.available())
    ? await keyAlg(deps.keys)
    : undefined;
  const sealed = alg !== undefined;
  const purpose = i.fields.purpose.trim();
  const recipient = i.fields.recipient.trim();
  const d = i.fields.date;
  const [year, month, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const sealDate = new Date(Date.UTC(year, month, day));
  const shown = { ...i.fields, date: new Date(year, month, day) };
  const stampWith = i.qr.enabled ? alg : undefined;
  if (
    stampWith !== undefined &&
    (sealTextBytesLeft(purpose, recipient, sealFingerprintBytes(i.kind)) < 0 ||
      !sealTextAllowed(purpose) ||
      !sealTextAllowed(recipient))
  ) {
    throw new ProtectError('seal-too-big');
  }
  if (i.code !== undefined && (await deps.registry.find(i.code))) {
    throw new ProtectError('code-taken');
  }
  const code = i.code ?? newCode(deps.rand);
  const line = watermarkLine(shown, code);

  const prepare = (card: Raster, boxes: readonly Box[], seed: number) => {
    const base = i.mode === 'bw' ? toGray(card) : card;
    const masked = applyBoxes(base, boxes, BOX_FILL);
    const runs = layoutWatermark(masked.w, masked.h, line, seed);
    return deps.drawText(masked, runs, i.opacity);
  };
  const cards: Raster[] = [];
  for (const side of sharedSides(i.share)) {
    if (side === 'front') {
      if (!i.front) throw new Error('no front to protect');
      cards.push(prepare(i.front, i.boxes.front, code));
    } else {
      if (!i.back) throw new Error('no back to protect');
      cards.push(prepare(i.back, i.boxes.back, code + 1));
    }
  }
  const parts = imageParts(i.share);
  const canvases =
    parts[0] === 'both' ? [stackCards(...(cards as [Raster, Raster]))] : cards;
  const marked = canvases.map((c) => embedHiddenCode(c, code));

  const seals =
    stampWith !== undefined
      ? await stampSeals(
          marked,
          { alg: stampWith, code, purpose, recipient, date: sealDate },
          i,
          deps,
        )
      : undefined;
  if (seals && (await register(code, purpose, recipient, sealDate, i, deps))) {
    return { code, images: seals, parts, sealed: true };
  }
  if (sealed && !seals)
    await register(code, purpose, recipient, sealDate, i, deps);
  return { code, images: marked, parts, sealed: false };
}
