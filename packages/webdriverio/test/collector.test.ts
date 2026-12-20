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
      ['expect', '#cart-total toHaveText 25.40', 'failed'],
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

  it('names the hook a step ran in', () => {
    expect(hookLabel('beforeEach')).toBe('before each');
    expect(hookLabel('afterAll')).toBe('after all');
    expect(hookLabel(undefined, '"before all" hook for "signs in"')).toBe('before all');
    expect(hookLabel(undefined, 'signs in')).toBeUndefined();

    const service = new LumynService();
    service.beforeHook({ title: '"before each" hook for "signs in"' }, {}, 'beforeEach');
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
    service.before({}, [], browser);
    expect(collector.drain().steps).toEqual([]);
    await service.afterTest({}, {}, { passed: true });
    expect(shots).toEqual([]);
    // And what it runs to close the session, after the last test.
    const closing = new LumynService();
    closing.after();
    command(collector, 'deleteSession', []);
    expect(collector.drain().steps).toEqual([]);
    collector.muted = false;
    await service.afterTest({}, {}, { passed: false });
    const collected = collector.drain();
    expect(collected.screenshots).toMatchObject([{ name: 'failure.png', base64: 'cG5n' }]);
    expect(collected.steps).toEqual([]);

    const off = new LumynService({ screenshotOnFailure: false });
    off.before({}, [], browser);
    await off.afterTest({}, {}, { passed: false });
    expect(collector.drain().screenshots).toEqual([]);

    // A browser that cannot take the picture does not break the run.
    const broken = new LumynService();
    broken.before({}, [], { takeScreenshot: () => Promise.reject(new Error('no such window')) });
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
    expect(second.attempts[0].steps.map((step) => step.name)).toEqual(['getTitle']);
    expect(second.severity).toBeUndefined();
  });
});
