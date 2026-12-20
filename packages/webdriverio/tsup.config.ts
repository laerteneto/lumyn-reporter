import { defineConfig } from 'tsup';

export default defineConfig({
  // WebdriverIO 10 is ESM only and loads services with import(), so there is no CJS build. `@lumyn/core` and
  // `@wdio/reporter` stay external.
  entry: { index: 'src/index.ts', api: 'src/api.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  dts: true,
  clean: true,
});
