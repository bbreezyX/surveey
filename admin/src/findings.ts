import { BUILD_STAGES, type SurveyProgress } from '../../src/shared/survey/progress';

export interface Finding { id: number; stages: number[]; reason: string }
export type Findings = Record<string, Finding>;
export interface Unit { id: string; nomor: string }

export function recognized(stage: number, stages: readonly number[]) {
  return Math.min(stage, ...stages.map(s => s - 1));
}

export function recap(units: Unit[], progress: SurveyProgress, findings: Findings) {
  const rows = BUILD_STAGES.map(name => ({ name, physical: 0, held: 0, accepted: 0 }));
  let flagged = 0;
  for (const unit of units) {
    const physical = progress.get(unit.nomor) ?? 0;
    const accepted = recognized(physical, findings[unit.id]?.stages ?? []);
    if (findings[unit.id]) flagged++;
    for (let i = 0; i < physical; i++) {
      rows[i].physical++;
      if (i < accepted) rows[i].accepted++;
      else rows[i].held++;
    }
  }
  return { rows, flagged, total: units.length };
}
