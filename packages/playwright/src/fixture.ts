/**
 * Optional fixture that records the browser console (errors and warnings) and uncaught page errors,
 * so they show up in the Lumyn report. Use it instead of `@playwright/test`:
 *
 *   import { test, expect } from 'playwright-lumyn-reporter/fixture';
 *
 * Already extending `test`? Merge the fixtures: `base.extend(lumynFixtures)`.
 */
import {
  test as base,
  type BrowserContext,
  type Fixtures,
  type PlaywrightTestArgs,
  type TestInfo,
} from '@playwright/test';
import type { LumynConsoleEntry } from '@lumyn/core';

/** Must match `CONSOLE_ATTACHMENT` in the reporter. */
const CONSOLE_ATTACHMENT = 'lumyn-console';
const MAX_ENTRIES = 300;
const MAX_TEXT = 2000;

const truncate = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);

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
  /** Automatic: records the console of every page in the test's browser context. */
  lumynConsole: void;
}

export const lumynFixtures: Fixtures<LumynFixtures, object, PlaywrightTestArgs> = {
  lumynConsole: [
    async ({ context }: { context: BrowserContext }, use: () => Promise<void>, testInfo: TestInfo) => {
      const entries: LumynConsoleEntry[] = [];
      record(context, entries);
      await use();
      await testInfo.attach(CONSOLE_ATTACHMENT, {
        body: JSON.stringify(entries),
        contentType: 'application/vnd.lumyn.console+json',
      });
    },
    { auto: true },
  ],
};

export const test = base.extend<LumynFixtures>(lumynFixtures);
export { expect } from '@playwright/test';
