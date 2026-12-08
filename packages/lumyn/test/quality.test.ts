import { describe, expect, it } from 'vitest';
import { buildReport, describeQuality, evaluateQuality, failsGate, healthScore } from '../src/index.js';
import { spec, test } from './fixtures.js';

const passed = (title: string, severity?: 'blocker' | 'critical' | 'minor' | 'trivial') =>
  test(title, severity ? { severity } : {});
const failed = (title: string, severity?: 'blocker' | 'critical' | 'minor' | 'trivial') =>
  test(title, { status: 'failed', ...(severity ? { severity } : {}) });
const flaky = (title: string) => test(title, { flaky: true });
const report = (tests: ReturnType<typeof test>[], specOverrides = {}) =>
  buildReport({ runs: [], specs: [spec('cart.cy.js', tests, specOverrides)] });

describe('healthScore', () => {
  it('is the pass rate when no severity is set, with a flaky test counting half', () => {
    const tests = [...Array.from({ length: 94 }, (_, i) => passed(`p${i}`)), failed('f1'), failed('f2')];
    tests.push(...Array.from({ length: 4 }, (_, i) => flaky(`flaky${i}`)));
    expect(healthScore(tests)).toBe(96); // (94 + 4 × 0.5) / 100
  });

  it('gives each severity twice the weight of the one below it, as in the README example', () => {
    const tests = [
      ...Array.from({ length: 94 }, (_, i) => passed(`p${i}`)),
      ...Array.from({ length: 4 }, (_, i) => flaky(`flaky${i}`)),
      failed('f1'),
      failed('blocked', 'blocker'),
    ];
    expect(healthScore(tests)).toBe(93); // (94 + 2) / (99 + 4) = 93.2
    expect(healthScore([passed('a', 'trivial'), failed('b', 'minor')])).toBe(33); // 0.25 / 0.75
  });

  it('rounds down, ignores skipped tests and has no score when nothing ran', () => {
    const many = [...Array.from({ length: 999 }, (_, i) => passed(`p${i}`)), failed('f')];
    expect(healthScore(many)).toBe(99);
    expect(healthScore([passed('a'), test('s', { status: 'skipped' })])).toBe(100);
    expect(healthScore([test('s', { status: 'pending' })])).toBeUndefined();
  });
});

describe('evaluateQuality', () => {
  it('is green when everything passed', () => {
    expect(report([passed('a'), passed('b')]).quality).toMatchObject({ score: 100, status: 'green', reasons: [] });
  });

  it('is yellow when a test without a blocking severity failed', () => {
    const tests = [...Array.from({ length: 99 }, (_, i) => passed(`p${i}`)), failed('f')];
    const quality = report(tests).quality!;
    expect(quality.status).toBe('yellow');
    expect(quality.reasons).toEqual([{ rule: 'failures', status: 'yellow', count: 1 }]);
  });

  it('is red when a blocker or critical test failed, or the score is too low', () => {
    const blocked = report([passed('a'), failed('pay', 'critical')]).quality!;
    expect(blocked.status).toBe('red');
    expect(blocked.reasons[0]).toMatchObject({ rule: 'blocking-failures', status: 'red' });
    expect(blocked.reasons).toContainEqual({ rule: 'score', status: 'red', score: 33, min: 80 });

    const low = report([passed('a'), failed('b'), failed('c')]).quality!;
    expect(low.reasons.map((r) => r.rule)).toEqual(['score', 'failures']);
  });

  it('is red when a spec file could not run, and yellow when no test ran', () => {
    expect(report([], { error: 'SyntaxError' }).quality!.reasons).toEqual([
      { rule: 'spec-errors', status: 'red', specs: [expect.any(String)] },
    ]);
    expect(report([]).quality).toMatchObject({ status: 'yellow', reasons: [{ rule: 'no-tests' }] });
  });

  it('follows the configured rules and can be turned off', () => {
    const run = report([
      passed('a'),
      failed('pay', 'critical'),
      ...Array.from({ length: 30 }, (_, i) => passed(`p${i}`)),
    ]);
    expect(evaluateQuality(run, { blockingSeverities: ['blocker'], yellowScore: 50 }).status).toBe('yellow');
    expect(evaluateQuality(run, { greenScore: 90, yellowScore: 90, blockingSeverities: [] }).status).toBe('yellow');
    expect(evaluateQuality(run, false)).toEqual({ score: 93, reasons: [] }); // 31 / (31 + 2);
  });
});

describe('lumyn gate', () => {
  it('fails on red, and on yellow only when asked', () => {
    const red = report([failed('pay', 'blocker')]).quality;
    const yellow = report([...Array.from({ length: 99 }, (_, i) => passed(`p${i}`)), failed('f')]).quality;
    expect(failsGate(red)).toBe(true);
    expect(failsGate(yellow)).toBe(false);
    expect(failsGate(yellow, 'yellow')).toBe(true);
    expect(failsGate({ score: 10, reasons: [] })).toBe(false); // traffic light off
  });

  it('explains the result in plain words', () => {
    const quality = report([passed('a'), failed('pay', 'blocker'), failed('b')]).quality!;
    expect(describeQuality(quality)).toEqual([
      'RED: not ready for release · health score 16',
      '  ✗ 1 test with a blocking severity (blocker, critical) failed',
      '  ✗ health score 16 is below 80',
      '  ! 1 other test failed',
    ]);
  });
});
