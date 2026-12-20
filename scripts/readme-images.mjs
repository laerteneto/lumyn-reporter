#!/usr/bin/env node
// Retakes the images of the READMEs (docs/images) from the Cypress demo.
//
//   pnpm build
//   pnpm demo:cypress
//   pnpm readme:images                 # or: node scripts/readme-images.mjs --out some/folder
//
// The script reads examples/cypress-demo/lumyn-results. The run has to be on Chrome (the browser of
// `pnpm demo:cypress`), because the images show the name of the browser.
//
// The report is generated again in a temporary folder with a made-up history, so the images show a new failure, a
// fixed test and a trend. The demo's own history (.lumyn/history.json) is not read or changed. It needs the
// Chromium of Playwright (`pnpm --filter @lumyn/core exec playwright install chromium`) and `ffmpeg` on the PATH,
// which shrinks the screenshots and builds the GIF of the replay. The image of the pull request comment is not
// taken here: it is a screenshot of a real comment on GitHub, made by this repository's CI.
//
// Each adapter README opens with the overview of a run of its own framework. Those images come from the other
// demos, one at a time, after the demo ran:
//
//   pnpm demo:playwright && node scripts/readme-images.mjs --overview playwright
//
// which writes only docs/images/overview-playwright.png (also: webdriverio, jest, vitest).
/* global document */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? (process.argv[index + 1] ?? '') : undefined;
};
/** The framework whose overview is taken alone (`--overview playwright`), or nothing for the images of Cypress. */
const only = flag('--overview');
const framework = only ?? 'cypress';
const demo = join(root, `examples/${framework}-demo`);
const cli = join(root, 'packages/lumyn/dist/cli.js');
const out = resolve(flag('--out') ?? join(root, 'docs/images'));

// Playwright is a dev dependency of the core package (it runs the report's browser tests).
const { chromium } = createRequire(join(root, 'packages/lumyn/package.json'))('@playwright/test');

const DAY = 24 * 60 * 60 * 1000;
/** Screenshots are taken at twice the size, so text stays sharp on high-density screens. */
const SCALE = 2;

function fail(message) {
  console.error(`readme-images: ${message}`);
  process.exit(1);
}

if (!existsSync(cli)) fail('packages/lumyn/dist is missing: run `pnpm build` first.');
const runOnChrome = `pnpm demo:${framework}`;
if (!existsSync(join(demo, 'lumyn-results'))) fail(`no ${framework} demo results: run \`${runOnChrome}\` first.`);
if (spawnSync('ffmpeg', ['-version']).status !== 0) fail('ffmpeg was not found on the PATH.');

const work = mkdtempSync(join(tmpdir(), 'lumyn-readme-'));
const reportDir = join(work, 'report');
const historyFile = join(work, 'history.json');

function generateReport() {
  execFileSync(
    process.execPath,
    [
      cli,
      'generate',
      '--results',
      join(demo, 'lumyn-results'),
      '--output',
      reportDir,
      '--title',
      'Lumyn Shop',
      '--history',
      historyFile,
      ...(existsSync(join(demo, 'lumyn.quarantine.json')) ? ['--quarantine', join(demo, 'lumyn.quarantine.json')] : []),
    ],
    { stdio: 'ignore' },
  );
  return JSON.parse(readFileSync(join(reportDir, 'report.json'), 'utf8'));
}

/**
 * Fourteen past runs, one a day, that tell a short story: everything passes, the admin tests arrive (and fail, which
 * is why they are in quarantine), the cart total breaks three runs ago, and the last run has a login failure that
 * the current run no longer has. The checkout failure of the current run is new.
 */
function seedHistory(report) {
  const history = JSON.parse(readFileSync(historyFile, 'utf8'));
  const current = history.runs[history.runs.length - 1];
  const all = report.specs.flatMap((spec) => spec.tests);
  // A test can be there once per browser (the Playwright demo runs three): the story is told for each of them.
  const idsOf = (title) => all.filter((test) => test.title.startsWith(title)).map((test) => test.id);
  const idOf = (title) => {
    const [id] = idsOf(title);
    if (!id) fail(`the demo has no test called "${title}": update seedHistory().`);
    return id;
  };
  // The browser demos share these tests. The unit demos have others: there the first failed test is the one that
  // broke three runs ago, the other failures are new, and the first test that passes is the one just fixed.
  const failed = all.filter((test) => test.status === 'failed').map((test) => test.id);
  const named = (title, fallback) => (idsOf(title).length > 0 ? idsOf(title) : fallback);
  const cartTotal = named('calculates the cart total', failed.slice(0, 1));
  const checkout = named('places an order with many items', failed.slice(1));
  const wrongPassword = named(
    'shows an error with a wrong password',
    all
      .filter((test) => test.status === 'passed' && !test.flaky)
      .slice(0, 1)
      .map((test) => test.id),
  );
  const flaky = named(
    'loads the shop eventually',
    all.filter((test) => test.flaky).map((test) => test.id),
  );
  const admin = [...idsOf('lists users'), ...idsOf('removes a user')];

  const past = [];
  for (let i = 0; i < 14; i++) {
    const tests = {};
    for (const [id, now] of Object.entries(current.tests)) {
      if (admin.includes(id) && i < 8) continue;
      // Durations move a little from run to run, always the same way, so the images don't change between captures.
      const jitter = 1 + (((i * 7 + id.charCodeAt(0)) % 9) - 4) / 100;
      const passed = { s: 'passed', d: Math.round(Math.min(now.d, 900) * jitter), p: now.p };
      let result = { ...now, d: Math.round(now.d * jitter) };
      if (cartTotal.includes(id) && i < 11) result = passed;
      if (checkout.includes(id)) result = passed;
      if (flaky.includes(id) && ![2, 6, 9, 12].includes(i)) result = passed;
      if (wrongPassword.includes(id) && i === 13) {
        result = {
          s: 'failed',
          d: 4310,
          c: 'element',
          p: now.p,
          e: 'Timed out retrying after 4000ms: Expected to find element: `#login-error`, but never found it.',
          k: 'readme-images',
        };
      }
      tests[id] = result;
    }
    const results = Object.values(tests);
    const count = (status) => results.filter((r) => r.s === status).length;
    const passedCount = count('passed');
    const failedCount = count('failed');
    past.push({
      id: `readme-images-${i}`,
      startedAt: current.startedAt - (14 - i) * DAY + ((i * 37) % 50) * 60_000,
      durationMs: results.reduce((sum, r) => sum + r.d, 0),
      stats: {
        total: results.length,
        passed: passedCount,
        failed: failedCount,
        flaky: results.filter((r) => r.f).length,
        skipped: count('skipped'),
        pending: count('pending'),
        passRate: Math.round((passedCount / (passedCount + failedCount)) * 1000) / 10,
      },
      specs: current.specs,
      tests,
    });
  }
  writeFileSync(historyFile, JSON.stringify({ ...history, runs: past }));
  if (only) return {};
  return { cartTotal: cartTotal[0], checkout: checkout[0], requests: idOf('shows recommended products') };
}

/** 256 colors are enough for the interface, and the file gets three to four times smaller. */
function shrinkPng(file) {
  const small = `${file}.small.png`;
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    file,
    '-vf',
    'split[a][b];[a]palettegen=max_colors=256:stats_mode=single[p];[b][p]paletteuse=dither=none',
    small,
  ]);
  // Each file is read once and the sizes compared in memory, so nothing depends on a check made earlier.
  const [before, after] = [readFileSync(file), readFileSync(small)];
  if (after.length < before.length) writeFileSync(file, after);
  rmSync(small);
}

/** The detail panel scrolls on its own, so a very tall window is what shows a whole test at once. */
const TALL = 5000;

async function openReport(browser, { theme = 'light', width = 1440, height = TALL, hash = '', video } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: video ? 1 : SCALE,
    colorScheme: theme,
    recordVideo: video ? { dir: video, size: { width, height } } : undefined,
  });
  await context.addInitScript((value) => {
    localStorage.setItem('lumyn:locale', 'en');
    localStorage.setItem('lumyn:theme', value);
  }, theme);
  const page = await context.newPage();
  const openedAt = Date.now();
  await page.goto(pathToFileURL(join(reportDir, 'index.html')).href + hash);
  await page.evaluate(() => document.fonts.ready);
  return { context, page, openedAt };
}

/** A screenshot of the page from the top of one element to the bottom of another, as wide as the detail panel. */
async function capture(page, name, { from, to = from, padding = 16 }) {
  const panel = await page.locator('main').boundingBox();
  const first = await from.boundingBox();
  const last = await to.boundingBox();
  if (!panel || !first || !last) fail(`could not find what to capture for ${name}.`);
  const top = Math.max(first.y - padding, panel.y);
  const file = join(out, name);
  await page.screenshot({
    path: file,
    clip: { x: panel.x, y: top, width: panel.width, height: last.y + last.height + padding - top },
  });
  shrinkPng(file);
}

async function overview(browser) {
  const { context, page } = await openReport(browser, { width: 1280, height: 920 });
  await page.getByTestId('compare-with').waitFor();
  const file = join(out, only ? `overview-${only}.png` : 'overview.png');
  await page.screenshot({ path: file });
  shrinkPng(file);
  await context.close();
}

/** The Insights tab: the trend of the last runs, the most unstable tests, the practices and the slowest tests. */
async function insights(browser) {
  const { context, page } = await openReport(browser, { hash: '#/insights' });
  const tabs = page.getByRole('tablist');
  await tabs.waitFor();
  const slowest = page
    .locator('main div.grid')
    .filter({ has: page.getByText('Slowest tests') })
    .last();
  await capture(page, 'insights.png', { from: tabs, to: slowest });
  await context.close();
}

async function failedTest(browser, id) {
  const { context, page } = await openReport(browser, { hash: `#/test/${id}` });
  const analysis = page.getByTestId('failure-analysis');
  await analysis.waitFor();
  // What failed and the likely cause, from the title of the test down.
  await capture(page, 'failure.png', { from: page.locator('main'), to: analysis });
  // The last runs of the test: the table is closed at first.
  await page.getByTestId('test-timeline-toggle').click();
  await page.mouse.move(0, 0); // off the toggle, so it is not drawn as hovered
  const history = page
    .locator('main section')
    .filter({ has: page.getByTestId('test-timeline') })
    .last();
  await capture(page, 'test-history.png', { from: history });
  await context.close();
}

async function timeline(browser, id) {
  const { context, page } = await openReport(browser, { theme: 'dark', hash: `#/test/${id}` });
  const list = page.getByTestId('attempt-timeline');
  await list.waitFor();
  await capture(page, 'timeline.png', { from: page.getByRole('heading', { name: 'Timeline' }), to: list });
  await context.close();
}

/**
 * The replay of the new failure, walked through step by step: a video of the window, cut to the player and turned
 * into a GIF.
 */
async function replay(browser, id) {
  const videos = join(work, 'video');
  const { context, page, openedAt } = await openReport(browser, {
    width: 1280,
    height: 900,
    hash: `#/test/${id}`,
    video: videos,
  });
  const player = page.getByTestId('replay-player');
  await player.getByRole('button', { name: 'Play the replay' }).click();
  await page.locator('[data-testid="replay-player"][data-state="ready"]').waitFor();
  // The button plays from the failing step to the end; the GIF walks the whole test, so it starts again from the
  // first moment of the timeline, paused.
  await page
    .getByTestId('replay-time')
    .filter({ hasText: /^(.+) \/ \1$/ })
    .waitFor();
  await page
    .getByTestId('attempt-timeline')
    .locator('li')
    .first()
    .getByRole('button', { name: /^Show (this moment|step \d+) in the replay/ })
    .click();
  // The panel scrolls inside the window: bring the player to its top, clear of the header.
  await player.evaluate((element) => {
    const panel = element.closest('main');
    panel.scrollTop += element.getBoundingClientRect().top - panel.getBoundingClientRect().top - 16;
  });
  await page.waitForTimeout(500);
  const box = await player.boundingBox();
  if (!box) fail('could not find the replay player.');
  const from = (Date.now() - openedAt) / 1000;
  const time = page.getByTestId('replay-time');
  const next = player.getByRole('button', { name: 'Next step' });
  // Two steps can share a millisecond, so the end is when the position stays put twice in a row.
  let before = await time.textContent();
  for (let i = 0, still = 0; i < 40 && still < 2; i++) {
    await page.waitForTimeout(600);
    await next.click();
    const now = await time.textContent();
    still = now === before ? still + 1 : 0;
    before = now;
  }
  // The last step is not the end of the recording: play what is left.
  await page.waitForTimeout(600);
  await player.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(1500);
  const length = (Date.now() - openedAt) / 1000 - from;
  await context.close();
  const video = join(videos, readdirSync(videos)[0]);
  const crop = `crop=${Math.floor(box.width)}:${Math.floor(box.height)}:${Math.ceil(box.x)}:${Math.ceil(box.y)}`;
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-ss',
    from.toFixed(2),
    '-t',
    length.toFixed(2),
    '-i',
    video,
    '-vf',
    // The video has a frame only when the window changes, so the last one is held for the GIF to rest on it.
    `${crop},fps=8,tpad=stop_mode=clone:stop_duration=2,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none`,
    join(out, 'replay.gif'),
  ]);
}

mkdirSync(out, { recursive: true });
// The first report writes the current run to the history file: the past runs are made from it.
const first = generateReport();
const browserName = first.environment?.browser?.name;
// (The images of a unit test run name no browser, and the Playwright demo runs three at once.)
if (!only && browserName !== 'chrome') fail(`the demo results are from ${browserName}: run \`${runOnChrome}\` first.`);
const tests = seedHistory(first);
generateReport();

const browser = await chromium.launch();
try {
  await overview(browser);
  if (!only) {
    await insights(browser);
    await failedTest(browser, tests.cartTotal);
    await timeline(browser, tests.requests);
    await replay(browser, tests.checkout);
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

const written = only
  ? [`overview-${only}.png`]
  : ['overview.png', 'insights.png', 'test-history.png', 'failure.png', 'timeline.png', 'replay.gif'];
for (const name of written) {
  console.log(`${name.padEnd(18)} ${Math.round(statSync(join(out, name)).size / 1024)} KB`);
}
