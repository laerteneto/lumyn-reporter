// Shared by the tsup configs of the adapters that record the page for the replay (Cypress and Playwright).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * `virtual:rrweb-record`: the source of rrweb's recorder as a string. The recorder has to run inside the page of
 * the application, so the adapters carry it as text and evaluate it there: it cannot be bundled as ordinary code.
 * `@rrweb/record` is resolved from the package being built, which lists it in its `devDependencies`.
 *
 * @type {import('esbuild').Plugin}
 */
export const recorderSource = {
  name: 'lumyn-recorder-source',
  setup(build) {
    const require = createRequire(join(process.cwd(), 'package.json'));
    build.onResolve({ filter: /^virtual:rrweb-record$/ }, () => ({ path: 'rrweb-record', namespace: 'lumyn' }));
    build.onLoad({ filter: /.*/, namespace: 'lumyn' }, () => {
      const file = join(dirname(require.resolve('@rrweb/record')), 'record.umd.min.cjs');
      const source = readFileSync(file, 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
      return { contents: `export default ${JSON.stringify(source)};`, loader: 'js' };
    });
  },
};

// The npm package of rrweb does not ship its license text, so the repository keeps a copy of it.
const license = readFileSync(join(root, 'third-party-licenses/rrweb.txt'), 'utf8').trim();

/** Header comment for a bundle that carries the recorder. */
export const recorderBanner = `/*! Includes the recorder of rrweb (https://github.com/rrweb-io/rrweb).\n\n${license}\n*/`;
