import type { LumynReplay } from '@lumyn/schema';
import { assetUrl } from './utils';

/**
 * Loading a replay. The player (rrweb's replayer) and each recording are script files next to the report, loaded
 * with `<script>` tags on demand: a browser refuses to `fetch` local files when the report is opened from disk.
 */

/** Same names as `REPLAY_PLAYER_FILE` and `REPLAY_CALLBACK` in the core, which writes the files. */
const PLAYER_FILE = 'replay-player.js';
const CALLBACK = '__lumynReplay';

/** What the report uses of rrweb's `Replayer`. */
export interface Replayer {
  play(timeOffset?: number): void;
  pause(timeOffset?: number): void;
  getCurrentTime(): number;
  getMetaData(): { startTime: number; endTime: number; totalTime: number };
  setConfig(config: { speed?: number }): void;
  on(event: string, handler: (payload?: unknown) => void): void;
  destroy?(): void;
}

export type ReplayerClass = new (events: unknown[], config: Record<string, unknown>) => Replayer;

type ReplayWindow = Window & {
  rrwebReplay?: { Replayer: ReplayerClass };
  [CALLBACK]?: (id: string, data: string) => void;
};

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  let loading = scripts.get(src);
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => {
        scripts.delete(src); // let a later click try again
        script.remove();
        reject(new Error(`Could not load ${src}`));
      };
      document.head.appendChild(script);
    });
    scripts.set(src, loading);
  }
  return loading;
}

/** base64 of a gzip of JSON → the value. */
export async function inflate(base64: string): Promise<unknown> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

/** What each recording script handed over, by id. */
const received = new Map<string, string>();
const recordings = new Map<string, Promise<unknown[]>>();

function loadEvents(replay: LumynReplay): Promise<unknown[]> {
  let loading = recordings.get(replay.id);
  if (!loading) {
    const win = window as ReplayWindow;
    win[CALLBACK] ??= (id, data) => received.set(id, data);
    loading = loadScript(assetUrl(replay.path)).then(async () => {
      const data = received.get(replay.id);
      if (data === undefined) throw new Error(`The file ${replay.path} has no recording ${replay.id}`);
      received.delete(replay.id);
      return (await inflate(data)) as unknown[];
    });
    loading.catch(() => recordings.delete(replay.id));
    recordings.set(replay.id, loading);
  }
  return loading;
}

/** Loads the player and the recording, and returns what is needed to play it. */
export async function loadReplay(replay: LumynReplay): Promise<{ Replayer: ReplayerClass; events: unknown[] }> {
  const [events] = await Promise.all([loadEvents(replay), loadScript(PLAYER_FILE)]);
  const Replayer = (window as ReplayWindow).rrwebReplay?.Replayer;
  if (!Replayer) throw new Error(`${PLAYER_FILE} did not load the player`);
  return { Replayer, events };
}

/** The moments worth stopping at (the end of each step), as offsets in the recording, sorted and without repeats. */
export function replayMarks(moments: Array<number | undefined>, replay: LumynReplay): number[] {
  const offsets = moments
    .filter((at): at is number => at !== undefined)
    .map((at) => Math.round(at - replay.startedAt))
    .filter((offset) => offset >= 0 && offset <= replay.durationMs);
  return [...new Set(offsets)].sort((a, b) => a - b);
}

/** The mark to jump to from `time`, backwards or forwards. A mark within `slack` ms of the current time is skipped. */
export function nextMark(marks: number[], time: number, direction: 1 | -1, slack = 30): number | undefined {
  return direction === 1
    ? marks.find((mark) => mark > time + slack)
    : [...marks].reverse().find((mark) => mark < time - slack);
}
