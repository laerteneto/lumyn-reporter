import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynSpecResult } from '@lumyn/core';
import { collector } from '../src/collector';
import LumynService, { LumynReporter, type LumynReporterOptions } from '../src/index';
import { hookStop, MAX_STEPS } from '../src/reporter';

function project(files: Record<string, string> = { 'test/cart.spec.ts': 'x' }) {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-final-'));
  const paths = Object.entries(files).map(([name, source]) => {
    const file = join(root, name);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, source);
    return file;
  });
  return { root, file: paths[0], paths };
}

function start(root: string, files: string[], options: LumynReporterOptions = {}, runner: object = {}) {
  const reporter = new LumynReporter({ rootDir: root, ...options });
  const specs = files.map((file) => pathToFileURL(file).href);
  const stats = { specs, capabilities: {}, specFileAttempt: 0, ...runner } as any;
  reporter.onRunnerStart(stats);
  return { reporter, end: () => reporter.onRunnerEnd(stats) };
}

function specs(root: string): LumynSpecResult[] {
  const dir = join(root, 'lumyn-results');
  return readdirSync(dir)
    .filter((name) => name.startsWith('spec-'))
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as LumynSpecResult)
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

const stats = (title: string, extra: object = {}) => ({ title, start: new Date(), duration: 40, ...extra }) as any;

function command(name: string, args: unknown[]) {
  collector.commandStart(name, args);
  collector.commandEnd(name, args, null, undefined);
}

/** What a second, independent audit against the Cypress and Playwright adapters found (Dec 2026). */
describe('@lumyn/webdriverio: cases found by the final audit', () => {
  beforeEach(() => {
    collector.recordingPage = false;
    collector.drain();
    collector.muted = false;
    collector.hook = undefined;
  });

  it('reads the hook from every title Mocha gives it', () => {
    const stop = (title: string) => hookStop(new Error(`Test skipped due to failure in hook "${title}": boom`));
    expect(stop('"before each" hook: sign in for "adds"')).toEqual({
      hook: 'before each',
      test: 'adds',
      cause: 'boom',
    });
    expect(stop('"before all" hook in "Cart"')).toEqual({ hook: 'before all', test: undefined, cause: 'boom' });
    expect(stop('"before all" hook: seed in "Cart"')).toMatchObject({ hook: 'before all', cause: 'boom' });
    expect(stop('"after each" hook for "adds"')).toMatchObject({ hook: 'after each', test: 'adds' });
  });

  it('fails one test, and only one, for a hook that names none', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, [file]);
    const error = new Error('Test skipped due to failure in hook ""before all" hook in "Shop"": no database');
    reporter.onSuiteStart({ title: 'Shop' } as any);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    for (const title of ['adds', 'removes']) {
      reporter.onTestStart();
      reporter.onTestFail(stats(title, { error }));
    }
    reporter.onSuiteEnd();
    reporter.onSuiteEnd();
    end();

    const [first, second] = specs(root)[0].tests;
    expect(first).toMatchObject({ status: 'failed' });
    expect(first.attempts[0].error?.message).toMatch(
      /^no database\n\nBecause this error occurred during a `before all`/,
    );
    expect(second).toMatchObject({ status: 'skipped', attempts: [] });
  });

  it('keeps two tests of a suite that have the same title', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, [file]);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestStart();
    reporter.onTestRetry(stats('adds', { error: new Error('first try') }));
    reporter.onTestStart();
    reporter.onTestFail(stats('adds', { error: new Error('wrong total') }));
    reporter.onTestStart();
    reporter.onTestPass(stats('adds'));
    // An `after each` hook that fails is of the test that just ended: the second one.
    reporter.onHookEnd({
      title: '"after each" hook for "adds"',
      currentTest: 'adds',
      error: new Error('cleanup'),
    } as any);
    reporter.onSuiteEnd();
    end();

    const tests = specs(root)[0].tests;
    expect(tests.map((test) => [test.title, test.status, test.attempts.length])).toEqual([
      ['adds', 'failed', 2],
      ['adds', 'failed', 1],
    ]);
    expect(tests[0].id).not.toBe(tests[1].id);
    expect(tests[0].attempts[1].error?.message).toBe('wrong total');
    expect(tests[1].attempts[0].error?.message).toContain('cleanup');
  });

  it('keeps what a test did before it left itself out with that test', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, [file]);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestStart(stats('adds'));
    command('click', ['#add']);
    reporter.onTestPass(stats('adds'));
    // `this.skip()` inside the test, after a command.
    reporter.onTestStart(stats('recommends'));
    command('url', ['/shop']);
    reporter.onTestPending(stats('recommends'));
    // `it.skip`: it never started.
    reporter.onTestPending(stats('later'));
    reporter.onSuiteEnd();
    end();

    const [adds, recommends, later] = specs(root)[0].tests;
    expect(adds.attempts[0].steps.map((step) => step.name)).toEqual(['click']);
    expect(recommends).toMatchObject({ status: 'pending', flaky: false });
    expect(recommends.attempts.map((attempt) => attempt.status)).toEqual(['pending']);
    expect(recommends.attempts[0].steps.map((step) => step.name)).toEqual(['url']);
    expect(later).toMatchObject({ status: 'pending', attempts: [] });
  });

  it('reports each file of a worker that runs several as one', () => {
    const { root, paths } = project({
      'test/a.spec.ts': "it('first', () => {});\n\nit('same', () => {});",
      'test/b.spec.ts': "\n\n\nit('same', () => {});",
    });
    const { reporter, end } = start(root, paths);
    const [a, b] = paths.map((path) => pathToFileURL(path).href);
    reporter.onSuiteStart({ title: 'A', file: a } as any);
    reporter.onTestStart();
    reporter.onTestPass(stats('first', { file: a }));
    reporter.onTestStart();
    reporter.onTestPass(stats('same', { file: a }));
    reporter.onSuiteEnd();
    reporter.onSuiteStart({ title: 'B', file: b } as any);
    reporter.onTestStart();
    reporter.onTestPass(stats('same', { file: b }));
    reporter.onSuiteEnd();
    end();

    const [first, second] = specs(root);
    expect(first).toMatchObject({ relativePath: 'test/a.spec.ts', name: 'a.spec.ts' });
    expect(first.tests.map((test) => [test.title, test.location?.line])).toEqual([
      ['first', 1],
      ['same', 3],
    ]);
    expect(second.relativePath).toBe('test/b.spec.ts');
    expect(second.tests.map((test) => [test.title, test.location])).toEqual([
      ['same', { file: 'test/b.spec.ts', line: 4 }],
    ]);
    expect(first.id).not.toBe(second.id);
  });

  it('fails a Cucumber scenario whose Before or After hook failed', () => {
    const { root, file } = project({ 'features/cart.feature': 'Feature: Cart\n  Scenario: A\n  Scenario: B' });
    const { reporter, end } = start(root, [file], {}, { config: { framework: 'cucumber' } });
    reporter.onSuiteStart({ title: 'Cart', type: 'feature' } as any);
    // A failing `Before`: Cucumber skips every step and reports no failed one.
    reporter.onSuiteStart({ title: 'A', type: 'scenario' } as any);
    reporter.onHookEnd({ title: 'Before', error: new Error('no session') } as any);
    reporter.onTestStart(stats('Given a cart'));
    reporter.onTestSkip(stats('Given a cart'));
    reporter.onSuiteEnd();
    // A failing `After`: every step passed.
    reporter.onSuiteStart({ title: 'B', type: 'scenario' } as any);
    reporter.onTestStart(stats('Given a cart'));
    reporter.onTestPass(stats('Given a cart'));
    reporter.onHookEnd({ title: 'After', error: new Error('cleanup failed') } as any);
    // A hook that passed changes nothing.
    reporter.onHookEnd({ title: 'After' } as any);
    reporter.onSuiteEnd();
    reporter.onSuiteEnd();
    end();

    const tests = specs(root)[0].tests;
    expect(tests.map((test) => [test.title, test.status, test.attempts[0]?.error?.message])).toEqual([
      ['A', 'failed', 'no session'],
      ['B', 'failed', 'cleanup failed'],
    ]);
  });

  it('keeps the video of a test WebdriverIO retried by itself until it passed', () => {
    const { root, file } = project();
    const video = join(root, 'video.webm');
    writeFileSync(video, 'webm');
    const { reporter, end } = start(root, [file], { video: 'on-failure' });
    reporter.onTestStart();
    collector.testRerun(1);
    collector.video = { path: video };
    reporter.onTestPass(stats('loads eventually'));
    end();

    const attempts = specs(root)[0].tests[0].attempts;
    expect(attempts.map((attempt) => [attempt.status, (attempt.attachments ?? []).map((a) => a.name)])).toEqual([
      ['failed', ['video']],
      ['passed', []],
    ]);
  });

  it('gives the steps of `lumyn.step` the URL of the page', () => {
    collector.navigated({ url: 'https://shop.test/cart' });
    collector.runtime({
      type: 'step:start',
      step: { id: 's1', name: 'step', message: 'pay', state: 'pending', kind: 'parent', startedAt: 1 },
    } as any);
    expect(collector.drain().steps[0]).toMatchObject({ message: 'pay', url: 'https://shop.test/cart' });
  });

  it('asks a browser without WebDriver BiDi where the page is, after the commands that can change it', async () => {
    const asked: string[] = [];
    const browser = {
      isBidi: false,
      takeScreenshot: async () => '',
      getUrl: async () => {
        asked.push('getUrl');
        return 'https://shop.test/welcome';
      },
    };
    const service = new LumynService({ replay: false });
    await service.before({}, [], browser);
    collector.drain();
    collector.navigated({ url: 'https://shop.test/login' });
    service.beforeCommand('getText', []);
    await service.afterCommand('getText', [], 'hi');
    expect(asked).toEqual([]);
    service.beforeCommand('click', []);
    await service.afterCommand('click', [], null);
    expect(asked).toEqual(['getUrl']);
    service.beforeCommand('getText', []);
    await service.afterCommand('getText', [], 'Welcome');
    expect(collector.drain().steps.map((step) => [step.name, step.url])).toEqual([
      ['getText', 'https://shop.test/login'],
      ['click', 'https://shop.test/login'],
      ['getText', 'https://shop.test/welcome'],
    ]);
    // With BiDi the events tell: nothing is asked.
    const bidi = new LumynService({ replay: false });
    await bidi.before({}, [], { ...browser, isBidi: true });
    await bidi.afterCommand('click', [], null);
    expect(asked).toEqual(['getUrl']);
    collector.drain();
  });

  it('keeps the first steps of an attempt with thousands of them', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, [file]);
    reporter.onTestStart();
    for (let index = 0; index < MAX_STEPS + 50; index++) command('click', [`#item-${index}`]);
    reporter.onTestPass(stats('clicks a lot'));
    end();
    expect(specs(root)[0].tests[0].attempts[0].steps).toHaveLength(MAX_STEPS);
  });
});
