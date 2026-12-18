import type { LumynStatus } from '@lumyn/schema';
import { useI18n } from '../i18n';
import { cx, statusTone } from '../utils';

/**
 * Status mark of a test row. Each status has its own shape, not only its own colour (WCAG 1.4.1): passed is a dot,
 * failed a square, flaky a diamond, skipped and pending a ring. Screen readers get the status as text.
 */
export function StatusDot({
  status,
  flaky,
  className,
  labelled = true,
  quarantined = false,
}: {
  status: LumynStatus;
  flaky?: boolean;
  className?: string;
  /** False when the status is already written next to the mark, so screen readers don't hear it twice. */
  labelled?: boolean;
  /** A failure in quarantine: known and not counted, so it is grey instead of red. */
  quarantined?: boolean;
}) {
  const { t } = useI18n();
  const key = flaky ? 'flaky' : status;
  const tone = statusTone[key];
  const shape =
    key === 'failed'
      ? 'rounded-[1px]'
      : key === 'flaky'
        ? 'rotate-45 rounded-[1px]'
        : key === 'passed'
          ? 'rounded-full'
          : 'rounded-full border-[1.5px] border-current bg-transparent';
  return (
    <>
      <span
        aria-hidden="true"
        className={cx(
          'inline-block size-2 shrink-0',
          shape,
          quarantined ? 'bg-slate-400 dark:bg-slate-500' : shape.includes('border') ? tone.text : tone.dot,
          className,
        )}
      />
      {labelled && (
        <span className="sr-only">
          {t.status[key] ?? key}
          {quarantined && ` (${t.quarantineBadge})`}
        </span>
      )}
    </>
  );
}

/** Playwright project / browser the spec ran in (e.g. `chromium`, `webkit`). */
export function ProjectBadge({ project }: { project: string }) {
  return (
    <span className="shrink-0 rounded-md bg-sky-50 px-1.5 py-px font-mono text-[11px] font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
      {project}
    </span>
  );
}

export function StatusBadge({ status, flaky }: { status: LumynStatus | 'flaky'; flaky?: boolean }) {
  const { t } = useI18n();
  const key = flaky ? 'flaky' : status;
  const tone = statusTone[key];
  const label = t.status[key] ?? key;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        tone.bg,
        tone.text,
        tone.ring,
      )}
    >
      <span className={cx('size-1.5 rounded-full', tone.dot)} />
      {label}
    </span>
  );
}
