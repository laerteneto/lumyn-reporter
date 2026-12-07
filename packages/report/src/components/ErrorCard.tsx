import type { LumynError, LumynFailureCategory } from '@lumyn/schema';
import { ChevronRight, FileCode2, Lightbulb, XCircle } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx } from '../utils';
import { CopyButton } from './CopyButton';
import { RichText } from './RichText';

function CodeFrame({ frame, file, line, column }: { frame: string; file: string; line: number; column: number }) {
  const lines = frame.split('\n');
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-1.5 font-mono text-xs text-slate-400">
        <FileCode2 className="size-3.5" />
        {file}:{line}:{column}
      </div>
      <pre className="scrollbar-thin overflow-x-auto py-2 font-mono text-[12.5px] leading-relaxed">
        {lines.map((text, i) => {
          const active = text.startsWith('>');
          const caret = /^\s*\|\s*\^/.test(text);
          return (
            <div
              key={i}
              className={cx(
                'px-3',
                active && 'bg-rose-500/15 text-rose-200',
                caret && 'text-rose-400',
                !active && !caret && 'text-slate-300',
              )}
            >
              {text || ' '}
            </div>
          );
        })}
      </pre>
    </div>
  );
}

/** Colors "- Expected / + Received" diffs (Jest, Vitest, Playwright) like a terminal does. */
function ErrorMessage({ message }: { message: string }) {
  const hasDiff = /^- Expected/m.test(message) && /^\+ Received/m.test(message);
  if (!hasDiff) return <RichText text={message} />;
  return (
    <>
      {message.split('\n').map((line, i) => (
        <span
          key={i}
          className={cx(
            'block',
            line.startsWith('-') && 'font-mono text-[13px] text-emerald-700 dark:text-emerald-400',
            line.startsWith('+') && 'font-mono text-[13px] text-rose-700 dark:text-rose-400',
          )}
        >
          {line || ' '}
        </span>
      ))}
    </>
  );
}

export function ErrorCard({ error, category }: { error: LumynError; category?: LumynFailureCategory }) {
  const { t } = useI18n();
  return (
    <section className="overflow-hidden rounded-2xl border border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/5">
      <div className="flex items-start gap-3 p-4">
        <XCircle className="mt-0.5 size-5 shrink-0 text-rose-500" />
        <div className="min-w-0 flex-1 space-y-3">
          {category && t.categories[category] && (
            <div className="flex items-start gap-2 rounded-lg bg-white/80 px-3 py-2 text-sm dark:bg-slate-950/50">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" />
              <span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {t.whyFailed}: {t.categories[category][0]}.
                </span>{' '}
                <span className="text-slate-600 dark:text-slate-400">{t.categories[category][1]}</span>
              </span>
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-rose-600 dark:text-rose-400">{error.name}</p>
              <p className="mt-1 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                <ErrorMessage message={error.message} />
              </p>
            </div>
            <CopyButton text={`${error.name}: ${error.message}`} className="shrink-0" />
          </div>
          {error.codeFrame && <CodeFrame {...error.codeFrame} />}
          {error.stack && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-slate-500 select-none hover:text-slate-800 dark:hover:text-slate-300">
                <ChevronRight className="size-3.5 transition group-open:rotate-90" />
                Stack trace
              </summary>
              <pre className="scrollbar-thin mt-2 max-h-72 overflow-auto rounded-lg bg-white/70 p-3 font-mono text-xs leading-relaxed text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
                {error.stack}
              </pre>
            </details>
          )}
        </div>
      </div>
      <span className="sr-only">{t.error}</span>
    </section>
  );
}
