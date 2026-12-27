import { expect, test } from 'vitest';
import { emptyState } from '../admin/src/api';
import { toListPoint } from '../admin/src/list-points';
import { toggleBatchGroup } from '../admin/src/batch-archive';
import { recognized, recap, FINDING_LIMIT, matchingRepairs, matchingFindings, flaggedStages, remainingStages } from '../admin/src/findings';

test('the earliest finding holds all subsequent work without granting unbuilt stages', () => {
  expect(recognized(4, [3, 2])).toBe(1);
  expect(recognized(4, [1, 2, 3])).toBe(0);
  expect(recognized(4, [3])).toBe(2);
  expect(recognized(2, [4])).toBe(2);
  expect(recognized(4, [])).toBe(4);
});

test('each point counts once, including points without a progress record', () => {
  const units = ['A', 'B', 'C'].map(id => ({ id, nomor: id }));
  const progress = new Map([['A', 4], ['B', 3]]);
  const summary = recap(units, progress, { A: { id: 1, stages: [2, 3], reason: 'Uji' } });
  expect(summary.flagged).toBe(1);
  expect(summary.total).toBe(3);
  expect(summary.rows.map(row => [row.physical, row.held, row.accepted])).toEqual([
    [2, 0, 2], [2, 1, 1], [2, 1, 1], [1, 1, 0],
  ]);
  expect(recap(units, progress, {}).rows[3].accepted).toBe(1);
});

test('Cor selects the exact physical stage across pages and excludes active findings and reserves', () => {
  const rows = Array.from({length: 125}, (_, i) => {
    const id = 'KERINCI-SIULAK-UJI-' + String(i + 1).padStart(3, '0');
    return { id, revision: 1, drafts: 0, state: { ...emptyState(), nomor: id } };
  });
  const stages = new Map(rows.map(row => [row.id, 2]));
  stages.set(rows[0].id, 4);
  stages.delete(rows[1].id);
  rows[2].state.status = 'Cadangan';
  rows[3].state.archived = true;
  const active = { [rows[4].id]: { id: 1, stages: [1], reason: 'Uji' } };
  const cor = matchingFindings(rows, active, false, stages, '2');
  expect(cor).toEqual(rows.slice(5));
  expect(matchingFindings(rows, active, true, stages, '2')).toEqual([rows[4]]);
  expect(matchingFindings(rows, active, false, stages, '')).toEqual([rows[0], ...cor]);
  stages.set(rows[0].id, 0);
  stages.delete(rows[4].id);
  expect(matchingFindings(rows, active, false, stages, '')).toEqual(cor);
  expect(matchingFindings(rows, active, true, stages, '')).toEqual([rows[4]]);
  expect(toggleBatchGroup(new Map(), cor.map(toListPoint), false, FINDING_LIMIT).next.size).toBe(120);
});

test('only completed, unheld points can open a repair and existing repairs can close without a feed', () => {
  const rows = ['A', 'B', 'C', 'D'].map(id => ({
    id, revision: 1, drafts: 0, state: { ...emptyState(), nomor: id },
  }));
  const stages = new Map([['A', 4], ['B', 3], ['C', 4], ['D', 4]]);
  const repairs = { C: { id: 1, kind: 'Lampu mati', note: '' } };
  const findings = { D: { id: 2, stages: [1], reason: 'Uji' } };
  expect(matchingRepairs(rows, repairs, findings, false, stages)).toEqual([rows[0]]);
  expect(matchingRepairs(rows, repairs, findings, true, new Map())).toEqual([rows[2]]);
  const units = rows.map(row => ({ id: row.id, nomor: row.id }));
  const result = recap(units, stages, findings, repairs);
  expect(result.rows.map(r => r.accepted)).toEqual([3, 3, 3, 1]);
  expect(recap(units, stages, findings).rows[3].accepted).toBe(2);
  expect(recognized(4, [2], true)).toBe(1);
});

test('verification offers the stages flagged on every chosen point and keeps the rest held', () => {
  const findings = {
    A: { id: 1, stages: [1, 2, 3, 4], reason: 'Uji' }, B: { id: 2, stages: [2, 3], reason: 'Uji' },
  };
  expect(flaggedStages(['A'], findings)).toEqual([1, 2, 3, 4]);
  expect(flaggedStages(['A', 'B'], findings)).toEqual([2, 3]);
  expect(flaggedStages([], findings)).toEqual([]);
  expect(remainingStages(findings.A, [1])).toEqual([2, 3, 4]);
  expect(recognized(4, remainingStages(findings.A, [1]))).toBe(1);
  expect(remainingStages(undefined, [1])).toEqual([]);
});
