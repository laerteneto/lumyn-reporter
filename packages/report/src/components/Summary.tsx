import type { ReactNode } from 'react';
import type { LumynReport } from '@lumyn/schema';
import { AlertTriangle, CheckCircle2, Clock, Layers, SkipForward, XCircle, Zap } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, formatDuration, type Filter } from '../utils';
import { Donut } from './Donut';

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
  const { t } = useI18n();
  const s = report.stats;
  const skipped = s.skipped + s.pending;
  const ok = s.failed === 0 && s.total > 0;

  const headline = s.total === 0 ? t.noTests : ok ? t.allPassed : t.someFailed(s.failed);

  const cards: Array<{ key: Filter; label: string; value: number; icon: ReactNode; tone: string }> = [
    {
      key: 'all',
      label: t.total,
      value: s.total,
      icon: <Layers className="size-4" />,
      tone: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/10',
    },
    {
      key: 'passed',
      label: t.passed,
      value: s.passed,
      icon: <CheckCircle2 className="size-4" />,
      tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10',
    },
    {
      key: 'failed',
      label: t.failed,
      value: s.failed,
      icon: <XCircle className="size-4" />,
      tone: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10',
    },
    {
      key: 'flaky',
      label: t.flaky,
      value: s.flaky,
      icon: <Zap className="size-4" />,
      tone: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10',
    },
    {
      key: 'skipped',
      label: t.skipped,
      value: skipped,
      icon: <SkipForward className="size-4" />,
      tone: 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-500/10',
    },
  ];

  const segments = [
    { value: s.passed - s.flaky, className: 'stroke-emerald-500' },
    { value: s.flaky, className: 'stroke-amber-400' },
    { value: s.failed, className: 'stroke-rose-500' },
    { value: skipped, className: 'stroke-slate-300 dark:stroke-slate-600' },
  ];

  if (compact) {
    return (
      <section className="card flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <Donut segments={segments} size={40} stroke={5} />
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{headline}</p>
            <p className="text-xs text-slate-500">
              {s.passRate}% {t.passRate.toLowerCase()} · {formatDuration(s.wallClockMs)}
            </p>
          </div>
        </div>
        <div className="flex flex-1 flex-wrap justify-end gap-1.5">
          {cards.map((card) => (
            <button
              key={card.key}
              onClick={() => onFilter(filter === card.key ? 'all' : card.key)}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition',
                filter === card.key
                  ? 'border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-500 dark:bg-violet-500/10 dark:text-violet-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800/40',
              )}
            >
              <span className={cx('rounded p-0.5 [&>svg]:size-3', card.tone)}>{card.icon}</span>
              <span className="tabular-nums">{card.value}</span>
              {card.label}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="card relative overflow-hidden p-5">
      <div
        className={cx(
          'pointer-events-none absolute inset-x-0 top-0 h-1',
          s.total === 0
            ? 'bg-slate-300'
            : ok
              ? 'bg-gradient-to-r from-emerald-400 to-teal-400'
              : 'bg-gradient-to-r from-rose-500 to-orange-400',
        )}
      />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex items-center gap-5">
          <Donut segments={segments}>
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{s.passRate}%</span>
            <span className="text-[11px] font-medium text-slate-500 uppercase">{t.passRate}</span>
          </Donut>
          <div>
            <div className="flex items-center gap-2">
              {s.total > 0 &&
                (ok ? (
                  <CheckCircle2 className="size-6 text-emerald-500" />
                ) : (
                  <XCircle className="size-6 text-rose-500" />
                ))}
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">{headline}</h2>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" />
                {formatDuration(s.wallClockMs)}
              </span>
              <span>
                {report.specs.length} {t.specs.toLowerCase()} · {s.total} {t.tests}
              </span>
              {s.flaky > 0 && (
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="size-4" />
                  {t.flakyNotice(s.flaky)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5">
          {cards.map((card) => (
            <button
              key={card.key}
              onClick={() => onFilter(filter === card.key ? 'all' : card.key)}
              className={cx(
                'group flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition',
                filter === card.key
                  ? 'border-violet-400 bg-violet-50/50 ring-2 ring-violet-400/30 dark:border-violet-500 dark:bg-violet-500/5'
                  : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
              )}
            >
              <span className={cx('rounded-lg p-1.5', card.tone)}>{card.icon}</span>
              <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{card.value}</span>
              <span className="text-xs font-medium text-slate-500">{card.label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
