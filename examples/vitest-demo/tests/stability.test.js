// Plain JavaScript on purpose: Lumyn works with JavaScript and TypeScript projects.
import { describe, expect, test } from 'vitest';

let attempts = 0;

describe('Stability', () => {
  test('loads prices eventually (flaky on purpose)', () => {
    attempts += 1;
    // Fails on the first attempt, passes on the retry — simulates a race condition.
    console.warn(`attempt ${attempts}`);
    expect(attempts).toBeGreaterThan(1);
  });

  test.skip('syncs with the warehouse (not implemented yet)', () => {});
});
