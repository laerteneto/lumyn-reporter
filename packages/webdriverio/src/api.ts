/**
 * Optional API to enrich the Lumyn report from your tests:
 *
 *   import { lumyn } from '@lumyn/webdriverio/api';
 *
 *   it('calculates the total', async () => {
 *     lumyn.meta({ severity: 'critical', feature: 'Cart', parameters: { items: 2 } });
 *     await lumyn.step('add items', async () => { … });
 *     lumyn.attach('cart', cart); // objects are saved as JSON
 *     lumyn.attachFile('invoice', './downloads/invoice.pdf'); // any file
 *   });
 */
import { resolve } from 'node:path';
import { createRuntimeApi, type LumynRuntimeApi } from '@lumyn/core';
import { RUNTIME_EVENT } from './shared';

export type { LumynMetaInput, LumynRuntimeApi } from '@lumyn/core';

export interface LumynWebdriverioApi extends LumynRuntimeApi {
  /**
   * Attaches a file to the current test: a PDF, a download, a HAR, a video another tool recorded. The file is
   * copied into the report when the test ends, so it has to be there by then. A relative path starts at the folder
   * the run was started from.
   */
  attachFile(name: string, path: string, contentType?: string): void;
}

// Without the Lumyn service nobody listens, and the calls do nothing.
const send = (message: unknown) => {
  (process as NodeJS.EventEmitter).emit(RUNTIME_EVENT, message);
};

export const lumyn: LumynWebdriverioApi = {
  ...createRuntimeApi(send),
  attachFile(name, path, contentType) {
    send({ type: 'file', name, path: resolve(path), contentType });
  },
};
