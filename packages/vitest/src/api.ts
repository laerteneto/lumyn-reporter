/**
 * Optional API to enrich the Lumyn report from your tests:
 *
 *   import { lumyn } from 'vitest-lumyn-reporter/api';
 *
 *   test('calculates the total', async () => {
 *     lumyn.meta({ severity: 'critical', feature: 'Cart', parameters: { items: 2 } });
 *     await lumyn.step('add items', async () => { … });
 *     lumyn.attach('cart', cart); // objects are saved as JSON
 *   });
 */
import { TestRunner } from 'vitest';
import { createRuntimeApi, type LumynRuntimeApi } from '@lumyn/core';
import { META_KEY, type LumynTaskMeta } from './shared';

export type { LumynMetaInput, LumynRuntimeApi } from '@lumyn/core';

interface CurrentTask {
  meta: Record<string, unknown>;
  result?: { retryCount?: number };
}

export const lumyn: LumynRuntimeApi = createRuntimeApi((event) => {
  const task = TestRunner.getCurrentTest() as unknown as CurrentTask | undefined;
  // Outside a test (e.g. in beforeAll), there is no test to attach the event to.
  if (!task) return;
  const store = (task.meta[META_KEY] ??= { events: [] }) as LumynTaskMeta;
  store.events.push({ ...event, retry: task.result?.retryCount ?? 0 });
});
