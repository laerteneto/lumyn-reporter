import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import LumynVitestReporter from '../src/index';

const step = (id: string, message: string, startedAt: number) => ({
  type: 'step:start',
  step: { id, name: 'step', message, state: 'pending', kind: 'parent', startedAt },
});

describe('vitest-lumyn-reporter', () => {
  it('writes attempts, errors with code frames, console, steps and metadata', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-vitest-'));
    const source = [
      'import { test } from "vitest";',
      '',
      'test("total", () => {',
      '  expect(total).toBe(25.4);',
      '});',
    ];
    // The module file must exist: the code frame is read from it.
    writeFileSync(join(root, 'cart-src.ts'), source.join('\n'));

    const reporter = new LumynVitestReporter({ generateReport: false, environment: { App: '1.0' } });
    reporter.onInit({ config: { root }, version: '5.1.2' } as any);
    reporter.onTestRunStart();

    const moduleFile = join(root, 'cart-src.ts');
    const suite = { type: 'suite', name: 'Cart @checkout', parent: { type: 'module' } };
    const total = {
      name: 'total',
      parent: suite,
      tags: ['@smoke'],
      options: { mode: 'run' },
      location: { line: 3, column: 1 },
      result: () => ({ state: 'passed' }),
      diagnostic: () => ({ flaky: true, duration: 30 }),
      annotations: () => [
        { type: 'severity', message: 'critical' },
        {
          type: 'screenshot',
          message: 'chart',
          attachment: { contentType: 'text/plain', body: 'aGk=', bodyEncoding: 'base64' },
        },
      ],
      meta: () => ({
        lumyn: {
          events: [
            { ...step('s1', 'first try', 1_000), retry: 0 },
            { type: 'step:end', id: 's1', state: 'failed', durationMs: 5, retry: 0 },
            { ...step('s2', 'second try', 2_000), retry: 1 },
            { type: 'step:end', id: 's2', state: 'passed', durationMs: 5, retry: 1 },
            { type: 'meta', meta: { feature: 'Cart' }, retry: 1 },
          ],
        },
      }),
      attempts: () => [
        {
          retryIndex: 0,
          state: 'failed',
          startTime: 1_000,
          duration: 10,
          errors: [
            {
              name: 'AssertionError',
              message: 'expected \u001b[31m5.5\u001b[39m to be 25.4',
              diff: '- 25.4\n+ 5.5',
              stacks: [{ file: moduleFile, line: 4, column: 17 }],
            },
          ],
        },
        { retryIndex: 1, state: 'passed', startTime: 2_000, duration: 20 },
      ],
      logs: () => [
        { type: 'stdout', content: 'first\n', time: 1_005 },
        { type: 'stderr', content: 'second\n', time: 2_005 },
      ],
    };
    const todo = {
      ...total,
      name: 'later',
      tags: [],
      location: undefined,
      options: { mode: 'todo' },
      result: () => ({ state: 'skipped' }),
      diagnostic: () => undefined,
      annotations: () => [],
      meta: () => ({}),
      attempts: () => [],
      logs: () => [],
    };
    const testModule = {
      moduleId: moduleFile,
      project: { name: '' },
      children: { allTests: () => [total, todo][Symbol.iterator]() },
      diagnostic: () => ({ duration: 50 }),
      errors: () => [],
    };
    reporter.onTestRunEnd([testModule] as any, [], 'passed');

    const resultsDir = join(root, 'lumyn-results');
    const files = readdirSync(resultsDir);
    const spec = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('spec-'))!,
        ),
        'utf8',
      ),
    ) as LumynSpecResult;
    const run = JSON.parse(
      readFileSync(
        join(
          resultsDir,
          files.find((f) => f.startsWith('run-'))!,
        ),
        'utf8',
      ),
    ) as LumynRunInfo;

    expect(spec.relativePath).toBe('cart-src.ts');
    const [first, second] = spec.tests;
    expect(first).toMatchObject({
      title: 'total',
      titlePath: ['Cart @checkout', 'total'],
      status: 'passed',
      flaky: true,
      tags: ['smoke', 'checkout'],
      severity: 'critical',
      feature: 'Cart',
      location: { file: 'cart-src.ts', line: 3 },
    });
    const [a0, a1] = first.attempts;
    expect(a0.error!.message).toBe('expected 5.5 to be 25.4\n\n- 25.4\n+ 5.5');
    expect(a0.error!.codeFrame).toMatchObject({ file: 'cart-src.ts', line: 4, column: 17 });
    expect(a0.steps.map((s) => [s.message, s.state])).toEqual([['first try', 'failed']]);
    expect(a1.steps.map((s) => [s.message, s.state])).toEqual([['second try', 'passed']]);
    expect(a0.console?.map((c) => c.message)).toEqual(['first']);
    expect(a1.console).toEqual([expect.objectContaining({ level: 'error', message: 'second' })]);
    expect(a1.attachments?.[0]).toMatchObject({ name: 'chart', contentType: 'text/plain' });
    expect(readFileSync(join(resultsDir, a1.attachments![0].path), 'utf8')).toBe('hi');
    expect(second).toMatchObject({ status: 'pending', attempts: [] });
    expect(run.environment).toMatchObject({ framework: { name: 'vitest', version: '5.1.2' }, custom: { App: '1.0' } });
  });
});
