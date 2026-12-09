/**
 * Replay: what the fixture and the reporter share. The fixture adds rrweb's recorder to the pages of a test and
 * keeps the events it sends; the recording of an attempt travels to the reporter as an attachment.
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import type { ReplayEvent } from '@lumyn/core';

/** Attachment written by the fixture with the recording of the page. */
export const REPLAY_ATTACHMENT = 'lumyn-replay';
export const REPLAY_CONTENT_TYPE = 'application/gzip';
/**
 * How the `replay` option of the reporter reaches the fixture: the reporter runs in the main process and the
 * fixture in the workers, which start later and inherit its environment.
 */
export const REPLAY_ENV = 'LUMYN_PLAYWRIGHT_REPLAY';
/** Function the page calls with each event. Not `__lumynReplay`: the report itself uses that name. */
export const REPLAY_BINDING = '__lumynRecord';

export type ReplayMode = 'on-failure' | 'always' | 'off';

/** Limits of one recording. A page that changes all the time could otherwise fill the memory of the worker. */
export const MAX_REPLAY_EVENTS = 50_000;
export const MAX_REPLAY_CHARS = 25_000_000;

/** rrweb event type that starts the recording of a document. */
const META = 4;

export function replayMode(value: string | undefined = process.env[REPLAY_ENV]): ReplayMode {
  return value === 'always' || value === 'off' ? value : 'on-failure';
}

/** The value of the reporter's `replay` option as the fixture reads it. */
export function replayModeOf(option: 'on-failure' | 'always' | false): ReplayMode {
  return option === false ? 'off' : option;
}

/**
 * The script added to every page of the test. It runs before the scripts of the page and starts the recorder,
 * which sends each event to the fixture through `binding`. The recorder is evaluated against a private object, so
 * it adds nothing to `window`.
 */
export function recorderScript(source: string, binding = REPLAY_BINDING): string {
  return `(function () {
  // Frames of the same site are part of the recording of their page, and other sites are left out.
  if (window.top !== window) return;
  try {
    var name = ${JSON.stringify(binding)};
    var early = window[name];
    var record;
    var stop;
    var snapshot = false;
    var emit = function (event) {
      try {
        if (event.type === 2) snapshot = true;
        var send = early || window[name];
        if (typeof send !== 'function') return;
        var sent = send(event.type, JSON.stringify(event));
        if (sent && sent.catch) sent.catch(function () {});
      } catch (error) {}
    };
    var start = function () {
      try {
        if (!record) {
          var target = {};
          (function () {
${source}
          }).call(target);
          record = target.rrwebRecord.record;
        }
        snapshot = false;
        stop = record({
          emit: emit,
          // Start as soon as the HTML is parsed: waiting for load would miss what happens while images come in.
          recordAfter: 'DOMContentLoaded',
          maskInputOptions: { password: true },
          // Canvas content and fonts make recordings much heavier.
          recordCanvas: false,
          collectFonts: false,
        });
      } catch (error) {
        // The test must go on without the recording.
      }
    };
    var hasContent = function () {
      var body = document.body;
      return !!body && (!!body.firstElementChild || /\\S/.test(body.textContent || ''));
    };
    // Writing a whole new document into a page that is being recorded (page.setContent on a loaded page) keeps
    // the page but removes the listeners of the recorder: record again from the new content.
    var rewrites = new MutationObserver(function (records) {
      if (!snapshot) return;
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j] !== document.documentElement) continue;
          try {
            if (typeof stop === 'function') stop();
          } catch (error) {}
          start();
          return;
        }
      }
    });
    rewrites.observe(document, { childList: true });
    // A new tab starts as an empty page that is already loaded. Recording it would cost time on every test and
    // put a white page at the start of the replay, so the recorder waits there until something is written into
    // it (page.setContent, or a script of the test). A real page is still loading when this script runs.
    if (document.readyState !== 'loading' && !hasContent()) {
      var waiting = new MutationObserver(function () {
        if (!hasContent()) return;
        waiting.disconnect();
        start();
        // What was just written is in the snapshot the recorder took: it is not a rewrite to react to.
        rewrites.takeRecords();
      });
      waiting.observe(document, { childList: true, subtree: true });
    } else {
      start();
    }
  } catch (error) {
    // The test must go on without the recording.
  }
})();`;
}

/**
 * The events of one attempt, as they arrive from the page. They are kept as text and only parsed when the
 * recording is kept, which by default happens for failed attempts only.
 */
export class Recording {
  private readonly events: Array<[at: number, json: string]> = [];
  private chars = 0;
  private last = 0;
  private truncated = false;
  /** The page being recorded: a recording is one page at a time. */
  private page: unknown;

  /**
   * True when an event of `page` belongs in the recording. A test may open several pages (tabs, popups): the first
   * one to start is recorded, and another takes its place only after it closes, from the start of a document.
   */
  accepts(page: unknown, type: number, closed: (page: any) => boolean): boolean {
    if (page === this.page) return true;
    if (this.page !== undefined && !closed(this.page)) return false;
    if (type !== META) return false;
    this.page = page;
    return true;
  }

  /**
   * Adds an event. The time is the one of this process, not the page's: the steps, the console and the requests
   * are timed here too, and the clock of the page may be another one (a browser on another machine, a test that
   * replaces the clock).
   */
  add(json: string, now = Date.now()): void {
    if (this.truncated) return;
    if (this.events.length >= MAX_REPLAY_EVENTS || this.chars + json.length > MAX_REPLAY_CHARS) {
      this.truncated = true;
      return;
    }
    this.last = Math.max(this.last, now);
    this.events.push([this.last, json]);
    this.chars += json.length;
  }

  get size(): number {
    return this.events.length;
  }

  /**
   * The recording as the body of the attachment. Nothing when the page sent no event (a test that fails before
   * it opens a page).
   */
  pack(): Buffer | undefined {
    const events: ReplayEvent[] = [];
    for (const [at, json] of this.events) {
      try {
        events.push({ ...(JSON.parse(json) as ReplayEvent), timestamp: at });
      } catch {
        // An event that is not valid JSON is left out.
      }
    }
    if (events.length === 0) return undefined;
    return gzipSync(JSON.stringify({ events, truncated: this.truncated || undefined }));
  }
}

/** Reads the body of the attachment written by `Recording.pack`. */
export function unpackRecording(body: Buffer): { events: ReplayEvent[]; truncated: boolean } {
  const parsed = JSON.parse(gunzipSync(body).toString('utf8')) as { events?: unknown; truncated?: unknown };
  return {
    events: Array.isArray(parsed.events) ? (parsed.events as ReplayEvent[]) : [],
    truncated: parsed.truncated === true,
  };
}
