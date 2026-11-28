import { describe, expect, it } from 'vitest';
import type { Raster } from '../../src/domain/image/pixels';
import type { Box, Rect } from '../../src/domain/masking/boxes';
import { templateFor } from '../../src/domain/masking/templates';
import { passportProblems } from './export-check';
import { PASSPORT_ZONES, makePassportPage } from './passport';

const FILL = [29, 42, 71] as const;
const page = await makePassportPage();

/** The page as it would be exported, with `boxes` painted on, as RGB. */
function exported(face: Raster, boxes: readonly Box[]) {
  const rgb = Buffer.alloc(face.w * face.h * 3);
  for (let i = 0; i < face.w * face.h; i++)
    for (let k = 0; k < 3; k++) rgb[i * 3 + k] = face.data[i * 4 + k]!;
  for (const { rect, on } of boxes) {
    if (!on) continue;
    for (
      let y = Math.floor(rect.y * face.h);
      y < (rect.y + rect.h) * face.h;
      y++
    )
      for (
        let x = Math.floor(rect.x * face.w);
        x < (rect.x + rect.w) * face.w;
        x++
      )
        for (let k = 0; k < 3; k++) rgb[(y * face.w + x) * 3 + k] = FILL[k]!;
  }
  return rgb;
}

const size = { w: page.w, h: page.h };
const template = templateFor('passport', 'front');
const problems = (boxes: readonly Box[], face = page) =>
  passportProblems(PASSPORT_ZONES, page, exported(face, boxes), size);

type Edge = 'left' | 'right' | 'top' | 'bottom';
const EDGES: readonly Edge[] = ['left', 'right', 'top', 'bottom'];

/** `rect` with `edge` pulled in until it cuts into the print of `window` by a tenth of its extent (at least 4 px). */
function cutInto(
  rect: Rect,
  edge: Edge,
  window: readonly [number, number, number, number],
): Rect {
  const [x0, y0, x1, y1] = window;
  const cutX = Math.max(0.1 * (x1 - x0), 4 / page.w);
  const cutY = Math.max(0.1 * (y1 - y0), 4 / page.h);
  const r = { ...rect };
  if (edge === 'left') {
    const to = x0 + cutX;
    r.w = r.x + r.w - to;
    r.x = to;
  } else if (edge === 'right') r.w = x1 - cutX - r.x;
  else if (edge === 'top') {
    const to = y0 + cutY;
    r.h = r.y + r.h - to;
    r.y = to;
  } else r.h = y1 - cutY - r.y;
  return r;
}

describe('passportProblems', () => {
  it('passes the template on its own, with no reading to widen a box', () => {
    expect(problems(template)).toEqual([]);
  });

  for (const zone of Object.keys(PASSPORT_ZONES.cover)) {
    it(`fails when the ${zone} box is off, and only then`, () => {
      const off = template.map((b) =>
        b.id === zone ? { ...b, on: false } : b,
      );
      const bad = problems(off);
      expect(bad).toHaveLength(1);
      expect(bad[0]).toMatch(new RegExp(`^${zone} covered`));
    });

    for (const edge of EDGES) {
      // the seal's QR sits over the right end of the MRZ, so that edge can never show
      if (zone === 'mrz' && edge === 'right') continue;
      it(`fails when the ${zone} box stops a few percent short of the print on its ${edge} side`, () => {
        const window =
          PASSPORT_ZONES.cover[zone as keyof typeof PASSPORT_ZONES.cover];
        // the boxes overlap on purpose, so the others are off: the check is on this box alone
        const short = template.map((b) =>
          b.id === zone
            ? { ...b, rect: cutInto(b.rect, edge, window) }
            : { ...b, on: false },
        );
        const bad = problems(short).filter((m) =>
          m.startsWith(`${zone} covered`),
        );
        expect(bad).toHaveLength(1);
        expect(bad[0]).toMatch(new RegExp(`^${zone} covered`));
      });
    }
  }

  it('fails when a box hides the passport number', () => {
    const over: Box = {
      id: 'custom-1',
      zone: 'custom',
      rect: { x: 0.72, y: 0.1, w: 0.27, h: 0.1 },
      on: true,
    };
    expect(problems([...template, over]).join()).toMatch(
      /passportNumber hidden/,
    );
  });

  it('fails on the page upside down', () => {
    const turned = new Uint8ClampedArray(page.data.length);
    const n = page.w * page.h;
    for (let i = 0; i < n; i++)
      turned.set(page.data.subarray(i * 4, i * 4 + 4), (n - 1 - i) * 4);
    expect(problems(template, { ...page, data: turned }).join()).toMatch(
      /not the page upright/,
    );
  });
});
