import type {
  LumynGateOptions,
  LumynGateReason,
  LumynQuality,
  LumynReport,
  LumynSeverity,
  LumynTest,
} from '@lumyn/schema';
import { inQuarantine } from '@lumyn/schema';

/** How much a test counts in the health score: each severity counts twice as much as the one below it. */
export const SEVERITY_WEIGHTS: Record<LumynSeverity, number> = {
  trivial: 0.25,
  minor: 0.5,
  normal: 1,
  critical: 2,
  blocker: 4,
};

export const DEFAULT_GATES: Required<LumynGateOptions> = {
  greenScore: 95,
  yellowScore: 80,
  blockingSeverities: ['blocker', 'critical'],
};

/**
 * Health score, 0 to 100: the pass rate where each test counts by its severity (see {@link SEVERITY_WEIGHTS}) and a
 * flaky test counts half, since it passed but cannot be trusted. Skipped tests and tests in quarantine do not count.
 * Rounded down, so a run with a failure never shows 100. `undefined` when no test ran.
 */
export function healthScore(tests: LumynTest[]): number | undefined {
  let total = 0;
  let earned = 0;
  for (const test of tests) {
    if (test.status !== 'passed' && test.status !== 'failed') continue;
    if (inQuarantine(test)) continue;
    const weight = SEVERITY_WEIGHTS[test.severity ?? 'normal'] ?? 1;
    total += weight;
    if (test.status === 'passed') earned += test.flaky ? weight / 2 : weight;
  }
  if (total === 0) return undefined;
  // The small epsilon keeps floating point noise (95 coming out as 94.999…) from rounding down a whole point.
  return Math.floor((earned / total) * 100 + 1e-9);
}

/**
 * Health score and traffic light of a report. Red: a test with a blocking severity failed, a spec file could not
 * run, or the score is below `yellowScore`. Yellow: another test failed, the score is below `greenScore`, or no test
 * ran. Green otherwise. A failed test in quarantine breaks no rule. `gates: false` keeps the score and leaves out the
 * traffic light.
 */
export function evaluateQuality(report: LumynReport, options?: LumynGateOptions | false): LumynQuality {
  const tests = report.specs.flatMap((spec) => spec.tests);
  const score = healthScore(tests);
  if (options === false) return { score, reasons: [] };

  const gates: Required<LumynGateOptions> = {
    greenScore: options?.greenScore ?? DEFAULT_GATES.greenScore,
    yellowScore: options?.yellowScore ?? DEFAULT_GATES.yellowScore,
    blockingSeverities: options?.blockingSeverities ?? DEFAULT_GATES.blockingSeverities,
  };
  const reasons: LumynGateReason[] = [];
  const failed = tests.filter((test) => test.status === 'failed' && !inQuarantine(test));
  const blocking = failed.filter((test) => gates.blockingSeverities.includes(test.severity ?? 'normal'));
  if (blocking.length > 0) reasons.push({ rule: 'blocking-failures', status: 'red', tests: blocking.map((t) => t.id) });
  const specErrors = report.specs.filter((spec) => spec.error);
  if (specErrors.length > 0) reasons.push({ rule: 'spec-errors', status: 'red', specs: specErrors.map((s) => s.id) });
  if (score === undefined) {
    if (specErrors.length === 0) reasons.push({ rule: 'no-tests', status: 'yellow' });
  } else if (score < gates.yellowScore) {
    reasons.push({ rule: 'score', status: 'red', score, min: gates.yellowScore });
  } else if (score < gates.greenScore) {
    reasons.push({ rule: 'score', status: 'yellow', score, min: gates.greenScore });
  }
  if (failed.length > blocking.length) {
    reasons.push({ rule: 'failures', status: 'yellow', count: failed.length - blocking.length });
  }

  reasons.sort((a, b) => (a.status === b.status ? 0 : a.status === 'red' ? -1 : 1));
  const status = reasons[0]?.status ?? 'green';
  return { score, status, reasons, gates };
}

const STATUS_LABEL: Record<string, string> = {
  green: 'ready for release',
  yellow: 'release with care',
  red: 'not ready for release',
};

/** What the traffic light means, in plain English ("not ready for release"). */
export function statusLabel(status: LumynQuality['status']): string {
  return STATUS_LABEL[status ?? ''] ?? 'traffic light turned off';
}

/** One rule that kept the run from green, in plain English ("2 other tests failed"). */
export function reasonText(reason: LumynGateReason, quality: LumynQuality): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  switch (reason.rule) {
    case 'blocking-failures':
      return `${plural(reason.tests.length, 'test')} with a blocking severity (${quality.gates?.blockingSeverities.join(', ')}) failed`;
    case 'spec-errors':
      return `${plural(reason.specs.length, 'spec file')} could not run`;
    case 'score':
      return `health score ${reason.score} is below ${reason.min}`;
    case 'failures':
      return `${plural(reason.count, 'other test')} failed`;
    default:
      return 'no test ran';
  }
}

/** One line per rule that kept the run from green, in plain English (CLI output). */
export function describeQuality(quality: LumynQuality): string[] {
  const lines = [
    `${(quality.status ?? 'off').toUpperCase()}: ${statusLabel(quality.status)}` +
      (quality.score === undefined ? '' : ` · health score ${quality.score}`),
  ];
  for (const reason of quality.reasons) {
    lines.push(`  ${reason.status === 'red' ? '✗' : '!'} ${reasonText(reason, quality)}`);
  }
  return lines;
}

/** Status at which `lumyn gate` fails the build. */
export function failsGate(quality: LumynQuality | undefined, failOn: 'red' | 'yellow' = 'red'): boolean {
  if (!quality?.status) return false;
  return quality.status === 'red' || (failOn === 'yellow' && quality.status === 'yellow');
}
