import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ResultsWriter,
  SCHEMA_VERSION,
  analyzeHistory,
  flakyScore,
  loadHistory,
  resolveHistoryOptions,
  updateHistory,
  writeReport,
  type LumynHistoryResult,
  type LumynHistoryRun,
} from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const r = (s: LumynHistoryResult['s'], d = 100, f?: true): LumynHistoryResult => ({ s, d, ...(f ? { f } : {}) });

function run(id: string, startedAt: number, tests: Record<string, LumynHistoryResult>): LumynHistoryRun {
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

  it('warns in CI when the history storage was not chosen', () => {
    process.env.CI = 'true';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const root = mkdtempSync(join(tmpdir(), 'lumyn-history-ci-'));
    runOnce(join(root, 'r1'), 'one', 'passed', join(root, 'h.json'), join(root, 'report'));
    expect(warn.mock.calls.flat().join(' ')).toMatch(/lost when this CI job ends.*#history/);
  });

  it('resolves the default history file from the project root', () => {
    expect(resolveHistoryOptions(undefined, '/project')).toEqual({ path: '/project/.lumyn/history.json' });
    expect(resolveHistoryOptions({ path: 'custom/h.json', maxRuns: 5 }, '/project')).toEqual({
      path: '/project/custom/h.json',
      maxRuns: 5,
    });
    expect(resolveHistoryOptions(false, '/project')).toBe(false);
  });
});
