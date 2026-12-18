import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LumynAttempt, LumynStep } from '@lumyn/schema';
import {
  ArrowLeftRight,
  Camera,
  CirclePlay,
  CheckCircle2,
  CircleDashed,
  Globe,
  ListChecks,
  Terminal,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../i18n';
import {
  activeItem,
  buildTimeline,
  itemMoment,
  timelineCounts,
  type TimelineItem,
  type TimelineKind,
} from '../timeline';
import { assetUrl, cx, formatDuration } from '../utils';
import { CopyButton } from './CopyButton';
import { RichText } from './RichText';

function StepIcon({ state }: { state: LumynStep['state'] }) {
  switch (state) {
    case 'passed':
      return <CheckCircle2 className="size-4 text-emerald-600" />;
    case 'failed':
      return <XCircle className="size-4 text-rose-500" />;
    case 'warned':
      return <TriangleAlert className="size-4 text-amber-600" />;
    default:
      return <CircleDashed className="size-4 text-subtle" />;
  }
}

interface Group {
  hook?: string;
  items: TimelineItem[];
}

function groupByHook(items: TimelineItem[]): Group[] {
  const groups: Group[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.hook === item.hook) last.items.push(item);
    else groups.push({ hook: item.hook, items: [item] });
  }
  return groups;
}

const KINDS: TimelineKind[] = ['step', 'request', 'console', 'screenshot'];
const ROW =
  'group flex items-start gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-b-0 dark:border-slate-800/80';
const BADGE = 'mr-2 inline-block rounded px-1.5 py-px font-mono text-[11px] font-semibold uppercase';
/** The row the replay is at, and the row a link pointed to. */
const ACTIVE = 'shadow-[inset_3px_0_0_#7c3aed]';
const LINKED = 'ring-2 ring-violet-400 ring-inset';

/** What every row can carry besides its content. */
interface RowExtras {
  /** Buttons shown at the end of the row (go to this moment of the replay, copy a link). */
  actions?: ReactNode;
  active?: boolean;
  linked?: boolean;
}

const offsetLabel = (ms?: number) => (ms !== undefined ? `+${formatDuration(ms)}` : '');

function StepRow({
  item,
  number,
  actions,
  active,
  linked,
}: { item: Extract<TimelineItem, { kind: 'step' }>; number?: number } & RowExtras) {
  const { t } = useI18n();
  const { step } = item;
  const system = step.kind === 'system';
  return (
    <li
      data-kind="step"
      data-step={number}
      data-active={active || undefined}
      data-linked={linked || undefined}
      className={cx(
        ROW,
        active && ACTIVE,
        linked && LINKED,
        step.state === 'failed' && 'bg-rose-50 dark:bg-rose-500/10',
        system && 'bg-slate-50/60 dark:bg-slate-900/40',
      )}
      title={offsetLabel(item.offsetMs) || undefined}
    >
      <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-[11px] text-subtle tabular-nums">
        {number ?? ''}
      </span>
      <span className="pt-0.5">
        {system ? <Globe className="size-4 text-subtle" /> : <StepIcon state={step.state} />}
        {step.state === 'failed' && <span className="sr-only">{t.status.failed}: </span>}
      </span>
      <span
        className={cx('min-w-0 flex-1', step.kind === 'child' && 'pl-4')}
        style={step.depth ? { marginLeft: step.depth * 16 } : undefined}
      >
        <span
          className={cx(
            BADGE,
            system
              ? 'text-subtle'
              : step.name === 'assert'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                : step.name === 'step'
                  ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
            step.state === 'failed' && 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
          )}
        >
          {step.name}
        </span>
        <RichText
          text={step.message}
          className={cx('break-words', system ? 'text-subtle italic' : 'text-slate-700 dark:text-slate-300')}
        />
        {step.error && step.state === 'failed' && (
          <span className="mt-1 block text-xs text-rose-700 dark:text-rose-400">
            <RichText text={step.error} />
          </span>
        )}
      </span>
      {actions}
      <span className="shrink-0 pt-0.5 text-[11px] text-subtle tabular-nums">
        {step.durationMs != null && step.durationMs > 0 ? formatDuration(step.durationMs) : ''}
      </span>
    </li>
  );
}

/** Host and path of a URL apart, so the path (what changes between requests) stands out. */
function splitUrl(url: string): { host: string; path: string } {
  try {
    const parsed = new URL(url);
    return { host: parsed.origin, path: `${parsed.pathname}${parsed.search}` };
  } catch {
    return { host: '', path: url };
  }
}

function RequestRow({ item, actions, active }: { item: Extract<TimelineItem, { kind: 'request' }> } & RowExtras) {
  const { t } = useI18n();
  const { request } = item;
  // No status: the request failed without an answer, or the test ended before the answer came.
  const failed = request.error !== undefined || (request.status ?? 0) >= 400;
  const waiting = request.status === undefined && request.error === undefined;
  const { host, path } = splitUrl(request.url);
  return (
    <li
      data-kind="request"
      data-active={active || undefined}
      className={cx(
        ROW,
        active && ACTIVE,
        failed ? 'bg-rose-50/60 dark:bg-rose-500/5' : 'bg-slate-50/60 dark:bg-slate-900/40',
      )}
      title={offsetLabel(item.offsetMs) || undefined}
    >
      <span className="w-6 shrink-0" />
      <span className="pt-0.5">
        <ArrowLeftRight className={cx('size-4', failed ? 'text-rose-500' : 'text-sky-600')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx(BADGE, 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300')}>
          {request.method}
        </span>
        <span
          className={cx(
            BADGE,
            failed
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
              : waiting
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
          )}
          title={waiting ? t.requestNoAnswerHint : undefined}
        >
          {request.status ?? (waiting ? t.requestNoAnswer : t.requestFailed)}
        </span>
        <span className="font-mono text-xs break-all">
          <span className="text-subtle">{host}</span>
          <span className="text-slate-700 dark:text-slate-300">{path}</span>
        </span>
        {request.stubbed && (
          <span
            className="ml-2 rounded bg-slate-100 px-1.5 py-px text-[11px] text-muted dark:bg-slate-800"
            title={t.requestStubbedHint}
          >
            {t.requestStubbed}
          </span>
        )}
        {request.error && (
          <span className="mt-1 block text-xs break-words text-rose-700 dark:text-rose-400">{request.error}</span>
        )}
      </span>
      {actions}
      <span className="shrink-0 pt-0.5 text-[11px] text-subtle tabular-nums">
        {request.durationMs != null && request.durationMs > 0 ? formatDuration(request.durationMs) : ''}
      </span>
    </li>
  );
}

function ConsoleRow({ item, actions, active }: { item: Extract<TimelineItem, { kind: 'console' }> } & RowExtras) {
  const { t } = useI18n();
  const { entry } = item;
  const error = entry.level === 'error';
  return (
    <li
      data-kind="console"
      data-active={active || undefined}
      className={cx(
        ROW,
        active && ACTIVE,
        error ? 'bg-rose-50/60 dark:bg-rose-500/5' : 'bg-amber-50/60 dark:bg-amber-500/5',
      )}
    >
      <span className="w-6 shrink-0" />
      <span className="pt-0.5">
        <Terminal className={cx('size-4', error ? 'text-rose-500' : 'text-amber-600')} />
      </span>
      <span
        className={cx(
          'min-w-0 flex-1 font-mono text-xs',
          error ? 'text-rose-700 dark:text-rose-300' : 'text-amber-800 dark:text-amber-300',
        )}
      >
        <span className={cx(BADGE, error ? 'bg-rose-100 dark:bg-rose-500/20' : 'bg-amber-100 dark:bg-amber-500/20')}>
          {entry.source === 'exception' ? t.exception : `${t.timelineConsole} ${entry.level}`}
        </span>
        <span className="break-words whitespace-pre-wrap">{entry.message}</span>
      </span>
      {actions}
      <span className="shrink-0 pt-0.5 text-[11px] text-subtle tabular-nums">{offsetLabel(item.offsetMs)}</span>
    </li>
  );
}

function ScreenshotRow({
  item,
  onPreview,
  actions,
  active,
}: {
  item: Extract<TimelineItem, { kind: 'screenshot' }>;
  onPreview: (preview: { src: string; caption: string }) => void;
} & RowExtras) {
  const { t } = useI18n();
  const { shot } = item;
  return (
    <li
      data-kind="screenshot"
      data-active={active || undefined}
      className={cx(ROW, active && ACTIVE, 'bg-slate-50/60 dark:bg-slate-900/40')}
    >
      <span className="w-6 shrink-0" />
      <span className="pt-0.5">
        <Camera className="size-4 text-subtle" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx(BADGE, 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
          {t.timelineScreenshot}
        </span>
        <span className="break-words text-slate-700 dark:text-slate-300">{shot.name}</span>
        <button
          onClick={() => onPreview({ src: assetUrl(shot.path), caption: shot.name })}
          className="mt-1.5 block overflow-hidden rounded-lg border border-slate-200 transition hover:border-violet-300 hover:shadow-md dark:border-slate-800"
        >
          <img
            src={assetUrl(shot.path)}
            alt={shot.name}
            loading="lazy"
            className="aspect-video h-24 bg-slate-100 object-cover object-top dark:bg-slate-800"
          />
        </button>
      </span>
      {actions}
      <span className="shrink-0 pt-0.5 text-[11px] text-subtle tabular-nums">{offsetLabel(item.offsetMs)}</span>
    </li>
  );
}

/** Steps, requests, console messages, uncaught exceptions and screenshots of an attempt, in the order they happened. */
export function AttemptTimeline({
  attempt,
  onPreview,
  onSeek,
  replayAt,
  stepLink,
  linkedStep,
}: {
  attempt: LumynAttempt;
  onPreview: (preview: { src: string; caption: string }) => void;
  /** With a replay: shows the moment of an item (epoch millis) in it. */
  onSeek?: (at: number) => void;
  /** The moment the replay is showing (epoch millis): the item it is at gets a mark. */
  replayAt?: number;
  /** Link that opens the report at a step, by its number. */
  stepLink?: (step: number) => string;
  /** The step a link pointed to: scrolled into view and outlined. */
  linkedStep?: number;
}) {
  const { t } = useI18n();
  const items = useMemo(() => buildTimeline(attempt), [attempt]);
  const counts = useMemo(() => timelineCounts(items), [items]);
  const [hidden, setHidden] = useState<ReadonlySet<TimelineKind>>(new Set());
  const active = useMemo(() => activeItem(items, replayAt), [items, replayAt]);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (linkedStep === undefined) return;
    listRef.current?.querySelector(`[data-step="${linkedStep}"]`)?.scrollIntoView({ block: 'center' });
  }, [linkedStep]);

  if (items.length === 0) {
    return <p className="px-1 py-4 text-sm text-muted">{t.noSteps}</p>;
  }
  // Number only real commands (page loads and network events are not numbered).
  const numbers = new Map<string, number>();
  for (const step of attempt.steps) if (step.kind !== 'system') numbers.set(step.id, numbers.size + 1);

  const labels: Record<TimelineKind, string> = {
    step: t.steps,
    request: t.timelineRequests,
    console: t.timelineConsole,
    screenshot: t.screenshots,
  };
  const toggle = (kind: TimelineKind) => {
    const next = new Set(hidden);
    if (!next.delete(kind)) next.add(kind);
    setHidden(next);
  };
  const visible = items.filter((item) => !hidden.has(item.kind));
  // The filter only makes sense when there is more than steps to show.
  const filterable = counts.request + counts.console + counts.screenshot > 0;

  return (
    <div className="space-y-4" data-testid="attempt-timeline" ref={listRef}>
      {filterable && (
        <div className="flex flex-wrap items-center gap-1.5">
          {KINDS.filter((kind) => counts[kind] > 0).map((kind) => (
            <button
              key={kind}
              onClick={() => toggle(kind)}
              aria-pressed={!hidden.has(kind)}
              title={t.timelineFilterHint}
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition',
                hidden.has(kind)
                  ? 'border-slate-200 text-subtle hover:text-slate-600 dark:border-slate-800 dark:hover:text-slate-300'
                  : 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300',
              )}
            >
              {labels[kind]}
              {/* Steps: the numbered ones, like the count next to the section title. */}
              <span className="tabular-nums">{kind === 'step' ? numbers.size : counts[kind]}</span>
            </button>
          ))}
        </div>
      )}
      {visible.length === 0 && <p className="px-1 py-2 text-sm text-muted">{t.timelineEmpty}</p>}
      {groupByHook(visible).map((group, gi) => (
        <div key={gi}>
          <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-semibold tracking-wider text-subtle uppercase">
            <ListChecks className="size-3.5" />
            {group.hook ?? t.testBody}
          </p>
          <ol className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            {group.items.map((item) => {
              const moment = itemMoment(item);
              const number = item.kind === 'step' ? numbers.get(item.step.id) : undefined;
              // Named by step or by moment, so a list of the buttons tells them apart.
              const seekLabel =
                number !== undefined ? t.timelineSeekStep(number) : `${t.timelineSeek} (${offsetLabel(item.offsetMs)})`;
              const extras: RowExtras = {
                active: item.key === active,
                linked: number !== undefined && number === linkedStep,
                actions: (
                  <span className="flex shrink-0 items-center opacity-70 transition group-hover:opacity-100 focus-within:opacity-100">
                    {onSeek && moment !== undefined && (
                      <button
                        onClick={() => onSeek(moment)}
                        title={seekLabel}
                        aria-label={seekLabel}
                        className="rounded-md p-[5px] text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10"
                      >
                        <CirclePlay className="size-3.5" />
                      </button>
                    )}
                    {stepLink && number !== undefined && (
                      <CopyButton text={stepLink(number)} title={t.timelineCopyStepN(number)} iconOnly />
                    )}
                  </span>
                ),
              };
              return item.kind === 'step' ? (
                <StepRow key={item.key} item={item} number={number} {...extras} />
              ) : item.kind === 'request' ? (
                <RequestRow key={item.key} item={item} {...extras} />
              ) : item.kind === 'console' ? (
                <ConsoleRow key={item.key} item={item} {...extras} />
              ) : (
                <ScreenshotRow key={item.key} item={item} onPreview={onPreview} {...extras} />
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
