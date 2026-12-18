import { useEffect, useRef, useState } from 'react';
import type { LumynReport } from '@lumyn/schema';
import { ChevronDown, Download, FileText, Table2 } from 'lucide-react';
import { downloadCsv, exportName, printSummary, reportCsv } from '../export';
import { useI18n } from '../i18n';

const ITEM =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800';

/**
 * Takes the run out of the report: a summary on paper (the browser's "Save as PDF") and a table with every test.
 * Both follow the language of the report, and cover the whole run whatever the filters of the list.
 */
export function ExportMenu({ report }: { report: LumynReport }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div
      ref={box}
      className="relative mr-1"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="export-menu"
        aria-label={t.export}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700"
      >
        <Download className="size-3.5" />
        <span className="hidden sm:inline">{t.export}</span>
        <ChevronDown className="size-3.5 text-subtle" />
      </button>
      {open && (
        <div
          id="export-menu"
          className="absolute left-0 z-40 sm:right-0 sm:left-auto mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/40"
        >
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              close();
              printSummary(exportName(report));
            }}
          >
            <FileText className="mt-0.5 size-4 shrink-0 text-violet-700 dark:text-violet-300" />
            <span>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">{t.exportPdf}</span>
              <span className="block text-xs leading-relaxed text-muted">{t.exportPdfHint}</span>
            </span>
          </button>
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              close();
              downloadCsv(exportName(report), reportCsv(report, t, locale));
            }}
          >
            <Table2 className="mt-0.5 size-4 shrink-0 text-violet-700 dark:text-violet-300" />
            <span>
              <span className="block text-sm font-medium text-slate-900 dark:text-white">{t.exportCsv}</span>
              <span className="block text-xs leading-relaxed text-muted">{t.exportCsvHint}</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
