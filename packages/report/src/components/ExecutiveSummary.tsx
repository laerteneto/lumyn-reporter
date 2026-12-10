import { inQuarantine, type LumynGateReason, type LumynReport, type LumynTest } from '@lumyn/schema';
import { CircleHelp } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx } from '../utils';
import type { ResultGroup } from './ResultBars';
import { ProjectBadge } from './StatusBadge';

export const QUALITY_DOCS_URL =
  'https://github.com/laerteneto/lumyn-reporter/blob/main/packages/lumyn/README.md#health-score-and-quality-gates';

const LIGHT: Record<string, { dot: string; box: string; text: string }> = {
  green: {
    dot: 'bg-emerald-500 shadow-emerald-500/40',
    box: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/5',
    text: 'text-emerald-800 dark:text-emerald-300',
  },
  yellow: {
    dot: 'bg-amber-400 shadow-amber-400/40',
    box: 'border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5',
    text: 'text-amber-800 dark:text-amber-300',
  },
  red: {
    dot: 'bg-rose-500 shadow-rose-500/40',
    box: 'border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/5',
    text: 'text-rose-800 dark:text-rose-300',
  },
};

/**
 * The Executive View: is the run ready for release, why not, the health score and which business features have
 * failures. It sits at the top of the overview, so people who don't debug get the answer without scrolling.
 */
export function ExecutiveSummary({
  report,
  features,
  onSelect,
  onFeature,
}: {
  report: LumynReport;
  /** Results by feature (only features with a failed test are shown). */
  features: ResultGroup[];
  onSelect: (id: string) => void;
  onFeature: (feature: string) => void;
}) {
  const { t } = useI18n();
  const quality = report.quality;
  if (!quality || (quality.score === undefined && !quality.status)) return null;

  const byId = new Map<string, LumynTest>();
  // The same test can be here once per framework or browser: its project tells the entries apart.
  const projectOf = new Map<string, string | undefined>();
  for (const spec of report.specs) {
    for (const test of spec.tests) {
      byId.set(test.id, test);
      projectOf.set(test.id, spec.project);
    }
  }
  const failingFeatures = features.filter((group) => group.failed > 0);
  const tests = [...byId.values()];
  const quarantined = tests.filter((test) => test.status === 'failed' && inQuarantine(test));
  const expired = tests.filter((test) => test.quarantine?.expired);
  const unmatched = report.quarantine?.unmatched ?? [];
  const testButtons = (list: LumynTest[]) => (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {list.slice(0, 5).map((test) => (
        <button
          key={test.id}
          onClick={() => onSelect(test.id)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-white px-1.5 py-px text-xs text-slate-700 transition hover:border-violet-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <span className="truncate">{test.title}</span>
          {projectOf.get(test.id) && <ProjectBadge project={projectOf.get(test.id)!} />}
        </button>
      ))}
      {list.length > 5 && <span className="text-xs text-slate-500">+{list.length - 5}</span>}
    </span>
  );
  const light = quality.status ? LIGHT[quality.status] : undefined;

  const reasonText = (reason: LumynGateReason) => {
    switch (reason.rule) {
      case 'blocking-failures':
        return t.gateReasons.blocking(
          reason.tests.length,
          (quality.gates?.blockingSeverities ?? []).map((s) => t.severities[s] ?? s),
        );
      case 'spec-errors':
        return t.gateReasons.specErrors(reason.specs.length);
      case 'score':
        return t.gateReasons.score(reason.score, reason.min);
      case 'failures':
        return t.gateReasons.failures(reason.count);
      default:
        return t.gateReasons.noTests;
    }
  };

  return (
    <section
      data-testid="executive-summary"
      className={cx(
        'grid grid-cols-1 gap-4 rounded-2xl border p-4 sm:grid-cols-[1fr_auto]',
        light?.box ?? 'border-slate-200 dark:border-slate-800',
      )}
    >
      <div className="min-w-0 space-y-3">
        {quality.status && light && (
          <div className="flex items-center gap-3">
            <span className={cx('size-4 shrink-0 rounded-full shadow-[0_0_0_4px]', light.dot)} />
            <h3 className={cx('text-base font-semibold', light.text)}>{t.gateStatus[quality.status]}</h3>
          </div>
        )}
        {quality.reasons.length > 0 && (
          <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            {quality.reasons.map((reason) => (
              <li key={reason.rule} className="flex items-start gap-2">
                <span
                  className={cx(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    reason.status === 'red' ? 'bg-rose-500' : 'bg-amber-400',
                  )}
                />
                <span className="min-w-0">
                  {reasonText(reason)}
                  {reason.rule === 'blocking-failures' && (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {reason.tests.slice(0, 5).map((id) => (
                        <button
                          key={id}
                          onClick={() => onSelect(id)}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-rose-200 bg-white px-1.5 py-px text-xs text-rose-700 transition hover:border-rose-400 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                        >
                          <span className="truncate">{byId.get(id)?.title ?? id}</span>
                          {projectOf.get(id) && <ProjectBadge project={projectOf.get(id)!} />}
                        </button>
                      ))}
                      {reason.tests.length > 5 && (
                        <span className="text-xs text-slate-500">+{reason.tests.length - 5}</span>
                      )}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {(quarantined.length > 0 || expired.length > 0 || unmatched.length > 0) && (
          <ul data-testid="quarantine-summary" className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            {quarantined.length > 0 && (
              <li className="flex items-start gap-2">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-slate-400" />
                <span className="min-w-0">
                  {t.quarantinedFailures(quarantined.length)}
                  {testButtons(quarantined)}
                </span>
              </li>
            )}
            {expired.length > 0 && (
              <li className="flex items-start gap-2">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-rose-500" />
                <span className="min-w-0">
                  {t.quarantineExpiredCount(expired.length)}
                  {testButtons(expired)}
                </span>
              </li>
            )}
            {unmatched.length > 0 && (
              <li className="flex items-start gap-2">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-slate-400" />
                <span className="min-w-0">
                  {t.quarantineUnmatched(unmatched.length)}
                  <span className="mt-1 block space-y-0.5 text-xs text-slate-500">
                    {unmatched.slice(0, 5).map((entry) => (
                      <span key={`${entry.file}\u0000${entry.test}`} className="block truncate">
                        <span className="font-mono">{entry.file}</span>: {entry.test}
                      </span>
                    ))}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
        {failingFeatures.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{t.featuresWithFailures}</p>
            <div className="flex flex-wrap gap-1.5">
              {failingFeatures.map((group) => (
                <button
                  key={group.key}
                  onClick={() => onFeature(group.key)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700 transition hover:border-violet-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {group.label}{' '}
                  <span className="font-semibold text-rose-600 tabular-nums dark:text-rose-400">{group.failed}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {quality.score !== undefined && (
        <div className="flex flex-col items-start justify-center gap-1 sm:items-end sm:text-right">
          <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{t.healthScore}</span>
          <span className="text-4xl leading-none font-semibold text-slate-900 tabular-nums dark:text-white">
            {quality.score}
            <span className="text-base font-normal text-slate-400">/100</span>
          </span>
          <a
            href={QUALITY_DOCS_URL}
            target="_blank"
            rel="noreferrer noopener"
            title={t.healthScoreExplain}
            className="flex items-center gap-1 text-xs text-violet-600 hover:underline dark:text-violet-400"
          >
            <CircleHelp className="size-3.5" />
            {t.howCalculated}
          </a>
        </div>
      )}
    </section>
  );
}
