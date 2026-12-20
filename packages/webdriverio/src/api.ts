/**
 * Optional API to enrich the Lumyn report from your tests:
 *
 *   import { lumyn } from '@lumyn/webdriverio/api';
 *
 *   it('calculates the total', async () => {
 *     lumyn.meta({ severity: 'critical', feature: 'Cart', parameters: { items: 2 } });
 *     await lumyn.step('add items', async () => { … });
 *     lumyn.attach('cart', cart); // objects are saved as JSON
 *   });
 */
import { createRuntimeApi, type LumynRuntimeApi } from '@lumyn/core';
import { RUNTIME_EVENT } from './shared';

export type { LumynMetaInput, LumynRuntimeApi } from '@lumyn/core';

// Without the Lumyn service nobody listens, and the calls do nothing.
export const lumyn: LumynRuntimeApi = createRuntimeApi((event) => {
  (process as NodeJS.EventEmitter).emit(RUNTIME_EVENT, event);
});
