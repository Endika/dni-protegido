import { describe, expect, it } from 'vitest';
import type { Raster } from '../../src/domain/image/pixels';
import { templateFor, type Model } from '../../src/domain/masking/templates';
import { MODELS, exportProblems } from './export-check';
import { cardFace, haveSpecimens } from './specimens';

const KEY: Record<string, Model> = {
  'DNI 4.0': 'dni4',
  'DNI 3.0': 'dni3',
  'DNI 2.0': 'dnie2',
};
const FILL = [29, 42, 71] as const;

const upsideDown = (r: Raster): Raster => {
  const data = new Uint8ClampedArray(r.data.length);
  const n = r.w * r.h;
  for (let i = 0; i < n; i++)
    data.set(r.data.subarray(i * 4, i * 4 + 4), (n - 1 - i) * 4);
  return { w: r.w, h: r.h, data };
};

/** The export layout (front over back, 24 px apart) with the template boxes painted on, as RGB. */
function exported(front: Raster, back: Raster, model: Model) {
  const size = { w: front.w, h: front.h + 24 + back.h };
  const rgb = Buffer.alloc(size.w * size.h * 3, 255);
  const paint = (r: Raster, top: number, side: 'front' | 'back') => {
    for (let i = 0; i < r.w * r.h; i++)
      for (let k = 0; k < 3; k++)
        rgb[(top * r.w + i) * 3 + k] = r.data[i * 4 + k]!;
    for (const { rect, on } of templateFor(model, side)) {
      if (!on) continue;
      for (let y = Math.floor(rect.y * r.h); y < (rect.y + rect.h) * r.h; y++)
        for (let x = Math.floor(rect.x * r.w); x < (rect.x + rect.w) * r.w; x++)
          for (let k = 0; k < 3; k++)
            rgb[((top + y) * r.w + x) * 3 + k] = FILL[k]!;
    }
  };
  paint(front, 0, 'front');
  paint(back, front.h + 24, 'back');
  return { rgb, size };
}

describe.skipIf(!haveSpecimens())('exportProblems', () => {
  for (const model of MODELS) {
    it(`${model.name}: passes the template export and fails either side upside down`, async () => {
      const faces = {
        front: await cardFace(model.front),
        back: await cardFace(model.back),
      };
      const key = KEY[model.name]!;
      const check = (front: Raster, back: Raster) => {
        const { rgb, size } = exported(front, back, key);
        return exportProblems(model, faces, rgb, size);
      };
      expect(check(faces.front, faces.back)).toEqual([]);
      expect(check(faces.front, upsideDown(faces.back)).join()).toMatch(
        /^.*back not the card upright/,
      );
      expect(check(upsideDown(faces.front), faces.back).join()).toMatch(
        /front not the card upright/,
      );
    });
  }
});
