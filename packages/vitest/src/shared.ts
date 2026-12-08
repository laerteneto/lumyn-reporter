import type { LumynRuntimeEvent } from '@lumyn/core';

/** Key in Vitest's `task.meta` where the runtime API stores its events (serialized to the reporter). */
export const META_KEY = 'lumyn';

/** Events recorded by `lumyn.meta/step/attach`, with the retry they belong to. */
export interface LumynTaskMeta {
  events: Array<LumynRuntimeEvent & { retry: number }>;
}
