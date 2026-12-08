import { describe, expect, it } from 'vitest';
import type { LumynHistoryResult } from '@lumyn/schema';
import { errorTrend, httpUrl } from '../src/utils';

const passed: LumynHistoryResult = { s: 'passed', d: 100 };
const failed = (k?: string): LumynHistoryResult => ({ s: 'failed', d: 100, ...(k ? { k, e: 'boom' } : {}) });

describe('errorTrend', () => {
  it('tells a new error from the same error and from a different one', () => {
    const results = [passed, failed('a'), failed('a'), failed('b')];
    expect(errorTrend(results, 1)).toBe('new');
    expect(errorTrend(results, 2)).toBe('same');
    expect(errorTrend(results, 3)).toBe('different');
  });

  it('compares with the last run that had the test, skipping runs without it or where it was skipped', () => {
    const skipped: LumynHistoryResult = { s: 'skipped', d: 0 };
    expect(errorTrend([failed('a'), null, skipped, failed('a')], 3)).toBe('same');
    expect(errorTrend([passed, null, failed('a')], 2)).toBe('new');
  });

  it('says nothing when it cannot know', () => {
    expect(errorTrend([failed('a')], 0)).toBeUndefined(); // no earlier run
    expect(errorTrend([failed(), failed('a')], 1)).toBeUndefined(); // older history without error keys
    expect(errorTrend([passed, passed], 1)).toBeUndefined(); // not a failure
  });
});

describe('httpUrl', () => {
  it('only lets http and https links through', () => {
    expect(httpUrl('https://ci.example.com/build/1')).toBe('https://ci.example.com/build/1');
    expect(httpUrl('HTTP://ci.example.com')).toBe('HTTP://ci.example.com');
    expect(httpUrl('javascript:alert(1)')).toBeUndefined();
    expect(httpUrl('file:///etc/passwd')).toBeUndefined();
    expect(httpUrl(undefined)).toBeUndefined();
  });
});
