import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { LumynAttempt, LumynReplay, LumynStep } from '@lumyn/schema';
import { inflate, nextMark, replayMarks } from '../src/replay';
import { activeItem, buildTimeline, itemMoment } from '../src/timeline';

const START = 10_000;
const replay: LumynReplay = {
  id: 'r1',
  path: 'attachments/a/replay.js',
  startedAt: START,
  durationMs: 1_000,
  events: 3,
};

const step = (id: string, at: number, durationMs?: number): LumynStep => ({
  id,
  name: 'get',
  message: `#${id}`,
  state: 'passed',
  kind: 'parent',
  startedAt: START + at,
  durationMs,
});

const attempt: LumynAttempt = {
  index: 0,
  status: 'failed',
  startedAt: START,
  durationMs: 1_000,
  steps: [step('visit', 0, 100), step('click', 200, 50), step('total', 400, 500)],
  requests: [{ method: 'GET', url: 'https://api.test/cart', status: 200, startedAt: START + 210, durationMs: 90 }],
  console: [{ level: 'error', source: 'app', message: 'boom', timestamp: START + 320 }],
  screenshots: [{ name: 'failure', path: 'attachments/a/f.png', contentType: 'image/png' }],
};

describe('inflate', () => {
  it('reads what the core wrote: base64 of gzipped JSON', async () => {
    const events = [{ type: 2, timestamp: 1, data: { text: 'Preço: R$ 5,50 </script>' } }];
    const data = gzipSync(JSON.stringify(events)).toString('base64');
    expect(await inflate(data)).toEqual(events);
  });
});

describe('itemMoment', () => {
  it('is the end of a step or a request, and the time of a console message or a screenshot', () => {
    const moments = buildTimeline(attempt).map((item) => [item.kind, itemMoment(item)]);
    expect(moments).toEqual([
      ['step', START + 100],
      ['step', START + 250],
      ['request', START + 300],
      ['console', START + 320],
      ['step', START + 900],
      ['screenshot', undefined], // no time recorded
    ]);
  });
});

describe('activeItem', () => {
  const items = buildTimeline(attempt);
  const keyAt = (offset: number) => activeItem(items, START + offset);

  it('is the last item whose moment has passed', () => {
    expect(keyAt(50)).toBeUndefined(); // the first step has not ended yet
    expect(keyAt(100)).toBe('step-visit');
    expect(keyAt(310)).toBe('request-0');
    expect(keyAt(330)).toBe('console-0');
    expect(keyAt(5_000)).toBe('step-total');
    expect(activeItem(items, undefined)).toBeUndefined();
  });
});

describe('replayMarks', () => {
  it('turns moments into offsets in the recording, sorted, without repeats or moments outside it', () => {
    const marks = replayMarks([START + 900, undefined, START + 100, START + 100, START - 5, START + 4_000], replay);
    expect(marks).toEqual([100, 900]);
  });
});

describe('nextMark', () => {
  const marks = [100, 250, 900];

  it('goes to the next or the previous mark, skipping the one the replay is at', () => {
    expect(nextMark(marks, 0, 1)).toBe(100);
    expect(nextMark(marks, 100, 1)).toBe(250);
    expect(nextMark(marks, 110, 1)).toBe(250); // within the slack of 100: still "at" it
    expect(nextMark(marks, 900, 1)).toBeUndefined();
    expect(nextMark(marks, 900, -1)).toBe(250);
    expect(nextMark(marks, 260, -1)).toBe(100);
    expect(nextMark(marks, 100, -1)).toBeUndefined();
  });
});
