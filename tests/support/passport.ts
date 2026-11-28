import sharp from 'sharp';
import type { Raster } from '../../src/domain/image/pixels';
import { PASSPORT_H, CARD_W } from '../../src/domain/geometry/homography';

/**
 * Card-relative windows [x0, y0, x1, y1] of the printed fields: the ink extents
 * measured on the PRADO specimen of the current Spanish passport (ESP-AO-05001, 600 x 419 px).
 */
const at = (x0: number, y0: number, x1: number, y1: number) =>
  [x0 / 600, y0 / 419, x1 / 600, y1 / 419] as const;

/** Ink extents measured on the specimen, not the boxes: every one is printed at its real width. */
export const PASSPORT_COVER = {
  signature: at(225, 255, 395, 291),
  issueDate: at(183, 223, 289, 237),
  expiryDate: at(486, 223, 592, 237),
  mrz: at(33, 336, 573, 384),
  personalNumber: at(475, 170, 592, 184),
  authority: at(452, 249.8, 589, 261.5),
  'authority-number': at(517, 274, 586, 287),
  birthplace: at(183, 197, 337, 208.5),
} as const;

export const PASSPORT_KEEP = {
  passportNumber: at(440, 50, 590, 76),
  birthDate: at(486, 143, 590, 156),
} as const;

/** The same zones once the birth date is covered. */
export const PASSPORT_ZONES_BIRTH_COVERED = {
  cover: { ...PASSPORT_COVER, birthDate: PASSPORT_KEEP.birthDate },
  keep: { passportNumber: PASSPORT_KEEP.passportNumber },
} as const;

export const PASSPORT_ZONES = {
  cover: PASSPORT_COVER,
  keep: PASSPORT_KEEP,
} as const;

const MRZ_1 = 'P<ESPESPANOLA<ESPANOLA<<CARMEN<<<<<<<<<<<<<<<';
const MRZ_2 = 'ZAB0002549ESP8001014F2501017A9999999900<<<44';

const svg =
  () => `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${PASSPORT_H}" viewBox="0 0 600 419" preserveAspectRatio="none">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#d4d3ea"/><stop offset="1" stop-color="#f0d8d2"/></linearGradient></defs>
<rect width="600" height="419" fill="url(#g)"/>
${Array.from({ length: 9 }, (_, i) => `<path d="M0 ${60 + i * 36} C 150 ${20 + i * 36}, 300 ${100 + i * 36}, 600 ${50 + i * 36}" stroke="#9a96c8" stroke-opacity="0.25" fill="none" stroke-width="1.2"/>`).join('')}
<g font-family="DejaVu Sans, sans-serif" fill="#2b2f4a">
<text x="28" y="38" font-size="27" font-weight="bold" fill="#3d5f8c">ESPAÑA</text>
<text x="278" y="38" font-size="12" font-weight="bold">PASAPORTE  PASSPORT</text>
<text x="356" y="49" font-size="6" font-weight="bold">PASAPORTE Nº / PASSPORT No</text>
<text x="190" y="62" font-size="6">Tipo / Type</text>
<text x="190" y="72" font-size="10">P</text>
<text x="270" y="72" font-size="10">ESP</text>
<text x="190" y="84" font-size="6">(1) Apellidos / Surname</text>
<text x="190" y="98" font-size="11">ESPAÑOLA</text>
<text x="190" y="112" font-size="11">ESPAÑOLA</text>
<text x="190" y="124" font-size="6">(2) Nombre / Given names</text>
<text x="190" y="136" font-size="11">CARMEN</text>
<text x="190" y="148" font-size="6">(3) Nacionalidad / Nationality</text>
<text x="190" y="160" font-size="11">ESPAÑOLA</text>
<text x="486" y="156" font-size="11">01 01 1980</text>
<text x="190" y="168" font-size="6">(5) Sexo / Sex</text>
<text x="190" y="179" font-size="11">F</text>
<text x="190" y="192" font-size="6">(6) Lugar de nacimiento / Place of birth</text>
<text x="184" y="208" font-size="16.6">MADRID (MADRID)</text>
<text x="472" y="165" font-size="6">(11) Id.No.</text>
<text x="475" y="183" font-size="16" letter-spacing="0.3">A9999999900</text>
<text x="183" y="216" font-size="6">(7) Fecha de expedición / Date of issue</text>
<text x="183" y="236" font-size="16" letter-spacing="1.5">01 01 2015</text>
<text x="485" y="216" font-size="6">(8) Fecha de caducidad / Date of exp.</text>
<text x="486" y="236" font-size="16" letter-spacing="1.6">01 01 2025</text>
<text x="452" y="244" font-size="6">(9) Autoridad / Authority</text>
<text x="452" y="261" font-size="15" letter-spacing="1">DGP-28391A6PK</text>
<text x="517" y="287" font-size="17" textLength="69" lengthAdjust="spacingAndGlyphs">123456</text>
</g>
<text x="440" y="73" font-family="DejaVu Sans Mono, monospace" font-size="21" fill="#1d6b3a" textLength="148" lengthAdjust="spacingAndGlyphs">ZAB000254</text>
<clipPath id="p"><rect x="13" y="95" width="167" height="197"/></clipPath>
<g clip-path="url(#p)"><rect x="13" y="95" width="167" height="197" fill="#b9a99a"/>
<ellipse cx="96" cy="170" rx="42" ry="56" fill="#d8b49c"/>
<ellipse cx="96" cy="290" rx="78" ry="62" fill="#3a3f55"/></g>
<path d="M226 288 C 240 256, 256 256, 263 280 S 286 290, 301 262 S 331 258, 346 278 S 376 291, 394 266" stroke="#1b1f3a" stroke-width="2.4" fill="none"/>
<g font-family="DejaVu Sans Mono, monospace" font-size="20" fill="#14172b">
<text x="32" y="354" textLength="541" lengthAdjust="spacing">${MRZ_1.replace(/</g, '&lt;')}</text>
<text x="32" y="384" textLength="541" lengthAdjust="spacing">${MRZ_2.replace(/</g, '&lt;')}</text>
</g>
</svg>`;

/** A synthetic Spanish passport data page at working size, laid out like the measured specimen. */
export async function makePassportPage(): Promise<Raster> {
  const { data, info } = await sharp(Buffer.from(svg()))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data: new Uint8ClampedArray(data) };
}
