import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installScript, PAGE_STATE, READ_SCRIPT, type PageData } from '../src/classic';
import { collector } from '../src/collector';
import LumynService from '../src/index';
import { encoderArgs } from '../src/video';

/** A page as the scripts see it, and a way to run a script in it like `browser.execute` does. */
function page() {
  const listeners: Record<string, Array<(event: any) => void>> = {};
  const logged: unknown[][] = [];
  class Xhr {
    status = 0;
    private handlers: Array<() => void> = [];
    open(_method: string, _url: string) {}
    send() {}
    addEventListener(_name: string, handler: () => void) {
      this.handlers.push(handler);
    }
    end(status: number) {
      this.status = status;
      for (const handler of this.handlers) handler.call(this);
    }
  }
  const win: Record<string, any> = {
    console: { warn: (...args: unknown[]) => logged.push(args), error: (...args: unknown[]) => logged.push(args) },
    location: { href: 'https://shop.test/cart' },
    addEventListener: (name: string, handler: (event: any) => void) => (listeners[name] ??= []).push(handler),
    fetch: (url: string) =>
      url.includes('down') ? Promise.reject(new Error('Load failed')) : Promise.resolve({ status: 201 }),
    XMLHttpRequest: Xhr,
    URL,
    Error,
    JSON,
    Date,
    String,
    Promise,
  };
  win.window = win;
  const execute = (script: string) => runInNewContext(`(function () {\n${script}\n})()`, win) as unknown;
  const emit = (name: string, event: object) => (listeners[name] ?? []).forEach((handler) => handler(event));
  return { win, execute, emit, logged, Xhr };
}

describe('@lumyn/webdriverio in a session without WebDriver BiDi (Safari)', () => {
  beforeEach(() => {
    collector.drain();
    collector.muted = false;
    collector.capturing = false;
    collector.recordingPage = false;
  });
  afterEach(() => {
    collector.capturing = false;
    collector.recordingPage = false;
    collector.drain();
  });

  it('keeps the console, the exceptions and the requests of the page until they are read', async () => {
    const { win, execute, emit, logged } = page();
    expect(execute(READ_SCRIPT)).toEqual({ missing: true });
    execute(installScript());
    // Adding it twice starts nothing twice.
    execute(installScript());

    win.console.warn('slow', { ms: 900 });
    win.console.error(new Error('boom'));
    emit('error', { message: 'x is not defined', error: { stack: 'ReferenceError: x\n    at cart.js:3:1' } });
    emit('unhandledrejection', { reason: new Error('no network') });
    // An image of the page that failed to load.
    emit('error', { target: { tagName: 'IMG', src: '/logo.png' } });
    await win.fetch('/api/cart', { method: 'post' });
    await win.fetch('/down').catch(() => undefined);
    const waiting = new win.XMLHttpRequest();
    waiting.open('get', '/api/slow');
    waiting.send();
    const done = new win.XMLHttpRequest();
    done.open('put', 'https://api.test/items/1');
    done.send();
    done.end(500);

    // The page still logs to its own console.
    expect(logged).toHaveLength(2);
    const data = execute(READ_SCRIPT) as PageData;
    expect(data.console?.map((entry) => [entry.level, entry.source, entry.message.split('\n')[0]])).toEqual([
      ['warn', 'app', 'slow {"ms":900}'],
      ['error', 'app', 'Error: boom'],
      ['error', 'exception', 'x is not defined'],
      ['error', 'exception', 'Unhandled promise rejection: no network'],
    ]);
    expect(data.console?.[2].stack).toContain('cart.js:3:1');
    // The request that has not ended stays in the page until it does.
    expect(data.requests?.map((r) => [r.method, r.url, r.type, r.status, r.error])).toEqual([
      ['GET', 'https://shop.test/logo.png', 'image', undefined, 'Failed to load'],
      ['POST', 'https://shop.test/api/cart', 'fetch', 201, undefined],
      ['GET', 'https://shop.test/down', 'fetch', undefined, 'Load failed'],
      ['PUT', 'https://api.test/items/1', 'xhr', 500, undefined],
    ]);
    expect(execute(READ_SCRIPT)).toMatchObject({ console: [], requests: [], replay: [] });
    waiting.end(200);
    expect((execute(READ_SCRIPT) as PageData).requests).toMatchObject([
      { url: 'https://shop.test/api/slow', status: 200 },
    ]);
  });

  it('lists the requests the page made while it loaded, from the list the browser keeps', () => {
    const { win, execute } = page();
    let observed: (list: { getEntries(): object[] }) => void = () => undefined;
    win.performance = { timeOrigin: 1_000_000, now: () => 500 };
    win.PerformanceObserver = class {
      constructor(callback: typeof observed) {
        observed = callback;
      }
      observe() {}
    };
    win.Math = Math;
    execute(installScript());
    observed({
      getEntries: () => [
        { initiatorType: 'fetch', name: 'https://api.test/me', startTime: 120.4, duration: 35.2, responseStatus: 200 },
        { initiatorType: 'img', name: 'https://shop.test/logo.png', startTime: 50, duration: 5 },
      ],
    });
    // One that was still going when the script came ends later; one that started after it is seen by the script.
    observed({
      getEntries: () => [
        { initiatorType: 'xmlhttprequest', name: 'https://api.test/cart', startTime: 200, duration: 10 },
        { initiatorType: 'fetch', name: 'https://api.test/later', startTime: 900, duration: 10 },
      ],
    });
    expect((execute(READ_SCRIPT) as PageData).requests).toEqual([
      { method: 'GET', url: 'https://api.test/me', type: 'fetch', at: 1_000_120, ms: 35, status: 200 },
      { method: 'GET', url: 'https://api.test/cart', type: 'xhr', at: 1_000_200, ms: 10 },
    ]);
  });

  it('starts the recorder in the page and keeps its events for the replay', () => {
    const { win, execute } = page();
    execute(installScript(`window.__lumynRecord(4, '{"type":4}');`));
    expect(win[PAGE_STATE].replay).toMatchObject([[expect.any(Number), '{"type":4}']]);
  });

  it('reads the page after the commands of the test, and adds the script to a new page', async () => {
    const { execute, win } = page();
    const scripts: string[] = [];
    const browser = {
      isBidi: false,
      takeScreenshot: async () => 'cG5n',
      getUrl: async () => 'https://shop.test/cart',
      execute: async (script: string) => {
        scripts.push(script === READ_SCRIPT ? 'read' : script.includes(PAGE_STATE) ? 'install' : 'other');
        return execute(script);
      },
    };
    class Service extends LumynService {
      protected async recorderSource() {
        return `this.rrwebRecord = { record: function (options) { options.emit({ type: 4 }); options.emit({ type: 2 }); } };`;
      }
    }
    win.document = { body: { firstElementChild: {} }, documentElement: {}, readyState: 'complete' };
    win.MutationObserver = class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
    win.top = win;
    const service = new Service();
    await service.before({}, [], browser);
    collector.drain();
    expect(collector.recordingPage).toBe(true);

    // The first command opens the page: the script is not there yet, and is added.
    await service.beforeCommand('url', ['/cart']);
    await service.afterCommand('url', ['/cart'], null);
    expect(scripts).toEqual(['read', 'read', 'install']);
    win.console.error('total is NaN');
    // Finding an element reads nothing; a command on it does.
    await service.beforeCommand('$', ['#total']);
    await service.afterCommand('$', ['#total'], {});
    await service.beforeCommand('getText', []);
    await service.afterCommand('getText', [], 'NaN');
    expect(scripts).toEqual(['read', 'read', 'install', 'read']);
    await service.afterTest({}, {}, { passed: true });

    const collected = collector.drain();
    expect(collected.steps.map((step) => step.name)).toEqual(['url', '$', 'getText']);
    expect(collected.console).toMatchObject([{ level: 'error', source: 'app', message: 'total is NaN' }]);
    expect(collected.requests).toEqual([]);
    expect(collected.recording?.read().events.map((event) => event.type)).toEqual([4, 2]);
  });

  it('does none of it in a session that has WebDriver BiDi, or with the replay off', async () => {
    const scripts: string[] = [];
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      execute: async (s: string) => void scripts.push(s),
    };
    const service = new LumynService({ replay: false });
    await service.before({}, [], browser);
    await service.beforeCommand('url', ['/']);
    await service.afterCommand('url', ['/'], null);
    await service.afterTest({}, {}, { passed: true });
    expect(scripts).toEqual([]);
    expect(collector.capturing).toBe(false);

    const { execute } = page();
    const off = new LumynService({ replay: false });
    await off.before({}, [], { ...browser, isBidi: false, execute: async (s: string) => execute(s) });
    expect(collector.capturing).toBe(true);
    expect(collector.recordingPage).toBe(false);
  });

  it('makes the video of such a session from a picture taken after each command', async () => {
    const { execute } = page();
    let pictures = 0;
    const browser = {
      isBidi: false,
      execute: async (script: string) => execute(script),
      takeScreenshot: async () => {
        pictures += 1;
        return Buffer.from(`png ${pictures}`).toString('base64');
      },
    };
    const started: Array<{ codec?: string; capture: () => Promise<string> }> = [];
    class Service extends LumynService {
      protected hasEncoder() {
        return true;
      }
      protected frameRecorder(capture: () => Promise<string>, path: string, codec?: 'mjpeg' | 'png') {
        started.push({ codec, capture });
        return { start: () => undefined, stop: async () => path, path } as any;
      }
    }
    const service = new Service({ replay: false, video: 'always', screenshotOnFailure: false });
    await service.before({}, [], browser);
    await service.beforeTest();
    expect(started.map((entry) => entry.codec)).toEqual(['png']);
    // The video starts with the page as it is, and follows the commands.
    expect(Buffer.from(await started[0].capture(), 'base64').toString()).toBe('png 1');
    await service.beforeCommand('click', []);
    await service.afterCommand('click', [], null);
    expect(Buffer.from(await started[0].capture(), 'base64').toString()).toBe('png 2');
    await service.afterTest({}, {}, { passed: true });
    expect(collector.drain().video?.path).toMatch(/video-1\.webm$/);
    // No more pictures once the video ended.
    const taken = pictures;
    await service.afterCommand('click', [], null);
    expect(pictures).toBe(taken);
    await service.after();
    expect(encoderArgs('/tmp/v.webm', 5, 'png')).toContain('png');
  });
});
