import type {
  LumynFailureCategory,
  LumynGateStatus,
  LumynReport,
  LumynSeverity,
  LumynTest,
  LumynTestChange,
} from '@lumyn/schema';
import { hintText, inQuarantine } from '@lumyn/schema';
import { reasonText, statusLabel } from './quality.js';

/** How many failed tests the summary lists by name. The rest are counted, and the report has them all. */
const MAX_FAILED = 10;
/** How many fixed and flaky tests, failure groups and spec errors it lists. */
const MAX_OTHERS = 20;
const MAX_TEXT = 200;

/** A test as the summary shows it. */
export interface RunSummaryTest {
  id: string;
  /** Full title, with the browser or project when the spec ran in several. */
  title: string;
  /** `file:line` of the test, or its spec file. */
  location: string;
  severity?: LumynSeverity;
  category?: LumynFailureCategory;
  /** First sentence of the likely cause found by the pre-analysis (fixed rules, no AI). */
  cause?: string;
  /** Compared with the last run that included the test, when the report has a history. */
  change?: LumynTestChange;
}

/**
 * What a team needs to know about a run without opening the report: the traffic light and its reasons, the counts,
 * what changed since the last run and which tests failed. The PR comment is built from it, and the notifications
 * will be too.
 */
export interface RunSummary {
  title: string;
  status?: LumynGateStatus;
  score?: number;
  /** Rules that kept the run from green, in plain English, red first. */
  reasons: Array<{ status: LumynGateStatus; text: string }>;
  stats: LumynReport['stats'];
  /** Present when the report has a history. */
  changes?: { newFailures: number; fixed: number; stillFailing: number };
  /** Failed tests that count, new failures first, then blocking severities. Tests in quarantine are not here. */
  failed: RunSummaryTest[];
  /** Failed tests in quarantine: known failures that don't count in the score or the traffic light. */
  quarantined: RunSummaryTest[];
  fixed: RunSummaryTest[];
  flaky: RunSummaryTest[];
  specErrors: Array<{ path: string; message: string }>;
  groups: Array<{ count: number; location?: string; message: string }>;
  buildUrl?: string;
  generator: LumynReport['generator'];
}

const SEVERITY_ORDER: LumynSeverity[] = ['blocker', 'critical', 'normal', 'minor', 'trivial'];

function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const end = flat.search(/[.!?](\s|$)/);
  return end === -1 ? flat : flat.slice(0, end + 1);
}

function cut(text: string, max = MAX_TEXT): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function lastError(test: LumynTest) {
  return [...test.attempts].reverse().find((attempt) => attempt.status === 'failed' && attempt.error);
}

/** Builds the {@link RunSummary} of a report. */
export function summarizeRun(report: LumynReport): RunSummary {
  const quality = report.quality;
  const failed: RunSummaryTest[] = [];
  const quarantined: RunSummaryTest[] = [];
  const fixed: RunSummaryTest[] = [];
  const flaky: RunSummaryTest[] = [];
  const changes = report.history ? { newFailures: 0, fixed: 0, stillFailing: 0 } : undefined;

  for (const spec of report.specs) {
    for (const test of spec.tests) {
      const change = report.history?.tests[test.id]?.change;
      const attempt = lastError(test);
      const hint = test.analysis?.[0];
      const entry: RunSummaryTest = {
        id: test.id,
        title: spec.project ? `${test.fullTitle} (${spec.project})` : test.fullTitle,
        location: test.location
          ? `${test.location.file}${test.location.line ? `:${test.location.line}` : ''}`
          : spec.relativePath,
        ...(test.severity ? { severity: test.severity } : {}),
        ...(attempt?.category ? { category: attempt.category } : {}),
        ...(hint ? { cause: firstSentence(hintText(hint).cause) } : {}),
        ...(change ? { change } : {}),
      };
      if (test.status === 'failed' && inQuarantine(test)) {
        // A known failure: it is listed apart and is no news, so it stays out of the changes too.
        quarantined.push(entry);
        continue;
      }
      if (test.status === 'failed') failed.push(entry);
      else if (test.flaky) flaky.push(entry);
      if (change === 'fixed') fixed.push(entry);
      if (changes && change === 'new-failure') changes.newFailures += 1;
      if (changes && change === 'fixed') changes.fixed += 1;
      if (changes && change === 'still-failing') changes.stillFailing += 1;
    }
  }

  const rank = (test: RunSummaryTest) =>
    (test.change === 'new-failure' ? 0 : 10) + SEVERITY_ORDER.indexOf(test.severity ?? 'normal');
  // Array.prototype.sort is stable, so tests of the same rank keep the order of the report.
  failed.sort((a, b) => rank(a) - rank(b));

  return {
    title: report.title,
    ...(quality?.status ? { status: quality.status } : {}),
    ...(quality?.score !== undefined ? { score: quality.score } : {}),
    reasons: quality
      ? quality.reasons.map((reason) => ({ status: reason.status, text: reasonText(reason, quality) }))
      : [],
    stats: report.stats,
    ...(changes ? { changes } : {}),
    failed,
    quarantined,
    fixed,
    flaky,
    specErrors: report.specs
      .filter((spec) => spec.error)
      .map((spec) => ({
        path: spec.project ? `${spec.relativePath} (${spec.project})` : spec.relativePath,
        message: cut(spec.error ?? ''),
      })),
    groups: (report.failureGroups ?? [])
      .filter((group) => group.tests.length > 1)
      .map((group) => ({
        count: group.tests.length,
        ...(group.location ? { location: group.location } : {}),
        message: cut(group.message),
      })),
    ...(report.environment.ci?.buildUrl ? { buildUrl: report.environment.ci.buildUrl } : {}),
    generator: report.generator,
  };
}

/** "2m 13s", "850 ms", "1h 4m". */
export function formatDuration(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  const seconds = Math.round(ms / 1_000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const LIGHT: Record<string, string> = { green: '🟢', yellow: '🟡', red: '🔴' };

const CATEGORY_LABEL: Record<LumynFailureCategory, string> = {
  assertion: 'assertion',
  element: 'element not found',
  timeout: 'timeout',
  'app-error': 'application error',
  network: 'network',
  other: 'other',
};

const CHANGE_LABEL: Record<LumynTestChange, string> = {
  'new-failure': '**new failure**',
  'still-failing': 'still failing',
  fixed: 'fixed',
  'new-test': 'new test',
};

/** Text that is safe inside Markdown and inside a table cell: no HTML, no column breaks. */
function text(value: string): string {
  return (
    value
      .replace(/\s+/g, ' ')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/([\\`*_[\]|~])/g, '\\$1')
      // A zero-width space keeps GitHub from notifying "@name" or linking "#12" found in test titles and errors.
      .replace(/@(?=[\w-])|#(?=\d)/g, '$&&#8203;')
  );
}

/** Inline code that is safe inside a table cell. */
function code(value: string): string {
  const flat = value.replace(/\s+/g, ' ').replace(/\|/g, '\\|');
  const longest = Math.max(0, ...(flat.match(/`+/g) ?? []).map((run) => run.length));
  const marks = '`'.repeat(longest + 1);
  return longest > 0 ? `${marks} ${flat} ${marks}` : `${marks}${flat}${marks}`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The hidden first line that lets each run find and update its own comment. */
export function commentMarker(key: string): string {
  // An HTML comment ends at `--`, so the key must not hold one.
  return `<!-- lumyn-comment: ${key.replace(/-{2,}/g, '-').replace(/>/g, '')} -->`;
}

export interface SummaryMarkdownOptions {
  /** Where people open the report (an artifact, GitHub Pages…). Without it, only the CI build is linked. */
  reportUrl?: string;
  /** Starts the text with {@link commentMarker} for this key. */
  key?: string;
}

/**
 * The summary as GitHub-flavoured Markdown, for the PR comment and the job summary. The heading answers "can we
 * merge?", the table lists what broke and the longer lists stay folded.
 */
export function summaryMarkdown(summary: RunSummary, options: SummaryMarkdownOptions = {}): string {
  const { stats } = summary;
  const lines: string[] = [];
  if (options.key !== undefined) lines.push(commentMarker(options.key));

  const label = statusLabel(summary.status);
  const heading = summary.status
    ? `${LIGHT[summary.status]} ${label.charAt(0).toUpperCase()}${label.slice(1)}`
    : 'Test results';
  const score = summary.score === undefined ? '' : ` · health score ${summary.score}`;
  lines.push(`### ${heading}${score}`, '');

  const counts = [
    // Flaky tests passed in the end, so they are part of the passed ones.
    `${stats.passed} passed${stats.flaky > 0 ? ` (${stats.flaky} flaky)` : ''}`,
    `${stats.failed} failed${summary.quarantined.length > 0 ? ` (${summary.quarantined.length} in quarantine)` : ''}`,
    stats.skipped + stats.pending > 0 && `${stats.skipped + stats.pending} skipped`,
  ].filter(Boolean);
  lines.push(
    [`**${text(summary.title)}**`, plural(stats.total, 'test'), ...counts, formatDuration(stats.wallClockMs)].join(
      ' · ',
    ),
  );

  if (summary.reasons.length > 0) {
    lines.push('');
    for (const reason of summary.reasons) lines.push(`- ${LIGHT[reason.status]} ${text(reason.text)}`);
  }

  const changes = summary.changes;
  if (changes && changes.newFailures + changes.fixed + changes.stillFailing > 0) {
    const parts = [
      changes.newFailures > 0 && `**${plural(changes.newFailures, 'new failure')}**`,
      changes.fixed > 0 && `${changes.fixed} fixed`,
      changes.stillFailing > 0 && `${changes.stillFailing} still failing`,
    ].filter(Boolean);
    lines.push('', `Since the last run: ${parts.join(', ')}.`);
  }

  if (summary.specErrors.length > 0) {
    lines.push('', '#### Spec files that could not run', '');
    for (const spec of summary.specErrors.slice(0, MAX_OTHERS)) {
      lines.push(`- ${code(spec.path)}: ${text(spec.message)}`);
    }
  }

  if (summary.failed.length > 0) {
    const withChange = summary.changes !== undefined;
    lines.push('', '#### Failed tests', '');
    lines.push(
      withChange
        ? '| Test | Since the last run | Kind of failure | Likely cause |'
        : '| Test | Kind of failure | Likely cause |',
      withChange ? '| --- | --- | --- | --- |' : '| --- | --- | --- |',
    );
    for (const test of summary.failed.slice(0, MAX_FAILED)) {
      const cells = [
        `${text(test.title)}<br>${code(test.location)}`,
        ...(withChange ? [test.change ? CHANGE_LABEL[test.change] : ''] : []),
        test.category ? CATEGORY_LABEL[test.category] : '',
        test.cause ? text(cut(test.cause)) : '',
      ];
      lines.push(`| ${cells.join(' | ')} |`);
    }
    const more = summary.failed.length - MAX_FAILED;
    if (more > 0) lines.push('', `${plural(more, 'more failed test')} in the report.`);
  }

  const folded = (title: string, items: string[]) => {
    if (items.length === 0) return;
    lines.push('', `<details><summary>${title}</summary>`, '', ...items, '', '</details>');
  };
  folded(
    plural(summary.groups.length, 'group', 'groups') + ' of failures with the same cause',
    summary.groups
      .slice(0, MAX_OTHERS)
      .map(
        (group) =>
          `- ${group.count} tests${group.location ? ` at ${code(group.location)}` : ''}: ${text(group.message)}`,
      ),
  );
  const testItems = (tests: RunSummaryTest[]) => {
    const items = tests.slice(0, MAX_OTHERS).map((test) => `- ${text(test.title)} (${code(test.location)})`);
    if (tests.length > MAX_OTHERS) items.push(`- and ${tests.length - MAX_OTHERS} more`);
    return items;
  };
  folded(
    `${plural(summary.quarantined.length, 'failure')} in quarantine (${summary.quarantined.length === 1 ? 'it does' : 'they do'} not count)`,
    testItems(summary.quarantined),
  );
  folded(`${plural(summary.fixed.length, 'test')} fixed since the last run`, testItems(summary.fixed));
  folded(`${plural(summary.flaky.length, 'flaky test')} (failed, then passed on a retry)`, testItems(summary.flaky));

  const links = [
    options.reportUrl && `[Open the report](${options.reportUrl})`,
    summary.buildUrl && `[CI build](${summary.buildUrl})`,
  ].filter(Boolean);
  lines.push('', `${links.length > 0 ? `${links.join(' · ')} · ` : ''}<sub>Lumyn ${summary.generator.version}</sub>`);
  return `${lines.join('\n')}\n`;
}
