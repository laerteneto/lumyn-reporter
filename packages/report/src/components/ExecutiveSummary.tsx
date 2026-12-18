import { inQuarantine, type LumynGateReason, type LumynQuality, type LumynReport, type LumynTest } from '@lumyn/schema';
import { useI18n, type Dict } from '../i18n';
import { cx } from '../utils';
import type { ResultGroup } from './ResultBars';
import { ProjectBadge } from './StatusBadge';

export const QUALITY_DOCS_URL =
  'https://github.com/laerteneto/lumyn-reporter/blob/main/packages/lumyn/README.md#health-score-and-quality-gates';

/** Colours of the traffic light, shared by the verdict at the top of the report. */
export const VERDICT_TONE: Record<string, { dot: string; box: string; text: string }> = {
  green: {
    dot: 'bg-emerald-500',
    box: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/5',
    text: 'text-emerald-800 dark:text-emerald-300',
  },
  yellow: {
    dot: 'bg-amber-400',
    box: 'border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/5',
    text: 'text-amber-800 dark:text-amber-300',
  },
  red: {
    dot: 'bg-rose-500',
    box: 'border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/5',
    text: 'text-rose-800 dark:text-rose-300',
  },
};

/** Why the run is not green, in words. Shared by the overview and the printed summary. */
export function gateReasonText(reason: LumynGateReason, quality: LumynQuality, t: Dict): string {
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
}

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
      {list.length > 5 && <span className="text-xs text-muted">+{list.length - 5}</span>}
    </span>
  );
  const light = quality.status ? VERDICT_TONE[quality.status] : undefined;

  const hasDetails =
    quality.reasons.length > 0 ||
    quarantined.length > 0 ||
    expired.length > 0 ||
    unmatched.length > 0 ||
    failingFeatures.length > 0;
  if (!hasDetails) return null;

  return (
    <section data-testid="executive-summary" className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        {light && <span aria-hidden="true" className={cx('size-2.5 rounded-full', light.dot)} />}
        {t.releaseChecks}
      </h3>
      <div className="min-w-0 space-y-3">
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
                  {gateReasonText(reason, quality, t)}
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
                        <span className="text-xs text-muted">+{reason.tests.length - 5}</span>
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
                  <span className="mt-1 block space-y-0.5 text-xs text-muted">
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
            <p className="text-xs font-medium text-muted">{t.featuresWithFailures}</p>
            <div className="flex flex-wrap gap-1.5">
              {failingFeatures.map((group) => (
                <button
                  key={group.key}
                  onClick={() => onFeature(group.key)}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700 transition hover:border-violet-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {group.label}{' '}
                  <span className="font-semibold text-rose-700 tabular-nums dark:text-rose-400">{group.failed}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
