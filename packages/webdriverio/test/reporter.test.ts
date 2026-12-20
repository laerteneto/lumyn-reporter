import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import LumynService, {
  LumynLauncher,
  LumynReporter,
  launcher,
  mergeSpecAttempts,
  parseWdioError,
  projectOf,
} from '../src/index';

/** A project folder with one spec file whose fourth line is the failing assertion. */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-'));
  const file = join(root, 'test/cart.spec.ts');
  mkdirSync(join(root, 'test'));
  writeFileSync(file, ['a', 'b', 'c', "  await expect($('#total')).toHaveText('25.40');"].join('\n'));
  return { root, file };
}

/** What WebdriverIO gives for a failed `expect`: the stack names the spec file as a file URL. */
const failure = (file: string, message = 'Expect $(`#total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"') =>
  Object.assign(new Error(message), {
    stack: `Error: ${message}\n    at Context.<anonymous> (${pathToFileURL(file).href}:4:33)`,
  });

let clock = 1_700_000_000_000;
const test = (title: string, extra: object = {}) => {
  clock += 1000;
  return { title, start: new Date(clock), duration: 120, body: 'async () => {}', ...extra } as any;
};

function start(root: string, file: string, options: object = {}, runner: object = {}) {
  const reporter = new LumynReporter({ rootDir: root, ...options });
  const stats = {
    cid: '0-0',
    specs: [pathToFileURL(file).href],
    capabilities: { browserName: 'MicrosoftEdge', browserVersion: '140.0' },
    isMultiRemote: false,
    specFileAttempt: 0,
    ...runner,
  } as any;
  reporter.onRunnerStart(stats);
  return { reporter, end: () => reporter.onRunnerEnd(stats) };
}

function results(root: string) {
  const dir = join(root, 'lumyn-results');
  const read = (prefix: string) =>
    readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
  return { specs: read('spec-') as LumynSpecResult[], runs: read('run-') as LumynRunInfo[] };
}

describe('@lumyn/webdriverio', () => {
  it('turns a WebdriverIO error into an error with a code frame', () => {
    const { root, file } = project();
    const error = parseWdioError(failure(file), file, root);
    expect(error.name).toBe('Error');
    expect(error.message).toBe('Expect $(`#total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"');
    expect(error.codeFrame).toMatchObject({ file: 'test/cart.spec.ts', line: 4, column: 33 });
    expect(parseWdioError('plain text', file, root)).toMatchObject({ name: 'Error', message: 'plain text' });
  });

  it('writes the tests of a spec file with their suites, tags and status', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file, { reportTitle: 'Shop', environment: { 'App version': '1.0.0' } });
    reporter.onSuiteStart({ title: 'Cart @checkout' } as any);
    reporter.onTestPass(test('adds a product @smoke'));
    reporter.onTestFail(test('calculates the total', { error: failure(file) }));
    reporter.onSuiteStart({ title: 'Coupons' } as any);
    reporter.onTestSkip(test('applies a coupon', { duration: 0 }));
    reporter.onSuiteEnd();
    reporter.onSuiteEnd();
    end();

    const { specs, runs } = results(root);
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({ relativePath: 'test/cart.spec.ts', name: 'cart.spec.ts', runId: runs[0].runId });
    const [passed, failed, skipped] = specs[0].tests;
    expect(passed).toMatchObject({
      title: 'adds a product @smoke',
      fullTitle: 'Cart @checkout › adds a product @smoke',
      status: 'passed',
      flaky: false,
      tags: ['checkout', 'smoke'],
      body: 'async () => {}',
    });
    expect(passed.attempts).toHaveLength(1);
    // The line of a test is where it is declared, never where it failed: this title is not written in the file.
    expect(failed).toMatchObject({ status: 'failed', location: { file: 'test/cart.spec.ts' } });
    expect(failed.location?.line).toBeUndefined();
    expect(failed.attempts[0].error?.codeFrame?.line).toBe(4);
    // Left out on purpose: no attempt, and its suites are the two it is nested in.
    expect(skipped).toMatchObject({
      status: 'pending',
      attempts: [],
      titlePath: ['Cart @checkout', 'Coupons', 'applies a coupon'],
    });
    expect(new Set(specs[0].tests.map((t) => t.id)).size).toBe(3);

    expect(runs[0]).toMatchObject({ title: 'Shop' });
    expect(runs[0].environment).toMatchObject({
      framework: { name: 'webdriverio' },
      browser: { name: 'edge', version: '140.0' },
      custom: { 'App version': '1.0.0' },
    });
  });

  it('keeps the failed attempts of a test that passes on a Mocha retry', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestRetry(test('loads eventually', { error: failure(file) }));
    reporter.onTestPass(test('loads eventually'));
    reporter.onTestRetry(test('never loads', { error: failure(file) }));
    reporter.onTestFail(test('never loads', { error: failure(file) }));
    end();

    const [flaky, broken] = results(root).specs[0].tests;
    expect(flaky).toMatchObject({ status: 'passed', flaky: true, durationMs: 240 });
    expect(flaky.attempts.map((a) => [a.index, a.status])).toEqual([
      [0, 'failed'],
      [1, 'passed'],
    ]);
    expect(flaky.attempts[0].error?.message).toContain('Expected: "25.40"');
    expect(broken).toMatchObject({ status: 'failed', flaky: false });
    expect(broken.attempts).toHaveLength(2);
  });

  it('fails a test whose "after each" hook failed, and leaves "before" hooks to the tests', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestPass(test('first'));
    reporter.onTestPass(test('second'));
    reporter.onHookEnd({
      title: '"after each" hook for Cart',
      currentTest: 'first',
      error: failure(file, 'cleanup exploded'),
    } as any);
    // WebdriverIO already fails the tests a `before each` hook stopped: the hook itself changes nothing.
    reporter.onHookEnd({ title: '"before each" hook for Cart', currentTest: 'second', error: new Error('x') } as any);
    end();

    const [first, second] = results(root).specs[0].tests;
    expect(first).toMatchObject({ status: 'failed', flaky: false });
    expect(first.attempts[0].status).toBe('failed');
    // The error of the hook, and the sentence the report reads the hook from.
    expect(first.attempts[0].error?.message).toBe(
      'cleanup exploded\n\nBecause this error occurred during an `after each` hook, the remaining tests of the suite were skipped.',
    );
    expect(second.status).toBe('passed');
  });

  it('joins the runs of a spec file that WebdriverIO ran again (specFileRetries)', () => {
    const { root, file } = project();
    const first = start(root, file);
    first.reporter.onSuiteStart({ title: 'Cart' } as any);
    first.reporter.onTestPass(test('adds a product'));
    first.reporter.onTestFail(test('calculates the total', { error: failure(file) }));
    first.end();

    // The retry is a new worker: a new reporter, told that the file already ran once.
    const second = start(root, file, {}, { specFileAttempt: 1 });
    second.reporter.onSuiteStart({ title: 'Cart' } as any);
    second.reporter.onTestPass(test('adds a product'));
    second.reporter.onTestPass(test('calculates the total'));
    second.end();

    const { specs } = results(root);
    expect(specs).toHaveLength(1);
    const [steady, flaky] = specs[0].tests;
    expect(steady).toMatchObject({ status: 'passed', flaky: false });
    expect(steady.attempts).toHaveLength(1);
    expect(flaky).toMatchObject({ status: 'passed', flaky: true });
    expect(flaky.attempts.map((a) => [a.index, a.status])).toEqual([
      [0, 'failed'],
      [1, 'passed'],
    ]);
  });

  it('keeps a test the second run of a file did not reach', () => {
    const spec = (tests: object[], startedAt: number) =>
      ({ id: 's', startedAt, durationMs: 100, tests }) as unknown as LumynSpecResult;
    const merged = mergeSpecAttempts(
      spec(
        [
          { id: 'a', status: 'failed', attempts: [{ index: 0, durationMs: 5 }] },
          { id: 'b', status: 'passed' },
        ],
        1000,
      ),
      spec([{ id: 'a', status: 'failed', attempts: [{ index: 0, durationMs: 7 }] }], 3000),
    );
    expect(merged).toMatchObject({ startedAt: 1000, durationMs: 2100 });
    expect(merged.tests.map((t) => t.id)).toEqual(['a', 'b']);
    expect(merged.tests[0]).toMatchObject({ flaky: false, durationMs: 12 });
    expect(merged.tests[0].attempts.map((a) => a.index)).toEqual([0, 1]);
  });

  it('says so when a spec file could not run at all', () => {
    const { root, file } = project();
    start(root, file, {}, { failures: 1 }).end();
    const [broken] = results(root).specs;
    expect(broken.tests).toEqual([]);
    expect(broken.error).toContain('could not run this spec file');

    // A file with no test and no failure is just empty.
    const empty = project();
    start(empty.root, empty.file, {}, { failures: 0 }).end();
    expect(results(empty.root).specs[0].error).toBeUndefined();
  });

  it('names the results of each capability only when the config has several', () => {
    expect(projectOf([{ browserName: 'chrome' }], '0-0')).toBeUndefined();
    expect(projectOf({ browserA: {} }, '0-0')).toBeUndefined();
    const two = [{ browserName: 'chrome' }, { browserName: 'MicrosoftEdge' }];
    expect([projectOf(two, '0-3'), projectOf(two, '1-0')]).toEqual(['chrome', 'edge']);
    const same = [{ browserName: 'chrome' }, { capabilities: { browserName: 'chrome' } }, {}];
    expect(['0-0', '1-0', '2-0'].map((cid) => projectOf(same, cid))).toEqual(['chrome 1', 'chrome 2', 'capability 3']);
  });

  it('keeps the specs of two capabilities in two files', () => {
    const { root, file } = project();
    for (const name of ['chrome', 'firefox']) {
      const { reporter, end } = start(root, file, { project: name }, { capabilities: { browserName: name } });
      reporter.onTestPass(test('adds a product'));
      end();
    }
    const { specs } = results(root);
    expect(specs.map((spec) => spec.project).sort()).toEqual(['chrome', 'firefox']);
    expect(specs[0].tests[0].id).not.toBe(specs[1].tests[0].id);
  });

  it('registers the reporter in each worker, once, with the options of the service', () => {
    const config = {
      rootDir: '/project',
      capabilities: [{ browserName: 'chrome' }, { browserName: 'firefox' }],
      reporters: ['spec'] as unknown[],
    };
    const service = new LumynService({ resultsDir: 'out', reportTitle: 'Shop', environment: { a: 'b' } });
    service.beforeSession(config, {}, [], '1-0');
    service.beforeSession(config, {}, [], '1-0');
    expect(config.reporters).toEqual([
      'spec',
      [
        LumynReporter,
        { resultsDir: 'out', rootDir: '/project', reportTitle: 'Shop', environment: { a: 'b' }, project: 'firefox' },
      ],
    ]);
  });

  it('cleans the results when the run starts and can leave the report to the CLI', () => {
    const { root } = project();
    const stale = join(root, 'lumyn-results/spec-old.json');
    mkdirSync(join(root, 'lumyn-results'));
    writeFileSync(stale, '{}');
    expect(launcher).toBe(LumynLauncher);
    const service = new LumynLauncher({ generateReport: false }, [], { rootDir: root });
    service.onPrepare({ rootDir: root });
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(join(root, 'lumyn-results'))).toBe(true);
    service.onComplete();
    expect(existsSync(join(root, 'lumyn-report'))).toBe(false);
  });

  it('keeps the results of earlier runs with cleanResults: false (several runs into one folder)', () => {
    const { root } = project();
    mkdirSync(join(root, 'lumyn-results'));
    writeFileSync(join(root, 'lumyn-results/spec-old.json'), '{}');
    new LumynLauncher({ cleanResults: false }, [], { rootDir: root }).onPrepare();
    expect(readdirSync(join(root, 'lumyn-results'))).toEqual(['spec-old.json']);
  });
});
