import { describe, expect, it } from 'vitest';
import type { OcrWord } from '../domain/ocr/match';
import type { OcrEngine } from '../domain/ocr/match';
import type { Quad } from '../domain/geometry/quad';
import type { Raster } from '../domain/image/pixels';
import { readSides, settleFaces } from './read-card';

const word = (text: string, x = 0.1, y = 0.1): OcrWord => ({
  text,
  bbox: { x, y, w: 0.05, h: 0.03 },
});
const mrz = [word('IDESP'), word('<<<<<<<<<<'), word('<<<<<<<<<<', 0.1, 0.8)];
const reino = [word('REINO'), word('DE', 0.2), word('ESPAÑA', 0.3)];
const noise = [word('XQZ')];
const line = [word('IDESPBAA000431<<<<<<<<<<<<<<<<<<')];

describe('settleFaces', () => {
  it('asks for a swap when the photos are in the wrong slots, and names the slot of an unreadable photo', () => {
    const out = settleFaces('dni', { front: mrz, back: reino });
    expect(out.swap).toBe(true);
    expect(out.faces).toEqual({ front: 'front', back: 'back' });
    const behind = settleFaces('dni', { front: line, back: noise });
    expect([behind.swap, behind.unread]).toEqual([true, ['front']]);
    const ahead = settleFaces('dni', { front: noise, back: reino });
    expect([ahead.swap, ahead.unread]).toEqual([true, ['back']]);
  });

  it('keeps the slots when each shows its own face, or both show the same one', () => {
    const out = settleFaces('dni', { front: reino, back: mrz });
    expect(out.swap).toBe(false);
    expect(out.facesUnverified).toBe(false);
    for (const both of [reino, line]) {
      expect(settleFaces('dni', { front: both, back: both }).swap).toBe(false);
    }
  });

  it('cannot verify the faces when nothing identifies either', () => {
    expect(settleFaces('dni', {}).facesUnverified).toBe(true);
  });

  it('flags a passport front as unread unless it shows four confident words of three letters or digits', () => {
    const text = (n: number, t = 'abc', confidence?: number) =>
      Array.from({ length: n }, () => ({
        ...word(t),
        ...(confidence !== undefined && { confidence }),
      }));
    const cases: [string, OcrWord[] | undefined, string[]][] = [
      ['no photo', undefined, ['front']],
      ['no words', [], ['front']],
      ['three words', text(3), ['front']],
      ['four words', text(4), []],
      ['four words of exactly 60', text(4, 'abc', 60), []],
      ['four words of 59', text(4, 'abc', 59), ['front']],
      ['two letters', text(4, 'ab'), ['front']],
      ['two letters and a mark', text(4, 'a-b'), ['front']],
      ['three digits', text(4, '123'), []],
      [
        'three good words and a doubtful one',
        [...text(3), ...text(1, 'abc', 59)],
        ['front'],
      ],
      [
        'three good words and a short one',
        [...text(3), ...text(1, 'ab')],
        ['front'],
      ],
    ];
    for (const [name, front, unread] of cases) {
      const words = front ? { front } : {};
      expect(settleFaces('passport', words).unread, name).toEqual(unread);
    }
  });
});

describe('settleFaces with a single photo', () => {
  it('moves a lone back to the back slot, and leaves the empty slot out of every doubt', () => {
    const out = settleFaces('dni', { front: line });
    expect(out.swap).toBe(true);
    expect(out.unread).toEqual([]);
    expect(out.facesUnverified).toBe(false);
  });

  it('keeps a lone front where it is', () => {
    const out = settleFaces('dni', { front: reino });
    expect(out.swap).toBe(false);
    expect(out.unread).toEqual([]);
    expect(out.facesUnverified).toBe(false);
  });

  it('leaves a lone photo nobody can tell unverified, and a lone back slot as it is', () => {
    expect(settleFaces('dni', { front: [] }).facesUnverified).toBe(true);
    expect(settleFaces('dni', { front: [] }).unread).toEqual(['front']);
    const back = settleFaces('dni', { back: line });
    expect(back.swap).toBe(false);
    expect(back.unread).toEqual([]);
  });

  it('flags a lone photo that reads no card text, wherever it ends up', () => {
    expect(settleFaces('dni', { back: [] }).unread).toEqual(['back']);
    expect(settleFaces('dni', { front: line }).unread).toEqual([]);
  });
});

describe('readSides', () => {
  const card = { w: 2, h: 2, data: new Uint8ClampedArray(16) };
  const ocr: OcrEngine = { recognize: async () => reino };

  it('reads only the card there is', async () => {
    const found = await readSides(
      { kind: 'dni', cards: { back: card }, framed: {} },
      ocr,
    );
    expect(Object.keys(found)).toEqual(['back']);
  });

  it('fails when there is no card at all', async () => {
    await expect(
      readSides({ kind: 'dni', cards: {}, framed: {} }, ocr),
    ).rejects.toThrow('no card to read');
  });

  const photo: Raster = {
    w: 600,
    h: 600,
    data: new Uint8ClampedArray(600 * 600 * 4),
  };
  const corners = (long: number, short: number): Quad => [
    { x: 100, y: 300 },
    { x: 100 + long, y: 300 },
    { x: 100 + long, y: 300 + short },
    { x: 100, y: 300 + short },
  ];
  const read = async (quad: Quad, fixed?: readonly ('front' | 'back')[]) => {
    const seen: Raster[] = [];
    const ocr: OcrEngine = {
      recognize: async (r) => {
        seen.push(r);
        return noise;
      },
    };
    const card: Raster = { w: 2, h: 2, data: new Uint8ClampedArray(16) };
    const found = await readSides(
      {
        kind: 'dni',
        cards: { front: card },
        framed: { front: { raster: photo, quad } },
        ...(fixed && { fixed }),
      },
      ocr,
    );
    return { seen, card, found };
  };

  it('reads a card the long way as it is and upside down, any other one four ways, and a side the person turned as it stands', async () => {
    const landscape = await read(corners(130, 100));
    expect(landscape.seen).toHaveLength(2);
    expect(landscape.seen[0]).toBe(landscape.card);
    expect(landscape.seen[1]).not.toBe(landscape.card);
    expect(landscape.found.front?.turns).toBe(0);
    const portrait = await read(corners(100, 130));
    expect(portrait.seen).toHaveLength(4);
    expect(portrait.seen[0]).toBe(portrait.card);
    expect(portrait.seen.slice(1).every((r) => r !== portrait.card)).toBe(true);
    const fixed = await read(corners(100, 130), ['front']);
    expect(fixed.seen).toEqual([fixed.card]);
  });
});
