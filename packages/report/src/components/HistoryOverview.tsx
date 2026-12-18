import { inQuarantine, type LumynHistoryResult, type LumynReport, type LumynTest } from '@lumyn/schema';
import {
  ArrowDownRight,
  CheckCircle2,
  ExternalLink,
  History,
  Snail,
  Sparkles,
  Trash2,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import {
  CHANGE_ORDER,
  cx,
  formatDate,
  formatDuration,
  formatNumber,
  httpUrl,
  removedSince,
  type Changes,
} from '../utils';

const CHANGE_STYLE: Record<string, { icon: ReactNode; tone: string }> = {
  'new-failure': {
    icon: <XCircle className="size-4" />,
    tone: 'text-rose-700 bg-rose-50 dark:text-rose-400 dark:bg-rose-500/10',
  },
  fixed: {
    icon: <CheckCircle2 className="size-4" />,
    tone: 'text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-500/10',
  },
  'still-failing': {
    icon: <ArrowDownRight className="size-4" />,
    tone: 'text-orange-700 bg-orange-50 dark:text-orange-400 dark:bg-orange-500/10',
  },
  'new-test': {
    icon: <Sparkles className="size-4" />,
    tone: 'text-sky-700 bg-sky-50 dark:text-sky-400 dark:bg-sky-500/10',
  },
};

/** One square per run: green passed, amber flaky, red failed, grey skipped/absent. */
export function HistoryDot({ result, title }: { result: LumynHistoryResult | null; title?: string }) {
  const tone = !result
    ? 'bg-slate-200 dark:bg-slate-800'
    : result.s === 'failed'
      ? 'bg-rose-500'
      : result.s === 'passed'
        ? result.f
          ? 'bg-amber-400'
          : 'bg-emerald-500'
        : 'bg-slate-300 dark:bg-slate-600';
  return <span title={title} className={cx('inline-block h-4 w-2.5 rounded-sm', tone)} />;
}

/**
 * What changed since a past run: new failures, fixed tests, tests still failing, new and removed tests. The reader
 * picks the run in the menu (or by clicking it in the trend, see `HistoryTrends`).
 */
export function RunComparison({
  report,
  baseline,
  onBaseline,
  changes,
  onChange,
}: {
  report: LumynReport;
  /** Index in `history.runs` of the past run to compare with. */
  baseline: number;
  onBaseline: (baseline: number) => void;
  changes: Changes;
  onChange: (change: string) => void;
}) {
  const { t, locale } = useI18n();
  const history = report.history;
  if (!history) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-3 text-sm text-muted dark:border-slate-800">
        <History className="size-4" />
        {t.noPreviousRun}
      </p>
    );
  }

  const counts = new Map<string, number>();
  const quarantinedCounts = new Map<string, number>();
  const quarantinedIds = new Set(
    report.specs.flatMap((spec) => spec.tests.filter((test) => inQuarantine(test)).map((test) => test.id)),
  );
  for (const [id, change] of Object.entries(changes)) {
    if (!change) continue;
    counts.set(change, (counts.get(change) ?? 0) + 1);
    if (quarantinedIds.has(id)) quarantinedCounts.set(change, (quarantinedCounts.get(change) ?? 0) + 1);
  }
  const removed = removedSince(history, baseline);
  const past = history.runs.slice(0, -1);
  // The CI build of the compared run, where the full report of that run is kept.
  const comparedBuild = httpUrl(history.runs[baseline]?.buildUrl);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <History className="size-4 text-subtle" />
          {past.length > 1 ? t.compareWith : t.sinceLastRun}
        </h3>
        {/* Any past run in the report can be the reference, e.g. the last release or the last green run. */}
        {past.length > 1 && (
          <select
            value={baseline}
            onChange={(e) => onBaseline(Number(e.target.value))}
            aria-label={t.compareWith}
            data-testid="compare-with"
            className="max-w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 transition dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
          >
            {past
              .map((run, index) => (
                <option key={run.id} value={index}>
                  {[
                    index === past.length - 1 ? t.lastRun : undefined,
                    formatDate(run.startedAt, locale),
                    `${formatNumber(run.stats.passRate, locale)}%`,
                    run.branch,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))
              .reverse()}
          </select>
        )}
        {comparedBuild && (
          <a
            href={comparedBuild}
            target="_blank"
            rel="noreferrer noopener"
            data-testid="compared-build"
            className="inline-flex items-center gap-1 text-xs text-violet-700 hover:underline dark:text-violet-300"
          >
            <ExternalLink className="size-3.5" />
            {t.openRunBuild}
          </a>
        )}
      </div>
      {/* Only what changed is a button (it filters the list); "no new failures" is good news, so it is said. */}
      <div className="flex flex-wrap items-center gap-2" data-testid="run-changes">
        {!counts.get('new-failure') && (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-4" />
            {t.noNewFailures}
          </span>
        )}
        {CHANGE_ORDER.filter((change) => counts.get(change)).map((change) => (
          <button
            key={change}
            type="button"
            onClick={() => onChange(change)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pr-2.5 pl-1 text-sm transition hover:border-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/50"
          >
            <span className={cx('rounded-md p-1', CHANGE_STYLE[change].tone)}>{CHANGE_STYLE[change].icon}</span>
            <span className="font-semibold text-slate-900 tabular-nums dark:text-white">{counts.get(change)}</span>
            <span className="text-slate-700 dark:text-slate-300">{t.changes[change]}</span>
            {quarantinedCounts.get(change) ? (
              <span className="text-xs text-muted">({t.inQuarantineCount(quarantinedCounts.get(change)!)})</span>
            ) : null}
          </button>
        ))}
        {removed.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted">
            <Trash2 className="size-4" />
            <span className="font-semibold tabular-nums">{removed.length}</span> {t.removedTests.toLowerCase()}
          </span>
        )}
      </div>
    </section>
  );
}

/**
 * The run next to the ones before it: the pass-rate trend, the most unstable tests and the ones that got slower.
 * Nothing is shown without a history.
 */
export function HistoryTrends({
  report,
  baseline,
  onBaseline,
  onSelect,
}: {
  report: LumynReport;
  /** Index in `history.runs` of the past run compared with (marked in the trend). */
  baseline: number;
  /** A click on a past run of the trend: compare with it. */
  onBaseline: (baseline: number) => void;
  onSelect: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const history = report.history;
  if (!history) return null;

  const byId = new Map<string, LumynTest>();
  for (const spec of report.specs) for (const test of spec.tests) byId.set(test.id, test);
  const entries = Object.entries(history.tests);
  const past = history.runs.slice(0, -1);
  const unstable = entries
    .filter(([, item]) => item.flakyScore > 0)
    .sort((a, b) => b[1].flakyScore - a[1].flakyScore)
    .slice(0, 5);
  const slower = entries.filter(([, item]) => item.slowerThan).slice(0, 5);
  const maxTotal = Math.max(...history.runs.map((run) => run.stats.total), 1);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <TrendingUp className="size-4 text-subtle" />
          {t.trend}
        </h3>
        <div className="flex h-28 items-end gap-1 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
          {history.runs.map((run, i) => {
            const { passed, failed, flaky, total } = run.stats;
            const height = (total / maxTotal) * 100;
            const current = i === history.runs.length - 1;
            const compared = i === baseline;
            // With more than one past run, a click on one of them makes it the run compared with.
            const pick = !current && past.length > 1;
            const title = `${formatDate(run.startedAt, locale)} · ${formatNumber(run.stats.passRate, locale)}% · ${passed}/${total}${run.branch ? ` · ${run.branch}` : ''}${compared ? ` · ${t.comparedRun}` : ''}`;
            const className = cx(
              'flex max-w-8 min-w-1.5 flex-1 flex-col-reverse overflow-hidden rounded-sm',
              current && 'ring-2 ring-violet-400 ring-offset-1 dark:ring-offset-slate-900',
              compared && 'outline-2 outline-offset-2 outline-slate-500 outline-dashed dark:outline-slate-300',
              pick && 'cursor-pointer transition hover:opacity-75',
            );
            const style = { height: `${Math.max(height, 4)}%` };
            const bars = (
              <>
                <span className="bg-emerald-500" style={{ height: `${((passed - flaky) / total) * 100}%` }} />
                <span className="bg-amber-400" style={{ height: `${(flaky / total) * 100}%` }} />
                <span className="bg-rose-500" style={{ height: `${(failed / total) * 100}%` }} />
                <span className="flex-1 bg-slate-300 dark:bg-slate-600" />
              </>
            );
            return pick ? (
              <button
                key={run.id}
                type="button"
                onClick={() => onBaseline(i)}
                aria-pressed={compared}
                title={`${title} · ${t.compareWithRun}`}
                aria-label={`${title} · ${t.compareWithRun}`}
                className={className}
                style={style}
              >
                {bars}
              </button>
            ) : (
              <div key={run.id} title={title} className={className} style={style}>
                {bars}
              </div>
            );
          })}
        </div>
        {/* What the bars mean: dates at both ends, the colours, and what the height is. */}
        <div className="-mt-1 flex justify-between gap-4 text-xs text-muted">
          <span>{formatDate(history.runs[0]!.startedAt, locale)}</span>
          <span>{t.thisRun}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {[
            ['bg-emerald-500', t.passed],
            ['bg-amber-400', t.flaky],
            ['bg-rose-500', t.failed],
            ['bg-slate-300 dark:bg-slate-600', t.skipped],
          ].map(([tone, label]) => (
            <span key={label} className="inline-flex items-center gap-1.5">
              <span className={cx('size-2.5 rounded-sm', tone)} />
              {label}
            </span>
          ))}
        </div>
        <p className="text-xs text-muted">
          {t.trendCaption}
          {past.length > 1 && <> {t.trendHint}</>}
        </p>
      </section>

      {(unstable.length > 0 || slower.length > 0) && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {unstable.length > 0 && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Zap className="size-4 text-amber-600" />
                {t.mostFlaky}
              </h3>
              <ul className="space-y-1">
                {unstable.map(([id, item]) => (
                  <li key={id}>
                    <button
                      onClick={() => onSelect(id)}
                      title={t.flakyScoreExplain}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                        {byId.get(id)?.title ?? id}
                      </span>
                      <span className="flex gap-0.5">
                        {item.results.slice(-10).map((result, j) => (
                          <HistoryDot key={j} result={result} />
                        ))}
                      </span>
                      <span className="w-10 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                        {Math.round(item.flakyScore * 100)}%
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {slower.length > 0 && (
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Snail className="size-4 text-subtle" />
                {t.slowerTests}
              </h3>
              <ul className="space-y-1">
                {slower.map(([id, item]) => (
                  <li key={id}>
                    <button
                      onClick={() => onSelect(id)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                        {byId.get(id)?.title ?? id}
                      </span>
                      <span className="tabular-nums text-muted">
                        {formatDuration(byId.get(id)?.durationMs ?? 0)}{' '}
                        <span className="text-subtle">
                          ({t.usually} {formatDuration(item.slowerThan ?? 0)})
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
