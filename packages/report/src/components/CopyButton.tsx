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
}: {
  text: string;
  label?: string;
  title?: string;
  className?: string;
  testId?: string;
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
      data-testid={testId}
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200',
        className,
      )}
    >
      {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
      {copied ? t.copied : (label ?? t.copy)}
    </button>
  );
}
