import type { Box, Rect, ZoneId } from './boxes';

export type Side = 'front' | 'back';
export type Model = 'dni4' | 'dni3' | 'dnie2' | 'passport';

/** Box id; the zone is the part before the first dash (`idesp-window` is an `idesp` box). */
type Zone = readonly [string, Rect];

const r = (x: number, y: number, w: number, h: number): Rect => ({
  x,
  y,
  w,
  h,
});

// DNI 4.0 (2021) front: https://www.consilium.europa.eu/prado/en/ESP-BO-06001/image-350756.html
const DNI4_FRONT: readonly Zone[] = [
  ['photo', r(0.027, 0.281, 0.348, 0.672)],
  ['signature', r(0.43, 0.776, 0.3, 0.128)],
  ['issueDate', r(0.387, 0.615, 0.18, 0.05)],
  ['expiryDate', r(0.58, 0.615, 0.177, 0.05)],
  ['birthDate', r(0.772, 0.528, 0.185, 0.043)],
  ['can', r(0.775, 0.815, 0.185, 0.085)],
  ['idesp', r(0.387, 0.708, 0.163, 0.044)],
  ['idesp-window', r(0.757, 0.164, 0.11, 0.099)],
  ['issueDate-ghost', r(0.81, 0.655, 0.145, 0.07)],
];

// DNI 4.0 (2021) back: https://www.consilium.europa.eu/prado/en/ESP-BO-06001/image-350784.html
const DNI4_BACK: readonly Zone[] = [
  ['address', r(0.28, 0.065, 0.69, 0.165)],
  ['idesp-window', r(0.115, 0.145, 0.13, 0.11)],
  ['parents', r(0.28, 0.497, 0.69, 0.08)],
  ['mrz', r(0.05, 0.667, 0.89, 0.23)],
  ['birthplace', r(0.275, 0.33, 0.69, 0.12)],
];

// DNI 3.0 (2015) front; the issue date shows only as a ghost number: https://www.consilium.europa.eu/prado/en/ESP-BO-05001/image-226226.html
const DNI3_FRONT: readonly Zone[] = [
  ['photo', r(0.017, 0.171, 0.367, 0.703)],
  ['signature', r(0.443, 0.793, 0.293, 0.157)],
  ['issueDate', r(0.79, 0.615, 0.125, 0.07)],
  ['expiryDate', r(0.573, 0.706, 0.187, 0.063)],
  ['birthDate', r(0.393, 0.616, 0.19, 0.052)],
  ['can', r(0.785, 0.83, 0.19, 0.085)],
  ['idesp', r(0.393, 0.68, 0.163, 0.084)],
  ['idesp-window', r(0.76, 0.163, 0.12, 0.094)],
];

// DNI 3.0 (2015) back: https://www.consilium.europa.eu/prado/en/ESP-BO-05001/image-226227.html
const DNI3_BACK: readonly Zone[] = [
  ['address', r(0.03, 0.05, 0.94, 0.205)],
  ['parents', r(0.28, 0.504, 0.69, 0.083)],
  ['mrz', r(0.052, 0.681, 0.887, 0.224)],
  ['birthplace', r(0.275, 0.33, 0.69, 0.12)],
];

// DNIe 2.0 (2006-2015) front; the IDESP number sits in a bubble over the chip area too: https://www.consilium.europa.eu/prado/es/ESP-BO-03001/index.html
const DNIE2_FRONT: readonly Zone[] = [
  ['photo', r(0.7, 0.435, 0.26, 0.525)],
  ['signature', r(0.335, 0.695, 0.305, 0.27)],
  ['expiryDate', r(0.28, 0.61, 0.225, 0.075)],
  ['birthDate', r(0.28, 0.476, 0.235, 0.046)],
  ['idesp', r(0.28, 0.525, 0.215, 0.077)],
  ['idesp-window', r(0.095, 0.69, 0.17, 0.105)],
];

// DNIe 2.0 (2006-2015) back, same record: domicilio, lugar de domicilio and provincia under one box;
// the values start at the left edge, so a photo cropped inside the card still has them under the boxes
const DNIE2_BACK: readonly Zone[] = [
  ['address', r(0.01, 0.292, 0.96, 0.2)],
  ['address-province', r(0.01, 0.495, 0.63, 0.08)],
  ['parents', r(0.01, 0.205, 0.96, 0.085)],
  ['mrz', r(0.055, 0.67, 0.915, 0.25)],
  ['birthplace', r(0.01, 0.04, 0.96, 0.16)],
];

// Spanish passport data page (ICAO TD3, 125 x 88 mm), measured on the PRADO specimen ESP-AO-05001 (image 225923):
// https://www.consilium.europa.eu/prado/en/ESP-AO-05001/image-225923.html
// Each box spans the whole printed value with a margin of about 3 % of the page on every side (a corner that is a few percent off must not leave print out), so the template alone covers the zone when no reading widens it.
// The boxes overlap one another for that reason; only the birth date (off) and the passport number keep clear of them.
// The place of birth runs on to the right when the name is long; the 6-digit number sits under the authority code.
// The passport number (top right) has no box: it stays visible.
const PASSPORT_FRONT: readonly Zone[] = [
  ['photo', r(0.022, 0.225, 0.274, 0.475)],
  ['signature', r(0.28, 0.56, 0.45, 0.19)],
  ['issueDate', r(0.27, 0.49, 0.25, 0.115)],
  ['expiryDate', r(0.77, 0.49, 0.23, 0.115)],
  ['birthDate', r(0.803, 0.335, 0.188, 0.044)],
  ['personalNumber', r(0.75, 0.385, 0.25, 0.09)],
  ['authority', r(0.715, 0.553, 0.285, 0.115)],
  ['authority-number', r(0.82, 0.613, 0.18, 0.114)],
  ['birthplace', r(0.285, 0.435, 0.665, 0.105)],
  ['mrz', r(0.02, 0.765, 0.98, 0.2)],
];

const TEMPLATES: Record<Model, Record<Side, readonly Zone[]>> = {
  dni4: { front: DNI4_FRONT, back: DNI4_BACK },
  dni3: { front: DNI3_FRONT, back: DNI3_BACK },
  dnie2: { front: DNIE2_FRONT, back: DNIE2_BACK },
  passport: { front: PASSPORT_FRONT, back: [] },
};

/** Zones the person opts into: the photo and the birth date stay visible until they tap them. */
const OFF_BY_DEFAULT: ReadonlySet<ZoneId> = new Set(['photo', 'birthDate']);

export const templateFor = (model: Model, side: Side): readonly Box[] =>
  TEMPLATES[model][side].map(([id, rect]) => {
    const zone = id.split('-')[0] as ZoneId;
    return { id, zone, rect: { ...rect }, on: !OFF_BY_DEFAULT.has(zone) };
  });
