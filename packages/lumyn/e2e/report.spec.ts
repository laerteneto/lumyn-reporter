import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
// The built package, as published: the report must work with the code and the template people install.
import {
  ResultsWriter,
  SCHEMA_VERSION,
  stableId,
  writeReport,
  type LumynAttempt,
  type LumynTest,
} from '../dist/index.js';

// A 1×1 PNG: enough to check that attachments load from the folder next to the report.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const attempt = (overrides: Partial<LumynAttempt> = {}): LumynAttempt => ({
  index: 0,
  status: 'passed',
  startedAt: 1_800_000_000_000,
  durationMs: 1_200,
  steps: [],
  screenshots: [],
  ...overrides,
});

function makeTest(spec: string, title: string, overrides: Partial<LumynTest> = {}): LumynTest {
  const titlePath = ['Shop', title];
  return {
    id: stableId(spec, ...titlePath),
    title,
    titlePath,
    fullTitle: titlePath.join(' › '),
    status: 'passed',
    flaky: false,
    durationMs: 1_200,
    tags: [],
    attempts: [attempt()],
    ...overrides,
  };
}

/** Two runs of a small suite, so the report also has history. Returns the `file://` URL of the report. */
function generateReport(): { url: string; failedId: string } {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const out = join(root, 'my report (final)'); // spaces and parentheses: paths people really have
  let failedId = '';

  for (const [runId, startedAt] of [
    ['run-1', 1_800_000_000_000],
    ['run-2', 1_800_000_600_000],
  ] as const) {
    const results = join(root, runId);
    const writer = new ResultsWriter(results);
    writer.prepare();
    const shot = join(root, 'failure.png');
    writeFileSync(shot, PNG);
    const failing = makeTest('cart.cy.js', 'calculates the cart total', {
      status: runId === 'run-1' ? 'passed' : 'failed',
      tags: ['smoke'],
      attempts: [
        runId === 'run-1'
          ? attempt()
          : attempt({
              status: 'failed',
              error: {
                name: 'AssertionError',
                message: 'expected 27.1 to equal 25.4 </script><b>not html</b>',
                codeFrame: { frame: '> 11 |   expect(total).to.equal(25.4);', file: 'cart.cy.js', line: 11, column: 3 },
              },
              steps: [
                {
                  id: 's1',
                  name: 'get',
                  message: '#total',
                  state: 'failed',
                  kind: 'parent',
                  startedAt: 1_800_000_600_100,
                  durationMs: 40,
                },
              ],
              screenshots: [writer.copyAttachment(shot, 'cart.cy.js', { name: 'failure' })!],
            }),
      ],
    });
    failedId = failing.id;
    const specs = [
      { path: 'cart.cy.js', tests: [failing, makeTest('cart.cy.js', 'adds a product')] },
      { path: 'login.cy.js', tests: [makeTest('login.cy.js', 'signs in', { flaky: runId === 'run-2' })] },
    ];
    for (const spec of specs) {
      writer.writeSpec({
        schemaVersion: SCHEMA_VERSION,
        id: stableId(spec.path),
        runId,
        relativePath: spec.path,
        name: spec.path,
        startedAt,
        durationMs: 5_000,
        tests: spec.tests,
      });
    }
    writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId,
      title: 'Shop E2E',
      startedAt,
      finishedAt: startedAt + 10_000,
      environment: { framework: { name: 'cypress', version: '16.5.0' }, browser: { name: 'chrome' } },
    });
    writeReport({ resultsDir: results, outDir: out, history: { storage: 'local', path: join(root, 'history.json') } });
  }
  return { url: pathToFileURL(join(out, 'index.html')).href, failedId };
}

/** Fails the test on any script error or console error: a report that opens with errors is a broken report. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

let report: { url: string; failedId: string };
test.beforeAll(() => {
  report = generateReport();
});

test('opens from disk and shows the run', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  await expect(page).toHaveTitle('Shop E2E · Lumyn');
  await expect(page.getByText('cart.cy.js').first()).toBeVisible();
  await expect(page.getByText('calculates the cart total').first()).toBeVisible();
  await expect(page.getByText('Since the last run')).toBeVisible();
  expect(errors).toEqual([]);
});

test('shows why a test failed, with its screenshot loaded from the attachments folder', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  await page
    .getByRole('button', { name: /calculates the cart total/ })
    .first()
    .click();
  const detail = page.getByRole('main');
  // The message is shown as text: markup inside an error must never be interpreted.
  await expect(detail.getByText('expected 27.1 to equal 25.4 </script><b>not html</b>').first()).toBeVisible();
  await expect(detail.getByText('expect(total).to.equal(25.4);')).toBeVisible();
  await expect(detail.getByText('#total').first()).toBeVisible();
  const screenshot = detail.locator('img').first();
  await expect(screenshot).toBeVisible();
  expect(await screenshot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(errors).toEqual([]);
});

test('opens a test from a link, searches and switches language', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  await expect(page.getByRole('main').getByText('AssertionError').first()).toBeVisible();

  await page.getByPlaceholder('Search tests, specs, tags, errors…').fill('signs in');
  await expect(page.getByRole('button', { name: /signs in/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /adds a product/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(page.getByPlaceholder('Buscar testes, specs, tags, erros…')).toBeVisible();
  expect(errors).toEqual([]);
});
