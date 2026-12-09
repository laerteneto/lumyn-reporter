import { describe, expect, it } from 'vitest';
import type { LumynAttachment, LumynAttempt, LumynConsoleEntry, LumynRequest, LumynStep } from '@lumyn/schema';
import { buildTimeline, timelineCounts } from '../src/timeline';

const START = 1_000;

const step = (id: string, at: number, overrides: Partial<LumynStep> = {}): LumynStep => ({
  id,
  name: 'get',
  message: `#${id}`,
  state: 'passed',
  kind: 'parent',
  startedAt: START + at,
  ...overrides,
});

const log = (message: string, at?: number, overrides: Partial<LumynConsoleEntry> = {}): LumynConsoleEntry => ({
  level: 'error',
  source: 'app',
  message,
  timestamp: at === undefined ? 0 : START + at,
  ...overrides,
});

const shot = (name: string, at?: number): LumynAttachment => ({
  name,
  path: `attachments/${name}.png`,
  contentType: 'image/png',
  takenAt: at === undefined ? undefined : START + at,
});

const request = (path: string, at: number, overrides: Partial<LumynRequest> = {}): LumynRequest => ({
  method: 'GET',
  url: `https://api.test${path}`,
  status: 200,
  startedAt: START + at,
  ...overrides,
});

const attempt = (overrides: Partial<LumynAttempt>): LumynAttempt => ({
  index: 0,
  status: 'failed',
  startedAt: START,
  durationMs: 5_000,
  steps: [],
  screenshots: [],
  ...overrides,
});

/** A short label per item, to compare the order. */
const order = (a: LumynAttempt) =>
  buildTimeline(a).map((item) => {
    switch (item.kind) {
      case 'step':
        return item.step.id;
      case 'request':
        return new URL(item.request.url).pathname;
      case 'console':
        return item.entry.message;
      case 'screenshot':
        return item.shot.name;
    }
  });

describe('buildTimeline', () => {
  it('puts console messages and screenshots after the last step that started before them', () => {
    const a = attempt({
      steps: [step('visit', 0), step('click', 100), step('total', 300)],
      console: [log('late', 350), log('early', 150)],
      screenshots: [shot('failure', 4_000), shot('cart', 200)],
    });
    expect(order(a)).toEqual(['visit', 'click', 'early', 'cart', 'total', 'late', 'failure']);
  });

  it('places requests by the time they started, before a console message of the same millisecond', () => {
    const a = attempt({
      steps: [step('visit', 0), step('click', 100), step('total', 300)],
      requests: [request('/cart', 120), request('/price', 150, { status: 500 })],
      console: [log('Failed to load resource', 150)],
    });
    expect(order(a)).toEqual(['visit', 'click', '/cart', '/price', 'Failed to load resource', 'total']);
  });

  it('keeps the order of the steps, whatever their times say', () => {
    const a = attempt({
      steps: [step('group', 100), step('inside', 90, { kind: 'child' }), step('after', 200)],
      console: [log('between', 150)],
    });
    expect(order(a)).toEqual(['group', 'inside', 'between', 'after']);
  });

  it('puts what has no time at the end, console first', () => {
    const a = attempt({
      steps: [step('visit', 0), step('click', 100)],
      console: [log('no time'), log('timed', 50)],
      screenshots: [shot('no time shot')],
    });
    expect(order(a)).toEqual(['visit', 'timed', 'click', 'no time', 'no time shot']);
  });

  it('gives each item the hook of the step it follows, and the first hook to what comes before every step', () => {
    const a = attempt({
      steps: [
        step('login', 100, { hook: 'before each' }),
        step('click', 300),
        step('cleanup', 500, { hook: 'after each' }),
      ],
      console: [log('boot', 50), log('in hook', 150), log('in test', 350), log('in cleanup', 600)],
    });
    expect(buildTimeline(a).map((item) => item.hook)).toEqual([
      'before each',
      'before each',
      'before each',
      undefined,
      undefined,
      'after each',
      'after each',
    ]);
  });

  it('gives the time since the attempt started when both times are known', () => {
    const a = attempt({
      steps: [step('visit', 20)],
      console: [log('timed', 120), log('no time')],
      screenshots: [shot('failure', 900)],
    });
    expect(buildTimeline(a).map((item) => item.offsetMs)).toEqual([20, 120, 900, undefined]);
    expect(buildTimeline({ ...a, startedAt: 0 }).map((item) => item.offsetMs)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('works for an attempt with console messages only (unit tests) and for an empty one', () => {
    expect(order(attempt({ console: [log('b', 20), log('a', 10)] }))).toEqual(['a', 'b']);
    expect(buildTimeline(attempt({}))).toEqual([]);
  });
});

describe('timelineCounts', () => {
  it('counts the items of each kind', () => {
    const a = attempt({
      steps: [step('visit', 0), step('load', 10, { kind: 'system' })],
      requests: [request('/a', 3), request('/b', 4), request('/c', 6)],
      console: [log('one', 5)],
      screenshots: [shot('a', 1), shot('b', 2)],
    });
    expect(timelineCounts(buildTimeline(a))).toEqual({ step: 2, request: 3, console: 1, screenshot: 2 });
  });
});
