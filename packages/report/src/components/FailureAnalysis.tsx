import { ANALYSIS_DOCS_URL, type LumynFailureHint } from '@lumyn/schema';
import { CircleHelp, Lightbulb, Wrench } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx } from '../utils';

/** The likely cause of a failure and a suggested fix, found by the core's fixed rules (no AI). */
export function FailureAnalysis({ hints }: { hints: LumynFailureHint[] }) {
  const { t } = useI18n();
  return (
    <section
      data-testid="failure-analysis"
      className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-500/5"
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        <Lightbulb className="size-4 text-amber-600" />
        {t.likelyCause}
      </h3>
      <ul className="space-y-3">
        {hints.map((hint, i) => {
          const { cause, fix } = t.hint(hint);
          return (
            <li
              key={`${hint.rule}-${i}`}
              data-rule={hint.rule}
              className={cx('space-y-1 text-sm', i > 0 && 'border-t border-amber-200/70 pt-3 dark:border-amber-500/20')}
            >
              <p
                className={cx(
                  'leading-relaxed text-pretty break-words',
                  i === 0 ? 'font-medium text-slate-900 dark:text-white' : 'text-slate-800 dark:text-slate-200',
                )}
              >
                {cause}
              </p>
              <p className="flex items-start gap-1.5 leading-relaxed text-pretty text-slate-600 dark:text-slate-400">
                <Wrench className="mt-1 size-3.5 shrink-0 text-subtle" />
                <span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t.suggestedFix}:</span> {fix}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      <a
        href={ANALYSIS_DOCS_URL}
        target="_blank"
        rel="noreferrer noopener"
        title={t.analysisNoticeHint}
        className="inline-flex items-center gap-1 text-xs text-violet-700 hover:underline dark:text-violet-300"
      >
        <CircleHelp className="size-3.5" />
        {t.analysisNotice}
      </a>
    </section>
  );
}
