import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynSpecResult } from '@lumyn/core';
import { Collector, collector } from '../src/collector';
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

  // Found by a suite written to be hard on the adapter (lumyn-ci-examples, Dec 2026).
  it('keeps the status of a request whose page left before the answer ended', () => {
    const target = new Collector();
    target.capturing = true;
    const request = { request: '7', url: 'https://shop.test/api/stock', method: 'GET', initiatorType: 'fetch' };
    target.requestStart({ request });
    // The headers came with the status; the test ended and the next page was opened before the body did.
    target.requestAnswered({ request, response: { status: 500 } });
    expect(target.drain().requests).toMatchObject([{ url: 'https://shop.test/api/stock', status: 500 }]);
    // An answer for a request nobody saw start changes nothing.
    expect(() => target.requestAnswered({ request: { request: '8' }, response: { status: 200 } })).not.toThrow();
  });

  it('marks the requests a mock answered even when the test restores the mock', () => {
    const target = new Collector();
    target.capturing = true;
    const calls: object[] = [];
    const mock = {
      calls,
      respond: () => undefined,
      restore: () => void calls.splice(0),
    };
    target.commandStart('mock', ['**/api/recommendations']);
    target.commandEnd('mock', ['**/api/recommendations'], mock, undefined);
    mock.respond();
    target.requestStart({
      request: { request: '1', url: 'https://shop.test/api/recommendations', initiatorType: 'fetch' },
    });
    target.requestStart({ request: { request: '2', url: 'https://shop.test/api/products', initiatorType: 'fetch' } });
    calls.push({ request: { request: '1' } });
    // `restore` empties the calls of the mock, and its call to the browser is shown by its own name.
    mock.restore();
    target.commandStart('networkRemoveIntercept', [{ intercept: 'abc' }]);
    target.commandEnd('networkRemoveIntercept', [{ intercept: 'abc' }], null, undefined);
    const collected = target.drain();
    expect(collected.requests?.map((entry) => [entry.url.split('/').pop(), entry.stubbed])).toEqual([
      ['recommendations', true],
      ['products', undefined],
    ]);
    expect(collected.steps.map((step) => [step.name, step.message])).toEqual([
      ['mock', '**/api/recommendations'],
      ['restore', 'mock'],
    ]);
  });

  it('gives each step the URL of the tab or frame its command was called on', () => {
    const target = new Collector();
    target.navigated({ context: 'shop', url: 'https://shop.test/' });
    target.navigated({ context: 'details', url: 'https://shop.test/details.html' });
    target.frameCreated({ context: 'newsletter', parent: 'shop' });
    const run = (name: string, context: string) => {
      target.commandStart(name, []);
      // What WebdriverIO asks the browser for names the context of the command.
      target.commandStart('browsingContextLocateNodes', [{ context, locator: { type: 'css', value: 'h1' } }]);
      target.commandEnd('browsingContextLocateNodes', [], [], undefined);
      target.commandEnd(name, [], null, undefined);
    };
    run('$', 'details');
    run('getText', 'shop');
    // A frame is part of its tab.
    run('click', 'newsletter');
    run('$', 'details');
    // The tab was closed: the next step is back in the one that is left, whatever it asks the browser.
    target.contextClosed({ context: 'details' });
    target.commandStart('pause', [10]);
    target.commandEnd('pause', [10], null, undefined);
    // An assertion reads its element in a context too.
    target.assertionStart({ matcherName: 'toHaveText', expectedValue: 'Details' });
    target.commandStart('scriptCallFunction', [{ target: { context: 'shop' } }]);
    target.commandEnd('scriptCallFunction', [], null, undefined);
    target.assertionEnd({ matcherName: 'toHaveText', result: { pass: true } });
    expect(target.drain().steps.map((step) => [step.name, step.url])).toEqual([
      ['$', 'https://shop.test/details.html'],
      ['getText', 'https://shop.test/'],
      ['click', 'https://shop.test/'],
      ['$', 'https://shop.test/details.html'],
      ['pause', 'https://shop.test/'],
      ['expect', 'https://shop.test/'],
    ]);
  });

  it('takes no failure picture of a test that left itself out', async () => {
    let pictures = 0;
    const browser = {
      takeScreenshot: async () => {
        pictures += 1;
        return 'cG5n';
      },
    };
    const service = new LumynService({ replay: false });
    await service.before({}, [], browser);
    await service.beforeTest();
    await service.afterTest({}, {}, { passed: false, skipped: true });
    expect(pictures).toBe(0);
    await service.beforeTest();
    await service.afterTest({}, {}, { passed: false });
    expect(pictures).toBe(1);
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
