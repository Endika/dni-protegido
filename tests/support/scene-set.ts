import type { Quad } from '../../src/domain/geometry/quad';
import type { Raster } from '../../src/domain/image/pixels';
import {
  addRectangle,
  addTextBlock,
  croppedCard,
  headeredFace,
  plainBackground,
  renderScene,
  type BackgroundKind,
  type Placement,
  type SceneSpec,
  type Tint,
} from './scenes';

type SceneKind = 'photo' | 'scan' | 'rotated' | 'cropped' | 'free';

export interface Case {
  name: string;
  kind: SceneKind;
  build: () => { raster: Raster; truth: readonly Quad[] };
  /** The orientation convention can't tell 90° apart from 270°. */
  anyTurn?: boolean;
}

const BACKGROUNDS: BackgroundKind[] = [
  'black',
  'wood',
  'fabric',
  'paper',
  'table',
  'cloth',
];
const TINTS: Tint[] = ['none', 'none', 'pink', 'blue'];

const card = (
  seed: number,
  share: number,
  rotation: number,
  perspective: [number, number],
  at: [number, number],
  tint: Tint,
  extra: Partial<Placement> = {},
): Placement => ({ seed, share, rotation, perspective, at, tint, ...extra });

const photos: Case[] = Array.from({ length: 16 }, (_, i) => {
  const sizes = [
    [2400, 1800],
    [3000, 2250],
    [1800, 2400],
    [2400, 1600],
  ] as const;
  const [w, h] = sizes[i % sizes.length]!;
  const rotation = [
    -20, -12, -6, 0, 5, 11, 17, 20, -17, -9, 3, 8, 14, -3, 19, -14,
  ][i]!;
  const share = 0.35 + ((i * 0.037) % 0.45);
  const spec: SceneSpec = {
    w,
    h,
    background: BACKGROUNDS[i % 6]!,
    seed: 100 + i,
    cards: [
      card(
        i + 1,
        share,
        rotation,
        [((i % 5) - 2) * 5, ((i % 3) - 1) * 6],
        [0.45 + (i % 4) * 0.04, 0.5 + ((i * 3) % 5) * 0.015],
        (BACKGROUNDS[i % 6] === 'paper' ? TINTS[2 + (i % 2)] : TINTS[i % 4])!,
        { rim: i % 3 === 0 && BACKGROUNDS[i % 6] !== 'paper' },
      ),
    ],
  };
  return {
    name: `photo ${i} on ${spec.background}`,
    kind: 'photo',
    build: () => renderScene(spec),
  };
});

const scans: Case[] = Array.from({ length: 8 }, (_, i) => {
  const [w, h] = i < 3 ? [2480, 3508] : [1654, 2339];
  const two = i % 4 !== 3;
  const tilt = ((i % 5) - 2) * 0.7;
  const tint = TINTS[2 + (i % 2)]!;
  const cards = [
    card(
      20 + i,
      0.075,
      tilt,
      [0, 0],
      [two ? 0.27 : 0.5, 0.16 + (i % 3) * 0.02],
      tint,
      { shadow: 0.07 },
    ),
    ...(two
      ? [
          card(
            40 + i,
            0.075,
            -tilt,
            [0, 0],
            [0.73, 0.17 + (i % 2) * 0.02],
            tint === 'pink' ? ('blue' as const) : ('pink' as const),
            { shadow: 0.07 },
          ),
        ]
      : []),
  ];
  const spec: SceneSpec = { w, h, background: 'paper', seed: 200 + i, cards };
  return {
    name: `A4 scan ${i} (${cards.length} card${two ? 's' : ''})`,
    kind: 'scan',
    build: () => renderScene(spec),
  };
});

/** Real 300 dpi pages: a white-rimmed card on a page that is hardly whiter, and a card with a banded header on wood. */
const hard: Case[] = [
  ...[0, 1].map((i): Case => {
    const spec: SceneSpec = {
      w: 2480,
      h: 3508,
      background: 'paper',
      seed: 400 + i,
      cards: [
        card(90 + i, 0.074, 0.5 - i, [0, 0], [0.27, 0.16], 'none', {
          rim: true,
          shadow: 0.05,
        }),
        card(95 + i, 0.074, -0.5, [0, 0], [0.73, 0.17], 'none', {
          rim: true,
          shadow: 0.05,
        }),
      ],
    };
    return {
      name: `A4 300 dpi white-rim cards ${i}`,
      kind: 'scan',
      build: () => renderScene(spec),
    };
  }),
  ...[-10, 8].map((rotation, i): Case => {
    const spec: SceneSpec = {
      w: 2400,
      h: 1800,
      background: 'wood',
      seed: 410 + i,
      cards: [
        {
          seed: 3,
          tint: 'none',
          share: 0.55,
          rotation,
          perspective: [4, -3],
          at: [0.5, 0.5],
          face: headeredFace(7 + i),
        },
      ],
    };
    return {
      name: `banded-header card on wood ${rotation}°`,
      kind: 'photo',
      build: () => renderScene(spec),
    };
  }),
];

/** A phone held at a steep angle over a dark table: the far side is about 20 % shorter than the near one. */
const steep: Case[] = (
  [
    [8, [0, 35]],
    [-18, [0, 38]],
    [14, [8, 36]],
  ] as const
).map(([rotation, perspective], i) => {
  const spec: SceneSpec = {
    w: 2000,
    h: 1500,
    background: 'darkwood',
    seed: 400 + i,
    cards: [card(70 + i, 0.3, rotation, [...perspective], [0.5, 0.5], 'none')],
  };
  return {
    name: `card on a dark table at a steep angle ${rotation}°`,
    kind: 'photo',
    build: () => renderScene(spec),
  };
});

const rotated: Case[] = Array.from({ length: 6 }, (_, i) => {
  const onPage = i % 2 === 0;
  const turn = i === 5 ? 90 : -90;
  const spec: SceneSpec = {
    w: onPage ? 1654 : 2000,
    h: onPage ? 2339 : 2400,
    background: onPage ? 'paper' : BACKGROUNDS[i]!,
    seed: 300 + i,
    cards: [
      card(
        60 + i,
        onPage ? 0.14 : 0.4,
        turn + ((i % 3) - 1) * 4,
        [3 * (i % 3), 0],
        [0.5, onPage ? 0.2 : 0.5],
        onPage ? TINTS[2 + (i % 2)]! : TINTS[i % 4]!,
      ),
    ],
  };
  return {
    name: `card on its side ${i}`,
    kind: 'rotated',
    anyTurn: turn === 90,
    build: () => renderScene(spec),
  };
});

const cropped: Case[] = Array.from({ length: 6 }, (_, i) => ({
  name: `cropped card ${i}`,
  kind: 'cropped',
  build: () => {
    const scene = croppedCard(
      80 + i,
      [1500, 1600, 1024, 2000, 900, 1712][i]!,
      [0, 0.01, 0, 0.03, 0.005, 0][i]!,
      TINTS[i % 4]!,
    );
    return { raster: scene.raster, truth: scene.truth };
  },
}));

const free: Case[] = [
  { name: 'black', make: () => plainBackground(2400, 1800, 'black', 1) },
  { name: 'wood', make: () => plainBackground(2400, 1800, 'wood', 2) },
  { name: 'fabric', make: () => plainBackground(2400, 1800, 'fabric', 3) },
  { name: 'white page', make: () => plainBackground(1654, 2339, 'paper', 4) },
  {
    name: 'page of text',
    make: () => {
      const r = plainBackground(1654, 2339, 'paper', 5);
      addTextBlock(r, [150, 200, 1500, 1800], 9);
      return r;
    },
  },
  {
    name: 'book on a table',
    make: () => {
      const r = plainBackground(2400, 1800, 'table', 6);
      addRectangle(r, [700, 300, 1700, 1500], [190, 60, 50], 12);
      return r;
    },
  },
  {
    name: 'A4 sheet on wood',
    make: () => {
      const r = plainBackground(2400, 1800, 'wood', 7);
      addRectangle(r, [300, 250, 2100, 1523], [245, 245, 240], 4);
      return r;
    },
  },
  {
    name: 'wide banner',
    make: () => {
      const r = plainBackground(2400, 1800, 'cloth', 8);
      addRectangle(r, [300, 600, 2100, 1000], [230, 230, 235], 6);
      return r;
    },
  },
  { name: 'cloth', make: () => plainBackground(2400, 1800, 'cloth', 10) },
  {
    name: 'scan with a text block',
    make: () => {
      const r = plainBackground(2480, 3508, 'paper', 11);
      addTextBlock(r, [300, 300, 2100, 900], 13);
      return r;
    },
  },
].map(
  ({ name, make }): Case => ({
    name: `no card: ${name}`,
    kind: 'free',
    build: () => ({ raster: make(), truth: [] }),
  }),
);

export const CASES: readonly Case[] = [
  ...photos,
  ...scans,
  ...hard,
  ...steep,
  ...rotated,
  ...cropped,
  ...free,
];
