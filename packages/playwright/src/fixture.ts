/**
 * Optional fixture that records the browser console (errors and warnings), uncaught page errors and the requests
 * of the application, so they show up in the Lumyn report. Use it instead of `@playwright/test`:
 *
 *   import { test, expect } from '@lumyn/playwright/fixture';
 *
 * Already extending `test`? Merge the fixtures: `base.extend(lumynFixtures)`.
 */
import {
  test as base,
  type BrowserContext,
  type Fixtures,
  type PlaywrightTestArgs,
  type Request,
  type TestInfo,
} from '@playwright/test';
import type { LumynConsoleEntry, LumynRequest } from '@lumyn/core';

/** Must match `CONSOLE_ATTACHMENT` in the reporter. */
const CONSOLE_ATTACHMENT = 'lumyn-console';
/** Must match `NETWORK_ATTACHMENT` in the reporter. */
const NETWORK_ATTACHMENT = 'lumyn-network';
const MAX_ENTRIES = 300;
const MAX_REQUESTS = 300;
const MAX_TEXT = 2000;
const MAX_URL = 500;

const truncate = (text: string, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Calls of the application to an API. Pages, scripts, styles and images are kept only when they fail. */
const API_TYPES = new Set(['fetch', 'xhr']);
/** A page that navigates or closes cancels what it was still loading: that is not a failure worth showing. */
const CANCELLED = /ERR_ABORTED|NS_BINDING_ABORTED|cancell?ed/i;

/**
 * Records the requests of every page in the context: method, URL, status and times. No headers and no bodies, so
 * tokens and personal data in them never reach the report.
 */
function recordRequests(context: BrowserContext, requests: LumynRequest[]) {
  const seen = new WeakMap<Request, { at: number; entry?: LumynRequest }>();
  const add = (request: Request, at: number): LumynRequest | undefined => {
    if (requests.length >= MAX_REQUESTS) return undefined;
    const entry: LumynRequest = {
      method: request.method(),
      url: truncate(request.url(), MAX_URL),
      type: request.resourceType(),
      startedAt: at,
    };
    requests.push(entry);
    return entry;
  };
  /** The entry of a request: API calls always have one, the others get one when they fail. */
  const entryOf = (request: Request, failed: boolean, now: number) => {
    const known = seen.get(request);
    if (known?.entry || !failed) return known?.entry;
    const entry = add(request, known?.at ?? now);
    if (known) known.entry = entry;
    return entry;
  };

  context.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    const at = Date.now();
    seen.set(request, { at, entry: API_TYPES.has(request.resourceType()) ? add(request, at) : undefined });
  });
  context.on('response', (response) => {
    const request = response.request();
    if (!seen.has(request)) return;
    const status = response.status();
    const entry = entryOf(request, status >= 400, Date.now());
    if (entry) entry.status = status;
  });
  context.on('requestfinished', (request) => {
    const entry = seen.get(request)?.entry;
    if (entry) entry.durationMs = Math.max(0, Date.now() - entry.startedAt);
  });
  context.on('requestfailed', (request) => {
    const known = seen.get(request);
    if (!known) return;
    const reason = request.failure()?.errorText ?? 'The request failed';
    const now = Date.now();
    const entry = entryOf(request, known.entry !== undefined || !CANCELLED.test(reason), now);
    if (!entry) return;
    entry.error = truncate(reason);
    entry.durationMs = Math.max(0, now - entry.startedAt);
  });
}

function record(context: BrowserContext, entries: LumynConsoleEntry[]) {
  const push = (entry: LumynConsoleEntry) => {
    if (entries.length < MAX_ENTRIES) entries.push(entry);
  };
  context.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    push({
      level: type === 'warning' ? 'warn' : 'error',
      source: 'app',
      message: truncate(message.text()),
      timestamp: Date.now(),
    });
  });
  context.on('weberror', (webError) => {
    const error = webError.error();
    push({
      level: 'error',
      source: 'exception',
      message: truncate(`${error.name}: ${error.message}`),
      stack: error.stack ? truncate(error.stack) : undefined,
      timestamp: Date.now(),
    });
  });
}

export interface LumynFixtures {
  /** Automatic: records the console and the requests of every page in the test's browser context. */
  lumynConsole: void;
}

export const lumynFixtures: Fixtures<LumynFixtures, object, PlaywrightTestArgs> = {
  lumynConsole: [
    async ({ context }: { context: BrowserContext }, use: () => Promise<void>, testInfo: TestInfo) => {
      const entries: LumynConsoleEntry[] = [];
      const requests: LumynRequest[] = [];
      record(context, entries);
      recordRequests(context, requests);
      await use();
      await testInfo.attach(CONSOLE_ATTACHMENT, {
        body: JSON.stringify(entries),
        contentType: 'application/vnd.lumyn.console+json',
      });
      await testInfo.attach(NETWORK_ATTACHMENT, {
        body: JSON.stringify(requests.sort((a, b) => a.startedAt - b.startedAt)),
        contentType: 'application/vnd.lumyn.network+json',
      });
    },
    { auto: true },
  ],
};

export const test = base.extend<LumynFixtures>(lumynFixtures);
export { expect } from '@playwright/test';
