import { useMemo, useState, type ReactNode } from 'react';
import { quarantineEntry, type LumynReportHistory, type LumynTest } from '@lumyn/schema';
import {
  ArrowLeft,
  Bug,
  Camera,
  ChevronRight,
  ClipboardList,
  Clock,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  Layers3,
  Film,
  Info,
  SkipForward,
  Link2,
  ListChecks,
  MonitorPlay,
  Paperclip,
  SlidersHorizontal,
  Tag,
  User,
  Zap,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { replayMarks } from '../replay';
import { buildTimeline, itemMoment } from '../timeline';
import {
  assetUrl,
  cx,
  formatDate,
  formatDuration,
  httpUrl,
  isTextLike,
  severityTone,
  type ReportSpec,
  skippedByHook,
} from '../utils';
import { HistoryDot } from './HistoryOverview';
import { AttemptTimeline } from './AttemptTimeline';
import { CopyButton } from './CopyButton';
import { ErrorCard } from './ErrorCard';
import { FailureAnalysis } from './FailureAnalysis';
import { QuarantineBadge, QuarantinePanel } from './QuarantinePanel';
import { Lightbox } from './Lightbox';
import { ReplayPlayer } from './ReplayPlayer';
import { ProjectBadge, StatusBadge } from './StatusBadge';
import { TestPractices } from './TestPractices';
import { TestTimeline } from './TestTimeline';

function Section({
  icon,
  title,
  count,
  children,
}: {
  icon: ReactNode;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        <span className="text-subtle">{icon}</span>
        {title}
        {count !== undefined && (
          <span className="rounded-full bg-slate-100 px-2 text-xs font-medium text-muted dark:bg-slate-800">
            {count}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

/** What a link asked for inside a test: an attempt (1-based), a step of its timeline, a moment of its replay. */
export interface TestTarget {
  /** Changes with the link, so following another link to the same test starts over. */
  key: string;
  attempt?: number;
  step?: number;
  /** Ms into the recording. */
  t?: number;
}

export function TestDetail({
  test,
  spec,
  history,
  aiText,
  target,
  onBack,
  onOpenTest,
}: {
  test: LumynTest;
  target?: TestTarget;
  spec: ReportSpec;
  history?: LumynReportHistory;
  /** The failure as text for the user's AI assistant (failed and flaky tests). */
  aiText?: string;
  onBack: () => void;
  /** Opens another test of the report (the one whose failed hook skipped this one). */
  onOpenTest: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const testHistory = history?.tests[test.id];
  const lastAttempt = Math.max(test.attempts.length - 1, 0);
  const targetAttempt = target?.attempt ? Math.min(target.attempt - 1, lastAttempt) : lastAttempt;
  const [attemptIndex, setAttemptIndex] = useState(targetAttempt);
  const [preview, setPreview] = useState<{ src: string; caption: string } | null>(null);
  // The replay: where to go (asked by a link or by a click on the timeline) and where it is.
  const [seek, setSeek] = useState<{ offset: number; nonce: number } | undefined>(
    target?.t !== undefined ? { offset: target.t, nonce: 1 } : undefined,
  );
  const [replayOffset, setReplayOffset] = useState<number | undefined>(undefined);

  const attempt = test.attempts[attemptIndex];
  const skipped = skippedByHook(test, spec);
  // The strip of past results in words, for screen readers: "18 failed, 2 not run, in the last 20 runs".
  const historySummary = testHistory
    ? t.historyStrip(
        (
          [
            [t.passed, testHistory.results.filter((r) => r?.s === 'passed' && !r.f).length],
            [t.flaky, testHistory.results.filter((r) => r?.s === 'passed' && r.f).length],
            [t.failed, testHistory.results.filter((r) => r?.s === 'failed').length],
            [t.notRun, testHistory.results.filter((r) => !r || r.s === 'skipped' || r.s === 'pending').length],
          ] as Array<[string, number]>
        )
          .filter(([, n]) => n > 0)
          .map(([label, n]) => `${n} ${label.toLowerCase()}`)
          .join(', '),
        testHistory.results.length,
      )
    : '';
  const replay = attempt?.replay;
  const marks = useMemo(
    () =>
      attempt && replay
        ? replayMarks(
            buildTimeline(attempt)
              .filter((item) => item.kind === 'step')
              .map(itemMoment),
            replay,
          )
        : [],
    [attempt, replay],
  );
  // The start of the last failed step, as an offset in the recording: where the replay opens.
  const failingStep = [...(attempt?.steps ?? [])]
    .reverse()
    .find((step) => step.state === 'failed' && step.startedAt > 0);
  const failingStepStart = replay && failingStep ? Math.max(0, failingStep.startedAt - replay.startedAt) : undefined;
  const openAttempt = (index: number) => {
    setAttemptIndex(index);
    setSeek(undefined);
    setReplayOffset(undefined);
  };
  const attemptLink = `${location.href.split('#')[0]}#/test/${test.id}?attempt=${attemptIndex + 1}`;
  const appConsole = attempt?.console;
  const videos = attempt?.attachments?.filter((a) => a.contentType.startsWith('video/')) ?? [];
  const files = attempt?.attachments?.filter((a) => !a.contentType.startsWith('video/')) ?? [];
  const link = `${location.href.split('#')[0]}#/test/${test.id}`;

  return (
    <article className="space-y-6">
      <div className="space-y-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-slate-800 dark:hover:text-slate-300"
        >
          <ArrowLeft className="size-3.5" />
          {t.back}
        </button>
        <p className="flex flex-wrap items-center gap-1 text-xs text-muted">
          <FileCode2 className="size-3.5" />
          <span className="font-mono">{spec.relativePath}</span>
          {spec.project && <ProjectBadge project={spec.project} />}
          {test.titlePath.slice(0, -1).map((part, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <ChevronRight className="size-3" />
              {part}
            </span>
          ))}
        </p>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2
            id="test-title"
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight text-balance text-slate-900 outline-none dark:text-white"
          >
            {test.title}
          </h2>
          <div className="flex flex-wrap items-center gap-1">
            {aiText && (
              <CopyButton
                text={aiText}
                label={t.copyForAi}
                title={t.copyForAiHint}
                testId="copy-for-ai"
                className="border border-violet-200 text-violet-700 hover:bg-violet-50 hover:text-violet-800 dark:border-violet-500/30 dark:text-violet-300 dark:hover:bg-violet-500/10 dark:hover:text-violet-200"
              />
            )}
            {!test.quarantine && (test.status === 'failed' || test.flaky) && (
              <CopyButton
                text={JSON.stringify(quarantineEntry(test, spec.relativePath), null, 2)}
                label={t.copyQuarantine}
                title={t.copyQuarantineHint}
                testId="copy-quarantine"
              />
            )}
            <CopyButton text={link} label={t.copyLink} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <StatusBadge status={test.status} />
          {test.flaky && <StatusBadge status="flaky" flaky />}
          {test.quarantine && (
            <QuarantineBadge expired={test.quarantine.expired} className="rounded-full px-2 py-0.5 text-xs" />
          )}
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" />
            {formatDuration(test.durationMs)}
          </span>
          {/* How much it matters and who to ask: the first questions of a triage, so they stay next to the status. */}
          {test.severity && (
            <span className={cx('rounded-full px-2 py-0.5 font-medium', severityTone[test.severity])}>
              <span className="sr-only">{t.severity}: </span>
              {t.severities[test.severity] ?? test.severity}
            </span>
          )}
          {test.owner && (
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300" title={t.owner}>
              <User className="size-3.5" aria-hidden="true" />
              <span className="sr-only">{t.owner}: </span>
              {test.owner}
            </span>
          )}
        </div>
      </div>

      {skipped && (
        <p
          data-testid="skipped-by-hook"
          className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          <SkipForward className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          {/* One sentence in the normal flow of text, so the words keep their spaces (for screen readers too). */}
          <span>
            {t.skippedByHook[0]}{' '}
            <code className="rounded bg-slate-200/70 px-1 font-mono text-[0.9em] text-slate-900 dark:bg-slate-800 dark:text-slate-100">
              {skipped.hook}
            </code>{' '}
            {t.skippedByHook[1]}{' '}
            <button
              type="button"
              onClick={() => onOpenTest(skipped.test.id)}
              className="font-medium text-violet-700 underline dark:text-violet-300"
            >
              {skipped.test.title}
            </button>
          </span>
        </p>
      )}

      <QuarantinePanel test={test} />

      {/* What failed and why come first: the error, the likely cause, how the test did before and what
          happened in the attempt. What the test is about (owner, tags, links, description) follows. */}
      {test.flaky && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <Zap className="mt-0.5 size-4 shrink-0" />
          {t.flakyExplain}
        </div>
      )}

      {test.attempts.length > 1 && (
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
          {test.attempts.map((a, i) => (
            <button
              key={i}
              onClick={() => openAttempt(i)}
              aria-pressed={i === attemptIndex}
              className={cx(
                'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition',
                i === attemptIndex
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-muted hover:text-slate-800 dark:hover:text-slate-300',
              )}
            >
              <span
                className={cx(
                  'size-1.5 rounded-full',
                  a.status === 'passed' ? 'bg-emerald-500' : a.status === 'failed' ? 'bg-rose-500' : 'bg-slate-400',
                )}
              />
              {t.attempt} {i + 1}
              <span className="text-subtle">{formatDuration(a.durationMs)}</span>
            </button>
          ))}
        </div>
      )}

      {attempt?.error && (
        <ErrorCard error={attempt.error} category={attempt.category} explain={!test.analysis?.length} />
      )}

      {test.analysis && test.analysis.length > 0 && <FailureAnalysis hints={test.analysis} />}

      {testHistory && (
        <section className="space-y-3 rounded-xl border border-slate-200 px-3 py-3 text-sm sm:px-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {/* Wraps on a phone: the label, the strip of runs and "last N runs" don't fit on one line there. */}
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-medium text-slate-900 dark:text-white">{t.history}</span>
              <span role="img" aria-label={historySummary} className="flex flex-wrap gap-0.5">
                {testHistory.results.map((result, i) => {
                  const run = history?.runs[i];
                  return (
                    <HistoryDot
                      key={i}
                      result={result}
                      title={run ? `${formatDate(run.startedAt, locale)}${result ? ` · ${result.s}` : ''}` : undefined}
                    />
                  );
                })}
              </span>
              <span className="text-xs text-subtle">{t.lastRuns(testHistory.results.length)}</span>
            </span>
            {/* Shown only when the test was flaky at some point: "0%" next to a warning sign said nothing. */}
            {testHistory.flakyScore > 0 && (
              <span className="flex items-center gap-1.5">
                <Zap className="size-3.5 text-amber-600" />
                {t.flakyScore}:
                <strong className="text-amber-700 tabular-nums dark:text-amber-400">
                  {Math.round(testHistory.flakyScore * 100)}%
                </strong>
                <span className="text-xs text-muted">{t.flakyScoreExplain}</span>
              </span>
            )}
            {testHistory.change && (
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.changes[testHistory.change]}
              </span>
            )}
            {testHistory.slowerThan && (
              <span className="text-xs text-muted">
                {formatDuration(test.durationMs)} ({t.usually} {formatDuration(testHistory.slowerThan)})
              </span>
            )}
          </div>
          {history && <TestTimeline testHistory={testHistory} runs={history.runs} />}
        </section>
      )}

      {replay && (
        <Section icon={<MonitorPlay className="size-4" />} title={t.replayTitle}>
          <ReplayPlayer
            key={replay.id}
            replay={replay}
            marks={marks}
            seek={seek}
            startAt={failingStepStart}
            onTime={setReplayOffset}
            momentLink={(offset) => `${attemptLink}&t=${offset}`}
          />
        </Section>
      )}

      {attempt && (
        <Section
          icon={<ListChecks className="size-4" />}
          title={t.timelineTitle}
          count={attempt.steps.filter((s) => s.kind !== 'system').length}
        >
          <AttemptTimeline
            key={attemptIndex}
            attempt={attempt}
            onPreview={setPreview}
            onSeek={
              replay
                ? (at) => setSeek((last) => ({ offset: at - replay.startedAt, nonce: (last?.nonce ?? 0) + 1 }))
                : undefined
            }
            replayAt={replay && replayOffset !== undefined ? replay.startedAt + replayOffset : undefined}
            stepLink={(step) => `${attemptLink}&step=${step}`}
            linkedStep={attemptIndex === targetAttempt ? target?.step : undefined}
          />
          {/* Undefined when the adapter cannot capture the app console; empty when the app logged nothing. */}
          {appConsole?.length === 0 && <p className="px-1 text-xs text-muted">{t.noConsole}</p>}
        </Section>
      )}

      {attempt && attempt.screenshots.length > 0 && (
        <Section icon={<Camera className="size-4" />} title={t.screenshots} count={attempt.screenshots.length}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {attempt.screenshots.map((shot) => (
              <button
                key={shot.path}
                onClick={() => setPreview({ src: assetUrl(shot.path), caption: shot.name })}
                className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left transition hover:border-violet-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <img
                  src={assetUrl(shot.path)}
                  alt={shot.name}
                  loading="lazy"
                  className="aspect-video w-full object-cover object-top"
                />
                <p className="truncate px-3 py-2 text-xs text-muted group-hover:text-slate-800 dark:group-hover:text-slate-300">
                  {shot.name}
                </p>
              </button>
            ))}
          </div>
        </Section>
      )}

      {test.practices && test.practices.length > 0 && <TestPractices practices={test.practices} />}

      {(test.location ||
        test.tags.length > 0 ||
        test.epic ||
        test.feature ||
        test.story ||
        test.description ||
        (test.links?.length ?? 0) > 0) && (
        <Section icon={<Info className="size-4" />} title={t.aboutTest}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              {test.location && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Link2 className="size-3.5" />
                  {test.location.file}
                  {test.location.line ? `:${test.location.line}` : ''}
                </span>
              )}
              {test.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Tag className="size-3" />@{tag}
                </span>
              ))}
            </div>
            {(test.epic || test.feature || test.story) && (
              <p className="flex flex-wrap items-center gap-1.5 text-xs">
                <Layers3 className="size-3.5 text-subtle" />
                {[test.epic, test.feature, test.story].filter(Boolean).map((part, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5">
                    {i > 0 && <ChevronRight className="size-3 text-subtle" />}
                    <span className="rounded-md px-2 py-0.5 font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {part}
                    </span>
                  </span>
                ))}
              </p>
            )}

            {test.description && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                {test.description}
              </p>
            )}

            {test.links && test.links.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {test.links.map((link) => {
                  const Icon = link.type === 'issue' ? Bug : link.type === 'tms' ? ClipboardList : ExternalLink;
                  const label = link.name ?? link.url.replace(/^https?:\/\//, '');
                  const url = httpUrl(link.url);
                  // Like every address read from the results, only http(s) is followed. Anything else (an issue key
                  // such as `SHOP-12`, another kind of address) is shown as text.
                  if (!url) {
                    return (
                      <span
                        key={`${link.type}-${link.url}`}
                        data-testid="test-link-text"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300"
                      >
                        <Icon className="size-3.5" />
                        {label}
                      </span>
                    );
                  }
                  return (
                    <a
                      key={`${link.type}-${link.url}`}
                      href={url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-violet-300 hover:text-violet-700 dark:border-slate-800 dark:text-slate-300 dark:hover:text-violet-300"
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        </Section>
      )}

      {test.parameters && test.parameters.length > 0 && (
        <Section icon={<SlidersHorizontal className="size-4" />} title={t.parameters} count={test.parameters.length}>
          <dl className="grid grid-cols-[auto_1fr] overflow-hidden rounded-xl border border-slate-200 text-sm dark:border-slate-800">
            {test.parameters.map((parameter) => (
              <div key={parameter.name} className="contents">
                <dt className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 font-medium text-slate-600 last-of-type:border-b-0 dark:border-slate-800/80 dark:bg-slate-900 dark:text-slate-400">
                  {parameter.name}
                </dt>
                <dd className="border-b border-slate-100 px-3 py-1.5 font-mono text-xs break-all text-slate-800 dark:border-slate-800/80 dark:text-slate-200">
                  {parameter.value}
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {videos.length > 0 && (
        <Section icon={<Film className="size-4" />} title={t.videos} count={videos.length}>
          {videos.map((video) => (
            <video
              key={video.path}
              src={assetUrl(video.path)}
              controls
              preload="metadata"
              className="w-full rounded-xl border border-slate-200 bg-black dark:border-slate-800"
            />
          ))}
        </Section>
      )}

      {files.length > 0 && (
        <Section icon={<Paperclip className="size-4" />} title={t.attachments} count={files.length}>
          <ul className="space-y-2">
            {files.map((file) => {
              // Playwright's trace: the hint below gives the command that opens it. Another zip is just a file.
              const isTrace = file.name === 'trace' && file.path.endsWith('.zip');
              return (
                <li
                  key={file.path}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <Paperclip className="size-4 text-subtle" />
                  <span className="font-medium text-slate-800 dark:text-slate-200">{file.name}</span>
                  <span className="font-mono text-xs text-subtle">{file.contentType}</span>
                  {isTrace && (
                    <span className="flex items-center gap-1 text-xs text-muted">
                      {t.traceHint}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-slate-800">
                        npx playwright show-trace {file.path}
                      </code>
                      <CopyButton text={`npx playwright show-trace ${file.path}`} />
                    </span>
                  )}
                  {isTextLike(file.contentType) && (
                    <a
                      href={assetUrl(file.path)}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="size-3.5" />
                      {t.open}
                    </a>
                  )}
                  <a
                    href={assetUrl(file.path)}
                    download
                    className={cx(
                      !isTextLike(file.contentType) && 'ml-auto',
                      'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10',
                    )}
                  >
                    <Download className="size-3.5" />
                    {t.download}
                  </a>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {spec.video && (
        <Section icon={<Film className="size-4" />} title={t.video}>
          <video
            src={assetUrl(spec.video.path)}
            controls
            preload="metadata"
            className="w-full rounded-xl border border-slate-200 bg-black dark:border-slate-800"
          />
        </Section>
      )}

      {test.body && (
        <Section icon={<Code2 className="size-4" />} title={t.code}>
          <pre className="scrollbar-thin overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-[12.5px] leading-relaxed text-slate-300">
            {test.body}
          </pre>
        </Section>
      )}

      {preview && <Lightbox src={preview.src} caption={preview.caption} onClose={() => setPreview(null)} />}
    </article>
  );
}
