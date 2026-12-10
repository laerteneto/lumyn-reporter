import { useEffect, useRef, useState, type RefObject } from 'react';
import type { LumynTest } from '@lumyn/schema';
import { ChevronRight, FileCode2, Search, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  cx,
  formatDuration,
  type Changes,
  type Facets,
  type Filter,
  type ReportSpec,
  type facetOptions,
} from '../utils';
import { QuarantineBadge } from './QuarantinePanel';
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
  facets: Facets;
  onFacets: (facets: Facets) => void;
  options: ReturnType<typeof facetOptions>;
  /** Change of each test compared with the chosen past run (badges). */
  changes: Changes;
}

function FacetSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value?: string;
  onChange: (value?: string) => void;
  placeholder: string;
  options: Array<{ value: string; label: string }>;
}) {
  if (options.length === 0) return null;
  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || undefined)}
      className={cx(
        'min-w-[45%] flex-1 rounded-lg border bg-white px-2 py-1 text-xs outline-none transition focus:ring-2 focus:ring-violet-400/30 dark:bg-slate-950',
        value
          ? 'border-violet-400 text-violet-700 dark:border-violet-500 dark:text-violet-300'
          : 'border-slate-200 text-slate-500 dark:border-slate-800',
      )}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function TestList({
  visible,
  filter,
  onFilter,
  query,
  onQuery,
  selectedId,
  onSelect,
  searchRef,
  facets,
  onFacets,
  options,
  changes,
}: Props) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  // The filter menus stay behind a button, so the list starts with the search and the status tabs only. A filter set
  // from the overview (a failure reason, a tag…) opens them, so the reader sees what is narrowing the list.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [lastFacets, setLastFacets] = useState(facets);
  const activeFacets = Object.values(facets).filter(Boolean).length;
  if (lastFacets !== facets) {
    setLastFacets(facets);
    if (activeFacets > 0) setFiltersOpen(true);
  }
  const hasFacets =
    options.tags.length > 0 ||
    options.changes.length > 0 ||
    options.groups.length > 0 ||
    options.features.length > 0 ||
    options.severities.length > 0 ||
    options.projects.length > 1 ||
    options.categories.length > 0;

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
    ...(options.quarantine ? [{ key: 'quarantine' as const, label: t.quarantineFilter }] : []),
  ];

  return (
    <aside className="card flex min-h-0 flex-col overflow-hidden">
      <div className="space-y-3 border-b border-slate-200/80 p-3 dark:border-slate-800">
        <div className="flex gap-2">
          <label className="relative block min-w-0 flex-1">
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
          {hasFacets && (
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              data-testid="filters-toggle"
              className={cx(
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition',
                filtersOpen || activeFacets > 0
                  ? 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800/50',
              )}
            >
              <SlidersHorizontal className="size-3.5" />
              {t.filters}
              {activeFacets > 0 && (
                <span className="rounded-full bg-violet-600 px-1.5 text-[10px] leading-4 text-white tabular-nums">
                  {activeFacets}
                </span>
              )}
            </button>
          )}
        </div>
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
        {hasFacets && filtersOpen && (
          <div className="flex flex-wrap gap-1.5" data-testid="filters">
            <FacetSelect
              value={facets.group}
              onChange={(group) => onFacets({ ...facets, group })}
              placeholder={t.allGroups}
              options={options.groups.map((g) => ({ value: g.id, label: g.label }))}
            />
            <FacetSelect
              value={facets.change}
              onChange={(change) => onFacets({ ...facets, change })}
              placeholder={t.allChanges}
              options={options.changes.map((c) => ({ value: c, label: t.changes[c] ?? c }))}
            />
            <FacetSelect
              value={facets.tag}
              onChange={(tag) => onFacets({ ...facets, tag })}
              placeholder={t.allTags}
              options={options.tags.map((tag) => ({ value: tag, label: `@${tag}` }))}
            />
            <FacetSelect
              value={facets.feature}
              onChange={(feature) => onFacets({ ...facets, feature })}
              placeholder={t.allFeatures}
              options={options.features.map((feature) => ({ value: feature, label: feature }))}
            />
            <FacetSelect
              value={facets.severity}
              onChange={(severity) => onFacets({ ...facets, severity })}
              placeholder={t.allSeverities}
              options={options.severities.map((s) => ({ value: s, label: t.severities[s] ?? s }))}
            />
            {options.projects.length > 1 && (
              <FacetSelect
                value={facets.project}
                onChange={(project) => onFacets({ ...facets, project })}
                placeholder={t.allProjects}
                options={options.projects.map((p) => ({ value: p, label: p }))}
              />
            )}
            <FacetSelect
              value={facets.category}
              onChange={(category) => onFacets({ ...facets, category })}
              placeholder={t.allCategories}
              options={options.categories.map((c) => ({ value: c, label: t.categories[c]?.[0] ?? c }))}
            />
            {Object.values(facets).some(Boolean) && (
              <button
                onClick={() => onFacets({})}
                className="rounded-lg px-2 py-1 text-xs font-medium text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-500/10"
              >
                {t.clearAll}
              </button>
            )}
          </div>
        )}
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
                onFacets({});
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
                <ChevronRight
                  className={cx('size-3.5 shrink-0 text-slate-400 transition', !isCollapsed && 'rotate-90')}
                />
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
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm text-slate-800 dark:text-slate-200">{test.title}</span>
                              {test.quarantine && <QuarantineBadge expired={test.quarantine.expired} />}
                              {changes[test.id] && t.changeBadge[changes[test.id]!] && (
                                <span
                                  className={cx(
                                    'shrink-0 rounded px-1 text-[10px] font-medium',
                                    changes[test.id] === 'fixed'
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
                                      : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400',
                                  )}
                                >
                                  {t.changeBadge[changes[test.id]!]}
                                </span>
                              )}
                            </span>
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
