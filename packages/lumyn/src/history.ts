import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  SCHEMA_VERSION,
  type LumynHistory,
  type LumynHistoryResult,
  type LumynHistoryRun,
  type LumynReport,
  type LumynReportHistory,
  type LumynTestHistory,
  testChange,
} from '@lumyn/schema';
import { errorKey, errorSummary } from './grouping.js';
import { stableId } from './ids.js';

export const DEFAULT_HISTORY_RUNS = 20;
/** Runs of history embedded in a report (current run included), whatever the storage keeps. */
export const REPORT_HISTORY_RUNS = 30;
export const HISTORY_DOCS_URL =
  'https://github.com/laerteneto/lumyn-reporter/blob/main/packages/lumyn/README.md#history';

/**
 * Where the history lives.
 * - `local` (default): a JSON file in the project, kept between runs (in CI, cache its folder).
 * - `git`: a branch of the project's own repository, one small file per run. CI saves runs, other runs only read.
 */
export type LumynHistoryStorage = 'local' | 'git';

export interface LumynHistoryOptions {
  /** Where history is kept. Default: `local`. Setting it explicitly also silences the CI warning. */
  storage?: LumynHistoryStorage;
  /** History file for the `local` storage. Default: `.lumyn/history.json` in the project. */
  path?: string;
  /** How many runs to keep. Default: 20 with `local`, 100 per code branch with `git`. */
  maxRuns?: number;
  /** `git` storage: branch that holds the history. Default: `lumyn-history`. */
  branch?: string;
  /** `git` storage: remote to read from and push to. Default: `origin`. */
  remote?: string;
  /** `git` storage: code branch whose history a new branch starts from. Default: the repository's default branch. */
  baseBranch?: string;
  /** `git` storage: save this run in the history branch. Default: `true` in CI, `false` elsewhere. */
  push?: boolean;
  /** `git` storage: remove the history of a code branch with no run for this many days. Default: 90. */
  removeAfterDays?: number;
}

/**
 * Longest error message kept per test and run: enough to recognize the error (assertion, expected and received
 * values), small enough for hundreds of runs.
 */
const HISTORY_ERROR_LENGTH = 200;
const HISTORY_ERROR_LINES = 4;

/** A slower run must be at least this much slower than the median of previous runs to be reported. */
const SLOWER_RATIO = 1.5;
const SLOWER_MIN_MS = 1_000;
const SLOWER_MIN_SAMPLES = 3;

export function loadHistory(path: string): LumynHistory | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const history = JSON.parse(readFileSync(path, 'utf8')) as LumynHistory;
    return Array.isArray(history.runs) ? history : undefined;
  } catch {
    return undefined;
  }
}

export function saveHistory(path: string, history: LumynHistory): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(history));
}

/** The current report as a history entry. `runIds`: the runs it was built from (merged runs share one entry). */
export function historyRunFromReport(report: LumynReport, runIds: string[]): LumynHistoryRun {
  const tests: Record<string, LumynHistoryResult> = {};
  const specs: string[] = [];
  for (const spec of report.specs) {
    const p = specs.push(spec.id) - 1;
    for (const test of spec.tests) {
      const failed = [...test.attempts].reverse().find((a) => a.status === 'failed' && a.category);
      // What went wrong: the error of the last failed attempt, also for a flaky test that passed afterwards.
      const error = [...test.attempts].reverse().find((a) => a.status === 'failed' && a.error);
      const keepError = error?.error && (test.status === 'failed' || test.flaky);
      tests[test.id] = {
        s: test.status,
        d: Math.round(test.durationMs),
        ...(test.flaky ? { f: true as const } : {}),
        ...(test.status === 'failed' && failed?.category ? { c: failed.category } : {}),
        p,
        ...(keepError
          ? {
              e: errorSummary(error.error!.message, HISTORY_ERROR_LENGTH, HISTORY_ERROR_LINES),
              k: errorKey(error.error!, error.category),
            }
          : {}),
      };
    }
  }
  const { total, passed, failed, flaky, skipped, pending, passRate } = report.stats;
  return {
    id: runIds.length === 1 ? runIds[0] : stableId(...[...runIds].sort()),
    startedAt: report.startedAt,
    durationMs: Math.round(report.stats.wallClockMs),
    stats: { total, passed, failed, flaky, skipped, pending, passRate },
    branch: report.environment.ci?.branch,
    commit: report.environment.ci?.commit,
    buildUrl: report.environment.ci?.buildUrl,
    specs,
    tests,
  };
}

/** Adds (or replaces, when regenerated) the run and keeps the most recent `maxRuns`. */
export function updateHistory(
  history: LumynHistory | undefined,
  run: LumynHistoryRun,
  maxRuns = DEFAULT_HISTORY_RUNS,
): LumynHistory {
  const runs = (history?.runs ?? []).filter((r) => r.id !== run.id);
  runs.push(run);
  runs.sort((a, b) => a.startedAt - b.startedAt);
  return { schemaVersion: SCHEMA_VERSION, runs: runs.slice(-Math.max(1, maxRuns)) };
}

const ran = (result: LumynHistoryResult | null | undefined): result is LumynHistoryResult =>
  !!result && (result.s === 'passed' || result.s === 'failed');

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Flaky score: share of the runs in which the test was unstable: it passed only after a retry, or its result
 * flipped back (passed → failed → passed, or the opposite). A single change (a bug introduced, or a bug fixed) is not
 * instability. Runs where it was skipped do not count.
 */
export function flakyScore(results: Array<LumynHistoryResult | null>): number {
  const executed = results.filter(ran);
  if (executed.length === 0) return 0;
  let unstable = 0;
  executed.forEach((result, i) => {
    // Flipped back: different from the previous run, and that previous result was itself a change from this one.
    const flippedBack =
      i > 1 && result.s !== executed[i - 1].s && executed.slice(0, i - 1).some((r) => r.s === result.s);
    if (result.f || flippedBack) unstable += 1;
  });
  return Math.round((unstable / executed.length) * 100) / 100;
}

/**
 * Tests that are gone from a spec file that ran again: they were in the last run of that file up to `past[baseline]`
 * and are not in this one. A run of part of the suite (one file, one shard) says nothing about the files it did not run.
 * `specIndexes` holds, per past run, the index of each of its spec files.
 */
function removedTests(
  past: LumynHistoryRun[],
  specIndexes: Array<Map<string, number>>,
  baseline: number,
  current: LumynHistoryRun,
): Array<{ id: string }> {
  // Spec indexes to look at, grouped by the run that last ran each file.
  const byRun = new Map<number, Set<number>>();
  for (const specId of current.specs ?? []) {
    for (let i = baseline; i >= 0; i--) {
      const index = specIndexes[i].get(specId);
      if (index === undefined) continue;
      if (!byRun.has(i)) byRun.set(i, new Set());
      byRun.get(i)!.add(index);
      break;
    }
  }
  const removed: Array<{ id: string }> = [];
  for (const [i, indexes] of byRun) {
    for (const [id, result] of Object.entries(past[i].tests)) {
      if (result.p !== undefined && indexes.has(result.p) && !(id in current.tests)) removed.push({ id });
    }
  }
  return removed;
}

/**
 * Compares the current run with the previous ones. Each test is compared with the last run that included it, so a run
 * of part of the suite does not turn every other test into "removed" and then "new". Returns nothing on the first run.
 */
export function analyzeHistory(previous: LumynHistoryRun[], current: LumynHistoryRun): LumynReportHistory | undefined {
  const past = previous.filter((r) => r.id !== current.id).sort((a, b) => a.startedAt - b.startedAt);
  if (past.length === 0) return undefined;
  const last = past.length - 1;

  const tests: Record<string, LumynTestHistory> = {};
  for (const [id, result] of Object.entries(current.tests)) {
    const results = [...past.map((run) => run.tests[id] ?? null), result];
    const durations = past
      .map((run) => run.tests[id])
      .filter((r) => r?.s === 'passed' && r.d > 0)
      .map((r) => r!.d);
    let slowerThan: number | undefined;
    if (result.s === 'passed' && durations.length >= SLOWER_MIN_SAMPLES) {
      const usual = median(durations);
      if (result.d > Math.max(usual * SLOWER_RATIO, usual + SLOWER_MIN_MS)) slowerThan = Math.round(usual);
    }
    tests[id] = { results, flakyScore: flakyScore(results), change: testChange(results, last), slowerThan };
  }

  // Removed tests compared with every past run, because the report lets people choose the run to compare with.
  const specIndexes = past.map((run) => new Map((run.specs ?? []).map((spec, index) => [spec, index])));
  const removedSince: Record<string, Array<{ id: string }>> = {};
  for (let i = 0; i < last; i++) {
    const removed = removedTests(past, specIndexes, i, current);
    if (removed.length > 0) removedSince[past[i].id] = removed;
  }

  return {
    runs: [...past, current].map(({ tests: _tests, specs: _specs, ...run }) => run),
    tests,
    removed: removedTests(past, specIndexes, last, current),
    ...(Object.keys(removedSince).length > 0 ? { removedSince } : {}),
  };
}

/** History options as `writeReport` uses them: `root` is the project folder (git commands and relative paths). */
export type ResolvedHistoryOptions = LumynHistoryOptions & { path: string; root: string };

/** Adapters: turns the `history` option into what `writeReport` needs (paths resolved from the project root). */
export function resolveHistoryOptions(
  option: LumynHistoryOptions | false | undefined,
  root: string,
): ResolvedHistoryOptions | false {
  if (option === false) return false;
  return { ...option, path: resolve(root, option?.path ?? '.lumyn/history.json'), root };
}
