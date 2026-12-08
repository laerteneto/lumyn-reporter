import { defineConfig } from 'tsup';

export default defineConfig([
  {
    // Node side. `@lumyn/core` stays an external dependency.
    entry: { plugin: 'src/plugin.ts' },
    format: ['esm', 'cjs'],
    platform: 'node',
    target: 'node22',
    dts: true,
    shims: true,
    clean: true,
  },
  {
    // Browser side: imported from the Cypress support file. Only *types* come from `@lumyn/core`.
    entry: { support: 'src/support.ts' },
    format: ['esm', 'cjs'],
    platform: 'browser',
    target: 'es2020',
    dts: true,
  },
]);
