import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynSpecResult } from '@lumyn/core';
import { lumyn } from '../src/api';
import { Collector, collector, describeArgs, hookLabel } from '../src/collector';
import LumynService, { LumynReporter } from '../src/index';

/** Runs a command the way WebdriverIO reports it: the inner commands start and end inside the outer one. */
function command(target: Collector, name: string, args: unknown[], inner: () => void = () => {}, error?: Error) {
  target.commandStart(name, args);
  inner();
  target.commandEnd(name, args, null, error);
}

const summary = (target: Collector) => target.drain().steps.map((step) => `${step.kind} ${step.name} ${step.message}`);

describe('@lumyn/webdriverio collector', () => {
  beforeEach(() => {
    collector.drain();
    collector.hook = undefined;
    collector.muted = false;
    collector.capturing = false;
    collector.recordingPage = false;
    collector.needsSnapshot = false;
  });

  it('keeps the commands the test wrote, not the ones WebdriverIO runs inside them', () => {
    const c = new Collector();
    command(c, 'url', ['http://localhost/shop'], () => command(c, 'navigateTo', ['http://localhost/shop']));
    command(c, '$', ['#email'], () => command(c, 'browsingContextLocateNodes', [{ locator: {} }]));
    command(c, 'setValue', ['ana@lumyn.dev'], () => {
      command(c, 'clearValue', [], () => command(c, 'elementClear', ['id']));
      command(c, 'addValue', ['ana@lumyn.dev', null], () => command(c, 'elementSendKeys', ['id', 'ana']));
    });
    command(c, 'click', []);
    expect(summary(c)).toEqual([
      'parent url http://localhost/shop',
      'parent $ #email',
      'child setValue ana@lumyn.dev',
      'child click ',
    ]);
  });

  it('is not confused by a command of WebdriverIO that outlives the command it started in', () => {
    const c = new Collector();
    // After a navigation WebdriverIO calls the scripts added to the page, and that call ends later.
    c.commandStart('url', ['/shop']);
    c.commandStart('navigateTo', ['/shop']);
    c.commandStart('scriptCallFunction', [{}]);
    c.commandEnd('navigateTo', ['/shop'], null, undefined);
    c.commandEnd('url', ['/shop'], null, undefined);
    c.commandStart('$', ['#email']);
    c.commandStart('browsingContextLocateNodes', [{}]);
    c.commandEnd('scriptCallFunction', [{}], null, undefined);
    c.commandEnd('browsingContextLocateNodes', [{}], null, undefined);
    c.commandEnd('$', ['#email'], null, undefined);
    command(c, 'click', []);
    // An end with no start (a command that began before the worker listened) changes nothing.
    c.commandEnd('deleteSession', [], null, undefined);
    const steps = c.drain().steps;
    expect(steps.map((step) => [step.name, step.message, step.state])).toEqual([
      ['url', '/shop', 'passed'],
      ['$', '#email', 'passed'],
      ['click', '', 'passed'],
    ]);
  });

  it('hides what is typed into a password field', () => {
    const c = new Collector();
    c.commandStart('setValue', ['secret']);
    c.commandStart('getElementProperty', ['id', 'type']);
    c.commandEnd('getElementProperty', ['id', 'type'], 'password', undefined);
    c.commandEnd('setValue', ['secret'], null, undefined);
    c.commandStart('setValue', ['ana']);
    c.commandStart('getElementProperty', ['id', 'type']);
    c.commandEnd('getElementProperty', ['id', 'type'], 'email', undefined);
    c.commandEnd('setValue', ['ana'], null, undefined);
    const [password, email] = c.drain().steps;
    expect(password.message).toBe('••••••');
    expect(JSON.stringify(password)).not.toContain('secret');
    expect(email.message).toBe('ana');
  });

  it('marks the command that failed, with its error', () => {
    const c = new Collector();
    command(c, 'click', [], () => command(c, 'waitForExist', []), new Error("element wasn't found"));
    const [step] = c.drain().steps;
    expect(step).toMatchObject({ name: 'click', state: 'failed', error: "element wasn't found" });
    expect(step.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('turns an assertion and all its readings of the page into one step', () => {
    const c = new Collector();
    c.assertionStart({ matcherName: 'toHaveText', expectedValue: '25.40' });
    command(c, '$', ['#cart-total']);
    for (let reading = 0; reading < 5; reading++) {
      command(c, 'getElement', []);
      command(c, 'getText', [], () => command(c, 'getElementText', ['id']));
    }
    c.assertionEnd({ matcherName: 'toHaveText', result: { pass: false } });
    c.assertionStart({ matcherName: 'toBeDisplayed' });
    c.assertionEnd({ result: { pass: true } });
    expect(c.drain().steps.map((step) => [step.name, step.message, step.state])).toEqual([
      ['expect', '#cart-total  toHaveText 25.40', 'failed'],
      ['expect', 'toBeDisplayed', 'passed'],
    ]);
  });

  it('describes arguments in one short line', () => {
    expect(describeArgs(['#email'])).toBe('#email');
    expect(describeArgs(['a', null, undefined, { timeout: 500 }, () => 1, 3])).toBe(
      'a, {"timeout":500}, [function], 3',
    );
    expect(describeArgs(undefined)).toBe('');
    expect(describeArgs(['x'.repeat(400)])).toHaveLength(301);
  });

  it('names the hook a step ran in', async () => {
    expect(hookLabel('beforeEach')).toBe('before each');
    expect(hookLabel('afterAll')).toBe('after all');
    expect(hookLabel(undefined, '"before all" hook for "signs in"')).toBe('before all');
    expect(hookLabel(undefined, 'signs in')).toBeUndefined();

    const service = new LumynService();
    await service.beforeHook({ title: '"before each" hook for "signs in"' }, {}, 'beforeEach');
    service.beforeCommand('url', ['/shop']);
    service.afterCommand('url', ['/shop'], null);
    service.afterHook();
    service.beforeCommand('click', []);
    service.afterCommand('click', [], null);
    expect(collector.drain().steps.map((step) => step.hook)).toEqual(['before each', undefined]);
  });

  it('puts the steps of the API among the commands, with the commands inside them indented', async () => {
    command(collector, 'url', ['/shop']);
    await lumyn.step('add every product', async () => {
      command(collector, 'click', []);
      await lumyn.step('inner', () => command(collector, 'click', []));
    });
    command(collector, 'click', []);
    lumyn.meta({ severity: 'critical' });
    lumyn.attach('cart', { items: 2 });

    const { steps, events } = collector.drain();
    expect(steps.map((step) => [step.name, step.message, step.depth, step.state])).toEqual([
      ['url', '/shop', undefined, 'passed'],
      ['step', 'add every product', undefined, 'passed'],
      ['click', '', 1, 'passed'],
      ['step', 'inner', 1, 'passed'],
      ['click', '', 2, 'passed'],
      ['click', '', undefined, 'passed'],
    ]);
    expect(events.map((event) => event.type)).toEqual(['meta', 'attachment']);
  });

  it('takes a screenshot of a failed test only, and never as a step', async () => {
    const shots: string[] = [];
    const browser = {
      async takeScreenshot() {
        // What WebdriverIO does around the command of the adapter itself.
        collector.commandStart('takeScreenshot', []);
        collector.commandEnd('takeScreenshot', [], 'cG5n', undefined);
        shots.push('taken');
        return 'cG5n';
      },
    };
    const service = new LumynService();
    // What WebdriverIO ran to set the session up is dropped when the worker is ready.
    command(collector, 'sessionSubscribe', [{ events: [] }]);
    await service.before({}, [], browser);
    expect(collector.drain().steps).toEqual([]);
    await service.afterTest({}, {}, { passed: true });
    expect(shots).toEqual([]);
    // And what it runs to close the session, after the last test.
    const closing = new LumynService();
    await closing.after();
    command(collector, 'deleteSession', []);
    expect(collector.drain().steps).toEqual([]);
    collector.muted = false;
    await service.afterTest({}, {}, { passed: false });
    const collected = collector.drain();
    expect(collected.screenshots).toMatchObject([{ name: 'failure.png', base64: 'cG5n' }]);
    expect(collected.steps).toEqual([]);

    // A hook that fails stops its test before `afterTest`: its failure gets the picture.
    await service.afterHook({}, {}, { passed: true });
    expect(collector.drain().screenshots).toEqual([]);
    // One picture per attempt: the test above already has its own.
    await service.afterHook({}, {}, { passed: false, error: new Error('cleanup exploded') });
    expect(collector.drain().screenshots).toEqual([]);
    await service.beforeTest();
    await service.afterHook({}, {}, { passed: false, error: new Error('login exploded') });
    expect(collector.drain().screenshots).toMatchObject([{ name: 'failure.png' }]);

    const off = new LumynService({ screenshotOnFailure: false });
    await off.before({}, [], browser);
    await off.afterTest({}, {}, { passed: false });
    expect(collector.drain().screenshots).toEqual([]);

    // A browser that cannot take the picture does not break the run.
    const broken = new LumynService();
    await broken.before({}, [], { takeScreenshot: () => Promise.reject(new Error('no such window')) });
    await expect(broken.afterTest({}, {}, { passed: false })).resolves.toBeUndefined();
    expect(collector.muted).toBe(false);
  });

  it('gives each attempt its steps, screenshots, attachments and metadata, the "after each" hook included', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-'));
    const file = join(root, 'test/cart.spec.ts');
    mkdirSync(join(root, 'test'));
    writeFileSync(file, 'x');
    const reporter = new LumynReporter({ rootDir: root });
    const runner = { specs: [pathToFileURL(file).href], capabilities: {}, specFileAttempt: 0 } as any;
    const stats = (title: string) => ({ title, start: new Date(), duration: 5 }) as any;

    reporter.onRunnerStart(runner);
    reporter.onSuiteStart({ title: 'Cart' } as any);

    reporter.onTestStart();
    collector.hook = 'before each';
    command(collector, 'url', ['/shop']);
    collector.hook = undefined;
    lumyn.meta({ severity: 'critical', owner: 'Ana Souza' });
    lumyn.attach('cart', { items: 2 });
    command(collector, 'click', []);
    collector.capturing = true;
    collector.logEntry({ type: 'console', level: 'error', text: 'Checkout failed' });
    collector.requestStart({
      request: { request: '1', url: 'http://api/total', method: 'GET', initiatorType: 'fetch' },
    });
    collector.requestEnd({ request: { request: '1' }, response: { status: 500 } });
    collector.screenshot({ name: 'failure.png', base64: Buffer.from('png').toString('base64'), takenAt: 123 });
    reporter.onTestFail({ ...stats('calculates the total'), error: new Error('wrong total') });
    // WebdriverIO reports the result first and runs the `after each` hook after it.
    collector.hook = 'after each';
    command(collector, 'deleteCookies', []);
    collector.hook = undefined;

    reporter.onTestStart();
    command(collector, 'getTitle', []);
    reporter.onTestPass(stats('second'));
    reporter.onSuiteEnd();
    reporter.onRunnerEnd(runner);

    const dir = join(root, 'lumyn-results');
    const name = readdirSync(dir).find((entry) => entry.startsWith('spec-'))!;
    const spec = JSON.parse(readFileSync(join(dir, name), 'utf8')) as LumynSpecResult;
    const [first, second] = spec.tests;
    expect(first).toMatchObject({ severity: 'critical', owner: 'Ana Souza' });
    const attempt = first.attempts[0];
    expect(attempt.steps.map((step) => [step.name, step.hook])).toEqual([
      ['url', 'before each'],
      ['click', undefined],
      ['deleteCookies', 'after each'],
    ]);
    expect(attempt.screenshots).toMatchObject([{ name: 'failure.png', contentType: 'image/png', takenAt: 123 }]);
    expect(readFileSync(join(dir, attempt.screenshots[0].path), 'utf8')).toBe('png');
    expect(attempt.attachments).toMatchObject([{ name: 'cart', contentType: 'application/json' }]);
    expect(existsSync(join(dir, attempt.attachments![0].path))).toBe(true);
    expect(attempt.console).toMatchObject([{ level: 'error', source: 'app', message: 'Checkout failed' }]);
    expect(attempt.requests).toMatchObject([{ method: 'GET', url: 'http://api/total', status: 500, type: 'fetch' }]);
    expect(second.attempts[0].steps.map((step) => step.name)).toEqual(['getTitle']);
    expect(second.attempts[0]).toMatchObject({ console: [], requests: [] });
    expect(second.severity).toBeUndefined();
  });

  it('keeps console errors, warnings and uncaught exceptions, and leaves plain logs out', () => {
    const c = new Collector();
    c.capturing = true;
    c.logEntry({ type: 'console', level: 'warn', method: 'warn', text: 'deprecated API' });
    c.logEntry({ type: 'console', level: 'error', method: 'error', text: 'Checkout failed' });
    c.logEntry({ type: 'console', level: 'info', method: 'log', text: 'plain log' });
    c.logEntry({ type: 'console', level: 'debug', method: 'debug', text: 'noise' });
    c.logEntry({
      type: 'javascript',
      level: 'error',
      text: "TypeError: Cannot read properties of undefined (reading 'shippingRate')",
      stackTrace: {
        callFrames: [
          { functionName: 'checkout', url: 'http://shop/app.js', lineNumber: 102, columnNumber: 30 },
          { url: 'http://shop/app.js', lineNumber: 5, columnNumber: 0 },
        ],
      },
    });
    c.logEntry({ type: 'javascript', level: 'warn', text: 'a browser warning' });
    const entries = c.drain().console!;
    expect(entries.map((entry) => [entry.level, entry.source, entry.message])).toEqual([
      ['warn', 'app', 'deprecated API'],
      ['error', 'app', 'Checkout failed'],
      ['error', 'exception', "TypeError: Cannot read properties of undefined (reading 'shippingRate')"],
    ]);
    // BiDi counts lines and columns from 0.
    expect(entries[2].stack).toBe('    at checkout (http://shop/app.js:103:31)\n    at http://shop/app.js:6:1');
    expect(entries[0].stack).toBeUndefined();
  });

  it('records API calls always and other requests only when they fail, without headers or bodies', () => {
    const c = new Collector();
    c.capturing = true;
    const request = (id: string, url: string, extra: object = {}) => ({
      request: {
        request: id,
        url,
        method: 'GET',
        headers: [{ name: 'Authorization', value: 'Bearer token' }],
        ...extra,
      },
    });
    c.requestStart(request('1', 'http://shop/', { destination: 'document' }));
    c.requestEnd({ ...request('1', 'http://shop/'), response: { status: 200 } });
    c.requestStart(request('2', 'http://api/items', { initiatorType: 'fetch' }));
    c.requestEnd({ ...request('2', 'http://api/items'), response: { status: 200 } });
    c.requestStart(request('3', 'http://api/orders', { initiatorType: 'xmlhttprequest', method: 'POST' }));
    c.requestEnd({ ...request('3', 'http://api/orders'), response: { status: 500 } });
    c.requestStart(request('4', 'http://shop/logo.png', { destination: 'image' }));
    c.requestEnd({ ...request('4', 'http://shop/logo.png'), response: { status: 404 } });
    c.requestStart(request('5', 'http://api/slow', { initiatorType: 'fetch' }));
    c.requestFailed({ ...request('5', 'http://api/slow'), errorText: 'net::ERR_NAME_NOT_RESOLVED' });
    // A page that navigates away cancels what it was loading: not a failure. An API call that is cancelled is kept.
    c.requestStart(request('6', 'http://shop/big.js', { destination: 'script' }));
    c.requestFailed({ ...request('6', 'http://shop/big.js'), errorText: 'net::ERR_ABORTED' });
    c.requestStart(request('7', 'http://api/cancelled', { initiatorType: 'fetch' }));
    c.requestFailed({ ...request('7', 'http://api/cancelled'), errorText: 'net::ERR_ABORTED' });
    c.requestStart(request('8', 'data:font/woff2;base64,AAAA', { destination: 'font' }));
    c.requestFailed({ ...request('8', 'data:font/woff2;base64,AAAA'), errorText: 'failed' });
    c.requestEnd({ ...request('unknown', 'http://api/never-started'), response: { status: 200 } });

    const requests = c.drain().requests!;
    expect(requests.map((r) => `${r.type} ${r.method} ${r.status ?? r.error} ${r.url}`)).toEqual([
      'fetch GET 200 http://api/items',
      'xhr POST 500 http://api/orders',
      'image GET 404 http://shop/logo.png',
      'fetch GET net::ERR_NAME_NOT_RESOLVED http://api/slow',
      'fetch GET net::ERR_ABORTED http://api/cancelled',
    ]);
    expect(requests.every((r) => typeof r.durationMs === 'number')).toBe(true);
    expect(JSON.stringify(requests)).not.toContain('Bearer');
  });

  it('completes a request whose answer comes after its attempt was handed over', () => {
    const c = new Collector();
    c.capturing = true;
    c.requestStart({ request: { request: '1', url: 'http://api/slow', method: 'GET', initiatorType: 'fetch' } });
    const [open] = c.drain().requests!;
    expect(open.status).toBeUndefined();
    c.requestEnd({ request: { request: '1' }, response: { status: 204 } });
    expect(open.status).toBe(204);
    expect(c.drain().requests).toEqual([]);
  });

  it('listens to the browser only when the session has WebDriver BiDi', async () => {
    const listeners = new Map<string, (payload: any) => void>();
    const subscribed: string[][] = [];
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      async sessionSubscribe(params: { events: string[] }) {
        // The subscription is a command of the adapter, not of a test.
        collector.commandStart('sessionSubscribe', [params]);
        collector.commandEnd('sessionSubscribe', [params], null, undefined);
        subscribed.push(params.events);
      },
      on: (event: string, listener: (payload: any) => void) => listeners.set(event, listener),
    };
    await new LumynService().before({}, [], browser);
    // The console and the requests in one subscription, then the events that tell where the page is, one by one.
    expect(subscribed).toEqual([
      [
        'log.entryAdded',
        'network.beforeRequestSent',
        'network.responseStarted',
        'network.responseCompleted',
        'network.fetchError',
      ],
      ['browsingContext.contextDestroyed'],
      ['browsingContext.load'],
      ['browsingContext.fragmentNavigated'],
      ['browsingContext.historyUpdated'],
    ]);
    listeners.get('log.entryAdded')!({ type: 'console', level: 'error', text: 'boom' });
    listeners.get('network.beforeRequestSent')!({
      request: { request: '1', url: 'http://api/x', initiatorType: 'fetch' },
    });
    listeners.get('network.fetchError')!({ request: { request: '1' }, errorText: 'net::ERR_FAILED' });
    const collected = collector.drain();
    expect(collected.steps).toEqual([]);
    expect(collected.console).toMatchObject([{ message: 'boom' }]);
    expect(collected.requests).toMatchObject([{ url: 'http://api/x', error: 'net::ERR_FAILED' }]);

    // Without BiDi (or when the browser refuses), the report has no console and no requests, and the run goes on.
    collector.capturing = false;
    await new LumynService().before({}, [], { ...browser, isBidi: false });
    expect(collector.capturing).toBe(false);
    const refusing = { ...browser, sessionSubscribe: () => Promise.reject(new Error('unknown command')) };
    await expect(new LumynService().before({}, [], refusing)).resolves.toBeUndefined();
    expect(collector.capturing).toBe(false);
    expect(collector.muted).toBe(false);
    expect(collector.drain().console).toBeUndefined();
  });
});
