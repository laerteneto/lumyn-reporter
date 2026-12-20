import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LumynSpecResult } from '@lumyn/core';
import { collector } from '../src/collector';
import LumynService, { LumynReporter, type LumynReporterOptions, type LumynWebdriverioOptions } from '../src/index';
import { REPLAY_BINDING, REPLAY_SNAPSHOT } from '../src/shared';

// rrweb event types: 4 starts a document, 2 is a snapshot of the page, 3 a change.
const meta = JSON.stringify({ type: 4, data: { href: 'http://shop/', width: 800, height: 600 }, timestamp: 1 });
const snapshot = JSON.stringify({ type: 2, data: { node: { type: 0, childNodes: [], id: 1 } }, timestamp: 2 });
const change = (value: string) => JSON.stringify({ type: 3, data: { source: 0, texts: [{ id: 7, value }] } });

/** The service with a recorder that needs no build. */
class Service extends LumynService {
  protected async recorderSource(): Promise<string> {
    return 'this.rrwebRecord = { record: function () {} }; /* RECORDER SOURCE */';
  }
}

/** A browser that keeps what the service asks of it. */
function fakeBrowser(overrides: object = {}) {
  const calls = {
    scripts: [] as string[],
    preload: [] as Array<{ functionDeclaration: string; contexts?: string[] }>,
    executed: [] as string[],
    listeners: [] as Array<(data: unknown) => void>,
  };
  const browser = {
    isBidi: true,
    takeScreenshot: async () => '',
    sessionSubscribe: async () => undefined,
    on: () => undefined,
    async addInitScript(script: (...args: never[]) => void) {
      // WebdriverIO sends the function to the page as text, and runs it as a command of its own.
      collector.commandStart('scriptAddPreloadScript', []);
      collector.commandEnd('scriptAddPreloadScript', [], null, undefined);
      calls.scripts.push(script.toString());
      return { on: (_event: 'data', listener: (data: unknown) => void) => calls.listeners.push(listener) };
    },
    async scriptAddPreloadScript(params: { functionDeclaration: string; contexts?: string[] }) {
      calls.preload.push(params);
    },
    getWindowHandle: async () => 'tab-1',
    async execute(script: string) {
      collector.commandStart('execute', [script]);
      collector.commandEnd('execute', [script], null, undefined);
      calls.executed.push(script);
    },
    ...overrides,
  };
  return { browser, calls };
}

/** Runs one test through the reporter, with what the page "recorded" while it ran. */
function runTest(options: LumynReporterOptions, status: 'passed' | 'failed', events: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'lumyn-wdio-replay-'));
  const file = join(root, 'test/cart.spec.ts');
  mkdirSync(join(root, 'test'));
  writeFileSync(file, 'x');
  const reporter = new LumynReporter({ rootDir: root, ...options });
  const runner = { specs: [pathToFileURL(file).href], capabilities: {}, specFileAttempt: 0 } as any;
  const stats = { title: 'a test', start: new Date(), duration: 5, error: new Error('nope') } as any;
  reporter.onRunnerStart(runner);
  reporter.onTestStart();
  for (const event of events) collector.replayEvent(event);
  if (status === 'failed') reporter.onTestFail(stats);
  else reporter.onTestPass(stats);
  reporter.onRunnerEnd(runner);
  const dir = join(root, 'lumyn-results');
  const name = readdirSync(dir).find((entry) => entry.startsWith('spec-'))!;
  const spec = JSON.parse(readFileSync(join(dir, name), 'utf8')) as LumynSpecResult;
  return { dir, replay: spec.tests[0].attempts[0].replay };
}

describe('@lumyn/webdriverio replay', () => {
  beforeEach(() => {
    collector.recordingPage = false;
    collector.drain();
    collector.needsSnapshot = false;
    collector.muted = false;
    collector.capturing = false;
  });

  it('adds the recorder to the pages of the tab and keeps what it sends', async () => {
    const { browser, calls } = fakeBrowser();
    await new Service().before({}, [], browser);
    expect(calls.scripts).toHaveLength(1);
    const [script] = calls.scripts;
    // The init script only gives the page a way to send data back. WebdriverIO sends its whole text along with
    // every message, so the recorder must never be in it.
    expect(script).toMatch(/^function anonymous\(emit\s*\)/);
    expect(script).toContain(`window["${REPLAY_BINDING}"] = function (type, json) { emit(json); };`);
    expect(script.length).toBeLessThan(200);
    // The recorder is a preload script of the same tab, added after the function it sends its events through.
    expect(calls.preload).toHaveLength(1);
    expect(calls.preload[0].contexts).toEqual(['tab-1']);
    expect(calls.preload[0].functionDeclaration).toMatch(/^function \(\) \{/);
    expect(calls.preload[0].functionDeclaration).toContain('/* RECORDER SOURCE */');
    expect(calls.preload[0].functionDeclaration).toContain(`window["${REPLAY_SNAPSHOT}"] = function ()`);
    expect(collector.recordingPage).toBe(true);
    // Setting the recording up is not a step of any test.
    expect(collector.drain().steps).toEqual([]);

    calls.listeners[0](meta);
    calls.listeners[0](snapshot);
    calls.listeners[0]({ not: 'text' });
    expect(collector.drain().recording?.size).toBe(2);
  });

  it('records nothing when the replay is off or the session can add no script to the page', async () => {
    const setups: Array<[LumynWebdriverioOptions, object]> = [
      [{ replay: false }, {}],
      // Without WebDriver BiDi the recorder is added with `execute` (see classic.test.ts): here there is none.
      [{}, { isBidi: false, execute: undefined }],
      [{}, { addInitScript: undefined }],
      [{}, { scriptAddPreloadScript: undefined }],
    ];
    for (const [options, overrides] of setups) {
      const { browser, calls } = fakeBrowser(overrides);
      await new Service(options).before({}, [], browser);
      expect(calls.scripts).toEqual([]);
      expect(collector.recordingPage).toBe(false);
      expect(collector.drain().recording).toBeUndefined();
    }
  });

  it('goes on without the replay when the browser refuses the script', async () => {
    const { browser } = fakeBrowser({ addInitScript: () => Promise.reject(new Error('unknown command')) });
    const warn = console.warn;
    const warnings: unknown[] = [];
    console.warn = (...args) => warnings.push(args[0]);
    try {
      await expect(new Service().before({}, [], browser)).resolves.toBeUndefined();
    } finally {
      console.warn = warn;
    }
    expect(warnings).toEqual(['[lumyn] The page could not be recorded for the replay:']);
    expect(collector.recordingPage).toBe(false);
    expect(collector.muted).toBe(false);
  });

  it('asks the page for a whole new picture when a test starts on the page another one left', async () => {
    const { browser, calls } = fakeBrowser();
    const service = new Service();
    await service.before({}, [], browser);
    // The first test starts with nothing recorded yet: its own navigation brings the first picture.
    await service.beforeTest();
    expect(calls.executed).toEqual([]);

    // A result was reported: from here on the recording belongs to the next test.
    collector.drain();
    expect(collector.needsSnapshot).toBe(true);
    await service.beforeHook({ title: '"before each" hook for "second"' }, {}, 'beforeEach');
    await service.beforeTest();
    expect(calls.executed).toHaveLength(1);
    expect(calls.executed[0]).toContain(`window["${REPLAY_SNAPSHOT}"]`);
    expect(collector.drain().steps).toEqual([]);

    // A page that cannot run the script does not stop the test.
    const refusing = fakeBrowser({ execute: () => Promise.reject(new Error('no such window')) });
    const other = new Service();
    await other.before({}, [], refusing.browser);
    collector.drain();
    await expect(other.beforeTest()).resolves.toBeUndefined();
    expect(collector.muted).toBe(false);
  });

  it('keeps the recording of a failed attempt, from the first whole picture of the page', () => {
    collector.recordingPage = true;
    // The first event is the end of what the test before this one was doing: it cannot be played.
    const { dir, replay } = runTest({}, 'failed', [change('left over'), meta, snapshot, change('typed')]);
    expect(replay).toMatchObject({ events: 3 });
    expect(existsSync(join(dir, replay!.path))).toBe(true);
    expect(readFileSync(join(dir, replay!.path), 'utf8')).toMatch(/^window\.__lumynReplay&&/);
  });

  it('follows the replay option for the attempts it keeps', () => {
    const events = [meta, snapshot, change('typed')];
    collector.recordingPage = true;
    expect(runTest({}, 'passed', events).replay).toBeUndefined();
    expect(runTest({ replay: 'on-failure' }, 'passed', events).replay).toBeUndefined();
    expect(runTest({ replay: 'always' }, 'passed', events).replay).toMatchObject({ events: 3 });
    expect(runTest({ replay: false }, 'failed', events).replay).toBeUndefined();
    // Nothing to play: the page was never recorded whole.
    expect(runTest({}, 'failed', [change('only a change')]).replay).toBeUndefined();
    expect(runTest({}, 'failed', []).replay).toBeUndefined();
    // And when the page is not being recorded, what is left in the buffer is not a replay.
    collector.recordingPage = false;
    expect(runTest({}, 'failed', events).replay).toBeUndefined();
  });
});
