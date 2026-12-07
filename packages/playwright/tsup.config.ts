import { defineConfig } from 'tsup';

export default defineConfig({
  // Playwright loads reporters with require() or import(), so ship both. `lumyn` stays external.
  entry: { index: 'src/index.ts' },
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node18',
  dts: true,
  shims: true,
  clean: true,
});
