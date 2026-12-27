import { expect, it, vi } from 'vitest';
import { pointStyle } from '../src/public/map/styles';
import { FINISHING, HELD, REPAIR, tallyStages } from '../src/shared/survey/progress';
import { createSurveyState } from '../src/public/state/survey.svelte';
import { parseSurveyCollection } from '../src/public/data/parse';
// 001 is flagged because 003 sits on the same pin; 002 stands apart.
const dataset = () => ({ points: parseSurveyCollection({ type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [103.5, -1.5] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-001', Duplikat: true } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [103.6, -1.5] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002' } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [103.5, -1.5] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-003' } },
] }), boundaries: [], dissolved: { type: 'FeatureCollection' as const, features: [] } });
// The same dataset with one unit's pin replaced, as a newer publication would bring it.
const moved = (code: string, lon: number, lat = -1.5, properties: Record<string, unknown> = {}) => {
  const next = dataset(), index = next.points.findIndex(point => point.nomor.endsWith(`-${code}`));
  next.points[index] = { ...next.points[index], ...properties, lonNum: lon, latNum: lat };
  return next;
};
it('keeps map point identities when a progress refresh does not change verification flags', () => {
  const state = createSurveyState(dataset()), initial = state.points;
  state.progress = new Map();
  expect(state.points).toBe(initial);
  state.progress = new Map([[initial[0].nomor, 1]]);
  const verified = state.points;
  expect(verified[0].duplikat).toBe(false);
  expect(verified[1]).toBe(initial[1]);
  state.progress = new Map([[initial[0].nomor, 4]]);
  expect(state.points).toBe(verified);
  state.progress = new Map();
  expect(state.points[0].duplikat).toBe(true);
});

it('uses fresh coordinates and labels when the published dataset changes', () => {
  const initial = dataset(), state = createSurveyState(initial);
  state.progress = new Map([[initial.points[0].nomor, 1]]);
  const previous = state.points;
  // About 3 m: still on 003's pin within GPS accuracy, so only the report verifies it.
  const next = moved('001', 103.50003, -1.5, { alamat: 'Lokasi diperbarui' });
  state.replaceDataset(next);
  expect(state.points).not.toBe(previous);
  expect(state.points[0]).toMatchObject({ lonNum: 103.50003, alamat: 'Lokasi diperbarui', duplikat: false });
  state.progress = null;
  expect(state.points[0]).toBe(next.points[0]);
});

it('drops the verification mark once the unit that shared its pin is published elsewhere', () => {
  const state = createSurveyState(dataset());
  expect(state.points[0].duplikat).toBe(true);
  // 003 was reported and its pin corrected about 55 m away: 001 is the only unit left on the old pin.
  state.progress = new Map([['KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-003', 1]]);
  state.replaceDataset(moved('003', 103.5005));
  expect(state.points[0].duplikat).toBe(false);
  expect(state.points[0].searchText).not.toContain('perlu konfirmasi');
  state.openRegion(null, 'duplikat');
  expect(state.visiblePoints).toHaveLength(0);
});

it('keeps the verification mark while another unit still shares the pin', () => {
  const state = createSurveyState(dataset());
  // Reported on the very same pin: the crew found 003 there, so 001 must stand somewhere else.
  state.progress = new Map([['KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-003', 4]]);
  expect(state.points[0].duplikat).toBe(true);
  // Moved about 4 m, within a phone's GPS accuracy: still the same spot on the ground.
  state.replaceDataset(moved('003', 103.500036));
  expect(state.points[0].duplikat).toBe(true);
});

it('keeps a stack of three flagged until only one unit is left on the pin', () => {
  const three = (next: ReturnType<typeof dataset>) => {
    next.points[1] = { ...next.points[1], lonNum: 103.5, duplikat: true };
    return next;
  };
  const state = createSurveyState(three(dataset()));
  state.replaceDataset(three(moved('003', 103.5005)));
  expect(state.points.map(point => point.duplikat)).toEqual([true, true, false]);
});

it('does not count a reserve unit as sharing the pin', () => {
  const state = createSurveyState(moved('003', 103.5, -1.5, { cadangan: true }));
  expect(state.points[0].duplikat).toBe(false);
});

it('starts on Sebaran and drops a status filter the progress view cannot show', () => {
  const state = createSurveyState(dataset(), { lastReport: null });
  expect(state.listMode).toBe('sebaran');
  state.openRegion('Kota Jambi', 'duplikat');
  state.listMode = 'progres';
  expect(state.statusFilter).toBeNull();
});

it('filters map visiblePoints by stage in Progres and clears stageFilter when returning to Sebaran', () => {
  const state = createSurveyState(dataset());
  const [p1, p2, p3] = state.points;
  state.progress = new Map([[p1.nomor, 1], [p2.nomor, 4]]);
  state.pending = new Map([[p3.nomor, [1]]]);
  state.listMode = 'progres';
  state.setStageFilter(1);
  expect(state.visiblePoints.map(point => point.nomor)).toEqual([p1.nomor]);
  state.setStageFilter(0);
  expect(state.visiblePoints.map(point => point.nomor)).toEqual([p3.nomor]);
  state.setStageFilter(4);
  expect(state.visiblePoints.map(point => point.nomor)).toEqual([p2.nomor]);
  // Searching overrides stageFilter so any unit remains searchable.
  state.query = p1.nomor;
  expect(state.visiblePoints.map(point => point.nomor)).toEqual([p1.nomor]);
  state.query = '';
  // Returning from a region and re-enabling a stage filter must recompute visibleIds for the map.
  state.listMode = 'progres';
  state.setStageFilter(1);
  state.openRegion(p1.kabupaten);
  state.setStageFilter(0);
  state.setStageFilter(null);
  state.openRegion(null);
  expect(state.visibleIds.size).toBe(3);
  state.setStageFilter(1);
  expect([...state.visibleIds]).toEqual([p1.nomor]);
  // Leaving Progres clears stageFilter so Sebaran shows all pins again.
  state.listMode = 'sebaran';
  expect(state.stageFilter).toBeNull();
  expect(state.visiblePoints).toHaveLength(3);
});

it('opens on the basemap this phone chose, Esri by default', () => {
  expect(createSurveyState(dataset()).layers).toMatchObject({ google: false, esri: true });
  expect(createSurveyState(dataset(), { basemap: 'google' }).layers).toMatchObject({ google: true, esri: false });
});

it('keeps the report a crew just sent as this phone\'s last report', () => {
  const state = createSurveyState(dataset());
  state.markReported('KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002', 3);
  expect(state.lastReport).toMatchObject({ nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002', stage: 3 });
});

it('marks the progress feed as failed only until stages are shown', () => {
  const state = createSurveyState(dataset());
  state.progressFailed = true;
  expect(state.progressFailed).toBe(true);
  state.progress = new Map([['KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-002', 2]]);
  expect(state.progressFailed).toBe(false);
  // A later miss keeps the stages already shown instead of the message.
  state.progressFailed = true;
  expect(state.progressFailed).toBe(false);
});

it('opens the waiting group first only for the kabupaten the waiting-reports line opened', () => {
  const state = createSurveyState(dataset());
  state.listMode = 'progres';
  state.openRegion('Kota Jambi');
  state.showWaitingFirst();
  expect(state.waitingFirst).toBe(true);
  state.openRegion(null);
  expect(state.waitingFirst).toBe(false);
});

it('reopens the list at half-height on close and reveals the closed point regardless of how detail opened', () => {
  const data = dataset();
  data.points[0] = { ...data.points[0], kabupaten: 'Kota Jambi' };
  data.points[1] = { ...data.points[1], kabupaten: 'Kab. Batanghari' };
  const state = createSurveyState(data), nomor = state.points[0].nomor;
  state.sheetSnap = 'full';
  state.select(nomor);
  expect(state.sheetSnap).toBe('closed');
  state.closeDetail();
  expect(state.sheetSnap).toBe('half');
  expect(state.activeRegion).toBe('Kota Jambi');
  expect(state.recentNomor).toBe(nomor);

  // Opening directly from the map while in another region or on province view returns to half-height at that point's kabupaten.
  state.openRegion('Kab. Batanghari');
  state.sheetSnap = 'closed';
  state.select(nomor);
  state.closeDetail();
  expect(state.sheetSnap).toBe('half');
  expect(state.activeRegion).toBe('Kota Jambi');
  expect(state.recentNomor).toBe(nomor);

  state.openRegion(null);
  state.sheetSnap = 'closed';
  state.select(nomor);
  state.closeDetail();
  expect(state.sheetSnap).toBe('half');
  expect(state.activeRegion).toBe('Kota Jambi');
  expect(state.recentNomor).toBe(nomor);

  state.openLinked(nomor);
  state.closeDetail();
  expect(state.sheetSnap).toBe('half');
  expect(state.activeRegion).toBe('Kota Jambi');
  expect(state.recentNomor).toBe(nomor);
});

it('dismisses detail directly into the requested sheet height while marking recent', () => {
  vi.useFakeTimers();
  try {
    const state = createSurveyState(dataset()), nomor = state.points[1].nomor;
    state.select(nomor);
    state.dismissDetailToSheet('half');
    expect(state.selectedNomor).toBeNull();
    expect(state.sheetSnap).toBe('half');
    expect(state.recentNomor).toBe(nomor);

    // Recent highlight clears automatically after its cue fades.
    vi.advanceTimersByTime(2250);
    expect(state.recentNomor).toBeNull();

    // Selecting another unit also clears an active recent mark immediately.
    state.select(nomor);
    state.closeDetail();
    expect(state.recentNomor).toBe(nomor);
    state.select(state.points[0].nomor);
    expect(state.recentNomor).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps desktop closeDetail quiet without marking recent or opening the mobile sheet', () => {
  const original = globalThis.window;
  Object.defineProperty(globalThis, 'window', { value: { innerWidth: 1280 }, configurable: true });
  try {
    const state = createSurveyState(dataset()), nomor = state.points[0].nomor;
    state.select(nomor);
    state.closeDetail();
    expect(state.sheetSnap).toBe('closed');
    expect(state.recentNomor).toBeNull();
  } finally {
    if (original === undefined) delete (globalThis as { window?: Window }).window;
    else Object.defineProperty(globalThis, 'window', { value: original, configurable: true });
  }
});

it('recounts held stages and restores progress automatically when the finding closes', () => {
  const original = dataset();
  const state = createSurveyState(original);
  const nominal = original.points.map(p => p.nomor);
  state.progress = new Map(nominal.map(n => [n, 4]));
  state.today = nominal.map(nomor => ({ nomor, stage: 4, at: 123 }));
  const next = dataset();
  next.points[0].findings = [2, 3];
  next.points[1].findings = [1, 2, 3, 4];
  state.replaceDataset(next);
  expect(nominal.map(n => state.progress?.get(n) ?? 0)).toEqual([1, 0, 4]);
  expect(state.physical?.get(nominal[1])).toBe(4);
  expect(state.today?.length).toBe(1);
  state.replaceDataset(original);
  expect(nominal.map(n => state.progress?.get(n))).toEqual([4, 4, 4]);
  expect(state.today?.length).toBe(3);
});

it('caps repair progress at Tiang without changing physical reports', () => {
  const state = createSurveyState(moved('002', 103.6, -1.5, {repair:'Lampu mati'}));
  const nomor = state.points[1].nomor;
  state.progress = new Map([[nomor, 4]]);
  state.today = [{nomor, stage:4, at:1}, {nomor, stage:3, at:1}];
  expect(state.physical?.get(nomor)).toBe(4);
  expect(state.progress?.get(nomor)).toBe(3);
  expect(state.today?.map(entry => entry.stage)).toEqual([3]);
});

it('filters reported repairs independently of open findings, holds and construction totals', () => {
  const data = dataset();
  const [held, repair, reserve] = data.points;
  held.findings = [3];
  repair.repair = 'Tiang';
  reserve.cadangan = true;
  const state = createSurveyState(data);
  state.listMode = 'progres';
  state.progress = new Map(data.points.map(point => [point.nomor, 4]));
  const tally = tallyStages(state.points, state.progress!, null);
  state.finishing = new Set([...data.points.map(point => point.nomor), 'unknown']);
  const reported = state.points;
  expect(tallyStages(reported, state.progress!, null)).toEqual(tally);
  expect(state.progress?.get(held.nomor)).toBe(2);
  expect(state.progress?.get(repair.nomor)).toBe(3);
  state.setStageFilter(FINISHING);
  expect([...state.visibleIds]).toEqual([held.nomor, repair.nomor]);
  state.finishing = new Set(state.finishing);
  expect(state.points).toBe(reported);
  state.setStageFilter(HELD);
  expect([...state.visibleIds]).toEqual([held.nomor]);
  state.setStageFilter(REPAIR);
  expect([...state.visibleIds]).toEqual([repair.nomor]);
  state.setStageFilter(FINISHING);
  state.finishing = new Set([repair.nomor]);
  expect([...state.visibleIds]).toEqual([repair.nomor]);
  state.finishing = new Set();
  expect(state.count).toBe(0);
  state.listMode = 'sebaran';
  expect(state.stageFilter).toBeNull();
  expect(state.count).toBe(2);
  expect(data.points.some(point => point.finishingReported)).toBe(false);
});

it('keeps the construction marker when adding the blue repair badge to cached pin styles', () => {
  const point = dataset().points[1];
  const reported = { ...point, finishingReported: true };
  for (const resolution of [10, 200]) {
    const original = pointStyle(point, resolution, false, false, 4);
    const marked = pointStyle(reported, resolution, false, false, 4);
    expect(original).toHaveLength(2);
    expect(marked).toHaveLength(3);
    expect(marked[1].getImage()!.getDisplacement()[0]).toBeGreaterThan(0);
    expect(marked[2].getImage()!.getDisplacement()[0]).toBeLessThan(0);
    expect(pointStyle(point, resolution, false, false, 4)).toBe(original);
    expect(pointStyle({ ...reported, findings: [3] }, resolution)).toHaveLength(2);
    expect(pointStyle({ ...reported, cadangan: true }, resolution)).toHaveLength(1);
  }
});

it('marks a point the crew repaired, tells stages still to verify from verified ones, and keeps the mark after that', () => {
  const data = dataset();
  const [held, waiting, open] = data.points;
  held.findings = [1, 2, 3, 4]; waiting.findings = [1, 2]; open.findings = undefined;
  const state = createSurveyState(data);
  state.progress = new Map(data.points.map(point => [point.nomor, 4]));
  state.finishing = new Set();
  const at = (nomor: string) => state.points.find(point => point.nomor === nomor)!;
  expect(at(held.nomor).repairedStages).toBeUndefined();
  state.repairs = new Map([[held.nomor, [1]], [open.nomor, [1]]]);
  state.pending = new Map([[waiting.nomor, [2]]]);
  expect([at(held.nomor).repairedStages, at(held.nomor).finishingReported]).toEqual([[1], true]);
  expect([at(waiting.nomor).repairedStages, at(waiting.nomor).finishingReported]).toEqual([[2], true]);
  // Verified in Admin Survey: 010, 013 and 019 lost their wrench at this moment while 014 beside them kept it.
  expect([at(open.nomor).repairedStages, at(open.nomor).verifiedRepairs, at(open.nomor).finishingReported]).toEqual([undefined, [1], true]);
  const same = at(held.nomor);
  state.repairs = new Map(state.repairs!);
  expect(at(held.nomor)).toBe(same);
  state.repairs = new Map([[held.nomor, [1, 2]]]);
  expect(at(held.nomor).repairedStages).toEqual([1, 2]);
  expect(state.progress?.get(held.nomor) ?? 0).toBe(0);
});
