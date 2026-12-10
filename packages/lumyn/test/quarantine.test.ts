import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ResultsWriter,
  buildReport,
  failuresMarkdown,
  inQuarantine,
  loadQuarantine,
  quarantineEntry,
  resolveQuarantineOption,
  summarizeRun,
  summaryMarkdown,
  writeReport,
  type LumynQuarantineEntry,
} from '../src/index.js';
import { attempt, spec, test } from './fixtures.js';

const failed = (title: string, overrides: Parameters<typeof test>[1] = {}) =>
  test(title, {
    status: 'failed',
    attempts: [attempt({ status: 'failed', error: { name: 'AssertionError', message: 'expected 1 to equal 2' } })],
    ...overrides,
  });

const entry = (title: string, overrides: Partial<LumynQuarantineEntry> = {}): LumynQuarantineEntry => ({
  file: 'cypress/e2e/cart.cy.js',
  test: `Suite › ${title}`,
  ...overrides,
});

const report = (tests: ReturnType<typeof test>[], quarantine: LumynQuarantineEntry[]) =>
  buildReport({ runs: [], specs: [spec('cypress/e2e/cart.cy.js', tests)] }, { quarantine });

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('quarantine in the report', () => {
  it('keeps a quarantined failure out of the health score and the traffic light', () => {
    const tests = [test('opens the shop'), failed('pays', { severity: 'blocker' })];
    const without = report(tests, []);
    expect(without.quality).toMatchObject({ status: 'red', score: 20 });

    const withQuarantine = report(tests, [
      entry('pays', {
        reason: 'Payment sandbox is down',
        kind: 'environment',
        issue: 'https://github.com/a/b/issues/1',
      }),
    ]);
    expect(withQuarantine.quality).toMatchObject({ status: 'green', score: 100, reasons: [] });
    const pays = withQuarantine.specs[0].tests[1];
    expect(pays.status).toBe('failed');
    expect(pays.quarantine).toEqual({
      reason: 'Payment sandbox is down',
      kind: 'environment',
      issue: 'https://github.com/a/b/issues/1',
    });
    expect(inQuarantine(pays)).toBe(true);
    // The numbers stay honest: the test failed, and the report says how many failures are in quarantine.
    expect(withQuarantine.stats).toMatchObject({ failed: 1, quarantined: 1 });
    expect(withQuarantine.specs[0].stats.quarantined).toBe(1);
    expect(without.stats.quarantined).toBeUndefined();
  });

  it('does not count a quarantined test that is flaky or passed either', () => {
    const tests = [test('opens the shop'), test('loads prices', { flaky: true })];
    expect(report(tests, []).quality?.score).toBe(75);
    expect(report(tests, [entry('loads prices')]).quality?.score).toBe(100);
  });

  it('applies until the end of the "until" day, then the test counts again', () => {
    const tests = [test('opens the shop'), failed('pays')];
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-15T22:00:00Z'));
    const lastDay = report(tests, [entry('pays', { until: '2027-01-15' })]);
    expect(lastDay.specs[0].tests[1].quarantine).toEqual({ until: '2027-01-15' });
    expect(lastDay.quality?.status).toBe('green');

    vi.setSystemTime(new Date('2027-01-16T00:00:01Z'));
    const dayAfter = report(tests, [entry('pays', { until: '2027-01-15' })]);
    expect(dayAfter.specs[0].tests[1].quarantine).toEqual({ until: '2027-01-15', expired: true });
    expect(inQuarantine(dayAfter.specs[0].tests[1])).toBe(false);
    expect(dayAfter.quality).toMatchObject({ status: 'red', score: 50 });
    expect(dayAfter.stats.quarantined).toBeUndefined();
  });

  it('reports an entry with no test only when its spec file ran', () => {
    const built = report(
      [failed('pays')],
      [
        entry('pays'),
        entry('was renamed'),
        { file: 'cypress/e2e/login.cy.js', test: 'Suite › logs in' }, // that file was not part of this run
      ],
    );
    expect(built.quarantine).toEqual({
      unmatched: [{ file: 'cypress/e2e/cart.cy.js', test: 'Suite › was renamed' }],
    });
  });

  it('matches paths and titles written by hand a little differently', () => {
    const built = report([failed('pays')], [{ file: './cypress\\e2e\\cart.cy.js', test: 'Suite  ›  pays ' }]);
    expect(built.specs[0].tests[0].quarantine).toEqual({});
  });

  it('has no quarantine section without entries', () => {
    const built = buildReport({ runs: [], specs: [spec('a.cy.js', [failed('pays')])] });
    expect(built.quarantine).toBeUndefined();
    expect(built.specs[0].tests[0].quarantine).toBeUndefined();
  });

  it('gives the entry to paste for a test', () => {
    const pays = failed('pays');
    expect(quarantineEntry(pays, 'cypress/e2e/cart.cy.js')).toEqual({
      file: 'cypress/e2e/cart.cy.js',
      test: 'Suite › pays',
      reason: '',
      kind: 'test',
      issue: '',
    });
  });
});

describe('the quarantine file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumyn-quarantine-'));
  const write = (name: string, content: unknown) => {
    const file = join(dir, name);
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    return file;
  };

  it('reads the entries and skips the ones with a mistake, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const file = write('lumyn.quarantine.json', {
      tests: [
        { file: 'a.cy.js', test: 'Suite › a', reason: ' flaky since the upgrade ', kind: 'test', until: '2027-01-31' },
        { file: 'a.cy.js' },
        { file: 'a.cy.js', test: 'Suite › b', kind: 'cosmic rays' },
        { file: 'a.cy.js', test: 'Suite › c', until: 'next week' },
        { file: 'a.cy.js', test: 'Suite › d', reason: '', kind: '', issue: '' },
      ],
    });
    expect(loadQuarantine(file)).toEqual([
      { file: 'a.cy.js', test: 'Suite › a', reason: 'flaky since the upgrade', kind: 'test', until: '2027-01-31' },
      { file: 'a.cy.js', test: 'Suite › d' },
    ]);
    expect(warn.mock.calls.map(([message]) => String(message).replace(/^.*: entry/, 'entry'))).toEqual([
      'entry 2 skipped, it has no "test".',
      'entry 3 skipped, "kind" must be product, test, environment.',
      'entry 4 skipped, "until" must be a date like 2027-01-31.',
    ]);
  });

  it('never throws: a broken or missing file is a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(loadQuarantine(write('broken.json', '{ not json'))).toBeUndefined();
    expect(loadQuarantine(write('shape.json', { quarantine: [] }))).toBeUndefined();
    expect(loadQuarantine(join(dir, 'missing.json'))).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('resolves the adapter option from the project root', () => {
    expect(resolveQuarantineOption(false, dir)).toBe(false);
    expect(resolveQuarantineOption('config/quarantine.json', dir)).toBe(join(dir, 'config/quarantine.json'));
    expect(resolveQuarantineOption(undefined, dir)).toBe(join(dir, 'lumyn.quarantine.json'));
    expect(resolveQuarantineOption(undefined, mkdtempSync(join(tmpdir(), 'lumyn-empty-')))).toBe(false);
  });

  it('is applied by writeReport and shows in report.json and failures.md', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const results = mkdtempSync(join(tmpdir(), 'lumyn-quarantine-results-'));
    const out = mkdtempSync(join(tmpdir(), 'lumyn-quarantine-out-'));
    new ResultsWriter(results).writeSpec(spec('cypress/e2e/cart.cy.js', [test('opens the shop'), failed('pays')]));
    const file = write('applied.json', {
      tests: [entry('pays', { reason: 'Known bug', kind: 'product' }), entry('is gone')],
    });
    const options = { resultsDir: results, outDir: out, templateHtml: '<script>__LUMYN_DATA__</script>' };

    const { report: built } = writeReport({ ...options, quarantine: file });
    expect(built.quality?.status).toBe('green');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no test "Suite › is gone" in cypress/e2e/cart.cy.js'));
    const saved = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')) as typeof built;
    expect(saved.specs[0].tests[1].quarantine).toEqual({ reason: 'Known bug', kind: 'product' });
    const markdown = readFileSync(join(out, 'failures.md'), 'utf8');
    expect(markdown).toContain('1 of 2 tests failed (1 in quarantine)');
    expect(markdown).toContain(
      '- In quarantine: a known failure that does not count in the health score for now. Known bug · kind of problem: product',
    );

    expect(writeReport({ ...options, quarantine: false }).report.quality?.status).toBe('red');
  });
});

describe('quarantine in the summary', () => {
  it('lists quarantined failures apart from the ones that count', () => {
    const tests = [test('opens the shop'), failed('pays'), failed('logs in')];
    const built = report(tests, [entry('pays')]);
    built.history = {
      runs: [],
      removed: [],
      tests: {
        [tests[1].id]: { results: [], flakyScore: 0, change: 'new-failure' },
        [tests[2].id]: { results: [], flakyScore: 0, change: 'new-failure' },
      },
    };
    const summary = summarizeRun(built);
    expect(summary.failed.map((t) => t.title)).toEqual(['Suite › logs in']);
    expect(summary.quarantined.map((t) => t.title)).toEqual(['Suite › pays']);
    expect(summary.changes).toEqual({ newFailures: 1, fixed: 0, stillFailing: 0 });

    const markdown = summaryMarkdown(summary);
    expect(markdown).toContain('2 failed (1 in quarantine)');
    expect(markdown).toContain('<details><summary>1 failure in quarantine (it does not count)</summary>');
    expect(markdown.match(/^\| Suite › /gm)).toHaveLength(1);
    expect(failuresMarkdown(built)).toContain('- In quarantine: a known failure');
  });
});
