import type { LumynTest } from '@lumyn/schema';
import { ExternalLink, ShieldOff } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, httpUrl } from '../utils';

/** `YYYY-MM-DD` as a date people read, without shifting the day to the viewer's time zone. */
export function formatDay(day: string, locale: string): string {
  const time = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(time)) return day;
  return new Intl.DateTimeFormat(locale === 'pt' ? 'pt-BR' : 'en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    time,
  );
}

/** The small "quarantine" mark next to a test title. */
export function QuarantineBadge({ expired, className }: { expired?: boolean; className?: string }) {
  const { t } = useI18n();
  return (
    <span
      data-testid="quarantine-badge"
      title={expired ? t.quarantineExpiredTitle : t.quarantineExplain}
      className={cx(
        'shrink-0 rounded px-1 text-[10px] font-medium',
        expired
          ? 'bg-rose-50 text-rose-700 line-through dark:bg-rose-500/10 dark:text-rose-400'
          : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        className,
      )}
    >
      {t.quarantineBadge}
    </span>
  );
}

/**
 * In the test detail: says the test is in quarantine, what that means, and what the quarantine file says about it
 * (reason, kind of problem, issue, last day). An expired quarantine says the test counts again.
 */
export function QuarantinePanel({ test }: { test: LumynTest }) {
  const { t, locale } = useI18n();
  const quarantine = test.quarantine;
  if (!quarantine) return null;
  const expired = !!quarantine.expired;
  const until = quarantine.until ? formatDay(quarantine.until, locale) : undefined;
  const issue = httpUrl(quarantine.issue);
  const passed = test.status === 'passed' && !test.flaky;

  return (
    <section
      data-testid="quarantine-panel"
      className={cx(
        'space-y-2 rounded-xl border px-4 py-3 text-sm',
        expired
          ? 'border-rose-200 bg-rose-50/60 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/5 dark:text-rose-200'
          : 'border-amber-200 bg-amber-50/60 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/5 dark:text-amber-200',
      )}
    >
      <h3 className="flex items-center gap-2 font-semibold">
        <ShieldOff className="size-4" />
        {expired ? t.quarantineExpiredTitle : t.quarantineTitle}
      </h3>
      <p>{expired ? t.quarantineExpiredExplain(until ?? '') : t.quarantineExplain}</p>
      {!expired && passed && <p>{t.quarantinePassed}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {quarantine.reason && (
          <>
            <dt className="font-semibold">{t.quarantineReason}</dt>
            <dd className="whitespace-pre-wrap">{quarantine.reason}</dd>
          </>
        )}
        {quarantine.kind && (
          <>
            <dt className="font-semibold">{t.quarantineKind}</dt>
            <dd>{t.quarantineKinds[quarantine.kind] ?? quarantine.kind}</dd>
          </>
        )}
        {quarantine.issue && (
          <>
            <dt className="font-semibold">{t.quarantineIssue}</dt>
            <dd className="min-w-0 break-all">
              {issue ? (
                <a
                  href={issue}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 underline"
                >
                  {issue.replace(/^https?:\/\//, '')}
                  <ExternalLink className="size-3 shrink-0" />
                </a>
              ) : (
                quarantine.issue
              )}
            </dd>
          </>
        )}
        {until && !expired && (
          <>
            <dt className="font-semibold">{t.quarantineUntil}</dt>
            <dd>{until}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
