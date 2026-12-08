import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ResultsWriter,
  SCHEMA_VERSION,
  analyzeHistory,
  buildReport,
  historyRunFromReport,
  flakyScore,
  loadHistory,
  resolveHistoryOptions,
  testChange,
  updateHistory,
  writeReport,
  type LumynHistoryResult,
  type LumynHistoryRun,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const r = (s: LumynHistoryResult['s'], d = 100, f?: true): LumynHistoryResult => ({ s, d, ...(f ? { f } : {}) });

/** A run of the spec files in `bySpec` (one file, `cart`, when the tests are given directly). */
function run(
  id: string,
  startedAt: number,
  input: Record<string, LumynHistoryResult> | { bySpec: Record<string, Record<string, LumynHistoryResult>> },
): LumynHistoryRun {
  const bySpec =
    'bySpec' in input ? (input.bySpec as Record<string, Record<string, LumynHistoryResult>>) : { cart: input };
  const specs = Object.keys(bySpec);
  const tests: Record<string, LumynHistoryResult> = {};
  specs.forEach((spec, p) => {
    for (const [testId, result] of Object.entries(bySpec[spec])) tests[testId] = { ...result, p };
  });
  const values = Object.values(tests);
  return {
    id,
    startedAt,
    durationMs: 1_000,
    stats: {
      total: values.length,
      passed: values.filter((t) => t.s === 'passed').length,
      failed: values.filter((t) => t.s === 'failed').length,
      flaky: values.filter((t) => t.f).length,
      skipped: 0,
      pending: 0,
      passRate: 0,
    },
    specs,
    tests,
  };
}

describe('flakyScore', () => {
  it('counts retries and results that flip back, ignoring skipped runs', () => {
    expect(flakyScore([r('passed'), r('passed'), r('passed')])).toBe(0);
    expect(flakyScore([r('failed'), r('failed')])).toBe(0); // consistently failing is not flaky
    expect(flakyScore([r('failed'), r('failed'), r('failed'), r('passed')])).toBe(0); // a fix is not instability
    expect(flakyScore([r('passed'), r('passed'), r('passed'), r('failed')])).toBe(0); // nor is a regression
    expect(flakyScore([r('passed'), r('failed'), r('passed'), r('passed')])).toBe(0.25);
    expect(flakyScore([r('passed'), r('failed'), r('passed'), r('failed'), r('passed')])).toBe(0.6);
    expect(flakyScore([r('passed'), r('passed', 100, true)])).toBe(0.5);
    expect(flakyScore([r('passed'), null, r('skipped'), r('passed')])).toBe(0);
    expect(flakyScore([])).toBe(0);
  });
});

describe('analyzeHistory', () => {
  it('returns nothing on the first run', () => {
    expect(analyzeHistory([], run('now', 3, { a: r('passed') }))).toBeUndefined();
  });

  it('compares with the previous run: new failures, fixed, still failing, new and removed tests', () => {
    const before = run('before', 1, { a: r('passed'), b: r('failed'), c: r('failed'), gone: r('passed') });
    const now = run('now', 2, { a: r('failed'), b: r('passed'), c: r('failed'), added: r('passed') });
    const history = analyzeHistory([before], now)!;
    expect(history.tests.a.change).toBe('new-failure');
    expect(history.tests.b.change).toBe('fixed');
    expect(history.tests.c.change).toBe('still-failing');
    expect(history.tests.added.change).toBe('new-test');
    expect(history.removed).toEqual([{ id: 'gone' }]);
    expect(history.runs.map((x) => x.id)).toEqual(['before', 'now']);
    expect(history.tests.a.results).toHaveLength(2);
  });

  it('is not confused by a run of part of the suite (one file, one shard)', () => {
    const full = run('full', 1, {
      bySpec: {
        cart: { total: r('passed'), coupon: r('failed') },
        login: { signIn: r('passed'), signOut: r('passed') },
      },
    });
    const onlyLogin = run('partial', 2, { bySpec: { login: { signIn: r('failed') } } });
    const partial = analyzeHistory([full], onlyLogin)!;
    expect(partial.tests.signIn.change).toBe('new-failure');
    // `signOut` was deleted from a file that ran; the cart file did not run, so its tests are not "removed".
    expect(partial.removed).toEqual([{ id: 'signOut' }]);

    const again = run('again', 3, {
      bySpec: { cart: { total: r('passed'), coupon: r('passed') }, login: { signIn: r('failed') } },
    });
    const history = analyzeHistory([full, onlyLogin], again)!;
    // Compared with the last run that had each test, not with the partial run that skipped it.
    expect(history.tests.total.change).toBeUndefined();
    expect(history.tests.coupon.change).toBe('fixed');
    expect(history.tests.signIn.change).toBe('still-failing');
    expect(history.removed).toEqual([]);
    expect(history.runs[0]).not.toHaveProperty('specs');
  });

  it('lists the removed tests compared with each older run, for the run picked in the report', () => {
    const first = run('first', 1, { bySpec: { cart: { total: r('passed'), coupon: r('passed'), old: r('passed') } } });
    const second = run('second', 2, { bySpec: { cart: { total: r('passed'), coupon: r('passed') } } });
    const now = run('now', 3, { bySpec: { cart: { total: r('passed') } } });
    const history = analyzeHistory([first, second], now)!;
    expect(history.removed).toEqual([{ id: 'coupon' }]);
    expect(history.removedSince).toEqual({ first: [{ id: 'coupon' }, { id: 'old' }] });
    // Nothing removed compared with older runs: the field is left out.
    expect(analyzeHistory([second], now)!.removedSince).toBeUndefined();
  });

  it('reports no removed tests when older history has no spec information', () => {
    const { specs: _specs, ...old } = run('old', 1, { a: r('passed'), gone: r('passed') });
    expect(analyzeHistory([old], run('now', 2, { a: r('passed') }))!.removed).toEqual([]);
  });

  it('flags tests that became much slower than usual', () => {
    const past = [1, 2, 3].map((i) => run(`r${i}`, i, { slow: r('passed', 1_000), steady: r('passed', 1_000) }));
    const now = run('now', 9, { slow: r('passed', 3_000), steady: r('passed', 1_200) });
    const history = analyzeHistory(past, now)!;
    expect(history.tests.slow.slowerThan).toBe(1_000);
    expect(history.tests.steady.slowerThan).toBeUndefined();
  });

  it('ignores the current run if it is already in the history (report regenerated)', () => {
    const now = run('same', 2, { a: r('passed') });
    expect(analyzeHistory([now], now)).toBeUndefined();
  });
});

describe('testChange', () => {
  it('compares with the chosen past run, or the last run before it that had the test', () => {
    const results = [r('passed'), r('failed'), null, r('failed')];
    expect(testChange(results, 2)).toBe('still-failing'); // run 2 did not have it: compared with run 1
    expect(testChange(results, 1)).toBe('still-failing');
    expect(testChange(results, 0)).toBe('new-failure');
    expect(testChange([null, r('passed'), r('passed')], 0)).toBe('new-test');
    expect(testChange([r('failed'), r('passed')], 0)).toBe('fixed');
    expect(testChange([r('skipped'), r('failed')], 0)).toBeUndefined();
    expect(testChange([r('passed'), r('passed')], 0)).toBeUndefined();
  });
});

describe('historyRunFromReport', () => {
  const failing = (message: string, line: number) =>
    makeTest('total', {
      status: 'failed',
      attempts: [
        attempt({
          status: 'failed',
          error: {
            name: 'AssertionError',
            message,
            codeFrame: { frame: '', file: 'cart.cy.js', line, column: 1 },
          },
        }),
      ],
    });
  const entry = (...tests: ReturnType<typeof makeTest>[]) =>
    historyRunFromReport(buildReport({ runs: [], specs: [spec('cart.cy.js', tests)] }), ['run']).tests;

  it('keeps a short error and a key that survives different numbers and a moved line', () => {
    const before = entry(failing('expected 27.1 to equal 25.4\n    at Context.eval (cart.cy.js:11:5)', 11));
    const after = entry(failing('expected 31.9 to equal 25.4', 14));
    const [a] = Object.values(before);
    const [b] = Object.values(after);
    expect(a.e).toBe('expected 27.1 to equal 25.4'); // the stack line is left out
    expect(a.k).toMatch(/^[0-9a-f]{12}$/);
    expect(b.k).toBe(a.k);
    // Expected and received values are part of what people need to recognize the error.
    const [jest] = Object.values(
      entry(failing('expect(received).toBe(expected)\n\nExpected: 25.4\nReceived: 27.1', 3)),
    );
    expect(jest.e).toBe('expect(received).toBe(expected) · Expected: 25.4 · Received: 27.1');
    const [other] = Object.values(entry(failing('Timed out retrying after 4000ms: element not found', 11)));
    expect(other.k).not.toBe(a.k);
  });

  it('keeps the error of a flaky test, nothing for a clean pass, and cuts very long messages', () => {
    const flaky = makeTest('flaky', {
      flaky: true,
      attempts: [
        attempt({ status: 'failed', error: { name: 'Error', message: 'x'.repeat(500) } }),
        attempt({ index: 1 }),
      ],
    });
    const tests = entry(flaky, makeTest('clean'));
    expect(tests[flaky.id].e).toHaveLength(200);
    expect(tests[flaky.id]).toMatchObject({ s: 'passed', f: true });
    expect(tests[makeTest('clean').id]).toEqual({ s: 'passed', d: 100, p: 0 });
  });
});

describe('updateHistory', () => {
  it('replaces a regenerated run, keeps order and the most recent runs', () => {
    let history = updateHistory(undefined, run('a', 1, {}), 2);
    history = updateHistory(history, run('b', 2, {}), 2);
    history = updateHistory(history, run('b', 2, { x: r('passed') }), 2);
    expect(history.runs.map((x) => x.id)).toEqual(['a', 'b']);
    expect(history.runs[1].tests.x).toBeDefined();
    history = updateHistory(history, run('c', 3, {}), 2);
    expect(history.runs.map((x) => x.id)).toEqual(['b', 'c']);
    expect(history.schemaVersion).toBe(SCHEMA_VERSION);
  });
});

describe('history in writeReport', () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.restoreAllMocks();
  });

  function runOnce(dir: string, runId: string, status: 'passed' | 'failed', historyPath: string, out: string) {
    const writer = new ResultsWriter(dir);
    writer.prepare();
    const t = makeTest('total', { status, attempts: [attempt({ status })] });
    writer.writeSpec(spec('cart.cy.js', [t], { runId }));
    writer.writeRun({
      schemaVersion: SCHEMA_VERSION,
      runId,
      startedAt: runId === 'one' ? 1_000 : 2_000,
      finishedAt: runId === 'one' ? 1_500 : 2_500,
      environment: { framework: { name: 'cypress' } },
    });
    return writeReport({
      resultsDir: dir,
      outDir: out,
      templateHtml: '__LUMYN_DATA__',
      history: { path: historyPath },
    });
  }

  it('keeps history between runs and publishes a copy next to the report', () => {
    delete process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    const root = mkdtempSync(join(tmpdir(), 'lumyn-history-'));
    const historyPath = join(root, '.lumyn/history.json');
    const out = join(root, 'report');

    expect(runOnce(join(root, 'r1'), 'one', 'passed', historyPath, out).report.history).toBeUndefined();
    const { report } = runOnce(join(root, 'r2'), 'two', 'failed', historyPath, out);
    const [test] = report.specs[0].tests;
    expect(report.history?.tests[test.id]).toMatchObject({ change: 'new-failure', flakyScore: 0 });
    expect(loadHistory(historyPath)?.runs.map((x) => x.id)).toEqual(['one', 'two']);
    expect(JSON.parse(readFileSync(join(out, 'history.json'), 'utf8')).runs).toHaveLength(2);
  });

  it('embeds only the 30 most recent runs in the report, whatever the storage keeps', () => {
    delete process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    const root = mkdtempSync(join(tmpdir(), 'lumyn-history-limit-'));
    const historyPath = join(root, 'h.json');
    const old = Array.from({ length: 40 }, (_, i) => run(`old-${i}`, i + 1, { x: r('passed') }));
    writeFileSync(historyPath, JSON.stringify({ schemaVersion: SCHEMA_VERSION, runs: old }));
    const { report } = writeReport({
      resultsDir: (() => {
        const dir = join(root, 'r');
        const writer = new ResultsWriter(dir);
        writer.prepare();
        writer.writeSpec(spec('cart.cy.js', [makeTest('total')], { runId: 'now' }));
        writer.writeRun({
          schemaVersion: SCHEMA_VERSION,
          runId: 'now',
          startedAt: 9_000,
          finishedAt: 9_500,
          environment: { framework: { name: 'cypress' } },
        });
        return dir;
      })(),
      outDir: join(root, 'report'),
      templateHtml: '__LUMYN_DATA__',
      history: { path: historyPath, maxRuns: 100 },
    });
    expect(report.history?.runs).toHaveLength(30);
    expect(report.history?.runs[0].id).toBe('old-11');
    expect(loadHistory(historyPath)?.runs).toHaveLength(41); // the file itself keeps what `maxRuns` allows
  });

  it('leaves alone a history file written by a newer version of Lumyn', () => {
    delete process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = mkdtempSync(join(tmpdir(), 'lumyn-history-newer-'));
    const historyPath = join(root, 'h.json');
    const newer = JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, runs: [], somethingNew: true });
    writeFileSync(historyPath, newer);
    const { report } = runOnce(join(root, 'r1'), 'one', 'passed', historyPath, join(root, 'report'));
    expect(report.history).toBeUndefined();
    expect(readFileSync(historyPath, 'utf8')).toBe(newer);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/written by a newer version of Lumyn/);
  });

  it('warns in CI when the history storage was not chosen', () => {
    process.env.CI = 'true';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = mkdtempSync(join(tmpdir(), 'lumyn-history-ci-'));
    runOnce(join(root, 'r1'), 'one', 'passed', join(root, 'h.json'), join(root, 'report'));
    expect(warn.mock.calls.flat().join(' ')).toMatch(/lost when this CI job ends.*#history/);
  });

  it('resolves the default history file from the project root', () => {
    expect(resolveHistoryOptions(undefined, '/project')).toEqual({
      path: '/project/.lumyn/history.json',
      root: '/project',
    });
    expect(resolveHistoryOptions({ path: 'custom/h.json', maxRuns: 5 }, '/project')).toEqual({
      path: '/project/custom/h.json',
      root: '/project',
      maxRuns: 5,
    });
    expect(resolveHistoryOptions(false, '/project')).toBe(false);
  });
});
