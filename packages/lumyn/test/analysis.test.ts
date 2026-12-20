import { describe, expect, it } from 'vitest';
import {
  analyzeFailures,
  buildReport,
  categorizeFailure,
  causeHint,
  failuresMarkdown,
  hintText,
  testFailureMarkdown,
  type LumynAttempt,
  type LumynConsoleEntry,
  type LumynHintRule,
  type LumynHistoryResult,
  type LumynReport,
  type LumynStep,
  type LumynTest,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

function step(name: string, message = '', overrides: Partial<LumynStep> = {}): LumynStep {
  return { id: name + message, name, message, state: 'passed', kind: 'parent', startedAt: 1_010, ...overrides };
}

/** A failed attempt with the category the core would give it. */
function failed(message: string, overrides: Partial<LumynAttempt> & { name?: string } = {}): LumynAttempt {
  const { name = 'Error', ...rest } = overrides;
  const error = { name, message };
  return attempt({ status: 'failed', error, category: categorizeFailure(error), ...rest });
}

const appConsole = (message: string, overrides: Partial<LumynConsoleEntry> = {}): LumynConsoleEntry => ({
  level: 'error',
  source: 'app',
  message,
  timestamp: 1_020,
  ...overrides,
});

const ruleOf = (a: LumynAttempt) => causeHint(a)?.rule;

describe('causeHint: the error of the failed attempt', () => {
  it('blames an uncaught exception of the application before anything else', () => {
    const hint = causeHint(
      failed('expect(locator).toHaveText(expected) failed\n\nExpected: "Order placed!"\nReceived: ""', {
        console: [
          appConsole("TypeError: Cannot read properties of undefined (reading 'rate')", { source: 'exception' }),
        ],
      }),
    );
    expect(hint).toEqual({
      rule: 'app-exception',
      evidence: "TypeError: Cannot read properties of undefined (reading 'rate')",
    });
  });

  it('takes the useful line of a Cypress application error', () => {
    const message = [
      'The following error originated from your application code, not from Cypress.',
      '',
      "  > Cannot read properties of undefined (reading 'shippingRate')",
      '',
      'When Cypress detects uncaught errors originating from your application it will automatically fail the current test.',
    ].join('\n');
    expect(causeHint(failed(message))).toEqual({
      rule: 'app-exception',
      evidence: "Cannot read properties of undefined (reading 'shippingRate')",
    });
  });

  it('finds a 5xx answer in the console, the request steps or the error', () => {
    const consoleHint = causeHint(
      failed('Timed out retrying after 4000ms: Expected to find element: `#orders`, but never found it.', {
        console: [
          appConsole('Failed to load resource: the server responded with a status of 500 (Internal Server Error)'),
        ],
      }),
    );
    expect(consoleHint?.rule).toBe('server-error');
    expect(consoleHint?.evidence).toContain('status of 500');

    const stepHint = causeHint(
      failed('expected 0 to equal 3', {
        steps: [step('fetch', 'GET 503 /api/orders'), step('assert', '', { state: 'failed' })],
      }),
    );
    expect(stepHint).toEqual({ rule: 'server-error', evidence: 'GET 503 /api/orders' });

    expect(
      ruleOf(failed('cy.request() failed on http://api/x\n\nThe response we received was:\n\n  > 502: Bad Gateway')),
    ).toBe('server-error');
  });

  it('reads the status from the requests of the attempt, but not from answers the test wrote itself', () => {
    const request = { method: 'GET', url: 'https://api.shop.test/orders', startedAt: 1_015 };
    const message = 'expected 0 to equal 3';
    const steps = [step('assert', '', { state: 'failed' })];
    expect(causeHint(failed(message, { steps, requests: [{ ...request, status: 503 }] }))).toEqual({
      rule: 'server-error',
      evidence: 'GET 503 https://api.shop.test/orders',
    });
    expect(ruleOf(failed(message, { steps, requests: [{ ...request, status: 401 }] }))).toBe('unauthorized');
    // A stub that answers 500 is the test checking how the app handles errors.
    expect(ruleOf(failed(message, { steps, requests: [{ ...request, status: 500, stubbed: true }] }))).toBe(
      'wrong-value',
    );
    // A request that started well after the failure did not cause it.
    expect(ruleOf(failed(message, { steps, requests: [{ ...request, status: 500, startedAt: 9_000 }] }))).toBe(
      'wrong-value',
    );
  });

  it('tells a refused request (401, 403) from other network problems', () => {
    expect(ruleOf(failed('expected 200, got status code 401'))).toBe('unauthorized');
    expect(ruleOf(failed('net::ERR_CONNECTION_REFUSED at http://localhost:3000'))).toBe('request-failed');
    expect(causeHint(failed('connect ECONNREFUSED 127.0.0.1:3000\nmore'))?.evidence).toBe(
      'connect ECONNREFUSED 127.0.0.1:3000',
    );
  });

  it('recognizes an element under a modal or overlay', () => {
    expect(
      ruleOf(
        failed(
          'cy.click() failed because this element:\n<button>\nis being covered by another element: <div class="modal">',
        ),
      ),
    ).toBe('element-covered');
    expect(
      ruleOf(
        failed(
          'locator.click: Timeout 5000ms exceeded.\nCall log:\n  - <div class="overlay"></div> intercepts pointer events',
        ),
      ),
    ).toBe('element-covered');
  });

  it('recognizes a selector that matched several elements, with the selector', () => {
    const hint = causeHint(
      failed("locator.click: Error: strict mode violation: locator('.add') resolved to 3 elements:\n  1) <button>"),
    );
    expect(hint).toEqual({ rule: 'element-multiple', evidence: "locator('.add')" });
  });

  it('recognizes detached, disabled and hidden elements', () => {
    expect(
      ruleOf(
        failed(
          'cy.click() failed because the page updated as a result of this command, but you tried to continue the command chain. The subject is no longer attached to the DOM, and Cypress cannot requery the page after commands such as cy.click().',
        ),
      ),
    ).toBe('element-detached');
    expect(ruleOf(failed('locator.fill: Timeout 3000ms exceeded.\nCall log:\n  - element is not enabled'))).toBe(
      'element-disabled',
    );
    expect(
      ruleOf(
        failed(
          'Timed out retrying after 4000ms: expected `<button>` to be visible, but this element `<button>` is not visible because it has CSS property: `display: none`',
        ),
      ),
    ).toBe('element-hidden');
  });

  it('points to a console error logged before the failure, not after it', () => {
    const message = 'expected 5.5 to equal 25.4';
    const before = causeHint(failed(message, { console: [appConsole('Cart service unavailable')] }));
    expect(before).toEqual({ rule: 'console-error', evidence: 'Cart service unavailable' });

    const steps = [step('get', '#total', { state: 'failed', startedAt: 1_030, durationMs: 10 })];
    const after = causeHint(
      failed(message, { steps, console: [appConsole('logged at teardown', { timestamp: 9_000 })] }),
    );
    expect(after?.rule).toBe('wrong-value');
  });

  it('suspects a missing wait when an element is not found right after a navigation', () => {
    const notFound = 'Timed out retrying after 4000ms: Expected to find element: `#admin-panel`, but never found it.';
    const afterVisit = causeHint(
      failed(notFound, { steps: [step('visit', '/admin'), step('get', '#admin-panel', { state: 'failed' })] }),
    );
    expect(afterVisit).toEqual({ rule: 'element-after-navigation', evidence: 'visit /admin' });

    const afterClick = causeHint(
      failed(notFound, {
        steps: [
          step('click', '', { url: 'http://app/login' }),
          step('get', '#admin-panel', { state: 'failed', url: 'http://app/home' }),
        ],
      }),
    );
    expect(afterClick).toEqual({ rule: 'element-after-navigation', evidence: 'new URL http://app/home' });
  });

  it('otherwise says the element is missing, naming its selector', () => {
    const steps = [
      step('visit', '/'),
      step('get', 'h1'),
      step('click', 'button'),
      step('get', '#admin-panel', { state: 'failed' }),
    ];
    expect(
      causeHint(
        failed('Timed out retrying after 4000ms: Expected to find element: `#admin-panel`, but never found it.', {
          steps,
        }),
      ),
    ).toEqual({ rule: 'element-missing', evidence: '#admin-panel' });
    expect(
      causeHint(failed("locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting for locator('#buy')"))
        ?.evidence,
    ).toBe("locator('#buy')");
  });

  it('reads a whole Playwright locator: chained calls, parentheses and quotes inside it', () => {
    const selector = (locator: string, after = '') =>
      causeHint(failed(`locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting for ${locator}${after}`))
        ?.evidence;
    for (const locator of [
      "locator('a:has(b)')",
      "locator('.list').getByText('Pay (now)').first()",
      "getByRole('button', { name: 'Buy now' })",
      "getByText('1) one').nth(2)",
      "getByRole('link', { name: /buy \\(now\\)/i }).filter({ hasText: \"it's (new)\" })",
    ]) {
      expect(selector(locator)).toBe(locator);
      expect(selector(locator, ' to be visible')).toBe(locator);
      expect(selector(locator, '\n  - locator resolved to <button>Buy</button>')).toBe(locator);
    }
    // A quote that never closes: the parentheses alone say where the locator ends.
    expect(selector("getByText('it's here')")).toBe("getByText('it's here')");
    // No closing parenthesis on the line: there is no selector to show, and the rule still applies.
    expect(selector("locator('#buy'")).toBeUndefined();
    expect(ruleOf(failed("locator.click: Timeout 5000ms exceeded.\nCall log:\n  - waiting for locator('#buy'"))).toBe(
      'element-missing',
    );
  });

  it('reads a message made to be slow in a time that follows its length', () => {
    // Error messages hold text of the page under test. These made the old pattern take hours.
    const started = performance.now();
    for (const text of [
      `waiting for locator(${').a('.repeat(20_000)}x`,
      `waiting for ${'locator('.repeat(20_000)}`,
      `locator(${"'".repeat(50_000)}`,
      `waiting for getBy${'a'.repeat(100_000)}`,
    ]) {
      causeHint(failed(`locator.click: Timeout 5000ms exceeded.\nCall log:\n  - ${text}`));
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('understands the errors of WebdriverIO', () => {
    const hint = (message: string, overrides: Partial<LumynAttempt> & { name?: string } = {}) =>
      causeHint(failed(message, overrides));
    expect(hint('Can\'t call click on element with selector "#buy-now" because element wasn\'t found')).toEqual({
      rule: 'element-missing',
      evidence: '#buy-now',
    });
    expect(hint('element ("#buy-now") still not existing after 5000ms')).toEqual({
      rule: 'element-missing',
      evidence: '#buy-now',
    });
    expect(hint('Expect $(`#buy-now`) to exist\n\nExpected: "exist"\nReceived: "not exist"')).toEqual({
      rule: 'element-missing',
      evidence: '#buy-now',
    });
    // Right after a navigation (`browser.url`), the page may just not be ready.
    expect(
      hint('element ("#buy-now") still not existing after 5000ms', {
        steps: [step('url', '/shop'), step('$', '#buy-now')],
      }),
    ).toEqual({ rule: 'element-after-navigation', evidence: 'url /shop' });

    expect(hint('element ("#error") still not displayed after 5000ms')?.rule).toBe('element-hidden');
    expect(hint('Expect $(`#error`) to be displayed\n\nExpected: "displayed"\nReceived: "not displayed"')?.rule).toBe(
      'element-hidden',
    );
    expect(
      hint('Element <button id="checkout">Checkout</button> did not become interactable', {
        name: 'webdriverio(middleware): element did not become interactable',
      })?.rule,
    ).toBe('element-hidden');
    expect(hint('element ("#pay") still not enabled after 5000ms')?.rule).toBe('element-disabled');
    expect(
      hint(
        'WebDriverError: element click intercepted: Element <button id="pay">...</button> is not clickable at point (52, 200). Other element would receive the click: <div id="cover"></div>',
        { name: 'element click intercepted' },
      )?.rule,
    ).toBe('element-covered');
    expect(
      hint('WebDriverError: stale element reference: stale element not found', { name: 'stale element reference' })
        ?.rule,
    ).toBe('element-detached');
    expect(
      hint('Timeout of 30000ms exceeded. The execution in the test "Cart total" took too long. Try to reduce it.')
        ?.rule,
    ).toBe('test-timeout');
    expect(hint('waitUntil condition timed out after 5000ms')?.rule).toBe('timeout');
    expect(hint('Expect $(`#total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"')).toEqual({
      rule: 'wrong-value',
      evidence: 'expected "25.40", received "5.50"',
    });
    expect(hint('Expect $(`#msg`) to have text\n\nExpected: "Order placed!"\nReceived: ""')?.rule).toBe('empty-value');
  });

  it('tells a slow page from a test that ran out of time', () => {
    expect(
      ruleOf(failed('page.goto: Timeout 30000ms exceeded.\nnavigating to "http://app/", waiting until "load"')),
    ).toBe('navigation-timeout');
    expect(ruleOf(failed('Test timeout of 30000ms exceeded.'))).toBe('test-timeout');
    expect(ruleOf(failed('Exceeded timeout of 5000 ms for a test.'))).toBe('test-timeout');
    expect(ruleOf(failed('Test timed out in 5000ms.'))).toBe('test-timeout');
    expect(ruleOf(failed('Timed out waiting for the job queue'))).toBe('timeout');
  });

  it('tells an empty value from a different one, with expected and received', () => {
    expect(
      ruleOf(
        failed(
          'expect(locator).toHaveText(expected) failed\n\nLocator: locator(\'#msg\')\nExpected: "Order placed!"\nReceived: ""',
        ),
      ),
    ).toBe('empty-value');
    expect(
      causeHint(failed('expect(received).toBe(expected) // Object.is equality\n\nExpected: 25.4\nReceived: 5.5')),
    ).toEqual({ rule: 'wrong-value', evidence: 'expected 25.4, received 5.5' });
    expect(
      causeHint(
        failed(
          "Timed out retrying after 4000ms: expected '<span#total>' to have text '25.40', but the text was '5.50'",
        ),
      )?.evidence,
    ).toBe("expected '25.40', received '5.50'");
  });

  it('reads expected and received from a chai message', () => {
    expect(causeHint(failed('expected 5.5 to be 25.4 // Object.is equality\n\n- Expected\n+ Received'))?.evidence).toBe(
      'expected 25.4, received 5.5',
    );
  });

  it('blames the code under test for a runtime error in a unit test', () => {
    expect(causeHint(failed("Cannot read properties of undefined (reading 'rate')", { name: 'TypeError' }))).toEqual({
      rule: 'runtime-error',
      evidence: "TypeError: Cannot read properties of undefined (reading 'rate')",
    });
  });

  it('gives no cause for an error none of the rules understands', () => {
    expect(causeHint(failed('Something odd happened'))).toBeUndefined();
    expect(causeHint(attempt())).toBeUndefined();
  });
});

const notFoundAttempt = () =>
  failed('Timed out retrying after 4000ms: Expected to find element: `#total`, but never found it.');

function reportWith(...specs: Parameters<typeof buildReport>[0]['specs']): LumynReport {
  return buildReport({ runs: [], specs });
}

describe('analyzeFailures: context from the rest of the report', () => {
  it('fills the analysis of failed and flaky tests only', () => {
    const report = reportWith(
      spec('cart.cy.js', [
        makeTest('fails', { status: 'failed', attempts: [notFoundAttempt()] }),
        makeTest('flaky', { flaky: true, attempts: [notFoundAttempt(), attempt({ index: 1 })] }),
        makeTest('passes'),
      ]),
    );
    const [failedTest, flakyTest, passing] = report.specs[0].tests;
    expect(failedTest.analysis?.map((h) => h.rule)).toEqual(['element-missing']);
    expect(flakyTest.analysis).toEqual([
      { rule: 'element-missing', evidence: '#total' },
      { rule: 'unstable', retried: true, count: undefined },
    ]);
    expect(passing.analysis).toBeUndefined();
  });

  it('counts the tests with the same error', () => {
    const report = reportWith(
      spec('cart.cy.js', [
        makeTest('one', { status: 'failed', attempts: [notFoundAttempt()] }),
        makeTest('two', { status: 'failed', attempts: [notFoundAttempt()] }),
      ]),
    );
    expect(report.specs[0].tests[0].analysis).toContainEqual({ rule: 'same-error', count: 2 });
  });

  it('says when a test fails only in some browsers', () => {
    const everywhereRules = (t: { analysis?: Array<{ rule: string }> }) => t.analysis?.map((h) => h.rule);
    const results = (project: string, status: 'passed' | 'failed') =>
      spec(
        'cart.cy.js',
        [makeTest('total', { status, attempts: [status === 'failed' ? notFoundAttempt() : attempt()] })],
        {
          project,
        },
      );
    const report = reportWith(results('chromium', 'passed'), results('firefox', 'failed'), results('webkit', 'passed'));
    const firefox = report.specs.find((s) => s.project === 'firefox')!.tests[0];
    // The group is one test in several browsers, not several tests.
    expect(everywhereRules(firefox)).not.toContain('same-error');
    expect(firefox.analysis).toContainEqual({
      rule: 'browser-only',
      failedIn: ['firefox'],
      passedIn: ['chromium', 'webkit'],
    });

    const everywhere = reportWith(results('chromium', 'failed'), results('firefox', 'failed'));
    expect(everywhere.specs[0].tests[0].analysis?.map((h) => h.rule)).not.toContain('browser-only');
  });

  function withHistory(
    results: Array<LumynHistoryResult | null>,
    flakyScore = 0,
    attempt: LumynAttempt = notFoundAttempt(),
    overrides: Partial<LumynTest> = {},
  ): LumynReport {
    const report = reportWith(
      spec('cart.cy.js', [makeTest('total', { status: 'failed', attempts: [attempt], ...overrides })]),
    );
    const id = report.specs[0].tests[0].id;
    report.history = {
      runs: results.map((_, i) => ({
        id: `run-${i}`,
        startedAt: Date.UTC(2026, 11, i + 1),
        durationMs: 1,
        commit: `commit${i}abcdef`,
        stats: { total: 1, passed: 0, failed: 1, flaky: 0, skipped: 0, pending: 0, passRate: 0 },
      })),
      tests: { [id]: { results, flakyScore } },
      removed: [],
    };
    analyzeFailures(report);
    return report;
  }
  const pass: LumynHistoryResult = { s: 'passed', d: 1 };
  const fail: LumynHistoryResult = { s: 'failed', d: 1 };

  it('says since which run and commit a test has been failing', () => {
    const report = withHistory([pass, fail, null, fail, fail]);
    expect(report.specs[0].tests[0].analysis).toContainEqual({
      rule: 'failing-since',
      count: 3,
      commit: 'commit1abcdef',
      since: Date.UTC(2026, 11, 2),
    });
    const [hint] = report.specs[0].tests[0].analysis!.filter((h) => h.rule === 'failing-since');
    expect(hintText(hint).cause).toBe(
      'It has failed in the last 3 runs, since 2026-12-02, commit commit1. It passed before that.',
    );

    const newFailure = withHistory([pass, pass, fail]).specs[0].tests[0].analysis!;
    expect(hintText(newFailure.find((h) => h.rule === 'failing-since')!).cause).toBe(
      'It started failing in this run, commit commit2: it passed the last time it ran.',
    );
  });

  it('does not blame the timing for an element that was not found in any run of the history', () => {
    const notFound = 'Timed out retrying after 4000ms: Expected to find element: `#admin-panel`, but never found it.';
    const afterVisit = failed(notFound, {
      steps: [step('visit', '/admin'), step('get', '#admin-panel', { state: 'failed' })],
    });
    const rules = (results: LumynHistoryResult[]) =>
      withHistory(results, 0, afterVisit).specs[0].tests[0].analysis!.map((h) => h.rule);
    // Failing in every run: the element is missing, not late.
    expect(rules([fail, fail, fail])).toEqual(['element-missing', 'never-passed']);
    expect(withHistory([fail, fail, fail], 0, afterVisit).specs[0].tests[0].analysis![0]).toEqual({
      rule: 'element-missing',
      evidence: '#admin-panel',
    });
    // It passed before: a missing wait is still the likely cause.
    expect(rules([pass, fail])[0]).toBe('element-after-navigation');
  });

  it('does not advise removing a test that never passed when the application is what fails', () => {
    const appError = failed('expected the order to be placed', {
      console: [appConsole("TypeError: Cannot read properties of undefined (reading 'rate')", { source: 'exception' })],
    });
    const hints = withHistory([fail, fail, fail], 0, appError).specs[0].tests[0].analysis!;
    expect(hints.map((h) => h.rule)).toEqual(['app-exception', 'never-passed']);
    const neverPassed = hints.find((h) => h.rule === 'never-passed')!;
    expect(neverPassed.keep).toBe('app');
    expect(hintText(neverPassed).fix).toContain('product bug');
    expect(hintText(neverPassed).fix).not.toContain('remove');
    // A test that fails on its own (an element not found) can still be the thing to fix or remove.
    const own = withHistory([fail, fail, fail]).specs[0].tests[0].analysis!.find((h) => h.rule === 'never-passed')!;
    expect(own.keep).toBeUndefined();
    expect(hintText(own).fix).toContain('Fix it or remove it');
  });

  it('does not advise removing a quarantined or a critical test that never passed', () => {
    const neverPassed = (overrides: Partial<LumynTest>) =>
      withHistory([fail, fail, fail], 0, notFoundAttempt(), overrides).specs[0].tests[0].analysis!.find(
        (h) => h.rule === 'never-passed',
      )!;
    const quarantined = neverPassed({ quarantine: { reason: 'Admin API not deployed', kind: 'environment' } });
    expect(quarantined.keep).toBe('quarantine');
    expect(hintText(quarantined).fix).toContain('It is in quarantine');
    // An expired quarantine counts again: the test is no longer "known".
    expect(neverPassed({ quarantine: { reason: 'old', expired: true } }).keep).toBeUndefined();
    for (const severity of ['blocker', 'critical'] as const) {
      const hint = neverPassed({ severity });
      expect(hint.keep).toBe('severity');
      expect(hintText(hint).fix).not.toContain('Fix it or remove it');
    }
    expect(neverPassed({ severity: 'normal' }).keep).toBeUndefined();
  });

  it('flags a test that never passed, and one that is unstable in the history', () => {
    const rules = (report: LumynReport) => report.specs[0].tests[0].analysis?.map((h) => h.rule);
    expect(rules(withHistory([fail, fail, fail]))).toContain('never-passed');
    expect(rules(withHistory([fail, fail]))).not.toContain('never-passed');
    expect(withHistory([pass, fail, pass, fail], 0.5).specs[0].tests[0].analysis).toContainEqual({
      rule: 'unstable',
      count: 50,
    });
  });
});

describe('texts of the pre-analysis', () => {
  const rules: LumynHintRule[] = [
    'app-exception',
    'server-error',
    'unauthorized',
    'request-failed',
    'element-covered',
    'element-multiple',
    'element-detached',
    'element-disabled',
    'element-hidden',
    'console-error',
    'element-after-navigation',
    'element-missing',
    'navigation-timeout',
    'test-timeout',
    'empty-value',
    'wrong-value',
    'runtime-error',
    'timeout',
    'same-error',
    'browser-only',
    'failing-since',
    'never-passed',
    'unstable',
  ];

  it('has a cause and a fix for every rule, written without dashes as punctuation', () => {
    for (const rule of rules) {
      const { cause, fix } = hintText({ rule, count: 2, retried: true, failedIn: ['a'], passedIn: ['b'] });
      expect(cause, rule).toMatch(/\.$/);
      expect(fix, rule).toMatch(/\.$/);
      expect(`${cause} ${fix}`, rule).not.toMatch(/—|–| - /);
    }
  });

  it('adds the analysis to failures.md and to the text of Copy for AI', () => {
    const report = reportWith(
      spec('cart.cy.js', [makeTest('fails', { status: 'failed', attempts: [notFoundAttempt()] })]),
    );
    const section = '### Likely cause (automatic rules, no AI)';
    const markdown = failuresMarkdown(report);
    expect(markdown).toContain(section);
    expect(markdown).toContain('- The element was not found (#total). Either its selector changed');
    expect(markdown).toContain('Suggested fix: Look at the screenshot of the failure.');
    expect(testFailureMarkdown(report, report.specs[0].tests[0].id)).toContain(section);
  });
});
