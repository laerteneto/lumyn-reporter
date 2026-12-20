import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import { Collector, collector } from '../src/collector';
import LumynService, { LumynReporter } from '../src/index';
import { hookStop, lineOfTitle } from '../src/reporter';

const SPEC = [
  "describe('Cart', () => {",
  '  beforeEach(async () => {',
  "    await login('ana');",
  '  });',
  "  it('adds a product', async () => {});",
  '  it("calculates the total", async () => {});',
  '  it(`applies a coupon`, async () => {});',
  '});',
].join('\n');

function project() {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-parity-'));
  const file = join(root, 'test/cart.spec.ts');
  mkdirSync(join(root, 'test'));
  writeFileSync(file, SPEC);
  return { root, file };
}

function start(root: string, file: string, runner: object = {}) {
  const reporter = new LumynReporter({ rootDir: root });
  const stats = { specs: [pathToFileURL(file).href], capabilities: {}, specFileAttempt: 0, ...runner } as any;
  reporter.onRunnerStart(stats);
  return { reporter, end: () => reporter.onRunnerEnd(stats) };
}

function results(root: string) {
  const dir = join(root, 'lumyn-results');
  const read = (prefix: string) =>
    readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
  return { dir, spec: read('spec-')[0] as LumynSpecResult, run: read('run-')[0] as LumynRunInfo };
}

const stats = (title: string, extra: object = {}) => ({ title, start: new Date(), duration: 5, ...extra }) as any;

/** The error WebdriverIO gives every test a failing hook stopped. */
const stopped = (hook: string, forTest: string, file: string, cause = 'login exploded') => {
  const message = `Test skipped due to failure in hook ""${hook}" hook for "${forTest}"": ${cause}`;
  return Object.assign(new Error(message), {
    stack: `Error: ${message}\n    at Context.<anonymous> (${pathToFileURL(file).href}:3:11)`,
  });
};

/** Runs a command the way WebdriverIO reports it. */
function command(target: Collector, name: string, args: unknown[], result: unknown = null, error?: Error) {
  target.commandStart(name, args);
  target.commandEnd(name, args, result, error);
}

describe('@lumyn/webdriverio: what the other browser adapters also report', () => {
  beforeEach(() => {
    collector.recordingPage = false;
    collector.drain();
    collector.needsSnapshot = false;
    collector.muted = false;
    collector.capturing = false;
    collector.hook = undefined;
  });

  it('reads the hook, its test and the cause from the error of a stopped test', () => {
    expect(hookStop(new Error('Test skipped due to failure in hook ""before each" hook for "adds"": boom'))).toEqual({
      hook: 'before each',
      test: 'adds',
      cause: 'boom',
    });
    expect(
      hookStop(new Error('Test skipped due to failure in hook ""before all" hook for "says "hi""": a\nb'))?.cause,
    ).toBe('a\nb');
    expect(hookStop(new Error('expected 1 to be 2'))).toBeUndefined();
    expect(hookStop(undefined)).toBeUndefined();
  });

  it('fails the test whose hook failed and marks the tests the hook stopped as not run', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    for (const title of ['adds a product', 'calculates the total', 'applies a coupon']) {
      reporter.onTestStart();
      reporter.onTestFail(stats(title, { error: stopped('before each', 'adds a product', file) }));
    }
    reporter.onSuiteEnd();
    end();

    const [first, second, third] = results(root).spec.tests;
    expect(first).toMatchObject({ status: 'failed', flaky: false });
    const error = first.attempts[0].error!;
    // The cause, then the sentence the report reads the hook from. WebdriverIO's "Test skipped" text is gone.
    expect(error.message).toBe(
      'login exploded\n\nBecause this error occurred during a `before each` hook, the remaining tests of the suite were skipped.',
    );
    expect(error.stack).toMatch(/^Error: login exploded\n {4}at /);
    expect(error.codeFrame).toMatchObject({ file: 'test/cart.spec.ts', line: 3 });
    for (const test of [second, third]) {
      expect(test).toMatchObject({ status: 'skipped', attempts: [], durationMs: 0 });
    }
  });

  it('does the same for a "before all" hook, and when Mocha retries', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestStart();
    reporter.onTestRetry(stats('adds a product', { error: stopped('before all', 'adds a product', file) }));
    reporter.onTestStart();
    reporter.onTestFail(stats('adds a product', { error: stopped('before all', 'adds a product', file) }));
    reporter.onTestStart();
    reporter.onTestRetry(stats('calculates the total', { error: stopped('before all', 'adds a product', file) }));
    reporter.onTestStart();
    reporter.onTestFail(stats('calculates the total', { error: stopped('before all', 'adds a product', file) }));
    end();

    const [first, second] = results(root).spec.tests;
    expect(first.status).toBe('failed');
    expect(first.attempts).toHaveLength(2);
    expect(first.attempts[1].error?.message).toContain('during a `before all` hook');
    expect(second).toMatchObject({ status: 'skipped', attempts: [] });
  });

  it('finds the line where each test is declared', () => {
    expect(lineOfTitle(SPEC, 'adds a product')).toBe(5);
    expect(lineOfTitle(SPEC, 'calculates the total')).toBe(6);
    expect(lineOfTitle(SPEC, 'applies a coupon')).toBe(7);
    // A title built at run time is not written anywhere in the file.
    expect(lineOfTitle(SPEC, 'row 3 of the table')).toBeUndefined();
    expect(lineOfTitle(SPEC, '')).toBeUndefined();

    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onTestPass(stats('calculates the total'));
    reporter.onTestPass(stats('row 3 of the table'));
    end();
    const [known, dynamic] = results(root).spec.tests;
    expect(known.location).toEqual({ file: 'test/cart.spec.ts', line: 6 });
    expect(dynamic.location).toEqual({ file: 'test/cart.spec.ts' });
  });

  it('reports the base URL of the config', () => {
    const { root, file } = project();
    start(root, file, { config: { baseUrl: 'https://shop.example' } }).end();
    expect(results(root).run.environment.baseUrl).toBe('https://shop.example');

    const other = project();
    start(other.root, other.file, { config: {} }).end();
    expect(results(other.root).run.environment.baseUrl).toBeUndefined();
  });

  it('gives each step the URL of the page, ignoring the frames inside it', () => {
    const c = new Collector();
    command(c, 'url', ['/shop']);
    c.navigated({ context: 'tab', url: 'http://shop/' });
    command(c, 'click', []);
    c.frameCreated({ context: 'ad', parent: 'tab' });
    c.frameCreated({ context: 'popup', parent: null });
    c.navigated({ context: 'ad', url: 'http://ads/banner' });
    command(c, 'click', []);
    c.navigated({ context: 'tab', url: 'http://shop/#/cart' });
    c.navigated({ context: 'tab' });
    command(c, 'click', []);
    expect(c.drain().steps.map((step) => step.url)).toEqual([
      undefined,
      'http://shop/',
      'http://shop/',
      'http://shop/#/cart',
    ]);
    // The page stays where it is from one test to the next.
    command(c, 'click', []);
    expect(c.drain().steps[0].url).toBe('http://shop/#/cart');
  });

  it('follows the URL through the events the browser has', async () => {
    const listeners = new Map<string, (payload: any) => void>();
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      // This browser has no `historyUpdated` event.
      sessionSubscribe: async ({ events }: { events: string[] }) => {
        if (events.includes('browsingContext.historyUpdated')) throw new Error('unknown event');
      },
      on: (event: string, listener: (payload: any) => void) => listeners.set(event, listener),
    };
    await new LumynService({ replay: false }).before({}, [], browser);
    expect(collector.capturing).toBe(true);
    expect(listeners.has('browsingContext.historyUpdated')).toBe(false);
    listeners.get('browsingContext.contextCreated')!({ context: 'frame', parent: 'tab' });
    listeners.get('browsingContext.load')!({ context: 'frame', url: 'http://ads/' });
    listeners.get('browsingContext.fragmentNavigated')!({ context: 'tab', url: 'http://shop/#/cart' });
    command(collector, 'click', []);
    expect(collector.drain().steps[0].url).toBe('http://shop/#/cart');
  });

  it('marks the requests a mock of the test answered, and only those', () => {
    const c = new Collector();
    c.capturing = true;
    const answered: unknown[] = [];
    // What `browser.mock()` returns: it lists the requests it matched, and `respond` makes it answer them.
    const stub = { calls: [] as object[], respond: (body: unknown) => answered.push(body) };
    const watcher = { calls: [] as object[], respond: () => undefined };
    command(c, 'mock', ['**/recommendations'], stub);
    command(c, 'mock', ['**/orders'], watcher);
    stub.respond(['Mouse']);
    expect(answered).toEqual([['Mouse']]);

    const request = (id: string, url: string) => ({
      request: { request: id, url, method: 'GET', initiatorType: 'fetch' },
    });
    c.requestStart(request('1', 'http://api/recommendations'));
    c.requestEnd({ request: { request: '1' }, response: { status: 500 } });
    stub.calls.push({ request: { request: '1' } });
    // The other mock only watches: the server answered this one.
    c.requestStart(request('2', 'http://api/orders'));
    c.requestEnd({ request: { request: '2' }, response: { status: 500 } });
    watcher.calls.push({ request: { request: '2' } });
    c.requestStart(request('3', 'http://api/users'));
    c.requestEnd({ request: { request: '3' }, response: { status: 200 } });

    expect(c.drain().requests!.map((r) => [r.url, r.stubbed])).toEqual([
      ['http://api/recommendations', true],
      ['http://api/orders', undefined],
      ['http://api/users', undefined],
    ]);

    // Something that is not a mock, or a mock that lost its list, changes nothing.
    command(c, 'mock', ['x'], null);
    command(c, 'mock', ['x'], 'text');
    (stub as { calls: unknown }).calls = undefined;
    c.requestStart(request('4', 'http://api/later'));
    expect(c.drain().requests!.map((r) => r.stubbed)).toEqual([undefined]);
  });

  it('puts the screenshots the test takes itself in the report', () => {
    const { root, file } = project();
    const picture = join(root, 'shots/cart page.png');
    mkdirSync(join(root, 'shots'));
    writeFileSync(picture, 'saved');
    const { reporter, end } = start(root, file);
    reporter.onTestStart();
    // `saveScreenshot` takes the picture with `takeScreenshot` inside it: one screenshot, not two.
    collector.commandStart('saveScreenshot', [picture]);
    command(collector, 'takeScreenshot', [], Buffer.from('inner').toString('base64'));
    collector.commandEnd('saveScreenshot', [picture], null, undefined);
    command(collector, 'takeScreenshot', [], Buffer.from('in memory').toString('base64'));
    // One that failed, and one that never reached the disk, add nothing.
    command(collector, 'saveScreenshot', [join(root, 'shots/failed.png')], null, new Error('no such window'));
    command(collector, 'saveScreenshot', [join(root, 'shots/missing.png')]);
    reporter.onTestPass(stats('adds a product'));
    end();

    const { dir, spec } = results(root);
    const shots = spec.tests[0].attempts[0].screenshots;
    expect(shots.map((shot) => [shot.name, shot.contentType])).toEqual([
      ['cart page.png', 'image/png'],
      ['screenshot.png', 'image/png'],
    ]);
    expect(readFileSync(join(dir, shots[0].path), 'utf8')).toBe('saved');
    expect(readFileSync(join(dir, shots[1].path), 'utf8')).toBe('in memory');
    expect(shots.every((shot) => typeof shot.takenAt === 'number' && existsSync(join(dir, shot.path)))).toBe(true);
  });
});
