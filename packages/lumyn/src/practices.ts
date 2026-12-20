import type { LumynAttempt, LumynPractice, LumynReport, LumynSelectorIssue, LumynStep, LumynTest } from '@lumyn/schema';

/**
 * The bad practice detector: fixed rules over the steps Lumyn already recorded find habits that make tests slow or
 * flaky (fixed waits, brittle selectors, steps that passed close to the timeout). No AI, and the test code is not
 * read: only what the steps show. Cypress, Playwright and WebdriverIO only, since unit test steps are the team's own
 * labels. The
 * texts are in `practiceText` (`@lumyn/schema`).
 */

const EVIDENCE_LENGTH = 120;
/** A step that took this share of the default timeout or more passed "close to the timeout". */
const NEAR_TIMEOUT_SHARE = 0.75;
/** Default timeouts: Cypress `defaultCommandTimeout`, Playwright `expect` timeout, WebdriverIO `waitforTimeout`. */
const CYPRESS_TIMEOUT_MS = 4_000;
const PLAYWRIGHT_EXPECT_TIMEOUT_MS = 5_000;
const WEBDRIVERIO_TIMEOUT_MS = 5_000;
/** A CSS selector with this many parts or more (`#app > div > ul > li > a`) depends on the layout. */
const STRUCTURE_PARTS = 5;

/** Cypress commands that retry until the default command timeout. */
const CYPRESS_RETRYING = new Set([
  'get',
  'find',
  'contains',
  'assert',
  'should',
  'click',
  'dblclick',
  'rightclick',
  'type',
  'clear',
  'check',
  'uncheck',
  'select',
  'trigger',
  'its',
  'invoke',
]);

export type PracticeFramework = 'cypress' | 'playwright' | 'webdriverio';

const short = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > EVIDENCE_LENGTH ? `${line.slice(0, EVIDENCE_LENGTH - 1)}…` : line;
};

/** Splits a CSS selector into its compound parts, ignoring what is inside brackets, parentheses and quotes. */
function selectorParts(selector: string): number {
  let depth = 0;
  let quote = '';
  let parts = 1;
  let gap = false;
  for (const char of selector.trim()) {
    if (quote) {
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (depth === 0 && /[\s>+~]/.test(char)) {
      gap = true;
      continue;
    }
    if (gap) {
      parts += 1;
      gap = false;
    }
  }
  return parts;
}

const XPATH = /^(?:xpath=|\(*\/)/;
const POSITION = /:(?:nth-child|nth-last-child|nth-of-type|nth-last-of-type|eq)\(|>>\s*nth=/;
/**
 * Class names made by CSS-in-JS and CSS modules: `css-1n3cb5v` (Emotion), `sc-bdVaJa` (styled-components),
 * `jsx-123456`, `svelte-1x2y3z`, `Button_primary__a1B2c`. The hash part keeps `.css-grid` or `.card__title` out.
 */
const GENERATED =
  /\.(?:css|emotion|jsx|svelte)-(?=[a-z0-9]*\d)[a-z0-9]{5,}\b|\.sc-(?=[a-z]*[A-Z])[A-Za-z]{5,}\b|\.[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9]+__[A-Za-z0-9_-]{5,}\b/;

/** What makes a selector brittle, if anything. */
export function selectorIssue(selector: string): LumynSelectorIssue | undefined {
  const value = selector.trim();
  if (!value || value.startsWith('@')) return undefined;
  if (XPATH.test(value)) {
    const path = value.replace(/^xpath=/, '');
    return /\[\d+\]/.test(path) || /^\(*\/html\b/.test(path) ? 'xpath' : undefined;
  }
  if (POSITION.test(value)) return 'position';
  if (GENERATED.test(value)) return 'generated';
  if (selectorParts(value) >= STRUCTURE_PARTS) return 'structure';
  return undefined;
}

/** Playwright: the target of a step (locator, URL) comes first, then the rest of the title after two spaces. */
const targetOf = (step: LumynStep) => step.message.split('  ')[0];

const PICK = /\.(?:nth\((\d+)\)|(first)\(\)|(last)\(\))/;

/**
 * Playwright locators picked by index more than once with different indexes in one attempt: a loop over the items
 * (`for (const item of await locator.all())` shows up as `.first()`, `.nth(1)`, `.nth(2)`), not a brittle choice.
 */
function loopedLocators(steps: LumynStep[]): Set<string> {
  const indexes = new Map<string, Set<string>>();
  for (const step of steps) {
    const target = targetOf(step);
    const match = PICK.exec(target);
    if (!match) continue;
    const base = target.replace(PICK, '');
    indexes.set(base, (indexes.get(base) ?? new Set()).add(match[1] ?? match[2] ?? match[3]));
  }
  return new Set([...indexes].filter(([, set]) => set.size > 1).map(([base]) => base));
}

/** WebdriverIO commands that find elements: `$`, `$$` and their `custom`, `react` and `shadow` forms. */
const WEBDRIVERIO_QUERY = /^(?:custom|react|shadow)?\$\$?$/;
/** Selector strategies of WebdriverIO that are not CSS or XPath: link text, accessibility, name, mobile, tag. */
const WEBDRIVERIO_OTHER = /^(?:\*?=|aria\/|~|id=|name=|-?android|-?ios|<)/;

/** Where a WebdriverIO "element with text" selector (`h1=Welcome`, `.title*=Wel`) ends its CSS part. */
function textSeparator(selector: string): number {
  let depth = 0;
  let quote = '';
  for (let i = 0; i < selector.length; i++) {
    const char = selector[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === '=' && depth === 0) return i;
  }
  return -1;
}

/**
 * The CSS or XPath part of a WebdriverIO selector, in the form `selectorIssue` reads. Nothing for the strategies
 * that are neither: a link text of five words is not a path of five parts.
 */
export function webdriverioSelector(selector: string): string | undefined {
  const value = selector.trim().replace(/^>>>\s*/, '');
  if (!value || WEBDRIVERIO_OTHER.test(value)) return undefined;
  if (/^\(*\.{0,2}\//.test(value)) return `xpath=${value}`;
  const separator = textSeparator(value);
  if (separator === -1) return value;
  const css = value.slice(0, separator).replace(/[*.]$/, '').trim();
  return css || undefined;
}

/**
 * Selectors a step used. Cypress: the `get`/`find` argument. Playwright: the locators in the step's target.
 * WebdriverIO: the argument of `$`/`$$`, and the element an assertion is about (before two spaces in its step).
 */
function selectorsOf(
  step: LumynStep,
  framework: PracticeFramework,
  looped: Set<string>,
): Array<{ selector: string; evidence: string }> {
  if (framework === 'cypress') {
    if (step.name === 'xpath') return [{ selector: `xpath=${step.message}`, evidence: step.message }];
    if (step.name !== 'get' && step.name !== 'find') return [];
    return [{ selector: step.message, evidence: step.message }];
  }
  if (framework === 'webdriverio') {
    const query = WEBDRIVERIO_QUERY.test(step.name);
    if (!query && !(step.name === 'expect' && step.message.includes('  '))) return [];
    const evidence = query ? step.message : targetOf(step);
    const selector = webdriverioSelector(evidence);
    return selector ? [{ selector, evidence }] : [];
  }
  const target = targetOf(step);
  if (!/\b(?:locator|getBy\w+)\(/.test(target)) return [];
  const found = [...target.matchAll(/\blocator\((['"`])(.*?)\1/g)].map((match) => ({
    selector: match[2],
    evidence: target,
  }));
  // `.nth(2)` picks by position whatever the selector is. `.first()` and `.last()` are left alone: they are common
  // and often fine (the first of a list of equal items).
  if (/\.nth\(\d+\)/.test(target) && !looped.has(target.replace(PICK, ''))) {
    found.push({ selector: ':nth-child(', evidence: target });
  }
  return found;
}

/** A fixed wait in this step, in ms: `cy.wait(500)`, `page.waitForTimeout(500)`, `browser.pause(500)`. */
function fixedWait(step: LumynStep, framework: PracticeFramework): number | undefined {
  if (framework === 'webdriverio') {
    return step.name === 'pause' && /^\d+$/.test(step.message.trim()) ? Number(step.message) : undefined;
  }
  if (step.name !== 'wait') return undefined;
  if (framework === 'cypress') {
    const value = step.message.trim();
    return /^\d+$/.test(value) ? Number(value) : undefined;
  }
  if (!/for timeout/i.test(step.message)) return undefined;
  const value = /(\d+)\s*(?:ms)?/.exec(step.message.replace(/for timeout/i, ''));
  if (value) return Number(value[1]);
  // Only the step's duration is known: it runs a few ms over the wait, so round it (303 ms → 300 ms).
  const duration = step.durationMs ?? 0;
  return duration < 100 ? Math.round(duration) : Math.round(duration / 50) * 50;
}

/** The default timeout a passed step is compared with, when it is a step that waits by itself. */
function stepTimeout(step: LumynStep, framework: PracticeFramework): number | undefined {
  if (framework === 'cypress') return CYPRESS_RETRYING.has(step.name) ? CYPRESS_TIMEOUT_MS : undefined;
  if (framework === 'webdriverio') {
    // The adapter records the timeout each of these steps ran with (`waitforTimeout`, or the one given in the call).
    const waits = step.name === 'expect' || /^wait(?:For[A-Z]\w*|Until)$/.test(step.name);
    return waits ? (step.timeoutMs ?? WEBDRIVERIO_TIMEOUT_MS) : undefined;
  }
  return step.name === 'expect' ? PLAYWRIGHT_EXPECT_TIMEOUT_MS : undefined;
}

/**
 * The step passed, and so did its children. A Cypress query shows as passed even when the assertion chained to it
 * ran out of time: that step did not pass "close to" the timeout, it reached it.
 */
function passedWithChildren(steps: LumynStep[], index: number): boolean {
  if (steps[index].state !== 'passed') return false;
  for (let i = index + 1; i < steps.length && steps[i].kind === 'child'; i++) {
    if (steps[i].state === 'failed') return false;
  }
  return true;
}

const stepLabel = (step: LumynStep) => short(step.message ? `${step.name} ${step.message}` : step.name);

/** Practices found in one attempt, keyed by rule and evidence, in the order they appear. */
function attemptPractices(attempt: LumynAttempt, framework: PracticeFramework): Map<string, LumynPractice> {
  const found = new Map<string, LumynPractice>();
  const add = (key: string, practice: Omit<LumynPractice, 'count'>) => {
    const known = found.get(key);
    if (!known) found.set(key, { ...practice, count: 1 });
    else {
      known.count += 1;
      if (practice.durationMs && practice.durationMs > (known.durationMs ?? 0)) known.durationMs = practice.durationMs;
    }
  };
  const looped = framework === 'playwright' ? loopedLocators(attempt.steps) : new Set<string>();
  attempt.steps.forEach((step, index) => {
    const wait = fixedWait(step, framework);
    if (wait !== undefined) add(`fixed-wait\u0000${wait}`, { rule: 'fixed-wait', durationMs: wait });

    for (const { selector, evidence } of selectorsOf(step, framework, looped)) {
      const issue = selectorIssue(selector);
      if (issue)
        add(`brittle-selector\u0000${evidence}`, { rule: 'brittle-selector', evidence: short(evidence), issue });
    }

    const timeout = stepTimeout(step, framework);
    const duration = step.durationMs ?? 0;
    if (
      timeout &&
      duration >= timeout * NEAR_TIMEOUT_SHARE &&
      duration < timeout &&
      // A WebdriverIO step that follows another is not checking it: only its own result counts.
      (framework === 'webdriverio' ? step.state === 'passed' : passedWithChildren(attempt.steps, index))
    ) {
      add(`near-timeout\u0000${stepLabel(step)}`, {
        rule: 'near-timeout',
        evidence: stepLabel(step),
        durationMs: duration,
        timeoutMs: timeout,
      });
    }
  });
  return found;
}

const RULE_ORDER: Record<LumynPractice['rule'], number> = { 'fixed-wait': 0, 'brittle-selector': 1, 'near-timeout': 2 };

/**
 * The practices of one test, across its attempts. A retry runs the same code, so `count` is the most times one
 * attempt showed it, not the sum.
 */
export function detectPractices(test: LumynTest, framework: PracticeFramework): LumynPractice[] {
  const merged = new Map<string, LumynPractice>();
  for (const attempt of test.attempts) {
    for (const [key, practice] of attemptPractices(attempt, framework)) {
      const known = merged.get(key);
      if (!known) merged.set(key, practice);
      else {
        known.count = Math.max(known.count, practice.count);
        if ((practice.durationMs ?? 0) > (known.durationMs ?? 0)) known.durationMs = practice.durationMs;
      }
    }
  }
  return [...merged.values()].sort((a, b) => RULE_ORDER[a.rule] - RULE_ORDER[b.rule]);
}

/** `cypress`, `playwright` or `webdriverio` from a framework name, if the detector knows it. */
export function practiceFramework(name: string | undefined): PracticeFramework | undefined {
  const value = (name ?? '').toLowerCase();
  if (value === 'cypress' || value === 'playwright' || value === 'webdriverio') return value;
  return undefined;
}

/**
 * Fills `practices` on every test of a framework the detector knows. `frameworkOf` gives the framework of each spec
 * (a merged report can mix frameworks).
 */
export function checkPractices(
  report: LumynReport,
  frameworkOf: (spec: LumynReport['specs'][number]) => string | undefined = () => report.environment.framework.name,
): void {
  for (const spec of report.specs) {
    const framework = practiceFramework(frameworkOf(spec));
    for (const test of spec.tests) {
      const practices = framework ? detectPractices(test, framework) : [];
      if (practices.length > 0) test.practices = practices;
      else delete test.practices;
    }
  }
}
