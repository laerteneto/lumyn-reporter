import { useCallback, useEffect, useRef, useState } from 'react';
import type { LumynReplay } from '@lumyn/schema';
import { CirclePlay, LoaderCircle, Pause, Play, SkipBack, SkipForward, TriangleAlert } from 'lucide-react';
import { useI18n } from '../i18n';
import { loadReplay, nextMark, type Replayer } from '../replay';
import { cx, formatDuration, scrollBehavior } from '../utils';
import { CopyButton } from './CopyButton';

const SPEEDS = [1, 2, 4];
/** How often the rest of the page hears about the time of the replay while it plays. */
const TIME_REPORT_MS = 150;

/**
 * Plays the recording of an attempt. Nothing loads until the reader asks for it: a recording can be several
 * megabytes. `seek` moves it from outside (a click on a step of the timeline).
 */
export function ReplayPlayer({
  replay,
  marks,
  seek,
  startAt,
  onTime,
  momentLink,
}: {
  replay: LumynReplay;
  /** Moments to step through (the end of each step), as offsets in the recording. */
  marks: number[];
  /** Go to this offset; a new `nonce` repeats a jump to the same place. */
  seek?: { offset: number; nonce: number };
  /** Where the recording opens when nothing else was asked: the start of the failing step, so the reader lands on
   * the moment that matters and can step back from there. */
  startAt?: number;
  /** The offset being shown, or undefined while nothing is loaded. */
  onTime?: (offset: number | undefined) => void;
  /** Link that opens the report at an offset of this recording. */
  momentLink?: (offset: number) => string;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(replay.durationMs);
  const [speed, setSpeed] = useState(1);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [stageWidth, setStageWidth] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<Replayer | undefined>(undefined);
  /** Where to start once the recording is loaded (a jump asked before that). */
  const wantedRef = useRef<number | undefined>(undefined);

  const clamp = useCallback((offset: number) => Math.min(Math.max(0, offset), total), [total]);

  const show = useCallback(
    (offset: number, keepPlaying = false) => {
      const player = playerRef.current;
      if (!player) return;
      const at = clamp(offset);
      if (keepPlaying) player.play(at);
      // Paused, the player shows what happened before the moment it is given, not at it. One more millisecond
      // includes the change a step ended with, and the last change of the recording when the jump is to its end.
      else player.pause(at + 1);
      setPlaying(keepPlaying);
      setTime(at);
      onTime?.(at);
    },
    [clamp, onTime],
  );

  // `play`: the reader pressed the play button, so the recording plays once loaded. A jump from a step or a link
  // loads it paused at that moment.
  const load = useCallback(
    async (play = false) => {
      if (state === 'loading' || state === 'ready') return;
      setState('loading');
      try {
        const { Replayer, events } = await loadReplay(replay);
        const root = frameRef.current;
        if (!root) return;
        const player = new Replayer(events, { root, speed, mouseTail: false, showWarning: false, skipInactive: false });
        playerRef.current = player;
        const length = player.getMetaData().totalTime;
        setTotal(length);
        player.on('resize', (payload) => setSize(payload as { width: number; height: number }));
        player.on('finish', () => {
          setPlaying(false);
          setTime(length);
        });
        const start = Math.min(Math.max(0, wantedRef.current ?? startAt ?? 0), length);
        // A jump asked before the recording was loaded: same extra millisecond as in `show`.
        if (play) {
          player.play(start);
          setPlaying(true);
        } else player.pause(start > 0 ? start + 1 : 0);
        setTime(start);
        onTime?.(start);
        setState('ready');
      } catch (error) {
        console.warn('[lumyn] Replay failed to load', error);
        setState('error');
      }
    },
    // `speed`, `startAt` and `onTime` are read once, when the player is created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replay, state],
  );

  // A jump asked from outside. Before the recording is loaded, it loads it and starts there.
  useEffect(() => {
    if (!seek) return;
    if (playerRef.current) show(seek.offset);
    else {
      wantedRef.current = seek.offset;
      void load();
    }
    stageRef.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    // Only a new request moves the replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek?.nonce]);

  // While it plays, follow the time of the player.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let reported = 0;
    const tick = () => {
      const player = playerRef.current;
      if (!player) return;
      const now = Math.min(player.getCurrentTime(), total);
      setTime(now);
      if (performance.now() - reported > TIME_REPORT_MS) {
        reported = performance.now();
        onTime?.(now);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total, onTime]);

  // The recorded page keeps its real size and is scaled down to the width available.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => setStageWidth(stage.clientWidth));
    observer.observe(stage);
    setStageWidth(stage.clientWidth);
    return () => observer.disconnect();
  }, []);
  const scale = size && stageWidth > 0 ? Math.min(1, stageWidth / size.width) : 1;
  useEffect(
    () => () => {
      try {
        playerRef.current?.pause();
        playerRef.current?.destroy?.();
      } catch {
        // The page is going away anyway.
      }
      playerRef.current = undefined;
      onTime?.(undefined);
    },
    // Only when the player leaves the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const toggle = () => {
    if (playing) show(playerRef.current?.getCurrentTime() ?? time);
    else show(time >= total ? 0 : time, true);
  };
  const changeSpeed = (value: number) => {
    setSpeed(value);
    playerRef.current?.setConfig({ speed: value });
  };
  const jump = (direction: 1 | -1) => {
    const mark = nextMark(marks, time, direction);
    if (mark !== undefined) show(mark);
  };
  const button =
    'inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800';

  return (
    <div
      data-testid="replay-player"
      data-state={state}
      className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
    >
      <div
        ref={stageRef}
        className="relative overflow-hidden bg-slate-100 dark:bg-slate-950"
        style={{ height: size ? size.height * scale : undefined, minHeight: state === 'ready' ? undefined : 180 }}
      >
        {/* White like a browser page: a recorded page that sets no background would show the stage through. */}
        <div
          ref={frameRef}
          className={state === 'ready' ? 'bg-white' : undefined}
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            width: size?.width,
            height: size?.height,
          }}
        />
        {state !== 'ready' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm">
            {state === 'idle' && (
              <button
                onClick={() => void load(true)}
                className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 font-medium text-white shadow-sm transition hover:bg-violet-700"
              >
                <CirclePlay className="size-5" />
                {t.replayLoad}
              </button>
            )}
            {state === 'loading' && (
              <span className="inline-flex items-center gap-2 text-muted">
                <LoaderCircle className="size-4 animate-spin" />
                {t.replayLoading}
              </span>
            )}
            {state === 'error' && (
              <span className="max-w-md text-rose-700 dark:text-rose-400">
                <TriangleAlert className="mr-1.5 inline size-4" />
                {t.replayError}
              </span>
            )}
            {state === 'idle' && <span className="max-w-md text-xs text-muted">{t.replayHint}</span>}
          </div>
        )}
      </div>

      {state === 'ready' && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
          <button onClick={() => jump(-1)} className={button} title={t.replayPrevious} aria-label={t.replayPrevious}>
            <SkipBack className="size-4" />
          </button>
          <button
            onClick={toggle}
            className={cx(
              button,
              'bg-violet-600 text-white hover:bg-violet-700 dark:text-white dark:hover:bg-violet-700',
            )}
            title={playing ? t.replayPause : t.replayPlay}
            aria-label={playing ? t.replayPause : t.replayPlay}
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button onClick={() => jump(1)} className={button} title={t.replayNext} aria-label={t.replayNext}>
            <SkipForward className="size-4" />
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(total, 1)}
            step={1}
            value={Math.min(time, total)}
            onChange={(event) => show(Number(event.target.value), playing)}
            aria-label={t.replayPosition}
            className="min-w-24 flex-1 accent-violet-600"
          />
          <span className="text-xs text-muted tabular-nums" data-testid="replay-time">
            {formatDuration(Math.round(time))} / {formatDuration(Math.round(total))}
          </span>
          <span
            className="flex items-center rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800"
            title={t.replaySpeed}
          >
            {SPEEDS.map((value) => (
              <button
                key={value}
                onClick={() => changeSpeed(value)}
                aria-pressed={speed === value}
                className={cx(
                  'rounded-md px-1.5 py-0.5 font-medium tabular-nums',
                  speed === value
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-muted hover:text-slate-800 dark:hover:text-slate-300',
                )}
              >
                {value}×
              </button>
            ))}
          </span>
          {momentLink && <CopyButton text={momentLink(Math.round(time))} title={t.replayCopyMoment} iconOnly />}
        </div>
      )}
      {replay.truncated && (
        <p className="border-t border-slate-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-slate-800 dark:bg-amber-500/10 dark:text-amber-300">
          {t.replayTruncated}
        </p>
      )}
    </div>
  );
}
