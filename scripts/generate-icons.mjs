import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve('public');
mkdirSync(OUT, { recursive: true });

const SEAL = '#2e3f66';
const SEAL_DEEP = '#1d2a47';
const ACTION = '#d2402a';
const TRACK = '#c9d0de';
const BG = '#f6f7f9';
const INK = '#17202e';
const INK_SOFT = '#4b5668';

const CARD = { x: 72, y: 138, w: 368, h: 236, r: 30 };
const SEAL_DISC = { cx: 400, cy: 164, r: 48 };

const glyph = `
  <rect x="72" y="138" width="368" height="236" rx="30" fill="#ffffff"/>
  <rect x="104" y="176" width="92" height="112" rx="14" fill="${TRACK}"/>
  <rect x="220" y="182" width="180" height="20" rx="10" fill="${TRACK}"/>
  <rect x="220" y="218" width="190" height="40" rx="8" fill="url(#hatch)"/>
  <rect x="220" y="272" width="120" height="20" rx="10" fill="${TRACK}"/>
  <rect x="104" y="312" width="306" height="36" rx="8" fill="url(#hatch)"/>
  <circle cx="${SEAL_DISC.cx}" cy="${SEAL_DISC.cy}" r="${SEAL_DISC.r}" fill="${ACTION}"/>
  <path d="M378 164 l16 16 l30 -34" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`;

const defs = `<defs><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="${SEAL_DEEP}"/><rect width="4" height="10" fill="${SEAL}"/></pattern></defs>`;

/** Farthest point of the glyph from the centre of the 512 canvas. */
function glyphReach() {
  const cx = 256;
  const cy = 256;
  const corners = [
    [CARD.x + CARD.r, CARD.y + CARD.r],
    [CARD.x + CARD.w - CARD.r, CARD.y + CARD.r],
    [CARD.x + CARD.r, CARD.y + CARD.h - CARD.r],
    [CARD.x + CARD.w - CARD.r, CARD.y + CARD.h - CARD.r],
  ].map(([x, y]) => Math.hypot(x - cx, y - cy) + CARD.r);
  const seal = Math.hypot(SEAL_DISC.cx - cx, SEAL_DISC.cy - cy) + SEAL_DISC.r;
  return Math.max(...corners, seal);
}

const SAFE_RADIUS = 512 * 0.4;
const MASK_SCALE = 0.85;
const reach = glyphReach() * MASK_SCALE;
if (reach > SAFE_RADIUS) {
  throw new Error(
    `maskable glyph reaches ${reach.toFixed(1)} px, outside the ${SAFE_RADIUS} px safe zone`,
  );
}

function iconSvg({ size, radius = 0, scale = 1 }) {
  const t = `translate(256 256) scale(${scale}) translate(-256 -256)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${defs}<rect width="512" height="512" rx="${radius}" fill="${SEAL}"/><g transform="${t}">${glyph}</g></svg>`;
}

writeFileSync(resolve(OUT, 'icon.svg'), iconSvg({ size: 512 }) + '\n');

const outputs = [
  ['pwa-192.png', iconSvg({ size: 192, radius: 96 })],
  ['pwa-512.png', iconSvg({ size: 512, radius: 112 })],
  ['pwa-maskable-512.png', iconSvg({ size: 512, scale: MASK_SCALE })],
  ['apple-touch-icon.png', iconSvg({ size: 180 })],
];
for (const [name, svg] of outputs) {
  await sharp(Buffer.from(svg)).png().toFile(resolve(OUT, name));
  console.log(`wrote ${name}`);
}

function buildIco(pngs, sizes) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + pngs.length * 16;
  const entries = pngs.map((png, i) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(sizes[i], 0);
    e.writeUInt8(sizes[i], 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs]);
}

const icoSizes = [16, 32, 48];
const icoPngs = await Promise.all(
  icoSizes.map((s) =>
    sharp(Buffer.from(iconSvg({ size: 512, radius: 112 })))
      .resize(s, s)
      .png()
      .toBuffer(),
  ),
);
writeFileSync(resolve(OUT, 'favicon.ico'), buildIco(icoPngs, icoSizes));
console.log('wrote favicon.ico');

const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${BG}"/>
<g transform="translate(90 115)">${iconSvg({ size: 400, radius: 90 }).replace(/^<svg[^>]*>/, '<svg width="400" height="400" viewBox="0 0 512 512">')}</g>
<text x="540" y="290" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="72" fill="${INK}">DNI protegido</text>
<text x="540" y="365" font-family="DejaVu Sans, Arial, sans-serif" font-size="32" fill="${INK_SOFT}">Protege la copia de tu DNI</text>
<text x="540" y="415" font-family="DejaVu Sans, Arial, sans-serif" font-size="32" fill="${INK_SOFT}">antes de enviarla. Sin salir del móvil.</text></svg>`;
await sharp(Buffer.from(og)).png().toFile(resolve(OUT, 'og.png'));
console.log('wrote og.png');
