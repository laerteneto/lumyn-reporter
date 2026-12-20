#!/usr/bin/env node
/**
 * Checks a generated Lumyn report against the expectations of a demo (`lumyn.expected.json`).
 * Used by CI after each demo run, for every browser.
 *
 *   node scripts/verify-report.mjs examples/cypress-demo
 *
 * A second argument names another expectations file of the demo, for a browser that collects less:
 *
 *   node scripts/verify-report.mjs examples/webdriverio-demo lumyn.expected.safari.json
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const demoDir = process.argv[2];
if (!demoDir) {
  console.error('Usage: node scripts/verify-report.mjs <demo-dir> [expected-file]');
  process.exit(2);
}

const expected = JSON.parse(readFileSync(join(demoDir, process.argv[3] ?? 'lumyn.expected.json'), 'utf8'));
const reportDir = join(demoDir, 'lumyn-report');
const report = JSON.parse(readFileSync(join(reportDir, 'report.json'), 'utf8'));
const html = readFileSync(join(reportDir, 'index.html'), 'utf8');

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

// Counts are given per browser/project; Playwright may run several projects in one report.
const projects = Math.max(new Set(report.specs.map((s) => s.project ?? '')).size, 1);
const tests = report.specs.flatMap((spec) => spec.tests.map((test) => ({ ...test, project: spec.project })));
const attempts = tests.flatMap((t) => t.attempts);
const s = report.stats;

// `allowExtraFlaky`: the browser itself loses a key now and then (Safari), and the retry of the test covers it.
// A test that passed on a retry still passed, so only the count of flaky tests can be higher.
const extraFlaky = expected.allowExtraFlaky && s.flaky > expected.perProject.flaky * projects;
for (const key of ['total', 'passed', 'failed', 'flaky']) {
  if (key === 'flaky' && extraFlaky) continue;
  check(
    s[key] === expected.perProject[key] * projects,
    `stats.${key}: expected ${expected.perProject[key] * projects}, got ${s[key]}`,
  );
}
const notRun = s.skipped + s.pending;
check(
  notRun === expected.perProject.notRun * projects,
  `skipped+pending: expected ${expected.perProject.notRun * projects}, got ${notRun}`,
);

const steps = attempts.reduce((sum, a) => sum + a.steps.length, 0);
check(
  steps >= expected.perProject.minSteps * projects,
  `steps: expected at least ${expected.perProject.minSteps * projects}, got ${steps}`,
);
const screenshots = attempts.flatMap((a) => a.screenshots);
check(
  screenshots.length >= expected.perProject.minScreenshots * projects,
  `screenshots: expected at least ${expected.perProject.minScreenshots * projects}, got ${screenshots.length}`,
);
for (const shot of screenshots) check(existsSync(join(reportDir, shot.path)), `missing screenshot file: ${shot.path}`);
const consoleEntries = attempts.reduce((sum, a) => sum + (a.console?.length ?? 0), 0);
check(
  consoleEntries >= expected.perProject.minConsole * projects,
  `console entries: expected at least ${expected.perProject.minConsole * projects}, got ${consoleEntries}`,
);

// Replays. `on-failure`: every attempt that failed has a recording the report can load, and no other attempt has.
if (expected.replay === 'on-failure') {
  for (const attempt of attempts) {
    const failed = attempt.status === 'failed';
    check(Boolean(attempt.replay) === failed, `a ${attempt.status} attempt ${failed ? 'has no' : 'has a'} replay`);
    if (attempt.replay) {
      check(existsSync(join(reportDir, attempt.replay.path)), `missing replay file: ${attempt.replay.path}`);
      check(attempt.replay.events > 1, `replay with ${attempt.replay.events} event(s): ${attempt.replay.path}`);
    }
  }
  check(existsSync(join(reportDir, 'replay-player.js')), 'missing replay-player.js next to the report');
} else {
  check(!attempts.some((a) => a.replay), 'unexpected replay in a demo that should record none');
  check(!existsSync(join(reportDir, 'replay-player.js')), 'replay-player.js in a report without replays');
}

// Videos, when the demo ran with them (LUMYN_DEMO_VIDEO=1): one that is a real file for every failed attempt,
// and none for the others.
if (process.env.LUMYN_DEMO_VIDEO) {
  for (const attempt of attempts) {
    const failed = attempt.status === 'failed';
    const video = (attempt.attachments ?? []).find((a) => a.name === 'video');
    check(Boolean(video) === failed, `a ${attempt.status} attempt ${failed ? 'has no' : 'has a'} video`);
    if (!video) continue;
    const file = join(reportDir, video.path);
    check(existsSync(file) && statSync(file).size > 1000, `missing or empty video file: ${video.path}`);
  }
}

// A test that the expected file does not list must not get practices either: false alarms are bugs too.
const listed = new Set((expected.tests ?? []).map((rule) => rule.title));
for (const test of tests.filter((t) => t.practices?.length && !listed.has(t.title))) {
  check(false, `"${test.title}": unexpected practices [${test.practices.map((p) => p.rule).join(', ')}]`);
}

for (const rule of expected.tests ?? []) {
  const matches = tests.filter((t) => t.title === rule.title);
  check(matches.length === projects, `test "${rule.title}": expected ${projects} result(s), got ${matches.length}`);
  for (const test of matches) {
    const where = `"${rule.title}"${test.project ? ` [${test.project}]` : ''}`;
    for (const key of ['status', 'flaky', 'severity', 'owner']) {
      if (rule[key] !== undefined)
        check(test[key] === rule[key], `${where}: ${key} expected ${rule[key]}, got ${test[key]}`);
    }
    // In the demo's lumyn.quarantine.json (and only the tests that say so).
    check(
      !!test.quarantine === !!rule.quarantine,
      `${where}: quarantine expected ${!!rule.quarantine}, got ${!!test.quarantine}`,
    );
    if (rule.category) {
      const last = [...test.attempts].reverse().find((a) => a.category);
      check(last?.category === rule.category, `${where}: category expected ${rule.category}, got ${last?.category}`);
    }
    // The likely cause found by the pre-analysis rules (the first hint). A list means any of them: some rules use the
    // history, which a local run has and a fresh CI checkout does not (an element missing in every run of the
    // history is `element-missing`, not `element-after-navigation`).
    if (rule.cause) {
      const cause = test.analysis?.[0]?.rule;
      const expected = [rule.cause].flat();
      check(expected.includes(cause), `${where}: likely cause expected ${expected.join(' or ')}, got ${cause}`);
    }
    // The requests of the application in the last attempt: method, status and URL, in order.
    if (rule.requests) {
      const requests = (test.attempts.at(-1)?.requests ?? []).map(
        (r) => `${r.method} ${r.status ?? 'failed'} ${r.url}`,
      );
      check(
        requests.join(' | ') === rule.requests.join(' | '),
        `${where}: requests expected [${rule.requests.join(' | ')}], got [${requests.join(' | ')}]`,
      );
    }
    // The bad practice detector: exactly these rules, in this order (none when the key is missing).
    const practices = (test.practices ?? []).map((p) => p.rule).join(', ');
    const wanted = (rule.practices ?? []).join(', ');
    check(practices === wanted, `${where}: practices expected [${wanted}], got [${practices}]`);
    for (const type of rule.linkTypes ?? []) {
      check(
        test.links?.some((l) => l.type === type),
        `${where}: missing ${type} link`,
      );
    }
    for (const name of rule.attachments ?? []) {
      const found = test.attempts.flatMap((a) => a.attachments ?? []).find((a) => a.name === name);
      check(found && existsSync(join(reportDir, found.path)), `${where}: missing attachment "${name}"`);
    }
    // Some browsers cannot provide code frames (e.g. Cypress on WebKit has no source maps for errors).
    const noCodeFrame = (expected.noCodeFrameBrowsers ?? []).includes(report.environment.browser?.name);
    if (rule.codeFrame && !noCodeFrame) {
      check(
        test.attempts.some((a) => a.error?.codeFrame),
        `${where}: no code frame in the error`,
      );
    }
    for (const key of ['epic', 'feature', 'story']) {
      if (rule[key] !== undefined)
        check(test[key] === rule[key], `${where}: ${key} expected ${rule[key]}, got ${test[key]}`);
    }
    for (const name of rule.parameters ?? []) {
      check(
        test.parameters?.some((p) => p.name === name),
        `${where}: missing parameter "${name}"`,
      );
    }
    if (rule.groupedStep) {
      const steps = test.attempts.flatMap((a) => a.steps);
      check(
        steps.some((st) => st.name === 'step' && st.message.includes(rule.groupedStep)),
        `${where}: missing step "${rule.groupedStep}"`,
      );
      check(
        steps.some((st) => (st.depth ?? 0) > 0),
        `${where}: no nested steps inside "${rule.groupedStep}"`,
      );
    }
    if (rule.hooks) {
      const hooks = new Set(test.attempts.flatMap((a) => a.steps.map((st) => st.hook).filter(Boolean)));
      for (const hook of rule.hooks) check(hooks.has(hook), `${where}: no steps from hook "${hook}"`);
    }
  }
}

for (const key of expected.environmentKeys ?? []) {
  check(report.environment.custom?.[key] !== undefined, `environment: missing custom value "${key}"`);
}

check(!html.includes('__LUMYN_DATA__'), 'index.html still contains the data placeholder');
check(html.includes('"schemaVersion"'), 'index.html does not embed the report data');

const where = report.environment.browser?.name ?? (projects > 1 ? `(${projects} projects)` : '');
const label = `${report.environment.framework.name} ${where}`.trim();
if (failures.length > 0) {
  console.error(`✖ Lumyn report check failed for ${label}:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(
  `✔ Lumyn report OK for ${label}: ${s.total} tests, ${steps} steps, ${screenshots.length} screenshots, ${consoleEntries} console entries`,
);
