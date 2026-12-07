import { describe, expect, it } from 'vitest';
import { computeStats, extractTags, stableId, toPosix } from '../src/index.js';
import { test as makeTest } from './fixtures.js';

describe('stableId', () => {
  it('is stable for the same input and different for different input', () => {
    expect(stableId('a.cy.js', 'Suite', 'test')).toBe(stableId('a.cy.js', 'Suite', 'test'));
    expect(stableId('a.cy.js', 'Suite', 'test')).not.toBe(stableId('b.cy.js', 'Suite', 'test'));
    expect(stableId('a', 'bc')).not.toBe(stableId('ab', 'c'));
    expect(stableId('x')).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe('extractTags', () => {
  it('finds @tags in titles without duplicates', () => {
    expect(extractTags('Login @auth', 'signs in @smoke @auth')).toEqual(['auth', 'smoke']);
    expect(extractTags('email user@example.com is valid')).toEqual([]);
  });
});

describe('toPosix', () => {
  it('converts Windows separators', () => {
    expect(toPosix('cypress\\e2e\\a.cy.js')).toBe('cypress/e2e/a.cy.js');
  });
});

describe('computeStats', () => {
  it('counts statuses, flaky tests and pass rate without skipped/pending', () => {
    const stats = computeStats([
      makeTest('a', { status: 'passed' }),
      makeTest('b', { status: 'passed', flaky: true }),
      makeTest('c', { status: 'failed' }),
      makeTest('d', { status: 'skipped', durationMs: 0 }),
      makeTest('e', { status: 'pending', durationMs: 0 }),
    ]);
    expect(stats).toMatchObject({ total: 5, passed: 2, failed: 1, skipped: 1, pending: 1, flaky: 1, durationMs: 300 });
    expect(stats.passRate).toBe(66.7);
  });

  it('returns 0% when nothing ran', () => {
    expect(computeStats([]).passRate).toBe(0);
  });
});
