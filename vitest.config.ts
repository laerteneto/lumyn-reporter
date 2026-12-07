import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolve workspace packages (e.g. `lumyn`) from their TypeScript sources, without building first.
  resolve: { conditions: ['source'] },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
  },
});
