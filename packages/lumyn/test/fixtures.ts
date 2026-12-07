import type { LumynAttempt, LumynSpecResult, LumynTest } from '../src/index.js';
import { SCHEMA_VERSION, stableId } from '../src/index.js';

export function attempt(overrides: Partial<LumynAttempt> = {}): LumynAttempt {
  return { index: 0, status: 'passed', startedAt: 1_000, durationMs: 100, steps: [], screenshots: [], ...overrides };
}

export function test(title: string, overrides: Partial<LumynTest> = {}): LumynTest {
  const titlePath = ['Suite', title];
  return {
    id: stableId('spec.cy.js', ...titlePath),
    title,
    titlePath,
    fullTitle: titlePath.join(' › '),
    status: 'passed',
    flaky: false,
    durationMs: 100,
    tags: [],
    attempts: [attempt()],
    ...overrides,
  };
}

export function spec(
  relativePath: string,
  tests: LumynTest[],
  overrides: Partial<LumynSpecResult> = {},
): LumynSpecResult {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: stableId(relativePath),
    runId: 'run-1',
    relativePath,
    name: relativePath.split('/').pop()!,
    startedAt: 1_000,
    durationMs: 1_000,
    tests,
    ...overrides,
  };
}
