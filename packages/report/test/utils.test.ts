import { describe, expect, it } from 'vitest';
import type { LumynHistoryResult, LumynReportHistory, LumynTest } from '@lumyn/schema';
import {
  assetUrl,
  changesSince,
  errorHeadline,
  errorTrend,
  formatDuration,
  frameworkLabel,
  httpUrl,
  lastPastRun,
  matchesFacets,
  matchesFilter,
  removedSince,
  setDurationLocale,
  skippedByHook,
  stackFrames,
} from '../src/utils';

const passed: LumynHistoryResult = { s: 'passed', d: 100 };
const failed = (k?: string): LumynHistoryResult => ({ s: 'failed', d: 100, ...(k ? { k, e: 'boom' } : {}) });

describe('errorTrend', () => {
  it('tells a new error from the same error and from a different one', () => {
    const results = [passed, failed('a'), failed('a'), failed('b')];
    expect(errorTrend(results, 1)).toBe('new');
    expect(errorTrend(results, 2)).toBe('same');
    expect(errorTrend(results, 3)).toBe('different');
  });

  it('compares with the last run that had the test, skipping runs without it or where it was skipped', () => {
    const skipped: LumynHistoryResult = { s: 'skipped', d: 0 };
    expect(errorTrend([failed('a'), null, skipped, failed('a')], 3)).toBe('same');
    expect(errorTrend([passed, null, failed('a')], 2)).toBe('new');
  });

  it('says nothing when it cannot know', () => {
    expect(errorTrend([failed('a')], 0)).toBeUndefined(); // no earlier run
    expect(errorTrend([failed(), failed('a')], 1)).toBeUndefined(); // older history without error keys
    expect(errorTrend([passed, passed], 1)).toBeUndefined(); // not a failure
  });
});

describe('errorHeadline', () => {
  const cypress = (quote: string) =>
    `The following error originated from your application code, not from Cypress.\n\n${quote}\n\nWhen Cypress detects uncaught errors originating from your application it will automatically fail the current test.\n\nhttps://on.cypress.io/uncaught-exception-from-application`;

  it('takes the application error out of the Cypress wrapper', () => {
    expect(errorHeadline(cypress("  > Cannot read properties of undefined (reading 'shippingRate')"))).toEqual({
      headline: "Cannot read properties of undefined (reading 'shippingRate')",
      wrapped: true,
    });
    // A quote over several lines keeps its lines.
    expect(errorHeadline(cypress('  > first line\n  > second line')).headline).toBe('first line\nsecond line');
  });

  it('leaves any other message as it is', () => {
    const message = "expected '<span#cart-total>' to have text '25.40', but the text was '5.50'";
    expect(errorHeadline(message)).toEqual({ headline: message, wrapped: false });
    // The wrapper without a quoted error: nothing to take out.
    const bare = 'The following error originated from your application code, not from Cypress.\n\nno quote here';
    expect(errorHeadline(bare)).toEqual({ headline: bare, wrapped: false });
  });
});

describe('formatDuration', () => {
  it('writes seconds in the language of the report', () => {
    expect(formatDuration(26_700)).toBe('26.7 s');
    setDurationLocale('pt');
    expect(formatDuration(26_700)).toBe('26,7 s');
    expect(formatDuration(4_570)).toBe('4,57 s');
    expect(formatDuration(530)).toBe('530 ms');
    setDurationLocale('en');
  });
});

describe('matchesFilter', () => {
  it('puts each test under one status, so the counts add up', () => {
    const test = (status: LumynTest['status'], flaky = false) => ({ status, flaky }) as LumynTest;
    expect(matchesFilter(test('passed'), 'passed')).toBe(true);
    expect(matchesFilter(test('passed', true), 'passed')).toBe(false);
    expect(matchesFilter(test('passed', true), 'flaky')).toBe(true);
    expect(matchesFilter(test('pending'), 'skipped')).toBe(true);
    expect(matchesFilter(test('failed'), 'failed')).toBe(true);
  });
});

describe('matchesFacets', () => {
  it('lists only failed tests under a failure reason, like the counts of the overview', () => {
    const withAssertion = (status: LumynTest['status'], flaky = false) =>
      ({
        status,
        flaky,
        tags: [],
        attempts: [{ status: 'failed', category: 'assertion' }],
      }) as unknown as LumynTest;
    const spec = { tests: [] } as unknown as Parameters<typeof matchesFacets>[1];
    expect(matchesFacets(withAssertion('failed'), spec, { category: 'assertion' }, {}, [])).toBe(true);
    // Flaky: failed once with an assertion, then passed.
    expect(matchesFacets(withAssertion('passed', true), spec, { category: 'assertion' }, {}, [])).toBe(false);
  });
});

describe('stackFrames', () => {
  it('marks the runner frames and finds the first frame of the project', () => {
    const stack = [
      "TypeError: Cannot read properties of undefined (reading 'shippingRate')",
      '',
      '    at HTMLButtonElement.<anonymous> (http://localhost:5000/index.html:104:36)',
      '    at sendEvent (http://localhost:5000/__cypress/runner/cypress_runner.js:162343:32)',
    ].join('\n');
    expect(stackFrames(stack)).toEqual([
      {
        text: 'at HTMLButtonElement.<anonymous> (http://localhost:5000/index.html:104:36)',
        internal: false,
        first: true,
      },
      {
        text: 'at sendEvent (http://localhost:5000/__cypress/runner/cypress_runner.js:162343:32)',
        internal: true,
        first: false,
      },
    ]);
    // Only runner frames: none is the first of the project.
    expect(stackFrames('at x (node_modules/a.js:1:1)')![0]).toMatchObject({ internal: true, first: false });
    expect(stackFrames('no frames here')).toBeUndefined();
  });
});

describe('skippedByHook', () => {
  const make = (title: string, path: string[], status: LumynTest['status'], message?: string) =>
    ({
      id: title,
      title,
      titlePath: [...path, title],
      status,
      attempts: message ? [{ status: 'failed', error: { name: 'AssertionError', message } }] : [],
    }) as unknown as LumynTest;
  const hookFailure = make(
    'lists users',
    ['Stability', 'Admin area'],
    'failed',
    'Never found it.\n\nBecause this error occurred during a `before each` hook we are skipping the remaining tests in the current suite: `Admin area`',
  );

  it('names the hook and the failed test of the same suite', () => {
    const skipped = make('removes a user', ['Stability', 'Admin area'], 'skipped');
    expect(skippedByHook(skipped, { tests: [hookFailure, skipped] })).toEqual({
      hook: 'before each',
      test: hookFailure,
    });
  });

  it('says nothing for a skipped test of another suite, or a failure that was not a hook', () => {
    const elsewhere = make('signs in', ['Login'], 'skipped');
    expect(skippedByHook(elsewhere, { tests: [hookFailure, elsewhere] })).toBeUndefined();
    const plain = make('lists users', ['Stability', 'Admin area'], 'failed', 'Never found it.');
    const skipped = make('removes a user', ['Stability', 'Admin area'], 'skipped');
    expect(skippedByHook(skipped, { tests: [plain, skipped] })).toBeUndefined();
  });
});

describe('assetUrl', () => {
  it('encodes each part of the path of a file of the report', () => {
    expect(assetUrl('attachments/1a2b/ab12-1-Cart total (failed).png')).toBe(
      'attachments/1a2b/ab12-1-Cart%20total%20(failed).png',
    );
    expect(assetUrl('attachments/1a2b/ab12-2-replay.js')).toBe('attachments/1a2b/ab12-2-replay.js');
  });

  it('never leaves the report folder, whatever the results say', () => {
    // A path starting with `//` would be read by the browser as another site.
    expect(assetUrl('//attacker.example/x.js')).toBe('attacker.example/x.js');
    expect(assetUrl('\\\\attacker.example\\x.js')).toBe('attacker.example/x.js');
    expect(assetUrl('https://attacker.example/x.js')).toBe('https%3A/attacker.example/x.js');
    expect(assetUrl('javascript:alert(1)')).toBe('javascript%3Aalert(1)');
    expect(assetUrl('../../etc/passwd')).toBe('etc/passwd');
    expect(assetUrl('attachments/./a/../b.png')).toBe('attachments/a/b.png');
  });
});

describe('httpUrl', () => {
  it('only lets http and https links through', () => {
    expect(httpUrl('https://ci.example.com/build/1')).toBe('https://ci.example.com/build/1');
    expect(httpUrl('HTTP://ci.example.com')).toBe('HTTP://ci.example.com');
    expect(httpUrl('javascript:alert(1)')).toBeUndefined();
    expect(httpUrl('file:///etc/passwd')).toBeUndefined();
    expect(httpUrl(undefined)).toBeUndefined();
  });
});

describe('changesSince', () => {
  const run = (id: string) => ({
    id,
    startedAt: 0,
    durationMs: 0,
    stats: { total: 1, passed: 1, failed: 0, flaky: 0, skipped: 0, pending: 0, passRate: 100 },
  });
  const history: LumynReportHistory = {
    runs: [run('r1'), run('r2'), run('r3'), run('now')],
    tests: {
      cart: { results: [passed, failed('a'), failed('a'), failed('a')], flakyScore: 0, change: 'still-failing' },
      login: { results: [null, null, passed, passed], flakyScore: 0 },
    },
    removed: [],
    removedSince: { r1: [{ id: 'old' }] },
  };

  it('compares with the last run by default, like the core does', () => {
    expect(lastPastRun(history)).toBe(2);
    expect(changesSince(history, 2)).toEqual({ cart: 'still-failing', login: undefined });
    expect(removedSince(history, 2)).toEqual([]);
  });

  it('compares with an older run when the reader picks one', () => {
    expect(changesSince(history, 0)).toEqual({ cart: 'new-failure', login: 'new-test' });
    expect(removedSince(history, 0)).toEqual([{ id: 'old' }]);
    expect(removedSince(history, 1)).toEqual([]);
  });

  it('has nothing to compare without history', () => {
    expect(lastPastRun(undefined)).toBe(-1);
    expect(changesSince(undefined, -1)).toEqual({});
    expect(removedSince(undefined, -1)).toEqual([]);
  });
});

describe('frameworkLabel', () => {
  it('writes the name of a framework the way its project does', () => {
    expect(frameworkLabel('cypress')).toBe('Cypress');
    expect(frameworkLabel('playwright')).toBe('Playwright');
    expect(frameworkLabel('webdriverio')).toBe('WebdriverIO');
    expect(frameworkLabel('jest')).toBe('Jest');
  });
});
