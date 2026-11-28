import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));

const core = pkgDir('tesseract.js-core');
const out = join(import.meta.dirname, '..', 'public', 'ocr');
mkdirSync(out, { recursive: true });

const files = [
  [join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), 'worker.min.js'],
  ...[
    'tesseract-core-lstm.wasm.js',
    'tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-relaxedsimd-lstm.wasm.js',
  ].map((f) => [join(core, f), f]),
  [
    join(
      pkgDir('@tesseract.js-data/spa'),
      '4.0.0_best_int',
      'spa.traineddata.gz',
    ),
    'spa.traineddata.gz',
  ],
];

for (const [src, name] of files) copyFileSync(src, join(out, name));
