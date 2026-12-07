/**
 * Cypress keeps a single listener per event in `setupNodeEvents`: registering `after:spec` twice silently drops
 * the first one. `composeOn` returns an `on` that accepts any number of listeners per event and runs them all,
 * in registration order.
 *
 *   setupNodeEvents(on, config) {
 *     on = composeOn(on)
 *     on('after:spec', myOwnHandler)          // keeps working
 *     return lumyn(on, config)
 *   }
 */
type Listener = (...args: any[]) => unknown;
type RawOn = (event: string, listener: any) => void;

/** Events whose listeners must be registered as-is (Cypress merges `task` maps; only one preprocessor makes sense). */
const PASS_THROUGH = new Set(['task', 'file:preprocessor', 'dev-server:start']);

async function runListeners(event: string, listeners: Listener[], args: unknown[]): Promise<unknown> {
  if (event === 'before:browser:launch') {
    // Each listener may return modified launch options; feed them to the next one.
    const [browser, initial] = args;
    let launchOptions = initial;
    for (const listener of listeners) {
      const result = await listener(browser, launchOptions);
      if (result !== undefined) launchOptions = result;
    }
    return launchOptions;
  }
  if (event === 'after:screenshot') {
    // Each listener may return changes to the screenshot details (e.g. a new path); merge them in order.
    const [details] = args as [Record<string, unknown>];
    let current = details;
    let changes: Record<string, unknown> | undefined;
    for (const listener of listeners) {
      const result = (await listener(current)) as Record<string, unknown> | undefined;
      if (result && typeof result === 'object') {
        changes = { ...changes, ...result };
        current = { ...current, ...result };
      }
    }
    return changes;
  }
  for (const listener of listeners) await listener(...args);
  return undefined;
}

export function composeOn<T extends RawOn>(on: T): T {
  const registry = new Map<string, Listener[]>();
  const composed = (event: string, listener: Listener) => {
    if (PASS_THROUGH.has(event)) {
      on(event, listener);
      return;
    }
    const existing = registry.get(event);
    if (existing) {
      existing.push(listener);
      return;
    }
    const listeners = [listener];
    registry.set(event, listeners);
    on(event, (...args: unknown[]) => runListeners(event, listeners, args));
  };
  return composed as T;
}
