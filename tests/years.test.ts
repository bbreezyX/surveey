import { expect, it } from 'vitest';
import { parseSurveyCollection } from '../src/public/data/parse';
import { createSurveyState } from '../src/public/state/survey.svelte';
import { initialYear, summarizeYears } from '../src/shared/survey/years';
const unit = (code: string, properties: Record<string, unknown> = {}, lon = 103.5) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, -1.5] }, properties: { Nomor: `KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-${code}`, ...properties } });
const collection = (features: unknown[]) => ({ type: 'FeatureCollection', features });
const dataset = (features: unknown[]) => ({ points: parseSurveyCollection(collection(features)), boundaries: [], dissolved: { type: 'FeatureCollection' as const, features: [] } });

it('files units published before the year field under 2026 and reads Tahun as a number or text', () => {
  const [plain, numeric, text] = parseSurveyCollection(collection([unit('001'), unit('002', { Tahun: 2027 }), unit('003', { Tahun: ' 2027 ' })]));
  expect([plain.tahun, numeric.tahun, text.tahun]).toEqual([2026, 2027, 2027]);
});

it('rejects a Tahun that is not a programme year instead of filing the unit under the wrong year', () => {
  expect(() => parseSurveyCollection(collection([unit('001', { Tahun: '27' })]))).toThrow(/Tahun/);
  expect(() => parseSurveyCollection(collection([unit('001', { Tahun: 2027.5 })]))).toThrow(/Tahun/);
});

it('lists announced years before they have units, newest first, counting only official units', () => {
  const points = parseSurveyCollection(collection([unit('001'), unit('002', { Status: 'Cadangan' }), unit('003', { Tahun: 2028 })]));
  expect(summarizeYears(points, [2027, 2026])).toEqual([{ year: 2028, count: 1 }, { year: 2027, count: 0 }, { year: 2026, count: 1 }]);
});

it('opens on the newest year that has units, and on 2026 when nothing is published', () => {
  expect(initialYear([{ year: 2027, count: 0 }, { year: 2026, count: 500 }])).toBe(2026);
  expect(initialYear([{ year: 2027, count: 3 }, { year: 2026, count: 500 }])).toBe(2027);
  expect(initialYear([{ year: 2027, count: 0 }])).toBe(2026);
});

it('shows only the chosen year on the list and map', () => {
  const state = createSurveyState(dataset([unit('001'), unit('002', {}, 103.6), unit('003', { Tahun: 2027 }, 103.7)]));
  expect(state.year).toBe(2027);
  expect(state.points.map(point => point.nomor.slice(-3))).toEqual(['003']);
  state.year = 2026;
  expect(state.points.map(point => point.nomor.slice(-3))).toEqual(['001', '002']);
  expect(state.years).toEqual([{ year: 2027, count: 1 }, { year: 2026, count: 2 }]);
});

it('starts the new year from the province view with nothing searched, filtered or open', () => {
  const state = createSurveyState(dataset([unit('001'), unit('002', { Duplikat: true }, 103.6)]));
  state.openRegion('Kota Jambi', 'duplikat');
  state.query = 'raden';
  state.select('KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-001');
  const revision = state.fitRevision;
  state.year = 2027;
  expect([state.activeRegion, state.statusFilter, state.query, state.selectedNomor]).toEqual([null, null, '', null]);
  expect(state.points).toEqual([]);
  expect(state.fitRevision).toBeGreaterThan(revision);
});

it('switches to the linked unit\'s year when a link names a unit from another year', () => {
  const state = createSurveyState(dataset([unit('001'), unit('002', { Tahun: 2027 }, 103.6)]));
  state.year = 2026;
  expect(state.openLinked('KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002')).toBe(true);
  expect(state.year).toBe(2027);
  expect(state.selected?.nomor).toBe('KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002');
});
