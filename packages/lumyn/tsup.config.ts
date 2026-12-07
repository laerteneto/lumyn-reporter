import { defineConfig } from 'tsup';

export default defineConfig([
  {
    // Public Node API used by the adapters. The private @lumyn/schema types are inlined.
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    platform: 'node',
    target: 'node18',
    dts: { resolve: [/^@lumyn\//] },
    noExternal: [/^@lumyn\//],
    shims: true,
    clean: true,
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node18',
    noExternal: [/^@lumyn\//],
    shims: true,
    banner: { js: '#!/usr/bin/env node' },
  },
]);
