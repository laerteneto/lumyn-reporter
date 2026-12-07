import { defineConfig } from 'tsup';

export default defineConfig({
  // Vitest loads reporters with import(); the CJS build helps tools that still require(). `lumyn` and `vitest`
  // stay external (the API uses the project's own Vitest).
  entry: { index: 'src/index.ts', api: 'src/api.ts' },
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node18',
  dts: true,
  shims: true,
  clean: true,
});
