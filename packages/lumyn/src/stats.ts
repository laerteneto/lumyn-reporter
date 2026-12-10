import type { LumynStats, LumynTest } from '@lumyn/schema';
import { inQuarantine } from '@lumyn/schema';

export function computeStats(tests: LumynTest[], wallClockMs = 0): LumynStats {
  const stats: LumynStats = {
    total: tests.length,
    passed: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
    flaky: 0,
    durationMs: 0,
    wallClockMs,
    passRate: 0,
  };
  for (const test of tests) {
    stats[test.status] += 1;
    if (test.flaky) stats.flaky += 1;
    stats.durationMs += test.durationMs;
    if (test.status === 'failed' && inQuarantine(test)) stats.quarantined = (stats.quarantined ?? 0) + 1;
  }
  const executed = stats.passed + stats.failed;
  stats.passRate = executed === 0 ? 0 : Math.round((stats.passed / executed) * 1000) / 10;
  return stats;
}
