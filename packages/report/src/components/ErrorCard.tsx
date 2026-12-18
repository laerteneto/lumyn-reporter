import type { LumynError, LumynFailureCategory } from '@lumyn/schema';
import { ChevronRight, FileCode2, XCircle } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, errorHeadline, stackFrames } from '../utils';
import { CopyButton } from './CopyButton';
import { RichText } from './RichText';

function CodeFrame({ frame, file, line, column }: { frame: string; file: string; line: number; column: number }) {
  const lines = frame.split('\n');
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-1.5 font-mono text-xs text-slate-400">
        <FileCode2 className="size-3.5 shrink-0" />
        {/* A long path breaks on a phone instead of being cut by the frame. */}
        <span className="min-w-0 break-all">
          {file}:{line}:{column}
        </span>
      </div>
      {/* Long lines scroll sideways (wrapping would break the caret under the failing column): a fade on the right
          edge says there is more. */}
      <div className="relative">
        <pre className="scrollbar-thin overflow-x-auto py-2 pr-6 font-mono text-[11px] leading-relaxed sm:text-[12.5px]">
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-950 to-transparent"
        />
      </div>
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

export function ErrorCard({
  error,
  category,
  explain = true,
}: {
  error: LumynError;
  category?: LumynFailureCategory;
  /** Says what the failure category means. Off when the likely cause below already explains the failure. */
  explain?: boolean;
}) {
  const { t } = useI18n();
  const { headline, wrapped } = errorHeadline(error.message);
  const categoryText = category ? t.categories[category] : undefined;
  return (
    <section className="overflow-hidden rounded-2xl border border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/5">
      <div className="flex items-start gap-2.5 p-3 sm:gap-3 sm:p-4">
        <XCircle className="mt-0.5 size-5 shrink-0 text-rose-500" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-rose-700 dark:text-rose-400">{error.name}</span>
                {categoryText && (
                  <span className="rounded-md bg-rose-100 px-1.5 py-px font-medium text-rose-800 dark:bg-rose-500/15 dark:text-rose-300">
                    {categoryText[0]}
                  </span>
                )}
              </p>
              <p className="mt-1 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                <ErrorMessage message={headline} />
              </p>
              {explain && categoryText && (
                <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="font-medium">{t.whyFailed}:</span> {categoryText[1]}
                </p>
              )}
            </div>
            <CopyButton text={`${error.name}: ${error.message}`} className="shrink-0" compact />
          </div>
          {error.codeFrame && <CodeFrame {...error.codeFrame} />}
          {wrapped && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted select-none hover:text-slate-800 dark:hover:text-slate-300">
                <ChevronRight className="size-3.5 transition group-open:rotate-90" />
                {t.fullMessage}
              </summary>
              <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                <ErrorMessage message={error.message} />
              </p>
            </details>
          )}
          {error.stack && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted select-none hover:text-slate-800 dark:hover:text-slate-300">
                <ChevronRight className="size-3.5 transition group-open:rotate-90" />
                {t.stackTrace}
              </summary>
              <pre className="scrollbar-thin mt-2 max-h-72 overflow-auto rounded-lg bg-white/70 p-3 font-mono text-xs leading-relaxed text-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
                {/* The project's frames stand out; the runner's and the dependencies' are dimmed (still AA). */}
                {stackFrames(error.stack)?.map((frame, i) => (
                  <span
                    key={i}
                    data-frame={frame.first ? 'first' : frame.internal ? 'internal' : 'own'}
                    className={cx(
                      'block',
                      frame.internal && 'text-subtle',
                      frame.first &&
                        '-mx-1 rounded bg-rose-100 px-1 font-semibold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200',
                    )}
                  >
                    {frame.text}
                  </span>
                )) ?? error.stack}
              </pre>
            </details>
          )}
        </div>
      </div>
      <span className="sr-only">{t.error}</span>
    </section>
  );
}
