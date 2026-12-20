import type { ReactNode } from 'react';
import type { LumynReport } from '@lumyn/schema';
import { Globe, GitBranch, GitCommit, Monitor, Moon, Sun } from 'lucide-react';
import { useI18n } from '../i18n';
import { formatDate, frameworkLabel, osLabel } from '../utils';
import { ExportMenu } from './ExportMenu';

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg shadow-violet-500/20">
        <svg viewBox="0 0 24 24" className="size-4 fill-white" aria-hidden="true">
          <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z" />
        </svg>
      </div>
      <span className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">Lumyn</span>
    </div>
  );
}

function Chip({ icon, children, title }: { icon: ReactNode; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
    >
      {icon}
      {children}
    </span>
  );
}

const HOUR = 60 * 60 * 1000;

export function Header({
  report,
  dark,
  onToggleTheme,
}: {
  report: LumynReport;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { t, locale, setLocale } = useI18n();
  const env = report.environment;
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return (
    <header className="z-30 border-b sm:sticky sm:top-0 border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/80">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
        <Logo />
        <div className="hidden h-6 w-px bg-slate-200 sm:block dark:bg-slate-800" />
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-white">{report.title}</h1>
          {/* When the tests ran. The report can be generated again later from the same results: then that date
              follows, so nobody takes it for the date of the run. */}
          <p className="text-xs text-muted">
            {t.ranAt} {formatDate(report.startedAt, locale)}
            {report.generatedAt - report.finishedAt > HOUR && (
              <>
                {' · '}
                {t.generatedAt.toLowerCase()} {formatDate(report.generatedAt, locale)}
              </>
            )}
          </p>
        </div>
        <div className="hidden flex-1 flex-wrap items-center gap-2 sm:flex">
          {env.framework?.name && env.framework.name !== 'unknown' && (
            <Chip icon={<span className="size-2 rounded-full bg-emerald-500" />}>
              {env.framework.name.split(' + ').map(frameworkLabel).join(' + ')} {env.framework.version ?? ''}
            </Chip>
          )}
          {env.browser && (
            <Chip icon={<Globe className="size-3.5" />}>
              {capitalize(env.browser.name)} {env.browser.version?.split('.')[0]}
            </Chip>
          )}
          {env.os && <Chip icon={<Monitor className="size-3.5" />}>{osLabel(env.os.name, env.os.version)}</Chip>}
          {env.ci?.branch && (
            <Chip icon={<GitBranch className="size-3.5" />} title={env.ci.provider}>
              {env.ci.branch}
            </Chip>
          )}
          {env.ci?.commit && <Chip icon={<GitCommit className="size-3.5" />}>{env.ci.commit.slice(0, 7)}</Chip>}
        </div>
        <div className="flex items-center gap-1">
          <ExportMenu report={report} />
          <div
            role="group"
            className="flex rounded-lg border border-slate-200 p-0.5 text-xs dark:border-slate-800"
            aria-label={t.language}
          >
            {(['en', 'pt'] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLocale(l)}
                aria-pressed={locale === l}
                className={
                  'rounded-md px-2 py-1 font-medium uppercase transition ' +
                  (locale === l
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-muted hover:text-slate-800 dark:hover:text-slate-200')
                }
              >
                {l}
              </button>
            ))}
          </div>
          <button
            onClick={onToggleTheme}
            className="rounded-lg p-2 text-muted transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label={t.theme}
            title={t.theme}
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
