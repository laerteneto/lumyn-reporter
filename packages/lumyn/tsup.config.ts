import { rmSync } from 'node:fs';
import { defineConfig } from 'tsup';

// Clean here, once, before the two builds start: tsup's own `clean` runs inside one build while the other is
// already writing to the same folder (see the note in the Cypress adapter's config).
rmSync('dist', { recursive: true, force: true });

export default defineConfig([
  {
    // Public Node API used by the adapters. The private @lumyn/schema types are inlined.
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    platform: 'node',
    target: 'node22',
    dts: { resolve: [/^@lumyn\//] },
    noExternal: [/^@lumyn\//],
    shims: true,
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    noExternal: [/^@lumyn\//],
    shims: true,
    banner: { js: '#!/usr/bin/env node' },
  },
]);
