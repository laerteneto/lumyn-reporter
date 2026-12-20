#!/usr/bin/env node
/**
 * Measures what Lumyn adds to the run time of each demo suite: the same tests with and without the adapter (results
 * collection, report and history). Runs alternate between the two, and the median of each is compared. Run
 * `pnpm build` first. The Cypress and WebdriverIO demos run on Chrome, which has to be installed.
 *
 *   node scripts/bench-overhead.mjs                     # every framework, 5 runs each way
 *   node scripts/bench-overhead.mjs --runs 3 jest vitest
 *   node scripts/bench-overhead.mjs --extra 100         # adds 100 passing tests to each suite (removed afterwards)
 *
 * The demos are small, so their numbers mostly show the fixed cost (writing the report). `--extra` shows how the
 * cost grows with the number of tests, which is what matters for real suites.
 *
 * The demos fail on purpose, so exit codes are ignored. Keep the machine quiet while it runs: other work skews it.
 */
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const args = process.argv.slice(2);
const runsIndex = args.indexOf('--runs');
const runs = runsIndex === -1 ? 5 : Number(args.splice(runsIndex, 2)[1]);
const extraIndex = args.indexOf('--extra');
const extra = extraIndex === -1 ? 0 : Number(args.splice(extraIndex, 2)[1]);
const only = args;

/** A spec file with `count` passing tests, written into the demo for the measurement. */
const loop = (count, body) => `for (let i = 1; i <= ${count}; i++) {\n${body}\n}\n`;
const generated = {
  cypress: [
    'cypress/e2e/zz-bench.generated.cy.js',
    (n) =>
      loop(
        n,
        `  it(\`browses the shop \${i}\`, () => {
    cy.visit('index.html');
    cy.get('#email').type('ana@lumyn.dev');
    cy.get('#password').type('secret');
    cy.get('#login-btn').click();
    cy.contains('.product', 'Notebook').find('button').click();
    cy.contains('.product', 'Pen').find('button').click();
    cy.get('#cart-count').should('have.text', '2');
  });`,
      ),
  ],
  playwright: [
    'tests/zz-bench.generated.spec.ts',
    (n) =>
      // With the fixture, like the tests of the demo: it is what records the page for the replay.
      `import { expect, test } from '@lumyn/playwright/fixture';\nimport { login } from './app';\n\n` +
      loop(
        n,
        `  test(\`browses the shop \${i}\`, async ({ page }) => {
    await login(page);
    await page.locator('.product', { hasText: 'Notebook' }).getByRole('button').click();
    await page.locator('.product', { hasText: 'Pen' }).getByRole('button').click();
    await expect(page.locator('#cart-count')).toHaveText('2');
  });`,
      ),
  ],
  webdriverio: [
    'tests/zz-bench.generated.spec.js',
    (n) =>
      `import { $, browser, expect } from '@wdio/globals';\n\n` +
      `const APP_URL = new URL('../../shop-app/index.html', import.meta.url).href;\n\n` +
      `describe('Bench', () => {\n` +
      loop(
        n,
        `  it(\`browses the shop \${i}\`, async () => {
    await browser.url(APP_URL);
    await $('#email').setValue('ana@lumyn.dev');
    await $('#password').setValue('secret');
    await $('#login-btn').click();
    await $('button[data-name="Notebook"]').click();
    await $('button[data-name="Pen"]').click();
    await expect($('#cart-count')).toHaveText('2');
  });`,
      ) +
      `});\n`,
  ],
  jest: [
    'tests/zz-bench.generated.test.js',
    (n) =>
      `import { formatPrice } from '../../unit-shop/cart.js';\n\n` +
      loop(
        n,
        `  test(\`formats a price \${i}\`, () => {
    expect(formatPrice(i)).toBe('$' + i + '.00');
    expect(formatPrice(i + 0.5)).toBe('$' + i + '.50');
  });`,
      ),
  ],
};
generated.vitest = [generated.jest[0], (n) => `import { expect, test } from 'vitest';\n` + generated.jest[1](n)];

// Cypress has no flag to drop a plugin, so "without" uses a config with no Lumyn plugin, and a support file where
// Lumyn's commands do nothing. Without them, the tests that call `cy.lumyn()` would fail at once instead of running.
const CYPRESS_BARE = 'cypress.bench-without-lumyn.config.js';
const CYPRESS_BARE_SUPPORT = 'cypress/support/bench-without-lumyn.js';
const cypressBare = `import base from './cypress.config.js';
export default { ...base, e2e: { ...base.e2e, supportFile: '${CYPRESS_BARE_SUPPORT}', setupNodeEvents: undefined } };
`;
const cypressBareSupport = `Cypress.Commands.add('lumyn', () => {});
Cypress.Commands.add('lumynAttach', () => {});
Cypress.Commands.add('lumynStep', (_title, fn) => fn());
`;

// WebdriverIO: "without" is the same config with no services. The tests still import Lumyn's API, whose calls do
// nothing when the service is not there to listen.
const WDIO_BARE = 'wdio.bench-without-lumyn.conf.js';
const wdioBare = `import { config as base } from './wdio.conf.js';
export const config = { ...base, services: [] };
`;

const frameworks = [
  {
    name: 'cypress',
    dir: 'examples/cypress-demo',
    bin: 'cypress',
    with: ['run', '--browser', 'chrome'],
    without: ['run', '--browser', 'chrome', '--config-file', CYPRESS_BARE],
    setup: (dir) => {
      writeFileSync(join(dir, CYPRESS_BARE), cypressBare);
      writeFileSync(join(dir, CYPRESS_BARE_SUPPORT), cypressBareSupport);
    },
    cleanup: (dir) => {
      rmSync(join(dir, CYPRESS_BARE), { force: true });
      rmSync(join(dir, CYPRESS_BARE_SUPPORT), { force: true });
    },
  },
  {
    name: 'playwright',
    dir: 'examples/playwright-demo',
    bin: 'playwright',
    with: ['test'],
    without: ['test', '--reporter=list'],
    // The tests import Lumyn's fixture, which stays in both runs. Its recording of the page is the part that
    // costs something, so "without" turns it off; listening to the console and the requests stays.
    withoutEnv: { LUMYN_PLAYWRIGHT_REPLAY: 'off' },
  },
  {
    name: 'webdriverio',
    dir: 'examples/webdriverio-demo',
    bin: 'wdio',
    with: ['run', 'wdio.conf.js'],
    without: ['run', WDIO_BARE],
    setup: (dir) => writeFileSync(join(dir, WDIO_BARE), wdioBare),
    cleanup: (dir) => rmSync(join(dir, WDIO_BARE), { force: true }),
  },
  { name: 'jest', dir: 'examples/jest-demo', bin: 'jest', with: [], without: ['--reporters=default'] },
  { name: 'vitest', dir: 'examples/vitest-demo', bin: 'vitest', with: ['run'], without: ['run', '--reporter=default'] },
].filter((framework) => only.length === 0 || only.includes(framework.name));

function time(dir, bin, argv, env = {}) {
  const start = performance.now();
  const result = spawnSync(join(dir, 'node_modules', '.bin', bin), argv, {
    cwd: dir,
    stdio: 'ignore',
    env: { ...process.env, CI: '', ...env },
  });
  if (result.error) throw result.error;
  return performance.now() - start;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;

const rows = [];
for (const framework of frameworks) {
  const dir = join(root, framework.dir);
  framework.setup?.(dir);
  const [specFile, content] = generated[framework.name];
  if (extra > 0) writeFileSync(join(dir, specFile), content(extra));
  try {
    // One run of each first, not measured: caches (TypeScript, browsers) would make the first measured run slower.
    time(dir, framework.bin, framework.with);
    time(dir, framework.bin, framework.without, framework.withoutEnv);
    const withLumyn = [];
    const without = [];
    for (let i = 0; i < runs; i++) {
      // Alternating the order spreads any slowdown of the machine over both sides.
      if (i % 2 === 0) {
        without.push(time(dir, framework.bin, framework.without, framework.withoutEnv));
        withLumyn.push(time(dir, framework.bin, framework.with));
      } else {
        withLumyn.push(time(dir, framework.bin, framework.with));
        without.push(time(dir, framework.bin, framework.without, framework.withoutEnv));
      }
      process.stdout.write(`  ${framework.name}: run ${i + 1}/${runs}\r`);
    }
    const a = median(without);
    const b = median(withLumyn);
    rows.push([
      framework.name,
      seconds(a),
      seconds(b),
      `${b - a >= 0 ? '+' : ''}${((b - a) / 1000).toFixed(2)} s`,
      `${(((b - a) / a) * 100).toFixed(1)}%`,
    ]);
  } finally {
    framework.cleanup?.(dir);
    rmSync(join(dir, specFile), { force: true });
  }
}

const header = ['Framework', 'Without Lumyn', 'With Lumyn', 'Difference', 'Overhead'];
const widths = header.map((title, i) => Math.max(title.length, ...rows.map((row) => row[i].length)));
const line = (cells) => `| ${cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ')} |`;
console.log(`\nMedian of ${runs} runs each way${extra > 0 ? `, with ${extra} extra tests in each suite` : ''}:\n`);
console.log(line(header));
console.log(`| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`);
for (const row of rows) console.log(line(row));
