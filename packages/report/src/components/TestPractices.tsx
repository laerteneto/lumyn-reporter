import { PRACTICES_DOCS_URL, type LumynPractice, type LumynReport, type LumynTest } from '@lumyn/schema';
import { ChevronRight, CircleHelp, ListChecks, Wrench } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx } from '../utils';
import { ProjectBadge } from './StatusBadge';

const RULE_STYLES: Record<LumynPractice['rule'], string> = {
  'fixed-wait': 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  'brittle-selector': 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  'near-timeout': 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
};

function RuleBadge({ rule, count }: { rule: LumynPractice['rule']; count?: number }) {
  const { t } = useI18n();
  return (
    <span className={cx('rounded-md px-1.5 py-px text-[11px] font-medium whitespace-nowrap', RULE_STYLES[rule])}>
      {t.practiceRules[rule]}
      {count && count > 1 ? ` ×${count}` : ''}
    </span>
  );
}

/** Habits in this test's steps that make it slow or flaky, found by the core's fixed rules (no AI). */
export function TestPractices({ practices }: { practices: LumynPractice[] }) {
  const { t } = useI18n();
  return (
    <section
      data-testid="test-practices"
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        <ListChecks className="size-4 text-sky-500" />
        {t.practicesTitle}
      </h3>
      <ul className="space-y-3">
        {practices.map((practice, i) => {
          const { issue, fix } = t.practice(practice);
          return (
            <li
              key={`${practice.rule}-${i}`}
              data-rule={practice.rule}
              className={cx('space-y-1 text-sm', i > 0 && 'border-t border-slate-100 pt-3 dark:border-slate-800')}
            >
              <p className="leading-relaxed break-words text-slate-800 dark:text-slate-200">
                <RuleBadge rule={practice.rule} /> {issue}
              </p>
              <p className="flex items-start gap-1.5 leading-relaxed text-slate-600 dark:text-slate-400">
                <Wrench className="mt-1 size-3.5 shrink-0 text-slate-400" />
                <span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t.suggestedFix}:</span> {fix}
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      <a
        href={PRACTICES_DOCS_URL}
        target="_blank"
        rel="noreferrer noopener"
        title={t.practicesNoticeHint}
        className="inline-flex items-center gap-1 text-xs text-violet-600 hover:underline dark:text-violet-400"
      >
        <CircleHelp className="size-3.5" />
        {t.practicesNotice}
      </a>
    </section>
  );
}

const MAX_OVERVIEW_TESTS = 10;

/** The tests with the most practices to review, for the overview. */
export function PracticesOverview({ report, onSelect }: { report: LumynReport; onSelect: (id: string) => void }) {
  const { t } = useI18n();
  const tests: Array<{ test: LumynTest; spec: string; project?: string; total: number }> = report.specs
    .flatMap((spec) =>
      spec.tests
        .filter((test) => test.practices && test.practices.length > 0)
        .map((test) => ({
          test,
          spec: spec.relativePath,
          project: spec.project,
          total: test.practices!.reduce((sum, practice) => sum + practice.count, 0),
        })),
    )
    .sort((a, b) => b.total - a.total || a.test.title.localeCompare(b.test.title));
  if (tests.length === 0) return null;

  return (
    <section className="space-y-3" data-testid="practices-overview">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ListChecks className="size-4 text-sky-500" />
          {t.practicesTitle}
          <span className="text-xs font-normal text-slate-400 tabular-nums">{tests.length}</span>
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">{t.practicesHint}</p>
      </div>
      <ul className="space-y-1.5">
        {tests.slice(0, MAX_OVERVIEW_TESTS).map(({ test, spec, project }) => {
          const byRule = new Map<LumynPractice['rule'], number>();
          for (const practice of test.practices!) {
            byRule.set(practice.rule, (byRule.get(practice.rule) ?? 0) + practice.count);
          }
          return (
            <li key={test.id}>
              <button
                onClick={() => onSelect(test.id)}
                className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                    {test.title}
                    {project && <ProjectBadge project={project} />}
                  </span>
                  <span className="block truncate text-xs text-slate-400">{spec}</span>
                </span>
                <span className="flex flex-wrap justify-end gap-1">
                  {[...byRule].map(([rule, count]) => (
                    <RuleBadge key={rule} rule={rule} count={count} />
                  ))}
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-violet-500" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
