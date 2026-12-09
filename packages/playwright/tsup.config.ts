import { rmSync } from 'node:fs';
import { defineConfig, type Options } from 'tsup';
import { recorderBanner, recorderSource } from '../../scripts/rrweb-recorder.mjs';

// Clean once, before the two builds start (see the note in the Cypress adapter's config).
rmSync('dist', { recursive: true, force: true });

// Playwright loads reporters with require() or import(), so ship both. `@lumyn/core` and `@playwright/test` stay
// external (the fixture uses the project's own Playwright).
const shared: Options = {
  format: ['esm', 'cjs'],
  platform: 'node',
  target: 'node22',
  dts: true,
  shims: true,
};

export default defineConfig([
  { ...shared, entry: { index: 'src/index.ts' } },
  {
    // The fixture carries the recorder of the replay as text (`virtual:rrweb-record`) and adds it to the pages of
    // the test. Built apart from the reporter so that only this file has the recorder's license header.
    ...shared,
    entry: { fixture: 'src/fixture.ts' },
    esbuildPlugins: [recorderSource],
    banner: { js: recorderBanner },
  },
]);
