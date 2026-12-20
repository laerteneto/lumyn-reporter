/**
 * Replay: what the fixture and the reporter share. The fixture adds rrweb's recorder to the pages of a test and
 * keeps the events it sends; the recording of an attempt travels to the reporter as an attachment.
 */
import { gunzipSync } from 'node:zlib';
import { MAX_REPLAY_CHARS, MAX_REPLAY_EVENTS, Recording, recorderShell, type ReplayEvent } from '@lumyn/core';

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

export function replayMode(value: string | undefined = process.env[REPLAY_ENV]): ReplayMode {
  return value === 'always' || value === 'off' ? value : 'on-failure';
}

/** The value of the reporter's `replay` option as the fixture reads it. */
export function replayModeOf(option: 'on-failure' | 'always' | false): ReplayMode {
  return option === false ? 'off' : option;
}

/**
 * The script added to every page of the test, which sends each event to the fixture through `binding`. The script
 * and the `Recording` that keeps its events are shared with the other adapters that record from Node.
 */
export function recorderScript(source: string, binding = REPLAY_BINDING): string {
  const { before, after } = recorderShell(binding);
  return before + source + after;
}

export { MAX_REPLAY_CHARS, MAX_REPLAY_EVENTS, Recording };

/** Reads the body of the attachment written by `Recording.pack`. */
export function unpackRecording(body: Buffer): { events: ReplayEvent[]; truncated: boolean } {
  const parsed = JSON.parse(gunzipSync(body).toString('utf8')) as { events?: unknown; truncated?: unknown };
  return {
    events: Array.isArray(parsed.events) ? (parsed.events as ReplayEvent[]) : [],
    truncated: parsed.truncated === true,
  };
}
