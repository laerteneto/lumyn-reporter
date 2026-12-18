import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { testFailureMarkdown, type LumynReport } from '@lumyn/schema';
import { Header } from './components/Header';
import { useI18n } from './i18n';
import { Overview, OVERVIEW_TABS, type OverviewTab } from './components/Overview';
import { Summary } from './components/Summary';
import { TestDetail, type TestTarget } from './components/TestDetail';
import { TestList, type VisibleSpec } from './components/TestList';
import {
  changesSince,
  facetOptions,
  lastPastRun,
  matchesFacets,
  matchesFilter,
  matchesQuery,
  scrollBehavior,
  type Facets,
  type Filter,
} from './utils';

function readHash(): string | undefined {
  const match = /^#\/test\/([\w-]+)/.exec(location.hash);
  return match?.[1];
}

/**
 * What a link asks for besides the test: an attempt, a step of its timeline, a moment of its replay.
 * `#/test/<id>?attempt=2&step=14` or `#/test/<id>?attempt=2&t=3500` (ms into the recording).
 */
function readTarget(): TestTarget | undefined {
  const query = /^#\/test\/[\w-]+\?(.+)$/.exec(location.hash)?.[1];
  if (!query) return undefined;
  const params = new URLSearchParams(query);
  const number = (name: string) => {
    const value = Number(params.get(name));
    return params.has(name) && Number.isFinite(value) && value >= 0 ? value : undefined;
  };
  return { key: query, attempt: number('attempt'), step: number('step'), t: number('t') };
}

/** `#/insights` and `#/run` open that tab of the overview; anything else is the first tab. */
function readTab(): OverviewTab | undefined {
  const name = /^#\/(\w+)$/.exec(location.hash)?.[1];
  return OVERVIEW_TABS.find((tab) => tab === name);
}

/** The address of the overview on a tab: no hash for the first one. */
const tabUrl = (tab: OverviewTab) => (tab === 'overview' ? location.pathname + location.search : `#/${tab}`);

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

export function App({ report }: { report: LumynReport }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [facets, setFacets] = useState<Facets>({});
  // The past run the changes (new failures, fixed…) are counted against: the last one, unless the reader picks another.
  const [baseline, setBaseline] = useState(() => lastPastRun(report.history));
  const changes = useMemo(() => changesSince(report.history, baseline), [report, baseline]);
  const options = useMemo(() => facetOptions(report, changes), [report, changes]);
  const [selectedId, setSelectedId] = useState<string | undefined>(readHash);
  const [target, setTarget] = useState<TestTarget | undefined>(readTarget);
  // Kept here, not in the overview, so it is still the same tab after a test is opened and closed.
  const [tab, setTab] = useState<OverviewTab>(() => readTab() ?? 'overview');
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  // Phones only (below lg): the test list starts folded into one bar, so the overview comes right after the
  // verdict instead of after a box of tests with its own scroll.
  const [listOpen, setListOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = `${report.title} · Lumyn`;
  }, [report.title]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('lumyn:theme', dark ? 'dark' : 'light');
    } catch {
      /* ignore */
    }
  }, [dark]);

  useEffect(() => {
    const onHash = () => {
      setSelectedId(readHash());
      setTarget(readTarget());
      const next = readTab();
      if (next) setTab(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Where the keyboard focus goes after the panel changes: the opened test's title, or the overview tab after it is
  // closed. The control that opened it (a failure in the overview, the back link) is gone by then, and a screen
  // reader would otherwise be left on the page body. Not after a click in the test list or j / k: focus stays there.
  const focusAfter = useRef(false);
  const scrollToMain = useRef(false);
  // On a phone the list is folded above the overview. A filter set from the overview or from the counts at the top
  // unfolds it and brings it into view: otherwise the tap changes a folded bar far above and seems to do nothing.
  const listWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollToList = useRef(false);
  const revealList = useCallback(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    setListOpen(true);
    scrollToList.current = true;
  }, []);
  const select = useCallback(
    (id: string | undefined, options?: { keepFocus?: boolean }) => {
      const wide = window.matchMedia('(min-width: 1024px)').matches;
      // On a phone the list folds when a test opens, so the focus goes to the test, even from the list.
      focusAfter.current = !options?.keepFocus && (!wide || !document.activeElement?.closest('[data-test-list]'));
      setSelectedId(id);
      if (id && !wide) setListOpen(false);
      setTarget(undefined);
      history.replaceState(null, '', id ? `#/test/${id}` : tabUrl(tab));
      mainRef.current?.scrollTo({ top: 0 });
      // Stacked layout (narrow screens): bring the details panel into view, once the list has folded (see below).
      scrollToMain.current = !!id && !wide;
    },
    [tab],
  );

  useEffect(() => {
    // After the render: on a phone the list above has folded by now, so the panel is where the scroll will end.
    if (scrollToMain.current) {
      scrollToMain.current = false;
      mainRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }
    if (!focusAfter.current) return;
    focusAfter.current = false;
    const element = selectedId
      ? document.getElementById('test-title')
      : document.querySelector('[role="tab"][aria-selected="true"]');
    (element as HTMLElement | null)?.focus({ preventScroll: true });
  }, [selectedId]);

  useEffect(() => {
    if (!scrollToList.current) return;
    scrollToList.current = false;
    listWrapRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  }, [listOpen, filter, facets, query]);

  const openTab = useCallback((next: OverviewTab) => {
    setTab(next);
    history.replaceState(null, '', tabUrl(next));
    mainRef.current?.scrollTo({ top: 0 });
  }, []);

  const visible: VisibleSpec[] = useMemo(
    () =>
      report.specs
        .map((spec) => ({
          spec,
          tests: spec.tests.filter(
            (test) =>
              matchesFilter(test, filter) &&
              matchesFacets(test, spec, facets, changes, report.failureGroups) &&
              matchesQuery(test, spec, query.trim()),
          ),
        }))
        .filter((group) => group.tests.length > 0),
    [report, filter, query, facets, changes],
  );

  const flatVisible = useMemo(() => visible.flatMap((g) => g.tests.map((t) => t.id)), [visible]);

  const testsById = useMemo(
    () => new Map(report.specs.flatMap((spec) => spec.tests.map((test) => [test.id, { spec, test }] as const))),
    [report],
  );
  const selected = selectedId ? testsById.get(selectedId) : undefined;
  const aiText = useMemo(
    () => (selected ? testFailureMarkdown(report, selected.test.id) : undefined),
    [report, selected],
  );

  // A layout effect, so the shortcuts exist as soon as the report is on the page. With a plain effect they were
  // registered a moment after the first paint, and a key pressed in between was lost (a test in CI lost one).
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (isTyping(e.target)) (e.target as HTMLElement).blur();
        else if (selectedId) select(undefined);
        return;
      }
      if (isTyping(e.target)) return;
      if (e.key === '/') {
        e.preventDefault();
        setListOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (e.key === 'j' || e.key === 'k' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (flatVisible.length === 0) return;
        e.preventDefault();
        const index = selectedId ? flatVisible.indexOf(selectedId) : -1;
        const delta = e.key === 'j' || e.key === 'ArrowDown' ? 1 : -1;
        const next = index === -1 ? 0 : Math.min(Math.max(index + delta, 0), flatVisible.length - 1);
        select(flatVisible[next], { keepFocus: true });
      } else if (e.key === 'f') {
        setFilter((f) => (f === 'failed' ? 'all' : 'failed'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flatVisible, selectedId, select]);

  return (
    <div className="flex min-h-full flex-col lg:h-full print:hidden">
      {/* For keyboard users: straight to the details, past the header, the summary and the test list. */}
      <button
        type="button"
        onClick={() => mainRef.current?.focus()}
        className="fixed top-2 left-2 z-50 -translate-y-[200%] rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white focus:translate-y-0"
      >
        {t.skipToDetails}
      </button>
      <Header report={report} dark={dark} onToggleTheme={() => setDark((d) => !d)} />
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-4 lg:min-h-0 lg:flex-1 lg:p-5">
        <Summary
          report={report}
          filter={filter}
          onFilter={(next) => {
            setFilter(next);
            revealList();
          }}
          compact={!!selected}
        />
        <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(320px,420px)_1fr] lg:grid-rows-[minmax(0,1fr)]">
          <div ref={listWrapRef} className="flex min-h-0 scroll-mt-4 flex-col lg:h-auto">
            <TestList
              visible={visible}
              filter={filter}
              onFilter={setFilter}
              query={query}
              onQuery={setQuery}
              selectedId={selectedId}
              onSelect={select}
              searchRef={searchRef}
              facets={facets}
              onFacets={setFacets}
              options={options}
              changes={changes}
              open={listOpen}
              onOpen={setListOpen}
            />
          </div>
          <main
            ref={mainRef}
            tabIndex={-1}
            className="card scrollbar-thin scroll-mt-4 p-4 sm:scroll-mt-20 sm:p-5 lg:min-h-0 lg:overflow-y-auto lg:p-6"
          >
            {selected ? (
              <TestDetail
                key={`${selected.test.id}|${target?.key ?? ''}`}
                target={target}
                test={selected.test}
                spec={selected.spec}
                history={report.history}
                aiText={aiText}
                onBack={() => select(undefined)}
                onOpenTest={(id) => select(id)}
              />
            ) : (
              <Overview
                report={report}
                tab={tab}
                onTab={openTab}
                baseline={baseline}
                onBaseline={setBaseline}
                changes={changes}
                onSelect={select}
                onCategory={(category) => {
                  setFilter('all');
                  setFacets({ category });
                  revealList();
                }}
                onTag={(tag) => {
                  setFacets({ tag });
                  revealList();
                }}
                onSpec={(path) => {
                  setFilter('all');
                  setQuery(path);
                  revealList();
                }}
                onFeature={(feature) => {
                  setFacets({ feature });
                  revealList();
                }}
                onGroup={(group) => {
                  setFilter('all');
                  setFacets({ group });
                  revealList();
                }}
                onChange={(change) => {
                  setFilter('all');
                  setFacets({ change });
                  revealList();
                }}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
