import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  MAX_REPLAY_EVENTS,
  REPLAY_BINDING,
  Recording,
  recorderScript,
  replayMode,
  replayModeOf,
  unpackRecording,
} from '../src/recording';

// rrweb event types: 4 starts a document, 2 is a snapshot of the page, 3 a change.
const meta = (href: string) => JSON.stringify({ type: 4, data: { href, width: 800, height: 600 }, timestamp: 1 });
const snapshot = JSON.stringify({ type: 2, data: { node: { type: 0, childNodes: [], id: 1 } }, timestamp: 2 });
const change = (value: string) => JSON.stringify({ type: 3, data: { source: 0, texts: [{ id: 7, value }] } });

describe('replay option', () => {
  it('reads the mode the reporter left for the fixture', () => {
    expect(replayMode('always')).toBe('always');
    expect(replayMode('off')).toBe('off');
    expect(replayMode('on-failure')).toBe('on-failure');
    expect(replayMode(undefined)).toBe('on-failure');
    expect(replayMode('anything else')).toBe('on-failure');
    expect(replayModeOf(false)).toBe('off');
    expect(replayModeOf('always')).toBe('always');
  });
});

describe('Recording', () => {
  it('times the events with the clock of this process and packs them for the reporter', () => {
    const recording = new Recording();
    recording.add(meta('http://localhost/'), 1_000);
    recording.add(snapshot, 1_005);
    // The page says it is 1970 (a test that replaced the clock, a browser on another machine).
    recording.add(change('26.3'), 1_200);
    // Time never goes back, whatever the order the events arrive in.
    recording.add(change('27.1'), 1_100);
    recording.add('not json', 1_300);

    const { events, truncated } = unpackRecording(recording.pack()!);
    expect(truncated).toBe(false);
    expect(events.map((e) => [e.type, e.timestamp])).toEqual([
      [4, 1_000],
      [2, 1_005],
      [3, 1_200],
      [3, 1_200],
    ]);
    expect(events[3].data).toEqual({ source: 0, texts: [{ id: 7, value: '27.1' }] });
  });

  it('packs nothing when the page sent nothing', () => {
    expect(new Recording().pack()).toBeUndefined();
  });

  it('stops at the limit and says the recording is cut', () => {
    const recording = new Recording();
    recording.add(meta('http://localhost/'), 1_000);
    recording.add(snapshot, 1_001);
    for (let i = 0; i < MAX_REPLAY_EVENTS; i += 1) recording.add('{"type":3}', 2_000);
    expect(recording.size).toBe(MAX_REPLAY_EVENTS);
    const { events, truncated } = unpackRecording(recording.pack()!);
    expect(events).toHaveLength(MAX_REPLAY_EVENTS);
    expect(truncated).toBe(true);
  });

  it('records one page at a time', () => {
    const recording = new Recording();
    const first = { closed: false };
    const second = { closed: false };
    const closed = (page: { closed: boolean }) => page.closed;
    // A page comes in at the start of a document, never in the middle of one.
    expect(recording.accepts(first, 3, closed)).toBe(false);
    expect(recording.accepts(first, 4, closed)).toBe(true);
    expect(recording.accepts(first, 3, closed)).toBe(true);
    // A second tab while the first is open is left out.
    expect(recording.accepts(second, 4, closed)).toBe(false);
    // Once the first closes, the second takes its place from its next document.
    first.closed = true;
    expect(recording.accepts(second, 3, closed)).toBe(false);
    expect(recording.accepts(second, 4, closed)).toBe(true);
    expect(recording.accepts(second, 3, closed)).toBe(true);
    expect(recording.accepts(first, 3, closed)).toBe(false);
  });
});

describe('recorderScript', () => {
  /** A stand-in for rrweb's recorder: it counts starts and stops and hands over the options it was given. */
  const fakeRecorder = `this.rrwebRecord = { record: function (options) {
    probe.starts += 1; probe.options = options;
    return function () { probe.stops += 1; };
  } };`;

  type Observer = { callback: (records: unknown[]) => void; options: any; active: boolean; taken: number };

  /** A page as the script sees it. By default a real page that is still loading, with content in its body. */
  function page(overrides: Record<string, unknown> = {}, body: Record<string, unknown> = { firstElementChild: {} }) {
    const calls: unknown[][] = [];
    const probe: { starts: number; stops: number; options?: any; observers: Observer[] } = {
      starts: 0,
      stops: 0,
      observers: [],
    };
    const document = { body, documentElement: { tagName: 'HTML' }, readyState: 'loading' };
    const win: Record<string, unknown> = {
      probe,
      document,
      MutationObserver: class {
        private readonly observer: Observer;
        constructor(callback: (records: unknown[]) => void) {
          this.observer = { callback, options: undefined, active: false, taken: 0 };
          probe.observers.push(this.observer);
        }
        observe(_target: unknown, options: unknown) {
          this.observer.options = options;
          this.observer.active = true;
        }
        disconnect() {
          this.observer.active = false;
        }
        takeRecords() {
          this.observer.taken += 1;
          return [];
        }
      },
      [REPLAY_BINDING]: (...args: unknown[]) => {
        calls.push(args);
        return Promise.resolve();
      },
    };
    win.window = win;
    win.top = win;
    Object.assign(win, overrides);
    runInNewContext(recorderScript(fakeRecorder), win);
    return { calls, probe, body, document };
  }

  it('starts the recorder with passwords masked and sends each event with its type', () => {
    const { calls, probe } = page();
    expect(probe.starts).toBe(1);
    expect(probe.options).toMatchObject({
      recordAfter: 'DOMContentLoaded',
      maskInputOptions: { password: true },
      recordCanvas: false,
      collectFonts: false,
    });
    probe.options.emit({ type: 4, data: { href: 'http://localhost/' } });
    probe.options.emit({ type: 3 });
    expect(calls).toEqual([
      [4, '{"type":4,"data":{"href":"http://localhost/"}}'],
      [3, '{"type":3}'],
    ]);
  });

  it('adds nothing to the window of the page', () => {
    // A window object the test can look at afterwards: the recorder ran, and left no global behind.
    const win: Record<string, unknown> = {};
    win.top = win;
    const { probe } = page({ window: win, top: win });
    expect(probe.starts).toBe(1);
    expect(Object.keys(win)).toEqual(['top']);
  });

  it('leaves frames alone', () => {
    expect(page({ top: {} }).probe.starts).toBe(0);
  });

  it('waits on the empty page of a new tab until something is written into it', () => {
    // The tab is already loaded when the script runs, with nothing but blank text in it.
    const body: Record<string, unknown> = { firstElementChild: null, textContent: '\n ' };
    const loaded = { body, documentElement: { tagName: 'HTML' }, readyState: 'complete' };
    const { probe } = page({ document: loaded }, body);
    expect(probe.starts).toBe(0);
    const [rewrites, waiting] = probe.observers;
    expect(waiting.options).toEqual({ childList: true, subtree: true });

    // A change that leaves it empty is not worth a recording yet.
    waiting.callback([]);
    expect(probe.starts).toBe(0);
    body.textContent = 'Hello';
    waiting.callback([]);
    expect(probe.starts).toBe(1);
    // It stops waiting, and what was written does not count as a rewrite of a recorded page.
    expect(waiting.active).toBe(false);
    expect(rewrites.taken).toBe(1);
  });

  it('records an empty page that is still loading: it is a real page', () => {
    const { probe } = page({}, { firstElementChild: null, textContent: '' });
    expect(probe.starts).toBe(1);
    expect(probe.observers).toHaveLength(1);
  });

  it('records again when the document of a recorded page is written anew', () => {
    const { probe, document } = page();
    const [rewrites] = probe.observers;
    expect(rewrites.options).toEqual({ childList: true });
    const rewrite = [{ addedNodes: [document.documentElement] }];
    // Before the first snapshot this is just the page loading.
    rewrites.callback(rewrite);
    expect(probe.starts).toBe(1);
    probe.options.emit({ type: 2 });
    // Other nodes added to the document are ordinary changes.
    rewrites.callback([{ addedNodes: [{ tagName: 'DIV' }] }]);
    expect(probe.starts).toBe(1);
    rewrites.callback(rewrite);
    expect([probe.stops, probe.starts]).toEqual([1, 2]);
    // The new recording needs its own snapshot before another rewrite counts.
    rewrites.callback(rewrite);
    expect(probe.starts).toBe(2);
  });

  it('goes on without the recording when the recorder cannot start', () => {
    const broken = recorderScript('throw new Error("blocked");');
    const win: Record<string, unknown> = {
      document: { readyState: 'loading' },
      MutationObserver: class {
        observe() {}
      },
    };
    win.window = win;
    win.top = win;
    expect(() => runInNewContext(broken, win)).not.toThrow();
    // Not even a document to look at.
    const bare: Record<string, unknown> = {};
    bare.window = bare;
    bare.top = bare;
    expect(() => runInNewContext(broken, bare)).not.toThrow();
  });
});
