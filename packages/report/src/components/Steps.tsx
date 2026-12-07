import type { LumynStep } from '@lumyn/schema';
import { CheckCircle2, CircleDashed, Globe, ListChecks, TriangleAlert, XCircle } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, formatDuration } from '../utils';
import { RichText } from './RichText';

function StepIcon({ state }: { state: LumynStep['state'] }) {
  switch (state) {
    case 'passed':
      return <CheckCircle2 className="size-4 text-emerald-500" />;
    case 'failed':
      return <XCircle className="size-4 text-rose-500" />;
    case 'warned':
      return <TriangleAlert className="size-4 text-amber-500" />;
    default:
      return <CircleDashed className="size-4 text-slate-400" />;
  }
}

interface Group {
  hook?: string;
  steps: LumynStep[];
}

function groupByHook(steps: LumynStep[]): Group[] {
  const groups: Group[] = [];
  for (const step of steps) {
    const last = groups[groups.length - 1];
    if (last && last.hook === step.hook) last.steps.push(step);
    else groups.push({ hook: step.hook, steps: [step] });
  }
  return groups;
}

export function Steps({ steps, startedAt }: { steps: LumynStep[]; startedAt: number }) {
  const { t } = useI18n();
  if (steps.length === 0) {
    return <p className="px-1 py-4 text-sm text-slate-500">{t.noSteps}</p>;
  }
  // Number only real commands (page loads and network events are not numbered).
  const numbers = new Map<string, number>();
  for (const step of steps) if (step.kind !== 'system') numbers.set(step.id, numbers.size + 1);
  return (
    <div className="space-y-4">
      {groupByHook(steps).map((group, gi) => (
        <div key={gi}>
          <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            <ListChecks className="size-3.5" />
            {group.hook ?? t.testBody}
          </p>
          <ol className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            {group.steps.map((step) => {
              const system = step.kind === 'system';
              const offset = startedAt > 0 ? step.startedAt - startedAt : undefined;
              return (
                <li
                  key={step.id}
                  className={cx(
                    'group flex items-start gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0 dark:border-slate-800/80',
                    step.state === 'failed' && 'bg-rose-50 dark:bg-rose-500/10',
                    system && 'bg-slate-50/60 dark:bg-slate-900/40',
                  )}
                  title={offset !== undefined && offset >= 0 ? `+${formatDuration(offset)}` : undefined}
                >
                  <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                    {numbers.get(step.id) ?? ''}
                  </span>
                  <span className="pt-0.5">
                    {system ? <Globe className="size-4 text-slate-400" /> : <StepIcon state={step.state} />}
                  </span>
                  <span
                    className={cx('min-w-0 flex-1', step.kind === 'child' && 'pl-4')}
                    style={step.depth ? { marginLeft: step.depth * 16 } : undefined}
                  >
                    <span
                      className={cx(
                        'mr-2 inline-block rounded px-1.5 py-px font-mono text-[11px] font-semibold uppercase',
                        system
                          ? 'text-slate-400'
                          : step.name === 'assert'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                            : step.name === 'step'
                              ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                        step.state === 'failed' && 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
                      )}
                    >
                      {step.name}
                    </span>
                    <RichText
                      text={step.message}
                      className={cx(
                        'break-words',
                        system ? 'text-slate-400 italic' : 'text-slate-700 dark:text-slate-300',
                      )}
                    />
                    {step.error && step.state === 'failed' && (
                      <span className="mt-1 block text-xs text-rose-600 dark:text-rose-400">
                        <RichText text={step.error} />
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 pt-0.5 text-[11px] text-slate-400 tabular-nums">
                    {step.durationMs != null && step.durationMs > 0 ? formatDuration(step.durationMs) : ''}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
