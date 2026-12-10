/**
 * The failures of a run as Markdown, written for the AI assistant the user already has. The core writes it to
 * `failures.md` next to the report, and the report's "Copy for AI" button copies the same text for one test. Lumyn
 * itself calls no AI: this text is how a failure is handed over.
 */
import type {
  LumynAttachment,
  LumynAttempt,
  LumynConsoleEntry,
  LumynFailureCategory,
  LumynReport,
  LumynStep,
  LumynTest,
} from './index';
import { errorTrend } from './index';
import { hintText } from './analysis';
import { practiceText } from './practices';

type ReportSpec = LumynReport['specs'][number];

const MAX_MESSAGE = 3_000;
const MAX_STACK_LINES = 10;
const MAX_STEPS = 15;
const MAX_CONSOLE = 15;
const MAX_REQUESTS = 10;
const MAX_HISTORY = 10;

const CATEGORY_TEXT: Record<LumynFailureCategory, string> = {
  assertion: 'assertion failed (a value differs from what the test expected)',
  element: 'element not found (an element was missing, hidden or could not be used)',
  timeout: 'timeout (the test or one of its actions took too long)',
  'app-error': 'application error (the application threw an unexpected error)',
  network: 'network error (a request failed or the server answered with an error)',
  other: 'other',
};

const INTRO =
  'Written by Lumyn for an AI assistant. Each section is a failed test with its error, the code where it failed, ' +
  'the last steps, the console of the application and its recent history. Find the cause in the application or in ' +
  'the test and propose a fix. Paths under `attachments/` are inside the report folder.';

const ANALYSIS_NOTE =
  'Found by fixed rules over the data below, not by an AI. The rules do not read the code, so take this as a lead ' +
  'to check, not as a diagnosis.';

/** A fenced code block whose fence is longer than any run of backticks in the text. */
function fence(text: string, language = 'text'): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const marks = '`'.repeat(longest + 1);
  return `${marks}${language}\n${text.replace(/\s+$/, '')}\n${marks}`;
}

function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}… (cut, ${text.length - max} more characters)` : text;
}

/** Inline code that survives backticks in the text. */
function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const marks = '`'.repeat(longest + 1);
  return longest > 0 ? `${marks} ${text} ${marks}` : `${marks}${text}${marks}`;
}

const utc = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d+Z$/, ' UTC');

function runLines(report: LumynReport): string[] {
  const env = report.environment;
  const what = [
    `${env.framework.name}${env.framework.version ? ` ${env.framework.version}` : ''}`,
    env.browser && `${env.browser.name}${env.browser.version ? ` ${env.browser.version}` : ''}`,
    env.os && `${env.os.name}${env.os.version ? ` ${env.os.version}` : ''}`,
  ].filter(Boolean);
  const lines = [`- Run: ${utc(report.startedAt)} · ${what.join(' · ')}`];
  const ci = env.ci;
  const where = [
    ci?.branch && `branch ${code(ci.branch)}`,
    ci?.commit && `commit ${code(ci.commit.slice(0, 12))}`,
    ci?.buildUrl && `build ${ci.buildUrl}`,
  ].filter(Boolean);
  if (where.length > 0) lines.push(`- Source: ${where.join(' · ')}`);
  if (env.baseUrl) lines.push(`- Application: ${env.baseUrl}`);
  return lines;
}

/** The attempt that explains the failure: the last failed one. */
function failedAttempt(test: LumynTest): LumynAttempt | undefined {
  return [...test.attempts].reverse().find((attempt) => attempt.status === 'failed' && attempt.error);
}

function stepLine(step: LumynStep): string {
  const indent = '  '.repeat(step.depth ?? 0);
  const where = step.hook ? `(${step.hook}) ` : '';
  const message = step.message ? ` ${code(cut(step.message.replace(/\s+/g, ' '), 200))}` : '';
  // The error itself is in the Error section: here the step only needs to be marked.
  const failed = step.state === 'failed' ? ' **FAILED**' : '';
  return `${indent}- ${where}${step.name}${message}${failed}`;
}

/** The steps up to the failure: the last failed step and the ones right before it. */
function lastSteps(steps: LumynStep[]): { lines: string[]; skipped: number } {
  const failedIndex = steps.map((step) => step.state).lastIndexOf('failed');
  const end = failedIndex === -1 ? steps.length : failedIndex + 1;
  const start = Math.max(0, end - MAX_STEPS);
  return { lines: steps.slice(start, end).map(stepLine), skipped: start };
}

function consoleLines(entries: LumynConsoleEntry[] | undefined): string[] {
  const relevant = (entries ?? []).filter(
    (entry) => entry.source === 'exception' || entry.level === 'error' || entry.level === 'warn',
  );
  return relevant.slice(-MAX_CONSOLE).map((entry) => {
    const kind = entry.source === 'exception' ? 'uncaught exception' : entry.level;
    return `- [${kind}] ${cut(entry.message.replace(/\s+/g, ' '), 500)}`;
  });
}

function attachmentLines(test: LumynTest, attempt: LumynAttempt, spec: ReportSpec): string[] {
  const files: Array<[string, LumynAttachment]> = [
    ...attempt.screenshots.map((file): [string, LumynAttachment] => ['Screenshot', file]),
    ...(attempt.attachments ?? []).map((file): [string, LumynAttachment] => [
      file.contentType.startsWith('video/') ? 'Video' : file.name.includes('trace') ? 'Trace' : 'File',
      file,
    ]),
  ];
  if (spec.video && test.status === 'failed') files.push(['Video of the spec', spec.video]);
  return files.map(([kind, file]) => `- ${kind}: ${code(file.path)}`);
}

function historyLine(report: LumynReport, test: LumynTest): string | undefined {
  const history = report.history?.tests[test.id];
  if (!history) return undefined;
  const results = history.results.slice(-MAX_HISTORY);
  // Runs in a row with the same result are counted together: "passed ×3, failed ×2".
  const runs: Array<{ word: string; count: number }> = [];
  for (const result of results) {
    const word = !result ? 'not run' : result.s === 'passed' && result.f ? 'flaky' : result.s;
    const last = runs[runs.length - 1];
    if (last?.word === word) last.count += 1;
    else runs.push({ word, count: 1 });
  }
  const sequence = runs.map(({ word, count }) => (count > 1 ? `${word} ×${count}` : word)).join(', ');
  const parts = [`last ${results.length} runs, oldest first, this run last: ${sequence}`];
  const trend = errorTrend(history.results, history.results.length - 1);
  if (trend === 'new') parts.push('this error is new: the test passed the time before');
  if (trend === 'same') parts.push('same error as the last time it failed');
  if (trend === 'different') parts.push('a different error from the last time it failed');
  if (history.flakyScore > 0) parts.push(`flaky score ${Math.round(history.flakyScore * 100)}%`);
  return `- History: ${parts.join('; ')}.`;
}

function groupLine(report: LumynReport, test: LumynTest, titles: Map<string, string>): string | undefined {
  const group = report.failureGroups?.find((g) => g.tests.includes(test.id));
  if (!group) return undefined;
  const others = group.tests.filter((id) => id !== test.id);
  const names = others.slice(0, 5).map((id) => `"${titles.get(id) ?? id}"`);
  const more = others.length > 5 ? ` and ${others.length - 5} more` : '';
  return `- Same cause as ${others.length} other ${others.length === 1 ? 'test' : 'tests'} in this run: ${names.join(', ')}${more}. Fixing one probably fixes them all.`;
}

function testTitles(report: LumynReport): Map<string, string> {
  // The same test can run in several browsers or projects: the name says which one.
  return new Map(
    report.specs.flatMap((spec) =>
      spec.tests.map(
        (test) => [test.id, spec.project ? `${test.fullTitle} (${spec.project})` : test.fullTitle] as const,
      ),
    ),
  );
}

/** One failed test as a Markdown section (`## <number>. <title>`). */
function testSection(
  report: LumynReport,
  spec: ReportSpec,
  test: LumynTest,
  number: number,
  titles: Map<string, string>,
): string {
  const attempt = failedAttempt(test);
  const error = attempt?.error;
  const location = test.location
    ? `${test.location.file}${test.location.line ? `:${test.location.line}` : ''}`
    : spec.relativePath;
  const failedAttempts = test.attempts.filter((a) => a.status === 'failed').length;
  const meta = [
    test.severity && `severity ${test.severity}`,
    (test.epic || test.feature) && `feature ${[test.epic, test.feature, test.story].filter(Boolean).join(' › ')}`,
    test.tags.length > 0 && `tags ${test.tags.map((tag) => `@${tag}`).join(' ')}`,
    test.owner && `owner ${test.owner}`,
  ].filter(Boolean);

  const lines = [`## ${number}. ${test.fullTitle}`, ''];
  lines.push(`- File: ${code(location)}`);
  if (spec.project) lines.push(`- Browser or project: ${spec.project}`);
  if (attempt?.category) lines.push(`- Kind of failure: ${CATEGORY_TEXT[attempt.category]}`);
  lines.push(`- Attempts: failed ${failedAttempts} of ${test.attempts.length}`);
  if (meta.length > 0) lines.push(`- ${meta.join(' · ')}`);
  if (test.description) lines.push(`- What it checks: ${test.description.replace(/\s+/g, ' ')}`);
  if (test.quarantine) {
    const q = test.quarantine;
    const details = [q.reason, q.kind && `kind of problem: ${q.kind}`, q.issue && `issue ${q.issue}`].filter(Boolean);
    lines.push(
      q.expired
        ? `- Quarantine: it ended on ${q.until}, so this failure counts again.${details.length > 0 ? ` ${details.join(' · ')}` : ''}`
        : `- In quarantine: a known failure that does not count in the health score for now${q.until ? ` (until ${q.until})` : ''}.${details.length > 0 ? ` ${details.join(' · ')}` : ''}`,
    );
  }
  const group = groupLine(report, test, titles);
  if (group) lines.push(group);
  const history = historyLine(report, test);
  if (history) lines.push(history);

  if (test.analysis && test.analysis.length > 0) {
    lines.push('', '### Likely cause (automatic rules, no AI)', '', ANALYSIS_NOTE, '');
    for (const hint of test.analysis) {
      const { cause, fix } = hintText(hint);
      lines.push(`- ${cause} Suggested fix: ${fix}`);
    }
  }

  if (test.practices && test.practices.length > 0) {
    lines.push('', '### Test practices to review (automatic rules, no AI)', '');
    for (const practice of test.practices) {
      const { issue, fix } = practiceText(practice);
      lines.push(`- ${issue} Suggested fix: ${fix}`);
    }
  }

  if (error) {
    const stack = (error.stack ?? '')
      .split('\n')
      .filter((line) => /^\s*at\s/.test(line))
      // Frames of the test framework itself say nothing about the user's code.
      .filter((line) => !/\/__cypress\/|node_modules|node:internal|\(<anonymous>\)/.test(line))
      .slice(0, MAX_STACK_LINES);
    const name = error.message.startsWith(error.name) ? '' : `${error.name}: `;
    lines.push('', '### Error', '', fence([`${name}${cut(error.message, MAX_MESSAGE)}`, ...stack].join('\n')));
    if (error.codeFrame) {
      const { file, line, column, frame, language } = error.codeFrame;
      lines.push('', `### Code (${code(`${file}:${line}:${column}`)})`, '', fence(frame, language ?? 'text'));
    }
  }

  if (attempt && attempt.steps.length > 0) {
    const { lines: steps, skipped } = lastSteps(attempt.steps);
    lines.push('', '### Last steps before the failure', '');
    if (skipped > 0) lines.push(`(${skipped} earlier ${skipped === 1 ? 'step' : 'steps'} left out)`, '');
    lines.push(...steps);
  }

  const consoleEntries = consoleLines(attempt?.console);
  if (consoleEntries.length > 0) {
    lines.push('', '### Console of the application (errors and warnings)', '', ...consoleEntries);
  }

  // Only what went wrong: an assistant needs the 500, not the hundred requests that worked.
  const badRequests = (attempt?.requests ?? []).filter((r) => r.error !== undefined || (r.status ?? 0) >= 400);
  if (badRequests.length > 0) {
    lines.push('', '### Requests that failed', '');
    for (const request of badRequests.slice(-MAX_REQUESTS)) {
      const outcome = request.status ?? `no answer (${request.error})`;
      const stub = request.stubbed ? ', answered by the test itself' : '';
      lines.push(`- ${request.method} ${code(request.url)}: ${outcome}${stub}`);
    }
  }

  if (attempt) {
    const files = attachmentLines(test, attempt, spec);
    if (files.length > 0) lines.push('', '### Files', '', ...files);
  }
  return lines.join('\n');
}

/** "Copy for AI" text for one failed test: a short context of the run, then the test. */
export function testFailureMarkdown(report: LumynReport, testId: string): string | undefined {
  for (const spec of report.specs) {
    const test = spec.tests.find((t) => t.id === testId);
    if (!test) continue;
    if (!failedAttempt(test)) return undefined;
    return [
      `# Failed test: ${test.title}`,
      '',
      INTRO,
      '',
      ...runLines(report),
      '',
      testSection(report, spec, test, 1, testTitles(report)).replace(/^## 1\. /, '## '),
      '',
    ].join('\n');
  }
  return undefined;
}

/** Every failure of the run (failed tests, spec files that could not run, flaky tests), for `failures.md`. */
export function failuresMarkdown(report: LumynReport): string {
  const failed = report.specs.flatMap((spec) =>
    spec.tests.filter((test) => test.status === 'failed').map((test) => ({ spec, test })),
  );
  const specErrors = report.specs.filter((spec) => spec.error);
  const flaky = report.specs.flatMap((spec) => spec.tests.filter((test) => test.flaky).map((test) => ({ spec, test })));
  const titles = testTitles(report);
  const { stats } = report;

  const lines = [`# Test failures: ${report.title}`, '', INTRO, '', ...runLines(report)];
  lines.push(
    `- Result: ${stats.failed} of ${stats.total} tests failed${stats.quarantined ? ` (${stats.quarantined} in quarantine)` : ''}, ${stats.flaky} flaky, ${stats.skipped + stats.pending} skipped`,
  );
  if (report.quality?.status) {
    lines.push(`- Health score: ${report.quality.score ?? 'n/a'}, traffic light ${report.quality.status}`);
  }

  if (failed.length === 0 && specErrors.length === 0) {
    lines.push('', 'No test failed in this run.');
  }

  const groups = (report.failureGroups ?? []).filter((group) => group.tests.length > 1);
  if (groups.length > 0) {
    lines.push('', '## Failures with the same cause', '');
    lines.push('Fixing the cause of a group probably fixes every test in it.', '');
    for (const group of groups) {
      const where = group.location ? ` at ${code(group.location)}` : '';
      lines.push(`- ${group.tests.length} tests${where}: ${cut(group.message.replace(/\s+/g, ' '), 200)}`);
    }
  }

  failed.forEach(({ spec, test }, i) => lines.push('', testSection(report, spec, test, i + 1, titles)));

  if (specErrors.length > 0) {
    lines.push('', '## Spec files that could not run', '');
    lines.push('Their tests did not run at all, so failures may be hidden behind these errors.');
    for (const spec of specErrors) {
      lines.push('', `### ${code(spec.relativePath)}${spec.project ? ` (${spec.project})` : ''}`, '');
      lines.push(fence(cut(spec.error ?? '', MAX_MESSAGE)));
    }
  }

  if (flaky.length > 0) {
    lines.push('', '## Flaky tests (failed, then passed on a retry)', '');
    for (const { spec, test } of flaky) {
      const error = failedAttempt(test)?.error;
      const first = error ? `: ${cut(error.message.split('\n')[0], 200)}` : '';
      lines.push(`- ${test.fullTitle} (${code(test.location?.file ?? spec.relativePath)})${first}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
