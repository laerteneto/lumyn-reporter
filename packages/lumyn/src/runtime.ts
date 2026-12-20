import type { LumynLink, LumynParameter, LumynSeverity, LumynStep, LumynTestMeta } from '@lumyn/schema';

const SEVERITIES = new Set<LumynSeverity>(['blocker', 'critical', 'normal', 'minor', 'trivial']);

/**
 * Runtime API shared by the adapters with no command of their own for it (WebdriverIO, Jest, Vitest): tests call `lumyn.meta()`, `lumyn.step()` and
 * `lumyn.attach()`; each adapter decides how the recorded events reach its reporter.
 */

/** What tests can pass to `lumyn.meta()` (same shape as Cypress' `cy.lumyn()`). */
export interface LumynMetaInput {
  severity?: LumynSeverity;
  owner?: string;
  description?: string;
  issue?: string | string[];
  tms?: string | string[];
  links?: LumynLink[];
  /** Values a data-driven test ran with, e.g. `{ user: 'admin', plan: 'pro' }`. */
  parameters?: Record<string, unknown>;
  epic?: string;
  feature?: string;
  story?: string;
}

/** Steps emit a start and an end event, so the order of steps (and nesting) is the order things happened. */
export type LumynRuntimeEvent =
  | { type: 'meta'; meta: LumynTestMeta }
  | { type: 'step:start'; step: LumynStep }
  | { type: 'step:end'; id: string; state: LumynStep['state']; durationMs: number; error?: string }
  | { type: 'attachment'; name: string; contentType: string; content: string };

const asList = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

function parameterValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((v) => typeof v !== 'object' || v === null)) return value.join(', ');
  return JSON.stringify(value);
}

export function normalizeMeta(input: LumynMetaInput): LumynTestMeta {
  const meta: LumynTestMeta = {};
  if (input.severity) meta.severity = input.severity;
  if (input.owner) meta.owner = input.owner;
  if (input.description) meta.description = input.description;
  if (input.epic) meta.epic = input.epic;
  if (input.feature) meta.feature = input.feature;
  if (input.story) meta.story = input.story;
  const links: LumynLink[] = [
    ...asList(input.issue).map((url) => ({ type: 'issue' as const, url })),
    ...asList(input.tms).map((url) => ({ type: 'tms' as const, url })),
    ...(input.links ?? []),
  ];
  if (links.length > 0) meta.links = links;
  if (input.parameters) {
    meta.parameters = Object.entries(input.parameters).map(([name, value]): LumynParameter => ({
      name,
      value: parameterValue(value),
    }));
  }
  return meta;
}

/** Combines metadata recorded in several calls: later values win, links and parameters accumulate. */
export function mergeMeta(base: LumynTestMeta, next: LumynTestMeta): LumynTestMeta {
  const merged: LumynTestMeta = { ...base, ...next };
  if (base.links || next.links) {
    // The same link recorded again (e.g. by every retry of a test) is kept once.
    const byKey = new Map([...(base.links ?? []), ...(next.links ?? [])].map((l) => [`${l.type} ${l.url}`, l]));
    merged.links = [...byKey.values()];
  }
  if (base.parameters || next.parameters) {
    const byName = new Map([...(base.parameters ?? []), ...(next.parameters ?? [])].map((p) => [p.name, p]));
    merged.parameters = [...byName.values()];
  }
  return merged;
}

export interface LumynRuntimeApi {
  /** Adds metadata to the current test: severity, owner, description, links, parameters, epic › feature › story. */
  meta(input: LumynMetaInput): void;
  /** Runs `fn` as a named step (nested steps are indented in the report). Returns what `fn` returns. */
  step<T>(title: string, fn: () => T): T;
  /** Attaches text or JSON (objects) to the current test. */
  attach(name: string, content: unknown, contentType?: string): void;
}

const MAX_ATTACHMENT = 1_000_000;

/** Creates the runtime API; `emit` delivers each event to the adapter's channel. */
export function createRuntimeApi(emit: (event: LumynRuntimeEvent) => void): LumynRuntimeApi {
  let depth = 0;
  let counter = 0;

  return {
    meta(input) {
      emit({ type: 'meta', meta: normalizeMeta(input) });
    },

    step<T>(title: string, fn: () => T): T {
      const step: LumynStep = {
        id: `lumyn-step-${Date.now()}-${counter++}`,
        name: 'step',
        message: title,
        state: 'pending',
        kind: depth === 0 ? 'parent' : 'child',
        depth: depth > 0 ? depth : undefined,
        startedAt: Date.now(),
      };
      const finish = (error?: unknown) => {
        depth -= 1;
        emit({
          type: 'step:end',
          id: step.id,
          state: error === undefined ? 'passed' : 'failed',
          durationMs: Date.now() - step.startedAt,
          error: error === undefined ? undefined : error instanceof Error ? error.message : String(error),
        });
      };
      emit({ type: 'step:start', step });
      depth += 1;
      let result: T;
      try {
        result = fn();
      } catch (error) {
        finish(error ?? new Error('Step failed'));
        throw error;
      }
      if (result && typeof (result as { then?: unknown }).then === 'function') {
        return (result as unknown as Promise<unknown>).then(
          (value) => {
            finish();
            return value;
          },
          (error: unknown) => {
            finish(error ?? new Error('Step failed'));
            throw error;
          },
        ) as T;
      }
      finish();
      return result;
    },

    attach(name, content, contentType) {
      const isText = typeof content === 'string';
      const text = isText ? (content as string) : JSON.stringify(content, null, 2);
      emit({
        type: 'attachment',
        name,
        contentType: contentType ?? (isText ? 'text/plain' : 'application/json'),
        content: (text ?? String(content)).slice(0, MAX_ATTACHMENT),
      });
    },
  };
}

/** Turns recorded events into metadata, ordered steps and attachments contents. */
export function collectRuntimeEvents(events: LumynRuntimeEvent[]) {
  let meta: LumynTestMeta = {};
  const steps: LumynStep[] = [];
  const attachments: Array<{ name: string; contentType: string; content: string }> = [];
  const byId = new Map<string, LumynStep>();
  for (const event of events) {
    if (event.type === 'meta') meta = mergeMeta(meta, event.meta);
    else if (event.type === 'step:start') {
      const step = { ...event.step };
      steps.push(step);
      byId.set(step.id, step);
    } else if (event.type === 'step:end') {
      const step = byId.get(event.id);
      if (!step) continue;
      step.state = event.state;
      step.durationMs = event.durationMs;
      if (event.error) step.error = event.error;
    } else attachments.push({ name: event.name, contentType: event.contentType, content: event.content });
  }
  return { meta, steps, attachments };
}

/**
 * Lumyn metadata from framework annotations (Playwright `annotation`, Vitest `annotate`):
 * `{ type: 'severity' | 'owner' | 'description' | 'issue' | 'tms' | 'link' | 'epic' | 'feature' | 'story', description }`
 * and `{ type: 'parameter', description: 'name=value' }` for data-driven tests. Other types are ignored.
 */
export function metaFromAnnotations(annotations: Array<{ type: string; description?: string }>): LumynTestMeta {
  const meta: LumynTestMeta = {};
  const links: LumynLink[] = [];
  const parameters: LumynParameter[] = [];
  for (const { type, description } of annotations) {
    if (!description) continue;
    const kind = type.toLowerCase();
    if (kind === 'severity' && SEVERITIES.has(description.toLowerCase() as LumynSeverity)) {
      meta.severity = description.toLowerCase() as LumynSeverity;
    } else if (kind === 'owner') meta.owner = description;
    else if (kind === 'description') meta.description = description;
    else if (kind === 'issue' || kind === 'tms' || kind === 'link') links.push({ type: kind, url: description });
    else if (kind === 'epic' || kind === 'feature' || kind === 'story') meta[kind] = description;
    else if (kind === 'parameter') {
      const separator = description.search(/[=:]/);
      parameters.push(
        separator > 0
          ? { name: description.slice(0, separator).trim(), value: description.slice(separator + 1).trim() }
          : { name: description, value: '' },
      );
    }
  }
  if (links.length > 0) meta.links = links;
  if (parameters.length > 0) meta.parameters = parameters;
  return meta;
}
