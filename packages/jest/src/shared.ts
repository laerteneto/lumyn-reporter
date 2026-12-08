import type { LumynRuntimeEvent } from '@lumyn/core';

/**
 * Jest runs tests in worker processes, while reporters run in the main process. The runtime API writes its events
 * as JSON lines to files in this folder (one file per worker); the reporter reads them after each test file.
 */
export const RUNTIME_DIR_ENV = 'LUMYN_JEST_RUNTIME_DIR';

/** One line of a runtime file. `start` marks the beginning of a test attempt (written by a `beforeEach`). */
export type RuntimeLine =
  | { testPath: string; testName: string; kind: 'start' }
  | { testPath: string; testName: string; kind: 'event'; event: LumynRuntimeEvent };
