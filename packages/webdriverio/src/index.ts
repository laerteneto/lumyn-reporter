/**
 * Lumyn: WebdriverIO adapter. Register it as a service in your WebdriverIO config:
 *
 *   services: [['@lumyn/webdriverio', { reportTitle: 'My App E2E Tests' }]],
 *
 * The service adds the Lumyn reporter to every worker by itself, cleans the results when the run starts and
 * generates the HTML report when it ends.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA_VERSION,
  ResultsWriter,
  generateReportSafely,
  recorderShell,
  stableId,
  toPosix,
  resolveHistoryOptions,
  resolveQuarantineOption,
  type LumynGateOptions,
  type LumynHistoryOptions,
} from '@lumyn/core';
import { collector, hookLabel, type AssertionInfo, type BidiLogEntry, type BidiNetworkEvent } from './collector';
import { LumynReporter, browserName, environmentOf, type LumynReporterOptions } from './reporter';
import { REPLAY_BINDING, REPLAY_SNAPSHOT } from './shared';
import { installScript, READ_SCRIPT, type PageData } from './classic';
import { FrameRecorder, hasFfmpeg } from './video';

export interface LumynWebdriverioOptions {
  /** Where raw results are written, relative to the folder of the WebdriverIO config. Default: `lumyn-results`. */
  resultsDir?: string;
  /** Where the HTML report is generated, relative to the folder of the config. Default: `lumyn-report`. */
  reportDir?: string;
  /** Title shown in the report. Default: `Lumyn Test Report`. */
  reportTitle?: string;
  /** Delete previous results when the run starts. Default: `true`. */
  cleanResults?: boolean;
  /** Generate the HTML report when the run ends. Default: `true`. */
  generateReport?: boolean;
  /** Extra environment information shown in the report, e.g. `{ 'App version': '2.4.1' }`. */
  environment?: Record<string, string>;
  /** Take a screenshot of the page when a test fails (each failed attempt gets its own). Default: `true`. */
  screenshotOnFailure?: boolean;
  /**
   * Replay: a recording of the page that plays back inside the report, step by step. `on-failure` (default) keeps
   * it for the attempts that failed, `always` for every attempt, `false` records nothing. It needs a browser with
   * WebDriver BiDi.
   */
  replay?: 'on-failure' | 'always' | false;
  /**
   * A video of each attempt, kept for the ones that failed (`on-failure`) or for all (`always`). Default: `false`.
   * Firefox records it itself (the screencast of WebDriver BiDi). Chrome and Edge cannot yet, so there the adapter
   * takes pictures of the page while the attempt runs and `ffmpeg`, which has to be installed, makes the video.
   * Without either, the run goes on without videos and says so once.
   */
  video?: 'on-failure' | 'always' | false;
  /**
   * History between runs (trends, flaky score, "since last run"). Default: a local file, `.lumyn/history.json`.
   * In CI keep that folder between runs or choose a storage; `false` turns history off.
   */
  history?: LumynHistoryOptions | false;
  /**
   * Rules of the traffic light shown at the top of the report (ready for release, release with care, not ready):
   * health score thresholds and the severities whose failure blocks a release. `false` hides the traffic light.
   * Use `npx lumyn gate` in CI to fail the build when it is red.
   */
  gates?: LumynGateOptions | false;
  /**
   * Tests in quarantine: they still run and show in the report, but their failures don't count in the health score
   * or the traffic light. Path of the quarantine file (default: `lumyn.quarantine.json` in the project root, when it
   * exists); `false` ignores the file.
   */
  quarantine?: string | false;
}

/** The parts of the WebdriverIO config this adapter reads. */
interface WdioConfig {
  rootDir?: string;
  capabilities?: unknown;
  reporters?: unknown[];
  waitforTimeout?: unknown;
}

function adapterVersion(): string {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const rootOf = (config: WdioConfig | undefined) => resolve(config?.rootDir ?? process.cwd());

/**
 * The name that keeps the results of one capability apart, when the config has more than one: its browser, with
 * its position when two capabilities use the same browser. A worker id is `<capability>-<spec>`.
 */
export function projectOf(capabilities: unknown, cid: string): string | undefined {
  if (!Array.isArray(capabilities) || capabilities.length < 2) return undefined;
  const index = Number(cid.split('-')[0]);
  // A capability can be plain, W3C (`alwaysMatch`) or wrapped with options of its own (`capabilities`).
  type Capability = { browserName?: unknown; alwaysMatch?: Capability; capabilities?: Capability } | undefined;
  const names = capabilities.map((entry: Capability, position) => {
    const name = entry?.browserName ?? entry?.alwaysMatch?.browserName ?? entry?.capabilities?.browserName;
    return browserName(name) ?? `capability ${position + 1}`;
  });
  const name = names[index];
  if (!name) return undefined;
  return names.filter((other) => other === name).length > 1 ? `${name} ${index + 1}` : name;
}

/** Runs once per test run, in the main process. */
export class LumynLauncher {
  private readonly options: LumynWebdriverioOptions;
  private rootDir: string;
  private readonly capabilities: unknown;

  constructor(options: LumynWebdriverioOptions = {}, capabilities?: unknown, config?: WdioConfig) {
    this.options = options ?? {};
    this.rootDir = rootOf(config);
    this.capabilities = capabilities;
  }

  private get resultsDir(): string {
    return resolve(this.rootDir, this.options.resultsDir ?? 'lumyn-results');
  }

  onPrepare(config?: WdioConfig): void {
    if (config?.rootDir) this.rootDir = rootOf(config);
    new ResultsWriter(this.resultsDir).prepare(this.options.cleanResults !== false);
  }

  /**
   * A worker that ends badly without results: it crashed or was killed before its reporter could write them. The
   * spec file goes into the report with a note, so a run that lost a file is never a report with that file missing.
   * (A session that cannot start is not this case: there the reporter still runs and writes WebdriverIO's error.)
   */
  onWorkerEnd(cid: string, exitCode?: number, specs: string[] = []): void {
    if (!exitCode) return;
    const writer = new ResultsWriter(this.resultsDir);
    const project = projectOf(this.capabilities, cid);
    const index = Number(cid.split('-')[0]);
    const entry = Array.isArray(this.capabilities) ? this.capabilities[index] : undefined;
    // Plain, W3C (`alwaysMatch`) or wrapped with options of its own (`capabilities`), as in `projectOf`.
    const capability = entry?.alwaysMatch ?? entry?.capabilities ?? entry;
    for (const spec of specs) {
      let path = spec;
      try {
        if (spec.startsWith('file://')) path = fileURLToPath(spec);
      } catch {
        continue;
      }
      const relativePath = toPosix(relative(this.rootDir, path));
      const id = stableId(relativePath, project ?? '');
      if (existsSync(join(this.resultsDir, `spec-${id}.json`))) continue;
      const runId = randomUUID();
      const now = Date.now();
      writer.writeSpec({
        schemaVersion: SCHEMA_VERSION,
        id,
        runId,
        relativePath,
        name: relativePath.split('/').pop() ?? relativePath,
        project,
        startedAt: now,
        durationMs: 0,
        tests: [],
        error:
          'The WebdriverIO worker of this spec file ended before it reported any result (it crashed or was stopped). The cause is in the output of the run.',
      });
      writer.writeRun({
        schemaVersion: SCHEMA_VERSION,
        runId,
        title: this.options.reportTitle,
        startedAt: now,
        finishedAt: now,
        environment: environmentOf(this.rootDir, capability, undefined, this.options.environment),
      });
    }
  }

  onComplete(): void {
    if (this.options.generateReport === false) return;
    generateReportSafely({
      resultsDir: this.resultsDir,
      outDir: resolve(this.rootDir, this.options.reportDir ?? 'lumyn-report'),
      title: this.options.reportTitle,
      generator: { name: '@lumyn/webdriverio', version: adapterVersion() },
      history: resolveHistoryOptions(this.options.history, this.rootDir),
      gates: this.options.gates,
      quarantine: resolveQuarantineOption(this.options.quarantine, this.rootDir),
    });
  }
}

/** The part of the `browser` object this adapter uses. */
/** The commands after which a session without WebDriver BiDi is asked for the URL of the page. */
const MOVES_THE_PAGE = new Set([
  'url',
  'click',
  'doubleClick',
  'back',
  'forward',
  'refresh',
  'keys',
  'switchWindow',
  'newWindow',
  'closeWindow',
]);

/** The commands that can take the test away from the page, with what the page gathered and was not read yet. */
const LEAVES_THE_PAGE = new Set(['url', 'back', 'forward', 'refresh', 'switchWindow', 'closeWindow', 'reloadSession']);

interface WdioBrowser {
  takeScreenshot(): Promise<string>;
  getUrl?(): Promise<string>;
  /** True when the session speaks WebDriver BiDi (the default since WebdriverIO 9, where the browser has it). */
  isBidi?: boolean;
  sessionSubscribe?(params: { events: string[] }): Promise<unknown>;
  on?(event: string, listener: (payload: unknown) => void): unknown;
  execute?(script: string): Promise<unknown>;
  /** Adds a script to every page the tab loads; the script sends data back through its last parameter. */
  addInitScript?(
    script: (...args: never[]) => void,
  ): Promise<{ on(event: 'data', listener: (data: unknown) => void): unknown }>;
  /** WebDriver BiDi `script.addPreloadScript`: a function the browser runs in every page of the contexts. */
  scriptAddPreloadScript?(params: { functionDeclaration: string; contexts?: string[] }): Promise<unknown>;
  getWindowHandle?(): Promise<string>;
  /** WebDriver BiDi screencast: the browser records the tab into a file of `destinationFolder`. */
  browsingContextStartScreencast?(params: {
    context: string;
    destinationFolder: string;
  }): Promise<{ screencast: string; path: string }>;
  browsingContextStopScreencast?(params: { screencast: string }): Promise<{ path?: string } | undefined>;
  /** WebDriver BiDi screenshot of a tab, as base64. */
  browsingContextCaptureScreenshot?(params: {
    context: string;
    format?: { type: string; quality?: number };
  }): Promise<{ data: string }>;
}

const BIDI_EVENTS = [
  'log.entryAdded',
  'network.beforeRequestSent',
  'network.responseStarted',
  'network.responseCompleted',
  'network.fetchError',
];
/** Where the page is, for the URL of each step. Asked for one by one: a browser may not have all of them. */
const URL_EVENTS = ['browsingContext.load', 'browsingContext.fragmentNavigated', 'browsingContext.historyUpdated'];

/**
 * Runs in every worker: it registers the reporter with the options of the service, and gathers what the reporter
 * is not told (the commands as the test wrote them, the assertions, a screenshot of each failure).
 */
export default class LumynService {
  private readonly options: LumynWebdriverioOptions;
  private browser?: WdioBrowser;
  /** The video being recorded, and the folder of this worker the browser writes it to. */
  private screencast?: { id: string; path: string };
  /** The video being made of pictures of the page, where the browser records none. */
  private frames?: FrameRecorder;
  private videoMode?: 'screencast' | 'frames';
  private screencastError?: string;
  private videoCount = 0;
  private videoDir?: string;
  private videoUnavailable = false;
  /** Whether the failure of the attempt that is running already has its picture. */
  private pictured = false;
  /** Whether ffmpeg can be run, asked once. */
  private encoder?: boolean;
  /** A session without WebDriver BiDi: the console, the requests and the replay come from a script in the page. */
  private classic = false;
  /** The script that starts rrweb's recorder in the page of such a session. */
  private pageRecorder = '';
  /** The last picture of the page of such a session, which its video is made of. */
  private picture?: string;
  private picturing = false;

  constructor(options: LumynWebdriverioOptions = {}) {
    this.options = options ?? {};
  }

  // WebdriverIO starts the reporters of a worker right after this hook.
  beforeSession(config: WdioConfig, _capabilities: unknown, _specs: string[], cid: string): void {
    if (typeof config.waitforTimeout === 'number') collector.waitTimeout = config.waitforTimeout;
    const reporters = (config.reporters ??= []);
    const registered = reporters.some((entry) => (Array.isArray(entry) ? entry[0] : entry) === LumynReporter);
    if (registered) return;
    const options: LumynReporterOptions = {
      resultsDir: this.options.resultsDir,
      rootDir: rootOf(config),
      reportTitle: this.options.reportTitle,
      environment: this.options.environment,
      project: projectOf(config.capabilities, cid),
      replay: this.options.replay,
      video: this.options.video,
    };
    reporters.push([LumynReporter, options]);
  }

  async before(_capabilities: unknown, _specs: unknown, browser?: WdioBrowser): Promise<void> {
    this.browser = browser;
    collector.muted = true;
    try {
      await this.listen(browser);
    } catch {
      // The browser refused the subscription: the report just has no console and no requests.
    }
    try {
      if (this.options.replay !== false) await this.record(browser);
      await this.gatherInPage(browser);
    } catch (error) {
      console.warn('[lumyn] The page could not be recorded for the replay:', error);
    } finally {
      collector.muted = false;
    }
    // The commands WebdriverIO ran to set the session up belong to no test.
    collector.drain();
    // Nothing was recorded yet: the first page the tests open brings its own picture.
    collector.needsSnapshot = false;
  }

  /** The console of the application and its requests come as WebDriver BiDi events, where the browser has them. */
  private async listen(browser?: WdioBrowser): Promise<void> {
    if (!browser?.isBidi || !browser.sessionSubscribe || !browser.on) return;
    await browser.sessionSubscribe({ events: BIDI_EVENTS });
    browser.on('log.entryAdded', (entry) => collector.logEntry(entry as BidiLogEntry));
    browser.on('network.beforeRequestSent', (event) => collector.requestStart(event as BidiNetworkEvent));
    browser.on('network.responseStarted', (event) => collector.requestAnswered(event as BidiNetworkEvent));
    browser.on('network.responseCompleted', (event) => collector.requestEnd(event as BidiNetworkEvent));
    browser.on('network.fetchError', (event) => collector.requestFailed(event as BidiNetworkEvent));
    collector.capturing = true;
    await this.followUrl(browser);
  }

  /** Keeps the URL of the page, which each step records. A browser without one of the events just tells less. */
  private async followUrl(browser: WdioBrowser): Promise<void> {
    if (!browser.sessionSubscribe || !browser.on) return;
    browser.on('browsingContext.contextCreated', (event) => collector.frameCreated(event as object));
    try {
      await browser.sessionSubscribe({ events: ['browsingContext.contextDestroyed'] });
      browser.on('browsingContext.contextDestroyed', (event) => collector.contextClosed(event as object));
    } catch {
      // Not an event of this browser: the URL of a closed tab stays until the test opens another page.
    }
    for (const name of URL_EVENTS) {
      try {
        await browser.sessionSubscribe({ events: [name] });
        browser.on(name, (event) => collector.navigated(event as object));
      } catch {
        // Not an event of this browser.
      }
    }
  }

  /**
   * A session without WebDriver BiDi (Safari): from here on a script in the page keeps its console, its requests
   * and the events of the recorder, and `readPage` fetches them after each command of the test.
   */
  private async gatherInPage(browser?: WdioBrowser): Promise<void> {
    if (!browser || browser.isBidi || !browser.execute) return;
    this.classic = true;
    collector.capturing = true;
    if (this.options.replay === false) return;
    const shell = recorderShell(REPLAY_BINDING, { snapshot: REPLAY_SNAPSHOT });
    this.pageRecorder = `${shell.before}${await this.recorderSource()}${shell.after}`;
    collector.recordingPage = true;
  }

  /**
   * Fetches what the page gathered, and adds the script to a page that does not have it yet (a new one). It runs
   * inside the hooks of the service, where WebdriverIO reports no command, or with the collector muted.
   */
  private async readPage(leaving = false): Promise<void> {
    const browser = this.browser;
    if (!this.classic || !browser?.execute) return;
    const muted = collector.muted;
    collector.muted = true;
    try {
      const data = ((await browser.execute(READ_SCRIPT)) ?? {}) as PageData;
      // (Not to a page the test is about to leave.)
      if (data.missing && !leaving) await browser.execute(installScript(this.pageRecorder));
      else if (!data.missing) collector.pageData(data, Date.now() - (data.now ?? Date.now()));
      if (this.picturing) this.picture = await browser.takeScreenshot();
    } catch {
      // No page to read (a dialog is open, the window is gone): what it gathered is read after the next command.
    } finally {
      collector.muted = muted;
    }
  }

  /** The source of rrweb's recorder. It is loaded only when a page is going to be recorded. */
  protected async recorderSource(): Promise<string> {
    return (await import('./recorder-source')).default;
  }

  /**
   * Records the page for the replay: rrweb's recorder runs inside every page the tab loads and sends its events
   * here. Two scripts are added to the tab, in this order:
   *
   * - `addInitScript` gives the page a function that sends data back. WebdriverIO names the channel of those
   *   messages after the whole text of the script, and that name travels with every message: with the recorder
   *   (76 KB) in it, each event weighed over 100 KB and a test took 70 ms longer. So this script only has one line.
   * - The recorder itself goes in a preload script, which the browser runs as it is.
   */
  private async record(browser?: WdioBrowser): Promise<void> {
    if (!browser?.isBidi || !browser.addInitScript || !browser.scriptAddPreloadScript || !browser.getWindowHandle) {
      return;
    }
    const source = await this.recorderSource();
    const binding = `window[${JSON.stringify(REPLAY_BINDING)}] = function (type, json) { emit(json); };`;
    const script = await browser.addInitScript(new Function('emit', binding) as () => void);
    script.on('data', (json) => {
      if (typeof json === 'string') collector.replayEvent(json);
    });
    const shell = recorderShell(REPLAY_BINDING, { snapshot: REPLAY_SNAPSHOT });
    await browser.scriptAddPreloadScript({
      functionDeclaration: `function () {\n${shell.before}${source}${shell.after}\n}`,
      // The tab the session starts with, like the init script: another tab would have no way to send its events.
      contexts: [await browser.getWindowHandle()],
    });
    collector.recordingPage = true;
  }

  /**
   * The tests of a file share one page. When a test starts on the page the test before it left, the page is
   * recorded whole again, so the recording of this test can be played by itself.
   */
  private async freshSnapshot(): Promise<void> {
    if (!collector.needsSnapshot || !this.browser?.execute) return;
    collector.needsSnapshot = false;
    collector.muted = true;
    try {
      const name = JSON.stringify(REPLAY_SNAPSHOT);
      await this.browser.execute(`var again = window[${name}]; if (typeof again === 'function') again();`);
    } catch {
      // No page to record (the session is gone, a dialog is open…): the attempt may end up without a replay.
    } finally {
      collector.muted = false;
    }
  }

  /** A recorder that turns pictures of the page into a video. Tests replace it, so they need no ffmpeg. */
  protected frameRecorder(capture: () => Promise<string>, path: string, codec?: 'mjpeg' | 'png'): FrameRecorder {
    return new FrameRecorder(capture, path, undefined, undefined, undefined, codec);
  }

  protected hasEncoder(): boolean {
    return hasFfmpeg();
  }

  /**
   * Starts the video of an attempt. The browser records it itself where it can (the screencast of WebDriver BiDi,
   * which Firefox has). Where it cannot, the adapter takes pictures of the page while the attempt runs and ffmpeg
   * makes the video of them. With neither, the run goes on without videos and says so once.
   */
  private async startVideo(): Promise<void> {
    const browser = this.browser;
    if (!this.options.video || this.videoUnavailable || this.screencast || this.frames) return;
    if (this.classic) return this.startPagedVideo();
    if (!browser?.isBidi || !browser.getWindowHandle) return;
    const muted = collector.muted;
    collector.muted = true;
    try {
      this.videoDir ??= mkdtempSync(join(tmpdir(), 'lumyn-wdio-video-'));
      const context = await browser.getWindowHandle();
      if (this.videoMode !== 'frames' && browser.browsingContextStartScreencast) {
        try {
          const started = await browser.browsingContextStartScreencast({ context, destinationFolder: this.videoDir });
          this.screencast = { id: started.screencast, path: started.path };
          this.videoMode = 'screencast';
          return;
        } catch (error) {
          // Chrome and Edge answer "not implemented" today: from here on, pictures of the page.
          this.screencastError = String((error as { message?: unknown } | undefined)?.message ?? error).split('\n')[0];
        }
      }
      this.videoMode = 'frames';
      if (!browser.browsingContextCaptureScreenshot || !(this.encoder ??= this.hasEncoder())) {
        this.videoUnavailable = true;
        console.warn(
          '[lumyn] No video of the tests: this browser cannot record one by itself' +
            (this.screencastError ? ` (${this.screencastError})` : '') +
            ', and ffmpeg, which makes one from pictures of the page, was not found. Install ffmpeg to get videos here.',
        );
        return;
      }
      const capture = browser.browsingContextCaptureScreenshot.bind(browser);
      // These pictures are taken while the test runs its own commands: they are never steps.
      collector.silent.add('browsingContextCaptureScreenshot');
      this.videoCount += 1;
      this.frames = this.frameRecorder(
        async () => (await capture({ context, format: { type: 'image/jpeg', quality: 0.6 } })).data,
        join(this.videoDir, `video-${this.videoCount}.webm`),
      );
      this.frames.start();
    } catch (error) {
      this.videoUnavailable = true;
      console.warn('[lumyn] No video of the tests:', error);
    } finally {
      collector.muted = muted;
    }
  }

  /**
   * The video of a session without WebDriver BiDi: a picture of the page is taken after each command of the test
   * (see `readPage`), and the video shows the last one until the next comes. It needs ffmpeg.
   */
  private async startPagedVideo(): Promise<void> {
    if (!(this.encoder ??= this.hasEncoder())) {
      this.videoUnavailable = true;
      console.warn(
        '[lumyn] No video of the tests: ffmpeg, which makes one from pictures of the page, was not found. Install ffmpeg to get videos here.',
      );
      return;
    }
    this.videoDir ??= mkdtempSync(join(tmpdir(), 'lumyn-wdio-video-'));
    this.videoCount += 1;
    this.picturing = true;
    await this.readPage();
    this.frames = this.frameRecorder(
      async () => this.picture ?? '',
      join(this.videoDir, `video-${this.videoCount}.webm`),
      'png',
    );
    this.frames.start();
  }

  /** Ends the video and hands its file to the reporter, which keeps it or not once it knows how the attempt ended. */
  private async stopVideo(): Promise<void> {
    let path: string | undefined;
    if (this.frames) {
      const recorder = this.frames;
      this.frames = undefined;
      this.picturing = false;
      path = await recorder.stop().catch(() => undefined);
    } else if (this.screencast && this.browser?.browsingContextStopScreencast) {
      const video = this.screencast;
      this.screencast = undefined;
      const muted = collector.muted;
      collector.muted = true;
      try {
        const stopped = await this.browser.browsingContextStopScreencast({ screencast: video.id });
        path = stopped?.path ?? video.path;
      } catch {
        // The session is gone: there is no video of this attempt.
      } finally {
        collector.muted = muted;
      }
    }
    if (!path) return;
    // A video nobody collected (the attempt before this one never reported) is replaced, and its file removed.
    if (collector.video) rmSync(collector.video.path, { force: true });
    collector.video = { path };
  }

  /** An attempt is about to start: a fresh picture of the page for the replay, and its video. */
  private async attemptStart(): Promise<void> {
    this.pictured = false;
    await this.freshSnapshot();
    await this.startVideo();
  }

  /**
   * `browser.reloadSession()` starts a new browser session. The console and the requests keep coming, but the
   * scripts added to the page belong to the session that ended: the recorder is added again.
   */
  async onReload(): Promise<void> {
    if (this.options.replay === false || !collector.recordingPage) return;
    const muted = collector.muted;
    collector.muted = true;
    try {
      await this.record(this.browser);
    } catch {
      // The new session refuses the script: the tests go on, without a replay from here on.
    } finally {
      collector.muted = muted;
    }
  }

  // The tests are over: closing the session is not a step of the last one.
  async after(): Promise<void> {
    await this.stopVideo();
    collector.muted = true;
    if (this.videoDir) rmSync(this.videoDir, { recursive: true, force: true });
  }

  async beforeHook(test?: { title?: string }, _context?: unknown, hookName?: string): Promise<void> {
    const hook = hookLabel(hookName, test?.title);
    // A `before` hook is where an attempt starts; an `after` hook runs when its video is already done.
    if (hook?.startsWith('before')) await this.attemptStart();
    else await this.freshSnapshot();
    collector.hook = hook;
  }

  async beforeTest(): Promise<void> {
    await this.attemptStart();
  }

  // A hook that fails stops its test before `afterTest`: the picture of that failure is taken here.
  async afterHook(_test?: unknown, _context?: unknown, result?: { passed?: boolean; error?: unknown }): Promise<void> {
    if (result && (result.passed === false || result.error)) {
      await this.readPage();
      await this.failureScreenshot();
      await this.stopVideo();
    }
    collector.hook = undefined;
  }

  // Cucumber has no `beforeTest`/`afterTest`: a scenario is what starts and ends an attempt there.
  async beforeScenario(): Promise<void> {
    await this.attemptStart();
  }

  async afterScenario(_world?: unknown, result?: { passed?: boolean }): Promise<void> {
    await this.readPage();
    if (result?.passed === false) await this.failureScreenshot();
    await this.stopVideo();
  }

  async beforeCommand(name: string, args: unknown[]): Promise<void> {
    // Without WebDriver BiDi, what the page gathered goes away with it: it is fetched before the test leaves.
    if (this.classic && !collector.busy && !collector.muted && LEAVES_THE_PAGE.has(name)) await this.readPage(true);
    collector.commandStart(name, args);
  }

  async afterCommand(name: string, args: unknown[], result: unknown, error?: unknown): Promise<void> {
    collector.commandEnd(name, args, result, error);
    // Without WebDriver BiDi (Safari) no event tells where the page went: the browser is asked after the
    // commands that can change the page. WebdriverIO waits for this hook, and runs no hooks for what it calls.
    const browser = this.browser;
    if (!browser || browser.isBidi) return;
    // Once the outer command ended: finding an element (`$`) changes nothing in the page.
    if (this.classic && !collector.busy && !collector.muted && !name.startsWith('$')) await this.readPage();
    if (!browser.getUrl || !MOVES_THE_PAGE.has(name)) return;
    try {
      collector.navigated({ url: await browser.getUrl() });
    } catch {
      // The window is gone or the page is loading: the steps keep the last URL known.
    }
  }

  beforeAssertion(info: AssertionInfo): void {
    collector.assertionStart(info);
  }

  afterAssertion(info: AssertionInfo): void {
    collector.assertionEnd(info);
  }

  // WebdriverIO waits for this hook before it reports the result, so the screenshot reaches the failed attempt.
  async afterTest(
    _test: unknown,
    _context: unknown,
    result?: { passed?: boolean; skipped?: boolean; retries?: { attempts?: unknown } },
  ): Promise<void> {
    collector.testRerun(result?.retries?.attempts);
    await this.readPage();
    // A test that left itself out (`this.skip()`) did not pass, and did not fail either: no picture of a failure.
    if (result?.passed === false && !result.skipped) await this.failureScreenshot();
    await this.stopVideo();
  }

  private async failureScreenshot(): Promise<void> {
    // One picture per attempt: a failing hook and the end of its scenario both come here.
    if (this.options.screenshotOnFailure === false || !this.browser || this.pictured) return;
    this.pictured = true;
    collector.muted = true;
    try {
      const base64 = await this.browser.takeScreenshot();
      collector.screenshot({ name: 'failure.png', base64, takenAt: Date.now() });
    } catch {
      // No page to capture (the session is gone, a dialog is open…): the failure is reported without a picture.
    } finally {
      collector.muted = false;
    }
  }
}

// WebdriverIO looks for the launcher service under this name.
export { LumynLauncher as launcher, LumynReporter, LumynService };
export { mergeSpecAttempts, parseWdioError, type LumynReporterOptions } from './reporter';
