import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

/**
 * Replay files. A recording (rrweb events) is stored as a script next to the report, loaded with a `<script>` tag:
 * a browser refuses to `fetch` local files when the report is opened from disk. The events are gzipped, since a
 * recording is mostly repeated HTML, and base64 makes them safe inside a string.
 */

/** The player (rrweb's replayer), copied next to the report when it has at least one recording. */
export const REPLAY_PLAYER_FILE = 'replay-player.js';
/** Global function a replay script calls with its id and its data. The report UI defines it before loading one. */
export const REPLAY_CALLBACK = '__lumynReplay';
/** rrweb event type of a full snapshot of the page: a recording without one cannot be played. */
const FULL_SNAPSHOT = 2;

/** What the writer needs from an rrweb event. The rest is passed through untouched. */
export interface ReplayEvent {
  type: number;
  timestamp: number;
  data?: unknown;
}

/** True when the events can be played: there is a snapshot of the page to start from. */
export function isPlayable(events: ReplayEvent[]): boolean {
  return events.some((event) => event?.type === FULL_SNAPSHOT);
}

/** The content of a replay script file. */
export function encodeReplay(id: string, events: ReplayEvent[]): string {
  const data = gzipSync(JSON.stringify(events)).toString('base64');
  return `window.${REPLAY_CALLBACK}&&window.${REPLAY_CALLBACK}(${JSON.stringify(id)},"${data}");\n`;
}

/** Path of the player shipped inside the `@lumyn/core` package (built with the package). */
export function replayPlayerPath(): string {
  return join(__dirname, REPLAY_PLAYER_FILE);
}
