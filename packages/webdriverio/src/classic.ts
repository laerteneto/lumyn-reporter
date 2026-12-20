/**
 * A session without WebDriver BiDi (Safari, or `'wdio:enforceWebDriverClassic': true`) sends no events: nothing
 * tells the adapter about the console, the requests or what changed in the page. For those sessions the service
 * adds a small script to the page after each navigation, which keeps what happens there, and reads it after each
 * command of the test.
 *
 * It sees less than the events do. What a page logs while it loads, before the script is added, is missed (its
 * requests of that time are read from the list the browser keeps, without their method), and so is what happens
 * between the last command on a page and the page going away.
 */
import { REPLAY_BINDING } from './shared';

/** Where the script keeps what it gathers, in the page. */
export const PAGE_STATE = '__lumynPage';

const MAX_PAGE_ENTRIES = 300;
const MAX_PAGE_EVENTS = 20_000;

export interface PageConsoleEntry {
  level: 'warn' | 'error';
  source: 'app' | 'exception';
  message: string;
  stack?: string;
  at: number;
}

export interface PageRequest {
  method: string;
  url: string;
  /** `fetch`, `xhr`, or what a file that failed to load was for (`script`, `image`, `stylesheet`…). */
  type: string;
  at: number;
  /** How long it took. A request with no time yet has not ended, and stays in the page. */
  ms?: number;
  status?: number;
  error?: string;
}

/** What the page hands over each time it is read. `now` is its clock at that moment. */
export interface PageData {
  missing?: boolean;
  now?: number;
  console?: PageConsoleEntry[];
  requests?: PageRequest[];
  replay?: Array<[at: number, json: string]>;
}

/**
 * The script that starts gathering, as the body of a function. `recorder` is the script that starts rrweb's
 * recorder (the two halves of `recorderShell` around the recorder itself), when the page is recorded.
 */
export function installScript(recorder = ''): string {
  return `if (!window[${JSON.stringify(PAGE_STATE)}]) {
  var state = (window[${JSON.stringify(PAGE_STATE)}] = { console: [], requests: [], replay: [] });
  var keep = function (list, item, max) {
    if (list.length < max) list.push(item);
  };
  var text = function (values) {
    var parts = [];
    for (var i = 0; i < values.length; i++) {
      var value = values[i];
      try {
        parts.push(
          value instanceof Error ? String(value.stack || value.message) : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value),
        );
      } catch (error) {
        parts.push(String(value));
      }
    }
    return parts.join(' ').slice(0, 2000);
  };
  ['warn', 'error'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      try {
        keep(state.console, { level: level, source: 'app', message: text(arguments), at: Date.now() }, ${MAX_PAGE_ENTRIES});
      } catch (error) {}
      return original.apply(this, arguments);
    };
  });
  var exception = function (message, error) {
    keep(
      state.console,
      { level: 'error', source: 'exception', message: String(message).slice(0, 2000), stack: error && error.stack ? String(error.stack).slice(0, 2000) : undefined, at: Date.now() },
      ${MAX_PAGE_ENTRIES},
    );
  };
  var kinds = { IMG: 'image', SCRIPT: 'script', LINK: 'stylesheet', IFRAME: 'iframe', VIDEO: 'media', AUDIO: 'media', SOURCE: 'media' };
  // In the capture phase this also hears of the files of the page that fail to load (an image, a script).
  window.addEventListener(
    'error',
    function (event) {
      var target = event && event.target;
      if (target && target !== window && target.tagName) {
        var url = target.src || target.href;
        if (url) keep(state.requests, { method: 'GET', url: absolute(url), type: kinds[target.tagName] || 'other', at: Date.now(), ms: 0, error: 'Failed to load' }, ${MAX_PAGE_ENTRIES});
      } else if (event && event.message) exception(event.message, event.error);
    },
    true,
  );
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    exception('Unhandled promise rejection: ' + (reason && reason.message ? reason.message : reason), reason);
  });
  var absolute = function (url) {
    try {
      return new URL(String(url), location.href).href;
    } catch (error) {
      return String(url);
    }
  };
  if (typeof window.fetch === 'function') {
    var fetch = window.fetch;
    window.fetch = function (input, init) {
      var entry = {
        method: String((init && init.method) || (input && input.method) || 'GET').toUpperCase(),
        url: absolute(input && input.url ? input.url : input),
        type: 'fetch',
        at: Date.now(),
      };
      keep(state.requests, entry, ${MAX_PAGE_ENTRIES});
      return fetch.apply(this, arguments).then(
        function (response) {
          entry.status = response.status;
          entry.ms = Date.now() - entry.at;
          return response;
        },
        function (error) {
          entry.error = String((error && error.message) || error);
          entry.ms = Date.now() - entry.at;
          throw error;
        },
      );
    };
  }
  if (typeof XMLHttpRequest === 'function') {
    var open = XMLHttpRequest.prototype.open;
    var send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__lumyn = { method: String(method).toUpperCase(), url: absolute(url), type: 'xhr' };
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      var entry = this.__lumyn;
      if (entry) {
        entry.at = Date.now();
        keep(state.requests, entry, ${MAX_PAGE_ENTRIES});
        this.addEventListener('loadend', function () {
          entry.ms = Date.now() - entry.at;
          if (this.status) entry.status = this.status;
          else entry.error = 'The request failed';
        });
      }
      return send.apply(this, arguments);
    };
  }
  // The requests the page made while it loaded, before this script was here: the browser keeps their list, and
  // adds to it the ones that were still going when the script came (the ones after it are seen above).
  try {
    var since = performance.now();
    var past = function (entries) {
      for (var p = 0; p < entries.length; p++) {
        var kind = entries[p].initiatorType;
        if ((kind !== 'fetch' && kind !== 'xmlhttprequest') || entries[p].startTime >= since) continue;
        keep(
          state.requests,
          {
            // The list does not say the method.
            method: 'GET',
            url: String(entries[p].name),
            type: kind === 'fetch' ? 'fetch' : 'xhr',
            at: Math.round(performance.timeOrigin + entries[p].startTime),
            ms: Math.round(entries[p].duration),
            status: entries[p].responseStatus || undefined,
          },
          ${MAX_PAGE_ENTRIES},
        );
      }
    };
    if (typeof PerformanceObserver === 'function') {
      new PerformanceObserver(function (list) {
        past(list.getEntries());
      }).observe({ type: 'resource', buffered: true });
    } else past(performance.getEntriesByType('resource'));
  } catch (error) {}
  window[${JSON.stringify(REPLAY_BINDING)}] = function (type, json) {
    keep(state.replay, [Date.now(), json], ${MAX_PAGE_EVENTS});
  };
  ${recorder}
}`;
}

/**
 * The script that reads what was gathered, as the body of a function. It hands over the console, the events of
 * the recorder and the requests that ended, and says `missing` on a page the first script was not added to yet.
 */
export const READ_SCRIPT = `var state = window[${JSON.stringify(PAGE_STATE)}];
if (!state) return { missing: true };
var ended = [];
var waiting = [];
for (var i = 0; i < state.requests.length; i++) (state.requests[i].ms === undefined ? waiting : ended).push(state.requests[i]);
var data = { now: Date.now(), console: state.console, requests: ended, replay: state.replay };
state.console = [];
state.requests = waiting;
state.replay = [];
return data;`;
