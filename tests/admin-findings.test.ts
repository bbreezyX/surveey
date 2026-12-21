import { expect, test } from 'vitest';
import { recognized, recap } from '../admin/src/findings';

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
