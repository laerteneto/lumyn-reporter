import type { PageData } from './classic';
import {
  Recording,
  stripAnsi,
  type LumynConsoleEntry,
  type LumynRequest,
  type LumynRuntimeEvent,
  type LumynStep,
} from '@lumyn/core';
import { RUNTIME_EVENT } from './shared';

/** A screenshot taken by the service, kept in memory until the reporter writes it next to the results. */
export interface PendingScreenshot {
  name: string;
  /** The picture itself, or the file `saveScreenshot` wrote it to. */
  base64?: string;
  path?: string;
  takenAt: number;
}

export interface Collected {
  steps: LumynStep[];
  /** Metadata and attachments sent by the runtime API (its steps are already in `steps`). */
  events: LumynRuntimeEvent[];
  screenshots: PendingScreenshot[];
  /** Console of the application and its requests. Absent when the browser gives no WebDriver BiDi events. */
  console?: LumynConsoleEntry[];
  requests?: LumynRequest[];
  /** The recording of the page since the last result. Absent when the page is not being recorded. */
  recording?: Recording;
  /** Files the test attached with `lumyn.attachFile`. */
  files: PendingFile[];
  /** The video of the attempt that just ended, when the service recorded one. */
  video?: { path: string };
}

/** A file of the test's machine to copy into the report. */
export interface PendingFile {
  name: string;
  path: string;
  contentType?: string;
}

/** What `@lumyn/webdriverio/api` sends besides the events of the shared runtime API. */
export type RuntimeMessage = LumynRuntimeEvent | ({ type: 'file' } & PendingFile);

/** The parts of a WebDriver BiDi `log.entryAdded` event this adapter reads. */
export interface BidiLogEntry {
  type?: string;
  level?: string;
  method?: string;
  text?: string | null;
  stackTrace?: {
    callFrames?: Array<{ functionName?: string; url?: string; lineNumber?: number; columnNumber?: number }>;
  };
}

/** The parts of a WebDriver BiDi `network.*` event this adapter reads: never headers, cookies or bodies. */
export interface BidiNetworkEvent {
  request?: { request?: string; url?: string; method?: string; initiatorType?: string | null; destination?: string };
  response?: { status?: number };
  errorText?: string;
}

/** What `beforeAssertion` and `afterAssertion` receive from expect-webdriverio. */
export interface AssertionInfo {
  matcherName?: string;
  expectedValue?: unknown;
  /** The options the matcher ran with: `wait` is how long it keeps trying. */
  options?: { wait?: unknown };
  result?: { pass?: boolean; message?: string | (() => string) };
}

const MAX_MESSAGE = 300;
const MAX_ENTRIES = 300;
const MAX_REQUESTS = 300;
const MAX_TEXT = 2000;
const MAX_URL = 500;
/** Calls of the application to an API. Pages, scripts, styles and images are kept only when they fail. */
const API_TYPES = new Set(['fetch', 'xhr']);
/** A page that navigates or closes cancels what it was still loading: that is not a failure worth showing. */
const CANCELLED = /ERR_ABORTED|NS_BINDING_ABORTED|cancell?ed/i;
const MASK = '••••••';
const SELECTORS = new Set(['$', '$$', 'custom$', 'custom$$', 'react$', 'react$$', 'shadow$', 'shadow$$']);
/** Commands that act on the element found by the command before them, shown as its children. */
const ELEMENT_COMMANDS = new Set(
  (
    'addValue clearValue click doubleClick dragAndDrop getAttribute getCSSProperty getComputedLabel getComputedRole ' +
    'getElement getElements getHTML getLocation getProperty getSize getTagName getText getValue isClickable ' +
    'isDisplayed isEnabled isExisting isFocused isSelected isStable longPress moveTo nextElement parentElement ' +
    'previousElement scrollIntoView selectByAttribute selectByIndex selectByVisibleText setValue tap ' +
    'waitForClickable waitForDisplayed waitForEnabled waitForExist waitForStable'
  ).split(' '),
);

function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'function') return '[function]';
  if (value === undefined) return '';
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Commands that move the test to another tab. */
const TAB_COMMANDS = new Set(['switchWindow', 'switchToWindow', 'newWindow']);
/** Commands that wait for something until a timeout: `waitForDisplayed`, `waitUntil`… */
const WAITS = /^wait(?:For[A-Z]\w*|Until)$/;

/** The `timeout` given in the call of a wait (`waitForExist({ timeout: 1000 })`), if any. */
function timeoutIn(args: unknown): number | undefined {
  for (const value of Array.isArray(args) ? args : []) {
    const timeout = (value as { timeout?: unknown } | null)?.timeout;
    if (typeof timeout === 'number' && timeout > 0) return timeout;
  }
  return undefined;
}

const shorten = (text: string, max = MAX_MESSAGE) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** `fetch`, `xhr`, or what the request is for (`document`, `script`, `image`…). */
function requestType(request: NonNullable<BidiNetworkEvent['request']>): string | undefined {
  const initiator = request.initiatorType?.toLowerCase();
  if (initiator === 'fetch') return 'fetch';
  if (initiator === 'xmlhttprequest') return 'xhr';
  return request.destination || initiator || undefined;
}

/** The stack of a BiDi log entry in the usual text form (its lines and columns start at 0). */
function stackText(entry: BidiLogEntry): string | undefined {
  const frames = entry.stackTrace?.callFrames ?? [];
  if (frames.length === 0) return undefined;
  const lines = frames.map((frame) => {
    const where = `${frame.url ?? ''}:${(frame.lineNumber ?? 0) + 1}:${(frame.columnNumber ?? 0) + 1}`;
    return `    at ${frame.functionName ? `${frame.functionName} (${where})` : where}`;
  });
  return shorten(lines.join('\n'), MAX_TEXT);
}

/** The arguments of a command as one line: `#email`, `ana@lumyn.dev`, `{"timeout":500}`. */
export function describeArgs(args: unknown): string {
  const list = Array.isArray(args) ? args : [];
  return shorten(
    list
      .filter((value) => value !== undefined && value !== null)
      .map(describe)
      .filter(Boolean)
      .join(', '),
  );
}

/** Mocha's hook, as WebdriverIO names it (`beforeEach`) or as its title says (`"before each" hook for …`). */
export function hookLabel(hookName: unknown, title?: unknown): string | undefined {
  const text = `${typeof hookName === 'string' ? hookName : ''} ${typeof title === 'string' ? title : ''}`;
  const match = /(before|after)\s*(each|all)?/i.exec(text);
  if (!match) return undefined;
  return `${match[1].toLowerCase()} ${(match[2] ?? 'all').toLowerCase()}`;
}

/**
 * Gathers what happens between two results of the reporter: the commands of the test (from the hooks of the
 * service), the steps, metadata and attachments of the runtime API, and the screenshots. One per worker process.
 */
export class Collector {
  private steps: LumynStep[] = [];
  private events: LumynRuntimeEvent[] = [];
  private screenshots: PendingScreenshot[] = [];
  private files: PendingFile[] = [];
  private consoleEntries: LumynConsoleEntry[] = [];
  private requests: LumynRequest[] = [];
  /** Requests the browser started, by its id: an API call has its entry at once, the others get one if they fail. */
  private readonly sent = new Map<
    string,
    { at: number; request: NonNullable<BidiNetworkEvent['request']>; entry?: LumynRequest }
  >();
  /** The entries of the requests gathered since the last result, by the id the browser gave the request. */
  private readonly entries = new Map<string, LumynRequest>();
  /** Mocks of the test that answer requests themselves (`browser.mock(url).respond(...)`). */
  private readonly stubs: Array<{ calls?: unknown }> = [];
  /** True once the service listens to the browser's BiDi events. */
  capturing = false;
  private recording = new Recording();
  /** True once the service added the recorder of the replay to the page. */
  recordingPage = false;
  /**
   * True when the next test has to ask the page for a whole new picture of itself: WebdriverIO keeps one page for
   * all the tests of a file, and a recording can only be played from such a picture.
   */
  needsSnapshot = false;
  private counter = 0;
  /**
   * Commands running now. WebdriverIO builds its commands out of other commands, and only the outer one is a step:
   * a command is a step when no command that is a step is still running. A counter of open commands is not enough,
   * since WebdriverIO also runs commands of its own that outlive the one they started in (after a navigation, for
   * the scripts added to the page), and the command of the test that comes next would look like part of them.
   */
  private running: Array<{ name: string; step?: LumynStep }> = [];
  private assertion?: { step: LumynStep; subject?: string };
  /** Open `lumyn.step()` blocks: the commands inside them are indented. */
  private groups = 0;
  /** The hook that is running, e.g. `before each`. */
  hook?: string;
  /** The URL of the page of the test, when the browser tells (see `navigated`). */
  private url?: string;
  /** The last URL of each tab, and the tab the test switched to, when it did. */
  private readonly urls = new Map<string, string>();
  private activeTab?: string;
  /** `waitforTimeout` of the WebdriverIO config: how long a wait or an assertion keeps trying by default. */
  waitTimeout?: number;
  /** The video of the attempt that just ended, set by the service. */
  video?: { path: string };
  /**
   * How many times WebdriverIO ran the test that just ended again by itself (`it(title, fn, retries)`). It does
   * that inside the test, so the reporter is told of one result only; the service learns the count in `afterTest`.
   */
  private rerun = 0;

  testRerun(times: unknown): void {
    this.rerun = typeof times === 'number' && times > 0 ? Math.floor(times) : 0;
  }

  /** The count for the test whose result is being reported, read once. */
  takeReruns(): number {
    const times = this.rerun;
    this.rerun = 0;
    return times;
  }
  /** Frames of a page, each with the context it is in: their navigations are not the page's. */
  private readonly frames = new Map<string, string>();
  /** While true, commands are not recorded (the adapter's own calls to the browser). */
  muted = false;
  /**
   * Commands that are never steps, whoever runs them. The adapter runs some at the same time as the test (the
   * pictures of a video), where `muted` cannot tell its own calls from the test's.
   */
  readonly silent = new Set<string>();

  private step(name: string, message: string, kind: LumynStep['kind']): LumynStep {
    const step: LumynStep = {
      id: `wdio-${this.counter++}`,
      name,
      message,
      state: 'pending',
      kind,
      depth: this.groups > 0 ? this.groups : undefined,
      hook: this.hook,
      startedAt: Date.now(),
      url: this.url,
    };
    this.steps.push(step);
    return step;
  }

  commandStart(name: string, args: unknown): void {
    const entry: { name: string; step?: LumynStep } = { name };
    const inner = this.running.some((command) => command.step);
    this.running.push(entry);
    if (!this.muted && (inner || this.assertion)) this.commandContext(args);
    if (inner || this.muted || this.silent.has(name)) return;
    if (this.assertion) {
      // An assertion finds its element and then reads it again and again until it passes or gives up: none of that
      // is a step of the test. The selector says what the assertion is about.
      if (SELECTORS.has(name) && !this.assertion.subject) this.assertion.subject = describeArgs(args);
      return;
    }
    // `mock.restore()` is not a command of the browser: the call it makes is what arrives here.
    if (name === 'networkRemoveIntercept') entry.step = this.step('restore', 'mock', 'parent');
    else entry.step = this.step(name, describeArgs(args), ELEMENT_COMMANDS.has(name) ? 'child' : 'parent');
    if (WAITS.test(name)) entry.step.timeoutMs = timeoutIn(args) ?? this.waitTimeout;
  }

  commandEnd(name: string, args: unknown, result: unknown, error: unknown): void {
    const index = this.running.map((command) => command.name).lastIndexOf(name);
    if (index === -1) return;
    const [{ step }] = this.running.splice(index, 1);
    if (!step) {
      // `setValue` and `addValue` read the type of the field first: what is typed into a password field stays out.
      const readsType = name === 'getElementProperty' && Array.isArray(args) && args[1] === 'type';
      const outer = [...this.running].reverse().find((command) => command.step)?.step;
      if (readsType && result === 'password' && outer) outer.message = MASK;
      return;
    }
    step.durationMs = Date.now() - step.startedAt;
    step.state = error ? 'failed' : 'passed';
    if (error) step.error = shorten(String((error as { message?: unknown }).message ?? error));
    else if (name === 'mock') this.mockCreated(result);
    else if (TAB_COMMANDS.has(name)) this.tabSwitched(name, args, result);
    else this.ownScreenshot(name, args, result);
  }

  /** A screenshot the test took itself goes into the report too, like the one of a failure. */
  private ownScreenshot(name: string, args: unknown, result: unknown): void {
    const first = Array.isArray(args) ? args[0] : undefined;
    if (name === 'saveScreenshot' && typeof first === 'string') {
      this.screenshots.push({ name: first.split(/[\\/]/).pop() || 'screenshot.png', path: first, takenAt: Date.now() });
    } else if (name === 'takeScreenshot' && typeof result === 'string' && result) {
      this.screenshots.push({ name: 'screenshot.png', base64: result, takenAt: Date.now() });
    }
  }

  /** A frame was created inside a page (WebDriver BiDi `browsingContext.contextCreated` with a parent). */
  frameCreated(event: { context?: string; parent?: string | null } = {}): void {
    if (event.context && event.parent) this.frames.set(event.context, event.parent);
  }

  /** A tab was closed, or a frame removed: the steps go back to the URL of a tab that is still there. */
  contextClosed(event: { context?: string } = {}): void {
    const context = event.context;
    if (!context) return;
    if (this.frames.delete(context)) return;
    const closed = this.urls.get(context);
    this.urls.delete(context);
    if (this.activeTab !== context && this.url !== closed) return;
    this.activeTab = undefined;
    this.url = [...this.urls.values()].at(-1) ?? this.url;
  }

  /** The tab a frame is in, or the tab itself. */
  private tabOf(context: string): string {
    let tab = context;
    for (let depth = 0; depth < 20 && this.frames.has(tab); depth++) tab = this.frames.get(tab)!;
    return tab;
  }

  /**
   * WebdriverIO 10 has no "current" tab in a WebDriver BiDi session: a command is called on the tab or the frame it
   * is for (`tab.$('h1')`, `frame.$('button')`), and the calls it makes to the browser name that context. The step
   * being recorded gets the URL of that tab, and so do the steps after it.
   */
  private commandContext(args: unknown): void {
    const first = Array.isArray(args)
      ? (args[0] as { context?: unknown; target?: { context?: unknown } } | null)
      : null;
    const context = first?.context ?? first?.target?.context;
    if (typeof context !== 'string' || !context) return;
    const tab = this.tabOf(context);
    const url = this.urls.get(tab);
    if (!url) return;
    this.activeTab = tab;
    this.url = url;
    const step = this.assertion?.step ?? [...this.running].reverse().find((command) => command.step)?.step;
    if (step) step.url = url;
  }

  /** The page went to another URL: a load, a change of `#fragment` or of the history (`pushState`). */
  navigated(event: { context?: string; url?: string } = {}): void {
    if (!event.url || (event.context && this.frames.has(event.context))) return;
    const url = shorten(event.url, MAX_URL);
    if (event.context) this.urls.set(event.context, url);
    // With several tabs open, the steps show the URL of the one the test is working in.
    if (!this.activeTab || !event.context || event.context === this.activeTab) this.url = url;
  }

  /** The test moved to another tab (`switchWindow`, `newWindow`): its URL is the one the steps show from now on. */
  private tabSwitched(name: string, args: unknown, result: unknown): void {
    const handle =
      name === 'switchWindow' || name === 'switchToWindow'
        ? typeof result === 'string'
          ? result
          : Array.isArray(args) && name === 'switchToWindow'
            ? args[0]
            : undefined
        : name === 'newWindow'
          ? (result as { handle?: unknown } | null)?.handle
          : undefined;
    if (typeof handle !== 'string' || !handle) return;
    this.activeTab = handle;
    this.url = this.urls.get(handle) ?? this.url;
  }

  assertionStart(info: AssertionInfo = {}): void {
    if (this.muted || this.assertion) return;
    const expected = info.expectedValue === undefined ? '' : ` ${describe(info.expectedValue)}`;
    const step = this.step('expect', shorten(`${info.matcherName ?? 'assertion'}${expected}`), 'child');
    const wait = info.options?.wait;
    step.timeoutMs = typeof wait === 'number' && wait > 0 ? wait : this.waitTimeout;
    this.assertion = { step };
  }

  assertionEnd(info: AssertionInfo = {}): void {
    const open = this.assertion;
    this.assertion = undefined;
    if (!open) return;
    const { step, subject } = open;
    // The element first, then two spaces: the same form the Playwright steps use, which the core reads.
    if (subject) step.message = shorten(`${subject}  ${step.message}`);
    step.durationMs = Date.now() - step.startedAt;
    step.state = info.result?.pass === false ? 'failed' : 'passed';
    if (step.state !== 'failed') return;
    // What the matcher says: `Expect $(…) to have text`, expected and received.
    let message = info.result?.message;
    try {
      if (typeof message === 'function') message = message();
    } catch {
      message = undefined;
    }
    if (typeof message === 'string' && message.trim()) step.error = shorten(stripAnsi(message).trim(), MAX_TEXT);
  }

  /** An event of the runtime API: a step joins the commands in the order it happened, the rest is kept as is. */
  runtime(event: RuntimeMessage): void {
    if (event.type === 'file') {
      if (typeof event.path === 'string' && event.path) {
        this.files.push({ name: String(event.name || 'file'), path: event.path, contentType: event.contentType });
      }
    } else if (event.type === 'step:start') {
      this.steps.push({
        ...event.step,
        depth: this.groups > 0 ? this.groups : undefined,
        hook: this.hook,
        url: event.step.url ?? this.url,
      });
      this.groups += 1;
    } else if (event.type === 'step:end') {
      this.groups = Math.max(0, this.groups - 1);
      const step = this.steps.find((candidate) => candidate.id === event.id);
      if (!step) return;
      step.state = event.state;
      step.durationMs = event.durationMs;
      if (event.error) step.error = event.error;
    } else this.events.push(event);
  }

  screenshot(shot: PendingScreenshot): void {
    this.screenshots.push(shot);
  }

  /** Console errors and warnings of the application, and the exceptions nobody caught. */
  logEntry(entry: BidiLogEntry = {}): void {
    const exception = entry.type === 'javascript';
    const level =
      entry.level === 'error' ? 'error' : entry.level === 'warn' || entry.level === 'warning' ? 'warn' : undefined;
    if (!level || (exception && level !== 'error') || this.consoleEntries.length >= MAX_ENTRIES) return;
    this.consoleEntries.push({
      level,
      source: exception ? 'exception' : 'app',
      message: shorten(String(entry.text ?? ''), MAX_TEXT),
      // The clock of this process, like the steps: the browser may run on another machine.
      timestamp: Date.now(),
      stack: exception ? stackText(entry) : undefined,
    });
  }

  private addRequest(request: NonNullable<BidiNetworkEvent['request']>, at: number): LumynRequest | undefined {
    if (this.requests.length >= MAX_REQUESTS) return undefined;
    const entry: LumynRequest = {
      method: request.method ?? 'GET',
      url: shorten(request.url ?? '', MAX_URL),
      type: requestType(request),
      startedAt: at,
    };
    this.requests.push(entry);
    if (request.request) this.entries.set(request.request, entry);
    return entry;
  }

  /**
   * `browser.mock()` returned a mock. Nothing in the events of the browser tells an answer written by the test from
   * one of a server, but the mock knows: once the test calls `respond` on it, the requests it lists in `calls` were
   * answered by the test.
   */
  mockCreated(mock: unknown): void {
    if (!mock || typeof mock !== 'object') return;
    const target = mock as Record<string, unknown>;
    for (const method of ['respond', 'respondOnce']) {
      const original = target[method];
      if (typeof original !== 'function') continue;
      target[method] = (...args: unknown[]) => {
        if (!this.stubs.includes(target)) this.stubs.push(target);
        return (original as (...args: unknown[]) => unknown).apply(target, args);
      };
    }
    // `restore` and `clear` empty the list of calls of the mock: what it answered until then is marked first.
    for (const method of ['restore', 'clear']) {
      const original = target[method];
      if (typeof original !== 'function') continue;
      target[method] = (...args: unknown[]) => {
        this.markCalls(target);
        return (original as (...args: unknown[]) => unknown).apply(target, args);
      };
    }
  }

  private markCalls(stub: Record<string, unknown>): void {
    if (!this.stubs.includes(stub)) return;
    try {
      const calls = stub.calls;
      if (!Array.isArray(calls)) return;
      for (const call of calls as Array<{ request?: { request?: string } }>) {
        const entry = this.entries.get(call?.request?.request ?? '');
        if (entry) entry.stubbed = true;
      }
    } catch {
      // The mock is gone with its session.
    }
  }

  /** Marks the requests a mock answered. A mock that changed its shape marks nothing. */
  private markStubbed(): void {
    for (const stub of this.stubs) this.markCalls(stub);
    this.entries.clear();
  }

  requestStart(event: BidiNetworkEvent = {}): void {
    const request = event.request;
    const url = request?.url ?? '';
    if (!request?.request || !url || url.startsWith('data:') || url.startsWith('blob:')) return;
    const at = Date.now();
    const api = API_TYPES.has(requestType(request) ?? '');
    // A redirect sends the same id again: the entry it already has is kept.
    const known = this.sent.get(request.request);
    this.sent.set(request.request, {
      at: known?.at ?? at,
      request,
      entry: known?.entry ?? (api ? this.addRequest(request, at) : undefined),
    });
  }

  /** The entry of a request the browser finished: the one it has, or a new one when it failed. */
  private finished(event: BidiNetworkEvent, failed: boolean): LumynRequest | undefined {
    const id = event.request?.request;
    const known = id ? this.sent.get(id) : undefined;
    if (!id || !known) return undefined;
    this.sent.delete(id);
    return known.entry ?? (failed ? this.addRequest(known.request, known.at) : undefined);
  }

  /**
   * The answer started to arrive: its status is known from here. A page that leaves right after it reads the status
   * (the test ends, the next one opens another page) never tells that the answer ended.
   */
  requestAnswered(event: BidiNetworkEvent = {}): void {
    const status = event.response?.status;
    const id = event.request?.request;
    const entry = id ? this.sent.get(id)?.entry : undefined;
    if (entry && typeof status === 'number') entry.status = status;
  }

  requestEnd(event: BidiNetworkEvent = {}): void {
    const status = event.response?.status;
    const entry = this.finished(event, typeof status === 'number' && status >= 400);
    if (!entry) return;
    entry.status = status;
    entry.durationMs = Math.max(0, Date.now() - entry.startedAt);
  }

  requestFailed(event: BidiNetworkEvent = {}): void {
    const reason = event.errorText || 'The request failed';
    const known = event.request?.request ? this.sent.get(event.request.request) : undefined;
    const entry = this.finished(event, known?.entry !== undefined || !CANCELLED.test(reason));
    if (!entry) return;
    entry.error = shorten(reason, MAX_TEXT);
    entry.durationMs = Math.max(0, Date.now() - entry.startedAt);
  }

  /** An event of rrweb's recorder, as the text the page sent. */
  replayEvent(json: string): void {
    this.recording.add(json);
  }

  /** True while a command of the test is running. */
  get busy(): boolean {
    return this.running.length > 0;
  }

  /**
   * What the script of a session without WebDriver BiDi gathered in the page (see `classic.ts`). `offset` turns
   * the clock of the page into the one of this process, which times everything else.
   */
  pageData(data: PageData, offset: number): void {
    for (const entry of data.console ?? []) {
      if (this.consoleEntries.length >= MAX_ENTRIES) break;
      this.consoleEntries.push({
        level: entry.level === 'warn' ? 'warn' : 'error',
        source: entry.source === 'exception' ? 'exception' : 'app',
        message: shorten(String(entry.message ?? ''), MAX_TEXT),
        timestamp: entry.at + offset,
        stack: entry.stack ? shorten(String(entry.stack), MAX_TEXT) : undefined,
      });
    }
    for (const request of data.requests ?? []) {
      if (this.requests.length >= MAX_REQUESTS) break;
      const url = String(request.url ?? '');
      if (!url || url.startsWith('data:') || url.startsWith('blob:')) continue;
      this.requests.push({
        method: request.method || 'GET',
        url: shorten(url, MAX_URL),
        type: request.type,
        startedAt: request.at + offset,
        durationMs: request.ms,
        status: request.status,
        error: request.error ? shorten(String(request.error), MAX_TEXT) : undefined,
      });
    }
    for (const [at, json] of data.replay ?? []) this.recording.add(json, at + offset);
  }

  /** Hands over what was gathered and starts again. A command still running stops counting as a step. */
  drain(): Collected {
    this.markStubbed();
    const collected: Collected = {
      steps: this.steps,
      events: this.events,
      screenshots: this.screenshots,
      files: this.files,
      video: this.video,
    };
    this.files = [];
    this.video = undefined;
    if (this.capturing) {
      // A request still waiting for its answer stays in the list it is in: the answer completes it there.
      collected.console = this.consoleEntries;
      collected.requests = this.requests;
    }
    this.steps = [];
    this.events = [];
    this.screenshots = [];
    this.consoleEntries = [];
    this.requests = [];
    if (this.recordingPage) {
      collected.recording = this.recording;
      this.recording = new Recording();
      this.needsSnapshot = true;
    }
    for (const command of this.running) command.step = undefined;
    this.assertion = undefined;
    this.groups = 0;
    return collected;
  }
}

/** The collector of this worker: the service fills it and the reporter empties it. */
export const collector = new Collector();

// One listener per process, even if the module is loaded twice.
const LISTENING = Symbol.for('lumyn.webdriverio.listening');
const flags = process as unknown as Record<symbol, boolean>;
if (!flags[LISTENING]) {
  flags[LISTENING] = true;
  (process as NodeJS.EventEmitter).on(RUNTIME_EVENT, (event: RuntimeMessage) => collector.runtime(event));
}
