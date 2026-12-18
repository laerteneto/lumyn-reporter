import { useState } from 'react';
import type { LumynReport } from '@lumyn/schema';
import { AlertTriangle, CircleHelp } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, formatDuration, formatNumber, type Filter } from '../utils';
import { QUALITY_DOCS_URL, VERDICT_TONE } from './ExecutiveSummary';
import { StatusDot } from './StatusBadge';

/** A dot between the numbers of the run; screen readers hear a comma instead. */
function Separator() {
  return (
    <>
      <span aria-hidden="true">·</span>
      <span className="sr-only">,</span>
    </>
  );
}

const SURFACE = 'rounded-2xl border shadow-sm';
const PLAIN = 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900';

/**
 * The top of the report. It leads with the answer most readers came for: is the run ready for release (the traffic
 * light of the quality gates) and its health score. The numbers of the run support it on one line, and the status
 * counts below double as filters of the test list. Without quality gates, the headline is how many tests failed.
 */
export function Summary({
  report,
  filter,
  onFilter,
  compact = false,
}: {
  report: LumynReport;
  filter: Filter;
  onFilter: (f: Filter) => void;
  /** Slim, single-row version shown while a test is open, to leave room for the details. */
  compact?: boolean;
}) {
  const { t, locale } = useI18n();
  const [helpOpen, setHelpOpen] = useState(false);
  const s = report.stats;
  const skipped = s.skipped + s.pending;
  const ok = s.failed === 0 && s.total > 0;
  const status = report.quality?.status;
  const score = report.quality?.score;
  const tone = status ? VERDICT_TONE[status] : undefined;

  const failedText =
    s.total === 0
      ? t.noTests
      : ok
        ? t.allPassed
        : t.someFailed(s.failed) + (s.quarantined ? ` (${t.inQuarantineCount(s.quarantined)})` : '');
  const headline = status ? t.gateStatus[status] : failedText;
  const passRate = `${formatNumber(s.passRate, locale)}% ${t.passRate.toLowerCase()}`;

  const counts: Array<{ key: Filter; label: string; value: number; dot: 'passed' | 'failed' | 'flaky' | 'skipped' }> = [
    // The stats count a flaky test among the passed ones. Here each test is in one count only, in the order of the
    // bar next to them, so the four numbers add up to the number of tests.
    { key: 'passed', label: t.passed, value: s.passed - s.flaky, dot: 'passed' },
    { key: 'flaky', label: t.flaky, value: s.flaky, dot: 'flaky' },
    { key: 'failed', label: t.failed, value: s.failed, dot: 'failed' },
    { key: 'skipped', label: t.skipped, value: skipped, dot: 'skipped' },
  ];
  const countButtons = counts.map((count) => (
    <button
      key={count.key}
      type="button"
      onClick={() => onFilter(filter === count.key ? 'all' : count.key)}
      aria-pressed={filter === count.key}
      className={cx(
        'flex flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-xs font-medium transition sm:inline-flex sm:flex-row sm:gap-1.5 sm:px-2.5 sm:py-1',
        filter === count.key
          ? 'border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-500/10 dark:text-violet-300'
          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700',
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <StatusDot
          status={count.dot === 'flaky' ? 'passed' : count.dot}
          flaky={count.dot === 'flaky'}
          labelled={false}
        />
        <span className="font-semibold text-slate-900 tabular-nums dark:text-white">{count.value}</span>
      </span>
      <span className="max-w-full truncate">{count.label}</span>
    </button>
  ));

  // How the run splits, as one bar: the same colours and order as the counts.
  const segments = [
    { value: s.passed - s.flaky, className: 'bg-emerald-500' },
    { value: s.flaky, className: 'bg-amber-400' },
    { value: s.failed, className: 'bg-rose-500' },
    { value: skipped, className: 'bg-slate-300 dark:bg-slate-600' },
  ].filter((segment) => segment.value > 0);
  const bar = s.total > 0 && (
    <div
      role="img"
      aria-label={counts
        .map((count) => `${count.value} ${(count.value === 1 ? t.status[count.dot]! : count.label).toLowerCase()}`)
        .join(', ')}
      className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full"
    >
      {segments.map((segment, i) => (
        <span key={i} className={segment.className} style={{ flexGrow: segment.value }} />
      ))}
    </div>
  );

  const mark = (
    <span
      aria-hidden="true"
      className={cx(
        'size-3 shrink-0 rounded-full',
        tone?.dot ?? (s.total === 0 ? 'bg-slate-400' : ok ? 'bg-emerald-500' : 'bg-rose-500'),
      )}
    />
  );

  if (compact) {
    return (
      <section
        data-testid="release-verdict"
        aria-label={headline}
        className={cx(SURFACE, tone?.box ?? PLAIN, 'flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5')}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {mark}
          <p className={cx('text-sm font-semibold', tone?.text ?? 'text-slate-900 dark:text-white')}>{headline}</p>
          {score !== undefined && (
            <span className="text-xs text-muted tabular-nums">
              {t.healthScore} {score}/100
            </span>
          )}
        </div>
        <div className="hidden flex-1 flex-wrap justify-end gap-1.5 sm:flex">{countButtons}</div>
      </section>
    );
  }

  return (
    <section
      data-testid="release-verdict"
      aria-labelledby="release-verdict-title"
      className={cx(SURFACE, tone?.box ?? PLAIN, 'p-4 sm:p-5')}
    >
      {/* The headline and the score share the first row. The numbers of the run go under the headline on wide
          screens and across the whole card on phones, where the score column would squeeze them. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2">
        <div className="col-start-1 row-start-1 min-w-0">
          <div className="flex items-center gap-3">
            {mark}
            <h2
              id="release-verdict-title"
              className={cx(
                'text-xl font-semibold tracking-tight sm:text-2xl',
                tone?.text ?? 'text-slate-900 dark:text-white',
              )}
            >
              {headline}
            </h2>
          </div>
        </div>
        <p className="col-span-2 row-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700 sm:col-span-1 sm:col-start-1 dark:text-slate-300">
          {status && <span className="font-medium">{failedText}</span>}
          {status && <Separator />}
          <span>{passRate}</span>
          <Separator />
          <span>{formatDuration(s.wallClockMs)}</span>
          <Separator />
          <span>
            {report.specs.length} {t.specs.toLowerCase()}, {s.total} {t.tests}
          </span>
          {s.flaky > 0 && (
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-4" />
              {t.flakyNotice(s.flaky)}
            </span>
          )}
        </p>

        {score !== undefined && (
          <div className="col-start-2 row-start-1 flex flex-col items-end gap-1 text-right sm:row-span-2">
            <span className="text-xs font-medium text-muted">{t.healthScore}</span>
            <span className="text-3xl leading-none font-semibold text-slate-900 tabular-nums sm:text-4xl dark:text-white">
              {score}
              <span aria-hidden="true" className="text-base font-normal text-muted">
                /100
              </span>
              <span className="sr-only"> {t.outOf100}</span>
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen((open) => !open)}
              aria-expanded={helpOpen}
              aria-controls="health-score-help"
              className="flex items-center gap-1 text-xs text-violet-700 hover:underline dark:text-violet-300"
            >
              <CircleHelp className="size-3.5" />
              {t.howCalculated}
            </button>
          </div>
        )}
        {/* The explanation is here, in the report: the README has the full rules for whoever wants them. */}
        {score !== undefined && helpOpen && (
          <p id="health-score-help" className="col-span-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {t.healthScoreExplain}{' '}
            <a
              href={QUALITY_DOCS_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="font-medium text-violet-700 underline dark:text-violet-300"
            >
              {t.allRules}
            </a>
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:mt-5 sm:flex-row sm:items-center">
        <div className="grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:gap-1.5">{countButtons}</div>
        <div className="min-w-0 flex-1">{bar}</div>
      </div>
    </section>
  );
}
