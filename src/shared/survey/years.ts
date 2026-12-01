// Programme years. Each unit carries the year whose allocation it belongs to (the Tahun property); units
// published before that field existed are all 2026's, the map's first programme.
export const DEFAULT_YEAR = 2026;
// The years the public map offers, newest first. A year is announced before its units are published, so the
// sidebar rail can say that it has none yet, rather than the year appearing only on the day it fills.
export const ANNOUNCED_YEARS: readonly number[] = [2027, 2026];
export interface YearSummary { year: number; count: number }
// Four digits from 2020 on: a two-digit "27" or a decimal is a data mistake, not a year to guess at.
export function parseYear(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return DEFAULT_YEAR;
  const year = typeof value === 'number' ? value : typeof value === 'string' && /^\s*\d{4}\s*$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(year) && year >= 2020 && year <= 2100 ? year : null;
}
// Every announced year plus any year found in the data, newest first, with its official units (reserves are
// outside the allocation, as in every other count).
export function summarizeYears(points: readonly { tahun: number; cadangan: boolean }[], announced: readonly number[] = ANNOUNCED_YEARS): YearSummary[] {
  const counts = new Map(announced.map(year => [year, 0]));
  for (const point of points) counts.set(point.tahun, (counts.get(point.tahun) ?? 0) + (point.cadangan ? 0 : 1));
  return [...counts].map(([year, count]) => ({ year, count })).sort((a, b) => b.year - a.year);
}
// The newest year that has units: a new programme opens by itself once its first units are published, and an
// announced year with none yet never greets a reader with an empty map.
export function initialYear(years: readonly YearSummary[]): number {
  return years.find(entry => entry.count > 0)?.year ?? DEFAULT_YEAR;
}
