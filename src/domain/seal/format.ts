/*
 * Seal byte layout (versions 1 and 2). All integers big-endian.
 *
 *   off  size  field
 *     0     1  version: 1 = the QR sits bottom-right, normal size; 2 = the placement is in byte 1
 *     1     1  algorithm: 0 = Ed25519, 1 = P-256 (raw r||s signature);
 *                 version 2 adds bits 2-3 = corner (0 tl, 1 tr, 2 bl, 3 br) and bits 4-5 = region
 *                 (0 single card, 1 top of a combined copy, 2 bottom); bit 1 (small size) is
 *                 always written 0, and a seal that sets it fails the check
 *     2     4  copy code, uint32 (30 bits used)
 *     6     2  date, whole days since 1970-01-01 UTC, uint16
 *     8     1  fingerprint grid columns (gx)
 *     9     1  fingerprint grid rows (gy)
 *    10     1  purpose length N in bytes
 *    11     N  purpose, UTF-8
 *  11+N     1  recipient length M in bytes
 *  12+N     M  recipient, UTF-8
 *  12+N+M   F  fingerprint, the rest of the signed bytes
 *
 * The signature (64 bytes) is appended after these bytes and covers all of them.
 */
import type { PayloadAlg } from './alg';
import {
  DEFAULT_PLACEMENT,
  isDefaultPlacement,
  type SealCorner,
  type SealPart,
  type SealPlacement,
} from './placement';

export const SIGNATURE_BYTES = 64;
/** QR version 13, error correction M, byte mode (ISO/IEC 18004 capacity table). */
export const QR_V13_M_BYTES = 331;

export interface SealPayload {
  /** Where the QR was stamped; bound by the signature. */
  readonly placement: SealPlacement;
  readonly alg: PayloadAlg;
  readonly code: number;
  readonly purpose: string;
  readonly recipient: string;
  readonly date: Date;
  readonly gx: number;
  readonly gy: number;
  readonly fp: Uint8Array;
}

const ALG_BYTES: readonly PayloadAlg[] = ['Ed25519', 'P-256'];
const CORNER_BYTES: readonly SealCorner[] = ['tl', 'tr', 'bl', 'br'];
const PART_BYTES: readonly SealPart[] = ['single', 'top', 'bottom'];
const DAY_MS = 86_400_000;
const HEADER_BYTES = 10;
const MAX_FIELD_BYTES = 255;
const EMOJI =
  /(?![©®™])\p{Extended_Pictographic}|\p{Regional_Indicator}|[\uFE0F\u20E3\u200D\u{1F3FB}-\u{1F3FF}]/u;
const MAX_CODE = 2 ** 30 - 1;
const MAX_DAYS = 0xffff;
const LENGTH_BYTES = 2;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** UTF-8 bytes purpose and recipient may use together, given the fingerprint size. */
export const sealTextBudget = (fingerprintBytes: number): number =>
  QR_V13_M_BYTES -
  SIGNATURE_BYTES -
  HEADER_BYTES -
  LENGTH_BYTES -
  fingerprintBytes;

export function sealTextBytesLeft(
  purpose: string,
  recipient: string,
  fingerprintBytes: number,
): number {
  return (
    sealTextBudget(fingerprintBytes) -
    encoder.encode(purpose).length -
    encoder.encode(recipient).length
  );
}

function field(text: string): Uint8Array {
  const bytes = encoder.encode(text);
  if (bytes.length > MAX_FIELD_BYTES)
    throw new RangeError('seal field too long');
  return bytes;
}

export function encodeSeal(p: SealPayload): Uint8Array {
  const purpose = field(p.purpose);
  const recipient = field(p.recipient);
  const days = Math.floor(p.date.getTime() / DAY_MS);
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) {
    throw new RangeError('seal date out of range');
  }
  if (!Number.isInteger(p.code) || p.code < 0 || p.code > MAX_CODE) {
    throw new RangeError('seal code out of range');
  }
  const out = new Uint8Array(
    HEADER_BYTES +
      LENGTH_BYTES +
      purpose.length +
      recipient.length +
      p.fp.length,
  );
  const view = new DataView(out.buffer);
  const alg = ALG_BYTES.indexOf(p.alg);
  const plain = isDefaultPlacement(p.placement);
  out[0] = plain ? 1 : 2;
  out[1] = plain
    ? alg
    : alg |
      (CORNER_BYTES.indexOf(p.placement.corner) << 2) |
      (PART_BYTES.indexOf(p.placement.part) << 4);
  view.setUint32(2, p.code);
  view.setUint16(6, days);
  out[8] = p.gx;
  out[9] = p.gy;
  out[10] = purpose.length;
  out.set(purpose, 11);
  out[11 + purpose.length] = recipient.length;
  out.set(recipient, 12 + purpose.length);
  out.set(p.fp, 12 + purpose.length + recipient.length);
  return out;
}

export function decodeSeal(b: Uint8Array): {
  payload: SealPayload;
  signed: Uint8Array;
  sig: Uint8Array;
  /** The encoder always writes normal; a seal that says otherwise is not ours. */
  size: 'normal' | 'small';
} | null {
  if (b.length < HEADER_BYTES + 2 + SIGNATURE_BYTES) return null;
  const signed = b.subarray(0, b.length - SIGNATURE_BYTES);
  const version = signed[0];
  if (version !== 1 && version !== 2) return null;
  const byte = signed[1]!;
  const alg = ALG_BYTES[version === 1 ? byte : byte & 1];
  if (alg === undefined || byte >> 6 !== 0 || ((byte >> 4) & 3) === 3)
    return null;
  const placement: SealPlacement =
    version === 1
      ? DEFAULT_PLACEMENT
      : {
          corner: CORNER_BYTES[(byte >> 2) & 3]!,
          part: PART_BYTES[(byte >> 4) & 3]!,
        };
  if (version === 2 && isDefaultPlacement(placement)) return null;
  const view = new DataView(signed.buffer, signed.byteOffset, signed.length);

  let o = 10;
  const readText = (): string => {
    const n = signed[o]!;
    if (o + 1 + n > signed.length) throw new RangeError();
    const text = decoder.decode(signed.subarray(o + 1, o + 1 + n));
    o += 1 + n;
    return text;
  };
  let purpose: string;
  let recipient: string;
  try {
    purpose = readText();
    if (o >= signed.length) return null;
    recipient = readText();
  } catch {
    return null;
  }

  return {
    payload: {
      placement,
      alg,
      code: view.getUint32(2),
      purpose,
      recipient,
      date: new Date(view.getUint16(6) * DAY_MS),
      gx: signed[8]!,
      gy: signed[9]!,
      fp: signed.slice(o),
    },
    signed: signed.slice(),
    sig: b.slice(b.length - SIGNATURE_BYTES),
    size: byte & 2 ? 'small' : 'normal',
  };
}

export const sealTextAllowed = (text: string): boolean => !EMOJI.test(text);

export function sealFits(p: SealPayload): boolean {
  if (!sealTextAllowed(p.purpose) || !sealTextAllowed(p.recipient)) {
    return false;
  }
  try {
    return encodeSeal(p).length + SIGNATURE_BYTES <= QR_V13_M_BYTES;
  } catch {
    return false;
  }
}
