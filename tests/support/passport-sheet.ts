import sharp, { type OverlayOptions } from 'sharp';
import type { Quad } from '../../src/domain/geometry/quad';
import type { Raster } from '../../src/domain/image/pixels';
import { mulberry32 } from '../../src/domain/random/mulberry32';
import { makePassportPage } from './passport';
import { plainBackground } from './scenes';

const SHEET_W = 2480;
const SHEET_H = 3508;
/** 88 mm of a page at 300 dpi. */
const PAGE_W = 1039;
const PAGE_H = 1476;
const CREASE = 22;
const STACK = 11;
/** The share of the print washed out towards white by default, so the page edge hardly stands out from the scanner bed. */
const WASH = 0.35;

/** 5 x 7 dot matrix of the characters a perforated passport number uses here. */
const DOTS: Record<string, readonly string[]> = {
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
};

function perforation(text: string, x: number, y: number, pitch: number) {
  const dots: string[] = [];
  [...text].forEach((ch, i) =>
    DOTS[ch]!.forEach((row, r) =>
      [...row].forEach((on, c) => {
        if (on === '1')
          dots.push(
            `<circle cx="${x + (i * 6 + c) * pitch}" cy="${y + r * pitch}" r="${pitch * 0.3}" fill="#c9c6d0"/>`,
          );
      }),
    ),
  );
  return dots.join('');
}

/** Page 12 («Página reservada a las autoridades»), upright on a portrait page 1205 x 1712. */
function facingSvg(): string {
  const rnd = mulberry32(12);
  const lines = Array.from({ length: 11 }, (_, i) => {
    const y = 980 + i * 54;
    return `<line x1="90" y1="${y}" x2="1115" y2="${y}" stroke="#bdb8cf" stroke-width="2"/>`;
  }).join('');
  const speckle = Array.from({ length: 140 }, () => {
    const [x, y] = [rnd() * 1205, rnd() * 1712];
    return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(1 + rnd() * 2).toFixed(1)}" fill="#cfc9dc" fill-opacity="0.5"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1205" height="1712" viewBox="0 0 1205 1712">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ebe6f1"/><stop offset="1" stop-color="#f3e6e4"/></linearGradient></defs>
<rect width="1205" height="1712" fill="url(#g)"/>${speckle}
<g font-family="DejaVu Sans, sans-serif" fill="#3b3d57">
<text x="90" y="130" font-size="40" font-weight="bold">PÁGINA RESERVADA A LAS AUTORIDADES</text>
<text x="90" y="182" font-size="30">Page reserved for authorities</text>
<text x="90" y="226" font-size="24">Page réservée aux autorités</text>
</g>
<g opacity="0.55"><ellipse cx="400" cy="560" rx="170" ry="225" fill="#b8b2c6"/><ellipse cx="400" cy="900" rx="300" ry="190" fill="#b8b2c6"/></g>
<text x="215" y="660" font-family="DejaVu Sans Mono, monospace" font-size="38" fill="#2d2f48">01 01 2015</text>
<text x="700" y="470" font-family="DejaVu Sans Mono, monospace" font-size="52" fill="#1d6b3a">ZAB000254K</text>
<text x="700" y="515" font-family="DejaVu Sans, sans-serif" font-size="22" fill="#3b3d57">No / No.</text>
<g>${perforation('ZAB000254', 640, 600, 9)}</g>
${lines}
<g font-family="DejaVu Sans, sans-serif" font-size="26" fill="#3b3d57"><text x="90" y="1620">Observaciones / Remarks / Observations</text></g>
</svg>`;
}

/** The facing page and the data page side by side as a book lies open, page edges stacked on the outer borders. */
async function spreadImage(
  dataLeft: boolean,
  wash: number,
  glare: number,
  blur: number,
): Promise<{ png: Buffer; w: number; h: number; data: Quad; facing: Quad }> {
  const page = await makePassportPage();
  const [gx0, gx1] = [
    Math.round(0.42 * page.w),
    Math.round((0.42 + glare) * page.w),
  ];
  for (let y = Math.round(0.76 * page.h); y < Math.round(0.95 * page.h); y++)
    for (let x = gx0; x < gx1; x++)
      for (let k = 0; k < 3; k++) page.data[(y * page.w + x) * 4 + k] = 250;
  const lens = sharp(Buffer.from(page.data), {
    raw: { width: page.w, height: page.h, channels: 4 },
  });
  const turned = await (blur > 0 ? lens.blur(blur) : lens)
    .rotate(-90)
    .resize(PAGE_W, PAGE_H, { fit: 'fill' })
    .png()
    .toBuffer();
  const facing = await sharp(Buffer.from(facingSvg()))
    .resize(PAGE_W, PAGE_H, { fit: 'fill' })
    .png()
    .toBuffer();
  const w = 2 * PAGE_W + 2 * STACK;
  const shade = (x0: number, w0: number, flip: boolean) => {
    const stops = Array.from({ length: w0 }, (_, g) => {
      const t = flip ? g / w0 : 1 - g / w0;
      return `<rect x="${x0 + g}" y="0" width="1" height="${PAGE_H}" fill="#000" fill-opacity="${(0.4 * t * t).toFixed(3)}"/>`;
    }).join('');
    return stops;
  };
  const stack = (x0: number) =>
    Array.from(
      { length: STACK },
      (_, i) =>
        `<rect x="${x0 + i}" y="0" width="1" height="${PAGE_H}" fill="${i % 3 === 0 ? '#b9b7bd' : '#ecebee'}"/>`,
    ).join('');
  const seam = PAGE_W + STACK;
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${PAGE_H}">${stack(0)}${stack(w - STACK)}${shade(seam - CREASE, CREASE, false)}${shade(seam, CREASE, true)}</svg>`;
  const left = dataLeft ? turned : facing;
  const right = dataLeft ? facing : turned;
  const { data, info } = await sharp({
    create: {
      width: w,
      height: PAGE_H,
      channels: 4,
      background: '#fdfdfc',
    },
  })
    .composite([
      { input: left, left: STACK, top: 0 },
      { input: right, left: STACK + PAGE_W, top: 0 },
      { input: Buffer.from(overlay), left: 0, top: 0 },
    ])
    .raw()
    .toBuffer({ resolveWithObject: true });
  const washed = new Uint8ClampedArray(data);
  const dataX = STACK + (dataLeft ? 0 : PAGE_W);
  for (let y = 0; y < PAGE_H; y++)
    for (let x = dataX; x < dataX + PAGE_W; x++)
      for (let k = 0; k < 3; k++) {
        const o = (y * w + x) * 4 + k;
        washed[o] = washed[o]! * (1 - wash) + 253 * wash;
      }
  const png = await sharp(Buffer.from(washed), {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
  const box = (x0: number): Quad => [
    { x: x0, y: 0 },
    { x: x0 + PAGE_W, y: 0 },
    { x: x0 + PAGE_W, y: PAGE_H },
    { x: x0, y: PAGE_H },
  ];
  return {
    png,
    w,
    h: PAGE_H,
    data: box(dataX),
    facing: box(STACK + (dataLeft ? PAGE_W : 0)),
  };
}

export interface SheetSpread {
  /** Where the data page is on the sheet, clockwise from its top-left corner as the booklet stands (the top of the print faces left). */
  data: Quad;
  /** The facing page, in the same order. */
  facing: Quad;
}

export interface PassportSheet {
  raster: Raster;
  spreads: readonly SheetSpread[];
}

export interface SpreadSpec {
  dataLeft: boolean;
  /** Share of the data page's print washed out towards white. */
  wash?: number;
  /** Gaussian sigma of a blur over the whole data page (a page out of focus). */
  blur?: number;
  /** Width, as a share of the page, of a white glare over the middle of its MRZ lines. */
  glare?: number;
  /** Degrees clockwise, a flatbed's slight skew. */
  skew: number;
  /** Centre of the spread on the sheet. */
  at: readonly [number, number];
}

const DEFAULT_SPREADS: readonly SpreadSpec[] = [
  { dataLeft: false, skew: 1.1, at: [SHEET_W / 2 + 10, 880] },
  { dataLeft: true, skew: -0.8, at: [SHEET_W / 2 - 14, 2620] },
];

/**
 * An A4 flatbed scan with two open passports, one above the other, each lying
 * with the print of its data page running bottom to top. Every page is
 * synthetic: the data page is the PRADO-specimen layout, the facing page has a
 * ghost photo with a date over it, the printed number and its perforated copy.
 */
export async function a4TwoPassports(
  specs: readonly SpreadSpec[] = DEFAULT_SPREADS,
): Promise<PassportSheet> {
  const rnd = mulberry32(7);
  const layers: OverlayOptions[] = [];
  const spreads: SheetSpread[] = [];
  for (const spec of specs) {
    const s = await spreadImage(
      spec.dataLeft,
      spec.wash ?? WASH,
      spec.glare ?? 0,
      spec.blur ?? 0,
    );
    const turned = await sharp(s.png)
      .rotate(spec.skew, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toBuffer({ resolveWithObject: true });
    const [ow, oh] = [turned.info.width, turned.info.height];
    const [left, top] = [
      Math.round(spec.at[0] - ow / 2),
      Math.round(spec.at[1] - oh / 2),
    ];
    layers.push({ input: turned.data, left, top });
    const a = (spec.skew * Math.PI) / 180;
    const map = (q: Quad): Quad =>
      q.map((p) => {
        const [dx, dy] = [p.x - s.w / 2, p.y - s.h / 2];
        return {
          x: spec.at[0] + dx * Math.cos(a) - dy * Math.sin(a),
          y: spec.at[1] + dx * Math.sin(a) + dy * Math.cos(a),
        };
      }) as unknown as Quad;
    const upright = (q: Quad): Quad => [q[3]!, q[0]!, q[1]!, q[2]!];
    spreads.push({
      data: map(upright(s.data)),
      facing: map(upright(s.facing)),
    });
  }
  const bed = Buffer.alloc(SHEET_W * SHEET_H * 4);
  for (let i = 0; i < SHEET_W * SHEET_H; i++) {
    const v = 251 + Math.floor(rnd() * 3);
    bed[i * 4] = v;
    bed[i * 4 + 1] = v;
    bed[i * 4 + 2] = v - 1;
    bed[i * 4 + 3] = 255;
  }
  const { data } = await sharp(bed, {
    raw: { width: SHEET_W, height: SHEET_H, channels: 4 },
  })
    .composite(layers)
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    raster: { w: SHEET_W, h: SHEET_H, data: new Uint8ClampedArray(data) },
    spreads,
  };
}

/** The sheet lying on a dark table, a border of `border` px all round, as when a printed scan is photographed. */
export function onDarkTable(sheet: PassportSheet, border = 300): PassportSheet {
  const { w, h } = sheet.raster;
  const [W, H] = [w + 2 * border, h + 2 * border];
  const table = plainBackground(W, H, 'darkwood', 5);
  for (let y = 0; y < h; y++)
    table.data.set(
      sheet.raster.data.subarray(y * w * 4, (y + 1) * w * 4),
      ((y + border) * W + border) * 4,
    );
  const shift = (q: Quad): Quad =>
    q.map((p) => ({ x: p.x + border, y: p.y + border })) as unknown as Quad;
  return {
    raster: table,
    spreads: sheet.spreads.map((s) => ({
      data: shift(s.data),
      facing: shift(s.facing),
    })),
  };
}
