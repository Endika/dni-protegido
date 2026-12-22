import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** Without timings from an earlier run, as in CI, Vitest starts with the biggest files; the scene tests are short files that take minutes, and left for the end they keep the other workers idle. */
class ScenesFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const sorted = await super.sort(files);
    const isScene = (file: TestSpecification) =>
      file.moduleId.includes('/tests/scenes/');
    return [
      ...sorted.filter(isScene),
      ...sorted.filter((file) => !isScene(file)),
    ];
  }
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
    passWithNoTests: true,
    testTimeout: 30000,
    sequence: { sequencer: ScenesFirst },
    coverage: {
      thresholds: {
        autoUpdate: (value: number) => Math.floor(value),
        lines: 61,
        branches: 67,
        functions: 67,
        statements: 63,
      },
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['**/*.d.ts', '**/*.test.ts', 'src/main.ts'],
    },
  },
});
