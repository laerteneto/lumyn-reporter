import { describe, expect, it } from 'vitest';
import { groupFailures, normalizeErrorMessage, type LumynError, type LumynReport } from '../src/index.js';
import { attempt, spec, test as makeTest } from './fixtures.js';

const playwright = (locator: string) =>
  `expect(locator).toHaveText(expected) failed\n\nLocator:  locator('${locator}')\nExpected: "25.40"\nReceived: "5.50"\nTimeout: 2000ms\n\nCall log:\n  - waiting for locator('${locator}')`;

function failing(title: string, error: LumynError, category = 'assertion' as const) {
  return makeTest(title, {
    status: 'failed',
    attempts: [attempt({ status: 'failed', error, category })],
  });
}

const frame = (line: number) => ({ frame: '', file: 'tests/cart.spec.ts', line, column: 5 });

describe('normalizeErrorMessage', () => {
  it('keeps the meaningful lines, drops the call log and diffs, normalizes numbers and ids', () => {
    expect(normalizeErrorMessage(playwright('#total'))).toBe(
      `expect(locator).toHaveText(expected) failed | Locator:  locator('#total') | Expected: "N" | Received: "N"`,
    );
    expect(normalizeErrorMessage('expected 5.5 to be 25.4\n\n- Expected\n+ Received\n\n- 25.4\n+ 5.5')).toBe(
      'expected N to be N',
    );
    expect(normalizeErrorMessage('user 3f2a1b4c-1234-4abc-8def-0123456789ab not found')).toBe('user <id> not found');
  });
});

describe('groupFailures', () => {
  it('groups the same failure across browsers and keeps different causes apart', () => {
    const total = { name: 'Error', message: playwright('#total'), codeFrame: frame(40) };
    const checkout = { name: 'Error', message: playwright('#checkout'), codeFrame: frame(66) };
    const specs = ['chromium', 'firefox', 'webkit'].map((project) => ({
      ...spec(`cart.spec.ts`, [failing(`total ${project}`, total), failing(`checkout ${project}`, checkout)], {
        project,
      }),
      stats: {} as LumynReport['stats'],
    }));
    const groups = groupFailures(specs);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => [g.tests.length, g.location])).toEqual([
      [3, 'tests/cart.spec.ts:40'],
      [3, 'tests/cart.spec.ts:66'],
    ]);
    expect(groups[0].message).toBe("expect(locator).toHaveText(expected) failed · Locator:  locator('#total')");
  });

  it('groups different tests that fail on the same line (a shared helper) with different values', () => {
    const helper = (n: number) => ({ name: 'AssertionError', message: `expected ${n} to be 0`, codeFrame: frame(7) });
    const specs = [
      {
        ...spec('a.spec.ts', [failing('one', helper(1)), failing('two', helper(2))]),
        stats: {} as LumynReport['stats'],
      },
    ];
    expect(groupFailures(specs)).toHaveLength(1);
  });

  it('does not group the same message on different lines, nor single failures', () => {
    const at = (line: number) => ({ name: 'Error', message: 'expected 1 to be 2', codeFrame: frame(line) });
    const specs = [
      { ...spec('a.spec.ts', [failing('one', at(10)), failing('two', at(20))]), stats: {} as LumynReport['stats'] },
    ];
    expect(groupFailures(specs)).toEqual([]);
  });
});
