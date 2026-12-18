/**
 * Texts of the failure pre-analysis, in English. The core finds the hints with fixed rules (no AI) and stores them in
 * the report; `failures.md`, "Copy for AI" and the English report UI turn them into words here, so all three say the
 * same thing. The Portuguese UI has its own copy in `i18n.tsx`.
 */
import type { LumynFailureHint } from './index';

/** README section that explains the pre-analysis (linked from the notice next to each suggestion). */
export const ANALYSIS_DOCS_URL =
  'https://github.com/laerteneto/lumyn-reporter/blob/main/packages/lumyn/README.md#likely-cause-and-suggested-fix';

const shortCommit = (commit: string) => commit.slice(0, 7);
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const list = (items: string[] = []) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
const seen = (evidence?: string) => (evidence ? ` (${evidence})` : '');

/** The likely cause and the suggested fix of one hint, in English. */
export function hintText(hint: LumynFailureHint): { cause: string; fix: string } {
  const { evidence, count = 0 } = hint;
  switch (hint.rule) {
    case 'app-exception':
      return {
        cause: `The application threw an uncaught error${seen(evidence)}. The page broke, and the test failed because of it.`,
        fix: 'Fix that error in the application code (its stack trace is under the error message). If the error is expected, handle it in the application.',
      };
    case 'server-error':
      return {
        cause: `The server answered with an error before the test failed${seen(evidence)}. The problem is most likely in the backend or its data.`,
        fix: 'Check the server logs from the time of the run. If the test needs some data, make sure it exists in that environment.',
      };
    case 'unauthorized':
      return {
        cause: `A request was refused for lack of permission${seen(evidence)}.`,
        fix: 'Check that the test logs in before this step, that the session or token has not expired, and that the test user has the permission it needs.',
      };
    case 'request-failed':
      return {
        cause: `A request could not be completed${seen(evidence)}.`,
        fix: 'Check that the application and its API are running and can be reached from where the tests run (URL, port, proxy, CORS). If the test builds the URL, check it too.',
      };
    case 'element-covered':
      return {
        cause:
          'The element was there, but another element was on top of it: a modal, a cookie banner, a loading overlay or a sticky header.',
        fix: 'Close the element on top, or wait for it to go away, before the action. Avoid forcing the click: it hides a problem a real user would have.',
      };
    case 'element-multiple':
      return {
        cause: `The selector matched more than one element${seen(evidence)}, so the test could not tell which one to use.`,
        fix: 'Make the selector unique: a dedicated attribute such as data-testid, a role with its name, or a search inside a parent element.',
      };
    case 'element-detached':
      return {
        cause:
          'The element was replaced while the test was using it: the page rendered it again between finding it and acting on it.',
        fix: 'Find the element again right before the action, and first wait for whatever updates the page (a request, a loading state) to finish.',
      };
    case 'element-disabled':
      return {
        cause: 'The element was found, but it was disabled when the test tried to use it.',
        fix: 'Wait until it is enabled, or check what enables it: a required field, a value that loads later, an earlier step that did not do what the test assumed.',
      };
    case 'element-hidden':
      return {
        cause:
          'The element is in the page but was not visible when the test needed it (hidden, collapsed, off the screen or with no size).',
        fix: 'Show it first (open the menu, tab or section that holds it), or wait for the animation or loading that makes it visible.',
      };
    case 'console-error':
      return {
        cause: `An error was logged to the console before the test failed${seen(evidence)}. The failure probably comes from it.`,
        fix: 'Start from that error: it often points to the real problem, such as a failed request or broken code.',
      };
    case 'element-after-navigation':
      return {
        cause: `The element was not found right after the page changed${seen(evidence)}. The test may have looked for it before the new page finished loading.`,
        fix: 'Before looking for the element, wait for something that shows the new page is ready (a heading, a request, the URL) instead of a fixed time. If the screenshot shows the element never appears, check the selector.',
      };
    case 'element-missing':
      return {
        cause: `The element was not found${seen(evidence)}. Either its selector changed or the page was not in the state the test expected.`,
        fix: 'Look at the screenshot of the failure. If the element is there, update the selector (data-testid or roles change less often). If it is not, find the earlier step that left the page in another state.',
      };
    case 'navigation-timeout':
      return {
        cause: 'The page took too long to load.',
        fix: 'Check that the application is up and answers quickly in that environment. A slow server, a large bundle or a request that never ends can hold the page load.',
      };
    case 'test-timeout':
      return {
        cause: 'The whole test ran out of time: something it waited for never finished.',
        fix: 'Look at the last step that started: a missing await, a callback that is never called or a promise that never settles. If the test is just slow, raise its timeout.',
      };
    case 'empty-value':
      return {
        cause:
          'The test expected a value but found it empty: the content had not appeared yet, or the action that fills it did not work.',
        fix: 'Check the step that should produce the value (a click, a request) and whether it ran without errors. If the value arrives later, use an assertion that waits for it.',
      };
    case 'wrong-value':
      return {
        cause: `The result was different from what the test expected${seen(evidence)}. Either the application has a bug or the expected value in the test is out of date.`,
        fix: 'Check whether the behavior changed on purpose (a recent change, a new requirement). If it did, update the test. If not, it is a bug in the application.',
      };
    case 'runtime-error':
      return {
        cause: `The code threw an error while the test ran${seen(evidence)}: the code under test or the test setup used a value that was missing or of the wrong type.`,
        fix: 'Open the first line of the stack trace that is in your code. A property read from undefined usually means missing test data, a mock that returns nothing, or an object whose shape changed.',
      };
    case 'timeout':
      return {
        cause: 'An action or a check took longer than its timeout.',
        fix: 'Find what the step was waiting for. If the application is only slow there, wait for a clear signal or raise that timeout. If it never happens, the step before probably did not do what the test assumed.',
      };
    case 'same-error':
      return {
        cause: `The same error happened in ${count} tests of this run, so they probably share one cause: a change in the application, a shared helper, test data or the environment.`,
        fix: 'Fix it once, starting from the simplest test of the group, then run the others again.',
      };
    case 'browser-only':
      return {
        cause: `It fails only in ${list(hint.failedIn)}: it passed in ${list(hint.passedIn)} in this same run.`,
        fix: 'Look for what is different there: the browser engine, the screen size, a browser API, timing. Run the test there on your machine to see it happen.',
      };
    case 'failing-since': {
      const commit = hint.commit ? `, commit ${shortCommit(hint.commit)}` : '';
      return {
        cause:
          count <= 1
            ? `It started failing in this run${commit}: it passed the last time it ran.`
            : `It has failed in the last ${count} runs, since ${hint.since ? day(hint.since) : 'a recent run'}${commit}. It passed before that.`,
        fix: 'Look at what changed in the application, the test or the environment between the last run that passed and the first one that failed.',
      };
    }
    case 'never-passed':
      return {
        cause: `It failed in every one of the ${count} runs in the history.`,
        fix:
          hint.keep === 'quarantine'
            ? 'It is in quarantine, so it does not count for the release. Follow the issue or the reason of its quarantine entry, and take it out of quarantine once it is fixed.'
            : hint.keep === 'app'
              ? 'The application has failed here in all those runs, so the test is doing its job. Treat it as a product bug: open an issue, or put the test in quarantine with the kind "product" until the fix, so it stops hiding new failures.'
              : hint.keep === 'severity'
                ? 'It is a blocker or critical test, so removing it is not the answer. Fix the test or the application; if it is a known product bug, open an issue or put the test in quarantine with the kind "product" until the fix.'
                : 'It may have been broken for a long time, or it tests something that no longer exists. Fix it or remove it, so it stops hiding new failures.',
      };
    case 'unstable': {
      const retried = hint.retried ? 'It failed, then passed on a retry, so the failure comes and goes.' : '';
      const score = count > 0 ? `It was unstable in ${count}% of the recent runs.` : '';
      return {
        cause: [retried, score].filter(Boolean).join(' '),
        fix: 'This points to timing or shared state rather than a bug that always happens: wait for conditions instead of fixed times, and give each test its own data.',
      };
    }
  }
}
