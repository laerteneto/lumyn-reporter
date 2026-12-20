import { defineConfig } from 'tsup';
import { recorderBanner, recorderSource } from '../../scripts/rrweb-recorder.mjs';

export default defineConfig({
  // WebdriverIO 10 is ESM only and loads services with import(), so there is no CJS build. `@lumyn/core` and
  // `@wdio/reporter` stay external. The service carries the recorder of the replay as text
  // (`virtual:rrweb-record`), in a chunk of its own that it loads only when it records the page.
  entry: { index: 'src/index.ts', api: 'src/api.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  dts: true,
  clean: true,
  esbuildPlugins: [recorderSource],
  banner: { js: recorderBanner },
});
