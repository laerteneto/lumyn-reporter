import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { detectPractices, type LumynRunInfo, type LumynSpecResult } from '@lumyn/core';
import { Collector, collector } from '../src/collector';
import LumynService, { LumynReporter, type LumynReporterOptions } from '../src/index';
import { lineOfScenario, parseWdioError } from '../src/reporter';

const FEATURE = [
  '@checkout',
  'Feature: Cart',
  '',
  '  @smoke',
  '  Scenario: Cart total',
  '    Given I am signed in',
  '    Then the cart total is "25.40"',
  '',
  '  Scenario Outline: Adding <product>',
  '    When I add the "<product>" to the cart',
].join('\n');

function project(name = 'test/cart.spec.ts', source = 'x') {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-frameworks-'));
  const file = join(root, name);
  mkdirSync(join(root, name, '..'), { recursive: true });
  writeFileSync(file, source);
  return { root, file };
}

function start(root: string, file: string, options: LumynReporterOptions = {}, runner: object = {}) {
  const reporter = new LumynReporter({ rootDir: root, ...options });
  const stats = { specs: [pathToFileURL(file).href], capabilities: {}, specFileAttempt: 0, ...runner } as any;
  reporter.onRunnerStart(stats);
  return { reporter, end: () => reporter.onRunnerEnd(stats) };
}

function read(root: string) {
  const dir = join(root, 'lumyn-results');
  const files = (prefix: string) =>
    readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
  return { dir, spec: files('spec-')[0] as LumynSpecResult, run: files('run-')[0] as LumynRunInfo };
}

const stats = (title: string, extra: object = {}) => ({ title, start: new Date(), duration: 40, ...extra }) as any;

function command(target: Collector, name: string, args: unknown[], result: unknown = null) {
  target.commandStart(name, args);
  target.commandEnd(name, args, result, undefined);
}

/** A Gherkin step as WebdriverIO reports it: a test that starts, runs commands and ends. */
function gherkin(reporter: LumynReporter, title: string, end: 'pass' | 'fail' | 'retry' | 'skip', error?: Error) {
  reporter.onTestStart(stats(title));
  if (end !== 'skip') command(collector, 'click', [title]);
  if (end === 'pass') reporter.onTestPass(stats(title));
  else if (end === 'fail') reporter.onTestFail(stats(title, { error }));
  else if (end === 'retry') reporter.onTestRetry(stats(title, { error }));
  else reporter.onTestSkip(stats(title, { duration: 0 }));
}

describe('@lumyn/webdriverio with Cucumber, Jasmine and several tabs', () => {
  beforeEach(() => {
    collector.recordingPage = false;
    collector.drain();
    collector.needsSnapshot = false;
    collector.muted = false;
    collector.capturing = false;
    collector.hook = undefined;
    collector.waitTimeout = undefined;
  });

  it('reports a Cucumber scenario as a test, with its Gherkin steps as steps', () => {
    const { root, file } = project('features/cart.feature', FEATURE);
    const cucumber = { config: { framework: 'cucumber' } };
    const { reporter, end } = start(root, file, {}, cucumber);
    reporter.onSuiteStart({ title: 'Cart', type: 'feature', tags: [{ name: '@checkout' }] } as any);

    reporter.onSuiteStart({ title: 'Cart total', type: 'scenario', tags: [{ name: '@smoke' }] } as any);
    gherkin(reporter, 'Given I am signed in', 'pass');
    gherkin(reporter, 'Then the cart total is "25.40"', 'fail', new Error('Expected: "25.40"\nReceived: "5.50"'));
    gherkin(reporter, 'And I see a receipt', 'skip');
    reporter.onSuiteEnd();

    // A scenario whose steps were all skipped did not run.
    reporter.onSuiteStart({ title: 'Not written yet', type: 'scenario', tags: ['@wip'] } as any);
    gherkin(reporter, 'Given something', 'skip');
    reporter.onSuiteEnd();
    reporter.onSuiteEnd();
    end();

    const [total, pending] = read(root).spec.tests;
    expect(total).toMatchObject({
      title: 'Cart total',
      fullTitle: 'Cart › Cart total',
      status: 'failed',
      tags: ['checkout', 'smoke'],
      location: { file: 'features/cart.feature', line: 5 },
    });
    const attempt = total.attempts[0];
    expect(attempt.error?.message).toBe('Expected: "25.40"\nReceived: "5.50"');
    expect(attempt.steps.map((step) => [step.name, step.message, step.state, step.depth])).toEqual([
      ['step', 'Given I am signed in', 'passed', undefined],
      ['click', 'Given I am signed in', 'passed', 1],
      ['step', 'Then the cart total is "25.40"', 'failed', undefined],
      ['click', 'Then the cart total is "25.40"', 'passed', 1],
      // Skipped after the failure: it is shown, and it is not taken for a step that was cut.
      ['step', 'And I see a receipt', 'pending', undefined],
    ]);
    expect(attempt.steps[2].error).toBe('Expected: "25.40"');
    expect(pending).toMatchObject({
      title: 'Not written yet',
      status: 'pending',
      attempts: [],
      tags: ['checkout', 'wip'],
    });
    // What that scenario gathered is not left for the next test.
    expect(collector.drain().steps).toEqual([]);
  });

  it('turns the retries of a scenario into attempts, and tells the rows of an outline apart', () => {
    const { root, file } = project('features/cart.feature', FEATURE);
    const { reporter, end } = start(root, file, {}, { config: { framework: 'cucumber' } });
    reporter.onSuiteStart({ title: 'Cart', type: 'feature' } as any);
    reporter.onSuiteStart({ title: 'Cart total', type: 'scenario' } as any);
    gherkin(reporter, 'Then the cart total is "25.40"', 'retry', new Error('not yet'));
    reporter.onSuiteRetry();
    gherkin(reporter, 'Then the cart total is "25.40"', 'pass');
    reporter.onSuiteEnd();
    for (const product of ['Notebook', 'Notebook']) {
      reporter.onSuiteStart({ title: `Adding ${product}`, type: 'scenario' } as any);
      gherkin(reporter, `When I add the "${product}" to the cart`, 'pass');
      reporter.onSuiteEnd();
    }
    reporter.onSuiteEnd();
    end();

    const [flaky, first, second] = read(root).spec.tests;
    expect(flaky).toMatchObject({ status: 'passed', flaky: true });
    expect(flaky.attempts.map((attempt) => [attempt.index, attempt.status, attempt.steps.length])).toEqual([
      [0, 'failed', 2],
      [1, 'passed', 2],
    ]);
    expect(flaky.attempts[0].error?.message).toBe('not yet');
    expect(first.id).not.toBe(second.id);
    // The title of an outline row is not written in the file as it runs.
    expect(first.location?.line).toBeUndefined();
  });

  it('finds the line of a scenario in a feature file', () => {
    expect(lineOfScenario(FEATURE, 'Cart total')).toBe(5);
    expect(lineOfScenario(FEATURE, 'Adding <product>')).toBe(9);
    expect(lineOfScenario(FEATURE, 'Adding Notebook')).toBeUndefined();
    expect(lineOfScenario(FEATURE, '')).toBeUndefined();
  });

  it('starts and ends an attempt with the scenario hooks, which Cucumber has in place of the test hooks', async () => {
    const calls: string[] = [];
    const browser = {
      isBidi: true,
      takeScreenshot: async () => (calls.push('screenshot'), 'cG5n'),
      execute: async () => void calls.push('snapshot'),
    };
    const service = new LumynService({ replay: false });
    await service.before({}, [], browser);
    collector.needsSnapshot = true;
    await service.beforeScenario();
    await service.afterScenario({}, { passed: true });
    await service.afterScenario({}, { passed: false });
    expect(calls).toEqual(['snapshot', 'screenshot']);
    expect(collector.drain().screenshots).toHaveLength(1);
  });

  it('says the error once when Jasmine repeats its name in the message', () => {
    const { root, file } = project();
    const jasmine = Object.assign(new Error("Error: Can't call click on element"), { name: 'Error' });
    expect(parseWdioError(jasmine, file, root)).toMatchObject({
      name: 'Error',
      message: "Can't call click on element",
    });
    const typed = Object.assign(new Error('TypeError: x is undefined'), { name: 'TypeError' });
    expect(parseWdioError(typed, file, root).message).toBe('x is undefined');
    // Another name at the start is part of what the message says.
    expect(parseWdioError(Object.assign(new Error('TypeError: x'), { name: 'Error' }), file, root).message).toBe(
      'TypeError: x',
    );
  });

  it('shows the retries WebdriverIO makes by itself, which no reporter event tells of', async () => {
    const { root, file } = project();
    const service = new LumynService({ replay: false, screenshotOnFailure: false });
    const { reporter, end } = start(root, file);
    // `it(title, fn, 2)`: WebdriverIO ran the function three times and reports the last result.
    reporter.onTestStart();
    await service.afterTest({}, {}, { passed: true, retries: { attempts: 2 } });
    reporter.onTestPass(stats('loads eventually'));
    reporter.onTestStart();
    await service.afterTest({}, {}, { passed: true, retries: { attempts: 0 } });
    reporter.onTestPass(stats('steady'));
    // Retries of Mocha come with their own errors: the count adds nothing to them.
    reporter.onTestStart();
    reporter.onTestRetry(stats('mocha retry', { error: new Error('first error') }));
    reporter.onTestStart();
    await service.afterTest({}, {}, { passed: true, retries: { attempts: 1 } });
    reporter.onTestPass(stats('mocha retry'));
    end();

    const [flaky, steady, mocha] = read(root).spec.tests;
    expect(flaky).toMatchObject({ status: 'passed', flaky: true });
    expect(flaky.attempts.map((attempt) => [attempt.index, attempt.status])).toEqual([
      [0, 'failed'],
      [1, 'failed'],
      [2, 'passed'],
    ]);
    expect(flaky.attempts[0].error?.message).toContain('retry 1 of 2');
    expect(steady).toMatchObject({ flaky: false });
    expect(steady.attempts).toHaveLength(1);
    expect(mocha.attempts.map((attempt) => attempt.error?.message)).toEqual(['first error', undefined]);
  });

  it('keeps the replay of a test WebdriverIO retried by itself with the attempt that failed', async () => {
    const meta = '{"type":4}';
    const snapshot = '{"type":2}';
    const run = async (passed: boolean) => {
      const { root, file } = project();
      collector.recordingPage = true;
      const service = new LumynService({ replay: false, screenshotOnFailure: false });
      const { reporter, end } = start(root, file);
      reporter.onTestStart();
      collector.replayEvent(meta);
      collector.replayEvent(snapshot);
      await service.afterTest({}, {}, { passed, retries: { attempts: 1 } });
      if (passed) reporter.onTestPass(stats('retried'));
      else reporter.onTestFail(stats('retried', { error: new Error('still failing') }));
      end();
      collector.recordingPage = false;
      return read(root).spec.tests[0].attempts.map((attempt) => [attempt.status, Boolean(attempt.replay)]);
    };
    // Passed in the end: the recording goes with the failure it holds. Failed in the end: with the final attempt.
    expect(await run(true)).toEqual([
      ['failed', true],
      ['passed', false],
    ]);
    expect(await run(false)).toEqual([
      ['failed', false],
      ['failed', true],
    ]);
  });

  it('takes the whole message from the stack when Cucumber cut it to its first line', () => {
    const { root, file } = project();
    const text = 'Expect $(`#total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"';
    const cut = {
      name: 'Error',
      message: 'Expect $(`#total`) to have text',
      stack: `Error: ${text}\n    at World.<anonymous> (x.js:1:1)`,
    };
    expect(parseWdioError(cut, file, root).message).toBe(text);
    // A stack that says something else, or nothing more, leaves the message alone.
    const other = { name: 'Error', message: 'boom', stack: 'Error: something else entirely\n    at x (x.js:1:1)' };
    expect(parseWdioError(other, file, root).message).toBe('boom');
    expect(
      parseWdioError({ name: 'Error', message: 'boom', stack: 'Error: boom\n    at x (x.js:1:1)' }, file, root).message,
    ).toBe('boom');
  });

  it('records the timeout each wait and each assertion ran with, for the "close to the timeout" rule', () => {
    const c = new Collector();
    c.waitTimeout = 10_000;
    command(c, 'waitForDisplayed', []);
    command(c, 'waitForExist', [{ timeout: 1_000 }]);
    command(c, 'waitUntil', [() => true, { timeout: 2_000, interval: 50 }]);
    command(c, 'click', []);
    c.assertionStart({ matcherName: 'toHaveText', options: { wait: 3_000 } });
    c.assertionEnd({ result: { pass: true } });
    c.assertionStart({ matcherName: 'toBeDisplayed' });
    c.assertionEnd({ result: { pass: true } });
    const steps = c.drain().steps;
    expect(steps.map((step) => [step.name, step.timeoutMs])).toEqual([
      ['waitForDisplayed', 10_000],
      ['waitForExist', 1_000],
      ['waitUntil', 2_000],
      ['click', undefined],
      ['expect', 3_000],
      ['expect', 10_000],
    ]);

    // 8 s of a 10 s timeout is close; 4.2 s of 10 s is not, though it would be of the usual 5 s.
    const test = (durationMs: number, timeoutMs?: number) =>
      ({
        attempts: [
          {
            index: 0,
            status: 'passed',
            startedAt: 0,
            durationMs,
            screenshots: [],
            steps: [{ ...steps[4], state: 'passed', durationMs, timeoutMs }],
          },
        ],
      }) as any;
    expect(detectPractices(test(8_000, 10_000), 'webdriverio').map((p) => [p.rule, p.timeoutMs])).toEqual([
      ['near-timeout', 10_000],
    ]);
    expect(detectPractices(test(4_200, 10_000), 'webdriverio')).toEqual([]);
    expect(detectPractices(test(4_200), 'webdriverio').map((p) => p.timeoutMs)).toEqual([5_000]);
  });

  it('takes the timeout of the config from the session', () => {
    const service = new LumynService();
    service.beforeSession({ waitforTimeout: 7_000, reporters: [] }, {}, [], '0-0');
    expect(collector.waitTimeout).toBe(7_000);
  });

  it('shows the URL of the tab the test is working in', () => {
    const c = new Collector();
    c.navigated({ context: 'tab-1', url: 'http://shop/' });
    command(c, 'click', []);
    // A second tab loads in the background: the test is still in the first one.
    command(c, 'newWindow', ['http://docs/'], { handle: 'tab-2', type: 'tab' });
    c.navigated({ context: 'tab-2', url: 'http://docs/' });
    command(c, 'click', []);
    c.navigated({ context: 'tab-1', url: 'http://shop/#/cart' });
    command(c, 'click', []);
    command(c, 'switchWindow', ['shop'], 'tab-1');
    command(c, 'click', []);
    command(c, 'switchToWindow', ['tab-2']);
    command(c, 'click', []);
    expect(
      c
        .drain()
        .steps.filter((step) => step.name === 'click')
        .map((step) => step.url),
    ).toEqual(['http://shop/', 'http://docs/', 'http://docs/', 'http://shop/#/cart', 'http://docs/']);
  });

  it('records a video where the browser can, and keeps it for the attempts the option names', async () => {
    const { root, file } = project();
    const folder = join(root, 'browser-videos');
    mkdirSync(folder);
    let started = 0;
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      getWindowHandle: async () => 'tab',
      async browsingContextStartScreencast({ context }: { context: string; destinationFolder: string }) {
        // The command of the adapter itself, as WebdriverIO reports it: it must not become a step.
        collector.commandStart('browsingContextStartScreencast', []);
        collector.commandEnd('browsingContextStartScreencast', [], null, undefined);
        started += 1;
        const path = join(folder, `${context}-${started}.webm`);
        writeFileSync(path, `video ${started}`);
        return { screencast: `cast-${started}`, path };
      },
      browsingContextStopScreencast: async () => undefined,
    };
    const run = async (video: 'on-failure' | 'always', status: 'passed' | 'failed') => {
      const service = new LumynService({ replay: false, video });
      await service.before({}, [], browser);
      const { reporter, end } = start(root, file, { video });
      reporter.onTestStart();
      await service.beforeHook({ title: '"before each" hook' }, {}, 'beforeEach');
      await service.beforeTest();
      await service.afterTest({}, {}, { passed: status === 'passed' });
      // The `after each` hook of the test does not start the video of the next one.
      await service.beforeHook({ title: '"after each" hook' }, {}, 'afterEach');
      const error = status === 'failed' ? { error: new Error('nope') } : {};
      if (status === 'failed') reporter.onTestFail(stats('a test', error));
      else reporter.onTestPass(stats('a test'));
      end();
      await service.after();
      const result = read(root);
      const videos = (result.spec.tests[0].attempts[0].attachments ?? []).filter((a) => a.contentType === 'video/webm');
      return { videos, dir: result.dir, steps: result.spec.tests[0].attempts[0].steps };
    };

    const failed = await run('on-failure', 'failed');
    expect(started).toBe(1);
    expect(failed.videos.map((video) => video.name)).toEqual(['video']);
    expect(readFileSync(join(failed.dir, failed.videos[0].path), 'utf8')).toBe('video 1');
    expect(failed.steps).toEqual([]);
    expect((await run('on-failure', 'passed')).videos).toEqual([]);
    expect((await run('always', 'passed')).videos).toHaveLength(1);
    // Copied or not, the file the browser wrote is gone.
    expect(readdirSync(folder)).toEqual([]);
  });

  it('goes on without videos, and says so once, when the browser cannot record', async () => {
    let asked = 0;
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      getWindowHandle: async () => 'tab',
      browsingContextStartScreencast: async () => {
        asked += 1;
        throw new Error('unsupported operation - Method browsingContext.startScreencast is not implemented\nmore');
      },
      browsingContextStopScreencast: async () => undefined,
    };
    const warnings: string[] = [];
    const warn = console.warn;
    console.warn = (text: string) => void warnings.push(text);
    try {
      const service = new LumynService({ replay: false, video: 'on-failure' });
      await service.before({}, [], browser);
      await service.beforeTest();
      await service.afterTest({}, {}, { passed: false });
      await service.beforeTest();
      await service.after();
    } finally {
      console.warn = warn;
    }
    expect(asked).toBe(1);
    // This browser has no screencast and no way to take the pictures a video could be made of.
    expect(warnings).toEqual([
      '[lumyn] No video of the tests: this browser cannot record one by itself (unsupported operation - Method browsingContext.startScreencast is not implemented), and ffmpeg, which makes one from pictures of the page, was not found. Install ffmpeg to get videos here.',
    ]);
    expect(collector.drain().video).toBeUndefined();

    // Off by default: the browser is not even asked.
    asked = 0;
    const off = new LumynService({ replay: false });
    await off.before({}, [], browser);
    await off.beforeTest();
    expect(asked).toBe(0);
  });

  it('reports a multiremote session without a browser, and a recording that was cut as cut', () => {
    const multi = project();
    start(multi.root, multi.file, {}, { isMultiRemote: true, capabilities: { a: { browserName: 'chrome' } } }).end();
    expect(read(multi.root).run.environment.browser).toBeUndefined();

    const { root, file } = project();
    collector.recordingPage = true;
    const { reporter, end } = start(root, file);
    reporter.onTestStart();
    collector.replayEvent('{"type":4}');
    collector.replayEvent('{"type":2}');
    // Far more events than a recording keeps.
    for (let i = 0; i < 50_001; i++) collector.replayEvent('{"type":3}');
    reporter.onTestFail(stats('a busy page', { error: new Error('nope') }));
    end();
    const replay = read(root).spec.tests[0].attempts[0].replay!;
    expect(replay).toMatchObject({ events: 50_000, truncated: true });
    expect(existsSync(join(read(root).dir, replay.path))).toBe(true);
  });
});
