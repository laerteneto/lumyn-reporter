import type { LumynReport } from '@lumyn/schema';
import { ChevronRight, Layers, MapPin } from 'lucide-react';
import { useI18n } from '../i18n';
import { ProjectBadge } from './StatusBadge';

/** Failed tests grouped by cause: "3 tests failed with this error — fixing one probably fixes them all". */
export function FailureGroups({ report, onGroup }: { report: LumynReport; onGroup: (id: string) => void }) {
  const { t } = useI18n();
  const groups = report.failureGroups ?? [];
  if (groups.length === 0) return null;
  const byId = new Map(
    report.specs.flatMap((spec) => spec.tests.map((test) => [test.id, { test, project: spec.project }] as const)),
  );

  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        <Layers className="size-4 text-slate-400" />
        {t.sameCause}
      </h3>
      <ul className="space-y-2">
        {groups.map((group) => (
          <li key={group.id}>
            <button
              onClick={() => onGroup(group.id)}
              className="group w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-500/40"
            >
              <span className="flex items-start gap-3">
                <span className="rounded-lg bg-rose-50 px-2 py-1 text-sm font-semibold tabular-nums text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">
                  {group.tests.length}×
                </span>
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-sm font-medium text-slate-900 dark:text-white">
                    {t.sameCauseCount(group.tests.length)}
                    {group.category && t.categories[group.category] && (
                      <span className="ml-2 rounded-md bg-rose-50 px-1.5 py-px text-[11px] font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                        {t.categories[group.category][0]}
                      </span>
                    )}
                  </span>
                  <span className="block truncate font-mono text-xs text-rose-600 dark:text-rose-400">
                    {group.name}: {group.message}
                  </span>
                  {group.location && (
                    <span className="flex items-center gap-1 font-mono text-xs text-slate-400">
                      <MapPin className="size-3" />
                      {group.location}
                    </span>
                  )}
                  <span className="flex flex-wrap gap-1.5 pt-1">
                    {group.tests.slice(0, 6).map((id) => {
                      const item = byId.get(id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {item?.test.title ?? id}
                          {item?.project && <ProjectBadge project={item.project} />}
                        </span>
                      );
                    })}
                    {group.tests.length > 6 && (
                      <span className="text-[11px] text-slate-400">+{group.tests.length - 6}</span>
                    )}
                  </span>
                  <span className="block text-xs text-slate-500">{t.sameCauseHint}</span>
                </span>
                <ChevronRight className="mt-1 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-violet-500" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
