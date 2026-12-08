import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  codeFrameFromSource,
  collectRuntimeEvents,
  createRuntimeApi,
  locationInStack,
  mergeMeta,
  metaFromAnnotations,
  normalizeMeta,
  stripAnsi,
  type LumynRuntimeEvent,
} from '../src/index.js';

function recorder() {
  const events: LumynRuntimeEvent[] = [];
  return { events, api: createRuntimeApi((event) => events.push(event)) };
}

describe('runtime API', () => {
  it('records nested steps (sync and async) with depth, state and order', async () => {
    const { events, api } = recorder();
    const value = api.step('outer', () => {
      api.step('inner', () => 1);
      return 42;
    });
    expect(value).toBe(42);
    await api.step('async', async () => {
      await Promise.resolve();
    });

    const { steps } = collectRuntimeEvents(events);
    expect(steps.map((s) => [s.message, s.depth ?? 0, s.state, s.kind])).toEqual([
      ['outer', 0, 'passed', 'parent'],
      ['inner', 1, 'passed', 'child'],
      ['async', 0, 'passed', 'parent'],
    ]);
  });

  it('marks failing steps and rethrows the error', async () => {
    const { events, api } = recorder();
    expect(() =>
      api.step('sync fails', () => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    await expect(api.step('async fails', () => Promise.reject(new Error('nope')))).rejects.toThrow('nope');
    const { steps } = collectRuntimeEvents(events);
    expect(steps.map((s) => [s.message, s.state, s.error])).toEqual([
      ['sync fails', 'failed', 'boom'],
      ['async fails', 'failed', 'nope'],
    ]);
    // Depth is restored after a failure.
    api.step('after', () => undefined);
    expect(collectRuntimeEvents(events).steps.at(-1)?.depth).toBeUndefined();
  });

  it('normalizes metadata and attachments', () => {
    const { events, api } = recorder();
    api.meta({
      severity: 'critical',
      issue: ['https://a', 'https://b'],
      parameters: { user: 'ana', items: ['x', 'y'] },
    });
    api.meta({ owner: 'Ana', tms: 'https://t', parameters: { user: 'bob', nested: { a: 1 } } });
    api.attach('text', 'hello');
    api.attach('json', { a: 1 });
    const { meta, attachments } = collectRuntimeEvents(events);
    expect(meta).toEqual({
      severity: 'critical',
      owner: 'Ana',
      links: [
        { type: 'issue', url: 'https://a' },
        { type: 'issue', url: 'https://b' },
        { type: 'tms', url: 'https://t' },
      ],
      parameters: [
        { name: 'user', value: 'bob' },
        { name: 'items', value: 'x, y' },
        { name: 'nested', value: '{"a":1}' },
      ],
    });
    expect(attachments).toEqual([
      { name: 'text', contentType: 'text/plain', content: 'hello' },
      { name: 'json', contentType: 'application/json', content: '{\n  "a": 1\n}' },
    ]);
  });

  it('keeps a repeated link once (metadata recorded by every retry)', () => {
    const meta = normalizeMeta({ issue: 'https://a' });
    expect(mergeMeta(mergeMeta(meta, meta), meta).links).toEqual([{ type: 'issue', url: 'https://a' }]);
  });

  it('merges metadata and maps annotations', () => {
    expect(mergeMeta(normalizeMeta({ feature: 'A' }), normalizeMeta({ feature: 'B', epic: 'E' }))).toEqual({
      feature: 'B',
      epic: 'E',
    });
    expect(
      metaFromAnnotations([
        { type: 'severity', description: 'Minor' },
        { type: 'parameter', description: 'plan: pro' },
        { type: 'note', description: 'ignored' },
      ]),
    ).toEqual({ severity: 'minor', parameters: [{ name: 'plan', value: 'pro' }] });
  });
});

describe('code frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumyn-frame-'));
  const file = join(dir, 'cart.test.ts');
  writeFileSync(file, ['line 1', 'line 2', 'line 3', '  expect(total).toBe(25.4);', 'line 5', 'line 6'].join('\n'));

  it('builds a frame around the failing line with a caret', () => {
    const frame = codeFrameFromSource(file, 4, 17, { rootDir: dir })!;
    expect(frame).toMatchObject({ file: 'cart.test.ts', line: 4, column: 17, language: 'ts' });
    expect(frame.frame.split('\n')).toEqual([
      '  2 | line 2',
      '  3 | line 3',
      '> 4 |   expect(total).toBe(25.4);',
      '    |                 ^',
      '  5 | line 5',
      '  6 | line 6',
    ]);
  });

  it('returns nothing for unknown files or lines', () => {
    expect(codeFrameFromSource(join(dir, 'missing.ts'), 1, 1)).toBeUndefined();
    expect(codeFrameFromSource(file, 99, 1)).toBeUndefined();
  });

  it('finds the test file in a stack trace and strips colors', () => {
    const stack = `Error: boom\n    at helper (/app/src/cart.js:3:9)\n    at Object.<anonymous> (${file}:4:17)`;
    expect(locationInStack(stack, file)).toEqual({ line: 4, column: 17 });
    expect(locationInStack(stack, '/other.ts')).toBeUndefined();
    expect(locationInStack(`    at ${file}:7:3`, file)).toEqual({ line: 7, column: 3 });
    expect(locationInStack(`    at file://${file}:8:1`, file)).toEqual({ line: 8, column: 1 });
    expect(locationInStack('    at native', file)).toBeUndefined();
    expect(stripAnsi('\u001b[31mred\u001b[39m')).toBe('red');
  });
});
