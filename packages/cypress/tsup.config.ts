import { rmSync } from 'node:fs';
import { defineConfig } from 'tsup';
import { recorderBanner, recorderSource } from '../../scripts/rrweb-recorder.mjs';

// Clean here, once, before the two builds start. With tsup's own `clean` on one of them, its type build deletes
// every `.d.ts` in `dist` right before it writes its own, which can be after the other build wrote `support.d.ts`:
// the build then "succeeds" without the types of the support file.
rmSync('dist', { recursive: true, force: true });

export default defineConfig([
  {
    // Node side. `@lumyn/core` stays an external dependency.
    entry: { plugin: 'src/plugin.ts' },
    format: ['esm', 'cjs'],
    platform: 'node',
    target: 'node22',
    dts: true,
    shims: true,
  },
  {
    // Browser side: imported from the Cypress support file. Only *types* come from `@lumyn/core`. The recorder of
    // the replay comes in as text (`virtual:rrweb-record`), to be evaluated inside the page of the application.
    entry: { support: 'src/support.ts' },
    format: ['esm', 'cjs'],
    platform: 'browser',
    target: 'es2020',
    dts: true,
    esbuildPlugins: [recorderSource],
    banner: { js: recorderBanner },
  },
]);
