import type { PointRow } from './api';
export { recognized } from '../../src/shared/survey/progress';
import { recognized, BUILD_STAGES, type SurveyProgress } from '../../src/shared/survey/progress';

export const FINDING_LIMIT = 500;
export const PROGRESS_FILTERS = [
  { value: '', label: 'Semua progres fisik' },
  { value: '1', label: 'Galian selesai' },
  { value: '2', label: 'Cor selesai' },
  { value: '3', label: 'Tiang selesai' },
  { value: '4', label: 'Terpasang' },
];

export interface Finding { id: number; stages: number[]; reason: string }
export type Findings = Record<string, Finding>;
export interface Unit { id: string; nomor: string }

/** Stages flagged on every one of these points: the only ones a single verification can cover for all of them. */
export function flaggedStages(ids: readonly string[], findings: Findings): number[] {
  const [first, ...rest] = ids.map(id => findings[id]?.stages ?? []);
  return (first ?? []).filter(stage => rest.every(stages => stages.includes(stage)));
}
/** What stays held once `verified` is saved. */
export const remainingStages = (finding: Finding | undefined, verified: readonly number[]) =>
  (finding?.stages ?? []).filter(stage => !verified.includes(stage));

export function recap(units: Unit[], progress: SurveyProgress, findings: Findings, repairs: Repairs = {}) {
  const rows = BUILD_STAGES.map(name => ({ name, physical: 0, held: 0, accepted: 0 }));
  let flagged = 0;
  for (const unit of units) {
    const physical = progress.get(unit.nomor) ?? 0;
    const accepted = recognized(physical, findings[unit.id]?.stages ?? [], !!repairs[unit.id]);
    if (findings[unit.id]) flagged++;
    for (let i = 0; i < physical; i++) {
      rows[i].physical++;
      if (i < accepted) rows[i].accepted++;
      else rows[i].held++;
    }
  }
  return { rows, flagged, total: units.length, counted: rows.reduce((sum, row) => sum + row.accepted, 0) };
}

/** Match the latest physical stage, before applying the hold or paginating. */
export function matchingFindings(candidates: PointRow[], findings: Findings, resolving: boolean,
  progress: SurveyProgress, progressFilter: string) {
  return candidates.filter(row => {
    if (resolving !== !!findings[row.id]) return false;
    if (!resolving && (row.state.archived || row.state.status === 'Cadangan')) return false;
    const physical = progress.get(row.state.nomor) ?? 0;
    if (!resolving && physical === 0) return false;
    return !progressFilter || physical === Number(progressFilter);
  });
}

export type Repairs = Record<string, { id: number; kind: string; note: string }>;

export function matchingRepairs(rows: PointRow[], repairs: Repairs, findings: Findings, resolving: boolean, progress: SurveyProgress) {
  return rows.filter(({ id, state }) => resolving ? !!repairs[id] :
    !repairs[id] && !findings[id] && !state.archived && state.status !== 'Cadangan' && progress.get(state.nomor) === 4);
}
