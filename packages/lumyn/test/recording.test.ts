import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { MAX_REPLAY_EVENTS, Recording, recorderShell } from '../src/index.js';

/** The script as an adapter builds it: the recorder it carries between the two halves. */
function recorderScript(source: string, binding: string, options?: { snapshot?: string }): string {
  const { before, after } = recorderShell(binding, options);
  return before + source + after;
}

/** A stand-in for rrweb's recorder: it keeps the options it was given and counts the snapshots asked of it. */
const fakeRecorder = `this.rrwebRecord = { record: Object.assign(function (options) {
    probe.starts += 1; probe.options = options;
    return function () {};
  }, { takeFullSnapshot: function (checkout) { probe.snapshots.push(checkout); } }) };`;

/** A page that is still loading, with content: the recorder starts at once. */
function page(script: string) {
  const probe = { starts: 0, snapshots: [] as unknown[], options: undefined as any };
  const sent: unknown[][] = [];
  const win: Record<string, unknown> = {
    probe,
    document: { body: { firstElementChild: {} }, documentElement: {}, readyState: 'loading' },
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
    __send: (...args: unknown[]) => sent.push(args),
  };
  win.window = win;
  win.top = win;
  runInNewContext(script, win);
  return { win, probe, sent };
}

describe('recorderScript', () => {
  it('sends each event through the function of the page it is told', () => {
    const { probe, sent, win } = page(recorderScript(fakeRecorder, '__send'));
    expect(probe.starts).toBe(1);
    probe.options.emit({ type: 3 });
    expect(sent).toEqual([[3, '{"type":3}']]);
    // No way to ask for a snapshot unless the adapter asks for one.
    expect(Object.keys(win).some((key) => /snapshot/i.test(key))).toBe(false);
  });

  it('adds a function that records the whole page again, for adapters whose tests share a page', () => {
    const { probe, win } = page(recorderScript(fakeRecorder, '__send', { snapshot: '__again' }));
    const again = win.__again as () => void;
    expect(typeof again).toBe('function');
    // Nothing to take again before the page was recorded whole once.
    again();
    expect(probe.snapshots).toEqual([]);
    probe.options.emit({ type: 2 });
    again();
    expect(probe.snapshots).toEqual([true]);
  });

  it('never breaks the page when the snapshot cannot be taken', () => {
    const broken = `this.rrwebRecord = { record: Object.assign(function (options) { probe.options = options; },
      { takeFullSnapshot: function () { throw new Error('detached'); } }) };`;
    const { probe, win } = page(recorderScript(broken, '__send', { snapshot: '__again' }));
    probe.options.emit({ type: 2 });
    expect(() => (win.__again as () => void)()).not.toThrow();
  });
});

describe('Recording', () => {
  it('reads its events back with the time each one arrived, and says when it was cut', () => {
    const recording = new Recording();
    recording.add('{"type":4,"timestamp":1}', 1000);
    recording.add('not json', 1001);
    recording.add('{"type":2,"timestamp":2}', 1002);
    expect(recording.read()).toEqual({
      events: [
        { type: 4, timestamp: 1000 },
        { type: 2, timestamp: 1002 },
      ],
      truncated: false,
    });

    const full = new Recording();
    for (let i = 0; i <= MAX_REPLAY_EVENTS; i++) full.add('{"type":3}', i);
    expect(full.size).toBe(MAX_REPLAY_EVENTS);
    expect(full.read().truncated).toBe(true);
  });
});
