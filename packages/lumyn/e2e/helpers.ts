import type { Page } from '@playwright/test';
// The built package, as published: the report must work with the code and the template people install.
import { stableId, type LumynAttempt, type LumynTest } from '../dist/index.js';

// A 1×1 PNG: enough to check that attachments load from the folder next to the report.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export const attempt = (overrides: Partial<LumynAttempt> = {}): LumynAttempt => ({
  index: 0,
  status: 'passed',
  startedAt: 1_800_000_000_000,
  durationMs: 1_200,
  steps: [],
  screenshots: [],
  ...overrides,
});

export function makeTest(spec: string, title: string, overrides: Partial<LumynTest> = {}): LumynTest {
  const titlePath = ['Shop', title];
  return {
    id: stableId(spec, ...titlePath),
    title,
    titlePath,
    fullTitle: titlePath.join(' › '),
    status: 'passed',
    flaky: false,
    durationMs: 1_200,
    tags: [],
    attempts: [attempt()],
    ...overrides,
  };
}

/** Fails the test on any script error or console error: a report that opens with errors is a broken report. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}
