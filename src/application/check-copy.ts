import { readHiddenCode } from '../domain/hidden-mark/tile';
import type { Raster } from '../domain/image/pixels';
import { compareFingerprint, gridFor } from '../domain/seal/fingerprint';
import { decodeSeal } from '../domain/seal/format';
import { decideVerdict, type Verdict } from '../domain/seal/verdict';
import { cropRows, partOf, qrRect, regionsOf } from './export-layout';
import type { SealPart } from '../domain/seal/placement';
import type { Rect } from '../domain/masking/boxes';
import type {
  KeyStore,
  PixelBox,
  QrCodec,
  Registry,
  RegistryEntry,
} from './ports';

type Seal = NonNullable<ReturnType<typeof decodeSeal>>;

export interface CheckDeps {
  keys: KeyStore;
  registry: Registry;
  qr: QrCodec;
}

export interface CheckResult {
  verdict: Verdict;
  code: number | null;
  entry: RegistryEntry | null;
}

const SEVERITY: Record<Verdict, number> = {
  'no-seal': 0,
  'intact-yours': 1,
  'yours-altered': 2,
  'invalid-signature': 3,
};

/** The code was found where the signed placement says it was stamped. */
export function sitsIn(box: PixelBox, square: Rect, region: Raster): boolean {
  const cx = (box.x0 + box.x1) / 2 / region.w;
  const cy = (box.y0 + box.y1) / 2 / region.h;
  return (
    cx >= square.x &&
    cx <= square.x + square.w &&
    cy >= square.y &&
    cy <= square.y + square.h
  );
}

/** Cells that no longer match the fingerprint, or infinitely many when the seal does not describe this region. */
function countMismatches(
  region: Raster,
  part: SealPart,
  box: PixelBox,
  seal: Seal,
): number {
  const { payload, size } = seal;
  const grid = gridFor(region.w, region.h);
  if (
    payload.gx !== grid.gx ||
    payload.gy !== grid.gy ||
    size !== 'normal' ||
    payload.placement.part !== part
  ) {
    return Infinity;
  }
  const square = qrRect(region.w, region.h, payload.placement.corner);
  if (!sitsIn(box, square, region)) return Infinity;
  try {
    return compareFingerprint(payload.fp, region, square).mismatches;
  } catch {
    return Infinity;
  }
}

async function checkRegion(
  region: Raster,
  part: SealPart,
  deps: CheckDeps,
): Promise<{ verdict: Verdict; code: number } | null> {
  const read = deps.qr.read(region);
  const seal = read && decodeSeal(read.bytes);
  if (!read || !seal) return null;
  return {
    verdict: decideVerdict({
      sigValid: await deps.keys.verify(seal.signed, seal.sig),
      mismatches: countMismatches(region, part, read.box, seal),
    }),
    code: seal.payload.code,
  };
}

export async function checkCopy(
  r: Raster,
  deps: CheckDeps,
): Promise<CheckResult> {
  const found: { verdict: Verdict; code: number }[] = [];
  const regions = regionsOf(r.w, r.h);
  for (const [i, { y, h }] of regions.entries()) {
    const res = await checkRegion(
      cropRows(r, y, h),
      partOf(i, regions.length),
      deps,
    );
    if (res) found.push(res);
  }
  if (found.length > 0) {
    const partial =
      found.length < regions.length ||
      found.some((f) => f.code !== found[0]!.code);
    const worst = found.reduce((a, b) =>
      SEVERITY[b.verdict] > SEVERITY[a.verdict] ? b : a,
    );
    const verdict: Verdict =
      partial && worst.verdict === 'intact-yours'
        ? 'yours-altered'
        : worst.verdict;
    return {
      verdict,
      code: worst.code,
      entry:
        verdict === 'invalid-signature'
          ? null
          : await deps.registry.find(worst.code),
    };
  }
  const hidden = readHiddenCode(r);
  return {
    verdict: 'no-seal',
    code: hidden?.code ?? null,
    entry: hidden ? await deps.registry.find(hidden.code) : null,
  };
}
