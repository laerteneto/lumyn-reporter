import type {
  LumynFailureCategory,
  LumynFailureGroup,
  LumynReport,
  LumynReportHistory,
  LumynStatus,
  LumynTest,
  LumynTestChange,
} from '@lumyn/schema';
import { testChange } from '@lumyn/schema';

export type ReportSpec = LumynReport['specs'][number];
export type Filter = 'all' | 'failed' | 'flaky' | 'passed' | 'skipped' | 'quarantine';

/** Smooth scrolling, unless the reader asked the system for less motion (WCAG 2.3.3). */
export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/** Code of the test runner or of a dependency, not of the project: dimmed in a stack trace. */
const RUNNER_FRAME =
  /__cypress\/runner|cypress_runner|node_modules|node:internal|\(internal\/|\/@vite\/|\/@playwright\//;

/**
 * The frames of a stack trace (the `at …` lines; the message is already shown above it), each marked as the
 * runner's or a dependency's code, and the first frame of the project's own code. Undefined when the stack has no
 * `at` lines (another format): then it is shown as it is.
 */
export function stackFrames(stack: string): Array<{ text: string; internal: boolean; first: boolean }> | undefined {
  const lines = stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '));
  if (lines.length === 0) return undefined;
  const firstOwn = lines.findIndex((line) => !RUNNER_FRAME.test(line));
  return lines.map((text, i) => ({ text, internal: RUNNER_FRAME.test(text), first: i === firstOwn }));
}

/**
 * Why a skipped test did not run, when a hook failed in its suite: Cypress fails the test running when a
 * `before each` (or other) hook fails and skips the rest of the suite. That test is in the same spec, in the same
 * suite or a parent of it, and its error says which hook it was.
 */
export function skippedByHook(
  test: LumynTest,
  spec: { tests: LumynTest[] },
): { hook: string; test: LumynTest } | undefined {
  if (test.status !== 'skipped' && test.status !== 'pending') return undefined;
  const suite = test.titlePath.slice(0, -1);
  for (const other of spec.tests) {
    if (other.status !== 'failed') continue;
    const otherSuite = other.titlePath.slice(0, -1);
    if (otherSuite.length > suite.length || otherSuite.some((part, i) => suite[i] !== part)) continue;
    const message = [...other.attempts].reverse().find((a) => a.error)?.error?.message ?? '';
    const hook = /during an? `((?:before|after) (?:each|all))` hook/i.exec(message)?.[1];
    if (hook) return { hook, test: other };
  }
  return undefined;
}

/** Names that a capital first letter does not get right. */
const FRAMEWORK_NAMES: Record<string, string> = { webdriverio: 'WebdriverIO' };

/** The name of a framework as its own project writes it: `cypress` → Cypress, `webdriverio` → WebdriverIO. */
export function frameworkLabel(name: string): string {
  return FRAMEWORK_NAMES[name.toLowerCase()] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

/** A number in the reader's language: 66.7 in English, 66,7 in Portuguese. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'pt' ? 'pt-BR' : 'en-US', { maximumFractionDigits: 1 }).format(value);
}

// shortcut: the language of durations is a module value that I18nProvider sets while it renders, so the many
// formatDuration calls don't each need the locale; pass the locale explicitly if the report ever renders two
// languages at once.
let durationLocale = 'en';
export function setDurationLocale(locale: string) {
  durationLocale = locale;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) {
    const text = seconds.toFixed(seconds < 10 ? 2 : 1);
    return `${durationLocale === 'pt' ? text.replace('.', ',') : text} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  if (minutes < 60) return `${minutes}m ${String(rest).padStart(2, '0')}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function formatDate(epoch: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(epoch));
}

export function matchesFilter(test: LumynTest, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return true;
    // Passed and flaky don't overlap, so the counts at the top add up to the number of tests: a flaky test passed in
    // the end, but it is listed under Flaky only.
    case 'passed':
      return test.status === 'passed' && !test.flaky;
    case 'flaky':
      return test.flaky;
    case 'skipped':
      return test.status === 'skipped' || test.status === 'pending';
    case 'quarantine':
      return !!test.quarantine;
    default:
      return test.status === filter;
  }
}

export function matchesQuery(test: LumynTest, spec: ReportSpec, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (test.fullTitle.toLowerCase().includes(q)) return true;
  if (spec.relativePath.toLowerCase().includes(q)) return true;
  if (test.tags.some((tag) => `@${tag}`.toLowerCase().includes(q))) return true;
  if (test.owner?.toLowerCase().includes(q)) return true;
  return test.attempts.some((a) => a.error?.message.toLowerCase().includes(q));
}

export const statusTone: Record<LumynStatus | 'flaky', { text: string; bg: string; dot: string; ring: string }> = {
  passed: {
    text: 'text-emerald-700 dark:text-emerald-400',
    bg: 'bg-emerald-50 dark:bg-emerald-500/10',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-500/20',
  },
  failed: {
    text: 'text-rose-700 dark:text-rose-400',
    bg: 'bg-rose-50 dark:bg-rose-500/10',
    dot: 'bg-rose-500',
    ring: 'ring-rose-500/20',
  },
  flaky: {
    text: 'text-amber-700 dark:text-amber-400',
    bg: 'bg-amber-50 dark:bg-amber-500/10',
    dot: 'bg-amber-500',
    ring: 'ring-amber-500/20',
  },
  skipped: {
    text: 'text-slate-600 dark:text-slate-400',
    bg: 'bg-slate-100 dark:bg-slate-500/10',
    dot: 'bg-slate-400',
    ring: 'ring-slate-500/20',
  },
  pending: {
    text: 'text-sky-700 dark:text-sky-400',
    bg: 'bg-sky-50 dark:bg-sky-500/10',
    dot: 'bg-sky-400',
    ring: 'ring-sky-500/20',
  },
};

/**
 * Address of a file of the report (a screenshot, a video, a recording), from its path in the results. Each segment
 * is encoded, so names with spaces or symbols load from disk or a server. The path comes from files anyone could
 * have edited, so the address always stays inside the report folder: empty segments (a path starting with `//`
 * would name another site) and `.` / `..` are dropped.
 */
export function assetUrl(path: string): string {
  return path
    .split(/[/\\]/)
    .filter((segment) => segment !== '' && segment !== '.' && segment !== '..')
    .map(encodeURIComponent)
    .join('/');
}

export function osLabel(name?: string, version?: string): string | undefined {
  if (version && /^(macOS|Windows|Linux|Ubuntu|Debian)/i.test(version)) return version.replace(/\s+-\s+/, ' ');
  const names: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
  return name ? (names[name] ?? name) : undefined;
}

/** One line of at most `max` characters. */
export function cutText(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/**
 * The part of an error message that says what went wrong. Cypress wraps an error thrown by the application in a
 * paragraph about itself ("The following error originated from your application code…", how to turn it off, a link)
 * with the real error quoted on `>` lines: that quote is the headline, and the full text stays one click away.
 */
export function errorHeadline(message: string): { headline: string; wrapped: boolean } {
  const match =
    /^The following error originated from your application code, not from Cypress\.[^\n]*\n+((?:[ \t]*>.*(?:\n|$))+)/.exec(
      message,
    );
  if (!match) return { headline: message, wrapped: false };
  const headline = match[1]
    .split('\n')
    .map((line) => line.replace(/^\s*>\s?/, ''))
    .join('\n')
    .trim();
  return headline ? { headline, wrapped: true } : { headline: message, wrapped: false };
}

export function errorSummary(test: LumynTest): string | undefined {
  const failed = [...test.attempts].reverse().find((a) => a.error);
  return failed?.error ? `${failed.error.name}: ${errorHeadline(failed.error.message).headline}` : undefined;
}

export const CATEGORY_ORDER: LumynFailureCategory[] = [
  'assertion',
  'element',
  'app-error',
  'network',
  'timeout',
  'other',
];
export const SEVERITY_ORDER = ['blocker', 'critical', 'normal', 'minor', 'trivial'] as const;

/** Why the test failed: category of its last failed attempt. */
export function failureCategory(test: LumynTest): LumynFailureCategory | undefined {
  return [...test.attempts].reverse().find((a) => a.status === 'failed' && a.category)?.category;
}

/** Extra filters, combined with the status filter and the search. */
export interface Facets {
  /** Group of failures with the same cause (`report.failureGroups`). */
  group?: string;
  /** Change compared with the chosen past run (`new-failure`, `fixed`…), from {@link changesSince}. */
  change?: string;
  tag?: string;
  feature?: string;
  severity?: string;
  project?: string;
  category?: string;
}

export function matchesFacets(
  test: LumynTest,
  spec: ReportSpec,
  facets: Facets,
  changes: Changes,
  groups?: LumynFailureGroup[],
): boolean {
  if (facets.change && changes[test.id] !== facets.change) return false;
  if (facets.group && !groups?.find((g) => g.id === facets.group)?.tests.includes(test.id)) return false;
  if (facets.tag && !test.tags.includes(facets.tag)) return false;
  if (facets.feature && test.feature !== facets.feature) return false;
  if (facets.severity && (test.severity ?? 'normal') !== facets.severity) return false;
  if (facets.project && spec.project !== facets.project) return false;
  // A failure reason is about failed tests: a flaky test that failed once is not listed, as the overview counts only
  // failed tests for each reason.
  if (facets.category && (test.status !== 'failed' || failureCategory(test) !== facets.category)) return false;
  return true;
}

export function facetOptions(report: LumynReport, changes: Changes) {
  const tags = new Set<string>();
  const features = new Set<string>();
  const severities = new Set<string>();
  const projects = new Set<string>();
  const categories = new Set<string>();
  let quarantine = false;
  for (const spec of report.specs) {
    if (spec.project) projects.add(spec.project);
    for (const test of spec.tests) {
      test.tags.forEach((tag) => tags.add(tag));
      if (test.feature) features.add(test.feature);
      if (test.severity) severities.add(test.severity);
      if (test.quarantine) quarantine = true;
      const category = test.status === 'failed' ? failureCategory(test) : undefined;
      if (category) categories.add(category);
    }
  }
  return {
    tags: [...tags].sort(),
    features: [...features].sort(),
    // "normal" is the implicit default, so it only becomes a choice once some test sets a severity.
    severities: severities.size > 0 ? SEVERITY_ORDER.filter((s) => s === 'normal' || severities.has(s)) : [],
    projects: [...projects].sort(),
    categories: CATEGORY_ORDER.filter((c) => categories.has(c)),
    groups: (report.failureGroups ?? []).map((g) => ({
      id: g.id,
      label: `${g.tests.length}× ${g.message.length > 60 ? `${g.message.slice(0, 60)}…` : g.message}${g.location ? ` (${g.location})` : ''}`,
    })),
    changes: CHANGE_ORDER.filter((change) => Object.values(changes).includes(change)),
    /** Some test is in the quarantine file: the list gets a filter for them. */
    quarantine,
  };
}

export const severityTone: Record<string, string> = {
  blocker: 'bg-rose-600 text-white',
  critical: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  normal: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  minor: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  trivial: 'bg-slate-50 text-muted dark:bg-slate-900',
};

export function isTextLike(contentType: string): boolean {
  return contentType.startsWith('text/') || /json|xml|markdown|yaml/.test(contentType);
}

/** Only http(s) links are followed: the URL comes from files (results, history) that anyone could have edited. */
export function httpUrl(url: string | undefined): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

// Shared with the core, which uses it in `failures.md`.
export { errorTrend, type ErrorTrend } from '@lumyn/schema';

export const CHANGE_ORDER: LumynTestChange[] = ['new-failure', 'fixed', 'still-failing', 'new-test'];

/** Change of each test (by id) compared with a past run. */
export type Changes = Record<string, LumynTestChange | undefined>;

/** The past run compared with by default: the last one before this run. */
export function lastPastRun(history: LumynReportHistory | undefined): number {
  return history ? history.runs.length - 2 : -1;
}

/** How each test changed compared with the past run at `baseline` (an index into `history.runs`). */
export function changesSince(history: LumynReportHistory | undefined, baseline: number): Changes {
  const changes: Changes = {};
  if (!history || baseline < 0) return changes;
  for (const [id, item] of Object.entries(history.tests)) changes[id] = testChange(item.results, baseline);
  return changes;
}

/** Tests removed compared with the past run at `baseline`. */
export function removedSince(history: LumynReportHistory | undefined, baseline: number): Array<{ id: string }> {
  if (!history || baseline < 0) return [];
  if (baseline === lastPastRun(history)) return history.removed;
  return history.removedSince?.[history.runs[baseline].id] ?? [];
}
