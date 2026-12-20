/**
 * A video made of pictures of the page, for the browsers that cannot record one themselves (Chrome and Edge have
 * no WebDriver BiDi screencast yet). The service takes a picture a few times a second while an attempt runs, and
 * ffmpeg, when it is installed, turns them into a WebM file.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';

/** Pictures a second. Enough to follow a test, and light enough to take while it runs. */
export const FRAMES_PER_SECOND = 5;
/**
 * How long a picture may take. Chrome never answers a picture asked for while the page is navigating, so without
 * this limit one lost picture would stop the video and hold the end of the test.
 */
export const CAPTURE_TIMEOUT_MS = 1_000;
/** How long ffmpeg may take to finish the file once the last picture is in. */
const FINISH_TIMEOUT_MS = 15_000;

/** The part of a child process this module uses, so a test can stand in for ffmpeg. */
export interface Encoder {
  stdin: { write(chunk: Buffer): unknown; end(): unknown; on(event: 'error', listener: () => void): unknown };
  on(event: 'exit' | 'error', listener: () => void): unknown;
  kill(): unknown;
}

export type StartEncoder = (args: string[]) => Encoder;

const ffmpeg: StartEncoder = (args) => spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'ignore'] });

/** True when the `ffmpeg` command can be run on this machine. */
export function hasFfmpeg(): boolean {
  try {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

/** The arguments that make ffmpeg read pictures (JPEG, or PNG) from its input and write a WebM video. */
export function encoderArgs(path: string, fps = FRAMES_PER_SECOND, codec: 'mjpeg' | 'png' = 'mjpeg'): string[] {
  return [
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-c:v',
    codec,
    '-i',
    '-',
    // The encoder wants even sizes, and the size of a window can be odd.
    '-vf',
    'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v',
    'libvpx',
    '-b:v',
    '1M',
    '-pix_fmt',
    'yuv420p',
    '-an',
    '-y',
    path,
  ];
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Records one video: `start()`, then `stop()` when the attempt ends. */
export class FrameRecorder {
  private running = false;
  private loop?: Promise<void>;
  private encoder?: Encoder;
  private broken = false;
  private frames = 0;
  private interrupt?: () => void;

  constructor(
    /** Takes a picture of the page: a JPEG in base64. It may fail while the page changes; that picture is skipped. */
    private readonly capture: () => Promise<string>,
    readonly path: string,
    private readonly startEncoder: StartEncoder = ffmpeg,
    private readonly fps = FRAMES_PER_SECOND,
    private readonly captureTimeout = CAPTURE_TIMEOUT_MS,
    private readonly codec: 'mjpeg' | 'png' = 'mjpeg',
  ) {}

  start(): void {
    if (this.running) return;
    this.encoder = this.startEncoder(encoderArgs(this.path, this.fps, this.codec));
    // ffmpeg can end early (a missing codec) or never start: the pictures have nowhere to go from then on.
    this.encoder.on('error', () => (this.broken = true));
    this.encoder.stdin.on('error', () => (this.broken = true));
    this.running = true;
    this.loop = this.record();
  }

  private async record(): Promise<void> {
    const interval = 1000 / this.fps;
    while (this.running && !this.broken) {
      const started = Date.now();
      try {
        const asked = this.capture();
        // A picture that comes late, or fails late, is of no use to anyone.
        asked.catch(() => undefined);
        const picture = await Promise.race([asked, this.wake(this.captureTimeout).then(() => '')]);
        if (this.running && !this.broken && picture) {
          this.encoder?.stdin.write(Buffer.from(picture, 'base64'));
          this.frames += 1;
        }
      } catch {
        // The page is navigating or the tab is gone: the next picture will do.
      }
      await this.wake(Math.max(0, interval - (Date.now() - started)));
    }
  }

  /** A pause that `stop()` cuts short, so the end of an attempt never waits for a picture. */
  private wake(ms: number): Promise<void> {
    return new Promise((done) => {
      const timer = setTimeout(done, ms);
      this.interrupt = () => {
        clearTimeout(timer);
        done();
      };
    });
  }

  /** Ends the video. Gives the path of the file, or nothing when there is no video to keep. */
  async stop(): Promise<string | undefined> {
    if (!this.running) return undefined;
    this.running = false;
    this.interrupt?.();
    await this.loop;
    const encoder = this.encoder;
    if (!encoder) return undefined;
    const finished = new Promise<void>((done) => {
      encoder.on('exit', done);
      encoder.on('error', done);
    });
    try {
      encoder.stdin.end();
    } catch {
      this.broken = true;
    }
    const inTime = await Promise.race([finished.then(() => true), sleep(FINISH_TIMEOUT_MS).then(() => false)]);
    if (!inTime) encoder.kill();
    const usable = inTime && !this.broken && this.frames > 0 && existsSync(this.path) && statSync(this.path).size > 0;
    return usable ? this.path : undefined;
  }
}
