import type { ReactNode } from 'react';
import type { LumynEnvironment } from '@lumyn/schema';
import { ExternalLink } from 'lucide-react';
import { useI18n } from '../i18n';
import { httpUrl, osLabel } from '../utils';

/** Where and how the tests ran: framework, browser, CI, plus the team's custom values. */
export function EnvironmentPanel({ environment }: { environment: LumynEnvironment }) {
  const { t } = useI18n();
  const { framework, browser, os, node, baseUrl, ci, custom } = environment;
  const rows: Array<[string, ReactNode]> = [];
  if (framework?.name && framework.name !== 'unknown') {
    rows.push([t.envLabels.framework, `${framework.name} ${framework.version ?? ''}`.trim()]);
  }
  if (browser) rows.push([t.envLabels.browser, `${browser.name} ${browser.version ?? ''}`.trim()]);
  if (os) rows.push([t.envLabels.os, osLabel(os.name, os.version) ?? os.name]);
  if (node) rows.push([t.envLabels.node, node]);
  if (baseUrl) rows.push([t.envLabels.baseUrl, baseUrl]);
  if (ci?.provider) rows.push([t.envLabels.ci, ci.provider]);
  if (ci?.branch) rows.push([t.envLabels.branch, ci.branch]);
  if (ci?.commit) rows.push([t.envLabels.commit, ci.commit.slice(0, 12)]);
  if (httpUrl(ci?.buildUrl)) {
    rows.push([
      t.envLabels.build,
      <a
        key="build"
        href={httpUrl(ci?.buildUrl)}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1 text-violet-600 hover:underline dark:text-violet-400"
      >
        {t.openBuild}
        <ExternalLink className="size-3" />
      </a>,
    ]);
  }
  for (const [key, value] of Object.entries(custom ?? {})) rows.push([key, value]);
  if (rows.length === 0) return null;

  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2 xl:grid-cols-3 dark:border-slate-800">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="truncate font-medium text-slate-800 dark:text-slate-200">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
