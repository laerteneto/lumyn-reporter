import type { ReactNode } from 'react';
import { inQuarantine, type LumynReport } from '@lumyn/schema';
import { useI18n } from '../i18n';
import {
  cutText,
  errorSummary,
  failureCategory,
  formatDate,
  formatDuration,
  formatNumber,
  osLabel,
  SEVERITY_ORDER,
  frameworkLabel,
} from '../utils';
import { gateReasonText } from './ExecutiveSummary';

/** How many tests each list shows. The rest are counted, so the summary stays at one or two pages. */
const MAX_ROWS = 10;
const MAX_TEXT = 300;

const TONE = {
  green: { dot: 'bg-emerald-500', text: 'text-emerald-800', box: 'border-emerald-200 bg-emerald-50' },
  yellow: { dot: 'bg-amber-400', text: 'text-amber-800', box: 'border-amber-200 bg-amber-50' },
  red: { dot: 'bg-rose-500', text: 'text-rose-800', box: 'border-rose-200 bg-rose-50' },
  none: { dot: 'bg-slate-400', text: 'text-slate-900', box: 'border-slate-200 bg-slate-50' },
} as const;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mt-7 mb-2.5 break-after-avoid text-[13pt] font-semibold tracking-tight text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

/**
 * The run on paper, for people who will never open the report: what the browser prints, from the Export menu or
 * with its own print command. It is never on screen, and it is light whatever the theme of the report.
 */
export function PrintSummary({ report }: { report: LumynReport }) {
  const { t, locale } = useI18n();
  const { stats: s, environment: env, quality } = report;
  const tests = report.specs.flatMap((spec) => spec.tests.map((test) => ({ spec, test })));
  const changeOf = (id: string) => report.history?.tests[id]?.change;
  // New failures first, then by severity: the order of the pull request comment (`summarizeRun` in the core).
  const rank = ({ test }: (typeof tests)[number]) =>
    (changeOf(test.id) === 'new-failure' ? 0 : 10) + SEVERITY_ORDER.indexOf(test.severity ?? 'normal');
  const failed = tests
    .filter(({ test }) => test.status === 'failed' && !inQuarantine(test))
    .sort((a, b) => rank(a) - rank(b));
  const quarantined = tests.filter(({ test }) => test.status === 'failed' && inQuarantine(test));
  const flaky = tests.filter(({ test }) => test.flaky);
  const specErrors = report.specs.filter((spec) => spec.error);

  const failedText =
    s.total === 0
      ? t.noTests
      : s.failed === 0
        ? t.allPassed
        : t.someFailed(s.failed) + (s.quarantined ? ` (${t.inQuarantineCount(s.quarantined)})` : '');
  const tone = TONE[quality?.status ?? (s.total === 0 ? 'none' : s.failed > 0 ? 'red' : 'green')];
  const numbers = [
    quality?.status && failedText,
    `${formatNumber(s.passRate, locale)}% ${t.passRate.toLowerCase()}`,
    formatDuration(s.wallClockMs),
    `${s.total} ${t.tests}`,
  ];
  const facts = [
    env.framework.name !== 'unknown' &&
      `${env.framework.name.split(' + ').map(frameworkLabel).join(' + ')} ${env.framework.version ?? ''}`,
    env.browser && `${capitalize(env.browser.name)} ${env.browser.version?.split('.')[0] ?? ''}`,
    env.os && osLabel(env.os.name, env.os.version),
    env.ci?.branch,
    env.ci?.commit?.slice(0, 7),
  ];
  const counts = [
    { label: t.passed, value: s.passed - s.flaky, color: 'bg-emerald-500' },
    { label: t.flaky, value: s.flaky, color: 'bg-amber-400' },
    { label: t.failed, value: s.failed, color: 'bg-rose-500' },
    { label: t.skipped, value: s.skipped + s.pending, color: 'bg-slate-300' },
  ];
  const changes = (['new-failure', 'fixed', 'still-failing'] as const).map((change) => ({
    change,
    count: tests.filter(({ test }) => changeOf(test.id) === change).length,
    quarantined: quarantined.filter(({ test }) => changeOf(test.id) === change).length,
  }));
  const more = (total: number) => total > MAX_ROWS && <p className="mt-2">{t.printMore(total - MAX_ROWS)}</p>;

  return (
    <article
      data-testid="print-summary"
      className="hidden text-[9.5pt] leading-normal text-slate-700 print:block print:[print-color-adjust:exact]"
    >
      <header className="flex items-end justify-between gap-6 border-b border-slate-300 pb-3">
        <div>
          <h1 className="text-[18pt] leading-tight font-semibold tracking-tight text-slate-900">{report.title}</h1>
          <p className="mt-0.5">
            {t.ranAt} {formatDate(report.startedAt, locale)}
          </p>
        </div>
        <p className="text-right text-[8.5pt] text-slate-600">{facts.filter(Boolean).join(' · ')}</p>
      </header>

      <div className={`mt-5 flex items-center justify-between gap-6 rounded-lg border px-5 py-4 ${tone.box}`}>
        <div>
          <p
            className={`flex items-center gap-2.5 text-[16pt] leading-tight font-semibold tracking-tight ${tone.text}`}
          >
            <span className={`size-3 shrink-0 rounded-full ${tone.dot}`} />
            {quality?.status ? t.gateStatus[quality.status] : failedText}
          </p>
          <p className="mt-1.5">{numbers.filter(Boolean).join(' · ')}</p>
        </div>
        {quality?.score !== undefined && (
          <p className="text-right whitespace-nowrap">
            <span className="block text-[8.5pt]">{t.healthScore}</span>
            <span className="text-[24pt] leading-none font-semibold text-slate-900 tabular-nums">{quality.score}</span>
            /100
          </p>
        )}
      </div>

      {s.total > 0 && (
        <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {counts
            .filter(({ value }) => value > 0)
            .map(({ label, value, color }) => (
              <span key={label} className={color} style={{ flexGrow: value }} />
            ))}
        </div>
      )}
      <p className="mt-2 flex flex-wrap gap-x-5">
        {counts.map(({ label, value, color }) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className={`size-2 rounded-full ${color}`} />
            <strong className="font-semibold text-slate-900 tabular-nums">{value}</strong> {label}
          </span>
        ))}
      </p>

      <div className="grid grid-cols-2 gap-x-8">
        {quality && quality.reasons.length > 0 && (
          <Section title={t.releaseChecks}>
            <ul className="space-y-1">
              {quality.reasons.map((reason) => (
                <li key={reason.rule} className="flex gap-2">
                  <span
                    className={`mt-[0.45em] size-1.5 shrink-0 rounded-full ${reason.status === 'red' ? 'bg-rose-500' : 'bg-amber-400'}`}
                  />
                  {gateReasonText(reason, quality, t)}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {report.history && (
          <Section title={t.sinceLastRun}>
            <ul className="space-y-1">
              {changes.map(({ change, count, quarantined: known }) => (
                <li key={change}>
                  <strong className="font-semibold text-slate-900 tabular-nums">{count}</strong> {t.changes[change]}
                  {known > 0 && ` (${t.inQuarantineCount(known)})`}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>

      {specErrors.length > 0 && (
        <Section title={t.gateReasons.specErrors(specErrors.length)}>
          <ul className="space-y-1.5">
            {specErrors.slice(0, MAX_ROWS).map((spec) => (
              <li key={`${spec.project ?? ''}${spec.id}`} className="break-inside-avoid wrap-anywhere">
                <span className="font-medium text-slate-900">{spec.relativePath}</span>
                {spec.project && ` (${spec.project})`}
                <span className="block text-[8.5pt]">{cutText(spec.error ?? '', MAX_TEXT)}</span>
              </li>
            ))}
          </ul>
          {more(specErrors.length)}
        </Section>
      )}

      {failed.length > 0 && (
        <Section title={t.overviewTitle}>
          <ol className="divide-y divide-slate-200 border-y border-slate-200">
            {failed.slice(0, MAX_ROWS).map(({ spec, test }) => {
              const hint = test.analysis?.[0];
              const category = failureCategory(test);
              const badge = changeOf(test.id) === 'new-failure' && t.changeBadge['new-failure'];
              return (
                <li key={`${spec.project ?? ''}${test.id}`} className="break-inside-avoid py-3 wrap-anywhere">
                  <p className="flex items-baseline justify-between gap-4">
                    <strong className="text-[10.5pt] font-semibold text-slate-900">{test.title}</strong>
                    <span className="shrink-0 text-[8.5pt]">
                      {[badge, test.severity && t.severities[test.severity], test.owner].filter(Boolean).join(' · ')}
                    </span>
                  </p>
                  <p className="text-[8.5pt] text-slate-600">
                    {spec.relativePath}
                    {spec.project && ` (${spec.project})`}
                    {category && ` · ${t.categories[category]?.[0]}`}
                  </p>
                  {/* Only the cause: the suggested fix points at the stack trace and the screenshots of the report. */}
                  <p className="mt-1.5">
                    {hint ? (
                      <>
                        <span className="font-medium text-slate-900">{t.likelyCause}:</span> {t.hint(hint).cause}
                      </>
                    ) : (
                      cutText(errorSummary(test) ?? '', MAX_TEXT)
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
          {more(failed.length)}
        </Section>
      )}

      <div className="grid grid-cols-2 gap-x-8">
        {quarantined.length > 0 && (
          <Section title={t.quarantineTitle}>
            <ul className="space-y-1.5">
              {quarantined.slice(0, MAX_ROWS).map(({ spec, test }) => (
                <li key={`${spec.project ?? ''}${test.id}`} className="break-inside-avoid wrap-anywhere">
                  <span className="font-medium text-slate-900">{test.title}</span>
                  {test.quarantine?.reason && (
                    <span className="block text-[8.5pt]">{cutText(test.quarantine.reason, MAX_TEXT)}</span>
                  )}
                </li>
              ))}
            </ul>
            {more(quarantined.length)}
          </Section>
        )}
        {flaky.length > 0 && (
          <Section title={t.flaky}>
            <p className="mb-1.5 text-[8.5pt]">{t.flakyExplain}</p>
            <ul className="space-y-1.5">
              {flaky.slice(0, MAX_ROWS).map(({ spec, test }) => (
                <li key={`${spec.project ?? ''}${test.id}`} className="font-medium wrap-anywhere text-slate-900">
                  {test.title}
                </li>
              ))}
            </ul>
            {more(flaky.length)}
          </Section>
        )}
      </div>

      <p className="mt-8 border-t border-slate-200 pt-2 text-[8pt] text-slate-600">
        {t.printFooter(report.generator.version)}
      </p>
    </article>
  );
}
