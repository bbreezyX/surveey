import { test, expect, type Page } from '@playwright/test';
import { loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
// Reuse the PNG reader shipped with this pinned Playwright version.
const { PNG } = createRequire(resolve('package.json'))('playwright-core/lib/utilsBundle') as { PNG: { sync: { read(input: Buffer): { data: Buffer } } } };
// The bundle carries a Google key only when the build saw one in .env.local or the environment.
const googleKey = !!(process.env.VITE_GOOGLE_MAPS_KEY || loadEnv('production', process.cwd(), 'VITE_').VITE_GOOGLE_MAPS_KEY);
// Geometry/focus/photo checks use a fixed progress feed. Live stages change the
// accessible point names and made these tests time out when a crew built a unit.
// Tests of progress itself register their own, later route with explicit stages.
test.beforeEach(async ({ page }) => {
  await page.route('https://energytech.id/api/public/survey-progress', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: {}, pending: {} },
  }));
});
// Google is stubbed so browser runs never spend the tile quota or depend on the key's referrers.
// chosen: the reader picked Google on an earlier visit; without it the map opens on Esri.
async function stubGoogle(page: Page, session: number, chosen = true) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
  const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  // Loopback starts on Esri to save quota; every Google request below is stubbed, so opt back in.
  await page.addInitScript(() => { localStorage.setItem('pjuts.google-tiles.local', '1'); });
  if (chosen) await page.addInitScript(() => { sessionStorage.setItem('puts.basemap', 'google'); });
  await page.route('https://tile.googleapis.com/**', route => {
    const url = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.includes('/createSession')) return session === 200 ? route.fulfill({ headers: cors, json: { session: 'e2e', expiry: String(Math.floor(Date.now() / 1000) + 14 * 86400) } }) : route.fulfill({ status: session, headers: cors, json: { error: { code: session } } });
    if (url.includes('/viewport')) return route.fulfill({ headers: cors, json: { copyright: 'Imagery ©2026 E2E' } });
    return route.fulfill({ headers: cors, contentType: 'image/png', body: tile });
  });
}

test('retains the original layer switches, symbols, grouping and basemap capsules', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  const panel = page.locator('#top-right-container .layer-switcher .panel');
  await expect(panel.locator('.ctl-switch')).toHaveCount(6);
  await expect(panel.locator('li.group > .layer-group-title')).toHaveText(['Data Lapangan', 'Peta Dasar']);
  expect((await panel.locator('li.layer > label').allTextContents()).map(text => text.trim().replace(/\s+/g, ' '))).toEqual(['Titik PUTS', 'Lokasi Belum Ditetapkan', 'Titik Cadangan 50 titik', 'Batas Kabupaten/Kota', 'Area Cakupan', 'Fokus Provinsi', 'Google Satelit', 'Esri Satelit']);
  await expect(panel.locator('img')).toHaveCount(3);
  expect(await panel.evaluate(element => getComputedStyle(element).borderRadius)).toBe('22px');
  expect(await panel.locator('.ctl-switch__track').first().evaluate(element => element.getBoundingClientRect().width)).toBe(36);
  // The yellow pin explains itself, so the key never names it; its verification ring goes with the layer.
  await expect(page.locator('.map-legend__item').filter({ hasText: 'Titik PUTS' })).toHaveCount(0);
  await expect(page.locator('.map-legend__item').filter({ hasText: 'Perlu konfirmasi' })).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Titik PUTS', exact: true }).uncheck();
  await expect(page.locator('.map-legend__item').filter({ hasText: 'Perlu konfirmasi' })).toHaveCount(0);
  await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('checkbox', { name: 'Titik PUTS', exact: true }).check();
  await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Tutup pilihan layer' }).click();
  await page.getByRole('button', { name: /Kota Jambi, 72 titik/ }).click();
  await expect(page.locator('.atlas-pills')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveAttribute('placeholder', 'Cari dalam Kota Jambi…');
  await page.getByRole('searchbox').fill('TANJUNG RADEN-007'); await expect(page.locator('.atlas-pt')).toHaveCount(1);
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue(''); await expect(page.locator('.atlas-cell')).toHaveCount(10);
});

test('shows a stage reported on energytech.id/lapangan when the reader returns, without a hard refresh', async ({ page }) => {
  let stage = 1, nomor = '';
  // Playwright routing turns the HTTP cache off and Chrome adds the cache header below what routing sees,
  // so the fetch's own cache mode is what proves energytech.id's 60 s browser copy is skipped.
  await page.addInitScript(() => {
    const seen: (string | undefined)[] = (window as Window & { progressCache?: typeof seen }).progressCache = [], original = window.fetch;
    window.fetch = (input, init) => { if (String(input).includes('/api/public/survey-progress')) seen.push(init?.cache); return original(input, init); };
  });
  await page.route('https://energytech.id/api/public/survey-progress', route => {
    return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' }, json: { stages: { [nomor]: stage } } });
  });
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('searchbox').fill('TANJUNG RADEN-007');
  const point = page.locator('.atlas-pt'); await expect(point).toHaveCount(1);
  nomor = (await point.getAttribute('data-item-id'))!;
  // The first answer came before the Nomor was known; ask again the way a returning reader does.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  // The card shows the stage as the pin's badge; its label carries the words.
  await expect(point).toHaveAttribute('aria-label', /Galian Selesai/);
  await expect(point.locator('.atlas-unit__badge')).toHaveCount(1);
  stage = 4;
  // Returns within 2 s of the last check are ignored (App's CHECK_COOLDOWN_MS), and no crew reports that fast:
  // keep returning until one falls after the cooldown.
  await expect(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(point).toHaveAttribute('aria-label', /Terpasang/, { timeout: 500 });
  }).toPass({ timeout: 8_000 });
  const modes = await page.evaluate(() => (window as Window & { progressCache?: string[] }).progressCache);
  expect(modes?.length).toBeGreaterThanOrEqual(3);
  for (const mode of modes!) expect(mode).toBe('no-cache');
});

test('counts build stages in the progress view and lists a kabupaten by the report due next', async ({ page }) => {
  let feed: { stages: Record<string, number>; pending: Record<string, number[]> } = { stages: {}, pending: {} };
  await page.route('https://energytech.id/api/public/survey-progress', route => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: feed }));
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('searchbox').fill('TANJUNG RADEN-007');
  const nomor = (await page.locator('.atlas-pt').getAttribute('data-item-id'))!;
  await page.getByRole('searchbox').fill('');
  feed = { stages: { [nomor]: 2 }, pending: {} };
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('button', { name: /^Progres/ }).click();
  // Two stages of one unit out of 500 x 4, and no unit finished yet.
  await expect(page.locator('.progress-total__pct')).toHaveText('0,10%');
  await expect(page.locator('.progress-finished strong')).toHaveText('0/500 · 0,00%');
  // Cor is accepted for one unit. The cell names that by the report due next or by the stage reached, as the legend does.
  await page.getByRole('button', { name: /^Kota Jambi, 0 dari 72 terpasang, (71 perlu galian, 1 perlu tiang|1 cor selesai, 71 belum dimulai),/ }).click();
  await expect(page.locator('.work-group__title')).toHaveText(['Lapor Galian', 'Lapor Tiang', 'Terpasang']);
  const tiang = page.locator('details.work-group', { hasText: 'Lapor Tiang' });
  await tiang.locator('summary').click();
  await expect(tiang.getByRole('link', { name: /Tindak Lanjut titik/ })).toHaveCount(0);
  await expect(tiang.getByRole('link', { name: /^Lapor progres titik/ })).toHaveAttribute('href', `https://energytech.id/lapangan?nomor=${encodeURIComponent(nomor)}`);
  // Every visit opens on Sebaran, whatever view was used last.
  await page.reload();
  await expect(page.getByRole('button', { name: /^Sebaran/ })).toHaveAttribute('aria-pressed', 'true');
});

test('keeps the chosen marker visible while its ordinary point layer is hidden', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/');
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await page.getByRole('checkbox', { name: 'Titik PUTS', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Tutup pilihan layer' }).click();
  await page.getByRole('searchbox').fill('TANJUNG RADEN-007'); await page.locator('.atlas-pt').click();
  await expect(page.locator('#popup')).toBeVisible();
  await expect.poll(async () => {
    const coordinates = await page.locator('#popup').evaluate(element => element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/)?.slice(1).map(Number));
    if (!coordinates) return 0;
    const screenshot = await page.screenshot({ clip: { x: Math.round(coordinates[0] - 16), y: Math.round(coordinates[1] - 46), width: 32, height: 44 } });
    const { data } = PNG.sync.read(screenshot); let pixels = 0;
    for (let index = 0; index < data.length; index += 4) if (data[index] > 230 && data[index + 1] > 190 && data[index + 2] < 70 && data[index + 3] > 190) pixels++;
    return pixels;
  }).toBeGreaterThan(10);
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
});

test('selects one reserve without turning on the whole reserve layer', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const data = JSON.parse(readFileSync('data/points.geojson', 'utf8'));
  const reserve = data.features.find((feature: { properties: { Status: string } }) => feature.properties.Status === 'Cadangan');
  expect(reserve).toBeTruthy(); await page.goto('/');
  await page.getByRole('searchbox').fill(reserve.properties.Nomor); await page.locator('.atlas-pt').click();
  await expect(page.locator('#popup')).toBeVisible(); await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await expect(page.getByRole('checkbox', { name: 'Titik Cadangan 50 titik', exact: true })).not.toBeChecked();
});

test('serves the emitted manifest launch URL and every app icon', async ({ page, request }) => {
  await page.goto('/'); const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const url = new URL(href!, page.url()); const response = await request.get(url.href); expect(response.ok()).toBe(true);
  const manifest = await response.json();
  for (const target of [manifest.start_url, ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
    expect((await request.get(new URL(target, url).href)).ok()).toBe(true);
  }
});

test('keeps mobile region search in the collapsed sheet peek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await page.getByRole('button', { name: 'Lihat daftar titik', exact: true }).click();
  await page.getByRole('button', { name: /Kota Jambi, 72 titik/ }).click();
  await page.getByRole('button', { name: 'Tutup daftar titik', exact: true }).click();
  await expect.poll(() => page.getByRole('searchbox').evaluate(element => element.getBoundingClientRect().bottom)).toBeLessThan(844);
});

test('keeps the point total in the collapsed mobile sheet peek', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await expect(page.getByRole('button', { name: 'Lihat daftar titik', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Sebaran/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Progres/ })).toBeVisible();
  await expect.poll(() => page.locator('.atlas-total').evaluate(element => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844);
  await page.getByRole('button', { name: /^Progres/ }).click();
  await expect(page.locator('#sheet-handle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);
});

test('restores keyboard focus across region and sidebar navigation', async ({ page }) => {
  await page.goto('/'); const region = page.getByRole('button', { name: /Kota Jambi, 72 titik/ });
  await region.focus(); await page.keyboard.press('Enter');
  const back = page.getByRole('button', { name: 'Kembali ke semua wilayah' }); await expect(back).toBeFocused();
  await back.press('Enter'); await expect(region).toBeFocused();
  await page.getByRole('button', { name: 'Sembunyikan daftar' }).click();
  await expect(page.locator('#panel-toggle')).toBeFocused(); await page.keyboard.press('Tab');
  expect(await page.locator('#sidebar').evaluate(element => element.contains(document.activeElement))).toBe(false);
  await page.locator('#panel-toggle').click(); await expect(page.getByRole('searchbox')).toBeFocused();
});

// 2027 is announced before any of its units are published: the rail offers it, and choosing it says so in the
// panel instead of showing an empty list, until the reader goes back.
test('switches the desktop panel between programme years from the year rail', async ({ page }) => {
  await page.goto('/');
  const sidebar = page.locator('#sidebar'), rail = page.getByRole('group', { name: 'Pilih tahun sebaran' });
  const current = rail.getByRole('button', { name: /^2026/ }), next = rail.getByRole('button', { name: /^2027/ });
  await expect(current).toHaveAttribute('aria-pressed', 'true'); await expect(current).toContainText('500 Titik');
  // An empty year shows only its number; the "no units yet" is for screen readers.
  await expect(next).toHaveAccessibleName(/^2027.*belum ada titik/);
  await expect(page.locator('.atlas-total__num')).toHaveText('500');
  // From the keyboard, as Safari never focuses a clicked button: the tab must keep focus after the panel swaps.
  await next.focus(); await page.keyboard.press('Enter');
  await expect(next).toHaveAttribute('aria-pressed', 'true'); await expect(next).toBeFocused();
  await expect(sidebar.getByRole('heading', { name: 'Sebaran PUTS 2027' })).toBeVisible();
  // The live region says the same sentence, so look inside the empty state itself.
  await expect(sidebar.locator('.year-empty').getByText('Data PUTS 2027 belum tersedia')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0); await expect(page.locator('.map-legend')).toBeHidden();
  await expect(page).toHaveTitle(/PUTS 2027/);
  await page.getByRole('button', { name: 'Lihat sebaran 2026' }).click();
  await expect(current).toBeFocused(); await expect(current).toHaveAttribute('aria-pressed', 'true');
  await expect(sidebar.getByRole('heading', { name: 'Sebaran PUTS 2026' })).toBeVisible();
  await expect(page.locator('.atlas-total__num')).toHaveText('500');
  // Phones keep the masthead and sheet; the rail is a desktop column.
  await page.setViewportSize({ width: 390, height: 844 }); await expect(rail).toBeHidden();
});

test('loads map when optional documentation dates are malformed', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const data = JSON.parse(readFileSync('data/points.geojson', 'utf8'));
  data.features[0].properties['Tanggal Dokumentasi'] = '32/13/2026';
  data.features[1].properties['Tanggal Dokumentasi'] = '31/02/9999';
  await page.route('**/data/points.geojson', route => route.fulfill({ json: data }));
  await page.goto('/'); await expect(page.locator('.ol-viewport')).toHaveCount(1);
  await expect(page.getByText('500', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.sidebar-footer')).not.toContainText('9999'); expect(errors).toEqual([]);
});
test('keeps the selected mobile pole below its fixed photo card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN-007');
  await page.getByRole('button', { name: 'Titik 007. RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true }).click();
  await expect.poll(() => page.locator('#popup').evaluate(element => {
    const match = element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/);
    return Number(match?.[2]) - element.getBoundingClientRect().bottom;
  })).toBeGreaterThan(30);
  await expect.poll(() => page.locator('#popup').evaluate(element => Number(element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/)?.[2]))).toBeLessThan(784);
});
test('fits a plain detail on a short phone and keeps the pole clear once progress arrives late', async ({ page }) => {
  // 360x645 is a common Android viewport with Chrome's bars showing. The progress answer is held back until the
  // card is open, so the card grows after the map has already panned the pole under it.
  let release = () => {}; const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('https://energytech.id/api/public/survey-progress', async route => {
    await held; return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { stages: { 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007': 1 } } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 360, height: 645 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN-007');
  await page.getByRole('button', { name: 'Titik 007. RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true }).click();
  await expect(page.locator('#popup')).toBeVisible(); release();
  await expect(page.locator('#popup .feature-popup__progress')).toBeVisible();
  expect(await page.locator('#popup').evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  await expect.poll(() => page.locator('#popup').evaluate(element => {
    const match = element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/);
    return Number(match?.[2]) - element.getBoundingClientRect().bottom;
  })).toBeGreaterThan(30);
});
test('closing a phone detail opens the list at half-height on the closed point and centres its pin in the open map', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 360, height: 645 });
  const nomor = 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007';
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup')).toBeVisible();
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await expect(page.locator('#popup')).toBeHidden();
  await expect(page.locator('#sheet-handle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('body')).toHaveClass(/is-panel-half/);
  const recentItem = page.locator(`.atlas-pt[data-item-id="${nomor}"]`);
  await expect(recentItem).toHaveClass(/is-recent/);
  const sheetTop = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().top);
  const itemBox = (await recentItem.boundingBox())!;
  expect(itemBox.y).toBeGreaterThanOrEqual(sheetTop);
  expect(itemBox.y + itemBox.height).toBeLessThanOrEqual(645);
  // The yellow pin body fills the middle of the map between the masthead (72px) and the half-sheet plus its 24px margin.
  const half = await page.evaluate(() => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sheet-half'), 10) || 310);
  const middle = (72 + 645 - half - 24) / 2;
  await expect.poll(async () => {
    const { data } = PNG.sync.read(await page.screenshot({ clip: { x: 180 - 12, y: Math.round(middle - 14), width: 24, height: 28 } })); let pixels = 0;
    for (let index = 0; index < data.length; index += 4) if (data[index] > 230 && data[index + 1] > 190 && data[index + 2] < 70 && data[index + 3] > 190) pixels++;
    return pixels;
  }).toBeGreaterThan(10);
});

test('a list tab tapped on the half-sheet after a closed detail opens the full sheet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 360, height: 645 });
  await page.goto('/?nomor=' + encodeURIComponent('KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007'));
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await expect(page.locator('body')).toHaveClass(/is-panel-half/);
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  await expect(page.locator('.list-mode').getByRole('button', { name: /^Progres/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveClass(/is-panel-open/);
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);
  // Back to Sebaran keeps the full sheet rather than dropping to half again.
  await page.locator('.list-mode').getByRole('button', { name: 'Sebaran' }).click();
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);
});

test('keeps a slim bottom bar during detail and restores the list at half-height on close', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 645 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Lihat daftar titik', exact: true }).click();
  await page.getByRole('button', { name: /Kota Jambi, 72 titik/ }).click();

  const scroller = page.locator('.sidebar-scroll');
  const target = page.locator('.atlas-pt').nth(25);
  await target.scrollIntoViewIfNeeded();
  const targetNomor = (await target.getAttribute('data-item-id'))!;
  await target.click();

  await expect(page.locator('#popup')).toBeVisible();
  const popupBox = (await page.locator('#popup').boundingBox())!;
  const handleBox = (await page.locator('#sheet-handle').boundingBox())!;
  // Bottom bar remains visible without covering the popup or exceeding a slim strip height.
  expect(handleBox.y).toBeGreaterThan(popupBox.y + popupBox.height + 40);
  expect(handleBox.y + handleBox.height).toBeLessThanOrEqual(645);
  expect(handleBox.height).toBeLessThanOrEqual(64);

  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await expect(page.locator('#popup')).toBeHidden();
  await expect(page.locator('#sheet-handle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('body')).toHaveClass(/is-panel-half/);
  await expect(page.getByRole('button', { name: 'Lihat daftar lengkap', exact: true })).toBeVisible();

  // Half-sheet leaves the upper map open while keeping the just-closed point visible in the list.
  const sheetTop = await page.locator('#sidebar').evaluate(el => el.getBoundingClientRect().top);
  expect(sheetTop).toBeGreaterThan(280);
  expect(sheetTop).toBeLessThan(400);
  const recentItem = page.locator(`.atlas-pt[data-item-id="${targetNomor}"]`);
  await expect(recentItem).toHaveClass(/is-recent/);
  const itemBox = (await recentItem.boundingBox())!;
  expect(itemBox.y).toBeGreaterThanOrEqual(sheetTop);
  expect(itemBox.y + itemBox.height).toBeLessThanOrEqual(645);
  expect(await scroller.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);

  // Tapping the slim bar while viewing a second point opens the full list; closing the sheet and tapping
  // "Lihat Daftar Titik" again inside the selected kabupaten also opens full rather than half-height.
  await recentItem.click();
  await expect(page.locator('#popup')).toBeVisible();
  await page.locator('#sheet-handle').click();
  await expect(page.locator('#popup')).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/is-panel-open/);
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);

  await page.locator('#sheet-handle').click();
  await expect(page.locator('body')).not.toHaveClass(/is-panel-open/);
  await page.locator('#sheet-handle').click();
  await expect(page.locator('body')).toHaveClass(/is-panel-open/);
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);
});
test('preserves counts, point search, photo evidence and route coordinates', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('500', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Kota Jambi, 72 titik/ })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN-007');
  await page.getByRole('button', { name: 'Titik 007. RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true }).click();
  await expect(page.locator('#popup').getByRole('heading', { name: 'RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Buka foto lokasi/ })).toHaveAttribute('href', '/images/Tanjung-Raden-007-2026-10-06.jpeg');
  await expect(page.getByRole('link', { name: /Google Maps/ })).toHaveAttribute('href', /maps\/search\/\?api=1&query=-1.584248%2C103.586442/);
  await expect(page.locator('#popup img').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('keeps the selected pin visible after crossing the responsive threshold and returns focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN-007');
  const point = page.getByRole('button', { name: 'Titik 007. RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true });
  await point.click(); await expect(page.locator('#popup')).toBeVisible();
  for (const width of [375, 1280, 960, 959, 390, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expect.poll(async () => page.locator('#popup').evaluate(element => Number((element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/) ?? [])[1]))).toBeGreaterThan(24);
    await expect.poll(async () => page.locator('#popup').evaluate(element => Number((element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/) ?? [])[1]))).toBeLessThan(width - 24);
    await expect(page.locator('.ol-viewport')).toHaveCount(1);
  }
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await expect(point).toBeFocused();
});

test('opens photo-less unplaced records without offering routes to estimated coordinates', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Kab. Batanghari, 70 titik/ }).click();
  await page.getByRole('button', { name: /Belum Ditetapkan/ }).first().click();
  await expect(page.locator('.atlas-pt')).toHaveCount(1); await page.locator('.atlas-pt').click();
  await expect(page.locator('#popup')).toContainText('Koordinat Perkiraan');
  await expect(page.locator('#popup img')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Google Maps/ })).toHaveCount(0);
});

test('cycles through overlapping mapped units without deleting or hiding them', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const original = JSON.parse(readFileSync('data/points.geojson', 'utf8'));
  const sample = original.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007');
  const features = ['001', '002', '003'].map(code => ({ ...sample, properties: { ...sample.properties, Nomor: `KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-${code}`, Keterangan: `Lokasi uji ${code}`, Duplikat: true } }));
  await page.route('**/data/points.geojson', route => route.fulfill({ json: { type: 'FeatureCollection', features } }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN');
  await expect(page.locator('.atlas-pt')).toHaveCount(3);
  await page.locator('.atlas-pt').first().click(); await expect(page.locator('#popup')).toBeVisible();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const first = await page.locator('.atlas-pt[aria-pressed="true"]').getAttribute('data-item-id');
  const coordinate = await page.locator('#popup').evaluate(element => { const match = element.parentElement!.style.transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)$/); return { x: Number(match?.[1]), y: Number(match?.[2]) - 16 }; });
  expect(coordinate.y).toBeLessThan(700);
  await page.mouse.click(coordinate.x, coordinate.y);
  await expect.poll(() => page.locator('.atlas-pt[aria-pressed="true"]').getAttribute('data-item-id')).not.toBe(first);
  await expect(page.locator('.atlas-pt')).toHaveCount(3);
});

test('drops the verification mark when the unit sharing its pin has been moved elsewhere', async ({ page }) => {
  const original = JSON.parse(readFileSync('data/points.geojson', 'utf8'));
  const sample = original.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007');
  const [lon, lat] = sample.geometry.coordinates as [number, number];
  const unit = (code: string, coordinates: [number, number], duplikat: boolean) => ({ ...sample, geometry: { type: 'Point', coordinates }, properties: { ...sample.properties, Nomor: `KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-${code}`, Longitude: coordinates[0], Latitude: coordinates[1], Duplikat: duplikat } });
  const flagged = (partner: [number, number]) => ({ type: 'FeatureCollection', features: [unit('001', [lon, lat], true), unit('002', partner, false)] });
  let collection = flagged([lon, lat]);
  await page.route('**/data/points.geojson', route => route.fulfill({ json: collection }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const search = page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true });
  await search.fill('TANJUNG RADEN');
  await expect(page.locator('.atlas-pt')).toHaveCount(2);
  await expect(page.locator('.atlas-unit.is-duplikat')).toHaveCount(1);
  // 002 republished about 55 m away: 001 is alone on its pin.
  collection = flagged([lon + 0.0005, lat]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await search.fill('TANJUNG RADEN');
  await expect(page.locator('.atlas-pt')).toHaveCount(2);
  await expect(page.locator('.atlas-unit.is-duplikat')).toHaveCount(0);
});

test('serves only public artifacts with production cache and security headers', async ({ page, request }) => {
  test.skip(!process.env.PUBLIC_TEST_URL, 'Run against Caddy with PUBLIC_TEST_URL to verify serving headers.');
  const response = await request.get('/'); await expect(response).toBeOK();
  expect(response.headers()['content-security-policy']).toContain("script-src 'self'");
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  const html = await response.text(), script = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1];
  expect(script).toBeTruthy(); const asset = await request.get(script!);
  expect(asset.headers()['cache-control']).toContain('immutable');
  expect((await request.get('/data/points.geojson')).headers()['cache-control']).toContain('no-cache');
  for (const url of ['/package.json', '/.env', '/docs/', '/scripts/dev-server.py', '/legacy.html', '/custom.js', '/api/flag']) expect((await request.get(url)).status()).toBe(404);
  const violations: string[] = []; page.on('console', message => { if (message.type() === 'error' && /Content Security Policy|violat/.test(message.text())) violations.push(message.text()); });
  await page.goto('/', { waitUntil: 'domcontentloaded' }); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click(); await page.locator('label[for="layer-esri"]').click(); await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeChecked();
  expect(violations).toEqual([]);
});
test('keeps the mobile popup within the viewport and supports keyboard closure', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('searchbox', { name: 'Cari titik PUTS', exact: true }).fill('TANJUNG RADEN-007');
  await expect(page.getByRole('button', { name: 'Tutup daftar titik', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Titik 007. RT 04 Tanjung Raden, Kec. Danau Teluk', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'RT 04 Tanjung Raden, Kec. Danau Teluk' })).toBeVisible();
  const bounds = await page.locator('#popup').boundingBox();
  expect(bounds?.x).toBeGreaterThanOrEqual(0); expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(375);
  await page.keyboard.press('Escape'); await expect(page.locator('#popup')).not.toBeVisible();
  await expect(page.locator('#sheet-handle')).toBeFocused();
});
test('handles data failure, retry and empty successful data', async ({ page }) => {
  let fail = true;
  await page.route('**/data/points.geojson', route => fail ? route.fulfill({ status: 503, body: 'unavailable' }) : route.continue());
  await page.goto('/', { waitUntil: 'domcontentloaded' }); await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();
  fail = false; await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByText('500', { exact: true }).first()).toBeVisible();
  await page.unroute('**/data/points.geojson');
  await page.route('**/data/points.geojson', route => route.fulfill({ json: { type: 'FeatureCollection', features: [] } }));
  await page.reload(); await expect(page.getByText('Belum ada titik untuk ditampilkan.')).toBeVisible();
});
test('opens regions, filters, and layer options without mounting duplicate maps', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' }); await page.getByRole('button', { name: /Kab. Batanghari, 70 titik/ }).click();
  await expect(page.getByRole('heading', { name: 'Kab. Batanghari' })).toBeVisible();
  await page.getByRole('button', { name: /Perlu Konfirmasi/ }).first().click();
  await expect(page.locator('.atlas-pt')).toHaveCount(1);
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeVisible();
  await page.locator('label[for="layer-esri"]').click(); await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeChecked();
  await expect(page.locator('.ol-viewport')).toHaveCount(1);
});

test('falls back to Esri and says so in the layer panel when Google refuses the key', async ({ page }) => {
  await stubGoogle(page, 403);
  const tiles: string[] = []; page.on('request', request => { if (/tile.googleapis.com\/v1\/2dtiles|arcgisonline.com/.test(request.url())) tiles.push(request.url()); });
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await expect.poll(() => tiles.filter(url => url.includes('arcgisonline.com')).length).toBeGreaterThan(0);
  expect(tiles.filter(url => url.includes('tile.googleapis.com'))).toHaveLength(0);
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeChecked();
  // The automatic switch keeps the reader's pick in this tab, so Google is tried again on reload.
  expect(await page.evaluate(() => sessionStorage.getItem('puts.basemap'))).toBe('google');
});

test('opens on Esri and keeps the basemap picked in the layer panel for the next visit', async ({ page }) => {
  // Without a key the app rightly falls back to Esri, so Google can never stay picked.
  test.skip(!googleKey, 'Build with VITE_GOOGLE_MAPS_KEY to exercise the Google basemap.');
  await stubGoogle(page, 200, false);
  const tiles: string[] = []; page.on('request', request => { if (/tile.googleapis.com|arcgisonline.com/.test(request.url())) tiles.push(request.url()); });
  await page.goto('/'); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await expect.poll(() => tiles.filter(url => url.includes('arcgisonline.com')).length).toBeGreaterThan(0);
  // A reader on Esri costs Google nothing, not even a session.
  expect(tiles.filter(url => url.includes('tile.googleapis.com'))).toHaveLength(0);
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await expect(page.getByLabel('Esri Satelit', { exact: true })).toBeChecked();
  await page.locator('label[for="layer-google"]').click(); await expect(page.getByLabel('Google Satelit', { exact: true })).toBeChecked();
  await page.reload(); await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.getByRole('button', { name: 'Tampilkan pilihan layer' }).click();
  await expect(page.getByLabel('Google Satelit', { exact: true })).toBeChecked();
});

test('starts on a chosen Google basemap, preserves original mobile controls and drags the sheet without a second toggle', async ({ page }) => {
  test.skip(!googleKey, 'Build with VITE_GOOGLE_MAPS_KEY to exercise the Google basemap.');
  await stubGoogle(page, 200);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const tiles: string[] = [];
  page.on('request', request => { if (/tile.googleapis.com\/v1\/2dtiles|arcgisonline.com/.test(request.url())) tiles.push(request.url()); });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await expect.poll(() => tiles.filter(url => url.includes('session=e2e')).length).toBeGreaterThan(0);
  expect(tiles.filter(url => url.includes('arcgisonline.com'))).toHaveLength(0);
  await expect(page.locator('.bottom-attribution')).toBeHidden();
  // Fonts and the introductory motion can move the handle after raw coordinates are read.
  // Avoid hover's automatic scrolling and keep the entire drag inside the viewport.
  await page.evaluate(() => document.fonts.ready);
  const handle = page.locator('#sheet-handle'); const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 12); await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, Math.max(20, box!.y - 300), { steps: 10 }); await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('body')).not.toHaveClass(/is-panel-half/);
});

test.describe('high-density phone rendering', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true });
  test('bounds the map backing store while keeping search and point selection usable', async ({ page }) => {
    await stubGoogle(page, 200);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.atlas-total__num')).toHaveText('500');
    await expect.poll(() => page.locator('#map canvas').evaluateAll(canvases => {
      const map = document.getElementById('map')!;
      return canvases.some(node => node instanceof HTMLCanvasElement && node.width === map.clientWidth * 2 && node.height === map.clientHeight * 2);
    })).toBe(true);
    await page.getByRole('searchbox').fill('TANJUNG RADEN-007');
    await expect(page.locator('.atlas-pt')).toHaveCount(1);
    await page.locator('.atlas-pt').click();
    await expect(page.locator('#popup')).toBeVisible();
    await page.getByRole('button', { name: 'Tutup info titik' }).click();
    await expect(page.locator('#popup')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test('shows pending stages in popup, keeps Tiang reportable as Lapor Lampu, and lets multi-region waiting choose a kabupaten', async ({ page }) => {
  const jambi = 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007';
  const jambiTiang = 'KOTA JAMBI-ALAM BARAJO-KENALI BESAR-002';
  const batanghari = 'BATANG HARI-PEMAYUNG-TURE-001';
  await page.route('https://energytech.id/api/public/survey-progress', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: {
      stages: { [jambi]: 1, [jambiTiang]: 3 },
      pending: { [jambi]: [2], [batanghari]: [1] },
    },
  }));
  await page.goto('/');
  await expect(page.locator('.atlas-total__num')).toHaveText('500');

  // Popup displays open pending stage alongside accepted stage.
  await page.getByRole('searchbox').fill('TANJUNG RADEN-007');
  await page.locator(`.atlas-pt[data-item-id="${jambi}"]`).click();
  await expect(page.locator('#popup .feature-popup__pending')).toHaveText('Cor menunggu diperiksa');
  await expect(page.locator('#popup .feature-popup__stages li.is-pending')).toContainText('Cor');
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await page.getByRole('button', { name: 'Hapus pencarian' }).click();

  // Progres lists multi-region waiting disclosure and jumps to the picked kabupaten's waiting group.
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const waitingSummary = page.locator('.progress-waiting-group > summary');
  await expect(waitingSummary).toContainText('2 titik menunggu diperiksa di 2 wilayah');
  await waitingSummary.click();
  await page.locator('.progress-waiting__row', { hasText: 'Kab. Batanghari' }).click();
  await expect(page.getByRole('heading', { name: 'Kab. Batanghari' })).toBeVisible();
  await expect(page.locator('details.work-group[open] summary')).toContainText('Menunggu Diperiksa');
  await expect(page.locator(`.work-row [data-item-id="${batanghari}"]`)).toBeVisible();

  // Stage-3 (Tiang) unit stays actionable under Lapor Lampu with an active Lapor link.
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await page.locator('.progress-cell[data-region="Kota Jambi"]').click();
  const lampGroup = page.locator('details.work-group', { hasText: 'Lapor Lampu' });
  await expect(lampGroup).toBeVisible();
  await lampGroup.locator('summary').click();
  await expect(lampGroup.locator(`.work-row [data-item-id="${jambiTiang}"]`)).toBeVisible();
  await expect(lampGroup.locator('.work-row__lapor').first()).toBeVisible();
});

test('does not re-download points.geojson during background polls when energytech.id progress fails', async ({ page }) => {
  let pointGets = 0;
  await page.route('https://energytech.id/api/public/survey-progress*', route => route.abort('failed'));
  page.on('request', request => {
    if (request.method() === 'GET' && new URL(request.url()).pathname === '/data/points.geojson') pointGets++;
  });
  await page.goto('/');
  await expect(page.locator('.atlas-total__num')).toHaveText('500');
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  await expect(page.getByText('Gagal memuat progres')).toBeVisible();
  const initialGets = pointGets;
  // Trigger a reconnect check via visibilitychange after cooldown; points.geojson must stay untouched.
  await page.waitForTimeout(2200);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500);
  expect(pointGets).toBe(initialGets);
});

test('navigates to the reported unit when clicking today rows or the last-report banner under a stage filter', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reported = 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007';
  const installed = 'KOTA JAMBI-ALAM BARAJO-KENALI BESAR-002';
  await page.route('https://energytech.id/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: {
      stages: { [reported]: 1, [installed]: 4 },
      pending: { [reported]: [2] },
      todayStages: [{ nomor: reported, stage: 1, at: new Date().toISOString() }],
    },
  }));
  await page.goto(`/?nomor=${encodeURIComponent(reported)}&lapor=2`);
  await expect(page.locator('#popup')).toBeVisible();
  await expect(page.locator('#popup .feature-popup__reported')).toBeVisible();
  await page.getByRole('button', { name: 'Tutup info titik' }).click();

  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await page.locator('.stage-legend__btn', { hasText: 'Terpasang' }).click();
  await expect(page.locator('.stage-legend__btn', { hasText: 'Terpasang' })).toHaveAttribute('aria-pressed', 'true');

  // Clicking a today item whose stage differs from the active filter still selects and opens it.
  await page.locator('button.today-chip').click();
  await page.locator('.today-row').first().click();
  await expect(page.locator('#popup')).toBeVisible();
  await expect(page.locator('#popup .feature-popup__id')).toContainText('Titik 007');
  await page.getByRole('button', { name: 'Tutup info titik' }).click();

  // Clicking the phone's last-report banner in the kabupaten work list also opens that unit on the map.
  await page.locator('.progress-cell[data-region="Kota Jambi"]').click();
  await page.locator('.work-sum .stage-legend__btn', { hasText: 'Terpasang' }).click();
  const mine = page.locator('button.work-mine');
  await expect(mine).toBeVisible();
  await mine.click();
  await expect(page.locator('#popup')).toBeVisible();
  await expect(page.locator('#popup .feature-popup__id')).toContainText('Titik 007');
});

test('scrolls the mobile work list directly to Menunggu Diperiksa when opened from the waiting banner or summary', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 758 });
  const waiting = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-006';
  const galian = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-001';
  const cor = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-002';
  const tiang = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-003';
  const done = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-004';
  await page.route('https://energytech.id/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: {
      stages: { [galian]: 1, [cor]: 2, [tiang]: 3, [done]: 4, [waiting]: 2 },
      pending: { [waiting]: [3] },
    },
  }));
  await page.goto('/');
  await expect(page.locator('.atlas-total__num')).toHaveText('500');

  // Opening the waiting banner from the province Progres screen scrolls Menunggu Diperiksa and its row into view.
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const banner = page.locator('button.progress-waiting');
  await expect(banner).toContainText('1 titik menunggu diperiksa');
  await banner.click();
  await expect(page.getByRole('heading', { name: 'Kab. Tanjung Jabung Timur' })).toBeVisible();
  const waitingGroup = page.locator('details.work-group[data-waiting]');
  await expect(waitingGroup).toHaveAttribute('open', '');

  const scroller = page.locator('.sidebar-scroll');
  const row = page.locator(`.work-row [data-item-id="${waiting}"]`);
  await expect.poll(async () => {
    const scrollerBox = await scroller.boundingBox();
    const rowBox = await row.boundingBox();
    if (!scrollerBox || !rowBox) return false;
    return rowBox.y >= scrollerBox.y && rowBox.y + rowBox.height <= scrollerBox.y + scrollerBox.height;
  }).toBe(true);
  expect(await scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0);

  // Returning and opening the kabupaten card normally, then manually tapping Menunggu Diperiksa at the bottom,
  // also scrolls its first revealed row into view.
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await page.locator('.progress-cell[data-region="Kab. Tanjung Jabung Timur"]').click();
  await expect(waitingGroup).not.toHaveAttribute('open', '');
  await waitingGroup.locator('summary').click();
  await expect(waitingGroup).toHaveAttribute('open', '');
  await expect.poll(async () => {
    const scrollerBox = await scroller.boundingBox();
    const rowBox = await row.boundingBox();
    if (!scrollerBox || !rowBox) return false;
    return rowBox.y >= scrollerBox.y && rowBox.y + rowBox.height <= scrollerBox.y + scrollerBox.height;
  }).toBe(true);
});

test('a completed point with nothing to repair offers no Tindak Lanjut', async ({ page }) => {
  const nomor = 'TANJUNG JABUNG BARAT-BRAM ITAM-KEMUNING-017';
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    Object.assign(data.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === nomor).properties, { PerluPerbaikan: '', TahapTemuan: [] });
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: 4 }, finishing: [] },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup .feature-popup__progress.is-complete')).toBeVisible();
  await expect(page.locator('#popup .feature-popup__report')).toHaveCount(0);
  await expect(page.locator('#popup .feature-popup__actions a')).toHaveCount(1);
});

test('Tindak Lanjut replaces Lapor on a completed point that needs repair and links to that point', async ({ page }) => {
  const nomor = 'TEBO-TEBO TENGAH-MANGUN JAYO-003';
  await page.setViewportSize({ width: 360, height: 640 });
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    Object.assign(data.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === nomor).properties, { PerluPerbaikan: 'Lampu mati', TahapTemuan: [] });
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: 4 }, finishing: [] },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor) + '&finishing=1');
  const link = page.getByRole('link', { name: /Tindak Lanjut titik/ });
  await expect(link).toHaveText('Tindak Lanjut');
  await expect(link).toHaveAttribute('href', 'https://energytech.id/lapangan/finishing?nomor=' + encodeURIComponent(nomor));
  await expect(link).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: 'Lapor progres titik ini' })).toHaveCount(0);
  await expect(page.locator('.feature-popup__actions a')).toHaveCount(2);
});

test('only Google Maps fills the action row after Tindak Lanjut is submitted', async ({ page }) => {
  const nomor = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001';
  await page.setViewportSize({ width: 395, height: 751 });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: 4 }, finishing: [nomor] },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup .feature-popup__progress.is-complete')).toBeVisible();
  await expect(page.locator('#popup .reported-repair')).toHaveText('Perbaikan sudah dilaporkan');
  const actions = page.locator('#popup .feature-popup__actions');
  await expect(actions.locator('a')).toHaveCount(1);
  const maps = actions.getByRole('link', { name: 'Google Maps' });
  await expect(maps).toHaveAttribute('href', /maps\/search\/\?api=1&query=-1.650502%2C103.55947/);
  await expect(maps).toBeInViewport({ ratio: 1 });
  expect(await actions.evaluate(el => {
    const style = getComputedStyle(el);
    const width = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return Math.abs(el.querySelector('a')!.getBoundingClientRect().width - width);
  })).toBeLessThanOrEqual(1);
});

for (const issue of [{ PerluPerbaikan: 'Lampu mati' }, { TahapTemuan: [2, 3, 4] }]) test(`reporting stays open after Tindak Lanjut while ${Object.keys(issue)[0]} is open`, async ({ page }) => {
  const nomor = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001';
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    Object.assign(data.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === nomor).properties, issue);
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: 4 }, finishing: [nomor], pending: { [nomor]: [2] } },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup .reported-repair')).toHaveText('TahapTemuan' in issue ? 'Perbaikan Cor sudah dilaporkan' : 'Perbaikan sudah dilaporkan');
  // Only the stage report on /lapangan says which stage was redone, so a Temuan never opens the finishing form.
  const link = page.locator('#popup .feature-popup__report');
  await expect(link).toHaveCount(1);
  await expect(link).toHaveText('TahapTemuan' in issue ? 'Lapor' : 'Lapor Lagi');
  await expect(link).toHaveAttribute('href', 'https://energytech.id/lapangan' + ('TahapTemuan' in issue ? '' : '/finishing') + '?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup .feature-popup__pending')).toHaveCount('TahapTemuan' in issue ? 1 : 0);
  const history = page.locator('#popup .feature-popup__progress');
  await expect(history).toHaveAttribute('href', 'https://energytech.id/lapangan?nomor=' + encodeURIComponent(nomor));
  await expect(history).toHaveAttribute('target', '_blank');
});

test('legend groups add up to every unit and the kabupaten cells use the same names and counts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ids: string[] = [];
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    const units = data.features.filter((feature: { properties: { Nomor: string; Status?: string } }) => feature.properties.Nomor.startsWith('KOTA JAMBI-') && feature.properties.Status !== 'Cadangan').slice(0, 4);
    ids.push(...units.map((unit: { properties: { Nomor: string } }) => unit.properties.Nomor));
    units[0].properties.TahapTemuan = [1]; units[1].properties.PerluPerbaikan = 'Lampu mati';
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', async route => {
    await expect.poll(() => ids.length).toBe(4);
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { stages: Object.fromEntries(ids.map((id, index) => [id, index < 2 ? 4 : index - 1])), pending: { [ids[2]]: [2] }, finishing: [] } });
  });
  await page.goto('/');
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  await page.locator('#sheet-handle').click();
  const heads = page.locator('.stage-legend__head');
  await expect(heads).toHaveCount(2);
  await expect(heads.nth(1)).toHaveText(/^Perlu Perbaikan\s*2 titik$/);
  const sums = (await heads.locator('span').allTextContents()).map(text => parseInt(text));
  const total = Number((await page.locator('.progress-finished strong').innerText()).match(/\/(\d+)/)![1]);
  expect(sums[0] + sums[1]).toBe(total);
  // The unit with an open report still counts under its accepted stage, as in the legend, and again apart.
  const rows = page.locator('.progress-cell[data-region="Kota Jambi"] .progress-next li');
  await expect(rows.locator('> span:not(.progress-next__badge)')).toHaveText(['Terpasang', 'Cor Selesai', 'Galian Selesai', 'Belum Dimulai', 'Tahap Ditahan', 'Lampu Ditahan', 'Menunggu Diperiksa']);
  const counts = (await rows.locator('b').allTextContents()).map(text => text.split('/').map(Number));
  expect(counts.slice(0, 6).reduce((sum, [count]) => sum + count, 0)).toBe(counts[0][1]);
});

test('reported repairs filter follows the map into a region, opens the point and resets', async ({ page }) => {
  const nomor = 'TANJUNG JABUNG TIMUR-KUALA JAMBI-TELUK MAJELIS-004';
  const other = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001';
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { stages: { [nomor]: 4, [other]: 4 }, finishing: [nomor, nomor, 'unknown'] },
  }));
  await page.goto('/');
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const filter = page.getByRole('button', { name: /^Perbaikan Dilaporkan\s*1$/ });
  await expect(filter).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.map-legend')).toContainText('Perbaikan Dilaporkan');
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.progress-cell')).toHaveCount(1);
  await page.locator('.progress-cell').click();
  await expect(page.locator('.work-row')).toHaveCount(1);
  await page.locator('.work-row__main').click();
  await expect(page.locator('#popup .reported-repair')).toBeVisible();
  await expect(page.locator('#popup .feature-popup__progress-count')).toHaveText('4/4');
  await page.locator('#popup-closer').click();
  await filter.click();
  await expect(filter).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Kembali ke semua wilayah' }).click();
  await expect(page.locator('.progress-cell')).not.toHaveCount(1);
});

test('a repair reported for one stage marks that stage and leaves the others to repair', async ({ page }) => {
  const nomor = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001';
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    data.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === nomor).properties.TahapTemuan = [1, 2, 3, 4];
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: 4 }, finishing: [], pending: {}, repairs: { [nomor]: [1] } },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  const cells = page.locator('#popup .feature-popup__stages li');
  await expect(cells.nth(0)).toHaveClass('is-reported');
  await expect(cells.nth(0)).toHaveText('Galian perbaikan sudah dilaporkan');
  await expect(cells.nth(1)).toHaveClass('is-fix');
  await expect(page.locator('#popup .feature-popup__progress-head strong')).toHaveText('Perbaiki Cor, Tiang, dan Lampu');
  await expect(page.locator('#popup .reported-repair')).toHaveText('Perbaikan Galian sudah dilaporkan');
  await expect(page.locator('#popup .feature-popup__report')).toHaveText('Lapor');
  // One line per cell: the mark must not push a name out on the narrowest phones.
  for (const cell of await cells.all()) expect(await cell.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('today counts Kemantan Mudik repeat reports once per stage at their latest WIB time', async ({ page }) => {
  const prefix = 'KERINCI-AIR HANGAT TIMUR-KEMANTAN MUDIK-';
  const two = prefix + '002', four = prefix + '004';
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { stages: { [two]: 1, [four]: 1 }, todayStages: [
      { nomor: two, stage: 1, repeat: true, at: '2026-12-30T08:44:19Z' },
      { nomor: four, stage: 1, repeat: true, at: '2026-12-30T08:41:52Z' },
      { nomor: two, stage: 1, at: '2026-12-30T03:00:00Z' },
    ] },
  }));
  await page.goto('/');
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const chip = page.locator('button.today-chip');
  await expect(chip).toHaveText('2 hari ini');
  await expect(page.locator('.progress-cell[data-region="Kab. Kerinci"] .today-chip')).toHaveText('2 hari ini');
  await chip.click();
  await expect(page.locator('.today-row time')).toHaveText([/15[.:]44/, /15[.:]41/]);
  await expect(page.locator('.today-row b')).toHaveText([/Titik 002 Kemantan Mudik/i, /Titik 004 Kemantan Mudik/i]);
});

for (const onlyRepairs of [false, true]) test(`today's list keeps repairs apart from new stages${onlyRepairs ? ', and opens when only repairs came in' : ''}`, async ({ page }) => {
  const built = 'KOTA JAMBI-DANAU TELUK-TANJUNG RADEN-007', fixed = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001';
  const at = new Date().toISOString();
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { stages: { [built]: 1, [fixed]: 4 }, todayStages: onlyRepairs ? [] : [{ nomor: built, stage: 1, at }], repairsToday: [{ nomor: fixed, stage: 1, at }] },
  }));
  await page.goto('/');
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const chip = page.locator('button.today-chip');
  await expect(chip).toHaveText(onlyRepairs ? '1 hari ini' : '2 hari ini');
  await chip.click();
  await expect(page.locator('.today-pop__title')).toHaveText(onlyRepairs ? ['Perbaikan hari ini'] : ['Progres hari ini', 'Perbaikan hari ini']);
  const row = page.locator('.today-row').last();
  await expect(row.locator('b')).toHaveText(/^Perbaikan Galian · Titik 001 /);
  await row.click();
  await expect(page.locator('#popup .feature-popup__id')).toContainText('Titik 001');
});

for (const stage of [4, 2]) test(`a verified repair keeps its mark and the point's next report at stage ${stage}`, async ({ page }) => {
  const nomor = 'KOTA JAMBI-ALAM BARAJO-BAGAN PETE-001', flagged = stage === 4 ? [2, 3, 4] : [];
  await page.route('**/data/points.geojson*', async route => {
    const response = await route.fetch(), data = await response.json();
    data.features.find((feature: { properties: { Nomor: string } }) => feature.properties.Nomor === nomor).properties.TahapTemuan = flagged;
    await route.fulfill({ response, json: data });
  });
  await page.route('**/api/public/survey-progress*', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, json: { stages: { [nomor]: stage }, finishing: [], pending: {}, repairs: { [nomor]: [1] } },
  }));
  await page.goto('/?nomor=' + encodeURIComponent(nomor));
  await expect(page.locator('#popup .feature-popup__stages li').first()).toHaveClass('is-done');
  await expect(page.locator('#popup .reported-repair')).toHaveText('Perbaikan Galian sudah diverifikasi');
  await expect(page.locator('#popup .feature-popup__report')).toHaveText('Lapor');
  await page.getByRole('button', { name: 'Tutup info titik' }).click();
  await page.locator('.list-mode').getByRole('button', { name: /^Progres/ }).click();
  const row = page.locator('.work-row', { has: page.locator(`[data-item-id="${nomor}"]`) });
  await expect(row.locator('.work-row__lapor')).toHaveCount(flagged.length ? 0 : 1);
});
