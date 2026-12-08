import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Test against the TypeScript sources of workspace packages, so tests never depend on a previous build.
    alias: { '@lumyn/core': fileURLToPath(new URL('./packages/lumyn/src/index.ts', import.meta.url)) },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
  },
});
