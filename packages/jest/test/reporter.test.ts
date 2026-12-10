import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LumynRunInfo, LumynSpecResult } from '@lumyn/core';
import LumynJestReporter, { parseJestFailure } from '../src/index';
import { RUNTIME_DIR_ENV } from '../src/shared';

const failure = (file: string) =>
  `Error: \u001b[2mexpect(\u001b[22mreceived).toBe(expected)\n\nExpected: \u001b[32m25.4\u001b[39m\nReceived: \u001b[31m5.5\u001b[39m\n    at Object.toBe (${file}:4:17)\n    at node:internal/process/task_queues:95:5`;

describe('@lumyn/jest', () => {
  it('parses Jest failure messages', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-jest-parse-'));
    const file = join(root, 'cart.test.ts');
    writeFileSync(file, ['a', 'b', 'c', '  expect(total).toBe(25.4);'].join('\n'));
    const error = parseJestFailure(failure(file), file, root);
    expect(error.name).toBe('Error');
    expect(error.message).toBe('expect(received).toBe(expected)\n\nExpected: 25.4\nReceived: 5.5');
    expect(error.codeFrame).toMatchObject({ file: 'cart.test.ts', line: 4, column: 17 });
    expect(parseJestFailure('TypeError: x is undefined', file, root)).toMatchObject({
      name: 'TypeError',
      message: 'x is undefined',
    });
  });

  it('gives the workers a folder with a random name, made for this run', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-jest-'));
    const folders = [1, 2].map(() => {
      new LumynJestReporter({ rootDir: root } as any, { generateReport: false });
      return process.env[RUNTIME_DIR_ENV]!;
    });
    for (const folder of folders) {
      expect(basename(folder)).toMatch(/^lumyn-jest-\w{6}$/);
      // Made by the reporter itself, so nobody else can have prepared it.
      expect(statSync(folder).isDirectory()).toBe(true);
      rmSync(folder, { recursive: true });
    }
    expect(folders[0]).not.toBe(folders[1]);
  });

  it('writes attempts, steps per attempt, metadata and flaky status', () => {
    const root = mkdtempSync(join(tmpdir(), 'lumyn-jest-'));
    const file = join(root, 'tests/cart.test.ts');
    mkdirSync(join(root, 'tests'));
    writeFileSync(file, ['a', 'b', 'c', '  expect(total).toBe(25.4);'].join('\n'));

    const reporter = new LumynJestReporter({ rootDir: root } as any, { generateReport: false });
    reporter.onRunStart();

    // What the runtime API writes from the worker: a start marker per attempt, then the events.
    const runtimeDir = process.env[RUNTIME_DIR_ENV]!;
    const line = (testName: string, data: object) =>
      appendFileSync(join(runtimeDir, '123.jsonl'), `${JSON.stringify({ testPath: file, testName, ...data })}\n`);
    const name = 'Cart @checkout total';
    line(name, { kind: 'start' });
    line(name, {
      kind: 'event',
      event: {
        type: 'step:start',
        step: { id: 'a', name: 'step', message: 'try 1', state: 'pending', kind: 'parent', startedAt: 1 },
      },
    });
    line(name, { kind: 'event', event: { type: 'step:end', id: 'a', state: 'failed', durationMs: 1 } });
    line(name, { kind: 'start' });
    line(name, {
      kind: 'event',
      event: {
        type: 'step:start',
        step: { id: 'b', name: 'step', message: 'try 2', state: 'pending', kind: 'parent', startedAt: 2 },
      },
    });
    line(name, { kind: 'event', event: { type: 'step:end', id: 'b', state: 'passed', durationMs: 1 } });
    line(name, { kind: 'event', event: { type: 'meta', meta: { severity: 'critical', feature: 'Cart' } } });
    line(name, {
      kind: 'event',
      event: { type: 'attachment', name: 'cart', contentType: 'application/json', content: '{}' },
    });

    reporter.onTestFileResult(
      { context: { config: {} } } as any,
      {
        testFilePath: file,
        perfStats: { start: 1_000, end: 1_200, runtime: 200 },
        testResults: [
          {
            ancestorTitles: ['Cart @checkout'],
            title: 'total',
            fullName: name,
            status: 'passed',
            duration: 20,
            startAt: 1_050,
            invocations: 2,
            retryReasons: [failure(file)],
            failureMessages: [],
            failureDetails: [],
            location: { line: 3, column: 3 },
            numPassingAsserts: 1,
          },
          {
            ancestorTitles: ['Cart @checkout'],
            title: 'later',
            fullName: 'Cart @checkout later',
            status: 'todo',
            failureMessages: [],
            failureDetails: [],
            numPassingAsserts: 0,
          },
        ],
      } as any,
    );
    reporter.onRunComplete(undefined, { startTime: 900 } as any);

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

    const [total, later] = spec.tests;
    expect(total).toMatchObject({
      status: 'passed',
      flaky: true,
      tags: ['checkout'],
      severity: 'critical',
      feature: 'Cart',
      location: { file: 'tests/cart.test.ts', line: 3 },
    });
    expect(total.attempts.map((a) => [a.status, a.steps.map((s) => s.message)])).toEqual([
      ['failed', ['try 1']],
      ['passed', ['try 2']],
    ]);
    expect(total.attempts[0].error).toMatchObject({ name: 'Error', codeFrame: { line: 4 } });
    expect(total.attempts[1].attachments?.[0]).toMatchObject({ name: 'cart' });
    expect(later).toMatchObject({ status: 'pending', attempts: [] });
    expect(run.environment.framework.name).toBe('jest');
  });
});
