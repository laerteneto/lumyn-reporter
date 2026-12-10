import { useState } from 'react';
import type { LumynReportHistory, LumynTestHistory } from '@lumyn/schema';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, errorTrend, formatDate, formatDuration, httpUrl } from '../utils';
import { HistoryDot } from './HistoryOverview';

const COLLAPSED_ROWS = 6;

const TREND_TONE: Record<string, string> = {
  new: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400',
  same: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  different: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
};

/**
 * What happened to one test in the last runs, newest first: result, duration and, for failures, the error and whether
 * it is new or the same as before. It answers "was it already failing, and with this error?" without opening the
 * reports of the older runs. Closed at first: the squares above it give the short answer.
 */
export function TestTimeline({
  testHistory,
  runs,
}: {
  testHistory: LumynTestHistory;
  runs: LumynReportHistory['runs'];
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const last = testHistory.results.length - 1;
  // Runs that did not include the test are left out: the squares above already show those gaps.
  const rows = testHistory.results
    .map((result, index) => ({ result, index, run: runs[index] }))
    .filter((row) => row.result && row.run)
    .reverse();
  if (rows.length < 2) return null;
  const visible = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        data-testid="test-timeline-toggle"
        className="flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
      >
        <ChevronRight className={cx('size-3.5 transition', open && 'rotate-90')} />
        {t.timeline}
      </button>
      {open && (
        <ol className="divide-y divide-slate-100 text-xs dark:divide-slate-800" data-testid="test-timeline">
          {visible.map(({ result, index, run }) => {
            const status = result!.s === 'passed' && result!.f ? 'flaky' : result!.s;
            const trend = errorTrend(testHistory.results, index);
            const build = httpUrl(run.buildUrl);
            return (
              <li key={run.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5">
                <span className="flex w-40 shrink-0 items-center gap-2 text-slate-500 tabular-nums">
                  <HistoryDot result={result} />
                  {formatDate(run.startedAt, locale)}
                </span>
                <span
                  className={cx(
                    'w-16 shrink-0 font-medium',
                    status === 'failed'
                      ? 'text-rose-600 dark:text-rose-400'
                      : status === 'flaky'
                        ? 'text-amber-600 dark:text-amber-400'
                        : status === 'passed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500',
                  )}
                >
                  {t.status[status] ?? status}
                </span>
                <span className="w-16 shrink-0 text-slate-500 tabular-nums">
                  {result!.d > 0 ? formatDuration(result!.d) : ''}
                </span>
                <span
                  className="line-clamp-2 min-w-0 flex-1 basis-64 font-mono text-[11px] break-words text-slate-600 dark:text-slate-300"
                  title={result!.e}
                >
                  {result!.e}
                </span>
                {trend && (
                  <span className={cx('shrink-0 rounded px-1.5 py-px text-[10px] font-medium', TREND_TONE[trend])}>
                    {t.errorTrend[trend]}
                  </span>
                )}
                {index === last && (
                  <span className="shrink-0 rounded bg-violet-50 px-1.5 py-px text-[10px] font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                    {t.thisRun}
                  </span>
                )}
                {build && index !== last && (
                  <a
                    href={build}
                    target="_blank"
                    rel="noreferrer noopener"
                    title={t.openRunBuild}
                    aria-label={t.openRunBuild}
                    className="shrink-0 text-slate-400 transition hover:text-violet-600 dark:hover:text-violet-400"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {open && rows.length > COLLAPSED_ROWS && (
        <button
          onClick={() => setExpanded((value) => !value)}
          className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
        >
          {expanded ? t.showFewerRuns : t.showAllRuns(rows.length)}
        </button>
      )}
    </div>
  );
}
