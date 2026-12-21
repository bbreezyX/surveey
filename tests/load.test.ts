import { it, expect, vi } from 'vitest';
import { checkPointsVersion, loadSurveyDataset, loadSurveyPoints } from '../src/public/data/load';
it('turns a stalled request into a retryable error and cancels its other requests', async () => {
  vi.useFakeTimers(); const parent = new AbortController(); let failure: unknown; let aborted = 0;
  vi.stubGlobal('fetch', vi.fn((_url: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => { options.signal.addEventListener('abort', () => { aborted++; reject(options.signal.reason); }, { once: true }); })));
  const pending = loadSurveyDataset(parent.signal).catch(error => { failure = error; });
  try { await vi.advanceTimersByTimeAsync(20_001); expect(failure).toBeInstanceOf(Error); expect(String(failure)).toMatch(/terlalu lambat/); expect(aborted).toBe(2); }
  finally { parent.abort(); await pending; vi.unstubAllGlobals(); vi.useRealTimers(); }
});
it('keeps a slow download that is still delivering bytes past the stall limit', async () => {
  vi.useFakeTimers();
  const { REGION_ENCODING } = await import('../scripts/region-codec.mjs');
  const empty = { type: 'FeatureCollection', features: [] };
  const regions = JSON.stringify({ encoding: REGION_ENCODING, kabupaten: empty, dissolved: empty });
  // 45 s in total, but a chunk every 15 s: a 2G link, not a dead one.
  const text = JSON.stringify(empty), pieces = [text.slice(0, 10), text.slice(10, 20), text.slice(20)];
  const slow = () => new ReadableStream<Uint8Array>({ start(controller) { pieces.forEach((piece, i) => setTimeout(() => { controller.enqueue(new TextEncoder().encode(piece)); if (i === pieces.length - 1) controller.close(); }, 15_000 * (i + 1))); } });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url.endsWith('regions.json') ? regions : slow(), { headers: url.endsWith('regions.json') ? {} : { 'x-puts-stored-at': '1760000000000' } })));
  let result: unknown, failure: unknown;
  const pending = loadSurveyDataset(new AbortController().signal).then(value => { result = value; }, error => { failure = error; });
  try { await vi.advanceTimersByTimeAsync(46_000); await pending; expect(failure).toBeUndefined(); expect(result).toMatchObject({ points: [], storedAt: 1760000000000 }); }
  finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});
it('restores the encoded boundary payload to the exact source coordinates', async () => {
  const { REGION_ENCODING, encodeRegionCollection } = await import('../scripts/region-codec.mjs');
  const { readFileSync } = await import('node:fs');
  const kabupaten = JSON.parse(readFileSync('layers/BatasKabupaten_1.js', 'utf8').replace(/^\s*var\s+json_BatasKabupaten_1\s*=\s*/, '').replace(/;\s*$/, ''));
  const dissolved = JSON.parse(readFileSync('data/dissolved.geojson', 'utf8'));
  const regions = { encoding: REGION_ENCODING, kabupaten: encodeRegionCollection(kabupaten), dissolved: encodeRegionCollection(dissolved, kabupaten) };
  // Every province ring is reduced to its start vertex, so the client walk is what is under test.
  expect(JSON.stringify(regions.dissolved).length).toBeLessThan(2000);
  const points = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [103.5, -1.5] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-001' } }] };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('regions.json') ? JSON.parse(JSON.stringify(regions)) : points))));
  try {
    const dataset = await loadSurveyDataset(new AbortController().signal);
    // Source vertices carry Z = 0; the payload keeps exactly [lon, lat].
    const flat = (value: unknown): unknown => Array.isArray(value) && typeof value[0] === 'number' ? value.slice(0, 2) : (value as unknown[]).map(flat);
    expect(dataset.boundaries.map(feature => feature.geometry.coordinates)).toStrictEqual(kabupaten.features.map((feature: { geometry: { coordinates: unknown } }) => flat(feature.geometry.coordinates)));
    expect(dataset.dissolved.features.map(feature => (feature.geometry as { coordinates: unknown }).coordinates)).toStrictEqual(dissolved.features.map((feature: { geometry: { coordinates: unknown } }) => flat(feature.geometry.coordinates)));
    expect(dataset.boundaries.map(feature => feature.properties)).toStrictEqual(kabupaten.features.map((feature: { properties: unknown }) => feature.properties));
  } finally { vi.unstubAllGlobals(); }
});
it('refuses boundary vertices that the codec could not restore exactly', async () => {
  const { encodeRegionCollection } = await import('../scripts/region-codec.mjs');
  const collection = (coordinates: number[][]) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coordinates] } }] });
  expect(() => encodeRegionCollection(collection([[103.1234567, -1.5], [103.2, -1.5], [103.2, -1.6], [103.1234567, -1.5]]))).toThrow(/grid/);
  expect(() => encodeRegionCollection(collection([[103.1, -1.5, 12], [103.2, -1.5, 0], [103.2, -1.6, 0], [103.1, -1.5, 12]]))).toThrow(/grid/);
});
it('ships an outline ring in full when the kabupaten edges cannot reproduce it', async () => {
  const { encodeRegionCollection } = await import('../scripts/region-codec.mjs');
  const square = [[103, -1], [103.1, -1], [103.1, -1.1], [103, -1.1], [103, -1]];
  const collection = (ring: number[][]) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] });
  expect(encodeRegionCollection(collection(square), collection(square)).features[0].geometry.coordinates[0]).toEqual({ runs: [[0, 0, 0, 4]] });
  expect(encodeRegionCollection(collection([...square].reverse()), collection(square)).features[0].geometry.coordinates[0]).toHaveLength(10);
});
it('checks points version via HEAD and normalizes weak ETags or publication IDs', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'x-publication-id': 'pub-1', etag: '"abc"' } }))
    .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'x-publication-id': 'pub-2', etag: '"def"' } }))
    .mockResolvedValueOnce(new Response(null, { status: 200, headers: { etag: 'W/"abc"' } }))
    .mockResolvedValueOnce(new Response(null, { status: 200, headers: {} }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  try {
    const signal = new AbortController().signal;
    expect(await checkPointsVersion('pub:pub-1', signal)).toBe('unchanged');
    expect(fetchMock).toHaveBeenLastCalledWith('/data/points.geojson', expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
    expect(await checkPointsVersion('pub:pub-1', signal)).toBe('changed');
    expect(await checkPointsVersion('etag:"abc"', signal)).toBe('unchanged');
    expect(await checkPointsVersion('pub:pub-1', signal)).toBe('unsupported');
    expect(await checkPointsVersion('pub:pub-1', signal)).toBe('error');
  } finally { vi.unstubAllGlobals(); }
});
it('refreshes only points.geojson while reusing decoded region boundaries', async () => {
  const empty = { type: 'FeatureCollection', features: [] };
  const regions = { encoding: (await import('../scripts/region-codec.mjs')).REGION_ENCODING, kabupaten: empty, dissolved: empty };
  const firstPoints = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [103.5, -1.5] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-001' } }] };
  const movedPoints = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [103.6, -1.55] }, properties: { Nomor: 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-001' } }] };
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('regions.json')) return new Response(JSON.stringify(regions));
    const firstCall = fetchMock.mock.calls.filter(call => call[0] === '/data/points.geojson').length === 1;
    return new Response(JSON.stringify(firstCall ? firstPoints : movedPoints), {
      headers: { 'x-publication-id': firstCall ? 'pub-1' : 'pub-2', etag: firstCall ? '"e1"' : '"e2"' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const signal = new AbortController().signal;
    const initial = await loadSurveyDataset(signal);
    expect(initial.versionTag).toBe('pub:pub-1');
    const callsBeforeRefresh = fetchMock.mock.calls.length;
    const updated = await loadSurveyPoints(initial, signal);
    expect(fetchMock.mock.calls.slice(callsBeforeRefresh)).toEqual([['/data/points.geojson', expect.objectContaining({ cache: 'no-cache' })]]);
    expect(updated.boundaries).toBe(initial.boundaries);
    expect(updated.dissolved).toBe(initial.dissolved);
    expect(updated.points[0].lonNum).toBe(103.6);
    expect(updated.versionTag).toBe('pub:pub-2');
    expect(updated.signature).not.toBe(initial.signature);
  } finally { vi.unstubAllGlobals(); }
});

it('detects finding changes and closure without a new publication', async () => {
  const signal = new AbortController().signal;
  const head = (version?: string) => new Response(null, { headers: {
    'X-Publication-ID': 'same', ...(version ? { 'X-Findings-Version': version } : {}),
  } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(head('A')).mockResolvedValueOnce(head('B')).mockResolvedValueOnce(head()));
  try {
    for (const tag of ['pub:same', 'pub:same:A', 'pub:same:B']) expect(await checkPointsVersion(tag, signal)).toBe('changed');
  } finally { vi.unstubAllGlobals(); }
});
