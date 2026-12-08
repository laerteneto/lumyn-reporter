import { defineConfig } from 'tsup';

export default defineConfig({
  // Playwright loads reporters with require() or import(), so ship both. `@lumyn/core` and
  // `@playwright/test` stay external (the fixture uses the project's own Playwright).
  entry: { index: 'src/index.ts', fixture: 'src/fixture.ts' },
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node22',
  dts: true,
  shims: true,
  clean: true,
});
