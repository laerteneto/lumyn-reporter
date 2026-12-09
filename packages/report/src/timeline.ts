import type { LumynAttachment, LumynAttempt, LumynConsoleEntry, LumynRequest, LumynStep } from '@lumyn/schema';

/**
 * The unified timeline of an attempt: its steps with the requests, the console messages, the uncaught exceptions
 * and the screenshots placed between them, in the order they happened.
 */

export type TimelineKind = 'step' | 'request' | 'console' | 'screenshot';

interface Placed {
  /** Hook of the step it belongs to (`before each`…); undefined in the test body. */
  hook?: string;
  /** Ms since the attempt started, when both times are known. */
  offsetMs?: number;
}

export type TimelineItem =
  | ({ kind: 'step'; key: string; step: LumynStep } & Placed)
  | ({ kind: 'request'; key: string; request: LumynRequest } & Placed)
  | ({ kind: 'console'; key: string; entry: LumynConsoleEntry } & Placed)
  | ({ kind: 'screenshot'; key: string; shot: LumynAttachment } & Placed);

type Extra = Exclude<TimelineItem, { kind: 'step' }> & { at?: number };

/**
 * Steps keep their own order. A request, a console message or a screenshot goes after the last step that started before it,
 * so what a step caused shows right below it. Those without a time (some adapters don't record one) go at the end.
 */
export function buildTimeline(attempt: LumynAttempt): TimelineItem[] {
  const offset = (at?: number) =>
    at && attempt.startedAt > 0 && at >= attempt.startedAt ? at - attempt.startedAt : undefined;

  const extras: Extra[] = [
    ...(attempt.requests ?? []).map((request, i): Extra => ({
      kind: 'request',
      key: `request-${i}`,
      request,
      at: request.startedAt || undefined,
    })),
    ...(attempt.console ?? []).map((entry, i): Extra => ({
      kind: 'console',
      key: `console-${i}`,
      entry,
      at: entry.timestamp || undefined,
    })),
    ...attempt.screenshots.map((shot, i): Extra => ({
      kind: 'screenshot',
      key: `screenshot-${i}`,
      shot,
      at: shot.takenAt || undefined,
    })),
  ];
  // Stable sort: at the same millisecond, the order is the one above (request, console, screenshot).
  const timed = extras.filter((extra) => extra.at !== undefined).sort((a, b) => a.at! - b.at!);
  const untimed = extras.filter((extra) => extra.at === undefined);

  const items: TimelineItem[] = [];
  let hook = attempt.steps[0]?.hook;
  let next = 0;
  const place = ({ at, ...extra }: Extra) => items.push({ ...extra, hook, offsetMs: offset(at) });

  for (const step of attempt.steps) {
    while (next < timed.length && timed[next].at! < step.startedAt) place(timed[next++]);
    hook = step.hook;
    items.push({ kind: 'step', key: `step-${step.id}`, step, hook, offsetMs: offset(step.startedAt) });
  }
  while (next < timed.length) place(timed[next++]);
  untimed.forEach(place);
  return items;
}

/** How many items of each kind the timeline has (system steps such as page loads count as steps). */
export function timelineCounts(items: TimelineItem[]): Record<TimelineKind, number> {
  const counts: Record<TimelineKind, number> = { step: 0, request: 0, console: 0, screenshot: 0 };
  for (const item of items) counts[item.kind] += 1;
  return counts;
}
