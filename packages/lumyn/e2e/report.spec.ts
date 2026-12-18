import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
// The built package, as published: the report must work with the code and the template people install.
import { ResultsWriter, SCHEMA_VERSION, stableId, writeReport } from '../dist/index.js';
import { PNG, attempt, makeTest, watchErrors } from './helpers';

/**
 * A tiny rrweb recording, written by hand: a page with a heading, whose text changes after 120 ms. Event types: 4 is
 * the size and address of the page, 2 a snapshot of it, 3 a change (source 0: the DOM). Node types: 0 document,
 * 1 doctype, 2 element, 3 text.
 */
function recording(start: number) {
  const element = (id: number, tagName: string, childNodes: unknown[], attributes = {}) => ({
    type: 2,
    tagName,
    attributes,
    childNodes,
    id,
  });
  const heading = element(6, 'h1', [{ type: 3, textContent: 'Total: 26.3', id: 7 }], { id: 'total' });
  const html = element(3, 'html', [element(4, 'head', []), element(5, 'body', [heading])]);
  const node = { type: 0, childNodes: [{ type: 1, name: 'html', publicId: '', systemId: '', id: 2 }, html], id: 1 };
  const change = (value: string) => ({ source: 0, texts: [{ id: 7, value }], attributes: [], removes: [], adds: [] });
  return [
    { type: 4, timestamp: start, data: { href: 'http://localhost:3000/cart', width: 800, height: 400 } },
    { type: 2, timestamp: start + 1, data: { node, initialOffset: { left: 0, top: 0 } } },
    { type: 3, timestamp: start + 120, data: change('Total: 27.1') },
    { type: 3, timestamp: start + 300, data: change('Total: 27.1 (final)') },
  ];
}

/**
 * Three runs of a small suite, so the report has history: the cart test passes, then fails, then fails again with the
 * same error. Returns the `file://` URL of the report of the last run.
 */
function generateReport(): { url: string; failedId: string } {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const out = join(root, 'my report (final)'); // spaces and parentheses: paths people really have
  let failedId = '';

  for (const [runId, startedAt, total] of [
    ['run-1', 1_800_000_000_000, undefined],
    ['run-2', 1_800_000_600_000, '26.3'],
    ['run-3', 1_800_001_200_000, '27.1'],
  ] as const) {
    const results = join(root, runId);
    const writer = new ResultsWriter(results);
    writer.prepare();
    const shot = join(root, 'failure.png');
    writeFileSync(shot, PNG);
    const failing = makeTest('cart.cy.js', 'calculates the cart total', {
      status: total ? 'failed' : 'passed',
      tags: ['smoke'],
      links: [
        { type: 'issue', url: 'https://tracker.example.com/SHOP-12' },
        { type: 'tms', url: 'SHOP-77' },
        { type: 'link', url: 'javascript:alert(1)', name: 'Notes' },
      ],
      attempts: [
        !total
          ? attempt()
          : attempt({
              status: 'failed',
              error: {
                name: 'AssertionError',
                message: `expected ${total} to equal 25.4 </script><b>not html</b>`,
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
              // A warning (not an error: the likely cause must stay the assertion) logged before the failed step.
              console: [
                {
                  level: 'warn',
                  source: 'app',
                  message: 'Price service answered slowly',
                  timestamp: 1_800_000_600_050,
                },
              ],
              // Requests around the warning. A 404 does not change the likely cause; a 5xx would.
              requests: [
                {
                  method: 'GET',
                  url: 'https://api.shop.test/cart?user=ana',
                  type: 'fetch',
                  status: 200,
                  startedAt: 1_800_000_600_020,
                  durationMs: 35,
                },
                {
                  method: 'POST',
                  url: 'https://api.shop.test/coupon',
                  type: 'xhr',
                  status: 404,
                  startedAt: 1_800_000_600_070,
                  durationMs: 12,
                  stubbed: true,
                },
              ],
              screenshots: [writer.copyAttachment(shot, 'cart.cy.js', { name: 'failure' })!],
              // A recording of the page: the total shows 26.3, then changes to 27.1 before the step fails.
              replay: writer.writeReplay(recording(1_800_000_600_000), 'cart.cy.js'),
            }),
      ],
    });
    failedId = failing.id;
    // A passing test with a fixed wait and a selector that depends on position: the bad practice detector flags them.
    const step = (id: string, name: string, message: string) =>
      ({ id, name, message, state: 'passed', kind: 'parent', startedAt, durationMs: 300 }) as const;
    const addsProduct = makeTest('cart.cy.js', 'adds a product', {
      attempts: [attempt({ steps: [step('w1', 'wait', '300'), step('g1', 'get', '#cart li:nth-child(2)')] })],
    });
    const specs = [
      { path: 'cart.cy.js', tests: [failing, addsProduct] },
      { path: 'login.cy.js', tests: [makeTest('login.cy.js', 'signs in', { flaky: runId === 'run-3' })] },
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
      environment: {
        framework: { name: 'cypress', version: '16.5.0' },
        browser: { name: 'chrome' },
        ci: { provider: 'GitHub Actions', branch: 'main', buildUrl: `https://ci.example.com/builds/${runId}` },
      },
    });
    writeReport({
      resultsDir: results,
      outDir: out,
      history: { storage: 'local', path: join(root, 'history.json') },
      // The flaky test is in quarantine: it counts for nothing, so the score is the failed and the passed test.
      quarantine: [
        { file: 'login.cy.js', test: 'Shop › signs in', reason: 'Login is flaky on the test server', kind: 'test' },
      ],
    });
  }
  return { url: pathToFileURL(join(out, 'index.html')).href, failedId };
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
  await expect(page.getByTestId('compare-with')).toBeVisible();
  expect(errors).toEqual([]);
});

test('says at the top whether the run is ready for release, and why', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  // The answer and the score at the top of the report, the reasons in the overview.
  const verdict = page.getByTestId('release-verdict');
  const summary = page.getByTestId('executive-summary');
  // One failed test and one passed, and the flaky one in quarantine does not count: (0 + 1) / 2 = 50.
  await expect(verdict.getByRole('heading', { level: 2 })).toHaveText('Not ready for release');
  await expect(verdict).toContainText('50/100');
  await expect(summary).toContainText('Health score 50 is below 80');
  await expect(summary).toContainText('1 other test failed');
  // The score is explained inside the report; the README keeps the full rules.
  await verdict.getByText('How is it calculated?').click();
  await expect(verdict).toContainText('each severity counts twice as much');
  await expect(verdict.getByRole('link', { name: 'All the rules' })).toHaveAttribute(
    'href',
    /README\.md#health-score-and-quality-gates$/,
  );
  expect(errors).toEqual([]);
});

test('compares the run with an older one picked by the reader', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  const compareWith = page.getByTestId('compare-with');
  const list = page.getByRole('complementary'); // the test list
  const changes = page.getByTestId('run-changes');
  const newFailures = changes.getByRole('button', { name: /New failures/ });
  const stillFailing = changes.getByRole('button', { name: /Still failing/ });

  // By default, the last run: the cart test was already failing there. Only what changed is listed.
  await expect(compareWith.locator('option:checked')).toContainText('Last run');
  await expect(stillFailing).toContainText('1');
  await expect(newFailures).toHaveCount(0);
  await expect(changes).toContainText('No new failures');
  await expect(list.getByText('new failure', { exact: true })).toHaveCount(0);

  // The first run, when the cart test still passed: now it is a new failure, in the overview and in the test list.
  await compareWith.selectOption({ index: 1 });
  await expect(newFailures).toContainText('1');
  await expect(stillFailing).toHaveCount(0);
  await expect(list.getByText('new failure', { exact: true })).toHaveCount(1);
  await newFailures.click();
  await expect(list.getByRole('button', { name: /calculates the cart total/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /signs in/ })).toHaveCount(0);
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
  // Links of the test: only an http(s) address is followed, anything else is shown as text.
  await expect(detail.getByRole('link', { name: 'tracker.example.com/SHOP-12' })).toHaveAttribute(
    'href',
    'https://tracker.example.com/SHOP-12',
  );
  await expect(detail.getByTestId('test-link-text')).toHaveText(['SHOP-77', 'Notes']);
  await expect(detail.getByRole('link', { name: /SHOP-77|Notes/ })).toHaveCount(0);
  const screenshot = detail.locator('img').first();
  // Screenshots load lazily and sit below the error, so the reader scrolls to them.
  await screenshot.scrollIntoViewIfNeeded();
  await expect(screenshot).toBeVisible();
  // Visible comes before loaded: wait for the image itself (Firefox in CI was once a moment behind).
  await expect
    .poll(() => screenshot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  expect(errors).toEqual([]);
});

test('compares a test with its last runs inside the report', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  // The table of the last runs is closed at first: the squares give the short answer.
  const rows = page.getByTestId('test-timeline').getByRole('listitem');
  await expect(rows).toHaveCount(0);
  await page.getByRole('button', { name: 'Last runs of this test' }).click();
  await expect(rows).toHaveCount(3);
  // Newest first: failing again with the same error (the number differs), a new error before that, passing at first.
  await expect(rows.nth(0)).toContainText('expected 27.1 to equal 25.4');
  await expect(rows.nth(0)).toContainText('same error as the run before');
  await expect(rows.nth(0)).toContainText('this run');
  await expect(rows.nth(1)).toContainText('expected 26.3 to equal 25.4');
  await expect(rows.nth(1)).toContainText('new error');
  await expect(rows.nth(2)).toContainText('Passed');
  // Past runs link to their CI build, where the full report of that day is kept.
  await expect(rows.nth(1).getByRole('link')).toHaveAttribute('href', 'https://ci.example.com/builds/run-2');
  await expect(rows.nth(0).getByRole('link')).toHaveCount(0);

  // The overview links to the build of the run it compares with: the last one at first.
  await page.getByRole('button', { name: 'Back to overview' }).click();
  await expect(page.getByTestId('compared-build')).toHaveAttribute('href', 'https://ci.example.com/builds/run-2');
  expect(errors).toEqual([]);
});

test('picks the run to compare with by clicking it in the trend', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  const insights = page.getByRole('tab', { name: 'Insights' });
  await insights.click();
  await expect(page.getByText('Click a past run to compare this one with it')).toBeVisible();
  // Two past runs can be picked; the current one is not a button.
  const pastRuns = page.getByRole('button', { name: /Compare with this run/ });
  await expect(pastRuns).toHaveCount(2);
  await expect(pastRuns.nth(1)).toHaveAttribute('aria-pressed', 'true');

  // The first run, when the cart test still passed. The click goes back to the first tab, where the menu, the
  // counts and the build link follow it.
  await pastRuns.nth(0).click();
  await expect(page.getByRole('tab', { name: /Overview/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('compare-with').locator('option:checked')).not.toContainText('Last run');
  await expect(page.getByRole('button', { name: /New failures/ })).toContainText('1');
  await expect(page.getByTestId('compared-build')).toHaveAttribute('href', 'https://ci.example.com/builds/run-1');
  await insights.click();
  await expect(pastRuns.nth(0)).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('keeps the filter menus behind a button until they are asked for', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  const list = page.getByRole('complementary'); // the test list
  const toggle = page.getByTestId('filters-toggle');
  await expect(page.getByTestId('filters')).toHaveCount(0);
  await toggle.click();
  await expect(page.getByTestId('filters').getByRole('combobox').first()).toBeVisible();
  await toggle.click();
  await expect(page.getByTestId('filters')).toHaveCount(0);

  // A filter set from the overview opens the menus, so the reader sees what narrows the list.
  await page.getByRole('button', { name: /^Assertion failed 1/ }).click();
  await expect(page.getByTestId('filters').locator('option:checked', { hasText: 'Assertion failed' })).toHaveCount(1);
  await expect(toggle).toContainText('1');
  await expect(list.getByRole('button', { name: /signs in/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(list.getByRole('button', { name: /signs in/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('splits the run into three tabs, and a link opens one of them', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  const main = page.getByRole('main');
  const tab = (name: string | RegExp) => page.getByRole('tab', { name });
  // The first tab: the verdict and the failures, with their number on the tab.
  await expect(tab(/Overview/)).toHaveAttribute('aria-selected', 'true');
  await expect(tab(/Overview/)).toContainText('1');
  await expect(page.getByTestId('executive-summary')).toBeVisible();
  await expect(main.getByText('Failures at a glance')).toBeVisible();
  await expect(main.getByText('Slowest tests')).toHaveCount(0);

  // The second: the run next to the ones before it, and the rankings.
  await tab('Insights').click();
  await expect(page).toHaveURL(/#\/insights$/);
  await expect(main.getByText('Pass rate over the last runs')).toBeVisible();
  await expect(main.getByText('Slowest tests')).toBeVisible();
  await expect(page.getByTestId('practices-overview')).toBeVisible();
  await expect(page.getByTestId('executive-summary')).toHaveCount(0);

  // A test opened from a tab comes back to that tab.
  await page
    .getByTestId('practices-overview')
    .getByRole('button', { name: /adds a product/ })
    .click();
  await page.getByRole('button', { name: 'Back to overview' }).click();
  await expect(tab('Insights')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/#\/insights$/);

  // The third: the spec files and the environment. Its link opens it directly.
  await page.goto(`${report.url}#/run`);
  await page.reload();
  await expect(tab('Run')).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByText('login.cy.js')).toBeVisible();
  await expect(main.getByText('GitHub Actions')).toBeVisible();

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(tab('Análises')).toBeVisible();
  await page.getByRole('button', { name: 'en', exact: true }).click();
  expect(errors).toEqual([]);
});

test('suggests a likely cause and a fix found by rules, saying there is no AI', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  const analysis = page.getByTestId('failure-analysis');
  await expect(analysis).toContainText('Likely cause');
  // The error is a different value; the history says since when it fails.
  await expect(analysis.locator('[data-rule="wrong-value"]')).toContainText('different from what the test expected');
  await expect(analysis.locator('[data-rule="wrong-value"]')).toContainText('Suggested fix:');
  await expect(analysis.locator('[data-rule="failing-since"]')).toContainText('It has failed in the last 2 runs');
  await expect(analysis.getByRole('link', { name: 'Suggested by automatic rules, no AI' })).toHaveAttribute(
    'href',
    /README\.md#likely-cause-and-suggested-fix$/,
  );

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(analysis).toContainText('Causa provável');
  await expect(analysis.getByRole('link', { name: 'Sugerido por regras automáticas, sem IA' })).toBeVisible();
  await page.getByRole('button', { name: 'en', exact: true }).click();
  expect(errors).toEqual([]);
});

test('shows steps, requests, console and screenshots of a test in one timeline, with filters', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  const timeline = page.getByTestId('attempt-timeline');
  const rows = timeline.locator('li');
  // In the order it happened: a request, the warning, another request, the step that failed, then the screenshot
  // (it has no time, so it is last).
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText('GET200https://api.shop.test/cart?user=ana');
  await expect(rows.nth(1)).toContainText('Price service answered slowly');
  await expect(rows.nth(2)).toContainText('POST404https://api.shop.test/coupon');
  await expect(rows.nth(2)).toContainText('answered by the test');
  await expect(rows.nth(3)).toContainText('#total');
  await expect(rows.nth(4)).toContainText('failure');
  await expect(rows.nth(0)).toHaveAttribute('data-kind', 'request');
  await expect(rows.nth(1)).toHaveAttribute('data-kind', 'console');
  await expect(rows.nth(4).locator('img')).toBeVisible();

  // Each kind can be hidden.
  await timeline.getByRole('button', { name: /^Console/ }).click();
  await expect(rows).toHaveCount(4);
  await expect(timeline).not.toContainText('Price service answered slowly');
  await timeline.getByRole('button', { name: /^Steps/ }).click();
  await timeline.getByRole('button', { name: /^Screenshots/ }).click();
  await expect(rows).toHaveCount(2);
  await timeline.getByRole('button', { name: /^Requests/ }).click();
  await expect(timeline).toContainText('Nothing to show with these filters.');
  await timeline.getByRole('button', { name: /^Console/ }).click();
  await expect(rows).toHaveCount(1);

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Linha do tempo/ })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /^Requisições/ })).toBeVisible();
  await page.getByRole('button', { name: 'en', exact: true }).click();
  expect(errors).toEqual([]);
});

test('plays the replay of a failed attempt inside the report, step by step', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  const player = page.getByTestId('replay-player');
  const recorded = player.frameLocator('iframe').locator('#total');
  // Nothing loads until the reader asks for it.
  await expect(player).toHaveAttribute('data-state', 'idle');
  // One click loads it and plays it, from the start of the step that failed (100 ms in) to the end.
  await player.getByRole('button', { name: 'Play the replay' }).click();
  await expect(player).toHaveAttribute('data-state', 'ready');
  await expect(recorded).toHaveText('Total: 27.1 (final)');
  await expect(page.getByTestId('replay-time')).toHaveText('300 ms / 300 ms');

  // A row of the timeline takes the replay to its moment: the first request ended at 55 ms.
  const timeline = page.getByTestId('attempt-timeline');
  await timeline.locator('li').first().getByRole('button', { name: 'Show this moment in the replay' }).click();
  await expect(recorded).toHaveText('Total: 26.3');
  await expect(timeline.locator('li[data-active]')).toContainText('/cart?user=ana');

  // "Next step" goes to the end of the step that failed (140 ms in), after the total changed.
  await player.getByRole('button', { name: 'Next step' }).click();
  await expect(recorded).toHaveText('Total: 27.1');
  await expect(page.getByTestId('replay-time')).toHaveText('140 ms / 300 ms');
  await expect(timeline.locator('li[data-active]')).toContainText('#total');

  // Playing reaches the end.
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(recorded).toHaveText('Total: 27.1 (final)');
  await expect(page.getByTestId('replay-time')).toHaveText('300 ms / 300 ms');
  expect(errors).toEqual([]);
});

test('opens a link to a moment of the replay and a link to a step', async ({ page }) => {
  const errors = watchErrors(page);
  // A moment: the replay loads by itself and stops there.
  await page.goto(`${report.url}#/test/${report.failedId}?attempt=1&t=200`);
  const player = page.getByTestId('replay-player');
  await expect(player).toHaveAttribute('data-state', 'ready');
  await expect(player.frameLocator('iframe').locator('#total')).toHaveText('Total: 27.1');
  await expect(page.getByTestId('replay-time')).toHaveText('200 ms / 300 ms');

  // The last moment shows the last change of the recording, which happened right there.
  await page.goto(`${report.url}#/test/${report.failedId}?attempt=1&t=300`);
  await expect(player.frameLocator('iframe').locator('#total')).toHaveText('Total: 27.1 (final)');
  await expect(page.getByTestId('replay-time')).toHaveText('300 ms / 300 ms');

  // A step: the timeline shows it outlined. The replay stays unloaded.
  await page.goto(`${report.url}#/test/${report.failedId}?attempt=1&step=1`);
  await expect(page.getByTestId('attempt-timeline').locator('li[data-linked]')).toContainText('#total');
  await expect(page.getByTestId('replay-player')).toHaveAttribute('data-state', 'idle');

  // The buttons give those links.
  const stepLink = page.getByTestId('attempt-timeline').getByRole('button', { name: 'Copy a link to step 1' });
  await expect(stepLink).toHaveCount(1);
  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reproduzir o replay' })).toBeVisible();
  await page.getByRole('button', { name: 'en', exact: true }).click();
  expect(errors).toEqual([]);
});

test('points out test practices to review, from the insights to the test, saying there is no AI', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/insights`);
  const overview = page.getByTestId('practices-overview');
  await expect(overview).toContainText('Test practices to review');
  await overview.getByRole('button', { name: /adds a product/ }).click();

  const practices = page.getByTestId('test-practices');
  await expect(practices.locator('[data-rule="fixed-wait"]')).toContainText('waits a fixed time of 300 ms');
  await expect(practices.locator('[data-rule="brittle-selector"]')).toContainText(
    '#cart li:nth-child(2) picks an element by its position',
  );
  await expect(practices.locator('[data-rule="brittle-selector"]')).toContainText('Suggested fix:');
  await expect(practices.getByRole('link', { name: 'Found by automatic rules over the steps, no AI' })).toHaveAttribute(
    'href',
    /README\.md#test-practices-to-review$/,
  );

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(practices).toContainText('Práticas de teste para revisar');
  await expect(practices.locator('[data-rule="fixed-wait"]')).toContainText('espera um tempo fixo de 300 ms');
  await page.getByRole('button', { name: 'en', exact: true }).click();
  expect(errors).toEqual([]);
});

test('hands the failures to an AI assistant: a copy button and failures.md next to the report', async ({ page }) => {
  const errors = watchErrors(page);
  const failures = readFileSync(join(dirname(fileURLToPath(report.url)), 'failures.md'), 'utf8');
  expect(failures).toContain('## 1. Shop › calculates the cart total');
  expect(failures).toContain('expected 27.1 to equal 25.4');
  expect(failures).toContain('### Likely cause (automatic rules, no AI)');
  expect(failures).toContain('### Requests that failed');
  expect(failures).toContain('- POST `https://api.shop.test/coupon`: 404, answered by the test itself');

  await page.goto(report.url);
  await page.getByTestId('copy-all-for-ai').click();
  await expect(page.getByTestId('copy-all-for-ai')).toContainText('Copied!');

  await page.goto(`${report.url}#/test/${report.failedId}`);
  await page.getByTestId('copy-for-ai').click();
  await expect(page.getByTestId('copy-for-ai')).toContainText('Copied!');
  expect(errors).toEqual([]);
});

test('shows a test in quarantine with its reason, and gives the entry to quarantine another', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(report.url);
  const list = page.getByRole('complementary'); // the test list
  await list.getByRole('button', { name: 'Quarantine', exact: true }).click();
  await expect(list.getByRole('button', { name: /calculates the cart total/ })).toHaveCount(0);
  await expect(list.getByTestId('quarantine-badge')).toHaveCount(1);
  await list.getByRole('button', { name: /signs in/ }).click();

  const panel = page.getByTestId('quarantine-panel');
  await expect(panel).toContainText('In quarantine');
  await expect(panel).toContainText('Login is flaky on the test server');
  await expect(panel).toContainText('Problem in the test');
  // A test already in quarantine needs no entry.
  await expect(page.getByTestId('copy-quarantine')).toHaveCount(0);

  await page.goto(`${report.url}#/test/${report.failedId}`);
  await expect(page.getByTestId('quarantine-panel')).toHaveCount(0);
  await page.getByTestId('copy-quarantine').click();
  await expect(page.getByTestId('copy-quarantine')).toContainText('Copied!');
  expect(errors).toEqual([]);
});

test('tells a screen reader what the eye sees in a failed test', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${report.url}#/test/${report.failedId}`);
  const main = page.getByRole('main');
  // Named regions to jump to: the verdict, the list of tests, the details.
  await expect(page.getByRole('region', { name: 'Not ready for release' })).toBeVisible();
  const list = page.getByRole('complementary', { name: 'Tests' });
  await expect(list.getByRole('button', { name: /cart\.cy\.js.*1 failed of 2 tests/ })).toBeVisible();
  // Moving by headings goes from the test to its error, then to the likely cause.
  const headings = await main.getByRole('heading', { level: 3 }).allTextContents();
  expect(headings.slice(0, 2)).toEqual(['Error', 'Likely cause']);
  // The past results in words, the failed step said so, and buttons that tell their rows apart.
  await expect(main.getByRole('img', { name: '1 passed, 2 failed, in the last 3 runs' })).toBeAttached();
  const timeline = page.getByTestId('attempt-timeline');
  await expect(timeline.locator('li[data-kind="step"]').filter({ hasText: '#total' })).toContainText('Failed:');
  await expect(timeline.getByRole('button', { name: 'Show step 1 in the replay' })).toBeAttached();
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
