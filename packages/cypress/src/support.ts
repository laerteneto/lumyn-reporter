/// <reference types="cypress" />
/**
 * Lumyn, browser side. Import it from your support file:
 *
 *   // cypress/support/e2e.js
 *   import '@lumyn/cypress/support'
 *
 * Listens to Cypress events (Command Log, test lifecycle, app console, uncaught exceptions)
 * and sends one message per test attempt to the collector started by the Node plugin.
 */
import type {
  LumynConsoleEntry,
  LumynError,
  LumynLink,
  LumynRequest,
  LumynSeverity,
  LumynStep,
  LumynStepState,
  LumynTestMeta,
} from '@lumyn/core';
import recorderSource from 'virtual:rrweb-record';
import {
  PORT_KEY,
  REPLAY_KEY,
  TOKEN_KEY,
  type CollectorMessage,
  type RecordedEvent,
  type ReplayMode,
} from './shared/protocol';

const MAX_TEXT = 2000;
const MAX_STEPS = 2000;
const MAX_CONSOLE = 300;
const MAX_REQUESTS = 300;
const MAX_URL = 500;
const MAX_ATTACHMENT = 1_000_000;
/** Limits of one recording. A page that changes all the time could otherwise fill the memory of the browser. */
const MAX_REPLAY_EVENTS = 50_000;
const MAX_REPLAY_CHARS = 25_000_000;

interface AttemptBuffer {
  testId: string;
  titlePath: string[];
  attempt: number;
  startedAt: number;
  steps: LumynStep[];
  stepIndex: Map<string, LumynStep>;
  console: LumynConsoleEntry[];
  /** Request logs of the Command Log, by log id: the last attributes seen and the live log. */
  requests: Map<string, TrackedRequest>;
  /** Recording of the page (rrweb events) since the attempt started. */
  replay: RecordedEvent[];
  /** Time of the last recorded event, so that a clock set back never puts an event before the previous one. */
  replayAt: number;
  location?: { file: string; line?: number; column?: number };
  meta: LumynTestMeta;
  attachments: Array<{ name: string; contentType: string; content: string }>;
}

let current: AttemptBuffer | undefined;
let warnedMissingPort = false;

function truncate(text: unknown, max = MAX_TEXT): string {
  const str = typeof text === 'string' ? text : text == null ? '' : String(text);
  return str.length > max ? `${str.slice(0, max)}… (+${str.length - max} chars)` : str;
}

function readPort(): number | undefined {
  // Values set in `config.expose` by the plugin are read with `Cypress.expose()` (Cypress 16+).
  try {
    const value = (Cypress as unknown as { expose: (key: string) => unknown }).expose(PORT_KEY);
    return value ? Number(value) : undefined;
  } catch {
    return undefined;
  }
}

/** The token the collector asks for, made by the plugin for this run. */
function readToken(): string | undefined {
  try {
    const value = (Cypress as unknown as { expose: (key: string) => unknown }).expose(TOKEN_KEY);
    return typeof value === 'string' && value ? value : undefined;
  } catch {
    return undefined;
  }
}

function send(message: CollectorMessage): void {
  const port = readPort();
  const token = readToken();
  if (!port || !token) {
    if (!warnedMissingPort) {
      warnedMissingPort = true;

      console.warn(
        '[lumyn] Collector port not found. Did you register the plugin in setupNodeEvents? ' +
          'See the @lumyn/cypress README.',
      );
    }
    return;
  }
  try {
    // Synchronous on purpose: guarantees the data reaches Node before Cypress moves to the next spec.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `http://127.0.0.1:${port}/event/${token}`, false);
    xhr.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');
    xhr.send(JSON.stringify(message));
  } catch (error) {
    console.warn('[lumyn] Failed to send test data', error);
  }
}

function formatArg(arg: unknown): string {
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
  if (typeof arg === 'string') return arg;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

function pushConsole(entry: LumynConsoleEntry): void {
  if (!current || current.console.length >= MAX_CONSOLE) return;
  current.console.push(entry);
}

function mapState(state: unknown): LumynStepState {
  switch (state) {
    case 'passed':
    case 'failed':
    case 'warned':
      return state;
    default:
      return 'pending';
  }
}

interface LogAttrs {
  id: string;
  name?: string;
  displayName?: string;
  message?: unknown;
  state?: string;
  type?: string;
  instrument?: string;
  event?: boolean;
  url?: string;
  err?: { message?: string };
  /** Depth inside Cypress log groups (cy.within, cy.session, cy.lumynStep…). */
  groupLevel?: number;
  // Request logs (`name: 'request'`): what Cypress shows for each fetch or XHR call of the application.
  method?: string;
  wallClockStartedAt?: string;
  consoleProps?: { props?: Record<string, unknown> };
  renderProps?: { message?: string; wentToOrigin?: boolean; interceptions?: Array<{ type?: string }> };
}

/** The log object Cypress passes along with `log:added`: its attributes keep changing after the event. */
interface LiveLog {
  toJSON?: () => LogAttrs;
}

/** Name of the hook currently running (`before each`, `after all`…), or undefined inside the test body. */
function currentHookName(): string | undefined {
  try {
    const runnable = (Cypress as unknown as { state: (key: string) => any }).state('runnable');
    if (runnable?.type !== 'hook') return undefined;
    if (runnable.hookName) return String(runnable.hookName);
    const match = /^"(.+?)" hook/.exec(String(runnable.title ?? ''));
    return match?.[1];
  } catch {
    return undefined;
  }
}

function isCollectorRequest(attrs: LogAttrs): boolean {
  const port = readPort();
  return !!port && !!attrs.url && attrs.url.includes(`127.0.0.1:${port}`);
}

/**
 * Requests of the application show up in the Command Log as `request` events. They are kept apart from the steps.
 * Returns true when the log is one of them.
 */
function trackRequest(attrs: LogAttrs, isNew: boolean, log?: LiveLog): boolean {
  if (attrs.instrument !== 'command' || attrs.name !== 'request' || !attrs.event) return false;
  if (isCollectorRequest(attrs)) return true;
  const known = current?.requests.get(attrs.id);
  if (known) {
    known.attrs = attrs;
    if (attrs.state !== 'pending' && !known.changedAt) known.changedAt = Date.now();
  } else if (isNew && current && current.requests.size < MAX_REQUESTS) {
    // Only `log:added` starts a request: a late `log:changed` of the previous test must not create one here.
    current.requests.set(attrs.id, { attrs, log, seenAt: Date.now() });
  } else if (!isNew) {
    lateAnswer(attrs);
  }
  return true;
}

/** Where a request that was still open went: the attempt already sent, and its place in that attempt's list. */
interface OpenRequest {
  tracked: TrackedRequest;
  spec: string;
  titlePath: string[];
  attempt: number;
  index: number;
}

/** Requests sent without an answer, by log id. Cypress often reports the answer after the attempt is over. */
const openRequests = new Map<string, OpenRequest>();

function lateAnswer(attrs: LogAttrs): void {
  const open = openRequests.get(attrs.id);
  if (!open || attrs.state === 'pending') return;
  open.tracked.attrs = attrs;
  // The log is closed now, with or without an answer: when the next test starts, Cypress closes the requests still
  // open and ignores what arrives for them afterwards.
  openRequests.delete(attrs.id);
  // No `changedAt`: when the answer really came is unknown by now, so the request gets no duration.
  const request = toRequest(open.tracked);
  if (request.status === undefined && request.error === undefined) return;
  const { spec, titlePath, attempt, index } = open;
  send({ type: 'request:update', spec, titlePath, attempt, index, request });
}

interface TrackedRequest {
  attrs: LogAttrs;
  log?: LiveLog;
  /** When `log:added` arrived. */
  seenAt: number;
  /** When the first `log:changed` with an answer (or a failure) arrived. */
  changedAt?: number;
}

function toRequest({ attrs, log, seenAt, changedAt }: TrackedRequest): LumynRequest {
  // Cypress sends `log:changed` late, sometimes after the test is over: read the log itself for the final state.
  let latest = attrs;
  try {
    latest = log?.toJSON?.() ?? attrs;
  } catch {
    // Keep the last attributes an event gave us.
  }
  const props = latest.consoleProps?.props ?? {};
  const status = Number(props['Response Status Code']) || undefined;
  const started = latest.wallClockStartedAt ? new Date(latest.wallClockStartedAt).getTime() : NaN;
  const startedAt = Number.isFinite(started) ? started : seenAt;
  const failure = latest.err?.message ?? (typeof props.Error === 'string' ? props.Error : undefined);
  const render = latest.renderProps;
  const stubbed = render?.wentToOrigin === false || !!render?.interceptions?.some((i) => i.type === 'stub');
  return {
    method: String(latest.method ?? props.Method ?? 'GET').toUpperCase(),
    url: truncate(latest.url ?? props.URL, MAX_URL),
    type: latest.displayName || (typeof props['Resource Type'] === 'string' ? props['Resource Type'] : undefined),
    status,
    startedAt,
    // The log's own timestamps move when the test ends, so the time comes from when the change was reported.
    durationMs: changedAt ? Math.max(0, changedAt - startedAt) : undefined,
    error: !status && (failure || latest.state === 'failed') ? truncate(failure ?? 'The request failed') : undefined,
    stubbed: stubbed || undefined,
  };
}

function upsertStep(attrs: LogAttrs, isNew: boolean): void {
  if (!current || attrs.instrument !== 'command') return;
  if (isCollectorRequest(attrs)) return;
  const existing = current.stepIndex.get(attrs.id);
  const now = Date.now();
  const state = mapState(attrs.state);

  if (!existing) {
    if (!isNew && !attrs.name) return;
    if (current.steps.length >= MAX_STEPS) return;
    const step: LumynStep = {
      id: attrs.id,
      name: attrs.displayName || attrs.name || 'command',
      message: truncate(attrs.message),
      state,
      kind: attrs.event ? 'system' : attrs.type === 'child' ? 'child' : 'parent',
      hook: currentHookName(),
      depth: attrs.groupLevel && attrs.groupLevel > 0 ? attrs.groupLevel : undefined,
      startedAt: now,
      url: attrs.url,
      error: attrs.err?.message ? truncate(attrs.err.message) : undefined,
    };
    if (state !== 'pending') step.durationMs = 0;
    current.steps.push(step);
    current.stepIndex.set(attrs.id, step);
    return;
  }

  existing.message = truncate(attrs.message ?? existing.message);
  if (existing.state === 'pending' && state !== 'pending') {
    existing.durationMs = now - existing.startedAt;
  }
  existing.state = state;
  if (attrs.url) existing.url = attrs.url;
  if (attrs.err?.message) existing.error = truncate(attrs.err.message);
}

interface CypressError {
  name?: string;
  message?: string;
  stack?: string;
  codeFrame?: {
    frame?: string;
    line?: number;
    column?: number;
    language?: string;
    relativeFile?: string;
    originalFile?: string;
  };
}

function serializeError(err: CypressError | undefined): LumynError | undefined {
  if (!err) return undefined;
  const codeFrame = err.codeFrame;
  return {
    name: err.name || 'Error',
    message: truncate(err.message, 10_000),
    stack: err.stack ? truncate(err.stack, 10_000) : undefined,
    codeFrame:
      codeFrame?.frame && codeFrame.line != null
        ? {
            frame: codeFrame.frame,
            file: codeFrame.relativeFile || codeFrame.originalFile || '',
            line: codeFrame.line,
            column: codeFrame.column ?? 0,
            language: codeFrame.language,
          }
        : undefined,
  };
}

interface TestAttrs {
  id: string;
  title: string;
  state?: string;
  duration?: number;
  currentRetry?: number;
  body?: string;
  err?: CypressError;
  wallClockStartedAt?: string | Date;
  invocationDetails?: { relativeFile?: string; line?: number; column?: number };
}

interface MochaRunnable {
  titlePath(): string[];
  currentRetry?(): number;
  invocationDetails?: { relativeFile?: string; line?: number; column?: number };
}

function locationOf(details: TestAttrs['invocationDetails']) {
  return details?.relativeFile ? { file: details.relativeFile, line: details.line, column: details.column } : undefined;
}

function attemptOf(attrs: TestAttrs, runnable: MochaRunnable): number {
  if (typeof attrs.currentRetry === 'number') return attrs.currentRetry;
  if (typeof runnable.currentRetry === 'function') return runnable.currentRetry();
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Replay: rrweb records the page of the application, and the recording of a failed attempt goes to the report.
// ---------------------------------------------------------------------------------------------------------------

function replayMode(): ReplayMode {
  try {
    const value = (Cypress as unknown as { expose: (key: string) => unknown }).expose(REPLAY_KEY);
    return value === 'always' || value === 'off' ? value : 'on-failure';
  } catch {
    return 'on-failure';
  }
}

interface Recorder {
  record: ((options: Record<string, unknown>) => unknown) & { takeFullSnapshot?: (isCheckout?: boolean) => void };
}

/** The window being recorded and its recorder. A new page (visit, reload, navigation) gets a new one. */
let recording: { win: Window; recorder: Recorder } | undefined;
let warnedRecorder = false;

function pushReplayEvent(event: RecordedEvent): void {
  if (!current || current.replay.length >= MAX_REPLAY_EVENTS) return;
  // rrweb stamps the event with the clock of the page, which a test may replace (`cy.clock()` before `cy.visit()`
  // freezes it at 0). The time is taken here instead, from the clock of this window, like the steps, the console
  // and the requests: `cy.clock()` leaves it alone, and rrweb calls `emit` as soon as the event happens.
  current.replayAt = Math.max(current.replayAt, Date.now());
  current.replay.push({ ...event, timestamp: current.replayAt });
}

function startRecording(win: Window): void {
  if (replayMode() === 'off') return;
  try {
    // The recorder must run inside the page it records. It is evaluated there and its global is removed at once,
    // so the application never sees it.
    const page = win as unknown as { eval: (code: string) => unknown; rrwebRecord?: Recorder };
    (0, page.eval)(recorderSource);
    const recorder = page.rrwebRecord;
    delete page.rrwebRecord;
    if (!recorder) return;
    recording = { win, recorder };
    recorder.record({
      // Only the page being recorded now: one left behind by the previous test may still send events.
      emit: (event: RecordedEvent) => {
        if (recording?.win === win) pushReplayEvent(event);
      },
      // Start as soon as the HTML is parsed: waiting for `load` would miss what happens while images come in.
      recordAfter: 'DOMContentLoaded',
      maskInputOptions: { password: true },
      // Canvas content and fonts make recordings much heavier.
      recordCanvas: false,
      collectFonts: false,
    });
  } catch (error) {
    // For example a Content Security Policy that forbids `eval`. The test must go on without the recording.
    if (!warnedRecorder) {
      warnedRecorder = true;
      console.warn('[lumyn] The page could not be recorded for the replay:', error);
    }
  }
}

/**
 * What to do with the page that is open when an attempt starts. By default Cypress clears the page before each test
 * (`testIsolation`), so its recording ends there: showing the previous test at the start of this one would mislead.
 * When the page stays open from one test to the next (`testIsolation: false`), the attempt needs a snapshot of the
 * whole page to start from, and asks the recorder for a fresh one.
 */
function snapshotOpenPage(): void {
  if (!recording) return;
  try {
    const kept = (Cypress.config as unknown as (key: string) => unknown)('testIsolation') === false;
    const open = (Cypress as unknown as { state: (key: string) => unknown }).state('window');
    if (kept && open === recording.win && recording.win.document?.documentElement?.isConnected) {
      recording.recorder.record.takeFullSnapshot?.(true);
    } else {
      recording = undefined;
    }
  } catch {
    recording = undefined;
  }
}

/** The recording to send with an attempt, cut to the size limit. A recording without events is not sent. */
function replayOf(
  events: RecordedEvent[],
  failed: boolean,
): { events: RecordedEvent[]; truncated?: boolean } | undefined {
  const mode = replayMode();
  if (events.length === 0 || mode === 'off' || (mode === 'on-failure' && !failed)) return undefined;
  let kept = events;
  let truncated = events.length >= MAX_REPLAY_EVENTS;
  // Halve until it fits: the start of the recording has the snapshot the player needs.
  while (kept.length > 1 && JSON.stringify(kept).length > MAX_REPLAY_CHARS) {
    kept = kept.slice(0, Math.ceil(kept.length / 2));
    truncated = true;
  }
  return { events: kept, truncated: truncated || undefined };
}

const on = Cypress.on.bind(Cypress) as (event: string, fn: (...args: any[]) => unknown) => void;

on('test:before:run', (attrs: TestAttrs, runnable: MochaRunnable) => {
  const titlePath = runnable.titlePath();
  const attempt = attemptOf(attrs, runnable);
  current = {
    testId: attrs.id,
    titlePath,
    attempt,
    startedAt: Date.now(),
    steps: [],
    stepIndex: new Map(),
    console: [],
    requests: new Map(),
    replay: [],
    replayAt: 0,
    location: locationOf(attrs.invocationDetails) ?? locationOf(runnable.invocationDetails),
    meta: {},
    attachments: [],
  };
  snapshotOpenPage();
});

on('log:added', (attrs: LogAttrs, log?: LiveLog) => {
  if (!trackRequest(attrs, true, log)) upsertStep(attrs, true);
});
on('log:changed', (attrs: LogAttrs) => {
  if (!trackRequest(attrs, false)) upsertStep(attrs, false);
});

on('window:before:load', (win: Window & { console: Console }) => {
  startRecording(win);
  const levels = ['error', 'warn'] as const;
  for (const level of levels) {
    const original = win.console[level];
    win.console[level] = (...args: unknown[]) => {
      pushConsole({
        level,
        source: 'app',
        message: truncate(args.map(formatArg).join(' ')),
        timestamp: Date.now(),
      });
      return original.apply(win.console, args);
    };
  }
});

on('uncaught:exception', (err: Error) => {
  pushConsole({
    level: 'error',
    source: 'exception',
    message: truncate(`${err.name}: ${err.message}`),
    stack: err.stack ? truncate(err.stack) : undefined,
    timestamp: Date.now(),
  });
  // Returning undefined keeps Cypress' default behavior (the test fails).
  return undefined;
});

on('test:after:run', (attrs: TestAttrs, runnable: MochaRunnable) => {
  const titlePath = runnable.titlePath();
  const attempt = attemptOf(attrs, runnable);
  const buffer = current && current.testId === attrs.id && current.attempt === attempt ? current : undefined;

  const startedAt = attrs.wallClockStartedAt
    ? new Date(attrs.wallClockStartedAt).getTime()
    : (buffer?.startedAt ?? Date.now());

  // Steps still running when the attempt ended (e.g. a cy.lumynStep interrupted by a failure) take its outcome.
  for (const step of buffer?.steps ?? []) {
    if (step.state === 'pending') {
      step.state = attrs.state === 'failed' ? 'failed' : 'passed';
      step.durationMs = Date.now() - step.startedAt;
    }
  }

  const tracked = buffer ? [...buffer.requests] : [];
  const requests = tracked.map(([, request]) => toRequest(request));
  requests.forEach((request, index) => {
    if (request.status !== undefined || request.error !== undefined) return;
    // Still open: remember where it went, so a late answer can complete it.
    if (openRequests.size >= MAX_REQUESTS) openRequests.delete(openRequests.keys().next().value!);
    const [id, open] = tracked[index];
    openRequests.set(id, { tracked: open, spec: Cypress.spec.relative, titlePath, attempt, index });
  });

  send({
    type: 'test:end',
    spec: Cypress.spec.relative,
    titlePath,
    title: attrs.title,
    attempt,
    state: attrs.state ?? 'failed',
    startedAt,
    durationMs: attrs.duration ?? Date.now() - startedAt,
    error: serializeError(attrs.err),
    steps: buffer?.steps ?? [],
    console: buffer?.console ?? [],
    requests,
    body: attrs.body,
    location: locationOf(attrs.invocationDetails) ?? buffer?.location ?? locationOf(runnable.invocationDetails),
    meta: buffer && Object.keys(buffer.meta).length > 0 ? buffer.meta : undefined,
    attachments: buffer && buffer.attachments.length > 0 ? buffer.attachments : undefined,
    replay: buffer ? replayOf(buffer.replay, attrs.state === 'failed') : undefined,
  });

  if (buffer === current) current = undefined;
});

// ---------------------------------------------------------------------------------------------------------------
// Public API: custom commands available in every spec.
// ---------------------------------------------------------------------------------------------------------------

/** Options of `cy.lumyn()`. `issue` / `tms` accept one URL or a list. */
export interface LumynCommandMeta {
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

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      /**
       * Adds Lumyn metadata to the current test: severity, owner, description, links, parameters and
       * epic / feature / story.
       */
      lumyn(meta: LumynCommandMeta): Chainable<void>;
      /**
       * Groups the commands run inside `fn` under a named step, in the Lumyn report and in the Cypress Command Log.
       * @example cy.lumynStep('Add two products', () => { cy.get('.add').first().click() })
       */
      lumynStep(title: string, fn: () => void): Chainable<void>;
      /**
       * Attaches text or JSON to the current test in the Lumyn report.
       * Objects are saved as JSON. Default content type: `text/plain` (or `application/json` for objects).
       */
      lumynAttach(name: string, content: unknown, contentType?: string): Chainable<void>;
    }
  }
}

const asList = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

Cypress.Commands.add('lumyn', (meta: LumynCommandMeta) => {
  if (!current) return;
  const target = current.meta;
  if (meta.severity) target.severity = meta.severity;
  if (meta.owner) target.owner = meta.owner;
  if (meta.description) target.description = meta.description;
  const links: LumynLink[] = [
    ...asList(meta.issue).map((url) => ({ type: 'issue' as const, url })),
    ...asList(meta.tms).map((url) => ({ type: 'tms' as const, url })),
    ...(meta.links ?? []),
  ];
  if (links.length > 0) target.links = [...(target.links ?? []), ...links];
  if (meta.parameters) {
    const parameters = Object.entries(meta.parameters).map(([name, value]) => ({
      name,
      // Readable for everyone: lists of simple values become "a, b", anything else is JSON.
      value:
        typeof value === 'string'
          ? value
          : Array.isArray(value) && value.every((v) => typeof v !== 'object' || v === null)
            ? value.join(', ')
            : JSON.stringify(value),
    }));
    const byName = new Map((target.parameters ?? []).map((p) => [p.name, p]));
    for (const parameter of parameters) byName.set(parameter.name, parameter);
    target.parameters = [...byName.values()];
  }
  if (meta.epic) target.epic = meta.epic;
  if (meta.feature) target.feature = meta.feature;
  if (meta.story) target.story = meta.story;
});

Cypress.Commands.add('lumynStep', (title: string, fn: () => void) => {
  // A Command Log group: commands queued by `fn` are nested under it (they get `groupLevel` > 0).
  const log = Cypress.log({
    name: 'step',
    displayName: 'step',
    message: title,
    groupStart: true,
    autoEnd: false,
  } as Partial<Cypress.LogConfig> & { groupStart: boolean });
  fn();
  cy.then(() => {
    (log as unknown as { endGroup: () => void }).endGroup();
    log.end();
  });
});

Cypress.Commands.add('lumynAttach', (name: string, content: unknown, contentType?: string) => {
  if (!current) return;
  const isText = typeof content === 'string';
  const text = isText ? (content as string) : JSON.stringify(content, null, 2);
  current.attachments.push({
    name,
    contentType: contentType ?? (isText ? 'text/plain' : 'application/json'),
    content: truncate(text ?? String(content), MAX_ATTACHMENT),
  });
});
