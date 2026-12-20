import type { LumynRuntimeEvent, LumynStep } from '@lumyn/core';
import { RUNTIME_EVENT } from './shared';

/** A screenshot taken by the service, kept in memory until the reporter writes it next to the results. */
export interface PendingScreenshot {
  name: string;
  base64: string;
  takenAt: number;
}

export interface Collected {
  steps: LumynStep[];
  /** Metadata and attachments sent by the runtime API (its steps are already in `steps`). */
  events: LumynRuntimeEvent[];
  screenshots: PendingScreenshot[];
}

/** What `beforeAssertion` and `afterAssertion` receive from expect-webdriverio. */
export interface AssertionInfo {
  matcherName?: string;
  expectedValue?: unknown;
  result?: { pass?: boolean; message?: string | (() => string) };
}

const MAX_MESSAGE = 300;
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

const shorten = (text: string) => (text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text);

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
  private counter = 0;
  /** Commands running now: WebdriverIO builds its commands out of other commands, and only the outer one is a step. */
  private depth = 0;
  private current?: LumynStep;
  private assertion?: { step: LumynStep; subject?: string };
  /** Open `lumyn.step()` blocks: the commands inside them are indented. */
  private groups = 0;
  /** The hook that is running, e.g. `before each`. */
  hook?: string;
  /** While true, commands are not recorded (the adapter's own calls to the browser). */
  muted = false;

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
    };
    this.steps.push(step);
    return step;
  }

  commandStart(name: string, args: unknown): void {
    this.depth += 1;
    if (this.depth > 1 || this.muted) return;
    if (this.assertion) {
      // An assertion finds its element and then reads it again and again until it passes or gives up: none of that
      // is a step of the test. The selector says what the assertion is about.
      if (SELECTORS.has(name) && !this.assertion.subject) this.assertion.subject = describeArgs(args);
      return;
    }
    const kind = ELEMENT_COMMANDS.has(name) ? 'child' : 'parent';
    this.current = this.step(name, describeArgs(args), kind);
  }

  commandEnd(name: string, args: unknown, result: unknown, error: unknown): void {
    this.depth = Math.max(0, this.depth - 1);
    if (this.depth > 0) {
      // `setValue` and `addValue` read the type of the field first: what is typed into a password field stays out.
      const readsType = name === 'getElementProperty' && Array.isArray(args) && args[1] === 'type';
      if (readsType && result === 'password' && this.current) this.current.message = MASK;
      return;
    }
    const step = this.current;
    this.current = undefined;
    if (!step) return;
    step.durationMs = Date.now() - step.startedAt;
    step.state = error ? 'failed' : 'passed';
    if (error) step.error = shorten(String((error as { message?: unknown }).message ?? error));
  }

  assertionStart(info: AssertionInfo = {}): void {
    if (this.muted || this.assertion) return;
    const expected = info.expectedValue === undefined ? '' : ` ${describe(info.expectedValue)}`;
    this.assertion = { step: this.step('expect', shorten(`${info.matcherName ?? 'assertion'}${expected}`), 'child') };
  }

  assertionEnd(info: AssertionInfo = {}): void {
    const open = this.assertion;
    this.assertion = undefined;
    if (!open) return;
    const { step, subject } = open;
    if (subject) step.message = shorten(`${subject} ${step.message}`);
    step.durationMs = Date.now() - step.startedAt;
    step.state = info.result?.pass === false ? 'failed' : 'passed';
  }

  /** An event of the runtime API: a step joins the commands in the order it happened, the rest is kept as is. */
  runtime(event: LumynRuntimeEvent): void {
    if (event.type === 'step:start') {
      this.steps.push({ ...event.step, depth: this.groups > 0 ? this.groups : undefined, hook: this.hook });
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

  /** Hands over what was gathered and starts again. A command still running is closed as it stands. */
  drain(): Collected {
    const collected = { steps: this.steps, events: this.events, screenshots: this.screenshots };
    this.steps = [];
    this.events = [];
    this.screenshots = [];
    this.current = undefined;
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
  (process as NodeJS.EventEmitter).on(RUNTIME_EVENT, (event: LumynRuntimeEvent) => collector.runtime(event));
}
