import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx } from '../utils';

export function CopyButton({
  text,
  label,
  title,
  className,
  testId,
  iconOnly,
  compact,
}: {
  text: string;
  label?: string;
  title?: string;
  className?: string;
  testId?: string;
  /** Only the icon, for buttons repeated on many rows. Give it a `title`: it is also its accessible name. */
  iconOnly?: boolean;
  /** Only the icon on phones, where the label would squeeze what sits next to it; the label shows from `sm` up. */
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={copy}
      title={title}
      aria-label={iconOnly ? title : compact ? (label ?? t.copy) : undefined}
      data-testid={testId}
      className={cx(
        'relative inline-flex items-center gap-1 rounded-md text-xs font-medium text-muted transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200',
        iconOnly ? 'p-[5px]' : compact ? 'p-[5px] sm:px-2 sm:py-1' : 'px-2 py-1',
        className,
      )}
    >
      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      {!iconOnly && (
        <span className={compact ? 'hidden sm:inline' : undefined}>{copied ? t.copied : (label ?? t.copy)}</span>
      )}
      <span role="status" className="sr-only">
        {copied ? t.copied : ''}
      </span>
    </button>
  );
}
