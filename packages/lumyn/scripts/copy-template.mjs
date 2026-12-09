// Copies into `dist` what the report needs at run time and tsup does not build:
// - the report UI (a single HTML file), built by @lumyn/report;
// - the replay player: rrweb's replayer and its styles, as one script the report loads when it has a recording.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../../report/dist/index.html', import.meta.url));
const target = fileURLToPath(new URL('../dist/report-template.html', import.meta.url));

if (!existsSync(source)) {
  console.error('Report UI not built. Run `pnpm --filter @lumyn/report build` first.');
  process.exit(1);
}
copyFileSync(source, target);
console.log('Copied report template →', target);

const require = createRequire(import.meta.url);
const replayDist = dirname(require.resolve('@rrweb/replay'));
// The npm package does not ship rrweb's license text, so the repository keeps a copy of it.
const license = readFileSync(new URL('../../../third-party-licenses/rrweb.txt', import.meta.url), 'utf8').trim();
const script = readFileSync(join(replayDist, 'replay.umd.min.cjs'), 'utf8').replace(
  /\n\/\/# sourceMappingURL=.*\s*$/,
  '\n',
);
const styles = readFileSync(join(replayDist, 'style.min.css'), 'utf8').replace(
  /\n\/\*# sourceMappingURL=.*\*\/\s*$/,
  '',
);
const player = fileURLToPath(new URL('../dist/replay-player.js', import.meta.url));
writeFileSync(
  player,
  [
    `/*! Replay player of the Lumyn report: rrweb's replayer (https://github.com/rrweb-io/rrweb).\n\n${license}\n*/`,
    script,
    // The replayer's own styles (the page frame, the mouse pointer), added to the report when the player loads.
    `;(function(){var s=document.createElement("style");s.textContent=${JSON.stringify(styles)};document.head.appendChild(s);})();`,
    '',
  ].join('\n'),
);
console.log('Wrote replay player →', player);
