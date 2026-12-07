import type { LumynReport } from '@lumyn/schema';

/** Reads the report data embedded in the HTML. In dev, falls back to ./sample-report.json. */
export async function loadReport(): Promise<LumynReport> {
  const raw = document.getElementById('lumyn-data')?.textContent?.trim() ?? '';
  if (raw.startsWith('{')) return JSON.parse(raw) as LumynReport;
  const response = await fetch('./sample-report.json');
  if (!response.ok) throw new Error('No report data found.');
  return (await response.json()) as LumynReport;
}
