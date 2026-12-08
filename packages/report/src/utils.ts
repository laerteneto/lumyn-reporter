import type {
  LumynFailureCategory,
  LumynFailureGroup,
  LumynHistoryResult,
  LumynReport,
  LumynReportHistory,
  LumynStatus,
  LumynTest,
  LumynTestChange,
} from '@lumyn/schema';
import { testChange } from '@lumyn/schema';

export type ReportSpec = LumynReport['specs'][number];
export type Filter = 'all' | 'failed' | 'flaky' | 'passed' | 'skipped';

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 2 : 1)} s`;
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
    case 'flaky':
      return test.flaky;
    case 'skipped':
      return test.status === 'skipped' || test.status === 'pending';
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

/** Encodes each path segment so attachment names with spaces or symbols load from disk or a server. */
export function assetUrl(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function osLabel(name?: string, version?: string): string | undefined {
  if (version && /^(macOS|Windows|Linux|Ubuntu|Debian)/i.test(version)) return version.replace(/\s+-\s+/, ' ');
  const names: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
  return name ? (names[name] ?? name) : undefined;
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function errorSummary(test: LumynTest): string | undefined {
  const failed = [...test.attempts].reverse().find((a) => a.error);
  return failed?.error ? `${failed.error.name}: ${failed.error.message}` : undefined;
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
  if (facets.category && failureCategory(test) !== facets.category) return false;
  return true;
}

export function facetOptions(report: LumynReport, changes: Changes) {
  const tags = new Set<string>();
  const features = new Set<string>();
  const severities = new Set<string>();
  const projects = new Set<string>();
  const categories = new Set<string>();
  for (const spec of report.specs) {
    if (spec.project) projects.add(spec.project);
    for (const test of spec.tests) {
      test.tags.forEach((tag) => tags.add(tag));
      if (test.feature) features.add(test.feature);
      if (test.severity) severities.add(test.severity);
      const category = failureCategory(test);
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
  };
}

export const severityTone: Record<string, string> = {
  blocker: 'bg-rose-600 text-white',
  critical: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  normal: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  minor: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  trivial: 'bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400',
};

export function isTextLike(contentType: string): boolean {
  return contentType.startsWith('text/') || /json|xml|markdown|yaml/.test(contentType);
}

/** Only http(s) links are followed: the URL comes from files (results, history) that anyone could have edited. */
export function httpUrl(url: string | undefined): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

export type ErrorTrend = 'new' | 'same' | 'different';

/**
 * How the failure of one run relates to the previous time the test ran: a new error (it passed before), the same error
 * again, or a different one. Unknown when there is no earlier run or the history has no error keys.
 */
export function errorTrend(results: Array<LumynHistoryResult | null>, index: number): ErrorTrend | undefined {
  const result = results[index];
  if (result?.s !== 'failed') return undefined;
  for (let i = index - 1; i >= 0; i--) {
    const before = results[i];
    if (before?.s === 'passed') return 'new';
    if (before?.s === 'failed') {
      if (!result.k || !before.k) return undefined;
      return result.k === before.k ? 'same' : 'different';
    }
  }
  return undefined;
}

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
