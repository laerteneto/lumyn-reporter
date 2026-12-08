import { defineConfig } from 'tsup';

export default defineConfig({
  // Jest loads reporters with require() (CJS build); the ESM build serves native ESM setups. `@lumyn/core` and `jest`
  // stay external.
  entry: { index: 'src/index.ts', api: 'src/api.ts' },
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node22',
  dts: true,
  shims: true,
  clean: true,
});
