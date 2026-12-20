import type {
  LumynAttempt,
  LumynConsoleEntry,
  LumynFailureHint,
  LumynHistoryResult,
  LumynReport,
  LumynRequest,
  LumynStep,
  LumynTest,
} from '@lumyn/schema';
import { inQuarantine } from '@lumyn/schema';
import { stripAnsi } from './codeframe.js';

/**
 * The failure pre-analysis: fixed rules over data Lumyn already collected (the error, the steps, the console, the
 * requests, the history, the failure groups) give each failed test a likely cause and a suggested fix. No AI, no
 * network: it runs where the report is generated. The texts are in `hintText` (`@lumyn/schema`).
 */

const EVIDENCE_LENGTH = 160;
/** Console messages logged up to this long after the failed step still count as "before the failure". */
const CONSOLE_SLACK_MS = 1_000;
/** A navigation this many steps or fewer before the failed one counts as "right before". */
const NAVIGATION_STEPS = 2;
/** History: a test unstable in this share of the recent runs gets the `unstable` hint. */
const UNSTABLE_SCORE = 0.2;
/** History: failing in every run gets `never-passed` from this many runs on. */
const NEVER_PASSED_RUNS = 3;

const one = (text: string) => stripAnsi(text).replace(/\s+/g, ' ').trim();
const short = (text: string) => {
  const line = one(text);
  return line.length > EVIDENCE_LENGTH ? `${line.slice(0, EVIDENCE_LENGTH - 1)}…` : line;
};
const firstLine = (text: string) =>
  stripAnsi(text)
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';

/** The attempt that explains the failure: the last failed one. */
function failedAttempt(test: LumynTest): LumynAttempt | undefined {
  return [...test.attempts].reverse().find((attempt) => attempt.status === 'failed' && attempt.error);
}

/** Everything the attempt shows up to the failure: the steps before it and the console logged until then. */
interface FailureContext {
  attempt: LumynAttempt;
  /** Name and message of the error, call log included. */
  text: string;
  steps: LumynStep[];
  failedStep?: LumynStep;
  console: LumynConsoleEntry[];
  /** Requests that started before the failure. */
  requests: LumynRequest[];
}

function failureContext(attempt: LumynAttempt): FailureContext {
  const error = attempt.error!;
  const failedIndex = attempt.steps.findIndex((step) => step.state === 'failed');
  const failedStep = failedIndex === -1 ? undefined : attempt.steps[failedIndex];
  const failedAt = failedStep
    ? failedStep.startedAt + (failedStep.durationMs ?? 0)
    : attempt.startedAt + attempt.durationMs;
  return {
    attempt,
    text: stripAnsi(`${error.name}: ${error.message}`),
    steps: failedIndex === -1 ? attempt.steps : attempt.steps.slice(0, failedIndex),
    failedStep,
    console: (attempt.console ?? []).filter(
      (entry) => !entry.timestamp || entry.timestamp <= failedAt + CONSOLE_SLACK_MS,
    ),
    requests: (attempt.requests ?? []).filter((request) => request.startedAt <= failedAt + CONSOLE_SLACK_MS),
  };
}

/** The useful line of an uncaught exception (Cypress puts it after `> `, below its own explanation). */
function exceptionSummary(text: string): string {
  const lines = stripAnsi(text).split('\n');
  const quoted = lines.find((line) => /^\s*>\s+\S/.test(line));
  return short(quoted ? quoted.replace(/^\s*>\s+/, '') : firstLine(text));
}

const METHOD = '(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)';
/** An HTTP status in a line of text: "GET 500 /api/cart", "status of 500", "status code 503", "502 Bad Gateway". */
function statusPattern(statuses: string, reasons: string): RegExp {
  return new RegExp(
    `\\b${METHOD}\\s+(?:${statuses})\\b|\\bstatus(?:\\s+code)?(?:\\s+of)?[:\\s]+(?:${statuses})\\b|\\b(?:${statuses})\\b[\\s:-]*(?:${reasons})`,
    'i',
  );
}
const SERVER_ERROR = statusPattern(
  '5\\d\\d',
  'Internal Server Error|Not Implemented|Bad Gateway|Service Unavailable|Gateway Time-?out',
);
const UNAUTHORIZED = statusPattern('401|403', 'Unauthorized|Forbidden');

/** The first line (error, requests, console errors, request steps) that shows an HTTP status of the kind asked. */
function findStatus(context: FailureContext, pattern: RegExp): string | undefined {
  const lines = [
    ...context.text.split('\n'),
    // The requests themselves say it best: method, status and URL. An answer the test wrote itself (a stub) says
    // nothing about the server.
    ...context.requests.filter((r) => r.status && !r.stubbed).map((r) => `${r.method} ${r.status} ${r.url}`),
    ...context.console.filter((entry) => entry.level === 'error').map((entry) => entry.message),
    ...context.steps.map((step) => `${step.message} ${step.error ?? ''}`),
  ];
  const line = lines.find((text) => pattern.test(text));
  if (!line) return undefined;
  // Keep the part around the status: a long line is mostly noise.
  const at = Math.max(0, one(line).search(pattern) - 40);
  return short(one(line).slice(at));
}

/**
 * Where the call that opens at `open` (the index of its `(`) closes: the index after its `)`. Parentheses inside
 * the call are counted, and with `quotes` the ones inside a quoted text are not. Nothing is found past the end of
 * the line, or when the call never closes.
 */
function callEnd(text: string, open: number, quotes: boolean): number | undefined {
  let depth = 0;
  let quote = '';
  for (let i = open; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') return undefined;
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = '';
    } else if (quotes && (char === "'" || char === '"' || char === '`')) quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')' && --depth === 0) return i + 1;
  }
  return undefined;
}

const CHAINED_CALL = /\.\w+\(/y;

/**
 * A Playwright locator written in an error message, with the calls chained to it:
 * `locator('.list').getByText('Pay (now)').first()`. It is read one character at a time, in a single pass: error
 * messages hold text of the page under test, so they must never cost more than their length to read.
 */
function locatorAt(text: string, start: number): string | undefined {
  let end = start;
  let open = text.indexOf('(', start);
  while (open !== -1) {
    // A text with an odd quote in it (`it's`) would never close: count the parentheses alone then.
    const closed = callEnd(text, open, true) ?? callEnd(text, open, false);
    if (closed === undefined) break;
    end = closed;
    CHAINED_CALL.lastIndex = end;
    open = CHAINED_CALL.test(text) ? CHAINED_CALL.lastIndex - 1 : -1;
  }
  return end > start ? text.slice(start, end) : undefined;
}

/** How many places of a message are tried for a locator: one that never closes is read to the end of its line. */
const LOCATOR_TRIES = 20;

/** The first locator of the text that `pattern` (a global one, matching up to the opening parenthesis) finds. */
function firstLocator(text: string, pattern: RegExp, offset: number): string | undefined {
  let tries = 0;
  for (const match of text.matchAll(pattern)) {
    const found = locatorAt(text, match.index + offset);
    if (found) return found;
    if (++tries >= LOCATOR_TRIES) break;
  }
  return undefined;
}

/** The selector in an "element not found" error, when the message names it. */
function selectorOf(text: string): string | undefined {
  const cypress = /Expected to find (?:element|content): `([^`]+)`/.exec(text);
  // WebdriverIO: `element with selector "#x"`, `element ("#x") still not displayed`, `Expect $(`#x`) to exist`.
  const webdriverio =
    /element with selector "((?:[^"\\]|\\.)+)"/.exec(text) ??
    /element \("((?:[^"\\]|\\.)+)"\) still not/.exec(text) ??
    /Expect \$\$?\(`([^`]+)`\)/.exec(text);
  const selector =
    cypress?.[1] ??
    webdriverio?.[1] ??
    firstLocator(text, /waiting for (?:locator|getBy\w+)\(/g, 'waiting for '.length) ??
    firstLocator(text, /\blocator\(/g, 0);
  return selector ? short(selector) : undefined;
}

const NAVIGATION_STEP =
  /^(visit|go|reload|navigate|goto|goBack|goForward|page load|new url|form sub|url|navigateTo|refresh|back|forward|newWindow|switchWindow|reloadSession)$/i;

/** A navigation among the last steps before the failure: a visit, a reload, or a click that changed the URL. */
function navigationBefore(context: FailureContext): string | undefined {
  // Assertions are children of the command they check: only commands count as steps here.
  const commands = context.steps.filter((step) => step.kind !== 'child');
  const recent = commands.slice(-NAVIGATION_STEPS);
  const visit = [...recent].reverse().find((step) => NAVIGATION_STEP.test(step.name));
  if (visit) return short(`${visit.name} ${visit.message}`);
  // The recent commands, the one before them (to compare with) and the failed step.
  const urls = [...commands.slice(-(NAVIGATION_STEPS + 1)), context.failedStep].map((step) => step?.url);
  for (let i = urls.length - 1; i > 0; i--) {
    const [before, after] = [urls[i - 1], urls[i]];
    if (before && after && before !== after) return short(`new URL ${after}`);
  }
  return undefined;
}

/** "expected 25.40, received 5.50", when the message has the two values. */
function expectedReceived(text: string): string | undefined {
  const lines = /Expected(?: string| value)?:\s*(.+)\n\s*Received(?: string| value)?:\s*(.+)/.exec(text);
  if (lines) return short(`expected ${lines[1].trim()}, received ${lines[2].trim()}`);
  const cypress = /to have text '(.*)', but the text was '(.*)'/.exec(text);
  if (cypress) return short(`expected '${cypress[1]}', received '${cypress[2]}'`);
  // Chai (Vitest, Cypress `expect`): "expected 5.5 to be 25.4 // Object.is equality".
  const chai =
    /(?:^|:\s)expected (.+?) to (?:be|equal|eql|deep equal|deeply equal|strictly equal) (.+?)(?:\s+\/\/.*)?$/m.exec(
      text,
    );
  if (chai) return short(`expected ${chai[2]}, received ${chai[1]}`);
  return undefined;
}

const EMPTY_VALUE = /Received(?: string| value)?:\s*""\s*$|but the text was ''|expected '' to /m;
const COVERED =
  /is being covered by another element|intercepts pointer events|element click intercepted|Other element would receive the click/i;
const MULTIPLE =
  /strict mode violation|resolved to \d+ elements|can only be called on a single element|subject contained \d+ elements/i;
const DETACHED =
  /detached from the DOM|(not|no longer) attached to the DOM|element was detached|stale element reference/i;
const DISABLED =
  /element is not enabled|this element is `?disabled`?|element is disabled|still not enabled after \d+ ?ms/i;
const HIDDEN =
  /is not visible|element is not visible|has CSS property: `?(display|visibility)|effective width and height of|still not displayed after \d+ ?ms|did not become interactable|element not interactable|Received:\s*"not displayed"/i;
const NAVIGATION_TIMEOUT =
  /page\.(goto|reload|waitForURL|waitForNavigation|waitForLoadState): Timeout|for your remote page to load|waiting for navigation/i;
const TEST_TIMEOUT =
  /Test timeout of \d+ms exceeded|Exceeded timeout of \d+ ?ms for a (test|hook)|Timeout of \d+ms exceeded\. (For async|The execution in the (test|hook))|Test timed out in \d+ms|Hook timed out in \d+ms/i;
const BROWSER_EXCEPTION = /originated from your application code|pageerror|uncaught exception/i;

/** The likely cause found in the failed attempt itself. Only the first rule that matches counts. */
export function causeHint(attempt: LumynAttempt): LumynFailureHint | undefined {
  if (!attempt.error) return undefined;
  const context = failureContext(attempt);
  const { text } = context;
  const { category } = attempt;

  const exception = context.console.find((entry) => entry.source === 'exception');
  if (exception) return { rule: 'app-exception', evidence: exceptionSummary(exception.message) };
  if (category === 'app-error' && BROWSER_EXCEPTION.test(text)) {
    return { rule: 'app-exception', evidence: exceptionSummary(attempt.error.message) };
  }

  const serverError = findStatus(context, SERVER_ERROR);
  if (serverError) return { rule: 'server-error', evidence: serverError };
  const unauthorized = findStatus(context, UNAUTHORIZED);
  if (unauthorized) return { rule: 'unauthorized', evidence: unauthorized };
  if (category === 'network') return { rule: 'request-failed', evidence: short(firstLine(attempt.error.message)) };

  if (COVERED.test(text)) return { rule: 'element-covered' };
  if (MULTIPLE.test(text)) return { rule: 'element-multiple', evidence: selectorOf(text) };
  if (DETACHED.test(text)) return { rule: 'element-detached' };
  if (DISABLED.test(text)) return { rule: 'element-disabled' };
  if (HIDDEN.test(text)) return { rule: 'element-hidden' };

  const consoleError = [...context.console].reverse().find((entry) => entry.level === 'error');
  if (consoleError) return { rule: 'console-error', evidence: short(firstLine(consoleError.message)) };

  if (category === 'element') {
    const navigation = navigationBefore(context);
    if (navigation) return { rule: 'element-after-navigation', evidence: navigation };
    return { rule: 'element-missing', evidence: selectorOf(text) };
  }
  if (NAVIGATION_TIMEOUT.test(text)) return { rule: 'navigation-timeout' };
  if (TEST_TIMEOUT.test(text)) return { rule: 'test-timeout' };
  if (category === 'assertion') {
    if (EMPTY_VALUE.test(text)) return { rule: 'empty-value' };
    return { rule: 'wrong-value', evidence: expectedReceived(text) };
  }
  if (category === 'app-error') {
    const message = firstLine(attempt.error.message);
    const name = message.startsWith(attempt.error.name) ? '' : `${attempt.error.name}: `;
    return { rule: 'runtime-error', evidence: short(`${name}${message}`) };
  }
  if (category === 'timeout') return { rule: 'timeout' };
  return undefined;
}

/** Causes found in the application, not in the test: an uncaught exception or a server error. */
const APP_CAUSES = new Set<LumynFailureHint['rule']>(['app-exception', 'server-error']);

/** Failing in the last runs: since when (`failing-since`), or in every run of the history (`never-passed`). */
function historyHint(results: Array<LumynHistoryResult | null>, report: LumynReport): LumynFailureHint | undefined {
  let streak = 0;
  let first = -1;
  for (let i = results.length - 1; i >= 0; i--) {
    const result = results[i];
    if (!result || result.s === 'skipped' || result.s === 'pending') continue;
    if (result.s === 'passed') {
      const run = report.history?.runs[first];
      return { rule: 'failing-since', count: streak, commit: run?.commit, since: run?.startedAt };
    }
    streak += 1;
    first = i;
  }
  return streak >= NEVER_PASSED_RUNS ? { rule: 'never-passed', count: streak } : undefined;
}

/** Where else the same test ran in this run (other browsers or projects), by spec file and title. */
function projectsOf(report: LumynReport): Map<string, Array<{ project: string; status: string }>> {
  const byTest = new Map<string, Array<{ project: string; status: string }>>();
  for (const spec of report.specs) {
    if (!spec.project) continue;
    for (const test of spec.tests) {
      const key = `${spec.relativePath}\u0000${test.fullTitle}`;
      byTest.set(key, [...(byTest.get(key) ?? []), { project: spec.project, status: test.status }]);
    }
  }
  return byTest;
}

/** Hints of one test: the cause in its error first, then the context of the rest of the report. */
function testHints(
  report: LumynReport,
  spec: LumynReport['specs'][number],
  test: LumynTest,
  projects: Map<string, Array<{ project: string; status: string }>>,
  titles: Map<string, string>,
): LumynFailureHint[] {
  const attempt = failedAttempt(test);
  if (!attempt) return [];
  const hints: LumynFailureHint[] = [];
  const history = test.status === 'failed' ? report.history?.tests[test.id] : undefined;
  const since = history ? historyHint(history.results, report) : undefined;
  let cause = causeHint(attempt);
  // A missing wait does not fail every run: an element "not found right after the page changed" in every run of the
  // history was never there, so the cause is the missing element (selector or page state), not the timing.
  if (cause?.rule === 'element-after-navigation' && since?.rule === 'never-passed') {
    cause = { rule: 'element-missing', evidence: selectorOf(failureContext(attempt).text) };
  }
  if (cause) hints.push(cause);
  if (test.status !== 'failed') {
    const score = report.history?.tests[test.id]?.flakyScore ?? 0;
    hints.push({ rule: 'unstable', retried: true, count: Math.round(score * 100) || undefined });
    return hints;
  }

  // The same test failing in several browsers is not "several tests": that is what `browser-only` is about.
  const group = report.failureGroups?.find((g) => g.tests.includes(test.id));
  const distinct = new Set(group?.tests.map((id) => titles.get(id) ?? id));
  if (group && distinct.size > 1) hints.push({ rule: 'same-error', count: distinct.size });

  const runs = spec.project ? (projects.get(`${spec.relativePath}\u0000${test.fullTitle}`) ?? []) : [];
  const passedIn = runs.filter((run) => run.status === 'passed').map((run) => run.project);
  if (passedIn.length > 0) {
    const failedIn = runs.filter((run) => run.status === 'failed').map((run) => run.project);
    hints.push({ rule: 'browser-only', failedIn, passedIn });
  }

  if (history) {
    // "Remove the test" is the wrong advice for a test that never passed when it is already in quarantine, when the
    // application is what fails, or when the test is a blocker or a critical one.
    if (since?.rule === 'never-passed') {
      const keep = inQuarantine(test)
        ? 'quarantine'
        : cause && APP_CAUSES.has(cause.rule)
          ? 'app'
          : test.severity === 'blocker' || test.severity === 'critical'
            ? 'severity'
            : undefined;
      hints.push(keep ? { ...since, keep } : since);
    } else if (since) hints.push(since);
    if (history.flakyScore >= UNSTABLE_SCORE) {
      hints.push({ rule: 'unstable', count: Math.round(history.flakyScore * 100) });
    }
  }
  return hints;
}

/**
 * Fills `analysis` on every test with a failed attempt (failed tests, and flaky tests that passed on a retry). Run it
 * again after the history is added: some rules use it.
 */
export function analyzeFailures(report: LumynReport): void {
  const projects = projectsOf(report);
  // A test across browsers or projects: same spec file and title.
  const titles = new Map(
    report.specs.flatMap((spec) =>
      spec.tests.map((test) => [test.id, `${spec.relativePath}\u0000${test.fullTitle}`] as const),
    ),
  );
  for (const spec of report.specs) {
    for (const test of spec.tests) {
      const hints = testHints(report, spec, test, projects, titles);
      if (hints.length > 0) test.analysis = hints;
      else delete test.analysis;
    }
  }
}
