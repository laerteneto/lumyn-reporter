/**
 * Optional API to enrich the Lumyn report from your tests:
 *
 *   import { lumyn } from 'jest-lumyn-reporter/api';
 *
 *   test('calculates the total', async () => {
 *     lumyn.meta({ severity: 'critical', feature: 'Cart', parameters: { items: 2 } });
 *     await lumyn.step('add items', async () => { … });
 *     lumyn.attach('cart', cart); // objects are saved as JSON
 *   });
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRuntimeApi, type LumynRuntimeApi, type LumynRuntimeEvent } from '@lumyn/core';
import { RUNTIME_DIR_ENV, type RuntimeLine } from './shared';

export type { LumynMetaInput, LumynRuntimeApi } from '@lumyn/core';

interface JestGlobals {
  expect?: { getState(): { currentTestName?: string; testPath?: string } };
  beforeEach?: (fn: () => void) => void;
}

const globals = globalThis as unknown as JestGlobals;

function write(line: { kind: 'start' } | { kind: 'event'; event: LumynRuntimeEvent }): void {
  const dir = process.env[RUNTIME_DIR_ENV];
  const state = globals.expect?.getState();
  // Without the reporter (or outside a test) there is nowhere to send the data: do nothing.
  if (!dir || !state?.testPath || !state.currentTestName) return;
  mkdirSync(dir, { recursive: true });
  const full = { ...line, testPath: state.testPath, testName: state.currentTestName } as RuntimeLine;
  appendFileSync(join(dir, `${process.pid}.jsonl`), `${JSON.stringify(full)}\n`);
}

// Marks the start of every attempt (retries included), so steps can be split per attempt.
// Importing the API in a test file registers this hook for that file.
globals.beforeEach?.(() => write({ kind: 'start' }));

export const lumyn: LumynRuntimeApi = createRuntimeApi((event) => write({ kind: 'event', event }));
