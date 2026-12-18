import { failuresMarkdown, inQuarantine, type LumynReport, type LumynTest } from '@lumyn/schema';
import { useMemo } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCode2,
  Globe,
  MousePointerClick,
  PartyPopper,
  SearchX,
  Tag,
  Timer,
  XCircle,
  Zap,
  Layers3,
  Server,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { CATEGORY_ORDER, cx, errorSummary, failureCategory, formatDuration, type Changes } from '../utils';
import { CopyButton } from './CopyButton';
import { EnvironmentPanel } from './EnvironmentPanel';
import { ExecutiveSummary } from './ExecutiveSummary';
import { FailureGroups } from './FailureGroups';
import { HistoryTrends, RunComparison } from './HistoryOverview';
import { groupResults, ResultBars } from './ResultBars';
import { ProjectBadge, StatusDot } from './StatusBadge';
import { QuarantineBadge } from './QuarantinePanel';
import { PracticesOverview } from './TestPractices';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  assertion: SearchX,
  element: MousePointerClick,
  timeout: Timer,
  'app-error': AlertOctagon,
  network: Globe,
  other: XCircle,
};

/** The three views of a run: what failed, how it compares over time, and what ran where. */
export type OverviewTab = 'overview' | 'insights' | 'run';
export const OVERVIEW_TABS: OverviewTab[] = ['overview', 'insights', 'run'];

export function Overview({
  report,
  tab,
  onTab,
  baseline,
  onBaseline,
  changes,
  onSelect,
  onCategory,
  onTag,
  onSpec,
  onFeature,
  onChange,
  onGroup,
}: {
  report: LumynReport;
  tab: OverviewTab;
  onTab: (tab: OverviewTab) => void;
  baseline: number;
  onBaseline: (baseline: number) => void;
  changes: Changes;
  onSelect: (id: string) => void;
  onCategory: (category: string) => void;
  onTag: (tag: string) => void;
  /** Shows only the tests of a spec file in the list. */
  onSpec: (path: string) => void;
  onFeature: (feature: string) => void;
  onChange: (change: string) => void;
  onGroup: (group: string) => void;
}) {
  const { t } = useI18n();
  const failures: Array<{ test: LumynTest; spec: string; project?: string }> = [];
  const flaky: Array<{ test: LumynTest; spec: string; project?: string }> = [];
  for (const spec of report.specs) {
    for (const test of spec.tests) {
      if (test.status === 'failed') failures.push({ test, spec: spec.relativePath, project: spec.project });
      if (test.flaky) flaky.push({ test, spec: spec.relativePath, project: spec.project });
    }
  }
  // A failure in quarantine is known and does not count for the release: it goes last, marked, and the number on
  // the tab counts only the others.
  failures.sort((a, b) => Number(inQuarantine(a.test)) - Number(inQuarantine(b.test)));
  const countedFailures = failures.filter(({ test }) => !inQuarantine(test)).length;
  const specErrors = report.specs.filter((s) => s.error);
  // The same text as `failures.md` next to the report, for pasting into any AI assistant.
  const allFailuresText = useMemo(() => failuresMarkdown(report), [report]);

  const categoryCounts = new Map<string, number>();
  for (const { test } of failures) {
    const category = failureCategory(test) ?? 'other';
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }

  const allTests = report.specs.flatMap((spec) =>
    spec.tests.map((test) => ({ test, spec: spec.relativePath, project: spec.project })),
  );
  const slowest = allTests
    .filter(({ test }) => test.durationMs > 0)
    .sort((a, b) => b.test.durationMs - a.test.durationMs)
    .slice(0, 5);
  const maxDuration = slowest[0]?.test.durationMs ?? 1;

  const tagGroups = groupResults(
    allTests.map(({ test }) => test),
    (test) => test.tags,
    (tag) => `@${tag}`,
  );
  const featureGroups = groupResults(
    allTests.map(({ test }) => test),
    (test) => (test.feature ? [test.feature] : []),
    (feature) => {
      const epic = allTests.find(({ test }) => test.feature === feature)?.test.epic;
      return epic ? `${epic} › ${feature}` : feature;
    },
  );
  const maxSpecDuration = Math.max(...report.specs.map((s) => s.durationMs), 1);

  const row = (
    { test, spec, project }: { test: LumynTest; spec: string; project?: string },
    tone: 'failed' | 'flaky',
  ) => (
    <li key={test.id}>
      <button
        onClick={() => onSelect(test.id)}
        className="group flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/40"
      >
        {tone === 'failed' && inQuarantine(test) ? (
          <XCircle className="mt-0.5 size-4 shrink-0 text-subtle" />
        ) : tone === 'failed' ? (
          <XCircle className="mt-0.5 size-4 shrink-0 text-rose-500" />
        ) : (
          <Zap className="mt-0.5 size-4 shrink-0 text-amber-600" />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
            {test.title}
            {project && <ProjectBadge project={project} />}
            {test.quarantine && <QuarantineBadge expired={test.quarantine.expired} />}
            {tone === 'failed' && failureCategory(test) && (
              <span className="rounded-md bg-rose-50 px-1.5 py-px text-[11px] font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {t.categories[failureCategory(test)!]?.[0]}
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-subtle">
            {spec} {test.titlePath.length > 1 && `› ${test.titlePath.slice(0, -1).join(' › ')}`}
          </span>
          {errorSummary(test) && (
            <span
              className={cx(
                'mt-1.5 line-clamp-2 font-mono text-xs',
                inQuarantine(test) ? 'text-muted' : 'text-rose-700 dark:text-rose-400',
              )}
            >
              {errorSummary(test)!.replace(/\*\*/g, '')}
            </span>
          )}
        </span>
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-300 transition motion-safe:group-hover:translate-x-0.5 group-hover:text-violet-500" />
      </button>
    </li>
  );

  return (
    <div className="space-y-8">
      <div
        role="tablist"
        className="-mt-1 flex gap-1 border-b border-slate-200 dark:border-slate-800"
        onKeyDown={(e) => {
          // Arrow keys move between the tabs (WAI-ARIA tabs pattern); Home and End go to the first and the last.
          const index = OVERVIEW_TABS.indexOf(tab);
          const next =
            e.key === 'ArrowRight'
              ? OVERVIEW_TABS[(index + 1) % OVERVIEW_TABS.length]
              : e.key === 'ArrowLeft'
                ? OVERVIEW_TABS[(index - 1 + OVERVIEW_TABS.length) % OVERVIEW_TABS.length]
                : e.key === 'Home'
                  ? OVERVIEW_TABS[0]
                  : e.key === 'End'
                    ? OVERVIEW_TABS[OVERVIEW_TABS.length - 1]
                    : undefined;
          if (!next) return;
          e.preventDefault();
          onTab(next);
          document.getElementById(`overview-tab-${next}`)?.focus();
        }}
      >
        {OVERVIEW_TABS.map((key) => (
          <button
            key={key}
            id={`overview-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls="overview-panel"
            tabIndex={tab === key ? 0 : -1}
            onClick={() => onTab(key)}
            className={cx(
              '-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm transition',
              tab === key
                ? 'border-violet-600 font-semibold text-slate-900 dark:border-violet-400 dark:text-white'
                : 'border-transparent font-medium text-muted hover:text-slate-800 dark:hover:text-slate-300',
            )}
          >
            {t.tabs[key]}
            {key === 'overview' && countedFailures > 0 && (
              <span
                title={t.countedFailures(countedFailures)}
                aria-label={t.countedFailures(countedFailures)}
                className="rounded-full bg-rose-50 px-1.5 text-[11px] font-semibold text-rose-700 tabular-nums dark:bg-rose-500/10 dark:text-rose-400"
              >
                {countedFailures}
              </span>
            )}
          </button>
        ))}
      </div>

      <div id="overview-panel" role="tabpanel" aria-labelledby={`overview-tab-${tab}`} className="space-y-8">
        {tab === 'overview' && (
          <>
            <ExecutiveSummary report={report} features={featureGroups} onSelect={onSelect} onFeature={onFeature} />

            <RunComparison
              report={report}
              baseline={baseline}
              onBaseline={onBaseline}
              changes={changes}
              onChange={onChange}
            />

            {specErrors.map((spec) => (
              <div
                key={spec.id}
                className="rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-500/30 dark:bg-rose-500/5"
              >
                <p className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
                  <FileCode2 className="size-4" /> {t.specError}: {spec.relativePath}
                </p>
                <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap text-rose-700/80 dark:text-rose-300/80">
                  {spec.error}
                </pre>
              </div>
            ))}

            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.overviewTitle}</h3>
                {failures.length > 0 && (
                  <CopyButton
                    text={allFailuresText}
                    label={t.copyAllForAi}
                    title={t.failuresFileHint}
                    testId="copy-all-for-ai"
                    className="border border-violet-200 text-violet-700 hover:bg-violet-50 hover:text-violet-800 dark:border-violet-500/30 dark:text-violet-300 dark:hover:bg-violet-500/10 dark:hover:text-violet-200"
                  />
                )}
              </div>
              {failures.length === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/5 dark:text-emerald-300">
                  <PartyPopper className="size-5 shrink-0" />
                  {t.overviewEmpty}
                </div>
              ) : (
                <ul className="space-y-2">{failures.map((f) => row(f, 'failed'))}</ul>
              )}
            </section>

            <FailureGroups report={report} onGroup={onGroup} />

            {categoryCounts.size > 0 && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.failureReasons}</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {CATEGORY_ORDER.filter((c) => categoryCounts.has(c)).map((category) => {
                    const Icon = CATEGORY_ICONS[category] ?? XCircle;
                    const [label, explanation] = t.categories[category] ?? [category, ''];
                    return (
                      <button
                        key={category}
                        onClick={() => onCategory(category)}
                        className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/40"
                      >
                        <span className="rounded-lg bg-rose-50 p-2 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-slate-900 dark:text-white">{label}</span>
                            <span className="text-lg font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                              {categoryCounts.get(category)}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-muted">{explanation}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {flaky.length > 0 && (
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Zap className="size-4 text-amber-600" />
                  {t.flaky}
                </h3>
                <ul className="space-y-2">{flaky.map((f) => row(f, 'flaky'))}</ul>
              </section>
            )}
          </>
        )}

        {tab === 'insights' && (
          <>
            {/* A click on a past run of the trend goes back to the first tab, where the comparison is shown. */}
            <HistoryTrends
              report={report}
              baseline={baseline}
              onBaseline={(index) => {
                onBaseline(index);
                onTab('overview');
              }}
              onSelect={onSelect}
            />

            <PracticesOverview report={report} onSelect={onSelect} />

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Clock className="size-4 text-subtle" />
                  {t.slowest}
                </h3>
                <ul className="space-y-1.5">
                  {slowest.map(({ test, spec, project }) => (
                    <li key={test.id}>
                      <button
                        onClick={() => onSelect(test.id)}
                        className="w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <span className="flex items-center justify-between gap-3 text-xs">
                          <span className="truncate text-slate-700 dark:text-slate-300">
                            {test.title}
                            <span className="ml-1.5 text-subtle">
                              {spec}
                              {project ? ` · ${project}` : ''}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums text-muted">{formatDuration(test.durationMs)}</span>
                        </span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <span
                            className={cx(
                              'block h-full rounded-full',
                              test.status === 'failed' ? 'bg-rose-400' : 'bg-slate-400 dark:bg-slate-500',
                            )}
                            style={{ width: `${(test.durationMs / maxDuration) * 100}%` }}
                          />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Tag className="size-4 text-subtle" />
                  {t.byTag}
                </h3>
                {tagGroups.length === 0 ? (
                  <p className="text-xs text-muted">{t.noTags}</p>
                ) : (
                  <ResultBars groups={tagGroups} onSelect={onTag} />
                )}
              </section>
            </div>

            {featureGroups.length > 0 && (
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Layers3 className="size-4 text-subtle" />
                  {t.byFeature}
                </h3>
                <ResultBars groups={featureGroups} onSelect={onFeature} />
              </section>
            )}
          </>
        )}

        {tab === 'run' && (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.specsTitle}</h3>
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-100 text-left text-xs font-medium text-muted dark:border-slate-800/80">
                    <tr>
                      <th className="py-2 pl-3">
                        <span className="sr-only">
                          {t.status.passed} / {t.status.failed}
                        </span>
                      </th>
                      <th className="px-3 py-2">{t.specs}</th>
                      <th className="px-3 py-2">{t.resultsColumn}</th>
                      <th className="px-3 py-2 text-right">{t.duration}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.specs.map((spec) => {
                      const s = spec.stats;
                      const quarantined = spec.tests.filter((x) => x.status === 'failed' && inQuarantine(x)).length;
                      const failed = s.failed - quarantined;
                      const ok = failed === 0 && !spec.error;
                      return (
                        <tr
                          key={spec.id}
                          className="border-b border-slate-100 last:border-b-0 dark:border-slate-800/80"
                        >
                          <td className="py-2.5 pl-3">
                            {ok && quarantined > 0 ? (
                              <XCircle className="size-4 text-subtle" />
                            ) : ok ? (
                              <CheckCircle2 className="size-4 text-emerald-600" />
                            ) : (
                              <XCircle className="size-4 text-rose-500" />
                            )}
                          </td>
                          <td className="w-full px-3 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                            <button
                              type="button"
                              onClick={() => onSpec(spec.relativePath)}
                              title={t.showSpecTests}
                              className="inline-flex items-center gap-2 text-left hover:text-violet-700 hover:underline dark:hover:text-violet-300"
                            >
                              {spec.relativePath}
                              {spec.project && <ProjectBadge project={spec.project} />}
                            </button>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-3 text-xs tabular-nums">
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <StatusDot status="passed" /> {s.passed}
                              </span>
                              <span
                                className={cx(
                                  'inline-flex items-center gap-1',
                                  failed ? 'text-rose-700 dark:text-rose-400' : 'text-subtle',
                                )}
                              >
                                <StatusDot status="failed" /> {failed}
                              </span>
                              {quarantined > 0 && (
                                <span className="inline-flex items-center gap-1 whitespace-nowrap text-muted">
                                  <StatusDot status="failed" quarantined labelled={false} />
                                  {t.inQuarantineCount(quarantined)}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-subtle">
                                <StatusDot status="skipped" /> {s.skipped + s.pending}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right text-xs whitespace-nowrap text-subtle tabular-nums">
                            <span className="flex items-center justify-end gap-2">
                              <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 sm:block dark:bg-slate-800">
                                <span
                                  className="block h-full rounded-full bg-slate-400 dark:bg-slate-500"
                                  style={{ width: `${(spec.durationMs / maxSpecDuration) * 100}%` }}
                                />
                              </span>
                              {formatDuration(spec.durationMs)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Server className="size-4 text-subtle" />
                {t.environment}
              </h3>
              <EnvironmentPanel environment={report.environment} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
