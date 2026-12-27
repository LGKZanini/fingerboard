import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    conditions: ['source', 'import', 'module', 'default'],
    alias: {
      '@fingerboard/protocol': `${rootDir}packages/protocol/src/index.ts`,
      '@fingerboard/dsp': `${rootDir}packages/dsp/src/index.ts`,
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
  },
});
