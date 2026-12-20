import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { collector } from '../src/collector';
import LumynService from '../src/index';
import { FrameRecorder, encoderArgs, type Encoder } from '../src/video';

/** Stands in for ffmpeg: it keeps what it is given and "writes the video" when its input ends. */
function fakeEncoder(path: string, behaviour: { fails?: boolean; hangs?: boolean } = {}) {
  const chunks: Buffer[] = [];
  const listeners: Record<string, Array<() => void>> = { exit: [], error: [] };
  let killed = false;
  const encoder: Encoder = {
    stdin: {
      write: (chunk) => chunks.push(chunk),
      end: () => {
        if (behaviour.hangs) return;
        if (!behaviour.fails) writeFileSync(path, Buffer.concat(chunks));
        setTimeout(() => listeners[behaviour.fails ? 'error' : 'exit'].forEach((listener) => listener()), 0);
      },
      on: () => undefined,
    },
    on: (event, listener) => listeners[event].push(listener),
    kill: () => (killed = true),
  };
  return { encoder, chunks, wasKilled: () => killed };
}

const folder = () => mkdtempSync(join(tmpdir(), 'lumyn-wdio-frames-'));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('@lumyn/webdriverio video made of pictures of the page', () => {
  beforeEach(() => {
    collector.drain();
    collector.muted = false;
    collector.silent.clear();
  });

  it('asks ffmpeg for a WebM made of the JPEG pictures it is sent', () => {
    const args = encoderArgs('/tmp/video.webm', 5);
    expect(args.slice(0, 10)).toEqual([
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      '5',
      '-c:v',
      'mjpeg',
      '-i',
      '-',
    ]);
    expect(args).toContain('libvpx');
    expect(args.at(-1)).toBe('/tmp/video.webm');
  });

  it('goes on after a picture the browser never answers, and stops without waiting for one', async () => {
    const path = join(folder(), 'video.webm');
    const fake = fakeEncoder(path);
    let pictures = 0;
    const recorder = new FrameRecorder(
      () => {
        pictures += 1;
        // Chrome never answers a picture asked for while the page navigates.
        if (pictures !== 2) return new Promise<string>(() => undefined);
        return Promise.resolve(Buffer.from('frame 2;').toString('base64'));
      },
      path,
      () => fake.encoder,
      50,
      30,
    );
    recorder.start();
    await wait(100);
    const started = Date.now();
    expect(await recorder.stop()).toBe(path);
    expect(Date.now() - started).toBeLessThan(25);
    expect(pictures).toBeGreaterThanOrEqual(3);
    expect(readFileSync(path, 'utf8')).toBe('frame 2;');
  });

  it('sends a picture a few times a second and gives the file when it stops', async () => {
    const path = join(folder(), 'video.webm');
    const fake = fakeEncoder(path);
    let pictures = 0;
    const recorder = new FrameRecorder(
      async () => {
        pictures += 1;
        // The page is navigating now and then: that picture is skipped, the video goes on.
        if (pictures === 2) throw new Error('no such frame');
        return Buffer.from(`frame ${pictures};`).toString('base64');
      },
      path,
      () => fake.encoder,
      50,
    );
    recorder.start();
    recorder.start();
    await wait(120);
    expect(await recorder.stop()).toBe(path);
    expect(pictures).toBeGreaterThanOrEqual(3);
    const written = readFileSync(path, 'utf8');
    expect(written.startsWith('frame 1;frame 3;')).toBe(true);
    // Stopped: no more pictures, and a second stop has nothing to give.
    const taken = pictures;
    await wait(60);
    expect(pictures).toBe(taken);
    expect(await recorder.stop()).toBeUndefined();
  });

  it('gives no video when ffmpeg fails, or when there was no picture', async () => {
    const broken = join(folder(), 'video.webm');
    const failing = new FrameRecorder(
      async () => 'AAAA',
      broken,
      () => fakeEncoder(broken, { fails: true }).encoder,
      50,
    );
    failing.start();
    await wait(40);
    expect(await failing.stop()).toBeUndefined();

    const empty = join(folder(), 'video.webm');
    const fake = fakeEncoder(empty);
    const nothing = new FrameRecorder(
      () => Promise.reject(new Error('closed')),
      empty,
      () => fake.encoder,
      50,
    );
    nothing.start();
    await wait(40);
    expect(await nothing.stop()).toBeUndefined();
  });

  it('falls back to pictures of the page when the browser has no screencast, and never shows them as steps', async () => {
    const dir = folder();
    const started: string[] = [];
    let recorder: { stopped: number } | undefined;
    class Service extends LumynService {
      protected hasEncoder() {
        return true;
      }
      protected frameRecorder(capture: () => Promise<string>, path: string) {
        started.push(path);
        const state = { stopped: 0 };
        recorder = state;
        return {
          path,
          start: () => void capture(),
          stop: async () => {
            state.stopped += 1;
            const file = join(dir, `made-${started.length}.webm`);
            writeFileSync(file, 'video');
            return file;
          },
        } as never;
      }
    }
    let asked = 0;
    let pictures = 0;
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      getWindowHandle: async () => 'tab',
      browsingContextStartScreencast: async () => {
        asked += 1;
        throw new Error('unsupported operation - not implemented');
      },
      browsingContextStopScreencast: async () => undefined,
      async browsingContextCaptureScreenshot() {
        // Taken while the test runs its own commands, as WebdriverIO reports any command.
        collector.commandStart('browsingContextCaptureScreenshot', []);
        collector.commandEnd('browsingContextCaptureScreenshot', [], null, undefined);
        pictures += 1;
        return { data: 'AAAA' };
      },
    };
    const service = new Service({ replay: false, video: 'on-failure' });
    await service.before({}, [], browser);
    await service.beforeTest();
    // A command of the test, at the same time as a picture.
    collector.commandStart('click', []);
    await browser.browsingContextCaptureScreenshot();
    collector.commandEnd('click', [], null, undefined);
    await service.afterTest({}, {}, { passed: false });
    expect(asked).toBe(1);
    expect(pictures).toBe(2);
    expect(recorder?.stopped).toBe(1);
    const collected = collector.drain();
    expect(collected.steps.map((step) => step.name)).toEqual(['click']);
    expect(collected.video?.path).toBe(join(dir, 'made-1.webm'));

    // The next attempt goes straight to pictures: the browser is not asked for a screencast again.
    await service.beforeTest();
    await service.afterTest({}, {}, { passed: true });
    expect(asked).toBe(1);
    expect(started).toHaveLength(2);
    await service.after();
  });

  it('says once that there is no video when the browser has no screencast and ffmpeg is not installed', async () => {
    class Service extends LumynService {
      protected hasEncoder() {
        return false;
      }
    }
    const browser = {
      isBidi: true,
      takeScreenshot: async () => '',
      getWindowHandle: async () => 'tab',
      browsingContextCaptureScreenshot: async () => ({ data: 'AAAA' }),
    };
    const warnings: string[] = [];
    const warn = console.warn;
    console.warn = (text: string) => void warnings.push(text);
    try {
      const service = new Service({ replay: false, video: 'always' });
      await service.before({}, [], browser);
      await service.beforeTest();
      await service.afterTest({}, {}, { passed: false });
      await service.beforeTest();
      await service.after();
    } finally {
      console.warn = warn;
    }
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('Install ffmpeg to get videos here');
    expect(collector.drain().video).toBeUndefined();
  });
});
