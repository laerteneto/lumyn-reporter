import type { ReactNode } from 'react';
import { useI18n } from '../i18n';

export interface ResultGroup {
  key: string;
  label: ReactNode;
  passed: number;
  failed: number;
  /** Skipped and pending tests. */
  other: number;
}

/** One row per group with a stacked passed / failed / not-run bar. Clicking a row filters the test list. */
export function ResultBars({ groups, onSelect }: { groups: ResultGroup[]; onSelect: (key: string) => void }) {
  const { t } = useI18n();
  return (
    <ul className="space-y-1.5">
      {groups.map((group) => {
        const total = group.passed + group.failed + group.other;
        return (
          <li key={group.key}>
            <button
              onClick={() => onSelect(group.key)}
              className="w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <span className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 truncate font-medium text-violet-700 dark:text-violet-300">{group.label}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {group.passed}/{total - group.other}
                  {group.other > 0 && ` · ${group.other} ${t.skipped.toLowerCase()}`}
                </span>
              </span>
              <span className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <span className="bg-emerald-500" style={{ width: `${(group.passed / total) * 100}%` }} />
                <span className="bg-rose-500" style={{ width: `${(group.failed / total) * 100}%` }} />
                <span className="bg-slate-300 dark:bg-slate-600" style={{ width: `${(group.other / total) * 100}%` }} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Counts results per key (tests can belong to several keys, e.g. tags). Groups with failures come first. */
export function groupResults<T extends { status: string }>(
  items: T[],
  keysOf: (item: T) => string[],
  labelOf: (key: string) => ReactNode = (key) => key,
): ResultGroup[] {
  const groups = new Map<string, ResultGroup>();
  for (const item of items) {
    for (const key of keysOf(item)) {
      const group = groups.get(key) ?? { key, label: labelOf(key), passed: 0, failed: 0, other: 0 };
      if (item.status === 'passed') group.passed += 1;
      else if (item.status === 'failed') group.failed += 1;
      else group.other += 1;
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.failed - a.failed || a.key.localeCompare(b.key));
}
