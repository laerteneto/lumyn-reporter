import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import { lumyn } from '../src/api';
import { Collector, collector } from '../src/collector';
import LumynService, { LumynLauncher, LumynReporter } from '../src/index';
import { frameworkVersion, lineOfTitle, parseWdioError, projectFrame } from '../src/reporter';

function project(source = 'x') {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-audit-'));
  const file = join(root, 'test/cart.spec.ts');
  mkdirSync(join(root, 'test'));
  writeFileSync(file, source);
  return { root, file };
}

function start(root: string, file: string) {
  const reporter = new LumynReporter({ rootDir: root });
  const runner = { specs: [pathToFileURL(file).href], capabilities: {}, specFileAttempt: 0 } as any;
  reporter.onRunnerStart(runner);
  return { reporter, end: () => reporter.onRunnerEnd(runner) };
}

function read(root: string, folder = 'lumyn-results') {
  const dir = join(root, folder);
  const files = (prefix: string) =>
    readdirSync(dir)
      .filter((name) => name.startsWith(prefix))
      .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
  return { dir, specs: files('spec-') as LumynSpecResult[], runs: files('run-') as LumynRunInfo[] };
}

const stats = (title: string, extra: object = {}) => ({ title, start: new Date(), duration: 50, ...extra }) as any;

function command(target: Collector, name: string, args: unknown[], result: unknown = null, error?: Error) {
  target.commandStart(name, args);
  target.commandEnd(name, args, result, error);
}

describe('@lumyn/webdriverio: what the parity audit found', () => {
  beforeEach(() => {
    collector.recordingPage = false;
    collector.drain();
    collector.needsSnapshot = false;
    collector.muted = false;
    collector.capturing = false;
    collector.hook = undefined;
  });

  it('gives the steps of a "before" hook to the first test of its suite, not to the last test before it', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'A' } as any);
    reporter.onTestStart();
    command(collector, 'click', ['in A']);
    reporter.onTestPass(stats('last of A'));
    // An `after each` hook of A still belongs to the test that just ended.
    collector.hook = 'after each';
    command(collector, 'deleteCookies', []);
    reporter.onSuiteEnd();

    reporter.onSuiteStart({ title: 'B' } as any);
    collector.hook = 'before all';
    command(collector, 'url', ['/login-of-B']);
    collector.hook = undefined;
    reporter.onTestStart();
    command(collector, 'click', ['in B']);
    reporter.onTestPass(stats('first of B'));
    reporter.onSuiteEnd();
    end();

    const [a, b] = read(root).specs[0].tests;
    expect(a.attempts[0].steps.map((step) => [step.name, step.hook])).toEqual([
      ['click', undefined],
      ['deleteCookies', 'after each'],
    ]);
    expect(b.attempts[0].steps.map((step) => [step.name, step.message, step.hook])).toEqual([
      ['url', '/login-of-B', 'before all'],
      ['click', 'in B', undefined],
    ]);
  });

  it('does the same for a suite inside another, and keeps an "after all" hook with the last test', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Outer' } as any);
    reporter.onTestStart();
    reporter.onTestPass(stats('outer test'));
    reporter.onSuiteStart({ title: 'Inner' } as any);
    collector.hook = 'before all';
    command(collector, 'url', ['/inner']);
    collector.hook = undefined;
    reporter.onTestStart();
    reporter.onTestPass(stats('inner test'));
    collector.hook = 'after all';
    command(collector, 'deleteSession', []);
    collector.hook = undefined;
    reporter.onSuiteEnd();
    reporter.onSuiteEnd();
    end();

    const [outer, inner] = read(root).specs[0].tests;
    expect(outer.attempts[0].steps).toEqual([]);
    expect(inner.attempts[0].steps.map((step) => step.hook)).toEqual(['before all', 'after all']);
  });

  it('fails the last test of a suite whose "after all" hook failed', () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestPass(stats('first'));
    reporter.onTestPass(stats('last'));
    reporter.onHookEnd({ title: '"after all" hook for Cart', error: new Error('cleanup exploded') } as any);
    end();
    const [first, last] = read(root).specs[0].tests;
    expect(first.status).toBe('passed');
    expect(last.status).toBe('failed');
    expect(last.attempts[0].error?.message).toContain('during an `after all` hook');
  });

  it('ends a step that was still running as its attempt ended', async () => {
    const { root, file } = project();
    const { reporter, end } = start(root, file);
    reporter.onTestStart();
    command(collector, 'url', ['/shop']);
    // The timeout of the test cuts these two: the command never comes back, and neither does the block.
    void lumyn.step('wait for the order', () => new Promise(() => {}));
    collector.commandStart('waitUntil', []);
    const begun = Date.now();
    reporter.onTestFail(
      stats('times out', { start: new Date(begun - 20), duration: 5000, error: new Error('Timeout') }),
    );
    reporter.onTestStart();
    collector.commandStart('pause', ['100']);
    reporter.onTestPass(stats('passes anyway'));
    end();

    const [failed, passed] = read(root).specs[0].tests;
    expect(failed.attempts[0].steps.map((step) => [step.name, step.state])).toEqual([
      ['url', 'passed'],
      ['step', 'failed'],
      ['waitUntil', 'failed'],
    ]);
    const cut = failed.attempts[0].steps[2];
    expect(cut.durationMs).toBeGreaterThan(4000);
    expect(cut.durationMs).toBeLessThanOrEqual(5000);
    expect(passed.attempts[0].steps.map((step) => [step.name, step.state])).toEqual([['pause', 'passed']]);
  });

  it('says what a failed assertion expected and received, in its step', () => {
    const c = new Collector();
    c.assertionStart({ matcherName: 'toHaveText', expectedValue: '25.40' });
    c.assertionEnd({
      result: {
        pass: false,
        message: () => 'Expect $(`#total`) to have text\n\n\u001b[32mExpected: "25.40"\u001b[39m\nReceived: "5.50"',
      },
    });
    c.assertionStart({ matcherName: 'toBeDisplayed' });
    c.assertionEnd({ result: { pass: false, message: 'not displayed' } });
    c.assertionStart({ matcherName: 'toExist' });
    c.assertionEnd({
      result: {
        pass: false,
        message: () => {
          throw new Error('no message');
        },
      },
    });
    c.assertionStart({ matcherName: 'toBeEnabled' });
    c.assertionEnd({ result: { pass: true, message: () => 'not used' } });
    expect(c.drain().steps.map((step) => [step.state, step.error])).toEqual([
      ['failed', 'Expect $(`#total`) to have text\n\nExpected: "25.40"\nReceived: "5.50"'],
      ['failed', 'not displayed'],
      ['failed', undefined],
      ['passed', undefined],
    ]);
  });

  it('shows the code of the line that failed, in a page object as well as in the spec file', () => {
    const { root, file } = project(['a', 'b', "  await cart.open('Notebook');"].join('\n'));
    const pageObject = join(root, 'pages/cart.page.ts');
    mkdirSync(join(root, 'pages'));
    writeFileSync(
      pageObject,
      ['class Cart {', '  async open(name) {', "    await $('#cart-' + name).click();", '  }', '}'].join('\n'),
    );
    const stack = [
      "Error: element wasn't found",
      `    at async Cart.open (${pathToFileURL(pageObject).href}:3:30)`,
      `    at async Context.<anonymous> (${pathToFileURL(file).href}:3:9)`,
    ].join('\n');
    expect(projectFrame(stack, root)).toEqual({ file: pageObject, line: 3, column: 30 });
    expect(parseWdioError({ message: "element wasn't found", stack }, file, root).codeFrame).toMatchObject({
      file: 'pages/cart.page.ts',
      line: 3,
    });

    // Code of a dependency, or outside the project, is not the project's: the spec file is the place then.
    const outside = [
      'Error: boom',
      `    at Element.click (${pathToFileURL(join(root, 'node_modules/webdriverio/build/node.js')).href}:10:5)`,
      '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
      `    at Context.<anonymous> (${pathToFileURL(file).href}:3:9)`,
    ].join('\n');
    expect(projectFrame(outside, root)?.file).toBe(file);
    expect(projectFrame('Error: boom\n    at node:internal/timers:1:1', root)).toBeUndefined();
    expect(projectFrame(undefined, root)).toBeUndefined();
    // A spec file outside the folder of the config still gets its code frame.
    const elsewhere = project('a\nb\nc');
    const far = `Error: boom\n    at Context.<anonymous> (${pathToFileURL(elsewhere.file).href}:2:1)`;
    expect(parseWdioError({ message: 'boom', stack: far }, elsewhere.file, root).codeFrame?.line).toBe(2);
  });

  it('tells tests with the same title apart, and prefers the line that declares a test', () => {
    const source = [
      "describe('Cart', () => {",
      "  const label = 'adds a product';",
      "  it('adds a product', async () => {});",
      "  describe('as a guest', () => {",
      "    it.only('adds a product', async () => {});",
      '  });',
      '  it(`row ${n}`, async () => {});',
      '});',
    ].join('\n');
    expect(lineOfTitle(source, 'adds a product')).toBe(3);
    expect(lineOfTitle(source, 'adds a product', 1)).toBe(5);
    // More tests with the title than lines that declare it (a loop): the last line found.
    expect(lineOfTitle(source, 'adds a product', 7)).toBe(5);
    expect(lineOfTitle(source, 'row 3')).toBeUndefined();
    // Only a mention, and no `it(`: still better than nothing.
    expect(lineOfTitle("const title = 'from a table';", 'from a table')).toBe(1);

    const { root, file } = project(source);
    const { reporter, end } = start(root, file);
    reporter.onSuiteStart({ title: 'Cart' } as any);
    reporter.onTestPass(stats('adds a product'));
    reporter.onSuiteStart({ title: 'as a guest' } as any);
    reporter.onTestFail(stats('adds a product', { error: new Error('nope') }));
    reporter.onSuiteEnd();
    reporter.onTestFail(stats('row 3', { error: new Error('nope') }));
    end();
    expect(read(root).specs[0].tests.map((test) => test.location?.line)).toEqual([3, 5, undefined]);
  });

  it('reports the version of the WebdriverIO installed in the project', () => {
    const { root } = project();
    mkdirSync(join(root, 'node_modules/webdriverio'), { recursive: true });
    writeFileSync(join(root, 'node_modules/webdriverio/package.json'), '{"name":"webdriverio","version":"10.7.1"}');
    expect(frameworkVersion(root)).toBe('10.7.1');
    // A package in a monorepo finds the one installed above it.
    mkdirSync(join(root, 'apps/shop'), { recursive: true });
    expect(frameworkVersion(join(root, 'apps/shop'))).toBe('10.7.1');
    // Not installed there: the version this adapter was built against, which is never empty here.
    expect(frameworkVersion(project().root)).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('lists a spec file whose worker died without results, and only then', () => {
    const { root, file } = project();
    const caps = [{ browserName: 'chrome' }, { browserName: 'firefox', browserVersion: '150.0' }];
    const service = new LumynLauncher({ environment: { 'App version': '1.0.0' } }, caps, { rootDir: root });
    service.onPrepare({ rootDir: root });
    const spec = pathToFileURL(file).href;
    // Ended well, or ended with failing tests whose results are there: nothing to add.
    service.onWorkerEnd('0-0', 0, [spec]);
    expect(read(root).specs).toEqual([]);
    // The worker of the first capability wrote its results, as the service names them with two capabilities.
    const alive = new LumynReporter({ rootDir: root, project: 'chrome' });
    const runner = { specs: [spec], capabilities: caps[0], specFileAttempt: 0 } as any;
    alive.onRunnerStart(runner);
    alive.onRunnerEnd(runner);
    expect(read(root).specs).toHaveLength(1);
    service.onWorkerEnd('0-0', 1, [spec]);
    expect(read(root).specs).toHaveLength(1);

    // The worker of the second capability crashed: its results are missing.
    service.onWorkerEnd('1-0', 1, [spec]);
    const { specs, runs } = read(root);
    const dead = specs.find((result) => result.project === 'firefox')!;
    expect(dead).toMatchObject({ relativePath: 'test/cart.spec.ts', tests: [] });
    expect(dead.error).toContain('ended before it reported any result');
    const run = runs.find((info) => info.runId === dead.runId)!;
    expect(run.environment).toMatchObject({
      framework: { name: 'webdriverio' },
      browser: { name: 'firefox', version: '150.0' },
      custom: { 'App version': '1.0.0' },
    });
    // Told twice about the same worker, it writes once.
    service.onWorkerEnd('1-0', 1, [spec]);
    expect(read(root).specs).toHaveLength(2);
  });

  it('adds the recorder again after the session is reloaded', async () => {
    class Service extends LumynService {
      protected async recorderSource(): Promise<string> {
        return 'this.rrwebRecord = { record: function () {} };';
      }
    }
    let scripts = 0;
    const listeners: Array<(data: unknown) => void> = [];
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      sessionSubscribe: async () => undefined,
      on: () => undefined,
      addInitScript: async () => {
        scripts += 1;
        return { on: (_event: 'data', listener: (data: unknown) => void) => listeners.push(listener) };
      },
      scriptAddPreloadScript: async () => {
        collector.commandStart('scriptAddPreloadScript', []);
        collector.commandEnd('scriptAddPreloadScript', [], null, undefined);
      },
      getWindowHandle: async () => 'tab',
    };
    const service = new Service();
    await service.before({}, [], browser);
    await service.onReload();
    expect(scripts).toBe(2);
    expect(collector.drain().steps).toEqual([]);
    // The script of the new session is the one that sends events now.
    listeners[1]('{"type":4}');
    expect(collector.drain().recording?.size).toBe(1);

    // With the replay off, or when the page was never recorded, a reload adds nothing.
    scripts = 0;
    collector.recordingPage = false;
    const off = new Service({ replay: false });
    await off.before({}, [], browser);
    await off.onReload();
    expect(scripts).toBe(0);
  });

  it('copies a file the test attached into the report', () => {
    const { root, file } = project();
    const invoice = join(root, 'downloads/invoice.pdf');
    mkdirSync(join(root, 'downloads'));
    writeFileSync(invoice, '%PDF-1.7');
    const { reporter, end } = start(root, file);
    reporter.onTestStart();
    lumyn.attachFile('invoice', invoice, 'application/pdf');
    lumyn.attachFile('missing', join(root, 'downloads/never-written.har'));
    lumyn.attach('cart', { items: 2 });
    reporter.onTestPass(stats('downloads the invoice'));
    end();

    const { dir, specs } = read(root);
    const attachments = specs[0].tests[0].attempts[0].attachments!;
    expect(attachments.map((a) => [a.name, a.contentType])).toEqual([
      ['invoice', 'application/pdf'],
      ['cart', 'application/json'],
    ]);
    expect(readFileSync(join(dir, attachments[0].path), 'utf8')).toBe('%PDF-1.7');
    expect(existsSync(join(dir, attachments[1].path))).toBe(true);
  });
});
