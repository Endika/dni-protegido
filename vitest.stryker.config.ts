import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

/**
 * The mutation run: the slow scene and robustness suites (real-size images, real specimens, attacks) stay out of it, and instrumented code gets more time.
 * STRYKER_TESTS (comma-separated globs) narrows the tests to an area's own, for code that the whole suite reaches.
 */
const config = mergeConfig(
  base,
  defineConfig({
    test: {
      testTimeout: 300_000,
      exclude: [
        'node_modules/**',
        'dist/**',
        'tests/e2e/**',
        'tests/scenes/**',
        'src/**/*.robustness.test.ts',
      ],
    },
  }),
);

const only = process.env['STRYKER_TESTS']?.split(',').filter(Boolean);
// mergeConfig appends arrays, so the narrowed list replaces the include afterwards.
if (only?.length) config['test'].include = only;

export default config;
