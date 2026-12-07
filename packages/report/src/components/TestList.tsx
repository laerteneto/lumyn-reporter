import { useEffect, useRef, useState, type RefObject } from 'react';
import type { LumynTest } from '@lumyn/schema';
import { ChevronRight, FileCode2, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { cx, formatDuration, type Filter, type ReportSpec } from '../utils';
import { ProjectBadge, StatusDot } from './StatusBadge';

export interface VisibleSpec {
  spec: ReportSpec;
  tests: LumynTest[];
}

interface Props {
  visible: VisibleSpec[];
  filter: Filter;
  onFilter: (f: Filter) => void;
  query: string;
  onQuery: (q: string) => void;
  selectedId?: string;
  onSelect: (id: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
}

export function TestList({ visible, filter, onFilter, query, onQuery, selectedId, onSelect, searchRef }: Props) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filters: Array<{ key: Filter; label: string }> = [
    { key: 'all', label: t.all },
    { key: 'failed', label: t.failed },
    { key: 'flaky', label: t.flaky },
    { key: 'passed', label: t.passed },
    { key: 'skipped', label: t.skipped },
  ];

  return (
    <aside className="card flex min-h-0 flex-col overflow-hidden">
      <div className="space-y-3 border-b border-slate-200/80 p-3 dark:border-slate-800">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t.search}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-400/20 dark:border-slate-800 dark:bg-slate-950 dark:focus:border-violet-500"
          />
          {query ? (
            <button
              onClick={() => onQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="size-4" />
            </button>
          ) : (
            <kbd className="absolute top-1/2 right-2 -translate-y-1/2 rounded border border-slate-200 px-1.5 font-mono text-[10px] text-slate-400 dark:border-slate-700">
              /
            </kbd>
          )}
        </label>
        <div className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => onFilter(f.key)}
              className={cx(
                'rounded-full px-2.5 py-1 text-xs font-medium transition',
                filter === f.key
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2">
        {visible.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center text-sm text-slate-500">
            <Search className="size-6 text-slate-300" />
            {t.noResults}
            <button
              onClick={() => {
                onQuery('');
                onFilter('all');
              }}
              className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
            >
              {t.clearFilters}
            </button>
          </div>
        )}
        {visible.map(({ spec, tests }) => {
          const isCollapsed = collapsed.has(spec.id);
          const failed = spec.tests.filter((x) => x.status === 'failed').length;
          return (
            <div key={spec.id} className="mb-1">
              <button
                onClick={() => toggle(spec.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50"
                title={spec.relativePath}
              >
                <ChevronRight className={cx('size-3.5 shrink-0 text-slate-400 transition', !isCollapsed && 'rotate-90')} />
                <FileCode2 className="size-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate">{spec.relativePath}</span>
                {spec.project && <ProjectBadge project={spec.project} />}
                {failed > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 text-[10px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-400">
                    {failed}
                  </span>
                )}
                <span className="text-[10px] font-normal text-slate-400 tabular-nums">{spec.tests.length}</span>
              </button>
              {!isCollapsed && (
                <ul className="mt-0.5 space-y-px pl-3">
                  {tests.map((test) => {
                    const selected = test.id === selectedId;
                    const parents = test.titlePath.slice(0, -1).join(' › ');
                    return (
                      <li key={test.id}>
                        <button
                          ref={selected ? selectedRef : undefined}
                          onClick={() => onSelect(test.id)}
                          className={cx(
                            'flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition',
                            selected
                              ? 'border-violet-300 bg-violet-50 dark:border-violet-500/40 dark:bg-violet-500/10'
                              : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50',
                          )}
                        >
                          <StatusDot status={test.status} flaky={test.flaky} className="mt-1.5" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-slate-800 dark:text-slate-200">{test.title}</span>
                            {parents && <span className="block truncate text-xs text-slate-400">{parents}</span>}
                          </span>
                          <span className="mt-0.5 shrink-0 text-[11px] text-slate-400 tabular-nums">
                            {test.durationMs > 0 ? formatDuration(test.durationMs) : ''}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-t border-slate-200/80 px-3 py-2 text-[11px] text-slate-400 dark:border-slate-800">
        {t.selectHint}
      </div>
    </aside>
  );
}
