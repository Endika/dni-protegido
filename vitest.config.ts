import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
    passWithNoTests: true,
    testTimeout: 30000,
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
