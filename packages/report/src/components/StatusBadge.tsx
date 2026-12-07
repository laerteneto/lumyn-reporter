import type { LumynStatus } from '@lumyn/schema';
import { useI18n } from '../i18n';
import { cx, statusTone } from '../utils';

export function StatusDot({ status, flaky, className }: { status: LumynStatus; flaky?: boolean; className?: string }) {
  const tone = statusTone[flaky ? 'flaky' : status];
  return <span className={cx('inline-block size-2 shrink-0 rounded-full', tone.dot, className)} />;
}

/** Playwright project / browser the spec ran in (e.g. `chromium`, `webkit`). */
export function ProjectBadge({ project }: { project: string }) {
  return (
    <span className="shrink-0 rounded-md bg-sky-50 px-1.5 py-px font-mono text-[10px] font-medium text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
      {project}
    </span>
  );
}

export function StatusBadge({ status, flaky }: { status: LumynStatus | 'flaky'; flaky?: boolean }) {
  const { t } = useI18n();
  const key = flaky ? 'flaky' : status;
  const tone = statusTone[key];
  const label = { passed: t.passed, failed: t.failed, flaky: t.flaky, skipped: t.skipped, pending: t.pending }[key];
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
