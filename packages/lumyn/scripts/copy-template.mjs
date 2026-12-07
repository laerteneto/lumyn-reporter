// Copies the built report UI (single HTML file) next to the plugin so it ships inside the npm package.
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../report/dist/index.html', import.meta.url));
const target = fileURLToPath(new URL('../dist/report-template.html', import.meta.url));

if (!existsSync(source)) {
  console.error('Report UI not built. Run `pnpm --filter @lumyn/report build` first.');
  process.exit(1);
}
copyFileSync(source, target);
console.log('Copied report template →', target);
