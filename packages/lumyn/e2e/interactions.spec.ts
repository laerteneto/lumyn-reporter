import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
// The built package, as published: the report must work with the code and the template people install.
import { ResultsWriter, SCHEMA_VERSION, stableId, writeReport, type LumynTest } from '../dist/index.js';
import { PNG, attempt, lowContrastText, makeTest, watchErrors } from './helpers';

/**
 * What a reader does with the report besides reading it: filter, search, move with the keyboard, switch theme and
 * language, open the parts of a test. `report.spec.ts` covers what each feature shows; this file covers the controls.
 */

interface Run {
  runId: string;
  startedAt: number;
  framework: string;
  browser?: string;
  specs: Array<{ path: string; tests: LumynTest[] }>;
}

function writeRun(dir: string, run: Run) {
  const writer = new ResultsWriter(dir);
  for (const spec of run.specs) {
    writer.writeSpec({
      schemaVersion: SCHEMA_VERSION,
      id: stableId(spec.path),
      runId: run.runId,
      relativePath: spec.path,
      name: spec.path,
      startedAt: run.startedAt,
      durationMs: 5_000,
      tests: spec.tests,
    });
  }
  writer.writeRun({
    schemaVersion: SCHEMA_VERSION,
    runId: run.runId,
    title: 'Shop E2E',
    startedAt: run.startedAt,
    finishedAt: run.startedAt + 10_000,
    environment: {
      framework: { name: run.framework, version: '1.0.0' },
      browser: run.browser ? { name: run.browser } : undefined,
    },
  });
}

const failed = (message: string, overrides = {}) =>
  attempt({ status: 'failed', error: { name: 'AssertionError', message }, ...overrides });

/**
 * A suite with every kind of result, in two runs: the payment test passed in the first one and fails in the second.
 * Six tests: three passed (one of them flaky), two failed, one skipped.
 */
function suiteReport(): { url: string; totalId: string } {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const out = join(root, 'report');
  let totalId = '';

  for (const [runId, startedAt, last] of [
    ['run-1', 1_800_000_000_000, false],
    ['run-2', 1_800_000_600_000, true],
  ] as const) {
    const results = join(root, runId);
    const writer = new ResultsWriter(results);
    writer.prepare();
    const shot = join(root, 'failure.png');
    writeFileSync(shot, PNG);

    const total = makeTest('cart.cy.js', 'calculates the cart total', {
      status: 'failed',
      tags: ['checkout'],
      severity: 'critical',
      owner: 'Ana Souza',
      description: 'The total must be the sum of every item.',
      links: [{ type: 'issue', url: 'https://github.com/example/shop/issues/7', name: 'SHOP-7' }],
      parameters: [{ name: 'currency', value: 'EUR' }],
      epic: 'Shop',
      feature: 'Cart',
      attempts: [
        failed('expected 20.1 to equal 25.4'),
        failed('expected 27.1 to equal 25.4', {
          index: 1,
          error: {
            name: 'AssertionError',
            message: 'expected 27.1 to equal 25.4',
            stack: 'AssertionError: expected 27.1 to equal 25.4\n    at Context.eval (cart.cy.js:11:3)',
          },
          screenshots: [writer.copyAttachment(shot, 'cart.cy.js', { name: 'the cart when it failed' })!],
          attachments: [writer.writeAttachment('{"items":2}', 'cart', 'application/json', 'cart.cy.js')],
        }),
      ],
    });
    totalId = total.id;
    const specs = [
      {
        path: 'cart.cy.js',
        tests: [
          makeTest('cart.cy.js', 'adds a product', {
            tags: ['smoke'],
            severity: 'normal',
            epic: 'Shop',
            feature: 'Cart',
          }),
          total,
          makeTest('cart.cy.js', 'pays with a saved card', {
            tags: ['checkout'],
            severity: 'blocker',
            epic: 'Shop',
            feature: 'Checkout',
            ...(last
              ? {
                  status: 'failed' as const,
                  attempts: [
                    failed('Timed out retrying after 4000ms: Expected to find element: `#pay`, but never found it.'),
                  ],
                }
              : {}),
          }),
        ],
      },
      {
        path: 'login.cy.js',
        tests: [
          makeTest('login.cy.js', 'signs in', {
            tags: ['auth', 'smoke'],
            feature: 'Login',
            flaky: true,
            attempts: [failed("expected 'Lumyn Store' to equal 'Lumyn Shop'"), attempt({ index: 1 })],
          }),
          makeTest('login.cy.js', 'resets the password', { status: 'skipped', durationMs: 0, attempts: [] }),
          makeTest('login.cy.js', 'logs out', { tags: ['auth'], feature: 'Login' }),
        ],
      },
    ];
    writeRun(results, { runId, startedAt, framework: 'cypress', browser: 'chrome', specs });
    writeReport({
      resultsDir: results,
      outDir: out,
      history: { storage: 'local', path: join(root, 'history.json') },
      quarantine: false,
    });
  }
  return { url: pathToFileURL(join(out, 'index.html')).href, totalId };
}

/** The same Cypress suite on two browsers, failing on Firefox only, merged with a Jest suite. */
function mergedReport(): string {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const total = (status: 'passed' | 'failed') =>
    makeTest('tests/cart.cy.js', 'calculates the cart total', {
      status,
      severity: 'critical',
      attempts: [status === 'failed' ? failed('expected 27.1 to equal 25.4') : attempt()],
    });
  const runs: Run[] = [
    // Written in another order than the one the report shows.
    {
      runId: 'jest',
      startedAt: 1_800_000_000_000,
      framework: 'jest',
      specs: [{ path: 'tests/cart.test.js', tests: [makeTest('tests/cart.test.js', 'adds the prices')] }],
    },
    {
      runId: 'firefox',
      startedAt: 1_800_000_000_000,
      framework: 'cypress',
      browser: 'firefox',
      specs: [{ path: 'tests/cart.cy.js', tests: [total('failed')] }],
    },
    {
      runId: 'chrome',
      startedAt: 1_800_000_000_000,
      framework: 'cypress',
      browser: 'chrome',
      specs: [{ path: 'tests/cart.cy.js', tests: [total('passed')] }],
    },
  ];
  for (const run of runs) writeRun(join(root, run.runId), run);
  const out = join(root, 'report');
  writeReport({ resultsDir: runs.map((run) => join(root, run.runId)), outDir: out, history: false, quarantine: false });
  return pathToFileURL(join(out, 'index.html')).href;
}

/** A first run where everything passed: no failures, no history. */
function cleanReport(): string {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const specs = [{ path: 'cart.cy.js', tests: [makeTest('cart.cy.js', 'adds a product', { tags: ['smoke'] })] }];
  writeRun(join(root, 'run'), { runId: 'run', startedAt: 1_800_000_000_000, framework: 'cypress', specs });
  const out = join(root, 'report');
  writeReport({ resultsDir: join(root, 'run'), outDir: out, history: false, quarantine: false });
  return pathToFileURL(join(out, 'index.html')).href;
}

/**
 * Two runs where one failure is in quarantine (a known product bug) and another is not: both fail in both runs, so
 * the comparison says "still failing" for the two of them.
 */
function quarantineReport(): string {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-'));
  const out = join(root, 'report');
  const day = 24 * 60 * 60 * 1000;
  for (const [runId, startedAt] of [
    ['run-1', Date.now() - 3 * day],
    ['run-2', Date.now() - 2 * day],
  ] as const) {
    const specs = [
      {
        path: 'cart.cy.js',
        tests: [
          makeTest('cart.cy.js', 'adds a product'),
          makeTest('cart.cy.js', 'calculates the cart total', {
            status: 'failed',
            attempts: [failed('expected 27.1 to equal 25.4')],
          }),
        ],
      },
      {
        path: 'admin.cy.js',
        tests: [
          makeTest('admin.cy.js', 'lists users', {
            status: 'failed',
            attempts: [
              failed(
                'Timed out retrying after 4000ms: Expected to find element: `#users`, but never found it.\n\nBecause this error occurred during a `before each` hook we are skipping the remaining tests in the current suite: `Shop`',
              ),
            ],
          }),
          makeTest('admin.cy.js', 'removes a user', { status: 'skipped', durationMs: 0, attempts: [] }),
        ],
      },
    ];
    writeRun(join(root, runId), { runId, startedAt, framework: 'cypress', browser: 'chrome', specs });
    writeReport({
      resultsDir: join(root, runId),
      outDir: out,
      history: { storage: 'local', path: join(root, 'history.json') },
      quarantine: [{ file: 'admin.cy.js', test: 'Shop › lists users', reason: 'Admin API bug', kind: 'product' }],
    });
  }
  return pathToFileURL(join(out, 'index.html')).href;
}

/** Thirty failed tests, for the limits of the printed summary. */
function manyFailuresReport(): string {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-ui-many-'));
  const tests = Array.from({ length: 30 }, (_, i) =>
    makeTest('many.cy.js', `failure ${i + 1}`, {
      status: 'failed',
      severity: i === 29 ? 'blocker' : 'normal',
      attempts: [failed(`expected ${i} to equal 25.4`)],
    }),
  );
  const run = { runId: 'many', startedAt: 1_800_000_000_000, framework: 'cypress', browser: 'chrome' };
  writeRun(join(root, 'results'), { ...run, specs: [{ path: 'many.cy.js', tests }] });
  writeReport({ resultsDir: join(root, 'results'), outDir: join(root, 'report'), history: false });
  return pathToFileURL(join(root, 'report', 'index.html')).href;
}

let suite: { url: string; totalId: string };
let merged: string;
let clean: string;
let quarantined: string;
let manyFailures: string;
test.beforeAll(() => {
  suite = suiteReport();
  merged = mergedReport();
  clean = cleanReport();
  quarantined = quarantineReport();
  manyFailures = manyFailuresReport();
});

/** The test list on the left, and the tests shown in it. */
const list = (page: Page) => page.getByRole('complementary');
const TITLES = [
  'adds a product',
  'calculates the cart total',
  'pays with a saved card',
  'signs in',
  'resets the password',
  'logs out',
];
/** Checks that the list shows exactly these tests of the suite. */
async function expectListed(page: Page, titles: string[]) {
  for (const title of TITLES) {
    await expect(list(page).getByRole('button', { name: new RegExp(title) })).toHaveCount(
      titles.includes(title) ? 1 : 0,
    );
  }
}
/** A filter menu, found by the option it starts on. */
const menu = (page: Page, all: string) =>
  page
    .getByTestId('filters')
    .locator('select')
    .filter({ has: page.locator('option', { hasText: all }) });

test('filters the list by status, from the tabs, the counts at the top and the f key', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const tab = (name: string) => list(page).getByRole('button', { name, exact: true });
  await expectListed(page, TITLES);

  await tab('Failed').click();
  await expectListed(page, ['calculates the cart total', 'pays with a saved card']);
  await tab('Flaky').click();
  await expectListed(page, ['signs in']);
  // Each test is under one status only, so the numbers add up: a flaky test is under Flaky, not Passed.
  await tab('Passed').click();
  await expectListed(page, ['adds a product', 'logs out']);
  await tab('Skipped').click();
  await expectListed(page, ['resets the password']);
  await tab('All').click();
  await expectListed(page, TITLES);

  // The numbers at the top are the same filters: a second click on a number goes back to every test.
  const card = (name: RegExp) => page.getByTestId('release-verdict').getByRole('button', { name });
  // Six tests, each counted once: 2 passed, 1 flaky, 2 failed, 1 skipped.
  await expect(card(/Passed$/)).toContainText('2');
  await expect(card(/Flaky$/)).toContainText('1');
  await expect(card(/Failed$/)).toContainText('2');
  await expect(card(/Skipped$/)).toContainText('1');
  await card(/Failed$/).click();
  await expectListed(page, ['calculates the cart total', 'pays with a saved card']);
  await card(/Failed$/).click();
  await expectListed(page, TITLES);
  await card(/Skipped$/).click();
  await expectListed(page, ['resets the password']);
  await expect(card(/Skipped$/)).toHaveAttribute('aria-pressed', 'true');
  await card(/Skipped$/).click();
  await expectListed(page, TITLES);

  await page.keyboard.press('f');
  await expectListed(page, ['calculates the cart total', 'pays with a saved card']);
  await page.keyboard.press('f');
  await expectListed(page, TITLES);
  expect(errors).toEqual([]);
});

test('narrows the list with the filter menus, one or several at a time', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const toggle = page.getByTestId('filters-toggle');
  await toggle.click();

  await menu(page, 'All tags').selectOption({ label: '@smoke' });
  await expectListed(page, ['adds a product', 'signs in']);
  await menu(page, 'All tags').selectOption({ label: '@checkout' });
  await expectListed(page, ['calculates the cart total', 'pays with a saved card']);
  await menu(page, 'All severities').selectOption({ label: 'Critical' });
  await expectListed(page, ['calculates the cart total']);
  await expect(toggle).toContainText('2');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expectListed(page, TITLES);

  await menu(page, 'All features').selectOption({ label: 'Checkout' });
  await expectListed(page, ['pays with a saved card']);
  await menu(page, 'All features').selectOption({ label: 'All features' });
  await menu(page, 'All failure reasons').selectOption({ label: 'Element not found' });
  await expectListed(page, ['pays with a saved card']);
  await menu(page, 'All failure reasons').selectOption({ label: 'All failure reasons' });
  // The payment test passed in the run before: it is the new failure. The cart total was already failing.
  await menu(page, 'All changes').selectOption({ label: 'New failures' });
  await expectListed(page, ['pays with a saved card']);
  await menu(page, 'All changes').selectOption({ label: 'Still failing' });
  await expectListed(page, ['calculates the cart total']);

  // The menus and the status tabs work together, and a combination with no test says so.
  await list(page).getByRole('button', { name: 'Passed', exact: true }).click();
  await expect(list(page).getByText('No tests match your filters')).toBeVisible();
  await list(page).getByRole('button', { name: 'Clear filters' }).click();
  await expectListed(page, TITLES);
  await expect(toggle).not.toContainText(/\d/);
  expect(errors).toEqual([]);
});

test('searches by title, file, tag, owner and error message', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const search = page.getByPlaceholder('Search tests, specs, tags, errors…');
  await expect(page.getByRole('tablist')).toBeVisible(); // the report is on screen, so its shortcuts are ready

  // The slash key goes to the search field, and is not typed into it.
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');

  await page.keyboard.type('never found');
  await expectListed(page, ['pays with a saved card']);
  await search.fill('@auth');
  await expectListed(page, ['signs in', 'logs out']);
  await search.fill('ana souza');
  await expectListed(page, ['calculates the cart total']);
  await search.fill('LOGIN.cy');
  await expectListed(page, ['signs in', 'resets the password', 'logs out']);
  await search.fill('saved card');
  await expectListed(page, ['pays with a saved card']);

  // Escape leaves the field, and the letters typed in it never worked as shortcuts.
  await search.fill('f');
  await page.keyboard.press('Escape');
  await expect(search).not.toBeFocused();
  await search.fill('');
  await expectListed(page, TITLES);
  expect(errors).toEqual([]);
});

test('takes a key pressed at the very moment the report appears', async ({ page }) => {
  const errors = watchErrors(page);
  // The key is pressed by the page itself as soon as the tab list enters it, before the browser does anything
  // else: no test can press it that early from outside. The shortcuts must already be there.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('[role=tablist]')) return;
      observer.disconnect();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(suite.url);
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText('adds a product');
  expect(errors).toEqual([]);
});

test('moves between tests with j and k, and closes a test with Escape', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const title = page.getByRole('main').getByRole('heading', { level: 2 });
  await expect(page.getByRole('tablist')).toBeVisible(); // the report is on screen, so its shortcuts are ready

  await page.keyboard.press('j');
  await expect(title).toHaveText('adds a product');
  await expect(page).toHaveURL(/#\/test\/[\w-]+$/);
  await page.keyboard.press('j');
  await expect(title).toHaveText('calculates the cart total');
  await page.keyboard.press('ArrowDown');
  await expect(title).toHaveText('pays with a saved card');
  await page.keyboard.press('k');
  await expect(title).toHaveText('calculates the cart total');

  // With a filter on, the keys move through what the list shows.
  await page.keyboard.press('f');
  await page.keyboard.press('j');
  await expect(title).toHaveText('pays with a saved card');
  await page.keyboard.press('j');
  await expect(title).toHaveText('pays with a saved card');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page).not.toHaveURL(/#\/test\//);
  expect(errors).toEqual([]);
});

test('keeps the keyboard focus where the reader is', async ({ page, browserName }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const main = page.getByRole('main');
  const tab = (name: string) => main.getByRole('tab', { name });
  await expect(page.getByRole('tablist')).toBeVisible();

  // The first Tab reaches a link that skips the header, the summary and the list. (Safari only tabs to buttons
  // with an option turned on, like WebKit here: there the link is focused directly.)
  const skip = page.getByRole('button', { name: 'Skip to the details' });
  // Out of sight until it has the focus, then on screen.
  await expect(skip).not.toBeInViewport();
  if (browserName === 'webkit') await skip.focus();
  else await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(main).toBeFocused();
  // The whole list of tests is one tab stop.
  const rows = page.getByRole('complementary').getByRole('listitem').getByRole('button');
  expect(await rows.evaluateAll((buttons) => buttons.filter((b) => b.tabIndex === 0).length)).toBe(1);

  // The overview tabs move with the arrow keys, Home and End.
  await tab('Overview').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Insights')).toBeFocused();
  await expect(tab('Insights')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tab('Run')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tab('Overview')).toBeFocused();

  // A failure opened from the overview takes the focus to its title; Escape brings it back to the tab.
  await main
    .getByRole('button', { name: /calculates the cart total/ })
    .first()
    .click();
  await expect(main.getByRole('heading', { level: 2 })).toBeFocused();
  // On a wide screen the page itself never scrolls: the panels do. (Text kept for screen readers once escaped
  // the scrolling panel and made the page taller than the window.)
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  await expect(tab('Overview')).toBeFocused();

  // In the list, j and k take the keyboard focus along with the selection. (Reached with the keyboard: Safari does
  // not focus a button on click, so there the focus is not in the list and stays where it is.)
  const list = page.getByRole('complementary');
  await list.getByRole('button', { name: /adds a product/ }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('j');
  await expect(list.locator('[aria-current="true"]')).toContainText('calculates the cart total');
  await expect(list.locator('[aria-current="true"]')).toBeFocused();
  expect(errors).toEqual([]);
});

test('shows a failure in quarantine the same way everywhere, and keeps it out of the counts that matter', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto(quarantined);
  const main = page.getByRole('main');

  // The header says when the tests ran, and that the report was generated later.
  await expect(page.getByRole('banner')).toContainText(/Ran .+ · generated /);

  // The top: two failures, one of them known; the four numbers add up to the four tests.
  const verdict = page.getByTestId('release-verdict');
  await expect(verdict).toContainText('2 tests failed (1 in quarantine)');
  await expect(verdict.getByRole('button', { name: /Passed$/ })).toContainText('1');
  await expect(verdict.getByRole('button', { name: /Failed$/ })).toContainText('2');

  // The test list: grey, marked, announced as in quarantine, and not in the red count of its file.
  const row = list(page).getByRole('button', { name: /lists users/ });
  await expect(row.getByTestId('quarantine-badge')).toBeVisible();
  await expect(row).toContainText('Failed (quarantine)');
  // Read as "2 tests": the failure in quarantine is not in the failures of its file.
  await expect(list(page).getByRole('button', { name: /admin\.cy\.js/ })).toHaveAccessibleName('admin.cy.js 2 tests');

  // The overview: the number on the tab counts only the failure that matters, and the known one is listed last.
  await expect(page.getByRole('tab', { name: /Overview/ })).toContainText('1');
  await expect(page.getByLabel('1 failure that counts for the release')).toBeVisible();
  const failures = main
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /cart total|lists users/ }) });
  await expect(failures.last()).toContainText('lists users');
  await expect(page.getByTestId('run-changes')).toContainText('2Still failing(1 in quarantine)');

  // The Run tab: the file whose only failure is in quarantine has no red failure.
  await page.getByRole('tab', { name: 'Run' }).click();
  const adminRow = main.getByRole('row', { name: /admin\.cy\.js/ });
  await expect(adminRow).toContainText('1 in quarantine');
  await expect(adminRow.locator('.text-rose-700')).toHaveCount(0);

  // A test skipped because a hook failed says which test it was, and opens it.
  await list(page)
    .getByRole('button', { name: /removes a user/ })
    .click();
  const skipped = page.getByTestId('skipped-by-hook');
  await expect(skipped).toContainText('Not run: the before each hook of its suite failed in lists users');
  await skipped.getByRole('button', { name: 'lists users' }).click();
  await expect(main.getByRole('heading', { level: 2 })).toHaveText('lists users');
  expect(errors).toEqual([]);
});

test('keeps every visible text at WCAG 2.2 AA contrast, in the light and the dark theme', async ({ page }) => {
  const errors = watchErrors(page);
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((value) => localStorage.setItem('lumyn:theme', value), theme);
    // The overview, its three tabs, a failed test, and a failure in quarantine.
    for (const hash of ['', '#/insights', '#/run', `#/test/${suite.totalId}`]) {
      await page.goto(`${suite.url}${hash}`);
      await expect(page.getByRole('main')).toBeVisible();
      // Colours change with a short transition: measure once they are final.
      await page.waitForTimeout(300);
      expect(await lowContrastText(page), `${theme} ${hash || 'overview'}`).toEqual([]);
    }
    await page.goto(quarantined);
    await expect(page.getByRole('main')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await lowContrastText(page), `${theme} quarantine`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('remembers the theme and the language', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const html = page.locator('html');
  await expect(html).not.toHaveClass(/dark/);

  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(html).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'pt', exact: true }).click();
  await expect(html).toHaveAttribute('lang', 'pt-BR');
  await expect(page.getByRole('tab', { name: 'Análises' })).toBeVisible();

  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await expect(page.getByPlaceholder('Buscar testes, specs, tags, erros…')).toBeVisible();
  await page.getByRole('button', { name: 'Alternar tema' }).click();
  await expect(html).not.toHaveClass(/dark/);
  expect(errors).toEqual([]);
});

test('exports every test as CSV, whatever the filter, in the language of the report', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  await page
    .getByTestId('release-verdict')
    .getByRole('button', { name: /Failed$/ })
    .click();
  const save = async (menuButton: string) => {
    await page.getByRole('button', { name: menuButton, exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /CSV/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^shop-e2e-\d{4}-\d\d-\d\d\.csv$/);
    return readFileSync(await download.path(), 'utf8')
      .trimEnd()
      .split('\r\n');
  };

  const rows = await save('Export');
  expect(rows).toHaveLength(1 + TITLES.length);
  expect(rows[0]).toContain('Result,Test,Suite,File');
  expect(rows.find((row) => row.includes('calculates the cart total'))).toContain('Failed,');
  // The menu closes by itself, and the focus goes back to its button.
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'pt', exact: true }).click();
  expect((await save('Exportar'))[0]).toContain('Resultado;Teste;Suíte;Arquivo');
  expect(errors).toEqual([]);
});

test('closes the export menu with Escape or a click outside, and leaves the open test alone', async ({ page }) => {
  await page.goto(`${suite.url}#/test/${suite.totalId}`);
  const button = page.getByRole('button', { name: 'Export', exact: true });
  const pdf = page.getByRole('button', { name: /^Summary in PDF/ });
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(pdf).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
    await page.waitForTimeout(300);
    expect(await lowContrastText(page), theme).toEqual([]);
  }
  await pdf.focus();
  await page.keyboard.press('Escape');
  await expect(pdf).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText('calculates the cart total');

  await button.click();
  await page.getByRole('main').getByRole('heading', { level: 2 }).click();
  await expect(pdf).toHaveCount(0);
});

test('prints a summary of the run instead of the interface', async ({ page }) => {
  const errors = watchErrors(page);
  // The print dialog would block the test: note the title it would get, which becomes the name of the PDF.
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = document.title;
      window.dispatchEvent(new Event('afterprint'));
    };
    localStorage.setItem('lumyn:theme', 'dark');
  });
  await page.goto(quarantined);
  const summary = page.getByTestId('print-summary');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(summary).toBeHidden();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('button', { name: /^Summary in PDF/ }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', /^shop-e2e-\d{4}-\d\d-\d\d$/);
  await expect(page).toHaveTitle('Shop E2E · Lumyn');

  await page.emulateMedia({ media: 'print' });
  await expect(summary).toBeVisible();
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByRole('main')).toBeHidden();
  await expect(summary).toContainText('2 tests failed (1 in quarantine)');
  // The failure in quarantine is listed apart, with its reason.
  await expect(summary.getByRole('listitem').filter({ hasText: 'calculates the cart total' })).toHaveCount(1);
  await expect(summary.getByRole('listitem').filter({ hasText: 'lists users' })).toContainText('Admin API bug');
  // On white paper, whatever the theme.
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  expect(await lowContrastText(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('keeps the printed summary at two pages when many tests fail', async ({ page, browserName }) => {
  await page.goto(manyFailures);
  await page.emulateMedia({ media: 'print' });
  const summary = page.getByTestId('print-summary');
  await expect(summary.getByText(/^failure \d+$/)).toHaveCount(10);
  // The most severe first, even if it is the last one of the file.
  await expect(summary.getByText(/^failure \d+$/).first()).toHaveText('failure 30');
  await expect(summary).toContainText('And 20 more, in the full report.');
  // Only Chromium can write a PDF from a test.
  if (browserName !== 'chromium') return;
  const pdf = (await page.pdf({ format: 'A4', preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
});

test('shows who owns a test, its attempts, its screenshot, its attachment and the stack', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${suite.url}#/test/${suite.totalId}`);
  const detail = page.getByRole('main');
  // Severity and owner sit next to the status, named for screen readers.
  await expect(detail.getByText('Severity: Critical')).toBeVisible();
  await expect(detail.getByText('Owner: Ana Souza')).toBeVisible();
  await expect(detail.getByText('@checkout')).toBeVisible();
  await expect(detail.getByText('The total must be the sum of every item.')).toBeVisible();
  await expect(detail.getByRole('link', { name: 'SHOP-7' })).toHaveAttribute(
    'href',
    'https://github.com/example/shop/issues/7',
  );
  await expect(detail.getByText('currency')).toBeVisible();
  await expect(detail.getByText('EUR')).toBeVisible();

  // The last attempt is the one shown; the others are one click away.
  const error = detail.getByText(/expected [\d.]+ to equal 25\.4/).first();
  await expect(error).toContainText('expected 27.1');
  // The screenshot is there twice: in its own section and on the timeline, at the moment it was taken.
  await expect(detail.getByRole('img', { name: 'the cart when it failed' })).toHaveCount(2);
  await detail.getByRole('button', { name: /Attempt 1/ }).click();
  await expect(error).toContainText('expected 20.1');
  await expect(detail.getByRole('img', { name: 'the cart when it failed' })).toHaveCount(0);
  await detail.getByRole('button', { name: /Attempt 2/ }).click();

  // The screenshot opens large, and closes with Escape or with its button.
  const large = page.getByRole('dialog');
  await detail
    .getByRole('button', { name: /the cart when it failed/ })
    .first()
    .click();
  await expect(large.getByRole('img', { name: 'the cart when it failed' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
  // Escape closed the image only: the test is still open.
  await expect(detail.getByRole('heading', { level: 2 })).toHaveText('calculates the cart total');
  await detail
    .getByRole('button', { name: /the cart when it failed/ })
    .first()
    .click();
  await large.getByRole('button', { name: 'Close' }).click();
  await expect(large).toHaveCount(0);

  await expect(detail.getByText('at Context.eval (cart.cy.js:11:3)')).toBeHidden();
  await detail.getByText('Stack trace').click();
  await expect(detail.getByText('at Context.eval (cart.cy.js:11:3)')).toBeVisible();
  // The first frame of the project's own code stands out from the runner's frames.
  await expect(detail.getByText('at Context.eval (cart.cy.js:11:3)')).toHaveAttribute('data-frame', 'first');

  const attachment = detail.getByRole('listitem').filter({ hasText: 'application/json' });
  await expect(attachment.getByRole('link', { name: 'Open' })).toHaveAttribute('href', /^attachments\/.+\.json$/);
  await expect(attachment.getByRole('link', { name: 'Download' })).toHaveAttribute('download', '');

  await detail.getByRole('button', { name: 'Copy link' }).click();
  await expect(detail.getByRole('button', { name: 'Copied!' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('folds the tests of a spec file in the list', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(suite.url);
  const file = list(page).getByRole('button', { name: /login\.cy\.js/ });
  await file.click();
  await expectListed(page, ['adds a product', 'calculates the cart total', 'pays with a saved card']);
  await file.click();
  await expectListed(page, TITLES);
  expect(errors).toEqual([]);
});

test('keeps frameworks and browsers apart in a merged report', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(merged);
  // The files of each framework together, and the browsers of one file side by side.
  const files = list(page).getByRole('button', { name: /tests\/cart\./ });
  await expect(files).toHaveCount(3);
  await expect(files.nth(0)).toContainText('cypress · chrome');
  await expect(files.nth(1)).toContainText('cypress · firefox');
  await expect(files.nth(2)).toContainText('jest');

  // The failure on Firefox is not hidden by the pass on Chrome, and the verdict says where it failed.
  const summary = page.getByTestId('executive-summary');
  await expect(summary).toContainText('1 test with a blocking severity');
  await expect(summary.getByRole('button', { name: /calculates the cart total/ })).toContainText('cypress · firefox');

  await page.getByTestId('filters-toggle').click();
  await menu(page, 'All projects').selectOption({ label: 'cypress · firefox' });
  await expect(files).toHaveCount(1);
  await expect(files).toContainText('cypress · firefox');
  await menu(page, 'All projects').selectOption({ label: 'jest' });
  await expect(list(page).getByRole('button', { name: /adds the prices/ })).toBeVisible();
  await expect(list(page).getByRole('button', { name: /calculates the cart total/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('says so when nothing failed and there is no history yet', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(clean);
  await expect(page.getByRole('banner')).toContainText(/Ran /);
  await expect(page.getByRole('banner')).not.toContainText('generated');
  const main = page.getByRole('main');
  // The verdict leads; nothing to explain, so no release checks below it.
  await expect(page.getByRole('heading', { name: 'Ready for release' })).toBeVisible();
  await expect(page.getByTestId('release-verdict')).toContainText('All tests passed');
  await expect(page.getByTestId('executive-summary')).toHaveCount(0);
  await expect(main.getByText('Nothing failed. Select a test on the left to see its steps.')).toBeVisible();
  await expect(main.getByText('History starts now')).toBeVisible();
  // No failures: no number on the first tab, and no trend without older runs.
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveText('Overview');
  await page.getByRole('tab', { name: 'Insights' }).click();
  await expect(main.getByText('Pass rate over the last runs')).toHaveCount(0);
  await expect(main.getByText('Slowest tests')).toBeVisible();
  // Only the filters that have something to offer are there.
  await page.getByTestId('filters-toggle').click();
  await expect(page.getByTestId('filters').locator('select')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('folds the list into a bar and opens a test at the top, with nothing wider than the screen', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto(suite.url);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await fits()).toBe(true);
    // The four counts sit in one row, and the score explanation opens across the card.
    const verdict = page.getByTestId('release-verdict');
    const tops = await verdict
      .locator('button[aria-pressed]')
      .evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    // The export menu fits too, opened from its icon.
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    for (const name of [/^Summary in PDF/, /^All tests in CSV/]) {
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press('Escape');
    // The overview comes right after the verdict: the list is one bar until the reader unfolds it.
    await expect(page.getByRole('tablist')).toBeInViewport();
    const bar = list(page).getByRole('button', { name: /^Tests/ });
    await expect(bar).toHaveAttribute('aria-expanded', 'false');
    await expect(list(page).getByRole('button', { name: /calculates the cart total/ })).toBeHidden();
    // A filter set from the counts at the top unfolds the list and brings it into view, so the tap shows something.
    await verdict.getByRole('button', { name: /Failed$/ }).click();
    await expect(bar).toHaveAttribute('aria-expanded', 'true');
    await expect(list(page).getByRole('button', { name: /calculates the cart total/ })).toBeInViewport();

    // Opening a test folds the list again and brings the details to the top of the screen.
    await list(page)
      .getByRole('button', { name: /calculates the cart total/ })
      .click();
    const title = page.getByRole('main').getByRole('heading', { level: 2 });
    await expect(title).toHaveText('calculates the cart total');
    await expect(bar).toHaveAttribute('aria-expanded', 'false');
    await expect(title).toBeInViewport();
    await expect(title).toBeFocused();
    expect(await fits()).toBe(true);

    await page.getByRole('button', { name: 'Back to overview' }).click();
    await page.getByRole('tab', { name: 'Insights' }).click();
    await expect(page.getByRole('main').getByText('Slowest tests')).toBeVisible();
    expect(await fits()).toBe(true);
    expect(errors).toEqual([]);
  });
});
