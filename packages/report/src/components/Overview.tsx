import type { LumynReport, LumynTest } from '@lumyn/schema';
import { CheckCircle2, ChevronRight, FileCode2, PartyPopper, XCircle, Zap } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, errorSummary, formatDuration } from '../utils';
import { ProjectBadge, StatusDot } from './StatusBadge';

export function Overview({ report, onSelect }: { report: LumynReport; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const failures: Array<{ test: LumynTest; spec: string }> = [];
  const flaky: Array<{ test: LumynTest; spec: string }> = [];
  for (const spec of report.specs) {
    for (const test of spec.tests) {
      if (test.status === 'failed') failures.push({ test, spec: spec.relativePath });
      if (test.flaky) flaky.push({ test, spec: spec.relativePath });
    }
  }
  const specErrors = report.specs.filter((s) => s.error);

  const row = ({ test, spec }: { test: LumynTest; spec: string }, tone: 'failed' | 'flaky') => (
    <li key={test.id}>
      <button
        onClick={() => onSelect(test.id)}
        className="group flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/40"
      >
        {tone === 'failed' ? (
          <XCircle className="mt-0.5 size-4 shrink-0 text-rose-500" />
        ) : (
          <Zap className="mt-0.5 size-4 shrink-0 text-amber-500" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-900 dark:text-white">{test.title}</span>
          <span className="block truncate text-xs text-slate-400">
            {spec} {test.titlePath.length > 1 && `› ${test.titlePath.slice(0, -1).join(' › ')}`}
          </span>
          {errorSummary(test) && (
            <span className="mt-1.5 line-clamp-2 font-mono text-xs text-rose-600 dark:text-rose-400">
              {errorSummary(test)!.replace(/\*\*/g, '')}
            </span>
          )}
        </span>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-violet-500" />
      </button>
    </li>
  );

  return (
    <div className="space-y-8">
      {specErrors.map((spec) => (
        <div key={spec.id} className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-500/5">
          <p className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
            <FileCode2 className="size-4" /> {t.specError}: {spec.relativePath}
          </p>
          <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap text-rose-700/80 dark:text-rose-300/80">{spec.error}</pre>
        </div>
      ))}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.overviewTitle}</h3>
        {failures.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/5 dark:text-emerald-300">
            <PartyPopper className="size-5 shrink-0" />
            {t.overviewEmpty}
          </div>
        ) : (
          <ul className="space-y-2">{failures.map((f) => row(f, 'failed'))}</ul>
        )}
      </section>

      {flaky.length > 0 && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Zap className="size-4 text-amber-500" />
            {t.flaky}
          </h3>
          <ul className="space-y-2">{flaky.map((f) => row(f, 'flaky'))}</ul>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.specsTitle}</h3>
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-sm">
            <tbody>
              {report.specs.map((spec) => {
                const s = spec.stats;
                const ok = s.failed === 0 && !spec.error;
                return (
                  <tr key={spec.id} className="border-b border-slate-100 last:border-b-0 dark:border-slate-800/80">
                    <td className="py-2.5 pl-3">
                      {ok ? <CheckCircle2 className="size-4 text-emerald-500" /> : <XCircle className="size-4 text-rose-500" />}
                    </td>
                    <td className="w-full px-3 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-2">
                        {spec.relativePath}
                        {spec.project && <ProjectBadge project={spec.project} />}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-3 text-xs tabular-nums">
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <StatusDot status="passed" /> {s.passed}
                        </span>
                        <span className={cx('inline-flex items-center gap-1', s.failed ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')}>
                          <StatusDot status="failed" /> {s.failed}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <StatusDot status="skipped" /> {s.skipped + s.pending}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs whitespace-nowrap text-slate-400 tabular-nums">
                      {formatDuration(spec.durationMs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
