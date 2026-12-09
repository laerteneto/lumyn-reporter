import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig, type Options } from 'tsup';

const require = createRequire(join(process.cwd(), 'package.json'));

/**
 * `virtual:rrweb-record`: the source of rrweb's recorder as a string. The support file evaluates it inside the
 * page of the application (another window), so it cannot be bundled as ordinary code.
 */
const recorderSource: NonNullable<Options['esbuildPlugins']>[number] = {
  name: 'lumyn-recorder-source',
  setup(build) {
    build.onResolve({ filter: /^virtual:rrweb-record$/ }, () => ({ path: 'rrweb-record', namespace: 'lumyn' }));
    build.onLoad({ filter: /.*/, namespace: 'lumyn' }, () => {
      const file = join(dirname(require.resolve('@rrweb/record')), 'record.umd.min.cjs');
      const source = readFileSync(file, 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
      return { contents: `export default ${JSON.stringify(source)};`, loader: 'js' };
    });
  },
};

// The npm package of rrweb does not ship its license text, so the repository keeps a copy of it.
const rrwebLicense = readFileSync(join(process.cwd(), '../../third-party-licenses/rrweb.txt'), 'utf8').trim();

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
    // Browser side: imported from the Cypress support file. Only *types* come from `@lumyn/core`.
    entry: { support: 'src/support.ts' },
    format: ['esm', 'cjs'],
    platform: 'browser',
    target: 'es2020',
    dts: true,
    esbuildPlugins: [recorderSource],
    banner: {
      js: `/*! Includes the recorder of rrweb (https://github.com/rrweb-io/rrweb).\n\n${rrwebLicense}\n*/`,
    },
  },
]);
