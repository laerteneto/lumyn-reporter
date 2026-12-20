import type { LumynError, LumynFailureCategory } from '@lumyn/schema';

/**
 * Heuristics that explain *why* an attempt failed, in terms anyone in the team understands.
 * Order matters: the first matching rule wins.
 */
const RULES: Array<{ category: LumynFailureCategory; test: RegExp }> = [
  {
    category: 'app-error',
    test: /originated from your application code|uncaught exception|unhandled (promise )?rejection|pageerror/i,
  },
  {
    category: 'network',
    test: /net::ERR_|ECONNREFUSED|ECONNRESET|ENOTFOUND|socket hang up|cy\.request\(\) failed|status code (5\d\d|4\d\d)|Failed to fetch|NetworkError/i,
  },
  {
    category: 'element',
    // Note: Playwright assertion errors always contain "waiting for locator" in their call log, so that phrase
    // alone does not mean the element was missing. Action timeouts look like `locator.click: Timeout 30000ms exceeded`
    // (navigation timeouts such as `page.goto: Timeout` stay in `timeout`). The last alternatives are WebdriverIO's:
    // its own messages, the errors of the WebDriver protocol and an `expect` on an element that is not there.
    test: /because element wasn't found|still not (existing|displayed|clickable|enabled) after \d+ ?ms|did not become interactable|element click intercepted|element not interactable|stale element reference|no such element|Received:\s*"not (exist|existing|displayed)"|Expected to find (element|content)|never found it|element\(s\) not found|is not visible|is detached from the DOM|is being covered by another element|not attached to the DOM|strict mode violation|resolved to \d+ elements|\blocator\.\w+: Timeout \d+ms exceeded|\b(page|frame)\.(click|dblclick|fill|check|uncheck|hover|tap|press|type|selectOption|setInputFiles|focus|waitForSelector): Timeout \d+ms exceeded/i,
  },
  {
    category: 'assertion',
    test: /AssertionError|expect\(.*\)\.\w+\(.*\) failed|\bexpected\b.*\b(to|not to)\b|Expected:[\s\S]*Received:/i,
  },
  {
    category: 'timeout',
    test: /timed? ?out|Timeout \d+ms exceeded|exceeded timeout/i,
  },
  {
    // A runtime error that is not an assertion: thrown by the code under test (unit tests) or by the page.
    category: 'app-error',
    test: /^(TypeError|ReferenceError|RangeError|SyntaxError|URIError|EvalError):/,
  },
];

export function categorizeFailure(error: LumynError | undefined): LumynFailureCategory | undefined {
  if (!error) return undefined;
  const text = `${error.name}: ${error.message}`;
  return RULES.find((rule) => rule.test.test(text))?.category ?? 'other';
}
