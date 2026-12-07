import { defineConfig } from 'tsup';

export default defineConfig({
  // Jest loads reporters with require() (CJS build); the ESM build serves native ESM setups. `lumyn` and `jest`
  // stay external.
  entry: { index: 'src/index.ts', api: 'src/api.ts' },
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node18',
  dts: true,
  shims: true,
  clean: true,
});
